/* kybernos-db screens: what Purchases, Inventory, Manufacturing, Quality, Maintenance and the till share. Their figures are worked out here with the files the host uses itself (core/supply.mjs,
   core/schedule.mjs, core/till.mjs), so what a screen proposes is what the host accepts. A gesture that changes several rows (receive, declare, sell…) is one call: `POST /supply`
   (modules/supply-acts.mjs). Their own screens are in goods.js, making.js, plant.js, care.js and till.js. */
const SUI = SUPPLY_APPS.includes(APP.id) ? { S: null, P: null, today: '' } : null;
if (SUI) {
  /* ---------- what each table shows ---------- */
  Object.assign(FR, { '3D File': 'Fichier 3D', Buying: 'Achat et réserve', 'How to do it': 'Comment faire', 'What to do': 'À faire', Cause: 'Cause', Note: 'Note', Notes: 'Notes', Photo: 'Photo', 'Place on the plan': 'Place sur le plan', Hours: 'Horaires', 'Bill of materials': 'Nomenclature' });
  Object.assign(LAY, {
    contact: APP.id !== 'purchases' ? { en: 'Contact', fr: 'Contact', icon: 'users' } : { en: 'Supplier', fr: 'Fournisseur', plural: ['Suppliers', 'Fournisseurs'], icon: 'handshake', alone: 1, fixed: [], flt: [['type', '=', 'supplier']], main: [['name_', 'company', 'email', 'phone'], ['lead', 'minimum', 'terms']], secs: [], cols: ['email', 'lead', 'minimum', 'terms'], std: ['name_', 'terms'] },
    product: { en: 'Product', fr: 'Produit', icon: 'package', fixed: ['stock'], alone: 1, view: 'places', main: [['title', 'sku', 'category', 'status'], ['stock', '%reserved', '%free', '%coming']], secs: [['Buying', 0, [['reorder_at', 'high', 'unit', 'track'], ['price', 'cost', 'usage']]], ['3D File', 0, [['model']]]], cols: ['category', 'stock', '%free', '%coming', '%worth'], std: ['title', 'category', 'track'], done: [], by: 'category', sort: 'title' },
    product_variant: { en: 'Variant', fr: 'Variante', icon: 'swatch-book', main: [['title', 'product', 'sku'], ['price', 'stock', 'barcode']], secs: [], cols: ['product', 'sku', 'stock', 'price'], std: ['title', 'product'] },
    warehouse: { en: 'Location', fr: 'Lieu', plural: ['Locations', 'Lieux'], icon: 'building-2', status: 'kind', alone: 1, main: [['title', 'kind'], ['main', 'parent', 'address']], secs: [], cols: ['kind', 'main', 'parent', 'address'], std: ['title', 'kind'], done: [] },
    stock_move: { fixed: [], en: 'Movement', fr: 'Mouvement', icon: 'arrow-right-left', status: 'kind', alone: 1, main: [['reason', 'kind', 'product', 'variant', 'lot'], ['quantity', 'warehouse', 'cost', 'date', 'document']], secs: [], cols: ['kind', 'product', 'quantity', 'warehouse', 'lot', 'date'], std: ['reason', 'kind', 'warehouse'], done: [], by: 'product' },
    stock_lot: { en: 'Lot', fr: 'Lot', icon: 'layers', alone: 1, fixed: ['status', 'why'], main: [['title', 'product', 'variant', 'contact', 'source'], ['%left', 'status', 'ready', 'expires', 'why']], secs: [], cols: ['status', 'product', '%left', 'expires', 'ready', 'source'], std: ['title', 'status', 'product'], done: [], by: 'product', sort: 'title' },
    stock_transfer: { en: 'Transfer', fr: 'Transfert', icon: 'move', alone: 1, auto: ['title'], fixed: ['status', 'date', 'got_on'], main: [['title', 'from', 'dest'], ['status', 'date', 'got_on']], secs: [['Note', 0, [['note']]]], cols: ['status', 'from', 'dest', 'date'], std: ['title', 'status'], done: ['done'], sort: 'title' },
    transfer_line: { en: 'Transfer Line', fr: 'Ligne de transfert', icon: 'list', auto: ['title'], main: [['title', 'transfer', 'product', 'variant', 'lot'], ['sent', 'got']], secs: [], cols: ['transfer', 'sent', 'got'], std: [] },
    stock_count: { en: 'Stock Count', fr: 'Inventaire', icon: 'clipboard-list', alone: 1, fixed: ['status', 'gap'], main: [['title', 'warehouse', 'status'], ['date', 'blind', 'gap']], secs: [], cols: ['status', 'warehouse', 'date', 'gap'], std: ['title', 'status', 'warehouse'], done: ['done'], sort: 'date' },
    count_line: { en: 'Count Line', fr: 'Ligne d’inventaire', icon: 'list', auto: ['title'], main: [['title', 'count', 'product', 'variant', 'lot'], ['counted', 'seen']], secs: [], cols: ['count', 'counted', 'seen'], std: [] },
    purchase_order: { en: 'Purchase Order', fr: 'Commande d’achat', plural: ['Purchase Orders', 'Commandes'], icon: 'truck', alone: 1, auto: ['title'], fixed: ['status', 'date', 'group', 'value'], main: [['title', 'contact', 'status'], ['date', 'due', 'requester', 'value', 'group']], secs: [['Note', 0, [['note']]]], cols: ['status', 'contact', '%got', 'value', 'due'], std: ['title', 'status', 'contact'], done: ['closed'], by: 'contact', sort: 'title' },
    purchase_line: { en: 'Purchase Line', fr: 'Ligne d’achat', icon: 'list', auto: ['title'], main: [['title', 'order', 'product', 'variant'], ['quantity', 'pack', 'price', 'dropped']], secs: [], cols: ['order', 'quantity', 'price'], std: [] },
    receipt: { en: 'Receipt', fr: 'Réception', icon: 'inbox', status: 'kind', alone: 1, main: [['title', 'order', 'kind'], ['date', 'slip', 'by_name']], secs: [], cols: ['kind', 'order', 'date', 'slip', 'by_name'], std: ['title', 'kind'], done: [], sort: 'title' },
    receipt_line: { en: 'Receipt Line', fr: 'Ligne de réception', icon: 'list', main: [['title', 'receipt'], ['accepted', 'refused']], secs: [], cols: ['receipt', 'accepted', 'refused'], std: [] },
    product_supplier: { en: 'Supplier Price', fr: 'Prix fournisseur', plural: ['Supplier Prices', 'Prix des fournisseurs'], icon: 'badge-percent', auto: ['title'], main: [['product', 'variant', 'contact', 'first'], ['price', 'pack', 'title']], secs: [], cols: ['product', 'contact', 'price', 'pack', 'first'], std: ['contact', 'product'], by: 'contact' },
    bom: { en: 'Bill of Materials', fr: 'Nomenclature', plural: ['Bills of Materials', 'Nomenclatures'], icon: 'network', alone: 1, fixed: ['status'], main: [['title', 'product', 'variant', 'status'], ['quantity', 'rest', 'keeps', 'version']], secs: [['Note', 0, [['note']]]], cols: ['status', 'product', 'quantity', '%cost', '%margin'], std: ['title', 'status'], done: ['live'], sort: 'title' },
    bom_line: { en: 'Component', fr: 'Composant', icon: 'layers', auto: ['title'], main: [['title', 'bom', 'product', 'variant'], ['quantity', 'loss', 'fixed', 'spot']], secs: [], cols: ['bom', 'quantity', 'loss'], std: [] },
    bom_step: { en: 'Step of the Bill', fr: 'Étape de nomenclature', icon: 'list-checks', main: [['title', 'bom', 'center'], ['rank', 'setup', 'minutes']], secs: [['How to do it', 1, [['how']]]], cols: ['bom', 'center', 'minutes'], std: [] },
    production: { en: 'Work Order', fr: 'Ordre de fabrication', plural: ['Work Orders', 'Fabrications'], icon: 'layers', alone: 1, auto: ['title'], fixed: ['status', 'bom'], main: [['title', 'product', 'variant', 'quantity', 'status'], ['due', 'start', 'rank', 'source', 'bom']], secs: [['Note', 0, [['note']]]], cols: ['status', '%parts', 'quantity', '%made', 'due'], std: ['title', 'status', 'product'], done: ['done'], by: 'product', sort: 'title' },
    production_step: { en: 'Step', fr: 'Étape', plural: ['Schedule', 'Ordonnancement'], icon: 'chart-gantt', view: 'plan', alone: 1, fixed: ['status', 'spent', 'since', 'production', 'rank'], never: [], main: [['title', 'production', 'center'], ['pin', 'pin_time', 'plan', 'spent']], secs: [['How to do it', 1, [['how']]]], cols: ['status', 'production', 'center', '%start', 'plan', 'spent'], std: ['title', 'status', 'center'], done: ['done'], by: 'center' },
    production_run: { en: 'Declaration', fr: 'Déclaration', icon: 'circle-check', status: 'kind', main: [['title', 'production', 'kind'], ['good', 'scrap', 'lot', 'date']], secs: [], cols: ['kind', 'good', 'scrap', 'date'], std: [] },
    run_use: { en: 'Component Used', fr: 'Composant utilisé', icon: 'layers', main: [['title', 'run'], ['lot', 'quantity']], secs: [], cols: ['run', 'lot', 'quantity'], std: [] },
    work_center: { fixed: [], en: 'Work Center', fr: 'Poste de travail', plural: ['Machines and Plan', 'Machines et plan'], icon: 'map', status: '%state', view: 'floor', alone: 1, main: [['title', 'rate'], ['hours', 'opens', 'days']], secs: [['Place on the plan', 0, [['x', 'y']]], ['Notes', 0, [['notes']]]], cols: ['%state', 'rate', 'hours', 'opens'], std: ['title'], done: [] },
    quality_point: { en: 'Control Point', fr: 'Point de contrôle', plural: ['Control Points', 'Points de contrôle'], icon: 'shield-check', status: 'moment', alone: 1, main: [['title', 'product', 'variant', 'moment'], ['type', 'min', 'max', 'unit', 'block']], secs: [['How to do it', 1, [['how']]]], cols: ['moment', 'product', 'type', 'min', 'max', 'block'], std: ['title', 'moment', 'product'], done: [], by: 'product' },
    quality_check: { en: 'Check', fr: 'Contrôle', icon: 'clipboard-check', alone: 1, fixed: ['status', 'value'], main: [['title', 'point', 'product', 'variant', 'lot'], ['status', 'value', 'document', 'date', 'by_name']], secs: [['Photo', 0, [['photo']]]], cols: ['status', 'product', 'lot', 'value', 'document', 'date'], std: ['title', 'status', 'product'], done: ['ok'], by: 'product', sort: 'date' },
    quality_issue: { en: 'Issue', fr: 'Problème', icon: 'triangle-alert', alone: 1, fixed: ['status', 'decision'], main: [['title', 'product', 'variant', 'lot'], ['contact', 'quantity', 'date', 'status', 'decision']], secs: [['Cause', 1, [['cause']]]], cols: ['status', 'product', 'quantity', 'decision', 'date'], std: ['title', 'status', 'product'], done: ['done'], sort: 'date' },
    equipment: { fixed: [], en: 'Equipment', fr: 'Équipement', plural: ['Equipment', 'Équipements'], icon: 'gauge', status: '%state', alone: 1, main: [['title', 'center', 'place'], ['serial', 'bought', 'warranty', 'meter']], secs: [['Photo', 0, [['photo']]], ['Notes', 0, [['notes']]]], cols: ['%state', 'center', '%used', 'warranty', 'place'], std: ['title', 'place'], done: ['ok'], by: 'place', sort: 'title' },
    care_plan: { fixed: [], en: 'Planned Care', fr: 'Entretien prévu', plural: ['Planned Care', 'Entretiens prévus'], icon: 'calendar-days', status: 'unit', alone: 1, main: [['title', 'equipment', 'last', 'last_hours'], ['every', 'unit', '%next']], secs: [['What to do', 1, [['steps']]]], cols: ['equipment', 'every', 'unit', 'last', '%next'], std: ['title', 'equipment'], done: [], by: 'equipment' },
    care_job: { en: 'Job', fr: 'Intervention', plural: ['Jobs', 'Interventions'], icon: 'wrench', alone: 1, fixed: ['status', 'kind'], main: [['title', 'equipment', 'kind', 'status'], ['date', 'by_name', 'cost']], secs: [['Notes', 1, [['notes']]]], hide: ['stopped', 'back'], cols: ['status', 'kind', 'equipment', 'date', 'by_name', 'cost'], std: ['title', 'status', 'equipment'], done: ['done'], by: 'equipment', sort: 'date' },
    till_session: { fixed: [], en: 'Till Day', fr: 'Journée de caisse', plural: ['Till Days', 'Journées de caisse'], icon: 'calendar-days', alone: 1, main: [['title', 'status', 'warehouse'], ['date', 'by_name', 'value', 'gap']], secs: [], cols: ['status', 'date', 'by_name', '%sold', 'gap'], std: ['title', 'status'], done: ['closed'], sort: 'title' },
    till_sale: { en: 'Ticket', fr: 'Ticket', icon: 'receipt', status: 'kind', alone: 1, main: [['title', 'kind', 'contact'], ['value', 'pay', 'date', 'time', 'by_name']], secs: [], cols: ['kind', 'value', 'pay', 'date', 'time', 'by_name'], std: ['title', 'kind', 'pay'], done: [], by: 'session', sort: 'number' },
    till_line: { en: 'Ticket Line', fr: 'Ligne de ticket', icon: 'list', main: [['title', 'sale'], ['quantity', 'total']], secs: [], cols: ['sale', 'quantity', 'total'], std: [] },
    till_payment: { en: 'Payment', fr: 'Règlement', icon: 'credit-card', status: 'method', main: [['title', 'sale'], ['method', 'amount']], secs: [], cols: ['sale', 'method', 'amount'], std: [] },
    till_cash: { en: 'Cash In or Out', fr: 'Entrée ou sortie d’espèces', icon: 'arrow-right-left', main: [['title', 'session'], ['amount']], secs: [], cols: ['session', 'amount'], std: [] },
    orders: { en: 'Customer Order', fr: 'Commande client', plural: ['Customer Orders', 'Commandes clients'], icon: 'shopping-cart', status: 'stage', alone: 1, main: [['title', 'contact'], ['stage', 'ordered', 'due']], secs: [], cols: ['stage', 'contact', 'due'], std: ['title', 'stage'], done: ['delivered', 'cancelled'], sort: 'due' },
    order_line: { en: 'Customer Order Line', fr: 'Ligne de commande', icon: 'list', main: [['title', 'order'], ['product', 'variant', 'quantity']], secs: [], cols: ['order', 'quantity'], std: [] },
  });
  const STATE = kt('État', 'State');
  Object.assign(CALC, {
    product: [['free', 'Free', 'Disponible', 'Int'], ['reserved', 'Reserved', 'Réservé', 'Int'], ['coming', 'Expected', 'Attendu', 'Int'], ['worth', 'Average Cost', 'Coût moyen', 'Int']],
    purchase_order: [['got', 'Received', 'Reçu', 'Select', [['none', 'Nothing yet', 'Rien encore', 'gray'], ['part', 'In part', 'En partie', 'amber'], ['all', 'All of it', 'Tout', 'green']]]],
    stock_lot: [['left', 'Left', 'Il en reste', 'Int']],
    bom: [['cost', 'Unit Cost', 'Coût d’une pièce', 'Int'], ['margin', 'Margin', 'Marge', 'Int']],
    production: [['parts', 'Components', 'Composants', 'Select', [['ok', 'Ready', 'Prêts', 'green'], ['soon', 'Expected', 'Attendus', 'amber'], ['short', 'Missing', 'Manquants', 'red'], ['used', 'Used', 'Utilisés', 'gray']]], ['made', 'Made', 'Faites', 'Int']],
    production_step: [['start', 'Starts', 'Commence', 'Date']],
    work_center: [['state', STATE, STATE, 'Select', [['free', 'Free', 'Libre', 'gray'], ['busy', 'Working', 'Au travail', 'blue'], ['down', 'Down', 'En panne', 'red']]]],
    equipment: [['state', STATE, STATE, 'Select', [['ok', 'Running', 'En marche', 'green'], ['care', 'Care due', 'Entretien à faire', 'amber'], ['down', 'Down', 'En panne', 'red']]], ['used', 'Running Hours', 'Heures de marche', 'Int']],
    care_plan: [['next', 'Next', 'Prochain', 'Date']],
    till_session: [['sold', 'Sold', 'Vendu', 'Int']],
  });

  /* ---------- the figures, worked out again after each read ---------- */
  const C = {}; // what core/ gives
  PARTS.ready = Promise.all(['supply', 'schedule', 'till'].map(f => import(`/kybernos-db/core/${f}.mjs`))).then(l => { Object.assign(C, ...l); return true; }).catch(() => false);
  /* the rows as core/ reads them: the keys of the choices, null for nothing */
  const plain = key => { const d = BYKEY[key]; if (!d) return []; const fs = held(d); return d.rows.map(r => { const o = { id: r.name, at: r._c }; fs.forEach(f => { o[f.k] = outOf(f, r[f.n]); }); return o; }); };
  const minutesNow = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
  SUI.by = 'due';
  const schedule = () => { SUI.P = BYKEY.production_step || BYKEY.care_job ? C.scheduleOf(SUI.S, { now: minutesNow(), nowMs: Date.now(), by: SUI.by }) : null; };
  const sum = (l, f) => l.reduce((n, x) => n + (+f(x) || 0), 0), r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
  const variants = id => SUI.S.of('product_variant', 'product', id);
  /* a figure of a product is the sum of its variants */
  const allOf = (id, f) => r3(sum(variants(id), v => f(v.id)));
  PARTS.moved.stock_move = ['product', 'product_variant']; PARTS.moved.purchase_line = ['purchase_order'];
  PARTS.calc.push(() => {
    const known = new Map(), S = SUI.S = C.supplyOf(k => { if (!known.has(k)) known.set(k, plain(k)); return known.get(k); }, { today: day(0) }); SUI.today = day(0); schedule();
    const each = (k, f) => { const d = BYKEY[k]; if (d) d.rows.forEach(r => f(r, S.get(k, r.name), d)); };
    each('product', r => { const goods = S.isGoods(S.get('product', r.name)); Object.assign(r, { '%free': goods ? allOf(r.name, S.free) : '', '%reserved': goods ? allOf(r.name, S.reserved) : '', '%coming': goods ? allOf(r.name, S.coming) : '' }); const v = variants(r.name), q = sum(v, x => S.onHand(x.id)); r['%worth'] = goods && v.length ? r2(q > 0 ? sum(v, x => Math.max(0, S.onHand(x.id)) * S.costOf(x.id)) / sum(v, x => Math.max(0, S.onHand(x.id))) : S.costOf(v[0].id)) : ''; });
    each('purchase_order', (r, o, d) => { r['%got'] = optOf(d, '%got', S.gotState(r.name)); });
    each('stock_lot', (r, l) => { r['%left'] = l.variant ? r3(sum(S.cellsOf(l.variant, { lot: r.name }), c => c.q)) : 0; });
    each('bom', (r, b) => { const c = S.bomCost(b).unit, m = b.variant ? S.marginOf(b.variant, c) : null; r['%cost'] = r2(c); r['%margin'] = m ?? ''; });
    each('production', (r, o, d) => { r['%made'] = S.madeOf(r.name); r['%parts'] = optOf(d, '%parts', S.leftOf(o) > 0 ? S.partsOf(r.name) : 'used'); });
    each('production_step', (r, s) => { const e = SUI.P?.steps.get(r.name); r['%start'] = e && s.status !== 'done' ? day(C.dayOf(e.a)) : ''; });
    each('work_center', (r, c, d) => { r['%state'] = optOf(d, '%state', C.downAt(S, r.name) ? 'down' : S.of('production_step', 'center', r.name).some(s => s.status === 'doing') ? 'busy' : 'free'); });
    each('equipment', (r, e, d) => { r['%state'] = optOf(d, '%state', C.equipmentState(S, r.name)); r['%used'] = C.hoursRun(S, e); });
    each('care_plan', (r, p) => { r['%next'] = p.unit === 'hours' ? '' : C.careLeft(S, p).next || ''; });
    each('till_session', r => { r['%sold'] = r2(sum(S.of('till_sale', 'session', r.name), x => x.value)); });
  });
  /* the clock moves the plan: worked out again every minute while a schedule is on screen */
  setInterval(() => { if (SUI.S && SUI.P && !typing() && !$('#dlg').open && ['plan', 'floor'].includes(S.view) && S.page === 'doc' && !S.name) { schedule(); draw(); } }, 60000);

  /* ---------- small pieces ---------- */
  const B = (a, t, c = 'soft', i = '', x = '') => `<button class="bt ${c}" data-a="${h(a)}"${x}>${i ? ic(i) : ''}<span>${t}</span></button>`, bd = (t, c = 'gray') => `<span class="bd ${c}">${h(t)}</span>`;
  const note = (t, c = '', i = 'info') => `<p class="unote ${c}">${ic(i, 17)}<span>${t}</span></p>`, R = (k, id) => id ? rowOf(BYKEY[k], id) : undefined, K = (k, r, n = 'status') => r && BYKEY[k] ? keyOf(BYKEY[k], r, n) : '';
  const long = (d, o = { day: 'numeric', month: 'long' }) => d ? new Date(d + 'T12:00').toLocaleDateString(LANG === 'fr' ? 'fr-FR' : 'en-GB', o) : '';
  /* a product is named with its variant, when it has several */
  const nameV = v => { const x = SUI.S.variantOf(v); if (!x) return ''; const p = titleOf(BYKEY.product?.name, x.product); return x.title && x.title !== 'Standard' ? `${p}, ${x.title}` : p; };
  const unitOf = v => { const u = SUI.S.productOf(v)?.unit; if (!u || u === 'piece') return ''; return R('product', SUI.S.productOf(v).id)?.unit || ''; };
  const qty = (n, v) => numF(n, 2) + (v && unitOf(v) ? '\u00a0' + unitOf(v) : ''), pieces = v => unitOf(v) || kt('pièces', 'pieces');
  const open1 = (k, id, t) => id && R(k, id) ? `<button class="lk" data-a="${h(opens(k, R(k, id)))}">${h(t ?? titleOf(BYKEY[k].name, id))}</button>` : id && t ? h(t) : '';
  const picV = (v, c = 'th') => { const x = R('product_variant', v), p = x && R('product', x.product); return pic(picOf(BYKEY.product_variant, x) ? BYKEY.product_variant : BYKEY.product, picOf(BYKEY.product_variant, x) ? x : p, c); };
  const prodC = (v, sub = '') => `<span class="xp">${picV(v)}<span>${open1('product', SUI.S.variantOf(v)?.product, nameV(v)) || kt('Produit retiré', 'Product taken away')}${sub ? `<small>${sub}</small>` : ''}</span></span>`;
  /* a table of lines: on a phone each line becomes a card, where the headings come back */
  const tbl = (heads, l, cls = '') => l.length ? `<div class="xt ${cls}" style="--c:${heads.length}"><div class="xh">${heads.map(x => `<span>${h(x)}</span>`).join('')}</div>${l.map(r => `<div class="xr">${r.map((x, i) => `<span data-l="${h(heads[i])}">${x ?? ''}</span>`).join('')}</div>`).join('')}</div>` : `<p class="hint">${T('Nothing here yet.')}</p>`;
  const verdict = (c, i, t, sub = '', btns = '') => `<section class="ws vd ${c}"><div>${ic(i, 20)}<span><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span></div>${btns ? `<div class="rowb">${btns}</div>` : ''}</section>`;
  const bar1 = (v, max, c = '') => `<i class="bar1"><u class="${c}" style="width:${Math.max(0, Math.min(100, max > 0 ? v / max * 100 : 0))}%"></u></i>`;
  const icR = i => `<i class="hi">${ic(i, 17)}</i>`, figs = (...l) => `<div class="fgs">${l.join('')}</div>`, mins = m => m >= 60 ? `${Math.floor(m / 60)} h${Math.round(m % 60) ? ' ' + String(Math.round(m % 60)).padStart(2, '0') : ''}` : `${Math.round(m)} min`;
  const pageH = (icon, t, more = '') => `<header class="hd">${burger}<h1 class="w"><i class="hi">${ic(icon, 19)}</i><span>${h(t)}</span></h1><span class="sp"></span>${more}</header>`;
  const sel1 = (n, l, v, label) => `<span class="qf sel w"><select data-n="${h(n)}" aria-label="${h(label)}">${l.map(([k, t]) => `<option value="${h(k)}"${String(k) === String(v) ? ' selected' : ''}>${h(t)}</option>`).join('')}</select>${ic('chevrons-up-down', 14)}</span>`;
  const num1 = (n, v, a = '') => `<input class="in nb" type="number" inputmode="decimal" step="any" min="0" data-n="${h(n)}" value="${h(v)}"${a}>`, text1 = (n, v, hint = '', type = 'text') => `<input class="in" type="${type}" data-n="${h(n)}" value="${h(v)}" placeholder="${h(hint)}">`, fd = (t, x) => `<label class="fd"><span>${t}</span>${x}</label>`;
  const numb = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : 0; };
  /* a number that is typed is taken when the person leaves it, often to press a button: the page is drawn again once that press is over, or the button would be gone under the finger */
  let DOWN = false, WAITS = []; const calm = fn => DOWN ? WAITS.push(fn) : setTimeout(fn), up = () => setTimeout(() => { DOWN = false; WAITS.splice(0).forEach(f => f()); });
  document.addEventListener('pointerdown', () => { DOWN = true; }, true); for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, up, true);
  /* the number of a line, typed where it is read */
  const cellN = (k, r, n, a = '') => `<input class="in nb" type="number" inputmode="decimal" step="any" min="0" data-cell="${k}|${h(r.name)}|${n}" data-k="q${h(r.name)}${n}" value="${h(r[n])}" aria-label="${h(`${fld(BYKEY[k], n).l}, ${r[BYKEY[k].title]}`)}"${a}>`;
  document.addEventListener('change', e => { const c = e.target.dataset?.cell; if (!c) return; const [k, id, n] = c.split('|'), d = BYKEY[k], r = rowOf(d, real(id)); if (!r) return; if (S.dirty) { e.target.value = r[n]; return toast(T('Save the record first')); } change(d, r, { [n]: e.target.value === '' ? '' : numb(e.target.value) }); sync(); calm(() => { calc(); draw(); }); });

  /* ---------- a dialogue keeps what is typed in FM.v: `data-n` writes there; FM.redraw(name) draws it again, FM.live(name) changes a part ---------- */
  const F = SUI.F = { m: null };
  const form = (v, draw1, ok, more = {}) => { F.m = { v, draw1, ok, busy: false, ...more }; draw1(v); $('#dlg .db')?.querySelector('input,select')?.focus({ preventScroll: true }); };
  const onN = (e, f) => { const n = e.target.dataset?.n; if (n && F.m && e.target.closest('#dlg')) f(n); };
  document.addEventListener('input', e => onN(e, n => { F.m.v[n] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; F.m.live?.(n); }));
  document.addEventListener('change', e => onN(e, n => { F.m.v[n] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if (F.m.redraw?.(n)) calm(() => { if (!F.m || !$('#dlg').open) return; const at = document.activeElement?.dataset?.n, y = $('#dlg .db').scrollTop; F.m.draw1(F.m.v); $('#dlg .db').scrollTop = y; if (at) $(`#dlg [data-n="${CSS.escape(at)}"]`)?.focus({ preventScroll: true }); }); }));
  /* one record even when the button is pressed twice */
  A.fmok = async () => { const m = F.m; if (!m || m.busy) return; m.busy = true; try { if (await m.ok(m.v) === false) return; if (F.m === m) { F.m = null; A.close(); } } finally { m.busy = false; } };

  /* ---------- a gesture ---------- */
  Object.assign(REFUSALS, {
    empty: kt('il n’y a rien à enregistrer', 'there is nothing to save'), short: kt('il n’y en a pas assez en stock', 'there is not enough of it in stock'), sent: kt('c’est déjà parti, les lignes ne changent plus', 'it already left, its lines do not change any more'), received: kt('une partie est déjà reçue', 'a part of it was already received'), still_expected: kt('il reste des quantités attendues : reçois-les, ou ne les attends plus', 'something is still expected: receive it, or stop expecting it'), too_many: kt('c’est plus que ce qui a été reçu ou envoyé', 'that is more than what was received or sent'),
    no_supplier: kt('aucun fournisseur connu : ajoute un prix fournisseur', 'no supplier is known: add a supplier price'), no_bom: kt('ce produit n’a pas de nomenclature active', 'this product has no active bill of materials'), loop: kt('cette nomenclature finit par se contenir elle-même', 'this bill of materials ends up inside itself'), bom_used: kt('cette version sert déjà : crée une nouvelle version pour la changer', 'this version is in use: make a new version to change it'), center_down: kt('la machine de ce poste est en panne', 'the machine of this work center is down'), center_busy: kt('ce poste a déjà une étape en cours', 'this work center already runs a step'),
    declared: kt('des pièces sont déjà faites : termine-la plutôt', 'some pieces were already made: finish it instead'), finished: kt('c’est déjà terminé', 'it is already finished'), left: kt('des pièces sont déjà parties : fais une correction de stock', 'some pieces already left: correct the stock instead'), check_waits: kt('un contrôle obligatoire attend encore pour ce lot', 'a compulsory check still waits for this lot'), no_photo: kt('ce contrôle demande une photo', 'this check needs a photo'), no_value: kt('écris la mesure', 'write the value'), no_bounds: kt('écris la valeur la plus basse ou la plus haute', 'write the lowest or the highest value'),
    same_place: kt('les deux lieux sont les mêmes', 'both locations are the same'), no_place: kt('choisis le lieu', 'choose the location'), place_used: kt('il y a encore du stock ici : transfère-le d’abord', 'there is still stock here: move it first'), lot_used: kt('ce lot a des mouvements : bloque-le plutôt', 'this lot has movements: block it instead'), lot_twice: kt('ce produit a déjà un lot avec ce numéro', 'this product already has a lot with this number'), which_variant: kt('choisis la variante', 'choose the variant'), no_quantity: kt('une ligne n’a pas de quantité', 'a line has no quantity'), no_stock_type: kt('un service ou un combo n’a pas de stock', 'a service or a combo has no stock'),
    by_gesture: kt('cela change avec les boutons de la fiche', 'the buttons of the record change this'), already_checked: kt('ce contrôle a déjà son résultat', 'this check already has its result'), center_used: kt('du travail est encore prévu ici', 'work is still planned here'), already_down: kt('cette machine est déjà notée en panne', 'this machine is already down'), not_counted: kt('des lignes ne sont pas comptées', 'some lines were not counted'), wrong_state: kt('ce n’est plus possible dans cet état', 'it cannot be done any more in this state'), fixed: kt('le produit et la nomenclature ne changent plus', 'the product and the bill of materials do not change any more'), already_made: kt('plus de pièces sont déjà faites', 'more were already made'),
  });
  let BUSY = false;
  /* makes a gesture and says what it did: `said` is a sentence, or a function of the answer. Gives the answer, or null when it was refused or waits for somebody */
  const act = async (op, args = {}, said = '') => {
    if (BUSY) return null; BUSY = true;
    try {
      sync(); await LINE; const deep = v => typeof v === 'string' ? real(v) : Array.isArray(v) ? v.map(deep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)])) : v;
      const r = await api('POST', '/supply', { db: DB, op, ...deep(args) }); await watch();
      if (!r.ok) { if (r.error === 'rule' && r.rule && PARTS.ruled) PARTS.ruled(r); else toast((r.error === 'waiting' ? '' : kt('Pas fait : ', 'Not done: ')) + why(r)); draw(); return null; }
      /* the record on screen is read again, with what the gesture wrote in it */
      if (S.name && S.name !== '*' && !S.dirty && live()) S.draft = structuredClone(live()); calc(); draw(); const t = typeof said === 'function' ? said(r) : said; if (t) toast(t); return r;
    } finally { BUSY = false; }
  };
  const goTo = (k, id) => { const d = BYKEY[k]; if (d && rowOf(d, id)) go({ dt: d.name, name: id }); };

  /* ---------- what only a gesture changes ---------- */
  const LOGS = { stock_move: kt('Un mouvement ne se modifie pas. Corrige la quantité ou fais un inventaire.', 'A movement is never changed. Correct the quantity, or count the stock.'), receipt: kt('Une réception ne se modifie pas. Renvoie les pièces depuis la commande.', 'A receipt is never changed. Send the goods back from the order.'), production_run: kt('Une déclaration ne se modifie pas. Annule-la depuis la fabrication.', 'A declaration is never changed. Take it back from the work order.'), till_sale: kt('Un ticket payé ne se modifie pas et ne se supprime pas. Fais un remboursement.', 'A paid ticket is never changed nor deleted. Make a refund.'), till_session: kt('Une journée de caisse ne se modifie pas.', 'A day of the till is never changed.') };
  for (const k of ['receipt_line', 'run_use', 'till_line', 'till_payment', 'till_cash']) LOGS[k] = REFUSALS.by_gesture.replace(/^./, c => c.toUpperCase()) + '.';
  const locked = () => LOGS[D()?.key];
  for (const k in LOGS) PARTS.hold[k] = () => { toast(LOGS[k]); if (S.draft && live()) S.draft = structuredClone(live()); S.dirty = false; return true; };
  for (const k in LAY) if (LAY[k].fixed && !LOGS[k]) PARTS.hold[k] = l => l.some(([r, v]) => LAY[k].fixed.some(n => n in v && !same(v[n], r[n]))) ? (toast(kt('L’état change avec les boutons de la fiche.', 'The buttons of the record change its state.')), true) : false;
  /* made with its work order, from the steps of the bill of materials */
  const MADE1 = { production_step: kt('Les étapes viennent de la nomenclature : ajoute-les là, dans une nouvelle version.', 'The steps come from the bill of materials: add them there, in a new version.') };
  for (const n of ['del1', 'dup', 'rename', 'add']) { const own = A[n]; A[n] = (...x) => { const no = locked() || n !== 'rename' && MADE1[D()?.key]; return no ? toast(no) : own(...x); }; }
  { const own = bulk; bulk = (v, sure) => { if (locked()) { S.sel.clear(); draw(); return toast(locked()); } return own(v, sure); }; }
  PARTS.after.push(() => { const on = S.page === 'doc'; document.body.classList.toggle('locked', on && !!locked()); document.body.classList.toggle('noadd', on && !!(locked() || MADE1[D()?.key])); });
  /* a gesture and its figures come first, then the fields; no list of links, since each record shows its own */
  const record = (k, body) => { PARTS.top[k] = (d, r) => SUI.S ? asksOf(r) + body(r, SUI.S.get(k, r.name) || {}, SUI.S) : ''; PARTS.below[k] = () => ''; PARTS.tail[k] = ideasSect; };
  const kpi = (title, a, value, under, keys = []) => [title, 1, () => `<button class="card kpi" data-a="${h(a())}"><span>${h(title)}</span><strong>${h(value())}</strong><small>${h(under())}</small></button>`, keys], navK = k => 'nav:' + BYKEY[k].name;
  Object.assign(SUI, { C, schedule, sum, r2, r3, variants, allOf, minutesNow, B, bd, note, R, K, long, nameV, unitOf, qty, pieces, open1, picV, prodC, tbl, verdict, bar1, icR, figs, mins, pageH, sel1, num1, text1, fd, numb, calm, cellN, form, act, goTo, record, kpi, navK, has: k => !!BYKEY[k] });
}
