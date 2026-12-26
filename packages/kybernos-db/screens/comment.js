/* ---------- Kaby's brush: point at something, say what to change ---------- */
let BR = null;
const PICK = '.lt,.kb,.kb article,.hd,.pg,.rf,.rw,.pk .fw,.dn,.ld,.tm,aside,.bk,.bn,.lh>span,.lr>span,.lr>a,.seg,.lq,.pl1,[data-fd],.fs,.cs,.kb>section,.rp th:not(.n),.rp td:not(.n),.hd h1,.gh,.prow';
const WHOLE = () => T('Whole page'), bHome = () => S.app + ' ' + T('home');
const bCtx = () => S.page !== 'doc' ? bHome() : S.name ? S.dt + ' ' + T('form') : `${S.dt} ${VIEWS[S.view][0].replace(' ' + T('View'), '').toLowerCase()}`;
function bName(el) {
  const d = D(), kids = el.parentElement ? [...el.parentElement.children] : [];
  for (const [q, n] of [['.dn', T('Progress ring')], ['.ld', T('Status figures')], ['.tm', T('Side figures')], ['.lt', T('Table')], ['.rw', T('Report')], ['.kb', T('Board')], ['.kb article', T('Card')], ['.pg,.rf', T('Page footer')], ['.hd', T('Header')], ['.fw', T('Record')], ['aside', T('Record details')]]) if (el.matches(q)) return n;
  if (el.matches('.bk')) return `${T('Block “')}${bTitle(board()[$$('.bk').indexOf(el)] || {}) || T('Free text')}”`; if (el.matches('.bn')) return T('Summary'); if (el.matches('.seg')) return T('View selector'); if (el.matches('.prow')) return T('Filter bar'); if (el.matches('.gh')) return T('Grouping'); if (el.matches('.lq')) return T('Search'); if (el.matches('.cs')) return T('Comments and audit trail');
  if (el.matches('[data-fd]')) return `${T('Field “')}${fld(d, el.dataset.fd)?.l}”`; if (el.matches('.fs')) return `${T('Section “')}${$('h3,.sh', el)?.innerText || T('Details')}”`; if (el.matches('.kb>section')) return `${T('Column “')}${$('h3', el).childNodes[1]?.textContent || ''}”`;
  if (el.matches('.lr>*')) { const x = $('.lh').children[kids.indexOf(el)]; return `${T('Column “')}${x?.innerText.trim() || 'ID'}”`; } if (el.matches('.rp td,.rp th')) return `${T('Column “')}${$$('.rp th')[kids.indexOf(el)]?.innerText || 'ID'}”`; if (el.matches('.lh>*')) return `${T('Column “')}${el.innerText.trim()}”`;
  if (el.matches('.pl1')) return `${T('Quick filter “')}${el.innerText.trim()}”`; return el.innerText.trim().slice(0, 40) || T('This part');
}
/* Kaby Comment: click a part, write in the box beside it. The comments are those of the app (screen-comments.mjs): kept by the host, sent to one chat, answered and taken back there.
   The first words of a comment say where it was made, « [page › part] », so the person, Kaby and the other screens read the same place. */
const CM = []; let cTab = 'open', cHot = 0, cMore = false, cRe = 0, cDraft = '';
const CSTA = { draft: 'note', sent: 'work', applied: 'applied', question: 'question', declined: 'fail', resolved: 'resolved' };
const cKey = () => S.page !== 'doc' ? 'home' : S.name ? S.dt + '#' + S.name : S.dt + '/' + S.view;
const cHere = c => c.key === cKey();
const cOpen = () => CM.filter(c => c.st !== 'resolved');
let ROWC = null;
const ofRow = id => { if (!ROWC) { ROWC = new Map(); CM.forEach(c => { if (c.at.record && !c.at.field && !c.t && !c.whole) ROWC.get(c.at.record)?.push(c) || ROWC.set(c.at.record, [c]); }); } return ROWC.get(id) || []; };
const PLACE = /^\[([^\]\n]{1,90}?) › ([^\]\n]{1,120})\]\s*/;
function cIn(c) {
  const m = PLACE.exec(c.messages[0]?.text || ''), d = BYKEY[c.at.object], v = m && Object.entries(VIEWS).find(([, x]) => m[1].endsWith(x[0].replace(' ' + T('View'), '').toLowerCase()))?.[0], home = !!m && m[1] === bHome(), f = d && c.at.field && vf(d).find(x => x.k === c.at.field), all = !!m && m[2] === WHOLE();
  return { id: +c.id.slice(1), cid: c.id, at: c.at, ctx: m ? m[1] + (c.at.record ? ' · ' + (c.name.record || '') : '') : c.name.object + (c.at.record ? ' · ' + (c.name.record || '') : ''), t: m ? (all ? '' : m[2]) : f ? (c.at.record ? `${T('Field “')}${f.l}”` : `${T('Column “')}${f.l}”`) : '', whole: all, key: home ? 'home' : c.at.record ? d?.name + '#' + c.at.record : d?.name + '/' + (v || 'list'), nav: { home, dt: d?.name, view: v || 'list', name: c.at.record || null }, st: CSTA[c.status] || 'note', undo: c.undo !== null, undone: c.undone === true, msgs: c.messages.map((x, i) => ({ by: x.who === 'kaby' ? 'Kaby' : T('You'), at: x.at, text: i || !m ? x.text : x.text.slice(m[0].length) })) };
}
let cSeen = '';
async function cRead() {
  const r = await api('GET', '/comments' + qs({})); if (!r.ok) return false; const s = JSON.stringify(r.comments), was = new Map(CM.map(c => [c.id, c.st])); if (s === cSeen) return true; cSeen = s;
  CM.splice(0, CM.length, ...r.comments.map(cIn)); ROWC = null;
  const news = CM.filter(c => was.get(c.id) === 'work' && c.st !== 'work' && c.st !== 'resolved'); if (news.length) { await watch(); await readLayout(); if (!typing()) draw(); if (!BR || small()) toast(news.at(-1).msgs.at(-1).text); }
  if (BR) drawCm(); PARTS.heard?.(); drawSide(); return true;
}
setInterval(() => { if (document.visibilityState !== 'hidden' && CM.some(c => c.st === 'work')) cRead(); }, 4000);
/* one gesture, then the list as the host has it */
async function cAct(op, more) { const r = await api('POST', '/comment', { db: DB, op, ...more }); if (!r.ok) toast(why(r)); await cRead(); if (S.name && !typing()) draw(); return r; }
/* the part of a comment on the page as it is drawn now */
function cEl(c) { if (!c.t || !cHere(c)) return null; return $$(PICK, $('#main')).find(x => bName(x) === c.t) || null; }
const CST = { note: T('Note'), work: T('Kaby is working'), applied: T('Applied'), question: T('Kaby asks'), fail: T('Not done'), resolved: T('Resolved') };
function thread(c) {
  const on = cHot === c.id, b = (a, t) => `<button class="lk" data-a="${a}:${c.id}">${t}</button>`;
  return `<article class="ct2${on ? ' on' : ''}" data-c="${c.id}"><button class="cth" data-a="cshow:${c.id}"><i>${c.id}</i><span>${h(c.t || T('Whole page'))}<small>${h(c.ctx)}</small></span><em class="s-${c.st}">${c.undone ? T('Undone') : CST[c.st]}</em></button>${c.msgs.map(m => `<p class="${m.by === 'Kaby' ? 'kb1' : ''}"><b>${h(m.by)}</b> <time>${agoL(m.at)}</time><br>${h(m.text)}</p>`).join('')}${cRe === c.id ? `<div class="crp"><input id="crq" aria-label="${T('Reply')}" placeholder="${T('Reply to Kaby...')}" value="${h(cDraft)}" autocomplete="off"><button class="bt dark" data-a="csend:${c.id}">${T('Send')}</button></div>` : ''}<div class="cta">${c.st === 'note' ? b('cask', T('Ask Kaby')) : ''}${['applied', 'question', 'fail'].includes(c.st) && cRe !== c.id ? b('creply', T('Reply')) : ''}${c.undo && !c.undone ? b('cundo', T('Undo')) : ''}${b('cres', c.st === 'resolved' ? T('Reopen') : T('Resolve'))}${c.st === 'note' ? b('cdel', T('Delete')) : ''}</div></article>`;
}
function drawCm() {
  let x = $('#cm'); document.body.classList.toggle('brushing', !!BR); if (!BR) { x?.remove(); $('#pins')?.remove(); return; }
  if (!x) { x = document.createElement('div'); x.id = 'cm'; x.setAttribute('role', 'region'); x.setAttribute('aria-label', T('Kaby comments')); document.body.append(x); }
  const f = document.activeElement?.id === 'crq', top = $('.cml', x)?.scrollTop || 0, l = CM.filter(c => (c.st === 'resolved') === (cTab === 'done')).reverse(), here = l.filter(cHere), other = l.filter(c => !cHere(c)), n = cOpen().length;
  x.classList.toggle('more', cMore);
  x.innerHTML = `<header>${ic('kaby-comment')}<b>Kaby Comment</b><button class="ib cmt" data-a="cmore" aria-label="${cMore ? T('Hide the comments') : T('Show the comments')}" aria-expanded="${cMore}">${n ? `<b>${n}</b>` : ''}${ic(cMore ? 'chevron-down' : 'chevron-up')}</button><button class="bt soft" data-a="brush">${T('Done')}</button></header>
  <div class="cmb"><button class="bt soft" data-a="bwhole">${ic('message-square-plus')}<span>${T('Comment on the whole page')}</span></button>${isBoard() ? `<button class="bt soft" data-a="badd">${ic('plus')}<span>${T('Add Block')}</span></button>${BOARDS[bkey()] ? `<button class="bt soft" data-a="bstd">${ic('undo-2')}<span>${T('Reset')}</span></button>` : ''}` : ''}</div>
  <div class="tabs" role="tablist"><button role="tab" aria-selected="${cTab === 'open'}" data-a="ctab:open">${kt('Ouverts', T('Open'))} <small>${n}</small></button><button role="tab" aria-selected="${cTab === 'done'}" data-a="ctab:done">${kt(T('Resolved') + 's', T('Resolved'))} <small>${CM.length - n}</small></button></div>
  <div class="cml">${here.length ? `<h4>${T('On this page')}</h4>${here.map(thread).join('')}` : `<p class="hint">${cTab === 'open' ? T('Click a part of the page to comment on it.') : T('No resolved comment on this page.')}</p>`}${other.length ? `<h4>${T('On other pages')}</h4>${other.map(thread).join('')}` : ''}</div>`;
  $('.cml', x).scrollTop = top; if (f) $('#crq')?.focus(); pins();
}
function pins() {
  let x = $('#pins'); if (!BR) { x?.remove(); return; } if (!x) { x = document.createElement('div'); x.id = 'pins'; document.body.append(x); }
  const m = $('#main').getBoundingClientRect(), pk = $('.pk')?.getBoundingClientRect(), seen = new Map();
  const s = cOpen().map(c => { const e = cEl(c); if (!e) return ''; const r = e.getBoundingClientRect(), k = seen.get(e) || 0; seen.set(e, k + 1); const X = Math.min(r.right, m.right - 6) - 13 - k * 27, Y = Math.max(r.top - 11, m.top + 2); if (r.bottom < 4 || r.top > innerHeight - 20 || r.right < m.left || r.left > m.right || pk && !e.closest('.pk') && X + 24 > pk.left) return ''; return `<button class="${cHot === c.id ? 'on' : ''}" data-a="cpin:${c.id}" aria-label="${T('Comment')} ${c.id} on ${h(c.t)}" style="left:${X}px;top:${Y}px">${c.id}</button>`; }).join('');
  if (x._s !== s) { x._s = s; x.innerHTML = s; }
}
function drawBr() {
  drawCm(); let x = $('#br'); if (!BR) { x?.remove(); frame('frh'); frame('frs'); $$('.pick').forEach(e => e.classList.remove('pick')); return; }
  if (!BR.t && !BR.all) { x?.remove(); return place(); }
  if (!x) { x = document.createElement('div'); x.id = 'br'; x.setAttribute('role', 'dialog'); x.setAttribute('aria-label', T('Comment with Kaby')); document.body.append(x); }
  x.innerHTML = `<div>${ic('kaby-comment')}<b class="chip">${h(BR.t || T('Whole page'))}</b>${BR.t && wider() ? `<button class="ib" data-a="bwide" aria-label="${T('Select the section around')}">${ic('expand', 15)}</button>` : ''}<span class="sp"></span><button class="ib" data-a="bshut" aria-label="${T('Close the comment')}">${ic('x')}</button></div><textarea id="brq" rows="3" aria-label="${T('What should change?')}" placeholder="${T('What should change here?')}">${h(BR.q)}</textarea><div><button class="bt soft" data-a="bnote">${T('Comment only')}</button><span class="sp"></span><button class="bt dark" data-a="brgo">${ic('kaby-comment')}<span>${T('Ask Kaby')}</span></button></div>${BR.t ? bTools() : ''}`; place();
}
/* like a comment on a page: a frame follows the pointer with the name of the part, a click keeps it and opens the box beside it */
const wider = () => BR?.el?.isConnected && BR.el.parentElement.closest('#main') ? BR.el.parentElement.closest(PICK) : null;
const pathOf = el => { const p = []; for (; el && el.id !== 'main'; el = el.parentElement) p.unshift([...el.parentElement.children].indexOf(el)); return p; };
const small = () => innerWidth <= 900;
function choose(el) {
  Object.assign(BR, { el, path: pathOf(el), t: bName(el), all: false }); cMore = false; drawBr();
  if (small()) { const r = el.getBoundingClientRect(), y = $('#br').getBoundingClientRect().top - 14, s = el.closest('.pk') || $('.ds,.ho,.lw,#main') && [...function* () { for (let e = el.parentElement; e; e = e.parentElement) yield e; }()].find(e => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)); if (s && r.top + Math.min(r.height, 90) > y) s.scrollTop += r.top + Math.min(r.height, 90) - y; }
  $('#brq').focus({ preventScroll: true });
}
A.bwide = () => { const w = wider(); if (w) choose(w); };
const frame = (id, el, name) => { let f = $('#' + id); if (!el) { f?.remove(); return; } if (!f) { f = document.createElement('div'); f.id = id; f.className = 'frm'; f.setAttribute('aria-hidden', 'true'); document.body.append(f); }
  const r = el.getBoundingClientRect(), m = (el.closest('.pk') || $('#main')).getBoundingClientRect(), l = Math.max(r.left - 3, m.left + 1), t = Math.max(r.top - 3, m.top + 1), R = Math.min(r.right + 3, m.right - 1), B = Math.min(r.bottom + 3, innerHeight - 1); f.hidden = R <= l || B <= t; f.style.cssText = `left:${l}px;top:${t}px;width:${R - l}px;height:${B - t}px`; f.classList.toggle('low', t < 26); f.innerHTML = `<b>${h(name)}</b>`; };
function place() {
  if (!BR) { frame('frh'); frame('frs'); return; }
  if (BR.t && !BR.el?.isConnected) { const e = (BR.path || []).reduce((a, i) => a?.children[i], $('#main')); if (e?.matches(PICK) && e.id !== 'main') BR.el = e; else { BR.t = ''; BR.el = null; return drawBr(); } }
  if (!BR.t) BR.el = null; frame('frs', BR.el, BR.t); const hv = $('.pick'); frame('frh', hv && hv !== BR.el ? hv : null, hv ? bName(hv) : ''); pins();
  const x = $('#br'); if (!x) return; if (small()) { x.style.left = x.style.top = ''; return; }
  const w = x.offsetWidth, H = x.offsetHeight, E = $('#main').getBoundingClientRect().right; if (!BR.el) { x.style.left = Math.max(8, E - w - 16) + 'px'; x.style.top = '78px'; return; }
  const r = BR.el.getBoundingClientRect(), top = Math.max(r.top, 0), bot = Math.min(r.bottom, innerHeight); let L = Math.min(Math.max(r.left, 8), E - w - 8), T = bot + 10;
  if (T + H > innerHeight - 8) { T = top - H - 32; if (T < 8) { T = Math.min(Math.max(top + 12, 8), innerHeight - H - 8); L = r.right + 12 + w < E ? r.right + 12 : r.left - w - 12 > 8 ? r.left - w - 12 : Math.min(r.right, E) - w - 16; } }
  x.style.left = Math.max(8, L) + 'px'; x.style.top = T + 'px';
}
new MutationObserver(() => { if (!BR) return; const k = bCtx() + (S.name || '') + !!BOARDS[bkey()]; if (k !== BR.k) { if (BR.k) Object.assign(BR, { t: '', el: null, all: false }); BR.k = k; drawBr(); } else place(); }).observe($('#main'), { childList: true, subtree: true });
document.addEventListener('scroll', e => BR && !e.target.closest?.('#cm') && place(), { capture: true, passive: true }); addEventListener('resize', () => BR && place());
let BSEEN = false; // the icon winks until it has been tried once
A.brush = () => { BSEEN = true; BR = BR ? null : { t: '', q: '', el: null, all: false, k: bCtx() + (S.name || '') + !!BOARDS[bkey()] }; cHot = 0; cMore = false; if (BR) document.body.classList.remove('nav'); drawBr(); isBoard() ? draw() : drawSide(); };
A.bwhole = () => { Object.assign(BR, { t: '', el: null, all: true }); cMore = false; drawBr(); $('#brq').focus(); };
A.bshut = () => { Object.assign(BR, { t: '', el: null, all: false, q: '' }); drawBr(); };
A.cmore = () => { cMore = !cMore; drawCm(); };
A.ctab = t => { cTab = t; drawCm(); };
const cOf = id => CM.find(c => c.id === +id);
const cGo = c => { if (!cHere(c)) { const n = c.nav; if (!n.home && !DT[n.dt]) return false; go(n.home ? { page: 'home' } : n.name ? { dt: n.dt, name: n.name } : { dt: n.dt, view: n.view }); } return cHere(c); };
A.cshow = id => { const c = cOf(id); cHot = c.id; if (small()) cMore = false; if (!cGo(c)) return drawCm(); drawCm(); const e = cEl(c); if (e) { e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 1600); } };
A.cpin = id => { cHot = +id; cTab = 'open'; cMore = true; drawCm(); $(`[data-c="${id}"]`)?.scrollIntoView({ block: 'nearest' }); };
A.cres = id => cAct(cOf(id).st === 'resolved' ? 'reopen' : 'resolve', { id: cOf(id).cid });
A.creply = id => { cRe = cHot = +id; cDraft = ''; drawCm(); $('#crq').focus(); };
A.csend = async id => { const v = cDraft.trim(); if (!v) return $('#crq').focus(); const r = await cAct('reply', { id: cOf(id).cid, text: v }); if (r.ok) { cRe = 0; cDraft = ''; if (BR) drawCm(); } };
A.cundo = async id => { const r = await cAct('undo', { id: cOf(id).cid }); if (!r.ok) return; await watch(); await readLayout(); if (BR) drawCm(); draw(); toast(r.kept.length ? T('Partly undone: what changed since is kept') : T('Undone: everything is back as it was')); };
A.cdel = id => cAct('delete', { id: cOf(id).cid });
A.cask = id => { const c = cOf(id); return c.st === 'note' ? cAct('send', { ids: [c.cid] }) : A.creply(id); };
/* what the host keeps of a place: the table, the record, the field when there is one */
function cAt() {
  const e = BR.el, d = D(); if (S.page !== 'doc') return { object: (BYKEY.bug || Object.values(BYKEY)[0]).key }; const at = { object: d.key }; if (S.name && S.name !== '*' && (!e || e.closest('.pk') || !S.peek)) at.record = real(S.name);
  const k = [...(e?.parentElement?.children || [])].indexOf(e), n = e?.dataset.fd || (e?.matches('.lh>span,.lr>span,.lr>a') ? [null, d.title, ...lcols(d).map(f => f.n), d.ref][k] : ''), f = n && fld(d, n); if (f?.k) at.field = f.k; return at;
}
async function cTake(send) {
  const q = BR.q.trim(); if (!q) return void $('#brq').focus(); const r = await cAct('add', { at: cAt(), text: `[${bCtx()} › ${(BR.t || WHOLE()).replace(/[[\]\n]/g, ' ')}] ${q}` }); if (!r.ok) return;
  cHot = +r.id.slice(1); cTab = 'open'; if (BR) Object.assign(BR, { t: '', el: null, all: false, q: '' }); drawBr(); drawSide(); if (send) await cAct('send', { ids: [r.id] });
}
A.bnote = () => cTake(false);
A.brgo = () => cTake(true);
const cOut = e => BR && !e.target.closest('#br,#cm,#pins,#pop,#dlg,#toast,#side,.burger,[data-a=shut],[data-a^="view:"]') && e.target.closest('#main');
const pickOf = e => cOut(e) ? e.target.closest('.bk') || e.target.closest(PICK) : null;
document.addEventListener('pointerover', e => { if (!BR) return; const p = pickOf(e); $$('.pick').forEach(x => x !== p && x.classList.remove('pick')); p?.classList.add('pick'); place(); });
['click', 'mousedown', 'pointerdown'].forEach(n => document.addEventListener(n, e => { if (!cOut(e)) return; const p = pickOf(e); if (n === 'click' || !p?.matches('.bk')) e.preventDefault(); e.stopImmediatePropagation(); if (n === 'click') p ? choose(p) : A.bwhole(); }, true));
document.addEventListener('input', e => { if (e.target.id === 'brq') BR.q = e.target.value; if (e.target.id === 'crq') cDraft = e.target.value; });
document.addEventListener('keydown', e => {
  const t = e.target, typing = t.matches?.('input,textarea,select,[contenteditable=true]'); if ($('#dlg').open || popAt) return;
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && ['brq', 'crq'].includes(t.id)) { e.preventDefault(); e.stopImmediatePropagation(); t.id === 'brq' ? A.brgo() : A.csend(cRe); }
  else if (e.key === 'Escape' && BR) { e.preventDefault(); e.stopImmediatePropagation(); if ($('#br')) A.bshut(); else A.brush(); }
  else if (/^c$/i.test(e.key) && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); A.brush(); }
}, true);

/* ---------- a tip on every button ---------- */
const TIPS = { save: T('Save the record (⌘S)'), add: () => `${T('Create:')} ${S.dt}`, addmore: T('Import from a file or a text'), filters: T('Filter the rows'), fclear: T('Remove all the filters'), more: T('Settings, saved views and permissions'), moreF: T('Rename, duplicate, print or delete'), refresh: T('Refresh the page'), appmenu: T('Change module or edit the sidebar'), brush: () => BR ? T('Leave Kaby Comment (Esc)') : T('Kaby Comment: point at a part and say what to change (C)'), bnote: T('Keep the comment without asking Kaby'), bshut: T('Close without commenting'), cshow: T('Show this part of the page'), cpin: T('Open this comment'), cres: (a, t) => t === T('Reopen') ? T('Open this comment again') : T('Close this comment'), creply: T('Answer Kaby'), cundo: T('Take back what Kaby changed'), cask: T('Kaby makes this change'), csend: T('Send to Kaby'), cmore: (a, t, b) => b.ariaExpanded === 'true' ? T('Hide the comments') : T('Show the comments'), ctab: a => a === 'done' ? T('Show the resolved comments') : T('Show the open comments'), bstd: T('Go back to the standard page'), badd: T('Add a number, a chart, a list or a text'), brgo: T('Kaby changes this view for you'), act: () => `${T('Set the status to')} ${S.draft?.[D().status] === D().act.to ? D().act.from : D().act.to}`, create: T('Create a linked record'), exp: T('Export these rows'), hsort: (a, t) => vst().sort === a ? (vst().dir < 0 ? T('Sorted down, click for up') : T('Sorted up, click for down')) : `${T('Sort by')} ${t}`, bwide: T('Select the section around'), bwhole: T('Write a comment for the whole page'), imp: T('Import from a file or a text'), impf: T('Choose files on this device'), impr: T('Sort the content into fields'), impgo: T('Import the complete rows'), nav: (a, t) => T('Open') + ' ' + (t || a), sec: (a, t, b) => (b.ariaExpanded === 'true' ? T('Fold') + ' ' : T('Unfold') + ' ') + t, fold: (a, t, b) => (b.ariaExpanded === 'true' ? T('Fold') + ' ' : T('Unfold') + ' ') + t, gfold: (a, t, b) => (b.ariaExpanded === 'true' ? T('Fold') : T('Unfold')) + ' ' + T('this group'), stf: a => vst().flt.some(f => f[0] === D().status && f[2] === a) ? T('Show every status') : `${T('Show only')} ${a}`, tab: (a, t) => `${T('Show')} ${t}`, ct: a => a === 'audit' ? T('See who changed what, and when') : T('Read and write comments'), conn: a => T('See the linked records'), openRec: (a, t) => `${T('Open')} ${t || a.slice(a.indexOf('/') + 1)}`, bopen: T('See these records'), bdr: a => `${T('Show')} ${a.slice(a.indexOf('|') + 1)}`, bfold: (a, t, b) => b.ariaExpanded === 'true' ? T('Hide the summary') : T('Show the summary'), like: (a, t, b) => b.classList.contains('on') ? T('Unpin') : T('Pin at the top'), likeF: (a, t, b) => b.classList.contains('on') ? T('Unpin') : T('Pin at the top'), liked: T('Show pinned rows only'), kadd: a => `${T('Add a')} ${S.dt} ${T('in')} ${a.split('|')[1]}`, addrow: T('Link another record'), undo: T('Cancel this change'), close: T('Close without saving'), discard: T('Leave without saving'), saveGo: T('Save, then continue'), bsave: T('Save this block'), czSave: T('Save for this table'), dset2: T('Save the settings'), esSave: T('Save the sidebar'), esStd: T('Go back to the standard sidebar'), copyexp: T('Copy the rows'), saveView2: T('Save this view'), rename2: T('Save the new name'), del2: T('Delete this record'), menu: T('Open the menu'), askf: T('Ask Kaby in a chat'), apps: T('Back to the applications'), byv: a => `${T('Show only')} ${a}`, rmore: T('Show more rows'), kmore: T('Show more cards'), cdel: T('Delete this note'), impk: T('Continue in a chat'), attach: T('Add files from this device') };
const tipOf = b => { const s = b.dataset.a || '', i = s.indexOf(':'), k = i < 0 ? s : s.slice(0, i), t = b.innerText.replace(/\s+/g, ' ').trim(), v = Object.hasOwn(TIPS, k) && TIPS[k]; let r = b.closest('.mini #side') ? b.getAttribute('aria-label') : v ? (typeof v === 'function' ? v(i < 0 ? '' : s.slice(i + 1), $('span', b)?.innerText.trim() || t, b) : v) : b.getAttribute('aria-label') || b.getAttribute('title') || b.dataset.tt || ''; if (!r && t) r = b.scrollWidth > b.clientWidth || !b.closest('#pop') ? t : ''; return b.disabled && r ? r + ' ' + T('(not available)') : r; };
let tipT, tipB = null; const tipEl = document.createElement('div'); tipEl.id = 'tip'; tipEl.setAttribute('role', 'tooltip'); tipEl.hidden = true;
function tipOff() { clearTimeout(tipT); tipEl.hidden = true; if (tipB?.dataset.tt) { tipB.title = tipB.dataset.tt; delete tipB.dataset.tt; } tipB?.removeAttribute('aria-describedby'); tipB = null; }
function tipOn(b, ms) { if (tipB === b) return; const quick = !tipEl.hidden; tipOff(); tipB = b; if (b.title) { b.dataset.tt = b.title; b.removeAttribute('title'); }
  tipT = setTimeout(() => { if (!b.isConnected || b.getAttribute('aria-expanded') === 'true' && b.ariaHasPopup) return; const t = tipOf(b); if (!t) return; (b.closest('dialog') || document.body).append(tipEl); tipEl.textContent = t; tipEl.hidden = false; b.setAttribute('aria-describedby', 'tip'); const r = b.getBoundingClientRect(), w = tipEl.offsetWidth, H = tipEl.offsetHeight; tipEl.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + 'px'; tipEl.style.top = (r.bottom + 6 + H > innerHeight ? r.top - H - 6 : r.bottom + 6) + 'px'; if (b.closest('.mini #side')) { tipEl.style.left = r.right + 8 + 'px'; tipEl.style.top = r.top + (r.height - H) / 2 + 'px'; } }, quick ? 60 : ms); }
document.addEventListener('pointerover', e => { if (e.pointerType === 'touch') return; const b = e.target.closest?.('button,.bs'); b && !BR?.t0 ? tipOn(b, 380) : tipOff(); });
document.addEventListener('focusin', e => { const b = e.target.closest?.('button'); if (b?.matches(':focus-visible')) tipOn(b, 380); else tipOff(); });
['pointerdown', 'keydown', 'wheel'].forEach(n => document.addEventListener(n, tipOff, { capture: true, passive: true }));

/* ---------- layouts: what a screen shows, shared by every window of the app and by Kaby (screen-layouts.mjs) ---------- */
const toKey = b => { const o = { ...b }, d = DT[b.dt]; if (d) { o.dt = d.key; o.f = (b.f || []).map(([n, op, v]) => [n, op, fld(d, n)?.keys?.[v] ?? v]); } if (b.to) o.to = b.to.map(n => DT[n]?.key).filter(Boolean); return o; };
const fromKey = b => { const d = BYKEY[b.dt], o = { ...b }; if (d) { o.dt = d.name; o.f = (b.f || []).map(([n, op, v]) => { const f = fld(d, n); return [n, op, f?.keys ? f.o.find(l => f.keys[l] === v) || v : v]; }); } if (b.to) o.to = b.to.map(k => BYKEY[k]?.name).filter(Boolean); return cleanB(o); };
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
  for (const [k,name] of [['--ink','primary'],['--ink2','secondary'],['--ink3','tertiary']]) set(k, colors['label-' + name]);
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
async function start() {
  document.documentElement.lang = LANG; watchDocTheme();
  $('#main').innerHTML = `<div class="em" role="status"><p>${T('Loading…')}</p></div>`;
  const st = await api('GET', '/state'), db = st.ok && st.dbs.find(x => x.id === DB); if (!db) return sorry(st.ok ? T('This app is not on this computer any more.') : T('The local server is not answering.'));
  NAME = db.name; const labels = new Map(); const mine = appTables(); db.objects.forEach(o => { if (!mine.has(o.key)) return; const d = tableOf(o); d.grp0 = d.grp; d.std0 = vf(d).filter(f => f.std).map(f => f.n); DT[d.name] = BYKEY[d.key] = d; labels.set(o.key, d.name); });
  Object.values(DT).forEach(d => vf(d).forEach(f => { if (typeof f.o === 'string' && f.o[0] === '@') f.o = labels.get(f.o.slice(1)) || f.o; })); if (!Object.keys(DT).length && !APP.solo) return sorry(T('There is no table for this app here yet.'));
  document.title = APP.name; APPS[APP.name] = { icon: APP.icon, color: APP.color, side: sideOf() }; stdSide[APP.name] = JSON.stringify(APPS[APP.name].side);
  const m = memo(); (m.pins || []).forEach(x => PINS.add(x)); Object.assign(SAVED, m.saved); BSEEN = m.seen === true; MINI = m.mini === true; Object.assign(S, { fold: m.fold === true, per: m.per || 20, open: m.open || {} });
  const got = await Promise.all(Object.values(DT).map(loadTable)), bad = got.find(r => !r.ok); if (bad) return sorry(why(bad));
  FP = db.fingerprint; SEQ = await lastSeq(); takeViews(db); calc(); await readLayout(); await cRead();
  const at = m.at || {}, d = BYKEY[at.dt], to = BYKEY[QS.get('object')];
  if (APP.solo) { document.body.classList.add('solo'); S.dt = Object.keys(DT)[0]; go({ page: APP.solo }); } else if (to && rowOf(to, QS.get('record'))) go({ dt: to.name, name: QS.get('record') }); else if (at.page === 'doc' && d) go({ dt: d.name, view: viewsOf(d).includes(at.view) ? at.view : 'list' }); else { S.dt = Object.keys(DT)[0]; go({ page: 'home' }); }
  setInterval(watch, 5000); document.addEventListener('visibilitychange', watch);
}
/* rights.html shows its own tables on this same engine (rights.js) */
(window.KB_START || start)();
