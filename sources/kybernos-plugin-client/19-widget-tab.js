    // ═══ Onglet « Widget » (fiche AI Team) — besoin validé avec l'utilisateur ═
    // Plusieurs widgets PAR kyber (liste + « Nouveau widget », slug unique) ;
    // CGU PORTÉES PAR LE CRÉATEUR (terms + privacy + footer : le visiteur les
    // accepte avec son compte Kybernos AVANT de discuter) ; interface ET chat
    // (puce /widget du composeur, mêmes réglages) ; canal CHAT SEUL en v1.
    // Le host ne sait pas persister de widget : même parti pris que l'onglet
    // Team, le magasin vit en localStorage par racine+kyber. L'embed porte la
    // ligne officielle app.kybernos.ai/widget.js — le runtime public (widget.js,
    // compte visiteur, validation des CGU) est l'étage serveur, hors client.
    const KBW_COLORS = ['#2F6B54', '#2C3E6B', '#8B6F2E', '#C25E2E', '#7C3AED', '#4B5563', '#4F46E5']
    const KBW_EMBED_BASE = 'https://app.kybernos.ai/widget.js'
    // The runtime a pasted snippet loads (KBW_EMBED_BASE, and the visitor sign-in of widget/widget.js) is the server half and is NOT
    // published: the host of KBW_EMBED_BASE has no DNS record, so a creator could configure a widget, copy the snippet, paste it into a website
    // and never see it load (audit 2026-10-16). While this is false nothing that configures a widget is offered: no « Widget » tab on
    // the Agent Team sheet, no composer chip, no /widget command (the code below stays, as the « Access » tab's does). Turn it on the
    // day a host serves widget.js and the sign-in, and point KBW_EMBED_BASE at it.
    const KBW_PUBLIC_RUNTIME = false
    const kbwKeyOf = (rootId, kyberId) => 'kb.widgets.v1:' + String(rootId || '') + '/' + String(kyberId || '')
    const kbwSlugify = (s) => {
      const base = String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
      return base !== '' ? base : 'widget'
    }
    const kbwSlugOk = (s) => /^[a-z0-9][a-z0-9-]{1,39}$/.test(String(s || ''))
    const kbwNorm = (w) => {
      const src = (w !== null && w !== undefined && typeof w === 'object') ? w : {}
      const now = new Date().toISOString()
      const hex = (typeof src.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(src.color)) ? src.color : KBW_COLORS[0]
      return {
        id: (typeof src.id === 'string' && src.id !== '') ? src.id : 'w' + String(Date.now()) + String(Math.floor(Math.random() * 90) + 10),
        slug: kbwSlugify(src.slug),
        label: (typeof src.label === 'string') ? src.label : '',
        enabled: src.enabled === true,
        color: hex,
        position: (src.position === 'left') ? 'left' : 'right',
        title: (typeof src.title === 'string') ? src.title : '',
        greeting: (typeof src.greeting === 'string') ? src.greeting : '',
        termsUrl: (typeof src.termsUrl === 'string') ? src.termsUrl : '',
        termsVersion: (typeof src.termsVersion === 'number' && src.termsVersion > 0) ? src.termsVersion : 1,
        privacyUrl: (typeof src.privacyUrl === 'string') ? src.privacyUrl : '',
        footer: (typeof src.footer === 'string') ? src.footer : '',
        createdAt: (typeof src.createdAt === 'string') ? src.createdAt : now,
        updatedAt: (typeof src.updatedAt === 'string') ? src.updatedAt : now,
      }
    }
    const kbwLoad = (rootId, kyberId) => {
      try {
        if (typeof localStorage === 'undefined' || localStorage === null) return []
        const raw = localStorage.getItem(kbwKeyOf(rootId, kyberId))
        if (raw === null || raw === undefined) return []
        const c = JSON.parse(raw)
        if (c === null || typeof c !== 'object' || Array.isArray(c.items) !== true) return []
        return c.items.map(kbwNorm)
      } catch (e) { return [] }
    }
    const kbwSave = (rootId, kyberId, items) => {
      try {
        if (typeof localStorage !== 'undefined' && localStorage !== null) localStorage.setItem(kbwKeyOf(rootId, kyberId), JSON.stringify({ v: 1, items: items }))
      } catch (e) { /* quota : l'écran garde son état, l'erreur est silencieuse */ }
      return items
    }
    const kbwEmbedOf = (w) => '<' + 'script src="' + KBW_EMBED_BASE + '" data-team="' + w.slug + '" data-color="' + w.color + '" data-position="' + w.position + '" data-format="bubble"><' + '/script>'
    const kbwCopy = (text) => {
      try {
        if (typeof navigator !== 'undefined' && navigator !== null && navigator.clipboard !== undefined && navigator.clipboard !== null && typeof navigator.clipboard.writeText === 'function') { navigator.clipboard.writeText(text); return true }
      } catch (e) { /* repli ci-dessous */ }
      try {
        const ta = document.createElement('textarea')
        ta.value = text
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        const ok = document.execCommand('copy')
        document.body.removeChild(ta)
        return ok
      } catch (e) { return false }
    }
    // `/widget slug=sales titre="Ask the Sales team" …` — clés acceptées (fr ou
    // en) : slug, nom|label, titre|title, accueil|greeting, couleur|color,
    // position (droite|right|gauche|left), terms, privacy, footer,
    // actif|enable (on|off|oui|non|true|false). « liste » dresse le récapitulatif.
    const kbwParseArgs = (rest) => {
      const out = {}
      const re = /([a-zA-Z_]+)\s*=\s*("([^"]*)"|'([^']*)'|(\S+))/g
      let m = re.exec(String(rest || ''))
      while (m !== null) {
        out[m[1].toLowerCase()] = (m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : (m[5] !== undefined ? m[5] : '')))
        m = re.exec(String(rest || ''))
      }
      return out
    }
    const kbwApplyArgs = (items, a) => {
      const slug = (typeof a.slug === 'string' && a.slug !== '') ? kbwSlugify(a.slug) : ''
      let cible = null
      if (slug !== '') cible = items.find((x) => x.slug === slug) || null
      if (cible === null && slug === '' && items.length > 0) cible = items[0]
      const nouveau = (cible === null)
      const base = (nouveau === true) ? kbwNorm({ id: 'w' + String(Date.now()), slug: (slug !== '' ? slug : 'widget'), label: (a.nom !== undefined ? a.nom : (a.label !== undefined ? a.label : (slug !== '' ? slug : 'Widget'))), enabled: true }) : Object.assign({}, cible)
      const patch = { updatedAt: new Date().toISOString() }
      if (a.nom !== undefined || a.label !== undefined) patch.label = String(a.nom !== undefined ? a.nom : a.label)
      if (a.titre !== undefined || a.title !== undefined) patch.title = String(a.titre !== undefined ? a.titre : a.title)
      if (a.accueil !== undefined || a.greeting !== undefined) patch.greeting = String(a.accueil !== undefined ? a.accueil : a.greeting)
      const coul = (a.couleur !== undefined ? a.couleur : a.color)
      if (typeof coul === 'string' && /^#[0-9a-fA-F]{6}$/.test(coul)) patch.color = coul
      if (a.position !== undefined) patch.position = (/^(gauche|left)$/i.test(String(a.position)) ? 'left' : 'right')
      if (a.terms !== undefined) patch.termsUrl = String(a.terms)
      if (a.privacy !== undefined) patch.privacyUrl = String(a.privacy)
      if (a.footer !== undefined) patch.footer = String(a.footer)
      const onoff = (a.actif !== undefined ? a.actif : a.enable)
      if (onoff !== undefined) patch.enabled = /^(on|oui|true|1)$/i.test(String(onoff))
      const w = Object.assign({}, base, patch)
      const out = items.filter((x) => x.id !== w.id).concat([w])
      return { items: out, widget: w, created: nouveau }
    }
    const KBW_CSS = `
/* ── Onglet Widget + puce composeur (préfixe kbw-) ── */
.kbw-head{display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap}
.kbw-head .kbw-count{margin-left:auto;font-size:12px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kbw-row{display:flex;align-items:center;gap:11px;padding:10px 2px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.kbw-row:last-child{border-bottom:0}
.kbw-dot{width:14px;height:14px;border-radius:999px;flex:none;box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}
.kbw-row-id{display:flex;flex-direction:column;min-width:0;flex:1;gap:1px}
.kbw-row-slug{font-family:ui-monospace,monospace;font-size:12.5px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbw-row-meta{font-size:11.5px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbw-btn{border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:8px;padding:5px 9px;font:inherit;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;flex:none}
.kbw-btn:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.kbw-btn.primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}
.kbw-btn.danger:hover{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.kbw-sw{width:36px;height:20px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);position:relative;cursor:pointer;flex:none;padding:0}
.kbw-sw.on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
/* The knob is a pair with the track, not a literal white: the "on" track is the brand token, which is near-white in the dark
   scheme (white knob on it, 1.05:1). Same pairing as .kbpv-sw in kybernos-models. */
.kbw-sw-kn{position:absolute;top:1px;left:1px;width:16px;height:16px;border-radius:999px;background:var(--dsw-alias-label-secondary);transition:left .12s}
.kbw-sw.on .kbw-sw-kn{left:17px;background:var(--dsw-alias-label-primary-foreground)}
.kbw-lab{font-size:10.5px;color:var(--dsw-alias-label-secondary);font-weight:600}
.kbw-field{height:40px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:0 12px;font-size:13px;color:var(--dsw-alias-label-primary);outline:none;width:100%;box-sizing:border-box;font-family:inherit}
.kbw-area{min-height:64px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:9px 12px;font-size:13px;color:var(--dsw-alias-label-primary);outline:none;width:100%;box-sizing:border-box;font-family:inherit;resize:vertical}
.kbw-hint{font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.kbw-link{color:var(--dsw-alias-label-primary);text-decoration:underline;text-underline-offset:2px}
.kbw-err{font-size:12px;color:var(--dsw-alias-state-error-primary)}
.kbw-swatch{width:30px;height:30px;border-radius:999px;border:2px solid transparent;cursor:pointer;flex:none;padding:0}
.kbw-swatch.on{outline:2px solid var(--dsw-alias-label-primary);outline-offset:2px}
.kbw-chipopt{border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:999px;padding:5px 12px;font:inherit;font-size:12.5px;cursor:pointer}
.kbw-chipopt.on{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent)}
.kbw-gate{display:flex;align-items:center;gap:9px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2);padding:9px 11px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbw-gate svg{flex:none;color:var(--dsw-alias-brand-primary)}
.kbw-prev{position:relative;height:158px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);overflow:hidden}
/* Éditeur en deux colonnes : formulaire à gauche, aperçu à droite (gagne de
   la hauteur) ; flex-wrap empile l'aperçu sous le formulaire en étroit. */
.kbw-ed-grid{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}
.kbw-ed-main{flex:1 1 340px;min-width:0;display:flex;flex-direction:column;gap:11px}
.kbw-ed-side{flex:1 1 250px;max-width:300px;min-width:230px;display:flex;flex-direction:column;gap:8px;position:sticky;top:12px}
.kbw-ed-side .kbw-prev{height:250px}
.kbw-ed-side .kbw-prev-card{width:216px;right:18px;bottom:54px}
.kbw-ed-side .kbw-prev-l .kbw-prev-card{right:auto;left:18px}
.kbw-ed-side .kbw-prev-dot{right:18px;bottom:16px}
.kbw-ed-side .kbw-prev-l .kbw-prev-dot{right:auto;left:18px}
@media (max-width:760px){.kbw-ed-side{max-width:none;position:static}.kbw-ed-side .kbw-prev{height:170px}}
.kbw-prev-card{position:absolute;right:14px;bottom:46px;width:196px;border-radius:10px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);box-shadow:0 6px 18px rgba(0,0,0,.10);overflow:hidden}
.kbw-prev-l .kbw-prev-card{right:auto;left:14px}
.kbw-prev-head{padding:7px 10px;color:var(--dsw-alias-label-primary-inverted,#fff);font-size:12.5px;font-weight:600}
.kbw-prev-body{padding:8px 10px 4px;font-size:11.5px;color:var(--dsw-alias-label-secondary);line-height:1.45}
.kbw-prev-chip{display:inline-flex;align-items:center;gap:4px;margin:2px 10px 9px;padding:2px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.kbw-prev-dot{position:absolute;right:14px;bottom:12px;width:28px;height:28px;border-radius:999px;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,0,0,.18)}
.kbw-prev-l .kbw-prev-dot{right:auto;left:14px}
.kbw-embed{display:flex;align-items:center;gap:8px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2);padding:8px 10px}
.kbw-embed-code{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,monospace;font-size:11.5px;color:var(--dsw-alias-label-primary)}
.kbw-chipwrap{position:relative;display:inline-flex;align-items:center;gap:8px;margin:2px 16px 6px;align-self:flex-start}
.kbw-chip{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);border-radius:999px;padding:3px 11px;font:inherit;font-size:12px;cursor:pointer}
.kbw-chip:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.kbw-chip-dot{width:8px;height:8px;border-radius:999px;background:var(--dsw-alias-brand-primary)}
.kbw-chip-msg{font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbw-pop{position:absolute;bottom:calc(100% + 8px);left:0;z-index:60;min-width:260px;display:flex;flex-direction:column;gap:8px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 10px 30px rgba(0,0,0,.14);padding:10px}
.kbw-pop-row{display:flex;align-items:center;gap:9px}
.kbw-pop-dot{width:10px;height:10px;border-radius:999px;flex:none}
.kbw-pop-slug{font-family:ui-monospace,monospace;font-size:12px;color:var(--dsw-alias-label-primary);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbw-pop-sw{width:32px;height:18px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);position:relative;cursor:pointer;flex:none;padding:0}
.kbw-pop-sw.on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.kbw-pop-kn{position:absolute;top:1px;left:1px;width:14px;height:14px;border-radius:999px;background:#fff;transition:left .12s}
.kbw-pop-sw.on .kbw-pop-kn{left:15px}
.kbw-pop-empty{font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbw-pop-hint{font-size:11px;color:var(--dsw-alias-label-secondary);border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px}
`
    // ── L'onglet lui-même : liste + éditeur (montable seul par le harnais) ────
    const KbWidgetTab = (props) => {
      const p = (props !== null && props !== undefined) ? props : {}
      const kyber = (p.kyber !== null && p.kyber !== undefined) ? p.kyber : null
      const rootId = String(p.rootId || '')
      const kId = (kyber !== null && typeof kyber.id === 'string') ? kyber.id : ''
      const itemsPair = React.useState(null)
      const items = itemsPair[0]
      const setItems = itemsPair[1]
      const openIdPair = React.useState(null)
      const openId = openIdPair[0]
      const setOpenId = openIdPair[1]
      const draftPair = React.useState(null)
      const draftW = draftPair[0]
      const setDraftW = draftPair[1]
      const armPair = React.useState('')
      const arm = armPair[0]
      const setArm = armPair[1]
      const copiedPair = React.useState(false)
      const copied = copiedPair[0]
      const setCopied = copiedPair[1]
      const errPair = React.useState('')
      const err = errPair[0]
      const setErr = errPair[1]
      React.useEffect(() => { setItems(kbwLoad(rootId, kId)) }, [rootId, kId])
      // I-06: the screen READS the route instead of leaving it dead. `known` separates "this server publishes nothing"
      // (the route answered `{ok:true}` with no url) from "we could not read it" (no route on an older host, a failed
      // fetch): the page must not assert a fact it did not observe. Either way the two manual fields stay the source —
      // nothing here calls `patcher`, so a hand-typed url is never overwritten.
      const legalPair = React.useState({ loaded: false, ok: false, known: false, terms: '', privacy: '' })
      const legal = legalPair[0]
      React.useEffect(() => {
        let alive = true
        // Same rule as `legalLink` on the host side: https anywhere, http only to this machine.
        const urlOf = (x) => {
          const u = x !== null && x !== undefined && typeof x.url === 'string' ? x.url : ''
          if (u === '') return ''
          try {
            const p = new URL(u)
            // Credentials in the url are refused, as `legalLink` does: a terms link with a user:pass@ is a redirection
            // trick, not a terms page.
            if (p.username !== '' || p.password !== '') return ''
            if (p.protocol === 'https:') return u
            return p.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].indexOf(p.hostname) >= 0 ? u : ''
          } catch (e) { return '' }
        }
        fetch('/kybernos-cloud/legal', { cache: 'no-store', credentials: 'same-origin' })
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => {
            if (alive !== true) return
            const known = j !== null && j.ok === true
            const terms = known ? urlOf(j.terms) : ''
            const privacy = known ? urlOf(j.privacy) : ''
            legalPair[1]({ loaded: true, ok: terms !== '' || privacy !== '', known: known, terms: terms, privacy: privacy })
          })
          .catch(() => { if (alive === true) legalPair[1]({ loaded: true, ok: false, known: false, terms: '', privacy: '' }) })
        return () => { alive = false }
      }, [])
      // Historique « Conversations » : source DSH (sessions qui activent ce
      // kyber). La route hôte peut ne pas être montée — la section reste alors
      // silencieuse, l'onglet garde toute sa fonction.
      const convsPair = React.useState(null)
      const convs = convsPair[0]
      const setConvs = convsPair[1]
      React.useEffect(() => {
        let vivant = true
        fetch('/kybernos/widget/api/conversations?kyberId=' + encodeURIComponent(kId)).then((r) => (r.ok ? r.json() : null)).then((rep) => {
          if (vivant === true && rep !== null && rep !== undefined && rep.ok === true) setConvs(rep)
        }).catch(() => { /* route absente : pas de section */ })
        return () => { vivant = false }
      }, [kId])
      if (kyber === null || kId === '') return h('div', { className: 'kbg-empty' }, kbe('Widget: AI Agent Team not found'))
      const liste = (items !== null && items !== undefined && Array.isArray(items) === true) ? items : []
      const card = { background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '16px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '11px' }
      const fieldStyle = { height: '40px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '10px', background: 'var(--dsw-alias-bg-layer-1)', padding: '0 12px', fontSize: '13px', color: 'var(--dsw-alias-label-primary)', outline: 'none', width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' }
      const persister = (next) => {
        kbwSave(rootId, kId, next)
        setItems(next)
        // Publie la porte côté serveur (widget public) — best-effort : l'écran
        // reste fonctionnel même si la route n'est pas encore montée.
        try {
          fetch('/kybernos/widget/api/config', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ kyberId: kId, kyberName: kyber.name, items: next }),
          }).then(() => { /* la réponse n'influence pas l'écran */ }).catch(() => { /* hors ligne : le magasin local fait foi */ })
        } catch (e) { /* fetch indisponible : idem */ }
      }
      const nouveau = () => {
        const base = kbwSlugify(kyber.name || 'widget')
        const n = kbwNorm({ id: 'w' + String(Date.now()), slug: base + (liste.length > 0 ? '-' + String(liste.length + 1) : ''), label: kbt('kbw.created'), enabled: false, title: String(kyber.name || '') })
        setDraftW(n); setOpenId(n.id); setErr(''); setCopied(false)
      }
      const ouvrir = (w) => { setDraftW(Object.assign({}, w)); setOpenId(w.id); setErr(''); setCopied(false); setArm('') }
      const supprimer = (w) => {
        if (arm !== w.id) { setArm(w.id); return }
        setArm('')
        persister(liste.filter((x) => x.id !== w.id))
        if (openId === w.id) { setOpenId(null); setDraftW(null) }
      }
      const enregistrer = () => {
        if (draftW === null || draftW === undefined) return
        const w = kbwNorm(draftW)
        if (kbwSlugOk(w.slug) === false) { setErr(kbt('kbw.slug.bad')); return }
        if (liste.some((x) => x.slug === w.slug && x.id !== w.id) === true) { setErr(kbt('kbw.slug.dup')); return }
        setErr('')
        const existe = liste.some((x) => x.id === w.id)
        persister(existe === true ? liste.map((x) => (x.id === w.id ? w : x)) : liste.concat([w]))
        setOpenId(null); setDraftW(null)
      }
      const patcher = (patch) => setDraftW(Object.assign({}, draftW, patch))
      const apercu = (w) => h('div', { className: 'kbw-prev' + (w.position === 'left' ? ' kbw-prev-l' : ''), 'data-kb': 'widget-preview' },
        h('div', { className: 'kbw-prev-card' },
          h('div', { className: 'kbw-prev-head', style: { background: w.color } }, w.title !== '' ? w.title : w.slug),
          h('div', { className: 'kbw-prev-body' }, w.greeting !== '' ? w.greeting : kbt('kbw.prev.defgreet')),
          h('span', { className: 'kbw-prev-chip' }, Icon('messageCircle', 12), kbt('kbw.prev.chip'))),
        h('span', { className: 'kbw-prev-dot', style: { background: w.color } },
          h('svg', { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: '#fff', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.5 8.5 0 1 1 16.1-3.8z' }))))
      // ── ÉDITEUR (un widget) ──
      if (openId !== null && draftW !== null && draftW !== undefined) {
        return h('div', { style: card, 'data-kb': 'widget-editor' },
          h('div', { className: 'kbw-head' },
            h('button', { type: 'button', className: 'kbw-btn', onClick: () => { setOpenId(null); setDraftW(null) } }, kbt('kbw.back')),
            h('span', { className: 'kbw-count' }, draftW.slug)),
          h('div', { className: 'kbw-ed-grid' },
            h('div', { className: 'kbw-ed-main' },
            h('span', { className: 'kbw-lab' }, kbt('kbw.label')),
            h('input', { value: draftW.label, onChange: (e) => patcher({ label: e.target.value }), style: fieldStyle }),
            h('span', { className: 'kbw-lab' }, kbt('kbw.slug')),
            h('input', { value: draftW.slug, onChange: (e) => patcher({ slug: kbwSlugify(e.target.value) }), style: Object.assign({}, fieldStyle, { fontFamily: 'ui-monospace,monospace' }) }),
            h('span', { className: 'kbw-hint' }, kbt('kbw.slug.hint')),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
              h('button', { type: 'button', className: 'kbw-sw' + (draftW.enabled === true ? ' on' : ''), 'data-kb': 'widget-enable', title: draftW.enabled === true ? kbt('kbw.enabled') : kbt('kbw.off'), onClick: () => patcher({ enabled: draftW.enabled !== true }) },
                h('span', { className: 'kbw-sw-kn' })),
              h('span', { className: 'kbw-hint' }, draftW.enabled === true ? kbt('kbw.enabled') : kbt('kbw.off'))),
            h('span', { className: 'kbw-lab' }, kbt('kbw.appearance')),
            h('span', { className: 'kbw-lab', style: { opacity: .8 } }, kbt('kbw.colour')),
            h('div', { style: { display: 'flex', gap: '9px', flexWrap: 'wrap' } }, KBW_COLORS.map((c) => h('button', { key: c, type: 'button', className: 'kbw-swatch' + (draftW.color === c ? ' on' : ''), style: { background: c }, 'aria-label': c, onClick: () => patcher({ color: c }) }))),
            h('span', { className: 'kbw-lab', style: { opacity: .8 } }, kbt('kbw.position')),
            h('div', { style: { display: 'flex', gap: '8px' } },
              h('button', { type: 'button', className: 'kbw-chipopt' + (draftW.position !== 'left' ? ' on' : ''), onClick: () => patcher({ position: 'right' }) }, kbt('kbw.pos.r')),
              h('button', { type: 'button', className: 'kbw-chipopt' + (draftW.position === 'left' ? ' on' : ''), onClick: () => patcher({ position: 'left' }) }, kbt('kbw.pos.l'))),
            h('span', { className: 'kbw-lab' }, kbt('kbw.message')),
            h('input', { value: draftW.title, placeholder: kbt('kbw.title'), onChange: (e) => patcher({ title: e.target.value }), style: fieldStyle }),
            h('textarea', { value: draftW.greeting, placeholder: kbt('kbw.greeting'), onChange: (e) => patcher({ greeting: e.target.value }), className: 'kbw-area' }),
            h('span', { className: 'kbw-lab' }, kbt('kbw.legal')),
            h('div', { className: 'kbw-gate' },
              h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z' })),
              kbt('kbw.gate')),
            h('input', { value: draftW.termsUrl, placeholder: kbt('kbw.terms'), onChange: (e) => patcher({ termsUrl: e.target.value }), style: fieldStyle }),
            h('input', { value: draftW.privacyUrl, placeholder: kbt('kbw.privacy'), onChange: (e) => patcher({ privacyUrl: e.target.value }), style: fieldStyle }),
            (legal.loaded === true && legal.ok === true
              ? h('div', { className: 'kbw-hint', 'data-kb': 'widget-legal-server' }, kbt('kbw.legal.published'),
                legal.terms !== '' ? h('a', { href: legal.terms, target: '_blank', rel: 'noreferrer noopener', className: 'kbw-link', 'data-kb': 'widget-legal-terms' }, kbt('kbw.terms') + ' ↗') : null,
                legal.terms !== '' && legal.privacy !== '' ? ' · ' : null,
                legal.privacy !== '' ? h('a', { href: legal.privacy, target: '_blank', rel: 'noreferrer noopener', className: 'kbw-link', 'data-kb': 'widget-legal-privacy' }, kbt('kbw.privacy') + ' ↗') : null)
              : (legal.loaded === true ? h('div', { className: 'kbw-hint', 'data-kb': legal.known === true ? 'widget-legal-none' : 'widget-legal-unknown' }, kbt(legal.known === true ? 'kbw.legal.none' : 'kbw.legal.unknown')) : null)),
            h('input', { type: 'number', min: 1, value: draftW.termsVersion, placeholder: kbe('terms version'), onChange: (e) => patcher({ termsVersion: Number(e.target.value) > 0 ? Number(e.target.value) : 1 }), style: fieldStyle }),
            h('input', { value: draftW.footer, placeholder: kbt('kbw.footer'), onChange: (e) => patcher({ footer: e.target.value }), style: fieldStyle }),
            h('span', { className: 'kbw-lab' }, kbt('kbw.embed')),
            h('div', { className: 'kbw-embed' },
              h('code', { className: 'kbw-embed-code', 'data-kb': 'widget-embed' }, kbwEmbedOf(draftW)),
              h('button', { type: 'button', className: 'kbw-btn', 'data-kb': 'widget-copy', onClick: () => { kbwCopy(kbwEmbedOf(draftW)); setCopied(true) } }, Icon('copy', 13), ' ', copied === true ? kbt('kbw.copied') : kbt('kbw.copy'))),
            (err !== '' ? h('span', { className: 'kbw-err', role: 'alert' }, err) : null),
            h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } },
              h('button', { type: 'button', className: 'kbw-btn primary', 'data-kb': 'widget-save', onClick: enregistrer }, kbt('kbw.save')))),
            h('div', { className: 'kbw-ed-side' },
              h('span', { className: 'kbw-lab' }, kbt('kbw.preview')),
              apercu(draftW))))
      }
      // ── LISTE (zéro ou N widgets) ──
      // Historique « Conversations » sous la liste : sessions qui activent ce
      // kyber (source DSH). Le flux widget rejoindra la même liste.
      const sectionConvs = (convs !== null && convs !== undefined && Array.isArray(convs.dsh) === true)
        ? h('div', { style: card, 'data-kb': 'widget-convs' },
            h('div', { className: 'kbw-head' },
              h('span', { className: 'kb8-sub' }, kbt('kbw.convs')),
              h('span', { className: 'kbw-count' }, String(convs.dsh.length))),
            (convs.dsh.length === 0
              ? h('span', { className: 'kbw-hint' }, kbt('kbw.convs.empty'))
              : h('div', null, convs.dsh.map((c) => h('div', { key: c.sessionId, className: 'kbw-row' },
                  h('span', { className: 'kbw-row-slug' }, String(c.at || '').slice(0, 10)),
                  h('span', { className: 'kbw-row-meta' }, c.sessionId.slice(0, 22) + (typeof c.scope === 'string' && c.scope !== '' ? ' · ' + c.scope : '')))))))
        : null
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
        h('div', { style: card, 'data-kb': 'widget-list' },
        h('div', { className: 'kbw-head' },
          h('span', { className: 'kb8-sub', style: { maxWidth: '560px' } }, kbt('kbw.sub')),
          h('span', { className: 'kbw-count' }, String(liste.length) + ' ' + kbt(liste.length > 1 ? 'kbw.many' : 'kbw.one'))),
        (liste.length === 0
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px', padding: '10px 0 2px' } },
              h('span', { className: 'kbw-hint', 'data-kb': 'widget-empty' }, kbt('kbw.empty')),
              h('span', { className: 'kbw-hint', style: { opacity: .8 } }, kbt('kbw.empty2')))
          : h('div', null, liste.map((w) => h('div', { key: w.id, className: 'kbw-row', 'data-kb': 'widget-row' },
              h('span', { className: 'kbw-dot', style: { background: w.color } }),
              h('span', { className: 'kbw-row-id' },
                h('span', { className: 'kbw-row-slug' }, w.slug),
                h('span', { className: 'kbw-row-meta' }, (w.label !== '' ? w.label + ' · ' : '') + (w.title !== '' ? w.title : '—'))),
              h('button', { type: 'button', className: 'kbw-sw' + (w.enabled === true ? ' on' : ''), 'data-kb': 'widget-row-toggle', title: w.enabled === true ? kbt('kbw.enabled') : kbt('kbw.off'), onClick: () => persister(liste.map((x) => (x.id === w.id ? Object.assign({}, x, { enabled: x.enabled !== true, updatedAt: new Date().toISOString() }) : x))) },
                h('span', { className: 'kbw-sw-kn' })),
              h('button', { type: 'button', className: 'kbw-btn', onClick: () => ouvrir(w) }, Icon('pencil', 13), ' ', kbt('kbw.edit')),
              h('button', { type: 'button', className: 'kbw-btn danger', 'data-arm': arm === w.id ? '1' : '0', onClick: () => supprimer(w) }, arm === w.id ? kbt('kbw.confirm') : h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '5px' } }, Icon('trash', 13), ' ', kbt('kbw.delete'))))))),
        h('div', { style: { display: 'flex', justifyContent: 'flex-end' } },
          h('button', { type: 'button', className: 'kbw-btn primary', 'data-kb': 'widget-new', onClick: nouveau }, kbt('kbw.new'))),
        sectionConvs))
    }
    // ── La puce composeur : paramétrer DEPUIS le chat, mêmes réglages ─────────
    // Montée dans `conversation.input.dock` (les props portent `inputActions`
    // + `input` — cf. KbChatStarters). Clic SANS /widget : popover de la liste
    // (bascule activation). Clic AVEC un brouillon `/widget …` : la ligne est
    // appliquée au magasin, le composeur affiche la confirmation à envoyer.
    const KbWidgetChip = (props) => {
      const p = (props !== null && props !== undefined) ? props : {}
      const sid = (typeof p.sessionId === 'string') ? p.sessionId : ''
      const refPair = React.useState(null)
      const ref = refPair[0]
      const setRef = refPair[1]
      const itemsPair = React.useState([])
      const items = itemsPair[0]
      const setItems = itemsPair[1]
      const openPair = React.useState(false)
      const open = openPair[0]
      const setOpen = openPair[1]
      const msgPair = React.useState('')
      const msg = msgPair[0]
      const setMsg = msgPair[1]
      const timerRef = React.useRef(null)
      React.useEffect(() => {
        if (sid === '') return undefined
        let mort = false
        // Une SEULE résolution par session : le kyber actif d'un chat ne change
        // pas au fil des révisions, et reconsulter le host à chaque push (puis
        // poser un NOUVEL objet dans le state) pompe des RPC en boucle — mesuré
        // le 25/09 : le serveur montait à ~70 % CPU et les nouveaux onglets ne
        // chargeaient plus. Les bascules d'activation passent par la puce elle-
        // même (état local), aucun abonnement aux révisions n'est nécessaire.
        host.call('kybers/load', { sessionId: sid }).then((res) => {
          if (mort === true) return
          if (res === null || res === undefined || res.ok !== true) { setRef(null); return }
          const actif = kbActiveKyberOf(res.active)
          if (actif === '') { setRef(null); return }
          let trouve = null
          let racine = ''
          const roots = Array.isArray(res.roots) ? res.roots : []
          for (const r of roots) {
            const ks = (r !== null && r !== undefined && Array.isArray(r.kybers) === true) ? r.kybers : []
            for (const k of ks) if (k !== null && k !== undefined && String(k.id).toLowerCase() === actif.toLowerCase()) { trouve = k; racine = String((r !== null && r !== undefined) ? (r.id || '') : ''); break }
            if (trouve !== null) break
          }
          if (trouve === null) { setRef(null); return }
          setRef({ rootId: racine, id: String(trouve.id), name: String(trouve.name || trouve.id) })
        }, () => { if (mort === false) setRef(null) })
        return () => { mort = true }
      }, [sid])
      React.useEffect(() => {
        if (ref === null || ref === undefined) { setItems([]); return }
        setItems(kbwLoad(ref.rootId, ref.id))
      }, [ref])
      if (ref === null) return null
      const flash = (t) => {
        setMsg(t)
        try { if (timerRef.current !== null) clearTimeout(timerRef.current) } catch (e) { /* deja nettoye */ }
        timerRef.current = setTimeout(() => setMsg(''), 4500)
      }
      const basculer = (w) => {
        const next = items.map((x) => (x.id === w.id ? Object.assign({}, x, { enabled: x.enabled !== true, updatedAt: new Date().toISOString() }) : x))
        kbwSave(ref.rootId, ref.id, next)
        setItems(next)
      }
      const poserDraft = (texte) => {
        try {
          const act = (p.inputActions !== null && p.inputActions !== undefined) ? p.inputActions : null
          if (act !== null && typeof act.setDraft === 'function') { act.setDraft(texte); return true }
          const hub = p.input
          if (hub === null || hub === undefined || typeof hub.shell !== 'function') return false
          const shell = hub.shell(sid)
          if (shell === null || shell === undefined || shell.actions === null || shell.actions === undefined) return false
          shell.actions.setDraft(texte)
          return true
        } catch (e) { return false }
      }
      const lireDraft = () => {
        try { return ((p.input !== null && p.input !== undefined && typeof p.input.draft === 'string') ? p.input.draft : '') } catch (e) { return '' }
      }
      const appliquer = () => {
        const brut = lireDraft().trim()
        if (/^\/widget\b/i.test(brut) === false) { setOpen(open !== true); return }
        const rest = brut.replace(/^\/widget\b/i, '').trim()
        if (rest === '') { setOpen(open !== true); return }
        if (/^liste\b/i.test(rest) === true) {
          const lignes = (items.length === 0)
            ? kbt('kbw.none')
            : items.map((w) => (w.slug + ' · ' + (w.enabled === true ? 'ON' : 'OFF') + ' · ' + w.color + ' · ' + (w.position === 'left' ? kbe('left') : kbe('right')) + (w.title !== '' ? ' · ' + w.title : ''))).join('\n')
          poserDraft(lignes)
          flash(kbt('kbw.listed'))
          return
        }
        const res = kbwApplyArgs(items, kbwParseArgs(rest))
        kbwSave(ref.rootId, ref.id, res.items)
        setItems(res.items)
        const dit = kbt('kbw.applied').replace('{slug}', res.widget.slug)
        poserDraft(dit)
        flash(dit)
      }
      // Aucun widget résolu pour la session : la puce ne se peint pas (le
      // slash /widget reste le point d'entrée) — sinon un « Widget » traîne
      // en permanence au-dessus du composeur.
      if (items.length === 0 && open !== true && msg === '') return null
      return h('div', { className: 'kbw-chipwrap', 'data-kb': 'widget-chip' },
        h('button', { type: 'button', className: 'kbw-chip', title: kbt('kbw.chip.hint'), onClick: appliquer },
          h('span', { className: 'kbw-chip-dot' }),
          kbt('kbw.chip') + (items.length > 0 ? ' · ' + String(items.length) : '')),
        (msg !== '' ? h('span', { className: 'kbw-chip-msg' }, msg) : null),
        (open === true ? h('div', { className: 'kbw-pop' },
          (items.length === 0
            ? h('span', { className: 'kbw-pop-empty' }, kbt('kbw.none'))
            : items.map((w) => h('div', { key: w.id, className: 'kbw-pop-row' },
                h('span', { className: 'kbw-pop-dot', style: { background: w.color } }),
                h('span', { className: 'kbw-pop-slug' }, w.slug),
                h('button', { type: 'button', className: 'kbw-pop-sw' + (w.enabled === true ? ' on' : ''), title: w.enabled === true ? kbt('kbw.enabled') : kbt('kbw.off'), onClick: () => basculer(w) },
                  h('span', { className: 'kbw-pop-kn' }))))),
          h('span', { className: 'kbw-pop-hint' }, kbt('kbw.chip.hint'))) : null))
    }
    // L'entrée `/widget` du menu « / » : le magasin PARTAGÉ de kybernos-slash.
    // Upsert idempotent au démarrage du client — GET puis POST si absente. La
    // route peut être absente (plugin slash désactivé) : jamais de bruit.
    const kbwAssurerSlash = () => {
      try {
        fetch('/kybernos/slash/entries', { credentials: 'same-origin' })
          .then((r) => (r !== null && r !== undefined && r.ok === true ? r.json() : null))
          .then((j) => {
            if (j === null || j === undefined || j.ok !== true || Array.isArray(j.entries) !== true) return
            if (j.entries.some((e) => (e !== null && e !== undefined && (e.id === 'widget' || e.slug === 'widget'))) === true) return
            return fetch('/kybernos/slash/entries', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({ entry: {
                id: 'widget', slug: 'widget', kind: 'slash', order: 40,
                label: { fr: 'Widget — configurer le widget public', en: 'Widget — configure the public widget' },
                description: { fr: 'Remplis les champs : la ligne /widget clé=valeur… se pose dans le composeur. Clique ensuite la puce Widget (sous la zone de saisie) pour l’appliquer aux réglages de cette équipe d’agents IA.', en: 'Fill the fields: the /widget key=value… line lands in the composer. Then click the Widget chip (under the input) to apply it to this AI agent team’s settings.' },
                template: '/widget slug={slug} nom="{nom}" titre="{titre}" accueil="{accueil}" couleur={couleur} position={position} terms={terms} privacy={privacy} footer="{footer}"',
                fields: [
                  { key: 'slug', label: { fr: 'Slug (identifiant public)', en: 'Slug (public identity)' }, type: 'text', placeholder: { fr: 'sales-team', en: 'sales-team' } },
                  { key: 'nom', label: { fr: 'Nom interne', en: 'Internal name' }, type: 'text' },
                  { key: 'titre', label: { fr: 'Titre affiché', en: 'Displayed title' }, type: 'text', placeholder: { fr: 'Ask the Sales team', en: 'Ask the Sales team' } },
                  { key: 'accueil', label: { fr: "Message d'accueil", en: 'Greeting' }, type: 'text', placeholder: { fr: 'Hi — what can we quote for you?', en: 'Hi — what can we quote for you?' } },
                  { key: 'couleur', label: { fr: 'Couleur (hex)', en: 'Colour (hex)' }, type: 'text', placeholder: '#2F6B54' },
                  { key: 'position', label: { fr: 'Position (droite ou gauche)', en: 'Position (right or left)' }, type: 'text', placeholder: { fr: 'droite', en: 'right' } },
                  { key: 'terms', label: { fr: 'URL conditions de service', en: 'Terms of service URL' }, type: 'text', placeholder: 'https://acme.co/terms' },
                  { key: 'privacy', label: { fr: 'URL politique de confidentialité', en: 'Privacy policy URL' }, type: 'text', placeholder: 'https://acme.co/privacy' },
                  { key: 'footer', label: { fr: 'Mention légale sous le widget', en: 'Legal footer under the widget' }, type: 'text', placeholder: { fr: "En discutant, tu acceptes la politique d'Acme.", en: "By chatting you agree to Acme's policy." } },
                ],
              } }),
            }).catch(() => {})
          })
          .catch(() => {})
      } catch (e) { /* la commande /widget n'est qu'un confort : silence */ }
    }

