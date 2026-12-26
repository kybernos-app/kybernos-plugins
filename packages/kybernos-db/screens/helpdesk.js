/* kybernos-db screens: the HelpDesk. An interaction is a row of the CRM's timeline that is a call, an e-mail or a chat: one list with a filter by channel, one record that shows what was said.
   What is said comes from strangers: every word goes through h(), and a recording is only ever read from this server. */
const HD = {
  icon: { call: 'phone', email: 'mail', chat: 'message-circle' },
  kind: r => { const f = fld(BYKEY.activity, 'type'); return f?.keys[r.type] || ''; },
  who: r => titleOf(BYKEY.contact?.name, r.contact) || r.remote_address || T('Anonymous visitor'),
  at: r => Date.parse(r.happened_at) || Date.parse(r.day) || r._c,
  date: (t, long) => { const x = new Date(t), one = x.toDateString() === new Date().toDateString(); return x.toLocaleString(LANG, long ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' } : one ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); },
  clock: s => { const n = Math.max(0, Math.floor(s || 0)), p = x => String(x).padStart(2, '0'); return n < 3600 ? `${Math.floor(n / 60)}:${p(n % 60)}` : `${Math.floor(n / 3600)}:${p(Math.floor(n / 60) % 60)}:${p(n % 60)}`; },
  /* 02:05 as « 2 min 05 s », so a length is never read as an hour */
  dur: v => { const m = /^(?:(\d+):)?(\d{1,3}):(\d\d)$/.exec(v || ''); if (!m) return v || ''; const n = +(m[1] || 0) * 60 + +m[2]; return n ? `${n} min ${m[3]} s` : `${+m[3]} s`; },
  ticket: r => { const t = r.ticket && rowOf(BYKEY.support_ticket, r.ticket); return t ? (t.number ? '#' + t.number : t.title) : ''; },
};
/* where a recording may be read: this server, by the CRM's own way to it; any other web address is only a link the person may follow */
function recOf(url) {
  const u = String(url || '').trim();
  if (/^\/kybernos\/crm\/recording\/(?!\.+$)[\w.-]{1,120}$/.test(u)) return { play: u };
  try { const x = new URL(u); return x.protocol === 'https:' && !x.username && !x.password ? { link: x.href } : {}; } catch { return {}; }
}
/* the transcript is a JSON list, `{ t: second, who: 'customer' | 'kaby' | 'person', text }` or `{ t, action }` for something Kaby did. Only that form can show an action, so nobody says one aloud.
   A call the phone line wrote before that is plain text, « Caller: … », without times */
function saidIn(r) {
  let l = null; try { l = JSON.parse(r.transcript); } catch { /* plain text */ }
  if (Array.isArray(l)) return l.slice(0, 2000).map(x => x && typeof x === 'object' ? { t: Number.isFinite(x.t) && x.t >= 0 ? x.t : null, who: ['customer', 'kaby', 'person'].includes(x.who) ? x.who : 'customer', text: String(x.text ?? ''), action: typeof x.action === 'string' ? x.action : '' } : null).filter(x => x && (x.text || x.action));
  const s = String(r.transcript || (HD.kind(r) === 'call' ? r.body : '') || ''), lines = s.split('\n').map(x => /^(Caller|Assistant): (.*)$/.exec(x)).filter(Boolean);
  return lines.length ? lines.map(m => ({ t: null, who: m[1] === 'Caller' ? 'customer' : 'kaby', text: m[2], action: '' })) : [];
}

/* ---------- the list ---------- */
PARTS.quick.activity = d => {
  const f = fld(d, 'type'), cur = vst(d.name).flt.find(x => x[0] === 'type' && x[1] === '='), others = vst(d.name).flt.filter(x => x !== cur), all = d.rows.filter(r => others.every(x => match(d, r, x)) && (!S.liked || r._like));
  const chip = (v, l, n) => `<button data-a="chan:${h(v)}" data-k="chan${h(v)}" aria-pressed="${(cur?.[2] || '') === v}">${h(l)}<small>${n}</small></button>`;
  const many = { call: T('Calls'), email: T('E-mails'), chat: T('Chats') };
  return `<div class="hch" role="group" aria-label="${T('Channel')}">${chip('', T('All'), all.length)}${f ? f.o.map(o => chip(o, many[f.keys[o]] || o, all.filter(r => r.type === o).length)).join('') : ''}</div>`;
};
A.chan = v => { setQ('type', v); S.pg = 0; draw(); };
PARTS.list.activity = (d, rs) => {
  rs.sort((a, b) => HD.at(b) - HD.at(a));
  const per = S.per || 20, pages = Math.max(1, Math.ceil(rs.length / per)), out = fld(d, 'outcome'); S.pg = Math.min(S.pg || 0, pages - 1);
  return `<div class="lw"><div class="hls">${rs.slice(S.pg * per, S.pg * per + per).map(r => { const k = HD.kind(r), t = HD.ticket(r), to = `openRec:${h(d.name)}/${h(r.name)}`;
    return `<div class="hl${S.name === r.name ? ' cur' : ''}" data-a="${to}"><i title="${h(r.type)}">${ic(HD.icon[k] || 'message-circle', 17)}</i><div><a href="#" data-a="${to}"><b>${h(HD.who(r))}</b></a><p>${h(r.summary || r.subject || r.title)}</p></div><span>${t ? `<span class="bd gray">${h(t)}</span>` : r.outcome ? `<span class="bd ${out?.hues[r.outcome] || 'gray'}">${h(r.outcome)}</span>` : ''}</span><small>${HD.date(HD.at(r))}${k === 'call' && r.duration ? `<br>${h(HD.dur(r.duration))}` : ''}</small></div>`; }).join('') || empty()}</div></div>${pager(rs.length, per, pages)}`;
};

/* ---------- the recording: read once from this server when it is asked for, then played from memory, so a click on a time always works ---------- */
const PL = { id: '', st: '', el: null, url: '', at: 0, want: null };
function plStop() { PL.el?.pause(); if (PL.url) URL.revokeObjectURL(PL.url); Object.assign(PL, { id: '', st: '', el: null, url: '', at: 0, want: null }); }
async function plLoad(r) {
  const id = r.name, src = recOf(r.recording_url).play; plStop(); if (!src) return; Object.assign(PL, { id, st: 'load' }); draw();
  try {
    const x = await fetch(src, { credentials: 'same-origin' }), b = x.ok ? await x.blob() : null; if (PL.id !== id) return;
    if (!b || !/^audio\//.test(b.type) || !b.size) throw 0;
    PL.url = URL.createObjectURL(b); const el = PL.el = new Audio(PL.url);
    el.addEventListener('timeupdate', plShow); ['play', 'pause', 'ended', 'durationchange'].forEach(n => el.addEventListener(n, () => { if (PL.el === el) { plShow(); plBtn(); } })); el.addEventListener('error', () => { if (PL.el === el) { PL.st = 'bad'; draw(); } });
    PL.st = 'on'; if (PL.want !== null) el.currentTime = PL.want; draw(); await el.play().catch(() => {});
  } catch { if (PL.id === id) { PL.st = 'bad'; draw(); } }
}
const plLen = () => Number.isFinite(PL.el?.duration) ? PL.el.duration : 0;
function plBtn() { const b = $('.hpl .go2'); if (b) { const on = PL.el && !PL.el.paused; b.innerHTML = ic(on ? 'pause' : 'play', 18); b.setAttribute('aria-label', on ? T('Pause') : T('Play')); } }
/* the line being said is the last one that has started */
function plShow() {
  const t = PL.el?.currentTime || 0, s = $('#hseek'); if (!s) return; s.max = plLen() || 1; s.value = t; s.style.setProperty('--p', (plLen() ? t / plLen() * 100 : 0) + '%'); s.setAttribute('aria-valuetext', HD.clock(t)); $('.hpl time').textContent = `${HD.clock(t)} / ${HD.clock(plLen())}`;
  const l = $$('.htr [data-t]'), i = t > 0 || !PL.el.paused ? l.findLastIndex(x => +x.dataset.t <= t + .05) : -1; l.forEach((x, j) => { x.classList.toggle('say', i === j); i === j ? x.setAttribute('aria-current', 'true') : x.removeAttribute('aria-current'); });
}
A.hplay = () => { const r = S.draft; if (PL.id !== r.name || PL.st === 'bad') return plLoad(r); if (PL.el) PL.el.paused ? PL.el.play().catch(() => {}) : PL.el.pause(); };
A.hseek = async t => { const r = S.draft; if (PL.id !== r.name || PL.st !== 'on') { if (PL.id === r.name && PL.st === 'load') { PL.want = +t; return; } const p = plLoad(r); PL.want = +t; return p; } PL.el.currentTime = +t; PL.el.play().catch(() => {}); plShow(); };
document.addEventListener('input', e => { if (e.target.id === 'hseek' && PL.el) { PL.el.currentTime = +e.target.value; plShow(); } });
PARTS.after.push(() => { if (PL.id && (S.name !== PL.id || S.page !== 'doc')) plStop(); if (PL.el) { plShow(); plBtn(); } });

/* ---------- the record: what was said ---------- */
function recHtml(r) {
  const x = recOf(r.recording_url), mine = PL.id === r.name;
  if (x.link) return `<p class="hno">${T('The recording is kept elsewhere.')} <a href="${h(x.link)}" target="_blank" rel="noopener noreferrer">${T('Open the recording')}</a></p>`;
  if (!x.play) return `<p class="hno">${T('No recording was kept for this call.')}</p>`;
  if (mine && PL.st === 'bad') return `<p class="hno">${T('This recording could not be read.')} <button class="lk" data-a="hplay">${T('Try again')}</button></p>`;
  const wait = mine && PL.st === 'load', on = mine && PL.st === 'on';
  return `<div class="hpl"><button class="go2" data-a="hplay" data-k="hplay" aria-label="${T('Play')}"${wait ? ' disabled' : ''}>${ic('play', 18)}</button><input type="range" id="hseek" data-k="hseek" min="0" max="1" step="0.1" value="0" aria-label="${T('Position in the recording')}"${on ? '' : ' disabled'}><time>${wait ? T('Loading…') : `0:00${/^[\d:]{4,8}$/.test(r.duration || '') ? ' / ' + h(r.duration.replace(/^0(\d:)/, '$1')) : ''}`}</time></div>`;
}
const SAYS = { customer: r => titleOf(BYKEY.contact?.name, r.contact) || T('Customer'), kaby: () => 'Kaby', person: r => r.agent_name && r.agent_name !== 'Kaby' ? r.agent_name : T('The team') };
function saidHtml(r, l, bubbles, seek) {
  return `<ol class="${bubbles ? 'hbb' : 'htr'}">${l.map(x => { const at = x.t === null ? '' : seek ? `<button class="ht" data-a="hseek:${x.t}" aria-label="${T('Listen from')} ${HD.clock(x.t)}">${HD.clock(x.t)}</button>` : `<span class="ht">${HD.clock(x.t)}</span>`, mark = x.t === null || x.action ? '' : ` data-t="${x.t}"`;
    return x.action ? `<li class="did">${at}<p>${ic('check', 14)}<span><b>Kaby</b> ${h(x.action)}</span></p></li>` : `<li class="${x.who}"${mark}>${at}<div><b>${h(SAYS[x.who](r))}</b><p>${h(x.text)}</p></div></li>`; }).join('')}</ol>`;
}
PARTS.top.activity = (d, r) => {
  if (r.name === '*') return ''; const k = HD.kind(r);
  return `<div class="hmt"><i>${ic(HD.icon[k] || 'message-circle', 18)}</i><div><b>${h(HD.who(r))}</b><small>${[r.type, HD.date(HD.at(r), 1), k === 'call' && HD.dur(r.duration)].filter(Boolean).map(h).join(' · ')}</small></div>${CHATS && r.ticket && rowOf(BYKEY.support_ticket, r.ticket) ? `<button class="bt soft" data-a="tchat:${h(r.ticket)}">${ic('kaby-comment')}<span>${T('Open the ticket’s chat')}</span></button>` : ''}</div>`;
};
PARTS.below.activity = (d, r) => {
  const k = HD.kind(r), l = saidIn(r), text = r.transcript && !l.length ? r.transcript : r.body, sum = r.summary && r.summary !== r.body ? `<p class="hsum">${h(r.summary)}</p>` : '';
  const said = l.length ? saidHtml(r, l, k === 'chat', k === 'call' && !!recOf(r.recording_url).play) : text ? `<div class="htx">${h(text)}</div>` : `<p class="hno">${k === 'email' ? T('This e-mail has no text.') : k === 'call' ? T('No transcript for this call.') : T('No message in this chat.')}</p>`;
  return `<section class="fs hsd"><h3>${h(k === 'email' ? r.subject || r.type : k === 'call' ? T('Recording and transcript') : T('Conversation'))}</h3>${sum}${k === 'call' ? recHtml(r) : ''}${k === 'email' && r.remote_address ? `<p class="hno">${h(r.remote_address)}</p>` : ''}${said}</section>`;
};

/* ---------- the ticket: the chat of Kaby about it, its journal, everything exchanged, and the record ----------
   The chat is DSH's own, drawn by the window around this frame over the room kept for it (`#hck`): `tkFollow` says where that is, and that it must hide under whatever opens on top. */
const CHATS = QS.get('chat') === '1';
const TK = { tab: 'chat', id: '', st: '', sid: '', busy: false, on: false, said: '' };
const tkReal = n => !!n && n !== '*' && !/^new-/.test(n);
const tkIs = () => S.page === 'doc' && S.dt === BYKEY.support_ticket?.name && tkReal(S.name);
async function tkAct(op) {
  const id = S.name; if (TK.busy) return; Object.assign(TK, { id, busy: true });
  const x = await api('POST', '/ticket-chat', { db: DB, id, op, lang: LANG }); TK.busy = false;
  if (S.name !== id) return void draw();
  const said = x.error === 'no_chat' ? T('The chats cannot be reached right now.') : why(x);
  if (!x.ok) TK.st === 'on' ? toast(said) : Object.assign(TK, { st: 'bad', why: said });
  else if (x.session) { Object.assign(TK, { st: 'on', sid: x.session }); if (x.asked) { TK.tab = 'chat'; toast(T('Kaby is on it')); } } else Object.assign(TK, { st: 'gone', gone: x.gone });
  draw();
}
A.tktab = t => { TK.tab = t; draw(); };
A.tkask = () => { if (!TK.busy) { const p = tkAct('ask'); draw(); return p; } };
A.tknew = () => tkAct('new'); A.tkopen = () => { TK.st = ''; draw(); };
A.tchat = id => { TK.tab = 'chat'; go({ dt: BYKEY.support_ticket.name, name: id }); };
const tkTalks = r => (BYKEY.activity?.rows || []).filter(x => x.ticket === r.name).sort((x, y) => HD.at(x) - HD.at(y));
function talksHtml(l) {
  const a = BYKEY.activity;
  return l.length ? `<div class="hls hin">${l.map(x => { const k = HD.kind(x); return `<button class="hl" data-a="openRec:${h(a.name)}/${h(x.name)}"><i>${ic(HD.icon[k] || 'message-circle', 17)}</i><div><b>${h(x.type)}</b><p>${h(x.summary || x.subject || x.title)}</p></div><small>${HD.date(HD.at(x))}${k === 'call' && x.duration ? `<br>${h(HD.dur(x.duration))}` : ''}</small></button>`; }).join('')}</div>` : `<p class="hno">${T('No call, e-mail or chat about this ticket yet.')}</p>`;
}
function chatHtml() {
  if (TK.st === 'on') return '<div class="hck" id="hck"></div>';
  const say = (p, act, l) => `<div class="hck none"><p role="status">${p}</p>${act ? `<button class="bt soft" data-a="${act}">${l}</button>` : ''}</div>`;
  if (TK.st === 'gone') return say(TK.gone === 'archived' ? T('The chat of this ticket was archived.') : T('The chat of this ticket was deleted.'), 'tknew', T('Start a new chat'));
  return TK.st === 'bad' ? say(h(TK.why), 'tkopen', T('Try again')) : say(T('Opening the chat…'));
}
PARTS.below.support_ticket = () => ''; // what points at a ticket has its own tab
PARTS.page.support_ticket = (d, r) => {
  if (tkReal(r.name) && TK.id !== r.name) Object.assign(TK, { id: r.name, st: '', sid: '' });
  const l = tkTalks(r), tabs = [...(CHATS ? [['chat', T('Chat')], ['journal', T('Journal')]] : []), ['talks', T('Interactions'), l.length], ['record', T('Record')]], cur = (tabs.find(t => t[0] === TK.tab) || tabs[0])[0];
  const bar = `<div class="htb"><div class="tabs" role="tablist">${tabs.map(([k, t, n]) => `<button role="tab" data-a="tktab:${k}" data-k="tk${k}" aria-selected="${k === cur}">${t}${n ? ` <small>${n}</small>` : ''}</button>`).join('')}</div>${CHATS ? `<button class="bt soft" data-a="tkask" data-k="tkask" aria-label="${T('Ask Kaby to handle it')}"${TK.busy ? ' disabled' : ''}>${ic('kaby-comment')}<span>${T('Ask Kaby to handle it')}</span></button>` : ''}</div>`;
  return { bar, body: cur === 'record' ? '' : cur === 'talks' ? `<div class="hkb">${talksHtml(l)}</div>` : chatHtml() };
};
function tkFollow() {
  const live = CHATS && tkIs() && TK.st === 'on' && TK.id === S.name, b = live && $('#hck')?.getBoundingClientRect();
  const over = b && $$('#pop:not([hidden]),dialog[open],#cm,#br,.nav #side').some(x => { const r = x.getBoundingClientRect(); return r.width > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top; });
  const m = live ? { session: TK.sid, view: TK.tab === 'journal' ? 'journal' : 'chat', show: !!b && b.width > 0 && !over, ...(b ? { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) } : {}) } : null, s = JSON.stringify(m);
  if (s !== TK.said) { TK.said = s; parent.postMessage({ kbScreenChat: m }, location.origin); }
  TK.on = !!live; if (live) requestAnimationFrame(tkFollow);
}
PARTS.after.push(() => {
  if (!CHATS) return;
  document.body.classList.toggle('chatting', !!$('#hck'));
  if (tkIs() && !TK.busy && TK.id === S.name && TK.st === '' && ['chat', 'journal'].includes(TK.tab)) tkAct('open');
  if (!TK.on) tkFollow();
});
