'use strict';

/* ---------- helpers ---------- */
const root = document.getElementById('app');
const wait = ms => new Promise(done => setTimeout(done, ms));
// Text always goes in as text nodes, so names from the network cannot become markup.
function h(tag, props, ...kids) {
	const el = document.createElement(tag);
	for (const [k, v] of Object.entries(props || {})) {
		if (v === undefined || v === null || v === false) continue;
		if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
		else if (k === 'value') el.value = v;
		else el.setAttribute(k, v === true ? '' : v);
	}
	add(el, kids);
	return el;
}
function add(el, kids) { for (const k of kids.flat(3)) if (k !== null && k !== undefined && k !== false && k !== '') el.append(k); }
function fill(el, ...kids) { el.textContent = ''; add(el, kids); return el; }
const PATHS = {
	home: 'M3 11l9-8 9 8M5.5 9.5V20h13V9.5M10 20v-6h4v6', shield: 'M12 2.5l8 3v6c0 5-3.4 8.3-8 10-4.6-1.7-8-5-8-10v-6zM8.8 12l2.3 2.3 4.2-4.4',
	wifi: 'M2.5 9a14 14 0 0 1 19 0M5.8 12.8a9 9 0 0 1 12.4 0M9 16.4a4.4 4.4 0 0 1 6 0M12 20h.01', devices: 'M3 5h13v9H3zM1.5 18H13M17.5 9H22v11h-6v-4M19 17.5h.01',
	terminal: 'M3 5h18v14H3zM7 9.5l3 2.5-3 2.5M12.5 15h4', tools: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5', globe: 'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zM2.5 12h19M12 2.5c5 5.5 5 13.500 0 19M12 2.500c-5 5.500-5 13.500 0 19', dots: 'M5 12h.01M12 12h.01M19 12h.01'
};
function icon(name) {
	const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
	svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); p.setAttribute('d', PATHS[name]); if (name === 'dots') svg.style.strokeWidth = '3';
	svg.append(p); return svg;
}
const ltr = text => h('bdi', {}, text);
const pairs = text => { const o = {}; for (const l of String(text || '').split('\n')) { const i = l.indexOf('='); if (i > 0) o[l.slice(0, i)] = l.slice(i + 1).trim(); } return o; };
const parts = text => { const o = {}; let key = ''; for (const l of String(text || '').split('\n')) { if (l.startsWith('@@')) { key = l.slice(2); o[key] = ''; } else if (key) o[key] += l + '\n'; } return o; };
const json = text => { try { return JSON.parse(text) || {}; } catch (e) { return {}; } };
// "uci show" quotes values; a quote inside a value is written as '\''
const uci = text => { const o = pairs(text); for (const k in o) o[k] = o[k].replace(/'\\''/g, '\u0000').replace(/'/g, '').replace(/\u0000/g, "'"); return o; };
const size = n => { n = Number(n) || 0; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1000 && i < 4) { n /= 1000; i++; } return n.toFixed(i && n < 100 ? 1 : 0) + ' ' + u[i]; };
const speed = n => { n = n * 8 / 1e6; return (n < 10 ? n.toFixed(1) : n.toFixed(0)) + ' Mbps'; };
const span = s => { s = Math.floor(s); const d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return d ? d + 'd ' + hh + 'h' : hh ? hh + 'h ' + m + 'm' : m + 'm'; };

/* ---------- state ---------- */
const S = { native: {}, page: 'home', connected: false, host: '', user: 'root', has: new Set(), busy: false, cache: {} };
const pref = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };

async function exec(script, args = [], opts = {}) {
	const command = args.length || opts.shell ? 'sh -c ' + quote(script) + ' raywrt ' + args.map(quote).join(' ') : script;
	try { return await Bridge.call('exec', { command, input: opts.input || '', timeout: opts.timeout || 30 }); }
	catch (e) { if (e.lost) lost(); throw e; }
}

let toastTimer;
function toast(text, bad) {
	document.querySelectorAll('.toast').forEach(x => x.remove());
	const el = h('div', { class: 'toast glass' + (bad ? ' bad' : ''), role: 'status', dir: 'auto' }, String(text).trim());
	root.append(el);
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => el.remove(), bad ? 9000 : 4500);
}

// One change at a time; controls stay off until the router has answered.
async function act(work, done) {
	if (S.busy) return false;
	S.busy = true;
	// Stop and OFF (.keep) must work while the router is still trying.
	document.querySelectorAll('.page button:not(.keep), dialog button').forEach(b => { b.disabled = true; });
	let good = false;
	try { const text = await work(); good = true; if (done !== false && (done || text)) toast(done || t(String(text).trim())); }
	catch (e) { toast(t(e.message), true); }
	S.busy = false;
	document.querySelectorAll('.page button, dialog button').forEach(b => { b.disabled = false; });
	if (S.connected) refresh(true);
	return good;
}

function dialog(title, body, buttons) {
	return new Promise(resolve => {
		// The browser may hold back the close event while the window is hidden.
		const finish = answer => { if (d.open) d.close(); d.remove(); resolve(answer); };
		const d = h('dialog', { 'aria-label': title }, h('h2', {}, title), body,
			h('div', { class: 'acts' }, buttons.map(([label, value, kind]) => h('button', { class: 'btn ' + (kind || ''), type: 'button', onclick: () => finish(value) }, label))));
		d.addEventListener('close', () => finish(null));
		document.body.append(d);
		d.showModal();
	});
}
const ask = (title, text, yes, danger) => dialog(title, h('p', { class: 'note' }, text), [[t('Cancel'), false], [yes, true, danger ? 'danger' : 'main']]);

/* ---------- connection ---------- */
Bridge.on('trust', async m => {
	const yes = await dialog(m.previous ? t('Router identity changed') : t('Trust this router?'), h('div', { class: 'stack' },
		h('p', { class: 'note' }, m.previous ? t('This is normal after reinstalling the router. Otherwise someone may be pretending to be it.') : t('This is the first connection to this router. Its fingerprint is saved and checked every time.')),
		h('pre', { class: 'log' }, m.host + '\n' + m.fingerprint + (m.previous ? '\n\n' + t('Before') + ':\n' + m.previous : ''))), [[t('Cancel'), false], [t('Trust'), true, 'main']]);
	Bridge.call('trust', { accept: !!yes }).catch(() => {});
});

async function connect(host, user, password) {
	await Bridge.call('connect', { host, user, password });
	await identify(host, user);
}
async function identify(host, user) {
	let info, plain = false;
	try { info = parts(await Bridge.call('exec', { command: 'sh -c ' + quote(SCRIPTS.identity), input: '', timeout: 15 })); }
	catch (e) {
		// The terminal and file sending need nothing from RayWRT, so they work on any router with SSH.
		if (e.lost || !S.native.terminal || !e.message.startsWith('RayWRT firmware could not be verified')) { await Bridge.call('disconnect').catch(() => {}); throw e; }
		info = {}; plain = true;
	}
	S.host = host; S.user = user; S.connected = true; S.plain = plain; S.board = json(info.board); S.has = new Set((info.has || '').split('\n').filter(Boolean)); S.open = (info.open || '').trim() === 'yes'; S.cache = {}; S.last = null; S.track = [];
	pref.set('host', host); pref.set('user', user);
	shell(); go(plain ? 'terminal' : 'home'); loop();
}
async function lost() {
	if (!S.connected || S.recovering) return;
	S.recovering = true;
	document.querySelectorAll('.offline').forEach(x => { x.hidden = false; });
	// Wi-Fi changes and reboots drop the link for a while, so keep trying.
	for (let i = 0; i < 60 && S.connected; i++) {
		try { await Bridge.call('reconnect'); S.recovering = false; document.querySelectorAll('.offline').forEach(x => { x.hidden = true; }); S.last = null; refresh(true); return; }
		catch (e) { if (e.message === 'identity') break; await wait(4000); }
	}
	S.recovering = false;
	if (S.connected) { leave(); toast(t('The router did not come back. Connect again.'), true); }
}
function leave() { S.connected = false; dropTerminal(); Bridge.call('disconnect').catch(() => {}); login(); }

function login() {
	const host = h('input', { value: pref.get('host') || '192.168.1.1', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', class: 'ltr', dir: 'ltr' });
	const user = h('input', { value: pref.get('user') || 'root', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', dir: 'ltr' });
	const pass = h('input', { type: 'password', autocomplete: 'off', dir: 'ltr' });
	const button = h('button', { class: 'btn main' }, t('Connect')), message = h('p', { class: 'note', role: 'status', dir: 'auto' });
	const submit = async e => {
		e.preventDefault();
		if (button.disabled) return;
		const address = host.value.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').replace(/^\[|\]$/g, '');
		if (!/^[A-Za-z0-9][A-Za-z0-9.:-]*$/.test(address) || !user.value.trim()) { message.className = 'bad'; message.textContent = t('Enter a valid router address and username.'); return; }
		button.disabled = true; message.className = 'note'; message.textContent = t('Connecting…');
		try { await connect(address, user.value.trim(), pass.value); }
		catch (err) { message.className = 'bad'; message.textContent = t(err.message); }
		button.disabled = false;
	};
	fill(root, h('div', { class: 'scroll plain' }, h('div', { class: 'login' }, h('img', { class: 'mark', src: 'logo.svg', alt: '' }), h('h1', {}, 'RayWRT'), h('p', {}, t('Connect to your router')),
		h('form', { class: 'card form', onsubmit: submit }, h('label', {}, t('Router address'), host), h('label', {}, t('Username'), user), h('label', {}, t('Password'), pass), button, message, h('p', { class: 'note' }, t('Your password is never saved.'))),
		h('div', { class: 'acts lang' }, langButton()))));
}
const langButton = () => h('button', { class: 'btn small', type: 'button', onclick: () => { setLang(LANG === 'fa' ? 'en' : 'fa'); pref.set('lang', LANG); nameButtons(); if (S.connected) { shell(); go(S.page); } else login(); } }, LANG === 'fa' ? 'English' : 'فارسی');

/* ---------- frame ---------- */
const PAGES = [['home', 'home', 'Home'], ['vpn', 'shield', 'VPN'], ['wifi', 'wifi', 'Wi-Fi'], ['devices', 'devices', 'Devices'], ['terminal', 'terminal', 'Terminal'], ['tools', 'tools', 'Tools']];
let nav, scroll;
function shell() {
	nav = h('nav', { class: 'glass', 'aria-label': t('Sections') }, h('div', { class: 'brand' }, h('img', { class: 'mark sm', src: 'logo.svg', alt: '' }), 'RayWRT'),
		PAGES.filter(([id]) => S.plain ? id === 'terminal' : id !== 'terminal' || S.native.terminal).map(([id, ic, label]) => h('button', { type: 'button', 'data-page': id, onclick: () => go(id) }, icon(ic), h('span', {}, t(label)))));
	scroll = h('main', { class: 'scroll' });
	fill(root, scroll, nav);
}
function go(id) {
	S.page = id; scroll.classList.toggle('full', id === 'terminal');
	nav.querySelectorAll('button').forEach(b => { if (b.dataset.page === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
	const view = VIEWS[id]();
	S.view = view;
	fill(scroll, h('div', { class: 'page' }, h('div', { class: 'warn offline', hidden: !S.recovering }, h('span', {}, t('Reconnecting to the router…'))), S.open ? openWarning() : '', view.el));
	scroll.scrollTop = 0;
	refresh(true);
}
const openWarning = () => h('div', { class: 'warn' }, h('span', {}, t('Your router has no password. Anyone on your network can change it.')), h('button', { class: 'btn small main', type: 'button', onclick: setPassword }, t('Set password')));
const head = (title, sub, ...right) => h('div', { class: 'head' }, h('div', {}, h('h1', {}, title), sub ? h('p', {}, sub) : ''), h('div', { class: 'acts' }, right));

// Each page lists what it reads and how often, in seconds.
async function refresh(all) {
	const view = S.view;
	if (!view || !S.connected || S.recovering) return;
	await Promise.all((view.reads || []).map(async r => {
		if (r.running || (!all && Date.now() - (r.at || 0) < r.every * 1000)) return;
		r.running = true;
		try { const text = await exec(r.script, [], { timeout: r.timeout || 25, shell: true }); if (S.view === view && !S.busy) r.show(text); }
		catch (e) { if (S.view === view && r.fail && !e.lost) r.fail(e); }
		r.at = Date.now(); r.running = false;
	}));
}
let looping = false;
async function loop() {
	if (looping) return;
	looping = true;
	while (S.connected) { if (!document.hidden && !S.busy) refresh(false); await wait(1000); }
	looping = false;
}

/* ---------- home ---------- */
const place = code => { try { return new Intl.DisplayNames([LANG], { type: 'region' }).of(code); } catch (e) { return code; } };
function flag(code) {
	if (!/^[A-Z]{2}$/.test(code || '')) return h('div', { class: 'globe' }, icon('globe'));
	const img = h('img', { src: 'flags/' + code + '.svg', alt: '' });
	img.addEventListener('error', () => img.replaceWith(h('div', { class: 'globe' }, icon('globe'))));
	return img;
}
const VIEWS = {};
VIEWS.home = () => {
	const net = h('section', { class: 'card' }, h('p', { class: 'note' }, t('Checking the connection…')));
	const tile = label => { const value = h('div', { class: 'big' }, '—'), sub = h('p', { class: 'note' }), bar = h('i'); return { el: h('section', { class: 'card' }, h('h2', {}, t(label)), value, sub, label === 'CPU' || label === 'Memory' ? h('div', { class: 'bar' }, bar) : ''), value, sub, bar }; };
	const cpu = tile('CPU'), mem = tile('Memory'), temp = tile('Temperature'), up = tile('Uptime'), down = tile('Download'), send = tile('Upload');
	const bars = h('div', { class: 'bars', role: 'img' }), today = h('p', { class: 'note' }), total = h('div', { class: 'big' }, '—');
	const show = text => {
		const p = parts(text), c = (p.cpu || '').trim().split(/\s+/).slice(1).map(Number), all = c.reduce((a, b) => a + b, 0), idle = c[3] + (c[4] || 0), n = (p.net || '').replace(/^.*?:/, '').trim().split(/\s+/).map(Number), now = { all, idle, rx: n[0], tx: n[8], at: Date.now() }, was = S.last;
		if (was && all > was.all) { const use = Math.max(0, Math.min(1, 1 - (idle - was.idle) / (all - was.all))); cpu.value.textContent = Math.round(use * 100) + '%'; cpu.bar.style.transform = 'scaleX(' + use + ')'; }
		if (was && n.length > 8 && now.at > was.at) for (const [el, k] of [[down, 'rx'], [send, 'tx']]) fill(el.value, ltr(speed(Math.max(0, now[k] - was[k]) / ((now.at - was.at) / 1000))));
		if (!was || now.at - was.at > 900) S.last = now;
		const m = (p.mem || '').match(/\d+/g) || [];
		if (m.length > 1) { const used = 1 - m[1] / m[0]; mem.value.textContent = Math.round(used * 100) + '%'; fill(mem.sub, ltr(size((m[0] - m[1]) * 1024) + ' / ' + size(m[0] * 1024))); mem.bar.style.transform = 'scaleX(' + used + ')'; }
		const [u, load] = (p.up || '').split('\n'); if (u) { fill(up.value, ltr(span(parseFloat(u)))); fill(up.sub, t('Load') + ' ', ltr((load || '').split(' ').slice(0, 3).join('  '))); }
		const temps = (p.temp || '').split('\n').filter(Boolean).map(l => l.split('=')).filter(x => Number(x[1])).map(x => [x[0], Math.round(x[1] / 1000)]);
		if (temps.length) { fill(temp.value, ltr(Math.max(...temps.map(x => x[1])) + '°C')); fill(temp.sub, temps.map(x => h('span', { class: 'line' }, ltr(x[0].replace('Wi-Fi ', '') + '  ' + x[1] + '°C')))); }
	};
	const online = text => {
		const s = pairs(text), ms = Math.round(s.ping);
		fill(net, h('div', { class: 'place' }, flag(s.country), h('div', {}, h('p', { class: 'note' }, s.vpn ? [t('Connected with') + ' ', ltr(s.vpn)] : s.ip ? t('Direct, without a VPN') : t('No internet')), h('h2', {}, s.country ? place(s.country) : s.ip ? t('Unknown country') : t('Offline'))),
			h('button', { class: 'btn small', type: 'button', onclick: () => go('vpn') }, t('Change'))),
		h('div', { class: 'facts gap' }, h('div', {}, h('span', {}, t('Your IP')), h('strong', {}, ltr(s.ip || '—'))), h('div', {}, h('span', {}, t('Ping') + ' ', ltr('8.8.8.8')), h('strong', { class: s.ping ? ms < 120 ? 'ok' : 'warm' : 'bad' }, s.ping ? ltr(ms + ' ms') : t('No reply')))));
	};
	const usage = text => {
		const [top, hist = ''] = text.split('--HISTORY--'), s = pairs(top), days = hist.trim().split('\n').map(l => l.split(',')).filter(x => x.length > 2).map(x => [x[0], Number(x[1]) + Number(x[2])]).slice(-29);
		if (s.date) days.push([s.date, Number(s.download) + Number(s.upload)]);
		const max = Math.max(1, ...days.map(x => x[1]));
		fill(total, ltr(size(s.total_recorded))); fill(today, t('Today') + ': ', ltr(size(Number(s.download) + Number(s.upload))));
		fill(bars, days.map(([d, n]) => { const i = h('i', { title: d + '  ' + size(n) }); i.style.transform = 'scaleY(' + Math.max(.02, n / max) + ')'; return i; }));
		bars.setAttribute('aria-label', t('Data used per day, last 30 days') + ', ' + t('most in one day') + ' ' + size(max));
	};
	const reads = [{ script: SCRIPTS.live, every: 3, show }, { script: SCRIPTS.usage, every: 60, show: usage }];
	if (S.has.has('raywrt-online')) reads.unshift({ script: SCRIPTS.online, every: 20, show: online, fail: () => online('') }); else net.hidden = true;
	return { reads, el: h('div', { class: 'stack' }, head(t('Home'), [S.board.model || S.board.hostname || 'RayWRT']), net, h('div', { class: 'tiles' }, down.el, send.el, cpu.el, mem.el), h('div', { class: 'cols' }, temp.el, up.el,
		h('section', { class: 'card wide' }, h('h2', {}, t('Data used')), total, today, bars))) };
};

/* ---------- vpn ---------- */
const KINDS = { wireguard: 'WireGuard', 'wireguard-auto': 'WireGuard through AWG Auto', amneziawg: 'AmneziaWG', openvpn: 'OpenVPN', passwall2: 'Passwall 2' };
const WARN = {
	'awg-killswitch': 'The AWG Auto kill switch is on and also blocks Iranian sites. Switch it off in AWG Auto.', 'passwall-running': 'Passwall 2 is also running and takes the traffic first. Choose it as the VPN, or switch it off.',
	'passwall-fakedns': 'FakeDNS is on in Passwall 2, so Iranian sites cannot be recognised. Switch it off.', 'passwall-iptables': 'Passwall 2 is set to iptables. Iran routing needs its nftables mode.'
};
VIEWS.vpn = () => {
	if (!S.has.has('raywrt-vpn')) return { el: h('div', { class: 'stack' }, head('VPN'), h('section', { class: 'card' }, h('p', {}, t('This router has an older RayWRT. Install RayWRT Glass 1.2 or newer on it to control VPNs from the app.')))) };
	const HELP = LIB + 'raywrt-wireguard-split';
	const state = h('span', { class: 'pill' }, t('Checking')), list = h('div', { class: 'list', role: 'radiogroup', 'aria-label': 'VPN' }), log = h('pre', { class: 'log', role: 'status', hidden: true });
	const iran = h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-label': t('Iran direct routing'), 'aria-checked': 'false' }), iranState = h('span', { class: 'pill' }), facts = h('div', { class: 'facts gap' }), warns = h('div', { class: 'stack' });
	let active = '', moving = '', route = {};
	// Long jobs run on the router; follow their log until they finish.
	const job = async (action, arg, note) => {
		log.hidden = false; log.textContent = note;
		await exec([HELP, action].concat(arg ? [quote(arg)] : []).join(' '));
		for (let i = 0; i < 240; i++) {
			await wait(1500);
			let text; try { text = await Bridge.call('exec', { command: HELP + ' progress', input: '', timeout: 15 }); } catch (e) { if (e.lost) await Bridge.call('reconnect').catch(() => {}); continue; }
			const [top, out = ''] = text.split('--LOG--'), p = pairs(top);
			// Stop hands the running job a new goal, so follow whatever is newest.
			if (out.trim()) { log.textContent = out.trim(); log.scrollTop = log.scrollHeight; }
			if (p.state === 'success') { log.hidden = true; return out.trim().split('\n').pop(); }
			if (p.state === 'failed') throw new Error(out.trim().split('\n').pop() || 'The task failed on the router.');
		}
		throw new Error('This is taking longer than expected. Check again in a minute.');
	};
	const halt = h('button', { class: 'btn danger keep', type: 'button', hidden: true, onclick: () => choose('off', t('OFF')) }, t('Stop and turn off'));
	const choose = async (id, name) => {
		if (id === active && !moving) return;
		const note = id === 'off' ? t('Turning the VPN off…') : t('Switching to') + ' ' + name + '…';
		if (!S.busy) { halt.hidden = id === 'off'; if (id !== 'off') { state.className = 'pill warm'; state.textContent = t('Connecting to') + ' ' + name; } return act(() => job('vpn_select', id, note)); }
		if (id !== 'off') return;
		// Something is still running: OFF goes ahead of it, and the job above reports the result.
		halt.disabled = true; log.hidden = false; log.textContent = note;
		try { await exec(HELP + ' vpn_select off'); halt.hidden = true; } catch (e) { toast(t(e.message), true); }
		halt.disabled = false;
	};
	const more = async x => {
		const auto = x.kind === 'wireguard-auto', plain = x.kind === 'wireguard';
		const pick = await dialog(x.name, h('p', { class: 'note' }, t(KINDS[x.kind])), [[t('Close'), null], [t('Delete'), 'delete', 'danger']].concat(auto || plain ? [[auto ? t('Use normal WireGuard') : t('Use AWG Auto'), 'mode', 'main']] : []));
		if (pick === 'mode') act(() => exec(LIB + 'raywrt-vpn mode ' + quote(x.id) + (auto ? ' plain' : ' auto')));
		if (pick === 'delete' && await ask(t('Delete this VPN?'), x.name, t('Delete'), true)) act(() => exec(LIB + 'raywrt-vpn delete ' + quote(x.id)));
	};
	const show = text => {
		const p = parts(text), top = pairs(p.vpn), items = p.vpn.split('\n').filter(l => l.startsWith('vpn=')).map(l => { const [id, kind, ...n] = l.slice(4).split(','); return { id, kind, name: n.join(',') }; });
		active = top.active; moving = top.switching || ''; route = pairs(p.route);
		const row = (id, name, sub, x) => h('div', { class: 'item' + (id === active ? ' on' : '') }, h('button', { class: 'pick' + (id === 'off' ? ' keep' : ''), type: 'button', role: 'radio', 'aria-checked': String(id === active), onclick: () => choose(id, name) }, h('span', {}, h('strong', {}, name), h('small', {}, sub))),
			x && x.id.startsWith('cfg:') && id !== active ? h('button', { class: 'btn icon more', type: 'button', 'aria-label': t('Options for') + ' ' + name, onclick: () => more(x) }, icon('dots')) : '');
		if (!list.contains(document.activeElement) || S.touched) fill(list, row('off', t('OFF'), t('No VPN. Everything goes out directly.')), items.map(x => row(x.id, x.name, t(KINDS[x.kind] || x.kind), x)));
		const using = items.find(x => x.id === active), wobbly = using && (top.link === 'reconnecting' || top.link === 'direct' || (using.kind === 'wireguard-auto' && top.engine !== 'connected'));
		const goal = moving && moving !== 'off' && items.find(x => x.id === moving);
		halt.hidden = !goal && !wobbly;
		state.className = 'pill ' + (goal ? 'warm' : !using ? '' : wobbly ? 'warm' : 'ok'); state.textContent = goal ? t('Connecting to') + ' ' + goal.name : !using ? t('Off') : wobbly ? t('Reconnecting') : t('On');
		const [label, tone] = { active: ['Active', 'ok'], disabled: ['Off', ''], waiting: ['Waiting, VPN is off', ''], 'needs-attention': ['On, but not working right now', 'warm'] }[route.state] || ['Unknown', 'warm'];
		iranState.className = 'pill ' + tone; iranState.textContent = t(label); iran.setAttribute('aria-checked', String(route.enabled === '1'));
		fill(facts, [['Iranian sites leave by', route.direct_route_device], ['The rest leaves by', route.kind === 'passwall2' && route.state === 'active' ? 'Passwall 2' : route.route_device], ['Iran ranges', route.iran_ipv4_ranges], ['List updated', route.list_updated]].map(([k, v]) => h('div', {}, h('span', {}, t(k)), h('strong', {}, ltr(v || '—')))));
		fill(warns, (route.warnings || '').split(' ').filter(w => WARN[w]).map(w => h('p', { class: 'warm' }, t(WARN[w]))));
	};
	iran.onclick = () => act(async () => { if (route.enabled === '1') return exec(HELP + ' disable'); if (active !== 'off') await exec([HELP, 'configure', quote(route.interface), quote(route.wan_interface || 'wan')].join(' ')); return job('enable', '', t('Starting…')); });

	const host = h('input', { placeholder: 'digikala.com', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', dir: 'ltr', 'aria-label': t('Website or IPv4 address') }), result = h('div', { class: 'stack', role: 'status' });
	const check = async e => {
		e.preventDefault();
		const name = host.value.trim().replace(/^[a-z]+:\/\//i, '').replace(/[/:?#].*$/, '');
		if (!name) return;
		fill(result, t('Checking'));
		try {
			const why = { iran: 'On the Iran list', 'custom-direct': 'Your exception', 'custom-vpn': 'Your exception', default: 'Not on the Iran list' };
			fill(result, (await exec(HELP + ' check ' + quote(name))).split('\n').filter(l => l.startsWith('route=')).map(l => l.slice(6).split(',')).map(([ip, dev, m]) => h('div', { class: 'row' }, h('span', {}, ltr(ip), h('small', { class: 'note' }, ' ' + t(why[m] || m))), h('strong', {}, ltr(dev)))));
		} catch (err) { fill(result, h('span', { class: 'bad', dir: 'auto' }, t(err.message))); }
	};
	const boxes = { direct: h('textarea', { placeholder: '203.0.113.0/24', spellcheck: 'false' }), vpn: h('textarea', { placeholder: '198.51.100.7', spellcheck: 'false' }) };
	const own = h('details', { class: 'card', ontoggle: async () => {
		if (!own.open || own.loaded) return;
		try { const [a, b = ''] = (await exec(SCRIPTS.exceptions)).replace('--DIRECT--\n', '').split('--VPN--\n'); boxes.direct.value = a.trim(); boxes.vpn.value = b.trim(); own.loaded = true; } catch (e) { toast(t(e.message), true); }
	} }, h('summary', {}, t('Your own exceptions')), h('div', { class: 'stack' }, h('p', { class: 'note' }, t('One IPv4 address or range per line. These win over the Iran list.')), h('div', { class: 'two' }, [['direct', 'Always direct'], ['vpn', 'Always VPN']].map(([k, label]) => h('div', { class: 'stack' }, h('label', {}, t(label), boxes[k]),
		h('div', { class: 'acts' }, h('button', { class: 'btn small', type: 'button', onclick: () => act(() => { if (!own.loaded) throw new Error('The saved list has not loaded yet.'); return exec([HELP, 'custom_set', k, quote(boxes[k].value.split(/[\s,]+/).filter(Boolean).join(','))].join(' ')); }) }, t('Save'))))))));

	const nodes = h('div', { class: 'list' }), nodeCard = h('section', { class: 'card stack', hidden: true });
	const importer = (mode, link, name, id) => exec(SCRIPTS.importNode, [mode, link, name, id], { input: NODE_IMPORT, timeout: 240 });
	const showNodes = text => {
		const d = uci(text), keys = Object.keys(d), global = keys.find(k => d[k] === 'global');
		nodeCard.hidden = !global; if (!global) return;
		const id = k => k.slice('passwall2.'.length), current = d[global + '.node'];
		fill(nodes, keys.filter(k => d[k] === 'nodes').map(k => { const name = d[k + '.remarks'] || id(k), on = id(k) === current; return h('div', { class: 'item' + (on ? ' on' : '') }, h('button', { class: 'pick', type: 'button', role: 'radio', 'aria-checked': String(on), onclick: () => on || act(() => exec(SCRIPTS.setNode, [id(k)], { timeout: 60 })) }, h('span', {}, h('strong', {}, name), h('small', {}, ltr(d[k + '.address'] || '—')))),
			on ? '' : h('button', { class: 'btn icon more', type: 'button', 'aria-label': t('Delete') + ' ' + name, onclick: async () => { if (await ask(t('Delete this node?'), name, t('Delete'), true)) act(() => importer('delete', '', '', id(k))); } }, icon('dots'))); }),
		keys.filter(k => d[k] === 'subscribe_list').map(k => h('div', { class: 'item' }, h('div', { class: 'dev' }, h('strong', {}, d[k + '.remark'] || id(k)), h('small', {}, t('Subscription'))), h('button', { class: 'btn small', type: 'button', onclick: () => act(() => importer('update', '', '', id(k))) }, t('Update')))));
		if (!nodes.childNodes.length) fill(nodes, h('p', { class: 'note' }, t('No nodes yet.')));
	};
	const addNode = async () => {
		const link = h('textarea', { spellcheck: 'false', placeholder: 'vless://…' }), name = h('input', { maxlength: 80 }), sub = h('input', { type: 'checkbox' });
		const kind = h('select', {}, h('option', { value: 'node' }, t('One node link')), h('option', { value: 'subscription' }, t('Subscription address')));
		if (!await dialog(t('Add a Passwall 2 node'), h('div', { class: 'form' }, h('label', {}, t('Type'), kind), h('label', {}, t('Link'), link), h('label', {}, t('Name (optional)'), name)), [[t('Cancel'), false], [t('Add'), true, 'main']])) return;
		act(() => {
			const l = link.value.trim();
			if (!l || /\s/.test(l) || l.length > 16384) throw new Error('Paste one complete link without spaces.');
			if (kind.value === 'subscription' ? !/^https?:\/\/[^/]+/i.test(l) : !/^(ss|ssr|vmess|vless|trojan|hysteria|hysteria2|hy2|tuic|socks|socks5|http|https|naive\+https):\/\/.+/i.test(l)) throw new Error('This link type is not supported.');
			return importer(kind.value, l, name.value.trim(), '');
		});
	};
	add(nodeCard, [h('div', { class: 'row' }, h('h2', {}, t('Passwall 2 nodes')), h('button', { class: 'btn small', type: 'button', onclick: addNode }, t('Add'))), nodes]);
	return { reads: [{ script: SCRIPTS.vpn, every: 10, show }, { script: SCRIPTS.passwall, every: 60, show: showNodes }], el: h('div', { class: 'stack' }, head('VPN', t('For every device on your network'), h('button', { class: 'btn main', type: 'button', onclick: addVpn }, t('Add VPN'))),
		h('section', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, t('Choose a VPN')), state), list, log, halt),
		h('section', { class: 'card stack' }, h('div', { class: 'row' }, h('div', {}, h('h2', {}, t('Iran direct routing')), iranState), iran), h('p', { class: 'note' }, t('Iranian sites open without the VPN, everything else goes through it.')), facts, warns, h('div', { class: 'acts' }, h('button', { class: 'btn small', type: 'button', onclick: () => act(() => job('refresh', '', t('Downloading the Iran list…'))) }, t('Update Iran list')))),
		h('section', { class: 'card stack' }, h('h2', {}, t('Which way does a site go?')), h('form', { class: 'row', onsubmit: check }, host, h('button', { class: 'btn' }, t('Check'))), result), nodeCard, own) };
};
async function addVpn() {
	const name = h('input', { maxlength: 40, autocomplete: 'off', placeholder: 'Proton Netherlands' }), conf = h('textarea', { spellcheck: 'false', placeholder: '[Interface]\nPrivateKey = …' }), user = h('input', { autocomplete: 'off', autocapitalize: 'off', dir: 'ltr' }), pass = h('input', { type: 'password', autocomplete: 'off', dir: 'ltr' });
	const mode = h('select', {}, h('option', { value: 'plain' }, t('Normal WireGuard')), h('option', { value: 'auto' }, t('AWG Auto, to get past blocking')));
	const modeBox = h('label', {}, t('WireGuard connects with'), mode), loginBox = h('div', { class: 'two', hidden: true }, h('label', {}, t('OpenVPN username'), user), h('label', {}, t('OpenVPN password'), pass));
	let needs = false;
	const sniff = () => {
		const s = conf.value, open = /^\s*(client|remote\s.*|<ca>|<connection>)\s*$/im.test(s);
		needs = open && /^\s*auth-user-pass\b/im.test(s) && !/<auth-user-pass>/i.test(s);
		modeBox.hidden = open; loginBox.hidden = !needs;
	};
	conf.addEventListener('input', sniff);
	const file = h('input', { type: 'file', onchange: async () => {
		const f = file.files[0]; if (!f) return;
		if (f.size > 50000) { toast(t('That file is too large to be a VPN config.'), true); file.value = ''; return; }
		conf.value = await f.text(); if (!name.value) name.value = f.name.replace(/\.(conf|ovpn|txt)$/i, '').replace(/[^A-Za-z0-9 ._-]/g, ' ').trim().slice(0, 40); sniff();
	} });
	const body = h('div', { class: 'form' }, h('p', { class: 'note' }, t('Works with WireGuard, AmneziaWG and OpenVPN files.')), h('label', {}, t('Config file'), file), h('label', {}, t('Or paste the config'), conf), h('label', {}, t('Name'), name), modeBox, loginBox);
	// A rejected file reopens the form with everything still filled in.
	for (;;) {
		if (!await dialog(t('Add a VPN'), body, [[t('Cancel'), false], [t('Add'), true, 'main']])) return;
		const text = conf.value.trim();
		const good = await act(() => {
			if (!text) throw new Error('Choose a file or paste a config first.');
			if (needs && (!user.value || !pass.value)) throw new Error('This VPN needs a username and password.');
			return exec(SCRIPTS.addVpn, [name.value.trim(), mode.value], { input: text + '\n' + (needs ? '<auth-user-pass>\n' + user.value + '\n' + pass.value + '\n</auth-user-pass>\n' : '') });
		});
		if (good) return;
	}
}

/* ---------- wi-fi ---------- */
VIEWS.wifi = () => {
	const box = h('div', { class: 'cols' }, h('p', { class: 'note' }, t('Reading Wi-Fi…')));
	const off = v => /^(1|true|yes|on)$/.test(v || '');
	let shown = '';
	const show = text => {
		const p = parts(text), d = uci(p.uci), live = json(p.state);
		const nets = Object.keys(d).filter(k => d[k] === 'wifi-iface' && d[k + '.mode'] === 'ap').map(id => {
			const dev = d[id + '.device'], radio = 'wireless.' + dev, b = d[radio + '.band'], r = live[dev] || {};
			return { id, radio, band: b === '2g' ? '2.4 GHz' : b === '5g' ? '5 GHz' : b === '6g' ? '6 GHz' : '?', ssid: d[id + '.ssid'] || '', key: d[id + '.key'] || '', enc: d[id + '.encryption'] || 'none', on: !off(d[radio + '.disabled']) && !off(d[id + '.disabled']), up: !!r.up, channel: d[radio + '.channel'] };
		});
		// Do not redraw while someone may be typing.
		const mark = JSON.stringify(nets); if (mark === shown) return; shown = mark;
		fill(box, nets.length ? nets.map(card) : h('p', { class: 'note' }, t('No Wi-Fi networks found.')));
	};
	const card = w => {
		const ssid = h('input', { value: w.ssid, dir: 'auto', autocomplete: 'off' }), key = h('input', { type: 'password', value: w.key, dir: 'ltr', autocomplete: 'off' }), known = ['sae-mixed', 'psk2', 'sae'];
		const enc = h('select', {}, [['sae-mixed', 'WPA2 + WPA3'], ['psk2', 'WPA2'], ['sae', 'WPA3']].concat(known.includes(w.enc) ? [] : [[w.enc, w.enc]]).map(([v, l]) => h('option', { value: v, selected: v === w.enc }, l)));
		const reveal = h('button', { class: 'btn small', type: 'button', onclick: () => { const hidden = key.type === 'password'; key.type = hidden ? 'text' : 'password'; reveal.textContent = hidden ? t('Hide') : t('Show'); } }, t('Show'));
		const save = async e => {
			e.preventDefault();
			const bytes = new TextEncoder().encode(ssid.value).length;
			if (bytes < 1 || bytes > 32) return toast(t('The Wi-Fi name must be 1 to 32 characters long.'), true);
			if (enc.value !== 'none' && !/^[\x20-\x7e]{8,63}$/.test(key.value)) return toast(t('The Wi-Fi password must be 8 to 63 English characters.'), true);
			if (!await ask(t('Save Wi-Fi changes?'), t('Wi-Fi restarts. If you change the name or password, reconnect your devices with the new one.'), t('Save'))) return;
			act(async () => { await exec(SCRIPTS.saveWifi, [w.id, enc.value], { input: ssid.value + '\n' + (key.value === w.key ? '' : key.value) + '\n' }); shown = ''; }, t('Wi-Fi saved.'));
		};
		const flip = async () => { if (await ask((w.on ? t('Turn off') : t('Turn on')) + ' ' + w.band + '?', t('Devices on this Wi-Fi may disconnect, including this one.'), w.on ? t('Turn off') : t('Turn on'), w.on)) act(async () => { await exec(SCRIPTS.toggleWifi, [w.radio, w.id, w.on ? 'off' : 'on']); shown = ''; }, t('Wi-Fi saved.')); };
		return h('form', { class: 'card form', onsubmit: save }, h('div', { class: 'row' }, h('div', {}, h('h2', {}, ltr(w.band)), h('span', { class: 'pill ' + (w.on ? w.up ? 'ok' : 'warm' : '') }, w.on ? w.up ? t('On') : t('Starting') : t('Off'))), h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-checked': String(w.on), 'aria-label': w.band, onclick: flip })),
			h('label', {}, t('Wi-Fi name'), ssid), h('label', {}, t('Wi-Fi password'), h('div', { class: 'row' }, key, reveal)), h('label', {}, t('Security'), enc), h('div', { class: 'acts' }, h('button', { class: 'btn main' }, t('Save'))));
	};
	return { reads: [{ script: SCRIPTS.wifi, every: 10, show }], el: h('div', { class: 'stack' }, head('Wi-Fi', t('Name, password and signal of your networks')), box) };
};

/* ---------- devices ---------- */
VIEWS.devices = () => {
	const list = h('div', { class: 'list' }, h('p', { class: 'note' }, t('Reading devices…'))), count = h('span', {}, ''), can = S.has.has('raywrt-device-block');
	const show = text => {
		const p = parts(text), dev = {}, get = m => dev[m = m.toUpperCase()] || (dev[m] = { mac: m, name: '', ip: '', usage: 0 }), bands = {};
		for (const r of Object.values(json(p.radio))) for (const i of r.interfaces || []) bands[i.ifname] = { '2g': '2.4 GHz', '5g': '5 GHz', '6g': '6 GHz' }[(r.config || {}).band] || 'Wi-Fi';
		for (const l of json(p.leases).dhcp_leases || []) Object.assign(get(l.macaddr), { name: l.hostname || '', ip: l.ipaddr });
		for (const l of (p.neigh || '').split('\n')) { const m = l.match(/^(\S+) .*lladdr (\S+) (\S+)/); if (m) { const x = get(m[2]); x.ip = x.ip || m[1]; if (/REACHABLE|DELAY|PROBE/.test(m[3])) x.on = true; } }
		for (const [m, x] of Object.entries(json(p.hints))) if (dev[m.toUpperCase()] && !get(m).name && x.name) get(m).name = x.name;
		for (const k of Object.keys(p).filter(k => k.startsWith('assoc '))) for (const a of json(p[k]).results || []) Object.assign(get(a.mac), { on: true, band: bands[k.slice(6)] || 'Wi-Fi', signal: a.signal });
		for (const l of (p.usage || '').split('--HISTORY--')[0].split('\n')) { const [m, a, b] = l.split(','); if (b !== undefined && dev[m.toUpperCase()]) get(m).usage = Number(a) + Number(b); }
		for (const m of (p.blocked || '').split('\n').filter(Boolean)) get(m).blocked = true;
		const all = Object.values(dev).sort((a, b) => !!b.on - !!a.on || b.usage - a.usage);
		count.textContent = all.filter(x => x.on).length + ' ' + t('online');
		fill(list, all.map(x => { const name = x.name || t('Unknown device'); return h('div', { class: 'item' }, h('div', { class: 'dev' }, h('strong', {}, ltr(name)),
			h('small', {}, h('span', { class: x.blocked ? 'bad' : x.on ? 'ok' : '' }, x.blocked ? t('Internet paused') : x.on ? t('Online') : t('Offline')), x.band ? [' · ', ltr(x.band), ' · ', t(x.signal > -60 ? 'Strong signal' : x.signal > -74 ? 'Good signal' : 'Weak signal')] : '', ' · ', t('Today') + ' ', ltr(size(x.usage))), h('small', {}, ltr((x.ip || '—') + '   ' + x.mac))),
			can ? h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-checked': String(!x.blocked), 'aria-label': t('Internet for') + ' ' + name, onclick: () => pause(x, name) }) : ''); }));
	};
	const pause = async (x, name) => { if (x.blocked || await ask(t('Pause internet for this device?'), name + ' — ' + t('If this is the device you are using now, you will still reach the router but not the internet.'), t('Pause'), true)) act(() => exec(LIB + 'raywrt-device-block ' + (x.blocked ? 'allow ' : 'block ') + quote(x.mac))); };
	return { reads: [{ script: SCRIPTS.devices, every: 12, show }], el: h('div', { class: 'stack' }, head(t('Devices'), count), can ? h('p', { class: 'note pad' }, t('Use the switch to pause internet for a device.')) : '', list) };
};

/* ---------- tools ---------- */
async function setPassword() {
	const a = h('input', { type: 'password', autocomplete: 'off', dir: 'ltr' }), b = h('input', { type: 'password', autocomplete: 'off', dir: 'ltr' });
	if (!await dialog(t('Router password'), h('div', { class: 'form' }, h('p', { class: 'note' }, t('This password is for the web panel, SSH and this app. Keep it somewhere safe.')), h('label', {}, t('New password'), a), h('label', {}, t('Repeat password'), b)), [[t('Cancel'), false], [t('Save'), true, 'main']])) return;
	if (a.value.length < 8 || /[^\x20-\x7e]/.test(a.value)) return toast(t('Use at least 8 English characters.'), true);
	if (a.value !== b.value) return toast(t('The two passwords are not the same.'), true);
	if (await act(async () => { await exec(SCRIPTS.password, [], { shell: true, input: a.value + '\n' + a.value + '\n' }); await Bridge.call('password', { password: a.value }); S.open = false; }, t('The router password is set.'))) go(S.page);
}
const GAMES = { openwrt: 'OpenWrt', wow: 'World of Warcraft', league_euw: 'League of Legends EUW', league_eune: 'League of Legends EUNE', tarkov: 'Escape from Tarkov', wot: 'World of Tanks', fortnite_de: 'Fortnite Germany', fortnite_fr: 'Fortnite France', fortnite_gb: 'Fortnite UK', pubg: 'PUBG' };
const DNS = [['1.1.1.1 1.0.0.1', 'Cloudflare'], ['8.8.8.8 8.8.4.4', 'Google'], ['9.9.9.9 149.112.112.112', 'Quad9'], ['94.140.14.14 94.140.15.15', 'AdGuard'], ['178.22.122.100 185.51.200.2', 'Shecan']];
// Iranian servers collected from public lists; many answer only inside their own provider's network.
const IRAN_DNS = [['Shecan', '178.22.122.100 185.51.200.2'], ['Shecan Pro', '178.22.122.101 185.51.200.1'], ['Electro', '78.157.42.100 78.157.42.101'], ['Begzar', '185.55.226.26 185.55.225.25 185.55.224.24 185.55.226.25'], ['403.online', '10.202.10.202 10.202.10.102'], ['Radar Game', '10.202.10.10 10.202.10.11'], ['HostIran', '172.29.0.100 172.29.2.100'], ['Shelter', '78.157.60.6 78.157.60.242'], ['Level 15', '185.105.238.167 185.105.239.167'], ['DynX', '10.70.95.150 10.70.95.162 193.24.103.1 193.24.103.2'], ['Vanilla', '10.139.177.21 10.139.177.22 10.202.10.100 10.202.10.101'], ['3dns', '77.77.77.77 77.77.77.78'], ['NobarCloud', '78.110.120.200 78.110.120.220'], ['DNS Pro', '87.107.110.109 87.107.110.110 80.244.11.244'], ['Bertina', '193.186.32.32'], ['Derak Cloud', '193.151.128.100 193.151.128.200'], ['Faradadeh', '81.91.144.116'], ['Amirkabir', '185.51.200.4'], ['Pishgaman', '5.202.100.100 5.202.100.101'], ['Toloe Rayaneh', '185.243.50.1 185.243.50.30'], ['Asiatech', '185.98.113.113 185.98.114.114'], ['Fanava', '95.38.15.205'], ['IPM', '194.225.152.10 194.225.152.12 194.225.152.13'], ['Shatel', '85.15.1.14 85.15.1.15 94.182.39.201 94.182.39.228 94.182.39.238'], ['TIC', '2.189.44.44 2.189.1.1 2.188.21.90 2.188.21.100 2.188.21.120 2.188.21.130 2.188.21.131 2.188.21.132 2.188.21.190 2.188.21.230 2.188.21.240'], ['DCI', '217.218.155.155 217.218.127.127'], ['Mokhaberat', '5.200.200.200 217.219.72.194 2.185.239.133 2.185.239.134 2.185.239.135 2.185.239.136 2.185.239.137 2.185.239.138 2.185.239.139']].flatMap(([name, ips]) => ips.split(' ').map(ip => ({ name, ip })));
function dnsCard() {
	const ip = () => h('input', { dir: 'ltr', autocomplete: 'off', inputmode: 'decimal', maxlength: 15 }), a = ip(), b = ip(), now = h('p', { class: 'note' }), warn = h('p', { class: 'note warm', hidden: true }, t('Passwall 2 manages DNS while it is on. Turn it off first.'));
	const own = h('div', { class: 'two', hidden: true }, h('label', {}, t('First server'), a), h('label', {}, t('Second server (optional)'), b));
	const pick = h('select', { 'aria-label': 'DNS', onchange: () => { own.hidden = pick.value !== 'own'; } }, [['default', t('Router default')], ...DNS.map(([v, n]) => [v, (n === 'AdGuard' ? t('AdGuard, blocks ads') : n === 'Shecan' ? t('Shecan, for sites closed to Iran') : n) + ' — ' + v.split(' ')[0]]), ['own', t('Custom')]].map(([v, l]) => h('option', { value: v }, l)));
	const valid = v => { const m = v.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/); return m && m.slice(1).every(x => Number(x) < 256 && String(Number(x)) === x) && ![0, 127].includes(Number(m[1])) && Number(m[1]) < 224 && v !== S.host; };
	let shown;
	const show = text => {
		const s = pairs(text); warn.hidden = s.passwall !== '1';
		fill(now, t('In use now') + ': ', ltr(s.set || s.now || '—'));
		// Do not change the choice while someone is editing it.
		if (shown === s.set) return; shown = s.set;
		pick.value = !s.set ? 'default' : DNS.some(x => x[0] === s.set) ? s.set : 'own'; own.hidden = pick.value !== 'own';
		if (!own.hidden) [a.value, b.value = ''] = s.set.split(' ');
	};
	const tested = {}, chosen = [], rows = h('div', { class: 'list dnslist' }), sum = h('p', { class: 'note' }, t('Choose one or two servers that work, then use them.'));
	const servers = DNS.filter(x => x[1] !== 'Shecan').flatMap(([v, name]) => v.split(' ').map(ip => ({ name, ip, world: true }))).concat(IRAN_DNS);
	const use = h('button', { class: 'btn main', type: 'button', hidden: true, onclick: () => apply(chosen.slice()) }, t('Use selected'));
	const draw = () => {
		const rank = x => { const r = tested[x.ip]; return !r ? 1e6 : r.ms === '' ? 1e7 : Number(r.ms); };
		use.hidden = !chosen.length;
		fill(rows, servers.slice().sort((x, y) => rank(x) - rank(y)).map(x => {
			const r = tested[x.ip], ok = r && r.ms !== '';
			return h('div', { class: 'item' }, h('button', { class: 'pick', type: 'button', role: 'checkbox', 'aria-checked': String(chosen.includes(x.ip)), onclick: () => { const i = chosen.indexOf(x.ip); if (i >= 0) chosen.splice(i, 1); else { if (chosen.length > 1) chosen.shift(); chosen.push(x.ip); } draw(); } },
				h('span', {}, h('strong', {}, ltr(x.name + '  ' + x.ip)), h('small', {}, !r ? t('Not tested') : !ok ? h('span', { class: 'bad' }, t('No reply')) : [h('span', { class: Number(r.ms) < 100 ? 'ok' : 'warm' }, t('Works') + ' ', ltr(r.ms + ' ms')), ' · ', t('Ping') + ' ', r.ping ? ltr(Math.round(r.ping) + ' ms') : t('closed'), r.filtered ? [' · ', h('span', { class: 'warm' }, t('Filtered'))] : '']))));
		}));
	};
	const testAll = () => act(async () => {
		for (const k in tested) delete tested[k];
		const left = servers.map(x => x.ip), total = left.length;
		while (left.length) {
			fill(sum, t('Testing…') + ' ', ltr((total - left.length) + ' / ' + total));
			for (const l of (await exec(SCRIPTS.testDns, left.splice(0, 16), { timeout: 40 })).trim().split('\n')) { const [ip, ms, filtered, ping] = l.split('|'); if (ping !== undefined) tested[ip] = { ms, filtered, ping }; }
			draw(); rows.querySelectorAll('button').forEach(b => { b.disabled = true; });
		}
		fill(sum, t('Working now') + ': ', ltr(servers.filter(x => tested[x.ip] && tested[x.ip].ms !== '').length + ' / ' + total));
	}, false);
	draw();
	const list = h('section', { class: 'card stack', hidden: true }, h('h2', {}, t('Iranian and world DNS servers')), sum, h('div', { class: 'acts' }, h('button', { class: 'btn', type: 'button', onclick: testAll }, t('Test all')), use), rows, h('p', { class: 'note' }, t('“Filtered” means blocked sites do not open with that server, even when the VPN is on. Some servers only answer inside their own provider.')));
	const apply = servers => act(async () => { toast(t('Testing and saving the DNS…')); await exec(SCRIPTS.setDns, servers, { timeout: 60 }); }, t('DNS is set for the whole network.'));
	const save = e => {
		e.preventDefault();
		const wanted = pick.value === 'own' ? [a.value.trim(), b.value.trim()].filter((x, i, all) => x && all.indexOf(x) === i) : pick.value.split(' ');
		if (pick.value === 'own' && (!wanted.length || !wanted.every(valid))) return toast(t('Enter a DNS address such as 1.1.1.1.'), true);
		apply(wanted);
	};
	return { read: { script: SCRIPTS.dns, every: 30, show }, el: h('div', { class: 'stack' }, h('form', { class: 'card form', onsubmit: save }, h('h2', {}, 'DNS'), h('p', { class: 'note' }, t('Used by every device on the router, except devices or browsers with their own DNS.')), now, warn, pick, own, h('div', { class: 'acts' }, h('button', { class: 'btn main' }, t('Save')), h('button', { class: 'btn', type: 'button', onclick: () => { list.hidden = !list.hidden; } }, t('Server list and test')))), list) };
}
VIEWS.tools = () => {
	const dns = dnsCard();
	const results = h('div', { class: 'list' }), log = h('pre', { class: 'log tall', hidden: true });
	const ping = () => act(async () => {
		fill(results, h('p', { class: 'note' }, t('Testing 15 servers…')));
		const rows = (await exec(SCRIPTS.ping, [], { timeout: 60 })).trim().split('\n').map(l => l.split('|')).filter(x => x.length >= 6);
		fill(results, rows.map(x => { const ms = x[1] === 'ok' ? Number(x[3]) : NaN; return h('div', { class: 'row' }, h('span', {}, ltr((GAMES[x[0]] || GAMES[x[0].replace(/\d+$/, '')] || x[0]) + (/\d$/.test(x[0]) ? ' ' + x[0].match(/\d+$/)[0] : ''))), h('strong', { class: isNaN(ms) ? 'bad' : ms < 90 ? 'ok' : 'warm' }, isNaN(ms) ? t('No reply') : ltr(ms.toFixed(0) + ' ms' + (Number(x[5]) ? '  ' + x[5] + '% loss' : '')))); }));
	}, false);
	const restart = (label, text, script, done) => h('button', { class: 'btn', type: 'button', onclick: async () => { if (await ask(t(label) + '?', t(text), t(label), true)) act(async () => { await exec(script, [], { shell: true, timeout: 40 }); }, t(done)); } }, t(label));
	const theme = h('select', { 'aria-label': t('Appearance'), onchange: () => { pref.set('theme', theme.value); applyTheme(); } }, [['', 'Same as device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => h('option', { value: v, selected: v === (pref.get('theme') || '') }, t(l))));
	const logButton = h('button', { class: 'btn', type: 'button', onclick: async () => { if (!log.hidden) { log.hidden = true; logButton.textContent = t('Show log'); return; } try { log.textContent = await exec(SCRIPTS.log); log.hidden = false; log.scrollTop = log.scrollHeight; logButton.textContent = t('Hide log'); } catch (e) { toast(t(e.message), true); } } }, t('Show log'));
	const web = 'http://' + (S.host.includes(':') ? '[' + S.host + ']' : S.host) + '/', b = S.board;
	return { reads: [dns.read], el: h('div', { class: 'stack' }, head(t('Tools')), h('div', { class: 'cols' },
		h('div', { class: 'stack' }, h('section', { class: 'card stack' }, h('h2', {}, t('Game server ping')), h('p', { class: 'note' }, t('Measured from the router, through the VPN you use now.')), h('div', { class: 'acts' }, h('button', { class: 'btn main', type: 'button', onclick: ping }, t('Run test'))), results), dns.el),
		h('div', { class: 'stack' }, h('section', { class: 'card stack' }, h('h2', {}, t('Restart')), h('div', { class: 'acts' }, restart('Restart Wi-Fi', 'All Wi-Fi devices disconnect for a few seconds.', SCRIPTS.restartWifi, 'Wi-Fi is restarting.'), restart('Restart internet', 'The internet is off for a few seconds.', SCRIPTS.restartWan, 'The internet connection was restarted.'), restart('Restart router', 'Everything disconnects for about two minutes.', SCRIPTS.reboot, 'The router is restarting.'))),
			h('section', { class: 'card stack' }, h('h2', {}, t('Router')), h('div', { class: 'facts' }, [['Model', b.model], ['System', (b.release || {}).description], ['Address', S.host]].map(([k, v]) => h('div', {}, h('span', {}, t(k)), h('strong', {}, ltr(v || '—'))))), h('div', { class: 'acts' }, h('button', { class: 'btn', type: 'button', onclick: () => Bridge.call('open', { url: web }) }, t('Open web panel')), h('button', { class: 'btn', type: 'button', onclick: setPassword }, t('Router password')), h('button', { class: 'btn danger', type: 'button', onclick: leave }, t('Disconnect')))),
			h('section', { class: 'card stack' }, h('h2', {}, t('Backup and firmware')), S.native.files ? h('p', { class: 'note' }, t('A backup contains your passwords and VPN keys. Keep it private.')) : '', h('div', { class: 'acts' },
				S.native.files ? [[ 'Save backup', saveBackup ], [ 'Restore backup', restoreBackup ], [ 'Update firmware', updateFirmware ]].map(([label, run]) => h('button', { class: 'btn', type: 'button', onclick: () => Promise.resolve(run()).catch(e => toast(t(e.message), true)) }, t(label))) : '', h('button', { class: 'btn danger', type: 'button', onclick: factoryReset }, t('Factory reset')))),
			h('section', { class: 'card stack' }, h('h2', {}, t('App')), h('label', {}, t('Appearance'), theme), h('div', { class: 'acts' }, langButton(), S.native.updates ? h('button', { class: 'btn small', type: 'button', onclick: () => act(async () => { if (!await checkUpdate(true)) return 'You have the latest version.'; }) }, t('Check for updates')) : '', h('button', { class: 'btn small', type: 'button', onclick: () => Bridge.call('open', { url: 'https://github.com/Heygoodbye/RayWRT' }) }, 'GitHub')), h('p', { class: 'note' }, ltr('RayWRT ' + (S.version || '') + ' · Heygoodbye'))))),
		h('section', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, t('System log')), logButton), log)) };
};

/* ---------- backup, firmware and factory reset ---------- */
// The router restarts with settings this app may not know, so sign in again.
function restarted(text) { leave(); dialog(t('The router is restarting'), h('p', { class: 'note' }, t(text)), [[t('OK'), true, 'main']]); }
async function saveBackup() { return act(async () => { toast(t('Making the backup…')); const name = await Bridge.call('backup-save'); return name ? t('Backup saved:') + ' ' + name : ''; }); }
// Sends the chosen file to /tmp and returns what the check script says about it.
async function inspect(kind, name, script) {
	const [file] = await Bridge.call('files-pick', { kind });
	if (!file) return null;
	let info = null;
	await act(async () => {
		toast(t('Checking the file on the router…'));
		await Bridge.call('file-send', { file: file.file, folder: '/tmp', name, replace: true });
		try { info = { file, text: await exec(script, [], { shell: true, timeout: 90 }) }; }
		catch (e) { await exec(SCRIPTS.cleanUploads).catch(() => {}); throw e; }
	}, false);
	document.querySelectorAll('.toast:not(.bad)').forEach(x => x.remove());
	return info;
}
const cleanUploads = () => exec(SCRIPTS.cleanUploads).catch(() => {});
async function restoreBackup() {
	if (sending) return toast(t('Wait until the current task is finished.'), true);
	const got = await inspect('backup', 'raywrt-restore.tar.gz', SCRIPTS.backupCheck);
	if (!got) return;
	const yes = await dialog(t('Restore this backup?'), h('div', { class: 'stack' }, h('p', {}, ltr(got.file.name)), h('p', { class: 'note' }, t('Files in this backup:') + ' ', ltr(got.text.trim())),
		h('p', { class: 'note' }, t('It replaces the settings, Wi-Fi names, VPNs and router password with the ones in the backup, then the router restarts.')), h('p', { class: 'note' }, t('Save a backup of the current settings first, so you can go back.'))),
		[[t('Cancel'), ''], [t('Save backup first'), 'save'], [t('Restore'), 'go', 'danger']]);
	if (yes === 'save') { await cleanUploads(); await saveBackup(); return; }
	if (yes !== 'go') return cleanUploads();
	if (await act(() => exec(SCRIPTS.backupRestore, [], { shell: true, timeout: 60 }), false)) restarted('Wait about two minutes, then connect with the address and password from the backup.');
}
async function updateFirmware() {
	if (sending) return toast(t('Wait until the current task is finished.'), true);
	const got = await inspect('firmware', 'raywrt-firmware.bin', SCRIPTS.firmwareCheck);
	if (!got) return;
	const p = pairs(got.text), can = p.keep !== 'false', keep = h('input', { type: 'checkbox', checked: can, disabled: !can });
	const yes = await dialog(t('Install this firmware?'), h('div', { class: 'stack' }, h('p', {}, ltr(got.file.name)),
		h('div', { class: 'facts' }, h('div', {}, h('span', {}, t('Installed now')), h('strong', {}, ltr(p.now || '—'))), h('div', {}, h('span', {}, t('This file')), h('strong', {}, ltr(p.new || '—')))),
		h('label', { class: 'tick' }, keep, h('span', {}, t('Keep my settings'))), can ? '' : h('p', { class: 'warm' }, t('This firmware cannot keep the settings.')),
		h('p', { class: 'note' }, t('The file fits this router. Packages added later, such as AmneziaWG, and the RayWRT Glass panel must be installed again afterwards.')), h('p', { class: 'warm' }, t('Do not unplug the router until it is back. It takes about five minutes.'))),
		[[t('Cancel'), ''], [t('Save backup first'), 'save'], [t('Install firmware'), 'go', 'danger']]);
	if (yes === 'save') { await cleanUploads(); await saveBackup(); return; }
	if (yes !== 'go') return cleanUploads();
	const kept = keep.checked;
	if (await act(() => exec(SCRIPTS.firmwareInstall, [kept ? 'keep' : 'clean'], { timeout: 30 }), false)) restarted(kept ? 'The firmware is being installed. Do not unplug the router. Connect again in about five minutes.' : 'The firmware is being installed without your settings. Do not unplug the router. Connect again in about five minutes, usually at 192.168.1.1 without a password.');
}
async function factoryReset() {
	const word = h('input', { dir: 'ltr', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'characters' });
	const native = S.native.files, yes = await dialog(t('Reset the router to factory settings?'), h('div', { class: 'stack form' }, h('p', { class: 'note' }, t('This deletes all settings, VPNs, Wi-Fi names, passwords and added packages. It cannot be undone without a backup.')), h('label', {}, t('Type RESET to confirm'), word)),
		[[t('Cancel'), ''], ...(native ? [[t('Save backup first'), 'save']] : []), [t('Factory reset'), 'go', 'danger']]);
	if (yes === 'save') return saveBackup();
	if (yes !== 'go') return;
	if (word.value.trim().toUpperCase() !== 'RESET') return toast(t('Nothing was reset. Type RESET to confirm.'), true);
	if (await act(() => exec(SCRIPTS.factoryReset, [], { shell: true, timeout: 20 }), false)) restarted('Everything is being reset. Connect again in about three minutes, usually at 192.168.1.1 without a password, over cable or the default Wi-Fi name.');
}

/* ---------- terminal and file sending (Windows only) ---------- */
let term; // kept while other pages are open, so a running command goes on
function dropTerminal() { if (term) { term.view.dispose(); term = null; Bridge.call('shell-close').catch(() => {}); } }
async function makeTerminal(box) {
	if (!document.querySelector('link[href="xterm/xterm.css"]')) document.head.append(h('link', { rel: 'stylesheet', href: 'xterm/xterm.css' }));
	const [{ Terminal }, { FitAddon }] = await Promise.all([import('./xterm/xterm.js'), import('./xterm/addon-fit.js')]);
	if (term || !S.connected) return;
	const view = new Terminal({ fontFamily: '"Cascadia Mono",Consolas,monospace', fontSize: 14, cursorBlink: true, scrollback: 5000, allowTransparency: true, theme: { background: '#0a0e18', foreground: '#e8ecf5', cursor: '#5fb0ff', selectionBackground: '#2c5c93' } });
	const fit = new FitAddon(), mine = term = { view, fit, el: h('div', { class: 'xt' }), open: false };
	view.loadAddon(fit); box.append(mine.el); view.open(mine.el); fit.fit();
	mine.start = async () => {
		if (mine.open) return;
		mine.open = true;
		try { await Bridge.call('shell-open', { cols: view.cols, rows: view.rows }); }
		catch (e) { mine.open = false; view.write('\r\n' + t(e.message) + '\r\n' + t('Press Enter to open the terminal again.') + '\r\n'); }
	};
	view.onData(text => { if (mine.open) Bridge.call('shell-write', { text }).catch(() => {}); else if (text === '\r') mine.start(); });
	view.onResize(({ cols, rows }) => { if (mine.open) Bridge.call('shell-size', { cols, rows }).catch(() => {}); });
	// Ctrl+C copies while text is selected and interrupts otherwise, as in Windows Terminal.
	view.attachCustomKeyEventHandler(e => {
		if (e.type !== 'keydown' || !e.ctrlKey || e.altKey) return true;
		if (e.code === 'KeyC' && (e.shiftKey || view.hasSelection())) { document.execCommand('copy'); view.clearSelection(); e.preventDefault(); return false; }
		return e.code !== 'KeyV';
	});
	new ResizeObserver(() => { if (mine.el.offsetWidth) fit.fit(); }).observe(mine.el);
	mine.start(); view.focus();
}
Bridge.on('shell', m => {
	if (!term) return;
	if (m.ended) { term.open = false; term.view.write('\r\n\x1b[90m' + t('The terminal was closed.') + ' ' + t('Press Enter to open the terminal again.') + '\x1b[0m\r\n'); return; }
	term.view.write(Uint8Array.from(atob(m.data), c => c.charCodeAt(0)), () => Bridge.call('shell-drawn').catch(() => {}));
});

const sends = []; // newest first; stays while other pages are open
let sending = false;
async function sendFiles(files, folder) {
	if (!files.length) return;
	if (!folder.startsWith('/')) return toast(t('The folder on the router must start with /.'), true);
	for (const f of files) sends.unshift({ ...f, folder, state: 'waiting', sent: 0 });
	drawSends();
	if (sending) return;
	sending = true;
	for (let f; (f = sends.filter(x => x.state === 'waiting').pop());) {
		f.state = 'sending'; drawSends();
		try {
			let done = await Bridge.call('file-send', { file: f.file, folder: f.folder });
			if (done === 'exists') done = await ask(t('Replace the file?'), f.name + ' — ' + t('This file is already in that folder on the router.'), t('Replace'), true) ? await Bridge.call('file-send', { file: f.file, folder: f.folder, replace: true }) : '';
			f.state = done ? 'done' : 'skipped'; f.path = done;
		} catch (e) { f.state = 'failed'; f.error = e.message; if (e.lost) lost(); }
		drawSends();
	}
	sending = false;
}
Bridge.on('sending', m => { const f = sends.find(x => x.file === m.file && x.state === 'sending'); if (f) { f.sent = m.sent; if (f.bar) { f.bar.style.transform = 'scaleX(' + (f.size ? f.sent / f.size : 1) + ')'; f.label.textContent = size(f.sent) + ' / ' + size(f.size); } } });
function drawSends() {
	const list = document.querySelector('.sends');
	if (!list) return;
	list.hidden = !sends.length;
	fill(list, sends.slice(0, 20).map(f => {
		const words = { waiting: 'Waiting', done: 'Sent', skipped: 'Not replaced' }[f.state];
		f.label = h('small', {}, f.state === 'sending' ? ltr(size(f.sent) + ' / ' + size(f.size)) : f.state === 'failed' ? h('span', { class: 'bad' }, t(f.error)) : [h('span', { class: f.state === 'done' ? 'ok' : '' }, t(words)), f.path ? [' · ', ltr(f.path)] : '']);
		f.bar = f.state === 'sending' ? h('i') : null;
		if (f.bar) f.bar.style.transform = 'scaleX(' + (f.size ? f.sent / f.size : 0) + ')';
		return h('div', { class: 'item' }, h('div', { class: 'dev' }, h('strong', {}, ltr(f.name)), f.label, f.bar ? h('div', { class: 'bar' }, f.bar) : ''), f.state === 'sending' ? h('button', { class: 'btn small more', type: 'button', onclick: () => Bridge.call('file-cancel') }, t('Cancel')) : '');
	}));
}
VIEWS.terminal = () => {
	const folder = h('input', { value: pref.get('folder') || '/tmp', dir: 'ltr', autocomplete: 'off', spellcheck: 'false', 'aria-label': t('Folder on the router'), onchange: () => pref.set('folder', folder.value.trim()) });
	const box = h('div', { class: 'xtbox', dir: 'ltr' }), send = files => sendFiles(files, folder.value.trim());
	const el = h('div', { class: 'stack termpage' }, head(t('Terminal'), t('Commands run on the router with full access.'), S.plain ? [langButton(), h('button', { class: 'btn small danger', type: 'button', onclick: leave }, t('Disconnect'))] : ''),
		S.plain ? h('p', { class: 'note pad' }, t('This router does not have RayWRT, so only the terminal and file sending are available.')) : '', box,
		h('section', { class: 'card stack sendbox' }, h('div', { class: 'sendrow' }, h('label', {}, t('Send files to this folder on the router'), folder), h('button', { class: 'btn main', type: 'button', onclick: async () => { try { send(await Bridge.call('files-pick')); } catch (e) { toast(t(e.message), true); } } }, t('Choose files'))),
			h('p', { class: 'note' }, t('You can also drop files from Windows here. Files in /tmp are gone after a restart.')), h('div', { class: 'list sends', hidden: true })));
	const over = e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; el.classList.add('drop'); } };
	el.addEventListener('dragenter', over); el.addEventListener('dragover', over);
	el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) el.classList.remove('drop'); });
	el.addEventListener('drop', async e => { e.preventDefault(); el.classList.remove('drop'); const files = [...e.dataTransfer.files]; if (!files.length) return; const got = await Bridge.files(files); if (got.length < files.length) toast(t('Folders cannot be sent. Choose the files inside.'), true); send(got); });
	requestAnimationFrame(() => { drawSends(); if (term) { box.append(term.el); term.fit.fit(); term.view.focus(); } else makeTerminal(box).catch(e => toast(e.message, true)); });
	return { el };
};
// A file dropped anywhere else must not open in the window.
for (const kind of ['dragover', 'drop']) window.addEventListener(kind, e => { if (!e.defaultPrevented) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; } });

/* ---------- app updates (Windows only) ---------- */
let updateCard;
async function checkUpdate(asked) {
	const u = await Bridge.call('update-check');
	if (!u || (!asked && pref.get('later') === u.version + ' ' + new Date().toDateString())) return u;
	const fresh = !updateCard || updateCard.version !== u.version;
	if (fresh) showUpdate(u);
	if (fresh && !asked) Bridge.call('update-notify', { title: t('RayWRT update'), text: t('A new version is ready to install:') + ' ' + u.version }).catch(() => {});
	return u;
}
function showUpdate(u) {
	updateCard?.el.remove();
	const text = h('p', { class: 'note' }, u.install ? t('The app closes, updates and opens again by itself.') : t('This copy was not installed with the installer. Get the new version from GitHub.')), bar = h('i'), track = h('div', { class: 'bar', hidden: true }, bar);
	const hide = () => { updateCard.el.remove(); updateCard = null; };
	const later = h('button', { class: 'btn small', type: 'button', onclick: () => { pref.set('later', u.version + ' ' + new Date().toDateString()); hide(); } }, t('Later'));
	const go = h('button', { class: 'btn small main', type: 'button', onclick: async () => {
		if (!u.install) { Bridge.call('open', { url: 'https://github.com/Heygoodbye/RayWRT/releases/tag/v' + u.version }).catch(e => toast(t(e.message), true)); return; }
		if (sending || S.busy) return toast(t('Wait until the current task is finished.'), true);
		go.disabled = later.disabled = true; track.hidden = false; text.className = 'note'; text.textContent = t('Downloading the update…');
		try { await Bridge.call('update-install'); text.textContent = t('Installing…'); }
		catch (e) { go.disabled = later.disabled = false; track.hidden = true; text.className = 'bad'; text.textContent = t(e.message); }
	} }, u.install ? t('Update now') : t('Open GitHub'));
	updateCard = { version: u.version, bar, el: h('div', { class: 'update glass', role: 'status' }, h('strong', {}, t('New version') + ' ', ltr(u.version)), text, track, h('div', { class: 'acts' }, go, later)) };
	document.body.append(updateCard.el);
}
Bridge.on('updating', m => { if (updateCard) updateCard.bar.style.transform = 'scaleX(' + m.percent / 100 + ')'; });
async function watchUpdates() { for (;;) { await checkUpdate(false).catch(() => {}); await wait(3 * 3600 * 1000); } }

/* ---------- window frame (Windows only) ---------- */
let titleButtons;
function titlebar() {
	const send = action => () => Bridge.call('window', { action }).catch(() => {});
	const button = (action, path) => { const b = h('button', { type: 'button', class: 'win-' + action, tabindex: '-1', onclick: send(action) }, icon('dots')); b.firstChild.style.strokeWidth = ''; b.firstChild.firstChild.setAttribute('d', path); return b; };
	titleButtons = [['minimize', 'M6 12h12'], ['maximize', 'M6.5 6.5h11v11h-11z'], ['close', 'M6.5 6.5l11 11M17.5 6.5l-11 11']].map(([a, p]) => button(a, p));
	// The page fills the whole window, so it also provides the resize edges.
	const edges = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map(side => h('i', { class: 'edge ' + side, onmousedown: e => { if (e.button === 0) { e.preventDefault(); send('size-' + side)(); } } }));
	document.documentElement.classList.add('framed');
	document.body.append(h('div', { class: 'titlebar' }, h('div', { class: 'winbtns glass' }, titleButtons)), ...edges);
	nameButtons();
	Bridge.on('window', m => { document.documentElement.classList.toggle('maxed', m.maximized); titleButtons[1].querySelector('path').setAttribute('d', m.maximized ? 'M6.5 9h8.5v8.5h-8.5zM9.5 9V6.5h8v8h-3' : 'M6.5 6.5h11v11h-11z'); nameButtons(); });
}
function nameButtons() {
	if (!titleButtons) return;
	const names = [t('Minimize'), document.documentElement.classList.contains('maxed') ? t('Restore') : t('Maximize'), t('Close')];
	titleButtons.forEach((b, i) => { b.title = names[i]; b.setAttribute('aria-label', names[i]); });
}

/* ---------- start ---------- */
function applyTheme() { const v = pref.get('theme'); if (v) document.documentElement.dataset.theme = v; else delete document.documentElement.dataset.theme; Bridge.call('theme', { dark: v ? v === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches }).catch(() => {}); }
matchMedia('(prefers-color-scheme: dark)').addListener(applyTheme);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { S.last = null; refresh(true); } });
setLang(pref.get('lang') || (/^fa\b/i.test(navigator.language) ? 'fa' : 'en'));
applyTheme();
login();
Bridge.call('hello').then(m => { S.version = m.version; S.native = m; if (m.frame) titlebar(); if (m.updates) watchUpdates(); }).catch(() => {});

// Android's back button: close a dialog, then go home, then leave the app.
window.RayWRTBack = () => {
	const d = document.querySelector('dialog');
	if (d) { d.close(); return true; }
	if (S.connected && S.page !== 'home') { go('home'); return true; }
	return false;
};
