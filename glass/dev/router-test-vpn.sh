#!/bin/sh
# Tests raywrt-vpn against a private uci directory and stub commands only.
T=/tmp/rwv; cd $T || exit 1; umask 077; pass=0; fail=0
ok() { if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL $1: got [$2] want [$3]"; fi; }
mkdir -p bin cfg delta lib psw run init
sed -e "s#/tmp/#$T/run/#g" -e "s#/etc/raywrt/vpn#$T/lib#" -e "s#/usr/libexec/raywrt-wireguard-split#$T/bin/split#" -e "s#/usr/bin/awg-auto-ctl#$T/bin/awgctl#" -e "s#/etc/awg-auto#$T/run/etc-awg#g" -e "s#/etc/init.d/#$T/init/#g" -e "s#/lib/netifd/proto/amneziawg.sh#$T/bin/split#" -e "s#/usr/share/passwall2#$T/psw#" -e "s#/etc/raywrt/openvpn.conf#$T/run/ovpn.conf#" -e "s#/usr/sbin/openvpn#$T/bin/split#" -e 's/-lt 240 /-lt 6 /; s/-lt 40 /-lt 2 /' src/raywrt-vpn >vpn; chmod +x vpn
grep -nE '(^|[ "=])/(etc|usr|tmp|lib)/' vpn | grep -v "$T" | grep -v '^1:'
printf '#!/bin/sh\nexec /sbin/uci -c %s/cfg -t %s/delta "$@"\n' $T $T >bin/uci
printf '#!/bin/sh\necho "$(basename $0) $*" >>%s/log\n' $T >bin/ifdown; cp bin/ifdown bin/ubus; cp bin/ifdown init/passwall2; cp bin/ifdown init/firewall; cp bin/ifdown init/raywrt-openvpn; cp bin/ifdown bin/logger
printf '#!/bin/sh\nsed -n "s/^logger -t openvpn //p" ${0%%/bin/*}/log | tail -n 1; cat ${0%%/bin/*}/olog 2>/dev/null\n' >bin/logread
printf '#!/bin/sh\nexit 1\n' >bin/ip; printf '#!/bin/sh\n[ -e %s/net ]\n' $T >bin/curl; printf '#!/bin/sh\nexit 0\n' >bin/sleep; printf '#!/bin/sh\nexit 1\n' >init/awg-auto
cat >bin/split <<'EOF'
#!/bin/sh
echo "split $*" >>/tmp/rwv/log
case "$1" in ensure) [ -e "/tmp/rwv/up-$2" ] && { [ "$2" = rwvpn ] || uci set "network.$2.disabled=0"; uci commit network; exit 0; }; echo "'$2' has no completed handshake" >&2; exit 1;; healthy) [ -e "/tmp/rwv/up-$2" ];; tunnels) echo tunnel=wgtest,wireguard,ready; echo tunnel=passwall2,passwall2,off;; esac
EOF
cat >bin/awgctl <<'EOF'
#!/bin/sh
echo "awgctl $*" >>/tmp/rwv/log; cd /tmp/rwv/run
case "$1" in start) touch awg-auto.pid; if [ -e ../up-awg ]; then echo STATE=connected >awg-auto.state; else echo STATE=testing >awg-auto.state; echo "[1]   trying 'x' | 203.0.113.9:443 | preset 1" >awg-auto.log; echo 'All profiles failed.' >>awg-auto.log; fi;; stop) rm -f awg-auto.*;; esac
EOF
chmod +x bin/* init/*; export PATH=$T/bin:$PATH
cat >cfg/network <<'EOF'
config interface 'lan'
	option proto 'static'
config interface 'wan'
	option proto 'dhcp'
config interface 'wgtest'
	option proto 'wireguard'
	option disabled '0'
	option private_key 'SECRETMELI'
EOF
printf "config wireguard_split 'wireguard_split'\n\toption interface 'wgtest'\n\toption enabled '1'\n" >cfg/raywrt
printf "config zone\n\toption name 'lan'\n\tlist network 'lan'\nconfig zone\n\toption name 'wan'\n\tlist network 'wan'\n\tlist network 'wgtest'\n" >cfg/firewall
printf "config global\n\toption enabled '0'\n" >cfg/passwall2
K=$(printf 'a%.0s' $(seq 43))=; K2=$(printf 'b%.0s' $(seq 43))=
wgc() { printf '[Interface]\r\n# note\r\nPrivateKey = %s\r\nAddress = 10.2.0.2/32, 2a07::2/128\r\nDNS = 10.2.0.1\r\nPostUp = touch %s/pwned\r\n%b[Peer]\r\nPublicKey = %s\r\nAllowedIPs = %s\r\nEndpoint = %s\r\n' "$K" $T "$1" "$K2" "${2:-0.0.0.0/0, ::/0}" "${3:-203.0.113.9:51820}"; }
up() { cat >run/raywrt-vpn-upload.conf; ./vpn add "$1" "${2:-auto}" 2>&1; }
act() { ./vpn list | sed -n 's/^active=//p'; }
idof() { ./vpn list | sed -n "s/^vpn=\(cfg:[^,]*\),.*,$1$/\1/p"; }

ok first "$(act)/$(./vpn label)" if:wgtest/wgtest
ok add "$(wgc '' | up 'Proton NL')" "Added 'Proton NL'."; ok upgone "$(ls run | grep -c upload)" 0
ok clean "$(grep -ciE 'postup|dns|2a07' lib/*.conf)/$(ls -l lib/*.conf | cut -c1-10)" 0/-rw-------
ok dup "$(wgc '' | up 'Proton NL' | grep -c already)" 1
ok addawg "$(wgc 'Jc = 4\r\nJmin = 40\r\nJmax = 70\r\nS1 = 20\r\nS2 = 30\r\nH1 = 11-19\r\nH2 = 22\r\nH3 = 33\r\nH4 = 44\r\nI1 = <b 0xc3><r 8>\r\n' | up 'Amn')" "Added 'Amn'."
ok kinds "$(./vpn list | sed -n 's/^vpn=cfg:[^,]*,//p' | sort | tr '\n' ' ')" "amneziawg,Amn wireguard-auto,Proton NL "
ok notfull "$(wgc '' 10.0.0.0/8 | up x | grep -c 'all traffic')" 1
ok badend "$(wgc '' '' '$(reboot):1' | up x | grep -c 'server address')" 1
ok badval "$(wgc 'I1 = `id`\r\n' | up x | grep -c 'not valid')" 1
ok junk "$(echo hello | up x | grep -c 'not a WireGuard')" 1; ok empty "$(echo | up x | grep -c incomplete)" 1
ok nameclean "$(wgc '' | up 'a,b;$(x)
c')" "Added 'abxc'."; ./vpn delete "$(idof abxc)" >/dev/null
ok nosecret "$(./vpn list | grep -cE "$K|SECRET")" 0
P=$(idof 'Proton NL'); A=$(idof Amn)
ok unknown "$(./vpn activate 'cfg:../x' >/dev/null; echo $?)$(./vpn activate if:wan >/dev/null; echo $?)" 22

touch up-wgtest up-awg up-rwvpn; : >log
./vpn activate "$P" >o; ok awg "$?/$(act)/$(uci get network.wgtest.disabled)/$(tail -n1 o)" "0/$P/1/Connected with Proton NL."
ok awgcfg "$(jsonfilter -i run/etc-awg-profiles.json -e '@.profiles[*].name')/$(jsonfilter -i run/etc-awg-config.json -e '@.killswitch')/$(jsonfilter -i run/etc-awg-profiles.json -e '@.profiles[0].conf' | grep -c "PrivateKey = $K")" "Proton NL/0/1"
ok awgroute "$(grep -c 'split configure awg0 wan' log)" 1
ok inuse "$(./vpn delete "$P" 2>&1 | grep -c 'in use')" 1
./vpn activate "$A" >o; ok native "$?/$(act)/$(uci get network.rwvpn.awg_h1)/$(uci get network.rwvpn.awg_i1)/$(uci get network.rwvpn_peer.endpoint_port)/$(uci get 'firewall.@zone[1].network')" "0/$A/11-19/<b 0xc3><r 8>/51820/wan wgtest rwvpn"
ok awgstopped "$(ls run | grep -c 'awg-auto\.')" 0
./vpn activate if:wgtest >o; ok back "$?/$(act)/$(uci get network.wgtest.disabled)/$(uci -q get network.rwvpn)" 0/if:wgtest/0/
ok zoneonce "$(./vpn activate "$A" >/dev/null; uci get 'firewall.@zone[1].network')" "wan wgtest rwvpn"
./vpn activate off >o; ok off "$?/$(act)/$(uci get network.wgtest.disabled)/$(uci -q get network.rwvpn)/$(./vpn label)" 0/off/1//
./vpn activate if:wgtest >/dev/null; rm up-awg; ./vpn activate "$P" >o; ok fallback "$?/$(act)/$(uci get network.wgtest.disabled)/$(grep -c 'so wgtest is back on' o)/$(grep -c 'Trying 203.0.113.9:443' o)" 1/if:wgtest/0/1/1
rm up-wgtest; ./vpn activate "$P" >o; ok bothdown "$?/$(act)/$(ls run | grep -c 'awg-auto\.')" 1/off/0
touch up-wgtest; ./vpn activate if:wgtest >/dev/null; touch up-passwall2; ./vpn activate passwall2 >o; ok pwdead "$?/$(act)/$(uci get 'passwall2.@global[0].enabled')" 1/if:wgtest/0
touch net; ./vpn activate passwall2 >o; ok pw "$?/$(act)/$(uci get 'passwall2.@global[0].enabled')" 0/passwall2/1
./vpn activate off >/dev/null; ok pwoff "$(uci get 'passwall2.@global[0].enabled')" 0
printf '{"profiles":[{"name":"Theirs","ip":"","conf":"[Interface]\\nPrivateKey = %s\\nAddress = 10.3.0.2/32\\n[Peer]\\nPublicKey = %s\\nAllowedIPs = 0.0.0.0/0\\nEndpoint = 198.51.100.1:51820"}]}' "$K" "$K" >run/etc-awg-profiles.json
touch up-awg; ./vpn activate "$P" >o; ok imported "$?/$(./vpn list | grep -c ',Theirs$')" 0/1
ok addplain "$(wgc '' | up 'Plain' plain)" "Added 'Plain'."; W=$(idof Plain); ok plainkind "$(./vpn list | grep -c ',wireguard,Plain$')" 1
: >log; ./vpn activate "$W" >o; ok plain "$?/$(act)/$(uci get network.rwvpn.proto)/$(uci get network.rwvpn_peer)/$(uci get network.rwvpn.mtu)/$(uci -q get network.rwvpn.awg_jc)/$(grep -c 'awgctl start' log)" "0/$W/wireguard/wireguard_rwvpn/1420//0"
ok modebusy "$(./vpn mode "$W" auto 2>&1 | grep -c 'in use')" 1
./vpn activate "$A" >o; ok swapproto "$?/$(uci get network.rwvpn.proto)/$(uci get network.rwvpn_peer)" 0/amneziawg/amneziawg_rwvpn
./vpn mode "$W" auto >o; ok modeauto "$?/$(./vpn list | grep -c ',wireguard-auto,Plain$')" 0/1
./vpn activate "$W" >o; ok nowauto "$?/$(grep -c 'awgctl start' log)/$(uci -q get network.rwvpn)" 0/1/
ok modeawg "$(./vpn mode "$A" plain 2>&1 | grep -c 'Only plain')" 1; ok modebad "$(wgc '' | up Z zzz | grep -c 'Choose how')" 1
ovc() { printf 'client\r\ndev tun\r\nproto udp\r\nremote vpn.example.com 1194\r\nremote 2001:db8::1 1194\r\nup "/bin/touch %s/pwned"\r\nscript-security 3\r\nplugin /x.so\r\nlog-append /etc/passwd\r\ncipher aes-256-cbc\r\nauth SHA512\r\n%b<ca>\r\nCADATA\r\n</ca>\r\n%b' $T "$1" "$2"; }
CK='<cert>\r\nCC\r\n</cert>\r\n<key>\r\nKK\r\n</key>\r\n'
ok ovadd "$(ovc '' "$CK" | up 'Open')" "Added 'Open'."; O=$(idof Open); oc=lib/${O#cfg:}.conf
ok ovkind "$(./vpn list | grep -c ',openvpn,Open$')/$(ls -l $oc | cut -c1-10)/$(ls lib/*.auth 2>/dev/null | wc -l)" 1/-rw-------/0
ok ovclean "$(grep -cE '^(up|plugin|log|script-security 3)' $oc)/$(grep '^remote ' $oc)/$(grep -c '^data-ciphers-fallback AES-256-CBC$' $oc)/$(grep -c '^auth SHA512$' $oc)" "0/remote vpn.example.com 1194/1/1"
ok ovneedlogin "$(ovc 'auth-user-pass\r\n' '' | up x | grep -c 'username and password')" 1
ok ovlogin "$(ovc 'auth-user-pass\r\n' '<auth-user-pass>\nbob\np #$(x) w\n</auth-user-pass>\n' | up 'Login')" "Added 'Login'."; L=$(idof Login); la=lib/${L#cfg:}
ok ovauth "$(sed -n 2p $la.auth)/$(ls -l $la.auth | cut -c1-10)/$(grep -c "^auth-user-pass $T/$la.auth$" $la.conf)/$(grep -c bob $la.conf)" 'p #$(x) w/-rw-------/1/0'
ok ovconn "$(printf 'client\n<connection>\nremote a.example 443 tcp\n</connection>\n<connection>\nremote b.example\nport 80\nproto udp\n</connection>\n<ca>\nX\n</ca>\n<cert>\nC\n</cert>\n<key>\nK\n</key>\n' | up Conn >/dev/null; c=$(idof Conn); grep '^remote ' lib/${c#cfg:}.conf | tr '\n' ';')" "remote a.example 443 tcp4-client;remote b.example 80 udp4;"
ok ovtap "$(ovc 'dev tap0\r\n' "$CK" | up x | grep -c TAP)" 1; ok ovfile "$(ovc 'tls-auth ta.key 1\r\n' "$CK" | up x | grep -c 'separate file (ta.key)')" 1
ok ovenc "$(ovc '' '<cert>\nC\n</cert>\n<key>\n-----BEGIN ENCRYPTED PRIVATE KEY-----\n</key>\n' | up x | grep -c passphrase)" 1
ok ovcut "$(ovc '' '<cert>\nC\n' | up x | grep -c 'not complete')" 1; ok ovbadval "$(ovc 'auth $(id);x\r\n' "$CK" | up x | grep -c 'not valid')" 1
ok ovnoleft "$(ls lib | grep -c new)/$(ls lib/*.auth | wc -l)" 0/1
: >log; touch up-rwovpn; ./vpn activate "$O" >o; ok ovup "$?/$(act)/$(uci get 'firewall.@zone[1].device')/$(grep -c 'openvpn start' log)/$(grep -c 'split configure rwovpn wan' log)" "0/$O/rwovpn/1/1"
ok ovinuse "$(./vpn delete "$O" 2>&1 | grep -c 'in use')" 1
./vpn activate if:wgtest >o; ok ovdown "$?/$(act)/$(ls run | grep -c ovpn)/$(grep -c 'openvpn stop' log)" 0/if:wgtest/0/1
rm up-rwovpn; echo 'openvpn[1]: AUTH: Received control message: AUTH_FAILED' >olog; ./vpn activate "$L" >o; ok ovrefused "$?/$(act)/$(grep -c 'refused the username' o)/$(ls run | grep -c ovpn)" 1/if:wgtest/1/0
./vpn delete "$L" >/dev/null; ok ovdel "$(ls $la.* 2>/dev/null | wc -l)" 0
ok pwned "$([ -e pwned ] && echo yes)" ""; ok leftovers "$(ls run | grep -c import)" 0
echo "PASS $pass FAIL $fail"
