// kybernos-db — the agent's look at the free times of the Appointments module (modules/appointments.mjs). Booking is an ordinary row of `appointment`: a time that is taken is refused there.

import { SLOT_LIMITS, freeSlots, nowHere } from '../modules/appointments.mjs'

export const SLOT_TOOL = 'appointment_slots'
/** At most this many times of a day are said, spread over it: enough to offer three. */
const SAID = 12
const spread = (l) => (l.length <= SAID ? l : Array.from({ length: SAID }, (_, i) => l[Math.round(i * (l.length - 1) / (SAID - 1))]))

export function slotTool (service, { now = nowHere } = {}) {
  return {
    name: SLOT_TOOL,
    description: 'The free times for a service of the Appointments module: working hours, time off and appointments already taken are counted. Use it before offering a time or writing an `appointment` row (fields: title = the customer, service, staff, date, time like 09:30). A booking that clashes is refused, so take a time from here.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['service'],
      properties: {
        db: { type: 'string', description: 'The id of the database (db_list). Leave it out when there is only one.' },
        service: { type: 'string', description: 'The record id of the service.' },
        staff: { type: 'string', description: 'The record id of an employee, to see only their times.' },
        from: { type: 'string', description: 'The first day, YYYY-MM-DD. Today when left out.' },
        days: { type: 'integer', minimum: 1, maximum: SLOT_LIMITS.days, description: 'How many days, 7 when left out.' },
      },
    },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
      render: (args, v) => [{ type: 'text', text: v.ok ? JSON.stringify(v) : 'Not done: ' + v.error + (v.detail ? ' — ' + v.detail : '') }],
    },
    async execute (args) {
      const { db: id, ...a } = args !== null && typeof args === 'object' ? args : {}
      const t = service.resolve(id)
      if (!t.ok) return { ok: false, error: t.code, detail: t.message }
      const r = freeSlots(t.db, a, now())
      if (!r.ok) return { ok: false, error: r.code, detail: r.message }
      const names = Object.fromEntries(t.db.list('staff').map((p) => [p.id, p.values.title]))
      return { ...r, staff: Object.fromEntries([...new Set(r.days.flatMap((d) => d.times.flatMap((x) => x.staff)))].map((k) => [k, names[k]])), days: r.days.map((d) => ({ date: d.date, free: d.times.length, times: spread(d.times) })) }
    },
  }
}
