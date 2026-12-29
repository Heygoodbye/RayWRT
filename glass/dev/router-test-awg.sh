#!/bin/sh
# The installed AWG Auto engine and real AmneziaWG links, inside throwaway namespaces.
T=/tmp/rwa; cd $T || exit 1; umask 077; e=
finish() { [ -z "$e" ] || { kill "$e" 2>/dev/null; sleep 1; kill -9 "$e" 2>/dev/null; }; for n in rwaR rwaB; do ip netns del $n 2>/dev/null; done; }
trap finish EXIT
mkdir -p bin r; sed -e "s#/tmp/awg#$T/r/awg#g" -e "s#/etc/awg-auto#$T/r/etc-awg#g" -e "s#/etc/init.d/#$T/bin/init-#g" /usr/bin/awg-auto >engine; chmod +x engine
printf '#!/bin/sh\nexit 0\n' >bin/uci; cp bin/uci bin/init-firewall; cp bin/uci bin/init-dnsmasq; chmod +x bin/*; export PATH=$T/bin:$PATH
for n in rwaR rwaB; do ip netns add $n || exit 1; done; R="ip netns exec rwaR"; B="ip netns exec rwaB"
key() { wg genkey >$1; wg pubkey <$1 >$1.pub; }; for k in w1 w2 c s; do key $k; done
$R ip link set lo up; $R ip link add wan type wireguard; $R ip link add b0 type wireguard
$R wg set wan private-key w1 listen-port 43000 peer $(cat w2.pub) allowed-ips 0.0.0.0/0 endpoint 127.0.0.1:43001
$R wg set b0 private-key w2 listen-port 43001 peer $(cat w1.pub) allowed-ips 0.0.0.0/0 endpoint 127.0.0.1:43000
$R ip link set b0 netns rwaB; $R sh -c 'ip addr add 203.0.113.2/24 dev wan; ip link set wan up; ip route add default via 203.0.113.1 dev wan metric 100'
$B sh -c 'ip link set lo up; ip addr add 203.0.113.1/24 dev b0; ip addr add 1.0.0.1/32 dev lo; ip link set b0 up'
# 1. plain WireGuard server (what Proton runs), client through AWG Auto
$B ip link add srv type wireguard; $B wg set srv private-key s listen-port 51820 peer $(cat c.pub) allowed-ips 10.2.0.2/32; $B ip addr add 10.2.0.1/24 dev srv; $B ip link set srv up
printf '{"profiles":[{"name":"T","ip":"","conf":"[Interface]\\nPrivateKey = %s\\nAddress = 10.2.0.2/32\\n[Peer]\\nPublicKey = %s\\nEndpoint = 203.0.113.1:51820\\nAllowedIPs = 0.0.0.0/0"}]}' "$(cat c)" "$(cat s.pub)" >r/etc-awg-profiles.json
echo '{"mode":"full","killswitch":"0","auto_dns":"0"}' >r/etc-awg-config.json
$R $T/engine >eng.log 2>&1 & e=$!; n=0; while [ $n -lt 25 ] && ! grep -q STATE=connected r/awg-auto.state 2>/dev/null; do sleep 1; n=$((n+1)); done
echo "engine: $(sed -n 's/^STATE=//p;s/^PORT=//p;s/^PRESET=/preset /p' r/awg-auto.state | tr '\n' ' ') after ${n}s"
echo "route: $($R ip route get 1.1.1.1 | head -n1)"; echo "server saw handshake: $([ "$($B wg show srv latest-handshakes | awk '{print $2}')" -gt 0 ] && echo yes)"
echo "awg0: $($R awg show awg0 | grep -E 'jc|jmin|jmax' | tr '\n' ' ')"; cut -c1-160 eng.log | tail -5
kill "$e"; sleep 1; e=; $B ip link del srv; $R ip link del awg0 2>/dev/null
# 2. real AmneziaWG server with its own S/H values, options named as raywrt-vpn stores them
P='S1 = 20\nS2 = 30\nH1 = 111111\nH2 = 222222\nH3 = 333333\nH4 = 444444\n'
printf "[Interface]\nPrivateKey = $(cat s)\nListenPort = 51820\n$P[Peer]\nPublicKey = $(cat c.pub)\nAllowedIPs = 10.2.0.2/32\n" >sc
printf "[Interface]\nPrivateKey = $(cat c)\nJc = 4\nJmin = 40\nJmax = 70\n$P[Peer]\nPublicKey = $(cat s.pub)\nAllowedIPs = 10.2.0.0/24\nEndpoint = 203.0.113.1:51820\n" >cc
$B ip link add srv type amneziawg; $B awg setconf srv sc; $B ip addr add 10.2.0.1/24 dev srv; $B ip link set srv up
$R ip link add cl type amneziawg; $R awg setconf cl cc; $R ip addr add 10.2.0.2/24 dev cl; $R ip link set cl up
echo "native: $($R ping -c3 -W3 -q 10.2.0.1 | grep received)"
