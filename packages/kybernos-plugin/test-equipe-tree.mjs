#!/usr/bin/env node
/** Lot 3 (docs/lot-2026-12-13/RAPPORT.md): the right panel merges « Team » and the native
 *  « Subagents » list into one tree — a single counter, a kyber as a collapsible node (never a
 *  section), nested delegations under the agent that spawned them, every agent openable.
 *
 *  1. always: the pure tree block between its markers, played on a catalog shaped like the
 *     wireframe (one team, one nested team, one standalone agent, one external entry, one cycle);
 *  2. at source level: the section label, the open address, the CSS that hides the native list
 *     only while the merged tree renders.
 *
 *  Usage: node packages/kybernos-plugin/test-equipe-tree.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(join(here, 'client.js'), 'utf8')

const m = /\/\/ <equipe-tree:begin>[^\n]*\n([\s\S]*?)\/\/ <equipe-tree:end>/.exec(src)
assert.ok(m !== null, 'the pure equipe tree block exists')
const { kbEquipeModel, kbEquipeDuration } = new Function(m[1] + '\nreturn { kbEquipeModel, kbEquipeDuration }')()
ok('the pure tree block is extracted between its markers')

// ── A catalog shaped like the report's wireframe ──────────────────────────────
// root ─┬─ [recette-golden-v3] Cadrage…        done
//       ├─ [recette-golden-v3] web2            running
//       ├─ [recette-golden-v3] exc             idle, with its own catalog:
//       │     ├─ [recette-golden-v3-exc] apps  done
//       │     └─ [recette-golden-v3-exc] web   idle
//       ├─ Check lines (no kyber)              running, standalone
//       └─ external citizen                    external, no children
//   plus a cycle back to root under web2 (must be visited once, never drawn twice).
const NOW = Date.parse('2026-12-13T03:00:00Z')
const pv = (extra) => ({ projectionValues: extra })
const byId = {
  root: pv({
    subagentCatalog: [
      { id: 'e1', label: '[recette-golden-v3] Cadrage', name: 'recette-golden-v3-cadrage', mode: 'continuable' },
      { id: 'e2', label: '[recette-golden-v3] web2', name: 'recette-golden-v3-web2', mode: 'continuable' },
      { id: 'e3', label: '[recette-golden-v3] recette-golden-v3-exc', name: 'recette-golden-v3-exc', mode: 'continuable' },
      { id: 'e4', label: 'Check lines', name: 'check', mode: 'continuable' },
      { id: 'e5', label: 'Outside citizen', name: 'citizen', mode: 'external' },
    ],
  }),
  e1: pv({ subagentTiming: { lastTurnCompleted: true }, modelSelection: { lastUsed: { model: 'muse-ember-1.1' } } }),
  e2: pv({
    subagentTiming: { active: { since: '2026-12-13T02:56:25Z' } },
    modelSelection: { lastUsed: { model: 'muse-ember-1.1' } },
    subagentCatalog: [{ id: 'root', label: '[loop] back to root', name: 'loop-back', mode: 'continuable' }],
  }),
  e3: pv({
    subagentTiming: {},
    modelSelection: { modelId: 'muse-ember-1.1' },
    subagentCatalog: [
      { id: 'e3a', label: '[recette-golden-v3-exc] apps', name: 'recette-golden-v3-exc-apps', mode: 'continuable' },
      { id: 'e3b', label: '[recette-golden-v3-exc] web', name: 'recette-golden-v3-exc-web', mode: 'continuable' },
    ],
  }),
  e3a: pv({ subagentTiming: { lastTurnCompleted: true }, modelSelection: { lastUsed: { model: 'muse-ember-1.1' } } }),
  e3b: pv({ subagentTiming: {} }),
  e4: pv({ subagentTiming: { active: { since: '2026-12-13T02:59:30Z' } } }),
  e5: pv({ subagentTiming: { lastTurnCompleted: true } }),
}
const word = (key) => ({ running: 'Running', done: 'Done', idle: 'Idle', external: 'External' })[key]
const tree = kbEquipeModel(byId, 'root', word, NOW)

// 1. one counter: every agent once, running counted once
{
  assert.equal(tree.total, 7, 'total counts each agent once (the cycle back to root adds none)')
  assert.equal(tree.running, 2, 'web2 and the standalone check are running')
  assert.equal(tree.done, 2, 'Cadrage and apps are done (the external citizen keeps its own status key)')
  const ids = []
  const collect = (nodes) => { for (const n of nodes) { if (n.kind === 'team') collect(n.agents); else { ids.push(n.id); collect(n.children) } } }
  collect(tree.items)
  assert.deepEqual([...ids].sort(), ['e1', 'e2', 'e3', 'e3a', 'e3b', 'e4', 'e5'], 'each agent appears exactly once in the tree')
  ok('one counter: 7 agents, each drawn once (cycle-safe), 2 running')
}

// 2. the team is a node with subtree counts and one model, the nested delegation nests under its agent
{
  const team = tree.items.find((n) => n.kind === 'team' && n.kyber === 'recette-golden-v3')
  assert.ok(team !== undefined, 'the kyber is a team node')
  assert.deepEqual(team.agents.map((a) => a.id), ['e1', 'e2', 'e3'], 'the three direct members, in catalog order')
  assert.equal(team.total, 5, 'team total includes the nested delegation subtree (3 direct + 2 nested)')
  assert.equal(team.done, 2, 'Cadrage and apps are done')
  assert.equal(team.running, 1, 'needles: only web2 runs inside the team')
  assert.equal(team.model, 'muse-ember-1.1', 'one model for the team node')
  const exc = team.agents.find((a) => a.id === 'e3')
  assert.equal(exc.total, 3, 'exc counts itself plus its two children (the wireframe’s 1/3 shape)')
  assert.equal(exc.done, 1, 'apps is done')
  const nested = exc.children.find((n) => n.kind === 'team')
  assert.ok(nested !== undefined && nested.kyber === 'recette-golden-v3-exc', 'the nested crew is its own team node under exc')
  assert.deepEqual(nested.agents.map((a) => a.id), ['e3a', 'e3b'])
  ok('a kyber is a collapsible node: subtree counts, one model, nested delegation under its agent')
}

// 3. statuses, roles and the standalone row
{
  const team = tree.items.find((n) => n.kind === 'team')
  const [cadrage, web2] = team.agents
  assert.equal(cadrage.role, 'Cadrage', 'the « [kyber] » prefix is stripped from the role')
  assert.equal(cadrage.statusKey, 'done')
  assert.equal(web2.statusKey, 'running')
  assert.equal(web2.elapsedMs, 215000, 'a running agent carries its elapsed time (02:56:25 → 03:00:00)')
  const alone = tree.items.find((n) => n.kind === 'agent' && n.id === 'e4')
  assert.ok(alone !== undefined, 'an entry without a kyber stays a standalone agent, outside any team')
  assert.equal(alone.role, 'Check lines')
  const ext = tree.items.find((n) => n.kind === 'agent' && n.id === 'e5')
  assert.equal(ext.statusKey, 'external', 'an external entry keeps its own status even when its timing says done')
  assert.deepEqual(ext.children, [], 'an external entry never nests children')
  ok('statuses read done / running / idle / external; standalone and external agents keep their place')
}

// 4. durations and degenerate catalogs
{
  assert.equal(kbEquipeDuration(45000), '45s')
  assert.equal(kbEquipeDuration(215000), '3m 35s')
  assert.equal(kbEquipeDuration(3720000), '1h 02m')
  assert.equal(kbEquipeDuration(2 * 86400000 + 3 * 3600000), '2d 3h')
  assert.deepEqual(kbEquipeModel(null, 'root', word, NOW), { items: [], total: 0, running: 0, done: 0 }, 'no store: empty tree, nothing drawn')
  assert.deepEqual(kbEquipeModel({ root: pv({ subagentCatalog: 'nope' }) }, 'root', word, NOW).total, 0, 'a malformed catalog: empty tree')
  assert.deepEqual(kbEquipeModel({ root: pv({ subagentCatalog: { entries: [] } }) }, 'root', word, NOW).total, 0, 'the object form with no entries: empty tree')
  ok('durations compact as the native list draws them; absent or malformed catalogs draw nothing')
}

// 5. source level: one section, one open address, the native list hidden only while ours renders
{
  assert.match(src, /id: 'kybernos-equipe', order: 15, label: \(\) => kbe\('Subagents', 'Sous-agents'\)/, 'the merged section is labelled Subagents (id and order kept: saved panel state survives)')
  assert.match(src, /uiWorkspaceSvc\.openSession\(\{ parentSessionId: node\.parentId, childSessionId: node\.id, mode: node\.mode \}\)/, 'each agent opens through the native address object')
  assert.match(src, /catch \(e\) \{ uiWorkspaceSvc\.openSession\(node\.id\) \}/, 'the string session id is the fallback')
  assert.match(src, /\[data-session-panel\]:has\(\[data-session-panel-section="kybernos-equipe"\] \[data-kb="equipe"\]\) > \[data-session-panel-section="subagents"\]\{display:none!important\}/, 'the native section is hidden only in a panel where the merged tree renders')
  assert.match(src, /className: 'kbeq-glyph', 'data-st': node\.statusKey/, 'the status glyph carries its state for the dark-readable colors')
  ok('the section is « Subagents », agents open natively, the duplicate native list is hidden only while the merge renders')
}

console.log('\n' + pass + ' checks passed')
