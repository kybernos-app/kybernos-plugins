// Sample data of the work of a team: people, projects, time, time off, pay, contracts, recruiting, fleet, resources, courses, discussions, calls (../sample-data.mjs).

export const team = (lang) => {
  const t = (fr, en) => (lang === 'fr' ? fr : en)
  const PEOPLE = ['staff']
  const PROJECTS = ['contacts', 'staff', 'projects']
  /** The last days worked, the newest first: no hours on a Sunday. */
  const worked = (day, n) => { const out = []; for (let i = 1; out.length < n; i++) if (![0, 6].includes(new Date(day(-i) + 'T12:00:00Z').getUTCDay())) out.push(day(-i)); return out }
  const monthOf = (d) => d.slice(0, 7)
  const off = (staff, name, kind, status, from, until, days, more) => ['time_off', null, { title: name, staff: '@' + staff, kind, status, date: from, until, period: 'day', days, notes: t('Absence d’exemple.', 'A sample absence.'), ...more }]

  return {
    people: { needs: PEOPLE, rows: ({ day }) => [
      off('kim', 'Kim Essai', 'cp', 'asked', day(16), day(20), 5),
      off('andrea', 'Andréa Démo', 'cp', 'ok', day(0), day(1), 2),
      off('morgan', 'Morgan Modèle', 'rtt', 'ok', day(8), day(8), 1),
    ] },

    leave: { needs: PEOPLE, rows: ({ day }) => [
      ...[['lou', 'Lou Exemple', 25], ['morgan', 'Morgan Modèle', 18.5], ['andrea', 'Andréa Démo', 12], ['kim', 'Kim Essai', 9]].flatMap(([ref, name, n]) => [
        ['leave_move', null, { title: t('Report de l’an dernier, ', 'Carried from last year, ') + name, staff: '@' + ref, kind: 'cp', nature: 'carried', days: n, date: day(-90) }],
        ['leave_move', null, { title: t('Acquis ce mois-ci, ', 'Earned this month, ') + name, staff: '@' + ref, kind: 'cp', nature: 'earned', days: 2.08, date: day(-15) }],
      ]),
      ['leave_move', null, { title: t('RTT de l’année, Morgan Modèle', 'Rest days of the year, Morgan Modèle'), staff: '@morgan', kind: 'rtt', nature: 'earned', days: 6, date: day(-60) }],
      ['time_off', 'lou1', { title: 'Lou Exemple', staff: '@lou', kind: 'cp', status: 'ok', date: day(30), until: day(34), period: 'day', days: 5, answer: t('Bonnes vacances !', 'Enjoy your holidays!') }],
      ['leave_move', null, { title: 'Lou Exemple', staff: '@lou', kind: 'cp', nature: 'taken', days: -5, date: day(30), time_off: '@lou1' }],
      off('morgan', 'Morgan Modèle', 'cp', 'asked', day(21), day(25), 5),
      off('kim', 'Kim Essai', 'family', 'asked', day(5), day(5), 1),
      off('andrea', 'Andréa Démo', 'sick', 'ok', day(-11), day(-10), 2),
    ] },

    payroll: { needs: PEOPLE, rows: ({ today, fr }) => {
      const month = monthOf(today), said = new Date(today + 'T12:00:00Z').toLocaleDateString(fr ? 'fr-FR' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
      const item = (staff, title, kind, quantity, unit, amount, status = 'ready') => ['pay_item', null, { title, staff: '@' + staff, run: '@run', kind, quantity, unit, amount, status, origin: 'typed' }]
      return [
        ['pay_run', 'run', { title: said[0].toUpperCase() + said.slice(1) + t(' (exemple)', ' (sample)'), month, status: 'open', version: 1 }],
        item('morgan', t('Heures supplémentaires 25 %', 'Overtime 25%'), 'ot25', 6, 'hours'), item('morgan', t('Prime d’atelier', 'Workshop bonus'), 'bonus', null, null, 150),
        item('kim', t('Paniers repas', 'Meals'), 'meal', 12, 'pieces'), item('kim', t('Remboursement de péage', 'Toll refund'), 'refund', null, null, 38.4), item('andrea', t('Arrêt maladie', 'Sick leave'), 'sick', 2, 'days'),
        item('andrea', t('Prime à vérifier', 'Bonus to check'), 'bonus', null, null, 900, 'check'), item('lou', t('Congés payés', 'Paid holidays'), 'cp', 1, 'days'),
      ]
    } },

    'project-work': { needs: PROJECTS, rows: ({ day }) => [
      ['project', 'cloture', { title: t('Lampes du Café Brume', 'Lamps of the Mist Café'), customer: '@brume', status: 'done', start_date: day(-80), end_date: day(-35), budget: 2300, currency: 'EUR', progress: 100, health: 'on_track', owner: '@kim' }],
      ['project_task', null, { title: t('Poser les huit lampes', 'Install the eight lamps'), project: '@cloture', status: 'done', staff: '@kim', start: day(-40), due_date: day(-38), hours: 12 }],
      ['project_task', 'sub', { title: t('Contrôler les câbles des 48 lampes', 'Check the cables of the 48 lamps'), project: '@hotel', parent: '@lampes', status: 'todo', staff: '@morgan', start: day(2), due_date: day(6), hours: 6 }],
      ['project_task', null, { title: t('Emballer les lampes', 'Pack the lamps'), project: '@hotel', parent: '@lampes', status: 'todo', staff: '@kim', start: day(6), due_date: day(8), hours: 5 }],
    ] },

    time: { needs: PROJECTS, rows: ({ day }) => worked(day, 6).flatMap((date, i) => [
      ['time_entry', null, { title: t('Fabrication des lampes', 'Making the lamps'), staff: '@morgan', date, hours: i % 3 === 0 ? 7.5 : 6, project: '@hotel', task: '@lampes', billable: true, status: i > 3 ? 'ok' : i > 1 ? 'sent' : 'draft' }],
      ['time_entry', null, { title: t('Photos de la collection', 'Pictures of the collection'), staff: '@andrea', date, hours: i % 2 ? 3.5 : 2, project: '@site', task: '@photos', billable: false, status: i > 3 ? 'ok' : 'draft' }],
      ...(i % 2 ? [] : [['time_entry', null, { title: t('Suivi du chantier', 'Following the site'), staff: '@lou', date, hours: 1.5, project: '@hotel', billable: true, status: i > 3 ? 'ok' : 'sent' }]]),
    ]) },

    contracts: { needs: ['contacts', 'staff'], rows: ({ day }) => {
      const text = (what) => t(`# ${what}\n\nTexte d’exemple, sans valeur juridique.\n\n## Objet\n\nLes parties conviennent des conditions ci-dessous.\n\n## Durée\n\nUn an, renouvelable.`, `# ${what}\n\nSample text, with no legal value.\n\n## Purpose\n\nThe parties agree on the terms below.\n\n## Length\n\nOne year, renewable.`)
      const contract = (title, party, contact, kind, status, more) => ['contract', null, { title, party, contact, kind, status, owner: '@lou', body: text(title), ...more }]
      return [
        contract(t('Entretien annuel des lampes', 'Yearly care of the lamps'), t('Hôtel du Nord', 'North Hotel'), '@north', 'client', 'active', { start: day(-200), end: day(165), notice: 60, renew: 'auto', renew_months: 12, act_by: day(105), amount: 150, signed_on: day(-205) }),
        contract(t('Fourniture de chêne', 'Supply of oak'), t('Scierie du Chêne', 'Oak Mill'), '@oakmill', 'supplier', 'active', { start: day(-340), end: day(40), notice: 30, renew: 'auto', renew_months: 12, act_by: day(10), amount: 800, signed_on: day(-345) }),
        contract(t('Aménagement du showroom', 'Showroom fitting'), t('Cabinet Verdi', 'Verdi Practice'), '@verdi', 'client', 'tosign', { start: day(30), end: day(120), renew: 'stop', amount: 430 }),
        contract(t('Bail de l’atelier', 'Lease of the workshop'), t('Propriétaire d’exemple', 'Example owner'), undefined, 'lease', 'ending', { start: day(-1000), end: day(75), notice: 90, renew: 'stop', amount: 1200 }),
        contract(t('Assurance des véhicules', 'Vehicle insurance'), t('Assurance d’exemple', 'Example insurance'), undefined, 'insurance', 'draft', { amount: 103, renew: 'auto', end: day(365) }),
      ]
    } },

    recruiting: { needs: PEOPLE, rows: ({ day }) => {
      const person = (job, title, status, source, n, more) => ['candidate', null, { title, job: '@' + job, status, source, date: day(n), keep_until: day(n + 730), email: 'candidature@example.com', phone: '06 39 98 55 ' + (10 - n), ...more }]
      return [
        ['job', 'menuisier', { title: t('Menuiserie, atelier de Lyon', 'Woodwork, Lyon workshop'), status: 'open', place: 'Lyon', terms: t('CDI, 35 h', 'Permanent, 35 h'), pay: t('2 100 à 2 500 € brut par mois', '2,100 to 2,500 € gross per month'), owner: '@morgan', ad: t('Tu fabriques nos lampes et nos bancs, du plan à la finition.', 'You make our lamps and our benches, from the plan to the finish.'), criteria: t('Deux ans de pratique\nTravail soigné\nÀ l’aise en équipe', 'Two years of practice\nCareful work\nHappy in a team') }],
        ['job', 'conseil', { title: t('Conseil client, le samedi', 'Customer advice, on Saturdays'), status: 'draft', place: 'Lyon', terms: t('Temps partiel', 'Part time'), owner: '@andrea', ad: t('Tu accueilles et conseilles nos clients.', 'You welcome and advise our customers.') }],
        person('menuisier', 'Dominique Fictif', 'new', t('Site web', 'Website'), -1, { summary: t('Cinq ans dans un atelier de meubles.', 'Five years in a furniture workshop.') }),
        person('menuisier', 'Claude Imaginaire', 'invited', t('Annonce', 'Advert'), -4, { ask: t('De quelle pièce es-tu le plus fier ?', 'Which piece are you proud of?') }),
        person('menuisier', 'Maxime Inventé', 'met', t('Recommandation', 'Referral'), -8, { summary: t('Très bon essai à l’atelier.', 'A very good trial in the workshop.'), review: t('Travail soigné : oui. Deux ans de pratique : oui.', 'Careful work: yes. Two years of practice: yes.') }),
        person('menuisier', 'Eden Fictif', 'no', t('Annonce', 'Advert'), -9),
      ]
    } },

    fleet: { needs: PEOPLE, rows: ({ day, at }) => {
      const event = (vehicle, title, kind, status, more) => ['vehicle_event', null, { title, vehicle: '@' + vehicle, kind, status, ...more }]
      return [
        ['vehicle', 'van', { title: t('Fourgon de livraison', 'Delivery van'), plate: 'EX-001-EX', kind: 'van', status: 'on', driver: '@kim', km: 68420, first: day(-1400), cost: 420 }],
        ['vehicle', 'car', { title: t('Voiture de l’équipe', 'Team car'), plate: 'EX-002-EX', kind: 'car', status: 'on', driver: '@lou', km: 21300, first: day(-500), cost: 310 }],
        ['vehicle', 'moto', { title: t('Vélo cargo motorisé', 'Motor cargo bike'), plate: 'EX-003-EX', kind: 'moto', status: 'stopped', km: 5200, first: day(-900), cost: 60 }],
        ['vehicle_driver', null, { title: 'Andréa Démo', vehicle: '@van', staff: '@andrea', from: at(-200, '08:00'), until: at(-60, '18:00') }],
        ['vehicle_driver', null, { title: 'Kim Essai', vehicle: '@van', staff: '@kim', from: at(-60, '18:00') }],
        ['vehicle_driver', null, { title: 'Lou Exemple', vehicle: '@car', staff: '@lou', from: at(-300, '08:00') }],
        event('van', t('Contrôle technique', 'Roadworthiness test'), 'ct', 'booked', { due_date: day(18), date: day(12), time: '09:30', cost: 82 }),
        event('van', t('Vidange', 'Oil change'), 'service', 'done', { date: day(-45), cost: 164 }),
        event('car', t('Assurance à renouveler', 'Insurance to renew'), 'insurance', 'todo', { due_date: day(-2), cost: 640 }),
        event('moto', t('Changer la batterie', 'Change the battery'), 'repair', 'todo', { due_date: day(7), cost: 290 }),
        event('van', t('Stationnement', 'Parking'), 'fine', 'todo', { due_date: day(20), date: day(-9), time: '15:10', staff: '@kim', cost: 35 }),
      ]
    } },

    resources: { needs: [], rows: ({ day }) => {
      const seen = (resource, title, kind, n, time, more) => ['resource_event', null, { title, resource: '@' + resource, kind, date: day(n), time, ...more }]
      return [
        ['resource', 'cam', { title: t('Caméra de l’entrepôt', 'Warehouse camera'), family: 'device', kind: 'camera', status: 'on', place: t('Entrepôt', 'Warehouse'), leave: 'look', seen: day(0) }],
        ['resource', 'temp', { title: t('Sonde de température, atelier', 'Temperature sensor, workshop'), family: 'device', kind: 'sensor', status: 'on', place: t('Atelier', 'Workshop'), leave: 'look', seen: day(0) }],
        ['resource', 'print', { title: t('Imprimante d’étiquettes', 'Label printer'), family: 'device', kind: 'printer', status: 'lost', place: t('Expédition', 'Shipping'), leave: 'free', seen: day(-3) }],
        ['resource', 'gpu', { title: t('Carte graphique louée', 'Rented graphics card'), family: 'compute', kind: 'gpu', status: 'off', place: t('Centre de données', 'Data centre'), leave: 'ask', cost: 0.8, order: t('Seulement pour les images du catalogue.', 'Only for the pictures of the catalogue.'), seen: day(-1) }],
        seen('temp', t('26 °C, plus que la limite', '26 °C, above the limit'), 'alert', -1, '14:20'), seen('cam', t('Livraison reçue', 'Delivery received'), 'seen', 0, '08:40'), seen('gpu', t('Images du catalogue', 'Pictures of the catalogue'), 'use', -1, '10:00', { hours: 3, cost: 2.4 }), seen('print', t('Ne répond plus', 'Does not answer'), 'alert', -3, '17:05'),
      ]
    } },

    courses: { needs: ['contacts', 'staff'], rows: ({ day }) => {
      const names = { lou: 'Lou Exemple', morgan: 'Morgan Modèle', andrea: 'Andréa Démo', kim: 'Kim Essai' }
      const follow = (course, staff, status, more) => ['enrolment', null, { title: names[staff], course: '@' + course, staff: '@' + staff, status, ...more }]
      return [
        ['course', 'secu', { title: t('Sécurité à l’atelier', 'Safety in the workshop'), status: 'live', audience: 'team', must: true, pass: 80, valid: 12, about: t('Les gestes à connaître avant d’utiliser les machines.', 'What to know before using the machines.') }],
        ['course', 'accueil', { title: t('Bien accueillir un client', 'Welcoming a customer'), status: 'draft', audience: 'team', pass: 70, about: t('Écouter, conseiller, rassurer.', 'Listen, advise, reassure.') }],
        ['lesson', null, { title: t('Avant de commencer', 'Before you start'), course: '@secu', order: 1, minutes: 4, body: t('Attachez vos cheveux, retirez vos bijoux, mettez vos lunettes.', 'Tie your hair, take off your jewellery, put on your glasses.') }],
        ['lesson', null, { title: t('La scie, pas à pas', 'The saw, step by step'), course: '@secu', order: 2, minutes: 8, body: t('Garde les mains à plus de dix centimètres de la lame. Coupe le courant avant tout réglage.', 'Keep your hands more than ten centimetres from the blade. Turn the power off before any setting.') }],
        ['lesson', null, { title: t('Les trois premières minutes', 'The first three minutes'), course: '@accueil', order: 1, minutes: 5, body: t('Un bonjour, une question ouverte, puis écouter.', 'Say hello, ask an open question, listen.') }],
        ['quiz_question', null, { title: t('Que faire avant de régler la scie ?', 'What do you do before setting the saw?'), course: '@secu', order: 1, choices: t('Couper le courant\nRetirer ses lunettes\nRien', 'Turn the power off\nTake off your glasses\nNothing'), answer: t('Couper le courant', 'Turn the power off'), why: t('La lame peut repartir toute seule.', 'The blade can start again by itself.') }],
        ['quiz_question', null, { title: t('À quelle distance garder les mains ?', 'How far do you keep your hands?'), course: '@secu', order: 2, choices: t('Deux centimètres\nDix centimètres au moins', 'Two centimetres\nTen centimetres at least'), answer: t('Dix centimètres au moins', 'Ten centimetres at least') }],
        follow('secu', 'morgan', 'passed', { progress: 100, score: 100, passed_on: day(-40), expires: day(325) }), follow('secu', 'kim', 'doing', { progress: 50, due_date: day(6) }), follow('secu', 'andrea', 'invited', { progress: 0, due_date: day(-1) }), follow('secu', 'lou', 'failed', { progress: 100, score: 50 }),
      ]
    } },

    discussions: { needs: PROJECTS, rows: ({ day }) => [
      ['channel', 'gen', { title: t('Exemple : général', 'Example: general'), status: 'open', answers: 'called', about: t('Les nouvelles de l’équipe.', 'News of the team.') }],
      ['channel', 'hot', { title: t('Exemple : Hôtel du Nord', 'Example: North Hotel'), status: 'open', answers: 'called', project: '@hotel', about: t('Tout ce qui concerne le chantier.', 'Everything about the site.') }],
      ['channel', 'old', { title: t('Exemple : ancien salon', 'Example: last year’s fair'), status: 'archived', answers: 'called' }],
      ['decision', null, { title: t('On pose étage par étage', 'We install floor by floor'), channel: '@hot', who: 'Lou Exemple', date: day(-6), why: t('L’hôtel reste ouvert pendant les travaux.', 'The hotel stays open during the work.') }],
      ['decision', null, { title: t('Réunion d’équipe le lundi à 9 h', 'Team meeting on Mondays at 9'), channel: '@gen', who: 'Lou Exemple', date: day(-20) }],
    ] },

    calls: { needs: ['contacts'], rows: ({ day }) => {
      const call = (title, guest, contact, kind, status, n, time, goal, more) => ['meeting', null, { title, guest, contact: '@' + contact, email: contact + '@example.com', kind, status, channel: 'video', date: day(n), time, minutes: 20, goal, ...more }]
      return [
        call(t('Négocier le prix du chêne', 'Negotiate the price of oak'), t('Scierie du Chêne', 'Oak Mill'), 'oakmill', 'supplier', 'planned', 2, '10:30', t('Obtenir 5 % de remise au-delà de 100 planches.', 'Get 5% off above 100 boards.'), { email: 'contact@oakmill.example.com', points: t('Nos volumes de l’an dernier\nLe délai de livraison', 'Our volumes of last year\nThe delivery time'), limits: t('Ne rien signer. Ne pas annoncer notre budget.', 'Sign nothing. Do not tell our budget.') }),
        call(t('Comprendre le besoin', 'Understand the need'), 'Alix Démo', 'alix', 'lead', 'planned', 1, '16:00', t('Savoir combien de pièces sont à éclairer.', 'Know how many rooms are to be lit.'), { channel: 'audio' }),
        call(t('Point sur le chantier', 'Review of the site'), 'Camille Exemple', 'camille', 'client', 'done', -5, '09:00', t('Valider les dates de pose.', 'Agree on the installation dates.'), { result: 'yes', report: t('Les dates du premier étage sont acceptées. Camille attend la confirmation écrite.', 'The dates of the first floor are accepted. Camille waits for a written confirmation.'), found: t('Date : dans deux semaines', 'Date: in two weeks') }),
        call(t('Relancer la proposition', 'Follow up on the proposal'), 'Sacha Modèle', 'sacha', 'lead', 'missed', -2, '11:00', t('Savoir si le devis convient.', 'Know whether the quote suits.')),
        call(t('Préparer la visite du showroom', 'Prepare the showroom visit'), 'Noa Essai', 'noa', 'client', 'draft', 8, '14:00', t('Choisir trois modèles à montrer.', 'Choose three models to show.')),
      ]
    } },
  }
}
