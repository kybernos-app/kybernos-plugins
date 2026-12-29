/* kybernos-db screens: the window of Kaby, the same over every app. Everything a person asks goes through it: a part of the page they point at (comment.js), an import, an idea on a record, a free message.
   The chat in it is DSH's own, with its tools, connectors, approvals and models: nothing of it is drawn here. The window around this frame draws it over the room kept for it (`#kwc`, client.js, ScreenFrame);
   `kwFollow` says where that is and when something comes over it. One chat per app, made the first time the window opens (screen-comments.mjs, `open`). It opens without running a model.

     kaby()                                    the window, on its chat
     kaby({ text, skill })                     the words are put in the message box, after « /skill »: read by the person, never sent
     kaby({ at, label, text, skill })          the same, about something: the words stay in the window, with « Note without sending » and « Ask Kaby »
     kaby({ at, label, text, skill, send: 1 }) sent at once: only when the person has just read these words
   `at` is a place the host knows: { object, record?, field? }, { screen: 'words' } or { file: 'words' }. The answer is false when Kaby cannot be shown here: the caller keeps its own way. */
const kwt = (fr, en) => kt(fr, en);
const KCHAT = QS.get('chat') === '1' && parent !== window;
/* an app without a database (Skills): no comment is kept, what is said about a part of the page goes in the message box */
const KALONE = KCHAT && !DB;
const KW = { open: false, tab: 'chat', st: '', sid: '', why: '', ask: null, side: '', paused: null, draft: '', n: 0, said: 'null', on: false };
const kabyChat = () => KCHAT && !!DB;
const kwCompact = APP.id === 'products' && kabyChat();
const kwIcon = APP.id === 'products' ? 'sparkles' : 'kaby-comment';
const kabySelecting = () => kabyChat() && !!(BR || KW.ask);
const kwDocked = () => KW.open && !small();
const kwName = () => S.app || APP.name;

// Keep the grip outside the parent frame's chat overlay. Resize the room, not the chat session.
const kwSizeKey = 'kb.module.chat.width';
let kwPreferred = 0;
try { kwPreferred = Number(localStorage.getItem(kwSizeKey)) || 0; } catch { /* storage disabled */ }
function kwBounds(viewport, preferred) {
  const max = Math.max(320, Math.min(800, viewport - 600));
  const fallback = Math.round(Math.max(340, Math.min(380, viewport * 0.33)));
  return { max, width: Math.round(Math.max(320, Math.min(max, preferred || fallback))) };
}
function kwSize(grip, value = kwPreferred) {
  const { max, width } = kwBounds(innerWidth, value);
  document.body.style.setProperty('--kw-width', width + 'px');
  grip.setAttribute('aria-valuemax', max);
  grip.setAttribute('aria-valuenow', width);
  return width;
}
function kwGrip(panel) {
  const grip = document.createElement('div');
  grip.id = 'kwResize'; grip.tabIndex = 0;
  grip.title = kwt('Redimensionner Kaby', 'Resize Kaby');
  grip.setAttribute('role', 'separator'); grip.setAttribute('aria-label', grip.title);
  grip.setAttribute('aria-orientation', 'vertical'); grip.setAttribute('aria-valuemin', 320);
  panel.append(grip);
  let drag = null;
  function save(width) {
    kwPreferred = width;
    try { localStorage.setItem(kwSizeKey, String(width)); } catch { /* session only */ }
  }
  grip.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary) return;
    grip.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, start: panel.offsetWidth };
  };
  grip.onpointermove = e => {
    if (drag?.id === e.pointerId) kwSize(grip, Math.max(320, drag.start + e.clientX - drag.x));
  };
  grip.onpointerup = e => {
    if (drag?.id !== e.pointerId) return;
    if (e.clientX !== drag.x) save(kwSize(grip, Math.max(320, drag.start + e.clientX - drag.x)));
    else kwSize(grip);
    drag = null;
  };
  grip.onlostpointercapture = () => { if (drag) { drag = null; kwSize(grip); } };
  grip.ondblclick = () => { save(0); kwSize(grip); };
  grip.onkeydown = e => {
    const w = panel.offsetWidth;
    const value = { ArrowLeft: w - 16, ArrowRight: w + 16, Home: 320, End: innerWidth }[e.key];
    if (typeof value !== 'number') return;
    e.preventDefault(); e.stopPropagation(); save(kwSize(grip, value));
  };
}

/* ---------- the chat ---------- */
async function kwSession() {
  if (!KCHAT || KW.st === 'on' || KW.st === 'wait') return; KW.st = 'wait'; drawKw();
  const r = await api('POST', '/comment', { db: DB, op: 'open', app: APP.id, name: kwName() });
  Object.assign(KW, r.ok ? { st: 'on', sid: r.session } : { st: 'bad', why: r.error === 'no_chat' ? T('The chats cannot be reached right now.') : why(r) }); drawKw(); kwFollow(); kwDraft();
}
A.kwagain = () => { KW.st = ''; kwSession(); };
const kwOver = (b, q) => $$(q).some(x => { const r = x.getBoundingClientRect(); return r.width > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top; });
function kwFollow() {
  const live = KCHAT && KW.st === 'on', b = live && KW.open && KW.tab === 'chat' ? $('#kwc')?.getBoundingClientRect() : null;
  const m = live ? { session: KW.sid, view: 'chat', show: !!b && b.width > 0 && b.height > 40 && !kwOver(b, '#pop:not([hidden]),dialog[open],.nav #side'), ...(b ? { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) } : {}) } : null, s = JSON.stringify(m);
  if (s !== KW.said) { KW.said = s; parent.postMessage({ kbScreenChat: m, room: 'kaby' }, location.origin); }
  if (live && KW.open) { KW.on = true; requestAnimationFrame(kwFollow); } else KW.on = false;
}
/* the message box is there a moment after the chat: asked again until it takes the words */
function kwDraft() {
  if (!KW.draft || !KW.open) return; const f = host('__KB_DRAFT__');
  if (KW.st === 'on' && f && f(KW.sid, KW.draft) === true) { KW.draft = ''; return; }
  if (f && KW.st !== 'bad' && KW.n++ < 60) return void setTimeout(kwDraft, 250);
  const t = KW.draft, ask = host('__KB_ASK__'); KW.draft = ''; if (ask) ask(t); else toast(T('Kaby answers in Kybernos: open this app there.'));
}

/* ---------- the window ---------- */
function kwOpen(tab = 'chat') {
  if ($('#kb1')) A.kshut?.(); document.body.classList.remove('nav'); Object.assign(KW, { open: true, tab: KCHAT ? tab : 'com', side: '', paused: null }); drawKw(); kwSession(); if (!KW.on) kwFollow(); drawSide();
}
function kwShut() { if (!KW.open) return; BR = null; Object.assign(KW, { open: false, ask: null, side: '', paused: null, draft: '' }); drawKw(); kwFollow(); isBoard() ? draw() : drawSide();
  const trigger = $('#side [data-a="kabyopen"]') || $('#side [data-a="brush"]');
  (trigger?.getClientRects().length && innerWidth > 760 ? trigger : $('#main .burger'))?.focus({ preventScroll: true });
}
function kaby({ text = '', skill = '', at = null, label = '', send = false, side = '' } = {}) {
  if (!KCHAT && !at) return false;
  if (BR) BR = null; kwOpen(); KW.side = side;
  if (at) { KW.ask = { at, label, q: text, q0: text.length, skill }; drawKw(); if (send) cTake(true); else $('#brq')?.focus({ preventScroll: true }); }
  else { drawKw(); if (text || skill) { Object.assign(KW, { draft: (skill ? '/' + skill + ' ' : '') + text, n: 0 }); kwDraft(); } }
  return true;
}
/* bringing rows in: Kaby reads a file, a link or a text with the skill for it. The table read here, without a model, stays one click away */
const importWithKaby = () => S.page === 'doc' && !!D() && kaby({ skill: 'app-import', text: kwt(`Importe dans « ${D().plural} » (table ${D().key}) : `, `Import into “${D().plural}” (table ${D().key}): `), side: 'imp' });
const SIDES = { imp: () => `<p>${kwt('Joins un fichier, ou colle un lien ou un texte, puis envoie.', 'Attach a file, or paste a link or a text, then send.')} <button class="lk2" data-a="imptable">${kwt('Coller un tableau moi-même', 'Paste a table myself')}</button></p>`,
  rule: () => `<p>${kwt('Dis-la comme à un collègue : « Si…, alors… ». Kaby garde un brouillon, que tu relis et actives dans Règles.', 'Say it as to a colleague: “If…, then…”. Kaby keeps a draft, which you read and switch on in Rules.')} <button class="lk2" data-a="rform">${kwt('La remplir ici, sans conversation', 'Fill it in here, without a chat')}</button></p>` };

function kwStrip() {
  const q = KW.ask || (BR && (BR.t || BR.all) ? BR : null), b = (a, i, t) => `<button class="bt soft" data-a="${a}">${ic(i)}<span>${t}</span></button>`;
  if (q) { const l = KW.ask ? KW.ask.label : BR.t || T('Whole page'); return `<div>${KW.ask?.skill ? `<b class="chip">${ic('sparkles', 14)}/${h(KW.ask.skill)}</b>` : ''}<b class="chip">${ic('message-square-plus', 14)}<span>${h(l)}</span></b>${!KW.ask && BR.t && wider() ? `<button class="ib" data-a="bwide" aria-label="${T('Select the section around')}">${ic('expand', 15)}</button>` : ''}<span class="sp"></span><button class="ib" data-a="bshut" aria-label="${kwt('Retirer cette partie', 'Remove this part')}">${ic('x')}</button></div>
    <textarea id="brq" rows="${Math.max(3, Math.min(8, Math.ceil(q.q0 / 44) || 0))}" aria-label="${T('What should change?')}" placeholder="${T('What should change here?')}"></textarea><div>${KALONE ? '' : `<button class="bt soft" data-a="bnote">${kabyChat() ? kwt('Noter', 'Save note') : kwt('Noter sans envoyer', 'Note without sending')}</button>`}<span class="sp"></span><button class="bt dark" data-a="brgo">${ic(kwIcon)}<span>${KALONE ? kwt('Mettre dans le message', 'Put in the message') : T('Ask Kaby')}</span></button></div>${!KW.ask && BR.t && !KALONE ? bTools() : ''}`; }
  if (BR) {
    const hint = kabyChat() ? `<p class="kaby-hint" role="status">${small() ? kwt('Touche une carte, une colonne ou un champ, puis décris la modification.', 'Tap a card, column or field, then describe the change.') : kwt('Clique sur une carte, une colonne ou un champ dans la page, puis décris la modification.', 'Click a card, column or field on the page, then describe the change.')}</p>` : `<p>${kwt('Clique sur ce que tu veux changer.', 'Click what you want to change.')}</p>`;
    if (kwCompact) return hint;
    return hint + `<div class="cmb">${b('bwhole', 'message-square-plus', T('Comment on the whole page'))}${isBoard() && !KALONE ? b('badd', 'plus', T('Add Block')) + (BOARDS[bkey()] ? b('bstd', 'undo-2', T('Reset')) : '') : ''}</div>`;
  }
  return SIDES[KW.side]?.() || '';
}
function kabyModes() {
  if (!kabyChat() || (kwCompact && (KW.tab !== 'chat' || KW.side))) return '';
  const selecting = kabySelecting(), chat = !selecting && KW.tab === 'chat';
  return `<div class="kaby-modes" role="group" aria-label="${kwt('Mode de Kaby', 'Kaby mode')}">
    <button type="button" data-a="kabyview:chat" aria-pressed="${chat}">${ic('message-circle', 16)}Chat</button>
    <button type="button" data-a="kwpick" aria-pressed="${selecting}" title="${kwt('Choisis un élément de la page pour demander une modification.', 'Choose an item on the page to request a change.')}">${ic('scan-line', 16)}${kwt('Sélectionner un élément', 'Select element')}</button></div>`;
}
function kabyTabs() {
  const tab = (k, t) => `<button role="tab" aria-selected="${KW.tab === k}" data-a="kwtab:${k}">${t}</button>`;
  if (KALONE || kwCompact) return '';
  const n = cOpen().length;
  return (APP.solo ? '' : tab('com', `${kwt('Commentaires', 'Comments')} <small>${n}</small>`)) + ((APP.rules || APP.id === 'crm') && DB && APP.id !== 'skills' ? tab('actions', 'Actions') + tab('know', kwt('Savoir', 'Knowledge')) : '');
}
/* Chat and the compact options menu preserve a non-empty draft on the same page. */
function kabyLeave(keep) {
  if (!kabyChat() || !kabySelecting()) return;
  if (keep && (KW.ask || BR).q?.trim()) KW.paused = { key: cKey(), target: BR, ask: KW.ask };
  else KW.paused = null;
  KW.ask = null;
  if (BR) bPicking(false); else drawKw();
}
function kabyCanResume(saved) {
  if (!saved || saved.key !== cKey()) return false;
  const target = saved.target, el = target?.el;
  if (!el) return !!(saved.ask || target?.all || target?.t);
  // A virtualized list can reuse a connected node for a different record.
  return el.isConnected && $('#main')?.contains(el) && target.t === bName(el) && target.path?.join('/') === pathOf(el).join('/');
}
function kwComments() {
  const n = cOpen().length, l = CM.filter(c => (c.st === 'resolved') === (cTab === 'done')).reverse(), here = l.filter(cHere), other = l.filter(c => !cHere(c)), notes = CM.filter(c => c.st === 'note').length;
  return `<div class="cmb"><button class="chip" aria-pressed="${cTab === 'open'}" data-a="ctab:open">${kwt('Ouverts', 'Open')} ${n}</button><button class="chip" aria-pressed="${cTab === 'done'}" data-a="ctab:done">${kwt('Résolus', 'Resolved')} ${CM.length - n}</button><span class="sp"></span>${notes > 1 ? `<button class="bt dark" data-a="kwnotes">${kwt(`Envoyer les ${notes} notes`, `Send the ${notes} notes`)}</button>` : ''}</div>
  ${here.length ? `<h4>${T('On this page')}</h4>${here.map(thread).join('')}` : `<p class="hint">${cTab === 'open' ? kwt('Rien sur cette page. Montre une partie de l’écran et écris ce qu’il faut changer.', 'Nothing on this page. Point at a part of the screen and write what should change.') : T('No resolved comment on this page.')}</p>`}${other.length ? `<h4>${T('On other pages')}</h4>${other.map(thread).join('')}` : ''}`;
}
A.kwnotes = async () => { const r = await cAct('send', { ids: CM.filter(c => c.st === 'note').map(c => c.cid) }); if (r.ok && KCHAT) { KW.tab = 'chat'; drawKw(); } };
/* each part of the window is written again only when it changed, so what is being typed stays under the fingers */
const kwPut = (e, s) => { if (e._s === s) return; e._s = s; e.innerHTML = s; };
// The host keeps the chat mounted (including its draft) while this frame owns the only visible editor.
function drawKw() {
  if (kabyChat() && KW.paused && KW.paused.key !== cKey()) KW.paused = null;
  const aim = !!(BR && !BR.t && !BR.all);
  window.frameElement?.toggleAttribute('data-kaby-open', KW.open);
  const main = $('#main'); if (main) main.inert = KW.open && small() && !aim;
  let x = $('#kw'); const b = document.body.classList, dock = kwDocked(); b.toggle('kwon', KW.open); b.toggle('kwdock', dock); b.toggle('brushing', !!BR); if (!KW.open) { x?.remove(); $('#pins')?.remove(); return kwFrames(); }
  if (!x) { x = document.createElement('section'); x.id = 'kw'; x.setAttribute('role', 'dialog'); x.setAttribute('aria-label', 'Kaby'); x.innerHTML = '<header></header><div class="tabs" role="tablist"></div><div id="br"></div><div id="kwb"></div>'; document.body.append(x); kwGrip(x); }
  if (dock) kwSize($('#kwResize'));
  const act = document.activeElement, id = x.contains(act) && (act.id || act.dataset.a), sel = act?.selectionStart, body = $('#kwb'), top = body.scrollTop;
  x.className = (dock ? 'dock' : '') + (small() && aim ? ' aim' : '');
  const tools = kwCompact ? kabyTools() : kabyChat() ? '' : `<button class="ib${BR ? ' on' : ''}" data-a="kwpick" aria-pressed="${!!BR}" aria-label="${kwt('Montrer une partie de l’écran', 'Point at a part of the screen')}">${ic('message-square-plus', 18)}</button>`;
  kwPut($('header', x), `<span class="kwn">${ic(kwIcon, 19)}<b>Kaby</b><small>${h(kwName())}</small></span>${tools}<button class="ib" data-a="kwshut" aria-label="${T('Close')}">${ic('x', 18)}</button>`);
  kwPut($('.tabs', x), kabyTabs());
  const s = $('#br'), box = () => $('#brq');
  const selecting = kabySelecting(), help = selecting && !aim && !KALONE ? `<p class="kaby-hint" role="status">${kwt('Les notes sont conservées dans Commentaires, sans envoi à Kaby.', 'Notes are saved in Comments without sending a request to Kaby.')}</p>` : '';
  kwPut(s, (kabyChat() ? kabyModes() : '') + kwStrip() + help); s.hidden = !s._s; if (box() && box().value !== (KW.ask || BR).q) box().value = (KW.ask || BR).q;
  body.className = KW.tab === 'chat' ? 'chat' : 'cml';
  kwPut(body, selecting ? '' : KW.tab === 'actions' ? modulePanel() : KW.tab === 'know' ? knowPanel() : KW.tab === 'com' ? kwComments() : KW.st === 'on' ? '<div id="kwc"></div>' : KW.st === 'bad' ? `<p role="status">${h(KW.why)}</p><button class="bt soft" data-a="kwagain">${T('Try again')}</button>` : `<p role="status">${T('Opening the chat…')}</p>`);
  body.scrollTop = top; if (id && !x.contains(document.activeElement)) { const e = document.getElementById(id) || $(`[data-a="${CSS.escape(id)}"]`, x); e?.focus({ preventScroll: true }); if (sel != null && e?.setSelectionRange) e.setSelectionRange(sel, sel); }
  pins(); kwFrames();
}
// Secondary Products tools remain accessible, without a permanent tab strip.
function kabyTools() {
  const back = KCHAT && KW.tab !== 'chat';
  return (back ? `<button class="ib" data-a="kabyview:chat" aria-label="Chat">${ic('message-circle', 18)}</button>` : '') + `<button class="ib" data-a="kabyMore" aria-label="${kwt('Options de Kaby', 'Kaby options')}" aria-controls="pop" aria-expanded="false" aria-haspopup="true">${ic('ellipsis', 18)}</button>`;
}
if (kwCompact) {
  A.kabyMore = (_, el) => {
    const entries = [[kwt('Commentaires', 'Comments') + ' · ' + cOpen().length, 'com'], ['Actions', 'actions'], [kwt('Savoir', 'Knowledge'), 'know']];
    if (KCHAT && KW.side) entries.unshift(['Chat', 'chat']);
    const whole = !KW.ask && !BR?.q && BR ? '<hr>' + mi('', T('Comment on the whole page'), 'bwhole') + (isBoard() ? mi('', T('Add Block'), 'badd') + (BOARDS[bkey()] ? mi('', T('Reset'), 'bstd') : '') : '') : '';
    pop(el, entries.map(([label, key]) => mi('', label, 'kabyview:' + key, { on: KW.tab === key && !BR })).join('') + whole, { right: 1, w: 240 });
  };
}
Object.assign(A, {
  kwshut: kwShut,
  kwtab: t => { if (!kwCompact && t !== 'chat') KW.paused = null; if (kabySelecting()) kabyLeave(kwCompact || t === 'chat'); KW.tab = t; drawKw(); if (t === 'actions') moduleLoad(); if (t === 'know') knowLoad(); },
  kwpick: () => {
    if (!kabyChat()) { KW.ask = null; bPicking(!BR); return; }
    if (kabySelecting()) return;
    KW.tab = 'chat'; KW.side = '';
    const saved = KW.paused; KW.paused = null;
    if (!kabyCanResume(saved)) { bPicking(true); return; }
    BR = saved.target; KW.ask = saved.ask; drawKw(); $('#brq')?.focus({ preventScroll: true });
  },
  kabyview: tab => {
    if (tab !== 'chat') { KW.side = ''; return A.kwtab(tab); }
    if (kabyChat() && kabySelecting()) kabyLeave(true);
    KW.tab = 'chat'; KW.side = ''; drawKw();
  },
  kabyopen: () => A.brush(),
  brush: () => { BSEEN = true; if (KW.open) return kwShut(); kwOpen(); if (!KCHAT) bPicking(true); },
});
addEventListener('resize', () => KW.open && drawKw());
/* a click in the chat, which is outside this frame: the page answers to clicks again. (Not its focus: the chat takes it by itself when it opens, and nothing could be pointed at.) */
try {
  const out = parent !== window && parent.document, leave = e => { if (BR && !BR.t && !BR.all && e.target.closest?.('[data-kb="kaby-chat"]')) bPicking(false); };
  const escape = e => {
    if (!KW.open || e.key !== 'Escape' || e.defaultPrevented || e.isComposing || BR || KW.ask) return;
    if (e.target.closest?.('[data-kb="kaby-chat"]') && !out.querySelector('dialog[open],[role="menu"]')) { e.preventDefault(); kwShut(); }
  };
  if (out) {
    out.addEventListener('pointerdown', leave, true); out.addEventListener('keydown', escape);
    addEventListener('pagehide', () => { out.removeEventListener('pointerdown', leave, true); out.removeEventListener('keydown', escape); });
  }
} catch { /* another origin */ }
PARTS.after.push(() => { if (KW.open && kwDocked() !== document.body.classList.contains('kwdock')) drawKw(); });

/* The queue belongs to the module, not to personal scheduled tasks. */
const MA = { items: [], events: [], busy: false, error: '', edit: null };
const maEvent = key => ({ low: kwt('Stock au seuil ou en dessous', 'Stock reaches reorder level'), paid: kwt('Commande payée', 'Order paid'), company: kwt('Entreprise créée ou modifiée', 'Company created or updated'), create: kwt('Création', 'Created'), update: kwt('Modification', 'Updated') }[key] || '') + (['create', 'update'].includes(key) ? ' · ' + MA.object : '');
async function moduleLoad(action = 'list', extra = {}) {
  if (MA.busy) return;
  MA.busy = true;
  if (!MA.events.length) drawKw();
  try {
    const r = await api('POST', '/rules', { db: DB, app: APP.id, op: 'actions', action, ...extra });
    if (!r.ok) { MA.error = r.error === 'forbidden' ? kwt('Accès administrateur requis.', 'Administrator access required.') : why(r); if (r.error === 'forbidden') Object.assign(MA, { items: [], events: [], edit: null }); }
    else { Object.assign(MA, { items: r.items, events: r.events, object: r.object, error: '' }); if (action !== 'list') MA.edit = null; }
  } catch { MA.error = kwt('Service indisponible.', 'Service unavailable.'); }
  finally { MA.busy = false; if (KW.open && KW.tab === 'actions') drawKw(); }
}
function modulePanel() {
  const bt = (a, text, primary = false) => `<button class="bt ${primary ? 'dark' : 'soft'}" data-a="${a}">${text}</button>`;
  const e = MA.edit, error = MA.error ? `<p role="alert">${h(MA.error)}</p>` : '';
  if (!MA.events.length) return MA.busy ? `<p role="status">${kwt('Chargement…', 'Loading…')}</p>` : error + bt('marefresh', T('Try again'));
  const task = kwt('Tâche ponctuelle', 'One-time task'), auto = kwt('Automatisation', 'Automation');
  if (e) return `<div class="maq"><b>${e.kind === 'task' ? task : auto}</b>${e.kind === 'automation' ? `<label>${kwt('Quand', 'When')}<select id="maev">${MA.events.map(k => `<option value="${k}"${k === e.event ? ' selected' : ''}>${h(maEvent(k))}</option>`).join('')}</select></label>` : ''}
    <label>${kwt('Demande pour Kaby', 'Request for Kaby')}<textarea id="matxt" maxlength="1500" rows="5" placeholder="${APP.id === 'crm' ? kwt('Recherche le site, le secteur et l’effectif.', 'Find the website, industry and headcount.') : APP.id === 'sales' ? kwt('Prépare le bon de livraison.', 'Prepare the delivery note.') : APP.id === 'products' ? kwt('Prépare un réassort.', 'Prepare a restock plan.') : kwt('Décris le résultat attendu.', 'Describe the expected result.')}">${h(e.text)}</textarea></label>
    <p>${kwt('Brouillon uniquement. Aucun envoi automatique.', 'Draft only. Nothing is sent automatically.')}</p>${error}<div class="cmb">${bt('masave', kwt('Enregistrer', 'Save'), true)}${bt('macancel', kwt('Annuler', 'Cancel'))}</div></div>`;
  const rows = MA.items.map(i => `<div class="maq"><small>${i.kind === 'task' ? task : i.kind === 'draft' ? kwt('À relire', 'Review') : i.active ? kwt('Active', 'Active') : kwt('Désactivée', 'Off')}</small>${i.event ? `<b>${h(maEvent(i.event))}</b>` : ''}<span>${h(i.text)}</span>${i.ref ? `<small>${h(i.ref)} · ${h(new Date(i.at).toLocaleString(LANG))}</small>` : ''}
    <div class="cmb">${i.kind === 'automation' ? bt('matoggle:' + i.id, i.active ? kwt('Suspendre', 'Pause') : kwt('Activer', 'Activate')) : bt('mause:' + i.id, KCHAT ? kwt('Vers le chat', 'Draft in chat') : kwt('Copier', 'Copy'), true)}${!i.active && i.kind !== 'draft' ? bt('maedit:' + i.id, kwt('Modifier', 'Edit')) : ''}${!i.active ? bt('maremove:' + i.id, kwt('Retirer', 'Remove')) : ''}</div></div>`);
  return `<div class="cmb">${bt('manew:task', '+ ' + task)}${bt('manew:automation', '+ ' + auto)}${bt('marules', kwt('Règles métier', 'Business rules'))}</div>${error}<div class="cmb"><b>${kwt('À traiter', 'Work queue')} · ${rows.length}</b><span class="sp"></span>${bt('marefresh', kwt('Actualiser', 'Refresh'))}</div>${rows.join('') || `<p class="hint">${kwt('Les demandes de ce module apparaîtront ici. Rien ne sera envoyé sans toi.', 'Requests for this module appear here. Nothing is sent without you.')}</p>`}`;
}
const maFind = id => MA.items.find(i => i.id === id);
Object.assign(A, {
  maopen: () => { kwOpen(); A.kwtab('actions'); }, marefresh: () => moduleLoad(),
  marules: () => { kwShut(); A.nav('rules'); },
  manew: kind => { if (!MA.events.length) return moduleLoad(); MA.edit = { kind, text: '', event: MA.events[0] }; drawKw(); $('#matxt').focus(); },
  maedit: id => { MA.edit = { ...maFind(id) }; drawKw(); $('#matxt').focus(); },
  macancel: () => { MA.edit = null; drawKw(); },
  masave: () => {
    const { id, kind } = MA.edit, text = $('#matxt').value.trim(), event = $('#maev')?.value;
    if (!text) return $('#matxt').focus();
    moduleLoad(id ? 'edit' : 'create', { id, kind, event, text });
  },
  matoggle: id => { const i = maFind(id); if (i.active || confirm(kwt('Préparer un brouillon à chaque nouvel événement ? Aucun envoi automatique.', 'Prepare a draft for each new event? Nothing is sent automatically.') + '\n' + maEvent(i.event) + '\n' + i.text)) moduleLoad('toggle', { id, active: !i.active }); },
  maremove: id => { if (confirm(kwt('Retirer cette demande ?', 'Remove this request?'))) moduleLoad('remove', { id }); },
  mause: async id => {
    const i = maFind(id), text = [APP.name, i.ref, i.text, kwt('Vérifie la situation actuelle. Prépare seulement un brouillon, sans modification ni envoi.', 'Check the current state. Prepare a draft only, without changing or sending anything.')].filter(Boolean).join('\n');
    if (!KCHAT) { try { await navigator.clipboard.writeText(text); toast(kwt('Copié', 'Copied')); } catch { prompt(kwt('À copier', 'Copy this'), text); } return; }
    A.kwtab('chat');
    for (let n = 0; n < 30 && KW.open && KW.tab === 'chat'; n++) {
      if (KW.st === 'on' && host('__KB_DRAFT__')?.(KW.sid, text) === true) return;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    if (KW.open && KW.tab === 'chat') { MA.error = kwt('Chat indisponible. Demande conservée.', 'Chat unavailable. Request kept.'); KW.tab = 'actions'; drawKw(); }
  },
});
addEventListener('input', e => { if (!MA.edit) return; if (e.target.id === 'matxt') MA.edit.text = e.target.value; if (e.target.id === 'maev') MA.edit.event = e.target.value; });

/* What Kaby is told in the chat of this module: kept per app of one database, off until an administrator turns it on (modules/module-knowledge.mjs). */
const KN = { r: null, busy: false, error: '', edit: null };
const knKind = k => ({ memory: kwt('Mémoire', 'Memory'), lesson: kwt('Leçon', 'Lesson'), skill: kwt('Compétence', 'Skill') }[k]);
const knNow = () => (KN.r?.db === DB ? KN.r : null);
async function knowLoad(action = 'list', extra = {}) {
  if (KN.busy) return;
  const db = DB;
  KN.busy = true;
  if (!knNow()) { Object.assign(KN, { r: null, edit: null, error: '' }); drawKw(); }
  try {
    const r = await api('POST', '/module-knowledge', { db, app: APP.id, action, ...extra });
    if (r.ok) { Object.assign(KN, { r: { ...r, db }, error: '' }); if (action !== 'list') KN.edit = null; }
    else KN.error = { forbidden: kwt('Accès administrateur requis.', 'Administrator access required.'), duplicate: kwt('Déjà présent.', 'Already there.'), too_many: kwt('Limite atteinte : retire d’abord un élément.', 'Limit reached: remove an item first.'), unknown_skill: kwt('Cette compétence n’est plus approuvée.', 'This skill is no longer approved.') }[r.error] || why(r);
  } catch { KN.error = kwt('Service indisponible.', 'Service unavailable.'); }
  finally { KN.busy = false; if (KW.open && KW.tab === 'know') drawKw(); }
}
function knowPanel() {
  const bt = (a, text, primary = false) => `<button class="bt ${primary ? 'dark' : 'soft'}" data-a="${a}">${text}</button>`;
  const r = knNow(), e = KN.edit, error = KN.error ? `<p role="alert">${h(KN.error)}</p>` : '';
  if (!r) return KN.busy ? `<p role="status">${kwt('Chargement…', 'Loading…')}</p>` : error + bt('knagain', T('Try again'));
  if (e) return `<div class="maq"><b>${knKind(e.kind)}</b><label>${e.kind === 'skill' ? kwt('Compétence approuvée', 'Approved skill') : kwt('Ce que Kaby doit savoir ici', 'What Kaby should know here')}${e.kind === 'skill' ? `<select id="kntxt">${r.skills.map(s => `<option value="${h(s.name)}"${s.name === e.text ? ' selected' : ''}>${h(s.title)}</option>`).join('')}</select>` : `<textarea id="kntxt" maxlength="600" rows="5">${h(e.text)}</textarea>`}</label>
    <p>${kwt('Visible par ceux qui ont accès à ce module. N’écris aucun secret.', 'Visible to those who can open this module. Do not write secrets.')}</p>${error}<div class="cmb">${bt('knsave', kwt('Enregistrer', 'Save'), true)}${bt('kncancel', kwt('Annuler', 'Cancel'))}</div></div>`;
  const rows = r.items.map(i => `<div class="maq"><small>${knKind(i.kind)}${i.available === false ? ' · ' + kwt('Indisponible, non transmise', 'Unavailable, not shared') : ''}</small><span>${h(i.kind === 'skill' ? r.skills.find(s => s.name === i.text)?.title || i.text : i.text)}</span><small>${i.by ? h(i.by) + ' · ' : ''}${h(new Date(i.at).toLocaleDateString(LANG))}</small>
    ${r.edit ? `<div class="cmb">${i.kind === 'skill' ? '' : bt('knedit:' + i.id, kwt('Modifier', 'Edit'))}${bt('knremove:' + i.id, kwt('Retirer', 'Remove'))}</div>` : ''}</div>`);
  return `<div class="maq"><b>${r.on ? kwt('Transmis à Kaby dans ce module', 'Shared with Kaby in this module') : kwt('Non transmis à Kaby', 'Not shared with Kaby')}</b><p>${kwt('Propre à ce module. Ta mémoire personnelle n’est ni lue ni modifiée.', 'For this module only. Your personal memory is neither read nor changed.')}</p>${r.edit ? `<div class="cmb">${bt('kntoggle', r.on ? kwt('Désactiver', 'Turn off') : kwt('Activer', 'Turn on'), !r.on)}</div>` : ''}</div>
    ${r.edit ? `<div class="cmb">${['memory', 'lesson', ...(r.skills.length ? ['skill'] : [])].map(k => bt('knnew:' + k, '+ ' + knKind(k))).join('')}</div>` : ''}${error}${rows.join('') || `<p class="hint">${kwt('Rien pour ce module.', 'Nothing for this module yet.')}</p>`}`;
}
Object.assign(A, {
  knagain: () => knowLoad(),
  kntoggle: () => { const r = knNow(); if (r) knowLoad('toggle', { on: !r.on }); },
  knnew: kind => { const r = knNow(); if (!r) return; Object.assign(KN, { error: '', edit: { kind, text: kind === 'skill' ? r.skills[0]?.name || '' : '' } }); drawKw(); $('#kntxt')?.focus(); },
  knedit: id => { const i = knNow()?.items.find(x => x.id === id); if (!i) return; Object.assign(KN, { error: '', edit: { id, kind: i.kind, text: i.text } }); drawKw(); $('#kntxt')?.focus(); },
  kncancel: () => { Object.assign(KN, { error: '', edit: null }); drawKw(); },
  knsave: () => { const { id, kind } = KN.edit, text = $('#kntxt').value.trim(); if (!text) return $('#kntxt').focus(); knowLoad(id ? 'edit' : 'add', { id, kind, text }); },
  knremove: id => { if (confirm(kwt('Retirer cet élément ?', 'Remove this item?'))) knowLoad('remove', { id }); },
});
addEventListener('input', e => { if (KN.edit && e.target.id === 'kntxt') KN.edit.text = e.target.value; });
