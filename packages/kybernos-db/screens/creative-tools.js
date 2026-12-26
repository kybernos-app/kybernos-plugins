/* kybernos-db screens: what the picture and the sound editor of a creation share: undo, buttons, sliders, the list of the assets, and saving in the record. */
const tlt = (fr, en) => kt(fr, en);
const undoLine = d => { let s = JSON.stringify(d), u = [], r = []; const step = (a, b) => { if (!a.length) return null; b.push(s); s = a.pop(); return JSON.parse(s); };
  return { get u() { return u.length; }, get r() { return r.length; }, push(x) { const n = JSON.stringify(x); if (n === s) return false; u.push(s); if (u.length > 80) u.shift(); r = []; s = n; return true; }, back: () => step(u, r), fwd: () => step(r, u) }; };
const eb = (a, i, l, o = {}) => `<button type="button" class="${o.t ? 'bt ' + (o.c || 'soft') : 'ib soft'}" data-d="${h(a)}"${o.off ? ' disabled' : ''}${o.on !== undefined ? ` aria-pressed="${!!o.on}"` : ''}${o.t ? '' : ` aria-label="${h(l)}" title="${h(l)}"`}>${i ? ic(i) : ''}${o.t ? `<span>${h(l)}</span>` : ''}</button>`;
const slide = (k, l, v, a, b, s, out) => `<label class="sld"><span>${h(l)}</span><output>${out(v)}</output><input type="range" data-r="${k}" min="${a}" max="${b}" step="${s}" value="${v}"></label>`;
/* where the file of an asset is read, for a picture or for a sound */
const assetRow = n => rowOf(BYKEY.creative_asset, real(n)) || rowOf(BYKEY.creative_asset, n);
const fileOf = (n, ok) => { const a = assetRow(n); return a ? firstOf(BYKEY.creative_asset, a, 'file', ok) : ''; };
const assetPop = (el, l, act, none) => {
  const p = $('.epop', EH); if (p) { p.remove(); if (p.dataset.f === act) return; }
  el.insertAdjacentHTML('afterend', `<div class="epop" data-f="${act}">${l.map(a => { const u = pictureOf(BYKEY.creative_asset, a); return `<button type="button" data-d="${act}:${h(a.name)}">${u ? `<img src="${h(u)}" alt="">` : `<i>${ic(KIND_ICON[keyOf(BYKEY.creative_asset, a, 'kind')])}</i>`}<span>${h(a[BYKEY.creative_asset.title])}</span></button>`; }).join('') || `<p class="hint">${none}</p>`}<button type="button" data-d="${act}:+"><i>${ic('upload')}</i><span>${tlt('Importer un fichier', 'Import a file')}</span></button></div>`);
};
/* one file of the computer becomes an asset of the project, then `fn` gets it */
function importOne(project, accept, fn) {
  const i = Object.assign(document.createElement('input'), { type: 'file', accept });
  i.onchange = async () => { const f = i.files[0]; if (!f) return; const rows = BYKEY.creative_asset.rows, n = rows.length, bad = await bringOne(f, project); if (bad) return toast(tlt('Pas importé : ', 'Not imported: ') + bad); const a = BYKEY.creative_asset.rows[n]; sync(); await LINE; fn(assetRow(a.name)); };
  i.click();
}
/* keeps the settings of an editor in its creation, a moment after the last gesture */
function keeper(id, what, of) {
  let tm = 0, last = nowOf(id)?.edit || '';
  const save = () => { clearTimeout(tm); tm = 0; const o = of(); if (!o) return; const edit = JSON.stringify(o.edit); if (edit === last) return; last = edit; touch(id, { edit, assets: [...new Set(o.assets)].filter(assetRow), last_edit: what }); };
  return { later() { clearTimeout(tm); tm = setTimeout(save, 700); }, save, get waits() { return tm !== 0; }, /* changed in another window */ moved: r => !tm && (r.edit || '') !== last && (last = r.edit || '', true) };
}
const readEdit = r => { try { const x = JSON.parse(r.edit); return x?.v === 1 ? x : null; } catch { return null; } };
A.mkexp = async () => { if (!ED?.export) return; toast(tlt('Fabrication du fichier…', 'Making the file…')); try { if (await ED.export() === false) toast(tlt('Rien à exporter pour l’instant', 'Nothing to export yet')); } catch { toast(tlt('Ce fichier n’a pas pu être fait', 'This file could not be made')); } };
