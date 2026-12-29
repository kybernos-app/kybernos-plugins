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
  let page = 1, query = '', selected = '', local, cloud, timer, request, tab = 'performance';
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
  const originalSide = drawSide;
  drawSide = () => { originalSide(); $('#side [data-a=brush]')?.remove(); };
  A.appmenu = (_, el) => pop(el, mi('grid-2x2', T('All apps'), 'apps'), { w: 200 });
  const current = () => selected ? cloud?.computers?.find(x => x.id === selected) : local;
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
    if (saving || current()?.id !== data.id || !current()?.actions?.includes(data.action)) return;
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
          selected = ''; load();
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
  function summary() {
    const data = cloud?.summary;
    if (!data) return '';
    const tiles = [[ccT('Ordinateurs cloud', 'Cloud computers'), data.total], [ccT('Actifs', 'Awake'), data.awake],
      [ccT('En veille', 'Asleep'), data.asleep], [ccT('Charge critique', 'High load'), data.reporting ? data.high : null]];
    return `<section class="cc-summary">${tiles.map(([label, value]) => `<div><span>${label}</span><b>${fmt(value)}</b></div>`).join('')}</section>` +
      `<p class="cc-caption">${ccT('Mesures disponibles sur les machines actives', 'Awake computers reporting load')} : ${fmt(data.reporting)} / ${fmt(data.awake)}</p>`;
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
  function render() {
    if (S.page === 'devices') { $('#main').innerHTML = devices.html(); return; }
    if (['jobs', 'settings', 'gpu'].includes(S.page)) {
      const [heading, section] = { jobs: [tasks, jobs], settings: [settings, preferences], gpu: [gpuLabel, gpu] }[S.page];
      $('#main').innerHTML = `<header class="hd">${burger}<h1>${heading}</h1><span class="sp"></span><button class="ib soft" data-a="ccRefresh" aria-label="${refresh}" title="${refresh}">${ic('rotate-ccw', 17)}</button></header><div class="mfi"><div class="mcols"><div>${section.html()}</div></div></div>`;
      return;
    }
    const focus = document.activeElement?.dataset?.a;
    const rows = cloud?.computers || [];
    const toolbar = $('#cc-q').parentElement;
    toolbar.querySelector('[data-a=ccNew]')?.remove();
    toolbar.querySelector('[data-a=ccPolicy]')?.remove();
    if (cloud?.canManagePolicy) toolbar.insertAdjacentHTML('beforeend', btnS('ccPolicy', ccT('Droits de création', 'Creation rights'), 'soft'));
    if (cloud?.canCreate) toolbar.insertAdjacentHTML('beforeend', btnS('ccNew', ccT('Nouvel ordinateur', 'New computer'), 'dark', 'plus'));
    const row = x => `<button class="cc-machine" data-a="ccSelect:${h(x.id)}" aria-pressed="${selected === x.id && S.page === 'home'}">${ic(x.id ? 'cloud' : 'monitor', 18)}<span>${h(x.name)}</span>${badge(x)}${go1}</button>`;
    const note = cloud === undefined ? ccT('Lecture…', 'Loading…') : !cloud ? ccT('Liste cloud indisponible.', 'Cloud list unavailable.') : !cloud.connected ? ccT('Connecte-toi à Kybernos Cloud pour voir tes ordinateurs.', 'Sign in to Kybernos Cloud to see your computers.') : !rows.length ? (query ? ccT('Aucun résultat.', 'No results.') : ccT('Aucun ordinateur cloud dans cet espace.', 'No cloud computers in this workspace.')) : '';
    const pages = Math.ceil(cloud?.total / cloud?.pageSize);
    $('#cc-detail').innerHTML = S.page === 'home' ? (!selected ? jobs.home() + summary() : '') + (local || selected ? detail(current()) : '') : '';
    $('#cc-rows').innerHTML = (local ? row(local) : '') + rows.map(row).join('') + (note ? `<p class="cc-note" role="status">${note}</p>` : '') + (pages > 1 ? `<div class="cc-pages"><button class="bt soft" data-a="ccPrev" ${page <= 1 ? 'disabled' : ''}>${ccT('Précédent', 'Previous')}</button>${page} / ${pages}<button class="bt soft" data-a="ccNext" ${page >= pages ? 'disabled' : ''}>${ccT('Suivant', 'Next')}</button></div>` : '');
    if (focus && document.activeElement === document.body) $(`[data-a="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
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
  function change(n) { page = n; selected = ''; cloud = undefined; render(); load(); }
  A.ccPrev = () => change(page - 1);
  A.ccNext = () => change(page + 1);
  A.ccSelect = id => { selected = id || ''; tab = 'performance'; A.nav('home'); };
  A.ccTab = key => { tab = key; render(); };
  A.ccRefresh = () => { readJobs(); load(); };
  A.nav = key => {
    const previous = S.page;
    const separate = ['devices', 'jobs', 'settings', 'gpu'];
    S.page = ['computers', ...separate].includes(key) ? key : 'home';
    document.body.classList.remove('nav');
    drawSide();
    if (previous !== S.page) readJobs();
    if (separate.includes(S.page)) { render(); $('#main').scrollTop = 0; load(); return; }
    if (separate.includes(previous)) load();
    $('#main').innerHTML = `<header class="hd">${burger}<h1>${S.page === 'home' ? h(APP.name) : list}</h1><span class="sp"></span><button class="ib soft" data-a="ccRefresh" aria-label="${refresh}" title="${refresh}">${ic('rotate-ccw', 17)}</button></header><div class="cc-body"><div id="cc-detail"></div><div class="cc-line"><h2>${list}</h2><input class="in" id="cc-q" type="search" maxlength="60" aria-label="${search}" placeholder="${search}" value="${h(query)}"></div><div id="cc-rows"></div></div>`;
    $('#main').scrollTop = 0;
    $('#cc-q').oninput = e => {
      query = e.target.value;
      request?.abort(); clearTimeout(timer); timer = setTimeout(() => change(1), 300);
    };
    render();
  };
  A.nav('home');
  if (!jobsRead) readJobs();
  document.addEventListener('visibilitychange', readJobs);
  document.addEventListener('visibilitychange', load);
  load();
};
