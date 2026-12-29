#!/bin/sh
# Installs the checksum-verified AmneziaWG packages, then the user's own AWG Auto
# installer, unmodified. With the packages present it skips its GitHub script.
set -u
here=$(cd "$(dirname "$0")" && pwd); cd "$here/pkgs" || exit 1
log=/tmp/raywrt-awg-install.log; exec >"$log" 2>&1
sha256sum -c SHA256SUMS || { echo RESULT=bad-checksum; exit 1; }
b=/root/raywrt-awg-backup-$(date +%Y%m%d%H%M%S); mkdir -p "$b" && chmod 700 "$b" && cp /etc/config/network /etc/config/firewall /etc/config/dhcp /etc/config/raywrt /etc/config/passwall2 "$b/" || { echo RESULT=no-backup; exit 1; }
echo "backup=$b"
if ! command -v awg >/dev/null; then apk add --allow-untrusted ./*.apk || { echo RESULT=apk-failed; exit 1; }; fi
modprobe amneziawg; [ -d /sys/module/amneziawg ] || { echo RESULT=no-module; exit 1; }
sh "$here/awg-auto-install.sh" </dev/null || { echo RESULT=awg-auto-failed; exit 1; }
/etc/init.d/awg-auto disable
for f in network firewall dhcp; do cmp "/etc/config/$f" "$b/$f" || echo "changed: $f"; done
# netifd learns new protocols only when it starts.
/etc/init.d/network restart; n=0
while [ "$n" -lt 60 ]; do [ "$(/usr/libexec/raywrt-wireguard-split status | sed -n 's/^state=//p')" = active ] && break; sleep 1; n=$((n+1)); done
ubus call network get_proto_handlers | grep -q '"amneziawg"' && echo proto=ok || echo proto=missing
echo "routing=$(/usr/libexec/raywrt-wireguard-split status | sed -n 's/^state=//p') after ${n}s"
echo RESULT=done
