    // ── Onglet Team — maquette « Team members & modèles » (port au pixel)
    // Géométries et couleurs reprises telles quelles de la maquette (hex bruts).
    // Tout est câblé aux routes réelles SAUF les appels audio/vidéo (exclus par
    // demande) : visages (kybers/team-portraits, kybers/member-portrait),
    // modèle + fallback (kybers/save), aperçu voix (tts/speak), filtres,
    // panneau de détails, modal de voix custom. Ce que le host ne persiste pas
    // (type, tier, requires, auto, voix, mode de génération, priorité, rôles
    // ajoutés) vit dans localStorage par racine+kyber : le host ne sait pas
    // écrire de nouveau rôle dans kyber.yml. Sources réelles : catalogue du
    // host (providers), models.dev (kbPriceOf : prix, modalités, capacités),
    // benchs AA (kbAaOf), probe (santé). Rien n'est inventé : donnée inconnue
    // = « none » / « — ».
    const KBM_I = {
      text: 'M5 5h14M12 5v14M9 19h6',
      vision: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z',
      cam: 'M3 7h12v10H3zM15 10l6-3v10l-6-3',
      mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
      speaker: 'M4 9h4l5-4v14l-5-4H4zM17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11',
      image: 'M4 4h16v16H4zM8.5 7a1.5 1.5 0 1 0 0 3a1.5 1.5 0 0 0 0-3zM20 15l-5-5L4 20',
      film: 'M4 3h16v18H4zM8 3v18M16 3v18M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4',
      wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z',
      globe: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9s1.3-6.3 3.8-9z',
      headphones: 'M4 17v-5a8 8 0 0 1 16 0v5M4 15h3v5H4zM17 15h3v5h-3z',
      bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z',
      braces: 'M8 4c-2 0-2 1-2 3s0 3-2 5c2 2 2 3 2 5s0 3 2 3M16 4c2 0 2 1 2 3s0 3 2 5c-2 2-2 3-2 5s0 3-2 3',
      thermo: 'M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0z',
      chat: 'M4 5h16v11H9l-5 4z',
      layers: 'M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
      wave: 'M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2',
      updown: 'M7 20V4M3 8l4-4 4 4M17 4v16M13 16l4 4 4-4',
      shield: 'M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z',
      target: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM12 12h.01',
      up: 'M12 16V4M7 9l5-5 5 5M4 20h16',
      chevronR: 'M9 6l6 6-6 6',
      chevronD: 'M6 9l6 6 6-6',
      sparkle: 'M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z',
      phone: 'M3 5a2 2 0 0 1 2-2h2l2 4-2 1a12 12 0 0 0 6 6l1-2 4 2v2a2 2 0 0 1-2 2A16 16 0 0 1 3 5z',
      reply: 'M9 14l-5-5 5-5M4 9h11a5 5 0 0 1 0 10h-3',
      close: 'M6 6l12 12M18 6L6 18',
      search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM20 20l-4-4',
      pulse: 'M3 12h4l3-8 4 16 3-8h4'
    }
    const KBM_DEF_INPUTS = [
      { k: 'text', label: 'Text in', d: KBM_I.text, c: '#16161A' },
      { k: 'vision', label: 'Vision in', d: KBM_I.vision, c: '#0F7B5F' },
      { k: 'video', label: 'Video in', d: KBM_I.cam, c: '#DC2626' },
      { k: 'audio', label: 'Audio in', d: KBM_I.mic, c: '#B45309' }
    ]
    const KBM_DEF_OUTPUTS = [
      { k: 'text', label: 'Text out', d: KBM_I.text, c: '#6D28D9' },
      { k: 'audio', label: 'Audio out', d: KBM_I.speaker, c: '#2563EB' },
      { k: 'image', label: 'Image out', d: KBM_I.image, c: '#DB2777' },
      { k: 'video', label: 'Video out', d: KBM_I.film, c: '#DC2626' },
      { k: 'structured', label: 'Typed answer', d: KBM_I.target, c: '#0F766E' }
    ]
    const KBM_DEF_CAPS = [
      { k: 'tools', label: 'Tool calling', d: KBM_I.wrench, c: '#C2410C' },
      { k: 'web', label: 'Web search', d: KBM_I.globe, c: '#0F766E' },
      { k: 'audio', label: 'Audio understanding', d: KBM_I.headphones, c: '#DB2777' },
      { k: 'reasoning', label: 'Reasoning', d: KBM_I.bulb, c: '#B45309' },
      { k: 'json', label: 'Structured output', d: KBM_I.braces, c: '#6D28D9' },
      { k: 'temp', label: 'Temperature control', d: KBM_I.thermo, c: '#DC2626' }
    ]
    const KBM_DEF_TYPES = [
      { k: 'Chat', label: 'Chat / LLM', d: KBM_I.chat, c: '#4F46E5' },
      { k: 'Embedding', label: 'Embedding', d: KBM_I.layers, c: '#0F7B5F' },
      { k: 'Image', label: 'Image', d: KBM_I.image, c: '#2563EB' },
      { k: 'Video', label: 'Video', d: KBM_I.film, c: '#DC2626' },
      { k: 'Speech', label: 'Speech', d: KBM_I.wave, c: '#B45309' },
      { k: 'Transcription', label: 'Transcription', d: KBM_I.headphones, c: '#DB2777' },
      { k: 'Rerank', label: 'Rerank', d: KBM_I.updown, c: '#0F766E' },
      { k: 'Safety', label: 'Safety', d: KBM_I.shield, c: '#C2410C' },
      { k: 'Decision', label: 'Decision (typed)', d: KBM_I.target, c: '#0F766E' }
    ]
    const KBM_NEEDS = {
      Chat: ['fast', 'balanced', 'reasoning'], Embedding: ['small', 'large'],
      Image: ['draft', 'standard', 'high quality'], Video: ['preview', 'standard'],
      Speech: ['realtime', 'studio'], Transcription: ['realtime', 'accurate'],
      Rerank: ['fast', 'accurate'], Safety: ['fast', 'strict'], Decision: ['choice', 'score', 'noul']
    }
    const KBM_ON = 'border: 1px solid #C33543; background: #FDF4F5; color: #C33543;'
    const KBM_OFF = 'border: 1px solid #E4E4E4; background: #FFFFFF; color: #55555A;'
    const KBM_PRICE_L = ['free / local', '$', '$$', '$$$']
    const KBM_ROLE_COLORS = ['#C33543', '#2B5E47', '#5B4494', '#3F6B8A', '#8A4630', '#7A3F7A', '#B3402F', '#0F7B5F', '#8A6A2E']
    const kbmSeg = (active) => (active ? 'background:#FFFFFF;color:#16161A;box-shadow:0 1px 2px rgba(0,0,0,0.08);' : 'background:transparent;color:#77777B;')
    const kbmTint = (hex) => hex + '1A'
    const kbmLat = (n) => (n === null || n === undefined ? '—' : (n < 1000 ? String(n) + ' ms' : (n / 1000).toFixed(1) + ' s'))
    const kbmClock = (t) => Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')
    const kbmHealth = (hv, checking) => {
      if (checking === true) return { hLabel: 'probing', hBorder: '#E4E4E4', hBg: '#F3F3F4', hColor: '#6B6B70' }
      if (hv === 'healthy') return { hLabel: 'probe OK', hBorder: '#BBF7D0', hBg: '#F0FDF4', hColor: '#15803D' }
      if (hv === 'degraded') return { hLabel: 'degraded', hBorder: '#FDE68A', hBg: '#FFFBEB', hColor: '#A15C07' }
      if (hv === 'down') return { hLabel: 'down', hBorder: '#FECACA', hBg: '#FEF2F2', hColor: '#B91C1C' }
      return { hLabel: 'none', hBorder: '#E4E4E4', hBg: '#F3F3F4', hColor: '#6B6B70' }
    }
    const kbmNeedsFor = (type) => (Object.prototype.hasOwnProperty.call(KBM_NEEDS, type) ? KBM_NEEDS[type] : KBM_NEEDS.Chat)
    const kbmMatches = (m, req) => {
      const rin = (req !== null && req !== undefined && Array.isArray(req.in) === true) ? req.in : []
      const rout = (req !== null && req !== undefined && Array.isArray(req.out) === true) ? req.out : []
      const rcaps = (req !== null && req !== undefined && Array.isArray(req.caps) === true) ? req.caps : []
      return rin.every((k) => m.in.indexOf(k) >= 0) && rout.every((k) => m.out.indexOf(k) >= 0) && rcaps.every((k) => m.caps.indexOf(k) >= 0)
    }
    const kbmPri = (m) => (typeof m.price === 'number' ? m.price : 2)
    const kbmLatN = (m) => (typeof m.latency === 'number' ? m.latency : 900000000)
    const kbmRank = (list, type, needIdx, priority) => {
      const avail = list.filter((m) => m.health !== 'down')
      const hr = (m) => (m.health === 'healthy' ? 0 : 1)
      const last = kbmNeedsFor(type).length - 1
      let cmp, reason
      if (priority === 'cost') { cmp = (a, b) => hr(a) - hr(b) || kbmPri(a) - kbmPri(b) || kbmLatN(a) - kbmLatN(b); reason = 'cheapest healthy match' }
      else if (priority === 'quality') { cmp = (a, b) => hr(a) - hr(b) || b.intel - a.intel || kbmPri(a) - kbmPri(b); reason = 'best benchmark score' }
      else if (needIdx === 0) { cmp = (a, b) => hr(a) - hr(b) || kbmLatN(a) - kbmLatN(b); reason = 'fastest healthy match' }
      else if (needIdx === last) { cmp = (a, b) => hr(a) - hr(b) || b.intel - a.intel || kbmPri(a) - kbmPri(b); reason = 'most capable, cheapest among equals' }
      else { cmp = (a, b) => hr(a) - hr(b) || Math.abs(a.intel - 2) - Math.abs(b.intel - 2) || kbmPri(a) - kbmPri(b); reason = 'best capability / price balance' }
      return { sorted: avail.slice().sort(cmp), reason: reason }
    }
    // KB-REPLACE-BEGIN
    // A model that stopped answering, replaced by an equivalent one (mockup « A role fails: alert, and an optional automatic replacement »).
    // Everything in this block is pure: the Roles tab hands it its rows and writes the result itself, in one `kybers/save`.
    const KB_REPLACE_ORDER = ['plan', 'kybernos', 'key', 'local']
    // A replacement on a priced route may cost up to a quarter more per million tokens (input + output) than the model it replaces; beyond that it is only proposed.
    const KB_REPLACE_BAND = 1.25
    // A role is not replaced twice by itself within this many hours: a model that fails right after being chosen is not swapped again in a loop.
    const KB_REPLACE_COOLDOWN_H = 6
    const KB_REPLACE_KEEP = 30
    const kbReplaceCost = (m) => ((m !== null && m !== undefined && typeof m.priceIn === 'number' && typeof m.priceOut === 'number') ? m.priceIn + m.priceOut : null)
    // Is `m` within the price band of `old`? A plan model has no per-token price and always is; so is any model when either price is unknown.
    const kbReplaceInBand = (m, old, kindOf) => {
      if (kindOf(m) === 'plan') return true
      const a = kbReplaceCost(m)
      const b = kbReplaceCost(old)
      if (a === null || b === null) return true
      return a <= b * KB_REPLACE_BAND + 1e-9
    }
    /** The best replacement among `cands` (rows that match the role and are not down). Routes in KB_REPLACE_ORDER; on a route the same model when it is there, else
     *  the best ranked (`rank(list)` returns the list best first, `kindOf(row)` the route kind). `old` is the failed model's row, or null for no price band.
     *  Returns null, or { model, kind, same, overBand }: `overBand` is true when nothing within the band exists, so the proposal must not be applied by itself. */
    const kbReplaceBest = (spec) => {
      const cands = Array.isArray(spec.cands) ? spec.cands : []
      const tail = (id) => String(id).toLowerCase().split('/').pop()
      const declared = (spec.declared === undefined || spec.declared === null) ? '' : tail(spec.declared)
      const pass = (banded) => {
        for (const k of KB_REPLACE_ORDER) {
          let inK = cands.filter((m) => spec.kindOf(m) === k)
          if (banded === true) inK = inK.filter((m) => kbReplaceInBand(m, spec.old, spec.kindOf))
          if (inK.length === 0) continue
          const same = (declared !== '') ? inK.find((m) => tail(m.id) === declared) : undefined
          const best = (same !== undefined) ? same : (spec.rank(inK)[0] || null)
          if (best !== null) return { model: best, kind: k, same: (same !== undefined), overBand: (banded !== true) }
        }
        return null
      }
      return pass(true) || pass(false)
    }
    /** Why a probe failed, from its note: 'key' when the provider turned the key down (another model on that key would fail the same way), else 'other'.
     *  A convention read from the wording, not a measurement. */
    const kbReplaceCause = (note) => {
      const t = String(note === undefined || note === null ? '' : note)
      return /\b(401|403)\b|unauthori[sz]ed|forbidden|invalid[ _-]*(api[ _-]*)?key|incorrect[ _-]*(api[ _-]*)?key|no api key|api[ _-]*key[^.]{0,20}(missing|rejected|revoked|expired|invalid)|key[ _-]*(was |is )?(rejected|revoked|expired)/i.test(t) ? 'key' : 'other'
    }
    const kbReplacePair = (provider, model) => String(provider === undefined || provider === null ? '' : provider).toLowerCase() + '|' + String(model === undefined || model === null ? '' : model).toLowerCase()
    /** May this failed role be replaced without asking? { auto, why }; why is '' when it may, else 'workspace' | 'key' | 'held' | 'recent' | 'none' | 'price'.
     *  `log` is the whole journal; `held` is true when the person undid a replacement of this very failure; `now` is a time in ms. */
    const kbReplaceDecide = (spec) => {
      if (spec.rootId === 'workspace') return { auto: false, why: 'workspace' }
      if (spec.cause === 'key') return { auto: false, why: 'key' }
      if (spec.held === true) return { auto: false, why: 'held' }
      const sg = spec.suggestion
      if (sg === null || sg === undefined) return { auto: false, why: 'none' }
      if (sg.overBand === true) return { auto: false, why: 'price' }
      const cool = KB_REPLACE_COOLDOWN_H * 3600 * 1000
      const recent = (Array.isArray(spec.log) ? spec.log : []).some((e) => e.id === spec.id && e.by === 'auto' && (spec.now - Date.parse(e.at)) < cool)
      if (recent === true) return { auto: false, why: 'recent' }
      return { auto: true, why: '' }
    }
    const KB_REPLACE_WHY = {
      workspace: 'the team lives in the project folder, so nothing changes without you',
      key: 'its key was refused: another model on the same key would fail the same way, so the key comes first',
      held: 'you undid the last replacement',
      recent: 'it was just replaced and failed again',
      price: 'the closest equivalent costs more than a quarter above the old model',
      none: 'no equivalent model is reachable'
    }
    /** The journal of changes, newest first. An entry: { n, id, name, from: { provider, model }, to: { provider, model }, by: 'auto' | 'you', at: ISO, undone? }. */
    const kbReplaceLogAdd = (log, entries) => entries.concat(Array.isArray(log) ? log : []).slice(0, KB_REPLACE_KEEP)
    /** The entries still in force: not undone, and the role still runs on the replacement (a change made by hand since drops it from the list). */
    const kbReplaceActive = (log, currentOf) => (Array.isArray(log) ? log : []).filter((e) => {
      if (e.undone === true) return false
      const c = currentOf(e.id)
      return c !== null && c !== undefined && kbReplacePair(c.provider, c.model) === kbReplacePair(e.to.provider, e.to.model)
    })
    /** Undo entry `n`: { log, restore } where `restore` is { id, provider, model, fallback } to write back, or null when the role no longer runs on the replacement. The entry is marked undone either way. */
    const kbReplaceUndo = (log, n, current) => {
      const list = Array.isArray(log) ? log : []
      const e = list.find((x) => x.n === n)
      if (e === undefined) return { log: list, restore: null }
      const next = list.map((x) => (x.n === n ? Object.assign({}, x, { undone: true }) : x))
      const same = (current !== null && current !== undefined && kbReplacePair(current.provider, current.model) === kbReplacePair(e.to.provider, e.to.model))
      return { log: next, restore: same ? { id: e.id, provider: e.from.provider, model: e.from.model, fallback: (typeof e.from.fallback === 'string' ? e.from.fallback : '') } : null }
    }
    /** The failures as one signature: the banner dismissed for this signature comes back only when the set of failures changes. */
    const kbReplaceSig = (failed) => failed.map((f) => f.id + '@' + kbReplacePair(f.provider, f.model)).sort().join(',')
    /** The banner of the Roles tab: null, { kind: 'fail', failed, sig, reasons } (roles that cannot run, with the reasons nothing was changed by itself) or
     *  { kind: 'moved', entries, auto } (changes of the last day not yet dismissed). `failed` rows carry `why` (as kbReplaceDecide, '' when the switch is off). */
    const kbReplaceBanner = (spec) => {
      const failed = Array.isArray(spec.failed) ? spec.failed : []
      const sig = kbReplaceSig(failed)
      if (failed.length > 0 && spec.dismissed !== sig) return { kind: 'fail', failed: failed, sig: sig, reasons: failed.map((f) => f.why).filter((w, i, a) => w !== '' && a.indexOf(w) === i) }
      const since = Math.max(Number(spec.movedAfter) || 0, spec.now - 24 * 3600 * 1000)
      const entries = (Array.isArray(spec.active) ? spec.active : []).filter((e) => Date.parse(e.at) > since)
      if (entries.length > 0) return { kind: 'moved', entries: entries, auto: entries.every((e) => e.by === 'auto') }
      return null
    }
    // KB-REPLACE-END
    // Visages dessinés de la maquette (trois patrons), palette par index : le
    // vrai portrait prend sa place dès qu'il existe.
    const kbmFaceParts = (idx, v) => {
      const short = 'M20 27c0-10 5-15 12-15s12 5 12 15c-2-5-6-8-12-8s-10 3-12 8z'
      const long = 'M19 31c0-12 6-19 13-19s13 7 13 19v15c-3-1-5-8-5-15-2-5-5-7-8-7s-6 2-8 7c0 7-2 14-5 15z'
      const glasses = 'M22 27.5h7v4.5h-7zM35 27.5h7v4.5h-7zM29 29.5h6'
      const bgs = ['#E6EEF8', '#EEF1E6', '#F5E9EF', '#F6EEDC']
      const skins = ['#E8B894', '#EBC3A0', '#C98F6B', '#D9A87E']
      const hairs = ['#3B2A1E', '#BDBDBD', '#2A1B14', '#4A342A']
      const shirts = ['#4A6FA5', '#1F2A44', '#5B7DB1', '#3B4A6B']
      const i = ((Number(idx) || 0) % 4 + 4) % 4
      const vv = ((Number(v) || 0) % 2 + 2) % 2
      return { bg: bgs[(i + vv) % bgs.length], skin: skins[i], hair: hairs[i], hairD: (i % 2 === 0 ? short : long), shirt: shirts[i], glassesD: (i === 0 ? glasses : '') }
    }
    // Une ligne modèle façon maquette, à partir d'une ligne réelle.
    const kbmDetailOf = (m, type, checking) => {
      const iconsOf = (keys, defs) => defs.filter((x) => keys.indexOf(x.k) >= 0).map((x) => ({ d: x.d, c: x.c, tint: kbmTint(x.c), label: x.label.replace(/ (in|out)$/, '') }))
      const priceLabel = (typeof m.priceLabel === 'string') ? m.priceLabel : (typeof m.price === 'number' ? KBM_PRICE_L[m.price] : '')
      return Object.assign({
        id: m.id, provider: m.provider, priceLabel: priceLabel, latencyLabel: kbmLat(m.latency),
        inIcons: iconsOf(m.in, KBM_DEF_INPUTS),
        outIcons: m.out.length > 0 ? iconsOf(m.out, KBM_DEF_OUTPUTS) : [{ d: KBM_I.layers, c: '#0F7B5F', tint: kbmTint('#0F7B5F'), label: type === 'Rerank' ? 'Scores' : 'Vectors' }],
        capRows: KBM_DEF_CAPS.map((c) => { const has = m.caps.indexOf(c.k) >= 0; return { d: c.d, c: (has ? c.c : '#C7C7C9'), label: c.label, style: (has ? 'color: #16161A;' : 'color: #B0B0B3; text-decoration: line-through;') } }),
        hasBench: (m.aa !== null && m.aa !== undefined), noBench: (m.aa === null || m.aa === undefined),
        aaScore: (m.aa ? m.aa.score : ''), aaRows: (m.aa ? m.aa.rows.map((kv) => ({ k: kv[0], v: kv[1] })) : []),
        blScore: (m.bl ? m.bl.score : ''), blRows: (m.bl ? m.bl.rows.map((kv) => ({ k: kv[0], v: kv[1] })) : []),
        benchFoot: m.foot || '', note: m.info || ''
      }, kbmHealth(m.health, checking))
    }
    // Type de la maquette déduit du modèle réel (modalités models.dev, sinon
    // l'identifiant) — jamais inventé au-delà de ce que ces sources disent.
    const kbmTypeOf = (id, pr) => {
      const slug = String(id).toLowerCase()
      const out = (pr !== null && pr !== undefined && pr.mods !== null && Array.isArray(pr.mods.output) === true) ? pr.mods.output : []
      if (/whisper|transcribe|speech-to-text|stt|parakeet/.test(slug)) return 'Transcription'
      if (/guard|moderat/.test(slug)) return 'Safety'
      if (/rerank/.test(slug)) return 'Rerank'
      if (/embed|bge-|gte-|nomic|text-embedding/.test(slug)) return 'Embedding'
      if (/jev|choice|noul/.test(slug)) return 'Decision'
      if (out.indexOf('image') >= 0 || /image|flux|sdxl|seedream|dall|wan2/.test(slug)) return 'Image'
      if (out.indexOf('video') >= 0 || /video|ltx|veo|sora|kling/.test(slug)) return 'Video'
      if (out.length === 1 && out[0] === 'audio') return 'Speech'
      if (/tts|kokoro|piper|supertonic/.test(slug)) return 'Speech'
      return 'Chat'
    }
    const kbmFmtN = (v) => (v === null || v === undefined ? '—' : (v < 1 ? v.toFixed(2) : v.toFixed(1)))
    // Catalogue réel (provider → modèles) → ligne façon maquette. Capacités et
    // modalités : models.dev (kbPriceOf). Benchs : AA (kbAaOf). Santé : probe
    // réel passé dans `healthMap` (clé `provider|modèle`).
    const kbmRowOf = (pid, mm, healthMap) => {
      const id = String(mm.id)
      const prov = String(pid)
      const pr = (typeof kbPriceOf === 'function') ? kbPriceOf(prov, id) : null
      const aa = (typeof kbAaOf === 'function') ? kbAaOf(id) : null
      const type = kbmTypeOf(id, pr)
      const modsIn = (pr !== null && pr.mods !== null && Array.isArray(pr.mods.input) === true) ? pr.mods.input : []
      const modsOut = (pr !== null && pr.mods !== null && Array.isArray(pr.mods.output) === true) ? pr.mods.output : []
      const capsB = (pr !== null && pr.caps !== null && pr.caps !== undefined) ? pr.caps : {}
      const inKeys = []
      if (modsIn.length > 0) {
        for (const mi of modsIn) {
          if (mi === 'text') inKeys.push('text')
          else if (mi === 'image') inKeys.push('vision')
          else if (mi === 'video') inKeys.push('video')
          else if (mi === 'audio') inKeys.push('audio')
        }
      } else {
        inKeys.push('text')
        if (mm !== null && mm !== undefined && mm.image === true) inKeys.push('vision')
      }
      const outKeys = []
      if (modsOut.length > 0) {
        for (const mo of modsOut) {
          if (mo === 'text') outKeys.push('text')
          else if (mo === 'audio') outKeys.push('audio')
          else if (mo === 'image') outKeys.push('image')
          else if (mo === 'video') outKeys.push('video')
        }
        if (capsB.structured === true) outKeys.push('structured')
      } else if (type === 'Image') outKeys.push('image')
      else if (type === 'Video') outKeys.push('video')
      else if (type === 'Speech') outKeys.push('audio')
      else outKeys.push('text')
      const capsKeys = []
      if (capsB.tool === true) capsKeys.push('tools')
      if (capsB.reasoning === true) capsKeys.push('reasoning')
      if (capsB.structured === true) capsKeys.push('json')
      if (capsB.temperature === true) capsKeys.push('temp')
      if (inKeys.indexOf('audio') >= 0 || modsOut.indexOf('audio') >= 0) capsKeys.push('audio')
      // « web » : models.dev n'expose pas la recherche web — jamais coché ici.
      const hasPrice = (pr !== null && (pr.in !== null || pr.out !== null))
      const priceTier = hasPrice ? ((pr.in === 0 && pr.out === 0) ? 0 : ((pr.in !== null && pr.in < 1) ? 1 : ((pr.in !== null && pr.in < 5) ? 2 : 3))) : null
      const priceStr = hasPrice ? ('$' + kbmFmtN(pr.in) + '/$' + kbmFmtN(pr.out)) : ''
      const latency = (aa !== null && typeof aa.ttft === 'number') ? Math.round(aa.ttft * 1000) : null
      const intel = (aa !== null && typeof aa.aa === 'number') ? Math.max(0, Math.min(3, Math.round(aa.aa / 25))) : (pr !== null ? 1 : 0)
      const footParts = []
      if (hasPrice) footParts.push('$' + kbmFmtN(pr.in) + ' in · $' + kbmFmtN(pr.out) + ' out per M tokens')
      if (aa !== null && typeof aa.tps === 'number') footParts.push(String(aa.tps) + ' tok/s')
      if (aa !== null && typeof aa.ttft === 'number') footParts.push('first token ' + String(aa.ttft) + ' s')
      const infoBits = []
      if (pr !== null && typeof pr.ctx === 'number') infoBits.push('ctx ' + (pr.ctx >= 1000 ? String(Math.round(pr.ctx / 1000)) + 'k' : String(pr.ctx)))
      if (pr !== null && typeof pr.maxOut === 'number') infoBits.push('max out ' + (pr.maxOut >= 1000 ? String(Math.round(pr.maxOut / 1000)) + 'k' : String(pr.maxOut)))
      if (pr !== null && typeof pr.knowledge === 'string') infoBits.push('knowledge ' + pr.knowledge)
      if (pr !== null && typeof pr.released === 'string') infoBits.push('released ' + pr.released)
      if (mm !== null && mm !== undefined && mm.image === true) infoBits.push('vision input')
      const hKey = prov.toLowerCase() + '|' + id.toLowerCase()
      return {
        id: id, provider: prov, type: type,
        in: inKeys, out: outKeys, caps: capsKeys, capsKnown: (pr !== null && pr.caps !== null && pr.caps !== undefined),
        price: priceTier, priceLabel: (hasPrice ? (priceTier === 0 ? 'free / local' : null) : ''),
        priceIn: (pr !== null && typeof pr.in === 'number') ? pr.in : null, priceOut: (pr !== null && typeof pr.out === 'number') ? pr.out : null,
        short: [(aa !== null && typeof aa.aa === 'number') ? 'AA ' + String(aa.aa) : '', priceStr].filter((x) => x !== '').join(' · '),
        latency: latency, intel: intel,
        health: (healthMap !== null && healthMap !== undefined && typeof healthMap[hKey] === 'string') ? healthMap[hKey] : 'none',
        aa: (aa !== null && typeof aa.aa === 'number') ? {
          score: String(aa.aa),
          rows: [
            ['Intelligence', String(aa.aa)],
            ['Coding', (aa.coding !== null && aa.coding !== undefined) ? String(aa.coding) : '—'],
            ['Math', (aa.math !== null && aa.math !== undefined) ? String(aa.math) : '—'],
            ['Output tok/s', (typeof aa.tps === 'number') ? String(aa.tps) + ' t/s' : '—'],
            ['First token', (typeof aa.ttft === 'number') ? String(aa.ttft) + ' s' : '—']
          ]
        } : null,
        bl: null,
        foot: footParts.join(' · '), info: infoBits.join(' · ')
      }
    }
    // Modèles image réels (`/kybernos/image-models`) → même forme de ligne.
    const kbmRowImg = (m) => {
      const price = (m !== null && m !== undefined && typeof m.price === 'number') ? m.price : null
      const probe = (m !== null && m !== undefined && typeof m.probe === 'string') ? m.probe : null
      return {
        id: String(m.id), provider: String((m !== null && m !== undefined && m.provider !== null && m.provider !== undefined) ? m.provider : '—'), type: 'Image',
        in: ['text', 'vision'], out: ['image'], caps: [], capsKnown: false,
        price: null, priceLabel: (price !== null ? ('$' + price.toFixed(2) + ' / image') : ''),
        short: (price !== null ? ('≈ $' + price.toFixed(2) + ' / image') : ''),
        latency: null, intel: 1,
        health: (probe === 'ok' ? 'healthy' : (probe === 'fail' ? 'down' : 'none')),
        aa: null, bl: null,
        foot: [(price !== null ? '$' + price.toFixed(2) + ' per image' : ''), (probe === 'ok' || probe === 'fail') ? 'probe ' + probe : ''].filter((x) => x !== '').join(' · '),
        info: (probe === 'ok' || probe === 'fail') ? ('Probe ' + probe + ' · ' + String((m !== null && m !== undefined && typeof m.attempts === 'number') ? m.attempts : 0) + ' attempts') : ''
      }
    }
    // Préférences locales de l'onglet (ce que le host ne persiste pas).
    const kbmPrefsGet = (key) => {
      try {
        if (typeof localStorage !== 'undefined' && localStorage !== null) {
          const raw = localStorage.getItem(key)
          if (raw !== null && raw !== undefined) {
            const c = JSON.parse(raw)
            if (c !== null && typeof c === 'object') return c
          }
        }
      } catch (e) { /* localStorage illisible : repartir à vide */ }
      return {}
    }
    const kbmPrefsSet = (key, value) => {
      try {
        if (typeof localStorage !== 'undefined' && localStorage !== null) localStorage.setItem(key, JSON.stringify(value))
      } catch (e) { /* quota */ }
      return value
    }
    // Styles de base + classes de la maquette (préfixées kbm- pour ne pas
    // percuter le thème de l'app) — règles reprises telles quelles.
    const KBM_CSS = `
.kbm-root{--kbm-text:light-dark(#16161A,#ECECEF);--kbm-text-2:light-dark(#3F3F46,#C9CCD2);--kbm-text-3:light-dark(#55555A,#ADB0B7);--kbm-text-4:light-dark(#77777B,#979AA1);--kbm-text-5:light-dark(#9A9A9E,#8A8D94);--kbm-text-6:light-dark(#B0B0B3,#6E7178);--kbm-disabled:light-dark(#D6D6D8,#4A4E56);--kbm-on-strong:light-dark(#FFFFFF,#141519);--kbm-bg:light-dark(#FFFFFF,#1B1D22);--kbm-bg-2:light-dark(#FAFAFA,#23262C);--kbm-bg-3:light-dark(#F3F3F4,#262930);--kbm-bg-4:light-dark(#F7F7F8,#202329);--kbm-strong:light-dark(#16161A,#E8E9EC);--kbm-track:light-dark(#D6D6D8,#33363D);--kbm-border:light-dark(#E4E4E4,#2C2F36);--kbm-border-2:light-dark(#EEEEEE,#2E3138);--kbm-border-3:light-dark(#C7C7C9,#3A3E46);--kbm-line:light-dark(#F3F3F4,#24262C);--kbm-accent:light-dark(#C33543,#E2596A);--kbm-accent-soft:light-dark(#FDF4F5,#2A1C21);--kbm-amber:light-dark(#B45309,#E0A458);--kbm-amber-bg:light-dark(#FFFBEB,#2A2312);--kbm-violet:light-dark(#7C3AED,#A78BFA);--kbm-violet-bg:light-dark(#F5F3FF,#221D33);--kbm-panel-dark:light-dark(#1F1F22,#232529);--kbm-panel-text:light-dark(#F4F4F5,#ECECEF);--kbm-tip-bg:light-dark(#16161A,#33363D);--kbm-tip-text:light-dark(#FFFFFF,#ECECEF);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:var(--kbm-text);background:var(--kbm-bg)}
.kbm-root button:not(.kb8-primary):not(.kb6-tb-ghost):not(.kb6-tb-vbtn):not(.kb6-pgbtn):not(.kb-favbtn):not(.kbm-upd-apply):not(.kbm-pill-strong):not(.kbm-pk-use):not(.kbm-rc-opt):not(.kb9m *){font-family:inherit;color:var(--kbm-text)}
.kbm-root .kbm-upd-apply,.kbm-root .kbm-pill-strong{font-family:inherit}
.kbm-root button:focus-visible,.kbm-root input:focus-visible{outline:2px solid var(--kbm-accent);outline-offset:1px}
.kbm-root input::placeholder{color:var(--kbm-text-5)}
.kbm-root .kbm-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.kbm-root svg[stroke="#16161A" i],.kbm-root path[stroke="#16161A" i]{stroke:var(--kbm-text)}
.kbm-root .kbm-tip{position:relative;display:inline-flex;align-items:center;left:auto;right:auto;top:auto;bottom:auto;transform:none;z-index:auto;opacity:1;transition:none;pointer-events:auto;width:auto;max-width:none;margin:0;padding:0;border:0;border-radius:0;background:none;box-shadow:none;color:inherit;font:inherit;line-height:normal;white-space:normal;text-align:left}
.kbm-root .kbm-tipbox{display:none;position:absolute;bottom:calc(100% + 8px);left:50%;transform:translateX(-50%);z-index:40;background:var(--kbm-tip-bg);color:var(--kbm-tip-text);font-size:12px;font-weight:500;line-height:1.45;padding:6px 9px;border-radius:7px;white-space:nowrap;pointer-events:none;box-shadow:0 8px 24px rgba(0,0,0,.18);text-align:left}
.kbm-root .kbm-tip:hover>.kbm-tipbox,.kbm-root .kbm-tip:focus-within>.kbm-tipbox{display:block}
.kbm-root .kbm-tipbox.card{white-space:normal;width:320px;background:var(--kbm-bg);color:var(--kbm-text);border:1px solid var(--kbm-border);padding:14px;border-radius:10px;font-weight:400}
.kbm-root .kbm-tipbox.right{left:auto;right:0;transform:none}
.kbm-root .kbm-tipbox.left{left:0;transform:none}
.kbm-root .kbm-tipbox.below{bottom:auto;top:calc(100% + 8px)}
.kbm-root .kbm-ico-btn:hover{background:var(--kbm-bg-3) !important}
.kbm-root .kbm-pill:hover{background:var(--kbm-bg-2)}
@keyframes kbm-pulse{0%,100%{opacity:1}50%{opacity:.45}}
.kbm-root .kbm-busy{animation:kbm-pulse 1s ease-in-out infinite}
.kbm-root{--kbm-ok:light-dark(#15803D,#4ADE80);--kbm-warn:light-dark(#A15C07,#F0B24B);--kbm-bad:light-dark(#B91C1C,#F87171)}
.kbm-root .kbm-cb{position:relative;flex:1 1 0;min-width:0;container-type:inline-size;container-name:kbmcb}
.kbm-root .kbm-cb-field{position:relative;display:flex;align-items:center;gap:8px;height:38px;padding:0 34px 0 12px;border:1px solid var(--kbm-border);border-radius:9px;background:var(--kbm-bg);cursor:text;min-width:0}
.kbm-root .kbm-cb.open .kbm-cb-field{border-color:var(--kbm-border-3)}
.kbm-root .kbm-cb-field:focus-within{outline:2px solid var(--kbm-accent);outline-offset:1px}
.kbm-root .kbm-cb.dis .kbm-cb-field{background:var(--kbm-bg-2);cursor:default}
.kbm-root .kbm-cb-input{position:absolute;inset:0;width:100%;height:100%;box-sizing:border-box;border:0;background:transparent;padding:0 34px 0 12px;font:inherit;font-size:13px;color:var(--kbm-text);border-radius:9px}
.kbm-root .kbm-cb-input:focus-visible{outline:none}
.kbm-root .kbm-cb-cur{display:flex;align-items:center;gap:8px;min-width:0;flex:1 1 auto;pointer-events:none;overflow:hidden;white-space:nowrap}
.kbm-root .kbm-cb-none{color:var(--kbm-text-5);font-size:13px}
.kbm-root .kbm-cb-lock{position:relative;font-size:11.5px;color:var(--kbm-text-5);white-space:nowrap;pointer-events:none}
.kbm-root .kbm-cb-chev{position:absolute;right:10px;top:50%;transform:translateY(-50%);display:flex;color:var(--kbm-text-5);pointer-events:none}
.kbm-root .kbm-cb-pop{position:absolute;z-index:30;left:0;right:0;min-width:min(340px,calc(100vw - 32px));top:calc(100% + 4px);display:grid;grid-template-columns:minmax(0,1fr);background:var(--kbm-bg);border:1px solid var(--kbm-border);border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.16);overflow:hidden}
@container kbmcb (min-width:640px){.kbm-root .kbm-cb-pop.hascard{grid-template-columns:minmax(0,1.35fr) minmax(0,1fr)}.kbm-root .kbm-cb-pop.hascard .kbm-cb-card{border-top:0;border-left:1px solid var(--kbm-border)}}
.kbm-root .kbm-cb-list{max-height:300px;overflow-y:auto;overflow-x:hidden;padding:4px;min-width:0}
.kbm-root .kbm-cb-grp{display:flex;justify-content:space-between;padding:8px 8px 3px;font-size:11.5px;color:var(--kbm-text-5)}
.kbm-root .kbm-cb-opt{display:flex;align-items:center;gap:8px;min-height:32px;padding:4px 8px;border-radius:7px;cursor:pointer;min-width:0}
.kbm-root .kbm-cb-opt.act{background:var(--kbm-bg-3)}
.kbm-root .kbm-cb-opt.sel{background:var(--kbm-accent-soft)}
.kbm-root .kbm-cb-opt.dis{opacity:.55;cursor:not-allowed}
.kbm-root .kbm-cb-id{font-size:12.5px;white-space:nowrap;color:var(--kbm-text)}
.kbm-root .kbm-cb-prov{font-size:12px;color:var(--kbm-text-5);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.kbm-root .kbm-cb-type{font-size:10px;padding:1px 6px;border-radius:4px;border:1px solid var(--kbm-border);color:var(--kbm-text-4)}
.kbm-root .kbm-cb-fill{flex:1 1 auto}
.kbm-root .kbm-cb-metric{font-size:11.5px;color:var(--kbm-text-4);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:0 1 auto}
.kbm-root .kbm-cb-dot{width:7px;height:7px;border-radius:50%;flex:0 0 auto;background:var(--kbm-text-6)}
.kbm-root .kbm-cb-dot.healthy{background:var(--kbm-ok)}
.kbm-root .kbm-cb-dot.degraded{background:var(--kbm-warn)}
.kbm-root .kbm-cb-dot.down{background:var(--kbm-bad)}
.kbm-root .kbm-cb-empty{padding:10px 8px;font-size:12.5px;color:var(--kbm-text-5)}
.kbm-root .kbm-cb-card{border-top:1px solid var(--kbm-border);padding:12px 14px;background:var(--kbm-bg-2);min-width:0}
.kbm-root .kbm-cb-cardin{display:flex;flex-direction:column;min-width:0}
.kbm-root .kbm-cb-ct{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.kbm-root .kbm-cb-cid{font-size:13px;font-weight:600;overflow-wrap:anywhere}
.kbm-root .kbm-cb-h{font-size:11px;white-space:nowrap;color:var(--kbm-text-4)}
.kbm-root .kbm-cb-h.h-healthy{color:var(--kbm-ok)}
.kbm-root .kbm-cb-h.h-degraded{color:var(--kbm-warn)}
.kbm-root .kbm-cb-h.h-down{color:var(--kbm-bad)}
.kbm-root .kbm-cb-csub{margin-top:2px;font-size:11.5px;color:var(--kbm-text-5)}
.kbm-root .kbm-cb-mods{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;margin-top:10px;font-size:12px;color:var(--kbm-text-3)}
.kbm-root .kbm-cb-mod{display:inline-flex;align-items:center;gap:4px}
.kbm-root .kbm-cb-arrow{color:var(--kbm-text-6)}
.kbm-root .kbm-cb-caps{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 10px;margin-top:10px;font-size:12px}
.kbm-root .kbm-cb-cap{display:inline-flex;align-items:center;gap:5px;color:var(--kbm-text)}
.kbm-root .kbm-cb-cap.off{color:var(--kbm-text-6);text-decoration:line-through}
.kbm-root .kbm-cb-bench{margin-top:10px;padding-top:8px;border-top:1px solid var(--kbm-line);font-size:12px}
.kbm-root .kbm-cb-bh{display:flex;justify-content:space-between;gap:8px}
.kbm-root .kbm-cb-bg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px 12px;margin-top:6px;color:var(--kbm-text-4)}
.kbm-root .kbm-cb-kv{display:flex;justify-content:space-between;gap:6px}
.kbm-root .kbm-cb-kv .kbm-mono{color:var(--kbm-text)}
.kbm-root .kbm-cb-foot2{margin-top:10px;font-size:11px;line-height:1.45;color:var(--kbm-text-4)}
.kbm-root .kbm-cb-foot{grid-column:1/-1;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:7px 12px;border-top:1px solid var(--kbm-line);font-size:12px;color:var(--kbm-text-5)}
.kbm-root .kbm-cb-link{border:0;background:none;padding:0;font-size:12px;color:var(--kbm-accent);cursor:pointer;text-decoration:underline}
.kbm-root .kbm-cb-keys{margin-left:auto;font-size:11px}
@media (max-width:620px){.kbm-root .kbm-cb-keys{display:none}}
@container kbmcb (max-width:300px){.kbm-root .kbm-cb-field .kbm-cb-prov,.kbm-root .kbm-cb-field .kbm-cb-metric{display:none}}
.kbm-root .kbm-mf{display:flex;flex-direction:column;gap:8px;min-width:0}
.kbm-root .kbm-mf-row{display:flex;align-items:center;gap:10px;min-width:0}
.kbm-root .kbm-mf-lab{flex:0 0 64px;font-size:11.5px;color:var(--kbm-text-5)}
.kbm-root .kbm-mf-probe{flex:0 0 auto;height:30px;padding:0 11px;border-radius:8px;border:1px solid var(--kbm-border);background:var(--kbm-bg);font-size:12px;color:var(--kbm-text-3);cursor:pointer;display:inline-flex;align-items:center;gap:6px}
@container kbmcol (max-width:600px){.kbm-root .kbm-mf-row{flex-wrap:wrap}.kbm-root .kbm-mf-lab{flex-basis:100%}.kbm-root .kbm-cb{flex:1 1 200px}}
.kbm-root .kbm-rsec{border:1px solid var(--kbm-border-2);border-radius:10px;background:var(--kbm-bg);min-width:0}
.kbm-root .kbm-rsec-h{display:flex;align-items:center;gap:10px;width:100%;padding:9px 12px;border:0;background:transparent;text-align:left;cursor:pointer;min-width:0;border-radius:10px}
.kbm-root .kbm-rsec-chev{display:flex;color:var(--kbm-text-5);flex:0 0 auto}
.kbm-root .kbm-rsec-t{flex:0 0 auto;font-size:12px;font-weight:600;color:var(--kbm-text-3)}
.kbm-root .kbm-rsec-s{flex:1 1 auto;min-width:0;font-size:12.5px;color:var(--kbm-text-5);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbm-rc{display:flex;flex-direction:column;gap:12px}
.kbm-rc-acts{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
.kbm-root .kbm-rc-call{display:flex;align-items:flex-start;gap:10px;text-align:left;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:none;color:var(--dsw-alias-label-primary);cursor:pointer;font:inherit}
.kbm-root .kbm-rc-call:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kbm-rc-call svg{flex:none;width:16px;height:16px;margin-top:2px}
.kbm-rc-call>span{display:flex;flex-direction:column;gap:2px;min-width:0}
.kbm-rc-call strong{font-size:13px;font-weight:600}
.kbm-rc-call span span{font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbm-rc-face{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kbm-rc-seg{display:flex;flex-wrap:wrap;gap:6px}
.kbm-root .kbm-rc-opt{padding:4px 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer}
.kbm-root .kbm-rc-opt.on{border-color:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary);font-weight:600}
.kbm-rc-note{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kbm-root .kbm-rsec-b{padding:2px 12px 14px;min-width:0}
.kbm-root .kbm-col{container-type:inline-size;container-name:kbmcol}
@container kbmcol (max-width:860px){.kbm-root .kbm-faces,.kbm-root .kbm-mgrid{grid-template-columns:minmax(0,1fr) !important}}
.kbm-root .kbm-rsec-b [role=group]{flex-wrap:wrap}
.kbm-root [role=group][aria-label="Model type"]{flex-wrap:wrap}
.kbm-root div:has(>[role=group][aria-label="Model type"]){flex-wrap:wrap}
.kbm-root [role=group][aria-label="Tier"],.kbm-root div:has(>[role=group][aria-label="Tier"]){flex-wrap:wrap}
.kbm-root .kbm-upd-note{margin:0;font-size:12px;line-height:1.5;color:var(--kbm-text-4)}
.kbm-root .kbm-upd-row{display:grid;grid-template-columns:minmax(120px,.7fr) minmax(0,1fr) minmax(0,1.5fr);gap:6px 14px;align-items:start;padding:10px 0;border-top:1px solid var(--kbm-line)}
.kbm-root .kbm-upd-row.off{opacity:.55}
.kbm-root .kbm-upd-who{display:flex;align-items:center;gap:8px;min-width:0;padding-top:9px}
.kbm-root .kbm-upd-name{font-size:13.5px;font-weight:600;overflow-wrap:anywhere}
.kbm-root .kbm-upd-cur{font-size:11.5px;color:var(--kbm-text-4);padding-top:11px;overflow-wrap:anywhere}
.kbm-root .kbm-upd-to{display:flex;flex-direction:column;gap:4px;min-width:0}
.kbm-root .kbm-upd-why{font-size:11.5px;color:var(--kbm-text-5)}
.kbm-root .kbm-upd-f{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.kbm-root .kbm-upd-f .kbm-pill{height:34px;padding:0 14px;border-radius:9px;border:1px solid var(--kbm-border);background:var(--kbm-bg);font-size:13px;color:var(--kbm-text-3);cursor:pointer}
.kbm-root .kbm-upd-apply{height:34px;padding:0 16px;border:0;border-radius:9px;background:var(--kbm-strong);color:var(--kbm-on-strong);font-size:13px;font-weight:600;cursor:pointer}
.kbm-root .kbm-upd-apply:disabled{background:var(--kbm-disabled);cursor:not-allowed}
@container kbmcol (max-width:700px){.kbm-root .kbm-upd-row{grid-template-columns:minmax(0,1fr)}.kbm-root .kbm-upd-who,.kbm-root .kbm-upd-cur{padding-top:0}}
.kbm-root .kbm-lnk{border:0;background:none;padding:0;color:var(--kbm-text-4);text-decoration:underline;text-underline-offset:2px;font:inherit;cursor:pointer}
.kbm-root .kbm-lnk:hover{color:var(--kbm-text)}
.kbm-root .kbm-cb-lab{flex:none;font-size:12px;color:var(--kbm-text-5);pointer-events:none}
.kbm-root .kbm-mhead{display:flex;align-items:center;justify-content:space-between;gap:12px 16px;flex-wrap:wrap;margin-top:4px}
.kbm-root .kbm-mhead .kb6-toolbar{margin:0}
.kbm-root .kbm-mtitle{display:flex;align-items:baseline;gap:4px 12px;flex-wrap:wrap}
.kbm-root .kbm-mtitle h2{margin:0;font-size:18px;font-weight:700}
.kbm-root .kbm-mtag{font-size:12px;color:var(--kbm-text-5)}
.kbm-root .kbm-gear{position:relative;flex:0 0 auto}
.kbm-root .kbm-gear-dot{position:absolute;top:7px;right:7px;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-error-primary);box-shadow:0 0 0 2px var(--dsw-alias-bg-layer-1)}
.kbm-root .kbm-gear-pop{position:absolute;z-index:40;right:0;top:calc(100% + 8px);width:360px;max-width:calc(100vw - 32px);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:14px;box-shadow:0 14px 36px rgba(0,0,0,.22);padding:16px;color:var(--dsw-alias-label-primary)}
.kbm-root .kbm-mmp{display:flex;flex-direction:column;gap:12px}
.kbm-root .kbm-ms{display:flex;flex-direction:column;gap:14px}
.kbm-root .kbm-ms-card{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:18px 18px 16px;background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:10px}
.kbm-root .kbm-ms-t{margin:0 0 4px;font-size:14.5px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbm-root .kbm-ms-row{display:flex;align-items:center;gap:12px}
.kbm-root .kbm-ms-k{width:100px;flex:none;font-size:13px;color:var(--dsw-alias-label-secondary)}
.kbm-root .kbm-ms-seg{display:inline-flex;gap:2px;padding:3px;border-radius:9px;background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-3))}
.kbm-root .kbm-ms-seg button{height:28px;padding:0 11px;border:0;border-radius:7px;background:transparent;font-size:13px;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}
.kbm-root .kbm-ms-seg button.on{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.14)}
.kbm-root .kbm-ms-sum{margin:0;font-size:12.5px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kbm-root .kbm-ms-tgl{display:flex;gap:14px;align-items:flex-start;justify-content:space-between}
.kbm-root .kbm-ms-tgl b{font-size:13.5px;font-weight:600;display:block;margin-bottom:3px}
.kbm-root .kbm-ms-foot{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.kbm-root .kbm-ms-bad{font-size:12.5px;color:var(--dsw-alias-state-error-primary)}
.kbm-root .kbm-ms-review{font-size:13px;color:var(--dsw-alias-label-link,#2563eb);text-decoration:none}
.kbm-root .kbm-ms-foot .kbm-mm-chip{font-size:12px;padding:3px 9px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-3));border-color:transparent}
.kbm-root .kbm-ms-how{border-radius:12px;padding:14px 18px;background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-3))}
.kbm-root .kbm-ms-how summary{cursor:pointer;font-size:13px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kbm-root .kbm-ms-how ol{margin:12px 0 0;padding-left:20px;font-size:13px;line-height:1.9;color:var(--dsw-alias-label-secondary)}
.kbm-root .kbm-ms-how b{color:var(--dsw-alias-label-primary);font-weight:600}
.kbm-root .kbm-ms-link{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);font-size:13px;color:var(--dsw-alias-label-primary);cursor:pointer;position:relative;white-space:nowrap}
.kbm-root .kbm-ms-link.att::after{content:'';position:absolute;top:-3px;right:-3px;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-error-primary)}
.kbm-root .kbm-mmp-h{font-size:14.5px;font-weight:650}
.kbm-root .kbm-mmp-how summary{cursor:pointer;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kbm-root .kbm-mmp-how ol{margin:8px 0 0;padding-left:18px;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kbm-root .kbm-mmp-lab{display:block;margin-bottom:5px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbm-root .kbm-mmp-seg{display:flex;gap:2px;padding:3px;border-radius:999px;background:var(--dsw-alias-bg-layer-2)}
.kbm-root .kbm-mmp-seg button{flex:1;height:30px;border:0;border-radius:999px;background:transparent;font-size:12.5px;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}
.kbm-root .kbm-mmp-seg button.on{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 1px 2px rgba(0,0,0,.14)}
.kbm-root .kbm-mmp-sum{margin:6px 0 0;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kbm-root .kbm-mmp-alert{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 12px;border:1px solid var(--dsw-alias-state-error-primary);border-radius:10px;color:var(--dsw-alias-state-error-primary);font-size:13px;font-weight:600}
.kbm-root .kbm-mmp-alert .kbm-pill{height:30px;padding:0 12px;border-radius:8px;border:1px solid var(--kbm-border);background:var(--kbm-bg);font-size:12.5px;font-weight:500;color:var(--kbm-text);cursor:pointer}
.kbm-root .kbm-dlg{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.45)}
.kbm-root .kbm-dlg-card{width:min(680px,100%);max-height:calc(100vh - 32px);overflow:auto;display:flex;flex-direction:column;gap:12px;padding:18px;border-radius:16px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary)}
.kbm-root .kbm-dlg-t{margin:0;font-size:15px}
.kbm-root .kbm-members{min-width:0}
.kbm-root .kbm-members.kbm-v-list{display:flex;flex-direction:column;gap:8px}
.kbm-root .kbm-cwrap,.kbm-root .kbm-lwrap{position:relative;min-width:0}
.kbm-root .kbm-cwrap.open>.kb8-card,.kbm-root .kbm-lwrap.open>.kb8-row{border-color:transparent}
.kbm-root .kbm-lwrap.open{border:1.5px solid var(--dsw-alias-state-error-primary);border-radius:14px}
.kbm-root .kbm-art{cursor:pointer}
.kbm-root .kbm-av{position:absolute;inset:0;border-radius:inherit;overflow:hidden}
.kbm-root .kbm-av img{width:100%;height:100%;object-fit:cover;display:block}
.kbm-root .kbm-av-busy{position:absolute;inset:0;background:rgba(255,255,255,.55)}
.kbm-root .kbm-rtag{margin-left:8px;font-size:12px;font-weight:400;color:var(--dsw-alias-label-secondary)}
.kbm-root .kbm-nomodel{display:inline-flex;align-items:center;font-size:12px;font-weight:600;color:var(--dsw-alias-state-error-primary)}
.kbm-root .kbm-failed,.kbm-root .kbm-replaced{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600}
.kbm-root .kbm-failed{color:var(--dsw-alias-state-error-primary)}
.kbm-root .kbm-replaced{color:var(--dsw-alias-state-success-primary)}
.kbm-root .kbm-isfail{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 55%,var(--dsw-alias-border-l1))}
.kbm-root .kbm-banner{display:flex;gap:12px;align-items:flex-start;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-2);min-width:0}
.kbm-root .kbm-banner-fail{border-color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,var(--dsw-alias-bg-layer-1))}
.kbm-root .kbm-banner-i{flex:none;margin-top:1px;display:grid}
.kbm-root .kbm-banner-fail .kbm-banner-i{color:var(--dsw-alias-state-error-primary)}
.kbm-root .kbm-banner-moved .kbm-banner-i{color:var(--dsw-alias-state-success-primary)}
.kbm-root .kbm-banner-t{flex:1;min-width:0;font-size:13.5px;color:var(--dsw-alias-label-primary)}
.kbm-root .kbm-banner-t b{font-weight:650}
.kbm-root .kbm-banner-t p{margin:3px 0 0;font-size:13px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kbm-root .kbm-banner-a{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}
.kbm-root .kbm-banner-a .kbm-pill{height:32px;padding:0 13px;border-radius:9px;border:1px solid var(--kbm-border);background:var(--kbm-bg);font-size:13px;color:var(--kbm-text);cursor:pointer;display:inline-flex;align-items:center;gap:6px}
.kbm-root .kbm-banner-a button.kbm-pill.kbm-pill-strong{background:var(--kbm-strong);color:var(--kbm-on-strong);border-color:transparent;font-weight:600}
.kbm-root .kbm-mmp-tgl{display:flex;gap:14px;align-items:flex-start;justify-content:space-between;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1)}
.kbm-root .kbm-mmp-tgl b{font-size:13px;font-weight:600;display:block}
.kbm-root .kbm-mmp-hint{opacity:.8}
.kbm-root .kbm-sw{flex:none;position:relative;width:38px;height:22px;margin-top:1px;padding:0;border:0;border-radius:999px;background:var(--kbm-border);cursor:pointer;transition:background .15s}
.kbm-root .kbm-sw::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-layer-1);box-shadow:0 1px 2px rgba(0,0,0,.3);transition:transform .15s}
.kbm-root .kbm-sw[aria-checked="true"]{background:var(--dsw-alias-state-success-primary)}
.kbm-root .kbm-sw[aria-checked="true"]::after{transform:translateX(16px)}
.kbm-root .kbm-sw:disabled{opacity:.45;cursor:default}
.kbm-root .kbm-mmp-hist{display:flex;flex-direction:column;gap:2px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1)}
.kbm-root .kbm-mmp-hrow{display:flex;gap:8px;align-items:center;justify-content:space-between;font-size:12.5px;padding:3px 0}
.kbm-root .kbm-mmp-hrow>span{min-width:0;overflow-wrap:anywhere}
.kbm-root .kbm-mmp-hrow>span>.kbm-mmp-hwhen{display:block;font-size:12px}
.kbm-root .kbm-mmp-hwhen{color:var(--dsw-alias-label-secondary)}
@media (prefers-reduced-motion:reduce){.kbm-root .kbm-sw,.kbm-root .kbm-sw::after{transition:none}}
.kbm-root .kbm-rtip{display:none;position:absolute;z-index:25;left:10px;right:10px;top:calc(100% - 8px);padding:12px 14px;border-radius:12px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);box-shadow:0 14px 36px rgba(0,0,0,.2);font-size:12.5px;line-height:1.5;color:var(--dsw-alias-label-primary);pointer-events:none}
.kbm-root .kbm-rtip dl{margin:0;display:grid;grid-template-columns:auto 1fr;gap:3px 12px}
.kbm-root .kbm-rtip dt{color:var(--dsw-alias-label-secondary)}
.kbm-root .kbm-rtip dd{margin:0;overflow-wrap:anywhere}
@media (hover:hover){.kbm-root .kbm-cwrap:not(.open):hover>.kbm-rtip,.kbm-root .kbm-lwrap:not(.open):hover>.kbm-rtip,.kbm-root .kbm-cwrap:not(.open):focus-within>.kbm-rtip,.kbm-root .kbm-lwrap:not(.open):focus-within>.kbm-rtip{display:block}}
.kbm-root .kbm-editor{padding:0 16px 16px}
.kbm-root .kbm-faces .kbm-cb{flex:0 0 auto}
.kbm-root .kbm-mm-stats{margin:0;width:100%;display:flex;flex-wrap:wrap;gap:6px 8px;font-size:12px;color:var(--kbm-text-4)}
.kbm-root .kbm-mm-chip{padding:2px 9px;border-radius:999px;border:1px solid var(--kbm-border);background:var(--kbm-bg-2);white-space:nowrap}
.kbm-root .kbm-mf-browse{flex:none}
.kbm-pk-back{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;padding:16px}
.kbm-pk{width:min(1040px,100%);height:min(680px,calc(100vh - 32px));display:flex;flex-direction:column;background:var(--kbm-bg);color:var(--kbm-text);border:1px solid var(--kbm-border);border-radius:12px;box-shadow:0 24px 64px rgba(0,0,0,.24);overflow:hidden}
.kbm-pk-head{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--kbm-border)}
.kbm-pk-head strong{font-size:15px;font-weight:600}
.kbm-pk-sub{font-size:12px;color:var(--kbm-text-4)}
.kbm-pk-x{border:0;background:none;color:var(--kbm-text-3);cursor:pointer;padding:4px;border-radius:6px;display:inline-flex}
.kbm-pk-x:hover{background:var(--kbm-bg-3)}
.kbm-pk-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,300px)}
.kbm-pk-rl{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbm-pk-rc{font-size:12px;color:var(--kbm-text-5)}
.kbm-pk-prov{font-size:12px;color:var(--kbm-text-4);margin-right:4px}
.kbm-pk-top{display:flex;gap:8px;align-items:center;margin:10px 12px 0}
.kbm-pk-top .kbm-pk-search{flex:1;margin:0}
.kbm-pk-prov-btn{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 8px 0 10px;border:1px solid var(--kbm-border);border-radius:8px;background:var(--kbm-bg);color:var(--kbm-text-2);font-size:13px;cursor:pointer;white-space:nowrap}
.kbm-pk-prov-btn.on{background:var(--kbm-bg-3);color:var(--kbm-text);font-weight:600}
.kbm-pk-prov-btn>svg:last-child{transform:rotate(90deg);opacity:.6}
.kbm-pk-pop{position:absolute;z-index:6;top:50px;right:12px;width:min(440px,calc(100% - 24px));display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px;padding:8px;border-radius:12px;background:var(--kbm-bg);border:1px solid var(--kbm-border);box-shadow:0 12px 32px rgba(0,0,0,.2);max-height:min(360px,60vh);overflow:auto}
.kbm-pk-pv{display:flex;align-items:center;gap:8px;padding:6px 8px;border:0;border-radius:8px;background:none;color:var(--kbm-text-2);font-size:13px;cursor:pointer;text-align:left}
.kbm-pk-pv:hover{background:var(--kbm-bg-3)}.kbm-pk-pv.on{background:var(--kbm-bg-3);color:var(--kbm-text);font-weight:600}
.kbm-pk-mid{position:relative}
.kbm-pk-src{display:flex;flex-wrap:wrap;gap:2px;margin:8px 12px 0;padding:2px;border-radius:9px;background:var(--kbm-bg-3);align-self:flex-start;max-width:calc(100% - 24px)}
.kbm-pk-src button,.kbm-pk-seg button{height:26px;padding:0 10px;border:0;border-radius:7px;background:none;color:var(--kbm-text-3);font-size:12px;cursor:pointer;white-space:nowrap}
.kbm-pk-src button.on,.kbm-pk-seg button.on{background:var(--kbm-bg);color:var(--kbm-text);font-weight:600;box-shadow:0 0 0 1px var(--kbm-border)}
.kbm-pk-seg{display:inline-flex;gap:2px;padding:2px;border-radius:9px;background:var(--kbm-bg-3)}
.kbm-pk-fx{margin:8px 12px 0;border:1px solid var(--kbm-border);border-radius:12px;padding:8px 10px;display:flex;flex-direction:column;gap:8px;flex:none;max-height:min(300px,46%);overflow:auto;scrollbar-width:thin}
.kbm-pk-fxh{display:flex;align-items:center;gap:10px;font-size:12.5px;flex-wrap:wrap}
.kbm-pk-fxt{display:flex;align-items:center;gap:6px;border:0;background:none;color:inherit;font:inherit;cursor:pointer;padding:0;white-space:nowrap}
.kbm-pk-fxt svg{transition:transform .15s}.kbm-pk-fxt[aria-expanded=true] svg{transform:rotate(90deg)}
.kbm-pk-lnk{border:0;background:none;padding:0;color:var(--kbm-accent);font:inherit;font-size:12.5px;cursor:pointer}
.kbm-pk-lnk:hover{text-decoration:underline}
.kbm-pk-sw{display:flex;align-items:center;gap:5px;font-size:12px;color:var(--kbm-text-3);cursor:pointer}
.kbm-pk-fxb{display:flex;flex-direction:column;gap:8px}
.kbm-pk-fxr{display:flex;gap:8px;align-items:flex-start}
.kbm-pk-fxk{width:62px;flex:none;font-size:12px;color:var(--kbm-text-4);padding-top:5px}
.kbm-pk-fxk2{font-size:12px;color:var(--kbm-text-5);margin:0 2px}
.kbm-pk-fxc,.kbm-pk-fxs{display:flex;flex-wrap:wrap;gap:5px;min-width:0;flex:1;align-items:center}
.kbm-pk-chip:disabled{opacity:.4;cursor:default}
.kbm-pk-fit{display:flex;gap:7px;align-items:flex-start;margin:0;font-size:12.5px;line-height:1.4;padding:8px 10px;border-radius:10px}
.kbm-pk-fit.ok{background:var(--kbm-bg-3);color:var(--kbm-text)}.kbm-pk-fit.ko{background:var(--kbm-amber-bg);color:var(--kbm-amber)}
.kbm-pk-keep{display:flex;gap:7px;align-items:flex-start;font-size:12.5px;cursor:pointer;color:var(--kbm-text-2)}
.kbm-pk-hid{padding:8px;font-size:12.5px;color:var(--kbm-text-4)}
.kbm-pk-empty{gap:8px}
.kbm-pk-side{scrollbar-width:thin}
.kbm-mp{display:flex;flex-direction:column;gap:12px;min-width:0}
.kbm-mp .kbm-pill{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border-radius:8px;border:1px solid var(--kbm-border);background:var(--kbm-bg);font-size:12.5px;font-weight:500;color:var(--kbm-text);cursor:pointer;flex:none}.kbm-mp .kbm-pill:hover{background:var(--kbm-bg-3)}
.kbm-mp-top,.kbm-mp-main,.kbm-mp-needs,.kbm-mp-deleg,.kbm-mp-quick,.kbm-mp-auto{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.kbm-mp-lab{font-size:12px;color:var(--kbm-text-4)}
.kbm-mp-sub{font-size:12px;color:var(--kbm-text-4)}
.kbm-mp-workers{display:flex;flex-wrap:wrap;gap:6px}
.kbm-mp-w{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 12px 0 6px;border:1px solid var(--kbm-border);border-radius:999px;background:none;color:var(--kbm-text-2);font-size:13px;cursor:pointer}
.kbm-mp-w.on{background:var(--kbm-bg-3);color:var(--kbm-text);font-weight:600;border-color:var(--kbm-strong)}
.kbm-mp-dg{width:30px;height:30px;padding:0;border-radius:50%;border:1px dashed var(--kbm-border-3);background:none;display:inline-grid;place-items:center;cursor:pointer;opacity:.55}
.kbm-mp-dg.on{opacity:1;border-style:solid;border-color:var(--kbm-strong);background:var(--kbm-bg-3)}
.kbm-mp-slot{display:flex;flex-direction:column;gap:6px;padding-top:12px;border-top:1px solid var(--kbm-border)}
.kbm-mp-main{flex-wrap:nowrap}.kbm-mp-id{display:flex;flex-direction:column;gap:1px;min-width:0}
.kbm-mp-fit{display:inline-flex;gap:5px;align-items:center;font-size:12px;margin:0}.kbm-mp-fit.ok{color:var(--kbm-accent-ok,#15803D)}.kbm-mp-fit.ko{color:var(--kbm-amber)}
.kbm-mp-q{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px 0 4px;border:1px solid var(--kbm-border);border-radius:999px;background:none;color:var(--kbm-text-2);font-size:12.5px;cursor:pointer}
.kbm-mp-q:hover{background:var(--kbm-bg-3)}.kbm-mp-q.on{background:var(--kbm-bg-3);color:var(--kbm-text);font-weight:600;border-color:var(--kbm-strong)}
.kbm-mp-needs{padding-top:12px;border-top:1px solid var(--kbm-border)}.kbm-mp-chips{display:flex;flex-wrap:wrap;gap:5px;flex:1;min-width:0}
.kbm-mp-auto-sw{display:inline-flex;align-items:center;gap:8px;font-size:12.5px;color:var(--kbm-text-3)}
.kbm-mp-sw{width:36px;height:22px;border-radius:999px;border:0;padding:3px;cursor:pointer;display:flex;align-items:center;background:var(--kbm-track);justify-content:flex-start}
.kbm-mp-sw.on{background:var(--kbm-accent);justify-content:flex-end}.kbm-mp-sw span{width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25)}
.kbm-mp-down{display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:10px;background:var(--kbm-amber-bg);color:var(--kbm-amber);font-size:13px}
.kbm-mp-auto{padding:10px 14px;border-radius:10px;background:var(--kbm-bg-2);border:1px solid var(--kbm-border-2)}
.kbm-mp-det summary{cursor:pointer;font-size:12.5px;color:var(--kbm-text-3);padding:4px 0}
.kbm-mp-sel{height:36px;padding:0 10px;width:100%;color:var(--kbm-text);background:var(--kbm-bg)}
.kbm-pk-tile.sm{width:18px;height:18px;font-size:11px}
.kbm-pk-tile{width:22px;height:22px;flex:none;border-radius:6px;background:var(--kbm-bg-3);color:var(--kbm-text-2);font-size:12px;font-weight:600;display:inline-flex;align-items:center;justify-content:center}
.kbm-pk-mid{display:flex;flex-direction:column;min-width:0;min-height:0}
.kbm-pk-search{display:flex;align-items:center;gap:8px;margin:10px 12px 0;padding:0 10px;height:34px;border:1px solid var(--kbm-border);border-radius:8px;color:var(--kbm-text-4)}
.kbm-pk-search input{flex:1;min-width:0;border:0;outline:0;background:none;color:var(--kbm-text);font-size:13px}
.kbm-root .kbm-pk-search input:focus-visible{outline:0}
.kbm-pk-search:focus-within{border-color:var(--kbm-accent)}
.kbm-pk-chip{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 9px;border:1px solid var(--kbm-border);border-radius:999px;background:var(--kbm-bg);color:var(--kbm-text-3);font-size:12px;cursor:pointer}
.kbm-pk-chip.on{border-color:var(--kbm-strong);color:var(--kbm-text);background:var(--kbm-bg-3)}
.kbm-pk-list{flex:1;min-height:0;overflow-y:auto;padding:0 6px 6px}
.kbm-pk-row{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:8px;cursor:pointer;border:1px solid transparent}
.kbm-pk-row:hover{background:var(--kbm-bg-4)}
.kbm-pk-row.pick{background:var(--kbm-bg-3);border-color:var(--kbm-border-3)}
.kbm-pk-row.dis{opacity:.55}
.kbm-pk-rn{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.kbm-pk-id{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbm-pk-caps{display:flex;gap:4px}
.kbm-pk-meta{font-size:12px;color:var(--kbm-text-4);white-space:nowrap}
.kbm-pk-cur{color:var(--kbm-text);display:inline-flex}
.kbm-pk-star{border:0;background:none;color:var(--kbm-text-6);cursor:pointer;padding:2px;display:inline-flex}
.kbm-pk-star.on{color:var(--kbm-amber)}
.kbm-pk-star.on svg{fill:currentColor}
.kbm-pk-kbd{font-size:11px;color:var(--kbm-text-5);border:1px solid var(--kbm-border);border-radius:4px;padding:0 4px;font-family:inherit}
.kbm-pk-empty{padding:14px 10px;font-size:13px;color:var(--kbm-text-3);display:flex;flex-direction:column;align-items:flex-start;gap:6px}
.kbm-pk-side{display:flex;flex-direction:column;gap:10px;min-height:0;overflow-y:auto;padding:12px 14px;border-left:1px solid var(--kbm-border);background:var(--kbm-bg-2)}
.kbm-pk-p{margin:0;font-size:13px;color:var(--kbm-text-3)}
.kbm-pk-warn{margin:0;font-size:12px;color:var(--kbm-amber);background:var(--kbm-amber-bg);border-radius:6px;padding:6px 8px}
.kbm-pk-act{margin-top:auto;padding-top:8px}
.kbm-pk-use{width:100%;height:34px;border:0;border-radius:8px;background:var(--kbm-strong);color:var(--kbm-on-strong);font-size:13px;font-weight:600;cursor:pointer}
.kbm-pk-use:disabled{opacity:.45;cursor:default}
@media (max-width:760px){.kbm-pk-back{padding:0}.kbm-pk{height:100%;border-radius:0}.kbm-pk-body{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}.kbm-pk-side{grid-column:1/-1;border-left:0;border-top:1px solid var(--kbm-border);max-height:34vh}.kbm-pk-kbd{display:none}.kbm-pk-pop{grid-template-columns:1fr}.kbm-pk-top{flex-wrap:wrap}.kbm-mp-slot .kbm-mp-main{flex-wrap:wrap}.kbm-pk-fxr{flex-direction:column;gap:2px}}
`
    // ── Model field: one searchable line instead of a list
    // A model is one line (health dot, id, provider, short price). Typing filters, ↑ ↓ ⏎ picks, Esc closes. Price and
    // capabilities appear in a card beside the highlighted row (tooltip mode) or in the side panel (`onInspect`).
    // Routes are grouped by how they are paid for. The kind is read from the provider's NAME (a convention of this
    // profile, not a measurement): a plan or token plan first, then Kybernos, then the user's own keys, then local.
    const kbmRouteKind = (provider) => {
      const p = String(provider === undefined || provider === null ? '' : provider).toLowerCase()
      if (/^kybernos/.test(p)) return 'kybernos'
      if (/(^|-)(ollama|lmstudio|llamacpp|local)(-|$)/.test(p) && !/cloud/.test(p)) return 'local'
      if (/token-plan|coding-plan|code-plan|-plan(-|$)|^opencode-go|zai-coding|coding/.test(p)) return 'plan'
      return 'key'
    }
    const KBM_ROUTE_GROUPS = [
      { k: 'plan' },
      { k: 'kybernos', label: 'Kybernos' },
      { k: 'key' },
      { k: 'local' }
    ]
    // The group heads are said in the interface language when drawn (the table above is read once, at load: recette 2026-12-12, U-26).
    const kbmGroupWord = (g) => g.k === 'plan' ? kbe('Your plans', 'Tes forfaits') : g.k === 'key' ? kbe('Your own keys', 'Tes propres clés') : g.k === 'local' ? kbe('Local', 'Local') : String(g.label || g.k)
    const kbmSvg = (d, color, size) => h('svg', { width: String(size || 12), height: String(size || 12), viewBox: '0 0 24 24', fill: 'none', stroke: color || 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, h('path', { d: d }))
    // The details of one model, as the card of the field: price line, what goes in and out, capabilities, benchmarks.
    const kbmCardBody = (m) => {
      const d = kbmDetailOf(m, m.type, false)
      const mods = (icons) => icons.map((c, i) => h('span', { key: i, className: 'kbm-cb-mod' }, kbmSvg(c.d, c.c, 12), c.label))
      const hh = kbmHealth(m.health, false)
      return h('div', { className: 'kbm-cb-cardin' },
        h('div', { className: 'kbm-cb-ct' },
          h('span', { className: 'kbm-mono kbm-cb-cid' }, m.id),
          (m.health !== 'none' ? h('span', { className: 'kbm-cb-h h-' + m.health }, hh.hLabel) : null)),
        h('div', { className: 'kbm-cb-csub' }, m.provider + (d.priceLabel !== '' ? ' · ' + d.priceLabel : '')),
        h('div', { className: 'kbm-cb-mods' }, mods(d.inIcons), h('span', { className: 'kbm-cb-arrow' }, '→'), mods(d.outIcons)),
        (m.capsKnown === false ? null : h('div', { className: 'kbm-cb-caps' }, KBM_DEF_CAPS.map((c) => {
          const has = m.caps.indexOf(c.k) >= 0
          return h('span', { key: c.k, className: 'kbm-cb-cap' + (has ? '' : ' off') }, kbmSvg(c.d, has ? c.c : 'currentColor', 12), c.label)
        }))),
        (m.aa !== null && m.aa !== undefined
          ? h('div', { className: 'kbm-cb-bench' },
            h('div', { className: 'kbm-cb-bh' }, h('b', null, 'Artificial Analysis'), h('span', { className: 'kbm-mono' }, m.aa.score + ' intelligence')),
            h('div', { className: 'kbm-cb-bg' }, m.aa.rows.slice(1).map((kv) => h('span', { key: kv[0], className: 'kbm-cb-kv' }, h('span', null, kv[0]), h('span', { className: 'kbm-mono' }, kv[1])))))
          : null),
        ((m.foot !== '' || m.info !== '') ? h('div', { className: 'kbm-cb-foot2' }, (m.foot !== '' ? m.foot : m.info)) : null))
    }
    // props: cid, label, pool, searchPool, value (+ valueProvider: the route, when two providers serve the same id), onPick, noneLabel/onNone (a "no value" row), matchFn, disabledOf(m) → reason,
    //        disabled, disabledText, panelMode, onInspect(m), typeOf (role type: a row of another type shows its type)
    const KbmCombo = (props) => {
      const p = props
      const pair = React.useState({ open: false, q: '', act: -1, all: false })
      const st = pair[0]
      const setSt = pair[1]
      const rootRef = React.useRef(null)
      const inputRef = React.useRef(null)
      const listRef = React.useRef(null)
      const pool = Array.isArray(p.pool) === true ? p.pool : []
      const searchPool = Array.isArray(p.searchPool) === true ? p.searchPool : pool
      const matchFn = (typeof p.matchFn === 'function') ? p.matchFn : null
      const disabledOf = (typeof p.disabledOf === 'function') ? p.disabledOf : (() => '')
      const hasNone = (typeof p.onNone === 'function')
      const disabled = (p.disabled === true)
      const q = st.q.trim().toLowerCase()
      const searching = (q !== '')
      // Nothing matches the role's requirements (or their data is not loaded yet): show every model, and say so.
      // Closed, the field only shows its value: the list is not built.
      const matching = (st.open === true && matchFn !== null) ? pool.filter(matchFn) : pool
      const noMatch = (matchFn !== null && searching !== true && matching.length === 0 && pool.length > 0)
      const source = searching ? searchPool : ((matchFn !== null && st.all !== true && noMatch !== true) ? matching : pool)
      const found = (st.open !== true) ? [] : searching ? source.filter((m) => (m.id + ' ' + m.provider + ' ' + m.type + ' ' + m.in.join(' ') + ' ' + m.out.join(' ') + ' ' + m.caps.join(' ')).toLowerCase().indexOf(q) >= 0) : source
      const LIMIT = 80
      // Rows in display order: the "none" row first when the field has one, then the groups (plans first). The cap is
      // applied AFTER the grouping, so a short group never falls off the end behind a long one.
      const rows = []
      let budget = LIMIT
      if (hasNone === true && searching !== true) rows.push({ none: true })
      for (const g of KBM_ROUTE_GROUPS) {
        const inG = found.filter((m) => kbmRouteKind(m.provider) === g.k)
        if (inG.length === 0 || budget <= 0) continue
        const take = inG.slice(0, budget)
        budget -= take.length
        rows.push({ head: kbmGroupWord(g), count: inG.length })
        for (const m of take) rows.push({ m: m })
      }
      const options = rows.filter((x) => x.head === undefined)
      const sameRoute = (m) => (m.id === p.value && (p.valueProvider === undefined || p.valueProvider === '' || m.provider === p.valueProvider))
      const selRow = pool.find(sameRoute) || searchPool.find(sameRoute) || pool.find((m) => m.id === p.value) || searchPool.find((m) => m.id === p.value) || null
      // act < 0: nothing moved yet, the highlight sits on the current value (or the first row).
      const selIdx = (selRow === null) ? -1 : options.findIndex((o) => o.m !== undefined && o.m === selRow)
      const actIdx = Math.max(0, Math.min(options.length - 1, st.act >= 0 ? st.act : (selIdx >= 0 ? selIdx : 0)))
      const hl = (options.length > 0 && options[actIdx].m !== undefined) ? options[actIdx].m : null
      const optId = (i) => p.cid + '-o' + i
      const inspect = (m) => { if (p.panelMode === true && typeof p.onInspect === 'function' && m !== null) { try { p.onInspect(m) } catch (e) { /* the panel is optional */ } } }
      const close = () => setSt((old) => Object.assign({}, old, { open: false, q: '', act: -1, all: false }))
      const openIt = () => {
        if (disabled === true) return
        setSt((old) => (old.open === true ? old : Object.assign({}, old, { open: true, act: -1 })))
        if (inputRef.current !== null) { try { inputRef.current.focus() } catch (e) { /* detached */ } }
      }
      const choose = (opt) => {
        if (opt === undefined || opt === null) return
        if (opt.none === true) { p.onNone(); close(); return }
        if (opt.m === undefined || disabledOf(opt.m) !== '') return
        p.onPick(opt.m)
        close()
      }
      React.useEffect(() => {
        if (st.open !== true) return undefined
        const away = (ev) => { if (rootRef.current !== null && rootRef.current.contains(ev.target) !== true) close() }
        document.addEventListener('mousedown', away)
        return () => document.removeEventListener('mousedown', away)
      }, [st.open])
      React.useEffect(() => {
        if (st.open !== true || listRef.current === null) return
        const el = listRef.current.querySelector('[data-i="' + String(actIdx) + '"]')
        if (el !== null && typeof el.scrollIntoView === 'function') { try { el.scrollIntoView({ block: 'nearest' }) } catch (e) { /* old engine */ } }
      }, [actIdx, st.open])
      const onKey = (ev) => {
        if (disabled === true) return
        const k = ev.key
        if (st.open !== true) {
          if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter') { ev.preventDefault(); openIt() }
          return
        }
        if (k === 'ArrowDown' || k === 'ArrowUp') {
          ev.preventDefault()
          if (options.length === 0) return
          const next = (actIdx + (k === 'ArrowDown' ? 1 : -1) + options.length) % options.length
          setSt((old) => Object.assign({}, old, { act: next }))
          inspect(options[next].m !== undefined ? options[next].m : null)
        } else if (k === 'Enter') { ev.preventDefault(); choose(options[actIdx]) }
        else if (k === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close() }
        else if (k === 'Tab') close()
      }
      const curText = (selRow !== null)
        ? h('span', { className: 'kbm-cb-cur' },
          (selRow.health !== 'none' ? h('span', { className: 'kbm-cb-dot ' + selRow.health }) : null),
          h('span', { className: 'kbm-mono kbm-cb-id' }, selRow.id),
          h('span', { className: 'kbm-cb-prov' }, selRow.provider),
          h('span', { className: 'kbm-cb-fill' }),
          h('span', { className: 'kbm-mono kbm-cb-metric' }, selRow.short))
        : h('span', { className: 'kbm-cb-cur kbm-cb-none' }, (p.value !== undefined && p.value !== null && String(p.value) !== '') ? String(p.value) + ' · not in the catalogue' : (p.noneText || 'Choose a model'))
      const total = (searching ? searchPool : pool).length
      const popCard = (st.open === true && p.panelMode !== true && hl !== null)
      const optionNodes = []
      let oi = 0
      for (const x of rows) {
        if (x.head !== undefined) { optionNodes.push(h('div', { key: 'g' + x.head, className: 'kbm-cb-grp', role: 'presentation' }, h('span', null, x.head), h('span', null, String(x.count)))); continue }
        const i = oi
        oi += 1
        if (x.none === true) {
          optionNodes.push(h('div', { key: 'none', id: optId(i), 'data-i': String(i), role: 'option', 'aria-selected': String(selRow === null), className: 'kbm-cb-opt' + (i === actIdx ? ' act' : '') + (selRow === null ? ' sel' : ''), onMouseMove: () => { if (i !== actIdx) setSt((old) => Object.assign({}, old, { act: i })) }, onMouseDown: (ev) => ev.preventDefault(), onClick: () => choose(x) },
            h('span', { className: 'kbm-cb-id' }, p.noneLabel || kbe('None', 'Aucun'))))
          continue
        }
        const m = x.m
        const why = disabledOf(m)
        const isSel = (selRow !== null && selRow === m)
        optionNodes.push(h('div', { key: m.provider + '|' + m.id, id: optId(i), 'data-i': String(i), role: 'option', 'aria-selected': String(isSel), 'aria-disabled': String(why !== ''), className: 'kbm-cb-opt' + (i === actIdx ? ' act' : '') + (isSel ? ' sel' : '') + (why !== '' ? ' dis' : ''), title: why, onMouseMove: () => { if (i !== actIdx) { setSt((old) => Object.assign({}, old, { act: i })); inspect(m) } }, onMouseDown: (ev) => ev.preventDefault(), onClick: () => choose(x) },
          (m.health !== 'none' ? h('span', { className: 'kbm-cb-dot ' + m.health }) : null),
          h('span', { className: 'kbm-mono kbm-cb-id' }, m.id),
          h('span', { className: 'kbm-cb-prov' }, m.provider),
          (p.typeOf !== undefined && m.type !== p.typeOf ? h('span', { className: 'kbm-mono kbm-cb-type' }, m.type) : null),
          h('span', { className: 'kbm-cb-fill' }),
          h('span', { className: 'kbm-mono kbm-cb-metric' }, why !== '' ? why : m.short)))
      }
      const popover = (st.open !== true) ? null
        : h('div', { className: 'kbm-cb-pop' + (popCard ? ' hascard' : '') },
          h('div', { className: 'kbm-cb-list', role: 'listbox', id: p.cid + '-lb', 'aria-label': p.label, ref: listRef },
            optionNodes,
            (options.filter((o) => o.m !== undefined).length === 0 ? h('div', { className: 'kbm-cb-empty' }, searching ? kbe('No model matches “{q}”.', 'Aucun modèle ne correspond à « {q} ».').replace('{q}', st.q.trim()) : kbe('No model on this route.', 'Aucun modèle sur cette route.')) : null),
            (found.length > LIMIT ? h('div', { className: 'kbm-cb-empty' }, kbe('{n} more — keep typing to narrow.', '{n} de plus — continue à taper pour affiner.').replace('{n}', String(found.length - options.filter((o) => o.m !== undefined).length))) : null)),
          (popCard ? h('div', { className: 'kbm-cb-card' }, kbmCardBody(hl)) : null),
          h('div', { className: 'kbm-cb-foot' },
            h('span', null, searching ? kbe('{a} of {b} models', '{a} sur {b} modèles').replace('{a}', String(found.length)).replace('{b}', String(total)) : (noMatch === true ? kbe('No model matches this role: all {n} shown', 'Aucun modèle ne correspond à ce rôle : les {n} sont affichés').replace('{n}', String(pool.length)) : (matchFn !== null && st.all !== true ? kbe('{a} of {b} match this role', '{a} sur {b} correspondent à ce rôle').replace('{a}', String(found.length)).replace('{b}', String(pool.length)) : kbe('{n} models', '{n} modèles').replace('{n}', String(found.length))))),
            (matchFn !== null && searching !== true && noMatch !== true && pool.length !== matching.length
              ? h('button', { type: 'button', className: 'kbm-cb-link', onMouseDown: (ev) => ev.preventDefault(), onClick: () => setSt((old) => Object.assign({}, old, { all: old.all !== true, act: 0 })) }, st.all === true ? kbe('Only matching', 'Seulement ceux qui correspondent') : kbe('Show all models', 'Afficher tous les modèles'))
              : null),
            h('span', { className: 'kbm-cb-keys' }, kbe('↑↓ move · ⏎ pick · esc close', '↑↓ parcourir · ⏎ choisir · échap fermer'))))
      return h('div', { className: 'kbm-cb' + (st.open === true ? ' open' : '') + (disabled === true ? ' dis' : ''), ref: rootRef },
        h('div', { className: 'kbm-cb-field', onClick: openIt },
          (p.prefix !== undefined ? h('span', { className: 'kbm-cb-lab' }, p.prefix) : null),
          (st.open === true && searching ? null : curText),
          (disabled === true && p.disabledText ? h('span', { className: 'kbm-cb-lock' }, p.disabledText) : null),
          h('input', { ref: inputRef, type: 'text', className: 'kbm-cb-input', role: 'combobox', 'aria-expanded': String(st.open === true), 'aria-controls': p.cid + '-lb', 'aria-autocomplete': 'list', 'aria-label': p.label, 'aria-activedescendant': (st.open === true && options.length > 0) ? optId(actIdx) : undefined, autoComplete: 'off', spellCheck: false, disabled: disabled, value: st.open === true ? st.q : '', placeholder: '', onFocus: openIt, onChange: (ev) => { const v = ev.target.value; setSt((old) => Object.assign({}, old, { open: true, q: v, act: 0 })) }, onKeyDown: onKey }),
          h('span', { className: 'kbm-cb-chev', 'aria-hidden': 'true' }, kbmSvg(KBM_I.chevronD, 'currentColor', 14))),
        popover)
    }
    // ── The full model picker of a role
    // The field lists and searches; this dialog browses: a rail of providers (favourites, every model, each provider),
    // filters by what goes in and what the model can do, "only what this role needs", and the details of the model
    // looked at, with "use as primary" / "use as fallback". Picking goes through the role's own handlers (`f`), so a rule
    // the field applies (no fallback equal to the primary, Kybernos picks) applies here too. Favourites are the chat's own
    // (`kb.model.favorites.v1`, the chat selector's `llm|<provider>|<model>` form): a model starred in either place is a favourite here.
    const KBM_FAV_KEY = 'kb.model.favorites.v1'
    const kbmFavsRead = () => {
      try { const a = JSON.parse(window.localStorage.getItem(KBM_FAV_KEY) || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string') : [] } catch (e) { return [] }
    }
    const kbmIsFav = (favs, id) => favs.some((k) => k === id || k.endsWith('|' + id))
    const kbmFavToggle = (favs, m) => {
      const next = kbmIsFav(favs, m.id) ? favs.filter((k) => !(k === m.id || k.endsWith('|' + m.id))) : favs.concat(['llm|' + m.provider + '|' + m.id])
      try { window.localStorage.setItem(KBM_FAV_KEY, JSON.stringify(next.slice(0, 64))) } catch (e) { /* storage optional */ }
      return next
    }
    const KBM_PICK_SRC = [['all', 'All', 'Tout'], ['fav', 'Favourites', 'Favoris'], ['plan', 'Your plans', 'Tes forfaits'], ['kybernos', 'Kybernos', 'Kybernos'], ['key', 'Your keys', 'Tes clés'], ['local', 'Local', 'Local']]
    // What a model lacks of a role's needs, as short labels (« Audio out », « Tool calling »…): the picker, the slots of the Model page.
    const kbmMisses = (m, req) => {
      const out = []
      const want = (req !== null && req !== undefined) ? req : {}
      for (const x of KBM_DEF_INPUTS) if (Array.isArray(want.in) && want.in.indexOf(x.k) >= 0 && m.in.indexOf(x.k) < 0) out.push(x.label)
      for (const x of KBM_DEF_OUTPUTS) if (Array.isArray(want.out) && want.out.indexOf(x.k) >= 0 && m.out.indexOf(x.k) < 0) out.push(x.label)
      for (const x of KBM_DEF_CAPS) if (Array.isArray(want.caps) && want.caps.indexOf(x.k) >= 0 && m.caps.indexOf(x.k) < 0) out.push(x.label)
      return out
    }
    const kbmReqCopy = (req) => ({ in: ((req && req.in) || []).slice(), out: ((req && req.out) || []).slice(), caps: ((req && req.caps) || []).slice() })
    const kbmReqSame = (a, b) => ['in', 'out', 'caps'].every((k) => JSON.stringify((a[k] || []).slice().sort()) === JSON.stringify((b[k] || []).slice().sort()))
    // One round chip: an icon and a word, filled when on (needs, filters).
    const kbmNeedChip = (x, on, onClick, extra) => h('button', { type: 'button', key: x.k, className: 'kbm-pk-chip' + (on ? ' on' : ''), style: on ? { borderColor: x.c, background: kbmTint(x.c), color: 'var(--kbm-text)' } : undefined, 'aria-pressed': String(on), disabled: extra !== undefined && extra.disabled === true, 'data-kb': 'model-picker-filter', 'data-filter': x.k, onClick: onClick }, kbmSvg(x.d, x.c, 13), x.label)
    // The full model picker of a role. The role's needs (type, tier, what goes in and out, what it can do) are its filters: changing
    // them here can be kept on the role. Providers open from one button (only those that have a model for the filters), the sources are tabs,
    // an empty answer says what to relax. Favourites are the chat's own (`kb.model.favorites.v1`).
    // « Runs on » in the model picker (mockup v9): who runs this member (Kybernos or a worker CLI) and which workers it may hand work to.
    // The choice is saved by the Workers plugin (harness.json, roleEngines / delegateWorkers); the runtime does not read it yet, and the popover says so.
    const KbV9RunsOn = (props) => {
      const wk = props.wk
      const pair = React.useState(false)
      const open = pair[0]
      const insts = Array.isArray(wk.instances) ? wk.instances : []
      const cur = wk.chosenInst !== null && wk.chosenInst !== undefined ? wk.chosenInst.label : kbe('Kybernos', 'Kybernos')
      const pick = (id) => { wk.setWorker(id); pair[1](false) }
      return h('span', { className: 'kb9v-ro' },
        h('button', { type: 'button', className: 'kbm-pk-prov-btn kb9v-ro-btn' + (open ? ' on' : ''), 'aria-expanded': String(open), 'data-kb': 'model-picker-runs-on', onClick: () => pair[1](!open) }, Icon('cpu', 14), h('span', null, kbe('Runs on', 'Tourne sur') + ' · ' + cur), Icon('chevronDown', 14)),
        (open ? h('div', { className: 'kbm-pk-pop kb9v-ro-pop', role: 'dialog', 'aria-label': kbe('Runs on', 'Tourne sur'), 'data-kb': 'model-picker-runs-on-pop' },
          h('div', { className: 'kb9v-ro-h' }, kbe('Runs on', 'Tourne sur')),
          [{ id: 'kybernos', label: kbe('Kybernos (Built-in)', 'Kybernos (intégré)') }].concat(insts).map((w) => h('button', { type: 'button', key: w.id, className: 'kbm-pk-pv' + (wk.workerId === w.id ? ' on' : ''), 'data-kb': 'model-picker-runs-on-option', 'data-worker': w.id, onClick: () => pick(w.id) },
            h('span', { className: 'kbm-pk-tile' }, String(w.label || w.id).charAt(0).toUpperCase()), h('span', { className: 'kbm-pk-rl' }, w.label || w.id),
            (w.id === 'kybernos' ? h('span', { className: 'chip ok' }, kbe('ready', 'prêt')) : null), (wk.workerId === w.id ? Icon('check', 14) : null))),
          (insts.length === 0 ? h('p', { className: 'fine' }, kbe('No worker CLI on this computer yet (Claude Code, Codex, Gemini CLI…): add one in Settings › Workers.', 'Aucun worker CLI sur cet ordinateur (Claude Code, Codex, Gemini CLI…) : ajoute-en un dans Réglages › Workers.')) : null),
          (wk.engine === 'llm' && insts.length > 0 ? h(React.Fragment, null,
            h('div', { className: 'kb9v-ro-h' }, kbe('Can delegate to', 'Peut déléguer à')),
            h('div', { className: 'kb9v-ro-dg' }, insts.map((w) => { const on = wk.delegateWorkers.indexOf(w.id) >= 0; return h('button', { type: 'button', key: w.id, className: 'kbm-pk-chip' + (on ? ' on' : ''), 'aria-pressed': String(on), 'data-kb': 'model-picker-delegate', 'data-worker': w.id, onClick: () => wk.toggleDelegate(w.id) }, (on ? Icon('check', 12) : null), w.label || w.id) }))) : null),
          h('p', { className: 'fine', 'data-kb': 'model-picker-runs-on-note' }, kbe('In the app today this choice is saved but not yet applied when the member runs.', 'Dans l’app aujourd’hui ce choix est enregistré mais pas encore appliqué quand le membre travaille.'))) : null))
    }
    const KbmPicker = (props) => {
      const f = props.f
      const which = props.which === 'fallback' ? 'fallback' : 'primary'
      const catalog = (f.catalog !== null && typeof f.catalog === 'object') ? f.catalog : null
      const typeK0 = (typeof f.typeK === 'string' && f.typeK !== '') ? f.typeK : 'Chat'
      const curId = which === 'fallback' ? f.fallbackId : f.primaryId
      const pool0 = Array.isArray(f.pool) ? f.pool : []
      const cur = pool0.find((m) => m.id === curId && (which === 'fallback' || !f.primaryProvider || m.provider === f.primaryProvider)) || pool0.find((m) => m.id === curId) || null
      const req0 = kbmReqCopy(f.req)
      const hasNeeds = (f.req !== null && f.req !== undefined)
      const pair = React.useState(() => ({ src: 'all', prov: '', pop: false, q: '', type: typeK0, req: kbmReqCopy(f.req), need: (typeof f.needIdx === 'number' ? f.needIdx : 0), on: hasNeeds, fopen: props.openFilters === true, keep: true, sel: cur, none: which === 'fallback' && cur === null }))
      const st = pair[0]
      const setSt = pair[1]
      const favPair = React.useState(kbmFavsRead)
      const favs = favPair[0]
      const setFavs = favPair[1]
      const qRef = React.useRef(null)
      const set = (patch) => setSt((old) => Object.assign({}, old, patch))
      const pool = (catalog !== null && Array.isArray(catalog[st.type])) ? catalog[st.type] : pool0
      const matchOf = (req) => (m) => kbmMatches(m, req)
      const matchFn = hasNeeds ? matchOf(st.req) : null
      const changed = hasNeeds && (st.type !== typeK0 || !kbmReqSame(st.req, req0) || st.need !== (typeof f.needIdx === 'number' ? f.needIdx : 0))
      const nActive = st.req.in.length + st.req.out.length + st.req.caps.length
      const nMatch = matchFn === null ? pool.length : pool.filter(matchFn).length
      const q = st.q.trim().toLowerCase()
      const inSrc = (m) => {
        if (st.src === 'fav') return kbmIsFav(favs, m.id)
        if (st.src !== 'all') return kbmRouteKind(m.provider) === st.src
        return true
      }
      const base = (withProv) => pool.filter((m) => inSrc(m) && (!withProv || st.prov === '' || m.provider === st.prov) && (q === '' || (m.id + ' ' + m.provider).toLowerCase().indexOf(q) >= 0))
      const scoped = base(true)
      const shown = scoped.filter((m) => st.on !== true || matchFn === null || matchFn(m))
      const hidden = scoped.length - shown.length
      const why = (m) => (which === 'fallback' && typeof f.fallbackWhy === 'function') ? f.fallbackWhy(m) : ''
      const flip = (key, k) => setSt((old) => { const req = kbmReqCopy(old.req); const i = req[key].indexOf(k); if (i >= 0) req[key].splice(i, 1); else req[key].push(k); return Object.assign({}, old, { req: req }) })
      const use = (m, none) => {
        if (f.isAuto === true) return
        if (none === true) { if (typeof f.clearFallback === 'function') f.clearFallback() }
        else if (m !== null && why(m) === '') {
          if (changed && st.keep && typeof f.pickWithNeeds === 'function' && which === 'primary') f.pickWithNeeds(m, st.type, st.req, st.need)
          else {
            if (which === 'fallback') f.pickFallback(m); else f.pickPrimary(m)
            if (changed && st.keep && typeof f.saveNeeds === 'function') f.saveNeeds(st.type, st.req, st.need)
          }
        } else return
        props.onClose()
      }
      // Providers that have at least one model for what is asked (a provider with none is not listed).
      const provCount = (p) => pool.filter((m) => m.provider === p && inSrc(m) && (q === '' || (m.id + ' ' + m.provider).toLowerCase().indexOf(q) >= 0) && (st.on !== true || matchFn === null || matchFn(m))).length
      const provAll = []
      for (const m of pool) if (provAll.indexOf(m.provider) < 0) provAll.push(m.provider)
      const provs = provAll.filter((p) => provCount(p) > 0 || p === st.prov).sort((a, b) => provCount(b) - provCount(a) || (a < b ? -1 : 1))
      const order = []
      const groups = KBM_ROUTE_GROUPS.map((g) => ({ g: g, list: shown.filter((m) => kbmRouteKind(m.provider) === g.k) })).filter((x) => x.list.length > 0)
      for (const x of groups) for (const m of x.list) order.push(m)
      React.useEffect(() => { if (qRef.current !== null) { try { qRef.current.focus() } catch (e) { /* detached */ } } }, [])
      const onKey = (ev) => {
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); if (st.pop) set({ pop: false }); else props.onClose(); return }
        if ((ev.metaKey === true || ev.ctrlKey === true) && /^[1-9]$/.test(ev.key)) {
          const m = order[Number(ev.key) - 1]
          if (m !== undefined) { ev.preventDefault(); use(m, false) }
        }
      }
      const tile = (p, cls) => h('span', { className: 'kbm-pk-tile' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true' }, String(p || '?').charAt(0).toUpperCase())
      let n = 0
      const row = (m) => {
        const i = n
        n += 1
        const w = why(m)
        const isCur = cur !== null && cur === m
        const fav = kbmIsFav(favs, m.id)
        const dim = st.on !== true && matchFn !== null && !matchFn(m)
        return h('div', { key: m.provider + '|' + m.id, role: 'option', 'aria-selected': String(st.sel === m), 'aria-disabled': String(w !== ''), className: 'kbm-pk-row' + (st.sel === m ? ' pick' : '') + (w !== '' || dim ? ' dis' : ''), 'data-kb': 'model-picker-row', 'data-model': m.id, title: w, onClick: () => set({ sel: m, none: false }), onDoubleClick: () => use(m, false) },
          tile(m.provider),
          h('span', { className: 'kbm-pk-rn' },
            h('span', { className: 'kbm-mono kbm-pk-id' }, m.id),
            h('span', { className: 'kbm-pk-caps' }, h('span', { className: 'kbm-pk-prov' }, m.provider), KBM_DEF_CAPS.filter((c) => m.caps.indexOf(c.k) >= 0).map((c) => h('span', { key: c.k, title: c.label }, kbmSvg(c.d, c.c, 13))))),
          h('span', { className: 'kbm-mono kbm-pk-meta' }, w !== '' ? w : m.short),
          (isCur ? h('span', { className: 'kbm-pk-cur', title: kbe('In use', 'Utilisé') }, Icon('check', 14)) : null),
          h('button', { type: 'button', className: 'kbm-pk-star' + (fav ? ' on' : ''), 'data-kb': 'model-picker-fav', 'aria-label': fav ? kbe('Remove from favourites', 'Retirer des favoris') : kbe('Add to favourites', 'Ajouter aux favoris'), 'aria-pressed': String(fav), onClick: (ev) => { ev.stopPropagation(); setFavs((old) => kbmFavToggle(old, m)) } }, Icon('star', 14)),
          (i < 9 ? h('kbd', { className: 'kbm-pk-kbd' }, '⌘' + String(i + 1)) : null))
      }
      const sel = st.none === true ? null : st.sel
      const miss = (sel !== null && matchFn !== null) ? kbmMisses(sel, st.req) : []
      const needsLine = (sel !== null && hasNeeds && nActive > 0)
        ? (miss.length === 0
          ? h('p', { className: 'kbm-pk-fit ok', 'data-kb': 'model-picker-fit' }, Icon('check', 14), kbe('Meets all {n} needs', 'Répond aux {n} besoins').replace('{n}', String(nActive)))
          : h('p', { className: 'kbm-pk-fit ko', 'data-kb': 'model-picker-fit' }, Icon('triangleAlert', 14), h('span', null, h('strong', null, kbe('Misses {a} of {n} needs', 'Manque {a} besoins sur {n}').replace('{a}', String(miss.length)).replace('{n}', String(nActive))), h('br'), miss.join(' · '))))
        : null
      const side = (st.none === true)
        ? h('div', { className: 'kbm-pk-side' },
          h('p', { className: 'kbm-pk-p' }, kbe('No fallback: if the primary model fails, this role stops.', 'Pas de secours : si le modèle principal échoue, ce rôle s’arrête.')),
          h('div', { className: 'kbm-pk-act' }, h('button', { type: 'button', className: 'kbm-pk-use', 'data-kb': 'model-picker-use', onClick: () => use(null, true) }, kbe('Use no fallback', 'Aucun secours'))))
        : (sel === null)
            ? h('div', { className: 'kbm-pk-side' }, h('p', { className: 'kbm-pk-p' }, kbe('Pick a model in the list to see what it does.', 'Choisis un modèle dans la liste pour voir ce qu’il fait.')))
            : h('div', { className: 'kbm-pk-side', 'data-kb': 'model-picker-details' },
              kbmCardBody(sel),
              needsLine,
              (changed ? h('label', { className: 'kbm-pk-keep' }, h('input', { type: 'checkbox', checked: st.keep, 'data-kb': 'model-picker-keep', onChange: (ev) => set({ keep: ev.target.checked }) }), h('span', null, kbe('Keep these filters as the needs of {r}', 'Garder ces filtres comme besoins de {r}').replace('{r}', String(props.role || '')))) : null),
              h('div', { className: 'kbm-pk-act' },
                h('button', { type: 'button', className: 'kbm-pk-use', 'data-kb': 'model-picker-use', disabled: f.isAuto === true || why(sel) !== '', title: why(sel), onClick: () => use(sel, false) },
                  which === 'fallback' ? kbe('Use as fallback', 'Utiliser en secours') : kbe('Use as primary', 'Utiliser comme principal'))))
      const title = which === 'fallback' ? kbe('Fallback model', 'Modèle de secours') : kbe('Primary model', 'Modèle principal')
      const tierWords = Array.isArray(f.needList) ? f.needList : []
      const chipsRo = []
      if (hasNeeds) {
        const td = KBM_DEF_TYPES.find((x) => x.k === st.type)
        if (td !== undefined) chipsRo.push(h('span', { key: 'ty', className: 'kbm-pk-chip on', style: { borderColor: td.c, background: kbmTint(td.c), color: 'var(--kbm-text)' } }, kbmSvg(td.d, td.c, 13), td.label))
        if (tierWords[st.need] !== undefined) chipsRo.push(h('span', { key: 'tier', className: 'kbm-pk-chip on' }, tierWords[st.need]))
        for (const x of KBM_DEF_INPUTS) if (st.req.in.indexOf(x.k) >= 0) chipsRo.push(h('span', { key: 'i' + x.k, className: 'kbm-pk-chip on', style: { borderColor: x.c, background: kbmTint(x.c), color: 'var(--kbm-text)' } }, kbmSvg(x.d, x.c, 13), x.label))
        for (const x of KBM_DEF_OUTPUTS) if (st.req.out.indexOf(x.k) >= 0) chipsRo.push(h('span', { key: 'o' + x.k, className: 'kbm-pk-chip on', style: { borderColor: x.c, background: kbmTint(x.c), color: 'var(--kbm-text)' } }, kbmSvg(x.d, x.c, 13), x.label))
        for (const x of KBM_DEF_CAPS) if (st.req.caps.indexOf(x.k) >= 0) chipsRo.push(h('span', { key: 'c' + x.k, className: 'kbm-pk-chip on', style: { borderColor: x.c, background: kbmTint(x.c), color: 'var(--kbm-text)' } }, kbmSvg(x.d, x.c, 13), x.label))
      }
      const typeChips = KBM_DEF_TYPES.filter((td) => catalog === null || (Array.isArray(catalog[td.k]) && catalog[td.k].length > 0) || td.k === st.type).map((td) => {
        const on = st.type === td.k
        const locked = which === 'fallback' && td.k !== typeK0
        return h('button', { type: 'button', key: td.k, className: 'kbm-pk-chip' + (on ? ' on' : ''), style: on ? { borderColor: td.c, background: kbmTint(td.c), color: 'var(--kbm-text)' } : undefined, disabled: locked, 'aria-pressed': String(on), 'data-kb': 'model-picker-type', 'data-type': td.k, onClick: () => set({ type: td.k, need: 0, req: { in: [], out: [], caps: [] }, sel: null, prov: '' }) },
          kbmSvg(td.d, td.c, 13), td.label, (catalog !== null && Array.isArray(catalog[td.k]) ? h('span', { className: 'kbm-pk-rc' }, String(catalog[td.k].length)) : null))
      })
      const filterPanel = hasNeeds === false ? null : h('div', { className: 'kbm-pk-fx', 'data-kb': 'model-picker-needs' },
        h('div', { className: 'kbm-pk-fxh' },
          h('button', { type: 'button', className: 'kbm-pk-fxt', 'aria-expanded': String(st.fopen), 'data-kb': 'model-picker-needs-toggle', onClick: () => set({ fopen: !st.fopen }) }, Icon('chevronRight', 14), h('strong', null, kbe('Needs of {r}', 'Besoins de {r}').replace('{r}', String(props.role || ''))), h('span', { className: 'kbm-pk-sub' }, kbe('· {a} active · {n} of {all}', '· {a} actifs · {n} sur {all}').replace('{a}', String(nActive)).replace('{n}', String(nMatch)).replace('{all}', String(pool.length))), h('span', { className: 'kbm-pk-lnk' }, st.fopen ? kbe('Hide', 'Masquer') : kbe('Edit', 'Modifier'))),
          h('span', { className: 'kbm-cb-fill' }),
          (changed ? h('button', { type: 'button', className: 'kbm-pk-lnk', 'data-kb': 'model-picker-needs-reset', onClick: () => set({ type: typeK0, req: kbmReqCopy(f.req), need: (typeof f.needIdx === 'number' ? f.needIdx : 0), sel: cur }) }, kbe('Back to the role’s needs', 'Revenir aux besoins du rôle')) : null),
          (nActive > 0 ? h('button', { type: 'button', className: 'kbm-pk-lnk', onClick: () => set({ req: { in: [], out: [], caps: [] }, on: true }) }, kbe('Clear', 'Effacer')) : null),
          h('label', { className: 'kbm-pk-sw' }, h('input', { type: 'checkbox', checked: st.on, 'data-kb': 'model-picker-req', onChange: (ev) => set({ on: ev.target.checked }) }), kbe('Apply', 'Appliquer'))),
        (st.fopen
          ? h('div', { className: 'kbm-pk-fxb' },
            h('div', { className: 'kbm-pk-fxr' }, h('span', { className: 'kbm-pk-fxk' }, kbe('Type', 'Type')), h('div', { className: 'kbm-pk-fxc' }, typeChips)),
            (tierWords.length > 0 ? h('div', { className: 'kbm-pk-fxr' }, h('span', { className: 'kbm-pk-fxk' }, kbe('Tier', 'Palier')), h('div', { className: 'kbm-pk-fxc' }, h('div', { className: 'kbm-pk-seg', role: 'group', 'aria-label': kbe('Tier', 'Palier') }, tierWords.map((w, i) => h('button', { type: 'button', key: w, className: st.need === i ? 'on' : '', 'aria-pressed': String(st.need === i), 'data-kb': 'model-picker-tier', onClick: () => set({ need: i }) }, w))), h('span', { className: 'kbm-pk-sub' }, kbe('used when Kybernos chooses', 'utilisé quand Kybernos choisit')))) : null),
            h('div', { className: 'kbm-pk-fxr' }, h('span', { className: 'kbm-pk-fxk' }, kbe('In / out', 'Entrée / sortie')), h('div', { className: 'kbm-pk-fxc' },
              KBM_DEF_INPUTS.map((x) => kbmNeedChip(x, st.req.in.indexOf(x.k) >= 0, () => flip('in', x.k))),
              h('span', { className: 'kbm-pk-fxk2' }, '→'),
              KBM_DEF_OUTPUTS.map((x) => kbmNeedChip(x, st.req.out.indexOf(x.k) >= 0, () => flip('out', x.k))))),
            h('div', { className: 'kbm-pk-fxr' }, h('span', { className: 'kbm-pk-fxk' }, kbe('Can', 'Sait')), h('div', { className: 'kbm-pk-fxc' }, KBM_DEF_CAPS.map((x) => kbmNeedChip(x, st.req.caps.indexOf(x.k) >= 0, () => flip('caps', x.k))))))
          : h('div', { className: 'kbm-pk-fxs' }, chipsRo)))
      // Nothing matches: say which need is in the way, and what each relaxing would give.
      const emptyView = () => {
        const L0 = base(true)
        const opts = []
        const drop = (key, defs) => { for (const x of defs) if (st.req[key].indexOf(x.k) >= 0) { const r2 = kbmReqCopy(st.req); r2[key] = r2[key].filter((y) => y !== x.k); const c = L0.filter((m) => kbmMatches(m, r2)).length; if (c > 0) opts.push({ k: key + ':' + x.k, label: x.label, n: c, key: key, id: x.k }) } }
        drop('in', KBM_DEF_INPUTS); drop('out', KBM_DEF_OUTPUTS); drop('caps', KBM_DEF_CAPS)
        opts.sort((a, b) => b.n - a.n)
        const where = st.prov !== '' ? kbe('from {p}', 'chez {p}').replace('{p}', st.prov) : (st.src !== 'all' ? kbe('in this list', 'dans cette liste') : '')
        return h('div', { className: 'kbm-pk-empty', 'data-kb': 'model-picker-empty' },
          h('strong', null, kbe('No model {w} meets the {n} needs.', 'Aucun modèle {w} ne répond aux {n} besoins.').replace('{w}', where).replace('{n}', String(nActive))),
          (opts.length > 0 ? h('span', { className: 'kbm-pk-sub' }, kbe('One need is in the way. Relax it to see models:', 'Un besoin bloque. Retire-le pour voir des modèles :')) : (L0.length > 0 ? h('span', { className: 'kbm-pk-sub' }, kbe('{n} models, but each misses several needs.', '{n} modèles, mais chacun manque plusieurs besoins.').replace('{n}', String(L0.length))) : null)),
          (opts.length > 0 ? h('div', { className: 'kbm-pk-fxc' }, opts.slice(0, 4).map((o) => h('button', { type: 'button', key: o.k, className: 'kbm-pk-chip', 'data-kb': 'model-picker-drop', onClick: () => flip(o.key, o.id) }, Icon('x', 12), kbe('Drop “{x}”', 'Retirer « {x} »').replace('{x}', o.label), h('span', { className: 'kbm-pk-rc' }, '→ ' + String(o.n))))) : null),
          h('div', { className: 'kbm-pk-fxc' },
            ((st.prov !== '' || st.src !== 'all' || q !== '') ? h('button', { type: 'button', className: 'kbm-pk-lnk', onClick: () => set({ prov: '', src: 'all', q: '' }) }, kbe('Look in all providers', 'Chercher chez tous les fournisseurs')) : null),
            h('button', { type: 'button', className: 'kbm-pk-lnk', onClick: () => set({ on: false }) }, kbe('Show everything, ignore the needs', 'Tout montrer, sans les besoins'))))
      }
      const provBtn = st.prov !== '' ? [tile(st.prov, 'sm'), h('span', { key: 'p' }, st.prov)] : [kbmSvg(KBM_I.layers, 'currentColor', 14), h('span', { key: 'a' }, kbe('All providers', 'Tous les fournisseurs'))]
      return h('div', { className: 'kbm-pk-back', onMouseDown: (ev) => { if (ev.target === ev.currentTarget) props.onClose() } },
        h('div', { className: 'kbm-pk', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, 'data-kb': 'model-picker', 'data-which': which, onKeyDown: onKey },
          h('div', { className: 'kbm-pk-head' },
            h('strong', null, title),
            (props.role ? h('span', { className: 'kbm-pk-sub' }, props.role) : null),
            h('span', { className: 'kbm-cb-fill' }),
            h('button', { type: 'button', className: 'kbm-pk-x', 'aria-label': kbe('Close', 'Fermer'), onClick: props.onClose }, Icon('x', 16))),
          h('div', { className: 'kbm-pk-body' },
            h('div', { className: 'kbm-pk-mid', onMouseDown: (ev) => { if (st.pop && !ev.target.closest('.kbm-pk-pop,.kbm-pk-prov-btn')) set({ pop: false }) } },
              h('div', { className: 'kbm-pk-top' },
                h('div', { className: 'kbm-pk-search' }, kbmSvg(KBM_I.search, 'currentColor', 14),
                  h('input', { ref: qRef, type: 'text', value: st.q, 'data-kb': 'model-picker-search', placeholder: kbe('Search models…', 'Rechercher un modèle…'), 'aria-label': kbe('Search models', 'Rechercher un modèle'), autoComplete: 'off', spellCheck: false, onChange: (ev) => set({ q: ev.target.value }) })),
                h('button', { type: 'button', className: 'kbm-pk-prov-btn' + (st.prov !== '' ? ' on' : ''), 'aria-expanded': String(st.pop), 'data-kb': 'model-picker-provider', onClick: () => set({ pop: !st.pop }) }, provBtn, Icon('chevronRight', 14)),
                (props.wk !== undefined && props.wk !== null && props.wk.available === true ? h(KbV9RunsOn, { wk: props.wk }) : null)),
              (st.pop ? h('div', { className: 'kbm-pk-pop', role: 'listbox', 'aria-label': kbe('Provider', 'Fournisseur') },
                h('button', { type: 'button', className: 'kbm-pk-pv' + (st.prov === '' ? ' on' : ''), 'data-kb': 'model-picker-prov', 'data-prov': '', onClick: () => set({ prov: '', pop: false }) }, kbmSvg(KBM_I.layers, 'currentColor', 14), h('span', { className: 'kbm-pk-rl' }, kbe('All providers', 'Tous les fournisseurs'))),
                provs.map((p) => h('button', { type: 'button', key: p, className: 'kbm-pk-pv' + (st.prov === p ? ' on' : ''), 'data-kb': 'model-picker-prov', 'data-prov': p, onClick: () => set({ prov: p, pop: false }) }, tile(p, 'sm'), h('span', { className: 'kbm-pk-rl' }, p), h('span', { className: 'kbm-pk-rc' }, String(provCount(p)))))) : null),
              h('div', { className: 'kbm-pk-src', role: 'tablist', 'aria-label': kbe('Source', 'Source') }, KBM_PICK_SRC.map((s) => h('button', { type: 'button', key: s[0], role: 'tab', className: st.src === s[0] ? 'on' : '', 'aria-selected': String(st.src === s[0]), 'data-kb': 'model-picker-rail', 'data-rail': s[0], onClick: () => set({ src: s[0] }) }, kbe(s[1], s[2])))),
              filterPanel,
              h('div', { className: 'kbm-pk-list', role: 'listbox', 'aria-label': title },
                (which === 'fallback'
                  ? h('div', { role: 'option', 'aria-selected': String(st.none === true), className: 'kbm-pk-row' + (st.none === true ? ' pick' : ''), 'data-kb': 'model-picker-row', 'data-model': '', onClick: () => set({ none: true }), onDoubleClick: () => use(null, true) },
                    h('span', { className: 'kbm-pk-tile' }, Icon('x', 13)),
                    h('span', { className: 'kbm-pk-rn' }, h('span', { className: 'kbm-pk-id' }, kbe('No fallback', 'Pas de secours'))),
                    (cur === null ? h('span', { className: 'kbm-pk-cur' }, Icon('check', 14)) : null))
                  : null),
                kbAutoUi('Reco', { text: f.prompt, role: f.roleName, pool: pool0, sel: st.sel, pick: (m) => set({ sel: m, none: false }), use: (m) => use(m, false) }),
                groups.map((x) => [h('div', { key: 'g' + x.g.k, className: 'kbm-cb-grp', role: 'presentation' }, h('span', null, kbmGroupWord(x.g)), h('span', null, String(x.list.length)))].concat(x.list.map(row))),
                (shown.length === 0 ? emptyView() : null),
                ((hidden > 0 && shown.length > 0) ? h('div', { className: 'kbm-pk-hid' }, kbe('{n} more hidden by the needs.', '{n} de plus masqués par les besoins.').replace('{n}', String(hidden)), ' ', h('button', { type: 'button', className: 'kbm-pk-lnk', onClick: () => set({ on: false }) }, kbe('Show them', 'Les montrer'))) : null)),
              h('div', { className: 'kbm-cb-foot' },
                h('span', null, kbe('{n} models', '{n} modèles').replace('{n}', String(shown.length))),
                h('span', { className: 'kbm-cb-keys' }, kbe('click to look · double-click or ⌘1–9 to use · esc close', 'clic pour voir · double-clic ou ⌘1–9 pour choisir · échap fermer')))),
            side)))
    }
    // The button beside a model field that opens the full picker.
    const KbmBrowse = (props) => {
      const pair = React.useState(false)
      const open = pair[0]
      const setOpen = pair[1]
      const label = props.which === 'fallback' ? kbe('Browse fallback models', 'Parcourir les modèles de secours') : kbe('Browse models', 'Parcourir les modèles')
      return h(React.Fragment, null,
        h('button', { type: 'button', className: 'kbm-pill kbm-mf-browse', 'data-kb': 'model-picker-open', 'data-which': props.which, disabled: props.f.isAuto === true, title: label, 'aria-label': label, onClick: () => setOpen(true) }, kbmSvg(KBM_I.layers, 'currentColor', 12), kbe('Browse', 'Parcourir')),
        (open ? h(KbmPicker, { f: props.f, which: props.which, role: props.f.roleName, onClose: () => setOpen(false) }) : null))
    }
    // The two model fields of a role (primary, fallback) with the probe button, from the role's view-model `f`.
    const kbmRoleFields = (f) => h('div', { className: 'kbm-mf' },
      h('div', { className: 'kbm-mf-row' },
        h('span', { className: 'kbm-mono kbm-mf-lab' }, kbe('Primary', 'Principal')),
        h(KbmCombo, { cid: f.cid + '-p', label: kbe('Primary model', 'Modèle principal'), pool: f.pool, searchPool: f.searchPool, value: f.primaryId, valueProvider: f.primaryProvider, matchFn: f.matchFn, typeOf: f.type, disabled: f.isAuto, disabledText: kbe('Kybernos picks', 'Kybernos choisit'), panelMode: f.panelMode, onInspect: f.inspect, onPick: f.pickPrimary, noneText: kbe('No model', 'Aucun modèle') }),
        h(KbmBrowse, { f: f, which: 'primary' }),
        h('button', { type: 'button', className: 'kbm-pill kbm-mf-probe', onClick: f.runCheck, title: kbe('Run a real health probe on the models of this role', 'Tester pour de vrai les modèles de ce rôle') },
          kbmSvg(KBM_I.pulse, '#16A34A', 12), ' ' + kbe('Probe all', 'Tout tester'))),
      h('div', { className: 'kbm-mf-row' },
        h('span', { className: 'kbm-mono kbm-mf-lab' }, kbe('Fallback', 'Secours')),
        h(KbmCombo, { cid: f.cid + '-f', label: kbe('Fallback model', 'Modèle de secours'), pool: f.pool, value: f.fallbackId, noneLabel: kbe('No fallback', 'Pas de secours'), onNone: f.clearFallback, disabledOf: f.fallbackWhy, disabled: f.isAuto, disabledText: kbe('Kybernos picks', 'Kybernos choisit'), panelMode: f.panelMode, onInspect: f.inspect, onPick: f.pickFallback, noneText: kbe('No fallback', 'Pas de secours') }),
        h(KbmBrowse, { f: f, which: 'fallback' })))
    // One member on the sheet's Model page (mockup v9): who it is, where it runs, its primary and its fallback, each opening the model picker.
    const KbV9MemberModel = (props) => {
      const r = props.r
      const f = r.mf
      const wk = r.wkCfg
      const pair = React.useState(null)
      const pool = Array.isArray(f.pool) ? f.pool : []
      const primary = pool.find((m) => m.id === f.primaryId && (!f.primaryProvider || m.provider === f.primaryProvider)) || pool.find((m) => m.id === f.primaryId) || null
      const fallback = pool.find((m) => m.id === f.fallbackId) || null
      const nReq = f.req.in.length + f.req.out.length + f.req.caps.length
      const runsOn = (() => {
        if (wk === undefined || wk === null) return kbe('Runs on Kybernos', 'Tourne sur Kybernos')
        const on = wk.chosenInst !== null && wk.chosenInst !== undefined ? wk.chosenInst.label : 'Kybernos'
        const dg = (Array.isArray(wk.instances) ? wk.instances : []).filter((x) => wk.delegateWorkers.indexOf(x.id) >= 0).map((x) => x.label)
        return kbe('Runs on {w}', 'Tourne sur {w}').replace('{w}', on) + (dg.length > 0 ? kbe(' · can delegate to {d}', ' · peut déléguer à {d}').replace('{d}', dg.join(', ')) : '')
      })()
      const state = r.isAuto === true ? ['ok', kbe('Kybernos picks', 'Kybernos choisit')] : (primary === null && f.primaryId === '' ? ['bad', kbe('no model', 'aucun modèle')] : (r.failed === true ? ['bad', kbe('failed', 'en panne')] : (fallback === null ? ['warn', kbe('no fallback', 'pas de secours')] : ['ok', kbe('ready', 'prêt')])))
      const row = (which, m) => {
        const miss = m !== null && nReq > 0 ? kbmMisses(m, f.req) : []
        const label = which === 'primary' ? kbe('Primary', 'Principal') : kbe('Fallback', 'Secours')
        return h('div', { className: 'sl9', 'data-kb': 'agent-model-slot', 'data-which': which },
          h('span', { className: 'lb9' }, label),
          (m !== null
            ? h(React.Fragment, null, h('span', { className: 'pl lt' }, String(m.provider || '?').charAt(0).toUpperCase()),
              h('span', { className: 'grow' }, h('strong', { className: 'mono' }, m.id), h('span', { className: 'sub' }, [m.provider, m.short].filter((x) => typeof x === 'string' && x !== '').join(' · '))),
              (nReq > 0 ? (miss.length === 0 ? h('span', { className: 'st9 ok' }, Icon('check', 13), kbe('meets the needs', 'répond aux besoins')) : h('span', { className: 'st9 warn', title: miss.join(', ') }, Icon('triangleAlert', 13), kbe('misses {n}', 'manque {n}').replace('{n}', String(miss.length)))) : null))
            : h('span', { className: 'grow sub' }, which === 'primary' ? (f.primaryId !== '' ? f.primaryId : kbe('No model yet', 'Pas encore de modèle')) : kbe('None: the member stops if the primary fails', 'Aucun : le membre s’arrête si le principal échoue'))),
          (which === 'fallback' && m !== null ? h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'data-kb': 'agent-model-clear', disabled: r.isAuto === true, onClick: f.clearFallback }, kbe('Remove', 'Retirer')) : null),
          h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kb': 'model-picker-open', 'data-which': which, disabled: r.isAuto === true, onClick: () => pair[1](which) }, m !== null ? kbe('Change…', 'Changer…') : kbe('Choose…', 'Choisir…')))
      }
      return h('section', { className: 'c4 mc9', 'data-kb': 'agent-model-member', 'data-role': r.id },
        h('div', { className: 'row', style: { marginBottom: '8px' } },
          h('span', { className: 'kb9v-face av4 ini', style: { width: '30px', height: '30px' } }, h('span', null, r.initial), (r.face.avatarUrl !== '' ? h('img', { src: r.face.avatarUrl, alt: '', onError: (ev) => { try { ev.currentTarget.remove() } catch (e) { /* img */ } } }) : null)),
          h('span', { className: 'grow' }, h('strong', null, r.name), h('span', { className: 'sub', style: { display: 'block' } }, String(r.tag || '').charAt(0) + String(r.tag || '').slice(1).toLowerCase())),
          h('span', { className: 'eng9', 'data-kb': 'agent-model-runs-on' }, h('span', { className: 'pl kb' }, Icon('sparkles', 14)), h('span', null, runsOn)),
          h('span', { className: 'dot4 ' + (state[0] === 'warn' ? '' : state[0]) }),
          h('span', { className: 'sub', 'data-kb': 'agent-model-state' }, state[1])),
        row('primary', primary), row('fallback', fallback),
        (pair[0] !== null ? h(KbmPicker, { f: f, which: pair[0], role: f.roleName, wk: wk, onClose: () => pair[1](null) }) : null))
    }
    // The Model page of a role: who runs it (worker), primary and fallback with the Kybernos models one click away, the needs on one line.
    // The selector (KbmPicker) opens from « All models… » or « Needs »; the role's needs are its filters.
    const KbmModelPage = (props) => {
      const r = props.r
      const f = r.mf
      const wk = r.wkCfg
      const pair = React.useState(null)
      const pk = pair[0]
      const setPk = pair[1]
      const pool = Array.isArray(f.pool) ? f.pool : []
      const match = typeof f.matchFn === 'function' ? f.matchFn : () => true
      const nMatch = pool.filter(match).length
      const primary = pool.find((m) => m.id === f.primaryId && (!f.primaryProvider || m.provider === f.primaryProvider)) || pool.find((m) => m.id === f.primaryId) || null
      const fallback = pool.find((m) => m.id === f.fallbackId) || null
      const nReq = f.req.in.length + f.req.out.length + f.req.caps.length
      const tile = (p, accent) => h('span', { className: 'kbm-pk-tile', style: accent ? { background: kbmTint(accent), color: accent } : undefined, 'aria-hidden': 'true' }, String(p || '?').charAt(0).toUpperCase())
      const workers = [{ id: 'kybernos', label: 'Kybernos', accent: '#C33543' }].concat(((wk !== undefined && wk.available === true && Array.isArray(wk.instances)) ? wk.instances : []).map((wi) => ({ id: wi.id, label: wi.label, accent: wi.accent || '#3B82F6', title: wi.label + ' (External · ' + wi.driverId + ')' })))
      const slot = (which, m, otherId) => {
        const lab = which === 'primary' ? kbe('Primary', 'Principal') : kbe('Fallback', 'Secours')
        const miss = (m !== null) ? kbmMisses(m, f.req) : []
        const quick = pool.filter((x) => kbmRouteKind(x.provider) === 'kybernos' && match(x) && x.id !== otherId).slice(0, 4)
        return h('div', { className: 'kbm-mp-slot', 'data-kb': 'role-model-slot', 'data-which': which },
          h('span', { className: 'kbm-mp-lab' }, lab),
          h('div', { className: 'kbm-mp-main' },
            (m !== null
              ? [tile(m.provider), h('span', { key: 'i', className: 'kbm-mp-id' },
                h('strong', { className: 'kbm-mono' }, m.id),
                h('span', { className: 'kbm-mp-sub' }, m.provider + (m.short !== '' ? ' · ' + m.short : '')),
                (nReq > 0 ? (miss.length === 0 ? h('span', { className: 'kbm-mp-fit ok' }, Icon('check', 13), kbe('Meets the needs', 'Répond aux besoins')) : h('span', { className: 'kbm-mp-fit ko' }, Icon('triangleAlert', 13), kbe('Misses: ', 'Manque : ') + miss.join(', '))) : null))]
              : h('span', { className: 'kbm-mp-sub kbm-mp-none' }, which === 'primary' ? kbe('No model: this role cannot answer.', 'Aucun modèle : ce rôle ne peut pas répondre.') : kbe('No fallback: if the primary fails, the role stops.', 'Pas de secours : si le principal échoue, le rôle s’arrête.'))),
            h('span', { className: 'kbm-cb-fill' }),
            ((which === 'fallback' && m !== null) ? h('button', { type: 'button', className: 'kbm-pill', 'data-kb': 'role-model-clear', onClick: f.clearFallback }, kbe('Remove', 'Retirer')) : null),
            h('button', { type: 'button', className: 'kbm-pill', 'data-kb': 'model-picker-open', 'data-which': which, onClick: () => setPk({ which: which, filters: false }) }, m !== null ? kbe('All models…', 'Tous les modèles…') : kbe('Choose', 'Choisir'))),
          (quick.length > 0 ? h('div', { className: 'kbm-mp-quick' }, h('span', { className: 'kbm-mp-sub' }, 'Kybernos'),
            quick.map((x) => h('button', { type: 'button', key: x.id, className: 'kbm-mp-q' + (m !== null && m.id === x.id ? ' on' : ''), 'data-kb': 'role-model-quick', 'data-model': x.id, onClick: () => { if (which === 'primary') f.pickPrimary(x); else f.pickFallback(x) } }, tile(x.provider), x.id))) : null))
      }
      const td = KBM_DEF_TYPES.find((x) => x.k === f.typeK)
      const needChips = [].concat(
        (td !== undefined ? [h('span', { key: 'ty', className: 'kbm-pk-chip on', style: { borderColor: td.c, background: kbmTint(td.c), color: 'var(--kbm-text)' } }, kbmSvg(td.d, td.c, 13), td.label)] : []),
        (f.needList[f.needIdx] !== undefined ? [h('span', { key: 'tier', className: 'kbm-pk-chip on' }, f.needList[f.needIdx])] : []),
        KBM_DEF_INPUTS.filter((x) => f.req.in.indexOf(x.k) >= 0).map((x) => h('span', { key: 'i' + x.k, className: 'kbm-pk-chip on', style: { borderColor: x.c, background: kbmTint(x.c), color: 'var(--kbm-text)' } }, kbmSvg(x.d, x.c, 13), x.label)),
        KBM_DEF_OUTPUTS.filter((x) => f.req.out.indexOf(x.k) >= 0).map((x) => h('span', { key: 'o' + x.k, className: 'kbm-pk-chip on', style: { borderColor: x.c, background: kbmTint(x.c), color: 'var(--kbm-text)' } }, kbmSvg(x.d, x.c, 13), x.label)),
        KBM_DEF_CAPS.filter((x) => f.req.caps.indexOf(x.k) >= 0).map((x) => h('span', { key: 'c' + x.k, className: 'kbm-pk-chip on', style: { borderColor: x.c, background: kbmTint(x.c), color: 'var(--kbm-text)' } }, kbmSvg(x.d, x.c, 13), x.label)))
      const external = (wk !== undefined && wk.available === true && wk.engine === 'worker')
      return h('div', { className: 'kbm-mp', 'data-kb': 'role-model-page' },
        h('div', { className: 'kbm-mp-top' },
          h('span', { className: 'kbm-mp-lab' }, kbe('Runs on', 'Tourne sur')),
          h('span', { className: 'kbm-cb-fill' }),
          h('button', { type: 'button', className: 'kbm-pill kbm-mf-probe', onClick: f.runCheck, title: kbe('Run a real health probe on the models of this role', 'Tester pour de vrai les modèles de ce rôle') }, kbmSvg(KBM_I.pulse, '#16A34A', 12), ' ' + kbe('Probe all', 'Tout tester'))),
        ((wk !== undefined && wk.available === true)
          ? h('div', { className: 'kbm-mp-workers', 'data-kb': 'role-worker-select', role: 'group', 'aria-label': kbe('Role worker', 'Worker du rôle') }, workers.map((w) => h('button', { type: 'button', key: w.id, className: 'kbm-mp-w' + (wk.workerId === w.id ? ' on' : ''), 'aria-pressed': String(wk.workerId === w.id), title: w.title || (w.id === 'kybernos' ? 'Kybernos (Built-in) · Skills, Memory & optional delegation to external workers.' : w.label), 'data-worker': w.id, onClick: () => wk.setWorker(w.id) }, tile(w.label, w.accent), w.label)))
          : null),
        ((wk !== undefined && wk.available === true && wk.engine === 'llm' && Array.isArray(wk.instances) && wk.instances.length > 0)
          ? h('div', { className: 'kbm-mp-deleg', 'data-kb': 'role-delegate-workers' }, h('span', { className: 'kbm-mp-sub' }, kbe('Can delegate to', 'Peut déléguer à')),
            wk.instances.map((wi) => { const on = wk.delegateWorkers.indexOf(wi.id) >= 0; return h('button', { type: 'button', key: wi.id, className: 'kbm-mp-dg' + (on ? ' on' : ''), 'aria-pressed': String(on), title: wi.label, 'aria-label': wi.label, onClick: () => wk.toggleDelegate(wi.id) }, tile(wi.label, wi.accent || '#3B82F6')) }))
          : null),
        (external
          ? h('div', { className: 'kbm-mf kbm-mp-ext' },
            h('div', { className: 'kbm-mf-row' }, h('span', { className: 'kbm-mono kbm-mf-lab' }, kbe('Model', 'Modèle')),
              h('select', { className: 'kbm-cb-field kbm-mp-sel', 'aria-label': kbe('Worker model', 'Modèle du worker'), value: wk.workerModelId, disabled: wk.visModels.length === 0, onChange: (ev) => wk.setWorkerModel(ev.target.value) },
                (wk.visModels.length === 0 ? [h('option', { key: 'native', value: '' }, kbe('Driver native model', 'Modèle natif du pilote'))] : wk.visModels.map((wm) => h('option', { key: wm.id, value: wm.id }, (wm.label || wm.id) + ' (' + wm.id + ')'))))),
            h('div', { className: 'kbm-mf-row' }, h('span', { className: 'kbm-mono kbm-mf-lab' }, kbe('Fallback', 'Secours')),
              h('input', { type: 'text', className: 'kbm-cb-field kbm-mp-sel', placeholder: kbe('Optional Kybernos (Built-in) LLM fallback', 'Modèle de secours Kybernos (intégré), facultatif'), value: wk.workerFallback, onChange: (ev) => wk.setWorkerFallback(ev.target.value) })))
          : (r.isAuto
            ? h('div', { className: 'kbm-mp-auto', 'data-kb': 'role-model-auto' }, h('span', { className: 'kbm-mp-lab' }, 'Kybernos chooses'), h('strong', { className: 'kbm-mono' }, r.pickName), h('span', { className: 'kbm-mp-sub' }, r.pickReasonShort), h('span', { className: 'kbm-cb-fill' }), h('span', { className: 'kbm-mp-sub' }, r.skipped))
            : [slot('primary', primary, f.fallbackId), slot('fallback', fallback, f.primaryId)])),
        ((r.showDownWarning) ? h('div', { className: 'kbm-mp-down', role: 'alert' }, h('span', { className: 'kbm-cb-fill' }, r.downText), h('button', { type: 'button', className: 'kbm-pill', onClick: r.enableAuto }, 'Let Kybernos manage')) : null),
        h('div', { className: 'kbm-mp-needs', 'data-kb': 'role-needs' },
          h('div', { className: 'kbm-mp-chips' }, needChips),
          (r.showToggle ? h('label', { className: 'kbm-mp-auto-sw' }, h('button', { type: 'button', role: 'switch', 'aria-checked': r.autoPressed, 'aria-label': 'Kybernos manages this model', className: 'kbm-mp-sw' + (r.autoPressed === 'true' ? ' on' : ''), onClick: r.toggleAuto }, h('span', null)), kbe('Kybernos manages this model', 'Kybernos gère ce modèle')) : null),
          h('button', { type: 'button', className: 'kbm-pill', 'data-kb': 'role-needs-edit', onClick: () => setPk({ which: 'primary', filters: true }) }, kbmSvg(KBM_I.layers, 'currentColor', 12), kbe('Needs', 'Besoins'))),
        (nMatch === 0 ? h('p', { className: 'kbm-mp-fit ko' }, Icon('triangleAlert', 13), kbe('No model meets these needs. Open Needs to relax one.', 'Aucun modèle ne répond à ces besoins. Ouvre Besoins pour en retirer un.')) : null),
        (primary !== null ? h('details', { className: 'kbm-mp-det', 'data-kb': 'role-model-details' }, h('summary', null, kbe('Details of {m}', 'Détails de {m}').replace('{m}', primary.id)), kbmCardBody(primary)) : null),
        (pk !== null ? h(KbmPicker, { f: f, which: pk.which, role: f.roleName, openFilters: pk.filters, onClose: () => setPk(null) }) : null))
    }
    // Sections of the role editor that are built but not shown for now (none today: a call speaks the role's voice, Settings › Audio & Video Calls).
    const KBM_HIDDEN_SECTIONS = {}
    // « Calls and face » of a member: call it now, then what is the member's own in a call (language, way of calling, face), saved per member by the Calls plugin
    // (2026-12-06: it used to be a face choice here and the rest in Settings › Audio & Video Calls). Providers, keys, limits and price stay in Settings › Audio & Video Calls.
    const kbmRoleCalls = (r) => {
      if (r.hasCall !== true) return h('p', { className: 'kbm-rc-note', 'data-kb': 'role-calls-absent' }, kbe('Calls come with the Calls plugin, which is not running here.', 'Les appels viennent du plugin Appels, qui ne tourne pas ici.'))
      // Mockup v9: the two calls as rows of a list, then the face, then how a voice call sounds.
      const callRow = (kb, icon, title, tip, run) => h('button', { type: 'button', className: 'it', 'data-kb': kb, title: tip, onClick: run },
        h('span', { className: 'ic', style: { width: '32px', height: '32px', borderRadius: '9px', display: 'grid', placeItems: 'center', background: 'var(--dsw-alias-bg-module-platform)' } }, Icon(icon)),
        h('span', { className: 'ttx' }, h('strong', null, title), h('span', { className: 'sub' }, tip)), Icon('chevronRight', 14))
      return h('div', { className: 'kbm-rc', 'data-kb': 'role-calls' },
        h('div', { className: 'list', style: { marginBottom: '12px' } },
          callRow('role-call-voice', 'phone', kbe('Voice call with {n}', 'Appel vocal avec {n}').replace('{n}', r.name), r.voiceCallTip, r.callVoice),
          callRow('role-call-video', 'video', kbe('Video call with {n}', 'Appel vidéo avec {n}').replace('{n}', r.name), r.videoCallTip, r.callVideo)),
        h(KbAgentFace, { agent: r.callAgent, name: r.name, portrait: r.face.avatarUrl, test: r.callVideoTest }),
        h(KbAgentVoiceCalls, { agent: r.callAgent, name: r.name, test: r.callTest }))
    }
    // ── A role's instructions: write, read, check, keep versions
    // The text is the role's `prompt` in the team's kyber.yml (saved by patchRole, as the old box did once edited elsewhere). The versions are
    // this browser's own (localStorage, 20 a role): a restore writes the old text back as a new save. Nothing here calls a model.
    // Read at the moment of use, so the sections are in the language of the page.
    const kbmPromptSnippets = () => [
      ['tone', kbe('Tone', 'Ton'), [kbe('# Tone', '# Ton'), kbe('- Short sentences, plain words.', '- Phrases courtes, mots simples.'), kbe('- Address the person the way they address you.', '- Tutoie ou vouvoie comme la personne le fait.')]],
      ['limits', kbe('Limits', 'Limites'), [kbe('# Limits', '# Limites'), kbe('- Never give a firm price: give the range and propose a visit.', '- Ne donne jamais de prix ferme : donne la fourchette et propose un passage.'), kbe('- Never promise a date you cannot check.', '- Ne promets jamais une date que tu ne peux pas vérifier.')]],
      ['handover', kbe('Hand-over', 'Passage de relais'), [kbe('# Hand-over', '# Passage de relais'), kbe('- When the request is outside your role, say so and hand it to the right role.', '- Quand la demande sort de ton rôle, dis-le et passe-la au bon rôle.'), kbe('- When a human must decide, say who and how they will be reached.', '- Quand un humain doit décider, dis qui et comment il sera joint.')]],
      ['format', kbe('Answer format', 'Format des réponses'), [kbe('# Answer format', '# Format des réponses'), kbe('- Lead with the answer, then the detail.', '- Commence par la réponse, puis le détail.'), kbe('- One question at a time.', '- Une question à la fois.')]],
    ]
    const kbmPromptOutline = (text) => {
      const out = []
      let pos = 0
      for (const line of String(text).split('\n')) {
        const m = /^(#{1,3})\s+(.+?)\s*$/.exec(line)
        if (m !== null) out.push({ level: m[1].length, title: m[2], at: pos })
        pos += line.length + 1
      }
      return out
    }
    const kbmPromptLint = (text) => {
      const t = String(text)
      const out = []
      if (t.trim() === '') { out.push(kbe('Empty: the role answers with the model’s defaults only.', 'Vide : le rôle répond avec les seuls réglages du modèle.')); return out }
      if (t.length > 12000) out.push(kbe('Long ({n} characters): every message pays for it. Keep what changes the answers.', 'Long ({n} caractères) : chaque message le paie. Garde ce qui change les réponses.').replace('{n}', String(t.length)))
      if (t.length > 800 && kbmPromptOutline(t).length === 0) out.push(kbe('No headings: “# Tone”, “# Limits”… make a long text easier to keep up to date.', 'Aucun titre : « # Ton », « # Limites »… rendent un long texte plus facile à tenir à jour.'))
      if (/\b(TODO|TBD|XXX)\b|\[\.\.\.\]|…\s*$/m.test(t)) out.push(kbe('Something is left to fill in (TODO, “[...]” or a line ending with “…”).', 'Il reste quelque chose à compléter (TODO, « [...] » ou une ligne qui finit par « … »).'))
      const seen = {}
      for (const line of t.split('\n').map((x) => x.trim()).filter((x) => x.length > 20)) {
        if (seen[line] === true) { out.push(kbe('A line appears twice: “{l}”.', 'Une ligne apparaît deux fois : « {l} ».').replace('{l}', line.length > 60 ? line.slice(0, 60) + '…' : line)); break }
        seen[line] = true
      }
      return out
    }
    // A line diff (longest common subsequence), enough for a prompt of a few hundred lines.
    const kbmLineDiff = (a, b) => {
      const x = String(a).split('\n')
      const y = String(b).split('\n')
      if (x.length * y.length > 400000) return [{ k: '=', t: kbe('(too long to compare here)', '(trop long pour comparer ici)') }]
      const n = x.length
      const m = y.length
      const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
      const out = []
      let i = 0
      let j = 0
      while (i < n && j < m) {
        if (x[i] === y[j]) { out.push({ k: '=', t: x[i] }); i++; j++ } else if (L[i + 1][j] >= L[i][j + 1]) { out.push({ k: '-', t: x[i] }); i++ } else { out.push({ k: '+', t: y[j] }); j++ }
      }
      while (i < n) { out.push({ k: '-', t: x[i] }); i++ }
      while (j < m) { out.push({ k: '+', t: y[j] }); j++ }
      return out
    }
    // Markdown as the person reads it: headings, bullets, bold. Text nodes only.
    const kbmPromptPreview = (text) => h('div', { className: 'kbm-pe-prev', 'data-kb': 'role-prompt-preview' }, String(text).split('\n').map((line, i) => {
      const bold = (t) => t.split(/(\*\*[^*]+\*\*)/).map((part, k) => (/^\*\*[^*]+\*\*$/.test(part) ? h('strong', { key: k }, part.slice(2, -2)) : part))
      const hm = /^(#{1,3})\s+(.*)$/.exec(line)
      if (hm !== null) return h('div', { key: i, className: 'kbm-pe-h' + String(hm[1].length) }, bold(hm[2]))
      const lm = /^\s*[-*]\s+(.*)$/.exec(line)
      if (lm !== null) return h('div', { key: i, className: 'kbm-pe-li' }, '• ', bold(lm[1]))
      if (line.trim() === '') return h('div', { key: i, className: 'kbm-pe-gap' })
      return h('div', { key: i }, bold(line))
    }))
    const kbmPromptVersionsRead = (key) => {
      try { const v = JSON.parse(window.localStorage.getItem('kb.promptVersions.' + key) || '[]'); return Array.isArray(v) ? v.filter((x) => x !== null && typeof x.text === 'string' && typeof x.at === 'number') : [] } catch (e) { return [] }
    }
    const kbmPromptVersionsWrite = (key, list) => { try { window.localStorage.setItem('kb.promptVersions.' + key, JSON.stringify(list.slice(0, 20))) } catch (e) { /* storage full or off: versions are a convenience */ } }
    // « Improve with Kaby » of a member's Instructions: a chat that proposes, nothing written before the person's yes.
    const kbmImprovePrompt = (props) => {
      const ask = kbe(
        'Read the instructions of the role “{r}” of my AI Agent Team “{t}” ({f}) and propose a better version: clearer, shorter where it can be, nothing invented about my business. Show me the changes line by line and write nothing before I say yes.',
        'Lis les instructions du rôle « {r} » de mon équipe d’agents IA « {t} » ({f}) et propose une meilleure version : plus claire, plus courte quand c’est possible, rien d’inventé sur mon activité. Montre-moi les changements ligne par ligne et n’écris rien avant mon accord.'
      ).replace('{r}', String(props.roleName || '')).replace('{t}', String(props.teamName || '')).replace('{f}', String(props.teamFile || ''))
      try { kbStartChatText(ask) } catch (e) { /* chat unavailable */ }
    }
    const KbmPromptEditor = (props) => {
      const textPair = React.useState(props.value)
      const text = textPair[0]
      const setText = textPair[1]
      const uiPair = React.useState({ tab: 'write', snips: false, diff: -1, saved: 'idle' })
      const ui = uiPair[0]
      const setUi = uiPair[1]
      const verPair = React.useState(() => kbmPromptVersionsRead(props.storeKey))
      const versions = verPair[0]
      const setVersions = verPair[1]
      const taRef = React.useRef(null)
      const timerRef = React.useRef(null)
      const lastSaved = React.useRef(props.value)
      const patchUi = (x) => setUi((o) => Object.assign({}, o, x))
      const saveNow = (value) => {
        if (value === lastSaved.current) return
        const before = lastSaved.current
        lastSaved.current = value
        const keepVersion = () => {
          // The text that was replaced becomes a version (the newest first), unless it is the newest already.
          const list = kbmPromptVersionsRead(props.storeKey)
          if (before.trim() !== '' && (list.length === 0 || list[0].text !== before)) {
            const next = [{ at: Date.now(), text: before }].concat(list)
            kbmPromptVersionsWrite(props.storeKey, next)
            setVersions(next.slice(0, 20))
          }
        }
        let answer = null
        try { answer = props.onSave(value.replace(/^(?:[ \t]*\n)+/, '')) } catch (e) { lastSaved.current = before; patchUi({ saved: 'err', error: String(e && e.message ? e.message : e) }); return }
        if (answer === null || answer === undefined || typeof answer.then !== 'function') { keepVersion(); patchUi({ saved: props.local === true ? 'kept' : 'ok', error: '' }); return }
        patchUi({ saved: 'saving', error: '' })
        answer.then((res) => {
          if (res !== null && res !== undefined && res.ok === true) { keepVersion(); patchUi({ saved: 'ok', error: '' }) } else { lastSaved.current = before; patchUi({ saved: 'err', error: res !== null && res !== undefined && typeof res.error === 'string' ? res.error : '' }) }
        }, (e) => { lastSaved.current = before; patchUi({ saved: 'err', error: String(e && e.message ? e.message : e) }) })
      }
      const change = (value) => {
        setText(value)
        patchUi({ saved: 'pending' })
        if (timerRef.current !== null) { try { clearTimeout(timerRef.current) } catch (e) { /* cleared */ } }
        timerRef.current = setTimeout(() => saveNow(value), 900)
      }
      React.useEffect(() => () => { if (timerRef.current !== null) { try { clearTimeout(timerRef.current) } catch (e) { /* cleared */ } } }, [])
      const insert = (piece, wrap) => {
        const ta = taRef.current
        // Where the cursor is when the person was typing in the box, else at the end.
        const typing = ta !== null && typeof document !== 'undefined' && (document.activeElement === ta || ui.lastSel !== undefined)
        const a = typing ? (document.activeElement === ta ? ta.selectionStart : ui.lastSel[0]) : text.length
        const b = typing ? (document.activeElement === ta ? ta.selectionEnd : ui.lastSel[1]) : text.length
        const sel = text.slice(a, b)
        const add = wrap === true ? '**' + (sel !== '' ? sel : kbe('text', 'texte')) + '**' : piece
        const next = text.slice(0, a) + add + text.slice(b)
        change(next)
        if (ui.tab !== 'write') patchUi({ tab: 'write' })
        setTimeout(() => { try { const t = taRef.current; if (t !== null) { t.focus(); t.setSelectionRange(a + add.length, a + add.length) } } catch (e) { /* focus */ } }, 0)
      }
      const lineStart = (prefix) => {
        const ta = taRef.current
        const a = ta !== null ? ta.selectionStart : text.length
        const start = text.lastIndexOf('\n', a - 1) + 1
        const next = text.slice(0, start) + prefix + text.slice(start)
        change(next)
        setTimeout(() => { try { const t = taRef.current; if (t !== null) { t.focus(); t.setSelectionRange(a + prefix.length, a + prefix.length) } } catch (e) { /* focus */ } }, 0)
      }
      const jump = (at) => {
        patchUi({ tab: 'write' })
        setTimeout(() => {
          try {
            const t = taRef.current
            if (t === null) return
            t.focus()
            const end = text.indexOf('\n', at)
            t.setSelectionRange(at, end < 0 ? text.length : end)
            t.scrollTop = Math.max(0, text.slice(0, at).split('\n').length * 19 - 40)
          } catch (e) { /* focus */ }
        }, 0)
      }
      const outline = kbmPromptOutline(text)
      const lint = kbmPromptLint(text)
      const savedWord = ui.saved === 'pending' ? kbe('Unsaved…', 'Non enregistré…') : (ui.saved === 'saving' ? kbe('Saving…', 'Enregistrement…') : (ui.saved === 'ok' ? kbe('Saved in the team’s file', 'Enregistré dans le fichier de l’équipe') : (ui.saved === 'kept' ? kbe('Kept on this page', 'Gardé sur cette page') : (ui.saved === 'err' ? kbe('Not saved: ', 'Non enregistré : ') + String(ui.error || '') : ''))))
      const diffOf = ui.diff >= 0 && ui.diff < versions.length ? kbmLineDiff(versions[ui.diff].text, text) : null
      // Drawn as the mockup v9 draws it: the toolbar over the text, the plan and the versions beside it (`.ped`).
      return h('div', { className: 'kbm-pe', 'data-kb': 'role-prompt-editor' },
        h(KbCustomNote, null),
        (props.local === true ? h('p', { className: 'fine', style: { margin: '0 0 12px' } }, kbe('This role is a draft of this page: its text is kept here until the role is added to the team.', 'Ce rôle est un brouillon de cette page : son texte reste ici tant que le rôle n’est pas ajouté à l’équipe.')) : null),
        h('div', { className: 'ped' },
          h('div', { className: 'ped-main' },
            h('div', { className: 'ptool' },
              h('div', { className: 'seg', role: 'tablist' },
                [['write', kbe('Write', 'Écrire')], ['preview', kbe('Preview', 'Aperçu')]].map((t) => h('button', { key: t[0], type: 'button', role: 'tab', 'aria-selected': String(ui.tab === t[0]), className: ui.tab === t[0] ? 'on' : '', 'data-kb': 'role-prompt-tab', 'data-tab': t[0], onClick: () => patchUi({ tab: t[0] }) }, t[1]))),
              h('span', { className: 'sep' }),
              h('button', { type: 'button', className: 'iconbtn', title: kbe('Section title', 'Titre de section'), 'aria-label': kbe('Section title', 'Titre de section'), 'data-kb': 'role-prompt-h', onClick: () => lineStart('# ') }, Icon('heading')),
              h('button', { type: 'button', className: 'iconbtn', title: kbe('List', 'Liste'), 'aria-label': kbe('List', 'Liste'), 'data-kb': 'role-prompt-li', onClick: () => lineStart('- ') }, Icon('listBullets')),
              h('button', { type: 'button', className: 'iconbtn', title: kbe('Bold', 'Gras'), 'aria-label': kbe('Bold', 'Gras'), 'data-kb': 'role-prompt-b', onClick: () => insert('', true) }, Icon('bold')),
              h('div', { className: 'vmenu' },
                h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'aria-expanded': String(ui.snips), 'data-kb': 'role-prompt-snippets', onClick: () => patchUi({ snips: !ui.snips }) }, Icon('bookOpen', 14), ' ', kbe('Templates', 'Modèles')),
                (ui.snips === true ? h('div', { className: 'vlist', role: 'menu' }, kbmPromptSnippets().map((sn) => h('button', { key: sn[0], type: 'button', role: 'menuitem', 'data-kb': 'role-prompt-snippet', 'data-snip': sn[0], onClick: () => { patchUi({ snips: false }); insert((text === '' || text.endsWith('\n\n') ? '' : (text.endsWith('\n') ? '\n' : '\n\n')) + sn[2].join('\n') + '\n', false) } }, h('strong', null, sn[1]), h('span', null, sn[2][0])))) : null)),
              h('span', { className: 'grow' }),
              h('span', { className: 'sub', 'data-kb': 'role-prompt-count' }, kbPlural(text.length, kbe('character', 'caractère'), kbe('characters', 'caractères')) + ' · ~' + String(Math.ceil(text.length / 4)) + ' tokens')),
            (ui.tab === 'write'
              ? h('textarea', { ref: taRef, className: 'field pta', value: text, spellCheck: true, 'aria-label': kbe('Instructions of {r}', 'Instructions de {r}').replace('{r}', String(props.roleName || '')), 'data-kb': 'role-prompt-text', placeholder: kbe('What this role does, how it speaks, what it never does, when it hands over.', 'Ce que fait ce rôle, comment il parle, ce qu’il ne fait jamais, quand il passe la main.'), onChange: (e) => change(e.target.value), onSelect: (e) => { try { const t = e.target; patchUi({ lastSel: [t.selectionStart, t.selectionEnd] }) } catch (er) { /* selection */ } }, onBlur: () => { if (timerRef.current !== null) { try { clearTimeout(timerRef.current) } catch (e) { /* cleared */ } } saveNow(text) } })
              : h('div', { className: 'field pta kb9v-preview' }, kbmPromptPreview(text))),
            (lint.length > 0 ? h('div', { className: 'plint', 'data-kb': 'role-prompt-lint' }, lint.map((l, i) => h('div', { key: i }, Icon('triangleAlert', 14), ' ', l))) : null)),
          h('aside', { className: 'ped-side' },
            h('h4', null, kbe('Plan', 'Plan')),
            h('div', { className: 'outl', 'data-kb': 'role-prompt-outline' },
              outline.map((o, i) => h('button', { key: i, type: 'button', 'data-kb': 'role-prompt-jump', style: o.level > 1 ? { paddingLeft: '20px' } : undefined, onClick: () => jump(o.at) }, o.title)),
              h('button', { type: 'button', className: 'add', 'data-kb': 'role-prompt-addsec', onClick: () => patchUi({ snips: !ui.snips }) }, Icon('plus', 14), ' ', kbe('Section', 'Section'))),
            h('h4', null, kbe('Versions', 'Versions')),
            h('div', { className: 'vers', 'data-kb': 'role-prompt-versions' },
              h('div', { className: 'vr' }, h('div', { className: 'grow' }, h('div', null, kbe('Now', 'Maintenant')), h('div', { className: 'sub' + (ui.saved === 'err' ? ' kb9v-err' : ''), role: ui.saved === 'err' ? 'alert' : undefined, 'data-kb': 'role-prompt-saved' }, savedWord))),
              versions.slice(0, 8).map((v, i) => h('div', { key: v.at, className: 'vr' },
                h('div', { className: 'grow' }, h('div', null, new Date(v.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })), h('div', { className: 'sub' }, kbPlural(v.text.length, kbe('character', 'caractère'), kbe('characters', 'caractères')))),
                h('button', { type: 'button', className: 'link', 'data-kb': 'role-prompt-diff', onClick: () => patchUi({ diff: ui.diff === i ? -1 : i }) }, ui.diff === i ? kbe('Hide', 'Masquer') : kbe('Compare', 'Comparer')), ' ',
                h('button', { type: 'button', className: 'link', 'data-kb': 'role-prompt-restore', onClick: () => { setText(v.text); saveNow(v.text); patchUi({ diff: -1 }) } }, kbe('Restore', 'Restaurer')))),
              (versions.length === 0 ? h('p', { className: 'fine' }, kbe('Each save keeps the text it replaced, in this browser.', 'Chaque enregistrement garde le texte remplacé, dans ce navigateur.')) : null)),
            (diffOf !== null ? h('pre', { className: 'kbm-pe-diff', 'data-kb': 'role-prompt-difftext' }, diffOf.filter((d, i, all) => d.k !== '=' || (all[i - 1] && all[i - 1].k !== '=') || (all[i + 1] && all[i + 1].k !== '=')).map((d, i) => h('span', { key: i, className: d.k === '+' ? 'a' : (d.k === '-' ? 'd' : '') }, (d.k === '=' ? '  ' : d.k + ' ') + d.t + '\n'))) : null))),
        h('details', { className: 'hlp' }, h('summary', null, kbe('How to write good instructions', 'Comment écrire de bonnes instructions')),
          h('div', { className: 'hb' },
            h('p', null, kbe('One section per topic: Role, Tone, What you do, What you never do, Examples. The model follows a short, concrete instruction better than a long paragraph.', 'Une section par sujet : Rôle, Ton, Ce que tu fais, Ce que tu ne fais jamais, Exemples. Le modèle suit mieux une consigne courte et concrète qu’un long paragraphe.')),
            h('p', null, kbe('The rules of what the agent may do are always added after this text: it cannot get around them.', 'Les règles de ce que l’agent peut faire sont toujours ajoutées après ce texte : il ne peut pas les contourner.')))))
    }
    // One foldable section of the role editor: a header line (title + what is inside, in one line) and the body when open.
    const KBM_RPAGE_SECS = { persona: ['identity'], prompt: ['prompt'], model: ['req', 'models'], voice: ['voice'], calls: ['calls'] }
    const kbmSec = (r, key, title, body) => {
      if (KBM_HIDDEN_SECTIONS[key] === true) return null
      // On a role's own page (the mockup), a section is a card of the page it belongs to, always open.
      if (typeof r.pageSection === 'string') {
        if ((KBM_RPAGE_SECS[r.pageSection] || []).indexOf(key) < 0) return null
        // The Model page is one card: the worker, primary and fallback, the needs (KbmModelPage); « Requirements » is part of it.
        if (r.pageSection === 'model' && r.mf !== undefined && r.wkCfg !== undefined) {
          if (key === 'req') return null
          return h('div', { key: key, className: 'kbm-rpage-card', 'data-kb': 'role-page-card', 'data-sec': key }, h(KbmModelPage, { r: r }))
        }
        return h('div', { key: key, className: 'kbm-rpage-card', 'data-kb': 'role-page-card', 'data-sec': key },
          (KBM_RPAGE_SECS[r.pageSection].length > 1 ? h('div', { className: 'kbm-rpage-ct' }, h('strong', null, title), h('span', null, r.secSummary[key])) : null),
          body)
      }
      const open = r.secOpen(key)
      return h('div', { key: key, className: 'kbm-rsec' + (open ? ' open' : '') },
        h('button', { type: 'button', className: 'kbm-rsec-h', 'aria-expanded': String(open), onClick: () => r.secToggle(key) },
          h('span', { className: 'kbm-rsec-chev' }, kbmSvg(open ? KBM_I.chevronD : KBM_I.chevronR, 'currentColor', 14)),
          h('span', { className: 'kbm-rsec-t' }, title),
          h('span', { className: 'kbm-rsec-s' }, r.secSummary[key])),
        (open ? h('div', { className: 'kbm-rsec-b' }, body) : null))
    }
    // ── Model management behind a gear
    // The section that sat in the middle of the page is a popover opened by a gear in the members toolbar. A dot on the gear says a role has lost its model.
    const KbmGear = (props) => {
      const pair = React.useState(false)
      const open = pair[0]
      const setOpen = pair[1]
      const ref = React.useRef(null)
      React.useEffect(() => {
        if (open !== true) return undefined
        const away = (ev) => { if (ref.current !== null && ref.current.contains(ev.target) !== true) setOpen(false) }
        const esc = (ev) => { if (ev.key === 'Escape') setOpen(false) }
        document.addEventListener('mousedown', away)
        document.addEventListener('keydown', esc)
        return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
      }, [open])
      return h('div', { className: 'kbm-gear', ref: ref },
        h('button', { type: 'button', className: 'kb6-tb-ghost' + (open ? ' open' : ''), 'data-kb': 'model-management', 'aria-label': props.label, title: props.title, 'aria-expanded': String(open), 'aria-haspopup': 'dialog', onClick: () => setOpen(!open) },
          Icon('settings', 17), (props.attention === true ? h('span', { className: 'kbm-gear-dot' }) : null)),
        (open ? h('div', { className: 'kbm-gear-pop', role: 'dialog', 'aria-label': props.label }, props.children) : null))
    }
    // The content of the gear: mode, priority, how the routes are paid for, and the way into the review of roles that lost their model.
    const kbmMmPanel = (v) => {
      const seg = (label, items) => h('div', { className: 'kbm-mmp-seg', role: 'group', 'aria-label': label },
        items.map((m, i) => h('button', { key: i, type: 'button', className: (m.pressed === 'true' ? 'on' : ''), 'aria-pressed': m.pressed, onClick: m.pick }, m.label)))
      const steps = ['Read the role: type, tier, required inputs, outputs, capabilities.', 'Filter: models that match, pass their probe, have capacity.', 'Score: benchmarks, price, latency, weighted by priority.', 'Primary + fallback: best runs, next best on standby. Every run.']
      const lost = v.review.rows.length
      return h('div', { className: 'kbm-mmp' },
        h('div', { className: 'kbm-mmp-h' }, 'Model management'),
        h('details', { className: 'kbm-mmp-how' }, h('summary', null, 'How Kybernos picks a model'), h('ol', null, steps.map((t, i) => h('li', { key: i }, t)))),
        h('div', { className: 'kbm-mmp-blk' }, h('span', { className: 'kbm-mmp-lab' }, 'Mode'), seg('Model management mode', v.modes), h('p', { className: 'kbm-mmp-sum' }, v.summary)),
        h('div', { className: 'kbm-mmp-blk' }, h('span', { className: 'kbm-mmp-lab' }, 'Priority'), seg('Priority', v.priorities)),
        h('div', { className: 'kbm-mmp-tgl' },
          h('div', { style: { minWidth: 0 } }, h('b', { id: 'kbm-auto-l' }, 'Replace failed models with equivalent ones'),
            h('p', { className: 'kbm-mmp-sum' }, 'When a role stops getting answers, it moves to the closest model: your plans first, then Kybernos, then your keys. Same tier and needs, similar price. Every change is listed here and can be undone.'),
            (v.rep.hint !== '' ? h('p', { className: 'kbm-mmp-sum kbm-mmp-hint' }, v.rep.hint) : null)),
          h('button', { type: 'button', className: 'kbm-sw', role: 'switch', 'aria-labelledby': 'kbm-auto-l', 'aria-checked': String(v.rep.on === true), disabled: v.rep.canAuto !== true, 'data-kb': 'auto-replace', onClick: v.rep.toggle })),
        (v.stats.length > 0 ? h('div', { className: 'kbm-mm-stats' }, v.stats.map((c, i) => h('span', { key: i, className: 'kbm-mm-chip' }, c.text))) : null),
        (lost > 0 ? h('div', { className: 'kbm-mmp-alert', role: 'alert' },
          h('span', null, lost === 1 ? '1 role cannot reach its model' : String(lost) + ' roles cannot reach their model'),
          h('button', { type: 'button', className: 'kbm-pill', onClick: v.review.toggle }, 'Review replacements')) : null),
        (v.rep.history.length > 0 ? h('div', { className: 'kbm-mmp-hist', 'data-kb': 'replace-history' },
          h('span', { className: 'kbm-mmp-lab' }, 'Recent changes'),
          v.rep.history.map((e) => h('div', { key: e.n, className: 'kbm-mmp-hrow' },
            h('span', null, e.name + ' ', h('span', { className: 'kbm-mono' }, '→ ' + e.to), ' on ' + e.route, h('span', { className: 'kbm-mmp-hwhen' }, (e.by === 'auto' ? 'Automatic' : 'By you') + ' · ' + e.when)),
            h('button', { type: 'button', className: 'kbm-lnk', onClick: e.undo }, 'Undo')))) : null))
    }
    // The team's « Model settings » page (mockup): the same view as the Roles gear's panel, laid out as a page of three cards.
    const kbmModelSettingsPage = (v) => {
      const seg = (label, items) => h('div', { className: 'kbm-ms-seg', role: 'group', 'aria-label': label },
        items.map((m, i) => h('button', { key: i, type: 'button', className: (m.pressed === 'true' ? 'on' : ''), 'aria-pressed': m.pressed, onClick: m.pick }, m.label)))
      const steps = [['Read the role', ': type, tier, required inputs, outputs, capabilities.'], ['Filter', ': models that match, pass their probe, have capacity.'], ['Score', ': benchmarks, price, latency, weighted by priority.'], ['Primary + fallback', ': the best runs, the next best waits. Every run.']]
      const lost = v.review.rows.length
      return h('div', { className: 'kbm-ms', 'data-kb': 'team-model-settings' },
        h('section', { className: 'kbm-ms-card' },
          h('h3', { className: 'kbm-ms-t' }, 'Who picks the models'),
          h('div', { className: 'kbm-ms-row' }, h('span', { className: 'kbm-ms-k' }, 'Mode'), seg('Model management mode', v.modes)),
          h('p', { className: 'kbm-ms-sum' }, v.summary),
          h('div', { className: 'kbm-ms-row' }, h('span', { className: 'kbm-ms-k' }, 'Priority'), seg('Priority', v.priorities))),
        h('section', { className: 'kbm-ms-card' },
          h('div', { className: 'kbm-ms-tgl' },
            h('div', { style: { minWidth: 0 } }, h('b', { id: 'kbm-ms-auto-l' }, 'Replace failed models with equivalent ones'),
              h('p', { className: 'kbm-ms-sum' }, 'When a role stops getting answers, it moves to the closest model: your plans first, then Kybernos, then your keys. Same tier and needs, similar price. Every change is listed and can be undone.'),
              (v.rep.hint !== '' ? h('p', { className: 'kbm-ms-sum kbm-mmp-hint' }, v.rep.hint) : null)),
            h('button', { type: 'button', className: 'kbm-sw', role: 'switch', 'aria-labelledby': 'kbm-ms-auto-l', 'aria-checked': String(v.rep.on === true), disabled: v.rep.canAuto !== true, 'data-kb': 'auto-replace', onClick: v.rep.toggle })),
          h('div', { className: 'kbm-ms-foot' },
            v.stats.map((c, i) => h('span', { key: i, className: 'kbm-mm-chip' }, c.text)),
            (lost > 0 ? h('span', { className: 'kbm-ms-bad', role: 'alert' }, lost === 1 ? '1 role cannot reach its model' : String(lost) + ' roles cannot reach their model') : null),
            h('span', { style: { flex: 1 } }),
            (lost > 0 ? h('button', { type: 'button', className: 'kbm-lnk kbm-ms-review', 'data-kb': 'model-settings-review', onClick: v.review.toggle }, 'Review replacements') : null)),
          (v.rep.history.length > 0 ? h('div', { className: 'kbm-mmp-hist', 'data-kb': 'replace-history' },
            h('span', { className: 'kbm-mmp-lab' }, 'Recent changes'),
            v.rep.history.map((e) => h('div', { key: e.n, className: 'kbm-mmp-hrow' },
              h('span', null, e.name + ' ', h('span', { className: 'kbm-mono' }, '→ ' + e.to), ' on ' + e.route, h('span', { className: 'kbm-mmp-hwhen' }, (e.by === 'auto' ? 'Automatic' : 'By you') + ' · ' + e.when)),
              h('button', { type: 'button', className: 'kbm-lnk', onClick: e.undo }, 'Undo')))) : null)),
        h('details', { className: 'kbm-ms-how', open: true },
          h('summary', null, 'How Kybernos picks a model'),
          h('ol', null, steps.map((t, i) => h('li', { key: i }, h('b', null, t[0]), t[1])))))
    }
    // "Update models": the roles whose model cannot be reached today, each with a proposed replacement the user can change
    // or leave out. Nothing is written until Apply; Apply does what picking the model by hand does (provider, model, no fallback).
    const kbmReviewDialog = (v) => {
      if (v.rows.length === 0 || v.open !== true) return null
      const n = v.rows.filter((u) => v.included(u)).length
      return h('div', { className: 'kbm-dlg', onMouseDown: (ev) => { if (ev.target === ev.currentTarget) v.toggle() } },
        h('div', { className: 'kbm-dlg-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Review replacements' },
          h('h4', { className: 'kbm-dlg-t' }, v.rows.length === 1 ? '1 role cannot reach its model' : String(v.rows.length) + ' roles cannot reach their model'),
          h('p', { className: 'kbm-upd-note' }, 'Replacements come from the models you can reach now: your plans first, then Kybernos, then your own keys, then local. Each row shows the current model and why it is out. Nothing is written before Apply.'),
          v.rows.map((u) => {
            const m = v.choice(u)
            return h('div', { key: u.id, className: 'kbm-upd-row' + (v.included(u) ? '' : ' off') },
              h('label', { className: 'kbm-upd-who' },
                h('input', { type: 'checkbox', checked: v.included(u), onChange: () => v.flip(u.id), 'aria-label': 'Update ' + u.name }),
                h('span', { className: 'kbm-upd-name' }, u.name)),
              h('span', { className: 'kbm-mono kbm-upd-cur' }, u.current + ' · ' + u.why),
              h('div', { className: 'kbm-upd-to' },
                h(KbmCombo, { cid: 'kbm-upd-' + u.id, label: 'Replacement for ' + u.name, pool: u.pool, value: (m !== null ? m.id : ''), valueProvider: (m !== null ? m.provider : ''), matchFn: u.matchFn, typeOf: u.type, noneText: 'No model available', onPick: (x) => v.pick(u.id, x) }),
                h('span', { className: 'kbm-upd-why' }, m !== null ? (kbmRouteKind(m.provider) === 'plan' ? 'on your plan · ' : '') + (u.reasonOf(m)) : 'nothing reachable matches this role')))
          }),
          h('div', { className: 'kbm-upd-f' },
            h('button', { type: 'button', className: 'kbm-pill', onClick: v.toggle }, 'Cancel'),
            h('button', { type: 'button', className: 'kbm-upd-apply', disabled: n === 0, onClick: v.apply }, n === 0 ? 'Nothing to apply' : 'Apply to ' + String(n) + (n === 1 ? ' role' : ' roles')))))
    }
    // The one banner of the Roles tab: roles that cannot run (red, with the ways out), or what was changed in the last day (neutral, with Undo).
    const kbmFailBanner = (rep) => {
      const b = rep.banner
      if (b === null || b === undefined) return null
      const many = (n, one, more) => (n === 1 ? one : more)
      if (b.kind === 'fail') {
        return h('div', { key: 'kbm-banner', className: 'kbm-banner kbm-banner-fail', role: 'alert', 'data-kb': 'role-fail-banner' },
          h('span', { className: 'kbm-banner-i' }, Icon('triangleAlert', 20)),
          h('div', { className: 'kbm-banner-t' },
            h('b', null, String(b.count) + many(b.count, ' role cannot run', ' roles cannot run')),
            h('p', null, 'Their model ', h('span', { className: 'kbm-mono' }, b.model), ' on ' + b.provider + ' failed its last check' + (b.tries ? ' after several tries' : '') + '. Runs that need ' + b.roles.join(', ') + ' will fail until ' + many(b.count, 'it gets', 'they get') + ' a model that answers.'),
            b.reasons.map((w, i) => h('p', { key: 'w' + i }, 'Not changed by itself: ' + w + '.')),
            h('div', { className: 'kbm-banner-a' },
              h('button', { type: 'button', className: 'kbm-pill kbm-pill-strong', 'data-kb': 'role-fail-review', onClick: b.review }, 'Review replacements'),
              (b.offerAuto ? h('button', { type: 'button', className: 'kbm-pill', 'data-kb': 'role-fail-auto', onClick: b.turnOn }, 'Replace automatically from now on') : null),
              h('button', { type: 'button', className: 'kbm-lnk', 'data-kb': 'role-fail-dismiss', onClick: b.dismiss }, 'Dismiss'))))
      }
      return h('div', { key: 'kbm-banner', className: 'kbm-banner kbm-banner-moved', role: 'status', 'data-kb': 'role-moved-banner' },
        h('span', { className: 'kbm-banner-i' }, Icon('refresh', 20)),
        h('div', { className: 'kbm-banner-t' },
          h('b', null, String(b.count) + many(b.count, ' role moved', ' roles moved') + ' to an equivalent model'),
          h('p', null, b.roles.join(', ') + many(b.count, ' now runs on ', ' now run on ') + b.models.join(' and ') + '. ' + (b.auto ? 'Changed automatically.' : 'Changed by you.')),
          h('div', { className: 'kbm-banner-a' },
            h('button', { type: 'button', className: 'kbm-pill', 'data-kb': 'role-moved-undo', onClick: b.undo }, Icon('rotateCcw', 13), 'Undo'),
            h('button', { type: 'button', className: 'kbm-lnk', 'data-kb': 'role-moved-dismiss', onClick: b.dismiss }, 'Dismiss'))))
    }
    // ── Team members: the app's own toolbar, cards and rows
    // The same pieces as the Agent Teams page (KbToolbar, the card face, the row, KbPager). A whole card opens its role; the details show on hover.
    const kbmMembersHead = (m) => {
      const missing = Array.isArray(m.noModel) ? m.noModel : []
      const headAdd = m.headAdd === true
      return h('div', { className: 'kbm-mhead kbm-mhead-v5' },
        (headAdd && (m.trailing === null || m.trailing === undefined) ? null : h('div', { className: 'kbm-mhead-acts' }, m.trailing,
          (headAdd ? null : h('button', { type: 'button', className: 'kb8-primary kb8-radd-btn', 'data-kb': 'role-add', onClick: m.onAdd }, Icon('plus', 15), kbe('Add a member', 'Ajouter un membre'))))),
        (missing.length > 0 ? h('div', { className: 'banner warn', role: 'status', 'data-kb': 'roles-no-model' }, Icon('triangleAlert', 16),
          h('div', null, h('strong', null, kbe(missing.length === 1 ? '1 role cannot answer. ' : missing.length + ' roles cannot answer. ', missing.length === 1 ? '1 rôle ne peut pas répondre. ' : missing.length + ' rôles ne peuvent pas répondre. ')),
            missing.map((r) => r.name).join(', ') + kbe(missing.length === 1 ? ' has no model. ' : ' have no model. ', missing.length === 1 ? ' n’a pas de modèle. ' : ' n’ont pas de modèle. '),
            h('button', { type: 'button', className: 'link', onClick: missing[0].toggle }, kbe('Give it one', 'Lui en donner un')),
            (typeof m.onChoose === 'function' ? [kbe(' or ', ' ou '), h('button', { type: 'button', key: 'choose', className: 'link', 'data-kb': 'roles-let-choose', onClick: m.onChoose }, kbe('let Kybernos choose', 'laisser Kybernos choisir'))] : null), '.')) : null))
    }
    // The portrait over the tile: the generated image when there is one, else the initial the tile already shows.
    const kbmAvatarExtra = (r) => h('span', { className: 'kbm-av' },
      (r.face.avatarUrl !== '' ? h('img', { src: r.face.avatarUrl, alt: '', onError: (ev) => { try { ev.currentTarget.style.display = 'none' } catch (e) { /* img */ } } }) : null),
      (r.face.busy ? h('span', { className: 'kbm-busy kbm-av-busy' }) : null))
    const kbmRoleTip = (r) => h('div', { className: 'kbm-rtip', role: 'tooltip' }, h('dl', null,
      h('dt', null, 'Primary'), h('dd', null, r.tip.primary !== '' ? r.tip.primary : 'none yet'),
      h('dt', null, 'Fallback'), h('dd', null, r.tip.fallback !== '' ? r.tip.fallback : 'none'),
      h('dt', null, 'Needs'), h('dd', null, r.tip.needs),
      (r.tip.status !== '' ? h('dt', { key: 'st' }, 'Status') : null), (r.tip.status !== '' ? h('dd', { key: 'sd' }, r.tip.status) : null),
      (r.tip.was !== '' ? h('dt', { key: 'wt' }, 'Was') : null), (r.tip.was !== '' ? h('dd', { key: 'wd' }, r.tip.was) : null),
      (r.tip.persona !== '' ? h('dt', { key: 'pt' }, 'Persona') : null), (r.tip.persona !== '' ? h('dd', { key: 'pd' }, r.tip.persona) : null)))
    // What a role does, in one line: the first sentence of its instructions, without their headings and marks.
    const kbmRoleJob = (prompt) => {
      const text = String(prompt || '').split('\n').map((l) => l.trim()).filter((l) => l !== '' && !/^#/.test(l)).join(' ').replace(/[*_`>]/g, '').replace(/\s+/g, ' ').trim()
      if (text === '') return ''
      const m = /^(.{20,160}?[.!?:])(\s|$)/.exec(text)
      const first = m !== null ? m[1] : text
      return first.length > 150 ? first.slice(0, 147).trimEnd() + '…' : first
    }
    const KBM_RPAGE_NAV = [['persona', 'idBadge'], ['prompt', 'fileText'], ['model', 'cpu'], ['voice', 'mic'], ['calls', 'phone']]
    const kbmRpageWord = (k) => ({ persona: kbe('Persona', 'Persona'), prompt: kbe('Instructions', 'Instructions'), model: kbe('Model', 'Modèle'), voice: kbe('Voice', 'Voix'), calls: kbe('Calls & face', 'Appels et visage') })[k] || k
    const kbmRpageSub = (k, r) => {
      if (k === 'persona') return kbe('Who {n} is for the team and for your customers.', 'Qui est {n} pour l’équipe et pour tes clients.').replace('{n}', r.name)
      if (k === 'prompt') return kbe('{n}’s doctrine: what it is, how it speaks, what it does and never does.', 'La doctrine de {n} : ce qu’il est, comment il parle, ce qu’il fait et ne fait jamais.').replace('{n}', r.name)
      if (k === 'model') return r.tip.primary !== '' ? r.tip.primary + (r.tip.fallback !== '' ? kbe(' · fallback ', ' · secours ') + r.tip.fallback : '') : kbe('No model yet: this role cannot answer.', 'Pas encore de modèle : ce rôle ne peut pas répondre.')
      if (k === 'voice') return kbe('When {n} speaks in a call or a meeting.', 'Quand {n} parle dans un appel ou une réunion.').replace('{n}', r.name)
      return kbe('Talk to {n} live.', 'Parle à {n} en direct.').replace('{n}', r.name)
    }
    // A member's own page (the mockup v9): « ‹ Members », the member's tabs, then the page picked. The sheet's header and menu stay around it.
    const kbmRolePage = (r, editor) => {
      const sec = typeof r.pageSection === 'string' ? r.pageSection : 'persona'
      return h('div', { key: r.id, className: 'kbm-rpage', 'data-kb': 'role-page', 'data-role': r.id },
        h('button', { type: 'button', className: 'crumb', 'data-kb': 'role-back', style: { marginBottom: '8px' }, onClick: r.toggle }, Icon('chevronLeft', 14), kbe('Members', 'Membres')),
        h('div', { className: 'tabsh', role: 'tablist', 'aria-label': kbe('Member sections', 'Sections du membre') }, KBM_RPAGE_NAV.map((x) => h('button', { type: 'button', key: x[0], role: 'tab', className: sec === x[0] ? 'on' : '', 'data-kb': 'role-nav', 'data-sec': x[0], 'aria-selected': sec === x[0] ? 'true' : 'false', onClick: () => r.setPageSection(x[0]) }, kbmRpageWord(x[0])))),
        // Model is one card, as on the sheet's Model page (no head: the card says it all).
        (sec === 'model' && r.mf !== undefined ? null : h('div', { className: 'ph' }, h('div', { className: 'grow' }, h('h2', null, kbmRpageWord(sec)), h('p', null, kbmRpageSub(sec, r))),
          (sec === 'prompt' ? h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kb': 'role-prompt-improve', onClick: () => kbmImprovePrompt({ roleName: r.name, teamName: r.teamName, teamFile: r.teamFile }) }, Icon('sparkles', 14), ' ', kbe('Improve with Kaby', 'Améliorer avec Kaby')) : null))),
        (sec === 'persona' ? kbmRolePersona(r, editor) : (sec === 'model' && r.mf !== undefined ? h(KbV9MemberModel, { r: r }) : editor)))
    }
    // Persona (mockup v9, `.idg`): the name and the one line read from the team file, the portrait and how to make it, beside the member's card in the team.
    const kbmRolePersona = (r, editor) => {
      const job = kbmRoleJob(r.prompt)
      const face = (size) => h('span', { className: 'kb9v-face av4 ini', style: { width: size + 'px', height: size + 'px', borderRadius: size > 60 ? '12px' : '10px', fontSize: size > 60 ? '28px' : '16px' } }, h('span', null, r.initial), (r.face.avatarUrl !== '' ? h('img', { src: r.face.avatarUrl, alt: '' }) : null))
      return h('div', { className: 'idg', 'data-kb': 'role-persona' },
        h('div', null,
          h('div', { className: 'c4', 'data-kb': 'role-about' },
            h('label', { className: 'lbl' }, kbe('Role name', 'Nom du rôle')),
            h('input', { className: 'field', readOnly: true, value: r.name, 'aria-label': kbe('Role name', 'Nom du rôle') }),
            h('label', { className: 'lbl', style: { marginTop: '12px' } }, kbe('What it does, in one sentence', 'Ce qu’il fait, en une phrase')),
            h('input', { className: 'field', readOnly: true, value: job !== '' ? job : kbe('Its instructions are empty.', 'Ses instructions sont vides.'), 'aria-label': kbe('What it does, in one sentence', 'Ce qu’il fait, en une phrase') }),
            h('p', { className: 'fine' }, kbe('Shown on its card, and read by the other roles to know when to hand over. Taken from the first line of its instructions.', 'Affiché sur sa carte, et lu par les autres rôles pour savoir quand lui passer la main. Tiré de la première ligne de ses instructions.'))),
          h('div', { className: 'c4', 'data-kb': 'role-portrait' },
            h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', null, kbe('Portrait', 'Portrait')), h('p', null, kbe('Used in the team, in video calls and on the widget.', 'Utilisé dans l’équipe, dans les appels vidéo et sur le widget.')))),
            h('div', { className: 'row', style: { alignItems: 'flex-start' } },
              h('span', { style: { position: 'relative', flex: 'none' } }, face(96), (r.face.busy ? h('span', { className: 'kb9v-busy' }, kbe('Generating…', 'Génération…')) : null)),
              h('div', { className: 'grow' },
                h('label', { className: 'lbl', htmlFor: r.personaId }, kbe('Persona — describe the face before generating', 'Persona — décris le visage avant de générer')),
                h('input', { className: 'field', id: r.personaId, type: 'text', value: r.persona, onChange: r.onPersona }),
                h('div', { className: 'chips', style: { marginTop: '8px' } },
                  h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kb': 'role-portrait-gen', disabled: r.face.busy, onClick: r.regen }, Icon('sparkles', 14), ' ', r.regenLabel),
                  h('label', { className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'data-kb': 'role-portrait-upload', title: r.uploadHint }, Icon('upload', 14), ' ', kbe('Upload', 'Importer'),
                    h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', onChange: r.onPortraitFile, style: { display: 'none' } }))),
                h('p', { className: 'fine' }, r.regenHint))))),
        h('div', null,
          h('div', { className: 'c4 sticky4', 'data-kb': 'role-preview' },
            h('div', { className: 'sub', style: { marginBottom: '8px' } }, kbe('Preview in the team', 'Aperçu dans l’équipe')),
            h('div', { className: 'rcard prev' }, face(48), h('span', { className: 'rbody' }, h('span', { className: 'rn' }, h('strong', null, r.name)), (job !== '' ? h('span', { className: 'rjob' }, job) : null))))))
    }
    const kbmRoleItem = (r, view, editor) => {
      if (view === 'page') return kbmRolePage(r, editor)
      const open = (r.expanded === true)
      const noModel = (r.tip.primary === '')
      const vars = kbCfVars(r.color)
      const press = { role: 'button', tabIndex: 0, 'aria-expanded': r.expandedAttr, 'aria-label': r.expandLabel, onClick: r.toggle, onKeyDown: (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === ev.currentTarget) { ev.preventDefault(); r.toggle() } } }
      const mark = noModel ? h('span', { className: 'kbm-nomodel' }, 'No model')
        : (r.failed === true ? h('span', { className: 'kbm-failed' }, Icon('triangleAlert', 13), 'Failed')
          : ((r.replaced !== null && r.replaced !== undefined) ? h('span', { className: 'kbm-replaced' }, Icon('refresh', 13), 'Replaced') : null))
      const calls = (r.hasCall === true) ? h('div', { className: 'kb8-cardacts' },
        h('button', { type: 'button', className: 'kb-favbtn', title: r.voiceCallLabel, 'aria-label': r.voiceCallLabel, onClick: (ev) => { ev.stopPropagation(); r.callVoice() } }, kbmSvg(KBM_I.phone, 'currentColor', 13)),
        h('button', { type: 'button', className: 'kb-favbtn', title: r.videoCallLabel, 'aria-label': r.videoCallLabel, onClick: (ev) => { ev.stopPropagation(); r.callVideo() } }, kbmSvg(KBM_I.cam, 'currentColor', 13))) : null
      const body = open ? h('div', { className: 'kbm-editor' }, editor) : null
      if (view === 'list') {
        return h('div', { key: r.id, className: 'kbm-lwrap' + (open ? ' open' : '') },
          h('div', Object.assign({ className: 'kb8-row kb8-rf kbm-art' + (open ? ' open' : '') + (r.failed === true ? ' kbm-isfail' : ''), style: vars === null ? undefined : vars }, press),
            kbCfTile(r.color, r.initial, 34, kbmAvatarExtra(r)),
            h('span', { className: 'kb8-rf-txt' }, h('span', { className: 'kb8-name' }, r.name, h('span', { className: 'kbm-rtag' }, r.tag + (r.isAuto ? ' · Auto' : ''))), (r.persona !== '' ? h('span', { className: 'kb8-rf-sub' }, r.persona) : null)),
            (mark !== null ? h('span', { className: 'kb8-rf-figs' }, mark) : null), calls),
          kbmRoleTip(r), body)
      }
      const job = kbmRoleJob(r.prompt)
      const modelWord = r.isAuto ? kbe('Kybernos picks', 'Kybernos choisit') : (r.tip.primary !== '' ? (r.tip.primary.split(' · ')[1] || r.tip.primary) : '')
      const voiceWord = (r.secSummary !== undefined && r.secSummary !== null && typeof r.secSummary.voice === 'string' && r.secSummary.voice !== 'no voice chosen') ? r.secSummary.voice : ''
      // Mockup v9 card (`.rcard`): portrait, name and state dot, the job in one line, the model and the voice; the whole card opens the member.
      return h('button', { key: r.id, type: 'button', className: 'rcard' + (r.failed === true ? ' kbm-isfail' : ''), 'data-kb': 'role-card', 'data-member': r.id, 'aria-label': r.expandLabel, onClick: r.toggle },
        (r.face.avatarUrl !== '' ? h('img', { className: 'rpic', alt: '', src: r.face.avatarUrl }) : h('span', { className: 'rpic', 'aria-hidden': 'true' }, r.initial)),
        h('span', { className: 'rbody' },
          h('span', { className: 'rn' }, h('strong', null, r.name), h('span', { className: 'dot4 ' + (noModel || r.failed === true ? 'bad' : 'ok') })),
          h('span', { className: 'rjob' }, job !== '' ? job : (r.tag + (r.isAuto ? ' · Auto' : ''))),
          h('span', { className: 'rmeta' },
            (modelWord !== '' ? h('span', { className: 'tag4' }, h('span', { className: 'pl xs' }, Icon('cpu', 10)), modelWord) : h('span', { className: 'tag4 bad' }, Icon('triangleAlert', 12), kbe('no model', 'aucun modèle'))),
            (voiceWord !== '' ? h('span', { className: 'tag4' }, Icon('mic', 12), voiceWord) : null),
            (r.failed === true || (r.replaced !== null && r.replaced !== undefined) ? mark : null))),
        Icon('chevronRight', 14))
    }
    // ── L'onglet Team lui-même (la maquette, câblée)
    // Montable seul (harnais de test) : chaque donnée réseau est optionnelle.
    // Props : rootId, kyber, detailPath, catalog, load, variant, setVariant,
    // membresUi, rev, onRev, lookDe.
    const TeamTabMaquette = (props) => {
      const p = (props !== null && props !== undefined) ? props : {}
      const rootId = String((p.rootId !== null && p.rootId !== undefined) ? p.rootId : '')
      const kyber = (p.kyber !== null && p.kyber !== undefined && typeof p.kyber === 'object') ? p.kyber : {}
      const kyberId = String((kyber.id !== null && kyber.id !== undefined) ? kyber.id : '')
      const detailPath = (typeof p.detailPath === 'string') ? p.detailPath : null
      const catalog = (p.catalog !== null && p.catalog !== undefined && typeof p.catalog === 'object') ? p.catalog : null
      const loadFn = (typeof p.load === 'function') ? p.load : null
      const lookDeFn = (typeof p.lookDe === 'function') ? p.lookDe : null
      const revIn = (typeof p.rev === 'number') ? p.rev : 0
      const onRevFn = (typeof p.onRev === 'function') ? p.onRev : null
      const membresMap = kbMembersOf(p.membresUi)
      const prefKey = 'kbm.team.' + rootId + '.' + kyberId

      // ── états
      const prefsPair = React.useState(() => kbmPrefsGet(prefKey))
      const prefs = prefsPair[0]
      const setPrefsRaw = prefsPair[1]
      const savePair = React.useState({ state: 'idle', msg: '' })
      const saveState = savePair[0]
      const setSave = savePair[1]
      const uiPair = React.useState({
        // `expanded` / `panelSel` sont des coutures de BANC : le banc visuel
        // photographie la carte dépliée (c'est là que vit la maquette) sans
        // cliquer. En page, ils valent null comme avant.
        expanded: ((typeof p.expanded === 'string' && p.expanded !== '') ? p.expanded : null),
        panelSel: ((typeof p.panelSel === 'string' && p.panelSel !== '') ? p.panelSel : null),
        checking: null, previewing: null
      })
      const ui = uiPair[0]
      const setUi = uiPair[1]
      const castPair = React.useState({})
      const cast = castPair[0]
      const facesPair = React.useState({ busy: false, msg: '', lastMs: null, one: '' })
      const faces = facesPair[0]
      const setFaces = facesPair[1]
      const imgsPair = React.useState({ models: [], def: '', err: '' })
      const imgs = imgsPair[0]
      const setImgs = imgsPair[1]
      const ttsPair = React.useState({ engines: [], err: '' })
      const tts = ttsPair[0]
      const setTts = ttsPair[1]
      const vmPair = React.useState(null)
      const vm = vmPair[0]
      const setVm = vmPair[1]
      const revPair = React.useState(0)
      const revLocal = revPair[0]
      const priceTickPair = React.useState(0)
      const wkHarnessPair = React.useState(null)
      const wkHarness = wkHarnessPair[0]
      const setWkHarness = wkHarnessPair[1]
      const setCastOne = (id, v) => castPair[1]((old) => Object.assign({}, old, { [String(id)]: v }))
      const recRef = React.useRef(null)
      const audioRef = React.useRef(null)
      const vmTargetRef = React.useRef(null)
      const fileRef = React.useRef(null)

      const setPrefs = (patch) => {
        setPrefsRaw((old) => {
          const next = Object.assign({}, (old !== null && old !== undefined) ? old : {}, patch)
          kbmPrefsSet(prefKey, next)
          return next
        })
      }
      const setRolePref = (id, patch) => {
        setPrefsRaw((old) => {
          const base = (old !== null && old !== undefined) ? old : {}
          const roles = Object.assign({}, (base.roles !== null && base.roles !== undefined && typeof base.roles === 'object') ? base.roles : {})
          const key = String(id)
          roles[key] = Object.assign({}, (roles[key] !== null && roles[key] !== undefined && typeof roles[key] === 'object') ? roles[key] : {}, patch)
          const next = Object.assign({}, base, { roles: roles })
          kbmPrefsSet(prefKey, next)
          return next
        })
      }
      const bumpRev = () => {
        revPair[1]((n) => n + 1)
        if (onRevFn !== null) { try { onRevFn() } catch (e) { /* compteur de la fiche */ } }
      }

      // ── effets : une seule charge par montée
      React.useEffect(() => {
        let vivant = true
        // The prices and capabilities (models.dev) decide which models match a role: draw again once they are there.
        try {
          if (typeof kbPricesLoad === 'function') {
            const loading = kbPricesLoad()
            if (loading !== null && loading !== undefined && typeof loading.then === 'function') loading.then(() => { if (vivant === true) priceTickPair[1]((n) => n + 1) })
          }
        } catch (e) { /* tarifs optionnels */ }
        fetch(kbApiBase() + '/image-models?rootId=' + encodeURIComponent(rootId), { headers: { accept: 'application/json' } })
          .then((r) => ((r !== null && r !== undefined && r.ok === true) ? r.json() : null))
          .then((b) => {
            if (vivant !== true || b === null || b === undefined || b.ok !== true) return
            setImgs({ models: (Array.isArray(b.models) === true ? b.models : []), def: (typeof b.default === 'string' ? b.default : ''), err: '' })
          })
          .catch((e) => { if (vivant === true) setImgs({ models: [], def: '', err: String((e !== null && e !== undefined && e.message !== undefined) ? e.message : e) }) })
        return () => { vivant = false }
      }, [rootId])
      React.useEffect(() => {
        let vivant = true
        kbttsCharger()
          .then((r) => {
            if (vivant !== true || r === null || r === undefined) return
            setTts({ engines: (Array.isArray(r.engines) === true ? r.engines : []), err: (r.ok === true ? '' : String(r.erreur !== null && r.erreur !== undefined ? r.erreur : '')) })
          })
          .catch(() => { if (vivant === true) setTts({ engines: [], err: 'tts unavailable' }) })
        fetch('/kybernos-workers/harness', { headers: { accept: 'application/json' } })
          .then((r) => (r !== null && r !== undefined && r.ok === true ? r.json() : null))
          .then((b) => { if (vivant === true && b !== null && b !== undefined && b.ok === true && b.harness !== null && typeof b.harness === 'object') setWkHarness(b.harness) })
          .catch(() => { /* optional workers plugin */ })
        fetch('/kybernos-workers/state', { headers: { accept: 'application/json' } })
          .then((r) => (r !== null && r !== undefined && r.ok === true ? r.json() : null))
          .then((b) => {
            if (vivant !== true || b === null || b === undefined || b.ok !== true) return
            setWkHarness((prev) => {
              const base = (prev !== null && typeof prev === 'object') ? prev : (b.harness !== null && typeof b.harness === 'object' ? b.harness : { version: 1, revision: 0, instances: [], roleEngines: {}, policies: {}, favorites: [] })
              const insts = Array.isArray(base.instances) ? base.instances.slice() : []
              const seenDrv = new Set(insts.map((x) => x.driverId))
              const acc = { 'claude-code': '#e67a2e', codex: '#3b82f6', gemini: '#a78bfa', antigravity: '#38bdf8', qwen: '#615ced', hermes: '#f59e0b', opencode: '#14b8a6', zcode: '#0f766e' }
              for (const w of (Array.isArray(b.workers) ? b.workers : [])) {
                if (w !== null && w.connexion === true && !seenDrv.has(w.id)) {
                  insts.push({ id: w.id, driverId: w.id, label: w.nom || w.id, accent: acc[w.id] || '#3b82f6', enabled: true, active: true, fromProfile: true, models: [] })
                }
              }
              return Object.assign({}, base, { instances: insts })
            })
          })
          .catch(() => { /* optional workers plugin */ })
        return () => { vivant = false }
      }, [])
      const saveRoleWorkerEngine = (roleId, patch) => {
        if (wkHarness === null || wkHarness === undefined) return
        const cur = (wkHarness.roleEngines !== null && typeof wkHarness.roleEngines === 'object' && wkHarness.roleEngines[roleId] !== undefined)
          ? wkHarness.roleEngines[roleId]
          : { engine: 'llm', workerInstanceId: '', workerModelId: '', fallback: '', delegateWorkers: [] }
        const next = Object.assign({}, cur, patch)
        fetch('/kybernos-workers/harness/policy', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(Object.assign({ kind: 'role', roleId: String(roleId), expectedRevision: wkHarness.revision }, next))
        })
          .then((r) => (r !== null && r !== undefined ? r.json() : null))
          .then((b) => { if (b !== null && b !== undefined && b.ok === true && b.harness !== null && typeof b.harness === 'object') setWkHarness(b.harness) })
          .catch(() => { /* optional workers plugin */ })
      }
      React.useEffect(() => () => {
        const el = audioRef.current
        if (el !== null && el !== undefined) { try { el.pause() } catch (e) { /* déjà fini */ } }
        audioRef.current = null
        const rec = recRef.current
        if (rec !== null && rec !== undefined) { try { rec.stop() } catch (e) { /* déjà fini */ } }
        recRef.current = null
      }, [])

      // ── rôles : réels (kyber.yml) + locaux (localStorage)
      const roleList = (() => {
        const out = []
        if (Array.isArray(kyber.roles) === true) {
          for (const r of kyber.roles) {
            if (r !== null && r !== undefined && typeof r === 'object') out.push(r)
          }
        }
        const extra = (prefs !== null && prefs !== undefined && Array.isArray(prefs.extraRoles) === true) ? prefs.extraRoles : []
        for (const r of extra) {
          if (r !== null && r !== undefined && typeof r === 'object') out.push(r)
        }
        return out
      })()
      const nameOf = (r) => {
        if (typeof r.name === 'string' && r.name.trim() !== '') return r.name.trim()
        const s = String((r.id !== undefined && r.id !== null) ? r.id : '').replace(/[-_]+/g, ' ').trim()
        return s.split(' ').map((w) => (w === '' ? '' : w.charAt(0).toUpperCase() + w.slice(1))).join(' ')
      }
      const tagOf = (r) => {
        const k = String((r.kind !== undefined && r.kind !== null && r.kind !== '') ? r.kind : 'role')
        return k.toUpperCase()
      }
      const roleStateOf = (r, idx) => {
        const id = String(r.id)
        const prefsRoles = (prefs !== null && prefs !== undefined && prefs.roles !== null && prefs.roles !== undefined && typeof prefs.roles === 'object') ? prefs.roles : {}
        const saved = (prefsRoles[id] !== null && prefsRoles[id] !== undefined && typeof prefsRoles[id] === 'object') ? prefsRoles[id] : {}
        const needs = (r.needs !== null && r.needs !== undefined && typeof r.needs === 'object') ? r.needs : {}
        const type0 = (needs.modality === 'image') ? 'Image' : (needs.modality === 'video' ? 'Video' : (needs.modality === 'audio' ? 'Speech' : 'Chat'))
        const type = (typeof saved.type === 'string' && saved.type !== '') ? saved.type : type0
        const needList = kbmNeedsFor(type)
        const ni = (typeof saved.need === 'number') ? saved.need : needList.indexOf(String(needs.tier !== undefined && needs.tier !== null ? needs.tier : ''))
        const need = Math.max(0, Math.min(needList.length - 1, ni < 0 ? 1 : ni))
        const reqDef = (type === 'Chat')
          ? { in: ['text'], out: ['text'], caps: ['tools'] }
          : ((type === 'Image') ? { in: ['text'], out: ['image'], caps: [] } : { in: [], out: [], caps: [] })
        const req = (saved.req !== null && saved.req !== undefined && typeof saved.req === 'object') ? saved.req : reqDef
        const lookKey = (typeof saved.look === 'string' && saved.look !== '') ? saved.look : null
        const castV = (cast[id] !== undefined && cast[id] !== null && String(cast[id]) !== '') ? String(cast[id]) : null
        const lookDeV = (lookDeFn !== null) ? lookDeFn(id, idx) : null
        return {
          id: id, name: nameOf(r), tag: tagOf(r), local: (r.local === true),
          prompt: String((r.prompt !== undefined && r.prompt !== null) ? r.prompt : ''),
          color: KBM_ROLE_COLORS[idx % KBM_ROLE_COLORS.length],
          type: type, need: need, req: { in: (Array.isArray(req.in) === true ? req.in : []), out: (Array.isArray(req.out) === true ? req.out : []), caps: (Array.isArray(req.caps) === true ? req.caps : []) },
          auto: (saved.auto === true),
          voice: (typeof saved.voice === 'string') ? saved.voice : '',
          face: (saved.face === 'none' || saved.face === 'anam' || saved.face === 'liveavatar') ? saved.face : '',
          look: (castV !== null ? castV : (lookKey !== null ? lookKey : ((typeof lookDeV === 'string' && lookDeV !== '') ? lookDeV : ''))),
          provider: (saved.provider !== undefined && saved.provider !== null) ? String(saved.provider) : String((r.provider !== undefined && r.provider !== null) ? r.provider : ''),
          model: (saved.model !== undefined && saved.model !== null) ? String(saved.model) : String((r.model !== undefined && r.model !== null) ? r.model : ''),
          fallback: (saved.fallback !== undefined && saved.fallback !== null) ? String(saved.fallback) : String((r.fallback !== undefined && r.fallback !== null) ? r.fallback : '')
        }
      }

      // ── mutations
      // Le host ne persiste que provider / model / fallback / prompt, et
      // seulement pour les rôles déjà écrits dans kyber.yml ; le reste (type,
      // tier, requires, auto, voix, look…) reste dans localStorage.
      // One write to kyber.yml for any number of roles ({ id: { provider, model, fallback, prompt } }).
      const saveRoles = (charge) => {
        setSave({ state: 'saving', msg: '' })
        // The answer is also returned, for a caller that tells the person whether the text was written (the instructions editor).
        return host.call('kybers/save', { path: detailPath, roles: charge })
          .then((res) => {
            const ok = (res !== null && res !== undefined && res.ok === true)
            const msg = ok ? '' : ((res !== null && res !== undefined && typeof res.error === 'string') ? res.error : 'save failed')
            setSave({ state: (ok ? 'ok' : 'err'), msg: msg })
            if (ok === true && loadFn !== null) { try { loadFn() } catch (e) { /* rechargement */ } }
            return { ok: ok, error: msg }
          })
          .catch((e) => { const msg = String((e !== null && e !== undefined && e.message !== undefined) ? e.message : e); setSave({ state: 'err', msg: msg }); return { ok: false, error: msg } })
      }
      const patchRole = (id, patch) => {
        const key = String(id)
        setRolePref(key, patch)
        const durable = {}
        if (Object.prototype.hasOwnProperty.call(patch, 'provider')) durable.provider = String((patch.provider === null || patch.provider === undefined) ? '' : patch.provider)
        if (Object.prototype.hasOwnProperty.call(patch, 'model')) durable.model = String((patch.model === null || patch.model === undefined) ? '' : patch.model)
        if (Object.prototype.hasOwnProperty.call(patch, 'fallback')) durable.fallback = String((patch.fallback === null || patch.fallback === undefined) ? '' : patch.fallback)
        if (Object.prototype.hasOwnProperty.call(patch, 'prompt')) durable.prompt = String((patch.prompt === null || patch.prompt === undefined) ? '' : patch.prompt)
        if (Object.keys(durable).length === 0) return null
        const r = roleList.find((x) => String(x.id) === key && x.local !== true) || null
        if (r === null || detailPath === null) return null
        const charge = {}
        charge[key] = durable
        return saveRoles(charge)
      }
      if (p.addRef !== null && p.addRef !== undefined) p.addRef.current = () => addRole()
      const addRole = () => {
        const extra = (prefs !== null && prefs !== undefined && Array.isArray(prefs.extraRoles) === true) ? prefs.extraRoles : []
        const id = 'local-' + String(Date.now())
        const nb = extra.length + 1
        setPrefs({ extraRoles: extra.concat([{ id: id, name: 'New role ' + String(nb), kind: 'draft', local: true, prompt: '', provider: '', model: '', fallback: '' }]) })
        const size = (prefs !== null && prefs !== undefined && prefs.view === 'list') ? 8 : 6
        setUi(Object.assign({}, ui, { expanded: id, panelSel: null, tb: null, page: Math.floor(roleList.length / size) }))
      }
      // ── visages : génération réelle (team-portraits / member-portrait)
      const lookOf = (id, idx, rs) => {
        const v = (cast[id] !== undefined && cast[id] !== null && String(cast[id]) !== '') ? String(cast[id]) : rs.look
        return (v !== null && v !== undefined) ? v : ''
      }
      const faceGo = async (recrop) => {
        if (faces.busy === true) return
        const people = []
        for (let i = 0; i < roleList.length && people.length < 9; i++) {
          const rs = roleStateOf(roleList[i], i)
          people.push({ id: rs.id, look: lookOf(rs.id, i, rs) })
        }
        if (recrop !== true && people.length === 0) return
        const t0 = Date.now()
        setFaces({ busy: true, msg: '', lastMs: faces.lastMs, one: '' })
        try {
          const res = await host.call('kybers/team-portraits', (recrop === true)
            ? { rootId: rootId, kyberId: kyberId, recrop: true }
            : { rootId: rootId, kyberId: kyberId, people: people, mode: (prefsFaceMode === 'each') ? 'person' : 'group', model: imageModelId })
          const ok = (res !== null && res !== undefined && res.ok === true)
          setFaces({
            busy: false,
            msg: (ok
              ? (String((res !== null && res !== undefined && res.model !== undefined && res.model !== null) ? res.model : imageModelId) + ' · ' + (Number(res.ms !== undefined && res.ms !== null ? res.ms : 0) / 1000).toFixed(1) + ' s')
              : ((res !== null && res !== undefined && typeof res.error === 'string') ? res.error : 'generation failed')),
            lastMs: (ok ? (Date.now() - t0) : faces.lastMs), one: ''
          })
          if (ok === true) { bumpRev(); if (loadFn !== null) { try { loadFn() } catch (e) { /* rechargement */ } } }
        } catch (e) {
          setFaces({ busy: false, msg: String((e !== null && e !== undefined && e.message !== undefined) ? e.message : e), lastMs: faces.lastMs, one: '' })
        }
      }
      // The person's own picture as a role's portrait (same 3 MB limit as the team's picture): stored like a generated one, so the cards, the page and the video call all show it.
      const facePick = (id, e) => {
        try {
          const input = e !== null && e !== undefined ? e.target : null
          const file = (input !== null && input !== undefined && input.files !== null && input.files !== undefined) ? input.files[0] : null
          if (file === null || file === undefined) return
          const done = (msg) => { setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: '', msg: msg }); try { input.value = '' } catch (e2) { /* a fake input */ } }
          if (file.size > 3145728) { done('image too large (max 3 MB)'); return }
          if (/^image\/(png|jpe?g|webp|gif)$/.test(String(file.type || '')) !== true) { done('use a PNG, JPG, WebP or GIF picture'); return }
          const reader = new FileReader()
          reader.onload = () => {
            setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: String(id), msg: faces.msg })
            host.call('kybers/member-avatar-save', { rootId: rootId, kyberId: kyberId, memberId: String(id), dataUrl: String(reader.result || '') }).then((res) => {
              const ok = res !== null && res !== undefined && res.ok === true
              done(ok ? String(id) + ' · your picture is now its portrait' : ((res !== null && res !== undefined && typeof res.error === 'string') ? res.error : 'the picture could not be saved'))
              if (ok === true) { bumpRev(); if (loadFn !== null) { try { loadFn() } catch (e3) { /* rechargement */ } } }
            }).catch(() => done('the picture could not be saved'))
          }
          reader.onerror = () => done('the picture could not be read')
          reader.readAsDataURL(file)
        } catch (err) { setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: '', msg: 'the picture could not be read' }) }
      }
      const faceOne = async (id) => {
        if (faces.busy === true || faces.one !== '') return
        const i = roleList.findIndex((x) => String(x.id) === String(id))
        const rs = roleStateOf(roleList[i < 0 ? 0 : i], i < 0 ? 0 : i)
        const t0 = Date.now()
        setFaces({ busy: faces.busy, msg: faces.msg, lastMs: faces.lastMs, one: rs.id })
        try {
          const res = await host.call('kybers/member-portrait', { rootId: rootId, kyberId: kyberId, memberId: rs.id, look: lookOf(rs.id, i, rs), model: imageModelId })
          const ok = (res !== null && res !== undefined && res.ok === true)
          setFaces({
            busy: faces.busy, lastMs: (ok ? (Date.now() - t0) : faces.lastMs), one: '',
            msg: (ok
              ? (rs.id + ' · ' + String((res !== null && res !== undefined && res.model !== undefined && res.model !== null) ? res.model : imageModelId) + ' · ' + (Number(res.ms !== undefined && res.ms !== null ? res.ms : 0) / 1000).toFixed(1) + ' s')
              : ((res !== null && res !== undefined && typeof res.error === 'string') ? res.error : 'generation failed'))
          })
          if (ok === true) { bumpRev(); if (loadFn !== null) { try { loadFn() } catch (e) { /* rechargement */ } } }
        } catch (e) {
          setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: '', msg: String((e !== null && e !== undefined && e.message !== undefined) ? e.message : e) })
        }
      }
      // ── probe : la seule vraie mesure est le rechargement du host
      const runCheck = (id) => {
        if (ui.checking !== null) return
        setUi(Object.assign({}, ui, { checking: String(id) }))
        try { if (loadFn !== null) loadFn() } catch (e) { /* rechargement */ }
        fetch(kbApiBase() + '/image-models?rootId=' + encodeURIComponent(rootId), { headers: { accept: 'application/json' } })
          .then((r) => ((r !== null && r !== undefined && r.ok === true) ? r.json() : null))
          .then((b) => { if (b !== null && b !== undefined && b.ok === true) setImgs({ models: (Array.isArray(b.models) === true ? b.models : []), def: (typeof b.default === 'string' ? b.default : ''), err: '' }) })
          .catch(() => { /* le dernier état connu reste affiché */ })
        setTimeout(() => { setUi((old) => Object.assign({}, old, { checking: null })) }, 900)
      }
      // ── aperçu voix : tts/speak réel, joué comme l'action « Read aloud »
      // `voiceId`: a voice to hear before it is picked (the voice grid of the Voice & face page); the role's own voice otherwise.
      const previewVoice = async (id, voiceId) => {
        if (ui.previewing !== null) return
        const i = roleList.findIndex((x) => String(x.id) === String(id))
        const rs = roleStateOf(roleList[i < 0 ? 0 : i], i < 0 ? 0 : i)
        const v = voiceList.find((x) => x.id === (typeof voiceId === 'string' ? voiceId : rs.voice)) || null
        if (v === null) {
          setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: faces.one, msg: 'choose a voice first' })
          return
        }
        // Voix custom : aucun moteur ne la synthétise encore — on rejoue
        // l'échantillon réellement conservé par le host (`/voice-sample-audio`).
        if (v.custom === true) {
          setUi(Object.assign({}, ui, { previewing: rs.id }))
          const fin = () => setUi((old) => Object.assign({}, old, { previewing: null }))
          try {
            const rep = await fetch(kbApiBase() + '/voice-sample-audio?rootId=' + encodeURIComponent(rootId) + '&voiceId=' + encodeURIComponent(v.id), { headers: { accept: 'audio/*' } })
            if (rep.ok !== true) {
              fin()
              setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: faces.one, msg: 'sample missing on this host' })
              return
            }
            const blob = await rep.blob()
            const el = new Audio(URL.createObjectURL(blob))
            audioRef.current = el
            el.onended = () => { audioRef.current = null; try { URL.revokeObjectURL(el.src) } catch (e) { /* déjà libéré */ } fin() }
            el.onerror = () => { audioRef.current = null; try { URL.revokeObjectURL(el.src) } catch (e) { /* déjà libéré */ } fin() }
            try { await el.play() } catch (e) {
              audioRef.current = null
              fin()
              setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: faces.one, msg: 'playback blocked by the browser' })
            }
          } catch (e) {
            fin()
            setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: faces.one, msg: String((e !== null && e !== undefined && e.message !== undefined) ? e.message : e) })
          }
          return
        }
        setUi(Object.assign({}, ui, { previewing: rs.id }))
        try {
          const r = await kbttsAppel('/speak', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ text: kbttsTexte((v.lang !== null && v.lang !== undefined && v.lang !== '') ? v.lang : kbttsLangueUi()), engine: v.engine, voice: v.voice, lang: ((v.lang !== null && v.lang !== undefined) ? v.lang : undefined), speed: 1 })
          })
          const b = r.corps
          if (b === null || b.ok !== true) {
            setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: faces.one, msg: (b !== null && typeof b.error === 'string') ? b.error : 'synthesis unavailable' })
            setUi((old) => Object.assign({}, old, { previewing: null }))
            return
          }
          const el = new Audio(b.audio)
          audioRef.current = el
          el.onended = () => { audioRef.current = null; setUi((old) => Object.assign({}, old, { previewing: null })) }
          el.onerror = () => { audioRef.current = null; setUi((old) => Object.assign({}, old, { previewing: null })) }
          try { await el.play() } catch (e) {
            audioRef.current = null
            setUi((old) => Object.assign({}, old, { previewing: null }))
            setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: faces.one, msg: 'playback blocked by the browser' })
          }
        } catch (e) {
          setUi((old) => Object.assign({}, old, { previewing: null }))
          setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: faces.one, msg: String((e !== null && e !== undefined && e.message !== undefined) ? e.message : e) })
        }
      }
      // ── Calls live in @local/kybernos-call: this surface only asks for one through its seam ──
      // No seam (the bundle is off or absent) → the Call / Video buttons stay hidden.
      const kbCallSeam = () => {
        try {
          const seam = window.__KB_CALL__
          return (seam !== undefined && seam !== null && typeof seam.open === 'function') ? seam : null
        } catch (e) { return null }
      }
      // `chosen`: the member's entry of the voice list (engine, voice, lang), or a recording (custom) that no engine speaks yet.
      const kbOpenCall = (roleId, name, mode, chosen, extra) => {
        const seam = kbCallSeam()
        if (seam === null) return
        const sessionId = (() => { try { return kbCurrentSessionId() } catch (e) { return null } })()
        const voice = (chosen === null || chosen === undefined) ? null
          : (chosen.custom === true ? { custom: true, id: String(chosen.id), name: String(chosen.name), rootId: rootId } : { engine: chosen.engine, voice: chosen.voice, lang: chosen.lang })
        seam.open(Object.assign({ sessionId: sessionId, kyberId: kyberId, roleId: roleId, agent: kbCallAgentId(kyberId, roleId), name: name, mode: mode, voice: voice }, (extra !== null && typeof extra === 'object') ? extra : {}))
      }
      // ── modal de voix custom (MediaRecorder / fichier ; échantillon gardé) ──
      // Le host range vraiment l'audio (`/kybernos/voice-sample`) : ce qui manque
      // encore, c'est le moteur qui la synthétise — pas l'enregistrement.
      const kbBlobDataUrl = (blob) => new Promise((resolve, reject) => {
        try {
          const fr = new FileReader()
          fr.onload = () => resolve(String(fr.result))
          fr.onerror = () => reject(new Error('could not read this file'))
          fr.readAsDataURL(blob)
        } catch (e) { reject(e) }
      })
      const vmStepNew = () => ({ mode: 'record', status: 'idle', label: '', t0: null, dataUrl: null, bytes: null, sec: null })
      const vmSetStep = (key, patch) => {
        setVm((old) => (old === null ? null : Object.assign({}, old, { [key]: Object.assign({}, old[key], patch) })))
      }
      const vmStartRec = (key) => {
        if (typeof MediaRecorder === 'undefined' || typeof navigator === 'undefined' || navigator.mediaDevices === undefined || navigator.mediaDevices === null) {
          vmSetStep(key, { status: 'idle', label: '' })
          setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: faces.one, msg: 'microphone recording unavailable — use Upload file' })
          return
        }
        navigator.mediaDevices.getUserMedia({ audio: true })
          .then((stream) => {
            const rec = new MediaRecorder(stream)
            recRef.current = rec
            const chunks = []
            // Les morceaux étaient jetés : ils sont maintenant gardés pour former
            // le blob, puis lus en data URL — seul format que le host accepte.
            rec.ondataavailable = (ev) => {
              try { if (ev !== null && ev !== undefined && ev.data !== null && ev.data.size > 0) chunks.push(ev.data) } catch (e) { /* morceau illisible */ }
            }
            rec.onstop = () => {
              try { for (const t of stream.getTracks()) t.stop() } catch (e) { /* flux déjà clos */ }
              recRef.current = null
              const type = (chunks.length > 0 && typeof chunks[0].type === 'string' && chunks[0].type !== '') ? chunks[0].type : 'audio/webm'
              kbBlobDataUrl(new Blob(chunks, { type: type }))
                .then((url) => vmSetStep(key, { dataUrl: url, bytes: (url.length > 0 ? Math.round(url.length * 3 / 4) : null) }))
                .catch(() => vmSetStep(key, { dataUrl: null, bytes: null }))
            }
            rec.start()
            vmSetStep(key, { status: 'recording', t0: Date.now() })
          })
          .catch(() => {
            setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: faces.one, msg: 'microphone refused — use Upload file' })
          })
      }
      const vmStopRec = (key) => {
        const rec = recRef.current
        const t0 = (vm !== null && vm[key] !== null && vm[key] !== undefined && typeof vm[key].t0 === 'number') ? vm[key].t0 : Date.now()
        if (rec !== null && rec !== undefined) { try { rec.stop() } catch (e) { /* déjà fini */ } }
        recRef.current = null
        const sec = Math.max(3, Math.round((Date.now() - t0) / 1000))
        vmSetStep(key, { status: 'done', label: 'Recorded · ' + kbmClock(sec), t0: null, sec: sec })
      }
      const vmUploadClick = (key) => {
        vmTargetRef.current = key
        const el = fileRef.current
        if (el !== null && el !== undefined) { try { el.value = ''; el.click() } catch (e) { /* sélecteur */ } }
      }
      const vmOnFile = (ev) => {
        const key = vmTargetRef.current
        const f = (ev !== null && ev.target !== null && ev.target.files !== null && ev.target.files.length > 0) ? ev.target.files[0] : null
        if (key === null || f === null) return
        vmSetStep(key, { status: 'done', label: f.name, mode: 'upload', t0: null, sec: null, dataUrl: null, bytes: (typeof f.size === 'number' ? f.size : null) })
        kbBlobDataUrl(f)
          .then((url) => vmSetStep(key, { dataUrl: url }))
          .catch(() => setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: faces.one, msg: 'could not read this file' }))
      }
      // L'échantillon part au host AVANT d'exister dans la liste : l'id de la voix
      // est celui que l'hôte a forgé, donc `prefs.customVoices` ne peut pas
      // décrire une voix que rien ne range (c'était le cas : id local, zéro audio).
      const vmCreate = () => {
        if (vm === null || vm.busy === true) return
        const name = String(vm.name).trim()
        if (name === '' || vm.consent.status !== 'done' || vm.sample.status !== 'done') return
        const sample = (vm.sample.dataUrl !== null && vm.sample.dataUrl !== undefined) ? String(vm.sample.dataUrl) : ''
        if (sample === '') {
          setVm((old) => (old === null ? null : Object.assign({}, old, { err: 'the sample is still being encoded — try again in a second' })))
          return
        }
        setVm((old) => (old === null ? null : Object.assign({}, old, { busy: true, err: '' })))
        fetch(kbApiBase() + '/voice-sample', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            rootId: rootId,
            kyberId: kyberId,
            roleId: vm.role,
            name: name,
            consent: true,
            sample: sample,
            durationMs: (typeof vm.sample.sec === 'number' ? vm.sample.sec * 1000 : null)
          })
        })
          .then((r) => r.json().then((b) => ({ status: r.status, corps: b })).catch(() => ({ status: r.status, corps: null })))
          .then((out) => {
            const b = out.corps
            const v = (b !== null && b !== undefined && b.voice !== null && b.voice !== undefined) ? b.voice : null
            if (out.status !== 200 || b === null || b.ok !== true || v === null || typeof v.id !== 'string') {
              // 404 = la route hôte n'est pas encore chargée : le code de l'hôte
              // ne vit qu'après une relance de DSH. On le dit, au lieu d'un
              // « refused » qui laisserait croire à un refus de contenu.
              const msg = (b !== null && typeof b.error === 'string')
                ? b.error
                : (out.status === 404 ? 'voice samples are not loaded yet: restart Kybernos once' : ('the server refused the sample (' + String(out.status) + ')'))
              setVm((old) => (old === null ? null : Object.assign({}, old, { busy: false, err: msg })))
              return
            }
            const base = (prefs !== null && prefs !== undefined && Array.isArray(prefs.customVoices) === true) ? prefs.customVoices : []
            setPrefs({ customVoices: base.concat([{ id: String(v.id), name: name, bytes: (typeof v.bytes === 'number' ? v.bytes : null), at: (typeof v.createdAt === 'string' ? v.createdAt : '') }]) })
            patchRole(vm.role, { voice: String(v.id) })
            setVm(null)
            setFaces({ busy: faces.busy, lastMs: faces.lastMs, one: faces.one, msg: 'sample stored on this machine — no synthesis engine yet' })
          })
          .catch((e) => setVm((old) => (old === null ? null : Object.assign({}, old, { busy: false, err: String((e !== null && e !== undefined && e.message !== undefined) ? e.message : e) }))))
      }
      // ── données dérivées : catalogue réel → lignes de la maquette
      const prefsMode = (prefs !== null && prefs !== undefined && prefs.mode === 'auto') ? 'auto' : ((prefs !== null && prefs !== undefined && prefs.mode === 'per-role') ? 'per-role' : 'manual')
      const prefsPriority = (prefs !== null && prefs !== undefined && (prefs.priority === 'cost' || prefs.priority === 'quality')) ? prefs.priority : 'balanced'
      // AI Routing at run time (kybernos-auto): the team's mode, its roles on Automatic and its priority are told to the routing,
      // which picks each teammate's model when the Team Lead starts it. Teams of your own folder only (the routing reads
      // <DSH home>/kybers); without kybernos-auto the call fails quietly and the team runs on the models written for its roles.
      const routedRoles = (prefsMode === 'auto') ? ['*'] : ((prefsMode === 'per-role') ? roleList.map((r0, i0) => roleStateOf(r0, i0)).filter((s0) => s0.auto === true && s0.local !== true).map((s0) => String(s0.id)) : [])
      const routedSig = (rootId === 'installed' && kyberId !== '') ? JSON.stringify([kyberId, routedRoles, prefsPriority]) : ''
      const routedSent = React.useRef(null)
      React.useEffect(() => {
        if (routedSig === '' || routedSent.current === routedSig) return
        routedSent.current = routedSig
        try {
          fetch('/kybernos-auto/routing/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ routingTeam: { id: kyberId, roles: routedRoles, biais: prefsPriority === 'cost' ? -1 : (prefsPriority === 'quality' ? 1 : 0) } }) }).catch(() => {})
        } catch (e) { /* no kybernos-auto: the written models run */ }
      }, [routedSig])
      const prefsFaceMode = (prefs !== null && prefs !== undefined && prefs.faceMode === 'each') ? 'each' : 'group'
      // Where a model's details show: the side panel (the page used to carry a designer's Tooltip / Side panel toggle for this, since removed).
      const panelVariant = (((prefs !== null && prefs !== undefined && typeof prefs.variant === 'string') ? prefs.variant : 'panel') === 'panel')
      const voiceList = (() => {
        const out = []
        const eng = (Array.isArray(tts.engines) === true) ? tts.engines : []
        for (const m of eng) {
          if (m === null || m === undefined || typeof m !== 'object' || m.ready !== true) continue
          const vs = (Array.isArray(m.voices) === true) ? m.voices : []
          for (const v of vs) {
            if (v === null || v === undefined || typeof v !== 'object') continue
            out.push({
              id: String(m.id) + '::' + String(v.id), name: String((v.label !== undefined && v.label !== null && v.label !== '') ? v.label : v.id),
              custom: false, engine: String(m.id), voice: String(v.id),
              lang: (typeof v.lang === 'string') ? v.lang : null, engineName: String((m.name !== undefined && m.name !== null) ? m.name : m.id)
            })
          }
        }
        for (const cv of ((prefs !== null && prefs !== undefined && Array.isArray(prefs.customVoices) === true) ? prefs.customVoices : [])) {
          out.push({ id: String(cv.id), name: String(cv.name), custom: true, engine: null, voice: null, lang: null, engineName: 'custom' })
        }
        return out
      })()
      const customVoicesList = voiceList.filter((v) => v.custom === true)
      const engineVoices = voiceList.filter((v) => v.custom !== true)
      const shownVoices = engineVoices.slice(0, 5).concat(customVoicesList)
      const imgRowsAll = ((Array.isArray(imgs.models) === true) ? imgs.models : []).map((m) => kbmRowImg(m))
      const imageModelId = (() => {
        const saved = (prefs !== null && prefs !== undefined && typeof prefs.imageModel === 'string') ? prefs.imageModel : ''
        if (saved !== '' && imgRowsAll.some((m) => m.id === saved)) return saved
        if (imgs.def !== '' && imgRowsAll.some((m) => m.id === imgs.def)) return imgs.def
        return (imgRowsAll.length > 0 ? imgRowsAll[0].id : '')
      })()
      const imgModelRow = imgRowsAll.find((m) => m.id === imageModelId) || null
      const imgPrice = (() => { for (const m of imgs.models) { if (String(m.id) === imageModelId && typeof m.price === 'number') return m.price } return null })()
      const imgCost = (imgPrice === null) ? '' : ('≈ $' + imgPrice.toFixed(2))
      // Santé : probe réel uniquement. Le statut du rôle couvre sa route ; les
      // modèles image portent leur propre probe ; sinon « none ».
      const healthMap = {}
      for (const r of roleList) {
        const st = String((r !== null && r !== undefined && r.status !== undefined && r.status !== null) ? r.status : '')
        if (st !== '' && typeof r.provider === 'string' && typeof r.model === 'string') {
          healthMap[r.provider.toLowerCase() + '|' + r.model.toLowerCase()] = (st === 'ok' ? 'healthy' : (st === 'fail' ? 'down' : 'none'))
        }
      }
      for (const ir of imgRowsAll) healthMap[ir.provider.toLowerCase() + '|' + ir.id.toLowerCase()] = ir.health
      const flat = []
      if (catalog !== null) {
        for (const pn of Object.keys(catalog).sort()) {
          const lst = catalog[pn]
          if (Array.isArray(lst) !== true) continue
          for (const mm of lst) flat.push(kbmRowOf(pn, mm, healthMap))
        }
      }
      for (const ir of imgRowsAll) { if (flat.every((f) => f.id !== ir.id)) flat.push(ir) }
      const cat = {}
      for (const td of KBM_DEF_TYPES) cat[td.k] = []
      for (const m of flat) { if (Array.isArray(cat[m.type]) === true) cat[m.type].push(m) }
      for (const ir of imgRowsAll) { if (cat.Image.every((f) => f.id !== ir.id)) cat.Image.push(ir) }

      // ── visages : les valeurs exactes de la maquette
      const readyCount = roleList.filter((r, i) => Object.keys(membresMap).indexOf(String(r.id)) >= 0).length
      const lastMsTxt = (faces.lastMs !== null && faces.lastMs !== undefined) ? ((faces.lastMs / 1000).toFixed(1) + ' s last run') : ''
      const group = {
        faces: roleList.slice(0, 9).map((r, i) => {
          const id = String(r.id)
          const hasAvatar = Object.keys(membresMap).indexOf(id) >= 0
          const parts = kbmFaceParts(i, (hasAvatar === true ? revIn + revLocal : 0))
          const notReady = (hasAvatar !== true)
          return Object.assign(parts, {
            avatarUrl: (hasAvatar === true) ? kbMemberAvatarUrl(rootId, kyberId, id, String(revIn) + ':' + String(revLocal)) : '',
            busy: (faces.one === id),
            groupStyle: ((notReady === true ? 'opacity: 0.25; filter: grayscale(1);' : '') + (i === 1 ? 'margin-bottom: 6px;' : ''))
          })
        }),
        busy: faces.busy === true,
        status: (faces.msg !== '') ? faces.msg : [readyCount + '/' + roleList.length + ' faces', lastMsTxt].filter((x) => x !== '').join(' · '),
        hasFaces: readyCount > 0,
        cta: faces.busy === true ? 'Generating…' : (prefsFaceMode === 'group' ? 'Generate team scene + portraits' : 'Generate all portraits'),
        est: (imgCost === '' ? '' : (prefsFaceMode === 'group' ? imgCost : (imgCost + ' × ' + roleList.length))),
        calls: (prefsFaceMode === 'group' ? '1 image call, portraits cropped from the scene' : (String(roleList.length) + ' image ' + (roleList.length === 1 ? 'call' : 'calls') + ', sharper faces')),
        generate: () => faceGo(false)
      }
      const faceNote = (imgModelRow !== null)
        ? { id: imgModelRow.id, note: imgModelRow.info }
        : { id: (imageModelId !== '' ? imageModelId : '—'), note: (imgs.err !== '' ? imgs.err : 'no image model on this host') }
      // ── un passage par rôle : toutes les valeurs de la maquette
      // The journal of replacements (kbReplace*), kept with the team's other preferences. A change is "in force" while its role still runs on the replacement.
      const replLog = (prefs !== null && prefs !== undefined && Array.isArray(prefs.replaceLog)) ? prefs.replaceLog : []
      const replHold = (prefs !== null && prefs !== undefined && prefs.replaceHold !== null && typeof prefs.replaceHold === 'object') ? prefs.replaceHold : {}
      const replCurrent = {}
      roleList.forEach((r0, i0) => { const s0 = roleStateOf(r0, i0); replCurrent[s0.id] = { provider: s0.provider, model: s0.model } })
      const replActive = kbReplaceActive(replLog, (rid) => replCurrent[rid])
      const rvm = roleList.map((r, idx) => {
        const rs = roleStateOf(r, idx)
        const id = rs.id
        const isAuto = (prefsMode === 'auto') || (prefsMode === 'per-role' && rs.auto === true)
        const checking = (ui.checking === id)
        const all = (Array.isArray(cat[rs.type]) === true) ? cat[rs.type] : []
        const list = all.filter((m) => kbmMatches(m, rs.req))
        const needList = kbmNeedsFor(rs.type)
        const needIdx = Math.max(0, Math.min(rs.need, needList.length - 1))
        const ranked = kbmRank(list, rs.type, needIdx, prefsPriority)
        const autoPrimary = ranked.sorted.length > 0 ? ranked.sorted[0] : null
        const autoFallback = ranked.sorted.length > 1 ? ranked.sorted[1] : null
        // The declared route first: the same id can be served by several providers, and the first one in the list is not the role's.
        const selected = all.find((m) => m.id === rs.model && m.provider === rs.provider) || all.find((m) => m.id === rs.model) || null
        const manualFb = all.find((m) => m.id === rs.fallback) || null
        const primary = isAuto ? autoPrimary : selected
        const fallback = isAuto ? autoFallback : manualFb
        const expanded = (ui.expanded === id)
        const typeDef = KBM_DEF_TYPES.find((t) => t.k === rs.type) || KBM_DEF_TYPES[0]
        const ownSel = (ui.panelSel !== null && typeof ui.panelSel === 'string' && ui.panelSel.indexOf(id + ':') === 0) ? ui.panelSel.slice(id.length + 1) : null
        const inspected = (ownSel !== null) ? (all.find((m) => m.id === ownSel) || null) : null
        const shownModel = (inspected !== null) ? inspected : primary
        const toggleReq = (groupK, k) => {
          const cur = (Array.isArray(rs.req[groupK]) === true) ? rs.req[groupK] : []
          const next = cur.indexOf(k) >= 0 ? cur.filter((x) => x !== k) : cur.concat([k])
          const req2 = { in: rs.req.in, out: rs.req.out, caps: rs.req.caps }
          req2[groupK] = next
          patchRole(id, { req: req2 })
        }
        const mkIcons = (groupK, defs) => defs.map((x) => {
          const isOn = (rs.req[groupK].indexOf(x.k) >= 0)
          return {
            d: x.d, color: x.c, iconStyle: (isOn ? '' : 'opacity: 0.55;'), pressed: String(isOn),
            aria: 'Require ' + x.label.toLowerCase(), tip: x.label + (isOn ? ' · required' : ' · click to require'),
            style: (isOn ? 'border: 1px solid ' + x.c + '; background: ' + kbmTint(x.c) + ';' : 'border: 1px solid #EEEEEE; background: #FFFFFF;'),
            toggle: () => toggleReq(groupK, x.k)
          }
        })
        const filterGroups = [
          { label: 'IN', items: mkIcons('in', KBM_DEF_INPUTS) },
          { label: 'OUT', items: mkIcons('out', KBM_DEF_OUTPUTS) },
          { label: 'CAN', items: mkIcons('caps', KBM_DEF_CAPS) }
        ]
        const reqCount = rs.req.in.length + rs.req.out.length + rs.req.caps.length
        const types = KBM_DEF_TYPES.map((t) => ({
          label: t.label, d: t.d, color: t.c, pressed: String(rs.type === t.k),
          style: (rs.type === t.k ? 'border: 1px solid ' + t.c + '; background: ' + kbmTint(t.c) + ';' : 'border: 1px solid transparent; background: transparent;'),
          pick: () => {
            if (rs.type === t.k) return
            const pool = (Array.isArray(cat[t.k]) === true) ? cat[t.k] : []
            const cible = pool.find((m) => m.health === 'healthy') || pool[0] || null
            patchRole(id, {
              type: t.k, need: 0, fallback: '', req: { in: [], out: [], caps: [] },
              model: (cible !== null ? cible.id : ''), provider: (cible !== null ? cible.provider : '')
            })
          }
        }))
        const needs = needList.map((n, i2) => ({
          label: n, pressed: String(i2 === needIdx), style: (i2 === needIdx ? KBM_ON : KBM_OFF),
          pick: () => patchRole(id, { need: i2 })
        }))
        const primaryDown = (isAuto !== true && selected !== null && selected.health === 'down' && checking !== true)
        const faceBusy = (faces.busy === true) || (faces.one === id)
        const hasAvatar = Object.keys(membresMap).indexOf(id) >= 0
        const face = Object.assign(kbmFaceParts(idx, (hasAvatar === true ? revIn + revLocal : 0)), {
          ready: hasAvatar && !faceBusy, empty: !hasAvatar && !faceBusy, busy: faceBusy,
          avatarUrl: (hasAvatar === true) ? kbMemberAvatarUrl(rootId, kyberId, id, String(revIn) + ':' + String(revLocal)) : ''
        })
        const activeVoice = voiceList.find((v) => v.id === rs.voice) || null
        const voices = shownVoices.map((v) => ({
          name: v.name, custom: v.custom === true, pressed: String(rs.voice === v.id),
          style: (rs.voice === v.id ? 'border: 1px solid #B45309; background: #FFFBEB; color: #16161A;' : 'border: 1px solid #E4E4E4; background: #FFFFFF; color: #55555A;'),
          pick: () => patchRole(id, { voice: v.id })
        }))
        // The two model fields of the role: what they list, what picking does, what the side panel follows.
        const mf = {
          cid: 'kbm-mf-' + id, roleName: (typeof r.name === 'string' && r.name !== '') ? r.name : id, type: rs.type, pool: all, searchPool: flat,
          // The role's needs are the filters of the picker: the catalogue by type, the needs now, and how to keep changed ones.
          catalog: cat, typeK: rs.type, req: rs.req, needIdx: needIdx, needList: needList,
          saveNeeds: (type, req, need) => { if (isAuto !== true) patchRole(id, { type: type, need: Math.max(0, Math.min(kbmNeedsFor(type).length - 1, need)), req: req }) },
          pickWithNeeds: (m, type, req, need) => {
            if (isAuto === true) return
            patchRole(id, { model: m.id, provider: m.provider, fallback: (type !== rs.type || rs.fallback === m.id) ? '' : rs.fallback, type: type, need: Math.max(0, Math.min(kbmNeedsFor(type).length - 1, need)), req: req })
            setUi((old) => Object.assign({}, old, { panelSel: null }))
          },
          matchFn: (m) => kbmMatches(m, rs.req),
          isAuto: isAuto,
          primaryId: (primary !== null) ? primary.id : rs.model,
          primaryProvider: (primary !== null) ? primary.provider : rs.provider,
          fallbackId: (fallback !== null) ? fallback.id : rs.fallback,
          panelMode: panelVariant,
          inspect: (m) => setUi((old) => Object.assign({}, old, { panelSel: id + ':' + m.id })),
          pickPrimary: (m) => {
            if (isAuto === true) return
            const patch = { model: m.id, provider: m.provider, fallback: (rs.fallback === m.id ? '' : rs.fallback) }
            if (m.type !== rs.type) Object.assign(patch, { type: m.type, need: 0, fallback: '', req: { in: [], out: [], caps: [] } })
            else if (kbmMatches(m, rs.req) !== true) patch.req = { in: [], out: [], caps: [] }
            patchRole(id, patch)
            setUi((old) => Object.assign({}, old, { panelSel: null }))
          },
          pickFallback: (m) => { if (isAuto !== true) patchRole(id, { fallback: m.id }) },
          clearFallback: () => { if (isAuto !== true) patchRole(id, { fallback: '' }) },
          fallbackWhy: (m) => ((selected !== null && selected.id === m.id) ? 'is the primary' : (m.health === 'down' ? 'down' : '')),
          runCheck: () => runCheck(id),
          prompt: rs.prompt
        }
        return Object.assign({
          id: id, initial: rs.name.charAt(0).toUpperCase(), name: rs.name, tag: rs.tag, color: rs.color,
          prompt: rs.prompt, local: rs.local,
          setPrompt: (text) => patchRole(id, { prompt: text }),
          promptKey: String(detailPath || '') + '#' + String(id),
          teamName: (p.kyber !== null && p.kyber !== undefined && typeof p.kyber.name === 'string' && p.kyber.name !== '') ? p.kyber.name : String((p.kyber && p.kyber.id) || ''),
          teamFile: detailPath,
          typeLabel: typeDef.label,
          face: face, persona: rs.look, personaId: 'persona-' + id,
          voices: voices,
          previewLabel: (ui.previewing === id ? 'Playing…' : 'Preview'),
          preview: () => previewVoice(id),
          openVoice: () => setVm({ role: id, name: '', consent: vmStepNew(), sample: vmStepNew(), err: '', busy: false }),
          voiceCallLabel: 'Voice call with ' + rs.name, videoCallLabel: 'Video call with ' + rs.name,
          voiceCallTip: 'Live call · this member joins the room and answers · voice ' + ((activeVoice !== null) ? activeVoice.name : '—'),
          videoCallTip: 'Live call · with the face set on its Calls and face page',
          callVoice: () => kbOpenCall(id, rs.name, 'voice', activeVoice),
          callVideo: () => kbOpenCall(id, rs.name, 'video', activeVoice, { portrait: (face.avatarUrl !== '' ? face.avatarUrl : undefined) }),
          hasCall: kbCallSeam() !== null,
          callAgent: kbCallAgentId(kyberId, id),
          callTest: () => kbOpenCall(id, rs.name, 'voice', activeVoice, { purpose: 'test' }),
          callVideoTest: () => kbOpenCall(id, rs.name, 'video', activeVoice, { purpose: 'test', portrait: (face.avatarUrl !== '' ? face.avatarUrl : undefined) }),
          onPersona: (e) => { setCastOne(id, e.target.value); patchRole(id, { look: e.target.value }) },
          regenLabel: faceBusy ? 'Generating…' : (hasAvatar ? 'Regenerate portrait' : 'Generate portrait'),
          regenHint: [(imageModelId !== '' ? 'with ' + imageModelId : ''), imgCost, 'keeps the team scene unchanged'].filter((x) => x !== '').join(' · '),
          regen: () => { if (faceBusy !== true) faceOne(id) },
          // The person's own picture as this role's portrait: the face of its video calls is drawn from it.
          onPortraitFile: (e) => facePick(id, e),
          uploadHint: 'The face of its video calls is drawn from this picture · PNG, JPG, WebP or GIF · max 3 MB',
          isAuto: isAuto, expanded: expanded, expandedAttr: String(expanded),
          pageSection: (p.part === 'members' && expanded) ? ((typeof ui.rsec === 'string' && ui.rsec !== '') ? ui.rsec : 'persona') : undefined,
          setPageSection: (k) => setUi((old) => Object.assign({}, old, { rsec: k })),
          teamName: String(kyber.name || kyber.id || ''),
          expandLabel: (expanded ? 'Collapse ' : 'Expand ') + rs.name,
          toggle: () => setUi(Object.assign({}, ui, { expanded: (expanded ? null : id), panelSel: null })),
          upd: (primary !== null && primary.health !== 'down') ? null : (() => {
            // A replacement from what can be reached now (kbReplaceBest): the best route first (plan, Kybernos, own key, local); on a route, the
            // same model if it is there, else the best match for the role's tier and the priority; within a quarter of the old price on priced routes.
            const cands = list.filter((m) => m.health !== 'down')
            const declared = String(rs.model).toLowerCase().split('/').pop()
            const found = kbReplaceBest({ cands: cands, declared: rs.model, old: selected, kindOf: (m) => kbmRouteKind(m.provider), rank: (l) => kbmRank(l, rs.type, needIdx, prefsPriority).sorted })
            // Failed = a declared model whose probe said so; a role with no model, or one the catalogue does not know, is not "failed".
            const failedNow = (primary !== null)
            return {
              id: id, name: rs.name, local: rs.local, type: rs.type, pool: all, matchFn: (m) => kbmMatches(m, rs.req), suggestion: (found !== null ? found.model : null), found: found,
              failed: failedNow, cause: (failedNow ? kbReplaceCause(r.probeNote) : 'other'), provider: rs.provider, model: rs.model, attempts: (typeof r.probeAttempts === 'number' ? r.probeAttempts : null), fallbackWas: rs.fallback,
              current: (rs.model !== '' ? ((rs.provider !== '' ? rs.provider + ' · ' : '') + rs.model) : 'no model'),
              why: (primary !== null) ? 'its probe failed' : (rs.model === '' ? 'none declared' : 'not in your catalogue'),
              reasonOf: (m) => (((declared !== '' && m.id.toLowerCase().split('/').pop() === declared) ? 'same model' : kbmRank([m], rs.type, needIdx, prefsPriority).reason) + ((found !== null && found.overBand === true && m === found.model) ? ' · costs more than a quarter above the old model' : ''))
            }
          })(),
          failed: (!isAuto && primary !== null && primary.health === 'down'),
          replaced: (replActive.find((e) => e.id === id) || null),
          secOpen: (k) => { const v = (ui.sec !== undefined && ui.sec !== null) ? ui.sec[id + ':' + k] : undefined; return (v === undefined) ? (k === 'req' || k === 'models') : (v === true) },
          secToggle: (k) => setUi((old) => {
            const cur = (old.sec !== undefined && old.sec !== null) ? old.sec : {}
            const was = (cur[id + ':' + k] === undefined) ? (k === 'req' || k === 'models') : (cur[id + ':' + k] === true)
            return Object.assign({}, old, { sec: Object.assign({}, cur, { [id + ':' + k]: !was }) })
          }),
          secSummary: {
            identity: (rs.look !== '' ? '“' + rs.look + '”' : 'No persona yet') + (hasAvatar ? ' · portrait ready' : ' · no portrait yet'),
            voice: (activeVoice !== null) ? activeVoice.name : 'no voice chosen',
            calls: kbCallSeam() === null ? 'not available here' : 'language, call mode and face are set on its page',
            prompt: (rs.prompt.length === 0) ? 'empty' : (String(rs.prompt.length) + ' characters · ' + rs.prompt.replace(/\s+/g, ' ').slice(0, 90) + (rs.prompt.length > 90 ? '…' : '')),
            req: typeDef.label + ' · ' + needList[needIdx] + ' · ' + (reqCount > 0 ? String(reqCount) + (reqCount === 1 ? ' requirement' : ' requirements') : 'no requirement'),
            models: (() => {
              const re = wkHarness !== null && wkHarness.roleEngines !== null && typeof wkHarness.roleEngines === 'object' ? wkHarness.roleEngines[String(id)] : null
              if (re !== null && re !== undefined && re.engine === 'worker') {
                const wi = (Array.isArray(wkHarness.instances) ? wkHarness.instances : []).find((x) => x.id === re.workerInstanceId)
                return 'Worker CLI · ' + (wi !== undefined ? wi.label : (re.workerInstanceId || 'unassigned')) + (re.workerModelId ? ' · ' + re.workerModelId : '')
              }
              return isAuto ? (kbe('Kybernos picks', 'Kybernos choisit') + (autoPrimary !== null ? ' · ' + autoPrimary.id : '')) : ((primary !== null ? primary.id : 'no model') + (fallback !== null ? ' ↩ ' + fallback.id : ' · no fallback'))
            })()
          },
          tip: {
            primary: (primary !== null) ? [primary.provider + ' · ' + primary.id, primary.short].filter((x) => x !== '').join(' · ') : '',
            fallback: (fallback !== null) ? fallback.id : '',
            needs: typeDef.label + ' · ' + needList[needIdx] + (reqCount > 0 ? ' · ' + String(reqCount) + (reqCount === 1 ? ' requirement' : ' requirements') : ''),
            persona: rs.look,
            status: (!isAuto && primary !== null && primary.health === 'down') ? ('Its last check failed' + (typeof r.probeAttempts === 'number' && r.probeAttempts > 1 ? ' (' + String(r.probeAttempts) + ' tries)' : '')) : '',
            was: (() => { const e = replActive.find((x) => x.id === id); return e === undefined ? '' : (e.from.model + ' on ' + e.from.provider + ' · changed ' + (e.by === 'auto' ? 'automatically' : 'by you')) })()
          },
          types: types, needs: needs, mf: mf, routeKind: (primary !== null ? kbmRouteKind(primary.provider) : 'none'), filterGroups: filterGroups,
          panelVariant: panelVariant,
          listGrid: panelVariant ? 'grid-template-columns: minmax(0, 1fr) 320px;' : 'grid-template-columns: minmax(0, 1fr);',
          panel: (shownModel !== null) ? kbmDetailOf(shownModel, rs.type, checking) : (all.length > 0 ? kbmDetailOf(all[0], rs.type, checking) : null),
          panelTag: (shownModel === null) ? '' : ((inspected !== null && (primary === null || inspected.id !== primary.id))
            ? ((fallback !== null && inspected.id === fallback.id) ? 'FALLBACK' : 'INSPECTING · NOT SELECTED')
            : (isAuto ? 'KYBERNOS PRIMARY' : 'SELECTED PRIMARY')),
          panelTagColor: (inspected !== null && (primary === null || inspected.id !== primary.id)) ? '#2563EB' : '#C33543',
          filterSummary: 'master + fallback · ' + ((reqCount > 0) ? (list.length + ' of ' + all.length + ' match') : ('no requirement · ' + all.length + ' models')),
          listLabel: isAuto ? 'Kybernos chooses' : 'Primary and fallback',
          listHint: panelVariant ? 'type to search · highlight a model to read it on the right' : 'type to search · highlight a model for price and capabilities',
          showToggle: (prefsMode === 'per-role'), autoPressed: String(rs.auto),
          trackStyle: rs.auto ? 'background: #C33543; justify-content: flex-end;' : 'background: #D6D6D8; justify-content: flex-start;',
          toggleAuto: () => patchRole(id, { auto: !rs.auto }),
          enableAuto: () => {
            if (prefsMode === 'manual') setPrefs({ mode: 'per-role' })
            patchRole(id, { auto: true })
          },
          pickName: (autoPrimary !== null) ? autoPrimary.id : 'paused',
          pickReasonShort: (autoPrimary !== null) ? ranked.reason : 'no healthy model matches',
          skipped: (autoFallback !== null) ? ('fallback ' + autoFallback.id) : 'no fallback available',
          showDownWarning: primaryDown,
          downText: (primaryDown && manualFb !== null && manualFb.health !== 'down')
            ? ('Primary failed its healthcheck — running on fallback ' + manualFb.id + '.')
            : 'Primary failed its healthcheck and there is no usable fallback.',
          wkCfg: (() => {
            const insts = wkHarness !== null && Array.isArray(wkHarness.instances) ? wkHarness.instances.filter((x) => x.enabled !== false) : []
            const re = wkHarness !== null && wkHarness.roleEngines !== null && typeof wkHarness.roleEngines === 'object' && wkHarness.roleEngines[String(id)] !== undefined
              ? wkHarness.roleEngines[String(id)]
              : { workerId: 'kybernos', engine: 'llm', workerInstanceId: '', workerModelId: '', fallback: '', delegateWorkers: [] }
            const resolvedWid = (typeof re.workerId === 'string' && re.workerId !== '' ? re.workerId : (re.engine === 'worker' && re.workerInstanceId ? re.workerInstanceId : 'kybernos'))
            const chosenInst = resolvedWid !== 'kybernos' ? (insts.find((x) => x.id === resolvedWid) || null) : null
            const isExternal = chosenInst !== null
            const visModels = chosenInst !== null && Array.isArray(chosenInst.models) ? chosenInst.models.filter((m) => m.visible !== false) : []
            return {
              available: true,
              instances: insts,
              workerId: isExternal ? chosenInst.id : 'kybernos',
              engine: isExternal ? 'worker' : 'llm',
              workerInstanceId: isExternal ? chosenInst.id : '',
              workerModelId: re.workerModelId || (visModels.find((m) => m.isDefault) || visModels[0] || { id: '' }).id,
              workerFallback: re.fallback || '',
              chosenInst: chosenInst,
              visModels: visModels,
              delegateWorkers: Array.isArray(re.delegateWorkers) ? re.delegateWorkers : [],
              setWorker: (wid) => {
                if (wid === 'kybernos') {
                  saveRoleWorkerEngine(id, { workerId: 'kybernos', engine: 'llm', workerInstanceId: '' })
                  return
                }
                const wi = insts.find((x) => x.id === wid)
                const dm = wi !== undefined && Array.isArray(wi.models) ? (wi.models.find((m) => m.isDefault && m.visible !== false) || wi.models.find((m) => m.visible !== false)) : null
                saveRoleWorkerEngine(id, { workerId: wid, engine: 'worker', workerInstanceId: wid, workerModelId: dm !== null && dm !== undefined ? dm.id : '' })
              },
              setWorkerModel: (mid) => saveRoleWorkerEngine(id, { workerId: chosenInst !== null ? chosenInst.id : 'kybernos', engine: 'worker', workerInstanceId: chosenInst !== null ? chosenInst.id : '', workerModelId: mid }),
              setWorkerFallback: (fb) => saveRoleWorkerEngine(id, { workerId: chosenInst !== null ? chosenInst.id : 'kybernos', engine: 'worker', workerInstanceId: chosenInst !== null ? chosenInst.id : '', fallback: fb }),
              toggleDelegate: (wid) => {
                const list = Array.isArray(re.delegateWorkers) ? re.delegateWorkers : []
                const next = list.indexOf(wid) >= 0 ? list.filter((x) => x !== wid) : list.concat([wid])
                saveRoleWorkerEngine(id, { workerId: 'kybernos', engine: 'llm', delegateWorkers: next })
              }
            }
          })()
        })
      })
// ── adaptation : la maquette rendait ses valeurs, on les sert
      // Le balisage converti (repris au pixel depuis la maquette) résout ses
      // liaisons sur les MÊMES noms que `renderVals` : `roles`, `group`,
      // `imageModels`, `faceModes`, `modes`, `priorities`, `modeSummary`,
      // `gridStyle`, `faceNote`, `panelVariant`, `vm`. Seul `vm` est renommé
      // (`vmView`) : l'état local du composant porte déjà ce nom.
      const kbmP = (x) => ((x === undefined || x === null) ? '' : String(x))
      const kbmList = (x) => (Array.isArray(x) === true ? x : [])
      const kbmStyleCache = new Map()
      // Thème : les valeurs de la maquette (claires) passent par des variables
      // --kbm-* qui basculent avec le color-scheme de l'app (light-dark()).
      // Priorité à la paire propriété|valeur (une même hex porte plusieurs rôles),
      // puis repli sur l'hex seul pour les shorthands (bordures…).
      const KBM_THEME_MAP = {
        'color|#16161a': 'var(--kbm-text)', 'color|#ffffff': 'var(--kbm-on-strong)',
        'color|#3f3f46': 'var(--kbm-text-2)', 'color|#55555a': 'var(--kbm-text-3)',
        'color|#77777b': 'var(--kbm-text-4)', 'color|#9a9a9e': 'var(--kbm-text-5)',
        'color|#b0b0b3': 'var(--kbm-text-6)', 'color|#d6d6d8': 'var(--kbm-disabled)',
        'color|#f4f4f5': 'var(--kbm-panel-text)', 'color|#c33543': 'var(--kbm-accent)',
        'color|#b45309': 'var(--kbm-amber)', 'color|#7c3aed': 'var(--kbm-violet)',
        'background|#ffffff': 'var(--kbm-bg)', 'background-color|#ffffff': 'var(--kbm-bg)',
        'background|#fafafa': 'var(--kbm-bg-2)', 'background-color|#fafafa': 'var(--kbm-bg-2)',
        'background|#f3f3f4': 'var(--kbm-bg-3)', 'background-color|#f3f3f4': 'var(--kbm-bg-3)',
        'background|#f7f7f8': 'var(--kbm-bg-4)', 'background-color|#f7f7f8': 'var(--kbm-bg-4)',
        'background|#16161a': 'var(--kbm-strong)', 'background-color|#16161a': 'var(--kbm-strong)',
        'background|#d6d6d8': 'var(--kbm-track)', 'background-color|#d6d6d8': 'var(--kbm-track)',
        'background|#fdf4f5': 'var(--kbm-accent-soft)', 'background-color|#fdf4f5': 'var(--kbm-accent-soft)',
        'background|#fffbeb': 'var(--kbm-amber-bg)', 'background-color|#fffbeb': 'var(--kbm-amber-bg)',
        'background|#f5f3ff': 'var(--kbm-violet-bg)', 'background-color|#f5f3ff': 'var(--kbm-violet-bg)',
        'background|#1f1f22': 'var(--kbm-panel-dark)', 'background-color|#1f1f22': 'var(--kbm-panel-dark)',
        'background|#c33543': 'var(--kbm-accent)', 'background-color|#c33543': 'var(--kbm-accent)'
      }
      const KBM_THEME_HEX = {
        '#e4e4e4': 'var(--kbm-border)', '#eeeeee': 'var(--kbm-border-2)',
        '#c7c7c9': 'var(--kbm-border-3)', '#f3f3f4': 'var(--kbm-line)',
        '#c33543': 'var(--kbm-accent)', '#b45309': 'var(--kbm-amber)',
        '#7c3aed': 'var(--kbm-violet)', '#fffbeb': 'var(--kbm-amber-bg)',
        '#f5f3ff': 'var(--kbm-violet-bg)', '#d6d6d8': 'var(--kbm-track)',
        '#16161a': 'var(--kbm-text)'
      }
      const kbmThemeVal = (prop, val) => {
        const direct = KBM_THEME_MAP[String(prop).toLowerCase() + '|' + String(val).toLowerCase()]
        if (direct !== undefined) return direct
        return String(val).replace(/#([0-9a-fA-F]{6})(?![0-9a-fA-F])/g, (hx) => {
          const hit = KBM_THEME_HEX[hx.toLowerCase()]
          return (hit !== undefined) ? hit : hx
        })
      }
      // Une chaîne CSS de la maquette -> objet de style React. Les valeurs
      // viennent de la maquette telle quelle (hex, shorthands) : pas de
      // traduction, c'est ce qui garantit le rendu identique.
      const kbmS = (css) => {
        const cle = String(css)
        const cache = kbmStyleCache.get(cle)
        if (cache !== undefined) return cache
        const out = {}
        for (const morceau of cle.split(';')) {
          const c = morceau.indexOf(':')
          if (c < 0) continue
          const prop = morceau.slice(0, c).trim()
          const val = kbmThemeVal(prop, morceau.slice(c + 1).trim())
          if (prop === '' || val === '') continue
          out[prop.replace(/-([a-z])/g, (m, ch) => ch.toUpperCase())] = val
        }
        kbmStyleCache.set(cle, out)
        return out
      }
      const roles = rvm
      // The members use the app's own toolbar: search, cards or list, a filter by kind of model, a sort. The view is kept per team.
      const memberView = (prefs !== null && prefs !== undefined && prefs.view === 'list') ? 'list' : 'cards'
      const tbState = Object.assign({ query: '', sort: 'order', dir: 'asc', types: [] }, (ui.tb !== undefined && ui.tb !== null) ? ui.tb : {}, { viewMode: memberView })
      const tbUpdate = (patch) => {
        const next = Object.assign({}, patch)
        if (next.sort === 'order' || next.sort === 'model') next.dir = 'asc'
        if (next.viewMode !== undefined) { setPrefs({ view: next.viewMode === 'list' ? 'list' : 'cards' }); delete next.viewMode }
        setUi((old) => Object.assign({}, old, { page: 0, tb: Object.assign({}, (old.tb !== undefined && old.tb !== null) ? old.tb : {}, next) }))
      }
      const tbQuery = tbState.query.trim().toLowerCase()
      const tbTypes = Array.isArray(tbState.types) ? tbState.types : []
      const noModelOf = (x) => (x.tip.primary === '')
      const tbFacets = (() => {
        const count = {}
        for (const x of rvm) count[x.typeLabel] = (count[x.typeLabel] || 0) + 1
        const options = Object.keys(count).map((k) => ({ id: k, label: k, count: count[k] }))
        const lost = rvm.filter(noModelOf).length
        if (lost > 0) options.push({ id: 'nomodel', label: 'Without a model', count: lost })
        return { type: { options: options.length > 1 ? options : [] } }
      })()
      const tbSortOptions = [{ id: 'order', label: 'Team order' }, { id: 'name', label: 'Name' }, { id: 'model', label: 'Model' }]
      const shownRoles = (() => {
        const list = rvm.filter((x) => (tbQuery === '' || (x.name + ' ' + x.tag + ' ' + x.tip.primary + ' ' + x.persona).toLowerCase().indexOf(tbQuery) >= 0) &&
          (tbTypes.length === 0 || tbTypes.some((t) => (t === 'nomodel' ? noModelOf(x) : x.typeLabel === t))))
        if (tbState.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name))
        else if (tbState.sort === 'model') list.sort((a, b) => (a.tip.primary === '' ? '~' : a.tip.primary).localeCompare(b.tip.primary === '' ? '~' : b.tip.primary))
        if (tbState.sort !== 'order' && tbState.dir === 'desc') list.reverse()
        return list
      })()
      const memberSize = (memberView === 'list') ? 8 : 6
      const memberPages = Math.max(1, Math.ceil(shownRoles.length / memberSize))
      const memberPage = Math.max(0, Math.min(memberPages - 1, (typeof ui.page === 'number') ? ui.page : 0))
      const pageRoles = shownRoles.slice(memberPage * memberSize, (memberPage + 1) * memberSize)
      const rolePageOn = (p.part === 'members' && typeof ui.expanded === 'string' && ui.expanded !== '' && shownRoles.some((x) => x.expanded === true))
      // The sheet's header names the open member (the mockup v9): its name, whether it can answer, and the way back to the list.
      const rolePageR = rolePageOn ? shownRoles.find((x) => x.expanded === true) : null
      const rolePageKey = rolePageR ? [rolePageR.id, rolePageR.name, rolePageR.tip.primary === '' && rolePageR.isAuto !== true ? 'no' : 'ok'].join('|') : ''
      React.useEffect(() => { if (typeof p.onRolePage === 'function') p.onRolePage(rolePageOn, rolePageR ? { id: rolePageR.id, name: rolePageR.name, ready: !(rolePageR.tip.primary === '' && rolePageR.isAuto !== true), back: rolePageR.toggle } : null) }, [rolePageOn, rolePageKey])
      // How the roles are paid for, from the models they resolve to today (a count, not a forecast).
      const updRows = rvm.filter((x) => x.upd !== null).map((x) => x.upd)
      const updState = (ui.upd !== undefined && ui.upd !== null) ? ui.upd : { open: false, pick: {}, off: {} }
      const setUpd = (patch) => setUi((old) => Object.assign({}, old, { upd: Object.assign({ open: false, pick: {}, off: {} }, (old.upd !== undefined && old.upd !== null) ? old.upd : {}, patch) }))
      const updChoice = (u) => (updState.pick[u.id] !== undefined ? updState.pick[u.id] : u.suggestion)
      const updIncluded = (u) => (updState.off[u.id] !== true && updChoice(u) !== null)
      // Writes the chosen replacements in one `kybers/save` and records each change of a failed model in the journal (who: 'auto' | 'you'), so it can be undone.
      const writeReplacements = (items, by) => {
        const charge = {}
        const entries = []
        const at = new Date().toISOString()
        for (const it of items) {
          const u = it.u
          const m = it.m
          setRolePref(u.id, { model: m.id, provider: m.provider, fallback: '' })
          if (u.local !== true) charge[u.id] = { provider: m.provider, model: m.id, fallback: '' }
          if (u.failed === true && u.local !== true) entries.push({ n: String(Date.now()) + ':' + u.id, id: u.id, name: u.name, from: { provider: u.provider, model: u.model, fallback: u.fallbackWas }, to: { provider: m.provider, model: m.id }, by: by, at: at })
        }
        if (entries.length > 0) setPrefsRaw((old) => { const base = (old !== null && old !== undefined) ? old : {}; const next = Object.assign({}, base, { replaceLog: kbReplaceLogAdd(base.replaceLog, entries) }); kbmPrefsSet(prefKey, next); return next })
        if (Object.keys(charge).length > 0 && detailPath !== null) saveRoles(charge)
      }
      const applyUpd = () => {
        const items = []
        for (const u of updRows) {
          if (updIncluded(u) !== true) continue
          items.push({ u: u, m: updChoice(u) })
        }
        if (items.length === 0) return
        setUi((old) => Object.assign({}, old, { upd: { open: false, pick: {}, off: {} } }))
        writeReplacements(items, 'you')
      }
      const updView = {
        rows: updRows, open: updState.open === true, choice: updChoice, included: updIncluded,
        toggle: () => setUpd({ open: updState.open !== true }),
        flip: (id) => setUpd({ off: Object.assign({}, updState.off, { [id]: updState.off[id] !== true }) }),
        pick: (id, m) => setUpd({ pick: Object.assign({}, updState.pick, { [id]: m }) }),
        apply: applyUpd
      }
      // ── a role that cannot run: banner, switch, journal
      // Phase 1 runs in the page: the banner and the automatic change happen when this tab is open and has the role statuses and the prices.
      // The switch is a preference of the team (localStorage, like the mode and the priority).
      const replNow = Date.now()
      const pricesSettled = (typeof kbPrices !== 'undefined' && kbPrices !== null && (kbPrices.status === 'ok' || kbPrices.status === 'failed'))
      const canAuto = (rootId !== 'workspace' && prefsMode !== 'auto')
      const autoOn = (prefs !== null && prefs !== undefined && prefs.autoReplace === true && canAuto === true)
      const failedRows = updRows.filter((u) => u.failed === true)
      const decideOf = (u) => kbReplaceDecide({ rootId: rootId, cause: u.cause, held: (replHold[u.id] === kbReplacePair(u.provider, u.model)), suggestion: u.found, log: replLog, id: u.id, now: replNow })
      const autoTodo = (autoOn === true && pricesSettled === true && detailPath !== null) ? failedRows.filter((u) => u.local !== true && decideOf(u).auto === true).map((u) => ({ u: u, m: u.found.model })) : []
      const autoSigRef = React.useRef('')
      React.useEffect(() => {
        if (autoTodo.length === 0) { autoSigRef.current = ''; return undefined }
        const sig = kbReplaceSig(autoTodo.map((x) => ({ id: x.u.id, provider: x.u.provider, model: x.u.model })))
        if (autoSigRef.current === sig) return undefined
        autoSigRef.current = sig
        writeReplacements(autoTodo, 'auto')
        return undefined
      })
      // Undo one or several changes: the old model and its fallback go back in one save; the role is not replaced again for that failure.
      const undoReplace = (ns) => {
        const charge = {}
        const holds = {}
        let nextLog = replLog
        for (const n of ns) {
          const ent = replLog.find((x) => x.n === n)
          if (ent === undefined) continue
          const res = kbReplaceUndo(nextLog, n, replCurrent[ent.id])
          nextLog = res.log
          if (res.restore === null) continue
          setRolePref(res.restore.id, { model: res.restore.model, provider: res.restore.provider, fallback: res.restore.fallback })
          charge[res.restore.id] = { provider: res.restore.provider, model: res.restore.model, fallback: res.restore.fallback }
          holds[res.restore.id] = kbReplacePair(res.restore.provider, res.restore.model)
        }
        setPrefsRaw((old) => { const base = (old !== null && old !== undefined) ? old : {}; const next = Object.assign({}, base, { replaceLog: nextLog, replaceHold: Object.assign({}, (base.replaceHold !== null && typeof base.replaceHold === 'object') ? base.replaceHold : {}, holds) }); kbmPrefsSet(prefKey, next); return next })
        if (Object.keys(charge).length > 0 && detailPath !== null) saveRoles(charge)
      }
      const replDismissed = (prefs !== null && prefs !== undefined && typeof prefs.replaceDismissed === 'string') ? prefs.replaceDismissed : ''
      const replMovedAfter = (prefs !== null && prefs !== undefined && typeof prefs.replaceMovedAfter === 'number') ? prefs.replaceMovedAfter : 0
      const replBannerRaw = kbReplaceBanner({ failed: failedRows.map((u) => ({ id: u.id, name: u.name, provider: u.provider, model: u.model, why: (autoOn === true ? decideOf(u).why : '') })), dismissed: replDismissed, active: replActive, movedAfter: replMovedAfter, now: replNow })
      const replModels = (l) => l.map((e) => e.to.model + ' on ' + e.to.provider).filter((x, i, arr) => arr.indexOf(x) === i)
      const repView = {
        canAuto: canAuto, on: autoOn,
        hint: (rootId === 'workspace') ? 'This team lives in the project folder: it gets a proposal, never a change by itself.' : ((prefsMode === 'auto') ? 'Not needed: every role is on Automatic and already picks a working model each run.' : ((prefsMode === 'per-role') ? 'Applies to the roles you set by hand. Roles on Automatic already pick a working model each run.' : '')),
        toggle: () => setPrefs({ autoReplace: autoOn !== true }),
        history: replActive.map((e) => ({ n: e.n, name: e.name, to: e.to.model, route: e.to.provider, by: e.by, when: new Date(e.at).toLocaleString([], { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }), undo: () => undoReplace([e.n]) })),
        banner: (replBannerRaw === null) ? null : (replBannerRaw.kind === 'fail')
          ? { kind: 'fail', count: replBannerRaw.failed.length, roles: replBannerRaw.failed.map((f) => f.name), model: replBannerRaw.failed.map((f) => f.model).filter((x, i, arr) => arr.indexOf(x) === i).join(', '), provider: replBannerRaw.failed.map((f) => f.provider).filter((x, i, arr) => arr.indexOf(x) === i).join(', '), tries: (failedRows.find((u) => typeof u.attempts === 'number' && u.attempts > 1) !== undefined), reasons: replBannerRaw.reasons.map((w) => KB_REPLACE_WHY[w]), offerAuto: (autoOn !== true && canAuto === true), turnOn: () => setPrefs({ autoReplace: true }), review: updView.toggle, dismiss: () => setPrefs({ replaceDismissed: replBannerRaw.sig }) }
          : { kind: 'moved', count: replBannerRaw.entries.length, roles: replBannerRaw.entries.map((e) => e.name), models: replModels(replBannerRaw.entries), auto: replBannerRaw.auto, undo: () => undoReplace(replBannerRaw.entries.map((e) => e.n)), dismiss: () => setPrefs({ replaceMovedAfter: replNow }) },
        failedCount: failedRows.length
      }
      const mmStats = (() => {
        if (rvm.length === 0) return []
        const n = { plan: 0, kybernos: 0, key: 0, local: 0, none: 0 }
        for (const x of rvm) n[x.routeKind] += 1
        const out = []
        if (n.plan > 0) out.push({ text: n.plan + ' of ' + rvm.length + (rvm.length === 1 ? ' role' : ' roles') + ' on your plans' })
        if (n.kybernos > 0) out.push({ text: n.kybernos + ' on Kybernos' })
        if (n.key > 0) out.push({ text: n.key + ' on your own keys' })
        if (n.local > 0) out.push({ text: n.local + ' local' })
        return out
      })()
      const gearTitle = 'Model management · ' + (prefsMode === 'auto' ? 'AI Routing' : (prefsMode === 'per-role' ? 'Per role' : 'Manual')) + ' · ' + (prefsPriority === 'cost' ? 'Cost' : (prefsPriority === 'quality' ? 'Quality' : 'Balanced')) + (updRows.length > 0 ? ' · ' + (updRows.length === 1 ? '1 role cannot reach its model' : updRows.length + ' roles cannot reach their model') : '')
      const gridStyle = 'grid-template-columns: minmax(0, 1fr);'
      const modes = [['manual', 'Manual'], ['auto', 'AI Routing'], ['per-role', 'Per role']].map(([k, label]) => ({
        label: label,
        pressed: String(prefsMode === k),
        pick: () => setPrefs({ mode: k })
      }))
      const modeSummary = (prefsMode === 'auto')
        ? 'AI Routing picks the model of each role from its prompt and its task when the Team Lead starts it, then the next ones if that model fails. Its picker shows the 2 models it recommends. Needs the Auto plugin; a team of the project folder runs on the models written for its roles.'
        : ((prefsMode === 'per-role')
          ? 'Each role is manual, or handed to AI Routing with the toggle on the role: the model of that role is then picked when the Team Lead starts it. Needs the Auto plugin.'
          : 'You choose the primary and fallback model for each role.')
      const priorities = [['cost', 'Cost'], ['balanced', 'Balanced'], ['quality', 'Quality']].map(([k, label]) => ({
        label: label,
        pressed: String(prefsPriority === k),
        pick: () => setPrefs({ priority: k })
      }))
      const faceModes = [['group', 'Group + crop'], ['each', 'Per portrait']].map(([k, label]) => ({
        label: label,
        pressed: String(prefsFaceMode === k),
        pick: () => setPrefs({ faceMode: k })
      }))
      // ── modal de voix custom : l'état réel rendu comme la maquette
      const vmRoleName = (() => {
        if (vm === null) return ''
        const idx = roleList.findIndex((r) => String(r.id) === String(vm.role))
        return (idx < 0) ? String(vm.role) : nameOf(roleList[idx])
      })()
      const vmStepVue = (key, title, desc) => {
        const st = (vm !== null && vm[key] !== null && vm[key] !== undefined) ? vm[key] : { mode: 'record', status: 'idle', label: '' }
        const mode = (st.mode === 'upload') ? 'upload' : 'record'
        return {
          title: title, desc: desc,
          modes: [
            { label: 'Record', d: KBM_I.mic, pressed: String(mode === 'record'), style: kbmSeg(mode === 'record'),
              pick: () => vmSetStep(key, { mode: 'record', status: 'idle', label: '', t0: null, dataUrl: null, bytes: null, sec: null }) },
            { label: 'Upload file', d: 'M12 16V4M7 9l5-5 5 5M4 20h16', pressed: String(mode === 'upload'), style: kbmSeg(mode === 'upload'),
              pick: () => vmSetStep(key, { mode: 'upload', status: 'idle', label: '', t0: null, dataUrl: null, bytes: null, sec: null }) }
          ],
          showStart: (mode === 'record' && st.status === 'idle'),
          showUpload: (mode === 'upload' && st.status === 'idle'),
          recording: (st.status === 'recording'),
          done: (st.status === 'done'),
          doneLabel: kbmP(st.label),
          start: () => vmStartRec(key),
          stop: () => vmStopRec(key),
          upload: () => vmUploadClick(key),
          reset: () => vmSetStep(key, { status: 'idle', label: '', t0: null, dataUrl: null, bytes: null, sec: null })
        }
      }
      const vmNom = (vm === null) ? '' : kbmP(vm.name)
      const vmPret = (vm !== null) && vmNom.trim() !== '' && vm.consent.status === 'done' && vm.sample.status === 'done'
      const vmView = (vm === null)
        ? {
            open: false, roleName: '', name: '', steps: [], cannotCreate: true, err: '',
            createStyle: 'background: #D6D6D8; color: #FFFFFF; cursor: not-allowed;',
            onName: () => { /* pas de modal ouvert */ },
            close: () => setVm(null),
            create: () => { /* pas de modal ouvert */ }
          }
        : {
            open: true, roleName: vmRoleName, name: vmNom,
            err: (typeof vm.err === 'string') ? vm.err : '',
            steps: [
              vmStepVue('consent', 'Step 1 · Consent recording', 'The speaker must say “I consent to the creation of this voice”. Legal requirement. The recording itself is not stored — the host keeps a consent timestamp.'),
              vmStepVue('sample', 'Step 2 · Audio sample', 'A clean 10–60 second recording of the voice to clone. Max 10 MiB. Stored on this machine, shared by every member — no synthesis engine yet.')
            ],
            cannotCreate: (vmPret !== true || vm.busy === true),
            createStyle: (vmPret === true && vm.busy !== true)
              ? 'background: #16161A; color: #FFFFFF; cursor: pointer;'
              : 'background: #D6D6D8; color: #FFFFFF; cursor: not-allowed;',
            onName: (e) => setVm((old) => (old === null ? null : Object.assign({}, old, { name: e.target.value }))),
            close: () => setVm(null),
            create: () => vmCreate()
          }
      // The editor of one role (its foldable sections, or the cards of its own page): also drawn alone by the Model and Voice & face pages of the sheet (mockup v9).
      const kbmEditorOfAll = (r) => ((r.expanded) ? h('div', { style: kbmS("display: flex; flex-direction: column; gap: 16px; padding-top: 14px; border-top: 1px solid #F0F0F0;") }, [kbmSec(r, "identity", "Identity", h('div', { style: kbmS("display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 16px; align-items: start;") }, [h('div', { style: kbmS("width: 96px; height: 96px; border-radius: 14px; overflow: hidden; position: relative; background: " + kbmP(r.color) + ";") }, [((r.face.ready) ? h('svg', { width: "100%", height: "100%", viewBox: "0 0 64 64", "aria-hidden": "true" }, [h('rect', { width: "64", height: "64", fill: r.face.bg }), h('path', { d: "M8 64c2-12 12-18 24-18s22 6 24 18z", fill: r.face.shirt }), h('path', { d: "M27 38h10v10H27z", fill: r.face.skin }), h('ellipse', { cx: "32", cy: "28", rx: "11", ry: "13", fill: r.face.skin }), h('path', { d: r.face.hairD, fill: r.face.hair }), h('path', { d: r.face.glassesD, fill: "none", stroke: "#1F2937", strokeWidth: "1.6" })]) : null), ((r.face.empty) ? h('span', { style: kbmS("position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: #FFFFFF; font-weight: 700; font-size: 28px;") }, kbmP(r.initial)) : null), ((r.face.busy) ? h('span', { className: "kbm-busy", style: kbmS("position: absolute; inset: 0; background: rgba(255,255,255,0.7); display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 600; color: #3F3F46;") }, "Generating…") : null)]), h('div', { style: kbmS("display: flex; flex-direction: column; gap: 8px; min-width: 0;") }, [h('label', { htmlFor: (r.personaId), className: "kbm-mono", style: kbmS("font-size: 11px; letter-spacing: 0.08em; color: #9A9A9E;") }, "Persona — describe the face before generating"), h('input', { id: r.personaId, type: "text", value: r.persona, onChange: r.onPersona, style: kbmS("height: 38px; padding: 0 12px; border: 1px solid #E4E4E4; border-radius: 8px; font-size: 14px; font-family: inherit; color: #16161A; background: #FFFFFF;") }), h('div', { style: kbmS("display: flex; align-items: center; gap: 8px; flex-wrap: wrap;") }, [h('button', { type: "button", onClick: r.regen, disabled: r.face.busy, style: kbmS("height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid #16161A; background: #FFFFFF; font-size: 12.5px; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 6px;") }, [h('svg', { width: "13", height: "13", viewBox: "0 0 24 24", fill: "none", stroke: "#DB2777", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, h('path', { d: "M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8z" })), " " + kbmP(r.regenLabel) + " "]), h('span', { style: kbmS("font-size: 12px; color: #9A9A9E;") }, kbmP(r.regenHint))]), kbLookImage({ hint: r.uploadHint, onFile: r.onPortraitFile, hasImage: false, accept: 'image/png,image/jpeg,image/webp,image/gif' })])])), kbmSec(r, "voice", "Voice", h('div', { style: kbmS("display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 16px; align-items: center;") }, [h('span', { className: "kbm-mono", style: kbmS("font-size: 11px; letter-spacing: 0.08em; color: #9A9A9E;") }, "Voice"), h('div', { style: kbmS("display: flex; align-items: center; gap: 8px; flex-wrap: wrap;") }, [h('div', { role: "group", "aria-label": "Voice", style: kbmS("display: flex; gap: 4px; flex-wrap: wrap;") }, kbmList(r.voices).map((vc, idx) => h('button', { key: idx, type: "button", "aria-pressed": vc.pressed, onClick: vc.pick, style: kbmS("height: 30px; padding: 0 11px; border-radius: 999px; cursor: pointer; font-size: 12.5px; display: flex; align-items: center; gap: 6px; " + kbmP(vc.style)) }, [h('svg', { width: "13", height: "13", viewBox: "0 0 24 24", fill: "none", stroke: "#B45309", strokeWidth: "2", strokeLinecap: "round", "aria-hidden": "true" }, h('path', { d: "M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" })), kbmP(vc.name) + " ", ((vc.custom) ? h('span', { className: "kbm-mono", style: kbmS("font-size: 9.5px; padding: 1px 5px; border-radius: 4px; background: #FEF3C7; color: #92400E;") }, "Custom") : null)]))), h('button', { type: "button", onClick: r.preview, style: kbmS("height: 30px; padding: 0 11px; border-radius: 8px; border: 1px solid #E4E4E4; background: #FFFFFF; cursor: pointer; font-size: 12.5px; display: flex; align-items: center; gap: 5px; color: #3F3F46;") }, [h('svg', { width: "12", height: "12", viewBox: "0 0 24 24", fill: "#16A34A", "aria-hidden": "true" }, h('path', { d: "M7 5l12 7-12 7z" })), kbmP(r.previewLabel)]), h('button', { type: "button", onClick: r.openVoice, style: kbmS("height: 30px; padding: 0 11px; border-radius: 8px; border: 1px dashed #C7C7C9; background: #FAFAFA; cursor: pointer; font-size: 12.5px; color: #3F3F46; display: flex; align-items: center; gap: 5px;") }, [h('svg', { width: "13", height: "13", viewBox: "0 0 24 24", fill: "none", stroke: "#DC2626", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, h('path', { d: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3" })), "Custom voice · record or upload"]), h('span', { style: kbmS("font-size: 12px; color: #9A9A9E;") }, "shared by all members · spoken in calls when a voice-cloning service is set in Settings › Audio & Video Calls")])])), kbmSec(r, "calls", "Calls and face", kbmRoleCalls(r)), kbmSec(r, "prompt", kbe("Instructions", "Instructions"), h(KbmPromptEditor, { key: r.promptKey, value: String(r.prompt || ''), onSave: r.setPrompt, storeKey: r.promptKey, roleName: r.name, teamName: r.teamName, teamFile: r.teamFile, local: r.local === true })), kbmSec(r, "req", "Requirements", h('div', { style: kbmS("border: 1px solid #EEEEEE; border-radius: 10px;") }, [h('div', { style: kbmS("display: grid; grid-template-columns: 96px 1fr; align-items: center; gap: 12px; padding: 9px 14px; border-bottom: 1px solid #F3F3F4;") }, [h('span', { className: "kbm-mono", style: kbmS("font-size: 11px; letter-spacing: 0.08em; color: #9A9A9E;") }, "Type"), h('div', { style: kbmS("display: flex; align-items: center; gap: 10px;") }, [h('div', { role: "group", "aria-label": "Model type", style: kbmS("display: flex; gap: 3px;") }, kbmList(r.types).map((t, idx) => h('span', { key: idx, className: "kbm-tip" }, [h('button', { type: "button", "aria-label": t.label, "aria-pressed": t.pressed, onClick: t.pick, style: kbmS("width: 30px; height: 30px; border-radius: 7px; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; " + kbmP(t.style)) }, h('svg', { width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: t.color, strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, h('path', { d: t.d }))), h('span', { className: "kbm-tipbox", role: "tooltip" }, kbmP(t.label))]))), h('span', { style: kbmS("font-size: 13px; font-weight: 500;") }, kbmP(r.typeLabel))])]), h('div', { style: kbmS("display: grid; grid-template-columns: 96px 1fr; align-items: center; gap: 12px; padding: 9px 14px; border-bottom: 1px solid #F3F3F4;") }, [h('span', { className: "kbm-mono", style: kbmS("font-size: 11px; letter-spacing: 0.08em; color: #9A9A9E;") }, "Tier"), h('div', { style: kbmS("display: flex; align-items: center; gap: 12px;") }, [h('div', { role: "group", "aria-label": "Tier", style: kbmS("display: flex; gap: 4px;") }, kbmList(r.needs).map((n, idx) => h('button', { key: idx, type: "button", "aria-pressed": n.pressed, onClick: n.pick, className: "kbm-mono", style: kbmS("height: 28px; padding: 0 11px; border-radius: 999px; cursor: pointer; font-size: 12px; " + kbmP(n.style)) }, kbmP(n.label)))), ((r.showToggle) ? h('span', { style: kbmS("display: flex; align-items: center; gap: 8px; margin-left: auto; font-size: 13px; color: #55555A;") }, [" Kybernos manages this model ", h('button', { type: "button", role: "switch", "aria-checked": r.autoPressed, "aria-label": "Kybernos manages this model", onClick: r.toggleAuto, style: kbmS("width: 36px; height: 22px; border-radius: 999px; border: none; padding: 3px; cursor: pointer; display: flex; align-items: center; " + kbmP(r.trackStyle)) }, h('span', { style: kbmS("width: 16px; height: 16px; border-radius: 50%; background: #FFFFFF; box-shadow: 0 1px 2px rgba(0,0,0,0.25);") }))]) : null)])]), h('div', { style: kbmS("display: grid; grid-template-columns: 96px 1fr; align-items: center; gap: 12px; padding: 9px 14px;") }, [h('span', { className: "kbm-mono", style: kbmS("font-size: 11px; letter-spacing: 0.08em; color: #9A9A9E;") }, "Requires"), h('div', { style: kbmS("display: flex; align-items: center; gap: 14px; flex-wrap: wrap;") }, [kbmList(r.filterGroups).map((g, idx) => h('div', { key: idx, style: kbmS("display: flex; align-items: center; gap: 6px;") }, [h('span', { className: "kbm-mono", style: kbmS("font-size: 10.5px; color: #B0B0B3;") }, kbmP(g.label)), h('div', { role: "group", "aria-label": g.label, style: kbmS("display: flex; gap: 3px;") }, kbmList(g.items).map((f, idx) => h('span', { key: idx, className: "kbm-tip" }, [h('button', { type: "button", "aria-label": f.aria, "aria-pressed": f.pressed, onClick: f.toggle, style: kbmS("width: 28px; height: 28px; border-radius: 7px; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; " + kbmP(f.style)) }, h('svg', { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: f.color, strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", style: kbmS(kbmP(f.iconStyle)) }, h('path', { d: f.d }))), h('span', { className: "kbm-tipbox", role: "tooltip" }, kbmP(f.tip))])))])), h('span', { style: kbmS("font-size: 12px; color: #9A9A9E; margin-left: auto;") }, kbmP(r.filterSummary))])])])), kbmSec(r, "models", "Models", h('div', { style: kbmS("display: flex; flex-direction: column; gap: 10px;") }, [(r.wkCfg && r.wkCfg.available ? h('div', { 'data-kb': 'role-worker-select', style: kbmS("display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;") }, [h('div', { style: kbmS("display: flex; align-items: center; gap: 8px;") }, [h('span', { className: "kbm-mono", style: kbmS("font-size: 10.5px; letter-spacing: 0.08em; color: #9A9A9E;") }, "WORKER"), h('select', { 'aria-label': 'Role worker', value: r.wkCfg.workerId, onChange: (ev) => r.wkCfg.setWorker(ev.target.value), style: kbmS("height: 32px; padding: 0 10px; border: 1px solid #E4E4E4; border-radius: 8px; font-size: 12.5px; font-weight: 600; background: #FFFFFF; color: #16161A;") }, [h('option', { key: 'kybernos', value: 'kybernos' }, 'Kybernos (Built-in)')].concat(r.wkCfg.instances.map((wi) => h('option', { key: wi.id, value: wi.id }, wi.label + ' (External · ' + wi.driverId + ')'))))]), h('span', { style: kbmS("font-size: 11.5px; color: #9A9A9E;") }, r.wkCfg.engine === 'worker' ? "External worker CLI (isolated harness)." : "Kybernos (Built-in) · Skills, Memory & optional delegation to external workers.")]) : null), (r.wkCfg && r.wkCfg.available && r.wkCfg.engine === 'worker' ? h('div', { className: "kbm-mgrid", style: kbmS("display: grid; gap: 12px; align-items: start; " + kbmP(r.listGrid)) }, [h('div', { className: 'kbm-mf' }, [h('div', { className: 'kbm-mf-row' }, [h('span', { className: 'kbm-mono kbm-mf-lab' }, kbe('Model', 'Modèle')), h('select', { className: 'kbm-cb-field', 'aria-label': kbe('Worker model', 'Modèle du worker'), value: r.wkCfg.workerModelId, disabled: r.wkCfg.visModels.length === 0, onChange: (ev) => r.wkCfg.setWorkerModel(ev.target.value), style: kbmS("height: 38px; padding: 0 10px; border: 1px solid #E4E4E4; border-radius: 9px; font-size: 13px; background: #FFFFFF; color: #16161A; width: 100%;") }, (r.wkCfg.visModels.length === 0 ? [h('option', { key: 'native', value: '' }, kbe('Driver native model', 'Modèle natif du pilote'))] : r.wkCfg.visModels.map((wm) => h('option', { key: wm.id, value: wm.id }, (wm.label || wm.id) + ' (' + wm.id + ')')))) ]), h('div', { className: 'kbm-mf-row' }, [h('span', { className: 'kbm-mono kbm-mf-lab' }, kbe('Fallback', 'Secours')), h('input', { type: 'text', placeholder: kbe('Optional Kybernos (Built-in) LLM fallback', 'Modèle de secours Kybernos (intégré), facultatif'), value: r.wkCfg.workerFallback, onChange: (ev) => r.wkCfg.setWorkerFallback(ev.target.value), style: kbmS("height: 38px; padding: 0 10px; border: 1px solid #E4E4E4; border-radius: 9px; font-size: 13px; background: #FFFFFF; color: #16161A; width: 100%;") }) ])]), (r.panelVariant && r.wkCfg.chosenInst !== null ? h('aside', { 'aria-label': 'Selected worker details', style: kbmS("border: 1px solid #E4E4E4; border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 8px; background: #FFFFFF;") }, [h('span', { className: 'kbm-mono', style: kbmS("font-size: 10.5px; letter-spacing: 0.08em; color: #2563EB;") }, 'SELECTED EXTERNAL WORKER'), h('span', { className: 'kbm-mono', style: kbmS("font-size: 15px; font-weight: 600;") }, r.wkCfg.chosenInst.label), h('span', { style: kbmS("font-size: 12px; color: #77777B;") }, r.wkCfg.chosenInst.driverId + (r.wkCfg.workerModelId ? ' · ' + r.wkCfg.workerModelId : ' · driver native')), h('p', { style: kbmS("margin: 0; font-size: 12px; color: #55555A;") }, 'Runs directly in the shared workspace/worktree using this configured external worker instance.')]) : null)]) : h(React.Fragment, null, [h('div', { style: kbmS("display: flex; align-items: center; justify-content: space-between;") }, [h('span', { className: "kbm-mono", style: kbmS("font-size: 11px; letter-spacing: 0.08em; color: #9A9A9E;") }, kbmP(r.listLabel)), h('span', { style: kbmS("font-size: 12px; color: #9A9A9E;") }, kbmP(r.listHint))]), h('div', { className: "kbm-mgrid", style: kbmS("display: grid; gap: 12px; align-items: start; " + kbmP(r.listGrid)) }, [h('div', { style: kbmS("display: flex; flex-direction: column; gap: 8px;") }, [kbmRoleFields(r.mf), (r.wkCfg && r.wkCfg.available && r.wkCfg.instances.length > 0 ? h('div', { 'data-kb': 'role-delegate-workers', style: kbmS("display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding-top: 8px; border-top: 1px solid #F0F0F0;") }, [h('span', { className: 'kbm-mono', style: kbmS("font-size: 10.5px; color: #9A9A9E;") }, 'CAN DELEGATE TO:'), r.wkCfg.instances.map((wi) => { const on = r.wkCfg.delegateWorkers.indexOf(wi.id) >= 0; return h('button', { key: wi.id, type: 'button', 'aria-pressed': String(on), onClick: () => r.wkCfg.toggleDelegate(wi.id), style: kbmS("height: 26px; padding: 0 9px; border-radius: 999px; font-size: 11.5px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; border: 1px solid " + (on ? "#2563EB" : "#E4E4E4") + "; background: " + (on ? "#EFF6FF" : "#FFFFFF") + "; color: #16161A;") }, [h('span', { style: { width: '7px', height: '7px', borderRadius: '50%', background: wi.accent || '#3b82f6' } }), wi.label]) })]) : null)]), ((r.panelVariant) ? h('aside', { "aria-label": "Selected model details", style: kbmS("border: 1px solid #E4E4E4; border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 12px; background: #FFFFFF;") }, [h('div', { style: kbmS("display: flex; flex-direction: column; gap: 4px;") }, [h('span', { className: "kbm-mono", style: kbmS("font-size: 10.5px; letter-spacing: 0.08em; color: " + kbmP(r.panelTagColor) + ";") }, kbmP(r.panelTag)), h('span', { className: "kbm-mono", style: kbmS("font-size: 15px; font-weight: 600;") }, kbmP(r.panel.id)), h('div', { style: kbmS("display: flex; align-items: center; gap: 8px; flex-wrap: wrap;") }, [h('span', { style: kbmS("font-size: 12px; color: #77777B;") }, kbmP(r.panel.provider) + (kbmP(r.panel.priceLabel) !== "" ? " · " + kbmP(r.panel.priceLabel) : "") + " · " + kbmP(r.panel.latencyLabel)), h('span', { className: "kbm-mono", style: kbmS("display: inline-flex; align-items: center; gap: 5px; padding: 1px 7px; border-radius: 999px; font-size: 10.5px; border: 1px solid " + kbmP(r.panel.hBorder) + "; background: " + kbmP(r.panel.hBg) + "; color: " + kbmP(r.panel.hColor) + ";") }, [h('span', { style: kbmS("width: 6px; height: 6px; border-radius: 50%; background: " + kbmP(r.panel.hColor) + ";") }), kbmP(r.panel.hLabel)])])]), h('div', { style: kbmS("display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 12px; padding-top: 10px; border-top: 1px solid #F0F0F0;") }, [kbmList(r.panel.inIcons).map((c, idx) => h('span', { key: idx, style: kbmS("display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border-radius: 999px; background: " + kbmP(c.tint) + ";") }, [h('svg', { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: c.c, strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, h('path', { d: c.d })), kbmP(c.label)])), h('span', { style: kbmS("color: #B0B0B3;") }, "→"), kbmList(r.panel.outIcons).map((c, idx) => h('span', { key: idx, style: kbmS("display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border-radius: 999px; background: " + kbmP(c.tint) + ";") }, [h('svg', { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: c.c, strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, h('path', { d: c.d })), kbmP(c.label)]))]), h('div', { style: kbmS("display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px 8px; font-size: 12px;") }, kbmList(r.panel.capRows).map((c, idx) => h('span', { key: idx, style: kbmS("display: inline-flex; align-items: center; gap: 5px; " + kbmP(c.style)) }, [h('svg', { width: "13", height: "13", viewBox: "0 0 24 24", fill: "none", stroke: c.c, strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, h('path', { d: c.d })), kbmP(c.label)]))), ((r.panel.hasBench) ? h('div', { style: kbmS("display: flex; flex-direction: column; gap: 8px; padding-top: 10px; border-top: 1px solid #F0F0F0;") }, [h('div', { style: kbmS("background: #1F1F22; color: #F4F4F5; border-radius: 8px; padding: 10px 12px;") }, [h('div', { style: kbmS("display: flex; align-items: baseline; gap: 6px;") }, [h('span', { style: kbmS("font-size: 12px; font-weight: 600; flex-grow: 1;") }, "Artificial Analysis"), h('span', { style: kbmS("font-size: 18px; font-weight: 700;") }, kbmP(r.panel.aaScore))]), h('div', { style: kbmS("display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2px 10px; margin-top: 6px; font-size: 11px;") }, kbmList(r.panel.aaRows).map((b, idx) => h('div', { key: idx, style: kbmS("display: flex; justify-content: space-between; gap: 4px;") }, [h('span', { style: kbmS("color: #A1A1AA; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;") }, kbmP(b.k)), h('span', null, kbmP(b.v))])))]), h('div', { style: kbmS("background: #1F1F22; color: #F4F4F5; border-radius: 8px; padding: 10px 12px;") }, [h('div', { style: kbmS("display: flex; align-items: baseline; gap: 6px;") }, [h('span', { style: kbmS("font-size: 12px; font-weight: 600; flex-grow: 1;") }, ["BenchLM ", h('span', { style: kbmS("font-size: 10px; font-weight: 400; color: #A1A1AA;") }, "provisional")]), h('span', { style: kbmS("font-size: 18px; font-weight: 700;") }, kbmP(r.panel.blScore))]), h('div', { style: kbmS("display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2px 10px; margin-top: 6px; font-size: 11px;") }, kbmList(r.panel.blRows).map((b, idx) => h('div', { key: idx, style: kbmS("display: flex; justify-content: space-between; gap: 4px;") }, [h('span', { style: kbmS("color: #A1A1AA;") }, kbmP(b.k)), h('span', null, kbmP(b.v))])))]), h('span', { style: kbmS("font-size: 11px; line-height: 1.45; color: #77777B;") }, kbmP(r.panel.benchFoot))]) : null), ((r.panel.noBench && kbmP(r.panel.note) !== '') ? h('p', { style: kbmS("margin: 0; padding: 10px; border-radius: 8px; background: #FAFAFA; font-size: 12px; line-height: 1.5; color: #55555A;") }, kbmP(r.panel.note)) : null)]) : null)])]))])), ((r.isAuto) ? h('div', { style: kbmS("display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 10px; background: #F7F7F8; border: 1px solid #EEEEEE; font-size: 13px;") }, [h('span', { className: "kbm-mono", style: kbmS("font-size: 11px; letter-spacing: 0.08em; color: #9A9A9E;") }, "Decision"), h('span', { className: "kbm-mono", style: kbmS("font-weight: 600;") }, kbmP(r.pickName)), h('span', { style: kbmS("color: #6B7280;") }, kbmP(r.pickReasonShort)), h('span', { style: kbmS("margin-left: auto; font-size: 12px; color: #9A9A9E;") }, kbmP(r.skipped))]) : null), ((r.showDownWarning) ? h('div', { role: "alert", style: kbmS("display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 10px; background: #FEF2F2; border: 1px solid #FBD5D5; font-size: 13px; color: #9B1C1C;") }, [h('span', { style: kbmS("flex-grow: 1;") }, kbmP(r.downText)), h('button', { type: "button", onClick: r.enableAuto, style: kbmS("height: 28px; padding: 0 10px; border-radius: 7px; border: 1px solid #9B1C1C; background: #FFFFFF; color: #9B1C1C; font-size: 12px; font-weight: 600; cursor: pointer;") }, "Let Kybernos manage")]) : null)]) : null)
      // A member's Voice tab is the voice grid of the sheet (mockup v9); its other tabs keep their sections.
      const kbmEditorOf = (r) => (r.expanded === true && r.pageSection === 'voice' ? kbmVoiceGrid(Math.max(0, rvm.findIndex((x) => x.id === r.id)), false) : kbmEditorOfAll(r))
      // The custom-voice dialog (consent, then a sample), also opened from the Voice & face page.
      const kbmVmDialog = () => ((vmView.open) ? h('div', { style: kbmS("position: fixed; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center; background: rgba(22,22,26,0.32);") }, h('div', { role: "dialog", "aria-modal": "true", "aria-labelledby": "vm-title", style: kbmS("position: relative; top: 0; left: 0; transform: none; width: 560px; max-height: 88vh; overflow: auto; background: #FFFFFF; border-radius: 16px; box-shadow: 0 24px 64px rgba(0,0,0,0.25); padding: 24px; display: flex; flex-direction: column; gap: 16px;") }, [h('div', { style: kbmS("display: flex; align-items: flex-start; gap: 12px;") }, [h('div', { style: kbmS("flex-grow: 1; display: flex; flex-direction: column; gap: 6px;") }, [h('h2', { id: "vm-title", style: kbmS("margin: 0; font-size: 20px; font-weight: 700;") }, "Create a custom voice"), h('p', { style: kbmS("margin: 0; font-size: 13.5px; line-height: 1.5; color: #6B7280;") }, ["For ", h('b', { style: kbmS("color: #16161A;") }, kbmP(vmView.roleName)), ". Record or upload a consent recording and a sample. The sample is stored on this machine and shared by every member — no synthesis engine yet, so the voice is selectable but not yet spoken."])]), h('button', { type: "button", className: "kbm-ico-btn", "aria-label": "Close", onClick: vmView.close, style: kbmS("width: 32px; height: 32px; border: none; background: transparent; border-radius: 8px; cursor: pointer; color: #77777B; display: flex; align-items: center; justify-content: center; padding: 0;") }, h('svg', { width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", "aria-hidden": "true" }, h('path', { d: "M6 6l12 12M18 6L6 18" })))]), h('div', { style: kbmS("display: flex; flex-direction: column; gap: 6px;") }, [h('label', { htmlFor: "vm-name", className: "kbm-mono", style: kbmS("font-size: 11px; letter-spacing: 0.08em; color: #9A9A9E;") }, "Voice name"), h('input', { id: "vm-name", type: "text", value: vmView.name, onChange: vmView.onName, placeholder: "My custom voice", style: kbmS("height: 40px; padding: 0 12px; border: 1px solid #E4E4E4; border-radius: 9px; font-size: 14px; font-family: inherit; color: #16161A;") })]), kbmList(vmView.steps).map((st, idx) => h('div', { key: idx, style: kbmS("border: 1px solid #EEEEEE; border-radius: 12px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px;") }, [h('div', { style: kbmS("display: flex; flex-direction: column; gap: 3px;") }, [h('span', { style: kbmS("font-size: 14px; font-weight: 600;") }, kbmP(st.title)), h('span', { style: kbmS("font-size: 12.5px; line-height: 1.5; color: #6B7280;") }, kbmP(st.desc))]), h('div', { style: kbmS("display: flex; align-items: center; gap: 10px; flex-wrap: wrap;") }, [h('div', { role: "group", "aria-label": "Input method", style: kbmS("display: flex; gap: 2px; padding: 2px; background: #F3F3F4; border-radius: 8px;") }, kbmList(st.modes).map((md, idx) => h('button', { key: idx, type: "button", "aria-pressed": md.pressed, onClick: md.pick, style: kbmS("height: 28px; padding: 0 11px; border: none; border-radius: 6px; cursor: pointer; font-size: 12.5px; display: flex; align-items: center; gap: 5px; " + kbmP(md.style)) }, [h('svg', { width: "13", height: "13", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, h('path', { d: md.d })), kbmP(md.label)]))), ((st.showStart) ? h('button', { type: "button", onClick: st.start, style: kbmS("height: 34px; padding: 0 14px; border-radius: 9px; border: 1px solid #E4E4E4; background: #FFFFFF; cursor: pointer; font-size: 13px; font-weight: 500; display: flex; align-items: center; gap: 6px;") }, [h('svg', { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "#DC2626", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, h('path', { d: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3" })), "Start recording"]) : null), ((st.showUpload) ? h('button', { type: "button", onClick: st.upload, style: kbmS("height: 34px; padding: 0 14px; border-radius: 9px; border: 1px dashed #C7C7C9; background: #FAFAFA; cursor: pointer; font-size: 13px; color: #3F3F46; display: flex; align-items: center; gap: 6px;") }, [h('svg', { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "#2563EB", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, h('path', { d: "M12 16V4M7 9l5-5 5 5M4 20h16" })), "Choose a file · wav, mp3, m4a"]) : null), ((st.recording) ? [h('span', { style: kbmS("display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: #B91C1C;") }, [h('span', { className: "kbm-busy", style: kbmS("width: 9px; height: 9px; border-radius: 50%; background: #DC2626;") }), "Recording…"]), h('button', { type: "button", onClick: st.stop, style: kbmS("height: 30px; padding: 0 12px; border-radius: 8px; border: none; background: #DC2626; color: #FFFFFF; cursor: pointer; font-size: 12.5px; font-weight: 600;") }, "Stop")] : null), ((st.done) ? [h('span', { style: kbmS("display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border-radius: 999px; background: #F0FDF4; border: 1px solid #BBF7D0; font-size: 12.5px; color: #15803D;") }, [h('svg', { width: "13", height: "13", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.4", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, h('path', { d: "M5 12l5 5L20 7" })), kbmP(st.doneLabel)]), h('button', { type: "button", onClick: st.reset, style: kbmS("height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid #E4E4E4; background: #FFFFFF; cursor: pointer; font-size: 12.5px; color: #55555A;") }, "Redo")] : null)])])), h('div', { style: kbmS("display: flex; justify-content: flex-end; gap: 8px;") }, [((vmView.err !== '') ? h('span', { role: "alert", style: kbmS("flex-grow: 1; font-size: 12.5px; line-height: 1.4; color: #9B1C1C; align-self: center;") }, kbmP(vmView.err)) : null), h('button', { type: "button", onClick: vmView.close, style: kbmS("height: 38px; padding: 0 16px; border-radius: 9px; border: 1px solid #E4E4E4; background: #FFFFFF; cursor: pointer; font-size: 14px;") }, "Cancel"), h('button', { type: "button", disabled: vmView.cannotCreate, onClick: vmView.create, style: kbmS("height: 38px; padding: 0 16px; border-radius: 9px; border: none; font-size: 14px; font-weight: 600; " + kbmP(vmView.createStyle)) }, "Create voice")])])) : null)
      // Team faces, mockup v9 markup (`.c4`, `.opt2`, `.frow`, `.tfaces`): the mode as two option cards, the image model, one card per member, then the generate button.
      const kbmFacesSection = () => h('section', { className: 'c4 kbm-faces', 'data-kb': 'team-faces', 'aria-labelledby': 'faces-title' },
        h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', { id: 'faces-title' }, 'Team faces'), h('p', null, kbmP(group.status))),
          (group.hasFaces ? h('button', { type: 'button', className: 'link', 'data-kb': 'team-faces-recrop', onClick: () => faceGo(true) }, 'Re-crop · free') : null)),
        h('div', { className: 'opt2', role: 'group', 'aria-label': 'Generation mode' }, kbmList(faceModes).map((fm, idx) => h('button', { key: idx, type: 'button', 'aria-pressed': fm.pressed, onClick: fm.pick, className: 'opt' + (fm.pressed === 'true' ? ' on' : ''), 'data-kb': 'team-faces-mode' },
          Icon(idx === 0 ? 'users' : 'user'), h('strong', null, kbmP(fm.label)),
          h('span', { className: 'sub' }, idx === 0 ? 'One image call renders the team scene, then each portrait is cropped locally: free and repeatable. 9 faces max per sheet; beyond that roles keep their initials.' : 'One call per role, on click. Sharper faces, cost grows with headcount.')))),
        h('div', { className: 'frow', style: { marginTop: '12px' } }, h('span', { className: 'fl' }, 'Image model'),
          h('select', { className: 'field', style: { maxWidth: '320px' }, 'data-kb': 'team-faces-model', 'aria-label': 'Image model', value: imageModelId, onChange: (e) => setPrefs({ imageModel: e.target.value }) },
            (imgRowsAll.length === 0 ? [h('option', { key: '', value: '' }, 'No image model on this host')] : imgRowsAll.map((m) => h('option', { key: m.id, value: m.id, disabled: m.health === 'down' }, m.id + ' · ' + m.provider + (m.health === 'down' ? ' (down)' : '')))))),
        ((panelVariant && faceNote.note !== '') ? h('p', { className: 'fine' }, kbmP(faceNote.id) + ' · ' + kbmP(faceNote.note)) : null),
        h('div', { className: 'tfaces' }, rvm.slice(0, 9).map((r) => h(prefsFaceMode === 'each' ? 'button' : 'div', Object.assign({ key: r.id, className: 'tface', 'data-kb': 'team-face', 'data-member': r.id }, prefsFaceMode === 'each' ? { type: 'button', onClick: r.regen, title: r.regenLabel } : {}),
          h('span', { style: { position: 'relative', display: 'inline-grid' } }, (r.face.avatarUrl !== '' ? h('img', { className: 'rpic', alt: '', src: r.face.avatarUrl }) : h('span', { className: 'rpic', 'aria-hidden': 'true' }, r.initial)), (r.face.busy === true || group.busy ? h('span', { className: 'kb9v-busy' }, '…') : null)),
          h('strong', null, r.name), (kbmP(r.persona) !== '' ? h('span', { className: 'sub' }, kbmP(r.persona)) : null)))),
        h('div', { className: 'row', style: { marginTop: '12px' } },
          h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-primary', 'data-kb': 'team-faces-generate', disabled: group.busy, onClick: group.generate }, Icon('sparkles', 14), ' ' + kbmP(group.cta) + (kbmP(group.est) !== '' ? ' · ' + kbmP(group.est) : '')),
          h('span', { className: 'sub' }, kbmP(group.calls))))
      if (p.part === 'faces') return h('div', { className: 'kbm-root' }, [h('style', { key: 'kbm-css' }, KBM_CSS), kbmFacesSection()])
      if (p.part === 'modelset') return h('div', { className: 'kbm-root' }, [h('style', { key: 'kbm-css' }, KBM_CSS), h(React.Fragment, { key: 'ms' }, kbmModelSettingsPage({ modes: modes, priorities: priorities, summary: modeSummary, stats: mmStats, review: updView, rep: repView })), h(React.Fragment, { key: 'dlg' }, kbmReviewDialog(updView))])
      // The sheet's Model page (mockup v9): one card per member, who runs it and its primary and fallback; « Runs on » and « Can delegate to » are in the model picker.
      if (p.part === 'model') {
        const first = rvm.map((r) => (Array.isArray(r.mf.pool) ? r.mf.pool : []).find((m) => m.id === r.mf.primaryId) || null).find((m) => m !== null) || null
        return h('div', { className: 'kbm-root kb9v-model', 'data-kb': 'agent-model-members' }, [h('style', { key: 'kbm-css' }, KBM_CSS),
          h(React.Fragment, { key: 'head' }, kbV9ModelHead(String(kyber.name || kyber.id || ''), typeof p.onModelSettings === 'function' ? p.onModelSettings : () => null, () => rvm.forEach((r) => { try { r.mf.runCheck() } catch (e) { /* one probe */ } }))),
          h(React.Fragment, { key: 'list' }, rvm.map((r) => h(KbV9MemberModel, { key: r.id, r: r }))),
          h('p', { key: 'foot', className: 'fine' }, h('button', { type: 'button', className: 'link', 'data-kb': 'agent-model-settings-link', onClick: typeof p.onModelSettings === 'function' ? p.onModelSettings : undefined }, kbe('Model settings', 'Réglages des modèles')), ' ', kbe('(icon at the top) · each member says who picks · failed models can be replaced', '(icône en haut) · chaque membre dit qui choisit · les modèles en panne peuvent être remplacés')),
          (first !== null ? h('details', { key: 'det', className: 'kbm-mp-det', 'data-kb': 'agent-model-details' }, h('summary', null, kbe('Details of {m}', 'Détails de {m}').replace('{m}', first.id)), kbmCardBody(first)) : null),
          h(React.Fragment, { key: 'dlg' }, kbmReviewDialog(updView))])
      }
      // The sheet's Instructions page (mockup v9): one member's prompt in the role's own editor (Write, Preview, Try, Versions); a team picks the member.
      if (p.part === 'prompt') {
        const sel = typeof ui.pr === 'string' && rvm.some((r) => r.id === ui.pr) ? ui.pr : (rvm.some((r) => r.id === p.speaker) ? p.speaker : (rvm[0] !== undefined ? rvm[0].id : ''))
        const r = rvm.find((x) => x.id === sel)
        if (r === undefined) return null
        return h('div', { className: 'kbm-root kb9v-prompt', 'data-kb': 'agent-instructions-editor' }, [h('style', { key: 'kbm-css' }, KBM_CSS),
          (rvm.length > 1 ? h('div', { key: 'who', className: 'chips', role: 'group', 'aria-label': kbe('Member', 'Membre'), 'data-kb': 'agent-instructions-who' }, rvm.map((x) => h('button', { key: x.id, type: 'button', className: 'chip' + (x.id === sel ? ' on' : ''), 'aria-pressed': x.id === sel ? 'true' : 'false', onClick: () => setUi((old) => Object.assign({}, old, { pr: x.id })) }, x.name))) : null),
          h(KbmPromptEditor, { key: r.promptKey, value: String(r.prompt || ''), onSave: r.setPrompt, storeKey: r.promptKey, roleName: r.name, teamName: r.teamName, teamFile: r.teamFile, local: r.local === true })])
      }
      // The sheet's Voice & face page (mockup v9): the voice of the member who speaks in calls, drawn by its own role editor.
      // The voice grid of one member (mockup v9): search, languages, one cell per voice. The sheet's Voice & face page and a member's Voice tab.
      const kbmVoiceGrid = (idx, withHead) => {
        const who = rvm[idx]
        if (who === undefined) return null
        const cur = roleStateOf(roleList[idx], idx).voice
        const q = typeof ui.vq === 'string' ? ui.vq.trim().toLowerCase() : ''
        const lang = typeof ui.vlang === 'string' ? ui.vlang : ''
        const langs = Array.from(new Set(voiceList.map((v) => (typeof v.lang === 'string' && v.lang !== '' ? v.lang.slice(0, 2) : '')).filter((x) => x !== ''))).slice(0, 6)
        const langWord = (l) => { try { const d = new Intl.DisplayNames([kbLocaleTag()], { type: 'language' }); const w = d.of(l); return w.charAt(0).toUpperCase() + w.slice(1) } catch (e) { return l } }
        const shown = voiceList.filter((v) => (q === '' || (v.name + ' ' + (v.engineName || '')).toLowerCase().indexOf(q) >= 0) && (lang === '' || v.custom === true || String(v.lang || '').slice(0, 2) === lang)).slice(0, 24)
        const engines = Array.from(new Set(engineVoices.map((v) => v.engineName))).filter((x) => x !== '')
        const card = (v) => h('div', { key: v.id, className: 'vcell' + (v.id === cur ? ' on' : ''), 'data-kb': 'agent-voice-card', 'data-voice': v.id },
          h('button', { type: 'button', className: 'play', 'aria-label': kbe('Listen to {v}', 'Écouter {v}').replace('{v}', v.name), 'data-kb': 'agent-voice-play', disabled: ui.previewing !== null, onClick: () => previewVoice(who.id, v.id) }, Icon(ui.previewing === who.id ? 'activity' : 'play', 13)),
          h('button', { type: 'button', className: 'kb9v-vpick', 'aria-pressed': String(v.id === cur), 'data-kb': 'agent-voice-pick', onClick: () => patchRole(who.id, { voice: v.id }) },
            h('strong', null, v.name, (v.custom === true ? h('span', { className: 'kb9v-yours' }, kbe('yours', 'à toi')) : null)),
            h('span', { className: 'sub kb9v-block' }, [v.lang ? langWord(String(v.lang).slice(0, 2)) : '', v.custom === true ? kbe('custom voice', 'voix personnalisée') : v.engineName].filter((x) => x !== '').join(' · '))),
          (v.id === cur ? Icon('check', 14) : null))
        return h('section', { key: 'voice', className: 'c4', 'data-kb': 'agent-voice-grid' },
            (withHead ? h('div', { className: 'c4h' }, h('span', { className: 'grow' }, h('strong', null, kbe('Voice', 'Voix')))) : null),
            h('div', { className: 'row wrap4', style: { marginBottom: '10px' } },
              h('label', { className: 'kb9v-search' }, Icon('search', 14), h('input', { type: 'search', value: typeof ui.vq === 'string' ? ui.vq : '', placeholder: kbe('Search {n} voices', 'Chercher parmi {n} voix').replace('{n}', String(voiceList.length)), 'aria-label': kbe('Search a voice', 'Chercher une voix'), onChange: (e) => setUi((old) => Object.assign({}, old, { vq: e.target.value })) })),
              kbV9Seg([['', kbe('All', 'Toutes')]].concat(langs.map((l) => [l, langWord(l)])), lang, (v) => setUi((old) => Object.assign({}, old, { vlang: v })), kbe('Language', 'Langue'), 'agent-voice-lang')),
            (shown.length === 0 ? h('p', { className: 'fine' }, voiceList.length === 0 ? kbe('No voice engine answers on this computer yet: Settings › Audio & Video Calls.', 'Aucun moteur de voix ne répond sur cet ordinateur : Réglages › Appels audio et vidéo.') : kbe('No voice matches.', 'Aucune voix ne correspond.')) : h('div', { className: 'vgrid' }, shown.map(card))),
            h('div', { className: 'row wrap4' }, h('span', { className: 'sub' }, engines.length > 0 ? kbe('Voices by {e}.', 'Voix de {e}.').replace('{e}', engines.join(', ')) : ''),
              h('button', { type: 'button', className: 'kbm-lnk link', 'data-kb': 'agent-voice-custom', onClick: who.openVoice }, Icon('mic', 13), ' ', kbe('Create a custom voice', 'Créer une voix personnalisée'))))
      }
      if (p.part === 'vface') {
        const idx = Math.max(0, rvm.findIndex((r) => r.id === p.speaker))
        const who = rvm[idx]
        if (who === undefined) return null
        return h('div', { className: 'kbm-root kb9v-vface', 'data-kb': 'agent-vface-voice', 'data-role': who.id }, [h('style', { key: 'kbm-css' }, KBM_CSS),
          h('input', { key: 'kbm-file', ref: fileRef, type: 'file', accept: 'audio/*', style: { display: 'none' }, onChange: vmOnFile }),
          kbmVoiceGrid(idx, true),
          h(React.Fragment, { key: 'vm' }, kbmVmDialog())])
      }
      return h('div', { className: 'kbm-root' }, [
        h('style', { key: 'kbm-css' }, KBM_CSS),
        // Le seul élément absent de la maquette : le sélecteur de fichier réel
        // (son « Upload file » posait un nom de fichier fictif).
        h('input', {
          key: 'kbm-file', ref: fileRef, type: 'file', accept: 'audio/*',
          style: { display: 'none' }, onChange: vmOnFile
        }),
        [h('div', { style: kbmS("display: grid; gap: 24px; align-items: start; " + kbmP(gridStyle)) }, h('div', { className: "kbm-col", style: kbmS("display: flex; flex-direction: column; gap: 18px; min-width: 0;") }, [(p.part === 'members' ? null : kbmFacesSection()), (rolePageOn ? null : kbmFailBanner(repView)), (rolePageOn ? null : kbmMembersHead({ tb: tbState, onUpdate: tbUpdate, sortOptions: tbSortOptions, facets: tbFacets, onAdd: addRole, headAdd: (p.addRef !== null && p.addRef !== undefined), onChoose: p.onModelSettings, noModel: kbmList(shownRoles).filter((r) => r.tip.primary === '' && r.isAuto !== true), trailing: (typeof p.onModelSettings === 'function' ? null : h(KbmGear, { label: "Model management", title: gearTitle, attention: (updRows.length > 0 || repView.failedCount > 0) }, kbmMmPanel({ modes: modes, priorities: priorities, summary: modeSummary, stats: mmStats, review: updView, rep: repView }))) })), h('div', { className: (rolePageOn ? "kbm-members kbm-v-page" : (memberView === 'list' ? "kbm-members kbm-v-list" : "rgrid kbm-members kbm-v-cards")) }, kbmList(rolePageOn ? kbmList(shownRoles).filter((x) => x.expanded === true) : pageRoles).map((r, idx) => kbmRoleItem(r, rolePageOn ? 'page' : memberView, kbmEditorOf(r))).concat((memberView === 'list' || rolePageOn) ? [] : [h('button', { type: 'button', key: 'kb8-radd', className: 'rcard add', 'data-kb': 'role-add-card', onClick: addRole }, Icon('plus', 15), h('span', null, kbe('Add a member', 'Ajouter un membre')))])), (rolePageOn ? null : h(KbPager, { page: memberPage, setPage: (n) => setUi((old) => Object.assign({}, old, { page: n })), pages: memberPages }))])), kbmReviewDialog(updView), kbmVmDialog()]
      ])
    }
    const ManifestView = (props) => {
      const team = (props !== null && props !== undefined) ? props.team : null
      // The hooks come before the early return: a team that appears after the first render keeps the same hooks (React error #310).
      const openPair = React.useState({ mission: true, crew: true, skills: true, workflow: true, provenance: false })
      const open = openPair[0]
      const setOpen = openPair[1]
      const openRolesPair = React.useState({})
      const openRoles = openRolesPair[0]
      const setOpenRoles = openRolesPair[1]
      const queryPair = React.useState({})
      const draftQuery = queryPair[0]
      const setDraftQuery = queryPair[1]
      React.useEffect(() => { try { if (typeof kbPricesLoad === 'function') kbPricesLoad() } catch (e) { /* tarifs optionnels */ } try { if (typeof document !== 'undefined' && typeof kbAaLoad === 'function') kbAaLoad() } catch (e2) { /* AA optionnel */ } return undefined }, [])
      if (team === null) return null
      const editable = props.editable === true
      const rolesDraft = editable === true && props.rolesDraft !== null && props.rolesDraft !== undefined && typeof props.rolesDraft === 'object' ? props.rolesDraft : null
      const setRolesDraft = typeof props.setRolesDraft === 'function' ? props.setRolesDraft : null
      const catalog = (props.catalog !== null && props.catalog !== undefined && typeof props.catalog === 'object') ? props.catalog : null
      const crewState = props.crewState !== null && props.crewState !== undefined ? props.crewState : null
      const onSaveCrew = typeof props.onSaveCrew === 'function' ? props.onSaveCrew : null
      const dirtyCount = typeof props.dirtyCount === 'number' ? props.dirtyCount : 0
      // Ce que la carte de rôle reçoit de l'onglet : l'avatar du membre (le
      // portrait généré), le persona éditable et la régénération d'UN portrait.
      const rootIdMv = (typeof props.rootId === 'string') ? props.rootId : ''
      const membresMv = (props.membresUi !== null && props.membresUi !== undefined && typeof props.membresUi === 'object') ? props.membresUi : {}
      const avatarRevMv = props.avatarRev
      const portraitBusy = (typeof props.portraitBusy === 'string') ? props.portraitBusy : ''
      const onPortrait = (typeof props.onPortrait === 'function') ? props.onPortrait : null
      const onLook = (typeof props.onLook === 'function') ? props.onLook : null
      const lookDeMv = (typeof props.lookDe === 'function') ? props.lookDe : ((id, rang) => kbLookDeRole(id, rang))
      const imgModelMv = (typeof props.imgModel === 'string' && props.imgModel.length > 0) ? props.imgModel : null
      const roles = Array.isArray(team.roles) ? team.roles : []
      const stages = Array.isArray(team.stages) ? team.stages : []
      const skills = Array.isArray(team.skillsDeclared) ? team.skillsDeclared : (Array.isArray(team.skills) ? team.skills : [])
      const card ={ background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '16px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }
      const selStyle = { height: '38px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '10px', background: 'var(--dsw-alias-bg-layer-1)', padding: '0 10px', fontSize: '13px', color: 'var(--dsw-alias-label-primary)', outline: 'none', minWidth: 0, flex: 1, fontFamily: 'inherit' }
      const labStyle = { display: 'flex', flexDirection: 'column', gap: '4px', flex: 1, minWidth: '140px' }
      const labTxt = { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' }
      const patchDraft = (r, patch) => {
        if (setRolesDraft === null) return
        const base = rolesDraft !== null && rolesDraft[r.id] !== undefined
          ? rolesDraft[r.id]
          : { provider: r.provider || '', model: r.model || '', fallback: (typeof r.fallback === 'string' ? r.fallback : ''), prompt: r.prompt || '' }
        setRolesDraft(Object.assign({}, rolesDraft, { [r.id]: Object.assign({}, base, patch) }))
      }
      const providerNames = catalog !== null ? Object.keys(catalog).sort() : []
      const crewRows = roles.map((r, roleIdx) => {
        const d = rolesDraft !== null && rolesDraft[r.id] !== undefined ? rolesDraft[r.id] : null
        const prov = d !== null ? d.provider : (r.provider || '')
        const mod = d !== null ? d.model : (r.model || '')
        const fb = d !== null ? String(d.fallback === undefined || d.fallback === null ? '' : d.fallback) : (typeof r.fallback === 'string' ? r.fallback : '')
        const pr = d !== null ? String(d.prompt === undefined || d.prompt === null ? '' : d.prompt) : (r.prompt || '')
        const changed = d !== null && (prov !== (r.provider || '') || mod !== (r.model || '') || fb !== (typeof r.fallback === 'string' ? r.fallback : '') || pr !== (r.prompt || ''))
        const provModels = catalog !== null && Array.isArray(catalog[prov]) ? catalog[prov] : null
        // Cartes de rôle façon maquette « Team members — model management » :
      // initiale colorée, nom capitalisé, tag (kind), méta « provider · modèle »
      // + santé inline + fallback ↩, seconde ligne tier/modality/ctx + pills ;
      // déplié en fond teinté rouge — SYSTEM PROMPT en tête (mono), puis la
      // liste verticale des modèles : radio + badge PRIMARY/FALLBACK, bouton ↩.
      const KB_ROLE_COLORS = ['#A3222F', '#2B5E47', '#5B4494', '#3F6B8A', '#8A4630', '#7A3F7A', '#B3402F', '#0F7B5F', '#8A6A2E']
      const roleColor = KB_ROLE_COLORS[roleIdx % KB_ROLE_COLORS.length]
      const capName = String(r.id).charAt(0).toUpperCase() + String(r.id).slice(1)
      const statusChip = (() => {
        const st = r.status || 'absent'
        const col = st === 'ok' ? 'var(--dsw-alias-state-success-primary)' : (st === 'fail' ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-label-secondary)')
        const bg = st === 'ok' ? 'rgba(34, 139, 75, 0.14)' : (st === 'fail' ? 'rgba(163, 34, 47, 0.14)' : 'rgba(127, 127, 127, 0.14)')
        return h('span', { title: (kbStatusLabel(st) || st) + (r.statusSource ? ' · ' + r.statusSource : ''), style: { display: 'inline-flex', alignItems: 'center', gap: '5px', borderRadius: '999px', padding: '2px 9px', fontSize: '11px', color: col, background: bg, border: '1px solid ' + col, whiteSpace: 'nowrap' } },
          h('span', { style: { width: '7px', height: '7px', borderRadius: '50%', background: col, display: 'inline-block' } }), kbStatusLabel(st) || st)
      })()
      const needBits = []
      if (r.needs && typeof r.needs === 'object') {
        if (r.needs.tier) needBits.push('tier: ' + r.needs.tier)
        if (r.needs.modality) needBits.push(r.needs.modality)
        if (r.needs.context) needBits.push('ctx ' + r.needs.context)
      }
      const fbLine = fb !== '' ? (' ↩ ' + fb) : ' · no fallback'
      const header = h('button', { type: 'button', style: { display: 'flex', alignItems: 'center', gap: '11px', border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, textAlign: 'left', font: 'inherit', color: 'inherit', width: '100%' }, onClick: () => setOpenRoles(Object.assign({}, openRoles, { [r.id]: !openRoles[r.id] })) },
        h('span', { style: { width: '34px', height: '34px', borderRadius: '11px', background: roleColor, color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '15px', fontWeight: 600, flex: '0 0 auto', overflow: 'hidden' } },
          (membresMv[r.id] !== undefined && membresMv[r.id] !== null
            ? h('img', { src: kbMemberAvatarUrl(rootIdMv, team.id, r.id, avatarRevMv), alt: '', onError: (ev) => { try { ev.currentTarget.style.display = 'none' } catch (e) { /* img */ } }, style: { width: '100%', height: '100%', objectFit: 'cover' } })
            : String(r.id).slice(0, 1).toUpperCase())),
        h('span', { style: { display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, gap: '4px' } },
          h('span', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
            h('span', { className: 'kb8-name' }, capName),
            (r.kind ? h('span', { style: { border: '1px solid var(--dsw-alias-border-l1)', color: 'var(--dsw-alias-label-secondary)', borderRadius: '6px', padding: '1px 7px', fontSize: '10px', letterSpacing: '.07em', fontWeight: 600 } }, String(r.kind).toUpperCase()) : null)),
          h('span', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', fontFamily: 'ui-monospace,SFMono-Regular,Menlo,monospace', fontSize: '11.5px', color: 'var(--dsw-alias-label-secondary)' } },
            // No provider and no model: one plain sentence (the role runs on the person's model), not « ? », a status « absent from your settings » and « no fallback ». A long model name or status wraps instead of leaving the card.
            (prov === '' && mod === ''
              ? h('span', { 'data-kb': 'role-model-yours', style: { fontFamily: 'ui-sans-serif,system-ui,-apple-system,sans-serif', fontSize: '12px' } }, kbt('kbui.crew.usesyours'))
              : h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', minWidth: 0, maxWidth: '100%' } }, prov + ' · ' + (mod || '?'), statusChip, fbLine)),
            (changed === true ? h('span', { style: { color: 'var(--dsw-alias-state-error-primary)' } }, '● ' + kbt('kbui.crew.dirty').trim()) : null)),
          h('span', { style: { fontSize: '11.5px', fontStyle: 'italic', color: 'var(--dsw-alias-label-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' } }, '“' + String(lookDeMv(r.id, roleIdx)) + '”'),
          ((needBits.length > 0 || (Array.isArray(r.tools) === true && r.tools.length > 0))
            ? h('span', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
                (Array.isArray(r.tools) === true ? r.tools : []).map((t) => h('span', { key: t, style: { border: '1px solid var(--dsw-alias-state-error-primary)', color: 'var(--dsw-alias-state-error-primary)', borderRadius: '999px', padding: '1px 8px', fontSize: '10.5px' } }, t)),
                (needBits.length > 0 ? h('span', { style: { fontFamily: 'ui-monospace,SFMono-Regular,Menlo,monospace', fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, needBits.join(' · ')) : null))
            : null)),
        h('span', { style: { display: 'flex', transform: openRoles[r.id] ? 'rotate(90deg)' : 'none', transition: 'transform .16s ease', color: 'var(--dsw-alias-label-secondary)' } }, Icon('chevronRight', 14)))
      const expanded = openRoles[r.id] === true
      const q = String(draftQuery[r.id] || '').trim().toLowerCase()
      const flatCatalog = []
      if (catalog !== null) for (const pn of providerNames) for (const mm of catalog[pn]) flatCatalog.push({ provider: pn, id: mm.id, image: mm.image === true, contextWindow: mm.contextWindow })
      const suggestions = q === '' ? [] : flatCatalog.filter((mm) => (mm.id + ' ' + mm.provider).toLowerCase().indexOf(q) >= 0).slice(0, 6)
      const priceTxt = (pn, mid) => {
        const pr = (typeof kbPriceOf === 'function') ? kbPriceOf(pn, mid) : null
        if (pr === null) return null
        const f = (v) => (v === null ? null : (v < 1 ? v.toFixed(2) : v.toFixed(1)))
        const fin = f(pr.in), fout = f(pr.out)
        if (fin === null && fout === null) return null
        return (fin || '—') + ' $ / ' + (fout || '—') + ' $ /Mtok'
      }
      const ctxTxt = (cw) => (typeof cw === 'number' && cw > 0 ? (cw >= 1000 ? Math.round(cw / 1000) + 'k' : String(cw)) + ' ctx' : null)
      const modelRow = (pn, mm) => {
        const isSel = prov === pn && mod === mm.id
        const isFb = fb === mm.id && isSel === false
        const fbDisabled = isSel
        const metricBits = [priceTxt(pn, mm.id), ctxTxt(mm.contextWindow)].filter((x) => x !== null)
        if (mm.image === true) metricBits.push(kbt('kbui.crew.vision'))
        return h('div', { key: pn + '/' + mm.id, style: { display: 'flex', alignItems: 'center', gap: '11px', border: isSel ? '2px solid var(--dsw-alias-state-error-primary)' : (isFb ? '1px dashed var(--dsw-alias-label-secondary)' : '1px solid var(--dsw-alias-border-l1)'), background: 'var(--dsw-alias-bg-layer-1)', borderRadius: '12px', padding: '10px 12px', width: '100%', boxSizing: 'border-box' } },
          h('button', { type: 'button', title: kbt('kbui.crew.pick.primary'), onClick: () => patchDraft(r, { provider: pn, model: mm.id }), style: { display: 'flex', alignItems: 'center', gap: '10px', border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, font: 'inherit', color: 'inherit', flex: 1, minWidth: 0, textAlign: 'left' } },
            h('span', { style: { width: '16px', height: '16px', borderRadius: '50%', border: isSel ? '5px solid var(--dsw-alias-state-error-primary)' : '1.5px solid var(--dsw-alias-label-secondary)', background: 'var(--dsw-alias-bg-layer-1)', flex: '0 0 auto', boxSizing: 'border-box' } }),
            h('span', { style: { display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0 } },
              h('span', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('span', { style: { fontFamily: 'ui-monospace,SFMono-Regular,Menlo,monospace', fontSize: '13px', fontWeight: 700, color: 'var(--dsw-alias-label-primary)', wordBreak: 'break-all' } }, mm.id),
                (isSel === true ? h('span', { style: { background: 'var(--dsw-alias-state-error-primary)', color: '#FFFFFF', borderRadius: '6px', padding: '1px 7px', fontSize: '9.5px', letterSpacing: '.07em', fontWeight: 700 } }, 'Primary') : null),
                (isFb === true ? h('span', { style: { border: '1px solid var(--dsw-alias-label-primary)', color: 'var(--dsw-alias-label-primary)', borderRadius: '6px', padding: '1px 7px', fontSize: '9.5px', letterSpacing: '.07em', fontWeight: 600 } }, 'Fallback') : null)),
              h('span', { style: { fontFamily: 'ui-monospace,SFMono-Regular,Menlo,monospace', fontSize: '11.5px', color: 'var(--dsw-alias-label-secondary)' } }, pn + (metricBits.length > 0 ? ' · ' + metricBits.join(' · ') : '')))),
          h('button', { type: 'button', title: isFb ? kbt('kbui.crew.fb.remove') : kbt('kbui.crew.fb.set'), disabled: fbDisabled, onClick: () => patchDraft(r, isFb ? { fallback: '' } : { fallback: mm.id }), style: { flex: '0 0 auto', width: '34px', height: '34px', borderRadius: '9px', border: isFb ? 'none' : '1px solid var(--dsw-alias-border-l1)', background: isFb ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-bg-layer-1)', color: isFb ? 'var(--dsw-alias-bg-layer-1)' : 'var(--dsw-alias-label-secondary)', cursor: fbDisabled ? 'not-allowed' : 'pointer', font: 'inherit', fontSize: '14px', opacity: fbDisabled ? 0.4 : 1 } }, '↩'))
      }
      const detailsNode = (() => {
        const info = (mod !== '' && typeof kbPriceOf === 'function') ? kbPriceOf(prov, mod) : null
        const aa = (mod !== '' && typeof kbAaOf === 'function') ? kbAaOf(mod) : null
        if ((info === null || info === undefined) && (aa === null || aa === undefined)) return null
        const modPill = (t) => h('span', { key: 'md/' + t, style: { display: 'inline-flex', alignItems: 'center', gap: '5px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '8px', padding: '3px 10px', fontSize: '11.5px', background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)', textTransform: 'capitalize' } }, t)
        const modsLine = (info !== null && info.mods !== null && (info.mods.input !== null || info.mods.output !== null))
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '5px' } },
              h('span', { style: labTxt }, kbt('kbui.crew.mods')),
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
                (info.mods.input || []).map(modPill),
                h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '12px' } }, '→'),
                (info.mods.output || []).map(modPill)))
          : null
        const capDef = [['tool', 'kbui.crew.cap.tool'], ['reasoning', 'kbui.crew.cap.reasoning'], ['attach', 'kbui.crew.cap.attach'], ['structured', 'kbui.crew.cap.structured'], ['temperature', 'kbui.crew.cap.temperature'], ['open', 'kbui.crew.cap.open']]
        const capsList = (info !== null && info.caps !== null && info.caps !== undefined)
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '5px' } },
              h('span', { style: labTxt }, kbt('kbui.crew.caps')),
              h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 14px' } },
                capDef.map((cd) => {
                  const v = info.caps[cd[0]]
                  if (v === null || v === undefined) return null
                  return h('span', { key: cd[0], style: { fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '6px', color: v === true ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)' } },
                    h('span', { style: { width: '5px', height: '5px', borderRadius: '50%', background: v === true ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-border-l1)', display: 'inline-block', flex: '0 0 auto' } }),
                    h('span', { style: v === true ? undefined : { textDecoration: 'line-through', opacity: 0.55 } }, kbt(cd[1])))
                })))
          : null
        const monoBits = []
        if (info !== null) {
          const kbNoCtx = (t) => (typeof t === 'string' ? t.replace(/ ctx$/, '') : t)
          if (info.ctx !== null && info.ctx !== undefined) monoBits.push(kbt('kbui.crew.limits') + kbNoCtx(ctxTxt(info.ctx)))
          if (info.maxOut !== null && info.maxOut !== undefined) monoBits.push(kbt('kbui.crew.limits.out') + kbNoCtx(ctxTxt(info.maxOut)))
          if (info.knowledge !== null && info.knowledge !== undefined) monoBits.push(kbt('kbui.crew.limits.know') + String(info.knowledge).slice(0, 7))
          if (info.released !== null && info.released !== undefined) monoBits.push(kbt('kbui.crew.limits.rel') + String(info.released).slice(0, 7))
        }
        const monoLine = monoBits.length > 0
          ? h('span', { style: { fontFamily: 'ui-monospace,SFMono-Regular,Menlo,monospace', fontSize: '11.5px', color: 'var(--dsw-alias-label-secondary)' } }, monoBits.join(''))
          : null
        const aaCard = (aa !== null && aa !== undefined)
          ? h('div', { style: { background: 'var(--dsw-alias-label-primary, #111)', borderRadius: '12px', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '6px', color: 'var(--dsw-alias-label-primary-inverted, #fff)', minWidth: 0 } },
              h('span', { style: { fontWeight: 700, fontSize: '13.5px' } }, 'Artificial Analysis'),
              (aa.aa !== null && aa.aa !== undefined) ? h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '8px' } },
                h('span', { style: { fontSize: '30px', fontWeight: 800, lineHeight: 1 } }, String(aa.aa)),
                h('span', { style: { fontSize: '12px', opacity: 0.75 } }, 'intelligence')) : null,
              h('div', { style: { display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '12px', opacity: 0.85 } },
                (aa.coding !== null && aa.coding !== undefined) ? h('span', {}, 'coding ' + String(aa.coding)) : null,
                (aa.math !== null && aa.math !== undefined) ? h('span', {}, 'math ' + String(aa.math)) : null,
                (aa.tps !== null && aa.tps !== undefined) ? h('span', {}, String(aa.tps) + kbt('kbui.crew.aa.ttft') + (aa.ttft !== null && aa.ttft !== undefined ? String(aa.ttft) + ' s' : '—')) : null),
              h('span', { style: { fontSize: '10.5px', opacity: 0.6 } }, kbt('kbui.crew.aa.src')))
          : null
        const hasAny = (modsLine !== null) || (capsList !== null) || (monoLine !== null) || (aaCard !== null)
        if (hasAny === false) return null
        return h('div', { style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '13px', padding: '14px 16px', display: 'grid', gridTemplateColumns: aaCard !== null ? 'minmax(0, 2fr) minmax(0, 1fr)' : '1fr', gap: '16px', alignItems: 'start', background: 'var(--dsw-alias-bg-layer-1)' } },
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', minWidth: 0 } },
            h('span', { style: labTxt }, kbt('kbui.crew.details')),
            h('span', { style: { fontFamily: 'ui-monospace,SFMono-Regular,Menlo,monospace', fontSize: '16px', fontWeight: 800, color: 'var(--dsw-alias-label-primary)', wordBreak: 'break-all' } }, mod),
            h('span', { className: 'kb8-sub' }, prov + (info !== null && info.in !== null && info.out !== null ? ' · ' + String(info.in) + ' $ / ' + String(info.out) + ' $ /Mtok' : '')),
            modsLine, capsList, monoLine),
          aaCard)
      })()
      const editor = expanded !== true ? null : h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px', borderTop: '1px solid var(--dsw-alias-border-l1)', paddingTop: '12px' } },
        (catalog === null ? h('span', { className: 'kb8-sub' }, kbt('kbui.crew.nocatalog')) : null),
        h('div', { key: 'portrait', style: { display: 'flex', gap: '14px', alignItems: 'flex-start', flexWrap: 'wrap' } },
          h('span', { style: { flex: '0 0 auto', width: '56px', height: '84px', borderRadius: '10px', overflow: 'hidden', background: 'var(--dsw-alias-bg-layer-2)', border: '1px solid var(--dsw-alias-border-l1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } },
            (membresMv[r.id] !== undefined && membresMv[r.id] !== null
              ? h('img', { src: kbMemberAvatarUrl(rootIdMv, team.id, r.id, avatarRevMv), alt: '', onError: (ev) => { try { ev.currentTarget.style.display = 'none' } catch (e) { /* img */ } }, style: { width: '100%', height: '100%', objectFit: 'cover' } })
              : r.id.slice(0, 2).toUpperCase())),
          h('label', { style: { display: 'flex', flexDirection: 'column', gap: '4px', flex: 1, minWidth: '220px' } },
            h('span', { style: labTxt }, kbt('kbui.portrait.title')),
            h('input', { value: String(lookDeMv(r.id, roleIdx)), onChange: (e) => { if (onLook !== null) onLook(r.id, e.target.value) }, style: { height: '36px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '10px', background: 'var(--dsw-alias-bg-layer-1)', padding: '0 12px', fontSize: '12.5px', color: 'var(--dsw-alias-label-primary)', outline: 'none', width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' } })),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '5px', alignItems: 'flex-start', flex: '0 0 auto' } },
            h('button', { type: 'button', className: 'kb8-chip', disabled: onPortrait === null || portraitBusy !== '', onClick: () => { if (onPortrait !== null) onPortrait(r.id) } }, portraitBusy === String(r.id) ? kbt('kbui.portrait.busy') : kbt('kbui.portrait.regen')),
            h('span', { className: 'kb8-sub', style: { fontSize: '11px' } }, kbt('kbui.portrait.with') + String(imgModelMv !== null ? imgModelMv : '—') + ' · ≈ $0.04' + kbt('kbui.portrait.note')))),
        h('label', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
          h('span', { style: labTxt }, kbt('kbui.crew.prompt.title')),
          h('textarea', { value: pr, onChange: (e) => patchDraft(r, { prompt: e.target.value }), style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '10px', background: 'var(--dsw-alias-bg-layer-1)', padding: '10px 12px', fontSize: '12.5px', lineHeight: '1.55', fontFamily: 'ui-monospace,SFMono-Regular,Menlo,monospace', color: 'var(--dsw-alias-label-primary)', outline: 'none', minHeight: '110px', resize: 'vertical', width: '100%', boxSizing: 'border-box' } })),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)', gap: '16px', alignItems: 'start' } },
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '7px', minWidth: 0 } },
          h('span', { style: labTxt }, kbt('kbui.crew.available')),
          h('input', { value: String(draftQuery[r.id] || ''), onChange: (e) => setDraftQuery(Object.assign({}, draftQuery, { [r.id]: e.target.value })), placeholder: kbt('kbui.crew.search.ph'), style: { height: '36px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '10px', background: 'var(--dsw-alias-bg-layer-1)', padding: '0 12px', fontSize: '13px', color: 'var(--dsw-alias-label-primary)', outline: 'none', width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' } }),
          (suggestions.length > 0 ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
            suggestions.map((mm) => h('button', { type: 'button', key: 'sug/' + mm.provider + '/' + mm.id, onClick: () => { patchDraft(r, { provider: mm.provider, model: mm.id }); setDraftQuery(Object.assign({}, draftQuery, { [r.id]: '' })) }, style: { display: 'flex', alignItems: 'center', gap: '8px', border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-2)', borderRadius: '9px', padding: '6px 10px', cursor: 'pointer', font: 'inherit', color: 'inherit', textAlign: 'left' } },
              h('span', { style: { fontSize: '12.5px', fontWeight: 600 } }, mm.id),
              h('span', { style: { fontSize: '11.5px', color: 'var(--dsw-alias-label-secondary)' } }, mm.provider + (mm.image === true ? ' · ' + kbt('kbui.crew.vision') : '') + (ctxTxt(mm.contextWindow) ? ' · ' + ctxTxt(mm.contextWindow) : '')))) ) : null),
          (q !== '' && suggestions.length === 0 ? h('span', { className: 'kb8-sub' }, kbt('kbui.crew.nosug') ) : null),
          (provModels !== null && provModels.length > 0
            ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, provModels.map((mm) => modelRow(prov, mm)))
            : h('span', { className: 'kb8-sub' }, prov === '' ? kbt('kbui.crew.noprov') : kbt('kbui.crew.nocatalog'))),
          (provModels === null && catalog !== null && prov !== '' ? h('span', { className: 'kb8-sub' }, prov + kbt('kbui.crew.notincatalog')) : null),
          (mod !== '' && provModels !== null && provModels.some((mm) => mm.id === mod) === false ? h('span', { className: 'kb8-sub' }, mod + kbt('kbui.crew.notincatalog')) : null),
          (fb !== '' && provModels !== null && provModels.some((mm) => mm.id === fb) === false && fb !== mod ? h('span', { className: 'kb8-sub' }, kbt('kbui.crew.fb.otherprov') + fb) : null)),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', minWidth: 0 } },
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
            h('span', { style: labTxt }, kbt('kbui.crew.needs')),
            h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
              needBits.map((bit) => h('span', { key: bit, style: { border: '1px solid var(--dsw-alias-border-l1)', color: 'var(--dsw-alias-label-secondary)', borderRadius: '999px', padding: '2px 10px', fontSize: '11px', fontFamily: 'ui-monospace,SFMono-Regular,Menlo,monospace' } }, bit)))),
          h('div', { style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '12px', padding: '12px 13px', display: 'flex', flexDirection: 'column', gap: '7px', background: 'var(--dsw-alias-bg-layer-1)' } },
            h('span', { style: labTxt }, kbt('kbui.crew.fbtitle')),
            (fb !== ''
              ? h('div', { style: { display: 'flex', alignItems: 'center', gap: '9px', flexWrap: 'wrap' } },
                  h('span', { style: { fontFamily: 'ui-monospace,SFMono-Regular,Menlo,monospace', fontSize: '13px', fontWeight: 700, color: 'var(--dsw-alias-label-primary)', wordBreak: 'break-all' } }, fb),
                  h('span', { style: { border: '1px solid var(--dsw-alias-label-primary)', color: 'var(--dsw-alias-label-primary)', borderRadius: '6px', padding: '1px 7px', fontSize: '9.5px', letterSpacing: '.07em', fontWeight: 600 } }, 'Fallback'),
                  h('button', { type: 'button', onClick: () => patchDraft(r, { fallback: '' }), style: { marginLeft: 'auto', border: '1px solid var(--dsw-alias-border-l1)', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', borderRadius: '8px', padding: '3px 10px', cursor: 'pointer', font: 'inherit', fontSize: '12px' } }, kbt('kbui.crew.fb.remove')))
              : h('span', { className: 'kb8-sub' }, kbt('kbui.crew.fbnone'))),
            h('span', { className: 'kb8-sub' }, kbt('kbui.crew.fbnote'))))), detailsNode)
      return h('div', { key: r.id, style: { background: expanded === true ? 'rgba(163, 34, 47, 0.16)' : 'var(--dsw-alias-bg-layer-1)', border: expanded === true ? '1.5px solid var(--dsw-alias-state-error-primary)' : '1px solid var(--dsw-alias-border-l1)', borderRadius: '13px', padding: '12px 13px', display: 'flex', flexDirection: 'column', gap: '10px' } }, header, editor)
      })
      // Barre « Gestion des modèles » : elle DÉCLARE ce que la maquette décrit,
      // et s'arrête où la vérité s'arrête — le routage automatique (filtrer,
      // noter, choisir) n'est pas câblé côté hôte aujourd'hui, donc les deux
      // modes automatiques et la priorité sont visibles mais inertes, et le
      // budget est annoncé « bientôt » comme dans la maquette.
      const mmPill = (actif) => ({ display: 'inline-flex', alignItems: 'center', gap: '7px', height: '28px', padding: '0 11px', borderRadius: '999px', border: '1px solid ' + (actif === true ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-border-l1)'), background: actif === true ? 'color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent)' : 'var(--dsw-alias-bg-layer-1)', color: actif === true ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-label-secondary)', fontSize: '11.5px', fontWeight: actif === true ? 600 : 500, font: 'inherit', cursor: 'default' })
      const mmBar = h('div', { key: 'mm', style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '12px', padding: '12px 13px', display: 'flex', flexDirection: 'column', gap: '9px', background: 'var(--dsw-alias-bg-layer-1)' } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
          h('span', { style: labTxt }, kbt('kbui.mm.title')),
          h('span', { style: mmPill(true) }, kbt('kbui.mm.manual')),
          h('span', { style: mmPill(false) }, kbt('kbui.mm.auto')),
          h('span', { style: mmPill(false) }, kbt('kbui.mm.perrole')),
          h('span', { style: { width: '10px' } }),
          h('span', { style: labTxt }, kbt('kbui.mm.priority')),
          h('span', { style: mmPill(false) }, kbt('kbui.mm.cost')),
          h('span', { style: mmPill(true) }, kbt('kbui.mm.balanced')),
          h('span', { style: mmPill(false) }, kbt('kbui.mm.quality')),
          h('span', { style: { width: '10px' } }),
          h('span', { style: Object.assign({}, mmPill(false), { borderStyle: 'dashed' }) }, kbt('kbui.mm.budget') + ' · ' + kbt('kbui.mm.soon'))),
        h('span', { className: 'kb8-sub' }, kbt('kbui.mm.sub')),
        h('span', { className: 'kb8-sub' }, kbt('kbui.mm.caveat')))
      const crewBody = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
        (editable === true
          ? h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
            h('button', { type: 'button', className: 'kb8-chip', disabled: dirtyCount === 0 || crewState === 'saving', style: dirtyCount === 0 || crewState === 'saving' ? { opacity: .5, cursor: 'default' } : { cursor: 'pointer' }, onClick: () => { if (onSaveCrew !== null) onSaveCrew() } },
              Icon('save', 13), ' ', crewState === 'saving' ? kbt('kbui.crew.saving') : kbt('kbui.crew.save')),
            h('span', { className: 'kb8-sub' }, dirtyCount > 0 ? String(dirtyCount) + kbt('kbui.crew.dirty') : ''),
            (crewState !== null && crewState !== 'saving' && typeof crewState === 'string' && crewState.indexOf('ok') === 0
              ? h('span', { className: 'kb8-sub', style: { color: 'var(--dsw-alias-state-success-primary)' } }, kbt('kbui.crew.saved'))
              : null),
            (crewState !== null && typeof crewState === 'string' && crewState.indexOf('err') === 0
              ? h('span', { className: 'kb8-sub', style: { color: 'var(--dsw-alias-state-error-primary)' } }, kbt('kbui.crew.savefailed') + crewState.slice(3))
              : null))
          : null),
        // The model-management bar is a mockup of pills that do nothing: not shown in the read-only preview of the marketplace.
        (editable === true ? mmBar : null),
        crewRows)
      const section = (key, label, body, extra) => h('div', { style: card },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
          h('span', { style: { flex: 1, minWidth: 0 } },
            h('button', { type: 'button', className: 'kb8-chips', style: { display: 'flex', alignItems: 'center', gap: '9px', border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, color: 'var(--dsw-alias-label-primary)', font: 'inherit' }, onClick: () => setOpen(Object.assign({}, open, { [key]: !open[key] })) },
              h('span', { style: { display: 'flex', transform: open[key] ? 'rotate(90deg)' : 'none', transition: 'transform .16s ease' } }, Icon('chevronRight', 15)),
              h('span', { className: 'kb8-name' }, label))),
          (extra !== undefined && extra !== null ? extra : null)),
        (open[key] ? body : null))
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
        section('mission', kbt('kbui.mission'), h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
          h('span', { className: 'kb8-sub', style: { whiteSpace: 'pre-wrap' } }, team.mission || kbt('kbui.no.mission')),
          (team.topology ? h('span', { className: 'kb8-pills' }, h('span', { className: 'kb8-pill' }, 'topology · ' + team.topology)) : null))),
        section('crew', kbt('kbui.crew.members'), crewBody,
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
            h('span', { className: 'kb8-sub', style: { fontSize: '10.5px' } }, kbt('kbui.crew.members.sub')),
            // Inert while the sheet is read-only (the marketplace preview): shown only where the roles can be edited.
            (editable === true ? h('span', { title: kbt('kbui.crew.addrole.soon'), style: { display: 'inline-flex', alignItems: 'center', gap: '6px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '999px', padding: '4px 12px', fontSize: '12px', color: 'var(--dsw-alias-label-primary)', cursor: 'default', whiteSpace: 'nowrap' } }, '+ ' + kbt('kbui.crew.addrole')) : null))),
        section('skills', kbt('kbui.frag.skills') + skills.length, (skills.length === 0
          ? h('span', { className: 'kb8-sub' }, 'No skill declared — works on the repository the plugin already has.')
          : h('div', { className: 'kb8-pills' }, skills.map((s) => h('span', { className: 'kb8-pill', key: s }, s))))),
        section('workflow', kbt('kbui.frag.workflow') + stages.length + ' stage' + (stages.length === 1 ? '' : 's'), (stages.length === 0
          ? h('span', { className: 'kb8-sub' }, kbt('kbui.no.stage'))
          : h('div', { className: 'kb8-rows' }, stages.map((st, i) => h('div', { className: 'kb8-row', key: st.id, style: { cursor: 'default' } },
            h('span', { className: 'kb8-tile', style: { width: '30px', height: '30px', borderRadius: '10px' } }, String(i + 1)),
            h('span', { style: { display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, gap: '2px' } },
              h('span', { className: 'kb8-name' }, st.id + ' · ' + (Array.isArray(st.roles) ? st.roles.join(' + ') : '')),
              h('span', { className: 'kb8-parent' }, (st.mode || 'once') + (st.cap !== null && st.cap !== undefined ? ' · cap ' + st.cap : '') + (Array.isArray(st.inputs) && st.inputs.length > 0 ? ' · in: ' + st.inputs.join(', ') : ''))),
            (st.gate === true ? h('span', { className: 'kb8-pill', style: { color: 'var(--dsw-alias-state-error-primary)' } }, 'Gate') : null)))))),
        section('provenance', kbt('kbui.provenance'), h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
          [['source', team.source || 'local'], ['spec', team.specVersion || '1'], ['file', team.file || '—']].map((p) => h('div', { key: p[0], style: { display: 'flex', gap: '12px', alignItems: 'baseline' } },
            h('span', { className: 'kb8-parent', style: { minWidth: '64px' } }, p[0]),
            h('span', { className: 'kb8-sub', style: { wordBreak: 'break-all' } }, String(p[1])))))))
    }
    const SkillRunPanel = (p0) => {
      const skill = p0.skill
      const onClose = p0.onClose
      const pctPair = React.useState(0)
      const pct = pctPair[0]
      const setPct = pctPair[1]
      React.useEffect(() => {
        const t = setInterval(() => setPct((n) => {
          if (n >= 100) { clearInterval(t); return 100 }
          return n + 20
        }), 400)
        return () => clearInterval(t)
      }, [])
      const state = pct >= 100 ? 'done' : pct > 0 ? 'running' : 'queued'
      return h('div', { className: 'kba-page', style: { position: 'fixed', inset: 0, background: 'var(--dsw-alias-bg-overlay)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 70 } },
        h('div', { style: { width: '480px', background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '20px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' } },
          h('h2', { className: 'kb8-name' }, kbt('kbui.run.dot') + skill.name),
          h('span', { className: 'kb8-parent' }, kbt('kbui.state') + state),
          h('div', { className: 'kb9-bar' }, h('span', { style: { width: pct + '%' } })),
          (state === 'done' ? h('span', { className: 'kb8-sub' }, '412 runs, 7 failed — done in 1.8s') : null),
          h('button', { type: 'button', className: 'kb8-primary', style: { alignSelf: 'flex-end' }, onClick: onClose }, kbt('kbui.close'))))
    }
    const SkillDrawer = (p0) => {
      const skill = p0.skill
      const onClose = p0.onClose
      return h('div', { className: 'kba-page', style: { position: 'fixed', top: 0, right: 0, bottom: 0, width: '440px', background: 'var(--dsw-alias-bg-layer-1)', borderLeft: '1px solid var(--dsw-alias-border-l1)', padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px', zIndex: 70 } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } }, h('h2', { className: 'kb8-name', style: { flex: 1 } }, skill.name), h('button', { type: 'button', className: 'kb8-chip', onClick: onClose }, kbt('kbui.close'))),
        h('span', { className: 'kb8-parent' }, skill.repo),
        h('span', { className: 'kb8-sub' }, kbt('kbui.overview.tabs')),
        h('span', { className: 'kb8-sub' }, kbt('kbui.status') + skill.status + ' — Risk: ' + skill.risk))
    }
    const SkillsWizard = (p0) => {
      const onClose = p0.onClose
      const stepPair = React.useState(0)
      const step = stepPair[0]
      const setStep = stepPair[1]
      const STEPS = ['Repository URL', 'Access', 'Scan', 'Manifest and risk']
      return h('div', { className: 'kba-page', style: { position: 'fixed', inset: 0, background: 'var(--dsw-alias-bg-overlay)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 70 } },
        h('div', { style: { width: '520px', background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '20px', padding: '22px', display: 'flex', flexDirection: 'column', gap: '14px' } },
          h('h2', { className: 'kb8-name' }, kbt('kbui.add.skill')),
          h('span', { className: 'kb8-parent' }, kbt('kbui.step') + (step + 1) + kbt('kbui.frag.of4') + STEPS[step]),
          (step === 0 ? h('input', { placeholder: 'https://github.com/acme/invoice-chaser', style: { height: '44px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '12px', background: 'var(--dsw-alias-bg-layer-2)', padding: '0 14px', color: 'var(--dsw-alias-label-primary)', fontSize: '14px' } }) : null),
          (step === 3 ? h('span', { className: 'kb8-sub' }, 'Manifest read. 1 tool, no network scope, medium risk.') : null),
          h('div', { style: { display: 'flex', gap: '10px', justifyContent: 'flex-end' } },
            h('button', { type: 'button', className: 'kb8-chip', onClick: onClose }, kbt('kbui.cancel')),
            h('button', { type: 'button', className: 'kb8-primary', onClick: () => (step >= 3 ? onClose() : setStep(step + 1)) }, step >= 3 ? 'Add' : kbt('kbui.next')))))
    }
    const SkillsPage = () => {
      const s = useStore()
      const real = []
      if (s.data !== null && s.data !== undefined) {
        for (const root of s.data.roots || []) for (const k of root.kybers || []) for (const sk of k.skills || []) real.push({ name: typeof sk === 'string' ? sk : (sk.name || sk.id), repo: k.id + '/' + (typeof sk === 'string' ? sk : (sk.id || sk.name)), status: kbt('kbui.operational'), risk: 'Low risk', health: [1, 1, 1, 1], tags: [] })
      }
      const seen = {}
      const list = KB_MOCK_SKILLS.concat(real).filter((x) => { if (seen[x.name] === true) return false; seen[x.name] = true; return true })
      const qPair = React.useState('')
      const q = qPair[0]
      const setQ = qPair[1]
      const chipPair = React.useState('All 19')
      const chip = chipPair[0]
      const setChip = chipPair[1]
      const lastPair = React.useState('never')
      const last = lastPair[0]
      const setLast = lastPair[1]
      const openPair = React.useState(null)
      const open = openPair[0]
      const setOpen = openPair[1]
      const runPair = React.useState(null)
      const run = runPair[0]
      const setRun = runPair[1]
      const CHIPS = ['All 19', 'Operational 13', 'Needs watching 5', 'Private 10', 'Unused 3']
      const chipMatch = (x, c) => c === 'All 19' || (c === 'Operational 13' && x.status === kbt('kbui.operational')) || (c === 'Private 10' && x.tags.indexOf('Private') >= 0) || (c === 'Needs watching 5' && x.status !== kbt('kbui.operational')) || c === 'Unused 3'
      const shown = list.filter((x) => chipMatch(x, chip)).filter((x) => q === '' || (x.name + ' ' + x.repo + ' ' + x.desc).toLowerCase().indexOf(q.toLowerCase()) >= 0)
      const pill = (on) => ({ fontSize: '12px', fontWeight: 600, borderRadius: '999px', padding: '5px 12px', whiteSpace: 'nowrap', background: 'var(--dsw-alias-bg-layer-2)', color: on === 'ok' ? 'var(--dsw-alias-state-success-primary)' : on === 'warn' ? 'var(--dsw-alias-state-warn-primary)' : 'var(--dsw-alias-state-error-primary)' })
      return h('div', { className: 'kb8-page' },
        h('div', { style: { display: 'flex', alignItems: 'flex-end', gap: '16px', flexWrap: 'wrap' } },
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, minWidth: 0 } },
            h('h1', { className: 'kb8-h1' }, kbt('kbui.skill.repo')),
            h('p', { className: 'kb8-sub' }, kbt('kbui.skills.sub'))),
          h('button', { type: 'button', className: 'kb8-primary', onClick: () => set({ skillWiz: true }) }, kbt('kbui.add.skill'))),
        h('div', { className: 'kb8-search' }, Icon('search', 15), h('input', { value: q, onChange: (e) => setQ(e.target.value), placeholder: kbt('kbui.search.parser') })),
        h('div', { className: 'kb8-chips' }, CHIPS.map((c) => h('button', { type: 'button', key: c, className: 'kb8-chip' + (chip === c ? ' on' : ''), onClick: () => setChip(c) }, c)),
          h('button', { type: 'button', className: 'kb8-chip', style: { marginLeft: 'auto' }, onClick: () => setLast(kbt('kbui.justnow')) }, kbt('kbui.healthcheck.all'))),
        h('span', { className: 'kb8-parent' }, kbt('kbui.last.healthcheck') + last),
        h('div', { className: 'kb8-grid' }, shown.map((x) => h('div', { className: 'kb8-card', key: x.name, onClick: () => setOpen(x) },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } }, h('span', { className: 'kb8-tile' }, Icon('zap', 18)), h('span', { style: { display: 'flex', flexDirection: 'column', minWidth: 0 } }, h('span', { className: 'kb8-name' }, x.name), h('span', { className: 'kb8-parent', style: { fontFamily: 'ui-monospace,monospace' } }, x.repo))),
          h('div', { style: { fontSize: '13.5px', lineHeight: '1.5', color: 'var(--dsw-alias-label-secondary)' } }, x.desc),
          h('div', { style: { display: 'flex', gap: '4px' } }, x.health.map((hh, i) => h('span', { key: i, style: { width: '13px', height: '4px', borderRadius: '2px', background: hh === 1 ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-state-error-primary)' } }))),
          h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } }, h('span', { style: pill(x.status === kbt('kbui.operational') ? 'ok' : 'bad') }, x.status), h('span', { style: pill(x.risk === kbt('kbui.highrisk') ? 'bad' : 'ok') }, x.risk)),
          h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } },
            x.tags.map((tg) => h('span', { className: 'kb8-pill', key: tg }, tg)),
            h('span', { className: 'kb8-parent', style: { marginLeft: 'auto' } }, x.kybers),
            h('button', { type: 'button', className: 'kb8-chip', onClick: (e) => { e.stopPropagation(); setRun(x) } }, kbt('kbui.run')))))),
        (open !== null ? h(SkillDrawer, { skill: open, onClose: () => setOpen(null) }) : null),
        (run !== null ? h(SkillRunPanel, { skill: run, onClose: () => setRun(null) }) : null),
        (s.skillWiz === true ? h(SkillsWizard, { onClose: () => set({ skillWiz: false }) }) : null))
    }

    const DocumentsPage = () => {
      // Barre unifiée Search-Filter-Order, persistée par appareil.
      const tbDocs = useToolbarState('resources-docs', { sort: 'name', viewMode: 'list' })
      const query = tbDocs[0].query
      const setQuery = (v) => tbDocs[1]({ query: v })
      const helpPair = React.useState(true)
      const help = helpPair[0]
      const setHelp = helpPair[1]
      const view = tbDocs[0].viewMode === 'cards' ? 'grid' : 'list'
      const setView = (v) => tbDocs[1]({ viewMode: v === 'grid' ? 'cards' : 'list' })
      const sortRaw = tbDocs[0].sort
      const sort = sortRaw === 'manual' ? kbt('kbui.manual') : kbt('kbui.name')
      const setSort = (v) => tbDocs[1]({ sort: v === 'name' ? 'name' : 'manual' })
      const cwdPair = React.useState(null)
      const cwd = cwdPair[0]
      const setCwd = cwdPair[1]
      const expPair = React.useState({ legal: true })
      const expanded = expPair[0]
      const setExpanded = expPair[1]
      const needle = query.toLowerCase()
      const match = (x) => query === '' || x.name.toLowerCase().indexOf(needle) >= 0
      const kidsOf = (parent) => KB_MOCK_DOCS.folders.filter((f) => f.parent === parent)
      const filesIn = (parent) => KB_MOCK_DOCS.files.filter((f) => f.parent === parent && match(f))
      const descendFolders = (id) => { const out = [id]; for (const c of kidsOf(id)) out.push.apply(out, descendFolders(c.id)); return out }
      const countIn = (id) => { const ids = descendFolders(id); return KB_MOCK_DOCS.files.filter((f) => ids.indexOf(f.parent) >= 0).length }
      const allFolders = query === '' ? kidsOf(cwd) : KB_MOCK_DOCS.folders.filter(match)
      const files = query === '' ? filesIn(cwd) : KB_MOCK_DOCS.files.filter(match)
      const cur = cwd === null ? null : KB_MOCK_DOCS.folders.filter((f) => f.id === cwd)[0]
      const crumb = cur === null ? 'Knowledge' : 'Knowledge / ' + cur.name
      const title = cur === null ? kbt('kbui.allfolders') : cur.name
      const meta = cur === null
        ? KB_MOCK_DOCS.files.length + kbt('kbui.frag.files') + KB_MOCK_DOCS.folders.length + ' folders'
        : (kbPlural(countIn(cwd), 'file') + (cur.sub !== '' ? ' · ' + cur.sub : ''))
      const tile = (iconName, color, size) => h('span', { className: 'kb8-tile', style: { background: color, color: kbOnColor(color) } }, Icon(iconName, size))
      const treeRow = (f, depth) => {
        const children = kidsOf(f.id)
        const isOpen = expanded[f.id] === true
        const on = cwd === f.id
        return h('div', { key: 'tf/' + f.id },
          h('div', { className: 'kb8-row', style: { marginLeft: (depth * 14) + 'px', background: on ? 'var(--dsw-alias-bg-layer-2)' : 'transparent', borderBottom: 'none', borderRadius: '10px', cursor: 'pointer' }, onClick: () => setCwd(f.id) },
            h('span', { style: { display: 'flex', flex: '0 0 auto', color: 'var(--dsw-alias-label-secondary)', cursor: 'pointer' }, onClick: (e) => { e.stopPropagation(); setExpanded(Object.assign({}, expanded, { [f.id]: !isOpen })) } }, children.length > 0 ? Icon(isOpen ? 'chevronDown' : 'chevronRight', 13) : null),
            h('span', { style: { display: 'flex', flex: '0 0 auto' } }, Icon(f.icon, 15)),
            h('span', { className: 'kb8-name', style: { flex: 1 } }, f.name),
            h('span', { className: 'kb8-parent' }, String(countIn(f.id)))),
          isOpen ? children.map((c) => treeRow(c, depth + 1)) : null)
      }
      // Pas de max-width en ligne : il court-circuitait le rembourrage centre
      // qui garde la barre de defilement au bord du panneau.
      return h('div', { className: 'kb8-page' },
        h('div', { style: { display: 'flex', alignItems: 'flex-end', gap: '16px', flexWrap: 'wrap' } },
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, minWidth: 0 } },
            h('h1', { className: 'kb8-h1' }, kbt('kbui.doc.library')),
            h('p', { className: 'kb8-sub' }, kbt('kbui.resources.sub'))),
          h('button', { type: 'button', className: 'kb8-primary' }, kbt('kbui.add.document'))),
        h('div', { className: 'kb9-split', style: { padding: 0 } },
        h('div', { className: 'kb9-tree' },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', padding: '2px 6px 0' } },
            h('span', { className: 'kb8-tile', style: { background: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-label-primary-foreground)' } }, Icon('folder', 15)),
            h('span', { style: { display: 'flex', flexDirection: 'column' } },
              h('span', { className: 'kb8-name' }, kbt('kbui.documents')),
              h('span', { className: 'kb8-parent' }, kbt('kbui.knowledge')))),
          h('div', { className: 'kb8-search', style: { height: '40px' } },
            Icon('search', 14),
            h('input', { value: query, onChange: (e) => setQuery(e.target.value), placeholder: kbt('kbui.search.everywhere') })),
          h('span', { className: 'kb8-parent', style: { padding: '2px 8px' } }, kbt('kbui.projects.caps')),
          h('div', { className: 'kb8-row', style: { background: cwd === null ? 'var(--dsw-alias-bg-layer-2)' : 'transparent', borderBottom: 'none', borderRadius: '10px', cursor: 'pointer' }, onClick: () => setCwd(null) },
            h('span', { style: { display: 'flex' } }, Icon('house', 15)),
            h('span', { className: 'kb8-name', style: { flex: 1 } }, kbt('kbui.allfolders')),
            h('span', { className: 'kb8-parent' }, String(KB_MOCK_DOCS.files.length))),
          kidsOf(null).map((f) => treeRow(f, 0)),
          h('div', { style: { marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' } },
            h('span', { className: 'kb8-parent' }, kbt('kbui.storage')),
            h('div', { className: 'kb9-bar' }, h('span', { style: { width: '12%' } })))),
        h('div', { className: 'kb9-col' },
          h('div', { className: 'kb8-parent' }, crumb),
          (help === true && query === '' ? h('div', { style: { display: 'flex', alignItems: 'center', gap: '18px', padding: '18px 20px', background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '18px' } },
            h('span', { style: { flex: '0 0 auto', width: '88px', height: '70px', borderRadius: '14px', background: 'var(--dsw-alias-bg-layer-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--dsw-alias-brand-primary)' } }, Icon('folderPlus', 30)),
            h('span', { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '10px' } },
              h('span', { className: 'kb8-name' }, kbt('kbui.three.gestures')),
              h('span', { className: 'kb8-chips' },
                h('span', { className: 'kb8-parent' }, kbt('kbui.drop.file')),
                h('span', { className: 'kb8-parent' }, kbt('kbui.drag.reorder')),
                h('span', { className: 'kb8-parent' }, '“Edit” changes icon and colour'))),
            h('button', { type: 'button', className: 'kb8-chip', onClick: () => setHelp(false) }, kbt('kbui.masquer'))) : null),
          h('div', { className: 'kb6-headrow' },
            h('div', { className: 'kb6-headcol', style: { flexDirection: 'row', alignItems: 'center', gap: '14px' } },
              h('span', { className: 'kb8-tile', style: { width: '52px', height: '52px', flex: '0 0 auto' } }, Icon(cur === null ? 'folder' : cur.icon, 24)),
              h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px', flex: 1, minWidth: 0 } },
                h('h1', { className: 'kb8-h1' }, title),
                h('span', { className: 'kb8-parent' }, meta))),
            h(KbToolbar, {
              state: Object.assign({}, tbDocs[0], { query: query }),
              onUpdate: tbDocs[1],
              showFav: false,
              searchPlaceholder: kbt('kbui.search.everywhere'),
              sortOptions: [{ id: 'manual', label: kbt('kbui.manual') }, { id: 'name', label: kbt('kbui.name') }],
              total: files.length,
              shown: files.length,
              trailing: [
                h('button', { type: 'button', key: 'nf', className: 'kb8-chip' }, Icon('folderPlus', 15), kbt('kbui.new.folder')),
                h('button', { type: 'button', key: 'up', className: 'kb8-primary' }, Icon('upload', 15), kbt('kbui.envoyer')),
              ],
            })),
          (allFolders.length > 0 ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
            h('span', { className: 'kb8-parent' }, kbt('kbui.subprojects')),
            h('div', { className: 'kb9-grid', style: { gridTemplateColumns: 'repeat(auto-fill,minmax(250px,1fr))', gap: '12px' } },
              allFolders.map((f) => h('div', { className: 'kb8-card', key: f.id, style: { flexDirection: 'row', alignItems: 'center', gap: '13px', cursor: 'pointer' }, onClick: () => setCwd(f.id) },
                tile(f.icon, f.color, 18),
                h('span', { style: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 } },
                  h('span', { className: 'kb8-name' }, f.name),
                  h('span', { className: 'kb8-parent' }, f.sub !== '' ? f.sub : (kbPlural(filesIn(f.id).length, 'file')))),
                h('span', { style: { display: 'flex', flex: '0 0 auto', color: 'var(--dsw-alias-label-secondary)' } }, Icon('more', 16)))))) : null),
          (files.length === 0 ? h('div', { className: 'kb9-empty' }, kbt('kbui.nothing.yet')) :
            view === 'list' ? h('div', { className: 'kb8-rows' },
              h('div', { className: 'kb8-row', style: { cursor: 'default', background: 'var(--dsw-alias-bg-layer-2)' } },
                h('span', { className: 'kb8-parent' }, kbt('kbui.col.name')),
                h('span', { className: 'kb8-parent', style: { marginLeft: 'auto' } }, kbt('kbui.col.modified')),
                h('span', { className: 'kb8-parent', style: { width: '90px', textAlign: 'right' } }, kbt('kbui.col.size')),
                h('span', { className: 'kb8-parent', style: { width: '80px', textAlign: 'right' } }, kbt('kbui.col.sharing'))),
              files.map((f) => h('div', { className: 'kb8-row', key: f.name },
                h('span', { style: { display: 'flex', flex: '0 0 auto', color: 'var(--dsw-alias-label-secondary)', opacity: '.55' } }, Icon('gripVertical', 15)),
                tile(f.icon, f.color, 16),
                h('span', { className: 'kb8-name', style: { flex: 1 } }, f.name),
                (f.starred === true ? h('span', { style: { display: 'flex', flex: '0 0 auto', color: 'var(--dsw-alias-state-warn-primary)' } }, Icon('star', 13)) : null),
                h('span', { className: 'kb8-parent', style: { marginLeft: 'auto' } }, f.modified),
                h('span', { className: 'kb8-parent', style: { width: '90px', textAlign: 'right' } }, f.size),
                h('span', { className: 'kb8-parent', style: { width: '80px', textAlign: 'right' } }, f.share),
                h('span', { style: { display: 'flex', flex: '0 0 auto', color: 'var(--dsw-alias-label-secondary)' } }, Icon('more', 16))))) :
              h('div', { className: 'kb9-grid' },
                files.map((f) => h('div', { className: 'kb8-card', key: f.name },
                  tile(f.icon, f.color, 18),
                  h('span', { className: 'kb8-name' }, f.name),
                  h('span', { className: 'kb8-parent' }, f.modified + ' · ' + f.size))))))))
    }

    // Montage de l'onglet « Skills » sur l'emplacement enfant 'main.kybernos-skills'
    // déclaré par l'enregistrement du slot `main` (voir plus bas). Lecture
    // UNIQUEMENT slots.entriesOfSlot, réactivité UNIQUEMENT slots.subscribe
    // (abonnement autorisé avant déclaration ; [] tant que non déclaré ou
    // effondré). Aucune hypothèse d'ordre de chargement : emplacement vide
    // (paquet absent, pas encore injecté, ou effondré par un rechargement
    // live) ⇒ repli EXACT h(SkillsPage, null), sans nœud DOM propre.
    const SkillsMount = (props) => {
      const pair = React.useState(0)
      const setTick = pair[1]
      React.useEffect(() => {
        let n = 0
        let stop = null
        try { stop = slots.subscribe('main.kybernos-skills', () => setTick(n = n + 1)) } catch (e) { stop = null }
        return () => { try { if (typeof stop === 'function') stop() } catch (e) { /* deja nettoye */ } }
      }, [])
      let entries = []
      try { entries = slots.entriesOfSlot('main.kybernos-skills') || [] } catch (e) { entries = [] }
      const first = entries.length > 0 ? entries[0] : null
      // La session de la vue descend jusqu'à l'onglet : c'est elle qui fixe le projet, donc les
      // skills de projet affichés. Sans elle l'onglet retomberait sur un agent vivant arbitraire.
      const sid = (props !== null && props !== undefined && typeof props.sessionId === 'string') ? props.sessionId : null
      const toolbar = (props !== null && props !== undefined && props.toolbar !== null && typeof props.toolbar === 'object') ? props.toolbar : null
      if (first !== null && first !== undefined && first.component !== null && first.component !== undefined) return h(first.component, { sessionId: sid, toolbar: toolbar })
      return h(SkillsPage, { sessionId: sid, toolbar: toolbar })
    }

