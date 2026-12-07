    // ── Suggestions de conversation (fiche AI Team ▸ onglet Settings) ────────
    // Repris de Platon : chaque suggestion est une CARTE — icône, titre,
    // description — dont le `prompt` part dans le chat quand on clique. Le
    // formulaire a la même forme que Platon (Icon Type : Icon | Image, Title,
    // Description, Prompt Message) et la liste est bornée à 10.
    // `starters` a d'abord été un texte libre (une ligne = une suggestion) : la
    // migration se fait à la LECTURE, on n'écrit plus jamais l'ancien format.
    const KB_STARTER_MAX = 10
    // Cible d'une équipe : QUATRE suggestions (demande utilisateur du 23/09).
    // Le Brain les produit toutes quand la liste est vide, ne complète que les
    // manquantes (ou refait tout, après confirmation) quand il en existe déjà
    // une à trois, et ne retouche que l'apparence au-delà.
    const KB_STARTER_CIBLE = 4
    const kbStarterIsImg = (v) => typeof v === 'string' && (v.indexOf('data:image/') === 0 || v.indexOf('blob:') === 0 || /^https?:\/\//i.test(v) === true)
    const kbStarterNorm = (raw) => {
      const x = (raw !== null && raw !== undefined && typeof raw === 'object') ? raw : {}
      const iconRaw = typeof x.icon === 'string' ? x.icon.trim().slice(0, 262144) : ''
      return {
        icon: iconRaw.length > 0 ? iconRaw : KB_DEFAULT_ICON,
        title: (typeof x.title === 'string' ? x.title.trim() : '').slice(0, 60),
        description: (typeof x.description === 'string' ? x.description.trim() : '').slice(0, 160),
        prompt: (typeof x.prompt === 'string' ? x.prompt.trim() : '').slice(0, 2000),
        // Couleur PROPRE à la suggestion (même palette que la fiche d'équipe) :
        // vide = on hérite de la couleur de l'équipe, puis d'une teinte par rang.
        color: kbHex(x.color),
      }
    }
    const kbStartersFromUi = (ui) => {
      const out = []
      if (ui === null || ui === undefined || typeof ui !== 'object') return out
      if (Array.isArray(ui.starters) === true) {
        for (const s of ui.starters) {
          const n = kbStarterNorm(s)
          if (n.title === '' && n.prompt === '') continue
          out.push(n)
          if (out.length >= KB_STARTER_MAX) break
        }
        return out
      }
      if (typeof ui.starters === 'string') {
        for (const line of ui.starters.split(/\r?\n/)) {
          const v = line.trim()
          if (v === '') continue
          out.push(kbStarterNorm({ icon: KB_DEFAULT_ICON, title: v, description: '', prompt: v }))
          if (out.length >= KB_STARTER_MAX) break
        }
      }
      return out
    }
    // Icône d'une carte : image (data URL ou http), emoji, sinon icône Lucide.
    const kbStarterIco = (icon, size) => {
      const v = typeof icon === 'string' ? icon : ''
      if (kbStarterIsImg(v) === true) return h('img', { src: v, alt: '' })
      if (v.length > 0 && /^[a-z0-9-]+$/i.test(v) === false) return h('span', { style: { fontSize: String(size) + 'px', lineHeight: 1 } }, v)
      return h(KbDynIcon, { name: v.length > 0 ? v : KB_DEFAULT_ICON, size: size })
    }
    // Réduit une image à 96 px avant de la ranger en data URL : le sidecar
    // `.kyber-ui.json` reste petit (l'hôte refuse au-delà de 256 Ko). Sans
    // canvas, on garde l'image d'origine — jamais d'échec silencieux.
    const kbStarterShrink = (dataUrl, done) => {
      try {
        const img = new window.Image()
        img.onload = () => {
          try {
            const side = 96
            const c = document.createElement('canvas')
            c.width = side
            c.height = side
            const g = c.getContext('2d')
            const w = img.width > 0 ? img.width : side
            const hh = img.height > 0 ? img.height : side
            const k = Math.max(side / w, side / hh)
            const dw = w * k
            const dh = hh * k
            g.drawImage(img, (side - dw) / 2, (side - dh) / 2, dw, dh)
            const out = c.toDataURL('image/png')
            done(typeof out === 'string' && out.length > 22 ? out : dataUrl)
          } catch (e) { done(dataUrl) }
        }
        img.onerror = () => done(dataUrl)
        img.src = dataUrl
      } catch (e) { done(dataUrl) }
    }
    /** Éditeur de suggestions : cartes + modale. `props.starters` est la liste
     *  courante, `props.onChange(next)` la remplace (l'appelant débounce la
     *  sauvegarde). Aucun effet de bord : montable seul dans le harnais. */
    const TeamStarters = (props) => {
      const safe = (props !== null && props !== undefined) ? props : {}
      const list = (Array.isArray(safe.starters) ? safe.starters : []).map(kbStarterNorm).slice(0, KB_STARTER_MAX)
      const onChange = typeof safe.onChange === 'function' ? safe.onChange : () => {}
      const allIcons = Array.isArray(safe.icons) === true && safe.icons.length > 0 ? safe.icons : Object.keys(LUCIDE)
      // Couleur de l'équipe : pré-remplit une nouvelle suggestion et sert de
      // repli à l'aperçu quand la suggestion n'a pas la sienne.
      const teinte = kbHex(safe.color)
      kbUseIconsRev()
      const iconTags = kbUseIconTags()
      const openPair = React.useState(false)
      const open = openPair[0]
      const setOpen = openPair[1]
      const idxPair = React.useState(-1)
      const idx = idxPair[0]
      const setIdx = idxPair[1]
      const modePair = React.useState('icon')
      const mode = modePair[0]
      const setMode = modePair[1]
      const qPair = React.useState('')
      const q = qPair[0]
      const setQ = qPair[1]
      const errPair = React.useState(null)
      const err = errPair[0]
      const setErr = errPair[1]
      const formPair = React.useState({ icon: KB_DEFAULT_ICON, title: '', description: '', prompt: '', color: '' })
      const form = formPair[0]
      const setForm = formPair[1]
      const set = (patch) => setForm(Object.assign({}, form, patch))
      // Kybernos Brain : il lit la MISSION de l'équipe et propose. Liste vide →
      // des suggestions complètes ; sinon → une icône et une couleur pour
      // chacune, sans toucher aux textes. Rien n'est écrit ici : le résultat
      // passe par `onChange`, donc la sauvegarde habituelle de la fiche.
      const brainPair = React.useState({ phase: 'idle', error: 'failed', done: '', count: 0 })
      const brain = brainPair[0]
      const setBrain = brainPair[1]
      // Liste de 1 à 3 : le Brain VISE 4, mais faire tout le travail (remplacer
      // l'existant) et compléter les manquantes ne sont pas la même chose — on
      // demande à l'utilisateur, au lieu de choisir pour lui (demande du 23/09).
      const askPair = React.useState(false)
      const ask = askPair[0]
      const setAsk = askPair[1]
      const faireBrain = (voulu) => {
        if (brain.phase === 'running') return
        const mode = voulu === 'full' || voulu === 'complete' ? voulu : (list.length === 0 ? 'full' : 'look')
        const manque = KB_STARTER_CIBLE - list.length
        if (mode === 'complete' && manque <= 0) { setBrain({ phase: 'err', error: 'failed', done: '', count: 0 }); return }
        setAsk(false)
        setBrain({ phase: 'running', error: 'failed', done: '', count: 0 })
        const envoi = {
          rootId: typeof safe.rootId === 'string' ? safe.rootId : '',
          kyberId: typeof safe.kyberId === 'string' ? safe.kyberId : '',
          sessionId: typeof safe.sessionId === 'string' ? safe.sessionId : '',
          teamName: typeof safe.teamName === 'string' ? safe.teamName : '',
          mission: typeof safe.mission === 'string' ? safe.mission.slice(0, 2000) : '',
          mode: mode,
          starters: list.map((s) => ({ icon: s.icon, color: s.color, title: s.title, description: s.description, prompt: s.prompt })),
        }
        host.call('kybers/starters-suggest', envoi).then((res) => {
          const r = (res !== null && res !== undefined && typeof res === 'object') ? res : {}
          if (r.ok !== true) { setBrain({ phase: 'err', error: 'failed', done: '', count: 0 }); return }
          if (mode === 'full' || mode === 'complete') {
            const propo = (Array.isArray(r.starters) ? r.starters : []).map(kbStarterNorm).filter((x) => x.title !== '' && x.prompt !== '')
            if (propo.length === 0) { setBrain({ phase: 'err', error: 'none', done: '', count: 0 }); return }
            if (mode === 'complete') {
              // On complète : rien de l'existant n'est perdu.
              const place = KB_STARTER_MAX - list.length
              const ajout = propo.slice(0, place > 0 ? place : 0)
              if (ajout.length === 0) { setBrain({ phase: 'err', error: 'none', done: '', count: 0 }); return }
              onChange(list.concat(ajout).slice(0, KB_STARTER_MAX))
              setBrain({ phase: 'ok', error: 'failed', done: 'added', count: ajout.length })
              return
            }
            // « Tout refaire » : la cible remplace la liste (liste vide : identique).
            const remplace = propo.slice(0, KB_STARTER_MAX)
            onChange(remplace)
            setBrain({ phase: 'ok', error: 'failed', done: list.length === 0 ? 'added' : 'replaced', count: remplace.length })
            return
          }
          const looks = Array.isArray(r.looks) ? r.looks : []
          const suivant = list.map((s, i) => {
            const l = (looks[i] !== null && looks[i] !== undefined && typeof looks[i] === 'object') ? looks[i] : {}
            const ic = typeof l.icon === 'string' && l.icon !== '' ? l.icon : s.icon
            const co = kbHex(l.color) !== '' ? kbHex(l.color) : s.color
            return Object.assign({}, s, { icon: ic, color: co })
          })
          const changes = suivant.filter((s, i) => s.icon !== list[i].icon || s.color !== list[i].color).length
          if (changes === 0) { setBrain({ phase: 'err', error: 'none', done: '', count: 0 }); return }
          onChange(suivant)
          setBrain({ phase: 'ok', error: 'failed', done: 'applied', count: changes })
        }).catch(() => setBrain({ phase: 'err', error: 'failed', done: '', count: 0 }))
      }
      // Un seul bouton : son effet dépend de la liste (vide ⇒ tout, 1-3 ⇒ on
      // demande, 4 et plus ⇒ apparence seulement).
      const brainClic = () => {
        if (brain.phase === 'running') return
        if (list.length === 0) { faireBrain('full'); return }
        if (list.length < KB_STARTER_CIBLE) { setAsk(true); return }
        faireBrain('look')
      }
      const startAdd = () => {
        if (list.length >= KB_STARTER_MAX) return
        setIdx(-1)
        setMode('icon')
        setQ('')
        setErr(null)
        setForm({ icon: KB_DEFAULT_ICON, title: '', description: '', prompt: '', color: teinte })
        setOpen(true)
      }
      const startEdit = (i) => {
        const one = list[i]
        if (one === undefined) return
        setIdx(i)
        setMode(kbStarterIsImg(one.icon) === true ? 'image' : 'icon')
        setQ('')
        setErr(null)
        setForm(Object.assign({}, one))
        setOpen(true)
      }
      const commit = () => {
        const clean = kbStarterNorm(form)
        if (clean.title === '' || clean.prompt === '') { setErr('need'); return }
        const next = list.slice()
        if (idx >= 0 && idx < next.length) next[idx] = clean
        else next.push(clean)
        onChange(next.slice(0, KB_STARTER_MAX))
        setOpen(false)
      }
      const onFile = (e) => {
        try {
          const file = (e.target.files !== null && e.target.files !== undefined) ? e.target.files[0] : null
          if (file === null || file === undefined) return
          if (file.size > 3145728) { setErr('imageBig'); return }
          const reader = new FileReader()
          reader.onload = () => {
            const dataUrl = String(reader.result || '')
            if (dataUrl.length < 32) { setErr('imageBig'); return }
            setErr(null)
            kbStarterShrink(dataUrl, (out) => setForm((old) => Object.assign({}, old, { icon: out })))
          }
          reader.readAsDataURL(file)
        } catch (e2) { setErr('imageBig') }
      }
      const field = { height: '42px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '11px', background: 'var(--dsw-alias-bg-layer-1)', padding: '0 12px', fontSize: '13.5px', color: 'var(--dsw-alias-label-primary)', outline: 'none', width: '100%', boxSizing: 'border-box' }
      const qq = q.trim().toLowerCase()
      const canSave = form.title.trim().length > 0 && form.prompt.trim().length > 0
      const modal = open !== true ? null : h('div', { className: 'kb8-modal', onClick: (e) => { if (e.target === e.currentTarget) setOpen(false) } },
        h('div', { className: 'kb8-modal-b' },
          h('div', { className: 'kb8-modal-h' },
            h('h3', { className: 'kb8-modal-t' }, idx >= 0 ? kbt('kbui.starters.editing') : kbt('kbui.starters.new')),
            h('button', { type: 'button', className: 'kb8-help-close', title: kbt('kbui.starters.close'), onClick: () => setOpen(false) }, '✕')),
          h('div', { className: 'kb8-starter-form' },
            h('div', { className: 'kb8-f' },
              h('span', { className: 'kb8-lbl' }, kbt('kbui.starters.iconType')),
              h('div', { className: 'kb8-seg' },
                h('button', { type: 'button', className: mode === 'icon' ? 'on' : '', onClick: () => setMode('icon') }, kbt('kbui.starters.icon')),
                h('button', { type: 'button', className: mode === 'image' ? 'on' : '', onClick: () => setMode('image') }, kbt('kbui.starters.image'))),
              (mode === 'icon'
                ? h('div', { className: 'kb8-f' },
                  h('span', { className: 'kb8-drop', style: form.color === '' ? undefined : { borderColor: form.color, color: form.color } }, kbStarterIco(form.icon, 34)),
                  h('input', { value: /^[a-z0-9-]+$/i.test(form.icon) === true ? form.icon : '', placeholder: KB_DEFAULT_ICON, onChange: (e) => set({ icon: e.target.value }), style: Object.assign({}, field, { height: '34px', fontSize: '12.5px' }) }),
                  h('input', { value: /^[a-z0-9-]+$/i.test(form.icon) === true ? '' : form.icon, placeholder: '🎓', onChange: (e) => set({ icon: e.target.value }), style: Object.assign({}, field, { height: '34px', fontSize: '12.5px' }) }),
                  h('span', { className: 'kb8-sub' }, kbt('kbui.starters.iconHint')))
                : h('div', { className: 'kb8-f' },
                  h('label', { className: 'kb8-drop', title: kbt('kbui.starters.upload') },
                    h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml', onChange: onFile, style: { display: 'none' } }),
                    (kbStarterIsImg(form.icon) === true
                      ? h('img', { src: form.icon, alt: '' })
                      : h('span', { style: { fontSize: '11px', textAlign: 'center', padding: '0 6px' } }, kbt('kbui.starters.upload')))),
                  h('input', { value: kbStarterIsImg(form.icon) === true ? form.icon : '', placeholder: 'https://…', onChange: (e) => set({ icon: e.target.value }), style: Object.assign({}, field, { height: '34px', fontSize: '12.5px' }) }),
                  h('span', { className: 'kb8-sub' }, kbt('kbui.starters.imageHint'))))),
            h('div', { className: 'kb8-f' },
              h('span', { className: 'kb8-lbl' }, kbt('kbui.starters.fieldTitle')),
              h('input', { value: form.title, placeholder: kbt('kbui.starters.fieldTitlePh'), onChange: (e) => set({ title: e.target.value }), style: field }),
              h('span', { className: 'kb8-lbl' }, kbt('kbui.starters.fieldDesc')),
              h('input', { value: form.description, placeholder: kbt('kbui.starters.fieldDescPh'), onChange: (e) => set({ description: e.target.value }), style: field }),
              h('span', { className: 'kb8-lbl', style: { marginTop: '6px' } }, kbt('kbui.starters.fieldPrompt')),
              h('textarea', { value: form.prompt, placeholder: kbt('kbui.starters.fieldPromptPh'), onChange: (e) => set({ prompt: e.target.value }), style: Object.assign({}, field, { height: '92px', padding: '10px 12px', lineHeight: '1.5', resize: 'vertical' }) }),
              h('span', { className: 'kb8-sub' }, kbt('kbui.starters.promptHint')))),
          // La grille d'icônes occupe toute la largeur, SOUS les deux colonnes :
          // dans la colonne de gauche elle étirait la modale et laissait un
          // grand vide sous Title/Description/Prompt Message (vu le 23/09).
          // Icônes ET couleur sur toute la largeur, SOUS les deux colonnes :
          // mêmes contrôles que la fiche AI Team (recherche + grille, pastilles
          // + couleur libre), donc le même geste partout (demande du 23/09).
          (mode !== 'icon' ? null : h('div', { className: 'kb8-f', style: { gridColumn: '1 / -1' } },
            kbLookIcon({ icons: allIcons, query: q, words: iconTags, onQuery: setQ, icon: form.icon, onPick: (n) => set({ icon: n }) }))),
          h('div', { className: 'kb8-f', style: { gridColumn: '1 / -1' } },
            h('span', { className: 'kb8-lbl' }, kbt('kbui.starters.fieldColor')),
            kbLookColor(form.color, (c) => set({ color: c })),
            h('span', { className: 'kb8-sub' }, kbt('kbui.starters.colorHint'))),
          (err !== null ? h('span', { className: 'kb8-starter-err' }, kbt('kbui.starters.' + err)) : null),
          h('div', { className: 'kb8-modal-f' },
            h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'starter-cancel', onClick: () => setOpen(false) }, kbt('kbui.starters.cancel')),
            h('button', { type: 'button', className: 'kb8-primary', disabled: canSave !== true, style: canSave === true ? undefined : { opacity: .5, cursor: 'not-allowed' }, onClick: commit }, kbt('kbui.starters.save')))))
      return h('div', { className: 'kb8-f', style: { gap: '10px' } },
        h('span', { className: 'kb8-name' }, kbt('kbui.starters.title') + (list.length > 0 ? ' · ' + list.length + '/' + KB_STARTER_MAX : '')),
        h('span', { className: 'kb8-sub' }, kbt('kbui.starters.hint')),
        // Le Brain, à côté du titre : il propose des icônes et des couleurs
        // (ou la liste entière quand elle est vide), jamais l'inverse.
        h('div', { className: 'kb8-brain' },
          h('button', {
            type: 'button', className: 'kb8-chip', disabled: brain.phase === 'running',
            style: brain.phase === 'running' ? { opacity: .6, cursor: 'progress' } : undefined,
            title: kbt(list.length === 0 ? 'kbui.starters.brain.full' : (list.length < KB_STARTER_CIBLE ? 'kbui.starters.brain.choice' : 'kbui.starters.brain.look')),
            onClick: brainClic,
          }, Icon('wand-sparkles', 14), ' ' + kbt('kbui.starters.brain')),
          h('span', { className: 'kb8-sub' },
            brain.phase === 'running' ? kbt('kbui.starters.brain.running')
              : brain.phase === 'err' ? kbt('kbui.starters.brain.' + brain.error)
                : brain.phase === 'ok' ? (String(brain.count) + ' ' + kbt(brain.done === 'added' ? 'kbui.starters.brain.added' : (brain.done === 'replaced' ? 'kbui.starters.brain.replaced' : 'kbui.starters.brain.applied')))
                  : kbt(list.length === 0 ? 'kbui.starters.brain.full' : (list.length < KB_STARTER_CIBLE ? 'kbui.starters.brain.choice' : 'kbui.starters.brain.look')))),
        // La confirmation : faire TOUT (4, l'existant est remplacé) ou compléter
        // seulement les manquantes. Rien ne part avant ce choix.
        (ask !== true ? null : h('div', { className: 'kb8-brain-ask' },
          h('span', { className: 'kb8-sub' }, kbt('kbui.starters.brain.ask')),
          h('div', { className: 'kb8-look-chips' },
            h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'brain-complete', onClick: () => faireBrain('complete') },
              kbt('kbui.starters.brain.complete') + ' · ' + String(KB_STARTER_CIBLE - list.length)),
            h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'brain-redo', onClick: () => faireBrain('full') },
              kbt('kbui.starters.brain.redo') + ' · ' + String(KB_STARTER_CIBLE)),
            h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'brain-cancel', onClick: () => setAsk(false) }, kbt('kbui.starters.brain.cancel'))))),
        h('div', { className: 'kb8-starters' },
          list.map((one, i) => {
            // Teinte du rond : celle de la suggestion, sinon celle de l'équipe
            // (même repli que les cartes du chat — la maquette montre un rond
            // coloré, jamais un rond gris).
            const teinteOne = kbHex(one.color) !== '' ? kbHex(one.color) : teinte
            return h('div', { key: String(i) + '·' + one.title, className: 'kb8-starter' },
            h('span', { className: 'kb8-starter-ico', style: teinteOne === '' ? undefined : { background: kbCsTeinte(teinteOne, 0.16), color: teinteOne } }, kbStarterIco(one.icon, 20)),
            h('span', { className: 'kb8-starter-body' },
              h('span', { className: 'kb8-starter-t' }, one.title),
              (one.description !== '' ? h('span', { className: 'kb8-starter-d' }, one.description) : null),
              h('span', { className: 'kb8-starter-p' }, one.prompt)),
            h('span', { className: 'kb8-starter-acts' },
              h('button', { type: 'button', className: 'kb8-iconbtn', style: { width: '28px', height: '28px' }, title: kbt('kbui.starters.edit'), onClick: () => startEdit(i) }, Icon('pencil', 13)),
              h('button', { type: 'button', className: 'kb8-iconbtn', style: { width: '28px', height: '28px' }, title: kbt('kbui.starters.remove'), onClick: () => onChange(list.filter((x, j) => j !== i)) }, Icon('trash', 13))))
          }),
          (list.length === 0 ? h('div', { className: 'kb8-starter-empty' }, kbt('kbui.starters.empty')) : null),
          (list.length >= KB_STARTER_MAX
            ? h('div', { className: 'kb8-starter-empty' }, kbt('kbui.starters.max'))
            : h('button', { type: 'button', className: 'kb8-starter-add', onClick: startAdd }, Icon('plus', 15), kbt('kbui.starters.add')))),
        modal)
    }
    // ── Suggestions dans le CHAT (dock du composer) ──────────────────────────
    // Maquette « Pi » reprise par l'utilisateur : sur un chat NEUF lié à une
    // équipe, ses suggestions s'affichent en CARTES au-dessus de la zone de
    // saisie — icône teintée de la couleur de l'équipe, titre, description — et
    // un clic envoie le message tout de suite. Dès le premier échange, ou sans
    // suggestion, la rangée s'efface d'elle-même.
    const KBCS_PAR_PAGE = 4
    const KBCS_TEINTES = ['#E8B85C', '#7FC98A', '#8FB8DE', '#B99CF0', '#E9A197', '#6CC6BC']
    const kbCsCouleur = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) === true) ? v.trim() : null
    const kbCsTeinte = (hex, a) => {
      const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
      if (m === null) return 'rgba(140,140,140,' + String(a) + ')'
      return 'rgba(' + parseInt(m[1], 16) + ',' + parseInt(m[2], 16) + ',' + parseInt(m[3], 16) + ',' + String(a) + ')'
    }
    // L'équipe COURANTE d'une session est la DERNIÈRE activée : le registre
    // `.active/<sessionId>` garde toutes les équipes passées par le chat, dans
    // l'ordre d'activation (`active-set` repousse la nouvelle en fin de liste).
    // Prendre `active[0]` rendait les suggestions de la PREMIÈRE équipe du chat —
    // mesuré le 23/09 au soir dans l'app : un chat « with Dev-Team » résolvait
    // creator-expert et n'affichait donc rien. À égalité d'horodatage (ou sans
    // horodatage), c'est encore le dernier de la liste qui gagne : c'est l'ordre
    // d'activation, pas un tri à deviner.
    const kbActiveKyberOf = (list) => {
      if (Array.isArray(list) !== true || list.length === 0) return ''
      let id = ''
      let at = -Infinity
      for (const e of list) {
        if (e === null || e === undefined || typeof e !== 'object') continue
        if (typeof e.id !== 'string' || e.id === '') continue
        const t = (typeof e.since === 'string') ? Date.parse(e.since) : NaN
        const stamp = Number.isFinite(t) === true ? t : -Infinity
        if (stamp >= at) { id = e.id; at = stamp }
      }
      return id
    }
    const KbChatStarters = (props) => {
      const p = (props !== null && props !== undefined) ? props : {}
      const sid = (typeof p.sessionId === 'string') ? p.sessionId : ''
      // Le chat est NEUF ? `props.session.blank` d'abord (le slot d'entrée le
      // porte en direct — mesuré le 23/09 : `session.blank` = true sur un chat
      // tout juste ouvert), le store des sessions sinon.
      const useSessions = (typeof p.useSessions === 'function') ? p.useSessions : null
      // Called on every render, whatever the id (a hook that waits for the id changes the hook count when it arrives: React error #300 / #310).
      const duStore = (useSessions !== null) ? useSessions((st) => {
        const s = (st !== null && st !== undefined && st.byId !== null && st.byId !== undefined) ? st.byId[sid] : null
        return (s !== null && s !== undefined && s.blank === true) ? '1' : '0'
      }) : '0'
      const duSlot = (p.session !== null && p.session !== undefined && typeof p.session === 'object' && p.session.blank === true) ? '1' : null
      const blank = (duSlot !== null) ? duSlot : duStore
      const envPair = React.useState(null)
      const env = envPair[0]
      const setEnv = envPair[1]
      const pagePair = React.useState(0)
      const page = pagePair[0]
      const setPage = pagePair[1]
      React.useEffect(() => {
        if (sid === '' || blank !== '1') return undefined
        let mort = false
        const refresh = () => {
          host.call('kybers/load', { sessionId: sid }).then((res) => {
            if (mort === true || res === null || res === undefined || res.ok !== true) return
            const actives = kbActiveKyberOf(res.active).toLowerCase()
            const vide = { list: [], couleur: null }
            if (actives === '') { setEnv(vide); return }
            let trouve = null
            const roots = Array.isArray(res.roots) ? res.roots : []
            for (const r of roots) {
              const ks = (r !== null && r !== undefined && Array.isArray(r.kybers) === true) ? r.kybers : []
              for (const k of ks) if (k !== null && k !== undefined && String(k.id).toLowerCase() === actives) { trouve = k; break }
              if (trouve !== null) break
            }
            if (trouve === null) { setEnv(vide); return }
            const ui = (trouve.ui !== null && trouve.ui !== undefined && typeof trouve.ui === 'object') ? trouve.ui : {}
            setEnv({ list: kbStartersFromUi(ui), couleur: kbCsCouleur(ui.color), nom: typeof trouve.name === 'string' ? trouve.name : '' })
          }, () => { if (mort === false) setEnv({ list: [], couleur: null }) })
        }
        refresh()
        const stop = kbRevPushEffect(sid, refresh)
        return () => { mort = true; stop() }
      }, [sid, blank])
      const liste = (env !== null && env !== undefined && Array.isArray(env.list) === true) ? env.list : []
      if (blank !== '1' || liste.length === 0) return null
      const couleur = (env !== null && env.couleur !== null && env.couleur !== undefined) ? env.couleur : null
      const pageMax = Math.max(1, Math.ceil(liste.length / KBCS_PAR_PAGE))
      const courante = Math.min(page, pageMax - 1)
      const vues = liste.slice(courante * KBCS_PAR_PAGE, courante * KBCS_PAR_PAGE + KBCS_PAR_PAGE)
      const envoi = (texte) => {
        // `inputActions` est la façade portée par le slot d'entrée (`setDraft` +
        // `submit` — mesuré le 23/09 dans les props réelles de ce dock). Le
        // `p.input` est, lui, l'ÉTAT du composer (`draft`, `phase`…), pas la
        // façade : il n'a pas de `.shell`, garde-le seulement en recours.
        try {
          const act = (p.inputActions !== null && p.inputActions !== undefined) ? p.inputActions : null
          if (act !== null && typeof act.setDraft === 'function') {
            act.setDraft(texte)
            if (typeof act.submit === 'function') act.submit()
            return
          }
          const hub = p.input
          if (hub === null || hub === undefined || typeof hub.shell !== 'function') return
          const shell = hub.shell(sid)
          if (shell === null || shell === undefined || shell.actions === null || shell.actions === undefined) return
          shell.actions.setDraft(texte)
          if (typeof shell.actions.submit === 'function') shell.actions.submit()
        } catch (e) { /* la saisie reste à l'utilisateur */ }
      }
      return h('div', { className: 'kb8-cs' },
        h('div', { className: 'kb8-cs-row' },
          vues.map((un, i) => {
            // Couleur de la tuile : celle de LA suggestion, sinon celle de
            // l'équipe, sinon une teinte par rang (jamais de gris).
            const t = kbHex(un.color) !== '' ? kbHex(un.color) : ((couleur !== null) ? couleur : KBCS_TEINTES[(courante * KBCS_PAR_PAGE + i) % KBCS_TEINTES.length])
            return h('button', { type: 'button', key: String(courante) + '·' + un.title, className: 'kb8-cs-card', title: un.prompt, 'data-kb': 'starter', onClick: () => envoi(un.prompt) },
              h('span', { className: 'kb8-cs-ico', style: { background: kbCsTeinte(t, 0.16), color: t } }, kbStarterIco(un.icon, 22)),
              h('span', { className: 'kb8-cs-corps' },
                h('span', { className: 'kb8-cs-t' }, un.title),
                (un.description !== '' ? h('span', { className: 'kb8-cs-d' }, un.description) : null)))
          })),
        // « Plus d'idées » vit SOUS la grille : dans la grille, il occupait une
        // cellule de suggestion et se lisait comme une cinquième carte.
        (pageMax > 1 ? h('button', { type: 'button', className: 'kb8-cs-plus', onClick: () => setPage(courante + 1 >= pageMax ? 0 : courante + 1) }, Icon('refresh', 14), kbt('kbui.starters.more')) : null))
    }
    // ── onglet « Team Insight » de la fiche AI Team ─────────────────────────
    // Reprend la maquette « Agent Insights » (métriques clés, graphes d'usage,
    // engagement, performance LLM, productivité & ROI, top skills/connecteurs)
    // MAIS chaque chiffre vient de l'hôte (`kybers/insight`) : ledger du kyber,
    // journaux de session, sauvegardes de kyber.yml. Aucune donnée de
    // démonstration : une source absente affiche son état vide ET la note qui
    // l'explique (`Sources et réserves`). Le simulateur d'économie et les
    // heures/jour sont persistés dans le sidecar `.kyber-ui.json` (route
    // `kybers/insight-save`), donc ils survivent au rechargement sans toucher
    // au reste de la fiche. `props.insight` permet de monter l'onglet avec une
    // charge utile figée (harnais de test) sans hôte.
    const KBI_HOURS_DEFAULT = 16
    const KBI_COUNTRIES = [
      { id: 'fr', currency: 'EUR' },
      { id: 'be', currency: 'EUR' },
      { id: 'ch', currency: 'CHF' },
      { id: 'lu', currency: 'EUR' },
      { id: 'de', currency: 'EUR' },
      { id: 'es', currency: 'EUR' },
      { id: 'it', currency: 'EUR' },
      { id: 'gb', currency: 'GBP' },
      { id: 'ca', currency: 'CAD' },
      { id: 'us', currency: 'USD' },
      { id: 'ma', currency: 'MAD' },
      { id: 'sn', currency: 'XOF' },
      { id: 'ci', currency: 'XOF' },
    ]
    // Le réglage stocke un identifiant ; l'affichage vient de la table i18n.
    // Une valeur qui n'est aucun identifiant connu (pays détecté par le modèle
    // hors liste) est rendue telle quelle — jamais traduite, jamais perdue.
    const kbiCountryLabel = (v) => {
      const id = String(v === null || v === undefined ? '' : v).trim()
      if (id === '') return ''
      const key = 'kbui.ins.c.' + id.toLowerCase()
      const label = kbt(key)
      return label === key ? id : label
    }
    const kbiCountryFor = (label) => {
      const low = String(label === null || label === undefined ? '' : label).trim().toLowerCase()
      if (low === '') return null
      for (let i = 0; i < KBI_COUNTRIES.length; i += 1) {
        if (KBI_COUNTRIES[i].id === low) return KBI_COUNTRIES[i].id
        if (kbt('kbui.ins.c.' + KBI_COUNTRIES[i].id).toLowerCase() === low) return KBI_COUNTRIES[i].id
      }
      return null
    }
    const kbiLocale = () => {
      // Locale de formatage (dates, nombres) : suit la langue active du thème
      // quand elle porte un code BCP47 (ar, es…), sinon la locale hôte.
      return kbLocaleTag()
    }
    const kbiMoney = (n, currency, digits) => {
      if (typeof n !== 'number' || Number.isFinite(n) === false) return '—'
      const cur = typeof currency === 'string' && currency.length >= 3 ? currency : 'EUR'
      try {
        return new Intl.NumberFormat(kbiLocale(), { style: 'currency', currency: cur, maximumFractionDigits: typeof digits === 'number' ? digits : 0 }).format(n)
      } catch (e) { return String(Math.round(n)) + ' ' + cur }
    }
    const kbiNum = (n, digits) => {
      if (typeof n !== 'number' || Number.isFinite(n) === false) return '—'
      try { return new Intl.NumberFormat(kbiLocale(), { maximumFractionDigits: typeof digits === 'number' ? digits : 0 }).format(n) } catch (e) { return String(Math.round(n)) }
    }
    const kbiWhen = (iso) => {
      if (typeof iso !== 'string' || iso.length === 0) return null
      const at = Date.parse(iso)
      if (Number.isFinite(at) === false) return null
      try {
        return new Intl.DateTimeFormat(kbiLocale(), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(at))
      } catch (e) { return new Date(at).toISOString().slice(0, 16).replace('T', ' ') }
    }
    const kbiHours = (n) => {
      if (typeof n !== 'number' || Number.isFinite(n) === false) return '—'
      const v = Math.round(n * 10) / 10
      return String(v) + 'h'
    }
    // Graphe d'aire, sans dépendance : un axe continu (les jours sans activité
    // sont des zéros explicites côté hôte) et un état vide honnête.
    const kbiChart = (points, tint) => {
      const list = Array.isArray(points) === true ? points : []
      const w = 100
      const vh = 34
      let max = 0
      for (let i = 0; i < list.length; i += 1) {
        const v = list[i] !== null && list[i] !== undefined && typeof list[i].n === 'number' ? list[i].n : 0
        if (v > max) max = v
      }
      if (max <= 0) {
        return h('svg', { className: 'kbi-chart', viewBox: '0 0 ' + w + ' ' + vh, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
          h('line', { x1: '0', y1: String(vh - 1), x2: String(w), y2: String(vh - 1), className: 'kbi-chart-base' }))
      }
      const step = list.length > 1 ? w / (list.length - 1) : w
      const pts = list.map((p, i) => {
        const v = p !== null && p !== undefined && typeof p.n === 'number' && p.n > 0 ? p.n : 0
        const x = (i * step).toFixed(2)
        const y = (vh - 2 - (v / max) * (vh - 6)).toFixed(2)
        return x + ',' + y
      }).join(' ')
      return h('svg', { className: 'kbi-chart', viewBox: '0 0 ' + w + ' ' + vh, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
        h('polygon', { points: '0,' + (vh - 1) + ' ' + pts + ' ' + w + ',' + (vh - 1), fill: tint, opacity: '0.14' }),
        h('polyline', { points: pts, fill: 'none', stroke: tint, strokeWidth: '1.5', vectorEffect: 'non-scaling-stroke', strokeLinejoin: 'round' }))
    }
    const kbiFormInit = (settings) => {
      const st = settings !== null && settings !== undefined && typeof settings === 'object' ? settings : {}
      const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) === true ? v : d)
      return {
        hoursPerDay: num(st.hoursPerDay, KBI_HOURS_DEFAULT),
        country: typeof st.country === 'string' && st.country.length > 0 ? st.country : 'fr',
        currency: typeof st.currency === 'string' && st.currency.length >= 3 ? st.currency : 'EUR',
        gross: num(st.gross, 2800),
        charges: num(st.charges, 30),
        agentCost: num(st.agentCost, 150),
        vues: (st.vues !== null && st.vues !== undefined && typeof st.vues === 'object' ? st.vues : null),
        vuesProjet: (st.vuesProjet !== null && st.vuesProjet !== undefined && typeof st.vuesProjet === 'object' ? st.vuesProjet : null),
        vuesWs: (st.vuesWs !== null && st.vuesWs !== undefined && typeof st.vuesWs === 'object' ? st.vuesWs : null),
      }
    }

    // ── Insight dynamique : bibliothèque de vues (skill `insight-presets`) ────
    // Table icône/couleur de la maquette validée (docs/handoff/insight-dynamique/
    // maquette-v4) ; elle vivra dans le skill insight-presets. Zéro hex :
    // teintes de jetons d'état, neutre dérivé (idle trop pâle pour une icône).
    const KBI_VUE_NEUTRE = 'color-mix(in srgb, var(--dsw-alias-state-idle-primary) 45%, var(--dsw-alias-label-primary))'
    const KBI_VUE_COULEURS = {
      initiale: 'var(--dsw-alias-brand-primary)',
      cout: 'var(--dsw-alias-state-warn-primary)',
      prod: 'var(--dsw-alias-state-success-primary)',
      qualite: 'var(--dsw-alias-state-business-primary)',
      debug: 'var(--dsw-alias-state-error-primary)',
      budget: KBI_VUE_NEUTRE
    }
    const KBI_VUE_ICONES = {
      initiale: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M9 2 2 6l7 4 7-4-7-4Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M2 10l7 4 7-4" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M2 13.6 9 17.4l7-3.8" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>',
      cout: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="7" stroke="currentColor" stroke-width="1.3"/><path d="M11.6 5.8a3.2 3.2 0 0 0-4.4 3c0 2.4 3.8 3.7 3.8 3.7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M5.9 8.7h4.4M5.9 11h4.4M9.8 12.5c1.3.4 2.6-.2 2.6-1.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
      prod: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M10 1.8 3.8 10H9l-.9 6.2L14.4 8H9.2l.8-6.2Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>',
      qualite: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M9 1.8 3.2 4v5c0 3.5 2.5 6.2 5.8 7.2 3.3-1 5.8-3.7 5.8-7.2V4L9 1.8Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M6.4 8.7 8.2 10.5 11.7 7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      debug: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="7.2" cy="7.4" r="3.4" stroke="currentColor" stroke-width="1.3"/><path d="M9.6 10 14.6 15M12.2 12.6l1.6-1.6M13.6 14.2l1.6-1.6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
      budget: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><rect x="2" y="4.2" width="14" height="9.6" rx="2.4" stroke="currentColor" stroke-width="1.3"/><path d="M2 7.6h10.5" stroke="currentColor" stroke-width="1.3"/><circle cx="12.4" cy="10.8" r="1" fill="currentColor"/></svg>'
    }
    const KBI_VUES_KYBER = [
      { cle: 'initiale', nom: kbe('Initial'), blocs: ['cles', 'usage', 'engagement', 'llm', 'roi', 'budget', 'top', 'sources'], lecture: null, defaut: true },
      { cle: 'cout', nom: kbe('Cost'), blocs: ['roi', 'llm', 'top', 'sources'], lecture: 'cout', defaut: false },
      { cle: 'prod', nom: 'Production', blocs: ['cles', 'usage', 'engagement', 'top'], lecture: 'prod', defaut: false },
      { cle: 'qualite', nom: kbe('Quality'), blocs: ['cles', 'top', 'sources', 'llm'], lecture: 'qualite', defaut: false },
      { cle: 'debug', nom: 'Debug', blocs: ['sources', 'llm', 'cles'], lecture: 'debug', defaut: false },
      { cle: 'budget', nom: kbe('Budget'), blocs: ['budget', 'roi', 'llm', 'top'], lecture: 'budget', defaut: false }
    ]
    // --- Contextes Projet / Espace de travail : extensions de table ----------
    // Icônes et couleurs reprises verbatim de la maquette-v4 (insight-presets) ;
    // les vues suivent le même contrat que les vues kyber : libellé + icône +
    // couleur + blocs gardés + lecture.
    const KBI_VUE_ICONES_2 = {
      pdocs: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M4 2h6l4 4v10H4V2Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M10 2v4h4M6.5 9.5h5M6.5 12h5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
      wruns: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="7" stroke="currentColor" stroke-width="1.3"/><path d="M7.4 6.1 12.2 9l-4.8 2.9V6.1Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>',
      wsynthese: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="7" stroke="currentColor" stroke-width="1.3"/><path d="M9 2v7h7" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>'
    }
    const KBI_VUE_COULEURS_2 = {
      pbudget: 'var(--dsw-alias-state-warn-primary)',
      pdocs: 'var(--dsw-alias-state-business-primary)',
      wruns: 'var(--dsw-alias-state-success-primary)',
      wsynthese: KBI_VUE_NEUTRE
    }
    const KBI_VUES_PROJ = [
      { cle: 'initiale', nom: kbe('Initial'), blocs: ['cles', 'budget', 'top', 'sources'], lecture: null, defaut: true },
      { cle: 'pbudget', nom: kbe('Budget'), blocs: ['budget', 'sources'], lecture: 'pbudget' },
      { cle: 'pdocs', nom: kbe('Documents'), blocs: ['top', 'cles'], lecture: 'pdocs' }
    ]
    const KBI_VUES_WS = [
      { cle: 'initiale', nom: kbe('Initial'), blocs: ['cles', 'usage', 'sources'], lecture: null, defaut: true },
      { cle: 'wruns', nom: 'Runs', blocs: ['usage', 'cles'], lecture: 'wruns' },
      { cle: 'wsynthese', nom: kbe('Overview'), blocs: ['cles', 'sources'], lecture: 'wsynthese' }
    ]
    // Jeu d'exemple : meuble les listes vides pour ne jamais afficher un
    // « no data » nu — chaque ligne est marquée « ex. » par KbiExTag, avec une
    // note honnête sous le bloc. Ce ne sont pas des données de production.
    const KBI_EXEMPLES = {
      goals: [[kbe('Ship the P7 beta recipe')], [kbe('Publish the three archives under /beta/')]],
      docs: [['Kybernos chat (standalone) (3).html', '1 249 619 o'], ['notes-recette.md', '12 480 o']],
      warnings: [[kbe('notes-recette.md: modification date unknown')], [kbe('archive without a manifest: generique.mp4')]],
      artefacts: [['planche-contact.png', kbe('820 KB')], ['transcription.md', kbe('63 KB')], ['generique.mp4', kbe('14.2 MB')]],
      budget: [[kbe('Declared budget'), '60 000 €'], [kbe('Deadline'), '2026-12-31']]
    }
    // --- Menu Insight dynamique : contextes Projet / Espace de travail -------
    // Même principe que l'onglet Kyber (maquette-v4) : une vue = libellé +
    // icône + couleur + blocs gardés + lecture ; la sélection repeint le
    // dashboard, le survol prévisualise. Les vides sont meublés par un jeu
    // d'exemple MARQUÉ (tag « ex. ») — jamais un zéro maquillé, jamais de
    // « no data » nu.
    const KBI_CTX_CONF = {
      projet: {
        vues: KBI_VUES_PROJ,
        libelle: kbe('the project'),
        nom: kbe('project name'),
        onglet: kbe('Project · sessions of this chat'),
        reserve: kbe('The workspace name comes from the Workspaces page; when there is none, the slot stays visible but empty.'),
        lectures: {
          pbudget: (n) => kbe('No budget declared for this project: the block shows a filled example (tag ex.), never an invented budget. ') + n.sessions + (n.sessions > 1 ? kbe(' sessions covered, ') : kbe(' session covered, ')) + n.docs + (n.docs > 1 ? ' documents.' : ' document.'),
          pdocs: (n) => kbe('Project documents: ') + n.docs + (n.docs > 1 ? kbe(' documents for ') : kbe(' document for ')) + n.sessions + (n.sessions > 1 ? ' sessions — ' : ' session — ') + kbe('lines without the “ex.” tag come from the project-data payload.')
        }
      },
      ws: {
        vues: KBI_VUES_WS,
        libelle: kbe('the workspace'),
        nom: 'dsh-kybernos',
        onglet: kbe('Workspace'),
        reserve: kbe('The workspace name is the one of the Projects page when it provides it; otherwise the slot keeps the value of the current space.'),
        lectures: {
          wruns: (n) => kbe('The runs-index holds ') + n.entrees + (n.entrees > 1 ? kbe(' entries out of the last 200') : kbe(' entry out of the last 200')) + kbe(' — real lines; the artifacts are an example set (tag ex.).'),
          wsynthese: (n) => kbe('Workspace overview: ') + n.entrees + (n.entrees > 1 ? kbe(' sessions with runs read from the runs-index') : kbe(' session with runs read from the runs-index')) + kbe(' — nothing else is invented.')
        }
      }
    }
    // Table icône/couleur : la table kyber d'abord, les extensions ensuite.
    const kbiVueIcone2 = (cle) => (KBI_VUE_ICONES[cle] !== undefined ? KBI_VUE_ICONES[cle] : (KBI_VUE_ICONES_2[cle] !== undefined ? KBI_VUE_ICONES_2[cle] : KBI_VUE_ICONES.initiale))
    const kbiVueCouleur2 = (cle) => (KBI_VUE_COULEURS[cle] !== undefined ? KBI_VUE_COULEURS[cle] : (KBI_VUE_COULEURS_2[cle] !== undefined ? KBI_VUE_COULEURS_2[cle] : KBI_VUE_NEUTRE))
    // Colonnes réelles si présentes, sinon colonnes d'exemple marquées.
    const kbiMeubler = (reelles, exemples) => (Array.isArray(reelles) === true && reelles.length > 0) ? { lignes: reelles, exemple: false } : { lignes: exemples, exemple: true }
    const KbiExTag = () => h('span', { className: 'kbi-ex-tag kbm-tag', title: kbe('example line — not production data') }, 'ex.')
    const KbiExNote = () => h('p', { className: 'kbi-ex-note', 'data-kb': 'insight-ex-note' }, kbe('Example set: these lines fill the display and serve as a real rendering test — not production data.'))
    const KbiExLignes = (meuble) => meuble.lignes.map((l, i) => h('div', { key: 'ex' + i, className: 'kbi-ex-row' },
      (meuble.exemple === true ? KbiExTag() : null),
      h('span', { className: 'kbi-ex-lib' }, l[0]),
      (l.length > 1 ? h('span', { className: 'kbi-ex-val' }, l[1]) : null)))
    // Le sélecteur de contexte validé par la maquette (onglets Kyber / Projet /
    // Espace de travail). L'onglet Kyber est l'écran existant, inchangé.
    const KbiOngletsInsight = (props) => {
      const onglets = [
        { cle: 'kyber', nom: kbe('This agent', 'Cet agent') },
        { cle: 'projet', nom: kbe('Project', 'Projet') },
        { cle: 'ws', nom: kbe('Workspace', 'Espace de travail') }
      ]
      const [ctx, setCtx] = React.useState('kyber')
      const scope = h('div', { className: 'seg', role: 'radiogroup', 'aria-label': kbe('Dashboard context', 'Contexte du tableau de bord'), 'data-kb': 'insight-contextes' },
        onglets.map((o) => h('button', { key: o.cle, type: 'button', role: 'radio', 'aria-checked': String(ctx === o.cle), className: ctx === o.cle ? 'on' : '', 'data-kb': 'insight-ctx-' + o.cle, onClick: () => setCtx(o.cle) }, o.nom)))
      const kyberId = props.kyber !== null && props.kyber !== undefined ? props.kyber.id : null
      if (ctx === 'kyber') return h(TeamInsightTab, { kyber: props.kyber, rootId: props.rootId, sessionId: props.sessionId, scope: scope })
      // The project and the workspace keep their own dashboard, under the same head and the same scope switch.
      return h('div', null,
        h('div', { className: 'ph', 'data-kb': 'team-page-head' }, h('div', { className: 'grow' }, h('h2', null, kbt('kbui.insight')), h('p', null, ctx === 'projet' ? kbe('What the project around this agent did.', 'Ce que le projet autour de cet agent a fait.') : kbe('What the whole workspace did.', 'Ce que tout l’espace de travail a fait.')))),
        h('div', { className: 'row wrap4', style: { marginBottom: '14px' } }, scope),
        h('div', { className: 'kbi-root' }, h(KbiProjetWsInsight, { key: ctx, variante: ctx, kyberId: kyberId, rootId: props.rootId, sessionId: props.sessionId })))
    }
    // Un composant, deux contextes : projet (payload project-data) et espace de
    // travail (runs-index). Mêmes gestes que l'onglet Kyber : Cacher / Par
    // défaut / Archiver / Cloner, sélecteur des vues cachées, aperçu au survol,
    // deux boutons IA au pré-message verbatim.
    const KbiProjetWsInsight = (props) => {
      const conf = KBI_CTX_CONF[props.variante]
      const cleVues = props.variante === 'projet' ? 'vuesProjet' : 'vuesWs'
      // --- réglages du sidecar .kyber-ui.json (persistance insight-save) -----
      const [form, setForm] = React.useState(null)
      const [anno, setAnno] = React.useState('')
      React.useEffect(() => {
        if (typeof host === 'undefined' || host === null || typeof host.call !== 'function') { setForm(kbiFormInit(null)); return }
        let dead = false
        host.call('kybers/insight', { rootId: props.rootId, kyberId: props.kyberId, sessionId: props.sessionId, days: 30 }).then((res) => {
          if (dead === false) setForm(kbiFormInit(res !== null && res !== undefined ? res.settings : null))
        }, () => { if (dead === false) setForm(kbiFormInit(null)) })
        return () => { dead = true }
      }, [])
      const f = form !== null ? form : kbiFormInit(null)
      const sauver = (part) => {
        const next = Object.assign({}, f, part)
        setForm(next)
        if (typeof host === 'undefined' || host === null || typeof host.call !== 'function') return
        host.call('kybers/insight-save', { rootId: props.rootId, kyberId: props.kyberId, sessionId: props.sessionId, insight: next }).then(() => {}, () => {})
      }
      // --- état des vues (contrat identique à l'onglet Kyber) ----------------
      const [etat, setEtat] = React.useState(null)
      const [apercu, setApercu] = React.useState(null)
      const [ouvert, setOuvert] = React.useState(null)
      React.useEffect(() => {
        if (etat !== null || form === null) return
        setEtat((f[cleVues] !== null && f[cleVues] !== undefined && typeof f[cleVues] === 'object') ? f[cleVues] : { appliquee: null, defaut: null, cachees: [], archivees: [], copies: [] })
      }, [etat === null ? '0' : '1', form === null ? '0' : '1'])
      const vE = etat !== null ? etat : { appliquee: null, defaut: null, cachees: [], archivees: [], copies: [] }
      const baseDe = (cle) => (typeof cle === 'string' && cle.indexOf('-copie') > 0 ? cle.slice(0, cle.indexOf('-copie')) : cle)
      const table = conf.vues
      const vuesCopies = (Array.isArray(vE.copies) === true ? vE.copies : [])
      const vuesToutes = table.concat(vuesCopies.map((c) => {
        const base = table.find((v) => v.cle === baseDe(c.cle))
        return { cle: c.cle, nom: c.nom, blocs: (base !== undefined ? base.blocs : []), lecture: (base !== undefined ? base.lecture : null), defaut: false, copie: true }
      }))
      const vuePar = (cle) => vuesToutes.find((v) => v.cle === cle)
      const defautTable = table.find((v) => v.defaut === true)
      const defautCle = (vE.defaut !== null && vuePar(vE.defaut) !== undefined) ? vE.defaut : (defautTable !== undefined ? defautTable.cle : table[0].cle)
      const couranteCle = (apercu !== null && vuePar(apercu) !== undefined) ? apercu : (((vE.appliquee !== null && vE.appliquee !== undefined && vuePar(vE.appliquee) !== undefined) ? vE.appliquee : defautCle))
      const vueCourante = vuePar(couranteCle)
      const blocsActifs = (vueCourante !== undefined && Array.isArray(vueCourante.blocs) === true) ? vueCourante.blocs : []
      const vuesVisibles = vuesToutes.filter((v) => (Array.isArray(vE.cachees) === true ? vE.cachees.indexOf(v.cle) < 0 : true)).slice().sort((a, b) => {
        const da = vE.defaut === a.cle ? 0 : 1
        const db = vE.defaut === b.cle ? 0 : 1
        if (da !== db) return da - db
        const aa = (Array.isArray(vE.archivees) === true && vE.archivees.indexOf(a.cle) >= 0) ? 1 : 0
        const ab = (Array.isArray(vE.archivees) === true && vE.archivees.indexOf(b.cle) >= 0) ? 1 : 0
        return aa - ab
      })
      // --- gestes ----------------------------------------------------------
      const choisirVue = (cle) => {
        setApercu(null); setOuvert(null)
        const next = Object.assign({}, vE, { appliquee: cle })
        setEtat(next)
        const part = {}; part[cleVues] = next; sauver(part)
        setAnno(kbe('View ') + (vuePar(cle) !== undefined ? vuePar(cle).nom : cle) + kbe(' shown'))
      }
      const actionVue = (act, cle) => {
        setOuvert(null)
        const v = vuePar(cle)
        const nom = v !== undefined ? v.nom : cle
        const next = Object.assign({}, vE, {
          cachees: (Array.isArray(vE.cachees) === true ? vE.cachees : []).slice(),
          archivees: (Array.isArray(vE.archivees) === true ? vE.archivees : []).slice(),
          copies: (Array.isArray(vE.copies) === true ? vE.copies : []).slice()
        })
        if (act === 'cacher') {
          next.cachees = next.cachees.concat([cle])
          if (next.appliquee === cle) next.appliquee = defautCle
          setAnno(kbe('View ') + nom + kbe(' hidden'))
        } else if (act === 'defaut') {
          next.defaut = cle
          setAnno(kbe('View ') + nom + kbe(': default view'))
        } else if (act === 'archiver') {
          const idx = next.archivees.indexOf(cle)
          if (idx >= 0) { next.archivees.splice(idx, 1); setAnno(kbe('View ') + nom + kbe(' unarchived')) } else { next.archivees.push(cle); setAnno(kbe('View ') + nom + kbe(' archived')) }
        } else if (act === 'cloner') {
          let n = next.copies.length + 1
          let cle2 = cle + '-copie' + n
          while (vuesToutes.some((x) => x.cle === cle2)) { n += 1; cle2 = cle + '-copie' + n }
          next.copies = next.copies.concat([{ cle: cle2, nom: nom + kbe(' — copy') }])
          setAnno(kbe('View ') + kbe('cloned: ') + nom + kbe(' — copy'))
        }
        setEtat(next)
        const part = {}; part[cleVues] = next; sauver(part)
      }
      const retablirVue = (cle) => {
        const next = Object.assign({}, vE, { cachees: (Array.isArray(vE.cachees) === true ? vE.cachees : []).filter((c) => c !== cle) })
        setEtat(next)
        const part = {}; part[cleVues] = next; sauver(part)
        setAnno(kbe('View restored'))
      }
      // --- pré-messages IA verbatim (contrat de la maquette) ----------------
      const iaMsg = (act) => (act === 'creer'
        ? kbe('using the skill \'insight-principe\', create a dashboard for ') + conf.libelle + " '" + conf.nom + "'."
        : kbe('using the skill \'insight-principe\', improve the dashboard \'View ') + (vueCourante !== undefined ? vueCourante.nom : '') + "' for " + conf.libelle + " '" + conf.nom + "'.")
      const iaOuvrir = (act) => { try { kbStartChatText(iaMsg(act)) } catch (e) { /* le chat ne s'est pas ouvert */ } }
      // --- données du contexte ---------------------------------------------
      kbUseProjRev()
      const projSids = ((Array.isArray(props.sessionIds) === true && props.sessionIds.length > 0) ? props.sessionIds : [props.rootId, props.sessionId]).filter((x, i, a) => typeof x === 'string' && x !== '' && a.indexOf(x) === i)
      const projData = (props.variante === 'projet') ? kbProjectData(projSids.join(','), projSids) : null
      const [entrees, setEntrees] = React.useState(null)
      React.useEffect(() => {
        if (props.variante !== 'ws') return
        let dead = false
        const go = async () => {
          let e = null
          try {
            const res = await fetch(kbApiBase() + '/runs-index?limit=200', { method: 'GET' })
            let parsed = null
            if (res.ok === true && String(res.headers.get('content-type') || '').indexOf('application/json') >= 0) parsed = await res.json()
            if (parsed !== null && parsed !== undefined && Array.isArray(parsed.entries) === true) e = parsed.entries
          } catch (err) { e = null }
          if (dead === false) setEntrees(e)
        }
        go()
        return () => { dead = true }
      }, [props.variante])
      const docsReels = (projData !== null && projData !== undefined && Array.isArray(projData.docs) === true) ? projData.docs : []
      const goalsReels = (projData !== null && projData !== undefined && Array.isArray(projData.goals) === true) ? projData.goals : []
      const warnsReels = (projData !== null && projData !== undefined && Array.isArray(projData.warnings) === true) ? projData.warnings : []
      const tailleTxt = (o) => (typeof o === 'number' ? kbFmtSize(o) : (typeof o === 'string' ? o : '—'))
      const docsM = kbiMeubler(docsReels.map((d) => [String(d.title !== undefined && d.title !== null ? d.title : (d.name !== undefined && d.name !== null ? d.name : '—')), tailleTxt(d.size)]), KBI_EXEMPLES.docs)
      const goalsM = kbiMeubler(goalsReels.map((g) => [String(g !== null && g !== undefined ? g : '—')]), KBI_EXEMPLES.goals)
      const warnsM = kbiMeubler(warnsReels.map((w) => [String(w !== null && w !== undefined ? w : '—')]), KBI_EXEMPLES.warnings)
      const entreesR = (entrees !== null && Array.isArray(entrees) === true) ? entrees : []
      const artM = kbiMeubler([], KBI_EXEMPLES.artefacts)
      const nChiffres = { sessions: projSids.length, docs: docsM.lignes.length, entrees: entreesR.length }
      // --- rendu -----------------------------------------------------------
      const hcard = (label, value, sub, title) => h('div', { className: 'kbi-card', title: title !== undefined ? title : '' },
        h('div', { className: 'kbi-card-l' }, label),
        h('div', { className: 'kbi-card-v' }, value),
        (sub !== undefined && sub !== null ? h('div', { className: 'kbi-card-s' }, sub) : null))
      const sec = (nom, titre, ...kids) => h('section', { 'data-kb-bloc': nom, className: 'kbi-sec' }, h('h4', { className: 'kbi-sec-t' }, titre), kids)
      const carte = (v) => {
        const archivee = (Array.isArray(vE.archivees) === true && vE.archivees.indexOf(v.cle) >= 0)
        const sel = couranteCle === v.cle
        const defaut = vE.defaut === v.cle
        return h('div', {
          key: v.cle, 'data-cle': v.cle, 'data-sel': sel ? '1' : '0',
          className: (archivee ? 'kbi-card-vue kbi-card-vue-archivee' : 'kbi-card-vue'),
          onMouseEnter: () => setApercu(v.cle), onMouseLeave: () => setApercu(null),
          onClick: () => choisirVue(v.cle), role: 'button', tabIndex: 0,
          onKeyDown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); choisirVue(v.cle) } }
        },
          h('div', { className: 'kbi-card-hd' },
            h('span', { className: 'kbi-type-ico', style: { '--kbi-c': kbiVueCouleur2(v.cle) }, dangerouslySetInnerHTML: { __html: kbiVueIcone2(v.cle) } }),
            h('span', { className: 'kbi-type-lab' }, v.nom),
            h('span', { className: 'kbi-type-cnt' }, String(v.blocs.length) + (v.blocs.length === 1 ? kbe(' block') : kbe(' blocks')))),
          h('div', { className: 'kbi-vue-d' }, v.blocs.map((b) => (b === 'cles' ? kbe('keys') : (b === 'llm' ? 'LLM' : (b === 'roi' ? 'ROI' : b)))).join(', ')),
          h('div', { className: 'kbi-card-ft' },
            h('div', { className: 'kbi-vue-etats' },
              (defaut ? h('span', { className: 'kbm-tag', style: { fontSize: '10px' } }, kbe('Default')) : null),
              (archivee ? h('span', { className: 'kbm-tag', style: { fontSize: '10px', color: 'var(--dsw-alias-label-secondary)' } }, kbe('Archived')) : null)),
            h('div', { className: 'kbi-vue-acts', onClick: (ev) => ev.stopPropagation() },
              h('button', { type: 'button', className: 'kbi-vue-act', 'data-act': 'cacher', onClick: () => actionVue('cacher', v.cle) }, kbe('Hide')),
              h('button', { type: 'button', className: 'kbi-vue-act', 'data-act': 'defaut', onClick: () => actionVue('defaut', v.cle) }, kbe('Default')),
              h('button', { type: 'button', className: 'kbi-vue-act', 'data-act': 'archiver', onClick: () => actionVue('archiver', v.cle) }, archivee ? kbe('Unarchive') : kbe('Archive')),
              h('button', { type: 'button', className: 'kbi-vue-act', 'data-act': 'cloner', onClick: () => actionVue('cloner', v.cle) }, kbe('Clone')))))
      }
      const cachees = (Array.isArray(vE.cachees) === true ? vE.cachees : []).map((c) => vuePar(c)).filter((v) => v !== undefined)
      const lectCle2 = (vueCourante !== undefined && vueCourante.lecture !== null && vueCourante.lecture !== undefined && typeof vueCourante.lecture === 'string') ? vueCourante.lecture : null
      const lectureTxt = (lectCle2 !== null && conf.lectures[lectCle2] !== undefined) ? conf.lectures[lectCle2](nChiffres) : null
      const corps = (props.variante === 'projet')
        ? [
          sec('cles', kbe('What this project produced'),
            h('div', { className: 'kbi-grid4' },
              hcard(kbe('Sessions covered'), String(projSids.length), kbe('root + current session')),
              hcard(kbe('Goals'), String(goalsM.lignes.length), goalsM.exemple ? kbe('example set') : 'project-data'),
              hcard(kbe('Documents'), String(docsM.lignes.length), docsM.exemple ? kbe('example set') : 'project-data'),
              hcard(kbe('Warnings'), String(warnsM.lignes.length), warnsM.exemple ? kbe('example set') : 'project-data')),
            h('h5', { className: 'kbi-card-l', style: { marginTop: '14px' } }, kbe('Goals')),
            KbiExLignes(goalsM),
            h('h5', { className: 'kbi-card-l', style: { marginTop: '14px' } }, kbe('Warnings')),
            KbiExLignes(warnsM),
            (goalsM.exemple === true || warnsM.exemple === true ? KbiExNote() : null)),
          sec('budget', kbe('Budget'),
            h('div', { className: 'kbi-grid2' },
              h('div', { className: 'kbi-card' }, h('div', { className: 'kbi-card-l' }, kbe('Declared budget')), h('div', { className: 'kbi-card-v' }, '—'), h('div', { className: 'kbi-card-s' }, kbe('no budget section for this project'))),
              h('div', { className: 'kbi-card' }, h('div', { className: 'kbi-card-l' }, kbe('Deadline')), h('div', { className: 'kbi-card-v' }, '—'), h('div', { className: 'kbi-card-s' }, kbe('no deadline declared')))),
            h('h5', { className: 'kbi-card-l', style: { marginTop: '14px' } }, kbe('Filled budget example')),
            KbiExLignes({ lignes: KBI_EXEMPLES.budget, exemple: true }),
            KbiExNote()),
          sec('top', kbe('Documents'),
            KbiExLignes(docsM),
            (docsM.exemple === true ? KbiExNote() : null)),
          sec('sources', kbe('Sources and caveats'),
            h('p', { className: 'kbi-empty-in' }, kbe('What this chat sends about its workspaces (the folder and the current session). Lines marked “ex.” are an example set: they fill the screen and are not real data.')),
            h('p', { className: 'kbi-sub' }, conf.reserve))
        ]
        : [
          sec('cles', kbe('What the workspace produced'),
            h('div', { className: 'kbi-grid4' },
              hcard(kbe('runs-index entries'), String(entreesR.length), kbe('last 200')),
              hcard(kbe('Sessions with runs'), String(entreesR.length), kbe('one entry = one session')),
              hcard(kbe('Artifacts'), String(artM.lignes.length), kbe('example set')),
              hcard('Top session', entreesR.length > 0 ? String((entreesR[0].title !== undefined && entreesR[0].title !== null && entreesR[0].title !== '') ? entreesR[0].title : (entreesR[0].sessionId || '—')) : '—', entreesR.length > 0 ? kbe('first entry') : kbe('runs-index silent')))),
          sec('usage', kbe('Sessions with runs'),
            (entreesR.length > 0
              ? entreesR.slice(0, 12).map((e, i) => h('div', { key: 'r' + i, className: 'kbi-ex-row' },
                h('span', { className: 'kbi-ex-lib' }, String(e.title !== undefined && e.title !== null && e.title !== '' ? e.title : (e.sessionId || '—'))),
                h('span', { className: 'kbi-ex-val' }, String(e.sessionId || ''))))
              : [KbiExLignes({ lignes: KBI_EXEMPLES.artefacts, exemple: true }), KbiExNote()])),
          sec('sources', kbe('Sources and caveats'),
            h('p', { className: 'kbi-empty-in' }, kbe('The runs Kybernos really recorded. Lines marked “ex.” are an example set that fills the screen and is not real data.')),
            h('p', { className: 'kbi-sub' }, conf.reserve))
        ]
      return h('div', { className: 'kbi-root', 'data-kb': 'insight-' + props.variante },
        h('div', { className: 'kbi-presets-band', id: 'presets' },
          h('div', { className: 'kbi-presets-h' },
            h('span', null, kbe('Views — skill insight-presets')),
            h('span', { className: 'kbi-sub' }, conf.onglet + ' · ' + vuesVisibles.length + (vuesVisibles.length > 1 ? kbe(' views') : kbe(' view')))),
          h('div', { className: 'kbi-vue-grid', id: 'presets-cartes', role: 'group', 'aria-label': kbe('Selectable views') }, vuesVisibles.map(carte)),
          (cachees.length > 0
            ? h('div', { className: 'kbi-cachees' },
              h('div', { className: 'kbi-cachees-h' }, kbe('Hidden views')),
              cachees.map((v) => h('div', { key: v.cle, className: 'kbi-cachees-row' },
                h('span', { className: 'kbi-type-ico', style: { '--kbi-c': kbiVueCouleur2(v.cle) }, dangerouslySetInnerHTML: { __html: kbiVueIcone2(v.cle) } }),
                h('span', { className: 'kbi-ex-lib' }, v.nom),
                h('button', { type: 'button', className: 'kbi-vue-act', 'data-kb': 'insight-retablir', onClick: () => retablirVue(v.cle) }, kbe('Restore')))))
            : null)),
        h('div', { className: 'kbi-actions', 'data-kb': 'insight-actions' },
          h('span', { className: 'kbi-lab', style: { marginRight: '6px' } }, kbt('kbui.ins.period')),
          h('span', { className: 'kbi-sub' }, kbe('project-data and runs-index have no period filter — blocks show the current state.')),
          h('span', { style: { flex: 1 } }),
          h('button', { type: 'button', className: 'kbm-btn', 'data-kb': 'insight-creer-ia', style: { height: '34px' }, onClick: () => iaOuvrir('creer') }, kbe('Create a dashboard with AI')),
          h('button', { type: 'button', className: 'kbm-btn', 'data-kb': 'insight-ameliorer-ia', style: { height: '34px' }, onClick: () => iaOuvrir('ameliorer') }, kbe('Improve with AI'))),
        (lectureTxt !== null
          ? h('div', { className: 'kbi-lecture', 'data-kb': 'insight-lecture' },
            h('span', { className: 'kbi-lecture-l' }, kbe('Reading — insight-principe skill')),
            h('span', { className: 'kbi-lecture-t' }, lectureTxt))
          : null),
        h('div', { role: 'status', 'aria-live': 'polite', style: { minHeight: '18px', fontSize: '11.5px', color: 'var(--dsw-alias-label-secondary)' }, 'data-kb': 'insight-annonce' }, anno),
        h('div', { className: 'kbi-body', 'data-blocs': blocsActifs.join(' ') }, corps))
    }
    const TeamInsightTab = (props) => {
      const s = useStore()
      const p = props !== null && props !== undefined ? props : {}
      const kyber = p.kyber !== undefined ? p.kyber : null
      const rootId = typeof p.rootId === 'string' ? p.rootId : ''
      const sessionId = typeof p.sessionId === 'string' && p.sessionId.length > 0 ? p.sessionId : ((s !== null && s !== undefined && typeof s.sessionId === 'string') ? s.sessionId : '')
      const injected = p.insight !== undefined && p.insight !== null ? p.insight : null
      const kyberId = kyber !== null && kyber !== undefined && typeof kyber.id === 'string' ? kyber.id : ''
      const insPair = React.useState(null)
      const ins = insPair[0]
      const setIns = insPair[1]
      const revPair = React.useState(0)
      const rev = revPair[0]
      const setRev = revPair[1]
      const daysPair = React.useState(30)
      const days = daysPair[0]
      const setDays = daysPair[1]
      const busyPair = React.useState(false)
      const busy = busyPair[0]
      const setBusy = busyPair[1]
      const errPair = React.useState(null)
      const err = errPair[0]
      const setErr = errPair[1]
      const formPair = React.useState(null)
      const form = formPair[0]
      const setForm = formPair[1]
      const savedPair = React.useState(null)
      const saved = savedPair[0]
      const setSaved = savedPair[1]
      const detPair = React.useState(null)
      const det = detPair[0]
      const setDet = detPair[1]
      const whyPair = React.useState(null)
      const why = whyPair[0]
      const setWhy = whyPair[1]
      const timer = React.useRef(null)
      const data = injected !== null ? injected : ins
      React.useEffect(() => {
        if (injected !== null) return undefined
        if (kyberId === '' || typeof host === 'undefined' || host === null || typeof host.call !== 'function') return undefined
        let mort = false
        setBusy(true)
        host.call('kybers/insight', { kyberId: kyberId, rootId: rootId, days: days, sessionId: sessionId }).then((res) => {
          if (mort === true) return
          setBusy(false)
          if (res === null || res === undefined || res.ok !== true) {
            setErr((res !== null && res !== undefined && typeof res.error === 'string' && res.error.length > 0) ? res.error : kbe('Host unreachable'))
            setIns(null)
            return
          }
          setErr(null)
          setIns(res)
        }, () => { if (mort === false) { setBusy(false); setErr(kbe('Host unreachable')) } })
        return () => { mort = true }
      }, [kyberId, rootId, days, rev, sessionId, injected === null ? '0' : '1'])
      const settingsKey = (data !== null && data !== undefined && data.settings !== null && data.settings !== undefined) ? JSON.stringify(data.settings) : ''
      React.useEffect(() => {
        if (form !== null) return
        setForm(kbiFormInit(data !== null && data !== undefined ? data.settings : null))
      }, [settingsKey, form === null ? 'vide' : 'pose'])
      const f = form !== null ? form : kbiFormInit(data !== null && data !== undefined ? data.settings : null)
      const persist = (next) => {
        setForm(next)
        setSaved('saving')
        try { if (timer.current !== null) clearTimeout(timer.current) } catch (e) { /* minuteur */ }
        timer.current = setTimeout(() => {
          if (typeof host === 'undefined' || host === null || typeof host.call !== 'function') { setSaved('ok'); return }
          host.call('kybers/insight-save', { rootId: rootId, kyberId: kyberId, sessionId: sessionId, insight: next }).then((res) => {
            setSaved(res !== null && res !== undefined && res.ok === true ? 'ok' : 'err')
          }, () => setSaved('err'))
        }, 500)
      }
      const patch = (part) => persist(Object.assign({}, f, part))

      // ── Insight dynamique : état des vues (persisté via insight-save) ───────
      const vEtatPair = React.useState(null)
      const vEtat = vEtatPair[0]
      const setVEtat = vEtatPair[1]
      const apercuPair = React.useState(null)
      const apercu = apercuPair[0]
      const setApercu = apercuPair[1]
      const ouvertPair = React.useState(null)
      const ouvert = ouvertPair[0]
      const setOuvert = ouvertPair[1]
      const annoPair = React.useState('')
      const anno = annoPair[0]
      const setAnno = annoPair[1]
      React.useEffect(() => {
        if (vEtat !== null || form === null) return
        const st = (f.vues !== null && f.vues !== undefined && typeof f.vues === 'object') ? f.vues : {}
        setVEtat({
          appliquee: typeof st.appliquee === 'string' && st.appliquee.length > 0 ? st.appliquee : 'initiale',
          defaut: typeof st.defaut === 'string' && st.defaut.length > 0 ? st.defaut : 'initiale',
          cachees: Array.isArray(st.cachees) === true ? st.cachees.filter((x) => typeof x === 'string') : [],
          archivees: Array.isArray(st.archivees) === true ? st.archivees.filter((x) => typeof x === 'string') : [],
          copies: Array.isArray(st.copies) === true ? st.copies.filter((c) => c !== null && typeof c.cle === 'string' && typeof c.nom === 'string' && Array.isArray(c.blocs) === true) : []
        })
      }, [vEtat === null ? '0' : '1', form === null ? '0' : '1', settingsKey])
      const detectSalary = () => {
        if (det === 'busy') return
        if (typeof host === 'undefined' || host === null || typeof host.call !== 'function') { setDet(kbe('Host unreachable')); return }
        setDet('busy')
        setWhy(null)
        const role = kyber !== null && kyber !== undefined && typeof kyber.mission === 'string' ? kyber.mission : ''
        host.call('kybers/salary-detect', { country: kbiCountryLabel(f.country), currency: f.currency, role: role, sessionId: sessionId }).then((res) => {
          if (res === null || res === undefined || res.ok !== true) {
            setDet((res !== null && res !== undefined && typeof res.error === 'string' && res.error.length > 0) ? res.error : kbe('Detection unavailable'))
            return
          }
          setDet(null)
          setWhy(typeof res.rationale === 'string' ? res.rationale : null)
          const known = typeof res.country === 'string' ? kbiCountryFor(res.country) : null
          persist(Object.assign({}, f, { gross: res.salary, currency: typeof res.currency === 'string' && res.currency.length >= 3 ? res.currency : f.currency, country: known !== null ? known : (typeof res.country === 'string' && res.country.length > 0 ? res.country : f.country) }))
        }, () => setDet(kbe('Detection unavailable')))
      }
      // The view menu's open state (declared before the early return: a hook never follows one).
      const menuPair = React.useState(false)
      const menuOpen = menuPair[0]
      const setMenuOpen = menuPair[1]
      if (kyber === null || kyber === undefined) return h('div', { className: 'kbi-empty' }, kbt('kbui.ins.empty'))
      const key = data !== null && data !== undefined && data.key !== null && data.key !== undefined ? data.key : {}
      const charts = data !== null && data !== undefined && data.charts !== null && data.charts !== undefined ? data.charts : {}
      const eng = data !== null && data !== undefined && data.engagement !== null && data.engagement !== undefined ? data.engagement : {}
      const llm = data !== null && data !== undefined && data.llm !== null && data.llm !== undefined ? data.llm : null
      const top = data !== null && data !== undefined && data.top !== null && data.top !== undefined ? data.top : {}
      const roles = data !== null && data !== undefined && Array.isArray(data.roles) === true ? data.roles : []
      const notes = data !== null && data !== undefined && Array.isArray(data.notes) === true ? data.notes : []
      const methods = data !== null && data !== undefined && data.methods !== null && data.methods !== undefined && typeof data.methods === 'object' ? data.methods : {}
      const loaded = f.gross * (1 + f.charges / 100)
      const savings = loaded - f.agentCost
      const over12 = savings * 12
      const ratio = loaded > 0 ? (f.agentCost / loaded) * 100 : null
      // La maquette affiche un pourcentage ENTIER (« 4 % »). Sous 1 % un entier
      // dirait « 0 % » : on garde alors deux décimales pour rester lisible.
      const ratioTxt = ratio === null ? '—' : (ratio >= 1 ? String(Math.round(ratio)) : String(Math.round(ratio * 100) / 100))
      const caption = kbt('kbui.ins.sim.caption').split('{p}').join(ratioTxt)
      const lastAt = kbiWhen(key.lastRunAt)
      const runSource = key.runsSource === 'ledger' ? kbt('kbui.ins.runs.sub') : (key.runsSource === 'journal' ? kbe('workflow runs traced') : kbt('kbui.ins.runs.sub'))
      const usersSeries = Array.isArray(charts.users) === true ? charts.users : []
      const msgSeries = Array.isArray(charts.messages) === true ? charts.messages : []
      const usersTotal = usersSeries.reduce((a, x) => a + (typeof x.n === 'number' ? x.n : 0), 0)
      const msgTotal = msgSeries.reduce((a, x) => a + (typeof x.n === 'number' ? x.n : 0), 0)
      const llmReady = llm !== null && (llm.calls > 0 || llm.tokensTotal > 0)
      // ── Insight dynamique : cartes de vues, actions, lectures ───────────────
      // Principe validé (maquette-v4) : une carte par vue (icône + couleur), la
      // sélection repeint le dashboard, le survol est un aperçu silencieux, les
      // actions restent jouables (le survol d'un contrat ne l'est pas).
      // Garde durcie : `undefined` passait le test `!== null` et faisait
      // tomber le rendu des vues (constaté au harnais, rouge sur HEAD).
      const vE = (vEtat !== null && vEtat !== undefined) ? vEtat : { appliquee: 'initiale', defaut: 'initiale', cachees: [], archivees: [], copies: [] }
      const baseNom = (cle) => cle.replace(/-copie[0-9]+$/, '')
      const KBI_LIB_BLOCS = { cles: kbe('keys'), usage: 'usage', engagement: 'engagement', llm: 'LLM', roi: 'ROI', budget: 'budget', top: 'top', sources: 'sources' }
      const vuesCopies = (Array.isArray(vE.copies) === true ? vE.copies : []).map((c) => ({ cle: c.cle, nom: c.nom, blocs: c.blocs, lecture: typeof c.lecture === 'string' ? c.lecture : null, archivee: (Array.isArray(vE.archivees) === true ? vE.archivees.indexOf(c.cle) >= 0 : false), cachee: (Array.isArray(vE.cachees) === true ? vE.cachees.indexOf(c.cle) >= 0 : false) }))
      const vuesToutes = KBI_VUES_KYBER.map((v) => Object.assign({}, v, { archivee: (Array.isArray(vE.archivees) === true ? vE.archivees.indexOf(v.cle) >= 0 : false), cachee: (Array.isArray(vE.cachees) === true ? vE.cachees.indexOf(v.cle) >= 0 : false) })).concat(vuesCopies)
      const vuePar = (cle) => vuesToutes.filter((x) => x.cle === cle)[0]
      const nomDe = (cle) => { const v = vuePar(cle); return v !== undefined ? v.nom : cle }
      const vuesVisibles = vuesToutes.filter((v) => v.cachee !== true).slice().sort((a, b) => {
        const rang = (v) => (v.cle === vE.defaut ? 0 : (v.archivee === true ? 2 : 1))
        return rang(a) - rang(b)
      })
      const vueCourante = vuePar(apercu !== null ? apercu : vE.appliquee)
      const blocsActifs = (vueCourante !== undefined && Array.isArray(vueCourante.blocs) === true) ? vueCourante.blocs : KBI_VUES_KYBER[0].blocs
      const vEtatAppliquer = (next, message) => { setVEtat(next); setOuvert(null); setAnno(message); patch({ vues: next }) }
      const choisirVue = (cle) => {
        const v = vuePar(cle)
        if (v === undefined) return
        vEtatAppliquer(Object.assign({}, vE, { appliquee: cle }), kbe('View ') + v.nom + kbe(' applied — ') + v.blocs.length + kbe(' blocks shown.'))
      }
      const actionVue = (cle, act) => {
        const v = vuePar(cle)
        if (v === undefined) return
        if (act === 'cacher') {
          vEtatAppliquer(Object.assign({}, vE, { cachees: vE.cachees.concat([cle]), appliquee: vE.appliquee === cle ? vE.defaut : vE.appliquee }), kbe('View ') + v.nom + kbe(' hidden.'))
        } else if (act === 'defaut') {
          vEtatAppliquer(Object.assign({}, vE, { defaut: cle }), kbe('View ') + v.nom + kbe(' becomes the default view.'))
        } else if (act === 'archiver') {
          const archivees = vE.archivees.indexOf(cle) >= 0 ? vE.archivees.filter((x) => x !== cle) : vE.archivees.concat([cle])
          vEtatAppliquer(Object.assign({}, vE, { archivees: archivees }), kbe('View ') + v.nom + (archivees.indexOf(cle) >= 0 ? kbe(' archived.') : kbe(' unarchived.')))
        } else if (act === 'cloner') {
          const base = baseNom(cle)
          let n = vE.copies.length + 1
          let cle2 = cle + '-copie' + n
          while (vuePar(cle2) !== undefined) { n = n + 1; cle2 = cle + '-copie' + n }
          const copie = { cle: cle2, nom: v.nom + kbe(' — copy'), blocs: v.blocs.slice(), lecture: v.lecture }
          vEtatAppliquer(Object.assign({}, vE, { copies: vE.copies.concat([copie]) }), kbe('Copy created: ') + copie.nom + '.')
          return base
        }
        return null
      }
      const retablirVue = (cle) => {
        vEtatAppliquer(Object.assign({}, vE, { cachees: vE.cachees.filter((x) => x !== cle) }), kbe('View ') + nomDe(cle) + kbe(' restored.'))
      }
      // Les deux boutons IA ouvrent un NOUVEAU CHAT avec le pré-message verbatim
      // de la maquette — le slot du skill est résolu sur insight-principe.
      const kbiIAOuvrir = (genre) => {
        const nom = nomDe(vE.appliquee)
        const msg = genre === 'creer'
          ? kbe('using the skill \'insight-principe\', create a dashboard for the AI Agent Team \'') + kyberId + "'."
          : kbe('using the skill \'insight-principe\', improve the dashboard \'View ') + nom + kbe('\' for the AI Agent Team \'') + kyberId + "'."
        try { kbStartChatText(msg); setAnno(kbe('New chat opened with the pre-message.')) } catch (e) { setAnno(msg) }
      }
      // Bloc Budget : absence honnête — jamais un zéro maquillé.
      const kbgt = (kyber !== null && kyber.budget !== null && kyber.budget !== undefined && typeof kyber.budget === 'object') ? kyber.budget : null
      const bgAbsent = kbgt === null
      const bgMontant = (bgAbsent === false && typeof kbgt.montant === 'number') ? kbiMoney(kbgt.montant, f.currency) : ((bgAbsent === false && typeof kbgt.amount === 'number') ? kbiMoney(kbgt.amount, f.currency) : '—')
      const bgMontantSub = bgAbsent === true ? kbt('kbui.team.budget.none') : ((bgMontant === '—' ? kbt('kbui.team.budget.undeclared') : kbt('kbui.team.budget.declared')))
      const bgAppels = (llm !== null && typeof llm.calls === 'number') ? llm.calls : 0
      const bgConsomme = bgAppels === 0 ? kbiMoney(0, f.currency) : '—'
      const bgConsommeSub = kbiNum(bgAppels) + (bgAppels > 1 ? kbe(' LLM calls over the period') : kbe(' LLM call over the period'))
      const bgFx = (llm !== null && typeof llm.usdEur === 'number') ? kbFmtNum(llm.usdEur, { maximumFractionDigits: 4 }) : '—'
      const bgEcheance = (bgAbsent === false && typeof kbgt.echeance === 'string') ? kbgt.echeance : ((bgAbsent === false && typeof kbgt.deadline === 'string') ? kbgt.deadline : '—')
      const bgEcheanceSub = bgEcheance === '—' ? kbe('no deadline declared') : kbe('declared in the team file')
      // Lectures (skill insight-principe) : une par vue, ancrée aux chiffres
      // affichés. Aucune valeur inventée.
      const kbiLectures = {
        cout: () => kbe('Over ') + days + kbe(' days, the simulator reports ') + kbiMoney(savings, f.currency) + kbe(' saved over ') + kbiMoney(loaded, f.currency) + kbe(' loaded (i.e. ') + ratioTxt + ' %) ; ' + kbiMoney(over12, f.currency) + kbe(' over twelve months. FX ') + bgFx + ', ' + bgAppels + (bgAppels > 1 ? kbe(' LLM calls.') : kbe(' LLM call.')),
        prod: () => 'Sur ' + days + ' jours : ' + kbiNum(msgTotal) + kbe(' messages exchanged and ') + kbiNum(usersTotal) + kbe(' users tracked in the series.'),
        qualite: () => kbiNum(roles.length) + kbe(' roles listed, ') + kbiNum(notes.length) + (notes.length > 1 ? kbe(' source caveats') : kbe(' source caveat')) + kbe(' — period of ') + days + kbe(' days.'),
        debug: () => kbiNum(Object.keys(methods).length) + kbe(' documented measurement methods, ') + kbiNum(notes.length) + (notes.length > 1 ? kbe(' open caveats') : kbe(' open caveat')) + kbe(' — period of ') + days + kbe(' days.'),
        budget: () => (bgAbsent === true ? kbe('No budget declared (no budget section) — ') : kbe('Declared budget: ') + bgMontant + kbe(' — ')) + bgAppels + (bgAppels > 1 ? kbe(' LLM calls over ') : kbe(' LLM call over ')) + days + kbe(' days, FX ') + bgFx + '.'
      }
      const lectureCle = (vueCourante !== undefined && typeof vueCourante.lecture === 'string') ? vueCourante.lecture : null
      const kbiLectureTexte = (lectureCle !== null && typeof kbiLectures[lectureCle] === 'function') ? kbiLectures[lectureCle]() : null
      // ── The page, as mockup v9 draws it: head, scope and period, the view menu, then the blocks the view keeps ──
      const per = kbt(days === 7 ? 'kbui.ins.d7' : (days === 90 ? 'kbui.ins.d90' : 'kbui.ins.d30'))
      const on = (b) => blocsActifs.indexOf(b) >= 0
      const costEur = llm !== null && typeof llm.costUsd === 'number' ? llm.costUsd * (typeof llm.usdEur === 'number' ? llm.usdEur : 1) : null
      const runs = typeof key.runs === 'number' ? key.runs : 0
      const engTxt = [[eng.userMessages, kbe('from people', 'des gens')], [eng.botMessages, kbe('answers', 'réponses')], [eng.sessions, kbe('sessions', 'sessions')]].filter((x) => typeof x[0] === 'number' && x[0] > 0).map((x) => kbiNum(x[0]) + ' ' + x[1]).join(' · ')
      const bars = (series) => {
        const vals = series.map((x) => (typeof x.n === 'number' ? x.n : 0))
        const max = Math.max(1, ...vals)
        const w = 100 / Math.max(1, vals.length)
        return h('svg', { className: 'bars', viewBox: '0 0 100 40', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
          vals.map((v, i) => h('rect', { key: i, x: String(i * w + w * 0.15), y: String(40 - (v / max) * 40), width: String(w * 0.7), height: String((v / max) * 40), rx: '0.6' })))
      }
      const roleRuns = roles.map((r) => (r !== null && typeof r.runs === 'number' ? r.runs : (r !== null && typeof r.uses === 'number' ? r.uses : 0)))
      const roleSum = roleRuns.reduce((a, x) => a + x, 0)
      const used = [].concat(
        (Array.isArray(top.skills) ? top.skills : []).map((r) => [r, kbe('skill', 'skill')]),
        (Array.isArray(top.connectors) ? top.connectors : []).map((r) => [r, kbe('connector', 'connecteur')]))
        .map((x) => ({ name: x[0] !== null && x[0].name !== undefined ? String(x[0].name) : String((x[0] || {}).id || '?'), kind: x[1], n: x[0] !== null && typeof x[0].uses === 'number' ? x[0].uses : (x[0] !== null && typeof x[0].runs === 'number' ? x[0].runs : 0) }))
        .sort((a, b) => b.n - a.n).slice(0, 6)
      const numIn = (label, value, min, max, step, onSet, hook) => h('div', null, h('label', { className: 'lbl' }, label),
        h('input', { className: 'field', type: 'number', min: String(min), max: max === null ? undefined : String(max), step: String(step), value: String(value), 'data-kb': hook, onChange: (e) => { const v = Number(e.target.value); if (Number.isFinite(v) === true && v >= min && (max === null || v <= max)) onSet(v) } }))
      const viewRow = (v) => h('button', { key: v.cle, type: 'button', 'data-kb': 'preset-' + v.cle, 'data-sel': vE.appliquee === v.cle ? '1' : '0', onMouseEnter: () => setApercu(v.cle), onMouseLeave: () => setApercu(null), onClick: () => { setMenuOpen(false); setApercu(null); choisirVue(v.cle) } },
        (vE.appliquee === v.cle ? '✓ ' : '') + v.nom, h('span', null, v.blocs.length + (v.blocs.length === 1 ? kbe(' block', ' bloc') : kbe(' blocks', ' blocs')) + ' · ' + v.blocs.map((b) => KBI_LIB_BLOCS[b] !== undefined ? KBI_LIB_BLOCS[b] : b).join(', ') + (v.cle === vE.defaut ? kbe(' · default', ' · par défaut') : '') + (v.archivee === true ? kbe(' · archived', ' · archivée') : '')))
      const cur = vE.appliquee
      const vact = (act, label) => h('button', { key: act, type: 'button', className: 'link', 'data-act': act, onClick: () => actionVue(cur, act) }, label)
      return h('div', { 'data-kb': 'team-insight' },
        h('div', { className: 'ph', 'data-kb': 'team-page-head' },
          h('div', { className: 'grow' }, h('h2', null, kbt('kbui.insight')), h('p', null, kbe('What the agent actually did. Every number comes from its ledger.', 'Ce que l’agent a vraiment fait. Chaque chiffre vient de son registre.'))),
          h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kb': 'insight-ameliorer-ia', onClick: () => kbiIAOuvrir('ameliorer') }, Icon('sparkles', 14), ' ' + kbe('Improve with AI', 'Améliorer avec l’IA'))),
        h('div', { className: 'row wrap4', style: { marginBottom: '14px' } },
          (p.scope !== undefined ? p.scope : null),
          h('div', { className: 'seg', role: 'radiogroup', 'aria-label': kbt('kbui.ins.period') },
            [7, 30, 90].map((d) => h('button', { key: d, type: 'button', role: 'radio', 'aria-checked': String(days === d), className: days === d ? 'on' : '', 'data-kb': 'insight-periode-' + d, onClick: () => setDays(d) }, d + ' ' + kbe('d', 'j')))),
          h('span', { className: 'grow' }),
          h('div', { className: 'vmenu' },
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'aria-expanded': String(menuOpen), 'data-kb': 'insight-view-pick', onClick: () => setMenuOpen(!menuOpen) }, Icon('layoutDashboard', 14), ' ' + kbe('View: ', 'Vue : ') + nomDe(cur) + ' ', Icon('chevronDown', 14)),
            (menuOpen === true ? h('div', { className: 'vlist', style: { left: 'auto', right: 0 }, role: 'menu', 'data-kb': 'presets' },
              vuesVisibles.map(viewRow),
              h('div', { className: 'row wrap4', style: { gap: '10px', padding: '6px 9px', fontSize: '12px' } },
                vact('defaut', kbe('Make default', 'Par défaut')), vact('cloner', kbe('Clone', 'Cloner')), vact('archiver', kbe('Archive', 'Archiver')), vact('cacher', kbe('Hide', 'Cacher'))),
              vE.cachees.map((cle) => h('button', { key: 'r' + cle, type: 'button', 'data-retablir': cle, onClick: () => retablirVue(cle) }, kbe('Restore ', 'Rétablir ') + nomDe(cle), h('span', null, kbe('hidden view', 'vue cachée')))),
              h('button', { type: 'button', 'data-kb': 'insight-creer-ia', onClick: () => { setMenuOpen(false); kbiIAOuvrir('creer') } }, '+ ' + kbe('Create a dashboard with AI', 'Créer un tableau de bord avec l’IA'), h('span', null, kbe('describe what you want to see', 'décris ce que tu veux voir')))) : null)),
          h('button', { type: 'button', className: 'iconbtn', title: kbt('kbui.ins.refresh'), 'aria-label': kbt('kbui.ins.refresh'), 'data-kb': 'insight-refresh', onClick: () => setRev(rev + 1) }, Icon('refresh', 14))),
        (kbiLectureTexte !== null ? h('p', { className: 'fine', 'data-kb': 'insight-lecture' }, kbiLectureTexte) : null),
        (anno !== '' ? h('p', { className: 'fine', role: 'status', 'data-kb': 'insight-annonce' }, anno) : null),
        (busy === true && data === null ? h('p', { className: 'sub' }, kbt('kbui.ins.loading')) : null),
        (err !== null ? h('div', { className: 'banner bad', role: 'alert' }, Icon('triangleAlert', 16), h('span', null, kbt('kbui.ins.err') + kbfSep() + err)) : null),
        (data === null ? null : h('div', { 'data-blocs': blocsActifs.join(' ') },
          (on('cles') || on('llm') ? h('div', { className: 'kpis', 'data-kb-bloc': 'cles' },
            h('div', { className: 'kpi', title: methods.runs }, h('span', { className: 'sub' }, kbe('Runs', 'Exécutions')), h('strong', null, kbiNum(runs)), h('span', { className: 'fine', style: { margin: 0 } }, lastAt === null ? kbt('kbui.ins.last.none') : kbe('last ', 'dernière ') + lastAt)),
            h('div', { className: 'kpi', title: methods.uniqueUsers }, h('span', { className: 'sub' }, kbe('People served', 'Personnes servies')), h('strong', null, kbiNum(key.uniqueUsers)), h('span', { className: 'fine', style: { margin: 0 } }, kbt('kbui.ins.users.sub'))),
            h('div', { className: 'kpi', title: methods.engagement }, h('span', { className: 'sub' }, kbe('Messages', 'Messages')), h('strong', null, kbiNum(msgTotal)), h('span', { className: 'fine', style: { margin: 0 } }, llmReady === true ? kbiNum(llm.calls) + kbe(' model calls · ', ' appels au modèle · ') + kbiNum(llm.errors) + kbe(' errors', ' erreurs') : '')),
            h('div', { className: 'kpi', title: methods.cost }, h('span', { className: 'sub' }, kbe('Model cost', 'Coût du modèle')), h('strong', null, costEur === null ? kbt('kbui.ins.llm.none') : kbiMoney(costEur, 'EUR', 2)), h('span', { className: 'fine', style: { margin: 0 } }, costEur !== null && runs > 0 ? kbiMoney(costEur / runs, 'EUR', 2) + kbe(' per run', ' par exécution') : (llm !== null && typeof llm.tokensPerSecond === 'number' ? kbiNum(llm.tokensPerSecond, 1) + ' ' + kbe('tokens / s', 'jetons / s') : '')))) : null),
          (on('usage') || on('engagement') ? h('div', { className: 'c4', 'data-kb-bloc': 'usage' },
            h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', null, kbe('Messages per day', 'Messages par jour')), h('p', null, per + (engTxt !== '' ? ' · ' + engTxt : '')))),
            msgTotal > 0 ? bars(msgSeries) : h('p', { className: 'sub' }, kbt('kbui.ins.usage.nomsg'))) : null),
          (on('top') ? h('div', { className: 'grid2', 'data-kb-bloc': 'top' },
            h('div', { className: 'c4' }, h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', null, kbe('Work by role', 'Travail par rôle')))),
              roleSum === 0 ? h('p', { className: 'sub' }, kbt('kbui.ins.top.noroles'))
                : roles.map((r, i) => { const pc = Math.round((roleRuns[i] / roleSum) * 100); return h('div', { key: i, className: 'hb4' }, h('span', null, r !== null && r.name !== undefined ? String(r.name) : String((r || {}).id || '?')), h('div', { className: 'meter' }, h('span', { style: { width: pc + '%' } })), h('span', { className: 'sub' }, pc + ' %')) })),
            h('div', { className: 'c4' }, h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', null, kbe('Most used', 'Les plus utilisés')))),
              used.length === 0 ? h('p', { className: 'sub' }, kbt('kbui.ins.top.noskills'))
                : used.map((u, i) => h('div', { key: i, className: 'hb4' }, h('span', null, u.name, h('span', { className: 'sub' }, ' · ' + u.kind)), h('span', { className: 'sub' }, kbiNum(u.n)))))) : null),
          (on('roi') ? h('div', { className: 'c4', 'data-kb-bloc': 'roi' },
            h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', null, kbe('What it saves you', 'Ce qu’il te fait gagner')), h('p', null, kbe('Estimate, editable.', 'Estimation, modifiable.'),
              (saved === 'saving' ? ' · ' + kbt('kbui.ins.saving') : saved === 'ok' ? ' · ' + kbt('kbui.ins.saved') : saved === 'err' ? ' · ' + kbt('kbui.ins.save.err') : '')))),
            h('div', { className: 'kpis three' },
              h('div', { className: 'kpi' }, h('span', { className: 'sub' }, kbe('Active time', 'Temps actif')), h('strong', null, kbiNum(f.hoursPerDay) + kbe(' h / day', ' h / jour')), h('span', { className: 'fine', style: { margin: 0 } }, kbiHours(f.hoursPerDay * 30) + kbe(' a month', ' par mois'))),
              h('div', { className: 'kpi' }, h('span', { className: 'sub' }, kbe('Savings per month', 'Économie par mois')), h('strong', null, kbiMoney(savings, f.currency)), h('span', { className: 'fine', style: { margin: 0 } }, kbiMoney(over12, f.currency) + kbe(' over 12 months', ' sur 12 mois'))),
              h('div', { className: 'kpi' }, h('span', { className: 'sub' }, kbe('Agent cost', 'Coût de l’agent')), h('strong', null, ratioTxt + ' %'), h('span', { className: 'fine', style: { margin: 0 } }, kbe('of an employee', 'd’un salarié')))),
            h('details', { className: 'adv' }, h('summary', null, Icon('chevronRight', 14), kbe('Adjust the estimate', 'Ajuster l’estimation')),
              h('div', { className: 'in' },
                h('div', { className: 'grid2' },
                  h('div', null, h('label', { className: 'lbl' }, kbt('kbui.ins.sim.country')),
                    h('select', { className: 'field', value: f.country, 'data-kb': 'insight-country', onChange: (e) => {
                      const next = e.target.value
                      let cc = f.currency
                      for (let i = 0; i < KBI_COUNTRIES.length; i += 1) if (KBI_COUNTRIES[i].id === next) cc = KBI_COUNTRIES[i].currency
                      patch({ country: next, currency: cc })
                    } },
                      KBI_COUNTRIES.map((c) => h('option', { key: c.id, value: c.id }, kbt('kbui.ins.c.' + c.id))),
                      (kbiCountryFor(f.country) === null ? h('option', { key: 'x', value: f.country }, kbiCountryLabel(f.country)) : null))),
                  numIn(kbt('kbui.ins.sim.gross'), f.gross, 0, null, 50, (v) => patch({ gross: v }), 'insight-gross'),
                  numIn(kbt('kbui.ins.sim.charges'), f.charges, 0, 200, 1, (v) => patch({ charges: v }), 'insight-charges'),
                  numIn(kbt('kbui.ins.hours.day'), f.hoursPerDay, 1, 24, 1, (v) => patch({ hoursPerDay: v }), 'insight-hours'),
                  numIn(kbt('kbui.ins.sim.agent'), f.agentCost, 0, null, 10, (v) => patch({ agentCost: v }), 'insight-agent-cost')),
                h('p', { className: 'fine' },
                  h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'data-kb': 'insight-detect', disabled: det === 'busy', onClick: () => detectSalary() }, Icon('sparkles', 14), ' ' + (det === 'busy' ? kbt('kbui.ins.sim.detecting') : kbt('kbui.ins.sim.detect'))),
                  ' ', h('button', { type: 'button', className: 'link', onClick: () => patch({ hoursPerDay: KBI_HOURS_DEFAULT }) }, kbt('kbui.ins.hours.reset'))),
                (why !== null ? h('p', { className: 'fine' }, kbe('Model estimate') + kbfSep() + why) : null),
                (det !== null && det !== 'busy' ? h('p', { className: 'fine', style: { color: 'var(--dsw-alias-state-error-primary)' } }, det) : null),
                h('p', { className: 'fine' }, kbt('kbui.ins.sim.employee') + ' ' + kbiMoney(loaded, f.currency) + ' · ' + kbt('kbui.ins.sim.agentbar') + ' ' + kbiMoney(f.agentCost, f.currency) + ' · ' + caption)))) : null),
          (on('budget') ? h('div', { className: 'c4', 'data-kb-bloc': 'budget' },
            h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', null, kbe('Budget', 'Budget')))),
            h('div', { className: 'row' },
              h('span', { className: 'grow sub' }, (bgAbsent === true ? kbe('No budget declared for this agent.', 'Aucun budget déclaré pour cet agent.') : kbe('Declared budget: ', 'Budget déclaré : ') + bgMontant + (bgEcheance !== '—' ? kbe(', until ', ', jusqu’au ') + bgEcheance : '') + '.') + ' ' + (costEur !== null ? kbiMoney(costEur, 'EUR', 2) + kbe(' used over the period.', ' utilisés sur la période.') : bgConsommeSub + '.')),
              (bgAbsent === true ? h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kb': 'insight-budget', onClick: () => kbStartChatText(kbe('Declare a monthly budget for the AI agent team \'', 'Déclare un budget mensuel pour l’équipe d’agents IA \'') + kyberId + "': ") }, Icon('plus', 14), ' ' + kbe('Declare a budget', 'Déclarer un budget')) : null))) : null),
          (on('sources') ? h('details', { className: 'adv', 'data-kb-bloc': 'sources' }, h('summary', null, Icon('chevronRight', 14), kbt('kbui.ins.sources')),
            h('div', { className: 'in' }, h('ul', { className: 'fine' },
              Object.keys(methods).map((k) => h('li', { key: k }, h('b', null, k + kbfSep()), methods[k])),
              h('li', { key: 'v' }, kbt('kbui.ins.versions') + kbfSep() + kbiNum(key.versionsSaved)),
              h('li', { key: 'fx' }, kbe('USD → EUR rate', 'Taux USD → EUR') + kbfSep() + bgFx),
              (notes.length === 0 ? h('li', { key: 'ok' }, kbe('No caveats: every expected source answered.')) : notes.map((n, i) => h('li', { key: 'n' + i }, n)))))) : null))))
    }
