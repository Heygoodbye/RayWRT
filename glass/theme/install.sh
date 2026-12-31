#!/bin/sh
# Installs the RayWRT theme and tools on an existing OpenWrt, on any router model.
# Nothing is flashed, and network, Wi-Fi, DNS and firewall settings are not touched.
#   sh install.sh            install, or update an earlier install of this theme
#   sh install.sh uninstall  put back what was there before
set -u
umask 022
R=${RAYWRT_ROOT:-/.} # another root only for tests
here=$(cd "$(dirname "$0")" && pwd)
save=${RAYWRT_ROOT:-}/root/raywrt-theme-backup
list=${RAYWRT_ROOT:-}/tmp/raywrt-theme.list
say() { echo "$*"; }
stop() { say "$*"; exit 1; }
service() { [ ! -x "$R/etc/init.d/$1" ] || "$R/etc/init.d/$1" "$2" >/dev/null 2>&1; }
refresh() { rm -rf "${R:?}"/tmp/luci-indexcache* "${R:?}"/tmp/luci-modulecache; service rpcd reload; }
# Only RayWRT's own files are ever removed.
ours() {
  case "$1" in *..*) return 1;; esac
  case "$1" in www/luci-static/raywrt/?*|www/luci-static/raywrt-glass/?*|www/luci-static/resources/menu-raywrt-?*|www/luci-static/resources/view/raywrt/?*|www/luci-static/resources/view/raywrt-glass/?*|usr/libexec/raywrt-?*|usr/share/ucode/luci/template/themes/raywrt/?*|usr/share/ucode/luci/template/themes/raywrt-glass/?*|usr/share/luci/menu.d/luci-theme-raywrt.json|usr/share/rpcd/acl.d/luci-theme-raywrt.json|usr/share/raywrt/?*|etc/init.d/raywrt-?*|etc/hotplug.d/iface/60-raywrt-?*|lib/upgrade/keep.d/raywrt*) return 0;; esac
  return 1
}
SERVICES='raywrt-usage raywrt-device-usage raywrt-wireguard-split raywrt-vpn-watch'

uninstall() {
  [ -f "$save/new.list" ] || { say 'No backup of this theme was found.'; return 1; }
  # Leave the VPN and routing started from this theme first, while its scripts exist.
  if [ -x "$R/usr/libexec/raywrt-vpn" ]; then
    case "$(uci -q get raywrt.vpn.active)" in cfg:*) "$R/usr/libexec/raywrt-vpn" activate off || { say 'Turn the VPN off on the VPN ROUTING page, then try again.'; return 1; };; esac
  fi
  for s in raywrt-openvpn $SERVICES; do service $s stop; service $s disable; done
  [ ! -x "$R/usr/libexec/raywrt-wireguard-split" ] || "$R/usr/libexec/raywrt-wireguard-split" cleanup >/dev/null 2>&1
  [ ! -x "$R/usr/libexec/raywrt-terminal" ] || "$R/usr/libexec/raywrt-terminal" stop >/dev/null 2>&1
  if [ -f "$R/etc/nftables.d/20-raywrt-device-block.nft" ]; then rm -f "${R:?}/etc/nftables.d/20-raywrt-device-block.nft"; fw4 -q reload >/dev/null 2>&1; fi
  while read -r f; do ! ours "$f" || rm -f "${R:?}/${f:?}"; done <"$save/new.list"
  [ ! -s "$save/old.list" ] || cp -Rp "$save/files/." "$R/" || { say "Restore failed. The original files are in $save/files"; return 1; }
  # rmdir leaves folders that still have something in them.
  sed 's#/[^/]*$##' "$save/new.list" | grep raywrt | sort -ru | while read -r d; do rmdir "${R:?}/${d:?}" 2>/dev/null; done
  theme=$(cat "$save/theme")
  # The user may have picked another theme since; keep that choice.
  case "$(uci -q get luci.main.mediaurlbase)" in */raywrt|*/raywrt-glass) uci set "luci.main.mediaurlbase=${theme:-/luci-static/bootstrap}";; esac
  uci -q delete luci.themes.RayWRTGlass
  if [ -s "$save/raywrt-theme" ]; then uci set "luci.themes.RayWRT=$(cat "$save/raywrt-theme")"; else uci -q delete luci.themes.RayWRT; fi
  uci commit luci
  while read -r s; do service "$s" enable; service "$s" start; done <"$save/services"
  refresh; mv "$save" "$save.removed.$(date +%s)"
  say 'The earlier theme is back. Your VPN configs, usage history and /etc/config/raywrt were kept.'
}

[ "$(id -u)" = 0 ] || [ -n "${RAYWRT_ROOT:-}" ] || stop 'Run this as root.'
case "${1:-}" in uninstall) uninstall; exit $?;; '') ;; *) stop 'Use: sh install.sh [uninstall]';; esac

[ -f "$R/etc/openwrt_release" ] || stop 'This is not OpenWrt.'
[ ! -d "$R/root/raywrt-glass-rollback" ] && [ ! -e "$R/rom/usr/libexec/raywrt-tools" ] || stop 'This router already has the RayWRT firmware or panel. Use raywrt-glass.tar.gz instead.'
. "$R/etc/openwrt_release"
say "OpenWrt ${DISTRIB_RELEASE:-?}, $(cat "$R/tmp/sysinfo/model" 2>/dev/null || echo 'unknown model')"
[ -f "$R/usr/share/ucode/luci/dispatcher.uc" ] || stop 'This LuCI is missing or too old. OpenWrt 23.05 or newer with LuCI is needed.'
for c in uci ubus jsonfilter nft fw4 flock ip sha256sum; do command -v $c >/dev/null || stop "Missing command: $c. OpenWrt 23.05 or newer with firewall4 is needed."; done

cd "$here" || exit 1
sha256sum -c FILES.sha256 >/dev/null 2>&1 || stop 'The files are damaged. Download the archive again.'
cd payload || exit 1
for f in usr/libexec/* etc/init.d/* etc/hotplug.d/iface/*; do sh -n "$f" || exit 1; done
need=$(($(du -sk . | awk '{print $1}') * 2 + 1024)); free=$(df -Pk "$R/" | awk 'END{print $4}')
[ "$free" -ge "$need" ] || stop "Not enough free space: $free KB free, $need KB needed."
find . -type f | sed 's#^\./##' >$list
while read -r f; do
  ours "$f" || stop "Unexpected file $f; nothing was changed."
  [ ! -L "$R/$f" ] || stop "/$f is a link; nothing was changed."
done <$list || exit 1

if [ ! -f "$save/new.list" ]; then
  mkdir -p "$save/files" && chmod 700 "$save" || exit 1
  : >"$save/old.list"; : >"$save/services"
  uci -q get luci.main.mediaurlbase >"$save/theme"; uci -q get luci.themes.RayWRT >"$save/raywrt-theme"
  for s in $SERVICES; do [ ! -x "$R/etc/init.d/$s" ] || ! "$R/etc/init.d/$s" enabled || echo "$s" >>"$save/services"; done
  first=yes
else first=no; fi
# Written before any file is replaced, so uninstall always knows everything.
touch "$save/new.list"
while read -r f; do
  ! grep -Fxq "$f" "$save/new.list" && ! grep -Fxq "$f" "$save/old.list" || continue
  if [ -e "$R/$f" ]; then
    mkdir -p "$save/files/$(dirname "$f")" && cp -p "$R/$f" "$save/files/$f" || stop 'Could not save the current files; nothing was changed.'
    echo "$f" >>"$save/old.list"
  else echo "$f" >>"$save/new.list"; fi
done <$list || exit 1
cp "$here/install.sh" "$save/install.sh"
undo() { say "$1"; if [ $first = yes ]; then uninstall; else say 'The earlier install is still recorded. Run this again, or uninstall.'; fi; exit 1; }

# Older LuCI has another name for the open page in templates.
page=dispatched; grep -q dispatched "$R/usr/share/ucode/luci/dispatcher.uc" || page=node
bad=
while read -r f; do
  mkdir -p "$R/$(dirname "$f")"
  case "$f" in usr/libexec/*|etc/init.d/*) mode=755;; *) mode=644;; esac
  case "$f" in */header.ut) sed "s/dispatched/$page/g" "$f";; *) cat "$f";; esac >"$R/$f.raywrt-new" && chmod $mode "$R/$f.raywrt-new" && mv -f "$R/$f.raywrt-new" "$R/$f" || { bad=$f; break; }
done <$list
[ -z "$bad" ] || { rm -f "${R:?}/${bad:?}.raywrt-new"; undo "Could not write /$bad"; }
[ -f "$R/etc/config/raywrt" ] || cat >"$R/etc/config/raywrt" <<'EOF'
config usage 'usage'
	option enabled '1'
	option retention '30'
	option save_minutes '30'

config system 'system'
	option initialized '1'
	option wifi_default 'applied'
	option dns_default 'applied'
	option theme_default 'applied'
	option package_indexes 'applied'
EOF
uci set luci.themes.RayWRT=/luci-static/raywrt; uci set luci.themes.RayWRTGlass=/luci-static/raywrt-glass
uci set luci.main.mediaurlbase=/luci-static/raywrt-glass; uci commit luci
refresh
for s in $SERVICES; do service $s enable; service $s restart; done

# A broken page answers with a 5xx error; the login page itself is a 403.
url=http://127.0.0.1/cgi-bin/luci/
if command -v curl >/dev/null; then
  code=$(curl -skL -m 20 -o ${RAYWRT_ROOT:-}/tmp/raywrt-theme.page -w '%{http_code}' $url)
  case "$code" in 5*) undo "LuCI answered with error $code.";; 000) seen=no;; *) grep -q raywrt-glass/glass.css ${RAYWRT_ROOT:-}/tmp/raywrt-theme.page && seen=yes || undo 'The login page did not use the new theme.';; esac
else
  out=$(wget --no-check-certificate -T 20 -O /dev/null $url 2>&1)
  case "$out" in *'error 5'*) undo 'LuCI answered with an error.';; *'error 403'*) seen=yes;; *) seen=no;; esac
fi
[ $seen = yes ] || say 'The login page could not be checked from here. Please open it yourself.'
say 'RayWRT is installed. Sign in to LuCI again and reload the page with Ctrl+F5.'
command -v curl >/dev/null || say 'Optional: install the package "curl" for better VPN checks.'
say "To remove it: sh $save/install.sh uninstall"
