/* kybernos-db screens: the activity log, one table of the rights page (rights.js). It keeps nothing: it reads, together and newest first, what is already written down elsewhere:
     the journal of every app this person may see        `/journal`, which the host answers with their rights
     the changes of the rights                          `/rights-log`, an administrator's
     what was answered in « To approve »                the requests of rights.js
     what happened to the skills of Kaby                `/kybernos-skills/learned/journal`, a chained log that is only read here; an administrator's
     the calls to AI models, connected apps, the web    `/kybernos-log/events`, never what was said; an administrator's
   Each source is read page by page. A source that was read less far back than the others would leave a hole, so nothing older than the shortest reach is shown until « Show older ». */
Object.assign(ICONS, {
  'scroll-text': '<path d="M15 12h-5" /> <path d="M15 8h-5" /> <path d="M19 17V5a2 2 0 0 0-2-2H4" /> <path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3" />',
  'undo-2': '<path d="M9 14 4 9l5-5" /> <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" />',});
const ft = (fr, en) => fe(fr, en);
NM.activity = ft('Journal d’activité', 'Activity Log');
LAY.activity = { en: NM.activity, fr: NM.activity, icon: 'scroll-text', main: [['title', 'who', 'place'], ['kind', 'at', 'why']], secs: [], cols: ['kind', 'who', 'place', 'at'], std: ['kind', 'who', 'title'], status: 'kind' };
SPEC.push({ key: 'activity', label: NM.activity, title: 'title', fields: [txf('title', ft('Ce qui s’est passé', 'What Happened')), txf('who', ft('Qui', 'Who')), txf('place', ft('Où', 'Where')), txf('at', ft('Quand', 'When')), txf('why', ft('Pourquoi', 'Why')),
  chf('kind', ft('Type', 'Kind'), [['record', ft('Fiche', 'Record'), 'blue'], ['rights', ft('Droits', 'Rights'), 'purple'], ['approval', ft('Accord', 'Approval'), 'orange'], ['skill', 'Skill', 'green'], ['ai', ft('Appel IA', 'AI Call'), 'teal'], ['service', ft('Service extérieur', 'Outside Service'), 'gray']])] });

const ACT = { src: null, read: 0, busy: false, gap: false }, HEAD_MS = 10000, STEP = 40, ROUNDS = 12;
const when = t => new Date(t).toLocaleString(LANG === 'fr' ? 'fr-FR' : 'en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
const actRow = (name, kind, t, v, e) => mk(name, { _c: t, _m: t, _by: v.who, _mby: v.who, kind: st('activity', 'kind', kind), at: when(t), title: '', who: '', place: '', why: '', ...v, e });

/* ---------- the journal of an app ---------- */
const appOf = id => DBS.find(b => b.id === id);
const doerOf = e => e.sign?.agent?.name || (e.who === 'agent' ? 'Kaby' : e.sign?.person?.name || recOf('member', e.sign?.person?.id)?.title || (e.who === 'person' ? (YOU?.administrator && !e.sign?.person?.id ? ft('Le propriétaire', 'The owner') : ft('Un membre', 'A member')) : e.who === 'feed' ? ft('Une app connectée', 'A connected app') : 'Kybernos'));
function recordRow(db, e) {
  const o = appOf(db)?.objects.find(x => x.key === e.object), name = e.title || ft('sans nom', 'unnamed'), v = e.sign?.undo ? ft('Annulation', 'Undone') : { create: ft('Ajouté', 'Added'), delete: ft('Supprimé', 'Deleted'), restore: ft('Rétabli', 'Restored') }[e.kind] || ft('Modifié', 'Changed');
  const forWhom = e.sign?.agent && e.sign.person?.name ? ft(', pour ', ', for ') + e.sign.person.name : '';
  return actRow('j' + e.id, 'record', +new Date(e.at), { title: `${v}${ft(' : ', ': ')}${name}${e.more ? ft(` (et ${e.more} autre${e.more > 1 ? 's' : ''})`, ` (and ${e.more} more)`) : ''}`, who: doerOf(e) + forWhom, place: o?.label || e.object, why: e.sign?.reason || '' }, { db, ...e });
}
/* ---------- the rights ---------- */
const nameIn = (k, id) => id === ADMIN ? ft('Administrateur', 'Administrator') : recOf(k, id)?.title || id;
const WHAT = { role: ft('Rôle', 'Role'), profile: ft('Profil', 'Profile'), person: ft('Membre', 'Member'), agent: ft('Agent', 'Agent'), agents: ft('Tous les agents IA', 'Every AI agent') };
const rightsLine = c => c.what === 'rights' ? (c.op === 'on' ? ft('Droits activés', 'Rights turned on') : ft('Droits désactivés', 'Rights turned off')) : (c.what === 'agents' ? WHAT.agents : `${WHAT[c.what]} « ${c.name || c.id} »`) + { added: ft(' ajouté', ' added'), removed: ft(' retiré', ' removed'), changed: c.what === 'role' || c.what === 'profile' ? ft(' modifié', ' changed') : ft(' : profils changés', ': profiles changed') }[c.op];
const rightsRow = e => actRow('r' + e.n, 'rights', e.at, { title: rightsLine(e.changes[0]) + (e.changes.length > 1 ? ft(` (et ${e.changes.length - 1} autre${e.changes.length > 2 ? 's' : ''})`, ` (and ${e.changes.length - 1} more)`) : ''), who: e.who?.name || (e.who?.owner ? ft('Le propriétaire', 'The owner') : ft('Un membre', 'A member')), place: ft('Accès', 'Access') }, e);
/* ---------- models, connected apps, the web: one line per chat, per day and per thing called ---------- */
const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const words = s => s.replace(/^mcp__/i, '').replace(/_+/g, ' ').trim().toLowerCase().replace(/^./, c => c.toUpperCase());
function callRows(list, titles) {
  const by = new Map();
  list.forEach(e => { const ai = e.type === 'llm'; if (ai ? !['answer', 'retry'].includes(e.kind) : e.kind !== 'call') return; const what = ai ? e.model || ft('Modèle', 'Model') : e.type === 'websearch' ? ft('Recherche web', 'Web search') : words(e.action || e.tool || ''), k = [ai ? 'ai' : 'service', e.session, dayOf(e.at), what].join('|'); let g = by.get(k); if (!g) by.set(k, g = { ai, what, session: e.session, n: 0, lost: 0, input: 0, output: 0, from: e.at, to: e.at }); if (e.kind === 'retry') g.lost++; else g.n++; g.input += (e.input || 0) + (e.cache || 0); g.output += e.output || 0; g.from = Math.min(g.from, e.at); g.to = Math.max(g.to, e.at); });
  return [...by].map(([k, g]) => actRow('c' + k, g.ai ? 'ai' : 'service', g.to, { title: `${g.what}${ft(' : ', ': ')}${g.n} ${ft('appel', 'call')}${g.n === 1 ? '' : 's'}${g.lost ? ft(`, ${g.lost} échec${g.lost > 1 ? 's' : ''}`, `, ${g.lost} failed`) : ''}`, who: ft('Agent IA', 'AI agent'), place: titles[g.session] || ft('Un chat', 'A chat') }, g));
}

/* ---------- the skills ---------- */
const SKILLED = { proposed: ft('Suggéré', 'Suggested'), accepted: ft('Accepté', 'Accepted'), created: ft('Créé par Kaby', 'Created by Kaby'), improved: ft('Amélioré', 'Improved'), discarded: ft('Refusé', 'Refused'), restored: ft('Rétabli', 'Restored'), reverted: ft('Version remise', 'Version put back'), reviewed: ft('Relu', 'Read'), expired: ft('Expiré', 'Expired'), adopted: ft('Repris', 'Adopted'), removed: ft('Retiré', 'Removed'), settings: ft('Réglages changés', 'Settings changed'), paused: ft('Retour à « Demande-moi »', 'Back to “Ask me”'), shared: ft('Proposé à l’équipe', 'Proposed to the team'), installed: ft('Installé', 'Installed'), written: ft('Écrit', 'Written'), edited: ft('Modifié', 'Changed'), on: ft('Allumé', 'Switched on'), off: ft('Éteint', 'Switched off'), deleted: ft('Supprimé', 'Deleted') };
const skillRowA = e => actRow('s' + e.n, 'skill', +new Date(e.t), { title: `${SKILLED[e.act] || ft('Changé', 'Changed')}${e.skill && e.skill !== '—' ? ft(' : ', ': ') + e.skill : ''}`, who: e.by === 'kaby' ? 'Kaby' : e.by === 'you' ? ft('Le propriétaire', 'The owner') : 'Kybernos', place: 'Skills', why: e.by === 'kaby' && e.mode === 'auto' ? ft('Fait seul, selon ton réglage', 'Done alone, as you set it') : '' }, { ...e, skilled: true });
const skillBox = e => box('Skills', `<div class="tw"><table class="tb"><tbody>${[['Skill', e.skill], [ft('Version', 'Version'), e.ver ? 'v' + e.ver : ''], [ft('Confiance', 'Confidence'), Number.isFinite(e.score) ? String(e.score) : '']].filter(x => x[1] && x[1] !== '—').map(([a, b]) => `<tr><th scope="row">${a}</th><td>${h(b)}</td></tr>`).join('')}</tbody></table></div><p class="nt">${ft('Les versions et le retour en arrière sont dans le module Skills.', 'The versions, and going back to one, are in the Skills module.')}</p>`);

/* ---------- reading ---------- */
/* `page(cursor)` answers { list, next, bad }, newest first; `next` null when there is nothing older */
const source = (kinds, idOf, timeOf, page) => ({ kinds, idOf, timeOf, page, got: new Map(), next: undefined, end: false, bad: false });
const farOf = s => s.end ? 0 : s.got.size ? Math.min(...[...s.got.values()].map(s.timeOf)) : Infinity;
function sources() {
  const l = DBS.map(b => ({ ...source(['record'], e => e.id, e => +new Date(e.at), async c => { const r = await api('GET', '/journal?' + new URLSearchParams({ db: b.id, limit: 100, ...(c ? { before: c } : {}) })); return r.ok ? { list: r.entries, next: r.next } : { bad: true }; }), db: b.id }));
  if (!YOU?.administrator) return l;
  l.push({ ...source(['rights'], e => e.n, e => e.at, async c => { const r = await api('GET', '/rights-log?' + new URLSearchParams({ limit: 100, ...(c ? { before: c } : {}) })); return r.ok ? { list: r.entries, next: r.next } : { bad: true }; }), rights: true });
  /* its route only takes how many lines to give: going back asks for more of them. A Kybernos without that plugin has no such log, which is not a failure */
  l.push({ ...source(['skill'], e => e.n, e => +new Date(e.t), async c => { try { const x = await fetch('/kybernos-skills/learned/journal?' + new URLSearchParams({ limit: c || 100 }), { cache: 'no-store', credentials: 'same-origin' }); if (x.status === 404) return { list: [], next: null }; const r = await x.json(); return r.ok === true ? { list: r.entries, next: r.entries.length < Math.min(r.count, 5000) ? r.entries.length * 4 : null } : { bad: true }; } catch { return { bad: true }; } }), skills: true });
  const calls = { ...source(['ai', 'service'], e => e.seq, e => e.at, async c => { try { const r = await (await fetch('/kybernos-log/events?' + new URLSearchParams({ types: 'llm,connector,websearch', limit: 500, ...(c ? { before: c } : {}) }), { cache: 'no-store', credentials: 'same-origin' })).json(); if (r.ok !== true) return { bad: true }; Object.assign(calls.titles, r.titles); const e = r.events; return { list: [...e].reverse(), next: r.hasMore && e.length ? Math.min(...e.map(x => x.seq)) : null }; } catch { return { bad: true }; } }), calls: true, titles: {} };
  return [...l, calls];
}
async function older(s) { const r = await s.page(s.next); s.bad = r.bad === true; if (s.bad) { s.end = true; return; } r.list.forEach(e => s.got.set(s.idOf(e), e)); s.next = r.next; s.end = r.next === null || r.next === undefined; }
/* what came since: when the newest page does not meet what is held, the source starts again rather than keep a hole */
async function newer(s) { const r = await s.page(); s.bad = r.bad === true; if (s.bad) return; if (!s.got.size || !r.list.some(e => s.got.has(s.idOf(e)))) { s.got = new Map(); s.next = r.next; s.end = r.next === null || r.next === undefined; } r.list.forEach(e => s.got.set(s.idOf(e), e)); }
/* the kinds asked for: a filter on the kind reads only its sources, so a busy one does not hide a quiet one */
const wanted = () => { const f = vst(NM.activity).flt.find(x => x[0] === 'kind' && x[1] === '=' && x[2]); return f && fld(dk('activity'), 'kind').keys[f[2]]; };
const usedSources = () => { const k = wanted(); return (ACT.src || []).filter(s => !k || s.kinds.includes(k)); };
function layActivity() {
  if (!ACT.src) return; const used = usedSources(), far = Math.max(0, ...used.map(farOf)), l = [];
  (ACT.src || []).forEach(s => { const list = [...s.got.values()]; l.push(...(s.db ? list.map(e => recordRow(s.db, e)) : s.rights ? list.filter(e => e.changes?.length).map(rightsRow) : s.skills ? list.map(skillRowA) : callRows(list.filter(e => e.at >= far), s.titles))); });
  dk('request').rows.filter(r => !['waiting', 'leaving'].includes(fld(dk('request'), 'status').keys[r.status])).forEach(r => { const t = r.q.at || r._c; l.push(actRow('a' + r.name, 'approval', t, { title: `${r.status}${ft(' : ', ': ')}${r.title}`, who: r.by || r.who, place: r.module || '', why: sayA(r.q.reason) }, { q: r.q })); });
  const d = dk('activity'); d.rows = l.filter(r => r._c >= far); d._ix = null; ACT.gap = used.some(s => !s.end); ACT.lost = used.some(s => s.bad);
}
const nRows = () => { layActivity(); return rows(NM.activity).length; };
async function readActivity(force) {
  if (ACT.busy || (!force && ACT.src && Date.now() - ACT.read < HEAD_MS)) return false; ACT.busy = true;
  try { const first = !ACT.src, src = ACT.src || sources(); await Promise.all(src.map(first ? older : newer)); ACT.src = src; ACT.read = Date.now(); if (first) await reach(STEP); layActivity(); return true; } finally { ACT.busy = false; }
}
/* goes back until `n` more lines answer the filters, always reading the source that holds the others back */
async function reach(n) { const want = nRows() + n; for (let i = 0; i < ROUNDS; i++) { const s = usedSources().filter(x => !x.end).sort((a, b) => farOf(b) - farOf(a))[0]; if (!s) return; await older(s); if (nRows() >= want) return; } }
A.older = async () => { if (ACT.busy) return; ACT.busy = true; draw(); const n = nRows(); try { await reach(STEP); } finally { ACT.busy = false; } const more = nRows() - n; if (more > 0) S.pg = Math.floor(n / (S.per || 20)); draw(); if (!more) toast(ACT.gap ? ft('Rien trouvé dans cette partie. Tu peux chercher encore plus loin.', 'Nothing found in this part. You can look further back.') : ft('C’est tout, il n’y a rien de plus ancien.', 'That is all, there is nothing older.')); };

/* ---------- what is drawn ---------- */
/* under the list: how far back it goes */
function activityFoot() {
  const d = dk('activity'), last = d.rows.reduce((a, r) => Math.min(a, r._c), Infinity), since = last === Infinity ? '' : ft(`Lu jusqu’au ${when(last)}.`, `Read back to ${when(last)}.`);
  return `<div class="ban old"><span>${ACT.lost ? ft('Une partie du journal ne peut pas être lue pour l’instant. ', 'A part of the log cannot be read for now. ') : ''}${ACT.gap ? since : d.rows.length ? ft('Tout le journal est affiché.', 'The whole log is shown.') : ''}</span>${ACT.gap ? `<button class="bt soft" data-a="older"${ACT.busy ? ' disabled' : ''}>${ACT.busy ? T('Loading…') : ft('Voir plus ancien', 'Show older')}</button>` : ''}</div>`;
}
const STUCK = { changed: ft('La fiche a changé depuis : annuler effacerait ce qui a suivi.', 'The record has changed since: undoing this would lose what came after.'), gone: ft('La fiche n’existe plus.', 'The record no longer exists.'), log: ft('Une ligne de cette table ne s’efface pas : une autre la corrige.', 'A line of this table is never taken back: another one puts it right.'), aged: ft('Après 12 mois, les valeurs ne sont plus affichées.', 'After 12 months the values are no longer shown.'), published: ft('Cette app est publiée : le changement se fait dans l’app web.', 'This app is published: changes are made in the web app.'), hidden: ft('Ce changement touche un champ que tu ne vois pas.', 'This change holds a field you do not see.') };
const table3 = (a, l) => l.length ? `<div class="tw"><table class="tb"><thead><tr>${a.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${l.map(([t, x, y]) => `<tr><th scope="row">${h(t)}</th><td>${h(x) || '<i>–</i>'}</td><td>${h(y) || '<i>–</i>'}</td></tr>`).join('')}</tbody></table></div>` : '';
const BA = [ft('Champ', 'Field'), ft('Avant', 'Before'), ft('Après', 'After')], box = (t, b, x = '') => `<section class="fs rx"><div class="rh"><h3>${t}</h3><span class="sp"></span>${x}</div>${b}</section>`;
function recordBox(e) {
  const o = appOf(e.db)?.objects.find(x => x.key === e.object), l = e.changes.map(c => { const f = o?.fields.find(x => x.key === c.field), g = f && fieldOf(f), show = v => auV(g, v, e.names); return e.aged ? [f?.label || c.field, '…', '…'] : c.secret ? [f?.label || c.field, c.had ? '•••' : '', c.has ? '•••' : ''] : [f?.label || c.field, show(c.from), show(c.to)]; });
  const can = e.stuck === null && !e.undone, via = { page: ft('Fait à la main', 'Made by hand'), chat: ft('Fait dans un chat', 'Made in a chat'), automation: ft('Fait par une automatisation', 'Made by an automation'), assistant: ft('Fait par un assistant extérieur', 'Made through an outside assistant') }[e.sign?.via];
  const note = [via, e.sign?.approved ? e.sign.approver?.name ? ft('avec l’accord de ', 'approved by ') + e.sign.approver.name : ft('avec un accord', 'with an approval') : '', appOf(e.db) ? ft(`dans « ${appOf(e.db).name} »`, `in “${appOf(e.db).name}”`) : ''].filter(Boolean).join(', ');
  return box(ft('Ce qui a changé', 'What changed'), `${note ? `<p class="nt">${h(note)}.</p>` : ''}${table3(BA, l)}${e.undone ? `<p class="nt">${ft('Ce changement a déjà été annulé.', 'This change was already undone.')}</p>` : e.stuck ? `<p class="nt">${STUCK[e.stuck] || ''}</p>` : ''}`, can ? `<button class="bt soft" data-a="takeback">${ic('undo-2')}<span>${ft('Annuler ce changement', 'Undo this change')}</span></button>` : '');
}
const fieldName = f => ({ label: ft('Nom', 'Name'), description: 'Description', roles: ft('Rôles', 'Roles'), profiles: ft('Profils', 'Profiles') })[f];
function changedBox(e) {
  const show = (f, v) => f === 'roles' ? v.map(x => nameIn('role', x)).join(', ') : f === 'profiles' ? v.map(x => nameIn('profile', x)).join(', ') : v, lev = v => RN[RV[v]?.join('')] || v;
  const tableName = c => c.object === '*' ? ft('Toute table non réglée', 'Any table not set') : appOf(c.db)?.objects.find(o => o.key === c.object)?.label || c.object;
  return e.changes.map(c => box(h(rightsLine(c)), table3(BA, (c.fields || []).map(f => f.field === 'grant' ? [`${tableName(f)}, ${OPN[f.right].toLowerCase()}`, lev(f.was), lev(f.now)] : [fieldName(f.field), show(f.field, f.was), show(f.field, f.now)])))).join('');
}
function callBox(g) {
  const n = x => x.toLocaleString(LANG === 'fr' ? 'fr-FR' : 'en-GB'), l = [[ft('Appels', 'Calls'), n(g.n)], ...(g.lost ? [[ft('Échecs', 'Failed'), n(g.lost)]] : []), ...(g.ai ? [[ft('Jetons lus', 'Tokens read'), n(g.input)], [ft('Jetons écrits', 'Tokens written'), n(g.output)]] : []), [ft('Premier', 'First'), when(g.from)], [ft('Dernier', 'Last'), when(g.to)]];
  return box(ft('Ce qui est parti', 'What was sent out'), `<div class="tw"><table class="tb"><tbody>${l.map(([a, b]) => `<tr><th scope="row">${a}</th><td>${h(b)}</td></tr>`).join('')}</tbody></table></div><p class="nt">${ft('Le contenu des échanges n’est jamais gardé ici.', 'What was said is never kept here.')}</p>`);
}
function activityBox(r) { const e = r.e; if (!e) return ''; return e.q ? requestBox({ ...r, q: e.q }) : e.db ? recordBox(e) : e.skilled ? skillBox(e) : e.changes ? changedBox(e) : callBox(e); }
A.takeback = async () => { const e = S.draft.e, r = await api('POST', '/undo', { db: e.db, id: e.id }); if (!r.ok) return toast(STUCK[r.error] || ft('Pas annulé : ', 'Not undone: ') + why(r)); ACT.busy = false; await readActivity(true); draw(); toast(ft('C’est annulé. Le journal garde les deux lignes.', 'Undone. The log keeps both lines.')); };
