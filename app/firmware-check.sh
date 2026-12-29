#!/bin/sh
# Read-only RayWRT firmware identity check. Do not pin mutable build contents.
set -eu
deny() { echo "RayWRT firmware could not be verified: $1. Stock OpenWrt and theme-only installations are not supported by this app." >&2; exit 1; }
[ -s /rom/etc/config/raywrt ] || deny 'RayWRT configuration is missing from the firmware image (/rom/etc/config/raywrt)'
[ -s /rom/usr/libexec/raywrt-tools ] || deny 'RayWRT tools are missing from the firmware image (/rom/usr/libexec/raywrt-tools)'
branded=0
for header in /rom/usr/share/ucode/luci/template/themes/raywrt/header.ut /rom/usr/lib/lua/luci/view/themes/raywrt/header.htm; do
    if [ -r "$header" ] && grep -q 'RayWRT' "$header"; then branded=1; break; fi
done
[ "$branded" = 1 ] || deny 'RayWRT branding is missing from the firmware image'
printf 'RAYWRT_FIRMWARE_OK\n'
