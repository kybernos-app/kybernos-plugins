// Context emergency: a compaction summary that dies on 413 payload_too_large is recovered by durably shrinking
// the interior of the selected span, then the engine retries the summary.
//   node packages/kybernos-plugin/test-secours-contexte.mjs
import {
  CODE_RESUME_TROP_GRAND, GAIN_MIN, PASSES_MAX, PLANCHER, couperContenu, estDepassement, installerSecoursContexte, raboterSelection,
} from './secours-contexte.mjs'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + detail))
  if (!ok) failed += 1
}

const text = (n) => 'x'.repeat(n)

/** A session stub that honours the engine's append + surfaceOp replace protocol. */
function fakeSession(entries) {
  let seq = 0
  const events = new Map()
  const nodes = []
  const appends = []
  const session = {
    get surface() { return { nodes: [...nodes], replaceGeneration: 0 } },
    eventAt(s) { return events.get(s) },
    deriveEventMessage(event) {
      if (!event) return null
      if (event.type === 'tool/result') return event.data.message
      if (event.type === 'user/message') return event.data
      return null
    },
    append(type, data, opts) {
      const s = seq
      seq += 1
      const event = { type, seq: s, data }
      events.set(s, event)
      appends.push({ type, data, opts })
      if (opts && opts.surfaceOp && opts.surfaceOp.op === 'replace') {
        const from = nodes.indexOf(opts.surfaceOp.startSeq)
        const to = nodes.indexOf(opts.surfaceOp.endSeq)
        if (from >= 0 && to >= from) nodes.splice(from, to - from + 1, s)
        else nodes.push(s)
      } else if (opts && opts.surfaceOp === 'append') {
        nodes.push(s)
      } else if (opts === undefined && (type === 'user/message' || type === 'tool/result' || type === 'assistant/message')) {
        nodes.push(s)
      }
      return event
    },
  }
  for (const entry of entries) {
    if (entry.kind === 'tool') {
      session.append('tool/result', {
        turn: 1, step: 1,
        message: { role: 'tool', content: [{ type: 'text', text: entry.size === undefined ? text(4000) : text(entry.size) }], toolCallId: 'c' + seq, source: { kind: 'tool', callId: 'c' + seq } },
      })
    } else if (entry.kind === 'user') {
      session.append('user/message', { role: 'user', content: [{ type: 'text', text: text(entry.size === undefined ? 4000 : entry.size) }], source: { kind: 'user' } })
    } else {
      session.append('assistant/message', { turn: 1, step: 1, message: { role: 'assistant', content: [] }, stream: [] })
    }
  }
  return { session, nodes, appends, events }
}

console.log('the 413 family is recognised, other failures are not')
{
  check('the canonical code', estDepassement({ code: 'CONTEXT_WINDOW_EXCEEDED' }) === true)
  check('the provider text alone', estDepassement({ message: '413 "payload_too_large"' }) === true)
  check('a wrapped failure code', estDepassement({ failure: { code: 'CONTEXT_WINDOW_EXCEEDED' } }) === true)
  check('the 0.4 preflight code', CODE_RESUME_TROP_GRAND === 'COMPACTION_SUMMARY_TOO_LARGE'
    && estDepassement({ code: 'COMPACTION_SUMMARY_TOO_LARGE' }) === true)
  check('the 0.4 preflight code when wrapped', estDepassement({ failure: { code: 'COMPACTION_SUMMARY_TOO_LARGE' } }) === true)
  check('the 0.4 preflight failure with its context-window message', estDepassement({
    code: 'COMPACTION_SUMMARY_TOO_LARGE',
    message: 'summarization input of about 3000 tokens leaves fewer than 16384 output tokens in the 65536-token context window of openai-codex/gpt-6.3-astra',
  }) === true)
  check('another failure is left to the engine', estDepassement({ code: 'RATE_LIMIT', message: '429' }) === false)
  check('nothing at all', estDepassement(null) === false)
}

console.log('the cut keeps each block head and says what it removed')
{
  const content = [{ type: 'text', text: text(1000) }, { type: 'text', text: 'short' }]
  const cut = couperContenu(content, 300)
  const first = cut[0].text
  check('the first block is shorter than before', first.length < 1000)
  check('it still starts with the original head', first.startsWith('x'.repeat(60)))
  check('it carries the removal marker', /characters removed/.test(first))
  check('a block under its share is untouched', cut[1].text === 'short')
  check('a content already within budget is returned as is', couperContenu([{ type: 'text', text: 'ok' }], 100)[0].text === 'ok')
}

console.log('a real span is shrunk in place, boundaries untouched')
{
  const f = fakeSession([{ kind: 'user' }, { kind: 'tool', size: 20000 }, { kind: 'tool', size: 30000 }, { kind: 'user' }])
  const before = [...f.nodes]
  const seqs = [...before]
  const n = raboterSelection(f.session, seqs)
  check('two interior messages were replaced', n === 2, String(n))
  check('the surface keeps its length', f.session.surface.nodes.length === before.length)
  check('the first boundary seq is still there', f.session.surface.nodes[0] === before[0])
  check('the last boundary seq is still there', f.session.surface.nodes[before.length - 1] === before[before.length - 1])
  const prunes = f.appends.filter((a) => a.type === 'compaction/prune')
  check('every replacement is preceded by its shadow price', prunes.length === 2)
  check('the shadow price names the exact replaced seq', prunes[0].data.shadowedRange.start === before[1] && prunes[0].data.shadowedRange.end === before[1])
  check('the shadow price is a positive token count', prunes[0].data.shadowedTokenCount > 0)
  const repl = f.appends.filter((a) => a.opts && a.opts.surfaceOp && a.opts.surfaceOp.op === 'replace')
  check('the replacement cites its source event', repl[0].opts.sourceEventSeqs[0] === before[1])
  const shrunk = f.session.deriveEventMessage(f.events.get(f.session.surface.nodes[1]))
  check('the replacement content is about half the original', shrunk.content[0].text.length < 20000 && shrunk.content[0].text.length > 50)
}

console.log('no progress is reported as no progress (the seam must never loop)')
{
  const f = fakeSession([{ kind: 'user' }, { kind: 'tool', size: PLANCHER - 1 }, { kind: 'user' }])
  check('a span under the floor is left alone', raboterSelection(f.session, [...f.nodes]) === 0)
  const g = fakeSession([{ kind: 'user' }, { kind: 'tool' }])
  check('a span too short to keep its boundaries is left alone', raboterSelection(g.session, [...g.nodes]) === 0)
}

// 2026-12-26: one chat was shortened 1,276 times in eight minutes and grew to 1 GB, which killed the app twice. The note a cut leaves behind put the text back above the floor.
console.log('a summary that keeps failing never makes the chat grow without end')
{
  const listeners = {}
  const lines = []
  installerSecoursContexte({ on: (name, fn) => { listeners[name] = fn } }, { log: (line) => lines.push(line) })
  const refused = () => Object.assign(new Error('summarization input leaves fewer than 16384 output tokens'), { code: 'COMPACTION_SUMMARY_TOO_LARGE' })
  const seqsOf = (f) => [...f.session.surface.nodes]
  const sizes = (f) => seqsOf(f).slice(1, -1).map((s) => f.session.deriveEventMessage(f.events.get(s)).content.reduce((n, b) => n + b.text.length, 0))
  /** The engine's own loop: it asks again as long as the listener answers true. */
  const drive = (f, error = refused(), limit = 300) => {
    let passes = 0
    while (passes < limit && listeners['compaction/summary-error']({ session: f.session, sourceEventSeqs: seqsOf(f), error }, () => false) === true) passes += 1
    return passes
  }
  const f = fakeSession([{ kind: 'user' }, { kind: 'tool', size: 5000 }, { kind: 'user', size: 13000 }, { kind: 'tool', size: 700 }, { kind: 'user' }])
  const start = f.appends.length
  const error = refused()
  const passes = drive(f, error)
  check('it stops by itself', passes > 0 && passes <= PASSES_MAX, String(passes))
  check('every message ends near the floor, its note included', sizes(f).every((n) => n * (1 - GAIN_MIN) <= PLANCHER), sizes(f).join(','))
  const written = f.appends.slice(start).filter((a) => a.opts).reduce((n, a) => n + (a.data.message || a.data).content[0].text.length, 0)
  check('all the passes together write less than the chat held', written < 18700 * 1.2, String(written))
  check('one note per message, with the whole count', seqsOf(f).slice(1, -1).every((s) => (f.session.deriveEventMessage(f.events.get(s)).content[0].text.match(/characters removed/g) || []).length === 1)
    && f.session.deriveEventMessage(f.events.get(seqsOf(f)[1])).content[0].text.includes('[… ' + (5000 - (sizes(f)[0] - f.session.deriveEventMessage(f.events.get(seqsOf(f)[1])).content[0].text.match(/\n\[….*$/)[0].length)) + ' characters'))
  check('the person is told what happened and what to do', /too long/i.test(error.message) && /new chat/i.test(error.message), error.message)
  check('the failure is still recognised, its own words kept', estDepassement(error) && /fewer than 16384/.test(error.message) && error.code === 'COMPACTION_SUMMARY_TOO_LARGE')
  check('the log says it once', lines.filter((l) => /gave up/.test(l)).length === 1, lines.length + ' lines')
  const before = f.appends.length
  listeners['session/event'](f.session, { type: 'compaction/end' })
  check('a later compaction finds nothing more to cut and writes nothing', drive(f) === 0 && f.appends.length === before)

  const huge = fakeSession([{ kind: 'user' }, { kind: 'tool', size: PLANCHER * 2 ** (PASSES_MAX + 3) }, { kind: 'user' }])
  check('the passes in a row are bounded even while each one helps', drive(huge) === PASSES_MAX)
  check('and stay bounded until that compaction ends', drive(huge) === 0)
  listeners['session/event'](huge.session, { type: 'compaction/end' })
  check('the next compaction may shorten again', drive(huge) > 0)

  const many = fakeSession([{ kind: 'user' }, { kind: 'user' }, { kind: 'user' }])
  many.events.get(many.nodes[1]).data.content = Array.from({ length: 40 }, () => ({ type: 'text', text: text(100) }))
  const seen = many.appends.length
  check('a cut that makes nothing shorter is no progress', drive(many) === 0 && many.appends.length === seen)
}

console.log('the listener recovers a 413 summary and delegates anything else')
{
  let listener = null
  const ctx = { on: (name, fn) => { if (name === 'compaction/summary-error') listener = fn } }
  const armed = installerSecoursContexte(ctx)
  check('the listener is armed', armed.installed === true && typeof listener === 'function')
  const f = fakeSession([{ kind: 'user' }, { kind: 'tool', size: 20000 }, { kind: 'user' }])
  const payload = { session: f.session, sourceEventSeqs: [...f.nodes], error: { code: 'CONTEXT_WINDOW_EXCEEDED' } }
  let nextCalled = 0
  const got = listener(payload, () => { nextCalled += 1; return 'next' })
  check('a 413 is answered with a durable change and a retry', got === true && nextCalled === 0)
  const f4 = fakeSession([{ kind: 'user' }, { kind: 'tool', size: 20000 }, { kind: 'user' }])
  let next4 = 0
  const got4 = listener({
    session: f4.session,
    sourceEventSeqs: [...f4.nodes],
    error: {
      code: 'COMPACTION_SUMMARY_TOO_LARGE',
      message: 'summarization input leaves fewer than 16384 output tokens in the 65536-token context window',
    },
  }, () => { next4 += 1; return 'next' })
  check('the 0.4 summary-too-large failure is shrunk and retried', got4 === true && next4 === 0
    && f4.appends.some((a) => a.type === 'compaction/prune'))
  let next2 = 0
  const other = listener({ session: f.session, sourceEventSeqs: [...f.nodes], error: { code: 'RATE_LIMIT' } }, () => { next2 += 1; return 'next' })
  check('another failure goes to the engine unchanged', other === 'next' && next2 === 1)
  let next3 = 0
  const tiny = fakeSession([{ kind: 'user' }, { kind: 'user' }])
  const none = listener({ session: tiny.session, sourceEventSeqs: [...tiny.nodes], error: { code: 'CONTEXT_WINDOW_EXCEEDED' } }, () => { next3 += 1; return 'next' })
  check('nothing left to cut goes to the engine unchanged', none === 'next' && next3 === 1)
  const aborted = listener({ session: f.session, sourceEventSeqs: [...f.nodes], error: { code: 'CONTEXT_WINDOW_EXCEEDED' }, signal: { aborted: true } }, () => 'next')
  check('a cancelled compaction is never touched', aborted === 'next')
}

console.log('a context without the event API does not break the boot')
{
  const none = installerSecoursContexte({})
  check('absent ctx.on is reported, not thrown', none.installed === false && typeof none.reason === 'string')
  const thrown = installerSecoursContexte({ on: () => { throw new Error('nope') } })
  check('a throwing registration is caught', thrown.installed === false)
}

if (failed > 0) {
  console.log('\n' + failed + ' check(s) failed')
  process.exit(1)
}
console.log('\nall checks passed')
