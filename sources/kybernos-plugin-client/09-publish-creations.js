    // ── Publish: a page of the Creations goes online at <name>.kaby.app
    // The Publish button (header of the preview, « … » menu of a tile) is the person's yes: nothing asks again here, Kaby's own tool does in its chat. The routes are the Cloud
    // plugin's `/kybernos-cloud/sites*` (site-page.mjs): they carry the account, read the page from its folder and answer a CODE, which this file words. The button and the « Online »
    // mark are drawn only where those routes answer (not in a team's own DSH, not on a server without the feature, not without the Cloud plugin).
    const KB_SITE_NAME_RE = /^[a-z0-9](?:[a-z0-9-]{1,30})[a-z0-9]$/
    const kbIsPage = (name) => /\.html?$/i.test(String(name === null || name === undefined ? '' : name))
    const kbSites = (() => {
      let st = { phase: 'idle', connected: false, sites: [], count: 0, max: null, at: 0, reserved: [] }
      let inflight = null
      const subs = new Set()
      const set = (patch) => { st = Object.assign({}, st, patch); subs.forEach((f) => { try { f() } catch (e) { /* a listener that is gone */ } }) }
      const post = (url, body) => fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        .then((r) => r.json().catch(() => null))
        .then((j) => (j !== null && typeof j === 'object' ? j : { ok: false, error: 'no_answer' }))
        .catch(() => ({ ok: false, error: 'no_answer' }))
      // The list the account holds, at most every 30 s unless forced. `off`: the routes are not here; `unknown`: they are, the server did not answer.
      const load = (force) => {
        if (inflight !== null) return inflight
        if (force !== true && st.at > 0 && Date.now() - st.at < 30000) return Promise.resolve(st)
        inflight = fetch('/kybernos-cloud/sites', { credentials: 'same-origin' }).then((r) => r.json().catch(() => null)).catch(() => null).then((j) => {
          inflight = null
          if (j === null || typeof j !== 'object') set({ phase: 'off', at: Date.now() })
          else if (j.ok === true && j.available !== false) set({ phase: 'ready', connected: j.connected === true, sites: Array.isArray(j.sites) ? j.sites : [], count: Number(j.count) || 0, at: Date.now() })
          else if (j.ok === false && (j.error === 'no_answer' || /^http_5/.test(String(j.error)))) set({ phase: st.phase === 'ready' ? 'ready' : 'unknown', at: Date.now() })
          else set({ phase: 'off', at: Date.now() })
          return st
        })
        return inflight
      }
      const live = (s) => s !== null && s !== undefined && s.state !== 'taken_down'
      const words = (code, r) => {
        const x = r !== null && r !== undefined && typeof r === 'object' ? r : {}
        switch (code) {
          case 'slug_taken': return kbe('That name is already used by someone else: choose another.')
          case 'invalid_slug': return kbe('A name is 3 to 32 letters, digits or hyphens, with no hyphen at the start or the end.')
          case 'reserved_slug': return kbe('That name is reserved: choose another.')
          case 'taken_down': return kbe('That name was taken down by Kybernos and cannot be used again: choose another.')
          case 'too_many_sites': return kbe('You have reached the limit of pages online') + (typeof x.max === 'number' ? ' (' + x.max + ')' : '') + '. ' + kbe('Take one down to put this one online.')
          case 'too_big': return kbe('This page is too big for the server: a page can be 4 MB at most.')
          case 'invalid_files': return kbe('The server refused some of the files.')
          case 'rate_limited': return kbe('Too many publications in a minute: wait a moment, then try again.')
          case 'host_error': return kbe('The hosting did not answer. Nothing was changed: try again in a minute.')
          case 'try_again': return kbe('That name is being cleaned up, or the page changed while it was put online: try again in a minute.')
          case 'busy': return kbe('The server is busy putting other pages online: try again in a moment.')
          case 'building': return kbe('The page is still being put online. Press the button again in a few seconds: it is the same page, not a second one.')
          case 'no_answer': return kbe('Kybernos did not answer. Nothing was changed: try again in a minute.')
          case 'invalid_path': return kbe('Only an HTML page of your Creations can be put online.')
          case 'not_found': return x.plan === true ? kbe('That file does not exist any more.') : kbe('Putting a page online is not available on this server yet.')
          case 'not_on_this_server': return kbe('Putting a page online is not available on this server yet.')
          default: return kbe('The page could not be put online.')
        }
      }
      return {
        words: words,
        state: () => st,
        subscribe: (f) => { subs.add(f); load(false); return () => { subs.delete(f) } },
        load: load,
        shown: () => st.phase === 'ready' || st.phase === 'unknown',
        siteOf: (path) => st.sites.find((s) => live(s) && Array.isArray(s.paths) && s.paths.indexOf(path) >= 0) || null,
        downOf: (path) => st.sites.find((s) => s.state === 'taken_down' && Array.isArray(s.paths) && s.paths.indexOf(path) >= 0) || null,
        plan: (path) => post('/kybernos-cloud/sites/plan', { path: path }).then((r) => { if (r.ok === true && Array.isArray(r.reserved)) set({ reserved: r.reserved }); return r }),
        publish: (path, name) => post('/kybernos-cloud/sites/publish', Object.assign({ path: path }, typeof name === 'string' && name !== '' ? { name: name } : {})).then((r) => {
          if (r.ok === true) load(true)
          else if (typeof r.max === 'number') set({ max: r.max })
          return r
        }),
        remove: (slug) => post('/kybernos-cloud/sites/remove', { slug: slug }).then((r) => { if (r.ok === true || r.error === 'not_found') load(true); return r }),
      }
    })()
    const useKbSites = () => {
      const pair = React.useState(0)
      React.useEffect(() => kbSites.subscribe(() => pair[1]((n) => n + 1)), [])
      return kbSites.state()
    }
    const kbSiteWhen = (iso) => {
      try { return new Date(iso).toLocaleString(kbLocaleTag(), { dateStyle: 'medium', timeStyle: 'short' }) } catch (e) { return '' }
    }
    const kbSiteFiles = (n) => (n === 1 ? kbe('1 file', '1 fichier') : n + ' ' + kbe('files', 'fichiers'))
    const KbPublishDialog = (p0) => {
      const item = p0.item
      const onClose = p0.onClose
      const sites = useKbSites()
      const viewPair = React.useState('loading')
      const view = viewPair[0]
      const setView = viewPair[1]
      const planPair = React.useState(null)
      const plan = planPair[0]
      const setPlan = planPair[1]
      const namePair = React.useState('')
      const name = namePair[0]
      const setName = namePair[1]
      const notePair = React.useState(null)
      const note = notePair[0]
      const setNote = notePair[1]
      const shownPair = React.useState(null)
      const shown = shownPair[0]
      const setShown = shownPair[1]
      const downPair = React.useState(null)
      const downSlug = downPair[0]
      const setDownSlug = downPair[1]
      const copiedPair = React.useState(false)
      const copied = copiedPair[0]
      const setCopied = copiedPair[1]
      const blockPair = React.useState(null)
      const block = blockPair[0]
      const setBlock = blockPair[1]
      const tickPair = React.useState(0)
      const setTick = tickPair[1]
      const cardRef = React.useRef(null)
      const alive = React.useRef(true)
      React.useEffect(() => {
        alive.current = true
        const onKey = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); onClose() } }
        const onResize = () => setTick((n) => n + 1)
        window.addEventListener('keydown', onKey, true)
        window.addEventListener('resize', onResize)
        try { if (cardRef.current !== null) cardRef.current.focus() } catch (e) { /* focus */ }
        return () => { alive.current = false; window.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', onResize) }
      }, [])
      // What the page would send and what the account already holds, read together; the first screen is decided by both.
      React.useEffect(() => {
        ;(async () => {
          const got = await Promise.all([kbSites.load(true), kbSites.plan(item.path)])
          if (alive.current !== true) return
          const pl = got[1]
          if (pl.ok !== true) { setBlock(pl); setView('blocked'); return }
          setPlan(pl)
          setName(pl.slug)
          const on = kbSites.siteOf(item.path)
          if (on !== null) {
            setShown(on)
            if (item.view === 'confirm') { setDownSlug(on.slug); setView('confirm') } else setView('online')
            return
          }
          setView(kbSites.downOf(item.path) !== null ? 'takendown' : 'ready')
        })()
      }, [])

      const reserved = Array.isArray(sites.reserved) ? sites.reserved : []
      const own = sites.sites.filter((s) => s.state !== 'taken_down')
      const nameProblem = (() => {
        if (name === '') return kbe('Choose a name for the address.')
        if (KB_SITE_NAME_RE.test(name) !== true || name.indexOf('--') >= 0) return kbSites.words('invalid_slug')
        if (reserved.indexOf(name) >= 0 || name.indexOf('kb-') === 0) return kbSites.words('reserved_slug')
        if (sites.sites.some((s) => s.slug === name && s.state === 'taken_down')) return kbSites.words('taken_down')
        return null
      })()
      const replaces = nameProblem === null && own.some((s) => s.slug === name && (shown === null || shown.slug !== name))
      const needSignin = sites.phase === 'ready' && sites.connected !== true
      const say = (kind, text, code) => setNote({ kind: kind, text: text, code: code })

      const send = async (slug, back) => {
        setNote(null)
        setView('sending')
        const r = await kbSites.publish(item.path, slug)
        if (alive.current !== true) return
        if (r.ok === true) {
          setShown({ slug: r.slug, url: r.url, updated_at: new Date().toISOString(), files: r.files })
          setView('online')
          say('ok', r.updated === true ? kbe('The page is updated.') : kbe('The page is online.'))
          return
        }
        setView(back)
        if (r.error !== 'not_connected') say('err', kbSites.words(r.error, r), r.error)
        if (r.error === 'not_connected') kbSites.load(true)
      }
      const takeDown = async () => {
        const slug = downSlug
        setNote(null)
        setView('removing')
        const r = await kbSites.remove(slug)
        if (alive.current !== true) return
        if (r.ok === true || r.error === 'not_found') { setShown(null); setView('gone'); return }
        setView('confirm')
        say('err', kbSites.words(r.error, r))
      }
      const copy = (url) => {
        try { if (navigator.clipboard !== null && navigator.clipboard !== undefined) navigator.clipboard.writeText(url).then(() => { if (alive.current === true) setCopied(true) }, () => { /* refused: the address stays on screen */ }) } catch (e) { /* no clipboard */ }
      }
      const open = (url) => { try { window.open(url, '_blank', 'noopener') } catch (e) { /* refused: the address stays on screen */ } }

      const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1200
      const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 800
      const a = item.anchor
      const ancre = a !== null && a !== undefined && vw > 600
      let styleCarte
      if (ancre === true) {
        const w = Math.min(400, vw - 24)
        const left = Math.max(12, Math.min(a.right - w, vw - w - 12))
        const placeSous = vh - a.bottom - 20
        styleCarte = (placeSous < 380 && a.top > placeSous)
          ? { left: left, width: w, bottom: vh - a.top + 8, maxHeight: Math.max(260, a.top - 20) }
          : { left: left, width: w, top: a.bottom + 8, maxHeight: Math.max(260, placeSous) }
      }
      const noteBox = note !== null ? h('div', { className: 'kbsp-msg kbsp-msg-' + note.kind, role: 'status', 'data-kb': 'publish-note' }, note.text) : null
      const fact = (icon, text, mark) => h('div', { className: 'kbpb-fact', 'data-kb': mark }, Icon(icon, 14), h('span', null, text))
      const title = (view === 'online' || view === 'confirm' || view === 'removing' || view === 'gone' || view === 'takendown') ? kbe('Online page') : kbe('Publish this page')
      const head = h('div', { className: 'kbsp-head' },
        h('div', { className: 'kbsp-headtxt' },
          h('h3', { className: 'kbsp-title' }, title),
          h('div', { className: 'kbsp-sub', title: item.path }, item.name)),
        h('button', { type: 'button', className: 'kbsp-ibtn', 'data-kb': 'publish-close', title: kbt('kbui.close'), 'aria-label': kbt('kbui.close'), onClick: onClose }, Icon('x', 16)))
      const closeFoot = h('div', { className: 'kbpb-foot' }, h('button', { type: 'button', className: 'kb6-btn', 'data-kb': 'publish-done', onClick: onClose }, kbt('kbui.close')))
      let body
      let foot = null
      if (view === 'loading' || view === 'sending' || view === 'removing') {
        body = h('div', { className: 'kbsp-body', 'data-kb': 'publish-wait' },
          h('div', { className: 'kbpb-wait', role: 'status' }, Icon('loader', 16), h('span', null, view === 'loading' ? kbe('Checking the page…') : (view === 'sending' ? kbe('Putting it online…') : kbe('Taking it down…')))))
      } else if (view === 'blocked') {
        const largest = block !== null && Array.isArray(block.largest) ? block.largest : []
        body = h('div', { className: 'kbsp-body', 'data-kb': 'publish-blocked' },
          h('div', { className: 'kbsp-msg kbsp-msg-err' }, block !== null && block.error === 'too_big'
            ? (typeof block.bytes === 'number' ? kbe('This page is') + ' ' + kbFmtSize(block.bytes) + '. ' : '') + kbe('A page can be 4 MB at most.')
            : (block !== null && block.error === 'invalid_files' && typeof block.message === 'string' ? block.message : kbSites.words(block !== null ? block.error : 'x', { plan: true }))),
          (largest.length > 0 ? h('div', { className: 'kbsp-hint' }, kbe('The largest files') + kbfSep() + largest.map((f) => f.path + ' (' + kbFmtSize(f.bytes) + ')').join(', ') + '. ' + kbe('Make these smaller or remove them, then try again.')) : null))
        foot = closeFoot
      } else if (view === 'ready') {
        const left = plan !== null && Array.isArray(plan.left_out) ? plan.left_out : []
        body = h('div', { className: 'kbsp-body', 'data-kb': 'publish-ready' },
          (needSignin === true ? h('div', { className: 'kbsp-box', 'data-kb': 'publish-signin' },
            h('div', { className: 'kbsp-boxtxt' }, kbe('You are not signed in to Kybernos. Pages are put online from your account.')),
            h('button', { type: 'button', className: 'kb6-btn kb6-btn-primary kbsp-wide', 'data-kb': 'publish-connect', onClick: () => { try { window.dispatchEvent(new Event('kybernos-cloud:open')) } catch (e) { /* no event */ } onClose() } }, kbe('Sign in to Kybernos'))) : null),
          h('div', { className: 'kbpb-label' }, kbe('The address of the page')),
          h('div', { className: 'kbpb-addr' + (nameProblem !== null ? ' bad' : ''), 'data-kb': 'publish-address' },
            h('input', { type: 'text', value: name, autoFocus: true, spellCheck: false, autoCapitalize: 'none', 'aria-label': kbe('The address of the page'), 'aria-invalid': nameProblem !== null ? 'true' : 'false', 'data-kb': 'publish-name', maxLength: 32,
              onChange: (e) => { setNote(null); setName(String(e.target.value).toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')) },
              onKeyDown: (e) => { if (e.key === 'Enter' && nameProblem === null && needSignin !== true) send(name, 'ready') } }),
            h('span', null, '.kaby.app')),
          (nameProblem !== null ? h('div', { className: 'kbsp-msg kbsp-msg-err', 'data-kb': 'publish-name-problem' }, nameProblem)
            : (replaces === true ? h('div', { className: 'kbsp-hint', 'data-kb': 'publish-replaces' }, kbe('You already have a page with this name: putting this one online replaces it.')) : null)),
          fact('fileCheck', kbe('The page and the files it uses') + kbfSep() + (plan !== null ? kbSiteFiles(plan.files) + ' · ' + kbFmtSize(plan.bytes) : ''), 'publish-sent'),
          (left.length > 0 ? fact('info', kbe('Not sent') + kbfSep() + left.slice(0, 4).map((l) => l.path).join(', ') + (left.length > 4 ? ' +' + (left.length - 4) : '') + '. ' + kbe('A page only uses files of its own folder, of the usual web kinds.'), 'publish-left') : null),
          fact('globe', kbe('Public: anyone who has the address can open it. Do not publish private information.'), 'publish-public'),
          fact('link', kbe('Pages online') + kbfSep() + own.length + (typeof sites.max === 'number' ? kbe(' of ', ' sur ') + sites.max : ''), 'publish-count'),
          noteBox,
          ((note !== null && note.code === 'too_many_sites') || (typeof sites.max === 'number' && own.length >= sites.max)
            ? h('div', { className: 'kbpb-pages', 'data-kb': 'publish-pages' }, own.map((s) => h('div', { className: 'kbpb-prow', key: s.slug },
              h('span', { className: 'kbpb-pname', title: s.url }, s.slug + '.kaby.app'),
              h('button', { type: 'button', className: 'kb6-btn', 'data-kb': 'publish-free', onClick: () => { setDownSlug(s.slug); setNote(null); setView('confirm') } }, kbe('Take down…'))))) : null))
        foot = h('div', { className: 'kbpb-foot' },
          h('button', { type: 'button', className: 'kb6-btn', 'data-kb': 'publish-cancel', onClick: onClose }, kbt('kbui.cancel')),
          h('button', { type: 'button', className: 'kb6-btn kb6-btn-primary', 'data-kb': 'publish-go', disabled: nameProblem !== null || needSignin === true, onClick: () => send(name, 'ready') }, Icon('globe', 14), kbe('Put online')))
      } else if (view === 'online') {
        body = h('div', { className: 'kbsp-body', 'data-kb': 'publish-online' },
          h('div', { className: 'kbpb-ok' }, Icon('check', 14), kbe('Online')),
          h('a', { className: 'kbpb-url', href: shown !== null ? shown.url : '#', target: '_blank', rel: 'noopener noreferrer', 'data-kb': 'publish-url' }, shown !== null ? shown.url : ''),
          (shown !== null && shown.updated_at ? h('div', { className: 'kbsp-hint' }, kbe('Last sent') + kbfSep() + kbSiteWhen(shown.updated_at) + (shown.files ? ' · ' + kbSiteFiles(shown.files) : '')) : null),
          h('div', { className: 'kbpb-row' },
            h('button', { type: 'button', className: 'kb6-btn', 'data-kb': 'publish-copy', onClick: () => shown !== null && copy(shown.url) }, Icon('copy', 14), copied === true ? kbe('Address copied') : kbt('kbui.copylink')),
            h('button', { type: 'button', className: 'kb6-btn', 'data-kb': 'publish-open', onClick: () => shown !== null && open(shown.url) }, Icon('globe', 14), kbe('Open the page'))),
          fact('info', kbe('The page is a copy. After you edit the file, press Update to send the new version.'), 'publish-copyinfo'),
          noteBox)
        foot = h('div', { className: 'kbpb-foot' },
          h('button', { type: 'button', className: 'kb6-btn', 'data-kb': 'publish-down', onClick: () => { setDownSlug(shown !== null ? shown.slug : null); setNote(null); setView('confirm') } }, Icon('trash', 14), kbe('Take down…')),
          h('button', { type: 'button', className: 'kb6-btn kb6-btn-primary', 'data-kb': 'publish-update', onClick: () => shown !== null && send(shown.slug, 'online') }, Icon('refresh', 14), kbe('Update')))
      } else if (view === 'confirm') {
        body = h('div', { className: 'kbsp-body', 'data-kb': 'publish-confirm' },
          h('div', { className: 'kbsp-boxh' }, kbe('Take down this page?')),
          h('div', { className: 'kbpb-url' }, (downSlug === null ? '' : 'https://' + downSlug + '.kaby.app')),
          fact('info', kbe('The address stops working within a few minutes (edge cache). Your file stays where it is.'), 'publish-confirm-info'),
          noteBox)
        foot = h('div', { className: 'kbpb-foot' },
          h('button', { type: 'button', className: 'kb6-btn', 'data-kb': 'publish-keep', onClick: () => { setNote(null); setView(shown !== null && shown.slug === downSlug ? 'online' : 'ready') } }, kbe('Keep it online')),
          h('button', { type: 'button', className: 'kb6-btn kbpb-danger', 'data-kb': 'publish-takedown', onClick: takeDown }, Icon('trash', 14), kbe('Take down')))
      } else if (view === 'gone') {
        body = h('div', { className: 'kbsp-body', 'data-kb': 'publish-gone' }, h('div', { className: 'kbsp-msg kbsp-msg-ok' }, kbe('The page is taken down. Its address stops working within a few minutes (edge cache).')))
        foot = closeFoot
      } else {
        const down = kbSites.downOf(item.path)
        body = h('div', { className: 'kbsp-body', 'data-kb': 'publish-takendown' },
          h('div', { className: 'kbsp-boxh' }, kbe('Taken down by Kybernos')),
          h('div', { className: 'kbpb-url' }, down !== null ? down.url : ''),
          h('div', { className: 'kbsp-boxtxt' }, kbe('This page broke the terms of use. If you think this is a mistake, contact Kybernos and give the address above.')))
        foot = h('div', { className: 'kbpb-foot' },
          h('button', { type: 'button', className: 'kb6-btn', onClick: onClose }, kbt('kbui.close')),
          h('button', { type: 'button', className: 'kb6-btn kb6-btn-primary', 'data-kb': 'publish-another', onClick: () => { setName(''); setView('ready') } }, kbe('Choose another name')))
      }
      const fiche = h('div', { className: 'kbsp-overlay' + (ancre === true ? ' anch' : ' center'), 'data-kb': 'publish-dialog', onMouseDown: (e) => { if (e.target === e.currentTarget) onClose() } },
        h('div', { className: 'kbsp-card kbpb-card', ref: cardRef, role: 'dialog', 'aria-label': title, tabIndex: -1, style: styleCarte, 'data-kb': 'publish-card', 'data-view': view, onMouseDown: (e) => e.stopPropagation() }, head, body, foot))
      return kbPortalDe(fiche)
    }
    // Kaby's own card at the head of AI Agent Teams. Kaby is not a team file: its face, name and settings are those of Settings › Kaby
    // (kybernos-kaby-customisation, read through `__KB_KABY__` and `__KB_KABY_FACE__`), so the card says only what those hold and opens that page.
    const kbKabyCardName = () => { const me = kbKabyMe(); return me !== null ? String(me.name) : 'Kaby' }
    const KbKabyAgentCard = () => {
      const name = kbKabyCardName()
      let face = null
      try {
        const f = window.__KB_KABY_FACE__
        if (f !== undefined && f !== null && typeof f.svg === 'function') face = h('span', { className: 'kb8-kaby-face', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: f.svg(document, f.who(), 48).outerHTML } })
      } catch (e) { face = null }
      if (face === null) face = h('span', { className: 'kb8-kaby-face kb8-kaby-face-x', 'aria-hidden': 'true' }, Icon('kbBot', 22))
      const openKaby = () => set({ nav: 'kybers', view: 'kaby', kabySection: null })
      return h('div', { className: 'kb8-kaby', role: 'button', tabIndex: 0, 'data-kb': 'kaby-agent-card', onClick: openKaby, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openKaby() } } },
        face,
        h('span', { className: 'kb8-kaby-txt' },
          h('span', { className: 'kb8-kaby-l1' },
            h('span', { className: 'kb8-name' }, name),
            h('span', { className: 'kb8-kaby-chip' }, kbe('Default', 'Par défaut')),
            h('span', { className: 'kb8-kaby-lock', title: kbe('Kaby cannot be deleted', 'Kaby ne peut pas être supprimé'), 'aria-label': kbe('Kaby cannot be deleted', 'Kaby ne peut pas être supprimé') }, Icon('lock', 13))),
          h('span', { className: 'kb8-cf-sub', title: kbe('Your assistant · answers whatever no other agent holds', 'Ton assistant · répond à tout ce qu’aucun autre agent ne prend') }, kbe('Your assistant · answers whatever no other agent holds', 'Ton assistant · répond à tout ce qu’aucun autre agent ne prend'))),
        h('span', { className: 'kb8-kaby-go' }, kbe('Open', 'Ouvrir'), Icon('chevronRight', 14)))
    }
    // Kaby's sheet: the default agent, set like any AI Agent Team, in the same frame (a second menu beside the page). Its settings are the
    // parts of kybernos-kaby-customisation, drawn one at a time through `__KB_KABY__.panel()`; Settings › Kaby now points here (2026-12-05).
    // ── Messaging: the Kybernos Connect connections an agent answers on
    // One connection has one agent at a time; an agent may have several. A connection no team holds is Kaby's (the default agent). This
    // page only reads and writes through Connect's own seam (`kybernos.connect`: list, setAgent): the numbers, the bots and their sign-in
    // are Connect's. `agent` is the team's id, or 'kaby'. Ticking a connection another agent holds moves it here; unticking gives it back
    // to Kaby. On Kaby's own page a connection is unticked only by giving it to a team, from that team's page.
    const KB_CONNECT_KINDS = { telegram: ['Telegram', 'messageSquare'], whatsapp: ['WhatsApp', 'phone'] }
    const KbMessaging = (props) => {
      const me = typeof props.agent === 'string' && props.agent !== '' ? props.agent : 'kaby'
      const isKaby = me === 'kaby'
      const seam = kbConnectSeam()
      const pair = React.useState({ state: seam === null ? 'absent' : 'loading', list: [], error: '', busy: '' })
      const st = pair[0]
      const setSt = pair[1]
      const read = async () => {
        const c = kbConnectSeam()
        if (c === null) { setSt({ state: 'absent', list: [], error: '', busy: '' }); return }
        try {
          const got = await Promise.resolve(c.list())
          const list = (Array.isArray(got) ? got : []).filter((x) => x !== null && x !== undefined && typeof x.id === 'string')
          setSt({ state: 'ready', list: list, error: '', busy: '' })
        } catch (e) { setSt({ state: 'error', list: [], error: String(e && e.message ? e.message : e), busy: '' }) }
      }
      React.useEffect(() => { read(); return undefined }, [me])
      const holder = (c) => (typeof c.agent === 'string' && c.agent !== '' ? c.agent : 'kaby')
      const teamName = (id) => {
        if (id === 'kaby') return kbKabyCardName()
        const t = kbAgentTeamsSeam.resolve(id)
        return t !== null ? t.name : id
      }
      const toggle = async (c) => {
        const mine = holder(c) === me
        if (mine === true && isKaby === true) return
        const next = mine === true ? 'kaby' : me
        setSt((old) => Object.assign({}, old, { busy: c.id, error: '' }))
        let res = null
        try { res = await Promise.resolve(kbConnectSeam().setAgent(c.id, next)) } catch (e) { res = { ok: false, error: String(e && e.message ? e.message : e) } }
        if (res === null || res === undefined || res.ok !== true) {
          setSt((old) => Object.assign({}, old, { busy: '', error: (res !== null && res !== undefined && typeof res.error === 'string') ? res.error : kbe('Kybernos Connect refused the change.', 'Kybernos Connect a refusé le changement.') }))
          return
        }
        await read()
      }
      const lead = isKaby
        ? kbe('Kaby answers every Kybernos Connect connection no team holds.', 'Kaby répond sur chaque connexion Kybernos Connect qu’aucune équipe ne tient.')
        : kbe('The Kybernos Connect connections this team answers on.', 'Les connexions Kybernos Connect sur lesquelles cette équipe répond.')
      const foot = isKaby
        ? kbe('Ticking a connection a team holds gives it back to Kaby. To take one from Kaby, tick it on that team’s Messaging page.', 'Cocher une connexion tenue par une équipe la rend à Kaby. Pour en retirer une à Kaby, coche-la sur la page Messagerie de l’équipe.')
        : kbe('A connection has one agent at a time: ticking one another agent holds moves it here. Unticking gives it back to Kaby. New numbers and bots are added in Kybernos Connect.', 'Une connexion a un seul agent à la fois : cocher une connexion tenue par un autre agent la déplace ici. La décocher la rend à Kaby. Les nouveaux numéros et bots s’ajoutent dans Kybernos Connect.')
      // The page head (team sheet and Kaby's sheet alike) already says the lead: it is not said twice.
      return h('div', { className: 'kb8-msg', 'data-kb': 'agent-messaging', 'data-agent': me, 'data-lead': lead },
        (st.state === 'absent'
          ? h('div', { className: 'kb8-msg-empty', 'data-kb': 'agent-messaging-absent' }, kbe('Kybernos Connect is not installed, or is too old to share its connections. Once it is, its Telegram and WhatsApp connections appear here.', 'Kybernos Connect n’est pas installé, ou trop ancien pour partager ses connexions. Une fois en place, ses connexions Telegram et WhatsApp apparaissent ici.'))
          : st.state === 'loading' ? h('span', { className: 'kb8-sub' }, kbe('Reading the connections…', 'Lecture des connexions…'))
            : st.state === 'error' ? h('div', { className: 'kb8-msg-err' }, '✗ ' + st.error)
              : st.list.length === 0 ? h('div', { className: 'kb8-msg-empty' }, kbe('No connection yet. Add a Telegram bot or a WhatsApp number in Kybernos Connect.', 'Aucune connexion pour l’instant. Ajoute un bot Telegram ou un numéro WhatsApp dans Kybernos Connect.'))
                : h('div', { className: 'kb8-msg-list' }, st.list.map((c) => {
                  const kind = KB_CONNECT_KINDS[c.kind] || [String(c.kind || kbe('Connection', 'Connexion')), 'plug']
                  const who = holder(c)
                  const mine = who === me
                  const label = typeof c.label === 'string' && c.label !== '' ? c.label : (typeof c.name === 'string' && c.name !== '' ? c.name : c.id)
                  const sub = mine === true
                    ? (isKaby ? kbe('Kaby answers', 'Kaby répond') : kbe('This team answers', 'Cette équipe répond'))
                    : kbe('Answered by {who}', 'Répondu par {who}').replace('{who}', teamName(who))
                  const locked = mine === true && isKaby === true
                  return h('div', { key: c.id, className: 'kb8-msg-it', 'data-kb': 'agent-messaging-row', 'data-id': c.id },
                    h('span', { className: 'kb8-msg-ic' }, Icon(kind[1], 16)),
                    h('span', { className: 'kb8-msg-tx' }, h('strong', null, kind[0] + ' · ' + label), h('span', { className: 'kb8-sub' }, sub)),
                    h('button', { type: 'button', role: 'checkbox', 'aria-checked': String(mine), className: 'kb8-msg-cb' + (mine ? ' on' : ''), 'data-kb': 'agent-messaging-toggle', disabled: st.busy !== '' || locked, title: locked ? kbe('Give it to a team from that team’s page.', 'Donne-la à une équipe depuis la page de cette équipe.') : '', 'aria-label': (isKaby ? kbe('Kaby answers on {c}', 'Kaby répond sur {c}') : kbe('This team answers on {c}', 'Cette équipe répond sur {c}')).replace('{c}', kind[0] + ' ' + label), onClick: () => toggle(c) },
                      mine ? Icon('check', 14) : null))
                }))),
        (st.error !== '' && st.state === 'ready' ? h('div', { className: 'kb8-msg-err' }, '✗ ' + st.error) : null),
        (st.state !== 'absent' ? h('p', { className: 'kb8-sub kb8-msg-foot' }, foot) : null))
    }
    // ── Conversations: what the CRM filed under an agent (mockup v9: CRM bar, filter chips, list | conversation | record) ──
    // The CRM (the Agentic Workspace's records) keeps every call, SMS, e-mail and note on its timeline; an activity may name the agent
    // that handled it (`agentId`: 'kaby' or a team's id, crm-store.mjs). This page reads that timeline and shows one agent's part.
    // It is a view of the CRM, not a store of its own: deleting a team deletes none of it. Every change goes through the CRM's own
    // routes (PATCH/POST /kybernos/crm/…), so it is in the CRM's journal and can be undone there.
    const KB_CONV_CHANS = { phone: ['Phone', 'Téléphone', 'phone'], widget: ['Widget', 'Widget', 'globe'], whatsapp: ['WhatsApp', 'WhatsApp', 'messageCircle'], telegram: ['Telegram', 'Telegram', 'send'], session: ['Chat sessions', 'Sessions de chat', 'messageCircle'], sms: ['SMS', 'SMS', 'messageSquare'], email: ['E-mails', 'E-mails', 'mail'], note: ['Notes', 'Notes', 'fileText'] }
    // The four channels the mockup always offers; the others show once the CRM holds one of them.
    const KB_CONV_ALWAYS = ['phone', 'widget', 'whatsapp', 'session']
    const kbConvChan = (a) => {
      const s = String(a.source || '').toLowerCase()
      if (s.indexOf('widget') >= 0) return 'widget'
      if (s.indexOf('whatsapp') >= 0) return 'whatsapp'
      if (s.indexOf('telegram') >= 0) return 'telegram'
      if (s.indexOf('session') >= 0 || s.indexOf('chat') >= 0) return 'session'
      if (a.type === 'call') return 'phone'
      if (a.type === 'sms' || a.type === 'email') return a.type
      return 'note'
    }
    const kbConvIcon = (a) => Icon(KB_CONV_CHANS[kbConvChan(a)][2], 14)
    const KB_CRM_STAGE_WORDS = { Lead: ['Lead', 'Prospect'], Qualified: ['Qualified', 'Qualifié'], Proposal: ['Proposal', 'Proposition'], Customer: ['Customer', 'Client'] }
    const kbCrmApp = () => {
      try { return (kbPinnedAppsState.apps || []).find((a) => a !== null && a !== undefined && typeof a.url === 'string' && a.url.indexOf('/kybernos/apps/crm') >= 0) || null } catch (e) { return null }
    }
    const kbOpenCrm = () => { const crm = kbCrmApp(); if (crm !== null) set({ view: 'pinned-app', pinnedAppId: crm.id }) }
    // The page head of Conversations, the same for Kaby and a team: which agent the CRM is filtered on, and the way to the CRM itself.
    const kbConvHeadSub = (who) => [kbe('They live in the CRM, filtered here on ', 'Elles vivent dans le CRM, filtrées ici sur '), h('strong', { key: 'w' }, who), kbe('. Deleting an agent does not delete them.', '. Supprimer un agent ne les supprime pas.')]
    const kbConvHeadAct = () => kbCrmApp() === null ? null : h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kb': 'agent-conversations-crm', onClick: kbOpenCrm }, Icon('externalLink', 14), ' ' + kbe('Open the CRM', 'Ouvrir le CRM'))
    const kbCrmWrite = async (method, path, body) => {
      try {
        const r = await fetch(path, { method: method, credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        let d = null
        try { d = await r.json() } catch (e) { d = null }
        if (r.ok && d !== null && d.ok === true) return { ok: true, data: d }
        return { ok: false, error: d !== null && typeof d.error === 'string' ? d.error : 'HTTP ' + String(r.status) }
      } catch (e) { return { ok: false, error: String(e && e.message ? e.message : e) } }
    }
    // A transcript written « Name: text » line by line becomes bubbles (the agent's on the right); any other text is shown as it is.
    const kbConvMsgs = (body, agentName) => {
      const lines = String(body || '').split(/\n+/).map((l) => l.trim()).filter((l) => l !== '')
      const said = lines.map((l) => /^([^:]{1,40}):\s+(.+)$/.exec(l))
      if (lines.length < 2 || said.some((m) => m === null)) return [h('div', { key: 't', className: 'kb9-convtext' }, String(body || ''))]
      const mine = (w) => /^(agent|ai|assistant|bot|kaby|me)$/i.test(w.trim()) || w.trim().toLowerCase() === String(agentName || '').toLowerCase()
      return said.map((m, i) => h('div', { key: i, className: 'msg ' + (mine(m[1]) ? 'me' : 'them') }, m[2]))
    }
    const kbInitials = (name) => String(name || '?').split(/\s+/).filter((x) => x !== '').slice(0, 2).map((x) => x[0].toUpperCase()).join('') || '?'
    const KbConversations = (props) => {
      const mine = typeof props.agent === 'string' && props.agent !== '' ? props.agent : 'kaby'
      const pair = React.useState({ state: 'loading', contacts: {}, companies: {}, all: [], error: '', kind: 'all', sel: '', agent: mine })
      const st = pair[0]
      const setSt = pair[1]
      const revPair = React.useState(0)
      const setRev = revPair[1]
      React.useEffect(() => {
        let alive = true
        // sync=0: a read for this view, which does not pull the phone line's events in (the CRM app does that when it opens).
        fetch('/kybernos/crm/data?sync=0', { credentials: 'same-origin' })
          .then((r) => { if (!r.ok) throw new Error('HTTP ' + String(r.status)); return r.json() })
          .then((d) => {
            if (!alive) return
            const data = (d !== null && d !== undefined && d.data !== undefined) ? d.data : d
            const byId = (list) => { const o = {}; for (const c of (Array.isArray(list) ? list : [])) { if (c !== null && typeof c === 'object' && typeof c.id === 'string') o[c.id] = c } return o }
            const all = (data !== null && data !== undefined && Array.isArray(data.activities) ? data.activities : []).filter((a) => a !== null && a !== undefined && typeof a.id === 'string')
              .sort((x, y) => (Date.parse(y.createdAt) || 0) - (Date.parse(x.createdAt) || 0))
            setSt((old) => Object.assign({}, old, { state: 'ready', contacts: byId(data && data.contacts), companies: byId(data && data.companies), all: all, error: '' }))
          })
          .catch((e) => { if (alive) setSt((old) => Object.assign({}, old, { state: 'error', error: String(e && e.message ? e.message : e) })) })
        return () => { alive = false }
      }, [mine, revPair[0]])
      const who = mine === 'kaby' ? 'Kaby' : (typeof props.name === 'string' && props.name !== '' ? props.name : mine)
      const agentName = (id) => id === 'kaby' ? 'Kaby' : id === mine ? who : ((st.all.find((a) => a.agentId === id && typeof a.agentName === 'string') || { agentName: id }).agentName)
      const acts = st.all.filter((a) => st.agent === '' ? typeof a.agentId === 'string' : a.agentId === st.agent)
      const agents = [mine].concat(st.all.map((a) => a.agentId).filter((x) => typeof x === 'string' && x !== mine)).filter((x, i, arr) => arr.indexOf(x) === i)
      const chans = KB_CONV_ALWAYS.concat(Object.keys(KB_CONV_CHANS).filter((c) => KB_CONV_ALWAYS.indexOf(c) < 0 && acts.some((a) => kbConvChan(a) === c)))
      const todo = acts.filter((a) => a.unhandled === true).length
      const shown = acts.filter((a) => st.kind === 'all' || (st.kind === 'todo' ? a.unhandled === true : kbConvChan(a) === st.kind))
      const selAct = shown.find((a) => a.id === st.sel) || shown[0] || null
      const pick = (o) => setSt((old) => Object.assign({}, old, o))
      const title = (a) => { const ct = st.contacts[a.contactId]; return ct !== undefined ? ct.name : kbe('Unknown', 'Inconnu') }
      return h('div', { 'data-kb': 'agent-conversations', 'data-agent': mine },
        h('div', { className: 'crmbar' },
          h('span', { className: 'crmt' }, Icon('users', 14), ' CRM'), h('span', { className: 'sub' }, '›'), h('span', null, kbe('Conversations', 'Conversations')), h('span', { className: 'grow' }),
          h('label', { className: 'sub', htmlFor: 'kb9-conv-agent' }, kbe('Agent', 'Agent')),
          h('select', { className: 'field', id: 'kb9-conv-agent', style: { maxWidth: '230px' }, 'data-kb': 'agent-conversations-agent', value: st.agent, onChange: (e) => pick({ agent: e.target.value, sel: '' }) },
            h('option', { value: '' }, kbe('All agents', 'Tous les agents')),
            agents.map((id) => h('option', { key: id, value: id }, agentName(id))))),
        (st.state === 'loading' ? h('p', { className: 'sub' }, kbe('Reading the CRM…', 'Lecture du CRM…'))
          : st.state === 'error' ? h('div', { className: 'banner bad', role: 'alert' }, Icon('triangleAlert', 16), h('span', null, kbe('The CRM could not be read: ', 'Le CRM n’a pas pu être lu : ') + st.error))
            : h(React.Fragment, null,
              h('div', { className: 'chips', style: { marginBottom: '12px' }, role: 'radiogroup', 'aria-label': kbe('Show', 'Afficher') },
                [['all', kbe('All', 'Tout')], ['todo', kbe('To handle', 'À traiter') + (todo > 0 ? ' · ' + String(todo) : '')]].concat(chans.map((c) => [c, kbe(KB_CONV_CHANS[c][0], KB_CONV_CHANS[c][1])]))
                  .map((k) => h('button', { key: k[0], type: 'button', role: 'radio', 'aria-checked': String(st.kind === k[0]), className: 'chip' + (st.kind === k[0] ? ' on' : ''), 'data-kb': 'agent-conversations-kind', 'data-kind': k[0], onClick: () => pick({ kind: k[0], sel: '' }) }, k[1]))),
              (acts.length === 0 ? h('div', { className: 'empty', 'data-kb': 'agent-conversations-empty' }, kbe('Nothing in the CRM names {who} yet. A call, an SMS or an e-mail is filed under the agent that handled it when that agent names itself.', 'Rien dans le CRM ne nomme encore {who}. Un appel, un SMS ou un e-mail est classé sous l’agent qui l’a traité quand cet agent se nomme.').replace('{who}', st.agent === '' ? kbe('an agent', 'un agent') : agentName(st.agent)))
                : shown.length === 0 ? h('div', { className: 'empty' }, kbe('Nothing of this kind.', 'Rien de ce type.'))
                  : h('div', { className: 'crm5' },
                    h('div', { className: 'crml5' }, shown.slice(0, 50).map((a) => h('button', { type: 'button', key: a.id, className: 'cv5' + (selAct !== null && selAct.id === a.id ? ' on' : ''), 'aria-pressed': String(selAct !== null && selAct.id === a.id), 'data-kb': 'agent-conversations-row', 'data-id': a.id, onClick: () => pick({ sel: a.id }) },
                      h('span', { className: 'cvi' }, kbConvIcon(a)),
                      h('span', { className: 'grow' },
                        h('span', { className: 'cvt' }, h('strong', null, title(a)), h('span', { className: 'sub' }, String(a.time || ''))),
                        h('span', { className: 'sub ell' }, String(a.subject || a.body || '')),
                        (a.unhandled === true ? h('span', { className: 'chip ask' }, kbe('To handle', 'À traiter')) : st.contacts[a.contactId] === undefined ? h('span', { className: 'chip' }, kbe('No record', 'Sans fiche')) : null))))
                      .concat(shown.length > 50 ? [h('p', { key: 'more', className: 'fine' }, kbe('The 50 most recent. The CRM has them all.', 'Les 50 plus récentes. Le CRM les a toutes.'))] : [])),
                    (selAct !== null ? h(KbConvDetail, { key: selAct.id, act: selAct, agentName: agentName(selAct.agentId), contacts: st.contacts, companies: st.companies, all: st.all, onPick: (id) => pick({ sel: id, kind: 'all', agent: '' }), onChanged: () => setRev((n) => n + 1) }) : null))))),
        h('details', { className: 'hlp' }, h('summary', null, kbe('How a conversation lands on a record', 'Comment une conversation arrive sur une fiche')),
          h('div', { className: 'hb' },
            h('p', null, kbe('A call or a message is filed on the record whose phone number or e-mail matches it. A chat session goes to the record it names.', 'Un appel ou un message est classé sur la fiche dont le numéro ou l’e-mail correspond. Une session de chat va sur la fiche qu’elle nomme.')),
            h('p', null, kbe('With no match, the conversation stays “No record”: nothing is created without you. Every filing is written to the CRM journal and can be undone.', 'Sans correspondance, la conversation reste « Sans fiche » : rien n’est créé sans toi. Chaque classement va dans le journal du CRM et s’y annule.')))))
    }

    // ── One conversation: its text and recording (middle), and the CRM record it belongs to (right) ──
    const KbConvDetail = (props) => {
      const a = props.act
      const ct = props.contacts[a.contactId]
      const pair = React.useState({ busy: '', error: '', listen: false, linking: false, pick: '' })
      const st = pair[0]
      const setSt = pair[1]
      const run = async (key, method, path, body, after) => {
        setSt((o) => Object.assign({}, o, { busy: key, error: '' }))
        const res = await kbCrmWrite(method, path, body)
        if (res.ok !== true) { setSt((o) => Object.assign({}, o, { busy: '', error: res.error })); return null }
        if (typeof after === 'function') {
          const more = await after(res.data)
          if (more !== null && more !== undefined && more.ok !== true) { setSt((o) => Object.assign({}, o, { busy: '', error: more.error })); return null }
        }
        setSt((o) => Object.assign({}, o, { busy: '', linking: false }))
        props.onChanged()
        return res.data
      }
      const actPath = '/kybernos/crm/activities/' + encodeURIComponent(a.id)
      const eventId = typeof a.assetEventId === 'string' && a.assetEventId !== '' ? a.assetEventId : ''
      const recSrc = eventId !== '' ? '/kybernos/crm/recording/' + encodeURIComponent(eventId) : (typeof a.recordingUrl === 'string' && a.recordingUrl.indexOf('/kybernos/crm/recording/') === 0 ? a.recordingUrl : '')
      const mineToo = ct !== undefined ? props.all.filter((x) => x.contactId === ct.id) : []
      const others = mineToo.filter((x) => x.id !== a.id && typeof x.agentId === 'string')
      const contactList = Object.keys(props.contacts).map((k) => props.contacts[k]).sort((x, y) => String(x.name).localeCompare(String(y.name)))
      const remote = typeof a.remoteAddress === 'string' ? a.remoteAddress : ''
      const chan = KB_CONV_CHANS[kbConvChan(a)]
      const co = ct !== undefined && typeof ct.companyId === 'string' ? props.companies[ct.companyId] : undefined
      const createRecord = () => run('create', 'POST', '/kybernos/crm/contacts', {
        name: remote !== '' ? remote : kbe('New contact', 'Nouveau contact'),
        phone: /^[+0-9][0-9 .()-]{4,}$/.test(remote) ? remote : '',
        email: remote.indexOf('@') > 0 ? remote : '',
        needsAction: a.unhandled === true,
        source: 'agent-teams'
      }, (d) => (d.contact !== undefined && d.contact !== null ? kbCrmWrite('PATCH', actPath, { contactId: d.contact.id }) : { ok: false, error: 'no contact' }))
      const linker = st.linking === true ? h('div', { className: 'row', style: { gap: '8px', marginTop: '8px' } },
        h('select', { className: 'field grow', 'aria-label': kbe('Contact', 'Contact'), 'data-kb': 'agent-conversation-pick', value: st.pick, onChange: (e) => { const v = e.target.value; setSt((o) => Object.assign({}, o, { pick: v })) } },
          h('option', { value: '' }, kbe('Choose a contact…', 'Choisir un contact…')),
          contactList.map((c) => h('option', { key: c.id, value: c.id }, c.name))),
        h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', disabled: st.pick === '' || st.busy !== '', 'data-kb': 'agent-conversation-link-go', onClick: () => run('link', 'PATCH', actPath, { contactId: st.pick }) }, kbe('Link', 'Lier'))) : null
      const toggleLink = () => setSt((o) => Object.assign({}, o, { linking: !o.linking }))
      return h(React.Fragment, null,
        h('div', { className: 'crmm5', 'data-kb': 'agent-conversation-detail', 'data-id': a.id },
          h('div', { className: 'row', style: { marginBottom: '10px' } },
            h('span', { className: 'pill' }, Icon(chan[2], 14), ' ' + [kbe(chan[0], chan[1]).replace(/s$/, ''), typeof a.duration === 'string' ? a.duration : ''].filter((x) => x !== '').join(' · ')),
            h('span', { className: 'grow' }),
            (recSrc !== '' && st.listen !== true ? h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'data-kb': 'agent-conversation-listen', onClick: () => setSt((o) => Object.assign({}, o, { listen: true })) }, Icon('play', 14), ' ' + kbe('Listen', 'Écouter')) : null)),
          (st.listen === true && recSrc !== '' ? h('audio', { controls: true, autoPlay: true, preload: 'none', src: recSrc, style: { width: '100%', marginBottom: '10px' }, 'data-kb': 'agent-conversation-audio' }) : null),
          h('div', { className: 'sub', style: { margin: '-4px 0 10px' } }, [props.agentName, String(a.subject || '')].filter((x) => x !== '').join(' · ')),
          h('div', { className: 'msgs', 'data-kb': 'agent-conversation-text' },
            kbConvMsgs(a.body || a.subject, props.agentName),
            (typeof a.summary === 'string' && a.summary !== '' ? h('div', { className: 'msys' }, a.summary) : null)),
          (a.unhandled === true ? h('div', { className: 'acts2' },
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-primary', disabled: st.busy !== '', 'data-kb': 'agent-conversation-handled', onClick: () => run('handled', 'PATCH', actPath, { unhandled: false }) }, Icon('check', 14), ' ' + kbe('Mark as handled', 'Marquer traité'))) : null),
          (st.error !== '' ? h('div', { className: 'banner bad', role: 'alert', style: { marginTop: '10px' } }, Icon('triangleAlert', 16), h('span', null, st.error)) : null)),
        h('aside', { className: 'crmr5', 'data-kb': 'agent-conversation-contact' },
          (ct !== undefined
            ? h(React.Fragment, null,
              h('div', { className: 'row', style: { gap: '10px' } },
                h('span', { className: 'av' }, kbInitials(ct.name)),
                h('div', { className: 'grow', style: { minWidth: 0 } }, h('strong', null, ct.name), h('div', { className: 'sub ell' }, [ct.role, co !== undefined ? co.name : ''].filter((x) => typeof x === 'string' && x !== '').join(' · '))),
                (kbCrmApp() !== null ? h('button', { type: 'button', className: 'iconbtn', 'aria-label': kbe('Open in the CRM', 'Ouvrir dans le CRM'), onClick: kbOpenCrm }, Icon('externalLink', 14)) : null)),
              h('select', { className: 'field stsel', 'aria-label': kbe('Stage in the CRM', 'Étape dans le CRM'), 'data-kb': 'agent-conversation-stage', disabled: st.busy !== '', value: ct.stage, onChange: (e) => { const k = e.target.value; if (ct.stage !== k) run('stage', 'PATCH', '/kybernos/crm/contacts/' + encodeURIComponent(ct.id), { stage: k }) } },
                Object.keys(KB_CRM_STAGE_WORDS).map((k) => h('option', { key: k, value: k }, kbe(KB_CRM_STAGE_WORDS[k][0], KB_CRM_STAGE_WORDS[k][1])))),
              h('dl', { className: 'kv' },
                [[kbe('Amount', 'Montant'), typeof ct.dealValue === 'number' && ct.dealValue > 0 ? ct.dealValue.toLocaleString() : ''], [kbe('Phone', 'Téléphone'), ct.phone], ['Email', ct.email], [kbe('Followed by', 'Suivi par'), ct.agent]]
                  .filter((r) => typeof r[1] === 'string' && r[1] !== '').map((r) => [h('dt', { key: r[0] + 't' }, r[0]), h('dd', { key: r[0] + 'd' }, r[1])])),
              h('h4', null, kbe('Activity', 'Activité')),
              h('div', { className: 'tl' }, mineToo.slice(0, 6).map((x) => h('div', { key: x.id, className: 'tli' }, kbConvIcon(x), h('div', null, h('div', null, (x.type === 'call' ? [kbe(String(x.direction || 'Inbound') + ' call', 'Appel ' + (String(x.direction || '') === 'Outbound' ? 'sortant' : 'entrant')), typeof x.duration === 'string' ? x.duration : ''].filter((y) => y !== '').join(' · ') : String(x.body || x.subject || '')).slice(0, 120)), h('div', { className: 'sub' }, String(x.time || '')))))),
              (others.length > 0 ? h(React.Fragment, null,
                h('h4', null, kbe('Other conversations', 'Autres conversations')),
                h('div', { className: 'tl' }, others.slice(0, 5).map((x) => h('button', { key: x.id, type: 'button', className: 'tli lk', onClick: () => props.onPick(x.id) }, kbConvIcon(x),
                  h('div', null, h('div', null, String(x.subject || x.body || '').slice(0, 90)), h('div', { className: 'sub' }, [kbe(KB_CONV_CHANS[kbConvChan(x)][0], KB_CONV_CHANS[kbConvChan(x)][1]), x.agentName || x.agentId, String(x.time || '')].filter((y) => y !== '').join(' · '))))))) : null),
              h('p', { className: 'fine' }, h('button', { type: 'button', className: 'link', 'data-kb': 'agent-conversation-link', onClick: toggleLink }, kbe('Not the right person? Link to another contact', 'Pas la bonne personne ? Lier à un autre contact'))),
              linker)
            : h(React.Fragment, null,
              h('div', { className: 'row', style: { gap: '10px' } },
                h('span', { className: 'av' }, '?'),
                h('div', { className: 'grow', style: { minWidth: 0 } }, h('strong', null, kbe('No record', 'Sans fiche')), h('div', { className: 'sub ell' }, remote !== '' ? remote : kbe('Unknown caller', 'Appelant inconnu')))),
              h('p', { className: 'sub', style: { margin: '10px 0' } }, kbe('This conversation has no record in the CRM yet. Nothing is created without you.', 'Cette conversation n’a pas encore de fiche dans le CRM. Rien n’est créé sans toi.')),
              h('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
                h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-primary', disabled: st.busy !== '', 'data-kb': 'agent-conversation-create', onClick: createRecord }, Icon('plus', 14), ' ' + kbe('Create the record', 'Créer la fiche')),
                (contactList.length > 0 ? h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', disabled: st.busy !== '', 'data-kb': 'agent-conversation-link', onClick: toggleLink }, Icon('link', 14), ' ' + kbe('Link to a contact', 'Lier à un contact')) : null)),
              linker))))
    }
    const kbKabyBanner = (strong, text) => h('div', { className: 'kb8-kaby-banner', role: 'note', 'data-kb': 'kaby-banner' }, Icon('info', 16), h('span', null, h('strong', null, strong), ' ', text))

    // ── The agent sheet, mockup v9 (2026-12-06)
    // The owner: « the same menu for Kaby, a one-member agent and a team; the content adapts, an item never disappears » (mockup v9,
    // mockups/agent-team-v9.html). The ids below are the sheet's own; Kaby's sheet and a team's sheet each map an id to their page.
    const KB_V9_MENU = [
      ['', ['overview', 'conversations']],
      ['agent', ['identity', 'instructions', 'members', 'workflows']],
      ['voicecalls', ['vface', 'calls']],
      ['channels', ['connect', 'widget']],
      ['capabilities', ['model', 'skills', 'connectors', 'vault']],
      ['work', ['where', 'permissions', 'wake']],
      ['monitoring', ['insight', 'quality']],
      ['settings', ['settings', 'danger']],
    ]
    const KB_V9_IDS = KB_V9_MENU.reduce((a, g) => a.concat(g[1]), [])
    const KB_V9_ICONS = { overview: 'layoutDashboard', conversations: 'messageCircle', identity: 'user', instructions: 'file', members: 'users', workflows: 'zap', vface: 'mic', calls: 'phone', connect: 'send', widget: 'globe', model: 'cpu', skills: 'sparkles', connectors: 'key', vault: 'lock', where: 'monitor', permissions: 'shield', wake: 'alarmClock', insight: 'chartLine', quality: 'target', settings: 'wrench', danger: 'triangleAlert' }
    const kbV9Word = (id) => ({
      agent: kbe('Agent', 'Agent'), voicecalls: kbe('Voice & calls', 'Voix et appels'), channels: kbe('Channels', 'Canaux'), capabilities: kbe('Capabilities', 'Capacités'), work: kbe('Work', 'Travail'), monitoring: kbe('Monitoring', 'Suivi'), settings: kbe('Settings', 'Réglages'),
      overview: kbe('Overview', 'Vue d’ensemble'), conversations: kbe('Conversations', 'Conversations'), identity: kbe('Identity', 'Identité'), instructions: kbe('Instructions', 'Instructions'), members: kbe('Members', 'Membres'), workflows: kbe('Workflows', 'Workflows'),
      vface: kbe('Voice & face', 'Voix et visage'), calls: kbe('Calls', 'Appels'), connect: 'Kybernos Connect', widget: kbe('Widget', 'Widget'), model: kbe('Model', 'Modèle'), skills: kbt('kbui.skills'), connectors: kbe('Connectors', 'Connecteurs'), vault: kbe('Vault', 'Coffre'),
      where: kbe('Where it works', 'Où il travaille'), permissions: kbe('Permissions', 'Autorisations'), wake: kbe('Wake-ups', 'Réveils'), insight: kbt('kbui.insight'), quality: kbe('Quality', 'Qualité'), danger: kbe('Danger zone', 'Zone de danger')
    })[id] || id
    // An older address (the v7 sheets, Settings › Kaby, another plugin) lands on the page that now holds what it named.
    const KB_V9_ALIASES = { voice: 'vface', face: 'vface', messaging: 'connect', apps: 'connectors', modelsettings: 'model', reset: 'danger', roles: 'members', workflow: 'workflows' }
    const kbV9Id = (id) => { if (typeof id !== 'string') return 'overview'; const a = KB_V9_ALIASES[id] !== undefined ? KB_V9_ALIASES[id] : id; return KB_V9_IDS.indexOf(a) >= 0 ? a : 'overview' }
    // The second menu: `current`, `counts` { id: n }, `dots` { id: 'warn' | 'bad' }, `onPick(id)`, `label`, `hook` (data-kb of each item).
    // On a phone (<=760px, agent-team-sheet.css) the list folds into one native picker that stays on top while the page scrolls under it.
    const kbV9Opt = (p, id) => h('option', { key: id, value: id }, kbV9Word(id) + (p.counts && typeof p.counts[id] === 'number' ? ' · ' + p.counts[id] : ''))
    // A page picked in the menu starts at its top: the sheet kept the scroll of the page before, so the ones at the bottom of the menu opened without their title.
    const kbV9NavPick = (ev, pick, id) => {
      const from = ev !== null && ev !== undefined ? ev.currentTarget : null
      pick(id)
      for (let n = from !== null && from !== undefined ? from.closest('nav') : null, i = 0; n !== null && n !== undefined && i < 12; i += 1) {
        n = n.parentElement
        if (n !== null && n !== undefined && n.scrollTop > 0) { n.scrollTop = 0; break }
      }
    }
    const KbV9Nav = (p) => h('nav', { className: 'nav kb9v-nav', 'aria-label': p.label, 'data-kb': 'agent-menu' },
      h('select', { className: 'kb9v-navsel', 'data-kb': 'agent-menu-select', 'aria-label': p.label, value: p.current, onChange: (ev) => p.onPick(ev.target.value) },
        KB_V9_MENU.map((g) => g[0] === '' ? g[1].map((id) => kbV9Opt(p, id)) : h('optgroup', { key: g[0], label: kbV9Word(g[0]) }, g[1].map((id) => kbV9Opt(p, id))))),
      KB_V9_MENU.reduce((out, g) => out.concat(g[0] !== '' ? [h('div', { key: 'g-' + g[0], className: 'grp' }, kbV9Word(g[0]))] : [],
        g[1].map((id) => h('button', { type: 'button', key: id, className: p.current === id ? 'on' : '', 'aria-current': p.current === id ? 'page' : undefined, 'data-kb': p.hook || 'agent-section', 'data-section': id, 'data-tab': typeof p.tabOf === 'function' ? p.tabOf(id) : undefined, onClick: (ev) => kbV9NavPick(ev, p.onPick, id) },
          Icon(KB_V9_ICONS[id], 16), h('span', { className: 't' }, kbV9Word(id)),
          (p.dots !== undefined && p.dots !== null && typeof p.dots[id] === 'string' ? h('span', { className: p.dots[id] === 'bad' ? 'badd' : 'warnd', 'aria-hidden': 'true' }) : null),
          (p.counts !== undefined && p.counts !== null && typeof p.counts[id] === 'number' ? h('span', { className: 'n' }, String(p.counts[id])) : null)))), []))
    // The « Vault » page of an agent, a team or a workspace: drawn by the vault bundle (kybernos-vault, its seam `kybernos.vaultScope`), the same « Allowed for » list as
    // Settings › Vault seen from one side. `scope` is 'chats' (Kaby: the owner's own chats), 'team' or 'workspace'. Without that bundle, one line says so.
    const kbVaultScope = (scope, id, name) => {
      try { const f = globalThis[Symbol.for('kybernos.vaultScope')]; if (typeof f === 'function') { const el = f(h, { scope: scope, id: String(id), name: String(name || id), openVault: () => kbOpenSettingsPage(['kybernos-vault']) }); if (el) return el } } catch (e) { /* the line below */ }
      return h('section', { className: 'c4', 'data-kb': 'vault-scope-off' }, h('p', { style: { margin: 0 } }, kbe('The Vault is not switched on in this app.', 'Le Coffre n’est pas activé dans cette app.')))
    }
    // A page head: its name, one sentence, and at most a few actions on the right (the mockup's .ph).
    const kbV9Head = (title, sub, act) => h('div', { className: 'ph', 'data-kb': 'agent-page-head' }, h('div', { className: 'grow' }, h('h2', null, title), (sub ? h('p', null, sub) : null)), (act !== undefined && act !== null ? h('div', { className: 'row', style: { gap: '8px', flex: 'none' } }, act) : null))
    const kbV9Btn = (label, onClick, kind, icon, hook, opts) => h('button', Object.assign({ type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-' + (kind || 'outline'), 'data-kb': hook, onClick: onClick }, opts || {}), (icon ? Icon(icon, 14) : null), label)
    // A card: the mockup's .c4, with its .c4h title line (title, one line under it, an action on the right).
    const kbV9Card = (title, sub, body, act, key, hook) => h('section', { key: key, className: 'c4', 'data-kb': hook || 'agent-card' },
      ((title || sub || act) ? h('div', { className: 'c4h' }, h('div', { className: 'grow' }, (title ? h('h3', null, title) : null), (sub ? h('p', null, sub) : null)), act || null) : null),
      body)
    const kbV9Soon = () => h('span', { className: 'chip', 'data-kb': 'soon-chip' }, kbe('Coming soon', 'Bientôt'))
    const kbV9Switch = (on, onClick, label, hook, disabled) => h('button', { type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': label, className: 'sw' + (on ? ' on' : ''), 'data-kb': hook, disabled: disabled === true, onClick: onClick })
    const kbV9Seg = (opts, val, onPick, label, hook, disabled, tone) => h('div', { className: 'seg' + (tone ? ' ' + tone : ''), role: 'radiogroup', 'aria-label': label, 'data-kb': hook },
      opts.map((o) => h('button', { type: 'button', key: o[0], role: 'radio', 'aria-checked': o[0] === val ? 'true' : 'false', className: o[0] === val ? 'on' : '', 'data-v': o[0], 'data-value': o[0], disabled: disabled === true, onClick: () => { if (o[0] !== val && typeof onPick === 'function') onPick(o[0]) } }, o[1])))
    const kbV9Row = (label, body, key) => h('div', { className: 'frow', key: key }, h('span', { className: 'fl' }, label), h('div', { className: 'grow' }, body))
    const kbV9Face = (name, url, size) => h('span', { className: 'kb9v-face av4 ini' + (size <= 22 ? ' xs' : ''), style: { width: size + 'px', height: size + 'px' }, title: name },
      h('span', null, (String(name || '?').trim().charAt(0) || '?').toUpperCase()),
      (typeof url === 'string' && url !== '' ? h('img', { src: url, alt: '', onError: (ev) => { try { ev.currentTarget.remove() } catch (e) { /* img */ } } }) : null))
    const kbV9Dialog = (p) => h('div', { className: 'kbm-pk-back', 'data-kb': p.hook || 'agent-dialog', onMouseDown: (ev) => { if (ev.target === ev.currentTarget) p.onClose() } },
      h('div', { className: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': p.title, style: p.width ? { width: p.width + 'px' } : undefined },
        h('div', { className: 'kb9v-dlg-h' }, h('strong', null, p.title), h('span', { className: 'kbm-cb-fill' }), h('button', { type: 'button', className: 'kbm-pk-x', 'aria-label': kbe('Close', 'Fermer'), onClick: p.onClose }, Icon('x', 16))),
        (p.sub ? h('p', { className: 'sub kb9v-dlg-sub' }, p.sub) : null),
        p.children))

    // ── Calls, as one agent sees them: a setup per channel (the setups of Settings › Audio & Video Calls, kybernos-call)
    // `own` is what the Calls plugin keeps for this agent; a channel without its own setup takes the agent's setup, then the app's.
    const KB_V9_CHANNELS = [['web', 'globe'], ['live', 'monitor'], ['widget', 'messageCircle'], ['phone', 'phone'], ['whatsapp', 'messageSquare'], ['telegram', 'send']]
    const kbV9ChanWord = (c) => ({ web: kbe('Website', 'Site web'), live: kbe('Live call', 'Appel en direct'), widget: kbe('Widget', 'Widget'), phone: kbe('Phone', 'Téléphone'), whatsapp: kbe('WhatsApp calls', 'Appels WhatsApp'), telegram: kbe('Telegram calls', 'Appels Telegram') })[c] || c
    const kbV9Calls = (data, agent) => {
      if (data === null || data === undefined || data.settings === undefined) return null
      const s = data.settings
      const own = (s.agents !== undefined && s.agents !== null && s.agents[agent] !== undefined && s.agents[agent] !== null) ? s.agents[agent] : {}
      const eff = kbCallsEffective(data, agent)
      const setups = Array.isArray(data.setups) ? data.setups : []
      const byId = (id) => setups.find((x) => x.id === id) || null
      const base = byId(typeof own.setup === 'string' ? own.setup : (typeof eff.setup === 'string' ? eff.setup : s.defaultSetup)) || byId(s.defaultSetup) || setups[0] || null
      const same = own.channels === undefined || own.channels === null
      const off = Array.isArray(own.off) ? own.off : []
      const rows = KB_V9_CHANNELS.map((c) => {
        const st = same ? base : (byId(own.channels[c[0]]) || base)
        const r = (st !== null && st.channels !== undefined && st.channels[c[0]] !== undefined) ? st.channels[c[0]] : { state: 'no', text: { en: 'No setup.', fr: 'Aucune chaîne.' } }
        // Only count a channel as active when its setup is actually ready ('ok'), not unprovisioned/warning ('warn') or absent ('no') (V6-A3).
        return { id: c[0], icon: c[1], setup: st, state: r.state, text: kbCallsTx(r.text), wanted: off.indexOf(c[0]) < 0, on: off.indexOf(c[0]) < 0 && r.state === 'ok' }
      })
      const used = []
      for (const r of rows) if (r.on && r.setup !== null && used.indexOf(r.setup) < 0) used.push(r.setup)
      return { own: own, eff: eff, setups: setups, base: base, same: same, off: off, rows: rows, used: used, on: rows.filter((r) => r.on).length }
    }
    const kbV9Money = (s) => (s === null || s === undefined) ? '—' : (s.managed === true && (s.cost === null || s.cost === undefined) ? kbe('billed by Kybernos', 'facturé par Kybernos') : (s.cost === 0 ? kbe('free', 'gratuit') : '$' + (Number(s.cost) / 100).toFixed(3).replace(/0$/, '') + '/min'))
    const kbV9SetupGlyph = (s, size) => h('span', { className: 'g9' + (s !== null && s.managed === true ? ' k' : ''), style: { width: size + 'px', height: size + 'px' }, 'aria-hidden': 'true' }, s !== null && s.managed === true ? h('b', null, 'K') : Icon(s !== null && s.mode === 'stages' ? 'cpu' : 'zap', 13))
    // The setup picker of a channel (or of every channel): Kybernos's setups, then the person's own, each with what it can serve there.
    const KbV9SetupPick = (p) => {
      const row = (s) => {
        const r = p.channel === 'all' ? null : (s.channels !== undefined ? s.channels[p.channel] : null)
        const dis = r !== null && r !== undefined && r.state === 'no'
        return h('button', { type: 'button', key: s.id, className: 'sopt9' + (s.id === p.current ? ' on' : '') + (dis ? ' dis' : ''), 'aria-disabled': dis ? 'true' : undefined, 'data-kb': 'agent-calls-setup-option', 'data-setup': s.id, onClick: () => { if (!dis) p.onPick(s.id) } },
          kbV9SetupGlyph(s, 28),
          h('span', { className: 'grow' }, h('strong', null, kbCallsTx(s.name)), h('span', { className: 'sub' }, r !== null && r !== undefined ? kbCallsTx(r.text) : kbCallsTx(s.desc || '')),
            h('span', { className: 'mini9' }, KB_V9_CHANNELS.map((c) => { const x = s.channels !== undefined ? s.channels[c[0]] : null; return h('span', { key: c[0], className: x !== null && x !== undefined ? x.state : 'no', title: kbV9ChanWord(c[0]) + ': ' + (x !== null && x !== undefined ? kbCallsTx(x.text) : '') }, Icon(c[1], 13)) }))),
          h('span', { className: 'sub kbm-mono' }, kbV9Money(s)), (s.id === p.current ? Icon('check', 14) : null))
      }
      return h(kbV9Dialog, { title: p.channel === 'all' ? kbe('Setup for every channel', 'Chaîne pour tous les canaux') : kbe('Setup for {c}', 'Chaîne pour {c}').replace('{c}', kbV9ChanWord(p.channel)), onClose: p.onClose, hook: 'agent-calls-setup-picker', width: 560 },
        h('div', { className: 'g6' }, Icon('lock', 13), kbe('Managed by Kybernos', 'Gérées par Kybernos'), h('span', { className: 'sub' }, kbe('locked · one price per minute, rebilled', 'verrouillées · un prix à la minute, refacturé'))),
        p.setups.filter((s) => s.managed === true).map(row),
        h('div', { className: 'g6' }, kbe('Your setups', 'Tes chaînes'), h('span', { className: 'sub' }, kbe('your keys, Kybernos parts rebilled', 'tes clés, les parts Kybernos refacturées'))),
        (p.setups.filter((s) => s.managed !== true).length === 0 ? h('p', { className: 'fine' }, kbe('None yet.', 'Aucune pour l’instant.')) : p.setups.filter((s) => s.managed !== true).map(row)),
        h('div', { className: 'row', style: { marginTop: '12px' } }, h('span', { className: 'grow' }), kbV9Btn(kbe('Build a setup in Settings › Audio & Video Calls', 'Créer une chaîne dans Réglages › Appels audio et vidéo'), () => { p.onClose(); kbCallsOpenSettings() }, 'outline', 'settings', 'agent-calls-build')))
    }
    // Call me to test: the live call works from here; a call to the phone or on WhatsApp needs the server to call out, which it does not do yet.
    const KbV9CallMe = (p) => {
      const pickPair = React.useState('live')
      const pick = pickPair[0]
      const opts = [['live', 'monitor', kbe('Web call now', 'Appel web maintenant'), kbe('In this window, voice and face when it has one', 'Dans cette fenêtre, la voix et le visage s’il en a un'), true],
        ['phone', 'phone', kbe('Call my phone', 'Appeler mon téléphone'), kbe('Not yet: the server does not call out to test', 'Pas encore : le serveur n’appelle pas encore pour tester'), false],
        ['whatsapp', 'messageSquare', kbe('WhatsApp call', 'Appel WhatsApp'), kbe('Not yet: the server does not call out to test', 'Pas encore : le serveur n’appelle pas encore pour tester'), false]]
      return h(kbV9Dialog, { title: kbe('Call me to test', 'Appelle-moi pour tester'), onClose: p.onClose, hook: 'agent-call-me', width: 480, sub: kbe('{n} calls you with the setup of that channel, its voice and its instructions.', '{n} t’appelle avec la chaîne de ce canal, sa voix et ses instructions.').replace('{n}', p.name) },
        h('div', { className: 'list' }, opts.map((o) => h('button', { type: 'button', key: o[0], className: 'it' + (pick === o[0] ? ' on' : '') + (o[4] ? '' : ' soon'), 'aria-pressed': String(pick === o[0]), 'data-kb': 'agent-call-me-option', 'data-channel': o[0], disabled: o[4] !== true, onClick: () => pickPair[1](o[0]) },
          h('span', { className: 'ic' }, Icon(o[1], 16)), h('span', { className: 'grow' }, h('strong', null, o[2]), h('span', { className: 'sub' }, o[3])), (o[4] ? null : kbV9Soon())))),
        h('div', { className: 'row', style: { marginTop: '12px' } }, h('span', { className: 'grow' }), kbV9Btn(kbe('Call me', 'Appelle-moi'), () => { p.onClose(); p.onLive() }, 'primary', 'phoneCall', 'agent-call-me-go')))
    }
    // The Calls page of an agent. Props: `agent` (its id at the Calls plugin), `name`, `voice` { name, engine } (the agent's voice), `onGo`, `test`.
    const KbV9CallsPage = (p) => {
      const c = kbUseAgentCalls(p.agent)
      const pkPair = React.useState(null)
      const mePair = React.useState(false)
      if (c.missing) return h('div', { className: 'kb8-sp' }, kbV9Head(kbV9Word('calls'), kbe('How people reach {n} by voice, channel by channel.', 'Comment on joint {n} à la voix, canal par canal.').replace('{n}', p.name)), kbCallsAbsent('abs'))
      if (c.data === null) return h('div', { className: 'kb8-sp' }, kbV9Head(kbV9Word('calls'), null), kbCallsLoading('load'))
      const v = kbV9Calls(c.data, p.agent)
      const test = typeof p.test === 'function' ? p.test : () => kbCallTest(p.agent, p.name, {})
      const pickSetup = (channel, id) => {
        pkPair[1](null)
        if (channel === 'all') return c.save({ setup: id, channels: null })
        const ch = {}
        for (const r of v.rows) ch[r.id] = r.setup !== null ? r.setup.id : null
        ch[channel] = id
        return c.save({ channels: ch })
      }
      const setSame = (on) => {
        if (on) return c.save({ channels: null })
        const ch = {}
        for (const r of v.rows) ch[r.id] = v.base !== null ? v.base.id : null
        return c.save({ channels: ch })
      }
      const flip = (id) => { const off = v.off.indexOf(id) >= 0 ? v.off.filter((x) => x !== id) : v.off.concat([id]); return c.save({ off: off }) }
      const setupBtn = (channel, s, small) => h('button', { type: 'button', className: 'sbtn9' + (small ? ' sm' : ''), 'data-kb': 'agent-calls-setup', 'data-channel': channel, disabled: c.busy, onClick: () => pkPair[1](channel) },
        kbV9SetupGlyph(s, small ? 22 : 30),
        h('span', { className: 'grow' }, h('strong', null, s !== null ? kbCallsTx(s.name) : kbe('No setup', 'Aucune chaîne')), (small || s === null ? null : h('span', { className: 'sub' }, kbCallsTx(s.desc || '')))),
        h('span', { className: 'chip' }, (s !== null && s.managed === true ? Icon('lock', 12) : null), kbV9Money(s)), Icon('chevronDown', 14))
      const voiceName = (p.voice !== undefined && p.voice !== null && typeof p.voice.name === 'string' && p.voice.name !== '') ? p.voice.name : kbe('The app voice', 'La voix de l’app')
      const fit = (s) => {
        const sp = (c.data.providers || []).find((x) => x.id === s.blocks.speak) || null
        if (p.voice === undefined || p.voice === null || typeof p.voice.engine !== 'string' || p.voice.engine === '') return ['ok', kbe('{v} speaks on {s}.', '{v} parle sur {s}.').replace('{v}', voiceName).replace('{s}', sp !== null ? kbCallsTx(sp.name) : s.blocks.speak)]
        if (sp !== null && (sp.engine === p.voice.engine || (sp.chain === 'agent' && p.voice.engine === 'cartesia'))) return ['ok', kbe('{v} speaks on {s}.', '{v} parle sur {s}.').replace('{v}', voiceName).replace('{s}', kbCallsTx(sp.name))]
        return ['warn', kbe('{v} is a {e} voice; this setup speaks with {s}: it uses its closest voice.', '{v} est une voix {e} ; cette chaîne parle avec {s} : elle prend sa voix la plus proche.').replace('{v}', voiceName).replace('{e}', p.voice.engine).replace('{s}', sp !== null ? kbCallsTx(sp.name) : s.blocks.speak), 'pickv']
      }
      const stIcon = (st) => Icon(st === 'ok' ? 'check' : (st === 'warn' ? 'triangleAlert' : 'x'), 13)
      const s0 = c.data.settings
      return h('div', { className: 'kb8-sp', 'data-kb': 'agent-calls-page', 'data-agent': p.agent },
        kbV9Head(kbV9Word('calls'), kbe('How people reach {n} by voice, channel by channel.', 'Comment on joint {n} à la voix, canal par canal.').replace('{n}', p.name), kbV9Btn(kbe('Call me to test', 'Appelle-moi pour tester'), () => mePair[1](true), 'primary', 'phoneCall', 'agent-calls-call-me')),
        kbV9Card(null, null, h('div', { className: 'kb9v-col' },
          h('div', { className: 'row' }, h('span', { className: 'grow' }, h('strong', null, kbe('Same setup on every channel', 'La même chaîne sur tous les canaux')), h('span', { className: 'sub kb9v-block' }, kbe('Simplest. Turn it off to choose per channel.', 'Le plus simple. Désactive pour choisir par canal.'))),
            kbV9Switch(v.same, () => setSame(!v.same), kbe('Same setup on every channel', 'La même chaîne sur tous les canaux'), 'agent-calls-same', c.busy)),
          (v.same ? setupBtn('all', v.base, false) : null)), null, 'same', 'agent-calls-same-card'),
        kbV9Card(kbe('Channels', 'Canaux'), kbe('Allowed: {n} of {t}. Each one rings once it is connected (a site, a number).', 'Autorisés : {n} sur {t}. Chacun sonne une fois branché (un site, un numéro).').replace('{n}', String(v.on)).replace('{t}', String(v.rows.length)),
          h('div', null,
            h('div', { className: 'list' }, v.rows.map((r) => h('div', { key: r.id, className: 'it kb9v-ch ' + r.state + (r.wanted ? '' : ' off'), 'data-kb': 'agent-calls-channel', 'data-channel': r.id, 'data-state': r.state },
              h('span', { className: 'ic' }, Icon(r.icon, 16)),
              h('span', { className: 'grow' }, h('strong', null, kbV9ChanWord(r.id)), h('span', { className: 'st9' + (r.state === 'ok' ? '' : ' ' + r.state) }, (r.state === 'ok' ? null : [stIcon(r.state), ' ']), r.text)),
              (v.same ? null : setupBtn(r.id, r.setup, true)),
              kbV9Switch(r.on, () => flip(r.id), kbV9ChanWord(r.id), 'agent-calls-channel-toggle', c.busy || r.state === 'no')))),
            h('p', { className: 'fine' }, kbe('Text on WhatsApp and Telegram is in Kybernos Connect. The phone number and the WhatsApp number come from there too. Only the live call in the app follows the setup of its channel today; phone and WhatsApp follow it once the server routes them.', 'Le texte sur WhatsApp et Telegram est dans Kybernos Connect. Le numéro de téléphone et le numéro WhatsApp en viennent aussi. Aujourd’hui seul l’appel en direct dans l’app suit la chaîne de son canal ; le téléphone et WhatsApp la suivront quand le serveur les routera.'))), null, 'channels', 'agent-calls-channels'),
        (v.used.length > 0 ? kbV9Card(kbe('{v} on these setups', '{v} sur ces chaînes').replace('{v}', voiceName), kbe('The voice belongs to the agent. Each setup speaks it with its own engine.', 'La voix appartient à l’agent. Chaque chaîne la parle avec son propre moteur.'),
          h('div', { className: 'list' }, v.used.map((s) => { const f = fit(s); return h('div', { key: s.id, className: 'it', 'data-kb': 'agent-calls-voice-fit', 'data-state': f[0] }, kbV9SetupGlyph(s, 28), h('span', { className: 'grow' }, h('strong', null, kbCallsTx(s.name)), h('span', { className: 'st9 ' + f[0] }, stIcon(f[0]), ' ', f[1])), (f[2] === 'pickv' ? kbV9Btn(kbe('Pick a voice', 'Choisir une voix'), () => p.onGo('vface'), 'ghost', null, 'agent-calls-pick-voice') : null)) })), null, 'fit', 'agent-calls-fit') : null),
        (v.used.length > 0 ? kbV9Card(kbe('Cost per minute', 'Coût à la minute'), kbe('Kybernos parts are rebilled on your invoice; your keys are billed by their provider.', 'Les parts Kybernos sont refacturées sur ta facture ; tes clés sont facturées par leur fournisseur.'),
          h('div', null, h('div', { className: 'list' }, v.used.map((s) => h('div', { key: s.id, className: 'it', 'data-kb': 'agent-calls-cost' }, kbV9SetupGlyph(s, 28), h('span', { className: 'grow' }, h('strong', null, kbCallsTx(s.name)), h('span', { className: 'sub' }, s.managed === true ? kbe('One price, everything included', 'Un prix, tout compris') : kbe('Kybernos parts + your keys', 'Parts Kybernos + tes clés'))), h('strong', { className: 'kbm-mono' }, kbV9Money(s))))),
            h('div', { className: 'row', style: { marginTop: '10px' } }, h('span', { className: 'grow sub' }, kbe('Minutes used this month: not counted here yet', 'Minutes utilisées ce mois-ci : pas encore comptées ici')), kbV9Soon())), null, 'cost', 'agent-calls-cost-card') : null),
        // Voice calls (mockup v9): how a call sounds and when it ends. The way of calling is the setup's; the two limits are the app's (Settings › Audio & Video Calls).
        kbV9Card(kbe('Voice calls', 'Appels vocaux'), kbe('How a call sounds and when it ends.', 'Comment sonne un appel et quand il se termine.'),
          h('div', null,
            kbV9Row(kbe('Greeting', 'Accueil'), h('span', { className: 'row' }, h('input', { type: 'text', className: 'field grow', disabled: true, placeholder: kbe('Hello, this is {n}. How can I help?', 'Bonjour, ici {n}. Comment puis-je t’aider ?').replace('{n}', p.name) }), kbV9Soon()), 'greet'),
            kbV9Row(kbe('Speed', 'Vitesse'), h('span', { className: 'row' }, h('input', { type: 'range', min: 50, max: 150, defaultValue: 100, disabled: true, className: 'slider grow', 'aria-label': kbe('Speed', 'Vitesse') }), h('span', { className: 'sub' }, '100 %'), kbV9Soon()), 'speed'),
            h('div', { className: 'frow', key: 'int' }, h('span', { className: 'fl grow' }, kbe('Let the caller interrupt', 'Laisser l’appelant couper'), h('span', { className: 'sub' }, kbe('It stops talking as soon as the caller speaks.', 'Il se tait dès que l’appelant parle.'))), kbV9Soon(), kbV9Switch(true, null, kbe('Let the caller interrupt', 'Laisser l’appelant couper'), 'agent-calls-interrupt', true)),
            h('div', { className: 'frow', key: 'hold' }, h('span', { className: 'fl grow' }, kbe('Hold music while it looks something up', 'Musique d’attente pendant une recherche'), h('span', { className: 'sub' }, kbe('Instead of silence, when a tool takes more than 2 seconds.', 'Au lieu du silence, quand un outil prend plus de 2 secondes.'))), kbV9Soon(), kbV9Switch(false, null, kbe('Hold music', 'Musique d’attente'), 'agent-calls-hold', true)),
            h('div', { className: 'frow', key: 'rec' }, h('span', { className: 'fl grow' }, kbe('Record and transcribe', 'Enregistrer et transcrire'), h('span', { className: 'sub' }, kbe('The caller hears it at the start. Recordings are kept 30 days, transcripts go to Conversations.', 'L’appelant l’entend au début. Les enregistrements sont gardés 30 jours, les transcriptions vont dans Conversations.'))), kbV9Soon(), kbV9Switch(false, null, kbe('Record and transcribe', 'Enregistrer et transcrire'), 'agent-calls-record', true)),
            h('div', { className: 'grid2', style: { marginTop: '6px' }, key: 'lim' },
            h('div', null, h('label', { className: 'lbl' }, kbe('Hang up after a silence of', 'Raccrocher après un silence de')), h('div', { className: 'row' }, h('input', { type: 'number', min: 1, max: 30, className: 'field sm', 'data-kb': 'agent-calls-silence', value: typeof s0.silenceMinutes === 'number' ? s0.silenceMinutes : 5, onChange: (e) => { const n = Number(e.target.value); if (n >= 1 && n <= 30) kbCallsWrite({ silenceMinutes: n }).then((out) => { if (out !== null && out.ok === true) { kbCallsState.data = Object.assign({}, kbCallsState.data, { settings: out.settings }); kbCallsEmit() } }) } }), h('span', { className: 'sub' }, kbe('minutes · every agent', 'minutes · tous les agents')))),
            h('div', null, h('label', { className: 'lbl' }, kbe('Longest call', 'Appel le plus long')), h('div', { className: 'row' }, h('input', { type: 'number', min: 1, max: 240, className: 'field sm', 'data-kb': 'agent-calls-max', value: typeof s0.maxMinutes === 'number' ? s0.maxMinutes : 60, onChange: (e) => { const n = Number(e.target.value); if (n >= 1 && n <= 240) kbCallsWrite({ maxMinutes: n }).then((out) => { if (out !== null && out.ok === true) { kbCallsState.data = Object.assign({}, kbCallsState.data, { settings: out.settings }); kbCallsEmit() } }) } }), h('span', { className: 'sub' }, kbe('minutes · every agent', 'minutes · tous les agents')))))), null, 'voice', 'agent-calls-voice-card'),
        // The phone line (mockup v9): the number comes from Kybernos Connect (numbers ordered in My account); its own greeting and hours are not built yet.
        h('div', { className: 'h9s', 'data-kb': 'agent-calls-phone-line' }, Icon('phone', 13), kbe('Phone line', 'Ligne téléphonique')),
        kbV9Card(null, null, h('div', { className: 'kb9v-col' },
          h('div', { className: 'row' }, h('span', { className: 'ic' }, Icon('phone', 15)), h('span', { className: 'grow' }, h('strong', null, kbe('No number on this agent yet', 'Pas encore de numéro sur cet agent')), h('span', { className: 'sub kb9v-block' }, kbe('A Kybernos number is ordered in My account, then given to an agent in Kybernos Connect.', 'Un numéro Kybernos se commande dans Mon compte, puis se donne à un agent dans Kybernos Connect.'))), kbV9Btn('Kybernos Connect', () => kbOpenSettingsPage(['kybernos-kyber']), 'outline', null, 'agent-calls-phone-connect')),
          kbV9Row(kbe('When does it pick up?', 'Quand décroche-t-il ?'), h('span', { className: 'row' }, kbV9Seg([['always', kbe('Always', 'Toujours')], ['hours', kbe('Outside my hours', 'Hors de mes horaires')], ['busy', kbe('If I don’t answer', 'Si je ne réponds pas')]], 'always', null, kbe('When does it pick up?', 'Quand décroche-t-il ?'), 'agent-calls-pickup', true), kbV9Soon()), 'pick')), null, 'line', 'agent-calls-line-card'),
        (pkPair[0] !== null ? h(KbV9SetupPick, { channel: pkPair[0], setups: v.setups, current: pkPair[0] === 'all' ? (v.base !== null ? v.base.id : '') : ((v.rows.find((r) => r.id === pkPair[0]) || {}).setup || {}).id, onPick: (id) => pickSetup(pkPair[0], id), onClose: () => pkPair[1](null) }) : null),
        (mePair[0] ? h(KbV9CallMe, { name: p.name, onClose: () => mePair[1](false), onLive: test }) : null),
        (c.err !== '' ? h('p', { className: 'fine kb8-ac-err', role: 'alert' }, c.err) : null))
    }

