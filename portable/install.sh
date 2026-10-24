#!/bin/sh
# Installs the existing theme/tools without firmware, Wi-Fi, or DNS defaults.
set -eu
umask 077
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo 'Run as root.'; exit 1; }
[ -f /etc/openwrt_release ] || { echo 'OpenWrt is required.'; exit 1; }
. /etc/openwrt_release
case "$DISTRIB_RELEASE" in 25.12.*) ;; *) echo 'This preview supports OpenWrt 25.12.x only; other versions need testing.'; exit 1;; esac
for command in uci ubus nft ip sha256sum jsonfilter; do
  command -v "$command" >/dev/null || { echo "Missing dependency: $command"; exit 1; }
done
for package in luci-base luci-mod-status rpcd-mod-file rpcd-mod-luci; do
  if command -v opkg >/dev/null 2>&1; then
    opkg status "$package" | grep -q '^Status: .* installed$' || { echo "Install missing dependency: $package"; exit 1; }
  elif command -v apk >/dev/null 2>&1; then
    apk info -e "$package" >/dev/null || { echo "Install missing dependency: $package"; exit 1; }
  else
    echo 'No supported package manager.'; exit 1
  fi
done
[ -d /usr/share/ucode/luci ] && [ -x /etc/init.d/rpcd ] && [ -x /sbin/fw4 ] || {
  echo 'Install current LuCI and firewall4 first.'; exit 1;
}
sha256sum -c FILES.sha256 >/dev/null
[ ! -e /etc/raywrt-portable-backup ] || { echo 'A portable installation/backup already exists. Refusing to overwrite it.'; exit 1; }
required=$(du -sk payload | awk '{print $1}')
available=$(df -Pk /overlay | awk 'END {print $4}')
[ "$available" -gt "$((required * 3 + 2048))" ] || { echo 'Insufficient writable storage for installation and backup.'; exit 1; }
backup=/etc/raywrt-portable-backup
mkdir -p "$backup/files"
chmod 700 "$backup"
cp -p /etc/config/luci "$backup/luci-config"
[ ! -f /etc/config/raywrt ] || cp -p /etc/config/raywrt "$backup/raywrt-config"
for service in raywrt-usage raywrt-device-usage; do
  enabled=no; running=no
  if [ -x "/etc/init.d/$service" ]; then
    "/etc/init.d/$service" enabled && enabled=yes
    "/etc/init.d/$service" running && running=yes
  fi
  printf '%s %s %s\n' "$service" "$enabled" "$running" >> "$backup/services"
done
uci -q get luci.main.mediaurlbase > "$backup/previous-theme" || true
find payload -type f | while IFS= read -r source; do
  target=${source#payload/}
  [ ! -L "/$target" ] || { echo "Refusing to overwrite symlink: /$target"; exit 1; }
  if [ -e "/$target" ]; then
    mkdir -p "$backup/files/$(dirname "$target")"
    cp -p "/$target" "$backup/files/$target"
  fi
  printf '%s\n' "$target" >> "$backup/installed-files"
done
for service in raywrt-usage raywrt-device-usage; do
  [ ! -x "/etc/init.d/$service" ] || "/etc/init.d/$service" stop
done
cp -Rp payload/. /
if [ ! -f /etc/config/raywrt ]; then
  printf "config usage 'usage'\n\toption enabled '1'\n\toption retention '30'\n\toption save_minutes '30'\n\nconfig system 'system'\n\toption initialized '1'\n\toption wifi_default 'applied'\n\toption dns_default 'applied'\n\toption theme_default 'applied'\n" > /etc/config/raywrt
fi
find payload/usr/libexec payload/etc/init.d -type f | while IFS= read -r file; do chmod 755 "/${file#payload/}"; done
cp uninstall.sh "$backup/uninstall.sh"
chmod 700 "$backup/uninstall.sh"
uci set luci.themes.RayWRT=/luci-static/raywrt
uci set luci.main.mediaurlbase=/luci-static/raywrt
uci commit luci
/etc/init.d/raywrt-usage enable
/etc/init.d/raywrt-usage start
/etc/init.d/raywrt-device-usage enable
/etc/init.d/raywrt-device-usage start
rm -f /tmp/luci-indexcache.*
rm -rf /tmp/luci-modulecache
/etc/init.d/rpcd reload
echo 'RayWRT installed. Sign out of LuCI, sign in again, and hard-refresh.'
echo "Original overwritten files are saved in $backup. No network/Wi-Fi defaults were applied."
echo "Rollback: sh $backup/uninstall.sh"
