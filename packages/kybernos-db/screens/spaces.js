/* kybernos-db screens: « Workspaces », one place for each subject: its chats, what is read before them, what they made, what they may use, where they run. spaces.html loads it after kit.js; the record is in
   spaces-pages.js, and comment.js starts the page through KB_START. Nothing is copied: each list is read, and written, through the route that owns it:
     the list, the chats, the names and pictures, the skills and apps chosen    the page of the core around, `__KB_SPACES__` (14k-workspace-screens.js)
     instructions, memory, folders, sources, environments, goals, documents     kybernos-plugin `/kybernos/workspace-*`, `/kybernos/project-data`
     the cloud computers and their settings, the secrets                        kybernos-cloud `/computers*`, kybernos-vault `/list`, `/grant` */
const wsT = (fr, en) => fe(fr, en);
const SP = { list: null, teams: {}, goals: {}, act: {}, docs: {}, seen: {}, made: {}, instr: {}, mem: {}, ctx: {}, src: {}, env: {}, skills: undefined, apps: {}, cloud: null, vault: undefined, pcs: undefined, pcset: {}, bad: {}, at: {}, ready: false };
const SPR = '/kybernos/', SPC = '/kybernos-cloud/computers', SPV = '/kybernos-vault/';
const spHost = (op, ...a) => { const f = host('__KB_SPACES__'); try { return f ? f(op, a) : undefined; } catch { return undefined; } };
/* one call: `{ status, j }`, status 0 when nothing answered; never throws */
const spCall = async (method, url, body) => { try { const r = await fetch(url, { method, cache: 'no-store', credentials: 'same-origin', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, j: j && typeof j === 'object' ? j : {} }; } catch { return { status: 0, j: {} }; } };
const spOk = r => r.status === 200 && r.j.ok === true;
const NOTS = () => wsT('Pas enregistré. Réessaie.', 'Not saved. Try again.');

/* ---------- the words ---------- */
const WST = [['live', wsT('Au travail', 'Working'), 'green'], ['wait', wsT('T’attend', 'Needs you'), 'orange'], ['calm', wsT('Calme', 'Quiet'), 'gray'], ['miss', wsT('Dossier introuvable', 'Folder missing'), 'red'], ['arch', wsT('Archivé', 'Archived'), 'gray']], CHST = { wait: [wsT('T’attend', 'Needs you'), 'orange'], run: [wsT('Au travail', 'Working'), 'green'], new: [wsT('Terminé, à lire', 'Done, to read'), 'blue'], '': [wsT('Terminé', 'Done'), 'gray'] };
const wsStat = x => x.arch ? 'arch' : x.miss ? 'miss' : x.chats.some(c => c.st === 'wait') ? 'wait' : x.chats.some(c => c.st === 'run') ? 'live' : 'calm', wsWord = x => WST.find(y => y[0] === wsStat(x)), wsBdg = x => bdg(wsWord(x)[1], wsWord(x)[2]);
/* the kinds of creation, by the id the core gives a file */
const MKD = { html: [wsT('Page web', 'Web page'), 'globe', '#1971c2'], doc: ['Document', 'file', '#5f6b7a'], documents: ['Document', 'file', '#5f6b7a'], resume: [wsT('Résumé', 'Summary'), 'file', '#5f6b7a'], fiche: [wsT('Fiche', 'Study sheet'), 'file', '#5f6b7a'], deck: [wsT('Présentation', 'Slides'), 'images', '#c2571a'], slides: [wsT('Présentation', 'Slides'), 'images', '#c2571a'], data: [wsT('Données', 'Data'), 'table', '#2b8a3e'], spreadsheets: [wsT('Tableau', 'Table'), 'table', '#2b8a3e'], image: ['Image', 'image', '#c2255c'], media: [wsT('Audio ou vidéo', 'Audio or video'), 'play', '#0b7f9e'], miniapp: [wsT('Mini-app', 'Mini-app'), 'zap', '#5556d6'], js: ['Code', 'braces', '#a8620a'], quiz: ['Quiz', 'list-checks', '#3b6fd4'], cards: [wsT('Cartes', 'Cards'), 'layout-grid', '#2f6f4f'], engine: [wsT('Schéma', 'Diagram'), 'route', '#5c7a0b'], other: [wsT('Fichier', 'File'), 'file', '#6b7280'] };
const mkd = k => MKD[k] || MKD.other;
const bytes1 = n => typeof n !== 'number' ? '' : n < 1024 ? `${n} ${wsT('o', 'B')}` : n < 1048576 ? `${Math.round(n / 1024)} ${wsT('Ko', 'KB')}` : `${(n / 1048576).toLocaleString(LANG === 'fr' ? 'fr-FR' : 'en-GB', { maximumFractionDigits: 1 })} ${wsT('Mo', 'MB')}`;
const homeP = p => String(p || '').replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, '~');
const wsWho = c => [...new Set((SP.act[c.id] || []).map(t => SP.teams[t]?.name || t))];

/* ---------- reading ---------- */
const picW = (x, c = '') => `<i class="mav ${c}" style="--c:${h(x.c)}">${ic(ICONS[x.i] ? x.i : 'folder', c === 'lg' ? 30 : c === 'sm' ? 17 : 21)}</i>`;
/* every icon of the app: the picture of a workspace may be any of them */
let ALLIC = null;
async function spIcons() {
  if (ALLIC) return; const r = await spCall('GET', SPR + 'icons?nodes=1'), n = r.j.nodes; if (!n || typeof n !== 'object') return;
  const tag = ([t, a]) => /^[a-z]+$/i.test(t) ? `<${t}${Object.entries(a || {}).filter(([k]) => k !== 'key' && /^[a-z-]+$/i.test(k)).map(([k, v]) => ` ${k}="${h(v)}"`).join('')}/>` : '';
  for (const [k, l] of Object.entries(n)) if (!ICONS[k] && Array.isArray(l)) ICONS[k] = l.map(tag).join(''); ALLIC = Object.keys(n);
}
const COLR = /^#[0-9a-f]{6}$/i, DOTS = { warning: 'wait', ongoing: 'run', done: 'new' };
/* a skill, an app or a source: what is known of it, and whether this workspace takes it */
const skillsR = i => { if (SP.skills === undefined) return undefined; const on = (i.ui.skills || []).map(String), has = new Set(on.map(s => s.toLowerCase())), all = {}; Object.values(SP.skills || {}).forEach(s => { all[String(s.name).toLowerCase()] = { n: String(s.name), d: s.description || '', when: s.whenToUse || '', root: s.root || '' }; });
  for (const t of Object.values(SP.teams)) for (const s of t.skills) { const k = s.trim().toLowerCase(); if (k) all[k] ??= { n: s.trim(), d: wsT(`De l’équipe ${t.name}`, `From the team ${t.name}`), when: '', root: '' }; }
  for (const s of on) all[s.toLowerCase()] ??= { n: s, d: wsT('Introuvable sur cet ordinateur', 'Not found on this computer'), when: '', root: '', gone: true };
  return Object.entries(all).map(([k, s]) => ({ ...s, on: has.has(k) })).sort((a, b) => a.n.localeCompare(b.n)); };
const KON = { active: 'ok', ready: 'ok', connected: 'ok', expired: 'old', failed: 'old', disabled: 'old', inactive: 'old' };
const needW = i => { const by = {}; for (const id of new Set(i.chats.flatMap(c => SP.act[c.id] || []))) for (const t of SP.teams[id]?.tools || []) (by[t] ??= []).push(SP.teams[id].name); return by; };
const appsR = i => { const a = SP.apps[i.id]; if (a === undefined && SP.cloud === null) return undefined; const by = {}, need = needW(i), on = new Set(i.ui.connectors || []);
  for (const r of a?.rows || []) by[r.slug] = { slug: r.slug, n: r.name, acc: [...r.accounts], st: r.states.map(s => KON[String(s).toLowerCase()] || '') };
  for (const c of SP.cloud || []) { const o = by[c.toolkit] ??= { slug: c.toolkit, n: spNice(c.toolkit), acc: [], st: [] }; if (!o.st.includes('ok') || c.alias) { o.acc.push(c.alias || ''); o.st.push(KON[c.status] || ''); } }
  for (const s of [...on, ...Object.keys(need)]) by[s] ??= { slug: s, n: spNice(s), acc: [], st: [] };
  return Object.values(by).map(o => ({ ...o, on: on.has(o.slug) || !!need[o.slug], need: need[o.slug] || null, ok: o.st.includes('ok') })).sort((x, y) => x.n.localeCompare(y.n)); };
const spNice = s => { const x = String(s || '').replace(/[_-]+/g, ' ').trim(); return x.charAt(0).toUpperCase() + x.slice(1); };
const envR = (e, w) => { const p = SP.pcset[e.computer.id]; return { id: e.id, n: e.name, pc: e.computer.id, pcn: SP.pcs?.list.find(c => c.id === e.computer.id)?.name || e.computer.name || 'Cloud Computer', repos: e.repos.map(r => ({ r: r.repo, b: r.branch })), ctx: { ...e.context }, vars: e.variables.map(v => ({ n: v.name, v: v.value })), script: e.script, def: w.default === e.id, set: p, mode: p?.mode, net: p?.network?.mode, hosts: p?.network?.allow || [], gone: !!SP.pcs && !SP.pcs.failed && !SP.pcs.list.some(c => c.id === e.computer.id) }; };
/* a secret kept for some workspaces serves in those only; one kept for none serves everywhere */
const vaultR = i => SP.vault === undefined ? undefined : SP.vault === null ? null : SP.vault.filter(e => e.kind !== 's3').map(e => { const g = (e.access || []).filter(a => a.startsWith('workspace:')); return { id: e.id, n: e.name, kind: e.kind, on: g.includes('workspace:' + i.id), all: !g.length, others: g.filter(a => a !== 'workspace:' + i.id).length }; });
const oneS = i => { const u = i.ui, id = i.id, c0 = SP.ctx[id], me = SP.mem[id], s = SP.src[id], e = SP.env[id], chats = i.chats.map(c => ({ ...c, st: DOTS[c.st] || '', who: wsWho(c) }));
  return { id, t: u.name || i.title, d: u.desc || '', i: u.icon || 'folder', c: COLR.test(u.color) ? u.color : '#6b7280', at: i.at, path: i.path, arch: u.archived === true, miss: i.missing, fav: i.fav, nm: i.made, chats, last: Math.max(0, ...chats.map(c => c.at)),
    goals: chats.map(c => SP.goals[c.id] && { ...SP.goals[c.id], from: c.t }).filter(Boolean).sort((a, b) => (a.phase === 'complete') - (b.phase === 'complete') || b.at - a.at), docs: SP.docs[id], made: SP.made[id],
    instr: SP.instr[id], mem: me && { on: me.useInChats, max: me.maxNotes, l: me.notes.map(n => ({ id: n.id, x: n.text, tag: n.tag })) }, ctx: c0, src: s && { rev: s.rev, choices: s.choices, l: s.rows.map(r => ({ id: r.id, n: r.name, ref: r.ref, ok: r.available, on: r.enabled, at: r.receivedAt })) },
    skills: skillsR(i), apps: appsR(i), vault: vaultR(i), envs: e && e.environments.map(x => envR(x, e)), cloud: e?.cloud === true, lim: e?.limits || {} }; };
const spMake = () => { MK.recs.space = (SP.list?.items || []).map(oneS); };
/* the list, from the page around; false when nothing moved */
let spWas = '';
/* Log reads: one latest reply per workspace/Home, and membership invalidation. */
const spLogReads = new Map();
const spLogSids = new Map();
const spSessionSeq = new Map();
let spLogSeq = 0;
const spMemberships = new Map();
const spValidSid = (v) => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,120}$/.test(v);
const spMemberKey = (item) => [...new Set((Array.isArray(item?.chats) ? item.chats : []).map(c => c && spValidSid(c.id) ? c.id : '').filter(Boolean))].sort();
const spNoteMemberships = (items) => {
  const seen = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    const id = typeof item?.id === 'string' && item.id !== '' ? item.id : '';
    if (id === '') continue;
    seen.add(id);
    const next = spMemberKey(item);
    const prev = spMemberships.get(id);
    if (prev !== undefined && (prev.length !== next.length || prev.some((x, i) => x !== next[i]))) {
      const before = new Set(prev), after = new Set(next);
      for (const sid of prev) if (!after.has(sid)) { delete SP.goals[sid]; delete SP.act[sid]; }
      for (const sid of next) if (!before.has(sid)) { delete SP.goals[sid]; delete SP.act[sid]; }
      delete SP.docs[id];
      delete SP.at['logs|' + id];
      spLogSids.delete(id);
      spLogReads.delete(id);
      spLogReads.delete('');
    }
    spMemberships.set(id, next);
  }
  for (const [id, prev] of [...spMemberships]) {
    if (seen.has(id)) continue;
    for (const sid of prev) { delete SP.goals[sid]; delete SP.act[sid]; }
    delete SP.docs[id];
    delete SP.at['logs|' + id];
    spLogSids.delete(id);
    spMemberships.delete(id);
    spLogReads.delete(id);
    spLogReads.delete('');
  }
};
const spList = () => {
  const l = spHost('list'); if (!l || (!l.items.length && !l.ready)) return false;
  const now = JSON.stringify(l); if (now === spWas) return false;
  spWas = now; SP.list = l; SP.teams = spHost('teams') || SP.teams;
  spNoteMemberships(l.items);
  // Rebuild on every membership or receipt revision, even if the total did not change.
  SP.made = Object.create(null);
  for (const item of l.items) SP.made[item.id] = item.made ? (spHost('made', item.id) || []).slice().sort((a, b) => b.at - a.at) : [];
  return true;
};
const creationNotice = () => ({ loading: wsT('Lecture des créations…', 'Reading creations…'), error: wsT('Créations indisponibles. Actualise la liste.', 'Creations unavailable. Refresh the list.'), partial: wsT('Liste partielle : certains chats n’ont pas pu être vérifiés.', 'Partial list: some chats could not be checked.') })[SP.list?.creationsStatus] || '';
const creationNumber = n => SP.list?.creationsStatus === 'loading' ? '…' : SP.list?.creationsStatus === 'error' ? '—' : numF(n) + (SP.list?.creationsStatus === 'partial' ? '+' : '');
/* goals, documents and who works, read from the logs of the chats: a workspace at a time, and the latest chats for the home */
async function spLogs(id, sids) {
  const wid = typeof id === 'string' && id !== '' ? id : '';
  const token = Symbol();
  const seq = ++spLogSeq;
  spLogReads.set(wid, token);
  const asked = Array.isArray(sids) ? [...new Set(sids.filter(spValidSid))] : [];
  if (wid !== '') {
    const prev = spLogSids.get(wid) || [];
    for (const sid of prev) if (!asked.includes(sid)) { delete SP.goals[sid]; delete SP.act[sid]; }
    spLogSids.set(wid, asked);
  }
  if (asked.length === 0) { if (wid) SP.docs[wid] = []; return; }
  const r = await spCall('POST', SPR + 'project-data', wid === '' ? { sessionIds: asked } : { sessionIds: asked, workspaceId: wid });
  if (spLogReads.get(wid) !== token) return;
  const applicable = (sid) => { const last = spSessionSeq.get(sid); return last === undefined || seq > last; };
  if (!spOk(r)) {
    if (wid) SP.docs[wid] = null;
    for (const sid of asked) if (applicable(sid)) { delete SP.goals[sid]; delete SP.act[sid]; spSessionSeq.set(sid, seq); }
    return;
  }
  const j = r.j !== null && typeof r.j === 'object' && !Array.isArray(r.j) ? r.j : {};
  const allowed = new Set(asked);
  if (Object.hasOwn(j, 'sessionIds')) {
    if (!Array.isArray(j.sessionIds)) allowed.clear();
    else {
      const echoed = new Set(j.sessionIds.filter(spValidSid));
      for (const sid of asked) if (!echoed.has(sid)) allowed.delete(sid);
    }
  }
  const active = j.active !== null && typeof j.active === 'object' && !Array.isArray(j.active) ? j.active : {};
  const goals = new Map();
  for (const g of Array.isArray(j.goals) ? j.goals : []) {
    if (g === null || typeof g !== 'object' || Array.isArray(g) || !spValidSid(g.sessionId) || !allowed.has(g.sessionId)) continue;
    goals.set(g.sessionId, { sid: g.sessionId, n: g.objective || '', phase: g.phase || '', done: g.roundsStarted, max: g.maxGoalRounds, why: g.blockedReason || '', at: g.updatedAt || 0 });
  }
  for (const sid of asked) {
    if (!applicable(sid)) continue;
    spSessionSeq.set(sid, seq);
    delete SP.goals[sid]; delete SP.act[sid];
    if (!allowed.has(sid)) continue;
    if (Object.hasOwn(active, sid) && Array.isArray(active[sid])) SP.act[sid] = active[sid].filter((x) => typeof x === 'string');
    if (goals.has(sid)) SP.goals[sid] = goals.get(sid);
  }
  if (wid) SP.docs[wid] = (Array.isArray(j.docs) ? j.docs : []).filter((d) => d !== null && typeof d === 'object' && !Array.isArray(d) && spValidSid(d.sessionId) && allowed.has(d.sessionId));
}
const keepW = (k, id, r) => { SP[k][id] = spOk(r) ? r.j : SP[k][id] ?? null; };
const itemW = id => SP.list?.items.find(x => x.id === id), oldS = (k, ms = 15000) => { const o = !(Date.now() - SP.at[k] < ms); if (o) SP.at[k] = Date.now(); return o; };
/* what one page of a workspace shows; each answer is drawn as it comes */
const NEED = { over: ['instr', 'mem', 'logs', 'made'], chats: ['logs'], ctx: ['instr', 'mem', 'ctx', 'logs', 'files'], made: ['made'], abil: ['skills', 'apps', 'src', 'vault', 'logs'], comp: ['env', 'pcs'], access: ['policy', 'viewers'], set: [] };
const wsViewerPath = SPR + 'workspace-document-viewers', wsViewerState = new Map(), wsViewerReads = new Map(), wsFileAccess = new Map();
const wsPolicies = new Map(), wsPolicyReads = new Map(), wsPolicyWrites = new Set();
const wsPolicyPath = SPR + 'workspace-chat-policy';
const wsPolicyTeams = raw => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set(), out = [];
  for (const team of raw) {
    if (team === null || typeof team !== 'object' || Array.isArray(team) || typeof team.id !== 'string' || team.id === '' || typeof team.name !== 'string' || seen.has(team.id)) continue;
    seen.add(team.id);
    out.push({ id: team.id, name: team.name });
  }
  return out;
};
const wsFiles = new Map(), wsFileReads = new Map();
const wsFilesUrl = id => SPR + 'workspace-documents?workspaceId=' + encodeURIComponent(id);
const READ = {
  viewers: async id => {
    const token = Symbol(); wsViewerReads.set(id, token);
    const r = await spCall('GET', wsViewerPath + '?workspaceId=' + encodeURIComponent(id));
    if (wsViewerReads.get(id) === token) wsViewerState.set(id, spOk(r) && Number.isSafeInteger(r.j.count) && Number.isSafeInteger(r.j.rev) ? r.j : null);
  },
  policy: async id => {
    const token = Symbol(); wsPolicyReads.set(id, token);
    const r = await spCall('GET', wsPolicyPath + '?workspaceId=' + encodeURIComponent(id));
    if (wsPolicyReads.get(id) !== token) return;
    const j = r.j !== null && typeof r.j === 'object' && !Array.isArray(r.j) ? r.j : {};
    const validTeams = j.mode !== 'teams' || (Array.isArray(j.teamIds) && j.teamIds.every(t => typeof t === 'string' && t !== ''));
    const valid = spOk(r) && ['all', 'selected', 'teams', 'off'].includes(j.mode) && Number.isSafeInteger(j.rev) && Array.isArray(j.sessionIds) && validTeams;
    const availableTeams = wsPolicyTeams(j.availableTeams);
    const installed = new Set(availableTeams.map(t => t.id));
    // An uninstalled team cannot contribute context or block saving the remaining selection.
    const teamIds = valid && j.mode === 'teams' ? [...new Set(j.teamIds)].filter(t => installed.has(t)) : [];
    wsPolicies.set(id, valid ? { ok: true, rev: j.rev, mode: j.mode, sessionIds: [...j.sessionIds], teamIds, availableTeams } : r.status === 403 ? 'local-only' : null);
  },
  files: async id => {
    const token = Symbol(); wsFileReads.set(id, token);
    const r = await spCall('GET', wsFilesUrl(id));
    if (wsFileReads.get(id) !== token) return;
    const valid = spOk(r) && Array.isArray(r.j.documents);
    wsFileAccess.set(id, valid ? (r.j.readOnly === false ? 'owner' : 'reader') : r.status === 403 ? 'private' : 'unknown');
    wsFiles.set(id, valid ? r.j.documents : null);
  },
  instr: async id => keepW('instr', id, await spCall('GET', SPR + 'workspace-instructions?workspaceId=' + encodeURIComponent(id))), mem: async id => keepW('mem', id, await spCall('GET', SPR + 'workspace-memory?workspaceId=' + encodeURIComponent(id))), ctx: async id => keepW('ctx', id, await spCall('GET', SPR + 'workspace-context?workspaceId=' + encodeURIComponent(id))),
  src: async id => keepW('src', id, await spCall('GET', SPR + 'workspace-sources?workspaceId=' + encodeURIComponent(id))), env: async id => keepW('env', id, await spCall('GET', SPR + 'workspace-environments?workspaceId=' + encodeURIComponent(id))), logs: id => spLogs(id, (itemW(id)?.chats || []).slice(0, 1000).map(c => c.id)), made: async id => { SP.made[id] = (spHost('made', id) || []).slice().sort((a, b) => b.at - a.at); },
  skills: async () => { SP.skills = await spHost('skills') || null; }, vault: async () => { const r = await spCall('GET', SPV + 'list'); SP.vault = spOk(r) && Array.isArray(r.j.entries) ? r.j.entries : null; },
  apps: async id => { const r = await spCall('GET', '/kybernos-cloud/connections'); SP.cloud = spOk(r) && r.j.offered === true ? r.j.connections || [] : []; for (let n = 0; n < 20; n++) { const i = itemW(id), a = i && spHost('apps', id, Object.keys(needW(i))); if (a) { SP.apps[id] = a; break; } await new Promise(f => setTimeout(f, 500)); } SP.apps[id] ??= null; },
  pcs: async id => { const r = await spCall('GET', SPC); SP.pcs = { on: spOk(r) ? r.j.connected === true : true, failed: !spOk(r) || !!r.j.error, list: r.j.computers || [] }; },
};
const spLoad = (id, page, force) => Promise.all((NEED[page] || []).filter(k => oldS(k + '|' + (['skills', 'vault', 'pcs'].includes(k) ? '' : id), force ? 0 : 15000)).map(async k => { try { await READ[k](id); } catch {} if (MK.busy) return; spMake(); quiet(); }));
async function pcRead(pc) { if (!pc || !oldS('pc|' + pc)) return; const r = await spCall('GET', SPC + '/settings?id=' + encodeURIComponent(pc)); SP.pcset[pc] = spOk(r) ? r.j.computer : SP.pcset[pc] ?? null; spMake(); quiet(); }

/* ---------- writing ---------- */
const spDraw = () => { spMake(); fillAll(); draw(); };
const putW = async (k, id, url, body, words) => { const r = await spCall('POST', SPR + url, { workspaceId: id, ...body }); if (!spOk(r)) return words(r.j.error, r.j) || NOTS(); if (['src', 'ctx', 'env'].includes(k)) SP[k][id] = r.j; else await READ[k](id); spMake(); return true; };
const memWhy = (e, j) => ({ 'empty-text': wsT('Écris la note, ou retire-la.', 'Write the note, or remove it.'), 'too-long': wsT(`${j.max || 240} caractères au plus.`, `${j.max || 240} characters at most.`), 'too-many': wsT(`${j.max || 200} notes au plus dans un espace.`, `${j.max || 200} notes at most in a workspace.`), 'store-unreadable': wsT('Le fichier des notes est illisible : rien n’a été changé.', 'The file of the notes cannot be read: nothing was changed.') })[e];
const insWhy = (e, j) => ({ 'too-long': wsT(`${j.max || 4000} caractères au plus.`, `${j.max || 4000} characters at most.`), 'folder-missing': wsT('Le dossier de l’espace est introuvable.', 'The folder of the workspace cannot be found.'), 'no-folder': wsT('Cet espace n’a pas de dossier.', 'This workspace has no folder.'), 'folder-shared': wsT('Un autre espace utilise ce dossier : AGENTS.md ne peut pas dire deux choses.', 'Another workspace uses this folder: AGENTS.md cannot say two things.'), 'agents-write-failed': wsT('AGENTS.md n’a pas pu être écrit.', 'AGENTS.md could not be written.') })[e];
const srcWhy = e => ({ duplicate: wsT('Ce nom est déjà pris.', 'This name is already used.'), changed: wsT('La liste a changé entre-temps. Réessaie.', 'The list changed in the meantime. Try again.'), unavailable: wsT('Cette source n’est plus dans Apps.', 'This source is not in Apps any more.'), limit: wsT('Trop de sources dans cet espace.', 'Too many sources in this workspace.') })[e];
const envWhy = (e, j) => ({ 'name-required': wsT('Donne-lui un nom.', 'Give it a name.'), 'name-taken': wsT('Ce nom est déjà pris.', 'This name is already used.'), 'computer-required': wsT('Choisis un ordinateur cloud.', 'Choose a cloud computer.'), 'bad-repo': wsT('Écris le dépôt sous la forme propriétaire/nom.', 'Write the repository as owner/name.'), 'repo-twice': wsT('Ce dépôt est déjà là.', 'This repository is already there.'), 'too-many-repos': wsT('5 dépôts au plus.', '5 repositories at most.'), 'bad-branch': wsT('Ce nom de branche n’est pas valide.', 'This branch name is not valid.'), 'bad-variable': wsT('Un nom de variable contient des lettres, des chiffres et _, sans commencer par un chiffre.', 'A variable name has letters, digits and _, and does not start with a digit.'), 'bad-value': wsT('Cette valeur est trop longue ou a plusieurs lignes.', 'This value is too long or has several lines.'), 'variable-twice': wsT('Cette variable est déjà là.', 'This variable is already there.'), 'too-many-variables': wsT('30 variables au plus.', '30 variables at most.'), 'looks-secret': wsT('On dirait un secret : mets-le dans le Coffre.', 'This looks like a secret: put it in the Vault.'), 'script-secret': wsT('Le script semble contenir une clé ou un mot de passe : mets-le dans le Coffre.', 'The script seems to hold a key or a password: put it in the Vault.'), 'bad-script': wsT('Le script est trop long (4 000 caractères au plus).', 'The script is too long (4,000 characters at most).'), 'too-many-environments': wsT('10 environnements au plus.', '10 environments at most.'), 'store-unreadable': wsT('Les environnements sont illisibles. Rien n’a été changé.', 'The environments cannot be read. Nothing was changed.'), always_on_limit: wsT('Ton offre n’a plus d’ordinateur « toujours éveillé ».', 'Your plan has no more “always awake” computer.'), invalid_network_allow: wsT('Un des sites n’est pas une adresse publique, ou il y en a plus de 20.', 'One of the sites is not a public address, or there are more than 20.'), computer_not_ready: wsT('Cet ordinateur démarre. Réessaie dans un instant.', 'This computer is starting. Try again in a moment.'), forbidden: wsT('Seul le propriétaire de cet ordinateur peut le modifier.', 'Only the owner of this computer can change it.'), rate_limited: wsT('Trop de changements d’affilée. Réessaie dans une minute.', 'Too many changes in a row. Try again in a minute.') })[e];
/* an environment is saved whole, from what the server last said */
const envPut = (id, eid, change) => { const e = structuredClone(SP.env[id].environments.find(x => x.id === eid)); change(e); return putW('env', id, 'workspace-environments', { op: 'save', environment: e }, envWhy); };
/* when a computer is awake and what it reaches belong to the computer: everything on it follows */
const pcPut = async (pc, body) => { const r = await spCall('POST', SPC + '/settings/set', { id: pc, ...body }); if (!spOk(r)) return envWhy(r.j.error) || NOTS(); SP.pcset[pc] = r.j.computer; spMake(); return true; };
const coreSave = async (id, patch) => { if (await spHost('save', id, patch) !== true) return false; spList(); spMake(); return true; };
const chooseL = async (op, x, l) => { if (await spHost(op, x.id, l) !== true) return false; spList(); spMake(); return true; };
MK.put.space = async (x, f, v) => {
  const p = f.split('.'), n = +p[1];
  if (f === 't') return v ? coreSave(x.id, { name: v.slice(0, 60) }) : wsT('Un espace a besoin d’un nom.', 'A workspace needs a name.'); if (f === 'd') return v.length > 280 ? wsT('280 caractères au plus.', '280 characters at most.') : coreSave(x.id, { desc: v });
  if (p[0] === 'instr') return putW('instr', x.id, 'workspace-instructions', { text: x.instr.text, alsoAgents: x.instr.alsoAgents === true }, insWhy);
  if (f === 'mem.on') return putW('mem', x.id, 'workspace-memory', { op: 'prefs', useInChats: v }, memWhy); if (p[0] === 'mem') return putW('mem', x.id, 'workspace-memory', { op: 'edit', id: x.mem.l[p[2]].id, [p[3] === 'tag' ? 'tag' : 'text']: v }, memWhy);
  if (p[0] === 'skills') return chooseL('setSkills', x, x.skills.filter(s => s.on).map(s => s.n)); if (p[0] === 'apps') return chooseL('setApps', x, x.apps.filter(a => a.on && !a.need).map(a => a.slug));
  if (p[0] === 'src') { const s = x.src.l[p[2]]; return putW('src', x.id, 'workspace-sources', { rev: x.src.rev, action: 'edit', id: s.id, name: s.n, enabled: s.on }, srcWhy); }
  if (p[0] === 'vault') { const r = await spCall('POST', SPV + 'grant', { id: x.vault[n].id, grant: 'workspace:' + x.id, on: v }); if (!spOk(r)) return r.j.message || NOTS(); await READ.vault(); spMake(); return true; }
  if (p[0] === 'envs') { const e = x.envs[n]; if (p[2] === 'pc') { const c = SP.pcs?.list.find(y => y.id === v); if (!c) return NOTS(); const r = await envPut(x.id, e.id, o => { o.computer = { id: c.id, name: c.name }; }); pcRead(c.id); return r; } return envPut(x.id, e.id, o => { if (p[2] === 'n') o.name = v; if (p[2] === 'ctx') o.context[p[3]] = v; if (p[2] === 'vars') o.variables[p[3]].value = v; if (p[2] === 'script') o.script = v; }); }
  return false;
};

/* ---------- the lists ---------- */
const layS = (en, fr, plural, icon, more) => ({ en, fr, plural, icon, view: 'gallery', page: true, main: [['title']], secs: [], std: ['title'], sort: 'title', status: 'state', ...more });
Object.assign(LAY, { space: layS('Workspace', 'Espace de travail', ['Workspaces', 'Espaces de travail'], 'folder', { cols: ['state', 'chats', 'made', 'seen'] }), space_chat: layS('Chat', 'Chat', ['Chats', 'Chats'], 'messages-square', { view: 'list', cols: ['space', 'who', 'state', 'seen'] }) });
const nS = (k, l) => F1(k, l, 'number'), liveS = () => MK.recs.space.filter(x => !x.arch), allC = () => liveS().flatMap(x => x.chats.map(c => ({ ...c, x }))).sort((a, b) => b.at - a.at);
const TABSP = () => [
  { key: 'space', label: T1n('space'), title: 'title', fields: [F1('title', wsT('Nom', 'Name')), F1('desc', wsT('À quoi il sert', 'What It Is For')), F1('state', wsT('État', 'Status'), 'choice', OP(WST.slice(0, 4).map(s => [s[1], s[1], s[2]]))), nS('chats', 'Chats'), nS('made', wsT('Créations', 'Creations')), F1('seen', wsT('Dernier usage', 'Last Used')), nS('at0', 'Date')] },
  { key: 'space_chat', label: 'Chats', title: 'title', sort: 'modified', dir: -1, fields: [F1('title', 'Chat'), F1('space', wsT('Espace', 'Workspace'), 'choice', OP([])), F1('who', wsT('Avec', 'With'), 'choice', OP([])), F1('state', wsT('État', 'Status'), 'choice', OP(Object.values(CHST).map(([l, c]) => [l, l, c]))), F1('seen', wsT('Dernier message', 'Last Message'))] }];
const T1n = k => LAY[k].plural[LANG === 'fr' ? 1 : 0], whoT = c => c.who.length ? c.who.join(', ') : 'Kaby', seenT = t => t ? agoT(t) : wsT('Nouveau', 'New');
const optsOf = (d, f, l) => { const q = fld(d, f); q.o = [...new Set(l)]; q.keys = Object.fromEntries(q.o.map(x => [x, x])); };
const spFill = () => { const cs = allC(); optsOf(T1('space_chat'), 'space', liveS().map(x => x.t)); optsOf(T1('space_chat'), 'who', cs.map(whoT)); return {
  space: MK.recs.space.filter(x => !x.arch || S.name === x.id).map(x => rowB(x.id, { at: x.at, title: x.t, desc: x.d, state: wsWord(x)[1], chats: x.chats.length, made: x.nm, seen: seenT(x.last), at0: x.last, fav: x.fav })),
  space_chat: cs.map(c => rowB(c.id, { at: c.at, title: c.t, space: c.x.t, who: whoT(c), state: CHST[c.st][0], seen: agoT(c.at), sid: c.x.id })) }; };
const open1 = x => h(opensR('space', x.id));
SMART.space = { ex: wsT('dossier introuvable', 'folder missing'), flags: [['idle', wsT('Pas utilisé depuis un mois', 'Not used for a month'), /not used|quiet|pas utilise|inutilise/, r => r.at0 < Date.now() - 2592e6, 6]], tots: [['n', T1n('space'), l => numF(l.length)], ['c', 'Chats', l => numF(l.reduce((a, r) => a + r.chats, 0))]], show: { at0: v => v ? new Date(v).toLocaleDateString(LANG === 'fr' ? 'fr-FR' : 'en-GB') : '' }, lead: r => { const x = M('space', r.name); return (x ? picW(x, 'sm') : '') + two(h(r.title), h(r.desc)); },
  tile: r => { const x = M('space', r.name); if (!x) return ''; return `<article class="mag" data-a="${open1(x)}"><header>${picW(x)}<span class="sp"></span>${x.fav ? `<i class="mkst" title="${wsT('Favori', 'Favourite')}">${ic('star', 15)}</i>` : ''}${wsBdg(x)}<button class="ib" data-a="wsmore:${h(x.id)}" aria-label="${wsT('Plus sur', 'More about')} ${h(x.t)}" aria-haspopup="menu">${ic('ellipsis', 16)}</button></header><a href="#" data-a="${open1(x)}">${h(x.t)}</a><small>${x.last ? wsT('Utilisé ', 'Used ') + agoT(x.last) : wsT('Pas encore utilisé', 'Not used yet')}</small><p>${h(x.d)}</p><footer class="mtm"><span>${plu(x.chats.length, 'chat')}</span><span>${creationNotice() ? creationNumber(x.nm) + ' ' + wsT('créations', 'creations') : plu(x.nm, wsT('création', 'creation'))}</span><span class="sp"></span>${btnS('wsnew:' + x.id, wsT('Nouveau chat', 'New chat'), 'soft', 'plus')}</footer></article>`; } };
SMART.space_chat = { ex: wsT('devis', 'quote'), flags: [], tots: [['n', 'Chats', l => numF(l.length)]], show: SMART.space.show, lead: r => { const x = M('space', r.sid); return (x ? picW(x, 'sm') : '') + two(h(r.title), h(r.space)); }, tile: r => { const x = M('space', r.sid); if (!x) return ''; const a = 'wschat:' + h(r.name); return `<article class="mag" data-a="${a}"><header>${picW(x)}<span class="sp"></span>${bdg(r.state, Object.values(CHST).find(c => c[0] === r.state)[1])}</header><a href="#" data-a="${a}">${h(r.title)}</a><small>${h(r.space)}</small><p>${wsT('Avec', 'With')} ${h(r.who)}, ${r.seen}</p></article>`; } };

/* ---------- the home ---------- */
const WAITW = { 'Waiting for approval': wsT('attend ton accord', 'waits for your approval'), 'Plan awaiting review': wsT('te montre son plan', 'shows you its plan'), 'Waiting for answer': wsT('attend ta réponse', 'waits for your answer') };
const chatS = (c, more = '') => `${more}${whoT(c)}, ${agoT(c.at)}${c.cat ? ', ' + wsT(CATF[c.cat]?.[0] || c.cat, c.cat) : ''}`, CATF = { Feature: ['fonctionnalité', 'Feature'], Fix: ['correctif', 'Fix'], Research: ['recherche', 'Research'], Integration: ['intégration', 'Integration'], Data: ['données', 'Data'], Cleanup: ['nettoyage', 'Cleanup'] };
const spTodo = () => [...allC().filter(c => c.st === 'wait').map(c => it(picW(c.x, 'sm'), c.t, `${c.x.t}, ${agoT(c.at)}. ${whoT(c)} ${WAITW[c.why] || wsT('t’attend', 'waits for you')}`, btnS('wschat:' + c.id, wsT('Répondre', 'Answer'), 'dark'))), ...liveS().filter(x => x.miss).map(x => it(picW(x, 'sm'), x.t, wsT('Son dossier n’est plus sur cet ordinateur', 'Its folder is not on this computer any more'), btnS('wsto:' + x.id + '|ctx', wsT('Voir', 'Look'), 'dark'))), ...liveS().flatMap(x => x.goals.filter(g => g.phase === 'blocked').map(g => it('target', g.n || wsT('Objectif', 'Goal'), `${x.t}. ${g.why || wsT('Bloqué', 'Blocked')}`, btnS('wschat:' + g.sid, wsT('Ouvrir', 'Open'), 'dark'))))];
/* what the figures of this computer say, nothing guessed: a workspace that has no rule, one that is not used */
const SPNO = 'kybernos.spaces.no.v1', spNo = () => { try { return JSON.parse(localStorage.getItem(SPNO) || '[]'); } catch { return []; } };
const spIdeas = () => { const no = spNo(), l = liveS(), a = l.filter(x => x.chats.length >= 5 && x.instr && !x.instr.text && !no.includes('ins:' + x.id)).sort((p, q) => q.chats.length - p.chats.length)[0], b = l.filter(x => x.last && x.last < Date.now() - 7776e6 && !no.includes('old:' + x.id)).sort((p, q) => p.last - q.last)[0], end = (id, act, w) => `<button class="ib" data-a="wsno:${h(id)}" aria-label="${wsT('Ne plus proposer', 'Do not suggest again')}" title="${wsT('Ne plus proposer', 'Do not suggest again')}">${ic('x', 16)}</button>` + btnS(act, w, 'dark');
  return [a && it(picW(a, 'sm'), wsT(`Dis à Kaby comment travailler dans ${a.t}`, `Tell Kaby how to work in ${a.t}`), wsT(`${a.chats.length} chats, et aucune instruction : tu répètes sans doute les mêmes choses`, `${a.chats.length} chats, and no instruction: you probably repeat the same things`), end('ins:' + a.id, 'wsto:' + a.id + '|ctx', wsT('Écrire', 'Write'))), b && it(picW(b, 'sm'), wsT(`Ranger ${b.t} ?`, `Put ${b.t} away?`), wsT(`Dernier message ${agoT(b.last)}. Rien n’est supprimé`, `Last message ${agoT(b.last)}. Nothing is deleted`), end('old:' + b.id, 'wsarch:' + b.id, wsT('Archiver', 'Archive')))].filter(Boolean); };
const kpiS = (t, n, sub, format = numF) => `<div class="card kpi"><span>${t}</span><strong>${format(n)}</strong><small>${sub}</small></div>`;
const spPanels = () => Object.assign(PANELS, {
  p1: figure('space', T1n('space'), l => numF(l.length), () => plu(MK.recs.space.filter(x => x.arch).length, wsT('archivé', 'archived'), wsT('archivés', 'archived'))), p2: figure('space_chat', 'Chats', l => numF(l.length), () => wsT(`${allC().filter(c => c.st === 'run').length} au travail`, `${allC().filter(c => c.st === 'run').length} working now`)),
  p3: [wsT('Objectifs', 'Goals'), 1, () => kpiS(wsT('Objectifs', 'Goals'), liveS().flatMap(x => x.goals).filter(g => g.phase === 'active').length, wsT('en cours', 'in progress')), ['space']], p4: [wsT('Créations', 'Creations'), 1, () => kpiS(wsT('Créations', 'Creations'), liveS().reduce((a, x) => a + x.nm, 0), creationNotice() || wsT('fichiers livrés dans les chats', 'files delivered in chats'), creationNumber), ['space']],
  p6: [wsT('Reprendre', 'Continue'), 2, () => { const l = allC().filter(c => c.st !== 'wait').slice(0, 5); return l.length ? lines(l.map(c => it(picW(c.x, 'sm'), c.t, chatS(c, c.x.t + ', '), (c.st ? bdg(...CHST[c.st]) : '') + go1, 'wschat:' + c.id))) : `<p class="hint">${wsT('Aucun chat pour l’instant.', 'No chat yet.')}</p>`; }, ['space']],
  p7: [wsT('Objectifs en cours', 'Goals in Progress'), 2, () => { const l = liveS().flatMap(x => x.goals.filter(g => g.phase === 'active' || g.phase === 'paused').map(g => goalL(g, x.t).replace(/<i class="mkg".*?<\/i>/, ''))).slice(0, 5); return l.length ? lines(l) : `<p class="hint">${wsT('Aucun objectif en cours.', 'No goal in progress.')}</p>`; }, ['space']],
  p8: [wsT('Dernières créations', 'Latest Creations'), 2, () => { const l = Object.entries(SP.made).filter(([id]) => M('space', id) && !M('space', id).arch).flatMap(([, m]) => m).sort((a, b) => b.at - a.at).slice(0, 5); return l.length ? lines(l.map(madeL)) : `<p class="hint">${wsT('Ce que Kaby crée dans les chats arrive ici.', 'What Kaby makes in the chats shows here.')}</p>`; }, ['space']] });
