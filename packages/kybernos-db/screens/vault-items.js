/* Item records only receive summaries. Each action goes back to the original Vault route. */
const vItemsText = (fr, en) => vt(fr, en);
const vItemTabs = v => [['use', vItemsText('Aperçu', 'Overview'), vKinds[v.kind]?.[1] || 'lock'], ...(v.kind === 'card' ? [['pay', vItemsText('Paiements', 'Payments'), 'wallet']] : []), ...(v.kind === 'secret' ? [] : [['who', vItemsText('Qui peut l’utiliser', 'Who Can Use It'), 'users']]), ['act', vItemsText('Activité', 'Activity'), 'history'], ['set', vItemsText('Réglages', 'Settings'), 'settings']];
const vFieldLine = (v, field, icon, label) => {
  const button = (action, text, glyph) => `<button class="ib" data-a="${action}:${h(v.id)}|${field}" aria-label="${h(text + ' · ' + label)}">${ic(glyph, 16)}</button>`;
  return it(icon, label, '••••••••••', VLT.readonly ? '' : `<div class="mduo">${button('vasee', vItemsText('Afficher', 'Show'), 'eye')}${button('vacopy', vItemsText('Copier', 'Copy'), 'copy')}</div>`);
};
const vOverview = v => {
  const change = vSecButton('vachg:' + v.id, vItemsText('Modifier', 'Change'), 'soft', 'pencil');
  const line = (...args) => vFieldLine(v, ...args);
  let fields;
  if (v.kind === 'login') fields = [line('username', 'user', vItemsText('Identifiant', 'User name')), line('password', 'key-round', vItemsText('Mot de passe', 'Password')), v.hasTotp ? line('totp', 'timer', vItemsText('Code temporaire', 'One-time code')) : it('timer', vItemsText('Code à 6 chiffres', '6-digit code'), vItemsText('Non configuré', 'Not set up'))];
  else if (v.kind === 'card') fields = [line('number', 'credit-card', vItemsText('Numéro', 'Number')), line('holder', 'user', vItemsText('Titulaire', 'Holder')), line('expiry', 'calendar', vItemsText('Expiration', 'Expires')), v.hasCvv ? line('cvv', 'lock', vItemsText('Code de sécurité', 'Security code')) : it('lock', vItemsText('Code de sécurité', 'Security code'), vItemsText('Non enregistré', 'Not saved'))];
  else if (v.kind === 's3') fields = [it('database', v.bucket || 'S3', v.origin || ''), it('key-round', vItemsText('Ses deux clés', 'Its two keys'), vItemsText('Elles ne sont jamais réaffichées.', 'Never shown again.'))];
  else fields = [line('value', v.kind === 'apikey' ? 'key-round' : 'lock', v.kind === 'apikey' ? vItemsText('Clé', 'Key') : vItemsText('Valeur', 'Value'))];
  const info = sec(v.kind === 'login' ? vItemsText('Pour se connecter', 'To Sign In') : vKind(v), fields, change);
  const sites = ['login','apikey'].includes(v.kind) ? sec(vItemsText('Où ça fonctionne', 'Where It Works'), long('sites' + v.id, v.origins, s => it('globe', s, vItemsText('Cette adresse exacte uniquement', 'This exact address only')), vItemsText('Aucun site autorisé.', 'No site allowed.')), v.origins.length < 3 ? vSecButton('vasadd:' + v.id, vItemsText('Ajouter un site', 'Add a site'), 'soft', 'plus') : change, '', vItemsText('Un autre sous-domaine est refusé.', 'Another subdomain is refused.')) : '';
  const recent = VLT.usage.get(v.id);
  const usage = recent ? vItemsText(`Usages : ${recent.count} · dernier : `, `Uses: ${recent.count} · last: `) + vAgo(recent.at) : VLT.logError ? vEmptyLog() : vItemsText('Aucun usage récent enregistré', 'No recent use recorded');
  const summary = sec(vItemsText('En bref', 'In Short'), [...(v.kind === 'secret' ? [] : [it('users', vWho(v), vItemsText('Qui peut l’utiliser', 'Who Can Use It'), go1, 'mkpage:who')]), it('history', usage, MK.recs.use.length >= 500 ? vItemsText('Sur les 500 derniers événements', 'In the last 500 events') : vItemsText('Activité de cet élément', 'Activity for this item'), go1, 'mkpage:act')]);
  return info + sites + summary + sec('Note', [line('note', 'file', vItemsText('Note privée', 'Private note'))], vSecButton('vachg:' + v.id, vItemsText('Modifier la note', 'Edit note')));
};
MK.put.sec = async (item, path, value) => {
  if (path !== 'name' || VLT.readonly || !value.trim() || value.length > 80) return false;
  const r = await vCall('update', { id: item.id, name: value, updatedAt: item.updatedAt });
  if (!r.ok) return false;
  item.updatedAt = r.entry.updatedAt; await vRefresh(); return true;
};
const vRights = v => (v.access || ['chats']).filter(g => !g.startsWith('workspace:'));
const vScopes = (v, prefix, list) => {
  const options = new Map((list || []).map(x => [prefix + x.id, x.name]));
  for (const grant of v.access) if (grant.startsWith(prefix) && !options.has(grant)) options.set(grant, vItemsText('Ancien accès : ', 'Previous access: ') + grant.slice(prefix.length));
  return [...options].map(([grant, name]) => ({ grant, name }));
};
const vPermission = (v, grant, label, sub, icon) => {
  const on = v.access.includes(grant), final = on && !grant.startsWith('workspace:') && vRights(v).length === 1;
  const disabled = VLT.readonly || final || vAccessBusy;
  const button = `<button class="msw" role="switch" data-a="vagrant:${h(v.id)}|${h(grant)}" data-k="${h(grant)}" aria-label="${h(label)}" aria-checked="${on}"${disabled ? ' disabled' : ''}><i></i></button>`;
  return it(icon, label, sub, button);
};
let vAccessBusy = false, vCatalog = null, vAccessSeq = 0;
const vAccessReset = () => { vCatalog = null; vAccessSeq++; };
const vChangeAccess = async (path, data) => {
  if (VLT.readonly || vAccessBusy) return;
  vAccessBusy = true;
  try {
    const r = await vCall(path, data);
    await vRefresh();
    toast(r.ok ? vItemsText('Enregistré', 'Saved') : vItemsText('Modification non confirmée. Vérifie les accès.', 'Change not confirmed. Check access.'));
  } finally { vAccessBusy = false; draw(); }
};
A.vagrant = arg => {
  const cut = arg.indexOf('|'), v = vItem(arg.slice(0, cut)), grant = arg.slice(cut + 1);
  if (!v || VLT.readonly || vAccessBusy) return;
  const on = !v.access.includes(grant), workspace = grant.startsWith('workspace:');
  if (!on && !workspace && vRights(v).length === 1) return;
  const patch = { id: v.id, updatedAt: v.updatedAt, grant, on };
  if (!on && workspace && v.access.filter(g => g.startsWith('workspace:')).length === 1) {
    return sure(vItemsText('Autoriser tous les espaces ?', 'Allow all workspaces?'), `<p>${h(v.name)} · ${vItemsText('Retirer la dernière restriction ouvre l’accès à tous les espaces actuels et futurs.', 'Removing the last restriction allows all current and future workspaces.')}</p>`, vItemsText('Autoriser tous les espaces', 'Allow all workspaces'), () => vChangeAccess('grant', { ...patch, allWorkspaces: true }));
  }
  return vChangeAccess('grant', patch);
};
const vWorkspaceName = id => VLT.scopes.workspaces?.find(x => x.id === id)?.name || id;
const vAccessPanel = v => {
  const title = vItemsText('Automatisations autorisées', 'Automations That Can Use It');
  if (v.kind === 'card') return sec(title, [it('ban', vItemsText('Jamais', 'Never'), vItemsText('Une automatisation ne peut pas payer.', 'An automation cannot pay.'))]);
  if (VLT.readonly) return '';
  if (v.kind === 'login') return sec(title, [it('lock', vItemsText('Accord nécessaire', 'Approval required'), vItemsText('Une connexion programmée reste en attente. Seule la lecture d’inventaire par clé API est disponible.', 'Scheduled sign-ins are held. Only the API key inventory read is available.'))]);
  if (v.kind !== 'apikey') return '';
  if (vCatalog?.id !== v.id) {
    const seq = ++vAccessSeq; vCatalog = { id: v.id };
    vCall('automation-access?entry=' + encodeURIComponent(v.id)).then(r => {
      if (seq !== vAccessSeq) return;
      vCatalog = { id: v.id, result: r };
      if (S.name === v.id && TB.k === 'who' && !typing1() && !$('#dlg').open) draw();
    });
  }
  const c = vCatalog.result;
  if (!c) return sec(title, `<p class="hint">${vItemsText('Lecture…', 'Loading…')}</p>`);
  if (!c.ok) return sec(title, `<p class="hint">${vItemsText('Liste indisponible.', 'List unavailable.')}</p>`, btnS('refresh', vItemsText('Réessayer', 'Try again')));
  const add = c.available && c.tasks.length ? btnS('vatadd:' + v.id, vItemsText('Autoriser', 'Allow one'), 'soft', 'plus') : '';
  const none = !c.available ? vItemsText('Planificateur indisponible.', 'Scheduler unavailable.') : !v.origins.includes(c.origin) ? vItemsText('Cette clé ne couvre pas le site du pilote Scaleway.', 'This key does not cover the Scaleway pilot site.') : !c.tasks.length ? vItemsText('Aucune automatisation admissible dans ces espaces.', 'No eligible automation in these workspaces.') : vItemsText('Aucune lecture autorisée.', 'No read allowed.');
  return sec(title, long('vg' + v.id, c.grants, g => {
    const state = g.expiresAt <= Date.now() ? vItemsText('Expiré', 'Expired') : g.state === 'active' ? vItemsText('Actif', 'Active') : vItemsText('À revoir', 'Review required');
    return it('zap', g.label, [vWorkspaceName(g.workspace), state, new Date(g.expiresAt).toLocaleDateString(LANG)].join(' · '), btnS('vatdel:' + g.id, vItemsText('Révoquer', 'Revoke')));
  }, none), add, '', vItemsText('Seul le nombre de serveurs Elastic Metal à Paris 1 peut être lu, une fois par exécution.', 'Only the Elastic Metal server count in Paris 1 can be read, once per run.'));
};
A.vatadd = async id => {
  if (VLT.readonly || vCatalog?.id !== id || !vItem(id)) return;
  const seq = ++vAccessSeq, c = await vCall('automation-access?entry=' + encodeURIComponent(id));
  if (seq !== vAccessSeq || S.name !== id || TB.k !== 'who' || VLT.readonly || $('#dlg').open || document.hidden) return;
  if (!c.ok || !c.available) { vAccessReset(); draw(); return toast(vItemsText('Liste indisponible.', 'List unavailable.')); }
  vCatalog = { id, result: c }; MK.filt.vpicker = ''; MK.pg.vpicker = 0;
  const hint = `<p>${h(vItem(id).name)} · ${vItemsText('Choisis une tâche pour vérifier l’espace, la lecture et sa durée avant de donner ton accord.', 'Choose a task to review the workspace, read and duration before approving.')}</p>`;
  MK.dlg = () => dlg(vItemsText('Autoriser une automatisation', 'Allow an Automation'), hint + long('vpicker', c.tasks, t => it('zap', t.name, vWorkspaceName(t.workspace), btnS('vatreview:' + t.id, vItemsText('Examiner', 'Review'))), vItemsText('Aucune automatisation admissible.', 'No eligible automation.'), 5), vCancel());
  MK.dlg();
};
A.vatreview = id => {
  const v = vItem(vCatalog?.id), c = vCatalog?.result, t = c?.tasks?.find(x => x.id === id);
  if (!v || !t || VLT.readonly) return;
  const review = days => {
    const duration = [7,30,90].map(n => [String(n), n + vItemsText(' jours', ' days')]);
    dlg(vItemsText('Autoriser cette lecture ?', 'Allow this read?'), `${lines([it('zap', t.name, vWorkspaceName(t.workspace)), it('key-round', v.name, c.origin)])}<p>${vItemsText('Scaleway : nombre de serveurs Elastic Metal à Paris 1. Une seule lecture par exécution, sans modification ni paiement.', 'Scaleway: Elastic Metal server count in Paris 1. One read per run, no changes or payments.')}</p>${seg(duration, String(days), 'vatdays:')}<p class="hint">${vItemsText('Sans renouvellement. Fin : ', 'No renewal. Ends: ')}${new Date(Date.now() + days * 864e5).toLocaleDateString(LANG)}</p>`, vCancel() + btnS('vatallow', vItemsText('Autoriser cette lecture', 'Allow this read'), 'dark'));
    A.vatallow = () => {
      if (!$('#dlg').open || !$('#dlg [data-a=vatallow]') || c !== vCatalog?.result) return;
      A.close(); return vChangeAccess('automation-access', { op: 'allow', taskId: t.id, revision: t.revision, workspace: t.workspace, action: c.action, origin: c.origin, days, entryId: v.id, updatedAt: v.updatedAt, confirm: true });
    };
  };
  MK.dlg = null; A.vatdays = n => { if ([7,30,90].includes(+n)) review(+n); }; review(7);
};
A.vatdel = id => {
  const g = vCatalog?.result?.grants?.find(x => x.id === id);
  if (g && g.entryId === S.name) return vChangeAccess('automation-access', { op: 'revoke', id: g.id, entryId: g.entryId, taskId: g.taskId });
};
const vWhoPage = v => {
  const title = vItemsText('Qui peut l’utiliser', 'Who Can Use It');
  if (v.kind === 'secret') return sec(title, [it('lock', vItemsText('Toi uniquement', 'Only you'), vItemsText('Un secret privé ne peut pas être partagé.', 'A private secret cannot be shared.'))]);
  if (v.kind === 's3') return sec(title, [it('message-square', vItemsText('Mes conversations uniquement', 'My chats only'), vItemsText('Aucun partage avec une équipe. Kaby demande ton accord à chaque lecture.', 'Never shared with a team. Kaby asks before every read.'))]);
  const teamList = vScopes(v, 'team:', v.kind === 'card' ? [] : VLT.scopes.teams);
  const owner = vPermission(v, 'chats', vItemsText('Mes conversations', 'My chats'), vItemsText('Kaby, sans équipe active', 'Kaby, when no team is at work'), 'message-square');
  const teams = sec(title, lines([owner]) + (teamList.length ? long('vt' + v.id, teamList, t => vPermission(v, t.grant, t.name, vItemsText('Le responsable et les membres', 'Its lead and its members'), 'users'), '') : ''));
  const ws = vScopes(v, 'workspace:', VLT.scopes.workspaces);
  const spaces = sec(vItemsText('Uniquement dans ces espaces', 'Only in These Workspaces'), long('vw' + v.id, ws, t => vPermission(v, t.grant, t.name, '', 'folder'), VLT.scopes.ok ? vItemsText('Aucun espace.', 'No workspace yet.') : vItemsText('Liste indisponible.', 'List unavailable.')), '', v.access.some(x => x.startsWith('workspace:')) ? '' : vItemsText('Sans sélection, tous les espaces sont autorisés.', 'None chosen: it works in all of them.'));
  return teams + vAccessPanel(v) + spaces + sec(vItemsText('Quand Kaby demande ton accord', 'When Kaby Asks You'), [
    it('message-square', vItemsText('Dans ta conversation', 'In your chat'), v.kind === 'card' ? vItemsText('Pour chaque paiement', 'For each payment') : vItemsText('Pour chaque action, sauf lecture déjà autorisée', 'For each action unless a read is already approved')),
    it('users', vItemsText('Pour une équipe', 'For a team'), v.kind === 'card' ? vItemsText('Aucun nouveau partage de carte', 'No new card sharing') : vItemsText('Une heure au maximum, jusqu’à ton prochain message', 'Up to an hour, ending at your next message')),
    it('smartphone', vItemsText('Telegram, WhatsApp ou ordinateur cloud', 'Telegram, WhatsApp or a cloud computer'), v.kind === 'card' ? vItemsText('Confirmation sur ton ordinateur uniquement', 'Confirm on your own computer only') : vItemsText('À chaque fois', 'Every time')),
    it('zap', vItemsText('Dans une automatisation', 'In an automation'), v.kind === 'apikey' ? vItemsText('Seulement la lecture autorisée ci-dessus', 'Only the read allowed above') : vItemsText('Aucun usage autonome', 'No unattended use'))
  ]);
};
const vPaymentPage = v => {
  const rows = [it('hand', vItemsText('Accord requis dans le chat', 'Approval required in chat'), vItemsText('Vérifie le site et le montant dans ta conversation.', 'Review the shop and amount in your chat.')), it('ban', vItemsText('Automatisations', 'Automations'), vItemsText('Une automatisation ne peut jamais payer.', 'An automation can never pay.'))];
  if (v.payMode === 'auto') rows.push(it('credit-card', vItemsText('Ancienne limite automatique', 'Legacy automatic limit'), [v.autoLimit, v.currency || vItemsText('devise absente', 'currency not set'), vItemsText('sans effet dans le chat', 'does not bypass chat approval')].join(' '), vSecButton('vaask:' + v.id, vItemsText('Retirer la limite', 'Remove limit'))));
  rows.push(it('lock', vItemsText('Code de sécurité', 'Security code'), v.hasCvv ? vItemsText('Enregistré avec la carte', 'Saved with the card') : vItemsText('À saisir à chaque paiement qui le demande', 'Enter at checkout when required'), !v.hasCvv ? vSecButton('vacode:' + v.id, vItemsText('Enregistrer un code', 'Save a code')) : ''));
  rows.push(it('eye-off', vItemsText('Kaby ne voit jamais le numéro', 'Kaby never sees the number'), vItemsText('Le coffre remplit le formulaire de la boutique.', 'Vault fills in the shop’s form.')));
  return sec(vItemsText('Paiements avec cette carte', 'Payments With This Card'), rows);
};
A.vaask = id => {
  const v = vItem(id);
  if (!v || v.kind !== 'card' || v.payMode !== 'auto' || VLT.readonly) return;
  sure(vItemsText('Retirer la limite automatique ?', 'Remove automatic limit?'), `<p>${h(v.name)} · ${vItemsText('Le coffre demandera toujours ton accord. Le code de sécurité reste inchangé.', 'Vault will always ask for approval. The security code stays unchanged.')}</p>`, vItemsText('Retirer la limite', 'Remove limit'), () => vChangeAccess('update', { id, updatedAt: v.updatedAt, secret: { payMode: 'ask', autoLimit: null, currency: null } }));
};
PARTS.page.sec = (d, r) => {
  const v = vItem(r.name); if (!v) return null;
  const tabs = vItemTabs(v), tab = tabAt('sec|' + v.id, tabs);
  const title = VLT.readonly ? `<h2 class="mnm">${h(v.name)}</h2>` : ed('sec|' + v.id + '|name', v.name, vItemsText('Nom', 'Name'), 'big pen');
  const subtitle = [vKind(v), v.kind === 'card' ? [v.brand, v.last4 && '•••• ' + v.last4].filter(Boolean).join(' · ') : v.kind === 's3' ? v.bucket : v.kind === 'secret' ? vItemsText('Sans accès web', 'No web access') : ''].filter(Boolean).join(' · ');
  const banner = tab !== 'act' && v.kind === 'card' && vIssue(v) ? note1(vIssue(v), vItemsText('Vérifie la date et le code de sécurité à réception de ta nouvelle carte.', 'Check the date and security code when your replacement card arrives.'), vSecButton('vachg:' + v.id, vItemsText('Modifier', 'Change')), 1) : '';
  const hero = tab === 'use' ? `<div class="mhero"><span class="mfb">${vBox(v, 'lg')}</span><div>${title}<p class="hint">${h(subtitle)}</p></div></div>` : '';
  const content = {
    use: () => vOverview(v), who: () => vWhoPage(v),
    pay: () => vPaymentPage(v),
    act: () => sec(vItemsText('Activité', 'Activity'), long('va' + v.id, MK.recs.use.filter(e => e.itemId === v.id), vEventLine, vEmptyLog(), 10)),
    set: () => sec(vItemsText('Réglages', 'Settings'), [it('lock', vKind(v), vItemsText('Ajouté : ', 'Added: ') + vAgo(v.createdAt))]) + (VLT.readonly ? '' : sec(vItemsText('Zone de danger', 'Danger Zone'), [it('trash-2', vItemsText('Supprimer cet élément', 'Delete it'), vItemsText('La suppression est définitive et ne change rien sur le site.', 'This cannot be undone. Nothing changes on the site.'), btnS('vadel:' + v.id, vItemsText('Supprimer', 'Delete')))]))
  };
  return { bar: tabBar(tabs, vItemsText('Pages de la fiche', 'Pages of the item')), body: `<div class="mfi">${banner}${hero}${vColumn(content[tab]())}</div>` };
};
