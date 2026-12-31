#!/bin/sh
# Updates an installed RayWRT Glass. Changed files are saved first and a failed
# check puts them back. The full rollback in /root/raywrt-glass-rollback stays valid.
set -u
umask 022
here=$(cd "$(dirname "$0")" && pwd)
base=/root/raywrt-glass-rollback
old=/root/raywrt-glass-update
helper=/usr/libexec/raywrt-wireguard-split
state() { $helper status | sed -n 's/^state=//p'; }
settle() { n=0; while [ "$n" -lt 40 ]; do now=$(state); [ "$now" = "$1" ] && return 0; sleep 1; n=$((n + 1)); done; return 1; }
restart() { rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache; /etc/init.d/rpcd reload >/dev/null 2>&1; /etc/init.d/raywrt-wireguard-split restart >/dev/null 2>&1; [ ! -x /etc/init.d/raywrt-vpn-watch ] || { /etc/init.d/raywrt-vpn-watch enable; /etc/init.d/raywrt-vpn-watch restart >/dev/null 2>&1; }; }
undo() {
  [ -f "$old/old.tar.gz" ] || { echo 'No update to undo.'; return 1; }
  # Go back to the original tunnel before the VPN switcher disappears.
  first=$(cat "$old/vpn"); [ ! -x /usr/libexec/raywrt-vpn ] || [ "$(/usr/libexec/raywrt-vpn list | sed -n 's/^active=//p')" = "$first" ] || /usr/libexec/raywrt-vpn activate "$first"
  [ ! -x /etc/init.d/raywrt-vpn-watch ] || { /etc/init.d/raywrt-vpn-watch stop; /etc/init.d/raywrt-vpn-watch disable; } >/dev/null 2>&1
  $helper cleanup >/dev/null 2>&1
  while read -r f; do rm -f "/$f"; done <"$old/new.list"
  tar xzf "$old/old.tar.gz" -C / || { echo "Restore failed. Files are in $old/old.tar.gz"; return 1; }
  cp "$old/install.sh" "$base/install.sh"; cp "$old/base-new.list" "$base/new.list"
  [ -x /usr/libexec/raywrt-vpn ] || { uci -q delete raywrt.vpn; uci commit raywrt; }
  restart; mv "$old" "$old.undone.$(date +%s)"; echo 'The version before this update is back. AmneziaWG and AWG Auto stay installed but off.'
}
[ "${1:-}" != undo ] || { undo; exit $?; }
[ -f "$base/old.tar.gz" ] || { echo 'RayWRT Glass is not installed; run install.sh.'; exit 1; }
cd "$here/files" || exit 1
for f in usr/libexec/*; do sh -n "$f" || exit 1; done
for f in usr/share/luci/menu.d/*.json usr/share/rpcd/acl.d/*.json; do jsonfilter -i "$f" -e '@' >/dev/null || { echo "Bad JSON: $f"; exit 1; }; done
list=$(find . -type f | sed 's#^\./##' | while read -r f; do cmp -s "$f" "/$f" || echo "$f"; done)
[ -n "$list" ] || { echo 'Already up to date.'; exit 0; }
[ "${1:-}" != plan ] || { echo "$list"; exit 0; }
[ ! -e "$old" ] || mv "$old" "$old.$(date +%s)"
mkdir -p "$old" && chmod 700 "$old" && cp "$base/install.sh" "$old/install.sh" && cp "$base/new.list" "$old/base-new.list" && cp "$here/update.sh" "$old/update.sh" || exit 1
: >"$old/new.list"; : >"$old/old.list"
for f in $list; do if [ -e "/$f" ]; then echo "$f" >>"$old/old.list"; else echo "$f" >>"$old/new.list"; fi; done
tar czf "$old/old.tar.gz" -C / -T "$old/old.list" && tar tzf "$old/old.tar.gz" >/dev/null || { echo 'Could not save the current files; nothing was changed.'; exit 1; }
sh "$here/files/usr/libexec/raywrt-vpn" list | sed -n 's/^active=//p' >"$old/vpn"
was=$(state)
cat "$old/new.list" >>"$base/new.list"
for f in $list; do
  case "$f" in usr/libexec/*|etc/init.d/*) mode=755;; *) mode=644;; esac
  mkdir -p "/$(dirname "$f")"
  cp "$f" "/$f.glass-new" && chmod "$mode" "/$f.glass-new" && mv -f "/$f.glass-new" "/$f" || { echo "Could not write /$f"; undo; exit 1; }
done
cp "$here/install.sh" "$base/install.sh"; [ -s "$base/vpn" ] || cp "$old/vpn" "$base/vpn"
restart
settle "$was" || { echo "Routing was '$was' and is now '$now'."; undo; exit 1; }
curl -s -m 15 http://127.0.0.1/cgi-bin/luci/ | grep -q raywrt-glass/glass.css || { echo 'The login page did not load.'; undo; exit 1; }
echo "Updated. Routing: $now. To undo: sh $old/update.sh undo"
