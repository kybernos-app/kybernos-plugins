/* kybernos-db screens: the video editor of a creation. It is the editor of kybernos-studio itself, put in this page by the app around (window.__KB_STUDIO__, ui/embed.js there).
   Studio keeps the edit and its own copy of the media; this file ties them to the creation and to the assets of its project. Nothing of a Studio project is changed by being shown here. */
const vdt = (fr, en) => kt(fr, en);
const studio = () => { try { const s = window.parent.__KB_STUDIO__; return s?.version === 1 ? s : null; } catch { return null; } };
/* the Studio projects of this workspace; its stamp is part of every address of a media */
let HOUSE = null;
const house = async () => HOUSE = await studio().projects();
const said = e => studio()?.message(e.message) || e.message;
const homeFor = id => HOUSE?.projects.some(p => p.id === id);

/* ---------- an asset and its media in Studio: both are named by what the file holds ---------- */
const mediaIdOf = a => a.file?.[0] ? 'me_' + a.file[0].hash.slice(0, 32) : a.studio_media?.split('/')[1] || '';
const assetOf = (project, media) => inProject('creative_asset', project).find(a => mediaIdOf(a) === media);
/* a file too big for the base is only in Studio: its address, when it is of the kind asked */
function inStudio(d, r, ok) {
  const [project, media] = r.studio_media.split('/'), k = d.key === 'creation_export' ? { mp4: 'video', png: 'image', jpg: 'image' }[String(r[d.title]).split('.').pop()] : keyOf(d, r, 'kind');
  return HOUSE && studio() && homeFor(project) && ok({ type: k === 'video' ? 'video/mp4' : k === 'image' ? 'image/png' : 'audio/mpeg' }) ? studio().url(project, HOUSE.scope, media) : '';
}
/* the Studio project of a creation, made the first time it is needed */
async function studioFor(id) {
  await house(); const r = nowOf(id); if (r.studio_project) return r.studio_project;
  const p = await studio().create(HOUSE.scope, r[BYKEY.creation.title].slice(0, 160), crypto.randomUUID()); HOUSE.projects.push(p);
  nowOf(id).studio_project = p.id; if (S.draft && real(S.name) === real(id)) S.draft.studio_project = p.id; sync(); return p.id;
}
/* where a version too big for the base goes */
const inBigStore = id => studio() && (async f => { const p = await studioFor(id); return p + '/' + (await studio().send(p, HOUSE.scope, f)).id; });
const LANE = { voice: 'a1', music: 'a2', sound: 'a3' };
const inEditor = k => ['video', 'image', 'voice', 'music', 'sound'].includes(k);

/* ---------- what each gesture is called in the audit trail ---------- */
const GESTURE = { 'clip.place': ['Clip ajouté', 'Clip added'], 'clip.move': ['Clip déplacé', 'Clip moved'], 'clip.trim': ['Clip raccourci ou rallongé', 'Clip trimmed'], 'clip.split': ['Clip scindé', 'Clip split'], 'clip.lift': ['Clip retiré', 'Clip removed'], 'clip.swap': ['Plans échangés', 'Shots swapped'], 'clip.gain': ['Volume changé', 'Volume changed'], 'clip.fade': ['Fondu changé', 'Fade changed'], 'track.gain': ['Volume d’une piste changé', 'Track volume changed'], 'track.mute': ['Piste coupée ou remise', 'Track muted or heard'], 'track.lock': ['Piste verrouillée ou libérée', 'Track locked or unlocked'], 'project.meta': ['Couleur, sous-titres ou notes changés', 'Look, captions or notes changed'] };
const gesture = done => done === 'undo' ? vdt('Annulation', 'Undo') : done === 'redo' ? vdt('Rétablissement', 'Redo') : vdt(...GESTURE[done.find(c => c.type === 'clip.place')?.type || done.at(-1)?.type] || ['Montage modifié', 'Edit changed']);

/* ---------- a render goes on in Kybernos when this page is left: the creation keeps a note of it until the version is in its exports ---------- */
const renderOf = r => { try { return JSON.parse(r.edit).render || null; } catch { return null; } };
const FOLLOWED = new Set();
async function follow(id) {
  const n = renderOf(nowOf(id) || {}); if (!n || FOLLOWED.has(n.job) || !homeFor(n.project)) return; FOLLOWED.add(n.job);
  const still = () => renderOf(nowOf(id) || {})?.job === n.job, run = async () => {
    let job = null;
    for (let miss = 0; still() && !job;) {
      try { const x = await studio().job(n.project, HOUSE.scope); if (x.jobId !== n.job || x.state !== 'running') job = x; miss = 0; } catch { if (++miss > 5) return; }
      if (!job) await new Promise(ok => setTimeout(ok, 1000));
    }
    if (!job) return;
    /* another window may have kept it while this one waited: the base says so */
    await LINE; await loadTable(BYKEY.creation); if (!still()) return;
    if (job.jobId === n.job && job.state === 'ready') {
      try { const res = await fetch(studio().download(n.project, HOUSE.scope, n.job)); if (!res.ok) throw Error('export_not_found'); await keepExport(id, await res.blob(), 'mp4', { quality: n.height + 'p', big: inBigStore(id) }); } catch (e) { toast(vdt('Version non gardée : ', 'Version not kept: ') + said(e)); }
    } else if (job.state !== 'cancelled') toast(vdt('La vidéo n’a pas pu être fabriquée : ', 'The video could not be made: ') + nowOf(id)[BYKEY.creation.title]);
    if (still()) { const r = nowOf(id); r.edit = ''; if (S.draft && real(S.name) === real(id)) S.draft.edit = ''; sync(); await LINE; }
  };
  /* one window at a time: the next one finds the note gone. The same film exported again has the same job: it is followed again */
  try { await (navigator.locks ? navigator.locks.request('kb-render-' + n.job, run) : run()); } finally { FOLLOWED.delete(n.job); }
}
PARTS.after.push(() => { if (HOUSE && studio()?.job) BYKEY.creation?.rows.forEach(r => r.edit && renderOf(r) && follow(r.name)); });

/* ---------- the block in the record ---------- */
EDITORS.video = (r0, el, me) => {
  const id = r0.name, tell = t => { el.innerHTML = `<p class="hint">${h(t)}</p>`; }; let open = null, scope, gone = false, project, held = new Set();
  const title = r => r[BYKEY.creation.title], s = studio();
  if (!s) { tell(vdt('L’éditeur vidéo s’ouvre dans Kybernos, sur ton ordinateur.', 'The video editor opens in Kybernos, on your computer.')); return {}; }
  /* the media behind an asset, brought into this edit once */
  const load = async a => {
    const media = mediaIdOf(a), items = await s.items(project, scope), has = items.find(i => i.id === media); if (has) return has;
    if (!a.file?.[0]) return s.attach(project, scope, ...a.studio_media.split('/'));
    const x = a.file[0], res = await fetch(urlOf(BYKEY.creative_asset, a, 'file', x)); if (!res.ok) throw Error('missing_media');
    return s.send(project, scope, new File([await res.blob()], x.name));
  };
  const props = r => ({ id: project, scope, embed: {
    title: title(r),
    pick(button, { add, files }) {
      const M = BYKEY.creative_asset, l = inProject('creative_asset', nowOf(id).project).filter(a => inEditor(keyOf(M, a, 'kind'))).sort((a, b) => b._c - a._c);
      A.vadd = n => { closePop(); const a = rowOf(M, n), lane = LANE[keyOf(M, a, 'kind')] || 'v1'; add(async () => { const i = await load(a); held.add(i.id); return i; }, lane); };
      A.vimp = () => { closePop(); const i = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: picker.accept + ',video/quicktime' }); i.onchange = () => i.files.length && files([...i.files]); i.click(); };
      /* after this click has ended: it would close what it opens */
      setTimeout(() => pop(button, l.map(a => { const u = pictureOf(M, a); return `<button class="mi" data-a="vadd:${h(a.name)}">${u ? `<img src="${h(u)}" alt="">` : `<i>${ic(KIND_ICON[keyOf(M, a, 'kind')])}</i>`}<span>${h(a[M.title])}</span></button>`; }).join('') + (l.length ? '<hr>' : '') + mi('upload', vdt('Importer un fichier', 'Import a file'), 'vimp'), { right: 1, w: 280, cls: 'scroll vpk', focus: false }));
    },
    /* a file dropped on the editor becomes an asset of the project, like any other */
    async onFile(item, file) {
      held.add(item.id); const p = nowOf(id)?.project || ''; if (assetOf(p, item.id)) return;
      if (file.size <= FILE_MAX) { const bad = await bringOne(file, p); if (!bad) return typing() ? sync() : draw(); }
      await keepMedia(project, item, p); typing() ? sync() : draw();
    },
    onChange(state, done) {
      const r = nowOf(id); if (!r) return; const used = [...new Set([...state.project.clips].sort((a, b) => a.start - b.start).map(c => c.assetId.replace(/^sound_/, '')))].map(m => assetOf(r.project, m)?.name).filter(Boolean);
      const other = (r.assets || []).filter(n => !used.includes(n) && !held.has(mediaIdOf(rowOf(BYKEY.creative_asset, n) || {})));
      touch(id, { assets: [...used, ...other], last_edit: gesture(done) });
    },
    onRender(job) { touch(id, { edit: JSON.stringify({ render: { job: job.jobId, project, height: job.height } }) }); follow(id); },
  } });
  (async () => {
    tell(vdt('Ouverture du montage…', 'Opening the edit…'));
    try {
      project = await studioFor(id); scope = HOUSE.scope;
      if (!homeFor(project)) return tell(vdt('Ce montage est dans un autre espace de travail. Change d’espace pour l’ouvrir.', 'This edit is in another workspace. Switch workspace to open it.'));
      held = new Set((await s.items(project, scope)).map(i => i.id)); if (gone) return;
      const box = document.createElement('div'); el.replaceChildren(box); open = s.mount(box, props(nowOf(id))); if (!open) tell(vdt('L’éditeur ne peut pas s’ouvrir dans cette version de Kybernos.', 'The editor cannot open in this version of Kybernos.')); me.was = title(nowOf(id));
    } catch (e) { if (!gone) tell(said(e)); }
  })();
  return { stop() { gone = true; open?.stop(); }, follow(r) { if (open && me.was !== title(r)) { me.was = title(r); open.draw(props(r)); } } };
};

/* an asset whose file stays in Studio */
async function keepMedia(project, item, to) {
  const d = BYKEY.creative_asset, src = studio().url(project, HOUSE.scope, item.id), m = item.kind === 'image' ? {} : await probe(src, item.kind === 'video'), c = m.pic ? await send(d, 'cover', 'preview.jpg', 'image/jpeg', m.pic) : null;
  return put(d, { title: item.name, project: to, kind: optOf(d, 'kind', item.kind === 'audio' ? 'music' : item.kind), origin: optOf(d, 'origin', 'imported'), rights: optOf(d, 'rights', 'to_check'), studio_media: project + '/' + item.id, ...(m.sec ? { seconds: m.sec } : {}), ...(c?.ok ? { cover: [c.file] } : {}) });
}

/* ---------- the edits made in Studio before this app ---------- */
const waiting = () => { const c = BYKEY.creation; if (!HOUSE || !c) return []; const known = new Set(c.rows.map(r => r.studio_project)); return HOUSE.projects.filter(p => !known.has(p.id)); };
let ADOPT = false;
/* the line that offers them, over the projects of the home page and over both galleries; nothing once they are all here */
const adoptBar = () => {
  const n = waiting().length; if (!n && !ADOPT) return '';
  return `<div class="adp">${ic('film', 20)}<span>${ADOPT ? vdt('Reprise des montages…', 'Bringing the edits in…') : vdt(`${n} montage${n > 1 ? 's' : ''} de Studio ${n > 1 ? 'ne sont' : 'n’est'} pas encore ici. Rien n’est déplacé ni modifié dans Studio.`, `${n} edit${n > 1 ? 's' : ''} made in Studio ${n > 1 ? 'are' : 'is'} not here yet. Nothing is moved or changed in Studio.`)}</span>${ADOPT ? '' : act('adopt', 'plus', vdt('Reprendre ici', 'Bring in'), 'dark')}</div>`;
};
const gallery0 = MORE_VIEWS.gallery.body;
MORE_VIEWS.gallery.body = () => {
  const bar = ['creation', 'project'].includes(D().key) ? adoptBar() : ''; return bar ? `<div class="gl adw">${bar}</div>${gallery0()}` : gallery0();
};
if (CREATIVE) {
  const block0 = BLOCK_BODY.gallery;
  BLOCK_BODY.gallery = (b, ...more) => (b.dt === BYKEY.project?.name ? adoptBar() : '') + block0(b, ...more);
}
/* each edit becomes a project, with its media as assets and one creation tied to it. A row is saved as soon as it is made: the reading of the tables that goes on
   meanwhile (watch) drops the rows not sent yet. An edit left half way is taken up where it stopped, with the assets already here and their project, or the
   empty project of its name when none came through. */
A.adopt = async () => {
  if (ADOPT) return; ADOPT = true; draw(); const s = studio(), C = BYKEY.creation, P = BYKEY.project, bad = []; let n = 0;
  const saved = async (name, what) => { sync(); await LINE; if (!IDS.has(name)) throw Error(what); return real(name); };
  for (const e of waiting()) try {
    const items = await s.items(e.id, HOUSE.scope), clips = (await s.state(e.id, HOUSE.scope)).project.clips, here = new Map(BYKEY.creative_asset.rows.filter(r => String(r.studio_media || '').startsWith(e.id + '/')).map(r => [r.studio_media.slice(e.id.length + 1), r]));
    const p = [...here.values()].map(r => real(r.project)).find(x => P.rows.some(r => r.name === x)) || P.rows.find(r => r[P.title] === e.title && !['creative_asset', 'creation'].some(k => inProject(k, r.name).length))?.name || await saved(put(P, { [P.title]: e.title }).name, 'project');
    const made = new Map(); for (const i of [...items].reverse()) made.set(i.id, here.has(i.id) ? here.get(i.id).name : await saved((await keepMedia(e.id, i, p)).name, 'asset'));
    const used = [...new Set([...clips].sort((a, b) => a.start - b.start).map(c => c.assetId.replace(/^sound_/, '')))].map(m => real(made.get(m))).filter(Boolean);
    const c = put(C, { title: e.title, project: p, kind: optOf(C, 'kind', 'video'), status: optOf(C, 'status', 'in_progress'), assets: used, studio_project: e.id }).name; await saved(c, 'creation'); n++;
  } catch (x) { bad.push(e.title); }
  ADOPT = false; draw(); toast(bad.length ? vdt('Pas repris : ', 'Not brought in: ') + bad.join(', ') : vdt(`${n} montage${n > 1 ? 's' : ''} repris`, `${n} edit${n > 1 ? 's' : ''} brought in`));
};
if (CREATIVE && studio()) house().then(() => draw()).catch(() => {});
