/* kybernos-db screens: « AI Agents » and « Teams », on the same engine as the other apps. agents.html loads it before comment.js, which starts the page through KB_START.
   No app holds these rows: an agent stays a `kyber.yml` of this computer. The page around (kybernos-plugin, `__KB_AGENTS__`) gives them, already read, and does what it already knew how to do: open the full record,
   share, copy, export, the marketplace, a chat with Kaby to make a new one. What the person lets an agent do comes from kybernos-cloud (`/kybernos-cloud/agent-limits`), and a click here writes it there, nowhere else.
   A `kyber.yml` with one role is an agent; with several it is a team, and each of its members is an agent too. A member follows the pause, the rules and the budget of its team. */
const fe = (fr, en) => LANG === 'fr' ? fr : en;
const AG_ROUTE = '/kybernos-cloud/agent-limits';
/* the K of Kaby, on this app (kybernos-mobile, phone/kaby-icon.svg) */
ICONS['kaby-comment'] = '<g transform="translate(3.1 2) scale(.555)" stroke="none"><g fill="currentColor"><path d="M0 0h13v36H0z"/><path d="M21 0h10L13 28.3V12.6zM13 22l9 14h10.500L20.300 16.800H13z"/></g><g fill="#f2372a"><circle cx="6.5" cy="7.5" r="3.4"/><circle cx="6.5" cy="18" r="3.4"/><circle cx="6.5" cy="28.5" r="3.4"/></g></g>';
const AG = { asks: [], facts: {}, tab: 'over', of: '', edit: '', kind: 'all', teams: [], kaby: null, loaded: false, error: '', limits: null, bad: false, busy: false, print: '', asked: 0, installing: '', cloud: null, cloudRead: false };
const agHost = (op, arg) => { const f = host('__KB_AGENTS__'); try { return f ? f(op, arg) : undefined; } catch { return undefined; } };
const AG_STATE = [['ready', fe('Prêt', 'Ready'), 'green'], ['live', fe('Au travail', 'Working'), 'green'], ['over', fe('Budget dépensé', 'Budget spent'), 'orange'], ['nobody', fe('Sans responsable', 'No manager'), 'red'], ['paused', fe('En pause', 'Paused'), 'gray']];
const agOpts = () => AG_STATE.map(([key, label, color]) => ({ key, label, color })), agLab = k => AG_STATE.find(x => x[0] === k)[1];
const agF = (key, label, type = 'text', more) => ({ key, label, type, ...more });
LAY.agent = { en: 'AI Agent', fr: 'Agent IA', plural: ['AI Agents', 'Agents IA'], icon: 'users', status: 'state', view: 'gallery', page: true, main: [['title']], secs: [], cols: ['state', 'team', 'model', 'spent'], std: ['title'], sort: 'title' };
LAY.agent_team = { en: 'Team', fr: 'Équipe', plural: ['Teams', 'Équipes'], icon: 'layers', status: 'state', view: 'gallery', page: true, main: [['title']], secs: [], cols: ['state', 'category', 'members', 'spent'], std: ['title'], sort: 'title' };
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
async function agCall(method, path, body, route = AG_ROUTE) {
  try { const r = await fetch(route + path, { method, cache: 'no-store', credentials: 'same-origin', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }), d = await r.json(); return d && typeof d === 'object' ? d : { ok: false }; } catch { return { ok: false }; }
}
const agTake = r => { AG.bad = r.ok !== true; if (r.ok === true) AG.limits = r; };
function agSee() {
  const d = agHost('read'); if (d && typeof d === 'object') Object.assign(AG, { teams: Array.isArray(d.teams) ? d.teams : [], kaby: d.kaby || null, loaded: d.loaded === true, error: d.error || '' });
  const p = JSON.stringify([AG.teams, AG.kaby, AG.loaded, AG.error, AG.limits, AG.bad, AG.asks, AG.installing, AG.cloud]); if (p === AG.print) return false; AG.print = p; agFill();
  if (S.page === 'doc' && S.name) { const r = rowOf(D(), S.name); if (r) S.draft = structuredClone(r); else { S.name = null; S.peek = false; } }
  return true;
}
/* never under a menu, nor under a word being typed */
const agDraw = () => { if (popAt || $('#dlg').open || document.activeElement?.matches?.('#main :is(input,textarea,select)')) { AG.print = ''; return; } draw(); };
/* after a saving: at once, except under another word already being typed */
const agSaved = () => document.activeElement?.matches?.('#main :is(input,textarea)') ? agDraw() : draw();
/* the requests that wait for a yes, as « To approve » reads them: counted here, answered there */
async function agAsks() { const r = await agCall('GET', '', null, '/kybernos-cloud/approvals'); if (r.ok === true && Array.isArray(r.items)) AG.asks = r.items.filter(i => i.leavesAt === undefined).map(i => ({ key: i.key, title: agSay(i.title) || agSay(i.module), who: i.agent === null || i.agent === undefined || i.agent === 'main' ? 'kaby' : String(i.agent), until: Number.isFinite(i.expiresAt) ? i.expiresAt : 0 })); }
const agSay = v => typeof v === 'string' ? v : v && typeof v === 'object' ? String(v[LANG] ?? v.en ?? '') : '';
/* what an agent did, read when its record opens: the figures of the sheet of the core, and the lessons kept for it */
async function agFacts(t) {
  const f = AG.facts[t.id]; if (f && Date.now() - f.at < 60000) return; AG.facts[t.id] = { ...f, at: Date.now() };
  const [a, b, c] = await Promise.all([1, 0, 2].map(async n => { try { return n === 2 ? await agCall('GET', '?limit=50&kyber=' + encodeURIComponent(t.id), null, '/kybernos-memory/lessons') : await agHost('insight', { key: t.key, days: n ? 30 : 7 }); } catch { return null; } }));
  AG.facts[t.id] = { at: Date.now(), month: a?.ok === true ? a : null, week: b?.ok === true ? b : null, learned: c?.ok === true ? c.lessons || c.items || [] : null, read: true }; if (S.page === 'doc' && S.name && agRow(S.name)?.t?.id === t.id) agDraw();
}
async function agRead() { const n = ++AG.asked, [r] = await Promise.all([agCall('GET', ''), agAsks()]); if (n !== AG.asked || AG.busy) return; agTake(r); if (agSee()) agDraw(); }
async function agSet(body, said) {
  if (AG.busy) return false; AG.busy = true; let r; try { r = await agCall('POST', '/set', body); } finally { AG.busy = false; }
  AG.asked++; if (r.ok === true) { agTake(r); if (said) toast(said); } else toast(fe('Pas enregistré. Réessaie.', 'Not saved. Try again.')); agSee(); draw(); return r.ok === true;
}

/* ---------- what a click does ---------- */
const agOf = n => { const r = agRow(n); return r?.t; };
/* the words go in the message box of Kaby, over this page: read there, then sent by the person */
const agMake = (text, team) => { const skill = 'skill-ai-team-creator', t = (team ? fe('Crée une équipe d’agents IA. Son but : ', 'Create a team of AI agents. Its goal: ') : fe('Crée un agent IA, seul dans son équipe. Son travail : ', 'Create one AI agent, alone in its team. Its job: ')) + text; if (!kaby({ skill, text: t })) askKaby('/' + skill + ' ' + t); };
Object.assign(A, {
  agtab: k => { AG.tab = k; AG.edit = ''; draw(); $('#main').scrollTop = 0; }, agappr: () => { if (!agHost('approvals')) toast(fe('Ouvre « À valider » dans le menu de Kybernos.', 'Open “To approve” in the menu of Kybernos.')); }, agkaby: t => { if (!kaby({ text: t })) askKaby(t); },
  agchat: n => { const t = agOf(n); if (t) agHost('chat', { key: t.key }); }, agcall: n => { const r = agRow(n); if (r?.t && !agHost('call', { key: r.t.key, role: r.role, name: r.title })) toast(fe('Les appels ne sont pas installés ici.', 'Calls are not installed here.')); },
  agedit: k => { AG.edit = k; draw(); const e = $('[data-agf]'); if (e) { e.focus(); e.select?.(); } }, agkind: k => { AG.kind = k; draw(); }, agtpl: id => { const x = agMkt().find(y => y.id === id); if (x) dlg(h(x.name), agTplBody(x), btnS('close', T('Close')) + (x.installed ? '' : btnS('aginst:' + id, fe('Installer', 'Install'), 'dark', 'download'))); }, aginst: id => agInstallBuiltin(id), agcloudinst: slug => agCloudInstall(slug), agcloudretry: () => agCloud(1),
  agbud: n => { const t = agOf(n); if (t) { AG.tab = 'rights'; draw(); $('[data-agn]')?.focus(); } }, agmem: (a, el) => { const r = agRow(a); if (r) pop(el, mi('user', fe('Ouvrir sa fiche', 'Open its page'), `openRec:${agT('agent').name}/${a}`) + mi('file', fe('Changer ses instructions', 'Change its instructions'), `agto:mem|${a}`) + mi('gauge', fe('Changer son modèle', 'Change its model'), `agto:cap|${a}`), { w: 260, right: 1 }); },
  agopen: n => { const r = agRow(n); if (r) agHost(r.kaby ? 'kaby' : 'open', r.kaby ? undefined : { key: r.t.key, role: r.role }); },
  agpause: n => { const t = agOf(n); if (!t) return; const on = agLim(t.id).paused === undefined; agSet({ id: t.id, paused: on }, on ? fe(`${t.name} est en pause.`, `${t.name} is paused.`) : fe(`${t.name} reprend le travail.`, `${t.name} is back at work.`)); },
  agall: () => { const n = AG.teams.filter(t => agLim(t.id).paused === undefined).length; dlg(fe('Tout mettre en pause', 'Pause All'), `<p>${fe(`Tes agents s’arrêtent tout de suite, même au milieu d’un travail (${n}). Kaby reste là pour toi.`, `Your agents stop at once, even in the middle of some work (${n}). Kaby stays with you.`)}</p>`, btnS('close', T('Cancel')) + btnS('agall2', fe('Tout mettre en pause', 'Pause all'), 'dark', 'pause'), 'sm'); },
  agall2: () => { A.close(); agSet({ all: 'pause' }, fe('Tous tes agents sont en pause.', 'All your agents are paused.')); },
  agwake: () => agSet({ all: 'resume' }, fe('Tes agents reprennent. Ceux que tu avais arrêtés un par un restent en pause.', 'Your agents are back at work. Those you had paused one by one stay paused.')),
  agfav: n => { const t = agOf(n); if (t) { agHost('fav', { key: t.key }); if (agSee()) draw(); } },
  agshare: n => { const t = agOf(n); if (t) agHost('share', { key: t.key }); }, agcopy: n => { const t = agOf(n); if (t) { agHost('clone', { key: t.key }); toast(fe('Copie en cours…', 'Making a copy…')); } }, agsave: n => { const t = agOf(n); if (t) agHost('export', { key: t.key }); },
  agmore: (n, el) => { const r = agRow(n), t = r?.t; if (!t) return; pop(el, mi('star', t.fav ? fe('Retirer des favoris', 'Remove from favourites') : fe('Mettre en favori', 'Add to favourites'), 'agfav:' + n) + mi('upload', fe('Partager', 'Share'), 'agshare:' + n) + mi('copy', T('Duplicate'), 'agcopy:' + n) + mi('download', fe('Enregistrer dans un fichier', 'Save as a file'), 'agsave:' + n) + '<hr>' + mi(agLim(t.id).paused === undefined ? 'pause' : 'play', agLim(t.id).paused === undefined ? fe('Mettre en pause', 'Pause') : fe('Relancer', 'Start again'), 'agpause:' + n) + mi('expand', fe('Ancienne fiche', 'Previous record'), 'agopen:' + n), { w: 250, right: 1 }); },
  agnew: (kind = '') => (AG.make = kind || (S.dt === agT('agent_team').name && S.page === 'doc' ? 'team' : 'agent'), dlg(AG.make === 'team' ? fe('Nouvelle équipe', 'New Team') : fe('Nouvel agent IA', 'New AI Agent'), `<label class="fd"><span>${fe('Que doit-il faire ? Une phrase suffit.', 'What should it do? One sentence is enough.')}</span><textarea class="in" id="agsay" rows="3" maxlength="600" placeholder="${fe('Il répond aux questions des clients sur leurs commandes.', 'It answers customers’ questions about their orders.')}"></textarea></label><p class="agn">${fe('Kaby te pose les questions qui manquent, puis te montre l’agent avant de le créer. Il commence en pause : tu le lances quand tu es prêt.', 'Kaby asks what is missing, then shows you the agent before making it. It starts paused: you start it when you are ready.')}</p>`,
    btnS('agmarket', fe('Voir la Marketplace', 'See the Marketplace'), 'soft', 'store') + btnS('agnew2', fe('Créer avec Kaby', 'Create with Kaby'), 'dark', 'kaby-comment'))),
  agnew2: () => { const text = $('#agsay')?.value.trim() || ''; if (!text) { $('#agsay')?.focus(); return 'keep'; } A.close(); agMake(text, AG.make === 'team'); },
  agmarket: () => { if ($('#dlg').open) A.close(); go({ page: 'market' }); }, agvoice: () => agHost('voice'), aghow: () => agHost('help'), agretry: () => { agHost('reload'); agRead(); },
  agboss: (n, el) => { const t = agOf(n); if (!t) return; const m = agLim(t.id).manager; pop(el, mi('person', fe('Toi', 'You'), 'agboss1:' + n, { on: m === undefined }) + mi('pencil', fe('Quelqu’un d’autre…', 'Somebody else…'), 'agboss2:' + n, { on: typeof m === 'string' }) + '<hr>' + mi('pause', fe('Personne : il se met en pause', 'Nobody: it stops working'), 'agboss0:' + n, { on: m === null }), { w: 270 }); },
  agboss1: n => { const t = agOf(n); if (t) agSet({ id: t.id, manager: 'owner' }, fe('Tu en es responsable.', 'You are its manager.')); }, agboss0: n => { const t = agOf(n); if (t) agSet({ id: t.id, manager: null }, fe(`${t.name} n’a plus de responsable : il ne fait plus rien.`, `${t.name} has no manager any more: it does nothing.`)); },
  agboss2: n => { const t = agOf(n); if (!t) return; const m = agLim(t.id).manager; dlg(fe('Qui en est responsable ?', 'Who Is Its Manager?'), `<label class="fd"><span>${fe('Nom de la personne', 'Name of the person')}</span><input class="in" id="agwho" maxlength="80" value="${h(typeof m === 'string' ? m : '')}"></label><p class="agn">${fe('Cette personne en répond. Les demandes d’accord arrivent toujours ici, chez toi.', 'This person answers for it. The requests for a yes still arrive here, with you.')}</p>`, btnS('close', T('Cancel')) + btnS('agboss3:' + n, T('Save'), 'dark'), 'sm'); },
  agboss3: n => { const t = agOf(n), v = $('#agwho')?.value.trim() || ''; if (!t || !v) { $('#agwho')?.focus(); return 'keep'; } A.close(); agSet({ id: t.id, manager: v }, fe('Responsable enregistré.', 'Manager saved.')); },
});
document.addEventListener('change', e => {
  const n = e.target.dataset?.agn, t = n && agOf(n); if (!t) return; const s = e.target.value.replace(',', '.').replace(/[$\s]/g, ''), v = Number(s), l = agLim(t.id);
  if (s === '') { if (l.budget) { e.target.blur(); agSet({ id: t.id, budget: null }, fe('Plus de limite de budget.', 'No budget limit any more.')); } } else if (Number.isFinite(v) && v > 0) { e.target.blur(); agSet({ id: t.id, budget: { usd: v, then: l.budget?.then || 'stop' } }, fe('Budget enregistré.', 'Budget saved.')); } else { e.target.value = l.budget?.usd ?? ''; toast(fe('Écris un montant en dollars, ou laisse vide.', 'Write an amount in dollars, or leave it empty.')); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('[data-agn],input[data-agf]')) e.target.blur(); if (e.key === 'Escape' && e.target.matches?.('[data-agf]')) { e.target.value = e.target.dataset.was; e.target.blur(); } });
/* a rule: one underlined word, written at once */
document.addEventListener('change', e => {
  const k = e.target.dataset?.agr, r = k && agRow(S.name), t = r?.t; if (!t) return; const v = e.target.value; e.target.blur();
  if (k.startsWith('tool:')) return agSet({ id: t.id, tool: k.slice(5), blocked: v === 'no' }, fe('Règle enregistrée', 'Rule saved'));
  if (k === 'then') { const b = agLim(t.id).budget; if (b) agSet({ id: t.id, budget: { ...b, then: v } }, fe('Enregistré', 'Saved')); } else agSet({ id: t.id, rules: { [k]: v } }, fe('Règle enregistrée', 'Rule saved'));
});
/* a name, a mission, a category: changed where it is read, saved when you click elsewhere */
const agKeep = async e => { if (agRow(S.name)?.role) return aeName(e);
  const f = e.target.dataset?.agf, r = f && agRow(S.name); if (!r?.t) return; const was = e.target.dataset.was, v = e.target.value.trim(), same = v === was; AG.edit = ''; if (same || f === 'name' && !v) return void setTimeout(draw, 0);
  const ok = await agHost('save', { key: r.t.key, [f]: v }) === true; if (ok) r.t[f] = v; toast(ok ? fe('Enregistré', 'Saved') : fe('Pas enregistré. Réessaie.', 'Not saved. Try again.')); AG.print = ''; agSee(); agSaved();
};
document.addEventListener('focusout', e => { if (e.target.matches?.('[data-agf]') && !e.target.matches('select')) agKeep(e); });
document.addEventListener('change', e => { if (e.target.matches?.('select[data-agf]')) agKeep(e); if (e.target.id === 'agnav') A.agtab(e.target.value); });

/* ---------- how an agent looks ---------- */
const agBox = (c, inside, color, more = '') => `<i class="mav ${c}" aria-hidden="true"${/^#[0-9a-f]{6}$/i.test(color || '') ? ` style="--c:${color}"` : ''}${more}>${inside}</i>`;
/* the icon and the colour the person gave it (lucide nodes, handed over by the page around) */
const agIcon = look => { const n = look?.nodes; return !Array.isArray(n) ? '' : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${n.filter(x => Array.isArray(x) && /^[a-z]+$/.test(x[0])).map(([tag, at]) => `<${tag} ${Object.entries(at || {}).filter(([k]) => /^(d|c?[xy][12]?|r[xy]?|points|width|height)$/.test(k)).map(([k, v]) => `${k}="${h(v)}"`).join(' ')}/>`).join('')}</svg>`; };
/* an agent without a picture has a drawn face, always the same one: [skin, hair, cut, clothes] */
const AG_FACES = [['#f0c9a8', '#3b2a22', 'long', '#1971c2'], ['#8d5a3b', '#1c1512', 'short', '#9042ab'], ['#f3d3b8', '#b5532a', 'bun', '#c2255c'], ['#d9a57c', '#22201f', 'beard', '#0b7f75'], ['#6b4430', '#15100e', 'curly', '#d9480f'], ['#efcdb2', '#8b8b90', 'glasses', '#2b8a3e'], ['#c98f66', '#4a2c1a', 'curly', '#a8620a'], ['#f2d0b4', '#d8b25a', 'long', '#5f6b7a']];
const AG_HAIR = { long: ['<path d="M15 60V28a17 17 0 0 1 34 0v32z"/>', '<path d="M19 27c3-9 23-11 26 1-9 1-15-2-17-6-1 3-4 5-9 5z"/>'], short: ['', '<path d="M18 27c-2-17 30-17 28 0-3-6-7-7-14-7s-11 1-14 7z"/>'], bun: ['<circle cx="32" cy="9" r="7"/><path d="M17 34V26a15 15 0 0 1 30 0v8z"/>', '<path d="M18 27c1-15 27-15 28 0-6-7-22-7-28 0z"/>'], curly: ['<circle cx="20" cy="20" r="8"/><circle cx="44" cy="20" r="8"/><circle cx="26" cy="14" r="8"/><circle cx="38" cy="14" r="8"/><circle cx="17" cy="29" r="6"/><circle cx="47" cy="29" r="6"/>', '<path d="M19 26c2-9 24-9 26 0-7-5-19-5-26 0z"/>'], beard: ['', '<path d="M18 27c-2-17 30-17 28 0-4-6-8-7-14-7s-10 1-14 7zM18.500 33c1 16 26 16 27 0-2 4-6 5-13.500 5s-11.500-1-13.500-5z"/>'], glasses: ['', '<path d="M18 27c-1-16 29-17 28 0-5-7-10-6-17-8-3 4-7 4-11 8z"/>'] };
const agFaceN = i => { const [skin, hair, cut, wear] = AG_FACES[i % AG_FACES.length], [a, b] = AG_HAIR[cut]; return `<svg class="mfc" viewBox="0 0 64 64"><rect width="64" height="64" fill="${wear}" opacity=".28"/><g fill="${hair}">${a}</g><path d="M8 66c1-13 11-17 24-17s23 4 24 17z" fill="${wear}"/><path d="M26 40h12v9c0 5-12 5-12 0z" fill="${skin}"/><path d="M26 44c3 4 9 4 12 0v3c-3 3-9 3-12 0z" opacity=".12"/><ellipse cx="32" cy="30" rx="13.500" ry="16" fill="${skin}"/><g fill="${hair}">${b}</g><g fill="#241d1a"><circle cx="26.500" cy="30" r="1.700"/><circle cx="37.500" cy="30" r="1.700"/></g>${cut === 'glasses' ? '<g fill="none" stroke="#33363d" stroke-width="1.300"><circle cx="26.500" cy="30" r="4.600"/><circle cx="37.500" cy="30" r="4.600"/><path d="M31 30h2"/></g>' : ''}<path d="M27.500 38c2.500 2.600 6.500 2.600 9 0" fill="none" stroke="${cut === 'beard' ? '#f4dccb' : '#7a3b2c'}" stroke-width="1.600" stroke-linecap="round"/></svg>`; };
/* `at`: its place in its team, so that two members never have the same face */
const agDrawn = (id, at = 0) => { let n = 2166136261; for (const c of String(id)) n = Math.imul(n ^ c.codePointAt(0), 16777619) >>> 0; return agFaceN(((n ^ n >>> 15) >>> 0) % 8 + at); };
const agImg = src => `<img src="${h(src)}" alt="">`, agOne = (t, m, c = '') => agBox('mpf mpp ' + c, m?.pic ? agImg(m.pic) : agDrawn(t?.id || '', Math.max(0, (t?.members || []).indexOf(m))));
const agFace = (r, c = '') => r.kaby ? agBox(c, AG.kaby?.pic ? agImg(AG.kaby.pic) : ic('kaby-comment', c === 'lg' ? 40 : c === 'sm' ? 18 : 23), '', ' data-kab') : r.role ? agOne(r.t, r.t.members.find(x => x.id === r.role), c) : !r.members ? r.t.pic ? agBox('mpf mpp ' + c, agImg(r.t.pic)) : agOne(r.t, r.t.members[0], c) : agTeamPic(r.t, c);
const agTeamPic = (t, c = '') => t.pic ? agBox('mpp ' + c, agImg(t.pic)) : t.look?.own !== false && agIcon(t.look) ? agBox(c, agIcon(t.look), t.look.color) : agBox('mgp ' + c, t.members.slice(0, 3).map((x, i) => x.pic ? agImg(x.pic) : agDrawn(t.id, i)).join(''), t.look?.color);
const agGroup = t => `<i class="mfs" role="img" aria-label="${h(t.members.map(x => x.name || x.id).join(', '))}">${t.members.slice(0, 5).map(x => agOne(t, x, 'sm')).join('')}${t.members.length > 5 ? `<small>+${t.members.length - 5}</small>` : ''}</i>`;
const agTab = r => r.members ? agT('agent_team') : agT('agent'), agOpens = r => h(`openRec:${agTab(r).name}/${r.name}`), agBadge = r => badge(agTab(r), r.state);
const agAskOf = r => AG.asks.filter(q => r.kaby ? q.who === 'kaby' : !r.role && (q.who === r.t.id || norm(q.who) === norm(r.t.name)));
const agUnder = r => r.kaby ? fe('Ton assistant, toujours là', 'Your assistant, always there') : r.members ? [r.category, r.t.tags.length && '#' + r.t.tags.join(' #')].filter(Boolean).join(' · ') : r.role ? r.t.name : r.t.tags.length ? '#' + r.t.tags.join(' #') : '';
const agSpent = r => { const l = agLim(r.t.id), b = l.budget?.usd; return agMoney(l.spent?.usd) + (b ? fe(' sur ', ' of ') + agMoney(b) : ''); };
const agBud = (r, big = 0) => { const l = agLim(r.t.id), b = l.budget?.usd, n = b ? Math.min(100, (l.spent?.usd || 0) / b * 100) : 0; return `<div class="mbu${big ? ' big' : ''}${b && n >= 100 ? ' bad' : ''}"><span>${agSpent(r)}</span>${b ? `<i><u style="width:${n.toFixed(0)}%"></u></i>` : ''}</div>`; };
const agIB = (a, i, l, on, more = '') => `<button class="ib${on ? ' on' : ''}" data-a="${h(a)}" aria-label="${h(l)}"${more}>${ic(i, 16)}</button>`;
const agTile = r => {
  const q = agAskOf(r).length, st = Object.values(AG_STATE).find(x => x[1] === r.state)?.[0], boss = r.t && !r.members ? agBoss(agLim(r.t.id)) : '';
  return `<article class="mag" data-ag="${h(r.name)}" data-a="${agOpens(r)}"><header>${agFace(r)}<span class="sp"></span>${st === 'live' ? `<em class="mlv">${fe('Au travail', 'Working')}</em>` : ''}${r.t && !r.role ? agIB('agfav:' + r.name, 'star', fe('Favori', 'Favourite'), r.t.fav, ` aria-pressed="${r.t.fav === true}"`) + agIB('agmore:' + r.name, 'ellipsis', fe('Autres actions', 'More actions'), 0, ' aria-haspopup="menu"') : ''}</header>
    <a href="#" data-a="${agOpens(r)}">${h(r.title)}</a><small>${h(r.role ? '' : agUnder(r))}${r.t && !r.members ? `${r.role || !agUnder(r) ? '' : '<br>'}${boss ? fe('Responsable : ', 'Managed by ') + h(boss) : fe('Sans responsable humain', 'No human manager')}` : ''}</small><p>${h(r.job)}</p>
    <footer class="mtm">${r.members ? agGroup(r.t) : r.kaby ? `<span>${fe('Orchestre tout le monde', 'Orchestrates everyone')}</span>` : r.role ? `<span>${agIcon(r.t.look) || ic('layers', 14)}${h(r.t.name)}</span>` : `<span>${fe('Travaille seul', 'Works alone')}</span>`}<span class="sp"></span>${['ready', 'live'].includes(st) ? '' : agBadge(r)}</footer>
    ${r.t && !r.role && AG.limits || q ? `<div class="mft">${r.t && !r.role && AG.limits ? agBud(r) : ''}<span class="sp"></span>${q ? `<button class="bd orange" data-a="agappr">${plu(q, fe('demande', 'request'))} ${fe('à valider', 'to approve')}</button>` : ''}</div>` : ''}</article>`;
};
const agFlags = [['off', fe('À l’arrêt', 'Not working'), fe(/(a l[’' ])?arret(es?|s)?/, /not working|stopped/), r => !r.kaby && [agLab('paused'), agLab('nobody'), agLab('over')].includes(r.state), 9], ['near', fe('Budget presque dépensé', 'Budget almost used'), fe(/budget presque (depense|fini)/, /budget almost (used|spent)/), r => { const l = r.t && !r.role ? agLim(r.t.id) : {}; return !!l.budget && (l.spent?.usd || 0) >= l.budget.usd * .8; }, 8], ['fail', fe('Échec récent', 'Failed lately'), fe(/echecs?( recents?)?/, /fail(ed|ing|s)?( lately)?/), r => r.t?.failed > 0, 7]];
const agSmart = tots => ({ ex: fe('budget presque dépensé', 'budget almost used'), flags: agFlags, tots, lead: r => agFace(r, 'sm') + two(h(r.title), h(r.job || agUnder(r))), show: { spent: (v, r) => r.t && !r.role && (v > 0 || agLim(r.t.id).budget) ? h(agSpent(r)) : '', budget: v => v === '' ? '' : agMoney(v) }, tile: agTile });
const agTot = ['s', fe('Dépensé ce mois-ci', 'Spent this month'), l => agMoney(l.reduce((n, r) => n + (r.role ? 0 : r.spent), 0))];
SMART.agent = agSmart([agTot, ['n', fe('Agents', 'Agents'), l => numF(l.length)]]); SMART.agent_team = agSmart([agTot, ['n', fe('Équipes', 'Teams'), l => numF(l.length)]]);

/* ---------- the parts of a record ---------- */
const agHelp = t => `<button class="mhp" data-aghelp="${h(t)}" aria-label="${fe('Aide : ', 'Help: ')}${h(t)}">${ic('info', 14)}</button>`;
const agIt = (i, t, sub, end = '', a = '', help = '') => `<${a ? `button data-a="${h(a)}"` : 'div'}>${i.startsWith('<') ? i : `<i class="mic">${ic(i, 17)}</i>`}<span>${help ? `<u class="mth">${h(t)}${agHelp(help)}</u>` : h(t)}${sub ? `<small>${h(sub)}</small>` : ''}</span>${end}</${a ? 'button' : 'div'}>`;
const agSec = (t, l, more = '', hint = '') => sect(t, lines(l) + (hint ? `<p class="hint">${hint}</p>` : ''), more), agPg = (t, sub, body) => `<div class="mqph"><div><h2>${t}</h2><p>${sub}</p></div></div><div class="mcols"><div>${body}</div></div>`;
const agBar = (t, sub, b, on) => `<div class="wsp"><section class="gz9 wst${on ? '' : ' calm'}"><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span>${b}</section></div>`;
/* read as text, changed by a click on it */
const agEd = (r, f, v, none, c = '') => AG.edit === f ? f === 'mission' ? `<textarea class="in med" rows="3" maxlength="2000" data-agf="${f}" data-was="${h(v)}" aria-label="${h(none)}">${h(v)}</textarea>` : `<input class="in med" maxlength="60" data-agf="${f}" data-was="${h(v)}" value="${h(v)}" aria-label="${h(none)}">` : `<button class="med ${c}${v ? '' : ' no'}" data-a="agedit:${f}" aria-label="${h(none + (v ? ', ' + v : ''))}">${h(v || none)}${c.includes('pen') ? ic('pencil', 15) : ''}</button>`;
const agTops = r => { const l = agLim(r.t.id), q = agAskOf(r), me = h(r.t.name), n = h(r.name); return (q.length ? agBar(`${plu(q.length, fe('demande attend', 'request needs'), fe('demandes attendent', 'requests need'))} ${fe('ton accord', 'your approval')}`, h(q.map(x => x.title).join(', ')), btnS('agappr', fe('Répondre', 'Answer'), 'dark', 'shield-check'), 1) : '')
  + (l.paused !== undefined ? agBar(fe(`${me} est en pause`, `${me} is paused`), l.paused.born ? fe('Il vient d’être créé. Lis sa fiche, puis lance-le.', 'It has just been made. Read its record, then start it.') : fe('Il ne répond à personne et n’envoie rien.', 'It answers nobody and sends nothing.'), btnS('agpause:' + n, fe('Lancer', 'Start again'), 'dark', 'play')) : '')
  + (l.manager === null ? agBar(fe(`${me} n’a pas de responsable humain`, `${me} has no human manager`), fe('Il ne fait rien. Choisis quelqu’un plus bas pour qu’il reprenne.', 'It does nothing. Choose someone below so that it can start again.'), '') : l.over ? agBar(fe('Son budget du mois est dépensé', 'Its budget for the month is spent'), l.budget?.then === 'ask' ? fe('Il te demande ton accord avant de continuer.', 'It asks you before it goes on.') : fe('Il s’arrête jusqu’au mois prochain.', 'It stops until next month.'), btnS('agbud:' + n, fe('Changer le budget', 'Change the budget'))) : '')
  + (r.t.failed ? agBar(fe('Un modèle n’a pas répondu', 'A model did not answer'), fe('Le dernier travail a échoué à cause de lui.', 'The last job failed because of it.'), r.members ? '' : btnS('agtab:cap', fe('Choisir un modèle', 'Choose a model'))) : ''); };
const agFactsOf = r => AG.facts[r.t.id] || {}, agRuns = (r, k) => { const x = agFactsOf(r)[k]; if (!x) return null; return r.role ? x.roles?.find(y => y.id === r.role)?.runs ?? (x.key?.runsSource === 'ledger' || !x.key?.runs ? 0 : null) : x.key?.runs ?? 0; };
const agN = v => v === null || v === undefined ? '–' : numF(v);
const agBadRuns = r => { const x = agFactsOf(r).month, l = !x ? [] : (x.roles || []).filter(y => !r.role || y.id === r.role); return !x ? null : l.reduce((n, y) => n + Object.entries(y.outcomes || {}).reduce((m, [k, v]) => m + (/^(fail|error|ko|refus|reject)/i.test(k) ? v : 0), 0), 0); };
const agSpentF = r => r.role || !AG.limits ? '' : `<button class="fg mqf" data-a="agbud:${h(r.name)}"><small>${fe('Dépensé ce mois-ci', 'Spent this month')}</small>${agBud(r, 1)}<em>${agRuns(r, 'month') > 0 && agLim(r.t.id).spent?.usd > 0 ? agMoney(agLim(r.t.id).spent.usd / agRuns(r, 'month')) + fe(' par travail, ', ' per run, ') : ''}<u>${agLim(r.t.id).budget ? fe('changer le budget', 'change the budget') : fe('fixer un budget', 'set a budget')}</u></em></button>`;
const agFigs = l => `<section class="wfg">${l.filter(Boolean).join('')}</section>`;
const agBossS = r => { const m = agBoss(agLim(r.t.id)); return AG.limits === null ? '' : r.role ? `<b>${h(m || fe('Personne', 'Nobody'))}</b>` : `<button class="bt soft" data-a="agboss:${h(r.name)}" aria-haspopup="menu"><span>${h(m || fe('Personne', 'Nobody'))}</span>${ic('chevron-down', 14)}</button>`; };
const agBossBox = r => agSec(fe('Responsable humain', 'Human manager'), [agIt('user', fe('Qui en répond', 'Who answers for it'), '', agBossS(r), '', fe('La personne qui gère cet agent et répond de ce qu’il fait. Sans elle, il ne travaille pas.', 'The person who runs this agent and answers for what it does. Without one, it does not work.')), agIt('shield-check', fe('Ses droits', 'Its rights'), fe('Ce qu’il peut faire, et ce qu’il te demande d’abord', 'What it can do, and what it asks you first'), r.members ? '' : btnS('agtab:rights', fe('Régler', 'Set')))], '', r.role ? fe('Le même que pour son équipe.', 'The same as for its team.') : fe('Ses demandes d’accord arrivent dans « À valider ».', 'Its requests for approval arrive in “To approve”.'));

/* ---------- its rules: sentences, the underlined word changes on the spot ---------- */
const AG_DO = [['send', 'send', fe('envoyer un message, publier ou appeler', 'send a message, publish or call')], ['pay', 'credit-card', fe('payer, commander ou rembourser', 'pay, order or refund')], ['remove', 'trash-2', fe('supprimer ou annuler quelque chose', 'delete or cancel something')], ['change', 'pencil', fe('créer ou modifier dans une app connectée', 'create or change something in a connected app')], ['files', 'file', fe('écrire dans des fichiers', 'write in files')], ['commands', 'square', fe('lancer des commandes sur l’ordinateur', 'run commands on the computer')], ['web', 'globe', fe('aller sur le web', 'go on the web')], ['screen', 'monitor', fe('utiliser l’écran et le navigateur', 'use the screen and the browser')], ['machine', 'network', fe('utiliser un ordinateur cloud', 'use a cloud computer')]];
const agW3 = [['yes', fe('Il peut', 'It can')], ['ask', fe('Il doit me demander avant de', 'It must ask me to')], ['no', fe('Il ne peut jamais', 'It can never')]];
const agSel = (k, l, v, lab, off) => `<select class="mre" data-agr="${k}" aria-label="${h(lab)}"${off ? ' disabled' : ''}>${l.map(([a, b]) => `<option value="${a}"${a === v ? ' selected' : ''}>${b}</option>`).join('')}</select>`;
const agRl = (i, p, end = '') => `<article class="mrl1 mra"><i class="mic">${ic(i, 18)}</i><div><p>${p}</p></div>${end}</article>`, agGrp = (g, l) => `<section class="fs"><h2>${g}</h2>${l.join('')}</section>`, agLock = `<span class="mlk">${fe('Toujours', 'Always')}</span>`;
function agToolRules(r, l, off) {
  const tools = AG.limits.internalTools || [];
  if (!tools.length) return '';
  const labels = { paused: fe('En pause', 'Paused'), manager: fe('Sans responsable', 'No manager'), budget: fe('Budget atteint', 'Budget reached'), unreadable: fe('Règles illisibles', 'Rules unavailable'), tool: fe('Outil bloqué', 'Tool blocked'), ...Object.fromEntries(AG_DO.map(([k, , p]) => [k, p])) };
  const list = (AG.limits.stops || []).filter(x => x.id === r.t.id).slice(0, 10);
  const modes = [['default', fe('Règles habituelles', 'Usual rules')], ['no', fe('Bloqué', 'Blocked')]];
  const rows = tools.map(name => agRl('shield-check', h(name), agSel('tool:' + h(name), modes, l.blockedTools?.includes(name) ? 'no' : 'default', name, off)));
  const history = list.map(x => agRl('pause', `${h(labels[x.why] || x.why)}${x.tool ? ' · ' + h(x.tool) : ''}<br><small>${h(new Date(x.at).toLocaleString(LANG))}</small>`));
  return `<details class="fs"><summary>${fe('Outils internes', 'Internal tools')} · ${(l.blockedTools || []).length} ${fe('bloqués', 'blocked')}</summary><p class="hint">${fe('Bloquer un outil ne bloque pas les autres moyens de réaliser la même action.', 'Blocking a tool does not block other ways of performing the same action.')}</p>${rows.join('')}</details>` + agGrp(fe('Derniers arrêts', 'Recent stops'), history.length ? history : [agRl('shield-check', fe('Aucun arrêt enregistré.', 'No recorded stops.'))]);
}
function agRuleList(r) {
  if (AG.limits === null) return `<p class="hint">${fe('Ses règles ne peuvent pas être lues pour l’instant.', 'Its rules cannot be read right now.')}</p>`;
  const l = agLim(r.t.id), off = !!r.role, can = ks => AG_DO.filter(x => ks.includes(x[0])).map(([k, i, p]) => agRl(i, `${agSel(k, agW3, l.rules?.[k] || 'yes', p, off)} ${p}.`)), b = l.budget?.usd;
  return `<div id="mrl">${agGrp(fe('Avec les autres, et ton argent', 'With people and money'), can(['send', 'pay', 'remove', 'change']))}${agGrp(fe('Sur l’ordinateur et le web', 'On the computer and the web'), can(['files', 'commands', 'web', 'screen', 'machine']))}
    ${agGrp('Budget', [agRl('gauge', `${fe('Il dépense au plus', 'It spends at most')} <label class="mrn"><input inputmode="decimal" data-agn="${h(r.name)}" data-k="agb" value="${b ?? ''}" placeholder="${fe('sans limite', 'no limit')}" style="width:${b ? String(b).length + 1.5 : 8}ch" aria-label="${fe('Maximum par mois, en dollars', 'Maximum per month, in dollars')}"${off ? ' disabled' : ''}>${b ? ' $' : ''}</label> ${fe('par mois', 'per month')}.${b ? ` ${fe('À la limite,', 'At the limit,')} ${agSel('then', [['stop', fe('il s’arrête jusqu’au mois prochain', 'it stops until next month')], ['ask', fe('il me demande avant de continuer', 'it asks me before it goes on')]], l.budget.then, fe('À la limite', 'At the limit'), off)}.` : ''}`)])}
    ${agToolRules(r, l, off)}
    ${agGrp(fe('Pour tous les agents', 'For every agent'), [agRl('shield-check', fe('Il ne répond jamais à une demande de « À valider ».', 'It never answers a request in “To approve”.'), agLock), agRl('list-checks', fe('Il ne change jamais ses règles, son budget ni son responsable.', 'It never changes its rules, its budget or its manager.'), agLock)])}</div>`;
}

/* the « i »: shown under a pointer, or by a tap */
{ const off = () => $('.mtip')?.remove(), on = e => { const b = e.target.closest?.('[data-aghelp]'); if (!b) return off(); off(); const x = document.createElement('div'); x.className = 'mtip'; x.role = 'tooltip'; x.textContent = b.dataset.aghelp; document.body.append(x); const q = b.getBoundingClientRect(); x.style.left = Math.max(10, Math.min(q.left - 20, innerWidth - x.offsetWidth - 10)) + 'px'; x.style.top = (q.bottom + 8 + x.offsetHeight > innerHeight ? q.top - x.offsetHeight - 8 : q.bottom + 8) + 'px'; }; ['mouseover', 'focusin', 'click'].forEach(k => document.addEventListener(k, on)); document.addEventListener('scroll', off, true); }

/* ---------- the page ---------- */
function agTidy() {
  const m = $('#main'), doc = S.page === 'doc', off = l => l.forEach(q => $$(q, m).forEach(x => x.remove())); document.body.dataset.t = doc ? D().key : S.page; if (!KCHAT) $('#side [data-a=brush]')?.remove();
  if (S.page === 'market' && !AG.cloudRead) agCloud();
  const bar = $('.hd:not(.fm) .sp', m), all = AG.teams.length > 0 && AG.teams.some(t => agLim(t.id).paused?.all === true);
  if (bar && AG.limits && AG.teams.length && (!doc || !S.name || S.peek)) bar.insertAdjacentHTML('afterend', all ? btnS('agwake', fe('Tout relancer', 'Start all again'), 'soft', 'play') : btnS('agall', fe('Tout mettre en pause', 'Pause all'), 'soft', 'pause'));
  if (AG.limits?.broken || AG.bad) { const x = AG.limits?.broken ? fe('Le fichier des règles est illisible : tes agents ne font rien tant qu’il n’est pas réparé.', 'The file of the rules cannot be read: your agents do nothing until it is repaired.') : fe('Les règles et les dépenses n’ont pas pu être lues.', 'The rules and the spending could not be read.'); (doc ? $('#body', m) : $('.ho', m))?.insertAdjacentHTML(doc ? 'beforebegin' : 'afterbegin', `<div class="agx" role="alert">${ic('triangle-alert', 17)}<span>${x}</span>${btnS('agretry', T('Try again'))}</div>`); }
    $$('.hd.fm [data-a=moreF]', m).forEach(x => { const r = agRow(S.name); if (r?.t && !r.role) { x.dataset.a = 'agmore:' + S.name; x.setAttribute('aria-label', fe('Autres actions', 'More actions')); } else x.remove(); });
  const own = doc && S.name && agRow(S.name), hn = $('.hd.fm h1 span', m); if (own && hn && (own.members || AG.tab === 'over')) { hn.previousElementSibling?.remove(); hn.remove(); }
  document.body.classList.toggle('mq-fiche', !!own && !own.members && !own.kaby); if (doc) $$('.hd:not(.fm) .split', m).forEach(x => { x.outerHTML = btnS('agnew', D().key === 'agent_team' ? fe('Ajouter une équipe', 'Add Team') : fe('Ajouter un agent', 'Add AI Agent'), 'dark', 'plus'); });
  if (!doc) return; off(['.lr time', '.hd:not(.fm) [data-a=more]', '.fm [data-a=save]', '.lh .cb input', '.lr .cb input', '.lh .hb', '.lr .hb', '.lr .cm', '.lr .m>i', '.em [data-a=add]']);
  const e = $('.em p', m); if (e && !vst().flt.length) e.textContent = AG.error && !AG.loaded ? fe('Tes agents n’ont pas pu être lus.', 'Your agents could not be read.') : D().key === 'agent' ? fe('Pas encore d’agent. Dis à Kaby ce qu’il te faut.', 'No agent yet. Tell Kaby what you need.') : fe('Pas encore d’équipe. Une équipe réunit plusieurs agents pour un même but.', 'No team yet. A team brings several agents together for one goal.');
}
const agMkt = () => { const l = agHost('templates'); return Array.isArray(l) ? l : []; }, agTplT = x => ({ id: x.id, look: { ...x.look, own: x.members.length > 1 ? false : undefined }, members: x.members, pic: '' });
const agTplFace = (x, c = '') => x.members.length > 1 ? agTeamPic(agTplT(x), c) : agOne(x, x.members[0], c);
const agTplBody = x => `<p>${h(x.mission || x.desc)}</p><h3 class="hx3"><span>${fe('Ses agents', 'Its agents')}</span></h3><div class="rl">${x.members.map(m => `<div>${agOne(x, m, 'sm')}<span>${h(m.name)}<small class="mwrap">${h(agShort(m.job))}</small></span></div>`).join('')}</div>${x.steps ? `<p class="hint">${plu(x.steps, fe('étape', 'step'))}${fe(' dans sa procédure.', ' in its procedure.')}</p>` : ''}`;
const agHead = (i, t, n, more = '') => `<header class="hd">${burger}<h1 class="w"><i class="hi">${ic(i, 19)}</i><span>${t}</span><small class="ct0">${n}</small></h1><span class="sp"></span>${more}</header>`;
/* ---------- the Marketplace: the trusted templates the page around gives, and the published catalogue it already reads ---------- */
const agCloudItems = () => { const c = AG.cloud; return c && c.ok === true && Array.isArray(c.items) ? c.items.filter(x => x && typeof x === 'object' && typeof x.slug === 'string' && x.slug !== '') : []; };
const agCloudShown = () => agCloudItems().filter(x => AG.kind === 'all' || (AG.kind === 'team') === ((Array.isArray(x.agents) ? x.agents.length : 0) > 1));
const agCloudWhy = c => { const code = c && typeof c.raison === 'string' ? c.raison : ''; return ({ 'not-linked': fe('Aucun compte Kybernos n’est relié.', 'No Kybernos account is linked.'), 'no-connection': fe('Le catalogue n’a pas pu être joint.', 'The catalogue could not be reached.'), unavailable: fe('Le catalogue est momentanément indisponible.', 'The catalogue is unavailable for now.'), unreadable: fe('Le catalogue n’a pas pu être lu.', 'The catalogue could not be read.'), empty: fe('Le catalogue est vide pour l’instant.', 'The catalogue is empty for now.'), partial: fe('Une partie du catalogue n’a pas pu être lue.', 'Part of the catalogue could not be read.') })[code] || (c && c.ok === true ? fe('Le catalogue est vide pour l’instant.', 'The catalogue is empty for now.') : fe('Le catalogue n’a pas pu être lu.', 'The catalogue could not be read.')); };
const agCloudCard = it => {
  const installed = AG.teams.some(t => t.id === it.slug), busy = AG.installing === 'cloud:' + it.slug, n = Array.isArray(it.agents) ? it.agents.length : 0;
  const color = typeof it.color === 'string' && /^#[0-9a-f]{6}$/i.test(it.color) ? it.color : '', glyph = typeof it.glyph === 'string' && it.glyph.trim() ? it.glyph.trim().slice(0, 2) : String(it.name || '').slice(0, 2);
  return `<article class="mag" data-ag-cloud="${h(it.slug)}"><header><i class="mav"${color ? ` style="--c:${color}"` : ''} aria-hidden="true">${h(glyph)}</i><span class="sp"></span>${installed ? `<span class="bd green">${fe('Installé', 'Installed')}</span>` : ''}</header><b>${h(it.name)}</b><small>${h(it.cat || 'kybernos.app')}${it.version ? ' · v' + h(String(it.version)) : ''}${n ? ' · ' + h(plu(n, 'agent')) : ''}</small><p>${h(it.pitch || '')}</p><footer>${installed ? '' : `<button class="bt dark" data-a="agcloudinst:${h(it.slug)}"${busy ? ' disabled' : ''}>${ic('download')}<span>${h(busy ? fe('Installation…', 'Installing…') : fe('Installer', 'Install'))}</span></button>`}</footer></article>`;
};
const agMarketCloud = () => {
  const c = AG.cloud;
  if (c === null) return `<article class="mag mown" data-ag-cloud-state="reading"><header><i class="mav">${ic('globe', 21)}</i></header><b>${fe('Publiés sur Kybernos', 'Published on Kybernos')}</b><p>${fe('Lecture du catalogue…', 'Reading the catalogue…')}</p></article>`;
  const all = agCloudItems(), l = agCloudShown();
  if (l.length) return l.map(agCloudCard).join('');
  return `<article class="mag mown" data-ag-cloud-state="${all.length ? 'filtered' : c.ok === true ? 'empty' : 'error'}"><header><i class="mav">${ic('globe', 21)}</i></header><b>${fe('Publiés sur Kybernos', 'Published on Kybernos')}</b><p>${h(all.length ? fe('Aucun modèle dans cette vue.', 'No template in this view.') : agCloudWhy(c))}</p>${c.ok === true ? '' : `<footer>${btnS('agcloudretry', T('Try again'), 'soft', 'refresh-cw')}</footer>`}</article>`;
};
const agLocalCard = x => `<article class="mag" data-ag-tpl="${h(x.id)}" data-a="agtpl:${h(x.id)}"><header>${agTplFace(x)}<span class="sp"></span>${x.installed ? `<span class="bd green">${fe('Installé', 'Installed')}</span>` : ''}</header><a href="#" data-a="agtpl:${h(x.id)}">${h(x.name)}</a><small>${h(x.category)} · ${x.members.length > 1 ? fe(`Équipe de ${x.members.length}`, `Team of ${x.members.length}`) : 'Agent'}</small><p>${h(x.desc)}</p><footer>${btnS('agtpl:' + x.id, fe('Voir le détail', 'See details'))}</footer></article>`;
const agCreateCard = () => `<article class="mag mown"><header><i class="mav">${ic('kaby-comment', 23)}</i></header><b>${fe('Crée le tien', 'Create your own')}</b><p>${fe('Décris à Kaby ce qu’il te faut. Il prépare tout, tu vérifies, puis tu le lances.', 'Describe what you need to Kaby. It prepares everything, you check, then you start it.')}</p><footer>${AG.kind === 'team' ? '' : btnS('agnew:agent', fe('Un agent', 'An agent'), 'dark', 'user')}${AG.kind === 'one' ? '' : btnS('agnew:team', fe('Une équipe', 'A team'), 'soft', 'users')}</footer></article>`;
/* One installation at a time, from the list the host gave; the host checks the id again before writing anything. */
async function agInstallBuiltin(id) {
  if (AG.installing) return false;
  const x = agMkt().find(y => y.id === id); if (!x) { toast(fe('Ce modèle n’est pas dans le catalogue.', 'This template is not in the catalogue.')); return false; }
  if (x.installed || AG.teams.some(t => t.id === id)) { toast(fe('Déjà installé.', 'Already installed.')); return true; }
  AG.installing = 'local:' + id; if ($('#dlg').open) A.close(); agDraw(); toast(fe('Installation en cours…', 'Installing…'));
  let r; try { r = await agHost('install', { id }); } catch { r = null; }
  AG.installing = '';
  if (r && r.ok === true) { toast(r.already ? fe('Déjà installé.', 'Already installed.') : fe(`« ${x.name} » est installé.`, `“${x.name}” is installed.`)); await agRead(); }
  else { const why = r && typeof r.error === 'string' && r.error ? ' (' + r.error + ')' : ''; toast(fe('Installation refusée', 'Install refused') + why + '.'); await agRead(); }
  agDraw(); return !!(r && r.ok === true);
}
async function agCloudInstall(slug) {
  if (AG.installing) return false;
  const x = agCloudItems().find(y => y.slug === slug); if (!x) { toast(fe('Ce modèle n’est pas dans le catalogue.', 'This template is not in the catalogue.')); return false; }
  if (AG.teams.some(t => t.id === slug)) { toast(fe('Déjà installé.', 'Already installed.')); return true; }
  AG.installing = 'cloud:' + slug; if ($('#dlg').open) A.close(); agDraw(); toast(fe('Installation en cours…', 'Installing…'));
  let r; try { r = await agHost('cloudinstall', { slug }); } catch { r = null; }
  AG.installing = '';
  if (r && r.ok === true) { const rest = Array.isArray(r.aCompleter) ? r.aCompleter.filter(z => typeof z === 'string' && z).slice(0, 2).join(' · ') : ''; toast(r.already ? fe('Déjà installé.', 'Already installed.') : fe(`« ${x.name} » est installé.`, `“${x.name}” is installed.`) + (rest ? fe(' À compléter : ', ' To complete: ') + rest : '')); await agRead(); }
  else { const why = r && typeof r.error === 'string' && r.error ? ' (' + r.error + ')' : ''; toast(fe('Installation refusée', 'Install refused') + why + '.'); await agRead(); }
  agDraw(); return !!(r && r.ok === true);
}
async function agCloud(again) {
  if (AG.cloudRead && !again) return;
  AG.cloudRead = true;
  if (again) { AG.cloud = null; AG.print = ''; agDraw(); }
  let r; try { r = await agHost('cloud', again ? { fresh: true } : undefined); } catch { r = null; }
  AG.cloud = r && typeof r === 'object' ? r : { ok: false, raison: 'unreadable', items: [] };
  AG.print = ''; agDraw();
}
PARTS.pages = { ...PARTS.pages,
  market: () => {
    const l = agMkt().filter(x => AG.kind === 'all' || (AG.kind === 'team') === x.members.length > 1), cl = agCloudShown().length, n = l.length + (AG.cloud === null || agCloudItems().length === 0 ? 0 : cl);
    return agHead('store', 'Marketplace', n, `<div class="msg" role="group" aria-label="${fe('Quoi montrer', 'What to show')}">${[['all', fe('Tout', 'All')], ['one', 'Agents'], ['team', fe('Équipes', 'Teams')]].map(([k, t]) => `<button data-a="agkind:${k}" aria-pressed="${AG.kind === k}">${t}</button>`).join('')}</div>`)
      + `<div class="gl" data-ag-market="local">${agCreateCard()}${l.length ? l.map(agLocalCard).join('') : `<article class="mag mown"><b>${fe('Aucun modèle dans cette vue.', 'No template in this view.')}</b><p>${fe('Change le filtre ou crée le tien avec Kaby.', 'Change the filter or create your own with Kaby.')}</p></article>`}</div>`
      + `<div class="mqph"><div><h2>${fe('Publiés sur Kybernos', 'Published on Kybernos')}</h2><p>${fe('Les agents et les équipes partagés sur Kybernos, lus depuis son catalogue publié.', 'The agents and teams shared on Kybernos, read from its published catalogue.')}</p></div></div>`
      + `<div class="gl" data-ag-market="cloud">${agMarketCloud()}</div>`;
  },
  procedures: () => { const l = AG.teams.filter(t => t.steps > 0); return agHead('route', fe('Procédures', 'Procedures'), l.length) + `<div class="mfi"><div class="mcols"><div>${sect(fe('Qui fait quoi, et dans quel ordre', 'Who does what, and in which order'), l.length ? lines(l.map(t => agIt(agTeamPic(t, 'sm'), t.name, `${plu(t.steps, fe('étape', 'step'))}, ${plu(t.members.length, 'agent')}`, ic('chevron-right', 15), 'agproc:' + t.key))) : `<p class="hint">${fe('Pas encore de procédure. Ouvre une équipe pour dessiner la sienne.', 'No procedure yet. Open a team to draw its own.')}</p>`)}</div></div></div>`; },
};
function agHome() {
  const a = agT('agent'), t = agT('agent_team'), all = () => [...a.rows, ...t.rows].filter(r => r.t && !r.role), sum = () => AG.teams.reduce((n, x) => n + (agLim(x.id).spent?.usd || 0), 0), left = q => { const m = Math.round((q.until - Date.now()) / 6e4); return !q.until ? '' : `<span class="bd ${m < 60 ? 'orange' : 'gray'}">${m < 60 ? fe(`Encore ${Math.max(m, 0)} min`, `Still ${Math.max(m, 0)} min`) : m < 2880 ? fe(`Encore ${Math.round(m / 60)} h`, `Still ${Math.round(m / 60)} h`) : fe(`Encore ${Math.round(m / 1440)} j`, `Still ${Math.round(m / 1440)} days`)}</span>`; };
  const line = r => lineB(agTab(r), r, agFace(r, 'sm'), r.title, h(agUnder(r)), agBadge(r)), kpi = (l, v, u, at) => `<button class="card kpi" data-a="${at}"><span>${l}</span><strong>${v}</strong><small>${u}</small></button>`;
  Object.assign(PANELS, {
    aga: [fe('Agents et équipes', 'Agents and teams'), 1, () => kpi(fe('Agents et équipes', 'Agents and teams'), numF(a.rows.length + t.rows.length), fe(`${all().filter(r => ['ready', 'live'].map(agLab).includes(r.state)).length} prêts`, `${all().filter(r => ['ready', 'live'].map(agLab).includes(r.state)).length} ready`), 'nav:' + a.name), ['agent']],
    ago: figure('agent', fe('À l’arrêt', 'Not working'), () => numF(all().filter(agFlags[0][3]).length), () => fe('pause, budget ou responsable', 'pause, budget or manager'), [['!off', 'flag', '']], 'gallery'),
    agd: [fe('Dépensé', 'Spent'), 1, () => kpi(fe('Dépensé', 'Spent'), agMoney(sum()), fe('ce mois-ci, au prix connu des modèles', 'this month, at the known prices'), 'nav:' + a.name), ['agent']],
    agq: [fe('À valider', 'To approve'), 1, () => kpi(fe('À valider', 'To approve'), numF(AG.asks.length), fe('en attente de ta réponse', 'waiting for your answer'), 'agappr'), ['agent']],
    agn: [fe('Attendent ton accord', 'Need your approval'), 2, () => AG.asks.length ? lines(AG.asks.slice(0, 7).map(q => { const r = [...a.rows, ...t.rows].find(x => agAskOf(x).includes(q)); return `<button data-a="agappr">${r ? agFace(r, 'sm') : `<i class="mic">${ic('shield-check', 17)}</i>`}<span>${h(q.title)}<small>${h(r ? r.title : q.who)}</small></span>${left(q)}</button>`; })) : `<p class="hint">${fe('Rien n’attend ta réponse.', 'Nothing waits for your answer.')}</p>`, ['agent']],
    agz: [fe('À regarder', 'To look at'), 2, () => { const l = all().filter(r => ![agLab('ready'), agLab('live')].includes(r.state)).slice(0, 6); return l.length ? lines(l.map(line)) : `<p class="hint">${fe('Tout va bien.', 'All is well.')}</p>`; }, ['agent']],
    agl: [fe('Dépenses et budgets', 'Spending and budgets'), 2, () => { const l = AG.teams.filter(x => agLim(x.id).spent?.usd > 0).sort((x, y) => agLim(y.id).spent.usd - agLim(x.id).spent.usd).slice(0, 8); return l.length ? barC(l.map(x => { const r = agRow(x.key), b = agLim(x.id).budget?.usd; return [r.title, b ? agLim(x.id).spent.usd / b * 100 : 0, agSpent(r), `openRec:${agTab(r).name}/${r.name}`]; }), 100) : `<p class="hint">${fe('Rien de dépensé ce mois-ci.', 'Nothing spent this month.')}</p>`; }, ['agent']],
  });
  stdBoard = () => ['aga', 'ago', 'agd', 'agq', 'agn', 'agz', 'agl'].map(k => panelOf(k));
}
window.KB_START = async () => {
  document.documentElement.lang = LANG; document.title = APP.name; watchDocTheme(); $('#main').innerHTML = `<div class="em" role="status"><p>${fe('Lecture de tes agents…', 'Reading your agents…')}</p></div>`;
  sync = () => {}; remember = () => {}; watch = async () => {}; aboutRow = async () => {}; saveLayout = async () => {}; saveCols = async () => {}; cRead = async () => true; bulk = () => { S.sel.clear(); draw(); };
  AG_TABLES.forEach(o => { const d = tableOf({ ...o, views: [] }); d.grp0 = ''; d.std0 = []; DT[d.name] = BYKEY[d.key] = d; d.off = ['dashboard', 'kanban']; d.dview = 'gallery'; d.sort0 = 'title'; vf(d).forEach(f => { f.ro = true; }); V[d.name] = { flt: [], sort: 'title', dir: 1 }; });
  const a = agT('agent'), t = agT('agent_team'); KEPT.pins = { agent: ['state', 'team', '#look', '#sort'], agent_team: ['state', 'category', '#look', '#sort'], ...KEPT.pins }; VIEWS.gallery = [fe('Cartes', 'Cards'), 'layout-grid'];
  S.app = APP.name; S.dt = a.name; APPS[S.app] = { icon: APP.icon, color: APP.color, side: side([[fe('Accueil', 'Home'), 'house', 'home'], ['Marketplace', 'store', 'market'], [a.plural, a.icon, a.name], [t.plural, t.icon, t.name], [fe('Procédures', 'Procedures'), 'route', 'procedures'], [fe('Comment ça marche', 'How It Works'), 'info', 'aghow']]) }; stdSide[S.app] = JSON.stringify(APPS[S.app].side);
  agHome();
  const nav0 = A.nav; A.nav = x => x === 'aghow' ? A[x]() : nav0(x);
  /* Kaby is the default agent: always first, whatever the order */
  const rows0 = rows; rows = (...x) => { const l = rows0(...x), i = l.findIndex(r => r.kaby); if (i > 0) l.unshift(...l.splice(i, 1)); return l; };
  /* one button for Kaby, a line of the menu with its name */
  const side0 = drawSide; drawSide = () => { side0(); const b = $('#side [data-a=brush]'); if (!b) return; b.className = 'mkby' + (b.classList.contains('on') ? ' on' : ''); b.querySelector('.ic')?.insertAdjacentHTML('afterend', `<span>${fe('Demander à Kaby', 'Ask Kaby')}</span>`); b.setAttribute('aria-label', fe('Demander à Kaby', 'Ask Kaby')); $('#side .ah').after(b); };
  const draw0 = draw; draw = () => { draw0(); agTidy(); const at = S.page !== 'doc' ? '' : S.dt === t.name ? 'teams' : S.dt === a.name ? 'agents' : ''; if (at && at !== AG.at) agHost('at', AG.at = at); };
  /* the menu of Kybernos has an entry for each of the two lists */
  addEventListener('message', e => { if (e.source === parent && e.origin === location.origin && ['agents', 'teams'].includes(e.data?.kbScreenGo)) A.nav(e.data.kbScreenGo === 'teams' ? t.name : a.name); });
  A.refresh = async () => { agHost('reload'); await agRead(); draw(); toast(fe('À jour', 'Up to date')); }; A.retry = () => location.reload(); A.add = () => A.agnew(); A.save = A.act = A.del1 = A.rename = A.dup = A.kadd = () => false;
  A.dset = A.editSide = A.quick = A.cols = A.imp = () => toast(fe('Cette page garde sa forme', 'This page keeps its shape')); A.appmenu = (_, el) => { el.classList.add('up'); pop(el, mi('phone', fe('Un porte-parole au téléphone', 'A spokesperson on the phone'), 'agvoice') + '<hr>' + mi('grid-2x2', T('All apps'), 'apps'), { w: 260 }); };
  if (!KCHAT) A.brush = () => {};
  { const [x] = await Promise.all([agCall('GET', ''), agAsks()]); agTake(x); } agSee(); go({ dt: QS.get('at') === 'teams' ? t.name : a.name, view: 'gallery' });
  let n = 0; setInterval(() => { if (document.visibilityState === 'hidden' || AG.busy) return; if (++n % 30 === 0 && KW.open) agHost('reload'); if (n % 5 === 0) agRead(); else if (agSee()) agDraw(); }, 1000);
  addEventListener('focus', () => { agHost('reload'); agRead(); });
};
