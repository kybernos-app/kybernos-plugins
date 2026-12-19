// What a view may say: which rows to count, add up or list, in known keys and plain words only. Pure, no file and no network: the host, the page and the web app of a team all check
// a recipe with this one function.
import { BUCKETS, DAYS, EVERY } from './src/trade.js'
import { STYLE_NAMES } from './src/styles.js'

export const LIMITS = Object.freeze({ files: 6, offered: 18, name: 40, desc: 140, asks: 160, label: 32, metrics: 4, columns: 4, rows: 12, where: 4, values: 12 })
const ID = /^[a-z0-9][a-z0-9-]{0,15}$/
const DB = /^[a-z0-9][a-z0-9_-]{0,39}$/
const KEY = /^[a-z][a-z0-9_]{0,39}$/
const OPS = ['in', 'not_in', 'lte', 'gte', ...DAYS]
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
// Letters, digits and plain punctuation: these words go in the instructions of the agents, so no markup, address or quotation mark can.
const WORDS = /^[\p{L}\p{M}\p{N} '’(),.·–-]+$/u

/** `{ ok: true, value }` with known keys only, or `{ ok: false, errors }`. Pure and bounded, never throws. */
export function validateView (raw, fileId) {
  const errors = []
  const no = (where, why) => { errors.push(where + ': ' + why); return undefined }
  const keys = (v, where, allowed) => {
    if (!isObj(v)) { no(where, 'an object'); return false }
    for (const k of Object.keys(v)) if (!allowed.includes(k)) no(where, 'unknown key "' + k.slice(0, 40) + '"')
    return true
  }
  const text = (v, where, max) => {
    if (!keys(v, where, ['en', 'fr'])) return undefined
    const out = {}
    for (const lang of ['en', 'fr']) {
      const t = v[lang]
      if (typeof t !== 'string' || t.trim() === '' || t.trim().length > max || !WORDS.test(t) || /www\./i.test(t)) no(where + '.' + lang, 'plain words, 1 to ' + max + ' characters')
      else out[lang] = t.trim()
    }
    return out
  }
  const key = (v, where) => (typeof v === 'string' && KEY.test(v) ? v : no(where, 'the key of a table or a field'))
  const many = (v, where, min, max) => { if (Array.isArray(v) && v.length >= min && v.length <= max) return v; no(where, 'a list of ' + min + ' to ' + max); return [] }
  const where = (v, at) => v === undefined ? [] : many(v, at, 0, LIMITS.where).map((c, i) => {
    const here = at + '[' + i + ']'
    if (!keys(c, here, ['field', 'op', 'value', 'than'])) return undefined
    const out = { field: key(c.field, here + '.field'), op: OPS.includes(c.op) ? c.op : no(here + '.op', 'one of ' + OPS.join(', ')) }
    if (c.op === 'in' || c.op === 'not_in') {
      if (c.than !== undefined) no(here, 'than goes with lte and gte')
      out.value = many(c.value, here + '.value', 1, LIMITS.values)
      if (!out.value.every((x) => typeof x === 'string' && DB.test(x))) no(here + '.value', 'option keys')
    } else if (DAYS.includes(c.op)) {
      if (c.than !== undefined || !Number.isInteger(c.value) || c.value < 0 || c.value > 3650) no(here, 'a number of days in value')
      out.value = c.value
    } else if (c.than !== undefined && c.value === undefined) out.than = key(c.than, here + '.than')
    else if (c.than === undefined && Number.isFinite(c.value)) out.value = c.value
    else no(here, 'a number in value, or a field in than')
    return out
  })
  try {
    if (!keys(raw, 'view', ['id', 'name', 'desc', 'asks', 'db', 'metrics', 'chart', 'list', 'style'])) return { ok: false, errors }
    const value = { id: typeof raw.id === 'string' && ID.test(raw.id) ? raw.id : no('id', 'lower-case letters, digits or "-", 1 to 16') }
    if (value.id !== undefined && typeof fileId === 'string' && fileId !== value.id) no('id', 'must be the name of its file')
    value.name = text(raw.name, 'name', LIMITS.name)
    value.desc = text(raw.desc, 'desc', LIMITS.desc)
    if (raw.asks !== undefined) value.asks = text(raw.asks, 'asks', LIMITS.asks)
    value.db = typeof raw.db === 'string' && DB.test(raw.db) ? raw.db : no('db', 'the id of the template that makes the tables')
    if (raw.metrics !== undefined) {
      value.metrics = many(raw.metrics, 'metrics', 1, LIMITS.metrics).map((m, i) => {
        const at = 'metrics[' + i + ']'
        if (!keys(m, at, ['label', 'object', 'where', 'sum'])) return undefined
        return { label: text(m.label, at + '.label', LIMITS.label), object: key(m.object, at + '.object'), where: where(m.where, at + '.where'), ...(m.sum === undefined ? {} : { sum: key(m.sum, at + '.sum') }) }
      })
    }
    if (raw.chart !== undefined && keys(raw.chart, 'chart', ['title', 'object', 'by', 'sum', 'where', 'show', 'every', 'better'])) {
      const show = many(raw.chart.show, 'chart.show', 1, BUCKETS.length)
      if (new Set(show).size !== show.length || !show.every((s) => BUCKETS.includes(s))) no('chart.show', 'distinct, among ' + BUCKETS.join(', '))
      value.chart = { title: text(raw.chart.title, 'chart.title', LIMITS.name), object: key(raw.chart.object, 'chart.object'), by: key(raw.chart.by, 'chart.by'), ...(raw.chart.sum === undefined ? {} : { sum: key(raw.chart.sum, 'chart.sum') }), where: where(raw.chart.where, 'chart.where'), show }
      if (raw.chart.every !== undefined) value.chart.every = Object.hasOwn(EVERY, raw.chart.every) ? raw.chart.every : no('chart.every', 'one of ' + Object.keys(EVERY).join(', '))
      if (raw.chart.better !== undefined) value.chart.better = ['more', 'less'].includes(raw.chart.better) ? raw.chart.better : no('chart.better', 'more or less')
    }
    if (raw.list !== undefined && keys(raw.list, 'list', ['title', 'object', 'where', 'columns', 'sort', 'limit', 'steps', 'buttons'])) {
      const columns = many(raw.list.columns, 'list.columns', 1, LIMITS.columns).map((c, i) => key(c, 'list.columns[' + i + ']'))
      if (new Set(columns).size !== columns.length) no('list.columns', 'distinct fields')
      const limit = raw.list.limit ?? 6
      if (!Number.isInteger(limit) || limit < 1 || limit > LIMITS.rows) no('list.limit', '1 to ' + LIMITS.rows)
      value.list = { title: text(raw.list.title, 'list.title', LIMITS.name), object: key(raw.list.object, 'list.object'), where: where(raw.list.where, 'list.where'), columns, ...(raw.list.sort === undefined ? {} : { sort: key(raw.list.sort, 'list.sort') }), limit }
      if (raw.list.steps !== undefined) {
        value.list.steps = many(raw.list.steps, 'list.steps', 2, 5)
        if (new Set(value.list.steps).size !== value.list.steps.length || !value.list.steps.every((x) => typeof x === 'string' && DB.test(x))) no('list.steps', 'distinct option keys')
      }
      // Only on a widget of the person, who allows them one by one: a theme ships none.
      if (raw.list.buttons !== undefined) {
        if (raw.list.buttons !== true || raw.list.steps === undefined || raw.db !== 'own') no('list.buttons', 'true, with steps, on a widget of the person')
        value.list.buttons = true
      }
    }
    if (raw.style !== undefined) value.style = STYLE_NAMES.includes(raw.style) ? raw.style : no('style', 'one of ' + STYLE_NAMES.join(', '))
    if (!value.metrics && !value.chart && !value.list) no('view', 'at least metrics, chart or list')
    return errors.length > 0 ? { ok: false, errors: errors.slice(0, 20) } : { ok: true, value }
  } catch (e) { return { ok: false, errors: ['the check itself failed'] } }
}

// The same alphabet as validateView: a title is read again in the instructions of the agents.
export const words = (v, max) => { const t = String(v ?? '').replace(/€/g, 'euros').replace(/%/g, 'pour cent').replace(/[^\p{L}\p{M}\p{N} '’(),.·–-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim(); return { en: t, fr: t } }
