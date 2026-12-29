/* No database creation, fixture mode or generic record persistence in this module. */
const vStartText = (fr, en) => vt(fr, en);
const vPrivateExit = () => { vClearPrivate(); vClearKit(); };
const vCanKit = () => !VLT.readonly && VLT.status.keySource !== 'env';
const vWaiting = () => {
  const rows = [];
  if (VLT.readonly) return [it('lock', vStartText('Lecture seule', 'Read only'), vStartText('Gère le coffre sur ton ordinateur.', 'Manage the vault on your computer.'))];
  for (const link of VLT.links) if (link.expiresAt > Date.now()) {
    const amount = link.amount ? new Intl.NumberFormat(LANG, { style: 'currency', currency: link.amount.currency }).format(link.amount.value) : '';
    rows.push(it('credit-card', [vStartText('Kaby demande un paiement', 'Kaby asks to pay'), amount].filter(Boolean).join(' · '), [link.shop, vItem(link.itemId)?.name, link.title].filter(Boolean).join(' · '), btnS('vapayment:' + link.requestId, vStartText('Voir le chat', 'Open chat'), 'dark')));
  }
  if (vCanKit() && VLT.notices.kit && !VLT.notices.kit.confirmedAt) rows.push(it('life-buoy', vStartText('Note ton kit de secours', 'Write down your recovery kit'), VLT.notices.kit.shownAt ? vStartText('Sauvegarde non confirmée', 'Backup not confirmed') : vStartText('Garde-le à l’abri, loin de cet ordinateur', 'Keep it safe, away from this computer'), btnS('vakit', vStartText('Vérifier', 'Review'), 'dark')));
  for (const v of MK.recs.sec) {
    const issue = vIssue(v); if (!issue) continue;
    const site = ['login','apikey'].includes(v.kind) && v.status === 'ok';
    const act = v.status !== 'ok' ? opensR('sec', v.id) : (site ? 'vasadd:' : 'vachg:') + v.id;
    rows.push(it(vBox(v, 'sm'), v.name, issue, btnS(act, site ? vStartText('Ajouter un site', 'Add a site') : vStartText('Vérifier', 'Review'))));
  }
  return rows;
};
A.vapayment = async id => {
  const link = VLT.links.find(x => x.requestId === id), fresh = await vCall('pay/links');
  if (!VLT.readonly && link && fresh.links?.some(x => x.requestId === id && x.chat === link.chat && x.expiresAt > Date.now()) && host('__KB_VAULT_PAGE__')?.('chat', [link.chat]) === true) return;
  await vRefresh(); toast(vStartText('Vérifie la demande dans la conversation.', 'Check the request in the chat.'));
};
const vSuggestions = () => VLT.readonly ? [] : (VLT.notices.suggestions || []).filter(s => vItem(s.id) && (s.kind !== 'review-space' || VLT.scopes.workspaces?.some(w => w.id === s.workspace))).map(s => {
  const v = vItem(s.id);
  const age = s.kind === 'review-age', space = s.kind === 'review-space';
  const title = age ? vStartText(`Conserver « ${v.name} » ?`, `Keep “${v.name}”?`) : space ? vStartText(`Limiter « ${v.name} » à un espace ?`, `Limit “${v.name}” to one workspace?`) : vStartText(`Vérifier les accès à « ${v.name} »`, `Review access to “${v.name}”`);
  const detail = age ? vStartText('Aucun usage enregistré depuis au moins un an', 'No recorded use for at least a year') : space ? vStartText(`${s.count} usages enregistrés, tous dans ${vWorkspaceName(s.workspace)}`, `${s.count} recorded uses, all in ${vWorkspaceName(s.workspace)}`) : vStartText(`Équipes autorisées : ${s.count}`, `Teams with access: ${s.count}`);
  return it(vBox(v, 'sm'), title, detail, `<div class="mduo">${btnS('vadismiss:' + s.id, vStartText('Ignorer', 'Dismiss'))}${btnS((age ? 'vareviewage:' : 'vawhoitem:') + s.id, vStartText('Vérifier', 'Review'), 'dark')}</div>`);
});
A.vareviewage = id => vOpen(id, 'set');
A.vadismiss = async id => { if ((await vCall('notices', { op: 'dismiss', id })).ok) await vRefresh(); else toast(vStartText('Refus non enregistré.', 'Not dismissed.')); };
const vWindow = () => MK.recs.use.length >= 500 && MK.recs.use.at(-1).at > Date.now() - 7 * 864e5 ? vStartText('sur les 500 derniers événements', 'in the last 500 events') : vStartText('sur 7 jours', 'in 7 days');
const vWeek = match => VLT.logError ? '—' : numF(MK.recs.use.filter(a => a.at > Date.now() - 7 * 864e5 && match(a)).length);
const vStat = (label, value, note) => [label, 1, () => `<div class="card kpi"><span>${h(label)}</span><strong>${h(value())}</strong><small>${h(note())}</small></div>`, ['sec']];
const vEmptyLog = () => VLT.logError ? vStartText('Journal indisponible.', 'Activity unavailable.') : vStartText('Aucune activité pour l’instant.', 'No activity yet.');
const vPanels = () => Object.assign(PANELS, {
  p1: vStat(T1a('sec'), () => numF(MK.recs.sec.length), () => vStartText('dans ce coffre', 'sealed here')),
  p2: vStat(vStartText('Usages par Kaby', 'Used by Kaby'), () => vWeek(vUsed), vWindow),
  p3: vStat(vStartText('Refus', 'Refused'), () => vWeek(vDenied), vWindow),
  p4: vStat(vStartText('Accès équipe', 'Open to a team'), () => numF(MK.recs.sec.filter(v => v.access?.some(g => g.startsWith('team:'))).length), () => vStartText('sur ', 'of ') + MK.recs.sec.length),
  p5: [vStartText('Derniers usages', 'Last Used'), 2, () => {
    const list = [...VLT.usage.keys()].map(vItem).filter(Boolean).slice(0, 5);
    return list.length ? lines(list.map(v => it(vBox(v, 'sm'), v.name, vAgo(VLT.usage.get(v.id).at), go1, opensR('sec', v.id)))) : `<p class="hint">${VLT.logError ? vEmptyLog() : vStartText('Aucun usage dans le journal.', 'No uses in the activity log.')}</p>`;
  }, ['sec']],
  p6: [T1a('use'), 2, () => MK.recs.use.length ? lines(MK.recs.use.slice(0, 5).map(a => vEventLine(a))) : `<p class="hint">${vEmptyLog()}</p>`, ['sec']]
});
const vStartSteps = () => [
  [vStartText('Importer tes mots de passe', 'Bring your passwords'), vStartText('Depuis Chrome, 1Password ou Bitwarden', 'From Chrome, 1Password or Bitwarden'), vStartText('Choisir le fichier', 'Choose the file'), 'vaimp'],
  [vStartText('Ou ajouter un identifiant', 'Or add one login'), vStartText('Kaby pourra se connecter sans voir le mot de passe', 'Kaby can sign in without seeing the password'), vStartText('Ajouter', 'Add'), 'vanew'],
  vCanKit() ? [vStartText('Note ton kit de secours', 'Write down your recovery kit'), vStartText('Pour retrouver l’accès au coffre', 'To recover access to your vault'), vStartText('Afficher', 'Show it'), 'vakit'] : [vStartText('Vérifier la protection', 'Review protection'), vStartText('Où se trouve la clé', 'Where the key is kept'), vStartText('Voir', 'Review'), 'nav:vsec']
];
const vTop = () => {
  const s = VLT.status; return s.wrongKey || s.locked || !s.available ? 'vlok' : 'home';
};
window.KB_START = async () => {
  document.documentElement.lang = LANG; document.title = APP.name; watchDocTheme();
  $('#main').innerHTML = `<div class="em" role="status">${vStartText('Ouverture du coffre…', 'Opening your vault…')}</div>`;
  await vRead();
  let pageKey = '';
  const tidy = (m, on) => {
    const key = [S.page, S.dt, S.name, TB.k].join('|');
    if (key !== pageKey) { vPrivateExit(); pageKey = key; }
    if (vCatalog && (!on || S.name !== vCatalog.id || TB.k !== 'who')) vAccessReset();
    if (on && (D().key === 'use' || TB.k === 'use')) noName(m);
    if (VLT.readonly && S.page !== 'vlok' && S.page !== 'home' && !$('.vnotice', m)) $('.hd', m)?.insertAdjacentHTML('afterend', `<div class="vnotice">${vStartText('Lecture seule sur ce téléphone', 'Read only on this phone')}</div>`);
  };
  await kitStart({ tables: vTables(), fill: vFill, read: vRead, crumb: (k, n) => k === 'sec' ? vItem(n)?.name : vItem(M('use', n)?.itemId)?.name || '',
    home: { todo: vWaiting, ideas: vSuggestions, panels: vPanels, none: () => !VLT.readonly && !MK.recs.sec.length && !VLT.links.length, board: ['p1','p2','p3','p4','p5','p6'], start: vStartSteps },
    empty: { sec: () => [vStartText('Le coffre est vide.', 'The vault is empty.'), vStartText('Ajouter', 'Add'), VLT.readonly ? '' : 'vanew'], use: () => [vEmptyLog(), vStartText('Voir les éléments', 'See the items'), 'nav:' + T1a('sec', 1)] },
    pins: { sec: ['kind', '#look', '#sort'], use: ['state', 'from', '#sort'] },
    side: [[vStartText('Accueil', 'Home'), 'house', 'home'], [T1a('sec'), 'lock', T1a('sec', 1)], [T1a('use'), 'history', T1a('use', 1)], [vStartText('Navigateur de Kaby', 'Kaby’s Browser'), 'globe', 'vbra'], [vStartText('Sécurité', 'Security'), 'shield-check', 'vsec']],
    make: () => !VLT.readonly && A.vanew(), add: k => k === 'sec' && !VLT.readonly ? btnS('vanew', vStartText('Ajouter', 'Add'), 'dark', 'plus') : '', first: () => ({ page: vTop() }), tidy });
  PANELS.h0[0] = vStartText('À vérifier', 'Waiting for You');
  T1('sec').dview = T1('use').dview = 'list';
  const nav = A.nav, open = A.openRec;
  A.nav = (p, ...args) => nav(vUnavailable() ? 'vlok' : p, ...args);
  A.openRec = (...args) => vUnavailable() ? nav('vlok') : open(...args);
  A.refresh = vRefresh;
  addEventListener('pagehide', vPrivateExit);
  document.addEventListener('visibilitychange', () => { if (document.hidden) vPrivateExit(); else if (!$('#dlg').open && !typing1()) vRefresh(); });
  // Recheck the lock without replacing a form being typed or automatically replaying a write.
  setInterval(async () => {
    if (document.hidden || vUnavailable()) return;
    const seq = VLT.seq, s = await vCall('status');
    if (seq !== VLT.seq) return;
    if (!s.available || s.locked || s.readOnly === true && !VLT.readonly) { vPrivateExit(); A.close(); await vRefresh(); }
    else if ((['home','vsec'].includes(S.page) || S.name && TB.k === 'who') && !$('#dlg').open && !typing1() && !MK.busy && !popAt && !vAccessBusy && !vSecBusy) await vRefresh();
  }, 15000);
  addEventListener('focus', vPollBrowser);
  setInterval(vPollBrowser, 3000);
  draw();
};
