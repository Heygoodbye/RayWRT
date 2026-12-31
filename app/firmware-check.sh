#!/bin/sh
# Read-only RayWRT firmware identity check. Do not pin mutable build contents.
set -eu
deny() { echo "RayWRT firmware could not be verified: $1. This app needs a router with RayWRT." >&2; exit 1; }
# RayWRT may be part of the image (/rom) or put back after a plain OpenWrt upgrade.
[ -s /etc/config/raywrt ] || deny 'RayWRT configuration is missing (/etc/config/raywrt)'
[ -s /usr/libexec/raywrt-tools ] || deny 'RayWRT tools are missing (/usr/libexec/raywrt-tools)'
grep -qs 'RayWRT' /usr/share/ucode/luci/template/themes/raywrt/header.ut /usr/lib/lua/luci/view/themes/raywrt/header.htm || deny 'the RayWRT theme is missing'
printf 'RAYWRT_FIRMWARE_OK\n'
