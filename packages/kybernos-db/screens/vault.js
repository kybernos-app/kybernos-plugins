/* Dedicated Vault. Only summaries enter the module kit. Hands owns every value and every decision. */
const vt = (fr, en) => fe(fr, en);
Object.assign(ICONS, {
  history: '<path d="M3 4v5h5M3 9a9 9 0 1 1 0 6M12 7v5l3 2"/>',
  'life-buoy': '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><path d="m5 5 4 4m6 6 4 4M5 19l4-4m6-6 4-4"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
  'hard-drive': '<rect x="2" y="12" width="20" height="8" rx="2"/><path d="m2 14 4-10h12l4 10M6 16h1m3 0h1"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 10h18"/>',
  timer: ICONS.clock, wallet: ICONS['credit-card'], hand: ICONS['shield-check'], 'message-square': ICONS['message-circle']
});
const VLT = { status: {}, readonly: true, scopes: {}, notices: {}, browser: {}, links: [], usage: new Map(), seq: 0 };
const vItem = id => M('sec', id);
const vKinds = {
  login: [vt('Identifiant', 'Login'), 'user', 'var(--blue)'], apikey: [vt('Clé API', 'API key'), 'key-round', '#7048e8'],
  card: [vt('Carte', 'Card'), 'credit-card', 'var(--orange)'], secret: ['Secret', 'lock', 'var(--ink2)'], s3: [vt('Compartiment S3', 'S3 bucket'), 'database', 'var(--green)']
};
const vKind = v => (vKinds[v.kind] || vKinds.secret)[0];
const vBox = (v, size = '') => { const [, icon, color] = vKinds[v.kind] || vKinds.secret; return `<i class="mav ${size}" style="--c:${color}">${ic(icon, size === 'lg' ? 30 : size === 'sm' ? 17 : 21)}</i>`; };
const vAgo = at => !at ? vt('Jamais', 'Never') : Date.now() - at < 90 * 864e5 ? agoT(at) : new Date(at).toLocaleDateString(LANG === 'fr' ? 'fr-FR' : 'en-GB');
const vOpen = (id, tab = 'use') => { if (!vItem(id)) return; TB = { of: 'sec|' + id, k: tab }; go({ dt: T1('sec').name, name: id }); };
const vCall = async (path, body) => {
  const post = body !== undefined;
  if (post && VLT.readonly) return { ok: false, error: 'refused_on_phone' };
  try {
    const r = await fetch('/kybernos-vault/' + path, { credentials: 'same-origin', cache: 'no-store', redirect: 'error', ...(post ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    const j = await r.json();
    if (r.ok && j?.ok === true) return j;
    return { ok: false, error: j?.error || 'unavailable', field: j?.field };
  } catch { return { ok: false, error: 'unavailable' }; }
};
const vUnavailable = () => !VLT.status.available || VLT.status.locked || VLT.status.wrongKey;
const vUsed = a => ['use', 'signin', 'pay'].includes(a.action);
const vDenied = a => /refused|denied|blocked/.test(a.action);
const vRead = async () => {
  const seq = ++VLT.seq, status = await vCall('status');
  if (seq !== VLT.seq) return false;
  const ro = !status.ok || status.readOnly === true;
  const [list, activity, scopes, notices, browser, payments] = status.available && !status.locked ? await Promise.all([
    vCall('list'), vCall('activity?limit=500'), vCall('scopes'), vCall('notices'), vCall('browser/status'), !ro && host('__KB_VAULT_PAGE__') ? vCall('pay/links') : {}
  ]) : [];
  if (seq !== VLT.seq) return false;
  if (status.available && !status.locked && !list?.ok) {
    if (list?.error === 'wrong_key') status.wrongKey = true;
    else if (list?.error === 'locked') status.locked = true;
    else status.available = false;
  }
  VLT.status = status; VLT.readonly = ro;
  const valid = !vUnavailable();
  VLT.scopes = valid && scopes?.ok ? scopes : { teams: [], workspaces: [], ok: false };
  VLT.notices = valid && notices?.ok ? notices : {};
  VLT.browser = valid && browser?.ok ? browser : { ok: false };
  VLT.links = valid ? payments?.links || [] : [];
  VLT.logError = !activity?.ok;
  MK.recs.sec = valid ? list.entries.map(({ holder, ...summary }) => summary) : [];
  MK.recs.use = valid ? (activity?.activity || []).map((a, i) => ({ ...a, id: String(a.id || `event-${a.at}-${i}`) })).sort((a,b) => b.at - a.at) : [];
  VLT.usage.clear();
  for (const a of MK.recs.use) if (vUsed(a)) {
    const u = VLT.usage.get(a.itemId) || { at: a.at, count: 0 }; u.count++; VLT.usage.set(a.itemId, u);
  }
  return true;
};
const vRefresh = async () => {
  if (!await vRead()) return;
  vAccessReset(); fillAll();
  if (vUnavailable()) { vPrivateExit(); A.close(); go({ page: 'vlok' }, true); }
  else if (S.page === 'vlok') go({ page: 'home' }, true);
  else draw();
};
const vIssue = v => {
  if (v.status !== 'ok') return vt('Impossible à ouvrir', 'Cannot open');
  if (['login','apikey'].includes(v.kind) && !v.origins?.length) return vt('Aucun site autorisé', 'No site allowed');
  if (v.kind !== 'card' || !/^\d\d\/\d\d$/.test(v.expiry)) return '';
  const [month, year] = v.expiry.split('/').map(Number), remaining = new Date(2000 + year, month, 1).getTime() - Date.now();
  return remaining <= 0 ? vt('Carte expirée', 'Expired card') : remaining <= 45 * 864e5 ? vt('Expire en ', 'Expires ') + v.expiry : '';
};
const vHint = v => vIssue(v) || (v.kind === 'card' ? '•••• ' + v.last4 : v.kind === 'secret' ? vt('Sur cet ordinateur', 'On this computer') : v.kind === 's3' ? v.bucket : (v.origins || []).map(s => s.replace(/^https:\/\//, '')).join(', '));
const vWho = v => {
  const a = v.access || [], labels = [];
  if (a.includes('chats')) labels.push(vt('Mes conversations', 'My chats'));
  for (const [prefix, one, many] of [['team:', vt('équipe', 'team'), vt('équipes', 'teams')], ['workspace:', vt('espace', 'workspace'), vt('espaces', 'workspaces')]]) {
    const n = a.filter(g => g.startsWith(prefix)).length; if (n) labels.push(n + ' ' + (n === 1 ? one : many));
  }
  return labels.join(' · ');
};
const vLabels = {
  add: vt('Ajouté', 'Added'), update: vt('Modifié', 'Edited'), delete: vt('Supprimé', 'Deleted'), reveal: vt('Valeur affichée', 'Value shown'),
  use: vt('Utilisé par Kaby', 'Used by Kaby'), signin: vt('Connexion', 'Signed in'), signin_self: vt('Connexion personnelle', 'Personal sign-in'),
  signin_self_done: vt('Navigateur rendu à Kaby', 'Browser returned to Kaby'), browser_forget: vt('Sessions oubliées', 'Sessions forgotten'),
  pay: vt('Paiement envoyé', 'Payment sent'), pay_refused: vt('Paiement refusé', 'Payment refused'), totp: vt('Code temporaire', 'One-time code'),
  kit: vt('Kit de secours affiché', 'Recovery kit shown'), recover: vt('Coffre récupéré', 'Vault recovered'), automation_allow: vt('Lecture autorisée', 'Read allowed'),
  automation_revoke: vt('Accès retiré', 'Access revoked'), automation_denied: vt('Lecture refusée', 'Read refused')
};
const vWhat = a => a.action === 'reveal' && a.reason?.startsWith('owner:copy') ? vt('Valeur copiée', 'Value copied') : vLabels[a.action] || vt('Événement du coffre', 'Vault event');
const vBy = a => /automation|cron|sched/i.test(a.by || '') ? vt('Une automatisation', 'An automation') : /team|kyber:/i.test(a.by || '') ? vt('Une équipe', 'A team') : vUsed(a) || vDenied(a) ? 'Kaby' : vt('Toi', 'You');
const vState = a => vDenied(a) ? vt('Refus', 'Refused') : vUsed(a) ? vt('Utilisation', 'Use') : ['reveal','totp','kit'].includes(a.action) ? vt('Consultation', 'Viewed') : vt('Modification', 'Change');
const vEventLine = a => it(vDenied(a) ? 'ban' : vUsed(a) ? 'zap' : 'history', vWhat(a), [vItem(a.itemId)?.name, vBy(a), vAgo(a.at)].filter(Boolean).join(' · '), go1, opensR('use', a.id));
PARTS.page.use = (d, r) => {
  const a = M('use', r.name); if (!a) return null;
  const v = vItem(a.itemId), title = v ? v.name : a.itemId ? vt('Élément supprimé', 'Deleted item') : APP.name;
  const body = sec(vt('Ce qui s’est passé', 'What Happened'), [it('lock', title, vt('Élément', 'Item')), it('user', vBy(a), vt('Qui', 'Who')), it('history', vState(a), new Date(a.at).toLocaleString(LANG)), ...(a.origin ? [it('globe', a.origin, 'Site')] : [])]);
  const review = vDenied(a) && v ? sec(vt('Vérifier les autorisations', 'Review permissions'), [it('users', vWho(v), vt('Qui peut l’utiliser', 'Who Can Use It'), go1, 'vawhoitem:' + v.id)]) : '';
  return { bar: '', body: `<div class="mfi"><div class="mhero">${v ? vBox(v, 'lg') : ''}<div><h2 class="mnm">${h(vWhat(a))}</h2><p class="hint">${h(vAgo(a.at))}</p>${v ? btnS(opensR('sec', v.id), vt('Ouvrir la fiche', 'Open the item'), 'dark') : ''}</div></div><div class="mcols"><div>${body}${review}</div></div></div>` };
};
A.vawhoitem = id => vOpen(id, vItem(id)?.kind === 'secret' ? 'use' : 'who');
const vLayout = (en, fr, plural, icon, status, cols) => ({ en, fr, plural, icon, status, cols, view: 'list', page: true, main: [['title']], secs: [], std: ['title'], sort: 'ord' });
LAY.sec = vLayout('Item', 'Élément', ['Items', 'Éléments'], 'lock', 'kind', ['hint','who','last']);
LAY.use = vLayout('Event', 'Événement', ['Activity', 'Activité'], 'history', 'state', ['state','what','by','when']);
const vChoice = values => OP([...new Set(values)].map(v => [v, v]));
const vTables = () => [
  { key: 'sec', label: T1a('sec', 1), title: 'title', sort: 'ord', dir: -1, sorts: ['ord','title','n'], fields: [F1('title', vt('Nom', 'Name')), F1('kind', vt('Type', 'Kind'), 'choice', vChoice(Object.values(vKinds).map(x => x[0]))), F1('hint', vt('Où ça fonctionne', 'Where It Works')), F1('who', vt('Qui peut l’utiliser', 'Who Can Use It')), F1('last', vt('Dernier usage', 'Last Used')), F1('ord', vt('Dernier usage en premier', 'Last Used First'), 'number'), F1('n', vt('Plus utilisés', 'Most Used'), 'number')] },
  { key: 'use', label: T1a('use', 1), title: 'title', sort: 'ord', dir: -1, sorts: ['ord','title'], fields: [F1('title', vt('Élément', 'Item')), F1('state', vt('Type', 'Kind'), 'choice', vChoice(['automation_denied','use','reveal','update'].map(action => vState({ action })))), F1('what', vt('Événement', 'What Happened')), F1('by', vt('Qui', 'Who')), F1('when', vt('Quand', 'When')), F1('from', vt('Demandé par', 'Asked By'), 'choice', vChoice(['owner','automation','team',''].map(by => vBy({by,action:by ? 'add' : 'use'})))), F1('ord', vt('Plus récent', 'Newest'), 'number')] }
];
const vFill = () => ({
  sec: MK.recs.sec.map(v => { const u = VLT.usage.get(v.id); return rowB(v.id, { title: v.name, kind: vKind(v), hint: vHint(v), who: vWho(v), last: u ? vAgo(u.at) : '—', ord: u?.at || 0, n: u?.count || 0 }); }),
  use: MK.recs.use.map(a => rowB(a.id, { title: vItem(a.itemId)?.name || (a.itemId ? vt('Élément supprimé', 'Deleted item') : APP.name), state: vState(a), what: vWhat(a), by: vBy(a), when: vAgo(a.at), from: vBy(a), ord: a.at }))
});
SMART.sec = { ex: vt('clé API', 'API key'), flags: [['fix', vt('À vérifier', 'To look at'), /expir|site/, r => !!vIssue(vItem(r.name)), 9]], tots: [['n', T1a('sec'), l => numF(l.length)]], show: { hint: (value, r) => vIssue(vItem(r.name)) ? bdg(value, 'orange') : h(value) }, lead: r => vBox(vItem(r.name), 'sm') + two(h(r.title), h(r.kind)),
  tile: r => `<article class="mag" data-a="${h(opensR('sec', r.name))}"><header>${vBox(vItem(r.name))}</header><a href="#" data-a="${h(opensR('sec', r.name))}">${h(r.title)}</a><small>${h(r.kind)}</small><p>${h(r.hint)}</p><footer class="mtm">${h(r.who)}</footer></article>` };
SMART.use = { ex: vt('refus', 'refused'), flags: [], tots: [['n', vt('Événements', 'Events'), l => numF(l.length)]], show: {}, lead: r => { const v = vItem(M('use', r.name)?.itemId); return (v ? vBox(v, 'sm') : '') + two(h(r.title), v ? h(vKind(v)) : ''); } };
PARTS.wide = { ...PARTS.wide, sec: { hint: 174, who: 180, last: 115 }, use: { state: 98, what: 162, by: 120, when: 110 } };
