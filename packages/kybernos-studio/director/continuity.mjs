// A script check, not a claim about pixels. A cutaway must carry the offscreen
// state forward, not start a prop's action a second time on the next close-up.
const line = description => ({ type: 'string', description: description + ' 1–120 characters.' })
const fields = {
  scene: line('Stable scene name across all angles.'),
  axis: { type: 'string', enum: ['A', 'B', 'neutral'], description: 'Camera side. Use neutral for an on-axis bridge only.' },
  camera: line('Scale, angle, lens, movement and screen positions.'),
  focus: line('Same key action, object or subject across cuts.'),
  entry: line('Physical state before this shot; copy the previous exit exactly, even offscreen.'),
  exit: line('Physical state after this shot, or repeat entry to hold it.'),
  cause: line('Only on a change: the visible gesture, force and response in one continuous beat.')
}
export const continuitySchema = { type: 'object', additionalProperties: false, properties: fields,
  required: Object.keys(fields).filter(key => key !== 'cause') }

export const cinemaPrompt = ` For narrative action use continuity on every angle. Lock silhouettes, eyelines, hand, screen direction and two landmarks in style. Carry focus and physical state through cutaways. Stage the decisive gesture once in a readable insert; show weight transfer, tension and settling, not a frozen pose. Bridge an axis crossing on-axis. On playback compare both sides of each cut, the full gesture and the final supported pose. Flag resets or missing reactions with timecodes; a script check is not visual proof. No automatic retake.`

function requireCue (ok, code = 'invalid_continuity') {
  if (!ok) throw Object.assign(new Error(code), { code })
}

export function stageDirections (shots) {
  if (!shots.some(s => s?.continuity !== undefined)) return shots.map(() => '')
  const scenes = new Map()
  return shots.map(shot => {
    const cue = shot?.continuity
    requireCue(cue && typeof cue === 'object' && !Array.isArray(cue) && continuitySchema.required.every(k => Object.hasOwn(cue, k)))
    for (const [k, v] of Object.entries(cue)) {
      requireCue(Object.hasOwn(fields, k) && typeof v === 'string' && v && v === v.trim() && v.length <= 120 && !/[\x00-\x1f\x7f]/.test(v))
    }
    const { scene, axis, camera, focus, entry, exit, cause } = cue
    requireCue(fields.axis.enum.includes(axis))
    const prev = scenes.get(scene)
    if (prev) {
      requireCue(axis === prev.axis || axis === 'neutral' || prev.axis === 'neutral', 'axis_crossing')
      requireCue(focus === prev.focus && entry === prev.exit, 'continuity_reset')
    }
    requireCue((entry !== exit) === !!cause, 'continuity_cause')
    scenes.set(scene, { focus, axis, exit })
    const movement = cause ? `Start: ${entry}. Show once, unbroken: ${cause}. End: ${exit}.` : `Hold throughout, including offscreen: ${entry}.`
    return ` Camera ${axis}: ${camera}. Track ${focus}. ${movement}`
  })
}
