/* kybernos-db screens: what the modules without an app share (Apps first, then Workspaces, Creations, AI providers). Loaded after ideas.js, before the module.
   Their rows come from other routes: a module fills `MK.recs[<table>]`, says how one change is written (`MK.put[<table>](record, field, value)`: true, or the sentence that says why not), and opens with `kitStart`.
   A record is read as text; a click on a word turns it into a field, a click elsewhere saves it. */
const fe = (fr, en) => LANG === 'fr' ? fr : en;
/* the K of Kaby, as in agents.js */
ICONS['kaby-comment'] = '<g transform="translate(3.1 2) scale(.555)" stroke="none"><g fill="currentColor"><path d="M0 0h13v36H0z"/><path d="M21 0h10L13 28.3V12.6zM13 22l9 14h10.500L20.300 16.800H13z"/></g><g fill="#f2372a"><circle cx="6.5" cy="7.5" r="3.4"/><circle cx="6.5" cy="18" r="3.4"/><circle cx="6.5" cy="28.5" r="3.4"/></g></g>';
Object.assign(ICONS, { plug: '<path d="M12 22v-5" /> <path d="M9 8V2" /> <path d="M15 8V2" /> <path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" />', radio: '<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9" /> <path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5" /> <circle cx="12" cy="12" r="2" /> <path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5" /> <path d="M19.1 4.9C23 8.8 23 15.1 19.1 19" />', webhook: '<path d="M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2" /> <path d="m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06" /> <path d="m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8" />', settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /> <circle cx="12" cy="12" r="3" />', braces: '<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1" /> <path d="M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1" />', 'rotate-ccw': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /> <path d="M3 3v5h5" />', clock: '<circle cx="12" cy="12" r="10" /> <polyline points="12 6 12 12 16 14" />', bot: '<path d="M12 8V4H8" /> <rect width="16" height="12" x="4" y="8" rx="2" /> <path d="M2 14h2" /> <path d="M20 14h2" /> <path d="M15 13v2" /> <path d="M9 13v2" />', 'log-in': '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /> <polyline points="10 17 15 12 10 7" /> <line x1="15" x2="3" y1="12" y2="12" />', 'external-link': '<path d="M15 3h6v6" /> <path d="M10 14 21 3" /> <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />' });
const MK = { recs: {}, put: {}, open: '', filt: {}, pg: {}, busy: 0 };
const M = (k, n) => MK.recs[k]?.find(x => x.id === n), T1 = k => BYKEY[k], opensR = (k, n) => `openRec:${T1(k).name}/${n}`;
const F1 = (key, label, type = 'text', more) => ({ key, label, type, ...more }), OP = l => ({ options: l.map(([key, label, color]) => ({ key, label, color })) });
const tip = t => `<button class="mhp" data-mktip="${h(t)}" aria-label="${fe('Aide : ', 'Help: ')}${h(t)}">${ic('info', 14)}</button>`;
/* `i`: an icon or a picture; `t`, `sub`: words, or markup when they start with « < » */
const it = (i, t, sub = '', end = '', a = '', help = '') => `<${a ? `button data-a="${h(a)}"` : 'div'}>${String(i).startsWith('<') ? i : `<i class="mic">${ic(i, 17)}</i>`}<span>${help ? `<u class="mth">${h(t)}${tip(help)}</u>` : h(t)}${sub ? `<small>${h(sub)}</small>` : ''}</span>${end}</${a ? 'button' : 'div'}>`;
const sec = (t, l, more = '', hint = '', help = '') => sect(t, (Array.isArray(l) ? lines(l) : l) + (hint ? `<p class="hint">${hint}</p>` : ''), more).replace(`<span>${h(t)}</span>`, `<span>${h(t)}${help ? tip(help) : ''}</span>`);
const go1 = ic('chevron-right', 15), bdg = (t, c = 'gray') => `<span class="bd ${c}">${h(t)}</span>`;
const sw = (path, on, label, reason = '') => `<button class="msw" role="switch" data-a="mkflip:${h(path)}" data-k="${h(path)}" aria-checked="${!!on}" aria-label="${h(label)}"${reason ? ` disabled title="${h(reason)}"` : ''}><i></i></button>`;
const pick = (path, opts, v, label) => `<select class="med mkp" data-mk="${h(path)}" data-k="${h(path)}" aria-label="${h(label)}">${opts.map(([k, l]) => `<option value="${h(k)}"${k === v ? ' selected' : ''}>${h(l)}</option>`).join('')}</select>`;
const ed = (path, v, label, c = '', long1 = 0) => MK.open === path ? long1 ? `<textarea class="in med ${c}" rows="${long1}" data-mk="${h(path)}" data-was="${h(v)}" aria-label="${h(label)}">${h(v)}</textarea>` : `<input class="in med ${c}" data-mk="${h(path)}" data-was="${h(v)}" value="${h(v)}" aria-label="${h(label)}">` : `<button class="med ${c}${v ? '' : ' no'}" data-a="mkedit:${h(path)}" data-k="${h(path)}" aria-label="${h(label + (v ? ', ' + v : ''))}">${h(v || label)}${ic('pencil', c.includes('big') ? 15 : 13)}</button>`;
const row1 = (i, l, path, v, help = '', none = '') => `<div class="mkr"><i class="mic">${ic(i, 17)}</i><span><small>${h(l)}${help ? tip(help) : ''}</small>${ed(path, v, none || l)}</span></div>`;
/* a path is « table|record|field.field » */
const at = path => { const i = path.indexOf('|'), j = path.lastIndexOf('|'), k = path.slice(0, i), n = path.slice(i + 1, j), full = path.slice(j + 1), p = full.split('.'), last = p.pop(); let o = M(k, n); for (const x of p) o = o?.[x]; return [o, last, k, n, full]; };
/* one change: shown at once, written, taken back when it could not be */
const setP = async (path, v) => {
  const [o, f, k, n, full] = at(path), x = M(k, n); if (!o) return false; const was = o[f]; o[f] = v; fillAll(); redraw(path); MK.busy++; let r; try { r = await MK.put[k](x, full, v, was); } catch { r = false; } finally { MK.busy--; }
  if (r !== true) { o[f] = was; toast(typeof r === 'string' ? r : fe('Pas enregistré. Réessaie.', 'Not saved. Try again.')); } else toast(fe('Enregistré', 'Saved')); fillAll(); if (!typing1()) redraw(path); return r === true;
};
const typing1 = () => !!document.activeElement?.matches?.('#main :is(input,textarea)');
/* a list can stand in a window: then the window is the one to draw again */
const reD = () => { MK.dlg && $('#dlg').open ? MK.dlg() : draw(); }, redraw = k => { reD(); if (k) $(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true }); };
const askK = t => { if (!kaby({ text: t })) askKaby(t); };
Object.assign(A, {
  mkedit: p => { MK.open = p; draw(); const e = $(`[data-mk="${CSS.escape(p)}"]`); e?.focus(); /* a long text is continued, a short one is replaced */ if (e?.tagName === 'TEXTAREA') e.setSelectionRange(e.value.length, e.value.length); else e?.select?.(); },
  mkflip: p => { const [o, f] = at(p); if (o) setP(p, !o[f]); },
  mkfilt: a => { const i = a.lastIndexOf('|'), k = a.slice(0, i); MK.filt[k] = a.slice(i + 1); MK.pg[k.replace(/:f$/, '')] = 0; redraw(k + a.slice(i + 1)); return 'keep'; },
  mkkaby: t => askK(t), mkgo: a => { const i = a.indexOf('|'), n = a.slice(i + 1); go({ dt: T1(a.slice(0, i)).name, name: n || undefined }); $('#main').scrollTop = 0; },
});
document.addEventListener('focusout', e => { const x = e.target, p = x.dataset?.mk; if (!p || x.matches('select') || MK.open !== p) return; MK.open = ''; const v = x.value.trim(); if (v !== x.dataset.was && !x.dataset.no) setP(p, v); else setTimeout(() => { if (!typing1()) draw(); }, 120); });
document.addEventListener('keydown', e => { const x = e.target; if (!x.dataset?.mk) return; if (e.key === 'Enter' && !x.matches('textarea,select')) x.blur(); if (e.key === 'Escape' && !x.matches('select')) { x.dataset.no = 1; x.blur(); e.stopPropagation(); } });
document.addEventListener('change', e => { const x = e.target; if (x.matches?.('select[data-mk]')) setP(x.dataset.mk, x.value); if (x.matches?.('select[data-mktab]')) A[x.dataset.mktab](x.value); });
/* the « i »: on hover, on focus and by a tap */
{ const box = document.createElement('div'); box.id = 'mktipb'; box.setAttribute('role', 'tooltip'); box.hidden = true; const show = e => { const b = e.target.closest?.('[data-mktip]'); if (!b) { box.hidden = true; return; } (b.closest('dialog') || document.body).append(box); box.textContent = b.dataset.mktip; box.hidden = false; const r = b.getBoundingClientRect(); box.style.left = Math.max(10, Math.min(innerWidth - box.offsetWidth - 10, r.left - 12)) + 'px'; const y = r.bottom + 8; box.style.top = (y + box.offsetHeight > innerHeight - 8 ? r.top - box.offsetHeight - 8 : y) + 'px'; }; ['mouseover', 'focusin', 'click'].forEach(n => document.addEventListener(n, show)); document.addEventListener('scroll', () => { box.hidden = true; }, true); }
/* a long list: one page of lines at a time, with a search as soon as there are two pages */
const pgr = (key, n, size) => { const N = Math.ceil(n / size), p = Math.min(MK.pg[key] || 0, N - 1); return N < 2 ? '' : `<div class="mkpg"><span>${p * size + 1}–${Math.min(n, (p + 1) * size)} ${fe('sur', 'of')} ${numF(n)}</span><button class="ib" data-a="mkpg:${h(key)}|${p - 1}" data-k="pv${h(key)}" aria-label="${fe('Page précédente', 'Previous page')}"${p ? '' : ' disabled'}>${ic('chevron-left', 16)}</button><button class="ib" data-a="mkpg:${h(key)}|${p + 1}" data-k="nx${h(key)}" aria-label="${fe('Page suivante', 'Next page')}"${p < N - 1 ? '' : ' disabled'}>${ic('chevron-right', 16)}</button></div>`; };
const pageOf = (key, l, size) => { const p = Math.max(0, Math.min(MK.pg[key] || 0, Math.ceil(l.length / size) - 1)); return l.slice(p * size, (p + 1) * size); };
const long = (key, l, line, none, n = 6, bare = 0) => { if (!l.length) return `<p class="hint">${none}</p>`; const q = norm(MK.filt[key] || ''), f = q ? l.filter(x => norm(JSON.stringify(x)).includes(q)) : l; return (!bare && l.length > n ? `<label class="mkq">${ic('search', 15)}<input class="in" data-mkq="${h(key)}" value="${h(MK.filt[key] || '')}" placeholder="${fe('Rechercher', 'Search')}" aria-label="${fe('Rechercher dans cette liste', 'Search this list')}"></label>` : '') + (f.length ? lines(pageOf(key, f, n).map(line)) : `<p class="hint">${fe('Rien avec ce mot.', 'Nothing with this word.')}</p>`) + pgr(key, f.length, n); };
A.mkpg = a => { const i = a.lastIndexOf('|'), k = a.slice(0, i), was = MK.pg[k] || 0; MK.pg[k] = +a.slice(i + 1); reD(); const e = $(`[data-k="${CSS.escape((MK.pg[k] > was ? 'nx' : 'pv') + k)}"]`); (e?.disabled ? $(`[data-k="${CSS.escape((MK.pg[k] > was ? 'pv' : 'nx') + k)}"]`) : e)?.focus({ preventScroll: true }); return 'keep'; };
document.addEventListener('input', e => { const k = e.target.dataset?.mkq; if (k === undefined) return; MK.filt[k] = e.target.value; MK.pg[k] = 0; const p = e.target.selectionStart; reD(); const x = $(`[data-mkq="${CSS.escape(k)}"]`); x?.focus(); x?.setSelectionRange(p, p); });
/* one choice among a few, side by side */
const seg = (l, cur, a) => `<div class="msg wrp" role="group">${l.map(([o, t, n]) => `<button data-a="${h(a)}${h(o)}" data-k="${h(a.replace(/^\w+:/, '').replace(/\|$/, '') + o)}" aria-pressed="${cur === o}">${h(t)}${n === undefined ? '' : ` <small>${n}</small>`}</button>`).join('')}</div>`;
const radio = (a, on, i, t, sub, end = '') => `<button class="mkc" role="radio" aria-checked="${!!on}" data-a="${h(a)}" data-k="${h(a)}"><i class="mkd"></i><i class="mic">${ic(i, 18)}</i><span><b>${h(t)}</b><small>${h(sub)}</small></span>${end}</button>`;
/* a record in several short pages: the same rail as the AI agents; it opens on the first one */
let TB = { of: '', k: '' };
const tabAt = (id, l) => { if (TB.of !== id || !l.some(y => y[0] === TB.k)) TB = { of: id, k: l[0][0] }; return TB.k; };
const tabBar = (l, label) => `<nav class="mnv" aria-label="${h(label)}"><select class="in" data-mktab="mkpage" aria-label="Page">${l.map(([k, t]) => `<option value="${k}"${k === TB.k ? ' selected' : ''}>${t}</option>`).join('')}</select>${l.map(([k, t, i]) => `<button data-a="mkpage:${k}" data-k="pg${k}"${k === TB.k ? ' aria-current="page"' : ''}>${ic(i, 17)}<span>${t}</span></button>`).join('')}</nav>`;
A.mkpage = k => { TB.k = k; MK.page?.(k); draw(); $$('#main, #main *').forEach(e => { if (e.scrollTop) e.scrollTop = 0; }); $(`[data-k="pg${k}"]`)?.focus({ preventScroll: true }); };
/* the name stands in the big heading of the first page: not twice */
const noName = m => { const s = $('.hd.fm h1 span', m); s?.previousElementSibling?.remove(); s?.remove(); };
const agoT = t => { const m = Math.round((Date.now() - t) / 6e4), n = (v, a, b) => fe(`il y a ${v} ${a}`, `${v} ${b} ago`); return m < 1 ? fe('à l’instant', 'just now') : m < 60 ? n(m, 'min', 'min') : m < 1440 ? (v => n(v, 'h', v > 1 ? 'hours' : 'hour'))(Math.round(m / 60)) : m < 2880 ? fe('hier', 'yesterday') : n(Math.round(m / 1440), 'jours', 'days'); };
const note1 = (t, sub, b, on) => `<div class="wsp"><section class="gz9 wst${on ? '' : ' calm'}"><span><b>${h(t)}</b>${sub ? `<small>${h(sub)}</small>` : ''}</span>${b}</section></div>`;
const fdL = (id, l, ph = '', v = '', type = 'text', help = '') => `<label class="fd"><span>${h(l)}${help ? tip(help) : ''}</span><input class="in" id="${id}" type="${type}" placeholder="${h(ph)}" value="${h(v)}" autocomplete="off" spellcheck="false"></label>`;
const valOf = i => $('#' + i)?.value.trim() || '';
/* a question before something that cannot be taken back */
const sure = (t, body, yes, f) => { MK.sure = f; dlg(h(t), body, btnS('close', T('Cancel')) + btnS('mksure', yes, 'dark'), 'sm'); };
A.mksure = async () => { const f = MK.sure; A.close(); await f?.(); };
let FILL = () => ({});
const rowB = (id, v) => ({ name: id, _c: v.at || 0, _m: v.at || 0, _by: '', _mby: '', _like: 0, ...v });
const fillAll = () => { for (const [k, l] of Object.entries(FILL())) { const d = T1(k); d.rows = l; d._ix = null; } if (S.page === 'doc' && S.name) { const r = rowOf(D(), S.name); if (r) S.draft = structuredClone(r); else { S.name = null; S.peek = false; } } };
/* never under a menu, a window, nor a word being typed */
const quiet = () => { fillAll(); if (!popAt && !$('#dlg').open && !typing1() && !MK.busy) draw(); };
/* ---------- the home: first what waits, then what Kaby proposes ---------- */
const homeOf = o => {
  Object.assign(PANELS, {
    h0: [fe('T’attend', 'Waiting for You'), 4, () => { const l = o.todo(); return l.length ? long('todo', l, x => x, '', 5, 1) : `<p class="hint mkok">${ic('circle-check', 16)}${fe('Rien ne t’attend.', 'Nothing is waiting for you.')}</p>`; }, [o.key]],
    h1: [fe('Kaby propose', 'Kaby Suggests'), 4, () => lines(o.ideas().slice(0, 2)), [o.key]],
    h2: [fe('Commencer', 'Start Here'), 4, () => lines(o.start().map(([t, s, b, a], i) => it(`<i class="mic"><b>${i + 1}</b></i>`, t, s, btnS(a, b, i ? 'soft' : 'dark')))), [o.key]] });
  o.panels(); stdBoard = () => o.none() ? [panelOf('h2')] : [panelOf('h0'), ...(o.ideas().length ? [panelOf('h1')] : []), ...o.board.map(k => panelOf(k))];
};
/* the start: the tables are the ones given, no database behind. `tidy(main, isList)` after each drawing */
const T1a = (k, nm) => { const l = LAY[k]; return nm ? (LANG === 'fr' ? l.fr : l.en) : l.plural[LANG === 'fr' ? 1 : 0]; };
const kitStart = async o => {
  sync = () => {}; remember = () => {}; watch = async () => {}; aboutRow = async () => { if (S.name) o.opened?.(D().key, S.name); }; saveLayout = async () => {}; saveCols = async () => {}; cRead = async () => true; bulk = () => { S.sel.clear(); draw(); }; band = () => ''; PARTS.band = null;
  o.tables.forEach(t => { const d = tableOf({ ...t, views: [] }); d.grp0 = ''; d.std0 = []; DT[d.name] = BYKEY[d.key] = d; d.off = ['dashboard', 'kanban', 'report']; d.dview = 'gallery'; d.sort0 = 'title'; if (t.sorts) d.sorts = t.sorts; V[d.name] = { flt: [], sort: t.sort || 'title', dir: t.dir || 1 }; });
  FILL = o.fill; fillAll(); o.tables.forEach(t => vf(T1(t.key)).forEach(f => { f.ro = true; })); KEPT.pins = { ...o.pins, ...KEPT.pins }; VIEWS.gallery = [fe('Cartes', 'Cards'), 'layout-grid'];
  S.app = APP.name; S.dt = T1(o.tables[0].key).name; APPS[S.app] = { icon: APP.icon, color: APP.color, side: side(o.side) }; stdSide[S.app] = JSON.stringify(APPS[S.app].side); homeOf({ key: o.tables[0].key, ...o.home });
  const side0 = drawSide; drawSide = () => { side0(); const b = $('#side [data-a=brush]'); if (!KCHAT) return void b?.remove(); if (!b) return; b.className = 'mkby'; if (!b.querySelector('span')) b.insertAdjacentHTML('beforeend', `<span>${fe('Demander à Kaby', 'Ask Kaby')}</span>`); b.setAttribute('aria-label', fe('Demander à Kaby', 'Ask Kaby')); $('#side .ah').after(b); };
  const draw0 = draw; draw = () => {
    draw0(); const m = $('#main'), doc = S.page === 'doc'; document.body.dataset.t = doc ? D().key : S.page;
    if (doc) {
      const em = $('.em', m), e = o.empty?.[D().key]?.(); if (em && e && !vst().flt.length) em.innerHTML = `<p>${e[0]}</p>${e[2] ? btnS(e[2], e[1], 'dark') : ''}`;
      ['.lr time', '.hd:not(.fm) [data-a=more]', '.fm [data-a=save]', '.lh .cb input', '.lr .cb input', '.lh .hb', '.lr .hb', '.lr .cm', '.lr .m>i', '.fm [data-a=moreF]'].forEach(q => $$(q, m).forEach(x => x.remove()));
      $$('.hd:not(.fm) .split', m).forEach(x => { x.outerHTML = o.add(D().key); });
      if (S.name) { const hn = $('.hd.fm h1 span', m), t = o.crumb?.(D().key, S.name); if (hn && t !== undefined) hn.textContent = t; }
      const sm = $('.sadd', m), rf = $('.hd [data-a=refresh]', m); if (sm && rf) { sm.className = 'ib soft'; sm.querySelector('span')?.remove(); sm.setAttribute('aria-label', fe('Ajouter un résumé', 'Add a summary')); sm.title = fe('Ajouter un résumé', 'Add a summary'); rf.before(sm); }
    }
    const on = doc && !!S.name; document.body.classList.toggle('mq-fiche', on); o.tidy?.(m, on);
  };
  A.refresh = async () => { await o.read(true); fillAll(); draw(); toast(fe('À jour', 'Up to date')); }; A.retry = () => location.reload(); A.add = () => o.make(); A.save = A.act = A.del1 = A.rename = A.dup = A.kadd = () => false; if (!KCHAT) A.brush = () => {};
  A.dset = A.editSide = A.quick = A.cols = A.imp = () => toast(fe('Cette page garde sa forme', 'This page keeps its shape')); A.appmenu = (_, el) => { el.classList.add('up'); pop(el, mi('grid-2x2', T('All apps'), 'apps'), { w: 200 }); };
  const close0 = A.close; A.close = (...x) => { MK.dlg = null; return close0(...x); }; $('#dlg').addEventListener('close', () => { MK.dlg = null; });
  go(o.first());
};
