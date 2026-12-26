/* kybernos-db screens: People, Appointments and Time off (modules/people.json, modules/appointments.json, modules/leave.json): the « Planning » view, one line per employee and time from left to right, the working week, the time off with the
   appointments it touches, the free times of a day. The host is the one that says whether somebody is free (modules/appointments.mjs): a move it refuses comes back where it was, with the reason. */
const pkt = (fr, en) => kt(fr, en);
const TEAM = ['people', 'appointments', 'leave'].includes(APP.id), WD = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], AP = 'appointment', OFF = 'time_off';
const minOf = t => { const [a, b] = String(t).split(':').map(Number); return a * 60 + (b || 0); }, hmOf = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const hourT = t => LANG === 'fr' ? String(t).replace(/^0/, '').replace(':00', ' h').replace(':', ' h ') : String(t);
/* the week as the host writes it: « mon 09:00-12:00, 14:00-18:00 », one line per day */
const weekOf = r => { const w = WD.map(() => []); String(r?.hours || '').split('\n').forEach(l => { const i = WD.indexOf(l.slice(0, 3)); if (i >= 0) w[i] = l.slice(4).split(', ').map(s => s.split('-')); }); return w; };
const weekT = w => w.map((l, i) => l.length ? WD[i] + ' ' + l.map(s => s.join('-')).join(', ') : '').filter(Boolean).join('\n');
const wdOf = d => (new Date(d + 'T12:00').getDay() + 6) % 7, gapOf = (a, b) => Math.round((new Date(a + 'T12:00') - new Date(b + 'T12:00')) / 864e5);
const dayT = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(d + 'T12:00').toLocaleDateString(LANG === 'fr' ? 'fr-FR' : 'en-GB', o), up1 = s => s.replace(/^./, c => c.toUpperCase());
const NOON = 780, HALF = { am: [0, NOON], pm: [NOON, 1440] }, halfOf = r => HALF[keyIn(OFF, r, 'period')], within = (r, half) => !half || minOf(r.time) < half[1] && minOf(r.time) + lenOf(r) > half[0];
const lastOf = r => r.until || r.date, spanD = r => (lastOf(r) === r.date ? dates(r.date) : pkt(`${dates(r.date)} au ${dates(lastOf(r))}`, `${dates(r.date)} to ${dates(lastOf(r))}`)) + (halfOf(r) ? `, ${r.period.toLowerCase()}` : '');
const apSt = r => keyIn(AP, r, 'status'), offSt = r => keyIn(OFF, r, 'status'), isOn = r => !['cancelled', 'no_show'].includes(apSt(r)), staffL = () => recs('staff').filter(r => keyIn('staff', r, 'status') !== 'left').sort((a, b) => a.title.localeCompare(b.title));
const offOf = (id, d) => recs(OFF).find(r => r.staff === id && !halfOf(r) && offSt(r) === 'ok' && r.date <= d && lastOf(r) >= d), byTime = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);
/* still to come: held, and not over at this hour */
const ahead = r => { const n = new Date(); return isOn(r) && apSt(r) !== 'done' && (r.date > day(0) || r.date === day(0) && minOf(r.time) + lenOf(r) > n.getHours() * 60 + n.getMinutes()); };
const faceP = (r, c = '') => picOf(BYKEY.staff, r) ? pic(BYKEY.staff, r, 'rnd ' + c) : face(r?.title, c), nameS = id => recd('staff', id)?.title || '', first1 = id => nameS(id).split(' ')[0], serv = r => recd('service', r.service), lenOf = r => +r.duration || 30;

/* ---------- the view: a day, a week or a month, one line per employee ---------- */
const GT = { span: 'week', at: 0, a: 480, b: 1200 };
const gtN = () => ({ day: 1, week: 7, month: 28 })[GT.span], gtFrom = () => GT.span === 'day' ? GT.at : -wdOf(day(0)) + (GT.span === 'week' ? 7 : 28) * GT.at;
const gtX = (i, m) => (i + Math.max(0, Math.min(1, (m - GT.a) / (GT.b - GT.a)))) / gtN() * 100, gtBox = (a, b) => `left:${a.toFixed(3)}%;width:${(b - a).toFixed(3)}%`;
function gtRow(p, from, n) {
  const k = D().key, l = rows(), one = GT.span === 'day', month = GT.span === 'month', ds = Array.from({ length: n }, (_, i) => day(from + i)), week = weekOf(p), shut = (a, b, t = '') => b > a ? `<i style="${gtBox(a, b)}">${t}</i>` : '';
  const shade = ds.map((d, i) => { const w = week[wdOf(d)]; if (!w.length) return shut(gtX(i, GT.a), gtX(i, GT.b), month ? '' : `<span>${p.hours ? pkt('Repos', 'Off') : pkt('Sans horaires', 'No hours')}</span>`); if (month) return ''; let at = GT.a; return w.map(([a, b]) => { const s = shut(gtX(i, at), gtX(i, minOf(a))); at = minOf(b); return s; }).join('') + shut(gtX(i, at), gtX(i, GT.b)); }).join('');
  const offs = recs(OFF).filter(r => r.staff === p.name && offSt(r) !== 'no' && (k !== OFF || l.includes(r)) && r.date <= ds[n - 1] && lastOf(r) >= ds[0]).map(r => {
    const a = Math.max(0, gapOf(r.date, ds[0])), b = Math.min(n, gapOf(lastOf(r), ds[0]) + 1), ask = offSt(r) === 'asked', [x, y] = halfOf(r) && !month ? halfOf(r).map(m => gtX(0, m) * n / 100) : [0, 1];
    return `<button class="gz6 abs${ask ? ' ask' : ''}" data-a="${h(ask ? 'offok:' + r.name : opens(OFF, r))}" style="${gtBox((a + x) / n * 100, (b - 1 + y) / n * 100)}" title="${h(`${r.title}, ${spanD(r)}`)}"><b>${h(r.title)}</b>${n / (b - a) < 10 || one ? `<small>${h(r.status)}</small>` : ''}</button>`;
  }).join('');
  const mine = (k === AP ? l : recs(AP)).filter(r => r.staff === p.name && isOn(r) && r.date >= ds[0] && r.date <= ds[n - 1]);
  const bars = month ? ds.map((d, i) => { const c = mine.filter(r => r.date === d).length; return c ? `<button class="gz7" data-a="gtday:${from + i}" style="${gtBox(i / n * 100, (i + 1) / n * 100)}" aria-label="${h(`${dayT(d)}, ${plu(c, pkt('rendez-vous', 'appointment'), pkt('rendez-vous', 'appointments'))}`)}">${c}</button>` : ''; }).join('')
    : mine.map(r => { const i = gapOf(r.date, ds[0]), a = minOf(r.time), t = `${hourT(r.time)}, ${r.title}`; return `<button class="gz6 ap ${BYKEY[AP].colors[r.status] || 'gray'}" data-pa="${h(r.name)}" data-a="${h(opens(AP, r))}" style="${gtBox(gtX(i, a), gtX(i, a + lenOf(r)))}" title="${h([t, serv(r)?.title].filter(Boolean).join(', '))}" aria-label="${h(t)}"><b>${h(r.title)}</b><small>${hourT(r.time)}</small></button>`; }).join('');
  return `<button class="gz4" data-a="${h(opens('staff', p))}">${faceP(p)}<span>${h(p.title)}<small>${h(p.role)}</small></span></button><div class="gz5" data-pp="${h(p.name)}">${shade}${bars}${offs}</div>`;
}
const askedBars = () => recs(OFF).filter(r => offSt(r) === 'asked').sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3).map(r => `<section class="gz9">${faceP(recd('staff', r.staff))}<span><b>${h(nameS(r.staff))}</b> ${pkt('demande une absence', 'asks for time off')}${pkt(' :', ':')} ${h(r.title)}, ${spanD(r)}</span>${btnS('offno:' + r.name, pkt('Refuser', 'Refuse'))}${btnS('offok:' + r.name, pkt('Répondre', 'Answer'), 'dark')}</section>`).join('');
function planBody() {
  const n = gtN(), from = gtFrom(), k = D().key, l = rows(), team = staffL().filter(r => k !== 'staff' || l.includes(r)), all = team.flatMap(p => weekOf(p).flat()), seen = recs(AP).filter(r => isOn(r) && r.time && r.date >= day(from) && r.date < day(from + n)), one = GT.span === 'day';
  /* from the first hour somebody works to the last one, and never less than eight hours */
  GT.a = Math.floor(Math.min(540, ...all.map(s => minOf(s[0])), ...seen.map(r => minOf(r.time))) / 60) * 60; GT.b = Math.min(1440, Math.ceil(Math.max(GT.a + 480, ...all.map(s => minOf(s[1])), ...seen.map(r => minOf(r.time) + lenOf(r))) / 60) * 60);
  const hrs = (GT.b - GT.a) / 60, now = new Date(), m = now.getHours() * 60 + now.getMinutes(), dm = { day: 'numeric', month: 'short' }, t = one ? up1(dayT(day(from))) : pkt(`Du ${dayT(day(from), dm)} au ${dayT(day(from + n - 1), dm)}`, `${dayT(day(from), dm)} to ${dayT(day(from + n - 1), dm)}`), idle = recs(AP).filter(r => !r.staff && isOn(r) && r.date >= day(from) && r.date < day(from + n)).length;
  const heads = one ? Array.from({ length: hrs }, (_, i) => `<span>${hourT(hmOf(GT.a + i * 60))}</span>`) : Array.from({ length: n }, (_, i) => `<button data-a="gtday:${from + i}" class="${from + i === 0 ? 'td' : ''}" aria-label="${h(dayT(day(from + i)))}">${dayT(day(from + i), { weekday: GT.span === 'month' ? 'narrow' : 'short' })} <b>${+day(from + i).slice(8)}</b></button>`);
  return `<div class="lw gzp">${band()}<div class="chd"><h2>${h(t)}</h2>${btnS('off:', pkt('Ajouter une absence', 'Add time off'), 'soft', 'plus')}<span class="gzs" role="group" aria-label="${pkt('Durée', 'Length')}">${[['day', pkt('Jour', 'Day')], ['week', pkt('Semaine', 'Week')], ['month', pkt('Mois', 'Month')]].map(([x, y]) => `<button data-a="gtspan:${x}" aria-pressed="${GT.span === x}">${y}</button>`).join('')}</span><button class="ib soft" data-a="gtgo:-1" aria-label="${pkt('Avant', 'Earlier')}">${ic('chevron-left')}</button><button class="bt soft" data-a="gtgo:0">${pkt('Aujourd’hui', 'Today')}</button><button class="ib soft" data-a="gtgo:1" aria-label="${pkt('Après', 'Later')}">${ic('chevron-right')}</button></div>${askedBars()}
  ${team.length ? `<div class="gz0 ${GT.span}" style="--n:${one ? hrs : n}" tabindex="0" role="region" aria-label="${pkt('Planning', 'Schedule')}"><div class="gz1"><div class="gz2"></div><div class="gz2 gz3">${heads.join('')}</div>${team.map(p => gtRow(p, from, n)).join('')}${from <= 0 && from + n > 0 && m > GT.a && m < GT.b ? `<div class="gz8"><i style="left:${gtX(-from, m).toFixed(3)}%"></i></div>` : ''}</div></div>` : `<p class="hint">${pkt('Ajoute un employé et ses horaires pour voir le planning.', 'Add an employee and their hours to see the schedule.')}</p>`}
  ${idle ? `<p class="hint">${plu(idle, pkt('rendez-vous sans employé', 'appointment without an employee'), pkt('rendez-vous sans employé', 'appointments without an employee'))}</p>` : ''}</div>`;
}

/* ---------- the working week, in the record of an employee ---------- */
const setWeek = fn => guard(r => { const w = weekOf(r); fn(w); change(D(), r, { hours: weekT(w) }); draw(); });
const weekB = r => { const w = weekOf(r); return `<div class="tmw">${w.map((l, i) => `<div><button class="tms" role="switch" aria-checked="${!!l.length}" data-a="hday:${i}"><i></i><span>${up1(dayT('2024-01-0' + (i + 1), { weekday: 'long' }))}</span></button><span class="tmh">${l.map(([a, b], j) => `<span><input class="in" type="time" step="900" data-hr="${i}|${j}|0" value="${a}" aria-label="${pkt('Début', 'Start')}"><em>${pkt('à', 'to')}</em><input class="in" type="time" step="900" data-hr="${i}|${j}|1" value="${b === '24:00' ? '23:59' : b}" aria-label="${pkt('Fin', 'End')}">${j ? `<button class="ib" data-a="hdel:${i}|${j}" aria-label="${pkt('Retirer ces heures', 'Take these hours off')}">${ic('x')}</button>` : ''}</span>`).join('') || `<em>${pkt('Repos', 'Off')}</em>`}</span>${l.length === 1 ? `<button class="bt soft" data-a="hadd:${i}">${pkt('Ajouter une pause', 'Add a break')}</button>` : ''}</div>`).join('')}</div>${r.hours ? '' : btnS('hstd', pkt('Du lundi au vendredi, 9 h à 18 h', 'Monday to Friday, 9:00 to 18:00'), 'soft', 'check')}`; };

/* ---------- a time off, and the appointments it touches ---------- */
let O = null;
/* what Time off adds to this window when its module is there (leave.js): `kind()` a field, `sum()` what the days cost, `values()` what is written with it */
let OFFMORE = null;
const offMore = () => (OFFMORE && fld(BYKEY[OFF], 'kind') ? OFFMORE : null);
const hits = () => recs(AP).filter(r => r.staff === O.p && r.date >= O.a && r.date <= O.b && r.date >= day(0) && ['pending', 'confirmed'].includes(apSt(r)) && within(r, HALF[O.m])).sort(byTime);
/* who else could take an appointment: the free times of the host, asked once for each */
async function standIns() {
  const at = O; await Promise.all(hits().filter(r => r.service && !(r.name in at.who)).map(async r => { at.who[r.name] = ''; const x = await api('GET', '/slots' + qs({ service: real(r.service), from: r.date, days: 1 })), s = x.ok ? x.days[0]?.times.find(t => t.time === r.time)?.staff.find(id => id !== real(at.p)) : ''; if (s) { at.who[r.name] = s; at.do[r.name] ??= 'give'; } }));
  if (O === at && $('#dlg').open) drawOff();
}
function drawOff() {
  const l = hits(), opts = r => [...(O.who[r.name] ? [['give', pkt('Confier à ', 'Give to ') + first1(O.who[r.name])]] : []), ['move', pkt('Proposer un autre moment', 'Offer another time')], ['stop', pkt('Annuler', 'Cancel it')], ['keep', pkt('Ne rien changer', 'Leave it')]], fd = (t, c) => `<label class="fd"><span>${t}</span>${c}</label>`;
  dlg(O.id ? pkt('Répondre à la demande', 'Answer the request') : pkt('Ajouter une absence', 'Add time off'), `<div class="tmo">${fd(BYKEY.staff.name, `<span class="qf sel w"><select data-off="p"${O.id ? ' disabled' : ''}>${staffL().map(r => `<option value="${h(r.name)}"${r.name === O.p ? ' selected' : ''}>${h(r.title)}</option>`).join('')}</select>${ic('chevrons-up-down', 14)}</span>`)}${fd(pkt('Motif', 'Reason'), `<input class="in" data-off="t" value="${h(O.t)}">`)}${fd(pkt('Du', 'From'), `<input class="in" type="date" data-off="a" value="${O.a}">`)}${fd(pkt('Au', 'To'), `<input class="in" type="date" data-off="b" value="${O.b}" min="${O.a}">`)}${fd(fld(BYKEY[OFF], 'period').l, `<span class="qf sel w"><select data-off="m">${['day', 'am', 'pm'].map(k => `<option value="${k}"${k === O.m ? ' selected' : ''}>${h(optIn(OFF, 'period', k))}</option>`).join('')}</select>${ic('chevrons-up-down', 14)}</span>`)}${offMore()?.kind(fd) || ''}</div>${offMore()?.sum() || ''}
  ${!BYKEY[AP] ? '' : l.length ? `<h3>${plu(l.length, pkt('rendez-vous touché', 'appointment touched'), pkt('rendez-vous touchés', 'appointments touched'))}</h3><div class="rl tml">${l.map(r => `<div><span>${h(r.title)}<small>${h([dayT(r.date, { weekday: 'long', day: 'numeric' }), hourT(r.time), serv(r)?.title].filter(Boolean).join(', '))}</small></span><span class="qf sel"><select data-offdo="${h(r.name)}" aria-label="${h(pkt('Que faire pour ', 'What to do for ') + r.title)}">${opts(r).map(([k, t]) => `<option value="${k}"${k === (O.do[r.name] || 'move') ? ' selected' : ''}>${h(t)}</option>`).join('')}</select>${ic('chevrons-up-down', 14)}</span></div>`).join('')}</div><p class="hint">${pkt('Personne n’est prévenu tout seul : Kaby te prépare les messages, tu les relis.', 'Nobody is told on their own: Kaby prepares the messages, you read them.')}</p>` : `<p class="hint">${pkt('Aucun rendez-vous touché. Ce moment ne sera plus proposé.', 'No appointment touched. This time will not be offered.')}</p>`}`, btnS('close', T('Cancel')) + (offMore() && !O.id ? btnS('offask', pkt('Envoyer la demande', 'Send the request')) : '') + btnS('offgo', O.id ? pkt('Accepter l’absence', 'Accept the time off') : T('Save'), 'dark', 'check'));
}
const openOff = o => { O = { who: {}, do: {}, ...o }; drawOff(); standIns(); };

/* ---------- the free times of the day chosen, under the time of an appointment ---------- */
let FREE = { k: '', l: [] };
function freeB(r) {
  if (!r.service || !r.date || r.date < day(0) || String(r.service).startsWith('new-')) return ''; const k = [r.service, r.staff, r.date, SEQ].join('|');
  if (FREE.k !== k) { FREE = { k, l: null }; api('GET', '/slots' + qs({ service: r.service, from: r.date, days: 1, ...(r.staff ? { staff: r.staff } : {}) })).then(x => { if (FREE.k !== k) return; FREE.l = x.ok ? x.days[0].times : []; const e = $('.tmf'); if (e) e.outerHTML = freeB(S.draft); }); }
  if (!FREE.l) return `<div class="tmf"></div>`; const half = FREE.l.length > 12 ? FREE.l.filter(t => t.time.endsWith(':00') || t.time.endsWith(':30')) : FREE.l;
  return `<div class="tmf">${half.map(t => `<button class="chip${t.time === r.time ? ' on' : ''}" data-a="free:${t.time}|${t.staff[0]}" aria-pressed="${t.time === r.time}">${hourT(t.time)}</button>`).join('') || `<small>${pkt('Aucun moment libre ce jour-là.', 'No free time on that day.')}</small>`}</div>`;
}

if (TEAM) {
  Object.assign(REFUSALS, { taken: pkt('cette personne a déjà un rendez-vous à ce moment', 'this person already has an appointment then'), time_off: pkt('cette personne est absente à ce moment', 'this person is off then'), no_staff: pkt('choisis l’employé', 'choose the employee'), dates: pkt('la fin est avant le début', 'the end is before the start'), time: pkt('l’heure ne va pas, écris-la comme 09:30', 'the time does not work, write it like 09:30') });
  VIEWS.planning = [pkt('Planning', 'Schedule'), 'chart-gantt']; MORE_VIEWS.planning = { fits: d => ['staff', AP, OFF].includes(d.key), body: planBody };
  A.gtgo = n => { GT.at = +n ? GT.at + +n : 0; draw(); }; A.gtday = i => { GT.span = 'day'; GT.at = +i; draw(); };
  A.gtspan = s => { if (s === GT.span) return; const i = gtFrom(), in0 = i <= 0 && i + gtN() > 0, base = -wdOf(day(0)); GT.at = in0 ? 0 : s === 'day' ? i : Math.floor((i - base) / (s === 'week' ? 7 : 28)); GT.span = s; draw(); };

  A.hday = i => setWeek(w => { w[i] = w[i].length ? [] : [...(w.find(l => l.length) || [['09:00', '18:00']])].map(s => [...s]); }); A.hstd = () => setWeek(w => { for (let i = 0; i < 5; i++) w[i] = [['09:00', '18:00']]; });
  A.hadd = i => setWeek(w => { const [a, b] = w[i][0], m = Math.round((minOf(a) + minOf(b)) / 120) * 60; if (m - 30 > minOf(a) && m + 30 < minOf(b)) w[i] = [[a, hmOf(m - 30)], [hmOf(m + 30), b]]; }); A.hdel = a => setWeek(w => { const [i, j] = a.split('|'); w[i].splice(+j, 1); });
  document.addEventListener('change', e => {
    const q = e.target.dataset;
    if (q.hr) { const [i, j, k] = q.hr.split('|'), r = live(), l = weekOf(r)[i], v = structuredClone(l); v[j][k] = e.target.value; if (!e.target.value || v.some((s, n) => s[0] >= s[1] || n && v[n - 1][1] > s[0])) { e.target.value = l[j][k]; return toast(pkt('La fin doit venir après le début.', 'The end must come after the start.')); } return setWeek(w => { w[i] = v; }); }
    if (q.off) { O[q.off] = e.target.value; if (!O.a) O.a = day(0); if (!O.b || O.b < O.a) O.b = O.a; if (q.off !== 't') Object.assign(O, { who: {}, do: {} }); drawOff(); return void standIns(); }
    if (q.offdo) O.do[q.offdo] = e.target.value;
  });

  A.off = p => { if (S.dirty) return toast(T('Save the record first')); const l = staffL(); if (!l.length) return toast(pkt('Ajoute d’abord un employé.', 'Add an employee first.')); openOff({ p: p || l[0].name, a: day(1), b: day(1), m: 'day', t: pkt('Congé', 'Holiday'), ...offMore()?.start() }); };
  A.offok = id => { const r = recd(OFF, id); openOff({ id, p: r.staff, a: r.date, b: lastOf(r), m: keyIn(OFF, r, 'period') || 'day', t: r.title, ...offMore()?.start(r) }); };
  A.offno = id => { const u = snap([BYKEY[OFF]]), r = recd(OFF, id); change(BYKEY[OFF], r, { status: optIn(OFF, 'status', 'no') }); draw(); toast(pkt('Absence refusée', 'Time off refused'), u); };
  A.offgo = () => {
    const l = hits().map(r => [r, O.do[r.name] || 'move']).filter(x => x[1] !== 'keep'), ok = optIn(OFF, 'status', 'ok'), v = { title: O.t.trim() || pkt('Absence', 'Time off'), staff: O.p, date: O.a, until: O.b, period: optIn(OFF, 'period', O.m), status: ok, ...offMore()?.values() }, said = l.map(([r, k]) => `- ${r.title}, ${dayT(r.date)}, ${hourT(r.time)}${pkt(' : ', ': ')}${k === 'give' ? pkt('avec ', 'with ') + nameS(O.who[r.name]) : k === 'stop' ? pkt('annulé', 'cancelled') : pkt('à déplacer, propose trois moments libres', 'to move, offer three free times')}`);
    l.forEach(([r, k]) => change(BYKEY[AP], r, k === 'give' ? { staff: O.who[r.name] } : k === 'stop' ? { status: optIn(AP, 'status', 'cancelled'), ...(+r.paid ? { payment: optIn(AP, 'payment', 'refund') } : {}) } : { status: optIn(AP, 'status', 'pending') }));
    O.id ? change(BYKEY[OFF], recd(OFF, O.id), v) : put(BYKEY[OFF], v); const who = nameS(O.p); A.close(); draw(); toast(pkt('Absence enregistrée', 'Time off saved'));
    if (said.length && typeof kaby === 'function') kaby({ text: pkt(`${who} ne sera pas là. Prépare un message court pour chaque client, sans l’envoyer :\n`, `${who} will be off. Prepare a short message for each customer, do not send it:\n`) + said.join('\n') });
  };

  /* ---------- the records ---------- */
  PARTS.top.staff = (d, r) => `<section class="tmt">${faceP(r, 'lg')}<div><b>${h(r.title)}</b><small>${h(r.role)}</small></div><span class="sp"></span>${btnS('off:' + r.name, pkt('Ajouter une absence', 'Add time off'), 'soft', 'plus')}</section>`;
  PARTS.below.staff = (d, r) => {
    const o = recs(OFF).filter(x => x.staff === r.name && lastOf(x) >= day(0)).sort((a, b) => a.date.localeCompare(b.date)), next = recs(AP).filter(x => x.staff === r.name && ahead(x)).sort(byTime).slice(0, 5);
    return sect(pkt('Semaine type', 'Usual week'), weekB(r)) + (BYKEY.service ? sect(pkt('Fait ces prestations', 'Does these services'), recs('service').length ? `<div class="mu">${recs('service').map(s => { const on = (s.staff || []).includes(r.name); return `<button class="chip${on ? ' on' : ''}" data-a="does:${h(s.name)}" aria-pressed="${on}">${h(s.title)}</button>`; }).join('')}</div>` : `<p class="hint">${pkt('Aucune prestation pour l’instant.', 'No service yet.')}</p>`) : '')
      + sect(pkt('Absences à venir', 'Coming time off'), o.length ? lines(o.map(x => recBtn(OFF, x, '', x.title, spanD(x), badge(BYKEY[OFF], x.status)))) : `<p class="hint">${pkt('Aucune absence prévue.', 'No time off planned.')}</p>`) + (next.length ? sect(pkt('Prochains rendez-vous', 'Next appointments'), lines(next.map(apLine))) : '');
  };
  A.does = id => guard(r => { const s = recd('service', id), l = s.staff || [], u = snap([BYKEY.service]); change(BYKEY.service, s, { staff: l.includes(r.name) ? l.filter(x => x !== r.name) : [...l, r.name] }); draw(); toast(T('Saved'), u); });
  const apLine = r => recBtn(AP, r, faceP(recd('staff', r.staff)), r.title, h([up1(relOf(r.date)), hourT(r.time), serv(r)?.title].filter(Boolean).join(', ')), badge(BYKEY[AP], r.status)), relOf = d => { const n = dleft(d); return n === 0 ? pkt('aujourd’hui', 'today') : n === 1 ? pkt('demain', 'tomorrow') : dayT(d, { weekday: 'short', day: 'numeric', month: 'short' }); };
  PARTS.top[AP] = (d, r) => {
    const s = apSt(r), over = r.date && r.date <= day(0), nx = s === 'pending' ? ['confirmed', pkt('Confirmer', 'Confirm'), 'check'] : s === 'confirmed' && over ? ['done', pkt('Terminé', 'Done'), 'circle-check'] : null, c = recd('contact', r.contact);
    return `<section class="tmt">${face(r.title, 'lg')}<div><b>${h(r.title)}</b><small>${h([r.date && up1(dayT(r.date)), r.time && hourT(r.time), r.staff && pkt('avec ', 'with ') + nameS(r.staff)].filter(Boolean).join(', '))}</small>${c ? `<button class="lk2" data-a="${h(opens('contact', c))}">${pkt('Voir le contact', 'See the contact')}</button>` : ''}</div><span class="sp"></span>${s === 'confirmed' && over ? btnS('apst:no_show', pkt('Pas venu', 'No-show')) : isOn(r) && s !== 'done' ? btnS('apst:cancelled', pkt('Annuler', 'Cancel')) : ''}${nx ? btnS('apst:' + nx[0], nx[1], 'dark', nx[2]) : ''}</section>`;
  };
  A.apst = k => guard(r => { const d = D(), u = snap([d]), s = optOf(d, 'status', k); change(d, r, { status: s, ...(k === 'cancelled' && +r.paid ? { payment: optOf(d, 'payment', 'refund') } : {}) }); draw(); toast(`${r.title}${pkt(' : ', ': ')}${s}`, u); });
  PARTS.tail[AP] = (d, r) => { const l = recs(AP).filter(x => x.name !== r.name && (r.contact ? x.contact === r.contact : x.title === r.title)).sort((a, b) => byTime(b, a)).slice(0, 4); return ideasSect(d, r) + (l.length ? sect(pkt('Autres rendez-vous de ce client', 'Other appointments of this customer'), lines(l.map(x => recBtn(AP, x, faceP(recd('staff', x.staff)), up1(`${relOf(x.date)}, ${hourT(x.time)}`), h(serv(x)?.title), badge(BYKEY[AP], x.status))))) : ''); };
  PARTS.field[AP + '.time'] = (d, f, r) => `<div class="fd" data-fd="time"><label for="f_time">${h(f.l)} <b>*</b></label><span class="qf w"><input id="f_time" data-e="time" data-k="etime" type="time" step="300" value="${h(r.time)}"></span>${freeB(r)}</div>`;
  A.free = a => { const [t, p] = a.split('|'); S.draft.time = t; if (!S.draft.staff) S.draft.staff = p; S.dirty = true; draw(); };
  document.addEventListener('change', e => { if (D()?.key === AP && S.draft && ['date', 'service', 'staff'].includes(e.target.dataset.e)) { const x = $('.tmf'); x ? x.outerHTML = freeB(S.draft) || '<div class="tmf"></div>' : $('[data-fd="time"]')?.insertAdjacentHTML('beforeend', freeB(S.draft)); } });

  /* ---------- the lists ---------- */
  const both = (one, many) => l => plu(l.length, one, many), money = f => l => cash0(sumOf(l, f));
  SMART[AP] = {
    ex: pkt('à confirmer cette semaine', 'to confirm this week'), seg: ['status', { pending: pkt('À confirmer', 'To confirm'), confirmed: pkt('Confirmés', 'Confirmed'), done: pkt('Terminés', 'Done') }, {}], num: ['price'], dates: { date: 'next' }, cal: 'date', calT: r => `${hourT(r.time)} ${r.title}`,
    flags: [['today', pkt('Aujourd’hui', 'Today'), /aujourd hui|today/, r => r.date === day(0), 9], ['week', pkt('Sept prochains jours', 'Next seven days'), /cette semaine|this week/, r => r.date >= day(0) && r.date <= day(6), 7], ['nostaff', pkt('Sans employé', 'Without an employee'), /sans employe|without (an )?employee/, r => !r.staff && isOn(r), 5]],
    tots: [['count', pkt('Rendez-vous', 'Appointments'), both(pkt('rendez-vous', 'appointment'), pkt('rendez-vous', 'appointments'))], ['price', pkt('Prix', 'Price'), money(r => r.price)], ['paid', pkt('Déjà payé', 'Paid'), money(r => r.paid)]], show: { time: v => h(hourT(v)), staff: v => h(nameS(v)) },
    ideas: r => { const s = apSt(r), w = `${r.title}, ${dayT(r.date)}, ${hourT(r.time)}${serv(r) ? ', ' + serv(r).title : ''}`; return [
      s === 'pending' && ['slots', 'calendar-days', pkt('Proposer trois moments', 'Offer three times'), pkt('Avec les vrais moments libres', 'From the real free times'), 80, pkt(`Regarde les moments libres et prépare un message à ce client avec trois propositions : ${w}.`, `Look at the free times and prepare a message to this customer with three of them: ${w}.`) + draftOnly()],
      s === 'confirmed' && r.date >= day(0) && ['remind', 'mail', pkt('Préparer un rappel', 'Prepare a reminder'), up1(relDay(r.date)), 40, pkt(`Prépare un rappel court pour ce rendez-vous : ${w}.`, `Prepare a short reminder for this appointment: ${w}.`) + draftOnly()],
      s === 'no_show' && ['back', 'mail', pkt('Reprendre contact', 'Get back in touch'), pkt('Le client n’est pas venu', 'The customer did not come'), 60, pkt(`Ce client n’est pas venu : ${w}. Prépare un message aimable pour reprendre rendez-vous.`, `This customer did not come: ${w}. Prepare a kind message to book again.`) + draftOnly()]].filter(Boolean); },
  };
  SMART.service = { ex: pkt('proposées avec acompte', 'offered with a deposit'), num: ['price', 'duration'], seg: ['status', { live: pkt('Proposées', 'Offered'), draft: pkt('Brouillons', 'Drafts') }, {}], show: { duration: v => v === '' ? '' : v + ' min' } };
  SMART.staff = { ex: pkt('en poste', 'working'), lead: r => faceP(r) + two(h(r.title), h(r.role)) };
  SMART[OFF] = { ex: pkt('demandées', 'requested'), seg: ['status', { asked: pkt('À répondre', 'To answer'), ok: pkt('Acceptées', 'Accepted') }, {}], dates: { date: 'next' }, cal: 'date', calT: r => `${first1(r.staff)}${pkt(' : ', ': ')}${r.title}`, show: { staff: v => h(nameS(v)) } };

  /* ---------- the home pages ---------- */
  const next7 = () => recs(AP).filter(r => isOn(r) && r.date >= day(0) && r.date <= day(6)), monthL = l => l.filter(r => isOn(r) && r.date.slice(0, 7) === day(0).slice(0, 7));
  Object.assign(PANELS, {
    here: [pkt('Au travail aujourd’hui', 'At work today'), 2, () => lines(staffL().map(r => { const w = weekOf(r)[wdOf(day(0))], o = offOf(r.name, day(0)); return recBtn('staff', r, faceP(r), r.title, h(r.role), `<em>${o ? h(o.title) : w.length ? `${hourT(w[0][0])} ${pkt('à', 'to')} ${hourT(w.at(-1)[1])}` : r.hours ? pkt('Repos', 'Off') : pkt('Sans horaires', 'No hours')}</em>`); })), ['staff', OFF]],
    offasked: [pkt('Absences à répondre', 'Time off to answer'), 2, () => lines(recs(OFF).filter(r => offSt(r) === 'asked').map(r => `<div>${faceP(recd('staff', r.staff))}<span>${h(nameS(r.staff))}<small>${h(r.title)}, ${spanD(r)}</small></span>${btnS('offok:' + r.name, pkt('Répondre', 'Answer'), 'dark')}</div>`)), [OFF, 'staff']],
    offnext: [pkt('Prochaines absences', 'Next time off'), 2, () => lines(recs(OFF).filter(r => offSt(r) === 'ok' && lastOf(r) >= day(0)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6).map(r => recBtn(OFF, r, faceP(recd('staff', r.staff)), nameS(r.staff), h(r.title), `<em>${spanD(r)}</em>`))), [OFF, 'staff']],
    ap7: figure(AP, pkt('Sept prochains jours', 'Next seven days'), () => numF(next7().length), () => pkt('rendez-vous prévus', 'appointments planned'), [['!week', 'flag', '']]), apwait: figure(AP, pkt('À confirmer', 'To confirm'), l => numF(l.filter(r => apSt(r) === 'pending').length), () => pkt('attendent une réponse', 'wait for an answer'), [['status', '=', 'pending']]),
    apmonth: figure(AP, pkt('Ce mois-ci', 'This month'), l => cash0(sumOf(monthL(l), r => r.price)), l => plu(monthL(l).length, pkt('rendez-vous', 'appointment'), pkt('rendez-vous', 'appointments'))), apmoney: figure(AP, pkt('Déjà payé', 'Paid'), l => cash0(sumOf(monthL(l), r => r.paid)), () => pkt('ce mois-ci', 'this month')),
    apnext: [pkt('Prochains rendez-vous', 'Next appointments'), 2, () => lines(recs(AP).filter(r => ahead(r)).sort(byTime).slice(0, 7).map(apLine)), [AP, 'staff']],
  });

  /* ---------- a bar moved to another time, another day or another employee ---------- */
  let dropped = false;
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest?.('.gz6.ap'); if (!el || e.button || e.pointerType === 'touch' || BR || S.dirty) return; e.preventDefault();
    const r = recd(AP, el.dataset.pa), dx = e.clientX - el.getBoundingClientRect().left, x0 = e.clientX, y0 = e.clientY, len = lenOf(r), n = gtN(), from = gtFrom(); let to = null, on = false;
    const mv = m => {
      if (!on && Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return; on = true; el.classList.add('mv'); const c = document.elementsFromPoint(m.clientX, m.clientY).find(q => q.classList?.contains('gz5')); if (!c) return;
      const b = c.getBoundingClientRect(), f = Math.max(0, Math.min(n - .001, (m.clientX - dx - b.left) / b.width * n)), i = Math.floor(f), t = Math.min(GT.b - len, GT.a + Math.round((f - i) * (GT.b - GT.a) / 15) * 15);
      if (el.parentNode !== c) c.append(el); el.style.left = gtX(i, t) + '%'; $('small', el).textContent = hourT(hmOf(t)); to = { staff: c.dataset.pp, date: day(from + i), time: hmOf(t) };
    }, up = () => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (!on) return; dropped = true; setTimeout(() => { dropped = false; }, 0);
      if (!to || ['staff', 'date', 'time'].every(k => to[k] === r[k])) return draw(); const u = snap([BYKEY[AP]]); change(BYKEY[AP], r, to); draw(); toast(`${r.title}${pkt(' : ', ': ')}${dayT(to.date, { weekday: 'long', day: 'numeric' })}, ${hourT(to.time)}, ${first1(to.staff)}. ${pkt('Le client n’est pas encore prévenu.', 'The customer is not told yet.')}`, u);
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  document.addEventListener('click', e => { if (dropped) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}
