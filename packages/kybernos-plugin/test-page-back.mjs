// NAV-05 (campaign 2026-12-20): leaving a Kybernos page must return to the Conversation it was
// opened from (layout.selectPanel(null)), keeping the current Session, Workspace and draft. The
// mobile layer prefers this seam over the Kaby row (Kaby's own chat). Extracts the seam block of
// client.js and runs it against a stand-in layout service.
//   node packages/kybernos-plugin/test-page-back.mjs
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const src = readFileSync(fileURLToPath(new URL('./client.js', import.meta.url)), 'utf8')
let fails = 0
const check = (label, ok, detail) => { if (ok) console.log('ok  ', label); else { fails += 1; console.log('FAIL', label, detail === undefined ? '' : JSON.stringify(detail)) } }

const start = src.indexOf('kbOpenPage.conversation = () => {')
const end = src.indexOf("try { if (typeof window !== 'undefined') window.__KB_OPEN__ = kbOpenPage", start)
check('exactly one window.__KB_OPEN__.conversation seam in client.js', start >= 0 && end > start)
const block = start >= 0 && end > start ? src.slice(start, end) : ''
const load = (layoutSvc) => new Function('layoutSvc', 'const kbOpenPage = {};\n' + block + '\nreturn kbOpenPage')(layoutSvc).conversation

console.log('window.__KB_OPEN__.conversation()')
{
  const picked = []
  const conversation = load({ selectPanel: (id) => picked.push(id) })
  check('returns true and selects the Conversation panel (null), keeping the current Session', conversation() === true && picked.length === 1 && picked[0] === null, picked)
}
{
  check('no layout service: returns false, never throws', load(undefined)() === false)
  check('layout service without selectPanel: returns false', load({})() === false)
  check('a layout service that throws: returns false, never throws', load({ selectPanel: () => { throw new Error('no layout') } })() === false)
}
{
  const mobile = readFileSync(fileURLToPath(new URL('../kybernos-mobile/client.js', import.meta.url)), 'utf8')
  const leave = mobile.slice(mobile.indexOf('const leavePage = () => {'), mobile.indexOf('const layers = createLayers('))
  check('the mobile page layer tries this seam before the Kaby row', /__KB_OPEN__[\s\S]*typeof o\.conversation === 'function'[\s\S]*back\.conversation\(\) === true[\s\S]*data-kb-row="kyber"/.test(leave), leave.slice(0, 260))
}
console.log(fails === 0 ? '\nall good' : '\n' + fails + ' FAILED')
process.exit(fails === 0 ? 0 : 1)
