#!/bin/sh
# Stopping a VPN switch that is still connecting. Private uci directory and stub
# commands only; the job runner and the switcher themselves are the real ones.
T=/tmp/rws; cd $T || exit 1; umask 077; pass=0; fail=0
ok() { if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL $1: got [$2] want [$3]"; fi; }
mkdir -p bin cfg delta lib run init data
fix() { sed -e "s#/tmp/#$T/run/#g" -e "s#/var/lock/#$T/run/#g" -e "s#/etc/raywrt/vpn#$T/lib#" -e "s#DATA_DIR=/etc/raywrt#DATA_DIR=$T/data#" -e "s#/usr/bin/awg-auto-ctl#$T/bin/awgctl#" -e "s#/etc/awg-auto#$T/run/etc-awg#g" -e "s#/etc/init.d/#$T/init/#g" -e "s#/usr/share/passwall2#$T/none#g" -e "s#/etc/raywrt/openvpn.conf#$T/run/ovpn.conf#" "$1"; }
fix src/raywrt-vpn | sed "s#/usr/libexec/raywrt-wireguard-split#$T/bin/split#" >vpn
fix src/raywrt-wireguard-split | sed -e "s#/usr/libexec/raywrt-vpn#$T/vpn#" -e "s#/usr/libexec/raywrt-wireguard-split#$T/jobs#" >jobs
chmod +x vpn jobs
grep -nE '(^|[ "=])/(etc|usr|tmp|lib|var)/' vpn jobs | grep -v "$T" | grep -v ':1:' | grep -v netifd
printf '#!/bin/sh\nexec /sbin/uci -c %s/cfg -t %s/delta "$@"\n' $T $T >bin/uci
printf '#!/bin/sh\nexit 0\n' >bin/ifdown; for f in bin/ifup bin/logger init/firewall init/passwall2; do cp bin/ifdown $f; done
printf '#!/bin/sh\nexit 1\n' >bin/ip; cp bin/ip init/awg-auto; cp bin/ip bin/nft; printf '#!/bin/sh\nsleep 4; exit 1\n' >bin/wget
cat >bin/ubus <<'EOF'
#!/bin/sh
[ "$2 $3" = 'service add' ] || exit 0
c=$(printf %s "$4" | jsonfilter -e '@.instances.runner.command[2]'); echo "$c" >>/tmp/rws/started
setsid sh -c "$c" </dev/null >/dev/null 2>&1 &
EOF
cat >bin/split <<'EOF'
#!/bin/sh
case "$1" in ensure) [ "$2" = wgtest ] && { uci set network.wgtest.disabled=0; uci commit network; };; tunnels) echo tunnel=wgtest,wireguard,ready;; esac
EOF
cat >bin/awgctl <<'EOF'
#!/bin/sh
cd /tmp/rws/run; case "$1" in start) touch awg-auto.pid; echo STATE=testing >awg-auto.state; : >awg-auto.log;; stop) rm -f awg-auto.*;; esac
EOF
chmod +x bin/* init/*; export PATH=$T/bin:$PATH
printf "config interface 'wan'\n\toption proto 'dhcp'\nconfig interface 'wgtest'\n\toption proto 'wireguard'\n\toption disabled '0'\n" >cfg/network
printf "config wireguard_split 'wireguard_split'\n\toption interface 'wgtest'\nconfig vpn 'vpn'\n\toption active 'if:wgtest'\n" >cfg/raywrt; : >cfg/firewall; : >cfg/passwall2
for n in A B; do printf 'wireguard\n%s\nauto\n' $n >lib/$n.meta; echo '# wireguard' >lib/$n.conf; done
get() { ./vpn list | sed -n "s/^$1=//p"; }
st() { ./jobs progress | sed -n 's/^state=//p'; }
finish() { t=0; while case "$(st)" in starting|running) true;; *) false;; esac && [ $t -lt $1 ]; do sleep 1; t=$((t+1)); done; st; }

ok start "$(get active)/$(get switching)/$(st)" if:wgtest//idle
./jobs vpn_select cfg:A >o; ok asked "$(head -n 1 o)" started; sleep 3
ok trying "$(st)/$(get switching)/$(get active)/$(ls run | grep -c awg-auto.pid)" running/cfg:A/if:wgtest/1
ok nodelete "$(./vpn delete cfg:A 2>&1)/$(ls lib | grep -c '^A')" "This VPN is still connecting. Stop it first./2"
s=$(date +%s); ./jobs vpn_select off >o; ok offasked "$(head -n 1 o)/$([ $(($(date +%s)-s)) -le 2 ] && echo fast)" started/fast
ok stopped "$(finish 15)/$(get active)/$(get switching)/$(ls run | grep -c 'awg-auto\.')/$(uci get network.wgtest.disabled)" success/off//0/1
echo "OFF after $(($(date +%s)-s))s"; ok told "$(./jobs progress | tail -n 1)" 'VPN is off. All traffic goes out directly.'
ok oneworker "$(wc -l <started)" 1; ok nowdelete "$(./vpn delete cfg:A)" "Deleted 'A'."; printf 'wireguard\nA\nauto\n' >lib/A.meta; echo '# wireguard' >lib/A.conf

./jobs vpn_select if:wgtest >/dev/null; ok on "$(finish 10)/$(get active)" success/if:wgtest
./jobs vpn_select cfg:A >/dev/null; sleep 2; ./jobs vpn_select if:wgtest >/dev/null
ok backtofirst "$(finish 15)/$(get active)/$(uci get network.wgtest.disabled)" success/if:wgtest/0
./jobs vpn_select cfg:A >/dev/null; ./jobs vpn_select cfg:B >/dev/null; ./jobs vpn_select cfg:A >/dev/null; ./jobs vpn_select off >/dev/null
ok burst "$(finish 20)/$(get active)/$(ls run | grep -c 'awg-auto\.')/$(ps w | grep -c '[/]tmp/rws/jobs')" success/off/0/0

flock run/raywrt-wg-split/flock sleep 6 & sleep 1; s=$(date +%s); ./jobs vpn_select if:wgtest >/dev/null; ok nowait "$([ $(($(date +%s)-s)) -le 1 ] && echo fast)/$(st)" fast/starting
ok afterwatcher "$(finish 15)/$(get active)" success/if:wgtest
./jobs refresh >/dev/null; sleep 1; ./jobs vpn_select off >/dev/null; ok overrefresh "$(finish 15)/$(get active)" success/off
./jobs vpn_select cfg:A >/dev/null; sleep 1; ok refused "$(./jobs refresh 2>&1)" 'A routing task is already running.'
ok stillA "$(get switching)" cfg:A; ./jobs vpn_select off >/dev/null; ok end "$(finish 15)/$(get active)" success/off
./jobs vpn_select if:wgtest >/dev/null; finish 10 >/dev/null; uci delete network.wgtest; uci commit network; ok gone "$(get active)" off
echo "pass=$pass fail=$fail"
