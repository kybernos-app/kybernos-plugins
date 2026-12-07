#!/usr/bin/env node
// The one command of the `brick-model` skill. It turns a brick spec (a ready-made model, or explicit geometry the agent draws) into ONE
// standalone page, `bricks.html`, that lays the bricks one by one and can be turned, replayed and slowed down, then reads the model
// back (how many bricks, which batches, how big) so the agent can say what it built and continue it.
//
//   node bricks.mjs doctor
//   node bricks.mjs build --spec <spec.json> --out <folder>      a new model (replaces <folder>/spec.json)
//   node bricks.mjs add   --spec <spec.json> --out <folder>      adds the spec's ops to the model already in <folder>
//   node bricks.mjs info  <folder>                               reads the model back, writes nothing
//
// A spec: { "titre": "…", "prompt": "…", "ops": [ … ], "duree_ms": 12000, "lang": "fr" | "en" }. `ops` wins over `prompt`; a prompt
// alone only reaches the nearest of the nine ready-made models. Every command prints one JSON object on stdout, and exits 1 on an error.

import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ICI = dirname(fileURLToPath(import.meta.url))
export const ENGINE = join(ICI, 'kit', 'engine.js')
export const DUREE_DEFAUT_MS = 12_000
export const DUREE_MIN_MS = 1_500
export const DUREE_MAX_MS = 120_000
const MAX_OPS = 4000
export const OPS_CONNUES = ['rect', 'wall', 'bloc', 'plate', 'dalle', 'disc', 'cylindre', 'ring', 'anneau', 'cone', 'pyramide', 'pyramid', 'arbre', 'tree', 'brique', 'brick', 'point', 'archetype', 'modele']

let moteur = null
/** The engine, run once in a sandbox (it is a plain script that sets KBRICKS). */
export function chargerMoteur () {
  if (moteur !== null) return moteur
  const ctx = {}
  vm.createContext(ctx)
  vm.runInContext(readFileSync(ENGINE, 'utf8'), ctx, { filename: ENGINE })
  moteur = ctx.KBRICKS
  return moteur
}

const texte = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
export const borner = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.max(DUREE_MIN_MS, Math.min(DUREE_MAX_MS, Math.round(n))) : DUREE_DEFAUT_MS }

/** A spec cleaned to what the engine reads; `alertes` names what was dropped. Pure. */
export function nettoyer (brut) {
  const s = brut !== null && typeof brut === 'object' ? brut : {}
  const alertes = []
  let ops = null
  if (Array.isArray(s.ops)) {
    ops = s.ops.filter((o) => o !== null && typeof o === 'object').slice(0, MAX_OPS)
    if (s.ops.length > MAX_OPS) alertes.push(`only the first ${MAX_OPS} ops are kept`)
    const inconnues = [...new Set(ops.map((o) => String(o.op ?? '')).filter((op) => !OPS_CONNUES.includes(op)))]
    if (inconnues.length > 0) alertes.push('unknown ops ignored: ' + inconnues.join(', '))
  }
  return { titre: texte(s.titre, 120), prompt: texte(s.prompt, 2000), ops, dureeMs: borner(s.duree_ms ?? s.dureeMs), lang: s.lang === 'fr' ? 'fr' : 'en', alertes }
}

/** What the model is, read back: the same build the page makes. Pure apart from the engine. */
export function lireModele (spec) {
  const K = chargerMoteur()
  const r = K.construire({ ops: spec.ops, prompt: spec.prompt, titre: spec.titre, version: 1, sessionId: 'skill' })
  const b = r.model.bounds()
  const alertes = [...spec.alertes]
  if (r.source === 'ops' && r.model.bricks.length === 0) alertes.push('the ops laid no brick: check their sizes and names')
  if (r.source === 'archetype') alertes.push(`a prompt only reaches a ready-made model: this is « ${r.titre} » (${r.cle}); send ops to draw anything else`)
  for (const o of spec.ops ?? []) if ((o.op === 'archetype' || o.op === 'modele') && K.archetypeDe(o.cle ?? o.key) === null) alertes.push(`unknown ready-made model « ${o.cle ?? o.key} »: nothing laid`)
  return {
    titre: r.source === 'archetype' ? r.titre : (spec.titre || 'Bricks'),
    source: r.source,
    ...(r.cle ? { cle: r.cle } : {}),
    briques: r.model.bricks.length,
    lots: r.lots,
    groupes: [...r.model.groups],
    taille: { largeur: b.x1 - b.x0, profondeur: b.y1 - b.y0, hauteur_plaques: b.z1 - b.z0 },
    duree_ms: spec.dureeMs,
    alertes
  }
}

const echapper = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
// What sits inside a <script> must not close it.
const dansScript = (s) => String(s).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--')

const MOTS = {
  en: { replay: 'Replay', pause: 'Pause', play: 'Play', spin: 'Turn', bricks: 'bricks', hint: 'Drag to turn · wheel to zoom' },
  fr: { replay: 'Rejouer', pause: 'Pause', play: 'Lecture', spin: 'Tourner', bricks: 'briques', hint: 'Glisser pour tourner · molette pour zoomer' }
}

/** The standalone page: the engine, the spec and a small player. Pure. */
export function pageHtml ({ spec, lecture, moteurJs }) {
  const m = MOTS[spec.lang]
  const donnees = { ops: spec.ops, prompt: spec.prompt, titre: spec.titre, dureeMs: spec.dureeMs }
  return `<!DOCTYPE html>
<html lang="${spec.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${echapper(lecture.titre)}</title>
<style>
html,body{margin:0;height:100%;background:#f7f6f3;font:13px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1a1a1a}
canvas{display:block;width:100%;height:calc(100% - 140px);margin-top:44px;cursor:grab;touch-action:none}canvas.drag{cursor:grabbing}
.bar{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.94);
  border-radius:12px;padding:8px 12px;box-shadow:0 4px 18px rgba(28,42,28,.14);max-width:calc(100% - 32px);flex-wrap:wrap}
h1{position:fixed;left:16px;top:12px;margin:0;font-size:15px;font-weight:650}
.n{font-variant-numeric:tabular-nums;color:#6b6b68;min-width:84px}
button{border:0;background:transparent;font:inherit;padding:4px 8px;border-radius:7px;cursor:pointer;color:#4a4a47}
button:hover{background:rgba(0,0,0,.06)}button.on{background:#efefec;color:#1a1a1a;font-weight:650}
.play{background:#c94522;color:#fff}.play:hover{background:#b43f1e}
input[type=range]{width:160px;accent-color:#e1502a}
.hint{position:fixed;right:16px;top:14px;color:#8a8a86;font-size:11px}
</style></head><body>
<h1>${echapper(lecture.titre)}</h1><div class="hint">${m.hint}</div>
<canvas id="c"></canvas><canvas id="o" hidden></canvas>
<div class="bar"><button class="play" id="p">${m.pause}</button><button id="r">${m.replay}</button>
<input type="range" id="t" min="0" max="1000" value="0" aria-label="progress"><span class="n" id="n"></span>
<button data-v="0.5">½×</button><button data-v="1" class="on">1×</button><button data-v="2">2×</button><button data-v="4">4×</button>
<button id="s">${m.spin}</button></div>
<script>${dansScript(moteurJs)}</script>
<script>
(function(){
const K=window.KBRICKS, SPEC=${JSON.stringify(donnees).replace(/</g, '\\u003c')}, M=${JSON.stringify(m)};
const r=K.construire({ops:SPEC.ops,prompt:SPEC.prompt,titre:SPEC.titre,version:1,sessionId:'skill'});
const MOD=r.model, TOTAL=MOD.bricks.length, el=document.getElementById('c'), shade=document.getElementById('o');
const cam=K.makeCam(); let zoom=1, laid=0, t0=performance.now(), speed=1, running=true, spin=false, first=0;
const $=(i)=>document.getElementById(i), n=$('n'), t=$('t'), p=$('p');
function draw(){const dpr=Math.min(2,window.devicePixelRatio||1),W=el.clientWidth,H=el.clientHeight;
 if(el.width!==Math.round(W*dpr)||el.height!==Math.round(H*dpr)){el.width=Math.round(W*dpr);el.height=Math.round(H*dpr);shade.width=el.width;shade.height=el.height}
 const ctx=el.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);shade.getContext('2d').setTransform(dpr,0,0,dpr,0,0);
 const bd=MOD.bounds();cam._z0=bd.z0;K.fitCamera(cam,W,H,bd,0.86*zoom);
 K.renderScene(ctx,W,H,MOD.bricks.slice(0,Math.max(1,laid)),cam,{bg:'#f7f6f3',shadowCanvas:shade,occ:MOD.occ,studs:!running&&laid<1400});
 n.textContent=laid+' / '+TOTAL+' '+M.bricks;t.value=TOTAL?Math.round(laid/TOTAL*1000):0;p.textContent=running?M.pause:M.play}
function loop(){if(running){const done=Math.min(1,(performance.now()-t0)*speed/SPEC.dureeMs);laid=Math.round(first+(TOTAL-first)*done);if(done>=1)running=false}
 if(spin)cam.yaw+=0.005;draw();requestAnimationFrame(loop)}
function from(x){first=x;laid=x;t0=performance.now();running=x<TOTAL}
p.onclick=()=>{if(running)running=false;else from(laid>=TOTAL?0:laid)};$('r').onclick=()=>from(0);
t.oninput=()=>{running=false;laid=Math.round(t.value/1000*TOTAL)};$('s').onclick=()=>{spin=!spin;$('s').classList.toggle('on',spin)};
for(const b of document.querySelectorAll('[data-v]'))b.onclick=()=>{const now=laid;speed=Number(b.dataset.v);if(running)from(now);
 for(const x of document.querySelectorAll('[data-v]'))x.classList.toggle('on',x===b)};
let drag=null;el.onpointerdown=(e)=>{drag={x:e.clientX,y:e.clientY};el.classList.add('drag');el.setPointerCapture(e.pointerId)};
el.onpointermove=(e)=>{if(!drag)return;cam.yaw+=(e.clientX-drag.x)*0.01;cam.pitch=Math.max(0.15,Math.min(1.3,cam.pitch+(e.clientY-drag.y)*0.006));drag={x:e.clientX,y:e.clientY}};
el.onpointerup=()=>{drag=null;el.classList.remove('drag')};
el.onwheel=(e)=>{e.preventDefault();zoom=Math.max(0.4,Math.min(3,zoom*(e.deltaY<0?1.1:0.9)))};
from(0);loop();
})();
</script></body></html>
`
}

const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'))

/** Builds (or extends) the model of `out` and writes its page. @returns the reading of the model, with the page's path. */
export function construireDossier ({ specBrute, out, ajouter = false }) {
  mkdirSync(out, { recursive: true })
  const chemin = join(out, 'spec.json')
  let brut = specBrute
  if (ajouter) {
    if (!existsSync(chemin)) throw new Error('nothing to add to: build the model first (no spec.json in ' + out + ')')
    if (!Array.isArray(specBrute?.ops) || specBrute.ops.length === 0) throw new Error('add needs ops: a prompt alone does not change a model')
    const avant = lireJson(chemin)
    // a model that came from a prompt keeps its ready-made model as its first batch
    const deDepart = Array.isArray(avant.ops) ? avant.ops : (avant.prompt ? [{ op: 'archetype', cle: chargerMoteur().plan(avant.prompt).key }] : [])
    // the title stays the model's own (a ready-made model is named by the engine, not by the spec)
    brut = { ...avant, ...specBrute, ops: [...deDepart, ...specBrute.ops], titre: texte(specBrute.titre, 120) || texte(avant.titre, 120) || lireModele(nettoyer(avant)).titre }
  }
  const spec = nettoyer(brut)
  const lecture = lireModele(spec)
  writeFileSync(chemin, JSON.stringify({ titre: spec.titre, prompt: spec.prompt, ops: spec.ops, duree_ms: spec.dureeMs, lang: spec.lang }, null, 2) + '\n')
  const page = join(out, 'bricks.html')
  writeFileSync(page, pageHtml({ spec, lecture, moteurJs: readFileSync(ENGINE, 'utf8') }))
  return { ok: true, page, ...lecture }
}

function arg (argv, nom) { const i = argv.indexOf(nom); return i >= 0 && typeof argv[i + 1] === 'string' ? argv[i + 1] : null }

export function main (argv) {
  const [cmd] = argv
  if (cmd === 'doctor') {
    const K = chargerMoteur()
    return { ok: true, node: process.version, engine: ENGINE, modeles: Object.keys(K.BUILDERS), ops: OPS_CONNUES }
  }
  if (cmd === 'build' || cmd === 'add') {
    const specFichier = arg(argv, '--spec')
    const out = arg(argv, '--out')
    if (specFichier === null || out === null) throw new Error('usage: ' + cmd + ' --spec <spec.json> --out <folder>')
    return construireDossier({ specBrute: lireJson(resolve(specFichier)), out: resolve(out), ajouter: cmd === 'add' })
  }
  if (cmd === 'info') {
    const out = argv[1]
    if (typeof out !== 'string' || !existsSync(join(resolve(out), 'spec.json'))) throw new Error('usage: info <folder holding spec.json>')
    return { ok: true, page: join(resolve(out), 'bricks.html'), ...lireModele(nettoyer(lireJson(join(resolve(out), 'spec.json')))) }
  }
  throw new Error('usage: doctor | build --spec <file> --out <folder> | add --spec <file> --out <folder> | info <folder>')
}

// Run as a command (not imported). Real paths on both sides: a temp folder reached through a link (/var → /private/var) is the same file.
const estLaCommande = () => { try { return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch { return false } }
if (estLaCommande()) {
  try { console.log(JSON.stringify(main(process.argv.slice(2)), null, 2)) } catch (e) { console.log(JSON.stringify({ ok: false, error: String(e?.message ?? e) })); process.exit(1) }
}
