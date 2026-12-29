'use strict';
'require view';
'require rpc';
'require network';
'require uci';
'require fs';

const call = (object, method, params, expect) => rpc.declare({ object, method, params, expect });
const board = call('system', 'board');
const info = call('system', 'info');
const deviceStatus = call('network.device', 'status', ['name']);
const dumpInterfaces = call('network.interface', 'dump', undefined, { interface: [] });
const leases = call('luci-rpc', 'getDHCPLeases');
const hostHints = call('luci-rpc', 'getHostHints', undefined, { '': {} });
const ROUTING = '/usr/libexec/raywrt-wireguard-split';

const safe = (p, fallback) => L.resolveDefault(p, fallback);
const $ = id => document.getElementById(id);
const put = (id, value) => { const n = $(id); if (n && n.textContent !== value) n.textContent = value; };
const pct = n => Number.isFinite(n) ? Math.max(0, Math.min(100, n)).toFixed(n < 10 ? 1 : 0) + '%' : '—';
const macKey = v => String(v || '').replace(/[^0-9a-f]/gi, '').toUpperCase();

function bytes(n) {
	const units = ['B', 'KB', 'MB', 'GB', 'TB'];
	let value = Math.max(0, +n || 0), unit = 0;
	while (value >= 1000 && unit < 4) { value /= 1000; unit++; }
	return value.toFixed(unit ? 1 : 0) + ' ' + units[unit];
}
const rate = n => !Number.isFinite(n) ? '—' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' Mbps' : (n / 1e3).toFixed(0) + ' Kbps';

function duration(value) {
	const s = Number(value);
	if (!Number.isFinite(s) || s < 0) return '—';
	if (s < 60) return Math.floor(s) + 's';
	if (s < 3600) return Math.floor(s / 60) + 'm';
	if (s < 86400) return Math.floor(s / 3600) + 'h ' + Math.floor(s % 3600 / 60) + 'm';
	return Math.floor(s / 86400) + 'd ' + Math.floor(s % 86400 / 3600) + 'h';
}

function pairs(text) {
	const out = {};
	String(text || '').split('\n').forEach(line => {
		const at = line.indexOf('=');
		if (at > 0) out[line.slice(0, at)] = line.slice(at + 1).trim();
	});
	return out;
}

function svg(name, attrs, children) {
	const node = document.createElementNS('http://www.w3.org/2000/svg', name);
	Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, v));
	(children || []).forEach(c => node.appendChild(c));
	return node;
}
const spark = (id, color) => svg('svg', { id, class: 'gl-spark', viewBox: '0 0 100 34', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
	[svg('polyline', { style: 'stroke:' + color })]);
const row = (label, id) => E('div', { class: 'gl-row' }, [E('span', {}, label), E('strong', { id }, '—')]);
const card = (title, body) => E('section', { class: 'rw-card' }, [E('h2', {}, title)].concat(body));
const tile = (title, body, href) => E(href ? 'a' : 'section', href ? { class: 'rw-card gl-tile', href } : { class: 'rw-card gl-tile' },
	[E('h2', {}, title)].concat(body));

return view.extend({
	addFooter() {},
	load() { return Promise.resolve(); },

	render() {
		Object.assign(this, { busy: {}, due: {}, down: [], up: [], sparks: { cpu: [], mem: [] }, rows: [], sort: 'total', wifiNets: [], ready: false });
		const hour = new Date().getHours();
		const graph = svg('svg', { id: 'gl-graph', class: 'gl-graph', viewBox: '0 0 400 100', preserveAspectRatio: 'none', role: 'img', 'aria-label': 'Download and upload speed, last three minutes' },
			[25, 50, 75, 99].map(y => svg('line', { x1: 0, x2: 400, y1: y, y2: y })).concat(
				['down', 'up'].flatMap(k => {
					const color = k === 'down' ? 'var(--green)' : 'var(--purple)';
					return [svg('polygon', { id: 'gl-area-' + k, style: 'fill:' + color }), svg('polyline', { id: 'gl-line-' + k, style: 'stroke:' + color })];
				})));
		const head = [['Device', 'name'], ['IP address', 'ip'], ['Link', 'link'], ['Down', 'down'], ['Up', 'up'], ['Today', 'total']].map(([label, key]) =>
			E('th', {}, E('button', { type: 'button', 'data-sort': key, click: () => { this.sort = key; this.drawDevices(); } }, label)));

		const page = E('div', { class: 'gl' }, [
			E('div', { class: 'gl-head' }, [
				E('div', {}, [E('h1', {}, hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'), E('p', { id: 'gl-health' }, 'Checking the network…')]),
				E('div', { class: 'gl-clock', id: 'gl-clock' }, '')
			]),
			E('section', { class: 'rw-card gl-online' }, [
				E('div', { class: 'gl-flag', id: 'gl-flag' }),
				E('div', { class: 'gl-place' }, [E('small', { id: 'gl-via' }, 'Connected to'), E('strong', { id: 'gl-country' }, 'Checking…')]),
				E('div', {}, [E('small', {}, 'Your IP'), E('strong', { id: 'gl-ip' }, '—')]),
				E('div', {}, [E('small', {}, 'Ping 8.8.8.8'), E('strong', { id: 'gl-ping' }, '—')])
			]),
			E('div', { class: 'gl-tiles' }, [
				tile('CPU', [E('strong', { id: 'gl-cpu' }, '—'), spark('gl-spark-cpu', 'var(--green)')]),
				tile('Memory', [E('strong', { id: 'gl-mem' }, '—'), spark('gl-spark-mem', 'var(--blue)')]),
				tile('Temperature', E('div', { class: 'gl-temps', id: 'gl-temps' }, E('small', {}, 'Reading sensors…'))),
				tile('Total used', [E('strong', { id: 'gl-total' }, '—'), E('small', {}, 'All recorded traffic')], L.url('admin/raywrt-tools/usage')),
				tile('Uptime', [E('strong', { id: 'gl-uptime' }, '—'), E('small', { id: 'gl-load' }, '')])
			]),
			E('div', { class: 'gl-grid' }, [
				E('div', { class: 'gl-col' }, [
					E('section', { class: 'rw-card' }, [
						E('div', { class: 'gl-cardhead' }, [E('h2', {}, 'Internet'), E('span', { class: 'gl-pill', id: 'gl-wan' }, 'Checking')]),
						E('div', { class: 'gl-speed' }, [
							E('div', { style: '--c:var(--green)' }, [E('small', {}, 'Download'), E('strong', { id: 'gl-down' }, '—')]),
							E('div', { style: '--c:var(--purple)' }, [E('small', {}, 'Upload'), E('strong', { id: 'gl-up' }, '—')])
						]),
						graph
					]),
					E('section', { class: 'rw-card' }, [
						E('div', { class: 'gl-cardhead' }, [
							E('h2', { id: 'gl-devcount' }, 'Devices'),
							E('input', { type: 'search', class: 'gl-filter', id: 'gl-filter', placeholder: 'Find a device', 'aria-label': 'Find a device', input: () => this.drawDevices() })
						]),
						E('div', { class: 'gl-devices' }, E('table', { class: 'table' }, [E('thead', {}, E('tr', {}, head)), E('tbody', { id: 'gl-devices' }, E('tr', {}, E('td', { colspan: 6 }, 'Loading…')))]))
					])
				]),
				E('div', { class: 'gl-col gl-side' }, [
					E('section', { class: 'rw-card', id: 'gl-routing' }, [
						E('div', { class: 'gl-cardhead' }, [E('h2', {}, 'Iran direct routing'), E('span', { class: 'gl-pill', id: 'gl-route-state' }, 'Checking')]),
						row('Iranian sites', 'gl-route-iran'), row('Everything else', 'gl-route-vpn'), row('Last VPN handshake', 'gl-route-age'),
						E('div', { class: 'gl-actions', style: 'margin-top:12px' }, E('a', { class: 'btn', href: L.url('admin/raywrt-tools/wireguard') }, 'VPN routing'))
					]),
					card('Wi-Fi', E('div', { id: 'gl-wifi' }, 'Loading…')),
					card('Router', [row('Name', 'gl-host'), row('Model', 'gl-model'), row('Address', 'gl-lan'), row('Firmware', 'gl-fw'),
						E('div', { class: 'gl-row' }, [E('span', {}, 'Storage'), E('strong', { id: 'gl-disk' }, '—')]), E('div', { class: 'gl-bar' }, E('span', { id: 'gl-diskbar' }))]),
					card('Quick actions', E('div', { class: 'gl-actions' }, [
						E('a', { class: 'btn', href: L.url('admin/raywrt-tools/diagnostics') }, 'Diagnostics'),
						E('a', { class: 'btn', href: L.url('admin/system/flash') }, 'Backup'),
						E('a', { class: 'btn', href: L.url('admin/raywrt/reboot') }, 'Restart')
					]))
				])
			])
		]);

		this.timer = setInterval(() => this.tick(), 1000);
		document.addEventListener('visibilitychange', () => { if (!document.hidden) this.tick(); });
		setTimeout(() => this.bootstrap(), 0);
		return page;
	},

	async bootstrap() {
		this.tick();
		const [b, , , radios, nets] = await Promise.all([
			safe(board(), {}), safe(uci.load('wireless')), safe(uci.load('network')), safe(network.getWifiDevices(), []), safe(network.getWifiNetworks(), [])
		]);
		put('gl-host', b.hostname || '—');
		put('gl-model', b.model || '—');
		put('gl-fw', b.release ? [b.release.distribution, b.release.version].filter(Boolean).join(' ') : '—');
		this.wifiNets = nets;
		const box = $('gl-wifi');
		if (!box) return;
		const aps = radios.flatMap(r => uci.sections('wireless', 'wifi-iface').filter(s => s.device === r.getName() && s.mode === 'ap').map(s => ({ r, s })));
		box.replaceChildren(...(aps.length ? aps.map(({ r, s }) => {
			const off = s.disabled === '1' || uci.get('wireless', s.device, 'disabled') === '1';
			const band = { '2g': '2.4 GHz', '5g': '5 GHz', '6g': '6 GHz' }[uci.get('wireless', s.device, 'band')] || 'Wi-Fi';
			return E('div', { class: 'gl-row' }, [E('span', {}, [E('strong', { style: 'color:var(--text)' }, s.ssid || 'Hidden network'), E('br'), band]),
				E('strong', { 'data-radio': r.getName() }, off ? 'Off' : r.isUp() ? 'On' : 'Not running')]);
		}) : [document.createTextNode('No access points are configured.')]));
		this.ready = true;
		this.due.devices = 0;
	},

	tick() {
		if (document.hidden || !$('gl-cpu')) return;
		const now = Date.now();
		put('gl-clock', new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
		for (const [name, every] of [['fast', 2000], ['system', 6000], ['wan', 6000], ['temps', 10000], ['devices', 15000], ['routing', 15000], ['online', 10000], ['usage', 60000]]) {
			if (this.busy[name] || now < (this.due[name] || 0) || (name === 'devices' && !this.ready)) continue;
			this.due[name] = now + every;
			this.busy[name] = true;
			// A failed poll is simply tried again on its next turn.
			Promise.resolve(this[name]()).catch(() => {}).finally(() => { this.busy[name] = false; });
		}
	},

	pushSpark(kind, value) {
		const list = this.sparks[kind];
		list.push(value);
		if (list.length > 40) list.shift();
		$('gl-spark-' + kind)?.firstElementChild.setAttribute('points', list.map((v, i) => (i * 100 / 39).toFixed(1) + ',' + (32 - v * .28).toFixed(1)).join(' '));
	},

	async fast() {
		const [stat, dev] = await Promise.all([safe(fs.read('/proc/stat'), ''), this.wanDevice ? safe(deviceStatus(this.wanDevice), {}) : {}]);
		const cpu = stat.split('\n')[0].trim().split(/\s+/);
		if (cpu[0] === 'cpu') {
			const v = cpu.slice(1).map(Number), total = v.reduce((a, b) => a + b, 0), idle = v[3] + (v[4] || 0);
			if (this.cpu && total > this.cpu.total) {
				const used = Math.max(0, 100 * (1 - (idle - this.cpu.idle) / (total - this.cpu.total)));
				put('gl-cpu', pct(used));
				this.pushSpark('cpu', used);
			}
			this.cpu = { total, idle };
		}
		const rx = Number(dev.statistics?.rx_bytes), tx = Number(dev.statistics?.tx_bytes), at = Date.now(), last = this.last;
		if (!Number.isFinite(rx) || !Number.isFinite(tx)) return;
		this.last = { dev: this.wanDevice, rx, tx, at };
		if (!last || last.dev !== this.wanDevice || rx < last.rx || tx < last.tx || at <= last.at) return;
		const secs = (at - last.at) / 1000;
		this.down.push((rx - last.rx) * 8 / secs);
		this.up.push((tx - last.tx) * 8 / secs);
		if (this.down.length > 90) { this.down.shift(); this.up.shift(); }
		put('gl-down', rate(this.down.at(-1)));
		put('gl-up', rate(this.up.at(-1)));
		const max = Math.max(1e5, ...this.down, ...this.up);
		for (const key of ['down', 'up']) {
			const list = this[key], start = 400 - (list.length - 1) * 400 / 89;
			const points = list.map((v, i) => (start + i * 400 / 89).toFixed(1) + ',' + (99 - v * 92 / max).toFixed(1)).join(' ');
			$('gl-line-' + key)?.setAttribute('points', points);
			$('gl-area-' + key)?.setAttribute('points', start.toFixed(1) + ',99 ' + points + ' 400,99');
		}
	},

	async system() {
		const s = await safe(info(), {}), m = s.memory || {}, root = s.root || {};
		if (m.total) {
			const used = (m.total - (m.available ?? m.free)) / m.total * 100;
			put('gl-mem', pct(used));
			this.pushSpark('mem', used);
		}
		put('gl-uptime', duration(s.uptime));
		if (Array.isArray(s.load)) put('gl-load', 'Load ' + s.load.map(x => (x / 65535).toFixed(2)).join('  '));
		if (root.total) {
			put('gl-disk', bytes(root.used * 1024) + ' of ' + bytes(root.total * 1024));
			$('gl-diskbar').style.width = pct(root.used / root.total * 100);
		}
	},

	async temps() {
		const result = await safe(fs.exec('/usr/libexec/raywrt-temps'), {});
		const list = Object.entries(pairs(result.stdout));
		const box = $('gl-temps');
		if (!box) return;
		box.replaceChildren(...(list.length ? list.map(([label, raw]) => {
			const c = raw / 1000;
			return E('div', {}, [E('span', {}, label), E('strong', { class: c >= 95 ? 'gl-hot' : c >= 80 ? 'gl-warm' : 'gl-ok' }, c.toFixed(0) + '°C')]);
		}) : [E('small', {}, 'No sensor reading')]));
	},

	async wan() {
		const all = await safe(dumpInterfaces(), null);
		if (!all) return;
		const routed = all.filter(x => x.up && x.route?.some(r => r.mask === 0));
		const tunnel = x => ['wireguard', 'amneziawg', 'openvpn'].includes(x.proto) || /^(tun|awg)/.test(x.l3_device || '');
		const physical = routed.find(x => !tunnel(x)), vpn = routed.find(tunnel);
		const main = physical || vpn;
		this.lanDevice = all.find(x => x.interface === 'lan')?.l3_device;
		put('gl-lan', all.find(x => x.interface === 'lan')?.['ipv4-address']?.[0]?.address || '—');
		// The physical WAN carries both the tunnel and the direct Iranian traffic.
		if (main && main.l3_device !== this.wanDevice) { this.wanDevice = main.l3_device; this.last = null; }
		const pill = $('gl-wan');
		pill.className = 'gl-pill ' + (main ? 'gl-ok' : 'gl-hot');
		put('gl-wan', main ? 'Connected' : 'Offline');
		this.main = !!main;
		put('gl-health', !main ? 'No internet connection.' : this.vpn || vpn ? 'Online through ' + (this.vpn || vpn.interface) + '.' : 'Online, without a VPN.');
	},

	async usage() {
		const total = +pairs((await safe(fs.exec('/usr/libexec/raywrt-usage-control', ['summary']), {})).stdout).total_recorded;
		if (Number.isFinite(total)) put('gl-total', bytes(total));
	},

	async online() {
		const r = await safe(fs.exec('/usr/libexec/raywrt-online'), null), box = $('gl-flag');
		if (!r || r.code !== 0 || !box) return;
		const s = pairs(r.stdout), code = /^[A-Z]{2}$/.test(s.country) ? s.country : '';
		this.vpn = s.vpn || '';
		if (box.dataset.code !== code) {
			box.dataset.code = code;
			box.replaceChildren(...(code ? [E('img', { src: L.resource('../raywrt-glass/flags/' + code + '.svg'), alt: '', error: ev => ev.target.remove() })] : []));
		}
		let name = code;
		try { if (code) name = new Intl.DisplayNames(['en'], { type: 'region' }).of(code); } catch (e) {}
		put('gl-via', s.vpn ? 'Connected with ' + s.vpn : 'Connected without a VPN');
		put('gl-country', name || 'Unknown');
		put('gl-ip', s.ip || '—');
		put('gl-ping', s.ping ? Math.round(s.ping) + ' ms' : 'No reply');
		$('gl-ping').className = !s.ping || s.ping > 250 ? 'gl-hot' : s.ping > 120 ? 'gl-warm' : 'gl-ok';
	},

	async routing() {
		const r = await safe(fs.exec(ROUTING, ['status']), null), pill = $('gl-route-state');
		if (!r || !pill) return;
		const s = pairs(r.stdout), view = { active: ['Active', 'gl-ok'], disabled: ['Off', ''], 'needs-attention': ['Needs attention', 'gl-warm'], waiting: ['VPN is off', ''] }[s.state] || ['Unavailable', 'gl-warm'];
		pill.className = 'gl-pill ' + view[1];
		put('gl-route-state', view[0]);
		put('gl-route-iran', s.state === 'active' ? 'Direct, ' + s.wan_interface : 'Same as the rest');
		put('gl-route-vpn', s.route_device || '—');
		put('gl-route-age', /^\d+$/.test(s.handshake_age) ? duration(s.handshake_age) + ' ago' : 'Never');
	},

	async devices() {
		const [data, hints, neigh, stations, usage] = await Promise.all([
			safe(leases(), {}), safe(hostHints(), {}),
			safe(fs.exec('/sbin/ip', ['-f', 'inet', 'neigh', 'show']), {}),
			Promise.all(this.wifiNets.map(async n => ({ radio: n.getWifiDeviceName(), peers: await safe(n.getAssocList(), []) }))),
			safe(fs.exec('/usr/libexec/raywrt-device-usage-control', ['live']), {})
		]);
		const rows = new Map(), touch = mac => {
			const key = macKey(mac);
			if (!rows.has(key)) rows.set(key, { mac: String(mac).toUpperCase(), down: 0, up: 0 });
			return rows.get(key);
		};
		(data.dhcp_leases || []).forEach(x => { if (x.macaddr) Object.assign(touch(x.macaddr), { ip: x.ipaddr, name: x.hostname }); });
		String(neigh.stdout || '').split('\n').forEach(line => {
			const m = line.match(/^(\S+) dev (\S+) lladdr ([0-9a-f:]{17}).*\b(REACHABLE|DELAY|PROBE|STALE)\b/i);
			if (!m || m[2] !== this.lanDevice) return;
			const r = touch(m[3]);
			r.ip ||= m[1];
			if (m[4] !== 'STALE') r.link = 'Cable';
		});
		const counts = {};
		stations.forEach(({ radio, peers }) => {
			const list = Array.isArray(peers) ? peers : [];
			counts[radio] = (counts[radio] || 0) + list.length;
			list.forEach(p => { if (p.mac) touch(p.mac).link = 'Wi-Fi'; });
		});
		document.querySelectorAll('[data-radio]').forEach(n => {
			if (n.textContent === 'Off' || n.textContent === 'Not running') return;
			const c = counts[n.dataset.radio] || 0;
			n.textContent = c + (c === 1 ? ' device' : ' devices');
		});
		(String(usage.stdout || '').split('--TODAY--')[1] || '').split('--HISTORY--')[0].trim().split('\n').forEach(line => {
			const [mac, down, up] = line.split(',');
			const r = rows.get(macKey(mac));
			if (mac && r) { r.down = +down || 0; r.up = +up || 0; }
		});
		const names = new Map(Object.entries(hints).map(([mac, h]) => [macKey(mac), h]));
		rows.forEach((r, key) => {
			const h = names.get(key);
			r.name = r.name || h?.name?.replace(/\.lan$/i, '') || r.mac;
			r.ip = r.ip || h?.ipaddrs?.[0] || '';
			r.link = r.link || 'Away';
			r.total = r.down + r.up;
		});
		this.rows = [...rows.values()];
		this.drawDevices();
	},

	drawDevices() {
		const body = $('gl-devices');
		if (!body) return;
		const q = $('gl-filter').value.trim().toLowerCase(), key = this.sort;
		const ipNumber = ip => String(ip).split('.').reduce((n, part) => n * 256 + (+part || 0), 0);
		const list = this.rows.filter(r => !q || (r.name + ' ' + r.ip + ' ' + r.mac).toLowerCase().includes(q)).sort((a, b) =>
			['down', 'up', 'total'].includes(key) ? b[key] - a[key] : key === 'ip' ? ipNumber(a.ip) - ipNumber(b.ip) : String(a[key]).localeCompare(String(b[key])));
		document.querySelectorAll('[data-sort]').forEach(b => b.toggleAttribute('data-on', b.dataset.sort === key));
		const online = this.rows.filter(r => r.link !== 'Away').length;
		put('gl-devcount', 'Devices · ' + online + ' online');
		body.replaceChildren(...(list.length ? list.map(r => E('tr', {}, [
			E('td', {}, E('a', { href: L.url('admin/raywrt-tools/usage') + '?device=' + encodeURIComponent(r.mac) }, r.name)),
			E('td', {}, r.ip || '—'), E('td', {}, r.link), E('td', {}, bytes(r.down)), E('td', {}, bytes(r.up)), E('td', {}, bytes(r.total))
		])) : [E('tr', {}, E('td', { colspan: 6 }, q ? 'No device matches.' : 'No devices yet.'))]));
	}
});
