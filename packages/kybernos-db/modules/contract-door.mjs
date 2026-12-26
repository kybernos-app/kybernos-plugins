// A contract on paper: made into a PDF and prepared for signature through the e-signature that is already there (esign/service.mjs), or the letter that ends it.
//
//   act({ db, op: 'sign', id, signers: [{ name, email?, contactId? }] }, sign) → { ok, request } : a draft, that the person reads, places and sends from the signatures' own screen
//   act({ db, op: 'letter', id, text }, sign)                                  → { ok, name, pdf (base64) } : nothing is sent and nothing is written
//
// The rows are read and written through `api`, with the rights of whoever asks. The evidence of a signature lives in the business base only (modules/signatures.mjs).

import { textPdf } from '../esign/text-pdf.mjs'
import { readBusiness } from './engine.mjs'
import { pathsOf } from './host.mjs'

const no = (error, message) => ({ ok: false, error, message })
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

export function makeContractDoor ({ api, service, signatures, now = Date.now }) {
  const open = (b, sign) => api.team({ db: b.db, op: 'contract_open', id: b.id }, sign)

  async function forSignature (b, sign) {
    if (signatures === null) return no('unavailable', 'the e-signature is not available')
    if (readBusiness(pathsOf(service.dir).business).db !== b.db) return no('not_business', 'only a contract of the business base can be signed here')
    const c = open(b, sign)
    if (!c.ok) return c
    if (c.request !== null) return { ok: true, request: c.request, again: true }
    const signers = (Array.isArray(b.signers) ? b.signers : []).filter((s) => plain(s) && typeof s.name === 'string' && s.name.trim() !== '').slice(0, 20)
    if (signers.length === 0) return no('no_signers', 'say who signs')
    let document
    let fields = []
    if (c.file !== null) {
      const got = api.file({ db: b.db, object: 'contract', id: b.id, field: 'document', hash: c.file })
      if (!got.ok) return got
      document = got.bytes
    } else {
      const made = await textPdf({ title: c.title, text: c.body, signers: signers.map((s) => s.name.trim()), at: new Date(now()) })
      if (!made.ok) return no(made.code, made.message)
      document = made.bytes
      fields = made.places
    }
    const r = await signatures.create({ document, title: c.title, signers, fields, lang: b.lang === 'fr' ? 'fr' : 'en', by: 'person' })
    if (!r.ok) return no(r.code || r.error, r.message)
    const linked = api.team({ db: b.db, op: 'contract_asked', id: b.id, record: r.recordId }, sign)
    if (!linked.ok) { signatures.cancel(r.requestId); return linked }
    return { ok: true, request: r.requestId }
  }

  return {
    async act (body, sign) {
      const b = plain(body) ? body : {}
      if (b.op === 'sign') return forSignature(b, sign)
      if (b.op !== 'letter') return no('invalid', 'no such gesture')
      const c = open(b, sign)
      if (!c.ok) return c
      const made = await textPdf({ title: '', text: b.text, at: new Date(now()) })
      return made.ok ? { ok: true, name: 'lettre-' + new Date(now()).toISOString().slice(0, 10) + '.pdf', pdf: Buffer.from(made.bytes).toString('base64') } : no(made.code, made.message)
    },
  }
}
