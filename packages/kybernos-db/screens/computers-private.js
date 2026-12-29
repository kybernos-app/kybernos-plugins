/* Private Kybernos servers and remote/on-premise computers, read-only, from the two existing status routes.
   No credentials, addresses or commands are shown or collected: connection and secrets stay in the official
   Settings pages, opened through window.__KB_SETTINGS_PAGE__. Nothing is probed or executed. */
(function () {
  'use strict';
  const ccPrivateT = (fr, en) => fe(fr, en);
  const tu = (fr, en) => ccPrivateT(fr, en);
  const PATHS = Object.freeze({ servers: '/kybernos-servers/status', remote: '/kybernos-remote-computers/status' });
  const MAX_ROWS = 50;
  const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const clean = (value, max = 80) => typeof value === 'string'
    ? [...value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/gu, ' ').trim()].slice(0, max).join('')
    : '';
  const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

  function flightFor(signal) {
    let timed = null;
    try {
      if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') timed = AbortSignal.timeout(9500);
    } catch { timed = null; }
    if (signal && timed) {
      try { if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, timed]); } catch { /* caller signal below */ }
      return signal;
    }
    return signal || timed;
  }

  async function readRoute(url, signal) {
    if (signal?.aborted) return { kind: 'aborted' };
    let res;
    try {
      const flight = flightFor(signal);
      res = await fetch(url, {
        method: 'GET', cache: 'no-store', credentials: 'same-origin',
        headers: { accept: 'application/json' }, ...(flight ? { signal: flight } : {}),
      });
    } catch { return signal?.aborted ? { kind: 'aborted' } : { kind: 'error' }; }
    if (signal?.aborted) return { kind: 'aborted' };
    if (res.status === 404 || res.status === 501) return { kind: 'missing' };
    const type = typeof res.headers?.get === 'function' ? String(res.headers.get('content-type') || '').toLowerCase() : '';
    if (type && !type.includes('json')) return { kind: 'missing' };
    if (!res.ok) return { kind: 'error' };
    let data;
    try { data = await res.json(); } catch { return { kind: 'error' }; }
    return plain(data) ? { kind: 'ok', data } : { kind: 'error' };
  }

  function serverRows(data) {
    if (data.ok !== true) return data.error === 'cloud_plugin_missing' ? { state: 'cloud-missing' } : { state: 'error' };
    if (data.cloud === null || data.cloud === undefined) return { state: 'cloud-missing' };
    const cloud = data.cloud;
    if (!plain(cloud) || !Array.isArray(cloud.servers)) return { state: 'error' };
    const rows = [];
    for (const item of cloud.servers.slice(0, MAX_ROWS)) {
      if (!plain(item)) continue;
      const name = clean(item.name, 80);
      if (name === '') continue;
      rows.push({ name, active: item.active === true, connected: typeof item.connected === 'boolean' ? item.connected : null });
    }
    if (plain(cloud.server)) {
      const name = clean(cloud.server.name, 80);
      if (name !== '' && !rows.some(row => row.active)) rows.unshift({ name, active: true, connected: typeof cloud.server.connected === 'boolean' ? cloud.server.connected : null });
    }
    if (rows.length === 0) return cloud.servers.length > 0 ? { state: 'error' } : { state: 'empty' };
    const error = typeof cloud.error === 'string' && cloud.error !== '' ? (cloud.error === 'active_unknown' ? 'active_unknown' : 'other') : '';
    return {
      state: 'ready', rows, error, forced: cloud.source === 'env',
      rejected: Array.isArray(cloud.rejected) ? Math.min(999, cloud.rejected.length) : 0,
    };
  }

  function remoteRows(data) {
    if (data.ok !== true) return { state: 'error' };
    if (!Array.isArray(data.servers) || !Array.isArray(data.computers)) return { state: 'error' };
    const counts = new Map();
    for (const c of data.computers) {
      if (!plain(c) || typeof c.server !== 'string') continue;
      const n = counts.get(c.server) || { awake: 0, asleep: 0, other: 0 };
      if (c.state === 'awake') n.awake += 1;
      else if (c.state === 'asleep') n.asleep += 1;
      else n.other += 1;
      counts.set(c.server, n);
    }
    const rows = [];
    for (const item of data.servers.slice(0, MAX_ROWS)) {
      if (!plain(item)) continue;
      const name = clean(item.name, 80);
      const type = typeof item.type === 'string' && /^[a-z0-9-]{1,24}$/.test(item.type) ? item.type : '';
      if (name === '') continue;
      const n = typeof item.id === 'string' ? counts.get(item.id) : undefined;
      rows.push({
        name, type,
        cpu: positive(item.cpu), memoryGb: positive(item.memoryGb), gpu: positive(item.gpu),
        awake: n ? n.awake : 0, asleep: n ? n.asleep : 0, other: n ? n.other : 0,
      });
    }
    if (rows.length === 0) return data.servers.length > 0 ? { state: 'error' } : { state: 'empty' };
    const usesRaw = plain(data.uses) ? data.uses : null;
    const tasks = usesRaw && Number.isInteger(usesRaw.tasks) && usesRaw.tasks >= 0 ? usesRaw.tasks : 0;
    const files = usesRaw && Number.isInteger(usesRaw.files) && usesRaw.files >= 0 ? usesRaw.files : 0;
    return { state: 'ready', rows, uses: { tasks, files } };
  }

  function typeInfo(type) {
    if (type === 'e2b') return { label: tu('E2B en ligne', 'E2B online'), caps: tu('sans GPU', 'no GPU') };
    if (type === 'e2b-own') return { label: tu('E2B auto-hébergé', 'Self-hosted E2B'), caps: tu('sans GPU', 'no GPU') };
    if (type === 'opensandbox') return { label: 'OpenSandbox', caps: tu('GPU possible', 'GPU possible') };
    return { label: tu('Type non pris en charge', 'Unsupported type'), caps: tu('capacités non communiquées', 'capabilities not reported') };
  }

  function openSettings(names) {
    const candidates = [];
    try {
      if (typeof window !== 'undefined') candidates.push(window);
      if (typeof window !== 'undefined') {
        for (const key of ['parent', 'top']) {
          try { const w = window[key]; if (w && !candidates.includes(w)) candidates.push(w); } catch { /* closed frame */ }
        }
      }
    } catch { /* no window */ }
    for (const w of candidates) {
      try {
        if (typeof w.__KB_SETTINGS_PAGE__ === 'function') { w.__KB_SETTINGS_PAGE__(names); return true; }
      } catch { /* try the next frame */ }
    }
    return false;
  }

  window.ccPrivate = ({ redraw, reload } = {}) => {
    let state = { servers: { state: 'loading' }, remote: { state: 'loading' } };
    let seq = 0;
    const repaint = () => {
      if (typeof redraw === 'function') { try { redraw(); } catch { /* caller */ } }
      else if (typeof reload === 'function') { try { reload(); } catch { /* caller */ } }
    };

    async function load(signal) {
      const mine = ++seq;
      if (signal?.aborted) return;
      const [servers, remote] = await Promise.all([readRoute(PATHS.servers, signal), readRoute(PATHS.remote, signal)]);
      if (signal?.aborted || mine !== seq) return;
      const nextServers = servers.kind === 'aborted' || remote.kind === 'aborted' ? null : {
        servers: servers.kind === 'ok' ? serverRows(servers.data) : { state: servers.kind === 'missing' ? 'missing' : 'error' },
        remote: remote.kind === 'ok' ? remoteRows(remote.data) : { state: remote.kind === 'missing' ? 'missing' : 'error' },
      };
      if (nextServers !== null) state = nextServers;
    }

    const refresh = btnS('ccPrivateRefresh', tu('Réessayer', 'Try again'), 'soft', 'rotate-ccw');
    const manageServers = () => btnS('ccPrivateServers', tu('Réglages', 'Settings'), 'soft', 'settings');
    const manageRemote = () => btnS('ccPrivateRemote', tu('Réglages', 'Settings'), 'soft', 'settings');
    const hintServers = tu('Serveurs privés ou sur site configurés sur cet ordinateur. La connexion, les adresses et les secrets se gèrent uniquement dans Réglages › Serveurs.',
      'Private or on-premise servers configured on this computer. Connection, addresses and secrets are managed only in Settings › Servers.');
    const hintRemote = tu('Serveurs de calcul configurés pour cet ordinateur (E2B, OpenSandbox). Les adresses, clés et secrets se gèrent uniquement dans Réglages › Ordinateurs distants. Aucune vérification n’est lancée ici.',
      'Compute servers configured for this computer (E2B, OpenSandbox). Addresses, keys and secrets are managed only in Settings › Remote computers. Nothing is probed here.');

    function serversHtml() {
      const s = state.servers;
      const title = ccPrivateT('Serveurs', 'Servers');
      if (s.state === 'loading') return sec(title, `<p class="hint" role="status">${h(tu('Lecture des serveurs…', 'Reading servers…'))}</p>`, manageServers(), hintServers);
      if (s.state === 'missing') {
        return sec(title, `<p class="hint">${h(tu('La gestion des serveurs n’est pas disponible sur cet ordinateur.', 'Server management is not available on this computer.'))}</p>`, '', hintServers);
      }
      if (s.state === 'cloud-missing') {
        return sec(title, `<p class="hint">${h(tu('La liste des serveurs n’est pas disponible : le module Kybernos Cloud n’est pas chargé sur cet ordinateur.', 'The server list is unavailable: the Kybernos Cloud module is not loaded on this computer.'))}</p>`, manageServers(), hintServers);
      }
      if (s.state === 'error') {
        return sec(title, `<p class="hint" role="alert">${h(tu('Les serveurs n’ont pas pu être lus.', 'Servers could not be read.'))}</p><div class="rowb">${refresh}</div>`, manageServers(), hintServers);
      }
      if (s.state === 'empty') {
        return sec(title, `<p class="hint">${h(tu('Aucun serveur n’est listé.', 'No server is listed.'))}</p>`, manageServers(), hintServers);
      }
      const rows = s.rows.map(row => {
        const badges = [];
        if (row.active) badges.push(bdg(tu('Actif', 'Active'), 'green'));
        if (row.connected === true) badges.push(bdg(tu('Connecté', 'Connected'), 'green'));
        else if (row.connected === false) badges.push(bdg(tu('Non connecté', 'Not connected'), 'gray'));
        return it('building-2', row.name, row.active ? tu('Serveur utilisé par cet ordinateur', 'Server used by this computer') : '', badges.join(' '));
      });
      const notes = [];
      if (s.error === 'active_unknown') notes.push(tu('Le serveur actif choisi n’est pas reconnu ; Kybernos Cloud reste utilisé.', 'The chosen active server is not recognized; Kybernos Cloud is used instead.'));
      else if (s.error) notes.push(tu('Le choix du serveur actif n’a pas pu être appliqué.', 'The active server choice could not be applied.'));
      if (s.rejected > 0) notes.push(tu(`${s.rejected} entrée(s) de serveur ignorée(s).`, `${s.rejected} server entry(ies) ignored.`));
      if (s.forced) notes.push(tu('Le serveur actif est imposé par cet ordinateur.', 'The active server is forced by this computer.'));
      const noteHtml = notes.map(n => `<p class="hint" role="status">${h(n)}</p>`).join('');
      return sec(title, lines(rows) + noteHtml, manageServers(), hintServers);
    }

    function remoteHtml() {
      const s = state.remote;
      const title = ccPrivateT('Ordinateurs privés et sur site', 'Private and on-premise computers');
      if (s.state === 'loading') return sec(title, `<p class="hint" role="status">${h(tu('Lecture des ordinateurs distants…', 'Reading remote computers…'))}</p>`, manageRemote(), hintRemote);
      if (s.state === 'missing') {
        return sec(title, `<p class="hint">${h(tu('La gestion des ordinateurs distants n’est pas disponible sur cet ordinateur.', 'Remote computer management is not available on this computer.'))}</p>`, '', hintRemote);
      }
      if (s.state === 'error') {
        return sec(title, `<p class="hint" role="alert">${h(tu('Les ordinateurs distants n’ont pas pu être lus.', 'Remote computers could not be read.'))}</p><div class="rowb">${refresh}</div>`, manageRemote(), hintRemote);
      }
      if (s.state === 'empty') {
        return sec(title, `<p class="hint">${h(tu('Aucun ordinateur distant configuré. Ajoute un serveur dans Réglages › Ordinateurs distants.', 'No remote computer configured. Add a server in Settings › Remote computers.'))}</p>`, manageRemote(), hintRemote);
      }
      const rows = s.rows.map(row => {
        const info = typeInfo(row.type);
        const specs = [];
        if (row.cpu !== null) specs.push(`${row.cpu} CPU`);
        if (row.memoryGb !== null) specs.push(`${row.memoryGb} ${tu('Go', 'GB')}`);
        if (row.gpu !== null) specs.push(`${row.gpu} GPU`);
        const sub = [info.label, info.caps, specs.join(', ')].filter(Boolean).join(' · ');
        const badges = [];
        if (row.awake > 0) badges.push(bdg(tu(`${row.awake} actif${row.awake > 1 ? 's' : ''}`, `${row.awake} active`), 'green'));
        if (row.asleep > 0) badges.push(bdg(tu(`${row.asleep} en veille`, `${row.asleep} asleep`), 'gray'));
        if (row.other > 0) badges.push(bdg(tu(`${row.other} autre${row.other > 1 ? 's' : ''}`, `${row.other} other`), 'gray'));
        if (badges.length === 0) badges.push(bdg(tu('Aucun lancé', 'None running'), 'gray'));
        return it('network', row.name, sub, badges.join(' '));
      });
      let extra = '';
      if (s.uses && (s.uses.tasks > 0 || s.uses.files > 0)) {
        extra = `<p class="hint" role="status">${h(tu(`Usage enregistré sur cet ordinateur : ${s.uses.tasks} tâche(s) et ${s.uses.files} fichier(s).`, `Recorded use on this computer: ${s.uses.tasks} task(s) and ${s.uses.files} file(s).`))}</p>`;
      }
      return sec(title, lines(rows) + extra, manageRemote(), hintRemote);
    }

    A.ccPrivateRefresh = async () => { await load(); repaint(); };
    A.ccPrivateServers = () => {
      if (!openSettings(['kybernos-servers'])) {
        if (typeof toast === 'function') toast(tu('Ouvre Réglages › Serveurs dans Kybernos.', 'Open Settings › Servers in Kybernos.'));
      }
    };
    A.ccPrivateRemote = () => {
      if (!openSettings(['kybernos-remote-computers'])) {
        if (typeof toast === 'function') toast(tu('Ouvre Réglages › Ordinateurs distants dans Kybernos.', 'Open Settings › Remote computers in Kybernos.'));
      }
    };

    return { load, html: () => serversHtml() + remoteHtml() };
  };
})();
