# RayWRT 1.2.1 for Windows

Install `RayWRT-v1.2.1-Windows-x64-Setup.exe`, or run `RayWRT.exe` directly. .NET is included. Windows 11 already has the WebView2 runtime the app needs; on Windows 10 the app links to it if it is missing.

What it does:

- **Home**: country, flag, IP and ping of the current connection, live download and upload speed, CPU, memory, temperature, uptime and data used per day.
- The app draws its own window buttons. Drag the top of the window to move it and double-click there to maximize.
- **VPN**: choose one VPN or OFF, add WireGuard, AmneziaWG and OpenVPN files, pick normal WireGuard or AWG Auto, Iran direct routing with your own exceptions, check which way a site goes, and Passwall 2 nodes and subscriptions. Needs RayWRT Glass 1.2 or newer on the router.
- **Wi-Fi**: name, password, security and on/off for each band.
- **Devices**: who is online, signal, data used today, and pausing internet for one device.
- **Tools**: ping to 15 game servers, restarts, router password, system log and the web panel.

It is available in English and Persian, light and dark. Connect with the router's address, SSH username and password (port 22), and check the fingerprint the first time. The password is kept in memory while the app is open so it can reconnect, and is never saved. The app only works with RayWRT firmware.

Settings are kept in `%LOCALAPPDATA%\RayWRT`. Fingerprints saved by version 1.1 next to the program are still read.

The interface is shared by both apps and lives in [`app/ui`](../app/ui). `node app/dev/check.mjs` checks it, and `node app/dev/server.mjs root@192.168.1.1` shows it in a browser, read-only.

Build: `dotnet publish companion/RayWRT.Companion.csproj -c Release -o companion/releases/final-v1.2.1-release`, then `makensis companion/installer/RayWRT.nsi`.
