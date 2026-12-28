    // ── Model seat: the parts of its window (the seat itself is in 33-replay-welcome-tail.js) ──
    /** The « i » beside a word: what it means, on hover, focus or a tap. It shows in the top layer, so the window it is in never cuts it. */
    const KbSeatTip = ({ title, texts }) => {
      const [on, setOn] = React.useState('')
      const mark = React.useRef(null)
      const note = React.useRef(null)
      React.useLayoutEffect(() => {
        const el = note.current, at = mark.current
        if (on === '' || el === null || at === null) return undefined
        if (typeof el.showPopover === 'function') { el.popover = 'manual'; try { el.showPopover() } catch (e) { /* drawn in place */ } }
        const r = at.getBoundingClientRect(), w = el.offsetWidth, hh = el.offsetHeight
        el.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8)) + 'px'
        el.style.top = (r.top - hh - 6 > 8 ? r.top - hh - 6 : r.bottom + 6) + 'px'
        const off = () => setOn('')
        // Heard before the window's own Escape: the first press closes the note only.
        const key = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); off() } }
        const out = (ev) => { if (!at.contains(ev.target)) off() }
        window.addEventListener('keydown', key, true)
        window.addEventListener('scroll', off, true)
        window.addEventListener('pointerdown', out, true)
        return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('scroll', off, true); window.removeEventListener('pointerdown', out, true) }
      }, [on])
      return h(React.Fragment, null,
        h('button', { type: 'button', ref: mark, className: 'kbmsl-i', 'data-kb': 'model-seat-tip', 'aria-label': [title].concat(texts).join(' '), 'aria-expanded': on !== '',
          onMouseEnter: () => { if (on === '') setOn('look') }, onMouseLeave: () => { if (on === 'look') setOn('') }, onFocus: () => { if (on === '') setOn('look') }, onBlur: () => setOn(''), onClick: () => setOn(on === 'kept' ? '' : 'kept') }, h('span', { 'aria-hidden': true }, 'i')),
        on === '' ? null : h('div', { ref: note, className: 'kbmsl-tip', role: 'tooltip' }, h('b', null, title), texts.map((t, i) => h('span', { key: i }, t))))
    }
    /** The thinking levels of a model on one slider, a stop for each; their names are buttons for the mouse. One level only: its name. */
    const KbSeatLevels = ({ levels, value, label, disabled, onPick }) => {
      const at = levels.findIndex((l) => l.id === value)
      if (levels.length < 2) return h('span', { className: 'val' }, levels[0] ? levels[0].name : '')
      return h('div', { className: 'lvS', style: { '--n': levels.length, '--pc': at / (levels.length - 1) * 100 + '%' } },
        h('input', { type: 'range', min: 0, max: levels.length - 1, step: 1, value: at, disabled, 'aria-label': label, 'aria-valuetext': levels[at] ? levels[at].name : '', onChange: (ev) => onPick(levels[Number(ev.target.value)].id) }),
        h('div', { className: 'lvD', 'aria-hidden': true }, levels.map((l) => h('i', { key: l.id }))),
        h('div', { className: 'lvN' }, levels.map((l, i) => h('button', { type: 'button', key: l.id, tabIndex: -1, disabled, className: i === at ? 'at' : '', 'aria-pressed': i === at, title: l.name, onClick: () => onPick(l.id) }, l.name))))
    }

    // ── The short help: the window itself, played by a cursor. No video file: it is drawn with the window's own parts, on example models, and touches no setting. ──
    // A part: name, what is said, how long it lasts, then its steps `[second, what the cursor goes to, what changes, where in the target]`.
    const KB_SEAT_HELP = [
      [['Auto', 'Auto'], ['Auto choisit le meilleur modèle à chaque message. Tu n’as rien à régler.', 'Auto picks the best model for each message. You have nothing to set.'], 4.5, []],
      [['Priorité', 'Priority'], ['Dis-lui ce qui passe d’abord : la qualité, le prix ou la vitesse.', 'Tell it what comes first: better, cheaper or faster.'], 5, [[2.2, 'tri', { lean: 'faster' }, [0.86, 0.93]]]],
      [['Je choisis', 'I choose'], ['Tu préfères un modèle ? Choisis-le toi-même.', 'Prefer one model? Choose it yourself.'], 4.5, [[1.8, 'me', { auto: false, list: true }]]],
      [['Filtres', 'Filters'], ['Cherche par nom, ou ne garde que ce qui te convient, par exemple les modèles hébergés en Europe.', 'Search by name, or keep only what suits you, for example models hosted in Europe.'], 6, [[1.8, 'eu', { eu: true }], [5, 'eu', { eu: false }]]],
      [['Réflexion', 'Thinking'], ['Clique un modèle, puis règle à quel point il réfléchit.', 'Click a model, then set how deeply it thinks.'], 6.5, [[1.6, 'm-opus', { list: false }], [4.4, 'lv-max', { level: 'max' }]]],
      [['Favoris', 'Favorites'], ['L’étoile garde le modèle et son niveau en haut de la liste.', 'The star keeps the model and its level at the top of the list.'], 6, [[1.6, 'star', { fav: true }], [3.8, 'change', { list: true }]]],
      [['Avancé', 'Advanced'], ['« Avancé » ajoute les sous-tâches et les créations : images, vidéos, sons.', 'Advanced adds the subtasks and the creations: images, videos, sounds.'], 8, [[1.6, 'adv', { adv: true, list: false }], [4, 's-tasks', { part: 'tasks' }], [6.2, 's-make', { part: 'make' }]]],
      [['Confirmer', 'Confirm'], ['Rien ne change tant que tu n’as pas confirmé.', 'Nothing changes until you confirm.'], 4.5, [[2.2, 'confirm', {}]]]
    ]
    /** The parts with their start, every step in order, and the whole length. Pure. */
    const kbSeatHelpPlan = (parts) => {
      let at = 0
      const out = { starts: [], steps: [], length: 0 }
      for (const [, , seconds, steps] of parts) { out.starts.push(at); for (const s of steps) out.steps.push({ at: at + s[0], to: s[1], set: s[2], where: s[3] || [0.5, 0.5] }); at += seconds }
      out.length = at
      return out
    }
    /** What the window shows at second `t`: every step passed, over the start. Pure. */
    const kbSeatHelpScene = (plan, t) => plan.steps.filter((s) => s.at <= t).reduce((scene, s) => Object.assign(scene, s.set), { auto: true, lean: 'balanced', list: false, eu: false, level: 'medium', fav: false, adv: false, part: 'kaby', confirm: t >= plan.starts[plan.starts.length - 1] })
    const KbSeatHelp = ({ say, icon, sign, logo, moreHelp }) => {
      const plan = React.useMemo(() => kbSeatHelpPlan(KB_SEAT_HELP), [])
      const calm = React.useMemo(() => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true } catch (e) { return false } }, [])
      const [t, setT] = React.useState(0)
      const [plays, setPlays] = React.useState(!calm)
      const stage = React.useRef(null)
      const [fit, setFit] = React.useState({ k: 1, tall: 0 })
      const [spot, setSpot] = React.useState(null)
      const ended = t >= plan.length
      React.useEffect(() => {
        if (!plays) return undefined
        let last = Date.now()
        const timer = setInterval(() => { const now = Date.now(), dt = Math.min(0.5, (now - last) / 1000); last = now; setT((x) => Math.min(plan.length, x + dt)) }, 100)
        return () => clearInterval(timer)
      }, [plays])
      React.useEffect(() => { if (ended) setPlays(false) }, [ended])
      React.useLayoutEffect(() => {
        const el = stage.current
        if (el === null) return undefined
        const size = () => { const k = Math.min(el.clientWidth / 440, el.clientHeight / 400); if (k > 0) setFit({ k, tall: el.clientHeight / k }) }
        size()
        if (typeof ResizeObserver !== 'function') return undefined
        const ro = new ResizeObserver(size)
        ro.observe(el)
        return () => ro.disconnect()
      }, [])
      const scene = kbSeatHelpScene(plan, t)
      const done = plan.steps.filter((s) => s.at <= t).length
      // The cursor sets off a second before its step.
      const aim = done < plan.steps.length && t >= plan.steps[done].at - 0.95 ? done : done - 1
      React.useLayoutEffect(() => {
        const el = stage.current, step = plan.steps[aim]
        // Its target may be gone once clicked (a row that folds): the cursor stays where it was.
        const target = el !== null && step !== undefined ? el.querySelector('[data-i="' + step.to + '"]') : null
        if (step === undefined) { setSpot(null); return }
        if (target === null) return
        const scroll = target.closest('.scroll'), a = target.getBoundingClientRect(), b = scroll !== null ? scroll.getBoundingClientRect() : null
        if (b !== null && a.bottom > b.bottom - 8) scroll.scrollTop += (a.bottom - b.bottom + 14) / fit.k
        const r = target.getBoundingClientRect(), o = el.getBoundingClientRect()
        setSpot({ x: r.left - o.left + r.width * step.where[0], y: r.top - o.top + r.height * step.where[1] })
      }, [aim, fit.k, fit.tall])
      const part = plan.starts.reduce((n, s, i) => (s <= t + 0.001 ? i : n), 0)
      const clock = (n) => '0:' + String(Math.floor(n)).padStart(2, '0')
      const toggle = () => { if (ended) { setT(0); setPlays(true) } else setPlays(!plays) }
      const again = ended ? 'again' : plays ? 'pause' : 'play'
      const words = { again: say(['Rejouer', 'Play again']), pause: 'Pause', play: say(['Lire', 'Play']) }

      // The window in small. Its models are examples.
      const LEVELS = [['low', say(['Faible', 'Low'])], ['medium', say(['Moyen', 'Medium'])], ['high', say(['Élevé', 'High'])], ['max', 'Max']].map(([id, name]) => ({ id, name }))
      const MODELS = [{ id: 'opus', name: 'Claude Opus 5.6', by: 'Anthropic' }, { id: 'gpt', name: 'GPT-6.3 Astra', by: 'OpenAI' }, { id: 'mistral', name: 'Mistral Medium 3.5', by: 'Mistral', eu: true }, { id: 'deepseek', name: 'DeepSeek V4.1 Flash', by: 'DeepSeek' }]
      const seg = (items) => h('div', { className: 'seg wide' }, items.map(([key, word, on, i]) => h('button', { type: 'button', key, 'data-i': i, role: 'radio', 'aria-checked': on }, word)))
      const row = (name, answer, more) => h('div', { className: 'qr' }, h('span', { className: 'ql' }, name), h('div', { className: 'qc' }, answer, more ? h('div', { className: 'qu' }, more) : null))
      const levelName = LEVELS.find((l) => l.id === scene.level).name
      const star = (m, i) => { const on = m.id === 'opus' && scene.fav; return h('button', { type: 'button', 'data-i': i, className: 'star' + (on ? ' pinned leveled' : '') }, icon('star'), on ? h('span', { className: 'lvl' }, levelName) : null) }
      const model = (m) => h('div', { key: m.id, className: 'model' }, h('button', { type: 'button', className: 'pick', 'data-i': 'm-' + m.id }, logo(m.by), h('span', { className: 'name' }, h('b', null, m.name), h('small', null, m.by))), star(m))
      const triangle = () => {
        const [x, y] = scene.lean === 'faster' ? [178, 159] : [110, 125]
        return h('div', { className: 'kap triBox' }, h('div', { className: 'kar-tri', 'data-i': 'tri' }, h('svg', { viewBox: '0 0 220 214' }, h('polygon', { className: 'kar-tri-z', points: '110,18 18,178 202,178' }),
          [[110, 18], [18, 178], [202, 178]].map(([a, b], i) => h('line', { key: i, className: 'kar-tri-g', x1: x, y1: y, x2: a, y2: b })), h('circle', { className: 'kar-tri-c', cx: x, cy: y, r: 9 }),
          h('text', { className: 'kar-tri-l', x: 110, y: 14, textAnchor: 'middle' }, say(['Meilleur', 'Better'])), h('text', { className: 'kar-tri-l', x: 18, y: 194 }, say(['Moins cher', 'Cheaper'])), h('text', { className: 'kar-tri-l', x: 202, y: 194, textAnchor: 'end' }, say(['Plus rapide', 'Faster'])))),
        h('div', { className: 'triSay' }, h('b', null, scene.lean === 'faster' ? say(['Plus rapide', 'Faster']) : say(['Équilibré', 'Balanced']))))
      }
      const kaby = () => {
        const shown = scene.eu ? MODELS.filter((m) => m.eu) : MODELS
        const who = seg([['a', h(React.Fragment, null, icon('wand'), 'Auto'), scene.auto], ['m', say(['Je choisis', 'I choose']), !scene.auto, 'me']])
        if (scene.auto) return h('div', { className: 'body' }, who, h('p', { className: 'lead' }, say(['Auto choisit le meilleur modèle à chaque message.', 'Auto picks the best model for each message.'])), row(say(['Priorité', 'Priority']), triangle()))
        if (scene.list) {
          return h('div', { className: 'body choosing' }, who, h('div', { className: 'find' }, h('div', { className: 'query' }, icon('search'), h('span', { className: 'kbmsl-q' }, say(['Rechercher…', 'Search models…']))),
            h('div', { className: 'quiet' }, h('button', { type: 'button' }, icon('star')), h('button', { type: 'button' }, sign('free'), say(['Gratuit', 'Free'])), h('button', { type: 'button' }, sign('zdr'), 'ZDR'), h('button', { type: 'button', 'data-i': 'eu', 'aria-pressed': scene.eu }, sign('europe'), say(['UE', 'EU'])))),
          h('div', { className: 'short' }, scene.fav ? h('div', { className: 'section' }, say(['Favoris', 'Favorites'])) : null, shown.slice(0, 1).map(model), scene.fav ? h('div', { className: 'section' }, say(['Modèles', 'Models'])) : null, shown.slice(1).map(model)))
        }
        return h('div', { className: 'body' }, who, h('div', { className: 'chosenRow' }, logo('Anthropic'), h('span', { className: 'name' }, h('b', null, MODELS[0].name), h('small', null, MODELS[0].by)), star(MODELS[0], 'star'), h('button', { type: 'button', className: 'go', 'data-i': 'change' }, say(['Changer', 'Change']))),
          row(say(['Niveau de réflexion', 'Thinking level']), h('div', { className: 'lvS', style: { '--n': 4, '--pc': LEVELS.findIndex((l) => l.id === scene.level) / 3 * 100 + '%' } }, h('input', { type: 'range', min: 0, max: 3, readOnly: true, value: LEVELS.findIndex((l) => l.id === scene.level) }), h('div', { className: 'lvD' }, LEVELS.map((l) => h('i', { key: l.id }))), h('div', { className: 'lvN' }, LEVELS.map((l) => h('button', { type: 'button', key: l.id, 'data-i': 'lv-' + l.id, className: l.id === scene.level ? 'at' : '' }, l.name))))))
      }
      const ASK = say(['Demande-moi', 'Ask me']), ONE = say(['Toujours le même', 'Always one'])
      const PARTS = [['kaby', 'kaby', 'Kaby', kaby],
        ['tasks', 'team', say(['Sous-tâches', 'Subtasks']), () => h('div', { className: 'body' }, row(say(['Modèle', 'Model']), seg([['s', say(['Comme Kaby', 'Same as Kaby']), true], ['a', 'Auto', false]])))],
        ['make', 'make', say(['Créations', 'Creations']), () => h('div', { className: 'body' }, [['image', 'Image'], ['video', say(['Vidéo', 'Video'])], ['audio', 'Audio']].map(([k, name]) => h(React.Fragment, { key: k }, row(name, seg([['q', ASK, true], ['a', 'Auto', false], ['o', ONE, false]])))))]]
      const mini = h('div', { className: 'kbmsl-menu kbmsl-v5 mini' + (scene.adv ? ' isAdv' : '') },
        h('div', { className: 'pageHead' }, h('h2', null, scene.adv ? say(['Qui fait quoi ?', 'Who does what?']) : say(['Quel modèle ?', 'Which model?'])), h('span', { className: 'push closeBtn' }, icon('x'))),
        h('div', { className: 'scroll' }, scene.adv ? h('div', { className: 'acc' }, PARTS.map(([id, glyph, name, body]) => h('section', { key: id, className: scene.part === id ? 'on' : '' }, h('button', { type: 'button', className: 'accH', 'data-i': 's-' + id }, icon(glyph), h('b', null, name), h('span', { className: 'sum' }), icon('down', 'chev')), scene.part === id ? body() : null))) : kaby()),
        h('div', { className: 'advBar' }, h('button', { type: 'button', className: 'advBox', 'data-i': 'adv', role: 'switch', 'aria-checked': scene.adv }, h('i', null), say(['Avancé', 'Advanced']))),
        scene.confirm ? h('div', { className: 'confirm' }, h('button', { type: 'button', className: 'primary', 'data-i': 'confirm' }, icon('check'), say(['Confirmer', 'Confirm']) + ' · Claude Opus 5.6 · ' + levelName)) : null)
      return h(React.Fragment, null,
        h('div', { className: 'hStage', ref: stage, 'data-kb': 'model-seat-help-stage' },
          h('div', { className: 'hMini', inert: 'true', 'aria-hidden': true, style: { height: fit.tall, transform: 'translateX(-50%) scale(' + fit.k + ')' } }, mini),
          spot === null ? null : h('div', { className: 'hCur', 'aria-hidden': true, style: { transform: 'translate(' + spot.x + 'px,' + spot.y + 'px)' } }, done > 0 && aim === done - 1 ? h('i', { key: done, className: 'hit' }) : null, h('svg', { viewBox: '0 0 24 24' }, h('path', { d: 'M5 3l14 8.5-6.2 1.3L9.5 19z' }))),
          h('button', { type: 'button', className: 'hBig' + (plays ? '' : ' show'), tabIndex: -1, 'aria-hidden': true, onClick: toggle }, h('span', null, icon(again === 'again' ? 'again' : 'play')))),
        h('p', { className: 'hSay', 'aria-live': 'polite', 'data-kb': 'model-seat-help-says' }, say(KB_SEAT_HELP[part][1])),
        h('div', { className: 'hBar' }, h('button', { type: 'button', className: 'hBtn', 'data-kb': 'model-seat-help-play', 'aria-label': words[again], title: words[again], onClick: toggle }, icon(again)),
          h('div', { className: 'hChap', role: 'group', 'aria-label': say(['Parties de l’aide', 'Parts of the help']) }, KB_SEAT_HELP.map((p, i) => h('button', { type: 'button', key: i, style: { flex: p[2] }, title: say(p[0]), 'aria-label': say(p[0]), 'aria-current': i === part || undefined, onClick: () => { setT(plan.starts[i]); setPlays(true) } },
            h('i', { style: { width: Math.max(0, Math.min(1, (t - plan.starts[i]) / p[2])) * 100 + '%' } })))),
          h('span', { className: 'dim hT' }, clock(t) + ' / ' + clock(plan.length))),
        moreHelp ? h('div', { className: 'hEnd' }, h('button', { type: 'button', className: 'alink', 'data-kb': 'model-seat-how-auto', onClick: moreHelp }, say(['Ouvrir la page d’aide', 'Open the help page']))) : null)
    }

