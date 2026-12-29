/* Create or resize within the current plan. The host owns the context and single-use preview. */
window.ccProvision = ({ reload }) => {
  const t = (fr, en) => fe(fr, en);
  const create = t('Nouvel ordinateur', 'New computer'), resize = t('Changer de taille', 'Change size');
  const uses = { productivity: t('Productivité', 'Productivity'), automation: t('Automatisation', 'Automation'), business: t('Mon entreprise', 'My business'), calls: t('Appels', 'Calls'), apps: t('Applications et sites', 'Apps and sites'), studio: t('Studio créatif', 'Creative studio') };
  const modes = { sleep: t('Veille automatique', 'Automatic sleep'), always: t('Toujours actif', 'Always on') };
  const access = { me: t('Moi uniquement', 'Only me'), admins: t('Administrateurs', 'Administrators'), all: t('Toute l’équipe', 'Everyone on the team') };
  const labels = [t('Usage', 'Use'), t('Taille', 'Size'), t('Budget', 'Budget'), t('Accès', 'Access'), t('Récapitulatif', 'Summary')];
  const cancel = () => btnS('close', t('Annuler', 'Cancel'), 'soft');
  const field = (label, input) => `<label>${label}${input}</label>`;
  const input = (id, value, extra = '') => `<input class="in" id="ccp-${id}" value="${h(value)}" ${extra}>`;
  const select = (id, choices, value) => `<select class="in" id="ccp-${id}">${Object.entries(choices).map(([v, text]) => `<option value="${h(v)}"${v === value ? ' selected' : ''}>${h(text)}</option>`).join('')}</select>`;
  const gb = n => `${n} ${t('Go', 'GB')}`;
  const choice = x => `${x.shape} · ${gb(x.disk_gb)}`;
  const val = k => $(`#ccp-${k}`).value.trim();
  const row = (label, value) => `<div class="cc-pair"><span>${label}</span><b>${h(String(value))}</b></div>`;
  const price = q => {
    if (q.included) return t('Inclus dans le forfait', 'Included in the plan');
    const amount = new Intl.NumberFormat(LANG, { style: 'currency', currency: 'USD' }).format(q.price_usd);
    return amount + t(' / mois', ' / month') + (q.basis === 'awake_hours' ? t(` pour ${q.awake_hours} h`, ` for ${q.awake_hours} h`) : '');
  };
  function error(code) {
    const message = {
      stale: t('Le devis ou les places ont changé. Recommence pour les vérifier.', 'The quote or capacity changed. Start again to check.'),
      uncertain: t('Résultat inconnu. Vérifie la liste avant toute nouvelle demande.', 'Outcome unknown. Check the list before trying again.'),
      forbidden: t('Ton rôle ne permet pas cette action.', 'Your role does not allow this action.'),
      computer_not_bought: t('Aucune place disponible pour cette taille.', 'No available place for this size.'),
      invalid_name: t('Vérifie le nom de la machine.', 'Check the computer name.'),
      invalid_budget: t('Indique une limite positive en dollars ou laisse le champ vide.', 'Enter a positive dollar limit or leave it blank.'),
      busy: t('Une autre opération est en cours.', 'Another operation is in progress.'),
    }[code] || t('Impossible de vérifier cette configuration. Vérifie tes droits et ton forfait.', 'This configuration could not be verified. Check your permissions and plan.');
    dlg(t('Demande non confirmée', 'Request not confirmed'), `<p>${h(message)}</p>`, btnS('close', t('Fermer', 'Close')));
  }
  let draft, busy = false;
  async function send(op, data, callback) {
    if (busy) return;
    busy = true;
    const old = draft;
    try {
      const response = await fetch('/kybernos-cloud/fleet/' + op, { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(55000),
        ...(data ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) } : {}) });
      const answer = await response.json();
      if (data?.confirm) reload();
      if (old !== draft || !$('#dlg').open) return;
      if (!response.ok || answer.ok !== true) return error(answer.error);
      callback(answer);
    } catch { if ($('#dlg').open && old === draft) error(data?.confirm ? 'uncertain' : 'unavailable'); }
    finally { busy = false; }
  }
  function open(machine) {
    if (busy) return;
    draft = { machine, step: machine ? 1 : 0, name: '', use: 'productivity', mode: 'sleep', budget: '', access: 'me' };
    dlg(machine ? resize : create, `<p>${t('Lecture des places disponibles…', 'Checking available capacity…')}</p>`, cancel());
    return send('offers', null, data => {
      if (!machine && (!data.standing.can_create || !data.policy.enabled)) return error('forbidden');
      const regions = data.catalogue.regions.filter(r => !data.standing.regions.length || data.standing.regions.includes(r.code));
      const offers = data.offers.filter(o => !machine || o.shape !== machine.info.shape);
      if (!offers.length || (!machine && !regions.length)) return error('computer_not_bought');
      Object.assign(draft, { data, offers, regions, region: regions[0]?.code, shape: offers[0].shape, disk: offers[0].disk_gb });
      show();
    });
  }
  function show() {
    const d = draft, step = d.step, machine = d.machine;
    let body = '';
    if (step === 0) body = field(t('Nom', 'Name'), input('name', d.name, 'maxlength="60" autocomplete="off"')) + field(labels[0], select('use', uses, d.use));
    if (step === 1) {
      const shapes = Object.fromEntries(d.offers.map(o => [o.shape, o.shape]));
      body = (machine ? `<p>${h(machine.name)} · ${h(machine.info.shape)}</p>` : '') + field(labels[1], select('shape', shapes, d.shape));
      if (!machine) body += field(t('Disque', 'Disk'), select('disk', {}, '')) + field(t('Région', 'Region'), select('region', Object.fromEntries(d.regions.map(r => [r.code, r.city || r.code])), d.region)) + field('Mode', select('mode', modes, d.mode));
    }
    if (step === 2) body = field(t('Plafond mensuel des modèles (USD, facultatif)', 'Monthly model limit (USD, optional)'), input('budget', d.budget, 'inputmode="decimal" maxlength="9"')) + `<p>${t('Ce plafond concerne les modèles, pas le coût de la machine.', 'This limit covers models, not the computer’s cost.')}</p>`;
    if (step === 3) body = field(t('Qui peut l’utiliser ?', 'Who can use it?'), select('access', access, d.access)) + `<p>${t('Internet sera fermé au départ. Tu pourras choisir les sites après la création.', 'Internet starts closed. You can choose sites after creation.')}</p>`;
    if (step === 4) {
      const p = d.preview;
      body = `<h3>${h(p.name)}</h3>` + (machine ? row(t('Avant', 'Before'), choice(p.from)) + row(t('Après', 'After'), choice(p.to)) + row(t('Estimation actuelle', 'Current estimate'), price(p.previousQuote)) :
        row(labels[0], uses[d.use]) + row(labels[1], choice(p.changes)) + row(t('Région', 'Region'), p.changes.region) + row('Mode', modes[d.mode]) + row(labels[3], access[d.access]) + row(t('Plafond des modèles', 'Model limit'), d.budget ? `${d.budget} USD` : t('Non défini', 'Not set'))) +
        row(t('Estimation mensuelle', 'Monthly estimate'), price(p.quote)) + (p.quote.charged ? `<p>${t('La consommation sera déduite du budget cloud.', 'Usage is deducted from the Cloud budget.')}</p>` : '') +
        (p.restarts ? `<p>${t('La machine redémarrera. Le travail en mémoire sera perdu.', 'The computer will restart. Unsaved work will be lost.')}</p>` : '');
    }
    const next = step === 4 ? (machine ? resize : t('Créer', 'Create')) : machine || step === 3 ? t('Vérifier', 'Review') : t('Suivant', 'Next');
    dlg(machine ? resize : `${create} · ${step + 1}/5`, `<div class="cc-form"><h3>${labels[step]}</h3>${body}<p role="alert" id="ccp-error"></p></div>`, cancel() + (step > (machine ? 1 : 0) ? btnS('ccBack', t('Retour', 'Back')) : '') + btnS('ccProvisionNext', next, 'dark'));
    if (step === 1 && !machine) {
      const disks = () => {
        const options = d.offers.filter(o => o.shape === val('shape'));
        $('#ccp-disk').replaceChildren(...options.map(o => new Option(gb(o.disk_gb), String(o.disk_gb), false, o.disk_gb === d.disk)));
      };
      $('#ccp-shape').onchange = disks; disks();
    }
  }
  A.ccBack = () => { if (!busy) { draft.step = draft.machine ? 1 : draft.step - 1; show(); } };
  A.ccProvisionNext = async () => {
    if (busy || !draft) return;
    const d = draft, op = d.machine ? 'resize' : 'create';
    if (d.step === 4) {
      const payload = { ...d.payload, confirm: true, ticket: d.preview.ticket };
      return send(op, payload, ans => { if (!ans.accepted) return error('uncertain'); A.close(); toast(t('Demande acceptée', 'Request accepted')); });
    }
    if (d.step === 0) {
      d.name = val('name'); d.use = val('use');
      if (!d.name) { $('#ccp-error').textContent = t('Indique un nom.', 'Enter a name.'); return; }
    }
    if (d.step === 1) {
      d.shape = val('shape');
      if (!d.machine) Object.assign(d, { disk: Number(val('disk')), region: val('region'), mode: val('mode') });
    }
    if (d.step === 2) {
      d.budget = val('budget').replace(',', '.');
      if (d.budget && (!/^\d{1,6}(\.\d{1,2})?$/.test(d.budget) || Number(d.budget) <= 0)) { $('#ccp-error').textContent = t('Montant positif attendu, avec deux décimales au maximum.', 'Enter a positive amount with up to two decimals.'); return; }
    }
    if (!d.machine && d.step < 3) { d.step++; show(); return; }
    if (!d.machine) d.access = val('access');
    d.payload = { context: d.data.context, shape: d.shape, ...(d.machine ? { id: d.machine.id } : { name: d.name, region: d.region, disk_gb: d.disk, use_case: d.use, mode: d.mode, access: d.access,
      ...(d.budget ? { budget_nano: String(BigInt(Math.round(Number(d.budget) * 100)) * 10000000n) } : {}) }) };
    return send(op, d.payload, answer => {
      if (!answer.ticket || !answer.quote || answer.action !== op || (d.machine && answer.id !== d.machine.id)) return error('stale');
      d.preview = answer; d.step = 4; show();
    });
  };
  return { open };
};
