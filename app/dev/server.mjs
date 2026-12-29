// Development only: shows the app in a browser and runs its commands over the
// system ssh client. Usage: node app/dev/server.mjs root@192.168.1.1 [port]
// It only allows the commands the app uses to read, unless RAYWRT_DEV_WRITE=1.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawn } from 'node:child_process';
const ui = path.resolve(import.meta.dirname, '../ui'), target = process.argv[2], port = Number(process.argv[3] || 8101);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const ctx = vm.createContext({}); vm.runInContext(fs.readFileSync(ui + '/scripts.js', 'utf8') + ';globalThis.out={SCRIPTS,quote,LIB}', ctx);
const { SCRIPTS: C, quote, LIB } = ctx.out;
const wrap = s => 'sh -c ' + quote(s) + ' raywrt ';
const reads = new Set(['live', 'online', 'usage', 'vpn', 'passwall', 'wifi', 'devices'].map(k => wrap(C[k])).concat('sh -c ' + quote(C.identity), C.exceptions, C.log, C.ping, LIB + 'raywrt-wireguard-split progress'));
const allowed = c => process.env.RAYWRT_DEV_WRITE === "1" || reads.has(c) || /^\/usr\/libexec\/raywrt-wireguard-split check '[A-Za-z0-9.-]+'$/.test(c);
const run = ({ command, input, timeout }) => new Promise(done => {
	if (!allowed(command)) return done({ ok: false, error: 'Refused: read-only preview' });
	const p = spawn('ssh', ['-o', 'BatchMode=yes', target, command]); let out = '', err = '';
	const timer = setTimeout(() => p.kill(), (timeout || 30) * 1000);
	p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; }); p.stdin.on('error', () => {}); p.stdin.end(input || '');
	p.on('close', code => { clearTimeout(timer); done(code === 0 ? { ok: true, value: out } : { ok: false, error: err.trim() || 'Router command failed (' + code + ').', lost: code === 255 }); });
});
http.createServer((req, res) => {
	const url = new URL(req.url, 'http://x');
	if (req.method === 'POST' && url.pathname === '/dev-bridge') {
		// The custom header cannot be sent by another website.
		if (req.headers['x-raywrt-dev'] !== '1' || !/^(localhost|127\.0\.0\.1):\d+$/.test(req.headers.host)) { res.writeHead(403).end(); return; }
		let body = ''; req.on('data', d => { body += d; }); req.on('end', async () => {
			const m = JSON.parse(body), r = m.method === 'exec' ? await run(m.args) : { ok: true, value: m.method === 'hello' ? { version: 'dev' } : null };
			res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id: m.id, ...r }));
		});
		return;
	}
	const file = path.join(ui, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
	if (!file.startsWith(ui + path.sep) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
	res.writeHead(200, { 'content-type': types[path.extname(file)] || 'text/plain', 'cache-control': 'no-store' }).end(fs.readFileSync(file));
}).listen(port, '127.0.0.1', () => console.log('http://localhost:' + port));
