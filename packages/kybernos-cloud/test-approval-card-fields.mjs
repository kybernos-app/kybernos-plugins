// The approval card of a connected app's action shows the action's inputs, nested or not (bug hunt 2026-12-09, cloud-02): a mail sent through connections_execute
// (Composio) shows its recipient, subject and the start of its body, like the same mail through the MCP bridge, not « params: {…} ».
//   node packages/kybernos-cloud/test-approval-card-fields.mjs
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = mkdtempSync(join(tmpdir(), 'kb-card-fields-'))
process.env.DSH_HOME = home
const { connectorShown } = await import('./index.js')
let failed = 0
const check = (label, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + label + (cond ? '' : ' — ' + JSON.stringify(detail))); if (!cond) failed += 1 }

try {
  const mail = { to: 'client@example.org', subject: 'Quote 4417', body: 'Please find the quote attached, with the delivery dates we spoke about.' }
  const viaTool = connectorShown('connections_execute', { tool_slug: 'GMAIL_SEND_EMAIL', params: mail, connection_id: 'ca_1' })
  check('the recipient and the subject are on the card', viaTool.includes('to: client@example.org') && viaTool.includes('subject: Quote 4417'), viaTool)
  check('the body is shown cut short, not hidden', viaTool.includes('body: Please find the quote') && !viaTool.includes('spoke about'), viaTool)
  check('no « {…} » for the action\'s inputs', !viaTool.includes('{…}'), viaTool)
  check('the same mail through the MCP bridge reads the same fields', connectorShown('mcp__gmail__send_email', mail).includes('to: client@example.org, subject: Quote 4417'), connectorShown('mcp__gmail__send_email', mail))
  check('`arguments` and `input` are spread too', connectorShown('x', { arguments: { a: 1 } }).includes('a: 1') && connectorShown('x', { input: { b: 2 } }).includes('b: 2'))
  check('only one level: an object inside the inputs stays « {…} »', connectorShown('x', { params: { to: 'a', meta: { deep: 1 } } }).includes('meta: {…}'))
  check('another object field keeps its « {…} »', connectorShown('x', { options: { a: 1 } }).includes('options: {…}'))
  const many = connectorShown('x', { params: { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7 } })
  check('at most five fields, then how many were left out', many.includes('e: 5') && !many.includes('f: 6') && many.includes('… +2 more'), many)
  check('the earlier shapes are unchanged', connectorShown('mcp__vercel_mcp__deploy_to_vercel', { name: 'pizzeria', files: [{ file: 'index.html' }] }) === 'vercel mcp: deploy to vercel (name: pizzeria, files: 1 items)' && connectorShown('mcp__gmail__send_email', null) === 'gmail: send email')
} finally { rmSync(home, { recursive: true, force: true }) }

console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)
