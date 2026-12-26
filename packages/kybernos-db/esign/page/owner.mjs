// The owner's side of the e-signature, in the Apps page: the requests, a new one, the signers and their places on the document, the person's approval, the local links, what came of it.
//
// The Apps page (client.js) imports this module when the « Signature requests » table is opened and hands it its own tools: React, its words (`kt`), its way to the host (`call`). It is
// served behind DSH's signed session (esign/routes.mjs), like every byte it reads.
//
// Sending is an approval: the summary shows what the HOST says the draft is, and `send` carries the digest of exactly that; if anything moved, the host refuses and nothing leaves. The
// links are seen once: they stay in this page's memory, are never drawn as text, and are gone when the request is left.

const KINDS = { signature: { w: 32, h: 7 }, date: { w: 18, h: 3.4 }, name: { w: 30, h: 3.4 }, text: { w: 30, h: 3.4 } }
const HUES = [214, 268, 142, 28, 332, 176, 4, 48]
const MIN = { w: 5, h: 1.6 }
const FILE_MAX = 25 * 1024 * 1024
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const round = (n) => Math.round(n * 100) / 100
/** A place kept inside its page. */
export const within = (f) => { const w = clamp(f.w, MIN.w, 100); const h = clamp(f.h, MIN.h, 100); return { ...f, w: round(w), h: round(h), x: round(clamp(f.x, 0, 100 - w)), y: round(clamp(f.y, 0, 100 - h)) } }
/** What `save` sends: the signers in order, each field pointing at its signer by position. */
export const payloadOf = (d) => ({
  title: d.title,
  signers: d.signers.map((s) => ({ ...(s.id ? { id: s.id } : {}), ...(s.contactId ? { contactId: s.contactId } : {}), name: s.name, email: s.email })),
  fields: d.fields.map((f) => { const i = d.signers.findIndex((s) => s.key === f.signer); return { ...(i >= 0 ? { signerIndex: i } : {}), kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h } }),
})
/** A draft as the editor holds it, from the request the host gave. */
export const draftOf = (r) => ({
  title: r.title || '',
  signers: r.signers.map((s) => ({ key: s.id, id: s.id, contactId: s.contactId, name: s.name || '', email: s.email || '' })),
  fields: r.fields.map((f) => ({ key: f.id, signer: f.signerId, kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h })),
})

export const CSS = `
.kbes{display:flex;flex-direction:column;gap:14px;min-width:0}
.kbes h3{margin:0;font-size:16px;font-weight:650;overflow-wrap:anywhere}
.kbes h4{margin:0;font-size:13px;font-weight:650}
.kbes p{margin:0;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kbes-head{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.kbes-head .sp{flex:1 1 220px;min-width:0}
.kbes-list{list-style:none;margin:0;padding:0;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;overflow:hidden}
.kbes-list li+li{border-top:1px solid var(--dsw-alias-border-l1)}
.kbes-row{display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;width:100%;min-height:56px;padding:10px 14px;border:none;background:transparent;color:inherit;text-align:start;cursor:pointer}
.kbes-row:hover{background:var(--dsw-alias-bg-layer-2)}
.kbes-row b{flex:1 1 200px;min-width:0;overflow-wrap:anywhere;font-weight:600}
.kbes-row small{color:var(--dsw-alias-label-secondary);font-size:12px}
.kbes-st{display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 10px;border-radius:999px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font-size:12px;white-space:nowrap}
.kbes-st i{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-label-tertiary)}
.kbes-st[data-status=sent] i,.kbes-st[data-status=viewed] i{background:var(--dsw-alias-brand-primary)}
.kbes-st[data-status=completed] i{background:var(--dsw-alias-state-success-primary,#2f9e6b)}
.kbes-st[data-status=declined] i{background:var(--dsw-alias-state-error-primary)}
.kbes-card{display:flex;flex-direction:column;gap:12px;padding:16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);min-width:0}
.kbes-card label{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:600}
.kbes-card .kbtb-in,.kbes-card .kbtb-sel{width:100%;height:36px}
.kbes-new{max-width:560px}
.kbes-acts{display:flex;flex-wrap:wrap;gap:8px}
.kbes-err{color:var(--dsw-alias-state-error-primary)!important}
.kbes-edit{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:16px;align-items:start}
.kbes-side{position:sticky;top:8px;display:flex;flex-direction:column;gap:12px;min-width:0}
.kbes-pages{display:grid;gap:12px;min-width:0}
.kbes-page{position:relative;width:100%;background:#fff;border:1px solid var(--dsw-alias-border-l2);border-radius:4px;overflow:hidden}
.kbes-page canvas{display:block;width:100%;height:100%}
.kbes-box{position:absolute;display:flex;align-items:center;justify-content:center;padding:0;border:1.5px solid hsl(var(--h) 65% 42%);border-radius:3px;background:hsl(var(--h) 75% 50% / .14);color:hsl(var(--h) 70% 26%);font-size:11px;font-weight:600;line-height:1.1;overflow:hidden;white-space:nowrap;cursor:move;touch-action:none;user-select:none}
.kbes-box.on{box-shadow:0 0 0 2px hsl(var(--h) 65% 42%)}
.kbes-box.free{border-style:dashed}
.kbes-grip{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;touch-action:none;background:linear-gradient(135deg,transparent 50%,hsl(var(--h) 65% 42%) 50%)}
.kbes-people{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.kbes-people li{display:flex;align-items:center;gap:8px;min-width:0}
.kbes-who{flex:1;min-width:0;display:flex;align-items:center;gap:8px;min-height:40px;padding:6px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:transparent;color:inherit;text-align:start;cursor:pointer}
.kbes-who[aria-pressed=true]{border-color:hsl(var(--h) 65% 45%);background:hsl(var(--h) 75% 50% / .1)}
.kbes-who.static{cursor:default}
.kbes-who i{flex:none;width:10px;height:10px;border-radius:50%;background:hsl(var(--h) 65% 45%)}
.kbes-who span{min-width:0;display:flex;flex-direction:column;overflow-wrap:anywhere}
.kbes-who small{color:var(--dsw-alias-label-secondary);font-size:12px}
.kbes-kinds{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.kbes-two{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.kbes-veil{position:fixed;inset:0;z-index:60;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.45)}
.kbes-dialog{width:min(520px,100%);max-height:88vh;overflow:auto;box-shadow:0 18px 50px rgba(0,0,0,.35)}
.kbes-dialog .check{flex-direction:row;align-items:flex-start;gap:10px;font-size:13px;font-weight:400;cursor:pointer}
.kbes-dialog .check input{flex:none;width:18px;height:18px;margin:1px 0 0}
.kbes-hash{font-family:ui-monospace,Menlo,monospace;font-size:11px;overflow-wrap:anywhere}
@container kbtb-page (max-width:860px){.kbes-edit{grid-template-columns:minmax(0,1fr)}.kbes-side{position:static;order:-1}}
`

/** `kit` is what the Apps page lends: `{ React, kt, call, qs, base, svg, stamp }`. Gives `{ Screen }`. */
export function build ({ React, kt: translate, call, qs, base, svg, stamp }) {
  const kt = (fr, en) => translate(fr, en)
  const h = React.createElement
  const { useState, useEffect, useRef, useCallback } = React
  const STATUS = () => ({ draft: kt('Brouillon', 'Draft'), sent: kt('Envoyée', 'Sent'), viewed: kt('Ouverte', 'Opened'), completed: kt('Signée', 'Signed'), declined: kt('Refusée', 'Declined'), cancelled: kt('Annulée', 'Cancelled') })
  const KIND = () => ({ signature: kt('Signature', 'Signature'), date: kt('Date', 'Date'), name: kt('Nom', 'Name'), text: kt('Texte', 'Text') })
  const untitled = (r) => r.title || kt('Document sans titre', 'Untitled document')
  const errorOf = (r) => {
    const code = r && (r.error || r.code)
    const known = {
      document: kt('Ce fichier n’est pas un PDF lisible sans mot de passe.', 'This file is not a PDF that opens without a password.'),
      'already-signed': kt('Ce PDF porte déjà une signature numérique. La signer ici la casserait : il n’a pas été ajouté.', 'This PDF already carries a digital signature. Signing it here would break it, so it was not added.'),
      'too-big': kt('Ce fichier dépasse 25 Mo.', 'This file is over 25 MB.'),
      changed: kt('Le brouillon a changé depuis ce résumé. Rien n’a été envoyé : relis-le.', 'The draft has changed since this summary. Nothing was sent: read it again.'),
      'local-only': kt('Le lien de signature ne s’ouvre que sur l’ordinateur où Kybernos tourne : envoie depuis cet ordinateur.', 'A signing link only opens on the computer Kybernos runs on: send from that computer.'),
      evidence: kt('Les preuves de ce document ne concordent plus. Il ne peut pas être utilisé.', 'The evidence of this document no longer matches. It cannot be used.'),
      'no-signers': kt('Ajoute au moins un signataire.', 'Add at least one signer.'), signer: kt('Un signataire n’est plus valable. Vérifie la liste.', 'A signer is no longer valid. Check the list.'),
      field: kt('Une zone sort de sa page. Replace-la.', 'A place is outside its page. Move it back.'), status: kt('Cette demande a déjà avancé : regarde son état.', 'This request has already moved on: look at where it stands.'),
      missing: kt('Cette demande n’existe plus.', 'This request no longer exists.'), network: kt('Le serveur local ne répond pas. Réessaie dans un instant.', 'The local server does not answer. Try again in a moment.'),
      'sign-in required': kt('Ta session a expiré : recharge la page.', 'Your session has expired: reload the page.'), refused_on_phone: kt('Ceci se fait sur l’ordinateur, pas depuis le téléphone.', 'This is done on the computer, not from the phone.'),
    }
    return known[code] || kt('Ça n’a pas marché. Réessaie.', 'That did not work. Try again.')
  }
  const Chip = ({ status }) => h('span', { className: 'kbes-st', 'data-status': status }, h('i', { 'aria-hidden': 'true' }), STATUS()[status] || status)
  const hue = (i) => ({ '--h': i < 0 ? 0 : HUES[i % HUES.length] })
  const Err = ({ text }) => (text ? h('p', { className: 'kbes-err', role: 'alert', 'data-kb': 'esign-error' }, text) : null)
  const Btn = ({ kind = '', hook, ...rest }, ...children) => h('button', { type: 'button', className: 'kbtb-btn' + (kind ? ' ' + kind : ''), 'data-kb': hook, ...rest }, ...children)

  // ── the list ──
  const List = ({ requests, onOpen, onNew, onPlain }) => h(React.Fragment, null,
    h('div', { className: 'kbes-head' },
      h('p', { className: 'sp' }, kt('Signature électronique simple. Tu approuves chaque envoi ; Kaby peut préparer un brouillon, jamais l’envoyer ni signer.', 'Simple electronic signature. You approve each sending; Kaby can prepare a draft, never send it or sign.')),
      h('button', { type: 'button', className: 'kbtb-link flat', 'data-kb': 'esign-plain', onClick: onPlain }, kt('Voir la table', 'See the table')),
      Btn({ kind: 'primary', hook: 'esign-new', onClick: onNew }, svg('plus', 14), kt('Faire signer un document', 'Get a document signed'))),
    requests.length === 0
      ? h('div', { className: 'kbtb-empty big', 'data-kb': 'esign-none' }, h('b', null, kt('Aucun document à signer', 'No document to sign yet')), h('span', null, kt('Ajoute un PDF, dis qui signe et où, puis approuve.', 'Add a PDF, say who signs and where, then approve.')))
      : h('ul', { className: 'kbes-list', 'data-kb': 'esign-list' }, requests.map((r) => h('li', { key: r.id }, h('button', { type: 'button', className: 'kbes-row', 'data-kb': 'esign-row', 'data-status': r.status, onClick: () => onOpen(r.id) },
        h('b', null, untitled(r)),
        h('small', null, r.signers.length === 0 ? kt('Pas encore de signataire', 'No signer yet') : r.signers.map((s) => s.name).join(', ')),
        h('small', null, r.status === 'draft' ? stamp(r.createdAt) : r.signers.filter((s) => s.signed).length + '/' + r.signers.length + ' ' + kt('signé', 'signed')),
        h(Chip, { status: r.status }))))))

  // ── a new one: the PDF and its name ──
  const base64 = (file) => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(',')[1] || ''); r.onerror = () => reject(new Error('read')); r.readAsDataURL(file) })
  const NewRequest = ({ onMade, onBack }) => {
    const [file, setFile] = useState(null)
    const [title, setTitle] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const pick = (f) => { setError(''); setFile(f || null); if (f && title.trim() === '') setTitle(f.name.replace(/\.pdf$/i, '')) }
    const make = async (e) => {
      e.preventDefault()
      if (file === null || busy) return
      if (file.size > FILE_MAX) { setError(errorOf({ error: 'too-big' })); return }
      setBusy(true)
      let r
      try { r = await call('POST', '/esign/create', { title, document: await base64(file), signers: [], fields: [] }) } catch (x) { r = { ok: false, error: 'document' } }
      setBusy(false)
      if (r.ok) onMade(r.requestId); else setError(errorOf(r))
    }
    return h('form', { className: 'kbes-card kbes-new', onSubmit: make, 'data-kb': 'esign-form' },
      h('h3', null, kt('Nouveau document à signer', 'New document to sign')),
      h('label', null, kt('Document (PDF, 25 Mo au plus)', 'Document (PDF, 25 MB at most)'), h('input', { type: 'file', accept: 'application/pdf,.pdf', 'data-kb': 'esign-file', onChange: (e) => pick(e.target.files && e.target.files[0]) })),
      h('label', null, kt('Titre, lu par les signataires', 'Title, read by the signers'), h('input', { type: 'text', className: 'kbtb-in', maxLength: 200, value: title, 'data-kb': 'esign-title', onChange: (e) => setTitle(e.target.value) })),
      h(Err, { text: error }),
      h('div', { className: 'kbes-acts' }, h('button', { type: 'submit', className: 'kbtb-btn primary', disabled: file === null || busy, 'data-kb': 'esign-create' }, busy ? kt('Ajout…', 'Adding…') : kt('Continuer', 'Continue')), Btn({ hook: 'esign-back', onClick: onBack }, kt('Annuler', 'Cancel'))))
  }

  // ── the document, page by page, with whatever is laid over each ──
  let pdfLib = null
  const loadPdf = () => (pdfLib = pdfLib || import(base + '/vendor/pdf.min.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = base + '/vendor/pdf.worker.min.mjs'; return m }, (e) => { pdfLib = null; throw e }))
  const PageView = ({ page, number, total, onSeen, children }) => {
    const holder = useRef(null)
    const canvas = useRef(null)
    const size = page.getViewport({ scale: 1 })
    useEffect(() => {
      let task = null
      let drawn = 0
      let near = false
      const draw = () => {
        const css = holder.current === null ? 0 : holder.current.clientWidth
        if (!near || css === 0 || css === drawn || canvas.current === null) return
        drawn = css
        if (task !== null) task.cancel()
        const view = page.getViewport({ scale: Math.min(css * Math.min(window.devicePixelRatio || 1, 2) / size.width, Math.sqrt(8e6 / (size.width * size.height))) })
        canvas.current.width = Math.round(view.width)
        canvas.current.height = Math.round(view.height)
        task = page.render({ canvasContext: canvas.current.getContext('2d'), viewport: view })
        task.promise.catch(() => {})
      }
      const eye = new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near) draw() }, { rootMargin: '800px 0px' })
      const seen = new IntersectionObserver(([e]) => onSeen(number, e.intersectionRatio * e.boundingClientRect.height), { threshold: [0, 0.25, 0.5, 0.75, 1] })
      const grow = new ResizeObserver(draw)
      eye.observe(holder.current); seen.observe(holder.current); grow.observe(holder.current)
      return () => { eye.disconnect(); seen.disconnect(); grow.disconnect(); if (task !== null) task.cancel() }
    }, [page])
    return h('div', { className: 'kbes-page', ref: holder, role: 'group', 'aria-label': kt('Page ' + number + ' sur ' + total, 'Page ' + number + ' of ' + total), style: { aspectRatio: size.width + ' / ' + size.height } }, h('canvas', { ref: canvas, 'aria-hidden': 'true' }), children)
  }
  const usePages = (id) => {
    const [state, setState] = useState({ pages: null, error: '' })
    useEffect(() => {
      let off = false
      let doc = null
      ;(async () => {
        try {
          const res = await fetch(base + '/esign/original' + qs({ requestId: id }), { cache: 'no-store', credentials: 'same-origin' })
          if (!res.ok) { const r = await res.json().catch(() => ({ error: 'network' })); if (!off) setState({ pages: null, error: errorOf(r) }); return }
          const bytes = new Uint8Array(await res.arrayBuffer())
          doc = await (await loadPdf()).getDocument({ data: bytes, isEvalSupported: false, enableXfa: false, verbosity: 0 }).promise
          const pages = []
          for (let n = 1; n <= doc.numPages; n += 1) pages.push(await doc.getPage(n))
          if (!off) setState({ pages, error: '' })
        } catch (e) { if (!off) setState({ pages: null, error: kt('Le document ne s’affiche pas.', 'The document cannot be shown.') }) }
      })()
      return () => { off = true; if (doc !== null) doc.destroy() }
    }, [id])
    return state
  }

  /** One place on a page: moved with the pointer or the arrows, resized by its corner or with Shift and the arrows, taken off with Delete. */
  const Box = ({ f, label, index, on, onPick, onMove, onDrop }) => {
    const start = useRef(null)
    const down = (resize) => (e) => {
      if (e.button !== undefined && e.button !== 0) return
      e.stopPropagation()
      const page = e.currentTarget.closest('.kbes-page').getBoundingClientRect()
      start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, f, resize, w: page.width, h: page.height }
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch (x) { /* a pointer that is gone */ }
      onPick()
    }
    const move = (e) => {
      const s = start.current
      if (s === null || s.id !== e.pointerId) return
      e.stopPropagation()
      const dx = (e.clientX - s.x) / s.w * 100
      const dy = (e.clientY - s.y) / s.h * 100
      onMove(within(s.resize ? { ...s.f, w: Math.min(s.f.w + dx, 100 - s.f.x), h: Math.min(s.f.h + dy, 100 - s.f.y) } : { ...s.f, x: s.f.x + dx, y: s.f.y + dy }))
    }
    const up = () => { start.current = null }
    const key = (e) => {
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onDrop(); return }
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (step === undefined) return
      e.preventDefault()
      onMove(within(e.shiftKey ? { ...f, w: f.w + step[0], h: f.h + step[1] } : { ...f, x: f.x + step[0], y: f.y + step[1] }))
    }
    return h('div', { role: 'button', tabIndex: 0, className: 'kbes-box' + (on ? ' on' : '') + (index < 0 ? ' free' : ''), 'data-kb': 'esign-box', 'data-kind': f.kind, 'aria-pressed': on ? 'true' : 'false', 'aria-label': label, title: label,
      style: { ...hue(index), left: f.x + '%', top: f.y + '%', width: f.w + '%', height: f.h + '%' }, onFocus: onPick, onKeyDown: key, onPointerDown: down(false), onPointerMove: move, onPointerUp: up, onPointerCancel: up },
    KIND()[f.kind], h('span', { className: 'kbes-grip', 'aria-hidden': 'true', onPointerDown: down(true), onPointerMove: move, onPointerUp: up, onPointerCancel: up }))
  }

  // ── the person's approval ──
  const Approve = ({ request, busy, error, onYes, onNo }) => {
    const [read, setRead] = useState(false)
    const box = useRef(null)
    useEffect(() => {
      const before = document.activeElement
      if (box.current !== null) box.current.focus()
      const onKey = (e) => {
        if (e.key === 'Escape') { e.stopPropagation(); onNo() }
        if (e.key !== 'Tab' || box.current === null) return
        const all = [...box.current.querySelectorAll('button:not([disabled]),input')]
        const last = all[all.length - 1]
        if (e.shiftKey && (document.activeElement === all[0] || document.activeElement === box.current)) { e.preventDefault(); last.focus() } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); all[0].focus() }
      }
      document.addEventListener('keydown', onKey, true)
      return () => { document.removeEventListener('keydown', onKey, true); try { before.focus() } catch (e) { /* gone */ } }
    }, [])
    const free = request.fields.filter((f) => f.signerId === null).length
    return h('div', { className: 'kbes-veil' }, h('div', { className: 'kbes-card kbes-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'kbes-approve', tabIndex: -1, ref: box, 'data-kb': 'esign-approve' },
      h('h3', { id: 'kbes-approve' }, kt('Approuver et créer les liens ?', 'Approve and create the links?')),
      h('p', null, h('b', null, untitled(request))),
      h('ul', { className: 'kbes-people' }, request.signers.map((s, i) => {
        const mine = request.fields.filter((f) => f.signerId === s.id)
        return h('li', { key: s.id }, h('span', { className: 'kbes-who static', style: hue(i) }, h('i', { 'aria-hidden': 'true' }), h('span', null, h('b', null, s.name), h('small', null, s.email || kt('sans e-mail', 'no email')),
          h('small', null, mine.length === 0 ? kt('Aucune zone : sa signature sera sur le certificat.', 'No place: their signature will be on the certificate.') : mine.map((f) => KIND()[f.kind] + ' p. ' + f.page).join(' · ')))))
      })),
      free > 0 ? h('p', null, kt(free + ' zone(s) sans signataire : le premier qui signe les remplit.', free + ' place(s) with no signer: whoever signs first fills them.')) : null,
      h('p', null, kt('Aucun e-mail n’est envoyé. Tu reçois un lien par signataire, qui ne s’ouvre que sur cet ordinateur et marche 30 jours. Après ça, le document ne peut plus être modifié.', 'No email is sent. You get one link per signer, which only opens on this computer and works for 30 days. After this, the document can no longer be changed.')),
      h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: read, 'data-kb': 'esign-approve-read', onChange: (e) => setRead(e.target.checked) }), h('span', null, kt('J’ai vérifié le document, les signataires et les zones.', 'I have checked the document, the signers and the places.'))),
      h(Err, { text: error }),
      h('div', { className: 'kbes-acts' }, Btn({ kind: 'primary', hook: 'esign-approve-yes', disabled: !read || busy, onClick: onYes }, busy ? kt('Création…', 'Creating…') : kt('Approuver', 'Approve')), Btn({ hook: 'esign-approve-no', disabled: busy, onClick: onNo }, kt('Revenir', 'Go back')))))
  }

  // ── a draft: who signs, and where ──
  let made = 0
  const newKey = () => 'n' + (made += 1)
  const Draft = ({ request, contacts, onSent, onBack, onDiscard }) => {
    const [d, setD] = useState(() => draftOf(request))
    const [who, setWho] = useState(() => (request.signers[0] ? request.signers[0].id : null))
    const [picked, setPicked] = useState(null)
    const [person, setPerson] = useState({ contactId: '', name: '', email: '' })
    const [state, setState] = useState('saved') // saved · dirty · saving · error
    const [error, setError] = useState('')
    const [approve, setApprove] = useState(null)
    const [busy, setBusy] = useState(false)
    const [gone, setGone] = useState(false)
    const { pages, error: docError } = usePages(request.id)
    const now = useRef(d)
    const version = useRef(0)
    const timer = useRef(null)
    const seen = useRef({})
    const chain = useRef(Promise.resolve())
    const alive = useRef(true)
    now.current = d

    /** Sends the draft as it is now; one save at a time, in order. Gives the host's answer. */
    const save = () => {
      clearTimeout(timer.current)
      const run = async () => {
        const v = version.current
        const sentKeys = now.current.signers.map((s) => s.key)
        if (alive.current) setState('saving')
        const r = await call('POST', '/esign/save', { requestId: request.id, ...payloadOf(now.current) })
        if (!alive.current) return r
        if (!r.ok) { setState('error'); setError(errorOf(r)); return r }
        // a signer the host just met has an id now: kept, so the next save changes them instead of making another
        const idOf = Object.fromEntries(sentKeys.map((k, i) => [k, r.request.signers[i] && r.request.signers[i].id]))
        setD((x) => ({ ...x, signers: x.signers.map((s) => (s.id || !idOf[s.key] ? s : { ...s, id: idOf[s.key] })) }))
        now.current = { ...now.current, signers: now.current.signers.map((s) => (s.id || !idOf[s.key] ? s : { ...s, id: idOf[s.key] })) }
        setError('')
        setState(version.current === v ? 'saved' : 'dirty')
        return r
      }
      chain.current = chain.current.then(run, run)
      return chain.current
    }
    const change = (fn) => { version.current += 1; setD((x) => { const y = fn(x); now.current = y; return y }); setState('dirty'); clearTimeout(timer.current); timer.current = setTimeout(save, 700) }
    useEffect(() => { alive.current = true; return () => { alive.current = false; clearTimeout(timer.current); if (version.current > 0 && pending.current) save() } }, [])
    const pending = useRef(false)
    pending.current = state === 'dirty'

    const total = pages === null ? 0 : pages.length
    const onSeen = useCallback((n, ratio) => { seen.current[n] = ratio }, [])
    const pageNow = () => { const [best] = Object.entries(seen.current).sort((a, b) => b[1] - a[1]); return best && best[1] > 0 ? Number(best[0]) : 1 }
    const indexOf = (key) => d.signers.findIndex((s) => s.key === key)
    const add = (kind) => {
      const page = pageNow()
      const size = KINDS[kind]
      const k = newKey()
      const step = d.fields.filter((f) => f.page === page).length % 8
      change((x) => ({ ...x, fields: x.fields.concat([within({ key: k, signer: who, kind, page, ...size, x: 12 + step * 3, y: 40 + step * 5 })]) }))
      setPicked(k)
      setTimeout(() => { const e = document.querySelector('.kbes-box.on'); if (e !== null) e.focus({ preventScroll: true }) }, 0)
    }
    const setField = (key, patch) => change((x) => ({ ...x, fields: x.fields.map((f) => (f.key === key ? { ...f, ...patch } : f)) }))
    const drop = (key) => { setPicked(null); change((x) => ({ ...x, fields: x.fields.filter((f) => f.key !== key) })) }
    const addPerson = (e) => {
      e.preventDefault()
      const name = person.name.trim()
      if (name === '' || d.signers.length >= 20) return
      const k = newKey()
      change((x) => ({ ...x, signers: x.signers.concat([{ key: k, contactId: person.contactId || null, name, email: person.email.trim() }]) }))
      setWho(k)
      setPerson({ contactId: '', name: '', email: '' })
    }
    const removePerson = (key) => { change((x) => ({ ...x, signers: x.signers.filter((s) => s.key !== key), fields: x.fields.filter((f) => f.signer !== key) })); if (who === key) { const other = d.signers.find((s) => s.key !== key); setWho(other ? other.key : null) } }
    const pickContact = (id) => { const c = contacts.find((x) => x.id === id); setPerson(c === undefined ? { contactId: '', name: '', email: '' } : { contactId: c.id, name: String(c.values.name || ''), email: String(c.values.email || '') }) }

    const review = async () => { setError(''); const r = await save(); if (r.ok && alive.current) setApprove({ request: r.request, error: '' }) }
    const send = async () => {
      setBusy(true)
      const r = await call('POST', '/esign/send', { requestId: request.id, approve: approve.request.digest, confirm: true })
      if (!alive.current) return
      setBusy(false)
      if (r.ok) { version.current = 0; onSent(r.links) } else setApprove((a) => (a === null ? a : { ...a, error: errorOf(r) }))
    }
    const sel = d.fields.find((f) => f.key === picked)
    const nameOf = (key) => { const s = d.signers.find((x) => x.key === key); return s ? s.name : kt('premier qui signe', 'whoever signs first') }
    const STATE = { saved: kt('Brouillon enregistré', 'Draft saved'), dirty: kt('Modifié…', 'Changed…'), saving: kt('Enregistrement…', 'Saving…'), error: kt('Pas enregistré', 'Not saved') }
    return h(React.Fragment, null,
      h('div', { className: 'kbes-head' }, Btn({ hook: 'esign-back', onClick: onBack }, svg('chevL', 14), kt('Documents', 'Documents')), h('span', { className: 'sp', role: 'status', 'data-kb': 'esign-state', 'data-state': state }, STATE[state]),
        gone ? h('span', { className: 'kbes-acts' }, h('span', null, kt('Abandonner ce brouillon ?', 'Discard this draft?')), Btn({ kind: 'danger', hook: 'esign-discard-yes', onClick: onDiscard }, kt('Abandonner', 'Discard')), Btn({ hook: 'esign-discard-no', onClick: () => setGone(false) }, kt('Garder', 'Keep')))
          : Btn({ hook: 'esign-discard', onClick: () => setGone(true) }, kt('Abandonner…', 'Discard…')),
        Btn({ kind: 'primary', hook: 'esign-review', disabled: d.signers.length === 0 || pages === null, onClick: review }, kt('Relire et envoyer', 'Review and send'))),
      h(Err, { text: error || docError }),
      h('div', { className: 'kbes-edit' },
        h('div', { className: 'kbes-pages', 'data-kb': 'esign-pages' }, pages === null ? (docError ? null : h('p', { role: 'status' }, kt('Ouverture du document…', 'Opening the document…'))) : pages.map((page, i) => h(PageView, { key: i, page, number: i + 1, total, onSeen },
          d.fields.filter((f) => f.page === i + 1).map((f) => h(Box, { key: f.key, f, index: indexOf(f.signer), on: picked === f.key, label: KIND()[f.kind] + ', ' + nameOf(f.signer) + ', page ' + f.page, onPick: () => setPicked(f.key), onMove: (g) => setField(f.key, { x: g.x, y: g.y, w: g.w, h: g.h }), onDrop: () => drop(f.key) }))))),
        h('div', { className: 'kbes-side' },
          h('section', { className: 'kbes-card' },
            h('label', null, kt('Titre', 'Title'), h('input', { type: 'text', className: 'kbtb-in', maxLength: 200, value: d.title, 'data-kb': 'esign-draft-title', onChange: (e) => { const v = e.target.value; change((x) => ({ ...x, title: v })) } })),
            h('h4', null, kt('1. Qui signe', '1. Who signs')),
            d.signers.length > 0 ? h('ul', { className: 'kbes-people' }, d.signers.map((s, i) => h('li', { key: s.key },
              h('button', { type: 'button', className: 'kbes-who', style: hue(i), 'aria-pressed': who === s.key ? 'true' : 'false', 'data-kb': 'esign-signer', onClick: () => setWho(s.key) }, h('i', { 'aria-hidden': 'true' }), h('span', null, h('b', null, s.name), h('small', null, s.email || kt('sans e-mail', 'no email')))),
              h('button', { type: 'button', className: 'kbtb-ib', 'aria-label': kt('Retirer ', 'Remove ') + s.name, title: kt('Retirer', 'Remove'), 'data-kb': 'esign-signer-remove', onClick: () => removePerson(s.key) }, svg('x', 14))))) : null,
            h('form', { onSubmit: addPerson, className: 'kbes', 'data-kb': 'esign-person' },
              contacts.length > 0 ? h('label', null, kt('Un contact', 'A contact'), h('select', { className: 'kbtb-sel', value: person.contactId, 'data-kb': 'esign-contact', onChange: (e) => pickContact(e.target.value) }, h('option', { value: '' }, kt('Choisir…', 'Choose…')), contacts.map((c) => h('option', { key: c.id, value: c.id }, String(c.values.name || '?'))))) : null,
              h('label', null, kt('Nom', 'Name'), h('input', { type: 'text', className: 'kbtb-in', maxLength: 200, value: person.name, 'data-kb': 'esign-name', onChange: (e) => { const v = e.target.value; setPerson((x) => ({ ...x, name: v })) } })),
              h('label', null, kt('E-mail (facultatif)', 'Email (optional)'), h('input', { type: 'email', className: 'kbtb-in', maxLength: 254, value: person.email, 'data-kb': 'esign-email', onChange: (e) => { const v = e.target.value; setPerson((x) => ({ ...x, email: v })) } })),
              h('button', { type: 'submit', className: 'kbtb-btn', disabled: person.name.trim() === '', 'data-kb': 'esign-add-person' }, svg('plus', 14), kt('Ajouter ce signataire', 'Add this signer')))),
          h('section', { className: 'kbes-card' },
            h('h4', null, kt('2. Où', '2. Where')),
            h('p', null, d.signers.length === 0 ? kt('Ajoute d’abord un signataire.', 'Add a signer first.') : kt('Ajoute une zone pour ' + nameOf(who) + ' sur la page affichée, puis glisse-la à sa place (flèches pour déplacer, Maj + flèches pour agrandir).', 'Add a place for ' + nameOf(who) + ' on the page in view, then drag it (arrows to move, Shift + arrows to resize).')),
            h('div', { className: 'kbes-kinds' }, Object.keys(KINDS).map((k) => h('button', { key: k, type: 'button', className: 'kbtb-btn', disabled: d.signers.length === 0 || pages === null || d.fields.length >= 200, 'data-kb': 'esign-add', 'data-kind': k, onClick: () => add(k) }, svg('plus', 13), KIND()[k]))),
            sel === undefined ? null : h('div', { className: 'kbes', 'data-kb': 'esign-picked' }, h('h4', null, KIND()[sel.kind]),
              h('div', { className: 'kbes-two' },
                h('label', null, kt('Pour', 'For'), h('select', { className: 'kbtb-sel', value: sel.signer || '', onChange: (e) => setField(sel.key, { signer: e.target.value || null }) }, sel.signer === null || indexOf(sel.signer) < 0 ? h('option', { value: '' }, nameOf(null)) : null, d.signers.map((s) => h('option', { key: s.key, value: s.key }, s.name)))),
                h('label', null, kt('Page', 'Page'), h('select', { className: 'kbtb-sel', value: sel.page, 'data-kb': 'esign-page', onChange: (e) => setField(sel.key, { page: Number(e.target.value) }) }, Array.from({ length: Math.max(total, 1) }, (_, i) => h('option', { key: i, value: i + 1 }, String(i + 1)))))),
              Btn({ hook: 'esign-remove-field', onClick: () => drop(sel.key) }, kt('Enlever cette zone', 'Remove this place')))))),
      approve !== null ? h(Approve, { request: approve.request, error: approve.error, busy, onYes: send, onNo: () => { if (!busy) setApprove(null) } }) : null)
  }

  // ── a request that was sent: its links while they are here, who signed, the two documents, the evidence ──
  const PROBLEM = () => ({ document: kt('le document ne correspond plus à son empreinte', 'the document no longer matches its fingerprint'), audit: kt('une ligne du journal de preuve a été changée', 'a line of the evidence journal was changed'), signers: kt('les signataires ont été changés', 'the signers were changed'), fields: kt('une valeur remplie a été changée', 'a value that was filled in was changed'), signature: kt('le sceau n’est pas valable', 'the seal is not valid') })
  const Detail = ({ request, links, onLinks, onBack, reload, say }) => {
    const [ask, setAsk] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [proof, setProof] = useState(null)
    const open = ['sent', 'viewed'].includes(request.status)
    const act = async (fn) => { setBusy(true); setError(''); const r = await fn(); setBusy(false); if (!r.ok) setError(errorOf(r)); return r }
    const renew = async (id) => { const r = await act(() => call('POST', '/esign/renew', { requestId: request.id, signerId: id })); if (r.ok) onLinks(links.filter((l) => l.signerId !== id).concat(r.links)) }
    const copy = async (path) => { try { await navigator.clipboard.writeText(location.origin + path); say(kt('Lien copié.', 'Link copied.')) } catch (e) { setError(kt('Le navigateur a refusé la copie du lien.', 'The browser refused to copy the link.')) } }
    const cancel = async () => { const r = await act(() => call('POST', '/esign/cancel', { requestId: request.id })); if (r.ok) { setAsk(false); onLinks([]); reload() } }
    const check = async () => { const r = await act(() => call('GET', '/esign/verify' + qs({ requestId: request.id }))); if (r.ok) setProof(r) }
    const file = (kind, label) => h('a', { className: 'kbtb-btn', href: base + '/esign/' + kind + qs({ requestId: request.id }), download: '', 'data-kb': 'esign-' + kind }, svg('clip', 14), label)
    const SAY = {
      sent: kt('En attente des signatures.', 'Waiting for the signatures.'), viewed: kt('En attente des signatures.', 'Waiting for the signatures.'), completed: kt('Tout le monde a signé.', 'Everyone has signed.') + (request.completedAt ? ' ' + stamp(request.completedAt) : ''),
      declined: kt('Un signataire a refusé : la demande est close.', 'A signer declined: the request is closed.'), cancelled: kt('Annulée : ses liens ne marchent plus.', 'Cancelled: its links no longer work.'),
    }
    return h(React.Fragment, null,
      h('div', { className: 'kbes-head' }, Btn({ hook: 'esign-back', onClick: onBack }, svg('chevL', 14), kt('Documents', 'Documents')), h('h3', { className: 'sp' }, untitled(request)), h(Chip, { status: request.status })),
      h('p', { role: 'status', 'data-kb': 'esign-says' }, SAY[request.status]),
      links.length > 0 && open ? h('p', { className: 'kbtb-banner', 'data-kb': 'esign-once' }, svg('alert', 16), h('span', { className: 'sp' }, kt('Ces liens ne sont montrés que maintenant et ne s’ouvrent que sur cet ordinateur. Chacun est personnel. Si tu en perds un, crée-en un nouveau : l’ancien ne marchera plus.', 'These links are only given now and only open on this computer. Each one is personal. If you lose one, make a new one: the old one stops working.'))) : null,
      h('section', { className: 'kbes-card' }, h('h4', null, kt('Signataires', 'Signers')),
        h('ul', { className: 'kbes-people' }, request.signers.map((s, i) => {
          const link = links.find((l) => l.signerId === s.id)
          return h('li', { key: s.id, style: { flexWrap: 'wrap' }, 'data-kb': 'esign-person-line', 'data-signed': s.signed ? '1' : '0' },
            h('span', { className: 'kbes-who static', style: { ...hue(i), flexBasis: 200 } }, h('i', { 'aria-hidden': 'true' }), h('span', null, h('b', null, s.name), h('small', null, [s.email, s.signed ? kt('a signé', 'has signed') : open ? kt('n’a pas encore signé', 'has not signed yet') : ''].filter(Boolean).join(' · ')))),
            !open || s.signed ? null : link !== undefined ? h('span', { className: 'kbes-acts' },
              // buttons, not links: a link's address would stand in the page, where anything that reads the page reads it
              Btn({ hook: 'esign-open-link', onClick: () => window.open(location.origin + link.path, '_blank', 'noopener,noreferrer') }, svg('external', 14), kt('Ouvrir pour signer ici', 'Open to sign here')), Btn({ hook: 'esign-copy-link', onClick: () => copy(link.path) }, kt('Copier le lien', 'Copy the link')))
              : Btn({ hook: 'esign-renew', disabled: busy, onClick: () => renew(s.id) }, kt('Nouveau lien', 'New link')))
        }))),
      h(Err, { text: error }),
      h('div', { className: 'kbes-acts' }, file('original', kt('Document original', 'Original document')), request.status === 'completed' ? file('final', kt('Copie signée et certificat', 'Signed copy and certificate')) : null,
        Btn({ hook: 'esign-verify', disabled: busy, onClick: check }, kt('Vérifier les preuves', 'Check the evidence')),
        !open ? null : ask ? h('span', { className: 'kbes-acts' }, h('span', null, kt('Annuler ? Les liens cesseront de marcher.', 'Cancel? The links will stop working.')), Btn({ kind: 'danger', hook: 'esign-cancel-yes', disabled: busy, onClick: cancel }, kt('Annuler la demande', 'Cancel the request')), Btn({ hook: 'esign-cancel-no', onClick: () => setAsk(false) }, kt('Garder', 'Keep')))
          : Btn({ hook: 'esign-cancel', onClick: () => setAsk(true) }, kt('Annuler la demande…', 'Cancel the request…'))),
      proof === null ? null : h('p', { role: 'status', className: proof.intact ? '' : 'kbes-err', 'data-kb': 'esign-proof', 'data-intact': proof.intact ? '1' : '0' }, proof.intact ? kt('Les preuves concordent : le document, le journal et les signatures n’ont pas changé.', 'The evidence matches: the document, the journal and the signatures have not changed.') : kt('Les preuves ne concordent pas : ', 'The evidence does not match: ') + (PROBLEM()[proof.problem] || proof.problem) + '.'))
  }

  const Screen = ({ p }) => {
    const [data, setData] = useState({ status: 'loading', requests: [], error: '' })
    const [at, setAt] = useState(p.start || null) // null: the list · 'new' · the id of a request (`p.start`: the one another screen asked for)
    const [links, setLinks] = useState([])
    const alive = useRef(true)
    const last = useRef('')
    const load = useCallback(async () => {
      const r = await call('GET', '/esign/requests')
      if (!alive.current) return
      const raw = JSON.stringify(r)
      if (raw === last.current) return
      last.current = raw
      setData((d) => (r.ok ? { status: 'ok', requests: r.requests, error: '' } : { ...d, status: d.status === 'ok' ? 'ok' : 'error', error: errorOf(r) }))
    }, [])
    useEffect(() => {
      alive.current = true
      load()
      const t = setInterval(() => { if (document.visibilityState !== 'hidden') load() }, 4000)
      return () => { alive.current = false; clearInterval(t) }
    }, [])
    useEffect(() => { load() }, [p.db.fingerprint])
    const go = (to) => { if (to === null && typeof p.leave === 'function') { p.leave(); return } setLinks([]); setAt(to); load() }
    const contacts = (p.related && Array.isArray(p.related.contact) ? p.related.contact : []).slice(0, 2000)
    const request = data.requests.find((r) => r.id === at)
    let body
    if (at === 'new') body = h(NewRequest, { onBack: () => go(null), onMade: async (id) => { await load(); if (alive.current) go(id) } })
    else if (data.status === 'loading') body = h('p', { role: 'status' }, kt('Chargement…', 'Loading…'))
    else if (request !== undefined && request.status === 'draft') body = h(Draft, { key: request.id, request, contacts, onBack: () => go(null), onSent: async (l) => { setLinks(l); await load(); p.refresh() }, onDiscard: async () => { const r = await call('POST', '/esign/cancel', { requestId: request.id }); if (r.ok) go(null); else p.say(errorOf(r)) } })
    else if (request !== undefined) body = h(Detail, { key: request.id, request, links, onLinks: setLinks, reload: load, say: p.say, onBack: () => go(null) })
    else body = h(List, { requests: data.requests, onOpen: go, onNew: () => go('new'), onPlain: () => p.setPlainTable(true) })
    return h('div', { className: 'kbes', 'data-kb': 'esign' }, h('style', { 'data-plugin': '@local/kybernos-db' }, CSS), h(Err, { text: data.error }), body)
  }
  return { Screen, parts: { List, NewRequest, Draft, Approve, Detail, Box } }
}
