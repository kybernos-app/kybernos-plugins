    // ── Onglet « Quality Score » de la fiche AI Team ────────────────────────
    // Chaque chiffre vient de l'hôte (`kybers/quality`) : faits de sessions
    // ordinaires (tours, outils, latences), runs de workflow, ledger du kyber
    // et pouces captés par CE plugin dans la barre d'actions. Aucune donnée de
    // démonstration : une source absente rend « — » ET la note qui l'explique
    // (Sources et réserves). Les deux boutons ouvrent un NOUVEAU chat
    // prérempli (rien ne part sans envoi) qui invoque la skill dédiée.
    // (Référencé par le routeur de la fiche et par `__testQualityTab`, posés
    // par la session « vedette » : cette définition complète le commit e11c74f.)
    // Cache les pouces natifs du shell (MessageFeedbackActions, occupant de
    // slot id « feedback ») : l'utilisateur garde UNE seule notation — demandé
    // explicitement. Portée : boutons dont le libellé accessible parle de
    // pouce / j'aime / like, HORS notre carte (data-kb-rating). Inerte si le
    // shell n'en pose aucun ; un attribut par bouton évite les retraitements.
    let kbPoucesNatifsObserver = null
    const kbPoucesNatifsReg = /like|dislike|pouce|j['’]aime|thumb|good response|bad response|helpful|bonne r[ée]ponse|mauvaise r[ée]ponse/i
    const kbCacherPoucesNatifs = () => {
      document.querySelectorAll('button').forEach((b) => {
        if (b.closest('[data-kb-rating]') !== null) return
        if (b.getAttribute('data-kb-pouce') === 'cache') return
        const l = (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')
        if (l.trim() !== '' && kbPoucesNatifsReg.test(l) === true) {
          b.setAttribute('data-kb-pouce', 'cache')
          b.style.display = 'none'
        }
      })
    }
    const kbActiverPoucesNatifs = () => {
      if (kbPoucesNatifsObserver !== null || typeof document === 'undefined') return
      kbCacherPoucesNatifs()
      kbPoucesNatifsObserver = new MutationObserver(() => kbCacherPoucesNatifs())
      kbPoucesNatifsObserver.observe(document.body, { childList: true, subtree: true })
    }
    // ── Badge de goal « Inactive Goal » → « Goal atteint » ─────────────────
    // Demande du 28/09/2026 : le bundle natif dsh-client-ui-goal (0.2.0) ne
    // connaît pas d'état « atteint » — un goal terminé reste affiché
    // « Inactive Goal », ce qui se lit comme une panne. Le plugin réécrit le
    // badge (barre au-dessus du composer ET carte de tour) quand son texte
    // exact est « Inactive Goal » : un attribut par nœud évite les
    // retraitements. « Ongoing » et « Paused » restent natifs. Inerte si le
    // shell ne pose aucun badge (aucune erreur possible).
    let kbGoalBadgeObserver = null
    const kbRenommerGoalBadge = () => {
      document.querySelectorAll('span, div').forEach((n) => {
        if (n.getAttribute('data-kb-goal-badge') === 'alias') return
        if (n.children.length !== 0) return
        const t = (n.textContent || '').trim()
        if (t !== 'Inactive Goal') return
        n.setAttribute('data-kb-goal-badge', 'alias')
        n.textContent = kbe('Goal achieved')
      })
    }
    const kbActiverGoalBadge = () => {
      if (kbGoalBadgeObserver !== null || typeof document === 'undefined') return
      kbRenommerGoalBadge()
      kbGoalBadgeObserver = new MutationObserver(() => kbRenommerGoalBadge())
      kbGoalBadgeObserver.observe(document.body, { childList: true, subtree: true })
    }
    // ── Actions de message révélées au survol du message ────────────────────
    // Demande du 27/09/2026 : copie, lecture, notation « How was this
    // result? », partage et usage ne s'affichent qu'en survol de la RÉPONSE de
    // l'agent (et plus d'espace avant le composer). Le shell ne sait révéler
    // qu'au survol de la rangée d'actions elle-même (`data-actions-reveal=
    // "hover"`) ou en permanence (`"always"` posé sur les fins de réponse) —
    // dsh-client-ui-chat, MessageIconActions.module.css. On aligne donc
    // « always » sur « hover », et un pont JS (délégation `mouseover`) marque
    // `data-kb-reveal` sur la rangée `turn-tail` du MÊME tour quand on survole
    // une rangée `assistant-step` : le CSS ne sait pas comparer deux attributs
    // frères (`data-chat-turn` du message vs de la queue). ⚠ `.xzv4MW_actions`
    // est le nom haché de MessageIconActions.module.css du moteur 0.1.7-rc.2 —
    // si une mise à jour du moteur déplace ce haché, la règle devient inerte
    // (aucune casse) et le haché est à relire.
    let kbActionsSurvolLigne = null
    let kbActionsSurvolPose = false
    const kbActionsSurvol = () => {
      if (kbActionsSurvolPose === true || typeof document === 'undefined') return
      kbActionsSurvolPose = true
      let tag = document.querySelector('style[data-kybernos="kb-actions-hover"]')
      if (tag === null) {
        tag = document.createElement('style')
        tag.dataset.kybernos = 'kb-actions-hover'
        tag.textContent = [
          // Espace respirant entre la fin du fil et le composer.
          '[data-chat-flow]::after{content:\'\';display:block;height:32px}',
          '@media (hover:hover){',
          '  [data-actions-reveal="always"] .xzv4MW_actions{opacity:0;transition:opacity 80ms}',
          '  [data-actions-reveal]:hover .xzv4MW_actions,',
          '  [data-actions-reveal]:focus-within .xzv4MW_actions,',
          '  [data-kb-reveal] .xzv4MW_actions,',
          '  [data-kb-keep] .xzv4MW_actions{opacity:1}',
          '}',
        ].join('\n')
        document.head.appendChild(tag)
      }
      // Délégation : chaque entrée de souris recalcule. Hors message assistant
      // (ou en glissant dans la rangée d'actions, où le :hover natif prend le
      // relais) on retire la marque ; sur un message assistant on la (re)pose
      // sur la queue du même tour.
      document.addEventListener('mouseover', (ev) => {
        // tap mode (the phone's Simple): the row is shown by a tap, and a touch also fires mouse events, which must not show it first
        if (document.documentElement.getAttribute('data-kb-msg-actions') === 'tap') return
        const cible = ev.target
        if (cible === null || typeof cible.closest !== 'function') return
        const ligne = cible.closest('[data-chat-flow-kind="assistant-step"]')
        if (ligne === null) {
          if (kbActionsSurvolLigne !== null) {
            kbActionsSurvolLigne.removeAttribute('data-kb-reveal')
            kbActionsSurvolLigne = null
          }
          return
        }
        const tour = ligne.getAttribute('data-chat-turn')
        let n = ligne.nextElementSibling
        let queue = null
        while (n !== null && n.getAttribute('data-chat-turn') === tour) {
          if (n.getAttribute('data-chat-flow-kind') === 'turn-tail') queue = n
          n = n.nextElementSibling
        }
        if (queue === null) return
        if (kbActionsSurvolLigne !== null && kbActionsSurvolLigne !== queue) {
          kbActionsSurvolLigne.removeAttribute('data-kb-reveal')
        }
        queue.setAttribute('data-kb-reveal', '1')
        kbActionsSurvolLigne = queue
      }, { passive: true })
    }
    // <kb-msg-actions-tap>
    // ── The actions under an answer, on a TAP (the phone's locked Simple preset) ────────────────────────────
    // Decision of the owner (2026-11-23): on the phone the row under the agent's answers (copy, read aloud, stars, branch, usage, report) is hidden by default and a tap on the
    // answer shows it; a second tap, or a tap elsewhere, hides it again. The mock-up is the reference ("gesture only": no hint line, no « ⋯ » dot). The mark is the one the
    // desktop hover uses (`data-kb-reveal` on the answer's `turn-tail` flow row), so the rating card's `data-kb-keep` keeps working. How the row is found (not by a hashed class:
    // `.xzv4MW_actions` is a CSS-module hash): the engine's own data attributes, read on 0.2.2-rc.5 in dsh-client-ui-chat (TurnTailNodeView.tsx, MessageIconActions.tsx):
    // the root of the tail is `[data-turn-tail]` and the assistant's row is its direct child `[data-clock="end"]` (the person's own row says `start`: since 2026-11-24 it is hidden
    // and shown by a tap on the person's message the same way, see KB_MA_MINE below). A turn that is still
    // streaming has no row yet (`closing` is null: the tail is drawn without it), so nothing is hidden, nothing can be shown, and the row comes out hidden at the end.
    // Off unless `html[data-kb-msg-actions="tap"]`, which a phone held in the hand sets (mock-up of 2026-11-26: Simple and Complete alike), and Simple mode on a small screen from the option
    // `messageActions: 'tap'` of the locked preset (kybernos-theme).
    const KB_MA_ATTR = 'data-kb-msg-actions'
    // the three ways the row is shown: the tap (the desktop hover's own mark), the rating card open (`data-kb-keep`), a field of the row focused
    const KB_MA_SHOWN = ['[data-kb-reveal]', '[data-kb-keep]', '[data-chat-flow-kind="turn-tail"]:focus-within']
    const KB_MA_ROW = '[data-turn-tail]:has(> [data-clock="end"])'
    const kbMaShown = (suffix) => KB_MA_SHOWN.map((s) => 'html[data-kb-msg-actions="tap"] ' + s + ' ' + KB_MA_ROW + suffix).join(',\n')
    // The person's OWN message has its row too (decision of the owner, 2026-11-24, item 31 of the mobile list): the time and the copy icon, `[data-clock="start"]`, drawn by the
    // engine's MessageIconActions inside the user bubble (MessageItem.tsx, UserStyleBubble: the root is the flow row `user`, or `steering`, and the row is in it, next to the text).
    // Same rule as the answer's row: hidden by default, shown by a tap on the message (the same mark, `data-kb-reveal`, on its flow row) or while a field of the row has focus.
    // A message still being sent (the local echo, outside any flow row) is hidden too and is replaced by the saved one a moment later, which is hidden as well: no flash of icons.
    const KB_MA_MINE = '[data-clock="start"]'
    const KB_MA_EDIT = '[data-kb="msg-edit"]'
    const KB_MA_USER = '[data-chat-flow-kind="user"],[data-chat-flow-kind="steering"]'
    const KB_MA_SHOWN_MINE = ['[data-kb-reveal]', ':is(' + KB_MA_USER + '):focus-within']
    const kbMaShownMine = (suffix) => KB_MA_SHOWN_MINE.map((s) => 'html[data-kb-msg-actions="tap"] ' + s + ' ' + KB_MA_MINE + suffix).join(',\n')
    // The row is 44 px high: the cap of its growth is 72 px, so the glide ends with the motion (a 240 px cap would be reached in 40 ms, a snap). A rated card (« thanks » and its tags
    // on a line of their own) or an open report form is taller: the cap is lifted for them, nothing is ever cut.
    const KB_MA_CSS = [
      '@media (prefers-reduced-motion:no-preference){',
      '  html[data-kb-msg-actions="tap"] ' + KB_MA_ROW + '{transition:max-height 220ms ease-out,opacity 160ms ease-out,transform 160ms ease-out,visibility 0s linear 220ms}',
      '  ' + kbMaShown('').replace(/\n/g, '\n  ') + '{transition-delay:0s}',
      '  html[data-kb-msg-actions="tap"] ' + KB_MA_MINE + '{transition:max-height 220ms ease-out,opacity 160ms ease-out,transform 160ms ease-out,visibility 0s linear 220ms}',
      '  ' + kbMaShownMine('').replace(/\n/g, '\n  ') + '{transition-delay:0s}',
      '}',
      'html[data-kb-msg-actions="tap"] ' + KB_MA_ROW + '{max-height:0;overflow:hidden;opacity:0;visibility:hidden;transform:translateY(-4px)}',
      kbMaShown('') + '{max-height:72px;opacity:1;visibility:visible;transform:none}',
      kbMaShown(':has(.kbq-rating-merci,[data-kb="report-form"])') + '{max-height:640px}',
      'html[data-kb-msg-actions="tap"] ' + KB_MA_MINE + '{max-height:0;overflow:hidden;opacity:0;visibility:hidden;transform:translateY(-4px)}',
      kbMaShownMine('') + '{max-height:72px;opacity:1;visibility:visible;transform:none}',
      'html[data-kb-msg-actions="tap"] ' + KB_MA_EDIT + '{display:inline-flex;align-items:center;gap:6px;min-height:44px;margin-inline-start:8px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:13.5px;cursor:pointer}',
      'html[data-kb-msg-actions="tap"] ' + KB_MA_EDIT + ' svg{flex:none}',
      // Cite joins the buttons of an answer's row: a 44 px touch zone like each of them (it is 36 px on a desktop row).
      'html[data-kb-msg-actions="tap"] .kbq-cite{width:44px;height:44px}',
    ].join('\n')
    /** Whether the page is in Simple mode: follows `kb-simple` when `data-kb-mode` is set, else accepts `kb-simple` or the legacy phone class `kb-kaby`. Never throws. */
    const kbMsgActionsSimple = (doc) => {
      try {
        const root = doc.documentElement
        const hasMode = typeof root.getAttribute === 'function' && root.getAttribute('data-kb-mode') !== null
        if (hasMode) return root.classList.contains('kb-simple')
        return root.classList.contains('kb-simple') || root.classList.contains('kb-kaby')
      } catch (e) { return false }
    }
    const KB_MA_MEDIA = '(max-width: 700px), (max-height: 500px) and (pointer: coarse)'
    /** The tap gesture belongs to the native phone app, or to a small/touch browser. Simple alone on a large desktop keeps the mouse hover. */
    const kbMsgActionsPhone = (doc, win) => {
      try {
        if (doc.documentElement.classList.contains('kb-kaby')) return true
        return typeof win.matchMedia === 'function' && win.matchMedia(KB_MA_MEDIA).matches === true
      } catch (e) { return false }
    }
    const KB_MA_FINGER = '(max-width: 600px) and (pointer: coarse), (max-height: 500px) and (pointer: coarse)'
    /** A phone held in the hand: the mock-up of 2026-11-26 hides the actions until a tap there, in Simple and Complete alike (the phone app's « Auto » is Complete). Never throws. */
    const kbMsgActionsFinger = (win) => { try { return typeof win.matchMedia === 'function' && win.matchMedia(KB_MA_FINGER).matches === true } catch (e) { return false } }
    /** What the page asks for: `'tap'` on a phone held in the hand (any mode), or in Simple mode on a small screen when the locked Simple preset says so; else null (a computer keeps the hover). Never throws. */
    const kbMsgActionsMode = (doc, win) => {
      try {
        if (kbMsgActionsFinger(win)) return 'tap'
        if (!kbMsgActionsSimple(doc) || !kbMsgActionsPhone(doc, win)) return null
        const lock = win.__KB_THEME_LOCKED__
        if (lock === undefined || lock === null || lock.v !== 1 || typeof lock.options !== 'function') return null
        const o = lock.options('locked-simple')
        return o !== null && typeof o === 'object' && o.messageActions === 'tap' ? 'tap' : null
      } catch (e) { return null }
    }
    // What counts as a tap on the text of an answer: a link, a button (the copy of a code block), a field, a card or a dialog is theirs, not ours.
    const KB_MA_OWN = 'a,button,input,textarea,select,summary,label,[role="button"],[role="link"],[role="menuitem"],[role="dialog"],[role="menu"],[role="listbox"],[contenteditable="true"],[data-kb-no-tap]'
    // What belongs to the open row even when it is drawn elsewhere (the rating card is a portal in <body>): a tap there does not hide the row.
    const KB_MA_KEEP = '.kbq-rating-pop,[data-kb-rating],[role="dialog"],[role="menu"],[role="listbox"]'
    /** The `turn-tail` flow row that carries the actions of the answer `ligne` belongs to (same turn, after it), or null: no row yet (still streaming), or none at all. */
    const kbMsgActionsTail = (ligne) => {
      const tour = ligne.getAttribute('data-chat-turn')
      let n = ligne.nextElementSibling
      let queue = null
      while (n !== null && n !== undefined && n.getAttribute('data-chat-turn') === tour) {
        if (n.getAttribute('data-chat-flow-kind') === 'turn-tail') queue = n
        n = n.nextElementSibling
      }
      return queue !== null && queue.querySelector('[data-turn-tail] > [data-clock="end"]') !== null ? queue : null
    }
    // Item 31 of the mobile list: Cite and Edit in the row that a tap shows. Cite is a button of the row under an answer (KbMsgCite, below), Edit is a button this block adds to the row of
    // the person's own message when a tap shows it: the engine draws that row (the time and the copy icon) and gives a bundle no slot there. Both put text in the composer through the
    // draft the new-chat cards use (`kbPrefillDraft`, which appends to an unsent draft and never submits).
    /** The text of the person's own message (its flow row without the row of actions, ours included), or null when it has none. Never throws. */
    const kbMsgMineText = (mien) => {
      try {
        const copie = mien.cloneNode(true)
        for (const x of Array.from(copie.querySelectorAll(KB_MA_MINE + ',' + KB_MA_EDIT))) x.remove()
        const t = String(copie.textContent || '').replace(/\u00a0/g, ' ').trim()
        return t === '' ? null : t
      } catch (e) { return null }
    }
    /** The text of the answer a row of actions belongs to: the last step of its turn that says something, as it is seen (`innerText`), or null. Never throws. */
    const kbMsgAnswerText = (tail) => {
      try {
        const tour = tail.getAttribute('data-chat-turn')
        for (let n = tail.previousElementSibling; n !== null && n !== undefined && n.getAttribute('data-chat-turn') === tour; n = n.previousElementSibling) {
          if (n.getAttribute('data-chat-flow-kind') !== 'assistant-step') continue
          const t = String(typeof n.innerText === 'string' ? n.innerText : (n.textContent || '')).replace(/\u00a0/g, ' ').trim()
          if (t !== '') return t
        }
      } catch (e) { /* no text */ }
      return null
    }
    /** A quotation for the composer: every line behind « > », cut at `max` characters on a space, and a blank line after it so the person writes below. '' when there is nothing to quote. Pure. */
    const kbMsgQuote = (text, max) => {
      const plat = String(text === null || text === undefined ? '' : text).replace(/\r/g, '').replace(/\u00a0/g, ' ').split('\n').map((l) => l.replace(/[ \t]+$/g, '')).join('\n').replace(/\n{3,}/g, '\n\n').trim()
      if (plat === '') return ''
      const cap = Number.isFinite(max) === true && max > 0 ? max : 1200
      const court = plat.length > cap ? plat.slice(0, cap).replace(/\s+\S*$/, '') + '\u2026' : plat
      return court.split('\n').map((l) => (l === '' ? '>' : '> ' + l)).join('\n') + '\n\n'
    }
    /** The behaviour, on a document and a window (the test gives it fakes). `opts` (optional): `edit(text)` puts a message back in the composer, `editLabel()` is the word on the button.
     *  `start()` returns what stops it. */
    const kbMsgActionsTap = (doc, win, opts) => {
      const root = doc.documentElement
      let open = null
      let down = null
      const edit = opts !== undefined && opts !== null && typeof opts.edit === 'function' ? opts : null
      const on = () => root.getAttribute(KB_MA_ATTR) === 'tap'
      const close = () => { if (open !== null) { open.removeAttribute('data-kb-reveal'); open = null } }
      /** The Edit button of the person's own message, added to the row the tap shows (once per row); a tap on it puts the text back in the composer. */
      const offerEdit = (mien) => {
        if (edit === null) return
        const rang = mien.querySelector(KB_MA_MINE)
        if (rang === null || rang.querySelector(KB_MA_EDIT) !== null) return
        const label = typeof edit.editLabel === 'function' ? String(edit.editLabel()) : 'Edit'
        const b = doc.createElement('button')
        b.setAttribute('type', 'button')
        b.setAttribute('data-kb', 'msg-edit')
        b.setAttribute('aria-label', label)
        b.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16z"/></svg>'
        const mot = doc.createElement('span')
        mot.textContent = label
        b.appendChild(mot)
        b.addEventListener('click', () => {
          const t = kbMsgMineText(mien)
          if (t === null) return
          try { edit.edit(t) } catch (e) { /* the message stays where it is */ }
          close()
        })
        rang.appendChild(b)
      }
      const show = (tail) => {
        if (open !== null && open !== tail) open.removeAttribute('data-kb-reveal')
        tail.setAttribute('data-kb-reveal', '1')
        open = tail
        const kind = tail.getAttribute('data-chat-flow-kind')
        if (kind === 'user' || kind === 'steering') offerEdit(tail)
      }
      const selected = () => { try { const s = win.getSelection(); return s !== null && s !== undefined && s.isCollapsed === false && String(s).length > 0 } catch (e) { return false } }
      const onDown = (ev) => { down = { t: Date.now(), x: ev.clientX, y: ev.clientY, sel: selected() } }
      const onClick = (ev) => {
        if (!on()) return
        const d = down
        down = null
        const cible = ev.target
        if (cible === null || cible === undefined || typeof cible.closest !== 'function') return
        // a long press, a drag, a selection (made now, or the tap that only ends it) is the person reading, not a tap on the answer
        if (selected() || (d !== null && (d.sel || Date.now() - d.t > 450 || Math.abs((ev.clientX || 0) - d.x) > 10 || Math.abs((ev.clientY || 0) - d.y) > 10))) return
        // the open row, and what it opened, are theirs; a report form being filled is not hidden by a tap elsewhere (its own buttons close it).
        // The person's own message holds its row next to its text, so for that one only a tap ON the row counts as inside (a tap on the text hides it).
        if (open !== null) {
          const mineOpen = open.getAttribute('data-chat-flow-kind') === 'user' || open.getAttribute('data-chat-flow-kind') === 'steering'
          if (open.contains(cible) && (mineOpen === false || cible.closest(KB_MA_MINE) !== null)) return
        }
        if (cible.closest(KB_MA_KEEP) !== null) return
        if (open !== null && open.querySelector('[data-kb="report-form"]') !== null) return
        const ligne = cible.closest('[data-chat-flow-kind="assistant-step"]')
        if (ligne === null) {
          // a tap on the person's own message: its row, the same way (a message with no row yet, or none at all, is a tap elsewhere)
          const mien = cible.closest(KB_MA_USER)
          if (mien === null || mien.querySelector(KB_MA_MINE) === null) { close(); return }
          if (cible.closest(KB_MA_OWN) !== null) return
          if (open === mien) close()
          else show(mien)
          return
        }
        if (cible.closest(KB_MA_OWN) !== null) return
        const tail = kbMsgActionsTail(ligne)
        if (tail === null) { close(); return }
        if (open === tail) close()
        else show(tail)
      }
      const apply = () => {
        const mode = kbMsgActionsMode(doc, win)
        if (mode === 'tap') {
          root.setAttribute(KB_MA_ATTR, 'tap')
          let tag = doc.querySelector('style[data-kybernos="kb-actions-tap"]')
          if (tag === null) { tag = doc.createElement('style'); tag.dataset.kybernos = 'kb-actions-tap'; tag.textContent = KB_MA_CSS; doc.head.appendChild(tag) }
        } else {
          root.removeAttribute(KB_MA_ATTR)
          close()
          const tag = doc.querySelector('style[data-kybernos="kb-actions-tap"]')
          if (tag !== null) tag.remove()
        }
      }
      return {
        apply,
        click: onClick,
        down: onDown,
        close,
        isOpen: () => open,
        start: () => {
          apply()
          const again = () => apply()
          doc.addEventListener('pointerdown', onDown, { capture: true, passive: true })
          doc.addEventListener('click', onClick, { passive: true })
          win.addEventListener('kb-locked-presets-ready', again)
          const medias = typeof win.matchMedia === 'function' ? [win.matchMedia(KB_MA_MEDIA), win.matchMedia(KB_MA_FINGER)] : []
          for (const m of medias) if (typeof m.addEventListener === 'function') m.addEventListener('change', again)
          return () => {
            doc.removeEventListener('pointerdown', onDown, { capture: true })
            doc.removeEventListener('click', onClick)
            win.removeEventListener('kb-locked-presets-ready', again)
            for (const m of medias) if (typeof m.removeEventListener === 'function') m.removeEventListener('change', again)
            root.removeAttribute(KB_MA_ATTR)
            close()
            const tag = doc.querySelector('style[data-kybernos="kb-actions-tap"]')
            if (tag !== null) tag.remove()
          }
        },
      }
    }
    // </kb-msg-actions-tap>
    // ── Carte « How was this result? » (5 étoiles) — remplace les pouces ────
    // Port validé par la maquette docs/handoff/notation-agent/maquette-v2 :
    // 5 étoiles ; Issue type demandé aux notes 1–3 SEULEMENT (règle lue sur
    // la source) ; Commentaire + consentement ; Passer / Envoyer ; la carte
    // confirme en place. Store dédié `kybers/quality-rating` (rating.jsonl),
    // un enregistrement par message — re-noter remplace. Aucune donnée de
    // démonstration : l'hôte refuse une note hors 1–5 et un type inconnu.
    const kbRatingEtats = new Map()
    // createPortal vit dans react-dom, PAS dans react : `React.createPortal`
    // est undefined et un appel direct fait lever le rendu (carte disparue,
    // constaté 27/09). On le cherche dans react-dom, repli React, repli null.
    const kbPortal = (() => {
      try {
        const dom = require('react-dom')
        if (dom !== null && dom !== undefined && typeof dom.createPortal === 'function') return dom.createPortal
      } catch (e) { /* pas de react-dom accessible */ }
      return (typeof React.createPortal === 'function') ? React.createPortal : null
    })()
    const KB_RATING_ISSUES = [
      { cle: 'wrong', cleLabel: 'kbui.rating.issue.wrong' },
      { cle: 'missed', cleLabel: 'kbui.rating.issue.missed' },
      { cle: 'incomplete', cleLabel: 'kbui.rating.issue.incomplete' },
      { cle: 'verbose', cleLabel: 'kbui.rating.issue.verbose' },
      { cle: 'format', cleLabel: 'kbui.rating.issue.format' },
      { cle: 'unsafe', cleLabel: 'kbui.rating.issue.unsafe' },
    ]
    const KbQualityRating = (props) => {
      const p = (props !== null && props !== undefined) ? props : {}
      const mid = (p.messageId !== null && p.messageId !== undefined) ? String(p.messageId) : ''
      const sid = String(p.sessionId === null || p.sessionId === undefined ? '' : p.sessionId)
      const pair = React.useState(kbRatingEtats.get(mid) || { note: 0, issue: '', comment: '', partage: true, envoye: false, ouvert: false })
      const etat = pair[0]
      const setEtat = pair[1]
      const pairE = React.useState(false)
      const envoi = pairE[0]
      const setEnvoi = pairE[1]
      const pairP = React.useState(null)
      const pos = pairP[0]
      const setPos = pairP[1]
      const racineRef = React.useRef(null)
      const maj = (morceau) => {
        const suivant = Object.assign({}, etat, morceau)
        kbRatingEtats.set(mid, suivant)
        setEtat(suivant)
      }
      React.useEffect(() => { kbActiverPoucesNatifs(); kbActiverGoalBadge(); kbActionsSurvol() }, [])
      // Le détail est un POPORTAL (rendu dans document.body, position fixed
      // au-dessus de la pastille) : aucun `overflow:hidden` d'un ancêtre de la
      // barre d'actions ne peut le rogner, et il ne recouvre jamais le
      // composer. Fermeture : ×, clic dehors, Escape, défilement/retaille.
      React.useEffect(() => {
        if (etat.ouvert !== true) return undefined
        const el = racineRef.current
        // Panneau ouvert : la rangée d'actions garde la main (data-kb-keep),
        // sinon le retrait de la souris fermerait la barre sous le panneau.
        const rangee = (el !== null && typeof el.closest === 'function') ? el.closest('[data-chat-anchor-key]') : null
        if (rangee !== null) rangee.setAttribute('data-kb-keep', '1')
        if (el !== null && typeof el.getBoundingClientRect === 'function') {
          const r = el.getBoundingClientRect()
          // Aligné sur le bord DROIT de la pastille (demande du 27/09), borné
          // à la fenêtre : le panneau s'ouvre vers la gauche, jamais hors écran.
          setPos({ gauche: Math.min(Math.max(8, r.right - 380), Math.max(8, window.innerWidth - 396)), bas: Math.max(8, window.innerHeight - r.top + 8) })
        }
        const dehors = (ev) => {
          const cible = ev.target
          if (cible !== null && typeof cible.closest === 'function' && cible.closest('[data-kb-rating], .kbq-rating-pop') !== null) return
          maj({ ouvert: false })
        }
        const echap = (ev) => { if (ev.key === 'Escape') maj({ ouvert: false }) }
        const bouge = () => maj({ ouvert: false })
        document.addEventListener('mousedown', dehors)
        document.addEventListener('keydown', echap)
        window.addEventListener('scroll', bouge, true)
        window.addEventListener('resize', bouge)
        return () => {
          if (rangee !== null) rangee.removeAttribute('data-kb-keep')
          document.removeEventListener('mousedown', dehors)
          document.removeEventListener('keydown', echap)
          window.removeEventListener('scroll', bouge, true)
          window.removeEventListener('resize', bouge)
        }
      }, [etat.ouvert === true])
      if (mid === '') return null
      // `noteForcee`: the thumbs-up of the phone sends a 5 at once, with nothing else (the state has not caught up with the tap yet, so the note travels as an argument).
      const envoyer = async (sansCommentaire, noteForcee) => {
        const note = noteForcee !== undefined ? noteForcee : etat.note
        if (envoi === true || note < 1) return
        setEnvoi(true)
        const via = noteForcee !== undefined ? 'pouces' : etat.via
        maj({ note, via, comment: sansCommentaire === true ? '' : etat.comment })
        try {
          if (typeof host !== 'undefined' && host !== null && typeof host.call === 'function') {
            await host.call('kybers/quality-rating', {
              sessionId: sid,
              messageId: mid,
              note,
              issue: note <= 3 && noteForcee === undefined ? etat.issue : '',
              comment: sansCommentaire === true ? '' : etat.comment,
              shared: etat.partage === true,
            })
          }
        } catch (e) { /* note visuelle ; l'état hôte dira si l'écriture a manqué */ }
        setEnvoi(false)
        maj({ note, via, envoye: true, ouvert: false })
      }
      // The thumbs-up sends at once, so the share box is shown AFTER it, ticked as it was sent (round 2, 2026-11-24): the person sees what the tap did and can untick it. The host keeps one row per
      // message (an upsert), so unticking sends the same rating again with `shared: false` and nothing of the first send stays shared.
      const changerPartage = async (partage) => {
        if (envoi === true) return
        setEnvoi(true)
        maj({ partage })
        try {
          if (typeof host !== 'undefined' && host !== null && typeof host.call === 'function') {
            await host.call('kybers/quality-rating', { sessionId: sid, messageId: mid, note: etat.note, issue: '', comment: '', shared: partage === true })
          }
        } catch (e) { /* the box shows what the person chose; the host state tells if the write missed */ }
        setEnvoi(false)
      }
      const etoile = (n) => h('button', {
        key: 'e' + n, type: 'button',
        className: 'kbq-rating-etoile' + (etat.note >= n ? ' on' : ''),
        title: kbt('kbui.rating.notation') + ' ' + n + ' / 5 — ' + kbt('kbui.rating.sens' + n),
        'aria-label': kbt('kbui.rating.notation') + ' ' + n + ' / 5',
        disabled: envoi === true, onClick: () => maj({ note: n, via: 'etoiles', ouvert: true, envoye: false }),
      }, Icon('star', 18))
      // The phone's rating (the Theme setting `rating`: `thumbs`, which the locked Simple preset asks for; owner's mock-up of 2026-11-24, list item 31): two thumbs instead of the five stars. Both are always drawn
      // and the page's CSS shows one of the two groups (`.kbq-rating-pouces` is hidden unless the Theme asks for it). Up is a 5 sent at once; down is a 1 and opens the same sheet as a low star (the
      // issue type, the comment, Skip / Submit), so nothing about what is stored changes: the host keeps a note from 1 to 5.
      const pouceOn = (sens) => etat.via === 'pouces' && (sens === 'up' ? etat.note === 5 : etat.note === 1) && (sens === 'up' ? etat.envoye === true : true)
      const pouce = (sens) => h('button', {
        key: 'p' + sens, type: 'button', 'data-kb': 'rating-' + (sens === 'up' ? 'thumb-up' : 'thumb-down'),
        className: 'kbq-rating-pouce' + (pouceOn(sens) ? ' on' : ''),
        title: kbt(sens === 'up' ? 'kbui.rating.thumbup' : 'kbui.rating.thumbdown'),
        'aria-label': kbt(sens === 'up' ? 'kbui.rating.thumbup' : 'kbui.rating.thumbdown'), 'aria-pressed': pouceOn(sens) ? 'true' : 'false',
        disabled: envoi === true, onClick: () => { if (sens === 'up') envoyer(true, 5); else maj({ note: 1, via: 'pouces', ouvert: true, envoye: false }) },
      }, Icon(sens === 'up' ? 'thumbsUp' : 'thumbsDown', 22))
      const tete = h('div', { className: 'kbq-rating-tete' },
        h('span', { className: 'kbq-rating-question' }, kbt('kbui.rating.question')),
        h('span', { className: 'kbq-rating-etoiles', role: 'radiogroup', 'aria-label': kbt('kbui.rating.notation') },
          [1, 2, 3, 4, 5].map(etoile)),
        h('span', { className: 'kbq-rating-pouces', role: 'group', 'aria-label': kbt('kbui.rating.notation') }, pouce('up'), pouce('down')))
      if (etat.envoye === true) {
        const issueChoisi = KB_RATING_ISSUES.filter((i) => i.cle === etat.issue)[0]
        return h('div', { className: 'kbq-rating', 'data-kb-rating': '1' },
          tete,
          h('div', { className: 'kbq-rating-merci' },
            h('span', { className: 'kbq-rating-tag ' + (etat.note >= 4 ? 'ok' : 'warn') }, etat.via === 'pouces' ? Icon(etat.note >= 4 ? 'thumbsUp' : 'thumbsDown', 14) : '★ ' + etat.note + ' / 5'),
            (issueChoisi ? h('span', { className: 'kbq-rating-tag' }, kbt(issueChoisi.cleLabel)) : null),
            (etat.via === 'pouces' && etat.note >= 4
              ? h('label', { className: 'kbq-rating-partage kbq-rating-partage-apres' },
                h('input', { type: 'checkbox', checked: etat.partage === true, disabled: envoi === true, onChange: (e) => changerPartage(e.target.checked) }),
                kbt('kbui.rating.partage'))
              : h('span', { className: 'kbq-rating-tag' }, kbt(etat.partage === true ? 'kbui.rating.partage.ok' : 'kbui.rating.partage.non'))),
            h('span', { className: 'kbq-rating-merci-titre' }, kbt('kbui.rating.merci'))))
      }
      const stylePop = pos !== null
        ? { left: pos.gauche + 'px', bottom: pos.bas + 'px' }
        : { left: '8px', bottom: '48px' }
      const panneau = h('div', { className: 'kbq-rating-pop', style: stylePop },
        h('div', { className: 'kbq-rating-pop-tete' },
          h('span', { className: 'kbq-rating-label' }, etat.via === 'pouces' ? kbt('kbui.rating.thumbdown') : kbt('kbui.rating.notation') + ' ' + etat.note + ' / 5'),
          h('button', {
            type: 'button', className: 'kbq-rating-fermer', title: '×',
            'aria-label': kbe('Close'), onClick: () => maj({ ouvert: false }),
          }, '×')),
        (etat.note <= 3 ? h('div', { className: 'kbq-rating-champ' },
          h('label', { className: 'kbq-rating-label', htmlFor: 'kbq-rating-issue-' + mid },
            kbt('kbui.rating.issue'), ' ', h('span', { className: 'kbq-rating-fac' }, kbt('kbui.rating.facultatif'))),
          h('select', {
            id: 'kbq-rating-issue-' + mid, className: 'kbq-rating-select',
            value: etat.issue, disabled: envoi === true,
            onChange: (e) => maj({ issue: e.target.value }),
          },
            h('option', { value: '' }, kbt('kbui.rating.issue.placeholder')),
            KB_RATING_ISSUES.map((i) => h('option', { key: i.cle, value: i.cle }, kbt(i.cleLabel))))
        ) : null),
        h('div', { className: 'kbq-rating-champ' },
          h('label', { className: 'kbq-rating-label', htmlFor: 'kbq-rating-comment-' + mid },
            kbt('kbui.rating.comment'), ' ', h('span', { className: 'kbq-rating-fac' }, kbt('kbui.rating.facultatif'))),
          h('textarea', {
            id: 'kbq-rating-comment-' + mid, className: 'kbq-rating-comment', rows: 2,
            placeholder: kbt('kbui.rating.comment.placeholder'), disabled: envoi === true,
            value: etat.comment, onChange: (e) => maj({ comment: e.target.value }),
          })),
        h('label', { className: 'kbq-rating-partage' },
          h('input', { type: 'checkbox', checked: etat.partage === true, disabled: envoi === true, onChange: (e) => maj({ partage: e.target.checked }) }),
          kbt('kbui.rating.partage')),
        h('div', { className: 'kbq-rating-pied' },
          h('button', { type: 'button', className: 'kbq-rating-btn', disabled: envoi === true, onClick: () => envoyer(true) }, kbt('kbui.rating.skip')),
          h('button', { type: 'button', className: 'kbq-rating-btn primary', disabled: envoi === true || etat.note < 1, onClick: () => envoyer(false) }, kbt('kbui.rating.submit'))))
      const veutPanneau = etat.note >= 1 && etat.ouvert === true && etat.envoye !== true && typeof document !== 'undefined'
      const panneauPose = (veutPanneau === true && kbPortal !== null)
        ? kbPortal(panneau, document.body)
        : (veutPanneau === true
            ? h('div', { className: 'kbq-rating-pop', style: { position: 'absolute', bottom: 'calc(100% + 8px)', left: '0', right: 'auto' } }, panneau.props.children)
            : null)
      return h('div', { className: 'kbq-rating', 'data-kb-rating': '1', ref: racineRef },
        tete,
        panneauPose)
    }
    // Cite (item 31): a button of the row under an answer. A tap puts the answer in the composer as a quotation (what the person had selected when the tap began, else the whole answer,
    // cut at 1200 characters), after what is already written there, and sends nothing.
    const KbMsgCite = (props) => {
      const p = (props !== null && props !== undefined) ? props : {}
      const sid = String(p.sessionId === null || p.sessionId === undefined ? '' : p.sessionId)
      const racine = React.useRef(null)
      const choisi = React.useRef('')
      const label = kbt('kbui.msg.cite')
      // The selection is taken when the finger goes down: a tap on a button may clear it before the click.
      const aDown = () => { try { const sel = window.getSelection(); choisi.current = (sel !== null && sel !== undefined && sel.isCollapsed === false) ? String(sel).trim() : '' } catch (e) { choisi.current = '' } }
      const aCiter = () => {
        const el = racine.current
        const tail = (el !== null && typeof el.closest === 'function') ? el.closest('[data-chat-flow-kind="turn-tail"]') : null
        const corps = choisi.current !== '' ? choisi.current : (tail !== null ? kbMsgAnswerText(tail) : null)
        choisi.current = ''
        const q = kbMsgQuote(corps, 1200)
        if (q === '') return
        kbPrefillDraft(q, 0, sid !== '' ? sid : undefined, true)
      }
      return h('button', { type: 'button', ref: racine, className: 'kbq-cite', 'data-kb': 'msg-cite', 'aria-label': label, title: label, onPointerDown: aDown, onClick: aCiter },
        h('svg', { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
          h('path', { d: 'M10 7 5 12l5 5M5 12h9a5 5 0 0 1 5 5v1' })))
    }
    const KB_QUALITY_DAYS = [7, 30, 90]
    const KbQualityTab = (props) => {
      const p = (props !== null && props !== undefined) ? props : {}
      const kyber = (p.kyber !== null && p.kyber !== undefined) ? p.kyber : null
      const kyberId = (kyber !== null && kyber.id !== null && kyber.id !== undefined && String(kyber.id).trim() !== '') ? String(kyber.id) : null
      const fige = (p.quality !== null && p.quality !== undefined) ? p.quality : null
      const pairD = React.useState(fige)
      const data = pairD[0]
      const setData = pairD[1]
      const pairE = React.useState(fige !== null ? 'pret' : 'chargement')
      const etat = pairE[0]
      const setEtat = pairE[1]
      const pairW = React.useState(30)
      const days = pairW[0]
      const setDays = pairW[1]
      const pairM = React.useState(false)
      const labOpen = pairM[0]
      const setLabOpen = pairM[1]
      React.useEffect(() => {
        if (fige !== null) return undefined
        if (typeof host === 'undefined' || host === null || typeof host.call !== 'function') { setEtat('vide'); return undefined }
        let mort = false
        setEtat('chargement')
        host.call('kybers/quality', { kyberId: kyberId, rootId: p.rootId, sessionId: p.sessionId, days: days }).then((r) => {
          if (mort === true) return
          if (r !== null && r !== undefined && r.ok === true) { setData(r); setEtat('pret') }
          else setEtat('erreur')
        }, () => { if (mort === false) setEtat('erreur') })
        return () => { mort = true }
      }, [days])
      // ── Les trois départs de chat : préremplis, jamais envoyés sans l'utilisateur.
      const cibleNom = (kyber !== null && ((kyber.name !== null && kyber.name !== undefined && String(kyber.name).trim() !== '') || kyberId !== null)) ? String(kyber.name || kyberId) : kbe('this team')
      const missionTxt = (kyber !== null && typeof kyber.mission === 'string' && kyber.mission.trim() !== '') ? kyber.mission.trim().slice(0, 300) : ''
      const lancerBoucle = () => {
        setLabOpen(false)
        kbStartChatText(kbe('Skill prompt-lab — “critical loop” mode. Target: ') + cibleNom + (missionTxt !== '' ? kbe(' (mission: ') + missionTxt + ')' : '') + kbe('.\nRun rounds: 1) ask me at most 3 framing questions; 2) draft a reference answer; 3) critique it against measurable criteria; 4) return the improved version. Repeat until a round adds nothing, then deliver the final copy-ready prompt.'))
      }
      const lancerDefi = () => {
        setLabOpen(false)
        kbStartChatText(kbe('Skill prompt-lab — “adversarial challenge” mode. Target: ') + cibleNom + kbe('.\nRun 3 models in relay: model A writes a first answer, model B sees A’s output and improves it, model C sees B’s output and produces the final version. Each model states its contribution in one line. Deliver the consolidated prompt and what the challenge changed.'))
      }
      const lancerMiner = () => {
        kbStartChatText(kbe('Skill feedback-miner — read ~/.dsh/kybernos/quality/feedback.jsonl (thumbs 👎 captured, ') + days + kbe(' last days; recover the message text from the session journals via messageId), group the causes into at most 3 problems, cite the sessions involved, then propose for each a concrete change to the prompt or skill (before/after).'))
      }
      const k = (data !== null && data !== undefined && data.kpis !== null && data.kpis !== undefined) ? data.kpis : null
      const ms = (v) => (v >= 1000 ? (Math.round(v / 100) / 10) + ' s' : String(v) + ' ms')
      const notes = (data !== null && data !== undefined && Array.isArray(data.notes) === true) ? data.notes : []
      const roles = (k !== null && Array.isArray(k.equipe.roles) === true) ? k.equipe.roles.slice(0, 5) : []
      const skillsTop = (k !== null && Array.isArray(k.skills.rows) === true) ? k.skills.rows.slice(0, 5) : []
      const score = (etat === 'pret' && data !== null && typeof data.score === 'number') ? data.score : null
      // The score per day the host returns; the line follows the real min/max so that 95 → 99 still shows.
      const tendance = (data !== null && data !== undefined && Array.isArray(data.tendance) === true) ? data.tendance.filter((x) => x !== null && x !== undefined && typeof x.score === 'number') : []
      const spark = (() => {
        if (tendance.length < 2) return null
        const vals = tendance.map((x) => x.score)
        const lo = Math.min.apply(null, vals)
        const hi = Math.max.apply(null, vals)
        const span = hi > lo ? hi - lo : 1
        const pts = tendance.map((x, i) => String(Math.round(2 + (i / (tendance.length - 1)) * 116)) + ',' + String(Math.round(21 - ((x.score - lo) / span) * 17)))
        return { pts: pts.join(' '), lo: lo, hi: hi }
      })()
      const plural = (n, one, many) => String(n) + (n > 1 ? many : one)
      // The five indicators of the score, each with its weight, its value out of 100 and what it was read from.
      const rows = k === null ? [] : [
        [kbe('Approval', 'Approbation'), String(k.approbation.up) + ' 👍 · ' + String(k.approbation.down) + ' 👎' + (k.approbation.up + k.approbation.down === 0 ? kbe(': no vote yet', ' : aucun vote') : ''), 30, k.approbation.pct],
        [kbe('Completion', 'Achèvement'), String(k.completion.ended) + kbe(' of ', ' sur ') + String(k.completion.runs) + (k.completion.source === 'tours' ? kbe(' turns', ' tours') : ' runs') + (k.completion.errors > 0 ? ' · ' + plural(k.completion.errors, kbe(' error recovered', ' erreur rattrapée'), kbe(' errors recovered', ' erreurs rattrapées')) : ''), 25, k.completion.pct],
        [kbe('Team effectiveness', 'Efficacité de l’équipe'), (k.equipe.roles || []).length === 0 ? kbe('no run ledger in the period', 'aucun registre d’exécution sur la période') : plural((k.equipe.roles || []).length, kbe(' active role', ' rôle actif'), kbe(' active roles', ' rôles actifs')), 20, k.equipe.pct],
        [kbe('Prompt/skill relevance', 'Pertinence prompt/skill'), plural(k.skills.calls, kbe(' call', ' appel'), kbe(' calls', ' appels')), 15, k.skills.pct],
        [kbe('Responsiveness', 'Réactivité'), k.reactivite.medianMs === null || k.reactivite.medianMs === undefined ? kbe('no sample', 'aucun échantillon') : kbe('median ', 'médiane ') + ms(k.reactivite.medianMs), 10, k.reactivite.score]
      ]
      const val = (v) => (typeof v === 'number' ? Math.max(0, Math.min(100, Math.round(v))) : null)
      const hbRow = (key, name, pc, sub) => h('div', { key: key, className: 'hb4' }, h('span', null, name), h('div', { className: 'meter' }, h('span', { style: { width: String(pc === null ? 0 : pc) + '%' } })), h('span', { className: 'sub' }, sub))
      return h('div', { 'data-kb': 'quality-root' },
        h('div', { className: 'ph', 'data-kb': 'team-page-head' },
          h('div', { className: 'grow' }, h('h2', null, kbe('Quality', 'Qualité')), h('p', null, kbe('A score out of 100, and what moves it.', 'Une note sur 100, et ce qui la fait bouger.'))),
          h('div', { className: 'seg', role: 'radiogroup', 'aria-label': kbe('Window', 'Fenêtre') },
            KB_QUALITY_DAYS.map((d) => h('button', { key: 'd' + d, type: 'button', role: 'radio', 'aria-checked': String(days === d), className: days === d ? 'on' : '', 'data-kb': 'quality-days-' + d, onClick: () => setDays(d) }, d + kbe(' d', ' j'))))),
        (etat === 'chargement' ? h('p', { className: 'sub' }, kbt('kbui.quality.loading')) : null),
        (etat === 'erreur' ? h('div', { className: 'banner bad', role: 'alert' }, Icon('triangleAlert', 16), h('span', null, kbe('The quality figures cannot be read. Restart Kybernos once, then open this page again.', 'Les chiffres de qualité ne se lisent pas. Redémarre Kybernos une fois, puis rouvre cette page.'))) : null),
        (etat === 'vide' ? h('p', { className: 'sub' }, kbe('Host unavailable: no real numbers can be shown.', 'Hôte indisponible : aucun vrai chiffre à montrer.')) : null),
        h('div', { className: 'qtop' },
          h('div', { className: 'c4 qring' },
            h('div', { className: 'ring', style: { '--p': score === null ? 0 : score } }, h('span', null, score === null ? '—' : String(score))),
            h('div', { className: 'sub', style: { textAlign: 'center', marginTop: '8px' } }, kbe('overall score', 'note globale')),
            (spark !== null ? h('svg', { width: 120, height: 24, viewBox: '0 0 120 24', style: { display: 'block', margin: '8px auto 0', color: 'var(--dsw-alias-label-tertiary)' }, 'aria-label': kbt('kbui.quality.tendance') + kbfSep() + spark.lo + ' → ' + spark.hi }, h('polyline', { points: spark.pts, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 })) : null)),
          h('div', { className: 'grow' }, h('div', { className: 'c4' }, rows.map((r) => h('div', { key: r[0], className: 'qrow' },
            h('span', { className: 'grow' }, h('strong', null, r[0]), h('span', { className: 'sub' }, r[1])),
            h('span', { className: 'qw' }, kbe('weight ', 'poids ') + r[2]),
            h('span', { className: 'qv' }, val(r[3]) === null ? '—' : String(val(r[3]))),
            h('div', { className: 'meter qm' }, h('span', { style: { width: String(val(r[3]) === null ? 0 : val(r[3])) + '%' } }))))))),
        h('div', { className: 'grid2' },
          h('div', { className: 'c4' },
            h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', null, kbe('Improve the answers', 'Améliorer les réponses')), h('p', null, 'Prompt Lab'))),
            h('p', { className: 'hint' }, kbe('Critique loop on recent answers, or a challenge between two models, then proposed changes to the instructions.', 'Boucle critique sur les réponses récentes, ou défi entre deux modèles, puis des changements proposés aux instructions.')),
            h('div', { className: 'vmenu' },
              h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'aria-expanded': String(labOpen === true), 'data-kb': 'quality-promptlab', onClick: () => setLabOpen(labOpen !== true) }, Icon('sparkles', 14), ' ' + kbe('Open Prompt Lab', 'Ouvrir Prompt Lab')),
              (labOpen === true ? h('div', { className: 'vlist', role: 'menu' },
                h('button', { type: 'button', role: 'menuitem', onClick: lancerBoucle }, kbt('kbui.quality.boucle')),
                h('button', { type: 'button', role: 'menuitem', onClick: lancerDefi }, kbt('kbui.quality.defi'))) : null))),
          h('div', { className: 'c4' },
            h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', null, kbe('Learn from 👎', 'Apprendre des 👎')), h('p', null, 'Feedback Miner'))),
            h('p', { className: 'hint' }, kbe('Analyzes recent 👎 feedback and proposes concrete improvements.', 'Analyse les 👎 récents et propose des améliorations concrètes.') + (k !== null && k.approbation.down === 0 ? kbe(' No 👎 in the period.', ' Aucun 👎 sur la période.') : '')),
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kb': 'quality-miner', onClick: lancerMiner }, Icon('search', 14), ' ' + kbe('Analyze', 'Analyser')))),
        (skillsTop.length > 0 ? h('div', { className: 'c4' },
          h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', null, kbe('Relevance by skill', 'Pertinence par skill')))),
          skillsTop.map((s) => hbRow(s.name, s.name, val(s.successPct), (val(s.successPct) === null ? '—' : val(s.successPct) + ' %') + ' · ' + plural(s.calls, kbe(' call', ' appel'), kbe(' calls', ' appels'))))) : null),
        (roles.length > 0 ? h('div', { className: 'c4' },
          h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', null, kbe('Effectiveness by role', 'Efficacité par rôle')))),
          roles.map((r) => hbRow(r.role, r.role, val(r.successPct), (val(r.successPct) === null ? '—' : val(r.successPct) + ' %') + ' · ' + r.runs + ' runs'))) : null),
        h('details', { className: 'adv' }, h('summary', null, Icon('chevronRight', 14), kbe('How the score is computed', 'Comment la note est calculée')),
          h('div', { className: 'in' },
            h('p', { className: 'fine' }, kbe('Weighted average: approval 30, completion 25, team 20, skills 15, responsiveness 10. An indicator with no data (—) is left out, never counted as zero.', 'Moyenne pondérée : approbation 30, achèvement 25, équipe 20, skills 15, réactivité 10. Un indicateur sans donnée (—) est laissé de côté, jamais compté comme zéro.')),
            (notes.length > 0 ? h('ul', { className: 'fine' }, notes.map((n, i) => h('li', { key: 'n' + i }, String(n)))) : null))))
    }

    const TeamEdit = () => {
      const s = useStore()
      let kyber = null
      if (s.data !== null && s.data !== undefined) {
        for (const root of s.data.roots || []) for (const k of root.kybers || []) if (k.file === s.detailPath) kyber = k
      }
      // The sheet opens on its first page, the Overview (mockup v9, 2026-12-06: the same menu as Kaby's sheet).
      const tabPair = React.useState('Overview')
      const tab = tabPair[0]
      const setTab = tabPair[1]
      const draftPair = React.useState(null)
      const draft = draftPair[0]
      const setDraft = draftPair[1]
      const tagsPair = React.useState('')
      const tagsText = tagsPair[0]
      const setTagsText = tagsPair[1]
      const idtModePair = React.useState(null)
      const idtIconPair = React.useState(false)
      // Un tag etait ajoute tel quel : casse et espaces compris, donc « sales » et
      // « Sales » cohabitaient, et rien ne suggerait les tags deja utilises (d'ou
      // les coquilles du genre « helllo » et les doublons de categorie).
      const kbTagNorm = (v) => String(v === null || v === undefined ? '' : v).trim().replace(/\s+/g, ' ').slice(0, 30)
      const addTag = (raw) => {
        const v = kbTagNorm(raw)
        setTagsText('')
        if (v === '' || draft === null || draft === undefined) return
        const tags = Array.isArray(draft.tags) === true ? draft.tags : []
        if (tags.length >= 10) return
        const low = v.toLowerCase()
        if (tags.some((t) => String(t).toLowerCase() === low) === true) return
        update({ tags: tags.concat([v]) })
      }
      const tagSuggestions = (() => {
        const out = []
        const push = (v) => {
          const t = kbTagNorm(v)
          if (t === '' || t.length < 2) return
          const low = t.toLowerCase()
          if (out.some((x) => x.toLowerCase() === low) === true) return
          out.push(t)
        }
        for (const c of ['Sales', 'Marketing', 'Support', 'Finance', 'Engineering']) push(c)
        for (const root of ((s.data !== null && s.data !== undefined ? s.data.roots : null) || [])) {
          for (const k of root.kybers || []) {
            const ui = (k.ui !== null && k.ui !== undefined && typeof k.ui === 'object') ? k.ui : {}
            if (typeof ui.category === 'string') push(ui.category)
            for (const t of (Array.isArray(ui.tags) === true ? ui.tags : [])) push(t)
          }
        }
        return out.slice(0, 40)
      })()
      const savingPair = React.useState(null)
      const saving = savingPair[0]
      const setSaving = savingPair[1]
      const iconQPair = React.useState('')
      const iconQ = iconQPair[0]
      const setIconQ = iconQPair[1]
      const iconListPair = React.useState(null)
      const iconList = iconListPair[0]
      const setIconList = iconListPair[1]
      const avPair = React.useState(0)
      const avRev = avPair[0]
      const setAvRev = avPair[1]
      // Delete this Agent Team: the confirmation, the call in flight, the host's refusal (said in words under the button).
      const delAskPair = React.useState(false)
      const delAsk = delAskPair[0]
      const setDelAsk = delAskPair[1]
      const headMenuPair = React.useState(false)
      const headMenu = headMenuPair[0]
      const setHeadMenu = headMenuPair[1]
      // A role opened from the Roles page takes the whole sheet, with its own header and menu (the mockup): the team's are hidden meanwhile.
      const rolePagePair = React.useState(false)
      const setRolePage = rolePagePair[1]
      // Members: the page head holds « Add a member » (mockup v9); the members block puts its add function here.
      const addRoleRef = React.useRef(null)
      const roleOn = rolePagePair[0] !== false && tab === 'Roles'
      const delErrPair = React.useState('')
      const delErr = delErrPair[0]
      const setDelErr = delErrPair[1]
      // The team's picture, laid over its tile (the tile keeps its corners); null when it has none. Called while rendering, once `kyber` is known.
      const avatarImg = () => ((kbHasAvatar(kyber.ui) === true || avRev > 0) ? h('img', { src: kbAvatarUrl(rootId, kyber.id) + '&v=' + avRev, alt: '', onError: (ev) => { try { ev.currentTarget.style.display = 'none' } catch (e) { /* img */ } }, style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' } }) : null)
      // Onglet Team — édition du Crew : brouillon par rôle + statut de sauvegarde.
      // Hook en tête de composant : le rendu de l'onglet est conditionnel.
      const crewDraftPair = React.useState({})
      const crewDraft = crewDraftPair[0]
      const setCrewDraft = crewDraftPair[1]
      const crewStatePair = React.useState(null)
      const crewState = crewStatePair[0]
      const setCrewState = crewStatePair[1]

      // Onglet Workflow — lecture du kyber.yml du kyber, graphe (canvas commun) et
      // traduction en clair DÉTERMINISTE (jamais un LLM ici). Les états vivent
      // en tête de composant (règle des hooks : l'onglet est conditionnel).
      const wfDataPair = React.useState({ etat: 'init', yml: '', topo: null })
      const wfData = wfDataPair[0]
      const setWfData = wfDataPair[1]
      const wfEditPair = React.useState(false)
      const wfEditing = wfEditPair[0]
      const setWfEditing = wfEditPair[1]
      const wfPickPair = React.useState(null)
      const wfPick = wfPickPair[0]
      const setWfPick = wfPickPair[1]
      // Sens 2 : la phrase → proposition yml, toujours relue en français avant
      // toute écriture ; wfRev recharge le graphe depuis le disque après Apply.
      const wfPhrasePair = React.useState('')
      const wfPhrase = wfPhrasePair[0]
      const setWfPhrase = wfPhrasePair[1]
      const wfPropPair = React.useState(null)
      const wfProp = wfPropPair[0]
      const setWfProp = wfPropPair[1]
      const wfRevPair = React.useState(0)
      const wfRev = wfRevPair[0]
      const setWfRev = wfRevPair[1]
      // The Workflows page: null = the list, 'main' = kyber.yml's workflow, any other id = a draft kept in the UI file.
      const wfOpenPair = React.useState(null)
      const wfOpen = wfOpenPair[0]
      const setWfOpen = wfOpenPair[1]
      const wfBusyPair = React.useState(null)
      const wfBusy = wfBusyPair[0]
      const setWfBusy = wfBusyPair[1]
      React.useEffect(() => { setWfOpen(null); setWfBusy(null); return undefined }, [kyber !== null && kyber !== undefined ? String(kyber.id) : ''])
      React.useEffect(() => {
        if ((tab !== 'Workflow' && tab !== 'Overview') || kyber === null || kyber === undefined) return undefined
        let vivant = true
        setWfPick(null)
        setWfEditing(false)
        setWfData({ etat: 'chargement', yml: '', topo: null })
        // Le chemin RÉSOLU (racine-conciente : installée, dépôt, session, atelier)
        // est la même source que l'onglet YAML (`kybers/yaml` sur s.detailPath).
        // L'ancienne lecture en dur sous ~/.dsh/kybers/<id> montrait « lecture: … »
        // pour les kybers du dépôt (gamma, hermes, tesla…) et aurait pu afficher
        // le workflow d'un AUTRE kyber portant le même id sur les deux racines.
        const chemin = (typeof s.detailPath === 'string' && s.detailPath.length > 0) ? s.detailPath : (kbHome() + '/.dsh/kybers/' + String(kyber.id) + '/kyber.yml')
        const charger = async () => {
          let texte = ''
          let echec = null
          try {
            const res = await host.call('kybers/yaml', { path: chemin })
            if (res !== null && res !== undefined && res.ok === true && typeof res.text === 'string') texte = res.text
            else echec = (res !== null && res !== undefined && typeof res.error === 'string') ? res.error : kbe('invalid host response')
          } catch (e) { echec = errText(e) }
          if (vivant === false) return undefined
          if (texte === '') { setWfData({ etat: 'vide', yml: '', topo: null, err: (echec !== null) ? (kbe('read: ') + echec + ' — ' + chemin) : null }); return undefined }
          let topo = null
          try { topo = kbWfTraducteur.lireKyberYml(texte) } catch (e) { topo = null }
          setWfData({ etat: topo !== null ? 'ok' : 'vide', yml: texte, topo: topo, err: (topo === null) ? (kbe('yml read (') + texte.length + kbe(' char.) but topology not recognised')) : null })
          return undefined
        }
        charger()
        return () => { vivant = false }
      }, [tab, (typeof s.detailPath === 'string') ? s.detailPath : '', wfRev])
      const wfProposer = async () => {
        const phrase = wfPhrase.trim()
        if (phrase.length < 4) return
        setWfProp({ etat: 'occupe' })
        let res = null
        try { res = await host.call('kybers/yml-proposer', { texte: phrase }) } catch (e) { res = { ok: false, error: String(e && e.message ? e.message : e) } }
        if (res === null || res.ok !== true || typeof res.yml !== 'string' || res.yml.length === 0) {
          setWfProp({ etat: 'refus', err: (res !== null && res.error !== undefined) ? String(res.error) : kbe('empty model response') })
          return
        }
        // Contrôle dur : le yml proposé passe par le LECTEUR LOCAL, sans quoi
        // rien ne s'affiche et rien ne s'appliquera.
        let topo = null
        try { topo = kbWfTraducteur.lireKyberYml(res.yml) } catch (e) { topo = null }
        const verif = (topo !== null) ? kbWfTraducteur.valider(topo) : { erreurs: [kbe('yml unreadable by the local reader')], avertissements: [] }
        setWfProp({ etat: 'prete', yml: res.yml, topo: topo, erreurs: verif.erreurs, avertissements: verif.avertissements, lecture: (topo !== null) ? kbWfTraducteur.traduire(topo) : null, modele: (res.modele !== undefined && res.modele !== null) ? String(res.modele) : '' })
      }
      const wfAppliquer = async () => {
        if (wfProp === null || wfProp.etat !== 'prete' || wfProp.topo === null) return
        // Double barrière : le bouton est déjà désactivé si le contrôle local
        // n'est pas vert ; on le rejoue ici par principe.
        const verif = kbWfTraducteur.valider(wfProp.topo)
        if (verif.erreurs.length > 0) return
        setWfProp(Object.assign({}, wfProp, { etat: 'ecriture' }))
        let res = null
        try { res = await host.call('kybers/yml-appliquer', { kyberId: (kyber !== null && kyber !== undefined) ? kyber.id : '', yml: wfProp.yml }) } catch (e) { res = { ok: false, error: String(e && e.message ? e.message : e) } }
        if (res === null || res.ok !== true) {
          setWfProp(Object.assign({}, wfProp, { etat: 'refus', err: (res !== null && res.error !== undefined) ? String(res.error) : kbe('write refused') }))
          return
        }
        setWfProp({ etat: 'applique', path: res.path, backup: res.backup })
        setWfRev((n) => n + 1)
      }
      React.useEffect(() => {
        const fresh = {}
        for (const r of (kyber !== null && Array.isArray(kyber.roles) === true ? kyber.roles : [])) {
          fresh[r.id] = { provider: r.provider || '', model: r.model || '', fallback: typeof r.fallback === 'string' ? r.fallback : '', prompt: r.prompt || '' }
        }
        setCrewDraft(fresh)
        setCrewState(null)
        return undefined
      }, [s.detailPath])
      const timerRef = React.useRef(null)
      const rootId = (() => {
        if (typeof s.detailRoot === 'string' && s.detailRoot.length > 0) return s.detailRoot
        for (const root of ((s.data !== null && s.data !== undefined ? s.data.roots : null) || [])) {
          for (const k of root.kybers || []) if (k.file === s.detailPath) return root.id
        }
        return null
      })()
      React.useEffect(() => {
        if (kyber === null) return undefined
        setTagsText('')
        setDraft({ name: (kyber.ui && kyber.ui.name) ? kyber.ui.name : kyber.id, icon: (kyber.ui && kyber.ui.icon) ? kyber.ui.icon : KB_DEFAULT_ICON, color: (kyber.ui && kyber.ui.color) ? kyber.ui.color : '', cat: (kyber.ui && kyber.ui.category) ? kyber.ui.category : 'Sales', hosted: (kyber.ui && kyber.ui.hosted === true), tags: (kyber.ui && Array.isArray(kyber.ui.tags)) ? kyber.ui.tags.slice() : [], starters: kbStartersFromUi(kyber.ui) })
        return undefined
      }, [s.detailPath])
      React.useEffect(() => {
        if (iconList !== null || kbRemoteOk !== true) return undefined
        let dead = false
        fetch(kbApiBase() + '/icons', { cache: 'force-cache' }).then((r) => (r.ok ? r.json() : null)).then((body) => {
          if (dead === false && body !== null && body !== undefined && Array.isArray(body.icons) === true) setIconList(body.icons)
        }).catch(() => { if (dead === false) setIconList(Object.keys(LUCIDE)) })
        return () => { dead = true }
      }, [])
      kbUseIconsRev()
      const iconTags = kbUseIconTags()
      React.useEffect(() => () => { if (timerRef.current !== null) { try { clearTimeout(timerRef.current) } catch (e) { /* deja nettoye */ } } }, [])
      React.useEffect(() => { if (draft !== null && draft.icon !== '') kbLoadIconNodes() }, [draft !== null ? draft.icon : ''])
      React.useEffect(() => {
        if (draft === null) return undefined
        try {
          const prev = document.title
          if (typeof draft.name === 'string' && draft.name.length > 0) document.title = draft.name + ' — Kybernos'
          return () => { try { document.title = prev } catch (e) { /* titre */ } }
        } catch (e) { return undefined }
      }, [draft !== null ? draft.name : ''])
      // ── Onglet « Connecteurs » de la fiche AI Team ─────────────────────────
      // Meme mecanique que l'onglet du projet : ce que l'EQUIPE reclame dans son
      // kyber.yml (champ tools: de ses roles), puis ce qui est REELLEMENT
      // connecte sur le compte — la cle ne quitte jamais le host. Les hooks sont
      // declares ici, inconditionnellement ; le rendu, lui, reste conditionnel.
      const connTeamActionPair = React.useState(null)
      const connTeamAction = connTeamActionPair[0]
      const setConnTeamAction = connTeamActionPair[1]
      const connTeamArmPair = React.useState(null)
      const connTeamArm = connTeamArmPair[0]
      const setConnTeamArm = connTeamArmPair[1]
      const connTeamAgir = async (c) => kbConnActionOf(c, connTeamArm, setConnTeamArm, setConnTeamAction)
      kbUseConnRev()
      const connTeamYamlPair = React.useState(null)
      const connTeamYaml = connTeamYamlPair[0]
      const setConnTeamYaml = connTeamYamlPair[1]
      // Les outils reclames vivent dans le kyber.yml : on lit le FICHIER (meme
      // source que l'onglet Team), et seulement quand cet onglet est ouvert.
      React.useEffect(() => {
        if (tab !== kbt('kbui.connecteurs')) return undefined
        if (typeof s.detailPath !== 'string' || s.detailPath.length === 0) return undefined
        let vivant = true
        host.call('kybers/yaml', { path: s.detailPath }).then((res) => {
          if (vivant === true) setConnTeamYaml((res !== null && res !== undefined && res.ok === true && typeof res.text === 'string') ? res.text : '')
          return undefined
        }).catch(() => { if (vivant === true) setConnTeamYaml('') })
        return () => { vivant = false }
      }, [tab, s.detailPath])
      const connTeamSlugs = []
      const connTeamDeclared = []
      for (const dt of kbYmlTools(connTeamYaml)) {
        const ck = dt.nom + '/' + dt.role
        if (connTeamDeclared.filter((x) => x.key === ck).length > 0) continue
        connTeamDeclared.push({ key: ck, slug: dt.nom.toLowerCase(), name: dt.nom, role: dt.role, kyber: (draft !== null && draft !== undefined && typeof draft.name === 'string' ? draft.name : ''), declared: 'DECLARED' })
        if (connTeamSlugs.indexOf(dt.nom.toLowerCase()) < 0) connTeamSlugs.push(dt.nom.toLowerCase())
      }
      const connTeamReal = kbConnMerge(connTeamSlugs, tab === kbt('kbui.connecteurs'))
      const connTeamRows = kbConnRowsOf(connTeamReal, connTeamDeclared, () => true).connRows
      // ── Visages d'équipe (onglet Team) ─────────────────────────────────────
      // Un SEUL appel image remplit la scène d'équipe ET un portrait par rôle.
      // Le casting (une phrase par rôle) est modifiable avant de générer ; les
      // états vivent ici parce que l'onglet, lui, est conditionnel.
      const visagesEtatPair = React.useState('')
      const visagesEtat = visagesEtatPair[0]
      const setVisagesEtat = visagesEtatPair[1]
      const visagesCastPair = React.useState({})
      const visagesCast = visagesCastPair[0]
      const setVisagesCast = visagesCastPair[1]
      const visagesMsgPair = React.useState('')
      const visagesMsg = visagesMsgPair[0]
      const setVisagesMsg = visagesMsgPair[1]
      const visagesRevPair = React.useState(0)
      const visagesRev = visagesRevPair[0]
      const setVisagesRev = visagesRevPair[1]
      // Mode (« groupe + découpe » ou « un portrait par rôle »), modèle image
      // choisi, liste réelle des modèles image, dernière mesure, portrait en
      // cours. Tous déclarés ICI, inconditionnellement : un hook posé après le
      // retour anticipé `kyber === null` change l'ordre des hooks d'un rendu à
      // l'autre et casse la fiche.
      const visagesModePair = React.useState('group')
      const visagesMode = visagesModePair[0]
      const setVisagesMode = visagesModePair[1]
      const visagesModelPair = React.useState('')
      const visagesModel = visagesModelPair[0]
      const setVisagesModel = visagesModelPair[1]
      const visagesImgsPair = React.useState([])
      const visagesImgs = visagesImgsPair[0]
      const setVisagesImgs = visagesImgsPair[1]
      const visagesDernPair = React.useState('')
      const visagesDern = visagesDernPair[0]
      const setVisagesDern = visagesDernPair[1]
      const visagesPortraitPair = React.useState('')
      const visagesPortrait = visagesPortraitPair[0]
      const setVisagesPortrait = visagesPortraitPair[1]
      React.useEffect(() => {
        let vivant = true
        const charger = async () => {
          try {
            const rep = await fetch(kbApiBase() + '/image-models?rootId=' + encodeURIComponent(String(rootId || '')), { credentials: 'same-origin' })
            const j = await rep.json()
            if (vivant === true && j !== null && j !== undefined && Array.isArray(j.models) === true && j.models.length > 0) {
              setVisagesImgs(j.models)
              setVisagesModel((m) => ((m !== '' && m !== null) ? m : String(j.default !== undefined && j.default !== null ? j.default : j.models[0].id)))
            }
          } catch (e) { /* la carte retombe sur le modèle par défaut du host */ }
        }
        charger()
        return () => { vivant = false }
      }, [])
      if (kyber === null) return h('div', { className: 'kb9-empty' }, kbt('kbui.kyber.notfound'))
      if (draft === null) return null
      // Mockup v9: the sheet's twenty pages (KB_V9_MENU) and the tab of this sheet that draws each one.
      const v9Tab = { overview: 'Overview', conversations: 'Conversations', identity: 'Identity', instructions: 'Instructions', members: 'Roles', workflows: 'Workflow', vface: 'VoiceFace', calls: 'Calls', connect: 'Messaging', widget: KBW_PUBLIC_RUNTIME === true ? kbt('kbw.tab') : 'WidgetSoon', model: 'Model', skills: kbt('kbui.skills'), connectors: kbt('kbui.connecteurs'), where: 'Where', permissions: 'Permissions', wake: 'Wake', insight: kbt('kbui.insight'), quality: kbt('kbui.quality'), settings: 'Settings', danger: 'Danger Zone' }
      const v9Cur = tab === 'ModelSettings' ? 'model' : (Object.keys(v9Tab).find((k) => v9Tab[k] === tab) || 'overview')
      const v9Members = (kyber.ui !== null && kyber.ui !== undefined && kyber.ui.members !== null && typeof kyber.ui.members === 'object') ? kyber.ui.members : {}
      const v9Roles = (Array.isArray(kyber.roles) === true ? kyber.roles : []).filter((r) => r !== null && r !== undefined && typeof r.id === 'string').map((r) => ({ id: String(r.id), name: String(r.name || r.id), prompt: typeof r.prompt === 'string' ? r.prompt : '', url: (v9Members[String(r.id)] !== undefined && v9Members[String(r.id)] !== null) ? kbMemberAvatarUrl(rootId, kyber.id, String(r.id), '0') : '' }))
      const v9Wf = 1 + ((kyber.ui !== null && kyber.ui !== undefined && Array.isArray(kyber.ui.workflows) === true) ? kyber.ui.workflows.filter((w) => w !== null && typeof w === 'object' && w.id !== 'main' && Array.isArray(w.stages) === true).length : 0)
      const protectedTeam = kyber.id === 'digital-clone'
      // Only a team installed in the person's own DSH home can be removed from here (the host checks the same): a project's team is a file of that project.
      const canDelete = protectedTeam === false && rootId === 'installed'
      const deleteTeam = async () => {
        let res = null
        try { res = await host.call('kybers/kyber-delete', { rootId: rootId, kyberId: kyber.id }) } catch (e) { res = { ok: false, error: String(e && e.message ? e.message : e) } }
        if (res === null || res === undefined || res.ok !== true) { setDelErr(kbt('kbui.delete.kyber') + ' — ' + String(res !== null && res !== undefined && res.error !== undefined ? res.error : 'no answer')); return }
        try { load() } catch (e) { /* the list reloads at the next visit */ }
        set({ view: 'gallery' })
      }
      const field = { height: '44px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '12px', background: 'var(--dsw-alias-bg-layer-1)', padding: '0 14px', fontSize: '14px', color: 'var(--dsw-alias-label-primary)', outline: 'none', width: '100%', boxSizing: 'border-box' }
      const card = { background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '16px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '11px' }
      const bare = { display: 'flex', flexDirection: 'column', gap: '14px' }
      const saveNow = async (patch) => {
        const d = Object.assign({}, draft, patch || {})
        setSaving('saving')
        const payload = { rootId: rootId, kyberId: kyber.id, name: d.name, icon: d.icon, color: d.color, category: d.cat, tags: d.tags, hosted: d.hosted, starters: (Array.isArray(d.starters) ? d.starters : []).map(kbStarterNorm).slice(0, KB_STARTER_MAX) }
        if (d.clearAvatar === true) payload.clearAvatar = true
        const res = await host.call('kybers/ui-save', payload)
        const ok = res !== null && res !== undefined && res.ok === true
        setSaving(ok ? 'ok' : 'err')
        if (ok === true) {
          if (d.clearAvatar === true) { setAvRev((n) => n + 1); setDraft((old) => (old !== null ? Object.assign({}, old, { clearAvatar: false }) : old)) }
          try { load() } catch (e) { /* rechargement */ }
        }
        return ok
      }
      const update = (patch) => {
        setDraft(Object.assign({}, draft, patch))
        setSaving('pending')
        if (timerRef.current !== null) { try { clearTimeout(timerRef.current) } catch (e) { /* deja nettoye */ } }
        timerRef.current = setTimeout(() => { try { saveNow(patch) } catch (e) { /* sauvegarde auto */ } }, 900)
      }
      const allIcons = iconList !== null ? iconList : Object.keys(LUCIDE)
      const hasAvatar = (kyber.ui !== null && kyber.ui !== undefined && typeof kyber.ui.avatar === 'string' && kyber.ui.avatar.length > 0 && draft.clearAvatar !== true)
      const onAvatarFile = (e) => {
        try {
          const file = e.target.files !== null && e.target.files !== undefined ? e.target.files[0] : null
          if (file === null || file === undefined) return
          if (file.size > 3145728) { setSaving('err'); return }
          const reader = new FileReader()
          reader.onload = () => {
            const dataUrl = String(reader.result || '')
            host.call('kybers/avatar-save', { rootId: rootId, kyberId: kyber.id, dataUrl: dataUrl }).then((res) => {
              const ok = res !== null && res !== undefined && res.ok === true
              setSaving(ok ? 'ok' : 'err')
              if (ok === true) setAvRev((n) => n + 1)
            }).catch(() => setSaving('err'))
          }
          reader.readAsDataURL(file)
        } catch (err) { setSaving('err') }
      }
      // Buttons a page puts in its head (`.ph`), set while the pane below is drawn.
      let headActs = null
      const pane = (() => {
        // Mockup v9: the overview card, a tile per page, the latest conversations. The calls are the member who speaks for the team.
        if (tab === 'Overview') {
          const rr1 = Array.isArray(kyber.roles) === true ? kyber.roles : []
          const mm1 = (kyber.ui !== null && kyber.ui !== undefined && kyber.ui.members !== null && typeof kyber.ui.members === 'object') ? kyber.ui.members : {}
          const faces1 = rr1.filter((r) => r !== null && r !== undefined).map((r) => ({ name: String(r.name || r.id || ''), url: (mm1[String(r.id)] !== undefined && mm1[String(r.id)] !== null) ? kbMemberAvatarUrl(rootId, kyber.id, String(r.id), '0') : '' }))
          const noModel1 = rr1.filter((r) => r === null || r === undefined || typeof r.model !== 'string' || r.model === '').length
          const nWf = v9Wf
          return h(KbV9WithSpeaker, { kyberId: String(kyber.id), roles: v9Roles, render: (sp) => h(KbV9Overview, {
            agent: String(kyber.id), callAgent: kbCallAgentId(String(kyber.id), sp), name: draft.name || kyber.id, kind: rr1.length > 1 ? 'team' : 'one',
            kindWord: rr1.length > 1 ? kbe('Team · {n} members', 'Équipe · {n} membres').replace('{n}', String(rr1.length)) : kbe('Agent · 1 member', 'Agent · 1 membre'),
            faces: faces1, onGo: (id) => setTab(v9Tab[id]), onCall: () => kbCallTest(kbCallAgentId(String(kyber.id), sp), draft.name || kyber.id, { kyberId: String(kyber.id), roleId: sp }),
            second: [kbe('Try the widget', 'Essayer le widget'), () => setTab(v9Tab.widget), 'globe'],
            quality: { kyberId: kyber.id, rootId: rootId, sessionId: (typeof s.sessionId === 'string') ? s.sessionId : '' },
            voice: (v9Roles.find((r) => r.id === sp) || { name: '' }).name,
            values: {
              members: rr1.length === 0 ? kbe('No member yet', 'Aucun membre pour l’instant') : h('span', null, kbPlural(rr1.length, kbe('member', 'membre'), kbe('members', 'membres')), (noModel1 > 0 ? h('span', { className: 'kb9v-bad' }, ' · ' + kbe('{n} without a model', '{n} sans modèle').replace('{n}', String(noModel1))) : null)),
              workflows: rr1.length > 1 ? kbPlural(nWf, kbe('workflow', 'workflow'), kbe('workflows', 'workflows')) : kbe('Straight to {n}', 'Droit à {n}').replace('{n}', String((rr1[0] || {}).name || draft.name || kyber.id)),
              vface: kbe('{n} speaks', '{n} parle').replace('{n}', (v9Roles.find((r) => r.id === sp) || { name: '—' }).name),
              model: noModel1 > 0 ? kbe('{n} without a model', '{n} sans modèle').replace('{n}', String(noModel1)) : kbe('Every member has one', 'Chaque membre en a un'),
              where: kbe('Same as Kaby', 'Comme Kaby'), permissions: kbe('Asks before acting', 'Demande avant d’agir'), wake: kbe('Through automations', 'Par les automatisations')
            }
          }) })
        }
        if (tab === 'Instructions') return h(KbV9WithSpeaker, { kyberId: String(kyber.id), roles: v9Roles, render: (sp) => h(KbV9TeamInstructions, { name: draft.name || kyber.id, editor: rolesBlock('prompt', sp) }) })
        if (tab === 'VoiceFace') return h(KbV9WithSpeaker, { kyberId: String(kyber.id), roles: v9Roles, render: (sp) => h('div', { className: 'kb8-sp', 'data-kb': 'agent-vface-page' },
          (v9Roles.length > 1 ? h(KbV9WhoSpeaks, { kyberId: String(kyber.id), roles: v9Roles }) : null),
          rolesBlock('vface', sp),
          h(KbV9Language, { agent: kbCallAgentId(String(kyber.id), sp) }),
          h(KbAgentFace, { agent: kbCallAgentId(String(kyber.id), sp), name: (v9Roles.find((r) => r.id === sp) || { name: draft.name || kyber.id }).name, portrait: (v9Roles.find((r) => r.id === sp) || { url: '' }).url })) })
        if (tab === 'Calls') return h(KbV9WithSpeaker, { kyberId: String(kyber.id), roles: v9Roles, render: (sp) => h(KbV9CallsPage, { key: sp, agent: kbCallAgentId(String(kyber.id), sp), name: draft.name || kyber.id, voice: null, onGo: (id) => setTab(v9Tab[id]), test: () => kbCallTest(kbCallAgentId(String(kyber.id), sp), draft.name || kyber.id, { kyberId: String(kyber.id), roleId: sp }) }) })
        if (tab === 'Model' || tab === 'ModelSettings') return h('div', { className: 'kb8-sp', 'data-kb': 'agent-model-page' },
          rolesBlock('model'),
          (tab === 'ModelSettings' ? h(kbV9Dialog, { title: kbe('Model settings', 'Réglages des modèles'), onClose: () => setTab('Model'), hook: 'agent-model-settings-dialog', width: 860 }, h('div', { className: 'kb9v-msdlg' }, rolesBlock('modelset'))) : null))
        if (tab === 'Where') return h(KbV9TeamWhere, { Panel: (() => { try { const k = window.__KB_KABY__; return k !== undefined && k !== null && typeof k.panel === 'function' ? k.panel() : null } catch (e) { return null } })() })
        if (tab === 'Permissions') return h(KbV9TeamPermissions, { name: draft.name || kyber.id })
        if (tab === 'Wake') return h(KbV9TeamWake, { name: draft.name || kyber.id })
        if (tab === 'Workflow' && v9Roles.length === 1) return h(KbV9OneWorkflows, { name: v9Roles[0].name, pic: kbV9Face(v9Roles[0].name, v9Roles[0].url, 44), onAdd: () => setTab('Roles'), onTeam: () => set({ view: 'gallery' }) })
        if (tab === 'Messaging') return h(KbV9ConnectPage, { agent: String(kyber.id), name: draft.name || kyber.id })
        if (tab === 'WidgetSoon') return h('div', { style: bare }, h(KbWidgetSoon, { who: 'team' }))
        if (tab === 'Conversations') { headActs = kbConvHeadAct(); return h(KbConversations, { agent: String(kyber.id), name: draft.name || String(kyber.id) }) }
        if (tab === 'Workflow') {
          // Le graphe des étapes (le canvas commun, comme l'automatisation) au-dessus
          // de la traduction en clair du kyber.yml. Aucune donnée de démo : le
          // texte vient de la déclaration, calculé — jamais deviné.
          const topo = wfData.topo
          const verif = (topo !== null) ? kbWfTraducteur.valider(topo) : { erreurs: [], avertissements: [] }
          const graphe = (topo !== null && wfData.etat === 'ok') ? kbWfTraducteur.versGraphe(topo) : null
          const carte = (wfPick !== null && topo !== null) ? kbWfTraducteur.traduireEtape(topo, wfPick) : null
          const proposeBlock = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid var(--dsw-alias-border-l1)', paddingTop: '10px', marginTop: '4px' } },
              h('span', { className: 'kb8-parent' }, kbe('Propose a team file')),
              h('span', { className: 'kb8-sub' }, kbe('Describe the workflow in French — the proposal is read back in French (round-trip) before anything is written.')),
              h('textarea', { value: wfPhrase, onChange: (e) => setWfPhrase(e.target.value), rows: 3, placeholder: kbe('E.g. a team that frames a feature, specifies it, tests it, then checks it in a loop until convergence.'), style: { resize: 'vertical', borderRadius: '8px', border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)', padding: '8px 10px', fontSize: '12.5px', fontFamily: 'inherit' } }),
              h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
                h('button', { type: 'button', className: 'kb8-chip', disabled: wfProp !== null && wfProp.etat === 'occupe', onClick: () => { try { wfProposer() } catch (e) { /* proposition */ } } }, kbe('Propose a team file')),
                (wfProp !== null && wfProp.etat === 'occupe') ? h('span', { className: 'kb8-sub' }, kbe('The model is drafting the proposal…')) : null,
                (wfProp !== null && wfProp.etat === 'ecriture') ? h('span', { className: 'kb8-sub' }, kbe('Writing the team file…')) : null),
              (wfProp !== null && wfProp.etat === 'refus') ? h('div', { style: { color: 'var(--dsw-alias-state-error-primary)', fontSize: '12.5px', wordBreak: 'break-all' } }, '✗ ' + String(wfProp.err || kbe('failed'))) : null,
              (wfProp !== null && wfProp.etat === 'applique') ? h('div', { style: { color: '#7FC98A', fontSize: '12.5px', wordBreak: 'break-all' } }, kbe('✓ Written to ') + String(wfProp.path || '') + (wfProp.backup ? kbe(' — backup: ') + wfProp.backup : '') + kbe('. The graph above was reloaded.')) : null,
              (wfProp !== null && wfProp.etat === 'prete') ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
                (wfProp.erreurs.length > 0) ? h('div', { style: { color: 'var(--dsw-alias-state-error-primary)', fontSize: '12.5px' } }, kbe('✗ Proposal rejected by the local check: ') + wfProp.erreurs.join(' · ')) : null,
                (wfProp.erreurs.length === 0) ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
                  h('pre', { style: { margin: 0, maxHeight: '220px', overflow: 'auto', whiteSpace: 'pre-wrap', fontFamily: 'var(--dsw-font-markdown-code-font-family)', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', background: 'var(--dsw-alias-bg-layer-2)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '10px', padding: '10px 12px' } }, wfProp.yml),
                  (wfProp.lecture !== null) ? h('div', { style: { border: '1px solid rgba(201,164,92,.4)', borderRadius: '10px', padding: '8px 10px', fontSize: '12.5px', color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'pre-wrap' } }, h('span', { style: { fontWeight: 600, color: '#C9A45C' } }, kbe('Round-trip — what Kybernos reads back from this proposal:')), h('div', null, wfProp.lecture)) : null,
                  (wfProp.avertissements.length > 0) ? h('div', { style: { color: 'var(--dsw-alias-state-warn-primary)', fontSize: '12px' } }, wfProp.avertissements.map((e, i) => h('div', { key: 'pwa' + String(i) }, '⚠ ' + e))) : null,
                  h('div', { style: { display: 'flex', gap: '8px' } },
                    h('button', { type: 'button', className: 'kb8-chip', style: { borderColor: 'rgba(201,164,92,.5)', color: '#C9A45C' }, onClick: () => { try { wfAppliquer() } catch (e) { /* application */ } } }, kbe('Apply to the AI Agent Team “') + String((kyber !== null && kyber !== undefined) ? kyber.id : '?') + kbe('”', ' »')),
                    h('button', { type: 'button', className: 'kb8-chip', onClick: () => setWfProp(null) }, kbe('Reject')))) : null) : null)
          if (topo !== null && wfData.etat === 'ok') {
            // Several workflows (mockup « Workflows »): kyber.yml holds the one the team runs; the others are drafts kept in the
            // UI file (`workflows`, kyber-workflow.mjs cleanWorkflowList), which nothing runs until the person makes one the main.
            const wfRoles = (Array.isArray(kyber.roles) === true ? kyber.roles : []).filter((r) => r !== null && r !== undefined && typeof r.id === 'string')
            const wfStored = (kyber.ui !== null && kyber.ui !== undefined && Array.isArray(kyber.ui.workflows) === true) ? kyber.ui.workflows : []
            const wfMainMeta = wfStored.find((w) => w.id === 'main') || null
            const wfStagesOf = (list) => (Array.isArray(list) ? list : []).map((x) => ({ id: String(x.id || ''), roles: Array.isArray(x.roles) ? x.roles.slice() : [], mode: typeof x.mode === 'string' ? x.mode : 'once', inputs: Array.isArray(x.inputs) ? x.inputs.slice() : [], maxRounds: typeof x.maxRounds === 'number' ? x.maxRounds : null, adversarial: x.adversarial === true }))
            const wfMain = { id: 'main', name: (wfMainMeta !== null && typeof wfMainMeta.name === 'string') ? wfMainMeta.name : kbe('Main workflow', 'Workflow principal'), trigger: (wfMainMeta !== null && typeof wfMainMeta.trigger === 'string') ? wfMainMeta.trigger : 'conversation', topology: typeof topo.topology === 'string' ? topo.topology : 'pipeline', stages: wfStagesOf(topo.stages) }
            const wfExtras = wfStored.filter((w) => w.id !== 'main' && Array.isArray(w.stages) === true)
            const wfAll = [wfMain].concat(wfExtras)
            const wfStore = async (list) => {
              const payload = list.map((w) => (w.id === 'main' ? { id: 'main', name: w.name, trigger: w.trigger } : { id: w.id, name: w.name, trigger: w.trigger, topology: w.topology, stages: wfStagesOf(w.stages) }))
              let res = null
              try { res = await host.call('kybers/ui-save', { rootId: rootId, kyberId: kyber.id, onlyWorkflows: true, workflows: payload }) } catch (e) { res = { ok: false, error: errText(e) } }
              if (res !== null && res !== undefined && res.ok === true) { try { load() } catch (e) { /* reload */ } }
              return res
            }
            const wfTrig = (t) => {
              if (t === 'inbound') return ['mail', kbe('Inbound message', 'Message entrant')]
              if (t === 'scheduled') return ['calendar', kbe('Scheduled', 'Planifié')]
              if (t === 'manual') return ['play', kbe('Manual', 'Manuel')]
              return ['messageCircle', kbe('From a conversation', 'Depuis une conversation')]
            }
            const wfShapeWord = (t) => { const x = KB_WF_SHAPES.find((y) => y[0] === t); return x !== undefined ? x[1] : String(t || '') }
            const wfMm = (kyber.ui !== null && kyber.ui !== undefined && kyber.ui.members !== null && typeof kyber.ui.members === 'object') ? kyber.ui.members : {}
            const wfNewId = () => { let n = wfExtras.length + 2; while (wfAll.some((w) => w.id === 'wf-' + String(n))) n += 1; return 'wf-' + String(n) }
            const wfCreate = async () => {
              if (wfRoles.length === 0) return
              const id = wfNewId()
              setWfBusy('create')
              const res = await wfStore(wfAll.concat([{ id: id, name: kbe('New workflow', 'Nouveau workflow'), trigger: 'manual', topology: 'pipeline', stages: [{ id: 'step-1', roles: [wfRoles[0].id], mode: 'once', inputs: [], maxRounds: null, adversarial: false }] }]))
              setWfBusy(res !== null && res !== undefined && res.ok === true ? null : { err: (res && typeof res.error === 'string') ? res.error : kbe('write refused', 'écriture refusée') })
              if (res !== null && res !== undefined && res.ok === true) setWfOpen(id)
            }
            const wfOpened = wfOpen === null ? null : (wfAll.find((w) => w.id === wfOpen) || null)
            const wfErr = (wfBusy !== null && typeof wfBusy === 'object' && typeof wfBusy.err === 'string') ? h('div', { className: 'kb8-wfl-err', role: 'alert' }, '✗ ' + wfBusy.err) : null
            const wfHelp = h('details', { className: 'hlp', 'data-kb': 'team-wf-help' },
              h('summary', null, kbe('Several workflows for one team', 'Plusieurs workflows pour une équipe')),
              h('p', { className: 'kb8-sub' }, kbe('The team runs one workflow: the one in its team file, marked “Runs”. The others are drafts kept beside the team: you can edit them, then make one the workflow the team runs. Starting a workflow on its own trigger (an inbound message, a schedule) is coming soon.', 'L’équipe exécute un seul workflow : celui de son fichier d’équipe, marqué « Exécuté ». Les autres sont des brouillons gardés à côté de l’équipe : tu peux les modifier, puis faire de l’un d’eux celui que l’équipe exécute. Lancer un workflow sur son propre déclencheur (un message entrant, un horaire) arrive bientôt.')))
            if (wfOpened === null) {
              headActs = [
                h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kb': 'team-wf-propose-open', onClick: () => { try { const el = document.querySelector('[data-kb="team-wf-propose"]'); if (el !== null) { el.open = true; el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } } catch (e) { /* scroll */ } } }, Icon('sparkles', 14), ' ' + kbe('Propose with Kaby', 'Proposer avec Kaby')),
                h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-primary', 'data-kb': 'team-wf-new', disabled: wfRoles.length === 0 || wfAll.length >= 12 || wfBusy === 'create', onClick: () => { try { wfCreate() } catch (e) { /* new */ } } }, Icon('plus', 14), ' ' + kbe('New workflow', 'Nouveau workflow'))]
              return h('div', { 'data-kb': 'team-wf-list' },
                wfErr,
                h('div', { className: 'wlist' }, wfAll.map((w) => {
                  const tr = wfTrig(w.trigger)
                  const runs = w.id === 'main'
                  const n = w.stages.length
                  return h('div', { key: w.id, className: 'wcard' + (runs ? '' : ' off') },
                    h('button', { type: 'button', className: 'wmain', 'data-kb': 'team-wf-card', 'data-wf': w.id, onClick: () => { setWfBusy(null); setWfOpen(w.id) } },
                      h('span', { className: 'wt' },
                        h('strong', null, w.name),
                        h('span', { className: 'sub' }, Icon(tr[0], 13), ' ' + tr[1] + ' · ' + wfShapeWord(w.topology) + ' · ' + (n === 1 ? kbe('1 step', '1 étape') : kbe('{n} steps', '{n} étapes').replace('{n}', String(n))) + ' · ' + (runs ? kbe('runs', 'exécuté') : kbe('draft', 'brouillon')))),
                      h('span', { className: 'fmini', 'aria-hidden': 'true' }, w.stages.slice(0, 5).map((st, i2) => [
                        (i2 > 0 ? h('span', { key: 'a' + String(i2), className: 'fa' }, Icon('chevronRight', 12)) : null),
                        h('span', { key: 's' + String(i2), className: 'fs' }, st.roles.slice(0, 3).map((rid, j2) => { const r0 = wfRoles.find((x) => x.id === rid); const nm = r0 !== undefined ? String(r0.name || r0.id) : String(rid); return h(React.Fragment, { key: 'f' + String(j2) }, kbV9Face(nm, (wfMm[String(rid)] !== undefined && wfMm[String(rid)] !== null) ? kbMemberAvatarUrl(rootId, kyber.id, String(rid), '0') : '', 20)) }))]))),
                    h('span', { role: 'switch', className: 'sw' + (runs ? ' on' : ''), 'aria-checked': runs ? 'true' : 'false', 'aria-disabled': 'true', title: runs ? kbe('The team runs this workflow.', 'L’équipe exécute ce workflow.') : kbe('Coming soon', 'Bientôt') }))
                })),
                wfHelp,
                h('details', { className: 'hlp', 'data-kb': 'team-wf-propose' }, h('summary', null, kbe('Describe a new workflow in words', 'Décrire un nouveau workflow avec des mots')), h('div', { className: 'hb' }, proposeBlock)))
            }
            const isMain = wfOpened.id === 'main'
            const wfRename = (v) => {
              const name = String(v || '').trim().slice(0, 60)
              if (name === '' || name === wfOpened.name) return
              wfStore(wfAll.map((w) => (w.id === wfOpened.id ? Object.assign({}, w, { name: name }) : w)))
            }
            const wfPromote = async () => {
              if (wfBusy !== 'confirm-promote') { setWfBusy('confirm-promote'); return }
              setWfBusy('promote')
              const errOf = (r) => ((r && typeof r.error === 'string') ? r.error : kbe('write refused', 'écriture refusée'))
              // The list first (it is only the UI file), then kyber.yml (kept with a backup by kybers/save); a refused yml puts the list back.
              const oldMain = { id: wfOpened.id, name: wfMain.name, trigger: wfMain.trigger, topology: wfMain.topology, stages: wfMain.stages }
              const list = wfAll.map((w) => (w.id === 'main' ? { id: 'main', name: wfOpened.name, trigger: wfOpened.trigger } : (w.id === wfOpened.id ? oldMain : w)))
              const res1 = await wfStore(list)
              if (res1 === null || res1 === undefined || res1.ok !== true) { setWfBusy({ err: errOf(res1) }); return }
              let res = null
              try { res = await host.call('kybers/save', { path: s.detailPath, workflow: { topology: wfOpened.topology, stages: wfStagesOf(wfOpened.stages) } }) } catch (e) { res = { ok: false, error: errText(e) } }
              if (res === null || res === undefined || res.ok !== true) { await wfStore(wfAll); setWfBusy({ err: errOf(res) }); return }
              try { await load() } catch (e) { /* reload */ }
              setWfBusy(null)
              setWfOpen('main')
              setWfRev((x) => x + 1)
            }
            const wfDelete = async () => {
              if (wfBusy !== 'confirm-delete') { setWfBusy('confirm-delete'); return }
              setWfBusy('delete')
              const res = await wfStore(wfAll.filter((w) => w.id !== wfOpened.id))
              if (res !== null && res !== undefined && res.ok === true) { setWfBusy(null); setWfOpen(null) } else setWfBusy({ err: (res && typeof res.error === 'string') ? res.error : kbe('write refused', 'écriture refusée') })
            }
            return h('div', { style: bare },
              h('div', { className: 'kb8-wfl-head', 'data-kb': 'team-wf-head' },
                h('button', { type: 'button', className: 'kb8-th-back', 'data-kb': 'team-wf-back', onClick: () => { setWfBusy(null); setWfOpen(null) } }, Icon('chevronLeft', 14), ' ' + kbe('Workflows', 'Workflows')),
                h('input', { key: 'nm-' + wfOpened.id + '-' + wfOpened.name, className: 'kb8-wfl-name', 'aria-label': kbe('Workflow name', 'Nom du workflow'), defaultValue: wfOpened.name, maxLength: 60, onBlur: (e) => wfRename(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') { try { e.currentTarget.blur() } catch (err) { /* blur */ } } } }),
                h('span', { className: 'kb8-wfl-state' + (isMain ? ' on' : '') }, isMain ? kbe('Runs', 'Exécuté') : kbe('Draft', 'Brouillon')),
                h('span', { style: { flex: 1 } }),
                (isMain ? null : h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'team-wf-promote', disabled: wfBusy === 'promote', onClick: () => { try { wfPromote() } catch (e) { /* promote */ } } }, Icon('star', 14), ' ' + (wfBusy === 'confirm-promote' ? kbe('Replace the workflow the team runs?', 'Remplacer le workflow que l’équipe exécute ?') : kbe('Make it the one the team runs', 'En faire celui que l’équipe exécute')))),
                (isMain ? null : h('button', { type: 'button', className: 'kb8-chip kb8-wfe-del', 'data-kb': 'team-wf-delete', disabled: wfBusy === 'delete', onClick: () => { try { wfDelete() } catch (e) { /* delete */ } } }, Icon('trash', 14), ' ' + (wfBusy === 'confirm-delete' ? kbe('Delete for good?', 'Supprimer pour de bon ?') : kbe('Delete', 'Supprimer'))))),
              wfErr,
              h(KbWfEditor, {
                key: wfOpened.id + '-' + String(wfRev) + (isMain ? '' : '-' + JSON.stringify(wfOpened.stages).length), yml: wfData.yml,
                topo: { topology: wfOpened.topology, stages: wfOpened.stages }, roles: wfRoles, kyberId: kyber.id,
                title: kbe('Steps', 'Étapes'), trigger: wfOpened.trigger,
                fileNote: isMain ? kbe('in the team file', 'dans le fichier de l’équipe') : kbe('a draft kept beside the team, not run yet', 'un brouillon gardé à côté de l’équipe, pas encore exécuté'),
                storeKey: 'team.' + String(kyber.id) + (isMain ? '' : '.' + wfOpened.id),
                onSave: isMain ? ((wf) => host.call('kybers/save', { path: s.detailPath, workflow: wf })) : ((wf) => wfStore(wfAll.map((w) => (w.id === wfOpened.id ? Object.assign({}, w, { topology: wf.topology, stages: wf.stages }) : w)))),
                onSaved: () => { setWfEditing(false); setWfRev((n) => n + 1); try { load() } catch (e) { /* reload */ } },
                onCancel: () => setWfEditing(false)
              }),
              (isMain ? h('details', { className: 'kb8-wfe-raw', 'data-kb': 'team-wf-propose' }, h('summary', null, kbe('Describe a new workflow in words', 'Décrire un nouveau workflow avec des mots')), proposeBlock) : null))
          }
          return h('div', { style: card },
            (topo !== null && wfData.etat === 'ok' && typeof s.detailPath === 'string')
              ? h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
                h('span', { className: 'kb8-sub', style: { flex: 1 } }, kbe('The steps this team works through, read from its team file.', 'Les étapes par lesquelles passe cette équipe, lues dans son fichier.')),
                h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'team-wf-edit-open', onClick: () => setWfEditing(true) }, Icon('pencil', 14), ' ' + kbe('Edit the steps', 'Modifier les étapes')))
              : null,
            (wfData.etat === 'chargement' || wfData.etat === 'init') ? h('span', { className: 'kb8-sub' }, kbe('Reading the team file…')) : null,
            (wfData.etat === 'vide') ? h('span', { className: 'kb8-sub' }, kbt('ui.noyaml')) : null,
            (wfData.etat === 'vide' && wfData.err) ? h('div', { className: 'kb8-sub', style: { color: 'var(--dsw-alias-state-error-primary)', fontSize: '12px', wordBreak: 'break-all' } }, String(wfData.err)) : null,
            (graphe !== null) ? h(KbFlowCanvas, {
              nodes: kbWfCards(graphe), links: graphe.aretes.map((e) => ({ from: e.from, to: e.to, label: null, tone: null })),
              selId: wfPick, onSelect: (id) => { try { setWfPick(wfPick === String(id) ? null : String(id)) } catch (e) { /* clic graphe */ } },
              storeKey: 'team.' + String(kyber.id), fitHeight: 520 }) : null,
            (graphe !== null) ? h('div', { className: 'kb8-sub', style: { display: 'flex', gap: '14px', flexWrap: 'wrap' } },
              [[KB_WF_MODES.once, kbe(' once')], [KB_WF_MODES.forEach, kbe(' per item')], [KB_WF_MODES.untilConverged, ' converge'], [{ k: KB_WF_ADV.k, g: KB_WF_ADV.g }, ' adversarial']].map((x, i) => h('span', { key: i, className: 'kbfc-k-' + x[0].k }, h('b', { style: { color: 'var(--k)' } }, x[0].g), x[1]))) : null,
            (carte !== null) ? h('div', { style: { background: 'var(--dsw-alias-bg-layer-2)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '12px', padding: '10px 12px', fontSize: '12.5px', color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'pre-wrap', display: 'flex', flexDirection: 'column', gap: '6px' } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
                h('span', { style: { fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, kbe('Stage "') + wfPick + kbe('"')),
                h('button', { type: 'button', className: 'kb8-chip', onClick: () => setWfPick(null) }, kbe('close'))),
              carte) : null,
            (topo !== null) ? h('pre', { style: { margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'var(--dsw-font-markdown-code-font-family)', fontSize: '12.5px', lineHeight: 1.55, color: 'var(--dsw-alias-label-secondary)' } }, kbWfTraducteur.traduire(topo)) : null,
            (verif.erreurs.length > 0) ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', color: 'var(--dsw-alias-state-error-primary)', fontSize: '12.5px' } }, verif.erreurs.map((e, i) => h('div', { key: 'e' + String(i) }, '✗ ' + e))) : null,
            (verif.avertissements.length > 0) ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', color: 'var(--dsw-alias-state-warn-primary)', fontSize: '12.5px' } }, verif.avertissements.map((e, i) => h('div', { key: 'a' + String(i) }, '⚠ ' + e))) : null,
            (wfData.yml !== '') ? h('details', {},
              h('summary', { style: { cursor: 'pointer', fontSize: '12.5px', color: 'var(--dsw-alias-label-tertiary)' } }, kbe('kyber.yml — raw text')),
              h('pre', { style: { margin: '8px 0 0', whiteSpace: 'pre-wrap', fontFamily: 'var(--dsw-font-markdown-code-font-family)', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, wfData.yml)) : null,
            // ── Sens 2 : phrase en français → kyber.yml proposé → Apply/Reject ──
            // La proposition passe TOUJOURS par le lecteur + contrôleur local,
            // et l'aller-retour en français s'affiche AVANT le bouton Appliquer.
            proposeBlock)
        }
        if (tab === 'Identity') {
          const idtMode = idtModePair[0] !== null ? idtModePair[0] : (hasAvatar === true ? 'image' : 'icon')
          const idtPic = avatarImg()
          const idtRoles = Array.isArray(kyber.roles) === true ? kyber.roles : []
          const idtMission = typeof kyber.mission === 'string' ? kyber.mission.trim() : ''
          const idtFirst0 = (idtMission.split(/(?<=[.!?])\s/)[0] || '')
          const idtFirst = idtFirst0.length > 140 ? idtFirst0.slice(0, 139).trimEnd() + '…' : idtFirst0
          const idtStarters = (Array.isArray(draft.starters) ? draft.starters : []).filter((x) => x !== null && x !== undefined).slice(0, 2)
          // Mockup v9 markup: `.idg` (the fields, Appearance and Team faces on the left, the sticky live preview on the right).
          const idtColor = kbHex(draft.color)
          const idtTile = (size, color, icon, pic) => h('span', { className: 'tile4 s' + size + (color === '' ? ' none' : ''), style: { '--c': color !== '' ? color : undefined, position: 'relative' } }, h(KbDynIcon, { name: icon || KB_DEFAULT_ICON, size: size >= 56 ? 26 : 16 }), pic)
          return h('div', { className: 'idg', 'data-kb': 'team-identity' },
            h('div', null,
              h('div', { className: 'c4' },
                h('label', { className: 'lbl', htmlFor: 'kb9-idn' }, kbt('kbui.col.name')),
                h('input', { id: 'kb9-idn', className: 'field', 'data-kb': 'team-name', value: draft.name, onChange: (e) => update({ name: e.target.value }) }),
                h('span', { className: 'lbl', style: { marginTop: '12px' } }, kbe('Mission, in one sentence', 'Mission, en une phrase')),
                h('div', { className: 'field', style: { minHeight: '64px' }, 'data-kb': 'team-mission' }, idtMission !== '' ? idtMission : kbe('No mission written yet.', 'Aucune mission écrite pour l’instant.')),
                h('p', { className: 'fine' }, kbe('Read by Kaby to know when to hand over to the team.', 'Kaby la lit pour savoir quand passer la main à l’équipe.'))),
              h('div', { className: 'c4' },
                h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', null, kbe('Appearance', 'Apparence')), h('p', null, kbe('An icon and a colour, or an image.', 'Une icône et une couleur, ou une image.')))),
                h('div', { className: 'row', style: { alignItems: 'center', gap: '16px' } },
                  h('button', { type: 'button', className: 'tilebtn', 'aria-label': kbe('Change the icon', 'Changer l’icône'), onClick: () => { idtModePair[1]('icon'); idtIconPair[1](!idtIconPair[0]) } }, idtTile(56, idtColor, draft.icon, idtPic)),
                  h('div', { className: 'grow' },
                    h('div', { className: 'seg', role: 'group' },
                      h('button', { type: 'button', className: idtMode === 'icon' ? 'on' : '', 'aria-pressed': idtMode === 'icon' ? 'true' : 'false', onClick: () => idtModePair[1]('icon') }, kbe('Icon', 'Icône')),
                      h('button', { type: 'button', className: idtMode === 'image' ? 'on' : '', 'aria-pressed': idtMode === 'image' ? 'true' : 'false', onClick: () => idtModePair[1]('image') }, kbe('Image', 'Image'))),
                    (idtMode === 'icon'
                      ? h('div', { className: 'chips', style: { marginTop: '8px' } },
                        h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kb': 'team-icon-open', 'aria-expanded': idtIconPair[0] === true ? 'true' : 'false', onClick: () => idtIconPair[1](!idtIconPair[0]) }, Icon('search', 14), ' ' + kbe('Choose the icon', 'Choisir l’icône')),
                        h('span', { className: 'sub' }, kbe('from {n}', 'parmi {n}').replace('{n}', (Array.isArray(allIcons) ? allIcons.length : 0).toLocaleString(kbLocaleTag()))))
                      : h('div', { style: { marginTop: '8px' } }, kbLookImage({ hint: 'PNG, JPG, WebP, GIF or SVG · max 3 MB. Clicking an icon below replaces the image.', onFile: onAvatarFile, hasImage: hasAvatar === true, onClear: () => update({ clearAvatar: true }) }))))),
                (idtMode === 'icon' && idtIconPair[0] === true ? h('div', { style: { marginTop: '12px' } }, kbLookIcon({ icons: allIcons, query: iconQ, words: iconTags, onQuery: setIconQ, icon: draft.icon, color: draft.color, onPick: (n) => update({ icon: n, clearAvatar: true }) })) : null),
                // The Local/Hosted choice, its label and its sentence show together, and only in a build that speaks of Hosted (`KB_SHOW_HOSTED`).
                (KB_SHOW_HOSTED === true ? h('span', { className: 'kb8-parent' }, 'Type') : null),
                (KB_SHOW_HOSTED === true
                  ? h('div', { className: 'kb8-chips' },
                    h('button', { type: 'button', className: 'kb8-chip' + (draft.hosted !== true ? ' on' : ''), title: kbt('kbui.runs.locally'), onClick: () => update({ hosted: false }) }, Icon('monitor', 14), ' ' + kbt('kbui.local')),
                    h('button', { type: 'button', className: 'kb8-chip' + (draft.hosted === true ? ' on' : ''), title: kbt('kbui.hosted.alsoexists'), onClick: () => update({ hosted: true }) }, Icon('cloud', 14), ' ' + kbt('kbui.hosted')))
                  : null),
                (KB_SHOW_HOSTED === true ? h('span', { className: 'kb8-sub' }, kbt('kbui.hosted.means')) : null),
                h('div', { style: { marginTop: '14px' } },
                  h('div', { className: 'swr', 'data-kb': 'team-colours' }, KB_SWATCHES.map((c) => h('button', { type: 'button', key: c, className: idtColor === c ? 'on' : '', style: { '--sc': c }, 'aria-label': kbe('Colour ', 'Couleur ') + c, onClick: () => update({ color: c }) }))),
                  h('div', { className: 'row', style: { marginTop: '10px' } },
                    h('span', { className: 'sub' }, kbt('kbui.custom')),
                    h('label', { className: 'swc2', style: { '--sc': idtColor !== '' ? idtColor : KB_SWATCHES[0] } }, h('input', { type: 'color', 'aria-label': kbt('kbui.custom'), value: idtColor !== '' ? idtColor : KB_SWATCHES[0], onChange: (e) => update({ color: e.target.value }) })),
                    h('input', { className: 'field', style: { maxWidth: '120px' }, 'aria-label': kbt('kbui.custom'), value: idtColor, placeholder: '#635bff', onChange: (e) => update({ color: e.target.value }) })))),
              rolesBlock('faces')),
            h('div', null, h('div', { className: 'sticky4' }, h('div', { className: 'c4', 'data-kb': 'team-live-preview' },
              h('div', { className: 'sub', style: { marginBottom: '10px' } }, kbe('Live preview', 'Aperçu en direct')),
              h('div', { className: 'pv' }, h('span', { className: 'pvl' }, kbe('Agent list', 'Liste des équipes')),
                h('div', { className: 'pvrow' }, idtTile(32, idtColor, draft.icon, avatarImg()),
                  h('span', { className: 'grow' }, h('strong', null, draft.name || kyber.id), h('span', { className: 'sub' }, kbPlural(idtRoles.length, 'role') + (draft.cat ? ' · ' + draft.cat : ''))),
                  (idtRoles.some((r) => !(typeof r.model === 'string' && r.model.trim() !== '')) ? h('span', { className: 'pill warn' }, h('span', { className: 'd' }), kbe('No model', 'Sans modèle')) : h('span', { className: 'pill ok' }, h('span', { className: 'd' }), kbe('Ready', 'Prête'))))),
              h('div', { className: 'pv' }, h('span', { className: 'pvl' }, kbe('Conversation header', 'En-tête de conversation')),
                h('div', { className: 'pvchat' },
                  h('div', { className: 'pvrow' }, idtTile(28, idtColor, draft.icon, avatarImg()), h('strong', null, draft.name || kyber.id)),
                  (idtFirst !== '' ? h('div', { className: 'msg them' }, idtFirst) : null))),
              (idtStarters.length > 0 ? h('div', { className: 'pv' }, h('span', { className: 'pvl' }, kbe('Starter cards', 'Cartes de départ')),
                h('div', { className: 'pvst' }, idtStarters.map((st0, i) => h('span', { key: i, className: 'stcard' }, idtTile(28, kbHex(typeof st0.color === 'string' && st0.color !== '' ? st0.color : draft.color), st0.icon, null),
                  h('span', { className: 'grow' }, h('strong', null, String(st0.title || '')), (st0.description ? h('span', { className: 'sub' }, String(st0.description)) : null)))))) : null),
              h('div', { className: 'pv' }, h('span', { className: 'pvl' }, kbe('Widget bubble', 'Bulle du widget')),
                h('div', { className: 'pvw' }, h('span', { className: 'pvb', style: { '--c': idtColor !== '' ? idtColor : 'var(--dsw-alias-label-secondary)' } }, h(KbDynIcon, { name: draft.icon || KB_DEFAULT_ICON, size: 18 }), avatarImg())))))))
        }
        // A declaration, so Identity (above) can draw the team faces with it.
        function rolesBlock (part, speaker) {
          // Édition du Crew : brouillon par rôle (provider / model / prompt),
          // sélecteurs alimentés par le catalogue du host, sauvegarde via
          // `kybers/save` (écriture ciblée du kyber.yml + .bak). Les états vivent
          // en tête de composant (règle des hooks : l'onglet est conditionnel).
          const catalog = (s.data !== null && s.data !== undefined && s.data.catalog !== null && s.data.catalog !== undefined && s.data.catalog.providers !== null && s.data.catalog.providers !== undefined && typeof s.data.catalog.providers === 'object') ? s.data.catalog.providers : null
          const crewDirty = (kyber !== null && Array.isArray(kyber.roles) === true ? kyber.roles : []).filter((r) => {
            const d = crewDraft[r.id]
            if (d === undefined) return false
            return d.provider !== (r.provider || '') || d.model !== (r.model || '') || String(d.fallback) !== (typeof r.fallback === 'string' ? r.fallback : '') || String(d.prompt) !== (r.prompt || '')
          }).length
          const saveCrew = async () => {
            if (typeof s.detailPath !== 'string' || kyber === null) return
            setCrewState('saving')
            try {
              const payload = {}
              for (const r of (Array.isArray(kyber.roles) === true ? kyber.roles : [])) {
                const d = crewDraft[r.id]
                if (d === undefined) continue
                if (d.provider !== (r.provider || '') || d.model !== (r.model || '') || String(d.fallback) !== (typeof r.fallback === 'string' ? r.fallback : '') || String(d.prompt) !== (r.prompt || '')) {
                  payload[r.id] = { provider: d.provider, model: d.model, fallback: String(d.fallback), prompt: String(d.prompt) }
                }
              }
              const res = await host.call('kybers/save', { path: s.detailPath, roles: payload })
              if (res !== null && res !== undefined && res.ok === true) {
                setCrewState('ok')
                try { load() } catch (e) { /* rechargement */ }
              } else {
                setCrewState('err' + ((res !== null && res !== undefined && typeof res.error === 'string') ? res.error : kbe('unknown error')))
              }
            } catch (e) {
              setCrewState('err' + ((e !== null && e !== undefined && typeof e.message === 'string') ? e.message : String(e)))
            }
          }
          // ── Visages d'équipe : la carte posée au-dessus de l'éditeur du Crew ──
          // Elle décrit le casting (une phrase par rôle), lance l'appel unique et
          // montre les visages déjà en place. La re-découpe ne coûte rien : elle
          // rejoue la découpe locale sur la planche mémorisée par le host.
          const rolesVisages = (Array.isArray(kyber.roles) === true ? kyber.roles : []).filter((r) => r !== null && r !== undefined && typeof r.id === 'string').slice(0, 9)
          const membresUi = (kyber.ui !== null && kyber.ui !== undefined && typeof kyber.ui.members === 'object' && kyber.ui.members !== null) ? kyber.ui.members : {}
          const plancheUi = (kyber.ui !== null && kyber.ui !== undefined && kyber.ui.portraitSheet !== null && kyber.ui.portraitSheet !== undefined) ? kyber.ui.portraitSheet : null
          // Le persona d'un rôle : ce que l'utilisateur a saisi, sinon celui de la
          // planche mémorisée, sinon le point de départ génériqué.
          const lookDe = (id, rang) => {
            const saisi = visagesCast[id]
            if (saisi !== undefined && saisi !== '') return String(saisi)
            if (plancheUi !== null && Array.isArray(plancheUi.people) === true) {
              for (const x of plancheUi.people) { if (x !== null && x !== undefined && String(x.id) === String(id) && typeof x.look === 'string' && x.look.length > 0) return String(x.look) }
            }
            return kbLookDeRole(id, rang)
          }
          const visagesGo = async (recrop, model) => {
            const parPortrait = visagesMode === 'person' && recrop !== true
            if (parPortrait !== true && rolesVisages.length < 2) { setVisagesEtat('err'); setVisagesMsg(kbt('kbui.visages.needroles')); return }
            if (parPortrait === true && rolesVisages.length < 1) { setVisagesEtat('err'); setVisagesMsg(kbt('kbui.visages.needroles')); return }
            setVisagesEtat('busy')
            setVisagesMsg('')
            const people = rolesVisages.map((r, i) => ({ id: String(r.id), look: String(lookDe(String(r.id), i)) }))
            const modele = (model !== undefined && model !== null && model !== '') ? String(model) : visagesModel
            try {
              const res = await host.call('kybers/team-portraits', recrop === true
                ? { rootId: rootId, kyberId: kyber.id, recrop: true }
                : { rootId: rootId, kyberId: kyber.id, people: people, mode: visagesMode, model: modele })
              const ok = res !== null && res !== undefined && res.ok === true
              setVisagesEtat(ok === true ? 'ok' : 'err')
              if (ok === true) {
                const avert = (Array.isArray(res.warnings) === true && res.warnings.length > 0) ? ' — ' + res.warnings.join(' · ') : ''
                const n = (typeof res.avatars === 'number') ? res.avatars : res.faces
                const sec = (Number(res.ms) / 1000).toFixed(1)
                setVisagesMsg(String(res.faces) + '/' + String(people.length) + ' ' + kbt('kbui.visages.face') + ' · ' + String(res.ms) + ' ms · ' + String(res.model) + avert)
                setVisagesDern(String(n) + '/' + String(people.length) + ' ' + kbt('kbui.visages.face') + ' · ' + String(res.model) + ' · ' + sec + ' s')
                if (modele !== '') setVisagesModel(modele)
                setVisagesRev((n2) => n2 + 1)
                try { load() } catch (e) { /* rechargement */ }
              } else {
                setVisagesMsg((res !== null && res !== undefined && typeof res.error === 'string') ? res.error : kbt('kbui.visages.failed'))
              }
            } catch (e) {
              setVisagesEtat('err')
              setVisagesMsg(String((e !== null && e !== undefined && e.message !== undefined) ? e.message : e))
            }
          }
          // Un seul portrait : un appel image, la scène d'équipe n'est pas relue.
          const regenererUn = async (roleId) => {
            if (visagesPortrait !== '') return
            const id = String(roleId)
            const rang = rolesVisages.findIndex((r) => String(r.id) === id)
            const look = lookDe(id, rang < 0 ? 0 : rang)
            setVisagesPortrait(id)
            setVisagesMsg('')
            try {
              if (visagesCast[id] === undefined || visagesCast[id] === '') setVisagesCast((old) => Object.assign({}, old, { [id]: look }))
              const res = await host.call('kybers/member-portrait', { rootId: rootId, kyberId: kyber.id, memberId: id, look: look, model: visagesModel })
              const ok = res !== null && res !== undefined && res.ok === true
              setVisagesMsg(ok === true
                ? (id + ' · ' + String(res.model) + ' · ' + (Number(res.ms) / 1000).toFixed(1) + ' s')
                : ((res !== null && res !== undefined && typeof res.error === 'string') ? res.error : kbt('kbui.visages.failed')))
              if (ok === true) { setVisagesRev((n2) => n2 + 1); try { load() } catch (e) { /* rechargement */ } }
            } catch (e) {
              setVisagesMsg(String((e !== null && e !== undefined && e.message !== undefined) ? e.message : e))
            } finally { setVisagesPortrait('') }
          }
          // ── La maquette « Team members & modèles », portée au pixel ───────────
          // Le balisage, les styles et les classes sont repris tels quels de la
          // maquette (arbre converti depuis son HTML) : ce qui est câblé aux
          // routes réelles, c'est ce que la maquette simulait — visages
          // (kybers/team-portraits, kybers/member-portrait), modèle + repli
          // (kybers/save), aperçu voix (kybernos/tts/speak), sonde (« Probe
          // all »), panneau de détails, dialogue de voix custom. Les appels
          // audio/vidéo par rôle restent des boutons inertes (demande).
          // Ce que le host ne sait pas écrire — type, palier, exigences, mode
          // auto, voix, modes de génération, rôles ajoutés — vit dans
          // localStorage : un rôle « + Add a role » reste un brouillon local.
          return h(TeamTabMaquette, {
            rootId: rootId,
            kyber: kyber,
            detailPath: (typeof s.detailPath === 'string') ? s.detailPath : null,
            catalog: catalog,
            load: load,
            membresUi: membresUi,
            rev: visagesRev,
            lookDe: lookDe,
            part: part,
            speaker: speaker,
            onRolePage: part === 'members' ? ((v, info) => setRolePage(v === true ? ((info !== null && info !== undefined) ? info : true) : false)) : undefined,
            onModelSettings: (part === 'members' || part === 'model') ? (() => setTab('ModelSettings')) : undefined,
            addRef: part === 'members' ? addRoleRef : undefined,
          })
        }
        if (tab === 'Roles') {
          return h('div', null,
            rolesBlock('members'),
            roleOn ? null : h('div', { className: 'row lnk4', 'data-kb': 'roles-model-strip' },
              h('span', { className: 'sub grow' }, kbe('Each role says who picks its model · priority balance · failed models replaced', 'Chaque rôle dit qui choisit son modèle · priorité équilibrée · modèles en échec remplacés')),
              h('button', { type: 'button', className: 'link', onClick: () => setTab('ModelSettings') }, kbe('Model settings', 'Réglages des modèles'))),
            // Mockup v9: the team's faces are on this page, under the members (they were a line pointing to Identity).
            roleOn ? null : rolesBlock('faces'))
        }
        if (tab === kbt('kbui.skills')) {
          // A component of its own with no effect, so the test harness can mount it alone; the store holds the optimistic state.
          headActs = [h('button', { type: 'button', key: 'b', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kb': 'team-skills-browse', title: kbt('kbui.skill.repo'), onClick: () => { try { set({ view: 'skills' }) } catch (e) { /* store unavailable */ } } }, Icon('externalLink', 14), ' ' + kbt('kbui.skills.browse'))]
          return h(TeamSkillsTab, {
            kyber: kyber,
            detailPath: (typeof s.detailPath === 'string') ? s.detailPath : '',
            roots: (s.data !== null && s.data !== undefined ? s.data.roots : null),
          })
        }
        if (tab === kbt('kbui.insight')) {
          // Onglet dédié : lecture réelle (ledger + journaux + versions) via
          // `kybers/insight`. Le composant est montable seul avec une charge
          // utile figée (`props.insight`) pour le harnais.
          return h(KbiOngletsInsight, {
            kyber: kyber,
            rootId: rootId,
            sessionId: (typeof s.sessionId === 'string') ? s.sessionId : '',
          })
        }
        if (tab === kbt('kbui.quality')) {
          // Onglet Quality Score : 6 KPIs réels (`kybers/quality`) + 2 boutons
          // qui ouvrent un nouveau chat (skill prompt-lab / feedback-miner).
          // La vedette est portée par une AUTRE session de travail (commit
          // e11c74f a posé l'onglet et son crochet sans son composant) : tant
          // qu'elle n'est pas là, l'onglet reste vide au lieu de faire lever le
          // rendu. Le try/catch couvre aussi le cas d'un `const` déclaré plus
          // bas (zone morte temporelle) : un simple typeof lèverait.
          let Vedette = null
          try { Vedette = KbQualityTab } catch (e) { Vedette = null }
          return Vedette === null ? null : h(Vedette, {
            kyber: kyber,
            rootId: rootId,
            sessionId: (typeof s.sessionId === 'string') ? s.sessionId : '',
          })
        }
        // ── Connecteurs : ce que l'EQUIPE reclame, puis ce que le compte a ────
        // reellement connecte. Meme source que l'onglet du projet.
        if (tab === kbt('kbui.connecteurs')) {
          const connTeamNote = (() => {
            if (connTeamReal === null) return kbe('Reading the Composio connections…')
            if (connTeamReal.configured === false) return kbe('No Composio key configured on this machine: no real connection can be listed.')
            const nb = (Array.isArray(connTeamReal.connections) === true ? connTeamReal.connections : []).filter((c) => Array.isArray(c.accounts) === true && c.accounts.length > 0).length
            if (nb === 0) return kbe('No real Composio connection found on this account.')
            return kbe('Real Composio connections — ') + String(nb) + (nb > 1 ? kbe(' connected tools') : kbe(' connected tool')) + kbe(' (whole account, not only what this team claims)')
          })()
          const pillT = { fontFamily: 'ui-monospace,monospace', fontSize: '10px', letterSpacing: '.06em', borderRadius: '999px', padding: '4px 10px', border: '1px solid var(--dsw-alias-border-l1)', color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'nowrap' }
          // Mockup v9: « What the roles ask for », then « Your connected apps » (the whole account), then why there are two lists.
          return h('div', null,
            h('div', { className: 'c4' },
              h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', null, kbe('What the roles ask for', 'Ce que demandent les rôles')))),
              connTeamDeclared.length === 0
                ? h('p', { className: 'fine' }, connTeamYaml === null ? kbe('Reading the claimed tools…') : kbt('kbui.conn.team.none'))
                : h('div', { className: 'list', 'data-kb': 'team-conn-declared' }, connTeamDeclared.map((d) => h('div', { className: 'it', key: 'td/' + d.key },
                  h(KbConnTile, { slug: d.slug, name: d.name }),
                  h('span', { className: 'ttx' }, h(KbConnName, { slug: d.slug }), h('span', { className: 'sub' }, kbt('kbui.tools') + (d.role.length > 0 ? ' · ' + d.role : ''))),
                  h('span', { style: Object.assign({}, pillT, { color: 'var(--dsw-alias-state-success-primary)', borderColor: 'var(--dsw-alias-state-success-primary)' }) }, kbt('kbui.conn.enable')))))),
            h('div', { className: 'c4' },
              h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', null, kbe('Your connected apps · {n}', 'Tes apps connectées · {n}').replace('{n}', String(connTeamRows.length))), h('p', { 'data-kb': 'team-connectors-source' }, connTeamNote))),
            (connTeamRows.length === 0 ? null : h('div', { className: 'list' }, connTeamRows.map((c) => h('div', { className: 'it', key: c.key, style: { flexWrap: 'wrap' } },
              h(KbConnTile, { slug: c.slug, name: c.name }),
              h('span', { className: 'ttx' }, h(KbConnName, { slug: c.slug }), h('span', { className: 'sub' }, c.meta)),
              ((c.state === 'ACTIVE' || c.state === 'READY') ? null : h('span', { style: Object.assign({}, pillT, c.state === 'ACTIVE' || c.state === 'READY' ? { color: 'var(--dsw-alias-state-success-primary)', borderColor: 'var(--dsw-alias-state-success-primary)' } : (c.state === 'FAILED' ? { color: 'var(--dsw-alias-state-error-primary)', borderColor: 'var(--dsw-alias-state-error-primary)' } : null)) }, String(c.state).charAt(0) + String(c.state).slice(1).toLowerCase())),
              h('button', {
                type: 'button', className: 'kb8-iconbtn', 'data-kb': 'team-conn-toggle',
                title: (c.real === true && c.account !== null && c.account !== undefined && c.account !== '') ? (connTeamArm === c.key ? kbt('kbui.conn.confirm') : kbt('kbui.conn.disable')) : kbt('kbui.conn.enable'),
                'aria-label': ((c.real === true && c.account !== null && c.account !== undefined && c.account !== '') ? (connTeamArm === c.key ? kbt('kbui.conn.confirm') : kbt('kbui.conn.disable')) : kbt('kbui.conn.enable')) + kbfSep() + kbAppName(c.slug),
                onClick: (e) => { if (e !== undefined && e.stopPropagation !== undefined) e.stopPropagation(); connTeamAgir(c) },
                'data-arm': connTeamArm === c.key ? '1' : '0',
                style: { width: '28px', height: '28px', flex: '0 0 auto' },
              }, Icon((c.real === true && c.account !== null && c.account !== undefined && c.account !== '') ? (connTeamArm === c.key ? 'check' : 'x') : 'plus', 15)),
              (connTeamAction !== null && connTeamAction.key === c.key
                ? h('div', { className: 'kb8-docfiche', 'data-kb': 'team-conn-etat', style: { flexBasis: '100%', width: '100%' }, onClick: (e) => { if (e !== undefined && e.stopPropagation !== undefined) e.stopPropagation() } },
                  h('span', { className: 'kb8-parent', style: connTeamAction.etat === 'err' ? { color: 'var(--dsw-alias-state-error-primary)' } : undefined }, connTeamAction.message),
                  (connTeamAction.lien === null || connTeamAction.lien === undefined)
                    ? null
                    : h('a', { className: 'kb8-docdl', 'data-kb': 'team-conn-link', href: connTeamAction.lien, target: '_blank', rel: 'noopener' }, Icon('link', 14), kbt('kbui.conn.openlink')))
                : null)))))),
            h('details', { className: 'hlp' }, h('summary', null, kbe('Why two lists', 'Pourquoi deux listes')), h('div', { className: 'hb' }, h('p', null, kbe('The first list is what the roles of this team ask for in their team file. The second is every app connected to your account: the team can use those too.', 'La première liste est ce que les rôles de l’équipe demandent dans leur fichier. La seconde est chaque app connectée à ton compte : l’équipe peut aussi s’en servir.')))))
        }
        if (tab === kbt('kbw.tab')) {
          // Onglet Widget : plusieurs widgets par kyber, CGU portées par le
          // créateur, magasin localStorage racine+kyber (même parti pris que
          // l'onglet Team). Composant dédié, montable seul par le harnais.
          return h(KbWidgetTab, { kyber: kyber, rootId: rootId })
        }
        if (tab === 'Settings') return h('div', { style: bare }, h('div', { style: card },
          h('div', { className: 'kb8-idt-h' }, h('strong', null, kbe('Category', 'Catégorie'))),
          h('div', { className: 'kb8-chips kb8-chips-sm' }, ['Sales', 'Marketing', 'Support', 'Finance', 'Engineering'].map((c) => h('button', { type: 'button', key: c, className: 'kb8-chip' + (draft.cat === c ? ' on' : ''), onClick: () => update({ cat: c }) }, c)))),
          h('div', { style: card },
          h('div', { className: 'kb8-idt-h' }, h('strong', null, 'Tags'), h('span', null, kbe('{n} of 10.', '{n} sur 10.').replace('{n}', String(Array.isArray(draft.tags) ? draft.tags.length : 0)))),
          h('div', { className: 'kb8-chips' }, draft.tags.map((t) => h('button', { type: 'button', key: t, className: 'kb8-chip on', title: kbt('kbui.remove') + t, onClick: () => update({ tags: draft.tags.filter((x) => x !== t) }) }, t + ' ✕'))),
          h('div', { style: { display: 'flex', gap: '8px' } },
            h('input', { value: tagsText, placeholder: kbt('kbui.add.tag'), list: 'kb8-taglist', onChange: (e) => setTagsText(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') addTag(tagsText) }, style: Object.assign({}, field, { flex: 1 }) }),
            h('button', { type: 'button', className: 'kb8-chip', onClick: () => addTag(tagsText) }, 'Add')),
          h('datalist', { id: 'kb8-taglist' }, tagSuggestions.map((t) => h('option', { key: t, value: t }))),
          h('span', { className: 'kb8-sub' }, kbt('kbui.tags.hint'))),
          h('div', { style: card }, h(TeamStarters, {
            starters: Array.isArray(draft.starters) ? draft.starters : [],
            icons: iconList,
            color: draft.color,
            // Le Brain a besoin de la mission (la description de l'équipe) et de
            // l'identité de la fiche : rien d'autre ne sort d'ici.
            mission: (kyber !== null && kyber !== undefined && typeof kyber.mission === 'string') ? kyber.mission : '',
            teamName: draft.name,
            rootId: rootId,
            kyberId: (kyber !== null && kyber !== undefined) ? kyber.id : '',
            sessionId: (typeof s.sessionId === 'string') ? s.sessionId : '',
            onChange: (next) => update({ starters: next }),
          })))
        return h('div', { className: 'kb8-danger', style: card },
          h('span', { className: 'kb8-danger-ic', 'aria-hidden': 'true' }, Icon('trash', 16)),
          h('div', { className: 'kb8-danger-tx' },
          h('span', { className: 'kb8-name' }, kbe('Delete this team', 'Supprimer cette équipe')),
          // Deleting an Agent Team (AGT-14): a team of the person's own DSH home is MOVED to a trash folder (the host's kyber-delete, kyber-trash.mjs), after a confirmation.
          // Where it cannot be done the button stays visible and off, and the reason is a sentence on the page (a tooltip is invisible on a phone). The Digital Clone keeps its own sentence.
          (protectedTeam ? h('span', { className: 'kb8-sub' }, draft.name + kbt('kbui.frag.digitalclone')) : h('span', { className: 'kb8-sub', 'data-kb': 'kyber-delete-note' }, kbt(canDelete === true ? 'kbui.delete.what' : 'kbui.delete.project'))),
          (delErr !== '' ? h('span', { className: 'kb8-sub', role: 'alert', 'data-kb': 'kyber-delete-error', style: { color: 'var(--dsw-alias-state-error-primary)' } }, delErr) : null),
          ),
          h('button', { type: 'button', className: 'kb8-danger-btn', 'data-kb': 'kyber-delete', 'aria-label': kbt('kbui.delete.kyber'), disabled: canDelete !== true, onClick: () => { if (canDelete === true) { setDelErr(''); setDelAsk(true) } }, style: canDelete === true ? undefined : { opacity: .5 } }, kbe('Delete…', 'Supprimer…')))
      })()
      const saveLabel = saving === 'saving' ? kbt('kbui.saving') : (saving === 'pending' ? kbt('kbui.unsaved') : (saving === 'ok' ? kbt('kbui.saved.check') : (saving === 'err' ? kbt('kbui.retry.save') : kbe('Saved', 'Enregistré'))))
      const teamRoles = (kyber !== null && kyber !== undefined && Array.isArray(kyber.roles) === true) ? kyber.roles : []
      const teamNoModel = teamRoles.filter((r) => !(typeof r.model === 'string' && r.model.trim() !== '')).length
      const teamCounts = { Roles: teamRoles.length, Workflow: 1 + ((kyber !== null && kyber !== undefined && kyber.ui !== null && kyber.ui !== undefined && Array.isArray(kyber.ui.workflows) === true) ? kyber.ui.workflows.filter((w) => w !== null && typeof w === 'object' && w.id !== 'main' && Array.isArray(w.stages) === true).length : 0) }
      if (kyber !== null && kyber !== undefined && Array.isArray(kyber.skillsDeclared) === true) teamCounts[kbt('kbui.skills')] = kyber.skillsDeclared.length
      const saveColor = saving === 'err' ? 'var(--dsw-alias-state-error-primary)' : (saving === 'ok' ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-label-secondary)')
      // The sheet is drawn as the mockup v9 draws it (2026-12-06): a header (crumb, tile, name, state, Ask Kaby), then the menu beside the page.
      // A member opened from Members keeps both: the header names the member, the page shows « ‹ Members » and the member's tabs.
      const roleInfo = (roleOn === true && rolePagePair[0] !== null && typeof rolePagePair[0] === 'object') ? rolePagePair[0] : null
      const goGallery = () => { if (saving === 'pending') { try { saveNow() } catch (e) { /* sauvegarde */ } } set({ view: 'gallery' }) }
      const headName = roleInfo !== null ? roleInfo.name : (draft.name || kyber.id)
      const headKind = roleInfo !== null ? kbe('Role', 'Rôle') : (teamRoles.length === 1 ? kbe('Agent · 1 member', 'Agent · 1 membre') : kbe('Team · {n} members', 'Équipe · {n} membres').replace('{n}', String(teamRoles.length)))
      const headMeta = roleInfo !== null ? kbe('in {t}', 'dans {t}').replace('{t}', draft.name || kyber.id) : [teamRoles.map((r) => String(r.name || r.id)).join(', '), (kyber.ui !== null && kyber.ui !== undefined && typeof kyber.ui.category === 'string' && kyber.ui.category.length > 0) ? kyber.ui.category : ''].filter((x) => x !== '').join(' · ')
      const headWarn = roleInfo !== null ? (roleInfo.ready === false ? 1 : 0) : teamNoModel
      return h('div', { className: 'kb8-page kb9m kb9m-frame', 'data-kb-pw-default': '1120' },
        (delAsk === true ? h(KbConfirm, { title: kbt('kbui.delete.confirm.title'), body: kbt('kbui.delete.confirm.body'), confirmLabel: kbt('kbui.delete.kyber'), onConfirm: deleteTeam, onClose: () => setDelAsk(false) }) : null),
        h('header', { className: 'top', 'data-kb': roleInfo !== null ? 'role-head' : 'team-head' },
          h('div', { className: 'crumbrow' },
            (roleInfo !== null
              ? h('button', { type: 'button', className: 'crumb', 'data-kb': 'role-head-back', onClick: () => { if (typeof roleInfo.back === 'function') roleInfo.back() } }, Icon('chevronLeft', 14), draft.name || kyber.id)
              : h('button', { type: 'button', className: 'crumb', 'data-kb': 'team-back', onClick: goGallery }, Icon('chevronLeft', 14), kbe('Agent Teams', 'Équipes d’agents')))),
          h('button', { type: 'button', className: 'tile', 'data-kb': 'team-tile', 'aria-label': kbe('Change the icon and colour', 'Changer l’icône et la couleur'), style: { '--c': draft.color || 'var(--dsw-alias-label-secondary)' }, onClick: () => setTab('Identity') },
            h(KbDynIcon, { name: draft.icon || KB_DEFAULT_ICON, size: 22 }), avatarImg(),
            h('span', { className: 'edit' }, Icon('pencil', 11))),
          h('div', { className: 'ttl' },
            h('div', { className: 'nm' }, h('h1', { className: 'kb8-th-name' }, headName), h('span', { className: 'pill' }, headKind)),
            h('div', { className: 'meta' }, headMeta)),
          h('span', { className: 'sub', style: { color: saveColor } }, saveLabel),
          (headWarn > 0
            ? h('button', { type: 'button', className: 'pill warn', 'data-kb': 'team-state', onClick: () => setTab('Roles') }, h('span', { className: 'd' }), roleInfo !== null ? kbe('No model', 'Sans modèle') : kbe(headWarn + ' without a model', headWarn + ' sans modèle'))
            : h('span', { className: 'pill ok', 'data-kb': 'team-state' }, h('span', { className: 'd' }), kbe('Ready', 'Prête'))),
          h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', 'data-kb': 'team-ask-kaby', onClick: () => kbStartChatText(kbe('About my AI Agent Team “' + (draft.name || kyber.id) + '”: ', 'À propos de mon équipe d’agents IA « ' + (draft.name || kyber.id) + ' » : ')) }, kbe('Ask Kaby', 'Demander à Kaby')),
          h('span', { className: 'kb8-th-more' },
            h('button', { type: 'button', className: 'iconbtn', 'aria-label': kbe('More actions', 'Plus d’actions'), 'aria-expanded': headMenu === true ? 'true' : 'false', 'data-kb': 'team-more', onClick: () => setHeadMenu(headMenu !== true) }, Icon('more', 16)),
            (headMenu === true ? h('div', { className: 'kb8-th-menu', role: 'menu' },
              h('button', { type: 'button', role: 'menuitem', onClick: () => { setHeadMenu(false); saveNow() } }, kbt('kbui.save.now')),
              h('button', { type: 'button', role: 'menuitem', className: 'danger', onClick: () => { setHeadMenu(false); setTab('Danger Zone') } }, kbt('kbui.dangerzone'))) : null))),
        h('div', { className: 'body', 'data-kb': 'team-sheet' },
          h(KbV9Nav, { current: roleOn ? 'members' : v9Cur, counts: { members: teamRoles.length, workflows: v9Wf, skills: teamCounts[kbt('kbui.skills')] }, dots: teamNoModel > 0 ? { model: 'bad' } : null, label: kbe('Sections of this AI Agent Team', 'Sections de cette équipe d’agents IA'), hook: 'team-section', tabOf: (id) => v9Tab[id], onPick: (id) => { if (roleOn && roleInfo !== null && typeof roleInfo.back === 'function' && id !== 'members') roleInfo.back(); setTab(v9Tab[id]) } }),
          h('main', { className: 'main kb8-te-pane', 'data-kb': 'team-pane' },
            (kbTeamPageHead(tab) !== null && roleOn !== true && tab !== kbt('kbui.insight') && tab !== kbt('kbui.quality') && !(tab === 'Workflow' && v9Roles.length === 1) ? h('div', { className: 'ph', 'data-kb': 'team-page-head' }, h('div', { className: 'grow' }, h('h2', null, kbTeamPageHead(tab, draft.name || kyber.id)[0]), (kbTeamPageHead(tab, draft.name || kyber.id)[1] ? h('p', null, kbTeamPageHead(tab, draft.name || kyber.id)[1]) : null)), headActs, (tab === 'Roles' ? h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-primary', 'data-kb': 'role-add', onClick: () => { if (typeof addRoleRef.current === 'function') addRoleRef.current() } }, Icon('plus', 14), ' ' + kbe('Add a member', 'Ajouter un membre')) : null)) : null),
            pane)))
    }
    // Each page of an Agent Team opens on its name and one sentence, as the mockup heads them.
    const kbTeamPageHead = (t, who) => {
      if (t === 'Overview') return [kbe('Overview', 'Vue d’ensemble'), kbe('What this team is and how it is doing.', 'Ce qu’est cette équipe et comment elle va.')]
      if (t === 'Conversations') return [kbe('Conversations', 'Conversations'), kbConvHeadSub(who || '')]
      if (t === 'Roles') return [kbe('Members', 'Membres'), kbe('Each member has a persona, instructions and a model.', 'Chaque membre a une persona, des instructions et un modèle.')]
      if (t === 'VoiceFace') return [kbe('Voice & face', 'Voix et visage'), kbe('How the team sounds and looks in calls.', 'Comment l’équipe sonne et apparaît dans les appels.')]
      if (t === 'Workflow') return [kbe('Workflows', 'Workflows'), kbe('Each workflow is one way the team works, with its trigger.', 'Chaque workflow est une façon de travailler de l’équipe, avec son déclencheur.')]
      if (t === kbt('kbui.skills')) return [kbt('kbui.skills'), kbe('Know-how the team can use. The selection is written to its team file.', 'Le savoir-faire que l’équipe peut utiliser. Le choix est écrit dans son fichier d’équipe.')]
      if (t === kbt('kbui.connecteurs')) return [kbe('Connectors', 'Connecteurs'), kbe('The apps the team can use on your behalf.', 'Les apps que l’équipe peut utiliser pour toi.')]
      if (t === 'WidgetSoon') return [kbt('kbw.tab'), null]
      if (t === kbt('kbw.tab')) return [kbt('kbw.tab'), kbe('Your team on a website, in a bubble.', 'Ton équipe sur un site, dans une bulle.')]
      if (t === kbt('kbui.insight')) return [kbt('kbui.insight'), kbe('What the team actually did. Every number comes from its ledger.', 'Ce que l’équipe a vraiment fait. Chaque chiffre vient de son registre.')]
      if (t === kbt('kbui.quality')) return [kbt('kbui.quality'), kbe('A score out of 100, and what moves it.', 'Une note sur 100, et ce qui la fait bouger.')]
      if (t === 'Identity') return [kbe('Identity', 'Identité'), kbe('How the team shows up, everywhere it appears.', 'Comment l’équipe se présente, partout où elle apparaît.')]
      if (t === 'Settings') return [kbe('Settings', 'Réglages'), kbe('How the team is filed and how people start talking to it.', 'Comment l’équipe est rangée et comment on commence à lui parler.')]
      if (t === 'Danger Zone') return [kbe('Danger zone', 'Zone de danger'), kbe('What cannot be undone.', 'Ce qui ne se défait pas.')]
      return null
    }
