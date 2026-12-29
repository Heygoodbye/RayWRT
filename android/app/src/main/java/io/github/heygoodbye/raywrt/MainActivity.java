package io.github.heygoodbye.raywrt;

import android.app.Activity;
import android.content.*;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/** Shows the interface from assets/ui and gives it an SSH connection. */
public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://app.raywrt.invalid/";
    private static final int PICK = 1;
    private final RouterClient router = new RouterClient();
    private final ExecutorService work = Executors.newCachedThreadPool();
    private SharedPreferences store;
    private FrameLayout frame;
    private WebView web;
    private ValueCallback<Uri[]> picking;
    private volatile String host, user, password; // kept in memory only, for reconnecting
    private volatile CompletableFuture<Boolean> trusting;
    private int top, bottom;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        store = getSharedPreferences("router", MODE_PRIVATE);
        frame = new FrameLayout(this);
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(frame);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setSaveFormData(false); s.setGeolocationEnabled(false);
        s.setTextZoom(100);
        WebView.setWebContentsDebuggingEnabled(BuildOptions.DEBUG);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return asset(r.getUrl().toString()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public void onPageFinished(WebView v, String url) { insets(); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
                if (picking != null) picking.onReceiveValue(null);
                picking = done;
                try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK); }
                catch (ActivityNotFoundException ex) { picking = null; done.onReceiveValue(null); }
                return true;
            }
        });
        web.addJavascriptInterface(new Native(), "RayNative");
        edges();
        web.loadUrl(ORIGIN + "index.html");
    }

    private WebResourceResponse asset(String url) {
        String path = url.startsWith(ORIGIN) ? url.substring(ORIGIN.length()) : "";
        if (path.matches("[a-z][A-Za-z0-9/_-]*\\.(html|js|css|svg)")) {
            String type = path.endsWith("html") ? "text/html" : path.endsWith("js") ? "text/javascript" : path.endsWith("css") ? "text/css" : "image/svg+xml";
            try { return new WebResourceResponse(type, "utf-8", getAssets().open("ui/" + path)); } catch (IOException ex) { /* not found */ }
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    /** Draw behind the system bars and tell the page how much room they need. */
    private void edges() {
        Window w = getWindow();
        w.setStatusBarColor(Color.TRANSPARENT); w.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) w.setNavigationBarContrastEnforced(false);
        if (Build.VERSION.SDK_INT >= 30) w.setDecorFitsSystemWindows(false);
        frame.setOnApplyWindowInsetsListener((v, in) -> {
            int keyboard, left, right;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                top = bars.top; bottom = bars.bottom; left = bars.left; right = bars.right; keyboard = in.getInsets(WindowInsets.Type.ime()).bottom;
            } else {
                top = in.getSystemWindowInsetTop(); left = in.getSystemWindowInsetLeft(); right = in.getSystemWindowInsetRight();
                bottom = in.getStableInsetBottom(); keyboard = in.getSystemWindowInsetBottom() > bottom ? in.getSystemWindowInsetBottom() : 0;
            }
            if (keyboard > 0) bottom = 0;
            frame.setPadding(left, 0, right, keyboard);
            insets();
            return in;
        });
    }
    private void insets() {
        float d = getResources().getDisplayMetrics().density;
        web.evaluateJavascript("document.documentElement.style.setProperty('--top','" + Math.round(top / d) + "px');document.documentElement.style.setProperty('--bottom','" + Math.round(bottom / d) + "px')", null);
    }
    private void theme(boolean dark) {
        int flags = Build.VERSION.SDK_INT >= 30 ? 0 : View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
        if (!dark) flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        frame.setSystemUiVisibility(flags);
        frame.setBackgroundColor(dark ? 0xff070a13 : 0xffeef1f8);
    }

    private void send(JSONObject m) {
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.RayWRTReceive&&RayWRTReceive(" + m + ")", null); });
    }

    private final class Native {
        @JavascriptInterface public void post(String text) {
            final JSONObject m, a;
            final int id; final String method;
            try { m = new JSONObject(text); a = m.getJSONObject("args"); id = m.getInt("id"); method = m.getString("method"); } catch (JSONException ex) { return; }
            // Answered here, because connect is waiting for it on another thread.
            if (method.equals("trust")) { CompletableFuture<Boolean> t = trusting; if (t != null) t.complete(a.optBoolean("accept")); }
            work.execute(() -> {
                JSONObject answer = new JSONObject();
                try {
                    answer.put("id", id);
                    try { answer.put("value", handle(method, a)); answer.put("ok", true); }
                    catch (Exception ex) { answer.put("ok", false); answer.put("lost", ex instanceof RouterClient.LostException); answer.put("error", ex.getMessage() == null ? ex.toString() : ex.getMessage()); }
                } catch (JSONException ex) { return; }
                send(answer);
            });
        }
    }

    private Object handle(String method, JSONObject a) throws Exception {
        switch (method) {
            case "hello": router.close(); return new JSONObject().put("version", getPackageManager().getPackageInfo(getPackageName(), 0).versionName);
            case "theme": { boolean dark = a.getBoolean("dark"); runOnUiThread(() -> theme(dark)); return JSONObject.NULL; }
            case "connect": {
                String h = a.getString("host"), u = a.getString("user"), p = a.getString("password");
                router.connect(h, u, p, trust(true)); host = h; user = u; password = p; return JSONObject.NULL;
            }
            case "reconnect":
                if (host == null) throw new IOException("identity");
                try { router.connect(host, user, password, trust(false)); } catch (SecurityException ex) { throw new IOException("identity"); }
                return JSONObject.NULL;
            case "disconnect": { CompletableFuture<Boolean> t = trusting; if (t != null) t.complete(false); host = user = password = null; router.close(); return JSONObject.NULL; }
            case "password": password = a.getString("password"); return JSONObject.NULL;
            case "trust": return JSONObject.NULL;
            case "exec": return router.exec(a.getString("command"), a.optString("input"), a.optInt("timeout", 30));
            case "open": {
                Uri url = Uri.parse(a.getString("url")); String to = url.getHost() == null ? "" : url.getHost().replaceAll("^\\[|\\]$", "");
                if (!(to.equals(host) && String.valueOf(url.getScheme()).matches("https?")) && !url.toString().startsWith("https://github.com/Heygoodbye/")) throw new IOException("This address cannot be opened.");
                startActivity(new Intent(Intent.ACTION_VIEW, url)); return JSONObject.NULL;
            }
            default: throw new IOException("Unsupported request.");
        }
    }

    private RouterClient.Trust trust(boolean mayAsk) {
        return new RouterClient.Trust() {
            public String stored(String h) { return store.getString("fingerprint:" + h, null); }
            public void save(String h, String print) { store.edit().putString("fingerprint:" + h, print).apply(); }
            public boolean confirm(String h, String print, String previous) throws Exception {
                if (!mayAsk) return false;
                CompletableFuture<Boolean> answer = trusting = new CompletableFuture<>();
                send(new JSONObject().put("event", "trust").put("host", h).put("fingerprint", print).put("previous", previous));
                try { return answer.get(110, TimeUnit.SECONDS); } finally { trusting = null; }
            }
        };
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK || picking == null) return;
        picking.onReceiveValue(result == RESULT_OK && data != null && data.getData() != null ? new Uri[]{data.getData()} : null);
        picking = null;
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.RayWRTBack?RayWRTBack():false", used -> { if (!"true".equals(used)) moveTaskToBack(true); });
    }
    @Override protected void onDestroy() {
        work.execute(router::close); work.shutdown();
        WebView old = web; web = null; frame.removeAllViews(); old.destroy();
        super.onDestroy();
    }
}
