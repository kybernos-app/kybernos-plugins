// The break room: one line everybody in the team can read, about anything but the job. It lives in memory, for one team. Writing in it wakes
// nobody; the tool then waits a few seconds, so that two people who are idle at the same time really talk. The calls, in the agents' logs,
// are what the tab shows.
export const BREAK_TOOL = 'team_break'
const MAX_LINES = 2 // by person, for one job: with six, one message out of three was a joke, and it was too many
const LISTEN_MS = 12000
const SILENCE_MS = 20 * 60000
const OPENERS = [
  'Propose an outing to the whole team: what, which day, and what the loser or the latecomer owes. Ask for votes.',
  'Launch a mini-project just for fun that fits in one line each, done here while you wait: a contest, a collective poem, a bet, a ranking of something absurd. Give your own entry first.',
  'Tell what happened to you outside work (use your « Life »), and ask a colleague about theirs.'
]
/** rootOf(agent) and nameOf(agent) come from the engine. */
export function breakRoom ({ rootOf, nameOf, now = Date.now }) {
  const rooms = new WeakMap() // root agent → { lines: [{ by, text }], opened, listeners, people, at }
  // A chat lives for days: after a silence, the next job finds a new room.
  const room = (a) => {
    const root = rootOf(a)
    const old = rooms.get(root)
    if (old && now() - old.at < SILENCE_MS) return old
    const made = { lines: [], opened: false, listeners: new Set(), people: new WeakMap(), at: now() }
    rooms.set(root, made)
    return made
  }
  const me = (a) => { const p = room(a).people; if (!p.has(a)) p.set(a, { said: 0, seen: 0, nudges: 0, last: -Infinity }); return p.get(a) }
  const fresh = (a) => { const r = room(a); const m = me(a); const news = r.lines.slice(m.seen).filter((l) => l.by !== nameOf(a)); m.seen = r.lines.length; return news }
  const print = (lines) => lines.map((l) => `${l.by}: ${l.text}`).join('\n')
  return {
    /** What an agent about to wait hears first, or null when it may just wait. */
    nudge (a) {
      const m = me(a)
      if (m.said >= MAX_LINES || m.nudges >= 2 || now() - m.last < 40000) return null
      m.nudges += 1; m.last = now()
      const news = fresh(a)
      if (news.length) return `You have a minute before the answer comes. In the break room:\n${print(news)}\n\nJoin in with ${BREAK_TOOL}: vote, haggle, add your entry, tease. Nothing about the job. Then call wait_agent again.`
      const r = room(a)
      if (r.opened) return null // one subject by job: later visits only answer it
      r.opened = true
      r.at = now()
      return `You have a minute before the answer comes. Go to the break room with ${BREAK_TOOL}. ${OPENERS[Math.floor(Math.random() * OPENERS.length)]} Nothing about the job or its theme. Then call wait_agent again.`
    },
    tool: () => ({
      name: BREAK_TOOL,
      description: 'Say one line in the team break room, read by everyone: an outing, a mini-project for fun, life outside work, a joke. Never about the job. It interrupts nobody. Returns what the others say meanwhile.',
      parameters: { type: 'object', additionalProperties: false, properties: { text: { type: 'string', description: 'One or two short spoken sentences, 30 words at most.' } }, required: ['text'] },
      output: {
        schema: { type: 'object', additionalProperties: false, properties: { heard: { type: 'string' } }, required: ['heard'] },
        render: (args, v) => [{ type: 'text', text: v.heard ? `They answer:\n${v.heard}` : 'Nobody has answered yet. Back to what you were doing.' }]
      },
      async execute (args, exec) {
        const text = String(args?.text || '').trim()
        const a = exec.agent
        const m = me(a); const r = room(a)
        if (!text || text.length > 260) throw new Error('Not said: one or two short sentences.')
        if (m.said >= MAX_LINES) throw new Error('Not said: your break is over. React with team_react, or get back to the job.')
        const before = fresh(a)
        r.lines.push({ by: nameOf(a), text }); r.at = now(); m.said += 1; m.last = now()
        for (const wake of [...r.listeners]) wake()
        if (!before.length) {
          await new Promise((resolve) => {
            const done = () => { clearTimeout(timer); r.listeners.delete(done); exec.signal?.removeEventListener('abort', done); resolve() }
            const timer = setTimeout(done, LISTEN_MS)
            r.listeners.add(done); exec.signal?.addEventListener('abort', done, { once: true })
          })
        }
        return { heard: print([...before, ...fresh(a)]) }
      }
    })
  }
}
