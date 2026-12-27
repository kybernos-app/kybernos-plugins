/* kybernos-db screens: the sample data of an app. One button puts made-up rows in, the same one takes them out (modules/sample-data.mjs does the work, all of it or nothing).
   It stands in the sidebar while the app has nothing of its own, or as long as samples are there; then it is only in the menus, so that it never sits in the way of real work. */
{
  const smkt = (fr, en) => kt(fr, en);
  const here = () => SMP?.of[APP.id] || 0, can = () => SMP !== null && !APP.solo && SMP.on.includes(APP.id);
  /* the first table of the app: what somebody works with; the months of the books make themselves, so the payments answer for them */
  const own = () => { const k = APP.side.flatMap(x => x.length === 1 ? [x[0]] : []).find(x => BYKEY[x]); return BYKEY[k === 'period' ? 'payment' : k]?.rows || []; };
  const label = () => here() ? smkt('Retirer les exemples', 'Remove the samples') : smkt('Charger des exemples', 'Load sample data');
  let busy = false;
  const tip = () => here() ? smkt('Des données d’exemple sont affichées dans cette app', 'Sample data is shown in this app') : smkt('Remplir cette app avec des données inventées, faciles à retirer', 'Fill this app with made-up data, easy to remove');
  const button = cls => `<button class="${cls}" data-a="${here() ? 'smpout' : 'smpin'}" aria-label="${h(label())}"${busy ? ' disabled' : ''}>${ic(here() ? 'trash-2' : 'layers')}<span>${label()}</span></button>`;
  const side = drawSide; drawSide = () => { side(); if (can() && (here() || !own().some(r => !r._smp))) $('#side .sf')?.insertAdjacentHTML('beforebegin', `<div class="smp${here() ? ' on' : ''}">${button('si')}</div>`); };
  PARTS.empty = () => can() && !here() ? button('bt soft') : '';
  /* the menus: under the name of the app, and beside « Add » */
  let menus = false;
  PARTS.after.push(() => { if (menus) return; menus = true; Object.assign(TIPS, { smpin: tip, smpout: tip }); for (const k of ['appmenu', 'addmore']) { const was = A[k]; if (was) A[k] = (a, el) => { was(a, el); if (can()) $('#pop')?.insertAdjacentHTML('beforeend', '<hr>' + mi(here() ? 'trash-2' : 'layers', label(), here() ? 'smpout' : 'smpin')); }; } });
  const send = async op => {
    if (busy) return null; busy = true; closePop(); drawSide();
    const r = await api('POST', '/module', { op, db: DB, id: APP.id }); busy = false;
    if (!r.ok) { drawSide(); toast((op === 'sample' ? smkt('Exemples pas chargés : ', 'Samples not loaded: ') : smkt('Exemples pas retirés : ', 'Samples not removed: ')) + why(r)); return null; }
    // an open sample is about to go: back to the list
    if (op === 'unsample' && S.page === 'doc' && S.name && live()?._smp) Object.assign(S, { name: null, peek: false, dirty: false, draft: null });
    await reread(); return r;
  };
  Object.assign(REFUSALS, {
    sample_there: smkt('elles sont déjà là', 'they are already there'), sample_gone: smkt('il n’y en a plus', 'there are none left'), no_sample: smkt('cette app n’en a pas', 'this app has none'),
    real_money: smkt('il y a déjà de vraies factures ou de vrais paiements ici, et des exemples fausseraient la TVA', 'there are real invoices or payments here, and samples would change the VAT'),
  });
  const out = async () => { const r = await send('unsample'); if (r) { const n = r.kept.length; toast(n ? smkt(`Exemples retirés. ${n + (n > 1 ? smkt(' fiches gardées', ' records kept') : smkt(' fiche gardée', ' record kept'))}, car tes propres données en ont besoin : ${r.kept.slice(0, 3).map(k => k.title).join(', ')}`, `Samples removed. ${plu(n, 'record')} kept, because your own data needs ${n > 1 ? 'them' : 'it'}: ${r.kept.slice(0, 3).map(k => k.title).join(', ')}`) : smkt('Exemples retirés. Tes données n’ont pas changé.', 'Samples removed. Your data did not change.')); } };
  A.smpin = async () => { if (S.dirty) return toast(smkt('Enregistre d’abord ce que tu écris.', 'Save what you are writing first.')); const r = await send('sample'); if (r) toast(smkt(`${r.rows + (r.rows > 1 ? smkt(' lignes d’exemple ajoutées', ' sample rows added') : smkt(' ligne d’exemple ajoutée', ' sample row added'))}. Tout s’enlève en un clic.`, `${plu(r.rows, 'sample row')} added. One click removes them all.`), out); };
  A.smpout = () => dlg(smkt('Retirer les exemples ?', 'Remove the samples?'), `<p>${smkt('Toutes les données d’exemple de cette app partent, avec les changements que tu y as faits.', 'All the sample data of this app goes, with the changes you made to it.')}</p><p>${smkt('Tes propres données restent. Un exemple dont elles ont besoin, comme un client choisi dans une vraie commande, est gardé.', 'Your own data stays. A sample it needs, such as a customer chosen in a real order, is kept.')}</p>`,
    `<button class="bt soft" data-a="close">${T('Cancel')}</button><button class="bt dark" data-a="smpout2">${smkt('Retirer', 'Remove')}</button>`);
  A.smpout2 = () => { A.close(); out(); };
}
