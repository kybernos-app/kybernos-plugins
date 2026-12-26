/* ---------- Kaby: smart search and import ---------- */
const askKaby = text => { const f = host('__KB_ASK__'); if (f) f(text); else toast(T('Kaby answers in Kybernos: open this app there.')); };

/* search */
const WORDS = { recette: 'test_run', 'cas de test': 'test_case', cas: 'test_case', case: 'test_case', scenario: 'test_scenario', plan: 'test_plan', jalon: 'milestone', projet: 'project', tache: 'project_task', campagne: 'fix_campaign', livraison: 'delivery', release: 'alm_version', version: 'alm_version', resultat: 'test_result', amelioration: 'improvement', relais: 'handoff', run: 'test_run' };
const VALS = { ouvert: 'open', ouverte: 'open', ferme: 'closed', haute: 'high', moyenne: 'medium', basse: 'low', prevu: 'planned', atteint: 'reached', echoue: 'failed', echec: 'failed', reussi: 'passed', bloque: 'blocked', 'en cours': 'running', verifie: 'verified', corrige: 'fixed', termine: 'done', termines: 'done' };
const nameList = () => [...Object.values(DT).flatMap(d => [[flat(d.name), d.name], [flat(d.plural), d.name], [flat(LAY[d.key]?.en || d.name), d.name]]), ...Object.entries(WORDS).filter(([, k]) => BYKEY[k]).map(([w, k]) => [w, BYKEY[k].name])];
/* an example made of this table's own words */
const sEx = () => { const d = D(), o = d.status && fld(d, d.status).o[0]; return `${o ? o.toLowerCase() + ' ' : ''}${d.plural.toLowerCase()} ${kt('contenant', 'containing')} 'login'`; };
const STOP = new Set('all the every show me list find of in on is are and with which that to for my a an status containing contains'.split(' ').concat(FR['stop words'].split(' ')));
const flat = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function interpret(q) {
  let s = ' ' + q.replace(/[«»“”]/g, '"').replace(/[‘’]/g, "'") + ' ', dt = S.dt; const f = [], out = { pin: false };
  s = s.replace(/(^|\s)(["'])\s*(.+?)\s*\2(?=[\s,.;]|$)/g, (_, a, b, x) => { f.push(['*', 'like', x]); return ' '; });
  s = s.replace(/\s(contenant|contient|containing|contains)\s+(\S+)/i, (_, a, x) => { f.push(['*', 'like', x]); return ' '; });
  let t = ' ' + flat(s).replace(/[,;.!?]/g, ' ').replace(/\b[dl]'/g, ' ').replace(/\s+/g, ' ') + ' ';
  const take = w => { const re = new RegExp(' ' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:e?s)?(?= )'); if (!re.test(t)) return false; t = t.replace(re, ' '); return true; };
  const nm = nameList().sort((a, b) => b[0].length - a[0].length), hit = nm.find(([w]) => take(w)); if (hit) dt = hit[1];
  const d = DT[dt], done = new Set();
  const opt = vf(d).filter(x => x.t === 'Select').sort((a, b) => (b.n === d.status) - (a.n === d.status)).flatMap(x => x.o.flatMap(o => [[flat(o), x.n, o], [x.keys[o].replace(/_/g, ' '), x.n, o], ...Object.entries(VALS).filter(e => e[1] === x.keys[o]).map(e => [e[0], x.n, o])]));
  vf(d).filter(x => x.t === 'Link' && DT[x.o]).forEach(x => DT[x.o].rows.forEach(r => { const w = flat(r[DT[x.o].title] || ''); if (w.length > 2 && t.includes(' ' + w)) opt.push([w, x.n, r.name]); }));
  opt.sort((a, b) => b[0].length - a[0].length).forEach(([w, n, v]) => { if (!done.has(n) && take(w)) { done.add(n); f.push([n, '=', v]); } });
  const df = d.due && fld(d, d.due); if (df && (take('overdue') || take('en retard') || take('late'))) { f.push([df.n, '<', day(0)]); d.done.forEach(o => f.push([d.status, '!=', o])); }
  if (take('pinned') || take('epingle') || take('epinglee')) out.pin = true;
  return { ...out, dt, f, left: t.trim().split(' ').filter(w => w && !STOP.has(w)) };
}
const fName = (d, n) => n === '*' ? T('Any Field') : fld(d, n)?.l || n;
const fText = (d, [n, op, v]) => n === '*' ? `${T('Contains “')}${v}”` : `${fName(d, n)} ${{ '=': T('is'), '!=': T('is not'), like: T('contains'), '!like': T('does not contain'), set: T('is set'), '!set': T('is not set'), '<': fld(d, n)?.t === 'Date' ? T('before') : T('under'), '>': fld(d, n)?.t === 'Date' ? T('after') : T('over') }[op]} ${op.includes('set') ? '' : fld(d, n)?.t === 'Link' ? titleOf(fld(d, n).o, v) || v : v}`;
A.search = () => { S.find = true; draw(); $('.sr').classList.add('new'); $('#sq').focus(); };
A.sclear = () => { S.find = false; S.q = ''; S.liked = false; vst().flt = []; draw(); };
A.chip = i => { vst().flt.splice(i, 1); if (!vst().flt.length) S.q = ''; draw(); };
function hint() { const q = $('#sq').value.trim(); closePop(); if (!q) return; const r = interpret(q), d = DT[r.dt], p = [...(r.dt !== S.dt ? [r.dt] : []), ...r.f.map(f => fText(d, f)), ...(r.pin ? [T('Pinned')] : [])]; pop($('#sq'), `<button class="mi" data-a="sgo">${ic('search')}<span>${p.map(x => `<b class="chip">${h(x)}</b>`).join(' ')}${r.left.map(w => ` <b class="chip">${T('Contains “')}${h(w)}”</b>`).join('')}</span></button>`, { focus: false, keep: 1, w: Math.max(280, $('#sq').parentElement.offsetWidth) }); }
A.sgo = () => {
  const q = $('#sq').value.trim(); closePop(); if (!q) return A.sclear(); const r = interpret(q); r.left.forEach(w => r.f.push(['*', 'like', w]));
  if (r.dt !== S.dt) go({ dt: r.dt, view: 'list' }); vst().flt = r.f; S.q = q; S.find = true; S.liked = r.pin; S.pg = 0; draw();
};

/* import */
let I = null;
/* the parts of an Office file, read with what the browser has: the list at the end of the zip, then each part when asked */
function unzip(b) {
  const v = new DataView(b), u = new Uint8Array(b), parts = {}; let e = b.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('type');
  for (let i = 0, p = v.getUint32(e + 16, true), n = v.getUint16(e + 10, true); i < n; i++) { const L = v.getUint16(p + 28, true); parts[new TextDecoder().decode(u.subarray(p + 46, p + 46 + L))] = { m: v.getUint16(p + 10, true), s: v.getUint32(p + 20, true), size: v.getUint32(p + 24, true), at: v.getUint32(p + 42, true) }; p += 46 + L + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); }
  return { names: Object.keys(parts), text: async n => { const f = parts[n]; if (!f) return null; if (f.size > 6e7) throw new Error('size'); const at = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = u.subarray(at, at + f.s); return f.m === 0 ? new TextDecoder().decode(raw) : new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); } };
}
const xml = s => new DOMParser().parseFromString(s, 'application/xml'), tags = (n, t) => [...n.getElementsByTagNameNS('*', t)];
async function readAny(f) {
  if (/^image\//.test(f.type)) return { img: [f] };
  const b = await f.arrayBuffer(), u = new Uint8Array(b), sig = String.fromCharCode(...u.slice(0, 5));
  if (sig === '%PDF-') { const pdfjsLib = await import('/kybernos-db/vendor/pdf.min.mjs'); pdfjsLib.GlobalWorkerOptions.workerSrc = '/kybernos-db/vendor/pdf.worker.min.mjs'; const p = await pdfjsLib.getDocument({ data: u, isEvalSupported: false }).promise; let t = ''; for (let i = 1; i <= Math.min(p.numPages, 30); i++) { let y = null; (await (await p.getPage(i)).getTextContent()).items.forEach(x => { t += (y !== null && Math.abs(y - x.transform[5]) > 2 ? '\n' : ' ') + x.str; y = x.transform[5]; }); t += '\n'; }
    return t.trim() ? { t } : { img: [f] }; }
  if (sig.startsWith('PK')) { const z = unzip(b), g = async n => { const t = await z.text(n); return t === null ? null : xml(t); }, list = re => z.names.filter(n => re.test(n)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const sh = list(/^xl\/worksheets\/sheet\d+\.xml$/); if (sh.length) { const ss = await g('xl/sharedStrings.xml'), str = ss ? tags(ss, 'si').map(x => tags(x, 't').map(y => y.textContent).join('')) : [], out = []; for (const n of sh) { const rs = tags(await g(n), 'row').map(r => { const l = []; tags(r, 'c').forEach(c => { const col = [...(c.getAttribute('r') || '').replace(/\d/g, '')].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1, v = tags(c, 'v')[0]?.textContent ?? '', ty = c.getAttribute('t'); l[col < 0 ? l.length : col] = ty === 's' ? str[+v] : ty === 'inlineStr' ? tags(c, 't').map(x => x.textContent).join('') : v; }); return Array.from(l, x => String(x ?? '').replace(/[\t\n]/g, ' ')).join('\t'); }).filter(x => x.trim()); if (rs.length) out.push(rs.join('\n')); } return { t: out.join('\n\n') }; }
    const doc = await g('word/document.xml'); if (doc) return { t: tags(doc, 'p').map(p => tags(p, 't').map(x => x.textContent).join('')).join('\n') };
    const sl = list(/^ppt\/slides\/slide\d+\.xml$/); if (sl.length) { let t = ''; for (const n of sl) t += tags(await g(n), 'p').map(p => tags(p, 't').map(x => x.textContent).join('')).join('\n') + '\n\n'; return { t }; }
    throw new Error('type'); }
  if (u.slice(0, 4000).includes(0)) throw new Error('type');
  let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(u); } catch { t = new TextDecoder('windows-1252').decode(u); }
  if (/^\s*<(!doctype|html)/i.test(t)) t = new DOMParser().parseFromString(t, 'text/html').body.innerText; return { t };
}
function parse(t) {
  t = t.trim(); if (/^[[{]/.test(t)) { let j; try { j = JSON.parse(t); } catch { return null; } if (!Array.isArray(j)) j = Object.values(j).find(Array.isArray) || [j]; j = j.filter(o => o && typeof o === 'object'); const k = [...new Set(j.flatMap(Object.keys))]; return { hd: k, rs: j.map(o => k.map(x => o[x] == null ? '' : typeof o[x] === 'object' ? JSON.stringify(o[x]) : String(o[x]))) }; }
  const l0 = t.split('\n')[0], [sep, n] = ['\t', ';', '|', ','].map(s => [s, l0.split(s).length]).sort((a, b) => b[1] - a[1])[0], out = [[]]; if (n < 2) return null; let q = 0, c = '';
  for (let i = 0; i < t.length; i++) { const z = t[i]; if (q) { if (z === '"' && t[i + 1] === '"') { c += z; i++; } else if (z === '"') q = 0; else c += z; } else if (z === '"' && !c.trim()) { q = 1; c = ''; } else if (z === sep) { out.at(-1).push(c.trim()); c = ''; } else if (z === '\n') { out.at(-1).push(c.trim()); out.push([]); c = ''; } else if (z !== '\r') c += z; } out.at(-1).push(c.trim());
  let r = out.filter(x => x.some(Boolean) && !x.every(y => /^[-: ]*$/.test(y))); if (sep === '|') r = r.map(x => x[0] === '' ? x.slice(1, x.at(-1) === '' ? -1 : undefined) : x);
  return r.length > 1 && r.slice(1).every(x => x.length <= r[0].length + 1) && r.slice(1).filter(x => x.length === r[0].length).length >= (r.length - 1) * (sep === ',' ? .6 : .3) ? { hd: r[0], rs: r.slice(1) } : null;
}
const norm = s => flat(s).replace(/[^a-z0-9]/g, '');
const guess = (d, hd) => { const m = hd.map(x => vf(d).find(f => norm(f.l) === norm(x) || norm(f.n) === norm(x))?.n || ''); const alias = { [d.title]: /title|name|subject|titre|nom|sujet|objet/i, [d.status]: /stat|etat|état/i, project: /projet/i, version: /version/i, priority: /priorit/i, severity: /s[ée]v[ée]rit/i }; hd.forEach((x, i) => { if (m[i]) return; const k = Object.keys(alias).find(k => fld(d, k) && !m.includes(k) && alias[k].test(x)); if (k) m[i] = k; else { const f = /date|[ée]ch[ée]ance|deadline/i.test(x) && vf(d).find(f => f.t === 'Date' && !m.includes(f.n)); if (f) m[i] = f.n; } }); return m; };
const toDate = v => { v = String(v).trim(); let m; if (/^\d{5}$/.test(v) && +v > 30000 && +v < 60000) return new Date((+v - 25569) * 864e5).toISOString().slice(0, 10); if ((m = v.match(/^(\d{4})-(\d\d?)-(\d\d?)/))) m = [0, m[3], m[2], m[1]]; else m = v.match(/^(\d\d?)[/. -](\d\d?)[/. -](\d{4})$/); if (!m) return ''; const s = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; return isNaN(Date.parse(s)) ? '' : s; };
function fit(d, f, v) { // -> [value, wrong?]
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return ['', '']; const one = (dt, x) => { const t = DT[dt]; if (!t) return undefined; if (t._nx?.rows !== t.rows) t._nx = { rows: t.rows, m: new Map(t.rows.flatMap(q => [[norm(idOf(t, q)), q.name], [norm(q[t.title]), q.name]].filter(e => e[0]))) }; return t._nx.m.get(norm(x)); };
  if (f.t === 'Select') { const o = f.o.find(o => norm(o) === norm(v) || norm(f.keys[o]) === norm(v) || f.keys[o] === VALS[flat(v)]) || ''; return [o, o ? '' : v]; }
  if (f.t === 'Link' && DT[f.o]) { const x = one(f.o, v); return [x || '', x ? '' : v]; }
  if (f.t === 'Links') { const l = (Array.isArray(v) ? v : String(v).split(/[,;]/)).map(x => [x, one(f.o, String(x).trim())]), no = l.filter(x => !x[1]).map(x => x[0]); return [l.map(x => x[1]).filter(Boolean), no.join(', ')]; }
  if (f.t === 'Multi') { const l = (Array.isArray(v) ? v : String(v).split(/[,;]/)).map(x => f.o.find(o => norm(o) === norm(x) || norm(f.keys[o]) === norm(x))).filter(Boolean); return [l, l.length ? '' : v]; }
  if (f.t === 'Date') { const x = toDate(v); return [x, x ? '' : v]; }
  if (f.t === 'Int' || f.t === 'Percent') { const x = parseFloat(String(v).replace('%', '').replace(',', '.')); return isNaN(x) ? ['', v] : [x, '']; }
  if (f.t === 'Check') return [/^(1|yes|true|oui|x)$/i.test(v), '']; v = typeof v === 'object' ? JSON.stringify(v) : String(v); return [v, ''];
}
A.imp = () => { I = { files: [], recs: null }; dlg(T('Import') + ' ' + h(D().plural), `<div class="dz" id="dz"><textarea id="impt" aria-label="${T('Text to import')}" placeholder="${T('Paste a table, a list, an email, meeting notes…')}"></textarea><div id="ifs"></div><div class="dzf"><button class="bt soft" data-a="impf">${ic('paperclip')}<span>${T('Attach Files')}</span></button><small>${T('Excel, Word, PDF, CSV, JSON, images…')}</small><span class="sp"></span><button class="bt dark" data-a="impr" id="impr"><span>${T('Read')}</span></button></div></div><div id="impo" aria-live="polite"></div>`, `<button class="bt soft" data-a="close">${T('Cancel')}</button><button class="bt dark" data-a="impgo" id="impgo" disabled>${T('Import')}</button>`, 'lg'); $('#impt').focus(); };
A.impf = () => $('#ifile').click();
const addFiles = l => { if (!I) return; I.files.push(...l); $('#ifs').innerHTML = I.files.map((f, i) => `<span class="chip">${ic('paperclip', 12)}${h(f.name || T('Pasted image'))}<button data-a="impx:${i}" aria-label="${T('Remove')} ${h(f.name)}">${ic('x', 12)}</button></span>`).join(''); };
A.impx = i => { I.files.splice(i, 1); addFiles([]); };
A.impr = async () => {
  const d = D(), me = I, say = (m, bad) => { if (I === me && $('#impo')) $('#impo').innerHTML = `<p class="${bad ? 'er1' : 'wt'}">${h(m)}</p>`; }; let text = $('#impt').value.trim(); const img = [], no = []; let note = '';
  if (!text && !I.files.length) return $('#impt').focus(); const b = $('#impr'); b.disabled = true; say(T('Reading…'));
  try {
    for (const f of I.files) { try { const r = await readAny(f); if (r.t) text += (text ? '\n\n' : '') + r.t; if (r.img) img.push(...r.img); } catch { no.push(f.name); } }
    if (!text) return img.length ? say(T('A picture cannot be sorted here. Attach it in a chat with Kaby.'), 1) : say(`${T('This file cannot be read here:')} ${no.join(', ')}.`, 1);
    const tb = parse(text); let recs = null; I.text = text;
    if (tb) { const map = guess(d, tb.hd), lost = tb.hd.filter((x, i) => x && !map[i]); if (lost.length) note = `${T('Columns not used:')} ${lost.join(', ')}.`; if (map.some(Boolean)) recs = tb.rs.map(c => { const o = {}; map.forEach((n, i) => { if (n && fld(d, n) && !fld(d, n).ro && c[i]) o[n] = c[i]; }); return o; }); }
    if (!recs) { if (I === me && $('#impo')) $('#impo').innerHTML = `<div class="ik"><p>${T('This is not a table. Kaby can sort it into')} ${h(d.plural.toLowerCase())}${T(', in a chat, and shows you the rows before writing them.')}</p><button class="bt dark" data-a="impk">${ic('kaby-comment')}<span>${T('Open in a chat with Kaby')}</span></button></div>`; return; }
    if (I !== me || !$('#impo')) return; if (!recs.length) return say(T('Nothing to import was found in this content.'), 1);
    I.note = [note, no.length ? `${T('Not read:')} ${no.join(', ')}.` : ''].filter(Boolean).join(' '); I.recs = recs.map(o => { const r = {}, w = {}; vf(d).forEach(f => { const [v, x] = fit(d, f, o[f.n]); if (v !== '') r[f.n] = v; if (x) w[f.n] = String(x); }); return { r, w, on: true }; }); drawImp();
  } catch { say(T('This content could not be read.'), 1); } finally { b.disabled = false; }
};
A.impk = () => { askKaby(`Add these to the table "${D().plural}" of the app "${NAME}". Show me the rows before you write them, and tell me what is missing.\n\n${I.text.slice(0, 20000)}`); A.close(); };
const empt = v => v == null || v === '' || (Array.isArray(v) && !v.length);
const miss = (d, x) => vf(d).filter(f => f.req && empt(x.r[f.n]));
const canMake = (dt, x) => vf(DT[dt]).filter(f => f.req && f.n !== DT[dt].title).every(f => f.t === 'Select' || (f.n === 'project' && x.r.project));
function drawImp() {
  const d = D(), rs = I.recs, cols = vf(d).filter(f => !f.ro && (f.req || f.list || rs.some(x => !empt(x.r[f.n]) || x.w[f.n]))), ready = rs.filter(x => x.on && !miss(d, x).length).length, need = rs.filter(x => miss(d, x).length).length, gaps = rs.reduce((n, x) => n + cols.filter(f => !f.req && empt(x.r[f.n])).length, 0);
  const ed = (x, i, f) => { const v = x.r[f.n], bad = x.w[f.n], a = `class="in${empt(v) ? (f.req ? ' need' : ' gap') : ''}" data-ir="${i}.${f.n}" data-k="ir${i}.${f.n}" aria-label="${h(f.l)}${T(', row')} ${i + 1}"`, ph = bad ? `${bad}?` : T('Missing');
    let c; if (f.t === 'Link' && DT[f.o]?.rows.length > 300) c = `<input ${a} list="dl-${f.o}" data-il="1" value="${h(v ? titleOf(f.o, v) : '')}" placeholder="${h(ph)}">`;
    else if (f.t === 'Select' || (f.t === 'Link' && DT[f.o])) { const o = f.t === 'Select' ? f.o.map(z => [z, z]) : DT[f.o].rows.map(z => [z.name, z[DT[f.o].title]]); c = `<select ${a}><option value="">${h(ph)}</option>${bad && f.t === 'Link' && canMake(f.o, x) ? `<option value="+">${T('Create “')}${h(bad)}”</option>` : ''}${o.map(([k, l]) => `<option value="${h(k)}"${k === v ? ' selected' : ''}>${h(l)}</option>`).join('')}</select>`; }
    else if (f.t === 'Multi') c = `<span>${h((v || []).join(', '))}${bad ? ` <em class="er1">${h(bad)}?</em>` : ''}</span>`; else if (f.t === 'Files') c = ''; else if (f.t === 'Links') c = `<span>${h((v || []).map(z => titleOf(f.o, z)).join(', '))}${bad ? ` <em class="er1">${h(bad)}?</em>` : ''}</span>`; else if (f.t === 'Check') c = `<input type="checkbox" data-ir="${i}.${f.n}"${v ? ' checked' : ''} aria-label="${h(f.l)}${T(', row')} ${i + 1}">`;
    else c = `<input ${a} type="${f.t === 'Date' ? 'date' : ['Int', 'Percent'].includes(f.t) ? 'number' : 'text'}" value="${h(v)}" placeholder="${h(ph)}">`; return `<td>${c}</td>`; };
  $('#impo').innerHTML = `<div class="is"><span><b>${rs.length}</b> ${T('found')}</span><span class="bd green">${rs.length - need} ${T('complete')}</span>${need ? `<span class="bd red">${need} ${T('to complete')}</span>` : ''}${gaps ? `<span class="bd gray">${gaps} ${T('optional values missing')}</span>` : ''}</div>${I.note ? `<p class="er1">${h(I.note)}</p>` : ''}<div class="tw"><table class="tb im"><thead><tr><th></th>${cols.map(f => `<th>${h(f.l)}${f.req ? ' <b>*</b>' : ''}</th>`).join('')}</tr></thead><tbody>${rs.slice(0, 100).map((x, i) => `<tr><td><input type="checkbox" data-io="${i}"${x.on ? ' checked' : ''} aria-label="${T('Import row')} ${i + 1}"></td>${cols.map(f => ed(x, i, f)).join('')}</tr>`).join('')}</tbody></table></div>${rs.length > 100 ? `<p>${T('First 100 of')} ${rs.length} ${T('rows shown.')}</p>` : ''}`;
  $('#impo').insertAdjacentHTML('beforeend', [...new Set(cols.filter(f => f.t === 'Link' && DT[f.o]?.rows.length > 300).map(f => f.o))].map(n => `<datalist id="dl-${n}">${DT[n].rows.map(r => `<option value="${h(r[DT[n].title])}">`).join('')}</datalist>`).join(''));
  impBtn(ready);
}
const impBtn = n => { const g = $('#impgo'); g.disabled = !n; g.textContent = n ? `${T('Import')} ${n}` : T('Import'); };
const impCount = () => impBtn(I.recs.filter(x => x.on && !miss(D(), x).length).length);
A.impgo = () => {
  const d = D(), u = snap(Object.values(DT)), at = Date.now(); let n = 0, dup = 0; const left = [], have = new Set(d.rows.map(q => norm(q[d.title]) + '|' + (fld(d, 'project') ? q.project || '' : '')));
  const put = (d, r) => { const nm = nextName(); d.rows.push({ ...r, name: nm, _c: at, _m: at, _by: who('person'), _mby: who('person'), _like: 0 }); return nm; };
  I.recs.forEach(x => { if (!x.on || miss(d, x).length) return left.push(x); vf(d).forEach(f => { if (x.r[f.n] === '+') { const t = DT[f.o], o = t.rows.find(q => norm(q[t.title]) === norm(x.w[f.n])); x.r[f.n] = o ? o.name : put(t, { [t.title]: x.w[f.n], ...(fld(t, 'project') ? { project: x.r.project } : {}), ...(t.status && !fld(t, t.status).calc ? { [t.status]: fld(t, t.status).o[0] } : {}) }); } }); if (d.status && !fld(d, d.status).calc) x.r[d.status] ||= fld(d, d.status).o[0]; const key = norm(x.r[d.title]) + '|' + (fld(d, 'project') ? x.r.project || '' : ''); if (have.has(key)) return dup++; have.add(key); put(d, x.r); n++; });
  vst().flt = []; S.q = ''; if (left.length) { I.recs = left; drawImp(); draw(); } else { A.close(); draw(); } toast(`${n} ${T('imported')}${dup ? `, ${dup} ${T('already there')}` : ''}${left.length ? `, ${left.length} ${T('left to complete')}` : ''}`, u);
};
document.addEventListener('dragover', e => { if (e.target.closest?.('#dlg') && $('#dz')) { e.preventDefault(); $('#dz').classList.add(T('over')); } });
document.addEventListener('dragleave', e => { if (e.target.id === 'dz') e.target.classList.remove(T('over')); });
document.addEventListener('drop', e => { if ($('#dz') && e.dataTransfer.files.length) { e.preventDefault(); $('#dz').classList.remove(T('over')); addFiles(e.dataTransfer.files); } });
document.addEventListener('paste', e => { if (e.target.id === 'impt' && e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files); } });

