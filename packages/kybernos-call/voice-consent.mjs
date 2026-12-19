// kybernos-call: a spoken « yes » (owner, 2026-12-19: « a spoken yes is enough for a message, a call or an appointment; a payment, a deletion or a password always needs the screen »).
//
// Two pure questions, no model in either:
//   mayBeSpoken(question)  may this approval be given by voice at all? A short list of what may; everything else is the screen's, a tool nobody thought of included.
//   heard(words)           what the person's own words are: 'yes', 'no' or 'unclear'. The WHOLE sentence has to be a yes: « yes but change the time » is not one.
// The words come from the speech service's transcript of the PERSON's turn, never from what the speech agent says the person said.

import { readFileSync } from 'node:fs'

/** Accents, case and punctuation out, « I'm » and « l'agenda » in two words. */
const fold = (v) => String(v ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const set = (words) => new Set(words.split('|'))

/** What people say, in every language heard: data, next to this module. Without it nothing spoken is a yes (the screen answers), and « stop » still stops. */
const WORDS = (() => {
  let raw = {}
  try { raw = JSON.parse(readFileSync(new URL('./voice-words.json', import.meta.url), 'utf8')) } catch (e) { /* the screen then */ }
  const list = (v) => (Array.isArray(v) ? v.filter((w) => typeof w === 'string' && w !== '') : [])
  return { yes: list(raw.yes), no: list(raw.no), stop: ['stop', ...list(raw.stop)], polite: list(raw.polite).filter((w) => /^[a-z ]+$/.test(w)) }
})()
const YES = new Set(WORDS.yes)
const NO = new Set(WORDS.no)
const STOP = new Set(WORDS.stop)

/** Said around a yes or a no, and changing neither: « oui, s'il te plaît », « yes Kaby ». */
const POLITE = WORDS.polite.length > 0 ? new RegExp('\\b(?:' + WORDS.polite.join('|') + ')\\b', 'g') : /^(?!)/g

/** True when `text` is made of the sentences of `known` and nothing else (« oui oui », « oui vas y », « ok send it »). */
const madeOf = (text, known) => {
  const words = text.split(' ')
  let at = 0
  while (at < words.length) {
    let n = Math.min(5, words.length - at)
    while (n > 0 && !known.has(words.slice(at, at + n).join(' '))) n -= 1
    if (n === 0) return false
    at += n
  }
  return true
}

export const heard = (words) => {
  const text = fold(words).replace(POLITE, ' ').replace(/\s+/g, ' ').trim()
  if (text === '' || text.length > 60) return 'unclear'
  if (madeOf(text, YES)) return 'yes'
  if (madeOf(text, NO)) return 'no'
  // « non, attends » stops the action. A sentence that only starts with a yes never allows it.
  return NO.has(text.split(' ')[0]) ? 'no' : 'unclear'
}

/** « stop », alone, while something is running. */
export const saysStop = (words) => STOP.has(fold(words).replace(POLITE, ' ').replace(/\s+/g, ' ').trim())

// ── what may be allowed by voice ──
const SCREEN = set('delete|remove|erase|trash|purge|empty|clear|revoke|cancel|unsubscribe|pay|payment|payments|payout|charge|refund|buy|purchase|order|checkout|transfer|invoice|subscription|money|bank|password|passwords|secret|token|key|credential|credentials|permission|permissions|role|share|public|publish|post|tweet|broadcast|campaign|bulk|batch|mass|all|settings|admin|webhook|filter|install|deploy|merge|execute|run|supprimer|payer|acheter|virement|publier|partager')
const SEND = set('send|reply|forward')
const MESSAGE = set('email|mail|message|reply|draft|text|sms|chat|dm|whatsapp')
const WRITE = set('create|add|insert|quick|update|patch|move|reschedule')
const EVENT = set('event|events|meeting|appointment|calendar')
const PASSWORD = /\b(?:pass ?words?|passcode|pin code|code pin|mots? de passe|contrasenas?|passwort|iban|cvv|cvc)\b/
const has = (words, known) => words.some((w) => known.has(w))

/**
 * `question`: `{ tool, action, args }`; `tool` is the tool that asks, `action` the connected app's action (`GMAIL_SEND_EMAIL`), `args` what it would do.
 * Only a connected app's message or appointment may be: a command, a file, a program, a window of the Mac stay with the screen, where the person sees what is asked.
 */
export const mayBeSpoken = (question) => {
  const q = question !== null && typeof question === 'object' ? question : {}
  if (q.tool !== 'connections_execute' || typeof q.action !== 'string' || !/^[A-Z0-9]+(?:_[A-Z0-9]+)+$/.test(q.action)) return false
  const words = fold(q.action).split(' ').slice(1) // the app's own name says nothing of the action
  if (has(words, SCREEN)) return false
  let said = ''
  try { said = fold(JSON.stringify(q.args ?? {})) } catch (e) { return false }
  if (PASSWORD.test(said)) return false
  return (has(words, SEND) && has(words, MESSAGE)) || (has(words, WRITE) && has(words, EVENT))
}

// ── what is read out before the yes ──
const WHO = ['recipient_email', 'to', 'recipient', 'recipients', 'phone_number', 'chat_id', 'channel', 'cc', 'bcc', 'extra_recipients', 'attendees']
const WHAT = ['subject', 'title', 'summary', 'body', 'message_body', 'message', 'text', 'content', 'markdown_text', 'description']
const WHEN = ['start_datetime', 'start', 'start_time', 'end_datetime', 'end', 'end_time', 'event_duration_hour', 'event_duration_minutes', 'timezone', 'location', 'place']
const KNOWN = new Set([...WHO, ...WHAT, ...WHEN])
/** Fields with no effect a person would want to hear. */
const QUIET = new Set(['user_id', 'is_html', 'thread_id', 'calendar_id', 'parse_mode', 'message_id'])
export const SPOKEN_MAX = 900
/** The fields' names as a person says them; the others are their own words. */
const SAID = { recipient_email: 'to', recipient: 'to', recipients: 'to', extra_recipients: 'also to', chat_id: 'to', phone_number: 'to', body: 'message', message_body: 'message', markdown_text: 'message', text: 'message', content: 'message', start_datetime: 'start', start_time: 'start', end_datetime: 'end', end_time: 'end' }
const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1)

const plain = (v) => Array.isArray(v) ? v.map(plain).filter((x) => x !== '').join(', ') : (v !== null && typeof v === 'object') ? Object.values(v).map(plain).filter((x) => x !== '').join(', ') : String(v ?? '').replace(/\s+/g, ' ').trim()

/**
 * The action in full: the person hears who it goes to and every word of it. Null when that cannot be done (nobody named, too long to be read out, a field nobody would hear about such as an
 * attachment): a yes to something that was not said is not a yes, so the question goes to the screen.
 */
export const spokenOf = (question) => {
  if (!mayBeSpoken(question)) return null
  const args = question.args !== null && typeof question.args === 'object' ? question.args : {}
  const lines = []
  for (const [key, value] of Object.entries(args)) {
    if (QUIET.has(key)) continue
    const text = plain(value)
    if (text === '' || value === false) continue
    if (!KNOWN.has(key)) return null
    lines.push([key, text])
  }
  const order = [...WHO, ...WHAT, ...WHEN]
  lines.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
  const isMessage = has(fold(question.action).split(' ').slice(1), SEND)
  if (!lines.some(([k]) => (isMessage ? WHO : WHAT).includes(k)) || !lines.some(([k]) => WHAT.includes(k))) return null
  const [app, ...act] = fold(question.action).replace(/^google(?=[a-z])/, 'google ').split(' ')
  const text = capital(app) + ', ' + act.join(' ') + '. ' + lines.map(([k, v]) => capital((SAID[k] ?? k).replace(/_/g, ' ')) + ': ' + v).join('. ')
  return text.length > SPOKEN_MAX ? null : text
}
