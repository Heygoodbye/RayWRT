#!/bin/sh
# A real OpenVPN server and the stored client config, inside throwaway namespaces.
T=/tmp/rwo; cd $T || exit 1; umask 077; p1=; p2=
finish() { for p in $p1 $p2; do kill "$p" 2>/dev/null; done; sleep 1; for p in $p1 $p2; do kill -9 "$p" 2>/dev/null; done; for n in rwoR rwoB; do ip netns del $n 2>/dev/null; done; }
trap finish EXIT
sed -e "s#/tmp/raywrt-vpn-upload.conf#$T/up.conf#" -e "s#/etc/raywrt/vpn#$T/lib#" src/raywrt-vpn >vpn
for n in rwoR rwoB; do ip netns add $n || exit 1; done; R="ip netns exec rwoR"; B="ip netns exec rwoB"
for k in w1 w2; do wg genkey >$k; wg pubkey <$k >$k.pub; done
$R ip link set lo up; $R ip link add wan type wireguard; $R ip link add b0 type wireguard
$R wg set wan private-key w1 listen-port 43000 peer $(cat w2.pub) allowed-ips 0.0.0.0/0 endpoint 127.0.0.1:43001
$R wg set b0 private-key w2 listen-port 43001 peer $(cat w1.pub) allowed-ips 0.0.0.0/0 endpoint 127.0.0.1:43000
$R ip link set b0 netns rwoB; $R sh -c 'ip addr add 203.0.113.2/24 dev wan; ip link set wan up; ip route add default via 203.0.113.1 dev wan metric 100'
$B sh -c 'ip link set lo up; ip addr add 203.0.113.1/24 dev b0; ip addr add 1.1.1.1/32 dev lo; ip link set b0 up'
{ printf 'client\ndev tun\nproto udp\nremote 203.0.113.1 1194\nremote-cert-tls server\nup /bin/false\n<ca>\n'; cat src/ca.crt; printf '</ca>\n<cert>\n'; cat src/c.crt; printf '</cert>\n<key>\n'; cat src/c.key; printf '</key>\n'; } >up.conf
sh vpn add Real plain; c=$(ls lib/*.conf); [ "$1" != nodco ] || echo disable-dco >>"$c"
$B openvpn --dev srv --dev-type tun --proto udp4 --port 1194 --server 10.8.0.0 255.255.255.0 --topology subnet --ca src/ca.crt --cert src/s.crt --key src/s.key --dh none --keepalive 5 20 --push 'route 192.168.1.0 255.255.255.0' --push 'redirect-gateway def1' >s.log 2>&1 & p1=$!
$R openvpn --config "$c" >c.log 2>&1 & p2=$!
n=0; while [ $n -lt 20 ] && ! grep -q 'Initialization Sequence Completed' c.log; do sleep 1; n=$((n+1)); done
echo "connected after ${n}s: $(grep -c 'Initialization Sequence Completed' c.log)"
echo "device: carrier=$($R cat /sys/class/net/rwovpn/carrier) tun_flags=$($R sh -c '[ -e /sys/class/net/rwovpn/tun_flags ] && echo yes || echo no')"
echo "route: $($R ip route get 1.1.1.1 | head -n1)"; echo "pushed LAN route ignored: $($R ip route | grep -c 192.168.1)"
$R ping -c3 -W3 -q 10.8.0.1 | grep received
grep -iE 'dco|warn|error|cipher' c.log | cut -c1-150 | head
kill "$p1"; p1=; n=0; while [ $n -lt 28 ] && $R ip route get 1.1.1.1 | grep -q rwovpn; do sleep 1; n=$((n+1)); done; echo "server gone: tunnel route removed after ${n}s"
