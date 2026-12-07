    // ── barre d'outils du pied de sidebar (thème, notifications, feedback, aide) ──
    const KbUtilButton = (props) => h('button', {
      type: 'button', title: props.title, 'aria-label': props.title,
      className: 'kbu-btn' + (props.on === true ? ' on' : '') + (typeof props.extra === 'string' ? ' ' + props.extra : ''),
      onClick: props.onClick,
    }, props.children)
    const SidebarUtils = () => {
      const s = useStore()
      const themePair = React.useState('system')
      const theme = themePair[0]
      const setTheme = themePair[1]
      const notifPair = React.useState(false)
      const notifOpen = notifPair[0]
      const setNotifOpen = notifPair[1]
      // Popup notifications COLLÉ à la cloche : fermé par clic dehors (la
      // cloche et le popup lui-même restent dans `.kbu-notif`) ou Escape.
      React.useEffect(() => {
        if (notifOpen !== true) return undefined
        const dehors = (ev) => {
          const c = ev.target
          if (c !== null && typeof c.closest === 'function' && c.closest('.kbu-notif, .kbu-notif-pop') !== null) return
          setNotifOpen(false)
        }
        const echap = (ev) => { if (ev.key === 'Escape') setNotifOpen(false) }
        document.addEventListener('mousedown', dehors)
        document.addEventListener('keydown', echap)
        return () => {
          document.removeEventListener('mousedown', dehors)
          document.removeEventListener('keydown', echap)
        }
      }, [notifOpen === true])
      React.useEffect(() => {
        const tSvc = ctx.get('theme')
        if (tSvc === undefined || tSvc === null || typeof tSvc.getTheme !== 'function') return undefined
        const read = () => {
          try {
            const snap = tSvc.getTheme()
            if (snap !== null && snap !== undefined && typeof snap.preference === 'string') {
              // « system » ne dit pas ce qui est PEINT : on affiche le schéma
              // résolu (l'instantané porte le thème actif), sinon l'icône et
              // l'infobulle mentent sur l'état courant.
              const act = (snap.active !== null && snap.active !== undefined && (snap.active.colorScheme === 'light' || snap.active.colorScheme === 'dark')) ? snap.active.colorScheme : null
              setTheme((snap.preference === 'system' && act !== null) ? act : snap.preference)
            }
          } catch (e) { /* theme indisponible */ }
        }
        read()
        // `theme.subscribe` N'EXISTE PAS dans cette version du service (mesuré le
        // 23/09/2026 : le `typeof === 'function'` était toujours faux et le
        // bouton gardait la valeur lue au montage, souvent « system » avant
        // l'arrivée de la préférence durable ~1,5 s plus tard). L'événement
        // `theme/change` est émis sur le contexte racine : on l'écoute ici.
        try {
          const off = ctx.on('theme/change', read)
          return () => { try { if (typeof off === 'function') off() } catch (e) { /* déjà détaché */ } }
        } catch (e) { return undefined }
      }, [])
      const isDark = theme === 'dark'
      // Publication du schéma ACTIF (refonte du pied 30/09) : le menu unifié
      // de kybernos-cloud dessine son segment clair/sombre avec cette valeur
      // (attribut + événement fenêtre, lus à l'ouverture et au changement).
      React.useEffect(() => {
        const sch = theme === 'light' ? 'light' : 'dark'
        try { document.documentElement.setAttribute('data-kb-theme', sch) } catch (e) { /* document indisponible */ }
        try { window.dispatchEvent(new CustomEvent('kybernos:theme', { detail: { to: sch } })) } catch (e) { /* CustomEvent absent */ }
      }, [theme])
      const toggleTheme = () => {
        // On repart de la préférence VIVANTE : l'état local peut dater d'avant
        // l'arrivée de la préférence durable, et le clic ne faisait alors rien
        // (setTheme est un no-op quand la valeur est déjà la bonne).
        let cur = null
        try {
          const tSvc = ctx.get('theme')
          const snap = (tSvc !== null && tSvc !== undefined && typeof tSvc.getTheme === 'function') ? tSvc.getTheme() : null
          if (snap !== null && snap !== undefined) cur = (snap.preference === 'system' && snap.active !== null && snap.active !== undefined) ? snap.active.colorScheme : snap.preference
        } catch (e) { cur = null }
        const base = (cur === 'light' || cur === 'dark') ? cur : theme
        const next = (base === 'dark') ? 'light' : 'dark'
        setTheme(next)
        try {
          const tSvc = ctx.get('theme')
          if (tSvc !== null && tSvc !== undefined && typeof tSvc.setTheme === 'function') tSvc.setTheme(next)
        } catch (e) { /* theme indisponible */ }
      }
      const flash = (msg) => { try { window.alert(msg) } catch (e) { /* pas d alerte */ } }
      const startFeedback = () => {
        // The form (KbFeedbackForm, mounted below) opens on the same event as the footer menu's entry. It keeps the way to the
        // older interview: a fresh chat prefilled with the skill `report-feedback`, which then calls the tool
        // `kybernos_report_feedback` (host side). The tester never holds a GitHub token, and nothing leaves without a « yes ».
        try { window.dispatchEvent(new Event('kybernos:menu:feedback')); return } catch (e) { /* no Event: the message below */ }
        flash(kbt('kbui.feedback.flash'))
      }
      return h('div', { className: 'kbu-row' },
        h(KbUtilButton, { title: isDark ? kbt('kbui.theme.light') : kbt('kbui.theme.dark'), onClick: toggleTheme }, Icon(isDark ? 'sun' : 'moon', 16)),
        // Notifications : la cloche ouvre un popup collé — ancré sur la RANGÉE
        // d'icônes (pleine largeur du menu), ouvert vers le haut. Le popup est
        // un enfant de .kbu-row (pas de la cellule de la cloche) : ancré sur la
        // cellule de ~50 px, il s'écrasait sur la largeur (constat du 27/09).
        h('div', { className: 'kbu-notif' },
          h(KbUtilButton, { title: kbt('kbui.notifications'), on: notifOpen, extra: 'kbu-btn-bell', 'aria-expanded': notifOpen === true ? 'true' : 'false', onClick: () => setNotifOpen(notifOpen !== true) }, Icon('bell', 16))),
        (notifOpen === true ? h('div', { className: 'kbu-notif-pop', role: 'dialog', 'aria-label': kbt('kbui.notifications') },
          h('div', { className: 'kbu-notif-tete' }, kbt('kbui.notifications')),
          h('div', { className: 'kbu-notif-vide' },
            h('span', { className: 'kbu-notif-ico', 'aria-hidden': 'true' }, Icon('bell', 18)),
            h('span', null, kbt('kbui.notif.empty')))) : null),
        h(KbUtilButton, { title: kbt('kbui.send.feedback'), onClick: startFeedback }, Icon('messageSquare', 16)),
        // « (i) » branché sur kybernos.app — l'alerte flash ne disait rien
        // d'utile (demande du 27/09/2026).
        h(KbUtilButton, { title: kbt('kbui.helpdocs'), onClick: () => { try { window.open('https://kybernos.app', '_blank', 'noopener') } catch (e) { flash(kbt('kbui.help.flash')) } } }, Icon('info', 16)),
        h(KbReferralGift, null),
        h(KbFeedbackForm, null))
    }
    ctx.effect(() => slots.inject('sidebar.footer.action', () => slots.register(
      { name: 'sidebar.footer.action', id: 'kybernos-utils', order: 20 }, SidebarUtils)), 'kybers: sidebar utility bar')
    // Le libellé « Workspaces » du pied appartient à l'hôte : on ne le déplace pas, on le rend cliquable. Même approche que le
    // reste du pied (aucune modification du DOM de l'hôte) : on reconnaît le libellé au clic, on coupe son menu natif, et on
    // ouvre la page Workspaces du plugin. Borné à la rangée du pied (celle de `.kbu-row`), donc jamais les cartes d'espace.
    ctx.effect(() => {
      // Le balisage de l'hôte (mesuré dans dsh-client-ui-workspace) : le pied est une `sectionHeader` qui porte le libellé
      // (`sectionLabel`, le texte « Workspaces ») et le groupe d'actions (`headerActions` : recherche, filtre, ajout). Les
      // CSS modules de l'hôte hachuent le préfixe mais gardent le suffixe, d'où les sélecteurs `[class*="_sectionLabel"]`.
      const cible = (t) => {
        if (t === null || t === undefined || typeof t.closest !== 'function') return null
        if (t.closest('.kb4-menu') !== null) return null                       // nos propres entrées
        let el = null
        try { el = t.closest('[class*="_sectionLabel"]') } catch (e) { el = null }
        if (el === null) return null
        // Le MÊME libellé affiche « Workspaces » ou « Sessions » selon le groupement : seul le premier ouvre notre page.
        const mots = ['workspaces', 'espaces de travail', '工作区']
        const txt = String(el.textContent || '').trim().toLowerCase()
        return mots.indexOf(txt) === -1 ? null : el
      }
      const onOver = (e) => {
        const el = cible(e.target)
        if (el === null) return
        try { el.style.cursor = 'pointer' } catch (e2) { /* rien */ }
        try { el.setAttribute('data-kb-ws-link', '') } catch (e2) { /* rien */ }
      }
      const onClick = (e) => {
        const el = cible(e.target)
        if (el === null) return
        try { e.preventDefault(); e.stopPropagation() } catch (e2) { /* rien */ }
        try { window.dispatchEvent(new Event('kybernos:menu:projects')) } catch (e2) { /* rien */ }
      }
      document.addEventListener('pointerover', onOver, true)
      document.addEventListener('click', onClick, true)
      return () => {
        document.removeEventListener('pointerover', onOver, true)
        document.removeEventListener('click', onClick, true)
      }
    }, 'kybers: the footer Workspaces label opens the Workspaces page')

    // ── Gestes du MENU UNIFIÉ du pied (refonte 30/09, maquette « Menu ouvert »)
    //    La carte d'espace et son menu vivent dans kybernos-cloud ; les gestes
    //    qui appartiennent au PLUGIN (thème, retour, aide) restent ici et sont
    //    déclenchés par événements fenêtre — aucune logique dupliquée. ──
    ctx.effect(() => {
      const surTheme = (ev) => {
        const to = ev !== null && ev !== undefined && ev.detail !== null && ev.detail !== undefined ? ev.detail.to : null
        if (to !== 'light' && to !== 'dark') return
        try {
          const tSvc = ctx.get('theme')
          if (tSvc !== null && tSvc !== undefined && typeof tSvc.setTheme === 'function') tSvc.setTheme(to)
        } catch (e) { /* theme indisponible */ }
        try { document.documentElement.setAttribute('data-kb-theme', to) } catch (e) { /* document indisponible */ }
      }
      // « Help » is the web help (help.kybernos.app/<lang>/), opened by the footer menu itself: no in-app box any more.
      // « Send feedback » is handled by KbFeedbackForm (the same event opens the form), not here.
      window.addEventListener('kybernos:menu:theme', surTheme)
      return () => {
        window.removeEventListener('kybernos:menu:theme', surTheme)
      }
    }, 'kybers: actions of the unified footer menu')
    ctx.effect(() => styles.insert(`
/* Les icones du pied prennent toute la largeur horizontale du menu : chaque
   bouton occupe une part egale au lieu d'un bloc de 118px colle a gauche. */
/* ── Refonte du pied (30/09, maquette « Menu ouvert ») : la rangée d'icônes
    cède la place à la CARTE UNIFIÉE de kybernos-cloud. Le composant reste
    monté (il porte la carte de parrainage, position:fixed) mais n'occupe plus
    l'espace : 0×0, invisible, hors pointer-events — seule la carte cadeau,
    rendue visible par la règle qui suit, reste atteignable. */
.kbu-row{width:0;height:0;overflow:visible;visibility:hidden;pointer-events:none}
.kbu-row .kbu-rel-pop{visibility:visible;pointer-events:auto}
/* ── Le pied du menu : rangee d'icones, puis la ligne d'identite ──────────────
   Le shell rend deux boites (footerActions puis settingsArea) empilees. On les
   fait cohabiter dans UNE grille a TROIS colonnes : la rangee d'icones prend
   toute la largeur (ligne 1), puis la ligne 2 porte l'identite (colonne 1),
   l'engrenage des Reglages a droite (colonne 3…) — la colonne 2 restant pour une
   action TIERCE. Mesure du 24/09/2026 : le bouton « ▦ Briques » de
   kybernos-bricks, laisse en placement automatique, tombait dans la cellule de
   droite de la ligne d'identite et POUSSAIT l'engrenage sur une troisieme ligne
   (identite cy 738, engrenage 790). Avec la troisieme colonne il partage la
   ligne de l'identite, et la rangee d'icones garde toute la largeur (5 icones de
   50 px, verifie au boot) : les colonnes auto valent 0 quand personne ne les
   occupe. La boite footerActions devient transparente (display:contents) : ses
   enfants sont alors des cellules de la grille, comme settingsArea. */
[class*="footArea"]{display:block !important;width:100%;padding-top:8px;margin-top:4px}
[class*="footerActions"]{display:contents !important}
/* Ordre demande le 25/09/2026 : le SELECTEUR D'ESPACE d'abord, la rangee
   d'icones ensuite, la ligne « profil + Reglages » en bas. */
[class*="footerActions"] .kbu-row{grid-column:1/-1;grid-row:2}
/* Le pied Cloud devient transparent (display:contents) : sa rangee d'espace
   (ligne 1) et sa ligne de profil (ligne 3) deviennent des cellules de la
   grille, ce qui laisse la rangee d'icones s'INTERCALER entre les deux — sans
   deplacer un seul noeud du DOM. Le rail replie, lui, garde son empilement :
   il repasse en flex. */
.kbf-root{display:contents !important}
[class*="collapsed"] .kbf-root{display:flex !important}
.kbf-wsrow{grid-column:1/-1;grid-row:1;min-width:0;padding-top:2px}
/* La rangée d'identité respire : marge haute propre, le pied gagne sa place
   en repoussant la grille vers le haut (row-gap 9px + padding du footArea). */
.kbf-idrow{grid-column:1;grid-row:3;min-width:0}
.kbf-profile,.kbf-off{min-width:0}
/* DEUX filets TRES discrets encadrent la rangee d'icones : le pied se lit alors
   en trois zones — espace, icones, profil + Reglages. Presque invisibles :
   l1 (6 % de blanc) et des bords FONDUS, donc aucun trait qui coupe le menu.
   Ils sont poses sur la GRILLE elle-meme (::before et ::after en colonne 1/-1),
   a une seule hauteur chacun — jamais sur les cellules : align-items:center
   recentre chaque cellule dans sa ligne, et le filet de la cellule courte
   (l'engrenage, 43 px) tombait alors 21 px SOUS celui de la colonne 1 (essai du
   24/09/2026 : .kbf-root a y=828, settingsArea a y=849). */
[class*="footArea"]::before{content:'';display:block;height:.5px;margin-bottom:7px;background:linear-gradient(90deg,transparent,var(--dsw-alias-border-l1) 12%,var(--dsw-alias-border-l1) 88%,transparent)}
/* L'engrenage n'a plus a se decoller du filet : il partage la ligne du profil. */
[class*="settingsArea"]{margin-top:0;padding-top:0}
/* En rail, le selecteur d'espace n'a pas a se decoller : la pile est centree. */
[class*="collapsed"] .kbf-wsrow{padding-top:0}
/* L'engrenage des Réglages devient un SOUS-MENU (30/09 soir) : la carte
   d'espace descend TOUT EN BAS du pied et la ligne native « engrenage +
   Settings » disparaît de l'affichage. Le bouton reste dans le DOM —
   l'entrée « Paramètres » du menu unifié (kybernos-cloud) le déclenche
   par un clic programmatique, donc le panneau natif s'ouvre exactement
   comme avant, et le libellé reste le nom accessible du bouton. */
[class*="settingsArea"]{width:0 !important;height:0;overflow:hidden;visibility:hidden;pointer-events:none;margin:0;padding:0}
/* The same by contract name, for a shell whose hashed classes moved: DSH's account launcher is not drawn, the footer's menu replaces it. */
[data-slot="settings.launcher"]{display:none !important}
/* ── La pastille d'etat de connexion du shell (Connected / Reconnecting…) ──────
   Mesure du 23/09/2026, pied deploye (280 px) : la pastille native fait 28 px de
   haut sur 99 a 127 px de large. Elle vit dans la colonne 2 de la grille
   ci-dessus, donc elle prend ses pixels a la colonne 1 : la rangee d'identite
   tombe de 216 a 81 px et le nom, la formule puis l'appareil s'effacent pendant
   les 2 s qui suivent CHAQUE reconnexion. C'est aussi l'aplat le plus sature du
   pied. On la ramene au gabarit du pied : 24 px, rayon 999 px, filet au lieu
   d'aplat, couleur d'etat portee par le glyphe.
   Les deux etats se reduisent a une PUCE de la taille de l'engrenage : mesure
   apres coup, la rangee d'identite remonte de 81 a 184 px et plus rien n'est
   tronque. Le libelle n'est plus visible en permanence — la confirmation n'a
   rien a dire, et l'alerte se dit par la couleur et le glyphe. Il reste dans le
   DOM (lecteurs d'ecran : le noeud garde role="status" et son aria-label) et se
   deplie en bulle AU-DESSUS de la puce au survol et au focus clavier, hors flux,
   donc sans deplacer le pied : le bouton d'alerte garde sa raison d'etre
   « cliquer pour reessayer » et son libelle reste lisible pour qui le cherche.
   Les points animes du shell vivaient dans ce libelle : la reprise en cours se
   voit desormais au glyphe qui respire (coupe sous prefers-reduced-motion).
   Les ancres sont semantiques — role="status" pour la coche, data-phase pour le
   bouton — parce que « _indicator_ » nomme aussi le curseur glissant des
   controles segmentes : un [class*="_indicator_"] nu les aurait casses. */
[class*="_indicator_"][role="status"],button[class*="_indicator_"][data-phase]{position:relative;width:24px;height:24px;padding:0;border-radius:999px;font-size:11px;line-height:1;grid-template-columns:1fr;place-items:center}
[class*="_indicator_"][role="status"] [class*="_label_"],button[class*="_indicator_"][data-phase] [class*="_label_"]{position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;clip:rect(0 0 0 0);white-space:nowrap;overflow:hidden}
[class*="_indicator_"][role="status"]{background:transparent;color:var(--dsw-alias-label-secondary);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 24%,transparent)}
[class*="_indicator_"][role="status"] [class*="_icon_"]{color:var(--dsw-alias-state-success-primary)}
button[class*="_indicator_"][data-phase]{background:color-mix(in srgb,var(--dsw-alias-state-warn-tertiary) 60%,transparent);color:var(--dsw-alias-state-warn-label);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-label) 26%,transparent)}
button[class*="_indicator_"][data-phase]:hover{background:color-mix(in srgb,var(--dsw-alias-state-warn-tertiary) 84%,var(--dsw-alias-state-warn-primary) 16%)}
button[class*="_indicator_"][data-phase]:active{background:color-mix(in srgb,var(--dsw-alias-state-warn-tertiary) 74%,var(--dsw-alias-state-warn-primary) 26%)}
button[class*="_indicator_"][data-phase="connecting"] [class*="_icon_"]{animation:kb-conn-breathe 1.6s ease-in-out infinite}
@keyframes kb-conn-breathe{0%,100%{opacity:1}50%{opacity:.45}}
button[class*="_indicator_"][data-phase]:hover [class*="_label_"],button[class*="_indicator_"][data-phase]:focus-visible [class*="_label_"]{position:absolute;right:0;bottom:calc(100% + 7px);z-index:40;width:auto;height:auto;margin:0;padding:4px 8px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-label) 30%,transparent);border-radius:8px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-state-warn-label);font-size:11px;line-height:1.3;white-space:nowrap;clip:auto;overflow:visible;box-shadow:var(--dsw-elevation-soft)}
@media (prefers-reduced-motion: reduce){button[class*="_indicator_"][data-phase="connecting"] [class*="_icon_"]{animation:none}}
/* Rail replie (36 px) : le shell ne rend plus d'etat de connexion une fois le
   repli stabilise (wide est faux, lu dans SidebarRoot.js) ; la puce se borne au
   gabarit du rail et la ligne s'enroule sous l'engrenage pendant les 150 ms de
   transition. */
[class*="collapsed"] [class*="_indicator_"][role="status"],[class*="collapsed"] button[class*="_indicator_"][data-phase]{width:22px;height:22px}
[class*="collapsed"] [class*="settingsArea"] [class*="triggerRow"]{flex:1 1 auto;width:36px !important;min-width:0;flex-wrap:wrap;justify-content:center;row-gap:2px}
/* Deconnecte : la cloche des notifications disparait (l'etat est publie par le
   plugin cloud sur <html data-kb-cloud>). Tant que la lecture est en cours,
   l'attribut est absent — la cloche reste visible plutot que de mentir. */
html[data-kb-cloud="off"] .kbu-btn-bell{display:none !important}
.kbn-toast{position:fixed;inset-inline-end:20px;bottom:20px;z-index:10000;display:flex;flex-direction:column;gap:6px;max-width:min(360px,calc(100vw - 40px));padding:12px 36px 12px 14px;border-radius:12px;
  border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 12px 32px rgba(0,0,0,.40);font-size:13px;line-height:18px}
.kbn-toast b{font-weight:600}
.kbn-toast[data-kind="error"] b{color:var(--dsw-alias-state-error-primary)}
.kbn-toast span{color:var(--dsw-alias-label-secondary)}
.kbn-toast-act{align-self:flex-start;appearance:none;font:inherit;font-size:12px;padding:4px 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}
.kbn-toast-act:hover{border-color:var(--dsw-alias-border-l4)}
.kbn-toast-x{position:absolute;top:6px;inset-inline-end:8px;appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);font-size:18px;line-height:1;cursor:pointer}
/* Un SEUL modele de boite pour toutes les icones du pied — boutons ET lien.
   Mesure du 24/09/2026 (feet deploye, 256 px) : le cadeau est un <a>, donc sans
   le remplissage par defaut d'un <button> (1px 6px) ni son box-sizing. A
   flex-basis 0 dans la meme rangee, le navigateur egalise les LARGEURS DE
   CONTENU : le cadeau sortait a 38 px quand les quatre boutons faisaient 50 px
   (38 + 12 de remplissage). On fige donc explicitement le modele ici, pour que
   le lien et les boutons se calculent a l'identique — y compris sur un poste
   dont le navigateur n'a pas le meme remplissage natif. */
.kbu-btn{flex:1 1 0;width:100%;min-width:28px;height:28px;box-sizing:border-box;padding:1px 6px;border-radius:9px;background:transparent;border:none;display:flex;align-items:center;justify-content:center;cursor:pointer;color:var(--dsw-alias-label-secondary)}
.kbu-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kbu-btn.on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary)}
/* Le cadeau d'invitation : meme gabarit que les autres icones (le <a> herite du
   .kbu-btn), mais peint en AMBRE et non en gris — c'est la seule entree coloree
   de la rangee, donc elle se trouve sans libelle permanent. Ces deux regles
   viennent APRES .kbu-btn:hover (meme specificite, l'ordre tranche) : le survol
   garde le fond des autres icones sans repasser le glyphe au gris. */
.kbu-btn-gift{color:#f59e0b;text-decoration:none}
.kbu-btn-gift:hover{background:color-mix(in srgb,#f59e0b 16%,transparent);color:#f59e0b}
.kbu-btn-gift.on{background:color-mix(in srgb,#f59e0b 20%,transparent);color:#f59e0b}
/* ── Popup notifications : collé à la rangée d'icônes, ouvert vers le haut ──
   Ancré sur .kbu-row (pleine largeur du menu — l'ancrage sur la cellule de la
   cloche écrasait le popup sur ~50 px, constat du 27/09) ; la cellule de la
   cloche garde le flex des autres icones via .kbu-notif. Fond opaque : le
   verre translucide du thème laissait lire le texte de la rangée « espace »
   À TRAVERS le popup (il peint au-dessus mais on voyait dessous). */
.kbu-row{position:relative}
.kbu-notif{position:relative;display:flex;flex:1 1 0;min-width:0}
.kbu-notif .kbu-btn{flex:1 1 0}
.kbu-notif-pop{position:absolute;bottom:calc(100% + 10px);left:4px;right:4px;z-index:999;
  display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:12px;
  border:1px solid var(--dsw-alias-border-l2);
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 88%,var(--dsw-alias-bg-base,#0d0e10));
  box-shadow:0 12px 32px rgba(0,0,0,.40);
  -webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px)}
.kbu-notif-tete{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbu-notif-vide{display:flex;align-items:center;gap:8px;font-size:12px;line-height:17px;color:var(--dsw-alias-label-tertiary)}
.kbu-notif-vide > span:last-child{flex:1 1 auto;min-width:0;white-space:normal;overflow-wrap:anywhere}
.kbu-notif-ico{display:inline-flex;flex:none;color:var(--dsw-alias-label-caption,var(--dsw-alias-label-tertiary))}
/* ── La carte d'invitation, ouverte par le cadeau (24/09/2026) ─────────────────
   Position FIXE : le pied de sidebar vit dans une colonne qui defile, un popover
   absolu serait rogne. Les coordonnees sont posees au clic (au-dessus du cadeau,
   bornees au viewport). L'ambre du cadeau porte l'accent — un lavis en tete, la
   bordure, et le bouton Partager — le reste reste sur les jetons du shell, donc
   la carte tient en clair comme en sombre. */
.kbu-rel-pop{position:fixed;z-index:60;box-sizing:border-box;padding:14px;border-radius:16px;border:1px solid color-mix(in srgb,#f59e0b 36%,var(--dsw-alias-border-l2));background:linear-gradient(180deg,color-mix(in srgb,#f59e0b 12%,var(--dsw-alias-bg-layer-3)),var(--dsw-alias-bg-layer-3));box-shadow:0 18px 44px rgba(0,0,0,.30);color:var(--dsw-alias-label-primary);animation:kbu-rel-in .16s ease-out}
.kbu-rel-h{display:flex;align-items:center;gap:9px}
.kbu-rel-badge{flex:0 0 auto;display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9px;background:color-mix(in srgb,#f59e0b 22%,transparent);color:#f59e0b}
.kbu-rel-hx{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1 1 auto}
.kbu-rel-hx b{font-size:13px;font-weight:650;line-height:1.2}
.kbu-rel-hx span{font-size:11.5px;line-height:1.25;color:var(--dsw-alias-label-secondary)}
.kbu-rel-x{flex:0 0 auto;width:24px;height:24px;padding:0;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;justify-content:center;cursor:pointer}
.kbu-rel-x:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kbu-rel-code{margin-top:12px}
.kbu-rel-cl{display:block;font-size:11px;color:var(--dsw-alias-label-secondary)}
.kbu-rel-cv{display:flex;align-items:center;gap:8px;margin-top:5px}
.kbu-rel-code-v{flex:1 1 auto;min-width:0;padding:9px 11px;border-radius:11px;border:1px dashed color-mix(in srgb,#f59e0b 42%,transparent);background:color-mix(in srgb,#f59e0b 8%,transparent);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:17px;font-weight:700;letter-spacing:.14em;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbu-rel-mini{flex:0 0 auto;height:30px;padding:0 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;cursor:pointer}
.kbu-rel-mini:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-secondary)}
.kbu-rel-form{margin-top:12px}
.kbu-rel-lab{display:block;font-size:11.5px;line-height:1.3;color:var(--dsw-alias-label-secondary)}
.kbu-rel-row{display:flex;gap:6px;margin-top:6px}
.kbu-rel-in{flex:1 1 auto;min-width:0;height:32px;padding:0 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px}
.kbu-rel-in:focus{outline:none;border-color:#f59e0b}
.kbu-rel-save{flex:0 0 auto;height:32px;padding:0 12px;border:none;border-radius:9px;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-3);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
.kbu-rel-hint{display:block;margin-top:6px;font-size:10.5px;line-height:1.3;color:var(--dsw-alias-label-secondary)}
.kbu-rel-src{display:block;margin-top:6px;font-size:10.5px;line-height:1.3;color:#f59e0b}
.kbu-rel-acts{display:flex;gap:6px;margin-top:12px}
.kbu-rel-share{flex:1 1 auto;display:flex;align-items:center;justify-content:center;gap:6px;height:34px;border:none;border-radius:10px;background:linear-gradient(180deg,#fbbf24,#f59e0b);color:#3b2606;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
.kbu-rel-share:hover{background:linear-gradient(180deg,#fcd34d,#fbbf24)}
.kbu-rel-ghost{flex:0 0 auto;height:34px;padding:0 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;cursor:pointer}
.kbu-rel-ghost:hover{background:var(--dsw-alias-bg-layer-2)}
.kbu-rel-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px;padding-top:10px;border-top:.5px solid var(--dsw-alias-border-l2)}
.kbu-rel-open{display:flex;align-items:center;gap:2px;font-size:11.5px;color:var(--dsw-alias-link,var(--dsw-alias-label-primary));text-decoration:none}
.kbu-rel-open:hover{text-decoration:underline}
.kbu-rel-edit{border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;cursor:pointer;padding:0}
.kbu-rel-edit:hover{color:var(--dsw-alias-label-primary)}
@keyframes kbu-rel-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion: reduce){.kbu-rel-pop{animation:none}}
/* Variante « en GRAND » (30/09, ouverture depuis le menu « Parrainage ») :
   la MÊME carte, centrée au milieu de la fenêtre (transform — bidi-neutre),
   plus large (460 px posés en ligne) et aux corps qui respirent. L'animation
   d'entrée lui est propre : les keyframes de la petite carte finissent sur
   transform:none, ce qui ferait sauter le centrage le temps de la pose. */
.kbu-rel-grand{max-width:calc(100vw - 32px);max-height:calc(100vh - 48px);overflow-y:auto;padding:18px;border-radius:20px;box-shadow:0 24px 64px rgba(0,0,0,.42);transform:translate(-50%,-50%);animation:kbu-rel-grand-in .18s ease-out}
.kbu-rel-grand .kbu-rel-hx b{font-size:15px}
.kbu-rel-grand .kbu-rel-hx span{font-size:12.5px}
.kbu-rel-grand .kbu-rel-code{margin-top:14px}
.kbu-rel-grand .kbu-rel-code-v{padding:12px 14px;font-size:21px;border-radius:13px}
.kbu-rel-grand .kbu-rel-mini{height:34px;font-size:12.5px}
.kbu-rel-grand .kbu-rel-in{height:38px;font-size:13.5px}
.kbu-rel-grand .kbu-rel-save{height:38px;font-size:13px}
.kbu-rel-grand .kbu-rel-share,.kbu-rel-grand .kbu-rel-ghost{height:40px;font-size:13.5px}
.kbu-rel-grand .kbu-rel-acts{margin-top:14px}
.kbu-rel-grand .kbu-rel-foot{margin-top:14px;padding-top:12px}
.kbu-rel-grand .kbu-rel-hint,.kbu-rel-grand .kbu-rel-src{font-size:11.5px}
@keyframes kbu-rel-grand-in{from{opacity:0;transform:translate(-50%,-48.5%)}to{opacity:1;transform:translate(-50%,-50%)}}
@media (prefers-reduced-motion: reduce){.kbu-rel-grand{animation:none}}
/* Rail replie : la grille n'a plus de sens (une seule colonne), on rend les
   boites a leur empilement et on retire le filet comme l'engrenage compact. */
[class*="collapsed"] [class*="footArea"]{display:flex !important;flex-direction:column;align-items:center !important;gap:4px}
[class*="collapsed"] [class*="footerActions"]{display:flex !important;flex-direction:column;flex-wrap:nowrap;align-items:center !important;width:auto}
[class*="collapsed"] .kbf-root,[class*="collapsed"] [class*="settingsArea"]{border-top:none;margin-top:0;padding-top:0}
/* Les DEUX filets sont des elements de la GRILLE : en rail (flex), ils ne
   seraient que des cellules vides de 0,5 px qui poussent la pile de 4 px
   chacune (le gap). On les retire, comme les bordures qu'ils remplacent. */
[class*="collapsed"] [class*="footArea"]::before,[class*="collapsed"] [class*="footArea"]::after{content:none}
[class*="collapsed"] .kbu-row{width:0;height:0;overflow:visible;visibility:hidden;pointer-events:none}
[class*="collapsed"] .kbu-btn{flex:0 0 auto}
/* En rail replié : la cellule de la cloche suit les autres icones (pile
   centrée), et le popup s'ouvre vers la droite du rail au lieu du haut. */
[class*="collapsed"] .kbu-notif{flex:0 0 auto}
/* En rail replié : le popup s'ouvre à droite du rail, centré sur la rangée. */
[class*="collapsed"] .kbu-notif-pop{left:calc(100% + 8px);right:auto;bottom:auto;top:50%;transform:translateY(-50%);width:240px}
[class*="collapsed"] .kbu-row{align-self:center;margin:0 auto}
`), 'kybers: sidebar utility styles')
    // (The native « Plugins » row is hidden by kbHideNativeExtraRows below, by its React key. A rule here keyed on the English
    // `aria-label` of the sidebar's nav and of the row never matched: the rows are `div.panelEntry > button`, not `nav > button`.)

    // ── Settings page of the core plugin: Automations (the light / dark mode is on the Theme page) ──────────────────────────────────────────
    // Same template as the native pages (title 18/600, sub-title 13, 720 px column, 1 px rows); DSH tokens only.
    // The account's pages are kybernos-cloud's (Settings › My account and Referral) and the server's app (Security, Account data, Support &
    // legal, opened in the browser).
    const KbacHead = (props) => h('div', { className: 'kbac-head' },
      props.help === undefined ? pageHead({ title: props.title }) : pageHead({ id: 'kybernos-plugin', page: props.help, lead: props.sub, title: props.title }),
      props.help === undefined ? h('p', { className: 'kb8-sub' }, props.sub) : kbSubFallback('kb8-sub', props.sub))
    // Settings > Automations: where automations live, and two switches (the rules are in automation-settings.mjs).
    // How many runs in a row without a failure make an automation stable (the same choices as automation-settings.mjs).
    const KB_STABLE_CHOICES = [3, 5, 10, 20]
    const kbStableChoice = (n) => (KB_STABLE_CHOICES.indexOf(n) >= 0 ? n : 5)
    const KbAutomationsSettings = () => {
      const pair = React.useState({ loaded: false, showNativeTasks: false, paused: false, autoSkill: false, stableAfter: 5, error: false, unavailable: false })
      const st = pair[0]
      // How loaded the computer is and how many automations may run at once (read-only; a host without the route shows no row).
      const loadPair = React.useState(null)
      const ld = loadPair[0]
      React.useEffect(() => {
        let alive = true
        const read = () => fetch('/kybernos/automation-load', { cache: 'no-store', credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
          if (alive === true && j !== null && typeof j === 'object' && j.ok === true && typeof j.level === 'string') loadPair[1](j)
        }).catch(() => null)
        read()
        const timer = setInterval(read, 10000)
        return () => { alive = false; clearInterval(timer) }
      }, [])
      React.useEffect(() => {
        let alive = true
        // A host that predates the route answers 404: the page says so instead of offering switches that cannot save.
        fetch('/kybernos/automation-settings', { cache: 'no-store', credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
          if (alive !== true) return
          if (j !== null && typeof j === 'object' && j.ok === true) pair[1]({ loaded: true, showNativeTasks: j.showNativeTasks === true, paused: j.paused === true, autoSkill: j.autoSkill === true, stableAfter: kbStableChoice(j.stableAfter), error: false, unavailable: false })
          else pair[1]((x) => Object.assign({}, x, { loaded: true, unavailable: true }))
        }).catch(() => { if (alive === true) pair[1]((x) => Object.assign({}, x, { loaded: true, unavailable: true })) })
        return () => { alive = false }
      }, [])
      const change = (key, value) => {
        const before = st[key]
        pair[1]((x) => Object.assign({}, x, { [key]: value, error: false }))
        fetch('/kybernos/automation-settings', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ [key]: value }) })
          .then((r) => r.json().catch(() => null)).then((j) => {
            if (j === null || j.ok !== true) { pair[1]((x) => Object.assign({}, x, { [key]: before, error: true })); return }
            const next = { showNativeTasks: j.showNativeTasks === true, paused: j.paused === true, autoSkill: j.autoSkill === true, stableAfter: kbStableChoice(j.stableAfter) }
            pair[1](Object.assign({ loaded: true, error: false }, next))
            try { window.dispatchEvent(new CustomEvent('kybernos:automation-settings', { detail: next })) } catch (e) { /* no window events here */ }
          }).catch(() => { pair[1]((x) => Object.assign({}, x, { [key]: before, error: true })) })
      }
      const sw = (key, labelKey, descKey) => h('div', { className: 'kbac-row', key, 'data-kb': 'automation-setting-' + key },
        h('div', { className: 'kbac-row-txt' }, h('span', { className: 'kbac-row-l' }, kbt(labelKey)), h('span', { className: 'kbac-row-d' }, kbt(descKey))),
        h('span', {
          role: 'switch', tabIndex: 0, 'aria-checked': st[key] === true ? 'true' : 'false', 'aria-label': kbt(labelKey),
          className: 'kba-toggle' + (st[key] === true ? ' on' : ''),
          'aria-disabled': st.unavailable === true ? 'true' : 'false',
          onClick: () => { if (st.unavailable !== true) change(key, st[key] !== true) },
          onKeyDown: (e) => { if ((e.key === ' ' || e.key === 'Enter') && st.unavailable !== true) { e.preventDefault(); change(key, st[key] !== true) } },
        }, h('span', { className: 'kba-toggle-knob' })))
      return h('div', { className: 'kbac-page' },
        h(KbacHead, { title: kbt('kbui.automations.set'), sub: kbt('kbauto.set.sub'), help: 'automation-settings' }),
        h('div', { className: 'kbac-list' },
          sw('paused', 'kbauto.set.paused', 'kbauto.set.paused.d'),
          sw('showNativeTasks', 'kbauto.set.native', 'kbauto.set.native.d'),
          sw('autoSkill', 'kbauto.set.skill', 'kbauto.set.skill.d'),
          h('div', { className: 'kbac-row', key: 'stableAfter', 'data-kb': 'automation-setting-stableAfter' },
            h('div', { className: 'kbac-row-txt' }, h('span', { className: 'kbac-row-l' }, kbt('kbauto.set.stable')), h('span', { className: 'kbac-row-d' }, kbt('kbauto.set.stable.d'))),
            h('span', { className: 'kbac-seg', role: 'group', 'aria-label': kbt('kbauto.set.stable') }, KB_STABLE_CHOICES.map((n) => h('button', { key: n, type: 'button', className: 'kbac-segb' + (st.stableAfter === n ? ' on' : ''), 'aria-pressed': st.stableAfter === n ? 'true' : 'false', 'data-kb': 'stable-' + n,
              onClick: () => { if (st.unavailable !== true && st.stableAfter !== n) change('stableAfter', n) } }, String(n))))),
          ld === null ? null : h('div', { className: 'kbac-row', key: 'load', 'data-kb': 'automation-load', 'data-level': ld.level },
            h('div', { className: 'kbac-row-txt' },
              h('span', { className: 'kbac-row-l' }, kbt('kbauto.set.load')),
              h('span', { className: 'kbac-row-d' }, kbt('kbauto.set.load.' + (ld.level === 'busy' || ld.level === 'high' ? ld.level : (ld.maxParallel === 1 ? 'ok1' : 'ok'))).replace('{max}', String(ld.maxParallel)) +
                (Array.isArray(ld.reasons) === true && ld.reasons.length > 0 ? ' (' + ld.reasons.map((x) => kbt('kbauto.set.load.why.' + x)).join(', ') + ')' : '')),
              h('span', { className: 'kbac-row-d' }, kbt('kbauto.set.load.count').replace('{n}', String(ld.inFlight)).replace('{w}', String(ld.waiting)) +
                (ld.subagents !== null && typeof ld.subagents === 'object' && ld.subagents.refused > 0 ? ' · ' + kbt('kbauto.set.load.refused').replace('{n}', String(ld.subagents.refused)) : ''))),
            h(KbLoadGauge, { load: ld }) || h('span', { className: 'kbac-load kbac-load-ok' }, kbt('kbauto.set.load.off'))),
          h('div', { className: 'kbac-row', key: 'where' }, h('div', { className: 'kbac-row-txt' }, h('span', { className: 'kbac-row-d' }, kbt('kbauto.set.where'))))),
        st.unavailable === true ? h('p', { className: 'kb8-sub', role: 'status' }, kbt('kbauto.set.unavailable')) : null,
        st.error === true ? h('p', { className: 'kb8-sub', role: 'alert' }, kbt('kbauto.set.error')) : null)
    }
    ;[['kybernos-automations', 28, 'kbui.automations.set', KbAutomationsSettings]].forEach((s) => {
      ctx.effect(() => slots.inject('settings.section', () => slots.register(
        { name: 'settings.section', id: s[0], order: s[1], label: kbt(s[2]) }, s[3])), 'kybers: settings section ' + s[0])
    })
    ctx.effect(() => styles.insert(`
[data-slot="settings.section"]:has(.kbac-page){width:100%;max-width:none}
.kbac-page{display:flex;flex-direction:column;gap:20px;max-width:720px;min-width:0;margin-inline:0}
.kbac-head{display:flex;flex-direction:column;min-width:0}
.kbac-list{display:flex;flex-direction:column}
.kbac-row{display:flex;align-items:center;gap:16px;padding:16px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.kbac-row-txt{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 auto}
.kbac-row-l{font-size:14px;font-weight:500;color:var(--dsw-alias-label-primary)}
.kbac-row-d{font-size:13px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.kbac-load{flex:0 0 auto;display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:12px;border:1px solid var(--dsw-alias-border-l2);font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.kbac-gauge{--kbg:var(--dsw-alias-state-success-primary);flex:0 0 auto;display:inline-flex;align-items:center;gap:10px}
.kbac-gauge-busy{--kbg:var(--dsw-alias-state-warn-primary)}
.kbac-gauge-high{--kbg:var(--dsw-alias-state-error-primary)}
.kbac-gauge-ticks{display:inline-flex;align-items:center;gap:2px;height:28px}
.kbac-gauge-ticks i{display:block;width:2px;height:18px;border-radius:1px;background:var(--dsw-alias-border-l2)}
.kbac-gauge-ticks i.on{background:var(--kbg)}
.kbac-gauge-ticks i.head{height:26px}
@media (max-width:560px){.kbac-gauge-ticks{display:none}}
.kbac-gauge-n{min-width:38px;text-align:end;font-size:14px;font-weight:500;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
[data-kbld-level]{--kbld-c:var(--dsw-alias-state-success-primary)}
[data-kbld-level="busy"]{--kbld-c:var(--dsw-alias-state-warn-primary)}
[data-kbld-level="high"]{--kbld-c:var(--dsw-alias-state-error-primary)}
[data-kbld-level="asleep"]{--kbld-c:var(--dsw-alias-state-business-primary)}
body[data-ds-dark-theme] [data-kbld-level]{--kbld-t:var(--kbld-c)}
body:not([data-ds-dark-theme]) [data-kbld-level]{--kbld-t:color-mix(in srgb,var(--kbld-c) 55%,var(--dsw-alias-label-primary))}
.kbld-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px 16px;flex-wrap:wrap;margin:0 0 14px}
.kbld-row .kba-sub{margin:0}
.kbld{position:relative;max-width:100%}
html[data-kb-mode="simple"] .kbld:not([data-kbld-level="high"]){display:none}
.kbld-btn{display:flex;flex-direction:column;gap:5px;box-sizing:border-box;width:460px;max-width:100%;padding:8px 12px 8px 14px;border-radius:14px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;text-align:start;cursor:pointer}
.kbld-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kbld-l1{display:flex;align-items:center;gap:10px}
.kbld-ticks{display:inline-flex;align-items:center;gap:2px;height:26px}
.kbld-ticks i{display:block;width:2px;height:16px;border-radius:1px;background:var(--dsw-alias-border-l2)}
.kbld-ticks i.on{background:var(--kbld-c)}
.kbld-ticks i.head{height:24px}
.kbld-pct{font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--kbld-t)}
.kbld-word{font-size:12px;font-weight:600;color:var(--kbld-t)}
.kbld-sp{flex:1 1 auto}
.kbld-l2{font-size:11px;line-height:1.4;color:var(--dsw-alias-label-secondary)}
.kbld-chev{color:var(--dsw-alias-label-secondary);flex:none}
.kbld-off{display:inline-flex;align-items:center;height:28px;padding:0 12px;border-radius:14px;border:1px solid var(--dsw-alias-border-l2);font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbld-pop{position:absolute;z-index:30;top:calc(100% + 8px);right:0;box-sizing:border-box;width:640px;max-width:calc(100vw - 32px);padding:16px;border-radius:16px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);box-shadow:0 18px 48px rgba(0,0,0,.35)}
.kbld-ph{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;font-size:14px}
.kbld-chip{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 8px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kbld-chip.lvl{border-color:var(--kbld-c);color:var(--kbld-t);font-weight:600}
.kbld-ph .kbld-chip.lvl{height:22px;padding:0 10px;border-radius:11px}
.kbld-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:14px}
.kbld-card{box-sizing:border-box;min-width:0;padding:12px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}
.kbld-ct{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600}
.kbld-cm{display:flex;align-items:center;gap:12px;margin-top:10px}
.kbld-kvs{display:flex;flex-direction:column;gap:3px;flex:1 1 auto;min-width:0;font-size:11px;color:var(--dsw-alias-label-secondary)}
.kbld-card>.kbld-kvs{margin-top:10px}
.kbld-kv{display:flex;justify-content:space-between;gap:8px}
.kbld-kv b{color:var(--dsw-alias-label-primary);font-weight:600;font-variant-numeric:tabular-nums;text-align:end}
.kbld-spark{display:block;margin-top:10px;width:100%}
.kbld-bar{display:flex;height:8px;border-radius:4px;overflow:hidden;margin-top:10px;background:var(--dsw-alias-border-l2)}
.kbld-bar span{display:block;height:8px}
.kbld-legend{display:flex;gap:10px;flex-wrap:wrap;margin-top:6px;font-size:10px;color:var(--dsw-alias-label-secondary)}
.kbld-legend span{display:inline-flex;align-items:center;gap:4px}
.kbld-legend i{display:block;width:7px;height:7px;border-radius:50%}
.kbld-pips{display:flex;align-items:center;gap:8px;margin-top:10px;height:58px}
.kbld-pip{display:block;flex:none}
.kbld-foot{display:flex;align-items:center;gap:12px;margin-top:14px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1);font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbld-link{border:0;background:transparent;padding:0;font:inherit;font-weight:600;color:var(--dsw-alias-label-primary);cursor:pointer;white-space:nowrap}
.kba-last.kbld-w{flex-direction:column;align-items:flex-start;gap:5px}
.kbld-block{display:flex;flex-direction:column;align-items:flex-start;gap:5px;min-width:0;margin:6px 0 0;font-size:12px;line-height:1.4}
.kbld-w1{display:flex;align-items:center;gap:8px;min-width:0;max-width:100%}
.kbld-w2{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.kbld-time{font-size:11px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.kbld-dot{display:block;width:8px;height:8px;border-radius:50%;background:var(--kbld-c)}
.kbld-waitword{color:var(--kbld-t);font-weight:600}
.kbld-q{font-size:11px;color:var(--dsw-alias-label-secondary)}
.kbwr{display:flex;flex-direction:column;gap:14px;max-width:760px;padding:4px 2px 24px}
.kbwr-h{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kbwr-mark{display:inline-flex;vertical-align:-2px;margin-inline-start:7px;color:var(--dsw-alias-state-business-primary)}.kba-coremark{margin-inline-start:7px;vertical-align:1px}
.kba-kdot.cloud{background:var(--dsw-alias-state-business-primary)}
.kba-kdot.cloudwarn{background:var(--dsw-alias-state-warn-primary)}
.kbwr-opt:disabled{opacity:.55;cursor:default}
.kbwr-askbody{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
.kbwr-askhead{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.kbwr-askline{display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap}
.kbwr-code{flex:1;min-width:0;padding:4px 8px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);font:12px ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-all;white-space:pre-wrap}
.kbwr-bad{color:var(--dsw-alias-state-error-primary)}
.kbwr-sw{display:flex;flex-direction:column;gap:12px;flex:1;min-height:0}
.kbwr-runbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kbwr-runs{display:flex;flex-direction:column}
.kbwr-run{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 0;border-top:1px solid var(--dsw-alias-border-l1);font-size:13px}
.kbwr-run .kbwr-dot{margin-top:0}
.kbwr-rwhen{flex:none;min-width:128px;font-size:12px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.kbwr-rout{flex:none;min-width:104px;font-size:12px}
.kbwr-rout.err{color:var(--dsw-alias-state-error-primary)}
.kbwr-rdet{flex:1;min-width:0}
.kbwr-seg{display:inline-flex;gap:2px;padding:3px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);align-self:flex-start}
.kbwr-seg button{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 14px;border:0;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.kbwr-seg button[aria-pressed="true"]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 1px 3px rgba(0,0,0,.25)}
.kbwr-seg button:disabled{cursor:not-allowed;opacity:.6}
.kbwr-stack{display:flex;flex-direction:column;gap:12px}
.kbwr-note{margin:0;color:var(--dsw-alias-label-secondary)}
.kbwr-d{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.4}
.kbwr-pick{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);margin-top:4px}
.kbwr-opts{display:flex;flex-direction:column;gap:8px}
.kbwr-opt{display:flex;align-items:center;gap:12px;width:100%;box-sizing:border-box;padding:12px 14px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:inherit;font:inherit;text-align:start;cursor:pointer}
.kbwr-opt:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kbwr-opt.on{border-color:var(--dsw-alias-label-primary)}
.kbwr-radio{display:inline-flex;flex:none;width:18px;height:18px;box-sizing:border-box;border-radius:9px;border:2px solid var(--dsw-alias-state-idle-primary);position:relative}
.kbwr-radio.on{border-color:var(--dsw-alias-label-primary)}
.kbwr-radio.on::after{content:"";position:absolute;inset:3px;border-radius:50%;background:var(--dsw-alias-label-primary)}
.kbwr-optt{display:flex;flex-direction:column;flex:1 1 auto;min-width:0}
.kbwr-optn{display:flex;align-items:center;gap:7px;font-weight:700;font-size:13px}
.kbwr-facts{display:flex;flex-direction:column;gap:12px;margin-top:6px}
.kbwr-fact{display:flex;gap:12px;align-items:flex-start;font-size:13px}
.kbwr-fact>svg{flex:none;margin-top:1px;color:var(--dsw-alias-label-secondary)}
.kbwr-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.kbwr-pri{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-label-primary)}
.kbwr-card{display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);font-size:13px}
.kbwr-steps{flex-direction:column;gap:12px}
.kbwr-step{display:flex;align-items:center;gap:10px;color:var(--dsw-alias-label-secondary)}
.kbwr-step.now,.kbwr-step.done{color:var(--dsw-alias-label-primary)}
.kbwr-step.now span{font-weight:600}
.kbwr-ok{border-color:var(--dsw-alias-state-success-primary)}
.kbwr-warn{border-color:var(--dsw-alias-state-warn-primary)}
.kbwr-err{border-color:var(--dsw-alias-state-error-primary)}
.kbwr-dot{display:inline-block;flex:none;width:10px;height:10px;margin-top:4px;border-radius:50%;box-sizing:border-box;background:var(--dsw-alias-state-idle-primary)}
.kbwr-step .kbwr-dot{margin-top:0}
.kbwr-dot.ok{background:var(--dsw-alias-state-success-primary)}
.kbwr-dot.warn{background:var(--dsw-alias-state-warn-primary)}
.kbwr-dot.err{background:var(--dsw-alias-state-error-primary)}
.kbwr-dot.idle{background:transparent;border:2px solid var(--dsw-alias-state-idle-primary)}
.kbwr-dot.spin{background:transparent;border:2px solid var(--dsw-alias-state-business-primary);border-top-color:transparent;animation:kbwr-spin 1s linear infinite}
@keyframes kbwr-spin{to{transform:rotate(360deg)}}
.kbld-l2row{display:flex;align-items:center;gap:8px;width:100%}
.kbld-l2row .kbld-l2{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbld-else{flex:none}
.kbld-tabs{display:flex;gap:4px;margin-top:12px;padding:4px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}
.kbld-tab{display:flex;flex:1 1 0;flex-direction:column;align-items:center;justify-content:center;gap:1px;min-width:0;padding:6px 8px;border:0;border-radius:10px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;font-weight:600;cursor:pointer}
.kbld-tab:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kbld-tab[aria-selected="true"]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 1px 3px rgba(0,0,0,.25)}
.kbld-tl{display:flex;align-items:center;gap:6px;max-width:100%}
.kbld-tab .kbld-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbld-tab .kbld-sub{font-size:11px;font-weight:500;color:var(--kbld-t);white-space:nowrap;line-height:1.3}
.kbld-tab .kbld-dot{flex:none}
.kbld-note{display:flex;align-items:center;gap:12px;margin-top:12px;padding:12px 14px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);font-size:12px;color:var(--dsw-alias-label-secondary)}
/* On a phone the load reading is ONE small row (the word and the figure, and the chevron that opens the detail); the ticks, the curve and the second line stay behind it (list item 07). Another computer that is busy keeps its line. */
@media (max-width:560px){.kbld-btn{padding:6px 12px;gap:0;border-radius:12px}.kbld-btn .kbld-ticks,.kbld-btn .kbld-l1 .kbld-mini{display:none}.kbld-btn .kbld-l1{gap:8px}.kbld-btn .kbld-l2row:not(:has(.kbld-else)){display:none}.kbld-btn .kbld-l2row:has(.kbld-else) .kbld-l2{display:none}}
@media (max-width:560px){.kbld{width:100%}.kbld-btn{width:100%}.kbld-ticks{flex:1 1 auto;justify-content:space-between}.kbld-ticks i{width:3px}.kbld-pop{position:static;width:auto;max-width:none;margin-top:8px}.kbld-cards{grid-template-columns:1fr}}
@media (max-width:400px){.kbld-mini{display:none}}
.kbac-seg{display:inline-flex;gap:2px;padding:3px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);flex:none}
.kbac-segb{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;font-weight:600;min-width:34px;height:28px;border-radius:999px;cursor:pointer}
.kbac-segb.on{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 1px 3px rgba(20,20,19,.14)}
@media (max-width:560px){.kbac-row{align-items:flex-start;flex-wrap:wrap}}
`), 'kybers: account section styles')

    // ── Team automations: styles (prefix kbta-). The page's own tokens and classes (kba-*, kbwr-*, kb-task-chip, --dsw-alias-*); nothing here names a colour. ──
    ctx.effect(() => styles.insert(`
.kbta{display:flex;flex-direction:column;gap:14px;min-width:0}
.kbta-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px 16px;flex-wrap:wrap}
.kbta-headtxt{min-width:0;max-width:640px}
.kbta-team{font-size:14px;font-weight:700;color:var(--dsw-alias-label-primary)}
.kbta-sub{font-size:12.5px;line-height:1.45;color:var(--dsw-alias-label-secondary);margin-top:2px}
.kbta-hint{font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:2px}
.kbta-table .kba-tabver{color:var(--dsw-alias-label-secondary)}
.kbta-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.kbta-search{box-sizing:border-box;width:320px;max-width:100%;height:34px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);padding:0 12px;font:inherit;font-size:12.5px}
.kbta-search:focus{outline:none;border-color:var(--dsw-alias-brand-primary)}
.kbta-n{opacity:.7;font-variant-numeric:tabular-nums}
.kba-sub button .kbta-ini{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:6px;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1);font-size:10px;font-weight:700;flex:none}
.kbta-lockico{display:inline-flex;color:var(--dsw-alias-label-tertiary)}
/* not delivered yet: the card reads as inactive, the chip says what it is (person, 2026-10-30) */
.kbta-lock[data-lock="soon"]{opacity:.72}
.kbta-lock[data-lock="soon"] .kb8-soon{align-self:flex-start;margin-left:0}
.kbta-chip{display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 9px;border-radius:11px;border:1px solid var(--dsw-alias-border-l2);font-size:11px;font-weight:500;color:var(--dsw-alias-label-secondary);white-space:nowrap;max-width:100%;min-width:0;overflow:hidden;text-overflow:ellipsis;box-sizing:border-box;flex:none}
.kbta-chip.ok{border-color:var(--dsw-alias-state-success-primary);color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 60%,var(--dsw-alias-label-primary))}
.kbta-chip.warn{border-color:var(--dsw-alias-state-warn-primary);color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 60%,var(--dsw-alias-label-primary))}
.kbta-chip.err{border-color:var(--dsw-alias-state-error-primary);color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 60%,var(--dsw-alias-label-primary))}
.kba-sub button .kbta-chip{height:18px;padding:0 6px}
.kba-last.kbta-wraprow{flex-wrap:wrap;row-gap:4px}
.kba-last .kbta-chip{flex:0 1 auto}
.kbta-c>.kbta-chip{align-self:flex-start}
.kbta-chips{display:flex;gap:4px;flex-wrap:wrap;align-items:center;min-width:0}
.kba-rowline.kbta-row{grid-template-columns:minmax(0,1fr);padding-top:12px;padding-bottom:12px}
.kbta-cols{display:grid;column-gap:14px;align-items:center;min-width:0}
.kbta-cols-approved{grid-template-columns:minmax(0,2.8fr) minmax(0,1.5fr) minmax(0,1.7fr) minmax(0,1.5fr) 160px}
.kbta-cols-mine{grid-template-columns:minmax(0,2.4fr) minmax(0,1.6fr) minmax(0,3fr) 170px}
.kbta-cols-review{grid-template-columns:minmax(0,2.6fr) minmax(0,1.6fr) minmax(0,1.8fr) minmax(0,1.2fr) 110px}
.kbta[data-role="admin"] .kbta-cols-approved{grid-template-columns:minmax(0,2.8fr) minmax(0,1.5fr) minmax(0,1.7fr) minmax(0,1.5fr) 250px}
.kbta-c{display:flex;flex-direction:column;min-width:0;gap:2px;font-size:12.5px}
.kbta-c-act{flex-direction:row;justify-content:flex-end;align-items:center;gap:6px}
.kbta-wrap{white-space:normal;overflow:visible;text-overflow:clip}
@container (max-width:759px){
  .kbta-table .kba-rowline-head{display:none}
  .kbta-cols,.kbta[data-role="admin"] .kbta-cols-approved{grid-template-columns:minmax(0,1fr) auto;row-gap:6px}
  .kbta-cols>.kbta-c:not(.kbta-c-name):not(.kbta-c-act){grid-column:1 / -1}
  .kbta-cols>.kbta-c-name{grid-column:1;grid-row:1}
  .kbta-cols>.kbta-c-act{grid-column:2;grid-row:1}
}
.kbta-lock,.kbta-empty{display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px;padding:56px 24px;color:var(--dsw-alias-label-secondary)}
.kbta-lock-t,.kbta-empty-t{font-size:16px;font-weight:700;color:var(--dsw-alias-label-primary)}
.kbta-lock-b,.kbta-empty-b{font-size:12.5px;max-width:440px;line-height:1.5}
.kbta-lock-acts{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;justify-content:center}
.kbta-scrim{position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.38);display:flex;justify-content:flex-end}
.kbta-sheet{display:flex;flex-direction:column;box-sizing:border-box;width:620px;max-width:100%;height:100%;background:var(--dsw-alias-bg-layer-1);border-inline-start:1px solid var(--dsw-alias-border-l1);box-shadow:-18px 0 40px rgba(0,0,0,.3);color:var(--dsw-alias-label-primary);font-size:13px;outline:none}
.kbta-shead{display:flex;align-items:flex-start;gap:12px;padding:20px 22px 14px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.kbta-sheadtxt{min-width:0;flex:1}
.kbta-stitle{font-size:17px;font-weight:700;letter-spacing:-.01em;overflow-wrap:anywhere}
.kbta-ssub{font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:2px;overflow-wrap:anywhere}
.kbta-x{width:30px;height:30px;padding:0;justify-content:center;flex:none}
.kbta-sbody{flex:1;min-height:0;overflow-y:auto;padding:4px 22px 20px;display:flex;flex-direction:column}
.kbta-sbody>*{flex:none}
.kbta-sbody>.kbwr-card,.kbta-sbody>.kbta-card,.kbta-sbody>.kbwr-opts{margin-top:10px}
.kbta-sfoot{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:14px 22px;border-top:1px solid var(--dsw-alias-border-l1)}
.kbta-fnote{margin-inline-end:auto;font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbta-lab{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);margin:18px 0 8px}
.kbta-card{box-sizing:border-box;border-radius:14px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);padding:12px 14px;font-size:13px;overflow-wrap:anywhere}
.kbta-dim{color:var(--dsw-alias-label-secondary)}
.kbta-small{font-size:11px}
.kbta-kv{display:grid;grid-template-columns:110px minmax(0,1fr);gap:10px;padding:7px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.kbta-kv:first-child{border-top:0}
.kbta-k{color:var(--dsw-alias-label-secondary);font-size:12px}
.kbta-v{min-width:0}
.kbta-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.kbta-promptbox{white-space:pre-wrap;font-size:12px;line-height:1.5;max-height:220px;overflow:auto;overflow-wrap:anywhere}
.kbta-diff{padding:8px 0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.6}
.kbta-dl{padding:1px 14px;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary)}
.kbta-dl.add{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 16%,transparent);color:var(--dsw-alias-label-primary)}
.kbta-dl.del{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 16%,transparent);color:var(--dsw-alias-label-primary)}
.kbta-dl.gap{color:var(--dsw-alias-label-tertiary);text-align:center}
.kbta-dimline,.kbta-chg{font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbta-chglist{display:flex;flex-direction:column;gap:6px;margin-top:10px}
.kbta-never{display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbta-neverrow{display:flex;align-items:center;gap:8px}
.kbta-neverrow>svg{flex:none}
.kbta-field{display:flex;flex-direction:column;gap:6px;margin-top:18px}
.kbta-lab2{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kbta-input{box-sizing:border-box;width:100%;border-radius:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;padding:10px 12px;resize:vertical}
.kbta-input:focus{outline:none;border-color:var(--dsw-alias-brand-primary)}
.kbta-select{margin-top:8px;resize:none}
.kbta-fieldfoot{display:flex;justify-content:space-between;gap:8px}
.kbta-count{font-size:11px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);flex:none}
.kbta-count.over{color:var(--dsw-alias-state-error-primary);font-weight:600}
.kbta-picks{max-height:260px;overflow:auto}
.kbta-found{align-items:flex-start}
.kbta-foundhead{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kbta-excerpt{margin-top:8px;margin-bottom:6px;font-size:12px;color:var(--dsw-alias-label-secondary);word-break:break-all}
.kbta-grow{flex:1;min-width:0}
.kbta-freq{align-items:center}
.kbta-whyline{margin-top:8px}
.kbta-done{display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px;padding:64px 12px;color:var(--dsw-alias-state-success-primary)}
.kbta-done-t{font-size:16px;font-weight:700;color:var(--dsw-alias-label-primary)}
.kbta-done-b{font-size:12.5px;color:var(--dsw-alias-label-secondary);max-width:380px;line-height:1.5}
.kbta-switchrow{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:18px;padding:12px 14px;border-radius:12px;background:var(--dsw-alias-bg-layer-2)}
.kbta-swt{display:block;font-size:13px;font-weight:600}
.kba-toggle.kbta-toggle{padding:0;flex:none}
.kba-toggle.kbta-toggle:disabled{opacity:.45;cursor:not-allowed}
.kbta-tabs{margin:12px 0 0}
.kba-btn.kbta-sm{height:28px;padding:0 10px;font-size:12px;border-radius:9px}
.kba-btn.kbta-quiet{border-color:transparent;background:transparent;color:var(--dsw-alias-label-secondary)}
.kba-btn.kbta-quiet:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.kba-btn:focus-visible,.kbta-search:focus-visible,.kbta-sheet button:focus-visible,.kbwr-opt:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
@media (max-width:700px){.kbta-sheet{width:100%}.kbta-sbody,.kbta-shead,.kbta-sfoot{padding-inline:16px}}
`), 'kybers: team automations styles')

