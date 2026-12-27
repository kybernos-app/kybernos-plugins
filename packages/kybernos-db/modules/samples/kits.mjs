// Sample data shared by several modules: the people and the companies, the products, the team, the projects, the workshop, the money (../sample-data.mjs says how the rows are written).
// Everything is made up: the addresses end in example.com, and the phone numbers come from the ranges the French regulator keeps for fiction (01 99 00, 06 39 98).

export const kits = (lang) => {
  const t = (fr, en) => (lang === 'fr' ? fr : en)
  const contacts = ({ day }) => {
    const company = (ref, name, type, city, sector, more) => ['contact', ref, { name, kind: 'company', type, city, sector, email: 'contact@' + ref + '.example.com', phone: '01 99 00 10 ' + String(10 + name.length), country: 'fr', pay_within: 'd30', crm_stage: type === 'customer' ? 'customer' : undefined, ...more }]
    const person = (ref, name, type, city, more) => ['contact', ref, { name, kind: 'person', type, city, email: ref + '@example.com', phone: '06 39 98 ' + String(10 + ref.length) + ' ' + String(20 + name.length), country: 'fr', address: '12 rue des Essais\n69001 ' + city, ...more }]
    return [
      company('north', t('Hôtel du Nord', 'North Hotel'), 'customer', 'Lille', t('Hôtellerie', 'Hotels'), { address: '4 place du Marché\n59000 Lille', deal_value: 8400, company_size: '20-50', website: 'https://north.example.com', last_touch: day(-3) }),
      company('verdi', t('Cabinet Verdi', 'Verdi Practice'), 'customer', 'Lyon', t('Architecture', 'Architecture'), { address: '18 quai des Lilas\n69002 Lyon', deal_value: 12600, company_size: '10-20', website: 'https://verdi.example.com', last_touch: day(-9) }),
      company('brume', t('Café Brume', 'Mist Café'), 'customer', 'Nantes', t('Restauration', 'Restaurants'), { address: '7 rue du Port\n44000 Nantes', deal_value: 2300, company_size: '1-10', crm_stage: 'proposal', last_touch: day(-1) }),
      company('oakmill', t('Scierie du Chêne', 'Oak Mill'), 'supplier', 'Épinal', t('Bois', 'Wood'), { address: '1 route de la Forêt\n88000 Épinal', lead: 7, minimum: 150, terms: 'd30' }),
      company('volta', t('Volta Composants', 'Volta Components'), 'supplier', 'Grenoble', t('Électricité', 'Electrical parts'), { address: '22 rue des Ateliers\n38000 Grenoble', lead: 4, minimum: 80, terms: 'd45' }),
      person('camille', 'Camille Exemple', 'customer', 'Lyon', { company: '@north', job_title: t('Direction', 'Manager'), crm_stage: 'customer', deal_value: 3200, budget: 320000, tags: ['vip'], last_touch: day(-3) }),
      person('sacha', 'Sacha Modèle', 'customer', 'Lyon', { company: '@verdi', job_title: t('Architecte', 'Architect'), crm_stage: 'proposal', deal_value: 5400, budget: 450000, needs_action: true, last_touch: day(-9) }),
      person('alix', 'Alix Démo', 'customer', 'Paris', { crm_stage: 'lead', budget: 1200, crm_origin: t('Formulaire du site', 'Website form'), needs_action: true, last_touch: day(-1) }),
      person('noa', 'Noa Essai', 'customer', 'Nantes', { company: '@brume', job_title: t('Gérance', 'Owner'), crm_stage: 'qualified', deal_value: 900, budget: 260000, last_touch: day(-6) }),
      person('charlie', 'Charlie Test', 'customer', 'Bordeaux', { crm_stage: 'customer', deal_value: 640, budget: 980, last_touch: day(-20) }),
    ]
  }

  const products = ({ day, find }) => {
    const place = find('warehouse', (v) => v.main === true) ?? find('warehouse', (v) => v.kind === 'store')
    const rows = []
    const goods = (ref, sku, title, price, cost, stock, more = {}, variants = [['Standard', undefined, stock]]) => {
      rows.push(['product', ref, { title, status: 'live', product_type: 'goods', sku, price, cost, vat: 20, reorder_at: 5, unit: 'u', track: 'none', usage: 'sold', online: true, ...more }])
      variants.forEach(([name, code, quantity], i) => {
        const at = ref + '-' + i
        rows.push(['product_variant', at, { title: name, product: '@' + ref, sku: code, reorder_at: i === 0 ? undefined : 5 }])
        if (quantity !== 0) rows.push(['stock_move', null, { reason: t('Stock de départ', 'Opening stock'), kind: 'opening', quantity, product: '@' + ref, variant: '@' + at, warehouse: place, cost, date: day(-60) }])
      })
    }
    goods('lune', 'EX-LUN', t('Lampe Lune', 'Moon lamp'), 89, 34, 0, { description: t('Lampe de table en chêne, abat-jour en papier. Lumière douce, trois intensités.', 'Table lamp in oak with a paper shade. Soft light, three levels.'), tags: ['new'], reorder_at: 8 }, [[t('Chêne clair', 'Light oak'), 'EX-LUN-C', 24], [t('Noyer', 'Walnut'), 'EX-LUN-N', 6]])
    goods('arc', 'EX-ARC', t('Lampadaire Arc', 'Arc floor lamp'), 249, 112, 9, { description: t('Lampadaire courbé, pied en acier, 1,80 m.', 'Curved floor lamp, steel base, 1.80 m.') })
    goods('banc', 'EX-BAN', t('Banc Rive', 'Shore bench'), 320, 148, 3, { description: t('Banc en chêne massif pour deux personnes.', 'Solid oak bench for two.'), reorder_at: 4 })
    goods('bougie', 'EX-BOU', t('Bougie Forêt', 'Forest candle'), 18, 5.5, 60, { description: t('Cire végétale, 40 heures.', 'Plant wax, 40 hours.'), track: 'lot', tags: ['seasonal'], reorder_at: 20 })
    goods('plateau', 'EX-PLA', t('Plateau Galet', 'Pebble tray'), 42, 16, 0, { description: t('Plateau rond en hêtre, en rupture.', 'Round beech tray, out of stock.') })
    goods('planche', 'EX-PLN', t('Planche de chêne', 'Oak board'), 0, 12, 80, { usage: 'raw', online: false, reorder_at: 30 })
    goods('douille', 'EX-DOU', t('Douille et câble', 'Socket and cable'), 0, 6.5, 45, { usage: 'part', online: false, reorder_at: 25 })
    rows.push(['product', 'pose', { title: t('Pose à domicile', 'Installation at home'), status: 'live', product_type: 'service', sku: 'EX-POS', price: 60, vat: 20, unit: 'h', usage: 'sold', description: t('Un technicien installe et règle les lampes.', 'A technician installs and sets your lamps.') }])
    rows.push(['product_variant', 'pose-0', { title: 'Standard', product: '@pose' }])
    return rows
  }

  const staff = ({ day }) => [
    ['Lou Exemple', 'lou', t('Direction', 'Manager'), 900, 'EX-001'], ['Morgan Modèle', 'morgan', t('Atelier', 'Workshop'), 720, 'EX-002'], ['Andréa Démo', 'andrea', t('Conseil client', 'Customer advice'), 400, 'EX-003'],
    ['Kim Essai', 'kim', t('Pose et livraison', 'Installation and delivery'), 210, 'EX-004'],
  ].map(([title, ref, role, since, payref], i) => ['staff', ref, {
    title, role, status: 'active', email: ref + '@example.com', phone: '06 39 98 40 ' + (10 + i), since: day(-since), payref, week_base: 35, leave_count: 'open', leave_month: 2.08,
    hours: i === 2 ? 'tue-sat 10:00-13:00, 14:00-18:00' : 'mon-fri 09:00-12:30, 13:30-17:00', bio: t('Personne d’exemple, inventée.', 'A made-up person, for the example.'),
  }])

  const projects = ({ day }) => {
    const task = (ref, project, title, status, staff, start, due, hours, more) => ['project_task', ref, { title, project: '@' + project, status, staff: '@' + staff, start: day(start), due_date: day(due), hours, ...more }]
    return [
      ['project', 'hotel', { title: t('Éclairage de l’Hôtel du Nord', 'Lighting of the North Hotel'), customer: '@north', status: 'in_progress', start_date: day(-30), end_date: day(25), budget: 8400, currency: 'EUR', progress: 45, health: 'at_risk', owner: '@lou', goal: t('Équiper 24 chambres et le hall avant l’ouverture de la saison.', 'Equip 24 rooms and the lobby before the season opens.'), code_source: 'external' }],
      ['project', 'site', { title: t('Nouveau catalogue en ligne', 'New online catalogue'), status: 'in_progress', start_date: day(-12), end_date: day(40), budget: 3000, currency: 'EUR', progress: 20, health: 'on_track', owner: '@andrea', goal: t('Présenter toute la collection avec des photos prêtes à partager.', 'Show the whole collection with pictures ready to share.') }],
      ['project', 'showroom', { title: t('Showroom de printemps', 'Spring showroom'), customer: '@verdi', status: 'planned', start_date: day(30), end_date: day(75), budget: 5200, currency: 'EUR', progress: 0, health: 'on_track', owner: '@lou' }],
      task('plans', 'hotel', t('Valider les plans d’éclairage', 'Approve the lighting plans'), 'done', 'lou', -28, -20, 8),
      task('proto', 'hotel', t('Fabriquer la chambre témoin', 'Build the show room'), 'done', 'morgan', -18, -8, 21),
      task('lampes', 'hotel', t('Fabriquer les 48 lampes', 'Make the 48 lamps'), 'in_progress', 'morgan', -7, 8, 60, { done_when: t('48 lampes contrôlées et emballées.', '48 lamps checked and packed.') }),
      task('pose1', 'hotel', t('Poser le premier étage', 'Install the first floor'), 'todo', 'kim', 9, 14, 24),
      task('retard', 'hotel', t('Commander les variateurs', 'Order the dimmers'), 'todo', 'andrea', -6, -2, 2),
      task('photos', 'site', t('Photographier la collection', 'Photograph the collection'), 'in_progress', 'andrea', -5, 4, 14),
      task('textes', 'site', t('Écrire les fiches produits', 'Write the product pages'), 'todo', 'andrea', 5, 12, 10, { kaby: true, done_when: t('Une description courte par produit, relue.', 'A short description per product, read again.') }),
      task('plan', 'showroom', t('Dessiner le parcours de visite', 'Draw the path of the visit'), 'todo', 'lou', 30, 38, 6),
    ]
  }

  const workshop = () => [
    ['work_center', 'coupe', { title: t('Découpe', 'Cutting'), rate: 38, hours: 7, opens: '08:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'], x: 15, y: 25 }],
    ['work_center', 'montage', { title: t('Montage', 'Assembly'), rate: 32, hours: 7, opens: '08:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'], x: 50, y: 25 }],
    ['work_center', 'finition', { title: t('Finition et contrôle', 'Finishing and checking'), rate: 30, hours: 6, opens: '09:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'], x: 80, y: 60 }],
  ]

  const money = ({ day }) => [
    ['payment', 'p-north', { title: t('Virement Hôtel du Nord', 'Transfer from North Hotel'), direction: 'in', contact: '@north', date: day(-12), amount: 1068, method: 'transfer', status: 'cleared', ref: 'EX-VIR-1' }],
    ['payment', 'p-verdi', { title: t('Acompte Cabinet Verdi', 'Advance from Verdi Practice'), direction: 'in', contact: '@verdi', date: day(-6), amount: 1000, method: 'transfer', status: 'cleared', ref: 'EX-VIR-2' }],
    ['payment', 'p-oak', { title: t('Paiement Scierie du Chêne', 'Payment to Oak Mill'), direction: 'out', contact: '@oakmill', date: day(-10), amount: 576, method: 'transfer', status: 'cleared', ref: 'EX-VIR-3' }],
  ]

  /** `needs`: the kits it points at, which go in before it. */
  const KIT = { contacts, products, staff, projects, workshop, money }
  return Object.freeze(Object.fromEntries(Object.entries(KIT).map(([k, rows]) => [k, Object.freeze({ rows })])))
}
