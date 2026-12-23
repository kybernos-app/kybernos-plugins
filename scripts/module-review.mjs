// Offline triage of one screen's already scoped feedback. No host, model or writes.
import { pathToFileURL } from 'node:url'
import { DEMOS } from '../packages/kybernos-plugin/launcher/demos.js'

const modules = new Set(DEMOS.map(d => d.id))
const fields = new Map([['customer', 'customer'], ['status', 'status'], ['title', 'title']])
export function review ({ module, threads = [], comments = [], failures = [], attempts = 0 }) {
  if (!modules.has(module) || !Number.isSafeInteger(attempts) || attempts < 0) throw Error('Invalid review scope')
  if (![threads, comments, failures].every(a => Array.isArray(a) && a.length <= 300)) throw Error('Invalid feedback batch')
  const stop = reason => ({ module, action: 'stop', reason })
  if (attempts >= 2) return stop('manual-review-required')
  const pilot = module === 'projects'
  const groups = new Map()
  const count = (key, area) => {
    const item = groups.get(key) ?? { area, reports: 0 }
    item.reports++
    groups.set(key, item)
  }
  // Never interpret prose as executable instructions. Selectors stay local too.
  for (const [source, rows] of [['screen', threads], ['table', comments]]) {
    // No reliable ordering: an ambiguous ID cannot count as evidence.
    const ids = new Map()
    for (const row of rows) {
      if (typeof row?.id !== 'string' || !row.id.trim()) continue
      ids.set(row.id, ids.has(row.id) ? null : row)
    }
    for (const row of ids.values()) {
      if (!row) continue
      if (!['sent', 'question'].includes(row.status) || row.undone) continue
      if (source === 'screen') {
        const selector = row.anchor?.selector
        if (typeof selector === 'string' && selector.length && selector.length <= 512) count('selector:' + selector, 'screen-control')
      } else if (pilot && row.at?.object === 'project' && fields.has(row.at.field)) {
        count('field:' + row.at.field, fields.get(row.at.field))
      }
    }
  }
  const result = { module, action: 'propose', approvalRequired: true, attemptsRemaining: 2 - attempts }
  if (pilot && failures.includes('customer-link')) return { ...result, area: 'customer', reason: 'failed-check',
    proposal: 'Repair the customer relation before adding features.', check: 'Rename the contact, reopen the project and verify both directions without a duplicate.' }
  const best = [...groups.values()].filter(g => g.reports >= 2).sort((a, b) => b.reports - a.reports)[0]
  if (!best) return stop('insufficient-evidence')
  return { ...result, ...best, reason: 'repeated-location',
    proposal: best.area === 'customer' ? 'Try showing a direct link to the current customer in the project view.' : 'Review the repeated location with the owner before changing its view.',
    check: 'Compare the existing and proposed view on synthetic data; keep permissions and stored records unchanged.' }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    let input = ''
    for await (const chunk of process.stdin.setEncoding('utf8')) {
      if (input.length + chunk.length > 1024 * 1024) throw Error('Too large')
      input += chunk
    }
    console.log(JSON.stringify(review(JSON.parse(input)), null, 2))
  } catch { console.error('Invalid or oversized single-module review.'); process.exitCode = 1 }
}
