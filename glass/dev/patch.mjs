import fs from 'fs';
const O='original/',F='glass/files/';
const rd=p=>fs.readFileSync(p,'utf8').replace(/\r/g,'');
function edit(rel,reps){if(rel==='usr/libexec/raywrt-wireguard-split')return;/* now maintained by hand */let s=rd(O+rel);for(const[a,b]of reps){const n=s.split(a).length-1;if(n!==1)throw Error(rel+': '+n+' matches for '+a.slice(0,70));s=s.replace(a,()=>b);}fs.writeFileSync(F+rel,s);}

edit('usr/libexec/raywrt-wireguard-split',[
[`LOCK=/var/lock/raywrt-wg-split.lock
`,`LOCK=/var/lock/raywrt-wg-split.flock
DIRECT_FILE=$DATA_DIR/custom-direct-ipv4.txt
VPN_FILE=$DATA_DIR/custom-vpn-ipv4.txt
RETRY_FILE=/tmp/raywrt-wg-split-last-try
handshake_key=
handshake_peer=
`],
[`  if ! validate_list "$tmp" "$normalized" "$countfile"; then`,`  if ! validate_list "$tmp" "$normalized" "$countfile" 100; then`],
[`  input=$1 output=$2 count_file=$3
  awk -v countfile="$count_file" '`,`  input=$1 output=$2 count_file=$3 minimum=$4
  awk -v countfile="$count_file" -v minimum="$minimum" '`],
[`if(bad || count<100 || count>50000) exit 1`,`if(bad || count<minimum || count>50000) exit 1`],
[`  mkdir -p "$DATA_DIR" || return 1
  tmp="$IP_FILE.download.$$"`,`  mkdir -p "$DATA_DIR" || return 1
  date +%s >"$RETRY_FILE"
  tmp="$IP_FILE.download.$$"`],
// one nft transaction creates and fills everything, so there is no half-ready state
[rd(O+'usr/libexec/raywrt-wireguard-split').match(/ensure_nft\(\) \{[\s\S]*?\n\}\n\nupdate_set\(\) \{[\s\S]*?\n\}\n/)[0],
`set_elements() {
  [ -s "$2" ] || return 0
  awk -v head="add element ip $TABLE_NAME $1 { " 'NF { printf "%s%s", (sep ? ", " : head), $0; sep=1 } END { if(sep) print " }" }' "$2"
}

# Build the table, rules and all three lists in one atomic transaction.
load_nft() {
  [ -s "$IP_FILE" ] || { echo 'Iran IPv4 list is missing; update it first.' >&2; return 1; }
  tmp="/tmp/$TABLE_NAME.load.$$"
  {
    cat <<EOF
add table ip $TABLE_NAME
delete table ip $TABLE_NAME
add table ip $TABLE_NAME
add set ip $TABLE_NAME iran4 { type ipv4_addr; flags interval; auto-merge; }
add set ip $TABLE_NAME direct4 { type ipv4_addr; flags interval; auto-merge; }
add set ip $TABLE_NAME vpn4 { type ipv4_addr; flags interval; auto-merge; }
add chain ip $TABLE_NAME prerouting { type filter hook prerouting priority -150; policy accept; }
add chain ip $TABLE_NAME output { type route hook output priority -150; policy accept; }
EOF
    for chain in prerouting output; do
      echo "add rule ip $TABLE_NAME $chain ip daddr @vpn4 return"
      echo "add rule ip $TABLE_NAME $chain ip daddr @direct4 meta mark set meta mark | $MARK return"
      echo "add rule ip $TABLE_NAME $chain ip daddr @iran4 meta mark set meta mark | $MARK"
    done
    set_elements iran4 "$IP_FILE"
    set_elements direct4 "$DIRECT_FILE"
    set_elements vpn4 "$VPN_FILE"
  } >"$tmp"
  nft -f "$tmp" >/dev/null 2>&1
  rc=$?; rm -f "$tmp"
  [ "$rc" -eq 0 ] || echo 'The route lists could not be loaded into nftables.' >&2
  return "$rc"
}

list_stamp() { cat "$UPDATED_FILE" "$DIRECT_FILE" "$VPN_FILE" 2>/dev/null | md5sum | cut -d' ' -f1; }
`],
[`  set_ready=yes
  nft list set ip "$TABLE_NAME" iran4 >/dev/null 2>&1 || set_ready=no
  ensure_nft || { echo 'Could not create the RayWRT nftables routing rules.' >&2; return 1; }
  ensure_policy "$wan" || return 1
  stamp=$(cat "$UPDATED_FILE" 2>/dev/null || echo 0)
  applied=$(cat "$APPLIED_FILE" 2>/dev/null || echo none)
  if [ "$set_ready" != yes ] || [ "$stamp" != "$applied" ]; then
    update_set || return 1
    printf '%s\\n' "$stamp" >"$APPLIED_FILE"
  fi`,`  ensure_policy "$wan" || return 1
  stamp=$(list_stamp)
  applied=$(cat "$APPLIED_FILE" 2>/dev/null || echo none)
  if [ "$stamp" != "$applied" ] || ! nft list chain ip "$TABLE_NAME" output >/dev/null 2>&1; then
    load_nft || return 1
    printf '%s\\n' "$stamp" >"$APPLIED_FILE"
  fi`],
[`nft_state=inactive; nft list set ip "$TABLE_NAME" iran4 >/dev/null`,`nft_state=inactive; nft list chain ip "$TABLE_NAME" output >/dev/null`],
[`  if [ "$enabled" = 1 ] && vpn_has_handshake "$wg" &&`,`  handshake_age=never
  last=$(wg show "$wg" latest-handshakes 2>/dev/null | awk '$2>m{m=$2} END{print m+0}')
  [ "\${last:-0}" -le 0 ] || handshake_age=$(($(date +%s)-last))
  custom_direct=0; [ ! -f "$DIRECT_FILE" ] || custom_direct=$(wc -l <"$DIRECT_FILE" | tr -d ' ')
  custom_vpn=0; [ ! -f "$VPN_FILE" ] || custom_vpn=$(wc -l <"$VPN_FILE" | tr -d ' ')
  printf 'handshake_age=%s\\ncustom_direct=%s\\ncustom_vpn=%s\\n' "$handshake_age" "$custom_direct" "$custom_vpn"
  if [ "$enabled" = 1 ] && vpn_has_handshake "$wg" &&`],
// an existing list is good enough to switch on with
[`-ge 21600 ]; then download_list || return 1; fi
  wan_status`,`-ge 21600 ]; then
    download_list || { [ -s "$IP_FILE" ] || return 1; echo 'Continuing with the previously saved list.'; }
  fi
  wan_status`],
[`      if mkdir "$LOCK" 2>/dev/null; then`,`      # The kernel drops this lock if the process dies, so it can never go stale.
      exec 9>"$LOCK"
      if flock -n 9; then`],
[`-ge 21600 ]; then download_list >/tmp/raywrt-wg-split-update.log 2>&1 || true; fi
        apply >/tmp/raywrt-wg-split-apply.log 2>&1 || true
        rmdir "$LOCK" 2>/dev/null || true
      fi`,`-ge 21600 ]; then
          [ "$(($(date +%s)-$(cat "$RETRY_FILE" 2>/dev/null || echo 0)))" -lt 600 ] || refresh_due=yes
        fi
        apply >/tmp/raywrt-wg-split-apply.log 2>&1 || true
        if [ "$refresh_due" = yes ]; then
          download_list >/tmp/raywrt-wg-split-update.log 2>&1 && apply >/tmp/raywrt-wg-split-apply.log 2>&1 || true
        fi
      fi
      exec 9>&-`],
[`  while :; do
    if [ "$(setting enabled 0)" = 1 ]; then
`,`  while :; do
    refresh_due=no
    if [ "$(setting enabled 0)" = 1 ]; then
`],
[`  if [ -f "$JOB_DIR/pid" ] && kill -0 "$(cat "$JOB_DIR/pid" 2>/dev/null)" 2>/dev/null; then
    echo 'A WireGuard routing task is already running.' >&2; return 1
  fi
  rmdir "$JOB_DIR/lock" 2>/dev/null || true
  mkdir "$JOB_DIR/lock" 2>/dev/null || { echo 'A WireGuard routing task is already starting.' >&2; return 1; }
`,`  exec 8>"$JOB_DIR/flock"
  flock -n 8 || { echo 'A WireGuard routing task is already running.' >&2; return 1; }
  exec 8>&-
`],
[`    echo failed >"$JOB_DIR/state"
    rmdir "$JOB_DIR/lock" 2>/dev/null || true
    echo 'Could not start`,`    echo failed >"$JOB_DIR/state"
    echo 'Could not start`],
[`  if [ "$state" = running ] && [ -f "$JOB_DIR/pid" ] && ! kill -0 "$(cat "$JOB_DIR/pid" 2>/dev/null)" 2>/dev/null; then
    state=failed; echo failed >"$JOB_DIR/state"; rmdir "$JOB_DIR/lock" 2>/dev/null || true
  fi`,`  case "$state" in
    running) grace=0;;
    starting) grace=20;;
    *) grace=;;
  esac
  if [ -n "$grace" ] && [ "$(($(date +%s)-\${job_id%%-*}))" -ge "$grace" ] && flock -n "$JOB_DIR/flock" true; then
    # Re-read: the worker may have finished between the two checks.
    state=$(cat "$JOB_DIR/state" 2>/dev/null || echo idle)
    case "$state" in running|starting) state=failed; echo failed >"$JOB_DIR/state";; esac
  fi`],
[`  echo "$$" >"$JOB_DIR/pid"
  echo running`,`  exec 8>"$JOB_DIR/flock"
  flock -n 8 || exit 1
  echo running`],
[`  if [ "$rc" -eq 0 ]; then echo success >"$JOB_DIR/state"; else echo failed >"$JOB_DIR/state"; fi
  rmdir "$JOB_DIR/lock" 2>/dev/null || true
`,`  if [ "$rc" -eq 0 ]; then echo success >"$JOB_DIR/state"; else echo failed >"$JOB_DIR/state"; fi
`],
[`  [ "$(setting enabled 0)" != 1 ] || apply
}
`,`  [ "$(setting enabled 0)" != 1 ] || locked_apply
}

locked_apply() {
  exec 9>"$LOCK"
  tries=0
  # BusyBox flock cannot wait with a timeout, so poll for the lock.
  until flock -n 9; do
    tries=$((tries + 1))
    [ "$tries" -lt 40 ] || { exec 9>&-; echo 'Routing is busy; try again shortly.' >&2; return 1; }
    sleep 1
  done
  apply; rc=$?
  exec 9>&-
  return "$rc"
}

# Called by hotplug so a reconnect takes effect at once instead of within 60s.
event() {
  [ "$(setting enabled 0)" = 1 ] || return 0
  [ "\${2:-}" = "$(setting interface '')" ] || [ "\${2:-}" = "$(setting wan_interface wan)" ] || return 0
  locked_apply
}

custom_get() {
  echo '--DIRECT--'; cat "$DIRECT_FILE" 2>/dev/null
  echo '--VPN--'; cat "$VPN_FILE" 2>/dev/null
  return 0
}

custom_set() {
  case "\${2:-}" in direct) target=$DIRECT_FILE;; vpn) target=$VPN_FILE;; *) return 2;; esac
  list=\${3:-}
  case "$list" in *[!0-9./,]*) echo 'Use IPv4 addresses or CIDR ranges only.' >&2; return 2;; esac
  mkdir -p "$DATA_DIR" || return 1
  printf '%s\\n' "$list" | tr ',' '\\n' >"$target.in.$$"
  if ! validate_list "$target.in.$$" "$target.new.$$" "$target.count.$$" 0; then
    rm -f "$target.in.$$" "$target.new.$$" "$target.count.$$"
    echo 'One of the entries is not a valid IPv4 address or CIDR range.' >&2; return 2
  fi
  asked=$(grep -c . "$target.in.$$"); kept=$(cat "$target.count.$$")
  rm -f "$target.in.$$" "$target.count.$$"
  cp "$target" "$target.old.$$" 2>/dev/null || : >"$target.old.$$"
  mv -f "$target.new.$$" "$target" || return 1
  if [ "$(setting enabled 0)" = 1 ] && ! locked_apply; then
    mv -f "$target.old.$$" "$target"; locked_apply || true
    return 1
  fi
  rm -f "$target.old.$$"
  echo "Saved $kept entries."
  [ "$asked" = "$kept" ] || echo "$((asked-kept)) private or reserved entries were skipped."
}

# Ask the kernel which way an address really goes, using the live sets.
check_target() {
  host=\${2:-}
  case "$host" in ''|-*|*[!A-Za-z0-9.-]*) echo 'Enter a domain or an IPv4 address.' >&2; return 2;; esac
  case "$host" in
    *[!0-9.]*) addresses=$(timeout 8 nslookup -type=A "$host" 127.0.0.1 2>/dev/null | awk '/^Name:/{n=1} n&&/^Address: /{print $2}' | grep -E '^[0-9]+(\\.[0-9]+){3}$' | head -n 6);;
    *) addresses=$host;;
  esac
  [ -n "$addresses" ] || { echo 'No IPv4 address was found for that name.' >&2; return 1; }
  for address in $addresses; do
    match=default; mark=0
    if nft get element ip "$TABLE_NAME" vpn4 "{ $address }" >/dev/null 2>&1; then match=custom-vpn
    elif nft get element ip "$TABLE_NAME" direct4 "{ $address }" >/dev/null 2>&1; then match=custom-direct; mark=$MARK
    elif nft get element ip "$TABLE_NAME" iran4 "{ $address }" >/dev/null 2>&1; then match=iran; mark=$MARK; fi
    device=$(ip -4 route get "$address" mark "$mark" 2>/dev/null | awk '{for(i=1;i<=NF;i++)if($i=="dev"){print $(i+1);exit}}')
    [ -n "$device" ] || { echo "$address is not a valid IPv4 address." >&2; return 1; }
    printf 'route=%s,%s,%s\\n' "$address" "$device" "$match"
  done
}
`],
[`  apply) apply ;;`,`  apply) locked_apply ;;
  event) event "$@" ;;
  check) check_target "$@" ;;
  custom_get) custom_get ;;
  custom_set) custom_set "$@" ;;`],
]);

edit('etc/init.d/raywrt-wireguard-split',[[`stop_service() {`,`# Runs after procd has killed the daemon, so it cannot re-add the rules.
service_stopped() {`]]);

const wanfn=`# With Iran split routing on, two paths leave the router. Both cross the
# physical WAN, so count there instead of only the VPN's default route.
physical_wan() {
  if [ "$(uci -q get raywrt.wireguard_split.enabled)" = 1 ]; then
    ubus call "network.interface.$(uci -q get raywrt.wireguard_split.wan_interface || echo wan)" status 2>/dev/null | jsonfilter -e '@.l3_device' 2>/dev/null | head -n 1
  fi
}
`;
edit('usr/libexec/raywrt-usage',[
[`valid_number() {`,wanfn+`valid_number() {`],
[`    dev=$(ip -4 route show default 2>/dev/null |`,`    dev=$(physical_wan)
    [ -n "$dev" ] || dev=$(ip -4 route show default 2>/dev/null |`]]);
edit('usr/libexec/raywrt-usage-control',[
[`case "\${1:-}" in
  summary)`,wanfn+`case "\${1:-}" in
  summary)`],
[`    wan_device=$(ip -4 route show default 2>/dev/null |`,`    wan_device=$(physical_wan || true)
    [ -n "$wan_device" ] || wan_device=$(ip -4 route show default 2>/dev/null |`]]);

const du=rd(O+'usr/libexec/raywrt-device-usage');
const cap=du.match(/capture\(\) \{[\s\S]*?\n\}\ninstall_rules\(\) \{[\s\S]*?\n\}\n/)[0];
edit('usr/libexec/raywrt-device-usage',[
[cap,`# Four fixed rules feed per-address set counters. The cost per packet is one
# hash lookup, however many devices there are; it used to be a rule per address.
install_rules() {
  nft list set inet "$table" up4 >/dev/null 2>&1 && return 0
  nft -f - <<EOF
add table inet $table
delete table inet $table
table inet $table {
  set up4 { type ipv4_addr; size 2048; flags dynamic; counter; }
  set down4 { type ipv4_addr; size 2048; flags dynamic; counter; }
  set up6 { type ipv6_addr; size 4096; flags dynamic; counter; }
  set down6 { type ipv6_addr; size 4096; flags dynamic; counter; }
  chain forward {
    type filter hook forward priority 1; policy accept;
    iifname "br-lan" oifname != "br-lan" meta nfproto ipv4 add @up4 { ip saddr }
    iifname != "br-lan" oifname "br-lan" meta nfproto ipv4 add @down4 { ip daddr }
    iifname "br-lan" oifname != "br-lan" meta nfproto ipv6 add @up6 { ip6 saddr }
    iifname != "br-lan" oifname "br-lan" meta nfproto ipv6 add @down6 { ip6 daddr }
  }
}
EOF
}
# "reset" reads and zeroes the counters in one step, so no bytes are lost.
# Bytes from an address without a known MAC wait in $map.pending.
capture() {
  nft list set inet "$table" up4 >/dev/null 2>&1 || return 0
  for name in up4 down4 up6 down6; do
    nft reset set inet "$table" "$name" 2>/dev/null | tr ',{' '\\n\\n' | awk -v d="\${name%?}" '$2=="counter" && $5=="bytes" && $6+0>0 {print $1","(d=="down"?$6+0",0":"0,"$6+0)}'
  done >"$map.delta"
  [ -f "$map" ] || : >"$map"; [ -f "$map.pending" ] || : >"$map.pending"
  awk -F, -v pending="$map.pending.new" '
    FILENAME==ARGV[1] {mac[$2]=$3;next}
    FILENAME==ARGV[2] {if(NF>=3&&$1!=""){d[$1]+=$2;u[$1]+=$3};next}
    ($1 in mac) {d[mac[$1]]+=$2;u[mac[$1]]+=$3;next}
    {pd[$1]+=$2;pu[$1]+=$3}
    END {for(m in d)printf "%s,%.0f,%.0f\\n",m,d[m],u[m];printf "" >pending;for(a in pd)if(++n<=200)printf "%s,%.0f,%.0f\\n",a,pd[a],pu[a] >pending}
  ' "$map" "$totals" "$map.pending" "$map.delta" >"$totals.new"
  mv -f "$map.pending.new" "$map.pending"
  mv -f "$totals.new" "$totals"
  # Drop idle addresses once in a while so rotating IPv6 addresses cannot fill the sets.
  rounds=$((rounds + 1))
  if [ "$rounds" -ge 120 ]; then
    rounds=0
    for name in up4 down4 up6 down6; do nft flush set inet "$table" "$name" 2>/dev/null || true; done
  fi
}
rounds=0
`],
[`    capture
    discover
    install_rules
`,`    discover
    install_rules
    capture
`],
[`valid_dev() { case "$1" in ''|*[!a-zA-Z0-9_.:-]*) return 1;; esac; }
`,``],
]);
