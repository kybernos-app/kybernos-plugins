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
  APPS[S.app] = { icon: APP.icon, color: APP.color, side: side([[home, 'house', 'home'], [list, 'server', 'computers'], [ccT('Appareils', 'Devices'), 'smartphone', 'devices']]) };
  const originalSide = drawSide;
  drawSide = () => { originalSide(); $('#side [data-a=brush]')?.remove(); };
  A.appmenu = (_, el) => pop(el, mi('grid-2x2', T('All apps'), 'apps'), { w: 200 });
  const current = () => selected ? cloud?.computers?.find(x => x.id === selected) : local;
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
    if (x.info && tab === 'overview') return title + identity(x.info);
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
    const focus = document.activeElement?.dataset?.a;
    const rows = cloud?.computers || [];
    const row = x => `<button class="cc-machine" data-a="ccSelect:${h(x.id)}" aria-pressed="${selected === x.id && S.page === 'home'}">${ic(x.id ? 'cloud' : 'monitor', 18)}<span>${h(x.name)}</span>${badge(x)}${go1}</button>`;
    const note = cloud === undefined ? ccT('Lecture…', 'Loading…') : !cloud ? ccT('Liste cloud indisponible.', 'Cloud list unavailable.') : !cloud.connected ? ccT('Connecte-toi à Kybernos Cloud pour voir tes ordinateurs.', 'Sign in to Kybernos Cloud to see your computers.') : !rows.length ? (query ? ccT('Aucun résultat.', 'No results.') : ccT('Aucun ordinateur cloud dans cet espace.', 'No cloud computers in this workspace.')) : '';
    const pages = Math.ceil(cloud?.total / cloud?.pageSize);
    $('#cc-detail').innerHTML = S.page === 'home' ? (!selected ? summary() : '') + (local || selected ? detail(current()) : '') : '';
    $('#cc-rows').innerHTML = (local ? row(local) : '') + rows.map(row).join('') + (note ? `<p class="cc-note" role="status">${note}</p>` : '') + (pages > 1 ? `<div class="cc-pages"><button class="bt soft" data-a="ccPrev" ${page <= 1 ? 'disabled' : ''}>${ccT('Précédent', 'Previous')}</button>${page} / ${pages}<button class="bt soft" data-a="ccNext" ${page >= pages ? 'disabled' : ''}>${ccT('Suivant', 'Next')}</button></div>` : '');
    if (focus && document.activeElement === document.body) $(`[data-a="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  }
  async function load() {
    clearTimeout(timer);
    request?.abort();
    if (document.hidden) return;
    const controller = request = new AbortController();
    if (S.page === 'devices') {
      await devices.load(controller.signal);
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
  A.ccRefresh = () => { load(); };
  A.nav = key => {
    const previous = S.page;
    S.page = ['computers', 'devices'].includes(key) ? key : 'home';
    document.body.classList.remove('nav');
    drawSide();
    if (S.page === 'devices') { render(); $('#main').scrollTop = 0; load(); return; }
    if (previous === 'devices') load();
    $('#main').innerHTML = `<header class="hd">${burger}<h1>${S.page === 'home' ? h(APP.name) : list}</h1><span class="sp"></span><button class="ib soft" data-a="ccRefresh" aria-label="${refresh}" title="${refresh}">${ic('rotate-ccw', 17)}</button></header><div class="cc-body"><div id="cc-detail"></div><div class="cc-line"><h2>${list}</h2><input class="in" id="cc-q" type="search" maxlength="60" aria-label="${search}" placeholder="${search}" value="${h(query)}"></div><div id="cc-rows"></div></div>`;
    $('#main').scrollTop = 0;
    $('#cc-q').oninput = e => {
      query = e.target.value;
      request?.abort(); clearTimeout(timer); timer = setTimeout(() => change(1), 300);
    };
    render();
  };
  A.nav('home');
  document.addEventListener('visibilitychange', load);
  load();
};
