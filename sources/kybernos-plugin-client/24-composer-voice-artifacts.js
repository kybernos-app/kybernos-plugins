    // ── Voix : dictée dans le composer ──────────────────────────────────────
    // Le micro vit dans le DOCK DU COMPOSER — la surface de saisie native, à
    // côté du sélecteur de modèle — et non dans l'onglet Crew, qui garde le
    // roster et les statuts. La clé du fournisseur ne quitte jamais le host :
    // le navigateur enregistre, convertit en WAV 16 kHz mono (le seul conteneur
    // documenté pour le modèle ASR synchronique), poste la data URL sur
    // /kybernos/voice/transcribe et remet le texte dans le brouillon.
    const KBV_DEV_KEY = 'kybernos.voice.inputDevice'
    const kbvErrText = (e) => {
      const name = (e !== null && e !== undefined) ? String(e.name || '') : ''
      if (name === 'NotAllowedError' || name === 'SecurityError') return kbe('Microphone access denied — allow the mic for this page')
      if (name === 'NotFoundError' || name === 'OverconstrainedError') return kbe('No microphone matches this device')
      if (name === 'NotReadableError') return kbe('Microphone already used by another application')
      return (e !== null && e !== undefined && e.message) ? String(e.message) : kbe('recording failed')
    }
    /** Closes a popover on Escape and on a press outside its wrapper. The listeners exist only while it is open (the effects below add and remove them). `wrap()` gives the wrapper
     *  element; returns the function that removes the listeners. A press on the wrapper itself (the caret that toggles it) is not "outside". */
    const kbvOnDismiss = (doc, wrap, close) => {
      const onKey = (ev) => { if (ev.key === 'Escape') close() }
      const onDown = (ev) => {
        const w = wrap()
        if (w !== null && w !== undefined && ev.target !== null && ev.target !== undefined && w.contains(ev.target) !== true) close()
      }
      doc.addEventListener('keydown', onKey)
      doc.addEventListener('pointerdown', onDown, true)
      return () => { doc.removeEventListener('keydown', onKey); doc.removeEventListener('pointerdown', onDown, true) }
    }
    const kbvStorage = {
      get: (k) => { try { if (typeof window === 'undefined' || window.localStorage === undefined) return null; return window.localStorage.getItem(k) } catch (e) { return null } },
      set: (k, v) => { try { if (typeof window === 'undefined' || window.localStorage === undefined) return; if (v === null || v === undefined) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v) } catch (e) { /* stockage indisponible */ } },
    }
    const kbvB64 = (arrayBuffer) => {
      const bytes = new Uint8Array(arrayBuffer)
      let out = ''
      const CH = 0x8000
      for (let i = 0; i < bytes.length; i += CH) out += String.fromCharCode.apply(null, bytes.subarray(i, i + CH))
      return btoa(out)
    }
    // PCM 16 bits mono ré-échantillonné à `rate` : mixage des canaux et
    // interpolation linéaire en un passage, puis en-tête RIFF écrit à la main.
    const kbvWavBytes = (buf, rate) => {
      const chans = Math.min(2, buf.numberOfChannels)
      const frames = buf.length
      const outLen = Math.max(1, Math.round(frames * rate / buf.sampleRate))
      const src = []
      for (let c = 0; c < chans; c++) src.push(buf.getChannelData(c))
      const bytes = new ArrayBuffer(44 + outLen * 2)
      const view = new DataView(bytes)
      const wstr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)) }
      wstr(0, 'RIFF'); view.setUint32(4, 36 + outLen * 2, true); wstr(8, 'WAVE'); wstr(12, 'fmt ')
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
      view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true)
      wstr(36, 'data'); view.setUint32(40, outLen * 2, true)
      for (let i = 0; i < outLen; i++) {
        const at = i * buf.sampleRate / rate
        const i0 = Math.floor(at)
        const i1 = Math.min(frames - 1, i0 + 1)
        const f = at - i0
        let acc = 0
        for (let c = 0; c < chans; c++) acc += src[c][i0] * (1 - f) + src[c][i1] * f
        const v = Math.max(-1, Math.min(1, acc / chans))
        view.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true)
      }
      return bytes
    }
    // PCM capturé bloc par bloc → WAV. On n'utilise PAS MediaRecorder : son
    // webm/opus n'est pas décodable par `decodeAudioData` dans Chrome
    // (« Unable to decode audio data », mesuré), donc partir d'un blob obligeait
    // à embarquer un décodeur. Le ScriptProcessor rend des Float32 bruts, sans
    // conteneur : le seul format que le modèle documente (WAV 16 kHz mono) est
    // construit ici, à partir de ce qu'on a réellement capté.
    const kbvWavFromChunks = (chunks, srcRate, dstRate) => {
      let total = 0
      for (const c of chunks) total += c.length
      const merged = new Float32Array(total)
      let at = 0
      for (const c of chunks) { merged.set(c, at); at += c.length }
      return kbvWavBytes({
        numberOfChannels: 1,
        length: total,
        sampleRate: (typeof srcRate === 'number' && srcRate > 0) ? srcRate : dstRate,
        getChannelData: () => merged,
      }, dstRate)
    }
    // Durée et crête du PCM capté. Le modèle répond 400 SANS message pour un
    // audio trop court (< 0,5 s) ou silencieux — mesuré le 2026-09-19 — donc on
    // refuse ces deux cas ici, avec une raison lisible, au lieu d'envoyer pour
    // rien et de renvoyer un « HTTP 400 » muet à l'utilisateur.
    const kbvStats = (chunks) => {
      let frames = 0
      let peak = 0
      for (const c of chunks) {
        frames += c.length
        for (let i = 0; i < c.length; i++) { const a = c[i] < 0 ? -c[i] : c[i]; if (a > peak) peak = a }
      }
      return { frames, peak }
    }
    // Ajoute au brouillon quand le shell sait le lire ; sinon remplace — le
    // contrat `InputState.draft` n'est pas exposé par toutes les versions.
    const kbvAppendDraft = (text, sid) => {
      if (typeof text !== 'string' || text.trim().length === 0) return
      let current = null
      try {
        const conv = ctx.get('conversation')
        const shell = (typeof sid === 'string' && sid.length > 0 && conv !== null && conv !== undefined && conv.input !== null && conv.input !== undefined && typeof conv.input.shell === 'function') ? conv.input.shell(sid) : null
        const snap = (shell !== null && shell !== undefined && shell.state !== null && shell.state !== undefined && typeof shell.state.getSnapshot === 'function') ? shell.state.getSnapshot() : null
        if (snap !== null && snap !== undefined && typeof snap.draft === 'string') current = snap.draft
      } catch (e) { current = null }
      const next = (current !== null && current.trim().length > 0) ? (current.replace(/\s+$/, '') + ' ' + text.trim()) : text.trim()
      kbPrefillDraft(next, 0, sid)
    }
    const KBV_CSS = `
.kbv-wrap{position:relative;display:inline-flex;align-items:center;flex:none}
.kbv-group{display:inline-flex;align-items:center;border:1px solid var(--dsw-alias-border-l1);border-radius:11px;background:var(--dsw-alias-bg-layer-2);height:30px;overflow:hidden}
.kbv-btn{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;padding:0}
.kbv-btn:hover:not(:disabled){color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}
.kbv-btn:disabled{opacity:.4;cursor:not-allowed}
.kbv-btn.rec{color:var(--dsw-alias-state-error-primary,#ef4444)}
.kbv-caret{width:24px;border-left:1px solid var(--dsw-alias-border-l1)}
.kbv-pop{position:absolute;right:0;bottom:calc(100% + 8px);z-index:70;min-width:290px;max-width:min(420px,90vw);padding:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-2);box-shadow:0 14px 36px rgba(0,0,0,.34);display:flex;flex-direction:column;gap:8px}
.kbv-head{display:flex;align-items:center;gap:9px;color:var(--dsw-alias-label-secondary)}
.kbv-meter{flex:1;height:6px;border-radius:99px;background:var(--dsw-alias-bg-layer-1);overflow:hidden}
.kbv-meter i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#8b5cf6,#ec4899);transition:width .08s linear}
.kbv-list{display:flex;flex-direction:column;gap:2px}
.kbv-item{display:flex;align-items:center;gap:10px;width:100%;padding:9px 10px;border:0;border-radius:9px;background:transparent;font:inherit;font-size:13px;text-align:left;color:var(--dsw-alias-label-primary);cursor:pointer}
.kbv-item:hover{background:var(--dsw-alias-bg-layer-1)}
.kbv-item .kbv-lab{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbv-item.on{background:var(--dsw-alias-bg-layer-1)}
.kbv-item.on svg{color:var(--dsw-alias-brand-primary)}
.kbv-empty{padding:8px 10px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kbv-keep{display:flex;align-items:center;gap:8px;padding:4px 10px;font-size:12px;color:var(--dsw-alias-label-secondary)}
/* state-error-secondary is a solid red, not a soft fill: error text on it was 1.0:1 (dark) and 1.4:1 (light). Soft fill from the
   primary, ink mixed toward the text colour so it holds 4.5:1 in both schemes (the plain state tokens are fills, not inks). */
.kbv-note{padding:8px 10px;border-radius:9px;font-size:12px;line-height:1.45;background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 14%,transparent);color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 70%,var(--dsw-alias-label-primary))}
.kbv-note.ok{background:var(--dsw-alias-state-success-tertiary,rgba(34,197,94,.14));color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 55%,var(--dsw-alias-label-primary))}
.kbv-src{display:flex;flex-direction:column;gap:2px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:6px;margin-top:2px}
.kbv-src-t{padding:2px 10px;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.kbv-src.seul{border-top:0;padding-top:0;margin-top:0}
/* Pastille de SOURCE (mode natif) : elle prend la place de notre barre dans la
   rangée d'outils, mais ce n'est pas un micro — classe distincte de la barre
   (kbv-wrap), donc elle n'est jamais comptée comme un micro par les contrôles. */
.kbv-chip{position:relative;display:inline-flex;align-items:center;flex:none}
.kbv-chip .kbv-chip-btn{width:auto;gap:7px;padding:0 9px}
.kbv-chip-lab{font-size:12.5px;line-height:1;white-space:nowrap}
`
    const kbvUnlockLabels = (after) => {
      try {
        const md = (typeof navigator !== 'undefined' && navigator.mediaDevices !== undefined) ? navigator.mediaDevices : null
        if (md === null || typeof md.getUserMedia !== 'function') return
        md.getUserMedia({ audio: true }).then((stream) => {
          try { for (const t of stream.getTracks()) t.stop() } catch (e) { /* piste déjà arrêtée */ }
          if (typeof after === 'function') after()
        }).catch(() => { /* refus : les libellés resteront génériques */ })
      } catch (e) { /* contexte sans capture */ }
    }
    // ── Qui tient le micro du composer : le natif, ou nous ─────────────────
    // Le réglage vit dans ~/.dsh/kybernos/settings.json (route
    // `/kybernos-sessions/settings`) — le fichier que les agents lisent aussi —
    // et la page Kybernos Settings le pousse ici À CHAUD par un événement de
    // fenêtre, sinon le changement ne se verrait qu'après un rechargement.
    //
    // Tant que la lecture n'a pas répondu (`known === false`) on ne devine RIEN :
    // on garde le dispositif historique (notre barre dans `input.right`), plutôt
    // que de faire disparaître un micro sur une supposition.
    //
    // Repli : si le réglage dit « kybernos » mais que notre dictée n'est pas prête
    // (clé du fournisseur absente, quota refusé), le natif n'est PAS remplacé et
    // notre barre reste à sa place historique : elle s'affiche désactivée et dit
    // pourquoi, au lieu de disparaître en silence.
    const kbvSrc = { value: 'kybernos', asr: null, known: false, subs: new Set() }
    const kbvSrcPub = () => { for (const f of Array.from(kbvSrc.subs)) { try { f() } catch (e) { /* écouteur démonté */ } } }
    /** Notre dictée est-elle prête à prendre la place du natif ? */
    const kbvRemplace = () => kbvSrc.known === true && kbvSrc.value === 'kybernos'
      && kbvSrc.asr !== null && kbvSrc.asr.ready === true
    /** Écrit le réglage — même route que la page Paramètres — et republie. */
    const kbvSrcSet = (valeur) => {
      kbvSrc.value = valeur
      kbvSrc.known = true
      kbvSync()
      kbvSrcPub()
      return fetch('/kybernos-sessions/settings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ voiceInput: valeur })
      }).then((r) => r.json()).catch(() => null)
    }
    const kbvSrcLoad = () => Promise.all([
      fetch('/kybernos-sessions/settings', { headers: { accept: 'application/json' } }).then((r) => r.json()).catch(() => null),
      fetch('/kybernos/voice/config', { headers: { accept: 'application/json' } }).then((r) => r.json()).catch(() => null),
    ]).then((parts) => {
      const j = parts[0]
      const c = parts[1]
      const v = (j !== null && j !== undefined && j.reglages !== null && j.reglages !== undefined) ? j.reglages.voiceInput : undefined
      if (v === 'native' || v === 'kybernos') kbvSrc.value = v
      kbvSrc.asr = (c !== null && c !== undefined && c.ok === true && c.asr !== undefined) ? c.asr : null
      kbvSrc.known = true
      kbvSync()
      kbvSrcPub()
    })
    /** Un siège = une place dans la rangée du composer.
     *  `right` = notre place historique (avant le sélecteur de modèle),
     *  `activity` = la place du natif (après le modèle, avant Envoyer).
     *
     *  Cinq états :
     *  - réglage pas encore lu → `right` (on ne bouge rien sur une supposition) ;
     *  - `native` → notre barre n'est rendue nulle part, mais une PASTILLE DE
     *    SOURCE reste à notre siège historique : le choix ne doit pas disparaître
     *    avec la barre (mesuré le 23/09/2026 — A5 : c'était le seul chemin de
     *    retour, donc plus aucun moyen de revenir à Kybernos depuis le composer) ;
     *  - `kybernos` prêt → NOUS tenons le siège du natif, et le sien n'est plus
     *    rendu du tout (voir `kbvPoser`) ;
     *  - `kybernos` PAS prêt → `right` : notre micro reste à sa place et
     *    s'explique, le natif reste visible — seul cas où deux micros coexistent. */
    const kbvSiege = (seat, props) => {
      const [, setTick] = React.useState(0)
      React.useEffect(() => {
        const f = () => setTick((n) => n + 1)
        kbvSrc.subs.add(f)
        return () => { kbvSrc.subs.delete(f) }
      }, [])
      if (kbvSrc.known !== true) return (seat === 'right') ? h(KbVoiceBar, props) : null
      if (kbvSrc.value === 'native') return (seat === 'right') ? h(KbVoiceSourceChip, {}) : null
      return (kbvRemplace() === true)
        ? ((seat === 'activity') ? h(KbVoiceBar, props) : null)
        : ((seat === 'right') ? h(KbVoiceBar, props) : null)
    }
    const KbVoiceSeatRight = (props) => kbvSiege('right', props)
    const KbVoiceSeatActivity = (props) => kbvSiege('activity', props)
    // ── Prendre le siège du natif : le mécanisme, mesuré le 23/09/2026 ─────
    // `conversation.input.activity` est un slot `single` et le plugin natif y est
    // déjà inscrit à la priorité 0 (défaut). Une SECONDE inscription à la même
    // priorité ne cohabite pas : le registre LÈVE (« single slot … already has a
    // registration … register at a different priority to shadow it (lowest
    // renders) »). On s'inscrit donc à la priorité -1 : la plus basse rend, donc
    // la nôtre prend la place de la sienne — et la sienne n'est plus rendue du
    // tout. Conséquence utile : rien à masquer en CSS, aucune classe hachée à
    // viser, aucun DOM natif résiduel à neutraliser.
    //
    // Rendre la main au natif = RETIRER notre inscription (le disposer rendu par
    // `slots.inject`). C'est le seul geste que la bascule demande, et il est
    // réversible à chaud dans les deux sens.
    let kbvPose = null
    const kbvPoser = () => {
      if (kbvPose !== null) return
      try {
        kbvPose = slots.inject('conversation.input.activity', () => slots.register(
          { name: 'conversation.input.activity', id: 'kybernos-voice-activity', priority: -1 }, KbVoiceSeatActivity))
      } catch (e) { kbvPose = null }
    }
    const kbvRetirer = () => {
      const d = kbvPose
      kbvPose = null
      if (d === null || d === undefined) return
      try { d() } catch (e) { /* déjà retiré par le déchargement du plugin */ }
    }
    const kbvSync = () => { if (kbvRemplace() === true) kbvPoser(); else kbvRetirer() }
    ctx.effect(() => {
      const onReglage = (ev) => {
        const d = (ev !== null && ev !== undefined && ev.detail !== null && ev.detail !== undefined && typeof ev.detail === 'object') ? ev.detail : null
        if (d === null) return
        if (d.voiceInput === 'native' || d.voiceInput === 'kybernos') kbvSrc.value = d.voiceInput
        kbvSrc.known = true
        kbvSync()
        kbvSrcPub()
      }
      try { window.addEventListener('kybernos:settings', onReglage) } catch (e) { /* contexte sans window */ }
      return () => { try { window.removeEventListener('kybernos:settings', onReglage) } catch (e) { /* déjà retiré */ } }
    }, 'kybers: microphone source (listens to the Kybernos setting)')
    kbvSrcLoad()

    // ── Le choix des DEUX sources, écrit UNE fois ─────────────────────────────
    // Il est rendu à deux endroits : dans le menu de notre barre, et dans la
    // pastille qui reste quand le mode `native` a retiré la barre. Deux copies du
    // même menu divergeraient à la première retouche ; une seule liste, donc.
    const KbVoiceSourceList = (p) => {
      const seul = (p !== null && p !== undefined && p.seul === true)
      return h('div', { className: 'kbv-src' + (seul ? ' seul' : ''), 'data-kbr': 'voice-sources' },
        (seul === true) ? null : h('div', { className: 'kbv-src-t' }, kbe('Composer microphone')),
        h('button', {
          type: 'button', className: 'kbv-item' + (kbvSrc.value === 'kybernos' ? ' on' : ''),
          'data-voix': 'kybernos', 'aria-pressed': String(kbvSrc.value === 'kybernos'),
          onClick: () => { kbvSrcSet('kybernos') },
        }, h('span', { className: 'kbv-lab' }, 'Kybernos'), (kbvSrc.value === 'kybernos' ? Icon('check', 15) : null)),
        h('button', {
          type: 'button', className: 'kbv-item' + (kbvSrc.value === 'native' ? ' on' : ''),
          'data-voix': 'native', 'aria-pressed': String(kbvSrc.value === 'native'),
          onClick: () => { kbvSrcSet('native') },
        }, h('span', { className: 'kbv-lab' }, kbe('Kybernos native')), (kbvSrc.value === 'native' ? Icon('check', 15) : null)))
    }

    // ── La pastille de SOURCE (mode natif seulement) ─────────────────────────
    // Choisir « Natif DSH » retire notre barre — et son caret avec elle. Sans
    // cette pastille, il ne restait AUCUN chemin de retour dans le composer
    // (mesuré le 23/09/2026, A5 : on ne pouvait revenir que par Paramètres, où
    // l'écriture était de surcroît refusée par un hôte plus ancien). Ce n'est pas
    // un micro : elle n'enregistre rien, elle rouvre le même choix à deux entrées.
    const KbVoiceSourceChip = () => {
      const [open, setOpen] = React.useState(false)
      const [, setTick] = React.useState(0)
      const wrapRef = React.useRef(null)
      React.useEffect(() => {
        const f = () => setTick((n) => n + 1)
        kbvSrc.subs.add(f)
        return () => { kbvSrc.subs.delete(f) }
      }, [])
      // Escape and a press outside close the popover (before the early return below: hooks keep their order).
      React.useEffect(() => (open === true ? kbvOnDismiss(document, () => wrapRef.current, () => setOpen(false)) : undefined), [open])
      // Repli : si le réglage cesse de dire « native », c'est la barre qui
      // reprend la main — la pastille disparaît d'elle-même.
      if (kbvSrc.known !== true || kbvSrc.value !== 'native') return null
      const titre = kbe('Composer microphone') + kbfSep() + kbe('Kybernos native')
      const basculer = () => setOpen((o) => o === false)
      return h('div', { className: 'kbv-chip', 'data-kbr': 'voice-source-chip', ref: wrapRef },
        h('div', { className: 'kbv-group' },
          h('button', {
            type: 'button', className: 'kbv-btn kbv-chip-btn', title: titre, 'aria-label': titre,
            'data-kbr': 'voice-source', onClick: basculer
          }, Icon('mic', 14), h('span', { className: 'kbv-chip-lab' }, kbe('Kybernos native'))),
          h('button', {
            type: 'button', className: 'kbv-btn kbv-caret', title: titre, 'aria-label': titre,
            'data-kbr': 'voice-source-caret', onClick: basculer
          }, Icon('chevronDown', 14))),
        (open === true)
          ? h('div', { className: 'kbv-pop', role: 'dialog', 'aria-label': kbe('Composer microphone') },
              h(KbVoiceSourceList, { seul: true }))
          : null)
    }

    const KbVoiceBar = (props) => {
      const sid = (props !== null && props !== undefined && typeof props.sessionId === 'string' && props.sessionId.length > 0) ? props.sessionId : ((typeof kbSid === 'string' && kbSid.length > 0) ? kbSid : null)
      const [cap, setCap] = React.useState(null)
      const [state, setState] = React.useState('idle')
      const [note, setNote] = React.useState(null)
      const [saved, setSaved] = React.useState(null)
      const [open, setOpen] = React.useState(false)
      const wrapRef = React.useRef(null)
      React.useEffect(() => (open === true ? kbvOnDismiss(document, () => wrapRef.current, () => setOpen(false)) : undefined), [open])
      const [devices, setDevices] = React.useState([])
      const [devId, setDevId] = React.useState(() => kbvStorage.get(KBV_DEV_KEY))
      const [level, setLevel] = React.useState(0)
      const [keepAudio, setKeepAudio] = React.useState(false)
      const rt = React.useRef({ stream: null, ctx: null, proc: null, mute: null, chunks: [], rate: 0, timer: null, capturing: false, raf: 0, keep: false })
      const refreshDevices = React.useCallback(() => {
        const md = (typeof navigator !== 'undefined' && navigator.mediaDevices !== undefined) ? navigator.mediaDevices : null
        if (md === null || typeof md.enumerateDevices !== 'function') { setDevices([]); return }
        Promise.resolve(md.enumerateDevices()).then((list) => {
          const inputs = []
          for (const d of list) {
            if (d === null || d === undefined || d.kind !== 'audioinput') continue
            inputs.push({ id: d.deviceId, label: (typeof d.label === 'string' && d.label.length > 0) ? d.label : (kbe('Mic ') + (inputs.length + 1)) })
          }
          setDevices(inputs)
        }).catch(() => setDevices([]))
      }, [])
      const release = React.useCallback(() => {
        const r = rt.current
        r.capturing = false
        if (r.timer !== null && r.timer !== undefined) { try { clearTimeout(r.timer) } catch (e) { /* déjà échu */ } r.timer = null }
        if (r.raf !== 0) { try { cancelAnimationFrame(r.raf) } catch (e) { /* déjà fini */ } r.raf = 0 }
        if (r.proc !== null) { try { r.proc.onaudioprocess = null } catch (e) { /* rien */ } try { r.proc.disconnect() } catch (e) { /* déjà déconnecté */ } r.proc = null }
        if (r.mute !== null) { try { r.mute.disconnect() } catch (e) { /* déjà déconnecté */ } r.mute = null }
        if (r.stream !== null) { try { for (const t of r.stream.getTracks()) t.stop() } catch (e) { /* piste déjà arrêtée */ } r.stream = null }
        if (r.ctx !== null) { try { r.ctx.close() } catch (e) { /* déjà fermé */ } r.ctx = null }
      }, [])
      React.useEffect(() => {
        let alive = true
        fetch('/kybernos/voice/config', { headers: { accept: 'application/json' } })
          .then((r) => r.json())
          .then((j) => { if (alive === true) setCap((j !== null && j !== undefined && j.ok === true && j.asr !== undefined) ? j.asr : { ready: false, reason: kbe('unexpected server response') }) })
          .catch(() => { if (alive === true) setCap({ ready: false, reason: kbe('Voice is not available: restart Kybernos once') }) })
        return () => { alive = false }
      }, [])
      React.useEffect(() => {
        refreshDevices()
        const md = (typeof navigator !== 'undefined' && navigator.mediaDevices !== undefined) ? navigator.mediaDevices : null
        if (md === null || typeof md.addEventListener !== 'function') return undefined
        md.addEventListener('devicechange', refreshDevices)
        return () => { try { md.removeEventListener('devicechange', refreshDevices) } catch (e) { /* rien à retirer */ } }
      }, [refreshDevices])
      React.useEffect(() => () => { release() }, [release])
      const finish = async () => {
        const chunks = rt.current.chunks
        const rate = rt.current.rate
        release()
        setLevel(0)
        try {
          if (chunks.length === 0) { setState('error'); setNote(kbe('Empty recording')); return }
          const stats = kbvStats(chunks)
          const seconds = (rate > 0) ? stats.frames / rate : 0
          if (seconds < 0.5) {
            setState('idle')
            setNote(kbe('Too short (') + seconds.toFixed(1) + kbe(' s): the model needs at least half a second.'))
            return
          }
          if (stats.peak < 0.01) {
            let label = null
            for (const d of devices) { if (d.id === devId) label = d.label }
            if (label === null && devices.length > 0) label = devices[0].label
            setState('idle')
            setNote(kbe('No sound captured for ') + seconds.toFixed(1) + ' s' + (label !== null ? ' (micro « ' + label + ' »)' : '') + kbe(': the chosen microphone only returns silence. Open the chevron to try another one.'))
            return
          }
          const wav = kbvWavFromChunks(chunks, rate, 16000)
          if (wav.byteLength <= 44) { setState('error'); setNote(kbe('Empty recording')); return }
          const dataUrl = 'data:audio/wav;base64,' + kbvB64(wav)
          setState('working')
          const res = await fetch('/kybernos/voice/transcribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ audio: dataUrl }) })
          const json = await res.json().catch(() => null)
          if (json === null || json.ok !== true) {
            setState('error')
            setNote((json !== null && json !== undefined && json.error) ? String(json.error) : (kbe('Transcription refused (HTTP ') + res.status + ')'))
            return
          }
          const text = String(json.text === undefined || json.text === null ? '' : json.text).trim()
          if (text.length === 0) { setState('error'); setNote(kbe('Empty transcription')); return }
          kbvAppendDraft(text, sid)
          setState('idle')
          setNote(null)
          if (rt.current.keep === true) {
            const savedRes = await fetch('/kybernos/voice/save', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ audio: dataUrl }) }).then((r) => r.json()).catch(() => null)
            if (savedRes !== null && savedRes !== undefined && savedRes.ok === true) setSaved(String(savedRes.rel || savedRes.path))
            else setSaved(null)
          }
        } catch (e) { setState('error'); setNote(kbvErrText(e)) }
      }
      const start = async () => {
        setNote(null); setSaved(null)
        const md = (typeof navigator !== 'undefined' && navigator.mediaDevices !== undefined) ? navigator.mediaDevices : null
        if (md === null || typeof md.getUserMedia !== 'function') { setState('error'); setNote(kbe('Microphone capture unavailable in this context')); return }
        const AC = window.AudioContext || window.webkitAudioContext
        if (typeof AC !== 'function') { setState('error'); setNote(kbe('Web Audio unavailable in this browser')); return }
        setState('arming')
        try {
          const stream = await md.getUserMedia({ audio: (typeof devId === 'string' && devId.length > 0) ? { deviceId: { exact: devId } } : true })
          const ac = new AC()
          if (typeof ac.createScriptProcessor !== 'function') { try { for (const t of stream.getTracks()) t.stop() } catch (e) { /* rien */ } setState('error'); setNote(kbe('PCM capture unavailable in this browser')); return }
          // `resume()` ne doit JAMAIS être attendu : sans geste utilisateur il ne
          // se résout pas (mesuré — le bouton restait bloqué en « arms »), et
          // l'attendre gelait la barre. On le demande et on continue.
          if (typeof ac.resume === 'function' && ac.state !== 'running') {
            try { ac.resume().catch(() => { /* geste manquant */ }) } catch (e) { /* rien */ }
            setTimeout(() => {
              if (rt.current.capturing === true && rt.current.ctx !== null && rt.current.ctx.state !== 'running') {
                setNote(kbe('The browser suspended audio: click the mic again (a click on the page is enough to allow it)'))
              }
            }, 900)
          }
          const chunks = []
          const meter = { rms: 0 }
          const proc = ac.createScriptProcessor(4096, 1, 1)
          proc.onaudioprocess = (e) => {
            if (rt.current.capturing !== true) return
            const ch = e.inputBuffer.getChannelData(0)
            const copy = new Float32Array(ch.length)
            copy.set(ch)
            chunks.push(copy)
            let sum = 0
            for (let i = 0; i < ch.length; i++) sum += ch[i] * ch[i]
            meter.rms = Math.sqrt(sum / ch.length)
          }
          const mute = ac.createGain()
          mute.gain.value = 0
          rt.current.stream = stream
          rt.current.ctx = ac
          rt.current.proc = proc
          rt.current.mute = mute
          rt.current.chunks = chunks
          rt.current.rate = ac.sampleRate
          rt.current.capturing = true
          ac.createMediaStreamSource(stream).connect(proc)
          proc.connect(mute)
          mute.connect(ac.destination)
          let ticks = 0
          const tick = () => {
            if (rt.current.capturing !== true) return
            if (ticks % 3 === 0) setLevel(Math.min(1, meter.rms * 4.5))
            ticks += 1
            rt.current.raf = requestAnimationFrame(tick)
          }
          rt.current.raf = requestAnimationFrame(tick)
          // Le modèle synchrone documente 5 min par requête : on coupe avant,
          // plutôt que de laisser l'utilisateur découvrir le refus en fin de note.
          rt.current.timer = setTimeout(() => { if (rt.current.capturing === true) stop() }, 270000)
          setState('recording')
          refreshDevices()
        } catch (e) { release(); setState('error'); setNote(kbvErrText(e)) }
      }
      const stop = () => {
        const r = rt.current
        if (r.capturing !== true) { release(); setState('idle'); return }
        r.capturing = false
        setState('working')
        finish()
      }
      const ready = cap !== null && cap.ready === true
      const busy = state === 'working' || state === 'arming'
      const title = cap === null
        ? kbt('voice.cap.checking')
        : (ready === true
          ? (state === 'recording' ? kbt('voice.dictate.stop') : kbt('voice.dictate.start'))
          : (kbt('voice.dictate.unavailable') + kbvReasonText(cap, kbt('voice.no.key'))))
      // Le système expose DÉJÀ une entrée « Default - <micro> » (deviceId
      // `default`) : inventer la nôtre la dupliquait à l'écran. On n'affiche que
      // ce que `enumerateDevices()` rend, et quand rien n'est mémorisé on coche
      // l'entrée système `default` si elle existe — c'est exactement ce que
      // `getUserMedia({audio:true})` choisira.
      let checkedId = (typeof devId === 'string' && devId.length > 0) ? devId : null
      if (checkedId === null) {
        let hasDefault = false
        for (const d of devices) { if (d.id === 'default') hasDefault = true }
        if (hasDefault === true) checkedId = 'default'
        else if (devices.length > 0) checkedId = devices[0].id
      }
      return h('div', { className: 'kbv-wrap', ref: wrapRef },
        h('div', { className: 'kbv-group' },
          h('button', {
            type: 'button', className: 'kbv-btn' + (state === 'recording' ? ' rec' : ''), disabled: busy || (cap !== null && ready === false), title, 'aria-label': title,
            onClick: () => { if (state === 'recording') stop(); else if (state === 'idle' || state === 'error') start() },
          }, Icon(state === 'working' || state === 'arming' ? 'loader' : (state === 'recording' ? 'square' : 'mic'), 15)),
          h('button', {
            type: 'button', className: 'kbv-btn kbv-caret', title: kbt('voice.device'), 'aria-label': kbt('voice.device'),
            onClick: () => { const next = open === false; setOpen(next); if (next === true) { refreshDevices(); kbvUnlockLabels(refreshDevices) } },
          }, Icon('chevronDown', 14))),
        (open === true) ? h('div', { className: 'kbv-pop', role: 'dialog', 'aria-label': kbe('Audio input') },
          h('div', { className: 'kbv-head' }, Icon('mic', 14), h('div', { className: 'kbv-meter' }, h('i', { style: { width: Math.round(level * 100) + '%' } }))),
          h('div', { className: 'kbv-list' },
            devices.map((d) => h('button', {
              type: 'button', key: d.id, className: 'kbv-item' + (checkedId === d.id ? ' on' : ''),
              onClick: () => { setDevId(d.id); kbvStorage.set(KBV_DEV_KEY, d.id); setOpen(false) },
            }, h('span', { className: 'kbv-lab' }, d.label), (checkedId === d.id ? Icon('check', 15) : null))),
            (devices.length === 0) ? h('div', { className: 'kbv-empty' }, kbe('No microphone detected')) : null),
          h('label', { className: 'kbv-keep' },
            h('input', { type: 'checkbox', checked: keepAudio, onChange: (e) => { const on = e.target.checked === true; setKeepAudio(on); rt.current.keep = on } }),
            kbt('kbui.keep.audio')),
          // Même réglage que dans Paramètres ▸ Kybernos Settings, écrit au même
          // endroit : deux entrées, une seule vérité — la liste est partagée avec
          // la pastille qui reste quand le natif a repris la main (ci-dessus).
          h(KbVoiceSourceList, {}),
          (note !== null) ? h('div', { className: 'kbv-note' }, note) : null,
          (saved !== null) ? h('div', { className: 'kbv-note ok' }, kbe('Voice note filed in the workspace: ') + saved) : null)
          : null)
    }
    ctx.effect(() => styles.insert(KBV_CSS), 'kybers: voice styles (composer)');
    // `conversation.input.right` = « compact controls before the composer submit
    // action » : DANS la rangée d'outils du composer — c'est la place de la
    // maquette. Mesure du 21/09 (constat D4) : cette rangée native est
    // `[input.right, input.model, envoi]`, donc nos entrées passent AVANT le
    // sélecteur de modèle ; « entre le modèle et l'envoi » n'est pas atteignable
    // depuis un slot de plugin. `composer.dock`, essayé d'abord, est la rangée
    // AMBIANTE SOUS la carte (celle des pastilles de stats) : le micro y
    // atterrissait à côté de « 13.8M tok », pas dans le composer.
    //
    // Depuis le 23/09/2026 le harnais apporte SA PROPRE dictée, enregistrée dans
    // `conversation.input.activity` (mesuré : bundle
    // `@deepseek-ai/dsh-experimental-voice-input-bundle`, widget au même endroit
    // que le bouton Envoyer). Nos deux sièges sont donc posés, et le réglage
    // décide lequel est habité : `kybernos` → la place du natif, `native` →
    // aucune. Le siège `activity` n'est PAS inscrit ici : il est posé et retiré à
    // chaud par `kbvPoser`/`kbvRetirer` (slot `single`, voir plus haut pourquoi la
    // priorité -1 est la seule façon d'y prendre la place du natif).
    ctx.effect(() => slots.inject('conversation.input.right', () => slots.register(
      { name: 'conversation.input.right', id: 'kybernos-voice', order: 10 }, KbVoiceSeatRight)), 'kybers: dictation mic in the composer');

    // ── Sélecteur d'artifact dans le composer ─────────────────────────
    // Bouton "+" → menu popup → clic type → panneau formulaire INSTANTANÉ
    // Le formulaire est rendu côté client depuis les params embarqués,
    // sans attendre l'agent. "Générer" construit le prompt et l'envoie.
    const KB_ARTIFACT_CATALOG = [
      { type: 'technique', label: 'Technical', desc: 'Guided 3D tour of a machine and its parts', iconSvg: 'M12 2l8 4.6v9.2L12 22l-8-6.2V6.6L12 2z M12 8.2l3.6 2v4L12 16.2l-3.6-2v-4l3.6-2z', color: '#2f8f8a', tint: 'rgba(47,143,138,0.16)', ink: '#93d6cb',
        steps: ['Picking the parts', '3D geometry and materials', 'Zooms and English labels'],
        params: [
          { id: 'sujet', label: 'Machine', def: 0, opts: [['Four-stroke engine', 'Crankshaft, rods, pistons, head'], ['Piston pump', 'Body, pistons, valves'], ['Gearbox', 'Gears, shafts, dogs']] },
        ] },
      { type: 'quiz', label: 'Quiz', desc: "Questions to test yourself", iconSvg: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M8.5 12.2l2.4 2.4 4.6-5', color: '#5563d6', tint: 'rgba(59,130,246,0.17)', ink: '#9dbcee', skillName: 'artifact-quiz',
        steps: ['Reading the conversation', 'Writing the questions', 'Tuning the difficulty'],
        params: [
          { id: 'count', label: 'Questions', def: 1, opts: [['5 questions', 'Quick'], ['10 questions', 'Complete'], ['15 questions', 'In-depth']] },
          { id: 'kind', label: 'Format', def: 0, opts: [['MCQ', '4 choices, 1 answer'], ['True/False', 'Binary answer'], ['Mixed', 'Both types']] },
          { id: 'diff', label: 'Difficulty', def: 1, opts: [['Easy', 'To get started'], ['Progressive', 'Simple to hard'], ['Hard', 'For experts']] }] },
      { type: 'slides', label: 'Slides', desc: 'Structured presentation', iconSvg: 'M5 4h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M8 20h8M12 16v4', color: '#967448', tint: 'rgba(245,158,11,0.15)', ink: '#f0bd70', skillName: 'artifact-slides',
        steps: ['Reading the conversation', 'Writing the outline', 'Laying out the slides'],
        params: [
          { id: 'goal', label: 'Objective', def: 0, opts: [['Introduce', 'Discover the topic'], ['Review', "Recall the essentials"], ['Go deeper', 'Into the details']] },
          { id: 'count', label: 'Length', def: 1, opts: [['6 slides', 'Short format'], ['10 slides', 'The right balance'], ['15 slides', 'Detailed version']] },
          { id: 'illus', label: 'Illustrations', def: 1, opts: [['None', 'Text only'], ['Diagrams', 'Simple diagrams'], ['Generated images', 'Tailored visuals']] }] },
      { type: 'video', label: 'Video', desc: 'Short script and edit', iconSvg: 'M5 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M17 10l4-2.5v9L17 14', color: '#2f8f86', tint: 'rgba(20,184,166,0.16)', ink: '#78d0c6', skillName: 'artifact-video',
        steps: ['Reading the conversation', 'Writing the script', 'Assembling the scenes'],
        params: [
          { id: 'dur', label: 'Duration', def: 1, opts: [['30 s', 'Teaser'], ['1 min', 'Short format'], ['3 min', 'Detailed format']] },
          { id: 'ratio', label: 'Format', def: 0, opts: [['16:9', 'Widescreen'], ['9:16', 'Vertical, mobile'], ['1:1', 'Square']] },
          { id: 'voice', label: 'Narration', def: 2, opts: [['Voice-over', "No text on screen"], ['Subtitles', 'Watch without sound'], ['Both', 'Voice and subtitles']] }] },
      { type: 'audio', label: 'Audio', desc: 'Spoken recap', iconSvg: 'M4 14v-2a8 8 0 0 1 16 0v2 M4 14h3v5H5a1 1 0 0 1-1-1v-4z M20 14h-3v5h2a1 1 0 0 0 1-1v-4z', color: '#4f8a3f', tint: 'rgba(34,197,94,0.16)', ink: '#78cc9a', skillName: 'artifact-audio',
        steps: ['Reading the conversation', 'Writing the text', 'Speech synthesis'],
        params: [
          { id: 'format', label: 'Format', def: 0, opts: [['Recap', 'Spoken summary'], ['Dialogue', 'Two voices'], ['Guided', 'Step by step']] },
          { id: 'dur', label: 'Duration', def: 1, opts: [['1 min', 'Lightning'], ['3 min', 'Short'], ['5 min', 'Detailed']] },
          { id: 'struct', label: 'Structure', def: 1, opts: [['Continuous', 'No breaks'], ['3 chapters', 'Clear landmarks'], ['Q&A', 'Upbeat']] }] },
      { type: 'image', label: 'Image', desc: 'Generated visual', iconSvg: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M3 16l5-5 4 4 3-3 6 6 M9 9.5h.01', color: '#b0578f', tint: 'rgba(236,72,153,0.18)', ink: '#eea2c3', skillName: 'artifact-image',
        steps: ['Reading the conversation', 'Composing the visual', 'Final render'],
        params: [
          { id: 'style', label: 'Style', def: 1, opts: [['Diagram', 'Clean lines'], ['Illustration', 'Shapes and colours'], ['Photo', 'Realistic render']] },
          { id: 'ratio', label: 'Format', def: 1, opts: [['1:1', 'Square'], ['4:3', 'Classic'], ['16:9', 'Widescreen']] },
          { id: 'n', label: 'Quantity', def: 1, opts: [['1 image', 'A single version'], ['2 variants', 'To compare'], ['4 variants', 'Wide choice']] }] },
      // Entrée spéciale : ouvre le modal « Tâche planifiée » (rendu par
      // KbTaskModal, pas par KbArtifactForm) — cf. branche dans KbArtifactSelector.
      { type: 'task', label: 'Scheduled task', desc: 'A fresh session at a fixed time', iconSvg: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M12 6v6l4 2', color: '#5686fe', tint: 'rgba(139,92,246,0.18)', ink: '#bbacf2' }
    ]

    // The catalog above is written in English (decision D1); its French twin is in KB_FR_EN and `kbe` picks the one for the language.

    // ── Panneau formulaire (composant interne) ────────────────────────
    const KbArtifactForm = ({ catalog, onClose }) => {
      const t = catalog
      const valsInit = {}; (t.params || []).forEach((p) => { valsInit[p.id] = p.def })
      const [vals, setVals] = React.useState(valsInit)
      const [phase, setPhase] = React.useState('brief') // brief | sending
      const setParam = (id, v) => setVals((prev) => Object.assign({}, prev, { [id]: v }))

      const buildPrompt = () => {
        const parts = (t.params || []).map((p) => {
          const opt = p.opts[vals[p.id]] || p.opts[0]
          const o = Array.isArray(opt) ? opt[0] : String(opt)
          return kbe(o).toLowerCase()
        })
        return '/' + t.skillName + kbt('art.prompt.build') + kbe(t.label).toLowerCase() + ' — ' + parts.join(', ') + '.'
      }

      const doGenerate = () => {
        setPhase('sending')
        const prompt = buildPrompt()
        try { kbPrefillDraft(prompt) } catch (e) {}
        // Envoyer après un court délai pour que setDraft ait le temps de prendre
        try { timerSvc.timeout(() => {
          try {
            const ce = document.querySelector('[contenteditable="true"]')
            if (ce !== null && ce !== undefined) {
              ce.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }))
            }
          } catch (e2) {}
          onClose()
        }, 300) } catch (e) { onClose() }
      }

      if (phase === 'sending') {
        return h('div', { className: 'kaf-root' },
          h('div', { className: 'kaf-skel' },
            h('div', { className: 'kaf-skel-bar', style: { background: t.color + '40' } }),
            h('div', { className: 'kaf-skel-line', style: { background: t.color + '25', animationDelay: '.2s' } }),
            h('div', { className: 'kaf-skel-line short', style: { background: t.color + '25', animationDelay: '.4s' } }),
            h('div', { className: 'kaf-skel-block', style: { background: t.color + '20', animationDelay: '.6s' } })),
          h('div', { className: 'kaf-gen-row' },
            h('span', { className: 'kaf-gen-label' }, kbt('art.sending')),
            h('span', { className: 'kaf-gen-step' }, kbe((t.steps || [])[0] || ''))))
      }

      return h('div', { className: 'kaf-root' },
        // Header
        h('div', { className: 'kaf-header' },
          h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: t.color, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: t.iconSvg })),
          h('span', { className: 'kaf-title' }, kbe(t.label)),
          h('span', { className: 'kaf-badge' }, kbe(t.label) + ' · Beta'),
          h('button', { type: 'button', className: 'kaf-close', onClick: onClose, 'aria-label': kbt('kbui.close') },
            h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M6 6l12 12M18 6L6 18' })))),
        // Params
        h('div', { className: 'kaf-params' },
          (t.params || []).map((p) =>
            h('div', { className: 'kaf-param', key: p.id },
              h('div', { className: 'kaf-plabel' }, kbe(p.label)),
              h('div', { className: 'kaf-popts' },
                p.opts.map((opt, i) => {
                  const sel = vals[p.id] === i
                  return h('button', {
                    type: 'button', key: i,
                    className: 'kaf-opt' + (sel ? ' kaf-opt-sel' : ''),
                    style: sel ? { borderColor: t.color, background: t.color + '18' } : {},
                    onClick: () => setParam(p.id, i)
                  },
                    h('span', { className: 'kaf-opt-main' }, kbe(Array.isArray(opt) ? opt[0] : String(opt))),
                    (Array.isArray(opt) && opt[1]) ? h('span', { className: 'kaf-opt-sub' }, kbe(opt[1])) : null)
                }))))),
        // Tokens récap
        h('div', { className: 'kaf-tokens' },
          (t.params || []).map((p) => {
            const opt = p.opts[vals[p.id]] || p.opts[0]
            const txt = kbe(Array.isArray(opt) ? opt[0] : String(opt))
            return h('span', { key: p.id, className: 'kaf-token', style: { borderColor: t.color, color: t.color } }, txt)
          })),
        // Bouton Générer
        h('button', { type: 'button', className: 'kaf-submit', style: { background: t.color, color: kbOnColor(t.color) }, onClick: doGenerate },
          h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M12 5v14M5 12h14' })),
          kbt('art.generate') + kbe(t.label).toLowerCase()))
    }

    // ── Sélecteur principal ───────────────────────────────────────────
    const KbArtifactSelector = () => {
      const [menuOpen, setMenuOpen] = React.useState(false)
      const [activeType, setActiveType] = React.useState(null) // null = menu, object = formulaire
      const rootRef = React.useRef(null)
      React.useEffect(() => {
        if (!menuOpen && activeType === null) return undefined
        const handler = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) { setMenuOpen(false); setActiveType(null) } }
        document.addEventListener('mousedown', handler)
        return () => document.removeEventListener('mousedown', handler)
      }, [menuOpen, activeType])

      const pickType = (t) => { setMenuOpen(false); setActiveType(t) }
      const closeForm = () => setActiveType(null)
      const [taskSaved, setTaskSaved] = React.useState(null)
      const isTask = activeType !== null && activeType.type === 'task'

      return h('div', { className: 'kas-root', ref: rootRef },
        h('button', { type: 'button', className: 'kas-btn' + (menuOpen || activeType !== null ? ' kas-open' : ''), 'aria-label': kbt('art.selector.create'), title: kbt('art.selector.create'), onClick: () => { if (activeType !== null) { setActiveType(null) } else { setMenuOpen(!menuOpen) } } },
          h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M12 5v14M5 12h14' }))),
        // Menu de sélection de type
        (menuOpen && activeType === null) ? h('div', { className: 'kas-menu' },
          h('div', { className: 'kas-menu-title' }, kbt('art.selector.create')),
          h('div', { className: 'kas-grid' }, KB_ARTIFACT_CATALOG.map((t) =>
            h('button', { type: 'button', key: t.type, className: 'kas-item', title: kbe(t.label) + ' — ' + kbe(t.desc), onClick: () => pickType(t) },
              h('div', { className: 'kas-icon', style: { background: (t.tint !== undefined ? t.tint : t.color + '22'), '--kas-ink': (t.ink !== undefined ? t.ink : t.color) } },
                h('svg', { width: 17, height: 17, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: t.iconSvg }))),
              h('div', { className: 'kas-info' }, h('span', { className: 'kas-label' }, kbe(t.label)), h('span', { className: 'kas-desc' }, kbe(t.desc))))))
        ) : null,
        // Panneau formulaire instantané (le type « task » rend le modal Tâches)
        (activeType !== null && !isTask) ? h('div', { className: 'kas-form-panel' },
          h(KbArtifactForm, { catalog: activeType, onClose: closeForm })
        ) : null,
        (isTask) ? h(KbTaskModal, { task: null, onClose: closeForm, onSaved: (m) => { setActiveType(null); setTaskSaved(m || kbe('Scheduled task saved.')) } }) : null,
        (taskSaved !== null && activeType === null) ? h('div', { className: 'kas-form-panel', style: { width: 'auto', padding: '10px 14px', fontSize: '13px', color: 'var(--dsw-alias-state-success-primary)' } }, '✓ ' + taskSaved) : null)
    }

    const KB_ARTIFACT_SELECTOR_CSS = '.kas-root{position:relative;display:inline-flex;align-items:center}.kas-btn{width:28px;height:28px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);display:flex;align-items:center;justify-content:center;cursor:pointer;transition:all .15s;padding:0}.kas-btn:hover,.kas-btn.kas-open{border-color:var(--dsw-alias-brand-primary,#5563d6);background:color-mix(in srgb,#5563d6 14%,transparent)}.kas-menu{position:absolute;left:0;bottom:calc(100% + 8px);box-sizing:border-box;width:460px;padding:10px 10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 12px 32px rgba(0,0,0,.24);display:flex;flex-direction:column;z-index:20;animation:kas-rise .18s ease}@keyframes kas-rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}.kas-menu-title{padding:4px 8px 10px;font-size:12.5px;font-weight:500;color:var(--dsw-alias-label-secondary)}.kas-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 6px;padding:0 2px}.kas-item{display:flex;align-items:center;gap:11px;padding:6px 8px;border-radius:10px;border:none;background:transparent;text-align:left;width:100%;cursor:pointer;transition:background .12s;color:var(--dsw-alias-label-primary)}.kas-item:hover{background:var(--dsw-alias-bg-layer-2)}.kas-icon{width:32px;height:32px;border-radius:8px;display:flex;align-items:center;justify-content:center;flex:none;color:var(--kas-ink)}body:not([data-ds-dark-theme]) .kas-icon{color:color-mix(in srgb,var(--kas-ink) 40%,var(--dsw-alias-label-primary))}body:not([data-ds-dark-theme]) .kas-icon svg{filter:brightness(.5)}.kas-info{display:flex;flex-direction:column;gap:1px;min-width:0}.kas-label{font-size:14px;font-weight:600;line-height:17px}.kas-desc{font-size:12.5px;line-height:14px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      // Panneau formulaire
      '.kas-form-panel{position:absolute;left:0;bottom:calc(100% + 8px);width:380px;max-height:420px;overflow-y:auto;padding:16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 8px 24px rgba(0,0,0,.18);z-index:20;animation:kas-rise .18s ease}' +
      '.kaf-root{display:flex;flex-direction:column;gap:14px}' +
      '.kaf-header{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:500}' +
      '.kaf-title{color:var(--dsw-alias-label-primary)}' +
      '.kaf-badge{font-size:10.5px;font-weight:500;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);border-radius:5px;padding:1px 6px;margin-left:auto}' +
      '.kaf-close{width:24px;height:24px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}.kaf-close:hover{background:var(--dsw-alias-bg-layer-2)}' +
      '.kaf-params{display:flex;flex-direction:column;gap:12px}' +
      '.kaf-param{display:flex;flex-direction:column;gap:6px}' +
      '.kaf-plabel{font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary)}' +
      '.kaf-popts{display:flex;gap:6px;flex-wrap:wrap}' +
      '.kaf-opt{padding:6px 10px;border:1.5px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);font-size:12px;cursor:pointer;transition:all .12s;display:flex;flex-direction:column;gap:1px;min-width:80px;text-align:left;color:var(--dsw-alias-label-primary)}' +
      '.kaf-opt:hover{border-color:var(--dsw-alias-border-l2)}' +
      '.kaf-opt-sel{font-weight:500}' +
      '.kaf-opt-main{font-size:12px}' +
      '.kaf-opt-sub{font-size:10.5px;color:var(--dsw-alias-label-secondary)}' +
      '.kaf-tokens{display:flex;flex-wrap:wrap;gap:6px}' +
      '.kaf-token{height:22px;padding:0 8px;border-radius:6px;font-size:11.5px;font-weight:500;display:flex;align-items:center;border:1.5px solid}' +
      '.kaf-submit{width:100%;height:34px;border:none;border-radius:8px;font-size:13px;font-weight:500;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;transition:opacity .15s}.kaf-submit:hover{opacity:.88}' +
      '.kaf-skel{width:100%;height:120px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);overflow:hidden;padding:14px;display:flex;flex-direction:column;gap:8px}' +
      '.kaf-skel>*{border-radius:5px;animation:kaf-pulse 1.5s ease infinite}' +
      '.kaf-skel-bar{height:12px;width:40%;background:var(--dsw-alias-border-l1)}' +
      '.kaf-skel-line{height:8px;width:85%;background:var(--dsw-alias-border-l1)}' +
      '.kaf-skel-line.short{width:60%}' +
      '.kaf-skel-block{height:28px;width:100%;background:var(--dsw-alias-border-l1);border-radius:7px}' +
      '@keyframes kaf-pulse{0%,100%{opacity:.35}50%{opacity:.75}}' +
      '.kaf-gen-row{display:flex;justify-content:space-between;font-size:11.5px;color:var(--dsw-alias-label-secondary)}' +
      '.kaf-gen-label{font-weight:500;color:var(--dsw-alias-label-primary)}'
    ctx.effect(() => styles.insert(KB_ARTIFACT_SELECTOR_CSS), 'kybers: artifact picker styles');
    ctx.effect(() => slots.inject('conversation.input.right', () => slots.register(
      { name: 'conversation.input.right', id: 'kybernos-artifact-selector', order: 5 }, KbArtifactSelector)), 'kybers: artifact picker in the composer');

    // ── tarifs models.dev, récupérés côté client ─────────────────────────────
    // Le host passe par le service `web.fetch`, bridé à 100 000 caractères par
    // `dsh-web-fetch-http` (maxBodyChars: 1e5). Le JSON de models.dev en fait
    // ~4 696 749 : il n'arrive jamais entier et `JSON.parse` échoue, d'où
    // « Expected double-quoted property name in JSON at position 100000 ».
    // Le navigateur n'a pas ce plafond. On met en cache l'index réduit, pas le
    // JSON brut : ~4,7 Mo ne tiennent pas dans localStorage.
    const KBPRICE_URL = 'https://models.dev/api.json'
    const KBPRICE_KEY = 'kybernos.pricing.v2'
    const KBPRICE_TTL_MS = 86400000
    const kbPrices = { status: 'idle', index: null, fetchedAt: null, error: null, providers: 0, source: null }
    let kbPriceSubs = []
    const kbPriceIndexFrom = (json) => {
      const index = {}
      if (json === null || json === undefined || typeof json !== 'object') return index
      for (const pid of Object.keys(json)) {
        const p = json[pid]
        if (p === null || typeof p !== 'object' || p.models === null || typeof p.models !== 'object') continue
        const models = {}
        for (const mid of Object.keys(p.models)) {
          const m = p.models[mid]
          const c = (m !== null && typeof m === 'object') ? m.cost : null
          if (c === null || typeof c !== 'object') continue
          const num = (v) => (typeof v === 'number' && isFinite(v) === true ? v : null)
          if (num(c.input) === null && num(c.output) === null) continue
          const mods = (m.modalities !== null && typeof m.modalities === 'object') ? m.modalities : null
          const lim = (m.limit !== null && typeof m.limit === 'object') ? m.limit : null
          const bool = (v) => (v === true ? true : (v === false ? false : null))
          models[String(mid).toLowerCase()] = {
            in: num(c.input), out: num(c.output), cr: num(c.cache_read), cw: num(c.cache_write),
            mods: mods !== null ? { input: Array.isArray(mods.input) ? mods.input.map(String) : null, output: Array.isArray(mods.output) ? mods.output.map(String) : null } : null,
            caps: { tool: bool(m.tool_call), reasoning: bool(m.reasoning), attach: bool(m.attachment), structured: bool(m.structured_output), temperature: bool(m.temperature), open: bool(m.open_weights) },
            ctx: num(lim === null ? null : lim.context), maxOut: num(lim === null ? null : lim.output),
            knowledge: typeof m.knowledge === 'string' ? m.knowledge : null,
            released: typeof m.release_date === 'string' ? m.release_date : null,
          }
        }
        index[String(pid).toLowerCase()] = models
      }
      return index
    }
    const kbPricesLoad = () => {
      if (kbPrices.status === 'ok' || kbPrices.status === 'failed') return Promise.resolve(kbPrices)
      if (kbPrices.status === 'loading') return new Promise((res) => { kbPriceSubs.push(res) })
      try {
        if (typeof localStorage !== 'undefined' && localStorage !== null) {
          const raw = localStorage.getItem(KBPRICE_KEY)
          if (raw !== null && raw !== undefined) {
            const c = JSON.parse(raw)
            if (c !== null && typeof c === 'object' && typeof c.at === 'number' && (Date.now() - c.at) < KBPRICE_TTL_MS && c.index !== undefined && c.index !== null) {
              kbPrices.status = 'ok'; kbPrices.index = c.index; kbPrices.fetchedAt = c.at
              kbPrices.providers = typeof c.providers === 'number' ? c.providers : 0; kbPrices.source = 'cache locale'
              return Promise.resolve(kbPrices)
            }
          }
        }
      } catch (e) { /* cache illisible ou absent */ }
      kbPrices.status = 'loading'
      const p = new Promise((res) => { kbPriceSubs.push(res) })
      fetch(KBPRICE_URL, { method: 'GET' })
        .then((r) => { if (r === null || r === undefined || r.ok !== true) throw new Error('HTTP ' + String(r === null || r === undefined ? '?' : r.status)); return r.json() })
        .then((json) => {
          const index = kbPriceIndexFrom(json)
          const nb = (json !== null && typeof json === 'object') ? Object.keys(json).length : 0
          kbPrices.status = 'ok'; kbPrices.index = index; kbPrices.fetchedAt = Date.now()
          kbPrices.providers = nb; kbPrices.source = 'models.dev'; kbPrices.error = null
          try {
            if (typeof localStorage !== 'undefined' && localStorage !== null) {
              localStorage.setItem(KBPRICE_KEY, JSON.stringify({ at: kbPrices.fetchedAt, index: index, providers: nb }))
            }
          } catch (e) { /* quota */ }
          for (const fn of kbPriceSubs.slice()) { try { fn(kbPrices) } catch (e) { /* abonne mort */ } }
        })
        .catch((e) => {
          kbPrices.status = 'failed'; kbPrices.error = String(e !== null && e !== undefined && e.message !== undefined ? e.message : e)
          for (const fn of kbPriceSubs.slice()) { try { fn(kbPrices) } catch (e2) { /* abonne mort */ } }
        })
      return p
    }
    const kbPriceOf = (provider, model) => {
      const idx = kbPrices.index
      if (idx === null || idx === undefined) return null
      const m = String(model === null || model === undefined ? '' : model).toLowerCase()
      const p = String(provider === null || provider === undefined ? '' : provider).toLowerCase()
      if (m.length === 0) return null
      const direct = idx[p]
      if (direct !== undefined && direct !== null && direct[m] !== undefined) return direct[m]
      for (const pid of Object.keys(idx)) { if (idx[pid][m] !== undefined) return idx[pid][m] }
      return null
    }
    // Scores Artificial Analysis : servis par la route hôte /kybernos/aa
    // SEULEMENT si AA_API_KEY est configurée — sinon la carte ne s'affiche pas.
    const kbAa = { status: 'idle', models: null }
    const kbAaLoad = () => {
      if (kbAa.status !== 'idle') return Promise.resolve(kbAa)
      kbAa.status = 'loading'
      const apply = (res) => {
        if (res !== null && res !== undefined && res.ok === true && res.models !== null && typeof res.models === 'object') {
          kbAa.status = 'ok'; kbAa.models = res.models
        } else {
          kbAa.status = 'absent'; kbAa.models = null
        }
        return kbAa
      }
      try {
        return fetch(kbApiBase() + '/aa')
          .then((r) => (r !== null && r !== undefined && r.ok === true ? r.json() : null))
          .then((j) => apply(j))
          .catch(() => { kbAa.status = 'absent'; kbAa.models = null; return kbAa })
      } catch (e) { kbAa.status = 'absent'; kbAa.models = null; return Promise.resolve(kbAa) }
    }
    const kbAaOf = (model) => {
      if (kbAa.models === null) return null
      const mid = String(model === null || model === undefined ? '' : model).toLowerCase().replace(/_/g, '-')
      if (mid.length === 0) return null
      const direct = kbAa.models[mid]
      if (direct !== null && direct !== undefined) return direct
      return null
    }

    // ── decoration of the native side menu ───────────────────────────────────
    // DSH's workspace model carries neither an icon nor a colour (registry
    // `~/.dsh/storages/workspace.json`: path, title, sessionIds, dates) and the
    // menu row draws a hard-coded SVG folder. The plugin writes its settings
    // to `.kyber-workspaces.json`, which this menu does not read: this DOM
    // graft is the only way, without changing DSH itself.
    const kbKebab = (k) => String(k).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
    const kbWsUiByName = () => {
      const out = {}
      const ui = (state.data !== null && state.data !== undefined && state.data.workspaceUi !== null && state.data.workspaceUi !== undefined && typeof state.data.workspaceUi === 'object') ? state.data.workspaceUi : {}
      for (const id of Object.keys(ui)) {
        const u = ui[id]
        if (u === null || u === undefined || typeof u !== 'object') continue
        if (typeof u.name === 'string' && u.name.length > 0) out[u.name.trim().toLowerCase()] = u
      }
      return out
    }
    let kbDecorLast = 0
    // The rows of the native side menu belong to the React reconciler.
    // Replacing their children (innerHTML / replaceChildren) made the next render
    // of the row throw « Failed to execute 'removeChild' … not a child of this
    // node »: React then unmounted the tree and the list of workspaces vanished
    // until the page was reloaded. This graft therefore NEVER touches the children:
    //   - the tint goes through `style.color` — the native folder is drawn with
    //     fill="currentColor", so it follows the slot's colour;
    //   - the custom icon is painted as a `background-image` (SVG data URI) and
    //     the native folder is hidden by a CSS rule set once, triggered by the
    //     slot's `data-kb-glyph` attribute.
    // `data-kb-paint`, `data-kb-glyph` and `data-kb-live` are our attributes: React
    // neither writes nor clears them, so they survive its renders.
    const KB_SIDEBAR_GLYPH_CSS = '[data-kb-glyph="1"]>svg{display:none!important}'
    // The dot of a folder row whose chats run or have delivered (green; amber when one waits for the person), on the folder icon's corner. Set by ATTRIBUTE
    // (`data-kb-live`), which React never rewrites, like the glyph above.
    const KB_SIDEBAR_LIVE_CSS = '[data-kb-live]>[class*="folder"]{position:relative}' +
      '[data-kb-live]>[class*="folder"]::after{content:"";position:absolute;top:0;inset-inline-end:-3px;width:8px;height:8px;border-radius:50%;pointer-events:none;background:var(--dsw-alias-state-success-primary,#22c55e)}' +
      '[data-kb-live="warning"]>[class*="folder"]::after{background:var(--dsw-alias-state-warning-primary,#f59e0b)}'
    const kbCssToken = (v) => String(v).replace(/[^A-Za-z0-9#%.,()\- ]/g, '')
    const kbSlotInk = (el) => {
      try {
        const win = (typeof window === 'undefined' || window === null) ? null : window
        if (win !== null && typeof win.getComputedStyle === 'function') {
          const v = win.getComputedStyle(el).color
          if (typeof v === 'string' && v.length > 0 && v !== 'rgba(0, 0, 0, 0)') return kbCssToken(v)
        }
      } catch (e) { /* pas de getComputedStyle */ }
      return '#98a0b3'
    }
    // `nodes` vient de icons.json : [[tag, props], …] avec des clés de props
    // React (strokeWidth) ; l'API SVG attend les mêmes noms en kebab-case.
    const kbIconGlyphUrl = (nodes, size, ink) => {
      const bits = []
      for (const el of (Array.isArray(nodes) === true ? nodes : [])) {
        if (el === null || el === undefined) continue
        const tag = String(el[0] || 'path')
        const pr = (el[1] !== null && el[1] !== undefined && typeof el[1] === 'object') ? el[1] : {}
        const attrs = []
        for (const k of Object.keys(pr)) {
          if (k === 'key') continue
          const v = pr[k]
          if (typeof v !== 'string' && typeof v !== 'number') continue
          attrs.push(kbKebab(k) + '="' + String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;') + '"')
        }
        bits.push('<' + tag + (attrs.length > 0 ? ' ' + attrs.join(' ') : '') + '/>')
      }
      if (bits.length === 0) return null
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + String(size) + '" height="' + String(size) + '" viewBox="0 0 24 24" fill="none" stroke="' + String(ink) + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + bits.join('') + '</svg>'
      return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")'
    }
    const kbDecorateSidebar = () => {
      try {
        if (typeof document === 'undefined' || document === null || document.body === null) return
        const now = Date.now()
        if (now - kbDecorLast < 400) return
        kbDecorLast = now
        const rows = document.querySelectorAll('[class*="projectRow"]')
        if (rows.length === 0) return
        const map = kbWsUiByName()
        const live = kbLiveWorkspaces()
        for (const row of rows) {
          // A chat that works or has delivered: its folder says so, folded or not (the chat rows are not in the DOM while it is folded).
          const rowKey = String(row.getAttribute('data-row-key') || '')
          const liveState = rowKey.indexOf('workspace:') === 0 ? live.get(rowKey.slice('workspace:'.length)) : undefined
          if (liveState === undefined) { if (row.hasAttribute('data-kb-live') === true) row.removeAttribute('data-kb-live') }
          else if (row.getAttribute('data-kb-live') !== liveState) row.setAttribute('data-kb-live', liveState)
          const slot = row.querySelector('[class*="folder"]')
          if (slot === null || slot === undefined) continue
          const label = String(row.textContent === null || row.textContent === undefined ? '' : row.textContent).trim().toLowerCase()
          const u = map[label]
          const icon = (u !== undefined && typeof u.icon === 'string' && u.icon.length > 0) ? u.icon : null
          const color = (u !== undefined && typeof u.color === 'string' && u.color.length > 0) ? u.color : null
          // We key on what IS painted, not on what is wanted: the icon catalogue
          // arrives late, so a key based on the wish alone froze the native folder
          // and the custom icon never appeared.
          const nodes = (icon !== null && Array.isArray(kbIconCache[icon]) === true) ? kbIconCache[icon] : null
          const want = (color === null ? '' : color) + '|' + (nodes === null ? '' : icon)
          if (slot.getAttribute('data-kb-paint') === want) continue
          slot.setAttribute('data-kb-paint', want)
          slot.style.color = color === null ? '' : color
          const clear = () => { slot.removeAttribute('data-kb-glyph'); slot.style.backgroundImage = '' }
          if (nodes === null) { clear(); continue }
          const url = kbIconGlyphUrl(nodes, 16, color === null ? kbSlotInk(slot) : color)
          if (url === null) { clear(); continue }
          slot.style.backgroundImage = url
          slot.style.backgroundRepeat = 'no-repeat'
          slot.style.backgroundPosition = 'center'
          slot.style.backgroundSize = '16px 16px'
          slot.setAttribute('data-kb-glyph', '1')
        }
      } catch (e) { /* native menu absent or rebuilt */ }
    }
    ctx.effect(() => {
      let stopped = false
      let obs = null
      let offStatus = null
      // A chat starts, stops, asks or finishes: the folder dot follows at once (no wait for the 1.5 s pass). Subscribed on the first pass that finds the service.
      const watchStatus = () => {
        if (offStatus !== null) return
        const src = kbPinsStatusSource()
        if (src === null) return
        try { const off = src.subscribe(() => { kbDecorLast = 0; tick() }); offStatus = typeof off === 'function' ? off : () => {} } catch (e) { offStatus = null }
      }
      const tick = () => { if (stopped !== true) { watchStatus(); kbDecorateSidebar() } }
      // One global rule: it hides the native SVG folder of the row whose custom
      // icon we paint. The svg stays in the DOM, so React keeps managing it normally.
      const killGlyphCss = styles.insert(KB_SIDEBAR_GLYPH_CSS)
      const killLiveCss = styles.insert(KB_SIDEBAR_LIVE_CSS)
      kbLoadIconNodes()
      tick()
      let iv = null
      try { iv = setInterval(tick, 1500) } catch (e) { iv = null }
      try { obs = new MutationObserver(tick); obs.observe(document.body, { childList: true, subtree: true }) } catch (e) { obs = null }
      return () => {
        stopped = true
        try { killGlyphCss() } catch (e) { /* already removed */ }
        try { killLiveCss() } catch (e) { /* already removed */ }
        try { if (offStatus !== null) offStatus() } catch (e) { /* already unsubscribed */ }
        try { if (iv !== null) clearInterval(iv) } catch (e) { /* already cleared */ }
        try { if (obs !== null) obs.disconnect() } catch (e) { /* already disconnected */ }
      }
    }, 'kybernos: side menu decoration (icons)');

    // ── chargement initial : attend la session courante (auto-restauration) ──
    ctx.effect(() => {
      let stopped = false
      let cancel = null
      const attempt = () => {
        if (stopped === true) return
        let cur = null
        try { cur = kbCurrentSessionId() } catch (e) { cur = null }
        if (typeof cur === 'string' && cur.length > 0) {
          activeSid = cur
          // Le menu lateral charge au montage SANS identifiant (aucune session
          // connue a cet instant) : le host resout alors l'equipe live a vide
          // (`team.members: []`) et `usage.sessionCount` reste a 0. Comme
          // `state.data` n'est plus nul, plus personne ne rechargeait. On
          // rejoue donc le chargement des qu'une session est connue et que la
          // charge utile en cours n'en portait pas.
          const sansSession = (state.data !== null && state.data !== undefined && (state.data.sessionId === null || state.data.sessionId === undefined))
          if ((state.data === null || sansSession === true) && state.loading === false) load(cur)
          const gotKybers = (state.data !== null && Array.isArray(state.data.roots) === true && state.data.roots.some((r) => Array.isArray(r.kybers) === true && r.kybers.length > 0))
          if (gotKybers === true && sansSession === false) return
        }
        try { cancel = timerSvc.timeout(attempt, 4000) } catch (e) { stopped = true }
      }
      attempt()
      return () => { stopped = true; try { if (cancel !== null && typeof cancel === 'function') cancel() } catch (e) { } }
    }, 'kybernos: initial load');
    // ── rechargement au changement de session (menu global, hors onglet) ───
    ctx.effect(() => {
      try {
        const sSvc = ctx.get('sessions')
        const list = (sSvc !== null && sSvc !== undefined) ? sSvc.list : null
        if (list === null || list === undefined || typeof list.subscribe !== 'function') return undefined
        let lastSid = null
        // Meme piege que plus haut : `snap.current` n'existe pas dans cette
        // version, donc le menu ne se rechargeait jamais en changeant de session.
        try { lastSid = kbCurrentSessionId() } catch (e) { lastSid = null }
        return list.subscribe(() => {
          let cur = null
          try { cur = kbCurrentSessionId() } catch (e) { cur = null }
          if (typeof cur === 'string' && cur.length > 0 && cur !== lastSid) {
            lastSid = cur
            activeSid = cur
            try { load() } catch (e) { /* rechargement impossible */ }
          }
        })
      } catch (e) { return undefined }
    }, 'kybernos: reload on session change');


    const RunCard = () => {
      const s = useStore();
      React.useEffect(() => {
        if (state.data === null && state.loading === false) load();
      }, []);
      const sum = s.data !== null ? s.data.summary : null;
      let sub = kbe('reading the team files…');
      if (s.error !== null) sub = kbe('error: ') + s.error;
      else if (sum !== null && sum !== undefined) {
        sub = sum.kybers + ' AI agent teams · ' + sum.roles + kbt('kbui.frag.agents2') + sum.ok + kbe(' probed models OK · ') + sum.fail + kbe(' failed · ') + sum.declared + kbe(' not probed · ') + sum.absent + ' absents';
      }
      return h('div', { className: 'kb2-run' },
        h('div', { className: 'kb2-run-main' },
          h('div', { className: 'kb2-run-title' }, kbe('AI Agent Teams · budget & crew')),
          h('div', { className: 'kb2-run-sub' }, sub)),
        h('button', { type: 'button', className: 'kb2-runbtn', onClick: openPanel }, kbe('Open the sidebar')));
    };

