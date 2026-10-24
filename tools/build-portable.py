"""Build an architecture-neutral RayWRT overlay, without firmware defaults."""
from pathlib import Path
import hashlib
import io
import tarfile
import argparse
import json
import gzip

parser = argparse.ArgumentParser()
parser.add_argument('--mf269', action='store_true', help='Build the OpenWrt 24.10.5 MF269 theme release')
args = parser.parse_args()

BASE = Path(__file__).resolve().parents[1]
OUT = BASE / 'release' / 'portable'
OUT.mkdir(parents=True, exist_ok=True)
files = {}
for source, destination in [('root', ''), ('htdocs', 'www'), ('ucode', 'usr/share/ucode/luci')]:
    for path in sorted((BASE / source).rglob('*')):
        if not path.is_file():
            continue
        rel = path.relative_to(BASE / source).as_posix()
        if source == 'root' and (rel.startswith('etc/uci-defaults/') or 'first-run' in rel or 'package-index-init' in rel or rel == 'etc/config/raywrt'):
            continue
        target = '/'.join(filter(None, [destination, rel]))
        data = path.read_bytes()
        if path.suffix in ('.js', '.css', '.ut', '.json') or source == 'root':
            data = data.replace(b'\r\n', b'\n')
        if args.mf269 and target.endswith('/themes/raywrt/header.ut'):
            data = data.replace(b'dispatched', b'node')
        if args.mf269 and target == 'usr/libexec/raywrt-tools':
            # Do not execute the legacy remote opkg installer on an untested port.
            marker = b"passwall_worker() {\n"
            assert data.count(marker) == 1
            data = data.replace(marker, marker + b"  echo 'Automatic Passwall installation is not validated for this MF269 preview. Install compatible Passwall packages separately; existing installations can be managed here.'\n  echo failed >\"$jobdir/state\"\n  rmdir \"$jobdir/lock\" 2>/dev/null || true\n  exit 1\n", 1)
        if target == 'usr/share/rpcd/acl.d/luci-theme-raywrt.json':
            acl = json.loads(data)
            group = acl['luci-theme-raywrt']
            for action in ['refresh_status']:
                group['read']['file']['/usr/libexec/raywrt-tools ' + action] = ['exec']
            group['write']['file']['/usr/libexec/raywrt-terminal stop'] = ['exec']
            data = (json.dumps(acl, indent=2) + '\n').encode()
        if target == 'usr/libexec/raywrt-tools':
            marker = b'  rc=$?\n  invalidate_presence_cache\n  if [ "$rc" -eq 0 ]; then\n'
            assert data.count(marker) == 1
            data = data.replace(marker, b'''  rc=$?
  if [ "$rc" -eq 0 ] && [ "$id" = terminal ] && [ "$operation" != remove ]; then
    /etc/init.d/ttyd stop || rc=1
    /etc/init.d/ttyd disable || rc=1
    uci set ttyd.@ttyd[0].enable='0' && uci commit ttyd || rc=1
  fi
  invalidate_presence_cache
  if [ "$rc" -eq 0 ]; then
''', 1)
        if target.endswith('/view/raywrt/terminal-v4.js'):
            data = data.replace(b"button('New Session'", b"button('Disconnect',()=>this.disconnect()),button('New Session'", 1)
            data = data.replace(b" unload(){this.frame?.remove();}", b''' async disconnect(){
  this.frame?.remove();this.frame=null;
  try{const r=await fs.exec(helper,['stop']);if(r.code!==0)throw Error(r.stderr||'Terminal stop failed');this.panel.hidden=true;this.login.hidden=false;this.login.querySelector('p').textContent='Disconnected';}
  catch(e){this.panel.querySelector('#rw-terminal-error').textContent=e.message;}
 },
 unload(){this.frame?.remove();fs.exec(helper,['stop']).catch(()=>{});}''')
        files['payload/' + target] = data
for name in ['install.sh', 'uninstall.sh', 'README.md', 'FA.md']:
    files[name] = (BASE / 'portable' / name).read_bytes().replace(b'\r\n', b'\n')
if args.mf269:
    files['README.md'] = (BASE / 'portable' / 'MF269.md').read_bytes().replace(b'\r\n', b'\n')
    old = b'case "$DISTRIB_RELEASE" in 25.12.*) ;; *) echo \'This preview supports OpenWrt 25.12.x only; other versions need testing.\'; exit 1;; esac'
    new = b'''[ "$DISTRIB_RELEASE" = 24.10.5 ] || { echo 'This preview requires OpenWrt 24.10.5.'; exit 1; }
[ "$(cat /tmp/sysinfo/board_name)" = zte,mf269 ] || { echo 'This preview requires ZTE MF269.'; exit 1; }
command -v opkg >/dev/null || { echo 'opkg is required.'; exit 1; }'''
    assert old in files['install.sh']
    files['install.sh'] = files['install.sh'].replace(old, new)
files['LICENSE'] = (BASE / 'LICENSE').read_bytes()
files['FILES.sha256'] = ''.join(f'{hashlib.sha256(data).hexdigest()}  {name}\n' for name, data in sorted(files.items())).encode()
archive = OUT / ('raywrt-theme-1.1.0-mf269-openwrt-24.10.5.tar.gz' if args.mf269 else 'raywrt-1.1.0-portable.tar.gz')
with archive.open('wb') as raw, gzip.GzipFile(filename='', mode='wb', fileobj=raw, mtime=0) as compressed, tarfile.open(fileobj=compressed, mode='w') as tar:
    for name, data in sorted(files.items()):
        info = tarfile.TarInfo('raywrt-portable/' + name)
        info.size = len(data)
        info.mtime = 0
        info.mode = 0o755 if name.endswith('.sh') or '/libexec/' in name or '/init.d/' in name else 0o644
        tar.addfile(info, io.BytesIO(data))
digest = hashlib.sha256(archive.read_bytes()).hexdigest()
archive.with_suffix(archive.suffix + '.sha256').write_text(f'{digest}  {archive.name}\n', encoding='utf-8')
print(f'{archive}\n{archive.stat().st_size} bytes\nSHA256 {digest}')
