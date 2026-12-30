    // ── Réglages du workspace (30/09 → retiré le 01/10) : la section lien
    // « Workspace settings » est supprimée du menu — la nouvelle console vit
    // dans « Mon espace » ci-dessus (iframe directe, sans mur de login).
    ctx.effect(() => slots.inject('conversation.chat.assistant-actions', () => slots.register(
      {
        name: 'conversation.chat.assistant-actions',
        id: 'kybernos-tts',
        // ORDRE 5 : le shell rend son bouton Copier PUIS la liste du slot — un
        // ordre plus bas que les autres entrees (pouces du shell 10, slash 12,
        // qualite 20) met « Read aloud » JUSTE A COTE de Copier.
        order: 5,
        label: 'Read aloud',
        inject: (sessionId) => ({ sessionId: sessionId }),
      },
      KbttsBoutonLire)), 'kybers: read aloud action')
    // La pastille d'arret vit dans le dock du composer : elle reste sous les
    // yeux pendant toute la lecture, meme quand le message est sorti du fil.
    ctx.effect(() => slots.inject('conversation.composer.dock', () => slots.register(
      { name: 'conversation.composer.dock', id: 'kybernos-tts-stop', order: 85, label: kbt('kbui.stop') },
      KbttsArret)), 'kybers: stop reading aloud')
    // Captage Quality Score : une paire de pouces fantômes (ordre 20, après le
    // TTS), persistée côté hôte (`kybers/quality-feedback`). Les pouces du
    // shell ne sont pas persistés : sans ce captage, le KPI « Approbation »
    // n'existerait pas.
    ctx.effect(() => slots.inject('conversation.chat.assistant-actions', () => slots.register(
      {
        name: 'conversation.chat.assistant-actions',
        id: 'kybernos-quality-vote',
        order: 20,
        label: 'Quality feedback',
        inject: (sessionId) => ({ sessionId: sessionId }),
      },
      // Carte de notation 5 étoiles (remplace les pouces) : meme garde que la
      // vedette, sinon la reference fait lever `apply()` et rien apres ne
      // s'enregistre.
      (function () { try { return KbQualityRating } catch (e) { return () => null } })())), 'kybers: quality rating action')
    // Cite sits next to the rating in the same row (item 31). Same guard as the rating's: a failing reference must not stop what is registered after it.
    ctx.effect(() => slots.inject('conversation.chat.assistant-actions', () => slots.register(
      { name: 'conversation.chat.assistant-actions', id: 'kybernos-cite', order: 21, label: 'Cite', inject: (sessionId) => ({ sessionId: sessionId }) },
      (function () { try { return KbMsgCite } catch (e) { return () => null } })())), 'kybers: cite action')

    // ── MiniApp 4 modes : inline / sidebar / popup / fullpage
    // État global partagé entre les modes (réponses, score, round, mode actif).
    // Stocké dans un ref mutable pour éviter les re-renders inutiles.
    const kbMiniAppState = { current: null, mode: 'inline', picks: {}, checked: false, round: 1, subs: [] }
    const kbMiniAppNotify = () => { kbMiniAppState.subs.forEach((fn) => { try { fn() } catch (e) {} }) }
    const kbMiniAppOpen = (fileName, text, mode, chemin) => {
      kbMiniAppState.current = { fileName: fileName, text: text, path: (typeof chemin === 'string' && chemin.length > 0) ? chemin : null }
      kbMiniAppState.picks = {}; kbMiniAppState.checked = false; kbMiniAppState.round = 1
      if (mode) kbMiniAppState.mode = mode
      kbMiniAppNotify()
    }
    const kbMiniAppClose = () => { kbMiniAppState.current = null; kbMiniAppState.mode = 'inline'; kbMiniAppNotify() }
    const kbMiniAppSetMode = (mode) => { kbMiniAppState.mode = mode; kbMiniAppNotify() }

    // Charger un .miniapp.json via fetch direct.
    const kbMiniAppLoad = (fileName, cb, chemin) => {
      const tryPaths = []
      if (typeof chemin === 'string' && chemin.length > 0) tryPaths.push(chemin)
      tryPaths.push('artifacts/quiz/' + fileName, '.dsh/miniapps/' + fileName, 'artifacts/' + fileName)
      const tryLoad = (idx) => {
        if (idx >= tryPaths.length) { cb(null, kbe('File not found')); return }
        fetch('/kybernos/art-load', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ path: tryPaths[idx] }), credentials: 'same-origin'
        }).then((r) => r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)))
          .then((res) => {
            if (res !== null && res !== undefined && res.ok === true) cb(typeof res.text === 'string' ? res.text : JSON.stringify(res), null)
            else tryLoad(idx + 1)
          }).catch(() => tryLoad(idx + 1))
      }
      tryLoad(0)
    }

    // ── Carte inline dans le chat
    const KbMiniAppCard = ({ fileName, text, parsed, chemin }) => {
      const [, forceUpdate] = React.useState(0)
      React.useEffect(() => { kbMiniAppState.subs.push(() => forceUpdate((n) => n + 1)); return () => { kbMiniAppState.subs = kbMiniAppState.subs.filter((fn) => fn !== forceUpdate) } }, [])
      const st = kbMiniAppState
      const parts = Array.isArray(parsed.parts) ? parsed.parts : null
      const items = parts !== null ? parts : (Array.isArray(parsed.data) ? parsed.data : [])
      const kind = String(parsed.kind || 'generic')
      // La carte était écrite pour un QUIZ (« N questions », aperçu des
      // questions, « jamais joué ») : sur une miniapp briques ou diapos, tout
      // était faux. On garde ce vocabulaire pour les renderers à questions et
      // on en donne un honnête — titre + résumé + lots — pour les autres.
      const renderer = String(parsed.renderer || KB_MINIAPP_RENDERERS[kind] || 'generic')
      const estQuestions = /quiz|cards|examen|fiche/.test(kind + '|' + renderer)
      const color = (KB_ARTIFACT_CATALOG.find((t) => t.type === kind) || {}).color || '#5563d6'
      const iconSvg = (KB_ARTIFACT_CATALOG.find((t) => t.type === kind) || {}).iconSvg || 'M12 5v14M5 12h14'
      const answered = Object.keys(st.picks).length
      const good = estQuestions ? items.reduce((n, it, i) => { const p = (it !== null && typeof it === 'object' && it.payload !== null && typeof it.payload === 'object') ? it.payload : it; const choices = Array.isArray(p.choices) ? p.choices : []; const ans = typeof p.answer === 'string' ? choices.indexOf(p.answer) : (typeof p.answer === 'number' ? p.answer : -1); return n + (st.picks[i] === ans ? 1 : 0) }, 0) : 0
      const isOpen = st.current !== null && st.current.fileName === fileName
      const modeLabel = { sidebar: 'Sidebar', popup: 'Popup', fullpage: 'Full page' }[st.mode] || 'Sidebar'

      const doOpen = (mode) => { kbMiniAppOpen(fileName, text, mode || 'sidebar', chemin) }

      return h('div', { className: 'kbmac-root', 'data-kb': 'miniapp-card' },
        h('div', { className: 'kbmac-head' },
          h('div', { className: 'kbmac-icon', style: { background: color + '22', color: color } },
            h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: iconSvg }))),
          h('div', { className: 'kbmac-info' },
            h('div', { className: 'kbmac-title' }, String(parsed.title || fileName.replace(/\.miniapp\.json$/, ''))),
            h('div', { className: 'kbmac-meta' }, (estQuestions ? items.length + ' questions' : (parts !== null ? items.length + ' components' : items.length + ' lots')) + ' · ' + kind.charAt(0).toUpperCase() + kind.slice(1))),
          h('span', { className: 'kbmac-badge', style: { background: color + '22', color: color } }, 'Mini-app')),
        // Aperçu : les 3 premières questions (quiz), ou le résumé + les
        // premiers composants nommés (assemblage technique).
        (items.length > 0
          ? h('div', { className: 'kbmac-preview' },
            estQuestions
              ? items.slice(0, 3).map((it, i) => {
                const p = (it !== null && typeof it === 'object' && it.payload !== null && typeof it.payload === 'object') ? it.payload : it
                return h('div', { key: i, className: 'kbmac-q' },
                  h('span', { className: 'kbmac-qnum', style: { color: color } }, String(i + 1)),
                  h('span', null, String(p.question || '').slice(0, 80) + (String(p.question || '').length > 80 ? '…' : '')))
              })
              : [
                (typeof parsed.summary === 'string' && parsed.summary.length > 0
                  ? h('div', { key: 'r', className: 'kbmac-q' }, h('span', null, parsed.summary.slice(0, 110) + (parsed.summary.length > 110 ? '…' : '')))
                  : null),
                ...items.slice(0, 3).map((it, i) => {
                  const p = (it !== null && typeof it === 'object' && it.payload !== null && typeof it.payload === 'object') ? it.payload : it
                  return h('div', { key: 'l' + i, className: 'kbmac-q' },
                    h('span', { className: 'kbmac-qnum', style: { color: color } }, String(i + 1)),
                    h('span', null, String(p.group || p.op || '').slice(0, 80)))
                }),
              ])
          : null),
        h('div', { className: 'kbmac-footer' },
          h('span', { className: 'kbmac-stat' },
            estQuestions
              ? (st.checked ? answered + '/' + items.length + ' · ' + good + '/' + items.length + kbe(' correct', ' justes') : (answered > 0 ? answered + '/' + items.length + kbe(' answered', ' répondu') : '0/' + items.length + kbe(' · Never played'))) + (st.round > 1 ? kbe(' · Retry ') + st.round : '')
              : items.length + (items.length > 1 ? ' lots' : ' lot') + (Array.isArray(parsed.components) && parsed.components.length > 0 ? ' · ' + parsed.components.length + ' composants' : '')),
          h('button', { type: 'button', className: 'kbmac-open', style: { color: color }, onClick: () => doOpen(st.mode === 'inline' ? 'sidebar' : st.mode) },
            h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2 }, h('path', { d: 'M8 5v14l11-7z' })),
            ' ' + (isOpen ? kbe('Already open') : kbe('Open in ') + modeLabel.toLowerCase()))))
    }

    // ── Composant racine : gère les 4 modes
    const KbMiniAppRoot = () => {
      const [, forceUpdate] = React.useState(0)
      React.useEffect(() => {
        kbMiniAppState.subs.push(() => forceUpdate((n) => n + 1))
        return () => { kbMiniAppState.subs = kbMiniAppState.subs.filter((fn) => fn !== forceUpdate) }
      }, [])

      // Interception clic sur les cartes deliverables .miniapp.json
      React.useEffect(() => {
        const handler = (e) => {
          const card = e.target.closest('[data-presented-file="true"]')
          if (!card) return
          const title = card.getAttribute('title') || ''
          const nameEl = card.querySelector('[class*="fileName"]')
          const name = nameEl ? nameEl.textContent : ''
          if (!name.endsWith('.miniapp.json') && !title.endsWith('.miniapp.json')) return
          e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation()
          const fileName = name || title.split('/').pop()
          kbMiniAppLoad(fileName, (text, err) => {
            if (text) kbMiniAppOpen(fileName, text, 'sidebar', title)
          })
        }
        document.addEventListener('click', handler, true)
        return () => document.removeEventListener('click', handler, true)
      }, [])

      // MutationObserver: injecter des cartes inline KbMiniAppCard après chaque carte .miniapp.json
      React.useEffect(() => {
        const injected = new WeakSet()
        const observer = new MutationObserver(() => {
          const cards = document.querySelectorAll('[data-presented-file="true"]')
          for (const card of cards) {
            if (injected.has(card)) continue
            const nameEl = card.querySelector('[class*="fileName"]')
            const name = nameEl ? nameEl.textContent : ''
            if (!name.endsWith('.miniapp.json')) continue
            injected.add(card)
            const fileName = name
            const chemin = card.getAttribute('title') || ''
            kbMiniAppLoad(fileName, (text, err) => {
              if (!text) return
              try {
                const parsed = JSON.parse(text)
                const container = document.createElement('div')
                container.setAttribute('data-kb', 'miniapp-inline-card')
                card.parentNode.insertBefore(container, card.nextSibling)
                if (typeof ReactDOM !== 'undefined' && ReactDOM.createRoot) {
                  ReactDOM.createRoot(container).render(h(KbMiniAppCard, { fileName: fileName, text: text, parsed: parsed, chemin: chemin }))
                } else if (typeof ReactDOM !== 'undefined') {
                  ReactDOM.render(h(KbMiniAppCard, { fileName: fileName, text: text, parsed: parsed, chemin: chemin }), container)
                }
              } catch (e) {}
            }, chemin)
          }
        })
        observer.observe(document.body, { childList: true, subtree: true })
        return () => observer.disconnect()
      }, [])

      const st = kbMiniAppState
      if (st.current === null) return h('span', { style: { display: 'none' }, 'data-kb': 'miniapp-root-idle' })

      let parsed = null
      try { parsed = JSON.parse(st.current.text) } catch (e) { return h('span', { style: { display: 'none' } }) }
      const innerKind = String(parsed.kind || 'generic')
      const catalogEntry = KB_ARTIFACT_CATALOG.find((t) => t.type === innerKind) || {}
      const color = catalogEntry.color || '#5563d6'
      const iconSvg = catalogEntry.iconSvg || ''

      // Utiliser ReactDOM.createPortal pour rendre dans document.body
      // (contourne le slot 0x0 qui empêche le re-render)
      const portalTarget = document.body
      // Le corps de la miniapp, par SON renderer — le même composant que la page
      // d'artifact (`KbMiniApp` dispatche via KB_MINIAPP_COMPONENTS). Avant, les
      // trois modes rendaient `KbMiniAppInteractive`, écrit pour un QUIZ : une
      // miniapp briques s'ouvrait en sidebar sur une liste de questions vide.
      const renderer = String(parsed.renderer || KB_MINIAPP_RENDERERS[innerKind] || 'generic')
      const interactiveEl = h(KbMiniApp, {
        text: st.current.text,
        name: st.current.fileName,
        path: st.current.path,
        renderer: renderer,
        kind: innerKind,
        meta: parsed,
      })

      // Mode sidebar : portal vers rightbar ou body
      if (st.mode === 'sidebar') {
        const rightbar = document.querySelector('[data-slot="rightbar.session"], [data-slot="rightbar"]')
        const target = rightbar || portalTarget
        const sidebarContent = h('div', { className: 'kbmai-sidebar-wrap', 'data-kb': 'miniapp-sidebar' },
          h('div', { className: 'kbmai-sidebar-head' },
            h('span', { className: 'kbmai-sidebar-title' },
              h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: color, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: iconSvg })),
              ' ' + st.current.fileName.replace(/\.miniapp\.json$/, '')),
            h('div', { className: 'kbmai-sidebar-actions' },
              h('button', { type: 'button', className: 'kbmai-btn', onClick: () => kbMiniAppSetMode('popup'), title: 'Popup' }, Icon('maximize2', 13)),
              h('button', { type: 'button', className: 'kbmai-btn', onClick: () => kbMiniAppSetMode('fullpage'), title: 'Full page' }, Icon('monitor', 13)),
              h('button', { type: 'button', className: 'kbmai-btn', onClick: kbMiniAppClose, title: kbe('Close') }, Icon('x', 13)))),
          h('div', { className: 'kbmai-sidebar-body' }, interactiveEl))
        
        if (typeof ReactDOM !== 'undefined' && ReactDOM.createPortal) {
          // Vider le rightbar natif si on injecte dedans
          if (rightbar && !rightbar.dataset.kbMiniApp) {
            rightbar.dataset.kbMiniApp = '1'
            rightbar.innerHTML = ''
            rightbar.style.cssText = 'display:flex;flex-direction:column;width:520px;border-left:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);overflow:hidden'
          }
          return ReactDOM.createPortal(sidebarContent, rightbar || portalTarget)
        }
        return sidebarContent
      }

      // Mode popup
      if (st.mode === 'popup') {
        const popupContent = h('div', { className: 'kbma-overlay', onClick: (e) => { if (e.target === e.currentTarget) kbMiniAppClose() } },
          h('div', { className: 'kbma-popup' },
            h('div', { className: 'kbma-popup-head' },
              h('span', { className: 'kbma-popup-title' },
                h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: color, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: iconSvg })),
                st.current.fileName.replace(/\.miniapp\.json$/, ''),
                h('span', { className: 'kbmac-badge', style: { background: color + '22', color: color, marginLeft: 6 } }, 'Mini-app')),
              h('div', { style: { display: 'flex', gap: 6 } },
                h('button', { type: 'button', className: 'kbmai-btn', onClick: () => kbMiniAppSetMode('sidebar'), title: 'Sidebar', style: { fontSize: 11, padding: '4px 8px' } }, '◨ Sidebar'),
                h('button', { type: 'button', className: 'kbmai-btn', onClick: () => kbMiniAppSetMode('fullpage'), title: 'Full page', style: { fontSize: 11, padding: '4px 8px' } }, '⛶ Full'),
                h('button', { type: 'button', className: 'kbma-popup-close', onClick: kbMiniAppClose, 'aria-label': kbe('Close') },
                  h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))))),
            h('div', { className: 'kbma-popup-body' }, interactiveEl)))
        if (typeof ReactDOM !== 'undefined' && ReactDOM.createPortal) return ReactDOM.createPortal(popupContent, portalTarget)
        return popupContent
      }

      // Mode fullpage
      if (st.mode === 'fullpage') {
        const fpContent = h('div', { className: 'kbma-fullpage' },
          h('div', { className: 'kbma-fullpage-head' },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 10 } },
              h('button', { type: 'button', className: 'kbmai-btn', onClick: () => kbMiniAppSetMode('sidebar'), title: 'Sidebar' },
                h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8 }, h('path', { d: 'M19 12H5M12 19l-7-7 7-7' }))),
              h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: color, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: iconSvg })),
              h('span', { style: { fontSize: 14, fontWeight: 500 } }, st.current.fileName.replace(/\.miniapp\.json$/, '')),
              h('span', { className: 'kbmac-badge', style: { background: color + '22', color: color } }, 'Mini-app')),
            h('div', { style: { display: 'flex', gap: 6 } },
              h('button', { type: 'button', className: 'kbmai-btn', onClick: () => kbMiniAppSetMode('popup'), style: { fontSize: 11 } }, '◧ Popup'),
              h('button', { type: 'button', className: 'kbmai-btn', onClick: () => kbMiniAppSetMode('sidebar'), style: { fontSize: 11 } }, '◨ Sidebar'),
              h('button', { type: 'button', className: 'kbma-popup-close', onClick: kbMiniAppClose },
                h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2 }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))))),
          h('div', { className: 'kbma-fullpage-body' }, interactiveEl))
        if (typeof ReactDOM !== 'undefined' && ReactDOM.createPortal) return ReactDOM.createPortal(fpContent, portalTarget)
        return fpContent
      }

      return h('span', { style: { display: 'none' } })
    }

    // ── CSS complet pour les 4 modes
    const KB_MINIAPP_ALL_CSS = [
      // Carte inline
      '.kbmac-root{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);overflow:hidden;max-width:520px;margin:4px 0}',
      '.kbmac-head{padding:10px 14px;display:flex;align-items:center;gap:10px;border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.kbmac-icon{width:32px;height:32px;border-radius:8px;display:flex;align-items:center;justify-content:center;flex:none}',
      '.kbmac-info{flex:1;min-width:0}',
      '.kbmac-title{font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--dsw-alias-label-primary)}',
      '.kbmac-meta{font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.kbmac-badge{font-size:10px;font-weight:600;padding:2px 8px;border-radius:6px;flex:none}',
      '.kbmac-preview{padding:10px 14px;display:flex;flex-direction:column;gap:4px}',
      '.kbmac-q{font-size:12px;color:var(--dsw-alias-label-secondary);display:flex;gap:6px;align-items:baseline}',
      '.kbmac-qnum{font-family:ui-monospace,monospace;font-size:10px;flex:none}',
      '.kbmac-footer{padding:8px 14px;border-top:1px solid var(--dsw-alias-border-l1);display:flex;align-items:center;justify-content:space-between}',
      '.kbmac-stat{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}',
      '.kbmac-open{font-size:12px;font-weight:500;background:none;border:none;cursor:pointer;display:flex;align-items:center;gap:4px}',
      '.kbmac-open:hover{text-decoration:underline}',
      // Quiz interactif
      '.kbmai-root{display:flex;flex-direction:column;gap:14px}',
      '.kbmai-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.kbmai-stat{font-size:12px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}',
      '.kbmai-score{color:var(--dsw-alias-label-primary);font-weight:600}',
      '.kbmai-round{font-family:ui-monospace,monospace;font-size:11px;border:1px solid var(--dsw-alias-border-l1);border-radius:99px;padding:2px 8px}',
      '.kbmai-spacer{flex:1}',
      '.kbmai-btn{display:inline-flex;align-items:center;gap:5px;background:transparent;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:5px 10px;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}',
      '.kbmai-btn:hover:not(:disabled){border-color:var(--dsw-alias-border-l2)}',
      '.kbmai-btn:disabled{opacity:.4;cursor:not-allowed}',
      '.kbmai-btn-primary{border-color:transparent;color:var(--dsw-alias-label-primary-foreground,#fff)}',
      '.kbmai-list{list-style:none;display:flex;flex-direction:column;gap:10px;margin:0;padding:0}',
      '.kbmai-item{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;display:flex;flex-direction:column;gap:8px}',
      '.kbmai-q{display:flex;gap:8px;font-size:13px;color:var(--dsw-alias-label-primary);line-height:1.5}',
      '.kbmai-n{font-family:ui-monospace,monospace;font-size:11px;border:1px solid;border-radius:6px;padding:1px 5px;height:fit-content;flex:none;margin-top:1px}',
      '.kbmai-choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:6px}',
      '.kbmai-choice{display:flex;align-items:center;gap:6px;text-align:left;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:7px 10px;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer;transition:border-color .12s}',
      '.kbmai-choice:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}',
      '.kbmai-choice:disabled{cursor:default}',
      '.kbmai-choice.picked{border-color:var(--dsw-alias-brand-primary)}',
      '.kbmai-choice.right{border-color:var(--dsw-alias-state-success-primary,#3fb950);background:var(--dsw-alias-state-success-tertiary,rgba(63,185,80,.12))}',
      '.kbmai-choice.wrong{border-color:var(--dsw-alias-state-error-primary,#f85149);background:var(--dsw-alias-state-error-secondary,rgba(248,81,73,.12))}',
      '.kbmai-mark{width:12px;flex:none;display:flex;align-items:center}',
      '.kbmai-why{font-size:12px;color:var(--dsw-alias-label-secondary);border-left:2px solid var(--dsw-alias-border-l2);padding-left:10px;line-height:1.5}',
      // The popup, full-page and sidebar windows of a mini-app: in polish.css (client.js 4 MB cap).
    ].join('\n')

    ctx.effect(() => styles.insert(KB_MINIAPP_ALL_CSS), 'kybers: styles miniapp 4 modes')

    // Monter KbMiniAppRoot dans sidebar.footer.action (slot fonctionnel, pas shell.overlay qui est 0x0)
    // KbMiniAppRoot gère: interception clic + popup + fullpage + MutationObserver pour cartes inline
    ctx.effect(() => slots.inject('sidebar.footer.action', () => slots.register(
      { name: 'sidebar.footer.action', id: 'kybernos-miniapp-root', order: 99 },
      KbMiniAppRoot)), 'kybers: miniapp root (popup + fullpage + interception + inline cards)')
    ctx.effect(() => styles.insert(`
.kbt-act{display:inline-flex;align-items:center;gap:6px;min-width:0}
/* Pastille d'arret de la lecture a voix haute (dock du composer) : meme famille
   que le bouton « Test voice » des reglages, en plus petit, et teintee par le
   jeton d'etat en cours — elle ne s'affiche QUE pendant une lecture. */
.kbt-stop{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 11px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.kbt-stop:hover{border-color:var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-3)}
.kbt-act-err{font-size:11px;color:var(--dsw-alias-state-error-primary);max-width:220px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbt-btn{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-2);color:inherit;font:inherit;padding:7px 12px;cursor:pointer;white-space:nowrap}
.kbt-btn:hover{border-color:var(--dsw-alias-border-l2)}
.kbt-btn:disabled{opacity:.55;cursor:progress}
.kbt-btn.on{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
/* Variante icône seule (barre d'actions des messages) : le MÊME gabarit que les
   icônes du shell. Mesure du 25/09/2026 dans la barre réelle : le shell peint
   Copier, les pouces et la branche en 28 px + --dsh-content-font-delta (29 px
   ici), padding 6, rayon 28, fond transparent, hover interactive-bg-hover. Le
   bouton TTS était en 23 px (padding 4, rayon 7) : 3 px plus bas que ses
   voisins et plus petit. On copie la formule du shell au lieu de l'imiter. */
.kbt-btn-ico{display:inline-flex;align-items:center;justify-content:center;width:calc(28px + var(--dsh-content-font-delta,0px));height:calc(28px + var(--dsh-content-font-delta,0px));padding:6px;border:0;border-radius:28px;background:transparent;color:var(--dsw-alias-label-tertiary)}
.kbt-btn-ico:hover{border:0;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.kbt-btn-ico:disabled{opacity:.55;cursor:progress;background:transparent}
.kbt-btn-ico.on{border:0;background:transparent;color:var(--dsw-alias-brand-primary)}
.kbq-score{font-size:54px;font-weight:700;line-height:1;color:var(--dsw-alias-brand-primary);font-variant-numeric:tabular-nums}
.kbq-score.none{color:var(--dsw-alias-label-secondary)}
.kbq-btn{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 14px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
.kbq-btn:hover{background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1));border-color:var(--dsw-alias-label-secondary)}
.kbq-btn.primary{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);background:color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent)}
/* Carte de notation 5 étoiles — port de la maquette v2 (notation-agent).
   Pastille compacte dans la barre d'actions ; le détail est un popover
   OUVERT AU-DESSUS de la barre (jamais par-dessus le composer), refermable
   par ×, clic dehors ou Escape (retour utilisateur du 27/09). */
.kbq-rating{position:relative;display:inline-flex;align-items:center;gap:8px;padding:4px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1);max-width:100%;margin-left:auto;margin-bottom:8px}
.kbq-rating-tete{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}
.kbq-rating-question{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap}
.kbq-rating-etoiles{display:inline-flex;gap:1px}
.kbq-rating-etoile{width:22px;height:22px;padding:2px;border:0;background:transparent;cursor:pointer;color:var(--dsw-alias-label-tertiary);border-radius:6px}
.kbq-rating-etoile:hover{background:var(--dsw-alias-bg-layer-2)}
.kbq-rating-etoile:disabled{cursor:default}
.kbq-rating-etoile svg{width:18px;height:18px;display:block}
.kbq-rating-etoile.on svg{fill:var(--dsw-alias-state-warn-primary);stroke:var(--dsw-alias-state-warn-primary)}
.kbq-rating-pouces{display:none;align-items:center}
.kbq-rating-pouce{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;padding:0;border:0;border-radius:8px;background:transparent;cursor:pointer;color:var(--dsw-alias-label-tertiary)}
.kbq-rating-pouce:hover{background:var(--dsw-alias-bg-layer-2)}
.kbq-rating-pouce:disabled{cursor:default}
.kbq-rating-pouce svg{width:20px;height:20px;display:block}
.kbq-cite{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;padding:0;border:0;border-radius:8px;background:transparent;cursor:pointer;color:var(--dsw-alias-label-tertiary)}
.kbq-cite:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.kbq-cite svg{display:block}
.kbq-rating-pouce.on{color:var(--dsw-alias-brand-primary)}
.kbq-rating-pouce.on svg{fill:currentColor}
.kbq-rating-pop{position:fixed;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 8px 24px rgba(0,0,0,.25);z-index:1000;width:380px;max-width:min(380px,calc(100vw - 16px))}
.kbq-rating-pop-tete{display:flex;align-items:center;justify-content:space-between;gap:8px}
.kbq-rating-pop-tete .kbq-rating-label{color:var(--dsw-alias-label-primary)}
.kbq-rating-fermer{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;font:inherit;font-size:13px;line-height:1;border-radius:6px}
.kbq-rating-fermer:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
.kbq-rating-champ{display:flex;flex-direction:column;gap:4px}
.kbq-rating-label{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbq-rating-fac{font-weight:400;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.kbq-rating-select,.kbq-rating-comment{width:100%;border:1px solid var(--dsw-alias-border-l3);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;padding:6px 8px}
.kbq-rating-comment{box-sizing:border-box}
.kbq-rating-select{height:30px}
.kbq-rating-comment{min-height:52px;resize:vertical}
.kbq-rating-partage{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kbq-rating-partage input{accent-color:var(--dsw-alias-brand-primary)}
.kbq-rating-pied{display:flex;gap:8px;justify-content:flex-end}
.kbq-rating-btn{display:inline-flex;align-items:center;height:26px;padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}
.kbq-rating-btn:hover{border-color:var(--dsw-alias-label-tertiary)}
.kbq-rating-btn.primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}
.kbq-rating-btn:disabled{opacity:.55;cursor:default}
.kbq-rating-merci{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-primary)}
.kbq-rating-merci-titre{color:var(--dsw-alias-label-secondary)}
.kbq-rating-tag{display:inline-flex;align-items:center;height:18px;padding:0 7px;border-radius:999px;font-size:10.5px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.kbq-rating-tag.warn{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}
.kbq-rating-tag.ok{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.kbt-btn-sm{padding:3px 9px;font-size:12px;border-radius:8px}
/* (02/10) Voix : UNE colonne de 720 px comme les autres onglets — en-tête 6 / 20, lignes à filet 1 px. */
.kbt-page{container-type:inline-size;display:flex;flex-direction:column;gap:20px;max-width:720px;min-width:0}
/* (28/09, audit) Plus de colonne centrée : la page Voix s'aligne à gauche
   comme Thème/Maintenance — le titre repart de la marge commune (x=212)
   au lieu de flotter à +122px. */
[data-slot="settings.section"]:has(.kbt-page){width:100%;max-width:none}
.kbt-page{margin-inline:0}
/* Sous 430 px de large REELLE — la modale des Reglages peut n'en laisser que
   168 dans une fenetre de 460 — les pastilles decoratives et les champs cote a
   cote deviennent du bruit qui se fait couper : on les retire et on laisse
   chaque ligne respirer. Le seuil porte sur le conteneur, pas sur le viewport,
   parce que les deux n'ont rien a voir ici. */
@container (max-width:430px){
.kbt-tag.best{display:none}
.kbt-row{height:auto;min-height:64px;padding:9px 12px}
.kbt-tags{flex-wrap:wrap;justify-content:flex-end}
.kbt-ctl{gap:8px}
.kbt-champ{flex:1 1 100%}
}
.kbt-tete{display:flex;flex-direction:column;gap:0;min-width:0}
/* Deux colonnes seulement quand la place existe VRAIMENT. La largeur de la
   page Reglages n'a rien a voir avec celle de la fenetre : la modale laisse
   556 px de contenu dans une fenetre de 1200 px. Une media query sur le
   viewport y placait donc une liste de 340 px et une fiche de 200 px, toutes
   deux ecrasees. Ici c'est flex-wrap qui mesure la place reelle : sous
   636 px les deux blocs se rangent l'un sous l'autre. */
.kbt-cols{display:flex;flex-direction:column;gap:20px;min-width:0}
/* Liste des moteurs : une carte, des lignes séparées par un filet 1 px. Le moteur choisi = coche
   discrète à droite + fond interactive-bg-hover (plus d'anneau de marque). */
.kbt-liste{display:flex;flex-direction:column;min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);overflow:hidden}
.kbt-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;min-height:60px;box-sizing:border-box;width:100%;min-width:0;padding:10px 16px;border:0;border-top:1px solid var(--dsw-alias-border-l1);border-radius:0;background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer}
.kbt-row:first-child{border-top:0}
.kbt-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kbt-row:disabled{cursor:not-allowed;opacity:.55}
.kbt-row:disabled:hover{background:transparent}
.kbt-row.on{background:var(--dsw-alias-interactive-bg-hover)}
.kbt-coche{flex:none;display:flex;align-items:center;justify-content:center;width:18px;height:18px;color:var(--dsw-alias-label-primary)}
.kbt-info{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1;overflow:hidden}
.kbt-nom{font-size:14px;font-weight:500;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbt-sous{font-size:13px;line-height:1.45;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbt-tags{display:flex;gap:6px;flex:none;flex-wrap:wrap;justify-content:flex-end}
.kbt-tag{font-size:11px;padding:1px 7px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kbt-tag.free{color:var(--dsw-alias-state-success-primary)}
.kbt-tag.paid{color:var(--dsw-alias-state-warn-label)}
/* Light scheme: green 2.3:1 and the amber label 2.8:1 on white; the ink is mixed toward the text colour. */
body:not([data-ds-dark-theme]) .kbt-tag.free{color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 55%,var(--dsw-alias-label-primary))}
body:not([data-ds-dark-theme]) .kbt-tag.paid{color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,var(--dsw-alias-label-primary))}
.kbt-tag.best{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.kbt-fiche{display:flex;flex-direction:column;gap:16px;min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;padding:16px 20px;background:var(--dsw-alias-bg-layer-1)}
.kbt-fiche-tete{display:flex;flex-direction:column;gap:2px;min-width:0}
.kbt-note{font-size:13px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.kbt-alerte{font-size:12px;color:var(--dsw-alias-state-warn-label);border-left:2px solid var(--dsw-alias-state-warn-primary);padding-left:9px}
.kbt-ctl{display:flex;flex-wrap:wrap;gap:10px;min-width:0}
.kbt-champ{display:flex;flex-direction:column;gap:6px;min-width:0;flex:1 1 150px}
.kbt-champ label{font-size:13px;color:var(--dsw-alias-label-secondary)}
.kbt-champ select,.kbt-champ textarea,.kbt-champ input[type="range"]{width:100%;max-width:100%;box-sizing:border-box;font:inherit;font-size:13px;color:inherit;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:7px 10px}
.kbt-champ input[type="range"]{margin:0;padding:0;border:0;background:transparent}
.kbt-champ textarea{min-height:64px;resize:vertical}
.kbt-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0}
.kbt-msg{font-size:12px;color:var(--dsw-alias-label-secondary);min-width:0;overflow:hidden;text-overflow:ellipsis}
.kbt-msg.err{color:var(--dsw-alias-state-error-primary)}
.kbt-bascule{display:flex;align-items:center;gap:8px;font-size:13px}
/* (29/09) Rangée « Composer microphone » — mêmes jetons que les rangées
   Kybernos Settings, posée au-dessus de la liste des moteurs. */
.kbt-micro{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:12px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1)}
.kbt-micro-txt{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1}
.kbt-micro-t{font-size:14px;font-weight:500;color:var(--dsw-alias-label-primary)}
.kbt-micro-d{font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kbt-micro-warn{font-size:12px;color:var(--dsw-alias-state-warn-primary,#ff9f0a)}
body:not([data-ds-dark-theme]) .kbt-micro-warn{color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,var(--dsw-alias-label-primary))}
.kbt-micro-btns{display:inline-flex;gap:6px;flex:none}
.kbt-micro-b{height:32px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:0 14px;font-size:13px;cursor:pointer;background:transparent;color:var(--dsw-alias-label-secondary)}
.kbt-micro-b:hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.kbt-micro-b.on{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);font-weight:600}
.kbt-pied{font-size:13px;color:var(--dsw-alias-label-secondary)}
.kbt-page .kbt-btn{height:32px;padding:0 12px;border-radius:10px;font-size:13px}
.kbt-bar{height:4px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.kbt-bar-in{height:100%;background:var(--dsw-alias-brand-primary);transition:width .2s linear}
`), 'kybers: styles TTS')

    ctx.effect(() => styles.insert(
      '[class*="sidebarCol"] button[class*="newSession"]{display:none !important;}'), 'kybers: hides the native new session')
    ctx.effect(() => styles.insert(`
/* ── Defilement : un seul habillage pour toutes les surfaces du plugin
   Barre fine, invisible au repos, revelee au survol ou au focus clavier.
   (Les barres par defaut restaient visibles en permanence et tombaient parfois
   au milieu d'une page, a l'aplomb d'un max-width — constate sur capture.) */
:is(.kb2-body,.kb4-menu,.kb8-page,.kbg-root,.kb9-split,.kba-page,.kb3-nav,.kb3-content,.kb3-convlist,.kb6-popbody,.kb6-pre,.kbg-yaml,.kb-scroll){scrollbar-width:thin;scrollbar-color:var(--dsw-alias-border-l1) transparent}
:is(.kb2-body,.kb4-menu,.kb8-page,.kbg-root,.kb9-split,.kba-page,.kb3-nav,.kb3-content,.kb3-convlist,.kb6-popbody,.kb6-pre,.kbg-yaml,.kb-scroll):hover,:is(.kb2-body,.kb4-menu,.kb8-page,.kbg-root,.kb9-split,.kba-page,.kb3-nav,.kb3-content,.kb3-convlist,.kb6-popbody,.kb6-pre,.kbg-yaml,.kb-scroll):focus-within{scrollbar-color:var(--dsw-alias-border-l2) transparent}
:is(.kb2-body,.kb4-menu,.kb8-page,.kbg-root,.kb9-split,.kba-page,.kb3-nav,.kb3-content,.kb3-convlist,.kb6-popbody,.kb6-pre,.kbg-yaml,.kb-scroll)::-webkit-scrollbar{width:9px;height:9px;background:transparent}
:is(.kb2-body,.kb4-menu,.kb8-page,.kbg-root,.kb9-split,.kba-page,.kb3-nav,.kb3-content,.kb3-convlist,.kb6-popbody,.kb6-pre,.kbg-yaml,.kb-scroll)::-webkit-scrollbar-track{background:transparent}
:is(.kb2-body,.kb4-menu,.kb8-page,.kbg-root,.kb9-split,.kba-page,.kb3-nav,.kb3-content,.kb3-convlist,.kb6-popbody,.kb6-pre,.kbg-yaml,.kb-scroll)::-webkit-scrollbar-thumb{background-color:var(--dsw-alias-border-l1);border-radius:999px;border:3px solid transparent;background-clip:content-box}
:is(.kb2-body,.kb4-menu,.kb8-page,.kbg-root,.kb9-split,.kba-page,.kb3-nav,.kb3-content,.kb3-convlist,.kb6-popbody,.kb6-pre,.kbg-yaml,.kb-scroll):hover::-webkit-scrollbar-thumb{background-color:var(--dsw-alias-border-l2)}
/* Le conteneur defilant fait TOUTE la largeur du panneau : sa barre tombe donc
   au bord droit, plus au milieu de la fenetre. Le contenu reste borne a 1084px
   et centre par un rembourrage calcule — aucun balisage a changer.
   (Constat capture : la barre apparaissait a l'aplomb du max-width:1140px,
   soit a ~1180px dans une fenetre de 1321px.) */
/* CONTRAT DE DEFILEMENT (consigne de l'incident du 21/09/2026). L'application
   ne fait pas defiler le corps du document : chaque page defile DANS un hote
   borne (.kbg-root, ou elle-meme quand elle est la racine de page, comme
   .kb8-page sur la galerie d'equipes). Un conteneur intermediaire qui ne
   deborde PAS mais porte overscroll-behavior:contain consomme la molette et ne
   la remonte jamais a l'hote : quand .kbs-root (paquet skills) s'est intercale
   entre .kbg-root et .kb8-page sans contraindre la hauteur (son flex:1 suppose
   un parent flex, or .kbg-root est un bloc), .kb8-page faisait hauteur =
   contenu, ne debordait jamais, et l'onglet Ressources > Skills ne defilait
   plus du tout alors que sa barre fonctionnait.
   REGLE, pour toute page presente ou future : overscroll-behavior:contain
   appartient aux HOTES (.kbg-root, .kb4-menu, popovers, modales), jamais aux
   CORPS DE PAGE (.kb8-page, .kb9-split, .kba-page) — un corps doit rendre le
   geste a l'hote des qu'il ne peut pas le consommer.
   Garde-fou : scripts/check-scroll-pages-browser.mjs balaie toutes les pages
   de la vraie GUI, scripts/test-kybernos-client.mjs verifie la regle statique. */
.kb8-page{display:flex;flex-direction:column;gap:18px;width:100%;max-width:none;box-sizing:border-box;padding:var(--kb-page-pt,24px) var(--kb-page-px,28px) var(--kb-page-pb,36px);padding-left:max(var(--kb-page-px,28px),calc((100% - 1084px) / 2));padding-right:max(var(--kb-page-px,28px),calc((100% - 1084px) / 2));max-height:100%;overflow-y:auto;overflow-x:hidden;min-height:0}
/* Light schemes (recette 2026-12-12, U-44): label-tertiary is 3.7:1 on white, under AA for the 11-12 px hints of these pages; inside them it reads as
   label-secondary (5.8:1), as the cloud plugin's pages already do. The dark scheme keeps its hierarchy (tertiary is 7.4:1 there). */
body:not([data-ds-dark-theme]) :is(.kb8-page,.kbmsl-menu,.kb-pin-modal){--dsw-alias-label-tertiary:var(--dsw-alias-label-secondary)}
/* Les enfants d'une page defilante ne doivent JAMAIS se compresser. Un enfant
   portant overflow:hidden (les listes arrondies en sont pleines) a une taille
   minimale automatique de ZERO : flex le reduisait donc a la place restante, la
   liste rognait ses lignes et la page n'avait plus rien a faire defiler — d'ou
   le « je ne peux pas descendre » de l'onglet Threads. */
.kb8-page>*{flex-shrink:0}
.kba-page>*{flex-shrink:0}
.kb8-h1{margin:0;font-size:16px;line-height:24px;font-weight:500;color:var(--dsw-alias-label-primary)}
.kb8-sub{margin:0;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary);max-width:62ch}
.kb8-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:16px;align-items:stretch}
/* En-tete de racine : la grille liste deux origines (installe / depot). */
.kb8-groups{display:flex;flex-direction:column;gap:18px}
.kb8-roothead{display:flex;align-items:baseline;gap:10px;min-width:0;margin:0 0 -8px}.kb8-rootlabel{font-family:ui-monospace,monospace;font-size:11px;color:var(--dsw-alias-label-primary)}.kb8-rootpath{font-family:ui-monospace,monospace;font-size:11px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* La carte demandait height:100% dans une grille ; avec padding 18 et bordure,
   sans border-box, elle est plus haute que sa ligne de 38 px : mesure a
   1700/1300/1000/760 px de large, les cartes se chevauchaient de 22 px
   (288 px rendus pour une ligne de 250). */
:is(.kb8-card,.kb6-card,.kb9-card,.kba-card,.kb7-card,.kbf-card,.kb2-card){box-sizing:border-box}
.kb8-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:calc(var(--dsw-radius-md,12px)*4/3);padding:18px;display:flex;flex-direction:column;gap:12px;cursor:pointer;height:100%;min-height:212px;transition:transform .16s ease,border-color .16s ease}
/* Short description of a card: two lines at most, and only the room it needs (it used to reserve three lines, even for the
   « No description yet » placeholder). */
.kb8-desc{margin:0;font-size:calc(var(--kb-fs)*13/15);line-height:1.4;color:var(--dsw-alias-label-secondary);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.kb8-card .kb8-pills{min-height:26px;align-items:center}
.kb8-card .kb8-foot{margin-top:auto}
/* The actions of a card only show on hover (and on keyboard focus, so that they stay reachable). Touch screen: always visible. */
.kb8-cardacts{display:flex;align-items:center;gap:6px;transition:opacity .14s ease}
@media (hover:hover){
.kb8-card .kb8-cardacts{opacity:0;min-height:18px}
.kb8-card:hover .kb8-cardacts,.kb8-card:focus-within .kb8-cardacts{opacity:1}
}
.kb8-card:hover{border-color:var(--kybernos-accent,var(--dsw-alias-brand-primary))}
/* Compact cards (V-15, V-16). Workspaces, Agent Teams and the Marketplace carry the .kb8-cmp modifier (the other users of
   .kb8-card, such as the Skills page, keep their size): about 110-140 px, no forced height, a description of two lines at most
   (an empty one is one muted line, not a reserved block), the counters on the subtitle line, and the actions drawn over the
   foot only on hover or keyboard focus. Without a hover device, and below 480 px, the actions stay visible in the flow. */
.kb8-grid.kb8-cmp{grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}
.kb8-card.kb8-cmp{position:relative;min-height:0;height:auto;padding:12px 14px;gap:7px}
.kb8-cmp .kb8-desc.kb8-none{display:block;white-space:nowrap;text-overflow:ellipsis;font-size:12.5px;color:var(--dsw-alias-label-tertiary)}
body:not([data-ds-dark-theme]) .kb8-cmp .kb8-desc.kb8-none{color:var(--dsw-alias-label-secondary)}
.kb8-cmp .kb8-parent{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kb8-parent.kb8-count{font-family:ui-monospace,monospace;font-size:10.5px;letter-spacing:.04em}
.kb8-cmp .kb8-cardfoot{position:relative;display:flex;align-items:center;gap:8px;min-width:0;min-height:26px;margin-top:auto}
.kb8-cmp .kb8-cardfoot .kb8-pills{flex:1 1 auto;min-width:0;min-height:0;max-height:28px;overflow:hidden}
.kb8-cmp .kb8-cardfoot .kb8-cardacts{flex:0 0 auto;margin-inline-start:auto}
.kb8-cmp .kb8-cardacts .kb8-primary{min-height:var(--kb-btn-h-sm,28px);padding:0 12px;border-radius:var(--kb-btn-r,999px);font-size:var(--kb-btn-fs-sm,12.5px);gap:6px}
.kb8-cmp .kb8-cardacts .kb8-chip{padding:5px 12px;font-size:12.5px}
@media (hover:hover){
.kb8-cmp .kb8-cardacts{position:absolute;inset-inline-end:0;top:50%;transform:translateY(-50%);z-index:1;min-height:0;padding:2px 3px;border-radius:10px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 0 0 5px var(--dsw-alias-bg-layer-1);pointer-events:none}
.kb8-cmp.kb8-cmp-top .kb8-cardacts{inset-inline-end:10px;top:10px;transform:none}
.kb8-card.kb8-cmp:hover .kb8-cardacts,.kb8-card.kb8-cmp:focus-within .kb8-cardacts{pointer-events:auto}
}
@media (max-width:480px){
.kb8-card.kb8-cmp .kb8-cardacts{position:static;transform:none;opacity:1;pointer-events:auto;box-shadow:none;padding:0;background:none}
}
/* Card face (Workspaces, Agent Teams): a pale tile whose glyph keeps the project's own colour (no solid block, no outline), a still watermark that
   only shows while the card is hovered or focused, and a quiet foot: icon + number (the word on hover) on the left, the actions on the right.
   No description, no line. The same tile (.kb8-cf-ic, at 34 / 42 / 46 / 56 / 96 px) and the same figures (.kb8-cf-st) are used laid flat in the list rows
   (.kb8-rf), in the page headers, in the avatar preview, and by the Marketplace cards, rows and Preview dialog. The Skills cards keep their look. */
.kb8-card.kb8-cmp.kb8-cf{padding:14px 16px 8px;gap:10px;overflow:hidden;min-height:96px}
.kb8-cf>*{position:relative;z-index:1}
.kb8-cf>.kb8-cf-wm{position:absolute;z-index:0}
.kb8-cf-top{display:flex;align-items:center;gap:13px;min-width:0}
.kb8-cf-txt{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1}
.kb8-cf-sub{font-size:calc(var(--kb-fs)*13/15);color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kb8-page[data-kb="spokes-sheet"] .kb8-cf-sub{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:break-word}
.kb8-cf-ic{position:relative;flex:0 0 auto;width:42px;height:42px;border-radius:calc(var(--dsw-radius-md,12px)*1.15);display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-secondary)}
.kb8-cf-ic svg{stroke-width:1.65}
.kb8-cf-ic.s34{width:34px;height:34px;border-radius:calc(var(--dsw-radius-md,12px)*.93)}
.kb8-cf-ic.s46{width:46px;height:46px;border-radius:calc(var(--dsw-radius-md,12px)*1.26)}
.kb8-cf-ic.s56{width:56px;height:56px;border-radius:calc(var(--dsw-radius-md,12px)*1.53)}
.kb8-cf-ic.s96{width:96px;height:96px;border-radius:calc(var(--dsw-radius-md,12px)*2.63)}
.kb8-cf-ic.s96 svg{stroke-width:1.4}
.kb8-cf-ic.txt{font-size:16px;font-weight:650;letter-spacing:-.01em;line-height:1}
.kb8-cf-ic.col{background:color-mix(in srgb,var(--kb8-pc) 13%,var(--dsw-alias-bg-layer-1));color:var(--kb8-pgl)}
body[data-ds-dark-theme] .kb8-cf-ic.col{color:var(--kb8-pgd)}
.kb8-cf-here{position:absolute;top:-3px;inset-inline-end:-3px;width:11px;height:11px;border-radius:50%;background:var(--dsw-alias-label-primary);box-shadow:0 0 0 2.5px var(--dsw-alias-bg-layer-1)}
.kb8-cf-wm{inset-inline-end:-14px;top:-16px;width:104px;height:104px;color:color-mix(in srgb,var(--kb8-pc,var(--dsw-alias-label-primary)) 8%,transparent);pointer-events:none;transform:rotate(-8deg);opacity:0;transition:opacity .28s ease}
body[data-ds-dark-theme] .kb8-cf-wm{color:color-mix(in srgb,var(--kb8-pc,var(--dsw-alias-label-primary)) 10%,transparent)}
.kb8-cf-wm svg{width:100%;height:100%;stroke-width:1.1}
.kb8-cf:hover .kb8-cf-wm,.kb8-cf:focus-within .kb8-cf-wm{opacity:1}
.kb8-cf-foot{margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:28px}
.kb8-cf-stats{display:flex;align-items:center;gap:13px;min-width:0;font-size:calc(var(--kb-fs)*13/15);color:var(--dsw-alias-label-secondary)}
.kb8-cf-st{display:inline-flex;align-items:center;gap:4px;border-radius:6px;white-space:nowrap;cursor:default}
.kb8-cf-st svg{width:13px;height:13px;opacity:.55;transition:opacity .15s ease}
.kb8-cf-st:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.kb8-cf-n{font-variant-numeric:tabular-nums;font-weight:500}
.kb8-cf-lbl{display:inline-block;max-width:0;opacity:0;overflow:hidden;margin-inline-start:-3px;transition:max-width .28s ease,opacity .2s ease,margin .28s ease}
.kb8-cf-st:hover .kb8-cf-lbl,.kb8-cf-st:focus-visible .kb8-cf-lbl{max-width:90px;opacity:1;margin-inline-start:0}
.kb8-cf-st:hover svg,.kb8-cf-st:focus-visible svg{opacity:.95}
.kb8-cf-st.zero svg{opacity:.3}
@media (hover:none){.kb8-cf-lbl{max-width:90px;opacity:1;margin-inline-start:0}}
.kb8-cf-dot{width:7px;height:7px;border-radius:50%;flex:none;background:var(--dsw-alias-label-tertiary)}
.kb8-cf-dot.live{background:var(--dsw-alias-state-success-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-success-primary) 22%,transparent)}
.kb8-card.kb8-cmp.kb8-cf .kb8-cardacts{position:static;transform:none;inset:auto;margin:0;padding:0;min-height:0;flex:0 0 auto;gap:1px;background:none;box-shadow:none}
@media (prefers-reduced-motion:reduce){.kb8-cf-wm,.kb8-cf-lbl,.kb8-cf-st svg{transition:none}}
/* A figure that is a state (« Installed »): its word stays shown, no hover needed. */
.kb8-cf-st.state{color:var(--dsw-alias-label-primary)}
.kb8-cf-st.state .kb8-cf-lbl{max-width:96px;opacity:1;margin-inline-start:0}
.kb8-cf-st.state svg{opacity:.95}
/* The face laid flat: a list row (Agent Teams, Workspaces, Marketplace templates). The figures sit in fixed columns so the rows line up; the star, share,
   clone and export actions show on hover or focus (the star of a favourite stays shown). */
.kb8-row.kb8-rf{gap:14px;padding:12px 16px;transition:background .15s ease}
.kb8-row.kb8-rf:hover{background:color-mix(in srgb,var(--kb8-pc,var(--dsw-alias-label-primary)) 4%,var(--dsw-alias-bg-layer-1))}
.kb8-rf-txt{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
.kb8-rf-sub{font-size:calc(var(--kb-fs)*13/15);color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kb8-rf-figs{display:flex;align-items:center;gap:6px;flex:0 0 auto;font-size:calc(var(--kb-fs)*13/15);color:var(--dsw-alias-label-secondary)}
.kb8-cf-st.kb-fail{color:var(--dsw-alias-state-error-primary);font-weight:600}
.kb8-rf-figs .kb8-cf-st.kb8-rf-c1{min-width:46px}
.kb8-rf-figs .kb8-cf-st.kb8-rf-c2{min-width:26px}
.kb8-rf-figs .kb8-cf-st.kb8-rf-c3{min-width:18px}
.kb8-rf-figs .kb8-cf-st.kb8-rf-c4{min-width:84px}
.kb8-rf-ph{visibility:hidden}
.kb8-rf-acts{display:flex;align-items:center;gap:1px;flex:0 0 auto}
.kb8-rf-btns{box-sizing:border-box;display:flex;align-items:center;justify-content:flex-end;gap:6px;flex:0 0 auto;min-width:176px}
.kb8-rf-btns .kb8-primary{min-height:var(--kb-btn-h-sm,28px);padding:0 12px;border-radius:var(--kb-btn-r,999px);font-size:var(--kb-btn-fs-sm,12.5px);gap:6px}
.kb8-rf-btns .kb8-chip{padding:5px 12px;font-size:12.5px}
@media (hover:hover){
.kb8-rf-acts .kb-favbtn{opacity:0;transition:opacity .15s ease,color .14s ease,background .14s ease}
.kb8-row:hover .kb8-rf-acts .kb-favbtn,.kb8-row:focus-within .kb8-rf-acts .kb-favbtn,.kb8-rf-acts .kb-favbtn.on{opacity:1}
}
@media (max-width:640px){.kb8-rf-acts .kb-favbtn:not([data-kb="favorite-star"]){display:none}}
@media (max-width:480px){.kb8-rf-figs .kb8-cf-st:not(.state){display:none}.kb8-rf-figs .kb8-cf-st.state{min-width:0}.kb8-row.kb8-rf{flex-wrap:wrap}.kb8-rf-btns{flex:1 0 100%;min-width:0;justify-content:flex-start;padding-inline-start:48px}}
/* A page header: the tile, the name, and under it the figures of the card (agents, where it runs, the category). */
.kb8-hd-txt{display:flex;flex-direction:column;gap:5px;min-width:0}
.kb8-hd-h1{font-size:20px;line-height:26px;font-weight:600}
/* The icon chosen in a picker takes the colour chosen next to it: the pale ground and the glyph in that colour, like a tile. */
.kb8-iconbtn.on.col{background:color-mix(in srgb,var(--kb8-pc) 13%,var(--dsw-alias-bg-layer-1));border-color:var(--kb8-pgl);color:var(--kb8-pgl)}
body[data-ds-dark-theme] .kb8-iconbtn.on.col{border-color:var(--kb8-pgd);color:var(--kb8-pgd)}
.kb8-hd-txt .kb8-cf-stats{gap:13px}
.kb8-hd-txt .kb8-cf-sub{margin-inline-start:2px}
/* Étoile « favori » partagée par Projets, Kybers et Automations : bouton
   discret transparent, marque ambre quand active, gris sinon, survol léger.
   Bidi-sûr : aucune position left/right dure, tout reste dans le flux inline. */
.kb-favbtn{display:inline-flex;align-items:center;justify-content:center;width:var(--kb-icon-btn,28px);height:var(--kb-icon-btn,28px);flex:0 0 auto;border:0;border-radius:var(--kb-icon-btn-r,8px);background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;padding:0;transition:color .14s ease,background .14s ease}
.kb-favbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.kb-favbtn.on{color:var(--dsw-alias-state-warn-primary)}
.kb-favbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.kb8-tile{flex:0 0 auto;width:38px;height:38px;border-radius:13px;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.kbcn-logo{background:#fff;border:1px solid var(--dsw-alias-border-l1);box-sizing:border-box;overflow:hidden}
.kbcn-logo svg{width:68%;height:68%;display:block}
.kb8-name{font-size:calc(var(--kb-fs)*16/15);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--dsw-alias-label-primary)}
.kb8-parent{font-size:12px;color:var(--dsw-alias-label-secondary)}
.kb8-pills{display:flex;flex-wrap:wrap;gap:6px}
.kb8-pill{font-family:ui-monospace,monospace;font-size:10px;letter-spacing:.04em;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);border-radius:999px;padding:5px 10px}
.kb8-chips{display:flex;flex-wrap:wrap;gap:8px}
.kb8-chip{font-size:13px;min-height:40px;padding:8px 16px;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;border-radius:999px;cursor:pointer;white-space:nowrap;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary)}
.kb8-chip.on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}
.kb8-search{display:flex;align-items:center;gap:10px;height:50px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);padding:0 18px}
/* Recherche + tri sur une meme ligne : la recherche prend la place, le tri
   garde sa largeur. Ils passent l'un sous l'autre quand la fenetre est etroite. */
.kb8-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kb8-toolbar .kb8-search{flex:1 1 260px;min-width:0}
/* ── KbToolbar : barre unifiee search-filter-order */
.kb6-toolbar{display:flex;flex-direction:column;gap:6px;margin:0 0 14px}
/* Une seule hauteur pour tous les contrôles de la rangée : le jeton est posé
   ici, chaque contrôle le lit. Le sélecteur grille/liste garde 8 px de moins
   (3 px de rembourrage + 1 px de bordure de chaque côté). */
.kb6-tb-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;--kb6-tb-h:38px}
.kb6-tb-search{flex:1 1 220px;min-width:0}
.kb6-tb-row .kb6-search-inline{height:var(--kb6-tb-h)}
.kb6-tb-row .kb6-viewbtn{height:calc(var(--kb6-tb-h) - 8px);min-width:calc(var(--kb6-tb-h) - 8px)}
.kb6-headrow .kb8-primary,.kb6-headrow .kba-new-btn{height:var(--kb6-tb-h)!important}
.kb6-headrow .kb-createai{height:var(--kb6-tb-h);border-radius:11px}
.kb6-tb-favbtn{flex:0 0 auto;width:var(--kb6-tb-h);height:var(--kb6-tb-h);border-radius:11px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:16px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
.kb6-tb-favbtn:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}
.kb6-tb-favbtn.on{color:var(--dsw-alias-state-warn-label,var(--dsw-alias-state-warn-primary,#f5b301));border-color:var(--dsw-alias-state-warn-primary,var(--dsw-alias-state-warn-primary,#f5b301))}
.kb6-tb-order{height:38px!important;padding:0 12px!important}
.kb6-tb-filters-wrap{position:relative;flex:0 0 auto}
.kb6-tb-filterbtn{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 14px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;cursor:pointer}
.kb6-tb-filterbtn:hover,.kb6-tb-filterbtn.on{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}
.kb6-tb-fcount{font-family:ui-monospace,monospace;font-size:10px;letter-spacing:.04em;border-radius:999px;padding:1px 6px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}
.kb6-tb-fdrop{position:absolute;left:0;top:calc(100% + 6px);z-index:40;min-width:160px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:4px;display:flex;flex-direction:column;gap:2px;box-shadow:0 8px 24px rgba(0,0,0,.25)}
.kb6-tb-fitem{display:flex;align-items:center;gap:8px;padding:8px 12px;border:none;background:transparent;border-radius:8px;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;cursor:pointer;text-align:left}
.kb6-tb-fitem:hover{background:var(--dsw-alias-bg-layer-2)}
.kb6-tb-fitem.on{color:var(--dsw-alias-brand-primary);font-weight:600}
.kb6-tb-add{height:38px!important;padding:0 16px!important;font-size:13px!important;border-radius:11px!important}
/* L'indicateur « Saved » de la barre a été retiré (demande 28/09 : il traînait à côté de « Create with AI ») — la règle .kb6-tb-saved aussi. */
.kb6-tb-count{font-size:12px;color:var(--dsw-alias-label-secondary);padding:0 2px}
/* ── Barre v2 : boutons popover, menus, chips, segments */
.kb6-tb-mwrap{position:relative;flex:0 0 auto}
/* ── Barre v4 « épurée » (maquette v2, 29/09 soir) : boutons GHOST ronds
   sans bordure (hover = fond discret), étoile favoris dans la rangée, groupe
   de vue en pilule, loupe qui déplie la recherche. La barre vit dans la
   rangée d'en-tête : .kb6-headrow place le bloc titre+sous-titre à gauche et
   la barre à droite — même design, même position sur toutes les pages. ── */
.kb6-headrow{display:flex;align-items:flex-start;justify-content:space-between;gap:32px;flex-wrap:wrap;--kb6-tb-h:38px}
.kb6-headcol{display:flex;flex-direction:column;gap:8px;min-width:0;max-width:560px;flex:1 1 260px}
/* Gabarit d'en-tête (30/09) — même structure sur TOUTES les pages
   principales : le titre porte l'aide « ? » collée à lui (.kb6-titlerow), et
   la barre KbToolbar porte l'action primaire en trailing. Quand la page n'a
   pas de barre (liste vide, onglet sans outils), .kb6-headacts occupe
   exactement sa place : le bouton ne saute jamais d'un côté à l'autre. */
.kb6-titlerow{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;min-width:0}
/* The « ? How it works » pill: the same look as the Suite's pill (kybernos-hub), so every page has one form of the button. */
.kb6-helpbtn{appearance:none;display:inline-flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box;width:44px;height:44px;margin:0;padding:0;border:0;border-radius:12px;background:transparent;color:color-mix(in srgb,var(--dsw-alias-label-primary,currentColor) 55%,transparent);font:inherit;cursor:pointer}
.kb6-helpbtn:hover,.kb6-helpbtn.on{color:var(--dsw-alias-label-primary)}
.kb6-helpbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.kb6-helpq{font-size:16px;font-weight:600;line-height:1}
.kb6-headacts{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;margin-inline-start:auto;padding-top:6px}
/* No wrap: the search field shrinks (min-width:0) instead of dropping the view switch and the menu to a second line, which pushed the whole page down when the magnifier was pressed. */
/* The tools stay on one line, the search field shrinking first (opening it at 1400 px made the whole toolbar wrap: UJ-135), and wrap only in a window narrow enough for them not to fit (UJ-55: at 768 px with the sidebar open the Automations toolbar was 479 px in a 432 px column and its « Create » button was cut by the window) */
.kb6-tb-tools{margin-inline-start:auto;display:flex;align-items:center;gap:2px;flex-wrap:nowrap;justify-content:flex-end;padding-top:6px}
@media (max-width:900px){.kb6-tb-tools{flex-wrap:wrap;row-gap:6px}}
/* A phone (600 px and below): the title of a page shares the menu button's line, in a fixed band, instead of a row of its own 78 px down; what follows it (the description, the actions) keeps its place in the page. The sizes are the phone layer's tokens (kybernos-mobile, --kbm-*), with the same numbers as fallbacks. */
@media (max-width:600px){
.kb6-headrow>.kb6-headcol{display:contents}
.kb6-headrow>.kb6-headcol>:not(.kb6-titlerow){flex:1 1 100%;max-width:none}
.kb6-headrow>.kb6-headcol>.kb6-titlerow{position:fixed;top:0;left:0;right:0;z-index:3;box-sizing:border-box;height:calc(var(--kbmob-head,56px) + var(--kb-sat,env(safe-area-inset-top,0px)));margin:0;padding:var(--kb-sat,env(safe-area-inset-top,0px)) 16px 0 52px;flex-wrap:nowrap;align-items:center;background:var(--dsw-alias-bg-base,Canvas)}
.kba-root .kb6-headrow>.kb6-headcol>.kb6-titlerow{padding-inline-end:52px!important;gap:0}
.kb6-headrow>.kb6-headcol>.kb6-titlerow .kb6-title{margin:0;min-width:0;font-size:var(--kbmob-fs-title,20px)!important;line-height:1.2!important;letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kb6-headrow [data-kbmob-lead],.kb6-headrow[data-kbmob-lead]{margin-top:0!important}
*:has(>.kb6-headrow){padding-top:12px!important;padding-inline:var(--kbmob-pad,20px)!important}
*:has(>.kb6-headrow .kb8-primary){padding-bottom:calc(88px + var(--kb-sab,env(safe-area-inset-bottom,0px)))!important}
.kbg-root:not(:has(>.kb6-headrow)):has(.kb6-headrow){padding-top:0!important;padding-inline:0!important}
.kb6-headrow{gap:8px 16px}
}
.kb6-tb-tools .kb6-tb-search{flex:0 1 280px;min-width:0;margin-inline-end:6px}
.kb6-tb-ghost{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:38px;height:var(--kb6-tb-h);border-radius:999px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;position:relative;padding:0}
.kb6-tb-ghost:hover,.kb6-tb-ghost.open{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kb6-tb-ghost.on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kb6-tb-ghost.on svg{fill:currentColor}
.kb6-tb-dot{position:absolute;top:6px;inset-inline-end:6px;width:8px;height:8px;border-radius:50%;background:#d97757;border:2px solid var(--dsw-alias-bg-layer-1);box-sizing:content-box;pointer-events:none}
.kb6-tb-viewgrp{flex:0 0 auto;display:flex;align-items:center;gap:2px;padding:4px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);height:var(--kb6-tb-h);box-sizing:border-box}
.kb6-tb-vbtn{width:38px;height:calc(var(--kb6-tb-h) - 8px);border-radius:999px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);display:inline-flex;align-items:center;justify-content:center;padding:0;cursor:pointer}
.kb6-tb-vbtn.on{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 1px 3px rgba(20,20,19,.14)}
.kb6-tb-search.closed{display:none}
/* The bar on a row of its own (KbToolbar page:true): tools at the left, actions at the right. */
.kb6-toolbar.page{margin:0}
.kb6-toolbar.page .kb6-tb-tools{margin-inline-start:0;padding-top:0;gap:6px;justify-content:flex-start}
.kb6-toolbar.page .kb6-tb-trailing{padding-top:0;gap:8px}
.kb6-toolbar.page .kb6-tb-search{flex:0 1 auto;width:260px}
@media (max-width:900px){.kb6-toolbar.page .kb6-tb-pop{inset-inline:0 auto}}
@media (max-width:600px){.kb6-toolbar.page .kb6-tb-pop{position:fixed;inset:auto 8px 8px;width:auto;max-width:none;max-height:72dvh;overflow:auto}}
/* Kybernos Bar, the bar of Products (kybernos-db/screens/screens.css and smart.css, same sizes): the title and its tools on one row, the search and the order on the next. */
body{--kb-soft:color-mix(in srgb,var(--dsw-alias-label-primary) 5%,var(--dsw-alias-bg-base))}
.kb6-headrow{--kb-bar-r:calc(var(--dsw-radius-md,12px)*11/12)}
.kb-bar-count{align-self:center;flex:none;padding:2px 9px;border-radius:calc(var(--dsw-radius-md,12px)*2/3);background:var(--kb-soft);color:var(--dsw-alias-label-secondary);font-size:calc(var(--kb-fs)*14/15);font-weight:560;line-height:1.35;font-variant-numeric:tabular-nums}
.kb-bar-top{flex-direction:row;align-items:center;gap:8px;margin:0;--kb6-tb-h:36px}
.kb-bar.kb-bar-top .kb6-tb-trailing{display:flex;align-items:center;margin:0;padding:0}
.kb-bar-line{display:flex;align-items:center;gap:6px 12px;flex:1 0 100%;order:4;min-width:0}
.kb-bar svg{stroke-width:1.75;flex:none}
.kb-bar .kb6-tb-viewgrp{border:0;border-radius:var(--kb-bar-r);padding:3px;gap:0}
.kb-bar .kb6-tb-vbtn{width:32px;height:30px;border-radius:calc(var(--dsw-radius-md,12px)*2/3)}
.kb-bar .kb6-tb-vbtn.on{color:color-mix(in srgb,var(--kybernos-accent,var(--dsw-alias-brand-primary)) 55%,var(--dsw-alias-label-primary))}
.kb-catalog-line{display:flex;align-items:center;gap:5px;min-width:0}
.kb-bar-trigger,.kb-bar-search{display:flex;align-items:center;gap:5px;min-width:0;box-sizing:border-box;height:36px;padding:0 9px;border:0;border-radius:var(--kb-bar-r,11px);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:calc(var(--kb-fs)*14.5/15);cursor:pointer}
.kb-bar-top .kb-bar-trigger{position:relative;justify-content:center;width:36px;padding:0}
.kb-bar-top .kb-bar-trigger,.kb-bar-trigger:hover,.kb-bar-trigger[aria-expanded=true],.kb-bar-search:is(:hover,:focus-within){background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kb-bar-trigger b{position:absolute;inset-inline-end:-4px;top:-5px;display:grid;place-items:center;min-width:18px;height:18px;border-radius:9px;background:var(--kybernos-accent,var(--dsw-alias-brand-primary));color:var(--kybernos-on-accent,var(--dsw-alias-label-primary-foreground));font-size:11.5px;font-weight:640}
.kb-bar-order{display:flex;align-items:center;flex:none;margin-inline-start:auto}
.kb-bar-order i{display:flex}.kb-bar-order .kb-bar-lines{display:none}
.kb-bar-order .kb-bar-trigger span{max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb-bar-search{width:148px;gap:8px;cursor:text}
.kb-bar-line .kb-bar-search{flex:0 1 520px;margin-inline-start:-9px;font-size:calc(var(--kb-fs)*15/15)}
.kb-bar-search:focus-within{box-shadow:0 0 0 1.5px var(--kybernos-accent,var(--dsw-alias-brand-primary))}
.kb-bar-search input::placeholder{text-overflow:ellipsis}
.kb-bar-search input,.kb-bar-presets input{text-overflow:ellipsis;min-width:0;width:100%;color:inherit;background:transparent;border:none;font:inherit;outline:none}
.kb-bar .kb-bar-panel[hidden]{display:none!important}
.kb-bar .kb-bar-panel{max-height:min(54dvh,460px);overflow:auto;inset-inline:auto 0}
.kb-bar .kb-bar-panel :is(.kb6-tb-pophead,.kb6-tb-facetlabel){font:500 13px var(--dsw-font-family);color:var(--dsw-alias-label-secondary)}
.kb-bar-presets input{border:1px solid var(--dsw-alias-border-l1);border-radius:9px;padding:8px;font-size:13px}
.kb-bar-presets input:focus{border-color:var(--dsw-alias-label-secondary)}
.kb-bar-presets .kb6-tb-popitem{overflow-wrap:anywhere;white-space:normal;flex:1;min-width:0}
.kb-bar-presets [aria-pressed=true] svg{fill:currentColor}
/* What a page is about waits in the card of its help, on a computer as on a phone (kybernos-mobile/mobile.css): no page has a paragraph of its own under the tabs. */
[data-kb="kybers-sub"],[data-kb="market-sub"]{display:none}
.kb8-help-lead[hidden]{display:block}
/* The page's one action wears the accent, « Ask Kaby » stays quiet beside it, as in the modules. */
.kb6-headrow.kb6-headrow :is(.kb8-primary,.kba-new-btn,.kb-createai){padding:0 15px;gap:8px;border-radius:var(--kb-bar-r);background:var(--kybernos-accent,var(--dsw-alias-brand-primary));color:var(--kybernos-on-accent,var(--dsw-alias-label-primary-foreground));font-size:calc(var(--kb-fs)*15/15);font-weight:560}
@media (min-width:601px){
.kb6-headrow{--kb6-tb-h:36px}
.kb6-headrow:has(>.kb-bar-top){align-items:center;gap:12px 8px}
.kb6-headrow:has(>.kb-bar-top)>.kb6-headcol{flex:0 1 auto;order:-2;max-width:none}
/* The title, how many there are, then the help: the head's two boxes step aside so that the number sits beside the title; the empty box after the help keeps the actions at the right. */
.kb6-headrow:has(>.kb-bar-count)>.kb6-headcol,.kb6-headrow:has(>.kb-bar-count)>.kb6-headcol>.kb6-titlerow{display:contents}
.kb6-headrow:has(>.kb-bar-count) .kb6-titlerow>*{order:-2}
.kb6-headrow:has(>.kb-bar-count) .kb6-titlerow>:is(.kb-home,.kb6-title){order:-4}
.kb6-headrow:has(>.kb-bar-count)>.kb6-headcol>:not(.kb6-titlerow){order:5;flex:1 1 100%}
.kb6-headrow>.kb-bar-count{order:-3}
.kb6-headrow:has(>.kb-bar-count)::before{content:"";order:-1;flex:1 1 0;min-width:0}
.kb6-headrow .kb6-titlerow :is(.kb6-helpbtn,[data-kb="help-button"]){width:36px;height:36px}
/* The line under the title, as in the modules: the search and the tabs come below it. */
.kb6-headrow:has(>.kb-bar-top,>.kb6-headacts,>.kb-modacts)::after{content:"";order:3;flex:1 0 100%;height:1px;background:var(--dsw-alias-border-l1)}
.kb6-headrow:has(>.kb-bar-top)>.kb-bar-top{flex:0 0 auto;order:3;max-width:100%}
}
@media (max-width:600px){
.kb-bar-count{display:none}
.kb6-headrow>.kb-bar-top{--kb6-tb-h:44px;flex:1 1 0;order:1}
.kb6-headrow:has(>.kb-bar-top)>.kbsp-gear{order:2}
.kb-bar .kb-bar-trigger{height:44px;min-width:44px}
.kb-bar .kb6-tb-viewgrp{padding:0}
.kb-bar-line .kb-bar-search{flex:1 1 0;margin:0;height:44px;background:var(--dsw-alias-bg-layer-2)}
.kb-bar-line .kb-bar-search input{font-size:16px}
/* The field takes the line: the order keeps its arrow and its name stays read aloud (aria-label). */
.kb-bar-line .kb-bar-order [data-kb="order-control"]>.kb-bar-trigger>span{display:none}
.kb-bar-line .kb-bar-order .kb-bar-lines{display:flex}
.kb-bar-line .kb-bar-order .kb-bar-lines+i{display:none}
.kb-bar .kb-bar-panel{position:fixed;inset:auto 8px 8px;width:auto;max-width:none;max-height:72dvh}
}
.kb-bar[data-bar=automations] .kb-bar-panel:has(.av-edit){width:min(380px,calc(100vw - 24px));max-height:70dvh;padding:14px;box-sizing:border-box}
.av-edit,.av-group{display:grid;grid-template-columns:minmax(0,1fr);gap:9px;color:var(--dsw-alias-label-primary);font-size:13px}
.av-edit .av-head{font-size:14px;font-weight:600;margin:3px 0}
.av-edit small{font-size:12px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.av-edit .av-line,.av-edit .av-check{display:flex;align-items:center;gap:7px;min-width:0}
.av-edit .av-line{justify-content:space-between}.av-edit .av-check{cursor:pointer;min-height:26px}
.av-fields,.av-rule{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}
.av-rule{grid-template-columns:minmax(0,1fr) minmax(0,1fr) 32px}
.av-edit :is(.av-btn,select,input:not([type=checkbox]),textarea){background:var(--dsw-alias-bg-layer-2);color:inherit;min-width:0;max-width:100%;font:inherit;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;min-height:34px;padding:6px 9px;box-sizing:border-box}
.av-edit :is(select,.av-btn){cursor:pointer}.av-edit select{flex:1}.av-edit .av-btn:hover{border-color:var(--dsw-alias-label-secondary)}
.av-edit .av-btn{display:flex;align-items:center;justify-content:center}.av-edit .av-name{flex:1;justify-content:flex-start;overflow-wrap:anywhere;text-align:start}
.av-edit .av-primary{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1)}.av-star svg{fill:currentColor}
.av-edit textarea{min-height:82px;resize:vertical}.av-edit .av-rule input{grid-column:1/-1}.av-group{padding:9px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1)}
@container (max-width:700px){.kb-bar[data-bar=automations] .kb-bar-panel:has(.av-edit){width:auto;max-height:78dvh}}
.kba-lcard[data-av-hide~=trigger] :is(.kba-rowhead,.kba-rowbtn)>:nth-child(2),.kba-lcard[data-av-hide~=state] :is(.kba-rowhead,.kba-rowbtn)>:nth-child(3),.kba-lcard[data-av-hide~=success] :is(.kba-rowhead,.kba-rowbtn)>:nth-child(4),.kba-lcard[data-av-hide~=sessions] :is(.kba-rowhead,.kba-rowbtn)>:nth-child(5){display:none!important}
@container (min-width:1100px){.kba-lcard[data-av-hide]:not([data-av-hide=""]) :is(.kba-rowhead,.kba-rowbtn){grid-template-columns:var(--av-grid)}}
@container (min-width:700px) and (max-width:1099px){.kba-lcard[data-av-hide]:not([data-av-hide=""]) :is(.kba-rowhead,.kba-rowbtn){grid-template-columns:var(--av-narrow)}}
/* The way back to the Applications page: nine dots before the title of every module (KbHomeButton), in the tile that carries the icon of a module in its own screens. */
.kb-home{flex:none;display:inline-grid;place-items:center;width:36px;height:36px;padding:0;border:0;border-radius:calc(var(--dsw-radius-md,12px)*11/12);background:color-mix(in srgb,var(--kybernos-accent,var(--dsw-alias-brand-primary)) 12%,var(--dsw-alias-bg-base));color:color-mix(in srgb,var(--kybernos-accent,var(--dsw-alias-brand-primary)) 70%,var(--dsw-alias-label-primary));cursor:pointer}
.kb-home:hover{background:color-mix(in srgb,var(--kybernos-accent,var(--dsw-alias-brand-primary)) 20%,var(--dsw-alias-bg-base))}
.kb-home:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
/* « Comment » and « Ask Kaby » at the right of every page (KbModuleActions): quiet beside the page's own action, which wears the accent. */
.kb-modacts{display:flex;align-items:center;gap:8px;flex:none}
.kb-ask{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:40px;padding:0 14px;border:0;border-radius:12px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);font:inherit;font-size:13px;font-weight:400;white-space:nowrap;cursor:pointer}
.kb-ask:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kb6-headrow:has(>.kb-modacts){gap:14px 12px;align-items:center}
.kb6-headrow:has(>.kb-modacts)>.kb6-headcol{max-width:none}
.kb6-headrow:has(>.kb-modacts)>.kb6-toolbar:not(.kb-bar){flex:1 1 100%;order:3}
.kb6-headrow:has(>.kb-modacts)>.kb6-headacts{order:3;padding-top:0;margin:0;align-self:center}
.kb6-headrow>.kb-modacts{order:2}
.kb-modacts .kb-ask{color:var(--dsw-alias-label-primary-foreground)}
@media (min-width:601px){.kb6-headrow .kb-ask{min-height:36px;border-radius:var(--kb-bar-r);background:var(--kb-soft);color:var(--dsw-alias-label-primary);font-size:calc(var(--kb-fs)*14.5/15);font-weight:400}}
@media (max-width:600px){
.kb-home{width:44px;height:44px;background:transparent}
.kb6-headrow>.kb6-headcol>.kb6-titlerow:has(>.kb-home){gap:0;padding-inline-end:100px}
.kb6-headrow>.kb6-headcol>.kb6-titlerow:has(>.kb-home) .kb6-title{font-size:16px!important}
[data-kb="studio"]>.kb6-headrow>.kb6-headcol>.kb6-titlerow:has(>.kb-home){padding-inline-end:88px}
[data-kb="studio"]>.kb6-headrow>.kb6-headcol>.kb6-titlerow>.kb6-title{flex:0 0 auto}
.kb6-headrow>.kb-modacts{position:fixed;top:var(--kb-sat,env(safe-area-inset-top,0px));inset-inline-end:8px;z-index:4;height:var(--kbmob-head,56px);gap:0}
:is(.kb6-headrow,.khh-demo) .kb-ask{width:44px;height:44px;padding:0;background:transparent;color:var(--dsw-alias-brand-primary)}
.kb-ask>span{display:none}
}
/* (fin v4) */
.kb6-tb-ctrlbtn{display:inline-flex;align-items:center;gap:7px;height:var(--kb6-tb-h);padding:0 13px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;cursor:pointer;white-space:nowrap}
.kb6-tb-ctrlbtn:hover,.kb6-tb-ctrlbtn.open{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}
.kb6-tb-ctrllab{max-width:150px;overflow:hidden;text-overflow:ellipsis}
.kb6-tb-pop{position:absolute;right:0;left:auto;max-width:calc(100vw - 24px);top:calc(100% + 6px);z-index:60;min-width:230px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:13px;padding:8px;display:flex;flex-direction:column;gap:2px;box-shadow:0 14px 34px rgba(0,0,0,.3)}
.kb6-tb-pop.wide{min-width:300px}
.kb6-tb-pop.groups{max-height:min(70vh,560px);overflow-y:auto;overscroll-behavior:contain}
.kb6-tb-pop.groups>*{flex-shrink:0}
.kb6-tb-pophead{font-family:ui-monospace,monospace;font-size:10px;color:var(--dsw-alias-label-secondary);padding:6px 10px 4px}
.kb6-tb-pophead.row{display:flex;align-items:center;justify-content:space-between;padding-right:2px}
.kb6-tb-popsep{height:1px;background:var(--dsw-alias-border-l1);margin:6px 4px}
.kb6-tb-popitem{display:flex;align-items:center;gap:8px;padding:7px 10px;border:none;background:transparent;border-radius:8px;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;cursor:pointer;text-align:left}
.kb6-tb-popitem:hover{background:var(--dsw-alias-bg-layer-2)}
.kb6-tb-popitem.on{color:var(--dsw-alias-brand-primary);font-weight:600}
.kb6-tb-popcheck{width:14px;flex:0 0 auto;display:inline-flex;justify-content:center}
.kb6-tb-poplab{flex:1;min-width:0}
.kb6-tb-popcount{font-family:ui-monospace,monospace;font-size:11px;color:var(--dsw-alias-label-secondary)}
.kb6-tb-segwrap{display:inline-flex;gap:4px;padding:2px 8px 6px}
.kb6-tb-seg{padding:5px 12px;border-radius:8px;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer}
.kb6-tb-seg:hover{color:var(--dsw-alias-label-primary)}
.kb6-tb-seg.on{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary);font-weight:600}
.kb6-tb-facet{padding:2px 0}
.kb6-tb-facetlabel{font-family:ui-monospace,monospace;font-size:10px;color:var(--dsw-alias-label-secondary);padding:6px 10px 2px}
.kb6-tb-facetbody{display:flex;flex-direction:column;gap:1px}
.kb6-tb-reset{display:inline-flex;align-items:center;gap:5px;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;padding:3px 8px;border-radius:7px}
.kb6-tb-reset:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
.kb6-tb-reset.inline{height:24px;padding:0 10px;border:1px dashed var(--dsw-alias-border-l1);border-radius:999px}
.kb6-tb-chipsrow{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:8px 2px 0}
/* ── Maquette « Type tiles + Schedule task » (page Deliverables) ── */
.kb-typerow-wrap{padding:2px 0 4px}
/* (28/09, audit) La rangée de tuiles passe en multi-ligne : la scrollbar
   brute du scroll horizontal cachait la dernière tuile (« Audio & vi… ») ;
   en flex-wrap les tuiles restent lisibles à toute largeur. */
/* A grid of equal tiles (A4-10): with ten kinds the last ones of a wrapped flex row stretched to half the width each. 96 px
   at least keeps ten tiles on one row at 1400 px (a page of 1064 px); fewer tiles share the row, as before. On a phone the row
   is one strip that slides sideways (A4-31): ten tiles in a wrapping grid took 460 px and pushed the first creation 976 px down. */
/* C-04: 96 px cut « Spreadsheets » and « Audio & Video » at 1100-1280 px (the label needs 79-80 px + the tile's 22 px of padding and border). 108 px is the
   phone strip's tile width: the label is whole in a tile of that width, and a tile that does not fit goes to a second row (the grid keeps the tiles equal). */
.kb-typerow{display:grid;grid-template-columns:repeat(auto-fit,minmax(108px,1fr));align-items:stretch;gap:8px;padding:2px 2px 6px}
/* the count goes under the label rather than squeezing it when a tile is narrow */
.kb-type-line{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 6px;width:100%}
@media (max-width:480px){
.kb-typerow{display:flex;overflow-x:auto;scroll-snap-type:x proximity;scrollbar-width:none}
.kb-typerow::-webkit-scrollbar{display:none}
.kb-typerow>.kb-type{flex:0 0 140px;scroll-snap-align:start}
.kb-type-line{flex-wrap:nowrap}
}
/* Jetons de texte de la maquette (--dsw-alias-fg / --dsw-alias-fg-muted) : ils
   N'EXISTENT PAS dans DSH. Le navigateur retombait donc sur la valeur de repli,
   pensée pour le thème clair (#1c1c1e), y compris en sombre — libellés des
   tuiles, bandeau de type et cartes d'action devenaient quasi noirs sur fond
   noir. On passe aux jetons réels, qui basculent avec le thème.
   Les accents (--dsw-alias-brand-primary,#5563d6 / #5686fe / #b0578f) restent : ce
   sont des tons moyens, lisibles dans les deux thèmes. */
/* Type tiles on ONE row (26/09 request): the row's width is shared, no overflow, no wrap; long labels ellipsize. A tile is a card of the
   new chat page's family (ring, rounded, a tinted band that holds a drawing, the label under it): the band wears the class kb8-sl-stage, so
   the drawings are styled by the new chat page's rules, from the theme's tokens. */
.kb-type{min-width:0;display:flex;flex-direction:column;align-items:stretch;gap:0;padding:0;border:0;border-radius:var(--dsw-radius-lg,16px);background:var(--dsw-alias-bg-layer-1);box-shadow:0 0 0 1px var(--dsw-alias-border-l1);cursor:pointer;text-align:left;overflow:hidden;transition:box-shadow .25s,transform .25s cubic-bezier(.16,1,.3,1);color:var(--dsw-alias-label-primary);position:relative}
.kb-type:hover{transform:translateY(-2px);box-shadow:0 0 0 1px var(--dsw-alias-border-l2),0 12px 28px -14px rgba(0,0,0,.35)}
.kb-type-sel,.kb-type-sel:hover{box-shadow:0 0 0 1.5px var(--dsw-alias-brand-primary,#5563d6)}
.kb-type .kb-type-view{width:100%;height:64px;flex:none}
.kb-type .kb-type-view svg{width:68px;height:47px}
.kb-type:hover .kb-type-view svg,.kb-type-sel .kb-type-view svg{transform:translateY(-2px) scale(1.06)}
.kb-type-line{box-sizing:border-box;padding:8px 10px}

.kb-type-lab{font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.kb-type-cnt{font-size:10.5px;color:var(--dsw-alias-label-secondary);margin-left:auto;flex:none}
.kb-typedesc{font-size:13px;color:var(--dsw-alias-label-secondary);padding:2px 2px 6px}
.kb-typedesc b{color:var(--dsw-alias-label-primary);font-weight:600}
/* Sélection multi-types + panneau « Personnaliser » (maquette 29/09) : coche
   de tuile, rangée d'indice, panneau flottant — positions logiques (inline),
   sans left/right dur, pour rester bidi-sûres. */
.kb-type-check{position:absolute;top:8px;inset-inline-end:8px;width:16px;height:16px;border-radius:5px;border:1.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-primary-foreground,#fff);flex:none;box-sizing:border-box}
.kb-type-check.on{background:var(--dsw-alias-brand-primary,#5563d6);border-color:var(--dsw-alias-brand-primary,#5563d6)}
.kb-typehint{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:0 2px 4px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.kb-typehint-end{display:flex;align-items:center;gap:10px;min-width:0;flex-wrap:wrap;margin-inline-start:auto}
/* Customize: a small secondary control, not a tile. The panel it opens hangs under the button. */
.kb-cust-wrap{position:relative;display:inline-flex}
.kb-cust{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.kb-cust:hover,.kb-cust.on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kb-cust:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.kb-cust-wrap .kb-typepanel{top:calc(100% + 6px);width:min(430px,calc(100vw - 56px))}
.kb-typesellink{background:none;border:none;padding:2px 0;font-size:12px;font-weight:600;color:var(--dsw-alias-brand-primary,#5686fe);cursor:pointer}
.kb-typesellink:hover{text-decoration:underline}
.kb-typerow-host{position:relative}
/* Creations, two columns (2026-12-07): the types are a vertical list on the left, the creations a denser grid on the right. */
.kb-crea-split{display:grid;margin-top:12px;grid-template-columns:200px minmax(0,1fr);gap:20px;align-items:start}
.kb-crea-main{min-width:0;display:flex;flex-direction:column;gap:8px}
.kb-crea-split>.kb-typerow-wrap{position:sticky;top:8px;padding:0}
.kb-crea-split .kb-typehint{flex-direction:column;align-items:stretch;gap:6px;padding:0 0 6px}
.kb-crea-split .kb-typehint [data-kb="type-hint-text"]{display:none}
.kb-crea-split .kb-typehint-end{margin:0;justify-content:space-between;gap:6px}
.kb-crea-split .kb-typerow{display:flex;flex-direction:column;gap:2px;padding:0}
.kb-crea-split .kb-type{position:relative;flex-direction:row;align-items:center;gap:8px;padding:4px 6px;border-radius:10px;box-shadow:none;background:transparent}
.kb-crea-split .kb-type:hover{transform:none;box-shadow:none;background:var(--dsw-alias-interactive-bg-hover)}
.kb-crea-split .kb-type-sel,.kb-crea-split .kb-type-sel:hover{box-shadow:none;background:var(--dsw-alias-interactive-bg-active,var(--dsw-alias-interactive-bg-hover))}
.kb-crea-split .kb-type .kb-type-view{width:30px;height:24px;border-radius:7px;overflow:hidden;display:flex;align-items:center;justify-content:center}
.kb-crea-split .kb-type .kb-type-view svg{width:26px;height:18px}
.kb-crea-split .kb-type:hover .kb-type-view svg,.kb-crea-split .kb-type-sel .kb-type-view svg{transform:none}
.kb-crea-split .kb-type-line{flex:1;flex-wrap:nowrap;padding:0;min-width:0}
.kb-crea-split .kb-type-lab{font-size:12.5px;font-weight:500}
.kb-crea-split .kb-type-check{position:static;order:3;width:14px;height:14px}
.kb-crea .kb6-grid{grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px}
.kb-crea .kb6-prev{height:64px}
@media (max-width:720px){
.kb-crea-split{grid-template-columns:minmax(0,1fr)}
.kb-crea-split>.kb-typerow-wrap{position:static}
.kb-crea-split .kb-typerow{flex-direction:row;overflow-x:auto}
.kb-crea-split .kb-type{flex:0 0 auto}
}
/* A phone: « Customize » is an icon at the end of the types' own line, not a line of its own; with types selected, the count and « Clear selection » take the line above as before. */
@media (max-width:600px){
.kb-crea-split>.kb-typerow-wrap:not(:has(.kb-typehint-n)){display:flex;flex-direction:row-reverse;align-items:center;gap:8px}
.kb-crea-split>.kb-typerow-wrap:not(:has(.kb-typehint-n)) .kb-typehint{flex:none;padding:0}
.kb-crea-split>.kb-typerow-wrap:not(:has(.kb-typehint-n)) .kb-typerow-host{flex:1;min-width:0}
.kb-crea-split>.kb-typerow-wrap:not(:has(.kb-typehint-n)) .kb-cust{justify-content:center;gap:0;width:44px;padding:0;font-size:0!important}
.kb-crea .kb6-headrow .kb6-tb-row{flex-wrap:nowrap}
.kb-crea .kb6-headrow .kb6-tb-trailing{margin:0;padding-inline:0}
.kb-crea .kb6-headrow .kb-createai{padding:0 10px}
}
.kb-typepanel{position:absolute;z-index:70;top:calc(100% + 4px);inset-inline-end:0;width:min(430px,100%);max-height:min(64vh,540px);overflow:auto;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 24px 60px rgba(0,0,0,0.35);display:flex;flex-direction:column;box-sizing:border-box}
.kb-typepanel-head{padding:14px 16px 10px;display:flex;flex-direction:column;gap:4px}
.kb-typepanel-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.kb-typepanel-title{font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kb-typepanel-x{width:28px;height:28px;border-radius:8px;border:none;background:transparent;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;justify-content:center;padding:0;cursor:pointer;flex:none}
.kb-typepanel-x:hover{background:var(--dsw-alias-bg-layer-2)}
.kb-typepanel-hint{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kb-typepanel-vis{font-size:11px;font-family:ui-monospace,monospace;color:var(--dsw-alias-label-secondary);padding-top:2px}
.kb-typepanel-body{overflow:auto;padding:0 10px 8px}
.kb-typepanel-group{border-top:1px solid var(--dsw-alias-border-l1);padding:4px 6px 8px;display:flex;flex-direction:column}
.kb-typepanel-grouplab{font-family:ui-monospace,monospace;font-size:10px;color:var(--dsw-alias-label-secondary);padding:10px 6px 4px}
.kb-typepanel-row{display:flex;align-items:center;gap:10px;min-height:40px;padding:0 6px;border-radius:8px;cursor:pointer}
.kb-typepanel-row:hover{background:var(--dsw-alias-bg-layer-2)}
.kb-typepanel-thumb{width:44px;height:30px;border-radius:7px;flex:none;overflow:hidden}
.kb-typepanel-thumb.kb8-sl-stage{height:30px}
.kb-typepanel-thumb.kb8-sl-stage svg{width:40px;height:28px}
.kb6-ico.kb6-ico-ti{width:34px;height:24px;border-radius:7px;overflow:hidden}
.kb6-ico.kb6-ico-ti.kb8-sl-stage{height:24px}
.kb6-ico.kb6-ico-ti.kb8-sl-stage svg{width:30px;height:21px}
.kb6-vico{display:inline-flex;align-items:center;justify-content:center;width:56px;height:38px;border-radius:10px;overflow:hidden;flex:none}
.kb6-vico.kb8-sl-stage{height:38px}
.kb6-vico.kb8-sl-stage svg{width:46px;height:32px}
.kb-typepanel-lab{font-size:13px;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.kb-typepanel-cnt{font-size:11px;font-family:ui-monospace,monospace;color:var(--dsw-alias-label-secondary);margin-inline-start:auto;flex:none}
.kb-typepanel-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 16px;border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}
.kb-qa-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:10px;padding:2px 0 8px}
.kb-qa{min-width:0;width:100%;box-sizing:border-box;display:flex;align-items:flex-start;gap:9px;padding:11px 13px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);cursor:pointer;text-align:left;font:inherit;color:var(--dsw-alias-label-primary)}
.kb-qa:hover{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.kb-qa-ico{display:inline-flex;color:var(--dsw-alias-brand-primary,#b0578f);margin-top:1px}
.kb-qa-txt{font-size:12.5px;line-height:1.35;color:var(--dsw-alias-label-primary)}
.kb-createai{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 13px;border:none;border-radius:9px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base,#fff));font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap}
.kb-createai:hover{background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-brand-primary))}
.kb6-tb-trailing{margin-left:auto;display:inline-flex;align-items:center;padding-top:6px}
.kb6-tb-chip{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 6px 0 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer;max-width:260px}
.kb6-tb-chipx{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:999px;color:var(--dsw-alias-label-secondary)}
.kb6-tb-chip:hover .kb6-tb-chipx{color:var(--dsw-alias-label-primary)}
.kb6-tb-count-inline{margin-left:auto;font-family:ui-monospace,monospace;font-size:11px;color:var(--dsw-alias-label-secondary);flex:0 0 auto}
.kb6-tb-clear{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border:none;background:transparent;border-radius:999px;color:var(--dsw-alias-label-secondary);cursor:pointer;flex:0 0 auto;padding:0}
.kb6-tb-clear:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
/* ── Tâches planifiées */
.kb-task-btn{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer}
.kb-task-btn:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-brand-primary)}
.kb-task-btn.danger:hover{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
/* The button of a confirmation that cannot be undone is red at rest, not only on hover: a phone has no hover, and it read like Cancel. */
.kb-task-confirm .kb-task-btn.danger{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 88%,#000);font-weight:600}
/* Red buttons keep a readable label in both modes whatever red the theme gives: a filled one has a darkened red and white text, an outlined one is lightened in dark (contrast measured, >= 4.5:1). */
[data-kb-theme="dark"] .kb-task-confirm .kb-task-btn.danger{color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 55%,#fff)}
.kb8-primary[data-kb="kyber-delete"]:not(:disabled){background:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 78%,#000);color:#fff;border-color:transparent}
.kb-task-modal-scrim{position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:24px}
.kb-task-modal{width:560px;max-width:94vw;max-height:88vh;overflow:auto;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:18px;padding:22px;display:flex;flex-direction:column;gap:14px;box-shadow:0 24px 60px rgba(0,0,0,.4)}
.kb-task-modal h3{margin:0;font-size:16px;color:var(--dsw-alias-label-primary);display:flex;align-items:center;gap:9px}
.kb-task-f{display:flex;flex-direction:column;gap:6px}
.kb-task-f>label{font-family:ui-monospace,monospace;font-size:10px;color:var(--dsw-alias-label-secondary)}
.kb-task-f input[type=text],.kb-task-f textarea,.kb-task-f select,.kb-task-f input[type=datetime-local],.kb-task-f input[type=time]{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;padding:9px 11px;outline:none;width:100%;box-sizing:border-box}
.kb-task-f textarea{min-height:84px;resize:vertical}
.kb-task-f input[type=time]{width:132px}
.kb-task-f input:focus,.kb-task-f textarea:focus{border-color:var(--dsw-alias-brand-primary)}
.kb-task-chips{display:flex;gap:6px;flex-wrap:wrap}
.kb-task-chip{padding:6px 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap;flex-shrink:0}
.kb-task-chip.on{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary);font-weight:600}
.kb-task-row{display:flex;align-items:center;gap:10px}
.kb-task-row .grow{flex:1}
.kb-task-muted{color:var(--dsw-alias-label-secondary);font-size:12px}
.kb-task-disabled{opacity:.45;cursor:not-allowed!important}
.kb-task-foot{display:flex;align-items:center;gap:10px;justify-content:flex-end}
.kb-task-err{color:var(--dsw-alias-state-error-primary);font-size:12px;margin-right:auto}
.kb-switch{display:inline-flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kb-switch .track{width:34px;height:19px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);position:relative;transition:background .15s}
.kb-switch .knob{position:absolute;top:2px;left:2px;width:13px;height:13px;border-radius:999px;background:var(--dsw-alias-label-secondary);transition:all .15s}
.kb-switch.on .track{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 40%,transparent);border-color:var(--dsw-alias-brand-primary)}
.kb-switch.on .knob{left:calc(100% - 15px);background:var(--dsw-alias-brand-primary)}
/* ── Page Automations (port maquette v3 : liste → détail → Text·Flow·Code) ── */
/* Portée du prototype validé (docs/handoff/automations/maquette-v3) aux jetons
   DSH : mêmes structures, matière exclusivement en --dsw-*. */
.kba-root{display:flex;flex-direction:column;gap:18px;min-height:0;flex:1;box-sizing:border-box;padding:var(--kb-page-pt,24px) var(--kb-page-px,28px) var(--kb-page-pb,36px);padding-left:max(var(--kb-page-px,28px),calc((100% - 1084px) / 2));padding-right:max(var(--kb-page-px,28px),calc((100% - 1084px) / 2));max-height:100%;overflow-y:auto;overflow-x:hidden}
/* The sections of the page keep their height and the page scrolls (the overflow above says so). A card carries overflow:hidden, which
   zeroes its automatic minimum size: left to shrink, every block of the page got squashed and cut (the idea cards lost their last row,
   the automation list its bottom rows, unreachable since nothing scrolled). */
.kba-root>*{flex:0 0 auto}
/* Tablet: the native Automations header follows the framed module header (.hd)
   while the host rail is compact. Desktop and phone headers keep their own rules. */
@media(min-width:601px) and (max-width:872px){
.kba-root>.kb6-headrow{align-items:center;min-height:58px;box-sizing:border-box;padding:9px 10px 0;gap:6px}
.kba-root>.kb6-headrow>.kb6-headcol>.kb6-titlerow{gap:6px}
.kba-root>.kb6-headrow>.kb6-headcol>.kb6-titlerow>.kb6-title{font-size:calc(var(--kb-fs)*16/15)!important;line-height:1.35!important}
}
/* (28/09, gabarit) Bouton primaire unifié : .kba-new-btn n'est plus qu'un
   alias de .kb8-primary — une seule implémentation. */
.kb8-primary,.kba-new-btn{display:inline-flex;align-items:center;gap:9px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);border-radius:var(--kb-btn-r,999px);padding:13px 20px;font-size:var(--kb-btn-fs-md,14px);font-weight:600;cursor:pointer;border:none;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.kb8-primary:hover,.kba-new-btn:hover{filter:brightness(.96)}
.kba-toast{display:flex;align-items:center;gap:12px;align-self:center;padding:10px 14px;border-radius:12px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);font-size:13px;color:var(--dsw-alias-label-primary);max-width:min(92%,560px)}
.kba-toast button{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font-size:15px;cursor:pointer}
.kba-card{border-radius:16px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);overflow:hidden}
/* The List of the Automations: ONE grid for the header and the rows. A line is [columns | actions | switch]; the header
   (.kba-rowhead) and the button of a row (.kba-rowbtn) share ONE column declaration, and the actions and the switch have the same
   fixed width in both, so a header can never drift away from its cells. The card lays itself out by its own width (a container
   query: the sidebar takes a different share on every screen): five columns, then four (no origin), then one stacked block per
   row. The second .kba-card rule further down (a padded flex card) is for other pages: the list card cancels it. */
.kba-card.kba-lcard{display:block;padding:0;gap:0;border-radius:calc(var(--dsw-radius-md,12px)*4/3);animation:none;container-type:inline-size}
.kba-rowline{display:grid;grid-template-columns:minmax(0,1fr) 176px 40px;column-gap:10px;align-items:center;border-top:1px solid var(--dsw-alias-border-l1);padding:0 16px}
.kba-rowline:hover,.kba-rowline:focus-within{background:var(--dsw-alias-interactive-bg-hover)}
.kba-rowline-head{cursor:default;border-top:0;padding-top:11px;padding-bottom:11px}
.kba-rowline-head:hover{background:transparent}
.kba-rowbtn,.kba-rowhead{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1.2fr) minmax(150px,236px) 112px 64px;column-gap:14px;align-items:center;min-width:0}
.kba-oncol{display:flex;align-items:center;justify-content:center}
.kba-namecell{display:flex;flex-direction:column;min-width:0}
/* A name takes two lines before it is cut (R22-31). */
.kba-rowbtn .kba-name{white-space:normal;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
/* The row's actions: at the right, on hover and on focus; always on a touch screen. A starred row keeps its star. */
.kba-lacts{display:flex;align-items:center;justify-content:flex-end;gap:2px}
.kba-lacts .kb-favbtn{opacity:0;transition:opacity .12s}
.kba-rowline:hover .kba-lacts .kb-favbtn,.kba-rowline:focus-within .kba-lacts .kb-favbtn,.kba-lacts .kb-favbtn.on,.kba-lacts .kb-favbtn:focus-visible{opacity:1}
@media (hover:none){.kba-lacts .kb-favbtn{opacity:1}}
.kba-lcard .kba-toggle{width:34px;height:20px;border-radius:10px;justify-self:center}
.kba-lcard .kba-toggle-knob{top:2px;left:2px;width:14px;height:14px;border-radius:7px}
.kba-lcard .kba-toggle.on .kba-toggle-knob{left:16px}
@container (max-width:1099px){
  .kba-rowbtn,.kba-rowhead{grid-template-columns:minmax(0,1.3fr) minmax(0,1.4fr) 150px}
  .kba-rowbtn>:nth-child(n+4),.kba-rowhead>:nth-child(n+4){display:none}
}
@container (max-width:699px){
  .kba-rowline-head{display:none}
  .kba-rowbtn{grid-template-columns:minmax(0,1fr);row-gap:4px;padding:10px 0}
}
@container (max-width:519px){
  .kba-rowline{grid-template-columns:minmax(0,1fr) 40px;grid-template-areas:"main sw" "acts acts";padding:0 12px 6px}
  .kba-rowline>.kba-rowbtn{grid-area:main}
  .kba-rowline>.kba-toggle{grid-area:sw}
  .kba-rowline>.kba-lacts{grid-area:acts;justify-content:flex-start}
  .kba-lacts .kb-favbtn{width:34px;height:34px}
}
/* sub-header of an automation's page (breadcrumb row) */
.kba-subhead{flex:none;display:flex;align-items:center;gap:12px;padding:0 26px;height:54px;border-bottom:1px solid var(--dsw-alias-border-l1);flex-wrap:wrap}
.kb-task-f textarea{min-height:150px}
.kba-rowbtn{padding:12px 0;border:0;background:transparent;text-align:left;font:inherit;font-size:13.5px;color:var(--dsw-alias-label-primary);cursor:pointer}
.kba-name{display:block;font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kba-team{display:block;font-size:11px;color:var(--dsw-alias-label-secondary);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kba-trg-stack{display:flex;flex-direction:column;min-width:0}
.kba-trash:hover{color:var(--dsw-alias-state-error-primary)}
.kba-banner{display:flex;gap:14px;align-items:center;padding:16px 18px;margin:14px;border:1px solid var(--dsw-alias-state-error-primary);border-radius:12px}
.kba-banner b{display:block;margin-bottom:2px}
.kba-banner span{color:var(--dsw-alias-label-secondary);font-size:13px}
.kb-task-confirm{width:440px}
.kb-task-body{margin:6px 0 0;color:var(--dsw-alias-label-secondary);font-size:14px;line-height:1.5}
.kb-task-hint{padding:10px 12px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.45}
.kba-trgcell{display:flex;align-items:center;gap:10px;color:var(--dsw-alias-label-secondary);min-width:0}
.kba-trigger-icon{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:7px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-state-warn-primary);font-size:11px;flex:none}
.kba-ell{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* V-1 (30/12): the List's long trigger and last-run labels wrap inside their cell instead of being ellipsized on a wide screen. */
.kba-rowbtn .kba-ell{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:break-word}
.kba-last{display:flex;align-items:center;gap:8px;min-width:0;font-size:13px}
.kba-kdot{width:8px;height:8px;border-radius:50%;flex:none;background:var(--dsw-alias-state-idle-primary)}
.kba-kdot.ok{background:var(--dsw-alias-state-success-primary)}
.kba-kdot.wait{background:var(--dsw-alias-state-warn-primary)}
.kba-kdot.fail{background:var(--dsw-alias-state-error-primary)}
.kba-td-num{font-family:ui-monospace,Menlo,monospace;font-size:13px;color:var(--dsw-alias-label-secondary)}
.kba-succ{display:flex;align-items:center;gap:8px;min-width:0}
.kba-pct{font-variant-numeric:tabular-nums;font-weight:600;font-size:13px;min-width:34px}
.kba-pct.g{color:var(--dsw-alias-state-success-primary)}
.kba-pct.a{color:var(--dsw-alias-state-warn-primary)}
.kba-pct.r{color:var(--dsw-alias-state-error-primary)}
.kba-bars{display:flex;gap:2px;align-items:center}
.kba-bars i{width:4px;height:12px;border-radius:2px;background:var(--dsw-alias-state-success-primary);opacity:.75}
.kba-bars i.x{background:var(--dsw-alias-state-error-primary);opacity:1}
.kba-toggle{display:inline-block;width:44px;height:26px;border-radius:13px;background:var(--dsw-alias-bg-layer-3);border:1px solid var(--dsw-alias-border-l2);position:relative;cursor:pointer;flex:none}
.kba-toggle::before{content:"";position:absolute;inset:-2px 0}
.kba-toggle-knob{position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:9px;background:var(--dsw-alias-label-secondary);transition:left .12s;box-shadow:var(--dsw-elevation-soft,0 1px 2px rgba(0,0,0,.2))}
.kba-toggle.on{background:var(--kybernos-accent,var(--dsw-alias-brand-primary));border-color:transparent}
.kba-toggle.on .kba-toggle-knob{left:21px;background:var(--kybernos-on-accent,var(--dsw-alias-label-primary-foreground))}
.kba-empty{padding:34px 16px;font-size:14px;color:var(--dsw-alias-label-secondary);line-height:1.6}
.kba-empty b{color:var(--dsw-alias-label-primary)}
/* ── Automations board: the Columns and Calendar views (prefix kbbd-)
   Port of the approved « Tableau des automatisations » mock-up (12/10): same structure, tokens only. The
   board lays itself out by the width of its own panel (container query) AND by the viewport (media query), so
   a narrow panel on a wide screen and a phone both stack, and nothing scrolls sideways at 375 px. */
.kbbd-root{display:flex;flex-direction:column;gap:12px;min-width:0;container-type:inline-size}
.kbbd-banner{display:flex;gap:10px;align-items:flex-start;padding:11px 14px;border-radius:12px;border:1px solid var(--dsw-alias-state-error-primary,#d92d20);background:var(--dsw-alias-bg-layer-2,#f6f6f6);color:var(--dsw-alias-label-primary,#111)}
.kbbd-banner.warn{border-color:var(--dsw-alias-state-warn-primary,#b54708)}
.kbbd-banner.err>svg{color:var(--dsw-alias-state-error-primary,#d92d20)}
.kbbd-banner.warn>svg{color:var(--dsw-alias-state-warn-primary,#b54708)}
.kbbd-bt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;font-size:13px}
.kbbd-bt span{color:var(--dsw-alias-label-secondary,#555)}
.kbbd-hooks{display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:12.5px;color:var(--dsw-alias-label-tertiary,#777)}
.kbbd-chip{display:inline-flex;align-items:center;gap:5px;height:20px;max-width:100%;min-width:0;padding:0 8px;border-radius:10px;font:inherit;font-size:11.5px;font-weight:500;border:1px solid var(--dsw-alias-border-l3,#cfcfcf);background:transparent;color:var(--dsw-alias-label-secondary,#555);white-space:nowrap;overflow:hidden}
.kbbd-chip-t{min-width:0;overflow:hidden;text-overflow:ellipsis}
/* V-2 (30/12): the hook chips of the automation board and calendar wrap their whole label on a phone instead of being ellipsized. */
.kbbd-hooks .kbbd-chip{height:auto;min-height:20px;white-space:normal;padding-block:2px;line-height:1.35}
.kbbd-hooks .kbbd-chip-t{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere;text-align:start}
.kbbd-chip.ok{color:var(--dsw-alias-state-success-primary,#067647);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#067647) 50%,transparent)}
.kbbd-chip.warn{color:var(--dsw-alias-state-warn-primary,#b54708);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#b54708) 50%,transparent)}
.kbbd-chip.err{color:var(--dsw-alias-state-error-primary,#d92d20);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#d92d20) 50%,transparent)}
.kbbd-chip.run{color:var(--dsw-alias-state-business-primary,#175cd3);border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#175cd3) 50%,transparent)}
button.kbbd-chip{cursor:pointer;height:auto;min-height:20px;padding:2px 8px;line-height:1.35}
button.kbbd-chip:hover{background:var(--dsw-alias-interactive-bg-hover,#f0f0f0)}
.kbbd-cols{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;align-items:start}
.kbbd-col{background:var(--dsw-alias-bg-base,#fff);border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:16px;padding:10px;min-width:0}
.kbbd-col.attn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#b54708) 55%,transparent)}
.kbbd-colhead{margin:2px 4px 10px;display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary,#111)}
.kbbd-cnt{margin-inline-start:auto;font-weight:500;font-size:12px;color:var(--dsw-alias-label-tertiary,#777);font-variant-numeric:tabular-nums}
.kbbd-dot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-label-tertiary,#777);flex:none}
.kbbd-col.c-running .kbbd-dot{background:var(--dsw-alias-state-business-primary,#175cd3)}
.kbbd-col.c-approve .kbbd-dot{background:var(--dsw-alias-state-warn-primary,#b54708)}
.kbbd-col.c-done .kbbd-dot{background:var(--dsw-alias-state-success-primary,#067647)}
.kbbd-cards{display:grid;gap:8px}
.kbbd-card{border:1px solid var(--dsw-alias-border-l2,#dcdcdc);border-radius:12px;background:var(--dsw-alias-bg-layer-2,#f6f6f6);padding:10px 12px;min-width:0}
.kbbd-card.fail{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#d92d20) 50%,transparent)}
.kbbd-card.waiting{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#b54708) 50%,transparent)}
.kbbd-top{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;justify-content:space-between;margin-bottom:6px;min-width:0}
.kbbd-card h4{margin:0;font-size:13.5px;font-weight:600;line-height:1.3;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary,#111)}
.kbbd-who{margin-top:2px;font-size:12px;color:var(--dsw-alias-label-tertiary,#777)}
.kbbd-st{margin:8px 0 0;font-size:12.5px;color:var(--dsw-alias-label-secondary,#555);overflow-wrap:anywhere}
.kbbd-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.kbbd-btn{height:28px;padding:0 10px;font-size:12.5px;border-radius:8px}
.kbbd-when{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-tertiary,#777);font-variant-numeric:tabular-nums}
.kbbd-pulse{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-business-primary,#175cd3);display:inline-block;animation:kbbdPulse 1.4s ease-in-out infinite}
@keyframes kbbdPulse{50%{opacity:.35}}
/* The two signs of the menu and the lists: a ring that turns while something works, a dot that pulses while something waits for a review. */
.kb-spin{display:inline-block;width:13px;height:13px;border-radius:50%;border:2px solid var(--dsw-alias-border-l2,#ccc);border-top-color:var(--dsw-alias-state-business-primary,#175cd3);animation:kbSpin .9s linear infinite;flex:none;vertical-align:-2px}
@keyframes kbSpin{to{transform:rotate(360deg)}}
.kb-ping{position:relative;display:inline-block;width:8px;height:8px;margin:0 6px;border-radius:50%;background:var(--dsw-alias-state-business-primary,#175cd3);flex:none}
.kb-ping::after{content:"";position:absolute;inset:-4px;border-radius:50%;border:2px solid var(--dsw-alias-state-business-primary,#175cd3);opacity:.7;animation:kbPing 1.6s ease-out infinite}
@keyframes kbPing{0%{transform:scale(.55);opacity:.85}100%{transform:scale(1.5);opacity:0}}
.kb-rowstate{display:inline-flex;align-items:center;gap:6px;margin-inline-start:0}
.kba-last.run{color:var(--dsw-alias-label-primary)}
/* The suggested automations: a dashed card above the list, as the suggested skills. */
/* The Journal tab: one row per automation, its name and what it did last (the words of the list). */
@media(max-width:600px){
.kba-root [data-kb="automations-sections"].kba-sub{flex-wrap:wrap;max-height:none;height:auto;justify-content:center}
.kba-root [data-kb="automations-sections"].kba-sub>button{padding-inline:7px;min-height:44px}
.kba-root>.kb6-headrow>.kb6-headcol{flex:1 1 auto;min-width:0;width:auto}
.kba-home{padding-bottom:64px}
}
.kba-root [data-kb="automations-module"].kba-sub{flex-wrap:wrap!important;height:auto;max-height:none;max-width:100%}
.kba-root .kba-rule{display:grid;gap:12px;padding:16px;align-items:start}
.kba-rule p{margin:0;color:var(--dsw-alias-label-secondary);line-height:1.5}
.kba-rule-controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kba-rule-controls select{background:var(--dsw-alias-bg-layer-1);color:inherit;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;font:inherit;padding:6px}
@media(max-width:680px){.kba-root [data-kb="automations-module"].kba-sub{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));width:100%;box-sizing:border-box}@media(max-width:370px){.kba-root [data-kb="automations-module"].kba-sub{grid-template-columns:repeat(2,minmax(0,1fr))}}.kba-root [data-kb="automations-module"].kba-sub>button{padding-inline:3px;white-space:normal;overflow-wrap:anywhere;min-height:44px;justify-content:center;font-size:13px}}
.kba-route-choice{display:grid;min-width:0;gap:6px}
.kba-route-choice select{box-sizing:border-box;min-width:0;width:100%;max-width:100%;padding:8px;font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:8px}
.kba-money-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,215px),1fr));gap:12px;align-items:end}
.kba-money-fields input{min-width:0}
.kba-call-fields label{display:grid;gap:6px;min-width:0;flex:0 1 155px}
.kba-call-fields input{box-sizing:border-box;width:100%;min-height:40px;padding:8px;font:inherit;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1);border-radius:8px}
.kba-home{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}
.kba-home .kba-card{border-radius:16px;animation:none}
.kba-home .kba-home-group{padding:0;gap:0}
.kba-home-group h2{margin:0;padding:14px 16px;font-size:1em;font-weight:650;color:var(--dsw-alias-label-primary)}
.kba-home .kba-jname,.kba-home .kba-jwhen{overflow-wrap:anywhere}
.kba-home .kba-jwhen{max-width:48%}
.kba-home .kba-jrow>svg{flex:none;color:var(--kybernos-accent)}
.kba-home .kba-btn{align-self:center;margin:0;min-height:36px}
.kba-home>.kba-card.kba-jrow{border:1px solid var(--dsw-alias-border-l1);flex-direction:row}
@media(max-width:600px){.kba-home .kba-btn{min-height:40px}}
.kba-home-empty{margin:0;padding:0 16px 14px;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kba-idea{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 16px;border-top:1px solid var(--dsw-alias-border-l1);min-width:0}
.kba-idea-main{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1 1 240px}
.kba-idea-t{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.kba-idea-s{font-size:12.5px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kba-idea-acts{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.kba-home .kba-idea-acts .kba-btn{margin:0}
.kba-home .kba-idea-more{align-self:flex-start;margin:0 16px 12px}
.kba-home-steps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;min-width:0}
.kba-home-step{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 16px;border-top:1px solid var(--dsw-alias-border-l1);min-width:0}
.kba-home-num{flex:none;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:10px;background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600}
.kba-home-steptxt{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 220px}
.kba-home-steptxt strong{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.kba-home-steptxt span{font-size:12.5px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kba-home-step .kba-btn{flex:none;margin:0}
.kba-idea-acts .kba-btn{height:auto;min-height:34px}
.kba-how-list{display:flex;flex-direction:column;gap:12px;min-width:0}
.kba-how-row{display:flex;align-items:flex-start;gap:12px;min-width:0}
.kba-how-txt{display:flex;flex-direction:column;gap:2px;min-width:0}
.kba-how-txt b{font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kba-how-txt span{font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kba-jcard{display:flex;flex-direction:column;padding:2px 0}
.kba-jrow{display:flex;align-items:center;justify-content:space-between;gap:12px;box-sizing:border-box;width:100%;min-height:52px;padding:8px 16px;border:0;border-top:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;text-align:start;cursor:pointer}
.kba-jrow:first-child{border-top:0}
.kba-jrow:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kba-jname{flex:1 1 auto;font-weight:600}
.kba-jwhen{flex:0 1 auto;min-width:0;max-width:60%;font-size:13px;color:var(--dsw-alias-label-secondary);text-align:end}
.kba-jwhen.fail{color:var(--dsw-alias-state-error-primary)}
.kba-card.kba-sugcard{border-style:dashed;border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-brand-primary) 4%,var(--dsw-alias-bg-layer-1))}
.kba-sugrow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 14px;align-items:center;padding:12px 16px;border-top:1px dashed var(--dsw-alias-border-l1)}
.kba-sugrow:first-child{border-top:0}
.kba-sugmain{min-width:0}
.kba-sugname{display:flex;align-items:center;gap:6px;font-weight:600;font-size:14px;min-width:0}
.kba-sugname .kb-ping{margin:0 8px 0 2px}
.kba-sugchip{font-size:11.5px;font-weight:600;padding:1px 8px;border-radius:99px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent);color:var(--dsw-alias-brand-primary);white-space:nowrap}
.kba-sugline{margin-top:3px;font-size:12.5px;line-height:1.45;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kba-suglab{display:inline-block;margin-inline-end:6px;font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-tertiary)}
.kba-sugdetail{grid-column:1/-1;margin-top:2px;padding:10px 14px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:4px;font-size:12.5px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.kba-sugdetail .kba-sugline{margin-top:0}
.kba-sugsteps{margin:0;padding-inline-start:20px;display:flex;flex-direction:column;gap:3px;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.kba-sugsafe{margin-top:4px;color:var(--dsw-alias-label-primary)}
.kba-suglink{align-self:flex-start;margin-top:2px;background:none;border:0;padding:0;cursor:pointer;font:inherit;font-size:12px;font-weight:600;color:var(--dsw-alias-label-link,var(--dsw-alias-label-primary));text-decoration:underline}
.kba-suglink:focus-visible,.kba-sugbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kba-sugacts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.kba-sugbtn{height:30px;padding:0 12px;font-size:12.5px;border-radius:9px}
@media (max-width:640px){.kba-sugrow{grid-template-columns:minmax(0,1fr)}.kba-sugacts{justify-content:flex-start}}
/* The certification gate and the initiative cards: the same geometry as the suggested card above (radius 16, 12px 16px rows, dashed-free
   solid border), tokens only — no colour is written here, so the dark theme follows the host's aliases. The fold is the sibling's 640 px. */
.kbgate{display:flex;flex-direction:column;gap:8px;padding:12px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-layer-1)}
.kbgate-header-block{margin:2px 0 4px}
.kbgate-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.kbgate-title{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);min-width:0}
.kbgate-status{font-size:11.5px;font-weight:600;padding:1px 9px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kbgate-status.ok{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.kbgate-status.warn{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}
.kbgate-status.bad{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.kbgate-badge{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:600;padding:1px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kbgate-badge.warn{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}
.kbgate-badge.bad{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.kbgate-badge.ok{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.kbgate-ladder{display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap}
.kbgate-step{font:inherit;font-size:11.5px;padding:2px 9px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.kbgate-step.done{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-brand-primary)}
.kbgate-step[aria-current='step']{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.kbgate-step[disabled]{cursor:default;opacity:.55}
.kbgate-btn{height:28px;padding:0 11px;font-size:12.5px;border-radius:12px}
.kbgate-hint{margin:0;font-size:12.5px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kbgate-fail{margin:0;font-size:12.5px;font-weight:600;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}
.kbgate-warn{margin:0;font-size:12.5px;color:var(--dsw-alias-state-warn-primary);overflow-wrap:anywhere}
.kbgate-body{display:flex;flex-direction:column;gap:8px;padding-top:4px;border-top:1px dashed var(--dsw-alias-border-l1)}
.kbgate-intro{margin:0;font-size:12.5px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kbgate-dim{font-size:11.5px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}
.kbgate-sub{margin-top:2px;font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kbgate-sub-t{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbgate-acts,.kbgate-decide{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.kbgate-findings,.kbgate-list{display:flex;flex-direction:column;gap:4px;margin:0;padding:0;list-style:none}
.kbgate-finding{display:flex;align-items:flex-start;gap:8px;padding:6px 10px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}
.kbgate-sev{font-size:11.5px;font-weight:600;white-space:nowrap;color:var(--dsw-alias-label-secondary)}
.kbgate-finding.blocker .kbgate-sev{color:var(--dsw-alias-state-error-primary)}
.kbgate-finding.warn .kbgate-sev{color:var(--dsw-alias-state-warn-primary)}
.kbgate-fmsg{flex:1;min-width:0;font-size:12.5px;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.kbgate-field{font-size:11.5px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}
.kbgate-trial{display:flex;flex-direction:column;gap:6px;padding:10px 12px;border-radius:12px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.kbgate-proof{display:flex;flex-direction:column;gap:6px;padding:10px 12px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-3)}
.kbgate-proof-h{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap}
.kbgate-proof[data-sideeffect='false']{border-color:var(--dsw-alias-state-error-primary)}
.kbgate-side{font-size:12.5px;font-weight:600}
.kbgate-side.ok{color:var(--dsw-alias-state-success-primary)}
.kbgate-side.bad{color:var(--dsw-alias-state-error-primary)}
.kbgate-side.idle{color:var(--dsw-alias-label-tertiary)}
.kbgate-tools{display:flex;flex-direction:column;gap:4px}
.kbgate-tool{display:flex;align-items:center;gap:8px;min-width:0}
.kbgate-tool-n{flex:1;min-width:0;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary)}
.kbgate-chip{font-size:11.5px;padding:1px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kbgate-chip.ok{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.kbgate-chip.warn{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}
.kbgate-chip.bad{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.kbgate-chips{display:flex;gap:4px;flex-wrap:wrap}
/* The initiative block is a .kba-card.kba-lcard shell, whose reset (padding:0;gap:0;display:block) is two classes strong: its own geometry
   has to be declared at the same weight, or the card loses its padding and its rows sit against the border (title clipped by the 16px corner). */
.kba-card.kbgate-init{display:flex;flex-direction:column;gap:8px;padding:12px 16px}
.kbgate-init-head{display:flex;align-items:center;gap:8px}
.kbgate-initcard{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 14px;align-items:center;padding:12px 16px;border-top:1px dashed var(--dsw-alias-border-l1)}
.kbgate-initmain{display:flex;flex-direction:column;gap:4px;min-width:0}
.kbgate-inittitle{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbgate-nextsum{font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kbgate-initacts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
@media (max-width:640px){.kbgate,.kba-card.kbgate-init{padding:10px 12px}.kbgate-initcard{grid-template-columns:minmax(0,1fr)}.kbgate-initacts{justify-content:flex-start}.kbgate-acts .kba-btn,.kbgate-initacts .kba-btn{flex:1 1 auto}.kbgate-inittitle{white-space:normal}}
.kbbd-emptycol{padding:14px 8px;text-align:center;font-size:12.5px;color:var(--dsw-alias-label-tertiary,#777)}
.kbbd-note{display:flex;gap:6px;align-items:flex-start;padding:6px 8px;font-size:12px;color:var(--dsw-alias-state-warn-primary,#b54708)}
.kbbd-note span{color:var(--dsw-alias-label-secondary,#555);min-width:0;overflow-wrap:anywhere}
.kbbd-foot{margin:0;font-size:12.5px;color:var(--dsw-alias-label-tertiary,#777);max-width:78ch}
.kbbd-calbar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between}
.kbbd-ctl{display:flex;align-items:center;flex-wrap:wrap;gap:8px;min-width:0}
.kbbd-caltitle{font-weight:600;font-size:15px;color:var(--dsw-alias-label-primary,#111)}
.kbbd-seg{display:inline-flex;padding:2px;border:1px solid var(--dsw-alias-border-l2,#dcdcdc);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff)}
.kbbd-seg button{border:0;background:transparent;padding:5px 10px;border-radius:8px;font:inherit;font-size:12.5px;cursor:pointer;color:var(--dsw-alias-label-secondary,#555)}
.kbbd-seg button[aria-pressed="true"]{background:var(--dsw-alias-interactive-bg-hover,#f0f0f0);color:var(--dsw-alias-label-primary,#111);font-weight:600}
.kbbd-week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px}
.kbbd-day{background:var(--dsw-alias-bg-base,#fff);border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:14px;padding:8px;min-height:190px;min-width:0}
.kbbd-day.today{border-color:var(--dsw-alias-state-business-primary,#175cd3)}
.kbbd-day h5{margin:0 0 8px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,#555);display:flex;gap:6px;align-items:baseline}
.kbbd-day h5 b{font-size:15px;color:var(--dsw-alias-label-primary,#111);font-variant-numeric:tabular-nums}
.kbbd-day.today h5 b{color:var(--dsw-alias-state-business-primary,#175cd3)}
.kbbd-evs{display:grid;gap:5px}
.kbbd-ev{position:relative;display:flex;flex-direction:column;gap:1px;align-items:flex-start;width:100%;text-align:start;padding-block:5px;padding-inline:7px 22px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,#dcdcdc);background:var(--dsw-alias-bg-layer-2,#f6f6f6);cursor:pointer;font:inherit;font-size:12px;line-height:1.3;min-width:0;color:var(--dsw-alias-label-primary,#111)}
.kbbd-ev:hover{background:var(--dsw-alias-interactive-bg-hover,#f0f0f0)}
.kbbd-ev.planned{border-style:dashed;background:transparent}
.kbbd-ev.failed{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#d92d20) 55%,transparent)}
.kbbd-ev.waiting{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#b54708) 55%,transparent)}
.kbbd-ev.sel{outline:2px solid var(--dsw-alias-state-business-primary,#175cd3);outline-offset:1px}
.kbbd-tm{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,#777);flex:none}
.kbbd-nm{min-width:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.kbbd-sgn{position:absolute;top:5px;inset-inline-end:6px;width:14px;display:inline-flex;justify-content:center;color:var(--dsw-alias-label-tertiary,#777)}
.kbbd-sgn.ok{color:var(--dsw-alias-state-success-primary,#067647)}
.kbbd-sgn.err{color:var(--dsw-alias-state-error-primary,#d92d20)}
.kbbd-sgn.warn{color:var(--dsw-alias-state-warn-primary,#b54708)}
.kbbd-pip{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-label-tertiary,#777);display:inline-block}
.kbbd-month{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
.kbbd-mh{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#777);padding:0 4px;overflow:hidden;text-overflow:ellipsis}
.kbbd-mc{display:block;text-align:start;background:var(--dsw-alias-bg-base,#fff);border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:10px;min-height:72px;padding:6px;font:inherit;font-size:12px;min-width:0;cursor:pointer;color:var(--dsw-alias-label-primary,#111)}
.kbbd-mc:hover{background:var(--dsw-alias-interactive-bg-hover,#f0f0f0)}
.kbbd-mc.out{opacity:.45}
.kbbd-mc.today{border-color:var(--dsw-alias-state-business-primary,#175cd3)}
.kbbd-mc b{font-variant-numeric:tabular-nums}
.kbbd-dots{display:flex;gap:4px;flex-wrap:wrap;margin-top:6px}
.kbbd-dots i,.kbbd-legend i{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-label-tertiary,#777);display:inline-block;flex:none}
.kbbd-dots i.ok,.kbbd-legend i.ok{background:var(--dsw-alias-state-success-primary,#067647)}
.kbbd-dots i.err,.kbbd-legend i.err{background:var(--dsw-alias-state-error-primary,#d92d20)}
.kbbd-dots i.warn,.kbbd-legend i.warn{background:var(--dsw-alias-state-warn-primary,#b54708)}
.kbbd-dots i.run,.kbbd-legend i.run{background:var(--dsw-alias-state-business-primary,#175cd3)}
.kbbd-dots i.planned,.kbbd-legend i.planned{background:transparent;border:1.5px solid var(--dsw-alias-label-tertiary,#777)}
.kbbd-legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-tertiary,#777)}
.kbbd-legend span{display:inline-flex;gap:6px;align-items:center}
.kbbd-detail{border:1px solid var(--dsw-alias-border-l2,#dcdcdc);border-radius:14px;background:var(--dsw-alias-bg-layer-2,#f6f6f6);padding:12px 14px;display:flex;flex-direction:column;gap:8px;min-width:0}
.kbbd-detail-head{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}
.kbbd-detail h4{margin:0;font-size:14px;color:var(--dsw-alias-label-primary,#111)}
.kbbd-detail .kbld-block{margin:0}
.kbbd-lt{position:absolute;top:22px;inset-inline-end:6px;width:14px;display:inline-flex;justify-content:center;color:var(--kbld-t)}
.kbbd-detail-row{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;font-size:12.5px;min-width:0}
.kbbd-detail-when{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary,#555)}
.kbbd-detail-why{flex:1 1 220px;min-width:0;color:var(--dsw-alias-label-tertiary,#777);overflow-wrap:anywhere}
.kbbd-detail-acts{display:flex;gap:6px;flex-wrap:wrap}
.kb6-tb-vbtn.lab{width:auto;padding:0 12px;gap:6px;font:inherit;font-size:12.5px}
.kb6-tb-vlab{white-space:nowrap}
@media (prefers-reduced-motion:reduce){.kbbd-pulse{animation:none}.kb-spin{animation:none;border-color:var(--dsw-alias-state-business-primary,#175cd3) var(--dsw-alias-state-business-primary,#175cd3) var(--dsw-alias-border-l2,#ccc) var(--dsw-alias-border-l2,#ccc)}.kb-ping::after{animation:none;transform:none;opacity:.5}}
@media (max-width:1000px){.kbbd-cols{grid-template-columns:repeat(2,minmax(0,1fr))}.kbbd-week{grid-template-columns:repeat(2,minmax(0,1fr))}.kbbd-day{min-height:0}}
@media (max-width:640px){
  .kbbd-cols,.kbbd-week{grid-template-columns:minmax(0,1fr)}
  .kbbd-month{gap:3px}.kbbd-mc{min-height:54px;padding:4px}
  .kb6-tb-vbtn.lab .kb6-tb-vlab{display:none}.kb6-tb-vbtn.lab{width:38px;padding:0}
}
@supports (container-type:inline-size){
  @container (max-width:900px){.kbbd-cols{grid-template-columns:repeat(2,minmax(0,1fr))}.kbbd-week{grid-template-columns:repeat(2,minmax(0,1fr))}.kbbd-day{min-height:0}}
  @container (max-width:560px){.kbbd-cols,.kbbd-week{grid-template-columns:minmax(0,1fr)}.kbbd-month{gap:3px}.kbbd-mc{min-height:54px;padding:4px}}
}
/* ── Accueil onboarding « première automation » (maquette 30/09)
   Port du mock validé (maquette-automation/) en matière DSH : titre centré,
   trois cartes-portes, CTA « Commencer » + note. Grille fluide et matière
   --dsw-alias-* pour rester correcte en sombre comme en clair. */
.kba-onboard{position:relative;display:flex;flex-direction:column;align-items:center;gap:10px;padding:26px 10px 8px}
.kba-onboard:not(:first-child){margin-top:2px}
.kba-ob-close{position:absolute;top:0;inset-inline-end:0;width:32px;height:32px;border:none;border-radius:10px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:14px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
.kba-ob-close:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kba-ob-title{margin:0;font-size:26px;line-height:1.25;font-weight:600;color:var(--dsw-alias-label-primary);text-align:center;max-width:30ch}
.kba-ob-sub{margin:0;font-size:14px;line-height:1.55;color:var(--dsw-alias-label-secondary);text-align:center;max-width:66ch}
.kba-ob-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(238px,1fr));gap:14px;width:100%;max-width:980px;margin-top:10px}
.kba-ob-card{display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:20px;border-radius:16px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);cursor:pointer;text-align:start;font:inherit;transition:border-color .15s ease,transform .15s ease,box-shadow .15s ease;min-width:0}
.kba-ob-card:hover{border-color:var(--dsw-alias-border-l2);transform:translateY(-2px);box-shadow:0 10px 24px rgba(0,0,0,.08)}
.kba-ob-icon{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:12px;background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary);flex:none}
.kba-ob-h{display:inline-flex;align-items:center;gap:8px;font-size:16px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kba-ob-beta{display:inline-flex;align-items:center;height:20px;padding:0 9px;border-radius:10px;background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:600;letter-spacing:.02em}
.kba-ob-p{margin:0;font-size:13.5px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.kba-ob-cta{display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;row-gap:6px;margin-top:14px}
.kba-ob-ctanote{font-size:12.5px;line-height:1.5;color:var(--dsw-alias-label-tertiary);max-width:52ch}
.kba-ob-badge{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:12px;background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary);flex:none}
.kba-ob-steps{list-style:none;margin:10px 0 0;padding:0;display:flex;flex-direction:column;gap:10px;width:100%;max-width:720px}
.kba-ob-step{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:14px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);text-align:start;min-width:0}
.kba-ob-num{flex:none;display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:11px;background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary);font-size:14px;font-weight:600}
.kba-ob-steptxt{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 220px}
.kba-ob-steptxt strong{font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.kba-ob-steptxt span{font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kba-ob-step .kba-btn{flex:none;margin:0}
.kba-ob-ctanote{text-align:center}
.kba-crumb{border:0;background:transparent;color:var(--dsw-alias-label-secondary);padding:0;font:inherit;font-size:13px;cursor:pointer}
.kba-crumb:hover{color:var(--dsw-alias-label-primary);text-decoration:underline}
/* détail */
.kba-versions{display:flex;flex-direction:column;align-items:flex-start;gap:14px;min-height:0;overflow:auto;padding:2px 2px 24px;color:var(--dsw-alias-label-primary)}
.kba-versions>*{flex:none;box-sizing:border-box;max-width:100%}
.kba-versions p,.kba-version small{margin:0;color:var(--dsw-alias-label-secondary);line-height:1.55}
.kba-versions select{font:inherit;background:var(--dsw-alias-bg-layer-1);color:inherit;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:8px}
.kba-proposal{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;width:100%}
.kba-proposal label{display:grid;gap:6px;min-width:0}
.kba-proposal :is(input,textarea){font:inherit;color:inherit;line-height:1.5;width:100%;min-width:0;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:9px;background:var(--dsw-alias-bg-layer-1);resize:vertical}
.kba-proposal .kba-rule-controls strong{width:100%;line-height:1.5}
.kba-version-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));gap:14px;width:100%}
.kba-version-grid .kba-version{display:flex;flex-direction:column;gap:8px;padding:16px;overflow-wrap:anywhere;min-width:0}
.kba-version pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;line-height:1.55}
@media(max-width:640px){
.kba-detail:has(.kba-versions){overflow-y:auto;overflow-x:hidden}
.kba-detail:has(.kba-versions)>*{flex:none}
.kba-detail .kba-body:has(.kba-versions){flex:0 0 auto;min-height:auto}
.kba-detail .kba-versions{overflow:visible}
.kba-detail .kba-versions :is(select,button){min-height:44px}
.kba-detail [data-kb="detail-tabs"].kba-sub:has([data-kb="tab-versions"]){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%;height:auto;max-height:none;box-sizing:border-box}.kba-detail [data-kb="detail-tabs"]>button{min-height:40px;justify-content:center}}
.kba-detail{display:flex;flex-direction:column;gap:12px;flex:1;min-height:0;box-sizing:border-box;padding:16px 28px 20px}
.kba-detail>.kba-sub{margin:0}
.kba-dhead{display:flex;align-items:center;gap:14px;flex-wrap:wrap;column-gap:10px}
.kba-dhead>.kba-toggle{margin-inline-start:6px}
.kba-dtitle{flex:1;min-width:220px}
.kba-dtitle h1{margin:0;font-size:18px;font-weight:700;color:var(--dsw-alias-label-primary)}
.kba-dmeta{font-size:12.5px;color:var(--dsw-alias-label-secondary);margin-top:3px}
.kba-btn{display:inline-flex;align-items:center;gap:7px;height:36px;padding:0 13px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;font-weight:400;cursor:pointer;white-space:nowrap}
.kba-btn:hover{border-color:var(--dsw-alias-border-l3)}
.kba-btn.pri{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}
.kba-btn:disabled{opacity:.45;cursor:default}
@media (max-width:600px){.kba-btn{height:auto;min-height:40px}}
.kba-tabver{font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.kba-body{flex:1;min-height:0;display:flex;flex-direction:column}
.kba-sesscroll{flex:1;min-height:0;overflow-y:auto;padding-bottom:16px}
.kba-sub{align-self:flex-start;display:inline-flex;align-items:center;gap:2px;padding:3px;margin:0 0 14px;border-radius:calc(var(--dsw-radius-md,12px)*11/12);background:var(--kb-soft);border:0;max-width:100%;overflow-x:auto;scrollbar-width:none}
.kba-sub::-webkit-scrollbar{display:none}
.kba-sub button{display:inline-flex;align-items:center;gap:8px;height:30px;border:0;border-radius:calc(var(--dsw-radius-md,12px)*2/3);padding:0 13px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:calc(var(--kb-fs)*14.5/15);font-weight:400;cursor:pointer;flex:none;white-space:nowrap}
.kba-sub button:hover{color:var(--dsw-alias-label-primary)}
.kba-sub button.on{background:var(--dsw-alias-bg-layer-1);color:color-mix(in srgb,var(--kybernos-accent,var(--dsw-alias-brand-primary)) 55%,var(--dsw-alias-label-primary));box-shadow:0 1px 3px rgba(20,20,19,.14)}
.kbtd{display:flex;flex-direction:column;gap:14px;min-width:0}
.kbtd-how{display:flex;align-items:center;gap:18px;flex-wrap:wrap;padding:12px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-2);font-size:13px}
.kbtd-hs{display:inline-flex;align-items:center;gap:8px;color:var(--dsw-alias-label-secondary)}
.kbtd-hn{width:22px;height:22px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary-inverted,#fff)}
.kbtd-bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:space-between}
.kbtd-chips{display:inline-flex;gap:8px;flex-wrap:wrap}
.kbtd-chip{border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:999px;padding:6px 14px;font:inherit;font-size:13px;cursor:pointer}
.kbtd-chip.on{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary-inverted,#fff);border-color:transparent}
.kbtd-search{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-radius:10px;padding:7px 12px;font:inherit;font-size:13px;min-width:200px}
.kbtd-gridcards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}
.kbtd-card{display:flex;flex-direction:column;gap:10px;padding:16px;border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:var(--dsw-alias-bg-layer-2);cursor:pointer;min-width:0}
.kbtd-card:hover,.kbtd-card:focus-visible{border-color:var(--dsw-alias-border-l3);outline:none}
.kbtd-ch{display:flex;align-items:center;gap:10px}
.kbtd-ch h3{margin:0;flex:1;min-width:0;font-size:15px;font-weight:600;line-height:1.25;overflow-wrap:anywhere}
.kbtd-ico{flex:none;width:38px;height:38px;border-radius:11px;display:inline-flex;align-items:center;justify-content:center;color:var(--kbtd-c);background:color-mix(in srgb,var(--kbtd-c) 16%,transparent)}
.kbtd-imp{opacity:0;transition:opacity .12s;height:28px;padding:0 12px;font-size:12px}
.kbtd-card:hover .kbtd-imp,.kbtd-card:focus-within .kbtd-imp{opacity:1}
@media (hover:none){.kbtd-imp{opacity:1}}
.kbtd-cd{margin:0;font-size:13px;line-height:1.45;color:var(--dsw-alias-label-secondary);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.kbtd-cm{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-tertiary)}
.kbtd-cf{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:auto}
.kbtd-tgs{display:inline-flex;gap:6px;flex-wrap:wrap}
.kbtd-tg{font-size:11.5px;padding:2px 9px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.kbtd-apps{display:inline-flex}
.kbtd-app{width:26px;height:26px;margin-left:-6px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);border:2px solid var(--dsw-alias-bg-layer-2);box-shadow:0 0 0 1px var(--dsw-alias-border-l2)}
.kbtd-apps .kbtd-app:first-child{margin-left:0}
.kbtd-app.logo{background:#fff}
.kbtd-app svg{width:66%;height:66%;display:block}
.kbtd-integ{padding:12px 16px}
.kbtd-appchips{display:flex;flex-wrap:wrap;gap:8px}
.kbtd-appchip{display:inline-flex;align-items:center;gap:8px;padding:4px 12px 4px 4px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;font-size:13px}
.kbtd-appchip .kbtd-app{margin-left:0;width:28px;height:28px;box-shadow:none;border:1px solid var(--dsw-alias-border-l1)}
.kbtd-detail{max-width:980px}
.kbtd-cover{position:relative;border-radius:18px;overflow:hidden;height:190px;background:#f3ecdd;border:1px solid var(--dsw-alias-border-l1)}
.kbtd-cover-svg{display:block;width:100%;height:100%}
.kbtd-ctag{position:absolute;left:14px;top:12px;font-size:11.5px;font-weight:600;padding:3px 10px;border-radius:999px;background:#fff9;color:#241f1a;backdrop-filter:blur(4px)}
.kbtd-dhead{display:flex;align-items:flex-start;gap:14px;flex-wrap:wrap}
.kbtd-dtitle{flex:1;min-width:240px}
.kbtd-dtitle h1{margin:0;font-size:22px;line-height:1.2}
.kbtd-dtitle p{margin:6px 0 0;color:var(--dsw-alias-label-secondary);font-size:14px;line-height:1.5}
.kbtd-meta{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.kbtd-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:start}
@media (max-width:900px){.kbtd-grid{grid-template-columns:1fr}}
.kbtd-sec{padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.kbtd-step{display:flex;align-items:flex-start;gap:10px;font-size:13px;line-height:1.45;border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px}
.kbtd-st{flex:1;min-width:0;overflow-wrap:anywhere}
.kbtd-sk{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.kbtd-q{display:flex;flex-direction:column;gap:2px;font-size:13px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px}
.kbtd-qo{color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:1.45}
.kbtd-ul{margin:0;padding-left:18px;font-size:13px;line-height:1.5;display:flex;flex-direction:column;gap:4px}
.kbcc{display:flex;flex-direction:column;gap:12px;min-width:0}
.kbcc-pages{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px;font-variant-numeric:tabular-nums}
.kbcc-pages .kba-btn:disabled{opacity:.55;cursor:default}
@media(max-width:480px){.kbcc-pages .kba-btn{min-height:44px}}
.kbcc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,350px),1fr));gap:14px}
.kbcc-card{display:flex;flex-direction:column;gap:12px;padding:14px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:calc(var(--dsw-radius-md,12px)*4/3);background:var(--dsw-alias-bg-layer-1);cursor:pointer;min-width:0}
.kbcc-card:hover,.kbcc-card:focus-visible{border-color:var(--kybernos-accent,var(--dsw-alias-brand-primary));outline:none}
.kbcc-card:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#3b82f6));outline-offset:2px}
.kbcc-card.attn{border-color:var(--dsw-alias-state-warn-primary)}
.kbcc-card.off .kbcc-title b{color:var(--dsw-alias-label-secondary)}
.kbcc-head{display:flex;align-items:center;gap:13px}
.kbcc-head .kba-trigger-icon{width:42px;height:42px;border-radius:calc(var(--dsw-radius-md,12px)*1.15);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 13%,var(--dsw-alias-bg-layer-1))}
.kbcc-head .kba-trigger-icon svg{width:20px;height:20px}
.kbcc-title{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.kbcc-title b{font-size:calc(var(--kb-fs)*16/15);font-weight:600;line-height:1.25;overflow-wrap:anywhere}
.kbcc-title span{font-size:calc(var(--kb-fs)*13/15);color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbcc-badges{display:flex;gap:6px;flex-wrap:wrap}
.kbcc-badge{font-size:calc(var(--kb-fs)*12.5/15);font-weight:600;padding:2px 9px;border-radius:calc(var(--dsw-radius-md,12px)*2/3);border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.kbcc-badge.warn{border-color:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-state-warn-primary)}
.kbcc-figs{display:grid;grid-template-columns:repeat(4,auto);justify-content:space-between;gap:8px 10px}
.kbcc-fig{display:flex;flex-direction:column;gap:2px;min-width:0}
.kbcc-fk{font-size:calc(var(--kb-fs)*12.5/15);color:var(--dsw-alias-label-tertiary)}
.kbcc-fv{font-size:calc(var(--kb-fs)*14.5/15);font-weight:600;overflow-wrap:anywhere}
.kbcc-fig.bad .kbcc-fv{color:var(--dsw-alias-state-error-primary)}
.kbcc-tools{display:flex;align-items:center;gap:10px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:10px;min-width:0}
.kbcc-tl{display:inline-flex;gap:6px;flex-wrap:wrap}
.kbcc-tool{display:inline-flex;align-items:center;gap:5px;font-size:calc(var(--kb-fs)*12.5/15);padding:2px 8px;border-radius:calc(var(--dsw-radius-md,12px)*2/3);border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary)}
.kbcc-tool i{font-style:normal;font-family:ui-monospace,Menlo,monospace;font-size:10.5px;color:var(--dsw-alias-label-tertiary)}
@media (max-width:600px){.kbcc-figs{grid-template-columns:repeat(2,minmax(0,1fr))}}
.kbrn-badtxt{color:var(--dsw-alias-state-error-primary);font-size:12px}
.kbrn-xp{display:flex;flex-direction:column;gap:12px;min-width:0}
.kbrn-sess{display:grid;grid-template-columns:240px minmax(0,1fr);gap:16px;align-items:start}
@media (max-width:1000px){.kbrn-sess{grid-template-columns:minmax(0,1fr)}}
.kbrn-runs{border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-2);position:sticky;top:0;max-height:min(640px,calc(100vh - 240px));overflow-y:auto}
.kbrn-run{display:flex;flex-direction:column;gap:2px;width:100%;text-align:start;border:0;border-bottom:1px solid var(--dsw-alias-border-l1);background:transparent;color:inherit;font:inherit;padding:11px 14px;cursor:pointer}
.kbrn-run:last-child{border-bottom:0}
.kbrn-run:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kbrn-run.on{background:var(--dsw-alias-interactive-bg-active,rgba(0,0,0,.06));box-shadow:inset 3px 0 0 var(--dsw-alias-label-primary)}
.kbrn-ra{display:flex;align-items:center;gap:8px;font-weight:600;font-size:13px}
.kbrn-rb{font-size:12px;color:var(--dsw-alias-label-tertiary)}
.kbrn-rb.bad{color:var(--dsw-alias-state-error-primary)}
.kbrn-more{color:var(--dsw-alias-label-tertiary);font-size:13px}
.kbrn-dot{width:8px;height:8px;border-radius:50%;flex:none;background:var(--dsw-alias-state-idle-primary)}
.kbrn-dot.ok{background:var(--dsw-alias-state-success-primary)}
.kbrn-dot.bad{background:var(--dsw-alias-state-error-primary)}
.kbrn-xph{display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap;justify-content:space-between}
.kbrn-xpt{flex:1;min-width:240px}
.kbrn-xpt h3{margin:0;font-size:16px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kbrn-badge{display:inline-flex;align-items:center;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:500;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.kbrn-badge.ok{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 16%,transparent);color:var(--dsw-alias-state-success-primary)}
.kbrn-badge.bad{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 16%,transparent);color:var(--dsw-alias-state-error-primary)}
.kbrn-meta{display:flex;flex-wrap:wrap;gap:3px 14px;margin-top:4px;font-size:13px;color:var(--dsw-alias-label-tertiary)}
.kbrn-stage{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
.kbrn-stage.insp{grid-template-columns:minmax(0,1fr) 340px}
@media (max-width:1200px){.kbrn-stage.insp{grid-template-columns:minmax(0,1fr)}}
.kbrn-insp{border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-2);min-width:0;position:sticky;top:0;max-height:calc(100vh - 240px);overflow-y:auto}
.kbrn-ih{display:flex;gap:10px;align-items:flex-start;padding:14px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.kbrn-it{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.kbrn-it b{font-size:14px;line-height:1.3;overflow-wrap:anywhere}
.kbrn-it small{font-size:12px;color:var(--dsw-alias-label-tertiary)}
.kbrn-is{padding:12px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);display:flex;flex-direction:column;gap:6px}
.kbrn-is:last-child{border-bottom:0}
.kbrn-ik{font-size:12px;color:var(--dsw-alias-label-tertiary)}
.kbrn-p{margin:0;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kbrn-dim{font-size:12px;color:var(--dsw-alias-label-tertiary);line-height:1.5}
.kbrn-io{display:flex;flex-direction:column;gap:6px}
.kbrn-insp .kbrn-k{min-width:78px}
.kbrn-insp .kbrn-v{flex:1 1 140px;overflow-wrap:anywhere}
.kbrn-lnk{align-self:flex-start;border:0;background:none;padding:0;font:inherit;font-size:12px;color:var(--dsw-alias-label-tertiary);text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.cc-conn{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 45%,var(--dsw-alias-state-success-primary))}
.kbrn-xerr{color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 72%,var(--dsw-alias-label-primary));font-size:13px;border:1px solid var(--dsw-alias-state-error-primary);border-radius:10px;padding:8px 12px}
.kbrn-pre{margin:0;padding:12px 14px;font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:220px;overflow:auto;color:var(--dsw-alias-label-secondary)}
.kbrn-card{padding:12px 16px;display:flex;flex-direction:column;gap:8px;margin:0;font-size:13px}
.kbrn-kv{display:flex;gap:12px;flex-wrap:wrap;font-size:13px}
.kbrn-k{min-width:120px;color:var(--dsw-alias-label-tertiary);font-size:12px;padding-top:1px}
.kbrn-v{flex:1 1 260px;min-width:0}
.kbrn-mono{font-family:var(--ds-font-family-code,ui-monospace,monospace)}
.kbrn-step{display:flex;align-items:center;gap:10px;font-size:13px;padding:6px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.kbrn-sl{flex:1;min-width:0;overflow-wrap:anywhere}
.kbrn-lesson{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:13px}
.kba-hookrow{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.kba-hookurl{overflow-wrap:anywhere;word-break:break-all;font-size:12px}
.cc-hook{background:var(--dsw-alias-state-warn-primary)}
.kba-nc-sec .v.dim{color:var(--dsw-alias-label-tertiary)}
.kbrn-main{display:flex;flex-direction:column;gap:12px;min-width:0}
.kbrn-about{display:flex;flex-direction:column;gap:12px}
.kbrn-strip{display:flex;gap:6px 18px;flex-wrap:wrap;font-size:13px;color:var(--dsw-alias-label-secondary);margin:0 0 12px}
.kbrn-strip b{color:var(--dsw-alias-label-primary);font-weight:600}
.kbrn-strip .bad b{color:var(--dsw-alias-state-error-primary)}
.kba-uses{display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;font-size:13px}
.kba-ug{display:inline-flex;flex-wrap:wrap;gap:6px;align-items:center}
.kba-ug.dim{color:var(--dsw-alias-label-tertiary)}
.kba-uk{display:inline-flex;align-items:center;gap:5px;color:var(--dsw-alias-label-tertiary);font-size:12px}
.kba-use{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:12px;line-height:1.3}
.kba-use i,.kba-appuse i{font-style:normal;color:var(--dsw-alias-label-tertiary)}
.kba-appuse{padding:2px 9px 2px 3px;font-size:12px}
.kba-appuse .kbtd-app{width:20px;height:20px;font-size:10px}
.kba-urow{display:flex;flex-direction:column;gap:1px;font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:4px}
.kba-urow b{font-weight:500;color:var(--dsw-alias-label-tertiary);font-size:11px}
.kba-hint{font-size:12.5px;color:var(--dsw-alias-label-tertiary);margin-top:10px}
/* workflow : Text / Flow / Code */
.kba-sheet{display:flex;flex-direction:column;gap:12px;min-width:0;flex:1;min-height:0;overflow-y:auto;padding-bottom:4px;container-name:kbsheet;container-type:inline-size}
.kba-sheet>*{flex:none}
.kba-sheet-grid{display:grid;grid-template-columns:minmax(0,1fr);grid-auto-flow:row dense;gap:12px}
.kba-sheet-grid>[data-kb='sheet-card-uses']{grid-column:1/-1}
.kba-sheet-grid>.kba-sheet-card.wide{grid-column:1/-1}
.kba-sheet-where{margin-top:8px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1)}
.kba-sheet-where .kbwr{padding:0;font-size:13px}
@container kbsheet (min-width:640px){.kba-sheet-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container kbsheet (min-width:1040px){.kba-sheet-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
.kba-card.kba-sheet-card{padding:12px 16px;display:flex;flex-direction:column;gap:4px;min-width:0}
.kba-sheet-ch{display:flex;align-items:center;gap:8px;min-height:28px;font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kba-sheet-hint{font-weight:400;font-size:12px;color:var(--dsw-alias-label-secondary)}
.kba-sk{display:grid;grid-template-columns:112px minmax(0,1fr);gap:10px;align-items:center;padding:5px 0;border-top:1px solid var(--dsw-alias-border-l1);font-size:13px}
.kba-sk.first{border-top:0}
.kba-sk-k{color:var(--dsw-alias-label-secondary)}
.kba-sk-v{min-width:0;display:flex;flex-wrap:wrap;gap:6px;align-items:center;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.kba-sk-v small{font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.kba-sheet-prompt{margin:0;font:inherit;font-size:13px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary)}
.kba-sheet-prompt.full{max-height:360px;overflow:auto}
.kba-sheet-more{align-self:flex-start;border:0;background:transparent;padding:2px 0;font:inherit;font-size:12.5px;color:var(--dsw-alias-brand-primary);cursor:pointer}
.kba-sheet-more:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;border-radius:4px}
.kba-sheet-note{font-size:12px;color:var(--dsw-alias-label-secondary)}
.kba-sheet-bigrow{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;padding:4px 0 2px}
.kba-sheet-big{font-size:26px;font-weight:600;letter-spacing:-.01em;color:var(--dsw-alias-label-primary)}
.kba-sheet-runs{display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.kba-sheet-bars{display:inline-flex;align-items:flex-end;gap:3px;height:22px}
.kba-sheet-bars i{display:block;width:8px;height:100%;border-radius:2px;background:var(--dsw-alias-state-success-primary)}
.kba-sheet-bars i.bad{background:var(--dsw-alias-state-error-primary)}
.kba-sheet-fold{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:6px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;font-size:13px;color:var(--dsw-alias-label-primary)}
.kba-sheet-fold .kba-sheet-note{order:5;flex:0 0 100%}
.kba-sheet .kba-btn{height:28px;padding:0 10px;font-size:12.5px}
.kba-autoset{display:flex;flex-direction:column;gap:14px;min-width:0;padding-bottom:24px;overflow-y:auto}
.kba-autoset .kba-sheet-card{padding:12px 0;gap:0}
.kba-autoset .kba-sheet-ch{padding:0 16px 6px}
.kba-autoset-rows{display:flex;flex-direction:column}
.kba-autoset-row{display:flex;align-items:center;gap:10px 12px;flex-wrap:wrap;padding:10px 16px;border-top:1px solid var(--dsw-alias-border-l1);min-width:0}
.kba-autoset-k{flex:0 0 120px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kba-autoset-v{flex:1 1 180px;min-width:0;font-size:13.5px;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.kba-autoset-body{padding:4px 16px 12px;min-width:0}
.kba-autoset-acts{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 16px 4px}
.kba-autoset .kba-btn{height:auto;min-height:34px}
.kba-autoset .kba-danger{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,var(--dsw-alias-border-l1))}
.kba-autoset .kba-versions{padding:2px 16px 8px}
@media(max-width:600px){.kba-home-step,.kba-ob-step{align-items:flex-start}.kba-home-step .kba-btn,.kba-ob-step .kba-btn{width:100%}.kba-autoset-k{flex-basis:100%}}
.kba-flowwrap{flex:1;min-height:0;display:flex;flex-direction:column;gap:10px;overflow-y:auto}
.kba-flowwrap>.kba-flowrow{flex:1 0 auto}
.kba-more{position:relative;display:inline-flex}
.kba-morebtn{padding:0 9px}
.kba-dmenu{position:absolute;inset-inline-end:0;top:calc(100% + 6px);z-index:30;min-width:200px;padding:6px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.25))}
.kba-dmenu hr{border:0;border-top:1px solid var(--dsw-alias-border-l1);margin:5px 0}
.kba-dmi{display:flex;gap:9px;align-items:center;width:100%;border:0;background:transparent;text-align:start;padding:8px 10px;border-radius:8px;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);cursor:pointer}
.kba-dmi:hover{background:var(--dsw-alias-bg-layer-2)}
.kba-dmi.danger{color:var(--dsw-alias-state-error-primary)}
.kba-dirty{display:flex;align-items:center;gap:12px;padding:9px 13px;border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 9%,transparent);border:1px solid var(--dsw-alias-state-warn-primary);font-size:13px;flex-wrap:wrap;color:var(--dsw-alias-label-primary)}
.kba-textarea{flex:1 1 auto;min-height:120px;resize:none;padding:16px 18px;border-radius:12px;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13.5px;line-height:1.65;outline:none}
.kba-textarea:focus{border-color:var(--dsw-alias-border-l3)}
.kba-derived{display:flex;align-items:center;gap:10px;padding:7px 12px;border-radius:10px;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);font-size:12.5px;color:var(--dsw-alias-label-tertiary);flex:none}
.kba-cc{width:24px;height:24px;border-radius:7px;display:flex;align-items:center;justify-content:center;flex:none;font-family:ui-monospace,Menlo,monospace;font-size:10.5px;font-weight:600;color:var(--dsw-alias-label-primary-inverted,var(--dsw-alias-label-primary))}
.cc-trg{background:var(--dsw-alias-state-warn-primary)}.cc-log{background:var(--dsw-alias-label-primary-bluish,var(--dsw-alias-state-business-primary))}.cc-ai{background:var(--dsw-alias-state-business-primary)}.cc-act{background:var(--dsw-alias-state-success-primary)}.cc-hum{background:var(--dsw-alias-state-error-primary)}.cc-gry{background:var(--dsw-alias-state-idle-primary)}
.kba-nodecard{flex:none;align-self:flex-start;width:320px;padding:12px;border-radius:12px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);box-shadow:var(--dsw-elevation-prominent,0 10px 28px rgba(0,0,0,.18));display:flex;flex-direction:column;gap:5px}
.kba-nodecard .t{font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kba-nodecard .s{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.45}
.kba-flowrow{display:flex;gap:12px;flex:1;min-height:0;align-items:stretch}
.kba-flowrow .kbfc{flex:1;min-width:0}
.kba-nodecard{gap:8px}
@media (max-width:900px){.kba-flowrow{flex-direction:column}.kba-nodecard{width:auto;align-self:stretch}}
.kba-nc-head{display:flex;align-items:center;gap:8px}
.kba-nc-guard{font-size:10.5px;font-weight:600;padding:1px 7px;border-radius:8px;border:1px solid var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-state-warn-primary)}
.kba-nc-x{border:0;background:transparent;cursor:pointer;color:var(--dsw-alias-label-secondary);font:inherit;padding:2px 4px}
.kba-nc-sec{display:flex;flex-direction:column;gap:3px;font-size:12px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px}
.kba-nc-sec .k{font-size:10.5px;color:var(--dsw-alias-label-tertiary)}
.kba-nc-sec .v{color:var(--dsw-alias-label-primary);line-height:1.45;overflow-wrap:anywhere;white-space:pre-wrap}
.kba-nc-code{font-family:ui-monospace,Menlo,monospace;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.kba-nc-foot{display:flex;gap:8px}
.kba-code{flex:1;min-height:0;overflow:auto;padding:13px 0;border-radius:12px;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1)}
.kba-codein{font-family:ui-monospace,Menlo,monospace;font-size:12.5px;line-height:19px;white-space:pre;padding-right:18px}
.kba-ln{display:flex}
.kba-ln i{font-style:normal;width:38px;text-align:right;padding-right:13px;color:var(--dsw-alias-label-tertiary);flex:none;opacity:.7}
.kba-ln.cm span{color:var(--dsw-alias-label-tertiary)}
.kb8-search input{flex:1;min-width:0;border:0;background:none;font-size:14px;color:var(--dsw-alias-label-primary);outline:none}
/* .kb8-primary : défini avec .kba-new-btn plus haut (bouton primaire unifié) */
.kb8-newmenu-wrap{position:relative;display:inline-flex}
.kb8-newmenu{position:absolute;right:0;top:calc(100% + 8px);z-index:50;width:340px;max-width:92vw;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:16px;padding:8px;display:flex;flex-direction:column;gap:2px;box-shadow:0 16px 40px rgba(0,0,0,.4)}
.kb8-newmenu-item{display:flex;align-items:flex-start;gap:12px;width:100%;padding:12px 12px;border:none;background:transparent;border-radius:11px;color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer;text-align:left}
.kb8-newmenu-item:hover{background:var(--dsw-alias-bg-layer-2)}
.kb8-newmenu-item.soon{cursor:not-allowed}
.kb8-newmenu-item.soon:hover{background:transparent}
.kb8-soon{margin-left:auto;flex:0 0 auto;font-family:ui-monospace,monospace;font-size:10px;letter-spacing:.06em;border-radius:999px;padding:3px 8px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary)}
.kb8-tabs{display:flex;flex-wrap:wrap;gap:8px}
.kb8-kaby{display:flex;align-items:center;gap:14px;padding:14px 18px;border-radius:16px;border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,var(--dsw-alias-bg-layer-1));cursor:pointer;margin-bottom:14px}
.kb8-kaby:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,var(--dsw-alias-bg-layer-1))}
.kb8-kaby:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kb8-kaby-face{flex:none;width:48px;height:48px;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;overflow:hidden}
.kb8-kaby-face svg{width:48px;height:48px}
.kb8-kaby-face-lg,.kb8-kaby-face-lg svg{width:44px;height:44px}
.kb8-kaby-face-x{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base,#fff)}
.kb8-kaby-txt{display:flex;flex-direction:column;gap:3px;flex:1;min-width:0}
.kb8-kaby-l1{display:flex;align-items:center;gap:8px;min-width:0}
.kb8-kaby-chip{font-size:12px;padding:2px 8px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.kb8-kaby-lock{display:inline-flex;color:var(--dsw-alias-label-tertiary)}
.kb8-kaby-go{display:inline-flex;align-items:center;gap:4px;font-size:13px;color:var(--dsw-alias-label-secondary);flex:none}
@media (max-width: 760px){.kb8-kaby-go{font-size:0}}
.kb8-te{display:grid;grid-template-columns:200px minmax(0,1fr);gap:20px;align-items:start}
.kb8-te-pane{min-width:0;display:flex;flex-direction:column;gap:14px}
.kb8-snav{position:sticky;top:0;display:flex;flex-direction:column;gap:14px;padding:4px 0}
.kb8-wfe{display:flex;flex-direction:column;gap:12px}
.kb8-wfe-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kb8-wfe-seg{display:inline-flex;flex-wrap:wrap;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;overflow:hidden}
.kb8-wfe-seg button{border:0;background:none;color:var(--dsw-alias-label-secondary);font-size:12.5px;padding:5px 10px;cursor:pointer;font-family:inherit}
.kb8-wfe-seg button+button{border-left:1px solid var(--dsw-alias-border-l1)}
.kb8-wfe-seg button.on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}
.kb8-wfe-cols{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:14px;align-items:start}
.kb8-wfe-form,.kb8-wfe-side{display:flex;flex-direction:column;gap:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:12px}
.kb8-wfe-head{display:flex;align-items:center;gap:6px}
.kb8-wfe-row{display:grid;grid-template-columns:90px minmax(0,1fr);gap:10px;align-items:center}
.kb8-wfe-k{font-size:12.5px;color:var(--dsw-alias-label-tertiary)}
.kb8-wfe-v{min-width:0}
.kb8-wfe-in{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:6px 8px;background:transparent;color:var(--dsw-alias-label-primary);font-size:13px;font-family:inherit}
.kb8-wfe-num{width:72px}
.kb8-wfe-inl{display:inline-flex;align-items:center;gap:8px}
.kb8-wfe-foot{display:flex;justify-content:flex-end}
.kb8-wfe-del{color:var(--dsw-alias-state-error-primary)}
.kb8-wfe-lint{display:flex;gap:6px;align-items:flex-start;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kb8-wfe-lint.bad{color:var(--dsw-alias-state-error-primary)}
.kb8-wfe-lint.warn{color:var(--dsw-alias-state-warn-primary)}
.kb8-wfe-lint svg{flex:none;margin-top:2px}
.kb8-wfe-read{margin:0;white-space:pre-wrap;font-family:var(--dsw-font-markdown-code-font-family);font-size:12px;color:var(--dsw-alias-label-secondary);max-height:260px;overflow:auto}
.kb8-wfe-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kb8-wfe-err{color:var(--dsw-alias-state-error-primary)}
.kb8-idt{display:grid!important;grid-template-columns:minmax(0,1fr) 290px;gap:16px;align-items:start}
@media (max-width: 980px){.kb8-idt{grid-template-columns:minmax(0,1fr)}}
.kb8-idt-main{display:flex;flex-direction:column;gap:14px;min-width:0}
.kb8-idt-h{display:flex;flex-direction:column;gap:3px}
.kb8-idt-h strong{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kb8-idt-h span{font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kb8-idt-mission{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:9px 11px;font-size:13.5px;line-height:1.5;color:var(--dsw-alias-label-primary);white-space:pre-wrap}
.kb8-idt-look{display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.kb8-idt-lookc{display:flex;flex-direction:column;gap:8px;align-items:flex-start;min-width:0}
.kb8-idt-side{position:sticky;top:12px;display:flex;flex-direction:column;gap:8px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:16px}
.kb8-idt-cap{font-size:13px;color:var(--dsw-alias-label-secondary)}
.kb8-idt-lab{font-size:11.5px;color:var(--dsw-alias-label-tertiary);margin-top:6px}
.kb8-idt-row{display:flex;align-items:center;gap:10px;min-width:0}
.kb8-idt-rowt{display:flex;flex-direction:column;min-width:0}
.kb8-idt-rowt strong{font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb8-idt-rowt span{font-size:12px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb8-idt-start{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:10px}
.kb8-idt-conv{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:10px}
.kb8-idt-convh{display:flex;align-items:center;gap:8px;font-size:13.5px}
.kb8-idt-bub{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-3));border-radius:10px;padding:8px 10px;font-size:12.5px;line-height:1.45;color:var(--dsw-alias-label-primary)}
.kb8-idt-wid{height:64px;border-radius:10px;background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-3));display:flex;align-items:center;justify-content:flex-end;padding:0 12px}
.kb8-idt-fab>*{border-radius:50%!important;box-shadow:0 2px 8px rgba(0,0,0,.18)}
.kb8-chips-sm .kb8-chip{padding:3px 11px;font-size:12.5px;min-height:0;height:auto}
.kb8-te.kb8-te-solo{grid-template-columns:minmax(0,1fr)!important}
.kb8-te.kb8-te-solo>.kb8-te-pane{padding-left:0}
.kbm-v-page{display:block}
.kbm-rpage{display:flex;flex-direction:column;gap:0}
.kbm-rpage-te{margin-top:0}
.kbm-rpage-pic{position:relative;width:44px;height:44px;border-radius:12px;overflow:hidden;flex:none;background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-3));display:inline-flex;align-items:center;justify-content:center;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kbm-rpage-pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.kbm-rpage-main{display:flex;flex-direction:column;gap:14px;min-width:0;padding-left:28px}
.kbm-rpage-main .kbm-editor,.kbm-rpage-main>div>div{border-top:0!important;padding-top:0!important}
.kbm-rpage-card{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:16px 18px;display:flex;flex-direction:column;gap:12px}
.kbm-rpage-ct{display:flex;flex-direction:column;gap:3px}
.kbm-rpage-cols{display:grid;grid-template-columns:minmax(0,1fr) 290px;gap:16px;align-items:start}
@media (max-width: 980px){.kbm-rpage-cols{grid-template-columns:minmax(0,1fr)}}
.kbm-rpage-col{display:flex;flex-direction:column;gap:14px;min-width:0}
.kbm-rpage-col .kbm-rpage-card .kbm-rpage-card{border:0;padding:0}
.kbm-rpage-lab{font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kbm-rpage-val{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:9px 11px;font-size:14px;color:var(--dsw-alias-label-primary)}
.kbm-rpage-card[data-sec=models]{order:-1}
.kbm-rpage-ct strong{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbm-rpage-ct span{font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kb8-te-pane{position:relative}
.kb8-chip.kb8-chip-dark{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-label-primary)}
.kb8-wfl-state{font-size:11.5px;font-weight:600;padding:2px 8px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kb8-wfl-state.on{color:var(--dsw-alias-state-success-primary,#2e7d32)}
.kb8-wfl-err{font-size:12.5px;color:var(--dsw-alias-state-error-primary);word-break:break-word}
.kb8-wfl-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kb8-wfl-name{height:36px;min-width:220px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:0 12px;font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary);outline:none}
.kb8-wfl-name:focus{border-color:var(--dsw-alias-label-secondary)}
.kb8-wfe-v5{gap:14px}
.kb8-wfe-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kb8-wfe-title{font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kb8-wfe-file{font-size:12.5px;color:var(--dsw-alias-label-tertiary)}
.kb8-wfe-cfg{display:flex;flex-direction:column;gap:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:14px 16px}
.kb8-wfe-cfg .kb8-wfe-row{grid-template-columns:110px minmax(0,1fr)}
.kb8-wfe-wrap{flex-wrap:wrap}
.kb8-wfe-canvas{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;overflow:hidden;display:flex;flex-direction:column}
.kb8-wfe-canvas>*,.kb8-wfe-canvas .kbtf{border:0!important;border-radius:0!important}
.kb8-wfe-v5 .kb8-wfe-cols{grid-template-columns:minmax(0,1.5fr) minmax(0,1fr)}
.kb8-wfe-main{display:flex;flex-direction:column;gap:12px;min-width:0}
.kb8-wfe-hint{margin:4px 0;font-size:14px;color:var(--dsw-alias-label-primary)}
.kb8-wfe-v5 .kb8-wfe-form{padding:16px}
.kb8-wfe-v5 .kb8-wfe-side{padding:14px 16px}
.kb8-wfe-raw{border-radius:10px;background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-3));padding:10px 14px}
.kb8-wfe-raw>summary{cursor:pointer;font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kb8-wfe-raw[open]>summary{margin-bottom:10px}
.kb8-wfe-v5 .kb8-wfe-form .kb8-chip{height:auto;min-height:0;padding:3px 11px;font-size:12.5px;border-radius:999px}
.kb8-wfe-v5 .kb8-wfe-head .kb8-chip{padding:3px 8px}
.kb8-wfe-v5 .kb8-wfe-top .kb8-chip{padding:5px 12px;font-size:13px}
.kb8-wfe-soon{display:inline-flex;align-items:center;gap:4px;cursor:default}
.kb8-wfe-sticky{position:sticky;bottom:0;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:10px 14px;z-index:2}
.kb8-wfe-seg,.kb8-sp-seg{display:inline-flex;flex-wrap:wrap;border:0;border-radius:10px;padding:2px;gap:2px;background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-3))}
.kb8-wfe-seg button,.kb8-sp-seg button{border:1px solid transparent!important;border-radius:8px;background:none;padding:4px 10px}
.kb8-wfe-seg button.on,.kb8-sp-seg button.on{background:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-border-l1)!important;color:var(--dsw-alias-label-primary);font-weight:600}
@media (max-width:760px){.kb8-wfe-cols{grid-template-columns:minmax(0,1fr)}.kb8-wfe-row{grid-template-columns:minmax(0,1fr);gap:4px}}
.kb8-msg{display:flex;flex-direction:column;gap:12px}
.kb8-msg-list{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;overflow:hidden}
.kb8-msg-it{display:flex;align-items:center;gap:12px;padding:10px 12px}
.kb8-msg-it+.kb8-msg-it{border-top:1px solid var(--dsw-alias-border-l1)}
.kb8-msg-ic{width:32px;height:32px;flex:none;border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);display:inline-flex;align-items:center;justify-content:center}
.kb8-msg-tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.kb8-msg-tx strong{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb8-msg-cb{width:22px;height:22px;flex:none;border:1.5px solid var(--dsw-alias-border-l2,var(--dsw-alias-border-l1));border-radius:6px;background:none;color:var(--dsw-alias-bg-layer-1);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
.kb8-msg-cb.on{background:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-primary)}
.kb8-msg-cb:disabled{cursor:default;opacity:.6}
.kb8-msg-empty{font-size:13px;color:var(--dsw-alias-label-secondary);border:1px dashed var(--dsw-alias-border-l1);border-radius:12px;padding:14px}
.kb8-msg-err{font-size:12.5px;color:var(--dsw-alias-state-error-primary)}
.kb8-msg-foot{margin:0}
.kb8-kaby-note{display:flex;flex-direction:column;align-items:flex-start;gap:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:14px 16px}
.kb8-kaby-note p{margin:0;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary);max-width:640px}
.kb8-kaby-parts{display:flex;flex-direction:column;gap:16px}
.kb8-kaby-ins{display:flex;flex-direction:column;min-width:0}
.kbm-pe-custom{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;font-size:13px;line-height:1.45;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);margin-bottom:12px}
.kbm-pe-custom svg{flex:none}
.kbm-pe-custom-t{flex:1 1 220px;min-width:0;overflow-wrap:anywhere}
.kbm-pe-custom-t strong{color:var(--dsw-alias-label-primary);font-weight:600}
.kbm-root .kbm-pe-custom .kbm-lnk{flex:none;white-space:nowrap;color:var(--dsw-alias-label-primary)}
@media (max-width:600px){.kbm-pe-custom{flex-wrap:wrap}.kbm-pe-custom .kbm-lnk{margin-inline-start:24px}}
.kb8-ov{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.kb8-ov-lead{grid-column:1/-1}
.kb8-ov-tile{display:flex;flex-direction:column;gap:10px;align-items:stretch;text-align:left;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:14px;background:none;font:inherit;color:inherit;cursor:pointer;min-height:84px}
.kb8-ov-tile:hover{border-color:var(--dsw-alias-border-l2,var(--dsw-alias-label-tertiary))}
.kb8-ov-tile.wide{grid-column:1/-1}
.kb8-ov-h{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kb8-ov-h span{flex:1}
.kb8-ov-v{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:14px;font-weight:600}
.kb8-ov.kb8-ov-2{grid-template-columns:repeat(2,minmax(0,1fr))}
@media (max-width: 760px){.kb8-ov.kb8-ov-2{grid-template-columns:minmax(0,1fr)}}
.kb8-ov-faces{display:inline-flex;align-items:center}
.kb8-ov-face{position:relative;width:28px;height:28px;border-radius:50%;overflow:hidden;margin-right:-6px;border:2px solid var(--dsw-alias-bg-layer-1);background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-3));display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kb8-ov-face img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.kb8-ov-faces+.kb8-ov-bad{margin-left:12px}
.kb8-ov-bad{font-size:12px;font-weight:600;color:var(--dsw-alias-state-error-primary)}
.kbm-pe{display:flex;flex-direction:column;gap:10px}
.kbm-pe-note{margin:0;font-size:12px;color:var(--kbm-text-4,#71717A)}
.kbm-pe-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kbm-pe-tools{display:flex;align-items:center;gap:4px}
.kbm-pe-tool{width:28px;height:28px;border:1px solid var(--kbm-border,#E4E4E4);border-radius:7px;background:var(--kbm-bg,#fff);cursor:pointer;font:inherit;font-size:12.5px;color:var(--kbm-text-2,#3F3F46)}
.kbm-pe-tool:hover{background:var(--kbm-bg-3,#F4F4F5)}
.kbm-pe-menu{position:relative}
.kbm-pe-list{position:absolute;top:calc(100% + 4px);left:0;z-index:5;display:flex;flex-direction:column;min-width:190px;background:var(--kbm-bg,#fff);color:var(--kbm-text,#16161A);border:1px solid var(--kbm-border,#E4E4E4);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.08);padding:4px}
.kbm-pe-list button{border:0;background:none;text-align:left;padding:7px 10px;border-radius:7px;font:inherit;font-size:12.5px;cursor:pointer}
.kbm-pe-list button:hover{background:var(--kbm-bg-3,#F4F4F5)}
.kbm-pe-saved{margin-left:auto;font-size:11.5px;color:var(--kbm-text-5,#9A9A9E)}
.kbm-pe-ta{width:100%;box-sizing:border-box;min-height:240px;resize:vertical;border:1px solid var(--kbm-border,#E4E4E4);border-radius:10px;padding:12px 14px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;line-height:1.55;color:var(--kbm-text,#18181B);background:var(--kbm-bg,#fff);outline:none}
.kbm-pe-ta:focus{border-color:var(--kbm-border-3,#A1A1AA)}
.kbm-pe-prev{min-height:240px;border:1px solid var(--kbm-border-2,#EEEEEE);border-radius:10px;padding:12px 14px;background:var(--kbm-bg-2,#FAFAFA);color:var(--kbm-text,#16161A);font-size:13px;line-height:1.55;overflow-wrap:anywhere}
.kbm-pe-h1{font-size:15px;font-weight:700;margin:6px 0 2px}.kbm-pe-h2{font-size:14px;font-weight:700;margin:6px 0 2px}.kbm-pe-h3{font-size:13px;font-weight:700;margin:4px 0 2px}
.kbm-pe-li{padding-left:10px}.kbm-pe-gap{height:8px}
.kbm-pe-lint{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--dsw-alias-state-warn-label);background:var(--dsw-alias-state-warn-tertiary);border-radius:10px;padding:8px 12px}
.kbm-pe-foot{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}
.kbm-pe-outline{display:flex;flex-direction:column;gap:2px;flex:1;min-width:200px}
.kbm-pe-ol{border:0;background:none;text-align:left;font:inherit;font-size:12.5px;color:var(--kbm-text-2,#3F3F46);cursor:pointer;padding:2px 0}
.kbm-pe-ol:hover{text-decoration:underline}.kbm-pe-ol.l2{padding-left:12px}.kbm-pe-ol.l3{padding-left:24px}
.kbm-pe-side{display:flex;flex-direction:column;gap:4px;align-items:flex-start;max-width:320px}
.kbm-pe-hint{font-size:11.5px;color:var(--kbm-text-5,#9A9A9E)}
.kbm-pe-vers{display:flex;flex-direction:column;gap:5px;border-top:1px solid var(--kbm-line,#F3F3F4);padding-top:10px}
.kbm-pe-ver{display:flex;gap:12px;align-items:center;font-size:12px;color:var(--kbm-text-3,#52525B)}
.kbm-pe-diff{margin:4px 0 0;max-height:260px;overflow:auto;border:1px solid var(--kbm-border-2,#EEEEEE);border-radius:10px;padding:10px 12px;background:var(--kbm-bg-2,#FAFAFA);color:var(--kbm-text,#16161A);font-size:12px;line-height:1.5;white-space:pre-wrap}
.kbm-pe-diff .a{color:var(--dsw-alias-state-success-primary)}.kbm-pe-diff .d{color:var(--dsw-alias-state-error-primary);text-decoration:line-through}
.kbm-pe-saved.err{color:var(--dsw-alias-state-error-primary,#B91C1C)}
.kb8-sp{display:flex;flex-direction:column;gap:14px}
.kb8-sp-soon{flex:none;font-size:11px;font-weight:600;border-radius:999px;padding:2px 9px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2)}
.kb8-sp-banner{display:flex;gap:10px;align-items:flex-start;border:1px dashed var(--dsw-alias-border-l1);border-radius:12px;padding:12px 14px;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kb8-sp-banner strong{color:var(--dsw-alias-label-primary)}
.kb8-sp-card{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:12px;min-width:0}
.kb8-sp-card-h{display:flex;align-items:flex-start;gap:10px}
.kb8-sp-card-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.kb8-sp-card-t strong{font-size:14px;font-weight:600}
.kb8-sp-sub{font-size:12.5px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.kb8-sp-fine{margin:0;font-size:12.5px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kb8-sp-list{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;overflow:hidden}
.kb8-sp-row{display:flex;align-items:center;gap:12px;padding:10px 12px;flex-wrap:wrap}
.kb8-sp-row+.kb8-sp-row{border-top:1px solid var(--dsw-alias-border-l1)}
.kb8-sp-ic{width:32px;height:32px;flex:none;border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);display:inline-flex;align-items:center;justify-content:center}
.kb8-sp-tx{flex:1;min-width:160px;display:flex;flex-direction:column;gap:2px}
.kb8-sp-tx strong{font-size:13px;font-weight:600}
.kb8-sp-sw{width:34px;height:20px;flex:none;border-radius:999px;border:none;padding:0;position:relative;background:var(--dsw-alias-border-l1);opacity:.7;cursor:not-allowed}
.kb8-sp-sw::after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-layer-1)}
.kb8-sp-sw.on{background:var(--dsw-alias-label-primary)}
.kb8-sp-sw.on::after{left:16px}
.kb8-sp-seg{display:inline-flex;flex-wrap:wrap;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:2px;gap:2px}
.kb8-sp-seg button{border:none;background:none;border-radius:8px;padding:5px 10px;font-size:12.5px;color:var(--dsw-alias-label-secondary);cursor:not-allowed}
.kb8-sp-seg button.on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}
.kb8-sp-form{display:flex;flex-direction:column;gap:10px}
.kb8-sp-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}
.kb8-sp-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.kb8-sp-lbl{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kb8-sp-in{height:36px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:0 12px;font-size:13px;color:var(--dsw-alias-label-primary);cursor:not-allowed;min-width:0}
.kb8-sp-in.sm{width:80px}
.kb8-sp-ta{height:auto;min-height:64px;padding:8px 12px;resize:none;font-family:inherit}
.kb8-sp-sw-row{display:flex;flex-wrap:wrap;gap:6px}
.kb8-sp-swatch{width:22px;height:22px;border-radius:50%;opacity:.75}
.kb8-sp-swatch.on{outline:2px solid var(--dsw-alias-label-primary);outline-offset:2px;opacity:1}
.kb8-sp-launch{width:32px;height:32px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;display:inline-flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary)}
.kb8-sp-launch.on{border-color:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary)}
.kb8-sp-cap{display:inline-flex;align-items:center;gap:6px;font-size:13px}
.kb8-sp-capbox{display:flex;flex-direction:column;gap:8px}
.kb8-sp-meter{height:6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.kb8-sp-tag{font-size:12px;font-weight:600;border-radius:999px;padding:2px 9px;background:var(--dsw-alias-bg-layer-2)}
.kb8-sp-tabs{display:flex;flex-wrap:wrap;gap:4px;border-bottom:1px solid var(--dsw-alias-border-l1);padding-bottom:8px}
.kb8-sp-tabs button{border:none;background:none;border-radius:8px;padding:6px 10px;font-size:13px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kb8-sp-tabs button.on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}
.kb8-sp-wed{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:14px;align-items:start}
@media (max-width:820px){.kb8-sp-wed{grid-template-columns:minmax(0,1fr)}}
.kb8-sp-prev{display:flex;flex-direction:column;gap:6px}
.kb8-sp-site{position:relative;height:300px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:8px;background:var(--dsw-alias-bg-layer-1);overflow:hidden}
.kb8-sp-sl{height:8px;border-radius:4px;background:var(--dsw-alias-bg-layer-2);width:80%}
.kb8-sp-sl.s{width:55%}
.kb8-sp-wbox{position:absolute;right:12px;bottom:60px;width:190px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);font-size:11.5px;overflow:hidden}
.kb8-sp-wh{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:8px 10px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.kb8-sp-wm{margin:8px 10px;padding:6px 8px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);line-height:1.4}
.kb8-sp-wi{margin:8px 10px;padding:6px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;color:var(--dsw-alias-label-secondary)}
.kb8-sp-wl{position:absolute;right:12px;bottom:12px;width:40px;height:40px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:var(--dsw-alias-bg-layer-1)}
.kb8-sp-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
.kb8-sp-tile{display:flex;flex-direction:column;gap:6px;text-align:left;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:12px 14px;background:none;cursor:pointer;color:var(--dsw-alias-label-primary)}
.kb8-sp-tile:hover{background:var(--dsw-alias-bg-layer-2)}
.kb8-sp-tile-h{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600}
.kb8-sp-tile-h svg:last-child{margin-left:auto}
.kb8-sp-avatar{width:56px;height:56px;border-radius:16px;display:inline-flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
/* The calls of one agent (Voice calls, Face on video calls): the spokesperson's cards, live. */
.kb8-sp-seg.live button{cursor:pointer}
.kb8-sp-seg.live button:disabled{opacity:.6;cursor:not-allowed}
.kb9v-sw:not(:disabled){opacity:1;cursor:pointer}
.kb9v-grow{flex:1 1 auto;min-width:0}
.kb9v-block{display:block}
.kb9v-row{display:flex;align-items:center;gap:8px}
.kb9v-wrap{flex-wrap:wrap}
.kb9v-col{display:flex;flex-direction:column;gap:12px}
.kb9v-acts{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.kb9v-acts .kbm-btn,.kb9v-row .kbm-btn{display:inline-flex;align-items:center;gap:6px}
.kb9v-ib{width:32px;padding:0;justify-content:center}
.kb9v-nav .kb8-snav-i{position:relative}
.kb9v-dot{width:7px;height:7px;border-radius:50%;margin-left:auto;background:var(--dsw-alias-state-warning-primary)}
.kb9v-dot.bad{background:var(--dsw-alias-state-error-primary)}
.kb9v-list{display:flex;flex-direction:column}
.kb9v-it{display:flex;align-items:center;gap:12px;padding:10px 2px;border:0;background:none;text-align:left;color:inherit;font:inherit;width:100%}
.kb9v-it+.kb9v-it{border-top:1px solid var(--dsw-alias-border-l1)}
button.kb9v-it{cursor:pointer}
button.kb9v-it:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.kb9v-it strong{font-size:13px;font-weight:600;display:block}
.kb9v-it.on{background:var(--dsw-alias-bg-layer-2)}
.kb9v-it.soon{opacity:.6;cursor:not-allowed}
.kb9v-it.off .kb9v-ic{opacity:.5}
.kb9v-ic{width:32px;height:32px;flex:none;border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);display:inline-grid;place-items:center}
.kb9v-st{display:flex;align-items:center;gap:4px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.kb9v-st.ok{color:var(--dsw-alias-state-success-primary)}
.kb9v-st.warn{color:var(--dsw-alias-state-warning-primary)}
.kb9v-st.no{color:var(--dsw-alias-label-tertiary)}
.kb9v-chip{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;border-radius:999px;padding:2px 9px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kb9v-chips{display:flex;gap:6px;flex-wrap:wrap}
button.kb9v-chip{background:none;cursor:pointer;font:inherit;font-size:12.5px;padding:4px 12px}
button.kb9v-chip.on{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary-foreground);border-color:transparent}
.kb9v-chip.ok{color:var(--dsw-alias-state-success-primary);border-color:currentColor}
.kb9v-chip.warn{color:var(--dsw-alias-state-warning-primary);border-color:currentColor}
.kb9v-glyph{flex:none;border-radius:8px;display:inline-grid;place-items:center;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.kb9v-glyph.k{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1)}
.kb9v-glyph.k b{font-size:13px}
.kb9v-sbtn{display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);color:inherit;font:inherit;text-align:left;cursor:pointer}
.kb9v-sbtn.sm{width:auto;max-width:260px;padding:5px 8px;gap:6px;border-radius:9px}
.kb9v-sbtn strong{font-size:13px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kb9v-sbtn:disabled{opacity:.6;cursor:not-allowed}
.kb9v-mini{display:flex;gap:6px;margin-top:4px}
.kb9v-mini span{display:inline-grid;place-items:center;color:var(--dsw-alias-label-tertiary)}
.kb9v-mini span.ok{color:var(--dsw-alias-state-success-primary)}
.kb9v-mini span.warn{color:var(--dsw-alias-state-warning-primary)}
.kb9v-mini span.no{opacity:.4}
.kb9v-g6{display:flex;align-items:center;gap:8px;margin:14px 0 6px;font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kb9v-g6 .kb8-sp-sub{text-transform:none;letter-spacing:0;font-weight:400}
.kb9v-sopt{display:flex;align-items:center;gap:12px;width:100%;padding:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);color:inherit;font:inherit;text-align:left;cursor:pointer;margin-bottom:6px}
.kb9v-sopt.on{border-color:var(--dsw-alias-label-primary)}
.kb9v-sopt.dis{opacity:.5;cursor:not-allowed}
.kb9v-sopt strong{display:block;font-size:13px}
.kb9v-dlg{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:16px;box-shadow:0 20px 60px color-mix(in srgb,var(--dsw-alias-label-primary) 25%,transparent);max-width:calc(100vw - 32px);max-height:calc(100vh - 48px);overflow:auto;padding:18px 20px}
.kb9v-dlg-h{display:flex;align-items:center;gap:8px;font-size:15px}
.kb9v-dlg-sub{margin:6px 0 10px}
.kb9v-frow{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.kb9v-fl{flex:0 0 220px;font-size:13px;color:var(--dsw-alias-label-secondary)}
.kb9v-fv{flex:1 1 220px;min-width:0}
@media (max-width:760px){.kb9v-lim .list .it{flex-wrap:wrap}.kb9v-lim .list .ttx{flex:1 1 60%}.kb9v-lim .list .ttx strong{white-space:normal}.kb9v-lim .list .it>.seg{margin-inline-start:42px}}
.kb9v-num{width:72px;height:32px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:inherit;padding:0 8px}
.kb9v-in{flex:1;min-width:0;height:32px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:inherit;padding:0 10px}
.kb9v-face{position:relative;flex:none;border-radius:50%;overflow:hidden;display:inline-grid;place-items:center;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:600;border:2px solid var(--dsw-alias-bg-layer-1)}
.kb9v-face img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.kb9v-faces{display:inline-flex;align-items:center}
.kb9v-faces .kb9v-face+.kb9v-face{margin-left:-8px}
.kb9v-faces.lg{display:grid;grid-template-columns:repeat(2,44px);gap:3px}
.kb9v-faces.lg .kb9v-face{border-radius:10px;border:0}
.kb9v-faces.lg .kb9v-face:nth-child(3):last-child{grid-column:1/3;justify-self:center}
.kb9v-hero{display:flex;flex-direction:row;align-items:center;gap:16px;flex-wrap:wrap;background:var(--dsw-alias-bg-layer-2);border-color:transparent}
.kb9v-hero-n{display:block;font-size:17px;font-weight:650}
.kb9v-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.kb9v-sech{margin-top:6px}
.kb9v-lnk{border:0;background:none;color:var(--dsw-alias-label-link);cursor:pointer;font:inherit;font-size:13px}
.kb9v-tile{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);color:inherit;font:inherit;text-align:left;cursor:pointer;min-height:78px}
.kb9v-tile:hover{border-color:var(--dsw-alias-label-tertiary)}
.kb9v-tile-h{display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kb9v-tile-v{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600}
.kb9v-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px}
.kb9v-kpi{display:flex;flex-direction:column;gap:4px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1)}
.kb9v-kpi strong{font-size:20px}
.kb9v-kpi .kb8-sp-soon{align-self:flex-start}
.kb9v-pick{display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 4px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:inherit;font:inherit;font-size:13px;cursor:pointer}
.kb9v-pick.on{border-color:var(--dsw-alias-label-primary);background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1);font-weight:600}
.kb9v-pick .kb9v-face{border:0}
.kb9v-bad{color:var(--dsw-alias-state-error-primary)}
.kb9v-vgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px;margin:10px 0}
.kb9v-vcard{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}
.kb9v-vcard.on{border-color:var(--dsw-alias-label-primary)}
.kb9v-play{width:30px;height:30px;flex:none;border-radius:50%;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:inherit;display:inline-grid;place-items:center;cursor:pointer}
.kb9v-vpick{flex:1;min-width:0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;padding:0}
.kb9v-vpick strong{font-size:13px;display:flex;align-items:center;gap:6px}
.kb9v-yours{font-size:10.5px;font-weight:600;color:var(--dsw-alias-label-link);background:var(--dsw-alias-bg-layer-2);border-radius:6px;padding:1px 6px}
.kb9v-search{display:flex;align-items:center;gap:6px;flex:1 1 200px;height:34px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;padding:0 10px;color:var(--dsw-alias-label-secondary)}
.kb9v-search input{flex:1;min-width:0;border:0;outline:none;background:none;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}
.kb9v-pre{white-space:pre-wrap;margin:0;font-size:13px;line-height:1.5}
.kb9v-mcard{gap:0}
.kb9v-mrow{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.kb9v-mlab{flex:0 0 74px;font-size:13px;color:var(--dsw-alias-label-secondary)}
.kb9v-mlogo{width:28px;height:28px;flex:none}
.kb9v-sdot{width:7px;height:7px;border-radius:50%;background:currentColor;display:inline-block;margin-right:4px}
.kb9v-st.bad{color:var(--dsw-alias-state-error-primary)}
.kb9v-model{display:flex;flex-direction:column;gap:12px}
.kb9v-mhead{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding-bottom:12px}
.kb9v-mhead strong{font-size:14px}
.kb9v-model .kbm-rpage-card{border:0;padding:0;background:none}
.kb9v-ro{position:relative;display:inline-flex}
.kb9v-ro-btn{white-space:nowrap}
.kb9v-ro-pop{left:auto;right:0;min-width:280px;padding:8px}
.kb9v-ro-h{font-size:11px;font-weight:600;color:var(--kbm-text-3);margin:8px 6px 4px}
.kb9v-ro-dg{display:flex;flex-wrap:wrap;gap:6px;padding:0 6px}
.kb9v-msdlg .kbm-root{max-width:none}
.kb8-ph-act>.kb9v-acts{flex:0 0 auto;min-width:0}
.kb9v-list.box{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:0 14px}
.kb9v-list.box .kb9v-it{padding:12px 0}
@media (max-width:760px){.kb9v-tiles{grid-template-columns:minmax(0,1fr)}.kb9v-fl{flex-basis:100%}.kb9v-sbtn.sm{max-width:none;width:100%}}
.kb8-sp-tag.ok{color:var(--dsw-alias-state-success-primary);border:1px solid var(--dsw-alias-state-success-primary);background:none}
.kb8-sp-tag.warn{color:var(--dsw-alias-state-warning-primary);border:1px solid var(--dsw-alias-state-warning-primary);background:none}
.kb8-ac-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.kb8-ac-lab{width:110px;flex:none;font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kb8-ac-grow{flex:1;min-width:140px}
.kb8-ac-sel{height:32px;max-width:100%;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:0 8px;font-size:12.5px;color:var(--dsw-alias-label-primary)}
.kb8-ac-err{color:var(--dsw-alias-state-error-primary)}
.kb8-ac-test{padding:8px 14px;height:auto;font-size:13px;gap:6px}
.kb8-ac-hero{flex-direction:row;align-items:center;gap:14px;flex-wrap:wrap}
.kb8-ac-hero-t{flex:1;min-width:160px;display:flex;flex-direction:column;gap:3px}
.kb8-ac-face{display:grid;grid-template-columns:200px minmax(0,1fr);gap:14px;align-items:start}
@media (max-width:820px){.kb8-ac-face{grid-template-columns:minmax(0,1fr)}}
.kb8-ac-fnav{display:flex;flex-direction:column;gap:2px;min-width:0}
.kb8-ac-fi{display:flex;align-items:center;gap:8px;border:0;background:none;border-radius:8px;padding:8px 10px;text-align:left;font-size:13px;color:var(--dsw-alias-label-primary);cursor:pointer}
.kb8-ac-fi.view{background:var(--dsw-alias-bg-layer-2)}
.kb8-ac-dot{width:14px;height:14px;flex:none;border-radius:50%;border:1.5px solid var(--dsw-alias-border-l1)}
.kb8-ac-dot.on{background:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-primary);box-shadow:inset 0 0 0 3px var(--dsw-alias-bg-layer-1)}
.kb8-ac-fn{flex:1;min-width:0}
.kb8-ac-fview{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:10px;min-width:0}
.kb8-ac-fhead{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.kb8-ac-fprev{display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap;background:var(--dsw-alias-bg-layer-2);border-radius:12px;padding:12px}
.kb8-ac-pic{position:relative;width:96px;height:96px;flex:none;border-radius:12px;overflow:hidden;background:var(--dsw-alias-bg-layer-1)}
.kb8-ac-pic img{width:100%;height:100%;object-fit:cover}
.kb8-ac-pic span{position:absolute;left:6px;bottom:6px;font-size:11px;border-radius:6px;padding:1px 6px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.kb8-ac-fq{display:flex;flex-direction:column;gap:8px;align-items:flex-start;min-width:0;flex:1}
.kb8-ac-ffoot{display:flex;align-items:center;gap:10px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:10px;flex-wrap:wrap}
.kb8-ac-use{padding:7px 14px;height:auto;font-size:13px}
.kb8-ac-vtest{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);padding:7px 12px;font:inherit;font-size:13px;cursor:pointer}
.kb8-ac-vtest:hover{background:var(--dsw-alias-bg-layer-2)}
.kb8-ac-lnk{border:0;background:none;padding:0;color:var(--dsw-alias-label-primary);text-decoration:underline;text-underline-offset:2px;font:inherit;cursor:pointer}
.kb8-th{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:0 0 14px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.kb8-th-back{display:inline-flex;align-items:center;gap:4px;border:0;background:none;padding:4px 6px;border-radius:8px;font:inherit;font-size:13px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kb8-th-back:hover{background:var(--dsw-alias-bg-layer-2)}
.kb8-th-txt{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.kb8-th-l1{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.kb8-th-name{margin:0;font-size:18px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kb8-th-chip{font-size:12px;border-radius:999px;padding:2px 8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.kb8-th-sub{font-size:12.5px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb8-th-acts{display:flex;align-items:center;gap:10px;margin-left:auto}
.kb8-th-save{font-size:12.5px}
.kb8-th-pill{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;border-radius:999px;padding:3px 10px;border:0;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-family:inherit}
.kb8-th-pill .d{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-success-primary)}
.kb8-th-pill.warn{cursor:pointer;color:var(--dsw-alias-state-error-primary)}
.kb8-th-pill.warn .d{background:var(--dsw-alias-state-error-primary)}
.kb8-th-btn{height:var(--kb-btn-h-md,36px);padding:0 14px;border-radius:var(--kb-btn-r,999px);border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);font:inherit;font-size:13.5px;color:var(--dsw-alias-label-primary);cursor:pointer}
.kb8-th-more{position:relative}
.kb8-th-dots{width:var(--kb-btn-h-md,36px);height:var(--kb-btn-h-md,36px);border-radius:var(--kb-icon-btn-r,8px);border:0;background:none;color:var(--dsw-alias-label-secondary);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.kb8-th-dots:hover{background:var(--dsw-alias-bg-layer-2)}
.kb8-th-menu{position:absolute;right:0;top:38px;z-index:20;min-width:180px;display:flex;flex-direction:column;padding:4px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 8px 24px rgba(0,0,0,.12)}
.kb8-th-menu button{border:0;background:none;text-align:left;padding:8px 10px;border-radius:6px;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);cursor:pointer}
.kb8-th-menu button:hover{background:var(--dsw-alias-bg-layer-2)}
.kb8-th-menu button.danger{color:var(--dsw-alias-state-error-primary)}
.kb8-ph h2{margin:0;font-size:16px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kb8-ph p{margin:4px 0 0;font-size:13px;color:var(--dsw-alias-label-secondary)}
.kb8-ph-act{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}.kb8-ph-act>div{flex:1;min-width:200px}
.kb8-chip-sm{padding:5px 12px;font-size:12.5px}
.kb8-snav-n{margin-left:auto;font-size:12px;color:var(--dsw-alias-label-tertiary)}
[data-kb=team-sheet]{border-top:0}
[data-kb=team-sheet]>.kb8-snav{border-right:1px solid var(--dsw-alias-border-l1);padding-right:10px;margin-top:-6px;padding-top:10px}
.kb8-page:has(>[data-kb=team-sheet]){padding-left:max(24px,calc((100% - 1720px) / 2));padding-right:max(24px,calc((100% - 1720px) / 2))}
@media (min-width: 761px){.kb8-page>[data-kb=team-sheet]{grid-template-columns:220px minmax(0,1fr)}.kb8-page>[data-kb=team-sheet] .kb8-ov-2{grid-template-columns:repeat(auto-fill,minmax(340px,1fr))}}
.kb8-page>[data-kb=team-sheet] .kb8-kaby-note p{max-width:none}
.kb8-te-pane .kbm-root{background:transparent}
.kb8-te-pane .kbm-root .kbm-mode{max-width:100%;flex-wrap:wrap;border-radius:18px}
@media (max-width: 760px){.kb8-snav,[data-kb=team-sheet]>.kb8-snav{align-self:start;align-items:flex-start;border-right:0;padding:0 0 4px;margin-top:0}.kb8-snav-g{align-items:center;flex:none}.kb8-snav-i{flex:none;height:40px}}
@media (max-width:760px){.kb8-page[data-kb="spokes-sheet"] .kb8-snav{flex-wrap:wrap;overflow-x:visible;row-gap:4px}.kb8-page[data-kb="spokes-sheet"] .kb8-snav-g{flex-wrap:wrap}.kb8-page[data-kb="spokes-sheet"] .kb8-snav-i{flex:0 0 auto}}
.kbm-root .kbm-mhead.kbm-mhead-v5{display:flex;flex-direction:column;align-items:stretch;flex-wrap:nowrap;gap:12px}
.kbm-mhead-acts{display:flex;align-items:center;justify-content:flex-end;gap:8px}
.kb8-radd-btn{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px;border-radius:999px}
.kbm-members.kbm-v-cards{grid-template-columns:repeat(auto-fill,minmax(min(320px,100%),1fr))!important}
.kb8-danger{display:flex!important;flex-direction:row!important;align-items:flex-start;gap:12px;border:1px solid var(--dsw-alias-state-error-primary)!important;background:none!important}
.kb8-danger-ic{color:var(--dsw-alias-state-error-primary);margin-top:2px;flex:none}
.kb8-danger-tx{display:flex;flex-direction:column;gap:4px;flex:1;min-width:0}
.kb8-danger-btn{flex:none;height:var(--kb-btn-h-sm,28px);padding:0 12px;border-radius:var(--kb-btn-r,999px);border:1px solid var(--dsw-alias-state-error-primary);background:none;color:var(--dsw-alias-state-error-primary);font:inherit;font-size:13px;cursor:pointer}
.kb8-danger-btn:disabled{cursor:not-allowed}
.kb8-snav-g{display:flex;flex-direction:column;gap:2px}
.kb8-snav-h{font-size:12px;font-weight:600;color:var(--dsw-alias-label-tertiary);padding:0 10px 4px}
.kb8-snav-i{display:flex;align-items:center;gap:9px;width:100%;min-height:var(--kb-nav-h,32px);text-align:left;padding:0 var(--kb-nav-px,10px);border-radius:var(--kb-nav-r,10px);border:0;background:none;font:inherit;font-size:var(--kb-nav-fs,13px);color:var(--dsw-alias-label-secondary);cursor:pointer}
.kb8-snav-i:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kb8-snav-i.on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}
.kb8-snav-i:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
@media (max-width: 760px){.kb8-te{grid-template-columns:minmax(0,1fr);gap:12px}.kb8-snav{position:static;flex-direction:row;overflow-x:auto;gap:4px;scrollbar-width:thin;padding-bottom:6px}.kb8-snav-g{flex-direction:row;gap:4px}.kb8-snav-h{display:none}.kb8-snav-i{width:auto;white-space:nowrap;border:1px solid var(--dsw-alias-border-l1)}}
.kb8-tab{display:inline-flex;align-items:center;gap:7px;padding:9px 15px;border-radius:999px;font-size:13.5px;cursor:pointer;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.kb8-tab.on{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.kb8-iconpick{display:grid;grid-template-columns:repeat(auto-fill,minmax(40px,1fr));gap:8px}
.kb8-iconbtn{display:flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);cursor:pointer}
.kb8-iconbtn.on{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
/* ── Suggestions de conversation (fiche AI Team ▸ Settings) */
.kb8-starters{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}
.kb8-starter{display:flex;align-items:flex-start;gap:11px;padding:12px;border-radius:14px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);position:relative}
.kb8-starter-ico{flex:0 0 auto;width:38px;height:38px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);display:flex;align-items:center;justify-content:center;overflow:hidden;color:var(--dsw-alias-label-secondary)}
.kb8-starter-ico img{width:100%;height:100%;object-fit:cover}
.kb8-starter-body{display:flex;flex-direction:column;min-width:0;flex:1}
.kb8-starter-t{font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb8-starter-d{font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb8-starter-p{font-family:ui-monospace,monospace;font-size:11.5px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:9px;padding:6px 8px;margin-top:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kb8-starter-acts{position:absolute;right:8px;top:8px;display:flex;gap:2px;padding:2px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);opacity:0;transition:opacity .12s}
.kb8-starter:hover .kb8-starter-acts,.kb8-starter:focus-within .kb8-starter-acts{opacity:1}
@media (hover:none){.kb8-starter-acts{opacity:1}}
.kb8-starter-add{display:flex;align-items:center;justify-content:center;gap:8px;min-height:62px;border-radius:14px;border:1px dashed var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;cursor:pointer}
.kb8-starter-add:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}
.kb8-starter-empty{grid-column:1/-1;padding:18px;text-align:center;font-size:12.5px;color:var(--dsw-alias-label-secondary);border:1px dashed var(--dsw-alias-border-l1);border-radius:14px}
.kb8-starter-err{font-size:12.5px;color:var(--dsw-alias-state-error-primary)}
.kb8-modal{position:fixed;inset:0;z-index:90;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.5)}
.kb8-modal-b{width:100%;max-width:580px;max-height:88vh;overflow:auto;display:flex;flex-direction:column;gap:14px;padding:18px;border-radius:18px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);box-shadow:0 24px 60px rgba(0,0,0,.45)}
.kb8-modal-h{display:flex;align-items:center;gap:10px}
.kb8-modal-t{margin:0;font-size:17px;font-weight:700;color:var(--dsw-alias-label-primary)}
.kb8-modal-f{display:flex;align-items:center;justify-content:flex-end;gap:8px}
.kb8-seg{display:inline-flex;gap:2px;padding:3px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}
.kb8-seg button{padding:6px 14px;border:none;border-radius:9px;background:transparent;font:inherit;font-size:12.5px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kb8-seg button.on{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-weight:600}
.kb8-drop{width:96px;height:96px;border-radius:14px;border:1px dashed var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);display:flex;align-items:center;justify-content:center;overflow:hidden;cursor:pointer;color:var(--dsw-alias-label-secondary)}
.kb8-drop img{width:100%;height:100%;object-fit:cover}
.kb8-starter-form{display:grid;grid-template-columns:132px 1fr;gap:16px;align-items:start}
.kb8-f{display:flex;flex-direction:column;gap:6px;min-width:0}
.kb8-lbl{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kb8-swatches{display:flex;gap:10px;flex-wrap:wrap}
.kb8-swatch{width:30px;height:30px;border-radius:50%;border:2px solid transparent;cursor:pointer}
.kb8-swatch.on{border-color:var(--dsw-alias-label-primary)}
/* Les trois contrôles de « look » partagés (fiche AI Team, Projects,
   suggestions) : une seule mise en page, héritée des classes ci-dessus. */
.kb8-look{display:flex;flex-direction:column;gap:10px}
/* Details tab of a project: one card like the Identity tab of an Agent Team. */
.kbpd-danger{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:10px 14px;border-radius:14px;border:1px dashed var(--dsw-alias-state-error-primary)}
.kbpd-save{display:flex;align-items:center;gap:12px;flex:none}
.kb8-look-chips{display:flex;gap:8px;flex-wrap:wrap}
/* La confirmation du Brain (1 à 3 suggestions) : un encadré discret sous le
   bouton, avant que quoi que ce soit ne parte au modèle. */
.kb8-brain-ask{display:flex;flex-direction:column;gap:6px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}
.kb8-look-libre{display:flex;align-items:center;gap:10px;margin-top:4px;flex-wrap:wrap}
.kb8-colorwheel{width:46px;height:34px;padding:2px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);cursor:pointer}
.kb8-colorhex{width:120px;height:34px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}
.kb8-rows{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:calc(var(--dsw-radius-md,12px)*4/3);overflow:hidden}
/* Recherche plein texte dans les chats (page Projets) : bloc sous la grille.
   Sélecteur .kb8-row.kbcs-row (spécificité supérieure) : .kb8-row est défini
   APRÈS dans la feuille et son align-items:center centrerait chaque enfant
   dans la colonne — c'était l'origine des retraits gauches irréguliers
   constatés au pixel (cinq entrées, cinq indentations différentes). */
.kbcs-block{margin-top:26px}
.kbcs-title{font-size:17px;font-weight:650;margin:0 0 2px}
.kb8-row.kbcs-row{align-items:stretch;flex-direction:column;gap:6px}
.kbcs-head{display:flex;align-items:center;justify-content:flex-start;gap:10px;flex-wrap:wrap}
.kbcs-cell{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1}
.kbcs-chatname{background:none;border:none;padding:0;cursor:pointer;font:inherit;font-weight:600;font-size:14px;color:var(--dsw-alias-label-primary);text-align:start;max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbcs-chatname:hover{text-decoration:underline}
.kbcs-count{flex:none;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-interactive-bg-hover);border-radius:9px;padding:2px 8px}
.kbcs-more{background:none;border:none;padding:0;cursor:pointer;font-size:12px;font-weight:600;color:var(--dsw-alias-label-link,var(--dsw-alias-label-primary));text-align:start;align-self:flex-start}
.kbcs-more:hover{text-decoration:underline}
.kbcs-more:disabled{cursor:default;opacity:.5}
.kbcs-line{display:flex;gap:4px;align-items:baseline;min-width:0}
.kbcs-role{flex:none;font-size:11px;color:var(--dsw-alias-label-secondary)}
.kbcs-excerpt{font-size:13px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.kbcs-mark{background:var(--dsw-alias-state-highlight-primary,rgba(250,204,21,.45));color:inherit;border-radius:3px;padding:0 2px;font-weight:600}
.kbcs-ws{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.kb8-row{display:flex;align-items:center;gap:13px;padding:14px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);cursor:pointer}
.kb8-docbar{display:flex;align-items:center;justify-content:flex-end;gap:12px;margin-bottom:8px}
.kb8-docgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(232px,1fr));gap:10px}
.kb8-doccard{display:flex;flex-direction:column;gap:6px;padding:12px;border-radius:15px;background:var(--dsw-alias-bg-layer-2);border:1px solid transparent;cursor:pointer;min-width:0}
.kb8-doccard:hover{border-color:var(--dsw-alias-border-l1)}
.kb8-docthumb{display:flex;align-items:center;justify-content:center;gap:8px;height:58px;border-radius:11px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary)}
/* <kb-deliv-thumb> */
.kb8-delthumb{position:relative;display:grid;place-items:center;flex:none;overflow:hidden;border-radius:9px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1)}
.kb8-delthumb-row{width:112px;height:56px}
.kb8-delthumb-row>.kb6-prev{position:absolute;left:0;top:0;width:280px;height:140px;transform:scale(.4);transform-origin:0 0;pointer-events:none;cursor:default}
.kb8-delthumb-row>.kb8-sl-stage{width:100%;height:100%}
.kb8-delthumb-row>.kb8-sl-stage svg{width:48px;height:33px}
.kb8-delthumb-row>.kb8-docthumbimg{border-radius:0}
.kb8-docthumb.kb8-delthumb-card{height:88px;padding:0;overflow:hidden;position:relative;display:block}
.kb8-docthumb.kb8-delthumb-card>.kb6-prev{height:100%;width:100%;cursor:default}
.kb8-docthumb.kb8-delthumb-card>.kb8-sl-stage{height:100%}
/* </kb-deliv-thumb> */
.kb8-docxt{font-family:ui-monospace,Menlo,monospace;font-size:11px;font-weight:700;letter-spacing:.06em}
.kb8-skdesc{margin:0 0 10px;font-size:13.5px;line-height:1.55;color:var(--dsw-alias-label-primary)}
.kb8-skwhen{margin:0 0 12px;font-size:12.5px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kb8-skwhen b{color:var(--dsw-alias-label-primary);font-weight:600}
.kb8-skpre{margin:12px 0 0;padding:12px 14px;max-height:260px;overflow:auto;border-radius:10px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);font:12px/1.55 ui-monospace,Menlo,monospace;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary)}
.kb8-docfiche{margin-top:10px;padding:12px;border-radius:11px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);cursor:default}
.kb8-docfields{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px 18px}
.kb8-docfield{display:flex;flex-direction:column;gap:2px;min-width:0}
.kb8-docval{font-size:12.5px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb8-docimg{display:block;max-width:100%;max-height:260px;border-radius:10px;margin-bottom:10px;background:var(--dsw-alias-bg-layer-2);object-fit:contain}
.kb8-docdl{display:inline-flex;align-items:center;gap:8px;margin-bottom:10px;padding:8px 14px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary);font-size:12.5px;font-weight:600;text-decoration:none}
.kb8-docdl:hover{background:var(--dsw-alias-bg-layer-2)}
button.kb8-docdl{background:transparent;font-family:inherit;cursor:pointer}
.kb8-docthumbimg{width:100%;height:100%;border-radius:8px;object-fit:cover}
.kb8-row:last-child{border-bottom:none}
.kb8-helpbtn{flex:0 0 auto;width:36px;height:36px;border-radius:50%;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:16px;font-weight:700;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
.kb8-helpbtn:hover,.kb8-helpbtn.on{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.kb8-help{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:16px;padding:18px;display:flex;flex-direction:column;gap:14px;max-width:860px}
.kb8-help-head{display:flex;align-items:center;gap:10px}
.kb8-help-h{margin:0;font-size:16px;font-weight:700;color:var(--dsw-alias-label-primary)}
.kb8-help-lead{margin:0;font-size:13.5px;line-height:1.5;color:var(--dsw-alias-label-primary)}
.kb8-help-close{margin-left:auto;flex:0 0 auto;width:28px;height:28px;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:15px;cursor:pointer}
.kb8-help-close:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kb8-help table{width:100%;border-collapse:collapse;font-size:13px}
.kb8-help th,.kb8-help td{text-align:left;vertical-align:top;padding:8px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary)}
.kb8-help th{font-size:11px;}
.kb8-help td:first-child{width:118px;color:var(--dsw-alias-label-primary);font-weight:600}
.kb8-help tr:last-child td{border-bottom:none}
.kb8-help-steps{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px;font-size:13.5px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kb8-help-warn{font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary);background:rgba(250,204,21,.10);border:1px solid rgba(250,204,21,.45);border-radius:12px;padding:10px 12px}
.kb8-crewbtn{flex:0 0 auto;height:28px;padding:0 11px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center}
.kb8-crewbtn:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}
.kb8-crewbtn.on{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
/* Sections repliables : même carte que .kb8-card, mais le rembourrage passe sur
   l'en-tête cliquable et le corps, pour que toute la largeur soit cliquable. */
.kb6-pinbtn.on{color:var(--dsw-alias-state-warn-label, var(--dsw-alias-state-warn-primary, #f5b301));border-color:var(--dsw-alias-state-warn-primary, #f5b301)}
.kb6-previmg{width:100%;height:100%;object-fit:cover;display:block}
.kb6-prevkind{display:flex;align-items:center;justify-content:center;padding:6px 0}
.kb6-prevkind.kb8-sl-stage{height:auto;background:none;padding:2px 0}
.kb6-prevkind.kb8-sl-stage::before{display:none}
.kb6-prevkind.kb8-sl-stage svg{width:48px;height:33px}
/* Vignette + extrait enrichis des rangées Deliverables */
.kb6-lthumb{width:46px;height:46px;border-radius:10px;flex:none;display:flex;align-items:center;justify-content:center;overflow:hidden;border:1px solid var(--dsw-alias-border-l1)}
.kb6-lthumb.kb8-sl-stage{height:46px}
.kb6-lthumb.kb8-sl-stage svg{width:40px;height:27px}
.kb6-lthumb>img{width:100%;height:100%;object-fit:cover;display:block}
.kb6-snip{font-family:ui-monospace,Menlo,monospace;font-size:10.5px;line-height:1.55;color:var(--dsw-alias-label-secondary);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-top:2px;white-space:pre-line}
/* ── Artefacts rejouables : quiz, flashcards, popup */
.kb6-vhead{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.kb6-embed{height:calc(100vh - 230px);min-height:420px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;overflow:hidden;background:var(--dsw-alias-bg-layer-1)}
.kb6-imgwrap{display:flex;align-items:center;justify-content:center;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}
/* Audio & vidéo en détail/popup (28/09) : lecteurs natifs plein cadre. */
.kb6-avwrap{display:flex;align-items:center;justify-content:center;padding:16px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}
.kb6-avfull{max-width:100%;width:100%}
video.kb6-avfull{max-height:70vh;border-radius:8px}
.kb6-imgfull{max-width:100%;max-height:70vh;object-fit:contain;border-radius:8px}
.kbq-wrap,.kbf-wrap{display:flex;flex-direction:column;gap:14px}
.kbq-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kbq-stat{font-size:12px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.kbq-score{color:var(--dsw-alias-label-primary);font-weight:600}
.kbq-round{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;letter-spacing:.06em;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:2px 8px}
.kbq-spacer{flex:1}
.kbq-btn{display:inline-flex;align-items:center;gap:6px;background:transparent;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:6px 11px;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;cursor:pointer}
.kbq-btn:hover:not(:disabled){border-color:var(--dsw-alias-border-l2)}
.kbq-btn:disabled{opacity:.45;cursor:not-allowed}
.kbq-btn-primary{background:var(--dsw-alias-brand-primary);border-color:transparent;color:var(--dsw-alias-label-primary-foreground)}
.kbq-list{list-style:none;display:flex;flex-direction:column;gap:12px;margin:0;padding:0}
.kbq-item{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.kbq-q{display:flex;gap:9px;font-size:13.5px;color:var(--dsw-alias-label-primary);line-height:1.5}
.kbq-n{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:1px 6px;height:fit-content;flex:none;margin-top:1px}
.kbq-choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px}
.kbq-choice{display:flex;align-items:center;gap:8px;text-align:left;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:9px;padding:8px 11px;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;cursor:pointer}
.kbq-choice:hover:not(:disabled){border-color:var(--dsw-alias-border-l2)}
.kbq-choice:disabled{cursor:default}
.kbq-choice.picked{border-color:var(--dsw-alias-brand-primary)}
.kbq-choice.right{border-color:var(--dsw-alias-state-success-primary, #3fb950);background:var(--dsw-alias-state-success-tertiary, rgba(63,185,80,.14))}
.kbq-choice.wrong{border-color:var(--dsw-alias-state-error-primary, #f85149);background:var(--dsw-alias-state-error-secondary, rgba(248,81,73,.14))}
.kbq-mark{width:12px;flex:none;display:flex;align-items:center}
.kbq-ctext{min-width:0}
.kbq-why{font-size:12.5px;color:var(--dsw-alias-label-secondary);border-left:2px solid var(--dsw-alias-border-l2);padding-left:10px;line-height:1.5}
.kbq-why-warn{color:var(--dsw-alias-state-warn-label, var(--dsw-alias-state-warn-primary, #d29922));border-left-color:var(--dsw-alias-state-warn-primary, #d29922)}
.kbf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}
.kbf-card{position:relative;min-height:130px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:16px;display:flex;flex-direction:column;justify-content:center;gap:8px;cursor:pointer;transition:border-color .12s ease}
.kbf-card:hover{border-color:var(--dsw-alias-border-l2)}
.kbf-card.on{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-brand-primary)}
.kbf-side{font-size:13.5px;color:var(--dsw-alias-label-primary);line-height:1.45}
.kbf-back{display:none;font-size:13px;color:var(--dsw-alias-label-secondary);line-height:1.5;border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px}
.kbf-card.on .kbf-back{display:block}
/* kbf-card-hint, not kbf-hint: kybernos-cloud has a .kbf-hint of its own (the account hints), and this rule's 10px mono at 60% opacity
   leaked onto it (2.5:1 in Settings > Account and Data & privacy). */
.kbf-card-hint{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;letter-spacing:.05em;color:var(--dsw-alias-label-secondary);opacity:.6}
/* ── MiniApp runtime : slides, media, barre progression */
.kbma-root{display:flex;flex-direction:column;gap:0}
/* [KB-BRICKS-MINIAPP-CSS] */
/* ── MiniApp « briques » (artifact-bricks) */
.kbbm-root{display:flex;flex-direction:column;gap:0;container-type:inline-size}
.kbbm-head{display:flex;align-items:center;gap:8px;padding:10px 2px 8px}
.kbbm-title{font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbbm-resume{font-size:11.5px;line-height:1.4;color:var(--dsw-alias-label-secondary);padding:0 2px 8px;max-width:78ch}
.kbbm-badge{margin-left:auto;flex:none;font-size:10.5px;font-weight:600;padding:2px 8px;border-radius:99px;background:var(--dsw-alias-bg-module-platform, rgba(0,0,0,.05));color:var(--dsw-alias-label-secondary)}
.kbbm-badge.run{background:#e1502a;color:var(--dsw-alias-label-primary-foreground)}
.kbbm-view{position:relative;height:380px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:#f7f6f3;overflow:hidden}
.kbbm-view canvas{display:block;width:100%;height:100%;cursor:grab}
.kbbm-tools{position:absolute;top:8px;left:8px;display:flex;gap:2px;background:rgba(255,255,255,.92);border-radius:9px;padding:3px;box-shadow:0 3px 12px rgba(28,42,28,.12)}
.kbbm-tool{border:0;background:transparent;font:inherit;font-size:10.5px;color:#6b6b68;padding:3px 7px;border-radius:6px;cursor:pointer}
.kbbm-tool:hover{background:rgba(0,0,0,.05)}
.kbbm-tool.on{background:#efefec;color:#1a1a1a;font-weight:650}
.kbbm-foot{padding:10px 2px 2px}
.kbbm-line{display:flex;align-items:center;gap:7px}
.kbbm-play{flex:none;width:28px;height:28px;border:0;border-radius:50%;background:#e1502a;color:var(--dsw-alias-label-primary-foreground);cursor:pointer;display:grid;place-items:center;font-size:10px;line-height:1}
.kbbm-play:hover{background:#c94522}
.kbbm-step{flex:none;width:24px;height:24px;border:0;background:transparent;color:#6b6b68;cursor:pointer;border-radius:6px;font-size:11px}
.kbbm-step:hover{background:rgba(0,0,0,.05)}
.kbbm-sp{border:0;background:transparent;font:inherit;font-size:10.5px;color:#8a8a87;padding:3px 6px;border-radius:5px;cursor:pointer}
.kbbm-sp.on{background:rgba(0,0,0,.06);color:#1a1a1a;font-weight:650}
.kbbm-track{margin-top:8px;display:flex;flex-direction:column;gap:3px}
.kbbm-lab{font-size:11px;color:#7c7c79}
.kbbm-lab b{color:#2a2a28;font-weight:600}
.kbbm-range{-webkit-appearance:none;appearance:none;width:100%;height:4px;border-radius:2px;background:rgba(0,0,0,.10);outline:0}
.kbbm-range::-webkit-slider-thumb{-webkit-appearance:none;width:13px;height:13px;border-radius:50%;background:#e1502a;border:2px solid #fff;cursor:pointer;box-shadow:0 1px 3px rgba(0,0,0,.25)}
/* Same as .kbv-note: the error-secondary token is a solid red, so the text on it was invisible. */
.kbbm-err{padding:12px 14px;border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 14%,transparent);color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 70%,var(--dsw-alias-label-primary));font-size:12.5px}
/* Assemblage technique : la légende des composants, à droite du modèle */
.kbbm-tech{display:grid;grid-template-columns:minmax(0,1fr) minmax(220px,300px);gap:12px;align-items:start}
.kbbm-tech .kbbm-view{min-width:0}
.kbbm-legend{display:flex;flex-direction:column;gap:6px;max-height:380px;overflow:auto;padding-right:2px}
.kbbm-legend-head{display:flex;align-items:baseline;gap:6px;font-size:10.5px;font-weight:650;color:#8a8a87}
.kbbm-legend-now{margin-left:auto;text-transform:none;letter-spacing:0;font-weight:600;color:#e1502a;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbbm-legend-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:5px}
.kbbm-legend-row{display:flex;gap:8px;padding:7px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);opacity:.62;transition:opacity .18s,border-color .18s}
.kbbm-legend-row.done{opacity:.85}
.kbbm-legend-row.on{opacity:1;border-color:#e1502a;box-shadow:0 0 0 1px rgba(225,80,42,.25)}
.kbbm-legend-n{flex:none;width:18px;height:18px;border-radius:50%;display:grid;place-items:center;font-size:10px;font-weight:700;background:rgba(0,0,0,.06);color:#5a6165}
.kbbm-legend-row.on .kbbm-legend-n{background:#e1502a;color:var(--dsw-alias-label-primary-foreground)}
.kbbm-legend-body{min-width:0}
.kbbm-legend-label{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbbm-legend-text{font-size:11px;line-height:1.35;color:var(--dsw-alias-label-secondary);margin-top:2px}
@media (max-width:620px){.kbbm-tech{grid-template-columns:minmax(0,1fr)}.kbbm-legend{max-height:none}}
@container (max-width:560px){.kbbm-tech{grid-template-columns:minmax(0,1fr)}.kbbm-legend{max-height:none}}
/* [/KB-BRICKS-MINIAPP-CSS] */




.kbs-wrap{display:flex;flex-direction:column;gap:14px}
.kbs-slide{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:24px 28px;display:flex;flex-direction:column;gap:14px;min-height:180px}
.kbs-heading{font-size:18px;font-weight:600;color:var(--dsw-alias-label-primary);line-height:1.35}
.kbs-body{font-size:14px;color:var(--dsw-alias-label-secondary);line-height:1.6;white-space:pre-wrap}
.kbs-notes{font-size:12.5px;color:var(--dsw-alias-label-secondary);border-top:1px solid var(--dsw-alias-border-l1);padding-top:10px;line-height:1.5;opacity:.8}
.kbs-speaker{font-size:12px;font-weight:500;color:var(--dsw-alias-brand-primary);letter-spacing:.03em}
.kbs-timing{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--dsw-alias-label-secondary);opacity:.6}
/* Barre de progression dans la sidebar */
.kbp-bar{margin:8px 10px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:6px}
.kbp-title{font-size:11px;font-weight:500;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;justify-content:space-between}
.kbp-pct{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--dsw-alias-brand-primary);font-weight:600}
.kbp-track{height:4px;border-radius:2px;background:var(--dsw-alias-border-l1);overflow:hidden}
.kbp-fill{height:100%;border-radius:2px;background:var(--dsw-alias-brand-primary);transition:width .4s ease}
.kbp-detail{font-size:10.5px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
/* ── Résumé et fiche : lecture, plus un mode révision (rappel actif) */
.kb6-pop-host{display:contents}
.kb6-popwrap{position:fixed;inset:0;z-index:80;display:flex;justify-content:flex-end}
/* Voile translucide FORCÉ (28/09) : le jeton --dsw-alias-bg-overlay résout
   ici à une couleur OPAQUE — il masquait entièrement la page au lieu de la
   laisser voir derrière le popup (« la page reste derrière », titre du geste). */
.kb6-popscrim{position:absolute;inset:0;background:rgba(9,11,16,.42)}
/* Popup détaché : marge et coins arrondis au lieu du bandeau collé pleine
   hauteur (28/09 — « le popup ne s'affiche pas comme il faut »). */
.kb6-pop{position:relative;width:min(880px,72vw);height:calc(100% - 32px);margin:16px 16px 16px 0;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);border-radius:14px;display:flex;flex-direction:column;box-shadow:-16px 0 48px rgba(0,0,0,.28)}
/* Detail dialog resize handle (user request, 2026-10-13 recipe): a slim
   col-resize strip on the dialog's LEFT edge. */
.kb6-popresize{position:absolute;top:0;bottom:0;left:0;width:8px;z-index:3;cursor:col-resize;border-radius:14px 0 0 14px}
.kb6-popx.on{background:var(--dsw-alias-bg-layer-3);border-color:var(--dsw-alias-brand-primary)}
.kb6-pophead{display:flex;align-items:flex-start;gap:12px;padding:14px 18px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none}
.kb6-poptitle{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1}
.kb6-popname{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:14px;font-weight:700;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb6-popsub{font-size:11px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb6-popx{background:transparent;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;padding:4px 9px;cursor:pointer;flex:none}
.kb6-popx:hover{border-color:var(--dsw-alias-border-l2)}
.kb6-popactions{display:flex;align-items:center;gap:6px;flex:none}
/* Bandeau « origine » (28/09) : chat et section qui ont livré le fichier */
.kb6-origin{margin:10px 18px 0;padding:8px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));font-size:12px;color:var(--dsw-alias-label-secondary);flex:none}
.kb6-origin-line{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-weight:600;color:var(--dsw-alias-label-primary)}
.kb6-origin-excerpt{margin-top:4px;font-size:11.5px;line-height:1.45;color:var(--dsw-alias-label-secondary);word-break:break-word}
.kb6-popbody{padding:16px 18px 30px;overflow-y:auto;min-height:0;flex:1}
.kb6-popbody .kb6-frame{height:min(78vh,760px)}
[data-kb="made-room"][data-kb-kind="made"]{border:1px solid var(--dsw-alias-border-l1);padding:14px}[data-kb="made-room"]:has(>.kb6-frame){padding:0!important;overflow:hidden!important}[data-kb="made-room"]>.kb6-frame{display:block;box-sizing:border-box;height:100%;border:0;border-radius:0}
/* Matrice déclaré/exécuté : une ligne = un rôle, colonnes alignées. */
.kb9-split{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:start;gap:18px;width:100%;max-width:none;box-sizing:border-box;padding:var(--kb-page-pt,24px) var(--kb-page-px,28px) var(--kb-page-pb,36px);padding-left:max(var(--kb-page-px,28px),calc((100% - 1184px) / 2));padding-right:max(var(--kb-page-px,28px),calc((100% - 1184px) / 2));max-height:100%;overflow-y:auto;min-height:0}
.kb9-tree{width:240px;flex:0 0 auto;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:18px;display:flex;flex-direction:column;padding:14px 10px 18px;gap:12px;max-height:calc(100vh - 150px)}
.kb9-col{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:18px}
.kb9-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:16px;overflow:hidden}
.kb9-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.kb9-empty{display:flex;flex-direction:column;align-items:center;gap:10px;padding:80px 24px;background:var(--dsw-alias-bg-layer-1);border:1px dashed var(--dsw-alias-border-l1);border-radius:18px;text-align:center;color:var(--dsw-alias-label-secondary)}
.kb9-emptyx{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:34px 24px;min-height:220px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:16px;text-align:center}
.kb9-emptyx-art{width:84px;height:62px;flex:none}
.kb9-emptyx-art .l{fill:var(--dsw-alias-bg-layer-1);stroke:var(--dsw-alias-label-tertiary);stroke-width:1.5;stroke-linejoin:round;stroke-linecap:round}
.kb9-emptyx-art path.l{fill:none}
.kb9-emptyx-art .f{fill:var(--dsw-alias-bg-layer-2);stroke:var(--dsw-alias-label-tertiary);stroke-width:1.5}
.kb9-emptyx-art .a{fill:var(--dsw-alias-label-primary);stroke:none}
.kb9-emptyx-art .p{fill:none;stroke:var(--dsw-alias-bg-layer-1);stroke-width:2;stroke-linecap:round}
.kb9-emptyx-t{margin-top:6px;font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kb9-emptyx-p{margin:0;max-width:42ch;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kb9-emptyx-b{margin-top:6px}
.kb9-bar{height:6px;border-radius:3px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.kb9-bar span{display:block;height:100%;background:var(--dsw-alias-brand-primary)}
.kba-page{display:flex;flex-direction:column;gap:26px;width:100%;max-width:none;box-sizing:border-box;padding:var(--kb-page-pt,24px) var(--kb-page-px,28px) var(--kb-page-pb,36px);padding-left:max(var(--kb-page-px,28px),calc((100% - 1124px) / 2));padding-right:max(var(--kb-page-px,28px),calc((100% - 1124px) / 2));max-height:100%;overflow-y:auto;min-height:0}
.kba-hero{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:24px;align-items:center}
.kba-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px}
.kba-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:12px;animation:kbaUp .4s ease both}
.kba-art{height:128px;border-radius:14px;background:var(--dsw-alias-bg-layer-2);position:relative;overflow:hidden;padding:12px;display:flex;flex-direction:column;gap:7px}
@keyframes kbaUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
/* ── Fiche « Partager » : popover ancré sous le bouton (repli centré), 380 px,
   rayon 14 ; tuiles d'icône 36 px ; badges d'état réel (Synchronisé / Local). ── */
.kbsp-overlay{position:fixed;inset:0;z-index:90}
.kbsp-overlay.center{display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.32);padding:16px}
.kbsp-card{box-sizing:border-box;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:14px;box-shadow:0 12px 32px rgba(0,0,0,.18);display:flex;flex-direction:column;overflow:hidden;outline:none;color:var(--dsw-alias-label-primary)}
.kbsp-overlay.anch .kbsp-card{position:fixed}
.kbsp-overlay.center .kbsp-card{width:min(380px,100%);max-height:min(640px,92vh)}
.kbsp-head{display:flex;align-items:flex-start;gap:4px;padding:14px 12px 8px 16px}
.kbsp-headtxt{flex:1;min-width:0}
.kbsp-title{margin:0;font-size:16px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbsp-sub{margin-top:2px;font-size:12px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbsp-ibtn{border:none;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;border-radius:10px;min-width:28px;height:28px;padding:0 6px;display:inline-flex;align-items:center;justify-content:center;flex:none;font:inherit;font-size:12px}
.kbsp-ibtn:hover:enabled,.kbsp-ibtn.on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kbsp-ibtn:disabled{opacity:.5;cursor:default}
.kbsp-body{display:flex;flex-direction:column;gap:8px;padding:4px 16px 12px;overflow-y:auto;min-height:0}
.kbsp-rows{display:flex;flex-direction:column;gap:4px}
.kbsp-row{display:flex;align-items:center;gap:12px;padding:8px;border:1px solid transparent;border-radius:10px;background:transparent;cursor:pointer;text-align:start;width:100%;color:inherit;font:inherit}
.kbsp-row:hover:enabled{background:var(--dsw-alias-bg-layer-2)}
.kbsp-row:disabled{opacity:.55;cursor:default}
.kbsp-row.on{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.kbsp-tile{width:36px;height:36px;border-radius:10px;flex:none;display:inline-flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.kbsp-row.on .kbsp-tile{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.kbsp-ini{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbsp-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.kbsp-lab{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary);display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.kbsp-rsub{font-size:12px;line-height:1.4;color:var(--dsw-alias-label-secondary)}
.kbsp-chk{flex:none;display:inline-flex;color:var(--dsw-alias-label-primary)}
.kbsp-badge{display:inline-flex;align-items:center;padding:1px 7px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);font-size:11px;font-weight:600;line-height:16px;color:var(--dsw-alias-label-secondary)}
.kbsp-b-sync{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.kbsp-soon{display:inline-flex;align-items:center;padding:1px 7px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);font-size:11px;font-weight:600;line-height:16px;color:var(--dsw-alias-label-secondary)}
.kbsp-box{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2)}
.kbsp-boxh{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbsp-boxtxt{font-size:12px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.kbsp-hint{font-size:12px;line-height:1.45;color:var(--dsw-alias-label-secondary);padding:0 2px}
.kbsp-msg{font-size:12px;line-height:1.45;padding:8px 10px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);word-break:break-word}
.kbsp-msg-ok{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
.kbsp-msg-err{color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 85%,var(--dsw-alias-label-primary));border-color:var(--dsw-alias-state-error-primary)}
.kbsp-link{font-size:12px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 2px}
.kbsp-foot{padding:10px 16px 16px}
.kbsp-wide{width:100%;display:inline-flex;align-items:center;justify-content:center;gap:6px}
.kbsp-wide:disabled{opacity:.5;cursor:default}
.kbsp-whatrow{display:flex}
.kbsp-what{display:inline-flex;align-items:center;gap:6px;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;padding:2px 0;border-radius:10px}
.kbsp-what:hover,.kbsp-what.on{color:var(--dsw-alias-label-primary)}
.kbsp-sel{flex:none;height:36px;max-width:132px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;padding:0 6px;cursor:pointer}
.kbsp-sel:disabled{opacity:.55;cursor:default}
.kbsp-members{display:flex;flex-direction:column;gap:2px;max-height:180px;overflow-y:auto}
.kbsp-member{display:flex;align-items:center;gap:10px;padding:6px 2px}
.kbsp-av{width:28px;height:28px;border-radius:10px;flex:none;display:inline-flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:12px;font-weight:600}
.kbsp-mname{flex:1;min-width:0;font-size:13px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbsp-you{color:var(--dsw-alias-label-secondary)}
.kbsp-mrole{flex:none;font-size:12px;color:var(--dsw-alias-label-secondary);padding-inline-end:8px}
.kbsp-teamrow{display:flex;align-items:center;gap:12px;padding:8px 0 0;border-top:1px solid var(--dsw-alias-border-l1);margin-top:2px}
.kbsp-teamrow.off{opacity:.6}
@media (max-width:600px){.kbsp-sel{flex:1;max-width:none}}
`), 'kybers: mockup v7 styles')
    ctx.effect(() => styles.insert(`
/* The Publish button of a page of the Creations and its dialog (KbPublishDialog); the card, head and body are the Share dialog's (.kbsp-*). */
.kb6-pubbtn{display:inline-flex;align-items:center;gap:6px}
.kb6-pubbtn.live{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.kb6-online{display:inline-flex;align-items:center;gap:5px;flex:none;border-radius:999px;padding:2px 8px;font-size:10px;font-weight:700;letter-spacing:.03em;color:var(--dsw-alias-state-success-primary);border:1px solid var(--dsw-alias-state-success-primary)}
.kb6-online-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-success-primary)}
.kb6-card{position:relative}
.kb6-online-float{position:absolute;right:8px;bottom:8px;background:var(--dsw-alias-bg-layer-1);pointer-events:none}
.kbpb-card{width:min(400px,calc(100vw - 24px))}
.kbpb-label{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbpb-addr{display:flex;align-items:center;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow:hidden}
.kbpb-addr:focus-within{outline:1px solid var(--dsw-alias-brand-primary)}
.kbpb-addr.bad{border-color:var(--dsw-alias-state-error-primary)}
.kbpb-addr input{flex:1;min-width:0;height:36px;border:none;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;padding:0 4px 0 10px;outline:none}
.kbpb-addr span{flex:none;padding:0 10px 0 0;font-size:13px;color:var(--dsw-alias-label-secondary)}
.kbpb-fact{display:flex;align-items:flex-start;gap:8px;font-size:12px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.kbpb-fact svg{flex:none;margin-top:2px}
.kbpb-foot{display:flex;gap:8px;padding:10px 16px 16px}
.kbpb-foot .kb6-btn{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px}
.kbpb-row{display:flex;gap:8px;flex-wrap:wrap}
.kbpb-row .kb6-btn{display:inline-flex;align-items:center;gap:6px}
.kbpb-url{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);word-break:break-all;text-decoration:none}
a.kbpb-url:hover{text-decoration:underline}
.kbpb-ok{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:var(--dsw-alias-state-success-primary)}
.kbpb-wait{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--dsw-alias-label-secondary);padding:12px 0}
.kbpb-wait svg{animation:kbpb-spin 1s linear infinite}
@keyframes kbpb-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.kbpb-wait svg{animation:none}}
.kbpb-pages{display:flex;flex-direction:column;gap:4px}
.kbpb-prow{display:flex;align-items:center;gap:8px;justify-content:space-between}
.kbpb-pname{min-width:0;flex:1;font-size:13px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbpb-danger{background:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 78%,#000);color:#fff;border-color:transparent}
.kbpb-danger:hover{filter:brightness(1.06)}
`), 'kybers: publish styles')
    ctx.effect(() => styles.insert(`
/* The canvas of a workflow and of a run (KbFlowCanvas). Colours of a style are custom properties on its class; a rule below reads them. */
.kbfc,.kbfc-sample{--cv-bg:var(--dsw-alias-bg-layer-1);--cv-dot:color-mix(in srgb,var(--dsw-alias-label-primary) 13%,transparent);--nd-bg:var(--dsw-alias-bg-layer-2);--nd-line:var(--dsw-alias-border-l2);--nd-ink:var(--dsw-alias-label-primary);--nd-sub:var(--dsw-alias-label-tertiary);--wire:var(--dsw-alias-label-tertiary);--wire-dim:var(--dsw-alias-border-l2);--chip:var(--dsw-alias-bg-base);--lbl:var(--dsw-alias-bg-layer-2);--ok:var(--dsw-alias-state-success-primary);--bad:var(--dsw-alias-state-error-primary);--wait:var(--dsw-alias-state-warn-primary);--sh:rgba(0,0,0,.25)}
.kbfc-th-nr{--cv-bg:#F0F0EE;--cv-dot:#D8D8D4;--nd-bg:#DDE6EF;--nd-line:#8FA6BE;--nd-ink:#1D2630;--nd-sub:#4C5A69;--wire:#8A8A86;--wire-dim:#C9C9C4;--chip:rgba(255,255,255,.7);--lbl:#F8F8F6}
.kbfc-th-bp{--cv-bg:#0C2A4B;--cv-dot:#1C4A7A;--nd-bg:#103B69;--nd-line:#4FB3E8;--nd-ink:#E6F4FF;--nd-sub:#9CC9EA;--wire:#7FD0FF;--wire-dim:#2D6196;--chip:rgba(127,208,255,.14);--lbl:#0C2A4B}
.kbfc-th-pp{--cv-bg:#F6F1E6;--cv-dot:#DDD3BD;--nd-bg:#FFFDF8;--nd-line:#8C7F66;--nd-ink:#2D281E;--nd-sub:#7A6F58;--wire:#6B5F4A;--wire-dim:#CBBFA4;--chip:#F0E8D6;--lbl:#F6F1E6}
.kbfc-th-sf{--cv-bg:#F7F7F8;--cv-dot:#DDDCE3;--nd-bg:#FFFFFF;--nd-line:#E6E4EE;--nd-ink:#1B1B22;--nd-sub:#6E6C7A;--wire:#B4B2C0;--wire-dim:#D9D8E0;--chip:#F3F2F7;--lbl:#EFEEF4}
.kbfc-th-lg{--cv-bg:#F4F6FA;--cv-dot:#D9DFEA;--nd-bg:#FFFFFF;--nd-line:#E3E7EF;--nd-ink:#14161C;--nd-sub:#667085;--wire:#3B82F6;--wire-dim:#BFD3F5;--chip:#F1F3F8;--lbl:#FFFFFF}
.kbfc-th-at{--cv-bg:#FBF8F3;--cv-dot:#EADFD0;--nd-bg:#FFFFFF;--nd-line:#E2D8C8;--nd-ink:#2E2418;--nd-sub:#8A7C69;--wire:#8A7C69;--wire-dim:#E0D6C6;--chip:#F5EFE5;--lbl:#FBF8F3}
.kbfc-th-jy{--cv-bg:#FAFAFA;--cv-dot:transparent;--nd-bg:#FFFFFF;--nd-line:#ECECEC;--nd-ink:#1F1F1F;--nd-sub:#777777;--wire:#4A4A4A;--wire-dim:#D4D4D4;--chip:#F4F4F4;--lbl:#FFFFFF}
.kbfc-th-mx{--cv-bg:#E9EFF3;--cv-dot:#C7D2DA;--nd-bg:#FFFFFF;--nd-line:#E1E7EC;--nd-ink:#15191D;--nd-sub:#6B7680;--wire:#3FBF7F;--wire-dim:#BFD0C8;--chip:#F1F4F6;--lbl:#FFFFFF}
/* The light styles keep their look in a dark app: each has a dark twin (same character, same wire colour where it carries the style), read from the app's own scheme. « bp » is dark already. */
html[data-kb-theme="dark"] .kbfc-th-nr{--cv-bg:#17191C;--cv-dot:#2A2E33;--nd-bg:#222B35;--nd-line:#4A6078;--nd-ink:#E6EDF4;--nd-sub:#9AA8B7;--wire:#8A98A6;--wire-dim:#3A4350;--chip:rgba(255,255,255,.08);--lbl:#1B1E22}
html[data-kb-theme="dark"] .kbfc-th-pp{--cv-bg:#1E1B15;--cv-dot:#38322A;--nd-bg:#27231B;--nd-line:#8C7F66;--nd-ink:#EFE7D6;--nd-sub:#B3A78E;--wire:#B8A98C;--wire-dim:#4A4333;--chip:#322C22;--lbl:#1E1B15}
html[data-kb-theme="dark"] .kbfc-th-sf{--cv-bg:#17171B;--cv-dot:#2A2A32;--nd-bg:#202026;--nd-line:#33333D;--nd-ink:#ECECF2;--nd-sub:#9A98A8;--wire:#6C6A7C;--wire-dim:#3A3A45;--chip:#2A2A33;--lbl:#26262E}
html[data-kb-theme="dark"] .kbfc-th-lg{--cv-bg:#14171C;--cv-dot:#262B34;--nd-bg:#1D2128;--nd-line:#2E3440;--nd-ink:#EAEDF3;--nd-sub:#8E98AB;--wire:#5B9BFF;--wire-dim:#2A4470;--chip:#262B35;--lbl:#1D2128}
html[data-kb-theme="dark"] .kbfc-th-at{--cv-bg:#1D1A16;--cv-dot:#352F27;--nd-bg:#26221C;--nd-line:#4A4236;--nd-ink:#F1E9DC;--nd-sub:#A89A86;--wire:#A89A86;--wire-dim:#463F34;--chip:#312C24;--lbl:#1D1A16}
html[data-kb-theme="dark"] .kbfc-th-jy{--cv-bg:#161616;--cv-dot:transparent;--nd-bg:#1F1F1F;--nd-line:#2E2E2E;--nd-ink:#F2F2F2;--nd-sub:#9A9A9A;--wire:#BDBDBD;--wire-dim:#3C3C3C;--chip:#2A2A2A;--lbl:#1F1F1F}
html[data-kb-theme="dark"] .kbfc-th-mx{--cv-bg:#141A1E;--cv-dot:#27323A;--nd-bg:#1C242A;--nd-line:#2D3A43;--nd-ink:#E7EEF2;--nd-sub:#8A99A5;--wire:#3FBF7F;--wire-dim:#2F5446;--chip:#25303A;--lbl:#1C242A}
.kbfc-k-trg{--k:var(--dsw-alias-state-warn-primary)}
.kbfc-k-hook{--k:var(--dsw-alias-state-warn-primary)}
.kbfc-k-act{--k:var(--dsw-alias-state-success-primary)}
.kbfc-k-ai{--k:var(--dsw-alias-state-business-primary)}
.kbfc-k-gry{--k:var(--dsw-alias-label-tertiary)}
.kbfc-k-conn{--k:color-mix(in srgb,var(--dsw-alias-state-business-primary) 45%,var(--dsw-alias-state-success-primary))}
.kbfc{position:relative;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;overflow:hidden;background-color:var(--cv-bg);min-height:300px}
.kbfc-scr{position:absolute;inset:0;overflow:auto;display:flex;background-image:radial-gradient(var(--cv-dot) 1px,transparent 1px);background-size:20px 20px;background-attachment:local}
.kbfc-vpw{position:relative;margin:auto;flex:none}
.kbfc-vp{position:absolute;left:0;top:0;transform-origin:0 0}
.kbfc-wires{position:absolute;inset:0;overflow:visible;pointer-events:none}
.kbfc-labs{position:absolute;inset:0;pointer-events:none}
.kbfc-wire,.kbfc-arr{--wc:var(--wire)}
.kbfc-wire{fill:none;stroke:var(--wc);stroke-width:1.8;stroke-linejoin:round}
.kbfc-arr{fill:var(--wc);stroke:none}
.kbfc-el{position:absolute;transform:translate(-50%,-50%);font-size:11px;line-height:1;padding:4px 8px;border-radius:99px;background:var(--lbl);border:1px solid var(--wire-dim);color:var(--nd-sub);white-space:nowrap;font-weight:500}
.kbfc-el.ok{color:var(--ok);border-color:var(--ok)}
.kbfc-el.bad{color:var(--bad);border-color:var(--bad)}
/* a card */
.kbfc-nd{position:absolute;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;gap:6px;padding:10px 12px;background:var(--nd-bg);border:1.5px solid var(--nd-line);border-radius:14px;color:var(--nd-ink);text-align:start;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}
.kbfc-nd:hover{border-color:var(--k)}
.kbfc-nd:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kbfc-nd.sel{border-color:var(--k);box-shadow:0 0 0 3px color-mix(in srgb,var(--k) 22%,transparent)}
.kbfc-nd.skip{opacity:.5}
.kbfc-nd.bad{border-color:var(--bad)}
.kbfc-nd:active{cursor:grabbing}
.kbfc-nd .kbfc-kl,.kbfc-nd .kbfc-ds,.kbfc-nd .kbfc-st3,.kbfc-nd .kbfc-sd,.kbfc-nd .kbfc-kd{display:none}
.kbfc-top{display:flex;gap:9px;align-items:flex-start}
.kbfc-ic{width:28px;height:28px;border-radius:8px;display:grid;place-items:center;background:color-mix(in srgb,var(--k) 18%,transparent);color:var(--k);flex:none;font-size:12px;font-weight:600;font-family:ui-monospace,Menlo,monospace}
.kbfc-tt{min-width:0;flex:1;display:flex;flex-direction:column}
.kbfc-tt b{font-size:13px;line-height:1.28;font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.kbfc-ft{display:flex;gap:5px;align-items:center;flex-wrap:nowrap;overflow:hidden}
.kbfc-ch{font-size:11px;line-height:1;padding:4px 7px;border-radius:99px;background:var(--chip);color:var(--nd-sub);white-space:nowrap;font-weight:500;display:inline-flex;gap:4px;align-items:center;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.kbfc-dot{width:7px;height:7px;border-radius:50%;background:var(--ok);flex:none}
.kbfc-dot.bad{background:var(--bad)}
.kbfc-dot.skip{background:var(--wire-dim)}
.kbfc-pt{position:absolute;top:50%;width:10px;height:10px;margin-top:-5px;border-radius:50%;background:var(--nd-bg);border:2px solid var(--wire);box-sizing:border-box}
.kbfc-pt.pi{left:-6px}
.kbfc-pt.po{right:-6px}
.kbfc-sd{position:absolute;top:-5px;inset-inline-end:-5px;width:12px;height:12px;border-radius:50%;border:2px solid var(--nd-bg);background:var(--ok);box-sizing:border-box}
.kbfc-sd.bad{background:var(--bad)}
.kbfc-sd.skip{background:var(--wire-dim)}
/* the tools, the style menu, the hint */
.kbfc-tools{position:absolute;top:10px;inset-inline-end:10px;z-index:6;display:flex;gap:6px;align-items:center}
.kbfc-tb{height:28px;min-width:28px;padding:0 8px;border-radius:8px;border:1px solid transparent;background:color-mix(in srgb,var(--cv-bg) 60%,transparent);color:var(--nd-sub);display:inline-flex;align-items:center;justify-content:center;gap:6px;font:inherit;font-size:12px;cursor:pointer}
.kbfc-tb:hover,.kbfc-tb[aria-expanded="true"],.kbfc-tb[aria-pressed="true"],.kbfc-tb.on{background:var(--nd-bg);border-color:var(--nd-line);color:var(--nd-ink)}
.kbfc-tb:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.kbfc-tb span{white-space:nowrap}
.kbfc-sep{width:1px;height:16px;background:var(--nd-line);opacity:.5}
.kbfc-frame{overflow:visible;min-height:240px;flex:1;display:flex;flex-direction:column}
.kbfc-body{padding:46px 16px 36px;display:flex;flex-direction:column;gap:10px;flex:1;min-height:0}
.kbfc-note{position:absolute;bottom:10px;inset-inline-start:14px;font-size:12px;color:var(--nd-sub)}
.kbfc-note.top{top:10px;bottom:auto;z-index:5;min-width:160px;max-width:calc(100% - 340px);padding:4px 10px;border-radius:12px;background:var(--nd-bg);border:1px solid var(--nd-line);pointer-events:none}
.kbfc-menu{position:absolute;z-index:40;top:44px;inset-inline-end:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.25));padding:6px;width:min(520px,calc(100% - 20px));display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:2px;max-height:calc(100% - 54px);overflow:auto}
.kbfc-menu button{display:flex;gap:10px;align-items:center;width:100%;border:0;background:transparent;text-align:start;padding:7px 8px;border-radius:9px;color:inherit;font:inherit;cursor:pointer}
.kbfc-menu button:hover{background:var(--dsw-alias-bg-layer-2)}
.kbfc-menu button.on{background:var(--dsw-alias-bg-layer-2);box-shadow:0 0 0 1px var(--dsw-alias-border-l3)}
.kbfc-menu b{display:block;font-size:13px;font-weight:600}
.kbfc-menu small{display:block;font-size:11px;line-height:1.35;color:var(--dsw-alias-label-tertiary)}
.kbfc-sample{flex:none;border-radius:6px;border:1px solid var(--dsw-alias-border-l1)}
.kbfc-sample .bg{fill:var(--cv-bg)}
.kbfc-sample .nd{fill:var(--nd-bg);stroke:var(--wire);stroke-opacity:.55}
.kbfc-sample .wr{stroke:var(--wire);stroke-width:1.7;stroke-linecap:round}
.kbfc-hint{position:absolute;bottom:10px;inset-inline-end:10px;z-index:5;font-size:12px;padding:5px 10px;border-radius:99px;background:var(--nd-bg);border:1px solid var(--nd-line);color:var(--nd-sub);pointer-events:none}
/* Soft: a coloured kind pill on every card, thin wires */
.kbfc-th-sf .kbfc-nd{border-radius:16px;border-width:1px;padding:10px;gap:5px;justify-content:flex-start;box-shadow:0 1px 2px rgba(20,20,40,.05),0 6px 18px rgba(20,20,40,.05)}
.kbfc-th-sf .kbfc-nd .kbfc-kl{display:inline-flex;align-self:flex-start;gap:6px;align-items:center;padding:3px 10px 3px 7px;border-radius:99px;background:color-mix(in srgb,var(--k) 14%,var(--nd-bg));color:var(--k);font-size:11.5px;font-weight:600}
.kbfc-th-sf .kbfc-nd .kbfc-g{font-family:ui-monospace,Menlo,monospace;font-size:11px}
.kbfc-th-sf .kbfc-top .kbfc-ic{display:none}
.kbfc-th-sf .kbfc-ft{margin-top:auto}
.kbfc-th-sf .kbfc-wire{stroke-width:1.4}
/* Ledger: the card says what it is and what it does; dashed blue wires */
.kbfc-th-lg .kbfc-nd{border-radius:14px;border-width:1px;padding:10px;gap:8px;justify-content:flex-start;box-shadow:0 1px 2px rgba(16,24,40,.06)}
.kbfc-th-lg .kbfc-top{align-items:center}
.kbfc-th-lg .kbfc-ic{width:32px;height:32px;border-radius:9px;background:color-mix(in srgb,var(--k) 12%,var(--nd-bg))}
.kbfc-th-lg .kbfc-nd .kbfc-kd{display:block;font-size:11px;color:var(--nd-sub);margin-top:1px;font-style:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbfc-th-lg .kbfc-nd .kbfc-ds{display:block;background:var(--chip);border-radius:10px;padding:8px 10px;font-size:11.5px;line-height:1.4;color:var(--nd-sub);flex:1;min-height:0;overflow:hidden}
.kbfc-th-lg .kbfc-r{display:flex;gap:8px;align-items:center;margin-bottom:3px;font-size:11px;font-weight:600;color:var(--nd-ink)}
.kbfc-th-lg .kbfc-dx{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-style:normal}
.kbfc-th-lg .kbfc-ft{display:none}
.kbfc-th-lg .kbfc-pt{background:var(--wire);border-color:var(--nd-bg);width:9px;height:9px;margin-top:-4.5px}
.kbfc-th-lg .kbfc-wire{stroke-dasharray:6 5;stroke-width:1.6}
/* Atelier: warm paper, wires coloured by the kind of the step they leave */
.kbfc-th-at .kbfc-scr{background-image:linear-gradient(var(--cv-dot) 1px,transparent 1px),linear-gradient(90deg,var(--cv-dot) 1px,transparent 1px);background-size:40px 40px}
.kbfc-th-at .kbfc-nd{border-radius:14px;justify-content:center;box-shadow:0 1px 0 var(--cv-dot)}
.kbfc-th-at .kbfc-ft{display:none}
.kbfc-th-at .kbfc-ic{background:transparent}
.kbfc-th-at .kbfc-top{align-items:center}
.kbfc-th-at .kbfc-nd.sel{border-width:2.5px;box-shadow:0 0 0 5px color-mix(in srgb,var(--k) 14%,transparent)}
.kbfc-th-at .kbfc-nd .kbfc-sd{display:block}
.kbfc-th-at .kbfc-wire,.kbfc-th-at .kbfc-arr{--wc:var(--k)}
.kbfc-th-at .kbfc-wire{stroke-dasharray:5 5;stroke-width:1.8}
.kbfc-th-at .kbfc-el{background:var(--wire);color:var(--nd-bg);border-color:transparent;font-weight:600}
.kbfc-th-at .kbfc-el.ok{background:var(--ok);color:var(--nd-bg)}
.kbfc-th-at .kbfc-el.bad{background:var(--bad);color:var(--nd-bg)}
/* Journey: clean cards, smooth curves, an arrowhead on every wire */
.kbfc-th-jy .kbfc-scr{background-image:none}
.kbfc-th-jy .kbfc-nd{border:0;border-radius:12px;justify-content:center;box-shadow:0 1px 3px rgba(0,0,0,.08),0 8px 20px rgba(0,0,0,.05)}
.kbfc-th-jy .kbfc-ft{display:none}
.kbfc-th-jy .kbfc-top{align-items:center;gap:11px}
.kbfc-th-jy .kbfc-ic{width:34px;height:34px;border-radius:9px;background:var(--k);color:var(--nd-bg)}
.kbfc-th-jy .kbfc-tt b{font-weight:500;-webkit-line-clamp:3}
.kbfc-th-jy .kbfc-nd.sel{box-shadow:0 0 0 2px var(--nd-ink),0 8px 20px rgba(0,0,0,.08)}
.kbfc-th-jy .kbfc-pt{display:none}
.kbfc-th-jy .kbfc-nd .kbfc-sd{display:block;inset-inline-end:8px;top:8px}
.kbfc-th-jy .kbfc-wire{stroke-width:1.2}
.kbfc-th-jy .kbfc-el{border-color:var(--nd-line)}
/* Metrics: time, status and size on every card; dotted green wires */
.kbfc-th-mx .kbfc-nd{border:0;border-radius:8px;padding:10px 12px;gap:6px;justify-content:flex-start;box-shadow:0 1px 2px rgba(20,40,60,.08),0 6px 16px rgba(20,40,60,.06)}
.kbfc-th-mx .kbfc-top .kbfc-ic{display:none}
.kbfc-th-mx .kbfc-nd .kbfc-kd{display:block;font-size:11px;color:var(--nd-sub);font-style:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbfc-th-mx .kbfc-nd .kbfc-st3{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:auto;font-size:11px;color:var(--nd-sub)}
.kbfc-th-mx .kbfc-st3 i{display:block;font-style:normal}
.kbfc-th-mx .kbfc-st3 strong{display:block;font-size:12px;color:var(--nd-ink);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbfc-th-mx .kbfc-ft{display:none}
.kbfc-th-mx .kbfc-pt{display:none}
.kbfc-th-mx .kbfc-wire{stroke-width:3;stroke-dasharray:.1 7;stroke-linecap:round}
.kbfc-th-mx .kbfc-el{background:var(--ok);color:var(--nd-bg);border-color:transparent;font-weight:600;padding:5px 9px}
.kbfc-th-mx .kbfc-el.bad{background:var(--bad);color:var(--nd-bg)}
.kbfc-th-jy .kbfc-nd.bad,.kbfc-th-mx .kbfc-nd.bad{box-shadow:0 0 0 2px var(--bad)}
/* wire states win over every style */
.kbfc .kbfc-wire.ok{stroke:var(--ok);stroke-width:2.2}
.kbfc .kbfc-wire.bad{stroke:var(--bad);stroke-width:2.2}
.kbfc .kbfc-wire.dim{stroke:var(--wire-dim)}
.kbfc .kbfc-arr.ok{fill:var(--ok)}
.kbfc .kbfc-arr.bad{fill:var(--bad)}
.kbfc .kbfc-arr.dim{fill:var(--wire-dim)}
.kbfc-th-mx .kbfc-wire.dim{stroke-dasharray:.1 7}
/* a card that waits for someone, a card out of the crew that is highlighted, an app's logo (a white tile, as in the Journal's story) */
.kbfc .kbfc-wire.wait{stroke:var(--wait);stroke-width:2.2;stroke-dasharray:6 5}
.kbfc .kbfc-arr.wait{fill:var(--wait)}
.kbfc-nd.wait{border-color:var(--wait)}
.kbfc-dot.wait,.kbfc-sd.wait{background:var(--wait)}
.kbfc-nd.dim{opacity:.35}
.kbfc .kbfc-ic.logo{background:#fff;padding:4px;box-sizing:border-box;border:1px solid var(--nd-line)}
.kbfc .kbfc-ic.logo svg{width:100%;height:100%;display:block}
/* ── Automations module frame (moduleMode only): the same rail and header as the native app screens ── */
.kba-root.kba-module{--kba-accent:var(--kybernos-accent,var(--dsw-alias-brand-primary));display:flex;flex-direction:column;flex:1 1 auto;height:100%;min-height:0;max-height:100%;box-sizing:border-box;padding:24px 28px 12px;overflow:hidden;container:kba-area / inline-size}
.kba-module .kba-frame{position:relative;display:grid;grid-template-columns:248px minmax(0,1fr);flex:1 1 auto;min-height:0;min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-base,Canvas);overflow:hidden}
.kba-module .kba-frame>[data-kb="module-side"]{display:flex;flex-direction:column;min-height:0;min-width:0;background:color-mix(in srgb,var(--dsw-alias-label-primary) 3%,var(--dsw-alias-bg-base,Canvas));box-sizing:border-box}
.kba-module [data-kb="module-side"]>.ah{display:flex;align-items:center;flex:none;height:62px;padding:0 10px;gap:6px}
.kba-module [data-kb="module-side"]>.ah .appsw{display:flex;align-items:center;gap:9px;flex:1;min-width:0;height:44px;padding:0 10px;border-radius:10px;color:var(--dsw-alias-label-primary);font-size:15px;font-weight:600;letter-spacing:-.01em}
.kba-module [data-kb="module-side"]>.ah .appsw .kba-appico{width:22px;height:22px;border-radius:7px;display:grid;place-items:center;flex:none;background:var(--kba-accent);color:var(--dsw-alias-label-primary-foreground)}
.kba-module [data-kb="module-side"]>.ah .appsw span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kba-module [data-kb="module-side"]>nav{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;gap:3px;padding:4px 10px}
.kba-module [data-kb="module-side"]>nav>button.si{width:100%;height:37px;flex:none;display:flex;align-items:center;gap:11px;padding:0 11px;box-sizing:border-box;border:0;border-radius:10px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:14px;font-weight:450;line-height:1.2;text-align:left;cursor:pointer}
.kba-module [data-kb="module-side"]>nav>button.si:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.kba-module [data-kb="module-side"]>nav>button.si.on{background:color-mix(in srgb,var(--kba-accent) 12%,transparent);color:var(--kba-accent);font-weight:560}
.kba-module [data-kb="module-side"]>nav>button.si:focus-visible{outline:2px solid var(--kba-accent);outline-offset:-2px}
.kba-module [data-kb="module-side"]>nav>button.si>svg{flex:none}
.kba-module [data-kb="module-side"]>nav>button.si>span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kba-module .kba-sidecnt{flex:none;font-size:11.5px;font-weight:600;line-height:1.4;padding:1px 6px;border-radius:999px;background:color-mix(in srgb,var(--kba-accent) 14%,transparent);color:var(--kba-accent);font-variant-numeric:tabular-nums}
.kba-module [data-kb="module-side"]>nav>.kb-modacts{display:flex;flex:none;margin:2px 0 4px;padding:0}
.kba-module [data-kb="module-side"]>nav>.kb-modacts .kb-ask{display:flex;align-items:center;justify-content:flex-start;width:100%;height:37px;min-height:37px;padding:0 11px;gap:10px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-base,Canvas);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;font-weight:550;box-shadow:none;white-space:nowrap;cursor:pointer}
.kba-module [data-kb="module-side"]>nav>.kb-modacts .kb-ask:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kba-module [data-kb="module-side"]>nav>.kb-modacts .kb-ask>svg{flex:none;color:var(--kba-accent)}
.kba-module [data-kb="module-side"]>nav>.kb-modacts .kb-ask>span{display:inline;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;text-align:left}
.kba-module [data-kb="module-side"]>.sf{display:flex;align-items:center;gap:2px;flex:none;padding:6px 9px 9px;border-top:1px solid var(--dsw-alias-border-l1);margin-top:2px}
.kba-module [data-kb="module-side"]>.sf .swt{flex:1;min-width:0;height:38px;display:flex;align-items:center;gap:10px;padding:0 9px;margin:0;border:0;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13.5px;cursor:pointer;text-align:left}
.kba-module [data-kb="module-side"]>.sf .swt:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.kba-module [data-kb="module-side"]>.sf .swt>i{width:22px;height:22px;border-radius:7px;display:grid;place-items:center;flex:none;background:var(--kba-accent);color:var(--dsw-alias-label-primary-foreground)}
.kba-module [data-kb="module-side"]>.sf .swt>span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kba-module [data-kb="module-side"]>.sf .sf-fold{flex:none;width:36px;height:36px;display:grid;place-items:center;padding:0;border:0;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kba-module [data-kb="module-side"]>.sf .sf-fold:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.kba-module .kba-main{display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden}
.kba-module .kba-main>.hd{flex:none;height:66px;display:flex;align-items:center;gap:12px;padding:0 20px;box-sizing:border-box;border-bottom:1px solid var(--dsw-alias-border-l1);background:inherit;position:relative;z-index:2;min-width:0}
.kba-module .hd>h1.w{display:flex;align-items:center;gap:12px;margin:0;padding:0;min-width:0;font-size:22px;line-height:1.2;font-weight:500;letter-spacing:-.012em;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kba-module .hd>h1.w>.hi{width:36px;height:36px;border-radius:11px;display:grid;place-items:center;flex:none;background:color-mix(in srgb,var(--kba-accent) 14%,transparent);color:var(--kba-accent)}
/* The mobile shell already reserves its own menu row above this frame. */
.kba-module .hd>[data-kbmob-lead]{margin-top:0!important}
.kba-module .hd>h1.w>span{min-width:0;overflow:hidden;text-overflow:ellipsis}
.kba-module .hd>h1.w .kb6-helpbtn{width:36px;height:36px;border-radius:10px}
.kba-module .hd>h1.w .kb6-helpbtn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kba-module .hd>.sp{flex:1 1 auto;min-width:0}
.kba-module .kba-hdacts{display:flex;align-items:center;gap:8px;flex:none}
.kba-module .hd .kb8-primary,.kba-module .hd .kba-new-btn{display:inline-flex;align-items:center;gap:7px;height:36px;padding:0 14px;border-radius:10px;font-size:13.5px;font-weight:560;flex:none;white-space:nowrap}
.kba-module .kba-burger{display:none;flex:none;width:36px;height:36px;align-items:center;justify-content:center;padding:0;border:0;border-radius:10px;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}
.kba-module .kba-burger:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kba-module .kba-scrim{display:none}
.kba-module .kba-mbody{flex:1 1 auto;min-height:0;min-width:0;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;gap:14px;padding:18px 20px 24px;box-sizing:border-box}
.kba-module .kba-mbody>*{flex:0 0 auto;min-width:0}
.kba-module .kba-mbody>.kbld-row{margin:0}
.kba-module .kba-home{padding-bottom:8px}
.kba-module .kba-home-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.kba-module .kba-kpi{display:flex;flex-direction:column;gap:4px;padding:14px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);min-width:0}
.kba-module .kba-kpi-l{font-size:13px;color:var(--dsw-alias-label-secondary);overflow-wrap:break-word}
.kba-module .kba-kpi-v{font-size:24px;line-height:1.15;font-weight:600;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.kba-module .kba-controls{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.kba-module .kba-controls>.kb-bar-top{margin-inline-start:auto;flex:0 1 auto;max-width:100%;flex-wrap:wrap}
.kba-module .kba-controls>.kb-bar-line{order:0}
.kba-module .kba-onboard{flex:0 0 auto}
@container kba-area (width > 760px){
.kba-module.kba-side-mini .kba-frame{grid-template-columns:64px minmax(0,1fr)}
.kba-module.kba-side-mini [data-kb="module-side"]>.ah{padding:8px 0 4px;justify-content:center}
.kba-module.kba-side-mini [data-kb="module-side"]>.ah .appsw{flex:none;width:40px;height:38px;padding:0;margin:6px auto 4px;justify-content:center}
.kba-module.kba-side-mini [data-kb="module-side"]>.ah .appsw>span{display:none}
.kba-module.kba-side-mini [data-kb="module-side"]>nav{padding:4px 8px 2px;align-items:center}
.kba-module.kba-side-mini [data-kb="module-side"]>nav>button.si{width:40px;height:38px;padding:0;justify-content:center}
.kba-module.kba-side-mini [data-kb="module-side"]>nav>button.si>span,.kba-module.kba-side-mini .kba-sidecnt{display:none}
.kba-module.kba-side-mini [data-kb="module-side"]>nav>.kb-modacts{width:40px;margin:2px 0 4px}
.kba-module.kba-side-mini [data-kb="module-side"]>nav>.kb-modacts .kb-ask{width:40px;padding:0;justify-content:center}
.kba-module.kba-side-mini [data-kb="module-side"]>nav>.kb-modacts .kb-ask>span{display:none}
.kba-module.kba-side-mini [data-kb="module-side"]>.sf{flex-direction:column;gap:4px;padding:8px 0 10px}
.kba-module.kba-side-mini [data-kb="module-side"]>.sf .swt{flex:none;width:40px;height:38px;padding:0;justify-content:center;margin:0}
.kba-module.kba-side-mini [data-kb="module-side"]>.sf .swt>span{display:none}
}
@media (max-width:760px){.kba-root.kba-module{padding:0;height:100%}}
@container kba-area (max-width:760px){
.kba-module .kba-frame{grid-template-columns:minmax(0,1fr);border:0;border-radius:0}
.kba-module .kba-main{grid-column:1;grid-row:1}
.kba-module .kba-frame>[data-kb="module-side"]{position:absolute;inset:0 auto 0 0;width:280px;max-width:calc(100% - 44px);z-index:20;visibility:hidden;transform:translateX(-100%);transition:transform .18s ease,visibility .18s;background:var(--dsw-alias-bg-base,Canvas);box-shadow:0 12px 40px rgba(0,0,0,.28);border-right:1px solid var(--dsw-alias-border-l1)}
/* Make Home focusable in the opening frame, even after a desktop-to-phone resize. */
.kba-module.kba-drawer-open .kba-frame>[data-kb="module-side"]{transform:none;visibility:visible;transition-property:transform}
.kba-module .kba-burger{display:inline-grid;min-width:44px;min-height:44px}
.kba-module [data-kb="module-side"]>nav>button.si,
.kba-module [data-kb="module-side"]>nav>.kb-modacts .kb-ask,
.kba-module [data-kb="module-side"]>.sf .swt{min-height:44px}
.kba-module .kba-scrim{display:block;position:absolute;inset:0;z-index:10;padding:0;border:0;background:rgba(0,0,0,.32);cursor:pointer}
.kba-module .kba-main>.hd{height:auto;min-height:58px;padding:6px 10px;gap:5px;flex-wrap:wrap}
.kba-module .hd>h1.w{font-size:17px;gap:4px;flex:1 1 auto;white-space:normal;overflow:visible}
.kba-module .hd>h1.w>span{overflow:visible;text-overflow:clip;overflow-wrap:break-word}
.kba-module .hd>h1.w>.hi,.kba-module .hd>.sp{display:none}
.kba-module .kba-hdacts{margin-inline-start:auto}
.kba-module .hd .kba-new-btn{height:40px;padding:0 10px}
.kba-module [data-kb="module-side"]>.sf .sf-fold{display:none}
.kba-module .kba-mbody{padding:14px 14px 20px}
.kba-module .kba-home-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}
.kba-module .kba-home .kba-jrow{height:auto;min-height:52px;padding-block:10px}
.kba-module .kba-home .kba-jwhen{white-space:normal;text-align:end}
}
@container kba-area (max-width:340px){
.kba-module .kba-main>.hd{padding-inline:6px;column-gap:4px}
}
@media (prefers-reduced-motion:reduce){.kba-module .kba-frame>[data-kb="module-side"]{transition:none}}
`), 'kybers: styles automation canvas')
