> **Old version. / نسخهٔ قدیمی.** The current theme for all routers: [RayWRT theme 1.3.1](../glass/theme/README.md)

# RayWRT portable installation preview

This archive installs RayWRT 1.1.0 theme, dashboard, Tools, traffic accounting,
diagnostics, Terminal integration, WireGuard/Iran Direct integration and Passwall
integration on an existing OpenWrt installation. It is not a sysupgrade image
and does not contain personal VPN configurations.

## Compatibility

Currently restricted to OpenWrt 25.12.x with current LuCI (ucode templates),
firewall4/nftables and sufficient writable storage. The scripts/assets have no
CPU-specific binaries. Router models other than Google WiFi AC-1304 Gale have
not been tested. Do not advertise this preview as compatible with every router.
Per-device accounting currently assumes the standard `br-lan` LAN bridge.
Hardware offloading and unusual network layouts can affect accounting.

WireGuard needs matching kernel modules, wireguard-tools and luci-proto-wireguard.
Terminal needs ttyd. Passwall/OpenVPN need their own compatible packages/feeds.
The bundle supplies integrations, not these binaries. Availability depends on
the firmware version and CPU architecture. Installers retain their existing
compatibility checks. The Windows/Android companion apps currently reject
theme-only installations; this bundle does not remove that restriction.

## Install

1. Back up the router configuration in LuCI before starting.
2. Install LuCI and firewall4 from feeds matching your installed firmware if
   they are absent. Do not mix feeds from different releases.
3. Copy `raywrt-1.1.0-portable.tar.gz` to the router's `/tmp` using SCP.
4. Connect over SSH as root and run:

```sh
cd /tmp
tar -xzf raywrt-1.1.0-portable.tar.gz
cd raywrt-portable
sh install.sh
```

The installer checks payload hashes and free space, saves overwritten files in
`/etc/raywrt-portable-backup`, activates RayWRT and starts traffic accounting.
It preserves existing RayWRT config and does not change Wi-Fi SSIDs, DNS,
network/firewall configuration, root password or VPN settings. It does not
enable Iran Direct or start ttyd. It does not flash or reboot the router.
Installation is not a package-manager transaction; interruption or a service
failure can leave a partial install. Keep your configuration backup.

Sign out/in and hard-refresh LuCI after installation. To switch the appearance
back, choose your previous theme under System → System → Language and Style.
That changes appearance only; it does not uninstall backend services.

For overlay rollback, disable RayWRT Iran Direct first if enabled, then run
`sh /etc/raywrt-portable-backup/uninstall.sh`. It restores overwritten files
and the old theme and restores the recorded accounting service state. It keeps
usage history and backups and does not remove later-installed packages.

## Status

Local archive/payload validation only. Live installation and feature testing on
stock OpenWrt and additional routers are pending. This is a preview, not a
validated universal release. Original project and upstream license notices are
included. Build again on Windows with `python tools/build-portable.py`; no VM is
needed to create this script/assets bundle.
