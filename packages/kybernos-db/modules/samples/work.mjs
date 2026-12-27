// Sample data of the customers, the sales, the support, the notes, the knowledge, the properties, the tests and the creations (../sample-data.mjs).

export const work = (lang) => {
  const t = (fr, en) => (lang === 'fr' ? fr : en)
  const said = (rows) => JSON.stringify(rows.map(([t, who, text]) => ({ who, text })))
  const activity = (x, n, time, type, contact, title, more) => ['activity', null, { title, type, contact: '@' + contact, day: x.day(n), happened_at: x.iso(n, time), direction: 'in', ...more }]

  return {
    crm: { needs: ['contacts'], rows: (x) => { return [
      activity(x, -1, '10:15', 'call', 'alix', t('Demande de devis', 'Asks for a quote'), { duration: '4:20', summary: t('Cherche deux lampes pour un salon, budget 200 €. Rappeler avec un devis.', 'Looks for two lamps for a living room, budget 200 €. Call back with a quote.'), unhandled: true }),
      activity(x, -3, '15:40', 'email', 'camille', t('Dates de pose', 'Installation dates'), { subject: t('Dates de pose', 'Installation dates'), body: t('Bonjour, peux-tu confirmer la pose du premier étage ? Merci.', 'Hello, can you confirm the installation of the first floor? Thank you.') }),
      activity(x, -4, '09:05', 'sms', 'noa', t('Confirmation du rendez-vous', 'Appointment confirmed'), { body: t('C’est noté pour mardi, à 10 h.', 'Noted for Tuesday at 10.') }),
      activity(x, -9, '11:30', 'note', 'sacha', t('Préférences du cabinet', 'What the practice prefers'), { body: t('Bois clair, pas de métal brillant. Décision en fin de mois.', 'Light wood, no shiny metal. Decision at the end of the month.') }),
      activity(x, 1, '09:00', 'task', 'sacha', t('Envoyer la proposition du showroom', 'Send the showroom proposal'), { unhandled: true, direction: 'out' }),
    ] } },

    helpdesk: { needs: ['contacts'], rows: (x) => { const ticket = (ref, number, title, status, priority, contact, request_type, more) => ['support_ticket', ref, { title, number, status, priority, contact: '@' + contact, request_type, acting: 'person', ...more }]; return [
      ticket('t1', 9001, t('La lampe Lune ne s’allume plus', 'The Moon lamp no longer turns on'), 'new', 'high', 'charlie', 'problem', { angry: true }),
      ticket('t2', 9002, t('Changer l’adresse de livraison', 'Change the delivery address'), 'in_progress', 'normal', 'alix', 'question'),
      ticket('t3', 9003, t('Remboursement d’un plateau rayé', 'Refund of a scratched tray'), 'to_approve', 'normal', 'noa', 'refund', { acting: 'kaby', refund: 42, answer: t('Bonjour, nous sommes désolés pour ce plateau rayé. Nous proposons un remboursement de 42 €.', 'Hello, we are sorry about the scratched tray. We offer you a refund of 42 €.') }),
      ticket('t4', 9004, t('Proposer une date de pose', 'Offer an installation date'), 'waiting_customer', 'low', 'camille', 'appointment'),
      ticket('t5', 9005, t('Quelle ampoule pour le lampadaire Arc ?', 'Which bulb for the Arc lamp?'), 'solved', 'low', 'sacha', 'question', { acting: 'kaby', resolution: t('Une ampoule E27 de 8 W au plus.', 'An E27 bulb, 8 W at most.') }),
      activity(x, 0, '08:50', 'call', 'charlie', t('Lampe en panne', 'Broken lamp'), { duration: '3:12', outcome: 'ticket_opened', ticket: '@t1', agent_name: 'Kaby', summary: t('La lampe achetée le mois dernier ne s’allume plus, même avec une autre ampoule.', 'The lamp bought last month no longer turns on, even with another bulb.'), transcript: said([[2, 'customer', t('Bonjour, ma lampe ne s’allume plus.', 'Hello, my lamp no longer turns on.')], [8, 'kaby', t('Je suis désolé. As-tu essayé une autre ampoule ?', 'I am sorry. Did you try another bulb?')], [15, 'customer', t('Oui, c’est pareil. J’en ai besoin ce soir !', 'Yes, it is the same. I need it tonight!')]]) }),
      activity(x, -1, '16:20', 'email', 'alix', t('Nouvelle adresse', 'New address'), { subject: t('Nouvelle adresse', 'New address'), outcome: 'ticket_opened', ticket: '@t2', body: t('Bonjour, je déménage samedi. Peux-tu livrer à ma nouvelle adresse ?', 'Hello, I am moving on Saturday. Can you deliver to my new address?') }),
      activity(x, -2, '14:05', 'chat', 'noa', t('Plateau rayé', 'Scratched tray'), { outcome: 'ticket_opened', ticket: '@t3', agent_name: 'Kaby', transcript: said([[0, 'customer', t('Mon plateau est arrivé rayé.', 'My tray came scratched.')], [20, 'kaby', t('Merci de me l’avoir dit, je prépare une solution.', 'Thank you for telling me, I am preparing a solution.')]]) }),
      activity(x, -5, '10:30', 'call', 'sacha', t('Question sur une ampoule', 'A question about a bulb'), { duration: '1:45', outcome: 'settled', ticket: '@t5', agent_name: 'Kaby', summary: t('Réponse donnée pendant l’appel.', 'Answered during the call.') }),
    ] } },

    knowledge: { needs: [], rows: () => [
      [t('Bien commencer avec ta lampe', 'Getting started with your lamp'), 'getting_started', 'published', 'customers', t('# Première mise en route\n\n1. Pose la lampe sur une surface plane.\n2. Visse une ampoule **E27, 8 W au plus**.\n3. Touche le pied pour changer l’intensité.', '# First use\n\n1. Put the lamp on a flat surface.\n2. Screw in an **E27 bulb, 8 W at most**.\n3. Touch the base to change the light.')],
      [t('La lampe ne s’allume pas', 'The lamp does not turn on'), 'troubleshooting', 'published', 'customers', t('# À vérifier\n\n- L’ampoule est bien vissée.\n- La prise fonctionne avec un autre appareil.\n- Le câble n’est pas abîmé.', '# What to check\n\n- The bulb is screwed in.\n- The socket works with another device.\n- The cable is not damaged.')],
      [t('Entretenir le bois', 'Looking after the wood'), 'how_to', 'published', 'customers', t('Passe un chiffon sec chaque semaine, et un peu d’huile naturelle deux fois par an.', 'Use a dry cloth every week, and a little natural oil twice a year.')],
      [t('Rembourser un client', 'Refunding a customer'), 'billing', 'in_review', 'team', t('Jusqu’à 50 €, la personne qui répond décide. Au-delà, demander à la direction.', 'Up to 50 €, the person who answers decides. Above, ask the manager.')],
      [t('Retours et échanges', 'Returns and exchanges'), 'policy', 'draft', 'team', t('Brouillon : préciser le délai et qui paie le transport.', 'Draft: say how long, and who pays for the transport.')],
    ].map(([title, topic, status, audience, body]) => ['knowledge_article', null, { title, topic, status, audience, body }]) },

    notes: { needs: ['contacts'], rows: ({ day }) => { const [clients, atelier] = [t('Exemple : clients', 'Example: customers'), t('Exemple : atelier', 'Example: workshop')]; return [
      ['note', 'n1', { body: t('Réunion avec l’Hôtel du Nord', 'Meeting with the North Hotel'), kind: 'meeting', book: clients, scope: 'team', day: day(-3), contact: '@north', text: t('## Décidé\n\n- La chambre témoin est acceptée.\n- Pose du premier étage dans deux semaines.\n\n## À faire\n\n- [ ] Confirmer les dates\n- [x] Envoyer le compte rendu', '## Decided\n\n- The show room is accepted.\n- The first floor is installed in two weeks.\n\n## To do\n\n- [ ] Confirm the dates\n- [x] Send the minutes') }],
      ['note', 'n2', { body: t('Appel avec Alix Démo', 'Call with Alix Démo'), kind: 'call', book: clients, scope: 'team', day: day(-1), contact: '@alix', text: t('Cherche **deux lampes** pour un salon. Budget : 200 €.', 'Looks for **two lamps** for a living room. Budget: 200 €.') }],
      ['note', 'n3', { body: t('Une lampe d’extérieur ?', 'An outdoor lamp?'), kind: 'idea', book: atelier, scope: 'team', day: day(-8), text: t('Trois clients l’ont demandée ce mois-ci. À étudier : étanchéité et batterie.', 'Three customers asked for it this month. To look at: water and battery.') }],
      ['note', 'n4', { body: t('On garde le chêne français', 'We keep French oak'), kind: 'decision', book: atelier, scope: 'team', day: day(-15), text: t('Un peu plus cher, mais les délais sont tenus et les clients y tiennent.', 'A little more expensive, but the delays are kept and the customers care.') }],
      ['note_board', null, { title: t('Idées pour le printemps', 'Ideas for spring'), book: atelier, scope: 'team', items: JSON.stringify({ items: [['a1', 'zone', 0, 0, 640, 260, t('À explorer', 'To explore'), ''], ['a2', 'text', 30, 60, 180, 120, t('Lampe d’extérieur', 'Outdoor lamp'), 'yellow'], ['a3', 'text', 240, 60, 180, 120, t('Couleurs plus douces', 'Softer colours'), 'pink'], ['a4', 'text', 440, 60, 180, 120, t('Showroom ouvert le samedi', 'Showroom open on Saturdays'), 'green']], edges: [['a2', 'a3', '']] }) }],
    ] } },

    properties: { needs: ['contacts'], rows: ({ day }) => { const home = (ref, title, status, kind, surface, rooms, energy, price, lat, lng, more) => ['property', ref, { title, status, kind, surface, rooms, energy, price, lat, lng, address: t('Adresse d’exemple, Lyon', 'Example address, Lyon'), mandate_until: day(60), owner: t('Propriétaire d’exemple', 'Example owner'), description: t('Bien inventé pour l’exemple.', 'A made-up property, for the example.'), ...more }]; return [
      home('b1', t('Appartement lumineux, 3 pièces', 'Bright two-bedroom flat'), 'for-sale', 'apartment', 68, 3, 'c', 315000, 45.764, 4.835, { outdoor: 'balcony' }),
      home('b2', t('Maison avec jardin', 'House with a garden'), 'under-offer', 'house', 124, 5, 'd', 465000, 45.75, 4.8, { outdoor: 'garden', offer: 452000, mandate_until: day(20) }),
      home('b3', t('Loft près des quais', 'Loft by the river'), 'for-sale', 'loft', 92, 3, 'b', 428000, 45.757, 4.82, { mandate_until: day(9) }),
      home('b4', t('Studio meublé', 'Furnished studio'), 'to-let', 'studio', 24, 1, 'd', 640, 45.77, 4.84),
      home('b5', t('Villa et piscine', 'Villa with a pool'), 'mandate-draft', 'villa', 180, 6, 'c', 890000, 45.78, 4.79, { outdoor: 'pool' }),
      ['sales', null, { title: t('Visite du loft', 'Viewing of the loft'), stage: 'viewing', value: 428000, contact: '@sacha', property: '@b3', source: 'website', priority: 'high', due: day(2), summary: t('Deuxième visite, avec un artisan.', 'Second viewing, with a builder.') }],
      ['sales', null, { title: t('Offre sur la maison', 'Offer on the house'), stage: 'offer', value: 452000, contact: '@camille', property: '@b2', source: 'referral', priority: 'high', due: day(1) }],
      ['sales', null, { title: t('Première demande', 'First enquiry'), stage: 'enquiry', value: 315000, contact: '@noa', property: '@b1', source: 'portal', priority: 'normal', due: day(4) }],
      ['lettings', null, { title: t('Dossier pour le studio', 'Application for the studio'), stage: 'application', value: 640, contact: '@alix', property: '@b4', source: 'portal', priority: 'normal', due: day(3) }],
      ['lettings', null, { title: t('Visite du studio', 'Viewing of the studio'), stage: 'viewing', value: 640, contact: '@charlie', property: '@b4', source: 'phone', priority: 'low', due: day(5) }],
    ] } },

    alm: { needs: ['contacts', 'staff', 'projects'], rows: ({ day }) => { const test = (n, scenario, title, action, expected, priority) => ['test_case', 'c' + n, { title, ref: 'EX-T' + n, scenario: '@' + scenario, position: n, action, expected, priority, level: n < 3 ? 'critical' : 'journey', state: 'ready', platforms: ['web'] }]; const result = (run, n, title, verdict, more) => ['test_result', null, { title, run: '@' + run, case: '@c' + n, verdict, tester: 'Lou Exemple', played_at: day(-2), ...more }]
      const names = [t('Ajouter un produit au panier', 'Add a product to the basket'), t('Payer par carte', 'Pay by card'), t('Recevoir le mail de confirmation', 'Get the confirmation mail'), t('Chercher « lampe »', 'Search for « lamp »'), t('Filtrer par couleur', 'Filter by colour')]
      return [
        ['alm_version', 'v1', { title: t('Exemple 1.0', 'Example 1.0'), project: '@site', status: 'released', due_date: day(-20), released_on: day(-19) }],
        ['alm_version', 'v2', { title: t('Exemple 1.1', 'Example 1.1'), project: '@site', status: 'preparing', due_date: day(12) }],
        ['milestone', 'm1', { title: t('Catalogue prêt à montrer', 'Catalogue ready to show'), project: '@site', due_date: day(10), version: '@v2', status: 'open', conditions: t('Aucun bug bloquant, tous les parcours passés.', 'No blocking bug, every journey passed.') }],
        ['test_scenario', 's1', { title: t('Commander un produit', 'Order a product'), project: '@site' }],
        ['test_scenario', 's2', { title: t('Trouver un produit', 'Find a product'), project: '@site' }],
        test(1, 's1', names[0], t('Ouvrir une fiche et cliquer sur « Ajouter ».', 'Open a page and click « Add ».'), t('Le panier affiche 1.', 'The basket shows 1.'), 'p1'),
        test(2, 's1', names[1], t('Payer avec une carte de test.', 'Pay with a test card.'), t('La page de remerciement s’ouvre.', 'The thank-you page opens.'), 'p1'),
        test(3, 's1', names[2], t('Ouvrir la boîte mail.', 'Open the mailbox.'), t('Le mail arrive en moins d’une minute.', 'The mail comes in less than a minute.'), 'p2'),
        test(4, 's2', names[3], t('Écrire « lampe » dans la recherche.', 'Type « lamp » in the search.'), t('Les deux lampes sont trouvées.', 'Both lamps are found.'), 'p2'),
        test(5, 's2', names[4], t('Choisir « Noyer ».', 'Choose « Walnut ».'), t('Seuls les produits en noyer restent.', 'Only the walnut products are left.'), 'p3'),
        ['test_plan', 'pl', { title: t('Avant chaque version', 'Before each version'), project: '@site', scenarios: ['@s1', '@s2'], milestone: '@m1' }],
        ['test_run', 'r1', { title: t('Recette 1.0', 'Test run 1.0'), project: '@site', version: '@v1', plans: ['@pl'], platform: 'web', status: 'done', started_on: day(-21), ended_on: day(-20) }],
        ['test_run', 'r2', { title: t('Recette 1.1', 'Test run 1.1'), project: '@site', version: '@v2', plans: ['@pl'], platform: 'web', status: 'running', started_on: day(-2) }],
        ['bug', 'b1', { title: t('Le mail de confirmation n’arrive pas', 'The confirmation mail does not come'), ref: 'EX-B1', project: '@site', status: 'open', severity: 'p1', nature: 'technical', seen_in: '@v2', found_in: '@r2', cases: ['@c3'], summary: t('Aucun mail après une commande.', 'No mail after an order.') }],
        ['bug', 'b2', { title: t('Bouton « Payer » caché sur petit écran', '« Pay » button hidden on a small screen'), ref: 'EX-B2', project: '@site', status: 'to_verify', severity: 'p2', nature: 'ux', seen_in: '@v2', found_in: '@r2', cases: ['@c2'], fix: t('Le bouton reste en bas de l’écran.', 'The button stays at the bottom of the screen.') }],
        ['bug', 'b3', { title: t('Accent oublié sur la page d’accueil', 'Accent missing on the home page'), ref: 'EX-B3', project: '@site', status: 'released', severity: 'p4', nature: 'product', seen_in: '@v1', found_in: '@r1' }],
        ...names.map((n, i) => result('r1', i + 1, n, 'passed', { played_at: day(-20) })),
        result('r2', 1, names[0], 'passed'), result('r2', 2, names[1], 'passed'), result('r2', 3, names[2], 'failed', { bugs: ['@b1'], evidence: t('Attendu dix minutes, rien reçu.', 'Waited ten minutes, nothing came.') }), result('r2', 4, names[3], 'not_run', { played_at: null, tester: null }), result('r2', 5, names[4], 'not_run', { played_at: null, tester: null }),
        ['fix_campaign', 'f1', { title: t('Corrections de la 1.1', 'Fixes of 1.1'), project: '@site', version: '@v2', status: 'in_progress' }],
        ['improvement', null, { title: t('Garder le panier d’une visite à l’autre', 'Keep the basket between visits'), ref: 'EX-A1', project: '@site', benefit: t('Moins de commandes abandonnées.', 'Fewer orders left behind.'), effort: 'm', risk: 'low', status: 'proposed' }],
        ['case_proposal', null, { title: t('Tester un code promo', 'Test a discount code'), ref: 'EX-P1', kind: 'add', proposed: t('Saisir un code expiré et lire le message.', 'Type an expired code and read the message.'), rationale: t('Jamais testé.', 'Never tested.'), status: 'proposed' }],
      ] } },

    creative: { needs: ['contacts', 'staff', 'projects'], rows: ({ day }) => [
      ['campaign', 'spring', { title: t('Collection de printemps', 'Spring collection'), status: 'running', starts_on: day(-10), ends_on: day(40), goal: t('Faire connaître la lampe Lune.', 'Make the Moon lamp known.') }],
      ['creation', null, { title: t('Vidéo : une lampe naît à l’atelier', 'Video: a lamp is born in the workshop'), project: '@site', kind: 'video', status: 'to_approve', campaign: '@spring', due_date: day(3), channel: 'instagram', brief: t('30 secondes, gestes de l’atelier, lumière chaude.', '30 seconds, hands at work, warm light.'), text: t('Du chêne, du papier, et un peu de patience.', 'Oak, paper, and a little patience.') }],
      ['creation', null, { title: t('Photo d’ambiance, salon', 'Mood picture, living room'), project: '@site', kind: 'image', status: 'in_progress', campaign: '@spring', due_date: day(6), channel: 'website', brief: t('La lampe Lune le soir, près d’un livre.', 'The Moon lamp in the evening, near a book.') }],
      ['creation', null, { title: t('Annonce du showroom', 'Showroom announcement'), project: '@site', kind: 'post', status: 'idea', campaign: '@spring', due_date: day(15), channel: 'instagram' }],
      ['creation', null, { title: t('Étiquette de la bougie', 'Candle label'), project: '@site', kind: 'image', status: 'approved', due_date: day(-4), channel: 'print' }],
      ['creation', null, { title: t('Jingle du podcast', 'Podcast jingle'), project: '@site', kind: 'audio', status: 'changes_requested', due_date: day(1), channel: 'website', brief: t('Plus court, moins de percussions.', 'Shorter, less percussion.') }],
    ] },
  }
}
