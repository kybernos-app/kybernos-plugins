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
const KW = { open: false, tab: 'chat', dock: false, x: null, y: null, st: '', sid: '', why: '', ask: null, side: '', draft: '', n: 0, said: 'null', on: false };
try { Object.assign(KW, (({ x, y, dock }) => ({ x, y, dock: dock === true }))(JSON.parse(localStorage.getItem('kb-kaby-window')) || {})); } catch { /* the place it had is a comfort */ }
const kwKeep = () => { try { localStorage.setItem('kb-kaby-window', JSON.stringify({ x: KW.x, y: KW.y, dock: KW.dock })); } catch { /* same */ } };
/* beside a ticket that shows its own chat the window never floats over it */
const kwDocked = () => KW.open && !small() && (KW.dock || !!$('#hck'));
const kwName = () => S.app || APP.name;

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
  if ($('#kb1')) A.kshut?.(); document.body.classList.remove('nav'); Object.assign(KW, { open: true, tab: KCHAT ? tab : 'com', side: '' }); drawKw(); kwSession(); if (!KW.on) kwFollow(); drawSide();
}
function kwShut() { if (!KW.open) return; BR = null; Object.assign(KW, { open: false, ask: null, side: '', draft: '' }); drawKw(); kwFollow(); isBoard() ? draw() : drawSide(); }
function kaby({ text = '', skill = '', at = null, label = '', send = false, side = '' } = {}) {
  if (!KCHAT && !at) return false;
  if (BR) BR = null; kwOpen(); KW.side = side;
  if (at) { KW.ask = { at, label, q: text, q0: text.length, skill }; drawKw(); const e = $('.pk'); if (e) kwAside(e); if (send) cTake(true); else $('#brq')?.focus({ preventScroll: true }); }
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
    <textarea id="brq" rows="${Math.max(3, Math.min(8, Math.ceil(q.q0 / 44) || 0))}" aria-label="${T('What should change?')}" placeholder="${T('What should change here?')}"></textarea><div>${KALONE ? '' : `<button class="bt soft" data-a="bnote">${kwt('Noter sans envoyer', 'Note without sending')}</button>`}<span class="sp"></span><button class="bt dark" data-a="brgo">${ic('kaby-comment')}<span>${KALONE ? kwt('Mettre dans le message', 'Put in the message') : T('Ask Kaby')}</span></button></div>${!KW.ask && BR.t && !KALONE ? bTools() : ''}`; }
  if (BR) return `<p>${kwt('Clique sur ce que tu veux changer.', 'Click what you want to change.')}</p><div class="cmb">${b('bwhole', 'message-square-plus', T('Comment on the whole page'))}${isBoard() && !KALONE ? b('badd', 'plus', T('Add Block')) + (BOARDS[bkey()] ? b('bstd', 'undo-2', T('Reset')) : '') : ''}</div>`;
  return SIDES[KW.side]?.() || '';
}
function kwComments() {
  const n = cOpen().length, l = CM.filter(c => (c.st === 'resolved') === (cTab === 'done')).reverse(), here = l.filter(cHere), other = l.filter(c => !cHere(c)), notes = CM.filter(c => c.st === 'note').length;
  return `<div class="cmb"><button class="chip" aria-pressed="${cTab === 'open'}" data-a="ctab:open">${kwt('Ouverts', 'Open')} ${n}</button><button class="chip" aria-pressed="${cTab === 'done'}" data-a="ctab:done">${kwt('Résolus', 'Resolved')} ${CM.length - n}</button><span class="sp"></span>${notes > 1 ? `<button class="bt dark" data-a="kwnotes">${kwt(`Envoyer les ${notes} notes`, `Send the ${notes} notes`)}</button>` : ''}</div>
  ${here.length ? `<h4>${T('On this page')}</h4>${here.map(thread).join('')}` : `<p class="hint">${cTab === 'open' ? kwt('Rien sur cette page. Montre une partie de l’écran et écris ce qu’il faut changer.', 'Nothing on this page. Point at a part of the screen and write what should change.') : T('No resolved comment on this page.')}</p>`}${other.length ? `<h4>${T('On other pages')}</h4>${other.map(thread).join('')}` : ''}`;
}
A.kwnotes = async () => { const r = await cAct('send', { ids: CM.filter(c => c.st === 'note').map(c => c.cid) }); if (r.ok && KCHAT) { KW.tab = 'chat'; drawKw(); } };
/* each part of the window is written again only when it changed, so what is being typed stays under the fingers */
const kwPut = (e, s) => { if (e._s === s) return; e._s = s; e.innerHTML = s; };
function drawKw() {
  let x = $('#kw'); const b = document.body.classList, dock = kwDocked(); b.toggle('kwon', KW.open); b.toggle('kwdock', dock); b.toggle('brushing', !!BR); if (!KW.open) { x?.remove(); $('#pins')?.remove(); return kwFrames(); }
  if (!x) { x = document.createElement('section'); x.id = 'kw'; x.setAttribute('role', 'dialog'); x.setAttribute('aria-label', 'Kaby'); x.innerHTML = '<header></header><div class="tabs" role="tablist"></div><div id="br"></div><div id="kwb"></div>'; document.body.append(x); }
  const n = cOpen().length, tab = (k, t) => `<button role="tab" aria-selected="${KW.tab === k}" data-a="kwtab:${k}">${t}</button>`, act = document.activeElement, id = x.contains(act) && (act.id || act.dataset.a), sel = act?.selectionStart, body = $('#kwb'), top = body.scrollTop;
  x.className = (dock ? 'dock' : '') + (small() && BR && !BR.t && !BR.all ? ' aim' : '');
  kwPut($('header', x), `<span class="kwn">${ic('kaby-comment', 19)}<b>Kaby</b><small>${h(kwName())}</small></span><button class="ib${BR ? ' on' : ''}" data-a="kwpick" aria-pressed="${!!BR}" aria-label="${kwt('Montrer une partie de l’écran', 'Point at a part of the screen')}">${ic('message-square-plus', 18)}</button>${$('#hck') || small() ? '' : `<button class="ib" data-a="kwdock" aria-pressed="${KW.dock}" aria-label="${KW.dock ? kwt('Rendre flottant', 'Let it float') : kwt('Fixer à droite', 'Keep on the right')}">${ic(KW.dock ? 'minimize-2' : 'panel-right', 18)}</button>`}<button class="ib" data-a="kwshut" aria-label="${T('Close')}">${ic('x', 18)}</button>`);
  kwPut($('.tabs', x), KALONE ? '' : (KCHAT ? tab('chat', 'Chat') : '') + tab('com', `${kwt('Commentaires', 'Comments')} <small>${n}</small>`));
  const s = $('#br'), box = () => $('#brq'); kwPut(s, kwStrip()); s.hidden = !s._s; if (box() && box().value !== (KW.ask || BR).q) box().value = (KW.ask || BR).q;
  body.className = KW.tab === 'com' ? 'cml' : 'chat';
  kwPut(body, KW.tab === 'com' ? kwComments() : KW.st === 'on' ? '<div id="kwc"></div>' : KW.st === 'bad' ? `<p role="status">${h(KW.why)}</p><button class="bt soft" data-a="kwagain">${T('Try again')}</button>` : `<p role="status">${T('Opening the chat…')}</p>`);
  body.scrollTop = top; if (id && !x.contains(document.activeElement)) { const e = document.getElementById(id) || $(`[data-a="${CSS.escape(id)}"]`, x); e?.focus({ preventScroll: true }); if (sel != null && e?.setSelectionRange) e.setSelectionRange(sel, sel); }
  kwPlace(); pins(); kwFrames();
}
function kwPlace() {
  const x = $('#kw'); if (!x) return; if (small() || kwDocked()) { x.style.left = x.style.top = ''; return; } const w = x.offsetWidth, H = x.offsetHeight;
  x.style.left = Math.max(8, Math.min(KW.x ?? 1e5, innerWidth - w - 18)) + 'px'; x.style.top = Math.max(8, Math.min(KW.y ?? 1e5, innerHeight - H - 18)) + 'px';
}
/* the window steps aside of the part that was picked, when there is room */
function kwAside(el) {
  const x = $('#kw'); if (!x || small() || kwDocked()) return; const r = el.getBoundingClientRect(), b = x.getBoundingClientRect(); if (r.left >= b.right || r.right <= b.left || r.top >= b.bottom || r.bottom <= b.top) return;
  const L = r.left - b.width - 14, R = r.right + 14; if (R + b.width < innerWidth - 8) KW.x = R; else if (L > 8) KW.x = L; kwPlace();
}
Object.assign(A, {
  kwshut: kwShut, kwtab: t => { KW.tab = t; drawKw(); }, kwdock: () => { KW.dock = !KW.dock; kwKeep(); drawKw(); drawSide(); }, kwpick: () => { KW.ask = null; bPicking(!BR); },
  brush: () => { BSEEN = true; if (KW.open) return kwShut(); kwOpen(); bPicking(true); },
});
document.addEventListener('pointerdown', e => {
  const g = e.target.closest?.('#kw>header'); if (!g || e.target.closest('button') || small() || kwDocked()) return; const x = $('#kw'), b = x.getBoundingClientRect(), dx = e.clientX - b.left, dy = e.clientY - b.top; e.preventDefault(); g.setPointerCapture(e.pointerId);
  const mv = m => { KW.x = m.clientX - dx; KW.y = m.clientY - dy; kwPlace(); }, up = () => { g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); kwKeep(); };
  g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
});
addEventListener('resize', () => KW.open && drawKw());
/* a click in the chat, which is outside this frame: the page answers to clicks again. (Not its focus: the chat takes it by itself when it opens, and nothing could be pointed at.) */
try {
  const out = parent !== window && parent.document, leave = e => { if (BR && !BR.t && !BR.all && e.target.closest?.('[data-kb="kaby-chat"]')) bPicking(false); };
  if (out) { out.addEventListener('pointerdown', leave, true); addEventListener('pagehide', () => out.removeEventListener('pointerdown', leave, true)); }
} catch { /* another origin */ }
PARTS.after.push(() => { if (KW.open && kwDocked() !== document.body.classList.contains('kwdock')) drawKw(); });
