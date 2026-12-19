// @local/kybernos-pii — client: the « Personal data » Settings page. It says what protects the chats now (names and rules, or the rules alone),
// and offers the installation of the small model. Under a message of the person that left with something hidden: « 2 données masquées », beside the
// time, which opens « Why this model » (kybernos-auto) on the list. Without that pane the words stay, as plain text.
window.__ModuleLoader__.load({
  id: '@local/kybernos-pii',
  factory (require) {
    try {
      const React = require('react')
      const h = React.createElement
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
        limits: { fr: 'Les images, les agents de code externes et les appels vocaux. Un nom peut aussi échapper à la lecture : pour un dossier sensible, choisis un modèle local.', en: 'Pictures, external coding agents and voice calls. A name can also escape the reading: for a sensitive file, pick a local model.' },
        one: { fr: '1 donnée masquée', en: '1 detail hidden' },
        many: { fr: '{n} données masquées', en: '{n} details hidden' },
        added: { fr: 'Cette protection s’ajoute au réglage « Données privées » du Routage IA. Un message qu’il retient reste retenu.', en: 'This protection adds to the “Private data” setting of AI Routing. A message it holds stays held.' }
      }
      const t = (k) => T[k][lang()]
      const CSS = `
.kpii-root{max-width:720px;margin-bottom:16px;display:flex;flex-direction:column;gap:14px;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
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
.kpii-bar{width:100%;max-width:360px;height:6px;border-radius:3px;overflow:hidden;background:var(--dsw-alias-border-l2)}
.kpii-bar>i{display:block;height:100%;background:var(--dsw-alias-brand-primary)}
@media (pointer:coarse){.kpii-btn{min-height:44px}button.kpii-n{position:relative}button.kpii-n::after{content:'';position:absolute;inset:-12px -8px}}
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
      const MaskedCount = ({ sessionId, messageId }) => {
        const [, tick] = React.useState(0)
        React.useEffect(() => {
          if (!sessionId || !messageId) return undefined
          const c = chatOf(sessionId)
          const f = () => tick((n) => n + 1)
          c.subs.add(f)
          const ids = LOOKS.map((ms) => setTimeout(() => { if (countOf(c.data, messageId) === null) void look(sessionId) }, ms))
          return () => { c.subs.delete(f); ids.forEach(clearTimeout) }
        }, [sessionId, messageId])
        const n = sessionId ? countOf(chatOf(sessionId).data, messageId) : null
        if (n === null || n === 0) return null
        const why = window.__KB_WHY__
        return why && typeof why.open === 'function'
          ? h('button', { type: 'button', className: 'kpii-n', 'data-kb': 'masked-count', onClick: () => why.open({ sessionId, focus: 'masked', message: messageId }) }, countText(n))
          : h('span', { className: 'kpii-n', 'data-kb': 'masked-count' }, countText(n))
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
          pageHead({ id: 'kybernos-pii', lead: t('lead'), title: t('title') }), bare() ? h('p', null, t('lead')) : null,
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
        __test: { T, advice, REFUSED, countOf, countText },
        apply (ctx) {
          ctx.effect(() => { const s = document.createElement('style'); s.dataset.plugin = '@local/kybernos-pii'; s.textContent = CSS; document.head.append(s); return () => s.remove() }, 'kybernos-pii: styles')
          ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'kybernos-pii', order: 31, label: () => t('title') }, Page)), 'kybernos-pii: settings page')
          ctx.effect(() => ctx.slots.inject('conversation.chat.user-actions', () => ctx.slots.register({ name: 'conversation.chat.user-actions', id: 'kybernos-pii-masked', order: 5, label: 'Hidden before sending', inject: (sessionId) => ({ sessionId }) }, MaskedCount)), 'kybernos-pii: what left hidden, under a message')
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
