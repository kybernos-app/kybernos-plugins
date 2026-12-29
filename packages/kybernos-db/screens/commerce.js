/* kybernos-db screens: Products and Sales (modules/products.json, modules/sales.json). What their lists, records, summaries and home pages show, on the engine of smart.js.
   The stock is only read here: it changes through a movement (`POST /stock`), and leaves with an order, in the base (modules/stock.mjs, modules/orders.mjs). */
const ckt = (fr, en) => kt(fr, en);
const COMMERCE = ['products', 'sales', 'shop'].includes(APP.id);
/* Products keeps the shared sidebar, forms, filter actions and Home blocks. */
if (APP.id === 'products' && typeof document !== 'undefined' && document.documentElement) {
  document.documentElement.classList.add('products-screen');
  // The switch and Edit Sidebar share a single visibility flag. Never drop Home's blocks.
  const homeItem = () => APPS[S.app].side.find(e => e.to === 'home');
  const showHome = () => !!homeItem() && !homeItem().off;
  PARTS.homeRoute = () => !showHome() && BYKEY.product ? { dt: BYKEY.product.name, rep: 0 } : null;
  PARTS.afterSide = () => {
    const b = $('#side [data-a=brush]'), home = $('#side [data-a="nav:home"]');
    if (!b) return;
    b.className = 'si ask-products'; b.setAttribute('aria-label', T('Ask Kaby'));
    $('svg', b).outerHTML = `${ic('sparkles', 17)}<span>${h(T('Ask Kaby'))}</span>`;
    if (home) home.before(b); else $('#side nav').prepend(b);
  };
  const settings = A.dset, saveSettings = A.dset2, saveSide = A.esSave;
  A.esSave = () => {
    const shown = showHome(); saveSide();
    if (shown !== showHome()) { if (!showHome() && S.page === 'home') go({ page: 'home' }); else draw(); }
  };
  // Shortcut visibility is a browser preference, separate from shared blocks and saved summaries.
  const shortcuts = () => KEPT.productShortcuts || {};
  const checked = el => el.getAttribute('aria-checked') === 'true';
  const setting = (id, label, on, help = '') => `<div class="product-setting"><div><label for="${id}">${h(label)}</label>${help ? `<small id="${id}Help">${h(help)}</small>` : ''}</div><button class="sw" id="${id}" role="switch" aria-label="${h(label)}"${help ? ` aria-describedby="${id}Help"` : ''} data-a="toggleProductSetting" aria-checked="${!!on}" data-initial="${!!on}"><i></i></button></div>`;
  const syncHomeShortcut = () => {
    const add = $('#showAddHome'), visible = checked($('#showProductHome'));
    add.disabled = !visible;
    if (visible) add.removeAttribute('aria-describedby'); else add.setAttribute('aria-describedby', 'homeShortcutHelp');
    add.setAttribute('aria-checked', String(visible && add.dataset.preferred === 'true'));
    $('#homeShortcutHelp').hidden = visible;
  };
  A.dset = () => {
    settings();
    if (D().key !== 'product') return;
    const { summary, addHome } = shortcuts();
    $('#dlg .db').insertAdjacentHTML('afterbegin', `<div class="product-settings">
      ${setting('showProductHome', ckt('Afficher l’accueil', 'Show Home'), showHome(), ckt('Masquer l’accueil conserve ses blocs.', 'Hiding Home keeps its blocks.'))}
      <fieldset><legend>${ckt('Raccourcis de la barre d’outils', 'Toolbar shortcuts')}</legend>
      ${setting('showAddSummary', ckt('Ajouter un résumé', 'Add a summary'), summary)}
      ${setting('showAddHome', ckt('Ajouter à l’accueil', 'Add to Home'), addHome)}
      <small id="homeShortcutHelp">${ckt('Affiche l’accueil pour activer ce raccourci.', 'Show Home to enable this shortcut.')}</small></fieldset></div>`);
    $('#showAddHome').dataset.preferred = String(!!addHome);
    syncHomeShortcut();
  };
  A.toggleProductSetting = (_, el) => {
    if (el.disabled) return;
    el.setAttribute('aria-checked', String(!checked(el)));
    if (el.id === 'showAddHome') el.dataset.preferred = String(checked(el));
    if (el.id === 'showProductHome') syncHomeShortcut();
  };
  A.dset2 = async () => {
    const toggle = $('#showProductHome');
    if (!toggle) return saveSettings();
    const submit = $('#dlg [data-a=dset2]'), visible = checked(toggle);
    if (submit.disabled) return;
    const summary = checked($('#showAddSummary')), addHome = $('#showAddHome').dataset.preferred === 'true';
    const changedViews = $('#ds2').value !== D().dview || $$('[data-vw]').some(x => x.checked === D().off.includes(x.dataset.vw));
    if (String(visible) !== toggle.dataset.initial) {
      const inputs = $$('#dlg :is(button,select,input):enabled');
      inputs.forEach(el => { el.disabled = true; });
      try {
        if (!await readLayout()) return toast(T('The local server is not answering.'));
        if (!toggle.isConnected || !$('#dlg').open) return;
        const app = APPS[S.app], previous = app.side;
        app.side = homeItem() ? previous.map(e => e.to === 'home' ? { ...e, off: !visible } : e) : [sideOf()[0], ...previous];
        if (!await saveLayout('home')) { app.side = previous; return; }
        if (!toggle.isConnected || !$('#dlg').open) return draw();
      } finally { inputs.forEach(el => { el.disabled = false; }); }
    }
    KEPT.productShortcuts = { summary, addHome }; keepLists();
    if (changedViews) return saveSettings();
    A.close(); draw(); toast(T('Settings saved'));
  };

  const full = () => KEPT.expanded?.[D().key] || [];
  PARTS.facetTool = (d, k) => {
    if (d.key !== 'product' || k === '#sort' || k === '#grp') return '';
    const on = full().includes(k), label = (on ? ckt('Replier', 'Collapse') : ckt('Afficher toutes les valeurs', 'Show all values')) + ': ' + partName(d, k);
    return `<button class="pn" data-a="expandFacet:${h(k)}" aria-label="${h(label)}" title="${h(label)}" aria-pressed="${on}">${ic('list', 15)}</button>`;
  };
  A.expandFacet = k => {
    (KEPT.expanded ||= {})[D().key] = full().includes(k) ? full().filter(n => n !== k) : [...full(), k];
    keepLists(); if ($('#pop .pf1')) closePop(); again();
  };
  const bar = PARTS.bar, summary = PARTS.sums;
  PARTS.sums = () => {
    if (D().key !== 'product') return summary?.() || '';
    const add = ckt('Ajouter à l’accueil', 'Add to Home');
    const prefs = shortcuts();
    return (prefs.summary ? summary?.() || '' : '') + (prefs.addHome && showHome() ? `<button class="sadd" data-a="productHome" aria-label="${add}" title="${add}">${ic('house')}<span>${add}</span></button>` : '');
  };
  PARTS.bar = () => {
    const d = D(), expanded = d.key === 'product' ? full() : [];
    if (!expanded.length || S.view === 'dashboard') return bar();
    const fc = facets(d, expanded);
    return bar(expanded, fc) + `<div class="product-facets">${expanded.map(k => partF(d, k, fc, true)).join('')}</div>`;
  };

  // Keep the manual editor intact when switching between it and a custom request.
  const blockModes = ask => `<div class="seg product-block-modes" role="group" aria-label="${T('Add Block')}"><button data-a="productBlockMode:manual" aria-pressed="${!ask}">${ckt('Configurer', 'Configure')}</button><button data-a="productBlockMode:ask" aria-pressed="${ask}">${ic('sparkles')}${T('Ask Kaby')}</button></div>`;
  PARTS.blockModes = () => $('#dlg .db').insertAdjacentHTML('afterbegin', blockModes(false));
  A.productBlockMode = (mode, el) => {
    if (el.getAttribute('aria-pressed') === 'true') return;
    if (mode === 'manual') { BE.request = $('#productBlockRequest').value; bForm(); $('#dlg [data-bf=t]').focus(); return; }
    const example = ckt('Ex. : montre les cinq produits les plus proches de la rupture, avec leur stock restant.', 'For example, show the five products closest to selling out and how many are left.');
    dlg(T('Add Block'), `${blockModes(true)}<label class="fd"><span>${ckt('Quel bloc veux-tu ajouter ?', 'What block would you like to add?')}</span><textarea class="in" rows="5" maxlength="1200" id="productBlockRequest" placeholder="${h(example)}">${h(BE.request || '')}</textarea></label><p class="hint">${ckt('Tu pourras relire et modifier ta demande dans Kaby avant de l’envoyer.', 'Review and edit your request in Kaby before sending it.')}</p>`, btnS('close', T('Cancel')) + btnS('productBlockReview', ckt('Relire dans Kaby', 'Review in Kaby'), 'dark'), 'sm');
    const field = $('#productBlockRequest'), review = $('#dlg [data-a=productBlockReview]');
    const check = () => { review.disabled = !field.value.trim(); };
    field.addEventListener('input', check); check(); field.focus();
  };
  A.productBlockReview = () => {
    const request = $('#productBlockRequest').value.trim();
    if (!request) return;
    if (KW.ask?.q?.trim() || BR?.q?.trim()) {
      $('#dlg .hint').textContent = ckt('Une demande est déjà en cours dans Kaby. Termine-la avant de continuer.', 'Finish your current request in Kaby first.'); return;
    }
    const home = BE.home || S.page === 'home', target = home ? ckt('Accueil de Produits', 'Products Home') : ckt(`Tableau de bord : ${D().plural}`, `${D().plural} dashboard`);
    const filters = BE.home ? (BE.b.f || []).map(f => chipT(D(), f)).join(', ') : '';
    const text = `[${target} › ${T('Add Block')}] ${request}` + (filters ? '\n' + ckt('Filtres : ', 'Filters: ') + filters : '');
    A.close(); kaby({ at: { object: home ? 'product' : D().key }, label: target, text, send: false });
  };
  A.productHome = () => {
    const d = D(), filters = vst().flt.map(([n, op, v]) => [n, op, v]);
    if (filters.length > 12 || filters.some(([, , v]) => [].concat(v).length > 64 || [].concat(v).some(x => String(x).length > 80))) return toast(ckt('Réduisez les filtres avant de continuer.', 'Narrow the filters before continuing.'));
    const label = [d.plural, ...filters.map(f => chipT(d, f))].join(' · ').slice(0, 60);
    BE = { i: -1, home: true, b: { t: 'list', dt: d.name, f: filters, l: label, productView: S.view } };
    bForm();
  };
  PARTS.addHome = async b => {
    const save = $('#dlg [data-a=bsave]'); if (!save || save.disabled) return;
    save.disabled = true;
    if (!await readLayout()) { save.disabled = false; return toast(T('The local server is not answering.')); }
    const old = BOARDS.home, blocks = old || APP.home().filter(Boolean);
    if (blocks.length >= 24) { save.disabled = false; return toast(ckt('Accueil : 24 blocs maximum.', 'Home has a 24-block limit.')); }
    BOARDS.home = [...blocks, b];
    if (!await saveLayout('home')) { if (old) BOARDS.home = old; else delete BOARDS.home; save.disabled = false; return; }
    A.close(); go({ page: 'home' }); $('.gd .bk:last-child')?.scrollIntoView({ block: 'nearest' });
  };
  let editing = false;
  A.editProductFields = () => {
    const field = $('#main input[data-e=title]');
    field?.scrollIntoView({ block: 'center' }); field?.focus({ preventScroll: true });
  };
  A.editProductsHome = () => { editing = !editing; draw(); };
  PARTS.after.push(() => {
    const hero = S.name && D()?.key === 'product' && $('#main .phero > div');
    if (hero && $('#main input[data-e=title]:not([readonly]):not(:disabled)') && !$('[data-a=editProductFields]', hero)) {
      const actions = $('.rowb', hero) || hero.appendChild(document.createElement('div'));
      actions.classList.add('rowb'); actions.insertAdjacentHTML('afterbegin', btnS('editProductFields', ckt('Modifier', 'Edit'), 'soft', 'pencil'));
    }
    if (S.page !== 'home' || BR) { editing = false; return; }
    const head = $('#main .hd');
    if (editing) head.insertAdjacentHTML('beforeend', btnS('badd', T('Add Block'), 'soft', 'plus'));
    head.insertAdjacentHTML('beforeend', btnS('editProductsHome', editing ? ckt('Terminé', 'Done') : ckt('Modifier', 'Edit'), 'soft', editing ? 'check' : 'pencil'));
    $$('#main .bk').forEach((el, i) => {
      const b = board()[i], title = $('.kpi > span', el);
      if (title && b?.l) title.textContent = b.l;
      if (!editing) return;
      const tool = (a, icon, label) => `<button class="ib" data-a="${a}" title="${label}" aria-label="${label}">${ic(icon)}</button>`;
      el.insertAdjacentHTML('afterbegin', `<div class="product-edit">${tool('bchg:' + i, 'pencil', T('Change'))}${i ? tool(`bmv:${i}|${i - 1}`, 'chevron-left', T('Move earlier')) : ''}${i + 1 < board().length ? tool(`bmv:${i}|${i + 1}`, 'chevron-right', T('Move later')) : ''}${tool('brm:' + i, 'x', T('Remove'))}</div>`);
    });
  });
}
if (COMMERCE) {
  Object.assign(FR, { Stock: 'Stock', Delivery: 'Livraison', Note: 'Note', Amounts: 'Montants', Photo: 'Photo' });
  Object.assign(LAY, {
    product: { en: 'Product', fr: 'Produit', icon: 'package', view: 'gallery', alone: 1, main: [['title', 'category', 'sku'], ['status', 'product_type', 'price', 'vat', 'online']], secs: [['Stock', 1, [['stock', 'reorder_at'], ['%level', 'cost']]], ['Description', 1, [['description']]], ['Photo', 0, [['photo']]]], cols: ['status', '%level', 'price', 'category'], std: ['title', 'status', 'category'], done: ['archived'], by: 'category' },
    product_variant: { en: 'Variant', fr: 'Variante', icon: 'swatch-book', main: [['title', 'product', 'sku'], ['price', 'stock', 'barcode']], secs: [['Photo', 0, [['photo']]]], cols: ['product', 'sku', 'stock', 'price'], std: ['title', 'product', 'sku'] },
    stock_move: { en: 'Stock Movement', fr: 'Mouvement de stock', icon: 'arrow-right-left', status: 'kind', main: [['reason', 'product', 'variant'], ['kind', 'quantity', 'counted', 'document', 'order']], secs: [], cols: ['kind', 'quantity', 'product', 'document'], std: ['reason', 'kind', 'product'], done: [] },
    product_combo: { en: 'Combo Choice', fr: 'Choix de combo', icon: 'layers', main: [['title', 'combo'], ['product', 'quantity', 'extra']], secs: [], cols: ['combo', 'product', 'quantity', 'extra'], std: ['title'] },
    product_promo: { en: 'Promotional Price', fr: 'Prix promotionnel', icon: 'badge-percent', status: '%state', main: [['title', 'product', 'variant'], ['price', 'starts', 'ends']], secs: [], cols: ['%state', 'price', 'product', 'ends'], std: ['title', 'product'], done: ['ended'] },
    orders: { en: 'Order', fr: 'Commande', icon: 'shopping-cart', status: 'stage', view: 'kanban', alone: 1, main: [['title', 'contact', 'source'], ['stage', 'ordered', 'due', 'priority']], secs: [['Amounts', 0, [['value'], ['shipping']]], ['Delivery', 0, [['carrier', 'tracking', 'delivery'], ['shipped_on', 'address']]], ['Note', 0, [['note']]]], cols: ['stage', 'value', 'ordered', 'source'], std: ['title', 'stage', 'contact', 'source'], done: ['delivered', 'cancelled'], by: 'source', sort: 'ordered' },
    shop_delivery: { en: 'Delivery Choice', fr: 'Mode de remise', icon: 'truck', alone: 1, main: [['title', 'kind', 'status'], ['price', 'free_from', 'order']], secs: [['Words of the page', 1, [['info']]]], cols: ['status', 'kind', 'price', 'free_from'], std: ['title', 'status'], done: ['off'], sort: 'order' },
    order_line: { en: 'Order Line', fr: 'Ligne de commande', icon: 'list', main: [['title', 'order'], ['product', 'variant', 'quantity', 'price']], secs: [], cols: ['order', 'quantity', 'price'], std: ['title'] },
    contact: { en: 'Contact', fr: 'Contact', icon: 'users' },
  });
  /* the stock follows the movements: the base works it out, and writes no line about it in the journal */
  PARTS.moved.stock_move = ['product', 'product_variant'];
  CALC.product = [['level', 'Stock Level', 'Niveau de stock', 'Select', [['ok', 'In stock', 'Disponible', 'green'], ['low', 'Low', 'Bas', 'amber'], ['out', 'Out of stock', 'Rupture', 'red'], ['none', 'Never counted', 'Jamais compté', 'gray'], ['free', 'Not tracked', 'Non suivi', 'gray']]]];
  CALC.product_promo = [['state', 'State', ckt('État', 'State'), 'Select', [['running', 'Running', 'En cours', 'green'], ['planned', 'Planned', 'Prévu', 'blue'], ['ended', 'Ended', 'Terminé', 'gray']]]];
}

/* ---------- what follows from several tables, worked out again after each read ---------- */
const recs = k => BYKEY[k]?.rows || [], recd = (k, id) => rowOf(BYKEY[k], id), keyIn = (k, r, n) => keyOf(BYKEY[k], r, n), optIn = (k, n, v) => optOf(BYKEY[k], n, v), opens = (k, r) => `openRec:${BYKEY[k].name}/${r.name}`;
let LINES = new Map(), SOLD = new Map(), PROMO = new Map(), VARS = new Map();
const linesOf = o => LINES.get(o.name) || [], soldOf = id => SOLD.get(id) || 0, promoOf = id => PROMO.get(id), varsOf = id => (VARS.get(id) || []).filter(v => v.title !== 'Standard');
const grouped = (l, f) => { const m = new Map(); l.forEach(r => { const k = f(r); if (k) m.get(k)?.push(r) || m.set(k, [r]); }); return m; };
const isGoods = r => ['goods', ''].includes(keyIn('product', r, 'product_type')), stateOf = r => keyIn('product', r, 'status'), isLive = r => ['live', ''].includes(stateOf(r)), levelOf = r => keyIn('product', r, '%level');
const madeOn = r => r.ordered || new Date(r._c).toISOString().slice(0, 10), stageOf = r => keyIn('orders', r, 'stage'), isGone = r => ['shipped', 'delivered'].includes(stageOf(r)), counts = r => stageOf(r) !== 'cancelled';
const orderSum = o => { const l = linesOf(o); return l.length ? sumOf(l, x => (x.quantity === '' ? 1 : x.quantity) * (x.price || 0)) + (+o.shipping || 0) : +o.value || 0; }, piecesOf = o => sumOf(linesOf(o), x => x.quantity === '' ? 1 : x.quantity);
const priceNow = p => promoOf(p.name)?.price ?? p.price;
/* what is left of a price once the VAT it includes and the cost are taken off, in percent; null when one of them is not known */
const marginOf = (r, price = priceNow(r)) => { if (!price || r.cost === '' || r.cost == null) return null; const net = price / (1 + (+r.vat || 0) / 100); return Math.round((net - r.cost) / net * 100); };
if (COMMERCE) PARTS.calc.push(() => {
  const P = BYKEY.product, today = day(0);
  if (P) P.rows.forEach(r => { r['%level'] = optOf(P, '%level', !isGoods(r) ? 'free' : r.stock === '' ? 'none' : r.stock <= 0 ? 'out' : r.reorder_at !== '' && r.stock <= r.reorder_at ? 'low' : 'ok'); });
  const X = BYKEY.product_promo; PROMO = new Map(); if (X) X.rows.forEach(r => { const k = r.ends && r.ends < today ? 'ended' : r.starts && r.starts > today ? 'planned' : 'running'; r['%state'] = optOf(X, '%state', k); if (k === 'running' && r.product && !r.variant && r.price !== '' && !(PROMO.get(r.product)?.price <= r.price)) PROMO.set(r.product, r); });
  VARS = grouped(recs('product_variant'), r => r.product); LINES = grouped(recs('order_line'), r => r.order); SOLD = new Map();
  const add = (p, n) => p && SOLD.set(p, (SOLD.get(p) || 0) + n); if (BYKEY.orders) recs('orders').forEach(o => { if (!counts(o) || madeOn(o) < day(-30)) return; const l = linesOf(o); l.length ? l.forEach(x => add(x.product, x.quantity === '' ? 1 : +x.quantity)) : add(o.product, 1); });
});
const inOrders = ids => recs('orders').filter(counts).flatMap(o => linesOf(o).filter(x => ids.has(x.product)).map(x => ({ q: x.quantity === '' ? 1 : +x.quantity, date: madeOn(o) })));

/* how much to buy again: two months of sales over the reorder level, never less than twice that level */
const needOf = r => ['low', 'out'].includes(levelOf(r)) && isLive(r) ? Math.max(0, Math.ceil(Math.max(2 * (+r.reorder_at || 5), soldOf(r.name) * 2 + (+r.reorder_at || 0)) - (+r.stock || 0))) : 0;
const stockBar = r => { const k = levelOf(r); if (k === 'free' || k === 'none') return `<span class="mut1">${h(r['%level'])}</span>`; const top = Math.max(1, (+r.reorder_at || r.stock / 4 || 1) * 4); return `<span class="stk ${k}" title="${h(r['%level'])}"><b>${numF(r.stock)}</b><i><u style="width:${Math.max(r.stock > 0 ? 4 : 0, Math.min(100, r.stock / top * 100))}%"></u></i></span>`; };
const stockWord = r => ({ free: `<small>${h(r.product_type || '')}</small>`, none: '', out: `<small class="bad1">${h(r['%level'])}</small>` })[levelOf(r)] ?? `<small class="${levelOf(r) === 'low' ? 'warn1' : ''}">${numF(r.stock)} ${ckt('en stock', 'in stock')}</small>`;
const custOf = r => titleOf(BYKEY.contact?.name, r.contact), lateO = r => !isGone(r) && counts(r) && r.due && r.due < day(0);

if (COMMERCE) {
  SMART.product = {
    ex: ckt('stock bas à moins de 40 €', 'low stock under €40'), num: ['price', 'stock', 'cost'],
    flags: [
      ['restock', ckt('À racheter', 'To buy again'), /a (racheter|recommander|commander)|reassort|restock|reorder|buy again/, r => isLive(r) && ['low', 'out'].includes(levelOf(r)), 9], ['thin', ckt('Marge sous 40 %', 'Margin under 40%'), /marges? (faibles?|basses?|(sous|de moins de|inferieures? a) 40 ?%)|(low|thin) margins?|margins? (under|below) 40 ?%/, r => { const m = marginOf(r); return m !== null && m < 40; }, 8],
      ['promo', ckt('En promotion', 'On promotion'), /en promo(tion)?s?|on sale|on promo(tion)?/, r => !!promoOf(r.name), 4], ['nophoto', ckt('Sans photo', 'Without a photo'), /sans (photo|image)s?|(without|no) (photo|picture|image)s?/, r => !picOf(BYKEY.product, r), 6],
      ['unsold', ckt('Invendu depuis 30 jours', 'Not sold for 30 days'), /invendus?|sans ventes?|unsold|not sold/, r => isLive(r) && !!BYKEY.orders && !soldOf(r.name), 3], ['nocost', ckt('Coût inconnu', 'Cost not known'), /sans cout|without (a )?cost/, r => r.cost === '' && keyIn('product', r, 'product_type') !== 'combo', 2],
    ],
    tots: [['value', ckt('Valeur du stock au coût', 'Stock value at cost'), l => cash0(sumOf(l, r => Math.max(0, r.stock) * r.cost)), () => hasF('stock')], ['restock', ckt('Budget de réassort', 'Budget to buy again'), l => cash0(sumOf(l, r => needOf(r) * r.cost)), () => hasF('!restock') || hasK('%level', 'low', 'out')], ['margin', ckt('Marge moyenne', 'Average margin'), l => pct(avgOf(l.map(r => marginOf(r)).filter(x => x !== null))), () => hasF('!thin') || hasF('price')], ['units', ckt('Pièces en stock', 'Units in stock'), l => numF(sumOf(l, r => r.stock))], ['price', ckt('Prix moyen', 'Average price'), l => cash(avgOf(l.map(priceNow).filter(x => x !== '')))]],
    many: l => l.some(r => r.cost !== '') ? btnS('kbulk', ckt('Revoir les prix', 'Review the prices'), 'soft', 'kaby-comment') : '',
    show: { price: (v, r) => v === '' ? '' : `<b class="pr">${cash(priceNow(r))}</b>`, stock: (v, r) => stockBar(r), '%level': (v, r) => stockBar(r) }, lead: r => pic(BYKEY.product, r) + two(h(r.title), h(r.sku)),
    tile: r => { const p = promoOf(r.name), at = opens('product', r); return `<article class="gc" data-a="${h(at)}"><div class="im">${pic(BYKEY.product, r, 'big', r.title)}${!isLive(r) ? badge(BYKEY.product, r.status) : p ? `<span class="bd promo">${ckt('Promo', 'Promo')}</span>` : ''}</div><div class="gt"><a href="#" data-a="${h(at)}">${h(r.title)}</a><p>${r.price === '' ? '' : `<b>${cash(priceNow(r))}</b>`}${p ? `<s>${cash(r.price)}</s>` : ''}<span class="sp"></span>${stockWord(r)}</p></div></article>`; },
    card: r => `${pic(BYKEY.product, r)}<div class="kc1"><a href="#" data-a="${h(opens('product', r))}">${h(r.title)}</a><small>${r.price === '' ? '' : cash(priceNow(r))}</small></div>`,
    dash: [
      ['stock', ckt('Santé du stock', 'Stock health'), l => { const n = l.filter(r => needOf(r)).length; return n ? ckt(`${plu(n, 'produit')} à racheter en ce moment.`, `${plu(n, 'product')} to buy again right now.`) : ckt('Tout est au-dessus du seuil.', 'Everything is above its level.'); }, l => {
        const g = l.filter(r => isGoods(r) && isLive(r) && levelOf(r) !== 'none'), lv = k => g.filter(r => levelOf(r) === k).length, nm = k => optIn('product', '%level', k), left = g.filter(r => r.stock > 0 && soldOf(r.name)).map(r => [r, Math.round(r.stock / soldOf(r.name) * 30)]).sort((a, b) => a[1] - b[1]).slice(0, 4), nd = g.filter(r => needOf(r) * r.cost).sort((a, b) => needOf(b) * b.cost - needOf(a) * a.cost).slice(0, 4), j = ckt('j', 'd');
        return tileD(ckt('Disponibilité', 'Availability'), '', '', ringC([['ok', HUE.green], ['low', HUE.orange], ['out', HUE.red]].map(([k, c]) => [nm(k), lv(k), c, `fac:%level|${nm(k)}`]), pct(lv('ok') / (g.length || 1) * 100), ckt('disponible', 'in stock'))) + tileD(ckt('Jours de stock restants', 'Days of stock left'), '', '', barC(left.map(([r, n]) => [r.title, Math.min(n, 90), n > 90 ? ckt('90 j et plus', '90 d and over') : `${n} ${j}`, opens('product', r), n < 31 ? 'warn' : '']), 90)) + tileD(ckt('Budget de réassort', 'Budget to buy again'), cash0(sumOf(g, r => needOf(r) * r.cost)), small1(ckt('hors taxe', 'before VAT')), barC(nd.map(r => [r.title, needOf(r) * r.cost, cash0(needOf(r) * r.cost), opens('product', r)]))); }],
      ['sold', ckt('Ventes et marges', 'Sales and margins'), l => { const w = [...l].sort((a, b) => soldOf(b.name) - soldOf(a.name))[0], n = w && soldOf(w.name); return n ? ckt(`${w.title} mène avec ${plu(n, 'vente')} en 30 jours.`, `${w.title} leads with ${numF(n)} sold in 30 days.`) : ckt('Aucune vente sur 30 jours.', 'Nothing sold in 30 days.'); }, l => {
        const o = inOrders(new Set(l.map(r => r.name))), w = byWeek((a, b) => sumOf(o.filter(x => x.date >= a && x.date <= b), x => x.q)), top = l.filter(r => soldOf(r.name)).sort((a, b) => soldOf(b.name) - soldOf(a.name)).slice(0, 4), cat = [...grouped(l.filter(r => marginOf(r) !== null), r => r.category)].map(([c, x]) => [c, avgOf(x.map(r => marginOf(r)))]).sort((a, b) => a[1] - b[1]).slice(0, 4);
        return tileD(ckt('Pièces vendues', 'Units sold'), numF(w.at(-1)[1]), evo(w), lineC(w, v => plu(v, ckt('pièce', 'unit')))) + tileD(ckt('Meilleures ventes, 30 jours', 'Best sellers, 30 days'), '', '', barC(top.map(r => [r.title, soldOf(r.name), numF(soldOf(r.name)), opens('product', r)]))) + tileD(ckt('Marges les plus basses', 'Lowest margins'), '', '', barC(cat.map(([c, m]) => [c, Math.max(0, m), pct(m), `fac:category|${c}`, m < 45 ? 'warn' : '']), 100)); }],
    ],
  };
  SMART.product_variant = {
    ex: ckt('stock sous 10', 'stock under 10'), num: ['price', 'stock'], flags: [['low', ckt('Presque épuisé', 'Almost out'), /presque epuise|almost out|low stock|stock bas/, r => r.stock !== '' && r.stock < 5, 8]], tots: [['units', ckt('Pièces en stock', 'Units in stock'), l => numF(sumOf(l, r => r.stock))]],
    show: { price: v => v === '' ? '' : `<b class="pr">${cash(v)}</b>`, product: v => h(titleOf(BYKEY.product.name, v)) }, lead: r => pic(picOf(BYKEY.product_variant, r) ? BYKEY.product_variant : BYKEY.product, picOf(BYKEY.product_variant, r) ? r : recd('product', r.product)) + two(h(r.title), h(titleOf(BYKEY.product?.name, r.product))),
    dash: [['stock', ckt('Stock des variantes', 'Stock of the variants'), l => { const x = l.filter(r => r.stock !== '').sort((a, b) => a.stock - b.stock)[0]; return x ? ckt(`${titleOf(BYKEY.product?.name, x.product)}, ${x.title} : ${numF(x.stock)} en stock, le plus bas.`, `${titleOf(BYKEY.product?.name, x.product)}, ${x.title}: ${numF(x.stock)} in stock, the lowest.`) : ''; }, l => { const nm = r => titleOf(BYKEY.product?.name, r.product); return tileD(ckt('Les plus basses', 'The lowest'), '', '', barC(l.filter(r => r.stock !== '').sort((a, b) => a.stock - b.stock).slice(0, 4).map(r => [`${nm(r)}, ${r.title}`, r.stock, numF(r.stock), opens('product_variant', r), r.stock < 5 ? 'warn' : '']))) + tileD(ckt('Stock par produit', 'Stock by product'), numF(sumOf(l, r => r.stock)), small1(ckt('pièces', 'units')), barC(tally(l, nm, r => r.stock).slice(0, 4).map(([t, v]) => [t, v, numF(v)]))) + tileD(ckt('Variantes par produit', 'Variants by product'), numF(l.length), small1(ckt('au total', 'in all')), barC(tally(l, nm).slice(0, 4).map(([t, v]) => [t, v, numF(v)]))); }]],
  };
  SMART.stock_move = { ex: ckt('casse', 'broken'), num: ['quantity'], tots: [['net', ckt('Variation du stock', 'Change of the stock'), l => { const n = sumOf(l, r => r.quantity); return (n > 0 ? '+' : '') + numF(n); }]], show: { quantity: v => v === '' ? '' : `<b class="${v < 0 ? 'neg' : 'pos'}">${v > 0 ? '+' : ''}${numF(v, 2)}</b>` } };
  SMART.product_promo = {
    ex: ckt('en cours', 'running'), num: ['price'], dates: { ends: 'next', starts: 'next' }, flags: [['soon', ckt('Se termine sous 7 jours', 'Ends within 7 days'), /se termine|bientot fini|ends soon|ending/, r => keyIn('product_promo', r, '%state') === 'running' && r.ends && dleft(r.ends) <= 7, 8]], tots: [['cut', ckt('Remise moyenne', 'Average discount'), l => pct(avgOf(l.map(cutOf)))]],
    lead: r => pic(BYKEY.product, recd('product', r.product)) + two(h(r.title), h(titleOf(BYKEY.product?.name, r.product))), show: { price: (v, r) => { const p = recd('product', r.product); return v === '' ? '' : `<b class="pr">${cash(v)}</b>${p?.price ? ` <s>${cash(p.price)}</s>` : ''}`; } },
    dash: [['cal', ckt('Calendrier des promos', 'Promotions calendar'), l => { const x = l.filter(r => keyIn('product_promo', r, '%state') === 'running' && r.ends).sort((a, b) => a.ends.localeCompare(b.ends))[0]; return x ? ckt(`« ${x.title} » se termine ${relDay(x.ends)}.`, `“${x.title}” ends ${relDay(x.ends)}.`) : ckt('Aucune promo datée en cours.', 'No dated promotion is running.'); }, l => {
      const c = l.filter(r => r.starts && r.ends && keyIn('product_promo', r, '%state') !== 'ended').sort((a, b) => a.starts.localeCompare(b.starts)).slice(0, 6), t = x => Date.parse(x), lo = Math.min(t(day(0)), ...c.map(r => t(r.starts))), hi = Math.max(t(day(1)), ...c.map(r => t(r.ends))), at = x => (t(x) - lo) / (hi - lo) * 100, m = r => { const p = recd('product', r.product); return p ? marginOf(p, r.price) : null; };
      return tileD(ckt('En cours et à venir', 'Running and to come'), '', '', `<div class="gnt">${c.map(r => `<button data-a="${h(opens('product_promo', r))}" title="${h(`${r.title}, ${dates(r.starts)} - ${dates(r.ends)}`)}"><span>${h(r.title)}</span><i><u class="${keyIn('product_promo', r, '%state') === 'planned' ? 'soon' : ''}" style="left:${at(r.starts)}%;width:${Math.max(2, at(r.ends) - at(r.starts))}%"></u><s style="left:${at(day(0))}%"></s></i></button>`).join('') || noneD()}</div>${c.length ? `<div class="axx"><span><s></s>${today0()}</span></div>` : ''}`) + tileD(ckt('Remise', 'Discount'), pct(avgOf(l.map(cutOf))), small1(ckt('en moyenne', 'on average')), barC([...l].sort((a, b) => cutOf(b) - cutOf(a)).slice(0, 4).map(r => [r.title, cutOf(r), pct(cutOf(r)), opens('product_promo', r)]), 50)) + tileD(ckt('Marge pendant la promo', 'Margin during the promotion'), '', '', barC(l.filter(r => m(r) !== null).sort((a, b) => m(a) - m(b)).slice(0, 4).map(r => [r.title, Math.max(0, m(r)), pct(m(r)), opens('product_promo', r), m(r) < 35 ? 'warn' : '']), 100)); }]],
  };
  SMART.orders = {
    ex: ckt('payées de plus de 100 €', 'paid over €100'), num: ['value'], dates: { ordered: 'past', due: 'next' }, cal: 'due', calT: r => `${r.title} ${custOf(r)}`,
    flags: [['late', ckt('En retard', 'Late'), /en retard|\blate\b|overdue/, lateO, 9], ['ship', ckt('À expédier', 'To ship'), /a (expedier|envoyer|preparer)|to ship/, r => ['paid', 'packed'].includes(stageOf(r)), 7], ['pay', ckt('À encaisser', 'To be paid'), /a encaisser|impayees?|non payees?|unpaid|to be paid/, r => stageOf(r) === 'new', 6], ['nocust', ckt('Sans client', 'Without a customer'), /sans client|(without|no) customer/, r => !r.contact, 2]],
    tots: [['sum', ckt('Total des commandes', 'Total of the orders'), l => cash(sumOf(l.filter(counts), orderSum))], ['due', ckt('À encaisser', 'To be paid'), l => cash(sumOf(l.filter(r => stageOf(r) === 'new'), orderSum)), () => hasF('!pay')], ['basket', ckt('Panier moyen', 'Average basket'), l => cash(avgOf(l.filter(counts).map(orderSum))), () => hasF('source')], ['units', ckt('Pièces à préparer', 'Units to prepare'), l => numF(sumOf(l.filter(r => !isGone(r) && counts(r)), piecesOf)), () => hasF('!ship') || hasF('!late')]],
    sum: l => cash0(sumOf(l, orderSum)), show: { value: (v, r) => `<b class="pr">${cash(orderSum(r))}</b>`, due: (v, r) => v ? `<span class="${lateO(r) ? 'bad1' : ''}">${dates(v)}</span>` : '' }, lead: r => face(custOf(r)) + two(h(r.title), h(custOf(r) || ckt('Sans client', 'No customer'))),
    card: r => { const l = linesOf(r), n = piecesOf(r); return `${l.length ? `<div class="ths">${l.slice(0, 4).map(x => pic(BYKEY.product, recd('product', x.product))).join('')}${l.length > 4 ? `<small>+${l.length - 4}</small>` : ''}</div>` : ''}<div class="kc1"><a href="#" data-a="${h(opens('orders', r))}">${h(custOf(r) || ckt('Sans client', 'No customer'))}</a><small>${h(r.title)}${n ? `, ${plu(n, ckt('article', 'item'))}` : ''}</small></div><p class="kf1"><b>${cash(orderSum(r))}</b>${r.due && !isGone(r) ? `<span class="${lateO(r) ? 'bad1' : ''}">${lateO(r) ? ckt('En retard', 'Late') : r.due === day(0) ? today0() : dates(r.due)}</span>` : ''}</p>`; },
    dash: [
      ['sales', ckt('Évolution des ventes', 'How sales move'), l => { const w = byWeek((a, b) => sumOf(l.filter(r => counts(r) && madeOn(r) >= a && madeOn(r) <= b), orderSum)); return ckt(`${cash0(w.at(-1)[1])} sur les 7 derniers jours, contre ${cash0(w.at(-2)[1])} la semaine d’avant.`, `${cash0(w.at(-1)[1])} over the last 7 days, against ${cash0(w.at(-2)[1])} the week before.`); }, l => {
        const inW = (a, b) => l.filter(r => counts(r) && madeOn(r) >= a && madeOn(r) <= b), w = byWeek((a, b) => sumOf(inW(a, b), orderSum)), k = byWeek((a, b) => avgOf(inW(a, b).map(orderSum))), s = tally(l.filter(counts), r => r.source, orderSum).slice(0, 4);
        return tileD(ckt('Ventes', 'Sales'), cash0(w.at(-1)[1]), evo(w), lineC(w, cash0)) + tileD(ckt('Panier moyen', 'Average basket'), cash0(k.at(-1)[1]), evo(k), colC(k, cash0)) + tileD(ckt('Origine des ventes', 'Where sales come from'), '', '', barC(s.map(([t, v]) => [t, v, cash0(v), `fac:source|${t}`]))); }],
      ['ship', ckt('Préparation', 'Preparation'), l => { const n = l.filter(r => ['paid', 'packed'].includes(stageOf(r))).length; return n ? ckt(`${plu(n, 'commande')} à faire partir.`, `${plu(n, 'order')} to send.`) : ckt('Aucun colis en attente.', 'No parcel is waiting.'); }, l => {
        const a = l.filter(counts), todo = a.filter(r => !isGone(r)), paid = sumOf(a.filter(r => stageOf(r) !== 'new'), orderSum), all = sumOf(a, orderSum);
        return tileD(ckt('Avancement', 'Progress'), '', '', ringOf(BYKEY.orders, l, pct(a.filter(isGone).length / (a.length || 1) * 100), ckt('parties', 'sent'))) + tileD(ckt('À livrer', 'To deliver'), plu(todo.length, ckt('commande', 'order')), '', colC(nextDays(todo, 6, 'due'), v => plu(v, ckt('commande', 'order')))) + tileD(ckt('Encaissement', 'Payments'), pct(paid / (all || 1) * 100), small1(ckt(`de ${cash0(all)}`, `of ${cash0(all)}`)), barC([[ckt('Encaissé', 'Paid'), paid, cash0(paid)], [ckt('À encaisser', 'To be paid'), all - paid, cash0(all - paid), 'flag:pay', 'warn']], all)); }],
    ],
  };
}
const cutOf = r => { const p = recd('product', r.product); return p?.price && r.price !== '' ? Math.max(0, (1 - r.price / p.price) * 100) : 0; };

/* ---------- a product: photo, price, margin and stock, then its variants, orders and movements ---------- */
const recBtn = (k, r, p, t, sub, end) => lineB(BYKEY[k], r, p, t, sub, end), more1 = (k, f) => btnS(`cnew:${BYKEY[k].name}|${f}`, T('Add'), 'soft', 'plus');
if (COMMERCE) {
  PARTS.top.product = (d, r) => {
    const p = promoOf(r.name), m = marginOf(r), k = levelOf(r), v = varsOf(r.name).length;
    return `<div class="fhero">${asksOf(r)}<div class="phero">${pic(d, r, 'big', r.title)}<div><p class="prc">${r.price === '' ? `<span class="mut1">${ckt('Prix à définir', 'Price to set')}</span>` : `<b>${cash(priceNow(r))}</b>`}${p ? `<s>${cash(r.price)}</s>` : ''}</p><p class="mut1">${p ? `<button class="lk2" data-a="${h(opens('product_promo', p))}">${h(p.title)}</button>${p.ends ? ' ' + ckt(`jusqu’au ${dates(p.ends)}`, `until ${dates(p.ends)}`) : ''}` : r.price === '' ? '' : ckt(`TTC, TVA ${numF(+r.vat || 0, 1)} %`, `VAT ${numF(+r.vat || 0, 1)}% included`)}</p>
    <div class="fgs">${r.cost === '' ? '' : fig(ckt('Coût', 'Cost'), cash(r.cost), ckt('hors taxe', 'before VAT'))}${m === null ? '' : fig(ckt('Marge', 'Margin'), pct(m), ckt('sur le prix HT', 'of the price before VAT'), m < 30 ? 'warn' : '')}${BYKEY.orders ? fig(ckt('Vendus', 'Sold'), numF(soldOf(r.name)), ckt('en 30 jours', 'in 30 days')) : ''}${k === 'free' ? fig(ckt('Stock', 'Stock'), h(r['%level'])) : fig(ckt('Stock', 'Stock'), r.stock === '' ? '?' : numF(r.stock), k === 'none' || k === 'out' ? r['%level'] : r.reorder_at === '' ? '' : ckt(`seuil ${r.reorder_at}`, `level ${r.reorder_at}`), { low: 'warn', out: 'bad' }[k] || '')}</div>${k === 'free' ? '' : `<div class="rowb">${btnS('stk:count', ckt('Compter', 'Count'), 'soft', 'clipboard-check')}${k === 'none' ? '' : btnS('stk:adjust', ckt('Ajuster le stock', 'Adjust the stock'), 'soft', 'arrow-right-left')}${v ? `<small class="mut1">${ckt(`réparti sur ${plu(v, 'variante')}`, `over ${plu(v, 'variant')}`)}</small>` : ''}</div>`}</div></div></div>`;
  };
  PARTS.tail.product = (d, r) => {
    const vs = varsOf(r.name), cs = recs('product_combo').filter(c => c.combo === r.name), ms = recs('stock_move').filter(m => m.product === r.name).sort((a, b) => b._c - a._c).slice(0, 6), os = recs('orders').filter(o => o.product === r.name || linesOf(o).some(l => l.product === r.name)).sort((a, b) => madeOn(b).localeCompare(madeOn(a))).slice(0, 4), qty = o => sumOf(linesOf(o).filter(l => l.product === r.name), l => l.quantity === '' ? 1 : l.quantity) || 1;
    return ideasSect(d, r) + (isGoods(r) && BYKEY.product_variant ? sect(BYKEY.product_variant.plural, vs.length ? lines(vs.map(v => recBtn('product_variant', v, '', v.title, h(v.sku), `<em>${v.stock === '' ? '' : `${numF(v.stock)} ${ckt('en stock', 'in stock')}`}</em><b>${v.price === '' && r.price === '' ? '' : cash(v.price === '' ? r.price : v.price)}</b>`))) : `<p class="hint">${ckt('Un seul modèle, sans variante.', 'One model, no variant.')}</p>`, more1('product_variant', 'product')) : '')
      + (keyIn('product', r, 'product_type') === 'combo' && BYKEY.product_combo ? sect(ckt('Le client choisit', 'The customer chooses'), [...grouped(cs, c => c.title)].map(([g, l]) => `<div class="cbo"><b>${h(g)}</b><div>${l.map(c => { const q = recd('product', c.product); return q ? `<button data-a="${h(opens('product', q))}">${pic(BYKEY.product, q)}<span>${h(q.title)}</span>${c.extra ? `<small>+ ${cash(c.extra)}</small>` : ''}</button>` : ''; }).join('')}</div></div>`).join('') || `<p class="hint">${ckt('Aucun choix pour l’instant.', 'No choice yet.')}</p>`, more1('product_combo', 'combo')) : '')
      + (os.length ? sect(ckt('Dernières commandes', 'Latest orders'), lines(os.map(o => recBtn('orders', o, '', o.title, h(custOf(o)), `${badge(BYKEY.orders, o.stage)}<b>× ${numF(qty(o))}</b>`)))) : '')
      + (ms.length ? sect(BYKEY.stock_move.plural, `<div class="rl mv">${ms.map(m => `<div><span>${h(m.reason)}<small>${h([agoL(m._c), m.document].filter(Boolean).join(', '))}</small></span><b class="${m.quantity < 0 ? 'neg' : 'pos'}">${m.quantity > 0 ? '+' : m.quantity < 0 ? '−' : ''} ${numF(Math.abs(m.quantity), 2)}</b></div>`).join('')}</div>`) : '');
  };
  /* count or adjust: one more movement, never a figure written over another */
  A.stk = (op, el, about) => guard(r => {
    const vs = varsOf(r.name), all = VARS.get(r.name) || [], count = op === 'count', pick = all.length > 1;
    dlg(count ? ckt('Compter le stock', 'Count the stock') : ckt('Ajuster le stock', 'Adjust the stock'), `<p>${h(r.title)}${r.stock === '' ? '' : `, ${numF(r.stock)} ${ckt('en stock aujourd’hui', 'in stock today')}`}</p>${pick ? `<label class="fd"><span>${h(BYKEY.product_variant.name)}</span><span class="qf sel w"><select id="stv">${all.map(v => `<option value="${h(v.name)}">${h(v.title)}${v.stock === '' ? '' : ` (${numF(v.stock)})`}</option>`).join('')}</select>${ic('chevrons-up-down', 14)}</span></label>` : ''}<label class="fd"><span>${count ? ckt('Quantité comptée', 'Quantity counted') : ckt('À ajouter, ou à retirer avec un moins', 'To add, or to take off with a minus sign')}</span><input class="in" id="stq" type="number" step="any" data-op="${count ? 'count' : 'adjust'}" value="${about?.n ?? ''}"></label><label class="fd"><span>${ckt('Motif', 'Reason')}</span><input class="in" id="stw" value="${h(about?.why || (count ? ckt('Comptage', 'Count') : ''))}" placeholder="${ckt('Par exemple : casse, réception', 'For example: broken, delivery received')}"></label>`, btnS('close', T('Cancel')) + btnS('stkok', T('Save'), 'dark'), 'sm'); $('#stq').focus();
  });
  let CELLS = [];
  document.addEventListener('change', e => { if (e.target.id === 'stv') { CELLS = []; $('#stc')?.closest('label').remove(); } });
  A.stkok = async () => {
    const q = $('#stq'), op = q.dataset.op, n = q.value === '' ? NaN : +q.value, w = $('#stw').value.trim(), r = live(); if (Number.isNaN(n) || (op === 'count' ? n < 0 : !n)) { toast(ckt('Écris un nombre.', 'Type a number.')); return q.focus(); } if (!w) { toast(ckt('Écris le motif.', 'Type the reason.')); return $('#stw').focus(); }
    const v = $('#stv')?.value, at = CELLS[$('#stc')?.value], x = await api('POST', '/stock', { db: DB, op, ...(v ? { variant: real(v) } : { product: real(r.name) }), ...(at ? { warehouse: at.warehouse, lot: at.lot } : {}), quantity: n, reason: w });
    /* it is in several places or lots: the person says which one, and nothing typed is lost */
    if (x.error === 'which_place') { CELLS = x.cells; $('#stc')?.closest('label').remove(); q.closest('label').insertAdjacentHTML('beforebegin', `<label class="fd"><span>${ckt('Où', 'Where')}</span><span class="qf sel w"><select id="stc">${CELLS.map((c, i) => `<option value="${i}">${h([c.place, c.lot_title].filter(Boolean).join(', '))} (${numF(c.quantity)})</option>`).join('')}</select>${ic('chevrons-up-down', 14)}</span></label>`); toast(ckt('Ce produit est à plusieurs endroits : dis lequel.', 'This product is in several places: say which one.')); return $('#stc').focus(); }
    if (!x.ok) return toast(why(x)); A.close(); await watch(); toast(ckt('Stock enregistré', 'Stock saved'));
  };

  /* ---------- an order: where it stands, its lines, its total ---------- */
  const NEXT = { new: ['paid', ckt('Marquer payée', 'Mark as paid'), 'credit-card'], paid: ['packed', ckt('Marquer préparée', 'Mark as packed'), 'package'], packed: ['shipped', ckt('Marquer expédiée', 'Mark as shipped'), 'truck'], shipped: ['delivered', ckt('Marquer livrée', 'Mark as delivered'), 'circle-check'] };
  PARTS.top.orders = (d, r) => {
    const c = recd('contact', r.contact), l = linesOf(r), nx = NEXT[stageOf(r)], done = isGone(r) || !counts(r), n = c ? recs('orders').filter(o => o.contact === c.name && counts(o)) : [], total = orderSum(r), rate = l.length ? sumOf(l, x => { const v = +(recd('product', x.product)?.vat || 0), a = (x.quantity === '' ? 1 : x.quantity) * (x.price || 0); return a - a / (1 + v / 100); }) : 0;
    const one = x => { const p = recd('product', x.product), q = x.quantity === '' ? 1 : +x.quantity, low = p && !done && isGoods(p) && p.stock !== '' && p.stock < q, v = recd('product_variant', x.variant); return `<div>${pic(BYKEY.product, p)}<span>${p ? `<button class="lk2" data-a="${h(opens('product', p))}">${h(x.title)}</button>` : h(x.title)}<small class="${low ? 'bad1' : ''}">${low ? ckt(`Il en reste ${numF(p.stock)}`, `${numF(p.stock)} left`) : h(v?.sku || p?.sku || '')}</small></span>${done ? `<em>× ${numF(q, 2)}</em>` : `<span class="qt"><button data-a="qty:${h(x.name)}|-1" aria-label="${ckt('Retirer un article', 'One item fewer')}">${ic('minus', 14)}</button><b>${numF(q, 2)}</b><button data-a="qty:${h(x.name)}|1" aria-label="${ckt('Ajouter un article', 'One more item')}">${ic('plus', 14)}</button></span>`}<b class="pr">${cash(q * (x.price || 0))}</b></div>`; };
    return `<div class="fhero">${asksOf(r)}${steps(d, r)}${counts(r) ? '' : `<p class="mut1">${h(r.stage)}</p>`}<div class="ohd">${c ? `<button class="who1" data-a="${h(opens('contact', c))}">${face(c[BYKEY.contact.title], 'lg')}<span><b>${h(c[BYKEY.contact.title])}</b><small>${h([c.city, plu(n.length, ckt('commande', 'order')), cash0(sumOf(n, orderSum))].filter(Boolean).join(', '))}</small></span></button>` : `<p class="hint">${ckt('Choisis un client plus bas.', 'Choose a customer below.')}</p>`}<span class="sp"></span>${nx ? btnS('ostage:' + nx[0], nx[1], 'dark', nx[2]) : ''}</div>
    ${BYKEY.order_line ? `<div class="ol">${l.map(one).join('') || `<p class="hint">${r.product ? h(titleOf(BYKEY.product?.name, r.product)) : ckt('Aucun article.', 'No item.')}</p>`}${done ? '' : `<button class="ka" data-a="lineAdd" aria-haspopup="menu">${ic('plus')}${ckt('Ajouter un article', 'Add an item')}</button>`}<dl><div><dt>${ckt('Livraison', 'Delivery')}</dt><dd>${r.shipping ? cash(r.shipping) : ckt('Offerte', 'Free')}</dd></div><div class="tot"><dt>${ckt('Total TTC', 'Total')}</dt><dd>${cash(total)}</dd></div>${rate ? `<div class="mut1"><dt>${ckt('Dont TVA', 'VAT included')}</dt><dd>${cash(rate)}</dd></div>` : ''}</dl></div>` : ''}</div>`;
  };
  PARTS.tail.orders = (d, r) => { const l = recs('orders').filter(o => r.contact && o.contact === r.contact && o.name !== r.name).sort((a, b) => madeOn(b).localeCompare(madeOn(a))).slice(0, 4); return ideasSect(d, r) + (l.length ? sect(ckt('Autres commandes de ce client', 'Other orders of this customer'), lines(l.map(o => recBtn('orders', o, '', o.title, dates(madeOn(o)), `${badge(d, o.stage)}<b>${cash(orderSum(o))}</b>`)))) : ''); };
  /* the total of an order with lines is worked out by the base: it is read, not typed */
  PARTS.field['orders.value'] = (d, f, r) => linesOf(r).length ? `<div class="fd"><span>${h(f.l)}</span><p class="rov">${cash(orderSum(r))}</p></div>` : null;
  /* what orders about to leave need and the stock does not have: [title, needed, in stock] */
  const shortOf = l => { const m = new Map(); l.flatMap(linesOf).forEach(x => { const p = recd('product', x.product), v = recd('product_variant', x.variant), at = v && v.stock !== '' ? v : p; if (!p || !isGoods(p) || at.stock === '') return; const e = m.get(at) || [x.title, 0, at.stock]; e[1] += x.quantity === '' ? 1 : +x.quantity; m.set(at, e); }); return [...m.values()].filter(([, q, n]) => q > n); };
  let GO = null;
  PARTS.hold.orders = (l, go) => {
    const d = BYKEY.orders, out = ['shipped', 'delivered'].map(k => optOf(d, 'stage', k)), s = shortOf(l.filter(([r, v]) => !isGone(r) && out.includes(v.stage)).map(([r]) => r)); if (!s.length) return false;
    GO = go; dlg(ckt('Il manque du stock', 'Not enough stock'), `<p>${ckt('Si tu expédies quand même, le stock passe sous zéro.', 'If you ship anyway, the stock goes below zero.')}</p><div class="rl">${s.map(([t, q, n]) => `<div><span>${h(t)}</span><b>${ckt(`Il en faut ${numF(q, 2)}, stock : ${numF(n, 2)}`, `${numF(q, 2)} needed, ${numF(n, 2)} in stock`)}</b></div>`).join('')}</div>`, btnS('close', T('Cancel')) + btnS('oforce', ckt('Expédier quand même', 'Ship anyway'), 'dark'), 'sm'); return true;
  };
  A.oforce = () => { const go = GO; GO = null; A.close(); go?.(); };
  A.ostage = k => guard(r => {
    const d = D(); if (k !== 'paid' && !linesOf(r).length && !r.product) return toast(ckt('Ajoute d’abord un article.', 'Add an item first.')); const s = optOf(d, 'stage', k);
    const go = () => { const u = snap([d]); change(d, r, { stage: s, ...(k === 'shipped' && !r.shipped_on && fld(d, 'shipped_on') ? { shipped_on: day(0) } : {}) }); draw(); toast(`${r.title} : ${s}`, u); }; if (!PARTS.hold.orders([[r, { stage: s }]], go)) go();
  });
  A.qty = a => guard(() => { const [id, n] = a.split('|'), d = BYKEY.order_line, x = rowOf(d, id); if (!x) return; const u = snap([d]), q = (x.quantity === '' ? 1 : +x.quantity) + +n; if (q > 0) change(d, x, { quantity: q }); else d.rows = d.rows.filter(y => y !== x); draw(); if (q <= 0) toast(ckt('Article retiré', 'Item taken off'), u); });
  A.lineAdd = (_, el) => guard(r => { const has = new Set(linesOf(r).filter(x => !x.variant).map(x => x.product)), l = recs('product').filter(p => isLive(p) && !has.has(p.name)); pop(el, l.flatMap(p => { const v = varsOf(p.name); return (v.length ? v.filter(y => !linesOf(r).some(x => x.variant === y.name)) : [null]).map(y => `<button class="mi" data-a="lineOk:${h(p.name)}|${h(y?.name || '')}">${pic(BYKEY.product, p)}<span>${h(p.title)}${y ? `, ${h(y.title)}` : ''}</span><small>${p.price === '' ? '' : cash(y && y.price !== '' ? y.price : priceNow(p))}</small></button>`); }).join('') || `<p class="hint">${ckt('Aucun autre produit en vente.', 'No other product for sale.')}</p>`, { w: 340, cls: 'scroll' }); });
  A.lineOk = a => { const [p, v] = a.split('|'), x = recd('product', p), y = recd('product_variant', v), pr = y && y.price !== '' ? y.price : priceNow(x); closePop(); put(BYKEY.order_line, { title: x.title + (y ? `, ${y.title}` : ''), order: S.name, product: p, ...(y ? { variant: v } : {}), quantity: 1, price: pr }); draw(); };

  /* ---------- the home pages ---------- */
  const P = 'product', O = 'orders', month = l => l.filter(r => counts(r) && madeOn(r) >= day(-29)), lvl = k => l => l.filter(r => isLive(r) && levelOf(r) === k).length;
  Object.assign(PANELS, {
    selling: figure(P, ckt('Produits en vente', 'Products for sale'), l => numF(l.filter(isLive).length), l => plu(l.filter(r => stateOf(r) === 'draft').length, ckt('brouillon', 'draft')), [['status', '=', 'live']], 'gallery'), stock_value: figure(P, ckt('Valeur du stock', 'Stock value'), l => cash0(sumOf(l, r => Math.max(0, r.stock) * r.cost)), () => ckt('au coût hors taxe', 'at cost, before VAT')),
    low: figure(P, ckt('Stock bas', 'Low stock'), l => numF(lvl('low')(l)), () => ckt('au seuil ou dessous', 'at the level or under'), [['%level', '=', 'low'], ['status', '=', 'live']]), out: figure(P, ckt('Ruptures', 'Out of stock'), l => numF(lvl('out')(l)), () => ckt('à racheter', 'to buy again'), [['%level', '=', 'out'], ['status', '=', 'live']]),
    restock: [ckt('À racheter', 'To buy again'), 2, () => lines(recs(P).filter(needOf).sort((a, b) => a.stock - b.stock).slice(0, 6).map(r => recBtn(P, r, pic(BYKEY.product, r), r.title, h(ckt(`Seuil ${r.reorder_at || 0}, ${plu(soldOf(r.name), 'vendu')} en 30 jours`, `Level ${r.reorder_at || 0}, ${numF(soldOf(r.name))} sold in 30 days`)), stockBar(r)))), [P]],
    best: [ckt('Meilleures ventes, 30 jours', 'Best sellers, 30 days'), 2, () => lines(recs(P).filter(r => soldOf(r.name)).sort((a, b) => soldOf(b.name) - soldOf(a.name)).slice(0, 6).map(r => recBtn(P, r, pic(BYKEY.product, r), r.title, r.price === '' ? '' : cash(priceNow(r)), `<b>${plu(soldOf(r.name), ckt('vendu', 'sold'), ckt('vendus', 'sold'))}</b>`))), [P, O]],
    month: figure(O, ckt('Ventes, 30 jours', 'Sales, 30 days'), l => cash0(sumOf(month(l), orderSum)), l => plu(month(l).length, ckt('commande', 'order'))), basket: figure(O, ckt('Panier moyen', 'Average basket'), l => cash0(avgOf(month(l).map(orderSum))), () => ckt('par commande', 'per order')),
    new: figure(O, ckt('Nouvelles', 'New'), l => numF(l.filter(r => stageOf(r) === 'new').length), () => ckt('en attente de paiement', 'waiting for payment'), [['stage', '=', 'new']]), late: figure(O, ckt('En retard', 'Late'), l => numF(l.filter(lateO).length), () => ckt('livraison dépassée', 'past their delivery date'), [['!late', 'flag', '']]),
    to_ship: [ckt('À expédier', 'To ship'), 2, () => lines(recs(O).filter(r => ['paid', 'packed'].includes(stageOf(r))).sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9'))).slice(0, 7).map(r => recBtn(O, r, face(custOf(r)), custOf(r) || r.title, `${h(r.title)}${r.due ? `, <span class="${lateO(r) ? 'bad1' : ''}">${relDay(r.due)}</span>` : ''}`, `${badge(BYKEY.orders, r.stage)}<b>${cash(orderSum(r))}</b>`))), [O]],
    weeks: [ckt('Ventes par semaine', 'Sales by week'), 2, () => { const w = byWeek((a, b) => sumOf(recs(O).filter(r => counts(r) && madeOn(r) >= a && madeOn(r) <= b), orderSum)), mx = Math.max(1, ...w.map(x => x[1])); return `<div class="wk">${w.map(([t, v, s], i) => `<div title="${spoken([[t, v]], cash0)}"><em>${cash0(v)}</em><i style="height:${Math.max(2, v / mx * 100)}%" class="${i === 5 ? 'now' : ''}"></i><span>${h(i === 5 ? t : s)}</span></div>`).join('')}</div>`; }, [O]],
  });
}
