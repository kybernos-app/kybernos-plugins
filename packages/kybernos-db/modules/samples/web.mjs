// Sample data of what is published: the site, the articles, the forms, the shop, the appointments, the events (../sample-data.mjs). A sample is seen on this computer only: web/register.mjs never puts one online.

export const web = (lang) => {
  const t = (fr, en) => (lang === 'fr' ? fr : en)
  return {
    website: { needs: [], rows: () => {
      const page = (title, path, status, order, description, body) => ['site_page', null, { title, path, status, menu: true, order, description, html: body, css: 'main{max-width:44rem;margin:4rem auto;padding:0 1.5rem;font:1.1rem/1.6 system-ui}h1{font-size:2.4rem;line-height:1.15}' }]
      return [
        page(t('Exemple : accueil', 'Example: home'), t('/exemple', '/example'), 'live', 1, t('Des lampes faites à la main.', 'Lamps made by hand.'), t('<main><h1>Des lampes faites à la main</h1><p>Du chêne, du papier et une lumière douce. Chaque pièce sort de notre atelier.</p></main>', '<main><h1>Lamps made by hand</h1><p>Oak, paper and a soft light. Every piece comes out of our workshop.</p></main>')),
        page(t('Exemple : l’atelier', 'Example: the workshop'), t('/exemple-atelier', '/example-workshop'), 'live', 2, t('Quatre personnes, un métier.', 'Four people, one craft.'), t('<main><h1>L’atelier</h1><p>Nous sommes quatre, et nous aimons le bois.</p></main>', '<main><h1>The workshop</h1><p>There are four of us, and we love wood.</p></main>')),
        page(t('Exemple : mentions légales', 'Example: legal notice'), t('/exemple-mentions', '/example-legal'), 'draft', 9, t('À compléter.', 'To be completed.'), t('<main><h1>Mentions légales</h1><p>À compléter.</p></main>', '<main><h1>Legal notice</h1><p>To be completed.</p></main>')),
      ]
    } },

    blog: { needs: [], rows: ({ day }) => [
      [t('Comment choisir la lumière de son salon', 'How to choose the light of a living room'), 'live', -12, t('Trois questions à se poser avant d’acheter.', 'Three questions to ask before buying.'), t('## Combien de sources ?\n\nPlusieurs petites lumières valent mieux qu’une grande.\n\n## Quelle couleur ?\n\nPour le soir, choisis une lumière chaude, autour de 2 700 K.', '## How many lights?\n\nSeveral small lights are better than a big one.\n\n## Which colour?\n\nFor the evening, choose a warm light, around 2,700 K.')],
      [t('Dans l’atelier : une journée avec Morgan', 'In the workshop: a day with Morgan'), 'live', -4, t('Du bois brut à la lampe finie.', 'From raw wood to the finished lamp.'), t('Tout commence à huit heures, par le choix des planches.', 'It all starts at eight, with the choice of the boards.')],
      [t('Entretenir le chêne', 'Looking after oak'), 'review', 3, t('Deux gestes simples, deux fois par an.', 'Two simple things, twice a year.'), t('Un chiffon sec, puis un peu d’huile naturelle.', 'A dry cloth, then a little natural oil.')],
      [t('Nos couleurs de printemps', 'Our spring colours'), 'draft', 14, t('Un premier aperçu.', 'A first look.'), t('Brouillon à compléter avec les photos.', 'Draft, to be completed with the pictures.')],
    ].map(([title, status, n, summary, body], i) => ['blog_post', null, { title, status, topic: i % 2 ? t('Atelier', 'Workshop') : t('Conseils', 'Advice'), author: i % 2 ? 'Morgan Modèle' : 'Andréa Démo', date: day(n), summary, body }]) },

    forms: { needs: ['contacts'], rows: ({ day }) => {
      const ask = (form, order, title, kind, must, more) => ['form_question', null, { title, form: '@' + form, kind, must, order, ...more }]
      const [name, mail, project] = [t('Votre nom', 'Your name'), t('Votre e-mail', 'Your e-mail'), t('Votre projet', 'Your project')]
      const answer = (form, title, email, n, status, answers, more) => ['form_answer', null, { title, form: '@' + form, email, date: day(n), status, answers, ...more }]
      return [
        ['form', 'devis', { title: t('Demander un devis', 'Ask for a quote'), kind: 'lead', status: 'live', after: 'keep', intro: t('Réponse sous deux jours.', 'An answer within two days.'), thanks: t('Merci, réponse sous deux jours.', 'Thank you, we will get back to you.') }],
        ask('devis', 1, name, 'short', true), ask('devis', 2, mail, 'email', true), ask('devis', 3, project, 'long', true), ask('devis', 4, t('Pour quand ?', 'For when?'), 'one', false, { choices: t('Ce mois-ci\nDans trois mois\nJe ne sais pas', 'This month\nIn three months\nI do not know') }),
        ['form', 'avis', { title: t('Ton avis sur l’atelier', 'What you think of the workshop'), kind: 'survey', status: 'live', after: 'keep', thanks: t('Merci !', 'Thank you!') }],
        ask('avis', 1, t('Es-tu content de ton achat ?', 'Are you happy with what you bought?'), 'one', true, { choices: t('Oui\nPlutôt\nNon', 'Yes\nRather\nNo') }), ask('avis', 2, t('Que pourrions-nous améliorer ?', 'What could we do better?'), 'long', false),
        ['form', 'quiz', { title: t('Quel bois es-tu ?', 'Which wood are you?'), kind: 'quiz', status: 'draft', after: 'keep' }],
        ask('quiz', 1, t('Quel arbre donne des glands ?', 'Which tree bears acorns?'), 'one', true, { choices: t('Le chêne\nLe hêtre\nLe pin', 'Oak\nBeech\nPine'), answer: t('Le chêne', 'Oak') }),
        answer('devis', 'Alix Démo', 'alix@example.com', -1, 'new', name + ' : Alix Démo\n' + mail + ' : alix@example.com\n' + project + t(' : Deux lampes pour un salon', ' : Two lamps for a living room'), { contact: '@alix' }),
        answer('devis', 'Charlie Test', 'charlie@example.com', -6, 'seen', name + ' : Charlie Test\n' + mail + ' : charlie@example.com\n' + project + t(' : Éclairer un escalier', ' : Light a staircase'), { contact: '@charlie' }),
        answer('avis', 'Noa Essai', 'noa@example.com', -3, 'new', t('Es-tu content de ton achat ? : Oui', 'Are you happy with what you bought? : Yes')),
      ]
    } },

    shop: { needs: ['contacts', 'products'], rows: ({ day }) => [
      ['shop_delivery', 'home', { title: t('Exemple : livraison à domicile', 'Example: home delivery'), kind: 'delivery', status: 'live', price: 6.9, free_from: 120, order: 1, info: t('Deux à quatre jours.', 'Two to four days.') }],
      ['shop_delivery', 'pick', { title: t('Exemple : retrait à l’atelier', 'Example: pick up at the workshop'), kind: 'pickup', status: 'live', price: 0, order: 2, info: t('Du mardi au samedi.', 'Tuesday to Saturday.') }],
      ['orders', 'w1', { title: 'EX-W1', stage: 'new', value: 95.9, shipping: 6.9, contact: '@alix', source: 'website', priority: 'normal', ordered: day(0), delivery: '@home', summary: t('1 lampe Lune', '1 Moon lamp') }],
      ['order_line', null, { title: t('Lampe Lune, chêne clair', 'Moon lamp, light oak'), order: '@w1', product: '@lune', variant: '@lune-0', quantity: 1, price: 89 }],
      ['orders', 'w2', { title: 'EX-W2', stage: 'paid', value: 54, shipping: 0, contact: '@charlie', source: 'website', priority: 'normal', ordered: day(-2), delivery: '@pick', summary: t('3 bougies Forêt', '3 Forest candles') }],
      ['order_line', null, { title: t('Bougie Forêt', 'Forest candle'), order: '@w2', product: '@bougie', variant: '@bougie-0', quantity: 3, price: 18 }],
    ] },

    appointments: { needs: ['contacts', 'staff'], rows: ({ day }) => {
      const visit = (contact, name, service, label, staff, status, n, time, duration, price, more) => ['appointment', null, { title: name, contact: '@' + contact, service: '@' + service, staff: '@' + staff, status, date: day(n), time, duration, price, source: 'phone', email: contact + '@example.com', ...more }]
      return [
        ['service', 'conseil', { title: t('Conseil en éclairage', 'Lighting advice'), status: 'live', duration: 45, buffer: 15, price: 0, pay: 'none', cancel: 'h24', place: 'shop', staff: ['@andrea'], description: t('On regarde ensemble les plans et les envies.', 'We look at your plans and what you like.') }],
        ['service', 'pose', { title: t('Pose à domicile', 'Installation at home'), status: 'live', duration: 90, buffer: 30, price: 90, pay: 'none', cancel: 'h48', place: 'home', staff: ['@kim'] }],
        ['service', 'visio', { title: t('Rendez-vous vidéo', 'Video appointment'), status: 'draft', duration: 30, price: 0, pay: 'none', cancel: 'h24', place: 'video', staff: ['@andrea', '@lou'] }],
        visit('alix', 'Alix Démo', 'conseil', '', 'andrea', 'pending', 1, '10:00', 45, 0, { source: 'online' }),
        visit('noa', 'Noa Essai', 'conseil', '', 'andrea', 'confirmed', 1, '15:00', 45, 0),
        visit('camille', 'Camille Exemple', 'pose', '', 'kim', 'confirmed', 3, '09:00', 90, 90, { payment: 'due', address: '4 place du Marché, Lille' }),
        visit('sacha', 'Sacha Modèle', 'conseil', '', 'andrea', 'confirmed', 6, '11:00', 45, 0, { source: 'kaby' }),
        visit('charlie', 'Charlie Test', 'pose', '', 'kim', 'done', -4, '14:00', 90, 90, { payment: 'paid', paid: 90 }),
        visit('noa', 'Noa Essai', 'conseil', '', 'andrea', 'no_show', -7, '16:00', 45, 0),
        visit('alix', 'Alix Démo', 'pose', '', 'kim', 'cancelled', -2, '09:00', 90, 90),
      ]
    } },

    events: { needs: ['contacts'], rows: ({ day, at }) => {
      const guest = (event, title, code, status, more) => ['attendee', null, { title, event: '@' + event, status, email: title.split(' ')[0].toLowerCase() + '@example.com', code, ...more }]
      return [
        ['event', 'porte', { title: t('Portes ouvertes de l’atelier', 'Open day at the workshop'), status: 'open', date: day(9), time: '14:00', place: t('L’atelier, Lyon', 'The workshop, Lyon'), seats: 4, pay: 'free', about: t('Visite, démonstration et goûter.', 'Visit, demonstration and a snack.'), questions: t('Viens-tu avec des enfants ?', 'Are you coming with children?') }],
        ['event', 'stage', { title: t('Atelier : fabriquer sa lampe', 'Workshop: make your own lamp'), status: 'open', date: day(23), time: '10:00', place: t('L’atelier, Lyon', 'The workshop, Lyon'), seats: 8, pay: 'door', price: 75 }],
        ['event', 'passe', { title: t('Soirée de lancement', 'Launch evening'), status: 'done', date: day(-25), time: '18:30', place: 'Lyon', seats: 30, pay: 'free' }],
        guest('porte', 'Alix Démo', 'EXDEMAAA22', 'ok', { contact: '@alix' }), guest('porte', 'Noa Essai', 'EXDEMAAA33', 'ok', { contact: '@noa' }), guest('porte', 'Charlie Test', 'EXDEMAAA44', 'ok', { contact: '@charlie' }), guest('porte', 'Sacha Modèle', 'EXDEMAAA55', 'cancelled', { contact: '@sacha' }),
        guest('stage', 'Camille Exemple', 'EXDEMAAA66', 'ok', { contact: '@camille' }), guest('stage', 'Alix Démo', 'EXDEMAAA77', 'unpaid', { contact: '@alix' }),
        guest('passe', 'Noa Essai', 'EXDEMAAA88', 'in', { entered: at(-25, '18:42'), contact: '@noa' }), guest('passe', 'Camille Exemple', 'EXDEMAAA99', 'in', { entered: at(-25, '18:50'), contact: '@camille' }),
      ]
    } },
  }
}
