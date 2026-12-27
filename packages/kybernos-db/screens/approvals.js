/* kybernos-db screens: « To approve », everything that waits for the person, from every circuit, on the same engine as the other apps. approvals.html loads it before comment.js, which starts the page through KB_START.
   No app holds these rows. They are read from the one thread of kybernos-cloud (approvals-thread.mjs, `/kybernos-cloud/approvals`), and the click of the person goes back there: the host decides nothing by itself, checks the
   value of the content that was read (`nonce`), and holds an approval for a few seconds, during which « Do not send » really stops it. Nothing here answers several requests at once, and nothing answers without a click.
   Two kinds of rows in one table: what waits, whole, and what was answered, of which the thread keeps the title, the person, the time and the answer, never the content. */
const fe = (fr, en) => LANG === 'fr' ? fr : en;
const AP_ROUTE = '/kybernos-cloud/approvals', AP_READ = 5000;
/* a click this soon after another request came under the finger was meant for what stood there before: the next one opens by itself after an answer, and a double click must not answer it */
const AP_STILL = 600;
const AP = { items: [], done: [], rules: {}, missing: [], down: false, loaded: false, skew: 0, asked: 0, flying: false, at: 0, left: new Set(), notes: [], moved: { sig: '', at: 0 }, busy: false, wait: null, own: null };
const apSay = v => typeof v === 'string' ? v : v && typeof v === 'object' ? String(v[LANG] ?? v.en ?? '') : '';
const apNow = () => Date.now() + AP.skew;
const apFailed = code => ({
  late: fe('Trop tard : la demande a expiré ou a reçu une réponse ailleurs. Rien n’est parti d’ici.', 'Too late: the request ran out or was answered elsewhere. Nothing left from here.'),
  changed: fe('Le contenu a changé entre-temps. Rien n’a été fait.', 'The content changed in the meantime. Nothing was done.'),
  not_from_page: fe('La demande a changé depuis que tu l’as lue. Relis-la avant de répondre.', 'The request changed since you read it. Read it again before you answer.'),
  unreachable: fe('Pas de réponse du serveur. Rien n’a été fait, réessaie.', 'The server did not answer. Nothing was done, try again.'),
  forbidden: fe('Tes droits ne te permettent pas de répondre à cette demande.', 'Your rights do not let you answer this request.'),
}[code] || fe('Ça n’a pas marché. Rien n’a été fait.', 'It did not work. Nothing was done.'));

/* ---------- the table ---------- */
const AP_STATE = [['wait', fe('À valider', 'To approve'), 'amber'], ['ok', fe('Approuvé et fait', 'Approved and done'), 'green'], ['no', fe('Refusé', 'Refused'), 'gray'], ['late', fe('Expiré', 'Ran out'), 'gray'], ['fail', fe('Approuvé, pas fait', 'Approved, not done'), 'red']];
const AP_OUT = { approved: 'ok', denied: 'no', expired: 'late', failed: 'fail' };
const AP_NONE = fe('Sans échéance', 'No deadline');
LAY.approval = { en: 'Request', fr: 'Demande', plural: ['Requests', 'Demandes'], icon: 'shield-check', status: 'status', view: 'gallery', main: [['title']], secs: [], cols: ['module', 'due'], std: ['title'], sort: 'due' };
const AP_TABLE = { key: 'approval', label: fe('Demandes', 'Requests'), title: 'title', fields: [
  { key: 'title', label: fe('Demande', 'Request'), type: 'text' }, { key: 'status', label: fe('État', 'Status'), type: 'choice', options: AP_STATE.map(([key, label, color]) => ({ key, label, color })) },
  { key: 'module', label: 'Module', type: 'choice', options: [] }, { key: 'who', label: fe('Demandé par', 'Asked by'), type: 'choice', options: [] }, { key: 'forwho', label: fe('Pour', 'For'), type: 'text' },
  { key: 'due', label: fe('Échéance', 'Deadline'), type: 'text' }, { key: 'by', label: fe('Réponse de', 'Answered by'), type: 'text' }, { key: 'answered', label: fe('Répondu', 'Answered'), type: 'text' }] };
const apT = () => BYKEY.approval, apState = r => fld(apT(), 'status').keys[r.status], apLab = k => AP_STATE.find(x => x[0] === k)[1], apRow = n => rowOf(apT(), n), apGoing = r => r.i?.leavesAt !== undefined;
/* what still waits for an answer: a request that was approved and has not left yet is not asked again */
const apWaiting = () => apT().rows.filter(r => apState(r) === 'wait' && !apGoing(r));
const apWho = x => x.agent === null || x.agent === undefined || x.agent === 'main' ? 'Kaby' : String(x.agent);
const apStamp = t => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const apBase = (name, at) => ({ name, _c: at || 0, _m: at || 0, _by: '', _mby: '', _like: 0 });
const apWaitRow = i => ({ ...apBase(i.key, i.at || apNow()), title: apSay(i.title) || apSay(i.module), status: apLab('wait'), module: apSay(i.module), who: apWho(i), forwho: i.person || '', due: Number.isFinite(i.expiresAt) ? apStamp(i.expiresAt) : AP_NONE, by: '', answered: '', i });
const apDoneRow = d => ({ ...apBase(`done:${d.at}:${d.key}`, d.at), title: apSay(d.title) || apSay(d.module), status: apLab(AP_OUT[d.outcome] || 'fail'), module: apSay(d.module), who: apWho(d), forwho: d.person || '', due: '', by: d.by?.name || '', answered: apStamp(d.at), d });
function apFill() {
  const d = apT(), opts = (n, l) => { const f = fld(d, n); f.o = [...new Set(l.filter(Boolean))].sort((a, b) => a.localeCompare(b)); f.keys = Object.fromEntries(f.o.map(x => [x, x])); };
  d.rows = [...AP.items.map(apWaitRow), ...AP.done.map(apDoneRow)]; d._ix = null; opts('module', d.rows.map(r => r.module)); opts('who', d.rows.map(r => r.who));
}

/* ---------- reading and answering ---------- */
async function apCall(method, path, body) {
  try { const r = await fetch(AP_ROUTE + path, { method, cache: 'no-store', credentials: 'same-origin', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }), d = await r.json(); return d && typeof d === 'object' ? d : { ok: false }; } catch { return { ok: false, error: 'unreachable' }; }
}
const apPrint = () => JSON.stringify([AP.items, AP.done, AP.rules, AP.missing, AP.down]);
/* `now`: right after an answer, whatever read is on its way. Otherwise one at a time: a slow computer is never asked again before it answered */
async function apRead(now) {
  if (AP.flying && !now) return; const mine = ++AP.asked, was = apPrint(); AP.flying = true; AP.at = Date.now();
  const r = await apCall('GET', ''); if (mine !== AP.asked) return; AP.flying = false;
  if (r.ok !== true || !Array.isArray(r.items)) { AP.down = true; if (apPrint() !== was) apDraw(); return; }
  AP.skew = r.now - Date.now(); const keys = new Set(r.items.map(i => i.key));
  for (const key of AP.left) { if (keys.has(key)) continue; AP.left.delete(key); const d = r.done.find(x => x.key === key); if (!d || d.outcome === 'approved') toast(fe('C’est fait : ', 'Done: ') + apSay(d?.title)); else apNote(apFailed(d.error), apSay(d.title)); }
  r.items.forEach(i => i.leavesAt === undefined ? AP.left.delete(i.key) : AP.left.add(i.key));
  Object.assign(AP, { items: r.items, done: r.done || [], rules: r.rules || {}, missing: r.unreachable || [], down: false, loaded: true });
  try { if (parent !== window) parent.postMessage({ kbScreenWaiting: r.items.filter(i => i.leavesAt === undefined).length }, location.origin); } catch { /* the page alone */ }
  if (apPrint() !== was) { apFill(); apFollow(); apDraw(); } apStrip();
}
/* the open request is gone: its answer takes its place, or the page says that it was answered elsewhere */
function apFollow() {
  if (S.page !== 'doc' || !S.name || apRow(S.name)) return; const d = apT().rows.find(r => r.d?.key === S.name);
  if (d) { S.name = d.name; S.draft = structuredClone(d); } else { S.name = null; S.peek = false; toast(fe('Cette demande n’attend plus : elle a reçu une réponse ailleurs.', 'This request is not waiting any more: it was answered elsewhere.')); }
}
/* never under a menu, nor under a number being typed */
const apDraw = () => { const a = document.activeElement; if (popAt || a?.matches?.('[data-apn]')) { AP.wait = true; return; } AP.wait = null; draw(); };
const apNote = (t, sub = '') => { AP.notes.push({ id: AP.notes.length + ':' + Date.now(), t, sub }); apStrip(); };
A.apseen = id => { AP.notes = AP.notes.filter(n => n.id !== id); apStrip(); };
async function apAct(path, body) {
  if (AP.busy) return null; AP.busy = true; let r; try { r = await apCall('POST', path, body); } finally { AP.busy = false; }
  if (r.ok !== true) apNote(apFailed(r.error), body.key ? apRow(body.key)?.title || '' : ''); await apRead(true); draw(); return r.ok === true ? r : null;
}
/* the next one, in the order of the list; the last one stays on screen */
const apNext = key => { if (S.page !== 'doc' || S.name !== key) return; const l = rows().filter(r => r.name !== key && apState(r) === 'wait' && !apGoing(r)); if (l.length) go({ dt: S.dt, name: l[0].name, ...(S.peek ? {} : { full: 1 }) }); };
/* a click a script made, or one that was meant for what stood here a moment ago, answers nothing. The value sent is the one drawn with the text that was read */
const apApprove = async (key, decision, el, e) => { if (e?.isTrusted !== true || Date.now() - AP.moved.at < AP_STILL || !apRow(key)) return; el.disabled = true; if (await apAct('/answer', { key, decision, nonce: el.dataset.n })) apNext(key); };
Object.assign(A, {
  apyes: (key, el, e) => apApprove(key, 'allowed', el, e), apturn: (key, el, e) => apApprove(key, 'allowed_turn', el, e),
  apstop: async key => { if (await apAct('/stop', { key })) toast(fe('Arrêté. Rien n’est parti, la demande attend toujours.', 'Stopped. Nothing left, the request still waits.')); },
  apno: key => { const r = apRow(key); if (!r) return; dlg(fe('Refuser cette demande', 'Refuse this request'), `<p class="apq">${h(r.title)}</p><label class="fd"><span>${fe('Pourquoi ? (facultatif)', 'Why? (optional)')}</span><textarea class="in" id="apwhy" maxlength="300" rows="3"></textarea></label>`, btnS('close', T('Cancel')) + btnS('apno2:' + key, fe('Refuser', 'Refuse'), 'dark'), 'sm'); $('#apwhy').focus(); },
  apno2: async key => { const reason = $('#apwhy')?.value.trim() || ''; A.close(); if (await apAct('/answer', { key, decision: 'denied', reason })) { toast(fe('Refusé. Rien n’a été fait.', 'Refused. Nothing was done.')); apNext(key); } },
});

/* ---------- the words of the times ---------- */
const apClock = t => new Date(t).toLocaleTimeString(LANG === 'fr' ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit' }), apDays = t => { const f = x => { const d = new Date(x); d.setHours(12, 0, 0, 0); return d.getTime(); }; return Math.round((f(t) - f(apNow())) / 864e5); };
const apWhen = t => { const n = apDays(t), l = LANG === 'fr' ? 'fr-FR' : 'en-GB'; return (n === 0 ? fe('aujourd’hui', 'today') : n === 1 ? fe('demain', 'tomorrow') : n === -1 ? fe('hier', 'yesterday') : new Date(t).toLocaleDateString(l, n > 1 && n < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' })) + fe(' à ', ' at ') + apClock(t); };
const apShort = t => { const n = apDays(t); return n === 0 ? apClock(t) : n === -1 ? fe('Hier ', 'Yesterday ') + apClock(t) : new Date(t).toLocaleDateString(LANG === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short' }); };
const apSoon = t => t - apNow() < 36e5, apMin = t => Math.max(1, Math.ceil((t - apNow()) / 6e4));
const apDueT = (t, short) => apSoon(t) ? fe(`Encore ${apMin(t)} min`, `${apMin(t)} min left`) : short ? (n => n === 0 ? apClock(t) : (n === 1 ? fe('Demain ', 'Tomorrow ') : new Date(t).toLocaleDateString(LANG === 'fr' ? 'fr-FR' : 'en-GB', n < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }) + ' ') + apClock(t))(apDays(t)) : fe('Avant ', 'Before ') + apWhen(t);
const apSecs = i => Math.max(0, Math.ceil((i.leavesAt - apNow()) / 1000)), apGoT = i => apSecs(i) ? fe(`Ça part dans ${apSecs(i)} s.`, `It leaves in ${apSecs(i)} s.`) : fe('C’est en train de partir.', 'It is leaving now.');
/* a time that moves is drawn once, then changed in its place (apTick) */
const apDue = (i, short) => apGoingI(i) ? `<span class="bd green" data-apgo="${h(i.key)}">${apGoT(i)}</span>` : Number.isFinite(i.expiresAt) ? `<span class="bd${apSoon(i.expiresAt) ? ' orange' : ''}" data-apdue="${i.expiresAt}"${short ? ' data-short' : ''}>${apDueT(i.expiresAt, short)}</span>` : '';
const apGoingI = i => i.leavesAt !== undefined;
function apTick() {
  $$('[data-apdue]').forEach(e => { const t = +e.dataset.apdue, s = apDueT(t, 'short' in e.dataset); if (e.textContent !== s) e.textContent = s; e.classList.toggle('orange', apSoon(t)); });
  $$('[data-apgo]').forEach(e => { const i = AP.items.find(x => x.key === e.dataset.apgo); if (!i || !apGoingI(i)) return; const s = apGoT(i); if (e.textContent !== s) e.textContent = s; if (!apSecs(i)) e.closest('.apgo')?.querySelector('.bt')?.setAttribute('disabled', ''); });
}
/* at the bottom of the window, on every page: what is about to leave, and what did not work, until it is read */
function apStrip() {
  let e = $('#apgo'); const go = AP.items.filter(apGoingI), s = go.map(i => `<div class="apgo"><span><b>${fe('Approuvé.', 'Approved.')} <span data-apgo="${h(i.key)}" aria-hidden="true">${apGoT(i)}</span></b><small>${h(apSay(i.title))}</small></span>${btnS('apstop:' + i.key, fe('Ne pas lancer', 'Do not send'))}</div>`).join('') + AP.notes.map(n => `<div class="apgo bad" role="alert">${ic('triangle-alert', 18)}<span><b>${h(n.t)}</b>${n.sub ? `<small>${h(n.sub)}</small>` : ''}</span>${btnS('apseen:' + n.id, fe('Compris', 'Understood'))}</div>`).join('');
  if (!s) { e?.remove(); return; } if (!e) { e = document.createElement('div'); e.id = 'apgo'; e.setAttribute('role', 'status'); document.body.append(e); }
  const sig = go.map(i => i.key + i.leavesAt) + '|' + AP.notes.map(n => n.id); if (e.dataset.sig !== sig) { const a = e.contains(document.activeElement) && document.activeElement.dataset.a; e.dataset.sig = sig; e.innerHTML = s; if (a) $(`[data-a="${CSS.escape(a)}"]`, e)?.focus(); }
}

/* ---------- one request ---------- */
const apFace = (r, c = '') => r.who === 'Kaby' ? `<i class="fc1 apk ${c}" aria-hidden="true">${ic('kaby-comment', c === 'xs' ? 14 : 18)}</i>` : face(r.who, c), apFor = r => r.who + (r.forwho ? fe(', pour ', ', for ') + r.forwho : '');
const apLine = r => [r.module, apFor(r), r.i?.via === 'automation' ? fe('par une automatisation', 'by an automation') : '', r.i?.at ? apWhen(r.i.at) : r.d ? apWhen(r.d.at) : ''].filter(Boolean).join(' · ');
const apOut = i => ['sends', 'computers', 'connectors'].includes(i.source), apSize = n => n === null || n === undefined ? '' : ` (${Math.max(1, Math.round(n / 1024))} ${fe('Ko', 'KB')})`;
/* the exact content, word for word: the same on the record and on the cards */
const apBody = i => { const text = apSay(i.text); return `${i.facts?.length ? `<dl class="apf">${i.facts.map(f => `<div><dt>${h(apSay(f.label))}</dt><dd>${f.was ? `<s>${h(apSay(f.was))}</s>${ic('chevron-right', 14)}` : ''}<b>${f.now ? h(apSay(f.now)) : fe('vide', 'empty')}</b></dd></div>`).join('')}</dl>` : ''}${text ? `<div class="apt" tabindex="0" role="group" aria-label="${fe('Le contenu exact', 'The exact content')}">${h(text)}</div>` : ''}${i.files?.length ? `<p class="apfl">${ic('paperclip', 15)}<span>${i.files.map(f => h(f.name) + apSize(f.size)).join(', ')}</span></p>` : ''}${i.reason ? `<p><b>${fe('Motif donné par l’agent :', 'The agent’s reason:')}</b> ${h(i.reason)}</p>` : ''}<p class="apm">${i.why ? fe('Pourquoi cette demande : ', 'Why you are asked: ') + h(apSay(i.why)) + ' ' : ''}${Number.isFinite(i.expiresAt) ? apOut(i) ? fe('Sans réponse, rien ne part.', 'Without an answer, nothing is done.') : fe('Sans réponse, rien ne change.', 'Without an answer, nothing changes.') : ''}</p>`; };
const apBtns = i => apGoingI(i) ? `<div class="apgo in"><span><b>${fe('Approuvé.', 'Approved.')} <span data-apgo="${h(i.key)}">${apGoT(i)}</span></b></span>${btnS('apstop:' + i.key, fe('Ne pas lancer', 'Do not send'))}</div>` : `<div class="apb"><button class="bt dark" data-a="apyes:${h(i.key)}" data-n="${h(i.nonce)}">${ic('check')}<span>${fe('Approuver', 'Approve')}</span></button>${i.turn === true ? `<button class="bt soft" data-a="apturn:${h(i.key)}" data-n="${h(i.nonce)}"><span>${fe('Approuver jusqu’à la fin de ce travail', 'Approve until this work ends')}</span></button>` : ''}${btnS('apno:' + i.key, fe('Refuser', 'Refuse'))}</div>`;
const apHead = r => `<header>${apFace(r)}<span><h2>${h(r.title)}</h2><small>${h(apLine(r))}</small></span>${r.i ? apDue(r.i) : badge(apT(), r.status)}</header>`;
const apLast = r => { const l = apT().rows.filter(q => q.d && q.name !== r.name && q.who === r.who && q.module === r.module).slice(0, 4); return l.length ? `<div class="hkb">${sect(fe(`Dernières réponses : ${r.who}, ${r.module}`, `Latest answers: ${r.who}, ${r.module}`), lines(l.map(q => lineB(apT(), q, '', q.title, h([q.by ? fe('Réponse de ', 'Answered by ') + q.by : '', apWhen(q.d.at)].filter(Boolean).join(', ')), badge(apT(), q.status)))))}</div>` : ''; };
/* who did what, and when: what the thread keeps of an answer */
const apStory = r => { const d = r.d, by = d.by?.name ? fe(' par ', ' by ') + h(d.by.name) : '', s = apState(r), step = (a, t, b) => `<li><b>${a}</b>${t ? `<time>${h(t)}</time>` : ''}${b ? `<small>${b}</small>` : ''}</li>`;
  return `<section class="aps"><h3>${fe('Qui et quand', 'Who and When')}</h3><ol>${step(fe('Demandé par ', 'Asked by ') + h(r.who), '', r.forwho ? fe('Pour ', 'For ') + h(r.forwho) : '')}${s === 'late' ? step(fe('Expiré, rien n’a été fait', 'Ran out, nothing was done'), apWhen(d.at)) : step((s === 'no' ? fe('Refusé', 'Refused') : fe('Approuvé', 'Approved')) + by, apWhen(d.at), d.reason ? fe('Motif : ', 'Why: ') + h(d.reason) : '')}${s === 'fail' ? step(fe('Pas fait', 'Not done'), '', d.error ? h(apFailed(d.error)) : '') : s === 'ok' ? step(fe('Fait', 'Done'), '') : ''}</ol></section><p class="apm">${fe('Le contenu de la demande n’est pas gardé après la réponse.', 'The content of the request is not kept after the answer.')}</p>`; };
PARTS.page = { ...PARTS.page, approval: (d, r) => {
  const i = r.i, n = i ? apWaiting().filter(x => x.name !== r.name).length : 0;
  return { bar: '', body: `<div class="apr">${apHead(r)}${i ? apBody(i) : apStory(r)}${i?.session && KCHAT ? `<div>${btnS('apchat:' + i.session, fe('Ouvrir la conversation', 'Open the chat'), 'soft', 'message-circle')}</div>` : ''}${i ? `<div class="apd">${apBtns(i)}${apGoingI(i) ? '' : `<p class="apm">${n ? fe(`La demande suivante s’ouvre après ta réponse (encore ${n}).`, `The next request opens after your answer (${n} more).`) : fe('C’est la dernière demande.', 'This is the last request.')}</p>`}</div>` : ''}</div>${apLast(r)}` };
} };
SMART.approval = {
  ex: fe('mails de Kaby', 'emails from Kaby'), seg: ['status', { ok: fe('Approuvé', 'Approved'), fail: fe('Pas fait', 'Not done') }, {}],
  flags: [['soon', fe('Moins d’une heure', 'Less than an hour'), fe(/urgent|bientot|moins d.une heure/, /urgent|soon|less than an hour/), r => !!r.i && !apGoingI(r.i) && Number.isFinite(r.i.expiresAt) && apSoon(r.i.expiresAt), 9], ['robot', fe('Par une automatisation', 'By an automation'), /automati[a-z]+/, r => r.i?.via === 'automation', 4]],
  tots: [['w', fe('À valider', 'To approve'), l => numF(l.filter(r => apState(r) === 'wait' && !apGoing(r)).length)]],
  lead: r => apFace(r) + two(h(r.title), h([apFor(r), r.i ? apSay(r.i.text).replace(/\s+/g, ' ').slice(0, 160) : ''].filter(Boolean).join(' · '))), show: { due: (v, r) => r.i ? apDue(r.i, 1) : '', answered: (v, r) => r.d ? h(apShort(r.d.at)) : '' },
  tile: r => `<article class="apc">${apHead(r).replace('<h2>', `<a href="#" data-a="${h(`openRec:${apT().name}/${r.name}`)}">`).replace('</h2>', '</a>')}${r.i ? apBody(r.i) + apBtns(r.i) : r.d.reason || r.d.error ? `<p class="apm">${h(r.d.reason ? fe('Motif : ', 'Why: ') + r.d.reason : apFailed(r.d.error))}</p>` : ''}</article>`,
};
/* on a phone the list has no column for the deadline: it takes the place of the time of arrival */
PARTS.when = (d, r) => r.i && apSeen() ? `<span class="apdu">${apDue(r.i, 1)}</span>` : '';
/* the chat where the request was made, in the window of Kaby; closing it gives the window back to the chat of this page */
A.apchat = sid => { if (!KCHAT) return; AP.own ||= { st: KW.st, sid: KW.sid }; Object.assign(KW, { st: 'on', sid }); kwOpen(); KW.side = 'apchat'; drawKw(); kwFollow(); };

/* ---------- the rules ---------- */
const apSave = async rules => { if (await apAct('/rules', { source: 'products', rules })) toast(fe('Règle enregistrée.', 'Rule saved.')); };
const AP_NUM = { price: [100, 20], stock: [1000000, 10] };
Object.assign(A, { aprule: k => { const r = AP.rules.products; if (!r) return; apSave({ [k]: AP_NUM[k] ? r[k] === null ? AP_NUM[k][1] : null : !r[k] }); } });
document.addEventListener('change', e => {
  const k = e.target.dataset?.apn, r = AP.rules.products; if (!k || !r) return; const v = Number(e.target.value), max = AP_NUM[k][0];
  if (Number.isInteger(v) && v >= 1 && v <= max) { if (v !== r[k]) { e.target.blur(); apSave({ [k]: v }); } } else { e.target.value = r[k]; toast(fe(`Écris un nombre entier de 1 à ${numF(max)}.`, `Write a whole number from 1 to ${numF(max)}.`)); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('[data-apn]')) e.target.blur(); });
document.addEventListener('focusout', e => { if (e.target.matches?.('[data-apn]') && AP.wait) setTimeout(apDraw); });
function apRules() {
  const r = AP.rules.products, sw = (k, on, l) => `<button class="apw" role="switch" aria-checked="${on}" data-a="aprule:${k}" data-k="apr${k}" aria-label="${h(l)}"><i></i></button>`, end = on => on ? `<b>${fe('l’agent te demande d’abord', 'the agent asks you first')}</b>.` : fe('l’agent le fait sans te demander.', 'the agent does it without asking you.');
  const num = (k, a, b, l) => { const on = r[k] !== null; return `<div class="apru${on ? '' : ' off'}">${sw(k, on, l)}<p>${a} <input class="in" type="number" min="1" max="${AP_NUM[k][0]}" step="1" data-apn="${k}" data-k="apn${k}" value="${on ? r[k] : ''}" aria-label="${h(l)}"${on ? '' : ' disabled'}> ${b} ${end(on)}</p></div>`; }, yes = (k, a, l) => `<div class="apru${r[k] ? '' : ' off'}">${sw(k, r[k] === true, l)}<p>${a} ${end(r[k])}</p></div>`;
  const always = [fe('Un e-mail, une réponse ou un appel préparé en ton nom.', 'An e-mail, a reply or a call prepared in your name.'), fe('Une action qui sort d’un ordinateur cloud, ou qu’une automatisation y demande.', 'An action that leaves a cloud computer, or that an automation asks for there.'), fe('Une action dans une app connectée, quand la conversation est réglée pour ne jamais demander.', 'An action in a connected app, when the chat is set to never ask.'), fe('Un skill que Kaby veut installer, ou un changement que tu lui as demandé.', 'A skill Kaby wants to install, or a change you asked it for.')];
  return `<header class="hd">${burger}<h1 class="w"><i class="hi">${ic('list-checks', 19)}</i><span>${fe('Règles', 'Rules')}</span></h1><span class="sp"></span></header><div class="ho aprl">${sect(fe('Produits', 'Products'), r ? num('price', fe('Quand un prix baisse de', 'When a price goes down by'), fe('% ou plus,', '% or more,'), fe('Baisse de prix, en pour cent', 'Price cut, in percent')) + num('stock', fe('Quand un stock change de', 'When a stock moves by'), fe('unités ou plus,', 'units or more,'), fe('Changement de stock, en unités', 'Stock change, in units')) + yes('sale', fe('Quand un produit est mis en vente,', 'When a product is put on sale,'), fe('Mise en vente', 'Put on sale')) + yes('remove', fe('Quand un produit est retiré de la vente ou supprimé,', 'When a product is taken off sale or deleted,'), fe('Retrait ou suppression', 'Taken off sale or deleted')) + `<p class="apm">${fe('Plusieurs petites baisses dans la même journée comptent ensemble. Tes propres changements ne demandent rien.', 'Several small changes in one day count together. Your own changes ask nothing.')}</p>` : `<p class="apm">${fe('Les règles des produits apparaissent ici quand l’app Produits est installée.', 'The rules of the products show here once the Products app is there.')}</p>`)}
  ${sect(fe('Toujours avec ton accord', 'Always with Your Yes'), `<ul class="apa">${always.map(t => `<li>${ic('lock', 15)}<span>${t}</span></li>`).join('')}</ul>`)}<p class="apm out">${fe('Un agent ne peut ni répondre ici, ni changer ces règles. Les règles des autres apps se trouvent dans leur menu Règles.', 'An agent can neither answer here nor change these rules. The rules of the other apps are in their Rules menu.')}</p></div>`;
}

/* ---------- the page ---------- */
const apBan = (t, act = '') => `<div class="apx" role="alert">${ic('triangle-alert', 17)}<span>${t}</span>${act}</div>`;
function apTidy() {
  const m = $('#main'), doc = S.page === 'doc', off = l => l.forEach(q => $$(q, m).forEach(x => x.remove())), n = apWaiting().length; document.body.dataset.t = doc ? 'approval' : S.page;
  if (n) $(`#side [data-a="nav:${CSS.escape(apT().name)}"]`)?.insertAdjacentHTML('beforeend', `<b class="apn">${n}</b>`); if (!KCHAT) $('#side [data-a=brush]')?.remove();
  const b = AP.down ? apBan(fe('La liste n’a pas pu être lue. Nouvel essai dans quelques secondes.', 'The list could not be read. Trying again in a few seconds.')) : AP.missing.length ? apBan(fe('Certaines demandes n’ont pas pu être lues : la liste peut être incomplète.', 'Some requests could not be read: the list may be incomplete.')) : '';
  if (b) (doc && !S.name || S.peek ? $('#body', m) : $('.ho,.apr', m))?.insertAdjacentHTML(doc && (!S.name || S.peek) ? 'beforebegin' : 'afterbegin', b);
  if (!doc) return; off(['.split', '.hd:not(.fm) [data-a=more]', '.fm [data-a=save]', '[data-a=moreF]', '.lh .cb input', '.lr .cb input', '.lh .hb', '.lr .hb', '.lr .cm', '.lr .m>i', '.em [data-a=add]']);
  const e = $('.em p', m), s = vst(); if (e && !s.flt.some(f => f[0] !== 'status')) e.textContent = apSeen() ? fe('Rien à valider. Tes agents travaillent, tu seras prévenu ici.', 'Nothing to approve. Your agents are at work, you will be told here.') : fe('Aucune réponse pour l’instant.', 'No answer yet.');
}
const apSeen = () => vst(apT().name).flt.some(f => f[0] === 'status' && f[1] === '=' && f[2] === apLab('wait'));
let apWas = null;
/* what waits is read by its deadline, what was answered by its date, each with the columns that say something */
function apShape() { const w = apSeen(); if (w === apWas) return; apWas = w; Object.assign(vst(apT().name), w ? { sort: 'due', dir: 1 } : { sort: 'creation', dir: -1 }); setCols(apT(), w ? ['module', 'due'] : ['module', 'status', 'by', 'answered']); }
function apHome() {
  const of = k => l => l.filter(r => apState(r) === k), under = fe('sur les 100 dernières réponses', 'of the last 100 answers'), P = 'approval', name = apT().name;
  Object.assign(PANELS, {
    apw: figure(P, fe('À valider', 'To approve'), l => numF(apWaiting().length), () => { const x = apWaiting().filter(r => Number.isFinite(r.i.expiresAt)).sort((a, b) => a.i.expiresAt - b.i.expiresAt)[0]; return x ? apDueT(x.i.expiresAt) : fe('rien ne presse', 'nothing is urgent'); }, [['status', '=', 'wait']]),
    apu: figure(P, fe('Moins d’une heure', 'Less than an hour'), l => numF(apWaiting().filter(SMART.approval.flags[0][3]).length), () => fe('avant l’échéance', 'before the deadline'), [['status', '=', 'wait'], ['!soon', 'flag', '']]),
    apy: figure(P, fe('Approuvé et fait', 'Approved and done'), l => numF(of('ok')(l).length), () => under, [['status', '=', 'ok']]), apr: figure(P, fe('Refusé', 'Refused'), l => numF(of('no')(l).length), () => under, [['status', '=', 'no']]),
    apl: [fe('Les prochaines à valider', 'Next to approve'), 2, () => { const l = apWaiting().sort((a, b) => (a.i.expiresAt || Infinity) - (b.i.expiresAt || Infinity) || 0).slice(0, 6); return l.length ? lines(l.map(r => lineB(apT(), r, apFace(r), r.title, h(`${r.module}, ${apFor(r)}`), apDue(r.i, 1)))) : `<p class="hint">${fe('Rien à valider. Tes agents travaillent, tu seras prévenu ici.', 'Nothing to approve. Your agents are at work, you will be told here.')}</p>`; }, [P]],
    apd: [fe('Dernières réponses', 'Latest answers'), 2, () => lines(apT().rows.filter(r => r.d).slice(0, 6).map(r => lineB(apT(), r, apFace(r), r.title, h([r.module, apWhen(r.d.at)].join(', ')), badge(apT(), r.status)))), [P]],
  });
  stdBoard = () => ['apw', 'apu', 'apy', 'apr', 'apl', 'apd'].map(k => panelOf(k)).concat({ t: 'bars', dt: name, by: 'module', f: [], l: fe('Par module', 'By module') }, { t: 'bars', dt: name, by: 'who', f: [], l: fe('Par agent', 'By agent') });
}
window.KB_START = async () => {
  document.documentElement.lang = LANG; document.title = APP.name; watchDocTheme(); $('#main').innerHTML = `<div class="em" role="status"><p>${fe('Lecture des demandes…', 'Reading the requests…')}</p></div>`;
  sync = () => {}; remember = () => {}; watch = async () => {}; aboutRow = async () => {}; saveLayout = async () => {}; saveCols = async () => {}; cRead = async () => true; bulk = () => { S.sel.clear(); draw(); };
  const d = tableOf({ ...AP_TABLE, views: [] }); d.grp0 = ''; d.std0 = []; DT[d.name] = BYKEY.approval = d; d.off = ['dashboard', 'kanban']; d.dview = 'list'; d.sort0 = 'due'; d.sortBy = ['due', 'answered']; vf(d).forEach(f => { f.ro = true; });
  V[d.name] = { flt: [['status', '=', apLab('wait')]], sort: 'due', dir: 1 }; KEPT.pins = { approval: ['module', 'who', '#look', '#sort'], ...KEPT.pins }; VIEWS.gallery = [fe('Cartes', 'Cards'), 'layout-grid']; PARTS.pages = { rules: apRules };
  S.app = APP.name; S.dt = d.name; APPS[S.app] = { icon: APP.icon, color: APP.color, side: side([[fe('Accueil', 'Home'), 'house', 'home'], [d.plural, d.icon, d.name], [fe('Règles', 'Rules'), 'list-checks', 'rules'], [fe('Rapports', 'Reports'), 'notepad-text', 'section'], [fe('Demandes par module', 'Requests by module'), 'table-2', `report:${d.name}:module`, 1], [fe('Demandes par agent', 'Requests by agent'), 'table-2', `report:${d.name}:who`, 1]]) }; stdSide[S.app] = JSON.stringify(APPS[S.app].side);
  apHome();
  const draw0 = draw; draw = () => { apShape(); const sig = S.page + '|' + (S.name || rows().map(r => r.name).join(' ')); if (sig !== AP.moved.sig) AP.moved = { sig, at: Date.now() }; draw0(); apTidy(); apStrip(); };
  A.refresh = async () => { await apRead(true); draw(); if (!AP.down) toast(fe('À jour', 'Up to date')); }; A.retry = () => location.reload(); A.add = A.save = A.act = A.del1 = A.rename = A.dup = A.kadd = () => false;
  A.dset = A.editSide = A.quick = A.cols = A.imp = () => toast(fe('Cette page garde sa forme', 'This page keeps its shape')); A.appmenu = (_, el) => { el.classList.add('up'); pop(el, mi('grid-2x2', T('All apps'), 'apps'), { w: 200 }); };
  if (!KCHAT) A.brush = () => {};
  SIDES.apchat = () => `<p>${fe('La conversation où la demande a été faite. Ta réponse se donne sur la demande.', 'The chat where the request was made. You answer on the request itself.')}</p>`;
  const shut0 = kwShut; kwShut = () => { shut0(); if (AP.own) { Object.assign(KW, AP.own); AP.own = null; } }; A.kwshut = kwShut;
  await apRead(true); if (!AP.loaded) apFill(); const at = QS.get('record'); go(at && apRow(at) ? { dt: d.name, name: at } : { dt: d.name, view: 'list' });
  setInterval(() => { if (document.visibilityState === 'hidden') return; apTick(); if (AP.wait) apDraw(); if (Date.now() - AP.at >= (AP.left.size ? 1000 : AP_READ) - 60) apRead(); }, 1000);
  addEventListener('focus', () => apRead()); document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'hidden') apRead(); });
};
