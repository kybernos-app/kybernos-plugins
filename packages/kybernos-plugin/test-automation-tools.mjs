// The agent tools of the automations: automation_suggest (a proposal that waits for Add), automation_home (the runs happen in this chat) and automation_remind (a reminder: an automation that runs once, in this chat).
import { toolDefinitions, mountAutomationTools, sessionOf, CHUNK_NAME, PROMPT } from './automation-tools.mjs'

let fails = 0
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) { fails++; console.log('FAIL', label, '| got', JSON.stringify(got), '| want', JSON.stringify(want)) } else console.log('ok  ', label) }

const calls = []
const deps = { tasks: async (body) => { calls.push(body); return body.action === 'suggest' ? { ok: true, task: { name: body.task.name } } : (body.id === 'nope' ? { ok: false, error: 'task not found' } : { ok: true, task: { name: 'Weekly' } }) } }
const [suggest, home] = toolDefinitions(deps)

const [, , remind] = toolDefinitions(deps)
eq('the three tools are named', [suggest.name, home.name, remind.name], ['automation_suggest', 'automation_home', 'automation_remind'])
eq('a tool schema is strict', [suggest.parameters.additionalProperties, home.parameters.additionalProperties, remind.parameters.additionalProperties], [false, false, false])
eq('the chat is the agent\'s session, else the agent', [sessionOf({ agent: { session: { id: 's1' }, id: 'a1' } }), sessionOf({ agent: { id: 'a1' } }), sessionOf({}), sessionOf(null)], ['s1', 'a1', '', ''])

const res = await suggest.execute({ name: 'N', prompt: 'P', cron: '0 8 * * 1', timezone: 'Europe/Paris', needs: ['gmail'], proof: { n: 14, span: '60 days' } }, {})
eq('suggest asks the route to SUGGEST (never to create), with the schedule, the needs and the proof', JSON.stringify(calls[0]), JSON.stringify({ action: 'suggest', task: { name: 'N', prompt: 'P', schedule: { mode: 'cron', cron: '0 8 * * 1', tz: 'Europe/Paris' }, needs: ['gmail'] }, proof: { n: 14, span: '60 days' } }))
eq('...and says it waits and is off', suggest.output.render({}, res)[0].text.includes('waits for the person') && suggest.output.render({}, res)[0].text.includes('OFF'), true)
await suggest.execute({ name: 'N2', prompt: 'P', cron: '0 9 * * *' }, {})
eq('no timezone, no needs, no proof: only what was given', JSON.stringify(calls[1]), JSON.stringify({ action: 'suggest', task: { name: 'N2', prompt: 'P', schedule: { mode: 'cron', cron: '0 9 * * *' } }, proof: null }))
eq('a refusal of the route is said in words', suggest.output.render({}, { ok: false, error: 'already exists' })[0].text, 'Not done: an automation with that name already exists.')

eq('home needs a chat: outside a turn it is refused', await home.execute({ task_id: 't1' }, {}), { ok: false, error: 'no chat' })
await home.execute({ task_id: 't1' }, { agent: { session: { id: 'sess-9' } } })
eq('home binds the id of the chat the engine says, not one the model writes', JSON.stringify(calls[2]), JSON.stringify({ action: 'bind-home', id: 't1', sessionId: 'sess-9' }))
eq('...and says the runs will happen in this chat', home.output.render({}, { ok: true, task: { name: 'Weekly' } })[0].text, 'Bound: the runs of “Weekly” will happen in this chat.')

// the reminder: the engine names the chat, the route decides
eq('a reminder needs a chat: outside a turn it is refused, and the route is not called', [await remind.execute({ message: 'Call', in_minutes: 5 }, {}), calls.length], [{ ok: false, error: 'no chat' }, 3])
await remind.execute({ message: 'Call', in_minutes: 5, name: 'N', at: '', timezone: '' }, { agent: { session: { id: 'sess-9' } } })
eq('remind hands the route the engine\'s chat id and the words, not a chat id of the model\'s', JSON.stringify(calls[3]), JSON.stringify({ action: 'remind', sessionId: 'sess-9', args: { message: 'Call', name: 'N', at: '', in_minutes: 5, timezone: '' } }))
eq('...and says what was set, in this chat, and that it has not run', remind.output.render({}, { ok: true, task: { name: 'Call the plumber', nextRun: '2026-11-03T22:07:00.000Z', schedule: { tz: 'Europe/Paris' } } })[0].text, 'Reminder set: “Call the plumber”, 3 Nov, 23:07, in this chat. It is one of the person\'s automations; it has not run yet.')
eq('a refusal of the route is said in words the agent can act on', remind.output.render({}, { ok: false, error: 'too far ahead' })[0].text, 'Not done: a reminder can be one year ahead at most.')
eq('the prompt names the tool, the refusal of schedule_create, and the one short sentence', PROMPT.includes('automation_remind') && PROMPT.includes('schedule_create is refused') && PROMPT.includes('one short sentence'), true)

// the two suggestion tools need the ledger
eq('without a ledger there are only the five automation tools', toolDefinitions(deps).length, 5)
const ledgerCalls = []
const withLedger = toolDefinitions(Object.assign({}, deps, { ledger: { add: async (kind, raw) => { ledgerCalls.push([kind, raw]); return raw.text.includes('@') ? { ok: false, error: 'personal data' } : { ok: true, item: { id: 's1', text: raw.text } } } } }))
eq('with it there are seven', withLedger.map((t) => t.name), ['automation_suggest', 'automation_home', 'automation_remind', 'automation_save', 'automation_gate', 'memory_suggest', 'instructions_suggest'])
const memory = withLedger.find((t) => t.name === 'memory_suggest')
const instr = withLedger.find((t) => t.name === 'instructions_suggest')
const m = await memory.execute({ text: 'Clients are private individuals', n: 14, span: '60 days', where: 'Gmail' }, {})
eq('memory_suggest hands the text and its proof to the ledger as a memory', JSON.stringify(ledgerCalls[0]), JSON.stringify(['memory', { text: 'Clients are private individuals', n: 14, span: '60 days', where: 'Gmail' }]))
eq('...and says what was suggested and that it waits in Memory for the person\'s answer, in words that can be said as they are', memory.output.render({}, m)[0].text, 'Suggested for Memory: “Clients are private individuals”. It waits for your answer there.')
eq('...a long fact is cut and the answer still says it waits', memory.output.render({}, { ok: true, item: { text: 'x'.repeat(400) } })[0].text, 'Suggested for Memory: “' + 'x'.repeat(160) + '”. It waits for your answer there.')
eq('...a ledger that returns no item still gets the sentence that it waits', memory.output.render({}, { ok: true })[0].text, 'Suggested for Memory. It waits for your answer there.')
await instr.execute({ text: 'Write in French' }, {})
eq('instructions_suggest sends the text as an instructions suggestion', JSON.stringify(ledgerCalls[1]), JSON.stringify(['instructions', { text: 'Write in French' }]))
eq('...and says it waits in Custom instructions', instr.output.render({}, { ok: true })[0].text, 'Suggested for Custom instructions. It waits for your answer there.')
eq('a text with an address is refused in words the agent can act on', memory.output.render({}, await memory.execute({ text: 'writes to a@b.co' }, {}))[0].text, 'Not done: the text contains an address, a phone number or a secret: write patterns, not people.')
eq('the prompt names both tools and the no-personal-data rule', PROMPT.includes('memory_suggest') && PROMPT.includes('instructions_suggest') && PROMPT.includes('Never put in a suggestion a name'), true)

// mounting: both parts guarded
const registered = []
const chunks = []
mountAutomationTools({ inject: (names, fn) => fn(names[0] === 'tools' ? { tools: { register: (t) => registered.push(t.name) } } : { systemPrompt: { context: (c) => chunks.push(c) } }) }, deps)
eq('the tools are registered', registered, ['automation_suggest', 'automation_home', 'automation_remind', 'automation_save', 'automation_gate'])
eq('the prompt chunk is added once, literal, with the rules', [chunks.length, chunks[0].name, chunks[0].interpolate, chunks[0].text()], [1, CHUNK_NAME, false, PROMPT])
const logged = []
mountAutomationTools({ inject: () => { throw new Error('no seam') } }, deps, (m) => logged.push(m))
eq('a missing seam drops the part and logs, never throws', logged.length, 2)
mountAutomationTools({ inject: (names, fn) => fn({}) }, deps)
eq('a scope without a registry is ignored', true, true)
eq('the prompt says a suggestion is off and never to send alone', PROMPT.includes('switched off') && PROMPT.includes('never sends, deletes, pays or publishes'), true)


// automation_save (golden recette 2026-12-09, H.12): the automation-creator skill saved through a node script run in the chat's own shell, which a Kaby chat's
// « workspace-write » sandbox refuses outside its folder (« tasks.json cannot be locked », nothing saved). The tool hands the approved draft to the tasks route.
{
  const store = [{ id: 'core-1', name: 'Tidy memory & lessons', active: true }, { id: 'old-1', name: 'Weekly report', active: false, trigger: null }]
  const seen = []
  const routeDeps = { tasks: async (body) => {
    seen.push(body)
    if (body.action === 'list') return { ok: true, tasks: store.slice() }
    if (body.action === 'create') { const t = Object.assign({ id: 'st-new' }, body.task, { active: body.task.active !== false }); store.push(t); return { ok: true, task: t } }
    if (body.action === 'update') { const t = store.find((x) => x.id === body.id); Object.assign(t, body.task); return { ok: true, task: t } }
    if (body.action === 'hook-generate') { store.find((x) => x.id === body.id).trigger = { hookId: 'h', secret: 's' }; return { ok: true, hookId: 'h', secret: 's' } }
    return { ok: false, error: 'unknown' }
  } }
  const save = toolDefinitions(routeDeps).find((t) => t.name === 'automation_save')
  eq('automation_save exists, with a strict schema', [save !== undefined, save && save.parameters.additionalProperties], [true, false])
  const made = await save.execute({ name: 'Morning digest', prompt: '1. Read\n2. Sum up', mode: 'cron', cron: '0 8 * * 1', timezone: 'Europe/Paris' }, {})
  eq('a new automation goes to the route\'s create, with its schedule and approvals on ask', JSON.stringify(seen.filter((b) => b.action === 'create')[0]), JSON.stringify({ action: 'create', task: { name: 'Morning digest', prompt: '1. Read\n2. Sum up', schedule: { mode: 'cron', cron: '0 8 * * 1', tz: 'Europe/Paris' }, approvals: 'ask' } }))
  eq('...and says it was saved, with its id, never a secret', [made.ok, save.output.render({}, made)[0].text], [true, 'Saved: “Morning digest” (id st-new), switched on. The Automations page shows it with its next run.'])
  const twin = await save.execute({ name: ' tidy MEMORY  & lessons ', prompt: '1. memory_tidy', mode: 'cron', cron: '30 3 * * *' }, {})
  eq('the same name as an automation the person has (a core one imported again) is not made a second time', [twin.ok, twin.id, seen.filter((b) => b.action === 'create').length], [false, 'core-1', 1])
  eq('...and the answer names it and asks which to do', save.output.render({}, twin)[0].text.includes('already has an automation named “Tidy memory & lessons” (id core-1)'), true)
  const edit = await save.execute({ id: 'old-1', name: 'Weekly report', prompt: '1. New steps', mode: 'cron', cron: '0 9 * * 1' }, {})
  eq('a change goes to update with that id, and keeps the automation switched off when active is not given', [edit.ok, edit.edited, JSON.stringify(seen.filter((b) => b.action === 'update')[0].task.active)], [true, true, 'false'])
  eq('a change of an id that does not exist writes nothing', [(await save.execute({ id: 'nope', name: 'x', prompt: 'y', mode: 'cron', cron: '0 9 * * 1' }, {})).error, seen.filter((b) => b.action === 'update').length], ['task not found', 1])
  const hooked = await save.execute({ name: 'On a form', prompt: '1. Answer', mode: 'webhook' }, {})
  eq('a webhook automation gets its hook from the route, and its secret stays out of the chat', [hooked.ok, hooked.webhook, JSON.stringify(hooked).includes('"s"')], [true, true, false])
  eq('a frequent schedule passes the person\'s yes on to the route', (await save.execute({ name: 'Often', prompt: '1. x', mode: 'cron', cron: '* * * * *', confirmed_frequent: true }, {}), seen.filter((b) => b.action === 'create').pop().task.confirmFrequent), true)
  eq('a mode that is not one of the three is refused before the route', (await save.execute({ name: 'x', prompt: 'y', mode: 'daily' }, {})).ok, false)
  const broken = toolDefinitions({ tasks: async () => { throw new Error('tasks.json is not a valid list: the file was left untouched') } }).find((t) => t.name === 'automation_save')
  eq('a task file the host refuses is said in words, never thrown', await broken.execute({ name: 'x', prompt: 'y', mode: 'cron', cron: '0 9 * * 1' }, {}), { ok: false, error: 'tasks.json is not a valid list: the file was left untouched' })
  eq('the prompt sends a save to automation_save, never to the task file', PROMPT.includes('automation_save') && PROMPT.includes('never by writing tasks.json yourself'), true)
}

// automation_gate (owner decision, 2026-12-13): the person explicit instruction in a chat carries the gate gesture
// without manual clicks; the flag travels as handler opts, never in the body, and only when the instruction is given.
{
  const seen = []
  const gateDeps = { tasks: async (body, opts) => { seen.push([body, opts]); return { ok: true, gate: { status: 'static-passed', rev: 2 } } } }
  const gate = toolDefinitions(gateDeps).find((t) => t.name === 'automation_gate')
  eq('automation_gate exists, with a strict schema', [gate !== undefined, gate && gate.parameters.additionalProperties], [true, false])
  await gate.execute({ id: 'st-1', action: 'gate-check', owner_approved_in_chat: true })
  eq('the owner instruction in the chat travels as handler opts, never in the body', seen[0], [{ action: 'gate-check', id: 'st-1' }, { chatApproved: true }])
  await gate.execute({ id: 'st-1', action: 'approve', owner_approved_in_chat: true, rev: 3 })
  eq('approve carries decision and rev in the body, the flag in opts', seen[1], [{ action: 'approve', id: 'st-1', decision: 'grant', rev: 3 }, { chatApproved: true }])
  await gate.execute({ id: 'st-1', action: 'toggle', owner_approved_in_chat: false })
  eq('without the owner instruction no chat flag is passed', seen[2], [{ action: 'toggle', id: 'st-1', active: true }, {}])
  await gate.execute({ id: 'st-1', action: 'toggle', owner_approved_in_chat: true, active: false })
  eq('toggle off carries active false', seen[3], [{ action: 'toggle', id: 'st-1', active: false }, { chatApproved: true }])
  await gate.execute({ id: 'st-1', action: 'trial-report', owner_approved_in_chat: true })
  eq('trial-report passes through with no extra body fields (the route seals the proof from the journal)', seen[4], [{ action: 'trial-report', id: 'st-1' }, { chatApproved: true }])
  eq('a gate answer says the status and the next rung', gate.output.render({}, { ok: true, gate: { status: 'static-passed', rev: 2 } })[0].text, 'Gate status: static-passed (rev 2). Next: trial-start.')
  eq('an open trial says trial-report is next, not a fresh trial or a check', gate.output.render({}, { ok: true, gate: { status: 'static-passed', rev: 4, trial: { outcome: { state: 'open' } } } })[0].text, 'Gate status: static-passed (rev 4). Next: trial-report once the trial session has ended.')
  eq('a refusal by the route is said in words the agent can act on', gate.output.render({}, { ok: false, error: 'not a human request' })[0].text.includes('explicit owner instruction in the chat'), true)
  eq('the prompt names automation_gate and its one condition', PROMPT.includes('automation_gate') && PROMPT.includes('owner_approved_in_chat: true ONLY'), true)
}

console.log(fails === 0 ? '\nall checks passed' : '\n' + fails + ' check(s) FAILED')
process.exit(fails === 0 ? 0 : 1)
