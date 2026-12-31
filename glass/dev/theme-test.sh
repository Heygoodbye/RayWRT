#!/bin/sh
# Runs the real theme installer against a made-up router folder with stub commands.
#   sh theme-test.sh ARCHIVE CASE [WORK_FOLDER]
set -u
W=${3:-$(mktemp -d)}/$2; mkdir -p "$W/bin" "$W/root/tmp/sysinfo" "$W/root/etc/config" "$W/root/etc/init.d" "$W/root/root" "$W/root/usr/share/ucode/luci/template/themes/bootstrap" "$W/root/www/luci-static/bootstrap"
pass=0; fail=0; case=$2
ok() { if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL $case $1: got [$2] want [$3]"; fi; }
tar xzf "$1" -C "$W"; T=$W/raywrt-theme; r=$W/root
# A handful of the 250 flags is enough here.
n=0; for f in "$T"/payload/www/luci-static/raywrt-glass/flags/*.svg; do n=$((n+1)); [ $n -le 5 ] || echo "$f"; done | tr '\n' '\0' | xargs -0 rm -f --
(cd "$T" && find . -type f ! -name FILES.sha256 | sed 's#^\./##' | tr '\n' '\0' | xargs -0 sha256sum | sed 's/ \*/  /' >FILES.sha256)
echo "DISTRIB_RELEASE='24.10.5'" >$r/etc/openwrt_release; echo 'Some router' >$r/tmp/sysinfo/model; echo 'network settings' >$r/etc/config/network; echo stock >$r/www/luci-static/bootstrap/a.css
echo 'let node' >$r/usr/share/ucode/luci/dispatcher.uc
cat >$W/bin/uci <<EOF
#!/bin/sh
db=$W/uci; touch \$db; [ "\$1" != -q ] || shift
case "\$1" in
 get) v=\$(grep "^\$2=" \$db | cut -d= -f2-); [ -n "\$v" ] && echo "\$v";;
 set) k=\${2%%=*}; grep -v "^\$k=" \$db >\$db.n; echo "\$2" >>\$db.n; mv \$db.n \$db;;
 delete) grep -v "^\$2=" \$db >\$db.n; mv \$db.n \$db;;
esac
EOF
for c in ubus jsonfilter nft fw4 flock ip; do printf '#!/bin/sh\nexit 0\n' >$W/bin/$c; done
printf '#!/bin/sh\necho "x 9 9 ${FREE:-900000} 1%% /"\n' >$W/bin/df
cat >$W/bin/curl <<EOF
#!/bin/sh
while [ \$# -gt 0 ]; do [ "\$1" != -o ] || out=\$2; shift; done
cat $r/usr/share/ucode/luci/template/themes/raywrt-glass/header.ut | sed 's#{{ media }}#/luci-static/raywrt-glass#' >\$out; printf '%s' "\${CODE:-403}"
EOF
printf '#!/bin/sh\necho "rpcd $1" >>%s/calls\n' $W >$r/etc/init.d/rpcd
# rc.common does not exist here; count calls instead.
cat >$W/rc <<EOF
echo "\${1##*/} \$2" >>$W/calls
EOF
for f in "$T"/payload/etc/init.d/*; do sed -i "1s#.*#\#!/bin/sh $W/rc#" $f; done
sed -i "1s#.*#\#!/bin/sh $W/rc#" "$T/payload/usr/libexec/raywrt-wireguard-split" "$T/payload/usr/libexec/raywrt-terminal" "$T/payload/usr/libexec/raywrt-vpn"
(cd "$T" && find . -type f ! -name FILES.sha256 | sed 's#^\./##' | tr '\n' '\0' | xargs -0 sha256sum | sed 's/ \*/  /' >FILES.sha256)
chmod +x $W/bin/* $r/etc/init.d/*; PATH=$W/bin:$PATH; export PATH RAYWRT_ROOT=$r
echo 'luci.main.mediaurlbase=/luci-static/bootstrap' >$W/uci
snap() { (cd $r && find . -type f ! -path './root/*' ! -path './tmp/*' ! -name raywrt | sort | tr '\n' '\0' | xargs -0 md5sum); sort $W/uci; }
go() { sh $T/install.sh "$@" >$W/out 2>&1; echo $?; }
H=$r/usr/share/ucode/luci/template/themes/raywrt-glass/header.ut
case $case in
 fresh) snap >$W/a; ok install "$(go)" 0; ok theme "$(uci get luci.main.mediaurlbase)" /luci-static/raywrt-glass
  ok node "$(grep -c dispatched $H)/$(grep -c 'node?.title' $H)" 0/1; ok base "$(ls $r/www/luci-static/raywrt/base.css $r/usr/libexec/raywrt-tools $r/etc/config/raywrt | wc -l | tr -d ' ')" 3
  ok nodefaults "$(ls $r/usr/libexec $r/etc/init.d $r/etc | grep -cE 'first-run|package-index|uci-defaults')" 0; ok started "$(grep -c 'restart$' $W/calls)" 4; ok left "$(find $r -name '*raywrt-new')" ''
  ok again "$(go)" 0; ok uninstall "$(go uninstall)" 0; snap >$W/b; ok restored "$(diff $W/a $W/b)" ''; ok config "$(ls $r/etc/config/raywrt | wc -l | tr -d ' ')" 1; ok folders "$(ls -d $r/www/luci-static/raywrt* 2>/dev/null)" ''; ok twice "$(go uninstall)" 1;;
 new) echo 'let dispatched' >$r/usr/share/ucode/luci/dispatcher.uc; ok install "$(go)" 0; ok dispatched "$(grep -c 'dispatched?.title' $H)" 1
  uci set luci.main.mediaurlbase=/luci-static/material; go uninstall >/dev/null; ok keepchoice "$(uci get luci.main.mediaurlbase)" /luci-static/material;;
 broken) snap >$W/a; CODE=500; export CODE; ok install "$(go)" 1; ok said "$(grep -c 'error 500' $W/out)" 1; snap >$W/b; ok restored "$(diff $W/a $W/b)" '';;
 old) # an earlier RayWRT theme is already there
  mkdir -p $r/www/luci-static/raywrt $r/usr/libexec; echo oldcss >$r/www/luci-static/raywrt/base.css; echo '#!/bin/sh' >$r/usr/libexec/raywrt-tools; echo 'my settings' >$r/etc/config/raywrt
  printf '#!/bin/sh %s/rc\n' $W >$r/etc/init.d/raywrt-usage; chmod +x $r/etc/init.d/raywrt-usage
  echo luci.themes.RayWRT=/luci-static/raywrt >>$W/uci; uci set luci.main.mediaurlbase=/luci-static/raywrt; snap >$W/a; ok install "$(go)" 0; ok settings "$(cat $r/etc/config/raywrt)" 'my settings'
  : >$W/calls; ok uninstall "$(go uninstall)" 0; snap >$W/b; ok restored "$(diff $W/a $W/b)" ''; ok service "$(tail -n 3 $W/calls | tr '\n' ,)" 'raywrt-usage enable,raywrt-usage start,rpcd reload,';;
 refuse) snap >$W/a; FREE=100; export FREE; ok space "$(go)/$(grep -c 'Not enough' $W/out)" 1/1; unset FREE
  echo x >>$T/payload/usr/libexec/raywrt-vpn; ok damaged "$(go)/$(grep -c damaged $W/out)" 1/1
  mkdir $r/root/raywrt-glass-rollback; ok panel "$(go)/$(grep -c 'raywrt-glass.tar.gz' $W/out)" 1/1; mv $r/root/raywrt-glass-rollback $r/root/x
  mv $r/usr/share/ucode/luci/dispatcher.uc $W/d; ok oldluci "$(go)/$(grep -c 'too old' $W/out)" 1/1; mv $W/d $r/usr/share/ucode/luci/dispatcher.uc; snap >$W/b; ok unchanged "$(diff $W/a $W/b)" '';;
esac
echo "$case: pass=$pass fail=$fail"; [ $fail = 0 ] || cat $W/out
