# MF269 portable preview audit — 2026-10-18

## Release update — 2026-10-24

The user confirmed the friend's ZTE MF269/OpenWrt 24.10.5 theme, Home/Tools,
Wi-Fi/LTE Internet and Terminal work after installation. This is user-reported
live testing. The original offline audit below is retained as history; controlled
traffic accuracy, MF269 Iran Direct/WireGuard, terminal security and full rollback
acceptance remain unverified. The public archive is now named
`raywrt-theme-1.1.0-mf269-openwrt-24.10.5.tar.gz`.

Release checks repeated: archive checksums/JSON/14 shell scripts, transformed
Terminal JavaScript and mocked package workers PASS; Quick Access state tests
PASS. No new live router modification was performed for this publication.

Target supplied by owner: ZTE MF269 (`zte,mf269`), OpenWrt 24.10.5
`r29087-d9c5716d1d`, kernel 6.6.119, `qualcommax/ipq807x`.

## Result

**OFFLINE CHECKS: PASS. LIVE COMPATIBILITY: PENDING.**
This report does not certify that all features work on the MF269. No friend
router connection, package installation, flash or network changes were performed.

## Corrected during audit

- Exact board/release checks in the MF269 installer.
- LuCI 24.10 `node` template variable in the MF269 header.
- Scoped ACL permits status-refresh and terminal-stop actions without adding
  arbitrary shell execution or wildcard helper access.
- Terminal package worker stops/disables stock ttyd and sets its enable option
  off after successful installation/update. Failure is reported as failure.
- Terminal view has Disconnect and best-effort stop on unload.
- Private backup permissions, configuration backup, prior accounting service
  state capture, helper-specific permissions, and explicit rollback script.
- Reproducible gzip/tar metadata and checksums covering installer/rollback/docs
  as well as payload files.
- MF269 preview blocks the unverified external Passwall installation worker.

## Checks performed

- `python tools/audit-portable.py`: PASS. Verifies every archive member hash,
  JSON parsing, 14 shell scripts, transformed Terminal JavaScript syntax,
  exact board/release guards, ACL entries and absence of broad shell grants.
- Mocked real package worker: PASS. ttyd install stops/disables stock service,
  commits disabled option, never starts stock service, records success.
- Mocked blocked Passwall worker: PASS. Fails explicitly before downloading or
  executing the external installer.
- `node tests/first-run/test-tools-action-dedup.mjs`: PASS. Unknown, failed,
  installed, configured/stopped and running Quick Access states.
- Canonical LuCI resource JavaScript syntax: PASS, 13 files.
- Archive excludes firmware Wi-Fi/DNS first-run scripts, package-index boot
  initialization and network/wireless/firewall configuration files.
- OpenWrt upstream 24.10 Bootstrap templates and package-manager menu checked
  for the relevant template variable and package-manager view conventions.

These are syntax/static and isolated worker checks, not emulation of OpenWrt.
The complete installer and rollback were not executed against a live rootfs.

## Remaining live checks

1. Back up config, install preview and retain SSH access.
2. Login, Home, chart, Tools, menus, stock LTE/network pages, mobile/desktop.
3. Confirm Internet/LTE and existing Wi-Fi remain unchanged.
4. Controlled traffic accounting transfer; standard br-lan assumed, offload
   may undercount. Source accounting follows the current default-route device.
5. WireGuard dependencies, handshake, Iran Direct enable/disable and WAN
   recovery with the friend's actual LTE topology. Not yet validated.
6. ttyd install, authenticated Connect, unauthenticated rejection, Disconnect,
   listener/process cleanup and stock-service disabled state. Not yet validated.
7. Test rollback and inspect service states. Not yet validated.

## Known limitations

- Not an opkg-managed package; install is not transactional. Keep backups.
- Existing third-party dependency packages/feeds must match firmware/kernel.
- Passwall installation is deliberately unavailable in this preview.
- Companion Windows/Android apps still reject theme-only installations.
- Embedded Terminal uses the page protocol on port 7682 while ttyd is launched
  without TLS. HTTPS LuCI needs separate integration work; use the normal LAN
  HTTP LuCI endpoint for this preview's terminal test. Do not expose it to WAN.
- Other models/releases remain outside this preview's installation guards.

See the archive's adjacent `.sha256` for the current checksum. Re-run
`python tools/build-portable.py --mf269` and `python tools/audit-portable.py`
after changing the portable source.
