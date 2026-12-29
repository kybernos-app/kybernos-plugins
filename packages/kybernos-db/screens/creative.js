/* kybernos-db screens: Creative Studio (modules/creative.json). Its tables, a gallery, a project with its creations and its assets, and what a creation or an asset shows at the top of its
   record. It adds to the shared screens through PARTS (model.js), MORE_VIEWS and KEEP (app.js) and changes nothing of the other apps. Its words are written in both languages with kt(). */
const crt = (fr, en) => kt(fr, en);
const CREATIVE = APP.id === 'creative';
Object.assign(FR, { Brief: 'Brief', 'Assets used': crt('Assets utilisés', 'Assets used'), Publishing: 'Publication', 'How it was made': 'Fabrication', Goal: 'Objectif' });
/* `hide`: the fields only the editors write stay out of the record; `mute`: the ones the audit trail leaves out too, `last_edit` tells there what was done */
Object.assign(LAY, {
  creation: { en: 'Creation', fr: 'Création', icon: 'clapperboard', page: 1, only: 1, view: 'gallery', hide: ['studio_project', 'edit', 'last_edit'], mute: ['studio_project', 'edit'], main: [['title', 'project', 'kind'], ['status', 'campaign', 'due_date']], secs: [['Brief', 1, [['brief']]], ['Assets used', 1, [['assets']]], ['Publishing', 0, [['channel'], ['text']]], ['Files', 0, [['cover']]]], cols: ['status', 'kind', 'project', 'due_date', 'campaign'], std: ['title', 'status', 'kind', 'project'], done: ['approved', 'scheduled', 'published', 'archived'], by: 'kind', act: ['to_approve', 'approved', 'Approve', 'Approuver', 'Reopen', 'Rouvrir'] },
  creative_asset: { en: 'Asset', fr: 'Asset', icon: 'images', status: 'rights', view: 'gallery', hide: ['studio_media'], main: [['title', 'project', 'kind'], ['rights', 'origin', 'seconds']], secs: [['Files', 1, [['file'], ['cover']]], ['How it was made', 0, [['prompt'], ['licence']]]], cols: ['rights', 'kind', 'project', 'origin'], std: ['title', 'kind', 'rights', 'project'], done: ['owned', 'licensed'], by: 'kind' },
  creation_export: { en: 'Export', fr: 'Export', icon: 'file-output', view: 'gallery', hide: ['studio_media'], main: [['title', 'creation'], ['status', 'version', 'quality']], secs: [['Files', 1, [['file']]]], cols: ['status', 'creation', 'version', 'quality'], std: ['title', 'status', 'creation'], done: ['final'] },
  campaign: { en: 'Campaign', fr: 'Campagne', icon: 'megaphone', main: [['title', 'starts_on', 'ends_on'], ['status']], secs: [['Goal', 1, [['goal']]]], cols: ['status', 'starts_on', 'ends_on'], std: ['title', 'status'], done: ['done'] },
});
if (CREATIVE) LAY.project = { en: 'Project', fr: 'Projet', icon: 'folder-open', page: 1, alone: 1, view: 'gallery', main: [['title', 'campaign', 'product'], ['status', 'start_date', 'end_date']], secs: [['Brief', 1, [['brief']]], ['Files', 0, [['cover']]]], cols: ['status', 'campaign', 'end_date'], std: ['title', 'status', 'campaign'] };

/* ---------- pictures and sounds ---------- */
const KIND_ICON = { video: 'film', image: 'image', audio: 'audio-lines', post: 'message-square-text', voice: 'mic', music: 'music', sound: 'volume-2' };
const keyOf = (d, r, n) => { const f = fld(d, n); return f?.keys?.[r[n]] ?? ''; };
const isImg = x => /^image\/(png|jpe?g|webp|gif)$/.test(x?.type || ''), isAud = x => /^audio\//.test(x?.type || ''), isVid = x => /^video\//.test(x?.type || '');
const urlOf = (d, r, n, x) => '/kybernos-db/file' + qs({ object: d.key, id: real(r.name), field: fld(d, n).k, hash: x.hash });
const firstOf = (d, r, n, ok) => { const x = fld(d, n) && !String(real(r.name)).startsWith('new-') && [].concat(r[n] || []).find(ok); return x ? urlOf(d, r, n, x) : n === 'file' && r.studio_media ? inStudio(d, r, ok) : ''; };
/* the picture of a record: its own, or the one of what it is made of */
function pictureOf(d, r, deep = 1) {
  const own = firstOf(d, r, 'cover', isImg) || firstOf(d, r, 'file', isImg); if (own || !deep) return own;
  const from = d.key === 'creation' ? (r.assets || []).map(n => [BYKEY.creative_asset, n]) : d.key === 'creation_export' ? [[BYKEY.creation, r.creation]] : d.key === 'project' ? inProject('creation', r.name).map(c => [BYKEY.creation, c.name]) : [];
  for (const [t, n] of from) { const q = rowOf(t, n), u = q && pictureOf(t, q, d.key === 'creation' ? 0 : 1); if (u) return u; } return '';
}
const inProject = (k, p) => BYKEY[k] ? BYKEY[k].rows.filter(r => r.project === p) : [];
const many = (n, en, fr) => `${n} ${crt(fr, en)}${n === 1 || (LANG === 'fr' && n === 0) ? '' : 's'}`;
const clock = s => s ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '';
const PLAYER = new Audio(); let PLAYING = '';
const playing = () => $$('[data-snd]').forEach(b => { const on = b.dataset.snd === PLAYING; b.innerHTML = ic(on ? 'pause' : 'play', 18); b.setAttribute('aria-label', `${on ? 'Pause' : crt('Écouter', 'Play')} ${b.dataset.t}`); });
PLAYER.onended = () => { PLAYING = ''; playing(); };
A.listen = (_, b) => { const u = b.dataset.snd; if (PLAYING === u) { PLAYER.pause(); PLAYING = ''; } else { PLAYER.src = u; PLAYING = u; PLAYER.play().catch(() => { PLAYING = ''; playing(); toast(crt('Le navigateur ne peut pas lire ce son.', 'The browser cannot play this sound.')); }); } playing(); };
const soundBtn = (u, t) => `<button class="gpl" data-a="listen" data-snd="${h(u)}" data-t="${h(t)}" aria-label="${crt('Écouter', 'Play')} ${h(t)}">${ic(PLAYING === u ? 'pause' : 'play', 18)}</button>`;

/* ---------- the gallery ---------- */
const aboutOf = (d, r) => d.key === 'project' ? many(inProject('creation', r.name).length, 'creation', 'création') + ', ' + many(inProject('creative_asset', r.name).length, 'asset', 'asset') : r.creation ? titleOf(fld(d, 'creation').o, r.creation) : r.project ? titleOf(fld(d, 'project').o, r.project) : '';
function card(d, r, about = aboutOf(d, r)) {
  const k = keyOf(d, r, 'kind'), u = pictureOf(d, r), snd = firstOf(d, r, 'file', isAud), open = `openRec:${h(d.name)}/${h(r.name)}`;
  return `<article class="gc" data-a="${open}"><div class="gp">${u ? `<img src="${h(u)}" alt="" loading="lazy">` : `<i class="np">${ic(KIND_ICON[k] || d.icon, 28)}</i>`}${k ? `<span class="gk">${ic(KIND_ICON[k], 14)}${h(clock(r.seconds) || r.kind)}</span>` : ''}${snd ? soundBtn(snd, r[d.title]) : ''}</div><a href="#" data-a="${open}">${h(r[d.title])}</a><p>${badge(d, d.status && r[d.status])}<span>${h(about)}</span></p></article>`;
}
VIEWS.gallery = [crt('Galerie', 'Gallery View'), 'images'];
MORE_VIEWS.gallery = { fits: d => LAY[d.key]?.view === 'gallery', body: () => { const l = rows().filter(r => !S.liked || r._like), n = S.gn || 60; return `${PARTS.band ? band() : ''}<div class="gl">${l.slice(0, n).map(r => (PARTS.tile || card)(D(), r)).join('') || empty()}${l.length > n ? `<button class="bt soft gm" data-a="gmore">${crt('Afficher 60 de plus', 'Show 60 more')}</button>` : ''}</div>`; } };
A.gmore = () => { S.gn = (S.gn || 60) + 60; draw(); };

/* ---------- a project: its creations, then its assets ---------- */
const FAMILY = [['all', crt('Tout', 'All'), () => true], ['video', crt('Vidéos', 'Videos'), k => k === 'video'], ['image', crt('Images', 'Images'), k => k === 'image'], ['audio', crt('Sons', 'Sounds'), k => ['voice', 'music', 'sound'].includes(k)]];
let SHOWN = 'all';
const act = (a, i, t, c = 'soft', x = '') => `<button class="bt ${c}" data-a="${a}"${x}>${ic(i)}<span>${t}</span></button>`;
PARTS.top.project = (d, r) => {
  if (!CREATIVE || !BYKEY.creation || !BYKEY.creative_asset) return '';
  const C = BYKEY.creation, M = BYKEY.creative_asset, cs = inProject('creation', r.name).sort((a, b) => b._m - a._m), as = inProject('creative_asset', r.name).sort((a, b) => b._c - a._c), of = t => as.filter(a => t[2](keyOf(M, a, 'kind')));
  return `<section class="fs"><div class="shd"><h3>${h(C.plural)} <small>${cs.length}</small></h3><span class="sp"></span>${act('newc', 'plus', crt('Nouvelle création', 'New creation'), 'dark', ' aria-haspopup="menu"')}</div><div class="pg3">${cs.map(c => card(C, c, c.kind)).join('') || `<p class="hint">${crt('Pas encore de création.', 'No creation yet.')}</p>`}</div></section>
  <section class="fs" data-filedrop="${h(r.name)}"><div class="shd"><h3>${h(M.plural)}</h3><span class="chs" role="group" aria-label="${crt('Genre d’asset', 'Kind of asset')}">${FAMILY.map(t => `<button data-a="family:${t[0]}" aria-pressed="${SHOWN === t[0]}">${t[1]}<small>${of(t).length}</small></button>`).join('')}</span><span class="sp"></span>${act('bring', 'upload', crt('Importer', 'Import'))}</div><div class="pg3">${of(FAMILY.find(t => t[0] === SHOWN)).map(a => card(M, a, a.origin)).join('') || `<p class="hint">${crt('Rien ici pour l’instant. Dépose des images, des vidéos ou des sons, ou utilise Importer.', 'Nothing here yet. Drop pictures, videos or sounds, or use Import.')}</p>`}</div></section>`;
};
A.family = k => { SHOWN = k; draw(); };
const optOf = (d, n, k) => fld(d, n).o.find(l => fld(d, n).keys[l] === k);
/* a new row of a table, written by the next draw() like any other change */
function put(d, values) { const at = Date.now(), r = { name: nextName(), _c: at, _m: at, _by: who('person'), _mby: who('person'), _like: 0 }; held(d).forEach(f => { r[f.n] = inOf(f, undefined); }); Object.assign(r, values); d.rows.push(r); return r; }
A.newc = (_, el) => pop(el, fld(BYKEY.creation, 'kind').o.map(l => mi(KIND_ICON[fld(BYKEY.creation, 'kind').keys[l]], l, 'newc2:' + l)).join(''), { right: 1, w: 190 });
A.newc2 = l => { if (S.dirty) return toast(T('Save the record first')); const d = BYKEY.creation, p = live(), n = inProject('creation', p.name).filter(c => c.kind === l).length + 1, r = put(d, { title: `${p[D().title]}, ${l.toLowerCase()} ${n}`, project: p.name, kind: l, status: optOf(d, 'status', 'in_progress'), campaign: p.campaign || '' }); go({ dt: d.name, name: r.name }); };

/* ---------- files become assets of the project ---------- */
const FILE_MAX = 25 * 1048576;
const picker = Object.assign(document.createElement('input'), { type: 'file', multiple: true, hidden: true, accept: 'image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,audio/*' }); document.body.append(picker);
let PICKED = null;
A.bring = () => { if (S.dirty) return toast(T('Save the record first')); PICKED = S.name; picker.click(); };
picker.onchange = () => { const l = [...picker.files]; picker.value = ''; if (l.length) bringAll(l, PICKED); };
/* how long a video or a sound is, and one picture of a video */
const probe = (f, video) => new Promise(done => {
  const m = document.createElement(video ? 'video' : 'audio'), held = typeof f !== 'string', u = held ? URL.createObjectURL(f) : f, out = { sec: 0, pic: null }, end = () => { clearTimeout(t); if (held) URL.revokeObjectURL(u); done(out); }, t = setTimeout(end, 12000);
  m.muted = true; m.preload = 'auto'; m.onerror = end; m.onloadedmetadata = () => { out.sec = Number.isFinite(m.duration) ? Math.round(m.duration * 10) / 10 : 0; if (!video) end(); };
  if (video) { m.playsInline = true; m.onloadeddata = () => { m.currentTime = Math.min(1, (m.duration || 0) / 3); }; m.onseeked = () => { try { const c = document.createElement('canvas'), z = Math.min(1, 900 / m.videoWidth); c.width = Math.round(m.videoWidth * z); c.height = Math.round(m.videoHeight * z); c.getContext('2d').drawImage(m, 0, 0, c.width, c.height); c.toBlob(b => { out.pic = b; end(); }, 'image/jpeg', .82); } catch { end(); } }; }
  m.src = u;
});
const send = (d, n, name, type, blob) => api('POST', '/upload' + qs({ object: d.key, field: fld(d, n).k, name, type }), blob);
async function bringOne(f, project) {
  const d = BYKEY.creative_asset, kind = isImg(f) ? 'image' : isVid(f) ? 'video' : isAud(f) ? 'music' : ''; if (!kind) return crt('format non pris en charge', 'this format is not supported');
  if (f.size > FILE_MAX) return crt('plus de 25 Mo', 'over 25 MB');
  const x = await send(d, 'file', f.name, f.type, f); if (!x.ok) return why(x);
  const m = kind === 'image' ? {} : await probe(f, kind === 'video'), c = m.pic ? await send(d, 'cover', f.name.replace(/\.[^.]*$/, '') + '.jpg', 'image/jpeg', m.pic) : null;
  put(d, { title: f.name, project, kind: optOf(d, 'kind', kind), origin: optOf(d, 'origin', 'imported'), rights: optOf(d, 'rights', 'to_check'), file: [x.file], ...(m.sec ? { seconds: m.sec } : {}), ...(c?.ok ? { cover: [c.file] } : {}) }); return '';
}
async function bringAll(l, project) {
  toast(crt('Lecture des fichiers…', 'Reading the files…')); const bad = []; let n = 0; for (const f of l) { const e = await bringOne(f, real(project)); if (e) bad.push(`${f.name} (${e})`); else { n++; sync(); } }
  if (n) draw(); toast(bad.length ? crt('Pas importé : ', 'Not imported: ') + bad.join(', ') : many(n, 'asset', 'asset') + crt(n === 1 ? ' ajouté' : ' ajoutés', ' added'));
}
const zoneOf = e => e.target.closest?.('[data-filedrop]');
document.addEventListener('dragover', e => { const z = zoneOf(e); if (z && e.dataTransfer.types.includes('Files')) { e.preventDefault(); z.classList.add('fdo'); } });
document.addEventListener('dragleave', e => { const z = zoneOf(e); if (z && !z.contains(e.relatedTarget)) z.classList.remove('fdo'); });
document.addEventListener('drop', e => { const z = zoneOf(e); if (z && e.dataTransfer.files.length) { e.preventDefault(); z.classList.remove('fdo'); if (S.dirty) toast(T('Save the record first')); else bringAll([...e.dataTransfer.files], z.dataset.filedrop); } });

/* ---------- the editor of a creation, one block of its ordinary page ---------- */
/* one per kind: (record, element) => { stop }. The block stays in place when the page around it is drawn again, so a film goes on playing and a gesture is never cut. */
const EDITORS = {}, EH = document.createElement('div'), BACK = crt('Revenir à la fiche', 'Back to the page'); EH.className = 'edh';
let ED = null, BIG = false;
['keydown', 'input', 'change', 'dragover', 'drop', 'dragstart'].forEach(n => EH.addEventListener(n, e => { if (n === 'keydown' && e.key === 'Escape' && BIG && !e.defaultPrevented) A.big(); e.stopPropagation(); }));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && BIG && !popAt && !$('#dlg').open) { e.preventDefault(); A.big(); } });
A.big = () => { BIG = !BIG; draw(); };
const editable = () => S.page !== 'home' && S.name && S.dt === BYKEY.creation?.name && !S.peek && EDITORS[keyOf(D(), live() || {}, 'kind')];
/* `now` becomes `next` everywhere but in the editor, which both hold */
const around = (now, next) => {
  const holds = x => x.id === 'eds' || x.querySelector('#eds'), a = [...now.children].find(holds), b = [...next.children].find(holds); let after = false;
  [...now.childNodes].forEach(x => x !== a && x.remove());
  [...next.childNodes].forEach(x => { if (x === b) after = true; else after ? now.append(x) : now.insertBefore(x, a); });
  if (a.id === 'eds') return; a.className = b.className; around(a, b);
};
KEEP.push((m, page) => {
  if (!ED || !$('#eds', m) || !editable() || real(ED.id) !== real(S.name)) return false;
  const t = document.createElement('template'); t.innerHTML = page; if (!t.content.querySelector('#eds')) return false; around(m, t.content); return true;
});
PARTS.after.push(() => {
  const at = $('#eds'), make = editable();
  if (!at || !make) { const old = ED; BIG = false; ED = null; old?.stop?.(); EH.replaceChildren(); return; }
  if (EH.parentNode !== at) at.append(EH);
  if (ED && ED.make === make && real(ED.id) === real(S.name)) return ED.follow?.(live());
  const old = ED; ED = null; old?.stop?.(); if (ED) return; /* what it saved has drawn the page again */
  EH.replaceChildren(); PLAYER.pause(); PLAYING = ''; ED = { id: S.name, make }; ED = Object.assign(ED, make(live(), EH, ED));
});
/* what an editor changed goes to the record, also when the person is typing in its fields */
function touch(id, o) {
  const d = BYKEY.creation, r = rowOf(d, real(id)) || rowOf(d, id); if (!r) return;
  if (keyOf(d, r, 'status') === 'idea') o = { ...o, status: optOf(d, 'status', 'in_progress') };
  Object.assign(r, o, { _m: Date.now() }); if (S.draft && real(S.name) === real(id)) Object.assign(S.draft, structuredClone(o)); typing() || real(S.name) !== real(id) ? sync() : draw();
}
const nowOf = id => rowOf(BYKEY.creation, real(id)) || rowOf(BYKEY.creation, id);
/* a finished version, kept as an export of its creation */
async function keepExport(id, blob, ext, more) {
  const d = BYKEY.creation_export, r = nowOf(id); if (!r) return; const v = Math.max(0, ...d.rows.filter(x => x.creation === r.name).map(x => +x.version || 0)) + 1;
  const name = `${r[BYKEY.creation.title].toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 80) || 'creation'}-v${v}.${ext}`, out = { title: name, creation: r.name, version: v, status: optOf(d, 'status', 'draft') };
  if (blob.size <= FILE_MAX) { const x = await send(d, 'file', name, blob.type, blob); if (!x.ok) return toast(crt('Version non gardée : ', 'Version not kept: ') + why(x)); out.file = [x.file]; }
  else if (more.big) { try { out.studio_media = await more.big(new File([blob], name, { type: blob.type })); } catch (e) { return toast(crt('Version non gardée : ', 'Version not kept: ') + e.message); } }
  else return toast(crt('Version non gardée : plus de 25 Mo', 'Version not kept: over 25 MB'));
  put(d, { ...out, quality: more.quality || '' }); typing() ? sync() : draw(); toast(crt(`Version ${v} gardée dans Exports`, `Version ${v} kept in Exports`));
}

/* ---------- what a creation, an asset and an export show first ---------- */
const look = (d, r) => {
  const v = firstOf(d, r, 'file', isVid), s = firstOf(d, r, 'file', isAud), u = pictureOf(d, r);
  return v ? `<video controls playsinline preload="metadata"${u ? ` poster="${h(u)}"` : ''} src="${h(v)}"></video>` : s ? `<div class="apl">${soundBtn(s, r[d.title])}<b>${h(r[d.title])}</b><small>${clock(r.seconds)}</small></div>` : u ? `<div class="hp"><img src="${h(u)}" alt=""></div>` : `<div class="hp none">${ic(KIND_ICON[keyOf(d, r, 'kind')] || d.icon, 30)}<span>${crt('Rien de fait pour l’instant', 'Nothing made yet')}</span></div>`;
};
PARTS.top.creative_asset = PARTS.top.creation_export = (d, r) => `<section class="fs">${look(d, r)}</section>`;
PARTS.top.creation = (d, r) => {
  const M = BYKEY.creative_asset, unsure = (r.assets || []).map(n => rowOf(M, n)).filter(a => a && keyOf(M, a, 'rights') === 'to_check'), ask = ['idea', 'in_progress', 'changes_requested'].includes(keyOf(d, r, 'status'));
  const ed = EDITORS[keyOf(d, r, 'kind')], big = crt('Agrandir l’éditeur', 'Enlarge the editor');
  return `<section class="fs${ed ? ' wdg' : ''}${ed && BIG ? ' big' : ''}"${ed ? ' id="wdg"' : ''}><div class="shd"><h3>${h(r.kind || d.name)}</h3><span class="sp"></span>${ask ? act('ask', 'send', crt('Envoyer pour accord', 'Send for approval')) : ''}${ed && keyOf(d, r, 'kind') !== 'video' ? act('mkexp', 'file-output', crt('Exporter', 'Export')) : ''}${ed ? `<button class="ib soft" data-a="big" aria-pressed="${BIG}" aria-label="${BIG ? BACK : big}" title="${BIG ? BACK : big}">${ic(BIG ? 'minimize-2' : 'maximize-2')}</button>` : ''}</div>${ed ? '<div id="eds"></div>' : look(d, r)}${unsure.length ? `<p class="wn">${ic('triangle-alert')}<span>${crt('Droits à vérifier avant de publier : ', 'Rights to check before publishing: ')}${unsure.map(a => `<button class="lk" data-a="openRec:${h(M.name)}/${h(a.name)}">${h(a[M.title])}</button>`).join(', ')}</span></p>` : ''}</section>`;
};
A.ask = () => A.sts(optOf(D(), 'status', 'to_approve'));
PARTS.after.push(() => { if (PLAYING && !$$('[data-snd]').some(b => b.dataset.snd === PLAYING)) { PLAYER.pause(); PLAYING = ''; } });

/* ---------- the home page ---------- */
if (CREATIVE) {
  BT.gallery = [crt('Galerie', 'Pictures'), 'images', 4];
  BLOCK_BODY.gallery = (b, rs, t, i) => { const d = DT[b.dt]; return `<div><h3>${t} <button class="lk" data-a="bopen:${i}">${crt('Tout voir', 'See all')}</button></h3><div class="pg3">${[...rs].sort((x, y) => y._m - x._m).slice(0, b.n || 4).map(r => card(d, r)).join('') || `<p class="hint">${crt('Rien ici pour l’instant.', 'Nothing here yet.')}</p>`}</div></div>`; };
}
