/* kybernos-db screens: what Kaby remembers, as one table on the same engine as the ALM. memory.html loads it before comment.js, which starts the page through KB_START. No app holds these rows and nothing
   is copied: they stay where they are and are read, together, from the three places that keep them, each written through its own routes:
     the memories of the account        kybernos-cloud, `/memory/*`; one person's: this page shows them to the owner of this Kybernos only
     the lessons of the agent teams     kybernos-memory, `/lessons/*`; files of this computer, one person's too
     the lessons of the workspace       kybernos-cloud, `/team/lessons/*`; a member proposes, an owner or an administrator approves
   A place that does not answer says so in a banner, and the two others are still shown. The memory settings (« Mémoire & Leçons ») open from this module's Settings entry in a window. */
const fe = (fr, en) => LANG === 'fr' ? fr : en;
Object.assign(ICONS, {
  'brain': '<path d="M12 18V5" /> <path d="M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4" /> <path d="M17.598 6.5A3 3 0 1 0 12 5a3 3 0 1 0-5.598 1.5" /> <path d="M17.997 5.125a4 4 0 0 1 2.526 5.77" /> <path d="M18 18a4 4 0 0 0 2-7.464" /> <path d="M19.967 17.483A4 4 0 1 1 12 18a4 4 0 1 1-7.967-.517" /> <path d="M6 18a4 4 0 0 1-2-7.464" /> <path d="M6.003 5.125a4 4 0 0 0-2.526 5.77" />',
  'users': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /> <path d="M16 3.128a4 4 0 0 1 0 7.744" /> <path d="M22 21v-2a4 4 0 0 0-3-3.87" /> <circle cx="9" cy="7" r="4" />',
  'settings': '<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" /> <circle cx="12" cy="12" r="3" />',
});
const K = 'memory', NAME1 = fe('Souvenir', 'Memory'), NAMES = fe('Souvenirs', 'Memories'), PAGE = 200, MOST = 5000, MAX = { note: 2000, lesson: 500, team: 500 };
const txf = (key, label, more) => ({ key, label, type: 'text', ...more }), chf = (key, label, l, more) => ({ key, label, type: 'choice', options: l.map(([k, t, color]) => ({ key: k, label: t, color })), ...more });
LAY[K] = { en: NAME1, fr: NAME1, icon: 'brain', main: [['title', 'text'], ['scope', 'kind', 'kyber', 'state', 'source', 'tags', 'pinned', 'keep']], secs: [], cols: ['state', 'scope', 'source', 'kind'], std: ['title', 'scope', 'kind'], status: 'state' };
const specOf = teams => ({ key: K, label: NAMES, title: 'title', fields: [
  txf('title', fe('Ce que Kaby retient', 'What Kaby Remembers')), { key: 'text', label: fe('Ce que Kaby retient', 'What Kaby Remembers'), type: 'longtext', required: true },
  chf('scope', fe('Pour qui', 'For Whom'), [['me', fe('Moi', 'Me'), 'blue'], ['team', fe('Équipe', 'Team'), 'purple']], { required: true }),
  chf('kind', fe('Type', 'Kind'), [['preference', fe('Préférence', 'Preference')], ['fact', fe('Fait', 'Fact')], ['event', fe('Événement', 'Event')], ['policy', fe('Règle', 'Rule')], ['lesson', fe('Leçon', 'Lesson')]], { required: true }),
  chf('kyber', fe('Équipe d’agents IA', 'AI Agent Team'), teams.map(t => [t, t])),
  chf('state', fe('Statut', 'Status'), [['kept', fe('Retenu', 'Kept'), 'green'], ['pending', fe('À valider', 'To Approve'), 'amber'], ['rejected', fe('Refusé', 'Refused'), 'red'], ['retired', fe('Retiré', 'Retired'), 'gray']]),
  chf('source', fe('Appris', 'Learned'), [['taught', fe('Dit par toi', 'Told by you')], ['agent', fe('Noté par Kaby', 'Noted by Kaby')], ['capture', fe('Pendant un chat', 'During a chat')], ['work', fe('Pendant le travail', 'While working')], ['member', fe('Proposé par un membre', 'Proposed by a member')], ['sync', fe('Repris d’une leçon', 'Taken from a lesson')]]),
  txf('tags', fe('Mots-clés', 'Tags')), { key: 'pinned', label: fe('Épinglé : Kaby le lit en premier', 'Pinned: Kaby reads it first'), type: 'checkbox' }, { key: 'keep', label: fe('Garder (jours, vide : toujours)', 'Keep (days, empty: always)'), type: 'number' }] });

/* ---------- the words of what went wrong ---------- */
const SAY = {
  'non connecte': fe('Tu n’es pas connecté à ton compte Kybernos.', 'You are not signed in to your Kybernos account.'), reconnexion_requise: fe('Ta session Kybernos a expiré : reconnecte-toi.', 'Your Kybernos session has expired: sign in again.'),
  network: fe('Cette partie ne répond pas.', 'This part is not answering.'), reseau: fe('Le serveur Kybernos est injoignable.', 'The Kybernos server cannot be reached.'),
  doublon: fe('Ton équipe a déjà cette leçon, en attente ou approuvée.', 'Your team already has that lesson, waiting or approved.'), equipe_pleine: fe('Ton équipe a déjà 200 leçons approuvées, le maximum.', 'Your team already has 200 approved lessons, the most it can hold.'),
  trop_de_propositions: fe('Tu as déjà 20 propositions en attente.', 'You already have 20 proposals waiting.'), admin_requis: fe('Seul un propriétaire ou un administrateur de l’équipe peut faire ça.', 'Only an owner or an administrator of the team can do that.'),
  deja_decidee: fe('Quelqu’un a déjà répondu.', 'Somebody already answered.'), partage_desactive: fe('Le partage avec ton équipe est éteint, dans Réglages › Mémoire & Leçons.', 'Sharing with your team is off, in Settings › Memory & Lessons.'),
  offre_requise: fe('L’espace ouvert n’est pas un espace d’équipe.', 'The open workspace is not a team workspace.'), aucun_espace: fe('Aucun espace d’équipe n’est ouvert.', 'No team workspace is open.'), lecon_introuvable: fe('Cette leçon n’existe plus.', 'That lesson no longer exists.'),
  kyber_plein: fe('Cette équipe d’agents garde déjà 50 leçons : supprimes-en d’abord.', 'This agent team already holds 50 lessons: delete some first.'), memoire_desactivee: fe('La mémoire est éteinte dans les réglages.', 'Memory is switched off in the settings.'),
};
SAY.non_connecte = SAY['non connecte']; SAY.memoires_desactivees = SAY.memoire_desactivee; SAY.deja_annule = fe('C’est déjà annulé.', 'It was already undone.');
const sayM = r => SAY[r.error] || fe('Ça n’a pas marché', 'It did not work') + (r.error ? ` (${r.error}).` : '.');
async function ask(method, path, body) {
  try { const r = await fetch(path, { method, cache: 'no-store', credentials: 'same-origin', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }), d = await r.json().catch(() => null); return d && typeof d.ok === 'boolean' ? d : { ok: false, error: 'network' }; } catch { return { ok: false, error: 'network' }; }
}
const NOTES = '/kybernos-cloud/memory/', LESSONS = '/kybernos-memory/lessons', TEAM = '/kybernos-cloud/team/lessons', params = o => '?' + new URLSearchParams(o);

/* ---------- the three places, read as rows ---------- */
const MM = { note: { list: [], bad: null }, lesson: { list: [], bad: null }, team: { list: [], bad: null, on: false, role: null, name: '', share: true }, teams: [], me: true, at: 0, busy: null };
const one = s => String(s || '').replace(/\s+/g, ' ').trim(), md2 = () => BYKEY[K], opt = (n, k) => { const f = fld(md2(), n); return f.o.find(l => f.keys[l] === k) || ''; }, keyOf = (n, v) => fld(md2(), n).keys[v];
const row = (from, id, at, v, e) => { const t = +new Date(at) || 0; return { name: from + ':' + id, _c: t, _m: t, _by: '', _mby: '', _like: v.pinned ? 1 : 0, title: '', text: '', tags: '', pinned: false, keep: '', kyber: '', ...v, state: opt('state', v.state || 'kept'), scope: opt('scope', v.scope || 'me'), kind: opt('kind', v.kind), source: opt('source', v.source), from, e }; };
const noteRow = m => row('note', m.id, m.createdAt, { title: one(m.content), text: m.content, kind: m.kind, pinned: m.pinned === true, keep: m.retentionDays || '', source: SRC.has(m.origin) ? m.origin : m.source === 'taught' ? 'taught' : 'capture' }, m);
const SRC = new Set(['taught', 'agent', 'capture', 'sync']);
const lessonRow = l => row('lesson', l.id, l.ts, { title: one(l.titled === true ? l.title + ' : ' + l.text : l.text), text: l.text, tags: (l.tags || []).join(', '), kind: 'lesson', kyber: l.kyber, source: l.from === 'page' ? 'taught' : 'work' }, l);
const teamRow = l => row('team', l.id, l.createdAt, { title: one(l.text), text: l.text, tags: (l.tags || []).join(', '), kind: 'lesson', kyber: l.kyber || '', scope: 'team', state: { approved: 'kept', proposed: 'pending' }[l.status] || l.status, source: l.mine && MM.me ? 'taught' : 'member' }, l);
/* every page of a list, up to MOST rows */
async function whole(path, q, key) {
  const l = []; for (;;) { const r = await ask('GET', path + params({ ...q, limit: PAGE, offset: l.length })); if (!r.ok) return r; const got = r[key] || []; l.push(...got); if (got.length < PAGE || l.length >= MOST || l.length >= (r.total ?? Infinity)) return { ok: true, list: l, total: r.total ?? l.length, role: r.role, name: r.workspaceName }; }
}
const hold = (p, r) => { if (r.ok) Object.assign(p, { list: r.list, bad: null, more: r.total > r.list.length }); else { p.bad = r; if (['non connecte', 'reconnexion_requise'].includes(r.error)) p.list = []; } };
async function readTeam() {
  const st = await ask('GET', '/kybernos-cloud/team/status'), t = MM.team; if (!st.ok) { t.on = false; t.list = []; t.bad = null; return; }
  t.on = st.team.available === true; t.share = st.settings.share === true; if (!t.on) { t.list = []; t.bad = null; return; }
  const r = await whole(TEAM, { view: 'all' }, 'lessons'), l = r.ok || r.error !== 'admin_requis' ? r : await whole(TEAM, { view: 'mine' }, 'lessons'); hold(t, l); if (l.ok) { t.role = l.role; t.name = l.name || st.team.workspaceName || ''; }
}
async function readAll(fresh) {
  if (MM.busy) { await MM.busy; if (!fresh) return false; }
  const was = print(); MM.busy = (async () => {
    await Promise.all([...(MM.me ? [whole(NOTES + 'list', fresh ? { fresh: 1 } : {}, 'items').then(r => hold(MM.note, r)), whole(LESSONS, {}, 'items').then(r => hold(MM.lesson, r))] : []), ask('GET', '/kybernos-memory/kybers').then(r => { if (r.ok) MM.teams = r.kybers.map(k => k.id); }), readTeam()]);
    MM.at = Date.now();
  })(); try { await MM.busy; } finally { MM.busy = null; } fill(); return print() !== was;
}
const print = () => JSON.stringify([MM.note, MM.lesson, MM.team, MM.teams]);
function fill() {
  const d = md2(), f = fld(d, 'kyber'), all = [...new Set([...MM.teams, ...MM.lesson.list.map(l => l.kyber), ...MM.team.list.map(l => l.kyber)].filter(Boolean))].sort(); f.o = all; f.keys = Object.fromEntries(all.map(x => [x, x]));
  d.rows = [...MM.note.list.map(noteRow), ...MM.lesson.list.map(lessonRow), ...MM.team.list.map(teamRow)]; d._ix = null;
}

/* ---------- writing: each row through the routes of the place that keeps it ---------- */
const chief = () => MM.me && ['owner', 'admin'].includes(MM.team.role), tagsOf = s => String(s || '').split(/[,\s]+/).map(t => t.replace(/^#/, '').trim()).filter(Boolean).slice(0, 5);
const placeOf = r => keyOf('scope', r.scope) === 'team' ? 'team' : keyOf('kind', r.kind) === 'lesson' ? 'lesson' : 'note';
/* what a row lets its person change: a lesson of the workspace is answered, not edited */
const FREE = { note: ['text', 'pinned', 'keep'], lesson: ['text', 'tags'], team: [] }, NEWS = { note: ['text', 'scope', 'kind', 'pinned', 'keep'], lesson: ['text', 'scope', 'kind', 'kyber', 'tags'], team: ['text', 'scope', 'kyber', 'tags'] };
const freeOf = r => r.name === '*' ? NEWS[placeOf(r)] : FREE[r.from] || [];
const need = (m, n) => { toast(m); $('#f_' + n)?.focus(); return false; };
async function store(r) {
  const text = String(r.text).trim(), keep = +(r.keep || 0), nw = r.name === '*', at = placeOf(r);
  if (nw && at === 'team') { const x = await ask('POST', TEAM + '/add', { text, tags: tagsOf(r.tags), ...(r.kyber ? { kyber: r.kyber } : {}) }); return { ...x, id: x.ok && 'team:' + x.lesson.id, say: fe('Proposé à l’équipe : un administrateur répondra', 'Proposed to the team: an administrator will answer') }; }
  if (nw && at === 'lesson') { const x = await ask('POST', LESSONS + '/add', { kyber: r.kyber, text, tags: tagsOf(r.tags) }), id = (x.lesson || x.item)?.id; return { ...x, id: x.ok && id && 'lesson:' + id, say: x.duplicate ? fe('Kaby le savait déjà', 'Kaby already knew that') : x.evicted?.length ? fe('Enregistré. Cette équipe d’agents était pleine : sa leçon la moins utilisée a été retirée.', 'Saved. This agent team was full: its least used lesson was removed.') : '' }; }
  if (nw) { const x = await ask('POST', NOTES + 'add', { content: text, kind: keyOf('kind', r.kind), pinned: r.pinned === true, source: 'taught', ...(keep > 0 ? { retentionDays: keep } : {}) }); return { ...x, id: x.ok && x.memory && 'note:' + x.memory.id, say: x.same ? fe('Kaby le savait déjà', 'Kaby already knew that') : '' }; }
  if (r.from === 'lesson') { const x = await ask('POST', LESSONS + '/update', { id: r.e.id, text, tags: tagsOf(r.tags) }), id = (x.lesson || x.item)?.id; return { ...x, id: id && 'lesson:' + id }; }
  const o = r.e, b = { id: o.id }; if (text !== o.content) b.content = text; if (r.pinned !== (o.pinned === true)) b.pinned = r.pinned === true; if (keep !== (o.retentionDays ?? 0)) b.retentionDays = keep; return ask('POST', NOTES + 'update', b);
}
let SAVING = false;
async function commit(r) {
  if (SAVING) return; SAVING = true; const x = await store(r).finally(() => { SAVING = false; }); if (!x.ok) return toast(fe('Pas enregistré. ', 'Not saved. ') + sayM(x));
  S.dirty = false; await readAll(true); const id = x.id || r.name; if (S.name === r.name) { if (rowOf(md2(), id)) { S.name = id; S.draft = structuredClone(rowOf(md2(), id)); } else { S.name = null; S.peek = false; } } draw(); toast(x.say || T('Saved'));
}
async function team(op, b, m) { const x = await ask('POST', TEAM + '/' + op, b); if (!x.ok) toast(sayM(x)); await readAll(true); if (S.name && !live()) { S.name = null; S.peek = false; } draw(); if (x.ok) toast(m); }
A.save = () => {
  const r = S.draft, at = placeOf(r), text = String(r.text || '').trim(), free = freeOf(r); if (!free.length) return false;
  if (!text) return need(T('Missing:') + ' ' + fld(md2(), 'text').l, 'text'); if (text.length > MAX[at]) return need(fe(`C’est trop long : ${text.length} caractères, ${MAX[at]} au maximum.`, `That is too long: ${text.length} characters, ${MAX[at]} at most.`), 'text');
  if (r.name === '*' && at === 'lesson' && !r.kyber) return need(fe('Choisis l’équipe d’agents qui retient cette leçon.', 'Choose the agent team that keeps this lesson.'), 'kyber');
  if (free.includes('keep') && !(Number.isInteger(+(r.keep || 0)) && +(r.keep || 0) >= 0)) return need(fe('Le nombre de jours doit être un nombre entier.', 'The days must be a whole number.'), 'keep');
  commit(structuredClone(r)); return true;
};
A.del1 = () => dlg(T('Delete'), `<p>${T('Delete')} « ${h(clip(S.draft.title))} » ?</p>${S.draft.from === 'team' ? `<p>${fe('Cette leçon disparaît pour toute l’équipe, et ça ne s’annule pas.', 'This lesson goes away for the whole team, and this cannot be undone.')}</p>` : ''}`, `<button class="bt soft" data-a="close">${T('Cancel')}</button><button class="bt dark" data-a="del2">${T('Delete')}</button>`, 'sm');
const clip = (s, n = 90) => s.length > n ? s.slice(0, n).trimEnd() + '…' : s;
A.del2 = async () => {
  const r = S.draft; A.close(); if (r.from === 'team') { S.dirty = false; return team('delete', { id: r.e.id }, clip(r.title, 40) + ' ' + T('deleted')); }
  const note = r.from === 'note', x = await ask('POST', note ? NOTES + 'delete' : LESSONS + '/delete', { id: r.e.id }); if (!x.ok) return toast(sayM(x));
  S.dirty = false; go({ dt: S.dt, keep: 1 }, 1); await readAll(true); draw(); const back = x.run && (async () => { const y = await ask('POST', note ? NOTES + 'tidy/undo' : '/kybernos-memory/tidy/undo', { run: x.run }); await readAll(true); draw(); if (!y.ok) toast(sayM(y)); }); toast(clip(r.title, 40) + ' ' + T('deleted'), back || undefined);
};
/* the pin of a row is the real one: a pinned memory is read first by Kaby */
const pin = async n => { const r = rowOf(md2(), n); if (!r) return; if (r.from !== 'note') return toast(fe('Seul un souvenir de ton compte peut être épinglé.', 'Only a memory of your account can be pinned.')); const x = await ask('POST', NOTES + 'update', { id: r.e.id, pinned: !r.pinned }); if (!x.ok) return toast(sayM(x)); await readAll(true); if (S.name === n && !S.dirty && live()) S.draft = structuredClone(live()); draw(); };
A.like = pin; A.likeF = () => pin(S.name);
A.propose = async () => { const r = S.draft, x = await ask('POST', TEAM + '/add', { text: r.text.trim(), tags: tagsOf(r.tags), ...(r.kyber ? { kyber: r.kyber } : {}) }); if (!x.ok) return toast(sayM(x)); await readAll(true); draw(); toast(fe('Proposé à l’équipe : un administrateur répondra', 'Proposed to the team: an administrator will answer')); };
A.proposeAsk = () => dlg(fe('Proposer à l’équipe', 'Propose to the team'), `<div class="dg"><p>${fe('Ce texte part dans l’espace ', 'This text goes to the workspace ')}<b>${h(MM.team.name)}</b>${fe('. Un administrateur le lit, puis toute l’équipe s’il est approuvé.', '. An administrator reads it, then the whole team if it is approved.')}</p><p>« ${h(S.draft.text)} »</p></div>`, `<button class="bt soft" data-a="close">${T('Cancel')}</button><button class="bt dark" data-a="propose2">${fe('Proposer', 'Propose')}</button>`);
A.propose2 = () => { A.close(); A.propose(); };
A.teamyes = () => team('review', { id: S.draft.e.id, decision: 'approve' }, fe('Approuvé : toute l’équipe s’en sert', 'Approved: the whole team uses it'));
A.teamno = () => team('review', { id: S.draft.e.id, decision: 'reject' }, fe('Refusé', 'Refused'));
A.teamout = () => team('retire', { id: S.draft.e.id }, fe('Retiré : l’équipe ne s’en sert plus', 'Retired: the team no longer uses it'));

/* ---------- what is drawn ---------- */
const ban = (t, b = '') => `<div class="ban"><span>${t}</span>${b}</div>`;
const againB = () => `<button class="bt soft" data-a="refresh">${T('Try again')}</button>`;
function banners() {
  const l = [], n = MM.note.bad; if (!MM.me) return ban(fe('Les souvenirs personnels sont ceux du propriétaire de ce Kybernos : ils ne sont pas affichés ici. Tu vois ceux de l’équipe.', 'The personal memories are those of the owner of this Kybernos: they are not shown here. You see those of the team.'));
  if (n) l.push(ban(`<b>${fe('Les souvenirs de ton compte ne sont pas affichés.', 'The memories of your account are not shown.')}</b> ${h(sayM(n))}`, againB()));
  if (MM.lesson.bad) l.push(ban(`<b>${fe('Les leçons des agents ne sont pas affichées.', 'The lessons of the agents are not shown.')}</b> ${h(sayM(MM.lesson.bad))}`, againB()));
  if (MM.team.bad) l.push(ban(`<b>${fe('Les leçons de l’équipe ne sont pas affichées.', 'The lessons of the team are not shown.')}</b> ${h(sayM(MM.team.bad))}`, againB()));
  if ([MM.note, MM.lesson, MM.team].some(p => p.more)) l.push(ban(fe(`Seuls les ${MOST} plus récents de chaque liste sont affichés.`, `Only the ${MOST} most recent of each list are shown.`))); return l.join('');
}
function memoryBox() {
  const r = S.draft, box = (t, b) => `<section class="fs rx"><h3>${t}</h3>${b}</section>`, b = (a, l, c = 'soft') => `<button class="bt ${c}" data-a="${a}">${l}</button>`, nt = s => `<p class="nt">${s}</p>`;
  if (r.name === '*') return ''; const st = keyOf('state', r.state), e = r.e;
  if (r.from === 'team') {
    const who = [e.proposedName ? fe('Proposé par ', 'Proposed by ') + e.proposedName : '', e.reviewedName ? fe('réponse de ', 'answered by ') + e.reviewedName : ''].filter(Boolean).join(', '), l = chief() ? st === 'pending' ? b('teamyes', fe('Approuver', 'Approve'), 'dark') + b('teamno', fe('Refuser', 'Refuse')) : st === 'kept' ? b('teamout', fe('Retirer de l’équipe', 'Retire from the team')) : '' : '';
    return box(fe('Dans l’équipe', 'In the team'), `${l ? `<div class="mm">${l}</div>` : ''}${who ? nt(h(who) + '.') : ''}${e.note ? nt('« ' + h(e.note) + ' »') : ''}${e.reviewNote ? nt('« ' + h(e.reviewNote) + ' »') : ''}${st === 'pending' && !chief() ? nt(fe('Un propriétaire ou un administrateur de l’équipe doit répondre.', 'An owner or an administrator of the team has to answer.')) : ''}`);
  }
  const when = r.from === 'note' ? e.sent ? fe('Kaby le reçoit au début de chaque chat.', 'Kaby gets it at the start of every chat.') : fe('Kaby le retrouve quand la question s’y rapporte.', 'Kaby finds it when the question is about it.') : fe(`L’équipe d’agents « ${h(r.kyber)} » s’en est servie ${e.uses || 0} fois.`, `The agent team “${h(r.kyber)}” used it ${e.uses || 0} times.`);
  const sent = MM.team.list.some(l => one(l.text) === one(r.text)), can = MM.team.on && MM.team.share && !S.dirty && !sent && r.text.length <= MAX.team;
  return box(fe('Qui s’en sert', 'Who uses it'), `${can ? `<div class="mm">${b('proposeAsk', ic('users') + `<span>${fe('Proposer à l’équipe', 'Propose to the team')}</span>`)}</div>` : ''}${nt(when + ' ' + fe('Il reste à toi : ton équipe ne le reçoit pas.', 'It stays yours: your team does not get it.') + (sent ? ' ' + fe('Il est aussi dans les leçons de l’équipe.', 'It is also in the lessons of the team.') : ''))}`);
}
function tidy() {
  const m = $('#main'), k = S.page === 'doc' && K, off = l => l.forEach(q => $$(q, m).forEach(x => x.remove())); document.body.dataset.t = k || 'home'; if (!MM.me) off(['.split', '[data-a=add]']); off(['[data-a=create]', '[data-a=print]', '.cs', 'aside', '[data-a="view:dashboard"]', '[data-a=addmore]', '.lh .cb input', '.lr .cb input']);
  $$('.split', m).forEach(x => { x.outerHTML = `<button class="bt dark" data-a="add">${ic('plus')}<span>${T('Add')}</span></button>`; });
  const b = banners(); if (b && S.page === 'home') $('.ho', m)?.insertAdjacentHTML('afterbegin', b); else if (b) $('.lw', m)?.insertAdjacentHTML('afterbegin', b); if (!S.name) return;
  const free = freeOf(S.draft), nw = S.draft.name === '*', at = nw ? placeOf(S.draft) : S.draft.from, gone = at === 'note' ? ['kyber', 'tags'] : ['pinned', 'keep']; if (nw) gone.push('state', 'source'); if (at === 'team') gone.push('kind'); if (!nw && !free.includes('tags')) gone.push(...['kyber', 'tags'].filter(n => !S.draft[n]));
  gone.forEach(n => $(`[data-fd="${n}"]`, m)?.remove()); $$('.fd :is(input,select,textarea)[data-e]', m).forEach(x => { if (gone.includes(x.dataset.e)) x.closest('.fd').remove(); else if (!free.includes(x.dataset.e)) { x.disabled = true; if (x.matches('textarea')) { x.disabled = false; x.readOnly = true; } } });
  if (nw && !MM.teams.length) $$('#f_kind option', m).find(o => o.textContent === opt('kind', 'lesson'))?.remove();
  if (nw) { const s = $('#f_scope', m); if (s && !MM.team.on) s.closest('.fd').remove(); if (at === 'team' && !MM.team.share) $('.fb', m)?.insertAdjacentHTML('afterbegin', ban(h(SAY.partage_desactive))); }
  if (!free.length) off(['.fm [data-a=save]']); if (at === 'team' && !nw && !chief() && !(S.draft.e.mine && S.draft.e.status === 'proposed')) off(['[data-a=moreF]']);
}

window.KB_START = async () => {
  document.documentElement.lang = LANG; document.title = fe('Mémoire', 'Memory'); watchDocTheme();
  $('#main').innerHTML = `<div class="em" role="status"><p>${T('Loading…')}</p></div>`;
  sync = () => {}; remember = () => {}; watch = async () => {}; aboutRow = async () => {}; saveLayout = async () => {}; saveCols = async () => {}; cRead = async () => true; band = () => ''; bulk = () => { S.sel.clear(); draw(); };
  const form0 = formBody; formBody = () => { const s = form0(), b = memoryBox(), i = s.lastIndexOf('<section class="cs">'); return i < 0 ? s : s.slice(0, i) + b + s.slice(i); };
  const draw0 = draw; draw = () => { draw0(); tidy(); };
  A.refresh = async () => { await readAll(true); draw(); }; A.retry = () => location.reload();
  A.brush = () => {}; A.dset = A.editSide = A.quick = A.cols = A.imp = A.dup = A.rename = () => toast(fe('Cette page garde sa forme', 'This page keeps its shape'));
  A.moreF = (_, el) => pop(el, mi('', T('Delete'), 'del1'), { w: 203, right: 1, cls: 'more' }); A.more = (_, el) => pop(el, mi('', T('Export'), 'exp'), { w: 230, right: 1, cls: 'more' });
  A.appmenu = (_, el) => { el.classList.add('up'); pop(el, mi('grid-2x2', T('All apps'), 'apps'), { w: 230 }); }; if (typeof TIPS === 'object') Object.assign(TIPS, { more: '', moreF: '' });
  /* The memory settings (« Mémoire & Leçons ») live in this module: the Settings entry opens their window in the host page. */
  const nav0 = A.nav;
  A.nav = t => {
    if (t === 'memory-settings') {
      try {
        const parentWin = window.parent && window.parent !== window ? window.parent : null;
        if (parentWin !== null && typeof parentWin.__KB_SETTINGS_PAGE__ === 'function') { parentWin.__KB_SETTINGS_PAGE__(['kybernos-memory']); return; }
      } catch (e) { /* host seam absent */ }
      toast(fe('Les réglages ne sont pas disponibles ici.', 'Settings are not available here.')); return;
    }
    return nav0(t);
  };
  /* a new memory is a fact for its person, unless a filter says otherwise */
  const go0 = A.add; A.add = () => { const said = n => vst().flt.find(f => f[0] === n && f[1] === '=')?.[2]; go0(); const r = S.draft; if (S.name !== '*' || !r) return; r.scope = said('scope') || opt('scope', 'me'); r.kind = said('kind') || opt('kind', 'fact'); if (!MM.teams.length && placeOf(r) === 'lesson') r.kind = opt('kind', 'fact'); r.kyber = said('kyber') || MM.teams[0] || ''; S.dirty = false; draw(); $('#f_text')?.focus(); };
  document.addEventListener('change', e => { if (['scope', 'kind'].includes(e.target.dataset?.e)) draw(); });
  const app = fe('Mémoire', 'Memory'), d = tableOf({ ...specOf([]), views: [] }); d.grp0 = d.grp; d.std0 = vf(d).filter(f => f.std).map(f => f.n); d.off = ['dashboard', 'kanban', 'report']; d.sort0 = 'creation'; DT[d.name] = BYKEY[K] = d; fld(d, 'title').hid = true; ['state', 'source'].forEach(n => { fld(d, n).ro = true; });
  V[d.name] = { flt: [], sort: 'creation', dir: -1 }; S.app = app; S.dt = d.name; APPS[app] = { icon: 'brain', color: '#7048e8', side: side([[fe('Accueil', 'Home'), 'house', 'home'], [NAMES, 'brain', d.name], [fe('Réglages', 'Settings'), 'settings', 'memory-settings']]) };
  stdBoard = () => [...['me', ...(MM.team.on ? ['team'] : [])].map(k => ({ t: 'number', dt: d.name, l: k === 'me' ? fe('Pour moi', 'For Me') : fe('Pour l’équipe', 'For the Team'), f: [['scope', '=', opt('scope', k)]] })), ...(MM.team.on ? [{ t: 'number', dt: d.name, l: fe('À valider', 'To Approve'), f: [['state', '=', opt('state', 'pending')]] }] : []), { t: 'number', dt: d.name, l: fe('Leçons', 'Lessons'), f: [['kind', '=', opt('kind', 'lesson')]] }, { t: 'list', dt: d.name, l: fe('Retenus récemment', 'Recently Remembered'), f: [], w: 4, n: 8 }];
  const seat = await api('GET', '/rights'); if (!seat.ok) return sorry(T('The local server is not answering.')); MM.me = seat.me.owner === true;
  await readAll(); go({ dt: d.name, view: 'list' });
  setInterval(async () => { if (document.visibilityState === 'hidden' || S.dirty || SAVING || S.name === '*') return; if (await readAll() && !typing()) { if (S.name && !live()) { S.name = null; S.peek = false; } draw(); } }, 15000);
};
