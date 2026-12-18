// « ▶ Watch Auto Mode in a chat » (Auto Mode lot 6, 2026-12-18): a demo played in a normal chat, marked « demo », with NO model call. Each
// scenario is a short conversation recorded once by hand: the person's questions, Kaby's answers, and for each turn the decision Auto Mode
// would record (what it read, the pick, why, the note of the memory it used). The chat's `llm/stream` hands back the recorded answer, and the
// turn's decision goes to the same record a real chat writes, so the Session panel and its « Why this model » fill as they would.
// Every figure here is a demo figure: the chat, its title and the « Why » pane say « demo ». Nothing here is read for a real chat.

/** A scenario: an id, its title, and its turns. A turn: the question (fr, en), the answer (fr, en), the decision, the usage to show. */
export const SCENARIOS = [
  {
    id: 'dev-then-question',
    title: { fr: 'Du code, puis une question simple', en: 'Coding, then a simple question' },
    turns: [
      {
        q: { fr: 'Refais le panneau de session : les sections Subagents et Teams.', en: 'Redo the session panel: the Subagents and Teams sections.' },
        a: { fr: 'Je m’en occupe. Je lis d’abord le code actuel du panneau, puis je refais les deux sections et je lance les tests.', en: 'On it. I read the panel’s current code first, then I redo both sections and run the tests.' },
        d: { pick: 'demo/strong-coder', sig: { field: 'coding', level: 'expert', style: 'agent' }, raison: 'score', pourquoi: { code: 'top', score: 96, best: 96, n: 3, prix: 3, unite: 'M' }, candidats: 12, bar: 90 },
        usage: { in: 18000, cacheRead: 0, out: 900 }
      },
      {
        q: { fr: 'Au fait, c’est quoi un GPS ?', en: 'By the way, what is a GPS?' },
        a: { fr: 'Un système de positionnement par satellites : ton téléphone mesure le temps que mettent les signaux de plusieurs satellites pour calculer où il est.', en: 'A satellite positioning system: your phone measures how long the signals of several satellites take to reach it and works out where it is.' },
        d: { pick: 'demo/small-fast', sig: { field: 'generic', level: 'draft', style: 'direct' }, raison: 'score', pourquoi: { code: 'cheapest', score: 74, best: 92, n: 6, prix: 0.1, unite: 'M' }, candidats: 12, bar: 60 },
        usage: { in: 300, cacheRead: 0, out: 60 }
      },
      {
        q: { fr: 'On reprend le panneau : ajoute la ligne Cache hit.', en: 'Back to the panel: add the Cache hit row.' },
        a: { fr: 'Je reprends là où on en était : la ligne Cache hit est ajoutée sous Tokens, avec chaud ou froid et le temps restant.', en: 'Picking up where we were: the Cache hit row is added under Tokens, with warm or cold and the time left.' },
        d: { pick: 'demo/strong-coder', sig: { field: 'coding', level: 'expert', style: 'agent' }, raison: 'cache', retour: { model: 'demo/strong-coder', tokens: 18900 }, pourquoi: { code: 'top', score: 96, best: 96, n: 3, prix: 3, unite: 'M' }, candidats: 12, bar: 90 },
        usage: { in: 19400, cacheRead: 18900, out: 700 }
      }
    ]
  },
  {
    id: 'patient-privacy',
    title: { fr: 'Dossier patient avec une règle #privacy', en: 'Patient file with a #privacy rule' },
    note: { tag: '#privacy', text: { fr: 'Les données de mes patients ne doivent jamais être gardées par un fournisseur.', en: 'My patients’ data must never be kept by a provider.' } },
    turns: [
      {
        q: { fr: 'Résume le dossier de Mme Durand : diagnostic, traitement, prochain rendez-vous.', en: 'Summarise Mrs Durand’s file: diagnosis, treatment, next appointment.' },
        a: { fr: 'Résumé : diagnostic posé en mars, traitement en cours depuis avril, prochain rendez-vous le 12. Ce message n’est allé qu’à un modèle sans conservation, comme le demande ta note.', en: 'Summary: diagnosed in March, treatment since April, next appointment on the 12th. This message only went to a zero-retention model, as your note asks.' },
        d: { pick: 'demo/zdr-model', sig: { field: 'medical', level: 'expert', style: 'direct', sensible: true }, raison: 'memoire', note: true, pourquoi: { code: 'private', score: 88, best: 95, n: 2, prix: 1.2, unite: 'M' }, candidats: 12, bar: 85, prive: { held: 0 } },
        usage: { in: 2400, cacheRead: 0, out: 260 }
      },
      {
        q: { fr: 'Écris un mail à son cardiologue avec ces éléments.', en: 'Write an e-mail to her cardiologist with these points.' },
        a: { fr: 'Voici le mail, prêt à relire. Il reste sur le même modèle sans conservation : la règle vaut pour tout le chat.', en: 'Here is the e-mail, ready to review. It stays on the same zero-retention model: the rule holds for the whole chat.' },
        d: { pick: 'demo/zdr-model', sig: { field: 'medical', level: 'normal', style: 'direct', sensible: true }, raison: 'memoire', note: true, pourquoi: { code: 'private', score: 88, best: 95, n: 2, prix: 1.2, unite: 'M' }, candidats: 12, bar: 80 },
        usage: { in: 2900, cacheRead: 2400, out: 320 }
      }
    ]
  },
  {
    id: 'recipe-team',
    title: { fr: 'Recette #routing avec une équipe', en: '#routing recipe with a team' },
    note: { tag: '#routing', text: { fr: 'Pour le code, je préfère Opus qui pilote des workers DeepSeek.', en: 'For code, I prefer Opus leading DeepSeek workers.' } },
    turns: [
      {
        q: { fr: 'Lance l’équipe de revue sur la branche en cours.', en: 'Start the review team on the current branch.' },
        a: { fr: 'L’équipe démarre : le lead répartit le travail, le relecteur lit le diff, le testeur lance les tests. Je te donne leur rapport.', en: 'The team starts: the lead splits the work, the reviewer reads the diff, the tester runs the tests. I will bring you their report.' },
        d: { pick: 'demo/lead-model', sig: { field: 'coding', level: 'expert', style: 'agent' }, raison: 'recette', note: true, pourquoi: { code: 'top', score: 97, best: 97, n: 3, prix: 15, unite: 'M' }, candidats: 12, bar: 90,
          membres: [
            { role: 'lead', pick: 'demo/lead-model', why: 'recipe' },
            { role: 'reviewer', pick: 'demo/worker-model', why: 'recipe' },
            { role: 'tester', pick: 'demo/worker-model', why: 'recipe' }
          ] },
        usage: { in: 6000, cacheRead: 0, out: 500 }
      }
    ]
  }
]

/** The demo names of the recorded models (the « Why » pane shows them as they are, marked demo). */
export const DEMO_NOMS = {
  'demo/strong-coder': 'Strong coder (demo)',
  'demo/small-fast': 'Small fast model (demo)',
  'demo/zdr-model': 'Zero-retention model (demo)',
  'demo/lead-model': 'Lead model (demo)',
  'demo/worker-model': 'Worker model (demo)'
}

export const scenarioDe = (id) => SCENARIOS.find((s) => s.id === id) || null

/** The list the « Watch » link offers: id, title, number of questions, in the person's language. */
export const listeScenarios = (lang) => SCENARIOS.map((s) => ({ id: s.id, title: s.title[lang] || s.title.en, steps: s.turns.length, first: s.turns[0].q[lang] || s.turns[0].q.en, questions: s.turns.map((t) => t.q[lang] || t.q.en) }))

/** The text of a recorded turn in a language (French or English). */
export const texteDe = (o, lang) => (o !== null && typeof o === 'object' ? (o[lang] || o.en || '') : '')
