// kybernos-db — what an agent may do with e-signatures (the spec, §4.6): prepare a draft, and read where requests stand. Nothing else.
//
//   signature_draft    a draft from a PDF of the chat's folder, its signers and, if it can, their places   (free once the module is on; the first one asks to turn it on)
//   signature_status   where the requests stand: a title, a status, who has signed                          (read)
//
// There is no tool to send, to renew or read a link, to open a signing page, to fill a field or to sign, and there must never be one: sending is a person's approval on the screen, and a
// signature is a person's own. What these tools answer holds no token, no link, no drawing, no value of a field, no e-mail and no network address.

import { closeSync, fstatSync, openSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative } from 'node:path'
import { MAX_ATTACHMENT_BYTES } from '../core/index.mjs'

export const ESIGN_NAMES = ['signature_draft', 'signature_status']
const TEXT = (text) => [{ type: 'text', text }]
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const problem = (error, detail) => ({ ok: false, error, detail })

/** The folder of the chat this call comes from, or null. */
const folderOf = (exec) => { try { const c = exec.agent.session.header.cwd; return typeof c === 'string' && isAbsolute(c) ? c : null } catch (e) { return null } }

/** The bytes of a PDF inside `folder` (links followed, so one that leads out of it is outside), or a problem. */
export function readPdfIn (folder, path) {
  if (folder === null) return problem('no_folder', 'this chat has no folder to read a document from')
  if (typeof path !== 'string' || path === '' || path.includes('\0')) return problem('path', '`path` is the PDF, in this chat\'s folder')
  let fd = null
  try {
    const root = realpathSync(folder)
    const file = realpathSync(isAbsolute(path) ? path : join(root, path))
    const inside = relative(root, file)
    if (inside === '' || inside.startsWith('..') || isAbsolute(inside)) return problem('outside', 'the document must be in this chat\'s folder')
    fd = openSync(file, 'r')
    const s = fstatSync(fd)
    if (!s.isFile()) return problem('path', 'not a file')
    if (s.size > MAX_ATTACHMENT_BYTES) return problem('too-big', 'a document is at most ' + MAX_ATTACHMENT_BYTES + ' bytes')
    return { ok: true, bytes: readFileSync(fd) }
  } catch (e) { return problem('path', 'this document cannot be read') } finally { if (fd !== null) { try { closeSync(fd) } catch (e) { /* closed */ } } }
}

/** What an agent reads of a request. The one place that chooses it: every key is named here. */
const seen = (r) => ({
  id: r.id, title: r.title, status: r.status, created: r.createdAt, completed: r.completedAt,
  signers: r.signers.map((s) => ({ name: s.name, signed: s.signed })),
})
const line = (r) => '« ' + (r.title || 'Untitled') + ' » (' + r.id + '): ' + r.status + ', ' + r.signers.filter((s) => s.signed).length + '/' + r.signers.length + ' signed'

/** `signatures` is the e-signature service (esign/service.mjs). */
export function esignTools (signatures) {
  const draft = {
    name: 'signature_draft',
    description: 'Prepares a DRAFT for a simple electronic signature from a PDF of this chat\'s folder: a title, the signers, and where each signs if you know. Nothing is sent: the person opens it in Apps › Signature requests, checks the places, '
      + 'approves and gets the links. You cannot send, sign, or see a signing link, and you must not try to. A PDF that already carries a digital signature is refused (signing again would break it).',
    parameters: {
      type: 'object', additionalProperties: false, required: ['path', 'signers'],
      properties: {
        path: { type: 'string', description: 'The PDF, in this chat\'s folder.' },
        title: { type: 'string', description: 'What the signer reads at the top, such as « Quote 42 ».' },
        signers: { type: 'array', description: 'Who must sign, 1 to 20: `contact`, the id of a contact of the base (their name and e-mail are read there), or a `name` and an `email` the person gave you.', items: { type: 'object', additionalProperties: false, properties: { contact: { type: 'string' }, name: { type: 'string' }, email: { type: 'string' } } } },
        fields: {
          type: 'array', description: 'Optional places. `signer` is a position in `signers` (0 first). `page` starts at 1; `x`, `y`, `w`, `h` are percentages of the page from its top left corner. Leave them out when you are not sure: the person places them on the screen.',
          items: { type: 'object', additionalProperties: false, required: ['signer', 'kind', 'page', 'x', 'y', 'w', 'h'], properties: { signer: { type: 'integer' }, kind: { type: 'string', enum: ['signature', 'date', 'name', 'text'] }, page: { type: 'integer' }, x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' } } },
        },
      },
    },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
      render: (a, v) => TEXT(v.ok ? 'Draft ready: ' + line(v.request) + '. It waits for the person in Apps › Signature requests: only they can send it.' : 'No draft: ' + v.error + (v.detail ? ' — ' + v.detail : '')),
    },
    async execute (args, exec) {
      const a = plain(args) ? args : {}
      const people = Array.isArray(a.signers) ? a.signers.filter(plain) : []
      if (people.length === 0) return problem('signers', 'say who must sign')
      const file = readPdfIn(folderOf(exec), a.path)
      if (!file.ok) return file
      const fields = (Array.isArray(a.fields) ? a.fields.filter(plain) : []).map((f) => ({ signerIndex: Number.isInteger(f.signer) ? f.signer : -1, kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h }))
      const made = await signatures.create({ document: file.bytes, title: a.title, signers: people.map((s) => ({ ...(typeof s.contact === 'string' ? { contactId: s.contact } : {}), name: s.name, email: s.email })), fields, by: 'agent' })
      if (!made.ok) return problem(made.code || made.error || 'failed', made.message)
      return { ok: true, request: seen(signatures.request(made.requestId).request) }
    },
  }
  const status = {
    name: 'signature_status',
    description: 'Where the signature requests stand, newest first: title, status (draft, sent, viewed, completed, declined, cancelled) and who has signed. Give `id` for one. It never holds a link, an e-mail or what was signed.',
    parameters: { type: 'object', additionalProperties: false, properties: { id: { type: 'string', description: 'The id of one request.' } } },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
      render: (a, v) => TEXT(!v.ok ? 'Not read: ' + v.error : v.requests.length === 0 ? 'No signature request.' : v.requests.map(line).join('\n')),
    },
    async execute (args) {
      if (!signatures.started()) return { ok: true, requests: [] }
      const id = plain(args) && typeof args.id === 'string' ? args.id : null
      if (id === null) return { ok: true, requests: signatures.requests().requests.slice(0, 100).map(seen) }
      const r = signatures.request(id)
      return r.ok ? { ok: true, requests: [seen(r.request)] } : problem('missing', 'no such request')
    },
  }
  return [draft, status]
}

const CARD = {
  en: 'Add « E-signatures » to your base, to keep the documents to sign and where they stand. A copy of the base is kept first. Nothing is sent to anyone.',
  fr: 'Ajouter « Signatures électroniques » à ta base, pour garder les documents à signer et leur suivi. Une copie de la base est gardée avant. Rien n’est envoyé à personne.',
}
/** The card of the first draft: it adds a module to the base, and that is the person's to accept, like any other module. Null once the module is on. */
export function esignGate (signatures, exec) {
  if (!plain(exec) || exec.name !== 'signature_draft' || signatures.started()) return null
  return { kind: 'ask', reason: CARD.en, displayReason: { ...CARD } }
}
