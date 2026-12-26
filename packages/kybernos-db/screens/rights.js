/* kybernos-db screens: the rights (access/), on the same engine as the ALM: members, role profiles, roles, and what waits for an approval. rights.html loads it before comment.js, which
   starts the page through KB_START. Nothing here is a table of an app: the first three are one policy, read from `/rights` and written whole by `/rights-save`; the requests are those of the
   « To approve » thread (kybernos-cloud/approvals-thread.mjs), answered through its own routes. activity.js adds the log of what was done. The members come from the workspace, read only. */
const fe = (fr, en) => LANG === 'fr' ? fr : en;
Object.assign(ICONS, {
  'shield-check': '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /> <path d="m9 12 2 2 4-4" />',
  'key-round': '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" /> <circle cx="16.5" cy="7.5" r=".5" fill="currentColor" />',
  'id-card': '<path d="M13 19a4 4 0 0 0-8 0" /> <path d="M16 10h2" /> <path d="M16 14h2" /> <circle cx="9" cy="12" r="3" /> <rect x="2" y="5" width="20" height="14" rx="2" />',
  'hourglass': '<path d="M5 22h14" /> <path d="M5 2h14" /> <path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22" /> <path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2" />',
  'users': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /> <path d="M16 3.128a4 4 0 0 1 0 7.744" /> <path d="M22 21v-2a4 4 0 0 0-3-3.87" /> <circle cx="9" cy="7" r="4" />',
  'minus': '<path d="M5 12h14" />',
  'lock': '<rect width="18" height="11" x="3" y="11" rx="2" ry="2" /> <path d="M7 11V7a5 5 0 0 1 10 0v4" />',
  'bot': '<path d="M12 8V4H8" /> <rect width="16" height="12" x="4" y="8" rx="2" /> <path d="M2 14h2" /> <path d="M20 14h2" /> <path d="M15 13v2" /> <path d="M9 13v2" />',
  'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /> <circle cx="9" cy="7" r="4" /> <line x1="19" x2="19" y1="8" y2="14" /> <line x1="22" x2="16" y1="11" y2="11" />',
  'external-link': '<path d="M15 3h6v6" /> <path d="M10 14 21 3" /> <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />',});
const OPSR = ['see', 'create', 'edit', 'delete', 'approve'], OPN = { see: fe('Voir', 'See'), create: fe('Créer', 'Create'), edit: fe('Modifier', 'Edit'), delete: fe('Supprimer', 'Delete'), approve: fe('Approuver', 'Approve') };
/* the levels of core/roles.mjs in words, by [own records, the others'] */
const RN = { '00': fe('Non', 'No'), 10: fe('Les siens, avec accord', 'Own, ask first'), 11: fe('Avec accord', 'Ask first'), 20: fe('Les siens', 'Own'), 21: fe('Les siens, accord pour les autres', 'Own, ask for others'), 22: fe('Oui', 'Yes') };
const RC = { '00': 'r0', 10: 'r1', 11: 'r1', 20: 'r2', 21: 'r2', 22: 'r3' }, RI = { '00': 'minus', 10: 'hourglass', 11: 'hourglass', 20: 'user', 21: 'hourglass', 22: 'check' };
const RV = { no: [0, 0], own: [2, 0], ask: [1, 1], mix: [2, 1], yes: [2, 2] };
const OPH = { no: fe('Impossible', 'Not possible'), own: fe('Seulement les fiches créées par la personne ou qui la nomment', 'Only records they created or that name them'), ask: fe('Le changement attend dans À valider', 'The change waits in To Approve'), mix: fe('Libre sur les siennes, accord pour les autres', 'Free on their own records, approval for the others'), yes: fe('Sans limite', 'No limit') };
const NM = { member: fe('Membre', 'Member'), profile: fe('Profil de rôle', 'Role Profile'), role: fe('Rôle', 'Role'), request: fe('À valider', 'To Approve') };
const ADMIN = 'administrator', AGENTS = 'agents:default';
let CORE = null, DBS = [], POL = null, REV = '', ON = false, BROKEN = false, YOU = null, WS = '', SERVER = null, BUSY = false;
const T2 = Date.now();

/* ---------- the four tables ---------- */
Object.assign(LAY, {
  member: { en: NM.member, fr: NM.member, icon: 'users', main: [['title', 'email'], ['status', 'kind']], secs: [[fe('Profils', 'Profiles'), 1, [['profiles']]]], cols: ['status', 'kind', 'profiles', 'email'], std: ['title', 'kind'] },
  profile: { en: NM.profile, fr: NM.profile, icon: 'id-card', main: [['title'], ['description']], secs: [[fe('Rôles', 'Roles'), 1, [['roles']]]], cols: ['roles', 'description'], std: ['title'] },
  role: { en: NM.role, fr: NM.role, icon: 'key-round', main: [['title'], ['description']], secs: [], cols: ['description'], std: ['title'] },
  request: { en: NM.request, fr: NM.request, icon: 'hourglass', main: [['title', 'who', 'module'], ['status', 'by', 'at']], secs: [], cols: ['who', 'module', 'status', 'at'], std: ['title', 'status'] },
});
const txf = (key, label, more) => ({ key, label, type: 'text', ...more }), chf = (key, label, l) => ({ key, label, type: 'choice', options: l.map(([k, t, color]) => ({ key: k, label: t, color })) });
const SPEC = [
  { key: 'member', label: fe('Membres', 'Members'), title: 'title', fields: [txf('title', fe('Nom', 'Name'), { required: true }), txf('email', 'E-mail'), chf('status', fe('Statut', 'Status'), [['active', fe('Actif', 'Active'), 'green'], ['gone', fe('Hors de l’espace', 'Not in the workspace'), 'gray']]), chf('kind', fe('Type', 'Kind'), [['person', fe('Personne', 'Person')], ['agent', fe('Agent IA', 'AI Agent')]]), { key: 'profiles', label: fe('Profils de rôle', 'Role Profiles'), type: 'relation', to: 'profile', many: true }] },
  { key: 'profile', label: fe('Profils de rôle', 'Role Profiles'), title: 'title', fields: [txf('title', NM.profile, { required: true }), txf('description', 'Description'), { key: 'roles', label: fe('Rôles', 'Roles'), type: 'relation', to: 'role', many: true }] },
  { key: 'role', label: fe('Rôles', 'Roles'), title: 'title', fields: [txf('title', NM.role, { required: true }), txf('description', 'Description')] },
  { key: 'request', label: fe('À valider', 'To Approve'), title: 'title', fields: [txf('title', fe('Demande', 'Request')), txf('who', fe('Demandé par', 'Asked By')), chf('status', fe('Statut', 'Status'), [['waiting', fe('En attente', 'Waiting'), 'amber'], ['leaving', fe('Part dans un instant', 'Leaving'), 'blue'], ['approved', fe('Approuvé', 'Approved'), 'green'], ['denied', fe('Refusé', 'Refused'), 'red'], ['expired', fe('Expiré', 'Expired'), 'gray'], ['failed', fe('Pas abouti', 'Not done'), 'red']]), txf('by', fe('Répondu par', 'Answered By')), txf('module', fe('Module', 'Module')), txf('at', fe('Quand', 'When'))] },
];
const dk = k => BYKEY[k], st = (k, n, key) => { const f = fld(dk(k), n); return f.o.find(l => f.keys[l] === key); };
const recOf = (k, n) => dk(k).rows.find(r => r.name === n);
const mk = (name, v) => ({ name, _c: T2, _m: T2, _by: '', _mby: '', _like: PINS.has(name) ? 1 : 0, ...v });
const LOCKED = r => r?.name === ADMIN;

/* ---------- the policy as rows, and back ---------- */
const keyG = g => g.db + '/' + g.object;
function takePolicy(p) {
  POL = p; const both = fe('Administrateur', 'Administrator');
  dk('role').rows = [mk(ADMIN, { title: both, description: fe('Tout, les droits compris', 'Everything, the rights included'), g: {} }), ...p.roles.map(r => mk(r.id, { title: r.label, description: r.description || '', g: Object.fromEntries(r.grants.map(({ db, object, ...a }) => [db + '/' + object, a])) }))];
  dk('profile').rows = [mk(ADMIN, { title: both, description: fe('Tout, les droits compris', 'Everything, the rights included'), roles: [ADMIN] }), ...p.profiles.map(r => mk(r.id, { title: r.label, description: r.description || '', roles: [...r.roles] }))];
  const listed = new Map(p.people.map(x => [x.id, x])), person = st('member', 'kind', 'person'), agent = st('member', 'kind', 'agent'), on = st('member', 'status', 'active'), l = [];
  (SERVER || []).forEach(m => { const x = listed.get(m.user_id), own = m.user_id === YOU.id; listed.delete(m.user_id); l.push(mk(m.user_id, { title: x?.name || m.name || m.email || m.user_id.slice(0, 8), email: m.email || '', status: on, kind: person, own, ask: !x, profiles: own ? [ADMIN] : x ? [...x.profiles] : m.role === 'member' ? [] : [ADMIN] })); });
  if (!l.some(r => r.own)) l.unshift(mk(YOU.id || 'you', { title: YOU.name || fe('Toi', 'You'), email: '', status: on, kind: person, own: true, profiles: [ADMIN] })), listed.delete(YOU.id);
  listed.forEach(x => l.push(mk(x.id, { title: x.name || x.id.slice(0, 8), email: '', status: SERVER ? st('member', 'status', 'gone') : on, kind: person, profiles: [...x.profiles] })));
  l.push(mk(AGENTS, { title: fe('Tous les agents IA', 'Every AI agent'), email: '', status: on, kind: agent, profiles: [...p.agents.default] }), ...p.agents.named.map(a => mk('agent:' + a.id, { title: a.id, email: '', status: on, kind: agent, profiles: [...a.profiles] })));
  dk('member').rows = l; Object.values(DT).forEach(d => { d._ix = null; });
}
const isAgent = r => r.name === AGENTS || r.name.startsWith('agent:');
/* Everybody who is there is written down, those without a profile too: an agent can only be limited by people it knows of (access/index.mjs). */
function policyNow(on = ON) {
  const l = dk('member').rows, own = r => ({ ...(r.description ? { description: r.description } : {}) });
  return { on, roles: dk('role').rows.filter(r => !LOCKED(r)).map(r => ({ id: r.name, label: r.title, ...own(r), grants: Object.entries(r.g || {}).map(([k, a]) => { const i = k.indexOf('/'); return { db: k.slice(0, i), object: k.slice(i + 1), ...a }; }) })),
    profiles: dk('profile').rows.filter(r => !LOCKED(r)).map(r => ({ id: r.name, label: r.title, ...own(r), roles: [...(r.roles || [])] })),
    people: l.filter(r => !isAgent(r) && !r.own).map(r => ({ id: r.name, name: r.title.slice(0, 80), profiles: [...(r.profiles || [])] })),
    agents: { default: [...(recOf('member', AGENTS).profiles || [])], named: l.filter(r => r.name.startsWith('agent:')).map(r => ({ id: r.name.slice(6), profiles: [...(r.profiles || [])] })) } };
}
const why2 = r => r.error === 'changed' ? fe('les droits ont été changés ailleurs entre-temps, les voici à jour', 'the rights were changed elsewhere meanwhile, here they are as they stand') : r.error === 'forbidden' ? fe('seul un administrateur peut faire ça', 'only an administrator may do this') : why(r);
async function push(on = ON) {
  if (BUSY) return false; BUSY = true;
  try {
    const r = await api('POST', '/rights-save', { policy: policyNow(on), revision: REV });
    if (!r.ok) { const m = why2(r); await readRights(); draw(); toast(fe('Pas enregistré : ', 'Not saved: ') + m); return false; }
    REV = r.revision; ON = r.on; BROKEN = false; takePolicy(r.policy); return true;
  } finally { BUSY = false; }
}
async function readRights() {
  const r = await api('GET', '/rights'); if (!r.ok) return r; ON = r.on; BROKEN = r.broken; YOU = r.me; if (r.policy) { REV = r.revision; takePolicy(r.policy); } return r;
}

/* ---------- what waits for an approval ---------- */
const say = v => v ? (typeof v === 'string' ? v : v[LANG] ?? v.en ?? '') : '';
async function cloud(method, path, body) { try { const r = await fetch('/kybernos-cloud' + path, { method, cache: 'no-store', credentials: 'same-origin', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }); return await r.json(); } catch { return { ok: false, error: 'network' }; } }
let QSEEN = '';
async function readRequests() {
  const r = await cloud('GET', '/approvals'); if (r.ok !== true) return false;
  const row = (x, key, s) => mk(key, { title: say(x.title) || fe('Demande', 'Request'), who: [x.agent, x.person].map(say).filter(Boolean).join(fe(', pour ', ', for ')), status: st('request', 'status', s), by: say(x.by?.name) || recOf('member', x.by?.id)?.title || (x.by?.id && x.by.id === YOU?.id ? YOU.name : '') || (x.by?.owner ? fe('Le propriétaire', 'The owner') : x.by ? fe('Un membre', 'A member') : ''), module: say(x.module), at: x.at ? agoL(x.at) : '', _c: x.at || T2, _m: x.at || T2, q: x });
  const l = [...r.items.map(x => row({ ...x, by: null }, x.key, x.leavesAt ? 'leaving' : 'waiting')), ...r.done.map((x, i) => row(x, x.key + '@' + x.at + '.' + i, { approved: 'approved', denied: 'denied', expired: 'expired' }[x.outcome] || 'failed'))];
  const s = JSON.stringify(l.map(x => [x.name, x.status])); dk('request').rows = l; dk('request')._ix = null; const news = s !== QSEEN; QSEEN = s; return news;
}
const AERR = { late: fe('Cette demande n’attend plus.', 'This request is not waiting any more.'), changed: fe('La demande a changé : relis-la.', 'The request changed: read it again.'), forbidden: fe('Tes droits ne te permettent pas d’y répondre.', 'Your rights do not let you answer it.') };
async function answer(key, decision) {
  const r = recOf('request', key), x = await cloud('POST', '/approvals/answer', { key: r.q.key, decision, ...(decision === 'denied' ? {} : { nonce: r.q.nonce }) });
  await readRequests(); if (S.name && !recOf('request', S.name)) S.name = null; draw();
  if (!x.ok) return toast(AERR[x.error] || fe('Pas fait : ', 'Not done: ') + x.error);
  if (decision === 'denied') return toast(fe('Refusé, rien ne change', 'Refused, nothing changes'));
  toast(fe('Approuvé, le changement part dans quelques secondes', 'Approved, the change is made in a few seconds'), async () => { const s = await cloud('POST', '/approvals/stop', { key: r.q.key }); await readRequests(); draw(); toast(s.ok ? fe('Arrêté, rien n’a changé', 'Stopped, nothing changed') : fe('Trop tard, c’est fait', 'Too late, it is done')); });
  setTimeout(async () => { if (await readRequests()) { if (S.name && !recOf('request', S.name)) S.name = null; draw(); } }, Math.max(500, x.leavesAt - x.now + 900));
}
A.yes = k => answer(k, 'allowed'); A.refuse = k => answer(k, 'denied');

/* ---------- the matrix ---------- */
/* the tables as people know them: by app, then by module */
function groups() {
  const out = []; DBS.forEach(b => { const left = new Map(b.objects.map(o => [o.key, o.label])), own = [];
    (b.modules || []).filter(m => m.state === 'active').forEach(m => { const l = (m.objects || []).filter(k => left.has(k)).map(k => { const x = [b.id + '/' + k, left.get(k)]; left.delete(k); return x; }); if (l.length) own.push({ k: b.id + ':' + m.id, l: say(m.name) || m.id, t: l }); });
    const many = DBS.length > 1; own.forEach(g => { if (many) g.l += ' · ' + b.name; }); out.push(...own, { k: b.id, l: own.length ? fe('Le reste de ', 'The rest of ') + b.name : b.name, t: [...[...left].map(([k, l]) => [b.id + '/' + k, l]), [b.id + '/*', fe('Toute table non réglée', 'Any table not set')]] }); });
  return out;
}
const chip = (v, x = '') => { const k = v.join(''); return `<span class="rt ${RC[k]}"${x}>${ic(RI[k], 13)}<span>${RN[k]}</span></span>`; };
const EMPTY_G = { see: 'no', create: 'no', edit: 'no', delete: 'no', approve: 'no' };
/* a table the role does not name follows « any table » of its app */
const gOf = (r, k) => r.g?.[k] || r.g?.[k.slice(0, k.indexOf('/')) + '/*'] || EMPTY_G;
const ROW = {};
function matrix(kind, r, right, cap) {
  const body = groups().map(g => {
    const val = (k, op) => kind === 'role' ? RV[gOf(r, k)[op]] : right(k)[op], open = ROW[kind + g.k] ?? (kind === 'role' || g.t.some(([k]) => OPSR.some(op => val(k, op).some(Boolean))));
    const cellB = (k, op, v, w) => `<button class="rt ${v ? RC[RV[v].join('')] : 'rm'}" data-a="cell:${h(k)}|${op}|${w ? 1 : ''}" aria-haspopup="menu" aria-label="${h(w ? g.l : g.t.find(x => x[0] === k)[1])}, ${OPN[op]}: ${v ? RN[RV[v].join('')] : fe('Mélangé', 'Mixed')}">${v ? ic(RI[RV[v].join('')], 13) : ''}<span>${v ? RN[RV[v].join('')] : fe('Mélangé', 'Mixed')}</span></button>`;
    const head = `<tr class="mo"><th scope="rowgroup"><button data-a="mrow:${h(kind + g.k)}|${open ? 1 : ''}" aria-expanded="${open}">${ic(open ? 'chevron-down' : 'chevron-right', 14)}<span>${h(g.l)}</span></button></th>${OPSR.map(op => { if (kind !== 'role') return '<td></td>'; const l = new Set(g.t.map(([k]) => gOf(r, k)[op])); return `<td>${cellB(g.k, op, l.size === 1 ? [...l][0] : '', 1)}</td>`; }).join('')}</tr>`;
    return head + (open ? g.t.map(([k, l]) => `<tr><th scope="row">${h(l)}</th>${OPSR.map(op => { if (kind === 'role') return `<td>${cellB(k, op, gOf(r, k)[op])}</td>`; const v = val(k, op), c = cap && op !== 'approve' && cap(k)[op].join() !== v.join(); return `<td>${chip(v, c ? ` data-cut="1" title="${h(fe('Limité par la personne pour qui il travaille', 'Limited by the person it works for'))}"` : '')}</td>`; }).join('')}</tr>`).join('') : '');
  }).join('');
  return `<div class="tw"><table class="tb mx"><thead><tr><th scope="col">${fe('Table', 'Table')}</th>${OPSR.map(o => `<th scope="col">${OPN[o]}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
}
A.mrow = a => { const i = a.lastIndexOf('|'); ROW[a.slice(0, i)] = a.slice(i + 1) !== '1'; draw(); };
A.cell = (a, el) => { const [k, op, w] = a.split('|'), cur = w ? '' : gOf(S.draft, k)[op]; pop(el, CORE.ROLE_VALUES[op].map(o => `<button class="mi two${cur === o ? ' on' : ''}" data-a="setc:${h(a)}|${o}">${ic(RI[RV[o].join('')])}<span>${RN[RV[o].join('')]}<small>${OPH[o]}</small></span></button>`).join(''), { w: Math.min(330, innerWidth - 16) }); };
A.setc = a => {
  const [k, op, w, v] = a.split('|'), r = S.draft; r.g ||= {};
  const l = w ? groups().find(g => g.k === k).t.map(x => x[0]) : [k], was = new Map(l.map(x => [x, { ...gOf(r, x) }]));
  l.forEach(x => { const g = r.g[x] = { ...was.get(x), [op]: v };
    /* what is not seen cannot be touched, and what is touched is seen */
    if (op === 'see' && v === 'no') OPSR.forEach(o => { g[o] = 'no'; }); else if (op !== 'see' && v !== 'no' && g.see === 'no') g.see = v === 'own' ? 'own' : 'yes'; });
  closePop(); S.dirty = true; draw(); $(`[data-a="cell:${CSS.escape(k)}|${op}|${w}"]`)?.focus({ preventScroll: true });
};
const legend = `<p class="lg2">${['yes', 'own', 'mix', 'ask', 'no'].map(k => chip(RV[k])).join('')}<span>${fe('Les siens : créés par la personne ou qui la nomment. Avec accord : attend dans À valider.', 'Own: created by them, or naming them. Ask first: waits in To Approve.')}</span></p>`;
const at = f => k => { const i = k.indexOf('/'); return f(k.slice(0, i), k.slice(i + 1)); };
let FOR = '';
function rightsBox() {
  const r = S.draft, k = D().key; if (k === 'request') return requestBox(r); if (k === 'activity') return activityBox(r);
  const wrap = (t, b, x = '') => `<section class="fs rx"><div class="rh"><h3>${t}</h3><span class="sp"></span>${x}</div>${b}</section>`, may = l => fe(`Ce que ${l} peut faire`, `What ${l} may do`);
  const links = (dt, l, none) => `<p class="nt">${l.length ? fe('Utilisé par : ', 'Used by: ') + l.map(x => `<button class="lk" data-a="openRec:${h(DT[dt].name)}/${h(x.name)}">${h(x.title)}</button>`).join(', ') : none}</p>`;
  if (!DBS.length) return wrap(fe('Droits', 'Rights'), `<p class="nt">${fe('Il n’y a pas encore de table à régler.', 'There is no table to set yet.')}</p>`);
  if (k === 'role') { if (LOCKED(r)) return wrap(may(fe('ce rôle', 'this role')), `<p class="nt">${fe('Tout, sur toutes les tables. Ce rôle ne change pas, pour que personne ne puisse bloquer l’entreprise dehors.', 'Everything, on every table. This role cannot be changed, so nobody can lock the company out.')}</p>`);
    return wrap(may(fe('ce rôle', 'this role')), legend + matrix('role', r) + (r.name === '*' ? '' : links(NM.profile, dk('profile').rows.filter(p => p.roles.includes(r.name)), fe('Aucun profil n’utilise encore ce rôle.', 'No profile uses this role yet.')))); }
  const pol = policyNow();
  if (k === 'profile') { const l = r.roles || []; if (l.includes(ADMIN)) return wrap(may(fe('ce profil', 'this profile')), `<p class="nt">${fe('Tout, sur toutes les tables, les droits compris.', 'Everything, on every table, the rights included.')}</p>`);
    const p = { ...pol, profiles: [{ id: 'x', label: 'x', roles: l }] };
    return wrap(may(fe('ce profil', 'this profile')), `<p class="nt">${fe('Ses rôles additionnés. Pour changer un droit, ouvre le rôle.', 'Its roles added together. To change a right, open the role.')}</p>` + matrix('profile', r, at((b, o) => CORE.rightsOf(p, ['x'], b, o))) + (r.name === '*' ? '' : links(NM.member, dk('member').rows.filter(m => m.profiles.includes(r.name)), fe('Personne n’a encore ce profil.', 'Nobody has this profile yet.')))); }
  if (r.name === '*') return '';
  const mine = at((b, o) => CORE.rightsOf(pol, r.profiles, b, o));
  if (!isAgent(r)) { const adm = r.own || CORE.isAdministrator(pol, r.profiles); return wrap(may(h(r.title)), adm ? `<p class="nt">${r.own ? fe('Tout : c’est le propriétaire de ce Kybernos.', 'Everything: this is the owner of this Kybernos.') : fe('Administrateur : tout, les droits compris.', 'Administrator: everything, the rights included.')}</p>` : `<p class="nt">${r.profiles.length ? fe('Tous ses profils additionnés : le droit le plus large gagne.', 'All their profiles added together: the widest right wins.') : fe('Aucun profil : cette personne ne voit rien.', 'No profile: this person sees nothing.')}</p>` + matrix('user', r, mine)); }
  const people = dk('member').rows.filter(m => !isAgent(m)), lim = people.filter(m => !m.own && !CORE.isAdministrator(pol, m.profiles));
  const of = m => at((b, o) => m.own || CORE.isAdministrator(pol, m.profiles) ? CORE.EVERYTHING : CORE.rightsOf(pol, m.profiles, b, o)), one = people.find(m => m.name === FOR), all = lim.map(of);
  const top = one ? of(one) : x => all.reduce((a, f) => CORE.narrowest(a, f(x)), CORE.EVERYTHING);
  return wrap(may(r.name === AGENTS ? fe('un agent IA', 'an AI agent') : h(r.title)), `<p class="nt">${fe('Un agent ne fait jamais plus que la personne pour qui il travaille, et n’approuve jamais.', 'An agent never does more than the person it works for, and never approves a request.')}</p><label class="fr2"><span>${fe('Quand il travaille pour', 'When it works for')}</span><span class="qf sel"><select data-for="1"><option value="">${lim.length ? fe('quelqu’un que Kybernos ne connaît pas (cas actuel)', 'somebody Kybernos cannot name (the case today)') : fe('toi', 'you')}</option>${people.map(m => `<option value="${h(m.name)}"${m.name === FOR ? ' selected' : ''}>${h(m.title)}</option>`).join('')}</select>${ic('chevrons-up-down', 14)}</span></label>`
    + matrix('user', r, x => CORE.agentRights(mine(x), top(x)), mine) + (!one && lim.length ? `<p class="nt">${fe('Dans un chat, Kybernos ne sait pas encore qui écrit. Un agent n’a donc que ce que toutes ces personnes peuvent faire : ', 'In a chat, Kybernos does not know yet who is writing. An agent has only what all of these people may do: ')}${lim.map(m => h(m.title)).join(', ')}.</p>` : ''));
}
document.addEventListener('change', e => { if (e.target.dataset?.for) { FOR = e.target.value; draw(); } });
function requestBox(r) {
  const x = r.q, f = (x.facts || []).map(y => `<tr><th scope="row">${h(say(y.label))}</th><td>${h(say(y.was)) || '<i>–</i>'}</td><td>${h(say(y.now)) || '<i>–</i>'}</td></tr>`).join('');
  return `<section class="fs"><h3>${fe('Ce qui changerait', 'What would change')}</h3>${x.why ? `<p class="nt">${fe('Pourquoi un accord : ', 'Why an approval: ')}${h(say(x.why))}</p>` : ''}${x.reason ? `<p>${h(say(x.reason))}</p>` : ''}${x.text ? `<p>${h(say(x.text))}</p>` : ''}${f ? `<div class="tw"><table class="tb"><thead><tr><th></th><th>${fe('Avant', 'Before')}</th><th>${fe('Après', 'After')}</th></tr></thead><tbody>${f}</tbody></table></div>` : x.text ? '' : `<p class="nt">${fe('Le détail n’est pas gardé une fois la réponse donnée.', 'The details are not kept once it is answered.')}</p>`}</section>`;
}

/* ---------- on, off, and a first set of profiles ---------- */
const waitingN = () => dk('request').rows.filter(r => r.status === st('request', 'status', 'waiting')).length;
const ban = (t, a, l, dark) => `<div class="ban" role="status"><span>${t}</span>${a ? `<button class="bt ${dark ? 'dark' : 'soft'}" data-a="${a}">${l}</button>` : ''}</div>`;
function banner() {
  if (!YOU?.administrator) return '';
  const alone = !SERVER && S.page === 'doc' && D().key === 'member' ? ban(fe('La liste des membres de ton espace ne peut pas être lue. Connecte-toi à ton compte Kybernos, puis recharge cette page. En attendant, tu vois seulement les personnes déjà réglées ici.', 'The members of your workspace cannot be read. Sign in to your Kybernos account, then reload this page. Until then, you only see the people already set here.')) : '';
  return alone + state1();
}
function state1() {
  const b = ban;
  if (BROKEN) return b(fe('<b>Le fichier des droits est abîmé.</b> Toi seul as accès tant qu’il n’est pas enregistré à nouveau.', '<b>The file of the rights is damaged.</b> Only you have access until it is saved again.'), 'turnon', fe('Enregistrer à nouveau', 'Save it again'), 1);
  if (!dk('role').rows.some(r => !LOCKED(r))) return b(fe('<b>Aucun droit n’est réglé.</b> Commence avec quatre profils prêts : Lecture seule, Équipe, Responsable, Assistant IA.', '<b>No right is set yet.</b> Start with four ready profiles: Read Only, Team, Manager, AI Assistant.'), 'starter', fe('Créer ces profils', 'Create these profiles'), 1);
  const news = SERVER && ON ? dk('member').rows.filter(r => r.ask && !r.own).length : 0;
  if (news) return b(fe(`<b>${news} membre${news > 1 ? 's' : ''} de l’espace ${news > 1 ? 'n’ont' : 'n’a'} pas encore de droits.</b>`, `<b>${news} member${news > 1 ? 's' : ''} of the workspace ${news > 1 ? 'have' : 'has'} no rights yet.</b>`), S.page === 'doc' && D().key === 'member' ? '' : 'nav:' + NM.member, fe('Voir', 'See'));
  return ON ? b(fe('<b>Les droits sont actifs.</b>', '<b>The rights are on.</b>'), 'turnoff', fe('Désactiver', 'Turn off')) : b(fe('<b>Les droits sont réglés mais éteints.</b> Pour l’instant, tout le monde peut tout faire.', '<b>The rights are set but off.</b> For now, everybody can do everything.'), 'turnon', fe('Activer', 'Turn on'), 1);
}
A.starter = async () => {
  const all = g => Object.fromEntries(DBS.map(b => [b.id + '/*', { ...EMPTY_G, ...g }])), R = (id, l, d, g) => mk(id, { title: fe(...l), description: fe(...d), g: all(g) }), P = (id, l, d, roles) => mk(id, { title: fe(...l), description: fe(...d), roles });
  dk('role').rows.push(R('reader', ['Lecteur', 'Reader'], ['Voit tout, ne change rien', 'Sees the work, changes nothing'], { see: 'yes' }), R('contributor', ['Contributeur', 'Contributor'], ['Fait le travail, demande avant de supprimer', 'Does the work, asks before deleting'], { see: 'yes', create: 'yes', edit: 'yes', delete: 'ask' }), R('approver', ['Valideur', 'Approver'], ['Répond aux demandes', 'Answers the requests'], { see: 'yes', approve: 'yes' }), R('ai-assistant', ['Assistant IA', 'AI Assistant'], ['La limite haute de tout agent IA', 'Upper limit of every AI agent'], { see: 'yes', create: 'yes', edit: 'yes', delete: 'ask' }));
  dk('profile').rows.push(P('read-only', ['Lecture seule', 'Read Only'], ['Regarde, ne change rien', 'Looks, changes nothing'], ['reader']), P('team', ['Équipe', 'Team'], ['Le travail de tous les jours', 'The everyday work'], ['contributor']), P('manager', ['Responsable', 'Manager'], ['Travaille et répond aux demandes', 'Works and answers requests'], ['contributor', 'approver']), P('ai-assistant', ['Assistant IA', 'AI Assistant'], ['Ce que Kaby peut faire, pour tous', 'What Kaby may do, for anyone'], ['ai-assistant']));
  if (!recOf('member', AGENTS).profiles.length) recOf('member', AGENTS).profiles = ['ai-assistant'];
  if (await push()) { draw(); toast(fe('Quatre profils créés. Les droits restent éteints.', 'Four profiles created. The rights stay off.')); }
};
A.turnon = () => {
  const p = policyNow(), lim = dk('member').rows.filter(m => !isAgent(m) && !m.own && !CORE.isAdministrator(p, m.profiles)), none = lim.filter(m => !m.profiles.length);
  if (!recOf('member', AGENTS).profiles.length) { toast(fe('Donne d’abord un profil à « Tous les agents IA ».', 'First give a profile to “Every AI agent”.')); return go({ dt: NM.member, name: AGENTS }); }
  dlg(fe('Activer les droits', 'Turn the rights on'), `<div class="dg"><p>${fe('Chacun ne verra et ne changera que ce que ses profils permettent, dès maintenant.', 'From now on, everybody sees and changes only what their profiles allow.')}</p><ul>${lim.length ? `<li>${fe('Les agents IA auront seulement les droits communs à : ', 'AI agents will have only the rights shared by: ')}${lim.map(m => h(m.title)).join(', ')}. ${fe('Ils ne créeront plus de tables ni de modules.', 'They will not build tables or modules any more.')}</li><li>${fe('Le CRM sera réservé aux administrateurs.', 'The CRM will be for administrators only.')}</li><li>${fe('Les droits protègent les apps et leurs écrans. Quelqu’un qui ouvre ce même Kybernos peut encore lire les fichiers par le terminal : pour des données sensibles, donne à chacun son propre Kybernos.', 'The rights protect the apps and their screens. Somebody who opens this same Kybernos can still read the files with the terminal: for sensitive data, give each person their own Kybernos.')}</li>` : `<li>${fe('Tu es seul ici : rien ne change pour toi, et les agents IA suivent leur profil.', 'You are alone here: nothing changes for you, and the AI agents follow their profile.')}</li>`}${none.length ? `<li><b>${fe('Sans profil, donc sans accès : ', 'No profile, so no access: ')}${none.map(m => h(m.title)).join(', ')}.</b> ${fe('Les agents IA n’auront alors aucun droit non plus.', 'The AI agents will have no rights either.')}</li>` : ''}</ul></div>`, `<button class="bt soft" data-a="close">${fe('Annuler', 'Cancel')}</button><button class="bt dark" data-a="turnon2">${fe('Activer', 'Turn on')}</button>`, 'sm');
};
A.turnon2 = async () => { A.close(); if (await push(true)) { draw(); toast(fe('Les droits sont actifs', 'The rights are on')); } };
A.turnoff = async () => { if (await push(false)) { draw(); toast(fe('Les droits sont éteints : tout le monde peut tout faire', 'The rights are off: everybody can do everything'), async () => { if (await push(true)) draw(); }); } };

/* ---------- members come from the workspace: this page sends nobody anything ---------- */
A.invite = () => dlg(fe('Inviter un membre', 'Invite a member'), `<div class="dg"><p>${WS ? fe('Les invitations partent de la page des membres de ton espace, sur le site Kybernos. La personne apparaîtra ici dès qu’elle aura accepté, sans aucun droit.', 'Invitations are sent from the members page of your workspace, on the Kybernos site. The person shows up here as soon as they accept, with no rights.') : fe('Connecte-toi d’abord à ton compte Kybernos : les membres sont ceux de ton espace.', 'Sign in to your Kybernos account first: the members are those of your workspace.')}</p></div>`, WS ? `<button class="bt dark" data-a="invite2">${ic('external-link')}<span>${fe('Ouvrir la page des membres', 'Open the members page')}</span></button>` : `<button class="bt soft" data-a="close">${fe('Fermer', 'Close')}</button>`, 'sm');
A.invite2 = async () => { A.close(); const r = await cloud('POST', '/console/link', { section: 'members', open: true, workspace_id: WS }); if (r.ok !== true) return toast(fe('La page n’a pas pu s’ouvrir.', 'The page could not be opened.')); if (r.opened !== true && /^https:\/\//.test(r.url || '')) window.open(r.url, '_blank', 'noopener'); };
A.addagent = () => dlg(fe('Un agent avec ses propres droits', 'An agent with its own rights'), `<label class="fd"><span>${fe('Nom de l’agent, comme dans le journal', 'Name of the agent, as the log shows it')}</span><input class="in" id="agn" autocomplete="off"></label>`, `<button class="bt dark" data-a="addagent2">${fe('Ajouter', 'Add')}</button>`, 'sm');
A.addagent2 = async () => { const n = $('#agn').value.trim(), id = 'agent:' + n; if (!n) return $('#agn').focus(); if (!recOf('member', id)) { dk('member').rows.push(mk(id, { title: n, email: '', status: st('member', 'status', 'active'), kind: st('member', 'kind', 'agent'), profiles: [...recOf('member', AGENTS).profiles] })); A.close(); if (!await push()) return; } else A.close(); go({ dt: NM.member, name: id }); };

/* ---------- the engine, told what these tables are ---------- */
const slugOf = (t, k) => { const b = flat(t).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || k, ids = new Set(dk(k).rows.map(r => r.name)); let s = /^[a-z]/.test(b) ? b : k + '-' + b; for (let n = 2; ids.has(s); n++) s = b.slice(0, 26) + '-' + n; return s; };
/* what cannot be done here is not offered */
function tidy() {
  const m = $('#main'), k = S.page === 'doc' && D().key, off = l => l.forEach(q => $$(q, m).forEach(x => x.remove())); document.body.dataset.t = k || 'home'; off(['[data-a=create]', '[data-a=print]', '.cs', 'aside', '[data-a="view:dashboard"]']);
  if (k && k !== 'member') $$('.split', m).forEach(x => { x.outerHTML = `<button class="bt dark" data-a="add">${ic('plus')}<span>${T('Add')} ${h(S.dt)}</span></button>`; });
  const lw = $('.lw', m), b = banner(); if (b && S.page === 'home') $('.ho', m)?.insertAdjacentHTML('afterbegin', b); else if (b && k && k !== 'request' && k !== 'activity' && lw) lw.insertAdjacentHTML('afterbegin', b);
  if (!k) return;
  if (k === 'activity') { $('.lt', m)?.insertAdjacentHTML('afterend', activityFoot()); off(['.lh .cb input', '.lr .cb input']); }
  const add = $$('[data-a=add]', m); if (k === 'request' || k === 'activity') add.forEach(x => (x.closest('.split') || x).remove()); else if (k === 'member') add.forEach(x => { (x.closest('.split') || x).outerHTML = `<button class="bt dark" data-a="invite">${ic('user-plus')}<span>${fe('Inviter', 'Invite')}</span></button>`; });
  if (!S.name) return; if (k === 'activity' && !S.draft.why) off(['.fd[data-fd=why]']);
  const r = S.draft, f = $('.fb', m), dis = (q, on) => $$(q, f).forEach(x => { x.disabled = on; }), lock = k === 'request' || k === 'activity' || LOCKED(r) || !!r.own;
  if (k === 'member') { dis('#f_email,#f_status,#f_kind', true); if (isAgent(r)) dis('#f_title', true); $('[data-a=rename]', m)?.remove(); }
  if (lock) { dis('.fs:not(.rx) input,.fs:not(.rx) select,.fs:not(.rx) textarea', true); off(['[data-a=save]', '[data-a=rename]', '.fd [data-a^="addrow:"]', '.fd [data-a^="unlink:"]', '[data-a=moreF]']); }
  if (k === 'member' && r.name.startsWith('agent:') === false) off(['[data-a=moreF]']);
  if (k === 'request') { const s = fld(D(), 'status').keys[r.status]; if (s === 'waiting') f.insertAdjacentHTML('afterbegin', `<div class="ban"><span>${fe('Cette demande attend ta réponse.', 'This request waits for your answer.')}</span><button class="bt soft" data-a="refuse:${h(r.name)}">${fe('Refuser', 'Refuse')}</button><button class="bt dark" data-a="yes:${h(r.name)}">${fe('Approuver', 'Approve')}</button></div>`); }
}
window.KB_START = async () => {
  document.documentElement.lang = LANG; document.title = fe('Accès', 'Access'); theme(); if (parent !== window) { const o = new MutationObserver(theme); try { [parent.document.documentElement, parent.document.body].forEach(e => o.observe(e, { attributes: true })); } catch { /* opened alone */ } } matchMedia('(prefers-color-scheme:dark)').addEventListener('change', theme);
  $('#main').innerHTML = `<div class="em" role="status"><p>${T('Loading…')}</p></div>`;
  sync = () => {}; watch = async () => {}; aboutRow = async () => {}; saveLayout = async () => {}; saveCols = async () => {}; cRead = async () => true; const band0 = band; band = () => D().key === 'request' ? band0() : ''; bulk = v => { S.sel.clear(); draw(); if (v) toast(fe('Ouvre la fiche pour la changer', 'Open the record to change it')); };
  const form0 = formBody; formBody = () => { const s = form0(), b = rightsBox(), i = s.lastIndexOf('<section class="cs">'); return i < 0 ? s.replace(/<\/div>\s*<\/div>\s*$/, () => b + '</div></div>') : s.slice(0, i) + b + s.slice(i); };
  const draw0 = draw; draw = () => { const log = S.page === 'doc' && D().key === 'activity'; if (log) layActivity(); draw0(); tidy(); if (log && !ACT.src && !ACT.busy) readActivity().then(() => draw()); };
  A.refresh = async () => { if (D().key === 'activity') await readActivity(true); else await readRequests(); draw(); };
  stdBoard = () => [{ t: 'number', dt: NM.request, l: fe('Demandes en attente', 'Requests waiting'), f: [['status', '=', st('request', 'status', 'waiting')]], w: 2 }, { t: 'number', dt: NM.member, l: fe('Membres et agents', 'Members and agents'), f: [], w: 2 }, { t: 'links', l: T('Shortcuts') }];
  A.brush = () => {}; A.dset = A.editSide = A.quick = A.cols = A.imp = A.dup = () => toast(fe('Cette page garde sa forme', 'This page keeps its shape'));
  A.moreF = (_, el) => pop(el, mi('', T('Delete'), 'del1'), { w: 203, right: 1, cls: 'more' }); A.more = (_, el) => pop(el, D().key === 'member' ? mi('bot', fe('Un agent avec ses propres droits', 'An agent with its own rights'), 'addagent') : mi('', T('Export'), 'exp'), { w: 290, right: 1, cls: 'more' });
  A.appmenu = (_, el) => { el.classList.add('up'); pop(el, mi('grid-2x2', T('All apps'), 'apps'), { w: 230 }); }; if (typeof TIPS === 'object') Object.assign(TIPS, { invite: fe('Ouvrir l’invitation d’un membre', 'Open the invitation of a member'), more: '', moreF: '' });
  A.save = () => {
    const d = D(), r = S.draft, nw = r.name === '*', k = d.key; if (k === 'request' || k === 'activity' || LOCKED(r)) return false; const miss = vf(d).filter(f => f.req && !String(r[f.n] || '').trim()); if (miss.length) { toast(T('Missing:') + ' ' + miss.map(f => f.l).join(', ')); $('#f_' + miss[0].n)?.focus(); return false; }
    r.title = r.title.trim().slice(0, k === 'member' ? 80 : 60); if (nw) { const n = slugOf(r.title, k); d.rows.push({ ...mk(n, {}), ...r, name: n, ...(k === 'role' ? { g: r.g || {} } : { roles: r.roles || [] }) }); S.name = n; } else { const i = d.rows.findIndex(q => q.name === S.name); d.rows[i] = structuredClone(r); } d._ix = null;
    S.dirty = false; S.draft = structuredClone(rowOf(d, S.name)); const n = S.name; push().then(ok => { if (!ok) { if (S.name === n && !recOf(k, n)) S.name = null; draw(); return; } if (S.name === n && !S.dirty) S.draft = structuredClone(recOf(k, n)); draw(); toast(T('Saved')); }); draw(); return true;
  };
  A.rename2 = () => { const v = $('#rn').value.trim(); if (!v) return; S.draft.title = v; A.close(); A.save(); };
  A.del2 = async () => { const k = D().key, n = S.name; A.close(); dk(k).rows = dk(k).rows.filter(r => r.name !== n); if (k === 'role') dk('profile').rows.forEach(p => { p.roles = p.roles.filter(x => x !== n); }); if (k === 'profile') dk('member').rows.forEach(m => { m.profiles = m.profiles.filter(x => x !== n); }); S.dirty = false; go({ dt: S.dt, keep: 1 }, 1); if (await push()) { draw(); toast(fe('Supprimé', 'Deleted')); } };
  SPEC.forEach(o => { const d = tableOf({ ...o, views: [] }); d.grp0 = d.grp; d.std0 = vf(d).filter(f => f.std).map(f => f.n); d.off = ['dashboard', 'kanban', 'report']; d.sort0 = 'title'; DT[d.name] = BYKEY[d.key] = d; V[d.name] = { flt: [], sort: ['request', 'activity'].includes(o.key) ? 'creation' : 'title', dir: ['request', 'activity'].includes(o.key) ? -1 : 1, approx: {} }; });
  Object.values(DT).forEach(d => vf(d).forEach(f => { if (typeof f.o === 'string' && f.o[0] === '@') f.o = BYKEY[f.o.slice(1)].name; })); ['request', 'member', 'activity'].forEach(k => { const f = fld(dk(k), dk(k).status); f.calc = f.ro = true; });
  const app = fe('Accès', 'Access'), m = memo(); S.app = app; (m.pins || []).forEach(x => PINS.add(x)); MINI = m.mini === true;
  try { CORE = await import('/kybernos-db/core/index.mjs'); } catch { return sorry(T('The local server is not answering.')); }
  const [state, mem] = await Promise.all([api('GET', '/state'), cloud('GET', '/members')]); if (!state.ok) return sorry(T('The local server is not answering.')); DBS = state.dbs; if (mem.ok === true) { SERVER = mem.members.filter(x => x.status === 'active'); WS = mem.workspace_id; }
  const r = await readRights(); if (!r.ok) return sorry(why(r)); const adm = !!r.policy; await readRequests();
  APPS[app] = { icon: 'shield-check', color: '#364fc7', side: side([[fe('Accueil', 'Home'), 'house', 'home'], ...(adm ? [[fe('Membres', 'Members'), 'users', NM.member], [fe('Profils de rôle', 'Role Profiles'), 'id-card', NM.profile], [fe('Rôles', 'Roles'), 'key-round', NM.role]] : []), [NM.request, 'hourglass', NM.request], [NM.activity, 'scroll-text', NM.activity]]) };
  if (!adm) SPEC.slice(0, 3).forEach(o => { dk(o.key).rows = []; }); S.dt = NM.request; const d = BYKEY[QS.get('object')] || (m.at?.page === 'doc' && BYKEY[m.at.dt]); if (!adm) stdBoard = () => [{ t: 'number', dt: NM.request, l: fe('Demandes en attente', 'Requests waiting'), f: [['status', '=', st('request', 'status', 'waiting')]], w: 2 }];
  go(d && (adm || ['request', 'activity'].includes(d.key)) ? { dt: d.name, view: 'list' } : { page: 'home' });
  setInterval(async () => { if (document.visibilityState === 'hidden' || S.dirty || BUSY) return; const news = await readRequests(), log = S.page === 'doc' && D().key === 'activity' && await readActivity(); if ((news || log) && !typing()) { if (S.name && !live()) S.name = null; draw(); } }, 10000);
};
