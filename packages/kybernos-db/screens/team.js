/* kybernos-db screens: what the work and office apps share (projects.js, hours.js, leave.js, payroll.js, contracts.js, recruiting.js, fleet.js, resources.js, events.js, courses.js, talks.js): how hours are written, the days that count (core/workdays.mjs, the file the host
   reads too), the head of a page that is not a table, and the gestures the host makes in one go (modules/team-acts.mjs). */
const tkt = (fr, en) => kt(fr, en);
const WORKAPP = ['project-work', 'time', 'leave', 'payroll', 'contracts', 'recruiting', 'fleet', 'resources', 'events', 'courses', 'discussions', 'calls'].includes(APP.id);
/* the count of the days, loaded once: until it is there a page shows no number rather than a wrong one */
let WDAYS = null;
const has1 = k => !!BYKEY[k];
/* 7.5 is « 7 h 30 », read back from « 7,5 », « 7h30 » or « 7:30 » */
const hrs = n => { const m = Math.round((+n || 0) * 60), a = Math.floor(Math.abs(m) / 60), b = Math.abs(m) % 60; return `${m < 0 ? '−' : ''}${numF(a)}\u00a0h${b ? '\u00a0' + String(b).padStart(2, '0') : ''}`; };
const readH = v => { const t = String(v).trim().toLowerCase().replace(',', '.'), m = t.match(/^(\d{1,2})\s*[h:]\s*(\d{1,2})?$/); return m ? +m[1] + (+m[2] || 0) / 60 : /^\d+(\.\d+)?$/.test(t) ? +t : NaN; };
const inH = n => n ? numF(n, 2) : '', daysT = n => plu2(n, tkt('jour', 'day'), tkt('jours', 'days'));
const plu2 = (n, one, many) => `${numF(n, 2)} ${(LANG === 'fr' ? Math.abs(n) < 2 : n === 1) ? one : many}`;
const dayOf = (d, n) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const closedOn = d => recs('closed_day').find(r => r.date === d), closedSet = () => new Set(recs('closed_day').map(r => r.date));
/* the hours somebody should work that day: none when they are off or the company is closed */
const planned = (p, d) => !WDAYS || closedOn(d) || (has1(OFF) && offOf(p?.name, d)) ? 0 : WDAYS.plannedOn(p?.hours)[wdOf(d)] / 60;
const pageH = (icon, t, r = '') => `<header class="hd">${burger}<h1 class="w"><i class="hi">${ic(icon, 19)}</i><span>${h(t)}</span></h1><span class="sp"></span>${r}</header>`;
const pick1 = (id, l, v, lab) => `<span class="qf sel wkp"><select data-wk="${id}" aria-label="${h(lab)}">${l.map(([a, t]) => `<option value="${h(a)}"${a === v ? ' selected' : ''}>${h(t)}</option>`).join('')}</select>${ic('chevrons-up-down', 14)}</span>`;
const stepper = (a, now) => `<span class="wks"><button class="ib soft" data-a="${a}:-1" aria-label="${tkt('Avant', 'Earlier')}">${ic('chevron-left')}</button><button class="bt soft" data-a="${a}:0">${now}</button><button class="ib soft" data-a="${a}:1" aria-label="${tkt('Après', 'Later')}">${ic('chevron-right')}</button></span>`;
const figs = l => `<section class="wfg">${l.filter(Boolean).join('')}</section>`;
/* a line that says where things are, with what to do next beside it */
const stateBar = (t, sub, acts = '', on = false) => `<section class="gz9 wst${on ? '' : ' calm'}"><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span>${acts}</section>`;
/* what a page's own controls do when they change, by name */
const WKCH = {};
document.addEventListener('change', e => { const k = e.target.dataset?.wk; if (!k) return; const [n, ...a] = k.split('|'); WKCH[n]?.(e.target.value, a, e.target); });
/* the lines of a small window: a word, a longer text, a choice, and what was typed in one of them */
const inL = (id, l, v = '', more = '') => `<label class="fd"><span>${h(l)}</span><input class="in" id="${id}" value="${h(v ?? '')}"${more ? ' ' + more : ''}></label>`, areaL = (id, l, v = '', rows = 4) => `<label class="fd"><span>${h(l)}</span><textarea class="in" id="${id}" rows="${rows}">${h(v ?? '')}</textarea></label>`;
const selL = (id, l, opts, v = '', more = '') => `<label class="fd"><span>${h(l)}</span><span class="qf sel w"><select id="${id}"${more ? ' ' + more : ''}>${opts.map(([a, t]) => `<option value="${h(a)}"${a === v ? ' selected' : ''}>${h(t)}</option>`).join('')}</select>${ic('chevrons-up-down', 14)}</span></label>`;
const typed = id => $('#' + id)?.value.trim() ?? '', needed = id => { const v = typed(id); if (!v) $('#' + id)?.focus(); return v; }, staffO = (none = '') => [...(none ? [['', none]] : []), ...staffL().map(s => [s.name, s.title])];
/* one record changed by a button, shown again where it is open, with a way back when `say` is given */
const setR = (k, id, values, say) => { const u = say ? snap([BYKEY[k]]) : null, r = recd(k, id); if (!r) return; change(BYKEY[k], r, values); if (S.draft?.name === id) S.draft = structuredClone(r); draw(); if (say) toast(say, u); };
const barP = (...a) => `<div class="wsp">${stateBar(...a)}</div>`, paras = t => String(t || '').split(/\n{2,}/).map(x => `<p>${h(x).replace(/\n/g, '<br>')}</p>`).join(''), linesOfT = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
/* a file made here, kept by the browser like any download */
const saveAs = (name, data, type) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([data], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
/* the page around this one: a document to sign, a call to open (client.js, ScreenFrame) */
const askFrame = m => parent === window ? toast(tkt('Ouvre cette app dans Kybernos pour faire cela.', 'Open this app in Kybernos to do this.')) : parent.postMessage(m, location.origin);
/* the choices a person made on these pages stay in this browser */
const keep1 = (k, v) => { try { v === undefined ? 0 : localStorage.setItem(LS + ':' + k, JSON.stringify(v)); return JSON.parse(localStorage.getItem(LS + ':' + k)); } catch { return v ?? null; } };
/* a gesture of the host: once everything typed is written, then what it changed is read again */
async function teamAct(op, more = {}) {
  await LINE; const r = await api('POST', '/team', { db: DB, op, ...more }); await watch(); draw();
  if (!r.ok) toast(tkt('Pas fait : ', 'Not done: ') + why(r)); return r;
}
if (WORKAPP || TEAM) {
  import('/kybernos-db/core/workdays.mjs').then(m => { WDAYS = m; if (!typing() && !$('#dlg').open) draw(); }).catch(() => { /* no numbers: the host still counts */ });
  Object.assign(REFUSALS, {
    person_only: tkt('c’est à une personne de décider', 'a person decides this'), locked: tkt('c’est validé, rouvre d’abord', 'it is approved, open it again first'), hours: tkt('une journée va de 0 à 24 heures', 'a day goes from 0 to 24 hours'),
    parent: tkt('cette tâche ne peut pas en faire partie', 'this task cannot be a part of it'), subtasks: tkt('une sous-tâche n’est pas finie', 'a smaller task is not finished'), project: tkt('cette tâche est dans un autre projet', 'this task is in another project'),
    closed_month: tkt('ce mois est fermé, rouvre-le d’abord', 'this month is closed, open it again first'), not_ready: tkt('il reste quelque chose à régler', 'something is left to settle'), no_month: tkt('prépare d’abord un mois de paie', 'start a month of pay first'), month: tkt('ce mois ne va pas ou existe déjà', 'this month does not work or is already there'), code: tkt('cette nature a déjà un code', 'this nature already has a code'),
    waiting: tkt('le contrat est chez les signataires, annule d’abord la demande', 'the contract is out for signature, cancel the request first'), not_business: tkt('ce contrat n’est pas dans la base Entreprise, la signature n’y va pas', 'this contract is not in the business base, signing cannot go there'), no_signers: tkt('dis qui signe', 'say who signs'), unavailable: tkt('la signature n’est pas disponible ici', 'signing is not available here'),
    no_ad: tkt('écris l’annonce avant d’ouvrir le poste', 'write the advert before you open the job'), plate: tkt('un autre véhicule a déjà cette plaque', 'another vehicle already has this plate'), no_vehicle: tkt('choisis le véhicule', 'choose the vehicle'), no_resource: tkt('choisis la ressource', 'choose the resource'),
    seats: tkt('il y a déjà plus d’inscrits que cela', 'more people are already enrolled than that'), full: tkt('c’est complet', 'it is full'), closed: tkt('les inscriptions sont fermées', 'enrolment is closed'), price: tkt('écris le prix du billet', 'write the price of the ticket'), attendees: tkt('des personnes sont inscrites', 'people are enrolled'), who: tkt('dis qui', 'say who'), no_course: tkt('choisis le cours', 'choose the course'), no_lesson: tkt('ajoute une leçon avant de publier', 'add a lesson before you publish'), answer: tkt('la bonne réponse doit être une des réponses proposées', 'the right answer must be one of the answers offered'), choices: tkt('il faut au moins deux réponses', 'at least two answers are needed'), not_live: tkt('publie d’abord ce cours', 'publish this course first'), goal: tkt('écris l’objectif de l’appel', 'write the goal of the call'), minutes: tkt('la durée va de 1 à 240 minutes', 'the length goes from 1 to 240 minutes'), already: tkt('c’est déjà fait', 'this is already done'),
    ...(APP.id === 'people' || APP.id === 'appointments' ? {} : { time_off: tkt('cette personne est absente ce jour-là', 'this person is off that day'), dates: tkt('la fin est avant le début', 'the end is before the start'), no_staff: tkt('choisis l’employé', 'choose the employee') }),
  });
}
