# RayWRT 1.2 for Android

Install `RayWRT-v1.2-Android-universal.apk` on Android 8 or newer. It has the same package name and signing key as version 1.1, so it installs as an update.

What it does:

- **Home**: country, flag, IP and ping of the current connection, live download and upload speed, CPU, memory, temperature, uptime and data used per day.
- **VPN**: choose one VPN or OFF, add WireGuard, AmneziaWG and OpenVPN files, pick normal WireGuard or AWG Auto, Iran direct routing with your own exceptions, check which way a site goes, and Passwall 2 nodes and subscriptions. Needs RayWRT Glass 1.2 or newer on the router.
- **Wi-Fi**: name, password, security and on/off for each band.
- **Devices**: who is online, signal, data used today, and pausing internet for one device.
- **Tools**: ping to 15 game servers, restarts, router password, system log and the web panel.

It is available in English and Persian, light and dark. Connect with the router's address, SSH username and password (port 22), and check the fingerprint the first time. The password is kept in memory while the app is open so it can reconnect, and is never saved. The app only works with RayWRT firmware.

The interface is shared by both apps and lives in [`app/ui`](../app/ui). `node app/dev/check.mjs` checks it, and `node app/dev/server.mjs root@192.168.1.1` shows it in a browser, read-only.

Build: `./android/build.ps1`. Add `-Debug` for a build that can be inspected; do not share that one.
