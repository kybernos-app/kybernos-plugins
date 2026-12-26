// What every rule on a row is written with (team-rows.mjs, office-rows.mjs): small questions to a base, and the two refusals they share.
import { languageOfDb } from './engine.mjs'

export const blank = (v) => v === undefined || v === null || v === ''
export const no = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })
export const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
export const moduleOn = (db, id) => typeof db.modules === 'function' && db.modules().some((m) => m.id === id && m.state === 'active')
export const has = (db, object) => db.objects().some((o) => o.key === object)
export const rowsOf = (db, object) => (has(db, object) ? db.list(object) : [])
export const live = (db, object, id) => { const r = blank(id) || !has(db, object) ? null : db.get(object, id); return r === null || r.deleted !== null ? null : r }
export const say = (db, en, fr) => (languageOfDb(db) === 'fr' ? fr : en)
/** An agent on its own: what it writes was not said yes to by a person. */
export const alone = (by, sign) => (by === 'agent' || by === 'kaby') && blank(sign?.approval)
export const person = (what) => no('person_only', what + ': a person decides this. Prepare it, say what you think, and ask them')
/** The day and the minute of this computer, as a person reads them on the wall. */
export const nowHere = (d = new Date()) => ({ date: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), minutes: d.getHours() * 60 + d.getMinutes() })
export const today = () => nowHere().date
/** « 2027-01-31 14:05 », the moment of a gesture in a text field. */
export const momentNow = () => { const d = new Date(), n = nowHere(d); return n.date + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') }
