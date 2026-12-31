'use strict';
'require view';
'require fs';
'require uci';

const HELPER = '/usr/libexec/raywrt-wireguard-split', VPN = '/usr/libexec/raywrt-vpn', UPLOAD = '/tmp/raywrt-vpn-upload.conf';
const run = (...args) => call(HELPER, args), vpn = (...args) => call(VPN, args);
const call = async (helper, args) => {
	const r = await fs.exec(helper, args);
	if (r.code !== 0) throw new Error((r.stderr || r.stdout || 'The router rejected the request.').trim());
	return r.stdout || '';
};
const pairs = text => Object.fromEntries(String(text || '').split('\n').filter(l => l.indexOf('=') > 0).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const KINDS = { wireguard: 'WireGuard', 'wireguard-auto': 'WireGuard through AWG Auto', amneziawg: 'AmneziaWG', 'awg-device': 'AmneziaWG', openvpn: 'OpenVPN', passwall2: 'Passwall 2' };
const WARNINGS = {
	'awg-killswitch': 'The AWG Auto kill switch is on. It blocks everything that leaves without the VPN, including Iranian sites. Switch it off in AWG Auto.',
	'passwall-running': 'Passwall 2 is also running and takes the traffic first. Choose Passwall 2 as the tunnel, or switch it off.',
	'passwall-fakedns': 'FakeDNS is on in Passwall 2. It hides real addresses, so Iranian sites cannot be recognised. Switch FakeDNS off.',
	'passwall-iptables': 'Passwall 2 is set to iptables. Iran direct routing needs its nftables mode.'
};
const wait = ms => new Promise(done => setTimeout(done, ms));
const ago = s => !/^\d+$/.test(s) ? 'Never' : s < 60 ? s + 's ago' : s < 3600 ? Math.floor(s / 60) + 'm ago' : Math.floor(s / 3600) + 'h ago';

return view.extend({
	addFooter() {},

	load() {
		return Promise.all([L.resolveDefault(run('status'), ''), L.resolveDefault(run('custom_get'), ''), L.resolveDefault(uci.load('network')), L.resolveDefault(vpn('list'), '')]);
	},

	render([status, custom, , found]) {
		const s = pairs(status), all = uci.sections('network', 'interface');
		const wans = all.filter(x => !['lan', 'loopback'].includes(x['.name']) && ['dhcp', 'pppoe', 'static', 'qmi', 'wwan'].includes(x.proto));
		const options = (list, chosen) => list.map(x => E('option', x['.name'] === chosen ? { value: x['.name'], selected: '' } : { value: x['.name'] }, x['.name'] + (x.disabled === '1' ? ' (disabled)' : '')));
		const [direct = '', always = ''] = custom.replace('--DIRECT--\n', '').split('--VPN--\n');

		this.ui = {
			toggle: E('button', { type: 'button', class: 'rw-switch', role: 'switch', 'aria-label': 'Iran direct routing', click: () => this.toggle() }),
			state: E('span', { class: 'gl-pill' }, 'Checking'),
			facts: E('div', { class: 'gl-facts' }),
			log: E('pre', { class: 'gl-log', hidden: '', role: 'status' }),
			warn: E('div', {}),
			list: E('div', { class: 'gl-vpns', role: 'radiogroup', 'aria-label': 'VPN' }),
			vpnState: E('span', { class: 'gl-pill' }, 'Checking'),
			stop: E('button', { type: 'button', class: 'btn cbi-button-negative', hidden: '', click: () => this.choose('off') }, 'Stop and turn off'),
			vpnLog: E('pre', { class: 'gl-log', hidden: '', role: 'status' }),
			name: E('input', { type: 'text', maxlength: 40, placeholder: 'Proton Netherlands', autocomplete: 'off' }),
			conf: E('textarea', { spellcheck: 'false', autocomplete: 'off', placeholder: '[Interface]\nPrivateKey = …', input: () => this.sniff() }),
			user: E('input', { type: 'text', maxlength: 200, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' }),
			pass: E('input', { type: 'password', maxlength: 200, autocomplete: 'new-password' }),
			mode: E('select', {}, [E('option', { value: 'plain' }, 'Normal WireGuard'), E('option', { value: 'auto' }, 'AWG Auto, to get past blocking')]),
			file: E('input', { type: 'file', accept: '.conf,.ovpn', change: ev => this.readFile(ev.target.files[0]) }),
			wan: E('select', {}, options(wans, s.wan_interface || 'wan')),
			host: E('input', { type: 'text', placeholder: 'digikala.com or 1.1.1.1', 'aria-label': 'Domain or IPv4 address', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', keydown: ev => { if (ev.key === 'Enter') this.check(); } }),
			result: E('div', { class: 'gl-out', role: 'status' }),
			direct: E('textarea', { spellcheck: 'false', placeholder: '203.0.113.0/24' }, direct.trim()),
			vpn: E('textarea', { spellcheck: 'false', placeholder: '198.51.100.7' }, always.trim())
		};
		const ui = this.ui;
		this.usable = wans.length > 0;

		const page = E('div', { class: 'rw-tools' }, [
			E('h1', {}, 'VPN ROUTING'),
			E('p', {}, 'Choose which VPN the whole network uses. Iranian sites can go straight out.'),
			E('section', { class: 'rw-card' }, [
				E('div', { class: 'gl-cardhead' }, [E('h2', {}, 'VPN'), ui.vpnState]),
				ui.list, ui.vpnLog, ui.stop,
				E('details', { class: 'gl-add' }, [
					E('summary', {}, 'Add a VPN'),
					E('p', { class: 'gl-note' }, 'Use a WireGuard or AmneziaWG .conf file, or an OpenVPN .ovpn file, for example from Proton VPN. You can change how a WireGuard file connects later. AmneziaWG files always use their own settings.'),
					E('div', { class: 'gl-form' }, [E('label', {}, ['Name', ui.name]), E('label', {}, ['Config file', ui.file]), ui.modeBox = E('label', {}, ['WireGuard connects with', ui.mode]), ui.userBox = E('label', { hidden: '' }, ['OpenVPN username', ui.user]), ui.passBox = E('label', { hidden: '' }, ['OpenVPN password', ui.pass])]),
					E('label', { class: 'gl-paste' }, ['Or paste the config', ui.conf]),
					E('div', { class: 'gl-actions' }, E('button', { type: 'button', class: 'btn primary', click: () => this.guard(() => this.addVpn(), ui.vpnLog) }, 'Add VPN'))
				])
			]),
			E('section', { class: 'rw-card' }, [
				E('div', { class: 'gl-hero' }, [E('div', {}, [E('h2', {}, 'Iran direct routing'), ui.state]), ui.toggle]),
				ui.facts, ui.warn, ui.log
			]),
			this.usable ? '' : E('div', { class: 'alert-message warning' }, 'No internet connection is set up under Network, Interfaces.'),
			E('div', { class: 'gl-two' }, [
				E('section', { class: 'rw-card' }, [
					E('h2', {}, 'Which way does a site go?'),
					E('div', { class: 'gl-check' }, [ui.host, E('button', { type: 'button', class: 'btn primary', click: () => this.check() }, 'Check')]),
					ui.result
				]),
				E('section', { class: 'rw-card' }, [
					E('h2', {}, 'Direct route'),
					E('div', { class: 'gl-form' }, E('label', {}, ['Direct connection', ui.wan])),
					E('div', { class: 'gl-actions' }, [
						E('button', { type: 'button', class: 'btn', click: () => this.guard(async () => this.say(await run('configure', this.tunnel, ui.wan.value))) }, 'Save connection'),
						E('button', { type: 'button', class: 'btn', click: () => this.guard(() => this.job('refresh')) }, 'Update Iran list'),
						E('a', { class: 'btn', href: L.url('admin/network/network') }, 'Interfaces')
					])
				])
			]),
			E('section', { class: 'rw-card' }, [
				E('h2', {}, 'Your own exceptions'),
				E('p', { class: 'gl-note' }, 'One IPv4 address or range per line. These win over the Iran list. IPv6 is not affected.'),
				E('div', { class: 'gl-two', style: 'margin:0' }, [['direct', 'Always direct'], ['vpn', 'Always VPN']].map(([key, label]) => E('div', {}, [
					E('label', {}, [label, ui[key]]),
					E('button', { type: 'button', class: 'btn', style: 'margin-top:8px', click: () => this.guard(() => this.saveCustom(key)) }, 'Save')
				])))
			])
		]);
		this.page = page;
		this.show(s);
		this.showVpns(found);
		this.timer = setInterval(() => { if (!document.hidden && !this.working) this.refresh(); }, 15000);
		return page;
	},

	show(s) {
		const [text, tone] = { active: ['Active', 'gl-ok'], disabled: ['Off', ''], 'needs-attention': ['On, but not working right now', 'gl-warm'], waiting: ['Waiting, VPN is off', ''] }[s.state] || ['Status unavailable', 'gl-warm'];
		this.enabled = s.enabled === '1';
		this.tunnel = s.interface;
		this.ui.state.textContent = text;
		this.ui.state.className = 'gl-pill ' + tone;
		this.ui.toggle.setAttribute('aria-checked', String(this.enabled));
		this.ui.toggle.disabled = !!this.working || (!this.enabled && !this.usable);
		this.ui.warn.replaceChildren(...(s.warnings || '').split(' ').filter(w => WARNINGS[w]).map(w => E('div', { class: 'alert-message warning' }, WARNINGS[w])));
		this.ui.facts.replaceChildren(...[
			['Iranian sites leave by', s.direct_route_device], ['The rest leaves by', s.kind === 'passwall2' && s.state === 'active' ? 'Passwall 2' : s.route_device],
			...(s.handshake_age === 'none' ? [] : [['Last handshake', ago(s.handshake_age)]]),
			['Iran ranges', s.iran_ipv4_ranges], ['List updated', s.list_updated]
		].map(([k, v]) => E('div', {}, [E('span', {}, k), E('strong', {}, v || '—')])));
	},

	showVpns(text) {
		const head = pairs(text), items = text.split('\n').filter(l => l.startsWith('vpn=')).map(l => { const [id, kind, ...name] = l.slice(4).split(','); return { id, kind, name: name.join(',') }; });
		this.active = head.active;
		this.moving = head.switching || '';
		const act = (label, title, run) => E('button', { type: 'button', class: 'btn gl-del', title, 'aria-label': title, click: () => this.guard(run, this.ui.vpnLog) }, label);
		const row = (id, name, note, removable, kind) => E('div', { class: 'gl-vpn' }, [
			E('button', { type: 'button', role: 'radio', 'aria-checked': String(id === head.active), click: () => this.choose(id) }, [E('strong', {}, name), E('small', {}, note)]),
			id !== head.active && kind === 'wireguard' && removable ? act('Use AWG Auto', 'Connect ' + name + ' through AWG Auto', async () => this.say(await vpn('mode', id, 'auto'))) : '',
			id !== head.active && kind === 'wireguard-auto' ? act('Use normal', 'Connect ' + name + ' as normal WireGuard', async () => this.say(await vpn('mode', id, 'plain'))) : '',
			removable && id !== head.active ? E('button', { type: 'button', class: 'btn gl-del', 'aria-label': 'Delete ' + name, click: () => { if (confirm('Delete "' + name + '" from the router?')) this.guard(async () => this.say(await vpn('delete', id)), this.ui.vpnLog); } }, 'Delete') : ''
		]);
		this.ui.list.replaceChildren(row('off', 'OFF', 'No VPN. Everything goes out directly.'), ...items.map(x => row(x.id, x.name, KINDS[x.kind] || x.kind, x.id.startsWith('cfg:'), x.kind)));
		const using = items.find(x => x.id === head.active);
		const direct = head.link === 'direct', broken = direct || head.link === 'reconnecting' || (using?.kind === 'wireguard-auto' && head.engine !== 'connected');
		const goal = this.moving !== 'off' && items.find(x => x.id === this.moving);
		this.ui.stop.hidden = !goal && !broken;
		this.ui.vpnState.textContent = goal ? 'Connecting to ' + goal.name : !using ? 'Off' : direct ? 'Reconnecting, internet is direct for now' : broken ? 'Reconnecting' : 'On, ' + using.name;
		this.ui.vpnState.className = 'gl-pill ' + (goal ? 'gl-warm' : !using ? '' : broken ? 'gl-warm' : 'gl-ok');
	},

	choose(id) {
		if (id === this.active && !this.moving) return;
		const { stop, vpnLog } = this.ui;
		if (!this.working) { stop.hidden = id === 'off'; return this.guard(() => this.job('vpn_select', id), vpnLog); }
		if (id !== 'off') return;
		// Something is still running: OFF goes ahead of it, and that job reports the result.
		stop.disabled = true;
		vpnLog.hidden = false; vpnLog.textContent = 'Turning the VPN off…';
		return run('vpn_select', 'off').then(() => { stop.hidden = true; }, e => { vpnLog.textContent = e.message; }).then(() => { stop.disabled = false; });
	},

	async readFile(file) {
		if (!file) return;
		if (file.size > 50000) { this.ui.vpnLog.hidden = false; this.ui.vpnLog.textContent = 'That file is too large to be a VPN config.'; return; }
		this.ui.conf.value = await file.text();
		if (!this.ui.name.value) this.ui.name.value = file.name.replace(/\.(conf|ovpn)$/i, '').replace(/[^A-Za-z0-9 ._-]/g, ' ').trim().slice(0, 40);
		this.sniff();
	},

	// Show only the fields this kind of file needs.
	sniff() {
		const text = this.ui.conf.value, open = /^\s*(client|remote\s.*|<ca>|<connection>)\s*$/im.test(text);
		this.login = open && /^\s*auth-user-pass\b/im.test(text) && !/<auth-user-pass>/i.test(text);
		this.ui.modeBox.hidden = open;
		this.ui.userBox.hidden = this.ui.passBox.hidden = !this.login;
	},

	async addVpn() {
		const ui = this.ui, text = ui.conf.value.trim();
		if (!text) throw new Error('Choose a file or paste a config first.');
		this.sniff();
		if (this.login && (!ui.user.value || !ui.pass.value)) throw new Error('This VPN needs a username and password.');
		await fs.write(UPLOAD, text + '\n' + (this.login ? '<auth-user-pass>\n' + ui.user.value + '\n' + ui.pass.value + '\n</auth-user-pass>\n' : ''), 384);
		this.say(await vpn('add', ui.name.value.trim(), ui.mode.value));
		ui.conf.value = ui.name.value = ui.file.value = ui.user.value = ui.pass.value = '';
		this.sniff();
	},

	say(text) { const log = this.logBox || this.ui.log; log.hidden = !text; log.textContent = String(text || '').trim(); },

	async refresh() {
		const [text, list] = await Promise.all([L.resolveDefault(run('status'), null), L.resolveDefault(vpn('list'), null)]);
		if (this.working) return;
		if (text) this.show(pairs(text));
		// Leave the list alone while someone is moving through it with the keyboard.
		if (list && !this.ui.list.contains(document.activeElement)) this.showVpns(list);
	},

	// One action at a time: buttons stay off until the router has answered.
	async guard(action, box) {
		if (this.working) return;
		this.working = true;
		this.logBox = box;
		// Stop and OFF must work while the router is still trying.
		const off = this.ui.list.querySelector('button'), buttons = [...this.page.querySelectorAll('button')].filter(b => b !== this.ui.stop && b !== off);
		buttons.forEach(b => { b.disabled = true; });
		try { await action(); }
		catch (e) { this.say(e.message); }
		finally {
			// Learn the new state first, so a quick second click cannot act on the old one.
			const [text, list] = await Promise.all([L.resolveDefault(run('status'), null), L.resolveDefault(vpn('list'), null)]);
			this.working = false;
			buttons.forEach(b => { b.disabled = false; });
			if (text) this.show(pairs(text));
			if (list) this.showVpns(list);
		}
	},

	toggle() {
		return this.guard(async () => {
			if (this.enabled) { this.say('Switching off…'); this.say(await run('disable')); return; }
			this.say('Starting…');
			if (this.tunnel && this.tunnel !== 'not-selected' && this.active !== 'off') await run('configure', this.tunnel, this.ui.wan.value);
			await this.job('enable');
		});
	},

	async job(action, ...args) {
		this.say({ enable: 'Starting the routes…', refresh: 'Downloading the Iran list…' }[action] || 'Switching the VPN…');
		await run(action, ...args);
		let missed = 0;
		for (let i = 0; i < 260; i++) {
			await wait(1500);
			// Switching routes can drop a request or two; that is not a failure.
			const text = await L.resolveDefault(run('progress'), null);
			if (text === null) { if (++missed > 40) throw new Error('Lost contact with the router. Reload the page to see the result.'); continue; }
			const [head, log = ''] = text.split('--LOG--'), p = pairs(head);
			// Stop hands the running job a new goal, so follow whatever is newest.
			if (log.trim()) this.say(log);
			if (p.state === 'success') return;
			if (p.state === 'failed') throw new Error(log.trim() || 'The task failed on the router.');
		}
		throw new Error('This is taking longer than expected. Reload the page to see the result.');
	},

	async saveCustom(key) {
		const list = this.ui[key].value.split(/[\s,]+/).filter(Boolean);
		const bad = list.find(x => !/^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/.test(x));
		if (bad) throw new Error('"' + bad + '" is not an IPv4 address or range.');
		this.say(await run('custom_set', key, list.join(',')));
	},

	async check() {
		const box = this.ui.result, host = this.ui.host.value.trim().replace(/^[a-z]+:\/\//i, '').replace(/[/:?#].*$/, '');
		if (!host) return;
		const turn = this.turn = (this.turn || 0) + 1;
		box.textContent = 'Checking…';
		try {
			const why = { iran: 'on the Iran list', 'custom-direct': 'your exception', 'custom-vpn': 'your exception', default: 'not on the Iran list' };
			const rows = (await run('check', host)).split('\n').filter(l => l.startsWith('route=')).map(l => l.slice(6).split(','));
			if (turn !== this.turn) return;
			box.replaceChildren(...rows.map(([ip, dev, match]) => E('div', { class: 'gl-row' }, [E('span', {}, ip), E('strong', {}, dev + ', ' + (why[match] || match))])));
		} catch (e) { if (turn === this.turn) box.textContent = e.message; }
	}
});
