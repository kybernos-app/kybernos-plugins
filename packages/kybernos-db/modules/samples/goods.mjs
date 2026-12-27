// Sample data of what is sold, bought, stored and made (../sample-data.mjs).

export const goods = (lang) => {
  const t = (fr, en) => (lang === 'fr' ? fr : en)
  const PRODUCTS = ['products']
  const main = ({ find }) => find('warehouse', (v) => v.main === true) ?? find('warehouse', (v) => v.kind === 'store')
  /** An order that left takes its goods out of the stock. */
  const order = (x, ref, title, stage, contact, source, n, lines, more = {}) => {
    const shipping = more.shipping ?? 0
    return [
      ['orders', ref, { title, stage, contact: '@' + contact, source, priority: 'normal', ordered: x.day(n), shipping, value: Math.round((shipping + lines.reduce((s, l) => s + l[3] * l[4], 0)) * 100) / 100, summary: lines.map((l) => l[3] + ' × ' + l[2]).join(', '), ...more }],
      ...lines.flatMap(([product, variant, name, quantity, price]) => [
        ['order_line', null, { title: name, order: '@' + ref, product: '@' + product, variant: '@' + variant, quantity, price }],
        ...(['shipped', 'delivered'].includes(stage) && product !== 'pose' ? [['stock_move', null, { reason: t('Commande ', 'Order ') + title, kind: 'adjust', quantity: -quantity, product: '@' + product, variant: '@' + variant, order: '@' + ref, warehouse: main(x), date: x.day(n + 1) }]] : []),
      ]),
    ]
  }
  const names = () => ({ lune: t('Lampe Lune, chêne clair', 'Moon lamp, light oak'), noyer: t('Lampe Lune, noyer', 'Moon lamp, walnut'), arc: t('Lampadaire Arc', 'Arc floor lamp'), banc: t('Banc Rive', 'Shore bench'), bougie: t('Bougie Forêt', 'Forest candle'), plateau: t('Plateau Galet', 'Pebble tray'), pose: t('Pose à domicile', 'Installation at home') })

  return {
    products: { needs: PRODUCTS, rows: ({ day }) => [
      ['product_promo', null, { title: t('Printemps en douceur', 'Gentle spring'), product: '@bougie', price: 14, starts: day(-2), ends: day(20) }],
      ['product', 'combo', { title: t('Coffret Soirée', 'Evening box'), status: 'live', product_type: 'combo', sku: 'EX-COF', price: 99, vat: 20, description: t('Une lampe Lune et deux bougies.', 'A Moon lamp and two candles.') }],
      ['product_variant', null, { title: 'Standard', product: '@combo' }],
      ['product_combo', null, { title: t('Lampe Lune', 'Moon lamp'), combo: '@combo', product: '@lune', quantity: 1 }], ['product_combo', null, { title: t('Bougie Forêt', 'Forest candle'), combo: '@combo', product: '@bougie', quantity: 2 }],
      ['product', 'draft', { title: t('Lampe d’extérieur', 'Outdoor lamp'), status: 'draft', product_type: 'goods', sku: 'EX-EXT', price: 129, vat: 20, description: t('Idée en cours d’étude.', 'An idea being studied.') }], ['product_variant', null, { title: 'Standard', product: '@draft' }],
    ] },

    sales: { needs: ['contacts', 'products'], rows: (x) => { const n = names(); const { day } = x; return [
      ...order(x, 'o1', 'EX-1001', 'delivered', 'camille', 'phone', -21, [['arc', 'arc-0', n.arc, 2, 249]], { shipped_on: day(-19), carrier: 'Colissimo', tracking: 'EX000000001', tags: ['repeat'] }),
      ...order(x, 'o2', 'EX-1002', 'delivered', 'charlie', 'website', -15, [['lune', 'lune-0', n.lune, 1, 89], ['bougie', 'bougie-0', n.bougie, 3, 18]], { shipping: 6.9, shipped_on: day(-13), carrier: 'Chronopost', tracking: 'EX000000002' }),
      ...order(x, 'o3', 'EX-1003', 'shipped', 'noa', 'instagram', -4, [['lune', 'lune-0', n.lune, 4, 89]], { shipped_on: day(-2), carrier: 'Colissimo', tracking: 'EX000000003', tags: ['wholesale'] }),
      ...order(x, 'o4', 'EX-1004', 'paid', 'sacha', 'website', -2, [['banc', 'banc-0', n.banc, 1, 320], ['pose', 'pose-0', n.pose, 2, 60]], { due: day(1), priority: 'high' }),
      ...order(x, 'o5', 'EX-1005', 'packed', 'alix', 'newsletter', -3, [['bougie', 'bougie-0', n.bougie, 6, 18]], { due: day(-1), tags: ['gift'], note: t('Emballage cadeau, sans facture dans le colis.', 'Gift wrap, no invoice in the box.') }),
      ...order(x, 'o6', 'EX-1006', 'new', 'camille', 'phone', 0, [['lune', 'lune-1', n.noyer, 2, 89]], { due: day(4), tags: ['vip'] }),
      ...order(x, 'o7', 'EX-1007', 'cancelled', 'charlie', 'website', -8, [['plateau', 'plateau-0', n.plateau, 1, 42]]),
    ] } },

    inventory: { needs: PRODUCTS, rows: (x) => { const { day } = x; const n = names(); return [
      ['warehouse', 'shop', { title: t('Boutique (exemple)', 'Shop (sample)'), kind: 'store', main: false, address: t('12 rue des Essais, Lyon', '12 Example Street, Lyon') }],
      ['stock_lot', 'l1', { title: 'EX-LOT-01', product: '@bougie', variant: '@bougie-0', status: 'free', ready: day(-40), expires: day(320) }],
      ['stock_lot', 'l2', { title: 'EX-LOT-02', product: '@bougie', variant: '@bougie-0', status: 'free', ready: day(-200), expires: day(18) }],
      ['stock_move', null, { reason: t('Fabrication du lot 01', 'Lot 01 made'), kind: 'adjust', quantity: 40, product: '@bougie', variant: '@bougie-0', lot: '@l1', warehouse: main(x), date: day(-40), cost: 5.5 }],
      ['stock_move', null, { reason: t('Reste du lot 02', 'What is left of lot 02'), kind: 'adjust', quantity: 12, product: '@bougie', variant: '@bougie-0', lot: '@l2', warehouse: '@shop', date: day(-30), cost: 5.5 }],
      ['stock_transfer', 'tr1', { title: 'EX-TR-01', status: 'draft', from: main(x), dest: '@shop', date: day(1), note: t('Réassort de la boutique.', 'More stock for the shop.') }],
      ['transfer_line', null, { title: n.lune, transfer: '@tr1', product: '@lune', variant: '@lune-0', sent: 6 }],
      ['stock_count', 'ct1', { title: 'EX-INV-01', warehouse: main(x), status: 'doing', date: day(0), blind: true }],
      ['count_line', null, { title: n.arc, count: '@ct1', product: '@arc', variant: '@arc-0', counted: 8 }], ['count_line', null, { title: n.banc, count: '@ct1', product: '@banc', variant: '@banc-0' }],
    ] } },

    purchases: { needs: ['contacts', 'products'], rows: (x) => { const { day } = x; const [board, socket] = [t('Planche de chêne', 'Oak board'), t('Douille et câble', 'Socket and cable')]; return [
      ['product_supplier', null, { title: board, product: '@planche', variant: '@planche-0', contact: '@oakmill', price: 120, pack: 10, first: true }], ['product_supplier', null, { title: socket, product: '@douille', variant: '@douille-0', contact: '@volta', price: 32.5, pack: 5, first: true }],
      ['purchase_order', 'po1', { title: 'EX-CA-01', contact: '@oakmill', status: 'closed', date: day(-25), due: day(-18), value: 480, requester: 'Morgan Modèle' }],
      ['purchase_line', 'pl1', { title: board, order: '@po1', product: '@planche', variant: '@planche-0', quantity: 4, pack: 10, price: 120 }],
      ['receipt', 'rc1', { title: 'EX-REC-01', order: '@po1', kind: 'in', date: day(-17), slip: 'EX-BL-77', by_name: 'Kim Essai' }],
      ['receipt_line', null, { title: board, receipt: '@rc1', line: '@pl1', product: '@planche', variant: '@planche-0', accepted: 40, refused: 0 }],
      ['stock_move', null, { reason: t('Réception EX-REC-01', 'Receipt EX-REC-01'), kind: 'adjust', quantity: 40, product: '@planche', variant: '@planche-0', warehouse: main(x), cost: 12, date: day(-17) }],
      ['purchase_order', 'po2', { title: 'EX-CA-02', contact: '@volta', status: 'ordered', date: day(-6), due: day(-1), value: 195, requester: 'Morgan Modèle' }],
      ['purchase_line', null, { title: socket, order: '@po2', product: '@douille', variant: '@douille-0', quantity: 6, pack: 5, price: 32.5 }],
      ['purchase_order', 'po3', { title: 'EX-CA-03', contact: '@oakmill', status: 'draft', date: day(0), due: day(8), value: 240, requester: 'Lou Exemple' }],
      ['purchase_line', null, { title: board, order: '@po3', product: '@planche', variant: '@planche-0', quantity: 2, pack: 10, price: 120 }],
    ] } },

    manufacturing: { needs: [...PRODUCTS, 'workshop'], rows: ({ day }) => { const n = names(); const [cut, build, check] = [t('Découper le pied', 'Cut the base'), t('Monter la douille', 'Fit the socket'), t('Poncer et contrôler', 'Sand and check')]
      const steps = (production, states) => [[cut, 'coupe', 12], [build, 'montage', 18], [check, 'finition', 10]].map(([title, center, minutes], i) => ['production_step', null, { title, production: '@' + production, center: '@' + center, rank: i + 1, status: states[i], plan: minutes * 10, spent: states[i] === 'done' ? minutes * 10 + 15 : 0 }])
      return [
        ['bom', 'bl', { title: t('Lampe Lune, chêne clair', 'Moon lamp, light oak'), product: '@lune', variant: '@lune-0', quantity: 1, version: 1, status: 'live' }],
        ['bom_line', null, { title: t('Planche de chêne', 'Oak board'), bom: '@bl', product: '@planche', variant: '@planche-0', quantity: 0.5, loss: 5 }], ['bom_line', null, { title: t('Douille et câble', 'Socket and cable'), bom: '@bl', product: '@douille', variant: '@douille-0', quantity: 1 }],
        ['bom_step', null, { title: cut, bom: '@bl', center: '@coupe', rank: 1, setup: 15, minutes: 12, how: t('Suivre le gabarit n° 3.', 'Follow template no. 3.') }], ['bom_step', null, { title: build, bom: '@bl', center: '@montage', rank: 2, setup: 5, minutes: 18 }], ['bom_step', null, { title: check, bom: '@bl', center: '@finition', rank: 3, setup: 0, minutes: 10 }],
        ['production', 'of1', { title: 'EX-OF-01', product: '@lune', variant: '@lune-0', bom: '@bl', quantity: 10, status: 'doing', start: day(-1), due: day(3), rank: 1, note: n.lune }], ...steps('of1', ['done', 'todo', 'todo']),
        ['production', 'of2', { title: 'EX-OF-02', product: '@lune', variant: '@lune-0', bom: '@bl', quantity: 10, status: 'ready', start: day(3), due: day(9), rank: 2 }], ...steps('of2', ['todo', 'todo', 'todo']),
        ['production', null, { title: 'EX-OF-03', product: '@lune', variant: '@lune-0', bom: '@bl', quantity: 24, status: 'draft', due: day(20), rank: 3 }],
      ] } },

    quality: { needs: ['contacts', 'products'], rows: ({ day }) => { const [wire, wood] = [t('Le câble tient quand on tire', 'The cable holds when pulled'), t('Humidité du bois', 'Moisture of the wood')]; return [
      ['quality_point', 'q1', { title: wire, product: '@lune', moment: 'run', type: 'yes', block: true, how: t('Tirer cinq secondes, sans forcer.', 'Pull for five seconds, gently.') }], ['quality_point', 'q2', { title: wood, product: '@planche', moment: 'receipt', type: 'measure', min: 8, max: 12, unit: '%' }],
      ['quality_check', null, { title: wire, point: '@q1', product: '@lune', variant: '@lune-0', status: 'todo', date: day(0) }], ['quality_check', null, { title: wood, point: '@q2', product: '@planche', variant: '@planche-0', status: 'ok', value: 9.5, date: day(-17), by_name: 'Kim Essai' }],
      ['quality_check', null, { title: wood, point: '@q2', product: '@planche', variant: '@planche-0', status: 'ko', value: 15, date: day(-3), by_name: 'Kim Essai', document: 'EX-REC-02' }],
      ['quality_issue', null, { title: t('Planches trop humides', 'Boards too wet'), product: '@planche', variant: '@planche-0', contact: '@oakmill', quantity: 6, status: 'open', date: day(-3) }],
      ['quality_issue', null, { title: t('Abat-jour froissés', 'Creased shades'), product: '@lune', variant: '@lune-0', quantity: 2, status: 'done', decision: 'fix', date: day(-14), cause: t('Cartons trop petits.', 'Boxes too small.') }],
    ] } },

    maintenance: { needs: ['workshop'], rows: ({ day, at }) => [
      ['equipment', 'scie', { title: t('Scie à format', 'Panel saw'), center: '@coupe', place: t('Atelier', 'Workshop'), serial: 'EX-7781', bought: day(-900), warranty: day(-170), meter: 1240 }],
      ['equipment', 'asp', { title: t('Aspiration', 'Dust extractor'), center: '@finition', place: t('Atelier', 'Workshop'), serial: 'EX-2204', bought: day(-420), warranty: day(310), meter: 860 }],
      ['care_plan', 'cp1', { title: t('Affûter la lame', 'Sharpen the blade'), equipment: '@scie', every: 30, unit: 'days', last: day(-34), steps: t('Couper le courant\nDémonter la lame\nAffûter, remonter, essayer', 'Turn the power off\nTake the blade off\nSharpen, put back, try') }],
      ['care_plan', 'cp2', { title: t('Changer le filtre', 'Change the filter'), equipment: '@asp', every: 90, unit: 'days', last: day(-50) }],
      ['care_job', null, { title: t('Affûter la lame', 'Sharpen the blade'), equipment: '@scie', kind: 'care', status: 'done', date: day(-34), cost: 45, by_name: 'Morgan Modèle', plan: '@cp1' }],
      ['care_job', null, { title: t('Bruit anormal', 'Strange noise'), equipment: '@asp', kind: 'down', status: 'todo', date: day(0), stopped: at(0, '08:15'), by_name: 'Morgan Modèle', notes: t('Vibre au démarrage.', 'It shakes when it starts.') }],
      ['care_job', null, { title: t('Courroie remplacée', 'Belt replaced'), equipment: '@scie', kind: 'down', status: 'done', date: day(-62), stopped: at(-62, '10:00'), back: at(-62, '15:30'), cost: 120, by_name: 'Kim Essai' }],
    ] },

    // no made-up ticket: the tickets of a till are sealed one after the other, and the law keeps them
    pos: { needs: PRODUCTS, rows: (x) => { return [
      ['product', 'sac', { title: t('Sac en coton', 'Cotton bag'), status: 'live', product_type: 'goods', sku: 'EX-SAC', price: 4, cost: 1.2, vat: 20, unit: 'u', track: 'none', usage: 'sold' }], ['product_variant', 'sac-0', { title: 'Standard', product: '@sac' }],
      ['product', 'carte', { title: t('Carte postale', 'Postcard'), status: 'live', product_type: 'goods', sku: 'EX-CAR', price: 2, cost: 0.4, vat: 20, unit: 'u', track: 'none', usage: 'sold' }], ['product_variant', 'carte-0', { title: 'Standard', product: '@carte' }],
      ...[['sac', 80], ['carte', 150]].map(([p, quantity]) => ['stock_move', null, { reason: t('Stock de départ', 'Opening stock'), kind: 'opening', quantity, product: '@' + p, variant: '@' + p + '-0', warehouse: main(x), date: x.day(-10) }]),
    ] } },
  }
}
