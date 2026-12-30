/* ---------- audit trail: the journal of the record, as the app keeps it ---------- */
const LOG = {};
const auV = (f, v, names) => { if (v === null || v === undefined || v === '') return ''; if (!f) return typeof v === 'string' ? v : JSON.stringify(v); const s = f.t === 'Link' || f.t === 'Links' ? [].concat(v).map(x => names[x] || titleOf(f.o, x)).filter(Boolean).join(', ') : f.t === 'Check' ? (v ? T('Yes') : T('No')) : f.t === 'Files' ? [].concat(v).map(x => x.name).join(', ') : [].concat(inOf(f, v)).join(', '); return s.length > 160 ? s.slice(0, 160) + '…' : s; };
const auWho = e => e.sign?.agent?.name || (e.who === 'agent' ? 'Kaby' : e.sign?.person?.name || (e.who === 'person' ? who('person') : 'Kybernos'));
async function aboutRow() { const id = S.name, d = D(); if (!id || id === '*' || String(id).startsWith('new-')) return; const r = await api('GET', '/journal' + qs({ object: d.key, record: id, limit: 100 })); if (!r.ok) return; const was = JSON.stringify(LOG[id]?.length); LOG[id] = r.entries; if (S.name === id && !typing() && (S.ct === 'audit' || was !== JSON.stringify(r.entries.length))) draw(); }
const auditHtml = r => { const d = D(), l = LOG[r.name]; if (!l) return `<p class="hint">${T('Reading the journal…')}</p>`; const K = { create: T('Record created'), delete: T('Record deleted'), restore: T('Record restored') };
  return `<div class="tw"><table class="tb au"><thead><tr><th>${T('When')}</th><th>${T('Who')}</th><th>${T('Field')}</th><th>${T('Before')}</th><th>${T('After')}</th></tr></thead><tbody>${l.map(e => { const t = `<td>${agoL(+new Date(e.at))}</td><td>${h(auWho(e))}</td>`; return K[e.kind] ? `<tr>${t}<td colspan="3">${K[e.kind]}</td></tr>` : e.changes.filter(x => !LAY[d.key]?.mute?.includes(x.field)).map(x => { const f = [...vf(d), ...d.kept].find(y => y.k === x.field); return `<tr>${t}<td>${h(f?.l || x.field)}</td>${e.aged || x.secret ? `<td colspan="2"><i>${T('Not shown')}</i></td>` : `<td class="bf">${h(auV(f, x.from, e.names)) || `<i>${T('Empty')}</i>`}</td><td>${h(auV(f, x.to, e.names)) || `<i>${T('Empty')}</i>`}</td>`}</tr>`; }).join(''); }).join('')}</tbody></table></div>`; };
A.ct = t => { S.ct = t; draw(); if (t === 'audit') aboutRow(); };

/* ---------- boards: the home page and the Dashboard view share the same blocks ---------- */
const BOARDS = {}; let BE = null;
const BT = { number: [T('Number'), 'hash', 1], bars: [T('Bar chart'), 'chart-bar', 2], donut: [T('Status ring'), 'chart-pie', 2], list: [T('List'), 'list', 2], links: [T('Shortcuts'), 'layout-grid', 4], text: [T('Free text'), 'type', 4] };
/* the blocks a file of its own draws: (block, its records, its title, its place) */
const BLOCK_BODY = {};
const bkey = () => S.page === 'home' ? 'home' : D()?.key ?? S.page;
const apDts = () => APPS[S.app].side.filter(e => DT[e.to] && !e.off);
/* how many records are in a status: the first of `st` that the table has */
const stdNum = (k, st, l) => { const d = BYKEY[k], f = d?.status && fld(d, d.status), o = f && st.map(k2 => f.o.find(x => f.keys[x] === k2)).find(Boolean); return o && { t: 'number', dt: d.name, l, f: [[d.status, '=', o]] }; };
function stdBoard() {
  if (S.page === 'home' && APP.home) return APP.home().filter(Boolean);
  if (S.page === 'home' && (BYKEY.test_run || BYKEY.bug)) return [stdNum('test_run', ['running'], T('Test Runs in progress')), stdNum('bug', ['open'], T('Open Bugs')), stdNum('bug', ['to_verify', 'fixed'], T('Bugs to verify')), stdNum('test_case', ['failed'], T('Failed Cases')), { t: 'links', l: T('Shortcuts') }].filter(Boolean);
  if (S.page === 'home') return [...apDts().slice(0, 4).map(e => { const d = DT[e.to], o = d.status && fld(d, d.status).o[0]; return { t: 'number', dt: e.to, l: (o ? o + ' ' : '') + e.l, f: o ? [[d.status, '=', o]] : [] }; }), { t: 'links', l: T('Shortcuts') }];
  const d = D(), o = d.status && fld(d, d.status).o[0];
  return [{ t: 'number', dt: d.name, l: T('Total'), f: [] }, { t: 'number', dt: d.name, l: T('Created in the last 7 days'), f: [], days: 7 }, ...(o ? [{ t: 'number', dt: d.name, l: o, f: [[d.status, '=', o]] }, { t: 'number', dt: d.name, l: T('Done'), f: [], m: 'done' }] : []), ...vf(d).filter(f => ['Select', 'Link'].includes(f.t)).slice(0, 4).map(f => ({ t: 'bars', dt: d.name, by: f.n, f: [] }))];
}
const board = () => BOARDS[bkey()] || stdBoard();
const setBoard = b => { const k = bkey(), old = BOARDS[k]; BOARDS[k] = b; draw(); saveLayout(k); return () => { if (old) BOARDS[k] = old; else delete BOARDS[k]; saveLayout(k); }; };
const bRows = b => { const d = DT[b.dt], own = S.page !== 'home' && b.dt === S.dt ? vst().flt : []; return d.rows.filter(r => [...(b.f || []), ...own].every(f => match(d, r, f)) && (!b.days || r._c > Date.now() - b.days * 864e5)); };
const doneOf = (d, rs) => rs.length ? Math.round(rs.filter(r => d.done.includes(r[d.status])).length / rs.length * 100) : 0;
const bTitle = b => b.l || (b.t === 'bars' ? `${b.dt} ${T('by')} ${fld(DT[b.dt], b.by)?.l}` : b.t === 'text' ? '' : b.t === 'links' ? T('Shortcuts') : b.dt);
function ring(d, rs, act) {
  const st = fld(d, d.status).o.map(o => [o, rs.filter(r => r[d.status] === o).length]), n = rs.length, C = 2 * Math.PI * 44, live = st.filter(x => x[1]), gap = live.length > 1 ? 2.5 : 0; let at = 0;
  return `<div class="rg"><div class="dn"><svg viewBox="0 0 110 110" role="img" aria-label="${doneOf(d, rs)}% ${doneLabel(d)}"><circle cx="55" cy="55" r="44" class="tr"/>${live.map(([o, k]) => { const L = k / n * C, x = `<circle cx="55" cy="55" r="44" stroke="${HUE[d.colors[o] || 'gray']}" stroke-dasharray="${Math.max(1, L - gap)} ${C}" stroke-dashoffset="${-at}"><title>${h(o)}: ${k}</title></circle>`; at += L; return x; }).join('')}</svg><p><b>${doneOf(d, rs)}%</b>${doneLabel(d)}</p></div><div class="ld">${st.map(([o, k]) => `<button data-a="${act(o)}"><i class="dot ${d.colors[o] || 'gray'}"></i><span>${h(o)}</span><b>${k}</b><small>${n ? Math.round(k / n * 100) : 0}%</small></button>`).join('')}</div></div>`;
}
function bBlock(b, i) {
  const d = DT[b.dt], rs = d ? bRows(b) : [], t = h(bTitle(b)), act = k => `bdr:${i}|${h(k)}`; let c = '';
  if (b.t === 'number') c = `<button class="card" data-a="bopen:${i}"><span>${t}</span><strong>${b.m === 'done' ? doneOf(d, rs) + '%' : rs.length}</strong></button>`;
  else if (b.t === 'bars') { const f = fld(d, b.by), l = f ? count(d, rs, f) : [], mx = Math.max(1, ...l.map(x => x[1])); c = `<section class="card"><h3>${t}</h3>${l.slice(0, 12).map(([k, n]) => `<button class="br" data-a="${act(k)}" title="${h(k)}: ${n}"><span>${h(k)}</span><i><b style="width:${n / mx * 100}%"></b></i><em>${n}</em></button>`).join('') || `<p class="no">${T('No data')}</p>`}</section>`; }
  else if (b.t === 'donut') c = `<section class="card"><h3>${t}</h3>${ring(d, rs, act)}</section>`;
  else if (b.t === 'list') c = `<section class="card"><h3>${t}<button class="lk" data-a="bopen:${i}">${rs.length} ${T('in total')}</button></h3>${[...rs].sort((x, y) => y._m - x._m).slice(0, b.n || 5).map(r => `<button class="tl" data-a="openRec:${h(b.dt)}/${h(r.name)}"><span>${h(r[d.title])}</span>${d.status ? badge(d, r[d.status]) : `<small>${h(idOf(d, r))}</small>`}</button>`).join('') || `<p class="no">${T('No data')}</p>`}</section>`;
  else if (BLOCK_BODY[b.t]) c = BLOCK_BODY[b.t](b, rs, t, i);
  else if (b.t === 'links') c = `<div><h3>${t}</h3><div class="sc">${apDts().filter(e => !b.to?.length || b.to.includes(e.to)).map(e => `<button data-a="nav:${h(e.to)}">${ic(e.i)}<span>${h(e.l)}</span><em>${DT[e.to].rows.length}</em></button>`).join('')}</div></div>`;
  else c = `<section class="tx">${t ? `<h3>${t}</h3>` : ''}<p>${h(b.text)}</p></section>`;
  return `<div class="bk w${b.w || BT[b.t][2]}" data-bk="${i}"${BR ? ' draggable="true"' : ''}>${c}</div>`;
}
const boardHtml = () => `<div class="gd">${board().map(bBlock).join('') || `<p class="hint">${T('This page is empty. Add a block to start.')}</p>`}</div>`;
/* Kaby Comment can edit a block on Home or on the table dashboard. */
const isBoard = () => S.page === 'home' ? PARTS.chrome?.boardHome !== false : S.page === 'doc' && S.view === 'dashboard' && !S.name;
function bTools() {
  if (!isBoard()) return ''; const i = BR.el?.matches?.('.bk') ? +BR.el.dataset.bk : -1, l = board(), b = (a, i, t) => `<button class="bt soft" data-a="${a}">${ic(i, 14)}<span>${t}</span></button>`, x = (a, i, t, off) => `<button class="ib soft" data-a="${a}" aria-label="${t}"${off ? ' disabled' : ''}>${ic(i, 15)}</button>`;
  if (i < 0 || !l[i]) return '';
  const w = l[i].w || BT[l[i].t][2]; return `<div class="bto">${b('bchg:' + i, 'pencil', T('Change'))}${x(`bmv:${i}|${i - 1}`, 'chevron-left', T('Move earlier'), !i)}${x(`bmv:${i}|${i + 1}`, 'chevron-right', T('Move later'), i > l.length - 2)}<span class="seg" role="group" aria-label="${T('Width')}">${[[1, '¼'], [2, '½'], [4, T('Full')]].map(([n, t]) => `<button data-a="bw:${i}|${n}" aria-pressed="${w === n}" aria-label="${{ 1: T('Quarter'), 2: T('Half'), 4: T('Full') }[n]} ${T('width')}">${t}</button>`).join('')}</span><span class="sp"></span>${x('brm:' + i, 'x', T('Remove'))}</div>`;
}
A.bstd = () => { const k = bkey(), old = BOARDS[k]; delete BOARDS[k]; draw(); saveLayout(k); toast(T('Back to the standard page'), () => { if (old) BOARDS[k] = old; saveLayout(k); }); };
const bGo = (b, extra) => { if (BR) return; V[b.dt] = { ...vst(b.dt), ...(b.productView ? { say: '' } : {}), flt: [...(b.f || []).map(f => [...f]), ...extra] }; go({ dt: b.dt, view: b.productView || 'list' }); };
A.bopen = i => bGo(board()[i], []);
A.bdr = a => { const j = a.indexOf('|'), b = board()[+a.slice(0, j)], v = a.slice(j + 1), n = b.t === 'donut' ? DT[b.dt].status : b.by; bGo(b, [v === T('Not Set') ? [n, '!set', ''] : [n, '=', v]]); };
const bMove = (i, j) => { const l = [...board()]; if (j < 0 || j >= l.length) return; l.splice(j, 0, l.splice(i, 1)[0]); setBoard(l); };
A.bmv = a => { const [i, j] = a.split('|').map(Number); bMove(i, j); bPick(j); };
const bPick = i => { const e = BR && $$('.bk')[i]; if (e) choose(e); };
A.bw = a => { const [i, w] = a.split('|').map(Number); setBoard(board().map((b, j) => j === i ? { ...b, w } : b)); };
A.brm = i => { if (BR) { BR.t = ''; BR.el = null; } bDrop(i); };
const bDrop = i => toast(T('Block removed'), setBoard(board().filter((_, j) => j !== +i)));
A.badd = () => { BE = { i: -1, b: { t: 'bars', dt: S.page === 'home' ? apDts()[0]?.to || Object.keys(DT)[0] : S.dt } }; bForm(); };
A.bchg = i => { BE = { i: +i, b: structuredClone(board()[i]) }; closePop(); bForm(); return 'keep'; };
const byF = d => vf(d).filter(f => ['Select', 'Link'].includes(f.t));
function bForm() {
  const b = BE.b, d = DT[b.dt], sel = (l, k, o, v) => `<label class="fd"><span>${l}</span><span class="qf sel w"><select data-bf="${k}">${o.map(([x, t]) => `<option value="${h(x)}"${x === v ? ' selected' : ''}>${h(t)}</option>`).join('')}</select>${ic('chevrons-up-down', 14)}</span></label>`, data = !['links', 'text', 'panel'].includes(b.t);
  if (b.t === 'bars' && !byF(d).some(f => f.n === b.by)) b.by = byF(d)[0]?.n; const st = d?.status && data ? fld(d, d.status).o : null, cur = st && (b.f || []).find(f => f[0] === d.status && f[1] === '=')?.[2];
  dlg(BE.i < 0 ? T('Add Block') : T('Change Block'), `${sel(T('Type'), 't', Object.entries(BT).filter(([k]) => k === 'panel' ? b.t === k : k !== 'donut' || !d || d.status).map(([k, v]) => [k, v[0]]), b.t)}${data ? sel(T('Records'), 'dt', Object.keys(DT).filter(n => (b.t !== 'donut' || DT[n].status) && (b.t !== 'bars' || byF(DT[n]).length)).map(n => [n, n]), b.dt) : ''}${b.t === 'bars' ? sel(T('Group by'), 'by', byF(d).map(f => [f.n, f.l]), b.by) : ''}${st && b.t !== 'donut' ? sel(fld(d, d.status).l, 'st', [['', T('Any')], ...st.map(o => [o, o])], cur || '') : ''}<label class="fd"><span>${T('Title')}</span><input class="in" data-bf="l" value="${h(b.l)}" placeholder="${h(bTitle({ ...b, l: '' }))}"></label>${b.t === 'text' ? `<label class="fd"><span>Text</span><textarea class="in" data-bf="text">${h(b.text)}</textarea></label>` : ''}`, `<button class="bt soft" data-a="close">${T('Cancel')}</button><button class="bt dark" data-a="bsave">${T('Save')}</button>`, 'sm');
  if (BE.i < 0) PARTS.blockModes?.();
}
document.addEventListener('input', e => { const k = e.target.dataset?.bf; if (k && e.target.tagName !== 'SELECT') BE.b[k] = e.target.value; });
document.addEventListener('change', e => { const k = e.target.dataset?.bf, v = e.target.value; if (!k || e.target.tagName !== 'SELECT') return; const b = BE.b, d = DT[b.dt]; if (k === 'st') { b.f = (b.f || []).filter(f => f[0] !== d.status); if (v) b.f.push([d.status, '=', v]); } else { b[k] = v; if (k === 'dt') { b.f = []; delete b.by; b.l = ''; } if (k === 't') { delete b.w; b.dt ||= apDts()[0]?.to; if (v === 'donut' && !DT[b.dt].status) b.dt = Object.keys(DT).find(n => DT[n].status); if (v === 'bars' && !byF(DT[b.dt]).length) b.dt = Object.keys(DT).find(n => byF(DT[n]).length); } } bForm(); $(`[data-bf="${k}"]`)?.focus(); });
A.bsave = () => {
  const b = cleanB(BE.b); if (!b) return toast(T('This block needs a type and records'));
  if (BE.home) return PARTS.addHome(b);
  const l = [...board()]; if (BE.i < 0) l.push(b); else l[BE.i] = b; A.close(); setBoard(l);
};
const linkVal = (d, n, v) => { const l = fld(d, n); return l?.t === 'Link' && DT[l.o] ? DT[l.o].rows.find(z => norm(z[DT[l.o].title]) === norm(v))?.name || v : v; };
function cleanB(b) {
  if (!b || typeof b !== 'object' || !Object.hasOwn(BT, b.t)) return null; const s = (v, n) => String(v ?? '').trim().slice(0, n), o = { t: b.t, l: s(b.l, 60) };
  if ([1, 2, 3, 4].includes(+b.w)) o.w = +b.w;
  if (b.t === 'text') { o.text = s(b.text, 600); return o.text || o.l ? o : null; }
  if (b.t === 'links') { const to = [].concat(b.to || []).filter(n => apDts().some(e => e.to === n)); if (to.length) o.to = to; return o; }
  if (b.t === 'panel') return panelOf(b.k) ? { ...o, k: b.k } : null;
  if (!Object.hasOwn(DT, b.dt)) return null; const d = DT[b.dt]; o.dt = b.dt;
  o.f = (Array.isArray(b.f) ? b.f : []).filter(f => Array.isArray(f) && (f[0] === '*' || fld(d, f[0])) && Object.hasOwn(OPS, f[1])).map(f => [f[0], f[1], s(linkVal(d, f[0], s(f[2], 80)), 80)]);
  if (APP.id === 'products' && d.key === 'product') {
    for (const f of b.f || []) {
      if (!Array.isArray(f)) continue;
      const [n, op, v] = f;
      if (op === 'flag' && flagOf(d, n)) o.f.push([n, op, '']);
      if (Array.isArray(v) && ((op === 'word' && n === '*') || (['in', 'range'].includes(op) && fld(d, n)))) o.f.push([n, op, v.slice()]);
    }
    if (['gallery', 'kanban', 'list'].includes(b.productView)) o.productView = b.productView;
  }
  if (+b.days > 0) o.days = Math.min(3650, +b.days); if (b.m === 'done' && d.status) o.m = 'done'; if (+b.n > 0) o.n = Math.min(10, Math.round(+b.n));
  if (b.t === 'bars') { if (!byF(d).some(f => f.n === b.by)) return null; o.by = b.by; } if (b.t === 'donut' && !d.status) return null; return o;
}
let bDrag = -1;
document.addEventListener('dragstart', e => { const c = e.target.closest?.('[data-bk]'); if (c) { bDrag = +c.dataset.bk; e.dataTransfer.setData('text/plain', ''); e.dataTransfer.effectAllowed = 'move'; } });
document.addEventListener('dragover', e => { const c = bDrag >= 0 && e.target.closest?.('[data-bk]'); if (c) { e.preventDefault(); $$('.bk.to').forEach(x => x !== c && x.classList.remove('to')); c.classList.add('to'); } });
document.addEventListener('drop', e => { const c = bDrag >= 0 && e.target.closest?.('[data-bk]'); if (c) { e.preventDefault(); bMove(bDrag, +c.dataset.bk); } });
document.addEventListener('dragend', () => { bDrag = -1; $$('.bk.to').forEach(x => x.classList.remove('to')); });

/* ---------- a record opens beside its list, and can take the full page ---------- */
A.shut = () => go({ dt: S.dt, keep: 1 });
A.full = () => { S.peek = false; draw(); $('#main').scrollTop = 0; };
A.beside = () => { S.peek = true; draw(); };
