/* ---------- Kaby's brush: point at something, say what to change ---------- */
const cmt = (fr, en) => kt(fr, en);
let BR = null;
const PICK = '.lt,.kb,.kb article,.gl,.gc,.hd,.pg,.rf,.rw,.pk .fw,.dn,.ld,.tm,aside,.bk,.bn,.lh>span,.lr>span,.lr>a,.seg,.lq,.pl1,.product-facets section,[data-fd],.fs,.cs,.kb>section,.rp th:not(.n),.rp td:not(.n),.hd h1,.gh,.prow';
const WHOLE = () => T('Whole page'), bHome = () => S.app + ' ' + T('home');
const bCtx = () => S.page !== 'doc' ? bHome() : S.name ? S.dt + ' ' + T('form') : `${S.dt} ${VIEWS[S.view][0].replace(' ' + T('View'), '').toLowerCase()}`;
/* the record a card shows, by its title */
const cardOf = el => { const a = (el.closest('[data-a^="openRec:"]') || $('[data-a^="openRec:"]', el))?.dataset.a, i = a ? a.indexOf('/') : -1, t = i < 0 ? '' : titleOf(a.slice(8, i), a.slice(i + 1)); return t ? ` “${String(t).slice(0, 80)}”` : ''; };
function bName(el) {
  const d = D(), kids = el.parentElement ? [...el.parentElement.children] : [];
  for (const [q, n] of [['.dn', T('Progress ring')], ['.ld', T('Status figures')], ['.tm', T('Side figures')], ['.lt', T('Table')], ['.rw', T('Report')], ['.kb', T('Board')], ['.kb article,.gc', T('Card') + cardOf(el)], ['.gl', cmt('Cartes', 'Cards')], ['.pg,.rf', T('Page footer')], ['.hd', T('Header')], ['.fw', T('Record')], ['aside', T('Record details')]]) if (el.matches(q)) return n;
  if (el.matches('.bk')) return `${T('Block “')}${bTitle(board()[$$('.bk').indexOf(el)] || {}) || T('Free text')}”`; if (el.matches('.bn')) return T('Summary'); if (el.matches('.seg')) return T('View selector'); if (el.matches('.prow')) return T('Filter bar'); if (el.matches('.gh')) return T('Grouping'); if (el.matches('.lq')) return T('Search'); if (el.matches('.cs')) return T('Comments and audit trail');
  if (el.matches('[data-fd]')) return `${T('Field “')}${fld(d, el.dataset.fd)?.l}”`; if (el.matches('.fs')) return `${T('Section “')}${$('h3,.sh', el)?.innerText || T('Details')}”`; if (el.matches('.kb>section')) return `${T('Column “')}${$('h3', el).childNodes[1]?.textContent || ''}”`;
  if (el.matches('.lr>*')) { const x = $('.lh').children[kids.indexOf(el)]; return `${T('Column “')}${x?.innerText.trim() || 'ID'}”`; } if (el.matches('.rp td,.rp th')) return `${T('Column “')}${$$('.rp th')[kids.indexOf(el)]?.innerText || 'ID'}”`; if (el.matches('.lh>*')) return `${T('Column “')}${el.innerText.trim()}”`;
  if (el.matches('.product-facets section')) return `${T('Quick filter “')}${$('h4 span', el).innerText.trim()}”`;
  if (el.matches('.pl1')) return `${T('Quick filter “')}${el.innerText.trim() || el.getAttribute('aria-label') || T('This part')}”`; return el.innerText.trim().slice(0, 40) || T('This part');
}
/* Kaby Comment: click a part, write in the window of Kaby (kaby.js). The comments are those of the app (screen-comments.mjs): kept by the host, sent to one chat, answered and taken back there.
   The first words of a comment say where it was made, « [page › part] », so the person, Kaby and the other screens read the same place. */
const CM = []; let cTab = 'open', cHot = 0, cRe = 0, cDraft = '';
const CSTA = { draft: 'note', sent: 'work', applied: 'applied', question: 'question', declined: 'fail', resolved: 'resolved' };
const cKey = () => S.page !== 'doc' ? 'home' : S.name ? S.dt + '#' + S.name : S.dt + '/' + S.view;
const cHere = c => c.key === cKey();
const cOpen = () => CM.filter(c => c.st !== 'resolved');
let ROWC = null;
const ofRow = id => { if (!ROWC) { ROWC = new Map(); CM.forEach(c => { if (c.at.record && !c.at.field && !c.t && !c.whole) ROWC.get(c.at.record)?.push(c) || ROWC.set(c.at.record, [c]); }); } return ROWC.get(id) || []; };
const PLACE = /^\[([^\]\n]{1,90}?) › ([^\]\n]{1,120})\]\s*/;
function cIn(c) {
  const m = PLACE.exec(c.messages[0]?.text || ''), d = BYKEY[c.at.object], v = m && Object.entries(VIEWS).find(([, x]) => m[1].endsWith(x[0].replace(' ' + T('View'), '').toLowerCase()))?.[0], home = !!m && m[1] === bHome(), f = d && c.at.field && vf(d).find(x => x.k === c.at.field), all = !!m && m[2] === WHOLE();
  return { id: +c.id.slice(1), cid: c.id, at: c.at, ctx: m ? m[1] + (c.at.record ? ' · ' + (c.name.record || '') : '') : c.name.object + (c.at.record ? ' · ' + (c.name.record || '') : ''), t: m ? (all ? '' : m[2]) : f ? (c.at.record ? `${T('Field “')}${f.l}”` : `${T('Column “')}${f.l}”`) : '', whole: all, key: !d ? 'none' : home ? 'home' : c.at.record ? d?.name + '#' + c.at.record : d?.name + '/' + (v || 'list'), nav: { home: home || !d, dt: d?.name, view: v || 'list', name: c.at.record || null }, st: CSTA[c.status] || 'note', undo: c.undo !== null, undone: c.undone === true, msgs: c.messages.map((x, i) => ({ by: x.who === 'kaby' ? 'Kaby' : T('You'), at: x.at, text: i || !m ? x.text : x.text.slice(m[0].length) })) };
}
let cSeen = '';
async function cRead() {
  const r = await api('GET', '/comments' + qs({})); if (!r.ok) return false; const s = JSON.stringify(r.comments), was = new Map(CM.map(c => [c.id, c.st])); if (s === cSeen) return true; cSeen = s;
  CM.splice(0, CM.length, ...r.comments.map(cIn)); ROWC = null;
  const news = CM.filter(c => was.get(c.id) === 'work' && c.st !== 'work' && c.st !== 'resolved'); if (news.length) { await watch(); await readLayout(); if (!typing()) draw(); if (!KW.open) toast(news.at(-1).msgs.at(-1).text); }
  if (KW.open) drawKw(); PARTS.heard?.(); drawSide(); return true;
}
setInterval(() => { if (document.visibilityState !== 'hidden' && CM.some(c => c.st === 'work')) cRead(); }, 4000);
/* one gesture, then the list as the host has it */
async function cAct(op, more) { const r = await api('POST', '/comment', { db: DB, op, ...(KCHAT && ['send', 'reply'].includes(op) ? { app: APP.id, name: kwName() } : {}), ...more }); if (!r.ok) toast(why(r)); await cRead(); if (S.name && !typing()) draw(); return r; }
/* the part of a comment on the page as it is drawn now */
function cEl(c) { if (!c.t || !cHere(c)) return null; return $$(PICK, $('#main')).find(x => bName(x) === c.t) || null; }
const CST = { note: T('Note'), work: T('Kaby is working'), applied: T('Applied'), question: T('Kaby asks'), fail: T('Not done'), resolved: T('Resolved') };
function thread(c) {
  const on = cHot === c.id, b = (a, t) => `<button class="lk" data-a="${a}:${c.id}">${t}</button>`;
  return `<article class="ct2${on ? ' on' : ''}" data-c="${c.id}"><button class="cth" data-a="cshow:${c.id}"><i>${c.id}</i><span>${h(c.t || T('Whole page'))}<small>${h(c.ctx)}</small></span><em class="s-${c.st}">${c.undone ? T('Undone') : CST[c.st]}</em></button>${c.msgs.map(m => `<p class="${m.by === 'Kaby' ? 'kb1' : ''}"><b>${h(m.by)}</b> <time>${agoL(m.at)}</time><br>${h(m.text)}</p>`).join('')}${cRe === c.id ? `<div class="crp"><input id="crq" aria-label="${T('Reply')}" placeholder="${T('Reply to Kaby...')}" value="${h(cDraft)}" autocomplete="off"><button class="bt dark" data-a="csend:${c.id}">${T('Send')}</button></div>` : ''}<div class="cta">${c.st === 'note' ? b('cask', T('Ask Kaby')) : ''}${['applied', 'question', 'fail'].includes(c.st) && cRe !== c.id ? b('creply', T('Reply')) : ''}${c.undo && !c.undone ? b('cundo', T('Undo')) : ''}${b('cres', c.st === 'resolved' ? T('Reopen') : T('Resolve'))}${c.st === 'note' ? b('cdel', T('Delete')) : ''}</div></article>`;
}
function pins() {
  let x = $('#pins'); if (!BR) { x?.remove(); return; } if (!x) { x = document.createElement('div'); x.id = 'pins'; document.body.append(x); }
  const m = $('#main').getBoundingClientRect(), pk = $('.pk')?.getBoundingClientRect(), seen = new Map();
  const s = cOpen().map(c => { const e = cEl(c); if (!e) return ''; const r = e.getBoundingClientRect(), k = seen.get(e) || 0; seen.set(e, k + 1); const X = Math.min(r.right, m.right - 6) - 13 - k * 27, Y = Math.max(r.top - 11, m.top + 2); if (r.bottom < 4 || r.top > innerHeight - 20 || r.right < m.left || r.left > m.right || pk && !e.closest('.pk') && X + 24 > pk.left) return ''; return `<button class="${cHot === c.id ? 'on' : ''}" data-a="cpin:${c.id}" aria-label="${T('Comment')} ${c.id} on ${h(c.t)}" style="left:${X}px;top:${Y}px">${c.id}</button>`; }).join('');
  if (x._s !== s) { x._s = s; x.innerHTML = s; }
}
function drawBr() { drawKw(); }
/* the frames around the parts, or none of them */
function kwFrames() { if (BR) return place(); frame('frh'); frame('frs'); $$('.pick').forEach(e => e.classList.remove('pick')); }
function bPicking(on) { BR = on ? { t: '', q: '', el: null, all: false, k: bCtx() + (S.name || '') + !!BOARDS[bkey()] } : null; cHot = 0; drawKw(); isBoard() ? draw() : drawSide(); }
/* like a comment on a page: a frame follows the pointer with the name of the part, a click keeps it and the window of Kaby asks what should change */
const wider = () => BR?.el?.isConnected && BR.el.parentElement.closest('#main') ? BR.el.parentElement.closest(PICK) : null;
const pathOf = el => { const p = []; for (; el && el.id !== 'main'; el = el.parentElement) p.unshift([...el.parentElement.children].indexOf(el)); return p; };
const small = () => innerWidth <= 900;
function choose(el, expand = false) {
  if (kabyChat() && !expand && el !== BR.el) BR.q = '';
  Object.assign(BR, { el, path: pathOf(el), t: bName(el), all: false }); KW.ask = null; if (KCHAT) KW.tab = 'chat'; drawBr();
  if (APP.id === 'products' && small()) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  place(); $('#brq').focus({ preventScroll: true });
}
A.bwide = () => { const w = wider(); if (w) choose(w, true); };
const frame = (id, el, name) => { let f = $('#' + id); if (!el) { f?.remove(); return; } if (!f) { f = document.createElement('div'); f.id = id; f.className = 'frm'; f.setAttribute('aria-hidden', 'true'); document.body.append(f); }
  const r = el.getBoundingClientRect(), m = (el.closest('.pk') || $('#main')).getBoundingClientRect();
  const footer = APP.id === 'products' && el.closest('.gl,.lt') ? $('#body>.pg')?.getBoundingClientRect() : null;
  const l = Math.max(r.left - 3, m.left + 1), t = Math.max(r.top - 3, m.top + 1), R = Math.min(r.right + 3, m.right - 1), B = Math.min(r.bottom + 3, m.bottom - 1, footer?.height ? footer.top : innerHeight, innerHeight - 1);
  f.hidden = R <= l || B <= t; f.style.cssText = `left:${l}px;top:${t}px;width:${R - l}px;height:${B - t}px`; f.classList.toggle('low', t < 26); f.innerHTML = `<b>${h(name)}</b>`;
  if (id === 'frh' && !f.hidden && l + 310 > innerWidth) {
    const tag = f.firstElementChild, overflow = tag.getBoundingClientRect().right - innerWidth + 6;
    if (overflow > 0) tag.style.transform = `translateX(-${Math.ceil(overflow)}px)`;
  }
};
function place() {
  if (!BR) { frame('frh'); frame('frs'); return; }
  if (BR.t && !BR.el?.isConnected) { const e = (BR.path || []).reduce((a, i) => a?.children[i], $('#main')); if (e?.matches(PICK) && e.id !== 'main') BR.el = e; else { BR.t = ''; BR.el = null; return drawBr(); } }
  if (!BR.t) BR.el = null; frame('frs', BR.el, BR.t); const hv = $('.pick'); frame('frh', hv && hv !== BR.el ? hv : null, hv ? bName(hv) : ''); pins();
}
new MutationObserver(() => { if (!BR) return; const k = bCtx() + (S.name || '') + !!BOARDS[bkey()]; if (k !== BR.k) { if (BR.k) { KW.paused = null; Object.assign(BR, { t: '', el: null, all: false, q: '' }); } BR.k = k; drawBr(); } else place(); }).observe($('#main'), { childList: true, subtree: true });
document.addEventListener('scroll', e => BR && !e.target.closest?.('#kw') && place(), { capture: true, passive: true }); addEventListener('resize', () => BR && place());
let BSEEN = false; // the icon winks until it has been tried once
A.bwhole = () => { if (kabyChat() && !BR.all) BR.q = ''; Object.assign(BR, { t: '', el: null, all: true }); if (KCHAT) KW.tab = 'chat'; drawBr(); $('#brq').focus(); };
A.bshut = () => { KW.ask = null; KW.paused = null; if (BR) Object.assign(BR, { t: '', el: null, all: false, q: '' }); drawBr(); };
A.ctab = t => { cTab = t; drawKw(); };
const cOf = id => CM.find(c => c.id === +id);
const cGo = c => { if (!cHere(c)) { const n = c.nav; if (!n.home && !DT[n.dt]) return false; go(n.home ? { page: 'home' } : n.name ? { dt: n.dt, name: n.name } : { dt: n.dt, view: n.view }); } return cHere(c); };
A.cshow = id => { const c = cOf(id); cHot = c.id; if (!cGo(c)) return drawKw(); drawKw(); const e = cEl(c); if (e) { e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 1600); } };
A.cpin = id => { kabyLeave(false); KW.paused = null; cHot = +id; cTab = 'open'; KW.tab = 'com'; drawKw(); $(`[data-c="${id}"]`)?.scrollIntoView({ block: 'nearest' }); };
A.cres = id => cAct(cOf(id).st === 'resolved' ? 'reopen' : 'resolve', { id: cOf(id).cid });
A.creply = id => { cRe = cHot = +id; cDraft = ''; drawKw(); $('#crq').focus(); };
A.csend = async id => { const v = cDraft.trim(); if (!v) return $('#crq').focus(); const r = await cAct('reply', { id: cOf(id).cid, text: v }); if (r.ok) { cRe = 0; cDraft = ''; drawKw(); } };
A.cundo = async id => { const r = await cAct('undo', { id: cOf(id).cid }); if (!r.ok) return; await watch(); await readLayout(); drawKw(); draw(); toast(r.kept.length ? T('Partly undone: what changed since is kept') : T('Undone: everything is back as it was')); };
A.cdel = id => cAct('delete', { id: cOf(id).cid });
A.cask = id => { const c = cOf(id); return c.st === 'note' ? cAct('send', { ids: [c.cid] }) : A.creply(id); };
/* what the host keeps of a place: the table, the record, the field when there is one */
function cAt() {
  const e = BR.el, d = D(); if (S.page !== 'doc') return { object: (BYKEY.bug || Object.values(BYKEY)[0]).key }; const at = { object: d.key }; if (S.name && S.name !== '*' && (!e || e.closest('.pk') || !S.peek)) at.record = real(S.name);
  const k = [...(e?.parentElement?.children || [])].indexOf(e), n = e?.dataset.fd || (e?.matches('.lh>span,.lr>span,.lr>a') ? [null, d.title, ...lcols(d).map(f => f.n), d.ref][k] : ''), f = n && fld(d, n); if (f?.k) at.field = f.k; return at;
}
async function cTake(send) {
  const own = KW.ask, q = (own || BR).q.trim(), skill = own?.skill; if (!q) return void $('#brq').focus();
  if (KALONE) { const t = `[${bCtx()} › ${(own ? own.label : BR.t || WHOLE()).replace(/[[\]\n]/g, ' ')}] ${q}`; BR = KW.ask = null; drawBr(); return void kaby({ text: t, skill }); }
  const r = await cAct('add', own ? { at: own.at, text: q } : { at: cAt(), text: `[${bCtx()} › ${(BR.t || WHOLE()).replace(/[[\]\n]/g, ' ')}] ${q}` }); if (!r.ok) return;
  kabyLeave(false);
  cHot = +r.id.slice(1); cTab = 'open'; KW.ask = null; if (BR) Object.assign(BR, { t: '', el: null, all: false, q: '' }); if (!send || !KCHAT) KW.tab = 'com'; drawBr(); drawSide(); if (send) await cAct('send', { ids: [r.id], ...(skill ? { skill } : {}) });
}
A.bnote = () => cTake(false);
A.brgo = () => cTake(true);
const cOut = e => BR && !e.target.closest('#kw,#pins,#pop,#dlg,#toast,#side,.burger,[data-a=shut],[data-a^="view:"]') && e.target.closest('#main');
const pickOf = e => cOut(e) ? e.target.closest('.bk') || e.target.closest(PICK) : null;
document.addEventListener('pointerover', e => { if (!BR) return; const p = pickOf(e); $$('.pick').forEach(x => x !== p && x.classList.remove('pick')); p?.classList.add('pick'); place(); });
['click', 'mousedown', 'pointerdown'].forEach(n => document.addEventListener(n, e => { if (!cOut(e)) return; const p = pickOf(e); if (n === 'click' || !p?.matches('.bk')) e.preventDefault(); e.stopImmediatePropagation(); if (n === 'click') p ? choose(p) : A.bwhole(); }, true));
document.addEventListener('input', e => { if (e.target.id === 'brq') (KW.ask || BR).q = e.target.value; if (e.target.id === 'crq') cDraft = e.target.value; });
document.addEventListener('keydown', e => {
  const t = e.target, typing = t.matches?.('input,textarea,select,[contenteditable=true]'); if ($('#dlg').open || popAt) return;
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && ['brq', 'crq'].includes(t.id)) { e.preventDefault(); e.stopImmediatePropagation(); t.id === 'brq' ? A.brgo() : A.csend(cRe); }
  else if (e.key === 'Escape' && (BR || KW.ask || t.closest?.('#kw') || (KW.open && !typing && !t.closest?.('.pk')))) { e.preventDefault(); e.stopImmediatePropagation(); if ($('#brq')) A.bshut(); else if (BR) bPicking(false); else kwShut(); }
  else if (/^c$/i.test(e.key) && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); A.brush(); }
}, true);

/* ---------- a tip on every button ---------- */
const TIPS = { save: T('Save the record (⌘S)'), add: () => `${T('Create:')} ${S.dt}`, addmore: T('Import from a file or a text'), filters: T('Filter the rows'), fclear: T('Remove all the filters'), more: T('Settings, saved views and permissions'), moreF: T('Rename, duplicate, print or delete'), refresh: T('Refresh the page'), appmenu: T('Change module or edit the sidebar'), brush: () => KW.open ? cmt('Fermer Kaby (C)', 'Close Kaby (C)') : cmt('Kaby : écris, ou montre une partie de l’écran (C)', 'Kaby: write, or point at a part of the screen (C)'), bnote: T('Keep the comment without asking Kaby'), bshut: T('Close without commenting'), cshow: T('Show this part of the page'), cpin: T('Open this comment'), cres: (a, t) => t === T('Reopen') ? T('Open this comment again') : T('Close this comment'), creply: T('Answer Kaby'), cundo: T('Take back what Kaby changed'), cask: T('Kaby makes this change'), csend: T('Send to Kaby'), ctab: a => a === 'done' ? T('Show the resolved comments') : T('Show the open comments'), bstd: T('Go back to the standard page'), badd: T('Add a number, a chart, a list or a text'), brgo: T('Kaby changes this view for you'), act: () => `${T('Set the status to')} ${S.draft?.[D().status] === D().act.to ? D().act.from : D().act.to}`, create: T('Create a linked record'), exp: T('Export these rows'), hsort: (a, t) => vst().sort === a ? (vst().dir < 0 ? T('Sorted down, click for up') : T('Sorted up, click for down')) : `${T('Sort by')} ${t}`, bwide: T('Select the section around'), bwhole: T('Write a comment for the whole page'), imp: T('Import from a file or a text'), impf: T('Choose files on this device'), impr: T('Sort the content into fields'), impgo: T('Import the complete rows'), nav: (a, t) => T('Open') + ' ' + (t || a), sec: (a, t, b) => (b.ariaExpanded === 'true' ? T('Fold') + ' ' : T('Unfold') + ' ') + t, fold: (a, t, b) => (b.ariaExpanded === 'true' ? T('Fold') + ' ' : T('Unfold') + ' ') + t, gfold: (a, t, b) => (b.ariaExpanded === 'true' ? T('Fold') : T('Unfold')) + ' ' + T('this group'), stf: a => vst().flt.some(f => f[0] === D().status && f[2] === a) ? T('Show every status') : `${T('Show only')} ${a}`, tab: (a, t) => `${T('Show')} ${t}`, ct: a => a === 'audit' ? T('See who changed what, and when') : T('Read and write comments'), conn: a => T('See the linked records'), openRec: (a, t) => `${T('Open')} ${t || a.slice(a.indexOf('/') + 1)}`, bopen: T('See these records'), bdr: a => `${T('Show')} ${a.slice(a.indexOf('|') + 1)}`, bfold: (a, t, b) => b.ariaExpanded === 'true' ? T('Hide the summary') : T('Show the summary'), like: (a, t, b) => b.classList.contains('on') ? T('Unpin') : T('Pin at the top'), likeF: (a, t, b) => b.classList.contains('on') ? T('Unpin') : T('Pin at the top'), liked: T('Show pinned rows only'), kadd: a => `${T('Add a')} ${S.dt} ${T('in')} ${a.split('|')[1]}`, addrow: T('Link another record'), undo: T('Cancel this change'), close: T('Close without saving'), discard: T('Leave without saving'), saveGo: T('Save, then continue'), bsave: T('Save this block'), czSave: T('Save for this table'), dset2: T('Save the settings'), esSave: T('Save the sidebar'), esStd: T('Go back to the standard sidebar'), copyexp: T('Copy the rows'), saveView2: T('Save this view'), rename2: T('Save the new name'), del2: T('Delete this record'), menu: T('Open the menu'), askf: T('Ask Kaby in a chat'), apps: T('Back to the applications'), byv: a => `${T('Show only')} ${a}`, rmore: T('Show more rows'), kmore: T('Show more cards'), cdel: T('Delete this note'), impk: T('Continue in a chat'), attach: T('Add files from this device') };
const tipOf = b => { const s = b.dataset.a || '', i = s.indexOf(':'), k = i < 0 ? s : s.slice(0, i), t = b.innerText.replace(/\s+/g, ' ').trim(), v = Object.hasOwn(TIPS, k) && TIPS[k]; let r = b.closest('.mini #side') ? b.getAttribute('aria-label') : v ? (typeof v === 'function' ? v(i < 0 ? '' : s.slice(i + 1), $('span', b)?.innerText.trim() || t, b) : v) : b.getAttribute('aria-label') || b.getAttribute('title') || b.dataset.tt || ''; if (!r && t) r = b.scrollWidth > b.clientWidth || !b.closest('#pop') ? t : ''; return b.disabled && r ? r + ' ' + T('(not available)') : r; };
let tipT, tipB = null; const tipEl = document.createElement('div'); tipEl.id = 'tip'; tipEl.setAttribute('role', 'tooltip'); tipEl.hidden = true;
function tipOff() {
  clearTimeout(tipT); tipEl.hidden = true;
  if (tipB?.dataset.tt) { tipB.title = tipB.dataset.tt; delete tipB.dataset.tt; }
  if (tipB) {
    const ids = (tipB.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== 'tip');
    if (ids.length) tipB.setAttribute('aria-describedby', ids.join(' ')); else tipB.removeAttribute('aria-describedby');
  }
  tipB = null;
}
// The parent paints the chat on top of the iframe. A higher z-index cannot cover it.
function tipPosition(r, w, h, chat, mini) {
  const clamp = (n, max) => Math.round(Math.max(6, Math.min(n, max - 6)));
  let x = clamp(mini ? r.right + 8 : r.left + (r.width - w) / 2, innerWidth - w);
  let y = mini ? r.top + (r.height - h) / 2 : r.bottom + 6;
  if (y + h + 6 > innerHeight) y = r.top - h - 6;
  if (chat?.height && x < chat.right && x + w > chat.left && y < chat.bottom && y + h > chat.top) {
    if (r.left >= chat.right) x = clamp(chat.right + 6, innerWidth - w);
    else y = r.top - h - 6;
  }
  return [x, clamp(y, innerHeight - h)];
}
function tipOn(b, ms) { if (tipB === b) return; const quick = !tipEl.hidden; tipOff(); tipB = b; if (b.title) { b.dataset.tt = b.title; b.removeAttribute('title'); }
  tipT = setTimeout(() => {
    if (!b.isConnected || !b.getClientRects().length || (b.getAttribute('aria-expanded') === 'true' && b.ariaHasPopup)) return tipOff();
    const t = tipOf(b); if (!t) return tipOff();
    const dialog = b.closest('dialog');
    (dialog || document.body).append(tipEl); tipEl.textContent = t; tipEl.hidden = false;
    b.setAttribute('aria-describedby', [b.getAttribute('aria-describedby'), 'tip'].filter(Boolean).join(' '));
    tipEl.style.left = '0px'; tipEl.style.top = '0px';
    const chat = !dialog && !b.closest('#pop') && $('#kwc')?.getBoundingClientRect();
    const [x, y] = tipPosition(b.getBoundingClientRect(), tipEl.offsetWidth, tipEl.offsetHeight, chat, b.closest('.mini #side'));
    tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
  }, quick ? 60 : ms);
}
document.addEventListener('pointerover', e => { if (e.pointerType === 'touch') return; const b = e.target.closest?.('button,.bs'); b && !BR?.t0 ? tipOn(b, 380) : tipOff(); });
document.addEventListener('focusin', e => { const b = e.target.closest?.('button'); if (b?.matches(':focus-visible')) tipOn(b, 380); else tipOff(); });
['pointerdown', 'keydown', 'wheel'].forEach(n => document.addEventListener(n, tipOff, { capture: true, passive: true }));
document.addEventListener('pointerout', e => { if (!e.relatedTarget) tipOff(); });
document.addEventListener('focusout', e => { if (e.target === tipB) tipOff(); });
addEventListener('resize', tipOff);

/* ---------- layouts: what a screen shows, shared by every window of the app and by Kaby (screen-layouts.mjs) ---------- */
const layoutFilters = (b, d, read) => (b.f || []).map(([n, op, v]) => {
  const f = fld(d, n), translate = x => read ? f?.o.find(l => f.keys[l] === x) || x : f.keys[x] ?? x;
  return [n, op, !f?.keys ? v : Array.isArray(v) ? v.map(translate) : translate(v)];
});
const toKey = b => { const o = { ...b }, d = DT[b.dt]; if (d) { o.dt = d.key; o.f = layoutFilters(b, d, false); } if (b.to) o.to = b.to.map(n => DT[n]?.key).filter(Boolean); return o; };
const fromKey = b => { const d = BYKEY[b.dt], o = { ...b }; if (d) { o.dt = d.name; o.f = layoutFilters(b, d, true); } if (b.to) o.to = b.to.map(k => BYKEY[k]?.name).filter(Boolean); return cleanB(o); };
const sideKey = l => l.map(e => ({ ...e, to: DT[e.to]?.key || e.to.replace(/^report:([^:]+):/, (_, n) => `report:${DT[n]?.key || n}:`) }));
const sideName = l => l.map(e => ({ ...e, to: BYKEY[e.to]?.name || String(e.to).replace(/^report:([^:]+):/, (_, k) => `report:${BYKEY[k]?.name || k}:`) }));
/* a menu arranged before the app had rules gets the entry at its end */
const withRules = l => !APP.rules || l.some(e => e.to === 'rules') ? l : [...l, sideOf().at(-1)];
let LAYSEEN = '';
function takeLayouts(all) {
  LAYSEEN = JSON.stringify(all); Object.keys(BOARDS).forEach(k => delete BOARDS[k]); const home = all[HOME]; APPS[APP.name].side = home?.side ? withRules(sideName(home.side)) : JSON.parse(stdSide[APP.name]);
  Object.entries(all).forEach(([k, x]) => { if (Array.isArray(x.blocks)) { const l = x.blocks.map(fromKey).filter(Boolean); if (l.length || !x.blocks.length) BOARDS[k === HOME ? 'home' : k] = l; } });
  Object.values(DT).forEach(d => { const x = all[d.key] || {}; d.grp = x.group !== undefined ? (fld(d, x.group) ? x.group : '') : d.grp0; d.off = Array.isArray(x.off) ? x.off.filter(v => VIEWS[v] && v !== 'list') : []; d.dview = VIEWS[x.view] && !d.off.includes(x.view) ? x.view : LAY[d.key]?.view || 'list'; d.quick = Array.isArray(x.quick) ? x.quick.filter(n => fld(d, n)) : null; vf(d).forEach(f => { f.std = d.quick ? d.quick.includes(f.n) : d.std0.includes(f.n); }); });
}
async function readLayout() { const r = await api('GET', '/layouts' + qs({})); if (r.ok && JSON.stringify(r.layouts) !== LAYSEEN) takeLayouts(r.layouts); return r.ok; }
async function saveLayout(n) {
  const k = DT[n]?.key || n, d = BYKEY[k], v = d ? { group: d.grp, view: d.dview, off: d.off, ...(d.quick ? { quick: d.quick } : {}) } : JSON.stringify(APPS[APP.name].side) === stdSide[APP.name] ? {} : { side: sideKey(APPS[APP.name].side) };
  if (BOARDS[k]) v.blocks = BOARDS[k].map(toKey); const r = await api('POST', '/layout', { db: DB, screen: k === 'home' ? HOME : k, value: v }); if (r.ok) LAYSEEN = JSON.stringify(r.layouts); else toast(T('Not saved:') + ' ' + why(r));
  return r.ok;
}

/* ---------- start ---------- */
/* light or dark, the letters and the surface, as the app around has them: on a dark or tinted app, every surface here is worked out from the colour the app is painted with */
/* percent towards white, or black when negative: on a dark app, on a light one */
const SURFACES = { '--side': [-22, -3], '--soft': [8, -5], '--soft2': [15, -10], '--line': [10, -9], '--line2': [24, -17], '--card': [4, 40], '--grayb': [13, -8] };
const paintedBehind = el => { for (; el; el = el.parentElement) { const c = parent.getComputedStyle(el).backgroundColor; if (!/^(transparent|rgba\(.*, 0\))$/.test(c)) return c; } return ''; };
function theme() {
  const e = document.documentElement, alone = matchMedia('(prefers-color-scheme:dark)').matches;
  try {
    const b = parent === window ? null : parent.document.body, dark = b ? b.hasAttribute('data-ds-dark-theme') : alone, bg = b ? paintedBehind(frameElement) : '';
    const boxes = b?.ownerDocument.documentElement.getAttribute('data-kbth-fields'); if (boxes) e.dataset.fields = boxes; else delete e.dataset.fields;
    const host = b?.ownerDocument.documentElement;
    for (const key of ['data-kbth-reduced', 'data-kbth-large']) { if (host?.hasAttribute(key)) e.setAttribute(key, '1'); else e.removeAttribute(key); }
    e.dataset.theme = dark ? 'dark' : 'light'; if (b) e.style.setProperty('--font', parent.getComputedStyle(b).fontFamily);
    const own = bg && (dark || bg !== 'rgb(255, 255, 255)'), put = (k, v) => own ? e.style.setProperty(k, v) : e.style.removeProperty(k); put('--bg', bg);
    for (const [k, [d, l]] of Object.entries(SURFACES)) { const n = dark ? d : l; put(k, `color-mix(in srgb,${bg} ${100 - Math.abs(n)}%,${n < 0 ? '#000' : '#fff'})`); }
    if (dark && own) { put('--ink', '#f3f3f3'); put('--ink2', '#cfcfcf'); put('--ink3', '#a6a6a6'); put('--ph', '#a0a0a0'); } else ['--ink', '--ink2', '--ink3', '--ph'].forEach(k => e.style.removeProperty(k));
  } catch { e.dataset.theme = alone ? 'dark' : 'light'; }
}
// A palette is data, never a stylesheet. The frame keeps its own semantic status colours.
function applyDocPalette(colors) {
  const root = document.documentElement, dark = root.dataset.theme === 'dark';
  const set = (key, value) => value ? root.style.setProperty(key, value) : root.style.removeProperty(key);
  const accent = colors['brand-primary'];
  set('--dark', accent); set('--bar', accent);
  set('--tint', accent && 'color-mix(in srgb,var(--dark) 14%,var(--bg))');
  set('--tink', accent && 'color-mix(in srgb,var(--dark) 55%,var(--ink))');
  let on = colors.on;
  if (accent && !on) {
    const probe = document.createElement('span'); probe.style.color = accent; document.body.append(probe);
    const channels = getComputedStyle(probe).color.match(/[0-9.]+/g); probe.remove();
    if (channels?.length === 3) {
      const [r,g,b] = channels.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
      on = .2126*r + .7152*g + .0722*b > .179 ? '#000' : '#fff';
    }
  }
  set('--on', accent && on);
  // A secondary ink inherited from the shell may be too pale on this frame's
  // surface. Resolve it to at least 4.5:1 here, without changing the shell.
  const rgb = value => { if (!value) return null; const probe = document.createElement('span'); probe.style.color = value; document.body.append(probe); const found = getComputedStyle(probe).color.match(/^rgba?\(([^)]+)\)/i); probe.remove(); return found ? found[1].split(/[,\s/]+/).slice(0, 3).map(Number).filter(Number.isFinite) : null; };
  const channel = v => { const n = v / 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4; };
  const luminance = c => .2126 * channel(c[0]) + .7152 * channel(c[1]) + .0722 * channel(c[2]);
  const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);
  const readableInk = value => { let ink = rgb(value); const surface = rgb(colors['bg-layer-1']) || (dark ? [0, 0, 0] : [255, 255, 255]); if (!ink || ink.length !== 3 || contrast(ink, surface) >= 4.5) return value; const target = dark ? 255 : 0; for (let step = 0; step < 30 && contrast(ink, surface) < 4.5; step++) ink = ink.map(c => c + (target - c) * .05); return `rgb(${ink.map(c => Math.round(c)).join(',')})`; };
  for (const [k,name] of [['--ink','primary'],['--ink2','secondary'],['--ink3','tertiary']]) set(k, readableInk(colors['label-' + name]));
  const bg = colors['bg-layer-1'];
  if (bg) {
    set('--bg', bg);
    for (const [k, pair] of Object.entries(SURFACES)) {
      const n = pair[dark ? 0 : 1];
      set(k, `color-mix(in srgb,${bg} ${100-Math.abs(n)}%,${n<0?'#000':'#fff'})`);
    }
  }
}
/* the corners and the text size of Settings > Themes, as factors of the sizes of this page: 12 px and 15 px are what they are when nobody changed them */
function applyShape(css) {
  const put = (k, name, usual, least, most) => { const v = parseFloat(css.getPropertyValue(name)); document.documentElement.style.setProperty(k, Number.isFinite(v) ? Math.min(most, Math.max(least, v / usual)).toFixed(3) : 1); };
  put('--rk', '--dsw-radius-md', 12, 0, 2); put('--tk', '--dsh-content-font-size', 15, .87, 1.2);
}
function watchDocTheme() {
  const refresh = () => {
    theme();
    if (!frameElement) return;
    const css = parent.getComputedStyle(frameElement), colors = {};
    for (const key of ['brand-primary','label-primary','label-secondary','label-tertiary']) {
      const value = css.getPropertyValue('--dsw-alias-' + key).trim();
      if (CSS.supports('color', value)) colors[key] = value;
    }
    colors['brand-primary'] = css.getPropertyValue('--kybernos-accent').trim() || colors['brand-primary'];
    colors.on = css.getPropertyValue('--kybernos-on-accent').trim();
    applyDocPalette(colors); applyShape(css);
  };
  refresh();
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', refresh);
  if (!frameElement) return;
  const observer = new MutationObserver(refresh);
  for (let node=frameElement; node; node=node.parentElement) observer.observe(node,{attributes:true});
  observer.observe(parent.document.head,{subtree:true,childList:true,attributes:true,characterData:true});
}
A.retry = () => location.reload();
const sorry = m => { $('#main').innerHTML = `<div class="em"><p>${h(m)}</p><button class="bt soft" data-a="retry">${T('Try again')}</button></div>`; };
// Poll independently of the journal. Never redraw a form or retain a stale
// response after navigation, a hidden tab or a stalled request.
let stopActivity;
function watchActivity() {
  stopActivity?.();
  const box = document.querySelector('#main .alm-run'), run = S.name;
  if (!box || document.hidden || !run || fld(BYKEY.test_run, 'status')?.keys?.[S.draft?.status] !== 'running') return;
  const tick = () => {
    const now = Date.now();
    box.querySelectorAll('.alm-elapsed[data-since]').forEach(el => {
      const since = Number(el.getAttribute('data-since'));
      if (Number.isFinite(since) && since > 0) {
        const next = almElapsed(now - since);
        if (el.textContent !== next) el.textContent = next;
      }
    });
  };
  tick();
  const ticker = setInterval(tick, 1000);
  const line = document.createElement('div');
  line.className = 'alm-live'; line.setAttribute('role', 'status'); box.append(line);
  let next, expiry, request, stopped = false;
  stopActivity = () => { stopped = true; clearInterval(ticker); clearTimeout(next); clearTimeout(expiry); request?.abort(); line.remove(); };
  async function poll() {
    if (stopped || !line.isConnected || run !== S.name || document.hidden) return;
    const start = performance.now();
    request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 2000);
    let data;
    try {
      const response = await fetch('/kybernos-db/alm-live' + qs({ run }), { credentials: 'same-origin', cache: 'no-store', signal: request.signal });
      if (response.ok) data = await response.json();
    } catch { /* a missing signal means idle */ } finally { clearTimeout(timeout); }
    if (stopped || !line.isConnected || run !== S.name || document.hidden) return;
    const left = Number.isFinite(data?.ttl) ? Math.min(data.ttl, 2000) - (performance.now() - start) : 0;
    const row = left > 0 && data.ok && Array.isArray(data.active) && BYKEY.test_result.rows.find(x => x.run === run && data.active.includes(x.name) && almVerdict(x) === 'not_run');
    const label = row ? kt('Test en cours : ', 'Testing: ') + row.title : '';
    if (label !== line.textContent) line.textContent = label;
    clearTimeout(expiry);
    if (row) expiry = setTimeout(() => { line.textContent = ''; }, left);
    next = setTimeout(poll, 750);
  }
  poll();
}
var ALM_ACTIVE = ALM_ACTIVE || new Map();
function almRowRun(el) {
  const a = el.getAttribute('data-a') || '';
  return a.slice(a.lastIndexOf('/') + 1);
}
/** Keep the last /alm-live reading on a redrawn row, so its État cell does not blink back to "Sans activité". */
function almApplyLive() {
  if (APP.id !== 'alm' || !D() || D().key !== 'test_run') return;
  document.querySelectorAll('#main .lr[data-a^="openRec:"]').forEach(el => {
    const run = almRowRun(el);
    if (ALM_ACTIVE.has(run)) el.classList.toggle('is-live', ALM_ACTIVE.get(run) === true);
  });
}
/** The État clock of every live row in the Test runs list advances every second, independently of the DB refresh. */
function almListElapsed() {
  if (APP.id !== 'alm' || !D() || D().key !== 'test_run' || S.page !== 'doc' || (S.name && !S.peek)) return;
  const now = Date.now();
  document.querySelectorAll('#main .lr .alm-elapsed[data-since]').forEach(el => {
    const since = Number(el.getAttribute('data-since'));
    if (!Number.isFinite(since) || since <= 0) return;
    const next = almElapsed(now - since);
    if (el.textContent !== next) el.textContent = next;
  });
}
let almLiveBusy = false;
async function watchAlmLive() {
  if (almLiveBusy || document.visibilityState === 'hidden' || APP.id !== 'alm' || S.page !== 'doc' || (S.name && !S.peek) || !D() || D().key !== 'test_run') return;
  const rows = [...document.querySelectorAll('#main .lr[data-a^="openRec:"]')].filter(el => el.querySelector('.alm-row-live'));
  if (rows.length === 0) return;
  almLiveBusy = true;
  try {
    for (const el of rows) {
      const run = almRowRun(el);
      const r = await api('GET', '/alm-live' + qs({ run }));
      if (!el.isConnected) continue;
      const active = r.ok === true && Array.isArray(r.active) && r.active.length > 0;
      ALM_ACTIVE.set(run, active);
      el.classList.toggle('is-live', active);
    }
  } finally { almLiveBusy = false; }
}
if (APP.id === 'alm') {
  PARTS.after.push(watchActivity);
  PARTS.after.push(() => { almApplyLive(); watchAlmLive(); almListElapsed(); });
  document.addEventListener('visibilitychange', watchActivity);
  setInterval(watchAlmLive, 1000);
  setInterval(almListElapsed, 1000);
}
async function start() {
  document.documentElement.lang = LANG; watchDocTheme();
  $('#main').innerHTML = `<div class="em" role="status"><p>${T('Loading…')}</p></div>`;
  const st = await api('GET', '/state?lang=' + LANG), db = st.ok && st.dbs.find(x => x.id === DB); if (!db) return sorry(st.ok ? T('This app is not on this computer any more.') : T('The local server is not answering.'));
  NAME = db.name; const labels = new Map(); const mine = appTables(); db.objects.forEach(o => { if (!mine.has(o.key)) return; const d = tableOf(o); d.grp0 = d.grp; d.std0 = vf(d).filter(f => f.std).map(f => f.n); DT[d.name] = BYKEY[d.key] = d; labels.set(o.key, d.name); });
  Object.values(DT).forEach(d => vf(d).forEach(f => { if (typeof f.o === 'string' && f.o[0] === '@') f.o = labels.get(f.o.slice(1)) || f.o; })); if (!Object.keys(DT).length && !APP.solo) return sorry(T('There is no table for this app here yet.'));
  document.title = APP.name; APPS[APP.name] = { icon: APP.icon, color: APP.color, side: sideOf() }; stdSide[APP.name] = JSON.stringify(APPS[APP.name].side);
  const m = memo(); (m.pins || []).forEach(x => PINS.add(x)); Object.assign(SAVED, m.saved); BSEEN = m.seen === true; MINI = m.mini === true; Object.assign(S, { fold: m.fold === true, per: m.per || 20, open: m.open || {} });
  /* what an app works its figures out with, when it is a file of the host (supply.js) */
  if (PARTS.ready && await PARTS.ready !== true) return sorry(T('The local server is not answering.'));
  const got = await Promise.all(Object.values(DT).map(loadTable)), bad = got.find(r => !r.ok); if (bad) return sorry(why(bad));
  FP = db.fingerprint; SEQ = await lastSeq(); takeViews(db); calc(); await readLayout(); await cRead();
  const at = m.at || {}, d = BYKEY[at.dt], to = BYKEY[QS.get('object')];
  if (APP.solo) { document.body.classList.add('solo'); S.dt = Object.keys(DT)[0]; go({ page: APP.solo }); } else if (to && rowOf(to, QS.get('record'))) go({ dt: to.name, name: QS.get('record') }); else if (at.page === 'doc' && d) go({ dt: d.name, view: viewsOf(d).includes(at.view) ? at.view : 'list' }); else { S.dt = Object.keys(DT)[0]; go({ page: 'home' }); }
  // The Test runs list follows its counters every 1.25 s; other screens keep the 5 s rhythm.
  let slowAudit = 0;
  setInterval(() => {
    if (document.visibilityState === 'hidden') return;
    const fast = APP.id === 'alm' && S.page === 'doc' && S.dt !== '' && D()?.key === 'test_run' && (!S.name || S.peek);
    slowAudit += 1;
    if (fast || slowAudit % 4 === 0) watch();
  }, 1250);
  document.addEventListener('visibilitychange', watch);
}
/* rights.html shows its own tables on this same engine (rights.js) */
(window.KB_START || start)();
