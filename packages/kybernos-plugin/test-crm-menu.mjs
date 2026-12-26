// The CRM keeps to its trade: its menu holds the contacts and what is said with them, nothing of the other modules. What those hold about a contact is on the contact's sheet, and opens there.
// `cd packages/kybernos-plugin && node test-crm-menu.mjs`
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const crm = read('./apps/crm/index.html')
const client = read('./client.js')

test('the menu is Dashboard, Contacts, Companies, Deals, Activities, Inbox, and the Rules every app has', () => {
  assert.deepEqual([...crm.matchAll(/class="nav-btn[^"]*"[^>]*data-page="([^"]+)"/g)].map((m) => m[1]), ['dashboard', 'contacts', 'companies', 'deals', 'activities', 'inbox', 'rules'])
  assert.doesNotMatch(crm, /biz-nav|biz:/)
})

test('the history of the CRM, with its syncs that the Journal does not hold, stays one press away on the dashboard', () => {
  assert.match(crm, /tile\('changes', [^]{0,2000}data-go="changes"/)
  assert.match(crm, /ui\.page === 'changes'\) view\.innerHTML = renderChanges\(\)/)
})

test('a row of another module is asked of Kybernos, for the built-in CRM only', () => {
  assert.match(crm, /bridgeCall\('db:links', \{ db: bizState\.db, object: 'contact', id \}/)
  assert.match(crm, /bridgeCall\('db:open', \{ db: bizState\.db, object: to, id: rid \}/)
  const at = client.indexOf("if (action.indexOf('db:') === 0) {")
  const open = client.indexOf("action === 'db:open'")
  assert.ok(at > 0 && open > at && client.slice(at, at + 200).includes('crmFrameRef.current !== true'))
  assert.match(client.slice(open, open + 700), /window\.__KB_TABLES__/)
  assert.match(read('../kybernos-db/client.js'), /window\.__KB_TABLES__ = seam/)
  assert.doesNotMatch(client, /action === 'db:(write|upload)'/, 'the CRM no longer writes the rows of the other modules')
})

test('a deal a rule refuses says so in the open form, and leads to the rule', () => {
  assert.match(crm, /if \(rule && form\) \{ showRefusal\(form, rule\); return false; \}/)
  assert.match(crm, /const ok = await save\(action, payload, form\)/)
  assert.match(crm, /bridgeCall\('rules:show', \{ db: bizState\.db, rule: ui\.ruleOpen \|\| ''/)
  assert.match(read('./crm-store.mjs'), /rule: \{ id: e\.rule\.id, title: e\.rule\.title, phrase: e\.rule\.phrase \}/)
  assert.match(read('../kybernos-db/screens/rules.js'), /id: QS\.get\('rule'\)/)
})

test('a change of theme does not reload the page: its text is made once per page and language, and a page made again loses what was shown over it', () => {
  assert.match(client, /const frameDoc = React\.useMemo\(\(\) => \(localHtml === null \? null : kbThemeDoc\(localHtml\)\), \[localHtml, lang\]\)/)
  assert.match(client, /srcDoc: frameDoc,/)
  assert.match(client, /setDashSlot\(null\) \}, \[safeUrl, reloadKey, frameDoc\]/)
})
