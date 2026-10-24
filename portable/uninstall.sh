#!/bin/sh
# Restore only files/configuration recorded by this overlay installer.
set -eu
umask 077
[ "$(id -u)" = 0 ] || exit 1
backup=/etc/raywrt-portable-backup
[ -f "$backup/installed-files" ] && [ -f "$backup/luci-config" ] || { echo 'No complete backup found.'; exit 1; }
# Routing changes made after installation require explicit cleanup first.
[ "$(uci -q get raywrt.wireguard_split.enabled || echo 0)" != 1 ] || {
  echo 'Disable RayWRT Iran Direct in the UI before rollback.'; exit 1;
}
[ ! -x /usr/libexec/raywrt-terminal ] || /usr/libexec/raywrt-terminal stop
for service in raywrt-usage raywrt-device-usage; do
  [ ! -x "/etc/init.d/$service" ] || { "/etc/init.d/$service" stop; "/etc/init.d/$service" disable; }
done
while IFS= read -r target; do
  case "$target" in www/luci-static/*|usr/libexec/raywrt-*|usr/share/ucode/luci/template/themes/raywrt/*|usr/share/luci/menu.d/luci-theme-raywrt.json|usr/share/rpcd/acl.d/luci-theme-raywrt.json|usr/share/raywrt/licenses/*|etc/init.d/raywrt-*|lib/upgrade/keep.d/raywrt) ;; *) echo "Unexpected backup path: $target"; exit 1;; esac
  if [ -f "$backup/files/$target" ]; then cp -p "$backup/files/$target" "/$target"; else rm -f "/$target"; fi
done < "$backup/installed-files"
# Restore only the theme settings, leaving other later LuCI changes intact.
previous=$(cat "$backup/previous-theme")
uci set "luci.main.mediaurlbase=${previous:-/luci-static/bootstrap}"
old_theme=$(sed -n "s/^[[:space:]]*option[[:space:]]*RayWRT[[:space:]]*'\([^']*\)'.*/\1/p" "$backup/luci-config" | head -n 1)
if [ -n "$old_theme" ]; then uci set "luci.themes.RayWRT=$old_theme"; else uci -q delete luci.themes.RayWRT || true; fi
uci commit luci
if [ -f "$backup/raywrt-config" ]; then cp -p "$backup/raywrt-config" /etc/config/raywrt; else rm -f /etc/config/raywrt; fi
while read -r service enabled running; do
  [ ! -x "/etc/init.d/$service" ] || {
    [ "$enabled" != yes ] || "/etc/init.d/$service" enable
    [ "$running" != yes ] || "/etc/init.d/$service" start
  }
done < "$backup/services"
rm -f /tmp/luci-indexcache.*
rm -rf /tmp/luci-modulecache
/etc/init.d/rpcd reload
echo 'Previous theme/files restored. Backup and usage history kept. Hard-refresh LuCI.'
