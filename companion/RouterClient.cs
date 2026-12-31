using System.IO;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Channels;
using Renci.SshNet;
using Renci.SshNet.Common;

namespace RayWRT.Companion;

/// <summary>The link is gone, as opposed to a command that failed.</summary>
public sealed class LostException(string message) : Exception(message);

/// <summary>One SSH session to the router; commands may run in parallel on it.</summary>
public sealed class RouterClient
{
    const int Limit = 2 * 1024 * 1024;
    readonly object gate = new();
    SshClient? client;
    CancellationTokenSource attempt = new();
    Shell? shell;

    /// <param name="trusted">Decides about a host key: (host, fingerprint) => accept.</param>
    public async Task Connect(string host, string user, string password, Func<string, string, bool> trusted)
    {
        Close();
        CancellationToken cancel; lock (gate) cancel = attempt.Token;
        try
        {
            using var probe = new TcpClient();
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel); limit.CancelAfter(8000);
            await probe.ConnectAsync(host, 22, limit.Token);
        }
        catch (Exception ex) when (ex is SocketException or OperationCanceledException) { throw new LostException("The router does not answer at this address."); }
        // The timeout also covers the time someone spends reading the fingerprint.
        var info = new ConnectionInfo(host, 22, user, new PasswordAuthenticationMethod(user, password), Interactive(user, password)) { Timeout = TimeSpan.FromMinutes(2), RetryAttempts = 1 };
        var next = new SshClient(info) { KeepAliveInterval = TimeSpan.FromSeconds(10) };
        var refused = false;
        next.HostKeyReceived += (_, e) => { e.CanTrust = trusted(host, Convert.ToBase64String(SHA256.HashData(e.HostKey)).TrimEnd('=')); refused = !e.CanTrust; };
        try
        {
            await next.ConnectAsync(cancel);
            lock (gate) { if (cancel.IsCancellationRequested) throw new OperationCanceledException(); client = next; }
        }
        catch (Exception ex)
        {
            next.Dispose();
            if (refused) throw new UnauthorizedAccessException("The router was not trusted.");
            if (ex is SshAuthenticationException) throw new UnauthorizedAccessException("The username or password is wrong.");
            throw new LostException("The router did not answer in time.");
        }
    }

    static KeyboardInteractiveAuthenticationMethod Interactive(string user, string password)
    {
        var method = new KeyboardInteractiveAuthenticationMethod(user);
        method.AuthenticationPrompt += (_, e) => { foreach (var p in e.Prompts) p.Response = password; };
        return method;
    }

    public async Task<string> Exec(string command, string input, int seconds)
    {
        SshClient? current; lock (gate) current = client;
        if (current is not { IsConnected: true }) throw new LostException("Not connected to the router.");
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(Math.Clamp(seconds, 1, 300)));
        try
        {
            using var run = current.CreateCommand(command, new UTF8Encoding(false));
            var done = run.ExecuteAsync(limit.Token);
            using (var stdin = run.CreateInputStream())
                if (input.Length > 0) await stdin.WriteAsync(Encoding.UTF8.GetBytes(input), limit.Token);
            await done;
            if (run.ExitStatus is not int status) throw new LostException("Not connected to the router.");
            if (status != 0) { var m = run.Error.Trim(); throw new IOException(m.Length > 0 ? m : $"Router command failed ({status})."); }
            var text = run.Result;
            return text.Length <= Limit ? text : throw new IOException("The answer is too large.");
        }
        catch (OperationCanceledException) { throw current.IsConnected ? new IOException("The router did not answer in time.") : new LostException("Not connected to the router."); }
        catch (Exception ex) when (ex is SshException or ObjectDisposedException or SocketException || !current.IsConnected) { throw new LostException("Not connected to the router."); }
    }

    /// <summary>The terminal: one interactive shell with its own input queue.</summary>
    sealed class Shell(ShellStream stream)
    {
        public readonly ShellStream Stream = stream;
        public readonly Channel<string> Input = Channel.CreateUnbounded<string>();
        public readonly SemaphoreSlim Room = new(8);
    }

    public void OpenShell(uint columns, uint rows, Action<string> output, Action ended)
    {
        SshClient? current; lock (gate) current = client;
        if (current is not { IsConnected: true }) throw new LostException("Not connected to the router.");
        CloseShell();
        Shell mine;
        try { mine = new Shell(current.CreateShellStream("xterm-256color", columns, rows, 0, 0, 64 * 1024)); }
        catch (Exception ex) when (ex is SshException or ObjectDisposedException or SocketException) { throw new LostException("Not connected to the router."); }
        lock (gate) shell = mine;
        _ = Task.Run(async () =>
        {
            try { await foreach (var text in mine.Input.Reader.ReadAllAsync()) { mine.Stream.Write(text); mine.Stream.Flush(); } }
            catch (Exception ex) when (ex is SshException or ObjectDisposedException or SocketException or IOException or InvalidOperationException) { /* the reader reports the end */ }
        });
        _ = Task.Factory.StartNew(() =>
        {
            var buffer = new byte[32 * 1024];
            try
            {
                int n;
                while ((n = mine.Stream.Read(buffer, 0, buffer.Length)) > 0)
                {
                    // Wait for the page to draw, so endless output cannot pile up there.
                    mine.Room.Wait(TimeSpan.FromSeconds(5));
                    output(Convert.ToBase64String(buffer, 0, n));
                }
            }
            catch (Exception ex) when (ex is SshException or ObjectDisposedException or SocketException or IOException) { /* closed */ }
            bool last; lock (gate) { last = shell == mine; if (last) shell = null; }
            End(mine);
            if (last) ended();
        }, TaskCreationOptions.LongRunning);
    }

    public void WriteShell(string text) { lock (gate) shell?.Input.Writer.TryWrite(text); }
    public void DrawnShell() { lock (gate) if (shell is { Room.CurrentCount: < 8 } s) s.Room.Release(); }
    public void ResizeShell(uint columns, uint rows)
    {
        Shell? s; lock (gate) s = shell;
        try { s?.Stream.ChangeWindowSize(columns, rows, 0, 0); } catch (Exception ex) when (ex is SshException or ObjectDisposedException or SocketException) { /* closed */ }
    }
    public void CloseShell() { Shell? s; lock (gate) { s = shell; shell = null; } if (s != null) End(s); }
    static void End(Shell s) { s.Input.Writer.TryComplete(); _ = Task.Run(() => { try { s.Stream.Dispose(); } catch { /* already gone */ } }); }

    static string Quote(string s) => "'" + s.Replace("'", "'\\''") + "'";

    /// <summary>Saves a command's raw output as a file; a failed command leaves no file behind.</summary>
    public async Task Download(string command, string local, int seconds)
    {
        SshClient? current; lock (gate) current = client;
        if (current is not { IsConnected: true }) throw new LostException("Not connected to the router.");
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(seconds));
        var part = local + ".part";
        try
        {
            using (var run = current.CreateCommand(command))
            {
                var done = run.ExecuteAsync(limit.Token);
                await using (var to = File.Create(part)) await run.OutputStream.CopyToAsync(to, limit.Token);
                await done;
                if (run.ExitStatus != 0) throw new IOException(run.Error.Trim() is { Length: > 0 } m ? m : "The router could not make the backup.");
            }
            if (new FileInfo(part).Length < 100) throw new IOException("The router could not make the backup.");
            File.Move(part, local, true);
        }
        catch (OperationCanceledException) { throw new IOException("The router did not answer in time."); }
        catch (Exception ex) when (ex is SshException or ObjectDisposedException or SocketException) { throw new LostException("Not connected to the router."); }
        finally { File.Delete(part); }
    }

    /// <summary>Copies a file next to its target, compares checksums and only then puts it in place.</summary>
    /// <returns>"exists" when the target is there and may not be replaced, otherwise its full path.</returns>
    public async Task<string> Upload(string local, string folder, bool replace, Action<long> progress, CancellationToken cancel, string? rename = null)
    {
        SshClient? current; lock (gate) current = client;
        if (current is not { IsConnected: true }) throw new LostException("Not connected to the router.");
        var name = rename ?? Path.GetFileName(local);
        await using var file = new FileStream(local, FileMode.Open, FileAccess.Read, FileShare.Read, 64 * 1024, true);
        var ready = await Exec("sh -c " + Quote("""
            cd -- "$1" 2>/dev/null || { echo 'This folder does not exist on the router.' >&2; exit 1; }
            f=$2; [ ! -L "$f" ] || f=$(readlink -f "$f"); case "$f" in /*) ;; *) f=$(pwd | sed 's#/$##')/$f;; esac
            [ ! -d "$f" ] || { echo 'There is a folder with this name on the router.' >&2; exit 1; }
            [ ! -e "$f" ] || [ "$3" = yes ] || { echo exists; exit 0; }
            free=$(df -k . | awk 'END{print $(NF-2)}'); case "$free" in ''|*[!0-9]*) free=999999999;; esac; [ "$(($4 / 1024 + 512))" -lt "$free" ] || { echo 'There is not enough free space in this folder.' >&2; exit 1; }
            p=$(dirname "$f")/.raywrt-upload-$5; [ ! -e "$f" ] || cp -p "$f" "$p"; : >"$p" && echo "$f"
            """.Replace("\r", "")) + $" raywrt {Quote(folder)} {Quote(name)} {(replace ? "yes" : "no")} {file.Length} {Environment.ProcessId}", "", 30);
        var target = ready.TrimEnd('\n');
        if (target == "exists") return target;
        var part = target[..(target.LastIndexOf('/') + 1)] + ".raywrt-upload-" + Environment.ProcessId;
        try
        {
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            // The library never ends an input that got no data; the empty file is already there.
            if (file.Length > 0) using (var run = current.CreateCommand("cat >" + Quote(part)))
            {
                var done = run.ExecuteAsync(cancel);
                await using (var stdin = run.CreateInputStream())
                {
                    var buffer = new byte[64 * 1024]; long sent = 0; int n;
                    while ((n = await file.ReadAsync(buffer, cancel)) > 0)
                    {
                        if (done.IsCompleted) break;
                        hash.AppendData(buffer, 0, n);
                        await Task.Run(() => stdin.Write(buffer, 0, n), cancel);
                        progress(sent += n);
                    }
                }
                await done;
                if (run.ExitStatus != 0) throw new IOException(run.Error.Trim() is { Length: > 0 } m ? m : "The file could not be written on the router.");
            }
            await Exec($"if command -v sha256sum >/dev/null; then [ \"$(sha256sum <{Quote(part)} | cut -c1-64)\" = {Convert.ToHexString(hash.GetHashAndReset()).ToLowerInvariant()} ]; else [ \"$(wc -c <{Quote(part)})\" -eq {file.Length} ]; fi || {{ echo 'The file arrived damaged. Try again.' >&2; exit 1; }}; mv -f {Quote(part)} {Quote(target)}", "", 180);
            return target;
        }
        catch (Exception ex)
        {
            try { await Exec("rm -f " + Quote(part), "", 10); } catch (Exception e) when (e is IOException or LostException) { /* the link is gone */ }
            if (ex is OperationCanceledException) throw new IOException("Cancelled.");
            if (ex is SshException or ObjectDisposedException or SocketException) throw new LostException("Not connected to the router.");
            throw;
        }
    }

    public void Close()
    {
        SshClient? old;
        CloseShell();
        lock (gate) { attempt.Cancel(); attempt = new(); old = client; client = null; }
        // Closing a dead link can block for a while, so nobody waits for it.
        if (old != null) _ = Task.Run(() => { try { old.Dispose(); } catch { /* already gone */ } });
    }
}
