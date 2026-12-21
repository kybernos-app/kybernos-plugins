// Local-only two-frame comparison. Do not pass recognized text to a model or interpret it as instructions.
import childProcess from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const helper = fileURLToPath(new URL('./goal-local-scene.swift', import.meta.url))
// Avoid the /usr/bin/swift shim: it can prompt to install developer tools.
const interpreters = [
  '/Library/Developer/CommandLineTools/usr/bin/swift',
  '/Applications/Xcode.app/Contents/Developer/Toolchains/XcodeDefault.xctoolchain/usr/bin/swift',
]
function interpreter() {
  if (os.platform() !== 'darwin') return null
  try {
    fs.accessSync(helper, fs.constants.R_OK)
    fs.accessSync('/System/Library/Frameworks/Vision.framework', fs.constants.R_OK)
  } catch { return null }
  return interpreters.find(path => {
    try { fs.accessSync(path, fs.constants.X_OK); return true } catch { return false }
  })
}

export function goalSceneAvailable() { return Boolean(interpreter()) }

// A closed vocabulary prevents labels about identity or personal attributes reaching the description.
const labelsByLanguage = { fr: {
  outdoor: 'extérieur', interior_room: 'intérieur', building: 'bâtiment', cityscape: 'paysage urbain',
  house_single: 'maison', street: 'rue', road: 'route', bridge: 'pont', park: 'parc', sky: 'ciel',
  blue_sky: 'ciel bleu', cloudy: 'nuages', mountain: 'montagne', beach: 'plage', water: 'eau', lake: 'lac',
  river: 'rivière', forest: 'forêt', tree: 'arbre', grass: 'herbe', plant: 'plante', flower: 'fleur', snow: 'neige',
  animal: 'animal', dog: 'chien', cat: 'chat', bird: 'oiseau', vehicle: 'véhicule', bicycle: 'vélo', car: 'voiture',
  airplane: 'avion', bus: 'bus', boat: 'bateau', train: 'train', sport: 'sport', ball: 'ballon', soccer: 'football',
  stadium: 'stade', scoreboard: 'tableau de score', food: 'nourriture', kitchen_room: 'cuisine', living_room: 'salon',
  furniture: 'mobilier', chair: 'chaise', table: 'table', window: 'fenêtre', computer: 'ordinateur',
  computer_monitor: 'écran', computer_keyboard: 'clavier', phone: 'téléphone', book: 'livre', document: 'document',
  sign: 'panneau', whiteboard: 'tableau blanc', screenshot: 'capture d’écran', illustrations: 'illustrations',
  chart: 'graphique', diagram: 'schéma', dashboard: 'tableau de bord',
} }
const vocabulary = labelsByLanguage.fr
const descriptions = { en: {
  both: 'In both frames: ', start: 'Detected only at the start: ', end: 'Detected only at the end: ', warning: 'Tentative interpretation. ',
}, fr: {
  both: 'Sur les deux images : ', start: 'Détecté seulement au début : ', end: 'Détecté seulement à la fin : ', warning: 'Interprétation incertaine. ',
} }

function observations({ labels, lines }, fr) {
  if (!Array.isArray(labels) || !Array.isArray(lines)) throw new TypeError()
  const found = new Map()
  for (const { value, score } of labels) {
    if (typeof value !== 'string' || !Object.hasOwn(vocabulary, value) || !Number.isFinite(score) || score < 0.3 || score > 1) continue
    found.set(fr ? vocabulary[value] : value.replaceAll('_', ' '), score)
  }
  for (const { value, score } of lines.slice(0, 2)) {
    if (!Number.isFinite(score) || score < 0.8 || score > 1 || typeof value !== 'string') continue
    const line = value.trim()
    if (/^[\p{L}\p{M}\p{N} .,:'’!?%+()-]{2,40}$/u.test(line)) {
      found.set(fr ? `texte « ${line} »` : `text “${line}”`, score)
    }
  }
  return found
}

function compare(output, fr) {
  const scenes = JSON.parse(output)
  if (!Array.isArray(scenes) || scenes.length !== 2) throw new TypeError()
  const [first, last] = scenes.map(scene => observations(scene, fr))
  const parts = []
  function add(title, values) {
    if (values.length) parts.push(title + values.slice(0, 3).join(', ') + '.')
  }
  // Retain weaker matches to avoid reporting a change due only to threshold jitter.
  const strong = map => [...map.keys()].filter(key => map.get(key) >= 0.6)
  const copy = fr ? descriptions.fr : descriptions.en
  add(copy.both, strong(first).filter(key => last.get(key) >= 0.6))
  add(copy.start, strong(first).filter(key => !last.has(key)))
  add(copy.end, strong(last).filter(key => !first.has(key)))
  if (!parts.length) return { ok: false, error: 'no-scene' }
  return { ok: true, text: copy.warning + parts.join(' ') }
}

export async function describeGoalScene({ frames, lang, signal } = {}) {
  const failed = { ok: false, error: 'analysis-unavailable' }
  if (signal?.aborted || !Array.isArray(frames) || frames.length !== 2 ||
      !frames.every(frame => typeof frame === 'string' && frame.length <= 1_500_000 && frame.startsWith('/9j/'))) return failed
  const swift = interpreter()
  if (!swift) return { ok: false, error: 'model-unavailable' }
  return new Promise(resolve => {
    let child
    const stop = () => {
      try { child?.kill('SIGKILL') } catch { /* already stopped */ }
      resolve(failed)
    }
    try {
      child = childProcess.execFile(swift, [helper], {
        shell: false, env: { PATH: '/usr/bin:/bin' }, signal, timeout: 15_000,
        killSignal: 'SIGKILL', maxBuffer: 16_384, encoding: 'utf8',
      }, (error, stdout) => {
        if (error || signal?.aborted) return resolve(failed)
        try { resolve(compare(stdout, lang === 'fr')) } catch { resolve(failed) }
      })
      child.stdin.on('error', stop)
      child.stdin.end(JSON.stringify(frames))
    } catch { stop() }
  })
}
