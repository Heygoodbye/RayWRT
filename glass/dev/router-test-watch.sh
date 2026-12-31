#!/bin/sh
# Usage: router-test-watch.sh outage|quiet
# Runs the reconnect watcher against a real WireGuard link between two throwaway
# namespaces. uci, ubus, ifup and ifdown are stubs; the router's VPN is not touched.
T=/tmp/rww; cd $T || exit 1; umask 077; pass=0; fail=0; wpid=
ok() { if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL $1: got [$2] want [$3]"; fi; }
finish() { [ -z "$wpid" ] || kill "$wpid" 2>/dev/null; for n in rwwR rwwB; do ip netns del $n 2>/dev/null; done; }
trap finish EXIT
mkdir -p bin run lib
sed -e "s#/tmp/#$T/run/#g" -e "s#/etc/raywrt/vpn#$T/lib#" -e "s#/usr/libexec/raywrt-wireguard-split#$T/bin/split#" -e "s#/etc/init.d/#$T/bin/init-#g" -e "s#/usr/share/passwall2#$T/lib#" -e 's/limit=300/limit=32/; s/pause=15/pause=5/; s/pause=30/pause=5/' src/raywrt-vpn >vpn; chmod +x vpn
echo if:wgtest >active; echo true >wanup; echo true >autostart; : >log
cat >bin/uci <<'EOS'
#!/bin/sh
[ "$1" = -q ] && shift
case "$1 $2" in "get raywrt.vpn.active") cat /tmp/rww/active;; "get network.wgtest") echo interface;; "get network.wgtest.proto") echo wireguard;; "get raywrt.vpn.reconnect") cat /tmp/rww/on 2>/dev/null;; "show network") printf 'network.wgtest=interface\nnetwork.p1=wireguard_wgtest\n';;
"get network.p1.public_key") cat /tmp/rww/pB;; "get network.p1.endpoint_host") echo 127.0.0.1;; "get network.p1.endpoint_port") echo 42001;; *) exit 1;; esac
EOS
cat >bin/ubus <<'EOS'
#!/bin/sh
case "$3$2" in *.wan*) echo "{\"up\":$(cat /tmp/rww/wanup),\"l3_device\":\"wan\",\"route\":[]}";; *) echo "{\"up\":true,\"autostart\":$(cat /tmp/rww/autostart)}";; esac
EOS
cat >bin/split <<'EOS'
#!/bin/sh
echo "split $1" >>/tmp/rww/log
case "$1" in fallback) ip route replace default dev wan; echo "$2" >/tmp/rww/run/raywrt-wg-boot-fallback;; resume) ip route replace default dev wgtest; rm -f /tmp/rww/run/raywrt-wg-boot-fallback;; esac
EOS
printf '#!/bin/sh\necho ifdown >>/tmp/rww/log\nip link del $1\n' >bin/ifdown
printf '#!/bin/sh\necho ifup >>/tmp/rww/log\n[ ! -e /tmp/rww/heal ] || . /tmp/rww/cure\n. /tmp/rww/linkup\n' >bin/ifup
printf '#!/bin/sh\nshift 2; echo "log $*" >>/tmp/rww/log\n' >bin/logger
chmod +x bin/*; export PATH=$T/bin:$PATH
for n in rwwR rwwB; do ip netns add $n || exit 1; done
R='ip netns exec rwwR'; B='ip netns exec rwwB'
wg genkey >kA; wg genkey >kB; wg pubkey <kA >pA; wg pubkey <kB >pB; wg genkey >kW
$R ip link set lo up
$R ip link add wan type wireguard; $R ip addr add 192.0.2.2/24 dev wan; $R ip link set wan up
$R ip link add far type wireguard; $R wg set far private-key kB listen-port 42001; $R ip link set far netns rwwB
$B ip addr add 1.1.1.1/32 dev far; $B ip addr add 8.8.8.8/32 dev far; $B ip link set far up; $B ip route add 10.9.0.0/24 dev far
cat >cure <<'EOS'
ip netns exec rwwB wg set far peer "$(cat /tmp/rww/pA)" allowed-ips 10.9.0.0/24
EOS
echo 'ip link add wgtest type wireguard; wg set wgtest private-key /tmp/rww/kA peer "$(cat /tmp/rww/pB)" allowed-ips 0.0.0.0/0 endpoint 127.0.0.1:42001 persistent-keepalive 25; ip addr add 10.9.0.2/24 dev wgtest; ip link set wgtest up; ip route replace default dev wgtest' >linkup
cut_link() { $B wg set far peer "$(cat pA)" remove; }
state() { cat run/raywrt-vpn-watch.state 2>/dev/null; }
until_state() { t=0; while [ "$(state)" != "$1" ] && [ "$t" -lt "$2" ]; do sleep 1; t=$((t+1)); done; state; }
n() { grep -c "^$1" log; }
sh cure; $R sh linkup
$R ./vpn watch 2>err & wpid=$!
ok start "$(until_state ok 8)" ok
sleep 5; ok quiet "$(n ifup)" 0

if [ "$1" = outage ]; then
touch heal; cut_link; s=$(date +%s)
ok notice "$(until_state reconnecting 25)" reconnecting; echo "noticed after $(($(date +%s)-s))s"
ok back "$(until_state ok 12)/$(n ifup)/$(n 'split fallback')" ok/1/0; echo "back after $(($(date +%s)-s))s"
ok logged "$(grep -c 'connected again' log)" 1

rm heal; cut_link; : >log
ok direct "$(until_state direct 45)" direct
ok kept "$(cat active)/$($R ip route show default | awk '{print $3}')" if:wgtest/wan
echo "tries before direct: $(n ifup)"; ok retries "$([ "$(n ifup)" -ge 2 ] && echo yes)" yes
k=$(n ifup); p=$($R wg show wgtest listen-port); sleep 12
ok soft "$(n ifup)/$([ "$($R wg show wgtest listen-port)" != "$p" ] && echo newport)/$($R ip route show default | awk '{print $3}')" "$k/newport/wan"
sh cure; ok return "$(until_state ok 20)/$($R ip route show default | awk '{print $3}')" ok/wgtest
else
: >log; echo false >wanup; ok nowan "$(until_state no-internet 10)" no-internet; cut_link; sleep 14; ok waits "$(n ifup)" 0
echo true >wanup; echo off >active; ok off "$(until_state off 12)" off; ok offquiet "$(n ifup)" 0
echo if:wgtest >active; echo false >autostart; sleep 12; ok manual "$(state)/$(n ifup)" off/0
mkdir -p run/raywrt-wg-split; flock run/raywrt-wg-split/flock sleep 20 & l=$!; echo true >autostart; sleep 18; ok busy "$(n ifup)" 0; wait $l
t=0; while [ "$(n ifup)" = 0 ] && [ $t -lt 25 ]; do sleep 1; t=$((t+1)); done; echo "resumed after ${t}s"; ok afterbusy "$([ "$(n ifup)" -ge 1 ] && echo yes)" yes
fi
kill $wpid; wait $wpid 2>/dev/null; wpid=
ok clean "$(cat err)" ''
echo "pass=$pass fail=$fail"
