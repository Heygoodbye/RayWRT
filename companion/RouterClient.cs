using System.IO;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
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

    public void Close()
    {
        SshClient? old;
        lock (gate) { attempt.Cancel(); attempt = new(); old = client; client = null; }
        // Closing a dead link can block for a while, so nobody waits for it.
        if (old != null) _ = Task.Run(() => { try { old.Dispose(); } catch { /* already gone */ } });
    }
}
