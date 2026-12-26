// kybernos/db#statement — a bank statement as a file: what its lines are. CSV or text with columns, OFX, CAMT.053 and QIF. Pure.
//
//   readStatement(text)  →  { ok: true, kind, lines: [{ date, title, amount, key? }], balance?, seen?, iban?, skipped }  or  { ok: false, code, message, columns? }
//
// A date is only guessed when the file says which way it is written: a day over 12, or the format of the country (`dayFirst`, true by default).

import { isDate } from './dates.mjs'
import { cents, flat } from './money.mjs'

const MAX = 5000
const no = (code, message, more) => ({ ok: false, code, message, ...more })
const pad = (n) => String(n).padStart(2, '0')
const real = (y, m, d) => { const t = y + '-' + pad(m) + '-' + pad(d); return isDate(t) ? t : null }
export function readDate (s, dayFirst = true) {
  const t = String(s ?? '').trim()
  let m = /^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})/.exec(t)
  if (m !== null && Number(m[2]) <= 12) return real(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})\b/.exec(t)
  if (m === null) return null
  const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]
  return dayFirst ? real(y, +m[2], +m[1]) : real(y, +m[1], +m[2])
}
/** « 1 234,56 », « -1.234,56 », « 1,234.56 », « (12.00) », « 12,00- ». */
export function readAmount (s) {
  let t = String(s ?? '').replace(/[\s\u00a0\u202f'€$£]|EUR|CHF|USD/g, '').replace(/[−–]/g, '-')
  if (t === '' || !/\d/.test(t) || !/^[-+(]?[\d.,]+[-)]?$/.test(t)) return null
  const minus = /^\(.*\)$|^-|-$/.test(t)
  t = t.replace(/[()+-]/g, '')
  const at = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'))
  const both = t.includes(',') && t.includes('.')
  const many = (t.match(/[.,]/g) ?? []).length > 1
  // a mark that comes back, or that three figures follow, cuts the thousands: a bank writes two decimals
  const n = at < 0 ? Number(t) : !both && (many || t.length - at === 4) ? Number(t.replace(/[.,]/g, '')) : Number(t.slice(0, at).replace(/[.,]/g, '') + '.' + t.slice(at + 1))
  return Number.isFinite(n) ? cents(minus ? -n : n) : null
}

function rowsOf (text) {
  const first = text.split(/\r?\n/).slice(0, 30)
  const mark = [';', '\t', ',', '|'].map((c) => [c, first.filter((l) => l.split(c).length > 2).length]).sort((a, b) => b[1] - a[1])[0]
  if (mark[1] < 1) return null
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += c } else if (c === '"' && cell.trim() === '') { quoted = true; cell = '' } else if (c === mark[0]) { row.push(cell.trim()); cell = '' } else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = '' } else if (c !== '\r') cell += c
  }
  if (cell !== '' || row.length > 0) { row.push(cell.trim()); rows.push(row) }
  return rows
}
const HEADS = { date: /^date( operation| de l.operation| comptable| d.operation|$)|^booking date|^transaction date|^completed date/, other: /^date/, title: /libelle|label|description|motif|details|intitule|communication|payee|beneficiaire|narrative|reference/, amount: /^montant|^amount|^valeur$/, debit: /debit|money out|paid out|sortie/, credit: /credit|money in|paid in|entree/, balance: /solde|balance/ }

function csv (text, dayFirst) {
  const rows = rowsOf(text)
  if (rows === null) return no('unread', 'this file has no columns')
  const at = rows.findIndex((r) => { const l = r.map(flat); return l.some((c) => HEADS.other.test(c) || HEADS.date.test(c)) && l.some((c) => HEADS.amount.test(c) || HEADS.debit.test(c)) })
  if (at < 0) return no('no_columns', 'the columns are not recognised: a date, a label and an amount are needed', { columns: rows.find((r) => r.length > 2) ?? [] })
  const head = rows[at].map(flat)
  const find = (...res) => { for (const re of res) { const i = head.findIndex((c) => re.test(c)); if (i >= 0) return i } return -1 }
  const [d, amount, debit, credit, balance] = [find(HEADS.date, HEADS.other), find(HEADS.amount), find(HEADS.debit), find(HEADS.credit), find(HEADS.balance)]
  const titles = head.map((c, i) => (HEADS.title.test(c) && ![d, amount, debit, credit, balance].includes(i) ? i : -1)).filter((i) => i >= 0)
  if (titles.length === 0) return no('no_columns', 'no column says what each line is', { columns: rows[at] })
  const body = rows.slice(at + 1)
  // 13/02 says that the day comes first, 02/13 that the month does
  const seen = body.map((r) => /^(\d{1,2})[-/. ](\d{1,2})[-/. ]/.exec(r[d] ?? '')).filter(Boolean)
  const first = seen.some((x) => +x[1] > 12) ? true : seen.some((x) => +x[2] > 12) ? false : dayFirst
  const lines = []
  let skipped = 0
  const balances = []
  for (const r of body) {
    if (r.every((c) => c === '')) continue
    const date = readDate(r[d], first)
    const [out, in1] = [debit < 0 ? null : readAmount(r[debit]), credit < 0 ? null : readAmount(r[credit])]
    const n = amount >= 0 && readAmount(r[amount]) !== null ? readAmount(r[amount]) : out ? -Math.abs(out) : in1 ? Math.abs(in1) : null
    const title = [...new Set(titles.map((i) => (r[i] ?? '').replace(/\s+/g, ' ').trim()).filter((x) => x !== ''))].slice(0, 2).join(' ')
    if (date === null || n === null || n === 0 || title === '') { skipped++; continue }
    lines.push({ date, title: title.slice(0, 300), amount: n })
    if (balance >= 0 && readAmount(r[balance]) !== null) balances.push([date, readAmount(r[balance])])
  }
  if (lines.length === 0) return no('empty', 'no transaction was found in this file')
  // the newest line may be the first or the last of the file
  const last = balances.length === 0 ? null : balances[0][0] >= balances.at(-1)[0] && balances[0][0] !== balances.at(-1)[0] ? balances[0] : balances.at(-1)
  return { ok: true, kind: 'csv', lines, skipped, ...(last === null ? {} : { seen: last[0], balance: last[1] }) }
}
const plain = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
function ofx (text) {
  const val = (s, tag) => { const m = new RegExp('<' + tag + '>([^<\\r\\n]*)', 'i').exec(s); return m === null ? '' : plain(m[1]) }
  const lines = []
  let skipped = 0
  for (const b of text.split(/<STMTTRN>/i).slice(1)) {
    const t = b.split(/<\/STMTTRN>/i)[0]
    const [date, amount, title] = [readDate(val(t, 'DTPOSTED')), readAmount(val(t, 'TRNAMT')), [...new Set([val(t, 'NAME'), val(t, 'MEMO')].filter((x) => x !== ''))].join(' ')]
    if (date === null || !amount || title === '') { skipped++; continue }
    lines.push({ date, title: title.slice(0, 300), amount, ...(val(t, 'FITID') === '' ? {} : { key: val(t, 'FITID').slice(0, 200) }) })
  }
  const end = /<LEDGERBAL>[\s\S]*?(?=<\/LEDGERBAL>|<AVAILBAL>|$)/i.exec(text)?.[0] ?? ''
  const [balance, seen] = [readAmount(val(end, 'BALAMT')), readDate(val(end, 'DTASOF'))]
  return lines.length === 0 ? no('empty', 'no transaction was found in this file') : { ok: true, kind: 'ofx', lines, skipped, ...(balance === null || seen === null ? {} : { balance, seen }) }
}
function camt (text) {
  const t = text.replace(/<(\/?)[A-Za-z0-9]+:/g, '<$1')
  const val = (s, tag) => { const m = new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + tag + '>').exec(s); return m === null ? '' : plain(m[1].replace(/<[^>]*>/g, ' ')) }
  const lines = []
  let skipped = 0
  for (const e of t.match(/<Ntry>[\s\S]*?<\/Ntry>/g) ?? []) {
    const amount = readAmount(val(e, 'Amt'))
    const date = readDate(val(e, 'BookgDt') || val(e, 'ValDt'))
    const title = [val(e, 'Ustrd'), val(e, 'AddtlNtryInf')].find((x) => x !== '') ?? val(e, 'Nm')
    if (date === null || !amount || title === '') { skipped++; continue }
    const key = val(e, 'AcctSvcrRef') || val(e, 'NtryRef')
    lines.push({ date, title: title.slice(0, 300), amount: val(e, 'CdtDbtInd') === 'DBIT' ? -amount : amount, ...(key === '' ? {} : { key: key.slice(0, 200) }) })
  }
  const end = (t.match(/<Bal>[\s\S]*?<\/Bal>/g) ?? []).find((b) => /<Cd>CLBD<\/Cd>/.test(b))
  const iban = val(t, 'IBAN')
  return lines.length === 0 ? no('empty', 'no transaction was found in this file') : { ok: true, kind: 'camt', lines, skipped, ...(iban === '' ? {} : { iban }), ...(end === undefined ? {} : { balance: (val(end, 'CdtDbtInd') === 'DBIT' ? -1 : 1) * readAmount(val(end, 'Amt')), seen: readDate(val(end, 'Dt')) }) }
}
function qif (text, dayFirst) {
  const lines = []
  let skipped = 0
  for (const b of text.split(/^\^\s*$/m)) {
    const f = (c) => new RegExp('^' + c + '(.*)$', 'm').exec(b)?.[1].trim() ?? ''
    if (f('D') === '') continue
    const [date, amount, title] = [readDate(f('D').replace("'", '/'), dayFirst), readAmount(f('T')), [f('P'), f('M')].filter((x) => x !== '').join(' ')]
    if (date === null || !amount || title === '') { skipped++; continue }
    lines.push({ date, title: title.slice(0, 300), amount })
  }
  return lines.length === 0 ? no('empty', 'no transaction was found in this file') : { ok: true, kind: 'qif', lines, skipped }
}
export function readStatement (text, { dayFirst = true } = {}) {
  const t = String(text ?? '').replace(/^\ufeff/, '')
  if (t.trim() === '') return no('empty', 'this file is empty')
  const r = /<STMTTRN>/i.test(t) ? ofx(t) : /<(\w+:)?BkToCstmrStmt/.test(t) ? camt(t) : /^!Type:/m.test(t) ? qif(t, dayFirst) : csv(t, dayFirst)
  return r.ok && r.lines.length > MAX ? no('too_many', 'at most ' + MAX + ' transactions at a time') : r
}
