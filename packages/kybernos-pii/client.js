// @local/kybernos-pii — client: the « Personal data » Settings page. It says what protects the chats now (names and rules, or the rules alone),
// and offers the installation of Ollama and PII-Tracer. It never shows a value that was hidden: the host does not give one.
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
        rulesText: { fr: 'Les e-mails, téléphones, adresses, numéros de compte et clés sont masqués. La plupart des noms ne le sont pas : il faut pour cela un petit modèle sur cet ordinateur.', en: 'E-mails, phone numbers, addresses, account numbers and keys are hidden. Most names are not: that needs a small model on this computer.' },
        install: { fr: 'Installer le modèle (1,2 Go)', en: 'Install the model (1.2 GB)' },
        installBoth: { fr: 'Installer Ollama et le modèle (1,2 Go et plus)', en: 'Install Ollama and the model (1.2 GB and more)' },
        size: { fr: 'Il prend aussi environ 1,7 Go de mémoire quand il lit, puis la rend au bout de dix minutes sans message.', en: 'It also uses about 1.7 GB of memory while it reads, and frees it after ten minutes without a message.' },
        running: { fr: 'Installation en cours', en: 'Installing' },
        failed: { fr: 'L’installation n’a pas abouti. Réessaie, ou ouvre « Modèles locaux » pour voir ce qui bloque.', en: 'The installation did not finish. Try again, or open “Local models” to see what blocks it.' },
        noSeam: { fr: 'Active « Modèles locaux Ollama » dans Kybernos Suite pour installer ce modèle.', en: 'Turn on “Ollama local models” in Kybernos Suite to install this model.' },
        noBrew: { fr: 'Installe Ollama depuis ollama.com/download, puis reviens ici.', en: 'Install Ollama from ollama.com/download, then come back here.' },
        busy: { fr: 'Une autre installation est en cours dans « Modèles locaux ». Attends sa fin.', en: 'Another installation is running in “Local models”. Wait for it to end.' },
        stopped: { fr: 'Ollama est installé mais ne répond pas. Le bouton le démarre et vérifie le modèle.', en: 'Ollama is installed but does not answer. The button starts it and checks the model.' },
        changed: { fr: 'Ta version d’Ollama a changé à l’intérieur et ne fait plus cette lecture. Les règles continuent. Une mise à jour de Kybernos est nécessaire.', en: 'Your version of Ollama changed inside and no longer does this reading. The rules go on. Kybernos needs an update.' },
        slow: { fr: 'Le modèle n’a pas démarré à temps. Nouvel essai au prochain message, une minute plus tard au plus tôt.', en: 'The model did not start in time. It is tried again at a later message, a minute from now at the earliest.' },
        host: { fr: 'Kybernos ne répond pas. Recharge la page.', en: 'Kybernos does not answer. Reload the page.' },
        limitsTitle: { fr: 'Ce qui n’est pas couvert', en: 'What is not covered' },
        limits: { fr: 'Les images, les agents de code externes et les appels vocaux. Un nom peut aussi échapper à la lecture : pour un dossier sensible, choisis un modèle local.', en: 'Pictures, external coding agents and voice calls. A name can also escape the reading: for a sensitive file, pick a local model.' },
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
.kpii-bar{width:100%;max-width:360px;height:6px;border-radius:3px;overflow:hidden;background:var(--dsw-alias-border-l2)}
.kpii-bar>i{display:block;height:100%;background:var(--dsw-alias-brand-primary)}
@media (pointer:coarse){.kpii-btn{min-height:44px}}
`
      const ask = async (path, init) => { try { return await (await fetch(path, { cache: 'no-store', ...init })).json() } catch (e) { return { ok: false, error: 'host' } } }
      /** The one sentence under the state, and whether a button can do something about it. */
      const advice = (s) => {
        if (s.mode === 'names') return { text: 'namesText', button: null }
        if (!s.canInstall) return { text: 'noSeam', button: null }
        if (s.reason === 'OLLAMA_ABSENT') return { text: 'rulesText', button: 'installBoth' }
        if (s.reason === 'MODEL_ABSENT') return { text: 'rulesText', button: 'install' }
        if (s.reason === 'OLLAMA_STOPPED') return { text: 'stopped', button: 'install' }
        if (s.reason === 'ENGINE_SLOW') return { text: 'slow', button: null }
        return { text: 'changed', button: null }
      }
      const REFUSED = { 'local-models-off': 'noSeam', 'brew-indisponible': 'noBrew', 'ollama-absent': 'noBrew', occupe: 'busy', host: 'host' }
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
            a !== null && a.button !== null && !running ? h('p', null, t('size')) : null,
            a !== null && a.button !== null && !running ? h('button', { type: 'button', className: 'kpii-btn', 'data-act': 'pii-install', onClick: install }, t(a.button)) : null,
            running ? h('p', { role: 'status', 'data-kb': 'pii-progress' }, t('running') + (job !== null && Number.isFinite(job.percent) ? ' · ' + job.percent + ' %' : '…')) : null,
            running && job !== null && Number.isFinite(job.percent) ? h('div', { className: 'kpii-bar', 'aria-hidden': 'true' }, h('i', { style: { width: job.percent + '%' } })) : null,
            s !== null && broke !== '' ? h('p', { role: 'alert', 'data-kb': 'pii-error' }, t(broke)) : null),
          h('section', { className: 'kpii-card' }, h('h3', null, t('limitsTitle')), h('p', null, t('limits')), h('p', null, t('added'))))
      }
      return {
        name: 'kybernos-pii',
        inject: ['slots'],
        __test: { T, advice, REFUSED },
        apply (ctx) {
          ctx.effect(() => { const s = document.createElement('style'); s.dataset.plugin = '@local/kybernos-pii'; s.textContent = CSS; document.head.append(s); return () => s.remove() }, 'kybernos-pii: styles')
          ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'kybernos-pii', order: 31, label: () => t('title') }, Page)), 'kybernos-pii: settings page')
        }
      }
    } catch (e) {
      try { console.error('[kybernos-pii] disabled', e) } catch (e2) { /* no console */ }
      return { apply () {} }
    }
  }
})
