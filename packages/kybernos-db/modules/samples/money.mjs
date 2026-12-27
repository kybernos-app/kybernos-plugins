// Sample data of the money (../sample-data.mjs). The numbers start with « EX- », outside the series of the real invoices; nothing here was sent, and nothing is due.

export const money = (lang) => {
  const t = (fr, en) => (lang === 'fr' ? fr : en)
  const NEEDS = ['contacts', 'money']
  const cents = (n) => Math.round(n * 100) / 100

  return {
    invoicing: { needs: NEEDS, rows: ({ day, find }) => {
      const vat = find('tax', (v) => v.rate === 20 && v.usual === true) ?? find('tax', (v) => v.rate === 20)
      const [lamp, arc, advice] = [t('Lampe Lune', 'Moon lamp'), t('Lampadaire Arc', 'Arc floor lamp'), t('Étude d’éclairage', 'Lighting study')]
      const invoice = (ref, title, contact, to, status, n, subject, lines) => [
        ['invoice', ref, { title, contact: '@' + contact, subject, kind: 'invoice', status, issue_date: day(n), due_date: day(n + 30), currency: 'eur', network: status === 'draft' ? 'none' : 'mail', reminders: 0,
          frozen: status === 'draft' ? undefined : JSON.stringify({ from: { title: t('Atelier d’exemple', 'Example workshop'), address: '12 rue des Essais\n69001 Lyon', penalty: t('Facture d’exemple, rien n’est dû.', 'Sample invoice, nothing is due.') }, to: { name: to, kind: 'company' }, notes: [] }) }],
        ...lines.map(([name, quantity, price], i) => ['invoice_line', null, { title: name, invoice: '@' + ref, quantity, unit: 'u', price, tax: vat, rate: 20, rank: i + 1 }]),
      ]
      const bill = (ref, title, contact, status, n, subject, category, subtotal, more) => ['supplier_invoice', ref, { title, contact: '@' + contact, subject, status, issue_date: day(n), due_date: day(n + 30), subtotal, vat: cents(subtotal * 0.2), total: cents(subtotal * 1.2), left: cents(subtotal * 1.2), category, source: 'hand', ...more }]
      const [north, verdi, brume] = [t('Hôtel du Nord', 'North Hotel'), t('Cabinet Verdi', 'Verdi Practice'), t('Café Brume', 'Mist Café')]
      return [
        ...invoice('i1', 'EX-F-001', 'north', north, 'sent', -40, t('Chambre témoin', 'Show room'), [[lamp, 8, 74], [advice, 2, 149]]),
        ...invoice('i2', 'EX-F-002', 'verdi', verdi, 'sent', -12, t('Éclairage de l’accueil', 'Lighting of the reception'), [[arc, 6, 207.5], [advice, 1, 149]]),
        ...invoice('i3', 'EX-F-003', 'brume', brume, 'sent', -45, t('Lampes du comptoir', 'Lamps of the counter'), [[lamp, 4, 74]]),
        ...invoice('i4', 'EX-F-004', 'north', north, 'sent', -3, t('Premier étage', 'First floor'), [[lamp, 24, 70]]),
        ...invoice('i5', t('Brouillon', 'Draft'), 'verdi', verdi, 'draft', 0, t('Showroom de printemps', 'Spring showroom'), [[advice, 3, 149], [arc, 2, 207.5]]),
        ['payment_part', null, { title: 'EX-F-001', payment: '@p-north', invoice: '@i1', amount: 1068 }], ['payment_part', null, { title: 'EX-F-002', payment: '@p-verdi', invoice: '@i2', amount: 1000 }],
        ['subscription', null, { title: t('Entretien des lampes', 'Care of the lamps'), contact: '@north', amount: 150, tax: vat, every: 'month', next_date: day(12), day: Number(day(12).slice(8)), status: 'paused' }],
        bill('s1', 'EX-FO-01', 'oakmill', 'ok', -17, t('40 planches de chêne', '40 oak boards'), 'goods', 480), bill('s2', 'EX-FO-02', 'volta', 'check', -2, t('Douilles et câbles', 'Sockets and cables'), 'goods', 195, { doubt: t('Livraison pas encore reçue.', 'Delivery not received yet.') }), bill('s3', 'EX-FO-03', 'volta', 'dispute', -20, t('Variateurs', 'Dimmers'), 'supplies', 88, { why: t('Deux variateurs manquaient.', 'Two dimmers were missing.') }),
        ['payment_part', null, { title: 'EX-FO-01', payment: '@p-oak', supplier_invoice: '@s1', amount: 576 }],
      ]
    } },

    expenses: { needs: NEEDS, rows: ({ day }) => [
      [t('Déjeuner avec Sacha', 'Lunch with Sacha'), 46.2, 4.2, -3, 'meals', 'Lou Exemple', 'own', 'todo'], [t('Train pour Lille', 'Train to Lille'), 118, 10.73, -8, 'travel', 'Kim Essai', 'own', 'repay'], [t('Hôtel à Lille', 'Hotel in Lille'), 96, 8.73, -8, 'lodging', 'Kim Essai', 'own', 'repay'],
      [t('Vis et colle', 'Screws and glue'), 34.8, 5.8, -5, 'supplies', 'Morgan Modèle', 'company', 'ok'], [t('Forfait téléphone', 'Phone plan'), 23.99, 4, -14, 'phone', 'Lou Exemple', 'company', 'ok'], [t('Parking', 'Parking'), 12, null, -1, 'travel', 'Andréa Démo', 'own', 'incomplete', t('Il manque le justificatif.', 'The receipt is missing.')],
    ].map(([title, amount, vat, n, category, who, paid_with, status, doubt]) => ['expense', null, { title, amount, vat, date: day(n), category, who, paid_with, status, doubt }]) },

    bank: { needs: NEEDS, rows: ({ day }) => {
      const line = (title, n, amount, status, more) => ['bank_line', null, { title, account: '@acc', date: day(n), amount, status, ...more }]
      return [
        ['bank_account', 'acc', { title: t('Compte courant (exemple)', 'Current account (sample)'), how: 'import', balance: 6240.55, seen: day(0) }],
        line(t('VIR HOTEL DU NORD', 'TRF NORTH HOTEL'), -12, 1068, 'done', { payments: ['@p-north'] }), line(t('VIR SCIERIE DU CHENE', 'TRF OAK MILL'), -10, -576, 'done', { payments: ['@p-oak'] }), line(t('VIR CABINET VERDI', 'TRF VERDI PRACTICE'), -6, 1000, 'todo'),
        line(t('CB FOURNITURES ATELIER', 'CARD WORKSHOP SUPPLIES'), -5, -34.8, 'todo'), line(t('FRAIS DE TENUE DE COMPTE', 'ACCOUNT FEES'), -2, -9.5, 'aside', { category: 'bank' }), line(t('VIR INCONNU', 'TRF UNKNOWN'), -1, 240, 'todo'),
      ]
    } },

    books: { needs: NEEDS, rows: ({ day }) => [
      ['payment', null, { title: t('Vente au comptoir (exemple)', 'Counter sale (sample)'), direction: 'in', date: day(-4), amount: 178, method: 'card', status: 'cleared', ref: 'EX-CB-1' }], ['payment', null, { title: t('Loyer de l’atelier (exemple)', 'Workshop rent (sample)'), direction: 'out', date: day(-5), amount: 1200, method: 'transfer', status: 'cleared', ref: 'EX-VIR-9' }],
    ] },
  }
}
