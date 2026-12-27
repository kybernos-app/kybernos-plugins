/* kybernos-db screens: « AI Agents » and « Teams », on the same engine as the other apps. agents.html loads it before comment.js, which starts the page through KB_START.
   No app holds these rows: an agent stays a `kyber.yml` of this computer. The page around (kybernos-plugin, `__KB_AGENTS__`) gives them, already read, and does what it already knew how to do: open the full record,
   share, copy, export, the marketplace, a chat with Kaby to make a new one. What the person lets an agent do comes from kybernos-cloud (`/kybernos-cloud/agent-limits`), and a click here writes it there, nowhere else.
   A `kyber.yml` with one role is an agent; with several it is a team, and each of its members is an agent too. A member follows the pause, the rules and the budget of its team. */
const fe = (fr, en) => LANG === 'fr' ? fr : en;
const AG_ROUTE = '/kybernos-cloud/agent-limits';
const AG = { teams: [], kaby: null, loaded: false, error: '', limits: null, bad: false, busy: false, print: '', asked: 0 };
const agHost = (op, arg) => { const f = host('__KB_AGENTS__'); try { return f ? f(op, arg) : undefined; } catch { return undefined; } };
const AG_STATE = [['ready', fe('Prêt', 'Ready'), 'green'], ['live', fe('Au travail', 'At work'), 'blue'], ['over', fe('Budget dépensé', 'Budget spent'), 'orange'], ['nobody', fe('Sans responsable', 'No manager'), 'red'], ['paused', fe('En pause', 'Paused'), 'gray']];
const agOpts = () => AG_STATE.map(([key, label, color]) => ({ key, label, color })), agLab = k => AG_STATE.find(x => x[0] === k)[1];
const agF = (key, label, type = 'text', more) => ({ key, label, type, ...more });
LAY.agent = { en: 'AI Agent', fr: 'Agent IA', plural: ['AI Agents', 'Agents IA'], icon: 'user', status: 'state', view: 'gallery', main: [['title']], secs: [], cols: ['state', 'team', 'model', 'spent'], std: ['title'], sort: 'title' };
LAY.agent_team = { en: 'Team', fr: 'Équipe', plural: ['Teams', 'Équipes'], icon: 'users', status: 'state', view: 'gallery', main: [['title']], secs: [], cols: ['state', 'category', 'members', 'spent'], std: ['title'], sort: 'title' };
const AG_COMMON = () => [agF('state', fe('État', 'Status'), 'choice', { options: agOpts() }), agF('boss', fe('Responsable', 'Manager')), agF('spent', fe('Dépensé ce mois-ci', 'Spent this month'), 'number'), agF('budget', fe('Budget du mois', 'Monthly budget'), 'number'), agF('tags', fe('Étiquettes', 'Tags')), agF('fav', fe('Favori', 'Favourite'), 'yesno'), agF('at', fe('Créé le', 'Created'), 'text')];
const AG_TABLES = [
  { key: 'agent', label: fe('Agents IA', 'AI Agents'), title: 'title', fields: [agF('title', fe('Nom', 'Name')), agF('job', fe('Rôle', 'Role')), agF('team', fe('Équipe', 'Team'), 'choice', { options: [] }), agF('model', fe('Modèle', 'Model'), 'choice', { options: [] }), ...AG_COMMON()] },
  { key: 'agent_team', label: fe('Équipes', 'Teams'), title: 'title', fields: [agF('title', fe('Nom', 'Name')), agF('job', fe('But', 'Goal')), agF('category', fe('Catégorie', 'Category'), 'choice', { options: [] }), agF('members', fe('Agents', 'Agents'), 'number'), ...AG_COMMON()] }];
const agT = k => BYKEY[k], agRow = n => rowOf(agT('agent'), n) || rowOf(agT('agent_team'), n), agMoney = n => '$' + Number(n || 0).toFixed(2), agLim = id => AG.limits?.agents?.[id] || {};

/* ---------- the rows ---------- */
const agBoss = l => l.manager === undefined ? fe('Toi', 'You') : l.manager === null ? '' : l.manager;
const agStateOf = (t, l) => l.paused !== undefined ? 'paused' : l.manager === null ? 'nobody' : l.over === true ? 'over' : t.live === 'live' ? 'live' : 'ready';
const agLike = (t, l) => ({ _c: t.at || 0, _m: t.at || 0, _by: '', _mby: '', _like: 0, state: agLab(agStateOf(t, l)), boss: agBoss(l), spent: l.spent?.usd || 0, budget: l.budget?.usd ?? '', tags: t.tags.join(', '), fav: t.fav === true, at: t.at ? new Date(t.at).toISOString().slice(0, 10) : '', t });
const agShort = s => { const x = String(s || '').replace(/\s+/g, ' ').trim(); return x.length > 220 ? x.slice(0, 217) + '…' : x; };
/* no model written: the agent runs on the one the person chose in Kybernos */
const agAny = fe('Modèle par défaut', 'Default model');
const agSolo = t => t.members.length < 2;
function agFill() {
  const A1 = agT('agent'), T1 = agT('agent_team'), a = [], g = [];
  if (AG.kaby) a.push({ _c: 0, _m: 0, _by: '', _mby: '', _like: 0, name: 'kaby', title: AG.kaby.name, job: AG.kaby.job, team: '', model: fe('Celui du chat', 'The chat’s own'), state: agLab('ready'), boss: fe('Toi', 'You'), spent: 0, budget: '', tags: '', fav: false, at: '', kaby: true });
  for (const t of AG.teams) {
    const l = agLim(t.id), m = t.members.map(x => ({ ...x, model: x.model || agAny }));
    if (agSolo(t)) { a.push({ ...agLike(t, l), name: t.key, title: t.name, job: agShort(t.mission), team: '', model: m[0]?.model || agAny }); continue; }
    g.push({ ...agLike(t, l), name: t.key, title: t.name, job: agShort(t.mission), category: t.category, members: m.length });
    for (const x of m) a.push({ ...agLike(t, l), name: t.key + '#' + x.id, title: x.name || x.id, job: agShort(x.job), team: t.name, model: x.model, budget: '', spent: 0, role: x.id });
  }
  A1.rows = a; T1.rows = g; A1._ix = T1._ix = null;
  const opts = (d, n) => { const f = fld(d, n); f.o = [...new Set(d.rows.map(r => r[n]).filter(Boolean))].sort((p, q) => p.localeCompare(q)); f.keys = Object.fromEntries(f.o.map(x => [x, x])); };
  opts(A1, 'team'); opts(A1, 'model'); opts(T1, 'category');
}

/* ---------- reading and writing ---------- */
async function agCall(method, path, body) {
  try { const r = await fetch(AG_ROUTE + path, { method, cache: 'no-store', credentials: 'same-origin', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }), d = await r.json(); return d && typeof d === 'object' ? d : { ok: false }; } catch { return { ok: false }; }
}
const agTake = r => { AG.bad = r.ok !== true; if (r.ok === true) AG.limits = r; };
function agSee() {
  const d = agHost('read'); if (d && typeof d === 'object') Object.assign(AG, { teams: Array.isArray(d.teams) ? d.teams : [], kaby: d.kaby || null, loaded: d.loaded === true, error: d.error || '' });
  const p = JSON.stringify([AG.teams, AG.kaby, AG.loaded, AG.error, AG.limits, AG.bad]); if (p === AG.print) return false; AG.print = p; agFill();
  if (S.page === 'doc' && S.name) { const r = rowOf(D(), S.name); if (r) S.draft = structuredClone(r); else { S.name = null; S.peek = false; } }
  return true;
}
/* never under a menu, nor under a word being typed */
const agDraw = () => { if (popAt || $('#dlg').open || document.activeElement?.matches?.('[data-agn]')) { AG.print = ''; return; } draw(); };
async function agRead() { const n = ++AG.asked, r = await agCall('GET', ''); if (n !== AG.asked || AG.busy) return; agTake(r); if (agSee()) agDraw(); }
async function agSet(body, said) {
  if (AG.busy) return false; AG.busy = true; let r; try { r = await agCall('POST', '/set', body); } finally { AG.busy = false; }
  AG.asked++; if (r.ok === true) { agTake(r); if (said) toast(said); } else toast(fe('Pas enregistré. Réessaie.', 'Not saved. Try again.')); agSee(); draw(); return r.ok === true;
}

/* ---------- what a click does ---------- */
const agOf = n => { const r = agRow(n); return r?.t; };
/* the words go in the message box of Kaby, over this page: read there, then sent by the person */
const agMake = (text, team) => { const skill = 'skill-ai-team-creator', t = (team ? fe('Crée une équipe d’agents IA. Son but : ', 'Create a team of AI agents. Its goal: ') : fe('Crée un agent IA, seul dans son équipe. Son travail : ', 'Create one AI agent, alone in its team. Its job: ')) + text; if (!kaby({ skill, text: t })) askKaby('/' + skill + ' ' + t); };
Object.assign(A, {
  agopen: n => { const r = agRow(n); if (r) agHost(r.kaby ? 'kaby' : 'open', r.kaby ? undefined : { key: r.t.key, role: r.role }); },
  agpause: n => { const t = agOf(n); if (!t) return; const on = agLim(t.id).paused === undefined; agSet({ id: t.id, paused: on }, on ? fe(`${t.name} est en pause.`, `${t.name} is paused.`) : fe(`${t.name} reprend le travail.`, `${t.name} is back at work.`)); },
  agall: () => { const n = AG.teams.filter(t => agLim(t.id).paused === undefined).length; dlg(fe('Tout mettre en pause', 'Pause All'), `<p>${fe(`Tes agents s’arrêtent tout de suite, même au milieu d’un travail (${n}). Kaby reste là pour toi.`, `Your agents stop at once, even in the middle of some work (${n}). Kaby stays with you.`)}</p>`, btnS('close', T('Cancel')) + btnS('agall2', fe('Tout mettre en pause', 'Pause all'), 'dark', 'pause'), 'sm'); },
  agall2: () => { A.close(); agSet({ all: 'pause' }, fe('Tous tes agents sont en pause.', 'All your agents are paused.')); },
  agwake: () => agSet({ all: 'resume' }, fe('Tes agents reprennent. Ceux que tu avais arrêtés un par un restent en pause.', 'Your agents are back at work. Those you had paused one by one stay paused.')),
  agfav: n => { const t = agOf(n); if (t) { agHost('fav', { key: t.key }); if (agSee()) draw(); } },
  agshare: n => { const t = agOf(n); if (t) agHost('share', { key: t.key }); }, agcopy: n => { const t = agOf(n); if (t) { agHost('clone', { key: t.key }); toast(fe('Copie en cours…', 'Making a copy…')); } }, agsave: n => { const t = agOf(n); if (t) agHost('export', { key: t.key }); },
  agmore: (n, el) => { const r = agRow(n), t = r?.t; if (!t) return; pop(el, mi('star', t.fav ? fe('Retirer des favoris', 'Remove from favourites') : fe('Mettre en favori', 'Add to favourites'), 'agfav:' + n) + mi('upload', fe('Partager', 'Share'), 'agshare:' + n) + mi('copy', T('Duplicate'), 'agcopy:' + n) + mi('download', fe('Enregistrer dans un fichier', 'Save as a file'), 'agsave:' + n), { w: 250, right: 1 }); },
  agnew: (kind = '') => dlg(S.dt === agT('agent_team').name && kind !== 'agent' ? fe('Nouvelle équipe', 'New Team') : fe('Nouvel agent IA', 'New AI Agent'), `<label class="fd"><span>${fe('Que doit-il faire ? Une phrase suffit.', 'What should it do? One sentence is enough.')}</span><textarea class="in" id="agsay" rows="3" maxlength="600" placeholder="${fe('Il répond aux questions des clients sur leurs commandes.', 'It answers customers’ questions about their orders.')}"></textarea></label><p class="agn">${fe('Kaby te pose les questions qui manquent, puis te montre l’agent avant de le créer. Il commence en pause : tu le lances quand tu es prêt.', 'Kaby asks what is missing, then shows you the agent before making it. It starts paused: you start it when you are ready.')}</p>`,
    btnS('agmarket', fe('Voir la Marketplace', 'See the Marketplace'), 'soft', 'store') + btnS('agnew2', fe('Créer avec Kaby', 'Create with Kaby'), 'dark', 'kaby-comment')),
  agnew2: () => { const text = $('#agsay')?.value.trim() || ''; if (!text) { $('#agsay')?.focus(); return 'keep'; } A.close(); agMake(text, S.dt === agT('agent_team').name); },
  agmarket: () => { if ($('#dlg').open) A.close(); agHost('market'); }, agvoice: () => agHost('voice'), aghow: () => agHost('help'), agrules: n => { const t = agOf(n); if (t) agHost('open', { key: t.key, page: 'Permissions' }); }, agretry: () => { agHost('reload'); agRead(); },
  agboss: (n, el) => { const t = agOf(n); if (!t) return; const m = agLim(t.id).manager; pop(el, mi('person', fe('Toi', 'You'), 'agboss1:' + n, { on: m === undefined }) + mi('pencil', fe('Quelqu’un d’autre…', 'Somebody else…'), 'agboss2:' + n, { on: typeof m === 'string' }) + '<hr>' + mi('pause', fe('Personne : il se met en pause', 'Nobody: it stops working'), 'agboss0:' + n, { on: m === null }), { w: 270 }); },
  agboss1: n => { const t = agOf(n); if (t) agSet({ id: t.id, manager: 'owner' }, fe('Tu en es responsable.', 'You are its manager.')); }, agboss0: n => { const t = agOf(n); if (t) agSet({ id: t.id, manager: null }, fe(`${t.name} n’a plus de responsable : il ne fait plus rien.`, `${t.name} has no manager any more: it does nothing.`)); },
  agboss2: n => { const t = agOf(n); if (!t) return; const m = agLim(t.id).manager; dlg(fe('Qui en est responsable ?', 'Who Is Its Manager?'), `<label class="fd"><span>${fe('Nom de la personne', 'Name of the person')}</span><input class="in" id="agwho" maxlength="80" value="${h(typeof m === 'string' ? m : '')}"></label><p class="agn">${fe('Cette personne en répond. Les demandes d’accord arrivent toujours ici, chez toi.', 'This person answers for it. The requests for a yes still arrive here, with you.')}</p>`, btnS('close', T('Cancel')) + btnS('agboss3:' + n, T('Save'), 'dark'), 'sm'); },
  agboss3: n => { const t = agOf(n), v = $('#agwho')?.value.trim() || ''; if (!t || !v) { $('#agwho')?.focus(); return 'keep'; } A.close(); agSet({ id: t.id, manager: v }, fe('Responsable enregistré.', 'Manager saved.')); },
});
document.addEventListener('change', e => {
  const n = e.target.dataset?.agn, t = n && agOf(n); if (!t) return; const s = e.target.value.replace(',', '.').replace(/[$\s]/g, ''), v = Number(s), l = agLim(t.id);
  if (s === '') { if (l.budget) { e.target.blur(); agSet({ id: t.id, budget: null }, fe('Plus de limite de budget.', 'No budget limit any more.')); } } else if (Number.isFinite(v) && v > 0) { e.target.blur(); agSet({ id: t.id, budget: { usd: v, then: l.budget?.then || 'stop' } }, fe('Budget enregistré.', 'Budget saved.')); } else { e.target.value = l.budget?.usd ?? ''; toast(fe('Écris un montant en dollars, ou laisse vide.', 'Write an amount in dollars, or leave it empty.')); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('[data-agn]')) e.target.blur(); });

/* ---------- how an agent looks ---------- */
/* the icon and the colour the person gave it (lucide nodes, handed over by the page around) */
const agIcon = (t, c) => { const n = t.look?.nodes; return !Array.isArray(n) ? '' : `<i class="fc1 agi ${c}" aria-hidden="true"${/^#[0-9a-f]{6}$/i.test(t.look.color || '') ? ` style="--ac:${t.look.color}"` : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${n.filter(x => Array.isArray(x) && /^[a-z]+$/.test(x[0])).map(([tag, at]) => `<${tag} ${Object.entries(at || {}).filter(([k]) => /^(d|c?[xy][12]?|r[xy]?|points|width|height)$/.test(k)).map(([k, v]) => `${k}="${h(v)}"`).join(' ')}/>`).join('')}</svg></i>`; };
const agFace = (r, c = '') => r.kaby && !AG.kaby?.pic ? `<i class="fc1 agk ${c}" aria-hidden="true">${ic('kaby-comment', c === 'xs' ? 14 : 19)}</i>` : r.kaby ? `<img class="fc1 agp ${c}" src="${h(AG.kaby.pic)}" alt="">` : r.t?.look && !r.role && !r.t.pic && agIcon(r.t, c) || (r.t?.pic && !r.role ? `<img class="fc1 agp ${c}" src="${h(r.t.pic)}" alt="">` : face(r.title, c));
const agGroup = t => `<span class="agg" aria-hidden="true">${t.members.slice(0, 4).map(x => face(x.name || x.id, 'xs')).join('')}${t.members.length > 4 ? `<small>+${t.members.length - 4}</small>` : ''}</span>`;
const agBadge = r => badge(D().key === 'agent_team' || r.members ? agT('agent_team') : agT('agent'), r.state), agUnder = r => r.kaby ? fe('Ton assistant, toujours là', 'Your assistant, always there') : r.team ? r.team : r.members ? [r.category, fe(`${r.members} agents`, `${r.members} agents`)].filter(Boolean).join(', ') : r.t.category || '';
const agSpent = r => { const l = agLim(r.t.id), b = l.budget?.usd; return agMoney(l.spent?.usd) + (b ? fe(' sur ', ' of ') + agMoney(b) : ''); };
const agTile = r => `<article class="agc" data-ag="${h(r.name)}"><header>${agFace(r)}<span><a href="#" data-a="${h(`openRec:${(r.members ? agT('agent_team') : agT('agent')).name}/${r.name}`)}">${h(r.title)}</a><small>${h(agUnder(r))}</small></span>${r.kaby ? '' : agBadge(r)}</header>${r.job ? `<p>${h(r.job)}</p>` : ''}<footer>${r.members ? agGroup(r.t) : `<small>${h(r.model || '')}</small>`}<span class="sp"></span>${r.t && !r.role && (agLim(r.t.id).spent?.usd > 0 || agLim(r.t.id).budget) ? `<small>${agSpent(r)}</small>` : ''}${r.t?.fav ? `<span class="ags" title="${fe('Favori', 'Favourite')}">${ic('star', 14)}</span>` : ''}</footer></article>`;
const agFlags = [['off', fe('À l’arrêt', 'Not working'), fe(/(a l[’' ])?arret(es?|s)?/, /not working|stopped/), r => !r.kaby && [agLab('paused'), agLab('nobody'), agLab('over')].includes(r.state), 9], ['fail', fe('Échec récent', 'Failed lately'), fe(/echecs?( recents?)?/, /fail(ed|ing|s)?( lately)?/), r => r.t?.failed > 0, 8]];
const agSmart = (tots) => ({ ex: fe('à l’arrêt', 'not working'), flags: agFlags, tots, lead: r => agFace(r) + two(h(r.title), h(r.job || agUnder(r))), show: { spent: (v, r) => r.t && !r.role && (v > 0 || agLim(r.t.id).budget) ? h(agSpent(r)) : '', budget: v => v === '' ? '' : agMoney(v) }, tile: agTile });
SMART.agent = agSmart([['n', fe('Agents', 'Agents'), l => numF(l.length)]]); SMART.agent_team = agSmart([['n', fe('Équipes', 'Teams'), l => numF(l.length)]]);

/* ---------- one agent, one team ---------- */
const AG_KINDS = { send: fe('envoyer ou publier', 'send or publish'), pay: fe('dépenser', 'spend money'), remove: fe('supprimer', 'delete'), change: fe('modifier une app', 'change an app'), files: fe('modifier des fichiers', 'change files'), commands: fe('lancer des commandes', 'run commands'), web: fe('aller sur le web', 'use the web'), screen: fe('utiliser l’écran', 'use the screen'), machine: fe('utiliser un ordinateur cloud', 'use a cloud computer') };
const agRules = l => { const of = m => Object.entries(l.rules || {}).filter(([k, v]) => v === m && AG_KINDS[k]).map(([k]) => AG_KINDS[k]), no = of('no'), ask = of('ask'); return [ask.length ? `<li>${ic('info', 15)}<span>${fe('Te demande avant de ', 'Asks you before it may ')}${h(ask.join(', '))}.</span></li>` : '', no.length ? `<li>${ic('ban', 15)}<span>${fe('Ne peut pas ', 'May not ')}${h(no.join(', '))}.</span></li>` : ''].join('') || `<li>${ic('check', 15)}<span>${fe('Pas de règle à lui : les questions habituelles du chat.', 'No rule of its own: the usual questions of the chat.')}</span></li>`; };
const agLine = (l, v) => `<div class="agl"><span>${l}</span><div>${v}</div></div>`;
function agPage(d, r) {
  if (r.kaby) return { bar: '', body: `<div class="agr"><header>${agFace(r)}<span><h2>${h(r.title)}</h2><small>${h(agUnder(r))}</small></span></header><p>${h(r.job)}</p><div>${btnS('agopen:kaby', fe('Ouvrir sa fiche complète', 'Open its full record'), 'dark', 'expand')}</div></div>` };
  const t = r.t, l = agLim(t.id), off = l.paused !== undefined, no = AG.limits === null, team = agT('agent_team').name;
  const why = l.paused !== undefined ? fe('En pause : il ne démarre rien et ne répond à personne.', 'Paused: it starts nothing and answers nobody.') : l.manager === null ? fe('Sans responsable humain, il ne fait rien. Choisis quelqu’un pour qu’il reprenne.', 'Without a human manager it does nothing. Choose somebody and it goes on.') : l.over ? fe('Son budget du mois est dépensé.', 'Its budget for the month is spent.') : '';
  const own = r.role ? `<p class="agn">${fe('Il suit la pause, les règles et le budget de son équipe, ', 'It follows the pause, the rules and the budget of its team, ')}<button class="lk" data-a="${h(`openRec:${team}/${t.key}`)}">${h(t.name)}</button>.</p>`
    : no ? `<p class="agn">${fe('Ses règles ne peuvent pas être lues pour l’instant.', 'Its rules cannot be read right now.')}</p>`
    : `<section class="ags1"><h3>${fe('Ce que tu décides', 'What You Decide')}</h3>${agLine(fe('Responsable', 'Manager'), `<button class="bt soft" data-a="agboss:${h(r.name)}" aria-haspopup="menu">${h(agBoss(l) || fe('Personne', 'Nobody'))}${ic('chevron-down', 14)}</button>`)}${agLine(fe('Budget du mois', 'Budget for the month'), `<input class="in" inputmode="decimal" data-agn="${h(r.name)}" data-k="agb" value="${l.budget?.usd ?? ''}" placeholder="${fe('Sans limite', 'No limit')}" aria-label="${fe('Budget du mois, en dollars', 'Budget for the month, in dollars')}"> <small>${fe('dollars, ', 'dollars, ')}${agMoney(l.spent?.usd)} ${fe('dépensés', 'spent')}</small>`)}${agLine(fe('Règles', 'Rules'), `<ul class="agu">${agRules(l)}</ul>${btnS('agrules:' + r.name, fe('Changer les règles', 'Change the rules'), 'soft', 'shield-check')}`)}</section>`;
  const many = agSolo(t) || r.role ? '' : `<section class="ags1"><h3>${fe('Ses agents', 'Its Agents')}</h3>${t.members.map(x => `<button class="agm" data-a="${h(`openRec:${agT('agent').name}/${t.key}#${x.id}`)}">${face(x.name || x.id, 'xs')}<span>${h(x.name || x.id)}<small>${h(x.model || agAny)}</small></span>${ic('chevron-right', 15)}</button>`).join('')}</section>`;
  return { bar: '', body: `<div class="agr"><header>${agFace(r)}<span><h2>${h(r.title)}</h2><small>${h(agUnder(r))}</small></span>${agBadge(r)}</header>${why || t.failed ? `<p class="agw">${ic('info', 16)}<span>${why || fe('Un de ses agents n’a pas pu joindre son modèle la dernière fois. Ouvre la fiche complète, page Membres.', 'One of its agents could not reach its model last time. Open the full record, Members page.')}</span></p>` : ''}${r.job ? `<p>${h(r.role ? r.job : t.mission || r.job)}</p>` : ''}
    <div class="agb">${btnS('agopen:' + r.name, fe('Ouvrir la fiche complète', 'Open the full record'), 'dark', 'expand')}${r.role || no ? '' : btnS('agpause:' + r.name, off ? fe('Relancer', 'Start again') : fe('Mettre en pause', 'Pause'), 'soft', off ? 'play' : 'pause')}${r.role ? '' : `<button class="ib" data-a="agmore:${h(r.name)}" aria-haspopup="menu" aria-label="${fe('Autres actions', 'More actions')}">${ic('ellipsis')}</button>`}</div>${own}${many}</div>` };
}
PARTS.page = { ...PARTS.page, agent: agPage, agent_team: agPage };

/* ---------- the page ---------- */
function agTidy() {
  const m = $('#main'), doc = S.page === 'doc', off = l => l.forEach(q => $$(q, m).forEach(x => x.remove())); document.body.dataset.t = doc ? D().key : S.page; if (!KCHAT) $('#side [data-a=brush]')?.remove();
  const bar = $('.hd:not(.fm) .sp', m), all = AG.teams.length > 0 && AG.teams.some(t => agLim(t.id).paused?.all === true);
  if (bar && AG.limits && AG.teams.length && (!doc || !S.name || S.peek)) bar.insertAdjacentHTML('afterend', all ? btnS('agwake', fe('Tout relancer', 'Start all again'), 'soft', 'play') : btnS('agall', fe('Tout mettre en pause', 'Pause all'), 'soft', 'pause'));
  if (AG.limits?.broken || AG.bad) { const x = AG.limits?.broken ? fe('Le fichier des règles est illisible : tes agents ne font rien tant qu’il n’est pas réparé.', 'The file of the rules cannot be read: your agents do nothing until it is repaired.') : fe('Les règles et les dépenses n’ont pas pu être lues.', 'The rules and the spending could not be read.'); (doc ? $('#body', m) : $('.ho', m))?.insertAdjacentHTML(doc ? 'beforebegin' : 'afterbegin', `<div class="agx" role="alert">${ic('triangle-alert', 17)}<span>${x}</span>${btnS('agretry', T('Try again'))}</div>`); }
  if (doc) $$('.hd:not(.fm) .split', m).forEach(x => { x.outerHTML = btnS('agnew', D().key === 'agent_team' ? fe('Nouvelle équipe', 'New team') : fe('Nouvel agent', 'New agent'), 'dark', 'plus'); });
  if (!doc) return; off(['.lr time', '.hd:not(.fm) [data-a=more]', '.fm [data-a=save]', '[data-a=moreF]', '.lh .cb input', '.lr .cb input', '.lh .hb', '.lr .hb', '.lr .cm', '.lr .m>i', '.em [data-a=add]']);
  
  const e = $('.em p', m); if (e && !vst().flt.length) e.textContent = AG.error && !AG.loaded ? fe('Tes agents n’ont pas pu être lus.', 'Your agents could not be read.') : D().key === 'agent' ? fe('Pas encore d’agent. Dis à Kaby ce qu’il te faut.', 'No agent yet. Tell Kaby what you need.') : fe('Pas encore d’équipe. Une équipe réunit plusieurs agents pour un même but.', 'No team yet. A team brings several agents together for one goal.');
}
function agHome() {
  const a = agT('agent'), t = agT('agent_team'), sum = () => AG.teams.reduce((n, x) => n + (agLim(x.id).spent?.usd || 0), 0);
  Object.assign(PANELS, {
    aga: figure('agent', a.plural, l => numF(l.length), () => fe('avec Kaby', 'with Kaby'), []), agt: figure('agent_team', t.plural, l => numF(l.length), () => '', []),
    ago: figure('agent', fe('À l’arrêt', 'Not working'), l => numF(l.filter(agFlags[0][3]).length), () => fe('pause, budget ou responsable', 'pause, budget or manager'), [['!off', 'flag', '']]), agd: figure('agent', fe('Dépensé ce mois-ci', 'Spent this month'), () => agMoney(sum()), () => fe('modèles au prix connu', 'models with a known price'), []),
    agl: [fe('Qui dépense le plus', 'Who Spends the Most'), 2, () => { const l = AG.teams.filter(x => agLim(x.id).spent?.usd > 0).sort((x, y) => agLim(y.id).spent.usd - agLim(x.id).spent.usd).slice(0, 6); return l.length ? lines(l.map(x => { const r = agRow(x.key), d = agSolo(x) ? a : t; return lineB(d, r, agFace(r), r.title, h(agUnder(r)), agSpent(r)); })) : `<p class="hint">${fe('Rien de dépensé ce mois-ci.', 'Nothing spent this month.')}</p>`; }, ['agent']],
    agz: [fe('À regarder', 'To Look At'), 2, () => { const l = [...a.rows, ...t.rows].filter(r => r.t && !r.role && ![agLab('ready'), agLab('live')].includes(r.state)).slice(0, 6); return l.length ? lines(l.map(r => lineB(r.members ? t : a, r, agFace(r), r.title, h(agUnder(r)), badge(a, r.state)))) : `<p class="hint">${fe('Tout va bien.', 'All is well.')}</p>`; }, ['agent']],
  });
  stdBoard = () => ['aga', 'agt', 'ago', 'agd', 'agz', 'agl'].map(k => panelOf(k));
}
window.KB_START = async () => {
  document.documentElement.lang = LANG; document.title = APP.name; watchDocTheme(); $('#main').innerHTML = `<div class="em" role="status"><p>${fe('Lecture de tes agents…', 'Reading your agents…')}</p></div>`;
  sync = () => {}; remember = () => {}; watch = async () => {}; aboutRow = async () => {}; saveLayout = async () => {}; saveCols = async () => {}; cRead = async () => true; bulk = () => { S.sel.clear(); draw(); };
  AG_TABLES.forEach(o => { const d = tableOf({ ...o, views: [] }); d.grp0 = ''; d.std0 = []; DT[d.name] = BYKEY[d.key] = d; d.off = ['dashboard', 'kanban']; d.dview = 'gallery'; d.sort0 = 'title'; vf(d).forEach(f => { f.ro = true; }); V[d.name] = { flt: [], sort: 'title', dir: 1 }; });
  const a = agT('agent'), t = agT('agent_team'); KEPT.pins = { agent: ['state', 'team', '#look', '#sort'], agent_team: ['state', 'category', '#look', '#sort'], ...KEPT.pins }; VIEWS.gallery = [fe('Cartes', 'Cards'), 'layout-grid'];
  S.app = APP.name; S.dt = a.name; APPS[S.app] = { icon: APP.icon, color: APP.color, side: side([[fe('Accueil', 'Home'), 'house', 'home'], [a.plural, a.icon, a.name], [t.plural, t.icon, t.name], ['Marketplace', 'store', 'agmarket'], [fe('Comment ça marche', 'How It Works'), 'info', 'aghow']]) }; stdSide[S.app] = JSON.stringify(APPS[S.app].side);
  agHome();
  const nav0 = A.nav; A.nav = x => x === 'agmarket' || x === 'aghow' ? A[x]() : nav0(x);
  /* Kaby is the default agent: always first, whatever the order */
  const rows0 = rows; rows = (...x) => { const l = rows0(...x), i = l.findIndex(r => r.kaby); if (i > 0) l.unshift(...l.splice(i, 1)); return l; };
  const draw0 = draw; draw = () => { draw0(); agTidy(); };
  A.refresh = async () => { agHost('reload'); await agRead(); draw(); toast(fe('À jour', 'Up to date')); }; A.retry = () => location.reload(); A.add = () => A.agnew(); A.save = A.act = A.del1 = A.rename = A.dup = A.kadd = () => false;
  A.dset = A.editSide = A.quick = A.cols = A.imp = () => toast(fe('Cette page garde sa forme', 'This page keeps its shape')); A.appmenu = (_, el) => { el.classList.add('up'); pop(el, mi('phone', fe('Un porte-parole au téléphone', 'A spokesperson on the phone'), 'agvoice') + '<hr>' + mi('grid-2x2', T('All apps'), 'apps'), { w: 260 }); };
  if (!KCHAT) A.brush = () => {};
  agTake(await agCall('GET', '')); agSee(); go({ dt: QS.get('at') === 'teams' ? t.name : a.name, view: 'gallery' });
  let n = 0; setInterval(() => { if (document.visibilityState === 'hidden' || AG.busy) return; if (++n % 30 === 0 && KW.open) agHost('reload'); if (n % 5 === 0) agRead(); else if (agSee()) agDraw(); }, 1000);
  addEventListener('focus', () => { agHost('reload'); agRead(); });
};
