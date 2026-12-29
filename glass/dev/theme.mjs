import fs from 'fs';
const O='original/',F='glass/files/';const rd=p=>fs.readFileSync(O+p,'utf8').replace(/\r/g,'');
const put=(p,s)=>fs.writeFileSync(F+p,s);
const rep=(s,list)=>{for(const[a,b]of list){const n=s.split(a).length-1;if(n!==1)throw Error(n+' matches: '+a.slice(0,80));s=s.replace(a,()=>b);}return s;};
const T='usr/share/ucode/luci/template/themes/';
const icon=d=>`<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const home=icon('<path d="m3.500 10.500 8.500-7 8.500 7V20a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1z"/>');
let h=rd(T+'raywrt/header.ut');
h=rep(h,[
['<html lang="{{ dispatcher.lang }}" data-darkmode="true">','<html lang="{{ dispatcher.lang }}" data-darkmode="true">'],
[' <meta name="darkreader-lock">',` <meta name="darkreader-lock">
 <script>(function(){var m=matchMedia('(prefers-color-scheme:dark)'),f=function(){var t=null;try{t=localStorage.getItem('raywrt-theme')}catch(e){}document.documentElement.setAttribute('data-darkmode',String(t?t==='dark':m.matches))};f();m.addEventListener('change',f);window.rwTheme=f})()</script>`],
['{{ media }}/base.css?v=1.1.0','/luci-static/raywrt/base.css?v=1.1.0'],
['{{ media }}/raywrt.css?v=1.1.0-homeperf2','{{ media }}/glass.css?v=1.0.0'],
['<span>⌂</span><b>Home</b>',home+'<b>Home</b>'],
['<button class="rw-mobile-toggle" type="button" aria-label="Open navigation" aria-expanded="false">☰</button>',''],
['<span>⌕</span>',icon('<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>')],
['placeholder="Search settings..." aria-label="Search settings" autocomplete="off">','placeholder="Search settings" aria-label="Search settings" autocomplete="off"><kbd>Ctrl K</kbd>'],
['<span class="rw-top-user">● {{ ctx.authuser ?? \'User\' }}</span>',`<button class="rw-iconbtn" id="rw-theme" type="button" aria-label="Switch light or dark">${icon('<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z"/>')}</button><a class="rw-iconbtn" href="{{ dispatcher.build_url('admin/logout') }}" aria-label="Log out">${icon('<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h9"/>')}</a>`],
['<span>RayWRT 1.1.0</span>','<span>RayWRT Glass 1.2</span>'],
]);
fs.mkdirSync(F+T+'raywrt-glass',{recursive:true});
put(T+'raywrt-glass/header.ut',h);
let f=rd(T+'raywrt/footer.ut');
f=rep(f,[["'-raywrt-1.1.0-homeperf2'","'-glass-1.0.0'"],["L.require('menu-raywrt-v5')","L.require('menu-raywrt-glass')"],
['<a aria-label="Passwall" href="{{ dispatcher.build_url(\'admin/raywrt-tools/passwall2\') }}">','<a aria-label="Routing" href="{{ dispatcher.build_url(\'admin/raywrt-tools/wireguard\') }}">'],['<span>Passwall</span>','<span>Routing</span>']]);
put(T+'raywrt-glass/footer.ut',f);
put(T+'raywrt-glass/sysauth.ut',rd(T+'raywrt/sysauth.ut'));
const icons={'raywrt-tools':'<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',status:'<path d="M3 12h4l3-8 4 16 3-8h4"/>',network:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',services:'<rect x="4" y="4" width="16" height="6" rx="2"/><rect x="4" y="14" width="16" height="6" rx="2"/>',system:'<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3"/>',vpn:'<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',other:'<rect x="4" y="4" width="16" height="16" rx="4"/>'};
let m=rd('www/luci-static/resources/menu-raywrt-v5.js');
const at=m.indexOf('icon(name){'),end=m.indexOf('},',at)+2;
m=m.slice(0,at)+`icon(name){const d=${JSON.stringify(icons)};const s=document.createElement('span');s.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+(d[name]||d.other)+'</svg>';return s.firstChild;},`+m.slice(end);
m=rep(m,[["const collapsed=localStorage",`document.addEventListener('keydown',ev=>{if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='k'){ev.preventDefault();search.focus();search.select();}});document.getElementById('rw-theme')?.addEventListener('click',()=>{localStorage.setItem('raywrt-theme',document.documentElement.getAttribute('data-darkmode')==='true'?'light':'dark');window.rwTheme?.();});search.addEventListener('keydown',ev=>{const first=results.querySelector('a');if(ev.key==='Enter'&&first){ev.preventDefault();location.href=first.href;}else if(ev.key==='ArrowDown'&&first){ev.preventDefault();first.focus();}});results.addEventListener('keydown',ev=>{const step={ArrowDown:'nextElementSibling',ArrowUp:'previousElementSibling'}[ev.key];if(!step)return;ev.preventDefault();(document.activeElement[step]||search).focus();});const collapsed=localStorage`]]);
put('www/luci-static/resources/menu-raywrt-glass.js',m);
let menu=JSON.parse(rd('usr/share/luci/menu.d/luci-theme-raywrt.json'));
menu['admin/raywrt'].action.path='raywrt-glass/dashboard';menu['admin/raywrt-tools/wireguard'].action.path='raywrt-glass/wireguard';menu['admin/raywrt-tools/wireguard'].title='VPN ROUTING';
put('usr/share/luci/menu.d/luci-theme-raywrt.json',JSON.stringify(menu,null,2)+'\n');
let acl=JSON.parse(rd('usr/share/rpcd/acl.d/luci-theme-raywrt.json')),R=acl['luci-theme-raywrt'].read.file,W=acl['luci-theme-raywrt'].write.file;
R['/usr/libexec/raywrt-temps']=['exec'];for(const c of['check *','custom_get','tunnels'])R['/usr/libexec/raywrt-wireguard-split '+c]=['exec'];W['/usr/libexec/raywrt-wireguard-split custom_set *']=['exec'];R['/usr/libexec/raywrt-vpn list']=['exec'];R['/usr/libexec/raywrt-online']=['exec'];for(const c of['add *','delete *','mode *'])W['/usr/libexec/raywrt-vpn '+c]=['exec'];W['/usr/libexec/raywrt-wireguard-split vpn_select *']=['exec'];W['/tmp/raywrt-vpn-upload.conf']=['write'];const U=acl['luci-theme-raywrt'].write.ubus;if(!U.file.includes('write'))U.file.push('write');
put('usr/share/rpcd/acl.d/luci-theme-raywrt.json',JSON.stringify(acl,null,2)+'\n');
