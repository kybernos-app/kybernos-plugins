/* kybernos-db screens: the small summary of a list (but in the apps that keep the ring of statuses: `band` in model.js). It is never there by itself: « Add a summary » shows what Kaby proposes for this table, to keep, change or close. Everything is
   worked out in this page from the records shown, so it follows the filter. SMART[table].dash gives the ones of a table: [key, name, why it is useful now(records), tiles(records)]. */
const dkt = (fr, en) => kt(fr, en);
const TRYS = {}, tally = (l, f, v = () => 1) => { const m = new Map(); l.forEach(r => { const k = f(r); if (k) m.set(k, (m.get(k) || 0) + (+v(r) || 0)); }); return [...m].sort((a, b) => b[1] - a[1]); };
/* the last six weeks: [label, value, short label] */
const byWeek = f => Array.from({ length: 6 }, (_, i) => { const a = day(-7 * (5 - i) - 6), b = day(-7 * (5 - i)); return [i === 5 ? dkt('7 derniers jours', 'Last 7 days') : dkt(`Semaine du ${dates(a)}`, `Week of ${dates(a)}`), f(a, b), dates(a)]; });
const today0 = () => dkt('Aujourd’hui', 'Today');

/* a tile: title, value, how it moves, drawing */
const tileD = (t, v, sub, body) => `<section class="mg"><h4>${h(t)}</h4>${v || sub ? `<p>${v ? `<b>${h(v)}</b>` : ''}${sub || ''}</p>` : ''}${body}</section>`;
const small1 = t => `<small>${h(t)}</small>`, noneD = () => `<p class="mut1">${dkt('Rien à montrer ici.', 'Nothing to show here.')}</p>`;
const evo = l => { const a = l.at(-2)[1], b = l.at(-1)[1]; if (!a) return small1(dkt('sur 7 jours', 'over 7 days')); const p = Math.round((b / a - 1) * 100); return p ? `<em class="${p > 0 ? 'eup' : 'edn'}">${ic(p > 0 ? 'trending-up' : 'trending-down', 15)}${p > 0 ? '+' : '−'}${pct(Math.abs(p))}</em>${small1(dkt('en une semaine', 'in a week'))}` : small1(dkt('stable en une semaine', 'steady over a week')); };
const spoken = (l, fmt) => h(l.map(x => `${x[0]}${dkt(' : ', ': ')}${fmt(x[1])}`).join(', '));
const lineC = (l, fmt) => { const mx = Math.max(1, ...l.map(x => x[1])) * 1.12, X = i => i / (l.length - 1) * 100, Y = v => 100 - v / mx * 100, d = l.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(x[1]).toFixed(1)}`).join(''); return `<div class="lnc" role="img" aria-label="${spoken(l, fmt)}"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="ar1" d="${d}L100 100L0 100Z"/><path class="ln1" d="${d}"/></svg>${l.map((x, i) => `<i style="left:${X(i)}%" class="${i === l.length - 1 ? 'end' : ''}" title="${spoken([x], fmt)}"><u style="top:${Y(x[1])}%"></u></i>`).join('')}</div><div class="axx"><span>${h(l[0][2])}</span><span>${today0()}</span></div>`; };
/* columns: [label, value, short label, tone, no accent on the last one] */
const colC = (l, fmt) => { const mx = Math.max(1, ...l.map(x => x[1])); return `<div class="clc" role="img" aria-label="${spoken(l, fmt)}">${l.map((x, i) => `<i title="${spoken([x], fmt)}"><u class="${x[3] || (i === l.length - 1 && !x[4] ? 'now' : '')}" style="height:${x[1] ? Math.max(4, x[1] / mx * 100) : 0}%"></u></i>`).join('')}</div><div class="axx"><span>${h(l[0][2])}</span><span>${h(l.at(-1)[2])}</span></div>`; };
/* bars: [label, value, text, action, tone] */
const barC = (l, max) => { const mx = max || Math.max(1, ...l.map(x => x[1])); return `<div class="brc">${l.map(([t, v, x, a, c]) => { const g = a ? 'button' : 'div'; return `<${g}${a ? ` data-a="${h(a)}"` : ''}><span>${h(t)}</span><em>${h(x)}</em><i><u class="${c || ''}" style="width:${Math.max(v > 0 ? 2 : 0, Math.min(100, v / mx * 100))}%"></u></i></${g}>`; }).join('') || noneD()}</div>`; };
/* a ring with its legend: [label, number, colour, action] */
const ringC = (l, big, sub) => { const n = l.reduce((s, x) => s + x[1], 0) || 1, on = l.filter(x => x[1]), gap = on.length > 1 ? 1.6 : 0; let at = 0; return `<div class="rgc"><div class="rg1"><svg viewBox="0 0 42 42" aria-hidden="true"><circle class="bk1" cx="21" cy="21" r="15.915"/>${on.map(([, v, c]) => { const w = v / n * 100, L = Math.max(.5, w - gap), s = `<circle cx="21" cy="21" r="15.915" style="stroke:${c}" stroke-dasharray="${L} ${100 - L}" stroke-dashoffset="${25 - at - gap / 2}"/>`; at += w; return s; }).join('')}</svg><b>${h(big)}<small>${h(sub)}</small></b></div><div class="rgl">${l.map(([t, v, c, a]) => `<button data-a="${h(a)}"><i style="background:${c}"></i>${h(t)}<b>${v}</b></button>`).join('')}</div></div>`; };
const hueOf = (d, o) => HUE[d.colors[o] || 'gray'], stagesOf = (d, l) => fld(d, d.status).o.map(o => [o, l.filter(r => r[d.status] === o)]);
const ringOf = (d, l, big, sub) => ringC(stagesOf(d, l).map(([o, x]) => [o, x.length, hueOf(d, o), `fac:${d.status}|${o}`]), big, sub);
/* the days to come, what is late first */
const nextDays = (l, n, at) => [[dkt('En retard', 'Late'), l.filter(r => r[at] && r[at] < day(0)).length, dkt('Retard', 'Late'), 'bad', 1], ...Array.from({ length: n }, (_, i) => [i ? dates(day(i)) : today0(), l.filter(r => r[at] === day(i)).length, dates(day(i)), '', 1])];

/* the two every table has */
const watched = l => (smart().flags || []).map(f => [f, l.filter(r => f[3](r)).length]).filter(x => x[1]).sort((a, b) => b[0][4] - a[0][4]);
const DWATCH = ['watch', dkt('À surveiller', 'To watch'), l => { const [f, n] = watched(l)[0] || []; return n ? dkt(`« ${f[1]} » concerne ${plu(n, 'fiche')} en ce moment.`, `“${f[1]}” is about ${plu(n, 'record')} right now.`) : dkt('Rien à surveiller.', 'Nothing to watch.'); },
  l => watched(l).slice(0, 4).map(([f, n]) => `<section class="mg one1"><h4>${h(f[1])}</h4><p><b>${n}</b>${small1(dkt(`sur ${l.length}`, `of ${l.length}`))}</p><div class="brc"><button data-a="flag:${f[0]}" aria-label="${dkt('Filtrer', 'Filter')} ${h(f[1])}"><i><u class="${f[4] > 6 ? 'warn' : ''}" style="width:${n / l.length * 100}%"></u></i></button></div></section>`).join('') || noneD()];
const DSPLIT = ['split', dkt('Répartition', 'Breakdown'), () => dkt('Pour voir où en sont les fiches.', 'To see where the records stand.'), l => { const d = D(), g = vf(d).filter(f => f.t === 'Select' && f.n !== d.status).map(f => [f, tally(l, r => r[f.n])]).filter(x => x[1].length > 1).slice(0, 2); return (d.status ? tileD(fld(d, d.status).l, '', '', ringOf(d, l, numF(l.length), l.length > 1 ? dkt('fiches', 'records') : dkt('fiche', 'record'))) : '') + g.map(([f, c]) => tileD(f.l, '', '', barC(c.slice(0, 4).map(([t, n]) => [t, n, numF(n), `fac:${f.n}|${t}`])))).join(''); }];
const sums = l => { const d = D(); return [...(smart().dash || []), ...(watched(l).length || KEPT.sum[d.key] === 'watch' ? [DWATCH] : []), ...(d.status ? [DSPLIT] : [])]; };
const addSum = () => { const k = D().key, l = rows(); return ['list', 'gallery', 'map', 'calendar'].includes(S.view) && D().rows.length && !TRYS[k] && sums(l).length && !sums(l).some(x => x[0] === KEPT.sum[k]) ? `<button class="sadd" data-a="sumadd" aria-label="${dkt('Ajouter un résumé', 'Add a summary')}" title="${dkt('Kaby propose un petit tableau de bord', 'Kaby proposes a small dashboard')}">${ic('chart-line', 16)}<span>${dkt('Ajouter un résumé', 'Add a summary')}</span></button>` : ''; };
function sumBand() {
  const k = D().key, t = TRYS[k], l = rows(), all = sums(l), x = all.find(y => y[0] === (t || KEPT.sum[k])); if (!x) return '';
  const shut = `<button class="ib" data-a="sumshut" aria-label="${dkt('Fermer le résumé', 'Close the summary')}" title="${T('Close')}">${ic('x', 16)}</button>`, body = l.length ? `<div class="mgs">${x[3](l)}</div>` : `<p class="mut1">${dkt('Aucune fiche affichée.', 'No record shown.')}</p>`;
  return t ? `<section class="bn2 try" aria-label="${dkt('Proposition de Kaby', 'What Kaby proposes')}"><header>${ic('kaby-comment', 18)}<p><b>${dkt('Kaby propose : ', 'Kaby proposes: ')}${h(x[1])}.</b> ${l.length ? h(x[2](l)) : ''}</p>${shut}</header>${body}<footer>${btnS('sumkeep', dkt('Garder', 'Keep'), 'dark', 'check')}<div class="kop">${all.map(y => `<button data-a="sumpick:${y[0]}" class="${y === x ? 'on1' : ''}" aria-pressed="${y === x}">${h(y[1])}</button>`).join('')}</div></footer></section>` : `<section class="bn2" aria-label="${h(x[1])}"><header><button class="lk2" data-a="sumedit" title="${dkt('Voir les autres affichages', 'See the other displays')}">${h(x[1])}${ic('chevron-down', 14)}</button>${shut}</header>${body}</section>`;
}
const sumFocus = q => $(q)?.focus({ preventScroll: true });
if (!APP.band) {
  PARTS.band = sumBand; PARTS.sums = addSum;
  Object.assign(A, {
    sumadd: () => { TRYS[D().key] = sums(rows())[0][0]; draw(); sumFocus('.try [data-a=sumkeep]'); }, sumedit: () => { TRYS[D().key] = KEPT.sum[D().key]; draw(); sumFocus('.try [data-a=sumkeep]'); },
    sumpick: k => { TRYS[D().key] = k; draw(); sumFocus(`.try [data-a="sumpick:${k}"]`); }, sumkeep: () => { const k = D().key; KEPT.sum[k] = TRYS[k]; delete TRYS[k]; keepLists(); draw(); },
    sumshut: () => { const k = D().key; if (TRYS[k]) delete TRYS[k]; else delete KEPT.sum[k]; keepLists(); draw(); sumFocus('.sadd'); },
  });
}
