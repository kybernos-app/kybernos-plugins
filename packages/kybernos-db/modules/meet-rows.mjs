// Where people meet: what a row of Events, Courses, Discussions and Calls must hold, whoever writes it. Read by team-rows.mjs, which holds the way every rule is run.

import { randomInt } from 'node:crypto'
import { addMonths } from '../core/dates.mjs'
import { alone, blank, live, momentNow, no, person, rowsOf, today } from './row-kit.mjs'

export const EVENTS = 'events'
export const COURSES = 'courses'
export const DISCUSSIONS = 'discussions'
export const CALLS = 'calls'

/** An attendee who has a seat. */
const SEATED = ['unpaid', 'ok', 'in']
const attendees = (db, event) => rowsOf(db, 'attendee').filter((a) => a.values.event === event)
/** The seats left, or null when nobody counts them. */
export const seatsLeft = (db, event) => (blank(event.values.seats) ? null : event.values.seats - attendees(db, event.id).filter((a) => SEATED.includes(a.values.status)).length)
/** What somebody who gets a seat owes before their ticket counts. */
const seated = (event) => (event.values.pay === 'before' ? 'unpaid' : 'ok')

// 32 letters and figures that are not mistaken for one another when they are read aloud
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
/** A ticket: chance only, no name and no number that can be guessed (32^10). */
const ticket = () => Array.from({ length: 10 }, () => LETTERS[randomInt(LETTERS.length)]).join('')
export const codeOf = (text) => String(text ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '')

const linesOf = (text) => String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean)

export const MEET = {
  event: {
    module: EVENTS,
    settle (db, c) {
      const v = c.now
      if (c.was === null) c.set({ ...(blank(v.status) ? { status: 'draft' } : {}), ...(blank(v.pay) ? { pay: 'free' } : {}) })
      const [from, to] = [c.was?.status, c.now.status]
      if (from !== to && ['open', 'cancelled'].includes(to) && alone(c.by, c.sign)) return person(to === 'open' ? 'opening the registration' : 'cancelling an event')
      if (!blank(v.seats) && (!Number.isInteger(v.seats) || v.seats < 1)) return no('seats', 'the seats are a whole number, one or more. Leave it empty when nobody counts them')
      if (c.now.pay !== 'free' && !(v.price > 0)) return no('price', 'say what a ticket costs, or make the event free')
      if (c.id === undefined || blank(v.seats) || !c.touched('seats')) return
      const taken = attendees(db, c.id).filter((a) => SEATED.includes(a.values.status)).length
      if (v.seats < taken) return no('seats', taken + ' seats are taken already')
    },
    after: (db, rec, was, by, sign) => (rec.deleted === null && was !== null && (rec.values.seats ?? null) !== (was.seats ?? null) ? filled(db, rec.id, by, sign) : null),
    kept: (db, rec) => (attendees(db, rec.id).some((a) => a.values.status !== 'cancelled') ? no('attendees', 'people are registered: cancel the event, so that they can be told') : null),
  },
  attendee: {
    module: EVENTS,
    settle (db, c) {
      const v = c.now
      const e = live(db, 'event', v.event)
      if (e === null) return no('missing', 'no such event')
      if (c.was !== null && c.touched('event')) return no('locked', 'a ticket is for one event: cancel it and register the person to the other one')
      if (c.was !== null && c.touched('code')) return no('locked', 'the code of a ticket never changes')
      if (!blank(v.email) && ['email', 'status'].some(c.touched) && v.status !== 'cancelled') {
        const same = attendees(db, e.id).find((a) => a.id !== c.id && a.values.status !== 'cancelled' && String(a.values.email ?? '').toLowerCase() === v.email.toLowerCase())
        if (same !== undefined) return no('already', 'this address is already registered', { record: same.id })
      }
      const [from, to] = [c.was?.status, v.status]
      if (c.was === null) {
        if (['done', 'cancelled'].includes(e.values.status) || (e.values.status !== 'open' && alone(c.by, c.sign))) return no('closed', 'the registration is closed')
        const left = seatsLeft(db, e)
        return void c.set({ code: ticket(), ...(blank(to) ? { status: left !== null && left < 1 ? 'wait' : seated(e) } : {}), ...(to !== undefined && SEATED.includes(to) && left !== null && left < 1 ? { status: 'wait' } : {}) })
      }
      if (from === to) return
      if (from === 'unpaid' && ['ok', 'in'].includes(to)) { if (alone(c.by, c.sign)) return person('saying that a ticket is paid'); c.set({ paid_on: v.paid_on ?? today() }) }
      if (SEATED.includes(to) && !SEATED.includes(from)) { const left = seatsLeft(db, e); if (left !== null && left < 1) return no('full', 'no seat is left') }
      if (to === 'in') { if (alone(c.by, c.sign)) return person('letting somebody in'); c.set({ entered: v.entered ?? momentNow() }) } else if (from === 'in') c.set({ entered: null })
    },
    after: (db, rec, was, by, sign) => (was !== null && SEATED.includes(was.status) && (rec.deleted !== null || !SEATED.includes(rec.values.status)) ? filled(db, rec.values.event, by, sign, rec.id) : null),
  },
  course: {
    module: COURSES,
    settle (db, c) {
      const v = c.now
      if (c.was === null) c.set({ ...(blank(v.status) ? { status: 'draft' } : {}), ...(blank(v.audience) ? { audience: 'team' } : {}), ...(v.pass === undefined ? { pass: 80 } : {}) })
      if (!blank(v.pass) && !(v.pass >= 0 && v.pass <= 100)) return no('invalid', 'the score to pass goes from 0 to 100')
      if (!blank(v.valid) && !(v.valid > 0)) return no('invalid', 'it holds for one month or more. Leave it empty when it always holds')
      if (c.now.status !== 'live' || c.was?.status === 'live') return
      if (alone(c.by, c.sign)) return person('publishing a course')
      if (c.id === undefined || lessonsOf(db, c.id).length === 0) return no('no_lesson', 'a course needs a lesson before it is published')
    },
  },
  lesson: {
    module: COURSES,
    settle (db, c) {
      if (live(db, 'course', c.now.course) === null) return no('no_course', 'say which course this lesson is in')
      if (c.was === null && blank(c.now.order)) c.set({ order: nextOrder(lessonsOf(db, c.now.course)) })
    },
  },
  quiz_question: {
    module: COURSES,
    settle (db, c) {
      if (live(db, 'course', c.now.course) === null) return no('no_course', 'say which course this question is in')
      if (c.was === null && blank(c.now.order)) c.set({ order: nextOrder(questionsOf(db, c.now.course)) })
      const l = linesOf(c.now.choices)
      if (l.length < 2) return no('choices', 'give two answers or more, one per line')
      if (blank(c.now.answer)) return void c.set({ answer: l[0] })
      if (!l.includes(String(c.now.answer).trim())) return no('answer', 'the right answer is one of the lines')
    },
  },
  enrolment: {
    module: COURSES,
    settle (db, c) {
      const v = c.now
      const course = live(db, 'course', v.course)
      if (course === null) return no('missing', 'no such course')
      if (blank(v.staff) && blank(v.contact)) return no('no_staff', 'say who follows it: an employee or a contact')
      if (c.was === null) {
        if (blank(v.status)) c.set({ status: 'invited' })
        const same = rowsOf(db, 'enrolment').find(({ values: e }) => e.course === v.course && (blank(v.staff) ? e.contact === v.contact : e.staff === v.staff) && (['invited', 'doing', 'failed'].includes(e.status) || (e.status === 'passed' && (blank(e.expires) || e.expires >= today()))))
        if (same !== undefined) return no('already', 'this person already follows this course', { record: same.id })
      }
      if (!blank(v.score) && !(v.score >= 0 && v.score <= 100)) return no('invalid', 'the score goes from 0 to 100')
      if ((c.touched('score') || (c.now.status === 'passed' && c.was?.status !== 'passed')) && alone(c.by, c.sign)) return person('giving a score or saying that a course is passed')
      if (c.touched('score') && !blank(v.score) && !c.touched('status')) c.set({ status: v.score >= (course.values.pass ?? 0) ? 'passed' : 'failed' })
      if (c.now.status === 'passed' && c.was?.status !== 'passed') { const on = v.passed_on ?? today(); c.set({ passed_on: on, expires: blank(course.values.valid) ? null : addMonths(on, course.values.valid), progress: 100 }) }
    },
  },
  channel: {
    module: DISCUSSIONS,
    settle (db, c) {
      if (c.was === null) c.set({ ...(blank(c.now.status) ? { status: 'open' } : {}), ...(blank(c.now.answers) ? { answers: 'mine' } : {}) })
      if (c.was !== null && ['status', 'answers'].some(c.touched) && c.now.status !== 'paused' && alone(c.by, c.sign)) return person('opening, closing or setting a channel')
    },
  },
  decision: {
    module: DISCUSSIONS,
    settle (db, c) {
      if (c.was === null && blank(c.now.date)) c.set({ date: today() })
      if (blank(c.now.who)) return no('who', 'say who decided: a decision is the one of a person')
      if (c.was !== null && alone(c.by, c.sign)) return person('changing a decision')
    },
    kept: (db, rec, by, sign) => (alone(by, sign) ? person('deleting a decision') : null),
  },
  meeting: {
    module: CALLS,
    settle (db, c) {
      const v = c.now
      if (c.was === null) c.set({ ...(blank(v.status) ? { status: 'draft' } : {}), ...(blank(v.channel) ? { channel: 'video' } : {}) })
      const [from, to] = [c.was?.status, c.now.status]
      if (from !== to && to === 'planned') {
        if (alone(c.by, c.sign)) return person('setting a call with somebody')
        if (blank(v.date)) return no('date', 'say which day')
      }
      if (from !== to && ['planned', 'live'].includes(to) && blank(v.goal)) return no('goal', 'say what must come out of this call')
      if (!blank(v.minutes) && !(v.minutes > 0 && v.minutes <= 240)) return no('minutes', 'a call lasts from 1 to 240 minutes')
      // the limits hold for the one who is on the call: they are not theirs to move
      if (c.was !== null && ['goal', 'limits'].some(c.touched) && alone(c.by, c.sign) && ['planned', 'live'].includes(from)) return person('changing the goal or the limits of a call')
      if (c.touched('report') && !blank(v.report) && !c.touched('status') && from === 'live') c.set({ status: 'done' })
    },
  },
}

const nextOrder = (rows) => Math.max(0, ...rows.map((r) => r.values.order ?? 0)) + 1
export const lessonsOf = (db, course) => rowsOf(db, 'lesson').filter((l) => l.values.course === course).sort((a, b) => (a.values.order ?? 1e9) - (b.values.order ?? 1e9) || String(a.created.at).localeCompare(String(b.created.at)))
export const questionsOf = (db, course) => rowsOf(db, 'quiz_question').filter((l) => l.values.course === course).sort((a, b) => (a.values.order ?? 1e9) - (b.values.order ?? 1e9) || String(a.created.at).localeCompare(String(b.created.at)))

/** The seats that are free go to the people who wait, in the order they came. `without`: somebody whose row is still there for a moment. */
function filled (db, id, by, sign, without) {
  const e = live(db, 'event', id)
  if (e === null || !['open', 'closed'].includes(e.values.status)) return null
  const all = attendees(db, id).filter((a) => a.id !== without)
  let free = blank(e.values.seats) ? Infinity : e.values.seats - all.filter((a) => SEATED.includes(a.values.status)).length
  for (const a of all.filter((x) => x.values.status === 'wait').sort((x, y) => String(x.created.at).localeCompare(String(y.created.at)))) {
    if (free-- < 1) break
    const r = db.update('attendee', a.id, { status: seated(e) }, by, sign)
    if (!r.ok) return r
  }
  return null
}

/** The door of an event reads a ticket: the attendee, now in, or why not. `{ ok, record }` or `{ ok: false, code, record? }`. */
export function atDoor (db, event, text) {
  const code = codeOf(text)
  const a = code === '' ? undefined : rowsOf(db, 'attendee').find((x) => x.values.code === code)
  if (a === undefined) return no('unknown', 'no such ticket')
  const { status } = a.values
  if (a.values.event !== event) return no('wrong_event', 'this ticket is for another event', { record: a.id })
  if (status === 'in') return no('used', 'this ticket was used at ' + a.values.entered, { record: a.id })
  if (status !== 'ok') return no(status, { unpaid: 'this ticket is not paid', wait: 'this person waits for a seat', cancelled: 'this ticket is cancelled' }[status], { record: a.id })
  return { ok: true, record: a }
}
/** The score of answers to a quiz, in %: `{ score, wrong: [{ id, answer, why }] }`. */
export function marked (questions, answers) {
  const wrong = questions.filter((q) => String(answers[q.id] ?? '').trim() !== String(q.values.answer ?? '').trim())
  return { score: questions.length === 0 ? 100 : Math.round((questions.length - wrong.length) / questions.length * 100), wrong: wrong.map((q) => ({ id: q.id, answer: q.values.answer, why: q.values.why ?? '' })) }
}
