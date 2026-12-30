// ═══════════════════════════════════════════════════════════════════════════
// kybernos-maintenance — client. Settings page « About » (À propos).
//
// The section id stays `kybernos-maintenance` (stored state and tests depend on
// it); only the visible label changed. The page merges identity and
// maintenance, one question per block:
//   · IDENTITY   : the Kybernos wordmark (shared brand component, with a text
//                  fallback), a « Version <x> · beta » line, « Check now » ;
//   · STATUS     : one compact block — dot + state label + one-line verdict +
//                  « Copy the command » when there is something to do ;
//   · NUMBERS    : three tiles — DSH engine · Kybernos · Tested zone ;
//   · LINKS      : licence, trademark policy, modules (plain text: there is no
//                  safe in-app link to those files or to another Settings
//                  section) ;
//   · TECHNICAL DETAILS : ONE collapsed disclosure holding everything else —
//                  the four stat cards (Engine, Plugin, Compatibility, Update),
//                  the last operation, earlier updates, the update procedure,
//                  the plugin contract, the per-version compatibility matrix
//                  and the engine surfaces. Open/closed is remembered in
//                  localStorage, closed by default.
// Data: GET /kybernos-maintenance/state (host, read-only). The client invents
// nothing: levels and notes are computed host side.
// ═══════════════════════════════════════════════════════════════════════════

window.__ModuleLoader__.load(((m) => {
  // A fault here disables this plugin, never the page (AGENTS.md rule 2; test-client-factory-guard.mjs).
  const make = m.factory
  const off = (e) => { try { console.error('[' + m.id + '] load failed: plugin disabled, GUI preserved', e) } catch (e2) { /* no console */ } }
  m.factory = (...given) => {
    try {
      const made = make(...given)
      const start = made.apply
      if (typeof start === 'function') made.apply = function (...ctx) { try { return start.apply(this, ctx) } catch (e) { off(e) } }
      return made
    } catch (e) { off(e); return { apply () { /* disabled after a load error */ } } }
  }
  return m
})({
  id: '@local/kybernos-maintenance',
  factory (require) {
    const React = require('react')
    const h = React.createElement
    /** The page's head: its title and its « ? » through the Suite's Title (one style for every page title, the button right after the text); the bare title where the Suite is not there. */
    const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }

    // Language: French ONLY when the resolved language is French (« kybernos », the product's own French, or an fr tag). Every other
    // language, translated or not, gets English, and so does a page whose resolver is absent or throws (the same rule as kbt in the
    // main plugin, read through the resolver it exposes).
    const lang = () => {
      try {
        const l = String(typeof window.__KB_LANG_RESOLVE__ === 'function' ? window.__KB_LANG_RESOLVE__() : (localStorage.getItem('kybernos.theme.lang') || '')) // the stored choice when the resolver is not there yet (this bundle may load first)
        return l === 'kybernos' || l.split(/[-_]/)[0].toLowerCase() === 'fr' ? 'fr' : 'en'
      } catch (e) { return 'en' }
    }
    // kt(fr, en): a pair of labels. The HOST speaks English (decision D1); a French page shows the French of a level through nv() and
    // of a host sentence through hs(), from the tables below.
    const kt = (fr, en) => (lang() === 'fr' ? fr : en)
    const FR_LEVEL = { Perfect: 'Parfaite', Compatible: 'Compatible', Partial: 'Partielle', 'Out of range': 'Hors zone', Unknown: 'Inconnue', None: 'Aucune', Possible: 'Possible', Recommended: 'Recommandée', Required: 'Requise' }
    const nv = (n) => (lang() === 'fr' && FR_LEVEL[n] !== undefined ? FR_LEVEL[n] : n)
    // The French of the host's sentences. A sentence that is not here is shown as the host wrote it (English): the test of the bundle
    // reads the frames from the host sources, so a new sentence fails there until it has its entry. The pieces a sentence quotes
    // (a patch, a native capability) are translated on their own, through the same table.
    const FR_HOST = {
      'unknown': 'inconnu',
      'tested': 'testée',
      'installed': 'installée',
      'A Kybernos package of the profile is pinned to a different version than the engine.': 'Un paquet Kybernos du profil est épinglé à une autre version que le moteur.',
      'The server started before the last update: it is still serving the old engine. Restart Kybernos.': 'Le serveur a démarré avant la dernière mise à jour : il sert encore l’ancien moteur. Redémarre Kybernos.',
      'Engine outside the supported range — go back to the tested version or wait for a matching plugin.': 'Moteur hors de la zone supportée — reviens à la version testée ou attends un plugin adapté.',
      'npm registry unreachable — cannot tell whether an update exists.': 'Registre npm injoignable — impossible de savoir si une mise à jour existe.',
      'A newer engine version would re-enable the patches that are not applied.': 'Une version plus récente du moteur réactiverait les retouches non posées.',
      'Published version ready; within the supported range, no rush.': 'Version publiée prête ; dans la zone supportée, rien ne presse.',
      'Published version within the supported range, same contract.': 'Version publiée dans la zone supportée, même contrat.',
      'Engine newer than the newest published version (local install).': 'Moteur plus récent que la plus récente version publiée (installation locale).',
      'Engine newer than the tested version — the next test run will validate it.': 'Moteur plus récent que la version testée — la prochaine campagne de tests la validera.',
      'Installed engine = newest published version, all channels.': 'Moteur installé = plus récente version publiée, tous canaux.',
      'Tested together, patches applied.': 'Testée ensemble, retouches posées.',
      'Compatibility range missing from the repository.': 'Zone de compatibilité absente du dépôt.',
      'The installed engine cannot be found: the surface audit is not possible.': 'Le moteur installé est introuvable : audit des surfaces impossible.',
      'Older than the supported minimum.': 'Plus ancien que le minimum supporté.',
      'Newer than the supported maximum — must not run.': 'Plus récent que le maximum supporté — ne doit pas tourner.',
      'Within range, not yet tested with this plugin.': 'Dans la zone, pas encore testée avec ce plugin.',
      'Would start, with fewer patches.': 'Démarrerait, des retouches en moins.',
      // what the engine audit quotes (packages/kybernos-maintenance/surfaces.mjs)
      'queue-move patch': 'retouche queue-move',
      'workspace-pins patch': 'retouche workspace-pins',
      'workspace-pins patch — OVERLAP': 'retouche workspace-pins — DOUBLON',
      'models-header patch': 'retouche models-header',
      'model-search patch': 'retouche model-search',
      'model-search / queue-move patches': 'retouches model-search / queue-move',
      'kybernos plugin (dshHome)': 'plugin kybernos (dshHome)',
      'kybernos-models plugin': 'plugin kybernos-models',
      'the session host accepts edit / remove / steer': 'l’hôte de session accepte edit / remove / steer',
      'no native queue move (no "move" case)': 'aucun déplacement de file natif (pas de case "move")',
      'native conversation pinning (seat + labels)': 'épinglage de conversation natif (siège + libellés)',
      'no native header seat on the Models page': 'aucun siège natif d’en-tête sur la page Models',
      'native footer seat on the Models page (fallback possible)': 'siège natif footer de la page Models (repli possible)',
      'no native model search in the picker': 'aucune recherche de modèle native dans le sélecteur',
      'AgentPreset no longer has a path field (our dshHome can no longer use it)': 'AgentPreset n’a plus de champ path (notre dshHome ne peut plus s’en servir)',
      'the settings service is inspected through describe()': 'le service settings s’inspecte par describe()',
      'the …16 icons were renamed …Regular': 'les icônes …16 ont été renommées …Regular',
      'local dictation (SenseVoice ONNX), optional “Voice input” bundle': 'dictée locale (SenseVoice ONNX), bundle optionnel « Voice input »',
      'our own dictation (/kybernos/voice/* + /kybernos/tts/*)': 'notre dictée maison (/kybernos/voice/* + /kybernos/tts/*)',
      'plugin configuration editing (official seam)': 'édition de la configuration des plugins (couture officielle)',
      'our hand-written cordis.patch.yml writes': 'nos écritures de cordis.patch.yml à la main',
      'agent preset registry (per-session selection)': 'registre d’agent presets (sélection par session)',
      'our ~/.dsh/kybers/.active/<session>': 'notre ~/.dsh/kybers/.active/<session>',
      'accounts and billing (DeepSeek only)': 'comptes et facturation (DeepSeek seulement)',
      'kybernos-cloud (multi-provider)': 'kybernos-cloud (multi-fournisseurs)',
      'Office skills (Word / PPT / Excel)': 'compétences Office (Word / PPT / Excel)',
    }
    const FR_HOST_RX = [
      [/^(\d+) Kybernos packages of the profile are pinned to a different version than the engine\.$/, '$1 paquets Kybernos du profil sont épinglés à une autre version que le moteur.'],
      [/^Package (.+) is not linked to the profile\.$/, 'Le paquet $1 n’est pas lié au profil.'],
      [/^Bundle (.+) is not declared\.$/, 'Le bundle $1 n’est pas déclaré.'],
      [/^(.+): “(.+)” is no longer true in the installed engine \((.+)\)\.$/, '$1 : « $2 » n’est plus vrai dans le moteur installé ($3).'],
      [/^OVERLAP — (.+): the engine now carries “(.+)” \(measured on the clean backup (.+)\)\.$/, 'DOUBLON — $1 : le moteur porte désormais « $2 » (mesuré sur la sauvegarde vierge $3).'],
      [/^OVERLAP — (.+): the engine now carries “(.+)” \(measured on the bare bench (.+)\)\.$/, 'DOUBLON — $1 : le moteur porte désormais « $2 » (mesuré sur le banc nu $3).'],
      [/^(.+): “(.+)” found in the live engine, but no clean backup beside it — it may come from our own patch\. To be confirmed on a bare 0\.1\.x\.$/, '$1 : « $2 » trouvé dans le moteur vivant, mais aucune sauvegarde vierge à côté — peut venir de notre propre retouche. À confirmer sur un 0.1.x nu.'],
      [/^Engine version \((.+)\) has never been tested with this plugin\.$/, 'La version du moteur ($1) n’a jamais été testée avec ce plugin.'],
      [/^up to date — latest published: (.+)$/, 'à jour — dernière publiée : $1'],
      [/^up to date with the newest published \((.+)\)$/, 'à jour de la plus récente publiée ($1)'],
      [/^newest published: (.+) \(channel (.+) — outside the supported range\)$/, 'plus récente publiée : $1 (canal $2 — hors zone supportée)'],
      [/^newest published: (.+) \(channel (.+) — within the range\)$/, 'plus récente publiée : $1 (canal $2 — dans la zone)'],
      [/^ahead of the newest published \((.+)\)$/, 'en avance sur la plus récente publiée ($1)'],
      [/^Minimum required by the plugin: (.+)\.$/, 'Minimum demandé par le plugin : $1.'],
      [/^A newer version exists \((.+), channel (.+)\) but it is outside the supported range — wait for a matching plugin\.$/, 'Une version plus récente existe ($1, canal $2) mais elle est hors de la zone supportée — attendre un plugin adapté.'],
      [/^(.+) overlaps the native “(.+)” \((.+)\)\.$/, '$1 recoupe le natif « $2 » ($3).'],
    ]
    const hs = (s) => {
      if (lang() !== 'fr' || typeof s !== 'string') return s
      if (FR_HOST[s] !== undefined) return FR_HOST[s]
      for (let i = 0; i < FR_HOST_RX.length; i++) {
        const m = FR_HOST_RX[i][0].exec(s)
        if (m !== null) return FR_HOST_RX[i][1].replace(/\$(\d)/g, (x, n) => (FR_HOST[m[n]] !== undefined ? FR_HOST[m[n]] : m[n]))
      }
      return s
    }

    const CSS = `
.kbmz-page{padding:0;max-width:720px;font-size:14px;line-height:normal;display:flex;flex-direction:column;gap:18px}
/* Light schemes: label-tertiary is 3.7:1 on white. Inside this page it reads as label-secondary, 5.8:1 (audit A1-05); the dark scheme keeps its hierarchy. */
body:not([data-ds-dark-theme]) .kbmz-page{--dsw-alias-label-tertiary:var(--dsw-alias-label-secondary)}
[data-slot="settings.section"]:has(.kbmz-page){width:100%;max-width:none}
/* The parts other bundles file under About (window.__KB_ABOUT_EXTRA__): one column with the page's own rhythm */
.kbmz-extras{display:flex;flex-direction:column;gap:14px;min-width:0}
/* Identity: wordmark + version on the left, « Check now » on the right */
.kbmz-haut{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.kbmz-id{display:flex;flex-direction:column;gap:6px;min-width:0}
.kbmz-marque{display:flex;align-items:center;line-height:1;color:var(--dsw-alias-label-primary)}
.kbmz-version{font-size:13px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.kbmz-bouton{border-radius:10px;padding:8px 14px;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary)}
.kbmz-bouton:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kbmz-bouton[data-primaire="true"]{border-color:transparent;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff)}
.kbmz-bouton:disabled{opacity:.6;cursor:default}
.kbmz-bouton:focus-visible,.kbmz-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
/* Status: dot + state + one-line verdict + action, border tinted by the state */
.kbmz-status{display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap;padding:12px 16px;border-radius:12px;border:1px solid var(--kbmz-tone);background:linear-gradient(0deg,var(--kbmz-tbg,transparent),var(--kbmz-tbg,transparent)),var(--dsw-alias-bg-layer-1)}
.kbmz-dot{width:10px;height:10px;border-radius:5px;flex:none;margin-top:5px;background:var(--kbmz-tdot)}
.kbmz-status-txt{display:flex;flex-direction:column;gap:3px;flex:1;min-width:200px}
.kbmz-kicker{font-size:12px;font-weight:700;color:var(--kbmz-tc)}
/* Light scheme: the tone colours are fills-grade (amber 2.6:1, green 2.6:1 on the pale tint); mixed toward the text colour. */
body:not([data-ds-dark-theme]) .kbmz-kicker{color:color-mix(in srgb,var(--kbmz-tc) 55%,var(--dsw-alias-label-primary))}
.kbmz-verdict{font-size:14px;line-height:1.45;color:var(--dsw-alias-label-primary)}
.kbmz-problemes{margin:4px 0 0;padding-inline-start:18px;font-size:13px;color:var(--dsw-alias-label-primary)}
.kbmz-problemes li{margin:3px 0}
.kbmz-status[data-tone="ok"]{--kbmz-tone:rgba(52,199,89,.35);--kbmz-tbg:rgba(52,199,89,.08);--kbmz-tc:#2fae52;--kbmz-tdot:#34c759}
.kbmz-status[data-tone="info"]{--kbmz-tone:rgba(59,158,255,.38);--kbmz-tbg:rgba(59,158,255,.08);--kbmz-tc:#3b9eff;--kbmz-tdot:#3b9eff}
.kbmz-status[data-tone="warn"]{--kbmz-tone:rgba(245,165,36,.4);--kbmz-tbg:rgba(245,165,36,.08);--kbmz-tc:#d98a0b;--kbmz-tdot:#f5a524}
body[data-ds-dark-theme] .kbmz-status[data-tone="warn"]{--kbmz-tc:#f5a524}
.kbmz-status[data-tone="bad"]{--kbmz-tone:rgba(255,92,92,.4);--kbmz-tbg:rgba(255,92,92,.08);--kbmz-tc:#e5484d;--kbmz-tdot:#ff5c5c}
/* Three key numbers */
.kbmz-tuiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}
.kbmz-tuile{display:flex;flex-direction:column;gap:6px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);min-width:0}
.kbmz-tuile-l{font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbmz-tuile-v{font-family:ui-monospace,Menlo,monospace;font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.kbmz-tuile-d{font-size:11.5px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kbmz-nw{white-space:nowrap}
/* Links row */
.kbmz-liens{display:flex;flex-wrap:wrap;gap:4px 20px;font-size:13px;color:var(--dsw-alias-label-secondary)}
.kbmz-auto{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}
.kbmz-auto-txt{display:flex;flex-direction:column;gap:3px;min-width:0}
.kbmz-auto-t{font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbmz-auto-d{font-size:12.5px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kbmz-sw::before{content:"";position:absolute;inset:-3px 0}
.kbmz-auto-err{font-size:12.5px;line-height:1.5;margin-top:2px;color:var(--dsw-alias-state-error-primary,currentColor)}
.kbmz-sw{position:relative;flex:none;width:36px;height:20px;margin-top:1px;padding:0;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);cursor:pointer}
.kbmz-sw i{position:absolute;inset-inline-start:2px;top:2px;width:14px;height:14px;border-radius:999px;background:var(--dsw-alias-label-secondary);transition:inset-inline-start .15s ease}
.kbmz-sw.on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}.kbmz-sw.on i{inset-inline-start:18px;background:var(--dsw-alias-label-primary-foreground)}
.kbmz-sw:disabled{opacity:.6;cursor:default}.kbmz-sw:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
/* Technical details: ONE disclosure */
.kbmz-toggle{display:flex;align-items:center;gap:10px;width:100%;padding:12px 2px;border:0;border-top:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;font-weight:600;text-align:start;cursor:pointer}
.kbmz-toggle-h{font-weight:400;color:var(--dsw-alias-label-tertiary)}
.kbmz-toggle:hover .kbmz-toggle-h{color:var(--dsw-alias-label-secondary)}
.kbmz-chev{flex:none;color:var(--dsw-alias-label-secondary);transition:transform .15s ease}
.kbmz-toggle[aria-expanded="true"] .kbmz-chev{transform:rotate(90deg)}
html[dir="rtl"] .kbmz-chev{transform:scaleX(-1)}
html[dir="rtl"] .kbmz-toggle[aria-expanded="true"] .kbmz-chev{transform:scaleX(-1) rotate(90deg)}
@media (prefers-reduced-motion:reduce){.kbmz-chev{transition:none}}
.kbmz-panel{display:flex;flex-direction:column;gap:16px;padding-top:6px}
.kbmz-panel[hidden]{display:none}
/* Stat cards (inside the details) */
.kbmz-cartes{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}
.kbmz-stat{display:flex;flex-direction:column;gap:8px;padding:14px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);min-width:0}
.kbmz-stat-l{font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbmz-stat-v{font-size:20px;font-weight:700;color:var(--dsw-alias-label-primary);display:flex;align-items:center;gap:8px;min-width:0}
.kbmz-stat-v code{font-family:ui-monospace,Menlo,monospace;font-size:16px}
.kbmz-fleche{font-size:14px;font-weight:700}
.kbmz-fleche[data-dir="up"]{color:#3b9eff}
.kbmz-fleche[data-dir="down"]{color:#ff9f0a}
.kbmz-fleche[data-dir="same"]{color:var(--dsw-alias-label-tertiary)}
.kbmz-stat-n{font-size:12px;line-height:1.45;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
/* Level badges + 4-notch bar */
.kbmz-badge{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:.02em}
.kbmz-badge[data-niveau="Perfect"],.kbmz-badge[data-niveau="None"],.kbmz-badge[data-niveau="reussi"]{background:rgba(52,199,89,.14);color:#2fae52}
.kbmz-badge[data-niveau="Compatible"],.kbmz-badge[data-niveau="Possible"]{background:rgba(59,158,255,.14);color:#3b9eff}
.kbmz-badge[data-niveau="Partial"],.kbmz-badge[data-niveau="Recommended"],.kbmz-badge[data-niveau="retour-arriere"]{background:rgba(245,165,36,.16);color:#d98a0b}
.kbmz-badge[data-niveau="Out of range"],.kbmz-badge[data-niveau="Required"],.kbmz-badge[data-niveau="Unknown"],.kbmz-badge[data-niveau="echec"]{background:rgba(255,92,92,.15);color:#e5484d}
[data-kbr-theme="clair"] .kbmz-badge,.kbmz-badge{color:var(--kbmz-badge-c,var(--dsw-alias-label-primary))}
.kbmz-bar{display:inline-flex;gap:4px}
.kbmz-bar span{width:17px;height:6px;border-radius:3px;background:var(--dsw-alias-interactive-bg-active)}
.kbmz-bar span[data-on="true"]{background:var(--kbmz-tonee-bar,#34c759)}
/* Generic cards + journal */
.kbmz-carte{border:1px solid var(--dsw-alias-border-l1);border-radius:14px;padding:14px 16px;background:var(--dsw-alias-bg-layer-1)}
.kbmz-sec{margin:0 0 10px;font-size:13px;font-weight:600;letter-spacing:0;color:var(--dsw-alias-label-primary)}
.kbmz-sub{margin:10px 0 2px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kbmz-ligne{display:flex;gap:12px;padding:9px 0;border-top:1px solid var(--dsw-alias-border-l1);font-size:13px;align-items:baseline}
.kbmz-ligne:first-of-type{border-top:0;padding-top:2px}
.kbmz-date{flex:none;width:120px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.kbmz-quoi{flex:none;width:64px;color:var(--dsw-alias-label-secondary)}
.kbmz-vers{flex:1;min-width:0;overflow-wrap:anywhere}
.kbmz-res{flex:none}
.kbmz-vide{color:var(--dsw-alias-label-tertiary);font-size:13px;padding:6px 0}
.kbmz-proc{background:var(--dsw-alias-interactive-bg-hover);border-radius:10px;padding:12px 14px;font-size:13px;color:var(--dsw-alias-label-secondary)}
.kbmz-cmd{display:flex;align-items:center;gap:8px;margin-top:6px}
.kbmz-cmd code{font-family:ui-monospace,Menlo,monospace;font-size:12px;color:var(--dsw-alias-label-primary);flex:1;min-width:0;overflow-wrap:anywhere}
.kbmz-cmd button{background:transparent;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;padding:3px 10px;font-size:11px;cursor:pointer;color:var(--dsw-alias-label-secondary);flex:none}
.kbmz-cmd button:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}
/* Compatibility matrix */
.kbmz-mat-tete,.kbmz-mat-ligne{display:grid;grid-template-columns:150px 120px minmax(0,1fr) 150px;gap:12px;align-items:center}
.kbmz-mat-tete{padding:0 12px 6px;font-size:11px;font-weight:700;color:var(--dsw-alias-label-tertiary)}
.kbmz-mat-ligne{padding:11px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);margin-top:6px;font-size:13px;background:var(--dsw-alias-bg-layer-1)}
.kbmz-mat-ligne[data-here="true"]{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 1px var(--dsw-alias-brand-primary)}
.kbmz-mat-v{font-family:ui-monospace,Menlo,monospace;font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbmz-mat-ligne .kbmz-repere{text-align:right;color:var(--dsw-alias-label-tertiary);font-size:12px}
.kbmz-legend{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px 16px;font-size:13px;color:var(--dsw-alias-label-secondary);margin-top:12px}
.kbmz-legend span{display:inline-flex;align-items:center;gap:8px}
`

    let cssPose = false
    const poserCss = () => {
      if (cssPose || typeof document === 'undefined') return
      const s = document.createElement('style')
      s.id = 'kbmz-style'
      s.textContent = CSS
      document.head.appendChild(s)
      cssPose = true
    }

    const FR = {
      titre: 'À propos',
      moteurDsh: 'Moteur',
      zoneTestee: 'Zone testée',
      licence: 'Licence Apache-2.0',
      marque: 'Politique de marque',
      modules: 'Modules : Kybernos Suite',
      details: 'Détails techniques',
      detailsAide: 'compatibilité, dernière opération, journal',
      indispo: 'État indisponible — le serveur Kybernos ne répond pas sur /kybernos-maintenance/state.',
      moteur: 'Moteur (harness)',
      plugin: 'Plugin Kybernos',
      compat: 'Compatibilité',
      maj: 'Mise à jour',
      registreKo: 'Registre npm injoignable',
      zone: 'Plage de moteurs supportée',
      testee: 'Parfaitement compatible (testée)',
      surfacesReq: 'Surfaces du moteur requises',
      niveauxTitre: 'Compatibilité du plugin selon la version du moteur',
      colMoteur: 'Moteur',
      colNiveau: 'Niveau',
      colDetail: 'Détail',
      colReperes: 'Repères',
      derniere: 'Dernière opération',
      synchro: 'Synchronisé',
      ok: 'Tout va bien — moteur et plugin synchronisés',
      avancer: 'Moteur en avance',
      detailAvancer: 'Moteur plus récent que la version testée avec ce plugin — ça fonctionne, à valider ensemble.',
      partielle: 'Compatibilité partielle',
      detailPartielle: 'Ça démarre, mais des retouches ne sont pas posées sur ce moteur : mettre à jour est recommandé.',
      action: 'Action requise',
      detailAction: 'Le moteur est hors de la zone supportée par le plugin.',
      afaire: 'À vérifier',
      detailInconnu: 'La compatibilité n’a pas pu être mesurée : la zone de compatibilité est absente du dépôt.',
      verifier: 'Vérifier maintenant',
      copierCmd: 'Copier la commande',
      copieCmd: 'Commande copiée ✓',
      contract: 'Contrat du plugin',
      majPrecedentes: 'Mises à jour précédentes',
      rien: 'Aucune mise à jour enregistrée pour l’instant.',
      procTitre: 'Pour mettre à jour (une commande, depuis un terminal)',
      procL1: 'cd <dossier du dépôt dsh-kybernos>',
      procL2: 'node scripts/dsh-lifecycle.mjs doctor     # état, ne change rien',
      procL3: 'node scripts/dsh-lifecycle.mjs upgrade    # photo + mise à jour + vérification',
      procL4: 'En cas d’échec, la machine revient toute seule à l’état d’avant.',
      copier: 'Copier',
      copie: 'Copié ✓',
      surfaces: 'Surfaces du moteur',
      natifs: 'Capacités natives livrées',
      doublons: 'Recoupements à arbitrer'
    }

    const EN = {
      titre: 'About',
      moteurDsh: 'Engine',
      zoneTestee: 'Tested zone',
      licence: 'License Apache-2.0',
      marque: 'Trademark policy',
      modules: 'Modules: Kybernos Suite',
      details: 'Technical details',
      detailsAide: 'compatibility, last operation, journal',
      indispo: 'Status unavailable — the Kybernos server did not answer on /kybernos-maintenance/state.',
      moteur: 'Engine (harness)',
      plugin: 'Kybernos plugin',
      compat: 'Compatibility',
      maj: 'Update',
      registreKo: 'npm registry unreachable',
      zone: 'Supported engine range',
      testee: 'Perfectly compatible (tested)',
      surfacesReq: 'Required engine surfaces',
      niveauxTitre: 'Plugin compatibility by engine version',
      colMoteur: 'Engine',
      colNiveau: 'Level',
      colDetail: 'Detail',
      colReperes: 'Markers',
      derniere: 'Last operation',
      synchro: 'In sync',
      ok: 'All good — engine and plugin in sync',
      avancer: 'Engine ahead',
      detailAvancer: 'Engine newer than the version tested with this plugin — it works, to be validated together.',
      partielle: 'Partial compatibility',
      detailPartielle: 'It starts, but some patches are not applied on this engine: updating is recommended.',
      action: 'Action required',
      detailAction: 'The engine is outside the range supported by the plugin.',
      afaire: 'To check',
      detailInconnu: 'Compatibility could not be measured: the compatibility range is missing from the repository.',
      verifier: 'Check now',
      copierCmd: 'Copy the command',
      copieCmd: 'Command copied ✓',
      contract: 'Plugin contract',
      majPrecedentes: 'Earlier updates',
      rien: 'No update recorded yet.',
      procTitre: 'To update (one command, from a terminal)',
      procL1: 'cd <dsh-kybernos repository folder>',
      procL2: 'node scripts/dsh-lifecycle.mjs doctor     # status, changes nothing',
      procL3: 'node scripts/dsh-lifecycle.mjs upgrade    # snapshot + update + check',
      procL4: 'If it fails, the machine rolls back to its previous state by itself.',
      copier: 'Copy',
      copie: 'Copied ✓',
      surfaces: 'Engine surfaces',
      natifs: 'Native capabilities shipped',
      doublons: 'Overlaps to arbitrate'
    }
    const t = (k) => (lang() === 'fr' ? FR[k] : EN[k]) ?? k

    // Scale of the levels for the 4-notch bar (increasing health).
    const ECHELLE = ['Out of range', 'Partial', 'Compatible', 'Perfect']
    const TONE_PAR_NIVEAU = { Perfect: 'ok', Compatible: 'info', Partial: 'warn', 'Out of range': 'bad' }

    // ── pure logic (exposed through `__test`) ──────────────────────────────

    // The line under the wordmark: « Version 1.0.0-beta.9 ». The exact string, the same one the Kybernos tile and the technical details show:
    // it used to be rewritten « 1.0.0 · beta 9 » here, so one release was spelled three ways on the page (audit 2026-10-16).
    const ligneVersion = (v) => 'Version ' + hs(String(v))
    // The version the page shows for the plugin: the shipped semver when the
    // host read one, else what the host state already had (the git hash).
    // Inside the Kybernos phone app (its WebView says `KybernosHost/<version> (ios|android)`) there is no VERSION file and no git hash: the page used to read
    // « Version unknown » while « The Kybernos app » next to it said « Version 0.1.0 · Android ». The app's own version is the last thing tried before « unknown ».
    const versionApp = (ua) => { const m = /KybernosHost\/([0-9][0-9A-Za-z.+-]*) \((?:ios|android)\)/.exec(String(ua)); return m === null ? null : m[1] }
    const uaCourant = () => { try { return window.navigator.userAgent } catch (e) { return '' } }
    // The desktop app (Electron) says its version in its user agent (« kybernos-desktop/0.1.0 »); null in a browser or the phone app.
    const versionBureau = (ua) => { const m = /kybernos-desktop\/([0-9][0-9A-Za-z.+-]*)/.exec(String(ua)); return m === null ? null : m[1] }
    // A date of the host (ISO) as « 8 déc. 2026, 21:26 » in the page's language; a dash when there is none (never a made-up date).
    const quand = (iso) => {
      if (typeof iso !== 'string' || iso === '') return '—'
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return '—'
      try { return d.toLocaleString(lang() === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) } catch (e) { return d.toISOString().slice(0, 16).replace('T', ' ') }
    }
    const versionPlugin = (etat, ua = uaCourant()) => {
      if (typeof etat.version === 'string' && etat.version !== '') return etat.version
      if (typeof etat.plugin === 'string' && etat.plugin !== '' && etat.plugin !== 'unknown') return etat.plugin
      const app = versionApp(ua)
      return app !== null ? app : (typeof etat.plugin === 'string' && etat.plugin !== '' ? etat.plugin : 'unknown')
    }
    const zoneTexte = (compat) => (compat !== null && compat !== undefined && compat.min !== null
      ? compat.min + (compat.max ? ' → ' + compat.max : '') : '—')

    // The status: the SAME computation as the old hero (tone: problems > level >
    // green; label: out of range > problems > level), now returned as data.
    const statutDe = (etat) => {
      const problemes = Array.isArray(etat.problemes) ? etat.problemes : []
      const niveau = etat.niveau || 'Unknown'
      const compat = etat.compat || null
      const tone = problemes.length > 0
        ? (compat !== null && compat.horsZone ? 'bad' : 'warn')
        : (TONE_PAR_NIVEAU[niveau] || 'ok')
      let cle = 'inconnu'
      if (niveau === 'Out of range') cle = 'action'
      else if (problemes.length > 0) cle = 'afaire'
      else if (niveau === 'Perfect') cle = 'ok'
      else if (niveau === 'Compatible') cle = 'avancer'
      else if (niveau === 'Partial') cle = 'partielle'
      return { tone, cle, problemes }
    }

    // What the host answered is a state only when it carries the fields the page
    // reads without a guard; a 500 answers { erreur } and must not crash the page.
    const etatValide = (j) => j !== null && typeof j === 'object' && Array.isArray(j.problemes) && typeof j.global === 'string'

    // « Technical details » open/closed, remembered per browser. Everything is
    // guarded: storage can be absent or throw (private window, blocked data).
    const CLE_DETAILS = 'kybernos.maintenance.details'
    const stockage = () => { try { return window.localStorage } catch (e) { return null } }
    const lireOuvert = (st) => { try { return st.getItem(CLE_DETAILS) === '1' } catch (e) { return false } }
    const ecrireOuvert = (st, ouvert) => { try { st.setItem(CLE_DETAILS, ouvert ? '1' : '0') } catch (e) { /* storage unavailable */ } }
    const ID_DETAILS = 'kbmz-details'

    // ── Simple mode ────────────────────────────────────────────────────────
    // Display mode Simple (the app's Kaby mode while no mode is set yet), the Theme plugin's rule. In Simple the engine's state, the versions and the tested range are inside « Technical
    // details », closed at every visit; the wordmark, the links, the app's own parts and the automatic check stay on the page (2026-11-26).
    const modeSimple = (racine) => {
      try {
        const connu = typeof racine.hasAttribute === 'function' && racine.hasAttribute('data-kb-mode')
        return racine.classList.contains('kb-simple') || (!connu && racine.classList.contains('kb-kaby'))
      } catch (e) { return false }
    }
    const simpleIci = () => { try { return modeSimple(document.documentElement) } catch (e) { return false } }

    // ── the wordmark ───────────────────────────────────────────────────────
    // It comes from the shared brand component of the main bundle
    // (window.__KB_BRAND__ = { Wordmark, Mark }, React function components
    // taking { size }). It may be absent (main bundle off, tests): plain text
    // then. A boundary keeps a component that throws from taking the page down.
    class Garde extends React.Component {
      constructor (props) { super(props); this.state = { casse: false } }
      static getDerivedStateFromError () { return { casse: true } }
      render () { return this.state.casse ? this.props.repli : this.props.children }
    }
    const marque = (taille) => {
      const repli = h('span', { style: { fontWeight: 700, fontSize: taille } }, 'Kybernos')
      try {
        const B = window.__KB_BRAND__
        if (B && B.Wordmark) return h(Garde, { repli }, h(B.Wordmark, { size: taille }))
      } catch (e) { /* brand component unreachable */ }
      return repli
    }

    // ── the parts other bundles file under About ───────────────────────────
    // About is where a person finds what this app is and how to reach its own parts (the phone app's notifications, account, help, the licences of what it is made of). A bundle that has such a part
    // does not register a Settings page of its own: it pushes `{ id, order, component }` on `window.__KB_ABOUT_EXTRA__` and sends the window event `kb-about-extra` (when it is added and when it is
    // taken back). Load order is not promised, so the array belongs to whoever comes first, and a part that arrives before this page, or after it opened, is drawn all the same. `component` is a React
    // component (it may use hooks); one that throws is cut off by `Garde` and the rest of the page stays.
    const EVT_EXTRA = 'kb-about-extra'
    const extrasLire = () => {
      try {
        const liste = window.__KB_ABOUT_EXTRA__
        if (!Array.isArray(liste)) return []
        const valides = liste.filter((x) => x !== null && typeof x === 'object' && typeof x.id === 'string' && x.id !== '' && (typeof x.component === 'function' || (typeof x.component === 'object' && x.component !== null)))
        const rang = (x) => (typeof x.order === 'number' && isFinite(x.order) ? x.order : 100)
        return valides.map((x, i) => ({ x, i })).sort((a, b) => rang(a.x) - rang(b.x) || a.i - b.i).map((e) => e.x)
      } catch (e) { return [] }
    }
    function Extras () {
      const [, setN] = React.useState(0)
      React.useEffect(() => {
        const on = () => setN((n) => n + 1)
        try { window.addEventListener(EVT_EXTRA, on) } catch (e) { return undefined }
        return () => { try { window.removeEventListener(EVT_EXTRA, on) } catch (e) { /* gone */ } }
      }, [])
      const liste = extrasLire()
      if (liste.length === 0) return null
      return h('div', { className: 'kbmz-extras', 'data-kb': 'about-extras' }, liste.map((x) => h(Garde, { key: x.id, repli: null }, h(x.component, null))))
    }

    function Page ({ etat, onRafraichir, charge, reglage, onReglage }) {
      const resTexte = { reussi: kt('✓ réussi', '✓ succeeded'), echec: kt('✗ échec', '✗ failed'), 'retour-arriere': kt('↩ retour arrière', '↩ rolled back') }
      const resCouleur = { reussi: 'reussi', echec: 'echec', 'retour-arriere': 'retour-arriere' }
      const [copie, setCopie] = React.useState(null)
      const [ouvert, setOuvert] = React.useState(() => lireOuvert(stockage()))
      const [simple, setSimple] = React.useState(simpleIci)
      const [ouvertSimple, setOuvertSimple] = React.useState(false)
      React.useEffect(() => {
        try {
          const guet = new window.MutationObserver(() => setSimple(simpleIci()))
          guet.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-kb-mode'] })
          return () => guet.disconnect()
        } catch (e) { return undefined /* no page to watch: the mode read at the first look stays */ }
      }, [])
      const deplie = simple ? ouvertSimple : ouvert
      const basculer = () => { if (simple) { setOuvertSimple(!ouvertSimple); return } const n = !ouvert; setOuvert(n); ecrireOuvert(stockage(), n) }
      const copier = (txt, cle) => {
        try {
          navigator.clipboard.writeText(txt)
            .then(() => { setCopie(cle); setTimeout(() => setCopie(null), 1600) })
            .catch(() => {})
        } catch (e) { /* clipboard unavailable */ }
      }
      const CMD = 'node scripts/dsh-lifecycle.mjs '

      // ── reading the state measured by the host ─────────────────────────────
      const compat = etat.compat || null
      const niveau = etat.niveau || 'Unknown'
      const distant = etat.distant || { ok: false, latest: null }
      const maj = etat.maj || { niveau: 'Unknown', cible: null, note: t('registreKo') }
      const st = statutDe(etat)
      const libelle = { ok: t('synchro'), avancer: t('avancer'), partielle: t('partielle'), action: t('action'), afaire: t('afaire'), inconnu: t('afaire') }[st.cle]
      // One-line verdict: the first problem when there is one, else the sentence of the level.
      const verdict = (st.cle === 'action' || st.cle === 'afaire')
        ? (st.problemes.length > 0 ? hs(st.problemes[0]) : t('detailAction'))
        : { ok: t('ok'), avancer: t('detailAvancer'), partielle: t('detailPartielle'), inconnu: t('detailInconnu') }[st.cle]
      const autresProblemes = st.problemes.slice(1)
      const cmdMaj = maj.niveau !== 'None' && maj.niveau !== 'Unknown' && maj.cible !== null
        ? CMD + 'upgrade' : null

      // Journal: the last operation in a banner, the earlier ones in their own card.
      const journal = etat.journal || []
      const ligneJournal = (e, i) => h('div', { className: 'kbmz-ligne', key: i },
        h('span', { className: 'kbmz-date' }, String(e.date || '').replace('T', ' ').slice(0, 16)),
        h('span', { className: 'kbmz-quoi' }, t(e.quoi)),
        h('span', { className: 'kbmz-vers' }, `${e.de} → ${e.vers}${e.raison ? ' — ' + e.raison : ''}`),
        h('span', { className: 'kbmz-res' }, h('span', { className: 'kbmz-badge', 'data-niveau': resCouleur[e.resultat] || '' }, resTexte[e.resultat] || e.resultat)))

      // Engine surfaces (audit).
      const s = etat.surfaces || null
      const natifsNatifs = (s && s.natifs) || []
      const doublonsNatifs = (s && s.doublons) || []
      const blocSurfaces = s === null ? null : h('div', { className: 'kbmz-carte', 'data-kb': 'maintenance-surfaces' },
        h('div', { className: 'kbmz-sec' }, t('surfaces')),
        h('div', { className: 'kbmz-ligne' },
          h('span', { className: 'kbmz-vers' }, s.erreur !== undefined
            ? kt('Audit impossible : ', 'Audit failed: ') + s.erreur
            : `${s.conformes}/${s.total} ` + kt('contrats du moteur conformes', 'engine contracts compliant') +
              (s.mesureesSurVierge > 0 ? ` (${s.mesureesSurVierge} ` + kt('mesurés sur une sauvegarde vierge', 'measured on a clean backup') + ')' : ''))),
        natifsNatifs.length > 0 ? h('div', { className: 'kbmz-sub' }, t('natifs')) : null,
        natifsNatifs.map((n, i) => h('div', { className: 'kbmz-ligne', key: 'n' + i },
          h('span', { className: 'kbmz-date' }, n.monte ? kt('● montée', '● mounted') : n.livre ? kt('○ non montée', '○ not mounted') : kt('— absente', '— absent')),
          h('span', { className: 'kbmz-vers' }, `${n.paquet} — ${hs(n.quoi)}`))),
        doublonsNatifs.length > 0 ? h('div', { className: 'kbmz-sub' }, t('doublons')) : null,
        doublonsNatifs.map((d, i) => h('div', { className: 'kbmz-ligne', key: 'd' + i },
          h('span', { className: 'kbmz-vers' }, hs(d)))))

      // ── identity block ─────────────────────────────────────────────────────
      const versionBrute = versionPlugin(etat)
      // In the phone app, Simple says the app's own version here too: its line among the app's parts is not drawn in Simple (kybernos-mobile).
      const appli = simple ? versionApp(uaCourant()) : null
      const ligneDeVersion = h('div', { className: 'kbmz-version', 'data-kb': 'maintenance-version' }, ligneVersion(versionBrute) + (appli !== null && appli !== versionBrute ? ' · app ' + appli : ''))
      const boutonVerifier = h('button', { type: 'button', className: 'kbmz-bouton', 'data-kb': 'maintenance-refresh', onClick: onRafraichir, disabled: charge }, charge ? '…' : t('verifier'))
      const entete = h('div', { className: 'kbmz-haut' },
        h('div', { className: 'kbmz-id' },
          h('div', { className: 'kbmz-marque', 'data-kb': 'maintenance-brand' }, marque(30)),
          simple ? null : ligneDeVersion),
        simple ? null : boutonVerifier)

      // ── status block ───────────────────────────────────────────────────────
      const statut = h('div', { className: 'kbmz-status', 'data-tone': st.tone, 'data-kb': 'maintenance-status' },
        h('span', { className: 'kbmz-dot', 'aria-hidden': 'true' }),
        h('div', { className: 'kbmz-status-txt', role: 'status' },
          h('span', { className: 'kbmz-kicker' }, libelle),
          h('span', { className: 'kbmz-verdict' }, verdict),
          autresProblemes.length > 0 ? h('ul', { className: 'kbmz-problemes' }, autresProblemes.map((p, i) => h('li', { key: i }, hs(p)))) : null),
        cmdMaj !== null
          ? h('button', { type: 'button', className: 'kbmz-bouton', 'data-primaire': 'true', 'data-kb': 'maintenance-copy-upgrade', onClick: () => copier(cmdMaj, 'maj') }, copie === 'maj' ? t('copieCmd') : t('copierCmd'))
          : null)

      // ── the three key numbers ──────────────────────────────────────────────
      // Batch 5 item 11 (owner, 2026-12-08): each part with the date it was made, so two machines (or the app and the development tree) can be
      // told apart at a glance. Kybernos is the Suite: one number (VERSION) for both, its commit beside it.
      const tuile = (cle, libelleTuile, valeur, sous) => h('div', { className: 'kbmz-tuile', 'data-kb': 'maintenance-tile-' + cle },
        h('span', { className: 'kbmz-tuile-l' }, libelleTuile),
        h('span', { className: 'kbmz-tuile-v' }, valeur),
        sous === undefined || sous === null ? null : h('span', { className: 'kbmz-tuile-d', 'data-kb': 'maintenance-tile-' + cle + '-date' }, sous))
      const fl = etat.faitLe !== null && typeof etat.faitLe === 'object' ? etat.faitLe : {}
      const bureau = versionBureau(uaCourant())
      const sousKybernos = [
        (typeof etat.plugin === 'string' && /^[0-9a-f]{6,}$/.test(etat.plugin) && etat.plugin !== versionBrute ? etat.plugin + ' · ' : '') +
          (fl.kybernosSource === 'version-file' ? kt('fichier du ', 'file of ') : kt('construit le ', 'built ')) + quand(fl.kybernos),
        typeof fl.promue === 'string' ? kt('installé dans ton app le ', 'put in your app ') + quand(fl.promue) : null
      ].filter(Boolean).join(' · ')
      const tuiles = h('div', { className: 'kbmz-tuiles', 'data-kb': 'maintenance-tiles' },
        tuile('engine', t('moteurDsh'), hs(etat.global), kt('installé le ', 'installed ') + quand(fl.moteur)),
        tuile('kybernos', kt('Kybernos (Suite)', 'Kybernos (Suite)'), hs(versionBrute), sousKybernos),
        bureau !== null ? tuile('desktop', kt('App de bureau', 'Desktop app'), bureau, kt('date de build non enregistrée par l’app', 'build date not recorded by the app')) : null,
        tuile('zone', t('zoneTestee'), compat !== null && compat.min !== null
          ? h(React.Fragment, null, h('span', { className: 'kbmz-nw' }, compat.min), compat.max ? ' → ' : null, compat.max ? h('span', { className: 'kbmz-nw' }, compat.max) : null)
          : zoneTexte(compat)))

      // ── links row (plain text, see the header) ─────────────────────────────
      const liens = h('div', { className: 'kbmz-liens', 'data-kb': 'maintenance-links' },
        h('span', null, t('licence')), h('span', null, t('marque')), h('span', null, t('modules')))

      // ── the automatic check: what it asks, who sees it, and the switch (A6-14) ──
      // Shown once the host has answered (an older host has no route: no card, the check then stays as it was).
      const auto = reglage !== undefined && reglage !== null && typeof reglage.autoCheck === 'boolean' ? reglage : null
      const titreAuto = kt('Vérifier les mises à jour automatiquement', 'Check for updates automatically')
      const carteAuto = auto === null ? null : h('div', { className: 'kbmz-auto', 'data-kb': 'maintenance-auto-update' },
        h('div', { className: 'kbmz-auto-txt' },
          h('span', { className: 'kbmz-auto-t' }, titreAuto),
          h('span', { className: 'kbmz-auto-d' }, kt(
            'Kybernos demande à GitHub la version courante de la suite, au registre npm celle du moteur, puis à GitHub encore le catalogue signé de la Suite (un fichier de la version publiée), 15 secondes après l’ouverture puis toutes les 6 heures. Rien de ton travail n’est envoyé : ces serveurs voient ton adresse IP et les en-têtes habituels d’une requête web. Désactivé, aucune des trois demandes n’est faite tant que tu n’appuies pas sur « Vérifier maintenant ».',
            'Kybernos asks GitHub which suite version is current, the npm registry which engine version is, and GitHub again for the signed catalogue of the Suite (a release file), 15 seconds after it opens and then every 6 hours. Nothing about your work is sent: those servers see your IP address and the usual headers of a web request. Switched off, none of the three is asked until you press “Check now”.')),
          // Why the last press did not take (the switch has gone back to where it was).
          typeof auto.erreur === 'string' && auto.erreur !== ''
            ? h('span', { className: 'kbmz-auto-err', role: 'alert', 'data-kb': 'maintenance-settings-error' }, kt('Réglage non enregistré : ', 'Setting not saved: ') + auto.erreur)
            : null),
        h('button', { type: 'button', role: 'switch', className: 'kbmz-sw' + (auto.autoCheck ? ' on' : ''), 'aria-checked': auto.autoCheck ? 'true' : 'false', 'aria-label': titreAuto, 'data-kb': 'maintenance-auto-switch', disabled: auto.occupe === true, onClick: () => { if (typeof onReglage === 'function') onReglage(!auto.autoCheck) } }, h('i', null)))

      // ── technical details: the four stat cards ─────────────────────────────
      const carteMoteur = h('div', { className: 'kbmz-stat', 'data-kb': 'maintenance-engine-card' },
        h('span', { className: 'kbmz-stat-l' }, t('moteur')),
        h('span', { className: 'kbmz-stat-v' },
          h('code', null, hs(etat.global)),
          h('span', { className: 'kbmz-fleche', 'data-dir': etat.direction || 'same', title: distant.ok ? `latest ${distant.latest || '—'} · next ${distant.next || '—'} · alpha ${distant.alpha || '—'}` : t('registreKo') },
            etat.direction === 'up' ? '↑' : etat.direction === 'down' ? '↓' : '=')),
        h('span', { className: 'kbmz-stat-n' }, hs(distant.note) || t('registreKo')))
      const cartePlugin = h('div', { className: 'kbmz-stat', 'data-kb': 'maintenance-plugin-card' },
        h('span', { className: 'kbmz-stat-l' }, t('plugin')),
        h('span', { className: 'kbmz-stat-v' }, h('code', null, hs(versionBrute))),
        h('span', { className: 'kbmz-stat-n' }, (compat && compat.min !== null
          ? `${t('zone')} : ${zoneTexte(compat)}` : kt('zone de compatibilité absente', 'compatibility range missing'))
          // The git build, for a bug report, next to the version it belongs to (never instead of it).
          + (typeof etat.plugin === 'string' && etat.plugin !== '' && etat.plugin !== 'unknown' && etat.plugin !== versionBrute ? ' · build ' + etat.plugin : '')))
      const carteCompat = h('div', { className: 'kbmz-stat', 'data-kb': 'maintenance-compat-card' },
        h('span', { className: 'kbmz-stat-l' }, t('compat')),
        h('span', { className: 'kbmz-stat-v' },
          h('span', { className: 'kbmz-badge', 'data-niveau': niveau }, nv(niveau)),
          h('span', { className: 'kbmz-bar', style: { '--kbmz-tonee-bar': st.tone === 'bad' ? '#ff453a' : st.tone === 'warn' ? '#ff9f0a' : st.tone === 'info' ? '#3b9eff' : '#34c759' }, 'aria-hidden': 'true' }, ECHELLE.map((n) => h('span', { key: n, 'data-on': ECHELLE.indexOf(niveau) >= ECHELLE.indexOf(n) && niveau !== 'Unknown' ? 'true' : 'false' })))),
        h('span', { className: 'kbmz-stat-n' }, etat.testee ? kt('testée avec le plugin : ', 'tested with the plugin: ') + etat.testee : kt('aucune version testée déclarée', 'no tested version declared')))
      const carteMaj = h('div', { className: 'kbmz-stat', 'data-kb': 'maintenance-update-card' },
        h('span', { className: 'kbmz-stat-l' }, t('maj')),
        h('span', { className: 'kbmz-stat-v' }, h('span', { className: 'kbmz-badge', 'data-niveau': maj.niveau }, nv(maj.niveau))),
        h('span', { className: 'kbmz-stat-n' }, `${hs(maj.note)}${maj.cible ? ` → ${maj.cible}` : ''}`))

      // ── technical details: contract + matrix ───────────────────────────────
      const contrat = h('div', { className: 'kbmz-carte', 'data-kb': 'maintenance-contract-card' },
        h('div', { className: 'kbmz-sec' }, `${t('contract')} ${versionBrute}`),
        h('div', { className: 'kbmz-ligne' },
          h('span', { className: 'kbmz-date', style: { width: '190px' } }, t('zone')),
          h('span', { className: 'kbmz-vers' }, compat && compat.min !== null ? `≥ ${compat.min}${compat.max ? '  < ' + compat.max : ''}` : '—')),
        h('div', { className: 'kbmz-ligne' },
          h('span', { className: 'kbmz-date', style: { width: '190px' } }, t('testee')),
          h('span', { className: 'kbmz-vers' }, etat.testee || '—')),
        h('div', { className: 'kbmz-ligne' },
          h('span', { className: 'kbmz-date', style: { width: '190px' } }, t('surfacesReq')),
          h('span', { className: 'kbmz-vers' }, s && !s.erreur ? `${s.conformes}/${s.total}` : '—')),
        h('div', { className: 'kbmz-legend' },
          h('span', null, h('span', { className: 'kbmz-badge', 'data-niveau': 'Perfect' }, nv('Perfect')), kt('testée ensemble', 'tested together')),
          h('span', null, h('span', { className: 'kbmz-badge', 'data-niveau': 'Compatible' }, nv('Compatible')), kt('dans la zone, non testée', 'within range, not tested')),
          h('span', null, h('span', { className: 'kbmz-badge', 'data-niveau': 'Partial' }, nv('Partial')), kt('démarre, retouches en moins', 'starts, fewer patches')),
          h('span', null, h('span', { className: 'kbmz-badge', 'data-niveau': 'Out of range' }, nv('Out of range')), kt('ne doit pas tourner', 'must not run'))))
      const matrice = h('div', { className: 'kbmz-carte', 'data-kb': 'maintenance-compat-matrix' },
        h('div', { className: 'kbmz-sec' }, t('niveauxTitre')),
        h('div', { className: 'kbmz-mat-tete' },
          h('span', null, t('colMoteur')), h('span', null, t('colNiveau')), h('span', null, t('colDetail')), h('span', { style: { textAlign: 'right' } }, t('colReperes'))),
        (etat.versions || []).map((r, i) => h('div', { className: 'kbmz-mat-ligne', key: i, 'data-here': (r.ici === true || r.v === etat.global) ? 'true' : 'false' },
          h('span', { className: 'kbmz-mat-v' }, r.v + (r.v === etat.global ? '  ●' : '')),
          h('span', null, h('span', { className: 'kbmz-badge', 'data-niveau': r.niveau }, nv(r.niveau))),
          h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, hs(r.detail)),
          h('span', { className: 'kbmz-repere' }, String(r.repere).split(' · ').map(hs).join(' · ')))))

      // ── technical details: the disclosure ──────────────────────────────────
      const bascule = h('button', { type: 'button', className: 'kbmz-toggle', 'data-kb': 'maintenance-details-toggle', 'aria-expanded': deplie ? 'true' : 'false', 'aria-controls': ID_DETAILS, onClick: basculer },
        h('svg', { className: 'kbmz-chev', width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false' },
          h('path', { d: 'M6 3.5 10.5 8 6 12.5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' })),
        h('span', null, t('details')),
        simple ? null : h('span', { className: 'kbmz-toggle-h' }, t('detailsAide')))
      // A line whose « from » equals its « to » changed nothing: printing it as an update is a false record (this machine
      // shows « 0.2.0-rc.2 → 0.2.0-rc.2 ✓ succeeded » on 2026-10-21, from a run started while already up to date). A
      // same-version line that CARRIES a reason is a re-touch, and stays. Filtered once, before « last operation ».
      const journalReel = journal.filter((e) => !(e.de !== undefined && e.de === e.vers && !e.raison))
      const panneau = h('div', { id: ID_DETAILS, className: 'kbmz-panel', hidden: !deplie, 'data-kb': 'maintenance-details' },
        // what Simple folds away from the top of the page comes first once opened
        simple ? h('div', { className: 'kbmz-haut' }, ligneDeVersion, boutonVerifier) : null,
        simple ? statut : null,
        simple ? tuiles : null,
        h('div', { className: 'kbmz-cartes' }, carteMoteur, cartePlugin, carteCompat, carteMaj),
        h('div', { className: 'kbmz-carte', 'data-kb': 'maintenance-last-op' },
          h('div', { className: 'kbmz-sec' }, t('derniere')),
          journalReel.length === 0 ? h('div', { className: 'kbmz-vide' }, t('rien')) : ligneJournal(journalReel[0], 0)),
        journalReel.length > 1 ? h('div', { className: 'kbmz-carte', 'data-kb': 'maintenance-journal' },
          h('div', { className: 'kbmz-sec' }, t('majPrecedentes')),
          journalReel.slice(1).map((e, i) => ligneJournal(e, i))) : null,
        h('div', { className: 'kbmz-carte' },
          h('div', { className: 'kbmz-sec' }, t('procTitre')),
          h('div', { className: 'kbmz-proc' },
            h('div', { className: 'kbmz-cmd' }, h('code', null, t('procL1')),
              h('button', { type: 'button', 'data-kb': 'maintenance-copy', onClick: () => copier(t('procL1'), 'l1') }, copie === 'l1' ? t('copie') : t('copier'))),
            h('div', { className: 'kbmz-cmd' }, h('code', null, t('procL2')),
              h('button', { type: 'button', 'data-kb': 'maintenance-copy', onClick: () => copier(t('procL2'), 'l2') }, copie === 'l2' ? t('copie') : t('copier'))),
            h('div', { className: 'kbmz-cmd' }, h('code', null, t('procL3')),
              h('button', { type: 'button', 'data-kb': 'maintenance-copy', onClick: () => copier(t('procL3'), 'l3') }, copie === 'l3' ? t('copie') : t('copier'))),
            h('div', { className: 'kbmz-ligne', style: { borderTop: '0', color: 'inherit' } }, t('procL4')))),
        contrat,
        matrice,
        blocSurfaces)

      return h('div', { className: 'kbmz-page' },
        // The help button is IN the title's head (pageHead): the page's children keep the order the About tests pin.
        pageHead({ id: 'kybernos-maintenance', title: t('titre'), as: 'h1' }),
        entete,
        simple ? null : statut,
        simple ? null : tuiles,
        liens,
        h(Extras, null),
        carteAuto,
        h('div', null, bascule, panneau))
    }

    // The container: loads the state measured by the host (read-only GET) and
    // reloads on demand. Nothing is invented client side.
    function Conteneur () {
      const [etat, setEtat] = React.useState(null)
      const [echec, setEchec] = React.useState(false)
      const [charge, setCharge] = React.useState(false)
      const [reglage, setReglage] = React.useState(null)
      const charger = React.useCallback(() => {
        setCharge(true)
        try {
          fetch('/kybernos-maintenance/state')
            .then((r) => r.json())
            .then((j) => { if (etatValide(j)) { setEtat(j); setEchec(false) } else setEchec(true) })
            .catch(() => { setEchec(true) })
            .finally(() => setCharge(false))
        } catch (e) { setEchec(true); setCharge(false) }
      }, [])
      React.useEffect(() => { poserCss(); charger() }, [charger])
      // The switch of the automatic check: read once; a host without the route leaves the card out.
      React.useEffect(() => {
        try {
          fetch('/kybernos-maintenance/settings', { cache: 'no-store' }).then((r) => r.json())
            .then((j) => { if (j !== null && typeof j === 'object' && j.ok === true && typeof j.autoCheck === 'boolean') setReglage({ autoCheck: j.autoCheck, occupe: false, erreur: null }) })
            .catch(() => { /* an older host: no card */ })
        } catch (e) { /* no fetch (a test) */ }
      }, [])
      const changerReglage = React.useCallback((voulu) => {
        // A press clears the last reason. When the write does not go through, the switch goes back to what it was AND the person is told why
        // (the host's own reason when it gave one, else what the page itself saw): it used to move back alone, and « refused »,
        // « lost » and « bug » looked the same.
        const echoue = (motif) => setReglage({ autoCheck: !voulu, occupe: false, erreur: motif })
        const sansReponse = () => kt('le serveur Kybernos ne répond pas', 'the Kybernos server did not answer')
        setReglage({ autoCheck: voulu, occupe: true, erreur: null })
        try {
          fetch('/kybernos-maintenance/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ autoCheck: voulu }), cache: 'no-store' })
            // An answer that is not JSON (the host refuses an origin with an empty body) is still an answer: its status is the reason.
            .then((r) => r.json().then((j) => ({ j, statut: r.status }), () => ({ j: null, statut: r.status })))
            .then(({ j, statut }) => {
              if (j !== null && typeof j === 'object' && j.ok === true && typeof j.autoCheck === 'boolean') { setReglage({ autoCheck: j.autoCheck, occupe: false, erreur: null }); return }
              const motif = j !== null && typeof j === 'object' && typeof j.erreur === 'string' && j.erreur !== ''
                ? j.erreur
                : (typeof statut === 'number' ? kt('réponse inattendue du serveur (HTTP ' + statut + ')', 'unexpected answer from the server (HTTP ' + statut + ')') : kt('réponse inattendue du serveur', 'unexpected answer from the server'))
              echoue(motif)
            })
            .catch(() => echoue(sansReponse()))
        } catch (e) { echoue(sansReponse()) }
      }, [])
      if (etat === null && echec) {
        return h('div', { className: 'kbmz-page' },
          pageHead({ title: t('titre'), as: 'h1' }),
          h('div', { className: 'kbmz-status', 'data-tone': 'warn', 'data-kb': 'maintenance-status' },
            h('span', { className: 'kbmz-dot', 'aria-hidden': 'true' }),
            h('div', { className: 'kbmz-status-txt', role: 'status' }, h('span', { className: 'kbmz-verdict' }, t('indispo'))),
            h('button', { type: 'button', className: 'kbmz-bouton', 'data-kb': 'maintenance-refresh', onClick: charger, disabled: charge }, charge ? '…' : t('verifier'))),
          // account, help and the rest of the app's parts stay reachable when the engine's state cannot be read
          h(Extras, null))
      }
      if (etat === null) return h('div', { className: 'kbmz-page' }, '…')
      return h(Page, { etat, onRafraichir: charger, charge, reglage, onReglage: changerReglage })
    }


    // ═══ Update available: detection + prompt (04/10) ═══════════════════════════
    // The account menu, a card at launch and the "Update" dialog share a single
    // state: `window.__kbUpdate` (null = up to date) + the `kybernos:update`
    // event. The host measures (GET /kybernos-maintenance/update: pack version
    // against the published VERSION, DSH engine like the Maintenance page); here
    // we decide WHEN to ask and HOW to notify without being intrusive:
    //   · a check ~15 s after startup, then every 6 h, and on returning to the
    //     tab if the last one is more than 6 h old;
    //   · a discreet card at launch, only once per version and per session;
    //     "Later" postpones it by 24 h, "Skip this version" silences it
    //     (unless the engine is below the minimum: then it stays);
    //   · the menu keeps the "Update available" line until it is applied —
    //     this is the reminder that never goes away.
    // Nothing installs by itself: the person presses ONE button. On a laptop the
    // update goes through the lifecycle robot (snapshot first, automatic rollback
    // on failure); on a cloud computer the platform moves the machine onto the
    // newest version (its files and settings are kept); the exact command is kept,
    // folded, for developers, and a hosted instance is told to redeploy it.
    const KB_UPD_SNOOZE = 'kybernos.update.snooze'
    const KB_UPD_SKIP = 'kybernos.update.skip'
    const KB_UPD_EVERY = 6 * 3600 * 1000
    const lsGet = (k) => { try { return window.localStorage.getItem(k) } catch (e) { return null } }
    const lsSet = (k, v) => { try { window.localStorage.setItem(k, v) } catch (e) { /* storage blocked: the card will come back */ } }
    const upd = { info: null, last: 0, busy: false, cardUp: false }

    const updLabel = (p) => (p.kind === 'ordinateur' ? kt('Ton ordinateur cloud', 'Your cloud computer') : p.kind === 'promue' ? kt('Ta copie de Kybernos', 'Your copy of Kybernos') : (p.kind === 'kybernos' ? 'Kybernos ' : kt('Moteur ', 'Engine ')) + p.cible)
    // The signal for the menu and the dot on the card: a SKIPPED version disappears (unless
    // it is required); a postponed version ("Later") stays flagged —
    // this is the reminder that never goes away.
    const updSignal = () => {
      const info = upd.info
      const p = info !== null && info.pending !== null && info.pending !== undefined ? info.pending : null
      const ignoree = p !== null && p.requis !== true && lsGet(KB_UPD_SKIP) === p.cible
      // `mode`: how this install is updated (see modeMiseAJour). The account menu reads it to offer its button only where one click can do the whole update.
      try { window.__kbUpdate = p === null || ignoree ? null : { kind: p.kind, cible: updLabel(p), version: p.cible, installee: p.installee, requis: p.requis === true, mode: modeMiseAJour(info) } } catch (e) { /* outside a browser */ }
      try { window.dispatchEvent(new Event('kybernos:update')) } catch (e) { /* Event missing */ }
    }
    const updPublish = (info) => { upd.info = info; updSignal() }
    /** Pure. The signed release is what the Suite can actually install, so when it names a suite newer than this one it decides
     *  what is announced (and says whether this install can apply it). Anything else (no key, offline, nothing newer) leaves the
     *  host's own answer untouched. `distant` = the `distant` block of the hub's refresh answer. */
    const fusionnerSigne = (info, distant) => {
      if (info === null || typeof info !== 'object' || distant === null || typeof distant !== 'object') return info
      // Hosted (a server, a container: rebuilt, not patched in place) is known from the hub whatever the signed release says.
      const heberge = distant.hebergement !== undefined && distant.hebergement !== null && distant.hebergement.heberge === true
      const marque = (i) => (heberge === true && i.pack !== undefined && i.pack !== null && typeof i.pack === 'object' ? { ...i, pack: { ...i.pack, heberge } } : i)
      if (distant.plusRecent !== true || typeof distant.suite !== 'string') return marque(info)
      const pk = info.pack || {}
      if (typeof pk.installee !== 'string') return marque(info)
      const aj = distant.miseAJour || {}
      return {
        ...info,
        pack: { ...pk, latest: distant.suite, disponible: true, joignable: true, signe: true, applicable: aj.possible === true, raison: aj.raison || null, heberge },
        pending: { kind: 'kybernos', cible: distant.suite, installee: pk.installee, requis: false, note: '' }
      }
    }
    /** Pure. On a cloud computer the PLATFORM decides what is installed (its software is its image, replaced as a whole): what this install could do alone, the published suite
     *  or the engine of the registry, says nothing there, so it is never announced. The one update is the platform's, announced only when it says a newer version is ready.
     *  `ord` = the answer of GET /kybernos-cloud/computer/update; anything that is not a cloud computer's answer leaves the host's own answer untouched. */
    const fusionnerOrdinateur = (info, ord) => {
      if (info === null || typeof info !== 'object' || ord === null || typeof ord !== 'object' || ord.applicable !== true) return info
      const pret = ord.supported === true && ord.available === true
      return {
        ...info,
        pending: pret ? { kind: 'ordinateur', cible: 'ordinateur-' + (typeof ord.target === 'string' && ord.target !== '' ? ord.target : 'latest'), installee: '', requis: false, note: '' } : null,
        ordinateur: { available: pret, updating: ord.updating === true, supported: ord.supported === true, error: typeof ord.error === 'string' ? ord.error : null }
      }
    }
    /** Pure. On a PROMOTED copy (the app a developer uses: a clone under ~/.kybernos-stable/versions/, put there by `stable.mjs promote`) the Suite's signed release can never be installed
     *  (a git working tree is updated with git), so announcing it would be a reminder that never goes away. What the copy lacks is whatever `dev` holds beyond it: that is announced instead,
     *  and the host starts the promote (stable-update.mjs). An engine fix is kept: it has its own button. `st` = the answer of GET /kybernos-maintenance/stable; anything that is not a
     *  promoted copy's answer leaves the host's own answer untouched. */
    const fusionnerPromue = (info, st) => {
      if (info === null || typeof info !== 'object' || st === null || typeof st !== 'object' || st.ok !== true || st.promoted !== true) return info
      const p = info.pending !== null && info.pending !== undefined ? info.pending : null
      if (p !== null && p.kind !== 'kybernos') return { ...info, stable: st }
      const retard = Number.isInteger(st.retard) ? st.retard : 0
      return { ...info, stable: st, pending: retard > 0 ? { kind: 'promue', cible: String(st.dev).slice(0, 7), installee: String(st.courant).slice(0, 7), requis: false, note: '', retard, ...(Number.isInteger(st.nombre) && st.nombre > 0 ? { nombre: st.nombre } : {}) } : null }
    }
    /** The host's answer for THIS install (`promoted: false` when it is not a promoted copy). Null when it says nothing usable. `appel` is fetch (a seam for the tests). */
    const stableFetch = async (appel, chemin) => {
      try {
        const r = await (appel || fetch)(chemin || '/kybernos-maintenance/stable', { cache: 'no-store' })
        if (r.ok !== true) return null
        const o = await r.json()
        return o !== null && typeof o === 'object' && o.ok === true ? o : null
      } catch (e) { return null }
    }
    /** Which way this install is updated. Pure.
     *  'suite' the Suite downloads, installs and restarts from here (one click) · 'heberge' a server or container: rebuild the instance ·
     *  'archive' an unpacked archive: ./kybernos-update · 'git' a development checkout · 'promu' a promoted copy of it (the host promotes the newest dev, one button) · 'moteur' the DSH engine ·
     *  'ordinateur' a cloud computer (the platform moves it, one button) · null nothing pending. */
    const modeMiseAJour = (info) => {
      const p = info !== null && typeof info === 'object' && info.pending !== null && info.pending !== undefined ? info.pending : null
      if (p === null) return null
      if (p.kind === 'ordinateur') return 'ordinateur'
      if (p.kind === 'promue') return 'promu'
      const pk = info.pack || {}
      // A server or container is rebuilt whatever is stale in it, the engine included: a terminal command has no place there.
      if (pk.heberge === true) return 'heberge'
      if (p.kind !== 'kybernos') return 'moteur'
      if (pk.signe === true && pk.applicable === true) return 'suite'
      return pk.git !== true ? 'archive' : 'git'
    }
    // `auto`: the scheduled check (launch, every 6 h, back to the tab), which the switch of the About page can turn off; the person's own
    // « Check now » is never `auto`. Switched off, the host answers `desactive` without asking anybody and nothing more is asked here.
    let hubRefreshSkip = false
    const updFetch = async (force, auto) => {
      const r = await fetch('/kybernos-maintenance/update' + (auto === true ? '?auto=1' + (force === true ? '&force=1' : '') : (force === true ? '?force=1' : '')), { cache: 'no-store' })
      if (r.ok !== true) throw new Error('HTTP ' + String(r.status))
      const j = await r.json()
      if (j === null || typeof j !== 'object' || j.ok !== true) throw new Error('unexpected response')
      if (j.desactive === true) return null
      let info = j
      // The signed catalogue (the Suite's own check). It never blocks or breaks the host's answer.
      // A development git checkout has no signed release key and would answer 400; remember 400/404 for this page session.
      if (hubRefreshSkip !== true && !(j.pack && j.pack.git === true)) {
        try {
          const s = await fetch('/kybernos-hub/catalogue/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', cache: 'no-store' })
          if (s.ok === true) { const sj = await s.json(); info = fusionnerSigne(j, sj !== null && typeof sj === 'object' ? sj.distant : null) }
          else if (s.status === 400 || s.status === 404) hubRefreshSkip = true
        } catch (e) { /* the hub is optional here */ }
      }
      // On a cloud computer the platform's own answer replaces both (see fusionnerOrdinateur): the cloud plugin says whether this is one.
      return fusionnerPromue(fusionnerOrdinateur(info, await ordinateurFetch()), await stableFetch())
    }
    /** The cloud plugin's answer for THIS machine (`applicable: false` off a cloud computer). Null when the plugin is not there or says nothing usable. `appel` is fetch (a seam for the tests). */
    const ordinateurFetch = async (appel) => {
      try {
        const r = await (appel || fetch)('/kybernos-cloud/computer/update', { cache: 'no-store' })
        if (r.ok !== true) return null
        const o = await r.json()
        return o !== null && typeof o === 'object' && o.ok === true ? o : null
      } catch (e) { return null }
    }
    const updMuted = (p) => {
      if (p.requis === true) return false
      if (lsGet(KB_UPD_SKIP) === p.cible) return true
      try {
        const z = JSON.parse(lsGet(KB_UPD_SNOOZE) || 'null')
        return z !== null && z.cible === p.cible && typeof z.until === 'number' && z.until > Date.now()
      } catch (e) { return false }
    }

    const upEl = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined && txt !== null) e.textContent = txt; return e }
    const upBtn = (label, cls, fn) => { const b = upEl('button', cls, label); b.type = 'button'; b.addEventListener('click', fn); return b }
    const upCss = () => {
      if (document.querySelector('style[data-kybernos="kbmu-css"]') !== null) return
      const st = document.createElement('style')
      st.dataset.kybernos = 'kbmu-css'
      st.textContent = [
        // Bottom-right, never over the left column: on a Settings page the column holds the navigation, and a card pinned
        // to the bottom-left hid its last entry ("System") on every page (measured 2026-12-02, UX-04).
        '.kbmu-card{position:fixed;right:16px;bottom:16px;z-index:2147482000;box-sizing:border-box;width:256px;padding:14px;border-radius:16px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2,#26262a);color:var(--dsw-alias-label-primary);box-shadow:0 16px 40px rgba(0,0,0,.45);font-size:13px;line-height:1.45;animation:kbmu-in .18s ease-out}',
        // Phone: a one-line pill at the top centre, clear of the account bar and the composer at the bottom and of the menu button at the top left.
        // Its own keyframe keeps translateX(-50%). Before the reduced-motion rule, which must still win.
        '@keyframes kbmu-in-phone{from{opacity:0;transform:translate(-50%,-8px)}}@media (max-width:760px){.kbmu-card{top:calc(env(safe-area-inset-top,0px) + 8px);bottom:auto;left:50%;right:auto;transform:translateX(-50%);width:auto;max-width:calc(100vw - 96px);display:flex;align-items:center;gap:8px;padding:4px 4px 4px 12px;border-radius:999px;white-space:nowrap;animation-name:kbmu-in-phone}.kbmu-head{flex:1 1 auto;min-width:0;font-size:13px}.kbmu-t{min-width:0;overflow:hidden;text-overflow:ellipsis}.kbmu-sub{display:none}.kbmu-card .kbmu-actions{flex:none;flex-wrap:nowrap;gap:4px;margin-top:0}.kbmu-card .kbmu-b{height:28px;padding:0 10px;border-radius:999px}.kbmu-card .kbmu-later{width:28px;padding:0;font-size:0}.kbmu-card .kbmu-later::before{content:"\\00d7";font-size:16px;line-height:1}}',
        // Defer the phone notice while Settings owns the header; closing it restores the same notice.
        '@media (max-width:760px){body:has([data-shortcut-modal="settings"]:not([hidden],[aria-hidden="true"])) .kbmu-card{display:none}}',
        '@keyframes kbmu-in{from{opacity:0;transform:translateY(8px)}}@media (prefers-reduced-motion:reduce){.kbmu-card{animation:none}}',
        '.kbmu-head{display:flex;align-items:center;gap:8px;font-weight:650;font-size:14px}',
        '.kbmu-dot{flex:none;width:8px;height:8px;border-radius:50%;background:#f5a524}',
        '.kbmu-sub{margin:6px 0 0;color:var(--dsw-alias-label-secondary)}',
        '.kbmu-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}',
        '.kbmu-b{height:30px;padding:0 12px;border-radius:9px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;font-weight:550;cursor:pointer}',
        '.kbmu-b:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.kbmu-b:disabled{opacity:.6;cursor:default}',
        '.kbmu-b.main{border-color:transparent;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base)}',
        '.kbmu-b.main:hover{opacity:.9;background:var(--dsw-alias-label-primary)}',
        // The global update badge: visible on every page while a promoted run is going (or after a terminal state seen here).
        // Sits below the dialog scrim and above the launch card, and collapses to a one-line pill at the top centre on phones.
        '.kbmu-run{position:fixed;right:16px;bottom:16px;z-index:2147482500;display:flex;align-items:center;gap:8px;box-sizing:border-box;max-width:min(440px,calc(100vw - 32px));padding:8px 14px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2,#26262a);color:var(--dsw-alias-label-primary);box-shadow:0 10px 28px rgba(0,0,0,.4);font:inherit;font-size:12.5px;font-weight:600;line-height:1.3;cursor:pointer;animation:kbmu-in .18s ease-out}',
        '.kbmu-run:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.kbmu-run .kbmu-dot{flex:none}',
        '.kbmu-run-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '@media (max-width:760px){.kbmu-run{top:calc(env(safe-area-inset-top,0px) + 8px);bottom:auto;left:50%;right:auto;transform:translateX(-50%);max-width:calc(100vw - 96px);font-size:13px;animation-name:kbmu-in-phone}}',
        '@media (max-width:760px){body:has([data-shortcut-modal="settings"]:not([hidden],[aria-hidden="true"])) .kbmu-run{display:none}}',
        '@media (prefers-reduced-motion:reduce){.kbmu-run{animation:none}}',
        '.kbmu-link{border:none;background:none;padding:0;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:12px;text-decoration:underline;text-underline-offset:2px;cursor:pointer}',
        '.kbmu-scrim{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.5);padding:16px}',
        '.kbmu-dlg{box-sizing:border-box;width:100%;max-width:460px;max-height:calc(100vh - 32px);overflow:auto;padding:20px;border-radius:20px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2,#26262a);color:var(--dsw-alias-label-primary);box-shadow:0 24px 64px rgba(0,0,0,.55);font-size:13.5px;line-height:1.5}',
        '.kbmu-title{display:flex;align-items:center;gap:10px;margin:0;font-size:17px;font-weight:650;letter-spacing:-.01em}',
        '.kbmu-ico{display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:10px;background:var(--dsw-alias-interactive-bg-hover)}',
        '.kbmu-rows{display:flex;flex-direction:column;gap:6px;margin:14px 0 0;padding:10px 12px;border-radius:12px;background:var(--dsw-alias-bg-base,rgba(0,0,0,.2))}',
        '.kbmu-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px}',
        '.kbmu-row span:first-child{color:var(--dsw-alias-label-secondary)}',
        '.kbmu-row b{font-variant-numeric:tabular-nums;font-weight:600;text-align:end}',
        '.kbmu-note{margin:12px 0 0;color:var(--dsw-alias-label-secondary)}',
        // A refusal the person must act on (an update blocked by a running chat): framed in amber so it is not read as one more line of the description.
        '.kbmu-note[data-tone="warn"]{padding:10px 12px;border-radius:12px;border:1px solid rgba(245,165,36,.55);background:rgba(245,165,36,.12);color:var(--dsw-alias-label-primary)}',
        '.kbmu-new{margin:6px 0 0;padding:0 0 0 18px;max-height:min(240px,34vh);overflow-y:auto;overscroll-behavior:contain;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary);font-size:12.5px}.kbmu-new li{margin:0 0 3px}.kbmu-more{margin:4px 0 0;padding-inline-start:18px;color:var(--dsw-alias-label-tertiary);font-size:12px}',
        // The progress bar: native element, amber like the update dot; hidden until the click.
        '.kbmu-bar{display:block;appearance:none;-webkit-appearance:none;width:100%;height:6px;margin:14px 0 0;border:none;border-radius:99px;overflow:hidden;background:var(--dsw-alias-interactive-bg-hover);color:#f5a524}',
        '.kbmu-bar[hidden]{display:none}.kbmu-bar::-webkit-progress-bar{background:var(--dsw-alias-interactive-bg-hover)}',
        '.kbmu-bar::-webkit-progress-value{background:#f5a524;border-radius:99px;transition:width .3s ease}.kbmu-bar::-moz-progress-bar{background:#f5a524;border-radius:99px}',
        '@media (prefers-reduced-motion:reduce){.kbmu-bar::-webkit-progress-value{transition:none}}',
        '.kbmu-steps{margin:14px 0 0;padding:0;list-style:none;counter-reset:s}',
        '.kbmu-steps li{position:relative;margin:0 0 8px;padding-inline-start:26px;counter-increment:s}',
        '.kbmu-steps li::before{content:counter(s);position:absolute;inset-inline-start:0;top:1px;width:18px;height:18px;border-radius:50%;background:var(--dsw-alias-interactive-bg-hover);font-size:11px;font-weight:650;display:flex;align-items:center;justify-content:center}',
        '.kbmu-whatsnew{margin:12px 0 0;color:var(--dsw-alias-label-secondary);font-size:12.5px}.kbmu-whatsnew summary{cursor:pointer;color:var(--dsw-alias-label-primary);font-weight:550}.kbmu-whatsnew .kbmu-rows{margin-top:8px}',
        '.kbmu-dev{margin:12px 0 0;color:var(--dsw-alias-label-secondary);font-size:12.5px}.kbmu-dev summary{cursor:pointer}',
        '.kbmu-cmd{display:flex;align-items:center;gap:8px;margin-top:6px;padding:7px 8px 7px 10px;border-radius:10px;background:var(--dsw-alias-bg-base,rgba(0,0,0,.25));font-family:ui-monospace,Menlo,monospace;font-size:12px}',
        '.kbmu-cmd code{flex:1 1 auto;min-width:0;overflow-x:auto;white-space:nowrap}',
        '.kbmu-foot{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:16px}',
        '.kbmu-foot .grow{flex:1 1 auto}',
      ].join('')
      document.head.appendChild(st)
    }
    const updCloseCard = () => { const c = document.querySelector('.kbmu-card'); if (c !== null) c.remove(); upd.cardUp = false }
    const updCopy = (txt, btn) => {
      const done = () => { const o = btn.textContent; btn.textContent = kt('Copié ✓', 'Copied ✓'); setTimeout(() => { btn.textContent = o }, 1400) }
      try { navigator.clipboard.writeText(txt).then(done, () => { /* clipboard denied: the command stays visible */ }) } catch (e) { /* no clipboard */ }
    }

    /** The words for one step of the Suite's update, from GET /kybernos-hub/update/status. */
    const motMaj = (t) => {
      if (t === null || typeof t !== 'object') return ''
      if (t.moteur === true) {
        const v = String(t.version || '')
        if (t.etat === 'installation' || t.etat === 'telechargement') return kt('Remise du moteur sur la version testée (une photo est prise avant)…', 'Putting the engine back on the tested version (a snapshot is taken first)…')
        if (t.etat === 'relance') return '✓ ' + kt('Moteur ' + v + ' est en place. L’appli redémarre : la page se recharge toute seule (sinon, recharge-la).', 'Engine ' + v + ' is in place. The app is restarting: the page reloads by itself (otherwise, reload it).')
        if (t.etat === 'termine') return '✓ ' + kt('Moteur ' + v + ' est en place. Redémarre l’appli pour terminer.', 'Engine ' + v + ' is in place. Restart the app to finish.')
        if (t.etat === 'echec') return kt('Le moteur n’a pas pu être remis sur la version testée ; rien n’a changé.', 'The engine could not be put back on the tested version; nothing changed.')
        return ''
      }
      if (t.etat === 'telechargement') return kt('Téléchargement et vérification de l’archive…', 'Downloading and checking the archive…')
      if (t.etat === 'extraction') return kt('Extraction…', 'Extracting…')
      if (t.etat === 'installation') return kt('Installation (une photo est prise avant)…', 'Installing (a snapshot is taken first)…')
      if (t.etat === 'relance') return '✓ ' + kt('Kybernos ' + String(t.version || '') + ' est installé. L’appli redémarre : la page se recharge toute seule (sinon, recharge-la).', 'Kybernos ' + String(t.version || '') + ' is installed. The app is restarting: the page reloads by itself (if it does not, reload it).')
      if (t.etat === 'termine') return '✓ ' + kt('Kybernos ' + String(t.version || '') + ' est installé. Redémarre l’appli pour terminer.', 'Kybernos ' + String(t.version || '') + ' is installed. Restart the app to finish.')
      if (t.etat === 'echec') return kt('La mise à jour a échoué, rien n’a changé : ', 'The update failed and nothing changed: ') + String(t.erreur || '')
      return ''
    }
    /** How far along the Suite's update is, 0-100, from the step the hub reports. Only steps the hub really names move the bar; nothing is guessed. */
    const progressMaj = (t) => {
      if (t === null || typeof t !== 'object') return 0
      return t.etat === 'telechargement' ? 20 : t.etat === 'extraction' ? 45 : t.etat === 'installation' ? 70 : t.etat === 'relance' || t.etat === 'termine' ? 100 : 0
    }
    /** Restarts DSH through the hub, the route the Suite panel already uses (it needs the explicit confirmation sent here: the click on
     *  "Update and restart" says it in the dialog). True only when the hub confirms it started the restart. `appel` is fetch (a seam for the tests). */
    const updRelancer = async (appel) => {
      try {
        const x = await (appel || fetch)('/kybernos-hub/relaunch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirm: true }) })
        const b = await x.json().catch(() => null)
        return x.status === 200 && b !== null && typeof b === 'object' && b.ok === true
      } catch (e) { return false }
    }
    /** After the restart was accepted: waits for the app to answer again, then reloads the page (the person does nothing). The restart is told by two signs: the app stopped
     *  answering, or it answers but no longer says « done » (a new process has not run the update). Resolves true when the page was reloaded; false when the restart never showed
     *  (a minute and a half) or the app never came back (five minutes): the dialog then says what is left to do, and the page is never reloaded in a loop. `dep` = the seams. */
    const updAttendreRetour = async (dep) => {
      const debut = dep.maintenant()
      let horsLigne = false
      for (;;) {
        await dep.pause(3000)
        let b = null
        try { const x = await dep.appel('/kybernos-hub/update/status', { cache: 'no-store' }); b = x.ok === true ? await x.json() : null } catch (e) { b = null }
        if (b === null || b === undefined || b.ok !== true) {
          horsLigne = true
          if (dep.maintenant() - debut > 300000) return false
          continue
        }
        if (horsLigne === true || b.etat !== 'termine') { await dep.pause(1500); dep.recharger(); return true }
        if (dep.maintenant() - debut > 90000) return false
      }
    }
    /** Starts the Suite's update from the dialog (the host does the work; this only asks and follows), then restarts and waits for the app to come back.
     *  `d` = the seams of the tests (fetch, the pause, the clock, the reload) and `barre`, the progress element. Resolves true when the page was reloaded. */
    const updRun = async (btn, statut, fin, moteurVersion, d) => {
      const dep = Object.assign({
        appel: (...a) => fetch(...a),
        pause: (ms) => new Promise((r) => setTimeout(r, ms)),
        maintenant: () => Date.now(),
        recharger: () => { try { window.location.reload() } catch (e) { /* no window */ } },
        barre: null
      }, d || {})
      const avance = (pct) => {
        const b = dep.barre
        if (b === null || b === undefined) return
        b.setAttribute('value', String(pct))
        if (pct > 0) b.removeAttribute('hidden'); else b.setAttribute('hidden', '')
      }
      // While it runs the button says so (and is given back, with its own words, if the update stops).
      const libelle = btn.textContent
      const rendre = () => { btn.disabled = false; btn.textContent = libelle }
      btn.disabled = true
      btn.textContent = kt('Mise à jour…', 'Updating…')
      statut.removeAttribute('data-tone')
      statut.textContent = kt('Démarrage…', 'Starting…')
      let r = null
      try {
        // The Suite update, or (when `moteurVersion` is given) the engine put back on a version this plugin was tested with.
        const x = typeof moteurVersion === 'string' && moteurVersion !== ''
          ? await dep.appel('/kybernos-hub/engine', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirm: true, version: moteurVersion }) })
          : await dep.appel('/kybernos-hub/update', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirm: true }) })
        r = { code: x.status, body: await x.json().catch(() => null) }
      } catch (e) { r = null }
      if (r === null || r.code !== 202) {
        statut.textContent = kt('La mise à jour n’a pas pu démarrer', 'The update could not start') + (r !== null && r.body !== null && r.body !== undefined && r.body.error ? ' (' + String(r.body.error) + ')' : '') + '.'
        rendre()
        return false
      }
      const debut = dep.maintenant()
      for (;;) {
        let t = null
        try { const x = await dep.appel('/kybernos-hub/update/status', { cache: 'no-store' }); t = await x.json() } catch (e) { t = null }
        if (t === null || t === undefined || t.ok !== true) {
          // The robot takes at most twenty minutes: after twenty-five the dialog stops following and says so.
          if (dep.maintenant() - debut > 25 * 60 * 1000) { statut.textContent = kt('Impossible de suivre la mise à jour. Recharge la page pour voir où elle en est.', 'Cannot follow the update. Reload the page to see where it stands.'); rendre(); return false }
          await dep.pause(3000)
          continue
        }
        statut.textContent = motMaj(t)
        avance(progressMaj(t))
        if (t.etat === 'termine') {
          fin()
          try { window.__kbUpdate = null; window.dispatchEvent(new Event('kybernos:update')) } catch (e) { /* no window */ }
          // The click said "install and restart": restart now. If the hub cannot (no relaunch tool on this machine) the dialog keeps
          // saying "Restart the app to finish"; once it restarted, the page reloads by itself.
          statut.textContent = motMaj({ etat: 'relance', version: t.version, moteur: t.moteur === true })
          if (await updRelancer(dep.appel) !== true) { statut.textContent = motMaj(t); return false }
          if (await updAttendreRetour(dep) !== true) { statut.textContent = motMaj(t); return false }
          return true
        }
        if (t.etat === 'echec') { avance(0); rendre(); return false }
        await dep.pause(2000)
      }
    }

    /** The words of a promoted copy's update, in plain language: what is happening, never a code. */
    const motPromu = (cas, code, chats, nombre) => {
      if (cas === 'encours') return kt('Mise à jour en cours. La page se rechargera après le redémarrage.', 'Updating. This page will reload after the restart.')
      if (cas === 'fini') return '✓ ' + kt('Ta copie est à jour. L’appli a redémarré : la page se recharge toute seule.', 'Your copy is up to date. The app restarted: the page reloads by itself.')
      if (cas === 'manuel') return '✓ ' + kt('La nouvelle version est en place. Redémarre l’appli pour la charger.', 'The new version is in place. Restart the app to finish.')
      if (cas === 'occupe') return kt('Mise à jour bloquée : des conversations sont en cours, et ton appli ne redémarre jamais au milieu d’une conversation. Attends qu’elles se terminent ou arrête-les, puis réessaie.', 'Update blocked: some chats are running, and your app never restarts in the middle of a chat. Wait for them to finish or stop them, then try again.')
      if (cas === 'echec') return kt('La mise à jour n’a pas abouti, et ton appli est comme avant. Réessaie dans un instant.', 'The update did not complete and your app is as it was. Try again in a moment.')
      if (cas === 'perdu') return kt('L’appli n’est pas revenue. Recharge la page ; si elle ne répond pas, relance Kybernos.', 'The app did not come back. Reload the page; if it does not answer, restart Kybernos.')
      if (code === 'busy') {
        // The host refused before starting: name what is running (its title, quoted as text), so the person knows which chat to finish or stop.
        const noms = Array.isArray(chats) ? chats.filter((t) => typeof t === 'string' && t !== '').map((t) => '« ' + t + ' »') : []
        const n = Number.isInteger(nombre) && nombre > 0 ? nombre : Math.max(1, noms.length)
        const qui = noms.length > 0 ? ' : ' + noms.join(', ') + (n > noms.length ? kt(' et ' + (n - noms.length) + ' autre(s)', ' and ' + (n - noms.length) + ' more') : '') : ''
        return n === 1
          ? kt('Mise à jour bloquée : une conversation est en cours' + qui + '. Ton appli ne redémarre jamais au milieu d’une conversation. Attends qu’elle se termine ou arrête-la, puis réessaie.', 'Update blocked: a chat is running' + qui.replace(' : ', ': ') + '. Your app never restarts in the middle of a chat. Wait for it to finish or stop it, then try again.')
          : kt('Mise à jour bloquée : ' + n + ' conversations sont en cours' + qui + '. Ton appli ne redémarre jamais au milieu d’une conversation. Attends qu’elles se terminent ou arrête-les, puis réessaie.', 'Update blocked: ' + n + ' chats are running' + qui.replace(' : ', ': ') + '. Your app never restarts in the middle of a chat. Wait for them to finish or stop them, then try again.')
      }
      if (code === 'busy-unknown') return kt('Mise à jour bloquée : impossible de savoir si une conversation est en cours, et ton appli ne redémarre jamais au milieu d’une conversation. Réessaie dans un instant.', 'Update blocked: there is no telling whether a chat is running, and your app never restarts in the middle of a chat. Try again in a moment.')
      if (code === 'already-running') return kt('Une mise à jour est déjà en cours.', 'An update is already running.')
      if (code === 'up-to-date') return kt('Cette copie est déjà à jour.', 'This copy is already up to date.')
      if (code === 'not-promoted') return kt('Cette copie ne peut pas se mettre à jour d’ici.', 'This copy cannot be updated from here.')
      return kt('La mise à jour n’a pas pu démarrer. Réessaie dans un instant.', 'The update could not start. Try again in a moment.')
    }
    /** The click of « Update and restart » on a PROMOTED copy: asks the host to promote the newest dev, then follows its result file through the restart and reloads the page once the
     *  run is done. The app goes away while it restarts: an unanswered poll is expected, not an error (ten minutes, then the person is told). The host never cuts a running chat: it
     *  refuses, and the dialog says so. `d` = the seams of the tests (fetch, the pause, the clock, the reload) and `barre`. Resolves true when the page was reloaded. */
    let activeFollower = null
    const updPromuRun = async (btn, statut, fin, d) => {
      const dep = Object.assign({
        appel: (...a) => fetch(...a),
        pause: (ms) => new Promise((r) => setTimeout(r, ms)),
        maintenant: () => Date.now(),
        recharger: () => { try { window.location.reload() } catch (e) { /* no window */ } },
        barre: null
      }, d || {})
      const libelle = btn.textContent
      const barre = (visible) => {
        const b = dep.barre
        if (b === null || b === undefined) return
        b.removeAttribute('value')
        if (visible === true) b.removeAttribute('hidden'); else b.setAttribute('hidden', '')
      }
      const rendre = () => { btn.disabled = false; btn.textContent = libelle; barre(false); dep.phase?.('retry') }
      // Chats are running: the person may choose to stop them and update anyway (they end where they are, their history stays).
      const ancienForcer = statut.parentNode ? statut.parentNode.querySelector('[data-kb="update-force"]') : null
      if (ancienForcer) ancienForcer.remove()
      const proposerForcer = () => {
        if (!statut.parentNode || typeof document === 'undefined') return
        const f = document.createElement('button')
        f.type = 'button'
        f.className = btn.className
        f.setAttribute('data-kb', 'update-force')
        f.style.marginTop = '8px'
        f.textContent = kt('Arrêter ces conversations et mettre à jour', 'Stop these chats and update')
        f.title = kt('Elles s’arrêtent là où elles en sont ; leur historique est gardé.', 'They stop where they are; their history is kept.')
        f.addEventListener('click', () => { f.remove(); void updPromuRun(btn, statut, fin, Object.assign({}, d || {}, { force: true, resume: null })) })
        statut.parentNode.insertBefore(f, statut.nextSibling)
      }
      btn.disabled = true
      btn.textContent = kt('Mise à jour…', 'Updating…')
      statut.textContent = kt('Démarrage…', 'Starting…')
      let r = dep.resume ? { ok: true, startedAt: dep.resume.startedAt } : null
      if (!r) try {
        const x = await dep.appel('/kybernos-maintenance/stable', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d && d.force === true ? { confirm: true, force: true } : { confirm: true }) })
        r = await x.json().catch(() => null)
      } catch (e) { r = null }
      if (r === null || typeof r !== 'object' || r.ok !== true) {
        const objet = r !== null && typeof r === 'object'
        statut.textContent = motPromu('refus', objet && typeof r.error === 'string' ? r.error : '', objet ? r.chats : undefined, objet ? r.count : undefined)
        statut.setAttribute('data-tone', 'warn')
        rendre()
        if (objet && (r.error === 'busy' || r.error === 'busy-unknown')) proposerForcer()
        return false
      }
      // Feed the global badge from this run as soon as it starts here.
      if (typeof r.startedAt === 'number') {
        if (updVeille.vu !== r.startedAt) { updVeille.vu = r.startedAt; updVeille.fini = 0; updVeille.ack = 0; updVeille.reloadFait = false }
        updVeille.run = { state: 'running', startedAt: r.startedAt }
        updVeille.contact = dep.maintenant()
        updRunDessiner(dep)
      }
      const showRun = (run) => {
        if (dep.stable) dep.stable.run = run
        const { checked, total } = run.progress || {}
        let text = motPromu('encours')
        if (Number.isSafeInteger(checked) && Number.isSafeInteger(total) && total > 0 && checked >= 0 && checked <= total) {
          const count = checked + ' / ' + total
          text = kt('Tests : ' + count + ' fichiers vérifiés.', 'Tests: ' + count + ' files checked.')
          if (checked === total) text += kt(' Mise à jour en cours.', ' Update still in progress.')
          if (dep.barre) {
            dep.barre.setAttribute('max', String(total))
            dep.barre.setAttribute('value', String(checked))
            dep.barre.setAttribute('aria-label', kt('Fichiers de test vérifiés', 'Test files checked'))
          }
        } else if (dep.barre) dep.barre.removeAttribute('value')
        if (statut.textContent !== text) statut.textContent = text
      }
      barre(true)
      statut.removeAttribute('data-tone')
      // Keep following after dismissal, but hand off to a reopened dialog.
      activeFollower = dep
      dep.phase?.('running')
      showRun(dep.resume || { state: 'running', startedAt: r.startedAt })
      let lastContact = dep.maintenant()
      for (;;) {
        await dep.pause(3000)
        if (activeFollower !== dep) return false
        let o = null
        try { const x = await dep.appel('/kybernos-maintenance/stable', { cache: 'no-store' }); o = x.ok === true ? await x.json() : null } catch (e) { o = null }
        if (activeFollower !== dep) return false
        if (o === null || typeof o !== 'object' || o.ok !== true) {
          if (dep.maintenant() - lastContact > 600000) {
            statut.textContent = motPromu('perdu'); rendre()
            if (activeFollower === dep) activeFollower = null
            return false
          }
          continue
        }
        // The file of an EARLIER run is still there until this one writes its own: only a run that started with this click counts.
        const run = o.run
        if (run === null || run === undefined || typeof run.startedAt !== 'number' || run.startedAt < r.startedAt) continue
        lastContact = dep.maintenant()
        updRunVoir(o, dep)
        if (run.state === 'running') { showRun(run); continue }
        if (dep.stable) dep.stable.run = run
        if (run.state === 'done') {
          dep.phase?.('done')
          fin()
          barre(false)
          try { window.__kbUpdate = null; window.dispatchEvent(new Event('kybernos:update')) } catch (e) { /* no window */ }
          if (run.why === 'restart-needed') {
            statut.textContent = motPromu('manuel')
            updRunDessiner(dep)
            if (activeFollower === dep) activeFollower = null
            return false
          }
          statut.textContent = motPromu('fini')
          updVeille.reloadFait = true
          await dep.pause(1500)
          dep.recharger()
          if (activeFollower === dep) activeFollower = null
          return true
        }
        statut.textContent = motPromu(run.why === 'busy' ? 'occupe' : 'echec')
        if (run.why === 'busy') statut.setAttribute('data-tone', 'warn')
        rendre()
        if (run.why === 'busy') proposerForcer()
        if (activeFollower === dep) activeFollower = null
        return false
      }
    }

    // ── Global update badge + watcher (promoted copy) ───────────────────────
    // The dialog's progress bar only exists while the dialog is open. The tiered watcher below owns one global pill, visible on every page:
    // 30 s while idle on a visible tab, 2 s as soon as a run is going, nothing at all while the tab is hidden. Clicking opens the same
    // dialog in resume mode (never a second POST). A terminal run is shown only on the page that saw it running: a stale `done` file
    // left in app-promote.json never pops up or reloads a fresh page.
    const KB_RUN_POLL = 2000
    const KB_RUN_IDLE = 30000
    const KB_RUN_GIVEUP = 600000
    const updVeille = { stable: null, run: null, vu: 0, fini: 0, ack: 0, timer: null, delay: null, busy: false, reloadFait: false, contact: 0, dep: null, actif: false }

    /** Pure words of a promoted run, in plain language: what is happening, never a code. Same bounds as showRun. */
    const motRun = (run) => {
      if (run === null || typeof run !== 'object') return ''
      if (run.state === 'running') {
        const p = run.progress !== null && typeof run.progress === 'object' ? run.progress : {}
        const ok = Number.isSafeInteger(p.checked) && Number.isSafeInteger(p.total) && p.total > 0 && p.checked >= 0 && p.checked <= p.total
        return ok ? kt('Mise à jour en cours — ' + p.checked + ' / ' + p.total, 'Update in progress — ' + p.checked + ' / ' + p.total)
          : kt('Mise à jour en cours…', 'Update in progress…')
      }
      if (run.state === 'done') return run.why === 'restart-needed'
        ? kt('Mise à jour installée — redémarre l’application', 'Update installed — restart the app')
        : kt('Mise à jour installée', 'Update installed')
      if (run.state === 'failed') return run.why === 'busy'
        ? kt('Mise à jour bloquée — conversations en cours', 'Update blocked — chats running')
        : kt('Mise à jour échouée — ton appli est comme avant', 'Update failed — your app is as it was')
      return ''
    }
    const updRunLabel = (maintenant) => {
      const r = updVeille.run
      if (r === null || typeof r !== 'object') return ''
      if (r.state === 'running') {
        if (updVeille.contact > 0 && maintenant - updVeille.contact > KB_RUN_GIVEUP) return motPromu('perdu')
        return motRun(r)
      }
      if (updVeille.vu === 0 || r.startedAt !== updVeille.vu || updVeille.ack === r.startedAt) return ''
      if (r.state === 'done') return r.why === 'restart-needed' ? motRun(r) : ''
      if (r.state === 'failed') return motRun(r)
      return ''
    }
    const updRunDep = () => ({
      appel: (...a) => fetch(...a),
      visible: () => (typeof document === 'undefined' || document.visibilityState !== 'hidden'),
      planifier: (fn, ms) => setTimeout(fn, ms),
      annuler: (id) => clearTimeout(id),
      maintenant: () => Date.now(),
      recharger: () => { try { window.location.reload() } catch (e) { /* no window */ } }
    })
    const updRunDessiner = (dep) => {
      if (typeof document === 'undefined') return
      const d = dep || updVeille.dep || updRunDep()
      const label = updRunLabel(d.maintenant())
      const badge = document.querySelector('.kbmu-run')
      if (label === '') { if (badge !== null) badge.remove(); return }
      if (badge === null) {
        upCss()
        updCloseCard()
        const b = upEl('button', 'kbmu-run')
        b.type = 'button'
        const dot = upEl('span', 'kbmu-dot'); dot.setAttribute('aria-hidden', 'true'); b.appendChild(dot)
        const txt = upEl('span', 'kbmu-run-text', label); txt.setAttribute('aria-live', 'polite'); b.appendChild(txt)
        b.title = label
        b.addEventListener('click', () => { void updRunOuvrir() })
        document.body.appendChild(b)
      } else {
        const txt = badge.querySelector('.kbmu-run-text')
        if (txt !== null && txt.textContent !== label) txt.textContent = label
        if (badge.title !== label) badge.title = label
      }
    }
    const updRunArreter = (d) => {
      const dd = d || updVeille.dep
      if (updVeille.timer !== null) {
        try { (dd && typeof dd.annuler === 'function' ? dd.annuler : clearTimeout)(updVeille.timer) } catch (e) { /* already gone */ }
        updVeille.timer = null
      }
      updVeille.delay = null
    }
    const updRunPlanifier = (d, ms) => {
      updRunArreter(d)
      updVeille.delay = ms
      updVeille.timer = d.planifier(() => { updVeille.timer = null; void updRunTick(d) }, ms)
    }
    /** Feed the watcher from a full /stable answer (the dialog's follower or an already full poll). */
    const updRunVoir = (o, d) => {
      if (o === null || typeof o !== 'object' || o.ok !== true || o.promoted !== true) { updRunDessiner(d); return }
      const run = o.run !== null && typeof o.run === 'object' ? o.run : null
      const dd = d || updVeille.dep
      const maintenant = dd && typeof dd.maintenant === 'function' ? dd.maintenant() : Date.now()
      if (run !== null && typeof run.startedAt === 'number') {
        if (run.state === 'running') {
          if (run.startedAt >= updVeille.vu) {
            if (run.startedAt !== updVeille.vu) { updVeille.vu = run.startedAt; updVeille.fini = 0; updVeille.ack = 0; updVeille.reloadFait = false }
            updVeille.run = run
            updVeille.contact = maintenant
          }
        } else if (updVeille.vu !== 0 && run.startedAt === updVeille.vu && updVeille.fini !== run.startedAt) {
          updVeille.fini = run.startedAt
          updVeille.run = run
        }
      }
      if (o.dev !== undefined || o.retard !== undefined) updVeille.stable = o
      updRunDessiner(dd)
    }
    const updRunTick = async (dep) => {
      const d = dep || updVeille.dep
      if (d === null || typeof d !== 'object') return false
      if (d.visible() !== true) { updRunArreter(d); return false }
      if (updVeille.busy === true) return false
      const maintenant = () => d.maintenant()
      const encoreActif = () => updVeille.run !== null && updVeille.run.state === 'running' && updVeille.fini !== updVeille.vu &&
        !(updVeille.contact > 0 && maintenant() - updVeille.contact > KB_RUN_GIVEUP)
      if (activeFollower !== null) {
        // The dialog's follower polls already and feeds updRunVoir on each answer: never stack a second GET every 2 s.
        updRunDessiner(d)
        const actif = encoreActif()
        updRunPlanifier(d, actif ? KB_RUN_POLL : KB_RUN_IDLE)
        return actif
      }
      updVeille.busy = true
      let st = null
      try { st = await stableFetch(d.appel, '/kybernos-maintenance/stable?run=1') } finally { updVeille.busy = false }
      if (d.visible() !== true) { updRunArreter(d); return false }
      const now = d.maintenant()
      if (st !== null && st.promoted === true) {
        if (st.dev !== undefined || st.retard !== undefined) updVeille.stable = st
        const run = st.run !== null && typeof st.run === 'object' ? st.run : null
        if (run !== null && typeof run.startedAt === 'number') {
          if (run.state === 'running') {
            if (run.startedAt >= updVeille.vu) {
              if (run.startedAt !== updVeille.vu) { updVeille.vu = run.startedAt; updVeille.fini = 0; updVeille.ack = 0; updVeille.reloadFait = false }
              updVeille.run = run
              updVeille.contact = now
            }
          } else if (updVeille.vu !== 0 && run.startedAt === updVeille.vu && updVeille.fini !== run.startedAt) {
            updVeille.fini = run.startedAt
            updVeille.run = run
            if (run.state === 'done' && run.why !== 'restart-needed') {
              updRunDessiner(d)
              if (updVeille.reloadFait !== true) { updVeille.reloadFait = true; d.recharger() }
              updRunArreter(d)
              return true
            }
          }
        }
      }
      updRunDessiner(d)
      const actif = encoreActif()
      updRunPlanifier(d, actif ? KB_RUN_POLL : KB_RUN_IDLE)
      return actif
    }
    const updRunVeiller = (dep) => {
      if (updVeille.actif === true) { void updRunTick(updVeille.dep); return }
      const d = Object.assign(updRunDep(), dep || {})
      updVeille.dep = d
      updVeille.actif = true
      try {
        document.addEventListener('visibilitychange', () => {
          if (d.visible() === true) { updRunArreter(d); void updRunTick(d) } else updRunArreter(d)
        })
        window.addEventListener('focus', () => { if (d.visible() === true) { updRunArreter(d); void updRunTick(d) } })
        window.addEventListener('pagehide', () => updRunArreter(d))
      } catch (e) { /* no window/document */ }
      void updRunTick(d)
    }
    /** Click on the badge: open the existing dialog in follow mode, from the freshest full answer. One GET, never a POST. */
    const updRunOuvrir = async (dep) => {
      const d = Object.assign(updRunDep(), dep || {})
      let st = null
      try { st = await stableFetch(d.appel) } catch (e) { st = null }
      if (st === null) st = updVeille.stable
      const base = upd.info !== null && typeof upd.info === 'object' ? upd.info : {}
      let info = upd.info !== null ? { ...base } : {}
      const run = st !== null && st.promoted === true && st.run !== null && typeof st.run === 'object' ? st.run : null
      if (st !== null && st.promoted === true) info = { ...info, stable: st }
      if (run !== null && run.state === 'running') {
        updVeille.stable = st
        if (typeof run.startedAt === 'number' && run.startedAt !== updVeille.vu) { updVeille.vu = run.startedAt; updVeille.fini = 0; updVeille.ack = 0; updVeille.reloadFait = false }
        updVeille.run = run
        updVeille.contact = d.maintenant()
        updRunDessiner(d)
        // The dialog only enters its promoted branch when pending exists: build it from the real versions, never a made-up count.
        info = {
          ...info,
          stable: st,
          pending: {
            kind: 'promue',
            cible: String(st.dev || run.to || '').slice(0, 7),
            installee: String(st.courant || run.from || '').slice(0, 7),
            requis: false, note: '',
            retard: Number.isInteger(st.retard) ? st.retard : 0
          }
        }
      } else if (run !== null && typeof run.startedAt === 'number' && run.startedAt === updVeille.vu &&
        (run.state === 'failed' || (run.state === 'done' && run.why === 'restart-needed'))) {
        updVeille.run = run
        updVeille.ack = run.startedAt
        updRunDessiner(d)
      }
      updDialog(info, d)
      if (upd.info === null) void updCheck(false, false)
    }

    /** The words of the cloud computer's update, in plain language: what is happening, never a code. `refus` = the closed code the cloud plugin answered. */
    const motOrdinateur = (etat, code) => {
      if (etat === 'demarrage') return kt('Démarrage…', 'Starting…')
      if (etat === 'redemarrage') return kt('Ton ordinateur cloud redémarre sur la nouvelle version. Ça prend environ une minute : cette page se recharge toute seule.', 'Your cloud computer is restarting on the new version. It takes about a minute: this page reloads by itself.')
      if (etat === 'termine') return '✓ ' + kt('Ton ordinateur cloud est à jour.', 'Your cloud computer is up to date.')
      if (etat === 'echec') return kt('La mise à jour n’a pas abouti, rien n’a changé. Tu peux réessayer.', 'The update did not complete and nothing changed. You can try again.')
      if (code === 'up_to_date') return kt('Ton ordinateur cloud est déjà à jour.', 'Your cloud computer is already up to date.')
      if (code === 'update_running') return kt('Une mise à jour est déjà en cours : patiente une minute.', 'An update is already running: give it a minute.')
      if (code === 'not_connected') return kt('Ton compte n’est pas connecté sur cet ordinateur : reconnecte-toi, puis réessaie.', 'Your account is not connected on this computer: sign in again, then try again.')
      if (code === 'server_unreachable') return kt('Kybernos ne joint pas son serveur pour l’instant. Réessaie dans un instant.', 'Kybernos cannot reach its server right now. Try again in a moment.')
      return kt('La mise à jour n’a pas pu démarrer. Réessaie dans un instant.', 'The update could not start. Try again in a moment.')
    }
    /** The click of « Update my cloud computer »: asks the platform (through the cloud plugin of this computer), then follows until the machine is back on the new version, and reloads the page.
     *  The machine goes away while it restarts: an unanswered poll is expected, not an error. `d` = the seams of the tests (fetch, the pause, the clock, the reload). Resolves true when done. */
    const updOrdinateurRun = async (btn, statut, fin, d) => {
      const dep = Object.assign({
        appel: (...a) => fetch(...a),
        pause: (ms) => new Promise((r) => setTimeout(r, ms)),
        maintenant: () => Date.now(),
        recharger: () => { try { window.location.reload() } catch (e) { /* no window */ } }
      }, d || {})
      btn.disabled = true
      statut.textContent = motOrdinateur('demarrage')
      let r = null
      try {
        const x = await dep.appel('/kybernos-cloud/computer/update/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
        r = await x.json().catch(() => null)
      } catch (e) { r = null }
      if (r === null || typeof r !== 'object' || r.ok !== true) {
        statut.textContent = motOrdinateur('refus', r !== null && typeof r === 'object' && typeof r.error === 'string' ? r.error : '')
        btn.disabled = false
        return false
      }
      statut.textContent = motOrdinateur('redemarrage')
      const debut = dep.maintenant()
      for (;;) {
        await dep.pause(3000)
        let o = null
        try { const x = await dep.appel('/kybernos-cloud/computer/update', { cache: 'no-store' }); o = x.ok === true ? await x.json() : null } catch (e) { o = null }
        if (o === null || typeof o !== 'object' || o.ok !== true) {
          // Out of reach: the machine is restarting. After ten minutes something is wrong, and the person is told so.
          if (dep.maintenant() - debut > 600000) { statut.textContent = motOrdinateur('echec'); btn.disabled = false; return false }
          continue
        }
        if (o.updating === true) continue
        if (o.available !== true) {
          statut.textContent = motOrdinateur('termine')
          fin()
          try { window.__kbUpdate = null; window.dispatchEvent(new Event('kybernos:update')) } catch (e) { /* no window */ }
          await dep.pause(1500)
          dep.recharger()
          return true
        }
        // The platform answers, nothing is moving and a newer version is still ready: the move did not happen.
        statut.textContent = motOrdinateur('echec')
        btn.disabled = false
        return false
      }
    }

    /** The dialog: versions, what changes, the steps to follow — or "you are up to date". */
    const updDialog = (info, d) => {
      upCss()
      updCloseCard()
      const old = document.querySelector('.kbmu-scrim')
      if (old !== null) old.remove()
      const p = info !== null && info.pending !== null && info.pending !== undefined ? info.pending : null
      const prevFocus = document.activeElement
      const scrim = upEl('div', 'kbmu-scrim')
      const dlg = upEl('div', 'kbmu-dlg')
      dlg.setAttribute('role', 'dialog')
      dlg.setAttribute('aria-modal', 'true')
      const close = () => { scrim.remove(); document.removeEventListener('keydown', onKey, true); try { if (prevFocus && prevFocus.focus) prevFocus.focus() } catch (e) { /* unmounted */ } }
      const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() } }
      document.addEventListener('keydown', onKey, true)
      scrim.addEventListener('mousedown', (e) => { if (e.target === scrim) close() })

      // A terminal run seen by this page (failed, interrupted, busy, or installed pending restart) is said in words when the dialog is reopened.
      const stableRun = info !== null && info.stable !== null && typeof info.stable === 'object' && info.stable.run !== null && typeof info.stable.run === 'object' ? info.stable.run : null
      const runVuIci = stableRun !== null && typeof stableRun.startedAt === 'number' && stableRun.startedAt === updVeille.vu && stableRun.state !== 'running'
      const motTerminal = !runVuIci ? '' : stableRun.state === 'failed'
        ? motPromu(stableRun.why === 'busy' ? 'occupe' : 'echec')
        : (stableRun.state === 'done' ? motPromu(stableRun.why === 'restart-needed' ? 'manuel' : 'fini') : '')
      const title = upEl('h2', 'kbmu-title')
      dlg.setAttribute('aria-label', p !== null ? kt('Mise à jour disponible', 'Update available') : kt('Tu es à jour', 'You are up to date'))
      const ico = upEl('span', 'kbmu-ico', p !== null ? '↓' : '✓')
      ico.setAttribute('aria-hidden', 'true')
      title.appendChild(ico)
      const heading = document.createTextNode(p !== null ? kt('Mise à jour disponible', 'Update available') : kt('Tu es à jour', 'You are up to date'))
      title.appendChild(heading)
      dlg.appendChild(title)
      if (motTerminal !== '') {
        const noteFin = upEl('p', 'kbmu-note', motTerminal)
        noteFin.setAttribute('data-kb', 'upd-run-note')
        if (stableRun.state === 'failed' && stableRun.why === 'busy') noteFin.setAttribute('data-tone', 'warn')
        dlg.appendChild(noteFin)
      }

      const rows = upEl('div', 'kbmu-rows')
      const row = (k, v) => { const r = upEl('div', 'kbmu-row'); r.appendChild(upEl('span', null, k)); r.appendChild(upEl('b', null, v)); rows.appendChild(r) }
      if (info !== null && info.ordinateur !== undefined && info.ordinateur !== null) {
        // A cloud computer: one line, the platform's own word. Its engine and its plugins are its image's, never compared with what the registry publishes.
        const o = info.ordinateur
        row(kt('Ton ordinateur cloud', 'Your cloud computer'), o.available === true ? kt('une version plus récente est prête', 'a newer version is ready')
          : (o.updating === true ? kt('mise à jour en cours…', 'updating…') : (o.error !== null ? kt('vérification impossible pour l’instant', 'cannot check right now') : kt('à jour', 'up to date'))))
      } else if (info !== null) {
        const pk = info.pack || {}
        if (p !== null && p.kind === 'promue') row(kt('Cette copie', 'This copy'), p.installee + '  →  ' + p.cible + ' · ' + (p.nombre || p.retard) + ' ' + ((p.nombre || p.retard) === 1 ? kt('changement', 'change') : kt('changements', 'changes')))
        else {
          row('Kybernos', pk.installee === null || pk.installee === undefined ? kt('inconnue', 'unknown')
            : (pk.disponible === true ? pk.installee + '  →  ' + pk.latest : pk.installee + (pk.joignable === true ? ' · ' + kt('à jour', 'up to date') : ' · ' + kt('dépôt injoignable', 'repository unreachable'))))
        }
        const m = info.moteur || {}
        const mv = m.installee === null || m.installee === undefined || m.installee === 'unknown' ? kt('inconnu', 'unknown')
          : (m.cible ? m.installee + '  →  ' + m.cible : m.installee + (m.latest && m.latest !== m.installee ? ' · ' + kt('plus récente publiée : ', 'latest published: ') + m.latest : ' · ' + kt('à jour', 'up to date')))
        row(kt('Moteur', 'Engine'), mv)
      }
      // With an update waiting, the versions (commits, engine) are detail: they go under « What's new », folded. Up to date, they are the answer.
      if (p === null) dlg.appendChild(rows)
      const nouveautes = upEl('details', 'kbmu-whatsnew')
      nouveautes.appendChild(upEl('summary', null, kt('Les nouveautés', 'What’s new')))
      let plie = false
      const plier = () => { if (plie === true) return; plie = true; nouveautes.appendChild(rows); dlg.appendChild(nouveautes) }

      let viaSuite = false
      let viaMoteur = false
      let viaOrdinateur = false
      let viaGit = false
      let viaPromu = false
      let statutMaj = null
      let barreMaj = null
      if (p !== null) {
        if (p.kind === 'moteur' && p.note) dlg.appendChild(upEl('p', 'kbmu-note', hs(p.note)))
        if (p.requis === true) dlg.appendChild(upEl('p', 'kbmu-note', kt('Cette mise à jour est requise : le moteur installé est sous le minimum que ce plugin supporte.', 'This update is required: the installed engine is below the minimum this plugin supports.')))
        const cmdLine = (cmd) => {
          const c = upEl('div', 'kbmu-cmd'); c.appendChild(upEl('code', null, cmd))
          const b = upBtn(kt('Copier', 'Copy'), 'kbmu-b', () => updCopy(cmd, b)); c.appendChild(b)
          return c
        }
        const steps = upEl('ol', 'kbmu-steps')
        const step = (txt, cmd) => {
          const li = upEl('li'); li.appendChild(upEl('span', null, txt))
          if (cmd !== undefined) li.appendChild(cmdLine(cmd))
          steps.appendChild(li)
        }
        // The line under a button that does the whole update itself: what happens, and where it is at.
        const progression = () => {
          const b = upEl('progress', 'kbmu-bar')
          b.setAttribute('max', '100'); b.setAttribute('value', '0'); b.setAttribute('hidden', '')
          b.setAttribute('aria-label', kt('Avancement de la mise à jour', 'Update progress'))
          return b
        }
        const pk = info.pack || {}
        const mode = modeMiseAJour(info)
        if (mode === 'ordinateur') {
          // A cloud computer is moved onto the newest version by the platform: one button, nothing to type, nothing to copy.
          viaOrdinateur = true
          dlg.appendChild(upEl('p', 'kbmu-note', kt('Environ une minute. Tes conversations, fichiers et réglages sont gardés.', 'About a minute. Your chats, files and settings are kept.')))
          statutMaj = upEl('p', 'kbmu-note'); statutMaj.setAttribute('role', 'status'); statutMaj.setAttribute('data-kb', 'upd-status')
          dlg.appendChild(statutMaj)
        } else if (mode === 'promu') {
          // The owner's own app: a promoted clone. One button promotes the newest dev (the host runs stable.mjs, detached: it saves the data, switches, restarts, goes back if the app
          // does not answer). Who is waiting is said; the command stays folded for a developer.
          viaPromu = true
          const nb = p.nombre || p.retard
          dlg.appendChild(upEl('p', 'kbmu-note', (nb === 1 ? kt('1 changement est prêt. ', '1 change is ready. ') : kt(nb + ' changements sont prêts. ', nb + ' changes are ready. '))
            + kt('Tes données sont gardées et Kybernos redémarre tout seul.', 'Your data is kept and Kybernos restarts by itself.')))
          const quoi = info.stable !== undefined && info.stable !== null && Array.isArray(info.stable.nouveautes) ? info.stable.nouveautes : []
          if (quoi.length > 0) {
            const liste = upEl('ul', 'kbmu-new')
            liste.tabIndex = 0 // a long list scrolls inside the dialog: the keyboard must reach it
            for (const sujet of quoi) liste.appendChild(upEl('li', null, String(sujet)))
            nouveautes.appendChild(liste)
            if (nb > quoi.length) nouveautes.appendChild(upEl('p', 'kbmu-more', kt('… et ' + (nb - quoi.length) + ' autres', '… and ' + (nb - quoi.length) + ' more')))
          }
          plier()
          barreMaj = progression(); dlg.appendChild(barreMaj)
          statutMaj = upEl('p', 'kbmu-note'); statutMaj.setAttribute('role', 'status'); statutMaj.setAttribute('data-kb', 'upd-status')
          dlg.appendChild(statutMaj)
        } else if (mode === 'heberge') {
          // A server or container deployment is rebuilt. Replacing files in a running container would be lost at the next redeploy.
          dlg.appendChild(upEl('p', 'kbmu-note', kt('Cette instance tourne sur un serveur ou dans un conteneur (Coolify, Docker…). Elle ne se met pas à jour sur place : elle se reconstruit.', 'This instance runs on a server or in a container (Coolify, Docker…). It is not updated in place: it is rebuilt.')))
          step(kt('Redéploie ou redémarre l’instance pour qu’elle reparte de la dernière version du Dockerfile. Si la construction réutilise son cache, force-la sans cache : sinon l’ancienne version est conservée.', 'Redeploy or restart the instance so that it starts from the latest version of the Dockerfile. If the build reuses its cache, force it without cache: otherwise the old version is kept.'))
          step(kt('Garde le volume de données attaché s’il y en a un : tes sessions et réglages y vivent. Sans volume, un redéploiement repart d’une instance vide.', 'Keep the data volume attached if there is one: your sessions and settings live in it. Without a volume, a redeploy starts from an empty instance.'))
        } else if (mode === 'suite') {
          viaSuite = true
          dlg.appendChild(upEl('p', 'kbmu-note', kt('Tes données sont gardées et Kybernos redémarre tout seul. En cas d’échec, rien ne change.', 'Your data is kept and Kybernos restarts by itself. If anything fails, nothing changes.')))
          plier()
          barreMaj = progression(); dlg.appendChild(barreMaj)
          statutMaj = upEl('p', 'kbmu-note'); statutMaj.setAttribute('role', 'status'); statutMaj.setAttribute('data-kb', 'upd-status')
          dlg.appendChild(statutMaj)
        } else if (p.kind === 'kybernos' && pk.git !== true) {
          step(kt('Télécharge la dernière archive du dépôt et décompresse-la.', 'Download the latest archive of the repository and extract it.'))
          step(kt('Dans un terminal, depuis le dossier décompressé :', 'In a terminal, from the extracted folder:'), './kybernos-update')
        } else if (p.kind === 'kybernos') {
          // A development checkout (a git working tree) is updated with git, never replaced by an archive: no button can do it from here. It is
          // said in one sentence; the commands, which only a developer needs, are kept folded.
          viaGit = true
          dlg.appendChild(upEl('p', 'kbmu-note', kt('Cette copie de Kybernos est un dépôt de développement : elle se met à jour depuis son dépôt, pas depuis cette fenêtre.', 'This copy of Kybernos is a development checkout: it is updated from its repository, not from this window.')))
          const dev = upEl('details', 'kbmu-dev')
          dev.appendChild(upEl('summary', null, kt('Pour les développeurs', 'For developers')))
          dev.appendChild(upEl('p', null, kt('Dans le dépôt, récupère la dernière version, puis lance la mise à jour. Une photo est prise avant : en cas d’échec, tout revient à l’état d’avant. Redémarre Kybernos si le robot le demande.', 'In the repository, fetch the latest version, then run the update. A snapshot is taken first: if anything fails, everything goes back to how it was. Restart Kybernos if asked.')))
          dev.appendChild(cmdLine('git pull'))
          dev.appendChild(cmdLine('node scripts/dsh-lifecycle.mjs upgrade'))
          dlg.appendChild(dev)
        } else if (p.kind === 'moteur' && pk.heberge !== true && typeof p.cible === 'string' && p.cible !== '') {
          // The engine is outside what this plugin was tested with: no terminal, one click. The terminal command stays, folded, for developers.
          viaMoteur = true
          dlg.appendChild(upEl('p', 'kbmu-note', kt('Kybernos remet le moteur sur la version testée et redémarre tout seul. En cas d’échec, rien ne change.',
            'Kybernos puts the engine back on the tested version and restarts by itself. If anything fails, nothing changes.')))
          plier()
          barreMaj = progression(); dlg.appendChild(barreMaj)
          statutMaj = upEl('p', 'kbmu-note'); statutMaj.setAttribute('role', 'status'); statutMaj.setAttribute('data-kb', 'upd-status')
          dlg.appendChild(statutMaj)
        } else {
          step(kt('Dans un terminal, depuis le dépôt :', 'In a terminal, from the repository:'), 'node scripts/dsh-lifecycle.mjs upgrade')
        }
        if (viaSuite !== true && viaMoteur !== true && viaOrdinateur !== true && viaGit !== true && viaPromu !== true && mode !== 'heberge') step(kt('Redémarre Kybernos si le robot le demande. Une photo est prise avant : en cas d’échec, tout revient à l’état d’avant.', 'Restart Kybernos if asked. A snapshot is taken first: if anything fails, everything goes back to how it was.'))
        if (viaSuite !== true && viaMoteur !== true && viaOrdinateur !== true && viaGit !== true && viaPromu !== true) dlg.appendChild(steps)
        plier()
      } else if (motTerminal !== '') {
        // The terminal run note above is the message; no extra « check did not complete » line.
      } else if (info !== null && info.checkedAt) {
        let quand = ''
        try { quand = new Date(info.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) } catch (e) { quand = '' }
        dlg.appendChild(upEl('p', 'kbmu-note', kt('Dernière vérification à ', 'Last checked at ') + quand + '.'))
      } else {
        dlg.appendChild(upEl('p', 'kbmu-note', kt('La vérification n’a pas abouti. Réessaie dans un instant.', 'The check did not complete. Try again in a moment.')))
      }

      const foot = upEl('div', 'kbmu-foot')
      if (p !== null && p.requis !== true) {
        foot.appendChild(upBtn(kt('Plus tard', 'Later'), 'kbmu-b', () => { lsSet(KB_UPD_SNOOZE, JSON.stringify({ cible: p.cible, until: Date.now() + 24 * 3600 * 1000 })); close() }))
        foot.appendChild(upBtn(kt('Ignorer cette version', 'Skip this version'), 'kbmu-link', () => { lsSet(KB_UPD_SKIP, p.cible); updSignal(); close() }))
      }
      const grow = upEl('span', 'grow'); foot.appendChild(grow)
      // « Check again » only when there is nothing to install: with an update waiting, the one thing to press is the update.
      if (p === null) {
        const again = upBtn(kt('Vérifier à nouveau', 'Check again'), 'kbmu-link', () => { again.textContent = kt('Vérification…', 'Checking…'); void updCheck(true, true) })
        foot.appendChild(again)
      }
      if (viaOrdinateur === true) {
        // Once the machine is back on the new version the dialog has nothing left to postpone or skip: only « Close » stays (the page reloads by itself).
        let fini = false
        const fin = () => {
          fini = true
          foot.querySelectorAll('.kbmu-b').forEach((b) => { if (b !== go) b.remove() })
          go.textContent = kt('Fermer', 'Close'); go.disabled = false; go.removeAttribute('data-kb')
        }
        const go = upBtn(kt('Mettre à jour mon ordinateur cloud', 'Update my cloud computer'), 'kbmu-b main', () => { if (fini === true) close(); else void updOrdinateurRun(go, statutMaj, fin) })
        go.setAttribute('data-kb', 'upd-go')
        foot.appendChild(go)
      } else if (viaSuite === true || viaMoteur === true || viaPromu === true) {
        // Once installed the dialog has nothing left to postpone or skip: only "Close" stays.
        const fin = () => {
          foot.querySelectorAll('.kbmu-b').forEach((b) => { if (b !== go) b.remove() })
          go.textContent = kt('Fermer', 'Close'); go.disabled = false; go.removeAttribute('data-kb'); go.onclick = close
        }
        const phase = (state) => {
          heading.data = state === 'running' ? kt('Mise à jour en cours', 'Update in progress') : state === 'done' ? kt('Mise à jour installée', 'Update installed') : kt('Mise à jour disponible', 'Update available')
          dlg.setAttribute('aria-label', heading.data)
          for (const button of foot.querySelectorAll('button')) if (button !== go) button.hidden = state !== 'retry'
        }
        const follow = (resume) => updPromuRun(go, statutMaj, fin, Object.assign({ barre: barreMaj, stable: info.stable, phase, resume }, d || {}))
        const go = upBtn(viaMoteur === true ? kt('Corriger automatiquement', 'Fix automatically') : kt('Mettre à jour et redémarrer', 'Update and restart'), 'kbmu-b main',
          () => { void (viaPromu === true ? follow(null) : updRun(go, statutMaj, fin, viaMoteur === true ? p.cible : undefined, { barre: barreMaj })) })
        go.setAttribute('data-kb', 'upd-go')
        foot.appendChild(go)
        if (viaPromu && info.stable?.run?.state === 'running') {
          void follow(info.stable.run)
        }
      } else if (p !== null && p.kind === 'kybernos' && viaGit !== true && info.pack && info.pack.depot) {
        const a = upEl('a', 'kbmu-b main', modeMiseAJour(info) === 'heberge' ? kt('Voir cette version', 'See this release') : kt('Ouvrir la page de téléchargement', 'Open the download page'))
        a.href = info.pack.depot + (modeMiseAJour(info) === 'heberge' && /github\.com/.test(info.pack.depot) ? '/releases/latest' : ''); a.target = '_blank'; a.rel = 'noopener noreferrer'; a.style.textDecoration = 'none'; a.style.display = 'inline-flex'; a.style.alignItems = 'center'
        foot.appendChild(a)
      } else {
        foot.appendChild(upBtn(kt('Fermer', 'Close'), 'kbmu-b main', close))
      }
      dlg.appendChild(foot)
      scrim.appendChild(dlg)
      document.body.appendChild(scrim)
      try { (dlg.querySelector('.kbmu-b.main') || dlg).focus() } catch (e) { /* focus */ }
    }

    /** The launch card: discreet, once per version and per session. */
    const updCard = (info) => {
      const p = info.pending
      if (upd.cardUp === true || document.querySelector('.kbmu-scrim') !== null) return
      // Never stack the launch card on the global badge (a run going, or a terminal reminder shown on this page).
      const runBadge = updVeille.run
      if (runBadge !== null && (runBadge.state === 'running' ? updVeille.contact > 0 : (updVeille.vu !== 0 && runBadge.startedAt === updVeille.vu && updVeille.ack !== runBadge.startedAt && (runBadge.state === 'failed' || (runBadge.state === 'done' && runBadge.why === 'restart-needed'))))) return
      let vue = null
      try { vue = window.sessionStorage.getItem('kybernos.update.card') } catch (e) { vue = null }
      if (vue === p.cible) return
      try { window.sessionStorage.setItem('kybernos.update.card', p.cible) } catch (e) { /* no session: at worst, the card comes back at the next check */ }
      upCss()
      upd.cardUp = true
      const card = upEl('div', 'kbmu-card')
      card.setAttribute('role', 'status')
      const head = upEl('div', 'kbmu-head'); head.appendChild(upEl('span', 'kbmu-dot')); head.appendChild(upEl('span', 'kbmu-t', kt('Mise à jour disponible', 'Update available')))
      card.appendChild(head)
      card.appendChild(upEl('p', 'kbmu-sub', p.kind === 'ordinateur' ? kt('Une version plus récente de ton ordinateur cloud est prête.', 'A newer version of your cloud computer is ready.')
        : p.kind === 'promue' ? ((p.nombre || p.retard) === 1 ? kt('1 changement est prêt.', '1 change is ready.') : kt((p.nombre || p.retard) + ' changements sont prêts.', (p.nombre || p.retard) + ' changes are ready.'))
          : updLabel(p) + ' — ' + kt('tu as ', 'you have ') + p.installee + '.'))
      const acts = upEl('div', 'kbmu-actions')
      acts.appendChild(upBtn(['suite', 'moteur', 'ordinateur', 'promu'].indexOf(modeMiseAJour(info)) !== -1 ? kt('Mettre à jour', 'Update') : kt('Voir comment', 'See how'), 'kbmu-b main', () => updDialog(upd.info)))
      if (p.requis !== true) acts.appendChild(upBtn(kt('Plus tard', 'Later'), 'kbmu-b kbmu-later', () => { lsSet(KB_UPD_SNOOZE, JSON.stringify({ cible: p.cible, until: Date.now() + 24 * 3600 * 1000 })); updCloseCard() }))
      card.appendChild(acts)
      document.body.appendChild(card)
    }

    /** One check. `manual`: the user asked for it (we always answer, even
     *  "up to date"); otherwise we stay silent unless there is news not postponed. */
    const updCheck = async (force, manual) => {
      if (upd.busy === true) return
      upd.busy = true
      let info = null
      try { info = await updFetch(force, manual !== true) } catch (e) { info = null }
      upd.busy = false
      upd.last = Date.now()
      if (info !== null) updPublish(info)
      if (manual === true) { updDialog(info); return }
      if (info !== null && info.pending !== null && info.pending !== undefined && updMuted(info.pending) !== true) updCard(info)
    }
    const updBoot = () => {
      if (typeof window === 'undefined' || typeof document === 'undefined') return
      window.addEventListener('kybernos:menu:update', () => { if (upd.info !== null) updDialog(upd.info); else void updCheck(false, true) })
      window.addEventListener('kybernos:update:check', () => { void updCheck(true, true) })
      setTimeout(() => { void updCheck(false, false) }, 15000)
      setInterval(() => { void updCheck(false, false) }, KB_UPD_EVERY)
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - upd.last > KB_UPD_EVERY) void updCheck(false, false) })
      try { updRunVeiller() } catch (e) { /* the badge watcher is best-effort */ }
    }

    // The export contract of a cordis entry: the services the context MUST
    // expose. Without `slots`, the entry would stay « loading » (measured
    // contract: kybernos-sessions/client.js, kybernos-theme/client.js).
    return {
      inject: ['slots'],
      apply (ctx) {
        const slots = ctx.slots
        if (slots === undefined || slots === null) {
          try { console.error('[kybernos-maintenance] slots service unavailable: no interface') } catch (e) { /* */ }
          return
        }
        slots.inject('settings.section', () => slots.register(
          { name: 'settings.section', id: 'kybernos-maintenance', order: 13, label: () => kt('À propos', 'About') },
          () => h(Conteneur)))
        // Update detection: never blocks startup.
        try { updBoot() } catch (e) { try { console.warn('[kybernos-maintenance] update detection unavailable', e) } catch (e2) { /* console */ } }
      },
      __test: { fusionnerSigne, fusionnerOrdinateur, ordinateurFetch, updOrdinateurRun, motOrdinateur, updDialog, modeMiseAJour, updRelancer, updRun, updAttendreRetour, updPublish, progressMaj, fusionnerPromue, stableFetch, updPromuRun, motMaj, ligneVersion, versionPlugin, versionApp, zoneTexte, statutDe, etatValide, lireOuvert, ecrireOuvert, CLE_DETAILS, ID_DETAILS, modeSimple, Page, FR, EN, motRun, updRunEtat: updVeille, updRunTick, updRunVoir, updRunVeiller, updRunArreter, updRunDessiner, updRunOuvrir, updRunLabel, arreterSuivi: () => { activeFollower = null } }
    }
  }
}))
