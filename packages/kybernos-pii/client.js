// @local/kybernos-pii — client: the « Personal data » Settings page. It says what protects the chats now (names and rules, or the rules alone),
// and offers the installation of the small model. Under a message of the person that left with something hidden: « 2 données masquées », beside the
// time, which opens « Why this model » (kybernos-auto) on the list. Without that pane the words stay, as plain text.
// A picture in the composer is read on this computer as soon as it is there: its black boxes are drawn on the app's own thumbnail and preview, and the
// same ones on the picture once sent. A page nobody could read holds the first press of « Send ».
window.__ModuleLoader__.load({
  id: '@local/kybernos-pii',
  factory (require) {
    try {
      const React = require('react')
      const h = React.createElement
      const portal = (() => { try { const d = require('react-dom'); return typeof d.createPortal === 'function' ? d.createPortal : null } catch (e) { return null } })()
      const lang = () => { try { const l = String(window.__KB_LANG_RESOLVE__()); return l === 'kybernos' || l.split(/[-_]/)[0] === 'fr' ? 'fr' : 'en' } catch (e) { return 'en' } }
      const T = {
        title: { fr: 'Données personnelles', en: 'Personal data' },
        lead: { fr: 'Avant qu’un message parte vers un modèle en ligne, les noms, adresses et numéros sont remplacés par des étiquettes. La réponse t’arrive avec les vraies valeurs.', en: 'Before a message goes to an online model, names, addresses and numbers are replaced by tags. The answer reaches you with the real values.' },
        loading: { fr: 'Vérification…', en: 'Checking…' },
        names: { fr: 'Protection complète : noms et règles', en: 'Full protection: names and rules' },
        rules: { fr: 'Protection par règles seulement', en: 'Protection by rules only' },
        namesText: { fr: 'Un petit modèle installé sur cet ordinateur repère les noms. Rien ne part pour cette lecture.', en: 'A small model on this computer finds the names. Nothing leaves for this reading.' },
        rulesText: { fr: 'Les e-mails, téléphones, adresses, numéros de compte, clés et noms de tes contacts sont masqués. Les autres noms ne le sont pas : il faut pour cela un petit modèle sur cet ordinateur.', en: 'E-mails, phone numbers, addresses, account numbers, keys and the names of your contacts are hidden. Other names are not: that needs a small model on this computer.' },
        install: { fr: 'Installer le modèle (0,3 Go)', en: 'Install the model (0.3 GB)' },
        running: { fr: 'Installation en cours', en: 'Installing' },
        failed: { fr: 'L’installation n’a pas abouti. Réessaie, ou ouvre « Modèles locaux » pour voir ce qui bloque.', en: 'The installation did not finish. Try again, or open “Local models” to see what blocks it.' },
        noSeam: { fr: 'Active « Modèles locaux » dans Kybernos Suite pour installer ce modèle.', en: 'Turn on “Local models” in Kybernos Suite to install this model.' },
        busy: { fr: 'Une autre installation est en cours dans « Modèles locaux ». Attends sa fin.', en: 'Another installation is running in “Local models”. Wait for it to end.' },
        slow: { fr: 'Le modèle n’a pas répondu. Nouvel essai au prochain message, une minute plus tard au plus tôt.', en: 'The model did not answer. It is tried again at a later message, a minute from now at the earliest.' },
        host: { fr: 'Kybernos ne répond pas. Recharge la page.', en: 'Kybernos does not answer. Reload the page.' },
        limitsTitle: { fr: 'Ce qui n’est pas couvert', en: 'What is not covered' },
        limits: { fr: 'Les visages et les logos d’une image, les captures prises par les outils, les agents de code externes et les appels vocaux. Un nom peut aussi échapper à la lecture : pour un dossier sensible, choisis un modèle local.', en: 'Faces and logos in a picture, screenshots taken by tools, external coding agents and voice calls. A name can also escape the reading: for a sensitive file, pick a local model.' },
        one: { fr: '1 donnée masquée', en: '1 detail hidden' },
        many: { fr: '{n} données masquées', en: '{n} details hidden' },
        asIs: { fr: 'Image envoyée telle quelle', en: 'Picture sent as it is' },
        withheld: { fr: 'Image non envoyée', en: 'Picture not sent' },
        excluded: { fr: 'Masquage impossible. Appuie à nouveau pour envoyer le message sans les images concernées.', en: 'Masking failed. Press send again to send the message without the affected pictures.' },
        mixed: { fr: 'Les images impossibles à masquer seront exclues. Les images illisibles risquent de partir sans masquage. Appuie à nouveau pour confirmer.', en: 'Pictures that cannot be masked will be excluded. Unreadable pictures may be sent unmasked. Press send again to confirm.' },
        unsure: { fr: '1 zone incertaine, cachée par précaution.', en: '1 doubtful zone, hidden to be safe.' },
        unsures: { fr: '{n} zones incertaines, cachées par précaution.', en: '{n} doubtful zones, hidden to be safe.' },
        see: { fr: 'Voir', en: 'Show' },
        unread: { fr: 'Je n’arrive pas à lire cette image. Elle peut contenir des données privées. Appuie encore sur envoyer pour la faire partir quand même.', en: 'I cannot read this picture. It may hold private data. Press send again to let it go anyway.' },
        reading: { fr: 'Lecture de l’image sur ton ordinateur, puis envoi…', en: 'Reading the picture on your computer, then sending…' },
        before: { fr: 'Ce que le modèle verra. Clique un cache pour l’enlever.', en: 'What the model will see. Click a box to take it off.' },
        after: { fr: 'L’image telle qu’elle est partie.', en: 'The picture as it left.' },
        boxOff: { fr: 'Enlever ce cache : {k}', en: 'Take this box off: {k}' },
        boxOn: { fr: 'Remettre ce cache : {k}', en: 'Put this box back: {k}' },
        kPerson: { fr: 'nom', en: 'name' },
        kEmail: { fr: 'e-mail', en: 'e-mail' },
        kPhone: { fr: 'téléphone', en: 'phone number' },
        kAddress: { fr: 'adresse', en: 'address' },
        kAccount: { fr: 'numéro', en: 'number' },
        kSecret: { fr: 'clé ou mot de passe', en: 'key or password' },
        kOther: { fr: 'donnée privée', en: 'private detail' },
        kUnsure: { fr: 'zone incertaine', en: 'doubtful zone' },
        added: { fr: 'Cette protection s’ajoute au réglage « Données privées » du Routage IA. Un message qu’il retient reste retenu.', en: 'This protection adds to the “Private data” setting of AI Routing. A message it holds stays held.' }
      }
      const t = (k) => T[k][lang()]
      const CSS = `
.kpii-root{max-width:720px;margin-bottom:16px;display:flex;flex-direction:column;gap:14px;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kpii-root .kpii-title{color:var(--dsw-alias-label-primary)}
.kpii-root p{margin:0;max-width:62ch}
.kpii-card{display:flex;flex-direction:column;align-items:flex-start;gap:10px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:16px}
.kpii-card h3{display:flex;align-items:center;gap:8px;margin:0;font-size:15px;line-height:22px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kpii-dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-warn-primary)}
.kpii-dot[data-on='true']{background:var(--dsw-alias-state-success-primary)}
.kpii-btn{min-height:36px;padding:0 14px;border:0;border-radius:18px;cursor:pointer;font-size:14px;line-height:22px;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
.kpii-btn:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.kpii-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kpii-btn:disabled{cursor:not-allowed;opacity:.4}
.kpii-n{order:-1;flex:none;font:inherit;font-size:13px;line-height:20px;white-space:nowrap;color:var(--dsw-alias-label-secondary)}
button.kpii-n{padding:0;border:0;background:none;text-decoration:underline dotted var(--dsw-alias-label-tertiary);text-underline-offset:4px;cursor:pointer;transition:color 150ms ease}
button.kpii-n:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
@media (hover:hover){button.kpii-n:hover{color:var(--dsw-alias-label-primary)}}
button:has(>.kpii-cov,>.kpii-ring){position:relative}
.kpii-cov{position:absolute;overflow:hidden;border-radius:inherit;pointer-events:none}
.kpii-cov>*{position:absolute;display:block;margin:0;padding:0;border:0;background:black}
.kpii-cov>[data-sure='false']{box-sizing:border-box;border:1px dashed var(--dsw-alias-state-warn-primary)}
.kpii-cov>button[data-sure='false']{border-width:3px}
.kpii-cov>button{pointer-events:auto;cursor:pointer;border-radius:4px;transition:opacity 150ms ease}
.kpii-cov>button[data-open='true']{box-sizing:border-box;background:none;border:2px dashed var(--dsw-alias-state-warn-primary)}
.kpii-cov>button:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
@media (hover:hover){.kpii-cov>button:not([data-open='true']):hover{opacity:.72}}
.kpii-ring{position:absolute;inset:0;border-radius:var(--dsw-radius-xl);box-shadow:inset 0 0 0 2.5px var(--dsw-alias-state-warn-primary);pointer-events:none}
.kpii-say{flex:1 1 200px;min-width:180px;max-width:520px;align-self:center;margin:0;padding:0 2px;font-size:13px;line-height:1.45;color:var(--dsw-alias-label-secondary);text-align:start}
.kpii-say[data-under='true']{padding:8px 2px 2px}
.kpii-say button{padding:0;border:0;background:none;font:inherit;color:var(--dsw-alias-label-primary);text-decoration:underline dotted var(--dsw-alias-label-tertiary);text-underline-offset:4px;cursor:pointer}
.kpii-say button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kpii-cap{position:absolute;left:24px;right:24px;bottom:10px;margin:0;text-align:center;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary);pointer-events:none}
.kpii-cap>span{display:inline-block;padding:2px 12px;border-radius:12px;background:var(--dsw-alias-bg-layer-1)}
.kpii-bar{width:100%;max-width:360px;height:6px;border-radius:3px;overflow:hidden;background:var(--dsw-alias-border-l2)}
.kpii-bar>i{display:block;height:100%;background:var(--dsw-alias-brand-primary)}
@media (pointer:coarse){.kpii-btn{min-height:44px}button.kpii-n{position:relative}button.kpii-n::after{content:'';position:absolute;inset:-12px -8px}.kpii-say button{position:relative}.kpii-say button::after{content:'';position:absolute;inset:-12px -8px}}
`
      const ask = async (path, init) => { try { return await (await fetch(path, { cache: 'no-store', ...init })).json() } catch (e) { return { ok: false, error: 'host' } } }
      // What left hidden, per chat: one reading shared by all its messages. A message is masked just after it is sent, once the names are read
      // (up to 12 s), so a message with no count yet is looked for a few times, then left alone.
      const readMasked = (chat, values) => ask('/kybernos-pii/masked?chat=' + encodeURIComponent(chat) + (values ? '&values=1' : ''))
      const LOOKS = [0, 1500, 4000, 9000, 16000]
      const chats = new Map() // chat → { at, data, asking, subs }
      const chatOf = (id) => { if (!chats.has(id)) chats.set(id, { at: 0, data: null, asking: false, subs: new Set() }); return chats.get(id) }
      const look = async (id) => {
        const c = chatOf(id)
        if (c.asking || Date.now() - c.at < 1000) return
        c.asking = true
        const r = await readMasked(id, false)
        c.asking = false; c.at = Date.now()
        if (r && r.ok === true) { c.data = r; for (const f of c.subs) f() }
      }
      /** How many values a message left without; null when nothing is known about it. */
      const countOf = (data, messageId) => { const m = data && data.messages ? data.messages[messageId] : undefined; return m !== undefined && Number.isFinite(m.items) ? m.items : null }
      const countText = (n) => (n === 1 ? t('one') : t('many').replace('{n}', String(n)))
      // ── pictures ────────────────────────────────────────────────────────────
      const KIND = { person: 'kPerson', email: 'kEmail', phone: 'kPhone', address: 'kAddress', account: 'kAccount', secret: 'kSecret', unsure: 'kUnsure' }
      /** Where a box (fractions of the picture) falls on its thumbnail, which may show a crop of it. Pixels of the thumbnail. Pure. */
      const placeOf = (box, shown, natural, fit, at) => {
        const k = (fit === 'cover' ? Math.max : Math.min)(shown[0] / natural[0], shown[1] / natural[1])
        const w = natural[0] * k; const tall = natural[1] * k
        return [(shown[0] - w) * at[0] + box[0] * w, (shown[1] - tall) * at[1] + box[1] * tall, box[2] * w, box[3] * tall]
      }
      const anchorOf = (img) => { const p = String(getComputedStyle(img).objectPosition).split(' ').map((x) => parseFloat(x) / 100); return [Number.isFinite(p[0]) ? p[0] : 0.5, Number.isFinite(p[1]) ? p[1] : 0.5] }
      /** The boxes of a picture, drawn over the app's own <img>. With `onToggle` each one is a button. */
      const Covers = ({ img, boxes, onToggle }) => {
        const [, tick] = React.useState(0)
        React.useEffect(() => {
          const f = () => tick((n) => n + 1)
          const o = new ResizeObserver(f)
          o.observe(img); img.addEventListener('load', f); window.addEventListener('resize', f); f()
          return () => { o.disconnect(); img.removeEventListener('load', f); window.removeEventListener('resize', f) }
        }, [img])
        if (portal === null || img.parentElement === null || !img.naturalWidth || !img.clientWidth) return null
        const shown = [img.clientWidth, img.clientHeight]
        const fit = getComputedStyle(img).objectFit
        const at = anchorOf(img)
        const each = (b) => {
          const [left, top, width, height] = placeOf(b.box, shown, [img.naturalWidth, img.naturalHeight], fit, at)
          const props = { key: b.key || b.box.join(), style: { left, top, width, height }, 'data-sure': String(b.sure), 'data-kb': 'picture-box' }
          if (!onToggle) return h('i', props)
          return h('button', { ...props, type: 'button', 'data-open': String(b.open === true), 'aria-label': t(b.open === true ? 'boxOn' : 'boxOff').replace('{k}', t(KIND[b.kind] || 'kOther')), onClick: (e) => { e.stopPropagation(); onToggle(b.key) } })
        }
        return portal(h('span', { className: 'kpii-cov', 'data-kb': 'picture-boxes', style: { left: img.offsetLeft, top: img.offsetTop, width: shown[0], height: shown[1] }, ...(onToggle ? {} : { 'aria-hidden': 'true' }) }, boxes.filter((b) => onToggle || b.open !== true).map(each)), img.parentElement)
      }
      /** The app's full-size preview, when it shows one of these addresses. It is added to the body. */
      const usePreview = (sources) => {
        const [img, setImg] = React.useState(null)
        const key = sources.join('\n')
        React.useEffect(() => {
          if (key === '') { setImg(null); return undefined }
          const look = () => setImg([...document.querySelectorAll('body > [role="dialog"] img')].find((i) => key.split('\n').includes(i.getAttribute('src'))) || null)
          const o = new MutationObserver(look)
          o.observe(document.body, { childList: true }); look()
          return () => o.disconnect()
        }, [key])
        return img
      }
      const Caption = ({ img, text }) => (portal === null || img.parentElement === null ? null : portal(h('p', { className: 'kpii-cap', 'data-kb': 'picture-caption' }, h('span', null, text)), img.parentElement))
      /** The boxes a sent picture left with, on the message and on its preview. `pictures`: in the order of the message. */
      const SentBoxes = ({ at, pictures }) => {
        const [imgs, setImgs] = React.useState([])
        React.useEffect(() => {
          const row = at.current && at.current.closest('[data-chat-flow-kind="user"]')
          if (!row) return undefined
          const look = () => setImgs((old) => { const now = [...row.querySelectorAll('button > img')].slice(0, pictures.length); return now.length === old.length && now.every((x, i) => x === old[i]) ? old : now })
          const o = new MutationObserver(look)
          o.observe(row, { childList: true, subtree: true }); look()
          return () => o.disconnect()
        }, [at, pictures.length])
        const sources = imgs.map((i) => i.getAttribute('src'))
        const big = usePreview(sources)
        const on = big === null ? undefined : pictures[sources.indexOf(big.getAttribute('src'))]
        return h(React.Fragment, null, imgs.map((img, i) => (pictures[i].boxes.length > 0 ? h(Covers, { key: i, img, boxes: pictures[i].boxes }) : null)),
          on && on.boxes.length > 0 ? h(Covers, { key: 'big', img: big, boxes: on.boxes }) : null, on && on.state !== 'withheld' ? h(Caption, { key: 'cap', img: big, text: t('after') }) : null)
      }
      /** What a message says under it: values hidden, or a picture nobody could read. Null: nothing. Pure. */
      const mentionOf = (data, messageId) => {
        const n = countOf(data, messageId)
        if (n === null) return null
        if (n > 0) return countText(n)
        const states = (data.messages[messageId].pictures || []).map((p) => p.state)
        return states.includes('withheld') ? t('withheld') : states.some((s) => s === 'unread' || s === 'none') ? t('asIs') : null
      }
      const MaskedCount = ({ sessionId, messageId }) => {
        const [, tick] = React.useState(0)
        const at = React.useRef(null)
        React.useEffect(() => {
          if (!sessionId || !messageId) return undefined
          const c = chatOf(sessionId)
          const f = () => tick((n) => n + 1)
          c.subs.add(f)
          const ids = LOOKS.map((ms) => setTimeout(() => { if (countOf(c.data, messageId) === null) void look(sessionId) }, ms))
          return () => { c.subs.delete(f); ids.forEach(clearTimeout) }
        }, [sessionId, messageId])
        const data = sessionId ? chatOf(sessionId).data : null
        const text = mentionOf(data, messageId)
        if (text === null) return null
        const pictures = data.messages[messageId].pictures || []
        const why = window.__KB_WHY__
        return h(React.Fragment, null, why && typeof why.open === 'function'
          ? h('button', { ref: at, type: 'button', className: 'kpii-n', 'data-kb': 'masked-count', onClick: () => why.open({ sessionId, focus: 'masked', message: messageId }) }, text)
          : h('span', { ref: at, className: 'kpii-n', 'data-kb': 'masked-count' }, text),
        pictures.length > 0 ? h(SentBoxes, { at, pictures }) : null)
      }
      // The pictures of the composer: address of the thumbnail (the browser's own copy) → { state: 'reading' | 'read' | 'unread' | 'withheld' | 'local' | 'none', id, boxes, warned, saving }.
      const drafts = new Map()
      const READABLE = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
      /** Reads one, in this chat, for this model. A refusal of the host is « not read »: the person is told before it leaves. */
      const readDraft = async (src, chat, model) => {
        const mine = { state: 'reading', id: '', boxes: [], warned: false, saving: 0, chat, model }
        drafts.set(src, mine)
        try {
          const blob = await (await fetch(src)).blob()
          if (!READABLE.includes(blob.type)) { mine.state = 'unread'; return }
          const r = await (await fetch('/kybernos-pii/picture?' + new URLSearchParams({ chat, ...(model ? { provider: model.split('/')[0], model: model.slice(model.indexOf('/') + 1) } : {}) }), { method: 'POST', headers: { 'content-type': blob.type }, body: blob })).json()
          Object.assign(mine, r.ok === true ? { state: r.state, id: r.id || '', boxes: r.boxes } : { state: 'unread' })
        } catch (e) { mine.state = 'unread' }
      }
      /** May the message leave? 'wait' (a picture is being read), 'hold' (one could not be read, and the person was not told yet) or 'go'. Pure. */
      const needsWarning = (d) => d !== undefined && (d.state === 'unread' || d.state === 'withheld')
      const gateOf = (list) => (list.some((d) => d === undefined || d.state === 'reading' || d.saving > 0) ? 'wait' : list.some((d) => needsWarning(d) && !d.warned) ? 'hold' : 'go')
      const sayOf = (list) => {
        const unread = list.some((d) => d !== undefined && d.state === 'unread')
        if (list.some((d) => d !== undefined && d.state === 'withheld')) return t(unread ? 'mixed' : 'excluded')
        if (unread) return t('unread')
        const n = list.reduce((s, d) => s + (d === undefined ? 0 : d.boxes.filter((b) => !b.sure && !b.open).length), 0)
        return n === 0 ? '' : n === 1 ? t('unsure') : t('unsures').replace('{n}', String(n))
      }
      const thumbnails = () => [...document.querySelectorAll('[data-composer-card] button > img[src^="blob:"]')]
      const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])
      const DraftPictures = ({ sessionId, useInput, useProjection, inputActions }) => {
        const ids = useInput((s) => s.attachmentIds)
        // The model the next message goes to. A chat where none was picked says nothing: the host takes the default one.
        const picked = typeof useProjection === 'function' ? useProjection('modelSelection') : null
        const sel = picked ? picked.next || picked.lastUsed : null
        const model = sel && typeof sel.provider === 'string' && typeof sel.model === 'string' ? sel.provider + '/' + sel.model : ''
        const [imgs, setImgs] = React.useState([])
        const [uploading, setUploading] = React.useState(false)
        const [, tick] = React.useState(0)
        const [waiting, setWaiting] = React.useState(false)
        const again = () => tick((n) => n + 1)
        const some = Array.isArray(ids) ? ids.length > 0 : Boolean(ids && ids.length)
        React.useEffect(() => {
          if (!some) { setImgs([]); setWaiting(false); return undefined }
          const find = () => {
            const now = thumbnails()
            setImgs((old) => (sameList(now, old) ? old : now))
            setUploading(now.some((i) => i.parentElement.getAttribute('aria-busy') === 'true'))
          }
          const o = new MutationObserver(find)
          for (const card of document.querySelectorAll('[data-composer-card]')) o.observe(card, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy'] })
          find()
          return () => o.disconnect()
        }, [some, ids])
        const sources = imgs.map((i) => i.getAttribute('src'))
        React.useEffect(() => {
          for (const src of drafts.keys()) if (!sources.includes(src)) drafts.delete(src)
          for (const src of sources) {
            const d = drafts.get(src)
            if (d === undefined || d.chat !== sessionId || d.model !== model) void readDraft(src, sessionId, model).then(again)
          }
        }, [sources.join(), sessionId, model])
        const list = sources.map((src) => drafts.get(src))
        // The app sends nothing while a picture goes up to it: a press made then waits too, and is not lost.
        const gate = uploading ? 'wait' : gateOf(list)
        const hold = () => {
          for (const d of list) if (needsWarning(d)) d.warned = true
          if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) imgs.forEach((img, i) => { if (needsWarning(list[i])) img.closest('button').animate([0, -4, 4, 0].map((x) => ({ transform: 'translateX(' + x + 'px)' })), { duration: 180 }) })
          again()
        }
        // « Send » is the app's: the press is stopped on its way, only while a picture of this composer asks for it.
        const now = React.useRef(null)
        now.current = { gate, hold, some: sources.length > 0, big: null }
        React.useEffect(() => {
          const stop = (e) => {
            const { gate: g, some: any, hold: warn } = now.current
            // A picture that arrived an instant ago may not be known here yet.
            if (thumbnails().some((i) => !drafts.has(i.getAttribute('src')))) { e.preventDefault(); e.stopImmediatePropagation(); setWaiting(true); return }
            if (!any || g === 'go') return
            e.preventDefault(); e.stopImmediatePropagation()
            if (g === 'wait') setWaiting(true); else warn()
          }
          const onKey = (e) => {
            const { big } = now.current
            if (big !== null && e.key === 'Tab') {
              const all = [...big.parentElement.querySelectorAll('button')]
              e.preventDefault(); e.stopImmediatePropagation()
              all[(all.indexOf(document.activeElement) + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus()
              return
            }
            if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.isComposing || e.keyCode === 229) return
            const box = e.target instanceof Element ? e.target.closest('[data-composer-card] [data-composer-input]') : null
            if (box === null || box.closest('[data-composer-card]').querySelector('[data-composer-overlay] [role="listbox"],[data-composer-overlay] [role="menu"]') !== null) return
            stop(e)
          }
          const onClick = (e) => { const b = e.target instanceof Element ? e.target.closest('[data-composer-card] button[aria-busy]') : null; if (b !== null && b.querySelector('img') === null) stop(e) }
          window.addEventListener('keydown', onKey, true); window.addEventListener('click', onClick, true)
          return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('click', onClick, true) }
        }, [])
        React.useEffect(() => {
          if (!waiting || gate === 'wait' || sources.length === 0) return
          setWaiting(false)
          if (gate === 'go') inputActions.submit(); else hold()
        }, [waiting, gate, sources.length])
        const big = usePreview(sources)
        now.current.big = big
        const bigDraft = big === null ? undefined : drafts.get(big.getAttribute('src'))
        const toggle = async (d, key) => {
          d.boxes = d.boxes.map((b) => (b.key === key ? { ...b, open: !b.open } : b)); d.saving++; again()
          const r = await ask('/kybernos-pii/picture/open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat: sessionId, id: d.id, keys: d.boxes.filter((b) => b.open).map((b) => b.key) }) })
          // Not recorded: the box is there when the picture leaves, so it is shown there.
          if (!r || r.ok !== true) d.boxes = d.boxes.map((b) => (b.key === key ? { ...b, open: false } : b))
          d.saving--; again()
        }
        if (portal === null || imgs.length === 0) return null
        const say = waiting ? t('reading') : sayOf(list)
        let rail = imgs[0].closest('button')
        while (rail !== null && getComputedStyle(rail).display !== 'flex' && !rail.hasAttribute('data-composer-card')) rail = rail.parentElement
        const under = imgs.length > 1
        const seat = rail === null ? null : under ? rail.parentElement : rail
        const first = imgs.find((_i, i) => list[i] !== undefined && list[i].boxes.some((b) => !b.sure && !b.open))
        return h(React.Fragment, null,
          imgs.map((img, i) => h(React.Fragment, { key: sources[i] },
            list[i] !== undefined && list[i].boxes.length > 0 ? h(Covers, { img, boxes: list[i].boxes }) : null,
            list[i] !== undefined && (needsWarning(list[i]) || list[i].boxes.some((b) => !b.sure && !b.open)) ? portal(h('span', { className: 'kpii-ring', 'data-kb': 'picture-ring', 'aria-hidden': 'true' }), img.parentElement) : null)),
          say === '' || seat === null ? null : portal(h('p', { className: 'kpii-say', role: 'status', 'data-kb': 'picture-say', 'data-under': String(under) }, say, !waiting && first !== undefined && !list.some(needsWarning) ? [' ', h('button', { key: 'see', type: 'button', 'data-kb': 'picture-see', onClick: () => first.closest('button').click() }, t('see'))] : null), seat),
          bigDraft !== undefined && bigDraft.boxes.length > 0 ? [h(Covers, { key: 'big', img: big, boxes: bigDraft.boxes, onToggle: (key) => toggle(bigDraft, key) }), h(Caption, { key: 'cap', img: big, text: t('before') })] : null)
      }
      /** The one sentence under the state, and whether a button can do something about it. */
      const advice = (s) => {
        if (s.mode === 'names') return { text: 'namesText', button: null }
        if (!s.canInstall) return { text: 'noSeam', button: null }
        return s.reason === 'MODEL_ABSENT' ? { text: 'rulesText', button: 'install' } : { text: 'slow', button: null }
      }
      const REFUSED = { 'local-models-off': 'noSeam', occupe: 'busy', host: 'host' }
      const bare = () => { try { return !window.__KB_HELP__ || !window.__KB_HELP__.Title } catch (e) { return true } }
      const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }
      const Page = () => {
        const [s, setS] = React.useState(null)
        const [error, setError] = React.useState('')
        const [sent, setSent] = React.useState(false)
        const job = s !== null && s.job ? s.job : null
        const running = sent || (job !== null && job.running === true)
        const read = React.useCallback(async () => {
          const r = await ask('/kybernos-pii/state')
          if (r && r.ok === true) { setS(r); setError((e) => (e === 'host' ? '' : e)) } else setError('host')
        }, [])
        React.useEffect(() => { void read(); const id = setInterval(() => { if (document.visibilityState === 'visible') void read() }, running ? 1000 : 8000); return () => clearInterval(id) }, [read, running])
        const install = async () => {
          setError(''); setSent(true)
          const r = await ask('/kybernos-pii/install', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
          if (!r || r.ok !== true) setError(REFUSED[r && r.error] || 'failed')
          await read(); setSent(false)
        }
        const a = s === null ? null : advice(s)
        const broke = error === '' && job !== null && job.running !== true && job.ok === false && job.cancelled !== true && s.mode !== 'names' ? 'failed' : error
        return h('div', { className: 'kpii-root', 'data-kb': 'pii-page' },
          pageHead({ id: 'kybernos-pii', className: 'kpii-title', lead: t('lead'), title: t('title') }), bare() ? h('p', null, t('lead')) : null,
          h('section', { className: 'kpii-card', 'data-kb': 'pii-state', 'data-mode': s === null ? '' : s.mode },
            h('h3', { role: 'status' }, s === null ? t(error === 'host' ? 'host' : 'loading') : [h('span', { key: 'd', className: 'kpii-dot', 'data-on': String(s.mode === 'names') }), t(s.mode)]),
            a === null ? null : h('p', null, t(a.text)),
            a !== null && a.button !== null && !running ? h('button', { type: 'button', className: 'kpii-btn', 'data-act': 'pii-install', onClick: install }, t(a.button)) : null,
            running ? h('p', { role: 'status', 'data-kb': 'pii-progress' }, t('running') + (job !== null && Number.isFinite(job.percent) ? ' · ' + job.percent + ' %' : '…')) : null,
            running && job !== null && Number.isFinite(job.percent) ? h('div', { className: 'kpii-bar', 'aria-hidden': 'true' }, h('i', { style: { width: job.percent + '%' } })) : null,
            s !== null && broke !== '' ? h('p', { role: 'alert', 'data-kb': 'pii-error' }, t(broke)) : null),
          h('section', { className: 'kpii-card' }, h('h3', null, t('limitsTitle')), h('p', null, t('limits')), h('p', null, t('added'))))
      }
      return {
        name: 'kybernos-pii',
        inject: ['slots'],
        __test: { T, advice, REFUSED, countOf, countText, gateOf, mentionOf, placeOf, sayOf },
        apply (ctx) {
          ctx.effect(() => { const s = document.createElement('style'); s.dataset.plugin = '@local/kybernos-pii'; s.textContent = CSS; document.head.append(s); return () => s.remove() }, 'kybernos-pii: styles')
          ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'kybernos-pii', order: 31, label: () => t('title') }, Page)), 'kybernos-pii: settings page')
          ctx.effect(() => ctx.slots.inject('conversation.chat.user-actions', () => ctx.slots.register({ name: 'conversation.chat.user-actions', id: 'kybernos-pii-masked', order: 5, label: 'Hidden before sending', inject: (sessionId) => ({ sessionId }) }, MaskedCount)), 'kybernos-pii: what left hidden, under a message')
          ctx.effect(() => ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({ name: 'conversation.input.dock', id: 'kybernos-pii-pictures', order: 30, inject: (sessionId) => ({ sessionId }) }, DraftPictures)), 'kybernos-pii: the pictures of the composer')
          // For the « Why this model » pane and the Session panel: `read(chat, withValues)`.
          ctx.effect(() => { const door = { read: readMasked }; window.__KB_MASKED__ = door; return () => { if (window.__KB_MASKED__ === door) delete window.__KB_MASKED__ } }, 'kybernos-pii: the door')
        }
      }
    } catch (e) {
      try { console.error('[kybernos-pii] disabled', e) } catch (e2) { /* no console */ }
      return { apply () {} }
    }
  }
})
