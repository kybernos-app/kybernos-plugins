/* kybernos-db screens: the sound editor of a creation. A few tracks, cuts, volume, fades and silences, heard and saved with the browser's own audio engine. The record keeps the settings;
   the files of the assets are never changed. */
const sdt = (fr, en) => kt(fr, en);
let AC = null; const audio = () => AC ||= new AudioContext(), HEARD = new Map(), RATE = 48000;
/* the sound of an asset, read once; only the last ones used stay in memory */
function soundOf(n) {
  n = real(n); if (HEARD.has(n)) { const p = HEARD.get(n); HEARD.delete(n); HEARD.set(n, p); return p; }
  const p = (async () => { const r = await fetch(fileOf(n, isAud)); if (!r.ok) throw Error('missing'); return new OfflineAudioContext(2, 1, RATE).decodeAudioData(await r.arrayBuffer()); })();
  HEARD.set(n, p); p.catch(() => HEARD.delete(n)); if (HEARD.size > 8) HEARD.delete(HEARD.keys().next().value); return p;
}
function wav(b) {
  const n = b.length, k = b.numberOfChannels, v = new DataView(new ArrayBuffer(44 + n * k * 2)), ch = Array.from({ length: k }, (_, i) => b.getChannelData(i)), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * k * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, k, true); v.setUint32(24, b.sampleRate, true); v.setUint32(28, b.sampleRate * k * 2, true); v.setUint16(32, k * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * k * 2, true);
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < k; c++, o += 2) v.setInt16(o, Math.max(-1, Math.min(1, ch[c][i])) * 32767, true); return new Blob([v.buffer], { type: 'audio/wav' });
}
const trackLen = t => t.segs.reduce((s, [a, b]) => s + b - a, 0), soundEnd = l => l.reduce((m, t) => Math.max(m, t.at + trackLen(t)), 0);
/* the same schedule serves listening and saving */
async function playTo(ctx, tracks, from, t0) {
  const bs = await Promise.all(tracks.map(t => soundOf(t.a))), out = [];
  tracks.forEach((t, i) => {
    const L = trackLen(t), S0 = t0 + t.at - from, now = Math.max(0, from - t.at); if (t.mute || now >= L) return;
    const g = ctx.createGain(), level = x => Math.max(0, t.gain * Math.min(1, t.fi ? x / t.fi : 1, t.fo ? (L - x) / t.fo : 1)); g.connect(ctx.destination);
    g.gain.setValueAtTime(level(now), Math.max(t0, S0)); [t.fi, L - t.fo, L].filter(x => x > now).sort((a, b) => a - b).forEach(x => g.gain.linearRampToValueAtTime(level(x), S0 + x));
    let p = 0; t.segs.forEach(([a, b]) => { const l = b - a, s = Math.max(0, now - p); if (s < l) { const n = ctx.createBufferSource(); n.buffer = bs[i]; n.connect(g); n.start(Math.max(t0, S0 + p), a + s, l - s); out.push(n); } p += l; });
  });
  return out;
}
const loudest = (b, from = 0, to = b.duration, step = 4) => { let m = 0; for (let c = 0; c < b.numberOfChannels; c++) { const a = b.getChannelData(c); for (let i = Math.floor(from * b.sampleRate), e = Math.min(a.length, to * b.sampleRate); i < e; i += step) m = Math.max(m, Math.abs(a[i])); } return m; };

EDITORS.audio = (r0, el) => {
  const id = r0.name, M = BYKEY.creative_asset, project = () => nowOf(id)?.project || '', kindOf = t => keyOf(M, assetRow(t.a) || {}, 'kind') || 'sound', nameOf = t => assetRow(t.a)?.[M.title] || sdt('Son retiré', 'Sound removed');
  const box = document.createElement('div'); box.className = 'se'; box.tabIndex = -1; el.replaceChildren(box); const q = s => box.querySelector(s);
  const mine = () => inProject('creative_asset', project()).filter(a => ['voice', 'music', 'sound'].includes(keyOf(M, a, 'kind')) && fileOf(a.name, isAud)).sort((a, b) => b._c - a._c);
  let d = readEdit(r0)?.tracks || [], H = undoLine(d), cur = 0, sel = null, pos = 0, on = null, raf = 0, gone = false;
  const keep = keeper(id, sdt('Son modifié', 'Sound changed'), () => ({ edit: { v: 1, tracks: d }, assets: d.map(t => t.a) }));
  const span = () => Math.max(10, Math.ceil(soundEnd(d) * 1.08)), sec = x => x.toFixed(1).replace(/\.0$/, '') + ' s', at1 = x => Math.floor(x / 60) + ':' + String(Math.floor(x % 60)).padStart(2, '0'), sayT = x => at1(x) + '.' + Math.floor(x * 10 % 10), x = s => s / span() * 100 + '%';
  const stop = () => { on?.src.forEach(s => { try { s.stop(); } catch { /* not started */ } }); on = null; cancelAnimationFrame(raf); };
  const commit = () => { if (H.push(d)) keep.later(); all(); };
  async function paint() {
    for (const [i, t] of d.entries()) {
      let b; try { b = await soundOf(t.a); } catch { continue; } const c = q(`canvas[data-t="${i}"]`); if (!c || d[i] !== t) continue;
      const a = b.getChannelData(0), W = Math.max(1, Math.round(c.clientWidth * devicePixelRatio)), Q = Math.round(c.clientHeight * devicePixelRatio), L = trackLen(t), g = c.getContext('2d'), st = Math.max(3, Math.round(4 * devicePixelRatio)), pk = b.loudest ||= loudest(b, 0, b.duration, 16) || 1; c.width = W; c.height = Q; g.fillStyle = getComputedStyle(c).color; let k = 0, p = 0;
      for (let X = 0; X < W; X += st) { const s = X / W * L; while (k < t.segs.length - 1 && s >= p + t.segs[k][1] - t.segs[k][0]) { p += t.segs[k][1] - t.segs[k][0]; k++; } const i0 = Math.floor((t.segs[k][0] + s - p) * b.sampleRate), len = st / W * L * b.sampleRate; let m = 0; for (let j = 0; j < len; j += Math.max(1, len / 60)) m = Math.max(m, Math.abs(a[Math.floor(i0 + j)] || 0)); const fd = Math.min(1, t.fi ? s / t.fi : 1, t.fo ? (L - s) / t.fo : 1), y = Math.max(2, m / pk * Math.min(1.25, t.gain) * .78 * fd * Q); g.fillRect(X, (Q - y) / 2, st * .55, y); }
    }
  }
  const head = () => { const p = q('.phd'), o = q('.tnow'); if (p) p.style.left = x(pos); if (o) o.textContent = sayT(pos) + ' / ' + sayT(soundEnd(d)); };
  function all() {
    if (!d.length) { box.innerHTML = `<div class="pe0">${ic('audio-lines', 34)}<h2>${sdt('Choisis le son de départ', 'Choose the sound to start from')}</h2><div class="pk0">${mine().map(a => `<button type="button" data-d="add:${h(a.name)}"><span class="gp"><i class="np">${ic(KIND_ICON[keyOf(M, a, 'kind')], 28)}</i></span><b>${h(a[M.title])}</b></button>`).join('')}</div><div class="ha">${eb('add:+', 'upload', sdt('Importer un son', 'Import a sound'), { t: 1, c: 'dark' })}${H.u ? eb('undo', 'undo-2', sdt('Annuler', 'Undo')) : ''}</div></div>`; return; }
    cur = Math.min(cur, d.length - 1); const t = d[cur], S0 = span(), stp = S0 > 600 ? 60 : S0 > 240 ? 30 : S0 > 60 ? 10 : S0 > 24 ? 5 : 2, half = +Math.min(8, trackLen(t) / 2).toFixed(1), y = q('.trs')?.scrollTop || 0;
    box.innerHTML = `<div class="asl"><div class="pbar">${eb('undo', 'undo-2', sdt('Annuler', 'Undo'), { off: !H.u })}${eb('redo', 'redo-2', sdt('Rétablir', 'Redo'), { off: !H.r })}<span class="sp"></span>${eb('zero', 'skip-back', sdt('Revenir au début', 'Back to the start'))}<button type="button" class="ply" data-d="play" aria-label="${on ? 'Pause' : sdt('Lire', 'Play')}">${ic(on ? 'pause' : 'play', 18)}</button><b class="tnow"></b><span class="sp"></span>${eb('addp', 'plus', sdt('Ajouter un son', 'Add a sound'), { t: 1 })}</div>
    <div class="trs"><div class="rul"><span></span><div>${Array.from({ length: Math.floor(S0 / stp) + 1 }, (_, i) => `<i style="left:${x(i * stp)}">${at1(i * stp)}</i>`).join('')}</div></div>${d.map((t, i) => `<div class="tr1 k-${kindOf(t)}${i === cur ? ' on' : ''}${t.mute ? ' mu' : ''}"><div class="tl1"><button type="button" data-d="cur:${i}">${ic(KIND_ICON[kindOf(t)])}<span>${h(assetRow(t.a)?.kind || '')}</span></button>${eb('mute:' + i, t.mute ? 'volume-x' : 'volume-2', t.mute ? sdt('Entendre cette piste', 'Hear this track') : sdt('Couper cette piste', 'Mute this track'))}</div><div class="aln" data-ln="${i}"><div class="cl" style="left:${x(t.at)};width:${x(trackLen(t))}"><div class="gr1" data-mv="${i}" title="${sdt('Fais glisser pour déplacer', 'Drag to move')}">${h(nameOf(t))}</div><canvas data-t="${i}"></canvas></div>${sel?.i === i ? `<div class="srg" style="left:${x(sel.a)};width:${x(sel.b - sel.a)}"></div>` : ''}</div></div>`).join('')}<div class="ov"><div class="phd"></div></div></div>
    <div class="ha cutb">${sel ? `<small>${sayT(sel.a)} ${sdt('à', 'to')} ${sayT(sel.b)}</small>${eb('cut', 'scissors', sdt('Couper cette partie', 'Cut this part'), { t: 1, c: 'dark' })}${eb('keep', 'crop', sdt('Garder seulement cette partie', 'Keep only this part'), { t: 1 })}${eb('desel', 'x', sdt('Effacer la sélection', 'Clear the selection'))}` : `<small>${sdt('Fais glisser sur un son pour en choisir une partie.', 'Drag across a sound to choose a part of it.')}</small>`}</div></div>
    <div class="pp1"><section><h3>${h(nameOf(t))}</h3>${slide('gain', 'Volume', t.gain, 0, 2, .01, v => Math.round(v * 100) + '%')}${slide('fi', sdt('Fondu au début', 'Fade in'), t.fi, 0, half, .1, sec)}${slide('fo', sdt('Fondu à la fin', 'Fade out'), t.fo, 0, half, .1, sec)}${slide('at', sdt('Commence à', 'Starts at'), t.at, 0, S0, .1, sec)}</section><section><h3>${sdt('Nettoyer', 'Clean up')}</h3><div class="ha">${eb('hush', 'wand-sparkles', sdt('Retirer les silences', 'Remove the silences'), { t: 1 })}${eb('even', 'gauge', sdt('Régler le volume au mieux', 'Even out the volume'), { t: 1 })}${eb('del', 'trash-2', sdt('Retirer ce son', 'Remove this sound'), { t: 1 })}</div></section></div>`;
    q('.trs').scrollTop = y; head(); paint();
  }
  const play = async () => {
    if (on) { stop(); return all(); } const c = audio(), me = on = { src: [] };
    try {
      await c.resume(); if (pos >= soundEnd(d) - .05) pos = 0; const from = pos; await Promise.all(d.map(t => soundOf(t.a))); const t0 = c.currentTime + .06, src = await playTo(c, d, from, t0); if (on !== me) return src.forEach(s => s.stop()); me.src = src; all();
      const go1 = () => { if (on !== me) return; pos = Math.max(from, from + c.currentTime - t0); if (pos >= soundEnd(d)) { pos = 0; stop(); return all(); } head(); raf = requestAnimationFrame(go1); }; go1();
    } catch { if (on === me) on = null; toast(sdt('Un des sons ne peut pas être lu', 'One of the sounds cannot be played')); all(); }
  };
  /* a part of the timeline, turned into parts of the file */
  const slice = (t, a, b) => { let p = t.at; const o = []; t.segs.forEach(([s, e]) => { const l = e - s, u = Math.max(a, p), v = Math.min(b, p + l); if (v - u > .01) o.push([s + u - p, s + v - p]); p += l; }); return o; };
  const loud = async t => { const b = await soundOf(t.a), pk = loudest(b); return t.segs.flatMap(([s, e]) => { const o = []; let run = null; for (let i = s; i < e; i += .02) if (loudest(b, i, i + .02) > pk * .04) { const x0 = Math.max(s, i - .1), x1 = Math.min(e, i + .14); if (run && x0 - run[1] < .15) run[1] = x1; else o.push(run = [x0, x1]); } return o; }); };
  const fix = t => { const m = trackLen(t) / 2; t.fi = Math.min(t.fi, m); t.fo = Math.min(t.fo, m); };
  const add = async n => { try { const b = await soundOf(n); if (gone) return; d.push({ a: real(n), at: 0, gain: 1, fi: 0, fo: 0, mute: 0, segs: [[0, +b.duration.toFixed(3)]] }); cur = d.length - 1; sel = null; commit(); } catch { toast(sdt('Ce son ne peut pas être lu', 'This sound cannot be read')); } };
  const step = v => { if (!v) return; d = v; sel = null; pos = Math.min(pos, soundEnd(d)); keep.later(); all(); };
  const act = {
    play, zero: () => { const p = on; stop(); pos = 0; p ? play() : all(); }, cur: i => { cur = +i; sel = null; all(); }, mute: i => { d[i].mute ^= 1; commit(); }, desel: () => { sel = null; all(); }, addp: (_, b) => assetPop(b, mine(), 'add', sdt('Pas encore de son dans ce projet.', 'No sound in this project yet.')),
    add: v => v === '+' ? importOne(project(), 'audio/*', a => !gone && a && add(a.name)) : add(v),
    cut: () => { const t = d[sel.i], k = [...slice(t, -1, sel.a), ...slice(t, sel.b, 1e6)]; if (sel.a <= t.at) t.at = +Math.min(sel.b, t.at + trackLen(t)).toFixed(2); pos = Math.max(0, sel.a); if (k.length) { t.segs = k; fix(t); } else d.splice(sel.i, 1); sel = null; commit(); },
    keep: () => { const t = d[sel.i], k = slice(t, sel.a, sel.b); if (!k.length) return; t.segs = k; t.at = +Math.max(t.at, sel.a).toFixed(2); fix(t); sel = null; commit(); },
    hush: async () => { const t = d[cur], w = trackLen(t), k = await loud(t); if (!k.length || !d.includes(t)) return; t.segs = k; fix(t); sel = null; const g = w - trackLen(t); commit(); toast(g > .05 ? sdt(`${g.toFixed(1)} s de silence retirées`, `${g.toFixed(1)} s of silence removed`) : sdt('Pas de silence à retirer', 'No silence to remove')); },
    even: async () => { const t = d[cur], b = await soundOf(t.a); if (!d.includes(t)) return; t.gain = +Math.min(2, .89 / (Math.max(...t.segs.map(([s, e]) => loudest(b, s, e))) || 1)).toFixed(2); commit(); toast(`Volume : ${Math.round(t.gain * 100)}%`); },
    del: () => { d.splice(cur, 1); sel = null; commit(); }, undo: () => step(H.back()), redo: () => step(H.fwd()),
  };
  box.addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b) return; const s = b.dataset.d, i = s.indexOf(':'), k = i < 0 ? s : s.slice(0, i); if (on && !['play', 'zero', 'cur', 'desel', 'addp'].includes(k)) stop(); if (k !== 'addp') q('.epop')?.remove(); act[k](i < 0 ? '' : s.slice(i + 1), b); if (!box.contains(document.activeElement)) box.focus({ preventScroll: true }); });
  box.addEventListener('input', e => { const k = e.target.dataset.r; if (!k) return; if (on) stop(); const v = +e.target.value; d[cur][k] = v; e.target.parentElement.querySelector('output').textContent = k === 'gain' ? Math.round(v * 100) + '%' : sec(v); if (k === 'at') $$('.cl', box)[cur].style.left = x(v); else paint(); });
  box.addEventListener('change', e => { if (e.target.dataset.r) commit(); });
  box.addEventListener('pointerdown', e => {
    const m = e.target.closest('[data-mv]'), z = e.target.closest('[data-ln],.rul>div'); if (!z || e.button) return; e.preventDefault(); box.focus({ preventScroll: true }); const b = z.getBoundingClientRect(), S0 = span(), at = v => Math.max(0, Math.min(S0, (v.clientX - b.left) / b.width * S0)), a0 = at(e), i = z.dataset.ln === undefined ? -1 : +z.dataset.ln, o = m && d[i].at; let moved = false; if (on) stop(); if (i >= 0) cur = i;
    const mv = v => { const p = at(v); if (Math.abs(p - a0) / S0 * b.width > 4) moved = true; if (!moved) return; if (m) { d[i].at = +Math.max(0, Math.min(S0 - .5, o + p - a0)).toFixed(2); $$('.cl', box)[i].style.left = x(d[i].at); } else if (i >= 0) { sel = { i, a: Math.min(a0, p), b: Math.max(a0, p) }; let g = z.querySelector('.srg'); if (!g) { $$('.srg', box).forEach(y => y.remove()); z.insertAdjacentHTML('beforeend', '<div class="srg"></div>'); g = z.querySelector('.srg'); } g.style.left = x(sel.a); g.style.width = x(sel.b - sel.a); } else { pos = Math.min(p, soundEnd(d)); head(); } };
    const up = () => { ['pointermove', 'pointerup', 'pointercancel'].forEach((n, j) => removeEventListener(n, j ? up : mv)); if (gone) return; if (!moved) { sel = null; pos = Math.min(a0, soundEnd(d)); } m && moved ? commit() : all(); }; ['pointermove', 'pointerup', 'pointercancel'].forEach((n, j) => addEventListener(n, j ? up : mv));
  });
  box.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (on) stop(); return e.shiftKey ? act.redo() : act.undo(); } if (e.key === ' ' && e.target.tagName !== 'BUTTON' && d.length) { e.preventDefault(); play(); } else if (sel && /Delete|Backspace/.test(e.key)) { e.preventDefault(); act.cut(); } });
  const ro = new ResizeObserver(() => paint()); ro.observe(box); all();
  return {
    follow(r) { if (keep.moved(r)) { stop(); d = readEdit(r)?.tracks || []; H = undoLine(d); sel = null; all(); } else if (!d.length) all(); },
    async export() { const L = soundEnd(d); if (!L || d.every(t => t.mute)) return false; keep.save(); const o = new OfflineAudioContext(2, Math.ceil(L * RATE), RATE); await playTo(o, d, 0, 0); await keepExport(id, wav(await o.startRendering()), 'wav', { quality: '48 kHz, 16 bit', big: inBigStore(id) }); },
    stop() { gone = true; stop(); ro.disconnect(); if (keep.waits) keep.save(); },
  };
};
