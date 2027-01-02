# RayWRT 1.4.0 for Windows

Install `RayWRT-v1.4.0-Windows-x64-Setup.exe`, or run `RayWRT.exe` directly. .NET is included. Windows 11 already has the WebView2 runtime the app needs; on Windows 10 the app links to it if it is missing.

What it does:

- **Home**: country, flag, IP and ping of the current connection, live download and upload speed, CPU, memory, temperature, uptime and data used per day.
- The app draws its own window buttons. Drag the top of the window to move it and double-click there to maximize.
- **VPN**: choose one VPN or OFF, add WireGuard, AmneziaWG and OpenVPN files, pick normal WireGuard or AWG Auto, Iran direct routing with your own exceptions, check which way a site goes, and Passwall 2 nodes and subscriptions. Needs RayWRT Glass 1.2 or newer on the router.
- **Wi-Fi**: name, password, security and on/off for each band.
- **Devices**: who is online, signal, data used today, and pausing internet for one device.
- **Tools**: ping to 15 game servers, restarts, router password, system log and the web panel.

It is available in English and Persian, light and dark. Connect with the router's address, SSH username and password (port 22), and check the fingerprint the first time. The password is kept in memory while the app is open so it can reconnect, and is never saved. On a router without RayWRT firmware only the terminal and file sending are available.

Settings are kept in `%LOCALAPPDATA%\RayWRT`. Fingerprints saved by version 1.1 next to the program are still read.

The interface is shared by both apps and lives in [`app/ui`](../app/ui). `node app/dev/check.mjs` checks it, and `node app/dev/server.mjs root@192.168.1.1` shows it in a browser, read-only.

Build: `dotnet publish companion/RayWRT.Companion.csproj -c Release -o companion/releases/final-v1.4.0-release`, then `makensis companion/installer/RayWRT.nsi`.

## New in 1.3.0

- Terminal: a full router shell inside the app. It works on any router with SSH, also without RayWRT.
- File sending: choose files or drop them on the Terminal page. Each file is checked after copying, and an existing file is only replaced after you agree.
- Backup and firmware (Tools): save a backup, restore a backup, install a firmware file made for your router, or reset to factory settings. The file is checked first and every step asks for confirmation. A backup contains passwords and VPN keys, so keep it private.
- App updates: RayWRT looks for a new release on GitHub, shows a notice, and after one click downloads it, checks its SHA-256 and installs it. This works for copies installed with the installer.

## New in 1.3.1

- A VPN that is still connecting can be stopped: use "Stop and turn off" or choose OFF. It needs the router panel from the same release.
- The app also works when RayWRT was installed on a plain OpenWrt image.

## New in 1.4.0

- Choose the DNS servers for the whole network under Tools, from a list of 77 Iranian servers and the big world ones. One button tests them all from the router and sorts them by speed. They are tested first, and the earlier ones return if the new ones do not work.
