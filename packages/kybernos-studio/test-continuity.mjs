import assert from 'node:assert/strict'
import { stageDirections } from './director/continuity.mjs'

const angle = (camera, opts) => ({ continuity: {
  scene: 'storm', axis: 'A', camera, focus: 'brake lever', entry: 'upright', exit: 'upright', ...opts
} })
const wide = angle('wide, operator left, climber right')
const reply = angle('reaction, looking left')
const pull = angle('close insert', { exit: 'down', cause: 'right hand pulls the lever; cable tightens' })
const end = angle('medium, harness takes the load', { entry: 'down', exit: 'down' })
const cues = stageDirections([wide, reply, pull, end])
assert.match(cues[1], /offscreen: upright/)
assert.match(cues[2], /Start: upright.*right hand.*End: down/)
assert.match(cues[3], /offscreen: down/)
assert.deepEqual(stageDirections([{}, {}]), ['', ''])
assert.throws(() => stageDirections([pull, reply]), { code: 'continuity_reset' })
assert.throws(() => stageDirections([wide, {}, end]), { code: 'invalid_continuity' })
assert.throws(() => stageDirections([angle('wide', { exit: 'down' })]), { code: 'continuity_cause' })
assert.throws(() => stageDirections([angle('wide', { cause: 'repeat the pull' })]), { code: 'continuity_cause' })
const reverse = angle('reverse', { axis: 'B' })
assert.throws(() => stageDirections([wide, reverse]), { code: 'axis_crossing' })
assert.equal(stageDirections([wide, angle('on axis', { axis: 'neutral' }), reverse]).length, 3)
assert.throws(() => stageDirections([pull, angle('elsewhere', { scene: 'other' }), wide]), { code: 'continuity_reset' })
console.log('PASS scene continuity: carry, reset, cause, axis, neutral bridge and intercut')
