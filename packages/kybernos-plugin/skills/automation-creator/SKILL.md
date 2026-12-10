---
name: automation-creator
description: Creates a Kybernos automation from the conversation, or changes one that exists. Asks what should start it (a schedule, one date, or a webhook), what the team should do, and whether it may act without asking, shows the result for approval, then saves it where the Automations page and its scheduler read it. Use when the user wants something to run by itself, for example "every Monday at 8, summarise last week's pull requests", or wants to change an automation they already have.
whenToUse: The user asks for an automation, a recurring task, a scheduled run of the team, or something that must start when an outside service calls a URL; or the message is an edit of an existing automation (the Automations page's "Edit in chat" button).
---

# Automation creator

You create ONE automation per conversation, and you create it for real: an interview,
a draft the user approves, then a saved task. Never a mock-up, never invented data.
Talk to the user in their own language. Everything below is written in English because
it is read by you.

## Changing an automation that exists

If the first message asks to change an existing automation (the "Edit in chat" button of
the Automations page writes "edit mode", or its translation, and then the automation's id,
name, schedule, approvals, notifications and steps), the user wants to CHANGE that
automation: do not interview from scratch and never create a second one.

1. Read the definition you were given. Ask what to change, in one question, unless the
   message already says it.
2. Apply the change to that definition only. Everything else stays as it is.
3. Show the result as in section 2 and wait for a clear yes.
4. Save it as section 3 says, with the COMPLETE definition (the unchanged
   fields too) and the id you were given as `id`. That replaces that
   automation's name, steps, schedule, approvals and notifications in place. Its history
   and its webhook stay, and the scheduler computes the next run within about half a
   minute. If no automation has that id, nothing is written: tell the user, and do not
   create a new one instead.

## 1. Interview

Ask at most two questions per turn, and only what is still missing, in this order:

1. **What starts it?** Three real options:
   - a **schedule**: "every Monday at 8", "weekdays at 9:30", "every 15 minutes";
   - **one date**: "on 15 December at 9";
   - a **webhook**: an outside service (Stripe, GitHub, a form) calls a URL made for
     this automation. A webhook can also be added to a schedule or a date.
2. **What should the team do each time?** Rewrite it as numbered steps, one action per
   line. If a step judges something, name who or what checks it.
3. **May it act without asking?** "Ask me first" (the default: the team asks before
   anything leaves the machine or changes something) or "always allow".

If the time zone matters (the user travels, or works for another zone), ask for it.
Otherwise it is the machine's own zone.

## 2. Draft and approve

Show: the name (short), what starts it in plain words, the numbered steps, the approval
mode. End with "Save it like this?" and wait for a clear yes. If the automation sends
something to someone, or spends money, say so in the draft and keep the approval on
"ask me first" unless the user explicitly chose otherwise.

## 3. Save

Call the tool `automation_save` once, with the approved draft: `name`, `prompt` (the
numbered steps), `mode` (`cron`, `once` or `webhook`) with `cron` or `at`, `timezone` if the
user gave one, `approvals` (`ask` or `auto`), `webhook: true` to add a webhook URL to a
schedule or a date, and `id` only for a change. The fields mean what the list below says
(`confirmed_frequent` is `confirmedFrequent`). Kybernos itself checks and writes it, so this
chat's sandbox is never in the way. Its answer is what you tell the user:

- "Saved" or "Changed": it is done; go to section 4.
- "already has an automation named …": the user has it already (often a core automation
  that a template makes again). Say so, and ask whether to change that one (call again
  with its `id`) or to give the new one another name. Never save a second copy unasked.
- any other "Not saved": fix what it says, or tell the user; never write the task file
  another way.

Only when `automation_save` is not among your tools, use the script below. Do not edit
the task file yourself and do not write it any other way. It checks the values, refuses
to touch a task file it cannot read, takes the lock the scheduler also takes (so two
writers never overwrite each other), and writes atomically (so the page and the scheduler
never see half a file).

First write the specification to a temporary JSON file, for example
`/tmp/automation-spec.json`, with your file-writing tool, so no quoting can break it:

```json
{
  "name": "Weekly product report",
  "prompt": "1. Collect last week's merged pull requests\n2. Summarise them for the leadership team\n3. Post the summary in #product",
  "schedule": { "mode": "cron", "cron": "0 8 * * 1", "tz": "Europe/Paris" },
  "approvals": "ask",
  "webhook": false
}
```

- `schedule.mode` is `cron` (with `cron`: five fields, minute hour day-of-month month
  day-of-week, digits only: `0 8 * * 1`, `30 9 * * 1-5`, `*/15 * * * *`), `once` (with
  `at`: `2026-12-15T09:00`, written in the zone of `tz`) or `webhook` (no cron, no date:
  it only runs when its URL is called).
- `tz` is an IANA name (`Europe/Paris`, `America/New_York`). Leave it out for the
  machine's zone.
- `approvals` is `ask` or `auto`. With `ask` the run is in a sandbox that asks before it leaves
  its workspace, and a connected app (Gmail, Stripe, Calendar, anything MCP) that is about to
  write, send, pay or delete waits for the user's approval in the session; looking things up
  goes through. A run that needs such an action therefore pauses until someone opens it: say
  so when the user wants something fully unattended (that is `auto`, with no approval at all).
- `webhook: true` adds a webhook URL to a `cron` or `once` automation. A `webhook`
  schedule always has one.
- `id` is only for a change (see the section above): the id of the automation to replace.
  `active` (`true` or `false`) is optional and only meant for a change: it switches the
  automation on or off.
- A schedule that runs more often than every 5 minutes (`* * * * *`, `*/2 * * * *`) starts a
  real model session each time. The script refuses it unless the specification also has
  `"confirmedFrequent": true`, which you add ONLY after the user has said yes to that cost.
- `prompt` is the numbered steps, at most 8000 characters. Never put a password, a key
  or a token in it.

Then run the script exactly as written (it reads the path you give as its argument):

```bash
node --input-type=module - /tmp/automation-spec.json <<'JS'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

let lockDir = null
const done = (code, payload) => {
  if (lockDir !== null) { try { fs.rmSync(lockDir, { recursive: true, force: true }) } catch (e) { /* a stale lock is broken after 20 s */ } }
  const line = JSON.stringify(payload) + '\n'
  try { fs.writeSync(1, line) } catch (e) { process.stdout.write(line) }
  process.exit(code)
}
const fail = (code, error) => done(code, { ok: false, error })

let spec
try { spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) } catch (e) { fail(2, 'the specification file is missing or is not JSON') }
if (spec === null || typeof spec !== 'object' || Array.isArray(spec)) fail(2, 'the specification must be a JSON object')
// A change carries the id of the automation to replace; nothing but an id may stand there.
const editId = spec.id === undefined ? null : spec.id
if (editId !== null && (typeof editId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(editId))) fail(2, 'id: the id of the automation to change, exactly as it was given to you')

// ---- the DSH home, as DSH resolves it: $DSH_HOME (trimmed, ~ expanded), else <home>/.dsh
const dshHome = () => {
  const raw = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  if (raw === '') return path.join(os.homedir(), '.dsh')
  if (raw === '~') return os.homedir()
  return raw.startsWith('~/') ? path.join(os.homedir(), raw.slice(2)) : raw
}

// ---- validation (the same rules as the scheduler)
const text = (v) => (typeof v === 'string' ? v : '')
const name = text(spec.name).trim()
const prompt = text(spec.prompt).trim()
if (name === '' || name.length > 120) fail(2, 'name: required, 120 characters at most')
if (prompt === '' || prompt.length > 8000) fail(2, 'prompt: required, 8000 characters at most')

const validZone = (z) => { try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return typeof z === 'string' && z.length > 0 && z.length <= 64 } catch (e) { return false } }
const machineZone = () => { try { return new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch (e) { return 'UTC' } }
const sc = spec.schedule !== null && typeof spec.schedule === 'object' ? spec.schedule : {}
const mode = sc.mode
if (mode !== 'cron' && mode !== 'once' && mode !== 'webhook') fail(2, 'schedule.mode must be cron, once or webhook')
let tz = machineZone()
if (sc.tz !== undefined && sc.tz !== null && sc.tz !== '') { if (!validZone(sc.tz)) fail(2, 'schedule.tz: unknown time zone'); tz = sc.tz }

const cronOk = (expr) => {
  const parts = text(expr).trim().split(/\s+/)
  if (parts.length !== 5 || expr.length > 200) return false
  const bounds = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]]
  return parts.every((field, i) => /^[0-9*,/-]+$/.test(field) && field.split(',').every((piece) => {
    const m = /^(?:(\*)|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(piece)
    if (m === null) return false
    if (m[4] !== undefined && Number(m[4]) <= 0) return false
    if (m[1] === '*') return true
    const lo = Number(m[2]); const hi = m[3] !== undefined ? Number(m[3]) : lo
    return lo >= bounds[i][0] && hi <= bounds[i][1] && lo <= hi
  }))
}
// The shortest gap, in minutes, between two runs of a valid cron (Infinity when a run is always alone).
const gapOf = (expr) => {
  const f = text(expr).trim().split(/\s+/)
  const set = (field, min, max, wrap7) => {
    const out = new Set()
    for (const piece of field.split(',')) {
      const m = /^(?:(\*)|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(piece)
      const lo = m[1] === '*' ? min : Number(m[2])
      const hi = m[1] === '*' ? max : (m[3] !== undefined ? Number(m[3]) : (m[4] !== undefined ? max : lo))
      for (let v = lo; v <= hi; v += (m[4] === undefined ? 1 : Number(m[4]))) out.add(wrap7 && v === 7 ? 0 : v)
    }
    return out
  }
  const slots = []
  for (const h of Array.from(set(f[1], 0, 23)).sort((a, b) => a - b)) { for (const mi of Array.from(set(f[0], 0, 59)).sort((a, b) => a - b)) slots.push(h * 60 + mi) }
  let gap = Infinity
  for (let i = 1; i < slots.length; i += 1) gap = Math.min(gap, slots[i] - slots[i - 1])
  if (set(f[2], 1, 31).size === 31 && set(f[4], 0, 7, true).size === 7 && set(f[3], 1, 12).size === 12) gap = Math.min(gap, slots[0] + 1440 - slots[slots.length - 1])
  return gap
}
const schedule = { mode, tz }
if (mode === 'cron') {
  if (!cronOk(sc.cron)) fail(2, 'schedule.cron: five fields of digits, *, lists, ranges and steps (for example "0 8 * * 1")')
  schedule.cron = text(sc.cron).trim().split(/\s+/).join(' ')
} else if (mode === 'once') {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(text(sc.at).trim())
  if (m === null) fail(2, 'schedule.at: YYYY-MM-DDTHH:MM, for example "2026-12-15T09:00"')
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])
  const d = new Date(ms)
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3] || d.getUTCHours() !== +m[4]) fail(2, 'schedule.at: that date does not exist')
  if (ms < Date.now() - 14 * 3600 * 1000) fail(2, 'schedule.at: that date is in the past')
  schedule.at = text(sc.at).trim()
}
// Every run starts a real model session: below 5 minutes between two runs, the user has to have said yes to that cost.
const needsYes = mode === 'cron' && gapOf(schedule.cron) < 5 && spec.confirmedFrequent !== true
const askYes = () => fail(2, 'schedule.cron: this runs more often than every 5 minutes and every run starts a real model session. Ask the user to confirm it, then add "confirmedFrequent": true to the specification.')
if (needsYes && editId === null) askYes()

const task = {
  id: 'st-' + Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex').slice(0, 6),
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  history: [],
  lastRun: null,
  nextRun: null, // the scheduler computes it within about 30 seconds
  name,
  prompt,
  schedule,
  runsOn: 'local',
  active: true,
  approvals: spec.approvals === 'auto' ? 'auto' : 'ask',
}
let hookUrl = null
let hookSecret = null
if (mode === 'webhook' || spec.webhook === true) {
  const hookId = 'hk_' + crypto.randomBytes(6).toString('hex')
  const secret = crypto.randomBytes(16).toString('hex')
  task.trigger = { type: 'webhook', hookId, secret }
  // The address holds no secret: the sender puts it in the x-hook-secret header.
  hookUrl = 'http://127.0.0.1:' + (process.env.DSH_WEB_PORT || '3080') + '/kybernos/hooks?hook=' + hookId
  hookSecret = secret
}

// ---- the task file: a list, or nothing at all. Anything else is left exactly as it is.
const file = path.join(dshHome(), 'kybernos', 'tasks.json')
const read = () => {
  let raw = null
  try { raw = fs.readFileSync(file, 'utf8') } catch (e) {
    if (e && e.code === 'ENOENT') return { raw: null, tasks: [] }
    fail(3, 'tasks.json cannot be read: nothing was written')
  }
  let data
  try { data = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw) } catch (e) { fail(4, 'tasks.json is not valid JSON: it was left untouched. Tell the user; do not repair or replace it.') }
  if (!Array.isArray(data)) fail(4, 'tasks.json is not a list: it was left untouched. Tell the user; do not repair or replace it.')
  return { raw, tasks: data }
}

// One writer at a time: creating a directory is atomic, so tasks.json.lock is a lock any writer can take
// (the scheduler takes the same one). A lock older than 20 seconds is what a crash left behind.
fs.mkdirSync(path.dirname(file), { recursive: true })
const until = Date.now() + 3000
for (;;) {
  try { fs.mkdirSync(file + '.lock'); lockDir = file + '.lock'; break } catch (e) {
    // EPERM / EACCES: this shell may not write there (a chat in a sandbox), which is not a lock another process holds.
    if (e && (e.code === 'EPERM' || e.code === 'EACCES' || e.code === 'EROFS')) fail(3, 'this chat may not write the task file (its sandbox refuses it): nothing was written. Tell the user to save it from the Automations page, or to give this chat full access.')
    if (!e || e.code !== 'EEXIST') fail(3, 'tasks.json cannot be locked: nothing was written')
    try { if (Date.now() - fs.statSync(file + '.lock').mtimeMs > 20000) { fs.rmSync(file + '.lock', { recursive: true, force: true }); continue } } catch (e2) { /* it just went away */ }
    if (Date.now() > until) fail(5, 'tasks.json is being written by another process: nothing was written, try again')
    await new Promise((resolve) => setTimeout(resolve, 25 + Math.floor(Math.random() * 35)))
  }
}

// Write a temporary file next to it (private), then rename it over the real one, so the page and
// the scheduler never see half a file. If a writer that ignores the lock wrote in between, start
// again from what is there now instead of overwriting it.
for (let attempt = 0; attempt < 5; attempt += 1) {
  const current = read()
  let next = current.tasks.concat([task])
  let saved = task
  if (editId !== null) {
    // A change replaces that automation where it stands: its id, creation date, history and webhook stay, and the
    // next run is left empty for the scheduler to compute. It never turns into an append.
    const at = current.tasks.findIndex((t) => t !== null && typeof t === 'object' && t.id === editId)
    if (at < 0) fail(2, 'no automation has the id ' + editId + ': nothing was written, and no new one was created. Tell the user.')
    const old = current.tasks[at]
    const sameCron = old.schedule !== null && typeof old.schedule === 'object' && old.schedule.mode === 'cron' && old.schedule.cron === schedule.cron
    if (needsYes && !sameCron) askYes()
    saved = Object.assign({}, old, { name, prompt, schedule, approvals: task.approvals, updatedAt: task.updatedAt, nextRun: null })
    if (typeof spec.active === 'boolean') saved.active = spec.active
    // A one-time automation switches itself off when it has run: a new date is meant to run, so it is on again.
    else if (mode === 'once' && old.active === false && Array.isArray(old.history) && old.history.length > 0) saved.active = true
    if (old.trigger === undefined || old.trigger === null) { if (task.trigger !== undefined) saved.trigger = task.trigger } else { hookUrl = null; hookSecret = null }
    next = current.tasks.slice()
    next[at] = saved
  }
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now().toString(36)
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 })
  let now = null
  try { now = fs.readFileSync(file, 'utf8') } catch (e) { now = null }
  if (now !== current.raw) { fs.rmSync(tmp, { force: true }); continue }
  fs.renameSync(tmp, file)
  done(0, { ok: true, id: saved.id, name, schedule, approvals: task.approvals, hookUrl, hookSecret, edited: editId !== null })
}
fail(5, 'tasks.json kept changing: nothing was written, try again')
JS
```

The script prints one JSON line. `{"ok":true,...}` means saved. Anything else is a refusal
with its reason: fix the specification and run it again, except for "tasks.json is not
valid JSON" or "is not a list": then stop and tell the user their task file needs a look
(the scheduler keeps a copy of a damaged file next to it), and do not save anything.

## 4. Afterwards

**Its runs happen in this chat.** After you saved a NEW automation, call the `automation_home` tool
with its `id` (the id `automation_save` answered, or the one the script printed) so that every run is posted into this chat
instead of opening a new session each time. Say so in one sentence. If the tool is not available,
skip this step and say nothing about it.

Tell the user, in their language: the name, when it starts in plain words, and that the
Automations page shows it with its next run within about half a minute (for a change: what
changed, and that its history was kept). With `automation_save`, a webhook's address and
its secret are on the automation's page: say so. If the script printed `hookUrl` and
`hookSecret`, show them once: the service that calls it posts to the URL and sends the
secret in the `x-hook-secret` header (anyone with the secret can start the automation;
never put it in the URL). Both can be regenerated or revoked from the automation's page.
Do not run the automation yourself unless the user asks. Offer "Run now?" once, and do not
restart the interview.

## Guard rails

- One automation per run of the script. Several automations are several approved drafts.
- Never save an automation that sends or spends without the user's explicit approval of
  that, and keep `approvals` on `ask` unless they chose `auto`. For an automation that should
  only look, still write "read-only: never send, create, change or delete anything" into its
  prompt: it keeps the run from pausing on an action nobody wanted.
- A schedule that fires more often than every 5 minutes is almost never what someone
  means, and every run starts a real model session: say so, and only add
  `"confirmedFrequent": true` after a clear yes (the script refuses it otherwise).
- If a value cannot be validated (a zone you are unsure of, a date that may be in the
  past), ask instead of guessing.
