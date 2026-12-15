#!/usr/bin/env node
/** The minute pulse of the Subagents panel (V13-A5, 2026-12-15): the host answers the live state of the agents the
 *  panel shows, and can relaunch an interrupted continuable child through the engine's own `subagents.prompt`.
 *
 *  1. pure: one id's live state comes from the Agent registry (running / idle) or the resident Session (idle), else absent;
 *  2. pure: the id list of the query is bounded, trimmed and deduplicated; states tolerate absent or throwing services;
 *  3. source: the two routes are mounted (GET pulse, POST relaunch guarded like the other writes, same engine prompt);
 *  4. source: the client polls the pulse every 60 s and asks the relaunch route only for an interrupted continuable agent.
 *
 *  Usage: node packages/kybernos-plugin/test-subagent-pulse.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { subagentLiveState, subagentPulseIds, subagentPulseStates } from './subagent-pulse.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const host = readFileSync(join(here, 'index.js'), 'utf8')
const client = readFileSync(join(here, 'client.js'), 'utf8')

// 1. one id's state
{
  assert.equal(subagentLiveState({ status: 'running' }, null), 'running')
  assert.equal(subagentLiveState({ status: 'idle' }, { id: 'x' }), 'idle', 'an idle agent is alive, not running')
  assert.equal(subagentLiveState(undefined, { id: 'x' }), 'idle', 'a resident session with no agent is alive, not working')
  assert.equal(subagentLiveState(undefined, undefined), 'absent', 'nothing live here: absent (orphan when the durable turn is still open)')
  assert.equal(subagentLiveState(null, null), 'absent')
  console.log('  ✓ live state reads the agent registry first, a resident session second, absent otherwise')
}

// 2. ids and state map
{
  assert.deepEqual(subagentPulseIds(' a , b,a,,c '), ['a', 'b', 'c'], 'trimmed, deduplicated, empty parts dropped')
  assert.deepEqual(subagentPulseIds(''), [])
  assert.deepEqual(subagentPulseIds(null), [])
  assert.deepEqual(subagentPulseIds('a'.repeat(201)), [], 'an over-long id is not asked about')
  assert.deepEqual(subagentPulseIds(Array.from({ length: 81 }, (_, i) => 's' + i).join(',')), [], 'more than 80 ids is refused as a whole')
  assert.equal(subagentPulseIds(Array.from({ length: 80 }, (_, i) => 's' + i).join(',')).length, 80)

  const services = { agents: { get: (id) => id === 'run' ? { status: 'running' } : id === 'idle' ? { status: 'idle' } : undefined }, sessions: { get: (id) => id === 'resident' ? { id } : undefined } }
  assert.deepEqual(subagentPulseStates(services.agents, services.sessions, ['run', 'idle', 'resident', 'dead']), { run: 'running', idle: 'idle', resident: 'idle', dead: 'absent' })
  assert.deepEqual(subagentPulseStates(null, null, ['dead']), { dead: 'absent' }, 'absent services read absent, never throw')
  assert.deepEqual(subagentPulseStates({ get: () => { throw new Error('gone') } }, { get: () => { throw new Error('gone') } }, ['x']), { x: 'absent' }, 'a throwing lookup reads absent')
  console.log('  ✓ bounded ids; states from the host registries, absent services read absent')
}

// 3. the host routes
{
  assert.match(host, /path: '\/kybernos\/subagents-pulse'/, 'the GET pulse route is mounted')
  assert.match(host, /subagentPulseStates\(ctx\.get\('agents'\), ctx\.get\('sessions'\), ids\)/, 'the pulse reads the live Agent registry on the host, never the browser state')
  assert.match(host, /sendJson\(res, 200, \{ ok: true, at: Date\.now\(\), states \}\)/, 'the pulse answers with its own reading time and the states')
  assert.match(host, /path: '\/kybernos\/subagent-relaunch'/, 'the relaunch route is mounted')
  const relaunch = host.slice(host.indexOf("path: '/kybernos/subagent-relaunch'"), host.indexOf('kybernos: route subagent relaunch'))
  assert.match(relaunch, /if \(sameOriginStrict\(req\) === false\)/, 'relaunch has the strict Origin check of the other writes')
  assert.match(relaunch, /if \(writeRefused\(req, res\)\) return/, 'relaunch needs the signed session like the other writes')
  assert.match(relaunch, /sas\.listDescendants\(parentId\)/, 'the child must be found in the chat’s subagent catalog')
  assert.match(relaunch, /row\.mode !== 'continuable'/, 'only a continuable child can be resumed')
  assert.match(relaunch, /sas\.prompt\(\{ requestId: randomUUID\(\), childSessionId: childId, delivery: 'queue'/, 'relaunch resumes through the engine’s own subagent prompt')
  console.log('  ✓ pulse route reads the live registry; relaunch is guarded and resumes a continuable child natively')
}

// 4. the client side
{
  assert.match(client, /setInterval\(beat, 60000\)/, 'the panel pulses every 60 s')
  assert.match(client, /fetch\('\/kybernos\/subagents-pulse\?ids='/, 'the pulse is the host route, with the ids it asks about')
  assert.match(client, /if \(node\.statusKey !== 'interrupted' \|\| node\.mode !== 'continuable'\) return null/, 'the Relaunch button is offered only for an interrupted continuable agent')
  assert.match(client, /fetch\('\/kybernos\/subagent-relaunch', \{ method: 'POST'/, 'the button calls the guarded relaunch route')
  assert.match(client, /if \(pulse === 'absent' \|\| pulse === 'idle'\)/, 'a live pulse saying absent/idle marks an open durable turn')
  assert.match(client, /pulseAt >= through/, 'only a pulse newer than the turn’s last event can mark it interrupted')
  console.log('  ✓ client: 60 s beat, orphan reading requires a newer pulse, relaunch only on interrupted continuable agents')
}

console.log('\nsubagent-pulse — all pass')
