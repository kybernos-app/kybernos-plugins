    // ── Goal observations panel
    // A compact monitoring surface above the workspace Goals list: the person names an observation, picks one or more
    // enabled feed sources (web stream, audio stream, MQTT, webhook), a rule and a rhythm. Manual by default; periodic
    // checks only run while the Kybernos host runs (host: goal-observation-host.mjs, route /kybernos/goal-observations).
    // Nothing is invented here: rows, signals, last check, last signal and errors come from the host. Copy reading never
    // runs implicitly beyond a watch the person started; AI summaries need an explicit confirmation, use existing data
    // only and stay ephemeral.
    const KBGOALOBS_CSS = `
.kbgoalobs{container:kbgoalobs / inline-size;display:flex;flex-direction:column;gap:12px;min-width:0;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.45}
.kbgoalobs *{box-sizing:border-box}
.kbgoalobs-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:8px 12px;min-width:0}
.kbgoalobs-heading{flex:1 1 220px;min-width:0}
.kbgoalobs-title{display:flex;align-items:center;gap:7px;margin:0;font-size:15px;font-weight:680;letter-spacing:-.2px;line-height:1.3;min-width:0}
.kbgoalobs-title>svg{flex:none;color:var(--dsw-alias-label-secondary)}
.kbgoalobs-total{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);font-size:11px;font-weight:650;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.kbgoalobs-sub{margin:2px 0 0;font-size:12.5px;color:var(--dsw-alias-label-secondary);line-height:1.45;overflow-wrap:anywhere}
.kbgoalobs-head-acts{display:flex;flex-wrap:wrap;align-items:center;gap:6px;flex:none}
.kbgoalobs-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;max-width:100%;min-height:31px;padding:5px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;font-weight:600;line-height:1.2;cursor:pointer;white-space:nowrap}
.kbgoalobs-btn:hover{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.kbgoalobs-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4f46e5);outline-offset:1px}
.kbgoalobs-btn:disabled{opacity:.5;cursor:default}
.kbgoalobs-btn.pri{border-color:var(--dsw-alias-brand-primary,#4f46e5);background:var(--dsw-alias-brand-primary,#4f46e5);color:var(--dsw-alias-label-primary-foreground,#fff)}
.kbgoalobs-btn.pri:hover{background:var(--dsw-alias-brand-primary,#4f46e5);filter:brightness(1.06)}
.kbgoalobs-btn.quiet{border-color:transparent;background:transparent;color:var(--dsw-alias-label-secondary);padding:5px 8px}
.kbgoalobs-btn.quiet:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kbgoalobs-btn.sm{min-height:28px;padding:4px 8px;font-size:11.5px}
.kbgoalobs-btn svg{flex:none}
.kbgoalobs-form{display:flex;flex-direction:column;gap:11px;padding:13px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);min-width:0}
.kbgoalobs-form-title{margin:0;font-size:13.5px;font-weight:650}
.kbgoalobs-field{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbgoalobs-field-label{display:block;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary);line-height:1.35}
.kbgoalobs-input{width:100%;min-width:0;min-height:34px;padding:6px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;font-weight:400;line-height:1.35}
.kbgoalobs-input:focus{outline:2px solid var(--dsw-alias-brand-primary,#4f46e5);outline-offset:-1px}
.kbgoalobs-input:disabled{opacity:.6;cursor:default}
select.kbgoalobs-input option{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.kbgoalobs-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 12px;min-width:0}
.kbgoalobs-hint{margin:0;font-size:11.5px;font-weight:400;line-height:1.4;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kbgoalobs-fieldset{display:flex;flex-direction:column;gap:5px;margin:0;padding:0;border:0;min-width:0}
.kbgoalobs-legend{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 7px;padding:0;margin:0;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbgoalobs-sources{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:3px 8px;max-height:180px;overflow:auto;padding:6px 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2);min-width:0}
.kbgoalobs-check{display:flex;align-items:center;gap:7px;min-width:0;min-height:28px;padding:3px 5px;border-radius:8px;font-size:12.5px;font-weight:500;line-height:1.35;cursor:pointer}
.kbgoalobs-check:hover{background:var(--dsw-alias-bg-layer-1)}
.kbgoalobs-check[data-usable="false"]{color:var(--dsw-alias-label-secondary)}
.kbgoalobs-check input{flex:none;width:15px;height:15px;margin:0;accent-color:var(--dsw-alias-brand-primary,#4f46e5);cursor:pointer}
.kbgoalobs-check input:disabled{cursor:default}
.kbgoalobs-check svg{flex:none;color:var(--dsw-alias-label-secondary)}
.kbgoalobs-check-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbgoalobs-check-kind,.kbgoalobs-check-state{flex:none;font-size:10.5px;font-weight:600;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kbgoalobs-check-state{padding:1px 6px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px}
.kbgoalobs-sources-foot{display:flex;flex-wrap:wrap;gap:6px;margin-top:1px}
.kbgoalobs-form-foot{display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:7px}
.kbgoalobs-list{display:flex;flex-direction:column;gap:10px;min-width:0}
.kbgoalobs-item{display:flex;flex-direction:column;gap:8px;padding:12px 13px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);min-width:0}
.kbgoalobs-item-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:7px 10px;min-width:0}
.kbgoalobs-item-title{display:flex;flex-wrap:wrap;align-items:center;gap:5px 8px;min-width:0;flex:1 1 170px}
.kbgoalobs-item-name{margin:0;font-size:13.5px;font-weight:650;line-height:1.35;overflow-wrap:anywhere;min-width:0}
.kbgoalobs-actions{display:flex;flex-wrap:wrap;align-items:center;gap:5px;min-width:0}
.kbgoalobs-pill{display:inline-flex;align-items:center;gap:5px;flex:none;padding:3px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;font-size:11px;font-weight:600;line-height:1.2;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kbgoalobs-pill.on{color:var(--dsw-alias-state-success-primary,#15803d);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#15803d) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#15803d) 9%,transparent)}
.kbgoalobs-pill.on:before{content:'';width:6px;height:6px;border-radius:50%;background:currentColor;animation:kbgoalobs-pulse 2s ease-in-out infinite}
.kbgoalobs-pill.off{border-style:dashed}
@keyframes kbgoalobs-pulse{0%,100%{opacity:1}50%{opacity:.35}}
.kbgoalobs-meta{display:flex;flex-wrap:wrap;gap:3px 12px;min-width:0;font-size:12px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.kbgoalobs-meta-item{min-width:0;overflow-wrap:anywhere}
.kbgoalobs-meta-v{color:var(--dsw-alias-label-primary);font-weight:500}
.kbgoalobs-last{display:flex;flex-wrap:wrap;align-items:center;gap:3px 12px;min-width:0;font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbgoalobs-last-main{display:inline-flex;align-items:center;gap:5px;min-width:0;overflow-wrap:anywhere}
.kbgoalobs-last-main svg{flex:none}
.kbgoalobs-cadence{display:inline-flex;align-items:center;gap:5px;min-width:0;font-weight:600;color:var(--dsw-alias-state-success-primary,#15803d);overflow-wrap:anywhere}
.kbgoalobs-cadence svg{flex:none}
.kbgoalobs-alert{display:flex;align-items:flex-start;gap:6px;min-width:0;padding:7px 9px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary,#d93025) 40%,transparent);border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#d93025) 7%,transparent);color:var(--dsw-alias-state-error-primary,#d93025);font-size:12px;line-height:1.45;overflow-wrap:anywhere}
.kbgoalobs-alert>svg{flex:none;margin-top:2px}
.kbgoalobs-alert>span{min-width:0;flex:1 1 auto;overflow-wrap:anywhere}
.kbgoalobs-alert.soft{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kbgoalobs-alert.soft>svg{color:var(--dsw-alias-label-secondary)}
.kbgoalobs-block{display:flex;flex-direction:column;gap:6px;min-width:0}
.kbgoalobs-block + .kbgoalobs-block{border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px}
.kbgoalobs-block-head{display:flex;flex-wrap:wrap;align-items:center;gap:3px 8px;min-width:0}
.kbgoalobs-label{font-size:12px;font-weight:650;letter-spacing:.01em;color:var(--dsw-alias-label-secondary)}
.kbgoalobs-stats{display:flex;flex-wrap:wrap;gap:3px 5px;min-width:0}
.kbgoalobs-stat{display:inline-flex;align-items:baseline;gap:4px;padding:2px 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-2);font-size:11px;line-height:1.35;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kbgoalobs-stat b{font-weight:650;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.kbgoalobs-stat.alerts{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#d93025) 40%,transparent);color:var(--dsw-alias-state-error-primary,#d93025)}
.kbgoalobs-stat.alerts b{color:inherit}
.kbgoalobs-stat.alerts.zero{border-color:var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary)}
.kbgoalobs-history{display:flex;flex-direction:column;gap:4px;max-height:190px;overflow:auto;padding-right:2px;min-width:0}
.kbgoalobs-hrow{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;min-width:0;padding:4px 7px;border-radius:8px;border-left:2px solid transparent;background:var(--dsw-alias-bg-layer-2);font-size:12px;line-height:1.4;overflow-wrap:anywhere}
.kbgoalobs-hrow.alert{border-left-color:var(--dsw-alias-state-error-primary,#d93025)}
.kbgoalobs-hkind{font-weight:650;color:var(--dsw-alias-label-primary)}
.kbgoalobs-hsource{min-width:0;color:var(--dsw-alias-label-secondary)}
.kbgoalobs-time{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}
.kbgoalobs-hnum{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}
.kbgoalobs-alerttag{flex:none;padding:1px 6px;border:1px solid currentColor;border-radius:999px;font-size:10.5px;font-weight:650;line-height:1.35;color:var(--dsw-alias-state-error-primary,#d93025);white-space:nowrap}
.kbgoalobs-notes{display:flex;flex-direction:column;gap:4px;max-height:150px;overflow:auto;min-width:0}
.kbgoalobs-note{display:flex;flex-direction:column;gap:1px;min-width:0;padding:4px 8px;border-left:2px solid var(--dsw-alias-border-l2);font-size:12.5px;line-height:1.45}
.kbgoalobs-note-text{white-space:pre-wrap;overflow-wrap:anywhere}
.kbgoalobs-note-form{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
.kbgoalobs-note-form .kbgoalobs-input{flex:1 1 170px;min-height:31px;padding:5px 9px;font-size:12.5px}
.kbgoalobs-empty{padding:9px 12px;border:1px dashed var(--dsw-alias-border-l1);border-radius:12px;font-size:12.5px;line-height:1.45;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kbgoalobs-loading{padding:2px 0;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kbgoalobs-confirm{display:flex;flex-direction:column;gap:8px;min-width:0;padding:9px 11px;border:1px solid var(--dsw-alias-border-l2);border-radius:11px;background:var(--dsw-alias-bg-layer-2);font-size:12.5px;line-height:1.45}
.kbgoalobs-confirm p{margin:0;overflow-wrap:anywhere}
.kbgoalobs-confirm-acts{display:flex;flex-wrap:wrap;gap:6px}
.kbgoalobs-strip{display:flex;gap:4px;min-width:0}
.kbgoalobs-strip span{flex:1;height:7px;border-radius:4px;background:var(--dsw-alias-border-l2)}
.kbgoalobs-strip span.measured{background:var(--dsw-alias-label-secondary)}
.kbgoalobs-strip span.hit{background:var(--dsw-alias-state-error-primary,var(--dsw-alias-label-primary))}
.kbgoalobs-confirm .kbgoalobs-btn{white-space:normal;overflow-wrap:anywhere;min-height:34px}
.kbgoalobs-ai{display:flex;flex-direction:column;gap:4px;min-width:0;padding:9px 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:11px;background:var(--dsw-alias-bg-layer-2);font-size:12.5px;line-height:1.5}
.kbgoalobs-ai-head{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;font-size:12px;font-weight:650}
.kbgoalobs-ai-head>svg{flex:none}
.kbgoalobs-ai-model{font-size:11px;font-weight:500;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kbgoalobs-ai-text{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
@container kbgoalobs (max-width:520px){
.kbgoalobs-row{grid-template-columns:minmax(0,1fr)}
.kbgoalobs-sources{grid-template-columns:minmax(0,1fr);max-height:210px}
.kbgoalobs-form{padding:11px 12px}
.kbgoalobs-item{padding:11px 12px}
.kbgoalobs-actions{width:100%;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch}
.kbgoalobs-actions .kbgoalobs-btn{white-space:normal;min-height:36px;padding:5px}
.kbgoalobs-actions .kbgoalobs-btn:only-child,.kbgoalobs-actions .kbgoalobs-btn:first-child:nth-last-child(3){grid-column:1/-1}
.kbgoalobs-hnum{overflow-wrap:anywhere;min-width:0}
}
@media (prefers-reduced-motion:reduce){.kbgoalobs-pill.on:before{animation:none}}
`
    const kbGoalErrMessage = (code) => {
      const c = typeof code === 'string' ? code : ''
      switch (c) {
        case 'changed': return kbe('This changed elsewhere. Reload, then try again.', 'Cela a changé ailleurs. Actualise, puis réessaie.')
        case 'unknown-goal': return kbe('This observation no longer exists.', 'Cette observation n’existe plus.')
        case 'invalid-name': return kbe('Name is required (1 to 120 characters).', 'Le nom est requis (1 à 120 caractères).')
        case 'invalid-sources': return kbe('Select at least one source.', 'Sélectionne au moins une source.')
        case 'invalid-source': return kbe('Only a web stream, audio stream, MQTT or webhook source can be observed.', 'Seule une source flux web, flux audio, MQTT ou webhook peut être observée.')
        case 'source-unavailable': return kbe('A selected source is paused or unavailable. Enable it in Sources first.', 'Une source sélectionnée est en pause ou indisponible. Active-la d’abord dans Sources.')
        case 'invalid-rule': return kbe('Choose a valid rule.', 'Choisis une règle valide.')
        case 'invalid-threshold': return kbe('The threshold must be a positive percentage (at most 1 billion).', 'Le seuil doit être un pourcentage positif (1 milliard au maximum).')
        case 'invalid-path': return kbe('The JSON path is too long (200 characters at most).', 'Le chemin JSON est trop long (200 caractères au maximum).')
        case 'invalid-interval': return kbe('The interval must be a whole number of seconds from 60 to 86400.', 'L’intervalle doit être un nombre entier de secondes entre 60 et 86 400.')
        case 'invalid-text': return kbe('Write a note first (1000 characters at most).', 'Écris d’abord une note (1000 caractères au maximum).')
        case 'note-limit': return kbe('This observation already has the maximum number of notes.', 'Cette observation a déjà le nombre maximal de notes.')
        case 'limit': return kbe('This workspace already has the maximum number of observations.', 'Cet espace a déjà le nombre maximal d’observations.')
        case 'duplicate': return kbe('An observation already has this name.', 'Une observation porte déjà ce nom.')
        case 'manual-mode-required': return kbe('Switch to manual mode before reading now.', 'Repasse en mode manuel avant de lire maintenant.')
        case 'goal-required': return kbe('Link an active goal to run periodic checks.', 'Lie un objectif actif pour lancer le suivi périodique.')
        case 'goal-inactive': return kbe('The linked goal is no longer active.', 'L’objectif lié n’est plus en cours.')
        case 'goal-unavailable': return kbe('The linked goal cannot be read right now.', 'L’objectif lié ne peut pas être lu pour le moment.')
        case 'goal-mismatch': return kbe('The linked goal does not match this observation.', 'L’objectif lié ne correspond pas à cette observation.')
        case 'invalid-request': return kbe('The request was not understood. Reload and try again.', 'La demande n’a pas été comprise. Actualise et réessaie.')
        case 'invalid-mode': return kbe('This mode cannot be used now.', 'Ce mode ne peut pas être utilisé maintenant.')
        case 'disposed': return kbe('Observations are unavailable right now. Try again.', 'Les observations sont indisponibles pour le moment. Réessaie.')
        case 'invalid-store': return kbe('The saved observations could not be read.', 'Les observations enregistrées n’ont pas pu être lues.')
        case 'store-error': return kbe('The change could not be saved. Try again.', 'La modification n’a pas pu être enregistrée. Réessaie.')
        case 'origin refused': return kbe('This request was refused. Reload the app and try again.', 'Cette demande a été refusée. Recharge l’application et réessaie.')
        case 'unavailable': return kbe('The source is unavailable.', 'La source est indisponible.')
        case 'busy': return kbe('The source is busy or already being read. Try again.', 'La source est occupée ou déjà en cours de lecture. Réessaie.')
        case 'no-event': return kbe('No new event from the source during this check.', 'Aucun nouvel événement de la source pendant cette vérification.')
        case 'truncated': return kbe('The source response was too long and was truncated.', 'La réponse de la source était trop longue et a été tronquée.')
        case 'evaluation-failed': return kbe('The reading did not match this rule.', 'La lecture ne correspond pas à cette règle.')
        case 'invalid-signal':
        case 'invalid-state': return kbe('The reading could not be kept for this rule.', 'La lecture n’a pas pu être retenue pour cette règle.')
        case 'path not found': return kbe('JSON path not found in the source data.', 'Chemin JSON introuvable dans les données de la source.')
        case 'not a number': return kbe('The value read is not a number.', 'La valeur lue n’est pas un nombre.')
        case 'not a number or JSON': return kbe('The source did not return a number or JSON.', 'La source n’a pas renvoyé de nombre ni de JSON.')
        case 'not finite': return kbe('The value read is not a finite number.', 'La valeur lue n’est pas un nombre fini.')
        case 'non-positive number': return kbe('The value must be a positive number.', 'La valeur doit être un nombre positif.')
        case 'empty text': return kbe('The source returned no data.', 'La source n’a renvoyé aucune donnée.')
        case 'delta overflow': return kbe('The change is too large to compute.', 'La variation est trop grande pour être calculée.')
        case 'invalid threshold': return kbe('The threshold must be a positive percentage.', 'Le seuil doit être un pourcentage positif.')
        default: return ''
      }
    }
    const kbGoalErrText = (code) => kbGoalErrMessage(code) || kbe('Something went wrong. Try again.', 'Une erreur est survenue. Réessaie.')
    const kbGoalErrSoft = (code) => code === 'no-event' || code === 'busy' || code === 'truncated'
    const kbGoalAnalysisError = (code) => {
      const c = typeof code === 'string' ? code : ''
      if (c.indexOf('local model unavailable') === 0) return kbe('No local chat model is available in this profile. Configure one in Models to use summaries.', 'Aucun modèle de chat local n’est disponible dans ce profil. Configure-en un dans Modèles pour utiliser les résumés.')
      if (c.indexOf('local model timed out') === 0) return kbe('The local model took too long to answer.', 'Le modèle local a mis trop de temps à répondre.')
      if (c.indexOf('local model call failed') === 0) return kbe('The local model call failed.', 'L’appel au modèle local a échoué.')
      if (c.indexOf('local model returned an empty answer') === 0) return kbe('The local model returned an empty answer.', 'Le modèle local a renvoyé une réponse vide.')
      if (c === 'no-history') return kbe('There is no observation history to summarize yet.', 'Il n’y a pas encore d’historique à résumer.')
      if (c === 'busy') return kbe('Another summary is already running. Wait a moment.', 'Un autre résumé est déjà en cours. Patiente un instant.')
      if (c === 'analysis-unavailable' || c === 'goal analysis failed') return kbe('The AI summary is unavailable right now.', 'Le résumé IA est indisponible pour le moment.')
      return kbGoalErrMessage(c) || kbe('The AI summary could not be produced.', 'Le résumé IA n’a pas pu être produit.')
    }
    const kbGoalPhaseWord = (phase) => {
      const p = String(phase === null || phase === undefined ? '' : phase).toLowerCase()
      if (p === 'active') return kbe('Active', 'En cours')
      if (p === 'blocked') return kbe('Blocked', 'Bloqué')
      if (p === 'paused') return kbe('Paused', 'En pause')
      if (p === 'complete') return kbe('Done', 'Terminé')
      return p === '' ? '' : String(phase)
    }
    const kbGoalNativeLabel = (n) => {
      const objective = n && typeof n.objective === 'string' && n.objective.trim() !== '' ? n.objective.trim() : kbe('(untitled goal)', '(objectif sans titre)')
      const ph = kbGoalPhaseWord(n ? n.phase : '')
      return ph === '' ? objective : objective + ' · ' + ph
    }
    const kbGoalNativeKey = (n) => JSON.stringify([String(n && n.sessionId !== undefined && n.sessionId !== null ? n.sessionId : ''), String(n && n.goalId !== undefined && n.goalId !== null ? n.goalId : '')])
    const kbGoalParseLink = (value) => {
      if (typeof value !== 'string' || value === '') return null
      try {
        const a = JSON.parse(value)
        if (Array.isArray(a) && typeof a[0] === 'string' && a[0] !== '') return { sessionId: a[0], goalId: typeof a[1] === 'string' ? a[1] : '' }
      } catch (e) { /* not a link */ }
      return null
    }
    const kbGoalLinkKeyForRow = (row, nativeGoals) => {
      if (!row || typeof row.sessionId !== 'string' || row.sessionId === '') return ''
      const found = nativeGoals.find(n => n && n.sessionId === row.sessionId && (!row.goalId || !n.goalId || n.goalId === row.goalId))
      if (found) return kbGoalNativeKey(found)
      return JSON.stringify([row.sessionId, typeof row.goalId === 'string' ? row.goalId : ''])
    }
    const kbGoalSourceKind = (kind) => kind === 'web-stream' ? kbe('Web stream', 'Flux web') : kind === 'audio-stream' ? kbe('Audio · metadata', 'Audio · métadonnées') : kind === 'mqtt' ? 'MQTT' : kind === 'webhook' ? 'Webhook' : (typeof kind === 'string' ? kind : '')
    const kbGoalSourceIcon = (kind) => kind === 'web-stream' ? 'globe' : kind === 'audio-stream' ? 'audio-lines' : kind === 'mqtt' ? 'radio' : kind === 'webhook' ? 'webhook' : 'rss'
    const kbGoalKindWord = (kind) => kind === 'baseline' ? kbe('Baseline', 'Référence') : kind === 'change' ? kbe('Change', 'Changement') : kind === 'variation' ? kbe('Variation', 'Variation') : kind === 'trend' ? kbe('Trend', 'Tendance') : kind === 'stable' ? kbe('Stable', 'Stable') : (typeof kind === 'string' ? kind : '')
    const kbGoalEvery = (sec) => {
      const n = Number(sec)
      if (!Number.isFinite(n) || n <= 0) return ''
      if (n % 3600 === 0) return (n / 3600) + ' h'
      if (n % 60 === 0) return (n / 60) + ' min'
      return n + ' s'
    }
    const kbGoalWhen = (ms) => {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return ''
      const d = new Date(ms)
      if (Number.isNaN(d.getTime())) return ''
      const p = (n) => String(n).padStart(2, '0')
      const now = new Date()
      const same = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
      const hm = p(d.getHours()) + ':' + p(d.getMinutes())
      if (same) return hm
      const y = d.getFullYear() === now.getFullYear() ? '' : d.getFullYear() + '-'
      return y + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + hm
    }
    const kbGoalIso = (ms) => {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return undefined
      try { return new Date(ms).toISOString() } catch (e) { return undefined }
    }
    // A raw percent change can carry many digits: show 6 significant digits, keeping tiny non-zero moves visible.
    const kbGoalPct = (d) => {
      if (typeof d !== 'number' || !Number.isFinite(d)) return ''
      if (d === 0) return '0 %'
      let text
      try {
        const r = Number(d.toPrecision(6))
        text = new Intl.NumberFormat(kbLocaleTag(), { maximumSignificantDigits: 6 }).format(r)
        if (text === '0' || text === '-0') text = String(r)
      } catch (e) { text = String(d) }
      return (d > 0 ? '+' : '') + text + ' %'
    }
    const kbGoalMediaRule = rule => rule === 'vision' || rule === 'sound'
    const kbGoalMediaUnit = rule => rule === 'vision' ? ' %' : rule === 'sound' ? ' dBFS' : ''
    const kbGoalMediaNames = () => ({
      'local-images': kbe('Two images', 'Deux images'),
      'local-video': kbe('Video file', 'Fichier vidéo'),
      'local-screen': kbe('Screen or window', 'Écran ou fenêtre'),
      'local-camera': kbe('Camera', 'Caméra'),
      'local-audio': kbe('Audio file', 'Fichier audio'),
      'local-mic': kbe('Microphone', 'Microphone')
    })
    const kbGoalMediaLabel = rule => rule === 'vision' ? kbe('Visual change', 'Changement visuel') : kbe('Sound level', 'Niveau sonore')
    const kbGoalRuleText = (rule, threshold) => {
      const t = typeof threshold === 'number' && Number.isFinite(threshold) ? threshold : 0
      if (kbGoalMediaRule(rule)) return kbGoalMediaLabel(rule) + ' ≥ ' + t + kbGoalMediaUnit(rule)
      if (rule === 'variation') return kbe('Variation', 'Variation') + ' ≥ ' + String(t) + ' %'
      if (rule === 'trend') return t > 0 ? kbe('Trend', 'Tendance') + ' ≥ ' + String(t) + ' %' : kbe('Trend (direction)', 'Tendance (direction)')
      return kbe('Text change', 'Changement de texte')
    }
    const KbGoalObservations = (props) => {
      const ws = props !== null && props !== undefined ? props.ws : null
      const wid = ws !== null && ws !== undefined && typeof ws.workspaceId === 'string' ? ws.workspaceId : ''
      const nativeGoals = props !== null && props !== undefined && Array.isArray(props.goals) ? props.goals : []
      const openSources = props !== null && props !== undefined && typeof props.openSources === 'function' ? props.openSources : null
      const [data, setData] = React.useState(null)
      const [loadErr, setLoadErr] = React.useState('')
      const [reloadTick, setReloadTick] = React.useState(0)
      const [form, setForm] = React.useState(null)
      const [formErr, setFormErr] = React.useState('')
      const [busyKey, setBusyKey] = React.useState('')
      const [rowErr, setRowErr] = React.useState(null)
      const [noteDrafts, setNoteDrafts] = React.useState({})
      const [confirmId, setConfirmId] = React.useState('')
      const [mediaId, setMediaId] = React.useState('')
      const [canFollow, setCanFollow] = React.useState(false)
      const [localAI, setLocalAI] = React.useState(false)
      const [analysis, setAnalysis] = React.useState({})
      const aliveRef = React.useRef(true)
      const revRef = React.useRef(-1)
      const lockRef = React.useRef(false)
      React.useEffect(() => {
        aliveRef.current = true
        return () => { aliveRef.current = false }
      }, [])
      React.useEffect(() => {
        setData(null); setLoadErr(''); setForm(null); setFormErr(''); setBusyKey(''); setRowErr(null)
        setNoteDrafts({}); setConfirmId(''); setMediaId(''); setAnalysis({})
        revRef.current = -1; lockRef.current = false
      }, [wid])
      React.useEffect(() => {
        if (wid === '') return undefined
        let dead = false
        const ctl = new AbortController()
        setLoadErr('')
        const url = kbApiBase() + '/goal-observations?workspaceId=' + encodeURIComponent(wid)
        fetch(url, { signal: ctl.signal, cache: 'no-store' }).then(r => r.json()).then(j => {
          if (dead) return
          if (j && j.ok === true) {
            const rev = typeof j.rev === 'number' && Number.isFinite(j.rev) ? j.rev : 0
            if (rev < revRef.current) return
            revRef.current = rev
            setData({
              rev,
              goals: Array.isArray(j.goals) ? j.goals : [],
              sources: Array.isArray(j.sources) ? j.sources : [],
            })
            setLoadErr('')
          } else setLoadErr(j && typeof j.error === 'string' && j.error !== '' ? j.error : 'unavailable')
        }).catch(e => { if (!dead && !(e && e.name === 'AbortError')) setLoadErr('unavailable') })
        return () => { dead = true; try { ctl.abort() } catch (e) { /* already aborted */ } }
      }, [wid, reloadTick])
      const silentRefresh = React.useCallback(() => {
        if (wid === '') return
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
        const url = kbApiBase() + '/goal-observations?workspaceId=' + encodeURIComponent(wid)
        fetch(url, { cache: 'no-store' }).then(r => r.json()).then(j => {
          if (!aliveRef.current || !j || j.ok !== true) return
          const rev = typeof j.rev === 'number' && Number.isFinite(j.rev) ? j.rev : 0
          if (rev < revRef.current) return
          revRef.current = rev
          setData(prev => ({
            rev,
            goals: Array.isArray(j.goals) ? j.goals : (prev ? prev.goals : []),
            sources: Array.isArray(j.sources) ? j.sources : (prev ? prev.sources : []),
          }))
        }).catch(() => { /* silent: the next tick reads again */ })
      }, [wid])
      const goals = data && Array.isArray(data.goals) ? data.goals : []
      const sources = data && Array.isArray(data.sources) ? data.sources : []
      const watching = goals.some(g => g && g.mode === 'watch')
      React.useEffect(() => { setMediaId('') }, [data?.rev])
      React.useEffect(() => {
        if (!watching) return undefined
        const timer = setInterval(silentRefresh, 15000)
        return () => clearInterval(timer)
      }, [watching, silentRefresh])
      if (wid === '') return null

      const base = kbApiBase() + '/goal-observations'
      const anyBusy = busyKey !== '' || mediaId !== ''
      const begin = (key) => { if (lockRef.current) return false; lockRef.current = true; setBusyKey(key); return true }
      const end = () => { lockRef.current = false; setBusyKey('') }
      const handleOpenSources = () => { try { if (openSources) openSources() } catch (e) { /* navigation is optional */ } }
      const applyPayload = (j) => {
        if (!j || typeof j.rev !== 'number' || !Number.isFinite(j.rev) || j.rev < revRef.current) return
        revRef.current = j.rev
        setData(prev => ({
          rev: j.rev,
          goals: Array.isArray(j.goals) ? j.goals : (prev ? prev.goals : []),
          sources: Array.isArray(j.sources) ? j.sources : (prev ? prev.sources : []),
        }))
      }
      const send = async (body) => {
        try {
          const res = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ workspaceId: wid, rev: revRef.current }, body)) })
          let j = null
          try { j = await res.json() } catch (e) { j = null }
          if (!j || typeof j !== 'object') return { ok: false, error: 'unavailable' }
          if (j.ok !== true) return { ok: false, error: typeof j.error === 'string' && j.error !== '' ? j.error : 'unavailable' }
          if (typeof j.rev === 'number') applyPayload(j)
          return j
        } catch (e) { return { ok: false, error: 'unavailable' } }
      }
      const sourceName = (id) => {
        const names = kbGoalMediaNames()
        if (Object.hasOwn(names, id)) return names[id]
        for (const s of sources) if (s && s.id === id) return typeof s.name === 'string' && s.name !== '' ? s.name : kbe('Unknown source', 'Source inconnue')
        return kbe('Unknown source', 'Source inconnue')
      }
      const rowLinkedLabel = (row) => {
        const found = nativeGoals.find(n => n && row.sessionId && n.sessionId === row.sessionId && (!row.goalId || !n.goalId || n.goalId === row.goalId))
        if (found) return kbGoalNativeLabel(found)
        return kbe('Linked goal (not in the active list)', 'Objectif lié (absent de la liste active)')
      }
      const setField = (key, value) => {
        setForm(prev => prev ? Object.assign({}, prev, { [key]: value }) : prev)
        if (formErr !== '') setFormErr('')
      }
      const openNew = () => {
        setRowErr(null); setFormErr(''); setConfirmId('')
        setForm({ id: '', name: '', sourceIds: [], link: '', rule: 'change', threshold: '', path: '', intervalSec: '300', wasWatch: false })
      }
      const openEdit = (row) => {
        setRowErr(null); setFormErr(''); setConfirmId('')
        const rule = row.rule
        const t = typeof row.threshold === 'number' && Number.isFinite(row.threshold) ? row.threshold : 0
        setForm({
          id: row.id,
          editRev: revRef.current,
          name: typeof row.name === 'string' ? row.name : '',
          sourceIds: Array.isArray(row.sourceIds) ? row.sourceIds.slice() : [],
          link: kbGoalLinkKeyForRow(row, nativeGoals),
          rule,
          threshold: rule === 'change' || (rule === 'trend' && !t) ? '' : String(t),
          path: typeof row.path === 'string' ? row.path : '',
          intervalSec: String(typeof row.intervalSec === 'number' && Number.isFinite(row.intervalSec) ? row.intervalSec : 300),
          wasWatch: row.mode === 'watch',
        })
      }
      const closeForm = () => { if (anyBusy) return; setForm(null); setFormErr('') }
      const toggleSource = (id, on) => {
        setForm(prev => {
          if (!prev) return prev
          const cur = Array.isArray(prev.sourceIds) ? prev.sourceIds : []
          const has = cur.indexOf(id) !== -1
          if (on && !has) return Object.assign({}, prev, { sourceIds: cur.concat([id]) })
          if (!on && has) return Object.assign({}, prev, { sourceIds: cur.filter(x => x !== id) })
          return prev
        })
        if (formErr !== '') setFormErr('')
      }
      const submitForm = async (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault()
        if (!form || !data) return
        const name = String(form.name === undefined || form.name === null ? '' : form.name).trim()
        const sourceIds = Array.isArray(form.sourceIds) ? form.sourceIds.slice() : []
        const rule = form.rule
        const path = String(form.path === undefined || form.path === null ? '' : form.path).trim()
        const intervalText = String(form.intervalSec === undefined || form.intervalSec === null ? '' : form.intervalSec).trim()
        const intervalSec = Number(intervalText)
        let threshold = 0
        if (rule !== 'change') {
          const rawT = String(form.threshold === undefined || form.threshold === null ? '' : form.threshold).trim().replace(',', '.')
          threshold = rawT === '' ? (rule === 'trend' ? 0 : NaN) : Number(rawT)
        }
        if (name === '') { setFormErr(kbGoalErrText('invalid-name')); return }
        if (sourceIds.length === 0) { setFormErr(kbGoalErrText('invalid-sources')); return }
        if (rule === 'vision' && !(threshold > 0 && threshold <= 100)) { setFormErr(kbe('Enter a percentage above 0 and up to 100.', 'Saisis un pourcentage supérieur à 0 et inférieur ou égal à 100.')); return }
        if (rule === 'sound' && !(threshold > -100 && threshold <= 0)) { setFormErr(kbe('Use a level above −100 and up to 0 dBFS.', 'Choisis un niveau supérieur à −100 et inférieur ou égal à 0 dBFS.')); return }
        if (rule === 'variation' && !(Number.isFinite(threshold) && threshold > 0 && threshold <= 1e9)) { setFormErr(kbGoalErrText('invalid-threshold')); return }
        if (rule === 'trend' && !(Number.isFinite(threshold) && threshold >= 0 && threshold <= 1e9)) { setFormErr(kbGoalErrText('invalid-threshold')); return }
        if (path.length > 200) { setFormErr(kbGoalErrText('invalid-path')); return }
        if (!Number.isInteger(intervalSec) || intervalSec < 60 || intervalSec > 86400) { setFormErr(kbGoalErrText('invalid-interval')); return }
        if (!begin('form')) return
        setFormErr('')
        const link = kbGoalParseLink(form.link)
        const payload = {
          action: form.id ? 'edit' : 'create',
          name,
          sourceIds,
          rule,
          threshold,
          path,
          intervalSec,
          sessionId: link ? link.sessionId : null,
          goalId: link && link.goalId ? link.goalId : null,
        }
        if (form.id) { payload.id = form.id; payload.rev = form.editRev }
        const j = await send(payload)
        if (aliveRef.current) {
          if (j.ok) { setForm(null); setFormErr(''); setRowErr(null) } else setFormErr(kbGoalErrText(j.error))
        }
        end()
      }
      const runAction = async (row, action, fields) => {
        if (!row || !row.id) return
        if (!begin(row.id + ':' + action)) return
        setRowErr(null)
        const j = await send({ action, id: row.id, ...fields })
        if (aliveRef.current && action === 'prepare-media' && j.ok && j.rev === revRef.current) {
          setCanFollow(j.canFollow === true); setLocalAI(j.localAI === true); setMediaId(row.id)
        }
        if (aliveRef.current && j.ok && ['media', 'media-note', 'save-follow', 'pause'].includes(action)) setMediaId('')
        if (aliveRef.current && !j.ok) setRowErr({ id: row.id, error: j.error })
        end()
      }
      const addNote = async (row) => {
        if (!row || !row.id) return
        const raw = noteDrafts[row.id]
        const text = typeof raw === 'string' ? raw.trim() : ''
        if (text === '') { setRowErr({ id: row.id, error: 'invalid-text' }); return }
        if (!begin(row.id + ':note')) return
        setRowErr(null)
        const j = await send({ action: 'note', id: row.id, text })
        if (aliveRef.current) {
          if (j.ok) {
            setNoteDrafts(prev => {
              if (!Object.prototype.hasOwnProperty.call(prev, row.id)) return prev
              const next = Object.assign({}, prev)
              delete next[row.id]
              return next
            })
          } else setRowErr({ id: row.id, error: j.error })
        }
        end()
      }
      const runAnalyze = async (row) => {
        if (!row || !row.id) return
        if (!begin(row.id + ':analyze')) return
        setConfirmId('')
        setRowErr(null)
        let lang = 'fr'
        try { lang = String(kbLangResolve()).split(/[-_]/)[0].toLowerCase() === 'en' ? 'en' : 'fr' } catch (e) { lang = 'fr' }
        setAnalysis(prev => Object.assign({}, prev, { [row.id]: { loading: true } }))
        const j = await send({ action: 'analyze', id: row.id, lang, confirmed: true })
        if (aliveRef.current) {
          if (j.ok && typeof j.text === 'string') {
            setAnalysis(prev => Object.assign({}, prev, { [row.id]: { text: j.text, model: typeof j.model === 'string' ? j.model : '', snapshot: JSON.stringify(row) } }))
          } else {
            setAnalysis(prev => Object.assign({}, prev, { [row.id]: { error: typeof j.error === 'string' && j.error !== '' ? j.error : 'unavailable' } }))
          }
        }
        end()
      }

      const renderSourceRow = (s) => {
        if (!s || typeof s.id !== 'string') return null
        const checked = form.sourceIds.indexOf(s.id) !== -1
        const usable = !s.missing && s.enabled === true && s.available !== false
        const stateText = s.missing ? kbe('Removed', 'Retirée') : s.available === false ? kbe('Unavailable', 'Indisponible') : s.enabled !== true ? kbe('Paused', 'En pause') : ''
        return h('label', { key: s.id, className: 'kbgoalobs-check', 'data-kb': 'goalobs-source-row', 'data-source-id': s.id, 'data-usable': usable ? 'true' : 'false', title: typeof s.name === 'string' ? s.name : '' },
          h('input', { type: 'checkbox', 'data-kb': 'goalobs-source', value: s.id, checked, disabled: !usable && !checked, onChange: e => toggleSource(s.id, e.target.checked) }),
          Icon(kbGoalSourceIcon(s.kind), 14),
          h('span', { className: 'kbgoalobs-check-name' }, typeof s.name === 'string' && s.name !== '' ? s.name : s.id),
          kbGoalSourceKind(s.kind) !== '' ? h('span', { className: 'kbgoalobs-check-kind' }, kbGoalSourceKind(s.kind)) : null,
          stateText !== '' ? h('span', { className: 'kbgoalobs-check-state' }, stateText) : null)
      }
      const renderForm = () => {
        if (!form) return null
        const editing = form.id !== ''
        const srcs = sources.slice()
        for (const sid of form.sourceIds) if (!srcs.some(s => s && s.id === sid)) srcs.push({ id: sid, name: kbe('Unknown source', 'Source inconnue'), kind: '', enabled: false, available: false, missing: true })
        const rule = form.rule
        const media = kbGoalMediaRule(rule)
        const chooseInput = e => {
          const id = e.target.value
          const next = !id ? 'change' : ['local-mic', 'local-audio'].includes(id) ? 'sound' : 'vision'
          setForm({ ...form, sourceIds: id ? [id] : [], rule: next, path: '', intervalSec: '300', threshold: next === 'vision' ? '10' : next === 'sound' ? '-30' : '' })
          setFormErr('')
        }
        const numeric = rule === 'variation' || rule === 'trend'
        const every = kbGoalEvery(form.intervalSec)
        const usableCount = srcs.filter(s => s && s.enabled === true && s.available !== false && !s.missing).length
        const linkOpts = []
        const seen = {}
        for (const n of nativeGoals) {
          if (!n || n.phase !== 'active' || !n.goalId || typeof n.sessionId !== 'string' || n.sessionId === '') continue
          const key = kbGoalNativeKey(n)
          if (seen[key]) continue
          seen[key] = true
          linkOpts.push({ key, label: kbGoalNativeLabel(n) })
        }
        if (form.link !== '' && !seen[form.link]) linkOpts.push({ key: form.link, label: kbe('Linked goal (not in the active list)', 'Objectif lié (absent de la liste active)') })
        return h('form', { className: 'kbgoalobs-form', 'data-kb': 'goalobs-form', 'data-editing': editing ? 'true' : 'false', onSubmit: submitForm, noValidate: true },
          h('h4', { className: 'kbgoalobs-form-title', 'data-kb': 'goalobs-form-title' }, editing ? kbe('Edit observation', 'Modifier l’observation') : kbe('New observation', 'Nouvelle observation')),
          h('label', { className: 'kbgoalobs-field' },
            h('span', { className: 'kbgoalobs-field-label' }, kbe('Name', 'Nom')),
            h('input', { className: 'kbgoalobs-input', type: 'text', 'data-kb': 'goalobs-name', value: form.name, maxLength: 120, autoComplete: 'off', placeholder: media ? (rule === 'sound' ? kbe('e.g. Studio sound check', 'Ex. niveau sonore du studio') : kbe('e.g. Compare two views', 'Ex. comparer deux vues')) : kbe('e.g. Price against my savings goal', 'Ex. prix face à mon objectif d’épargne'), onChange: e => setField('name', e.target.value) })),
          h('label', { className: 'kbgoalobs-field' },
            h('span', { className: 'kbgoalobs-field-label' }, kbe('Input', 'Entrée')),
            h('select', { className: 'kbgoalobs-input', 'data-kb': 'goalobs-input', value: media ? form.sourceIds[0] : '', disabled: editing, onChange: chooseInput },
              h('option', { value: '' }, kbe('Workspace feeds', 'Flux de l’espace')),
              Object.entries(kbGoalMediaNames()).map(([id, name]) => h('option', { key: id, value: id }, name)))),
          media ? h('label', { className: 'kbgoalobs-field' },
            h('span', { className: 'kbgoalobs-field-label' }, kbGoalMediaLabel(rule) + ' · ' + kbe('Alert threshold', 'Seuil d’alerte') + ' (' + kbGoalMediaUnit(rule).trim() + ')'),
            h('input', { className: 'kbgoalobs-input', 'data-kb': 'goalobs-threshold', type: 'number', step: 'any', min: rule === 'vision' ? 0.01 : -99.99, max: rule === 'vision' ? 100 : 0, value: form.threshold, onChange: e => setField('threshold', e.target.value) }),
            h('span', { className: 'kbgoalobs-hint' }, rule === 'vision' ? kbe('Largest share of pixels that change in brightness. Scene analysis is optional.', 'Part maximale de pixels dont la luminosité change. L’analyse de scène est facultative.') : kbe('Highest short-term RMS level. Closer to 0 means louder. Transcription is optional.', 'Niveau RMS maximal sur de courts extraits. Plus il est proche de 0, plus le son est fort. La transcription est facultative.'))) : h('fieldset', { className: 'kbgoalobs-fieldset' },
            h('legend', { className: 'kbgoalobs-legend' }, kbe('Sources', 'Sources'), h('span', { className: 'kbgoalobs-hint' }, kbe('enabled and available only', 'activées et disponibles uniquement'))),
            srcs.length === 0
              ? h('div', { className: 'kbgoalobs-hint', 'data-kb': 'goalobs-no-sources' }, kbe('No web stream, audio stream, MQTT or webhook source in this workspace yet.', 'Aucune source flux web, flux audio, MQTT ou webhook dans cet espace pour le moment.'))
              : h('div', { className: 'kbgoalobs-sources', 'data-kb': 'goalobs-sources', role: 'group', 'aria-label': kbe('Sources to observe', 'Sources à observer') }, srcs.map(renderSourceRow)),
            srcs.length > 0 && usableCount === 0 ? h('p', { className: 'kbgoalobs-hint' }, kbe('Enable a source in Sources first; a paused or unavailable source cannot be observed.', 'Active d’abord une source dans Sources ; une source en pause ou indisponible ne peut pas être observée.')) : null,
            openSources ? h('div', { className: 'kbgoalobs-sources-foot' }, h('button', { type: 'button', className: 'kbgoalobs-btn quiet sm', 'data-kb': 'goalobs-open-sources', onClick: handleOpenSources }, kbe('Open Sources', 'Ouvrir Sources'))) : null),
          media ? null : h('div', { className: 'kbgoalobs-row' },
            h('label', { className: 'kbgoalobs-field' },
              h('span', { className: 'kbgoalobs-field-label' }, kbe('Rule', 'Règle')),
              h('select', { className: 'kbgoalobs-input', 'data-kb': 'goalobs-rule', value: rule, onChange: e => setField('rule', e.target.value) },
                h('option', { value: 'change' }, kbe('Text change', 'Changement de texte')),
                h('option', { value: 'variation' }, kbe('Variation (%)', 'Variation (%)')),
                h('option', { value: 'trend' }, kbe('Trend (%)', 'Tendance (%)')))),
            h('label', { className: 'kbgoalobs-field' },
              h('span', { className: 'kbgoalobs-field-label' }, kbe('Threshold (%)', 'Seuil (%)')),
              h('input', { className: 'kbgoalobs-input', type: 'number', inputMode: 'decimal', step: 'any', min: '0', 'data-kb': 'goalobs-threshold', value: form.threshold, disabled: !numeric, placeholder: rule === 'variation' ? '2' : (rule === 'trend' ? kbe('optional', 'facultatif') : '—'), onChange: e => setField('threshold', e.target.value) }),
              h('span', { className: 'kbgoalobs-hint' }, numeric ? kbe('Percent move that raises an alert.', 'Variation en pourcentage qui déclenche une alerte.') : kbe('Not used for a text change.', 'Inutilisé pour un changement de texte.')))),
          media ? null : h('label', { className: 'kbgoalobs-field' },
            h('span', { className: 'kbgoalobs-field-label' }, kbe('Numeric JSON path (optional)', 'Chemin JSON numérique (facultatif)')),
            h('input', { className: 'kbgoalobs-input', type: 'text', 'data-kb': 'goalobs-path', value: form.path, disabled: !numeric, maxLength: 200, autoComplete: 'off', placeholder: 'price', onChange: e => setField('path', e.target.value) }),
            h('span', { className: 'kbgoalobs-hint' }, numeric
              ? kbe('Dotted path in a JSON answer (e.g. result.price). Empty reads a plain number or the “price” field.', 'Chemin en points dans une réponse JSON (ex. result.price). Vide : lit un nombre brut ou le champ « price ».')
              : kbe('The source text is compared as-is.', 'Le texte de la source est comparé tel quel.'))),
          h('div', { className: media ? 'kbgoalobs-block' : 'kbgoalobs-row' },
            h('label', { className: 'kbgoalobs-field' },
              h('span', { className: 'kbgoalobs-field-label' }, kbe('Linked goal (optional)', 'Objectif lié (facultatif)')),
              h('select', { className: 'kbgoalobs-input', 'data-kb': 'goalobs-goal', value: form.link, onChange: e => setField('link', e.target.value) },
                h('option', { value: '' }, kbe('None — standalone observation', 'Aucun — observation autonome')),
                linkOpts.map(o => h('option', { key: o.key, value: o.key }, o.label)))),
            media ? null : h('label', { className: 'kbgoalobs-field' },
              h('span', { className: 'kbgoalobs-field-label' }, kbe('Interval (seconds)', 'Intervalle (secondes)')),
              h('input', { className: 'kbgoalobs-input', type: 'number', inputMode: 'numeric', step: '1', min: '60', max: '86400', 'data-kb': 'goalobs-interval', value: form.intervalSec, onChange: e => setField('intervalSec', e.target.value) }),
              h('span', { className: 'kbgoalobs-hint', 'data-kb': 'goalobs-interval-hint' }, every ? kbe('Every ' + every + ' while watching.', 'Toutes les ' + every + ' en suivi.') : kbe('60 to 86400 seconds.', 'De 60 à 86 400 secondes.')))),
          h('p', { className: 'kbgoalobs-hint', 'data-kb': 'goalobs-form-hint' },
            media ? kbe('Manual only. Creating an observation does not open a file or start a device.', 'Mode manuel uniquement. Créer une observation n’ouvre aucun fichier et n’active aucun appareil.') : rule === 'change'
              ? kbe('The first reading is the baseline. Each change raises an alert.', 'La première lecture sert de référence. Chaque changement déclenche une alerte.')
              : rule === 'trend'
                ? kbe('Compares up to five readings per source. Leave the threshold blank for direction only, without alerts.', 'Compare jusqu’à cinq relevés par source. Laisse le seuil vide pour suivre la tendance sans alerte.')
                : kbe('Alerts when the change from the previous reading reaches the threshold, up or down.', 'Alerte si la hausse ou la baisse depuis le dernier relevé atteint le seuil.')),
          form.wasWatch ? h('p', { className: 'kbgoalobs-hint', 'data-kb': 'goalobs-edit-watch-hint' }, kbe('Saving an edit stops periodic checks: press Start periodic checks again afterwards.', 'Enregistrer une modification arrête le suivi périodique : relance-le ensuite avec Démarrer le suivi.')) : null,
          formErr !== '' ? h('div', { className: 'kbgoalobs-alert', role: 'alert', 'data-kb': 'goalobs-form-error' }, Icon('triangleAlert', 14), h('span', null, formErr)) : null,
          h('div', { className: 'kbgoalobs-form-foot' },
            h('button', { type: 'button', className: 'kbgoalobs-btn', 'data-kb': 'goalobs-cancel', disabled: anyBusy, onClick: closeForm }, kbe('Cancel', 'Annuler')),
            h('button', { type: 'submit', className: 'kbgoalobs-btn pri', 'data-kb': 'goalobs-save', disabled: anyBusy || !data }, busyKey === 'form' ? kbe('Saving…', 'Enregistrement…') : (editing ? kbe('Save changes', 'Enregistrer') : kbe('Create observation', 'Créer l’observation')))))
      }
      const renderItem = (row) => {
        if (!row || typeof row.id !== 'string') return null
        const mode = row.mode === 'watch' || row.mode === 'paused' ? row.mode : 'manual'
        const history = Array.isArray(row.history) ? row.history : []
        const notes = Array.isArray(row.notes) ? row.notes : []
        const sourceIds = Array.isArray(row.sourceIds) ? row.sourceIds : []
        const rule = row.rule
        const media = kbGoalMediaRule(rule)
        const threshold = typeof row.threshold === 'number' && Number.isFinite(row.threshold) ? row.threshold : 0
        const intervalSec = typeof row.intervalSec === 'number' && Number.isFinite(row.intervalSec) ? row.intervalSec : 300
        const every = kbGoalEvery(intervalSec)
        const err = typeof row.error === 'string' && row.error !== '' ? row.error : ''
        const errMsg = err === '' ? '' : (kbGoalErrMessage(err) || err)
        const busy = busyKey.indexOf(row.id + ':') === 0 ? busyKey.slice(row.id.length + 1) : ''
        const draft = typeof noteDrafts[row.id] === 'string' ? noteDrafts[row.id] : ''
        const result = analysis[row.id]
        const ai = result?.snapshot && result.snapshot !== JSON.stringify(row) ? null : result
        const lastAt = typeof row.lastAt === 'number' && row.lastAt > 0 ? row.lastAt : 0
        const lastCheckAt = typeof row.lastCheckAt === 'number' && row.lastCheckAt > 0 ? row.lastCheckAt : lastAt
        const names = sourceIds.map(sourceName).join(', ')
        const stats = { baseline: 0, change: 0, stable: 0, variation: 0, trend: 0, alert: 0 }
        for (const entry of history) {
          const s = entry && entry.signal
          if (!s) continue
          if (Object.prototype.hasOwnProperty.call(stats, s.kind)) stats[s.kind]++
          if (s.alert === true) stats.alert++
        }
        const statOrder = ['baseline', 'change', 'stable', 'variation', 'trend', 'alert']
        const statLabel = (k) => k === 'baseline' ? kbe('Baseline', 'Référence') : k === 'change' ? kbe('Change', 'Changement') : k === 'stable' ? kbe('Stable', 'Stable') : k === 'variation' ? kbe('Variation', 'Variation') : k === 'trend' ? kbe('Trend', 'Tendance') : kbe('Alerts', 'Alertes')
        const statChips = statOrder.filter(k => k === 'alert' || stats[k] > 0).map(k => h('span', { key: k, className: 'kbgoalobs-stat' + (k === 'alert' ? ' alerts' + (stats.alert === 0 ? ' zero' : '') : ''), 'data-kb': 'goalobs-stat', 'data-kind': k }, statLabel(k) + ' ', h('b', null, String(stats[k]))))
        const ordered = history.slice().reverse()
        return h('article', { key: row.id, className: 'kbgoalobs-item', 'data-kb': 'goalobs-item', 'data-id': row.id, 'data-mode': mode, 'data-error': err === '' ? 'false' : 'true' },
          h('header', { className: 'kbgoalobs-item-head' },
            h('div', { className: 'kbgoalobs-item-title' },
              h('h4', { className: 'kbgoalobs-item-name', 'data-kb': 'goalobs-item-name' }, typeof row.name === 'string' ? row.name : ''),
              h('span', { className: 'kbgoalobs-pill' + (mode === 'watch' ? ' on' : mode === 'paused' ? ' off' : ''), 'data-kb': 'goalobs-mode', 'data-mode': mode }, mode === 'watch' ? kbe('Periodic', 'Périodique') : mode === 'paused' ? kbe('Paused', 'En pause') : kbe('Manual', 'Manuel'))),
            h('div', { className: 'kbgoalobs-actions' },
              mode === 'manual' ? h('button', { type: 'button', className: 'kbgoalobs-btn pri', 'data-kb': 'goalobs-sample', disabled: anyBusy || (media && !!form), onClick: () => {
                if (!media) return runAction(row, 'sample')
                setConfirmId(''); return runAction(row, 'prepare-media', { sourceId: sourceIds[0] })
              } }, Icon('eye', 14), media ? kbe('Prepare check', 'Préparer la mesure') : busy === 'sample' ? kbe('Reading…', 'Lecture…') : kbe('Read now', 'Lire maintenant')) : null,
              mode === 'watch' || (media && mode === 'manual') ? h('button', { type: 'button', className: 'kbgoalobs-btn', 'data-kb': 'goalobs-pause', disabled: anyBusy, onClick: () => runAction(row, 'pause') }, Icon('pause', 13), busy === 'pause' ? kbe('Pausing…', 'Mise en pause…') : kbe('Pause', 'Mettre en pause')) : null,
              mode === 'paused' ? h('button', { type: 'button', className: 'kbgoalobs-btn', 'data-kb': 'goalobs-manual', disabled: anyBusy, onClick: () => runAction(row, 'manual') }, Icon('eye', 14), busy === 'manual' ? kbe('Resuming…', 'Reprise…') : kbe('Resume manual', 'Reprendre en manuel')) : null,
              !media && mode !== 'watch' ? h('button', { type: 'button', className: mode === 'paused' ? 'kbgoalobs-btn pri' : 'kbgoalobs-btn', 'data-kb': 'goalobs-watch', disabled: anyBusy, onClick: () => runAction(row, 'watch') }, Icon('play', 13), busy === 'watch' ? kbe('Starting…', 'Démarrage…') : kbe('Start periodic checks', 'Démarrer le suivi périodique')) : null,
              h('button', { type: 'button', className: 'kbgoalobs-btn', 'data-kb': 'goalobs-edit', disabled: anyBusy || form !== null, onClick: () => openEdit(row) }, Icon('pencil', 13), kbe('Edit', 'Modifier')),
              h('button', { type: 'button', className: 'kbgoalobs-btn', 'data-kb': 'goalobs-analyze', disabled: anyBusy || history.length === 0, 'aria-expanded': confirmId === row.id ? 'true' : 'false', title: history.length === 0 ? kbe('Run Read now first: there is no observation data yet.', 'Lance d’abord Lire maintenant : il n’y a pas encore de données d’observation.') : undefined, onClick: () => { if (!anyBusy && history.length > 0) setConfirmId(confirmId === row.id ? '' : row.id) } }, Icon('sparkles', 13), kbe('AI summary', 'Résumé IA')))),
          media && mediaId === row.id && mode === 'manual' ? h(KbGoalMediaReview, { key: wid + row.id + ':' + data.rev, row, rev: data.rev, wid, localAI, canFollow, busy: !!busyKey, close: () => setMediaId(''), save: fields => runAction(row, fields.readings ? 'save-follow' : fields.keepText ? 'media-note' : 'media', fields) }) : null,
          h('div', { className: 'kbgoalobs-meta', 'data-kb': 'goalobs-meta' },
            h('span', { className: 'kbgoalobs-meta-item' }, kbe('Sources', 'Sources') + ' ', h('span', { className: 'kbgoalobs-meta-v' }, names || '—')),
            h('span', { className: 'kbgoalobs-meta-item' }, kbe('Rule', 'Règle') + ' ', h('span', { className: 'kbgoalobs-meta-v' }, kbGoalRuleText(rule, threshold))),
            rule !== 'change' && typeof row.path === 'string' && row.path !== '' ? h('span', { className: 'kbgoalobs-meta-item' }, kbe('Path', 'Chemin') + ' ', h('span', { className: 'kbgoalobs-meta-v' }, row.path)) : null,
            media ? null : h('span', { className: 'kbgoalobs-meta-item' }, kbe('Interval', 'Intervalle') + ' ', h('span', { className: 'kbgoalobs-meta-v' }, every))),
          row.sessionId ? h('div', { className: 'kbgoalobs-meta', 'data-kb': 'goalobs-item-goal' }, h('span', { className: 'kbgoalobs-meta-item' }, kbe('Linked goal', 'Objectif lié') + ' ', h('span', { className: 'kbgoalobs-meta-v' }, rowLinkedLabel(row)))) : null,
          h('div', { className: 'kbgoalobs-last' },
            h('span', { className: 'kbgoalobs-last-main', 'data-kb': 'goalobs-last' }, Icon('clock', 13), lastCheckAt > 0 ? kbe('Last check ', 'Dernière vérification ') + kbGoalWhen(lastCheckAt) : kbe('Never checked', 'Jamais vérifiée')),
            lastAt > 0 ? h('span', { className: 'kbgoalobs-last-main', 'data-kb': 'goalobs-last-signal' }, kbe('Last signal ', 'Dernier signal ') + kbGoalWhen(lastAt)) : null,
            mode === 'watch' ? h('span', { className: 'kbgoalobs-cadence', 'data-kb': 'goalobs-cadence' }, Icon('activity', 13), kbe('Checks every ' + every + ' while Kybernos is running on this computer.', 'Vérifie toutes les ' + every + ' tant que Kybernos tourne sur cet ordinateur.')) : null),
          err !== '' ? h('div', { className: 'kbgoalobs-alert' + (kbGoalErrSoft(err) ? ' soft' : ''), role: 'alert', 'data-kb': 'goalobs-error', 'data-code': err }, Icon('triangleAlert', 14), h('span', null, kbe('Last check: ', 'Dernière vérification : ') + errMsg)) : null,
          rowErr && rowErr.id === row.id ? h('div', { className: 'kbgoalobs-alert', role: 'alert', 'data-kb': 'goalobs-action-error', 'data-code': rowErr.error }, Icon('triangleAlert', 14), h('span', null, kbGoalErrText(rowErr.error))) : null,
          confirmId === row.id ? h('div', { className: 'kbgoalobs-confirm', 'data-kb': 'goalobs-analyze-confirm-box', role: 'group', 'aria-label': kbe('Confirm AI summary', 'Confirmer le résumé IA') },
            h('p', null, kbe('Summarize this observation’s name, rule, recent signals and notes with your local model? No raw source content is sent. The summary is not saved.', 'Résumer le nom, la règle, les derniers signaux et les notes de cette observation avec ton modèle local ? Le contenu brut des sources n’est pas transmis. Le résumé n’est pas enregistré.')),
            h('div', { className: 'kbgoalobs-confirm-acts' },
              h('button', { type: 'button', className: 'kbgoalobs-btn pri', 'data-kb': 'goalobs-analyze-confirm', disabled: anyBusy, onClick: () => runAnalyze(row) }, busy === 'analyze' ? kbe('Summarizing…', 'Rédaction…') : kbe('Confirm and send', 'Confirmer et envoyer')),
              h('button', { type: 'button', className: 'kbgoalobs-btn', 'data-kb': 'goalobs-analyze-cancel', disabled: anyBusy, onClick: () => setConfirmId('') }, kbe('Cancel', 'Annuler')))) : null,
          ai ? h('div', { className: 'kbgoalobs-ai', 'data-kb': 'goalobs-ai' },
            h('div', { className: 'kbgoalobs-ai-head' },
              Icon('sparkles', 14),
              h('span', null, ai.error ? kbe('AI summary unavailable', 'Résumé IA indisponible') : kbe('AI summary', 'Résumé IA')),
              ai.model ? h('span', { className: 'kbgoalobs-ai-model', 'data-kb': 'goalobs-ai-model' }, ai.model) : null,
              !ai.error && !ai.loading ? h('span', { className: 'kbgoalobs-hint' }, kbe('Ephemeral, not saved.', 'Éphémère, non enregistré.')) : null),
            ai.loading
              ? h('p', { className: 'kbgoalobs-hint', 'data-kb': 'goalobs-analyze-loading', role: 'status' }, kbe('Writing a summary from the existing data…', 'Rédaction d’un résumé à partir des données existantes…'))
              : ai.error
                ? h('div', { className: 'kbgoalobs-alert', role: 'alert', 'data-kb': 'goalobs-analyze-error', 'data-code': ai.error }, Icon('triangleAlert', 14), h('span', null, kbGoalAnalysisError(ai.error)))
                : h('p', { className: 'kbgoalobs-ai-text', 'data-kb': 'goalobs-analyze-text' }, typeof ai.text === 'string' ? ai.text : '')) : null,
          h('div', { className: 'kbgoalobs-block' },
            h('div', { className: 'kbgoalobs-block-head' },
              h('span', { className: 'kbgoalobs-label' }, kbe('History', 'Historique')),
              history.length > 0 ? h('div', { className: 'kbgoalobs-stats', 'data-kb': 'goalobs-stats' }, statChips) : null),
            history.length === 0
              ? h('div', { className: 'kbgoalobs-hint', 'data-kb': 'goalobs-history-empty' }, kbe('No signal yet.', 'Aucun signal pour le moment.'))
              : h('div', { className: 'kbgoalobs-history', 'data-kb': 'goalobs-history', role: 'list' }, ordered.map((entry, i) => {
                const s = entry && entry.signal && typeof entry.signal === 'object' ? entry.signal : {}
                const kind = typeof s.kind === 'string' ? s.kind : ''
                const at = entry && typeof entry.at === 'number' ? entry.at : 0
                const alert = s.alert === true
                return h('div', { key: String(i) + ':' + String(at), className: 'kbgoalobs-hrow' + (alert ? ' alert' : ''), role: 'listitem', 'data-kb': 'goalobs-history-row', 'data-kind': kind, 'data-alert': alert ? 'true' : 'false', 'data-source-id': entry && typeof entry.sourceId === 'string' ? entry.sourceId : '' },
                  h('time', { className: 'kbgoalobs-time', dateTime: kbGoalIso(at) }, kbGoalWhen(at)),
                  h('span', { className: 'kbgoalobs-hsource' }, sourceName(entry ? entry.sourceId : '')),
                  h('span', { className: 'kbgoalobs-hkind' }, media ? kbGoalMediaLabel(kind) : kbGoalKindWord(kind)),
                  typeof s.value === 'number' && Number.isFinite(s.value) ? h('span', { className: 'kbgoalobs-hnum', 'data-kb': 'goalobs-value' }, String(s.value) + kbGoalMediaUnit(kind)) : null,
                  media && s.follow ? h('span', { className: 'kbgoalobs-hint', 'data-kb': 'goalobs-follow-history' }, kbGoalFollowLabel(s.follow.policy) + ' · ' + s.follow.seconds + ' s · ' + s.follow.hits + '/' + s.follow.seconds / 5 + ' ≥ ' + s.follow.threshold + kbGoalMediaUnit(kind)) : null,
                  typeof s.deltaPct === 'number' && Number.isFinite(s.deltaPct) ? h('span', { className: 'kbgoalobs-hnum', 'data-kb': 'goalobs-delta' }, kbGoalPct(s.deltaPct)) : null,
                  !media && typeof s.count === 'number' && Number.isFinite(s.count) ? h('span', { className: 'kbgoalobs-hnum', 'data-kb': 'goalobs-count' }, kbe('window ', 'fenêtre ') + String(s.count)) : null,
                  alert ? h('span', { className: 'kbgoalobs-alerttag', 'data-kb': 'goalobs-alert' }, kbe('Alert', 'Alerte')) : null)
              }))),
          h('div', { className: 'kbgoalobs-block' },
            h('div', { className: 'kbgoalobs-block-head' },
              h('span', { className: 'kbgoalobs-label' }, kbe('Notes', 'Notes')),
              notes.length > 0 ? h('span', { className: 'kbgoalobs-hint' }, String(notes.length)) : null),
            notes.length === 0
              ? h('div', { className: 'kbgoalobs-hint', 'data-kb': 'goalobs-notes-empty' }, kbe('No note yet. Notes stay on this observation.', 'Aucune note pour le moment. Les notes restent sur cette observation.'))
              : h('div', { className: 'kbgoalobs-notes', 'data-kb': 'goalobs-notes', role: 'list' }, notes.map((n, i) => h('div', { key: String(i) + ':' + String(n && n.at), className: 'kbgoalobs-note', role: 'listitem', 'data-kb': 'goalobs-note' },
                h('div', { className: 'kbgoalobs-note-text' }, n && typeof n.text === 'string' ? n.text : ''),
                h('time', { className: 'kbgoalobs-time', dateTime: kbGoalIso(n && n.at) }, kbGoalWhen(n && n.at))))),
            h('div', { className: 'kbgoalobs-note-form' },
              h('input', { type: 'text', className: 'kbgoalobs-input', 'data-kb': 'goalobs-note-input', value: draft, maxLength: 1000, placeholder: kbe('Add a note about this observation…', 'Ajouter une note sur cette observation…'), 'aria-label': kbe('Note about this observation', 'Note sur cette observation'), onChange: e => { const v = e.target.value; setNoteDrafts(prev => Object.assign({}, prev, { [row.id]: v })) }, onKeyDown: e => { if (e.key === 'Enter') { e.preventDefault(); addNote(row) } } }),
              h('button', { type: 'button', className: 'kbgoalobs-btn sm', 'data-kb': 'goalobs-note-add', disabled: anyBusy || draft.trim() === '', onClick: () => addNote(row) }, busy === 'note' ? kbe('Adding…', 'Ajout…') : kbe('Add note', 'Ajouter'))))
        )
      }

      return h('section', { className: 'kbgoalobs', 'data-kb': 'goalobs-panel', 'aria-label': kbe('Goal observations', 'Observations d’objectifs') },
        h('style', null, KBGOALOBS_CSS),
        h('div', { className: 'kbgoalobs-head' },
          h('div', { className: 'kbgoalobs-heading' },
            h('h3', { className: 'kbgoalobs-title' }, Icon('target', 16), h('span', null, kbe('Goal observations', 'Observations d’objectifs')), data && goals.length > 0 ? h('span', { className: 'kbgoalobs-total', 'data-kb': 'goalobs-total' }, String(goals.length)) : null, h(KbWsInfo, { about: kbe('goal observations', 'les observations d’objectifs'), text: kbe('Check a feed, compare images or measure sound. Only feeds support periodic checks.', 'Consulte un flux, compare des images ou mesure un son. Seuls les flux acceptent le suivi périodique.') }))),
          h('div', { className: 'kbgoalobs-head-acts' },
            h('button', { type: 'button', className: 'kbgoalobs-btn quiet', 'data-kb': 'goalobs-reload', disabled: loadErr === '' && data === null, 'aria-label': kbe('Reload observations', 'Actualiser les observations'), title: kbe('Reload', 'Actualiser'), onClick: () => { setLoadErr(''); setReloadTick(x => x + 1) } }, Icon('refresh', 14)),
            h('button', { type: 'button', className: 'kbgoalobs-btn pri', 'data-kb': 'goalobs-new', disabled: !data || anyBusy || form !== null, onClick: openNew }, Icon('plus', 14), kbe('New observation', 'Nouvelle observation')))),
        loadErr !== '' ? h('div', { className: 'kbgoalobs-alert', role: 'alert', 'data-kb': 'goalobs-load-error', 'data-code': loadErr }, Icon('triangleAlert', 14), h('span', null, kbGoalErrText(loadErr)), h('button', { type: 'button', className: 'kbgoalobs-btn sm', 'data-kb': 'goalobs-retry', onClick: () => { setLoadErr(''); setReloadTick(x => x + 1) } }, kbe('Retry', 'Réessayer'))) : null,
        form ? renderForm() : null,
        data === null
          ? (loadErr === '' ? h('div', { className: 'kbgoalobs-loading', 'data-kb': 'goalobs-loading', role: 'status' }, kbe('Loading…', 'Chargement…')) : null)
          : goals.length === 0
            ? (form ? null : h('div', { className: 'kbgoalobs-empty', 'data-kb': 'goalobs-empty' }, kbe('Choose a workspace feed, a file or a device. All observations start in manual mode.', 'Choisis un flux de l’espace, un fichier ou un appareil. Chaque observation démarre en mode manuel.')))
            : h('div', { className: 'kbgoalobs-list', 'data-kb': 'goalobs-list' }, goals.map(renderItem)))
    }
