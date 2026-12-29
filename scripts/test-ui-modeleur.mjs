// Modeleur rapid-toggle regression: runs the actual extracted loop and handlers in a VM.
// Run from W: node scripts/test-ui-modeleur.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const src = readFileSync(new URL('../packages/kybernos-modeleur/client.js', import.meta.url), 'utf8')
const start = src.indexOf('let RAF = 0')
const end = src.indexOf('\n', src.indexOf('function reveiller ()', start))
assert.ok(start >= 0 && end > start, 'animation loop block not found')
const loop = src.slice(start, end + 1)

const handlerFor = (pressed) => {
  const m = src.match(new RegExp(`'aria-pressed': ${pressed},[\\s\\S]{0,80}?onClick: (\\(\\) => \\{[^}]*\\})`))
  assert.ok(m, `handler not found for ${pressed}`)
  return m[1]
}
const vueSrc = src.match(/const vueCam = \(v\) => \{[\s\S]*?\n      \}/)?.[0]
assert.ok(vueSrc, 'vueCam not found')

const setup = (nowRef) => {
  const frames = [], published = []
  let maj = 0, setVue = []
  const ctx = vm.createContext({
    CANEVAS: { grille: true, spin: false, cam: null, cam2d: null, el: null },
    EN_COURS: false, POSE: 0, ETAT: { total: 3, pose: 0 },
    performance: { now: () => nowRef.t },
    requestAnimationFrame: (fn) => frames.push(fn),
    publier: (p) => published.push(p),
    poser () {}, dessiner () {},
    maj: () => { maj += 1 },
    setVue: (v) => { setVue.push(v) },
    makeCam: () => ({ yaw: 0, pitch: 0, zoom: 1 }),
    RAD: Math.PI / 180,
  })
  const rig = vm.runInContext(`(() => {
    ${loop}
    return {
      grid: ${handlerFor('CANEVAS.grille')},
      spin: ${handlerFor('CANEVAS.spin')},
      vue: (${vueSrc.replace(/^const vueCam = /, '')}),
      wake: reveiller,
      frame () { const f = __frames.shift(); if (f) f() },
      frames: () => __frames.length,
    }
  })()`, ctx)
  ctx.__frames = frames
  return { rig, frames, published, ctx, counts: () => ({ maj, setVue }) }
}

const clock = { t: 1000 }
{
  const { rig, frames, published, ctx, counts } = setup(clock)
  rig.wake()
  rig.frame()
  assert.equal(published.length, 1, 'initial frame publishes after >100ms')
  assert.equal(frames.length, 0)
  // Rapid toggles inside the 100ms throttle window: grid on->off->on, spin off->on->off.
  clock.t = 1020; rig.grid(); clock.t = 1025; rig.grid()
  clock.t = 1030; rig.spin(); clock.t = 1035; rig.spin()
  assert.equal(ctx.CANEVAS.grille, true)
  assert.equal(ctx.CANEVAS.spin, false)
  const queued = frames.length
  assert.equal(queued, 1, 'rapid clicks coalesce into one scheduled frame')
  clock.t = 1050
  rig.frame()
  assert.equal(published.length, 1, 'a final frame inside 100ms must not publish')
  assert.equal(counts().maj, 4, 'both Grid and Spin rerender immediately on every click')
  // A later frame past the throttle still publishes normally.
  rig.wake()
  clock.t = 1151
  rig.frame()
  assert.equal(published.length, 2, 'a later frame past 100ms publishes')
}
{
  const { rig, published, ctx, counts } = setup(clock)
  clock.t = 1000; rig.wake(); rig.frame()
  clock.t = 1020
  rig.vue('front')
  assert.deepEqual(counts().setVue, ['front'], 'vueCam sets React view immediately')
  assert.equal(ctx.CANEVAS.cam.yaw, 0)
  clock.t = 1050; rig.frame()
  assert.equal(published.length, 1, 'vueCam frame inside 100ms does not publish; setVue already rerendered')
}

console.log('ui-modeleur: rapid toggle regression passed')
