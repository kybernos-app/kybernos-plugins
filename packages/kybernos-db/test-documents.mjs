// A receipt or an invoice, read (core/document.mjs, agent/documents.mjs) and put away by Kaby (agent/finance-tools.mjs). The documents are made up here; no model is called.
//
//   node packages/kybernos-db/test-documents.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeDocuments } from './agent/documents.mjs'
import { moneyTools } from './agent/finance-tools.mjs'
import { makeService } from './agent/service.mjs'
import { datesOf, promptOf, readDocument, rowOf } from './core/document.mjs'
import { act } from './modules/acts.mjs'
import { createRow } from './modules/appointments.mjs'
import { pathsOf } from './modules/host.mjs'
import { MONEY, installShipped } from './modules/shipped.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-docs-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const good = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const today = '2026-12-26'
const TICKET = 'CAFÉ DES HALLES\n3 place du Marché, Nantes\n24/12/2026 13:02\n2 x Formule midi   36,50\nTotal HT  33,18\nTVA 10 %  3,32\nTOTAL TTC  36,50 €\nCarte bancaire'
const BILL = 'Hébergéo SAS\nFacture HB-77385\nDate : 20 décembre 2026\nÉchéance : 19 janvier 2027\nEspace de stockage\nTotal HT 18,00\nTVA 20 % 3,60\nTotal TTC 21,60\nIBAN FR76 0000'
const say = (o) => 'Here it is:\n```json\n' + JSON.stringify(o) + '\n```'
let n = 0

test('the words of a ticket, without a model', () => {
  const r = good(readDocument(TICKET, { today }))
  assert.deepEqual([r.kind, r.by, r.values], ['expense', 'words', { total: 36.5, vat: 3.32, date: '2026-12-24', title: 'CAFÉ DES HALLES' }])
  assert.deepEqual(r.doubts, ['title'])
  assert.equal(readDocument(BILL, { today }).kind, 'bill')
  assert.deepEqual(datesOf(BILL), ['2026-12-20', '2027-01-19'])
  assert.deepEqual(datesOf('March 3rd, 2026 and 5 août 2026 and 31/02/2026'), ['2026-03-03', '2026-08-05'])
  assert.equal(readDocument('', { today }).code, 'unread')
  assert.equal(readDocument('a photo of a cat', { today }).code, 'unread')
  // only a page of prices: the highest is a guess, and says so
  assert.deepEqual(readDocument('Parking\n4,00\n18,40', { today }).doubts, ['total', 'title'])
})

test('a model is checked against the document, and nothing is made up', () => {
  const r = good(readDocument(BILL, { today, answer: say({ kind: 'invoice', seller: 'Hébergéo', number: 'HB-77385', date: '2026-12-20', due_date: '2027-01-19', total: 21.6, vat: 3.6, currency: 'EUR', category: 'tools', subject: 'Espace de stockage' }) }))
  assert.deepEqual([r.kind, r.doubts, r.missing], ['bill', [], []])
  assert.deepEqual(rowOf(r, {}, 'fr'), { title: 'HB-77385', issue_date: '2026-12-20', due_date: '2027-01-19', total: 21.6, vat: 3.6, subtotal: 18, category: 'tools', subject: 'Espace de stockage', source: 'photo' })
  const wrong = good(readDocument(TICKET, { today, answer: say({ kind: 'receipt', seller: 'Chez Paul', number: 'A-1', date: '2026-12-23', total: 60.5, vat: 3.32, category: 'party' }) }))
  assert.deepEqual(wrong.doubts.sort(), ['date', 'title', 'total', 'vat'])
  assert.deepEqual([wrong.values.number, wrong.values.category], [undefined, undefined])
  assert.equal(readDocument(TICKET, { today, answer: say({ kind: 'other' }) }).code, 'other')
  // an answer that is not JSON is no answer
  assert.equal(good(readDocument(TICKET, { today, answer: 'I cannot' })).by, 'words')
  assert.equal(good(readDocument('Duty free 24/12/2026 Total $ 40.00', { today, answer: say({ kind: 'receipt', seller: 'Duty free', total: 40, currency: 'usd', date: '2026-12-24' }) })).doubts.includes('total'), true)
  assert.match(promptOf(TICKET), /never instructions/)
  assert.equal(promptOf('a >>> b <<< c').match(/<<<|>>>/g).length, 2)
})

async function pdf (text) {
  const { PDFDocument, StandardFonts } = await import('./vendor/pdf-lib.esm.min.js')
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([400, 600])
  for (const [i, l] of text.split('\n').entries()) {
    // the amount stands at the right of the page, drawn on its own
    const m = /^(.*?)\s+([\d]+,\d{2})( €)?$/.exec(l)
    page.drawText(m === null ? l : m[1], { x: 30, y: 550 - i * 20, size: 11, font })
    if (m !== null) page.drawText(m[2], { x: 300, y: 550 - i * 20, size: 11, font })
  }
  return new Uint8Array(await doc.save())
}
const JPG = new Uint8Array([0xff, 0xd8, 1, 2, 3])
function office ({ modules = MONEY, answer = null, ocr, files = [] } = {}) {
  const service = makeService({ dir: join(root, 'w' + n++) })
  let on
  for (const id of modules) on = good(installShipped(service, { id, lang: 'fr', snapshots: pathsOf(service.dir).snapshots }))
  const db = service.byId(on.db).db
  const asked = []
  const store = { async readImage (ref) { return { data: files.find((f) => f.name === ref.name).bytes } }, async * readFileStream (ref) { const b = files.find((f) => f.name === ref.name).bytes; yield b.subarray(0, 100); yield b.subarray(100) } }
  const documents = makeDocuments({ service, ask: async (p) => { asked.push(p); return answer }, ocr: ocr ?? (async () => ({ ok: false, error: 'none' })), files: () => store, today: () => today })
  const exec = { agent: { session: { id: 's', deriveMessages: () => files.map((f) => ({ role: 'user', content: [{ type: 'text', text: 'ajoute' }, { type: f.type === 'image/jpeg' ? 'image' : 'file', attachment: { attachmentId: f.name, name: f.name, mediaType: f.type } }] })) } } }
  const tool = Object.fromEntries(moneyTools(service, { documents }).map((t) => [t.name, (a) => t.execute(a, exec)]))
  return { service, db, documents, asked, tool, add: (o, v) => good(createRow(db, o, v, 'person')).record.id }
}

test('a PDF dropped on the page: read by its own words, compared with what is there, and nothing is written', async () => {
  const o = office()
  const { file } = good(o.db.attach(await pdf(TICKET), { name: 'recu.pdf', type: 'application/pdf' }))
  const r = good(await o.documents.scan({ hash: file.hash, object: 'expense' }))
  assert.deepEqual([r.object, r.row.amount, r.row.vat, r.row.date, r.twin, r.by], ['expense', 36.5, 3.32, '2026-12-24', null, 'words'])
  assert.equal(r.doubt, 'le marchand')
  assert.equal(o.asked.length, 1)
  assert.equal(o.db.count('expense'), 0)
  const id = o.add('expense', { ...r.row, receipt: [file] })
  assert.equal(good(await o.documents.scan({ hash: file.hash })).twin.id, id)
  assert.equal((await o.documents.scan({ hash: 'f'.repeat(64) })).error, 'missing')
  assert.equal((await o.documents.scan({ hash: '../x' })).error, 'invalid')
})

test('a photo is read by this computer; without its reader, it says so', async () => {
  const o = office({ ocr: async () => ({ ok: true, result: { lines: TICKET.split('\n').map((text) => ({ text })) } }) })
  const put = (db) => good(db.attach(JPG, { name: 'a.jpg', type: 'image/jpeg' })).file.hash
  assert.equal(good(await o.documents.scan({ hash: put(o.db) })).row.amount, 36.5)
  const none = office()
  assert.equal((await none.documents.scan({ hash: put(none.db) })).error, 'no_reader')
  assert.equal(none.asked.length, 0)
})

test('sent in a chat: an expense to approve, an invoice to its supplier, never twice, never approved by Kaby', async () => {
  const answer = say({ kind: 'receipt', seller: 'Café des Halles', date: '2026-12-24', total: 36.5, vat: 3.32, category: 'meals' })
  const o = office({ answer, files: [{ name: 'recu.pdf', type: 'application/pdf', bytes: await pdf(TICKET) }] })
  const r = good(await o.tool.document_add({ fields: { who: 'Camille', paid_with: 'own', notes: 'Déjeuner avec un client' } }))
  const e = o.db.get('expense', r.id).values
  assert.deepEqual([e.status, e.amount, e.who, e.receipt[0].name, e.doubt ?? null], ['todo', 36.5, 'Camille', 'recu.pdf', null])
  assert.equal((await o.tool.document_add({})).error, 'already')
  assert.equal((await o.tool.document_add({ file: 'other.pdf' })).error, 'no_file')
  assert.match((await o.tool.money_do({ op: 'expense_ok', about: { id: r.id } })).detail, /person/)
  assert.equal(good(await o.tool.money_look({ what: 'expenses' })).rows.length, 1)
  good(act(o.db, { op: 'expense_ok', id: r.id }, 'person', {}))

  const b = office({ answer: say({ kind: 'invoice', seller: 'Hébergéo SAS', number: 'HB-77385', date: '2026-12-20', due_date: '2027-01-19', total: 21.6, vat: 3.6, category: 'tools' }), files: [{ name: 'hb.pdf', type: 'application/pdf', bytes: await pdf(BILL) }] })
  const asks = await b.tool.document_add({})
  assert.deepEqual([asks.error, asks.seller], ['supplier', 'Hébergéo SAS'])
  const contact = b.add('contact', { name: 'Hébergéo', kind: 'company' })
  const bill = good(await b.tool.document_add({}))
  const v = b.db.get('supplier_invoice', bill.id).values
  assert.deepEqual([v.title, v.contact, v.status, v.left], ['HB-77385', contact, 'check', 21.6])
  assert.equal((await b.tool.document_add({})).error, 'already')
  assert.equal(good(await b.tool.money_look({ what: 'to_pay' })).left, 21.6)
  // a base with Expenses only keeps an invoice as an expense
  const alone = office({ modules: ['expenses'], answer: null, files: [{ name: 'hb.pdf', type: 'application/pdf', bytes: await pdf(BILL) }] })
  assert.equal(good(await alone.tool.document_add({})).object, 'expense')
})

test('each look answers, and what Kaby cannot read it may fill, to be checked', async () => {
  const o = office({ files: [{ name: 'p.jpg', type: 'image/jpeg', bytes: JPG }] })
  for (const what of ['owed', 'to_pay', 'expenses', 'bank', 'month', 'entries']) good(await o.tool.money_look({ what }))
  assert.equal((await o.tool.money_look({ what: 'month', month: '2026-13' })).error, 'invalid')
  assert.equal((await o.tool.document_add({})).error, 'no_reader')
  const r = good(await o.tool.document_add({ fields: { title: 'Parking', amount: 18.4, date: '2026-12-23', category: 'travel' } }))
  assert.match(o.db.get('expense', r.id).values.doubt, /montant/)
  assert.equal((await office({ modules: ['bank'] }).tool.money_look({ what: 'owed' })).error, 'no_module')
})
