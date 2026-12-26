    // ── New chat: the slider of what can be made, and the Cloud Computer line
    // Their own dock entry, BEFORE the team's starters (order 25 < 30): the starters are not touched. Shown on a blank chat
    // only, like them, and gone with the first exchange. A template prefills the composer; it never sends. On the hero the
    // block is drawn UNDER the composer: the dock and the composer bar are `display:contents` wrappers of one flex column, so
    // CSS `order` on our own element moves it (no engine patch). It listens: the dock entry receives the composer's draft
    // (`p.input.draft`) and lights the template the text sounds like. One colour on the page: the theme's accent.
    const kbNcBootIds = () => { try { return (((window.__DSH_BOOT__ || {}).entries) || []).map((e) => (e !== null && e !== undefined ? e.id : '')) } catch (e) { return [] } }
    // The catalogue of examples, asked of the host once per page load (the last good answer is kept). If the first read fails (404/500/network), the next type choice retries once without polling or looping.
    // The host answers from its disk copy, else from the text shipped with the plugin: this never waits on the network.
    let kbNcCatData = null
    let kbNcCatLoad = null
    const kbNcCatFetch = (again) => {
      if (kbNcCatData !== null && again !== true) return Promise.resolve(kbNcCatData)
      if (kbNcCatLoad !== null) return kbNcCatLoad
      let req
      try { req = Promise.resolve(fetch('/kybernos/templates-catalogue', { cache: 'no-store', credentials: 'same-origin' })) } catch (e) { return Promise.resolve(null) }
      kbNcCatLoad = req
        .then((r) => (r !== null && r !== undefined && r.ok === true ? r.json() : null))
        .then((j) => { const c = kbNcCat(j); if (c !== null) kbNcCatData = c; kbNcCatLoad = null; return kbNcCatData })
        .catch(() => { kbNcCatLoad = null; return kbNcCatData })
      return kbNcCatLoad
    }
    const useNcCatalogue = (chosen) => {
      const pair = React.useState(kbNcCatData)
      const aliveRef = React.useRef(true)
      const lastRef = React.useRef(undefined)
      React.useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false } }, [])
      React.useEffect(() => {
        const prev = lastRef.current
        lastRef.current = chosen
        if (pair[0] === null && kbNcCatData !== null) { pair[1](kbNcCatData); return undefined }
        const picked = chosen !== null && chosen !== prev
        // Read on mount; after a failed read, again at the next pick. A copy in which the host said a card picture of the picked type is not on this machine
        // is read again too: the picture may have arrived since (the host's first load runs after a start).
        const wanted = pair[0] === null ? prev === undefined || picked
          : picked && pair[0].templates.some((e) => e.type === chosen && e.image !== undefined && e.image !== null && e.image.ready === false)
        if (!wanted) return undefined
        kbNcCatFetch(pair[0] !== null).then((c) => { if (aliveRef.current === true && c !== null) pair[1](c) })
        return undefined
      }, [chosen, pair[0]])
      return pair[0]
    }
    // The kits the Apps page can start from (the same door as its own « Start from a template »). Asked only when the App type is lit; null until it answers.
    const useNcKits = (wanted) => {
      const pair = React.useState(null)
      const again = React.useState(0)
      React.useEffect(() => {
        if (wanted !== true) return undefined
        let alive = true
        let seam = null
        try { seam = window.__KB_TEMPLATES__ } catch (e) { seam = null }
        if (seam !== null && seam !== undefined && typeof seam.list === 'function') {
          Promise.resolve().then(() => seam.list()).then((l) => { if (alive === true) pair[1](kbNcKits(l)) }).catch(() => { /* the kit examples stay hidden */ })
        }
        return () => { alive = false }
      }, [wanted, again[0]])
      return [pair[0], () => again[1]((n) => n + 1)]
    }
    /** Opens the Apps page on the app that was just made (the page reads its last choice from storage when it mounts). */
    const kbNcOpenApp = (appId) => {
      try { if (typeof appId === 'string' && appId !== '') window.localStorage.setItem(KB_NC_DB_SEL, JSON.stringify({ db: appId, object: '' })) } catch (e) { /* no storage: the page opens on its own choice */ }
      try { if (typeof window.__KB_OPEN__ === 'function') window.__KB_OPEN__({ view: 'tables' }) } catch (e) { /* no page to open */ }
    }
    const kbNcPlay = () => h('span', { className: 'kb8-sh-play', 'aria-hidden': 'true' }, h('span', null, h('svg', { viewBox: '0 0 24 24' }, h('path', { d: 'M7 4.5v15l13-7.5z' }))))
    /** The player of an audio example: the wave (the slices of loudness the catalogue carries, nothing is decoded here), a Play button and the time. The sound is asked of the host at the
     *  first Play only; a click on the wave starts it from there, and the arrows move it by 5 seconds. `onState('playing' | 'failed')` tells the dialog. */
    const KbNcWave = (wp) => {
      const a = wp.audio
      const startedPair = React.useState(false)
      const playingPair = React.useState(false)
      const posPair = React.useState(0)
      const durPair = React.useState(a.seconds)
      const elRef = React.useRef(null)
      const fromRef = React.useRef(0)
      const dur = durPair[0] > 0 && Number.isFinite(durPair[0]) ? durPair[0] : a.seconds
      const frac = Math.max(0, Math.min(1, posPair[0] / dur))
      const upto = Math.round(frac * a.peaks.length)
      const fmt = (x) => Math.floor(x / 60) + ':' + String(Math.floor(x % 60)).padStart(2, '0')
      React.useEffect(() => {
        if (playingPair[0] !== true) return undefined
        let raf = 0
        const tick = () => { const el = elRef.current; if (el !== null) posPair[1](el.currentTime); raf = window.requestAnimationFrame(tick) }
        raf = window.requestAnimationFrame(tick)
        return () => window.cancelAnimationFrame(raf)
      }, [playingPair[0]])
      const begin = (at) => { fromRef.current = at; posPair[1](at); startedPair[1](true); playingPair[1](true); if (typeof wp.onState === 'function') wp.onState('playing') }
      const seek = (f) => {
        const at = Math.max(0, Math.min(1, f)) * dur
        if (startedPair[0] !== true) { begin(at); return }
        const el = elRef.current
        if (el !== null) { el.currentTime = at; posPair[1](at) }
      }
      const toggle = () => {
        if (startedPair[0] !== true) { begin(0); return }
        const el = elRef.current
        if (el === null) return
        if (el.paused) { const pr = el.play(); if (pr !== undefined && typeof pr.catch === 'function') pr.catch(() => {}) } else el.pause()
      }
      const fromEvent = (ev) => { const r = ev.currentTarget.getBoundingClientRect(); return r.width > 0 ? (ev.clientX - r.left) / r.width : 0 }
      const onDown = (ev) => { try { ev.currentTarget.setPointerCapture(ev.pointerId) } catch (x) { /* no capture: the move still follows while over the wave */ } seek(fromEvent(ev)) }
      const onMove = (ev) => { if (ev.buttons === 1) seek(fromEvent(ev)) }
      const onKey = (ev) => {
        if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight' && ev.key !== 'Home') return
        ev.preventDefault()
        seek((ev.key === 'Home' ? 0 : posPair[0] + (ev.key === 'ArrowLeft' ? -5 : 5)) / dur)
      }
      const playing = playingPair[0] === true
      return h('div', { className: 'kb8-sh-wave' + (playing ? ' on' : ''), style: { '--kb-wh': String(typeof a.hue === 'number' ? a.hue : 215) }, 'data-kb': 'newchat-example-wave' },
        h('div', { className: 'kb8-sh-wbars', role: 'slider', tabIndex: 0, 'aria-label': wp.e.name, 'aria-valuemin': 0, 'aria-valuemax': Math.round(dur), 'aria-valuenow': Math.round(posPair[0]), 'aria-valuetext': fmt(posPair[0]) + ' / ' + fmt(dur), onPointerDown: onDown, onPointerMove: onMove, onKeyDown: onKey },
          a.peaks.map((pk, i) => h('span', { key: i, className: i < upto ? 'on' : '', style: { height: Math.max(7, pk) + '%' } }))),
        h('div', { className: 'kb8-sh-wbar' },
          h('button', { type: 'button', className: 'kb8-sh-wbtn', 'aria-label': kbt(playing ? 'kbnc.sh.pause' : 'kbnc.sh.play'), 'data-kb': 'newchat-example-play', onClick: toggle },
            h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, playing ? h('path', { d: 'M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z' }) : h('path', { d: 'M7 4.5v15l13-7.5z' }))),
          h('span', { className: 'kb8-sh-wtime', 'data-kb': 'newchat-example-time' }, fmt(posPair[0]) + ' / ' + fmt(dur))),
        startedPair[0] === true ? h('audio', {
          ref: elRef, src: wp.src, autoPlay: true, preload: 'auto', 'data-kb': 'newchat-example-audio',
          onLoadedMetadata: (ev) => { const el = ev.currentTarget; if (Number.isFinite(el.duration) && el.duration > 0) durPair[1](el.duration); if (fromRef.current > 0) el.currentTime = fromRef.current },
          onPlay: () => playingPair[1](true), onPause: () => playingPair[1](false),
          onEnded: () => { playingPair[1](false); posPair[1](0); startedPair[1](false); fromRef.current = 0 },
          onError: () => { playingPair[1](false); startedPair[1](false); if (typeof wp.onState === 'function') wp.onState('failed') } }) : null)
    }
    const kbNcTile = (type) => h('span', { className: 'kb8-sl-stage kb8-sh-tile', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: '<svg viewBox="0 0 64 44" aria-hidden="true">' + (KB_NC_ART[type] === undefined ? KB_NC_ART.file : KB_NC_ART[type]) + '</svg>' } })
    /** An example's picture, from the host's disk copy. A card asks only for a picture the host already has; the dialog asks for the larger one (the host fetches it once) and falls
     *  back to the card's. Where there is none (not loaded yet, the server silent) it is the type's own tile, so a card is never empty. */
    const KbNcPic = (pp) => {
      const e = pp.e
      const big = pp.big === true
      const failPair = React.useState(0)
      const im = kbNcObj(e.image)
      const urls = (big ? [kbNcPicUrl(e, true), kbNcPicUrl(e, false)] : [kbNcPicUrl(e, false)]).filter((u, i, a) => u !== '' && a.indexOf(u) === i)
      const usable = big || (im !== null && im.ready === true) ? urls : []
      const url = usable[failPair[0]]
      if (url === undefined) return kbNcTile(e.type)
      return h('img', { src: url, alt: big && im !== null && typeof im.alt === 'string' ? im.alt : '', width: im !== null && Number.isInteger(im.width) ? im.width : 720, height: im !== null && Number.isInteger(im.height) ? im.height : 450, decoding: 'async', loading: big ? 'eager' : 'lazy', onError: () => failPair[1]((n) => n + 1) })
    }
    /** The shelf: the types, all in view (the lit one larger, the others quiet), and under them the examples of the lit type. Pure view: the page decides what a click does. */
    const KbNcShelf = (sp) => {
      const groups = sp.groups
      const chosen = sp.chosen
      const list = chosen === null ? [] : kbNcExamples(sp.cat, chosen, sp.kits)
      const info = chosen === null || sp.cat === null ? undefined : (sp.cat.types || []).filter((t) => t.id === chosen)[0]
      // Batch 5 (owner, 2026-12-08): one row of the first seven types and « More »; « More » shows them all (and « Less » folds them back). A lit type beyond the row stays shown.
      const [all, setAll] = React.useState(false)
      const total = groups.reduce((n, g) => n + g.templates.length, 0)
      const ROW = 7
      const folds = total > ROW + 1 && !all
      const order = [].concat(...groups.map((g) => g.templates.map((t) => t.id)))
      const extra = (id) => folds && order.indexOf(id) >= ROW && id !== chosen
      return h('div', { className: 'kb8-sh', 'data-kb': 'newchat-shelf' },
        h('div', { className: 'kb8-sh-types' + (chosen !== null ? ' has-sel' : '') + (folds ? ' is-folded' : ''), role: 'group', 'aria-label': kbt('kbnc.sl.label'), 'data-kb': 'newchat-visuals', style: { '--kb-cols': folds ? ROW + 1 : kbNcCols(total + (total > ROW + 1 ? 1 : 0)) } },
          groups.map((g) => h('div', { key: g.id, className: 'kb8-sl-group', 'data-group': g.id, role: 'group', 'aria-label': kbt('kbnc.g.' + g.id) },
            h('div', { className: 'kb8-sl-cards' }, g.templates.map((t) =>
              extra(t.id) ? null : h('button', { type: 'button', key: t.id, className: 'kb8-sl-card' + (sp.match === t.id ? ' is-match' : '') + (chosen === t.id ? ' is-on' : '') + (t.off === true ? ' is-off' : ''), 'aria-pressed': chosen === t.id ? 'true' : 'false', 'data-kb': 'newchat-visual', 'data-id': t.id, onClick: () => sp.onPick(t.id) },
                h('span', { className: 'kb8-sl-stage', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: '<svg viewBox="0 0 64 44" aria-hidden="true">' + KB_NC_ART[t.id] + '</svg>' } }),
                t.off === true ? h('span', { className: 'kb8-sl-tag' }, kbt('kbnc.sl.off')) : null,
                h('span', { className: 'kb8-sl-label' }, kbt('kbnc.t.' + t.id))))))),
          total > ROW + 1 ? h('button', { type: 'button', className: 'kb8-sl-card kb8-sl-more', 'aria-expanded': all ? 'true' : 'false', 'data-kb': 'newchat-more', onClick: () => setAll(!all) },
            h('span', { className: 'kb8-sl-stage', 'aria-hidden': 'true' }, h('span', { className: 'kb8-sl-moreg' }, all ? '−' : '+' + (total - ROW))),
            h('span', { className: 'kb8-sl-label' }, kbt(all ? 'kbnc.sl.less' : 'kbnc.sl.more'))) : null),
        list.length === 0 ? null : h('section', { className: 'kb8-sh-sec', 'data-kb': 'newchat-examples', 'aria-label': kbt('kbnc.sh.head') },
          h('div', { className: 'kb8-sh-h' }, h('h2', null, kbt('kbnc.sh.head')), info !== undefined && typeof info.blurb === 'string' && info.blurb !== '' ? h('span', null, info.blurb) : null),
          h('div', { className: 'kb8-sh-grid' }, list.map((e, i) => e.kind === 'prompt'
            ? h('button', { type: 'button', key: e.id, className: 'kb8-sh-card', style: { '--i': i }, 'data-kb': 'newchat-example', 'data-id': e.id, 'data-kind': 'prompt', onClick: () => sp.onUse(e) },
              h('span', { className: 'kb8-sh-thumb kb8-sh-ptext' },
                h('span', { className: 'kb8-sh-phead' },
                  h('span', { className: 'kb8-sh-ico', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: '<svg viewBox="0 0 24 24" aria-hidden="true">' + kbNcGlyph(e) + '</svg>' } }),
                  h('span', { className: 'kb8-sh-ptag' }, e.name)),
                h('span', { className: 'kb8-sh-sum' }, e.line)),
              h('span', { className: 'kb8-sh-prev', 'aria-hidden': 'true' }, kbt('kbnc.sh.useprompt')))
            : h('button', { type: 'button', key: e.id, className: 'kb8-sh-card', style: { '--i': i }, 'data-kb': 'newchat-example', 'data-id': e.id, onClick: (ev) => sp.onOpen(e.id, ev.currentTarget) },
              h('span', { className: 'kb8-sh-thumb' }, h(KbNcPic, { key: e.id, e }), e.type === 'video' || kbNcObj(e.video) !== null || kbNcAudio(e) !== null ? kbNcPlay() : null),
              h('span', { className: 'kb8-sh-prev', 'aria-hidden': 'true' }, kbt('kbnc.sh.preview')),
              h('span', { className: 'kb8-sh-name' }, h('span', null, e.name)),
              h('span', { className: 'kb8-sh-line' }, e.line))))))
    }
    /** The dialog of one example: its picture (an App also shows how its tables are linked), the request it starts from, and what to do with it. In the document body, so no
     *  transformed ancestor of the page re-anchors it. Escape and the scrim close it; Tab stays inside; the focus goes back to the card. */
    const KbNcDialog = (dp) => {
      const e = dp.e
      const closeRef = React.useRef(null)
      const aliveRef = React.useRef(true)
      const tabPair = React.useState('result')
      const stPair = React.useState({ phase: 'idle', appId: '', msg: '' })
      const playPair = React.useState('idle')   // a sample clip: 'idle' (its first frame), 'playing', 'failed'
      const vidRef = React.useRef(null)
      const tab = tabPair[0]
      const st = stPair[0]
      React.useEffect(() => {
        aliveRef.current = true
        if (closeRef.current !== null) closeRef.current.focus()
        return () => { aliveRef.current = false }
      }, [])
      // Pressing Play removes the button that had the focus: the focus goes to the clip (its controls work from the keyboard), or back to Close when the clip cannot be read, so Escape keeps working.
      React.useEffect(() => {
        if (playPair[0] === 'playing' && vidRef.current !== null) vidRef.current.focus()
        else if (playPair[0] === 'failed' && closeRef.current !== null) closeRef.current.focus()
      }, [playPair[0]])
      const kit = typeof e.kit === 'string' && dp.kits !== null && dp.kits !== undefined ? dp.kits[e.kit] : undefined
      const withKit = kit !== undefined && e.kind === 'template'
      const isApp = Array.isArray(e.tables) && e.tables.length > 0
      const map = isApp && tab === 'structure' ? kbNcStructure(e) : null
      const have = withKit && (kit.have === true || st.phase === 'done')
      const addKit = () => {
        if (st.phase === 'busy') return
        stPair[1]({ phase: 'busy', appId: '', msg: '' })
        let seam = null
        try { seam = window.__KB_TEMPLATES__ } catch (x) { seam = null }
        Promise.resolve().then(() => (seam !== null && seam !== undefined && typeof seam.add === 'function' ? seam.add(kit.id, { sample: true, kit: true }) : { ok: false })).catch(() => ({ ok: false })).then((r) => {
          if (aliveRef.current !== true) return
          if (r !== null && r !== undefined && r.ok === true) { stPair[1]({ phase: 'done', appId: typeof r.appId === 'string' ? r.appId : '', msg: '' }); dp.onAdded() }
          else stPair[1]({ phase: 'fail', appId: '', msg: r !== null && r !== undefined && typeof r.message === 'string' ? r.message : '' })
        })
      }
      const primary = () => {
        if (withKit === false) { dp.onFill(e.type, e.prompt); return }
        if (have === true) { kbNcOpenApp(st.appId !== '' ? st.appId : kit.appId); dp.onClose(); return }
        addKit()
      }
      const trap = (ev) => {
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); try { ev.nativeEvent.stopImmediatePropagation() } catch (x) { /* synthetic only */ } dp.onClose(); return }
        if (ev.key !== 'Tab') return
        const f = Array.from(ev.currentTarget.querySelectorAll('button:not([disabled]),a[href]'))
        if (f.length === 0) return
        if (ev.shiftKey === true && document.activeElement === f[0]) { ev.preventDefault(); f[f.length - 1].focus() }
        else if (ev.shiftKey !== true && document.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus() }
      }
      const inside = Array.isArray(e.inside) && e.inside.length > 0 ? e.inside : [{ t: kbt('kbnc.sh.in.format'), d: e.meta }, { t: kbt('kbnc.sh.in.change'), d: kbt('kbnc.sh.in.changed') }]
      const status = st.phase === 'busy' ? kbt('kbnc.sh.adding') : st.phase === 'done' ? kbt('kbnc.sh.added') : st.phase === 'fail' ? (st.msg !== '' ? st.msg : kbt('kbnc.sh.fail')) : (withKit && kit.have === true ? kbt('kbnc.sh.have') : '')
      const made = kbNcObj(e.made)
      const madeLine = kbNcMadeLine(made, kbt('kbnc.sh.madewith'), kbt('kbnc.sh.seed'))
      const promptMode = kbNcPromptMode(e)
      const playUrl = kbNcPlayUrl(e, typeof navigator === 'object' && navigator !== null ? navigator.userAgent : '')
      const clip = kbNcVideoUrl(e)
      const wave = kbNcAudio(e)
      const media = clip !== '' || wave !== null
      const madeEl = madeLine === '' ? null : h('span', { className: 'kb8-sh-made', title: made.model, 'data-kb': 'newchat-example-made' }, madeLine)
      const samplePrompt = media && made !== null && typeof made.prompt === 'string' ? made.prompt : ''
      const label = withKit === false ? kbt(promptMode ? 'kbnc.sh.useprompt' : 'kbnc.sh.use') : have === true ? kbt('kbnc.sh.open') : st.phase === 'busy' ? kbt('kbnc.sh.adding') : kbt('kbnc.sh.usetpl')
      const picture = map !== null
        ? h('svg', { className: 'kb8-sh-map', viewBox: '0 0 320 200', role: 'img', 'aria-label': e.name },
          map.lines.map((l, i) => h('g', { key: 'l' + i }, h('line', { x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2, className: 'ln' }), h('circle', { cx: l.x2, cy: l.y2, r: 2.4, className: 'dot' }))),
          map.boxes.map((b, i) => h('g', { key: 'b' + i }, h('rect', { x: b.x - 43, y: b.y - 14, width: 86, height: 28, rx: 7, className: 'box' }), h('text', { x: b.x, y: b.y + 3.6, textAnchor: 'middle', className: 'lbl' }, b.label))))
        : h(KbNcPic, { key: e.id + ':big', e, big: true })
      // A video example shows its first frame; Play replaces it with the clip (fetched by the host only then, once). A clip that cannot be read puts the frame back with a line saying so.
      const stage = wave !== null ? h(KbNcWave, { key: e.id + ':wave', e, audio: wave, src: kbNcAudioUrl(e), onState: (x) => playPair[1](x) }) : map === null && clip !== '' && playPair[0] === 'playing'
        ? h('video', { className: 'kb8-sh-vid', ref: vidRef, tabIndex: 0, src: clip, poster: kbNcPicUrl(e, true), controls: true, autoPlay: true, loop: true, playsInline: true, 'aria-label': e.name, 'data-kb': 'newchat-example-video', onError: () => playPair[1]('failed') })
        : h(React.Fragment, null, picture, map !== null ? null : clip !== ''
          ? h('button', { type: 'button', className: 'kb8-sh-playbtn', 'aria-label': kbt('kbnc.sh.play'), 'data-kb': 'newchat-example-play', onClick: () => playPair[1]('playing') }, kbNcPlay())
          : (e.type === 'video' ? kbNcPlay() : null))
      return kbPortalDe(h('div', { className: 'kb8-sh-layer', 'data-kb': 'newchat-example-layer' },
        h('div', { className: 'kb8-sh-scrim', onClick: dp.onClose }),
        h('div', { className: 'kb8-sh-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': e.name, 'data-kb': 'newchat-example-dialog', onKeyDown: trap },
          h('div', { className: 'kb8-sh-mhead' },
            h('button', { type: 'button', className: 'kb8-sh-back', onClick: dp.onClose }, Icon('chevronLeft', 14), kbt('kbnc.t.' + e.type)),
            h('button', { type: 'button', className: 'kb8-sh-x', ref: closeRef, 'aria-label': kbt('kbnc.sh.close'), 'data-kb': 'newchat-example-close', onClick: dp.onClose }, Icon('x', 14))),
          h('div', { className: 'kb8-sh-detail' },
            h('div', { className: 'kb8-sh-left' },
              isApp ? h('div', { className: 'kb8-sh-tabs', role: 'group', 'aria-label': kbt('kbnc.sh.tabs') }, ['result', 'structure'].map((id) =>
                h('button', { type: 'button', key: id, className: 'kb8-sh-tab' + (tab === id ? ' on' : ''), 'aria-pressed': tab === id ? 'true' : 'false', onClick: () => tabPair[1](id) }, kbt('kbnc.sh.tab.' + id)))) : null,
              h('div', { className: 'kb8-sh-big' }, stage),
              playPair[0] === 'failed' ? h('p', { className: 'kb8-sh-status bad', role: 'alert', 'data-kb': 'newchat-example-noclip' }, kbt('kbnc.sh.noclip')) : null,
              h('p', { className: 'kb8-sh-fine' }, kbt(map !== null ? 'kbnc.sh.finemap' : (isApp ? 'kbnc.sh.fineapp' : (media ? (e.type === 'audio' ? 'kbnc.sh.fineaudio' : 'kbnc.sh.finevideo') : (promptMode ? 'kbnc.sh.finemade' : 'kbnc.sh.fine')))))),
            h('div', { className: 'kb8-sh-side' },
              h('div', { className: 'kb8-sh-title' }, h('h3', null, e.name)),
              h('p', { className: 'kb8-sh-lead' }, e.line),
              h('div', { className: 'kb8-sh-req' }, h('b', null, kbt(promptMode ? 'kbnc.sh.prompt' : (withKit ? 'kbnc.sh.reqtpl' : 'kbnc.sh.req'))), h('p', null, e.prompt), promptMode ? madeEl : null),
              media && made !== null ? h('div', { className: 'kb8-sh-req', 'data-kb': 'newchat-example-sample' }, h('b', null, kbt(samplePrompt !== '' ? 'kbnc.sh.sample' : 'kbnc.sh.samplem')), samplePrompt === '' ? null : h('p', null, samplePrompt), madeEl) : null,
              h('ul', { className: 'kb8-sh-list' }, inside.map((x, i) => h('li', { key: i }, h('b', null, x.t), h('span', null, x.d)))),
              h('div', { className: 'kb8-sh-acts' },
                h('button', { type: 'button', className: 'kb8-sh-btn pri', 'data-kb': 'newchat-example-use', disabled: st.phase === 'busy', onClick: primary }, label),
                playUrl === '' ? null : h('a', { className: 'kb8-sh-btn', href: playUrl, target: '_blank', rel: 'noopener noreferrer', title: playUrl, 'data-kb': 'newchat-example-playlink' }, kbt('kbnc.sh.playgame')),
                promptMode && isApp === false ? h('button', { type: 'button', className: 'kb8-sh-btn', 'data-kb': 'newchat-example-remix', onClick: () => dp.onFill(e.type, kbNcRemixText(kbt('kbnc.sh.remixpre'), e, kbt('kbnc.sh.remixpost'))) }, kbt('kbnc.sh.remix')) : null,
                isApp ? h('button', { type: 'button', className: 'kb8-sh-btn', 'data-kb': 'newchat-example-adapt', disabled: st.phase === 'busy', onClick: () => dp.onFill(e.type, kbNcAdaptText(kbt('kbnc.sh.adaptpre'), e, kbt('kbnc.sh.adaptpost'))) }, kbt('kbnc.sh.adapt')) : null),
              status === '' ? null : h('p', { className: 'kb8-sh-status' + (st.phase === 'fail' ? ' bad' : ''), role: st.phase === 'fail' ? 'alert' : 'status' }, status),
              h('p', { className: 'kb8-sh-note' }, kbt(withKit && have !== true ? 'kbnc.sh.notekit' : 'kbnc.sh.note')))))))
    }
    /** The composer takes the focus after a card of the phone's slider was tapped: the tap asked to write, so the keyboard rises (or stays up) and the caret sits after the sentence the card put there.
     *  The engine writes the draft a moment after the tap, so there is a second look and a third. The phone layer's focus guard lets this focus through because the card carries `data-kb-keyboard`
     *  (kybernos-mobile). Never throws. */
    const kbNcGiveFocus = () => {
      const look = () => {
        try {
          const el = document.querySelector('[data-composer-input]')
          if (el === null || el === undefined || typeof el.focus !== 'function') return
          if (document.activeElement !== el) el.focus({ preventScroll: true })
          const sel = window.getSelection()
          if (sel === null || sel === undefined || typeof sel.selectAllChildren !== 'function') return
          // The caret goes after the sentence the card wrote when it is outside the field, or when it still sits at the very start (it was put there while the field was empty and the engine wrote the text after).
          // A caret the person placed inside the text is left alone.
          let atStart = false
          if (el.contains(sel.anchorNode) === true && sel.isCollapsed === true) {
            const r = document.createRange()
            r.selectNodeContents(el)
            r.setEnd(sel.anchorNode, sel.anchorOffset)
            atStart = r.toString().length === 0 && String(el.textContent || '').length > 0
          }
          if (el.contains(sel.anchorNode) !== true || atStart) { sel.selectAllChildren(el); sel.collapseToEnd() }
        } catch (e) { /* no composer: nothing to focus */ }
      }
      look()
      setTimeout(look, 90)
      setTimeout(look, 260)
    }
    /** The sheet « See all » of the phone's cards: every type this install serves, three to a row, over a scrim, in the document body (no transformed ancestor re-anchors it). A dialog for the phone layer: its Back
     *  (an Escape) closes it, and so does the scrim and the cross. The keyboard is lowered while it is open. */
    const KbNcsSheet = (sp) => {
      const closeRef = React.useRef(null)
      React.useEffect(() => {
        try { const a = document.activeElement; if (a !== null && a !== document.body && typeof a.blur === 'function') a.blur() } catch (e) { /* nothing focused */ }
        const onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); sp.onClose() } }
        document.addEventListener('keydown', onKey, true)
        return () => document.removeEventListener('keydown', onKey, true)
      }, [])
      return kbPortalDe(h('div', { className: 'kb8-ncs-layer', 'data-kb': 'ncs-layer' },
        h('div', { className: 'kb8-ncs-scrim', 'data-kb': 'ncs-scrim', onClick: sp.onClose }),
        h('div', { className: 'kb8-ncs-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': kbt('kbnc.ph.create'), 'data-kb': 'ncs-sheet' },
          h('div', { className: 'kb8-ncs-grab', 'aria-hidden': 'true' }),
          h('div', { className: 'kb8-ncs-shead' },
            h('b', null, kbt('kbnc.ph.create')),
            h('button', { type: 'button', ref: closeRef, className: 'x', 'data-kb': 'ncs-close', 'aria-label': kbt('kbnc.sh.close'), onClick: sp.onClose }, Icon('x', 22))),
          h('div', { className: 'kb8-ncs-gr kb8-ncs-shgr', role: 'group', 'aria-label': kbt('kbnc.ph.create'), 'data-kb': 'ncs-sheet-grid' }, sp.ids.map(sp.card)))))
    }
    const KbNewChatCards = (props) => {
      const p = (props !== null && props !== undefined) ? props : {}
      const sid = (typeof p.sessionId === 'string') ? p.sessionId : ''
      const useSessions = (typeof p.useSessions === 'function') ? p.useSessions : null
      // Hooks are called on every render, whatever the id: a hook called only once the id is known changes the count when it arrives (React error #300 / #310).
      const duStore = (useSessions !== null) ? useSessions((st) => {
        const x = (st !== null && st !== undefined && st.byId !== null && st.byId !== undefined) ? st.byId[sid] : null
        return (x !== null && x !== undefined && x.blank === true) ? '1' : '0'
      }) : '0'
      const duSlot = (p.session !== null && p.session !== undefined && typeof p.session === 'object' && p.session.blank === true) ? '1' : null
      const blank = (duSlot !== null) ? duSlot : duStore
      const actPair = React.useState({ verb: null, note: null })
      const act = actPair[0]
      const setAct = actPair[1]
      const cloud = useNcCloud()
      // The type the person picked: it stays lit and its chip and suggestions show under the composer, until the chip is removed or the box is emptied.
      const choPair = React.useState(null)
      const chosen = choPair[0]
      const setChosen = choPair[1]
      // The phone's cards (the slider drawn above the composer, `ncs` below): whether the sheet « See all » is open.
      const allPair = React.useState(false)
      // The examples of the lit type (the catalogue), the kits the Apps page can start from, and the example whose dialog is open: { id, from } (`from` is the card to give the focus back to).
      const cat = useNcCatalogue(chosen)
      const kitsPair = useNcKits(chosen === 'app')
      const openPair = React.useState(null)
      const open = openPair[0]
      const setOpen = openPair[1]
      const choArmed = React.useRef(false)
      // The last text the page itself put in the composer, when it holds no word of the person's: switching type replaces it (see kbNcFill).
      const ownRef = React.useRef('')
      // Kaby's chat becomes known after this renders on a page load (its bundle reads the pointer then): it says so with an event, and the cards go.
      const kabyPair = React.useState(0)
      React.useEffect(() => {
        const again = () => kabyPair[1]((n) => n + 1)
        try { window.addEventListener('kb-kyby-session', again); window.addEventListener('kb-domain-change', again) } catch (e) { return undefined }
        return () => { try { window.removeEventListener('kb-kyby-session', again); window.removeEventListener('kb-domain-change', again) } catch (e) { /* gone */ } }
      }, [])
      // The text in the composer, as the dock entry receives it: the template it sounds like is lit (never sent, never changed).
      const draft = (p.input !== null && p.input !== undefined && typeof p.input.draft === 'string') ? p.input.draft : ''
      // The chip goes when the box, once filled, is emptied (the text is the thing the chip stands for).
      React.useEffect(() => {
        if (draft.trim() !== '') choArmed.current = true
        else if (choArmed.current === true) { choArmed.current = false; setChosen(null) }
      }, [draft])
      // A new blank chat starts clean: no chip, nothing the page wrote.
      React.useEffect(() => { setChosen(null); setOpen(null); allPair[1](false); ownRef.current = ''; choArmed.current = false }, [sid])
      // Every hook is above this line: once the first message is sent the component is still mounted and must call the same hooks as before (React error #300).
      if (blank !== '1') return null
      // Kaby's own chat is not a place to start building: its strip is all that sits above the composer (the full shelf, the cloud line). It draws the phone's cards only (`ncs`, below).
      let kaby = false
      try { if (window.__KB_KYBER__ && typeof window.__KB_KYBER__.isKybySession === 'function' && window.__KB_KYBER__.isKybySession(sid) === true) kaby = true } catch (e) { /* the cards stay */ }
      const groups = kbNcChapters(kbNcBootIds(), kbDomainHome(), true)
      const offered = []
      groups.forEach((g) => g.templates.forEach((t) => offered.push(t.id)))
      const match = kbNcDetect(draft, offered)
      // Every sentence the page itself writes in the composer: a type's, an example's request, an App template's « adapt it ». Switching to another replaces it (see kbNcFill).
      const adaptPre = kbt('kbnc.sh.adaptpre')
      const adaptPost = kbt('kbnc.sh.adaptpost')
      const knownTpl = KB_NC_TEMPLATES.map((t) => kbt('kbnc.p.' + t.id))
        .concat(cat === null ? [] : cat.templates.map((e) => String(e.prompt)))
        .concat(cat === null ? [] : cat.templates.filter((e) => Array.isArray(e.tables)).map((e) => kbNcAdaptText(adaptPre, e, adaptPost)))
        .concat(cat === null ? [] : cat.templates.filter((e) => kbNcPromptMode(e)).map((e) => kbNcRemixText(kbt('kbnc.sh.remixpre'), e, kbt('kbnc.sh.remixpost'))))
      // A template or an example fills the composer and never sends. The person's own words stay (see kbNcFill).
      const fillText = (type, tpl) => {
        setChosen(type)
        try {
          const ia = (p.inputActions !== null && p.inputActions !== undefined) ? p.inputActions : null
          if (ia !== null && typeof ia.setDraft === 'function') {
            const next = kbNcFill(draft, tpl, knownTpl, ownRef.current)
            ownRef.current = next === tpl ? next : ''
            ia.setDraft(next)
          }
        } catch (e) { /* the composer stays the person's */ }
      }
      const prefill = (id) => fillText(id, kbt('kbnc.p.' + id))
      const shown = open === null || cat === null ? undefined : cat.templates.filter((e) => e.id === open.id)[0]
      const closeExample = () => {
        const from = open === null ? null : open.from
        setOpen(null)
        setTimeout(() => { try { if (from !== null && from !== undefined && document.contains(from) === true) from.focus() } catch (e) { /* the card is gone */ } }, 0)
      }
      const useExample = (type, text) => { setOpen(null); fillText(type, text) }
      const suggest = (id, i) => {
        try {
          const ia = (p.inputActions !== null && p.inputActions !== undefined) ? p.inputActions : null
          if (ia !== null && typeof ia.setDraft === 'function') {
            const tpl = kbt('kbnc.p.' + id)
            const sug = kbt('kbnc.s.' + id + '.' + i)
            const next = kbNcSuggest(draft, tpl, knownTpl, sug, [0, 1, 2].map((n) => kbt('kbnc.s.' + id + '.' + n)))
            ownRef.current = next === tpl + sug ? next : ''
            ia.setDraft(next)
          }
        } catch (e) { /* the composer stays the person's */ }
      }
      const openKyber = () => { try { if (typeof window.__KB_OPEN__ === 'function') window.__KB_OPEN__({ view: 'kyber' }) } catch (e) { /* no page to open */ } }
      // One action: the host acts on the person's own Home computer (it is never named here). « Open » gets its tab at the click
      // (a popup blocker lets only that through) and the address is put in it once the server has answered.
      const runAction = (verb) => {
        if (act.verb !== null) return
        let tab = null
        if (verb === 'open') { try { tab = window.open('', '_blank'); if (tab !== null) tab.opener = null } catch (e) { tab = null } }
        setAct({ verb, note: null })
        fetch('/kybernos-cloud/computer/' + verb, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: '{}' })
          .then((r) => r.json().catch(() => null)).catch(() => null).then((j) => {
            if (j === null || j === undefined || j.ok !== true) {
              if (tab !== null) { try { tab.close() } catch (e) { /* already gone */ } }
              setAct({ verb: null, note: kbt('kbnc.cc.err.' + kbNcRefusalKey(j)) })
              setTimeout(() => setAct((x) => (x.note === null ? x : { verb: null, note: null })), 6000)
              return
            }
            setAct({ verb: null, note: null })
            if (verb === 'open') { try { if (tab !== null && typeof j.url === 'string') tab.location.href = j.url } catch (e) { /* the tab was closed */ } return }
            kbNcCloudBurst()
          })
      }
      const ccActions = kbNcActions(cloud)
      const ccSub = cloud.kind === 'awake' || cloud.kind === 'asleep' || cloud.kind === 'other'
        ? (cloud.kind === 'awake' ? kbt('kbnc.cc.sub.awake') : (cloud.lastActive !== '' ? kbt('kbnc.cc.last') + kbFmtWhen(cloud.lastActive) : kbt('kbnc.cc.' + cloud.kind)))
        : cloud.kind === 'none' ? kbt('kbnc.cc.sub.none') : kbt('kbnc.cc.' + cloud.kind)
      const ccText = act.note !== null ? act.note : (act.verb !== null ? kbt('kbnc.cc.act.busy') : (cloud.pausedReason === 'hours' && ccActions.length === 0 ? kbt('kbnc.cc.hours') : ccSub))
      const picked = (chosen !== null && offered.indexOf(chosen) >= 0) ? chosen : null
      const chosenBlock = picked === null ? null : h('div', { className: 'kb8-nc-sel', 'data-kb': 'newchat-chosen' },
        h('span', { className: 'kb8-nc-chip' },
          h('span', { className: 'kb8-sl-stage kb8-nc-chip-art', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: '<svg viewBox="0 0 64 44" aria-hidden="true">' + KB_NC_ART[picked] + '</svg>' } }),
          kbt('kbnc.t.' + picked),
          h('button', { type: 'button', className: 'kb8-nc-chip-x', 'data-kb': 'newchat-chip-x', 'aria-label': kbt('kbnc.chip.remove') + ' ' + kbt('kbnc.t.' + picked), onClick: () => setChosen(null) }, Icon('x', 11))),
        h('span', { className: 'kb8-nc-try' }, kbt('kbnc.try')),
        [0, 1, 2].map((i) => h('button', { type: 'button', key: i, className: 'kb8-nc-sug', 'data-kb': 'newchat-suggestion', onClick: () => suggest(picked, i) }, kbt('kbnc.s.' + picked + '.' + i))))
      // The phone's cards (the owner's mock-up of 2026-11-24, list items 22 and 24): ONE slider of the shelf's own drawings over the composer, « See all » opening the sheet of every type. A tap on a card puts its
      // chip and the start of the message in the composer and keeps the keyboard up (it never sends). Drawn in every blank chat, Kaby's and the phone's Simple included; shown at the mobile breakpoint
      // (<= 700 px or landscape touch; wider screens have the shelf above), and the Theme's `newChatCards` (slider, grid or hidden: a token of `data-kb-pres`, whose CSS is the Theme's) says how.
      const ready = []
      groups.forEach((g) => g.templates.forEach((t) => { if (t.off !== true) ready.push(t.id) }))
      const simple = typeof kbSimpleMode === 'function' ? kbSimpleMode() === true : false
      const cards = kbNcPhoneCards(ready, simple, kbDomainHome())
      const hold = (ev) => { try { ev.preventDefault() } catch (e) { /* a synthetic event */ } }
      const pickPhone = (id) => { allPair[1](false); prefill(id); kbNcGiveFocus() }
      const phoneCard = (id) => h('button', { type: 'button', key: id, className: 'kb8-ncs-card' + (picked === id ? ' is-on' : ''), 'aria-pressed': picked === id ? 'true' : 'false', 'data-kb': 'ncs-card', 'data-id': id, 'data-kb-keyboard': '1', onMouseDown: hold, onClick: () => pickPhone(id) },
        h('span', { className: 'kb8-sl-stage kb8-ncs-art', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: '<svg viewBox="0 0 64 44" aria-hidden="true">' + KB_NC_ART[id] + '</svg>' } }),
        h('span', { className: 'kb8-ncs-lbl' }, kbt('kbnc.t.' + id)))
      const ncs = cards.all.length === 0 ? null : h('div', { className: 'kb8-ncs', 'data-kb': 'ncs' },
        picked !== null
          ? h('div', { className: 'kb8-ncs-pick', 'data-kb': 'ncs-pick' },
            h('span', { className: 'kb8-nc-chip', 'data-kb': 'ncs-chip' },
              h('span', { className: 'kb8-sl-stage kb8-nc-chip-art', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: '<svg viewBox="0 0 64 44" aria-hidden="true">' + KB_NC_ART[picked] + '</svg>' } }),
              kbt('kbnc.t.' + picked),
              h('button', { type: 'button', className: 'kb8-nc-chip-x', 'data-kb': 'ncs-chip-x', 'data-kb-keyboard': '1', 'aria-label': kbt('kbnc.chip.remove') + ' ' + kbt('kbnc.t.' + picked), onMouseDown: hold, onClick: () => setChosen(null) }, Icon('x', 16))),
            h('span', { className: 'kb8-ncs-try' }, kbt('kbnc.try')),
            [0, 1, 2].map((i) => h('button', { type: 'button', key: i, className: 'kb8-ncs-sug', 'data-kb': 'ncs-sug', 'data-kb-keyboard': '1', onMouseDown: hold, onClick: () => { suggest(picked, i); kbNcGiveFocus() } }, kbt('kbnc.s.' + picked + '.' + i))))
          : h(React.Fragment, null,
            h('div', { className: 'kb8-ncs-head' },
              h('button', { type: 'button', className: 'all', 'data-kb': 'ncs-all', onClick: () => allPair[1](true) }, kbt('kbnc.ph.all'))),
            h('div', { className: 'kb8-ncs-sl', role: 'group', 'aria-label': kbt('kbnc.ph.create'), 'data-kb': 'ncs-slider' }, cards.slider.map(phoneCard)),
            h('div', { className: 'kb8-ncs-gr', role: 'group', 'aria-label': kbt('kbnc.ph.create'), 'data-kb': 'ncs-grid' }, cards.slider.map(phoneCard))),
        allPair[0] === true ? h(KbNcsSheet, { ids: cards.all, card: phoneCard, onClose: () => allPair[1](false) }) : null)
      if (kaby === true) return ncs
      return h(React.Fragment, null, ncs, h('div', { className: 'kb8-nc', 'data-kb': 'newchat' },
        chosenBlock,
        groups.length === 0 ? null : h(KbNcShelf, { groups, match, chosen: picked, cat, kits: kitsPair[0], onPick: prefill, onOpen: (id, from) => setOpen({ id, from }), onUse: (e) => useExample(e.type, e.prompt) }),
        shown === undefined ? null : h(KbNcDialog, { key: shown.id, e: shown, kits: kitsPair[0], onClose: closeExample, onFill: useExample, onAdded: kitsPair[1] }),
        (cloud.kind === 'unknown' ? null
          : h('div', { className: 'kb8-nc-cloud', 'data-kb': 'newchat-cloud' },
            h('button', { type: 'button', className: 'kb8-nc-main', 'data-kb': 'newchat-cloud-open', onClick: openKyber },
              Icon('monitor', 16),
              h('span', { className: 'kb8-nc-t' }, kbNcDot(cloud.kind) === '' ? null : h('i', { className: 'kb8-nc-dot ' + kbNcDot(cloud.kind) }), kbt('kbui.cloudcomputer')),
              h('span', { className: 'kb8-nc-d', role: act.note !== null ? 'alert' : undefined, title: ccText }, ccText)),
            (ccActions.length > 0 ? h('span', { className: 'kb8-nc-acts' }, ccActions.map((verb) =>
              h('button', { type: 'button', key: verb, className: 'kb8-nc-act' + (verb === 'suspend' ? ' ghost' : ''), 'data-kb': 'newchat-cloud-' + verb, disabled: act.verb !== null, onClick: () => runAction(verb) }, kbt('kbnc.cc.act.' + verb)))) : null)))))
    }
    ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register(
      { name: 'conversation.input.dock', id: 'kybernos-newchat', order: 25 }, KbNewChatCards)), 'kybers: new chat cards');
    // The little motion of a drawing plays when its card is hovered, focused, or lit by what the person types. The Creations page's type
    // tiles (and the rows of its « Customize » panel) wear the same drawings, so they play it too (hovered, or selected).
    const kbNcHot = ':is(.kb8-sl-card,.kb-type,.kb-typepanel-row):is(:hover,:focus-visible,.is-match,.is-on,.kb-type-sel)'
    ctx.effect(() => styles.insert(`
/* The new chat: a slider of what can be made, under the composer, and the Cloud Computer line. Tokens only: the one accent is the theme's. */
body{--kb8-acc:var(--dsw-alias-brand-primary)}
html[data-kb-acc="engine"] body{--kb8-acc:var(--dsw-alias-state-business-primary)}
.kb8-nc{order:2;display:flex;flex-direction:column;align-items:stretch;gap:12px;padding:18px 16px 10px;container-type:inline-size;container-name:kbnc}
/* The phone's cards (the owner's mock-up of 2026-11-24, list items 22 and 24): ONE slider of the shelf's drawings over the composer, « See all » opening a sheet. Drawn in every blank chat, shown at the mobile
   breakpoint (<= 700 px or landscape touch; the shelf above is the wider screens'); the Theme's \`newChatCards\` (slider, grid, hidden) is a token of \`data-kb-pres\` that its own sheet reads. The page's old row
   of types (the tall slider of the phone layer) and its chip block give way to these on a phone. */
.kb8-ncs,.kb8-ncs-layer{display:none}
@media (max-width: 700px), (max-height: 500px) and (pointer: coarse){
.kb8-ncs{display:block;min-width:0;padding:0 0 4px}
[data-kb="newchat-visuals"],.kb8-nc>.kb8-nc-sel{display:none !important}
html body [class*="scrollBody"]:has(.kb8-ncs){justify-content:flex-end !important;justify-content:safe flex-end !important}
.kb8-ncs-head{display:flex;align-items:center;justify-content:flex-end;height:44px;padding:0 12px 0 16px}
.kb8-ncs-head .all{display:inline-flex;align-items:center;min-height:44px;padding:0 4px 0 12px;border:0;border-radius:8px;background:none;font:inherit;font-size:16px;color:var(--dsw-alias-label-primary);text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.kb8-ncs-head .all:focus-visible{outline:2px solid var(--kb8-acc);outline-offset:2px}
.kb8-ncs-sl{display:flex;gap:10px;padding:0 16px 2px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding-left:16px;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 34px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 34px),transparent)}
.kb8-ncs-sl::-webkit-scrollbar{display:none}
.kb8-ncs-gr{display:none}
.kb8-ncs-card{flex:none;width:112px;height:104px;display:flex;flex-direction:column;align-items:stretch;padding:0;border:0;border-radius:18px;corner-shape:round;overflow:hidden;background:var(--kbmob-card,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary);font:inherit;text-align:center;scroll-snap-align:start;cursor:pointer}
.kb8-ncs-card:focus-visible{outline:2px solid var(--kb8-acc);outline-offset:2px}
.kb8-ncs-card.is-on{box-shadow:0 0 0 1.5px var(--dsw-alias-label-primary)}
.kb8-ncs-card .kb8-ncs-art{flex:none;width:100%;height:62px}
.kb8-ncs-card .kb8-ncs-art svg{width:62px;height:43px}
.kb8-ncs-lbl{flex:1;display:flex;align-items:center;justify-content:center;max-width:100%;padding:0 4px;font-size:var(--kbmob-t-min,13px);font-weight:400;line-height:1.15;overflow-wrap:break-word}
.kb8-ncs-pick{display:flex;align-items:center;gap:8px;min-height:52px;padding:0 16px;overflow-x:auto;scrollbar-width:none}
.kb8-ncs-pick::-webkit-scrollbar{display:none}
.kb8-ncs-pick .kb8-nc-chip{flex:none;height:36px;padding:0 0 0 7px;font-size:var(--kbmob-t-min,13px);font-weight:600;color:var(--dsw-alias-label-primary)}
.kb8-ncs-pick .kb8-nc-chip-x{width:44px;height:44px;margin:-4px 0 -4px -6px;border-radius:50%}
.kb8-ncs-try{flex:none;font-size:var(--kbmob-t-min,13px);font-weight:600;color:var(--dsw-alias-label-secondary)}
.kb8-ncs-sug{flex:none;height:44px;padding:0 16px;border-radius:22px;border:1px solid var(--dsw-alias-border-l2);background:transparent;font:inherit;font-size:var(--kbmob-t-min,13px);color:var(--dsw-alias-label-primary);white-space:nowrap;cursor:pointer}
.kb8-ncs-layer{display:block;position:fixed;inset:0;z-index:60}
.kb8-ncs-scrim{position:absolute;inset:0;background:rgba(0,0,0,.55)}
.kb8-ncs-sheet{box-sizing:border-box;position:absolute;left:0;right:0;bottom:0;max-height:min(690px,88dvh);display:flex;flex-direction:column;padding:10px 16px calc(16px + env(safe-area-inset-bottom,0px));background:var(--dsw-alias-bg-layer-1);border-radius:22px 22px 0 0;box-shadow:0 -6px 30px rgba(0,0,0,.4);color:var(--dsw-alias-label-primary)}
.kb8-ncs-grab{width:44px;height:5px;margin:0 auto 12px;border-radius:3px;background:var(--dsw-alias-border-l2)}
.kb8-ncs-shead{display:flex;align-items:center;justify-content:space-between;padding:0 0 6px 2px}
.kb8-ncs-shead b{font-size:18px;font-weight:600}
.kb8-ncs-shead .x{display:grid;place-items:center;width:44px;height:44px;border:0;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kb8-ncs-shgr{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;overflow-y:auto}
.kb8-ncs-shgr .kb8-ncs-card{width:auto}
.kb8-ncs-shgr .kb8-ncs-art{height:64px}
.kb8-ncs-shgr .kb8-ncs-art svg{width:68px;height:47px}
}
.kb8-sl-card{position:relative;flex:none;width:120px;height:140px;display:flex;flex-direction:column;padding:0;border:0;border-radius:var(--dsw-radius-lg,16px);background:var(--dsw-alias-bg-layer-1);box-shadow:0 0 0 1px var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;font-weight:550;text-align:center;overflow:hidden;cursor:pointer;transition:box-shadow .25s,transform .25s cubic-bezier(.16,1,.3,1),color .2s}
.kb8-sl-card:hover,.kb8-sl-card:focus-visible{color:var(--dsw-alias-label-primary);transform:translateY(-3px);box-shadow:0 0 0 1px var(--dsw-alias-border-l2),0 12px 28px -14px rgba(0,0,0,.35)}
.kb8-sl-card:focus-visible{outline:2px solid var(--kb8-acc);outline-offset:2px}
.kb8-sl-card.is-match{color:var(--dsw-alias-label-primary);box-shadow:0 0 0 1.5px color-mix(in srgb,var(--kb8-acc) 70%,var(--dsw-alias-border-l2)),0 0 0 6px color-mix(in srgb,var(--kb8-acc) 10%,transparent)}
.kb8-sl-card.is-on{color:var(--dsw-alias-label-primary);transform:translateY(-3px);box-shadow:0 0 0 1.5px var(--dsw-alias-label-primary),0 12px 28px -14px rgba(0,0,0,.35)}
.kb8-sl-group{flex:none;max-width:100%}
.kb8-sl-cards{display:flex;gap:10px}
/* The shelf: every type in view; once one is lit the others go quiet (smaller, dimmed, awake on hover), and under them its examples, each with a picture. */
.kb8-sh{display:flex;flex-direction:column;gap:26px;min-width:0}
/* The page's scroller centres the hero; once the examples make the content taller than the window, plain centring pushes the top (title, composer, types) above the
   viewport where no scroll can reach it (measured: -684 px). « safe center » keeps the centring while it fits and starts at the top when it does not; !important because DSH's own hero rule is more specific. */
[class*="scrollBody"]:has([data-kb="newchat-shelf"]){justify-content:safe center !important}
/* One even grid, whatever the chapters: every card in a cell of the same width, the same gap everywhere, at most --kb-cols to a row (the chapters wrapped on their own and
   gave 4 + 2 + 4). The chapter boxes stay in the page for assistive tools but draw nothing. */
/* The card shrinks with the room: --kb-cols cells share the page's width (the cell never goes under 80 px nor over 112 px), the card is a cell less a 10 px gap, and its picture and
   height follow the card's width. Under 80 px per cell the grid drops to fewer columns by itself (auto-fit); the quiet cards never get narrower than their label (70 px). */
.kb8-sh-types{--kb-cell:clamp(80px,calc((100cqw - 32px) / var(--kb-cols,8)),112px);--kb-w:calc(var(--kb-cell) - 10px);display:grid;grid-template-columns:repeat(auto-fit,var(--kb-cell));gap:12px 0;justify-content:center;align-items:center;width:100%;max-width:calc(var(--kb-cols,8) * var(--kb-cell));margin:0 auto}
.kb8-sh-types .kb8-sl-group,.kb8-sh-types .kb8-sl-cards{display:contents}
/* Batch 5: smaller tiles on a wide screen (one row of seven and « More »), the « More » tile itself quieter. */
@container kbnc (min-width:481px){.kb8-sh-types{--kb-cell:clamp(76px,calc((100cqw - 32px) / var(--kb-cols,8)),96px)}}
.kb8-sl-more .kb8-sl-moreg{display:grid;place-items:center;width:100%;height:100%;font-size:18px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kb8-sh-types .kb8-sl-card{justify-self:center;width:var(--kb-w);height:calc(var(--kb-w) * 1.17);font-size:12px}
.kb8-sh-types .kb8-sl-stage{height:calc(var(--kb-w) * .72)}
.kb8-sh-types .kb8-sl-stage svg{width:calc(var(--kb-w) * .77);height:calc(var(--kb-w) * .53)}
.kb8-sh-types .kb8-sl-label{padding:0 3px}
@container kbnc (max-width:820px){.kb8-sh-types .kb8-sl-card{font-size:11px}.kb8-sh-types.has-sel .kb8-sl-card.is-on{font-size:12px}}
/* A phone: four 70 px cards to a row. A label must fit on one line without breaking a word (Documen-t, Spreadsh-eet at 11px), and the « Not enabled » tag, wider than the card,
   takes the card's width instead of sticking out on the left. (Three cards to a row would let the labels keep their size: an owner's choice.) */
@container kbnc (max-width:480px){.kb8-sh-types .kb8-sl-card{font-size:9.5px}.kb8-sh-types .kb8-sl-card .kb8-sl-label{padding:0;letter-spacing:-.2px}.kb8-sh-types .kb8-sl-card .kb8-sl-tag{left:2px;right:2px;top:4px;padding:0 1px;letter-spacing:-.2px;font-size:9px;line-height:14px;text-align:center;overflow:hidden;text-overflow:ellipsis}}
/* A type this install cannot make yet: shown, a little quieter, with a small tag. */
.kb8-sl-card.is-off:not(.is-on):not(:hover):not(:focus-visible){color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.kb8-sl-tag{position:absolute;top:6px;right:6px;z-index:1;padding:1px 7px;border-radius:999px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-layer-1));box-shadow:0 0 0 1px var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:550;line-height:16px;white-space:nowrap;pointer-events:none}
.kb8-sh-types.has-sel .kb8-sl-card:not(.is-on) .kb8-sl-tag{display:none}
.kb8-sh-types .kb8-sl-card{transition:width .45s cubic-bezier(.16,1,.3,1),height .45s cubic-bezier(.16,1,.3,1),opacity .35s,filter .35s,box-shadow .25s,transform .25s cubic-bezier(.16,1,.3,1),color .2s}
.kb8-sh-types .kb8-sl-stage{transition:height .45s cubic-bezier(.16,1,.3,1)}
.kb8-sh-types .kb8-sl-stage svg{transition:width .45s cubic-bezier(.16,1,.3,1),height .45s cubic-bezier(.16,1,.3,1),transform .45s cubic-bezier(.16,1,.3,1)}
.kb8-sh-types.has-sel .kb8-sl-card:not(.is-on){width:max(calc(var(--kb-w) * .78),70px);height:max(calc(var(--kb-w) * .92),82px);opacity:.5;filter:saturate(.45);font-size:11px}
.kb8-sh-types.has-sel .kb8-sl-card:not(.is-on) .kb8-sl-label{padding:0 2px;overflow-wrap:normal}
.kb8-sh-types.has-sel .kb8-sl-card:not(.is-on) .kb8-sl-stage{height:calc(var(--kb-w) * .58)}
.kb8-sh-types.has-sel .kb8-sl-card:not(.is-on) .kb8-sl-stage svg{width:calc(var(--kb-w) * .58);height:calc(var(--kb-w) * .4)}
.kb8-sh-types.has-sel .kb8-sl-card:not(.is-on):hover,.kb8-sh-types.has-sel .kb8-sl-card:not(.is-on):focus-visible,.kb8-sh-types.has-sel .kb8-sl-card:not(.is-on).is-match{opacity:.95;filter:none}
.kb8-sh-types.has-sel .kb8-sl-card.is-on{width:calc(var(--kb-w) * 1.08);height:calc(var(--kb-w) * 1.24);font-size:13px;font-weight:650}
.kb8-sh-types.has-sel .kb8-sl-card.is-on .kb8-sl-stage{height:calc(var(--kb-w) * .9)}
.kb8-sh-types.has-sel .kb8-sl-card.is-on .kb8-sl-stage svg{width:calc(var(--kb-w) * .84);height:calc(var(--kb-w) * .58)}
.kb8-sh-sec{display:flex;flex-direction:column;gap:14px;min-width:0}
.kb8-sh-h{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 12px}
.kb8-sh-h h2{margin:0;font-size:18px;font-weight:700;letter-spacing:-.01em;color:var(--dsw-alias-label-primary)}
.kb8-sh-h span{font-size:13px;color:var(--dsw-alias-label-secondary)}
.kb8-sh-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:18px}
/* Only the picture is rounded and clipped; the name, the tag and the line sit free under it (a clipped card cut the first letter of the name). */
.kb8-sh-card{position:relative;display:flex;flex-direction:column;gap:8px;min-width:0;padding:0 0 2px;border:0;border-radius:14px;background:none;font:inherit;color:inherit;text-align:start;cursor:pointer;animation:kb8-sh-in .5s cubic-bezier(.16,1,.3,1) both;animation-delay:calc(var(--i,0)*35ms)}
.kb8-sh-card:focus-visible{outline:2px solid var(--kb8-acc);outline-offset:3px}
@keyframes kb8-sh-in{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}
.kb8-sh-thumb{position:relative;display:block;aspect-ratio:16/10;border-radius:14px;overflow:hidden;background:var(--dsw-alias-bg-layer-1);box-shadow:0 0 0 1px var(--dsw-alias-border-l2);transition:transform .25s cubic-bezier(.16,1,.3,1),box-shadow .25s}
.kb8-sh-thumb img,.kb8-sh-big img{display:block;width:100%;height:100%;object-fit:cover}
.kb8-sh-thumb .kb8-sh-tile,.kb8-sh-big .kb8-sh-tile{position:absolute;inset:0;height:auto}
.kb8-sh-thumb .kb8-sh-tile svg,.kb8-sh-big .kb8-sh-tile svg{width:46%;height:auto}
.kb8-sh-card:hover .kb8-sh-thumb,.kb8-sh-card:focus-visible .kb8-sh-thumb{transform:translateY(-3px);box-shadow:0 0 0 1px var(--dsw-alias-border-l2),0 16px 30px -16px rgba(0,0,0,.45)}
/* A text card is one quiet box: an icon of its own, its title as a tag, the request under it. As tall as its text (a picture card keeps the 16:10 frame); next to others in a row it stretches to the row. */
.kb8-sh-ptext{display:flex;flex-direction:column;gap:10px;padding:14px 16px 16px;aspect-ratio:auto;flex:1 1 auto}
.kb8-sh-phead{display:flex;align-items:center;gap:10px;min-width:0}
.kb8-sh-ico{flex:none;display:grid;place-items:center;width:32px;height:32px;border-radius:10px;background:color-mix(in srgb,var(--kb8-acc) 12%,transparent);color:var(--kb8-acc)}
.kb8-sh-ico svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.kb8-sh-ptag{min-width:0;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:650;line-height:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:color-mix(in srgb,var(--kb8-acc) 10%,transparent);color:var(--dsw-alias-label-primary)}
.kb8-sh-sum{font-size:14px;line-height:1.5;color:var(--dsw-alias-label-primary);display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow:hidden}
.kb8-sh-prev{position:absolute;inset-inline-end:10px;inset-block-start:10px;opacity:0;transition:opacity .2s;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:600;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 0 0 1px var(--dsw-alias-border-l2)}
.kb8-sh-card:hover .kb8-sh-prev,.kb8-sh-card:focus-visible .kb8-sh-prev{opacity:1}
.kb8-sh-play{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none}
.kb8-sh-play>span{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;background:rgba(12,14,20,.55);box-shadow:0 0 0 1.5px rgba(255,255,255,.55);transition:transform .3s cubic-bezier(.16,1,.3,1)}
.kb8-sh-card:hover .kb8-sh-play>span{transform:scale(1.1)}
.kb8-sh-play svg{width:16px;height:16px;margin-inline-start:2px;fill:rgb(255,255,255)}
.kb8-sh-name{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-inline:2px;font-size:14px;font-weight:700;color:var(--dsw-alias-label-primary)}
.kb8-sh-name>span:first-child{min-width:0;overflow-wrap:anywhere}
.kb8-sh-line{padding-inline:2px;font-size:12.5px;line-height:1.4;color:var(--dsw-alias-label-secondary);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
/* The dialog of one example. */
.kb8-sh-layer{position:fixed;inset:0;z-index:90}
.kb8-sh-scrim{position:absolute;inset:0;background:rgba(0,0,0,.5)}
.kb8-sh-modal{box-sizing:border-box;position:absolute;inset-block-start:max(16px,5vh);inset-inline:0;margin-inline:auto;width:min(1040px,calc(100% - 32px));max-height:calc(100% - max(32px,10vh));overflow:auto;display:flex;flex-direction:column;gap:14px;padding:14px 20px 20px;border-radius:18px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 0 0 1px var(--dsw-alias-border-l2),0 30px 80px -20px rgba(0,0,0,.5);animation:kb8-sh-in .3s cubic-bezier(.16,1,.3,1) both}
.kb8-sh-mhead{display:flex;align-items:center;justify-content:space-between;gap:8px}
.kb8-sh-back{display:inline-flex;align-items:center;gap:4px;padding:4px 8px 4px 4px;border:0;border-radius:8px;background:transparent;font:inherit;font-size:13px;font-weight:600;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kb8-sh-back:hover,.kb8-sh-x:hover{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
.kb8-sh-x{display:grid;place-items:center;width:30px;height:30px;padding:0;border:0;border-radius:50%;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kb8-sh-back:focus-visible,.kb8-sh-x:focus-visible,.kb8-sh-tab:focus-visible,.kb8-sh-btn:focus-visible{outline:2px solid var(--kb8-acc);outline-offset:2px}
.kb8-sh-detail{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:24px;align-items:start}
.kb8-sh-left,.kb8-sh-side{display:flex;flex-direction:column;gap:10px;min-width:0}
.kb8-sh-side{gap:14px}
.kb8-sh-tabs{display:inline-flex;align-self:flex-start;padding:2px;border-radius:10px;background:var(--dsw-alias-bg-module-platform);box-shadow:0 0 0 1px var(--dsw-alias-border-l1)}
.kb8-sh-tab{padding:4px 12px;border:0;border-radius:8px;background:transparent;font:inherit;font-size:12.5px;cursor:pointer;color:var(--dsw-alias-label-secondary)}
.kb8-sh-tab.on{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 0 0 1px var(--dsw-alias-border-l2)}
.kb8-sh-big{position:relative;display:block;aspect-ratio:16/10;border-radius:12px;overflow:hidden;background:var(--dsw-alias-bg-module-platform);box-shadow:0 0 0 1px var(--dsw-alias-border-l2)}
.kb8-sh-vid{display:block;width:100%;height:100%;object-fit:contain;background:rgb(0,0,0)}
.kb8-sh-wave{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;gap:5%;padding:0 6%;color:rgb(255 255 255);background:linear-gradient(140deg,hsl(var(--kb-wh) 52% 14%),hsl(calc(var(--kb-wh) + 28) 56% 28%))}
.kb8-sh-wbars{display:flex;align-items:center;gap:2px;height:44%;cursor:pointer;touch-action:none;border-radius:10px}
.kb8-sh-wbars span{flex:1 1 0;min-width:2px;border-radius:99px;background:hsl(var(--kb-wh) 60% 90% / .3);transition:background .12s}
.kb8-sh-wbars span.on{background:hsl(var(--kb-wh) 96% 92%)}
.kb8-sh-wbars:focus-visible{outline:2px solid var(--kb8-acc);outline-offset:6px}
.kb8-sh-wbar{display:flex;align-items:center;gap:14px}
.kb8-sh-wbtn{flex:none;width:52px;height:52px;margin:0;padding:0;border:0;border-radius:50%;display:grid;place-items:center;cursor:pointer;background:rgb(255 255 255);color:hsl(var(--kb-wh) 55% 18%);box-shadow:0 6px 18px rgba(0,0,0,.35);transition:transform .25s cubic-bezier(.16,1,.3,1)}
.kb8-sh-wbtn:hover{transform:scale(1.08)}
.kb8-sh-wbtn:focus-visible{outline:2px solid rgb(255 255 255);outline-offset:3px}
.kb8-sh-wbtn svg{width:22px;height:22px;fill:currentColor}
.kb8-sh-wtime{font-variant-numeric:tabular-nums;font-size:13px;opacity:.85}
.kb8-sh-playbtn{position:absolute;inset:0;margin:0;padding:0;border:0;background:transparent;cursor:pointer}
.kb8-sh-playbtn .kb8-sh-play>span{width:56px;height:56px;transition:transform .3s cubic-bezier(.16,1,.3,1)}
.kb8-sh-playbtn:hover .kb8-sh-play>span{transform:scale(1.1)}
.kb8-sh-playbtn:focus-visible{outline:2px solid var(--kb8-acc);outline-offset:-3px;border-radius:12px}
.kb8-sh-map{display:block;width:100%;height:100%}
.kb8-sh-map .box{fill:var(--dsw-alias-bg-layer-1);stroke:var(--dsw-alias-border-l2)}
.kb8-sh-map .lbl{font-size:10px;font-weight:700;fill:var(--dsw-alias-label-primary)}
.kb8-sh-map .ln{stroke:color-mix(in srgb,var(--dsw-alias-label-primary) 40%,transparent);stroke-width:1.4;stroke-linecap:round}
.kb8-sh-map .dot{fill:var(--kb8-acc)}
.kb8-sh-fine{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary)}
.kb8-sh-title{display:flex;align-items:center;justify-content:space-between;gap:10px}
.kb8-sh-title h3{margin:0;font-size:20px;font-weight:700;letter-spacing:-.01em}
.kb8-sh-lead{margin:-6px 0 0;font-size:13.5px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.kb8-sh-req{display:flex;flex-direction:column;gap:6px;padding:12px 14px;border-radius:12px;background:var(--dsw-alias-bg-module-platform);box-shadow:0 0 0 1px var(--dsw-alias-border-l1)}
.kb8-sh-req b{font-size:12px;font-weight:650;color:var(--dsw-alias-label-secondary)}
.kb8-sh-req p{margin:0;font-size:13.5px;line-height:1.5;overflow-wrap:anywhere}
.kb8-sh-req .kb8-sh-made{font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kb8-sh-list{display:flex;flex-direction:column;gap:8px;margin:0;padding:0;list-style:none}
.kb8-sh-list li{display:flex;flex-direction:column;gap:1px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kb8-sh-list b{font-size:13px;color:var(--dsw-alias-label-primary)}
.kb8-sh-acts{display:flex;flex-wrap:wrap;gap:8px}
.kb8-sh-btn{height:34px;padding:0 16px;border-radius:var(--dsw-radius-md,12px);border:1px solid var(--dsw-alias-border-l2);background:transparent;font:inherit;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);cursor:pointer}
.kb8-sh-btn:hover{background:var(--dsw-alias-bg-layer-3)}
.kb8-sh-btn.pri{border-color:transparent;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}
.kb8-sh-btn.pri:hover{background:var(--dsw-alias-brand-primary);filter:brightness(1.08)}
.kb8-sh-btn:disabled{opacity:.55;cursor:default}
a.kb8-sh-btn{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;text-decoration:none}
a.kb8-sh-btn:visited{color:var(--dsw-alias-label-primary)}
.kb8-sh-status{margin:0;font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kb8-sh-status.bad{color:var(--dsw-alias-state-error-primary)}
.kb8-sh-note{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary)}
@media (max-width:760px){.kb8-sh-detail{grid-template-columns:minmax(0,1fr)}}
@media (max-width:520px){.kb8-sh-grid{grid-template-columns:minmax(0,1fr)}}
@media (prefers-reduced-motion:reduce){.kb8-sh *,.kb8-sh-layer *{transition:none !important;animation:none !important}}
/* What the person picked: its chip and a few ways to go on, in one line under the composer. */
.kb8-nc-sel{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:0 2px;font-size:12.5px;color:var(--dsw-alias-label-tertiary);animation:kb8-chip-in .3s cubic-bezier(.16,1,.3,1)}
.kb8-nc-chip{display:inline-flex;align-items:center;gap:7px;height:30px;padding:0 6px 0 5px;border-radius:var(--dsw-radius-md,12px);background:color-mix(in srgb,var(--kb8-acc) 12%,transparent);border:1px solid color-mix(in srgb,var(--kb8-acc) 28%,transparent);font-size:12.5px;font-weight:550;color:var(--dsw-alias-label-primary)}
.kb8-nc-chip .kb8-nc-chip-art{width:30px;height:21px;display:block;background:none}
.kb8-nc-chip .kb8-nc-chip-art::before{display:none}
.kb8-nc-chip .kb8-nc-chip-art svg{width:30px;height:21px;filter:none}
.kb8-nc-chip-x{display:grid;place-items:center;width:18px;height:18px;padding:0;border:0;border-radius:50%;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kb8-nc-chip-x:hover{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
.kb8-nc-try{margin-inline:2px 0}
.kb8-nc-sug{height:26px;padding:0 10px;border-radius:var(--dsw-radius-md,12px);border:1px solid var(--dsw-alias-border-l2);background:transparent;font:inherit;font-size:12.5px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kb8-nc-sug:hover{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
.kb8-nc-chip-x:focus-visible,.kb8-nc-sug:focus-visible{outline:2px solid var(--kb8-acc);outline-offset:1px}
@keyframes kb8-chip-in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.kb8-sl-stage{position:relative;height:100px;display:grid;place-items:center;background:color-mix(in srgb,var(--kb8-acc) 5%,var(--dsw-alias-bg-module-platform))}
.kb8-sl-stage::before{content:"";position:absolute;inset:0;background:radial-gradient(circle at 88% -8%,color-mix(in srgb,var(--kb8-acc) 12%,transparent),transparent 62%)}
.kb8-sl-stage svg{position:relative;width:92px;height:63px;overflow:visible;filter:drop-shadow(0 3px 4px color-mix(in srgb,var(--dsw-alias-label-primary) 14%,transparent));transition:transform .45s cubic-bezier(.16,1,.3,1)}
.kb8-sl-stage svg *{transform-box:fill-box}
.kb8-sl-card:hover .kb8-sl-stage svg,.kb8-sl-card:focus-visible .kb8-sl-stage svg,.kb8-sl-card.is-match .kb8-sl-stage svg,.kb8-sl-card.is-on .kb8-sl-stage svg{transform:translateY(-3px) scale(1.07)}
.kb8-sl-label{flex:1;display:grid;place-items:center;padding:0 8px;line-height:1.15;overflow-wrap:anywhere}
/* The drawings: the page's own tokens, so they follow the theme (ink, greys, ONE tint). */
.kb8-sl-stage .paper{fill:var(--dsw-alias-bg-layer-1);stroke:var(--dsw-alias-border-l2);stroke-width:.7}
.kb8-sl-stage .tint{fill:color-mix(in srgb,var(--kb8-acc) 16%,var(--dsw-alias-bg-layer-1))}
.kb8-sl-stage .ink{fill:var(--dsw-alias-label-primary)}
.kb8-sl-stage .ink2{fill:color-mix(in srgb,var(--dsw-alias-label-primary) 32%,transparent)}
.kb8-sl-stage .ink3{fill:color-mix(in srgb,var(--dsw-alias-label-primary) 12%,transparent)}
.kb8-sl-stage .acc{fill:var(--kb8-acc)}
.kb8-sl-stage .acc2{fill:color-mix(in srgb,var(--kb8-acc) 42%,transparent)}
.kb8-sl-stage .oa{fill:var(--dsw-alias-label-primary-foreground)}
.kb8-sl-stage .scr{fill:color-mix(in srgb,var(--dsw-alias-label-primary) 88%,transparent)}
.kb8-sl-stage .grid{fill:none;stroke:var(--dsw-alias-border-l2);stroke-width:.6}
.kb8-sl-stage .ln{fill:none;stroke:color-mix(in srgb,var(--dsw-alias-label-primary) 40%,transparent);stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
.kb8-sl-stage .trk{fill:none;stroke:color-mix(in srgb,var(--dsw-alias-label-primary) 12%,transparent);stroke-width:4}
.kb8-sl-stage .arc{fill:none;stroke:var(--kb8-acc);stroke-width:4;stroke-linecap:round;stroke-dasharray:.62 1;transform:rotate(-90deg);transform-origin:50% 50%}
.kb8-sl-stage .sel{fill:color-mix(in srgb,var(--kb8-acc) 24%,transparent);stroke:var(--kb8-acc);stroke-width:1.1}
.kb8-sl-stage .ring{stroke:var(--kb8-acc);stroke-width:.8}
.kb8-sl-stage .bk{transform:rotate(var(--r,0deg));transition:transform .55s cubic-bezier(.16,1,.3,1)}
.kb8-sl-stage .prog{transform-origin:0 50%;transform:scaleX(.42);transition:transform 1.3s}
${kbNcHot} .prog{transform:scaleX(.92)}
${kbNcHot} .bk{transform:rotate(calc(var(--r,0deg)*1.7)) translate(2px,-2px)}
${kbNcHot} .arc{animation:kb8-arc 1s cubic-bezier(.4,0,.2,1) both}
${kbNcHot} .dr{animation:kb8-draw 1s cubic-bezier(.4,0,.2,1) both}
${kbNcHot} .gr{transform-origin:50% 100%;animation:kb8-grow .6s cubic-bezier(.16,1,.3,1) both;animation-delay:var(--d,0s)}
${kbNcHot} .sun{animation:kb8-rise .9s cubic-bezier(.16,1,.3,1) both}
${kbNcHot} .pop,${kbNcHot} .node{transform-origin:50% 50%;animation:kb8-pop .5s cubic-bezier(.16,1,.3,1) both;animation-delay:var(--d,0s)}
${kbNcHot} .blk{animation:kb8-slide .5s cubic-bezier(.16,1,.3,1) both;animation-delay:var(--d,0s)}
${kbNcHot} .play{transform-origin:50% 50%;animation:kb8-pulse .9s cubic-bezier(.4,0,.2,1) both}
@keyframes kb8-draw{from{stroke-dasharray:1;stroke-dashoffset:1}to{stroke-dasharray:1;stroke-dashoffset:0}}
@keyframes kb8-arc{from{stroke-dasharray:0 1}to{stroke-dasharray:.62 1}}
@keyframes kb8-grow{from{transform:scaleY(.12)}to{transform:scaleY(1)}}
@keyframes kb8-rise{from{transform:translateY(8px);opacity:0}to{transform:none;opacity:1}}
@keyframes kb8-pop{from{transform:scale(.3);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes kb8-slide{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
@keyframes kb8-pulse{0%{transform:scale(.8)}50%{transform:scale(1.14)}100%{transform:scale(1)}}
/* The Cloud Computer: one quiet line (its state, and what can be done with it). */
.kb8-nc-cloud{align-self:center;display:inline-flex;align-items:center;max-width:100%;border-radius:var(--dsw-radius-lg,16px);border:1px solid var(--dsw-alias-border-l1)}
.kb8-nc-main{display:flex;align-items:center;gap:9px;min-width:0;padding:6px 14px;border:0;border-radius:inherit;background:transparent;font:inherit;font-size:13px;color:var(--dsw-alias-label-secondary);text-align:start;cursor:pointer}
.kb8-nc-main:hover{background:var(--dsw-alias-bg-layer-3)}
.kb8-nc-main:focus-visible,.kb8-nc-act:focus-visible{outline:2px solid var(--kb8-acc);outline-offset:1px}
.kb8-nc-main svg{flex:none}
.kb8-nc-t{font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap}
.kb8-nc-d{min-width:0;color:var(--dsw-alias-label-secondary);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.kb8-nc-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-inline-end:6px;background:var(--dsw-alias-label-tertiary)}
.kb8-nc-dot.on,.kb4-dot.on{background:var(--dsw-alias-state-success-primary)}
.kb8-nc-dot.busy,.kb4-dot.busy{background:var(--dsw-alias-state-warn-primary)}
.kb8-nc-dot.off,.kb4-dot.off{background:var(--dsw-alias-label-tertiary)}
.kb8-nc-dot.bad,.kb4-dot.bad{background:var(--dsw-alias-state-error-primary)}
.kb8-nc-acts{display:flex;gap:4px;padding:0 6px;flex:none}
.kb8-nc-act{height:26px;padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);font:inherit;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
.kb8-nc-act.ghost{background:transparent;color:var(--dsw-alias-label-secondary);font-weight:500}
.kb8-nc-act:disabled{opacity:.5;cursor:default}
/* The page behind: a grid of dots and two soft glows of the accent, behind the headline and behind the composer (the dots fade out toward the edges),
   and a halo, with one lap of light, on the composer when it has the focus. Only on the new chat page (the block is there), only CSS. */
[data-phase="hero"]:has([data-kb="newchat"]){background-image:radial-gradient(560px circle at 50% 22%,color-mix(in srgb,var(--kb8-acc) 9%,transparent),transparent 66%),radial-gradient(380px circle at 50% 44%,color-mix(in srgb,var(--kb8-acc) 5%,transparent),transparent 68%)}
body[data-ds-dark-theme] [data-phase="hero"]:has([data-kb="newchat"]){background-image:radial-gradient(560px circle at 50% 22%,color-mix(in srgb,var(--kb8-acc) 13%,transparent),transparent 66%),radial-gradient(380px circle at 50% 44%,color-mix(in srgb,var(--kb8-acc) 8%,transparent),transparent 68%)}
[data-phase="hero"]:has([data-kb="newchat"])::before{content:"";position:absolute;inset:0;z-index:0;pointer-events:none;background-image:radial-gradient(color-mix(in srgb,var(--dsw-alias-label-primary) 13%,transparent) 1px,transparent 1.3px);background-size:22px 22px;-webkit-mask-image:radial-gradient(ellipse 58% 52% at 50% 36%,#000 0%,transparent 78%);mask-image:radial-gradient(ellipse 58% 52% at 50% 36%,#000 0%,transparent 78%)}
[data-phase="hero"]:has([data-kb="newchat"]) [class*="titleGroup"][data-kb-hero]>:first-child{font-size:28px;font-weight:600;letter-spacing:-.028em;line-height:1.12}
@media (min-width:900px){[data-phase="hero"]:has([data-kb="newchat"]) [class*="titleGroup"][data-kb-hero]>:first-child{font-size:32px}}
@media (min-width:1280px){[data-phase="hero"]:has([data-kb="newchat"]) [class*="titleGroup"][data-kb-hero]>:first-child{font-size:40px}}
[data-phase="hero"]:has([data-kb="newchat"]) [data-composer-card="true"]{transition:box-shadow .3s}
[data-phase="hero"]:has([data-kb="newchat"]) [data-composer-card="true"]:focus-within{box-shadow:0 12px 28px -14px rgba(0,0,0,.35),0 0 0 1px color-mix(in srgb,var(--dsw-alias-label-primary) 26%,transparent),0 0 0 5px color-mix(in srgb,var(--kb8-acc) 9%,transparent)}
[data-phase="hero"]:has([data-kb="newchat"]) [data-composer-card="true"]::before{content:"";position:absolute;inset:-1px;border-radius:inherit;padding:1.5px;pointer-events:none;opacity:0;background:conic-gradient(from var(--kb8-a),transparent 0deg,transparent 215deg,color-mix(in srgb,var(--kb8-acc) 95%,transparent) 300deg,transparent 360deg);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);mask-composite:exclude}
[data-phase="hero"]:has([data-kb="newchat"]) [data-composer-card="true"]:focus-within::before{animation:kb8-sweep 1.7s cubic-bezier(.16,1,.3,1) 1}
@property --kb8-a{syntax:"<angle>";initial-value:0deg;inherits:false}
@keyframes kb8-sweep{0%{--kb8-a:0deg;opacity:0}12%{opacity:1}100%{--kb8-a:360deg;opacity:0}}
@media (prefers-reduced-motion:reduce){.kb8-sl-card,.kb8-sl-stage svg,.kb8-sl-stage *,.kb8-nc-sel{transition:none!important;animation:none!important}[data-composer-card="true"]::before{animation:none!important}}
/* What matters is the width the dock really has, not the window: arrows need a pointer, and a narrow dock is swiped. */
`), 'kybers: styles of the new chat cards');

    // The page's one accent (see kbNcAccentSource): read again when the theme changes (its style tag, the attributes of html and body).
    ctx.effect(() => {
      let stopped = false
      let timer = null
      const apply = () => {
        try {
          const cs = window.getComputedStyle(document.body)
          const src = kbNcAccentSource(cs.getPropertyValue('--dsw-alias-brand-primary'), cs.getPropertyValue('--dsw-alias-label-primary'))
          if (document.documentElement.getAttribute('data-kb-acc') !== src) document.documentElement.setAttribute('data-kb-acc', src)
        } catch (e) { /* no document: the brand colour stays */ }
      }
      const later = () => { if (timer !== null) return; timer = setTimeout(() => { timer = null; if (stopped !== true) apply() }, 120) }
      let obs = null
      try {
        obs = new MutationObserver(later)
        obs.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-ds-theme-source'] })
        obs.observe(document.body, { attributes: true })
        obs.observe(document.head, { childList: true, subtree: true, characterData: true })
      } catch (e) { obs = null }
      apply()
      return () => { stopped = true; if (obs !== null) obs.disconnect(); if (timer !== null) clearTimeout(timer) }
    }, 'kybers: new chat accent source')

    // ── The headline of the new-chat page: a different line each time, and « Beta », small
    // DSH draws « Into the Unknown » and a « Preview » badge itself (HeroShell: two locale keys; only the mark has a slot).
    // They are changed in place, on the nodes React made: a new chat page picks a line (never the previous one), the badge
    // says « Beta ». Only the text nodes' values change, so a re-render that keeps the key leaves ours alone, and one that
    // changes it is put back by the next sweep. No engine patch, no locale override (register throws on duplicates).
    ctx.effect(() => {
      let stopped = false
      let timer = null
      const KEY = 'kybernos.newchat.heroLine'
      const setText = (el, text) => {
        if (el.textContent === text) return
        const n = el.firstChild
        if (n !== null && n.nodeType === 3) n.nodeValue = text
        else el.textContent = text
      }
      const sweep = () => {
        try {
          for (const g of document.querySelectorAll('[class*="titleGroup"]')) {
            const head = g.children[0]
            const badge = g.children[1]
            if (head === undefined || badge === undefined || String(badge.className).indexOf('previewBadge') < 0) continue
            if (g.getAttribute('data-kb-hero') === null) {
              let last = -1
              try { last = Number(window.localStorage.getItem(KEY)) } catch (e) { last = -1 }
              const i = kbNcPickLine(KB_NC_HERO_COUNT, Number.isFinite(last) ? last : -1)
              try { window.localStorage.setItem(KEY, String(i)) } catch (e) { /* storage unavailable: no memory of the last one */ }
              g.setAttribute('data-kb-hero', String(i))
            }
            // In a team space the headline names the team: kybernos-cloud publishes the cue (null in the personal space and while a switch waits), the random line is the fallback.
            let cue = null
            try { cue = window.__KB_SPACE_CUE__ } catch (e) { cue = null }
            // On a phone (under 600 px) the headline is ONE short line of three words at most, « Where to start? » (the owner's approved first run, 2026-11-26): the random lines are the wider screens'.
            let narrow = false
            try { narrow = window.matchMedia('(max-width: 600px)').matches === true } catch (e) { narrow = false }
            setText(head, cue !== null && cue !== undefined && typeof cue.heading === 'string' && cue.heading !== '' ? cue.heading : kbt(narrow ? 'kbnc.hero.phone' : 'kbnc.hero.' + g.getAttribute('data-kb-hero')))
            // Recette 2026-12-12 (W-03): the headline is the page's title for a screen reader too (DSH draws it as a div).
            try { if (!/^H[1-6]$/.test(String(head.tagName)) && head.getAttribute('role') !== 'heading') { head.setAttribute('role', 'heading'); head.setAttribute('aria-level', '1') } } catch (e) { /* not an element */ }
            setText(badge, 'Beta')
            if (badge.getAttribute('data-kb-beta') === null) badge.setAttribute('data-kb-beta', '1')
          }
        } catch (e) { /* no hero here, or its markup moved: DSH's own text stays */ }
      }
      const later = () => { if (timer !== null) return; timer = setTimeout(() => { timer = null; if (stopped !== true) sweep() }, 80) }
      let obs = null
      try { obs = new MutationObserver(later); obs.observe(document.body, { childList: true, subtree: true }) } catch (e) { obs = null }
      window.addEventListener('kybernos:space-cue', later)
      sweep()
      return () => { stopped = true; if (obs !== null) obs.disconnect(); window.removeEventListener('kybernos:space-cue', later); if (timer !== null) clearTimeout(timer) }
    }, 'kybers: new chat title and Beta badge')
    ctx.effect(() => styles.insert(`
/* The badge DSH calls « Preview » says « Beta », small, an outline and not a fill (its code font goes). */
[class*="previewBadge"][data-kb-beta]{font-family:inherit;font-size:10.5px;font-weight:600;line-height:1;letter-spacing:.07em;text-transform:uppercase;padding:3px 8px;background:transparent;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary)}
`), 'kybers: styles badge Beta')

    // ── DSH's own « Automation tasks » menu entry overlaps the Automations page: hidden, unless asked back
    // The row is found by the React key DSH gives it (« schedules », the same in every language). The choice lives in
    // Settings > Automations (GET /kybernos/automation-settings); the page tells this effect by a window event.
    ctx.effect(() => {
      const prefs = { showNativeTasks: false }
      let stopped = false
      let timer = null
      const sweep = () => {
        try {
          for (const row of document.querySelectorAll('[class*="panelRow"]')) {
            if (kbNcIsNativeSchedules(kbNavKeyOf(row), row.getAttribute('aria-label')) !== true) continue
            const hidden = row.getAttribute('data-kb-hidden') === 'schedules'
            if (kbNcHideNative(prefs) === true) { if (hidden !== true) { row.setAttribute('data-kb-hidden', 'schedules'); row.style.display = 'none' } }
            else if (hidden === true) { row.removeAttribute('data-kb-hidden'); row.style.display = '' }
          }
        } catch (e) { /* the menu is not there, or its markup moved: the native entry simply stays */ }
      }
      const later = () => { if (timer !== null) return; timer = setTimeout(() => { timer = null; if (stopped !== true) sweep() }, 150) }
      const onPrefs = (ev) => {
        const d = ev !== null && ev !== undefined ? ev.detail : null
        if (d !== null && typeof d === 'object' && typeof d.showNativeTasks === 'boolean') { prefs.showNativeTasks = d.showNativeTasks; sweep() }
      }
      let obs = null
      try { obs = new MutationObserver(later); obs.observe(document.body, { childList: true, subtree: true }) } catch (e) { obs = null }
      window.addEventListener('kybernos:automation-settings', onPrefs)
      fetch('/kybernos/automation-settings', { cache: 'no-store', credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
        if (stopped !== true && j !== null && typeof j === 'object' && typeof j.showNativeTasks === 'boolean') prefs.showNativeTasks = j.showNativeTasks
        sweep()
      }).catch(() => { sweep() })
      sweep()
      return () => { stopped = true; if (obs !== null) obs.disconnect(); if (timer !== null) clearTimeout(timer); window.removeEventListener('kybernos:automation-settings', onPrefs) }
    }, 'kybers: hides the native Automation tasks list')

    // ── Widget : puce composeur + onglet de la fiche + entrée /widget
    // La puce vit dans le DOCK D'ENTRÉE (au-dessus de la saisie, sous les
    // suggestions) : sans brouillon /widget elle liste les widgets du kyber
    // actif, avec un brouillon /widget … elle APPLIQUE les réglages. Le magasin
    // (localStorage racine+kyber) est le MÊME que l'onglet Widget de la fiche :
    // onglet et chat restent synchronisés par construction.
    // Mounted only once a public runtime exists (see KBW_PUBLIC_RUNTIME).
    if (KBW_PUBLIC_RUNTIME === true) {
      ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register(
        { name: 'conversation.input.dock', id: 'kybernos-widget', order: 35 }, KbWidgetChip)), 'kybers: composer widget chip');
      ctx.effect(() => styles.insert(KBW_CSS), 'kybers: widget styles (tab + chip)');
      kbwAssurerSlash()
    }

