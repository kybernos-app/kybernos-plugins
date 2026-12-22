#!/usr/bin/env node
// What the page asks the host while nobody does anything (acceptance pass of 2026-12-22, R22-24). On a slow line, a fixed timer that did not wait for its answer filled the line.
//
//   node scripts/test-probe-pace.mjs
//
// No browser: the `KB-PROBE` block is cut out of every bundle and run as it ships, with a clock of its own.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages')
let failed = 0
const check = (name, ok, detail) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!ok) failed += 1 }

const TOOLS = [['kybernos-modeleur', 'client.js'], ['kybernos-slides', 'src/plugin.js', 'client.js'], ['kybernos-motion', 'src/plugin.js', 'client.js'], ['kybernos-dashboards', 'src/plugin.js', 'client.js']]
const flat = (t) => t.split('\n').map((l) => l.trim()).join('\n')
const cut = (t) => { const a = t.indexOf('// KB-PROBE-BEGIN'); const b = t.indexOf('// KB-PROBE-END'); return a < 0 || b < a ? null : flat(t.slice(a, b)) }
let canon = null
for (const [plugin, file, built] of TOOLS) {
  const text = readFileSync(join(ROOT, plugin, file), 'utf8')
  const block = cut(text)
  if (canon === null) canon = block
  check(plugin + ' carries the same probe as the others, and uses it', block !== null && block === canon && /kbProbe\([a-zA-Z]+, /.test(text))
  if (built !== undefined) check(plugin + ': the built client holds it (rebuild with scripts/build.mjs)', flat(readFileSync(join(ROOT, plugin, built), 'utf8')).includes(canon))
}

/** A page with a clock: `run(ms)` moves the time, timers and promises included. */
const page = () => {
  let now = 0
  let timers = []
  let id = 0
  const listeners = []
  const document = { visibilityState: 'visible', addEventListener: (_, f) => listeners.push(f), removeEventListener: (_, f) => listeners.splice(listeners.indexOf(f), 1) }
  const setTimeout = (f, ms) => { id += 1; timers.push({ id, at: now + ms, f }); return id }
  const clearTimeout = (x) => { timers = timers.filter((t) => t.id !== x) }
  const settle = async () => { for (let i = 0; i < 20; i++) await null }
  const heard = []
  const window = { addEventListener: (_, f) => heard.push(f), removeEventListener: (_, f) => heard.splice(heard.indexOf(f), 1) }
  const context = vm.createContext({ document, window, setTimeout, clearTimeout, Date: { now: () => now }, Promise, Math })
  return {
    kbProbe: vm.runInContext(canon + '\nkbProbe', context),
    answer: (ms, value) => new Promise((resolve) => setTimeout(() => resolve(value), ms)),
    run: async (ms) => {
      const end = now + ms
      await settle()
      for (;;) {
        const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0]
        if (next === undefined) break
        now = next.at
        clearTimeout(next.id)
        next.f()
        await settle()
      }
      now = end
    },
    show: (state) => { document.visibilityState = state; for (const f of [...listeners]) f() },
    listeners,
    heard,
    busy: (value) => { window.__KB_BUSY__ = () => value; for (const f of [...heard]) f() },
  }
}
/** Starts a probe whose answer takes `line` ms, and counts. */
const start = (p, line, value = () => false) => {
  const c = { asked: 0, flying: 0, most: 0 }
  c.stop = p.kbProbe(async () => { c.asked += 1; c.flying += 1; c.most = Math.max(c.most, c.flying); const v = await p.answer(line, value()); c.flying -= 1; return v }, 3000, 1000)
  return c
}
{
  const p = page(); const c = start(p, 10); await p.run(60000)
  check('nothing happens: about one question every three seconds', c.asked >= 19 && c.asked <= 21, c.asked)
}
{
  const p = page(); const c = start(p, 5000); await p.run(120000)
  check('a slow line: one question at a time, and the line is left free four times as long as it was used', c.most === 1 && c.asked <= 6, c)
}
{
  const p = page(); let moved = true; const c = start(p, 10, () => moved); await p.run(10000); const busy = c.asked; moved = false; await p.run(20000); const before = c.asked; await p.run(30000)
  check('something moves: it looks faster, then rests again', busy >= 9 && c.asked - before <= 11, { busy, rest: c.asked - before })
}
{
  const p = page(); const c = start(p, 10); await p.run(1000); p.show('hidden'); await p.run(5000); const n = c.asked; await p.run(600000)
  check('a page nobody sees asks nothing', c.asked === n, c.asked - n)
  p.show('visible'); await p.run(20)
  check('seen again, it looks at once', c.asked === n + 1)
  p.show('visible'); p.show('visible'); await p.run(60000)
  check('being seen twice does not make two probes', c.asked - n <= 24 && c.most === 1, c.asked - n)
  c.stop(); const last = c.asked; await p.run(60000)
  check('stopped, it asks nothing and leaves no listener', c.asked === last && p.listeners.length === 0)
}
{
  const p = page(); let n = 0; p.kbProbe(() => { n += 1; return n === 1 ? new Promise(() => {}) : p.answer(5, false) }, 3000, 1000); await p.run(300000)
  check('an answer that never comes does not stop it for ever', n > 5, n)
  const q = page(); let m = 0; q.kbProbe(async () => { m += 1; throw new Error('gone') }, 3000, 1000); await q.run(30000)
  check('nor does a host that is gone', m > 5, m)
}
{
  const p = page(); const c = start(p, 10); p.busy(false); await p.run(100); const n = c.asked; await p.run(60000)
  check('no chat works: about one question every fifteen seconds', c.asked - n >= 3 && c.asked - n <= 5, c.asked - n)
  const before = c.asked; p.busy(true); await p.run(20)
  check('a chat starts: it looks at once', c.asked === before + 1, c.asked - before)
  await p.run(30000); check('and at the usual pace while the chat works', c.asked - before >= 10, c.asked - before)
  c.stop(); check('stopped, it leaves nothing on the window', p.heard.length === 0)
}
{
  // The signal itself, cut out of the core: true at once, false ten seconds after the last chat ended, unknown when the service goes.
  const core = readFileSync(join(ROOT, 'kybernos-plugin', 'client.js'), 'utf8')
  const block = core.slice(core.indexOf('// KB-BUSY-BEGIN'), core.indexOf('// KB-BUSY-END'))
  let said = 0; let map = new Map([['a', { running: false }]]); const timers = []
  const window = { dispatchEvent: () => { said += 1 } }
  const look = vm.runInNewContext(block + '\nkbBusyLook', { window, Event: class {}, setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length }, clearTimeout: (i) => { timers[i - 1].f = () => {} } })
  const src = { getSnapshot: () => map }
  look(src); const idle = window.__KB_BUSY__(); map = new Map([['a', { running: false }], ['b', { running: true }]]); look(src); look(src)
  check('a chat that works is said once', idle === false && window.__KB_BUSY__() === true && said === 2, { idle, said })
  map = new Map(); look(src); const grace = window.__KB_BUSY__(); timers.at(-1).f()
  check('its end is said ten seconds later', grace === true && timers.at(-1).ms === 10000 && window.__KB_BUSY__() === false && said === 3, said)
  map = new Map([['b', { running: true }]]); look(src); map = new Map(); look(src); map = new Map([['b', { running: true }]]); look(src); timers.at(-1).f()
  check('a chat that starts again meanwhile stays said', window.__KB_BUSY__() === true)
  look(null); check('no service, no answer: every page keeps its usual pace', window.__KB_BUSY__() === undefined)
}
{
  const mini = readFileSync(join(ROOT, 'kybernos-miniapps', 'client.js'), 'utf8')
  const at = mini.indexOf('let prochaineLecture = 0')
  let asked = 0; let gone = false
  const read = vm.runInNewContext(mini.slice(at, mini.indexOf('\n    }\n', at) + 7) + '\nlireInstalls', {
    window: { fetch: () => { asked += 1; return gone ? Promise.reject(new Error('gone')) : Promise.resolve({ json: async () => ({ items: [], macos: true }) }) } }, interfaceExterne: {}, installe: new Map(), PANNEAUX: [], panneauxDynamiques: () => [], majBouton: () => {},
  })
  for (let t = 0; t < 60000; t += 200) read(t)
  check('the windows list is read once a minute, however often the page changes', asked === 1, asked)
  gone = true; read(60000); await new Promise((r) => setTimeout(r, 5)); read(61000); const early = asked; read(65001)
  check('and again five seconds after a refusal', early === 2 && asked === 3, { early, asked })
}
console.log(failed === 0 ? 'ALL PASS' : failed + ' FAILED')
process.exit(failed === 0 ? 0 : 1)
