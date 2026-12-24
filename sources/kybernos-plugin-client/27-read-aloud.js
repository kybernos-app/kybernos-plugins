    // ── L'ARRET de la lecture, tenu ICI et pas seulement dans le bouton
    // Le bouton d'un message ne sert que tant qu'on le voit : la lecture
    const kbttsArret = { courant: null, abonnes: new Set() }
    const kbttsPublier = (fn) => {
      kbttsArret.courant = fn
      const vus = Array.from(kbttsArret.abonnes)
      for (let i = 0; i < vus.length; i++) { try { vus[i]() } catch (e) { /* abonne demonte */ } }
    }
    const KBTTS_RTL = ['ar', 'he', 'fa', 'ur']
    const KBTTS_ESSAI = {
      fr: 'Bonjour. Je suis la voix de Kybernos, ton assistant.',
      en: 'Hello. I am the Kybernos voice, your assistant.',
      ar: 'مرحبا. أنا صوت كايبرنوس، مساعدك.',
      es: 'Hola. Soy la voz de Kybernos, tu asistente.',
      de: 'Hallo. Ich bin die Stimme von Kybernos, Ihr Assistent.',
      it: 'Ciao. Sono la voce di Kybernos, il tuo assistente.',
      pt: 'Ola. Sou a voz do Kybernos, o seu assistente.',
    }
    const kbttsTexte = (lg) => (typeof KBTTS_ESSAI[lg] === 'string' ? KBTTS_ESSAI[lg] : KBTTS_ESSAI.en)
    const kbttsDir = (lg) => (KBTTS_RTL.indexOf(lg) >= 0 ? 'rtl' : 'ltr')
    const kbttsConfidentialite = (txt) => txt.indexOf('Stays on this Mac') >= 0 ? kbe('Stays on this Mac. Nothing leaves it.') : (txt.indexOf('Stays on this computer') >= 0 ? kbe('Stays on this computer. Nothing leaves it.') : (txt.indexOf('sent to Microsoft') >= 0 ? kbe('The reply text is sent to Microsoft to be synthesized.') : (txt.indexOf('sent to the provider of the model') >= 0 ? kbe('The reply text is sent to the provider of the model you choose, with the key already set up in AI Providers and Models.') : txt)))
    const kbttsOctets = (n) => {
      const v = typeof n === 'number' && n > 0 ? n : 0
      if (v < 1024) return v + ' B'
      if (v < 1048576) return Math.round(v / 1024) + ' KB'
      return (v / 1048576).toFixed(v < 10485760 ? 1 : 0) + ' MB'
    }
    // Why the dictation is not ready, in the language of the page (A2-05). The host sends a CODE (`reasonCode`) and an English `reason`; the page words the
    // code itself, so no host sentence, internal key name or environment variable reaches the screen. An unknown code shows the English reason.
    const kbvReasonText = (asr, fallback) => {
      if (asr === null || asr === undefined) return fallback
      const key = ({ 'no-credentials-service': 'voice.reason.nocreds', 'no-key': 'voice.reason.nokey', 'credentials-error': 'voice.reason.credserror', quota: 'voice.reason.quota' })[asr.reasonCode]
      if (key !== undefined) return kbt(key)
      return typeof asr.reason === 'string' && asr.reason !== '' ? asr.reason : fallback
    }
    // Every call tells the host the interface language (2 letters), so a voice nobody chose yet speaks the language the person reads in (A2-04).
    const kbttsLangueUi = () => kbLocaleTag().split('-')[0]
    const kbttsAppel = async (chemin, options) => {
      try {
        const o = Object.assign({}, options)
        o.headers = Object.assign({}, options !== undefined && options !== null ? options.headers : undefined, { 'x-kb-ui-lang': kbttsLangueUi() })
        const res = await fetch(KBTTS_ROUTE + chemin, o)
        let corps = null
        try { corps = await res.json() } catch (e) { corps = null }
        return { status: res.status, corps: corps, reseau: null }
      } catch (e) {
        return { status: 0, corps: null, reseau: kbvErrText(e) }
      }
    }
    // Langues d'un moteur : `langs` quand l'hote le fournit (Supertonic-3 a des
    // voix multilingues sans langue propre), sinon l'union des voix.
    const kbttsLangues = (moteur) => {
      if (moteur === null || moteur === undefined) return []
      if (Array.isArray(moteur.langs) === true && moteur.langs.length > 0) return moteur.langs.slice()
      const vues = []
      const voix = Array.isArray(moteur.voices) === true ? moteur.voices : []
      for (const v of voix) { if (v !== null && typeof v.lang === 'string' && v.lang !== '' && vues.indexOf(v.lang) < 0) vues.push(v.lang) }
      return vues
    }
    const kbttsVoix = (moteur, lg) => {
      if (moteur === null || moteur === undefined) return []
      const voix = Array.isArray(moteur.voices) === true ? moteur.voices : []
      return voix.filter((v) => v === null || typeof v.lang !== 'string' || v.lang === '' ? true : v.lang === lg)
    }
    // ── lecture automatique : ce qu'on lit, et ce qu'on ne relit JAMAIS
    // Un message deja present a l'ouverture (ou a l'arrivee dans un thread) est
    // de l'historique : on le marque comme vu sans le lire. Seul un message
    // apparu APRES coup, dans le thread deja affiche, est lu — et un seul, le
    // plus recent, meme si plusieurs se montent d'un coup.
    const kbttsVus = new Set()
    let kbttsAutoMemo = null
    let kbttsEpoque = Date.now()
    let kbttsThread = null
    let kbttsEnAttente = null
    let kbttsMinuteur = null
    const kbttsAutoActif = async () => {
      if (kbttsAutoMemo !== null) return kbttsAutoMemo === true
      const r = await kbttsAppel('/config', { headers: { accept: 'application/json' } })
      const b = r.corps
      kbttsAutoMemo = b !== null && b.ok === true && b.config !== null && b.config !== undefined && b.config.autoRead === true
      return kbttsAutoMemo === true
    }
    const kbttsCharger = async () => {
      const r = await kbttsAppel('/voices', { headers: { accept: 'application/json' } })
      const b = r.corps
      if (b === null || b.ok !== true) {
        return { ok: false, erreur: r.reseau !== null ? r.reseau : kbe('TTS host unavailable (') + r.status + ')', engines: [], config: null, cache: null }
      }
      kbttsAutoMemo = b.config !== null && b.config !== undefined && b.config.autoRead === true
      return {
        ok: true,
        erreur: null,
        engines: Array.isArray(b.engines) === true ? b.engines : [],
        config: b.config !== null && b.config !== undefined ? b.config : {},
        cache: b.cache !== null && b.cache !== undefined ? b.cache : {},
      }
    }
    const kbttsEnregistrer = async (patch) => {
      const r = await kbttsAppel('/config', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ patch: patch }) })
      const b = r.corps
      if (b === null || b.ok !== true) return null
      // Un reglage change : l'audio memorise ne correspond plus.
      kbttsAudio.clear()
      const cfg = b.config !== null && b.config !== undefined ? b.config : null
      if (cfg !== null) kbttsAutoMemo = cfg.autoRead === true
      return cfg
    }

    // ── action de message : « Read aloud »
    const KbttsBoutonLire = (props) => {
      const p = (props !== null && props !== undefined) ? props : {}
      const [etat, setEtat] = React.useState('repos')
      const [note, setNote] = React.useState(null)
      const boite = React.useRef(null)
      React.useEffect(() => () => {
        const el = boite.current
        if (el !== null && el !== undefined) { try { el.pause() } catch (e) { /* deja fini */ } }
        boite.current = null
        // Le message demonte (fil virtualise) : la pastille d'arret ne doit pas
        // rester affichee pour un audio qui n'existe plus.
        if (kbttsArret.courant === arreter) kbttsPublier(null)
      }, [])
      const arreter = () => {
        const el = boite.current
        if (el !== null && el !== undefined) { try { el.pause() } catch (e) { /* deja fini */ } }
        boite.current = null
        setEtat('repos')
        if (kbttsArret.courant === arreter) kbttsPublier(null)
      }
      const jouer = async () => {
        if (etat === 'chargement') return
        if (etat === 'lecture') { arreter(); return }
        // Une seule lecture a la fois : lancer un message coupe le precedent,
        // sinon la pastille d'arret ne saurait plus lequel arreter.
        const autre = kbttsArret.courant
        if (autre !== null && autre !== arreter) { try { autre() } catch (e) { /* deja arrete */ } }
        setEtat('chargement')
        setNote(null)
        const cle = String(p.messageId === null || p.messageId === undefined ? '' : p.messageId)
        let memo = kbttsAudio.get(cle)
        if (memo === undefined || memo === null) {
          const r = await kbttsAppel('/speak', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId: p.sessionId, messageId: p.messageId }),
          })
          const b = r.corps
          if (b === null || b.ok !== true) {
            setEtat('repos')
            setNote(typeof (b !== null ? b.error : null) === 'string' ? b.error : (r.reseau !== null ? r.reseau : 'synthesis unavailable'))
            return
          }
          memo = { audio: b.audio, moteur: b.engineName, repli: (b.fellBackFrom !== null && b.fellBackFrom !== undefined) ? b.fellBackFrom : null }
          kbttsAudio.set(cle, memo)
        }
        const el = new Audio(memo.audio)
        boite.current = el
        el.onended = () => { boite.current = null; setEtat('repos'); if (kbttsArret.courant === arreter) kbttsPublier(null) }
        el.onerror = () => { boite.current = null; setEtat('repos'); setNote('playback failed'); if (kbttsArret.courant === arreter) kbttsPublier(null) }
        try { await el.play() } catch (e) { boite.current = null; setEtat('repos'); setNote('playback blocked by the browser'); return }
        setEtat('lecture')
        kbttsPublier(arreter)
        if (memo.repli !== null) setNote('fallback: ' + String(memo.moteur))
      }
      React.useEffect(() => {
        const cle = String(p.messageId === null || p.messageId === undefined ? '' : p.messageId)
        const fil = p.sessionId === null || p.sessionId === undefined ? '' : String(p.sessionId)
        if (cle === '') return undefined
        // Changement de thread : tout ce qui suit est de l'historique.
        if (kbttsThread !== fil) { kbttsThread = fil; kbttsVus.clear(); kbttsEpoque = Date.now() }
        const dejaVu = kbttsVus.has(cle)
        kbttsVus.add(cle)
        // Historique, ou thread ouvert a l'instant : on ne lit pas tout seul.
        if (dejaVu === true || Date.now() - kbttsEpoque < 2500) return undefined
        let vivant = true
        kbttsEnAttente = { cle: cle, lancer: () => { if (vivant === true) jouer() } }
        if (kbttsMinuteur !== null) clearTimeout(kbttsMinuteur)
        kbttsMinuteur = setTimeout(() => {
          kbttsMinuteur = null
          const c = kbttsEnAttente
          kbttsEnAttente = null
          if (c === null) return
          kbttsAutoActif().then((actif) => { if (actif === true) c.lancer() })
        }, 700)
        return () => {
          vivant = false
          if (kbttsEnAttente !== null && kbttsEnAttente.cle === cle) kbttsEnAttente = null
        }
      }, [])
      const libelle = etat === 'chargement' ? 'Preparing…' : (etat === 'lecture' ? kbt('kbui.stop') : 'Read aloud')
      // Icône seule : dans la barre d'actions, les icônes du shell (copie,
      // pouces, partage) sont des boutons fantômes — une pilule étiquetée
      // cassait le rythme de la barre. Le libellé survit en tooltip.
      return h('div', { className: 'kbt-act', 'data-kb': 'read-aloud' },
        h('button', {
          type: 'button',
          className: 'kbt-btn kbt-btn-ico' + (etat === 'lecture' ? ' on' : ''),
          title: libelle,
          'aria-label': libelle,
          disabled: etat === 'chargement',
          onClick: jouer,
        },
          Icon(etat === 'lecture' ? 'square' : 'volume', 16)),
        (note === null ? null : h('span', { className: 'kbt-act-err', title: note }, note)))
    }

    // ── L'ARRET de « Read aloud », visible d'ou qu'on soit
    // Une pastille dans le dock du composer, affichee TANT QU'une lecture dure.
    // Le bouton du message fait la meme chose, mais il descend avec le fil :
    // en lecture automatique, on ne l'a plus sous les yeux.
    const KbttsArret = () => {
      const [, rafraichir] = React.useState(0)
      React.useEffect(() => {
        const f = () => rafraichir((n) => n + 1)
        kbttsArret.abonnes.add(f)
        return () => { kbttsArret.abonnes.delete(f) }
      }, [])
      if (kbttsArret.courant === null) return null
      const label = kbt('kbui.stop')
      return h('button', {
        type: 'button', className: 'kbt-stop', title: label + ' — Read aloud', 'aria-label': label,
        onClick: () => { const f = kbttsArret.courant; if (f !== null) f() },
      }, Icon('square', 13), h('span', null, label))
    }

    const KbttsReglages = () => {
      const [vue, setVue] = React.useState({ etat: 'chargement', engines: [], cache: null, erreur: null })
      const [moteur, setMoteur] = React.useState(null)
      const [langue, setLangue] = React.useState(kbttsLangueUi())
      const [voix, setVoix] = React.useState(null)
      const [texte, setTexte] = React.useState(null)
      const [vitesse, setVitesse] = React.useState(1)
      const [auto, setAuto] = React.useState(false)
      const [repli, setRepli] = React.useState('say')
      const [essai, setEssai] = React.useState({ etat: 'repos', msg: null, repli: null, duree: null })
      // (29/09) « Composer microphone » vit ici : à côté du moteur de synthèse.
      // Même réglage, même route (/kybernos-sessions/settings) — kbvSrcSet
      // écrit et republie, l'abonnement kbvSrc.subs rafraîchit la rangée.
      const [micro, setMicro] = React.useState({ value: kbvSrc.value, asr: kbvSrc.asr, known: kbvSrc.known })
      React.useEffect(() => {
        const f = () => setMicro({ value: kbvSrc.value, asr: kbvSrc.asr, known: kbvSrc.known })
        kbvSrc.subs.add(f)
        kbvSrcLoad()
        return () => { kbvSrc.subs.delete(f) }
      }, [])
      const boite = React.useRef(null)
      React.useEffect(() => {
        let mort = false
        kbttsCharger().then((r) => {
          if (mort === true) return
          const cfg = r.config !== null ? r.config : {}
          const moteurs = r.engines
          // Le moteur enregistre peut avoir disparu (desinstallation) : on
          // retombe sur le premier moteur utilisable.
          let choisi = moteurs.filter((e) => e.id === cfg.engine)[0]
          if (choisi === undefined) choisi = moteurs.filter((e) => e.ready === true)[0]
          if (choisi === undefined) choisi = moteurs[0]
          const ls = kbttsLangues(choisi)
          const lg = ls.indexOf(cfg.lang) >= 0 ? cfg.lang : (ls.length > 0 ? ls[0] : kbttsLangueUi())
          const vs = kbttsVoix(choisi, lg)
          const vx = vs.filter((v) => v.id === cfg.voice)[0]
          setVue({ etat: r.ok === true ? 'ok' : 'erreur', engines: moteurs, cache: r.cache, erreur: r.erreur })
          setMoteur(choisi !== undefined ? choisi.id : null)
          setLangue(lg)
          setVoix(vx !== undefined ? vx.id : (vs.length > 0 ? vs[0].id : null))
          setTexte(kbttsTexte(lg))
          setVitesse(typeof cfg.speed === 'number' ? cfg.speed : 1)
          setAuto(cfg.autoRead === true)
          setRepli(typeof cfg.fallback === 'string' && cfg.fallback !== '' ? cfg.fallback : 'say')
        })
        return () => {
          mort = true
          const el = boite.current
          if (el !== null && el !== undefined) { try { el.pause() } catch (e) { /* deja fini */ } }
        }
      }, [])
      const arreter = () => {
        const el = boite.current
        if (el !== null && el !== undefined) { try { el.pause() } catch (e) { /* deja fini */ } }
        boite.current = null
        setEssai((s) => Object.assign({}, s, { etat: 'repos' }))
      }
      const choisi = vue.engines.filter((e) => e.id === moteur)[0]
      const langues = kbttsLangues(choisi)
      const voixDispo = kbttsVoix(choisi, langue)
      const choisirMoteur = (e) => {
        if (e.ready !== true || e.id === moteur) return
        arreter()
        const ls = kbttsLangues(e)
        const nl = ls.indexOf(langue) >= 0 ? langue : (ls.length > 0 ? ls[0] : langue)
        const vs = kbttsVoix(e, nl)
        // Meme regle qu'a la main : un moteur dont la langue courante n'a pas de
        // voix se recale sur sa premiere langue reellement pourvue.
        if (vs.length === 0 && ls.length > 0) { setMoteur(e.id); setLangue(ls[0]); setVoix(null); kbttsEnregistrer({ engine: e.id, lang: ls[0], voice: null }); return }
        const garde = vs.filter((v) => v.id === voix)[0]
        const nv = garde !== undefined ? garde.id : (vs.length > 0 ? vs[0].id : null)
        setMoteur(e.id)
        setLangue(nl)
        setVoix(nv)
        setTexte((t) => (t === null || t === kbttsTexte(langue) ? kbttsTexte(nl) : t))
        kbttsEnregistrer({ engine: e.id, lang: nl, voice: nv })
      }
      const choisirLangue = (lg) => {
        arreter()
        const vs = kbttsVoix(choisi, lg)
        // Une langue sans aucune voix (valeur venue d'ailleurs, ou liste
        // derivee d'un moteur different) ne doit pas etre retenue : sinon on
        // enregistrait `lang: ''` et le select retombait sur la premiere option.
        if (vs.length === 0) return
        const garde = vs.filter((v) => v.id === voix)[0]
        const nv = garde !== undefined ? garde.id : (vs.length > 0 ? vs[0].id : null)
        setLangue(lg)
        setVoix(nv)
        setTexte((t) => (t === null || t === kbttsTexte(langue) ? kbttsTexte(lg) : t))
        kbttsEnregistrer({ lang: lg, voice: nv })
      }
      const tester = async () => {
        if (essai.etat === 'chargement') return
        if (essai.etat === 'lecture') { arreter(); return }
        const t = (texte !== null && texte.trim() !== '') ? texte : kbttsTexte(langue)
        setEssai({ etat: 'chargement', msg: kbt('kbui.synthesising'), repli: null, duree: null, ecoule: null })
        const r = await kbttsAppel('/speak', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: t, engine: moteur, voice: voix, lang: langue, speed: vitesse }),
        })
        const b = r.corps
        if (b === null || b.ok !== true) {
          setEssai({ etat: 'erreur', msg: typeof (b !== null ? b.error : null) === 'string' ? b.error : (r.reseau !== null ? r.reseau : 'synthesis unavailable'), repli: null, duree: null })
          return
        }
        const el = new Audio(b.audio)
        boite.current = el
        // Une lecture qui marche sans aucun repere visuel ressemble a une panne :
        // d'ou l'avancee affichee. `timeupdate` tombe quatre fois par seconde ;
        // on ne re-rend qu'au dixieme de seconde pour ne pas faire clignoter la
        // page. Le chronometre repart de zero a chaque nouvel essai.
        let dixieme = -1
        el.ontimeupdate = () => {
          const d = Math.round(el.currentTime * 10)
          if (d === dixieme) return
          dixieme = d
          setEssai((s) => (s.etat === 'lecture' ? Object.assign({}, s, { ecoule: el.currentTime, duree: el.duration > 0 ? el.duration : s.duree }) : s))
        }
        const resume = String(b.engineName !== null && b.engineName !== undefined ? b.engineName : moteur) +
          (b.voice !== null && b.voice !== undefined && b.voice !== '' ? ' · ' + String(b.voice) : '') +
          (b.cached === true ? ' · cache' : '') +
          (b.chars !== null && b.chars !== undefined ? ' · ' + String(b.chars) + ' chars' : '')
        el.onloadedmetadata = () => setEssai({ etat: 'lecture', msg: resume, repli: (b.fellBackFrom !== null && b.fellBackFrom !== undefined) ? b.fellBackFrom : null, duree: el.duration, ecoule: 0 })
        el.onended = () => { boite.current = null; setEssai((s) => Object.assign({}, s, { etat: 'repos', msg: resume })) }
        el.onerror = () => { boite.current = null; setEssai({ etat: 'erreur', msg: 'playback failed', repli: null, duree: null }) }
        try { await el.play() } catch (e) { setEssai({ etat: 'erreur', msg: 'playback blocked by the browser', repli: null, duree: null, ecoule: null }); return }
        setEssai({ etat: 'lecture', msg: resume, repli: (b.fellBackFrom !== null && b.fellBackFrom !== undefined) ? b.fellBackFrom : null, duree: null, ecoule: 0 })
      }
      const total = vue.engines.reduce((n, e) => n + (typeof e.sizeBytes === 'number' && e.sizeBytes > 0 ? e.sizeBytes : 0), 0)
      const cache = vue.cache !== null && vue.cache !== undefined ? vue.cache : {}
      const actif = choisi !== undefined ? choisi : null
      const listeMoteurs = h('div', { className: 'kbt-liste' }, vue.engines.map((e) => {
        const on = e.id === moteur
        // Deux mots seulement : une phrase entiere serait tronquee a 340 px, et
        // la ligne doit garder sa hauteur. Le detail vit dans l'infobulle et
        // dans la fiche, pas ici.
        const court = e.ready === true ? (e.kind === 'cloud' ? kbt('kbui.sends.text') : kbt('kbui.engine.offline')) : kbt('kbui.engine.indispo')
        const note = e.reason !== null && e.reason !== undefined ? kbe(String(e.reason)) : (e.privacy !== null && e.privacy !== undefined ? kbttsConfidentialite(String(e.privacy)) : court)
        return h('button', {
          key: e.id,
          type: 'button',
          className: 'kbt-row' + (on ? ' on' : ''),
          'aria-pressed': on ? 'true' : 'false',
          disabled: e.ready !== true,
          onClick: () => choisirMoteur(e),
          title: note,
        },
          h('span', { className: 'kbt-info' },
            h('span', { className: 'kbt-nom' }, kbe(String(e.name))),
            h('span', { className: 'kbt-sous' }, (e.ready === true ? e.voices.length + kbt('kbui.engine.voices') + ' · ' + court : (e.id === 'say' ? kbe('Only on a Mac', 'Sur Mac seulement') : (e.id === 'models' ? kbe('No voice model among your providers yet', 'Aucun modèle de voix chez tes fournisseurs') : kbe('Not installed on this computer', 'Pas installée sur cet ordinateur')))))),
          h('span', { className: 'kbt-tags' },
            (e.id === 'supertonic' ? h('span', { className: 'kbt-tag best' }, kbt('kbui.best.quality')) : null),
            (e.id === 'piper' ? h('span', { className: 'kbt-tag best' }, kbt('kbui.best.value')) : null),
            h('span', { className: 'kbt-tag ' + (e.price === 'free' ? 'free' : 'paid') }, e.price === 'free' ? kbt('kbui.free') : kbt('kbui.paid')),
            h('span', { className: 'kbt-tag' }, e.kind === 'cloud' ? kbt('kbui.cloud') : kbt('kbui.local'))),
          h('span', { className: 'kbt-coche', 'aria-hidden': 'true' }, on ? Icon('check', 14) : null))
      }))
      // The free voices that are missing: Kaby installs them, the person has no command to type.
      const absents = vue.engines.filter((e) => e.ready !== true && ['piper', 'supertonic', 'edge'].includes(e.id)).map((e) => String(e.name))
      const poser = absents.length === 0 || typeof window.__KB_OPEN__?.chat !== 'function' ? null : h('p', { className: 'kbt-note', 'data-kb': 'tts-install' },
        kbe('{v}: free voices to add to this computer.', '{v} : des voix gratuites à ajouter à cet ordinateur.').replace('{v}', absents.join(', ')) + ' ',
        h('button', { type: 'button', className: 'kbo-btn', onClick: () => window.__KB_OPEN__.chat(kbe('Install a free voice on this computer so that Kybernos can read replies aloud ({v}). Tell me its size first and wait for my yes.', 'Installe une voix gratuite sur cet ordinateur pour que Kybernos lise les réponses à voix haute ({v}). Dis-moi d’abord sa taille et attends mon oui.').replace('{v}', absents.join(', '))) }, kbe('Ask Kaby', 'Demander à Kaby')))
      const pied = h('div', { className: 'kbt-pied' },
        kbt('kbui.cache') + String(typeof cache.files === 'number' ? cache.files : 0) + kbt('kbui.frag.files') + kbttsOctets(cache.bytes) +
        kbt('kbui.engine.installed') + kbttsOctets(total) +
        (actif !== null ? ' (' + String(actif.name) + ': ' + (typeof actif.sizeBytes === 'number' && actif.sizeBytes > 0 ? kbttsOctets(actif.sizeBytes) : kbt('kbui.no.model.install')) + ')' : ''))
      const fiche = h('div', { className: 'kbt-fiche' },
        (actif === null ? h('div', { className: 'kb9-empty' }, kbt('kbui.no.engine')) : h('div', { className: 'kbt-fiche-tete' },
          h('span', { className: 'kbt-nom' }, kbe(String(actif.name)) + ' · ' + String(actif.kind === 'cloud' ? kbt('kbui.cloud') : kbt('kbui.local'))),
          (typeof actif.privacy === 'string' && actif.privacy !== '' ? h('span', { className: 'kbt-note' }, kbttsConfidentialite(String(actif.privacy))) : null))),
        (actif !== null && actif.kind === 'cloud' ? h('div', { className: 'kbt-alerte' }, kbt('kbui.tts.headsup') + String(actif.name) + kbt('kbui.tts.leaves')) : null),
        h('div', { className: 'kbt-ctl' },
          h('span', { className: 'kbt-champ' },
            h('label', { htmlFor: 'kbt-lg' }, kbt('kbui.language')),
            h('select', { id: 'kbt-lg', value: langue, onChange: (ev) => choisirLangue(ev.target.value) },
              (langues.length > 0 ? langues : [langue]).map((lg) => h('option', { key: lg, value: lg }, lg)))),
          h('span', { className: 'kbt-champ' },
            h('label', { htmlFor: 'kbt-vx' }, kbt('kbui.voice')),
            h('select', { id: 'kbt-vx', value: voix === null ? '' : voix, onChange: (ev) => { setVoix(ev.target.value); kbttsEnregistrer({ voice: ev.target.value }) } },
              (voixDispo.length > 0 ? voixDispo : [{ id: '', label: kbt('kbui.voice.default') }]).map((v) => h('option', { key: String(v.id), value: String(v.id) }, String(v.label)))))),
        h('div', { className: 'kbt-ctl' },
          h('span', { className: 'kbt-champ' },
            h('label', { htmlFor: 'kbt-sp' }, kbt('kbui.speed') + Math.round(vitesse * 100) + '%'),
            h('input', { id: 'kbt-sp', type: 'range', min: '50', max: '150', step: '5', value: String(Math.round(vitesse * 100)), onChange: (ev) => { const v = Number(ev.target.value) / 100; setVitesse(v); kbttsEnregistrer({ speed: v }) } })),
          h('span', { className: 'kbt-champ' },
            h('label', { htmlFor: 'kbt-fb' }, kbt('kbui.fallback.engine')),
            h('select', { id: 'kbt-fb', value: repli, onChange: (ev) => { setRepli(ev.target.value); kbttsEnregistrer({ fallback: ev.target.value }) } },
              vue.engines.filter((e) => e.ready === true).map((e) => h('option', { key: e.id, value: e.id }, String(e.name)))))),
        h('div', { className: 'kbt-champ' },
          h('label', { htmlFor: 'kbt-tx' }, kbt('kbui.test.text')),
          h('textarea', { id: 'kbt-tx', dir: kbttsDir(langue), value: texte === null ? '' : texte, onChange: (ev) => setTexte(ev.target.value) })),
        h('div', { className: 'kbt-actions' },
          h('button', { type: 'button', className: 'kbt-btn', disabled: essai.etat === 'chargement' || actif === null || actif.ready !== true, onClick: tester },
            Icon(essai.etat === 'lecture' ? 'square' : 'play', 14),
            (essai.etat === 'chargement' ? kbt('kbui.synthesising') : (essai.etat === 'lecture' ? kbt('kbui.stop') : kbt('kbui.voice.test')))),
          (essai.msg === null ? null : h('span', { className: 'kbt-msg' + (essai.etat === 'erreur' ? ' err' : ''), title: essai.msg },
            essai.msg + (essai.etat === 'lecture' && typeof essai.ecoule === 'number'
              ? ' · ' + essai.ecoule.toFixed(1) + ' / ' + (typeof essai.duree === 'number' && essai.duree > 0 ? essai.duree.toFixed(1) : '?') + ' s'
              : (essai.duree !== null && essai.duree !== undefined ? ' · ' + essai.duree.toFixed(1) + ' s' : '')))),
          (essai.repli !== null ? h('span', { className: 'kbt-tag' }, kbt('kbui.fallback.from') + String(essai.repli)) : null)),
        // Barre d'avancee : sans elle, une lecture qui marche ne se distingue
        // pas d'un bouton qui ne fait rien.
        (essai.etat === 'lecture' ? h('div', { className: 'kbt-bar' },
          h('div', {
            className: 'kbt-bar-in',
            style: { width: Math.round((typeof essai.duree === 'number' && essai.duree > 0 && typeof essai.ecoule === 'number' ? Math.min(1, essai.ecoule / essai.duree) : 0) * 100) + '%' },
          })) : null),
        h('label', { className: 'kbt-bascule' },
          h('input', { type: 'checkbox', checked: auto, onChange: (ev) => { setAuto(ev.target.checked); kbttsEnregistrer({ autoRead: ev.target.checked }) } }),
          h('span', null, kbt('kbui.read.aloud'))),
        pied)
      return h('div', { className: 'kbt-page' },
        h('div', { className: 'kbt-tete' },
          pageHead({ id: 'kybernos-plugin', page: 'voice', lead: kbt('kbui.tts.sub'), title: kbt('kbui.voice') }),
          kbSubFallback('kb8-sub', kbt('kbui.tts.sub'), 'span')),
        (vue.etat === 'erreur' ? h('div', { className: 'kbt-msg err' }, kbt('kbui.tts.unavailable') + String(vue.erreur)) : null),
        h('div', { className: 'kbt-micro' },
          h('div', { className: 'kbt-micro-txt' },
            h('div', { className: 'kbt-micro-t' }, kbt('kbui.mic.title')),
            h('div', { className: 'kbt-micro-d' }, micro.value === 'kybernos'
              ? kbt('kbui.mic.kybernos')
              : kbt('kbui.mic.native')),
            (micro.value === 'kybernos' && micro.known === true && (micro.asr === null || micro.asr.ready !== true))
              ? h('span', { className: 'kbt-micro-warn' }, kbt('kbui.mic.notready') + (micro.asr !== null && kbvReasonText(micro.asr, '') !== '' ? ' (' + kbvReasonText(micro.asr, '') + ')' : ''))
              : null),
          h('div', { className: 'kbt-micro-btns', role: 'group', 'aria-label': kbt('kbui.mic.title') },
            h('button', { type: 'button', className: 'kbt-micro-b' + (micro.value === 'kybernos' ? ' on' : ''), 'aria-pressed': String(micro.value === 'kybernos'), onClick: () => { kbvSrcSet('kybernos') } }, 'Kybernos'),
            h('button', { type: 'button', className: 'kbt-micro-b' + (micro.value === 'native' ? ' on' : ''), 'aria-pressed': String(micro.value === 'native'), onClick: () => { kbvSrcSet('native') } }, kbe('Simple', 'Simple')))),
        // Bones in the engine rows' own box (the shared skeleton helper) instead of a line that the list then pushed down.
        (vue.etat === 'chargement'
          ? kbSkelWrap(kbt('kbui.reading.engine'), 'kbt-liste', [0, 1, 2].map((i) => h('div', { key: 'sk' + i, className: 'kbt-row kb-sk-row' },
            kbBone(34, 34, null, 10), h('span', { style: { display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 0 } }, kbBone(i % 2 === 0 ? '30%' : '24%', 13), kbBone('52%', 10)), kbBone(64, 22, 'pill'))))
          : null),
        (vue.etat === 'ok' ? h('div', { className: 'kbt-cols' }, h('div', null, listeMoteurs, poser), fiche) : null))
    }
    ctx.effect(() => slots.inject('settings.section', () => slots.register(
      { name: 'settings.section', id: 'voice', order: 25, label: () => kbt('kbui.voice') },
      KbttsReglages)), 'kybers: voice settings section')
