'use strict';
// Every command the app runs on the router. Values typed by people are passed
// on standard input or as quoted arguments, never pasted into command text.
const quote = s => "'" + String(s).replace(/'/g, "'\\''") + "'";
const LIB = '/usr/libexec/';

const SCRIPTS = {
	// Read-only identity check: this app is made for RayWRT firmware.
	identity: String.raw`
#!/bin/sh
# Read-only RayWRT firmware identity check. Do not pin mutable build contents.
set -eu
deny() { echo "RayWRT firmware could not be verified: $1. This app needs a router with RayWRT." >&2; exit 1; }
# RayWRT may be part of the image (/rom) or put back after a plain OpenWrt upgrade.
[ -s /etc/config/raywrt ] || deny 'RayWRT configuration is missing (/etc/config/raywrt)'
[ -s /usr/libexec/raywrt-tools ] || deny 'RayWRT tools are missing (/usr/libexec/raywrt-tools)'
grep -qs 'RayWRT' /usr/share/ucode/luci/template/themes/raywrt/header.ut /usr/lib/lua/luci/view/themes/raywrt/header.htm || deny 'the RayWRT theme is missing'
set +eu
echo @@board; ubus call system board
echo @@has; for f in raywrt-vpn raywrt-online raywrt-device-block raywrt-diagnostics; do [ ! -x /usr/libexec/$f ] || echo $f; done
echo @@open; [ -n "$(sed -n 's/^root:\([^:]*\):.*/\1/p' /etc/shadow)" ] || echo yes
`,
	live: String.raw`
echo @@cpu; head -n 1 /proc/stat
echo @@mem; grep -E '^(MemTotal|MemAvailable):' /proc/meminfo
echo @@up; cat /proc/uptime /proc/loadavg
echo @@temp; /usr/libexec/raywrt-temps 2>/dev/null
wan=$(uci -q get raywrt.wireguard_split.wan_interface || echo wan)
dev=$(ubus call network.interface.$wan status 2>/dev/null | jsonfilter -e @.l3_device 2>/dev/null)
echo @@net; [ -z "$dev" ] || grep -E "^ *$dev:" /proc/net/dev
true`,
	online: LIB + 'raywrt-online',
	usage: LIB + 'raywrt-usage-control status',
	vpn: String.raw`
echo @@vpn; /usr/libexec/raywrt-vpn list
echo @@route; /usr/libexec/raywrt-wireguard-split status
true`,
	exceptions: LIB + 'raywrt-wireguard-split custom_get',
	passwall: 'uci -q show passwall2 | grep -E "=(global|nodes|subscribe_list)$|\\.(node|remarks|remark|address|enabled)="; true',
	wifi: String.raw`
echo @@uci; uci -q show wireless
echo @@state; ubus call network.wireless status 2>/dev/null || echo '{}'
true`,
	devices: String.raw`
echo @@leases; ubus call luci-rpc getDHCPLeases 2>/dev/null || echo '{}'
echo @@hints; ubus call luci-rpc getHostHints 2>/dev/null || echo '{}'
echo @@radio; ubus call network.wireless status 2>/dev/null || echo '{}'
for d in $(ubus call iwinfo devices 2>/dev/null | jsonfilter -e '@.devices[*]'); do echo "@@assoc $d"; ubus call iwinfo assoclist "{\"device\":\"$d\"}" 2>/dev/null || echo '{}'; done
echo @@usage; /usr/libexec/raywrt-device-usage-control live 2>/dev/null
echo @@neigh; ip -4 neigh show dev br-lan 2>/dev/null
echo @@blocked; [ ! -x /usr/libexec/raywrt-device-block ] || /usr/libexec/raywrt-device-block list
true`,
	dns: String.raw`echo "set=$(uci -q get raywrt.dns.servers)"
echo "now=$(sed -n 's/^nameserver //p' /tmp/resolv.conf.d/resolv.conf.auto 2>/dev/null | awk '!x[$0]++' | tr '\n' ' ')"
echo "passwall=$(uci -q get 'passwall2.@global[0].enabled')"`,
	// dnsmasq answers every device on the network, so the servers go there instead
	// of into one connection; WAN and VPN then use the same ones.
	setDns: String.raw`d='dhcp.@dnsmasq[0]'; fail() { echo "$1" >&2; exit 1; }
uci -q get "$d" >/dev/null || fail 'The DNS service was not found on this router.'
[ "$(uci -q get 'passwall2.@global[0].enabled')" != 1 ] || fail 'Passwall 2 manages DNS while it is on. Turn it off first.'
[ -z "$(uci -q changes dhcp)$(uci -q changes raywrt)" ] || fail 'There are unsaved changes in the web panel. Save or discard them first.'
if [ "$1" != default ]; then
  ok=$(for s in "$@"; do (nslookup www.google.com "$s" >/dev/null 2>&1 && echo ok) & done; wait)
  [ -n "$ok" ] || fail 'These DNS servers did not answer. Nothing was changed.'
fi
cp /etc/config/dhcp /tmp/raywrt-dhcp.old && cp /etc/config/raywrt /tmp/raywrt-raywrt.old || fail 'Could not save the current settings.'
chmod 600 /tmp/raywrt-dhcp.old /tmp/raywrt-raywrt.old
# Entries such as /lan/192.168.1.2 belong to single domains and stay.
plain=$(for s in $(uci -q get "$d.server"); do case "$s" in /*) ;; *) echo "$s";; esac; done)
if [ -z "$(uci -q get raywrt.dns)" ]; then
  uci set raywrt.dns=dns
  for o in noresolv localuse; do v=$(uci -q get "$d.$o") && uci set "raywrt.dns.old_$o=$v"; done
  for s in $plain; do uci add_list "raywrt.dns.old_server=$s"; done
fi
for s in $plain; do uci del_list "$d.server=$s"; done
uci -q delete "$d.noresolv"; uci -q delete "$d.localuse"
if [ "$1" = default ]; then
  for o in noresolv localuse; do v=$(uci -q get "raywrt.dns.old_$o") && uci set "$d.$o=$v"; done
  for s in $(uci -q get raywrt.dns.old_server); do uci add_list "$d.server=$s"; done
  uci -q delete raywrt.dns
else
  for s in "$@"; do uci add_list "$d.server=$s"; done
  uci set "$d.noresolv=1"; uci set "$d.localuse=1"; uci set "raywrt.dns.servers=$*"
fi
uci commit dhcp; uci commit raywrt; /etc/init.d/dnsmasq restart >/dev/null 2>&1
n=0; good=; while [ $n -lt 6 ]; do sleep 1; nslookup www.google.com 127.0.0.1 >/dev/null 2>&1 && { good=1; break; }; n=$((n+1)); done
if [ -z "$good" ] && [ "$1" != default ]; then
  cp /tmp/raywrt-dhcp.old /etc/config/dhcp; cp /tmp/raywrt-raywrt.old /etc/config/raywrt; /etc/init.d/dnsmasq restart >/dev/null 2>&1
fi
rm -f /tmp/raywrt-dhcp.old /tmp/raywrt-raywrt.old
[ -n "$good" ] || [ "$1" = default ] || fail 'The new DNS did not work, so the previous one is back.'`,
	// Tests every given server at once: a real lookup (best of two), whether blocked
	// sites get the filtering page, and a ping. Prints ip|answer ms|filtered|ping ms.
	testDns: String.raw`now() { read -r u x </proc/uptime; echo "$u" | awk '{ print int($1 * 1000) }'; }
look() { nslookup "$1" "$2" 2>/dev/null & p=$!; (sleep 3; kill $p) >/dev/null 2>&1 & k=$!; wait $p 2>/dev/null; kill $k 2>/dev/null; }
addr() { awk '/^Name:/ { n = 1 } n && /^Address/ && match($0, /[0-9]+[.][0-9]+[.][0-9]+[.][0-9]+/) { print substr($0, RSTART, RLENGTH); exit }'; }
one() {
  f=/tmp/raywrt-dnstest.$$.$1; ping -c 3 -W 1 "$1" >"$f" 2>/dev/null & g=$!; best=; filtered=
  for i in 1 2; do
    a=$(now); r=$(look www.google.com "$1" | addr); b=$(now)
    case "$r" in ''|0.*|10.*|127.*) ;; *) d=$((b-a)); [ -n "$best" ] && [ "$best" -le "$d" ] || best=$d;; esac
  done
  [ -z "$best" ] || case "$(look www.youtube.com "$1" | addr)" in 10.*|0.*|127.*) filtered=1;; esac
  wait $g 2>/dev/null; echo "$1|$best|$filtered|$(sed -n 's/.*min\/avg\/max[^=]*= [0-9.]*\/\([0-9.]*\)\/.*/\1/p' "$f")"; rm -f "$f"
}
for s in "$@"; do one "$s" & done; wait`,
	log: 'logread | tail -n 250',
	ping: LIB + 'raywrt-diagnostics run',
	// Reads an uploaded backup without unpacking it. Radio paths differ between router models.
	backupCheck: String.raw`f=/tmp/raywrt-restore.tar.gz; list=$(tar tzf "$f" 2>/dev/null) || { echo 'This is not a readable backup file.' >&2; exit 1; }
echo "$list" | grep -q '^\(\./\)\{0,1\}etc/config/network$' && ! echo "$list" | grep -qE '(^|/)\.\.(/|$)|^/' || { echo 'This is not an OpenWrt backup.' >&2; exit 1; }
wifi=$(echo "$list" | grep 'etc/config/wireless$' | head -n 1); mine=$(sed -n "s/.*option path '\(.*\)'/\1/p" /etc/config/wireless)
if [ -n "$wifi" ] && [ -n "$mine" ]; then theirs=$(tar xzOf "$f" "$wifi" | sed -n "s/.*option path '\(.*\)'/\1/p"); if [ -n "$theirs" ] && ! echo "$theirs" | grep -qxF "$mine"; then echo 'This backup is from another router model.' >&2; exit 1; fi; fi
echo "$list" | grep -vc '/$'`,
	backupRestore: String.raw`sysupgrade -r /tmp/raywrt-restore.tar.gz >&2 || exit 1; rm -f /tmp/raywrt-restore.tar.gz; sync; (sleep 2; reboot) </dev/null >/dev/null 2>&1 &`,
	// The same test sysupgrade runs itself; nothing is written to flash here.
	firmwareCheck: String.raw`f=/tmp/raywrt-firmware.bin; r=$(/usr/libexec/validate_firmware_image "$f" 2>/dev/null)
[ "$(echo "$r" | jsonfilter -e '@.valid' 2>/dev/null)" = true ] && sysupgrade -T "$f" >/dev/null 2>&1 || { rm -f "$f"; echo 'This firmware is not made for this router, or the file is damaged.' >&2; exit 1; }
echo "keep=$(echo "$r" | jsonfilter -e '@.allow_backup')"; fwtool -q -i /tmp/raywrt-firmware.json "$f" 2>/dev/null; echo "new=$(jsonfilter -i /tmp/raywrt-firmware.json -e '@.version.version' 2>/dev/null) $(jsonfilter -i /tmp/raywrt-firmware.json -e '@.version.revision' 2>/dev/null)"; rm -f /tmp/raywrt-firmware.json; . /etc/openwrt_release; echo "now=$DISTRIB_RELEASE $DISTRIB_REVISION"`,
	firmwareInstall: String.raw`[ -s /tmp/raywrt-firmware.bin ] || { echo 'The firmware file is no longer on the router. Choose it again.' >&2; exit 1; }
if [ "$1" = keep ]; then set -- -k; else set -- -n; fi; (sleep 2; exec setsid sysupgrade "$@" /tmp/raywrt-firmware.bin) </dev/null >/tmp/raywrt-firmware.log 2>&1 &`,
	cleanUploads: 'rm -f /tmp/raywrt-restore.tar.gz /tmp/raywrt-firmware.bin',
	factoryReset: String.raw`grep -q ' /overlay ' /proc/mounts && [ -x /sbin/firstboot ] || { echo 'This router cannot be reset from here.' >&2; exit 1; }; (sleep 2; exec setsid firstboot -y -r) </dev/null >/dev/null 2>&1 &`,
	reboot: '(sleep 2; reboot) </dev/null >/dev/null 2>&1 &',
	restartWifi: '(sleep 1; wifi reload) </dev/null >/dev/null 2>&1 &',
	restartWan: 'w=$(uci -q get raywrt.wireguard_split.wan_interface || echo wan); ifdown "$w"; sleep 1; ifup "$w"',
	// stdin: name of the Wi-Fi network, then its password (may be empty to keep it)
	saveWifi: String.raw`
[ -z "$(uci changes wireless)" ] || { echo 'There are unsaved Wi-Fi changes in the web panel. Apply or undo them first.' >&2; exit 1; }
iface=$1; enc=$2
[ "$(uci -q get "$iface")" = wifi-iface ] || { echo 'That Wi-Fi network no longer exists.' >&2; exit 1; }
IFS= read -r ssid; IFS= read -r key
set -e
trap 'rc=$?; [ $rc = 0 ] || uci -q revert wireless' EXIT
uci set "$iface.ssid=$ssid"
if [ -n "$key" ]; then uci set "$iface.key=$key"; fi
uci set "$iface.encryption=$enc"
case "$enc" in sae) uci set "$iface.ieee80211w=2";; sae-mixed) uci set "$iface.ieee80211w=1";; psk2*) uci -q delete "$iface.ieee80211w" || true;; esac
uci commit wireless
(sleep 2; wifi reload) </dev/null >/dev/null 2>&1 &
`,
	toggleWifi: String.raw`
[ -z "$(uci changes wireless)" ] || { echo 'There are unsaved Wi-Fi changes in the web panel. Apply or undo them first.' >&2; exit 1; }
[ "$(uci -q get "$1")" = wifi-device ] && [ "$(uci -q get "$2")" = wifi-iface ] || { echo 'That Wi-Fi network no longer exists.' >&2; exit 1; }
if [ "$3" = on ]; then uci set "$1.disabled=0"; uci set "$2.disabled=0"; else uci set "$1.disabled=1"; fi
uci commit wireless || { uci -q revert wireless; exit 1; }
(sleep 2; wifi reload) </dev/null >/dev/null 2>&1 &
`,
	// stdin: the config file
	addVpn: String.raw`umask 077; cat >/tmp/raywrt-vpn-upload.conf && exec /usr/libexec/raywrt-vpn add "$1" "$2"`,
	// stdin: the new password, twice
	password: String.raw`out=$(passwd root 2>&1) || { echo "$out" | tail -n 1 >&2; exit 1; }`,
	setNode: String.raw`
[ -z "$(uci changes passwall2)" ] || { echo 'There are unsaved Passwall changes in the web panel. Apply or undo them first.' >&2; exit 1; }
[ "$(uci -q get "passwall2.$1")" = nodes ] || { echo 'That node no longer exists.' >&2; exit 1; }
uci set "passwall2.@global[0].node=$1" && uci commit passwall2 || exit 1
[ "$(uci -q get 'passwall2.@global[0].enabled')" != 1 ] || /etc/init.d/passwall2 restart >/dev/null 2>&1
echo 'Node selected.'
`,
	// stdin: the Lua importer below
	importNode: String.raw`
umask 077
mkdir /tmp/raywrt-import.lock 2>/dev/null || { echo 'Another import is running.' >&2; exit 1; }
trap 'rm -f /tmp/raywrt-import.lock/import.lua; rmdir /tmp/raywrt-import.lock' EXIT
cat >/tmp/raywrt-import.lock/import.lua
lua /tmp/raywrt-import.lock/import.lua "$@"
`
};

const NODE_IMPORT = String.raw`local u=require('uci').cursor()
local fs=require('nixio.fs')
local api=require('luci.passwall2.api')
local mode,link,name,id=arg[1],arg[2],arg[3],arg[4]
local function fail(s) io.stderr:write(s..'\n');os.exit(1) end
local function q(s) return "'"..s:gsub("'","'\\''").."'" end
if mode=='update' or mode=='delete' then
 local section,index=id:match('^@([%w_]+)%[(%d+)%]$')
 if section then
  local expected=mode=='update' and 'subscribe_list' or 'nodes'
  if section~=expected then fail('Invalid configuration identifier.') end
  local resolved=nil;local position=0
  u:foreach('passwall2',section,function(s)
   if position==tonumber(index) then resolved=s['.name'] end
   position=position+1
  end)
  if not resolved then fail('Configuration no longer exists. Refresh first.') end
  id=resolved
 end
end
if mode=='delete' then
 if not id:match('^[%w_]+$') or u:get('passwall2',id)~='nodes' then fail('Node no longer exists. Refresh first.') end
 if next(u:changes('passwall2') or {}) then fail('Apply pending Passwall changes in LuCI first.') end
 local referenced=false
 u:foreach('passwall2',nil,function(section)
  if section['.name']~=id then
   for key,value in pairs(section) do
    if key:sub(1,1)~='.' then
     if type(value)=='table' then for _,item in ipairs(value) do if item==id then referenced=true end end
     elseif type(value)=='string' then for item in value:gmatch('%S+') do if item==id then referenced=true end end end
    end
   end
  end
 end)
 if referenced then fail('This node is active or referenced by another configuration. Select another active node and remove its references in LuCI first.') end
 u:delete('passwall2',id);u:commit('passwall2');print('Configuration deleted.');return
end
if not fs.access('/usr/share/passwall2/subscribe.lua') then fail('Passwall 2 importer is not installed.') end
if fs.access(api.LOCK_PREFIX..'_subscribe.lock') or fs.access(api.LOCK_PREFIX..'_rule_update.lock') then fail('Passwall is updating. Try again shortly.') end
if next(u:changes('passwall2') or {}) then fail('Apply pending Passwall changes in LuCI first.') end
local before={}
u:foreach('passwall2','nodes',function(n) before[n['.name']]=true end)
local created=false
if mode=='node' then
 if fs.access('/tmp/links.conf') then fail('A LuCI node import is pending. Finish it first.') end
 local f=io.open('/tmp/links.conf','w');if not f then fail('Cannot create import input.') end
 f:write(link);f:close();fs.chmod('/tmp/links.conf','600')
 os.execute('lua /usr/share/passwall2/subscribe.lua add default >/dev/null 2>&1')
 fs.remove('/tmp/links.conf')
else
 if mode=='subscription' then
  if name=='' then name='RayWRT '..os.date('%Y%m%d %H%M%S') end
  local duplicate=false
  u:foreach('passwall2','subscribe_list',function(s) if (s.remark or ''):lower()==name:lower() then duplicate=true end end)
  if duplicate or name:lower()=='default' then fail('Choose a unique subscription name.') end
  id=u:add('passwall2','subscribe_list');created=true
  u:set('passwall2',id,'remark',name);u:set('passwall2',id,'url',link)
  u:set('passwall2',id,'enabled','0');u:set('passwall2',id,'allowInsecure','0')
 elseif mode=='update' then
  if u:get('passwall2',id)~='subscribe_list' then fail('Subscription no longer exists. Refresh first.') end
  name=u:get('passwall2',id,'remark') or ''
 else fail('Invalid import operation.') end
 u:delete('passwall2',id,'md5');u:commit('passwall2')
 os.execute('lua /usr/share/passwall2/subscribe.lua start '..q(id)..' manual >/dev/null 2>&1')
end
u:unload('passwall2');u:load('passwall2')
local count=0
u:foreach('passwall2','nodes',function(n)
 if mode=='node' and not before[n['.name']] then
  count=count+1;if name~='' then u:set('passwall2',n['.name'],'remarks',name) end
 elseif mode~='node' and (n.group or ''):lower()==name:lower() then count=count+1 end
end)
if mode=='node' then u:commit('passwall2') end
if count==0 or (mode~='node' and not u:get('passwall2',id,'md5')) then
 if created then u:delete('passwall2',id);u:commit('passwall2') end
 fail('No usable nodes imported. Check the link, router internet access and installed proxy core.')
end
print('Imported '..count..' node'..(count==1 and '' or 's')..'.')
`;
