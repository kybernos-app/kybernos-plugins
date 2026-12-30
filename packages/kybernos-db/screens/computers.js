/* Read-only Cloud & Computers. Keep the two sources independent: the local machine
   is useful even without a Cloud account. No table or browser storage. */
window.KB_START = () => {
  const ccT = (fr, en) => fe(fr, en);
  ICONS.cloud = '<path d="M6 19a5 5 0 0 1-1-9.9 7 7 0 0 1 13.6 1.4A4.3 4.3 0 0 1 18 19Z"/>';
  ICONS.server = '<rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/><path d="M7 7h1M7 17h1"/>';
  ICONS.cpu = '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3M9 9h6v6H9z"/>';
  const home = ccT('Accueil', 'Home'), list = ccT('Ordinateurs', 'Computers');
  const here = ccT('Cet ordinateur', 'This computer'), search = ccT('Rechercher un ordinateur cloud', 'Search cloud computers');
  const refresh = ccT('Actualiser', 'Refresh'), missing = ccT('Mesures indisponibles', 'Readings unavailable');
  const states = { awake: ccT('Actif', 'Awake'), asleep: ccT('En veille', 'Asleep'), waking: ccT('Démarrage', 'Waking up'), winding_down: ccT('Mise en veille', 'Going to sleep'), off: ccT('Arrêté', 'Off') };
  const levels = { ok: ccT('Charge légère', 'Light load'), busy: ccT('Charge élevée', 'Busy'), high: ccT('Charge critique', 'High load') };
  const fmt = (v, suffix = '') => Number.isFinite(v) ? v.toLocaleString(LANG, { maximumFractionDigits: 2 }) + suffix : '—';
  const tone = x => ({ ok: 'green', busy: 'orange', high: 'red' })[x.stats?.level] || 'gray';
  const badge = x => bdg(levels[x.stats?.level] || states[x.state] || missing, tone(x));
  let page = 1, query = '', selected = null, local, cloud, timer, request, tab = 'performance', focusDetail = false;
  document.documentElement.lang = LANG;
  document.title = S.app = APP.name;
  watchDocTheme();
  const devices = window.ccDevices({ redraw: render });
  const privateServers = window.ccPrivate({ redraw: render, reload: load });
  const spending = window.ccSpending({ reload: load });
  const preferences = {
    load: signal => Promise.all([spending.load(signal), privateServers.load(signal)]),
    html: () => spending.html() + privateServers.html(),
  };
  A.ccBudget = () => { if (current()?.actions?.includes('mode')) return spending.open(current().id); };
  const settings = ccT('Réglages', 'Settings');
  const gpu = window.ccGpu({ redraw: render, reload: load });
  const gpuLabel = ccT('GPU et modèles', 'GPU and models');
  const provision = window.ccProvision({ reload: load });
  const permissions = window.ccAccess({ reload: load });
  const maintenance = window.ccMaintenance({ reload: load });
  A.ccShare = () => { if (cloud?.team && current()?.id) return permissions.open(selected); };
  A.ccPolicy = () => { if (cloud?.canManagePolicy) return permissions.open(); };
  A.ccCare = () => { if (current()?.actions?.includes('mode')) return maintenance.open(current()); };
  A.ccNew = () => { if (cloud?.canCreate) return provision.open(); };
  A.ccResize = () => { if (current()?.actions?.includes('mode')) return provision.open(current()); };
  const jobs = window.ccJobs({ redraw: render }), tasks = ccT('Tâches', 'Tasks');
  let jobsRead;
  function readJobs() {
    jobsRead?.abort();
    const controller = jobsRead = new AbortController();
    if (document.hidden || !['home', 'jobs'].includes(S.page)) return;
    jobs.load(controller.signal).then(() => { if (!controller.signal.aborted) render(); });
  }
  APPS[S.app] = { icon: APP.icon, color: APP.color, side: side([[home, 'house', 'home'], [list, 'server', 'computers'], [gpuLabel, 'cpu', 'gpu'], [tasks, 'list-checks', 'jobs'], [ccT('Appareils', 'Devices'), 'smartphone', 'devices'], [settings, 'settings', 'settings']]) };
  PARTS.chrome = { kaby: 'host', boardHome: false };
  A.appmenu = (_, el) => pop(el, mi('grid-2x2', T('All apps'), 'apps'), { w: 200 });
  const current = () => selected === null ? null : selected === '' ? local : cloud?.computers?.find(x => x.id === selected);
  const controls = {
    delete: [ccT('Supprimer', 'Delete'), ccT('Les tâches seront interrompues. La machine et son disque seront définitivement supprimés. L’abonnement reste inchangé : toute place payante reste facturée.', 'Tasks will stop. The computer and its disk will be permanently deleted. Your subscription does not change: paid places remain on the invoice.')],
    resume: [ccT('Démarrer', 'Start'), ccT('Les tâches pourront reprendre. Le temps de fonctionnement sera décompté du forfait.', 'Tasks may resume. Runtime counts against the plan.')],
    suspend: [ccT('Mettre en veille', 'Sleep'), ccT('La mémoire est conservée. Une tâche pourra réveiller cet ordinateur.', 'Memory is preserved. A task may wake this computer.')],
    stop: [ccT('Arrêter', 'Stop'), ccT('Les tâches en cours seront interrompues. Les fichiers restent, mais la mémoire est perdue. Seul un démarrage manuel le réveillera.', 'Running tasks will stop. Files are kept, but memory is lost. A manual start is required.')],
    network: [ccT('Accès Internet', 'Internet access'), ccT('Ce changement redémarre la machine et interrompt les tâches de toutes les personnes qui l’utilisent.', 'This change restarts the computer and interrupts tasks for everyone using it.')],
    mode: [ccT('Mode de veille', 'Sleep mode'), ccT('Ce réglage affecte tout le monde. Le mode permanent peut consommer plus d’heures.', 'This affects everyone. Always-on mode may consume more hours.')],
  };
  const choices = { public: ccT('Tout Internet', 'All sites'), list: ccT('Sites autorisés', 'Selected sites'), closed: ccT('Fermé', 'Closed'), sleep: ccT('Veille automatique', 'Automatic sleep'), always: ccT('Toujours actif', 'Always on') };
  const refused = {
    stale: ccT('La situation a changé ou la confirmation a expiré. Actualise la fiche.', 'The state changed or the confirmation expired. Refresh the computer.'),
    forbidden: ccT('Action indisponible pour ce compte ou cet état.', 'Not available to this account or in this state.'),
    budget_exhausted: ccT('Le budget cloud est épuisé.', 'Cloud budget exhausted.'),
    run_hours_exhausted: ccT('Le quota d’heures est épuisé.', 'No runtime hours left.'),
    invalid_request: ccT('Vérifie les réglages et les noms de domaine.', 'Check the settings and domain names.'),
    uncertain: ccT('Résultat inconnu. Vérifie la machine avant toute autre action.', 'Outcome unknown. Check the computer before doing anything else.'),
  };
  let pending = null, saving = false;
  const cancel = () => btnS('close', ccT('Annuler', 'Cancel'), 'soft');
  const showError = code => dlg(ccT('Commande non confirmée', 'Command not confirmed'), `<p>${refused[code] || ccT('Action refusée ou serveur indisponible.', 'Action refused or server unavailable.')}</p>`, btnS('close', ccT('Fermer', 'Close'), 'soft'));
  const command = async (data, confirm) => {
    if (saving || !selected || current()?.id !== data.id || !current()?.actions?.includes(data.action)) return;
    saving = true;
    const name = current().name;
    pending = null;
    try {
      const r = await fetch('/kybernos-cloud/fleet/control', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...data, confirm }), signal: AbortSignal.timeout(36000) });
      const ans = await r.json();
      if (!r.ok || !ans.ok) return showError(ans.error);
      if (confirm) {
        if (!ans.accepted) return showError('uncertain');
        if (data.action === 'delete') {
          selected = null; load();
          return dlg(ans.gone ? ccT('Ordinateur supprimé', 'Computer deleted') : ccT('Suppression en cours', 'Deletion in progress'), `<p>${ccT('Places inutilisées toujours facturées', 'Unused places still being billed')} : ${fmt(ans.paid)}</p>`, btnS('close', ccT('Fermer', 'Close')));
        }
        A.close(); toast(ccT('Demande acceptée. Vérification de l’état…', 'Request accepted. Checking status…')); load(); return;
      }
      if (!ans.ticket || ans.name !== name || current()?.id !== data.id || ans.action !== data.action) return showError('stale');
      const [label, warning] = controls[data.action];
      const net = ans.changes?.network;
      const value = choices[net?.mode || ans.changes?.mode];
      const sites = net?.allow?.map(site => `<li>${h(site)}</li>`).join('');
      pending = { ...data, ticket: ans.ticket };
      if (data.action === 'delete') {
        dlg(h(label), `<div class="cc-form"><h3>${h(name)}</h3><p>${warning}</p><label>${ccT('Recopie le nom pour confirmer', 'Type the name to confirm')}<input class="in" id="cc-delete-name" autocomplete="off"></label><label><input id="cc-paid" type="checkbox"> ${ccT('Je comprends que la facturation continue.', 'I understand billing continues.')}</label></div>`, cancel() + btnS('ccConfirm', label, 'dark'));
        const check = () => { $('#dlg [data-a=ccConfirm]').disabled = $('#cc-delete-name').value !== name || !$('#cc-paid').checked; };
        $('#cc-delete-name').oninput = check; $('#cc-paid').onchange = check; check(); return;
      }
      dlg(h(label), `<h3>${h(name)}</h3>${value ? `<p>${h(value)}</p>` : ''}${sites ? `<ul class="cc-sites">${sites}</ul>` : ''}<p>${warning}</p>`, cancel() + btnS('ccConfirm', ccT('Confirmer', 'Confirm'), 'dark'));
    } catch { showError(confirm ? 'uncertain' : 'unavailable'); } finally { saving = false; }
  };
  A.ccConfirm = () => {
    if (!pending || !$('#dlg').open) return;
    if (pending.action === 'delete') {
      if (!$('#cc-paid')?.checked || $('#cc-delete-name')?.value !== current()?.name) return;
      return command({ ...pending, typedName: $('#cc-delete-name').value, acknowledgeBilling: true }, true);
    }
    return command(pending, true);
  };
  A.ccControl = action => {
    const x = current();
    if (!x?.actions?.includes(action) || saving) return;
    if (action === 'delete') return command({ id: x.id, action }, false);
    if (action !== 'network') return command({ id: x.id, action, ...(action === 'mode' ? { mode: x.info.mode === 'always' ? 'sleep' : 'always' } : {}) }, false);
    const options = ['closed', 'list', 'public'].map(k => `<option value="${k}" ${x.info.network === k ? 'selected' : ''}>${choices[k]}</option>`).join('');
    dlg(controls.network[0], `<h3>${h(x.name)}</h3><select class="in" id="cc-net" aria-label="${controls.network[0]}">${options}</select><label id="cc-hosts-label">${ccT('Remplacer toute la liste (20 domaines maximum, un par ligne)', 'Replace the entire list (up to 20 domains, one per line)')}<textarea class="in" id="cc-hosts" rows="6" maxlength="5100"></textarea></label>`, cancel() + btnS('ccNetwork', ccT('Vérifier', 'Review'), 'dark'));
    const select = $('#cc-net');
    select.onchange = () => { $('#cc-hosts-label').hidden = select.value !== 'list'; };
    select.onchange();
  };
  A.ccNetwork = () => {
    const mode = $('#cc-net').value;
    const allow = mode === 'list' ? $('#cc-hosts').value.split(/\s+/).filter(Boolean) : [];
    return command({ id: selected, action: 'network', network: { mode, allow } }, false);
  };
  function localView(r) {
    const stats = r ? { level: r.level, cpuPerCore: r.loadPerCpu, cpu: r.cpu?.pressure, memoryUsedPct: r.mem?.usedPct,
      running: r.inFlight, waiting: r.waiting, allowed: r.allowed, sub: r.subagents, memory: r.mem } : null;
    return { name: here, id: '', stats, series: r?.series };
  }
  function spark(values, max, points) {
    if (!values || values.filter(Number.isFinite).length < 2) return `<small>${ccT('Historique en cours de collecte', 'Collecting history')}</small>`;
    const scale = Math.max(max, ...values.filter(Number.isFinite));
    const path = values.map((n, i) => {
      if (!Number.isFinite(n)) return '';
      const x = points ? 300 - (Date.now() - points[i].at) / 1000 : 300 - (values.length - 1 - i) * 10;
      return `${Number.isFinite(values[i - 1]) ? 'L' : 'M'}${x},${42 - n * 38 / scale}`;
    }).join(' ');
    return `<svg class="cc-trend" aria-hidden="true" viewBox="0 0 300 46" preserveAspectRatio="none"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
  }
  const dateText = value => Number.isFinite(value) ? new Date(value).toLocaleString(LANG, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  function identity(info) {
    const access = { me: ccT('Propriétaire', 'Owner'), some: ccT('Membres choisis', 'Selected members'), admins: ccT('Administrateurs', 'Administrators'), all: ccT('Toute l’équipe', 'Everyone on the team') };
    const network = { closed: ccT('Fermé', 'Closed'), list: ccT('Sites autorisés', 'Selected sites'), public: ccT('Tout Internet', 'All sites') };
    const duration = Number.isFinite(info.runSeconds) ? `${Math.floor(info.runSeconds / 3600)} h ${Math.floor(info.runSeconds % 3600 / 60)} min` : '—';
    const facts = (label, items) => `<section><h3>${label}</h3><dl>${items.map(([key, value]) => `<div><dt>${key}</dt><dd>${h(value ?? '—')}</dd></div>`).join('')}</dl></section>`;
    return `<div class="cc-facts">` + facts(ccT('Configuration', 'Configuration'), [
      [ccT('Région', 'Region'), info.region], [ccT('Taille', 'Size'), info.shape], [ccT('Disque', 'Disk'), fmt(info.diskGb, ccT(' Go', ' GB'))],
      [ccT('Accès', 'Access'), access[info.access]], ['Internet', network[info.network]], [ccT('Applications installées', 'Installed apps'), fmt(info.apps)], ['Version', info.version],
    ]) + facts(ccT('Activité', 'Activity'), [
      [ccT('Création', 'Created'), dateText(info.created)], [ccT('Dernière activité', 'Last active'), dateText(info.lastActive)],
      [ccT('Durée ce mois-ci (UTC)', 'Runtime this month (UTC)'), duration], [ccT('Dernière sauvegarde', 'Last backup'), dateText(info.backup)],
      [ccT('Prochain réveil', 'Next wake'), dateText(info.nextWake)], [ccT('Mode', 'Mode'), { always: ccT('Toujours actif', 'Always on'), sleep: ccT('Veille automatique', 'Automatic sleep') }[info.mode]],
    ]) + '</div>';
  }
  function detail(x) {
    if (!x) return `<p class="cc-note">${ccT('Cet ordinateur ne figure plus dans la liste.', 'This computer is no longer listed.')}</p>`;
    const s = x.stats;
    const tabs = [['performance', ccT('Performances', 'Performance')], ['overview', ccT('Vue d’ensemble', 'Overview')]];
    const notice = x.info?.repair === 'team' ? ccT('L’équipe Kybernos a été avertie.', 'The Kybernos team has been notified.') : x.info?.repair === 'auto' ? ccT('Réparation automatique en cours.', 'Automatic repair in progress.') : x.info?.resizing ? ccT('Changement de taille en cours.', 'Changing size.') : '';
    const title = `<div class="cc-line"><h2>${h(x.name)}</h2>${badge(x)}</div>` + (notice ? `<p class="cc-note" role="status">${notice}</p>` : '') +
      (x.info ? `<div class="cc-line">${tabs.map(([key, label]) => `<button class="bt ${tab === key ? 'dark' : 'soft'}" aria-pressed="${tab === key}" data-a="ccTab:${key}">${label}</button>`).join('')}</div>` : '');
    if (x.info && tab === 'overview') {
      const buttons = (x.actions || []).filter(key => Object.hasOwn(controls, key)).map(key => btnS('ccControl:' + key, controls[key][0], 'soft')).join('');
      const size = x.actions?.includes('mode') ? btnS('ccResize', ccT('Changer de taille', 'Change size'), 'soft') : '';
      const share = cloud?.team ? btnS('ccShare', ccT('Partage', 'Sharing'), 'soft') : '';
      const care = size ? btnS('ccBudget', 'Budget', 'soft') + btnS('ccCare', 'Maintenance', 'soft') : '';
      return title + identity(x.info) + (buttons || share ? `<div class="cc-line">${buttons}${size}${share}${care}</div>` : '');
    }
    if (!s) return title + `<p class="cc-note">${x.state === 'asleep' ? ccT('Aucune mesure pendant la veille.', 'No readings while asleep.') : missing}</p>`;
    const pair = (label, v) => `<div class="cc-pair"><span>${label}</span><b>${v}</b></div>`;
    const card = (icon, label, value, pct, fields, trend) => `<section><h3>${ic(icon, 17)}${label}</h3><div class="cc-value">${Number.isFinite(pct) ? `<i style="--pct:${Math.max(0, Math.min(100, pct))}%"></i>` : ''}${value}</div>${fields}<footer>${trend}</footer></section>`;
    const series = (key, field, max) => spark(x.series?.[key] || x.history?.map(p => p[field]), max, x.history);
    const cpu = card('cpu', ccT('Processeur', 'Processor'), x.id ? fmt(s.cpuPerCore) : fmt(s.cpu, '%'), s.cpu,
      (x.id ? `<p>${ccT('Charge par cœur', 'Load per core')}</p>` : pair(ccT('Charge par cœur', 'Load per core'), fmt(s.cpuPerCore))) + pair(ccT('Seuil élevé', 'Busy at'), fmt(1.5)) + pair(ccT('Seuil critique', 'High at'), fmt(2.5)), series('cpu', 'cpuPerCore', x.id ? 2.5 : 100));
    const mem = card('server', ccT('Mémoire utilisée', 'Memory used'), fmt(s.memoryUsedPct, '%'), s.memoryUsedPct,
      pair(ccT('Disponible', 'Available'), Number.isFinite(s.memoryUsedPct) ? fmt(100 - s.memoryUsedPct, '%') : '—') + (s.memory ? pair('Kybernos', fmt(s.memory.kybernosPct, '%')) + pair(ccT('Autres apps', 'Other apps'), fmt(s.memory.otherPct, '%')) : ''), series('mem', 'memoryUsedPct', 100));
    const runs = card('zap', ccT('Automatisations', 'Automations'), fmt(s.running) + ' / ' + fmt(s.allowed), null,
      pair(ccT('En attente', 'Waiting'), fmt(s.waiting)) + (s.sub ? pair(ccT('Sous-agents actifs', 'Active subagents'), fmt(s.sub.active)) + pair(ccT('Appels retenus', 'Calls held back'), fmt(s.sub.refused)) : ''), series('runs', 'running', 1));
    return title + `<div class="cc-caption">${ccT('5 dernières minutes · actualisation toutes les 10 s', 'Last 5 minutes · refreshes every 10 s')}${s.at ? ' · ' + ccT('Mesure à ', 'Reading at ') + new Date(s.at).toLocaleTimeString(LANG) : ''}</div><div class="cc-grid" data-tone="${tone(x)}">${cpu}${mem}${runs}</div>`;
  }
  const headingBar = (title, icon, more = '') => moduleHeader({
    kind: S.page === 'home' ? 'home' : 'page', icon, title,
    actions: `<button class="ib soft" data-a="ccRefresh" aria-label="${h(refresh)}" title="${h(refresh)}">${ic('rotate-ccw', 17)}</button>${more}`,
  });
  /* ---------- the home: decisions, real suggestions, honest indicators, live work and outcomes ---------- */
  const backBar = () => `<div class="cc-back"><button class="bt soft" data-a="ccBack">${ic('chevron-left', 16)}<span>${ccT('Tous les ordinateurs', 'All computers')}</span></button></div>`;
  const block = (w, html) => `<div class="bk w${w}">${html}</div>`;
  const cardBlock = (title, body) => `<section class="card cc-block"><h3>${h(title)}</h3>${body}</section>`;
  const kpi = (label, value, sub) => `<button class="card kpi" data-a="nav:computers"><span>${h(label)}</span><strong>${h(value)}</strong><small>${h(sub)}</small></button>`;
  const clockText = value => Number.isFinite(value) ? new Date(value).toLocaleTimeString(LANG) : '—';
  const jobsHint = ov => {
    const [text, role] = ov.status === 'signed-out'
      ? [ccT('Connecte-toi à Kybernos Cloud pour voir les tâches et validations de commandes.', 'Sign in to Kybernos Cloud to see tasks and command approvals.'), 'status']
      : ov.status === 'scope'
        ? [ccT('Les tâches et validations ne sont montrées que dans ton espace personnel pour l’instant.', 'Tasks and command approvals are only shown in your personal workspace for now.'), 'status']
        : ov.status === 'error'
          ? [ccT('Les tâches et validations ne sont pas disponibles pour l’instant.', 'Tasks and approvals are not available right now.'), 'alert']
          : [ccT('Lecture des tâches et validations…', 'Reading tasks and approvals…'), 'status'];
    return `<p class="hint" role="${role}">${h(text)}</p>`;
  };
  function decisionsBlock(ov) {
    const title = ccT('Ce qui t’attend', 'Waiting for You');
    if (ov.status !== 'ok') return block(4, cardBlock(title, jobsHint(ov)));
    if (ov.pending > 0) return block(4, jobs.home() + ov.approvalErrors);
    if (ov.approvalErrors) return block(4, cardBlock(title, ov.approvalErrors));
    return block(4, cardBlock(title, `<p class="hint mkok">${ic('circle-check', 16)}${h(ccT('Rien ne t’attend.', 'Nothing is waiting for you.'))}</p>`));
  }
  function suggestionRows() {
    if (!cloud?.connected || !Array.isArray(cloud.computers)) return [];
    const out = [];
    const push = (icon, title, sub, a) => { if (out.length < 3) out.push({ icon, title, sub, a }); };
    for (const x of cloud.computers) {
      const name = x.name || ccT('Ordinateur', 'Computer'), info = x.info || {};
      if (x.stats?.level === 'high') push('triangle-alert', ccT(`Charge critique sur « ${name} »`, `High load on “${name}”`), ccT('Mesure à ', 'Reading at ') + clockText(x.stats.at), 'ccSelect:' + x.id);
      else if (info.repair === 'team' || info.repair === 'auto') push('wrench', ccT(`Réparation en cours sur « ${name} »`, `Repair in progress on “${name}”`), info.repair === 'team' ? ccT('L’équipe Kybernos a été avertie.', 'The Kybernos team has been notified.') : ccT('Réparation automatique en cours.', 'Automatic repair in progress.'), 'ccSelect:' + x.id);
      else if (info.resizing) push('gauge', ccT(`Changement de taille en cours sur « ${name} »`, `Resizing “${name}”`), ccT('Voir la fiche', 'View details'), 'ccSelect:' + x.id);
    }
    const now = Date.now();
    for (const x of cloud.computers) {
      const t = x.info?.lastActive;
      if (x.state === 'awake' || !Number.isFinite(t) || now - t < 30 * 864e5) continue;
      const days = Math.floor((now - t) / 864e5), name = x.name || ccT('Ordinateur', 'Computer');
      push('clock', ccT(`« ${name} » : dernière activité il y a ${days} jours`, `“${name}”: last active ${days} days ago`), ccT('Dernière activité : ', 'Last active: ') + dateText(t), 'ccSelect:' + x.id);
    }
    if (out.length < 3 && cloud.summary?.reporting > 0 && cloud.summary.high > 0 && !cloud.computers.some(x => x.stats?.level === 'high')) {
      const n = cloud.summary.high;
      push('triangle-alert', ccT(`${fmt(n)} ordinateur${n === 1 ? '' : 's'} en charge critique`, `${fmt(n)} computer${n === 1 ? '' : 's'} with high load`), ccT('Voir la liste complète', 'See the full list'), 'nav:computers');
    }
    return out;
  }
  function suggestionsBlock() {
    const rows = suggestionRows();
    if (!rows.length) return '';
    const view = ccT('Voir', 'View');
    return block(4, cardBlock(ccT('Suggestions', 'Suggestions'), lines(rows.map(s => it(s.icon, s.title, s.sub, btnS(s.a, view, 'soft'))))));
  }
  function indicatorsBlock() {
    const s = cloud.summary, reporting = s.reporting > 0;
    return [
      block(1, kpi(ccT('Ordinateurs cloud', 'Cloud computers'), fmt(s.total), ccT('dans cet espace', 'in this workspace'))),
      block(1, kpi(ccT('Actifs maintenant', 'Awake now'), fmt(s.awake), ccT('sur ', 'of ') + fmt(s.total))),
      block(1, kpi(ccT('En veille', 'Asleep'), fmt(s.asleep), ccT('sur ', 'of ') + fmt(s.total))),
      block(1, kpi(ccT('Charge critique', 'High load'), reporting ? fmt(s.high) : '—', reporting ? ccT(`${fmt(s.reporting)} / ${fmt(s.awake)} actifs mesurés`, `${fmt(s.reporting)} of ${fmt(s.awake)} awake measured`) : ccT('mesures indisponibles', 'readings unavailable'))),
    ].join('');
  }
  function runningBlock(ov) {
    const measured = (cloud?.computers || []).filter(x => x.stats && Number.isFinite(x.stats.running));
    const rows = measured.filter(x => x.stats.running > 0);
    let body;
    if (!measured.length) body = `<p class="hint">${h(cloud?.summary?.reporting > 0 ? ccT('Compteur d’automatisations non rapporté.', 'Automation counter not reported.') : ccT('Aucune mesure : aucun ordinateur actif ne rapporte.', 'No readings: no awake computer is reporting.'))}</p>`;
    else if (!rows.length) body = `<p class="hint">${h(ccT('Aucune automatisation en cours sur les ordinateurs mesurés.', 'No automations running on the reporting computers.'))}</p>`;
    else body = lines(rows.slice(0, 5).map(x => {
      const s = x.stats, bits = [ccT(`${fmt(s.running)} en cours sur ${fmt(s.allowed)} autorisées`, `${fmt(s.running)} running of ${fmt(s.allowed)} allowed`)];
      if (Number.isFinite(s.waiting) && s.waiting > 0) bits.push(ccT(`${fmt(s.waiting)} en attente`, `${fmt(s.waiting)} waiting`));
      return it('zap', x.name || ccT('Ordinateur', 'Computer'), bits.join(' · '), bdg(`${fmt(s.running)} / ${fmt(s.allowed)}`, tone(x)), 'ccSelect:' + x.id);
    }));
    if (cloud.summary.total > cloud.computers.length || rows.length > 5) {
      body += `<p class="hint">${h(ccT('Aperçu partiel. Consulte la liste pour voir tous les ordinateurs.', 'Partial view. Open the list to see all computers.'))}</p>`;
    }
    if (ov.taskErrors) body += ov.taskErrors;
    return block(2, cardBlock(ccT('En cours', 'Working Now'), body));
  }
  function resultsBlock(ov) {
    let body;
    if (ov.status === 'ok') {
      const rows = (ov.runs || []).slice(0, 5);
      body = rows.length
        ? lines(rows.map(entry => ov.runLine(entry)))
        : `<p class="hint">${h(ov.unsupportedCount && !ov.supportedCount ? ccT('Aucun ordinateur compatible avec le suivi des exécutions.', 'No computer supports run history.') : ccT('Aucune exécution n’a encore été rapportée.', 'No run has been reported yet.'))}</p>`;
      if (ov.runErrors) body += ov.runErrors;
    } else body = jobsHint(ov);
    return block(2, cardBlock(ccT('Derniers résultats', 'Latest Results'), body));
  }
  function dashboard() {
    const ov = jobs.overview();
    const wrap = parts => `<div class="ho cc-home"><div class="gd">${parts.join('')}</div></div>`;
    const parts = [decisionsBlock(ov)];
    if (cloud === undefined) {
      parts.push(block(4, cardBlock(ccT('Ordinateurs cloud', 'Cloud computers'), `<p class="hint" role="status">${h(ccT('Lecture des ordinateurs cloud…', 'Reading cloud computers…'))}</p>`)));
      return wrap(parts);
    }
    if (!cloud) {
      parts.push(block(4, cardBlock(ccT('Ordinateurs cloud', 'Cloud computers'), `<p class="hint" role="status">${h(ccT('Liste cloud indisponible.', 'Cloud list unavailable.'))}</p>` + btnS('nav:computers', ccT('Ouvrir mes ordinateurs', 'Open my computers'), 'soft', 'server'))));
      return wrap(parts);
    }
    if (!cloud.connected) {
      parts.push(block(4, cardBlock(ccT('Ordinateurs cloud', 'Cloud computers'), `<p class="hint" role="status">${h(ccT('Connecte-toi à Kybernos Cloud pour voir tes ordinateurs.', 'Sign in to Kybernos Cloud to see your computers.'))}</p><p class="hint">${h(ccT('Cet ordinateur reste disponible dans Ordinateurs, même sans compte cloud.', 'This computer stays available in Computers, even without a cloud account.'))}</p>` + btnS('nav:computers', ccT('Ouvrir mes ordinateurs', 'Open my computers'), 'soft', 'server'))));
      return wrap(parts);
    }
    if (!cloud.summary || !(cloud.summary.total > 0)) {
      parts.push(block(4, cardBlock(ccT('Ordinateurs cloud', 'Cloud computers'), `<p class="hint" role="status">${h(ccT('Aucun ordinateur cloud dans cet espace.', 'No cloud computers in this workspace.'))}</p>` + btnS('nav:computers', ccT('Voir mes ordinateurs', 'See my computers'), 'soft', 'server'))));
      return wrap(parts);
    }
    const sug = suggestionsBlock(); if (sug) parts.push(sug);
    parts.push(indicatorsBlock(), runningBlock(ov), resultsBlock(ov));
    return wrap(parts);
  }
  const card = x => {
    const remote = !!x.id, info = x.info || {}, s = x.stats, meta = [];
    if (remote) {
      if (info.shape) meta.push(info.shape);
      if (Number.isFinite(info.diskGb)) meta.push(fmt(info.diskGb) + ccT(' Go', ' GB'));
      if (info.region) meta.push(info.region);
    }
    if (s) {
      if (Number.isFinite(s.cpuPerCore)) meta.push(ccT('Charge par cœur ', 'Load per core ') + fmt(s.cpuPerCore));
      if (Number.isFinite(s.running) && Number.isFinite(s.allowed)) meta.push(ccT('Automatisations ', 'Automations ') + fmt(s.running) + ' / ' + fmt(s.allowed));
    } else if (!remote) meta.push(ccT('Poste local', 'Local machine'));
    return `<button class="cc-card" data-a="ccSelect:${h(x.id || '')}"${remote ? '' : ' data-local="true"'}>` +
      `<span class="cc-card-head"><i class="cc-ico">${ic(remote ? 'cloud' : 'monitor', 18)}</i><span class="cc-card-kind">${remote ? ccT('Cloud', 'Cloud') : ccT('Local', 'Local')}</span>${badge(x)}</span>` +
      `<b class="cc-card-name">${h(x.name || ccT('Ordinateur', 'Computer'))}</b>` +
      (meta.length ? `<small class="cc-card-meta">${meta.map(h).join(' · ')}</small>` : '') +
      `<span class="cc-card-foot"><span>${ccT('Voir la fiche', 'View details')}</span>${go1}</span>` +
      `</button>`;
  };
  function render() {
    if (S.page === 'devices') { $('#main').innerHTML = devices.html(); return; }
    if (['jobs', 'settings', 'gpu'].includes(S.page)) {
      const [heading, section, icon] = { jobs: [tasks, jobs, 'list-checks'], settings: [settings, preferences, 'settings'], gpu: [gpuLabel, gpu, 'cpu'] }[S.page];
      $('#main').innerHTML = headingBar(heading, icon) + `<div class="mfi"><div class="mcols"><div>${section.html()}</div></div></div>`;
      return;
    }
    if (!['home', 'computers'].includes(S.page) || !$('#cc-head')) return;
    const active = document.activeElement, focus = active?.dataset?.a;
    const region = active?.closest?.('#cc-head,#cc-rows,#cc-detail,#cc-home');
    const matches = focus ? `[data-a="${CSS.escape(focus)}"]` : '';
    const index = region && focus ? [...region.querySelectorAll(matches)].indexOf(active) : -1;
    const home = S.page === 'home';
    const rows = cloud?.computers || [];
    $('#cc-head').innerHTML = home
      ? headingBar(APP.name, APP.icon, btnS('nav:computers', ccT('Mes ordinateurs', 'My computers'), 'soft', 'server'))
      : headingBar(list, 'server', (cloud?.canManagePolicy ? btnS('ccPolicy', ccT('Droits de création', 'Creation rights'), 'soft') : '') + (cloud?.canCreate ? btnS('ccNew', ccT('Nouvel ordinateur', 'New computer'), 'dark', 'plus') : ''));
    $('#cc-home').innerHTML = home ? dashboard() : '';
    $('#cc-list').hidden = home || selected !== null;
    const detailView = $('#cc-detail');
    if (home || selected === null) detailView.innerHTML = '';
    else {
      let body;
      if (selected === '') body = local ? detail(local) : `<p class="cc-note" role="status">${h(ccT('Lecture…', 'Loading…'))}</p>`;
      else if (cloud === undefined) body = `<p class="cc-note" role="status">${h(ccT('Lecture…', 'Loading…'))}</p>`;
      else if (!cloud) body = `<p class="cc-note" role="status">${h(ccT('Liste cloud indisponible.', 'Cloud list unavailable.'))}</p>`;
      else if (!cloud.connected) body = `<p class="cc-note" role="status">${h(ccT('Connecte-toi à Kybernos Cloud pour voir cet ordinateur.', 'Sign in to Kybernos Cloud to see this computer.'))}</p>`;
      else body = detail(rows.find(x => x.id === selected) || null);
      detailView.innerHTML = backBar() + body;
    }
    if (!home && selected === null) {
      const note = cloud === undefined ? ccT('Lecture…', 'Loading…') : !cloud ? ccT('Liste cloud indisponible.', 'Cloud list unavailable.') : !cloud.connected ? ccT('Connecte-toi à Kybernos Cloud pour voir tes ordinateurs.', 'Sign in to Kybernos Cloud to see your computers.') : !rows.length ? (query ? ccT('Aucun résultat.', 'No results.') : ccT('Aucun ordinateur cloud dans cet espace.', 'No cloud computers in this workspace.')) : '';
      const pages = cloud?.pageSize > 0 ? Math.ceil(cloud.total / cloud.pageSize) : 0;
      const cards = (local ? card(local) : '') + rows.map(card).join('');
      $('#cc-rows').innerHTML = (cards ? `<div class="cc-cards">${cards}</div>` : '') + (note ? `<p class="cc-note" role="status">${h(note)}</p>` : '') +
        (pages > 1 ? `<div class="cc-pages"><button class="bt soft" data-a="ccPrev" ${page <= 1 ? 'disabled' : ''}>${ccT('Précédent', 'Previous')}</button>${page} / ${pages}<button class="bt soft" data-a="ccNext" ${page >= pages ? 'disabled' : ''}>${ccT('Suivant', 'Next')}</button></div>` : '');
    } else if (!home) $('#cc-rows').innerHTML = '';
    if (index >= 0 && document.activeElement === document.body) region.querySelectorAll(matches)[index]?.focus({ preventScroll: true });
    if (focusDetail) {
      focusDetail = false;
      const target = $('#cc-detail h2') || $('#cc-detail [data-a=ccBack]');
      if (target) { if (target.tagName === 'H2') target.setAttribute('tabindex', '-1'); target.focus({ preventScroll: true }); }
    }
  }
  async function load() {
    clearTimeout(timer);
    request?.abort();
    if (document.hidden || S.page === 'jobs') return;
    const controller = request = new AbortController();
    if (['devices', 'settings', 'gpu'].includes(S.page)) {
      await ({ devices, settings: preferences, gpu })[S.page].load(controller.signal);
      if (!controller.signal.aborted) render();
      return;
    }
    const read = async url => {
      try {
        const r = await fetch(url, { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(9500)]) });
        const j = r.ok && await r.json();
        return j?.ok === true ? j : null;
      } catch { return null; }
    };
    await Promise.all([read('/kybernos/automation-load').then(r => { if (!controller.signal.aborted) { local = localView(r); render(); } }),
      read('/kybernos-cloud/fleet?' + new URLSearchParams({ page, q: query })).then(r => {
        if (controller.signal.aborted) return;
        cloud = Array.isArray(r?.computers) ? r : null;
        if (cloud && page > 1 && !cloud.computers.length) { page = 1; return load(); }
        render();
      })]);
    if (!controller.signal.aborted) timer = setTimeout(load, 10000);
  }
  function change(n) { page = n; selected = null; cloud = undefined; render(); load(); }
  A.ccPrev = () => change(page - 1);
  A.ccNext = () => change(page + 1);
  A.ccSelect = id => {
    selected = id || ''; tab = 'performance'; focusDetail = true;
    if (S.page === 'computers') { render(); $('#main').scrollTop = 0; return; }
    showNav('computers', true);
  };
  A.ccBack = () => {
    if (S.page !== 'computers' || selected === null) return;
    const was = selected;
    selected = null; tab = 'performance';
    render();
    $('#main').scrollTop = 0;
    const previous = was ? $(`#cc-rows [data-a="${CSS.escape('ccSelect:' + was)}"]`) : $('#cc-rows [data-local]');
    (previous || $('#cc-q'))?.focus?.({ preventScroll: true });
  };
  A.ccTab = key => { tab = key; render(); };
  A.ccRefresh = () => { readJobs(); load(); };
  function showNav(key, keepSelection = false) {
    const previous = S.page;
    watchSearchHint(null);
    const separate = ['devices', 'jobs', 'settings', 'gpu'];
    S.page = ['computers', ...separate].includes(key) ? key : 'home';
    if (!(keepSelection && S.page === 'computers')) selected = null;
    if (S.page === 'home') tab = 'performance';
    document.body.classList.remove('nav');
    drawSide();
    if (previous !== S.page) readJobs();
    if (separate.includes(S.page)) { render(); $('#main').scrollTop = 0; load(); return; }
    // A list filter or pagination must not narrow the dashboard's snapshot.
    if (S.page === 'home' && (page !== 1 || query)) { page = 1; query = ''; cloud = undefined; load(); }
    else if (separate.includes(previous)) load();
    $('#main').innerHTML = '<div id="cc-head"></div><div class="cc-body"><div id="cc-detail"></div><div id="cc-home"></div><div id="cc-list"><div class="cc-line"><input class="in" id="cc-q" type="search" maxlength="60" aria-label="' + h(search) + '" placeholder="' + h(search) + '" value="' + h(query) + '"></div><div id="cc-rows"></div></div></div>';
    $('#main').scrollTop = 0;
    watchSearchHint($('#cc-q'), ccT('Rechercher', 'Search'), search);
    $('#cc-q').oninput = e => {
      query = e.target.value;
      request?.abort(); clearTimeout(timer); timer = setTimeout(() => change(1), 300);
    };
    render();
  }
  A.nav = key => showNav(key);
  A.nav('home');
  if (!jobsRead) readJobs();
  document.addEventListener('visibilitychange', readJobs);
  document.addEventListener('visibilitychange', load);
  load();
};
