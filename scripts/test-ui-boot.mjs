#!/usr/bin/env node
// Boot guard for ideas.js readAsks: runs the real extracted function with the source's actual initial ASKSEEN in a fresh VM context.
//   node scripts/test-ui-boot.mjs
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = 'packages/kybernos-db/screens/ideas.js'
const src = readFileSync(join(ROOT, SOURCE), 'utf8')
const fnSrc = /async function readAsks\(\) \{[^\n]*\}/.exec(src)?.[0]
const declSrc = /let ASKED = \[\], ASKSEEN = ('[^']*');/.exec(src)?.[0]
const initialSeen = /let ASKED = \[\], ASKSEEN = ('[^']*');/.exec(src)?.[1]
let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ok  ' : '  FAIL ') + name + (ok || detail === undefined ? '' : '  - ' + String(detail)))
  if (!ok) failed += 1
}
check('real readAsks function extracted from ideas.js', typeof fnSrc === 'string' && fnSrc.length > 80)
check('real initial ASKSEEN declaration extracted and is []', declSrc !== undefined && initialSeen === "'[]'", declSrc)
if (typeof fnSrc !== 'string' || declSrc === undefined) process.exit(1)

const ask = (id, extra = {}) => ({ id, key: id, db: 'fixture', objects: ['ticket'], ...extra })

function makeCtx() {
  const ctx = {
    DB: 'fixture',
    APP: { side: [['ticket']] },
    APPS: { pos: {} },
    S: { app: 'pos', page: 'doc', dt: '' },
    DT: {},
    items: [],
    ok: true,
    draws: 0,
    typingFlag: false,
    requests: 0,
    thread1: async (method, path) => { ctx.requests += 1; return { ok: ctx.ok, items: ctx.items } },
    typing: () => ctx.typingFlag,
    draw: () => { ctx.draws += 1 },
  }
  runInNewContext(`${declSrc}\n${fnSrc}\nthis.__api={readAsks,seen:()=>ASKSEEN,asked:()=>ASKED,setSeen:v=>{ASKSEEN=v}};`, ctx)
  ctx.api = ctx.__api
  return ctx
}
const readyDoc = (ctx) => { ctx.S = { app: 'pos', page: 'doc', dt: 'Ticket' }; ctx.DT = { Ticket: {} } }
const ids = (list) => Array.from(list, (x) => x.id).join(',')

// 1. Known-empty baseline on an otherwise valid document page: actual initial ASKSEEN='[]' must avoid a no-op draw.
{
  const ctx = makeCtx(); readyDoc(ctx); ctx.items = []
  await ctx.api.readAsks()
  check('initial empty on valid document draws zero times', ctx.draws === 0, `draws=${ctx.draws}`)
  check('initial empty keeps ASKSEEN as [] and ASKED empty', ctx.api.seen() === '[]' && ctx.api.asked().length === 0)
}

// 2. Meaningful early asks arriving while boot has no document type: stored, but no premature draw.
{
  const ctx = makeCtx()
  ctx.items = [ask('a'), { id: 'other-db', db: 'other', objects: ['ticket'] }, { id: 'unrelated', db: 'fixture', objects: ['note'] }]
  await ctx.api.readAsks()
  check('meaningful early asks during boot store only the matching item', ids(ctx.api.asked()) === 'a', ids(ctx.api.asked()))
  check('early asks during boot do not draw before DT[S.dt] exists', ctx.draws === 0, `draws=${ctx.draws}`)
  check('early asks update ASKSEEN so the next poll is not a second change', ctx.api.seen() === JSON.stringify([ask('a')]))

  // After boot owns the document type, the unchanged list is a no-op and a changed list draws once.
  readyDoc(ctx)
  await ctx.api.readAsks()
  check('subsequent identical poll after early asks does not redraw', ctx.draws === 0, `draws=${ctx.draws}`)
  ctx.items = [ask('a'), ask('b')]
  await ctx.api.readAsks()
  check('valid document redraws once for a real approval update', ctx.draws === 1 && ids(ctx.api.asked()) === 'a,b', `draws=${ctx.draws} asked=${ids(ctx.api.asked())}`)
  await ctx.api.readAsks()
  check('subsequent identical poll on valid document is a no-op', ctx.draws === 1, `draws=${ctx.draws}`)

  // answerAsk resets ASKSEEN='' before reading again: the resolved list must clear ASKED and redraw once.
  ctx.api.setSeen(''); ctx.items = []
  await ctx.api.readAsks()
  check('reset poll after an answer clears ASKED and redraws once', ctx.draws === 2 && ctx.api.asked().length === 0 && ctx.api.seen() === '[]', `draws=${ctx.draws} asked=${ctx.api.asked().length} seen=${ctx.api.seen()}`)
  await ctx.api.readAsks()
  check('poll after the reset poll is a no-op', ctx.draws === 2, `draws=${ctx.draws}`)
}

// 3. Non-document pages draw without needing a table; unrelated databases are ignored.
{
  const ctx = makeCtx(); ctx.S = { app: 'pos', page: 'home', dt: '' }; ctx.DT = {}
  ctx.items = [ask('a'), { id: 'other-db', db: 'other', objects: ['ticket'] }]
  await ctx.api.readAsks()
  check('non-document page draws once on changed approvals', ctx.draws === 1 && ids(ctx.api.asked()) === 'a', `draws=${ctx.draws} asked=${ids(ctx.api.asked())}`)
}

// 4. Typing still suppresses the draw while storing the update; a later change after typing ends draws.
{
  const ctx = makeCtx(); readyDoc(ctx); ctx.typingFlag = true; ctx.items = [ask('a')]
  await ctx.api.readAsks()
  check('typing suppresses the draw but stores the approval update', ctx.draws === 0 && ids(ctx.api.asked()) === 'a' && ctx.api.seen() === JSON.stringify([ask('a')]), `draws=${ctx.draws} asked=${ids(ctx.api.asked())}`)
  ctx.typingFlag = false; ctx.items = [ask('a'), ask('b')]
  await ctx.api.readAsks()
  check('after typing ends a real change draws once', ctx.draws === 1 && ids(ctx.api.asked()) === 'a,b', `draws=${ctx.draws} asked=${ids(ctx.api.asked())}`)
}

console.log(`ui boot guard: ${failed ? 'FAILED' : 'all checks passed'} (${failed} failed)`)
process.exit(failed ? 1 : 0)
