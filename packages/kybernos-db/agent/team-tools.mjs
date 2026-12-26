// kybernos-db — the agent's hands in Leave, Payroll and Courses (modules/team-acts.mjs). Projects, tasks, hours, requests for time off and pay items are ordinary rows: what an agent may not decide
// alone is refused there (modules/team-rows.mjs).

import { ACTS, act } from '../modules/team-acts.mjs'
import { makeSigner } from './signer.mjs'

export const TEAM_TOOL = 'team_do'
/** What the gestures are given, in the words the agent reads. The ones a person does from the page are not offered. */
const WORDS = Object.freeze({
  pay_gather: 'the month of pay brought up to date with the approved hours and the accepted time off: { month: "2027-01" }. `waiting` lists the employees whose hours are not all approved.',
  pay_file: 'the CSV file for the payroll office, and what is still missing: { id: the pay_run }. Nothing is sent.',
  closed_year: 'the French public holidays of a year as closed days: { year: 2027 }.',
  course_enrol: 'people who have to follow a published course: { course, staff: [ids], due: "2027-01-31" }. Without `staff`, the whole team; whoever already follows it is left alone.',
})
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

export function teamTool (service, ports = {}) {
  const signer = typeof ports.signer === 'function' ? ports.signer : makeSigner()
  const words = Object.entries(WORDS).filter(([op]) => Object.hasOwn(ACTS, op))
  return {
    name: TEAM_TOOL,
    description: 'One gesture of Leave, Payroll or Courses that writes several rows, all of them or none:\n' + words.map(([op, w]) => op + ': ' + w).join('\n') + '\nA person approves hours, answers a request for time off, changes a balance and closes a month: never say that it is done, ask them.',
    parameters: {
      type: 'object', additionalProperties: false, required: ['op', 'about'],
      properties: {
        db: { type: 'string', description: 'The id of the database (db_list). Leave it out when there is only one.' },
        op: { type: 'string', enum: words.map(([op]) => op) },
        about: { type: 'object', additionalProperties: true, description: 'What the gesture is given, as listed.' },
        reason: { type: 'string', description: 'Why, in a few of the person’s words. It stays in the Journal.' },
      },
    },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
      render: (args, v) => [{ type: 'text', text: v.ok ? 'Done. ' + JSON.stringify(v) : 'Not done: ' + v.error + (v.detail ? ' — ' + v.detail : '') }],
    },
    async execute (args, exec) {
      const a = plain(args) ? args : {}
      const t = service.resolve(a.db)
      if (!t.ok) return { ok: false, error: t.code, detail: t.message }
      if (t.db.published === true) return { ok: false, error: 'published', detail: 'This app is published: work in the web app.' }
      if (!Object.hasOwn(WORDS, String(a.op))) return { ok: false, error: 'invalid', detail: 'no such gesture' }
      const { ok, code, message, ...more } = act(t.db, { ...(plain(a.about) ? a.about : {}), op: a.op }, 'agent', signer(exec, a.reason))
      return ok ? { ok, ...more } : { ok, error: code, detail: message, ...more }
    },
  }
}
