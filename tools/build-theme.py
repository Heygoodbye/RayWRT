"""Build the RayWRT theme archive for any OpenWrt router: the base package plus RayWRT Glass."""
from pathlib import Path
import gzip, hashlib, io, json, sys, tarfile

VERSION = sys.argv[1]
BASE = Path(__file__).resolve().parents[1]
PACKAGE = BASE / 'release/raywrt-1.1.0-gale/package/luci-theme-raywrt'
payload = {}

def once(data, old, new):
    assert data.count(old) == 1, old
    return data.replace(old, new)

for folder, prefix in [(PACKAGE / 'root', ''), (PACKAGE / 'htdocs', 'www/'), (PACKAGE / 'ucode', 'usr/share/ucode/luci/'), (BASE / 'glass/files', '')]:
    for path in sorted(p for p in folder.rglob('*') if p.is_file()):
        rel = path.relative_to(folder).as_posix()
        # Defaults of the firmware image. They must never reach someone's own router.
        if 'uci-defaults/' in rel or 'first-run' in rel or 'package-index-init' in rel or rel == 'etc/config/raywrt':
            continue
        data = path.read_bytes()
        if b'\0' not in data:
            data = data.replace(b'\r\n', b'\n')
        payload[prefix + rel] = data

name = 'usr/libexec/raywrt-tools'
data = once(payload[name], b'passwall_worker() {\n', b'''passwall_worker() {
  echo 'Automatic Passwall installation is only available on OpenWrt with apk (25.12). Install compatible packages yourself; RayWRT can then manage them.'
  echo failed >"$jobdir/state"; rmdir "$jobdir/lock" 2>/dev/null || true; exit 1
''')
payload[name] = once(data, b'  rc=$?\n  invalidate_presence_cache\n  if [ "$rc" -eq 0 ]; then\n', b'''  rc=$?
  # RayWRT starts its own terminal on request; the package's service stays off.
  if [ "$rc" -eq 0 ] && [ "$id" = terminal ] && [ "$operation" != remove ]; then
    /etc/init.d/ttyd stop; /etc/init.d/ttyd disable
    uci -q set ttyd.@ttyd[0].enable='0' && uci commit ttyd
  fi
  invalidate_presence_cache
  if [ "$rc" -eq 0 ]; then
''')
name = 'usr/share/rpcd/acl.d/luci-theme-raywrt.json'
acl = json.loads(payload[name])
acl['luci-theme-raywrt']['read']['file']['/usr/libexec/raywrt-tools refresh_status'] = ['exec']
acl['luci-theme-raywrt']['write']['file']['/usr/libexec/raywrt-terminal stop'] = ['exec']
payload[name] = (json.dumps(acl, indent=2) + '\n').encode()
name = 'usr/share/ucode/luci/template/themes/raywrt-glass/'
payload[name + 'header.ut'] = once(payload[name + 'header.ut'], b'RayWRT Glass 1.2<', f'RayWRT Glass {VERSION}<'.encode())
payload[name + 'footer.ut'] = once(payload[name + 'footer.ut'], b'>RayWRT 1.1.0 ', f'>RayWRT {VERSION} '.encode())

files = {'payload/' + k: v for k, v in payload.items()}
files['install.sh'] = (BASE / 'glass/theme/install.sh').read_bytes().replace(b'\r\n', b'\n')
files['README.md'] = (BASE / 'glass/theme/README.md').read_bytes().replace(b'\r\n', b'\n')
files['LICENSE'] = (BASE / 'LICENSE').read_bytes()
files['FILES.sha256'] = ''.join(f'{hashlib.sha256(v).hexdigest()}  {k}\n' for k, v in sorted(files.items())).encode()
out = BASE / 'release/portable' / f'raywrt-theme-{VERSION}.tar.gz'
with out.open('wb') as raw, gzip.GzipFile(filename='', mode='wb', fileobj=raw, mtime=0) as gz, tarfile.open(fileobj=gz, mode='w') as tar:
    for k, v in sorted(files.items()):
        info = tarfile.TarInfo('raywrt-theme/' + k)
        info.size = len(v)
        info.mode = 0o755 if k == 'install.sh' or '/libexec/' in k or '/init.d/' in k else 0o644
        tar.addfile(info, io.BytesIO(v))
digest = hashlib.sha256(out.read_bytes()).hexdigest()
(out.parent / (out.name + '.sha256')).write_text(f'{digest}  {out.name}\n', encoding='utf-8', newline='\n')
print(out, out.stat().st_size, len(payload), 'files', digest)
