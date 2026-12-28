// « Try on past requests »: an AI agent answers again what it was really asked, next to what was answered then. Nothing is sent: the answer is one bounded call to
// the agent's own model, without any tool, so it cannot write, send, buy or start anything, whatever a request says. It is told so, and says what it would look up.
//
// Pure: events and texts in, requests and prompts out. The host (index.js) finds the conversations and makes the call.

export const ASKED = 5
const QUESTION_MIN = 12
const TEXT_MAX = 4000
const PER_CHAT = 2
const BEFORE = 6
const PROMPT_MAX = 24000
const LESSONS_MAX = 8000

const wordsOf = (content) => (Array.isArray(content) ? content : []).filter((b) => b !== null && typeof b === 'object' && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n').trim()
/** What the lead wrote, without the two sentences the engine puts around it. */
const taskOf = (content) => (Array.isArray(content) ? content : []).filter((b, i, all) => !(all.length > 1 && ((i === 0 && /^Agent \S+ sent a message:\s*$/.test(b?.text)) || (i === all.length - 1 && /^Your final answer is delivered automatically/.test(b?.text)))))
const cut = (s, max) => (s.length <= max ? s : s.slice(0, max - 1) + '…')

/**
 * What was asked in a conversation and what was answered: `[{ at, question, answer, before: [{ role, text }] }]`, oldest first. The answer is what was said after the last
 * action. `member`: the conversation of a member of a team, whose requests come from its lead; else only what a person wrote counts.
 */
export const requestsOf = (events, { member = false } = {}) => {
  const out = []
  const said = []
  let now = null
  const close = () => {
    if (now !== null && now.answer !== '') {
      const text = cut(now.answer, TEXT_MAX)
      if (now.question.length >= QUESTION_MIN) out.push({ at: now.at, question: cut(now.question, TEXT_MAX), answer: text, before: said.slice(-BEFORE) })
      said.push({ role: 'user', text: cut(now.question, TEXT_MAX) }, { role: 'assistant', text })
    }
    now = null
  }
  for (const e of Array.isArray(events) ? events : []) {
    if (e === null || typeof e !== 'object') continue
    const data = e.data !== null && typeof e.data === 'object' ? e.data : {}
    if (e.type === 'user/message') {
      const from = data.source !== null && typeof data.source === 'object' ? data.source : {}
      if (from.kind !== 'user' && !(member && from.kind === 'agent-message')) continue
      const question = wordsOf(from.kind === 'user' ? data.content : taskOf(data.content))
      // An answer without a word was cut short by what the person added: it is all one request.
      if (now !== null && now.answer === '') { now.question = (now.question + '\n' + question).trim(); continue }
      close()
      if (question !== '') now = { at: Number.isFinite(e.time) ? e.time : 0, question, answer: '', fresh: true }
    } else if (now !== null && typeof e.type === 'string' && e.type.startsWith('tool/')) now.fresh = true
    else if (now !== null && e.type === 'assistant/message') {
      const text = wordsOf(data.message?.content)
      if (text !== '') { now.answer = now.fresh ? text : now.answer + '\n\n' + text; now.fresh = false }
    }
  }
  close()
  return out
}

/** The requests of a trial, from those of several conversations: the latest first, two of one conversation at most, never the same question twice. */
export const pick = (chats, max = ASKED) => {
  const seen = new Set()
  const all = chats.flatMap((list) => list.toReversed().filter((x) => { const k = x.question.toLowerCase().replace(/\s+/g, ' '); return !seen.has(k) && seen.add(k) }).slice(0, PER_CHAT))
  return all.sort((a, b) => b.at - a.at).slice(0, max)
}

/** Who the agent is, for this one call. `team` as the seam of the teams gives it, `role` one of its roles, `lessons` their texts. */
export const trialSystem = (team, role, lessons) => {
  const out = ['You are « ' + (team.roles.length > 1 ? role.id + ' » of the team « ' + team.name : team.name) + ' », an AI agent.']
  if (team.mission !== '') out.push('Mission: ' + cut(String(team.mission), 2000))
  if (role.prompt.trim() !== '') out.push('Your instructions:\n' + cut(role.prompt.trim(), PROMPT_MAX))
  let left = LESSONS_MAX
  // The latest lessons matter most: the ones that do not fit are the oldest.
  const kept = lessons.toReversed().filter((l) => (left -= l.length) > 0).toReversed()
  if (kept.length > 0) out.push('What you have learned, to follow:\n' + kept.map((l) => '- ' + l).join('\n'))
  out.push('This is a trial: you answer again a request from the past. You have no tool here and nothing is sent. Write only the answer you would give, in the language of the request. When you would first have to look something up or do something, say in one short sentence what you would do, and never invent its result.')
  return out.join('\n\n')
}

/** The words of the call: what was said before in that conversation, then the request. */
export const trialPrompt = ({ before, question }) => (before.length === 0 ? question : 'Earlier in this conversation:\n' + before.map((m) => (m.role === 'user' ? 'They: ' : 'You: ') + m.text).join('\n') + '\n\nThe request to answer now:\n' + question)
