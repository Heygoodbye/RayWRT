using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using Microsoft.Win32;

namespace RayWRT.Companion;

/// <summary>Finds a newer Windows release on GitHub, checks it and runs its installer.</summary>
public sealed class Updater(string folder)
{
#if UITEST // Test builds only: a local feed and a test installation.
    static readonly string Feed = Environment.GetEnvironmentVariable("RAYWRT_FEED")!, Downloads = new Uri(Feed).GetLeftPart(UriPartial.Authority) + "/", Id = "RayWRT-Installer-Test";
#else
    const string Feed = "https://api.github.com/repos/Heygoodbye/RayWRT/releases?per_page=20", Downloads = "https://github.com/Heygoodbye/RayWRT/releases/download/", Id = "RayWRT";
#endif
    const long Largest = 300L * 1024 * 1024;
    static readonly HttpClient http = Client();
    (Version version, string url, string hash, long size)? found;
    int busy;

    static HttpClient Client()
    {
        var c = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
        c.DefaultRequestHeaders.UserAgent.ParseAdd("RayWRT-Updater");
        return c;
    }

    public static Version Current { get; } = Short(typeof(Updater).Assembly.GetName().Version!);
    static Version Short(Version v) => new(v.Major, v.Minor, Math.Max(v.Build, 0));

    /// <summary>A copy that was not put there by the installer is not replaced.</summary>
    static bool Installed()
    {
        using var key = Registry.CurrentUser.OpenSubKey(@"Software\" + Id);
        return key?.GetValue("InstallDir") is string dir && Path.GetDirectoryName(Environment.ProcessPath) is string own
            && string.Equals(Path.GetFullPath(dir).TrimEnd('\\'), own.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
    }

    public async Task<JsonObject?> Check()
    {
        JsonArray releases;
        try { releases = JsonNode.Parse(await http.GetStringAsync(Feed))!.AsArray(); }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or System.Text.Json.JsonException) { throw new IOException("GitHub could not be reached. Try again later."); }
        found = null;
        foreach (var r in releases)
        {
            if ((bool?)r!["draft"] != false || (bool?)r["prerelease"] != false) continue;
            if (!Version.TryParse(((string?)r["tag_name"] ?? "").TrimStart('v'), out var v) || (v = Short(v)) <= Current || found is { } best && v <= best.version) continue;
            foreach (var a in r["assets"]!.AsArray())
            {
                string name = (string?)a!["name"] ?? "", url = (string?)a["browser_download_url"] ?? "", digest = (string?)a["digest"] ?? "";
                if (name.EndsWith("-Windows-x64-Setup.exe", StringComparison.Ordinal) && url.StartsWith(Downloads, StringComparison.Ordinal) && digest.StartsWith("sha256:", StringComparison.Ordinal))
                    found = (v, url, digest[7..], (long?)a["size"] ?? 0);
            }
        }
        return found is { } f ? new JsonObject { ["version"] = f.version.ToString(3), ["install"] = Installed() } : null;
    }

    public static void Clean(string folder) { try { if (Directory.Exists(folder)) Directory.Delete(folder, true); } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* the installer may still be closing */ } }

    /// <summary>Downloads and starts the installer, which waits for this app to close and opens it again.</summary>
    public async Task Install(Action<int> progress)
    {
        if (found is not { } f || !Installed()) throw new IOException("There is no update to install.");
        if (Interlocked.Exchange(ref busy, 1) == 1) throw new IOException("The update is already being downloaded.");
        try
        {
            Directory.CreateDirectory(folder);
            var path = Path.Combine(folder, $"RayWRT-{f.version}-Setup.exe");
            try
            {
                using var answer = await http.GetAsync(f.url, HttpCompletionOption.ResponseHeadersRead);
                answer.EnsureSuccessStatusCode();
                await using var from = await answer.Content.ReadAsStreamAsync();
                await using var to = File.Create(path);
                var buffer = new byte[128 * 1024]; long done = 0; var shown = -1;
                while (true)
                {
                    using var stalled = new CancellationTokenSource(TimeSpan.FromSeconds(45));
                    var n = await from.ReadAsync(buffer, stalled.Token);
                    if (n == 0) break;
                    if ((done += n) > Largest) throw new IOException("The update is too large.");
                    await to.WriteAsync(buffer.AsMemory(0, n));
                    var percent = f.size > 0 ? (int)Math.Min(100, done * 100 / f.size) : 0;
                    if (percent != shown) progress(shown = percent);
                }
            }
            catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException) { throw new IOException("The update could not be downloaded. Try again."); }
            // Held open so the file cannot change between the check and the start.
            using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
            if (!Convert.ToHexString(await SHA256.HashDataAsync(file)).Equals(f.hash, StringComparison.OrdinalIgnoreCase)) { file.Dispose(); File.Delete(path); throw new IOException("The downloaded update is damaged, so it was not installed."); }
            Process.Start(new ProcessStartInfo(path, "/S /UPDATE") { UseShellExecute = false, WorkingDirectory = folder });
        }
        finally { busy = 0; }
    }
}
