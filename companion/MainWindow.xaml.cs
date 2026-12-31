using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Shell;
using Microsoft.Web.WebView2.Core;

namespace RayWRT.Companion;

/// <summary>Shows the interface from app/ui and gives it an SSH connection.</summary>
public partial class MainWindow : Window
{
    const string Origin = "https://app.raywrt.invalid/";
    static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RayWRT");
    static readonly string Trusted = Path.Combine(Data, "routers.json");
    static readonly Dictionary<string, string> Files = Assembly.GetExecutingAssembly().GetManifestResourceNames().Where(n => n.StartsWith("ui/")).ToDictionary(n => n[3..].Replace('\\', '/'));
    readonly RouterClient router = new();
    readonly Dictionary<string, string> fingerprints = LoadFingerprints();
    readonly Updater updater = new(Path.Combine(Data, "update"));
    // Files the user picked or dropped; the page only knows their numbers.
    readonly Dictionary<int, string> chosen = new();
    CancellationTokenSource? sending;
    TaskCompletionSource<bool>? trusting;
    (string host, string user, string password)? login; // kept in memory only, for reconnecting

    public MainWindow()
    {
        InitializeComponent();
        Updater.Clean(Path.Combine(Data, "update"));
        SourceInitialized += (_, _) => Dark(true);
        Loaded += async (_, _) => await Start();
        Closed += (_, _) => router.Close();
        StateChanged += (_, _) => Fit();
    }

    async Task Start()
    {
        try
        {
            await Web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, Path.Combine(Data, "WebView2")));
        }
        catch (WebView2RuntimeNotFoundException) { WindowChrome.SetWindowChrome(this, null); Web.Visibility = Visibility.Collapsed; Missing.Visibility = Visibility.Visible; return; }
        catch (Exception ex) { MessageBox.Show(this, ex.Message, "RayWRT", MessageBoxButton.OK, MessageBoxImage.Error); Close(); return; }
        var core = Web.CoreWebView2;
        var s = core.Settings;
        s.AreDevToolsEnabled = s.IsStatusBarEnabled = s.IsPasswordAutosaveEnabled = s.IsGeneralAutofillEnabled = s.AreBrowserAcceleratorKeysEnabled = s.AreHostObjectsAllowed = false;
        s.IsNonClientRegionSupportEnabled = true; // the page's title bar moves the window
        core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (_, e) => e.Response = Serve(core.Environment, e.Request.Uri);
        core.NavigationStarting += (_, e) => e.Cancel = !e.Uri.StartsWith(Origin, StringComparison.Ordinal);
        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        core.ProcessFailed += (_, e) => { if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) core.Reload(); };
        core.WebMessageReceived += async (_, e) => { if (e.Source.StartsWith(Origin, StringComparison.Ordinal)) await Receive(e.WebMessageAsJson, e.AdditionalObjects); };
        core.Navigate(Origin + "index.html");
    }

    static CoreWebView2WebResourceResponse Serve(CoreWebView2Environment env, string uri)
    {
        if (uri.StartsWith(Origin, StringComparison.Ordinal) && Files.TryGetValue(uri[Origin.Length..], out var name))
        {
            var type = Path.GetExtension(name) switch { ".html" => "text/html", ".js" => "text/javascript", ".css" => "text/css", _ => "image/svg+xml" };
            return env.CreateWebResourceResponse(Assembly.GetExecutingAssembly().GetManifestResourceStream(name), 200, "OK", $"Content-Type: {type}; charset=utf-8");
        }
        return env.CreateWebResourceResponse(null, 404, "Not found", "");
    }

    void Send(JsonObject message) => Dispatcher.InvokeAsync(() => { try { Web.CoreWebView2?.PostWebMessageAsJson(message.ToJsonString()); } catch (Exception ex) when (ex is ObjectDisposedException or InvalidOperationException) { /* closing */ } });

    async Task Receive(string json, IReadOnlyList<object>? objects)
    {
        JsonNode m; try { m = JsonNode.Parse(json)!; } catch (JsonException) { return; }
        var answer = new JsonObject { ["id"] = m["id"]?.GetValue<int>() };
        try { var method = (string?)m["method"] ?? "";
            answer["value"] = method == "files-dropped" ? Remember((objects ?? []).OfType<CoreWebView2File>().Select(f => f.Path)) : await Handle(method, m["args"]!); answer["ok"] = true; }
        catch (Exception ex) { answer["ok"] = false; answer["lost"] = ex is LostException; answer["error"] = ex.Message; }
        Send(answer);
    }

    async Task<JsonNode?> Handle(string method, JsonNode a)
    {
        string Text(string key) => (string?)a[key] ?? "";
        switch (method)
        {
            case "hello": router.Close(); _ = Dispatcher.InvokeAsync(Fit); return new JsonObject { ["frame"] = true, ["terminal"] = true, ["files"] = true, ["updates"] = true, ["version"] = Assembly.GetExecutingAssembly().GetName().Version!.ToString(3) };
            case "window": Frame(Text("action")); return null;
            case "shell-open":
                router.OpenShell(Size(a["cols"], 80), Size(a["rows"], 24), text => Send(new JsonObject { ["event"] = "shell", ["data"] = text }), () => Send(new JsonObject { ["event"] = "shell", ["ended"] = true }));
                return null;
            case "shell-write": router.WriteShell(Text("text")); return null;
            case "shell-drawn": router.DrawnShell(); return null;
            case "shell-size": var (cols, rows) = (Size(a["cols"], 80), Size(a["rows"], 24)); await Task.Run(() => router.ResizeShell(cols, rows)); return null;
            case "shell-close": router.CloseShell(); return null;
            case "files-pick":
                var kind = Text("kind");
                var pick = new Microsoft.Win32.OpenFileDialog { Multiselect = kind == "", Title = "RayWRT", Filter = kind switch { "backup" => "OpenWrt backup|*.tar.gz;*.tgz", "firmware" => "OpenWrt firmware|*.bin;*.img;*.itb", _ => "*.*|*.*" } };
                return pick.ShowDialog(this) == true ? Remember(pick.FileNames) : new JsonArray();
            case "backup-save":
                var save = new Microsoft.Win32.SaveFileDialog { Title = "RayWRT", Filter = "OpenWrt backup|*.tar.gz", FileName = $"router-backup-{DateTime.Now:yyyy-MM-dd-HHmm}.tar.gz", AddExtension = false };
                if (save.ShowDialog(this) != true) return "";
                await Task.Run(() => router.Download("sysupgrade -k -b -", save.FileName, 120)); return Path.GetFileName(save.FileName);
            case "file-send":
                var number = (int)a["file"]!; var file = chosen[number]; var (folder, replace) = (Text("folder"), (bool?)a["replace"] == true);
                if (sending != null) throw new IOException("Another file is being sent.");
                var stop = sending = new CancellationTokenSource(); var last = 0L;
                try
                {
                    return await Task.Run(() => router.Upload(file, folder, replace, sent =>
                    {
                        if (Environment.TickCount64 - last < 150) return;
                        last = Environment.TickCount64; Send(new JsonObject { ["event"] = "sending", ["file"] = number, ["sent"] = sent });
                    }, stop.Token, Text("name") is { Length: > 0 } rename ? rename : null));
                }
                finally { sending = null; stop.Dispose(); }
            case "file-cancel": sending?.Cancel(); return null;
            case "update-check": return await updater.Check();
            case "update-notify": if (!IsActive) Notifier.Show(this, Text("title"), Text("text")); return null;
            case "update-install":
                await updater.Install(percent => Send(new JsonObject { ["event"] = "updating", ["percent"] = percent }));
                _ = Dispatcher.InvokeAsync(Close); return null;
            case "theme": Dark((bool)a["dark"]!); return null;
            case "connect":
                var to = (host: Text("host"), user: Text("user"), password: Text("password"));
                await Task.Run(() => router.Connect(to.host, to.user, to.password, (h, f) => Trust(h, f, true)));
                login = to; return null;
            case "reconnect":
                if (login is not { } l) throw new IOException("identity");
                try { await Task.Run(() => router.Connect(l.host, l.user, l.password, (h, f) => Trust(h, f, false))); }
                catch (UnauthorizedAccessException) { throw new IOException("identity"); }
                return null;
            case "disconnect": login = null; trusting?.TrySetResult(false); router.Close(); return null;
            case "password": if (login is { } old) login = old with { password = Text("password") }; return null;
            case "trust": trusting?.TrySetResult((bool)a["accept"]!); return null;
            case "exec": var (command, input, seconds) = (Text("command"), Text("input"), (int?)a["timeout"] ?? 30); return await Task.Run(() => router.Exec(command, input, seconds));
            case "open":
                var url = new Uri(Text("url"));
                var own = login is { } c && url.Scheme is "http" or "https" && url.Host.Trim('[', ']').Equals(login?.host, StringComparison.OrdinalIgnoreCase);
                if (!own && !url.AbsoluteUri.StartsWith("https://github.com/Heygoodbye/", StringComparison.Ordinal)) throw new IOException("This address cannot be opened.");
                Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true }); return null;
            default: throw new IOException("Unsupported request.");
        }
    }

    static uint Size(JsonNode? n, int normal) => (uint)Math.Clamp((int?)n ?? normal, 2, 1000);

    JsonArray Remember(IEnumerable<string> paths)
    {
        var list = new JsonArray();
        foreach (var path in paths.Where(File.Exists)) { chosen[chosen.Count] = path; list.Add(new JsonObject { ["file"] = chosen.Count - 1, ["name"] = Path.GetFileName(path), ["size"] = new FileInfo(path).Length }); }
        return list;
    }

    void Frame(string action)
    {
        switch (action)
        {
            case "minimize": SystemCommands.MinimizeWindow(this); break;
            case "maximize": if (WindowState == WindowState.Maximized) SystemCommands.RestoreWindow(this); else SystemCommands.MaximizeWindow(this); break;
            case "close": _ = Dispatcher.InvokeAsync(Close); break;
            case var s when s.StartsWith("size-") && WindowState == WindowState.Normal && GetAsyncKeyState(GetSystemMetrics(23) == 0 ? 1 : 2) < 0:
                var edge = Array.IndexOf(new[] { "w", "e", "n", "nw", "ne", "s", "sw", "se" }, s[5..]);
                if (edge < 0) break;
                // Hand the drag to Windows: WM_NCLBUTTONDOWN on HTLEFT (10) to HTBOTTOMRIGHT (17).
                _ = Dispatcher.InvokeAsync(() => { ReleaseCapture(); SendMessage(new WindowInteropHelper(this).Handle, 0xA1, 10 + edge, 0); });
                break;
        }
    }

    // A maximized window reaches past the screen by its invisible border.
    void Fit()
    {
        var max = WindowState == WindowState.Maximized;
        var dpi = VisualTreeHelper.GetDpi(this);
        Root.Margin = max ? new Thickness((GetSystemMetrics(32) + GetSystemMetrics(92)) / dpi.DpiScaleX, (GetSystemMetrics(33) + GetSystemMetrics(92)) / dpi.DpiScaleY, (GetSystemMetrics(32) + GetSystemMetrics(92)) / dpi.DpiScaleX, (GetSystemMetrics(33) + GetSystemMetrics(92)) / dpi.DpiScaleY) : default;
        Send(new JsonObject { ["event"] = "window", ["maximized"] = max });
    }

    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr window, int message, nint w, nint l);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);

    // Runs on the connection's thread, which waits for the answer from the page.
    bool Trust(string host, string fingerprint, bool mayAsk)
    {
        string? known; lock (fingerprints) fingerprints.TryGetValue(host, out known);
        if (known == fingerprint) return true;
        if (!mayAsk) return false;
        var answer = trusting = new(TaskCreationOptions.RunContinuationsAsynchronously);
        Send(new JsonObject { ["event"] = "trust", ["host"] = host, ["fingerprint"] = "SHA256:" + fingerprint, ["previous"] = known == null ? null : "SHA256:" + known });
        if (!answer.Task.Wait(TimeSpan.FromSeconds(110)) || !answer.Task.Result) return false;
        lock (fingerprints)
        {
            fingerprints[host] = fingerprint;
            try { Directory.CreateDirectory(Data); File.WriteAllText(Trusted, JsonSerializer.Serialize(fingerprints)); } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* trusted until the app closes */ }
        }
        return true;
    }

    static Dictionary<string, string> LoadFingerprints()
    {
        // Version 1.1 and older kept this file next to the program.
        foreach (var file in new[] { Trusted, Path.Combine(AppContext.BaseDirectory, "router-settings.json") })
            try { if (File.Exists(file)) return JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(file))!.ToDictionary(x => x.Key, x => x.Value.TrimEnd('=')); }
            catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException) { /* asked again on connect */ }
        return new();
    }

    void GetRuntime(object sender, RoutedEventArgs e) => Process.Start(new ProcessStartInfo("https://developer.microsoft.com/microsoft-edge/webview2/") { UseShellExecute = true });

    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
    void Dark(bool dark)
    {
        var window = new WindowInteropHelper(this).Handle;
        int on = dark ? 1 : 0, caption = dark ? 0x130A07 : 0xF8F1EE;
        DwmSetWindowAttribute(window, 20, ref on, 4);
        DwmSetWindowAttribute(window, 35, ref caption, 4);
        Background = new SolidColorBrush(dark ? Color.FromRgb(7, 10, 19) : Color.FromRgb(238, 241, 248));
    }
}
