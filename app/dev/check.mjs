// Static checks: every shell script parses, every visible text has a translation.
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const ui = path.resolve(import.meta.dirname, '../ui'), read = f => fs.readFileSync(path.join(ui, f), 'utf8'), ctx = vm.createContext({ document: { documentElement: {} } });
vm.runInContext(read('scripts.js') + read('lang.js') + ';globalThis.out={SCRIPTS,FA}', ctx); new vm.Script(read('app.js')); new vm.Script(read('bridge.js'));
let bad = 0; const fail = m => { bad++; console.log(m); };
if (!read('scripts.js').includes(fs.readFileSync(path.join(ui, '../node-import.lua'), 'utf8').replace(/^\uFEFF/, '').replace(/\r/g, '').trim())) fail('node-import.lua and scripts.js differ');
if (!ctx.out.SCRIPTS.identity.includes(fs.readFileSync(path.join(ui, '../firmware-check.sh'), 'utf8').replace(/\r/g, '').split('printf')[0].trim())) fail('firmware-check.sh and scripts.js differ');
for (const [k, s] of Object.entries(ctx.out.SCRIPTS)) { const r = spawnSync('sh', ['-n'], { input: s }); if (r.status) fail('shell ' + k + ': ' + r.stderr); }
const app = read('app.js'), keys = new Set();
for (const m of app.matchAll(/\bt\('((?:[^'\\]|\\.)*)'\)/g)) keys.add(m[1]);
for (const m of app.matchAll(/new Error\('([^']*)'\)|(?:tile|restart)\('([^']*)'(?:, '([^']*)', [\w.]+, '([^']*)')?/g)) m.slice(1).filter(Boolean).forEach(x => keys.add(x));
for (const m of app.matchAll(/'((?:Strong|Good|Weak) signal|On the Iran list|Not on the Iran list|Your exception|Always \w+|Iran ranges|List updated|Iranian sites leave by|The rest leaves by|Active|Unknown|Waiting, VPN is off|On, but not working right now|Same as device|Light|Dark|Model|System|Address|Home|Devices|Tools)'/g)) keys.add(m[1]);
for (const k of keys) if (k !== 'identity' && !(k in ctx.out.FA)) fail('no Persian text: ' + k);
console.log(bad ? bad + ' problems' : 'OK, ' + keys.size + ' texts checked'); process.exit(bad ? 1 : 0);
