<p align="center">
  <img src="htdocs/luci-static/raywrt/logo.svg" alt="RayWRT logo" width="128" height="128">
</p>
<h1 align="center">RayWRT</h1>
<h3 align="center">OpenWrt Router Dashboard &amp; Companion Apps</h3>
<p align="center">A modern LuCI interface with live traffic stats, VPN controls and Iran Direct routing.<br>Manage your router from the web panel, Windows or Android.</p>
<p align="center">
  <a href="https://github.com/Heygoodbye/RayWRT/releases/tag/v1.4.0"><img src="https://img.shields.io/badge/release-v1.4.0-29ba79" alt="Release v1.4.0"></a>
  <img src="https://img.shields.io/badge/OpenWrt-25.12.5-1685c5" alt="OpenWrt 25.12.5">
  <img src="https://img.shields.io/badge/apps-Windows%20%7C%20Android-29ba79" alt="Windows and Android apps">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-697782" alt="Apache 2.0 license"></a>
</p>
<p align="center"><a href="https://github.com/Heygoodbye/RayWRT/releases/tag/v1.4.0">📥 Download the latest release</a></p>
<p align="center"><a href="english.md">English</a> · <a href="FA.md">فارسی</a></p>

---

> **🧪 The theme installs on any router with OpenWrt 23.05 or newer. The router panel is tested on Google WiFi AC-1304 (Gale), OpenWrt 25.12.5 and 25.12.6. The v1.3.1 theme installer has only been tested on a simulated router so far, so save a backup first.**

RayWRT is a dark green LuCI theme, live dashboard, and router tools package, with Windows and Android companions. Created by [Heygoodbye](https://github.com/Heygoodbye), it uses real router data and keeps native OpenWrt administration accessible.

## 🎨 Install the theme on any router, without flashing

**[Download RayWRT theme 1.3.1](https://github.com/Heygoodbye/RayWRT/releases/download/v1.4.0/raywrt-theme-1.3.1.tar.gz)** · [Guide / راهنما](glass/theme/README.md)

It needs OpenWrt 23.05 or newer with LuCI and firewall4, and about 4 MB of free space. Save a backup, copy the file to `/tmp` on the router, and run over SSH:

```sh
cd /tmp && tar xzf raywrt-theme-1.3.1.tar.gz && sh raywrt-theme/install.sh
```

Network, Wi-Fi, DNS and firewall settings are not changed. To remove it and get the earlier files back: `sh /root/raywrt-theme-backup/install.sh uninstall`. WireGuard, OpenVPN, AmneziaWG, Passwall and the terminal need their own packages; automatic Passwall installation works only on OpenWrt 25.12. The Windows app 1.3.1 also connects to routers that have only this theme.

## 🆕 What’s new in v1.4.0

The Windows app can set the DNS servers for the whole router, under Tools. It has a list of 77 Iranian servers and the big world ones, or you can type your own (IPv4). "Test all" checks every server from the router and shows which ones answer, how fast, and which ones filter sites. If a new DNS does not work, the earlier one returns. Only the Windows app changed; the router panel and theme are still v1.3.1 and Android is still v1.2. [Details](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.4.0)

## 🆕 What’s new in v1.3.1

A VPN that is still connecting can now be stopped with "Stop and turn off" or OFF; before, OFF could be refused for several minutes. Update both the router panel and the Windows app to v1.3.1 for this. The Windows app also recognises routers where RayWRT was installed on a plain OpenWrt image. The Android app is still v1.2. [Details](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.3.1)

## 🆕 What’s new in v1.3.0

The Windows app gains a terminal, file sending to the router, backup and restore, firmware install, factory reset, and updates that install themselves after one click. The terminal and file sending also work on routers without RayWRT. The router panel is still v1.2.1 and the Android app is still v1.2. [Details](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.3.0)

## 🆕 What’s new in v1.2.1

The router reconnects the chosen VPN by itself when it stops working. The Windows app no longer has the Windows frame; its window buttons are part of the app. The Android app is still v1.2. [Details](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.2.1).

## What’s new in v1.2

The Windows and Android apps are rebuilt with a shared Liquid Glass interface in English and Persian. The router panel gains VPN ROUTING, OpenVPN and AmneziaWG support, and per-device internet pause. There is no new firmware image: the base firmware is still v1.1, and the new panel installs from `raywrt-glass.tar.gz`. [All changes and install steps](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.2).

## What’s new in v1.1

Fixed preserved-settings boot recovery when the selected WireGuard peer never handshakes or stalls with keepalive enabled (temporary WAN fallback, not a kill switch), boot/upgrade usage totals and the Internet chart; reduced unused dashboard data requests while keeping fast refresh. Apps now verify RayWRT firmware, fix WPA2/WPA3 Wi-Fi saving, and improve connection stability. [Full English / Persian release notes](RELEASE_NOTES_v1.1.md).

## 🧪 Compatibility and status

| Component | Target |
| --- | --- |
| Router | Google WiFi AC-1304 (Gale) |
| OpenWrt | 25.12.5 / r33051-f5dae5ece4 |
| Target / profile | ipq40xx/chromium / google_wifi |
| Firmware package | RayWRT 1.1.0 |
| Windows companion | Windows x64, WPF / .NET |
| Android companion | Android 8.0 or newer |

✅ Build, metadata, payload inspection, and checksum checks passed.

📦 RayWRT v1.1 is published as a regular GitHub release. Build and image verification passed; formal clean-sysupgrade acceptance is still **pending**. App versions are independent of the firmware version.

## 📊 LuCI and dashboard

- Dark interface with green accents, rounded cards, shadows, and a decorative background toggle.
- Collapsible desktop sidebar, settings search, and native application submenus.
- Responsive mobile layout with Home, Tools, Passwall, Terminal, and More in a floating bottom dock.
- Live CPU, memory, uptime, Total Used, firmware/kernel, local time, load, and writable storage.
- WAN status/IP, live download/upload speeds, and recent traffic chart.
- Network overview and known devices with IP, connection information, download, upload, and daily usage.
- Wi-Fi radio/SSID status, native settings links, backup/upgrade, and reboot shortcuts.

![LuCI dashboard](docs/screenshots/dashboard.png)

Device identification uses DHCP, neighbour information, and Wi-Fi associations. Unknown devices remain unknown. Temperature appears only with a usable CPU/SoC sensor; Gale has no verified CPU reading. WAN Connected describes interface state, not proven Internet reachability.

## 🧰 RayWRT Tools

- Quick Access and grouped VPN, Network, System, Diagnostics, and Advanced tools.
- Separate installed, configured, and running states.
- Package manager/architecture detection, feed checks, free space, and install logs.
- Background installation/routing jobs with progress polling to avoid long LuCI XHR requests.
- Passwall 2, WireGuard, Xray, sing-box, OpenVPN, and ttyd integration where packages are available.
- Interfaces, routing, firewall, Wi-Fi, packages, backup, storage/memory, and logs shortcuts.
- Native OpenVPN manager routing and native WireGuard interface support.

Optional packages install on demand. Listing a tool does not mean it is bundled or running. Passwall on this APK target uses a signed feed and handles the ip-tiny/ip-full provider conflict in one transaction. Installed but stopped or unconfigured still counts as installed.

![RayWRT Tools](docs/screenshots/raywrt-tools.png)

![System information and tools](docs/screenshots/system-tools.png)

## 📈 Data Usage

WAN totals, download/upload, today, yesterday, last 7/30 days, per-device traffic, and daily history. Overview, Devices, History, Diagnostics, and Settings provide accounting controls, configurable retention/save interval, and confirmed history clearing. Live counters stay in RAM; daily aggregates are saved periodically.

These are recorded statistics rather than ISP billing figures. WAN and device totals can differ because router-originated traffic and device attribution use different accounting boundaries.

![Data Usage](docs/screenshots/data-usage.png)

## 🇮🇷 WireGuard Iran Direct routing

Iranian **IPv4** ranges use the selected regular WAN; other IPv4 traffic follows the selected WireGuard default route. Choose the tunnel and WAN separately, update/validate the Iran list, and view range count, last update, and route state. A dedicated nftables table and policy routing keep this feature independent of Passwall 2. The list is validated before use and refreshes periodically while enabled. Upstream list updates are scheduled every six hours. Range counts can change as adjacent ranges are merged or the upstream data changes.

Enable activates the selected full-tunnel interface and prepares its default route if needed, restoring its activation changes when the route check fails. Disable, or deletion of the selected interface, cleans up RayWRT policy. IPv6 is unchanged. A valid peer allowing `0.0.0.0/0`, reachable endpoint, and suitable firewall are required. Route/interface state does not verify a recent handshake. No personal VPN keys, endpoints, or configurations are bundled.

![Iran Direct routing](docs/screenshots/wireguard-iran-routing.png)

## 💻 Embedded terminal

The embedded root terminal uses ttyd and xterm.js inside LuCI, with Connect, Disconnect/Stop, status reporting, and responsive layout. Access uses the LuCI/RayWRT session and lifecycle helper. Stop the session when finished; it has router administrator privileges.

## 🎮 Gaming diagnostics

Tests run concurrently from the router to the OpenWrt website and EU servers for:

- World of Warcraft
- League of Legends EUW / EUNE
- Escape from Tarkov
- World of Tanks
- Fortnite in Germany, France, and the UK
- PUBG

Results show ping, packet loss, reply counts, and the average and range across each game's servers. Previous results stay visible while Testing appears beside a new run. Raw game IP addresses are hidden behind server names or numbers. These are ICMP tests; in-game latency may differ.

![Gaming diagnostics](docs/screenshots/gaming-diagnostics.png)

## 📱 Windows / Android app features

| Area | Features |
| --- | --- |
| 🔌 Router connection | SSH login, connection status, refresh, and SSH fingerprint confirmation. Passwords are not saved. |
| 🌐 Passwall 2 | Enable/disable, switch nodes, add a node link or subscription, manually update subscriptions, delete eligible configurations, and open LuCI. |
| 🛡️ WireGuard | View/connect/disconnect tunnels; import a `.conf` file or pasted configuration; assign the imported interface to the WAN firewall zone; synchronize the selected tunnel with RayWRT Iran Direct routing. |
| 🧰 Router tools | Test the 15 configured diagnostic endpoints, manage 2.4/5 GHz Wi-Fi, change SSID/password, and confirm reboot. |
| 🎨 Design | The same Liquid Glass interface on Windows and Android, in English and Persian, light and dark. |

Both apps read real UCI/ubus state through SSH. The 15-endpoint set includes the OpenWrt website alongside EU game endpoints. SSH Connected describes the session; WireGuard Connected describes interface state, not Internet access or handshake. Apps need sufficient router permissions and manage router tunnels rather than creating a local phone/PC VPN.

These screenshots show the v1.1 Windows app; v1.2 has a new design, the same on Windows and Android.

<p><img src="docs/screenshots/windows-passwall.png" alt="Windows Passwall controls" width="360"> <img src="docs/screenshots/windows-router-tools.png" alt="Windows router tools" width="360"></p>

## 📥 Downloads

1. [RayWRT theme — any router with OpenWrt 23.05 or newer](https://github.com/Heygoodbye/RayWRT/releases/download/v1.4.0/raywrt-theme-1.3.1.tar.gz)
2. [Windows x64 installer](https://github.com/Heygoodbye/RayWRT/releases/download/v1.4.0/RayWRT-v1.4.0-Windows-x64-Setup.exe)
3. [Router panel update, RayWRT Glass — only for Gale routers that already have RayWRT](https://github.com/Heygoodbye/RayWRT/releases/download/v1.4.0/raywrt-glass.tar.gz)

The files of older releases, including the Gale firmware image and the Android app, are no longer offered for download.

Release notes and SHA256 checksums: [v1.4.0](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.4.0)

## 🚀 Installation

### Router

If the router does not run OpenWrt yet, install the official image for your model first; for Google WiFi, follow the [OpenWrt guide](https://openwrt.org/toh/google/wifi). Then install the [RayWRT theme](#-install-the-theme-on-any-router-without-flashing). After every OpenWrt upgrade, install the theme again.

### Windows app

1. Download `RayWRT-v1.4.0-Windows-x64-Setup.exe` and run the installer on Windows x64.
2. Open RayWRT, enter your router's LAN address, SSH username (usually `root`), and password, then connect.
3. Compare the displayed SSH fingerprint with your router's known fingerprint before accepting it. Your computer must be able to reach the router and SSH must be enabled.

### Android app

1. The APK is not offered for download at the moment. Build it with `android/build.ps1`; see the [Android instructions](android/README.md).
2. Allow **Install unknown apps** for the browser or file manager used to open the APK, then install it. You can disable that permission afterward.
3. Join the router's network, open RayWRT, enter its SSH address/username/password, and verify the fingerprint before connecting.

The apps control the router; installing an app does not flash firmware or create a VPN on your phone or computer.

## 🔧 Source and builds

| Path | Contents |
| --- | --- |
| `htdocs/`, `ucode/`, `root/`, `Makefile` | LuCI interface, templates, backend helpers, services, ACLs, and package metadata |
| `companion/` | Windows application source and installer |
| `app/` | Interface shared by both apps |
| `glass/` | RayWRT Glass router panel, installer and tests |
| `android/` | Android source, build script, tests, and library license notices |
| `tests/` | Router-related fixture tests |
| `release/raywrt-1.1.0-gale/` | Pinned build inputs and frozen firmware package source |
| `docs/screenshots/` | Dashboard and application screenshots |

Follow [the Gale guide](BUILD_GALE_1.1.0.md) and [portable Linux build guide](release/raywrt-1.1.0-gale/BUILD.md) in Ubuntu/WSL2. Keep pinned OpenWrt/feed revisions and profile `google_wifi`. Expected image: `raywrt-1.1.0-gale-sysupgrade.bin`. Back up before upgrading and follow [Gale recovery preparation](release/raywrt-1.1.0-gale/GALE_RECOVERY.md); verify metadata and SHA256. Fresh stock APs use `RayWRT` on both bands; custom SSIDs are preserved on upgrade.

Build Windows with `companion/RayWRT.Companion.csproj` and its .NET SDK. See [Android instructions](android/README.md) and `android/build.ps1`; the script obtains tools and creates a local signing key. Signing keys, backups, and build caches are excluded from Git. Get the theme, Windows x64 installer and router panel from [GitHub Releases](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.4.0).

## 🙏 License and credits

RayWRT source uses [Apache-2.0](LICENSE). Third-party components retain their licenses; see the xterm.js license and Android notices.

- [OpenWrt](https://github.com/openwrt/openwrt) and [LuCI](https://github.com/openwrt/luci): firmware, UCI/ubus, native administration, and theme/package infrastructure.
- [farshidmousavii/iran-ip-ranges](https://github.com/farshidmousavii/iran-ip-ranges): Iran IPv4 list (MIT).
- [Openwrt-Passwall/openwrt-passwall2](https://github.com/Openwrt-Passwall/openwrt-passwall2): Passwall 2 manager.
- [Openwrt-Passwall/openwrt-passwall-build](https://github.com/Openwrt-Passwall/openwrt-passwall-build): Passwall APK feed/build infrastructure.
- [saeed9400/IRAN_Passwall2](https://github.com/saeed9400/IRAN_Passwall2): Iran-routing inspiration and installer reference for compatible opkg firmware; its opkg script is not run on this APK target.
- [WireGuard](https://www.wireguard.com/), [Xray-core](https://github.com/XTLS/Xray-core), [sing-box](https://github.com/SagerNet/sing-box), and [OpenVPN](https://github.com/OpenVPN/openvpn): optional VPN/proxy components.
- [ttyd](https://github.com/tsl0922/ttyd) and [xterm.js](https://github.com/xtermjs/xterm.js): terminal transport/rendering.
- [SSH.NET](https://github.com/sshnet/SSH.NET): Windows SSH; [mwiede/JSch](https://github.com/mwiede/jsch) and [Bouncy Castle](https://github.com/bcgit/bc-java): Android SSH/cryptography.
- [.NET](https://github.com/dotnet/runtime) and [NSIS](https://nsis.sourceforge.io/): Windows runtime/installer.

Thanks to these projects and their contributors 💚 RayWRT is independent and is not an official Google or upstream-project product.
