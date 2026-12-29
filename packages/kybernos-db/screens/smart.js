/* kybernos-db screens: the list of every app and page here. One quiet row on top: a search that understands a sentence, the criteria each person pinned, the sort. The panel behind the filter button
   reads its criteria from the records on screen. The total at the bottom follows the filter. A change here is a change everywhere. What a table adds is in SMART (commerce.js, estate.js, helpdesk-smart.js, work.js). */
const skt = (fr, en) => kt(fr, en);
const SMART = {}, smart = () => SMART[D()?.key] || {};
/* `SMART[table]`: ex = an example of search; flags = [key, label, words that say it, test, weight]; num = the numbers with ranges; read(text, conditions) = what else a sentence says, giving back the rest of it; fmt = { field: how its number is written }; seg = [field, names, icons], a choice always one click away; dates = { field: 'next' or 'past' };
   tots = [key, label, sum(records), when it is the best one]; dash = summaries (dash.js); ideas(record) (ideas.js); cal = the date of the calendar view */
const numF = (v, dec = 0) => new Intl.NumberFormat(LANG, { maximumFractionDigits: dec }).format(v || 0);
const MONEY_OF = () => Object.values(DT).flatMap(d => vf(d)).find(f => f.money)?.money || 'EUR';
/* a sum without cents, a price with them */
const cash = (v, dec = 2) => new Intl.NumberFormat(LANG === 'fr' ? 'fr-FR' : 'en-GB', { style: 'currency', currency: MONEY_OF(), minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v || 0), cash0 = v => cash(v, 0);
const cashS = v => Math.abs(v) >= 1e6 ? (v / 1e6).toLocaleString(LANG, { maximumFractionDigits: 2 }) + ' M€'.replace('€', cash0(0).replace(/[\d\s.,]/g, '')) : cash0(v);
const pct = v => Math.round(v) + skt(' %', '%'), dates = v => v ? new Date(v + 'T12:00').toLocaleDateString(LANG === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', ...(v.slice(0, 4) === day(0).slice(0, 4) ? {} : { year: 'numeric' }) }) : '';
const dleft = v => Math.round((new Date(v + 'T12:00') - new Date(day(0) + 'T12:00')) / 864e5);
const relDay = v => { const n = dleft(v), a = Math.abs(n); return n === 0 ? skt('aujourd’hui', 'today') : n === 1 ? skt('demain', 'tomorrow') : n > 0 ? skt(`dans ${n} jours`, `in ${n} days`) : skt(`${a} jour${a > 1 ? 's' : ''} de retard`, `${a} day${a > 1 ? 's' : ''} late`); };
const plu = (n, one, many = one + 's') => `${numF(n)} ${(LANG === 'fr' ? n < 2 : n === 1) ? one : many}`;
const avgOf = l => l.length ? l.reduce((s, x) => s + x, 0) / l.length : 0, sumOf = (l, f) => l.reduce((s, r) => s + (+f(r) || 0), 0);
const isDone = (d, r) => d.done.includes(r[d.status]), btnS = (a, t, c = 'soft', i = '') => `<button class="bt ${c}" data-a="${h(a)}">${i ? ic(i) : ''}<span>${h(t)}</span></button>`;

/* what each person arranges here stays in this browser: the criteria pinned, the total chosen and the summary kept, per table */
let KEPT = { pins: {}, tot: {}, sum: {} }; try { KEPT = { ...KEPT, ...JSON.parse(localStorage.getItem(LS + ':lists')) }; } catch { /* no storage */ }
const keepLists = () => { try { localStorage.setItem(LS + ':lists', JSON.stringify(KEPT)); } catch { /* no storage: it lasts for this page */ } };

/* ---------- the conditions a sentence or the panel make ---------- */
const flagOf = (d, k) => (SMART[d.key]?.flags || []).find(f => '!' + f[0] === k), hasV = (x, v) => Array.isArray(x) ? x.includes(v) : x === v;
Object.assign(MORE_OPS, {
  flag: (d, r, n) => !!flagOf(d, n)?.[3](r),
  in: (d, r, n, v) => v.some(x => hasV(r[n], x)),
  /* from the first to the second, which is left out unless a third value says otherwise */
  range: (d, r, n, v) => { const x = r[n]; return x !== '' && x != null && (v[0] === null || x >= v[0]) && (v[1] === null || x < v[1] || !!v[2] && x === v[1]); },
  word: (d, r, n, v) => { const t = flat(vf(d).filter(f => !(f.calc && f.t === 'Int')).map(f => txt(d, r, f.n)).join(' ')); return v.some(w => t.includes(flat(w).replace(/s$/, ''))); },
});
const fitting = (d, flt) => d.rows.filter(r => flt.every(f => match(d, r, f)));
const unitT = (d, n, v) => { const f = fld(d, n), own = SMART[d.key]?.fmt?.[n]; return own ? own(v) : f?.t === 'Date' ? dates(v) : f?.money ? cash(v, Number.isInteger(v) ? 0 : 2) : numF(v, 1) + (n === 'surface' ? ' m²' : ''); };
const dayBefore = v => { const [y, m, x] = v.split('-').map(Number), d = new Date(y, m - 1, x - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const spanT = (d, n, [a, b, all]) => { const u = v => unitT(d, n, v), dt = fld(d, n)?.t === 'Date'; if (dt && a !== null && b !== null && !all) b = dayBefore(b); return a === b ? u(a) : a === null ? (dt ? skt('avant le ', 'before ') : skt('moins de ', 'under ')) + u(b) : b === null ? (dt ? skt('à partir du ', 'from ') + u(a) : skt(`${u(a)} et plus`, `${u(a)} and over`)) : skt(`${u(a)} à ${u(b)}`, `${u(a)} to ${u(b)}`); };
function chipT(d, [n, op, v]) {
  const f = fld(d, n), t = x => f?.t === 'Link' ? titleOf(f.o, x) || x : f?.t === 'Date' && x ? dates(x) : f?.t === 'Int' && x !== '' && !isNaN(x) ? unitT(d, n, +x) : x;
  return op === 'flag' ? flagOf(d, n)?.[1] || '' : op === 'range' ? `${f?.l}${skt(' :', ':')} ${spanT(d, n, v)}` : op === 'word' ? v.map(w => skt(`« ${w} »`, `“${w}”`)).join(skt(' ou ', ' or ')) : op === 'in' ? v.map(t).join(skt(' ou ', ' or ')) : op === '=' ? t(v) : `${f?.l || ''} ${OPS[op].toLowerCase()} ${op.includes('set') ? '' : t(v)}`;
}

/* a sentence becomes conditions, in this page: nothing is sent anywhere */
const EMPTY_W = new Set((skt('les le la des de du un une et ou au aux avec sans pour en dans qui que sont est moi montre trouve cherche affiche tous toutes tout euros euro ceux celles ', '') + 'the an and or of to in at with without for are is me show find all some that which than ones').split(' '));
function understand(q) {
  const d = D(), s = smart(), f = [], out = { f }; let t = ' ' + flat(q).replace(/[’']/g, ' ').replace(/[\u00a0\u202f]/g, ' ') + ' '; if (LANG === 'en') t = t.replace(/(\d),(?=\d{3})/g, '$1');
  for (const x of s.flags || []) { const m = t.match(x[2]); if (m) { f.push(['!' + x[0], 'flag', '']); t = t.replace(m[0], ' '); } }
  if (s.read) t = s.read(t, f);
  const money = vf(d).find(x => x.money)?.n;
  for (const [re, n, dir] of [[/(les )?moins chers?\b|prix croissant|cheapest/, money, 1], [/(les )?plus chers?\b|prix decroissant|most expensive/, money, -1], [/(les )?plus recente?s?\b|newest|latest/, 'creation', -1]]) if (n && re.test(t)) { t = t.replace(re, ' '); out.sort = [n, dir]; }
  /* a month by its name: the last one that has begun, or the year that is said */
  const by1 = Object.keys(s.dates || {})[0], mo = by1 && t.match(/ (?:en |de |d |in |of )?(janvier|january|fevrier|february|mars|march|avril|april|mai|may|juin|june|juillet|july|aout|august|septembre|september|octobre|october|novembre|november|decembre|december)(?: (20\d\d))?(?= )/);
  if (mo) { const i = Math.floor('janvier january fevrier february mars march avril april mai may juin june juillet july aout august septembre september octobre october novembre november decembre december'.split(' ').indexOf(mo[1]) / 2), now = new Date(), y = +mo[2] || now.getFullYear() - (s.dates[by1] !== 'next' && i > now.getMonth()), iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; f.push([by1, 'range', [iso(new Date(y, i, 1)), iso(new Date(y, i + 1, 0)), 1]]); t = t.replace(mo[0], ' '); }
  const N = '[€$£]?(\\d[\\d ]*(?:[.,]\\d+)?) ?(k€?|m€|millions?|m²|m2|€|euros?|pieces?|rooms?|en stock|in stock)?(?! ?[\\d%])', num = (x, u = '') => { const v = +x.replace(/ /g, '').replace(',', '.'); return /^k/.test(u) ? v * 1e3 : /^(m€|mill)/.test(u) ? v * 1e6 : v; };
  const on = (u = '') => /^m[²2]/.test(u) ? 'surface' : /^(piece|room)/.test(u) && fld(d, 'rooms') ? 'rooms' : /stock|piece/.test(u) ? 'stock' : money, add = (u, r) => { const k = on(u); if (k && fld(d, k)) f.push([k, 'range', r]); };
  t = t.replace(new RegExp(`(?:entre|between) ${N} ?(?:et|and) ${N}`), (_, a, u, b, w) => { add(w || u, [num(a, u || w), num(b, w), 1]); return ' '; });
  t = t.replace(new RegExp(`(?:a |de )?(?:moins de|sous|max(?:imum)?|jusqu a|less than|under|below|up to|<) ?${N}`), (_, a, u) => { add(u, [null, num(a, u)]); return ' '; }).replace(new RegExp(`(?:a |de )?(?:plus de|au dessus de|min(?:imum)?|a partir de|more than|over|above|from|>) ?${N}`), (_, a, u) => { add(u, [num(a, u), null]); return ' '; });
  t = t.replace(/ (\d+) ?(pieces?|rooms?)(?= )/, (z, a) => { if (!fld(d, 'rooms')) return z; add('rooms', [+a, +a, 1]); return ' '; });
  /* two words with « or » between them: either one, unless they are two choices of the same field */
  const lists = vf(d).filter(x => x.t === 'Select' || x.t === 'Multi'), bare = w => flat(w).replace(/e?s?$/, '');
  t = t.replace(/ ([a-z0-9-]{3,}) (?:ou|or) ([a-z0-9-]{3,})(?= )/, (z, a, b) => { const of = w => lists.find(x => x.o.some(o => bare(o) === bare(w)))?.n; if (of(a) && of(a) === of(b)) return z; f.push(['*', 'word', [a, b]]); return ' '; });
  /* the choices of the table, singular or plural */
  const got = {}, words = lists.flatMap(x => x.o.map(o => [flat(o), x.n, o])).sort((a, b) => b[0].length - a[0].length);
  for (const [w, n, o] of words) { const re = new RegExp(' ' + w.trim().split(/\s+/).map(p => p.replace(/s$/, '').replace(/[^a-z0-9-]/g, '.') + 'e?s?').join(' ') + '(?= )'); if (w.length > 1 && re.test(t)) { t = t.replace(re, ' '); (got[n] ??= []).push(o); } }
  for (const n in got) f.push(got[n].length > 1 ? [n, 'in', got[n]] : [n, '=', got[n][0]]);
  /* what is left is looked for everywhere, but for the name of the table and of the fields already understood (« low stock ») */
  const known = new Set([d.plural, d.name, ...f.map(x => fld(d, x[0])?.l || '')].flatMap(x => flat(x).split(' ')).map(bare)); for (const w of t.split(/[ ,;.!?…]+/)) if (w.length > 1 && !EMPTY_W.has(w) && !known.has(bare(w))) f.push(['*', 'word', [w]]);
  return out;
}

/* ---------- the row on top ---------- */
const pinsOf = () => KEPT.pins[D().key] || [...(APP.band ? vf(D()).filter(f => f.std && ['Select', 'Link'].includes(f.t)).map(f => f.n) : []), '#sort'], pinnedF = k => pinsOf().includes(k), isTyped = f => f.q && f[0] === '*', saying = () => vst().say || '';
const groupsOf = d => ['list', 'report', 'kanban'].includes(S.view) ? vf(d).filter(f => (S.view === 'kanban' ? f.t === 'Select' && !f.calc : ['Select', 'Link'].includes(f.t))) : [];
const partName = (d, k) => ({ '#sort': skt('Trier par', 'Sort by'), '#look': skt('À regarder', 'Worth a look'), '#grp': S.view === 'kanban' ? skt('Colonnes', 'Columns') : skt('Grouper par', 'Group by') })[k] || fld(d, k)?.l || k;
const dirIc = s => ic(s.dir < 0 ? 'arrow-down-wide-narrow' : 'arrow-down-narrow-wide', 16);
function pill(d, k) {
  const s = vst();
  if (k === '#sort') return `<span class="pso"><button class="pl1" data-a="pf:#sort" aria-haspopup="dialog" title="${partName(d, k)}">${h(sortOpts(d).find(x => x[0] === s.sort)?.[1] || T('Created On'))}</button><button class="pl1 ar" data-a="fdir" aria-label="${s.dir < 0 ? T('Descending') : T('Ascending')}">${dirIc(s)}</button></span>`;
  if (k === '#grp' && !groupsOf(d).length || k[0] !== '#' && !fld(d, k)) return '';
  const l = k === '#look' ? s.flt.filter(f => f[1] === 'flag').map(f => chipT(d, f)) : k === '#grp' ? [fld(d, grpF(d))?.l].filter(Boolean) : s.flt.filter(f => f[0] === k).map(f => chipT(d, f));
  return `<button class="pl1${l.length && k !== '#grp' ? ' on' : ''}" data-a="pf:${h(k)}" aria-haspopup="dialog">${h(l.length ? (k === '#grp' ? skt('Groupé : ', 'By ') : '') + l.join(', ') : partName(d, k))}${ic('chevron-down', 14)}</button>`;
}
/* one choice of a table kept in sight, with how many records each one would leave (`seg`) */
function segBar(d) {
  const [n, names, icons] = smart().seg || [], f = n && fld(d, n); if (!f) return ''; const s = vst(), cur = s.flt.find(x => x[0] === n), l = fitting(d, s.flt.filter(x => x !== cur)), on = cur ? [].concat(cur[2]) : [], one = (v, t, i, c) => `<button data-a="chan:${h(v)}" data-k="chan${h(v)}" aria-pressed="${v ? on.includes(v) : !on.length}">${i ? ic(i, 15) : ''}<span>${h(t)}</span><small>${c}</small></button>`;
  return `<div class="chs" role="group" aria-label="${h(f.l)}">${one('', T('All'), '', l.length)}${f.o.map(o => one(o, names[f.keys[o]] || o, icons[f.keys[o]], l.filter(r => r[n] === o).length)).join('')}</div>`;
}
function smartBar(expanded = [], facetsShown = []) {
  const d = D(), s = vst(), pins = pinsOf().filter(k => !expanded.includes(k)), n = s.flt.filter(f => !isTyped(f)).length, ex = smart().ex, q = saying(), word = T('Search'); if (S.view === 'dashboard') return '';
  // An expanded row replaces its pin. Keep a removable chip for custom conditions with no pressed option.
  const shown = f => {
    const key = f[1] === 'flag' ? '#look' : f[0];
    if (pins.includes(key) || smart().seg?.[0] === f[0]) return true;
    if (!expanded.includes(key)) return false;
    if (key === '#look') return smart().flags?.some(([id]) => '!' + id === f[0]);
    return s.flt.filter(x => x[0] === key).length === 1 && facetsShown.some(row => row.f.n === key && row.v.some(option => option[3]));
  };
  const chips = s.flt.map((f, i) => [f, i]).filter(([f]) => !isTyped(f) && !shown(f));
  return `<div class="prow"><label class="lq${q ? ' on' : ''}">${ic('search')}<input id="lq" data-k="lq" value="${h(q)}" placeholder="${h(ex && innerWidth > 900 ? `${word}${skt(' : ', ': ')}${ex}` : word)}" aria-label="${skt('Rechercher ou filtrer avec une phrase', 'Search, or filter with a sentence')}" autocomplete="off">${q ? `<button data-a="lqx" aria-label="${T('Clear the search')}">${ic('x', 14)}</button>` : ''}</label>${segBar(d)}<div class="pinr">${pins.filter(k => k !== '#sort').map(k => pill(d, k)).join('')}${chips.map(([f, i]) => `<span class="chip">${h(chipT(d, f))}<button data-a="chip:${i}" aria-label="${T('Remove')} ${h(chipT(d, f))}">${ic('x', 12)}</button></span>`).join('')}${n > 1 ? `<button class="lk2" data-a="fclear">${T('Clear all')}</button>` : ''}${PARTS.sums?.() || ''}</div>${pinnedF('#sort') ? pill(d, '#sort') : ''}</div>`;
}
function smartTools() { const n = vst().flt.filter(f => !isTyped(f)).length, t = skt('Filtrer, trier, grouper', 'Filter, sort, group'); return S.view === 'dashboard' ? '' : `<button class="ib soft${n ? ' has' : ''}" id="fbt" data-a="filters" aria-haspopup="dialog" aria-label="${t}" title="${t}">${ic('list-filter')}${n ? `<b>${n}</b>` : ''}</button>`; }
/* the search acts while typing: known words become conditions, the others look in every field */
function say() {
  const s = vst(), u = understand(saying()); s.flt = [...s.flt.filter(f => !f.q && (f[0] === '*' || !u.f.some(y => y[0] === f[0]))), ...u.f.map(f => Object.assign(f, { q: 1 }))]; if (u.sort) [s.sort, s.dir] = u.sort; S.pg = 0; draw();
}
let SAYT = 0;

/* ---------- the panel: only criteria that still tell the records on screen apart, the most useful first ---------- */
const roundish = v => { const p = 10 ** Math.max(0, Math.floor(Math.log10(Math.abs(v) || 1)) - 1); return Math.round(v / p) * p; };
function facets(d, expanded = []) {
  const s = vst(), own = smart(), out = [], same2 = (a, r) => JSON.stringify(a?.[2]) === JSON.stringify(r);
  for (const f of vf(d)) {
    const at = s.flt.find(x => x[0] === f.n), l = fitting(d, s.flt.filter(x => x[0] !== f.n)); let v = [], score = (at ? 100 : 0) + (f.n === d.status ? 8 : d.cols.includes(f.n) ? 5 : 1);
    if (['Select', 'Multi', 'Link'].includes(f.t)) {
      const m = new Map(), cur = at && ['=', 'in'].includes(at[1]) ? [].concat(at[2]) : []; l.forEach(r => [].concat(r[f.n] || []).forEach(k => m.set(k, (m.get(k) || 0) + 1))); cur.forEach(k => m.has(k) || m.set(k, 0));
      if (expanded.includes(f.n) && Array.isArray(f.o)) f.o.forEach(k => { if (!m.has(k)) m.set(k, 0); });
      v = [...m].map(([k, n]) => [f.t === 'Link' ? titleOf(f.o, k) : k, n, `fac:${f.n}|${k}`, cur.includes(k), k]);
      if (f.t === 'Link') {
        if (expanded.includes(f.n)) v.sort((a, b) => b[1] - a[1]);
        else { if (m.size > l.length * .7) v = v.filter(x => x[1] > 1 || x[3]); v = v.sort((a, b) => b[1] - a[1]).slice(0, 7); }
      } else v.sort((a, b) => f.o.indexOf(a[4]) - f.o.indexOf(b[4]));
    } else if (own.num?.includes(f.n)) {
      const all = expanded.includes(f.n), x = (all ? d.rows : l).map(r => r[f.n]).filter(y => y !== '' && y != null).map(Number).sort((a, b) => a - b); if (new Set(x).size < 5) { if (!at) continue; }
      else { const a = roundish(x[Math.floor(x.length / 3)]), b = roundish(x[Math.floor(x.length * 2 / 3)]); v = (a < b ? [[null, a], [a, b], [b, null]] : [[null, a], [a, null]]).map(r => [spanT(d, f.n, r).replace(/^./, c => c.toUpperCase()), l.filter(q => match(d, q, [f.n, 'range', r])).length, `rng:${f.n}|${r.map(z => z ?? '').join('|')}`, same2(at, r)]).filter(q => all || q[1] || q[3]); }
    } else if (own.dates?.[f.n]) {
      const R = own.dates[f.n] === 'past' ? [[skt('Aujourd’hui', 'Today'), day(0), day(1)], [skt('7 derniers jours', 'Last 7 days'), day(-6), day(1)], [skt('30 derniers jours', 'Last 30 days'), day(-29), day(1)]] : [[skt('Dépassé', 'Overdue'), null, day(0)], [skt('7 prochains jours', 'Next 7 days'), day(0), day(8)], [skt('30 prochains jours', 'Next 30 days'), day(0), day(31)]];
      v = R.map(([t, a, b]) => [t, l.filter(q => match(d, q, [f.n, 'range', [a, b]])).length, `rng:${f.n}|${a ?? ''}|${b}`, same2(at, [a, b])]).filter(q => q[1] || q[3]);
    } else continue;
    if (at || v.length > 1 || (expanded.includes(f.n) || f.t === 'Date') && v.length) out.push({ f, v, score: score + Math.min(3, v.length) / 10 });
  }
  return out.sort((a, b) => b.score - a.score);
}
let ALLF = false;
const optB = ([t, n, a, on]) => `<button class="opt1" data-a="${h(a)}" aria-pressed="${!!on}">${h(t)}${n === '' ? '' : `<small>${n}</small>`}</button>`;
/* one part of the panel, with its pin; the same opens alone from the row on top */
function partF(d, k, fc, expanded = false) {
  const s = vst(), on = pinnedF(k), t = partName(d, k), pt = on ? skt(`Retirer « ${t} » du haut de la liste`, `Take “${t}” off the top of the list`) : skt(`Afficher « ${t} » en haut de la liste`, `Show “${t}” on top of the list`); let b;
  if (k === '#look') b = (smart().flags || []).map(f => [f[1], fitting(d, [...s.flt.filter(x => x[0] !== '!' + f[0]), ['!' + f[0], 'flag', '']]).length, 'flag:' + f[0], s.flt.some(x => x[0] === '!' + f[0])]).filter(x => expanded || x[1] || x[3]).map(optB).join('');
  else if (k === '#sort') b = `<span class="qf sel w"><select id="fsort" aria-label="${h(t)}">${sortOpts(d).map(([v, l]) => `<option value="${h(v)}"${v === s.sort ? ' selected' : ''}>${h(l)}</option>`).join('')}</select>${ic('chevrons-up-down', 14)}</span><button class="bt soft" data-a="fdir">${dirIc(s)}<span>${s.dir < 0 ? T('Descending') : T('Ascending')}</span></button>`;
  else if (k === '#grp') { const g = groupsOf(d); b = g.length ? (S.view === 'kanban' ? '' : optB([skt('Aucun', 'None'), '', 'grp2:', !grpF(d)])) + g.map(f => optB([f.l, '', 'grp2:' + f.n, grpF(d) === f.n])).join('') : ''; }
  else b = (fc.find(x => x.f.n === k)?.v || []).map(optB).join('') || `<p class="mut1">${skt('Une seule valeur dans cette liste.', 'Only one value in this list.')}</p>`;
  return b ? `<section><h4><span>${h(t)}</span><button class="pn" data-a="fpin:${h(k)}" aria-pressed="${on}" aria-label="${h(pt)}" title="${h(pt)}">${ic('pin', 15)}</button>${PARTS.facetTool?.(d, k) || ''}</h4><div class="${k === '#sort' ? 'srt' : 'ops'}">${b}</div></section>` : '';
}
function panelF() {
  const d = D(), s = vst(), fc = facets(d), n = rows().length;
  return `<div class="fph"><b>${skt('Filtres et tri', 'Filters and sort')}</b><span>${n === d.rows.length ? plu(n, skt('fiche', 'record')) : skt(`${n} sur ${d.rows.length}`, `${n} of ${d.rows.length}`)}</span><button class="ib" data-a="fshut" aria-label="${T('Close')}">${ic('x')}</button></div><div class="fpb">${partF(d, '#look')}${(ALLF ? fc : fc.slice(0, 4)).map(x => partF(d, x.f.n, fc)).join('')}${fc.length > 4 ? `<button class="lk2" data-a="allf">${ALLF ? skt('Moins de critères', 'Fewer criteria') : plu(fc.length - 4, skt('autre critère', 'more criterion'), skt('autres critères', 'more criteria'))}</button>` : ''}${partF(d, '#sort')}${partF(d, '#grp')}</div><div class="fpf"><button class="bt soft" data-a="fclear"${s.flt.length ? '' : ' disabled'}>${T('Clear all')}</button><button class="bt soft" data-a="saveView">${skt('Enregistrer la vue', 'Save this view')}</button></div>`;
}
const openAll = () => { const y = $('#pop .fpb')?.scrollTop || 0; closePop(); pop($('#fbt'), panelF(), { cls: 'fp2', right: 1, keep: 1, focus: false, w: Math.min(390, innerWidth - 16) }); const x = $('#pop .fpb'); if (x) x.scrollTop = y; };
const openPart = k => { closePop(); const el = $(`.prow [data-a="pf:${CSS.escape(k)}"]`); if (el) pop(el, `<div class="pf1" data-one="${h(k)}">${partF(D(), k, facets(D()))}</div>`, { cls: 'fp2', keep: 1, focus: false, right: k === '#sort' ? 1 : 0, w: Math.min(320, innerWidth - 16) }); };
/* the list is drawn again under the panel, which stays open where it was, with the keyboard on the same button */
const again = () => { const up = !$('#pop').hidden, one = up && $('#pop .pf1')?.dataset.one, all = up && !!$('#pop .fph'), at = up && document.activeElement?.closest?.('#pop') && document.activeElement.dataset.a; draw(); if (all) openAll(); else if (one) openPart(one); if (at) $(`#pop [data-a="${CSS.escape(at)}"]`)?.focus({ preventScroll: true }); };
const setF = (n, f) => { const s = vst(); s.flt = s.flt.filter(x => x[0] !== n); if (f) s.flt.push(f); S.pg = 0; again(); };

/* ---------- the total at the bottom: the sum follows the filter or the selection, and another can be chosen ---------- */
const totalRows = () => S.sel.size ? D().rows.filter(r => S.sel.has(r.name)) : rows(), hasF = k => vst().flt.some(f => f[0] === k), hasK = (n, ...keys) => { const f = fld(D(), n); return vst().flt.some(x => x[0] === n && [].concat(x[2]).some(v => keys.includes(f?.keys?.[v]))); };
function totalHtml() {
  const d = D(), l = totalRows(), t = smart().tots || [], m = l.length && (t.find(x => x[0] === KEPT.tot[d.key]) || t.find(x => x[3]?.(l)) || t[0]);
  return `<div class="tot">${S.sel.size ? `<b>${plu(S.sel.size, skt('sélectionné', 'selected'), skt('sélectionnés', 'selected'))}</b>` : ''}${m ? `<button data-a="tots" aria-haspopup="menu"><span>${h(m[1])}${skt(' :', ':')}</span> <b>${h(m[2](l))}</b>${ic('chevrons-up-down', 14)}</button>` : ''}${S.sel.size ? smart().many?.(l) || '' : ''}</div>`;
}

/* ---------- the calendar ---------- */
let MONTH = 0;
function calendarBody() {
  const d = D(), s = smart(), f = fld(d, s.cal), now = new Date(), m = new Date(now.getFullYear(), now.getMonth() + MONTH, 1), key = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`, loc = LANG === 'fr' ? 'fr-FR' : 'en-GB', l = rows(), by = new Map(); l.forEach(r => { const k = r[f.n]; if (k) by.get(k)?.push(r) || by.set(k, [r]); });
  const first = new Date(m); first.setDate(1 - (m.getDay() + 6) % 7); const last = new Date(m.getFullYear(), m.getMonth() + 1, 0), n = Math.ceil((Math.round((last - first) / 864e5) + 1) / 7) * 7, days = Array.from({ length: n }, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i)), t = m.toLocaleDateString(loc, { month: 'long', year: 'numeric' });
  return `<div class="lw cal">${band()}<div class="chd"><h2>${h(t)}</h2><span class="mut1">${h(f.l)}</span><span class="sp"></span><button class="ib soft" data-a="month:-1" aria-label="${skt('Mois précédent', 'Previous month')}">${ic('chevron-left')}</button><button class="bt soft" data-a="month:0">${skt('Aujourd’hui', 'Today')}</button><button class="ib soft" data-a="month:1" aria-label="${skt('Mois suivant', 'Next month')}">${ic('chevron-right')}</button></div><div class="wkd">${days.slice(0, 7).map(x => `<span>${x.toLocaleDateString(loc, { weekday: 'short' })}</span>`).join('')}</div><div class="cg1">${days.map(x => { const k = key(x), q = by.get(k) || []; return `<div class="cd${x.getMonth() !== m.getMonth() ? ' out' : ''}${k === day(0) ? ' now' : ''}${q.length ? '' : ' no1'}"><time datetime="${k}"><b>${x.getDate()}</b><span>${x.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' })}</span></time>${q.slice(0, 4).map(r => `<button data-a="openRec:${h(d.name)}/${h(r.name)}" title="${h(r[d.title])}"><i class="dot ${d.colors[r[d.status]] || 'gray'}"></i><span>${h(s.calT?.(r) || r[d.title])}</span></button>`).join('')}${q.length > 4 ? `<button data-a="calday:${k}"><span>${skt(`${q.length - 4} de plus`, `${q.length - 4} more`)}</span></button>` : ''}</div>`; }).join('')}</div>${l.length ? '' : empty()}</div>`;
}

/* ---------- the figures and lists of a home page: a block of type `panel` names one of these: [title, width, body(), the tables it reads] ---------- */
const PANELS = {}, panelOf = k => PANELS[k]?.[3].every(t => BYKEY[t]) ? { t: 'panel', k, l: PANELS[k][0], w: PANELS[k][1] } : null;
/* one figure, with a line under it, that opens the records it counts: `flt` in the names of the base, choices by their key */
const figure = (key, title, value, under, flt = [], view) => [title, 1, () => { const d = BYKEY[key]; return d ? `<button class="card kpi" data-a="figure:${h(key)}|${view || ''}|${h(JSON.stringify(flt))}"><span>${h(title)}</span><strong>${h(value(d.rows, d))}</strong><small>${h(under(d.rows, d))}</small></button>` : ''; }, [key]];
const lines = l => `<div class="rl">${l.join('') || `<p class="hint">${T('Nothing here yet.')}</p>`}</div>`;
const lineB = (d, r, pic, t, sub, end) => `<button data-a="openRec:${h(d.name)}/${h(r.name)}">${pic}<span>${h(t)}${sub ? `<small>${sub}</small>` : ''}</span>${end}</button>`;

/* ---------- pictures ---------- */
const picOf = (d, r) => d && r ? firstOf(d, r, 'photo', isImg) : '';
const pic = (d, r, c = 'th', alt = '') => { const u = picOf(d, r); return u ? `<img class="pho ${c}" src="${h(u)}" alt="${h(alt)}" loading="lazy">` : `<i class="pho none ${c}">${ic(d?.icon || 'image', c === 'big' ? 30 : 18)}</i>`; };
const face = (name, c = '') => `<i class="fc1 ini ${c}" aria-hidden="true">${h(String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => Array.from(w)[0]).join('').toUpperCase())}</i>`;
const two = (a, b) => `<span class="t2"><span>${a}</span><small>${b}</small></span>`, fig = (l, v, sub = '', c = '') => `<div class="fg ${c}"><small>${h(l)}</small><b>${v}</b>${sub ? `<em>${h(sub)}</em>` : ''}</div>`;
const sect = (t, body, more = '') => `<section class="fs own"><h3 class="hx3"><span>${h(t)}</span><span class="sp"></span>${more}</h3>${body}</section>`;
const steps = (d, r) => { const f = fld(d, d.status), l = f.o.filter(o => !['cancelled'].includes(f.keys[o])), at = l.indexOf(r[f.n]); return `<ol class="stp1">${l.map((s, i) => `<li class="${i < at ? 'ok' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}><i>${i < at || at === l.length - 1 && i === at ? ic('check', 12) : ''}</i><span>${h(s)}</span></li>`).join('')}</ol>`; };
/* a gesture on the open record: never over changes that are not saved */
const guard = fn => { if (S.name === '*' || S.dirty) return toast(T('Save the record first')); return fn(live()); };
const change = (d, r, values) => { Object.assign(r, values); r._m = Date.now(); r._mby = who('person'); };

{
  Object.assign(PARTS, { bar: smartBar, tools: smartTools, total: totalHtml, count: () => { const n = rows().length, a = D().rows.length; return `<small class="ct0">${n === a ? numF(a) : skt(`${numF(n)} sur ${numF(a)}`, `${numF(n)} of ${numF(a)}`)}</small>`; } });
  /* dates and money as people read them, in every cell; a table says the rest */
  PARTS.show = (d, r, f) => d.key === 'test_run' && f.n === 'agent' ? almAgentCell(r) : (SMART[d.key]?.show?.[f.n]?.(r[f.n], r) ?? (f.t === 'Date' ? h(dates(r[f.n])) : f.money ? (r[f.n] === '' ? '' : `<b class="pr">${cash(r[f.n], f.dec)}</b>`) : f.t === 'Int' ? (r[f.n] === '' ? '' : numF(r[f.n], 2)) : null));
  PARTS.lead = (d, r) => { const own = d.key === 'test_run' ? almRunListLead(d, r) : null; return own ?? SMART[d.key]?.lead?.(r) ?? null; }; PARTS.card = (d, r) => SMART[d.key]?.card?.(r) ?? null; PARTS.sum = (d, l) => l.length && SMART[d.key]?.sum ? `<em>${h(SMART[d.key].sum(l))}</em>` : ''; PARTS.tile = (d, r) => SMART[d.key]?.tile?.(r) ?? card(d, r);
  VIEWS.calendar = [skt('Calendrier', 'Calendar View'), 'calendar-days']; MORE_VIEWS.calendar = { fits: d => !!SMART[d.key]?.cal && !!fld(d, SMART[d.key].cal), body: calendarBody };
  BT.panel = [skt('Bloc de l’app', 'Block of the app'), 'layout-grid', 2]; BLOCK_BODY.panel = b => { const p = PANELS[b.k]; return p[1] === 1 ? p[2]() : `<section class="card"><h3>${h(b.l || p[0])}</h3>${p[2]()}</section>`; };
  Object.assign(A, {
    filters: (_, el) => popAt === el ? closePop() : openAll(), pf: (k, el) => popAt === el ? closePop() : openPart(k), fshut: () => closePop(), allf: () => { ALLF = !ALLF; again(); }, fdir: () => { vst().dir *= -1; again(); },
    fpin: k => { const d = D(), on = pinnedF(k), one = !!$('#pop .pf1'), t = partName(d, k); KEPT.pins[d.key] = on ? pinsOf().filter(x => x !== k) : [...pinsOf(), k]; keepLists(); if (one) closePop(); again(); toast(on ? skt(`« ${t} » est retiré du haut de la liste`, `“${t}” is taken off the top of the list`) : skt(`« ${t} » est affiché en haut de la liste`, `“${t}” is shown on top of the list`)); },
    chan: v => { const n = smart().seg[0]; setF(n, v ? [n, '=', v] : null); }, flag: k => setF('!' + k, hasF('!' + k) ? null : ['!' + k, 'flag', '']), chip: i => { vst().flt.splice(i, 1); again(); }, lqx: () => { vst().say = ''; say(); $('#lq').focus(); },
    fclear: () => { Object.assign(vst(), { flt: [], say: '' }); S.pg = 0; S.liked = false; again(); },
    fac: a => { const i = a.indexOf('|'), n = a.slice(0, i), v = a.slice(i + 1), f = vst().flt.find(x => x[0] === n), cur = f && ['=', 'in'].includes(f[1]) ? [].concat(f[2]) : [], l = cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v]; setF(n, l.length ? l.length > 1 ? [n, 'in', l] : [n, '=', l[0]] : null); },
    rng: a => { const [n, x, y] = a.split('|'), t = v => v === '' ? null : fld(D(), n).t === 'Date' ? v : +v, r = [t(x), t(y)], on = JSON.stringify(vst().flt.find(f => f[0] === n)?.[2]) === JSON.stringify(r); setF(n, on ? null : [n, 'range', r]); },
    grp2: n => { const one = $('#pop .pf1'); A.grp(n); one ? openPart('#grp') : openAll(); },
    tots: (_, el) => { const d = D(), own = KEPT.tot[d.key]; pop(el, smart().tots.map(x => `<button class="mi${own === x[0] ? ' on' : ''}" data-a="totk:${x[0]}"><span>${h(x[1])}</span><b>${h(x[2](totalRows()))}</b></button>`).join('') + `<hr><button class="mi${own ? '' : ' on'}" data-a="totk:"><span>${skt('Choisir selon le filtre', 'Choose from the filter')}</span></button>`, { w: 310, focus: false }); },
    totk: k => { KEPT.tot[D().key] = k; keepLists(); closePop(); draw(); },
    month: n => { MONTH = +n ? MONTH + +n : 0; draw(); }, calday: k => { const f = smart().cal; vst().flt = [...vst().flt.filter(x => x[0] !== f), [f, '=', k]]; A.view('list'); },
    figure: a => { const [k, view, ...f] = a.split('|'), d = BYKEY[k]; if (BR) return; V[d.name] = { ...vst(d.name), say: '', flt: JSON.parse(f.join('|')).map(([n, op, v]) => [n, op, op === 'in' ? v.map(x => optOf(d, n, x)) : op === '=' ? optOf(d, n, v) ?? v : v]) }; go({ dt: d.name, ...(view ? { view } : { view: 'list' }) }); },
  });
  document.addEventListener('input', e => { if (e.target.id !== 'lq') return; vst().say = e.target.value; clearTimeout(SAYT); SAYT = setTimeout(() => { if ($('#lq')) say(); }, 170); });
  document.addEventListener('change', e => { if (e.target.id === 'fsort') { vst().sort = e.target.value; again(); } });
  document.addEventListener('keydown', e => {
    const lq = e.target.id === 'lq';
    if (lq && e.key === 'Enter') { e.preventDefault(); clearTimeout(SAYT); say(); vst().flt.forEach(f => { if (f[0] !== '*') delete f.q; }); if (!vst().flt.some(isTyped)) vst().say = ''; draw(); if (!rows().length) toast(skt('Aucun résultat. Retire un critère pour élargir.', 'No result. Take a criterion off to widen.')); }
    else if (lq && e.key === 'Escape' && saying()) { e.stopPropagation(); A.lqx(); }
    else if (e.key === '/' && $('#lq') && !S.peek && !$('#dlg').open && !e.target.matches('input,textarea,select,[contenteditable=true]')) { e.preventDefault(); $('#lq').focus(); }
  }, true);
}
