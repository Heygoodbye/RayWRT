package io.github.heygoodbye.raywrt;

import com.jcraft.jsch.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

/** One SSH session to the router; commands may run in parallel on it. */
public final class RouterClient implements AutoCloseable {
    public interface Trust {
        String stored(String host);
        boolean confirm(String host, String fingerprint, String previous) throws Exception;
        void save(String host, String fingerprint);
    }
    /** The link is gone, as opposed to a command that failed. */
    public static final class LostException extends IOException { LostException(String m) { super(m); } }
    private static final int LIMIT = 2 * 1024 * 1024;
    private Session session, pending;
    private int generation;

    public void connect(String host, String user, String password, Trust trust) throws Exception {
        close();
        final int attempt; synchronized (this) { attempt = generation; }
        final String[] seen = new String[1];
        final boolean[] refused = new boolean[1];
        JSch jsch = new JSch();
        jsch.setHostKeyRepository(new HostKeyRepository() {
            public int check(String name, byte[] key) {
                try {
                    String print = "SHA256:" + Base64.getEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(key));
                    String known = trust.stored(host); seen[0] = print;
                    if (print.equals(known) || trust.confirm(host, print, known)) return OK;
                } catch (Exception ex) { /* treated as refused */ }
                refused[0] = true; return CHANGED;
            }
            public void add(HostKey key, UserInfo info) {}
            public void remove(String name, String type) {}
            public void remove(String name, String type, byte[] key) {}
            public String getKnownHostsRepositoryID() { return "RayWRT"; }
            public HostKey[] getHostKey() { return new HostKey[0]; }
            public HostKey[] getHostKey(String name, String type) { return new HostKey[0]; }
        });
        Session next = jsch.getSession(user, host, 22);
        next.setConfig("StrictHostKeyChecking", "yes");
        next.setConfig("PreferredAuthentications", "password,keyboard-interactive");
        next.setConfig("MaxAuthTries", "1");
        next.setPassword(password);
        next.setServerAliveInterval(10000); next.setServerAliveCountMax(2);
        synchronized (this) { if (generation != attempt) throw new IOException("Cancelled."); pending = next; }
        try {
            // The timeout also covers the time someone spends reading the fingerprint.
            try (java.net.Socket probe = new java.net.Socket()) { probe.connect(new java.net.InetSocketAddress(host, 22), 8000); }
            catch (IOException ex) { throw new LostException("The router does not answer at this address."); }
            next.connect(120000);
            synchronized (this) {
                if (generation != attempt) throw new IOException("Cancelled.");
                if (!seen[0].equals(trust.stored(host))) trust.save(host, seen[0]);
                session = next; pending = null;
            }
        } catch (JSchException ex) {
            next.disconnect();
            if (refused[0]) throw new SecurityException("The router was not trusted.");
            String m = String.valueOf(ex.getMessage());
            if (m.startsWith("Auth") || m.contains("Too many authentication") || m.contains("USERAUTH")) throw new SecurityException("The username or password is wrong.");
            throw new LostException("The router did not answer in time.");
        } catch (Exception ex) { next.disconnect(); throw ex; }
    }

    public String exec(String command, String input, int seconds) throws Exception {
        Session current; synchronized (this) { current = session; }
        if (current == null || !current.isConnected()) throw new LostException("Not connected to the router.");
        ChannelExec channel;
        try { channel = (ChannelExec) current.openChannel("exec"); } catch (JSchException ex) { throw new LostException("Not connected to the router."); }
        ByteArrayOutputStream out = new Limited(), err = new Limited();
        channel.setCommand(command.getBytes(StandardCharsets.UTF_8));
        channel.setInputStream(new ByteArrayInputStream(input.getBytes(StandardCharsets.UTF_8)));
        channel.setOutputStream(out); channel.setErrStream(err);
        long deadline = System.currentTimeMillis() + Math.max(1, Math.min(seconds, 300)) * 1000L;
        try {
            try { channel.connect(10000); } catch (JSchException ex) { throw new LostException("The router did not answer in time."); }
            while (!channel.isClosed()) {
                if (!current.isConnected()) throw new LostException("Not connected to the router.");
                if (System.currentTimeMillis() > deadline) throw new IOException("The router did not answer in time.");
                Thread.sleep(25);
            }
            int status = channel.getExitStatus();
            if (status == -1) throw new LostException("Not connected to the router.");
            if (status != 0) { String m = err.toString("UTF-8").trim(); throw new IOException(m.isEmpty() ? "Router command failed (" + status + ")." : m); }
            return out.toString("UTF-8");
        } finally { channel.disconnect(); }
    }

    private static final class Limited extends ByteArrayOutputStream {
        @Override public synchronized void write(byte[] b, int off, int len) { if (len > LIMIT - count) throw new IllegalStateException("The answer is too large."); super.write(b, off, len); }
        @Override public synchronized void write(int b) { if (count >= LIMIT) throw new IllegalStateException("The answer is too large."); super.write(b); }
    }

    @Override public void close() {
        Session a, b;
        synchronized (this) { generation++; a = session; b = pending; session = null; pending = null; }
        if (a != null) a.disconnect();
        if (b != null) b.disconnect();
    }
}
