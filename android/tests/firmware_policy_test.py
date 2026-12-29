"""Exercise the shared read-only firmware gate with isolated filesystem fixtures."""
import pathlib, shutil, subprocess, tempfile

root = pathlib.Path(__file__).resolve().parents[2]
bash = shutil.which('bash') or r'C:\Program Files\Git\bin\bash.exe'
source = root / 'release/raywrt-1.0.0-gale/package/luci-theme-raywrt'
script = (root / 'app/firmware-check.sh').read_text()
files = {
    'etc/config/raywrt': 'root/etc/config/raywrt',
    'usr/libexec/raywrt-tools': 'root/usr/libexec/raywrt-tools',
    'usr/libexec/raywrt-wireguard-split': 'root/usr/libexec/raywrt-wireguard-split',
    'usr/share/ucode/luci/template/themes/raywrt/header.ut': 'ucode/template/themes/raywrt/header.ut',
}
with tempfile.TemporaryDirectory(prefix='raywrt-policy-') as folder:
    work = pathlib.Path(folder)
    (work / 'check.sh').write_text(script.replace('/rom/', 'rom/'), newline='\n')
    def run(allowed):
        result = subprocess.run([bash, 'check.sh'], cwd=work, capture_output=True, text=True)
        assert (result.returncode == 0) == allowed, result
        if allowed:
            assert result.stdout.strip() == 'RAYWRT_FIRMWARE_OK'
        else:
            assert 'RayWRT firmware could not be verified' in result.stderr
    run(False)  # Stock OpenWrt.
    for dest, src in files.items():
        path = work / dest
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes((source / src).read_bytes())
    run(False)  # RayWRT installed only in the writable filesystem.
    shutil.copytree(work / 'usr', work / 'rom/usr')
    shutil.copytree(work / 'etc', work / 'rom/etc')
    run(True)   # Frozen RayWRT image contents.
    helper = work / 'rom/usr/libexec/raywrt-tools'
    helper.write_bytes(helper.read_bytes() + b'\n# changed\n')
    run(True)  # A different genuine RayWRT build must remain supported.
    header = work / 'rom/usr/share/ucode/luci/template/themes/raywrt/header.ut'
    header.write_text('Stock OpenWrt')
    run(False)  # Missing RayWRT branding.
    header.write_bytes((source / files['usr/share/ucode/luci/template/themes/raywrt/header.ut']).read_bytes())
    legacy = work / 'rom/usr/lib/lua/luci/view/themes/raywrt/header.htm'
    legacy.parent.mkdir(parents=True, exist_ok=True)
    header.rename(legacy)
    run(True)   # Older Lua template layout.
    helper.unlink()
    run(False)  # Incomplete firmware.
print('PASS: released, revised, and legacy RayWRT builds accepted; stock, theme-only, unbranded, and incomplete firmware rejected.')
