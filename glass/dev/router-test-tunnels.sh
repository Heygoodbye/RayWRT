#!/bin/sh
# Tunnel types other than plain WireGuard, in throwaway namespaces (see router-test.sh).
T=/tmp/rwu; cd $T || exit 1; umask 077
pass=0; fail=0; pids=
ok() { if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL $1: got [$2] want [$3]"; fi; }
finish() { for p in $pids; do kill "$p" 2>/dev/null; done; for n in rwuR rwuA rwuB; do ip netns del $n 2>/dev/null; done; }
trap finish EXIT
mkdir -p bin data run/raywrt-wg-split sys psw wwwP wwwW
sed -e "s#/tmp/#$T/run/#g" -e "s#DATA_DIR=/etc/raywrt#DATA_DIR=$T/data#" -e "s#/var/lock/#$T/run/#g" -e "s#/usr/libexec/raywrt-wg-endpoint-refresh#/nonexistent#g" -e "s#/etc/init.d/#$T/bin/init-#g" -e "s#/sys/class/net/#$T/sys/#g" -e "s#/usr/share/passwall2#$T/psw#g" src/raywrt-wireguard-split >split; chmod +x split
cat >bin/uci <<'EOF'
#!/bin/sh
D=/tmp/rwu/db
[ "$1" = -q ] && shift
case "$1" in
 get) v=$(grep -F "$2=" $D | grep "^[^=]*=" | awk -v k="$2" 'index($0,k"=")==1{print substr($0,length(k)+2);exit}'); [ -n "$v" ] && echo "$v";;
 set) k=${2%%=*}; awk -v k="$k" 'index($0,k"=")!=1' $D >$D.n; echo "$2" >>$D.n; mv $D.n $D;;
 delete) awk -v k="$2" 'index($0,k"=")!=1' $D >$D.n; mv $D.n $D;;
 show) grep "^$2\." $D;;
 commit|revert) ;;
 *) exit 1;;
esac
EOF
cat >bin/ubus <<'EOF'
#!/bin/sh
case "$2" in
 network.interface.wan) echo '{"up":true,"uptime":500,"l3_device":"wan","route":[{"target":"0.0.0.0","nexthop":"203.0.113.1"}]}';;
 network.interface.ovpn) echo '{"up":true,"uptime":500,"l3_device":"tun0","route":[]}';;
 network.interface.wgtest) echo '{"up":true,"uptime":500,"l3_device":"wgtest","route":[]}';;
 *) exit 1;;
esac
EOF
cat >bin/awg <<'EOF'
#!/bin/sh
case "$2" in interfaces) cat /tmp/rwu/awgs;; *) case "$3" in latest-handshakes) echo "KEY $(($(date +%s)-$(cat /tmp/rwu/age)))";; persistent-keepalive) echo "KEY 25";; esac;; esac
EOF
printf '#!/bin/sh\nexit 1\n' >bin/wg; cp bin/wg bin/wget; cp bin/wg bin/ifup
printf '#!/bin/sh\nexit 0\n' >bin/logger; cp bin/logger bin/ifdown; printf '#!/bin/sh\ncase "$1" in start|restart) /tmp/rwu/split apply;; stop) /tmp/rwu/split cleanup;; esac\nexit 0\n' >bin/init-raywrt-wireguard-split; chmod +x bin/*
export PATH=$T/bin:$PATH
for n in rwuR rwuA rwuB; do ip netns add $n || exit 1; done
R="ip netns exec rwuR"; WG=/usr/bin/wg; $R ip link set lo up; port=42000
pair() {
  $WG genkey >k1; $WG genkey >k2; p1=$($WG pubkey <k1); p2=$($WG pubkey <k2)
  $R ip link add $1 type wireguard; $R ip link add $2 type wireguard
  $R $WG set $1 private-key k1 listen-port $port peer $p2 allowed-ips 0.0.0.0/0 endpoint 127.0.0.1:$((port+1))
  $R $WG set $2 private-key k2 listen-port $((port+1)) peer $p1 allowed-ips 0.0.0.0/0 endpoint 127.0.0.1:$port
  $R ip link set $2 netns $3; port=$((port+2))
}
pair br-lan a0 rwuA; pair wan b0 rwuB
for d in wgtest awg0 tun0; do $R ip link add $d type wireguard; done
$R sh -c 'ip addr add 192.168.78.1/24 dev br-lan; ip addr add 203.0.113.2/24 dev wan; for d in br-lan wan wgtest awg0 tun0; do ip link set $d up; done; ip addr add 10.9.0.2/24 dev wgtest; ip addr add 10.8.0.2/24 dev tun0; ip addr add 10.2.0.2/32 dev awg0; ip route add default via 203.0.113.1 dev wan metric 100; echo 1 >/proc/sys/net/ipv4/ip_forward'
ip netns exec rwuA sh -c 'ip addr add 192.168.78.5/24 dev a0; ip link set lo up; ip link set a0 up; ip route add default dev a0'
ip netns exec rwuB sh -c 'ip link set lo up; ip addr add 203.0.113.1/24 dev b0; ip addr add 2.144.0.9/32 dev lo; ip addr add 2.144.0.10/32 dev lo; ip addr add 1.1.1.1/32 dev lo; ip addr add 8.8.8.8/32 dev lo; ip link set b0 up; ip route add 192.168.78.0/24 dev b0'
cp /etc/raywrt/iran-routed-ipv4.txt data/; date +%s >data/iran-routed-ipv4.updated
base='raywrt.wireguard_split.enabled=1
raywrt.wireguard_split.wan_interface=wan
network.wan=interface
network.wan.proto=dhcp'
db() { printf '%s\n' "$base" "$@" >db; }
job() { d=run/raywrt-wg-split; echo "$1" >$d/action; : >$d/request; echo 1-1 >$d/job_id; echo starting >$d/state; $S worker 1-1; }
S="$R ./split"; route() { $S check $1 | cut -d, -f2,3; }; st() { $S status | sed -n "s/^$1=//p"; }
echo 10 >age; : >awgs

# AmneziaWG as an OpenWrt interface
db network.wgtest=interface network.wgtest.proto=amneziawg network.p1=amneziawg_wgtest network.p1.allowed_ips=0.0.0.0/0 network.p1.public_key=KEY raywrt.wireguard_split.interface=wgtest
$R ip route add default dev wgtest
$S apply; ok awgif "$(st state)/$(st kind)/$(route 2.144.0.9)/$(route 1.1.1.1)" "active/amneziawg/wan,iran/wgtest,default"
echo 900 >age; ok awgstale "$(st state)" needs-attention; echo 10 >age
$S cleanup; $R ip route del default dev wgtest

# AWG Auto: awg0 is unknown to OpenWrt and uses two half routes
echo awg0 >awgs; db; ok awgfound "$($S tunnels | grep awg0)" "tunnel=awg0,awg-device,ready"
$S configure awg0 wan >/dev/null; ok awgcfg "$?/$(sed -n 's/.*split.kind=//p' db)" 0/awg-device
$S apply; ok awgidle "$(st state)/$($R nft list tables | grep -c wg_split)" needs-attention/0
job enable >o 2>&1; ok awgnotdefault "$?/$(cat run/raywrt-wg-split/state)" 1/failed
$R sh -c 'ip route add 0.0.0.0/1 dev awg0; ip route add 128.0.0.0/1 dev awg0'
job enable >o 2>&1; ok awgon "$?/$(st state)/$(route 2.144.0.9)/$(route 1.1.1.1)" "0/active/wan,iran/awg0,default"
echo firewall.awg_ks.target=REJECT >>db; ok awgks "$(st warnings)" awg-killswitch
: >awgs; $R ip link set awg0 down; ok awggone "$(st kind)/$(st state)" awg-device/needs-attention
$S apply; ok awgremoved "$($R nft list tables | grep -c wg_split)" 0; $S cleanup

# OpenVPN, raw device and as an interface
mkdir sys/tun0; echo 1 >sys/tun0/tun_flags; echo 1 >sys/tun0/carrier
db; ok ovfound "$($S tunnels | grep tun0)" "tunnel=tun0,openvpn,ready"
$R sh -c 'ip route add 0.0.0.0/1 dev tun0; ip route add 128.0.0.0/1 dev tun0'
$S configure tun0 wan >/dev/null; job enable >o 2>&1; ok ovon "$?/$(st state)/$(st handshake_age)/$(route 2.144.0.9)/$(route 1.1.1.1)" "0/active/none/wan,iran/tun0,default"
echo 0 >sys/tun0/carrier; ok ovdown "$(st state)" needs-attention; echo 1 >sys/tun0/carrier
db network.ovpn=interface network.ovpn.proto=none; ok ovif "$($S tunnels | tr '\n' ' ')" "tunnel=ovpn,openvpn,ready tunnel=passwall2,passwall2,off "
$S configure ovpn wan >/dev/null; $S apply; ok ovifon "$(st state)/$(route 2.144.0.9)" active/wan,iran
$S configure wan ovpn 2>/dev/null; ok badwan $? 2
$S cleanup; $R ip link set tun0 down; rm -r sys/tun0

# Passwall 2: same tables, chains and rule order as its nftables.sh
echo proxy >wwwP/i; echo wan >wwwW/i; chmod 755 . wwwP wwwW; chmod 644 wwwP/i wwwW/i
$R uhttpd -f -p 0.0.0.0:1041 -h $T/wwwP & pids="$pids $!"
ip netns exec rwuB uhttpd -f -p 0.0.0.0:80 -h $T/wwwW & pids="$pids $!"
get() { ip netns exec rwuA curl -s -m 5 http://$1/i; }; rget() { $R curl -s -m 5 http://$1/i; }
psw_start() { $R sh -c "nft list table inet passwall2 >/dev/null 2>&1 || nft -f -" <<'EOF'
table inet passwall2 {
 chain dstnat { type nat hook prerouting priority dstnat - 1; policy accept; }
 chain mangle_prerouting { type filter hook prerouting priority mangle - 1; policy accept; }
 chain mangle_output { type route hook output priority mangle - 1; policy accept; }
 chain nat_output { type nat hook output priority -1; policy accept; }
}
EOF
$R nft -f - <<'EOF'
add set inet passwall2 psw2_direct { type ipv4_addr; flags interval, timeout; auto-merge; }
add element inet passwall2 psw2_direct { 10.0.0.0/8, 192.168.0.0/16, 127.0.0.0/8 }
add chain inet passwall2 PSW2_DNS
insert rule inet passwall2 dstnat ip saddr @psw2_direct jump PSW2_DNS
add chain inet passwall2 PSW2_MANGLE
add chain inet passwall2 PSW2_NAT
add chain inet passwall2 PSW2_OUTPUT_NAT
add rule inet passwall2 mangle_prerouting ip daddr != @psw2_direct ip protocol udp counter jump PSW2_MANGLE
add rule inet passwall2 dstnat ip daddr != @psw2_direct ip protocol tcp counter jump PSW2_NAT
add rule inet passwall2 nat_output ip daddr != @psw2_direct ip protocol tcp counter jump PSW2_OUTPUT_NAT
add rule inet passwall2 PSW2_NAT ip protocol tcp counter redirect to :1041
add rule inet passwall2 PSW2_OUTPUT_NAT ip protocol tcp counter redirect to :1041
EOF
}
psw_stop() { for c in dstnat nat_output mangle_prerouting mangle_output; do for h in $($R nft -a list chain inet passwall2 $c | grep PSW2_ | awk -F '# handle ' '{print $2}'); do $R nft delete rule inet passwall2 $c handle $h; done; done; for h in $($R nft -a list chains | grep 'chain PSW2_' | awk -F '# handle ' '{print $2}'); do $R nft delete chain inet passwall2 handle $h; done; $R nft delete set inet passwall2 psw2_direct; }
udp() { $R nft list chain inet passwall2 mangle_prerouting | sed -n 's/.*counter packets \([0-9]*\) .*jump PSW2_MANGLE/\1/p'; }
db; $S configure passwall2 wan >/dev/null; job enable >o 2>&1; ok pwoff "$?/$(grep -c 'not running' o)" 1/1
psw_start; sleep 1; ok pwbefore "$(get 2.144.0.9)/$(get 1.1.1.1)/$(rget 2.144.0.9)" proxy/proxy/proxy
before=$($R nft list table inet passwall2 | sed 's/packets [0-9]* bytes [0-9]*//')
job enable >o 2>&1; ok pwon "$?/$(st state)/$(st kind)" 0/active/passwall2
ok pwroute "$(get 2.144.0.9)/$(get 1.1.1.1)/$(rget 2.144.0.9)/$(rget 1.1.1.1)" wan/proxy/wan/proxy
u0=$(udp); ip netns exec rwuA timeout 1 nslookup x.test 2.144.0.9 >/dev/null 2>&1; u1=$(udp); ip netns exec rwuA timeout 1 nslookup x.test 8.8.8.8 >/dev/null 2>&1; u2=$(udp)
ok pwudp "$((u1-u0))/$([ $((u2-u1)) -gt 0 ] && echo proxied)" 0/proxied
$S custom_set vpn 2.144.0.9 >/dev/null; $S custom_set direct 8.8.8.8 >/dev/null; ok pwcustom "$(get 2.144.0.9)/$(get 2.144.0.10)/$(get 8.8.8.8)" proxy/wan/wan
$S custom_set vpn '' >/dev/null; $S custom_set direct '' >/dev/null
$S apply; $S apply; ok pwonce "$($R nft list table inet passwall2 | grep -c 'comment "raywrt-iran"')" 4
psw_stop; ok pwstopped "$(st state)" needs-attention; psw_start; ok pwrestart "$(get 2.144.0.9)/$(get 1.1.1.1)" wan/proxy
$R nft delete table inet passwall2; psw_start; ok pwlost "$(st state)" needs-attention; $S apply; ok pwback "$(st state)/$(get 2.144.0.9)" active/wan
$S cleanup; ok pwclean "$([ "$($R nft list table inet passwall2 | sed 's/packets [0-9]* bytes [0-9]*//')" = "$before" ] && echo same)/$(get 2.144.0.9)" same/proxy
db raywrt.wireguard_split.interface=wgtest network.wgtest=interface network.wgtest.proto=wireguard; ok pwwarn "$(st warnings)" passwall-running
ok badname "$($S configure 'x;y' wan 2>&1)" "Choose an existing VPN tunnel."
echo "PASS $pass FAIL $fail"
