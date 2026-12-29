/* Security and the separate browser. Never infer signed-in sites from the list of allowed origins. */
const vSecurityText = (fr, en) => vt(fr, en);
const vHeader = (icon, title, action = '') => `<header class="hd">${burger}<h1 class="w"><i class="hi">${ic(icon, 19)}</i><span>${h(title)}</span></h1><span class="sp"></span>${action}</header>`;
const vColumn = content => `<div class="mcols"><div>${content}</div></div>`;
const vSecButton = (...args) => VLT.readonly ? '' : btnS(...args);
const vCancel = () => btnS('close', vSecurityText('Annuler', 'Cancel'));
const vFeedSection = () => {
  if (VLT.readonly || !VLT.feeds?.available) return '';
  const rows = VLT.feeds.feeds.filter(f => f.expiresAt > Date.now());
  return sec(vSecurityText('Chiffres en direct dans tes conversations', 'Live Numbers in Your Chats'), long('vfeeds', rows, f => {
    const rhythm = f.every >= 60 ? `${f.every / 60} min` : `${f.every} s`;
    const until = new Date(f.expiresAt).toLocaleTimeString(LANG, { hour: '2-digit', minute: '2-digit' });
    return it('history', f.label, [vItem(f.entryId)?.name, rhythm, f.title, vSecurityText('Fin à ', 'Ends at ') + until].filter(Boolean).join(' · '), btnS('vastopfeed:' + f.stopId, vSecurityText('Arrêter', 'Stop')));
  }, vSecurityText('Aucun suivi en cours.', 'No live numbers running.')), btnS('refresh', vSecurityText('Actualiser', 'Refresh')));
};
A.vastopfeed = id => {
  const feed = VLT.feeds?.feeds?.find(f => f.stopId === id);
  if (!feed || VLT.readonly || vUnavailable()) return;
  sure(vSecurityText('Arrêter ce suivi ?', 'Stop this live number?'), `<p>${h(feed.label)} · ${vSecurityText('Les autres suivis restent actifs. Pour reprendre, il faudra un nouvel accord.', 'Other live numbers stay active. Starting again requires a new approval.')}</p>`, vSecurityText('Arrêter', 'Stop'), async () => {
    if (vSecBusy || VLT.readonly || vUnavailable()) return;
    vSecBusy = true;
    try {
      const r = await vCall('feeds', { op: 'stop', stopId: id, confirm: true });
      await vRefresh();
      toast(r.stopped === true ? vSecurityText('Suivi arrêté.', 'Live number stopped.') : vSecurityText('Arrêt non confirmé. Vérifie la liste.', 'Stop not confirmed. Check the list.'));
    } finally { vSecBusy = false; }
  });
};
const vSecurityPage = () => {
  const source = VLT.status.keySource, saved = VLT.notices.kit?.confirmedAt;
  const modes = {
    passphrase: [vSecurityText('Ta phrase secrète ouvre le coffre', 'Your passphrase opens it'), vSecurityText('La clé reste uniquement en mémoire tant que le coffre est ouvert.', 'The key stays in memory only while the vault is open.')],
    file: [vSecurityText('Protection limitée', 'Limited protection'), vSecurityText('La clé est sur ce disque. Un programme exécuté sous ton compte peut la lire. Une phrase secrète offre une meilleure protection.', 'The key is on this disk. A program running as you could read it. A passphrase offers stronger protection.')],
    keychain: [vSecurityText('Clé protégée par ce Mac', 'Protected by this Mac'), vSecurityText('La clé reste dans le Trousseau.', 'The key stays in Keychain.')],
    env: [vSecurityText('Clé fournie par le serveur', 'Key provided by the server'), vSecurityText('Elle est définie par la personne qui a installé ce serveur.', 'Set by the person who installed this server.')]
  };
  const local = ['passphrase','keychain','file'].includes(source) ? [it('hard-drive', vSecurityText('Sur cet ordinateur uniquement', 'It stays on this computer'), vSecurityText('Aucune copie chez Kybernos ni entre tes appareils', 'No copy at Kybernos or between devices'))] : [];
  const protection = sec(vSecurityText('Comment le coffre est protégé', 'How It Is Protected'), [it('key-round', ...(modes[source] || [vSecurityText('Protection inconnue', 'Unknown protection')])), ...local, it('eye-off', vSecurityText('Kaby ne lit jamais la valeur', 'Kaby never reads a value'), vSecurityText('Le coffre exécute l’action demandée', 'It asks for an action, the vault does it'))], btnS('vahow', vSecurityText('En savoir plus', 'Read more')));
  const recovery = vCanKit() ? sec(vSecurityText('En cas de perte de la clé', 'If You Lose the Key'), [it('life-buoy', saved ? vSecurityText('Kit de secours sauvegardé', 'Recovery kit backed up') : vSecurityText('Note ton kit de secours', 'Write down your recovery kit'), vSecurityText('Garde-le loin de cet ordinateur', 'Keep it away from this computer'), btnS('vakit', saved ? vSecurityText('Revoir', 'Show again') : vSecurityText('Afficher', 'Show it'), saved ? 'soft' : 'dark')), ...(!saved && VLT.notices.kit?.shownAt ? [it('check', vSecurityText('Déjà noté ?', 'Already written down?'), '', btnS('vakitdone', vSecurityText('Je l’ai noté', 'I wrote it down')))] : [])]) : '';
  const bring = VLT.readonly ? '' : sec(vSecurityText('Importer tes mots de passe', 'Bring Your Passwords'), [it('upload', vSecurityText('Depuis Chrome, 1Password ou Bitwarden', 'From Chrome, 1Password or Bitwarden'), vSecurityText('Vérifie le fichier CSV avant l’importation', 'Review the CSV file before importing'), btnS('vaimp', vSecurityText('Choisir le fichier', 'Choose the file')))]);
  return vHeader('shield-check', vSecurityText('Sécurité', 'Security'), source === 'passphrase' ? vSecButton('valock', vSecurityText('Verrouiller', 'Lock now'), 'soft', 'lock') : '') + `<div class="mfi">${vColumn(protection + recovery + bring + vFeedSection())}</div>`;
};
const vLockedPage = () => {
  const s = VLT.status, off = !s.available, wrong = s.wrongKey;
  if (s.cloudComputer) return `<div class="mfi"><section class="vlk">${ic('lock', 34)}<h2>${vSecurityText('Coffre indisponible sur cet ordinateur cloud', 'Vault unavailable on this cloud computer')}</h2><p>${vSecurityText('Tes secrets restent sur ton ordinateur personnel. Ouvre le Coffre là-bas pour les gérer.', 'Your secrets stay on your own computer. Open Vault there to manage them.')}</p></section></div>`;
  const title = off ? vSecurityText('Coffre indisponible', 'Vault unavailable') : wrong ? vSecurityText('Cette clé ne peut pas ouvrir le coffre', 'This key cannot open the vault') : vSecurityText('Le coffre est verrouillé', 'The vault is locked');
  const unlock = !off && !wrong && !VLT.readonly && s.unlockable;
  return `<div class="mfi"><section class="vlk">${ic('lock', 34)}<h2>${title}</h2><p class="hint">${off ? vSecurityText('Vérifie que le coffre est installé et actif sur cet ordinateur.', 'Check that Vault is installed and active on this computer.') : VLT.readonly ? vSecurityText('Ouvre-le sur ton ordinateur.', 'Open it on your computer.') : wrong ? vSecurityText('Rien n’a été modifié.', 'Nothing has changed.') : vSecurityText('Ta phrase secrète reste sur cet ordinateur.', 'Your passphrase stays on this computer.')}</p>${unlock ? `<label class="fd"><span>${vSecurityText('Phrase secrète', 'Passphrase')}</span><input id="vph" class="in" type="password" autocomplete="off"></label>${btnS('vaopen', vSecurityText('Déverrouiller', 'Unlock'), 'dark')}` : btnS('retry', vSecurityText('Réessayer', 'Try again'))}${!off && vCanKit() ? btnS('varec', vSecurityText('J’ai mon kit de secours', 'I have my recovery kit')) : ''}</section></div>`;
};
let vBrowserPoll = false;
const vPollBrowser = async () => {
  if (vBrowserPoll || document.hidden || S.page !== 'vbra' || vUnavailable() || vSecBusy) return;
  const seq = VLT.seq; vBrowserPoll = true;
  try {
    const next = await vCall('browser/status');
    if (seq !== VLT.seq || S.page !== 'vbra' || document.hidden || vSecBusy) return;
    if (JSON.stringify(next) !== JSON.stringify(VLT.browser)) { VLT.browser = next; draw(); }
  } finally { vBrowserPoll = false; }
};
const vBrowserPage = () => {
  const { browser: b, browserUse: u } = VLT.browser;
  const top = vHeader('globe', vSecurityText('Navigateur de Kaby', 'Kaby’s Browser'), btnS('refresh', vSecurityText('Actualiser', 'Refresh')));
  if (!b || !u) return top + `<div class="em">${vSecurityText('État du navigateur indisponible.', 'Browser status unavailable.')}</div>`;
  const toggle = vSecurityText('Autoriser Kaby à utiliser son navigateur', 'Let Kaby use its browser');
  const control = VLT.readonly || !u.installed || !u.mounted || (!u.on && !b.chromeFound) ? bdg(u.on ? vSecurityText('Actif', 'On') : vSecurityText('Inactif', 'Off')) : `<button class="msw" role="switch" data-a="vabr:${u.on ? 'disconnect' : 'connect'}" aria-label="${toggle}" aria-checked="${!!u.on}"><i></i></button>`;
  const privateWindow = b.ownerWindow ? note1(b.modelHeld ? vSecurityText('Une fenêtre est ouverte pour toi', 'A window is open for you') : vSecurityText('La pause est terminée', 'The pause has ended'), b.modelHeld ? vSecurityText('Accès de Kaby suspendu pour 15 minutes au maximum.', 'Kaby’s access is paused for up to 15 minutes.') : vSecurityText('Ne saisis rien. Termine cette session et ouvre une nouvelle fenêtre privée.', 'Do not type. Finish this session and open a new private window.'), `<div class="mduo">${b.modelHeld ? vSecButton('vakeep', vSecurityText('Enregistrer cet identifiant', 'Save this login')) : ''}${vSecButton('vabr:owner-done', vSecurityText('Terminé', 'I’m done'), 'dark')}</div>`, 1) : '';
  const warning = !b.chromeFound ? vSecurityText('Chrome est introuvable.', 'Chrome was not found.') : !u.installed ? vSecurityText('Le module de navigation n’est pas installé.', 'The browser module is not installed.') : !u.mounted ? vSecurityText('Le module de navigation n’est pas chargé.', 'The browser module is not loaded.') : u.error || b.reason ? vSecurityText('Le navigateur signale un problème. Vérifie son état avant de continuer.', 'The browser reported a problem. Check its status before continuing.') : '';
  const access = sec(vSecurityText('Comment Kaby se connecte', 'How Kaby Signs In'), [it('globe', toggle, vSecurityText('Un Chrome séparé du tien. Kaby demande ton accord avant de se connecter.', 'A Chrome of its own, not yours. Kaby asks before signing in.'), control), it('log-in', vSecurityText('Me connecter moi-même', 'Sign in myself'), !b.chromeFound ? vSecurityText('Chrome est introuvable.', 'Chrome was not found.') : vSecurityText('Pour un site qui demande un code ou une vérification', 'For a site that asks for a code or a check'), b.chromeFound && !b.ownerWindow ? vSecButton('vawin', vSecurityText('Ouvrir une fenêtre', 'Open a window')) : '')]);
  const sessions = sec(vSecurityText('Sessions du navigateur', 'Browser Sessions'), [it('globe', b.profile ? vSecurityText('Profil séparé sur cet ordinateur', 'Separate profile on this computer') : vSecurityText('Pas encore de profil', 'No profile yet'), vSecurityText('Les sites décident de la durée de connexion.', 'Each site determines how long you stay signed in.'), b.profile && !b.ownerWindow ? vSecButton('vaforget', vSecurityText('Tout déconnecter', 'Sign out everywhere')) : '')]);
  const seen = new Set(), recent = MK.recs.use.filter(a => {
    if (!['signin','signin_self'].includes(a.action)) return false;
    const site = vSite(a); if (!site || seen.has(site)) return false; seen.add(site); return true;
  });
  const visits = recent.length ? sec(vSecurityText('Connexions récentes', 'Recent Sign-In Activity'), long('vvisits', recent, vEventLine, ''), '', vSecurityText('Le journal indique les tentatives, pas les sessions encore ouvertes. Vérifie la connexion sur le site.', 'The log shows attempts, not active sessions. Check the site for current status.')) : '';
  const rules = sec(vSecurityText('Ce qui reste privé', 'What Stays Private'), [it('eye-off', vSecurityText('Ce que tu saisis', 'What you type'), vSecurityText('La page est masquée pour Kaby pendant la pause privée uniquement.', 'The page is hidden from Kaby only during the private pause.')), it('monitor', vSecurityText('Ton réseau local', 'Your local network'), vSecurityText('Sites publics uniquement par défaut', 'Public sites only by default')), it('lock', vSecurityText('Tes sessions', 'Your sessions'), vSecurityText('Les cookies restent dans le navigateur séparé.', 'Cookies remain inside the separate browser.'))]);
  return top + `<div class="mfi">${privateWindow}${vColumn((warning ? `<p class="hint">${warning}</p>` : '') + access + sessions + visits + rules)}</div>`;
};
PARTS.pages = { ...PARTS.pages, vbra: vBrowserPage, vsec: vSecurityPage, vlok: vLockedPage };
let vKitSeq = 0, vKitTimer, vSecBusy = false;
const vClearKit = () => {
  vKitSeq++; clearTimeout(vKitTimer);
  const output = $('#vkit'); if (output) output.value = '';
  for (const input of $$('#vph,#vrecovery')) input.value = '';
};
$('#dlg').addEventListener('close', () => { if (!$('#dlg').open) vClearKit(); });
const vSecureAction = async (path, body = {}) => {
  if (vSecBusy || VLT.readonly) return;
  vSecBusy = true;
  try {
    const r = await vCall(path, body);
    if (!r.ok || r.saved === false || r.opened === false) return toast(vSecurityText('Action non confirmée. Vérifie le coffre.', 'Action not confirmed. Check the vault.'));
    await vRefresh();
  } finally { vSecBusy = false; }
};
const vOwnerDialog = (title, label, action, confirm, type = 'text') => dlg(title, `<label class="fd"><span>${label}</span><input class="in" type="${type}" autocomplete="off" id="vrecovery" spellcheck="false"></label>`, vCancel() + btnS(action, confirm, 'dark'), 'sm');
Object.assign(A, {
  vahow: () => dlg(vSecurityText('Comment le coffre est protégé', 'How It Is Protected'), lines([
    it('lock', vSecurityText('Chiffrement avant écriture', 'Sealed before saving'), vSecurityText('Chaque valeur est chiffrée en AES-256-GCM et liée à son élément.', 'Each value is encrypted with AES-256-GCM and bound to its item.')),
    it('key-round', vSecurityText('Une clé à part', 'Separate key'), vSecurityText('Un processus séparé détient la clé. Kaby demande une action et ne reçoit pas la clé.', 'A separate process holds the key. Kaby asks for an action and does not receive the key.')),
    it('globe', vSecurityText('Adresses exactes', 'Exact addresses'), vSecurityText('Protocole, domaine et port doivent correspondre à un site autorisé.', 'Scheme, host and port must match an allowed site.')),
    it('eye-off', vSecurityText('Les limites', 'Limits'), vSecurityText('Un programme qui agit sous ton compte peut atteindre le coffre ouvert. Confirmer dans ta session ne vérifie pas ton identité biométrique.', 'A program running as you could reach an open vault. Session confirmation is not a biometric check.'))
  ]), btnS('close', vSecurityText('Fermer', 'Close')), 'sm'),
  valock: () => vSecureAction('lock'),
  vaopen: () => { const x = $('#vph'); if (x?.value) { const passphrase = x.value; x.value = ''; return vSecureAction('unlock', { passphrase }); } },
  varec: () => vOwnerDialog(vSecurityText('Récupérer le coffre', 'Recover the vault'), vSecurityText('Kit de secours', 'Recovery kit'), 'varecover', vSecurityText('Récupérer', 'Recover'), 'password'),
  vakit: () => { if (vCanKit()) dlg(vSecurityText('C’est bien toi ?', 'Is it you?'), `<p>${vSecurityText('Ce kit ouvre ton coffre. Note-le sur papier, loin des regards. Il sera affiché pendant 10 secondes.', 'This kit opens your vault. Write it on paper in private. It will be shown for 10 seconds.')}</p>`, vCancel() + btnS('vakitshow', vSecurityText('Afficher le kit', 'Show the kit'), 'dark'), 'sm'); },
  vakitshow: async () => {
    if (!vCanKit() || vSecBusy) return;
    const source = $('#dlg [data-a=vakitshow]'); if (!source || !$('#dlg').open) return;
    const seq = ++vKitSeq; vSecBusy = true;
    const r = await vCall('kit', { confirm: true }); vSecBusy = false;
    if (seq !== vKitSeq || document.hidden || !$('#dlg').open || !source.isConnected) return;
    if (!r.ok) return toast(vSecurityText('Kit indisponible.', 'Kit unavailable.'));
    dlg(vSecurityText('Kit de secours', 'Recovery kit'), `<textarea class="ccm" rows="4" id="vkit" autocomplete="off" readonly spellcheck="false" aria-label="${vSecurityText('Kit de secours', 'Recovery kit')}"></textarea>`, btnS('close', vSecurityText('Fermer', 'Close')) + btnS('vakitdone', vSecurityText('Je l’ai noté', 'I wrote it down'), 'dark'), 'sm');
    $('#vkit').value = r.kit;
    vKitTimer = setTimeout(() => { if ($('#vkit')) $('#vkit').value = vSecurityText('Kit masqué.', 'Kit hidden.'); }, 10000);
    VLT.notices.kit = { ...VLT.notices.kit, shownAt: Date.now() }; draw();
  },
  vakitdone: () => { vClearKit(); A.close(); return vSecureAction('notices', { op: 'confirm', confirm: true }); },
  vawin: () => vOwnerDialog(vSecurityText('Me connecter moi-même', 'Sign in myself'), vSecurityText('Adresse du site', 'Website address'), 'vaowner', vSecurityText('Ouvrir', 'Open'), 'url'),
  vakeep: () => vOwnerDialog(vSecurityText('Enregistrer cet identifiant', 'Save this login'), vSecurityText('Nom', 'Name'), 'vasavelogin', vSecurityText('Enregistrer', 'Save')),
  vabr: op => { if (['owner-done','connect','disconnect'].includes(op)) return vSecureAction('browser/' + op); },
  vaforget: () => dlg(vSecurityText('Tout déconnecter ?', 'Sign out everywhere?'), `<p>${vSecurityText('Ferme le navigateur de Kaby et efface son profil local. Ton Chrome et les éléments du coffre restent intacts.', 'Close Kaby’s browser and erase its local profile. Your Chrome and vault items stay unchanged.')}</p>`, vCancel() + btnS('vaforgetyes', vSecurityText('Tout déconnecter', 'Sign out everywhere'), 'dark'), 'sm'),
  vaforgetyes: () => { A.close(); return vSecureAction('browser/forget', { confirm: true }); }
});
for (const [action, path, field] of [['varecover','recover','kit'],['vaowner','browser/owner-open','url'],['vasavelogin','browser/owner-save','name']]) {
  A[action] = () => { const input = $('#vrecovery'); if (!input?.value.trim()) return; const value = input.value.trim(); input.value = ''; A.close(); return vSecureAction(path, { [field]: value }); };
}
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'vph') A.vaopen(); });
