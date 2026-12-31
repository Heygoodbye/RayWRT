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
	tools: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5', globe: 'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zM2.5 12h19M12 2.5c5 5.5 5 13.500 0 19M12 2.500c-5 5.500-5 13.500 0 19', dots: 'M5 12h.01M12 12h.01M19 12h.01'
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
const S = { page: 'home', connected: false, host: '', user: 'root', has: new Set(), busy: false, cache: {} };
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
	document.querySelectorAll('.page button, dialog button').forEach(b => { b.disabled = true; });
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
	let info;
	try { info = parts(await Bridge.call('exec', { command: 'sh -c ' + quote(SCRIPTS.identity), input: '', timeout: 15 })); }
	catch (e) { await Bridge.call('disconnect').catch(() => {}); throw e; }
	S.host = host; S.user = user; S.connected = true; S.board = json(info.board); S.has = new Set((info.has || '').split('\n').filter(Boolean)); S.open = (info.open || '').trim() === 'yes'; S.cache = {}; S.last = null; S.track = [];
	pref.set('host', host); pref.set('user', user);
	shell(); go('home'); loop();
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
function leave() { S.connected = false; Bridge.call('disconnect').catch(() => {}); login(); }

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
const PAGES = [['home', 'home', 'Home'], ['vpn', 'shield', 'VPN'], ['wifi', 'wifi', 'Wi-Fi'], ['devices', 'devices', 'Devices'], ['tools', 'tools', 'Tools']];
let nav, scroll;
function shell() {
	nav = h('nav', { class: 'glass', 'aria-label': t('Sections') }, h('div', { class: 'brand' }, h('img', { class: 'mark sm', src: 'logo.svg', alt: '' }), 'RayWRT'),
		PAGES.map(([id, ic, label]) => h('button', { type: 'button', 'data-page': id, onclick: () => go(id) }, icon(ic), h('span', {}, t(label)))));
	scroll = h('main', { class: 'scroll' });
	fill(root, scroll, nav);
}
function go(id) {
	S.page = id;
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
	let active = '', route = {};
	// Long jobs run on the router; follow their log until they finish.
	const job = async (action, arg, note) => {
		log.hidden = false; log.textContent = note;
		const id = pairs(await exec([HELP, action].concat(arg ? [quote(arg)] : []).join(' '))).job_id;
		for (let i = 0; i < 240; i++) {
			await wait(1500);
			let text; try { text = await Bridge.call('exec', { command: HELP + ' progress', input: '', timeout: 15 }); } catch (e) { if (e.lost) await Bridge.call('reconnect').catch(() => {}); continue; }
			const [top, out = ''] = text.split('--LOG--'), p = pairs(top);
			if (p.job_id !== id) continue;
			if (out.trim()) { log.textContent = out.trim(); log.scrollTop = log.scrollHeight; }
			if (p.state === 'success') { log.hidden = true; return out.trim().split('\n').pop(); }
			if (p.state === 'failed') throw new Error(out.trim().split('\n').pop() || 'The task failed on the router.');
		}
		throw new Error('This is taking longer than expected. Check again in a minute.');
	};
	const choose = (id, name) => { if (id !== active) act(() => job('vpn_select', id, t('Switching to') + ' ' + name + '…')); };
	const more = async x => {
		const auto = x.kind === 'wireguard-auto', plain = x.kind === 'wireguard';
		const pick = await dialog(x.name, h('p', { class: 'note' }, t(KINDS[x.kind])), [[t('Close'), null], [t('Delete'), 'delete', 'danger']].concat(auto || plain ? [[auto ? t('Use normal WireGuard') : t('Use AWG Auto'), 'mode', 'main']] : []));
		if (pick === 'mode') act(() => exec(LIB + 'raywrt-vpn mode ' + quote(x.id) + (auto ? ' plain' : ' auto')));
		if (pick === 'delete' && await ask(t('Delete this VPN?'), x.name, t('Delete'), true)) act(() => exec(LIB + 'raywrt-vpn delete ' + quote(x.id)));
	};
	const show = text => {
		const p = parts(text), top = pairs(p.vpn), items = p.vpn.split('\n').filter(l => l.startsWith('vpn=')).map(l => { const [id, kind, ...n] = l.slice(4).split(','); return { id, kind, name: n.join(',') }; });
		active = top.active; route = pairs(p.route);
		const row = (id, name, sub, x) => h('div', { class: 'item' + (id === active ? ' on' : '') }, h('button', { class: 'pick', type: 'button', role: 'radio', 'aria-checked': String(id === active), onclick: () => choose(id, name) }, h('span', {}, h('strong', {}, name), h('small', {}, sub))),
			x && x.id.startsWith('cfg:') && id !== active ? h('button', { class: 'btn icon more', type: 'button', 'aria-label': t('Options for') + ' ' + name, onclick: () => more(x) }, icon('dots')) : '');
		if (!list.contains(document.activeElement) || S.touched) fill(list, row('off', t('OFF'), t('No VPN. Everything goes out directly.')), items.map(x => row(x.id, x.name, t(KINDS[x.kind] || x.kind), x)));
		const using = items.find(x => x.id === active), wobbly = using && (top.link === 'reconnecting' || top.link === 'direct' || (using.kind === 'wireguard-auto' && top.engine !== 'connected'));
		state.className = 'pill ' + (!using ? '' : wobbly ? 'warm' : 'ok'); state.textContent = !using ? t('Off') : wobbly ? t('Reconnecting') : t('On');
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
		h('section', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, t('Choose a VPN')), state), list, log),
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
VIEWS.tools = () => {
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
	return { el: h('div', { class: 'stack' }, head(t('Tools')), h('div', { class: 'cols' },
		h('section', { class: 'card stack' }, h('h2', {}, t('Game server ping')), h('p', { class: 'note' }, t('Measured from the router, through the VPN you use now.')), h('div', { class: 'acts' }, h('button', { class: 'btn main', type: 'button', onclick: ping }, t('Run test'))), results),
		h('div', { class: 'stack' }, h('section', { class: 'card stack' }, h('h2', {}, t('Restart')), h('div', { class: 'acts' }, restart('Restart Wi-Fi', 'All Wi-Fi devices disconnect for a few seconds.', SCRIPTS.restartWifi, 'Wi-Fi is restarting.'), restart('Restart internet', 'The internet is off for a few seconds.', SCRIPTS.restartWan, 'The internet connection was restarted.'), restart('Restart router', 'Everything disconnects for about two minutes.', SCRIPTS.reboot, 'The router is restarting.'))),
			h('section', { class: 'card stack' }, h('h2', {}, t('Router')), h('div', { class: 'facts' }, [['Model', b.model], ['System', (b.release || {}).description], ['Address', S.host]].map(([k, v]) => h('div', {}, h('span', {}, t(k)), h('strong', {}, ltr(v || '—'))))), h('div', { class: 'acts' }, h('button', { class: 'btn', type: 'button', onclick: () => Bridge.call('open', { url: web }) }, t('Open web panel')), h('button', { class: 'btn', type: 'button', onclick: setPassword }, t('Router password')), h('button', { class: 'btn danger', type: 'button', onclick: leave }, t('Disconnect')))),
			h('section', { class: 'card stack' }, h('h2', {}, t('App')), h('label', {}, t('Appearance'), theme), h('div', { class: 'acts' }, langButton(), h('button', { class: 'btn small', type: 'button', onclick: () => Bridge.call('open', { url: 'https://github.com/Heygoodbye/RayWRT' }) }, 'GitHub')), h('p', { class: 'note' }, ltr('RayWRT ' + (S.version || '') + ' · Heygoodbye'))))),
		h('section', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, t('System log')), logButton), log)) };
};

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
Bridge.call('hello').then(m => { S.version = m.version; if (m.frame) titlebar(); }).catch(() => {});

// Android's back button: close a dialog, then go home, then leave the app.
window.RayWRTBack = () => {
	const d = document.querySelector('dialog');
	if (d) { d.close(); return true; }
	if (S.connected && S.page !== 'home') { go('home'); return true; }
	return false;
};
