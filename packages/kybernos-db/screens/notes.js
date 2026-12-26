/* kybernos-db screens: the Notes app, on the same engine as the others. notes.html loads it before comment.js, which starts the page through KB_START.
   A note is a row of the core table `note`, the one the CRM shows on a contact: its title is `body`, its text is Markdown (`text`), where [[table/id]] names a record. A whiteboard is a row of `note_board`.
   Links are typed once: LINKS() reads them again in the notes, on the boards, and in the relations the other modules already hold. */
const nokt = (fr, en) => kt(fr, en);
const NB = 'note_board', UNT = nokt('Sans titre', 'Untitled'), UNTS = ['Sans titre', 'Untitled'], NCOL = { note: '#c98a00', board: '#5c940d' };
/* kind: [one, several, icon, colour, its app]; the records of the other modules keep the look they have there */
const KINDS = {
  note: ['Note', 'Notes', 'notepad-text', NCOL.note, ''], contact: ['Contact', 'Contacts', 'user', '#3364ea', nokt('le CRM', 'the CRM')], company: [nokt('Entreprise', 'Company'), nokt('Entreprises', 'Companies'), 'building-2', '#7048e8', nokt('le CRM', 'the CRM')],
  order: [nokt('Commande', 'Order'), nokt('Commandes', 'Orders'), 'shopping-cart', '#0c8599', nokt('Ventes', 'Sales')], product: [nokt('Produit', 'Product'), nokt('Produits', 'Products'), 'package', '#d9480f', nokt('Produits', 'Products')], ticket: ['Ticket', 'Tickets', 'inbox', '#c2255c', 'HelpDesk'],
  project: [nokt('Projet', 'Project'), nokt('Projets', 'Projects'), 'folder-kanban', '#495057', nokt('Projets', 'Projects')], property: [nokt('Bien', 'Property'), nokt('Biens', 'Properties'), 'house', '#9c4221', nokt('Agence immobilière', 'Real estate agency')], article: ['Article', 'Articles', 'book-open', '#0b7285', nokt('Connaissances', 'Knowledge')],
  board: [nokt('Tableau blanc', 'Whiteboard'), nokt('Tableaux blancs', 'Whiteboards'), 'swatch-book', NCOL.board, ''],
};
/* the tables whose records a note can name, and what each is called here */
const LINKED = { contact: 'contact', orders: 'order', product: 'product', support_ticket: 'ticket', project: 'project', property: 'property', knowledge_article: 'article' };
const TODO0 = nokt('\n## À faire\n- [ ] ', '\n## To do\n- [ ] '), DECIDED = nokt('## Décidé\n- ', '## Decided\n- ');
/* kind of note: [key, word, colour, icon, the text it starts with] */
const TYPES = [['meeting', nokt('Réunion', 'Meeting'), 'blue', 'users', DECIDED + TODO0], ['call', nokt('Appel', 'Call'), 'green', 'phone', nokt('## Ce qu’il faut retenir\n- ', '## What to remember\n- ') + TODO0], ['visit', nokt('Visite', 'Visit'), 'teal', 'map', nokt('## Vu sur place\n- ', '## Seen there\n- ') + TODO0], ['idea', nokt('Idée', 'Idea'), 'orange', 'lightbulb', ''],
  ['decision', nokt('Décision', 'Decision'), 'purple', 'circle-check', nokt('> [!] La décision, en une phrase.\n## Pourquoi\n\n## Ce que ça change\n- ', '> [!] The decision, in one sentence.\n## Why\n\n## What it changes\n- ')], ['page', 'Page', 'gray', 'notepad-text', ''], ['day', 'Journal', 'pink', 'calendar-days', TODO0.trim() + nokt('\n## Idées\n- ', '\n## Ideas\n- ')]];
APP.home = () => ['quick', 'recent', 'graph', 'todo', 'sort', 'boards'].map(t => ({ t }));
Object.assign(LAY, {
  note: { en: 'Note', fr: 'Note', plural: ['Notes', 'Notes'], icon: 'notepad-text', view: 'gallery', status: 'kind', main: [['body']], secs: [], cols: ['kind', 'about', 'book', 'scope', 'day'], std: ['body'], mute: ['about', 'contact'] },
  [NB]: { en: 'Whiteboard', fr: 'Tableau blanc', plural: ['Whiteboards', 'Tableaux blancs'], icon: 'swatch-book', view: 'gallery', page: true, main: [['title']], secs: [], cols: ['book', 'scope'], std: ['title'] },
});
const K = k => BYKEY[k], rec = (k, n) => rowOf(K(k), real(n)), opt = (t, n, k) => fld(K(t), n).o.find(l => fld(K(t), n).keys[l] === k) || '', keyOfF = (t, n, v) => fld(K(t), n).keys[v] || '';
const b1 = (a, l, c = 'soft', i = '') => `<button class="bt ${c}" data-a="${h(a)}">${i ? ic(i) : ''}<span>${l}</span></button>`, nt = t => `<p class="nt">${t}</p>`;
const nrm = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’]/g, "'").toLowerCase(), cut = (t, n) => t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + '…' : t, quoted = t => nokt(`« ${t} »`, `“${t}”`);
const tk = r => TYPES.find(t => t[0] === keyOfF('note', 'kind', r.kind)) || TYPES[5], t0 = r => UNTS.includes(r.title) ? '' : String(r.title || ''), tN = r => cut(t0(r), 90) || UNT;
const sgn = t => String(t).trim().split(/\s+/).slice(0, 2).map(w => Array.from(w)[0]).join('').toUpperCase();
/* a note nobody chose a reader for (written before this app) is shown as the team's: that is who sees it */
const mineOnly = (t, r) => keyOfF(t, 'scope', r.scope) === 'me', scopeW = (t, r) => r.scope || opt(t, 'scope', 'team');

/* ---------- what a note is about: one « table/id » a line. The first contact is also kept in `contact`, where the CRM reads it ---------- */
const ABOUT = v => String(v || '').split('\n').map(x => x.trim()).filter(Boolean);
const onOf = r => { const l = ABOUT(r.about), c = r.contact && 'contact/' + r.contact; return c && !l.includes(c) ? [c, ...l] : l; };
const setOn = (r, l) => { l = [...new Set(l)]; r.about = l.join('\n'); if ('contact' in r) r.contact = (l.find(x => x.startsWith('contact/')) || '').slice(8); };
const addOn = (r, id) => setOn(r, [...onOf(r), id]), offOn = (r, id) => setOn(r, onOf(r).filter(x => x !== id));

/* ---------- pictures: files of the record, named by their hash. A new one is shown from memory until the record holds it ---------- */
const FRESH = new Map();
const srcOf = (d, r, n, hash) => FRESH.get(hash) || (/^[0-9a-f]{64}$/.test(hash || '') ? urlOf(d, r, n, { hash }) : ''), coverOf = r => { const x = [].concat(r.cover || [])[0]; return x ? srcOf(K('note'), r, 'cover', x.hash) : ''; };
const picN = (r, hash) => srcOf(K('note'), r, 'files', hash), picB = (r, hash) => srcOf(K(NB), r, 'files', hash);
let PICK_CB = null;
const pickImg = fn => { PICK_CB = fn; $('#nfile').click(); };
async function takeImg(f) {
  const fn = PICK_CB, d = D(); PICK_CB = null; if (!f || !fn) return; if (!isImg(f)) return toast(nokt('Choisis une image PNG, JPEG, WebP ou GIF', 'Choose a PNG, JPEG, WebP or GIF picture'));
  const x = await send(d, 'files', f.name, f.type, f); if (!x.ok) return toast(why(x)); FRESH.set(x.file.hash, await new Promise(ok => { const q = new FileReader(); q.onload = () => ok(q.result); q.onerror = () => ok(''); q.readAsDataURL(f); })); fn(x.file);
}

/* ---------- everything that can be linked, under one name: « table/id » ---------- */
let REC = {}, NAMES = [], OLDN = new Map(), RECV = 0;
const subOf = (k, d, r) => { const say = (...l) => l.filter(x => x !== '' && x != null && x !== false).join(', '), st = d.status ? r[d.status] : ''; return k === 'contact' ? say(r.job_title, r.company ? titleOf(d.name, r.company) : '', r.job_title || r.company ? '' : r.email || r.city) : k === 'order' ? say(r.value === '' ? '' : cash(r.value), st) : k === 'product' ? say(r.price === '' ? '' : cash(r.price), r.stock === '' ? '' : nokt(`${numF(r.stock)} en stock`, `${numF(r.stock)} in stock`)) : k === 'ticket' ? say(idOf(d, r), st) : say(st); };
function records() {
  REC = {}; NAMES = []; RECV++;
  Object.entries(LINKED).forEach(([key, k0]) => { const d = K(key); d?.rows.forEach(r => { const k = key === 'contact' && keyOf(d, r, 'kind') === 'company' ? 'company' : k0, id = key + '/' + r.name, t = String(r[d.title] || '').trim() || idOf(d, r) || KINDS[k][0], w = nrm(t); REC[id] = { id, k, t, sub: subOf(k0, d, r), img: firstOf(d, r, 'photo', isImg) }; if (t.length > 3) NAMES.push([REC[id], w, /[a-z0-9]+/.exec(w)?.[0] || '']); }); });
}
function obj(id) {
  const i = String(id).indexOf('/'), k = id.slice(0, i), n = real(id.slice(i + 1)); id = k + '/' + n; if (REC[id]) return REC[id]; const r = (k === 'note' || k === NB) && rec(k, n); if (!r) return null;
  return k === 'note' ? { id, k, t: tN(r), sub: tk(r)[1] + ', ' + agoL(r._m), icon: tk(r)[3], img: coverOf(r), r } : { id, k: 'board', t: tN(r), sub: plu(r.items.length, nokt('carte', 'card')), r };
}
const icoK = o => o.icon || KINDS[o.k][2], colK = o => KINDS[o.k][3];
const thumb = (o, s = 34) => { const people = o.k === 'contact'; return o.img ? `<img class="tb1${people ? ' rd' : ''}" src="${h(o.img)}" alt="" style="width:${s}px;height:${s}px">` : `<i class="tb1 no${people ? ' rd' : ''}" style="width:${s}px;height:${s}px;--c:${colK(o)}">${people ? h(sgn(o.t)) : ic(icoK(o), Math.round(s * .5))}</i>`; };
const chipO = (id, x = '') => { const o = obj(id); return o ? `<button class="mn" data-a="see:${h(o.id)}" style="--c:${colK(o)}">${ic(icoK(o), 13)}<span>${h(o.t)}</span></button>${x}` : ''; };

/* ---------- the text: Markdown to the screen, and back ---------- */
const LNK = /\[\[([a-z_]+\/[^\]|\s]+)\]\]/g, PHO = '!\\[\\[photo:([^\\]]+)\\]\\]';
const plain = md => md.replace(new RegExp(PHO, 'g'), ' ').replace(/\{\{[^}]+\}\}/g, ' ').replace(LNK, (_, id) => obj(id)?.t || '').replace(/^\s*(#{1,3}|- \[.\]|[-*]|\d+\.|>( \[!\])?|\|?[-|:\s]+\|$)\s?/gm, '').replace(/[*_=`|]/g, '').replace(/\n+/g, '\n').trim();
const inl = s => h(s).replace(LNK, (_, id) => { const o = obj(id); return o ? `<a class="mn" contenteditable="false" data-l="${h(o.id)}" style="--c:${colK(o)}">${ic(icoK(o), 13)}<span>${h(o.t)}</span></a>` : `<a class="mn gone" contenteditable="false" data-l="${id}">${nokt('fiche non disponible', 'record not available')}</a>`; }).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/==([^=]+)==/g, '<mark>$1</mark>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/(^|[\s(])_([^_\s][^_]*)_(?=$|[\s).,;:!?])/g, '$1<i>$2</i>');
function outl(n) { let o = ''; n.childNodes.forEach(c => { if (c.nodeType === 3) o += c.data.replace(/[\u200b\n]/g, ''); else if (c.dataset?.l) o += `[[${c.dataset.l}]]`; else if (c.tagName === 'BR' || c.tagName === 'svg') o += ''; else { const x = outl(c), w = { B: '**', STRONG: '**', I: '_', EM: '_', MARK: '==', CODE: '`' }[c.tagName] || ''; o += x.trim() ? w + x + w : x; } }); return o; }
/* a block = [kind, text, more] */
function toB(md) {
  const L = String(md || '').split('\n'), o = []; let m;
  for (let i = 0; i < L.length; i++) { const l = L[i];
    if (/^\|/.test(l)) { const t = [l]; while (/^\|/.test(L[i + 1] || '')) t.push(L[++i]); o.push(['table', t.join('\n')]); }
    else if ((m = /^(##?) (.*)/.exec(l))) o.push([m[1].length > 1 ? 'h3' : 'h2', m[2]]); else if ((m = /^- \[(.)\] ?(.*)/.exec(l))) o.push(['todo', m[2], m[1] !== ' ']); else if ((m = /^[-*] ?(.*)/.exec(l)) && !/^---|^\*\*/.test(l)) o.push(['li', m[1]]); else if ((m = /^\d+\. ?(.*)/.exec(l))) o.push(['ol', m[1]]);
    else if ((m = /^> \[!\] ?(.*)/.exec(l))) o.push(['call', m[1]]); else if ((m = /^> ?(.*)/.exec(l))) o.push(['quote', m[1]]); else if (/^---/.test(l)) o.push(['hr', '']); else if ((m = new RegExp('^' + PHO + ' ?(.*)').exec(l))) o.push(['img', m[2], m[1]]);
    else if ((m = /^\{\{(board|orders):([^}]+)\}\}/.exec(l))) o.push(['view', m[2], m[1]]); else if (l.trim() || !o.length) o.push(['p', l]); }
  return o;
}
const ofB = ([t, x, y]) => t === 'h2' ? '# ' + x : t === 'h3' ? '## ' + x : t === 'todo' ? `- [${y ? 'x' : ' '}] ${x}` : t === 'li' ? '- ' + x : t === 'ol' ? '1. ' + x : t === 'call' ? '> [!] ' + x : t === 'quote' ? '> ' + x : t === 'hr' ? '---' : t === 'img' ? `![[photo:${y}]] ${x}` : t === 'view' ? `{{${y}:${x}}}` : x;
const excerpt = (r, n = 150) => cut(plain(r.md).split('\n').filter(Boolean).join(' '), n);

/* ---------- the links: [from, to, what they are, why] ---------- */
let _L = null, _N = new Map();
const lineOf = (md, i) => { const a = md.lastIndexOf('\n', i) + 1, b = md.indexOf('\n', i); return md.slice(a, b < 0 ? undefined : b); };
/* on a board, items and edges are kept as text in `data` */
const readB = r => { if (r._d === r.data && r.items) return; r._d = r.data; let v = null; try { v = JSON.parse(r.data || '{}'); } catch { /* not a drawing of ours: shown empty, and kept until somebody draws */ } r.items = Array.isArray(v?.items) ? v.items.filter(Array.isArray) : []; r.edges = Array.isArray(v?.edges) ? v.edges.filter(Array.isArray) : []; };
const packB = r => { r.data = r._d = JSON.stringify({ items: r.items, edges: r.edges }); };
function LINKS() {
  if (_L) return _L; const l = [], seen = new Map(), add = (a, b, k, why) => { if (a === b) return; const x = obj(a), y = obj(b); if (!x || !y) return; a = x.id; b = y.id; const key = a < b ? a + ' ' + b : b + ' ' + a, old = seen.get(key); if (old) { if (k === 'cite' && !old.why2) old.why2 = why; return; } const e = { a, b, k, why, key }; seen.set(key, e); l.push(e); };
  K('note').rows.forEach(r => { const a = 'note/' + r.name, md = r.md || ''; onOf(r).forEach(b => add(a, b, 'on', nokt('La note concerne cette fiche', 'The note is about this record'))); for (const m of md.matchAll(LNK)) add(a, m[1], 'cite', plain(lineOf(md, m.index))); for (const m of md.matchAll(/\{\{board:([^}]+)\}\}/g)) add(a, NB + '/' + m[1], 'cite', nokt('Le tableau est affiché dans la note', 'The board is shown in the note')); });
  K(NB).rows.forEach(r => { const a = NB + '/' + r.name; onOf(r).forEach(b => add(a, b, 'on', nokt('Le tableau concerne cette fiche', 'The board is about this record'))); r.items.forEach(i => i[1] === 'obj' && add(a, i[6], 'cite', nokt('Posé sur le tableau', 'Placed on the board'))); });
  /* what the other modules already know: each of their relations, by its own name */
  Object.keys(LINKED).forEach(key => { const d = K(key); if (!d) return; vf(d).filter(f => ['Link', 'Links'].includes(f.t) && DT[f.o] && LINKED[DT[f.o].key]).forEach(f => d.rows.forEach(r => [].concat(r[f.n] || []).forEach(v => add(key + '/' + r.name, DT[f.o].key + '/' + v, 'rel', nokt(`Champ « ${f.l} » de la fiche`, `Field “${f.l}” of the record`))))); });
  K('order_line')?.rows.forEach(r => r.order && r.product && add('orders/' + r.order, 'product/' + r.product, 'rel', r.quantity ? nokt(`${numF(r.quantity)} dans la commande`, `${numF(r.quantity)} in the order`) : nokt('Dans la commande', 'In the order')));
  _N = new Map(); l.forEach(e => { [[e.a, e.b], [e.b, e.a]].forEach(([x, y]) => { if (!_N.has(x)) _N.set(x, []); _N.get(x).push([e, y]); }); });
  /* the orders of one customer that no note names stand together, as one dot, until somebody opens it */
  OLDN = new Map(); Object.values(REC).forEach(o => { o.old = ''; }); Object.values(REC).forEach(o => { if (!['contact', 'company'].includes(o.k)) return; const lone = (_N.get(o.id) || []).filter(([e, y]) => e.k === 'rel' && REC[y]?.k === 'order' && !(_N.get(y) || []).some(([z]) => z.k !== 'rel')); if (lone.length < 5) return; OLDN.set(o.id, lone.length); lone.forEach(([, y]) => { REC[y].old = o.id; }); });
  return _L = l;
}
const nearOf = id => { LINKS(); return (_N.get(id) || []).map(([x, y]) => ({ ...x, o: obj(y) })).filter(x => x.o); };
const reind = () => { _L = null; K(NB)?.rows.forEach(readB); };

/* ---------- a name written without a link: which one, and where in the text. Whoever says « ignore » is not asked again on this computer ---------- */
const NOKEY = 'kb-notes-ignored:' + DB, NO = new Set((() => { try { return JSON.parse(localStorage.getItem(NOKEY) || '[]'); } catch { return []; } })()), UN = new WeakMap();
const noAsk = (k, on = true) => { on ? NO.add(k) : NO.delete(k); try { localStorage.setItem(NOKEY, JSON.stringify([...NO].slice(-500))); } catch { /* private window: asked again next time */ } };
/* every name that can be recognised, under its first word: a text only asks for the words it holds */
let BYW = null, BYWK = '';
const namesBy = () => { const k = RECV + ' ' + K('note').rows.length; if (BYWK === k) return BYW; BYWK = k; BYW = new Map(); const put = (o, w, f) => { f ||= ''; BYW.has(f) ? BYW.get(f).push([o, w]) : BYW.set(f, [[o, w]]); }; NAMES.forEach(x => put(...x)); K('note').rows.forEach(x => { const w = nrm(t0(x)); if (w.length > 8 && w.length < 90) put({ id: 'note/' + x.name }, w, /[a-z0-9]+/.exec(w)?.[0]); }); return BYW; };
function unlinked(r) {
  const md = r.md || '', key = RECV + ' ' + K('note').rows.length + ' ' + NO.size + ' ' + md, had = UN.get(r); if (had?.[0] === key) return had[1];
  const bare = md.replace(LNK, m => '\u0000'.repeat(m.length)).replace(new RegExp(PHO, 'g'), m => '\u0000'.repeat(m.length)), n = nrm(bare), t = n.length === bare.length ? n : bare.toLowerCase(), words = new Set(t.match(/[a-z0-9]+/g) || []), done = new Set(onOf(r)); for (const m of md.matchAll(LNK)) done.add(m[1]); let out = [];
  const look = (o, w) => { if (done.has(o.id) || NO.has(r.name + ' ' + o.id)) return; for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + 1)) if (!/[a-z0-9]/.test(t[i - 1] || ' ') && !/[a-z0-9]/.test(t[i + w.length] || ' ')) { out.push({ o, i, n: w.length, w: bare.slice(i, i + w.length) }); return; } };
  done.add('note/' + r.name); if (md.trim()) ['', ...words].forEach(f => namesBy().get(f)?.forEach(x => look(...x)));
  out = out.filter(x => !out.some(y => y !== x && y.i <= x.i && y.i + y.n >= x.i + x.n && y.n > x.n)).map(x => ({ ...x, o: obj(x.o.id) })).filter(x => x.o).slice(0, 12); UN.set(r, [key, out]); return out;
}
const todosOf = r => toB(r.md).filter(b => b[0] === 'todo'), lonely = r => !nearOf('note/' + r.name).length;

/* ---------- saving: a text is written a moment after the last key, everything else with the next drawing ---------- */
let LATER = 0, DUE = false, OFF = false;
const saysave = () => { const e = $('#svd'); if (e) e.innerHTML = OFF ? `<span>${nokt('Pas encore enregistré', 'Not saved yet')}</span>` : DUE || WAIT ? `<span>${nokt('Enregistrement…', 'Saving…')}</span>` : ic('check', 14) + `<span>${nokt('Enregistré', 'Saved')}</span>`; };
/* the host does not answer: what was typed stays to be sent, and goes again every 3 s until it does */
const send1 = () => { OFF = false; sync(); LINE.then(() => setTimeout(saysave, 60)); }, unsentN = again => { again(); OFF = true; clearTimeout(LATER); LATER = setTimeout(() => { DUE = true; flush(); }, 3000); saysave(); };
const flush = () => { clearTimeout(LATER); if (!DUE) return; DUE = false; send1(); }, later = () => { DUE = true; clearTimeout(LATER); LATER = setTimeout(flush, 700); saysave(); };
const touchN = r => { r._m = Date.now(); r._mby = who('person'); reind(); if (S.draft?.name === r.name) S.draft = structuredClone(r); later(); };

/* The host may answer with rows older than what is typed here. A field changed here and not sent keeps its value, and stays to be sent; while a write is on its way during such a reading, the open page keeps all of its own (the table is read again after it) and a page being created stays. What the host refused is not kept */
const unsavedN = d => {
  if (!['note', NB].includes(d.key)) return; const busy = HEARD && WAIT, l = d.rows.map(r => { const s = SNAP.get(r.name), f = held(d).filter(x => !x.ro); return { r, s, f: !s ? null : busy && r.name === S.name ? f : f.filter(x => !same(r[x.n], s.v[x.n])) }; }).filter(x => !x.f || x.f.length || busy && /^new-/.test(x.r.name));
  return () => l.forEach(({ r, s, f }) => { const now = d.rows.find(x => x.name === r.name); if (now) f?.forEach(x => { now[x.n] = r[x.n]; }); else if (/^new-/.test(r.name)) { d.rows.push(r); if (s) SNAP.set(r.name, s); } });
};

/* ---------- list, cards, calendar ---------- */
const kindT = (r, s = 17) => { const t = tk(r); return `<i class="ti" style="--c:${HUE[t[2]] || '#868e96'}">${ic(t[3], s)}</i>`; };
const ab = r => { const l = onOf(r).map(obj).filter(Boolean); return l.slice(0, 3).map(o => `<span class="ab" title="${h(KINDS[o.k][0] + nokt(' : ', ': ') + o.t)}">${thumb(o, 22)}</span>`).join('') + (l.length === 1 ? `<span class="abt">${h(l[0].t)}</span>` : l.length ? `<span class="abt">${plu(l.length, nokt('fiche', 'record'))}</span>` : `<span class="mu0">${nokt('Rien pour l’instant', 'Nothing yet')}</span>`); };
const paper = r => `<div class="pap">${toB(r.md).filter(b => !['img', 'view', 'table', 'hr'].includes(b[0])).slice(0, 7).map(([t, x, y]) => `<p class="${t}${y ? ' ok' : ''}">${['todo', 'li', 'ol'].includes(t) ? '<i></i>' : ''}<span>${h(plain(x))}</span></p>`).join('')}</div>`;
const lockI = (t, r) => mineOnly(t, r) ? '' : `<span class="mt0" title="${h(scopeW(t, r))}">${ic('users', 14)}</span>`;
Object.assign(SMART, {
  note: { ex: nokt('réunions sans lien', 'meetings without a link'), cal: 'day', dates: { day: 'past' }, num: [],
    flags: [['todo', nokt('Avec des choses à faire', 'With things to do'), /a faire|taches?|to ?dos?/, r => todosOf(r).some(b => !b[2]), 9], ['alone', nokt('Sans aucun lien', 'Without any link'), /sans (aucun )?liens?|isolees?|without (a |any )?links?/, r => lonely(r), 8], ['names', nokt('Noms à relier', 'Names to link'), /a relier|noms? reconnus?|to link/, r => unlinked(r).length > 0, 7], ['photo', nokt('Avec une photo', 'With a picture'), /avec (une )?photos?|with (a )?pictures?/, r => /!\[\[photo/.test(r.md || ''), 4]],
    tots: [['n', nokt('Choses à faire', 'Things to do'), l => numF(sumOf(l, r => todosOf(r).filter(b => !b[2]).length))], ['l', nokt('Liens', 'Links'), l => numF(sumOf(l, r => nearOf('note/' + r.name).length))]],
    lead: r => `<span class="sk1">${kindT(r)}<span class="t2"><span>${r._like ? ic('pin', 13) : ''}${h(tN(r))}</span><small>${h(excerpt(r, 110))}</small></span></span>`, show: { about: (v, r) => `<span class="abs">${ab(r)}</span>`, scope: (v, r) => h(scopeW('note', r)), kind: (v, r) => badge(D(), r.kind) },
    card: r => `<a href="#" data-a="openRec:Note/${h(r.name)}">${h(tN(r))}</a><p class="ds1">${h(excerpt(r, 90))}</p><p class="abs">${ab(r)}</p>`, calT: r => tN(r),
    tile: r => { const n = nearOf('note/' + r.name).length, left = todosOf(r).filter(b => !b[2]).length, cv = coverOf(r); return `<article class="gc ntc" data-a="openRec:Note/${h(r.name)}"><div class="tp">${cv ? `<img src="${h(cv)}" alt="" loading="lazy">` : paper(r)}<span class="gk">${ic(tk(r)[3], 13)}${h(tk(r)[1])}</span>${r._like ? `<span class="gk pn1" title="${nokt('Épinglée', 'Pinned')}">${ic('pin', 13)}</span>` : ''}</div><a href="#" data-a="openRec:Note/${h(r.name)}">${h(tN(r))}</a>${cv ? `<p class="ds1">${h(excerpt(r, 100))}</p>` : ''}<p class="abs">${ab(r)}<span class="sp"></span>${lockI('note', r)}${left ? `<span class="mt0" title="${left} ${nokt('à faire', 'to do')}">${ic('square-check-big', 14)}${left}</span>` : ''}<span class="mt0" title="${plu(n, nokt('lien', 'link'))}">${ic('network', 14)}${n}</span></p></article>`; } },
  [NB]: { ex: 'clients', flags: [], tots: [['n', nokt('Cartes posées', 'Cards placed'), l => numF(sumOf(l, r => r.items.length))]], show: { scope: (v, r) => h(scopeW(NB, r)) }, lead: r => `<span class="sk1"><i class="ti" style="--c:${NCOL.board}">${ic('swatch-book', 17)}</i><span class="t2"><span>${h(tN(r))}</span><small>${plu(r.items.length, nokt('carte', 'card'))}, ${plu(r.edges.length, nokt('flèche', 'arrow'))}</small></span></span>`,
    tile: r => `<article class="gc ntc" data-a="openRec:${h(K(NB).name)}/${h(r.name)}"><div class="tp bd0">${miniB(r)}</div><a href="#" data-a="openRec:${h(K(NB).name)}/${h(r.name)}">${h(tN(r))}</a><p class="abs"><span class="abt">${h([r.book, plu(r.items.length, nokt('carte', 'card'))].filter(Boolean).join(', '))}</span><span class="sp"></span>${lockI(NB, r)}</p></article>` },
});

/* ---------- notebooks: free words, those already used and three to start with ---------- */
const BOOK0 = [nokt('Clients', 'Customers'), nokt('Idées', 'Ideas'), 'Journal'], BOOKI = { [BOOK0[0]]: 'user', [BOOK0[1]]: 'lightbulb', Journal: 'calendar-days' };
const books = () => { const l = [...new Set([...K('note').rows, ...K(NB).rows].map(r => r.book).filter(Boolean))].sort((a, b) => a.localeCompare(b)); return l.length ? l : BOOK0; };

/* ---------- the page of a note ---------- */
let NTAB = 'l';
const selP = (n, r, i, dis) => { const d = D(), f = fld(d, n), v = n === 'scope' ? scopeW(d.key, r) : n === 'kind' ? r.kind || opt('note', 'kind', 'page') : r[n]; return `<span class="prp">${ic(i, 15)}<select data-np="${n}" aria-label="${h(f.l)}"${dis ? ' disabled' : ''}>${f.o.map(o => `<option${o === v ? ' selected' : ''}>${h(o)}</option>`).join('')}</select>${ic('chevron-down', 12)}</span>`; };
/* only its author says who sees a note: kept by somebody else, it would leave the screen of whoever changed it */
const scopeP = r => selP('scope', r, mineOnly(D().key, r) ? 'lock' : 'users', r._by !== who('person')), bookP = r => `<button class="prp" data-a="bookp" aria-haspopup="dialog">${ic('folder', 15)}<span>${h(r.book || nokt('Sans carnet', 'No notebook'))}</span>${ic('chevron-down', 12)}</button>`;
const tagsOf = r => String(r.tags || '').split(',').map(x => x.trim()).filter(Boolean);
const onRow = r => { const l = onOf(r).filter(obj); return `<div class="onr"><span class="onl1">${nokt('Concerne', 'About')}</span>${l.map(id => `<span class="mng">${chipO(id, `<button class="mnx" data-a="off:${h(id)}" aria-label="${nokt('Détacher', 'Detach')} ${h(obj(id).t)}">${ic('x', 12)}</button>`)}</span>`).join('')}<button class="adc" data-a="attachO" aria-haspopup="dialog">${ic('plus', 14)}${l.length ? nokt('Rattacher', 'Attach') : nokt('Rattacher à une fiche', 'Attach to a record')}</button></div>`; };
PARTS.page.note = (d, r) => {
  const blank = !String(r.md || '').trim(), cv = coverOf(r); return { bar: '', body: `<div class="nw1${S.peek ? ' pk1' : ''}"><article class="np" data-note="${h(r.name)}">${cv ? `<div class="cv1"><img src="${h(cv)}" alt=""><button class="bt soft" data-a="cover">${ic('image')}<span>${nokt('Changer', 'Change')}</span></button></div>` : ''}
  <div class="npi"><h2 class="ttl" contenteditable="plaintext-only" data-ttl spellcheck="false" data-ph="${UNT}" aria-label="${nokt('Titre', 'Title')}">${h(t0(r))}</h2>
  <div class="prs">${selP('kind', r, tk(r)[3])}${bookP(r)}${scopeP(r)}<label class="prp">${ic('calendar-days', 15)}<input type="date" data-np="day" value="${h(r.day)}" aria-label="${nokt('Jour', 'Day')}"></label>${tagsOf(r).map(t => `<span class="mng tgg"><button class="tg" data-a="tag:${h(t)}">${ic('hash', 12)}${h(t)}</button><button class="mnx" data-a="tagoff:${h(t)}" aria-label="${nokt('Retirer', 'Remove')} ${h(t)}">${ic('x', 12)}</button></span>`).join('')}<button class="tg ad" data-a="tagadd">${ic('plus', 12)}${nokt('Étiquette', 'Tag')}</button>${cv ? '' : `<button class="tg ad" data-a="cover">${ic('image', 13)}${nokt('Couverture', 'Cover')}</button>`}</div>
  ${onRow(r)}<div id="bks">${blksH(r)}</div>${blank ? `<div class="tpl"><p>${nokt('Commence à écrire, ou choisis un modèle.', 'Start writing, or choose a template.')}</p><div>${TYPES.slice(0, 5).map(t => `<button data-a="tpl:${t[0]}"><i class="ti" style="--c:${HUE[t[2]]}">${ic(t[3], 17)}</i>${t[1]}</button>`).join('')}</div></div>` : ''}<button class="nxt" data-a="bend" aria-label="${nokt('Écrire à la suite', 'Write below')}"></button></div></article><aside class="nl" id="nl">${linksH(r)}</aside></div>` };
};
/* the history is the journal of the app; a long text says only that it changed */
const histH = r => { const l = LOG[r.name], d = D(), K1 = { create: T('Record created'), delete: T('Record deleted'), restore: T('Record restored') }, skip = LAY[d.key].mute || []; if (!l) return nt(T('Reading the journal…')); return `<ul class="cml">${l.map(e => { const ch = (e.changes || []).filter(c => !skip.includes(c.field)).map(c => { const f = vf(d).find(x => x.k === c.field), t = f?.l || c.field; return e.aged || !f || ['Text', 'Files'].includes(f.t) ? nokt(`${t} : modifié`, `${t}: changed`) : `${t}${nokt(' : ', ': ')}${auV(f, c.from, e.names) || nokt('vide', 'empty')} → ${auV(f, c.to, e.names) || nokt('vide', 'empty')}`; }), w = auWho(e), t = K1[e.kind] || ch.join('. ') || nokt('Rattachement modifié', 'Attached records changed'); return `<li><i class="av${w === 'Kaby' ? ' kb' : ''}">${ic(w === 'Kaby' ? 'sparkles' : 'user', 13)}</i><div><b>${h(w)}</b> <small>${agoL(+new Date(e.at))}</small><p>${h(t)}</p></div></li>`; }).join('')}</ul>`; };
const comH = r => { const l = ofRow(r.name).flatMap(c => c.msgs).reverse(); return `<div class="cw"><input class="in" id="com" placeholder="${T('Type a comment')}" aria-label="${T('Type a comment')}"></div><ul class="cml">${l.map(m => `<li><i class="av">${m.by === 'Kaby' ? ic('kaby-comment', 13) : ic('user', 13)}</i><div><b>${h(m.by)}</b> <small>${agoL(m.at)}</small><p>${h(m.text)}</p></div></li>`).join('') || nt(nokt('Aucun commentaire.', 'No comment.'))}</ul>`; };
function linksH(r) {
  const id = 'note/' + r.name, l = nearOf(id), back = l.filter(x => ['note', 'board'].includes(x.o.k) && (x.b === id || x.o.k === 'board')), un = unlinked(r), com = ofRow(r.name).length;
  const T1 = (k, t, n) => `<button role="tab" aria-selected="${NTAB === k}" data-a="ntab:${k}">${t}${n ? ` <small>${n}</small>` : ''}</button>`;
  return `<div class="tabs" role="tablist">${T1('l', nokt('Liens', 'Links'), l.length)}${T1('c', nokt('Commentaires', 'Comments'), com)}${T1('h', nokt('Historique', 'History'))}</div>` + (NTAB === 'c' ? comH(r) : NTAB === 'h' ? histH(r)
    : `<section class="mg"><div class="mgv" data-mini="${h(id)}"></div>${l.length ? `<button class="ib mgp" data-a="follow:${h(id)}" aria-label="${nokt('Suivre cette idée en 3D', 'Follow this idea in 3D')}" title="${nokt('Suivre cette idée en 3D', 'Follow this idea in 3D')}">${ic('play', 15)}</button>` : ''}<button class="ib" data-a="graphOf:${h(id)}" aria-label="${nokt('Agrandir le graphe', 'Open the graph')}" title="${nokt('Agrandir le graphe', 'Open the graph')}">${ic('maximize-2', 15)}</button></section>
  ${un.length ? `<section><h4>${nokt('Noms reconnus, pas encore reliés', 'Names found, not linked yet')}</h4>${un.map(u => `<div class="sgg">${thumb(u.o, 30)}<span><b>${h(u.o.t)}</b><small>${h(quoted(cut(plain(lineOf(r.md, u.i)), 70)))}</small></span><button class="bt soft" data-a="rel:${h(u.o.id)}">${nokt('Relier', 'Link')}</button><button class="ib" data-a="relno:${h(u.o.id)}" aria-label="${nokt('Ignorer', 'Ignore')}">${ic('x', 14)}</button></div>`).join('')}</section>` : ''}
  <section><h4>${nokt('Cité dans', 'Mentioned in')}${back.length ? ` <small>${back.length}</small>` : ''}</h4>${back.map(x => `<button class="bkl" data-a="see:${h(x.o.id)}"><b>${ic(icoK(x.o), 14)}${h(x.o.t)}</b><span>${h(x.o.k === 'board' ? x.why : cut(x.why2 || x.why, 110))}</span></button>`).join('') || nt(nokt('Aucune autre note ne parle encore de celle-ci. Écris @ dans une note pour la citer.', 'No other note mentions this one yet. Type @ in a note to mention it.'))}</section>`);
}
const drawL = () => { const r = S.name && S.page === 'doc' && D().key === 'note' && live(), e = $('#nl'); if (!r || !e || document.activeElement?.id === 'com' && NTAB === 'c' && $('#com').value) return; const f = document.activeElement?.id === 'com'; e.innerHTML = linksH(r); minis(); if (f) $('#com')?.focus(); };
const putNote = (r, md) => { r.md = md; touchN(r); };
Object.assign(A, {
  ntab: k => { NTAB = k; drawL(); if (k === 'h') aboutRow().then(drawL); }, tag: t => { V.Note = { ...vst('Note'), say: '', flt: [['tags', 'like', t]] }; go({ dt: 'Note', view: 'gallery' }); },
  tagadd: (_, el) => pop(el, `<input class="in" id="tgi" placeholder="${nokt('Nouvelle étiquette', 'New tag')}" aria-label="${nokt('Nouvelle étiquette', 'New tag')}">${[...new Set(K('note').rows.flatMap(tagsOf))].filter(t => !tagsOf(live()).includes(t)).slice(0, 7).map(t => mi('hash', t, 'tagset:' + t)).join('')}`, { w: 230 }),
  tagset: t => { const r = live(); r.tags = [...new Set([...tagsOf(r), t.replace(/,/g, ' ').trim()])].join(', '); touchN(r); closePop(); draw(); }, tagoff: t => { const r = live(); r.tags = tagsOf(r).filter(x => x !== t).join(', '); touchN(r); draw(); },
  bookp: (_, el) => pop(el, `<input class="in" id="bki" placeholder="${nokt('Nouveau carnet', 'New notebook')}" aria-label="${nokt('Nouveau carnet', 'New notebook')}">${books().map(b => mi(BOOKI[b] || 'folder', b, 'bookset:' + b, { on: live().book === b })).join('')}${live().book ? '<hr>' + mi('x', nokt('Sans carnet', 'No notebook'), 'bookset:') : ''}`, { w: 230 }), bookset: b => { const r = live(); r.book = b; touchN(r); closePop(); draw(); },
  tpl: k => { const r = live(), t = TYPES.find(x => x[0] === k); r.kind = opt('note', 'kind', k); putNote(r, t[4]); draw(); setTimeout(() => (t0(r) ? $('.bx') : $('[data-ttl]'))?.focus(), 30); },
  cover: (_, el) => { const r = live(), set = () => pickImg(f => { const x = live(); x.cover = [f]; touchN(x); draw(); }); if (!coverOf(r)) return set(); A.coverpick = set; pop(el, mi('image', nokt('Choisir une autre photo', 'Choose another picture'), 'coverpick') + mi('x', nokt('Retirer la couverture', 'Remove the cover'), 'coveroff'), { w: 230 }); }, coveroff: () => { const r = live(); r.cover = []; touchN(r); closePop(); draw(); },
  off: id => { const r = live(), t = obj(id).t; offOn(r, id); touchN(r); draw(); toast(nokt('Détachée de ', 'Detached from ') + t, () => { const x = rec('note', r.name); addOn(x, id); touchN(x); }); },
  attachO: (_, el) => pickRec(el, id => { const r = live(); addOn(r, id); touchN(r); draw(); toast(nokt('Rattachée à ', 'Attached to ') + obj(id).t); }, o => o.k !== 'note' && o.k !== 'board'),
  rel: id => { const r = live(), u = unlinked(r).find(x => x.o.id === id); if (!u) return; putNote(r, r.md.slice(0, u.i) + `[[${id}]]` + r.md.slice(u.i + u.n)); draw(); toast(nokt('Relié à ', 'Linked to ') + u.o.t, () => { const x = rec('note', r.name); putNote(x, x.md.replace(`[[${id}]]`, u.w)); }); },
  relno: id => { const k = S.name + ' ' + id; noAsk(k); drawL(); toast(nokt('Ce nom ne sera plus proposé ici', 'This name will not come up here again'), () => noAsk(k, false)); },
  see: id => { const o = obj(id); if (!o) return toast(nokt('Cette fiche n’est pas disponible', 'This record is not available')); if (o.r) return go(o.k === 'note' ? { dt: 'Note', name: o.r.name, ...(S.peek ? {} : { full: 1 }) } : { dt: K(NB).name, name: o.r.name }); recD(o.id); },
  graphOf: id => { A.close(); G.c = id; G.d = id.startsWith('note') ? 1 : 2; G.sel = id; go({ dt: 'Note', view: 'graph' }); },
  /* the record in the app it comes from */
  openIn: id => { const i = id.indexOf('/'), object = id.slice(0, i); let ok = false; try { const t = parent !== window && parent.__KB_TABLES__; if (typeof t?.openRow === 'function') { t.openRow({ db: DB, object, id: id.slice(i + 1) }); ok = true; } } catch { /* the page around cannot be reached */ } if (!ok) toast(nokt('Cette fiche s’ouvre depuis Kybernos', 'This record opens from Kybernos')); },
});
{ const open0 = A.openRec; A.openRec = a => { const i = a.indexOf('/'); open0(a.slice(0, i + 1) + real(a.slice(i + 1))); }; }
/* a record of another module, seen from Notes: what it is, its notes, what else it is linked to */
const inApp = o => b1('openIn:' + o.id, nokt('Ouvrir dans ', 'Open in ') + KINDS[o.k][4], 'dark');
const recH = id => { const o = obj(id), l = nearOf(id), ns = l.filter(x => x.o.k === 'note'), ot = l.filter(x => x.o.k !== 'note' && !x.o.old), old = OLDN.get(id) || 0; return `<div class="rch">${thumb(o, 58)}<div><b>${h(o.t)}</b><small>${h(o.sub)}</small></div></div>
  <h4>${nokt('Ses notes', 'Its notes')} <small>${ns.length}</small></h4>${ns.map(x => `<button class="bkl" data-a="see:${h(x.o.id)}"><b>${ic(icoK(x.o), 14)}${h(x.o.t)}</b><span>${h(x.k === 'on' ? cut(x.why2 || excerpt(x.o.r, 90), 100) : cut(x.why, 100))}</span></button>`).join('') || nt(nokt('Aucune note pour l’instant.', 'No note yet.'))}${b1('noteFor:' + id, nokt('Nouvelle note', 'New note'), 'soft', 'plus')}
  ${ot.length || old ? `<h4>${nokt('Aussi relié à', 'Also linked to')}</h4><div class="chl">${ot.slice(0, 14).map(x => chipO(x.o.id)).join('')}${old || ot.length > 14 ? `<span class="mu0">${nokt('et', 'and')} ${plu(old + Math.max(0, ot.length - 14), nokt('autre fiche', 'other record'), nokt('autres fiches', 'other records'))}</span>` : ''}</div>` : ''}`; };
function recD(id) { const o = obj(id); dlg(h(KINDS[o.k][0]), `<div class="rcd">${recH(id)}</div>`, `${b1('graphOf:' + id, nokt('Voir le graphe', 'See the graph'), 'soft', 'network')}${inApp(o)}`, 'sm'); }
document.addEventListener('click', e => { if ($('#dlg').open && e.target.closest('#dlg [data-a^="see:note"],#dlg [data-a^="noteFor"],#dlg [data-a^="openIn"]')) A.close(); }, true);

/* choose a record or a note, by its name */
let PKF = null, PKW = null;
const pkL = q => {
  const v = nrm(q).trim(), me = S.page === 'doc' && S.name ? D().key + '/' + S.name : '', ok = o => (!PKW || PKW(o)) && o.id !== me && (!v || nrm([o.t, o.sub, KINDS[o.k][0]].join(' ')).includes(v)), by = new Map();
  const at = o => { const t = nrm(o.t); return t.startsWith(v) ? 0 : t.includes(' ' + v) ? 1 : 2; }, put = o => { if (ok(o)) { if (!by.has(o.k)) by.set(o.k, []); by.get(o.k).push(o); } };
  Object.values(REC).forEach(o => put(o)); [...K('note').rows].sort((a, b) => b._m - a._m).forEach(r => put(obj('note/' + r.name))); K(NB).rows.forEach(r => put(obj(NB + '/' + r.name)));
  if (v) by.forEach(l => l.sort((a, b) => at(a) - at(b))); const best = k => at(by.get(k)[0]) + (k === 'note' || k === 'board' ? 1 : 0); let last = '';
  return Object.keys(KINDS).filter(k => by.has(k)).sort((a, b) => v ? best(a) - best(b) : 0).flatMap(k => by.get(k).slice(0, v ? 5 : k === 'note' ? 4 : 3)).slice(0, 14).map(o => { const head = last === o.k ? '' : `<h6>${KINDS[o.k][1]}</h6>`; last = o.k; return `${head}<button class="mi two" data-a="pkd:${h(o.id)}">${thumb(o, 28)}<span>${h(o.t)}<small>${h(o.sub)}</small></span></button>`; }).join('');
};
function pickRec(el, fn, want) { PKF = fn; PKW = want; pop(el, `<input class="in" id="pkq" placeholder="${nokt('Chercher un nom', 'Find a name')}" aria-label="${nokt('Chercher un nom', 'Find a name')}" autocomplete="off"><div id="pkl">${pkL('')}</div>`, { w: 320, cls: 'scroll' }); }
A.pkd = id => { closePop(); PKF?.(id); };

/* ---------- new ones: seen by their author only, until the author says otherwise ---------- */
const madeN = (d, v) => { const at = Date.now(), r = { name: nextName(), _c: at, _m: at, _by: who('person'), _mby: who('person'), _like: 0 }; held(d).forEach(f => { r[f.n] = inOf(f, undefined); }); Object.assign(r, { scope: opt(d.key, 'scope', 'me') }, v); d.rows.push(r); return r; };
function newNote(v = {}, o = {}) { const r = madeN(K('note'), { title: v.title || UNT, kind: opt('note', 'kind', v.k || 'page'), book: v.book || '', day: day(0), md: v.md || '' }); setOn(r, v.on || []); touchN(r); if (!o.stay) { go({ dt: 'Note', name: r.name, full: 1 }); setTimeout(() => (t0(r) ? $('.bx') : $('[data-ttl]'))?.focus(), 40); } return r; }
const newBoard = v => { const r = madeN(K(NB), { items: [], edges: [], ...v }); packB(r); touchN(r); return r; };
A.noteFor = id => newNote({ on: [id] });
A.today = () => { const t = new Date().toLocaleDateString(LANG === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase()), r = K('note').rows.find(x => x.title === t); r ? go({ dt: 'Note', name: r.name, full: 1 }) : newNote({ title: t, k: 'day', book: 'Journal', md: TYPES[6][4] }); };
A.newB = () => { const r = newBoard({ title: nokt('Nouveau tableau', 'New board') }); go({ dt: K(NB).name, name: r.name }); };
A.add = () => S.page === 'doc' && D().key === NB ? A.newB() : newNote({ book: vst('Note').flt.find(f => f[0] === 'book' && f[1] === '=')?.[2] });
A.kadd = a => { const [n, v] = a.split('|'); newNote(n === 'kind' ? { k: keyOfF('note', 'kind', v) } : {}); };
A.addmore = (_, el) => pop(el, [...TYPES.slice(0, 5).map(t => [t[3], t[1], '', 'newk:' + t[0]]), ['calendar-days', nokt('Note du jour', 'Note of the day'), '', 'today'], ['swatch-book', KINDS.board[0], '', 'newB'], 0, ['import', nokt('Importer', 'Import'), nokt('Obsidian, Notion, fichiers Markdown', 'Obsidian, Notion, Markdown files'), 'impN']].map(x => x ? `<button class="mi${x[2] ? ' two' : ''}" data-a="${x[3]}">${ic(x[0])}<span>${x[1]}${x[2] ? `<small>${x[2]}</small>` : ''}</span></button>` : '<hr>').join(''), { right: 1, w: 262 });
A.newk = k => newNote({ k, md: TYPES.find(t => t[0] === k)[4] });

/* ---------- in and out: plain Markdown. A [[name]] known here becomes a real link, an unknown one stays a word ---------- */
let IMP = null;
const cancelB = () => `<button class="bt soft" data-a="close">${T('Cancel')}</button>`;
A.impN = () => { IMP = null; dlg(nokt('Importer des notes', 'Import notes'), `<div class="dg" id="impb"><p>${nokt('Choisis des fichiers Markdown : un coffre Obsidian ou un export Notion. Les liens <code>[[nom]]</code> sont gardés, et un nom déjà connu dans Kybernos devient un vrai lien.', 'Choose Markdown files: an Obsidian vault or a Notion export. Links like <code>[[name]]</code> are kept, and a name Kybernos already knows becomes a real link.')}</p><label class="drop">${ic('upload', 22)}<b>${nokt('Choisir des fichiers .md', 'Choose .md files')}</b><input type="file" id="mdf" accept=".md,text/markdown,text/plain" multiple></label>${nt(nokt('Tu vois un aperçu avant que quoi que ce soit soit créé.', 'You see a preview before anything is created.'))}</div>`, `${cancelB()}<button class="bt dark" data-a="impgo" id="impg" disabled>${nokt('Importer', 'Import')}</button>`, 'sm'); };
const mdName = (more = []) => { const m = new Map(); NAMES.forEach(([o, w]) => m.has(w) || m.set(w, o.id)); K('note').rows.forEach(r => m.set(nrm(t0(r)), 'note/' + r.name)); more.forEach(r => m.set(nrm(r.title), 'note/' + r.name)); m.delete(''); return m; };
const mdIn = (t, known = mdName()) => t.replace(/\r/g, '').replace(/^---\n[\s\S]*?\n---\n/, '').replace(/(!?)\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g, (m, pic, n) => { if (obj(n)) return m; const id = !pic && known.get(nrm(n.trim())); return id ? `[[${id}]]` : n; }).replace(/^###+ /gm, '## ');
A.impgo = () => { const l = IMP.map(([n]) => newNote({ title: n }, { stay: 1 })), known = mdName(l); l.forEach((r, i) => { r.md = mdIn(IMP[i][1], known).slice(0, MDMAX); r.title = r.title.slice(0, 900); }); reind(); A.close(); go({ dt: 'Note', view: 'gallery' }); toast(plu(l.length, nokt('note importée', 'note imported'), nokt('notes importées', 'notes imported')), () => { const ids = new Set(l.map(r => real(r.name))); K('note').rows = K('note').rows.filter(r => !ids.has(r.name) && !l.includes(r)); reind(); }); };
/* the host keeps 100 000 characters of text in a field */
const MDMAX = 100000;
document.addEventListener('change', async e => { const t = e.target;
  if (t.id === 'nfile') { const f = t.files[0]; t.value = ''; return takeImg(f); }
  if (t.id === 'mdf') { IMP = await Promise.all([...t.files].slice(0, 200).map(async f => [f.name.replace(/\.[^.]+$/, '').replace(/ [0-9a-f]{32}$/, ''), await f.text()])); const known = mdName(IMP.map(([title], i) => ({ title, name: 'i' + i }))), lk = IMP.reduce((s, x) => s + (x[1].match(/\[\[[^\]]+\]\]/g) || []).length, 0), kn = IMP.reduce((s, x) => s + (mdIn(x[1], known).match(LNK) || []).length, 0); if (!$('#impb')) return; $('#impb').innerHTML = `<p>${plu(IMP.length, 'note')}, ${plu(lk, nokt('lien', 'link'))}${nokt(', dont ', ', ')}${nokt(plu(kn, nokt('relié', 'linked'), nokt('reliés', 'linked')) + ' à une fiche ou une note.', kn + ' of them to a known record or note.')}</p><ul class="imp1">${IMP.slice(0, 12).map(x => `<li>${ic('notepad-text', 15)}<span>${h(x[0])}</span></li>`).join('')}</ul>${IMP.length > 12 ? nt(nokt(`et ${IMP.length - 12} de plus`, `and ${IMP.length - 12} more`)) : ''}`; $('#impg').disabled = !IMP.length; }
  else if (t.dataset.np) { const r = live(), n = t.dataset.np, d = D(); r[n] = t.value; touchN(r); draw(); if (n === 'scope') toast(mineOnly(d.key, r) ? nokt('Toi seul vois cette page', 'Only you see this page') : nokt('Ton équipe voit cette page', 'Your team sees this page')); } });
/* the way out, with names instead of ids */
const mdText = r => (r.md || '').replace(LNK, (_, id) => obj(id)?.t || '').replace(/\{\{[^}]+\}\}\n?/g, '').replace(new RegExp(PHO + ' ?', 'g'), ''), mdOut = r => `---\n${nokt('titre', 'title')}: ${tN(r)}\n${nokt('genre', 'kind')}: ${tk(r)[1]}\n${nokt('carnet', 'notebook')}: ${r.book}\n${nokt('concerne', 'about')}: ${onOf(r).map(obj).filter(Boolean).map(o => `"[[${o.t}]]"`).join(', ')}\n---\n\n` + (r.md || '').replace(new RegExp(PHO, 'g'), (_, x) => `![[${(r.files || []).find(f => f.hash === x)?.name || 'photo'}]]`).replace(LNK, (m, id) => obj(id) ? `[[${obj(id).t}]]` : m);
A.expN = () => dlg(nokt('Exporter en Markdown', 'Export as Markdown'), `<textarea class="in code" readonly id="expt">${h(mdOut(live()))}</textarea>${nt(nokt('Le même texte s’ouvre dans Obsidian. Les liens gardent le nom des fiches ; les photos ne partent pas avec le texte.', 'The same text opens in Obsidian. Links keep the names of the records; pictures do not come with the text.'))}`, `<button class="bt dark" data-a="copyexp">${T('Copy')}</button>`);
/* a note is work under way; an article is reviewed, and Kaby answers with it */
A.pubN = () => { const r = live(); if (!t0(r)) return toast(nokt('Donne d’abord un titre à la note', 'Give the note a title first')); dlg(nokt('Publier dans Connaissances', 'Publish to Knowledge'), `<div class="dg"><p>${nokt('Une note est un travail en cours. Un article est relu, puis Kaby s’en sert pour répondre.', 'A note is work under way. An article is reviewed, then Kaby answers with it.')}</p><div class="fl2">${kindT(r)}<span><b>${h(tN(r))}</b><small>Note, ${h(scopeW('note', r))}</small></span>${ic('chevron-right')}<i class="ti" style="--c:#0b7285">${ic('book-open', 17)}</i><span><b>${nokt('Brouillon d’article', 'Draft article')}</b><small>${nokt('Connaissances, à relire', 'Knowledge, to review')}</small></span></div>${nt(nokt('Le texte est copié : la note ne change pas. Les fiches rattachées et les photos ne partent pas, mais un nom écrit dans le texte y reste. Relis-le avant de publier.', 'The text is copied: the note does not change. Attached records and pictures stay here, but a name written in the text goes with it. Read it before you publish.'))}</div>`, `${cancelB()}<button class="bt dark" data-a="pub2">${nokt('Créer le brouillon', 'Create the draft')}</button>`, 'sm'); };
A.pub2 = () => { const r = live(), d = K('knowledge_article'), at = Date.now(), x = { name: nextName(), _c: at, _m: at, _by: who('person'), _mby: who('person'), _like: 0 }; held(d).forEach(f => { x[f.n] = inOf(f, undefined); }); Object.assign(x, { title: tN(r), status: opt('knowledge_article', 'status', 'draft'), body: mdText(r) }); d.rows.push(x); A.close(); draw(); toast(nokt('Brouillon créé dans Connaissances', 'Draft created in Knowledge')); };
A.moreF = (_, el) => { const r = live(), note = D().key === 'note'; pop(el, (note ? mi('pin', r._like ? nokt('Ne plus épingler', 'Unpin') : nokt('Épingler dans le menu', 'Pin to the menu'), 'pinN') : mi('pencil', T('Rename'), 'renB')) + mi('files', T('Duplicate'), 'dupN') + '<hr>' + (note ? (K('knowledge_article') ? mi('book-open', nokt('Publier dans Connaissances', 'Publish to Knowledge'), 'pubN') : '') + mi('download', nokt('Exporter en Markdown', 'Export as Markdown'), 'expN') + '<hr>' : '') + mi('trash-2', T('Delete'), 'delN'), { w: note ? 258 : 210, right: 1, cls: 'more' }); };
A.pinN = () => { const r = live(); r._like ^= 1; draw(); toast(r._like ? nokt('Épinglée dans le menu', 'Pinned to the menu') : nokt('Retirée du menu', 'Taken off the menu')); };
A.dupN = () => { const d = D(), { name, _c, _m, _by, _mby, _like, ...o } = structuredClone(live()), was = live(), r = madeN(d, { ...o, scope: opt(d.key, 'scope', 'me'), title: cut(tN(o), 80) + nokt(' (copie)', ' (copy)') }); ['cover', 'files'].forEach(f => [].concat(r[f] || []).forEach(x => { if (!FRESH.has(x.hash)) FRESH.set(x.hash, urlOf(d, was, f, x)); })); touchN(r); go({ dt: S.dt, name: r.name, full: 1 }); };
A.delN = () => { const d = D(), r = live(), n = nearOf(d.key + '/' + r.name).filter(x => ['note', 'board'].includes(x.o.k) && x.k === 'cite').length; flush(); d.rows = d.rows.filter(x => x !== r); reind(); go({ dt: S.dt, keep: 1 }); toast(nokt(`${quoted(tN(r))} : supprimé`, `${quoted(tN(r))} deleted`) + (n ? nokt(`, cité dans ${plu(n, 'autre page', 'autres pages')}`, `, mentioned in ${plu(n, 'other page')}`) : ''), () => { d.rows.push({ ...r, name: real(r.name) }); reind(); }); };

/* ---------- home ---------- */
const byNew = l => [...l].sort((a, b) => b._m - a._m), allB = to => `<button class="lk" data-a="nav:${h(to)}">${nokt('Tout voir', 'See all')}</button>`;
const HOMEB = {
  quick: () => `<section class="card qk"><textarea id="qk" data-k="qk" rows="2" placeholder="${nokt('Une idée, un appel, une chose à ne pas oublier…', 'An idea, a call, something not to forget…')}" aria-label="${nokt('Note rapide', 'Quick note')}"></textarea><div class="mm"><small>${nokt('Un nom de client ou de produit est reconnu tout seul.', 'The name of a customer or a product is recognised by itself.')}</small><span class="sp"></span>${b1('today', nokt('Note du jour', 'Note of the day'), 'soft', 'calendar-days')}${b1('qkgo', nokt('Garder', 'Keep'), 'dark')}</div></section>`,
  recent: () => `<section class="card"><h3>${nokt('Dernières notes', 'Latest Notes')} ${allB('Note')}</h3>${K('note').rows.length ? `<div class="rcn">${byNew(K('note').rows).slice(0, 4).map(SMART.note.tile).join('')}</div>` : nt(nokt('Aucune note pour l’instant. Écris la première juste au-dessus.', 'No note yet. Write the first one just above.'))}</section>`,
  graph: () => `<section class="card gh1"><h3>${nokt('Ce qui relie tout', 'What Links Everything')} <button class="lk" data-a="nav:graph">${nokt('Ouvrir le graphe', 'Open the graph')}</button></h3><div class="mgv big" data-mini="*"></div></section>`,
  sort: () => { const l = byNew(K('note').rows).slice(0, 60).flatMap(r => unlinked(r).map(u => ({ r, u }))).slice(0, 5); return `<section class="card"><h3>${nokt('À relier', 'To Link')}</h3>${l.map(({ r, u }) => `<div class="sgg">${thumb(u.o, 30)}<span><b>${h(tN(r))}</b><small>${nokt('nomme', 'names')} ${h(u.o.t)}</small></span><button class="bt soft" data-a="openRec:Note/${h(r.name)}">${nokt('Voir', 'See')}</button></div>`).join('') || nt(nokt('Aucun nom à relier dans tes notes.', 'No name to link in your notes.'))}</section>`; },
  todo: () => { const l = byNew(K('note').rows).flatMap(r => toB(r.md).map((b, i) => ({ r, b, i })).filter(x => x.b[0] === 'todo' && !x.b[2] && x.b[1].trim())); return `<section class="card"><h3>${nokt('À faire dans tes notes', 'To Do in Your Notes')} <small>${l.length}</small></h3>${l.slice(0, 7).map(x => `<div class="td1"><button class="cbx" role="checkbox" aria-checked="false" data-a="tick:${h(x.r.name)}|${x.i}" aria-label="${nokt('Fait', 'Done')}"></button><button data-a="openRec:Note/${h(x.r.name)}"><span>${h(plain(x.b[1]))}</span><small>${h(tN(x.r))}</small></button></div>`).join('') || nt(nokt('Rien à faire.', 'Nothing to do.'))}</section>`; },
  boards: () => `<section class="card"><h3>${KINDS.board[1]} ${K(NB).rows.length ? allB(K(NB).name) : ''}</h3>${K(NB).rows.length ? `<div class="rcn b3">${byNew(K(NB).rows).slice(0, 3).map(SMART[NB].tile).join('')}</div>` : `<div class="mm">${nt(nokt('Pose des notes et des fiches sur un tableau, puis relie-les.', 'Place notes and records on a board, then link them.'))}<span class="sp"></span>${b1('newB', nokt('Nouveau tableau', 'New board'), 'soft', 'plus')}</div>`}</section>`,
};
A.tick = a => { const [n, i] = a.split('|'), set = v => { const r = rec('note', n), l = toB(r.md); if (l[+i]?.[0] !== 'todo') return; l[+i][2] = v; putNote(r, l.map(ofB).join('\n')); }; set(true); draw(); toast(nokt('Fait', 'Done'), () => set(false)); };
A.qkgo = () => { const e = $('#qk'), v = e.value.trim(); if (!v) return e.focus(); const [a, ...b] = v.split('\n'), short = a.length <= 60, r = newNote({ title: short ? a : cut(a, 52), md: b.length || !short ? (short ? b.join('\n') : v) : a, k: 'idea', book: 'Journal' }, { stay: 1 }), u = unlinked(r); if (u.length) { setOn(r, u.map(x => x.o.id).filter(x => !x.startsWith('note/'))); touchN(r); } e.value = ''; draw(); $('#qk').value = ''; toast(u.length ? nokt(`Gardée. ${plu(u.length, 'nom reconnu', 'noms reconnus')} : `, `Kept. ${plu(u.length, 'name')} recognised: `) + u.map(x => x.o.t).join(', ') : nokt('Gardée dans ton journal', 'Kept in your journal')); };

/* ---------- the menu ---------- */
const nav0 = A.nav;
A.nav = t => { const D0 = v => { V.Note = { flt: v, sort: 'modified', dir: -1 }; }; if (t === 'graph') { G.c = G.path = null; G.sel = null; D0([]); return go({ dt: 'Note', view: 'graph' }); } if (t.startsWith('pin:')) return go({ dt: 'Note', name: t.slice(4), full: 1 }); if (t.startsWith('book:')) { D0([['book', '=', t.slice(5)]]); return go({ dt: 'Note', view: S.dt === 'Note' && S.view !== 'graph' ? S.view : 'gallery' }); } if (t === 'Note') { D0([]); if (S.view === 'graph') return go({ dt: 'Note', view: 'gallery' }); } nav0(t); };
function sidesN() { const pins = K('note').rows.filter(r => r._like), l = [[nokt('Accueil', 'Home'), 'house', 'home'], ['Notes', 'notepad-text', 'Note'], [nokt('Graphe', 'Graph'), 'network', 'graph'], [KINDS.board[1], 'swatch-book', K(NB).name], ...(pins.length ? [[nokt('Épinglées', 'Pinned'), 'pin', 'section'], ...pins.map(r => [cut(tN(r), 40), tk(r)[3], 'pin:' + r.name, 1])] : []), [nokt('Carnets', 'Notebooks'), 'folder', 'section'], ...books().map(b => [b, BOOKI[b] || 'folder', 'book:' + b, 1])]; return side(l).map((e, i) => { e.id = e.to === 'section' ? e.i : 'e' + i; return e; }); }
function tidyN() {
  const m = $('#main'), k = S.page === 'doc' ? D().key : S.page, note = k === 'note' && S.name, bd = k === NB; document.body.dataset.t = bd ? 'board' : k; document.body.dataset.v = S.page === 'doc' && !(S.name && !S.peek) ? S.view : ''; if (S.page !== 'doc') return;
  const ad = $('.hd:not(.fm) [data-a=add] span', m); if (ad) ad.textContent = bd ? nokt('Nouveau tableau', 'New board') : nokt('Nouvelle note', 'New note'); $$('.em [data-a=add]', m).forEach(x => { x.textContent = bd ? nokt('Nouveau tableau', 'New board') : nokt('Nouvelle note', 'New note'); }); if (bd) $$('.split [data-a=addmore]', m).forEach(x => x.remove());
  if (S.view === 'graph') $$('.hd:not(.fm) :is([data-a=refresh],[data-a=more])', m).forEach(x => x.remove());
  if (!S.name) return; const f = $('.hd.fm', m), r = live(), more = $('[data-a=moreF]', f), h1 = $('h1>span:last-child', f); if (h1) h1.textContent = tN(r); $$('[data-a=save],[data-a=create],.st0,.sm', f).forEach(x => x.remove()); $('#hst').innerHTML = '<span class="svd" id="svd"></span>'; saysave();
  more?.insertAdjacentHTML('beforebegin', note ? `<button class="ib soft${r._like ? ' on2' : ''}" data-a="pinN" aria-label="${T('Pin')}" title="${T('Pin')}">${ic('pin')}</button>` : `<span class="prs bdp">${scopeP(r)}</span>`);
}
/* a drawing asked for by the host's answer must not take the page away from somebody who is typing in it */
let QUIET = false, HEARD = false;
const writing = () => { const a = document.activeElement; return !!a?.closest?.('.np,#bv,.qk') && (a.isContentEditable || a.matches('input,textarea')); };
const mountN = () => { minis(); if ($('#gv')) graphOn(); if ($('#bv')) boardOn(); };

/* the views a page of text has no use for */
const noView = k => ['dashboard', 'report', ...(k === NB ? ['kanban', 'calendar'] : [])];
window.KB_START = async () => {
  document.body.insertAdjacentHTML('beforeend', '<input type="file" id="nfile" accept="image/png,image/jpeg,image/webp,image/gif" hidden>');
  /* what the fields of the base are called here; `held` keeps their own keys to write them */
  const AS = { note: { body: 'title', text: 'md' }, [NB]: { items: 'data' } }, table0 = tableOf;
  tableOf = o => { const d = table0(o), as = AS[o.key]; if (!as) return d; vf(d).forEach(f => { if (as[f.n]) f.n = as[f.n]; }); d.title = 'title'; d.sort0 = 'modified'; d.dview = 'gallery'; d.off = noView(o.key); vf(d).forEach(f => { if (['about', 'data'].includes(f.n)) f.lock = true; }); return d; };
  const layouts0 = takeLayouts; takeLayouts = all => { layouts0(all); ['note', NB].forEach(k => { const d = K(k); if (d) d.off = [...new Set([...d.off, ...noView(k)])]; }); };
  sideOf = () => sidesN(); band = () => ''; PARTS.band = null; KEPT.pins = { note: ['kind', 'scope', '#look', '#sort'], [NB]: ['#sort'], ...KEPT.pins };
  VIEWS.gallery = [nokt('Cartes', 'Cards'), 'layout-grid']; VIEWS.kanban = [nokt('Colonnes', 'Columns'), 'square-kanban']; VIEWS.graph = [nokt('Graphe', 'Graph'), 'network']; MORE_VIEWS.graph = { fits: d => d.key === 'note', body: graphH }; MORE_VIEWS.gallery = { fits: d => ['note', NB].includes(d.key), body: () => { const l = rows(), n = S.gn || 60; return `<div class="lw">${l.length ? `<div class="gl">${l.slice(0, n).map(SMART[D().key].tile).join('')}</div>${l.length > n ? `<p class="nt">${b1('gmore', nokt(`Montrer plus (${numF(l.length - n)})`, `Show more (${numF(l.length - n)})`))}</p>` : ''}` : empty()}</div>`; } };
  Object.entries(HOMEB).forEach(([k, f]) => { BLOCK_BODY[k] = f; BT[k] = [k, 'layout-grid', ['recent', 'boards', 'quick'].includes(k) ? 4 : 2]; });
  PARTS.calc.push(() => { if (!K('note') || !K(NB)) return; records(); reind(); }); PARTS.refs = refsIn;
  const need = tables => tables.every(k => K(k));
  /* a new record gets its id: the texts, the boards and the open editor that named it follow */
  const renamed0 = renamed; renamed = (d, a, b) => { renamed0(d, a, b); QUIET = true; K('note').rows.forEach(r => { r.md = refsIn(r.md || ''); r.about = refsIn(r.about || ''); }); K(NB).rows.forEach(r => { r.about = refsIn(r.about || ''); if (r.items) { r.items = real(r.items); if ((r.data || '').includes('/new-')) packB(r); } }); EB.forEach(x => { x[1] = refsIn(x[1]); }); if (EBN === a) EBN = b; if (BD.of === a) BD.of = b; [G, PL].forEach(o => ['c', 'sel', 'from'].forEach(k => { if (o[k]) o[k] = refsIn(o[k]); })); DUE = true; };
  /* a table read again never goes over what is typed here and not written yet, nor over a card somebody is moving. One reading at a time: the end of a first one would let the next take the page away from whoever is typing */
  const watch0 = watch; let again = false; watch = async () => { if (PB.size || PT.size || PL.on) return; if (DUE) return flush(); if (HEARD) { again = true; return; } HEARD = true; try { await watch0(); } finally { HEARD = false; if (again) { again = false; setTimeout(watch, 40); } } };
  PARTS.unsaved = unsavedN; PARTS.unsent = unsentN;
  const drawSide0 = drawSide; drawSide = () => { if (!need(['note', NB])) return; APPS[S.app].side = sidesN(); ['folder', 'pin'].forEach(i => { S.open[S.app + i] ??= true; }); drawSide0(); const b = S.dt === 'Note' && vst('Note').flt.find(f => f[0] === 'book' && f[1] === '=')?.[2], cur = S.page !== 'doc' ? S.page : S.name && !S.peek && S.dt === 'Note' && live()?._like ? 'pin:' + S.name : S.dt === 'Note' ? (S.view === 'graph' && !S.name ? 'graph' : b && !S.name ? 'book:' + b : 'Note') : S.dt; $$('#side .si').forEach(x => { const on = x.dataset.a === 'nav:' + cur; x.classList.toggle('on', on); on ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'); }); };
  const draw0 = draw; draw = () => { if (QUIET || HEARD) {
    const made = QUIET; QUIET = false;
    if (writing()) { /* when somebody else changed the text under the caret, it is shown and the caret stays in its block */
      const r = live(), at = !made && r && EBN === S.name && $('#bks') && r.md !== mdNow() ? Math.max(0, $$('#bks>.bk').findIndex(x => x.contains(document.activeElement))) : -1;
      if (at < 0) { drawSide(); if (made) flush(); saysave(); return; }
      DUE = false; draw0(); tidyN(); mountN(); const e = $$('#bks>.bk')[at]?.querySelector('.bx'); if (e) { e.focus(); getSelection().selectAllChildren(e); getSelection().collapseToEnd(); } return;
    }
  } DUE = OFF = false; clearTimeout(LATER); if (S.name && S.name !== '*' && !live()) S.name = null; draw0(); LINE.then(() => setTimeout(saysave, 60)); if (!need(['note', NB])) return; tidyN(); mountN(); };
  PARTS.heard = drawL; A.refresh = async () => { flush(); await LINE; await Promise.all(Object.values(DT).map(loadTable)); calc(); draw(); toast(nokt('À jour', 'Up to date')); };
  A.appmenu = (_, el) => { el.classList.add('up'); pop(el, mi('grid-2x2', T('All apps'), 'apps'), { w: 200 }); };
  addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  await start(); if (!need(['note', NB])) return $('#main').querySelector('.em') || sorry(T('There is no table for this app here yet.')); if (!['note', NB].includes(D()?.key)) { S.dt = 'Note'; if (S.page === 'doc') go({ page: 'home' }); }
};
/* a text that names a record by its first name (new-3) names it by its id as soon as there is one */
const refsIn = s => s.includes('/new-') ? s.replace(/\b(note|note_board)\/(new-\d+)\b/g, (m, t, i) => IDS.has(i) ? t + '/' + IDS.get(i) : m) : s;
