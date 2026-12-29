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
const { kbEquipeModel, kbEquipeDuration, kbEquipeIdsOf, kbEquipeSubGroups, kbEquipeSections } = new Function(m[1] + '\nreturn { kbEquipeModel, kbEquipeDuration, kbEquipeIdsOf, kbEquipeSubGroups, kbEquipeSections }')()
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
  assert.deepEqual(kbEquipeModel(null, 'root', word, NOW), { items: [], total: 0, running: 0, done: 0, interrupted: 0, error: 0 }, 'no store: empty tree, nothing drawn')
  assert.deepEqual(kbEquipeModel({ root: pv({ subagentCatalog: 'nope' }) }, 'root', word, NOW).total, 0, 'a malformed catalog: empty tree')
  assert.deepEqual(kbEquipeModel({ root: pv({ subagentCatalog: { entries: [] } }) }, 'root', word, NOW).total, 0, 'the object form with no entries: empty tree')
  ok('durations compact as the native list draws them; absent or malformed catalogs draw nothing')
}

// 5. the minute pulse: an open durable turn is « interrupted » only once a newer pulse says the worker is gone
{
  const p = (extra) => ({ projectionValues: extra })
  const store = {
    root: p({ subagentCatalog: [
      { id: 'dead', label: 'worker dead', name: 'dead', mode: 'continuable' },
      { id: 'alive', label: 'worker alive', name: 'alive', mode: 'continuable' },
      { id: 'fresh', label: 'worker fresh', name: 'fresh', mode: 'continuable' },
      { id: 'gone', label: 'worker gone', name: 'gone', mode: 'continuable' },
      { id: 'rowonly', label: 'worker row only', name: 'rowonly', mode: 'continuable' },
      { id: 'err', label: 'worker err', name: 'err', mode: 'continuable' },
    ] }),
    // killed by a restart: last event 50 min ago, pulse newer than it says absent
    dead: p({ subagentTiming: { active: { since: NOW - 3600000, through: NOW - 3000000 } } }),
    alive: p({ subagentTiming: { active: { since: NOW - 120000, through: NOW - 20000 } } }),
    // the pulse predates the turn's last event: it cannot say the worker is gone yet
    fresh: p({ subagentTiming: { active: { since: NOW - 5000, through: NOW - 2000 } } }),
    gone: p({ subagentTiming: { active: { since: NOW - 60000, through: NOW - 40000 } } }),
    rowonly: p({ subagentTiming: {} }),
    err: p({ subagentTiming: { lastTurnCompleted: false, lastTurnEndedAt: NOW - 60000 } }),
  }
  store.rowonly.running = true
  const pulse = { byId: { dead: { state: 'absent', at: NOW - 10000 }, alive: { state: 'running', at: NOW - 10000 }, fresh: { state: 'absent', at: NOW - 10000 }, err: { state: 'idle', at: NOW - 10000 } } }
  const t = kbEquipeModel(store, 'root', (k) => k, NOW, pulse)
  const agentOf = (id) => {
    const find = (nodes) => { for (const n of nodes) { if (n.kind === 'team') { const f = find(n.agents); if (f !== null) return f } else { if (n.id === id) return n; const f = find(n.children); if (f !== null) return f } } return null }
    return find(t.items)
  }
  assert.equal(agentOf('dead').statusKey, 'interrupted', 'open turn + newer pulse saying absent = interrupted (the restart orphan)')
  assert.equal(agentOf('alive').statusKey, 'running', 'the pulse still sees it running')
  assert.equal(agentOf('fresh').statusKey, 'idle', 'an old pulse neither declares a new turn interrupted nor proves activity')
  assert.equal(agentOf('gone').statusKey, 'idle', 'a durable open turn alone is not proof of current activity')
  assert.equal(agentOf('rowonly').statusKey, 'running', 'the live session row saying running is a positive signal')
  assert.equal(agentOf('err').statusKey, 'error', 'a last closed turn that did not complete reads error')
  assert.equal(t.running, 2)
  assert.equal(t.interrupted, 1)
  assert.equal(t.error, 1)
  assert.deepEqual(kbEquipeIdsOf(store, 'root').sort(), ['alive', 'dead', 'err', 'fresh', 'gone', 'rowonly'], 'the pulse asks about every agent in the tree, once')
  ok('a minute pulse turns a dead open turn into interrupted; running, error and old-host readings stay honest')
}

// 6. source level: one section, one open address, the native list hidden only while ours renders
{
  assert.match(src, /id: 'kybernos-equipe', order: 15, label: \(\) => kbe\('Subagents', 'Sous-agents'\)/, 'the merged section is labelled Subagents (id and order kept: saved panel state survives)')
  assert.match(src, /uiWorkspaceSvc\.openSession\(\{ parentSessionId: node\.parentId, childSessionId: node\.id, mode: node\.mode \}\)/, 'each agent opens through the native address object')
  assert.match(src, /catch \(e\) \{ uiWorkspaceSvc\.openSession\(node\.id\) \}/, 'the string session id is the fallback')
  assert.match(src, /\[data-session-panel\]:has\(\[data-session-panel-section="kybernos-equipe"\] \[data-kb="equipe"\]\) > \[data-session-panel-section="subagents"\],/, 'the native section is hidden when the merged tree renders')
  assert.match(src, /\[data-session-panel\]:has\(\[data-session-panel-section="kybernos-session-teams"\] \[data-kb="session-teams"\]\) > \[data-session-panel-section="subagents"\]\{display:none!important\}/, 'the native section is also hidden when only labelled teams render (no [data-kb="equipe"], the Subagents section renders nothing)')
  assert.match(src, /className: 'kbeq-glyph', 'data-st': node\.statusKey/, 'the status glyph carries its state for the dark-readable colors')
  assert.match(src, /setInterval\(beat, 60000\)/, 'the panel polls its agents every 60 s')
  assert.match(src, /fetch\('\/kybernos\/subagents-pulse\?ids='/, 'the poll asks the host live registry route')
  assert.match(src, /fetch\('\/kybernos\/subagent-relaunch', \{ method: 'POST'/, 'an interrupted continuable agent offers a relaunch')
  assert.match(src, /'data-kb': 'subagents-interrupted'/, 'interrupted agents get their own pinned block')
  assert.match(src, /'data-kb': 'subagents-inactive'/, 'idle/external agents and partial teams get their own inactive block')
  assert.match(src, /'data-kb': 'subagents-errors'/, 'failed agents get their own folded block')
  assert.match(src, /else if \(!orphanIdSet\.has\(n\.id\)\) out\.push\(\.\.\.drawAgent\(n, mode, teamId\)\)/, 'a pinned orphan is not drawn a second time under its parent')
ok('the section is « Subagents », agents open natively, the duplicate native list is hidden only while the merge renders')
}

// 7. standalone subagents: only truly done agents enter Completed; everything else stays visible without inflating its count
{
  const p = (extra) => ({ projectionValues: extra })
  const store = {
    root: p({ subagentCatalog: [
      { id: 'dead', label: 'dead', name: 'dead', mode: 'continuable' },
      { id: 'err', label: 'err', name: 'err', mode: 'continuable' },
      { id: 'idle', label: 'idle', name: 'idle', mode: 'continuable' },
      { id: 'ext', label: 'ext', name: 'ext', mode: 'external' },
      { id: 'ok', label: 'ok', name: 'ok', mode: 'continuable' },
      { id: 'run', label: 'run', name: 'run', mode: 'continuable' },
      { id: 'team-a', label: '[crew] work', name: 'crew-work', mode: 'continuable' },
      { id: 'part1', label: 'part1', name: 'mygroup-part1', mode: 'continuable' },
      { id: 'part2', label: 'part2', name: 'mygroup-part2', mode: 'continuable' },
    ] }),
    dead: p({ subagentTiming: { active: { since: NOW - 3600000, through: NOW - 3000000 } } }),
    err: p({ subagentTiming: { lastTurnCompleted: false, lastTurnEndedAt: NOW - 60000 } }),
    idle: p({ subagentTiming: {} }),
    ext: p({ subagentTiming: { lastTurnCompleted: true } }),
    ok: p({
      subagentTiming: { lastTurnCompleted: true },
      subagentCatalog: [{ id: 'okkid', label: 'workerok', name: 'workerok', mode: 'continuable' }],
    }),
    okkid: p({ subagentTiming: { active: { since: NOW - 3600000, through: NOW - 3000000 } } }),
    run: p({ subagentTiming: { active: { since: NOW - 120000, through: NOW - 20000 } } }),
    'team-a': p({ subagentTiming: { lastTurnCompleted: true } }),
    part1: p({ subagentTiming: { lastTurnCompleted: true } }),
    part2: p({ subagentTiming: {} }),
  }
  const pulse = { byId: { dead: { state: 'absent', at: NOW - 10000 }, okkid: { state: 'absent', at: NOW - 10000 }, run: { state: 'running', at: NOW - 10000 }, err: { state: 'idle', at: NOW - 10000 }, idle: { state: 'idle', at: NOW - 10000 } } }
  const t = kbEquipeModel(store, 'root', (k) => k, NOW, pulse)
  const g = kbEquipeSubGroups(t.items)
  const inactifs = g.inactiveSubs.map((n) => (n.kind === 'team' ? 'team:' + n.kyber : n.id))
  assert.deepEqual(g.runSubs.map((n) => n.id), ['run'], 'the running standalone agent is the only live one')
  assert.deepEqual(g.doneSubs.map((n) => n.id), ['ok'], 'only a done standalone agent enters Completed (not interrupted, error, idle, external or a partial team)')
  assert.equal(g.doneCount, 1, 'the displayed completed counter counts only truly completed agents')
  assert.deepEqual(g.orphans.map((n) => n.id).sort(), ['dead', 'okkid'], 'interrupted agents (the top-level one and the done agent’s child) are pinned as orphans, never counted as done')
  assert.deepEqual([...g.orphanIds].sort(), ['dead', 'okkid'], 'the pinned orphan ids let the renderer skip them under their parent (no duplicate)')
  assert.deepEqual(g.errorSubs.map((n) => n.id), ['err'], 'failed agents have a block of their own, folded like Completed')
  assert.equal(g.errorCount, 1)
  assert.deepEqual(inactifs, ['idle', 'ext', 'team:mygroup'], 'idle, external and partially done unlabelled teams stay visible in the inactive list')
  ok('standalone interrupted / error / idle / external and partial unlabelled teams are all rendered once, never inflating Completed')
  const onlyTeams = kbEquipeModel({
    root: p({ subagentCatalog: [{ id: 'ta', label: '[crew] work', name: 'crew-work', mode: 'continuable' }] }),
    ta: p({ subagentTiming: { lastTurnCompleted: true } }),
  }, 'root', (k) => k, NOW)
  const onlyTeamsParts = kbEquipeSections(onlyTeams.items, [{ id: 'crew' }])
  assert.deepEqual(onlyTeamsParts.teams.map((n) => n.kyber), ['crew'], 'a labelled team alone still renders in the Teams section')
  assert.deepEqual(onlyTeamsParts.standalone, [], 'a labelled team alone leaves the Subagents section empty (no [data-kb="equipe"] mount)')
  ok('only labelled teams: the Teams section renders, the merged Subagents section has no standalone item')
}

{
  const late = { ...byId.e1.projectionValues.subagentTiming, lastTurnEndedAt: NOW - 1000 }
  const current = kbEquipeModel({ ...byId, e1: pv({ subagentTiming: late }) }, 'root', word, NOW, { byId: {
    e1: { state: 'running', at: NOW - 2000 }, e2: { state: 'running', at: NOW - 120000 },
  } })
  assert.equal(current.running, 0, 'neither stale pulses nor pulses preceding completion keep spinners alive')
  const other = { kind: 'team', labelled: true, kyber: 'completed', running: 0, agents: [] }
  const rows = kbEquipeSections([other, ...tree.items], ['idle', 'recette-golden-v3', 'recette-golden-v3-exc', 'completed'].map(id => ({ id })))
  assert.deepEqual(rows.teams.map(t => t.kyber), ['recette-golden-v3', 'completed'])
  assert.deepEqual(rows.standalone.map(n => n.id), ['e4', 'e5'])
  assert.deepEqual(rows.unused.map(t => t.id), ['idle'])
  assert.match(src, /id: 'kybernos-session-teams', order: 16/)
  assert.match(src, /kbSessionConnectorBadges\(node.id, props.useSessions\)/)
  assert.match(src, /drawFlow\(node.children\)/)
  ok('independent section order, observed branches, badges, unused teams and stale pulse handling')
}
console.log('\n' + pass + ' checks passed')
