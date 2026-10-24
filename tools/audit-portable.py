"""Offline MF269 bundle checks. Never contacts or modifies a router."""
from pathlib import Path
import hashlib
import json
import subprocess
import tarfile
import tempfile

base = Path(__file__).resolve().parents[1]
archive = base / 'release/portable/raywrt-theme-1.1.0-mf269-openwrt-24.10.5.tar.gz'
bash = r'C:\Program Files\Git\bin\bash.exe'
with tempfile.TemporaryDirectory() as temp, tarfile.open(archive) as tar:
    work = Path(temp)
    members = {m.name.removeprefix('raywrt-portable/'): m for m in tar.getmembers()}
    def read(name):
        return tar.extractfile(members[name]).read()
    for line in read('FILES.sha256').decode().splitlines():
        digest, name = line.split('  ', 1)
        assert hashlib.sha256(read(name)).hexdigest() == digest, name
    assert not any('/uci-defaults/' in n or 'first-run' in n or 'package-index-init' in n for n in members)
    assert not any(n in members for n in ['payload/etc/config/network', 'payload/etc/config/wireless', 'payload/etc/config/firewall'])
    shells = 0
    for name, member in members.items():
        assert not member.issym() and '..' not in Path(name).parts and not name.startswith('/')
        if name.endswith('.json'):
            json.loads(read(name))
        if '/libexec/' in name or '/init.d/' in name or name.endswith('.sh'):
            script = work / 'syntax.sh'
            script.write_bytes(read(name))
            subprocess.run([bash, '-n', script.as_posix()], check=True)
            assert member.mode & 0o111
            shells += 1
    acl = json.loads(read('payload/usr/share/rpcd/acl.d/luci-theme-raywrt.json'))['luci-theme-raywrt']
    assert '/usr/libexec/raywrt-tools refresh_status' in acl['read']['file']
    assert '/usr/libexec/raywrt-terminal stop' in acl['write']['file']
    assert not any(k in ('*', '/bin/sh *', '/usr/libexec/raywrt-*') for section in ['read','write'] for k in acl[section]['file'])
    header = read('payload/usr/share/ucode/luci/template/themes/raywrt/header.ut')
    assert b'dispatched' not in header and b'node?.title' in header
    install = read('install.sh')
    assert b'zte,mf269' in install and b'24.10.5' in install and b'umask 077' in install
    terminal = read('payload/www/luci-static/resources/view/raywrt/terminal-v4.js')
    assert b"button('Disconnect'" in terminal and b"fs.exec(helper,['stop'])" in terminal
    # Parse the transformed JS, rather than only the original source.
    js = work / 'terminal.js'
    js.write_bytes(terminal)
    subprocess.run(['node','-e', 'new Function(require("fs").readFileSync(process.argv[1],"utf8"))',str(js)],check=True)
    helper = work / 'helper'
    helper.write_bytes(read('payload/usr/libexec/raywrt-tools'))
    fixture = work / 'fixture.sh'
    fixture.write_text('''#!/bin/sh
set -eu
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
mkdir "$fixture/bin"
cat > "$fixture/bin/opkg" <<'EOF'
#!/bin/sh
case "$1" in
list-installed) exit 0;;
list) echo 'ttyd - 1.7.7 - terminal';;
install) echo install >>"$FIXTURE/calls";;
esac
EOF
cat > "$fixture/bin/df" <<'EOF'
#!/bin/sh
echo header
echo 'overlay 100000 0 100000'
EOF
cat > "$fixture/bin/uci" <<'EOF'
#!/bin/sh
echo "uci $*" >>"$FIXTURE/calls"
exit 0
EOF
cat > "$fixture/ttyd" <<'EOF'
#!/bin/sh
echo "ttyd $*" >>"$FIXTURE/calls"
exit 0
EOF
chmod +x "$fixture/bin/"* "$fixture/ttyd"
sed -e "s#jobdir=/tmp/raywrt-tools#jobdir=$fixture/job#" -e "s#/etc/init.d/ttyd#$fixture/ttyd#g" -e 's/^    invalidate_luci_menu_cache$/    :/' "$1" > "$fixture/helper"
export FIXTURE="$fixture" PATH="$fixture/bin:$PATH"
sh "$fixture/helper" worker terminal install
grep -qx 'ttyd stop' "$fixture/calls"
grep -qx 'ttyd disable' "$fixture/calls"
grep -qx 'uci set ttyd.@ttyd\\[0\\].enable=0' "$fixture/calls"
grep -qx success "$fixture/job/state"
! grep -q 'ttyd start' "$fixture/calls"
# Calling the real blocked worker must fail without reaching its downloader.
if sh "$fixture/helper" worker_passwall2 > "$fixture/blocked" 2>&1; then exit 1; fi
''', encoding='utf-8', newline='\n')
    # The public command dispatch has an internal worker name; verify the
    # injected block directly by extracting its function preamble instead.
    text = fixture.read_text().replace('if sh "$fixture/helper" worker_passwall2 > "$fixture/blocked" 2>&1; then exit 1; fi',
        '''sed -n '/^passwall_worker() {/,/^}/p' "$fixture/helper" > "$fixture/block"
printf '\\njobdir="%s/job"\\npasswall_worker\\n' "$fixture" >> "$fixture/block"
if sh "$fixture/block" > "$fixture/blocked" 2>&1; then exit 1; fi
grep -q 'not validated' "$fixture/blocked"
grep -qx failed "$fixture/job/state"
echo PORTABLE_WORKER_FIXTURE_PASS''')
    fixture.write_text(text, encoding='utf-8', newline='\n')
    result = subprocess.run([bash, fixture.as_posix(), helper.as_posix()],check=True,capture_output=True,text=True)
    assert 'PORTABLE_WORKER_FIXTURE_PASS' in result.stdout, (result.stdout,result.stderr)
    print(f'PASS: hashes, JSON, {shells} shell scripts, JS, board/version guard, ACL, terminal install containment, blocked Passwall worker')
print('LIVE MF269 INSTALL / BROWSER / VPN / TRAFFIC TESTS: NOT RUN')
