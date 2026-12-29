/* Private values never enter a kit record, a URL, a markup string or local storage. */
const vFormsText = (fr, en) => vt(fr, en);
let vPrivateSeq = 0, vPrivateTimer, vWriting = false;
const vClearPrivate = () => {
  ++vPrivateSeq; clearTimeout(vPrivateTimer);
  const box = $('#dlg [data-vprivate]'); if (!box) return;
  for (const x of $$('input,textarea', box)) x.value = '';
  const confirm = $('#vimportconfirm'); if (confirm) confirm.onclick = null;
  box.remove(); if ($('#dlg').open) A.close();
};
$('#dlg').addEventListener('close', () => { if (!$('#dlg').open) vClearPrivate(); });
const vDialog = (title, body, foot) => {
  if (VLT.readonly || vUnavailable()) return;
  vClearPrivate();
  dlg(h(title), `<div data-vprivate>${body}<p id="verror" class="merr" hidden role="alert"></p></div>`, foot, 'sm');
};
const vCurrent = (seq, box) => seq === vPrivateSeq && !document.hidden && $('#dlg').open && box?.isConnected && !VLT.readonly;
const vFail = r => {
  const msg = $('#verror'); if (!msg) return;
  msg.hidden = false;
  msg.textContent = ({ bad_origin: vFormsText('Vérifie l’adresse du site.', 'Check the website address.'), bad_totp: vFormsText('Vérifie la clé de double authentification.', 'Check the two-factor key.'), bad_card_number: vFormsText('Vérifie le numéro de carte.', 'Check the card number.'), bad_card_expiry: vFormsText('Vérifie la date d’expiration.', 'Check the expiry date.'), bad_csv: vFormsText('Fichier CSV non reconnu.', 'CSV file not recognised.'), too_large: vFormsText('Fichier trop volumineux.', 'File too large.'), not_found: vFormsText('Champ absent.', 'Field not found.'), unavailable: vFormsText('Réponse non reçue. Vérifie le coffre avant de réessayer.', 'No response. Check the vault before retrying.') })[r.error] || vFormsText('Vérifie les champs et réessaie.', 'Check the fields and try again.');
  if (r.error === 'changed') msg.textContent = vFormsText('La fiche a changé. Ferme cette fenêtre et actualise avant de modifier.', 'This item changed. Close this window and refresh before editing.');
  if (r.field) $('#vf-' + CSS.escape(r.field))?.focus();
};
const vInputs = { login: ['username','password','totp'], apikey: ['value'], secret: ['value'], s3: ['bucket','accessKeyId','secretAccessKey'], card: ['holder','number','expiry','cvv'] };
const vFormLabels = { name: vFormsText('Nom', 'Name'), username: vFormsText('Identifiant', 'User name'), password: vFormsText('Mot de passe', 'Password'), totp: vFormsText('Clé de double authentification (facultatif)', 'Two-factor setup key (optional)'), value: vFormsText('Valeur', 'Value'), bucket: vFormsText('Nom du compartiment', 'Bucket name'), accessKeyId: vFormsText('Identifiant de clé', 'Access key ID'), secretAccessKey: vFormsText('Clé secrète', 'Secret access key'), holder: vFormsText('Titulaire', 'Cardholder'), number: vFormsText('Numéro de carte', 'Card number'), expiry: vFormsText('Expiration (MM/AA)', 'Expiry (MM/YY)'), cvv: vFormsText('Code de sécurité (facultatif)', 'Security code (optional)'), note: vFormsText('Note privée (facultatif)', 'Private note (optional)') };
const vEditItem = (kind, item, sitesOnly = false) => {
  if (!Object.hasOwn(vInputs, kind) || VLT.readonly || vUnavailable()) return;
  const input = (k, label = vFormLabels[k], type = 'password') => `<label class="fd"><span>${h(label)}</span><input id="vf-${k}" class="in" type="${type}" autocomplete="off" spellcheck="false" autocapitalize="off"></label>`;
  const sites = ['login','apikey'].includes(kind);
  const addresses = sites ? `<p class="hint">${vFormsText('Un site par ligne, trois au maximum. Efface une ligne pour retirer le site.', 'One website per line, up to three. Clear a line to remove a website.')}</p>` + [0,1,2].map(n => input('origin' + n, vFormsText('Site ', 'Website ') + (n + 1), 'url')).join('') : '';
  const fields = vInputs[kind].map(k => {
    const field = input(k, vFormLabels[k], k === 'bucket' ? 'text' : 'password');
    return k === 'password' ? `<div class="vgn">${field}${btnS('vagenerate', vFormsText('Générer', 'Generate'))}</div>` : field;
  }).join('');
  const check = (k, label) => `<label class="fd"><span><input type="checkbox" id="vf-clear-${k}"> ${label}</span></label>`;
  const clear = item ? check('note', vFormsText('Effacer la note', 'Remove note')) + (item.hasTotp ? check('totp', vFormsText('Retirer la double authentification du coffre', 'Remove two-factor key from Vault')) : '') + (item.hasCvv ? check('cvv', vFormsText('Effacer le code de sécurité', 'Remove security code')) : '') : '';
  const hint = item ? `<p class="hint">${vFormsText('Laisse les champs privés vides pour conserver les valeurs.', 'Leave private fields blank to keep saved values.')}</p>` : '';
  const info = kind === 'card' ? `<p class="hint">${vFormsText('Chaque paiement dans le chat demande ton accord. Pour plus de sécurité, ne conserve pas le code avec la carte. Tu pourras le saisir au moment de payer.', 'Every payment in chat needs approval. It is safer not to keep the security code with the card. You can enter it at payment time.')}</p>` : kind === 's3' ? `<p class="hint">${vFormsText('Pour changer les clés, renseigne les trois champs S3.', 'To replace the keys, fill in all three S3 fields.')}</p>` : '';
  const action = 'vasave:' + kind + '|' + (item?.id || '') + '|' + (sitesOnly ? 'sites' : 'all');
  const title = sitesOnly ? vFormsText('Sites autorisés', 'Allowed websites') : item ? vFormsText('Modifier : ', 'Change: ') + item.name : vKind({ kind });
  const siteHint = `<p>${vFormsText('Seuls le protocole, le domaine et le port exacts seront autorisés.', 'Only the exact scheme, host and port will be allowed.')}</p>`;
  vDialog(title, sitesOnly ? siteHint + addresses : input('name', vFormLabels.name, 'text') + hint + info + addresses + fields + input('note') + clear, vCancel() + btnS(action, vFormsText('Enregistrer', 'Save'), 'dark'));
  if (item) $('#dlg [data-vprivate]').dataset.revision = item.updatedAt;
  if (!sitesOnly) $('#vf-name').maxLength = 80;
  if (item) {
    if (!sitesOnly) $('#vf-name').value = item.name;
    if (sites) item.origins.forEach((s, i) => { $('#vf-origin' + i).value = s; });
  }
  $(sitesOnly ? '#vf-origin' + Math.min(item.origins.length, 2) : '#vf-name').focus();
};
const vSaveItem = async arg => {
  const [kind, id, mode] = arg.split('|'), box = $('#dlg [data-vprivate]'), seq = vPrivateSeq;
  if (vWriting || !vCurrent(seq, box) || (id && !vItem(id))) return;
  const val = k => $('#vf-' + k)?.value || '', body = id ? { id, updatedAt: Number(box.dataset.revision) } : { kind };
  if (['login','apikey'].includes(kind)) body.origins = [0,1,2].map(n => val('origin' + n).trim());
  if (mode === 'code') {
    if (kind !== 'card' || !id || vItem(id).hasCvv || !/^\d{3,4}$/.test(val('cvv'))) return vFail({ error: 'bad_cvv', field: 'cvv' });
    body.secret = { cvv: val('cvv') };
  } else if (mode === 'all') {
    body.name = val('name').trim();
    const secret = {};
    for (const k of vInputs[kind]) if (k !== 'totp' && val(k)) secret[k] = val(k);
    for (const k of ['totp','note']) {
      if ($('#vf-clear-' + k)?.checked) body[k] = '';
      else if (val(k)) body[k] = val(k);
    }
    if (kind === 'card') {
      if (!id) secret.payMode = 'ask';
      if ($('#vf-clear-cvv')?.checked) Object.assign(secret, { cvv: null, payMode: 'ask', autoLimit: null, currency: null });
    }
    if (!id || Object.keys(secret).length) body.secret = secret;
  }
  vWriting = true;
  try {
    const r = await vCall(id ? 'update' : 'add', body), here = vCurrent(seq, box);
    if (!r.ok) { if (here) vFail(r); return; }
    if (here) vClearPrivate();
    await vRefresh(); if (here && !document.hidden && !$('#dlg').open) vOpen(r.entry.id);
    if (r.warnings?.length) toast(vFormsText('Vérifie les sites et la note : certaines données n’ont pas été enregistrées.', 'Check the websites and note: some details were not saved.'));
  } finally { vWriting = false; }
};
const vReadField = (arg, purpose) => {
  const [id, field] = arg.split('|'), item = vItem(id); if (!item || VLT.readonly) return;
  const copy = purpose === 'copy';
  vDialog(vFormsText('C’est bien toi ?', 'Is it you?'), `<p><b>${h(item.name)}</b> · ${h(field === 'totp' ? vFormsText('Code temporaire', 'One-time code') : vFormLabels[field])}</p><p>${copy ? vFormsText('Les autres applications peuvent lire le presse-papiers. Le coffre essaiera de l’effacer après 30 secondes.', 'Other apps can read the clipboard. Vault will try to clear it after 30 seconds.') : vFormsText('La valeur sera visible pendant 10 secondes au maximum.', 'The value will be visible for up to 10 seconds.')}</p>`, vCancel() + btnS('vaconfirm:' + arg + '|' + purpose, copy ? vFormsText('Copier', 'Copy') : vFormsText('Afficher', 'Show'), 'dark'));
};
// Match the existing Vault clipboard policy. Do not retain the value after cleanup.
const vExpireCopy = (clip, held, schedule = setTimeout) => schedule(async () => {
  let clear = true;
  try { clear = (await clip.readText()) === held; } catch { /* write-only clipboard */ }
  held = null;
  if (clear) try { await clip.writeText(''); } catch { /* browser denied writing */ }
}, 30000);
const vConfirmField = async arg => {
  const [id, field, purpose] = arg.split('|'), box = $('#dlg [data-vprivate]'), seq = vPrivateSeq, button = $('#dlg [data-a^="vaconfirm:"]');
  if (!vCurrent(seq, box) || !button || button.disabled) return;
  button.disabled = true;
  const otp = field === 'totp', start = Date.now();
  const r = await (otp ? vCall('totp', { id, confirm: true }) : vCall('reveal', { id, field, purpose, confirm: true }));
  if (!vCurrent(seq, box)) return;
  const value = otp ? r.code : r.value, ms = otp ? Math.min(10000, r.expiresIn * 1000 - (Date.now() - start)) : 10000;
  if (!r.ok || typeof value !== 'string' || ms <= 0) return vFail(r);
  if (purpose === 'copy') {
    try {
      const clip = navigator.clipboard; await clip.writeText(value);
      vExpireCopy(clip, value);
      if (vCurrent(seq, box)) { vClearPrivate(); toast(vFormsText('Copié', 'Copied')); }
    } catch { if (vCurrent(seq, box)) vFail({ error: 'unavailable' }); }
    return;
  }
  vDialog(vItem(id)?.name || vFormLabels[field], `<textarea class="ccm" id="vshown" readonly autocomplete="off" spellcheck="false" aria-label="${h(vFormsText('Valeur privée', 'Private value'))}"></textarea>`, btnS('close', vFormsText('Masquer', 'Hide')));
  $('#vshown').value = value || vFormsText('Champ vide', 'Empty field');
  vPrivateTimer = setTimeout(vClearPrivate, ms);
};
const vImport = () => {
  if (VLT.readonly || vUnavailable()) return;
  vDialog(vFormsText('Importer des identifiants', 'Import logins'), `<p>${vFormsText('Export CSV de Chrome, 1Password ou Bitwarden. Ce fichier contient des mots de passe en clair. Supprime-le après l’import.', 'Choose a Chrome, 1Password or Bitwarden CSV. It contains plain-text passwords. Delete it after import.')}</p><input id="vcsv" class="in" type="file" accept=".csv,text/csv"><div id="vpreview"></div>`, vCancel() + '<button class="bt dark" disabled id="vimportconfirm">' + vFormsText('Importer', 'Import') + '</button>');
  const file = $('#vcsv'), preview = $('#vpreview'), confirm = $('#vimportconfirm'), seq = vPrivateSeq;
  file.onchange = async () => {
    preview.replaceChildren(); $('#verror').hidden = true; confirm.disabled = true;
    const csv = file.files[0]; if (!csv) return;
    if (csv.size > 900 * 1024) return vFail({ error: 'too_large' });
    file.disabled = true;
    try {
      const text = await csv.text(); if (!vCurrent(seq, file)) return;
      const r = await vCall('import', { text, dryRun: true }); if (!vCurrent(seq, file)) return;
      if (!r.ok || !r.dryRun) return vFail(r);
      preview.textContent = `${r.items.length} ${vFormsText('à importer', 'to import')} · ${r.skipped.length} ${vFormsText('ignorés', 'skipped')}`;
      for (const item of r.items.slice(0, 8)) { const line = document.createElement('p'); line.textContent = item.name; preview.append(line); }
      confirm.disabled = !r.items.length;
      confirm.onclick = async () => {
        if (vWriting || confirm.disabled || !vCurrent(seq, file) || file.files[0] !== csv) return;
        vWriting = true; file.disabled = confirm.disabled = true;
        try {
          const result = await vCall('import', { text, dryRun: false });
          if (!result.ok || result.dryRun !== false) { if (vCurrent(seq, file)) vFail(result); return; }
          if (vCurrent(seq, file)) { vClearPrivate(); toast(result.added + vFormsText(' importés', ' imported')); }
          await vRefresh();
        } finally {
          vWriting = false;
          // A new preview is required after an uncertain write; never replay it.
          if (vCurrent(seq, file)) { file.disabled = false; file.value = ''; confirm.onclick = null; preview.replaceChildren(); }
        }
      };
    } catch { if (vCurrent(seq, file)) vFail({ error: 'bad_csv' }); }
    finally { file.disabled = false; }
  };
};
const vNewHints = {
  login: vFormsText('Identifiant et mot de passe d’un site', 'User name and password for a website'),
  apikey: vFormsText('Pour un service que Kaby appelle', 'For a service Kaby calls'),
  card: vFormsText('Paiement après ton accord', 'Pay after your approval'),
  secret: vFormsText('Un code ou une phrase, sans site', 'A code or phrase, with no website'),
  s3: vFormsText('Scaleway, Paris. Lecture des réglages uniquement.', 'Scaleway, Paris. Read settings only.')
};
Object.assign(A, {
  vacode: id => {
    const item = vItem(id);
    if (VLT.readonly || vUnavailable() || item?.kind !== 'card' || item.hasCvv) return;
    vDialog(vFormsText('Enregistrer le code de sécurité ?', 'Save the security code?'), `<p><b>${h(item.name)}</b></p><p>${vFormsText('Le code sera conservé avec le numéro. Une personne qui ouvre ce coffre pourrait lire les deux. Tu peux plutôt le saisir à chaque paiement.', 'The code is stored alongside the number. Anyone who opens this vault could read both. You can enter it at checkout instead.')}</p><label class="fd"><span>${vFormsText('Code de sécurité', 'Security code')}</span><input id="vf-cvv" class="in" type="password" inputmode="numeric" maxlength="4" autocomplete="off"></label>`, vCancel() + btnS('vasave:card|' + id + '|code', vFormsText('Enregistrer', 'Save'), 'dark'));
    $('#dlg [data-vprivate]').dataset.revision = item.updatedAt;
  },
  vanew: () => vDialog(vFormsText('Ajouter au coffre', 'Add to Vault'), lines([...Object.entries(vKinds).map(([k, [title, icon]]) => it(icon, title, vNewHints[k], go1, 'vakind:' + k)), it('upload', vFormsText('Importer mes mots de passe', 'Bring all my passwords'), 'Chrome, 1Password, Bitwarden · CSV', go1, 'vaimp')]), vCancel()),
  vakind: k => vEditItem(k), vachg: id => vItem(id) && vEditItem(vItem(id).kind, vItem(id)), vasadd: id => vItem(id) && vEditItem(vItem(id).kind, vItem(id), true), vasave: vSaveItem,
  vagenerate: () => { const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%_-'; $('#vf-password').value = Array.from(crypto.getRandomValues(new Uint8Array(24)), n => alphabet[n % alphabet.length]).join(''); toast(vFormsText('Mot de passe généré', 'Password generated')); },
  vadel: id => { const item = vItem(id); if (VLT.readonly || !item) return;
    const recent = VLT.usage.get(id)?.at >= Date.now() - 30 * 864e5;
    const impact = item.kind === 's3' ? vFormsText('Le compartiment reste intact.', 'The bucket stays unchanged.') : recent ? vFormsText('Kaby a utilisé cet élément ces 30 derniers jours. Les prochains usages ne seront plus possibles.', 'Kaby used this item in the last 30 days. Future uses will no longer work.') : vFormsText('Rien ne change sur le site.', 'Nothing changes on the website.');
    sure(vFormsText('Supprimer définitivement ?', 'Delete permanently?'), `<p><b>${h(item.name)}</b></p><p>${impact}</p>`, vFormsText('Supprimer', 'Delete'), async () => {
    if (vWriting) return; vWriting = true;
    try { const r = await vCall('remove', { id, updatedAt: item.updatedAt }); if (!r.ok) return toast(vFormsText('Suppression non confirmée. Actualise la liste.', 'Deletion not confirmed. Refresh the list.')); await vRefresh(); A.nav(T1('sec').name); } finally { vWriting = false; }
  }); },
  vaimp: vImport, vasee: a => vReadField(a, 'show'), vacopy: a => vReadField(a, 'copy'), vaconfirm: vConfirmField
});
