/* kybernos-db screens: the picture editor of a creation. Frame, light, text and logo. Everything stays editable: the record keeps the settings, the files of the assets are never changed. */
const imt = (fr, en) => kt(fr, en);
const RATIO = { Original: 0, '16:9': [1600, 900], '1:1': [1200, 1200], '4:5': [1080, 1350], '3:4': [1200, 1600], '9:16': [900, 1600] };
const FONT = { sans: ['Sans', 'Helvetica Neue,Arial,sans-serif'], serif: ['Serif', 'Georgia,Times New Roman,serif'], narrow: [imt('Étroite', 'Narrow'), 'Impact,Arial Narrow,sans-serif'] };
const LOOK = [[imt('Aucun', 'None'), [0, 0, 0, 0]], [imt('Chaud', 'Warm'), [4, 4, 10, 45]], [imt('Froid', 'Cool'), [2, 6, -8, -45]], [imt('Vif', 'Vivid'), [2, 14, 45, 0]], [imt('Noir et blanc', 'Black and white'), [2, 14, -100, 0]]];
const DIM = {}, SIDE_MAX = 4000;
const picUrl = n => fileOf(n, isImg) || pictureOf(BYKEY.creative_asset, assetRow(n) || {});
const dimOf = n => DIM[n] ? Promise.resolve(DIM[n]) : new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(DIM[n] = [i.naturalWidth || 1200, i.naturalHeight || 900]); i.onerror = () => no(Error('image')); i.src = picUrl(n); });
const picture0 = src => ({ v: 1, src, ratio: 'Original', zoom: 1, px: 0, py: 0, rot: 0, flip: 0, light: 0, contrast: 0, color: 0, warm: 0, layers: [] });
const canvasOf = d => { if (RATIO[d.ratio]) return RATIO[d.ratio]; const [w, q] = DIM[d.src] || [1200, 900], z = Math.min(1, SIDE_MAX / Math.max(w, q)), a = [Math.round(w * z), Math.round(q * z)]; return d.rot % 180 ? a.reverse() : a; };
/* the picture as SVG: the same drawing is shown on the page and turned into a file */
function compose(d, url, live) {
  const [W, H] = canvasOf(d), [w, q] = DIM[d.src] || [1200, 900], turned = d.rot % 180, bw = turned ? q : w, bh = turned ? w : q, z = Math.max(W / bw, H / bh) * d.zoom, mx = (bw * z - W) / 2, my = (bh * z - H) / 2;
  d.px = Math.max(-mx, Math.min(mx, d.px)); d.py = Math.max(-my, Math.min(my, d.py));
  const c = 1 + d.contrast / 100, o = d.light / 200 + (1 - c) / 2, t = d.warm / 400, f = d.light || d.contrast || d.color || d.warm;
  const fx = f ? `<filter id="fx" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%"><feColorMatrix type="saturate" values="${Math.max(0, 1 + d.color / 100)}"/><feColorMatrix values="${c * (1 + t)} 0 0 0 ${o} 0 ${c} 0 0 ${o} 0 0 ${c * (1 - t)} 0 ${o} 0 0 0 1 0"/></filter>` : '';
  const L = d.layers.map((l, i) => l.t === 'img' ? `<image data-l="${i}" href="${h(url(l.key))}" x="${l.x - l.w / 2}" y="${l.y - l.w * l.r / 2}" width="${l.w}" height="${l.w * l.r}"/>` : `<text data-l="${i}" text-anchor="middle" font-family="${(FONT[l.font] || FONT.sans)[1]}" font-weight="${l.b ? 700 : 400}" font-size="${l.size}" fill="${h(l.color)}" xml:space="preserve">${l.s.split('\n').map((s, k, a) => `<tspan x="${l.x}" y="${l.y + (k - (a.length - 1) / 2) * l.size * 1.12 + l.size * .35}">${h(s) || ' '}</tspan>`).join('')}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"${live ? '' : ` width="${W}" height="${H}"`}><defs>${fx}</defs><g transform="translate(${W / 2 + d.px} ${H / 2 + d.py}) rotate(${d.rot}) scale(${z * (d.flip ? -1 : 1)} ${z})"><image data-bg="1" href="${h(url(d.src))}" x="${-w / 2}" y="${-q / 2}" width="${w}" height="${q}" preserveAspectRatio="none"${f ? ' filter="url(#fx)"' : ''}/></g>${L}</svg>`;
}
/* a drawing used as a picture may not fetch anything, so the files go inside it */
const inside = async n => { const b = await (await fetch(picUrl(n))).blob(); return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); }); };
async function paintTo(d, type, side = SIDE_MAX, quality) {
  const names = [...new Set([d.src, ...d.layers.filter(l => l.t === 'img').map(l => l.key)])], held = Object.fromEntries(await Promise.all(names.map(async n => [n, await inside(n)]))), [W, H] = canvasOf(d), z = Math.min(1, side / Math.max(W, H)), i = new Image();
  await new Promise((ok, no) => { i.onload = ok; i.onerror = no; i.src = 'data:image/svg+xml,' + encodeURIComponent(compose(structuredClone(d), n => held[n])); });
  const c = document.createElement('canvas'); c.width = Math.round(W * z); c.height = Math.round(H * z); const g = c.getContext('2d'); if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } g.drawImage(i, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(Error('canvas')), type, quality));
}

EDITORS.image = (r0, el) => {
  const id = r0.name, project = () => nowOf(id)?.project || ''; let d = readEdit(r0), H = null, sel = -1, was = false, coverT = 0, stale = false, gone = false;
  const box = document.createElement('div'); box.className = 'pe'; el.replaceChildren(box); const q = s => box.querySelector(s);
  const mine = () => inProject('creative_asset', project()).filter(a => keyOf(BYKEY.creative_asset, a, 'kind') === 'image' && picUrl(a.name)).sort((a, b) => b._c - a._c);
  const keep = keeper(id, imt('Image modifiée', 'Picture changed'), () => d && { edit: d, assets: [d.src, ...d.layers.filter(l => l.t === 'img').map(l => l.key)] });
  /* the picture of the card follows, once the person has stopped for a while */
  const cover = async () => { clearTimeout(coverT); if (!stale || !d) return; stale = false; try { const x = await send(BYKEY.creation, 'cover', 'cover.jpg', 'image/jpeg', await paintTo(d, 'image/jpeg', 900, .82)); if (x.ok) touch(id, { cover: [x.file] }); } catch { /* the settings are kept, only the small picture is late */ } };
  const saveSoon = () => { keep.later(); stale = true; clearTimeout(coverT); coverT = setTimeout(cover, 4000); };
  const commit = () => { if (H.push(d)) saveSoon(); all(); };
  const start = async n => { try { await dimOf(n); } catch { return toast(imt('Cette image ne peut pas être lue', 'This picture cannot be read')); } if (gone) return; d = d ? { ...d, src: n, px: 0, py: 0, zoom: 1 } : picture0(n); if (!H) { H = undoLine(d); saveSoon(); all(); } else commit(); };
  const empty = () => { box.innerHTML = `<div class="pe0">${ic('image', 34)}<h2>${imt('Choisis l’image de départ', 'Choose the picture to start from')}</h2><div class="pk0">${mine().map(a => `<button type="button" data-d="src:${h(a.name)}"><span class="gp"><img src="${h(picUrl(a.name))}" alt="" loading="lazy"></span><b>${h(a[BYKEY.creative_asset.title])}</b></button>`).join('')}</div><div class="ha">${eb('src:+', 'upload', imt('Importer une image', 'Import a picture'), { t: 1, c: 'dark' })}</div></div>`; };
  const stage = () => {
    const s = q('.pst'); if (!s) return; s.innerHTML = compose(was ? { ...picture0(d.src), ratio: d.ratio, zoom: d.zoom, px: d.px, py: d.py, rot: d.rot, flip: d.flip } : d, picUrl, 1);
    const v = s.firstChild, [W, Q] = canvasOf(d); v.style.aspectRatio = W + '/' + Q; s.style.setProperty('--r', W / Q); const g = sel >= 0 && !was && v.querySelector(`[data-l="${sel}"]`);
    if (g) { const b = g.getBBox(), p = W * .012; v.insertAdjacentHTML('beforeend', `<rect class="sb" x="${b.x - p}" y="${b.y - p}" width="${b.width + 2 * p}" height="${b.height + 2 * p}" vector-effect="non-scaling-stroke"/><circle class="sh1" data-size cx="${b.x + b.width + p}" cy="${b.y + b.height + p}" r="${W * .014}"/>`); }
  };
  const pct = v => (v > 0 ? '+' : '') + v;
  function panel() {
    const l = d.layers[sel], y = q('.pp1').scrollTop, [W] = canvasOf(d);
    q('.pp1').innerHTML = `<section><h3>${imt('Cadre', 'Frame')}</h3><div class="chs" role="group" aria-label="${imt('Format', 'Format')}">${Object.keys(RATIO).map(k => `<button type="button" data-d="ratio:${k}" aria-pressed="${d.ratio === k}">${k}</button>`).join('')}</div>${slide('zoom', 'Zoom', d.zoom, 1, 4, .01, v => Math.round(v * 100) + '%')}<div class="ha">${eb('rot', 'rotate-cw', imt('Tourner', 'Turn'), { t: 1 })}${eb('flip', 'flip-horizontal-2', imt('Miroir', 'Mirror'), { t: 1 })}${eb('swap', 'image', imt('Changer d’image', 'Change picture'), { t: 1 })}</div></section>
    <section><h3>${imt('Lumière et couleur', 'Light and colour')}</h3><div class="chs" role="group" aria-label="${imt('Ambiance', 'Look')}">${LOOK.map(([k, v], i) => `<button type="button" data-d="look:${i}" aria-pressed="${[d.light, d.contrast, d.color, d.warm].join() === v.join()}">${k}</button>`).join('')}</div>${slide('light', imt('Lumière', 'Light'), d.light, -60, 60, 1, pct)}${slide('contrast', imt('Contraste', 'Contrast'), d.contrast, -60, 60, 1, pct)}${slide('color', imt('Couleur', 'Colour'), d.color, -100, 100, 1, pct)}${slide('warm', imt('Chaleur', 'Warmth'), d.warm, -100, 100, 1, pct)}</section>
    <section><h3>${imt('Texte et logo', 'Text and logo')}</h3><div class="ha">${eb('text', 'type', imt('Ajouter un texte', 'Add text'), { t: 1 })}${eb('logo', 'image-plus', imt('Ajouter une image', 'Add a picture'), { t: 1 })}</div>${d.layers.length ? `<ul class="lys">${d.layers.map((x, i) => `<li><button type="button" data-d="pick:${i}" aria-pressed="${i === sel}">${ic(x.t === 'img' ? 'image' : 'type')}<span>${h(x.t === 'img' ? assetRow(x.key)?.[BYKEY.creative_asset.title] || 'Image' : x.s.replace(/\n/g, ' ') || imt('Texte', 'Text'))}</span></button>${eb('del:' + i, 'trash-2', imt('Retirer', 'Remove'))}</li>`).join('')}</ul>` : ''}${!l ? '' : l.t === 'text' ? `<label class="fd"><span>${imt('Texte', 'Text')}</span><textarea class="in" data-r="s" rows="2">${h(l.s)}</textarea></label><div class="chs" role="group" aria-label="${imt('Police', 'Font')}">${Object.entries(FONT).map(([k, [n]]) => `<button type="button" data-d="font:${k}" aria-pressed="${l.font === k}">${n}</button>`).join('')}<button type="button" data-d="bold" aria-pressed="${!!l.b}">${imt('Gras', 'Bold')}</button></div>${slide('size', imt('Taille', 'Size'), l.size, 20, Math.round(W / 3), 1, v => Math.round(v))}<label class="sld col"><span>${imt('Couleur', 'Colour')}</span><input type="color" data-r="ink" value="${h(l.color)}"></label>` : slide('w', imt('Taille', 'Size'), l.w, 40, W, 1, v => Math.round(v / W * 100) + '%')}</section>`; q('.pp1').scrollTop = y;
  }
  const bar = () => { q('.pbar').innerHTML = `${eb('undo', 'undo-2', imt('Annuler', 'Undo'), { off: !H.u })}${eb('redo', 'redo-2', imt('Rétablir', 'Redo'), { off: !H.r })}<span class="sp"></span><small>${canvasOf(d).join(' × ')}</small>${eb('was', 'eye', imt('Avant', 'Before'), { t: 1, on: was })}`; };
  const all = () => { if (!q('.pst')) box.innerHTML = `<div class="pl"><div class="pbar"></div><div class="pst" tabindex="0" role="application" aria-label="${imt('Image. Fais-la glisser pour la cadrer, fais glisser un texte pour le déplacer', 'Picture. Drag it to frame it, drag a text to move it')}"></div></div><div class="pp1"></div>`; stage(); panel(); bar(); };
  const addPicture = async n => { let w, k; try { [w, k] = await dimOf(n); } catch { return toast(imt('Cette image ne peut pas être lue', 'This picture cannot be read')); } const [W, Q] = canvasOf(d); d.layers.push({ t: 'img', key: n, x: Math.round(W * .8), y: Math.round(Q * .16), w: Math.round(W * .24), r: k / w }); sel = d.layers.length - 1; commit(); };
  const use = (v, fn) => v === '+' ? importOne(project(), 'image/png,image/jpeg,image/webp,image/gif', a => !gone && a && fn(a.name)) : fn(v), step = x => { if (!x) return; d = x; sel = Math.min(sel, d.layers.length - 1); saveSoon(); all(); }, none = imt('Pas encore d’image dans ce projet.', 'No picture in this project yet.');
  const act = {
    src: v => use(v, start), lay: v => use(v, addPicture), swap: (_, b) => assetPop(b, mine(), 'src', none), logo: (_, b) => assetPop(b, mine(), 'lay', none),
    ratio: v => { const [w0, q0] = canvasOf(d); d.ratio = v; const [W, Q] = canvasOf(d); d.px = d.py = 0; d.layers.forEach(l => { l.x = Math.round(l.x / w0 * W); l.y = Math.round(l.y / q0 * Q); l[l.t === 'img' ? 'w' : 'size'] = Math.round((l.w || l.size) * W / w0); }); commit(); },
    rot: () => { d.rot = (d.rot + 90) % 360; commit(); }, flip: () => { d.flip ^= 1; commit(); }, look: i => { [d.light, d.contrast, d.color, d.warm] = LOOK[i][1]; commit(); },
    text: () => { const [W, Q] = canvasOf(d); d.layers.push({ t: 'text', s: imt('Ton texte', 'Your text'), x: W / 2, y: Q / 2, size: Math.round(W / 12), color: '#ffffff', font: 'sans', b: 1 }); sel = d.layers.length - 1; commit(); const t = q('textarea'); t.focus(); t.select(); },
    pick: i => { sel = sel === +i ? -1 : +i; all(); }, del: i => { d.layers.splice(i, 1); sel = -1; commit(); }, font: f => { d.layers[sel].font = f; commit(); }, bold: () => { d.layers[sel].b ^= 1; commit(); },
    was: () => { was = !was; stage(); bar(); }, undo: () => step(H.back()), redo: () => step(H.fwd()),
  };
  box.addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b) return; const s = b.dataset.d, i = s.indexOf(':'), k = i < 0 ? s : s.slice(0, i); if (!['swap', 'logo'].includes(k)) q('.epop')?.remove(); act[k](i < 0 ? '' : s.slice(i + 1), b); });
  box.addEventListener('input', e => { const k = e.target.dataset.r, l = d?.layers[sel], v = e.target.value; if (!k) return; if (k === 's') l.s = v; else if (k === 'ink') l.color = v; else if (k === 'size' || k === 'w') l[k] = +v; else d[k] = +v; const o = e.target.parentElement.querySelector('output'); if (o) o.textContent = k === 'zoom' ? Math.round(v * 100) + '%' : k === 'size' ? v : k === 'w' ? Math.round(v / canvasOf(d)[0] * 100) + '%' : pct(+v); stage(); });
  box.addEventListener('change', e => { if (e.target.dataset.r) commit(); });
  box.addEventListener('pointerdown', e => {
    const v = e.target.closest('.pst svg'); if (!v || was || e.button) return; e.preventDefault(); q('.pst').focus({ preventScroll: true }); const M = v.getScreenCTM().inverse(), at = x => new DOMPoint(x.clientX, x.clientY).matrixTransform(M), p0 = at(e), g = e.target.closest('[data-l]'), sizing = 'size' in e.target.dataset;
    if (!sizing) { const i = g ? +g.dataset.l : -1; if (i !== sel) { sel = i; stage(); panel(); } } const l = d.layers[sel], o = l ? { x: l.x, y: l.y, z: l.size || l.w } : { x: d.px, y: d.py };
    const mv = x => { const p = at(x), dx = p.x - p0.x, dy = p.y - p0.y; if (sizing) l[l.t === 'img' ? 'w' : 'size'] = Math.round(Math.max(20, o.z * Math.hypot(p.x - l.x, p.y - l.y) / Math.max(1, Math.hypot(p0.x - l.x, p0.y - l.y)))); else if (l) { l.x = Math.round(o.x + dx); l.y = Math.round(o.y + dy); } else { d.px = o.x + dx; d.py = o.y + dy; } stage(); };
    const up = () => { ['pointermove', 'pointerup', 'pointercancel'].forEach((n, i) => removeEventListener(n, i ? up : mv)); if (!gone) commit(); }; ['pointermove', 'pointerup', 'pointercancel'].forEach((n, i) => addEventListener(n, i ? up : mv));
  });
  box.addEventListener('keydown', e => {
    if (!d || !H) return; const writing = e.target.matches('textarea,input:not([type=range])'); if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !writing) { e.preventDefault(); return e.shiftKey ? act.redo() : act.undo(); } if (!e.target.closest('.pst')) return;
    const a = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], l = d.layers[sel], k = e.shiftKey ? 40 : 8; if (a) { e.preventDefault(); if (l) { l.x += a[0] * k; l.y += a[1] * k; } else { d.px += a[0] * k; d.py += a[1] * k; } commit(); } else if (l && /Delete|Backspace/.test(e.key)) { e.preventDefault(); act.del(sel); }
  });
  const open = () => { if (!d) return empty(); if (!assetRow(d.src)) { box.innerHTML = `<div class="pe0">${ic('triangle-alert', 30)}<h2>${imt('L’image de départ n’est plus là', 'The picture it starts from is gone')}</h2><div class="ha">${eb('swap', 'image', imt('Changer d’image', 'Change picture'), { t: 1, c: 'dark' })}</div></div>`; return; }
    Promise.all([d.src, ...d.layers.filter(l => l.t === 'img' && assetRow(l.key)).map(l => l.key)].map(dimOf)).then(() => { if (gone) return; H = undoLine(d); all(); }, () => { if (!gone) { box.innerHTML = `<div class="pe0"><h2>${imt('Cette image ne peut pas être lue', 'This picture cannot be read')}</h2></div>`; } }); };
  open();
  return {
    follow(r) { if (keep.moved(r)) { d = readEdit(r); sel = -1; H = null; box.replaceChildren(); open(); } else if (!d) empty(); },
    async export() { if (!d) return false; keep.save(); let ext = 'png', b = await paintTo(d, 'image/png'); if (b.size > FILE_MAX) { ext = 'jpg'; b = await paintTo(d, 'image/jpeg', SIDE_MAX, .92); } await keepExport(id, b, ext, { quality: canvasOf(d).join(' × ') }); },
    stop() { gone = true; if (keep.waits) keep.save(); cover(); },
  };
};
