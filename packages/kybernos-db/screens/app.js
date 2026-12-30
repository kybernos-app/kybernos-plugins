/* kybernos-db screens: the list, the report, the board, the record and the menu, the same for every table. Classic scripts that share their names, loaded in the order of index.html. */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, s = 16) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
const S = { app: APP.name, dt: '', view: 'list', name: null, page: 'doc', open: {}, sel: new Set(), draft: null, dirty: false, group: '', kan: {}, pg: 0, per: 20, q: '', find: false, busy: false, liked: false, fold: false, tab: '' };
const V = {}, SAVED = {}, A = {};
const D = () => DT[S.dt];
let NAME = '';
const vf = d => d.fields.filter(f => f.l && f.t !== 'Section' && f.t !== 'Column');
const fld = (d, n) => vf(d).find(f => f.n === n);
const vst = (n = S.dt) => V[n] ||= { flt: DT[n].flt.map(f => [...f]), sort: DT[n].sort0, dir: -1 };
const stdSide = {};
const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / MIN)); return m < 1 ? T('now') : m < 60 ? m + kt(' min', ' m') : m < DAY ? Math.round(m / 60) + ' h' : m < 30 * DAY ? Math.round(m / DAY) + kt(' j', ' d') : Math.round(m / DAY / 30) + kt(' mois', ' M'); };
const agoL = t => { const m = Math.max(0, Math.round((Date.now() - t) / MIN)), p = (n, fr, en) => kt(`il y a ${n} ${fr}${n > 1 ? 's' : ''}`, `${n} ${en}${n > 1 ? 's' : ''} ago`); return m < 1 ? T('just now') : m < 60 ? p(m, 'minute', 'minute') : m < DAY ? p(Math.round(m / 60), 'heure', 'hour') : p(Math.round(m / DAY), 'jour', 'day'); };
/* rows by id, made again when a table's rows are replaced or grow */
const rowOf = (d, id) => { if (!d) return undefined; if (d._ix?.rows !== d.rows || d._ix.n !== d.rows.length) d._ix = { rows: d.rows, n: d.rows.length, m: new Map(d.rows.map(r => [r.name, r])) }; const r = d._ix.m.get(id); return r?.name === id ? r : d.rows.find(x => x.name === id); };
const titleOf = (dn, name) => { const d = DT[dn], r = rowOf(d, name); return r ? r[d.title] || idOf(d, r) : ''; };
/* the reference people say aloud; a row without one has none to show */
const idOf = (d, r) => { const v = d.ref ? r[d.ref] : ''; return typeof v === 'number' ? '#' + v : v || ''; };
const nameOfRow = (d, r) => idOf(d, r) || r[d.title] || d.name;
const val = (r, n) => n === 'name' ? r.name : n === 'modified' ? r._m : n === 'creation' ? r._c : r[n];
const txt = (d, r, n) => { const f = fld(d, n), v = val(r, n); return f?.t === 'Link' ? (v ? titleOf(f.o, v) : '') : f?.t === 'Links' ? (v || []).map(x => titleOf(f.o, x)).join(' ') : f?.t === 'Check' ? (v ? T('Yes') : T('No')) : f?.t === 'Files' ? (v || []).map(x => x.name).join(' ') : Array.isArray(v) ? v.join(', ') : String(v ?? ''); };
const badge = (d, v) => v ? `<span class="bd ${d.colors[v] || 'gray'}">${h(v)}</span>` : '';

/* ---------- data: filters, sort ---------- */
const OPS = { '=': T('Equals'), '!=': T('Not Equals'), like: T('Like'), '!like': T('Not Like'), set: T('Is Set'), '!set': T('Is Not Set'), '>': '>', '<': '<' };
/* the conditions an app adds to those of the filter: (table, record, field, value) */
const MORE_OPS = {};
function match(d, r, [n, op, v]) {
  if (MORE_OPS[op]) return MORE_OPS[op](d, r, n, v);
  const x = (n === '*' ? [...vf(d).map(f => txt(d, r, f.n))].join(' ') : txt(d, r, n)).toLowerCase(), raw = n === '*' ? x : val(r, n), y = String(v ?? '').toLowerCase();
  if (op === 'set') return !!x; if (op === '!set') return !x; if (y === '') return true;
  if (op === 'like' && fld(d, n)?.t === 'Link' && raw === v) return true; const eq = Array.isArray(raw) ? raw.some(q => q.toLowerCase() === y) : String(raw ?? '').toLowerCase() === y || (fld(d, n)?.t === 'Link' && titleOf(fld(d, n).o, raw)?.toLowerCase() === y);
  if (op === '=') return eq; if (op === '!=') return !eq; if (op === 'like') return x.includes(y); if (op === '!like') return !x.includes(y);
  const num = v !== '' && !isNaN(v); return op === '>' ? (num ? +raw > +v : x > y) : (num ? +raw < +v : x < y);
}
function rows(dn = S.dt) {
  const d = DT[dn], s = vst(dn), k = s.sort, kf = fld(d, k);
  /* a choice sorts in the order of its options, a link by the title people read */
  const sv = r => kf?.t === 'Select' ? kf.o.indexOf(r[k]) : kf?.t === 'Link' ? titleOf(kf.o, r[k]) : val(r, k);
  return d.rows.filter(r => s.flt.every(f => match(d, r, f))).sort((a, b) => { const x = sv(a), y = sv(b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), undefined, { numeric: true })) * s.dir; });
}
const sortOpts = d => d.sorts ? d.sorts.map(n => [n, fld(d, n)?.l || n]) : [['modified', T('Last Updated On')], ['creation', T('Created On')], [d.title, fld(d, d.title)?.l], ...(d.ref && !d.cols.includes(d.ref) ? [[d.ref, fld(d, d.ref).l]] : []), ...(d.sortBy || vf(d).filter(f => (f.list || f.n === d.sort0) && f.n !== d.title).map(f => f.n)).map(n => [n, fld(d, n)?.l || n])];

/* ---------- popovers, dialogs, toast ---------- */
let popAt = null;
function pop(el, html, o = {}) {
  const same = popAt === el && !o.keep; closePop(); if (same) return;
  popAt = el; el.setAttribute('aria-expanded', 'true');
  const p = $('#pop'); p.innerHTML = html; p.className = 'pop ' + (o.cls || ''); p.hidden = false; p.style.width = o.w ? o.w + 'px' : '';
  const b = el.getBoundingClientRect(), w = p.offsetWidth, H = p.offsetHeight;
  p.style.left = Math.max(8, Math.min(innerWidth - w - 8, o.right ? b.right - w : b.left)) + 'px';
  p.style.top = Math.max(8, b.bottom + 4 + H > innerHeight ? Math.max(8, innerHeight - H - 8) : b.bottom + 4) + 'px';
  if (o.focus !== false) $('input,button,select', p)?.focus({ preventScroll: true });
}
function closePop() { $('#pop').hidden = true; popAt?.setAttribute('aria-expanded', 'false'); popAt = null; }
const mi = (icon, l, act, o = {}) => `<button class="mi${o.on ? ' on' : ''}" data-a="${h(act)}">${icon ? ic(icon) : ''}<span>${h(l)}</span>${o.r || ''}</button>`;
function dlg(title, body, foot = '', cls = '') { closePop(); document.body.append($('#pop'), $('#toast')); const x = $('#dlg'); x.className = cls; x.innerHTML = `<header><h2>${title}</h2><span class="sp"></span><button class="ib" data-a="close" aria-label="${T('Close')}">${ic('x')}</button></header><div class="db">${body}</div>${foot ? `<footer>${foot}</footer>` : ''}`; if (!x.open) x.showModal(); }
let tt; const toast = (m, undo) => { const t = $('#toast'); ($('#dlg').open ? $('#dlg') : document.body).append(t); t.innerHTML = `<span>${h(m)}</span>${undo ? `<button data-a="undo">${T('Undo')}</button>` : ''}`; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, undo ? 9000 : 3000); A._undo = undo; };
A.undo = () => { A._undo?.(); $('#toast').hidden = true; draw(); };
A.close = () => $('#dlg').close();

/* ---------- navigation ---------- */
/* a table that holds one record, like settings: `single` in its layout. It has no list: asking for the table opens the record, on the whole page */
const oneOf = d => !!d && LAY[d.key]?.single === true;
const go = (o, force) => {
  if (o.page === 'home') o = PARTS.homeRoute?.() || o;
  if (oneOf(DT[o.dt]) && !o.name) o = { ...o, name: DT[o.dt].rows[0]?.name || '*' };
  if (S.dirty && !force) { A._go = o; return dlg(T('Unsaved changes'), `<p>${T('This record has changes that are not saved.')}</p>`, `<button class="bt soft" data-a="discard">${T('Discard')}</button><button class="bt dark" data-a="saveGo">${T('Save')}</button>`, 'sm'); }
  remember(); const { full, keep: kp, ...q } = o, was = S.dt, same = S.page === 'doc' && q.dt === S.dt && (!S.name || S.peek), pk = same && !!q.name && !full && !LAY[DT[q.dt].key]?.page && !oneOf(DT[q.dt]), open = S.peek && S.name;
  if (!(same && (pk || kp))) { Object.assign(S, { group: '', pg: 0, q: '', find: false, liked: false }); S.sel = new Set(); }
  Object.assign(S, { name: null, page: 'doc', draft: null, dirty: false, peek: pk }, q);
    if (S.page === 'doc') { const vs = viewsOf(D()); if (o.view && !vs.includes(o.view)) o.view = S.view = vs[0]; if (!o.view && !(same && (pk || kp)) && (!S.name || S.dt !== was)) S.view = firstView(D()); }
  if (S.name) S.draft = S.name === '*' ? { name: '*', ...(o.pre || {}) } : structuredClone(rowOf(D(), S.name) || null); if (S.page === 'doc' && S.name && !S.draft) { S.name = null; S.peek = false; }
  if (S.name === '*') { vf(D()).forEach(f => { if (f.t === 'Select' && (f.req || f.n === D().status) && !f.calc) S.draft[f.n] ||= f.o[0]; }); S.dirty = true; } if (S.name && S.name !== '*') aboutRow();
  document.body.classList.remove('nav'); closePop(); draw(); if (pk) { if (!open) $('.pk').classList.add('new'); $('.pk').scrollTop = 0; } else if (!kp) $('#main').scrollTop = 0;
};
A.discard = () => { A.close(); S.dirty = false; go(A._go, 1); };
A.saveGo = () => { A.close(); if (A.save()) go(A._go, 1); };
A.nav = t => { if (t === 'home') return go({ page: 'home' }); if (PARTS.pages?.[t]) return go({ page: t }); if (t.startsWith('report:')) { const [, dt, g] = t.split(':'); V[dt] = { ...vst(dt), flt: [] }; return go({ dt, view: 'report', group: g, rep: 1 }); } go({ dt: t, rep: 0 }); };
A.openRec = a => { const i = a.indexOf('/'); go({ dt: a.slice(0, i), name: a.slice(i + 1) }); };
A.app = a => { S.app = a; go({ page: 'home' }); };
A.apps = () => { const f = host('__KB_OPEN__'); f ? f({ view: 'applications' }) : toast(T('Applications opens from Kybernos')); };
A.menu = () => {
  if (document.body.classList.toggle('nav')) {
    ($('#side [aria-current="page"]') || $('#side nav button'))?.focus({ preventScroll: true });
  } else $('#main .burger')?.focus({ preventScroll: true });
};

/* ---------- sidebar ---------- */
let MINI = false;
const wide = () => innerWidth > 760;
A.sidefold = () => { MINI = !MINI; drawSide(); $('#side [data-a=sidefold]').focus({ preventScroll: true }); };
addEventListener('resize', () => { if (MINI !== document.body.classList.contains('mini') || MINI) drawSide(); });
/* ---------- Kaby launcher ---------- */
function kabyLaunch(label, count, open, seen, comments = false) {
  const action = comments ? 'data-a="brush"' : 'data-a="kabyopen"';
  return `<button type="button" class="kaby-launch${open ? ' on' : ''}${!open && !seen ? ' wink' : ''}" ${action} aria-label="${h(label)}" title="${h(label)}" aria-pressed="${!!open}">${comments ? ic('sparkles', 17) : ic('kaby-comment')}<span class="kaby-launch-label">${h(label)}</span>${count ? `<b class="cnt">${h(count)}</b>` : ''}</button>`;
}
// Resolve capabilities before rendering: a missing host must never acquire a chat action.
function moduleLauncher(mode, hosted, chat, open) {
  if (mode === 'none' || (mode === 'host' && !hosted)) return { row: '', tool: '' };
  const count = cOpen().length;
  if (chat || mode === 'host' || mode === 'comments') {
    return { row: kabyLaunch(T('Ask Kaby'), count, open, BSEEN, !hosted), tool: '' };
  }
  return { row: '', tool: `<button type="button" class="ib${open ? ' on' : BSEEN ? '' : ' wink'}" data-a="brush" aria-label="Kaby" aria-pressed="${open}">${ic('kaby-comment')}${count ? `<b class="cnt">${count}</b>` : ''}</button>` };
}
// <shared-module-frame> Pure layout. The host build consumes this same block.
function kabySideRows(rows, launcher) {
  const out = rows.map(x => x.html);
  if (!launcher) return out;
  const home = rows.findIndex(x => x.home);
  if (home < 0) out.unshift(launcher); else out.splice(home + 1, 0, launcher);
  return out;
}
function moduleFrameSide(el, { top, rows, launcher, footer }) {
  return [top, el('nav', { key: 'navigation' }, ...kabySideRows(rows, launcher)), footer];
}
function moduleFrameHeader(el, { record, menu, leading, icon, crumb, title, count, titleTools, status, extra, actions }) {
  const mark = icon ? el('i', { className: 'hi' }, icon) : null;
  const label = el('span', null, title);
  const badge = count == null || count === '' ? null : el('small', { className: 'ct0' }, count);
  return el('header', { className: record ? 'hd fm' : 'hd' }, menu, leading,
    el('h1', icon ? { className: 'w' } : null, mark, crumb, label, badge, titleTools),
    status, el('span', { className: 'sp' }), extra, actions);
}
// </shared-module-frame>
// Tag and class names are internal constants. Escape text at the adapter boundary.
function frameHtml(tag, props, ...children) {
  return `<${tag}${props?.className ? ` class="${props.className}"` : ''}>${children.join('')}</${tag}>`;
}
function drawSide() {
  const mini = MINI && wide(), al = l => mini ? ` aria-label="${h(l)}"` : ''; document.body.classList.toggle('mini', mini);
  const a = APPS[S.app]; let sec = null;
  const items = a.side.filter(e => { if (!e.sub) sec = e; return !e.off && !(e.sub && sec?.off); });
  let cur = null;
  const launch = moduleLauncher(PARTS.chrome?.kaby, typeof KCHAT !== 'undefined' && KCHAT,
    typeof kabyChat === 'function' && kabyChat(), document.body.classList.contains('kwon'));
  const rendered = [];
  for (const e of items) {
    let html = '';
    if (!e.sub) cur = e; const key = S.app + e.id;
    if (e.to === 'section') html = `<button class="si" data-a="sec:${key}" aria-expanded="${!mini && !!S.open[key]}"${al(e.l)}>${ic(e.i)}<span>${h(e.l)}</span>${ic(S.open[key] ? 'chevron-down' : 'chevron-right')}</button>`;
    else if (e.sub && mini) html = '';
    else if (e.sub && cur?.to === 'section' && !S.open[S.app + cur.id]) html = '';
    else {
      const on = S.page !== 'doc' ? e.to === S.page : S.page === 'doc' && (S.rep && S.view === 'report' ? e.to === `report:${S.dt}:${S.group}` : e.to === S.dt);
      html = `<button class="si${on ? ' on' : ''}${e.sub ? ' sub' : ''}" data-a="nav:${h(e.to)}"${on ? ' aria-current="page"' : ''}${al(e.l)}>${ic(e.i)}<span>${h(e.l)}</span></button>`;
    }
    if (html) rendered.push({ html, home: !e.sub && e.to === 'home' });
  }
  const top = `<div class="ah"><button class="appsw" data-a="appmenu" aria-haspopup="menu"${al(S.app + T(': change module or edit the sidebar'))}>${mini ? `<i style="background:${a.color}">${ic(a.icon, 15)}</i>` : `<span>${h(S.app)}</span>${ic('chevron-down')}`}</button>${launch.tool}</div>`;
  const footer = `<div class="sf"><button class="swt" data-a="apps"${al(T('All apps'))}><i style="background:${a.color}">${ic('grid-2x2', 12)}</i><span>${T('All apps')}</span></button><button class="ib" data-a="sidefold" aria-expanded="${!mini}" aria-label="${mini ? T('Expand') : T('Collapse')} ${T('the sidebar (⌘B)')}">${ic(mini ? 'panel-left-open' : 'panel-left-close')}</button></div>`;
  $('#side').innerHTML = moduleFrameSide(frameHtml, { top, rows: rendered, launcher: launch.row, footer }).join('');
}
A.sec = (k) => { if (document.body.classList.contains('mini')) { MINI = false; S.open[k] = true; } else S.open[k] = !S.open[k]; drawSide(); };
A.appmenu = (_, el) => { el.classList.add('up'); pop(el, `${mi('grid-2x2', T('All apps'), 'apps')}<hr>${mi('pencil', T('Edit Sidebar'), 'editSide')}<hr>${mi('info', T('Help'), 'help', { r: ic('chevron-right') })}<div class="inl" id="helpsub" hidden>${mi('', T('Documentation'), 'docs')}${mi('', T('Keyboard Shortcuts'), 'keys')}</div>`, { w: 210, cls: 'app', focus: false }); };
A.help = () => { const x = $('#helpsub'); x.hidden = !x.hidden; return 'keep'; };
A.keys = () => dlg(T('Keyboard Shortcuts'), `<table class="tb"><tr><td>${T('Save the record')}</td><td><kbd>⌘ S</kbd></td></tr><tr><td>Kaby Comment</td><td><kbd>C</kbd></td></tr><tr><td>${T('Collapse the sidebar')}</td><td><kbd>⌘ B</kbd></td></tr><tr><td>${T('Close a menu')}</td><td><kbd>Esc</kbd></td></tr></table>`, '', 'sm');

/* ---------- edit sidebar ---------- */
let E = null;
A.editSide = () => { E = structuredClone(APPS[S.app].side); dlg(`${T('Manage')} ${h(S.app)} ${T('Sidebar')}`, `<div class="es"><section><div class="eh"><h3>${T('Entries')}</h3><span class="sp"></span><button data-a="esAdd" aria-haspopup="menu">${T('Add')}</button><button data-a="esReset">${T('Reset')}</button></div><p>${T('Drag to reorder, and under a section to put an entry in it. The eye takes an entry off the sidebar; the pencil renames it.')}</p><div class="el" id="el"></div></section><section><div class="eh"><h3>${T('Preview')}</h3></div><p>${T('The sidebar as this arrangement leaves it.')}</p><div class="ep" id="ep"></div></section></div>`, `<button class="bt soft" data-a="esStd">${T('Reset to Standard')}</button><button class="bt dark" data-a="esSave">${T('Save')}</button>`, 'side'); drawEs(); };
function drawEs() {
  $('#el').innerHTML = E.map((e, i) => `<div class="er${e.sub ? ' sub' : ''}${e.off ? ' off' : ''}" data-i="${i}"><button class="gr" aria-label="${T('Move')} ${h(e.l)}${T(': up and down arrows, right to put in a section')}">${ic('grip-vertical')}</button>${e.edit ? `<input class="in" data-es="${i}" data-k="es${i}" value="${h(e.l)}" aria-label="${T('Name')}">` : `<span>${h(e.l)}</span>`}${e.to === 'section' ? `<em>${T('Section')}</em>` : ''}<button class="ib" data-a="esPen:${i}" aria-label="${T('Rename')} ${h(e.l)}">${ic('pencil')}</button><button class="ib" data-a="esEye:${i}" aria-label="${e.off ? T('Show') : T('Hide')} ${h(e.l)}">${ic(e.off ? 'eye-off' : 'eye')}</button></div>`).join('');
  let s = null; $('#ep').innerHTML = E.map(e => { if (!e.sub) s = e; return e.off || (e.sub && s?.off) ? '' : `<div class="${e.sub ? 'sub' : ''}">${h(e.l)}</div>`; }).join('');
}
A.esPen = i => { E[i].edit = !E[i].edit; drawEs(); $(`[data-es="${i}"]`)?.select(); };
A.esEye = i => { E[i].off = !E[i].off; drawEs(); };
A.esReset = () => { E = structuredClone(APPS[S.app].side); drawEs(); };
A.esStd = () => { E = JSON.parse(stdSide[S.app]); drawEs(); };
A.esSave = () => { E.forEach(e => delete e.edit); APPS[S.app].side = E; A.close(); drawSide(); saveLayout('home'); toast(T('Sidebar saved')); };
A.esAdd = (_, el) => { const has = new Set(E.map(e => e.to)); $('#dlg').append($('#pop')); pop(el, mi('list', T('Section'), 'esNew:section') + '<hr>' + Object.keys(DT).filter(n => !has.has(n)).map(n => mi(DT[n].icon, n, 'esNew:' + n)).join(''), { right: 1, cls: 'scroll' }); };
A.esNew = n => { E.push({ id: 'n' + Date.now(), l: n === 'section' ? T('New Section') : n, i: n === 'section' ? 'list' : DT[n].icon, to: n, sub: false, off: false, edit: n === 'section' }); drawEs(); $('#el').scrollTop = 1e5; };
const block = i => { let n = 1; if (E[i].to === 'section') while (E[i + n]?.sub) n++; return n; };
const canSub = i => { for (let j = i - 1; j >= 0; j--) if (!E[j].sub) return E[j].to === 'section'; return false; };
const fixSub = () => E.forEach((e, i) => { if (e.sub && !canSub(i)) e.sub = false; });
function moveEs(i, to, sub) { const n = block(i), it = E.splice(i, n); if (to > i) to -= n; to = Math.max(0, Math.min(E.length, to)); if (it[0].to === 'section') while (E[to]?.sub) to++; E.splice(to, 0, ...it); if (it[0].to !== 'section') { it[0].sub = sub ?? it[0].sub; if (E[to + 1]?.sub && !it[0].sub) it[0].sub = true; } fixSub(); return to; }
document.addEventListener('pointerdown', e => {
  const g = e.target.closest('.gr'); if (!g || !E) return; e.preventDefault(); g.focus();
  let i = +g.parentElement.dataset.i, x0 = e.clientX; $(`.er[data-i="${i}"]`).classList.add('drag');
  const mv = v => { const L = $('#el'), b = L.getBoundingClientRect(); if (v.clientY < b.top + 24) L.scrollTop -= 8; if (v.clientY > b.bottom - 24) L.scrollTop += 8;
    const rs = $$('.er', L); let to = rs.findIndex(r => { const q = r.getBoundingClientRect(); return v.clientY < q.top + q.height / 2; }); if (to < 0) to = rs.length;
    const dx = v.clientX - x0, sec = E[i].to === 'section', sub = sec ? false : dx > 18 ? true : dx < -18 ? false : undefined, n = block(i);
    if ((to < i || to > i + n) || (sub !== undefined && sub !== E[i].sub)) { i = moveEs(i, to, sub); drawEs(); $(`.er[data-i="${i}"]`)?.classList.add('drag'); } };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if ($('#el')) drawEs(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});

/* ---------- list header + filter row ---------- */
const VIEWS = { list: [T('List View'), 'list'], report: [T('Report View'), 'table'], dashboard: [T('Dashboard View'), 'layout-dashboard'], kanban: [T('Kanban View'), 'square-kanban'] };
/* what one app adds to these screens (creative.js): a view of a list, by name, and what stands at the top of a record of a table */
const MORE_VIEWS = {}, KEEP = [];
const viewsOf = d => Object.keys(VIEWS).filter(k => !d.off.includes(k) && (MORE_VIEWS[k] ? MORE_VIEWS[k].fits(d) : k === 'kanban' ? vf(d).some(f => f.t === 'Select' && !f.calc) : k === 'dashboard' ? vf(d).some(f => ['Select', 'Link'].includes(f.t)) : true));
/* the view a table opens on: the one of its layout when this app draws it (an employee's schedule is not drawn in Payroll), else the list */
const firstView = d => viewsOf(d).includes(d.dview) ? d.dview : 'list';
const grpF = d => S.view === 'report' ? S.group : S.view === 'kanban' ? (S.kan[S.dt] || (fld(d, d.status)?.calc ? '' : d.status) || vf(d).find(f => f.t === 'Select' && !f.calc)?.n) : d.grp;
const burger = `<button class="ib burger" data-a="menu" aria-controls="side" aria-label="${T('Menu')}">${ic('menu')}</button>`;
// One frame for Home, lists, records and domain pages. Only internal controls supply markup.
function moduleHeader({ kind = 'page', icon, title, count, titleTools = '', actions = '', menu = true, leading = '', parentTitle, status = '' }) {
  const record = kind === 'record';
  const crumb = parentTitle ? `<button data-a="nav:${h(parentTitle)}">${h(parentTitle)}</button><i>/</i>` : '';
  const extra = PARTS.chrome?.actions?.(kind) ?? '';
  return moduleFrameHeader(frameHtml, { record, menu: menu ? burger : '', leading, icon: icon ? ic(icon, 19) : '',
    crumb, title: h(title), count: count == null ? null : h(count), titleTools, status, extra, actions });
}
// Keep an accessible name even when a narrow layout hides the visible label.
function listAdd(label = `${T('Add')} ${S.dt}`, { split = false, empty = false } = {}) {
  const text = h(label);
  if (empty) return `<button class="bt soft" data-a="add">${text}</button>`;
  const add = `<button class="bt dark" data-a="add" aria-label="${text}">${ic('plus')}<span>${text}</span></button>`;
  return split ? `<span class="split">${add}<button class="bt dark" data-a="addmore" aria-label="${T('Import')}" aria-haspopup="menu">${ic('chevron-down')}</button></span>` : add;
}
function listHead() {
  const d = D(), chrome = PARTS.chrome, views = viewsOf(d);
  const title = S.rep && S.view === 'report' ? APPS[S.app].side.find(e => e.to === `report:${S.dt}:${S.group}`)?.l || S.dt : d.plural;
  const picker = views.length > 1 ? `<span class="seg" role="group" aria-label="${T('View')}">${views.map(k => `<button data-a="view:${k}" aria-pressed="${S.view === k}" aria-label="${VIEWS[k][0]}" title="${VIEWS[k][0]}">${ic(VIEWS[k][1])}</button>`).join('')}</span>` : '';
  const show = option => (typeof option === 'function' ? option(d) : option) !== false;
  const refresh = show(chrome?.refresh) ? `<button class="ib soft" data-a="refresh" aria-label="${T('Refresh')}">${ic('refresh-cw')}</button>` : '';
  const more = show(chrome?.more) ? `<button class="ib soft" data-a="more" aria-label="${T('More')}" aria-haspopup="menu">${ic('ellipsis')}</button>` : '';
  const primary = chrome?.primary?.(d) ?? listAdd(undefined, { split: true });
  const actions = `${picker}${PARTS.tools()}${refresh}${more}${primary}`;
  return moduleHeader({ kind: 'list', icon: d.icon || 'list', title, count: PARTS.count(), titleTools: chrome?.titleTools?.(d), actions }) + PARTS.bar();
}
A.refresh = (_, el) => { draw(); $('[data-a=refresh] svg').animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], 500); };
/* the order is set in the column header: first click up, second click down */
const hs = (n, l) => { const s = vst(), on = s.sort === n; return `<button class="hs${on ? ' on' : ''}" data-k="hs-${h(n)}" data-a="hsort:${h(n)}" aria-label="${h(l)}, ${on ? (s.dir < 0 ? T('sorted down') : T('sorted up')) : T('not sorted')}"><span>${h(l)}</span>${ic(on ? (s.dir < 0 ? 'arrow-down' : 'arrow-up') : 'chevrons-up-down', 13)}</button>`; };
A.hsort = n => { const s = vst(); if (s.sort === n) s.dir *= -1; else Object.assign(s, { sort: n, dir: 1 }); draw(); $(`[data-k="hs-${CSS.escape(n)}"]`)?.focus({ preventScroll: true }); };
A.sort = n => { vst().sort = n; closePop(); draw(); };
A.view = v => { S.view = v; S.rep = 0; if (v !== 'report') S.group = ''; closePop(); draw(); };
A.grp = g => { S.rep = 0; if (S.view === 'report') S.group = g; else if (S.view === 'kanban') S.kan[S.dt] = g; else { D().grp = g; saveLayout(S.dt); } S.pg = 0; closePop(); draw(); };
A.saveView = () => dlg(T('Save This View'), `<label class="fd"><span>${T('Name')}</span><input class="in" id="svn"></label>`, `<button class="bt dark" data-a="saveView2">${T('Save')}</button>`, 'sm');
A.saveView2 = () => { const n = $('#svn').value.trim(); if (!n) return $('#svn').focus(); (SAVED[D().key] ||= []).push({ n, s: structuredClone(vst()), v: S.view, g: S.group, l: D().grp }); A.close(); toast(T('View saved')); };
A.saved = i => { if (+i < 0) { vst().flt = []; S.view = 'list'; } else { const x = SAVED[D().key][i]; V[S.dt] = structuredClone(x.s); S.view = x.v; S.group = x.g; D().grp = x.l; } closePop(); draw(); };
A.moreF = (_, el) => pop(el, oneOf(D()) ? mi('', T('Print'), 'print') : `${mi('', T('Rename'), 'rename')}${mi('', T('Duplicate'), 'dup')}${mi('', T('Print'), 'print')}<hr>${mi('', T('Delete'), 'del1')}`, { w: 203, right: 1, cls: 'more' });
A.more = (_, el) => pop(el, `<h6>${VIEWS[S.view][0]}</h6>${APP.band ? mi('', T('Customize Quick Filters'), 'quick') : ''}${mi('', T('List Settings'), 'cols')}<hr><h6>${T('Saved Views')}</h6>${(SAVED[D().key] || []).map((s, i) => mi('', s.n, 'saved:' + i)).join('')}${mi('', T('Save This View'), 'saveView')}<hr><h6>${T('Customize')}</h6>${mi('', T('Settings -') + ' ' + S.dt, 'dset')}${mi('', T('Change the fields'), 'askf')}<hr>${mi('', T('Documentation'), 'docs', { r: ic('book-open') })}`, { w: 203, right: innerWidth < 1100 ? 1 : 0, cls: 'more' });
A.addmore = (_, el) => pop(el, `<button class="mi two" data-a="imp">${ic('import')}<span>${T('Import')}<small>${T('A table, a file or any text')}</small></span></button>`, { right: 1, w: 238 });
A.add = () => go({ dt: S.dt, name: '*', pre: Object.fromEntries(vst().flt.filter(f => f[1] === '=' && fld(D(), f[0])?.t === 'Select').map(f => [f[0], f[2]])) });

/* ---------- list ---------- */
function cell(d, r, f) { const rendered = displayedCell(d, r, f); if (rendered !== null) return rendered; const v = r[f.n]; if (f.t === 'Multi') return h((v || []).join(', ')); if (f.t === 'Files') return h((v || []).map(x => x.name).join(', ')); if (f.t === 'Select' && f.n !== d.status) return v ? `<i class="dot ${f.hues?.[v] || 'gray'}"></i>${h(v)}` : ''; if (f.n === d.status) return badge(d, v); if (f.t === 'Link') return h(v ? titleOf(f.o, v) : ''); if (f.t === 'Links') return h((v || []).map(x => titleOf(f.o, x)).join(', ')); if (f.t === 'Check') return v ? ic('check') : ''; if (f.t === 'Date') return v ? h(v) : ''; return h(v); }
const lcols = d => { const c = vf(d).filter(f => f.list && f.n !== d.title), order = d.cols; return c.sort((a, b) => { const x = order.indexOf(a.n), y = order.indexOf(b.n); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y); }); };
const HUE = { red: 'var(--dsw-alias-state-error-primary,#e03131)', green: 'var(--dsw-alias-state-success-primary,#2f9e44)', orange: 'var(--dsw-alias-state-warn-primary,#e8590c)', blue: '#1971c2', gray: '#868e96', purple: '#7048e8', teal: '#0c8599', pink: '#c2255c' };
function band() {
  if (PARTS.band) return PARTS.band();
  const d = D(); if (!d.status || d.noband) return ''; const s = vst(), all = d.rows.filter(r => s.flt.filter(f => f[0] !== d.status).every(f => match(d, r, f))), n = all.length, cur = s.flt.find(f => f[0] === d.status && f[1] === '=')?.[2];
  const st = fld(d, d.status).o.map(o => [o, all.filter(r => r[d.status] === o).length]), done = st.filter(x => d.done.includes(x[0])).reduce((q, x) => q + x[1], 0), pct = n ? Math.round(done / n * 100) : 0;
  if (S.fold) return `<div class="bn min"><span>${st.filter(x => x[1]).map(x => `<i class="dot ${d.colors[x[0]] || 'gray'}"></i>${x[1]} ${h(x[0])}`).join('')}</span><button class="ib" data-a="bfold" aria-label="${T('Show the summary')}" aria-expanded="false">${ic('chevron-down')}</button></div>`;
  const C = 2 * Math.PI * 44; let at = 0; const live = st.filter(x => x[1]), gap = live.length > 1 ? 2.5 : 0;
  const arcs = live.map(([o, k]) => { const L = k / n * C, x = `<circle cx="55" cy="55" r="44" stroke="${HUE[d.colors[o] || 'gray']}" stroke-dasharray="${Math.max(1, L - gap)} ${C}" stroke-dashoffset="${-at}"><title>${h(o)}: ${k}</title></circle>`; at += L; return x; }).join('');
  const df = d.due && fld(d, d.due), td = day(0), rel = v => { const q = Math.round((Date.parse(v) - Date.parse(td)) / 864e5); const s = Math.abs(q) > 1 ? 's' : ''; return q === 0 ? T('today') : q > 0 ? kt(`dans ${q} jour${s}`, `${T('in')} ${q} day${s}`) : kt(`${-q} jour${s} de retard`, `${-q} day${s} late`); };
  const bf = d.by && fld(d, d.by), team = {}; if (bf) all.filter(r => !d.done.includes(r[d.status])).forEach(r => { const p = (bf.t === 'Link' ? titleOf(bf.o, r[bf.n]) : r[bf.n]) || T('Not Set'); team[p] = (team[p] || 0) + 1; });
  const open = df ? all.filter(r => r[df.n] && !d.done.includes(r[d.status])).sort((x, y) => x[df.n].localeCompare(y[df.n])) : [], tab = df && (S.tab !== 'team' || !bf) ? 'date' : 'team';
  return `<div class="bn${d.key === 'test_result' ? ' alm-results' : ''}${st.length > 5 ? ' wide' : ''}"><div class="dn"><svg viewBox="0 0 110 110" role="img" aria-label="${pct}% ${doneLabel(d)}"><circle cx="55" cy="55" r="44" class="tr"/>${arcs}</svg><p><b>${pct}%</b>${doneLabel(d)}</p></div>
  <div class="ld${st.length > 5 ? ' many' : ''}">${st.map(([o, k]) => `<button data-a="stf:${h(o)}" aria-pressed="${cur === o}"><i class="dot ${d.colors[o] || 'gray'}"></i><span>${h(o)}</span><b>${k}</b><small>${n ? Math.round(k / n * 100) : 0}%</small></button>`).join('')}</div>
  ${df || bf ? `<div class="tm"><div class="tabs" role="tablist">${df ? `<button role="tab" aria-selected="${tab === 'date'}" data-a="tab:date">${h(df.l)}</button>` : ''}${bf ? `<button role="tab" aria-selected="${tab === 'team'}" data-a="tab:team">${h(bf.l)}</button>` : ''}</div>${tab === 'date' ? open.slice(0, 3).map(r => `<button class="tl" data-a="openRec:${h(S.dt)}/${h(r.name)}"><span>${h(r[d.title])}</span><small${r[df.n] < td ? ' class="late"' : ''}>${rel(r[df.n])}</small></button>`).join('') || `<p class="hint">${T('Nothing left to do.')}</p>` : (bf?.t === 'Select' ? bf.o.filter(o => team[o]).map(o => [o, team[o]]) : Object.entries(team).sort((x, y) => y[1] - x[1])).slice(0, 4).map(([p, k]) => `<button class="tl" data-a="byv:${h(p)}"><span>${h(p)}</span><small>${k}${d.done.length ? ' ' + T('left') : ''}</small></button>`).join('')}</div>` : ''}
  <button class="ib" data-a="bfold" aria-label="${T('Hide the summary')}" aria-expanded="true">${ic('chevron-up')}</button></div>`;
}
A.bfold = () => { S.fold = !S.fold; draw(); };
A.byv = v => { const s = vst(), n = D().by; s.flt = [...s.flt.filter(f => f[0] !== n), v === T('Not Set') ? [n, '!set', ''] : [n, '=', v]]; S.pg = 0; draw(); };
A.tab = t => { S.tab = t; draw(); };
A.stf = o => { const s = vst(), n = D().status, on = s.flt.some(f => f[0] === n && f[2] === o); s.flt = s.flt.filter(f => f[0] !== n); if (!on) s.flt.push([n, '=', o]); S.pg = 0; draw(); };
/* the status is changed by a click on it, on the record as in the list */
const stBtn = (d, r) => { const f = d.status && fld(d, d.status); return !f || f.ro || f.fix || r.name === '*' ? badge(d, d.status && r[d.status]) : `<span class="bs ${d.colors[r[f.n]] || 'gray'}">${h(r[f.n] || T('Not Set'))}${ic('chevron-down', 12)}<select data-sh="${h(f.n)}" aria-label="${h(f.l)}">${r[f.n] ? '' : '<option selected></option>'}${f.o.map(o => `<option${o === r[f.n] ? ' selected' : ''}>${h(o)}</option>`).join('')}</select></span>`; };
const pager = (n, per, pages) => `<div class="pg"><select data-c="per" aria-label="${T('Rows per page')}">${[20, 50, 100].map(x => `<option${x === per ? ' selected' : ''}>${x}</option>`).join('')}</select><span>${T('per page')}</span><span class="sp"></span>${PARTS.total?.() ?? `<span>${n} ${T('result')}${n === 1 ? '' : 's'}</span>`}<span class="sp"></span><button class="ib soft" data-a="pgo:-1" aria-label="${T('Previous page')}"${S.pg ? '' : ' disabled'}>${ic('chevron-left')}</button><span>${S.pg + 1} ${T('of')} ${pages}</span><button class="ib soft" data-a="pgo:1" aria-label="${T('Next page')}"${S.pg < pages - 1 ? '' : ' disabled'}>${ic('chevron-right')}</button></div>`;
/* what an app draws its own way, by table, each in a file of its own: `list(d, rows)` in place of the lines of the list, `top(d, record)` above the fields of a record, `below(d, record)` under the first of them, `field` for one field,
   `after()` once the page is drawn */
function listBody() {
  const own = PARTS.list[D().key]; if (own) return own(D(), rows().filter(r => !S.liked || r._like));
  const d = D(), g = d.grp && fld(d, d.grp), gk = r => (g.t === 'Link' ? titleOf(g.o, r[g.n]) : r[g.n]) || T('Not Set'), c = lcols(d); let rs = rows().filter(r => !S.liked || r._like);
  rs.sort((x, y) => (y._like ? 1 : 0) - (x._like ? 1 : 0));
  if (g) { const ks = g.t === 'Select' ? [...g.o, T('Not Set')] : [...new Set(rs.map(gk))].sort(); rs = ks.flatMap(k => rs.filter(r => gk(r) === k)); }
  const per = S.per || 20, pages = Math.max(1, Math.ceil(rs.length / per)); S.pg = Math.min(S.pg || 0, pages - 1); const shown = rs.slice(S.pg * per, S.pg * per + per), n = S.sel.size; let last = null;
  const line = r => `<div class="lr${S.sel.has(r.name) ? ' on' : ''}" data-a="openRec:${h(S.dt)}/${h(r.name)}"><label class="cb"><input type="checkbox" data-c="${h(r.name)}" aria-label="${T('Select')} ${h(r.name)}"${S.sel.has(r.name) ? ' checked' : ''}></label><a class="t" href="#" data-a="openRec:${h(S.dt)}/${h(r.name)}">${PARTS.lead?.(d, r) ?? h(r[d.title])}</a>${c.map(f => `<span class="${f.n === d.status ? 'st' : 'x'}">${f.n === d.status ? (PARTS.statusCell?.(d, r, f) ?? `<span class="bs ${d.colors[r[f.n]] || 'gray'}">${h(r[f.n] || '')}${fld(d, d.status).ro ? '' : ic('chevron-down', 12)}${fld(d, d.status).ro ? '' : `<select data-st="${h(r.name)}" aria-label="${h(f.l)} ${T('of')} ${h(r.name)}">${f.o.map(o => `<option${o === r[f.n] ? ' selected' : ''}>${h(o)}</option>`).join('')}</select>`}</span>`) : cell(d, r, f)}</span>`).join('')}${idc(d) ? `<span class="x">${h(idOf(d, r))}</span>` : ''}<span class="m">${PARTS.when?.(d, r) || ''}<time>${ago(r._m)}</time><i class="cm">${ic('message-circle')}${ofRow(r.name).length}</i><i>·</i><button data-a="like:${h(r.name)}" aria-label="${T('Pin')}" title="${T('Pin')}" class="hb${r._like ? ' on' : ''}">${ic('pin')}</button></span></div>`;
  return `<div class="lw">${band()}<div class="lt${d.key === 'test_result' ? ' alm-result-list' : d.key === 'test_run' ? ' alm-run-list' : ''}${c.length + (idc(d) ? 1 : 0) > 1 ? ' cs2' : ''}${PARTS.wide?.[d.key]?.[c[0]?.n] ? ' wd1' : ''}" style="--c:${c.length + (idc(d) ? 1 : 0)};--tc:${[...c, ...(idc(d) ? [d] : [])].map((f, i) => { const w = PARTS.wide?.[d.key]?.[f.n]; return i ? `minmax(${w || 0}px,150fr)` : `minmax(${w || 118}px,165fr)`; }).join(' ')}"><div class="lh"><label class="cb"><input type="checkbox" data-c="all" aria-label="${T('Select all')}"${n && n === shown.length ? ' checked' : ''}></label>${n ? `<span class="bulk">${n} ${T('selected')} <select data-c="bulk" aria-label="${T('Actions')}"><option value="">${T('Actions')}</option>${d.status && !fld(d, d.status).ro ? fld(d, d.status).o.map(o => `<option value="s:${h(o)}">${T('Set to')} ${h(o)}</option>`).join('') : ''}<option value="del">${T('Delete')}</option></select></span>` : `<span class="t">${hs(d.title, fld(d, d.title)?.l)}</span>${c.map(f => `<span class="${f.n === d.status ? 'st' : 'x'}">${hs(f.n, f.l)}</span>`).join('')}${idc(d) ? `<span class="x">${hs(d.ref, fld(d, d.ref).l)}</span>` : ''}`}<span class="m">${shown.length} ${T('of')} ${rs.length}<button data-a="liked" aria-label="${T('Pinned only')}" title="${T('Pinned only')}" class="hb${S.liked ? ' on' : ''}">${ic('pin')}</button></span></div>
  ${shown.map(r => { if (!g) return line(r); const k = gk(r), key = `g:${S.dt}:${g.n}:${k}`, head = k === last ? '' : `<button class="gh" data-a="gfold:${h(key)}" aria-expanded="${!S.open[key]}">${ic(S.open[key] ? 'chevron-right' : 'chevron-down')}${ic(g.t === 'Link' ? DT[g.o].icon : 'folder')}<span>${h(k)}</span><small>${rs.filter(q => gk(q) === k).length}</small></button>`; last = k; return head + (S.open[key] ? '' : line(r)); }).join('') || empty()}</div></div>
  ${pager(rs.length, per, pages)}`;
}
A.gfold = k => { S.open[k] = !S.open[k]; draw(); };
A.pgo = n => { S.pg += +n; S.sel.clear(); draw(); $('.lw').scrollTop = 0; };
const empty = () => {
  const filtered = vst().flt.length > 0;
  const primary = PARTS.chrome?.emptyPrimary?.(D()) ?? listAdd(undefined, { empty: true });
  return `<div class="em"><p>${filtered ? T('Nothing matches these filters.') : T('Nothing here yet.')}</p>${filtered ? `<button class="bt soft" data-a="fclear">${T('Clear Filters')}</button>` : ''}${primary}${filtered ? '' : PARTS.empty?.() ?? ''}</div>`;
};
A.liked = () => { S.liked = !S.liked; draw(); };
A.like = n => { const r = D().rows.find(r => r.name === n); r._like ^= 1; draw(); };
/* what an undo puts back is only what this one action changed: the rows somebody else wrote meanwhile stay as they are */
const snap = (l = [D()]) => {
  const was = l.map(d => new Map(d.rows.map(r => [r.name, structuredClone(r)]))); let diff = [];
  queueMicrotask(() => { diff = l.map((d, i) => { const seen = new Set(), ch = []; d.rows.forEach(r => { seen.add(r.name); const o = was[i].get(r.name); if (!o) return ch.push({ id: r.name, made: true }); const f = vf(d).filter(x => !x.calc && !same(o[x.n], r[x.n])).map(x => [x.n, o[x.n], structuredClone(r[x.n])]); if (f.length) ch.push({ id: r.name, f }); }); was[i].forEach((o, id) => { if (!seen.has(id)) ch.push({ id, gone: o }); }); return ch; }); was.length = 0; });
  return () => l.forEach((d, i) => (diff[i] || []).forEach(c => { const id = real(c.id); if (c.made) d.rows = d.rows.filter(r => r.name !== id); else if (c.gone) { if (!rowOf(d, id)) d.rows.push({ ...c.gone, name: id }); } else { const r = rowOf(d, id); if (r) c.f.forEach(([n, o, v]) => { if (same(r[n], real(v))) r[n] = real(o); }); } }));
};
function bulk(v, sure) { const u = snap(), d = D(), n = S.sel.size; if (v !== 'del' && sure !== true && PARTS.hold[d.key]?.(d.rows.filter(r => S.sel.has(r.name)).map(r => [r, { [d.status]: v.slice(2) }]), () => bulk(v, true))) return draw(); if (v === 'del') d.rows = d.rows.filter(r => !S.sel.has(r.name)); else d.rows.forEach(r => { if (S.sel.has(r.name)) { r[d.status] = v.slice(2); r._m = Date.now(); } }); S.sel.clear(); draw(); toast(v === 'del' ? `${n} ${T('deleted')}` : `${n} ${T('updated')}`, u); }

/* ---------- report, dashboard, kanban ---------- */
function reportBody() {
  const d = D(), all = rows(), rs = all.slice(0, S.rn || 200), c = vf(d).filter(f => !['Text', 'Files'].includes(f.t)), g = S.group && fld(d, S.group); let out = '', i = 0;
  const line = r => `<tr><td class="n">${++i}</td>${c.map(f => `<td>${f.n === d.title ? `<a href="#" data-a="openRec:${h(S.dt)}/${h(r.name)}">${h(r[d.title])}</a>` : cell(d, r, f)}</td>`).join('')}</tr>`;
  if (g) { const m = new Map(); all.forEach(r => { const k = (g.t === 'Link' ? titleOf(g.o, r[g.n]) : r[g.n]) || T('Not Set'); m.get(k)?.push(r) || m.set(k, [r]); }); let left = S.rn || 200; m.forEach((v, k) => { const l = v.slice(0, Math.max(0, left)); left -= l.length; out += `<tr class="g"><td colspan="${c.length + 1}">${h(g.l)}: ${h(k)} <span>${v.length}</span></td></tr>${l.map(line).join('')}`; }); } else out = rs.map(line).join('');
  return `<div class="rw"><table class="rp"><thead><tr><th class="n"></th>${c.map(f => `<th>${hs(f.n, f.l)}</th>`).join('')}</tr></thead><tbody>${out}</tbody></table>${all.length ? '' : empty()}</div><div class="rf">${PARTS.total?.() ?? `<span>${all.length} ${T('rows')}</span>`}${all.length > rs.length ? `<button class="bt soft" data-a="rmore">${T('Show 200 more')}</button>` : ''}<span class="sp"></span><button class="bt soft" data-a="exp">${ic('download')}<span>${T('Export')}</span></button></div>`;
}
A.rmore = () => { S.rn = (S.rn || 200) + 200; draw(); };
A.exp = () => { const d = D(), c = vf(d), q = v => { v = Array.isArray(v) ? v.join(', ') : String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }; const t = [c.map(f => f.l).map(q).join(','), ...rows().map(r => c.map(f => txt(d, r, f.n)).map(q).join(','))].join('\n'); dlg(T('Export') + ' ' + h(S.dt), `<p>${rows().length} ${T('rows, ready to copy into a spreadsheet.')}</p><textarea class="in code" readonly id="expt">${h(t)}</textarea>`, `<button class="bt dark" data-a="copyexp">${T('Copy')}</button>`); };
A.copyexp = async () => { $('#expt').select(); try { await navigator.clipboard.writeText($('#expt').value); toast(T('Copied')); } catch { toast(T('Selected: press ⌘C to copy')); } };
const count = (d, rs, f) => { const m = {}; if (f.t === 'Select') f.o.forEach(o => m[o] = 0); rs.forEach(r => { const k = (f.t === 'Link' ? titleOf(f.o, r[f.n]) : r[f.n]) || T('Not Set'); m[k] = (m[k] || 0) + 1; }); return Object.entries(m); };
const dashBody = () => `<div class="ds">${boardHtml()}</div>`;
function kanBody() {
  const d = D(), fs = vf(d).filter(f => f.t === 'Select' && !f.calc), f = fld(d, S.kan[S.dt]) || fs.find(x => x.n === d.status) || fs[0]; if (!f) return `<div class="em"><p>${T('This doctype has no Select field to build columns from.')}</p></div>`;
  const rs = rows(), ex = lcols(d).filter(x => x.n !== f.n && x.t !== 'Percent').slice(0, 2);
  return `<div class="kb">${f.o.map(o => { const l = rs.filter(r => r[f.n] === o); return `<section data-drop="${f.n}|${h(o)}"><h3><i class="dot ${f.hues[o] || 'gray'}"></i>${h(o)}<span>${l.length}</span>${PARTS.sum?.(d, l) || ''}</h3>${l.slice(0, S.kn || 40).map(r => `<article draggable="true" data-n="${h(r.name)}" data-a="openRec:${h(S.dt)}/${h(r.name)}">${PARTS.card?.(d, r) ?? `<a href="#" data-a="openRec:${h(S.dt)}/${h(r.name)}">${h(r[d.title])}</a>${ex.map(x => cell(d, r, x)).filter(Boolean).map(x => `<p>${x}</p>`).join('')}<small>${h(idOf(d, r))}<span>${ago(r._m)}</span></small>`}</article>`).join('')}${l.length > (S.kn || 40) ? `<button class="ka" data-a="kmore">${T('Show 40 more')}</button>` : ''}<button class="ka" data-a="kadd:${f.n}|${h(o)}">${ic('plus')}${T('Add')} ${h(S.dt)}</button></section>`; }).join('')}</div>`;
}
A.kmore = () => { S.kn = (S.kn || 40) + 40; draw(); };
A.kadd = a => { const [n, v] = a.split('|'); go({ dt: S.dt, name: '*', pre: { [n]: v } }); };
document.addEventListener('dragstart', e => { const c = e.target.closest?.('article'); if (c) { e.dataTransfer.setData('text/plain', c.dataset.n); } });
document.addEventListener('dragover', e => { const z = e.target.closest?.('[data-drop]'); $$('.over').forEach(x => x !== z && x.classList.remove('over')); if (z) { e.preventDefault(); z.classList.add('over'); } });
document.addEventListener('drop', e => { const z = e.target.closest?.('[data-drop]'); if (!z) return; e.preventDefault(); const [n, v] = z.dataset.drop.split('|'), r = D().rows.find(r => r.name === e.dataTransfer.getData('text/plain')); if (!r || r[n] === v) return draw(); const go = () => { const u = snap(); r[n] = v; r._m = Date.now(); draw(); toast(`${nameOfRow(D(), r)}: ${v}`, u); }; if (PARTS.hold[D().key]?.([[r, { [n]: v }]], go)) draw(); else go(); });

/* ---------- form ---------- */
/* the status of an open record is changed where it is read, unless it is worked out from other tables */
A.sts = v => { const d = D(), r = live(); if (S.draft[d.status] === v) return; if (S.dirty || !r) { S.draft[d.status] = v; S.dirty = true; return draw(); } const go = () => { const u = snap(); r[d.status] = v; r._m = Date.now(); r._mby = who('person'); S.draft = structuredClone(r); draw(); toast(`${nameOfRow(d, r)}: ${v}`, u); }; if (!PARTS.hold[d.key]?.([[r, { [d.status]: v }]], go)) go(); };
const conns = dn => Object.values(DT).flatMap(d => vf(d).filter(f => ['Link', 'Links'].includes(f.t) && f.o === dn).map(f => [d.name, f.n])).filter((c, i, a) => a.findIndex(x => x[0] === c[0]) === i);
const linked = (c, n) => DT[c[0]].rows.filter(r => [].concat(r[c[1]] || []).includes(n)).length;
function field(d, f, r) {
  const own = PARTS.field[d.key + '.' + f.k]?.(d, f, r); if (own != null) return own;
  /* what only a gesture of the app writes, or what is worked out: read, never typed */
  if (f.fix) return r.name === '*' ? '' : `<div class="fd"><span class="lb">${h(f.l)}</span><div class="cv">${cell(d, r, f) || '–'}</div></div>`;
  const v = r[f.n], id = 'f_' + f.n, a = `id="${id}" data-e="${f.n}" data-k="e${f.n}"${f.ro ? ' readonly' : ''}`; let c;
  if (f.t === 'Select' && !f.calc) c = `<span class="qf sel w"><select ${a}>${f.req || f.n === d.status ? '' : '<option></option>'}${f.o.map(o => `<option${o === v ? ' selected' : ''}>${h(o)}</option>`).join('')}</select>${ic('chevrons-up-down', 14)}</span>`;
  else if (f.t === 'Link') c = `<span class="qf w"><input ${a} data-link="${h(f.o)}" value="${h(v ? titleOf(f.o, v) : '')}" autocomplete="off">${v && DT[f.o] ? `<button class="go" data-a="openRec:${h(f.o)}/${h(v)}" aria-label="${T('Open')} ${h(titleOf(f.o, v))}">${ic('chevron-right', 14)}</button>` : ''}</span>`;
  else if (f.t === 'Links') return `<div class="fd wide"><span class="lb">${h(f.l)}</span><div class="ct">${(v || []).map((x, i) => `<div><em>${i + 1}</em><button class="lk" data-a="openRec:${h(f.o)}/${h(x)}">${h(titleOf(f.o, x))}</button><small>${h(rowOf(DT[f.o], x) ? idOf(DT[f.o], rowOf(DT[f.o], x)) : '')}</small><button class="ib" data-a="unlink:${f.n}|${i}" aria-label="${T('Remove')}">${ic('x')}</button></div>`).join('') || `<div class="no">${T('No rows')}</div>`}</div><button class="bt soft" data-a="addrow:${f.n}" aria-haspopup="menu">${T('Add Row')}</button></div>`;
  else if (f.t === 'Multi') return `<div class="fd" data-fd="${f.n}"><span class="lb">${h(f.l)}</span><div class="mu">${f.o.map(o => `<button class="chip${(v || []).includes(o) ? ' on' : ''}" data-a="multi:${f.n}|${h(o)}" aria-pressed="${(v || []).includes(o)}">${h(o)}</button>`).join('')}</div></div>`;
  else if (f.t === 'Files') return `<div class="fd" data-fd="${f.n}"><span class="lb">${h(f.l)}</span><div class="ct">${(v || []).map((x, i) => `<div><em>${ic('paperclip', 14)}</em><a class="lk" target="_blank" rel="noopener" download="${h(x.name)}" href="${h('/kybernos-db/file' + qs({ object: d.key, id: r.name, field: f.k, hash: x.hash }))}">${h(x.name)}</a><button class="ib" data-a="unlink:${f.n}|${i}" aria-label="${T('Remove')}">${ic('x')}</button></div>`).join('') || `<div class="no">${T('No file')}</div>`}</div><button class="bt soft" data-a="attach:${f.n}">${ic('paperclip')}<span>${T('Attach')}</span></button></div>`;
  else if (f.t === 'Check') return `<label class="fd ck"><input type="checkbox" ${a}${v ? ' checked' : ''}><span>${h(f.l)}</span></label>`;
  else if (f.t === 'Text') c = `<textarea ${a} class="in">${h(v)}</textarea>`;
  else if (f.calc) c = f.t === 'Percent' ? `<div class="cv">${cell(d, r, f)}</div>` : `<div class="cv">${f.keys ? badge(d, v) : h(v ?? 0)}</div>`;
  else c = `<span class="qf w"><input ${a} type="${{ Date: 'date', Int: 'number', Percent: 'number', Email: 'email' }[f.t] || 'text'}" value="${h(v)}"${f.n === d.title ? ' class="tt"' : ''}></span>`;
  return `<div class="fd" data-fd="${f.n}"><label for="${id}">${h(f.l)}${f.req ? ' <b>*</b>' : ''}</label>${c}</div>`;
}
const x = (i, c, l, v = '') => `<button data-x="${c}" data-v="${v}" title="${l}" aria-label="${l}">${ic(i)}</button>`;
function formBody() {
  const d = D(), r = S.draft, nw = r.name === '*', st = d.status && r[d.status], one = oneOf(d), cs = nw || one || LAY[d.key]?.alone ? [] : conns(S.dt), i = rows().findIndex(q => q.name === r.name);
  const secs = []; let s = { cols: [[]] }; secs.push(s); d.fields.forEach(f => { if (f.t === 'Section') secs.push(s = { l: f.l, n: f.n, fold: f.fold, cols: [[]] }); else if (f.t === 'Column') s.cols.push([]); else if (!f.hid) s.cols.at(-1).push(f); });
  const act = d.act && !nw && (!LAY[d.key]?.only || [d.act.from, d.act.to].includes(st)) ? (st === d.act.to ? d.act.back : d.act.l) : '';
  const moreB = `<button class="ib soft" data-a="moreF" aria-label="${T('More')}" aria-haspopup="menu">${ic('ellipsis')}</button>`;
  const head = moduleHeader({
    kind: 'record', menu: !S.peek, icon: one ? d.icon : null,
    title: one ? d.plural : nw ? T('New') + ' ' + S.dt : r[d.title],
    parentTitle: one || S.peek ? null : S.dt,
    status: `<span id="hst">${S.dirty ? `<span class="bd orange">${T('Not Saved')}</span>` : one ? '' : stBtn(d, r)}</span>`,
    actions: `${act ? `<button class="bt soft hm" data-a="act">${act}</button>` : ''}${cs.length && !S.peek ? `<button class="bt soft hm" data-a="create" aria-haspopup="menu"><span>${T('Create')}</span>${ic('chevrons-up-down', 14)}</button>` : ''}${nw || one ? (one ? moreB : '') : `<button class="ib soft hm" data-a="step:-1" aria-label="${T('Previous')}"${i <= 0 ? ' disabled' : ''}>${ic('chevron-left')}</button><button class="ib soft hm" data-a="step:1" aria-label="${T('Next')}"${i < 0 || i >= rows().length - 1 ? ' disabled' : ''}>${ic('chevron-right')}</button>${moreB}`}${S.peek ? `<button class="ib soft hm" data-a="full" aria-label="${T('Full page')}" title="${T('Full page')}">${ic('maximize-2')}</button>` : one || LAY[d.key]?.page ? '' : `<button class="ib soft hm" data-a="beside" aria-label="${T('Open beside the list')}" title="${T('Open beside the list')}">${ic('panel-right')}</button>`}<button class="bt dark" data-a="save">${T('Save')}</button>${S.peek ? `<button class="ib" data-a="shut" aria-label="${T('Close')}" title="${T('Close')}">${ic('x')}</button>` : ''}`,
  });
  const sec = (s, k) => { if (!s.cols.flat().length) return ''; const key = S.dt + s.n, op = s.fold ? (S.open[key] ?? (s.fold === 2 || (nw && s.n !== 'sec-more'))) : true; return `<section class="fs">${s.l ? (s.fold ? `<button class="sh" data-a="fold:${h(key)}|${s.fold}" aria-expanded="${op}">${h(s.l)}${ic(op ? 'chevron-down' : 'chevron-right')}</button>` : `<h3>${h(s.l)}</h3>`) : ''}${op ? `<div class="fc c${s.cols.length}">${s.cols.map(c => `<div>${c.map(f => field(d, f, r)).join('')}</div>`).join('')}</div>` : ''}</section>`; };
  const own = nw ? null : PARTS.page[d.key]?.(d, r); if (own?.body) return head + own.bar + own.body;
  return `${head}${own?.bar || ''}<div class="fw${one ? ' one' : ''}"><div class="fb">${nw ? '' : PARTS.top[d.key]?.(d, r) || ''}${cs.length && !PARTS.below[d.key] ? `<section class="fs"><h3>${T('Activity')}</h3><div class="cn">${cs.map(c => { const n = linked(c, r.name); return `<div><button class="lk" data-a="conn:${h(c[0])}|${c[1]}">${h(DT[c[0]].plural)}${n ? `<b>${n}</b>` : ''}</button><button class="ib soft" data-a="cnew:${h(c[0])}|${c[1]}" aria-label="${T('New')} ${h(c[0])}">${ic('plus')}</button></div>`; }).join('')}</div></section>` : ''}${nw ? '' : PARTS.tail[d.key]?.(d, r) || ''}${secs.map((s, k) => sec(s, k) + (k || nw ? '' : PARTS.below[d.key]?.(d, r) || '')).join('')}
  ${nw || one ? '' : `<section class="cs"><div class="tabs" role="tablist"><button role="tab" aria-selected="${S.ct !== 'audit'}" data-a="ct:com">${T('Comments')}${ofRow(r.name).length ? ` <small>${ofRow(r.name).length}</small>` : ''}</button><button role="tab" aria-selected="${S.ct === 'audit'}" data-a="ct:audit">${T('Audit Trail')}${LOG[r.name] ? ` <small>${LOG[r.name].length}</small>` : ''}</button></div>${S.ct === 'audit' ? auditHtml(r) : `<div class="cw"><span class="av">${ic('message-circle', 14)}</span><input class="in" id="com" data-k="com" placeholder="${T('Type a comment')}" aria-label="${T('Type a comment')}"></div><ul>${ofRow(r.name).flatMap(c => c.msgs.map(m => [c, m])).reverse().map(([c, m]) => `<li><span class="av">${m.by === 'Kaby' ? ic('kaby-comment', 14) : ic('user', 14)}</span><div><b>${h(m.by)}</b> <small>${agoL(m.at)}</small><p>${h(m.text)}</p></div></li>`).join('')}</ul>`}</section>`}</div>
  ${nw || one ? '' : `<aside><div class="st0"><div><b>${h(r[d.title])}</b><small>${h(idOf(d, r) || S.dt)}</small></div><button class="ib" data-a="rename" aria-label="${T('Rename')}">${ic('square-pen')}</button><button class="ib" data-a="print" aria-label="${T('Print')}">${ic('printer')}</button><button class="ib hb${r._like ? ' on' : ''}" data-a="likeF" aria-label="${T('Pin')}" title="${T('Pin')}">${ic('pin')}</button></div><div class="sm"><p>${T('Last Edited By')} ${h(r._mby || '')}</p><small>${agoL(r._m)}</small><p>${T('Created By')} ${h(r._by)}</p><small>${agoL(r._c)}</small></div></aside>`}</div>`;
}
const live = () => rowOf(D(), S.name);
const idc = d => d.ref && !d.noid && !d.cols.includes(d.ref);
A.multi = a => { const [n, o] = a.split('|'), l = S.draft[n] ||= [], i = l.indexOf(o); i < 0 ? l.push(o) : l.splice(i, 1); S.dirty = true; draw(); };
const mark = () => { if (!S.dirty) { S.dirty = true; const x = $('#hst'); if (x) x.innerHTML = `<span class="bd orange">${T('Not Saved')}</span>`; } };
A.fold = a => { const [k, f] = a.split('|'); S.open[k] = !(S.open[k] ?? f === '2'); draw(); };
A.save = (_, el, sure) => { const d = D(), r = S.draft, miss = vf(d).filter(f => f.req && !(Array.isArray(r[f.n]) ? r[f.n].length : r[f.n])); $$('.bad').forEach(x => x.classList.remove('bad'));
  if (miss.length) { miss.forEach(f => $(`[data-fd="${f.n}"]`)?.classList.add('bad')); toast(T('Missing:') + ' ' + miss.map(f => f.l).join(', ')); $('#f_' + miss[0].n)?.focus(); return false; }
  const bad = vf(d).find(f => f.t === 'Link' && linkText[f.n]); if (bad) { $(`[data-fd="${bad.n}"]`)?.classList.add('bad'); toast(`${bad.l}${T(': choose one in the list')}`); return false; }
  if (r.name !== '*' && sure !== true) { const kept = structuredClone(r), was = rowOf(d, S.name); if (was && PARTS.hold[d.key]?.([[was, kept]], () => { S.draft = kept; A.save('', null, true); })) return false; }
  const at = Date.now(); if (r.name === '*') { const n = nextName(); const q = { ...r, name: n, _c: at, _m: at, _by: who('person'), _mby: who('person'), _like: 0 }; d.rows.push(q); S.name = n; S.draft = structuredClone(q); } else { r._m = at; r._mby = who('person'); const i = d.rows.findIndex(q => q.name === S.name); if (i >= 0) d.rows[i] = structuredClone(r); d._ix = null; }
  S.dirty = false; draw(); toast(T('Saved')); return true; };
let NEW = 0; const nextName = () => 'new-' + ++NEW;
A.act = () => { const d = D(); S.draft[d.status] = S.draft[d.status] === d.act.to ? d.act.from : d.act.to; A.save(); };
A.step = n => { const l = rows(), i = l.findIndex(r => r.name === S.name) + +n; if (l[i]) go({ dt: S.dt, name: l[i].name }); };
A.create = (_, el) => pop(el, conns(S.dt).map(c => mi(DT[c[0]].icon, c[0], `cnew:${c[0]}|${c[1]}`)).join(''), { right: 1 });
A.cnew = a => { const [t, f] = a.split('|'), links = fld(DT[t], f).t === 'Links', pre = { [f]: links ? [S.name] : S.name }; if (S.draft.project && f !== 'project' && fld(DT[t], 'project')) pre.project = S.draft.project; go({ dt: t, name: '*', pre }); };
A.conn = a => { const [t, f] = a.split('|'), n = S.name; if (S.dirty) return go({ dt: t }); V[t] = { ...vst(t), flt: [[f, '=', n]] }; go({ dt: t, view: 'list' }); };
A.unlink = a => { const [n, i] = a.split('|'); S.draft[n].splice(i, 1); S.dirty = true; draw(); };
const addRows = (n, q) => { const t = DT[fld(D(), n).o], has = new Set(S.draft[n] || []), v = norm(q), l = t.rows.filter(r => !has.has(r.name) && (!v || norm(idOf(t, r) + r[t.title]).includes(v))); return l.slice(0, 30).map(r => `<button class="mi two" data-a="addrow2:${n}|${h(r.name)}"><span>${h(r[t.title])}${idOf(t, r) ? `<small>${h(idOf(t, r))}</small>` : ''}</span></button>`).join('') || `<p class="hint">${T('No match')}</p>`; };
A.addrow = (n, el) => pop(el, `<input class="in" data-ar="${n}" placeholder="${T('Search')}" aria-label="${T('Search')}" autocomplete="off"><div id="arl">${addRows(n, '')}</div>`, { w: 340 });
A.addrow2 = a => { const [n, v] = a.split('|'); (S.draft[n] ||= []).push(v); S.dirty = true; closePop(); draw(); };
/* files are kept by the host first; the row holds them once it is saved */
const linkText = {};
let ATT = '';
A.attach = n => { ATT = n; $('#file').click(); };
async function addToRow(l) { for (const f of l) { const x = await api('POST', '/upload' + qs({ object: D().key, field: fld(D(), ATT).k, name: f.name, type: f.type || 'application/octet-stream' }), f); if (!x.ok) { toast(f.name + ': ' + why(x)); continue; } (S.draft[ATT] ||= []).push(x.file); S.dirty = true; } draw(); }
A.likeF = () => { live()._like ^= 1; S.draft._like ^= 1; draw(); };
A.rename = () => S.dirty ? toast(T('Save the record first')) : dlg(T('Rename'), `<label class="fd"><span>${h(fld(D(), D().title).l)}</span><input class="in" id="rn" value="${h(S.draft[D().title])}"></label>`, `<button class="bt dark" data-a="rename2">${T('Rename')}</button>`, 'sm');
A.rename2 = () => { const v = $('#rn').value.trim(); if (!v) return; S.draft[D().title] = v; live()[D().title] = v; A.close(); draw(); };
A.dup = () => { const { name, _c, _m, _by, _mby, _like, ...o } = structuredClone(S.draft); vf(D()).forEach(f => { if (f.ro || f.fix || f.t === 'Files') delete o[f.n]; }); if (D().ref) delete o[D().ref]; S.dirty = false; go({ dt: S.dt, name: '*', pre: o }); };
A.del1 = () => dlg(T('Delete'), `<p>${T('Delete')} ${h(nameOfRow(D(), S.draft))}?</p>`, `<button class="bt soft" data-a="close">${T('Cancel')}</button><button class="bt dark" data-a="del2">${T('Delete')}</button>`, 'sm');
A.del2 = () => { const u = snap(), n = S.name, nm = nameOfRow(D(), S.draft); A.close(); D().rows = D().rows.filter(r => r.name !== n); S.dirty = false; go({ dt: S.dt, keep: 1 }); toast(nm + ' ' + T('deleted'), u); };
A.print = () => { const d = D(), r = S.draft; dlg(T('Print Preview'), `<div class="pp"><h1>${h(r[d.title])}</h1><p>${h(S.dt)}${idOf(d, r) ? ' · ' + h(idOf(d, r)) : ''}</p><table class="tb">${vf(d).filter(f => f.n !== d.title && txt(d, r, f.n)).map(f => `<tr><td>${h(f.l)}</td><td>${h(txt(d, r, f.n))}</td></tr>`).join('')}</table></div>`); };

/* ---------- list tools ---------- */
let C = null;
const custom = (title, k) => { C = vf(D()).filter(f => k === 'std' ? !['Text', 'Links', 'Files', 'Percent'].includes(f.t) : f.n !== D().title && !['Text', 'Files'].includes(f.t)).map(f => ({ n: f.n, l: f.l, on: !!f[k] })); A._cols = k; dlg(title, `<div class="tw"><table class="tb cz"><tbody>${C.map((f, i) => `<tr><td><label><input type="checkbox" data-cz="${i}"${f.on ? ' checked' : ''}>${h(f.l)}</label></td></tr>`).join('')}</tbody></table></div><p class="hint">${k === 'std' ? T('Up to 6 quick filters.') : T('Up to 7 columns.')}</p>`, `<button class="bt soft" data-a="close">${T('Cancel')}</button><button class="bt dark" data-a="czSave">${T('Save')}</button>`, 'sm'); };
A.quick = () => custom(T('Customize Quick Filters'), 'std'); A.cols = () => custom(T('List Settings'), 'list');
A.czSave = () => { const d = D(), on = C.filter(f => f.on).map(f => f.n); if (A._cols === 'std') { vf(d).forEach(f => { f.std = on.includes(f.n); }); d.quick = on.slice(0, 6); delete KEPT.pins[d.key]; keepLists(); saveLayout(S.dt); } else { setCols(d, [...d.cols.filter(n => on.includes(n)), ...on.filter(n => !d.cols.includes(n))].slice(0, 7)); saveCols(d); } A.close(); draw(); };
const setCols = (d, l) => { d.cols = l; vf(d).forEach(f => { f.list = f.n === d.title || l.includes(f.n); }); };
A.askf = () => askKaby(`In the table "${D().plural}" of the app "${NAME}", I want to change the fields: `);
A.dset = () => dlg(T('Settings -') + ' ' + h(D().plural), `<label class="fd"><span>${T('Default View')}</span><select class="in" id="ds2">${Object.entries(VIEWS).map(([k, v]) => `<option value="${k}"${D().dview === k ? ' selected' : ''}>${v[0]}</option>`).join('')}</select></label><fieldset class="vs"><legend>${T('Views')}</legend>${Object.entries(VIEWS).map(([k, v]) => `<label><input type="checkbox" data-vw="${k}"${D().off.includes(k) ? '' : ' checked'}${k === 'list' ? ' disabled' : ''}>${v[0]}</label>`).join('')}</fieldset>`, `<button class="bt dark" data-a="dset2">${T('Save')}</button>`, 'sm');
A.dset2 = () => { D().off = $$('[data-vw]').filter(x => !x.checked).map(x => x.dataset.vw); D().dview = D().off.includes($('#ds2').value) ? 'list' : $('#ds2').value; if (!viewsOf(D()).includes(S.view)) S.view = 'list'; A.close(); draw(); saveLayout(S.dt); toast(T('Settings saved')); };
A.docs = () => { const d = D(); if (!d) return; dlg(h(S.dt) + ' ' + T('Documentation'), `<p>${T('The fields of this table.')}</p><div class="tw"><table class="tb"><thead><tr><th>${T('Field')}</th><th>${T('Type')}</th><th>${T('Linked to or options')}</th><th>${T('Mandatory')}</th></tr></thead>${vf(d).map(f => `<tr><td>${h(f.l)}</td><td>${f.t}</td><td>${h([].concat(f.o).join(', '))}</td><td>${f.req ? T('Yes') : ''}</td></tr>`).join('')}</table></div><p>${T('Records that link here:')} ${h(conns(S.dt).map(c => c[0]).join(', ') || T('none'))}.</p>`); };


/* ---------- home, all apps ---------- */
const viewBody = () => (MORE_VIEWS[S.view]?.body || { list: listBody, report: reportBody, dashboard: dashBody, kanban: kanBody }[S.view])() + (PARTS.total && !['list', 'report', 'dashboard'].includes(S.view) ? `<div class="pg">${PARTS.total()}</div>` : '');
const homeBody = () => moduleHeader({ kind: 'home', icon: APPS[S.app].icon, title: S.app }) + `<div class="ho">${boardHtml()}</div>`;

// <search-hint>
// One search box per module. A desktop window can contain a phone-sized pane.
let searchHintBinding, searchHintMeasure;
function watchSearchHint(input, short, full) {
  if (searchHintBinding && searchHintBinding.input === input && searchHintBinding.short === short && searchHintBinding.full === full) return;
  searchHintBinding?.observer.disconnect();
  searchHintBinding = null;
  if (!input) return;
  input.placeholder = short;
  if (!full || full === short || typeof ResizeObserver !== 'function') return;
  const measure = searchHintMeasure ||= document.createElement('canvas').getContext('2d');
  if (!measure) return;
  const observer = new ResizeObserver(([entry]) => {
    if (observer !== searchHintBinding?.observer || !input.isConnected || entry?.target !== input) return;
    const style = getComputedStyle(input);
    measure.font = style.font || `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    // contentRect excludes padding, but not the native search cancel affordance.
    const reserve = input.type === 'search' ? 22 : 4;
    const hint = measure.measureText(full).width + reserve <= entry.contentRect.width ? full : short;
    if (input.placeholder !== hint) input.placeholder = hint;
  });
  searchHintBinding = { observer, input, short, full };
  observer.observe(input);
}
// </search-hint>

/* ---------- draw + events ---------- */
function draw() {
  const f = document.activeElement, k = f?.dataset?.k, p = k && f.selectionStart, m = $('#main'), t = m.scrollTop, lt = $('.lw')?.scrollTop || 0; drawSide(); sync(); remember(); const pt = $('.pk')?.scrollTop || 0;
  if (S.name && S.name !== '*' && !S.dirty) { const r = live(); if (r) S.draft = structuredClone(r); else { S.name = null; S.peek = false; } }
  const list = () => listHead() + `<div id="body" class="v-${S.view}">${viewBody()}</div>`;
  const page = S.page === 'home' ? homeBody() : S.page !== 'doc' ? PARTS.pages[S.page]() : S.name && !S.peek ? formBody() : list() + (S.name ? `<section class="pk" aria-label="${h(S.dt)}">${formBody()}</section>` : '');
  if (!KEEP.some(f => f(m, page))) m.innerHTML = page;
  if ($('.pk')) { $('.pk').scrollTop = pt; $$('.lr,article').forEach(x => x.dataset.a === `openRec:${S.dt}/${S.name}` && x.classList.add('cur')); }
  if (BR) { const c = bCtx(); if (BR.c !== c) { BR.t = ''; BR.c = c; } drawBr();  }
  PARTS.after.forEach(fn => fn());
  const search = $('#lq[data-search-hint]');
  watchSearchHint(search, T('Search'), search?.dataset.searchHint);
  m.scrollTop = t; if ($('.lw')) $('.lw').scrollTop = lt; if (k) { const n = $(`[data-k="${CSS.escape(k)}"]`); if (n) { n.focus({ preventScroll: true }); try { n.setSelectionRange(p, p); } catch { } } }
}
let downAt = null; document.addEventListener('pointerdown', e => { downAt = e.target; }, true);
/* a click beside the open record, or beside the phone menu, closes it; what was clicked still works */
const outside = e => {
  const t = e.target; if (popAt || BR || $('#dlg').open || !t.isConnected || t.closest('#pop,#toast,#dlg')) return t;
  if (document.body.classList.contains('nav') && !t.closest('#side,.burger')) { document.body.classList.remove('nav'); return null; }
  if (!S.peek || !S.name || t.closest('.pk,#side') || !t.closest('#main') || downAt?.closest?.('.pk')) return t;
  const b = t.closest('[data-a]'), k = t.closest('[data-k]')?.dataset.k, a = b?.dataset.a; if (/^(openRec|nav|add|view|full|shut)\b/.test(a || '')) return t;
  A.shut(); if (S.name) return null;
  if (k) $(`[data-k="${CSS.escape(k)}"]`)?.focus(); return a ? $(`#main [data-a="${CSS.escape(a)}"]`) : null;
};
document.addEventListener('click', e => {
  const o = outside(e); if (!o) return;
  const b = o.closest('[data-a]'); if (e.target.closest('.cb,.bs')) return;
  if (!b) { if (!e.target.closest('#pop') && !e.target.closest('[data-link]')) closePop(); if (e.target.id === 'main' || e.target.id === 'shade') document.body.classList.remove('nav'); return; }
  if (b.tagName === 'A') e.preventDefault(); if (b.disabled) return;
  const s = b.dataset.a, i = s.indexOf(':'), fn = i < 0 ? s : s.slice(0, i), arg = i < 0 ? '' : s.slice(i + 1), inPop = b.closest('#pop'), at = popAt; if (!inPop && popAt && popAt !== b) closePop();
  const r = A[fn]?.(arg, b, e); if (inPop && r !== 'keep' && popAt === at) closePop();
});
document.addEventListener('input', e => { const t = e.target, q = t.dataset;
  if (q.ar) { $('#arl').innerHTML = addRows(q.ar, t.value); return; }
  if (q.ir && t.tagName === 'INPUT' && t.type !== 'checkbox') { const [i, n] = [+q.ir.slice(0, q.ir.indexOf('.')), q.ir.slice(q.ir.indexOf('.') + 1)], f = fld(D(), n); if (q.il) { const [v, w] = fit(D(), f, t.value); I.recs[i].r[n] = v; I.recs[i].w[n] = w; t.classList.toggle(f.req ? 'need' : 'gap', !v); return impCount(); } I.recs[i].r[n] = t.type === 'number' ? (t.value === '' ? '' : +t.value) : t.value; t.classList.toggle(f.req ? 'need' : 'gap', !t.value); return impCount(); }
  if (q.e && q.link) { const d = DT[q.link], v = t.value.trim(), x = d.rows.find(r => norm(r[d.title]) === norm(v)); S.draft[q.e] = x ? x.name : ''; if (v && !x) linkText[q.e] = v; else delete linkText[q.e]; t.closest('.bad')?.classList.remove('bad'); mark(); linkPop(t); }
  else if (q.e && t.type !== 'checkbox') { S.draft[q.e] = t.type === 'number' ? (t.value === '' ? '' : +t.value) : t.value; t.closest('.bad')?.classList.remove('bad'); mark(); }
  else if (q.es) { E[q.es].l = t.value; $('#ep') && (() => { const v = E[q.es]; let s = null; $('#ep').innerHTML = E.map(e => { if (!e.sub) s = e; return e.off || (e.sub && s?.off) ? '' : `<div class="${e.sub ? 'sub' : ''}">${h(e.l)}</div>`; }).join(''); })(); } });
document.addEventListener('change', e => { const t = e.target, q = t.dataset;
  if (q.io) { I.recs[q.io].on = t.checked; return impCount(); }
  if (q.ir) { if (t.tagName === 'SELECT' || t.type === 'checkbox') { const k = q.ir.indexOf('.'); I.recs[+q.ir.slice(0, k)].r[q.ir.slice(k + 1)] = t.type === 'checkbox' ? t.checked : t.value; } return drawImp(); }
  if (t.id === 'ifile') { addFiles(t.files); t.value = ''; return; }
  if (q.e && t.type === 'checkbox') { S.draft[q.e] = t.checked; mark(); }
  else if (q.sh) { const was = S.draft[q.sh]; S.draft[q.sh] = t.value; if (!A.save() && $('#dlg').open) { S.draft[q.sh] = was; draw(); } }
  else if (q.st) { const u = snap(), r = D().rows.find(r => r.name === q.st); r[D().status] = t.value; r._m = Date.now(); draw(); toast(`${nameOfRow(D(), r)}: ${t.value}`, u); }
  else if (q.c) { if (q.c === 'all') { S.sel = new Set(t.checked ? $$('.lr [data-c]').map(x => x.dataset.c) : []); } else if (q.c === 'per') { S.per = +t.value; S.pg = 0; } else if (q.c === 'bulk') return t.value && bulk(t.value); else t.checked ? S.sel.add(q.c) : S.sel.delete(q.c); draw(); }
  else if (q.cz) { C[q.cz].on = t.checked; if (C.filter(f => f.on).length > (A._cols === 'std' ? 6 : 7)) { C[q.cz].on = t.checked = false; } }
    else if (q.x) { const p = t.closest('.ed').querySelector('.ec'); p.focus(); if (q.x === 'table') { if (t.value) document.execCommand('insertHTML', false, `<table>${('<tr>' + '<td><br></td>'.repeat(+t.value) + '</tr>').repeat(+t.value)}</table><p><br></p>`); t.value = ''; } else document.execCommand(q.x, false, t.value); }
  else if (t.id === 'file') { const l = [...t.files]; t.value = ''; addToRow(l); } });
function linkPop(t) { const d = DT[t.dataset.link], v = norm(t.value); if (!d) return; const l = d.rows.filter(r => !v || norm(idOf(d, r) + r[d.title]).includes(v)).slice(0, 8); closePop(); pop(t, l.map(r => `<button class="mi two" data-a="pick:${h(r.name)}"><span>${h(r[d.title])}${idOf(d, r) ? `<small>${h(idOf(d, r))}</small>` : ''}</span></button>`).join('') + (t.dataset.e ? `${l.length ? '<hr>' : ''}${mi('plus', T('Create a new') + ' ' + d.name, 'mknew:' + d.name)}` : l.length ? '' : `<p class="hint">${T('No match')}</p>`), { w: Math.max(180, t.offsetWidth), focus: false, keep: 1 }); }
document.addEventListener('focusin', e => { if (e.target.dataset?.link && popAt !== e.target) linkPop(e.target); });
A.pick = v => { const t = popAt; delete linkText[t.dataset.e]; S.draft[t.dataset.e] = v; mark(); closePop(); draw(); };
A.mknew = n => go({ dt: n, name: '*' });
document.addEventListener('keydown', e => { const t = e.target, m = e.metaKey || e.ctrlKey;
  if (m && e.key === 's') { e.preventDefault(); if (S.name) A.save(); } else if (m && e.key === 'b' && wide() && !$('#dlg').open) { e.preventDefault(); A.sidefold(); }
  else if (e.key === 'Escape') {
    if (popAt) { const p = popAt; closePop(); p.focus(); e.preventDefault(); }
    else if (document.body.classList.contains('nav') && !$('#dlg').open) { e.preventDefault(); A.menu(); }
    else if (S.peek && S.name && !$('#dlg').open && !t.closest('#side')) { e.preventDefault(); A.shut(); }
  }
  else if (e.key === 'Enter' && t.id === 'com' && t.value.trim()) { const v = t.value.trim(); t.value = ''; cAct('add', { at: { object: D().key, record: S.name }, text: v }); }
  else if (e.key === 'Enter' && t.id === 'sq') { e.preventDefault(); A.sgo(); }
  else if (e.key === 'Enter' && t.id === 'svn') A.saveView2(); else if (e.key === 'Enter' && t.id === 'rn') A.rename2(); else if (e.key === 'Enter' && t.dataset.es) { E[t.dataset.es].edit = 0; drawEs(); }
  else if (t.classList?.contains('gr') && /^Arrow/.test(e.key)) { e.preventDefault(); let i = +t.parentElement.dataset.i; if (e.key === 'ArrowUp') i = moveEs(i, i - 1); else if (e.key === 'ArrowDown') i = moveEs(i, i + block(i) + 1); else if (E[i].to !== 'section') { E[i].sub = e.key === 'ArrowRight'; fixSub(); } drawEs(); $(`.er[data-i="${i}"] .gr`).focus(); }
  else if (/^Arrow(Up|Down)$/.test(e.key) && popAt && !t.matches('select,textarea') ) { const l = $$('#pop button'), i = l.indexOf(document.activeElement); if (l.length) { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); } } });
document.addEventListener('focusout', e => { if (e.target.dataset?.es !== undefined && E?.[e.target.dataset.es]) { E[e.target.dataset.es].edit = 0; setTimeout(() => $('#el') && drawEs(), 150); } });
$('#dlg').addEventListener('close', () => { document.body.append($('#pop'), $('#toast')); closePop(); if (!$('#dlg').className.includes('x')) E = null; });
addEventListener('resize', closePop);
