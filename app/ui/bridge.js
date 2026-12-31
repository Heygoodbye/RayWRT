'use strict';
// Talks to the Windows or Android shell, which owns the SSH connection.
// In a plain browser (development only) app/dev/server.mjs answers instead.
const Bridge = (() => {
	const waiting = new Map(), listeners = {};
	let next = 1;
	const receive = m => {
		if (m.event) { (listeners[m.event] || (() => {}))(m); return; }
		const w = waiting.get(m.id);
		if (!w) return;
		waiting.delete(m.id);
		if (m.ok) w.resolve(m.value);
		else w.reject(Object.assign(new Error(m.error || 'The router did not answer.'), { lost: !!m.lost }));
	};
	const shell = window.chrome && window.chrome.webview;
	let post;
	if (shell) {
		shell.addEventListener('message', e => receive(e.data));
		post = m => shell.postMessage(m);
	} else if (window.RayNative) {
		window.RayWRTReceive = receive;
		post = m => window.RayNative.post(JSON.stringify(m));
	} else {
		post = m => fetch('dev-bridge', { method: 'POST', headers: { 'content-type': 'application/json', 'x-raywrt-dev': '1' }, body: JSON.stringify(m) })
			.then(r => r.json()).then(receive, e => receive({ id: m.id, ok: false, error: String(e), lost: true }));
	}
	return {
		// Files dropped on the window: only the Windows shell can turn them into real files.
		files(list) { return new Promise((resolve, reject) => { const id = next++; waiting.set(id, { resolve, reject }); shell.postMessageWithAdditionalObjects({ id, method: 'files-dropped', args: {} }, list); }); },
		on(event, fn) { listeners[event] = fn; },
		call(method, args = {}) {
			return new Promise((resolve, reject) => {
				const id = next++;
				waiting.set(id, { resolve, reject });
				post({ id, method, args });
			});
		}
	};
})();
