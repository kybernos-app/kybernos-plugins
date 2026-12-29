/* Maintenance commands always use fresh, single-use server previews. */
window.ccMaintenance = ({ reload }) => {
  const ccCareT = (fr, en) => fe(fr, en);
  const labels = { update: ccCareT('Mettre à jour', 'Update'), rollback: ccCareT('Version précédente', 'Previous version'), restore: ccCareT('Restaurer', 'Restore') };
  const cancel = () => btnS('close', ccCareT('Annuler', 'Cancel'));
  const when = raw => Number.isFinite(Date.parse(raw)) ? new Date(raw).toLocaleString(LANG) : '—';
  const root = '/kybernos-cloud/fleet/maintenance';
  let busy = false, machine, backupList, pending;
  async function send(data, done) {
    if (busy) return;
    busy = true;
    const modal = $('#dlg .db');
    const fail = code => {
      const message = code === 'uncertain' ? ccCareT('Résultat inconnu. Vérifie l’état avant toute autre action.', 'Outcome unknown. Check the computer before taking further action.')
        : code === 'stale' ? ccCareT('La situation a changé. Rouvre la maintenance.', 'The state changed. Reopen maintenance.')
        : code === 'computer_busy' ? ccCareT('La machine est occupée. Attends la fin de l’opération.', 'The computer is busy. Wait for the operation to finish.')
        : ccCareT('Maintenance indisponible ou accès refusé.', 'Maintenance is unavailable or access was refused.');
      dlg('Maintenance', `<p role="alert">${message}</p>`, btnS('close', ccCareT('Fermer', 'Close')));
    };
    try {
      const response = await fetch(root + (data ? '/set' : '?id=' + encodeURIComponent(machine.id)), { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(50000),
        ...(data ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) } : {}) });
      const ans = await response.json();
      if (data?.confirm) reload();
      if (!$('#dlg').open || $('#dlg .db') !== modal) return;
      if (!response.ok || !ans.ok) return fail(ans.error);
      done(ans);
    } catch { if ($('#dlg').open && $('#dlg .db') === modal) fail(data?.confirm ? 'uncertain' : 'unavailable'); }
    finally { busy = false; }
  }
  function open(x) {
    if (busy) return;
    machine = x; pending = null; backupList = [];
    dlg('Maintenance', `<p>${ccCareT('Lecture des versions et sauvegardes…', 'Checking versions and backups…')}</p>`, cancel());
    return send(null, answer => {
      const { computer, update, backups } = answer;
      if (computer.id !== x.id) throw new Error('stale');
      backupList = backups.kept ? backups.backups : [];
      const options = backupList.map((b, i) => `<option value="${i}">${h(when(b.at))}</option>`).join('');
      const state = !update.supported ? ccCareT('Mises à jour non prises en charge.', 'Updates are not supported.') : update.updating ? ccCareT('Mise à jour en cours.', 'Update in progress.') : update.available ? ccCareT('Une nouvelle version est disponible.', 'A new version is available.') : ccCareT('Aucune mise à jour proposée.', 'No update offered.');
      const versions = update.supported && !update.updating ? `<div class="cc-line">${update.available ? btnS('ccCareAction:update', labels.update) : ''}${update.previous ? btnS('ccCareAction:rollback', labels.rollback) : ''}</div>` : '';
      const copies = options ? `<select class="in" id="cc-copy" aria-label="${ccCareT('Sauvegarde', 'Backup')}">${options}</select>${btnS('ccCareAction:restore', labels.restore)}` : `<p>${ccCareT('Aucune sauvegarde disponible.', 'No backup available.')}</p>`;
      dlg(h(computer.name), `<div class="cc-form"><h3>Version · ${h(update.version || '—')}</h3><p>${state}</p>${versions}<h3>${ccCareT('Sauvegardes', 'Backups')}</h3>${copies}</div>`, btnS('close', ccCareT('Fermer', 'Close')));
    });
  }
  A.ccCareAction = action => {
    if (!Object.hasOwn(labels, action) || busy) return;
    const body = { id: machine.id, action, confirm: false };
    if (action === 'restore') body.backup = backupList[$('#cc-copy').value]?.id;
    return send(body, p => {
      if (!p.ticket || p.id !== body.id || p.action !== action || (action === 'restore' && p.backup?.id !== body.backup)) throw new Error('stale');
      const detail = action === 'restore' ? when(p.backup.at) : `${p.version || '—'} → ${p.previous?.version || p.latest_version || '—'}`;
      const warning = action === 'restore' ? ccCareT('Les tâches vont s’arrêter. Les fichiers et le profil seront remplacés par la sauvegarde choisie. Une copie de l’état actuel sera conservée.', 'Tasks will stop. The selected backup will replace the files and profile. A copy of the current state will be kept.')
        : action === 'rollback' ? ccCareT('La machine redémarrera avec les réglages et conversations de la version précédente. Les fichiers seront conservés.', 'The computer will restart with the previous settings and chats. Files will be kept.')
        : ccCareT('La mise à jour redémarre la machine et interrompt les tâches. Fichiers et réglages sont conservés.', 'Updating restarts the computer and interrupts tasks. Files and settings are kept.');
      pending = { ...body, confirm: true, ticket: p.ticket };
      dlg(labels[action], `<div class="cc-form"><h3>${h(p.name)}</h3><b>${h(detail)}</b><p>${warning}</p></div>`, cancel() + btnS('ccCareConfirm', ccCareT('Confirmer', 'Confirm'), 'dark'));
    });
  };
  A.ccCareConfirm = () => {
    if (!pending || busy || !$('#dlg').open) return;
    const payload = pending; pending = null;
    return send(payload, ans => {
      if (!ans.accepted) throw new Error('uncertain');
      A.close(); toast(ccCareT('Opération lancée', 'Operation started'));
    });
  };
  return { open };
};
