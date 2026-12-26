/* kybernos-db screens: Expenses (modules/expenses.json), and the door every document comes in by: a photo or a PDF is kept by the host, read there (agent/documents.mjs), and its fields are filled here for a person to check. What somebody typed
   is never replaced, and nothing that was read is approved by itself. The invoices to pay (Invoicing) come in by the same door. */
const mxkt = (fr, en) => kt(fr, en);
if (MAPP) {
  const { M, T: rowsT, get, blank, r2, act, openMade, up, date, monthT, eur, btn, strip, note, link, line, state, who, todo, todos, textF, lock, st, paysHtml, payDlg } = MO;
  /* the tables are not there yet when this file is read: only `start` brings them */
  const docks = () => ['expense', 'supplier_invoice'].filter(k => BYKEY[k]), F1 = (k, f) => held(BYKEY[k]).find(x => x.k === f), N1 = (k, f) => F1(k, f)?.n, FILES = { expense: 'receipt', supplier_invoice: 'files' };
  const AT = { expense: { title: 'title', total: 'amount', vat: 'vat', date: 'date' }, supplier_invoice: { title: 'title', total: 'total', vat: 'vat', date: 'issue_date', due_date: 'due_date' } };
  const inK = (k, f, v) => { const x = F1(k, f); return x?.keys ? optOf(BYKEY[k], x.n, v) : v; }, sure1 = () => S.page === 'doc' && docks().includes(D()?.key) ? D().key : '';

  /* ---------- the reading: `RD` is about the form that is open, `RL` about several documents dropped together ---------- */
  let RD = null, RL = null;
  const shot = f => new Promise(ok => { if (!/^image\//.test(f.type)) return ok(''); const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ok(''); r.readAsDataURL(f); });
  const readF = async (f, object) => {
    const k = object || docks()[0], up1 = await api('POST', '/upload' + qs({ object: k, field: FILES[k], name: f.name, type: f.type || 'application/octet-stream' }), f); if (!up1.ok) return { ok: false, x: up1 };
    const x = await api('POST', '/scan', { db: DB, hash: up1.file.hash, ...(object ? { object } : {}) }); return { ok: x.ok, x, file: up1.file };
  };
  /* the supplier of an invoice is the one contact of that name, and nobody when two could be meant */
  const sellerOf = name => { const n = flat(name || '').trim(), l = n ? recs('contact').filter(c => { const m = flat(c[BYKEY.contact.title] || '').trim(); return m && (m === n || m.length > 3 && n.includes(m) || n.length > 3 && m.includes(n)); }) : []; return l.length === 1 ? l[0].name : ''; };
  const whyR = x => ['no_reader', 'unread', 'broken', 'pdf', 'picture', 'unknown'].includes(x.error) ? { no_reader: mxkt('Aucun lecteur d’images n’est allumé sur cet ordinateur (Modèles locaux).', 'No reader of pictures is on in this computer (Local models).') }[x.error] || mxkt('Le texte n’est pas lisible.', 'The words cannot be read.') : up(why(x)) + '.';
  const fill = (k, d, x) => {
    const by = {}, ask = {}, row = { ...x.row }; if (k === 'supplier_invoice' && !row.contact) row.contact = sellerOf(x.seller);
    Object.entries(row).forEach(([f, v]) => { const n = N1(k, f); if (!n || blank(v) || f === 'doubt') return; if (blank(d[n]) || f === 'paid_with' && !RD?.typed.has(n)) { d[n] = inK(k, f, v); by[n] = 1; } });
    (x.doubts || []).forEach(q => { const n = N1(k, AT[k][q]); if (n) ask[n] = blank(d[n]) ? mxkt('pas trouvé', 'not found') : mxkt('à vérifier', 'to check'); }); if (k === 'supplier_invoice' && blank(d[N1(k, 'contact')])) ask[N1(k, 'contact')] = x.seller ? mxkt(`lu : ${x.seller}`, `read: ${x.seller}`) : mxkt('pas trouvé', 'not found');
    d[N1(k, 'doubt')] = x.doubt || ''; return { by, ask };
  };
  async function scanInto(f, k) {
    const s = RD = { d: S.draft, k, st: 'read', name: f.name, img: '', by: {}, ask: {}, typed: RD?.d === S.draft ? RD.typed : new Set() }; draw(); shot(f).then(u => { s.img = u; if (RD === s) draw(); });
    const r = await readF(f, k); if (RD !== s || S.draft !== s.d) return; s.st = r.ok ? 'done' : 'no'; S.dirty = true;
    if (r.file) { const n = N1(k, FILES[k]); (s.d[n] ||= []).push(r.file); } if (!r.ok) { s.why = r.file ? whyR(r.x) : up(why(r.x)) + '.'; s.kept = !!r.file; return draw(); }
    Object.assign(s, fill(k, s.d, r.x), { twin: r.x.twin }); draw(); if (innerWidth > 760) $('#f_' + (Object.keys(s.ask)[0] || BYKEY[k].title))?.focus({ preventScroll: true });
  }
  /* one document opens the form, filled in; several make one record each, all to be approved */
  async function take(l) {
    l = [...l]; const no = l.filter(f => !/^image\/|pdf$/.test(f.type)); l = l.filter(f => !no.includes(f)); if (!l.length) return toast(mxkt('Dépose une photo ou un PDF.', 'Drop a photo or a PDF.'));
    const here = sure1(); if (l.length === 1) { if (S.name === '*' && here) return scanInto(l[0], here); if (S.dirty) return toast(T('Save the record first')); if (RL?.on) return; return one1(l[0], here); }
    if (S.dirty) return toast(T('Save the record first')); if (RL?.on) return toast(mxkt('Attends la fin de la lecture en cours.', 'Wait for the reading to end.'));
    const s = RL = { on: true, n: l.length, at: 0, made: 0, left: no.map(f => [f.name, mxkt('ni une photo, ni un PDF', 'not a photo nor a PDF')]) }; go({ dt: BYKEY[here || 'expense']?.name || BYKEY[docks()[0]].name, view: 'list' }, 1);
    for (const f of l) {
      s.name = f.name; draw(); const r = await readF(f, here === 'expense' && BYKEY.supplier_invoice ? '' : here); s.at++; const x = r.x;
      if (!r.ok) s.left.push([f.name, r.file ? whyR(x) : up(why(x)) + '.']); else if (x.twin) s.left.push([f.name, mxkt('déjà enregistré', 'already here'), x.object, x.twin.id]);
      else { const row = { ...x.row, [FILES[x.object]]: [r.file] }; if (x.object === 'supplier_invoice') row.contact = sellerOf(x.seller); if (blank(row.title)) row.title = f.name.replace(/\.\w+$/, ''); if (x.object === 'supplier_invoice' && !row.contact) { s.left.push([f.name, mxkt(`facture de ${x.seller || 'quelqu’un'}, qui n’est pas dans tes contacts. Dépose-la seule pour choisir le fournisseur`, `invoice from ${x.seller || 'somebody'}, who is not in your contacts. Drop it alone to choose the supplier`)]); continue; }
        const w = await api('POST', '/write', { db: DB, object: x.object, op: 'create', values: row }); if (w.ok) { s.made++; if (x.object === 'supplier_invoice' && here !== 'supplier_invoice') s.bills = (s.bills || 0) + 1; await watch(); } else s.left.push([f.name, up(why(w)) + '.']); }
    }
    s.on = false; calc(); draw(); if (!s.left.length) { RL = null; draw(); } toast(mxkt(`${plu(s.made, mxkt('document ajouté', 'document'), mxkt('documents ajoutés', 'documents'))}, à valider${s.bills ? `, dont ${plu(s.bills, 'facture')} à payer` : ''}.`, `${plu(s.made, 'document')} added, to approve${s.bills ? `, ${s.bills} of them to pay` : ''}.`));
  }
  /* on a list, the document says which form it opens */
  async function one1(f, here) {
    const s = RL = { on: true, n: 1, at: 0, name: f.name, left: [] }; draw(); const r = await readF(f, here === 'expense' && BYKEY.supplier_invoice ? '' : here); RL = null; if (S.dirty) return; const k = r.ok ? r.x.object : here || docks()[0];
    if (!r.file) { draw(); return toast(up(why(r.x)) + '.'); } go({ dt: BYKEY[k].name, name: '*' }); const q = RD = { d: S.draft, k, st: r.ok ? 'done' : 'no', name: f.name, img: await shot(f), by: {}, ask: {}, typed: new Set(), kept: true, other: r.ok && !!here && k !== here }; S.draft[N1(k, FILES[k])] = [r.file];
    if (r.ok) Object.assign(q, fill(k, S.draft, r.x), { twin: r.x.twin }); else q.why = whyR(r.x); draw(); if (innerWidth > 760) $('#f_' + (Object.keys(q.ask)[0] || BYKEY[k].title))?.focus({ preventScroll: true });
  }
  const pick = many => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*,application/pdf'; i.multiple = many; i.id = 'mfile'; i.hidden = true; i.onchange = () => { const l = [...i.files]; i.remove(); if (l.length) take(l); }; $('#mfile')?.remove(); document.body.append(i); i.click(); };
  A.mpick = () => pick(S.name !== '*'); A.mrlx = () => { RL = null; draw(); }; A.mtwin = a => { const [k, id] = a.split('|'); S.dirty = false; go({ dt: BYKEY[k].name, name: id }, 1); };
  const phone = () => matchMedia('(max-width:760px)').matches, pickB = () => btn('mpick', phone() ? mxkt('Photo ou fichier', 'Photo or file') : mxkt('Choisir', 'Choose'), 'soft', 'paperclip');
  const reading = (name, sub, img) => `<div class="drop on" role="status"><span class="scan go">${img ? `<img src="${img}" alt="">` : ic('file', 26)}</span><div><b>${mxkt('Lecture de', 'Reading')} ${h(name)}</b><small>${sub}</small></div></div>`;
  const dropL = k => RL?.on ? reading(RL.name, RL.n > 1 ? mxkt(`${RL.at + 1} sur ${RL.n}`, `${RL.at + 1} of ${RL.n}`) : mxkt('Marchand, date, montant, TVA', 'Seller, date, amount, VAT')) : RL ? `<div class="unote warn dleft">${ic('info', 17)}<div><b>${mxkt(`${plu(RL.left.length, 'document')} pas ajouté${RL.left.length > 1 ? 's' : ''}`, `${plu(RL.left.length, 'document')} not added`)}</b>${RL.left.map(([n, w, k2, id]) => `<p>${h(n)} : ${h(w)}${id ? ` <button class="lk" data-a="mtwin:${h(k2)}|${h(id)}">${T('Open')}</button>` : ''}</p>`).join('')}</div>${`<button class="ib" data-a="mrlx" aria-label="${T('Close')}">${ic('x')}</button>`}</div>`
    : `<div class="drop">${ic('upload', 24)}<div><b>${k === 'expense' ? mxkt('Dépose tes reçus ici', 'Drop your receipts here') : mxkt('Dépose les factures reçues ici', 'Drop the invoices you received here')}</b><small>${mxkt('Kaby lit chaque document et remplit les champs. Tu vérifies.', 'Kaby reads each document and fills in the fields. You check.')}</small></div><div class="rowb">${pickB()}</div></div>`;
  const dropF = k => {
    const s = RD?.d === S.draft ? RD : null; if (!s) return `<div class="drop">${ic('upload', 24)}<div><b>${k === 'expense' ? mxkt('Dépose un reçu ou une facture', 'Drop a receipt or an invoice') : mxkt('Dépose la facture reçue', 'Drop the invoice you received')}</b><small>${mxkt('Kaby le lit et remplit les champs. Tu peux aussi les remplir toi-même.', 'Kaby reads it and fills in the fields. You can also fill them in yourself.')}</small></div><div class="rowb">${pickB()}</div></div>`;
    if (s.st === 'read') return reading(s.name, mxkt('Marchand, date, montant, TVA', 'Seller, date, amount, VAT'), s.img); const n = Object.keys(s.by).length, q = Object.keys(s.ask).length;
    return `<div class="recp">${s.img ? `<div class="scp"><img src="${s.img}" alt="${mxkt('Ton document', 'Your document')}"></div>` : ''}<div class="rec1">${note(s.st === 'no' ? `<b>${mxkt('Je n’ai pas pu lire ce document.', 'This document could not be read.')}</b> ${h(s.why)} ${s.kept ? mxkt('Il est joint : remplis les champs toi-même.', 'It is attached: fill in the fields yourself.') : ''}` : `<b>${mxkt(`${plu(n, 'champ rempli', 'champs remplis')} depuis ${h(s.name)}.`, `${plu(n, 'field')} filled in from ${h(s.name)}.`)}</b> ${q ? mxkt(`${plu(q, 'point')} à regarder, en orange.`, `${plu(q, 'point')} to look at, in orange.`) : mxkt('Vérifie, puis enregistre.', 'Check, then save.')}${s.other ? ' ' + (k === 'expense' ? mxkt('C’est un reçu : je l’ai rangé dans Dépenses.', 'It is a receipt: it goes to Expenses.') : mxkt('C’est une facture à payer, pas une dépense.', 'It is an invoice to pay, not an expense.')) : ''}`, s.st === 'no' || q ? 'warn' : '', s.st === 'no' || q ? 'info' : 'circle-check')}${s.twin ? note(`${mxkt('Ce document est déjà enregistré :', 'This document is already here:')} <button class="lk" data-a="mtwin:${k}|${h(s.twin.id)}">${h(s.twin.title)}</button>`, 'warn', 'files') : ''}<div class="rowb">${btn('mpick', mxkt('Changer de document', 'Change the document'), 'soft', 'paperclip')}</div></div></div>`;
  };
  PARTS.after.push(() => {
    const k = sure1(), m = $('#main'); m?.setAttribute('data-drop', mxkt('Lâche tes documents ici', 'Drop your documents here')); if (!k) return; const box = html => { const e = document.createElement('section'); e.className = 'fs scz'; e.innerHTML = html; return e; };
    if (!S.name || S.peek && S.name !== '*') { const w = S.view === 'list' && $('.lw'); if (w && !$('.scz', w)) w.prepend(box(dropL(k))); }
    if (S.name === '*') { const w = $('.fb'); if (!w) return; w.prepend(box(dropF(k))); if (RD?.d === S.draft) Object.entries(RD.ask).forEach(([n, t]) => { const e = $(`.fb [data-fd="${n}"]`); if (e) { e.classList.add('ask1'); $('label', e)?.setAttribute('data-ask', t); } }); }
  });
  /* a field somebody corrects is theirs, and is no longer in doubt */
  const mine = e => { const f = e.target.closest?.('[data-fd]'), n = f?.dataset.fd; if (!n || S.name !== '*' || !sure1()) return; RD?.d === S.draft || (RD = null); if (!RD) return; RD.typed.add(n); delete RD.by[n]; if (RD.ask[n]) { delete RD.ask[n]; f.classList.remove('ask1'); if (!Object.keys(RD.ask).length) S.draft[N1(RD.k, 'doubt')] = ''; } };
  document.addEventListener('input', mine); document.addEventListener('change', mine);
  if (['expenses', 'invoicing'].includes(APP.id)) {
    const has = e => [...(e.dataTransfer?.types || [])].includes('Files'), zone = () => sure1() || S.page === 'home' && APP.id === 'expenses';
    addEventListener('dragover', e => { if (!has(e)) return; e.preventDefault(); document.body.classList.toggle('dropa', !!zone()); }); addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropa'); });
    addEventListener('drop', e => { if (!has(e)) return; e.preventDefault(); document.body.classList.remove('dropa'); if (zone()) take(e.dataTransfer.files); });
  }

  /* ---------- an expense, from its receipt to its payment ---------- */
  {
    const exp = id => get('expense', id), own = r => keyIn('expense', r, 'paid_with') === 'own', shut = r => ['repay', 'repaid', 'ok'].includes(st('expense', r)), proof = r => (r[N1('expense', 'receipt')] || []).length > 0;
    lock('expense', ['title', 'amount', 'vat', 'date', 'who', 'paid_with'], shut); { const was = PARTS.field['expense.rebill']; PARTS.field['expense.rebill'] = (d, f, r) => !BYKEY.invoice ? '' : r.billed ? textF(d, f, r) : was?.(d, f, r) ?? null; }
    PARTS.top.expense = (d, r) => {
      const s = st('expense', r), id = r.name, bare = !proof(r), doubt = ['todo', 'incomplete'].includes(s) && String(r.doubt || '').trim(), left = M().expenseLeft(exp(id)), who1 = r.who ? h(r.who) : mxkt('la personne', 'the person');
      const l = { incomplete: [`<b>${mxkt('Il manque le reçu', 'The receipt is missing')}</b><span>${mxkt('Sans lui, la TVA ne se récupère pas.', 'Without it, the VAT is not recovered.')}</span>`, btn('mxbare:' + id, mxkt('Valider sans reçu', 'Approve without it')) + btn('attach:' + N1('expense', 'receipt'), mxkt('Ajouter le reçu', 'Add the receipt'), 'dark', 'paperclip')], todo: [doubt ? `<b>${mxkt('À vérifier :', 'To check:')} ${h(doubt)}</b><span>${mxkt('La lecture du document n’est pas sûre.', 'The reading of the document is not certain.')}</span>` : `<b>${mxkt('À valider', 'To approve')}</b><span class="mut1">${eur(r.amount)}${own(r) ? mxkt(`, à rembourser à ${who1}`, `, to pay back to ${who1}`) : ''}</span>`, btn('mxno:' + id, mxkt('Refuser', 'Refuse')) + btn('mxok:' + id, mxkt('Valider', 'Approve'), 'dark', 'check')],
        repay: [`<b>${mxkt(`${eur(left)} à rembourser à ${who1}`, `${eur(left)} to pay back to ${who1}`)}</b>`, btn('mxre:' + id, mxkt('Rouvrir', 'Open again')) + btn('mxpay:' + id, mxkt('Rembourser', 'Pay back'), 'dark')], repaid: [`<b>${mxkt('Remboursée', 'Paid back')}</b><span class="mut1">${eur(r.amount)}</span>`, ''], ok: [`<b>${mxkt('Validée', 'Approved')}</b><span class="mut1">${mxkt('Payée par la société', 'Paid by the company')}</span>`, r.billed || M().parts('expense', id).length ? '' : btn('mxre:' + id, mxkt('Rouvrir', 'Open again'))], refused: [`<b>${mxkt('Refusée', 'Refused')}</b><span>${h(r.why || '')}</span>`, btn('mxre:' + id, mxkt('Rouvrir', 'Open again'))] }[s] || ['', ''];
      return strip(s === 'incomplete' || doubt || s === 'refused' ? 'changed' : '', l[0], l[1]);
    };
    PARTS.below.expense = (d, r) => (r.billed && recd('invoice', r.billed) ? sect(mxkt('Refacturée au client', 'Billed to the customer'), lines([line('invoice', recd('invoice', r.billed), h(who(r.rebill)), state('invoice', recd('invoice', r.billed)))])) : '') + paysHtml('expense', r, own(r) ? mxkt('Remboursement', 'Paid back') : mxkt('Vue en banque', 'Seen at the bank'));
    A.mxok = async id => { if (await act('expense_ok', { id }, { on: x => { if (x.error === 'no_receipt') { A.mxbare(id); return true; } } })) toast(mxkt('Validée', 'Approved')); };
    A.mxbare = id => dlg(mxkt('Valider sans reçu ?', 'Approve without a receipt?'), `<p>${mxkt('La TVA de cette dépense sera mise à zéro, parce qu’elle ne se récupère pas sans justificatif.', 'The VAT of this expense is set to zero, because it is not recovered without a receipt.')}</p>`, btn('close', T('Cancel')) + btn('mxbare2:' + id, mxkt('Valider sans reçu', 'Approve without it'), 'dark'), 'sm');
    A.mxbare2 = async id => { if (await act('expense_ok', { id, anyway: true })) toast(mxkt('Validée, sans TVA', 'Approved, without VAT')); };
    A.mxno = id => dlg(mxkt('Refuser la dépense', 'Refuse the expense'), `<label class="fd"><span>${mxkt('Motif', 'Reason')}</span><input class="in" id="mxw" placeholder="${mxkt('Par exemple : dépense personnelle', 'For example: personal expense')}"></label>`, btn('close', T('Cancel')) + btn('mxno2:' + id, mxkt('Refuser', 'Refuse'), 'dark'), 'sm');
    A.mxno2 = async id => { if (await act('expense_refuse', { id, why: $('#mxw').value.trim() })) toast(mxkt('Refusée', 'Refused')); };
    A.mxre = async id => { if (await act('expense_reopen', { id })) toast(mxkt('De nouveau à valider', 'To approve again')); };
    /* everything the company owes one person is paid back at once, unless something is unticked */
    A.mxpay = id => { const e = exp(id), l = rowsT('expense').filter(x => x.status === 'repay' && (x.who || '') === (e.who || '')).map(x => ({ k: 'expense', id: x.id, title: x.title, sub: date(x.date), left: M().expenseLeft(x) })).filter(x => x.left > .004); payDlg(mxkt('Rembourser', 'Pay back') + (e.who ? ' ' + e.who : ''), l, l.map(x => x.id), { run: (parts, y) => parts.length && r2(sumOf(parts, p => p.amount)) === y.amount && parts.every(p => r2(p.amount) === r2(l.find(x => x.id === p.id).left)) ? act('expense_repay', { ids: parts.map(p => p.id), date: y.date, method: y.method }) : act('pay', { parts, amount: y.amount, date: y.date, method: y.method }) }); };

    const pend = r => ['todo', 'incomplete'].includes(st('expense', r)), live1 = l => l.filter(r => st('expense', r) !== 'refused'), inM = (r, m) => String(r.date || '').slice(0, 7) === m, now = () => day(0).slice(0, 7), oweBy = l => tally(l.filter(r => st('expense', r) === 'repay'), r => r.who || mxkt('Sans nom', 'No name'), r => M().expenseLeft(exp(r.name)));
    const cats = l => barC(tally(live1(l), r => r.category, r => r.amount).slice(0, 6).map(([t, v]) => [t, v, eur(v), '', '']));
    SMART.expense = { ex: mxkt('repas de plus de 30 €', 'meals over €30'), num: ['amount', 'vat'], dates: { date: 'past' }, cal: 'date', calT: r => `${r.title} ${eur(r.amount)}`, seg: ['status', {}, {}], flags: [['bare', mxkt('Sans reçu', 'No receipt'), /sans recus?|(no|without) (a )?receipts?/, r => !proof(r) && st('expense', r) !== 'refused', 8], ['doubt', mxkt('Lecture à vérifier', 'Reading to check'), /doute\w*|doubt/, r => pend(r) && !!r.doubt, 9], ['bill', mxkt('À refacturer', 'To bill to a customer'), /refactur\w*|to bill/, r => !!r.rebill && !r.billed && st('expense', r) !== 'refused', 6]],
      lead: r => two(h(r.title), h([r.who, r.category].filter(Boolean).join(', '))), show: { amount: v => blank(v) ? '' : `<b class="pr">${eur(v)}</b>`, date: v => v ? dates(v) : '' }, tots: [['sum', mxkt('Total TTC', 'Total'), l => eur(sumOf(live1(l), r => r.amount))], ['vat', mxkt('TVA à récupérer', 'VAT to recover'), l => eur(sumOf(live1(l).filter(proof), r => r.vat))], ['owe', mxkt('À rembourser', 'To pay back'), l => eur(sumOf(oweBy(l), x => x[1])), l => oweBy(l).length]],
      dash: [['spent', mxkt('Ce qui est dépensé', 'What is spent'), l => mxkt(`${eur(sumOf(live1(l).filter(r => inM(r, now())), r => r.amount))} depuis le début du mois.`, `${eur(sumOf(live1(l).filter(r => inM(r, now())), r => r.amount))} since the month began.`), l => tileD(mxkt('Par semaine', 'Each week'), '', '', colC(byWeek((a, b) => sumOf(live1(l).filter(r => r.date >= a && r.date <= b), r => r.amount)), cash0)) + tileD(mxkt('Par catégorie', 'By category'), '', '', cats(l)) + tileD(mxkt('À rembourser', 'To pay back'), '', '', barC(oweBy(l).slice(0, 4).map(([t, v]) => [t, v, eur(v), '', ''])))]] };
    Object.assign(PANELS, {
      mn_ok: figure('expense', mxkt('À valider', 'To approve'), l => String(l.filter(pend).length), l => eur(sumOf(l.filter(pend), r => r.amount)), [['status', 'in', ['todo', 'incomplete']]]),
      mn_back: figure('expense', mxkt('À rembourser', 'To pay back'), l => cash0(sumOf(oweBy(l), x => x[1])), l => plu(oweBy(l).length, mxkt('personne', 'person')), [['status', '=', 'repay']]),
      mn_spent: figure('expense', mxkt('Dépensé ce mois-ci', 'Spent this month'), l => cash0(sumOf(live1(l).filter(r => inM(r, now())), r => r.amount)), () => monthT(now())),
      mn_norec: figure('expense', mxkt('Sans reçu', 'No receipt'), l => String(l.filter(r => st('expense', r) === 'incomplete').length), l => { const v = sumOf(l.filter(r => st('expense', r) === 'incomplete'), r => r.vat); return v ? mxkt(`${eur(v)} de TVA en jeu`, `${eur(v)} of VAT at stake`) : mxkt('tout est là', 'nothing missing'); }, [['status', '=', 'incomplete']]),
      mn_xtodo: [mxkt('À faire', 'To do'), 2, () => todos([
        ...recs('expense').filter(r => st('expense', r) === 'todo').sort((a, b) => a._c - b._c).map(r => todo(opens('expense', r), `${r.title}, ${eur(r.amount)}`, h([r.who, r.date && dates(r.date), r.doubt && mxkt('lecture à vérifier', 'reading to check')].filter(Boolean).join(', ')), r.doubt ? btn(opens('expense', r), mxkt('Vérifier', 'Check')) : btn('mxok:' + r.name, mxkt('Valider', 'Approve')))),
        ...oweBy(recs('expense')).map(([t, v]) => { const r = recs('expense').find(x => st('expense', x) === 'repay' && (x.who || mxkt('Sans nom', 'No name')) === t); return todo(opens('expense', r), mxkt(`Rembourser ${t}`, `Pay ${t} back`), eur(v), btn('mxpay:' + r.name, mxkt('Rembourser', 'Pay back'))); }),
        ...recs('expense').filter(r => st('expense', r) === 'incomplete').map(r => todo(opens('expense', r), mxkt(`Reçu manquant : ${r.title}`, `Receipt missing: ${r.title}`), `${eur(r.amount)}${r.who ? ', ' + h(r.who) : ''}`, btn(opens('expense', r), T('Open')))),
      ], mxkt('Rien à faire.', 'Nothing to do.')), ['expense']],
      mn_cat: [mxkt('Ce mois-ci, par catégorie', 'This month, by category'), 2, () => cats(recs('expense').filter(r => inM(r, now()))), ['expense']],
    });
  }
}
