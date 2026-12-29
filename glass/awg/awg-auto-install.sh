#!/bin/sh
# AWG Auto v3.3 Installer for OpenWrt (23.05 / 24.10 / 25.12)
# Features: Auto-install AmneziaWG, RAM-based obfuscation tester, Multi-config failover,
#           Manual Next Port & Next Config rotation, Passwall/Passwall2 SOCKS5 bridge,
#           Auto-DoH persistent DNS cache, LuCI UI
# Usage:
#   Install:   sh install.sh
#   Uninstall: sh install.sh --uninstall
set -e

if [ "$1" = "--uninstall" ] || [ "$1" = "uninstall" ]; then
  echo "Uninstalling AWG Auto..."
  /etc/init.d/awg-auto disable 2>/dev/null || true
  /usr/bin/awg-auto-ctl stop 2>/dev/null || true
  rm -f /usr/bin/awg-auto \
        /usr/bin/awg-auto-ctl \
        /etc/init.d/awg-auto \
        /www/luci-static/resources/view/awg-auto.js \
        /usr/share/luci/menu.d/luci-app-awg-auto.json \
        /usr/share/rpcd/acl.d/luci-app-awg-auto.json \
        /tmp/awg-auto.* /tmp/awg-cur.* /tmp/awg-test.conf /tmp/awg-socks.*
  rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
  /etc/init.d/rpcd restart 2>/dev/null || true
  echo "Uninstalled. Saved profiles kept at /etc/awg-auto-profiles.json."
  exit 0
fi

fetch_file() {
  if command -v wget >/dev/null 2>&1; then
    wget -qO "$2" "$1" 2>/dev/null && [ -s "$2" ] && return 0
  fi
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL -o "$2" "$1" 2>/dev/null && [ -s "$2" ] && return 0
  fi
  return 1
}

has_awg() {
  command -v awg >/dev/null 2>&1 || return 1
  lsmod 2>/dev/null | grep -qi amneziawg && return 0
  modprobe amneziawg 2>/dev/null && return 0
  [ -n "$(find /lib/modules -name '*amneziawg*' 2>/dev/null)" ] && return 0
  return 1
}

if ! has_awg; then
  echo "AmneziaWG is not installed (or kernel module missing). Installing automatically..."
  AWG_INST="/tmp/amneziawg-install.sh"
  AWG_URL="https://raw.githubusercontent.com/Slava-Shchipunov/awg-openwrt/refs/heads/master/amneziawg-install.sh"
  if ! fetch_file "$AWG_URL" "$AWG_INST"; then
    echo "ERROR: Could not download AmneziaWG installer from GitHub."
    echo "Ensure the router has internet access to GitHub, then re-run this script."
    exit 1
  fi
  if [ -t 0 ]; then
    sh "$AWG_INST" -en || true
  elif [ -r /dev/tty ]; then
    sh "$AWG_INST" -en < /dev/tty || true
  else
    sh "$AWG_INST" -en || true
  fi
  rm -f "$AWG_INST"
  modprobe amneziawg 2>/dev/null || true
  if ! has_awg; then
    echo "ERROR: AmneziaWG installation did not finish. Please check the output above and try again."
    exit 1
  fi
  echo "AmneziaWG installed successfully."
else
  echo "AmneziaWG detected. Proceeding with AWG Auto v3.3 installation..."
fi

/usr/bin/awg-auto-ctl stop 2>/dev/null || true

mkdir -p /www/luci-static/resources/view /usr/share/luci/menu.d /usr/share/rpcd/acl.d

cat > /usr/bin/awg-auto <<'__END_FILE__'
#!/bin/sh
[ "$1" = "--daemon" ] && { echo $$ > /tmp/awg-auto.pid; exec >>/tmp/awg-auto.log 2>&1 </dev/null; }
# awg-auto v3.3: RAM-based AmneziaWG auto-obfuscation, multi-config failover,
# Passwall SOCKS5 bridge, Auto-DoH persistent DNS cache & Manual Next Port rotation

PROFILES_JSON="/etc/awg-auto-profiles.json"
CONFIG_JSON="/etc/awg-auto-config.json"
LAST_FILE="/etc/awg-auto.last"
DNS_BAK="/etc/awg-auto.dns.bak"
DNS_CACHE="/etc/awg-auto-dns.cache"
CUR_CONF="/tmp/awg-cur.conf"
TMP_AWG="/tmp/awg-test.conf"
STATE_FILE="/tmp/awg-auto.state"
NEXT_FLAG="/tmp/awg-auto.next"
NEXT_PORT_FLAG="/tmp/awg-auto.nextport"
EPIP_FILE="/tmp/awg-auto.epip"
SOCKS_PID="/tmp/awg-socks.pid"
SOCKS_CFG="/tmp/awg-socks.json"
LOG_FILE="/tmp/awg-auto.log"
IF="awg0"
TABLE_ID="51820"
RULE_PREF="500"
TEST_IP="1.0.0.1"
TEST_IP2="8.8.8.8"

log() { echo "[$(date '+%H:%M:%S')] $*"; }

trim_log() {
  [ -f "$LOG_FILE" ] || return
  lines=$(wc -l < "$LOG_FILE" 2>/dev/null || echo 0)
  if [ "$lines" -gt 240 ]; then
    tail -n 120 "$LOG_FILE" > "${LOG_FILE}.tmp" && mv "${LOG_FILE}.tmp" "$LOG_FILE"
  fi
}

set_state() { # state profile port preset host latency
  cat > "$STATE_FILE" <<EOF
STATE=$1
PROFILE=$2
PORT=$3
PRESET=$4
HOST=$5
LATENCY=$6
MODE=$MODE
SOCKS_PORT=$SOCKS_PORT
EOF
}

load_settings() {
  MODE="full"
  SOCKS_PORT="10808"
  KILLSWITCH="0"
  AUTO_DNS="1"
  MTU="1280"
  CUSTOM_PORTS="443 80 53 123 1194 65142"
  C_JC=""; C_JMIN=""; C_JMAX=""; C_I1=""

  if [ -s "$CONFIG_JSON" ]; then
    (
      . /usr/share/libubox/jshn.sh
      json_init
      json_load_file "$CONFIG_JSON" 2>/dev/null || exit 0
      json_get_var _m mode
      json_get_var _sp socks_port
      json_get_var _ks killswitch
      json_get_var _ad auto_dns
      json_get_var _mtu mtu
      json_get_var _cp ports
      json_get_var _jc custom_jc
      json_get_var _jmin custom_jmin
      json_get_var _jmax custom_jmax
      json_get_var _i1 custom_i1
      printf '%s\n' "$_m" > /tmp/awg-set.mode
      printf '%s\n' "$_sp" > /tmp/awg-set.sp
      printf '%s\n' "$_ks" > /tmp/awg-set.ks
      printf '%s\n' "$_ad" > /tmp/awg-set.ad
      printf '%s\n' "$_mtu" > /tmp/awg-set.mtu
      printf '%s\n' "$_cp" > /tmp/awg-set.cp
      printf '%s\n' "$_jc" > /tmp/awg-set.jc
      printf '%s\n' "$_jmin" > /tmp/awg-set.jmin
      printf '%s\n' "$_jmax" > /tmp/awg-set.jmax
      printf '%s\n' "$_i1" > /tmp/awg-set.i1
    )
    v=$(cat /tmp/awg-set.mode 2>/dev/null); [ -n "$v" ] && MODE="$v"
    v=$(cat /tmp/awg-set.sp 2>/dev/null); [ -n "$v" ] && SOCKS_PORT="$v"
    v=$(cat /tmp/awg-set.ks 2>/dev/null); [ -n "$v" ] && KILLSWITCH="$v"
    v=$(cat /tmp/awg-set.ad 2>/dev/null); [ -n "$v" ] && AUTO_DNS="$v"
    v=$(cat /tmp/awg-set.mtu 2>/dev/null); [ -n "$v" ] && MTU="$v"
    v=$(cat /tmp/awg-set.cp 2>/dev/null); [ -n "$v" ] && CUSTOM_PORTS="$v"
    C_JC=$(cat /tmp/awg-set.jc 2>/dev/null)
    C_JMIN=$(cat /tmp/awg-set.jmin 2>/dev/null)
    C_JMAX=$(cat /tmp/awg-set.jmax 2>/dev/null)
    C_I1=$(cat /tmp/awg-set.i1 2>/dev/null)
    rm -f /tmp/awg-set.*
  fi
}

command -v awg >/dev/null || { log "ERROR: AmneziaWG (awg) is not installed"; exit 1; }
[ -f "$PROFILES_JSON" ] || { log "ERROR: No profiles saved yet"; exit 1; }
load_settings

HAS_I1=0
if grep -q 'i1' /lib/netifd/proto/amneziawg.sh 2>/dev/null || awg set --help 2>&1 | grep -qi 'i1'; then
  HAS_I1=1
fi

DNS_I1='<r 2><b 0x010000010000000000000377777706676f6f676c6503636f6d0000010001>'
QUIC_I1='<b 0xc30000000108><r 8><b 0x000044b0><r 1000><r 200>'

is_valid_ip() {
  case "$1" in
    ""|*[!0-9.]*) return 1 ;;
    10.*|127.*|0.*|192.168.*|169.254.*) return 1 ;;
    172.1[6-9].*|172.2[0-9].*|172.3[0-1].*) return 1 ;;
    *.*.*.*) return 0 ;;
    *) return 1 ;;
  esac
}

get_cached_ip() {
  [ -s "$DNS_CACHE" ] || return 1
  _cip=$(awk -F= -v h="$1" '$1 == h { print $2; exit }' "$DNS_CACHE")
  is_valid_ip "$_cip" && echo "$_cip"
}

save_cached_ip() {
  is_valid_ip "$2" || return 1
  touch "$DNS_CACHE"
  awk -F= -v h="$1" -v ip="$2" '
    $1 == h { print h "=" ip; found=1; next }
    NF >= 2 { print }
    END { if (!found) print h "=" ip }
  ' "$DNS_CACHE" > "${DNS_CACHE}.tmp" && mv "${DNS_CACHE}.tmp" "$DNS_CACHE"
}

extract_doh_ip() {
  awk '{
    s=$0
    while (match(s, /"data"[ \t]*:[ \t]*"[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+"/)) {
      m = substr(s, RSTART, RLENGTH)
      sub(/^.*"data"[ \t]*:[ \t]*"/, "", m)
      sub(/"$/, "", m)
      print m
      exit
    }
  }'
}

doh_resolve() { # host [tunnel|direct]
  _h="$1"; _via="$2"; _ip=""
  if command -v curl >/dev/null 2>&1; then
    if [ "$_via" = "tunnel" ]; then
      if [ "$MODE" = "passwall" ] && [ -s "$SOCKS_PID" ] && kill -0 "$(cat "$SOCKS_PID")" 2>/dev/null; then
        _ip=$(curl -s --socks5-hostname "127.0.0.1:$SOCKS_PORT" --connect-timeout 4 --max-time 6 -H "accept: application/dns-json" "https://1.1.1.1/dns-query?name=${_h}&type=A" 2>/dev/null | extract_doh_ip)
        is_valid_ip "$_ip" || _ip=$(curl -s --socks5-hostname "127.0.0.1:$SOCKS_PORT" --connect-timeout 4 --max-time 6 "https://8.8.8.8/resolve?name=${_h}&type=A" 2>/dev/null | extract_doh_ip)
      else
        _ip=$(curl -s --interface "$IF" --connect-timeout 4 --max-time 6 -H "accept: application/dns-json" "https://1.1.1.1/dns-query?name=${_h}&type=A" 2>/dev/null | extract_doh_ip)
        is_valid_ip "$_ip" || _ip=$(curl -s --interface "$IF" --connect-timeout 4 --max-time 6 "https://8.8.8.8/resolve?name=${_h}&type=A" 2>/dev/null | extract_doh_ip)
      fi
    else
      _ip=$(curl -s --connect-timeout 3 --max-time 4 -H "accept: application/dns-json" "https://1.1.1.1/dns-query?name=${_h}&type=A" 2>/dev/null | extract_doh_ip)
      is_valid_ip "$_ip" || _ip=$(curl -s --connect-timeout 3 --max-time 4 "https://8.8.8.8/resolve?name=${_h}&type=A" 2>/dev/null | extract_doh_ip)
    fi
  elif [ "$_via" != "tunnel" ] || [ "$MODE" = "full" ]; then
    _ip=$(wget -qO- -T 4 "https://8.8.8.8/resolve?name=${_h}&type=A" 2>/dev/null | extract_doh_ip)
  fi
  is_valid_ip "$_ip" && echo "$_ip"
}

resolve_host() { # host [force_fresh=1]
  _h="$1"; _fresh="$2"
  is_valid_ip "$_h" && { echo "$_h"; return 0; }

  _cached=$(get_cached_ip "$_h")
  if [ "$_fresh" != "1" ] && is_valid_ip "$_cached"; then
    echo "$_cached"
    return 0
  fi

  _ip=$(doh_resolve "$_h" direct)
  if ! is_valid_ip "$_ip"; then
    for _dns in 1.1.1.1 8.8.8.8 ""; do
      if [ -n "$_dns" ]; then
        _cand=$(nslookup "$_h" "$_dns" 2>/dev/null | awk '/^Address/{a=$NF} END{print a}')
      elif command -v resolveip >/dev/null 2>&1; then
        _cand=$(resolveip -4 -t 3 "$_h" 2>/dev/null | head -n1)
      else
        _cand=$(nslookup "$_h" 2>/dev/null | awk '/^Address/{a=$NF} END{print a}')
      fi
      if is_valid_ip "$_cand"; then
        _ip="$_cand"
        break
      fi
    done
  fi

  if is_valid_ip "$_ip"; then
    save_cached_ip "$_h" "$_ip"
    echo "$_ip"
    return 0
  fi

  if is_valid_ip "$_cached"; then
    echo "$_cached"
    return 0
  fi
  return 1
}

list_all_hosts() {
  (
    . /usr/share/libubox/jshn.sh
    json_init
    json_load_file "$PROFILES_JSON" 2>/dev/null || exit 0
    json_select profiles 2>/dev/null || exit 0
    json_get_keys _keys
    for _k in $_keys; do
      json_select "$_k" 2>/dev/null || continue
      json_get_var _ip ip
      json_get_var _c conf
      json_select ..
      [ -n "$_ip" ] && continue
      _ep=$(printf '%s\n' "$_c" | tr -d '\r' | sed -n 's/^[[:space:]]*Endpoint[[:space:]]*=[[:space:]]*//p' | sed 's/[[:space:]]*$//' | head -n1)
      _h="${_ep%:*}"
      [ -n "$_h" ] && ! is_valid_ip "$_h" && echo "$_h"
    done
  ) | sort -u
}

warm_dns_cache() { # [only_missing=1]
  _only_miss="$1"
  _updated=0; _total=0
  for _h in $(list_all_hosts); do
    _total=$((_total + 1))
    if [ "$_only_miss" = "1" ] && is_valid_ip "$(get_cached_ip "$_h")"; then
      continue
    fi
    _rip=$(doh_resolve "$_h" tunnel)
    if is_valid_ip "$_rip"; then
      save_cached_ip "$_h" "$_rip"
      _updated=$((_updated + 1))
    fi
  done
  [ "$_updated" -gt 0 ] && log "Auto-DNS Cache: resolved $_updated/$_total server(s) via tunnel."
}

stop_socks_bridge() {
  if [ -s "$SOCKS_PID" ]; then
    sp=$(cat "$SOCKS_PID")
    kill "$sp" 2>/dev/null
    sleep 1
    kill -9 "$sp" 2>/dev/null
  fi
  rm -f "$SOCKS_PID" "$SOCKS_CFG"
}

start_socks_bridge() {
  stop_socks_bridge
  [ "$MODE" = "passwall" ] || return 0
  if command -v xray >/dev/null 2>&1; then
    cat > "$SOCKS_CFG" <<EOF
{
  "log": { "loglevel": "warning" },
  "inbounds": [
    {
      "tag": "awg-socks",
      "listen": "127.0.0.1",
      "port": $SOCKS_PORT,
      "protocol": "socks",
      "settings": { "auth": "noauth", "udp": true, "ip": "127.0.0.1" }
    }
  ],
  "outbounds": [
    {
      "tag": "awg-out",
      "protocol": "freedom",
      "streamSettings": {
        "sockopt": {
          "interface": "$IF",
          "mark": 255
        }
      }
    }
  ]
}
EOF
    start-stop-daemon -S -b -m -p "$SOCKS_PID" -x "$(command -v xray)" -- run -c "$SOCKS_CFG"
    sleep 1
    if [ -s "$SOCKS_PID" ] && kill -0 "$(cat "$SOCKS_PID")" 2>/dev/null; then
      log "SOCKS5 Bridge (xray) listening on 127.0.0.1:$SOCKS_PORT -> $IF"
    else
      log "WARNING: Failed to start xray SOCKS5 bridge on port $SOCKS_PORT"
    fi
  elif command -v sing-box >/dev/null 2>&1; then
    cat > "$SOCKS_CFG" <<EOF
{
  "log": { "level": "warn" },
  "inbounds": [
    {
      "type": "socks",
      "tag": "awg-socks",
      "listen": "127.0.0.1",
      "listen_port": $SOCKS_PORT
    }
  ],
  "outbounds": [
    {
      "type": "direct",
      "tag": "awg-out",
      "bind_interface": "$IF",
      "routing_mark": 255
    }
  ]
}
EOF
    start-stop-daemon -S -b -m -p "$SOCKS_PID" -x "$(command -v sing-box)" -- run -c "$SOCKS_CFG"
    sleep 1
    log "SOCKS5 Bridge (sing-box) listening on 127.0.0.1:$SOCKS_PORT -> $IF"
  else
    log "NOTE: Neither xray nor sing-box found; $IF is up with metric 900 & table $TABLE_ID."
  fi
}

apply_firewall() {
  uci -q delete firewall.awg_zone
  uci -q delete firewall.awg_fwd
  uci -q delete firewall.awg_ks
  uci set firewall.awg_zone=zone
  uci set firewall.awg_zone.name=awg
  uci add_list "firewall.awg_zone.device=$IF"
  uci set firewall.awg_zone.input=REJECT
  uci set firewall.awg_zone.output=ACCEPT
  uci set firewall.awg_zone.forward=REJECT
  uci set firewall.awg_zone.masq=1
  uci set firewall.awg_zone.mtu_fix=1
  if [ "$MODE" = "full" ]; then
    uci set firewall.awg_fwd=forwarding
    uci set firewall.awg_fwd.src=lan
    uci set firewall.awg_fwd.dest=awg
    if [ "$KILLSWITCH" = "1" ]; then
      uci set firewall.awg_ks=rule
      uci set firewall.awg_ks.name='AWG-Auto-KillSwitch'
      uci set firewall.awg_ks.src=lan
      uci set firewall.awg_ks.dest=wan
      uci set firewall.awg_ks.proto=all
      uci set firewall.awg_ks.target=REJECT
    fi
  fi
  uci commit firewall
  /etc/init.d/firewall reload >/dev/null 2>&1
}

apply_dns() {
  [ "$MODE" = "full" ] && [ "$AUTO_DNS" = "1" ] || return 0
  if [ ! -f "$DNS_BAK" ]; then
    orig_nr=$(uci -q get dhcp.@dnsmasq[0].noresolv || echo "")
    orig_sv=$(uci -q get dhcp.@dnsmasq[0].server || echo "")
    cat > "$DNS_BAK" <<EOF
ORIG_NORESOLV=$orig_nr
ORIG_SERVER=$orig_sv
EOF
  fi
  uci set dhcp.@dnsmasq[0].noresolv='1'
  uci -q delete dhcp.@dnsmasq[0].server
  uci add_list dhcp.@dnsmasq[0].server='1.1.1.1'
  uci add_list dhcp.@dnsmasq[0].server='8.8.8.8'
  uci commit dhcp
  /etc/init.d/dnsmasq restart >/dev/null 2>&1
}

clear_routes() {
  ip route del 0.0.0.0/1 dev "$IF" 2>/dev/null
  ip route del 128.0.0.0/1 dev "$IF" 2>/dev/null
  ip route del default dev "$IF" metric 900 2>/dev/null
  ip route flush table "$TABLE_ID" 2>/dev/null
  while ip rule del pref "$RULE_PREF" 2>/dev/null; do :; done
  if [ -s "$EPIP_FILE" ]; then
    ip route del "$(cat "$EPIP_FILE")/32" 2>/dev/null
    rm -f "$EPIP_FILE"
  fi
}

teardown_tunnel() {
  clear_routes
  ip link del "$IF" 2>/dev/null
  rm -f "$TMP_AWG"
}

trap 'rm -f "$NEXT_FLAG" "$NEXT_PORT_FLAG"; stop_socks_bridge; teardown_tunnel; exit 0' INT TERM

get_cfg() {
  tr -d '\r' < "$CUR_CONF" | sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" | sed 's/[[:space:]]*$//' | head -n1
}

get_profile_keys() {
  (
    . /usr/share/libubox/jshn.sh
    json_init
    json_load_file "$PROFILES_JSON" 2>/dev/null || exit 0
    json_select profiles 2>/dev/null || exit 0
    json_get_keys _keys
    echo "$_keys"
  )
}

load_profile() {
  (
    . /usr/share/libubox/jshn.sh
    json_init
    json_load_file "$PROFILES_JSON" 2>/dev/null || exit 1
    json_select profiles 2>/dev/null || exit 1
    json_select "$1" 2>/dev/null || exit 1
    json_get_var _n name
    json_get_var _ip ip
    json_get_var _c conf
    printf '%s' "$_n" > /tmp/awg-cur.name
    printf '%s' "$_ip" > /tmp/awg-cur.ip
    printf '%s\n' "$_c" > "$CUR_CONF"
  ) || return 1
  P_NAME=$(cat /tmp/awg-cur.name 2>/dev/null)
  P_IP=$(cat /tmp/awg-cur.ip 2>/dev/null)
  [ -n "$P_NAME" ] || P_NAME="Profile #$1"
  return 0
}

pin_endpoint() {
  wan_def=$(ip -4 route show default | grep -v "dev $IF" | head -n1)
  wan_gw=$(echo "$wan_def" | awk '{for(i=1;i<=NF;i++) if($i=="via") print $(i+1)}')
  wan_dev=$(echo "$wan_def" | awk '{for(i=1;i<=NF;i++) if($i=="dev") print $(i+1)}')
  if [ -n "$1" ] && [ -n "$wan_dev" ]; then
    if [ -n "$wan_gw" ]; then
      ip route replace "$1/32" via "$wan_gw" dev "$wan_dev" 2>/dev/null
    else
      ip route replace "$1/32" dev "$wan_dev" 2>/dev/null
    fi
    echo "$1" > "$EPIP_FILE"
  fi
}

setup_ram() { # ep_ip port jc jmin jmax i1
  clear_routes
  ip link del "$IF" 2>/dev/null
  ip link add dev "$IF" type amneziawg 2>/dev/null || return 1

  {
    echo "[Interface]"
    echo "PrivateKey = $KEY"
    echo "FwMark = 255"
    echo "Jc = $3"
    echo "Jmin = $4"
    echo "Jmax = $5"
    echo "S1 = 0"
    echo "S2 = 0"
    echo "H1 = 1"
    echo "H2 = 2"
    echo "H3 = 3"
    echo "H4 = 4"
    [ -n "$6" ] && echo "I1 = $6"
    echo ""
    echo "[Peer]"
    echo "PublicKey = $PUB"
    [ -n "$PSK" ] && echo "PresharedKey = $PSK"
    echo "Endpoint = $1:$2"
    echo "AllowedIPs = 0.0.0.0/0"
    echo "PersistentKeepalive = 25"
  } > "$TMP_AWG"

  if ! awg setconf "$IF" "$TMP_AWG" 2>/dev/null; then
    ip link del "$IF" 2>/dev/null
    return 1
  fi

  AWG_LOCAL_IP=""
  for a in $(get_cfg Address | tr ',' ' '); do
    case "$a" in
      *:*) ;;
      *)
        ip addr add "$a" dev "$IF" 2>/dev/null
        [ -z "$AWG_LOCAL_IP" ] && AWG_LOCAL_IP="${a%%/*}"
        ;;
    esac
  done
  ip link set dev "$IF" mtu "$MTU" up 2>/dev/null || return 1

  pin_endpoint "$1"
  ip route replace default dev "$IF" metric 900 2>/dev/null
  ip route replace default dev "$IF" table "$TABLE_ID" 2>/dev/null
  if [ -n "$AWG_LOCAL_IP" ]; then
    ip rule add from "$AWG_LOCAL_IP/32" table "$TABLE_ID" pref "$RULE_PREF" 2>/dev/null
  fi
  return 0
}

works() {
  i=0
  LAST_LAT=""
  while [ $i -lt 3 ]; do
    pout=$(ping -I "$IF" -c1 -W2 "$TEST_IP" 2>/dev/null)
    if [ $? -eq 0 ]; then
      LAST_LAT=$(echo "$pout" | sed -n 's/.*time=\([0-9.]*\).*/\1ms/p' | head -n1)
      return 0
    fi
    i=$((i+1))
  done
  hs=$(awg show "$IF" latest-handshakes 2>/dev/null | awk '{print $2; exit}')
  if [ "${hs:-0}" -gt 0 ] && command -v curl >/dev/null 2>&1; then
    if curl -sI --interface "$IF" --connect-timeout 3 --max-time 4 https://cp.cloudflare.com/generate_204 >/dev/null 2>&1; then
      LAST_LAT="ok(tcp)"
      return 0
    fi
  fi
  return 1
}

finish() {
  if [ "$MODE" = "full" ]; then
    ip route replace 0.0.0.0/1 dev "$IF" 2>/dev/null
    ip route replace 128.0.0.0/1 dev "$IF" 2>/dev/null
    apply_dns
    log "Full Tunnel active via $IF (MTU=$MTU, DNS=$AUTO_DNS, KS=$KILLSWITCH)"
  else
    start_socks_bridge
    log "Passwall Mode active: $IF ready (SOCKS5 127.0.0.1:$SOCKS_PORT)"
  fi
  warm_dns_cache 0 &
}

save_last() {
  cat > "$LAST_FILE" <<EOF
LAST_NAME=$1
LAST_PORT=$2
LAST_PRESET=$3
EOF
}

attempt_ip() { # ep_ip key ports presets
  _ep_ip="$1"; _key="$2"; _ports="$3"; _presets="$4"
  set_state "testing" "$P_NAME" "" "" "$HOST ($_ep_ip)" ""
  log "=== Testing '$P_NAME' ($HOST -> $_ep_ip) ==="

  for p in $_presets; do
    case $p in
      0) set -- "$C_JC" "$C_JMIN" "$C_JMAX" "$C_I1" ;;
      1) set -- 4 40 70 "" ;;
      2) set -- 10 50 1000 "" ;;
      3) set -- 4 40 70 "$DNS_I1" ;;
      4) set -- 4 40 70 "$QUIC_I1" ;;
      5) set -- 120 23 911 "" ;;
    esac
    for port in $_ports; do
      if [ -f "$NEXT_FLAG" ]; then
        rm -f "$NEXT_FLAG" "$NEXT_PORT_FLAG"
        log "Manual skip requested -> moving to next config"
        return 2
      fi
      if [ -f "$NEXT_PORT_FLAG" ]; then
        rm -f "$NEXT_PORT_FLAG"
        log "Manual next port requested -> skipping port $port"
        continue
      fi
      log "  trying '$P_NAME' | $_ep_ip:$port | preset $p"
      if ! setup_ram "$_ep_ip" "$port" "$1" "$2" "$3" "$4"; then
        log "  -> awg0 RAM setup failed (preset $p)"
        continue
      fi
      if works; then
        finish
        ACTIVE_KEY="$_key"; ACTIVE_NAME="$P_NAME"; ACTIVE_PORT="$port"
        ACTIVE_PRESET="$p"; ACTIVE_HOST="$_ep_ip"
        set_state "connected" "$P_NAME" "$port" "$p" "$_ep_ip" "$LAST_LAT"
        save_last "$P_NAME" "$port" "$p"
        log "CONNECTED: '$P_NAME' | $_ep_ip:$port | preset $p (Jc=$1 Jmin=$2 Jmax=$3) | $LAST_LAT"
        return 0
      fi
    done
  done
  return 1
}

try_profile() { # key [rotate_after_port] [prefer_preset] [prefer_port_first] [excl_bad=1]
  _key="$1"; _bad_port="$2"; _pref_p="$3"; _pref_port="$4"; _excl_bad="$5"
  load_profile "$_key" || { log "Failed to load profile $_key"; return 1; }

  KEY=$(get_cfg PrivateKey); PUB=$(get_cfg PublicKey); PSK=$(get_cfg PresharedKey)
  EP=$(get_cfg Endpoint); HOST=${EP%:*}; PORT=${EP##*:}
  [ -n "$P_IP" ] && HOST="$P_IP"
  if [ -z "$KEY" ] || [ -z "$PUB" ] || [ -z "$HOST" ]; then
    log "Skipping '$P_NAME': invalid WireGuard config"
    return 1
  fi

  USED_CACHE=0
  if ! is_valid_ip "$HOST" && is_valid_ip "$(get_cached_ip "$HOST")"; then
    USED_CACHE=1
  fi

  EP_IP=$(resolve_host "$HOST" 0)
  if ! is_valid_ip "$EP_IP"; then
    log "Skipping '$P_NAME': could not resolve clean IP for $HOST (poisoned/offline)"
    return 1
  fi

  ALL_PORTS=""
  for p_try in $PORT $CUSTOM_PORTS; do
    [ -n "$p_try" ] || continue
    case " $ALL_PORTS " in *" $p_try "*) ;; *) ALL_PORTS="$ALL_PORTS $p_try" ;; esac
  done

  PORTS=""
  if [ -n "$_bad_port" ]; then
    _p_after=""; _p_before=""; _p_found=0
    for p_try in $ALL_PORTS; do
      if [ "$p_try" = "$_bad_port" ]; then _p_found=1; continue; fi
      if [ "$_p_found" = "1" ]; then _p_after="$_p_after $p_try"
      else _p_before="$_p_before $p_try"; fi
    done
    PORTS="$_p_after $_p_before"
    [ "$_excl_bad" != "1" ] && PORTS="$PORTS $_bad_port"
  else
    for p_try in $_pref_port $ALL_PORTS; do
      [ -n "$p_try" ] || continue
      case " $PORTS " in *" $p_try "*) ;; *) PORTS="$PORTS $p_try" ;; esac
    done
  fi

  PRESETS=""
  HAS_CUSTOM=0
  [ -n "$C_JC" ] && [ -n "$C_JMIN" ] && [ -n "$C_JMAX" ] && HAS_CUSTOM=1
  for pr in $_pref_p 0 1 3 4 2 5; do
    [ -n "$pr" ] || continue
    [ "$pr" = "0" ] && [ "$HAS_CUSTOM" != "1" ] && continue
    [ "$pr" = "3" ] && [ "$HAS_I1" != "1" ] && continue
    [ "$pr" = "4" ] && [ "$HAS_I1" != "1" ] && continue
    case " $PRESETS " in *" $pr "*) ;; *) PRESETS="$PRESETS $pr" ;; esac
  done

  attempt_ip "$EP_IP" "$_key" "$PORTS" "$PRESETS"
  rc=$?
  [ "$rc" -eq 0 ] && return 0
  [ "$rc" -eq 2 ] && return 2

  if [ "$USED_CACHE" = "1" ]; then
    NEW_IP=$(resolve_host "$HOST" 1)
    if is_valid_ip "$NEW_IP" && [ "$NEW_IP" != "$EP_IP" ]; then
      log "Server IP changed ($EP_IP -> $NEW_IP), retrying '$P_NAME'..."
      attempt_ip "$NEW_IP" "$_key" "$PORTS" "$PRESETS"
      rc2=$?
      [ "$rc2" -eq 0 ] && return 0
      [ "$rc2" -eq 2 ] && return 2
    fi
  fi

  log "All tested ports/presets failed for '$P_NAME'."
  return 1
}

monitor() {
  fails=0
  while true; do
    s=0
    while [ $s -lt 15 ]; do
      if [ -f "$NEXT_FLAG" ]; then
        rm -f "$NEXT_FLAG" "$NEXT_PORT_FLAG"
        log "Manual switch requested -> jumping to next config..."
        return 2
      fi
      if [ -f "$NEXT_PORT_FLAG" ]; then
        rm -f "$NEXT_PORT_FLAG"
        log "Manual Next Port requested -> rotating port on '$ACTIVE_NAME'..."
        return 3
      fi
      sleep 1; s=$((s+1))
    done

    ok=0; lat=""
    pout=$(ping -I "$IF" -c1 -W3 "$TEST_IP" 2>/dev/null)
    if [ $? -eq 0 ]; then
      ok=1; lat=$(echo "$pout" | sed -n 's/.*time=\([0-9.]*\).*/\1ms/p' | head -n1)
    else
      pout=$(ping -I "$IF" -c1 -W3 "$TEST_IP2" 2>/dev/null)
      if [ $? -eq 0 ]; then
        ok=1; lat=$(echo "$pout" | sed -n 's/.*time=\([0-9.]*\).*/\1ms/p' | head -n1)
      elif command -v curl >/dev/null 2>&1; then
        if [ "$MODE" = "passwall" ] && [ -s "$SOCKS_PID" ] && kill -0 "$(cat "$SOCKS_PID")" 2>/dev/null; then
          curl -sI --socks5-hostname "127.0.0.1:$SOCKS_PORT" --connect-timeout 4 --max-time 6 https://cp.cloudflare.com/generate_204 >/dev/null 2>&1 && { ok=1; lat="ok(socks)"; }
        elif [ "$MODE" = "full" ]; then
          curl -sI --interface "$IF" --connect-timeout 4 --max-time 6 https://cp.cloudflare.com/generate_204 >/dev/null 2>&1 && { ok=1; lat="ok(https)"; }
        fi
      fi
    fi

    if [ "$ok" = "1" ]; then
      [ "$fails" -gt 0 ] && log "Recovered on '$ACTIVE_NAME' (port $ACTIVE_PORT)."
      fails=0
      set_state "connected" "$ACTIVE_NAME" "$ACTIVE_PORT" "$ACTIVE_PRESET" "$ACTIVE_HOST" "$lat"
      warm_dns_cache 1 &
    else
      fails=$((fails+1))
      log "Health check failed ($fails/3) on '$ACTIVE_NAME' (port $ACTIVE_PORT)"
      if [ "$fails" -ge 3 ]; then
        log "Disruption confirmed on '$ACTIVE_NAME' (port $ACTIVE_PORT)!"
        return 1
      fi
    fi
    trim_log
  done
}

log "AWG Auto v3.3 started | Mode: $MODE | AWG I1: $HAS_I1 | MTU: $MTU"
apply_firewall

ACTIVE_KEY=""; ACTIVE_NAME=""; ACTIVE_PORT=""; ACTIVE_PRESET=""; ACTIVE_HOST=""
RETRY_SAME=0; MANUAL_PORT=0; SKIP_CURRENT=0; FIRST_BOOT=1

while true; do
  KEYS=$(get_profile_keys)
  if [ -z "$KEYS" ]; then
    log "ERROR: Profile list is empty."
    set_state "disconnected" "" "" "" "" ""
    exit 1
  fi

  CONNECTED=0

  if [ "$FIRST_BOOT" = "1" ] && [ -s "$LAST_FILE" ]; then
    FIRST_BOOT=0
    l_name=$(sed -n 's/^LAST_NAME=//p' "$LAST_FILE" | head -n1)
    l_port=$(sed -n 's/^LAST_PORT=//p' "$LAST_FILE" | head -n1)
    l_pres=$(sed -n 's/^LAST_PRESET=//p' "$LAST_FILE" | head -n1)
    for k in $KEYS; do
      load_profile "$k" 2>/dev/null || continue
      if [ "$P_NAME" = "$l_name" ]; then
        log "Fast-reconnecting last working combo: '$l_name' (port $l_port, preset $l_pres)"
        if try_profile "$k" "" "$l_pres" "$l_port" "0"; then CONNECTED=1; fi
        break
      fi
    done
  fi
  FIRST_BOOT=0

  if [ "$CONNECTED" = "0" ] && [ "$RETRY_SAME" = "1" ] && [ -n "$ACTIVE_KEY" ]; then
    teardown_tunnel
    if [ "$MANUAL_PORT" = "1" ]; then
      log "Manual Next Port: trying other ports on '$ACTIVE_NAME' (leaving port $ACTIVE_PORT)..."
      try_profile "$ACTIVE_KEY" "$ACTIVE_PORT" "$ACTIVE_PRESET" "" "1"
      trc=$?
      if [ "$trc" -eq 0 ]; then
        CONNECTED=1
      elif [ "$trc" -ne 2 ]; then
        log "No other port worked on '$ACTIVE_NAME'; restoring port $ACTIVE_PORT..."
        if try_profile "$ACTIVE_KEY" "" "$ACTIVE_PRESET" "$ACTIVE_PORT" "0"; then CONNECTED=1; fi
      fi
    else
      log "Checking other ports on '$ACTIVE_NAME' before switching config..."
      if try_profile "$ACTIVE_KEY" "$ACTIVE_PORT" "$ACTIVE_PRESET" "" "0"; then CONNECTED=1; fi
    fi
    RETRY_SAME=0; MANUAL_PORT=0
  fi

  if [ "$CONNECTED" = "0" ]; then
    ORDERED=""; BEFORE=""; FOUND=0
    for k in $KEYS; do
      if [ -n "$ACTIVE_KEY" ] && [ "$k" = "$ACTIVE_KEY" ]; then FOUND=1; continue; fi
      if [ "$FOUND" = "1" ] || [ -z "$ACTIVE_KEY" ]; then ORDERED="$ORDERED $k"; else BEFORE="$BEFORE $k"; fi
    done
    ORDERED="$ORDERED $BEFORE"
    if [ -n "$ACTIVE_KEY" ] && [ "$SKIP_CURRENT" = "1" ]; then ORDERED="$ORDERED $ACTIVE_KEY"
    elif [ -z "$ORDERED" ] && [ -n "$ACTIVE_KEY" ]; then ORDERED="$ACTIVE_KEY"; fi
    SKIP_CURRENT=0

    teardown_tunnel
    for k in $ORDERED; do
      if try_profile "$k" "" "" "" "0"; then CONNECTED=1; break; fi
    done
  fi

  if [ "$CONNECTED" = "1" ]; then
    monitor
    mrc=$?
    if [ "$mrc" = "1" ]; then RETRY_SAME=1; MANUAL_PORT=0; SKIP_CURRENT=0
    elif [ "$mrc" = "3" ]; then RETRY_SAME=1; MANUAL_PORT=1; SKIP_CURRENT=0
    else RETRY_SAME=0; MANUAL_PORT=0; SKIP_CURRENT=1; fi
  else
    set_state "testing" "retrying..." "" "" "" ""
    log "All profiles failed. Waiting 15s before next round..."
    ACTIVE_KEY=""
    stop_socks_bridge
    teardown_tunnel
    sleep 15
  fi
  trim_log
done
__END_FILE__

cat > /usr/bin/awg-auto-ctl <<'__END_FILE__'
#!/bin/sh
PID=/tmp/awg-auto.pid
SOCKS_PID=/tmp/awg-socks.pid
LOG=/tmp/awg-auto.log
STATE=/tmp/awg-auto.state
NEXT=/tmp/awg-auto.next
NEXT_PORT=/tmp/awg-auto.nextport
DNS_BAK=/etc/awg-auto.dns.bak
DNS_CACHE=/etc/awg-auto-dns.cache

running() { [ -s "$PID" ] && kill -0 "$(cat "$PID")" 2>/dev/null; }
get_st() { sed -n "s/^$1=//p" "$STATE" 2>/dev/null | head -n1; }

fmt_bytes() {
  awk -v b="${1:-0}" 'BEGIN{
    if (b >= 1073741824) printf "%.2f GB", b/1073741824;
    else if (b >= 1048576) printf "%.2f MB", b/1048576;
    else if (b >= 1024) printf "%.1f KB", b/1024;
    else printf "%d B", b;
  }'
}

restore_dns() {
  [ -f "$DNS_BAK" ] || return 0
  orig_nr=$(sed -n 's/^ORIG_NORESOLV=//p' "$DNS_BAK" | head -n1)
  orig_sv=$(sed -n 's/^ORIG_SERVER=//p' "$DNS_BAK" | head -n1)
  uci -q delete dhcp.@dnsmasq[0].server
  if [ -n "$orig_nr" ]; then uci set "dhcp.@dnsmasq[0].noresolv=$orig_nr"
  else uci -q delete dhcp.@dnsmasq[0].noresolv; fi
  for s in $orig_sv; do uci add_list "dhcp.@dnsmasq[0].server=$s"; done
  uci commit dhcp
  rm -f "$DNS_BAK"
  /etc/init.d/dnsmasq restart >/dev/null 2>&1
}

case "$1" in
  start)
    if running; then
      p=$(cat "$PID"); kill "$p" 2>/dev/null; sleep 1; kill -9 "$p" 2>/dev/null
    fi
    if [ -s "$SOCKS_PID" ]; then
      sp=$(cat "$SOCKS_PID"); kill "$sp" 2>/dev/null; kill -9 "$sp" 2>/dev/null
    fi
    rm -f "$PID" "$SOCKS_PID" "$NEXT" "$NEXT_PORT" "$STATE"
    : > "$LOG"
    start-stop-daemon -S -b -m -p "$PID" -x /usr/bin/awg-auto -- --daemon
    sleep 1 ;;
  next)
    running && touch "$NEXT" ;;
  next-port)
    running && touch "$NEXT_PORT" ;;
  stop)
    if running; then
      p=$(cat "$PID"); kill "$p" 2>/dev/null; sleep 1; kill -9 "$p" 2>/dev/null
    fi
    if [ -s "$SOCKS_PID" ]; then
      sp=$(cat "$SOCKS_PID"); kill "$sp" 2>/dev/null; kill -9 "$sp" 2>/dev/null
    fi
    rm -f "$PID" "$SOCKS_PID" "$NEXT" "$NEXT_PORT" "$STATE" /tmp/awg-socks.json /tmp/awg-test.conf
    ip route del 0.0.0.0/1 dev awg0 2>/dev/null
    ip route del 128.0.0.0/1 dev awg0 2>/dev/null
    ip route del default dev awg0 metric 900 2>/dev/null
    ip route flush table 51820 2>/dev/null
    while ip rule del pref 500 2>/dev/null; do :; done
    [ -s /tmp/awg-auto.epip ] && ip route del "$(cat /tmp/awg-auto.epip)/32" 2>/dev/null
    rm -f /tmp/awg-auto.epip
    ip link del awg0 2>/dev/null
    for s in network.awg0 network.awg0_peer firewall.awg_zone firewall.awg_fwd firewall.awg_ks; do
      uci -q delete "$s"
    done
    uci commit network; uci commit firewall
    restore_dns
    /etc/init.d/firewall reload >/dev/null 2>&1
    echo "stopped" > "$LOG" ;;
  autostart)
    if [ "$2" = "on" ]; then /etc/init.d/awg-auto enable && echo "enabled"
    else /etc/init.d/awg-auto disable && echo "disabled"; fi ;;
  autostart-status)
    if /etc/init.d/awg-auto enabled 2>/dev/null; then echo "1"; else echo "0"; fi ;;
  status)
    hs=$(awg show awg0 latest-handshakes 2>/dev/null | awk '{print $2; exit}')
    xfer=$(awg show awg0 transfer 2>/dev/null | head -n1)
    rx=$(echo "$xfer" | awk '{print $2}')
    tx=$(echo "$xfer" | awk '{print $3}')
    cached_n=0
    [ -s "$DNS_CACHE" ] && cached_n=$(wc -l < "$DNS_CACHE" 2>/dev/null || echo 0)
    st=$(get_st STATE); pr=$(get_st PROFILE); pt=$(get_st PORT); ps=$(get_st PRESET)
    ho=$(get_st HOST); lt=$(get_st LATENCY); md=$(get_st MODE); sp=$(get_st SOCKS_PORT)
    hs_str="none"; age=999999
    if [ "${hs:-0}" -gt 0 ]; then
      age=$(($(date +%s) - hs))
      hs_str="${age}s ago"
    fi
    if running; then
      if [ "$st" = "connected" ] && [ "${hs:-0}" -gt 0 ] && [ "$age" -lt 180 ]; then
        echo "State: CONNECTED (Watchdog active | Mode: $md)"
        echo "Active: $pr | $ho:$pt | Preset: $ps | Ping: ${lt:-n/a} | Handshake: $hs_str"
        echo "Traffic: RX $(fmt_bytes "$rx") / TX $(fmt_bytes "$tx") | Auto-DNS Cache: ${cached_n} server(s)"
        if [ "$md" = "passwall" ]; then
          if [ -s "$SOCKS_PID" ] && kill -0 "$(cat "$SOCKS_PID")" 2>/dev/null; then
            echo "Passwall SOCKS5 Bridge: 127.0.0.1:$sp (RUNNING)"
          else
            echo "Passwall SOCKS5 Bridge: NOT RUNNING (bind Passwall directly to awg0)"
          fi
        fi
      else
        echo "State: TESTING / FAILOVER... (Mode: ${md:-init} | Cached IPs: ${cached_n})"
        [ -n "$pr" ] && echo "Trying: $pr ($ho)"
      fi
    else
      echo "State: DISCONNECTED (Cached IPs: ${cached_n})"
    fi
    echo "------------------------------------------------------------"
    if [ -s "$LOG" ]; then tail -n 30 "$LOG"; else echo "(waiting for log...)"; fi ;;
esac
__END_FILE__

cat > /etc/init.d/awg-auto <<'__END_FILE__'
#!/bin/sh /etc/rc.common
START=99
STOP=10

start() {
  /usr/bin/awg-auto-ctl start
}

stop() {
  /usr/bin/awg-auto-ctl stop
}

restart() {
  /usr/bin/awg-auto-ctl start
}
__END_FILE__

cat > /www/luci-static/resources/view/awg-auto.js <<'__END_FILE__'
'use strict';
'require view';
'require fs';
'require poll';
'require ui';

var CTL = '/usr/bin/awg-auto-ctl';
var PFILE = '/etc/awg-auto-profiles.json';
var CFILE = '/etc/awg-auto-config.json';
var OLD_CONF = '/etc/awg-auto.conf';

return view.extend({
  load: function() {
    return Promise.all([
      L.resolveDefault(fs.read(PFILE), ''),
      L.resolveDefault(fs.read(CFILE), ''),
      L.resolveDefault(fs.read(OLD_CONF), ''),
      L.resolveDefault(fs.exec(CTL, [ 'autostart-status' ]), { stdout: '0' })
    ]);
  },

  render: function(res) {
    var profiles = [];
    var cfg = {
      mode: 'full', socks_port: '10808', killswitch: '0', auto_dns: '1',
      mtu: '1280', ports: '443 80 53 123 1194 65142',
      custom_jc: '', custom_jmin: '', custom_jmax: '', custom_i1: ''
    };
    var bootOn = ((res[3] && res[3].stdout) || '').trim() === '1';

    try {
      if (res[0] && res[0].trim()) {
        var parsed = JSON.parse(res[0]);
        if (parsed && Array.isArray(parsed.profiles)) profiles = parsed.profiles;
      } else if (res[2] && res[2].trim()) {
        profiles.push({ name: 'Default Config', ip: '', conf: res[2].trim() });
      }
    } catch (e) {}
    try {
      if (res[1] && res[1].trim()) {
        var cp = JSON.parse(res[1]);
        Object.keys(cfg).forEach(function(k) { if (cp[k] !== undefined) cfg[k] = String(cp[k]); });
      }
    } catch (e) {}

    var listBox = E('div', { 'style': 'margin:10px 0' });
    var nameIn = E('input', { 'class': 'cbi-input-text', 'dir': 'ltr', 'placeholder': 'Profile name (optional)', 'style': 'width:200px;margin-right:6px' });
    var ipIn = E('input', { 'class': 'cbi-input-text', 'dir': 'ltr', 'placeholder': 'Override IP (auto-cached)', 'style': 'width:200px' });
    var area = E('textarea', { 'class': 'cbi-input-textarea', 'rows': 7, 'dir': 'ltr',
      'style': 'width:100%;font-family:monospace;margin-top:6px', 'placeholder': '[Interface]\nPrivateKey = ...' });
    var out = E('pre', { 'dir': 'ltr', 'style': 'white-space:pre-wrap;background:#111;color:#ddd;padding:10px;border-radius:4px;min-height:130px;max-height:360px;overflow:auto' }, 'Loading...');

    var modeSel = E('select', { 'class': 'cbi-input-select' }, [
      E('option', { 'value': 'full', 'selected': cfg.mode === 'full' ? '' : null }, 'Full Tunnel (Standalone Router VPN)'),
      E('option', { 'value': 'passwall', 'selected': cfg.mode === 'passwall' ? '' : null }, 'Passwall / Passwall2 Mode (SOCKS5 Bridge + awg0)')
    ]);
    var socksIn = E('input', { 'class': 'cbi-input-text', 'dir': 'ltr', 'style': 'width:100px', 'value': cfg.socks_port });
    var mtuIn = E('input', { 'class': 'cbi-input-text', 'dir': 'ltr', 'style': 'width:100px', 'value': cfg.mtu });
    var portsIn = E('input', { 'class': 'cbi-input-text', 'dir': 'ltr', 'style': 'width:280px', 'value': cfg.ports });
    var bootCb = E('input', { 'type': 'checkbox', 'checked': bootOn ? '' : null });
    var ksCb = E('input', { 'type': 'checkbox', 'checked': cfg.killswitch === '1' ? '' : null });
    var dnsCb = E('input', { 'type': 'checkbox', 'checked': cfg.auto_dns === '1' ? '' : null });
    var jcIn = E('input', { 'class': 'cbi-input-text', 'dir': 'ltr', 'style': 'width:70px', 'placeholder': 'Jc', 'value': cfg.custom_jc });
    var jminIn = E('input', { 'class': 'cbi-input-text', 'dir': 'ltr', 'style': 'width:70px', 'placeholder': 'Jmin', 'value': cfg.custom_jmin });
    var jmaxIn = E('input', { 'class': 'cbi-input-text', 'dir': 'ltr', 'style': 'width:70px', 'placeholder': 'Jmax', 'value': cfg.custom_jmax });
    var i1In = E('input', { 'class': 'cbi-input-text', 'dir': 'ltr', 'style': 'width:240px', 'placeholder': 'Optional I1 packet', 'value': cfg.custom_i1 });

    var pwHint = E('div', { 'style': 'margin:8px 0;padding:8px 12px;border-left:3px solid #2b8a3e;background:rgba(43,138,62,0.12)' }, '');

    function syncHint() {
      pwHint.style.display = (modeSel.value === 'passwall') ? 'block' : 'none';
      pwHint.textContent = 'Passwall Mode: Add a Socks node in Passwall/Passwall2 -> Address: 127.0.0.1 | Port: ' + (socksIn.value.trim() || '10808') + ' (TCP + UDP). Server IPs are resolved and cached automatically via DoH.';
    }
    modeSel.addEventListener('change', syncHint);
    socksIn.addEventListener('input', syncHint);
    syncHint();

    function extractHost(conf) {
      var m = (conf || '').match(/^\s*Endpoint\s*=\s*([^\r\n]+)/im);
      return m ? m[1].trim() : 'unknown';
    }

    function saveAll() {
      cfg.mode = modeSel.value;
      cfg.socks_port = socksIn.value.trim() || '10808';
      cfg.killswitch = ksCb.checked ? '1' : '0';
      cfg.auto_dns = dnsCb.checked ? '1' : '0';
      cfg.mtu = mtuIn.value.trim() || '1280';
      cfg.ports = portsIn.value.trim() || '443 80 53 123 1194 65142';
      cfg.custom_jc = jcIn.value.trim();
      cfg.custom_jmin = jminIn.value.trim();
      cfg.custom_jmax = jmaxIn.value.trim();
      cfg.custom_i1 = i1In.value.trim();
      return Promise.all([
        fs.write(PFILE, JSON.stringify({ profiles: profiles }, null, 2) + '\n', 384),
        fs.write(CFILE, JSON.stringify(cfg, null, 2) + '\n', 384),
        fs.exec(CTL, [ 'autostart', bootCb.checked ? 'on' : 'off' ])
      ]);
    }

    function fail(e) {
      ui.addNotification(null, E('p', {}, e.message || String(e)), 'danger');
    }

    function renderList() {
      listBox.innerHTML = '';
      if (!profiles.length) {
        listBox.appendChild(E('p', { 'style': 'color:#888' }, 'No configs added yet. Upload .conf files or paste one below.'));
        return;
      }
      var rows = [ E('tr', { 'class': 'tr table-titles' }, [
        E('th', { 'class': 'th' }, '#'),
        E('th', { 'class': 'th' }, 'Name / Endpoint'),
        E('th', { 'class': 'th' }, 'Override IP (optional)'),
        E('th', { 'class': 'th' }, 'Actions')
      ]) ];

      profiles.forEach(function(p, idx) {
        var ipEdit = E('input', {
          'class': 'cbi-input-text', 'dir': 'ltr', 'style': 'width:140px',
          'placeholder': 'Auto (DoH+Cache)', 'value': p.ip || '',
          'change': function(ev) { p.ip = ev.target.value.trim(); }
        });
        rows.push(E('tr', { 'class': 'tr' }, [
          E('td', { 'class': 'td' }, String(idx + 1)),
          E('td', { 'class': 'td', 'dir': 'ltr' }, [
            E('strong', {}, p.name || ('Profile ' + (idx + 1))), E('br'),
            E('small', { 'style': 'color:#777' }, extractHost(p.conf))
          ]),
          E('td', { 'class': 'td' }, [ ipEdit ]),
          E('td', { 'class': 'td' }, [
            E('button', { 'class': 'btn', 'disabled': idx === 0 ? '' : null, 'click': function() {
              var t = profiles[idx - 1]; profiles[idx - 1] = profiles[idx]; profiles[idx] = t; renderList();
            } }, '▲'), ' ',
            E('button', { 'class': 'btn', 'disabled': idx === profiles.length - 1 ? '' : null, 'click': function() {
              var t = profiles[idx + 1]; profiles[idx + 1] = profiles[idx]; profiles[idx] = t; renderList();
            } }, '▼'), ' ',
            E('button', { 'class': 'btn cbi-button-remove', 'click': function() {
              profiles.splice(idx, 1); renderList();
            } }, 'Delete')
          ])
        ]));
      });
      listBox.appendChild(E('table', { 'class': 'table' }, rows));
    }

    var fileIn = E('input', { 'type': 'file', 'accept': '.conf', 'multiple': 'multiple', 'change': function(ev) {
      var files = Array.prototype.slice.call(ev.target.files || []);
      if (!files.length) return;
      Promise.all(files.map(function(f) {
        return f.text().then(function(t) {
          return { name: f.name.replace(/\.conf$/i, ''), ip: '', conf: t.trim() };
        });
      })).then(function(added) {
        added.forEach(function(item) { if (item.conf) profiles.push(item); });
        renderList();
        ev.target.value = '';
        return saveAll();
      }).then(function() {
        ui.addNotification(null, E('p', {}, 'Added ' + files.length + ' config(s).'), 'info');
      }).catch(fail);
    } });

    function addManual() {
      var txt = area.value.trim();
      if (!txt) return ui.addNotification(null, E('p', {}, 'Paste a WireGuard config first.'), 'warning');
      var nm = nameIn.value.trim() || extractHost(txt).split(':')[0] || ('Profile ' + (profiles.length + 1));
      profiles.push({ name: nm, ip: ipIn.value.trim(), conf: txt });
      nameIn.value = ''; ipIn.value = ''; area.value = '';
      renderList();
      return saveAll().catch(fail);
    }

    function refresh() {
      return fs.exec(CTL, [ 'status' ]).then(function(r) {
        out.textContent = r.stdout || r.stderr || 'No output';
      });
    }

    function connect() {
      if (!profiles.length && area.value.trim()) addManual();
      if (!profiles.length)
        return ui.addNotification(null, E('p', {}, 'Add at least one WireGuard config first.'), 'warning');
      return saveAll()
        .then(function() { return fs.exec(CTL, [ 'start' ]); })
        .then(refresh).catch(fail);
    }

    function switchNextPort() { return fs.exec(CTL, [ 'next-port' ]).then(refresh).catch(fail); }
    function switchNext() { return fs.exec(CTL, [ 'next' ]).then(refresh).catch(fail); }
    function disconnect() { return fs.exec(CTL, [ 'stop' ]).then(refresh).catch(fail); }

    renderList();
    poll.add(refresh, 3);
    refresh();

    return E('div', {}, [
      E('h2', {}, 'AWG Auto v3.3 (Auto-DNS Cache & Passwall Ready)'),
      E('h3', {}, '1. Mode & Settings'),
      E('div', { 'style': 'display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:8px' }, [
        E('label', {}, [ E('strong', {}, 'Mode: '), modeSel ]),
        E('label', {}, [ 'SOCKS5 Port: ', socksIn ]),
        E('label', {}, [ 'MTU: ', mtuIn ])
      ]),
      pwHint,
      E('div', { 'style': 'display:flex;flex-wrap:wrap;gap:16px;margin:8px 0' }, [
        E('label', {}, [ bootCb, ' Auto-Start on Boot' ]),
        E('label', {}, [ dnsCb, ' Auto DNS (Full Tunnel)' ]),
        E('label', {}, [ ksCb, ' Kill Switch (Full Tunnel)' ])
      ]),
      E('details', { 'style': 'margin:8px 0' }, [
        E('summary', { 'style': 'cursor:pointer;font-weight:bold' }, 'Advanced: Custom Ports & Preset'),
        E('p', { 'style': 'margin-top:8px' }, [ 'Ports to test: ', portsIn ]),
        E('p', {}, [ 'Custom Preset (tested first if filled): ', jcIn, ' ', jminIn, ' ', jmaxIn, ' ', i1In ])
      ]),
      E('h3', {}, '2. Saved Configs (Priority Order)'),
      listBox,
      E('p', {}, [
        E('button', { 'class': 'btn cbi-button-apply', 'click': ui.createHandlerFn(this, connect) }, 'Connect / Apply'), ' ',
        E('button', { 'class': 'btn cbi-button-action', 'click': ui.createHandlerFn(this, switchNextPort) }, 'Next Port'), ' ',
        E('button', { 'class': 'btn cbi-button-action', 'click': ui.createHandlerFn(this, switchNext) }, 'Next Config'), ' ',
        E('button', { 'class': 'btn cbi-button-reset', 'click': ui.createHandlerFn(this, disconnect) }, 'Disconnect'), ' ',
        E('button', { 'class': 'btn', 'click': ui.createHandlerFn(this, function() {
          return saveAll().then(function() { ui.addNotification(null, E('p', {}, 'Settings & profiles saved.'), 'info'); }).catch(fail);
        }) }, 'Save Only')
      ]),
      E('h3', {}, '3. Live Status & Watchdog Log'),
      out,
      E('h3', {}, '4. Add Configs'),
      E('p', {}, [ E('strong', {}, 'Upload .conf files: '), fileIn ]),
      E('p', {}, [ nameIn, ipIn ]),
      area,
      E('p', { 'style': 'margin-top:6px' }, [
        E('button', { 'class': 'btn cbi-button-add', 'click': ui.createHandlerFn(this, addManual) }, 'Add Pasted Config')
      ])
    ]);
  },

  handleSaveApply: null,
  handleSave: null,
  handleReset: null
});
__END_FILE__

cat > /usr/share/luci/menu.d/luci-app-awg-auto.json <<'__END_FILE__'
{ "admin/services/awg-auto": { "title": "AWG Auto", "order": 60,
  "action": { "type": "view", "path": "awg-auto" },
  "depends": { "acl": [ "luci-app-awg-auto" ] } } }
__END_FILE__

cat > /usr/share/rpcd/acl.d/luci-app-awg-auto.json <<'__END_FILE__'
{ "luci-app-awg-auto": { "description": "AWG Auto",
  "read": { "file": { "/etc/awg-auto-profiles.json": [ "read" ], "/etc/awg-auto-config.json": [ "read" ], "/etc/awg-auto.conf": [ "read" ], "/usr/bin/awg-auto-ctl": [ "exec" ] },
            "ubus": { "file": [ "read", "exec" ] } },
  "write": { "file": { "/etc/awg-auto-profiles.json": [ "write" ], "/etc/awg-auto-config.json": [ "write" ] },
             "ubus": { "file": [ "write" ] } } } }
__END_FILE__

chmod +x /usr/bin/awg-auto /usr/bin/awg-auto-ctl /etc/init.d/awg-auto
rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
/etc/init.d/rpcd restart
echo "Installed AWG Auto v3.3 (LuCI: Services / AWG Auto)"