#!/bin/sh
# Runs copies of the scripts in throwaway namespaces with stubbed uci/ubus/wg.
# It only signals processes it started itself, by exact pid.
T=/tmp/rwt; cd $T || exit 1; umask 077
pass=0; fail=0; dpid=
ok() { if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL $1: got [$2] want [$3]"; fi; }
stopd() { case "$dpid" in ''|*[!0-9]*) return;; esac; kill ${1:--TERM} "$dpid" 2>/dev/null; wait "$dpid" 2>/dev/null; dpid=; }
finish() { stopd; for n in rwtR rwtA rwtB; do ip netns del $n 2>/dev/null; done; }
trap finish EXIT
mkdir -p bin data run
for f in raywrt-wireguard-split raywrt-device-usage; do
  sed -e "s#/tmp/#$T/run/#g" -e "s#/etc/raywrt-#$T/data/raywrt-#g" -e "s#DATA_DIR=/etc/raywrt#DATA_DIR=$T/data#" -e "s#/var/lock/#$T/run/#g" -e "s#/usr/libexec/raywrt-wg-endpoint-refresh#/nonexistent#g" -e "s#/etc/init.d/#/nonexistent/#g" src/$f >$f; chmod +x $f
done
echo 1 >en; echo 10 >age
cat >bin/uci <<EOF
#!/bin/sh
[ "\$1" = -q ] && shift
case "\$1 \$2" in
 "get raywrt.wireguard_split.enabled") cat $T/en;;
 "get raywrt.wireguard_split.interface") echo wgtest;;
 "get raywrt.wireguard_split.wan_interface") echo wan;;
 "get network.wgtest.proto") echo wireguard;;
 "get network.p1.allowed_ips") if [ -f $T/nopeer ]; then echo 10.0.0.0/8; else echo 0.0.0.0/0; fi;;
 "get network.p1.public_key") echo KEY;;
 "show network") echo network.p1=wireguard_wgtest;;
 *) exit 1;;
esac
EOF
cat >bin/ubus <<'EOF'
#!/bin/sh
echo '{"up":true,"uptime":500,"l3_device":"wan","route":[{"target":"0.0.0.0","nexthop":"203.0.113.1"}]}'
EOF
cat >bin/wg <<EOF
#!/bin/sh
case "\$3" in latest-handshakes) echo "KEY \$((\$(date +%s)-\$(cat $T/age)))";; persistent-keepalive) echo "KEY 25";; esac
EOF
printf '#!/bin/sh\nexit 1\n' >bin/wget; printf '#!/bin/sh\nexit 0\n' >bin/logger; chmod +x bin/*
export PATH=$T/bin:$PATH
for n in rwtR rwtA rwtB; do ip netns add $n || exit 1; done
R="ip netns exec rwtR"
# No veth here, so link the namespaces with WireGuard pairs. Both ends are born
# in rwtR and talk over its loopback; nothing is created in the main namespace.
WG=/usr/bin/wg
$R ip link set lo up
port=41000
pair() {
  $WG genkey >k1; $WG genkey >k2; p1=$($WG pubkey <k1); p2=$($WG pubkey <k2)
  $R ip link add $1 type wireguard; $R ip link add $2 type wireguard
  $R $WG set $1 private-key k1 listen-port $port peer $p2 allowed-ips 0.0.0.0/0 endpoint 127.0.0.1:$((port+1))
  $R $WG set $2 private-key k2 listen-port $((port+1)) peer $p1 allowed-ips 0.0.0.0/0 endpoint 127.0.0.1:$port
  $R ip link set $2 netns $3; port=$((port+2))
}
pair br-lan a0 rwtA; pair wan b0 rwtB; pair wgtest m1 rwtB
$R sh -c 'ip addr add 192.168.77.1/24 dev br-lan; ip addr add 203.0.113.2/24 dev wan; ip addr add 10.99.0.2/16 dev wgtest; for d in br-lan wan wgtest; do ip link set $d up; done; ip route add default dev wgtest; echo 1 >/proc/sys/net/ipv4/ip_forward'
ip netns exec rwtA sh -c 'ip addr add 192.168.77.5/24 dev a0; ip link set a0 up; ip route add default dev a0'
ip netns exec rwtB sh -c 'ip link set lo up; ip addr add 203.0.113.1/24 dev b0; ip addr add 2.144.0.9/32 dev lo; ip link set b0 up; ip route add 192.168.77.0/24 dev b0'
S="$R ./raywrt-wireguard-split"
start() { ip netns exec rwtR ./raywrt-wireguard-split daemon >d.log 2>&1 & dpid=$!; sleep 2; }
cp /etc/raywrt/iran-routed-ipv4.txt data/; date +%s >data/iran-routed-ipv4.updated
route() { $S check $1 | cut -d, -f2,3; }

$S apply; ok apply $? 0
ok iran "$(route 2.144.0.9)" wan,iran
ok foreign "$(route 1.1.1.1)" wgtest,default
ok active "$($S status | sed -n 's/^state=//p')" active
$S custom_set direct 8.8.8.8,9.9.9.0/24 >out; ok cset $? 0
ok direct "$(route 8.8.8.8)" wan,custom-direct; ok directnet "$(route 9.9.9.200)" wan,custom-direct
$S custom_set vpn 2.144.0.9,192.168.1.0/24 >out; ok skipmsg "$(grep -c skipped out)" 1
ok vpnover "$(route 2.144.0.9)" wgtest,custom-vpn; ok iranrest "$(route 2.144.0.10)" wan,iran
$S custom_set direct 'x;reboot' 2>/dev/null; ok inject $? 2
$S custom_set direct 999.1.1.1 2>/dev/null; ok badip $? 2; ok kept "$(route 8.8.8.8)" wan,custom-direct
$S custom_set direct '' >/dev/null; $S custom_set vpn '' >/dev/null; ok cleared "$(route 8.8.8.8)" wgtest,default
$S check '-x' 2>/dev/null; ok checkarg $? 2
ok forward "$(ip netns exec rwtA ping -c3 -W2 -q 2.144.0.9 | grep -c '3 packets received')" 1

printf '1 aa:bb:cc:dd:ee:01 192.168.77.5 phone *\n' >run/dhcp.leases
ip netns exec rwtR ./raywrt-device-usage >usage.log 2>&1 & upid=$!; sleep 3
ip netns exec rwtA ping -c3 -s 972 -q 2.144.0.9 >/dev/null
kill -TERM "$upid"; wait "$upid" 2>/dev/null
ok usage "$(grep "^AA:BB:CC:DD:EE:01," run/raywrt-device-usage-today.csv | cut -d, -f2,3)" 3000,3000
ok usagelog "$(cat usage.log)" ""

start; stopd -KILL; $R nft delete table ip raywrt_wg_split
start; ok relock "$(route 2.144.0.9)" wan,iran; stopd
touch nopeer; start; kill -0 "$dpid" 2>/dev/null; ok nopeer "$?/$(cat d.log)" "0/"; stopd; rm nopeer
echo 900 >age; start; ok fallback "$($R ip route show default | head -1 | grep -c 'dev wan')" 1; stopd
echo 5 >age; start; ok restored "$($R ip route show default | head -1 | grep -c 'dev wgtest')/$(route 2.144.0.9)" "1/wan,iran"; stopd
( exec 9>run/raywrt-wg-split.flock; flock -n 9; sleep 3 ) & lpid=$!; sleep 1; t=$(date +%s); $S apply; ok waits "$?/$([ $(($(date +%s)-t)) -ge 1 ] && echo waited)" 0/waited; wait $lpid
$S cleanup; ok cleanup "$($R ip rule | grep -c 52157)/$($R nft list tables | grep -c wg_split)" 0/0
echo "PASS $pass FAIL $fail"
