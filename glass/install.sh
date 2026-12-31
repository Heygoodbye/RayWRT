#!/bin/sh
# Installs RayWRT Glass from this folder's files/. Everything it replaces is
# saved first, and any failed check puts it all back.
set -u
umask 022
here=$(cd "$(dirname "$0")" && pwd)
save=/root/raywrt-glass-rollback
say() { echo "$*"; }
restart() { rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache; /etc/init.d/rpcd reload >/dev/null 2>&1; for s in raywrt-usage raywrt-device-usage raywrt-wireguard-split; do /etc/init.d/$s restart >/dev/null 2>&1; done; [ ! -x /etc/init.d/raywrt-vpn-watch ] || { /etc/init.d/raywrt-vpn-watch enable; /etc/init.d/raywrt-vpn-watch restart >/dev/null 2>&1; }; }

rollback() {
  [ -f "$save/new.list" ] || { say 'No RayWRT Glass install to roll back.'; return 1; }
  [ ! -x /usr/libexec/raywrt-vpn ] || [ ! -s "$save/vpn" ] || [ "$(/usr/libexec/raywrt-vpn list | sed -n 's/^active=//p')" = "$(cat "$save/vpn")" ] || /usr/libexec/raywrt-vpn activate "$(cat "$save/vpn")"
  [ ! -x /etc/init.d/raywrt-vpn-watch ] || { /etc/init.d/raywrt-vpn-watch stop; /etc/init.d/raywrt-vpn-watch disable; } >/dev/null 2>&1
  /usr/libexec/raywrt-wireguard-split cleanup >/dev/null 2>&1
  while read -r f; do rm -f "/$f"; done <"$save/new.list"
  tar xzf "$save/old.tar.gz" -C / || { say "Restore failed. Original files are in $save/old.tar.gz"; return 1; }
  uci set luci.main.mediaurlbase="$(cat "$save/theme")"; uci -q delete luci.themes.RayWRTGlass; uci commit luci
  rmdir /www/luci-static/raywrt-glass/flags /www/luci-static/raywrt-glass /www/luci-static/resources/view/raywrt-glass /usr/share/ucode/luci/template/themes/raywrt-glass 2>/dev/null
  # The old service does not know the new lists' table layout, so start clean.
  nft delete table ip raywrt_wg_split 2>/dev/null; nft delete table inet raywrt_device_usage 2>/dev/null; rm -f /tmp/raywrt-wg-split-applied
  restart; mv "$save" "$save.done.$(date +%s)"; say 'The previous RayWRT theme and scripts are back.'
}
[ "${1:-}" != rollback ] || { rollback; exit $?; }

[ -x /usr/libexec/raywrt-wireguard-split ] && [ -f /www/luci-static/raywrt/base.css ] || { say 'RayWRT is not installed here.'; exit 1; }
command -v flock >/dev/null && command -v nft >/dev/null || { say 'flock and nft are required.'; exit 1; }
[ ! -e "$save" ] || { say "Already installed. Run: sh $0 rollback"; exit 1; }
cd "$here/files" || exit 1
for f in usr/libexec/* etc/init.d/* etc/hotplug.d/iface/*; do sh -n "$f" || exit 1; done
for f in usr/share/luci/menu.d/*.json usr/share/rpcd/acl.d/*.json; do jsonfilter -i "$f" -e '@' >/dev/null || { say "Bad JSON: $f"; exit 1; }; done

mkdir -p "$save" && chmod 700 "$save" || exit 1
find . -type f | sed 's#^\./##' >"$save/all.list"
: >"$save/new.list"; : >"$save/old.list"
while read -r f; do if [ -e "/$f" ]; then echo "$f" >>"$save/old.list"; else echo "$f" >>"$save/new.list"; fi; done <"$save/all.list"
tar czf "$save/old.tar.gz" -C / -T "$save/old.list" && tar tzf "$save/old.tar.gz" >/dev/null || { rm -rf "$save"; say 'Could not save the current files; nothing was changed.'; exit 1; }
uci -q get luci.main.mediaurlbase >"$save/theme"; cp "$here/install.sh" "$save/install.sh"

was=$(/usr/libexec/raywrt-wireguard-split status | sed -n 's/^state=//p')
while read -r f; do
  mkdir -p "/$(dirname "$f")"
  case "$f" in usr/libexec/*|etc/init.d/*) mode=755;; *) mode=644;; esac
  cp "$f" "/$f.glass-new" && chmod "$mode" "/$f.glass-new" && mv -f "/$f.glass-new" "/$f" || { say "Could not write /$f"; rollback; exit 1; }
done <"$save/all.list"
uci set luci.themes.RayWRTGlass=/luci-static/raywrt-glass; uci set luci.main.mediaurlbase=/luci-static/raywrt-glass; uci commit luci
restart

n=0; now=
while [ "$n" -lt 25 ]; do
  now=$(/usr/libexec/raywrt-wireguard-split status | sed -n 's/^state=//p')
  [ "$now" = "$was" ] && break
  sleep 1; n=$((n + 1))
done
code=$(curl -s -o /tmp/raywrt-glass-page -w '%{http_code}' http://127.0.0.1/cgi-bin/luci/)
if [ "$now" != "$was" ]; then say "Routing was '$was' and is now '$now'."; rollback; exit 1; fi
if ! grep -q raywrt-glass/glass.css /tmp/raywrt-glass-page; then say "The login page did not load (HTTP $code)."; rollback; exit 1; fi
rm -f /tmp/raywrt-glass-page
say "RayWRT Glass is installed. Routing: $now. To undo: sh $save/install.sh rollback"
