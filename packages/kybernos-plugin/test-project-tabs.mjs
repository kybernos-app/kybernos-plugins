#!/usr/bin/env node
/** The project page shows no « Budget » and no « Insight » tab for now (2026-10-23, product request): behind two flags, as « Documents » is behind KB_SHOW_DOCS.
 *  Their panes, hosts and translations stay in place; a tab kept in the store from before is not reopened.
 *  Usage: node packages/kybernos-plugin/test-project-tabs.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { entry, hasEntry } from './lib-i18n-test.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))
const client = readFileSync(process.env.KB_PLUGIN_CLIENT || join(here, 'client.js'), 'utf8')
const between = (a, b) => {
  const i = client.indexOf(a)
  const j = client.indexOf(b, i + 1)
  assert.ok(i >= 0 && j > i, a + ' … ' + b + ' were found')
  return client.slice(i, j)
}

const flags = between('const KB_SHOW_PROJECT_BUDGET', '// Entrée « Cloud Computer »')
const play = (budget, insight) => {
  const ctx = { kbt: (k) => ({ 'kbui.budget': 'Budget', 'kbui.insight': 'Insight' }[k] || k) }
  vm.createContext(ctx)
  vm.runInContext(flags.replace('KB_SHOW_PROJECT_BUDGET = false', 'KB_SHOW_PROJECT_BUDGET = ' + budget).replace('KB_SHOW_PROJECT_INSIGHT = false', 'KB_SHOW_PROJECT_INSIGHT = ' + insight) + '\nthis.hidden = kbProjectTabHidden', ctx)
  return ctx.hidden
}
const shipped = play(false, false)
assert.equal(shipped('Budget'), true)
assert.equal(shipped('Insight'), true)
assert.equal(shipped('Threads'), false)
assert.equal(shipped('Skills'), false)
ok('Budget and Insight are hidden as shipped, the other tabs are not')
assert.equal(play(true, false)('Budget'), false)
assert.equal(play(true, false)('Insight'), true)
assert.equal(play(false, true)('Insight'), false)
ok('each flag brings its own tab back')

assert.ok(client.includes("kbt('kbui.instructions'), memoryTab, kbt('kbui.documents')"))
assert.ok(client.includes("kbt('kbui.connecteurs'), 'Sources', kbe('Vault', 'Coffre'), kbt('kbui.devices'), environmentTab, kbt('kbui.budget'), kbt('kbui.insight'), kbt('kbui.dangerzone')]"))
assert.ok(client.includes("allTabs.filter((t) => kbProjectTabHidden(t) === false && (t !== kbt('kbui.devices') || kbMdExtras('devices', ws) !== null) && (t !== kbt('kbui.details') || kbMdExtras('folder', ws) !== null))"))
assert.ok(client.includes("h(KbWorkspaceMemory, { key: ws.workspaceId") && client.includes("h(KbWorkspaceSources, { key: ws.workspaceId"))
assert.ok(client.includes("s.projectTab.length > 0 && kbProjectTabHidden(s.projectTab) === false ? s.projectTab : 'Threads'"))
ok('the tab bar is filtered and a hidden tab kept in the store opens Threads instead')
assert.ok(client.includes("if (tab === kbt('kbui.insight')) return h(KbiProjetWsInsight"))
assert.ok(hasEntry('kbui.budget'))
ok('the panes and the translations are still there')

// The Details tab holds the context only (2026-12-25): the name and the description are edited in the page's header, on every tab.
assert.deepEqual(entry('kbui.devices'), { kybernos: 'Appareils', en: 'Devices' })
ok('the new tab is called Devices (Appareils)')
const details = between("if (tab === kbt('kbui.details')) {\n          // The name, the description", "// The body of the Devices tab comes from")
assert.ok(details.includes("return kbMdExtras('folder', ws)") && !details.includes("h('input'") && !details.includes("h('textarea'"))
assert.ok(client.includes("t === kbt('kbui.details') ? kbe('Context', 'Contexte')"))
assert.ok(client.includes("h(KbWsIdentity, { key: ws.workspaceId, name: nameDraft, desc: descDraft, onName: (v) => updateDetails({ name: v }), onDesc: (v) => updateDetails({ desc: v }) })"))
const identity = between('const KbWsIdentity = ', "\n    }\n")
assert.ok(identity.includes("maxLength: 280") && identity.includes("e.key === 'Escape'") && identity.includes("needed && value.trim() === ''"), 'a limit, a way back, never an empty name')
ok('the name and the description are edited where they are read; the tab keeps the context folders')
const danger = between("if (tab === kbt('kbui.dangerzone')) {", "if (tab === kbt('kbui.details')) {")
assert.ok(danger.includes("className: 'kbpd-danger'") && danger.includes("'data-kb': 'ws-archive-zone'") && danger.includes("'data-kb': 'ws-danger-zone'"))
assert.ok(danger.includes('wsDelete()') && danger.includes('wsSetArchived('))
ok('the Danger zone tab (lot 4) holds the separated Archive and Delete blocks')
assert.ok(client.includes("if (tab === kbt('kbui.devices')) return h(React.Fragment, null, kbWsHead({ title: tab, help:"))
// One line on top of each list (2026-12-25): title, help behind the (i), a small search, one action; the pages are turned at the bottom only.
const heads = between('const heads = {', 'const pane = (() => {')
for (const t of ['Threads', "[kbt('kbui.documents')]", '[goalsTab]', 'Deliverables', "[kbt('kbui.skills')]", "[kbt('kbui.connecteurs')]"]) assert.ok(heads.includes(t + ': {'), t)
assert.ok(!heads.includes('instructions'), 'no search on the Instructions tab')
assert.ok(!client.includes('pagerTop'), 'one pagination, at the bottom')
assert.ok(client.includes("kbVaultScope('workspace', ws.workspaceId, ws.title, kbWsHead)"), 'the Vault tab has the same line')
ok('each list has one line on top, and its pages at the bottom')
assert.ok(client.includes("saveState === null ? null : h('div', { className: 'kbpd-save', role: 'status', 'data-kb': 'project-save' }"))
ok('what is being saved is said in the header, on every tab')
{
  // The Environment tab: each tab has its icon, and what the page tells a cloud computer on Save is only what changed.
  const line = (name) => { const i = client.indexOf('const ' + name + ' = ['); return client.slice(i, client.indexOf('\n', i)) }
  assert.equal(line('allTabs').split(', ').length - (line('allTabs').match(/kbe\([^)]*\)/g) || []).length, line('tabIcons').split(', ').length, 'one icon per tab')
  assert.ok(client.includes('if (tab === environmentTab) return h(KbWorkspaceEnvironments, { key: ws.workspaceId'))
  const ctx = {}
  vm.createContext(ctx)
  vm.runInContext(between('const kbEnvReaches = ', 'const kbEnvJson = ') + '\nthis.x = { kbEnvReaches, kbEnvComputerChange }', ctx)
  const same = (a, b, why) => assert.equal(JSON.stringify(a), JSON.stringify(b), why)
  const now = { mode: 'sleep', network: { mode: 'list', allow: ['b.com', 'a.com'] } }
  same(ctx.x.kbEnvComputerChange(now, { mode: 'sleep', network: { mode: 'list', allow: ['a.com', 'b.com'] } }), {}, 'the order of the sites is no change')
  same(ctx.x.kbEnvComputerChange(now, { mode: 'always', network: now.network }), { mode: 'always' })
  same(ctx.x.kbEnvComputerChange(now, { mode: 'sleep', network: { mode: 'public', allow: ['a.com'] } }), { network: { mode: 'public', allow: [] } })
  same(ctx.x.kbEnvComputerChange(null, null), {}, 'settings that were not read are never written')
  same([ctx.x.kbEnvReaches(null, 'a.com'), ctx.x.kbEnvReaches(now.network, 'a.com'), ctx.x.kbEnvReaches(now.network, 'c.com'), ctx.x.kbEnvReaches({ mode: 'public', allow: [] }, 'c.com'), ctx.x.kbEnvReaches({ mode: 'closed', allow: ['a.com'] }, 'a.com')], [null, true, false, true, false])
  ok('the Environment tab sits after Devices, and tells a computer only what changed')
}
for (const css of ['.kbpd-danger{', '.kbpd-save{', '.kbwsh-edit{']) assert.ok(client.includes(css), css)
ok('the styles are there')

console.log(pass + ' tests passed')
