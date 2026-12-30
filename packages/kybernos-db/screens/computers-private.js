/* Private Kybernos servers and remote/on-premise computers.
   The on-prem section follows the On-prem mockup: server cards (address, connection state, actions), an inline
   connection form with CPU/GPU profiles and the two on-prem services, and a rich empty state.
   Server data and actions use only the official remote-computers routes (same-origin, existing host write guard):
   GET status, POST save (the host checks the server and key before keeping it), POST try, POST remove.
   Keys are typed in a password field, never written into HTML, and only sent to the same-origin save route.
   Nothing is probed on load: the connection state is the session's verified state, not a live probe. */
(function () {
  'use strict';
  const ccPrivateT = (fr, en) => fe(fr, en);
  const tu = (fr, en) => ccPrivateT(fr, en);
  const PATHS = Object.freeze({ servers: '/kybernos-servers/status', remote: '/kybernos-remote-computers/status' });
  const POST_PATHS = Object.freeze({
    save: '/kybernos-remote-computers/save',
    try: '/kybernos-remote-computers/try',
    remove: '/kybernos-remote-computers/remove',
  });
  const ALLOWED_POST = [POST_PATHS.save, POST_PATHS.try, POST_PATHS.remove];
  const MAX_ROWS = 50;
  const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const clean = (value, max = 80) => typeof value === 'string'
    ? [...value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/gu, ' ').trim()].slice(0, max).join('')
    : '';
  const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

  // Same words as the Settings › Remote computers page for the host's refusal codes.
  const REMOTE_ERR = {
    bad_address: ['Adresse invalide.', 'Invalid address.'],
    insecure_address: ['Utilise une adresse https. Le http n’est accepté que sur ton réseau privé.', 'Use an https address. Plain http is accepted on your private network only.'],
    unreachable: ['Le serveur ne répond pas. Vérifie l’adresse, et ton VPN si ton entreprise en a un.', 'The server does not answer. Check the address, and your VPN if your company has one.'],
    timeout: ['Le serveur met trop de temps à répondre.', 'The server takes too long to answer.'],
    cut: ['La connexion a été coupée.', 'The connection was cut.'],
    redirect: ['Ce serveur renvoie vers une autre adresse : saisis l’adresse finale.', 'This server redirects elsewhere: type its final address.'],
    bad_key: ['Le serveur refuse cette clé.', 'The server refuses this key.'],
    no_key: ['La clé de ce serveur manque : modifie-le pour la saisir.', 'The key of this server is missing: edit it to type it again.'],
    key_needed: ['Saisis la clé.', 'Type the key.'],
    not_this_service: ['Un programme répond à cette adresse, mais ce n’est pas ce type de serveur.', 'Something answers at this address, but it is not this kind of server.'],
    not_found: ['Ce serveur ne connaît pas ce qui est demandé : vérifie l’adresse et le type.', 'This server does not know what is asked: check the address and the kind.'],
    unavailable: ['Le serveur ne peut pas le faire pour le moment.', 'The server cannot do this right now.'],
    busy: ['Le serveur a atteint sa limite. Réessaie plus tard.', 'The server is at its limit. Try again later.'],
    refused: ['Le serveur a refusé.', 'The server refused.'],
    computer_unreachable: ['L’ordinateur a démarré, mais Kybernos ne peut pas l’atteindre sur le réseau.', 'The computer started, but Kybernos cannot reach it on the network.'],
    computer_gone: ['Cet ordinateur est déjà arrêté.', 'This computer is already stopped.'],
    no_gpu: ['E2B ne propose pas de GPU.', 'E2B has no GPU to offer.'],
    no_server: ['Ce serveur n’est plus dans la liste.', 'This server is no longer in the list.'],
    bad_name: ['Donne-lui un nom.', 'Give it a name.'],
    same_name: ['Un serveur porte déjà ce nom.', 'A server already has this name.'],
    no_sizes: ['Ce compte E2B ne permet pas de choisir la taille. Laisse CPU et mémoire vides, ou indique un modèle E2B créé à la bonne taille.', 'This E2B account cannot choose the size. Leave CPU and memory empty, or give an E2B template made with the right size.'],
    no_image: ['Le serveur n’a pas pu récupérer cette image. Vérifie son nom.', 'The server could not get this image. Check its name.'],
    too_big: ['Le serveur n’a pas autant de processeurs ou de GPU. Demande moins.', 'The server does not have that many CPUs or GPUs. Ask for less.'],
    bad_image: ['Ce nom d’image n’est pas valide.', 'This image name is not valid.'],
    no_credentials: ['Kybernos ne peut pas garder la clé sur cet ordinateur.', 'Kybernos cannot keep the key on this computer.'],
    too_many_servers: ['Vingt serveurs au plus.', 'Twenty servers at most.'],
    refused_on_phone: ['À faire depuis l’ordinateur, pas depuis le téléphone.', 'Do this from the computer, not from the phone.'],
    network: ['Kybernos n’a pas répondu. Réessaie.', 'Kybernos did not answer. Try again.'],
  };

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

  // One network door for the whole module: GET on the two status routes, POST on the three official remote routes only.
  async function call(url, { method = 'GET', body, signal } = {}) {
    if (signal?.aborted) return { kind: 'aborted' };
    if (method !== 'GET' && (method !== 'POST' || !ALLOWED_POST.includes(url))) return { kind: 'error' };
    let res;
    try {
      const flight = method === 'GET' ? flightFor(signal) : signal;
      const headers = method === 'GET' ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' };
      res = await fetch(url, {
        method, cache: 'no-store', credentials: 'same-origin', headers,
        ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
        ...(flight ? { signal: flight } : {}),
      });
    } catch { return signal?.aborted ? { kind: 'aborted' } : { kind: 'error' }; }
    if (signal?.aborted) return { kind: 'aborted' };
    if (method === 'GET') {
      if (res.status === 404 || res.status === 501) return { kind: 'missing' };
      const type = typeof res.headers?.get === 'function' ? String(res.headers.get('content-type') || '').toLowerCase() : '';
      if (type && !type.includes('json')) return { kind: 'missing' };
      if (!res.ok) return { kind: 'error' };
      let data;
      try { data = await res.json(); } catch { return { kind: 'error' }; }
      return plain(data) ? { kind: 'ok', data } : { kind: 'error' };
    }
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    return plain(data) ? { kind: 'json', data } : { kind: 'bad' };
  }

  const readRoute = (url, signal) => call(url, { signal });
  async function postRoute(url, body) {
    const r = await call(url, { method: 'POST', body });
    return r.kind === 'json' ? r.data : { ok: false, error: 'network' };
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
      const id = typeof item.id === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(item.id) ? item.id : '';
      const n = id !== '' && counts.has(id) ? counts.get(id) : undefined;
      rows.push({
        id, name, type,
        address: clean(item.address, 300),
        computersAddress: clean(item.computersAddress, 300),
        image: clean(item.image, 200),
        cpu: positive(item.cpu), memoryGb: positive(item.memoryGb), gpu: positive(item.gpu),
        idleMin: positive(item.idleMin), aloneHours: positive(item.aloneHours),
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
    if (type === 'e2b') return { label: tu('E2B en ligne', 'E2B online'), supported: true };
    if (type === 'e2b-own') return { label: tu('E2B auto-hébergé', 'Self-hosted E2B'), supported: true };
    if (type === 'opensandbox') return { label: 'OpenSandbox', supported: true };
    return { label: tu('Type non pris en charge', 'Unsupported type'), supported: false };
  }

  const hostOf = address => {
    try {
      if (typeof URL !== 'function') return '';
      const u = new URL(String(address));
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return u.host || '';
    } catch { return ''; }
  };

  const specsOf = row => {
    const bits = [];
    if (row.cpu !== null) bits.push(`${row.cpu} CPU`);
    if (row.memoryGb !== null) bits.push(`${row.memoryGb} ${tu('Go', 'GB')}`);
    if (row.gpu !== null) bits.push(`${row.gpu} GPU`);
    if (bits.length > 0) return bits.join(' · ');
    if (row.type === 'e2b' || row.type === 'e2b-own') return tu('CPU et mémoire du modèle', 'Template CPU and memory');
    return '';
  };

  const sizeText = facts => {
    if (!plain(facts)) return '';
    const bits = [];
    if (positive(facts.cpu) !== null) bits.push(`${facts.cpu} CPU`);
    if (positive(facts.memoryGb) !== null) bits.push(`${facts.memoryGb} ${tu('Go', 'GB')}`);
    if (typeof facts.gpu === 'string' && facts.gpu !== '') bits.push(facts.gpu);
    else if (positive(facts.gpu) !== null) bits.push(`${facts.gpu} GPU`);
    return bits.join(' · ');
  };

  // The mockup's two hardware drawings: a CPU package or a dual-fan accelerator.
  function hardware(gpu) {
    const fan = x => `<g transform="translate(${x} 32)"><circle r="11" fill="var(--card)"/><circle r="2.3" fill="currentColor"/>${Array.from({ length: 7 }, (_, i) => `<path transform="rotate(${i * 360 / 7})" d="M1-2Q1-7 6-7Q5-3 1-2" fill="currentColor" stroke-width=".7"/>`).join('')}</g>`;
    const pins = Array.from({ length: 8 }, (_, i) => `<path d="M${25 + i * 5} 10V4M${25 + i * 5} 57v6M13 ${16 + i * 5}H7M72 ${16 + i * 5}h6"/>`).join('');
    return `<svg class="cc-hw" viewBox="0 0 86 68" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.6" aria-hidden="true">${gpu ? `<path d="M6 9h6v49M12 21H8M12 43H8M19 48v6h18v-6m4 0v6h29v-6"/><rect x="12" y="16" width="68" height="32" rx="4" fill="var(--card)"/><path d="M20 16v-4h39v4M16 23v18m60-18v18M43 22l6 0m-6 20h6"/>${fan(31)}${fan(61)}` : `${pins}<rect x="13" y="10" width="59" height="47" rx="6" fill="var(--card)"/><rect x="20" y="16" width="45" height="35" rx="4"/><path d="M27 27v-5h6m19 23h6v-5M31 27h22v13H31z" fill="var(--tint)"/><path d="M35 31h14m-14 5h9"/>`}</svg>`;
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
    let ui = { view: 'list', draft: null, error: '', busy: null, feedback: {}, verified: {}, notice: '' };
    let seq = 0;
    let eventsBound = false;
    const repaint = () => {
      if (typeof redraw === 'function') { try { redraw(); } catch { /* caller */ } }
      else if (typeof reload === 'function') { try { reload(); } catch { /* caller */ } }
    };
    const elOf = id => (typeof document !== 'undefined' && document && typeof document.getElementById === 'function')
      ? document.getElementById(id) : null;
    const focusOn = selector => {
      if (!selector || typeof document === 'undefined' || !document || typeof document.querySelector !== 'function') return;
      try {
        const node = document.querySelector(selector);
        if (node && typeof node.focus === 'function') node.focus({ preventScroll: true });
      } catch { /* focus is best effort */ }
    };
    const paint = selector => {
      repaint();
      if (ui.draft && ui.draft.key && typeof document !== 'undefined' && document) {
        try {
          const keyEl = elOf('cc-remote-key');
          if (keyEl) keyEl.value = ui.draft.key;
        } catch { /* key field restore is best effort, never written in HTML */ }
      }
      focusOn(selector);
    };

    async function load(signal) {
      const mine = ++seq;
      if (signal?.aborted) return;
      const [servers, remote] = await Promise.all([readRoute(PATHS.servers, signal), readRoute(PATHS.remote, signal)]);
      if (signal?.aborted || mine !== seq) return;
      if (servers.kind === 'aborted' || remote.kind === 'aborted') return;
      state = {
        servers: servers.kind === 'ok' ? serverRows(servers.data) : { state: servers.kind === 'missing' ? 'missing' : 'error' },
        remote: remote.kind === 'ok' ? remoteRows(remote.data) : { state: remote.kind === 'missing' ? 'missing' : 'error' },
      };
      if (state.remote.state !== 'ready' && state.remote.state !== 'empty') {
        ui.view = 'list'; ui.draft = null; ui.error = '';
      }
    }

    const manageServers = () => btnS('ccPrivateServers', tu('Réglages', 'Settings'), 'soft', 'settings');
    const manageRemote = () => btnS('ccPrivateRemote', tu('Réglages', 'Settings'), 'soft', 'settings');
    const addButton = disabled => disabled
      ? `<button type="button" class="bt dark" disabled>${ic('plus', 16)}<span>${h(tu('Connecter un serveur', 'Connect a server'))}</span></button>`
      : btnS('ccRemoteAdd', tu('Connecter un serveur', 'Connect a server'), 'dark', 'plus');
    const smallButton = (action, label, tone = 'soft', disabled = false) =>
      `<button type="button" class="bt ${tone}" data-a="${h(action)}"${disabled ? ' disabled' : ''}><span>${h(label)}</span></button>`;
    const hintServers = tu('Serveurs privés ou sur site configurés sur cet ordinateur. La connexion, les adresses et les secrets se gèrent uniquement dans Réglages › Serveurs.',
      'Private or on-premise servers configured on this computer. Connection, addresses and secrets are managed only in Settings › Servers.');
    const hintRemote = tu('Serveurs sur ton réseau ou hébergés par ton entreprise. La clé est gardée sur cet ordinateur et vérifiée auprès du serveur. E2B en ligne reste dans Réglages › Ordinateurs distants.',
      'Servers on your network or hosted by your company. The key is kept on this computer and checked against the server. E2B online stays in Settings › Remote computers.');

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
        return sec(title, `<p class="hint" role="alert">${h(tu('Les serveurs n’ont pas pu être lus.', 'Servers could not be read.'))}</p><div class="rowb">${refreshButton()}</div>`, manageServers(), hintServers);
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

    function refreshButton() {
      return btnS('ccPrivateRefresh', tu('Réessayer', 'Try again'), 'soft', 'rotate-ccw');
    }

    function replyText(res) {
      const code = res && typeof res.error === 'string' ? res.error : '';
      const pair = REMOTE_ERR[code];
      let text = pair === undefined ? tu('Une erreur est survenue.', 'Something went wrong.') : tu(pair[0], pair[1]);
      const detail = res && typeof res.detail === 'string' ? res.detail.trim().slice(0, 300) : '';
      if (detail !== '') text += ' (' + detail + ')';
      return text;
    }

    function rowAt(arg) {
      if (state.remote.state !== 'ready') return null;
      const index = typeof arg === 'number' ? arg : Number(arg);
      if (!Number.isInteger(index) || index < 0 || index >= state.remote.rows.length) return null;
      return { row: state.remote.rows[index], index };
    }

    function blankDraft() {
      return { id: '', type: 'opensandbox', profile: 'cpu', name: '', address: '', key: '', image: '', computersAddress: '', cpu: '2', memoryGb: '4', gpu: '', idleMin: '', aloneHours: '', more: false };
    }

    function draftFromRow(row) {
      const gpuProfile = row.type === 'opensandbox' && row.gpu !== null;
      return {
        id: row.id, type: row.type, profile: gpuProfile ? 'gpu' : 'cpu',
        name: row.name,
        address: row.type === 'e2b' ? '' : row.address,
        key: '',
        image: row.image,
        computersAddress: row.computersAddress,
        cpu: row.cpu !== null ? String(row.cpu) : '',
        memoryGb: row.memoryGb !== null ? String(row.memoryGb) : '',
        gpu: row.gpu !== null ? String(row.gpu) : '',
        idleMin: row.idleMin !== null ? String(row.idleMin) : '',
        aloneHours: row.aloneHours !== null ? String(row.aloneHours) : '',
        more: false,
      };
    }

    function syncForm(readType = true) {
      const d = ui.draft;
      if (!d) return;
      const read = (id, key) => {
        const el = elOf(id);
        if (el && typeof el.value === 'string') d[key] = el.value;
      };
      read('cc-remote-name', 'name');
      read('cc-remote-address', 'address');
      if (!eventsBound) read('cc-remote-key', 'key');
      read('cc-remote-cpu', 'cpu');
      read('cc-remote-memory', 'memoryGb');
      read('cc-remote-gpu', 'gpu');
      read('cc-remote-image', 'image');
      read('cc-remote-computers-address', 'computersAddress');
      read('cc-remote-idle', 'idleMin');
      read('cc-remote-alone', 'aloneHours');
      if (readType) {
        const sel = elOf('cc-remote-type');
        if (sel && (sel.value === 'opensandbox' || sel.value === 'e2b-own' || sel.value === 'e2b')) d.type = sel.value;
      }
    }

    function applyType(next) {
      const d = ui.draft;
      if (!d) return;
      if (next !== 'opensandbox' && next !== 'e2b-own' && next !== 'e2b') return;
      // E2B online is kept for editing an existing online server, never offered for a new on-prem connection.
      if (next === 'e2b' && d.type !== 'e2b') return;
      const prev = d.type;
      d.type = next;
      if (next === 'opensandbox') {
        if (prev !== 'opensandbox') {
          if (String(d.cpu ?? '').trim() === '') d.cpu = '2';
          if (String(d.memoryGb ?? '').trim() === '') d.memoryGb = '4';
        }
      } else {
        d.gpu = '';
        if (d.profile === 'gpu') d.profile = 'cpu';
        if (prev === 'opensandbox') { d.cpu = ''; d.memoryGb = ''; }
      }
    }

    function applyProfile(profile) {
      const d = ui.draft;
      if (!d) return;
      if (profile === 'gpu') {
        d.profile = 'gpu';
        if (d.type !== 'opensandbox') {
          d.type = 'opensandbox';
          if (String(d.cpu ?? '').trim() === '') d.cpu = '2';
          if (String(d.memoryGb ?? '').trim() === '') d.memoryGb = '4';
        }
        if (String(d.gpu ?? '').trim() === '' || String(d.gpu).trim() === '0') d.gpu = '1';
      } else {
        d.profile = 'cpu';
      }
    }

    function fillExample() {
      const d = ui.draft;
      if (!d) return;
      const gpu = d.profile === 'gpu';
      const e2b = d.type !== 'opensandbox';
      d.name = tu('Serveur de calcul', 'Compute server') + (gpu ? ' GPU' : ' CPU');
      d.address = 'http://10.0.0.5:' + (e2b ? '3000' : '8080');
      if (d.type === 'opensandbox') {
        if (String(d.cpu ?? '').trim() === '') d.cpu = '2';
        if (String(d.memoryGb ?? '').trim() === '') d.memoryGb = '4';
        if (gpu && String(d.gpu ?? '').trim() === '') d.gpu = '1';
      }
      // Never fill the access key: no demonstration secret.
    }

    function validateDraft(d) {
      if (d.name.trim() === '') return { error: tu('Donne un nom au serveur.', 'Name this server.'), focus: '#cc-remote-name' };
      if (d.type !== 'e2b' && d.address.trim() === '') {
        return { error: tu('Indique une adresse de service sans identifiant ni clé.', 'Enter a service address without credentials or a key.'), focus: '#cc-remote-address' };
      }
      const whole = (value, min, max) => {
        const text = String(value ?? '').trim();
        return /^\d+$/.test(text) && Number(text) >= min && Number(text) <= max;
      };
      if (d.type === 'opensandbox') {
        if (String(d.cpu ?? '').trim() !== '' && !whole(d.cpu, 1, 256)) return { error: tu('Entre un nombre entier de 1 à 256 pour le CPU.', 'Enter a whole number from 1 to 256 for the CPU.'), focus: '#cc-remote-cpu' };
        if (String(d.memoryGb ?? '').trim() !== '' && !whole(d.memoryGb, 1, 2048)) return { error: tu('Entre un nombre entier de 1 à 2048 pour la mémoire.', 'Enter a whole number from 1 to 2048 for the memory.'), focus: '#cc-remote-memory' };
        if (d.profile === 'gpu' && !whole(d.gpu, 1, 16)) return { error: tu('Entre un nombre entier de 1 à 16 pour le GPU.', 'Enter a whole number from 1 to 16 for the GPU.'), focus: '#cc-remote-gpu' };
      } else {
        if (String(d.cpu ?? '').trim() !== '' && !whole(d.cpu, 0, 256)) return { error: tu('Le CPU doit être un nombre entier de 0 à 256.', 'The CPU must be a whole number from 0 to 256.'), focus: '#cc-remote-cpu' };
        if (String(d.memoryGb ?? '').trim() !== '' && !whole(d.memoryGb, 0, 2048)) return { error: tu('La mémoire doit être un nombre entier de 0 à 2048.', 'The memory must be a whole number from 0 to 2048.'), focus: '#cc-remote-memory' };
      }
      if (String(d.idleMin ?? '').trim() !== '' && !whole(d.idleMin, 1, 1440)) {
        return { error: tu('L’arrêt sans activité doit être un nombre entier de 1 à 1440 minutes.', 'Idle stop must be a whole number from 1 to 1440 minutes.'), focus: '#cc-remote-idle' };
      }
      if (String(d.aloneHours ?? '').trim() !== '') {
        const hours = Number(String(d.aloneHours).trim());
        if (!Number.isFinite(hours) || hours < 0.25 || hours > 168) {
          return { error: tu('« Continue sans Kybernos » doit être entre 0,25 et 168 heures.', '“Runs on without Kybernos” must be between 0.25 and 168 hours.'), focus: '#cc-remote-alone' };
        }
      }
      return null;
    }

    function payloadOf(d) {
      const gpu = d.type === 'opensandbox' && d.profile === 'gpu' ? String(d.gpu ?? '').trim() : '0';
      return {
        ...(d.id ? { id: d.id } : {}),
        type: d.type,
        name: d.name.trim(),
        address: d.type === 'e2b' ? '' : d.address.trim(),
        key: typeof d.key === 'string' ? d.key : '',
        image: String(d.image ?? '').trim(),
        computersAddress: d.type === 'e2b-own' ? String(d.computersAddress ?? '').trim() : '',
        cpu: String(d.cpu ?? '').trim(),
        memoryGb: String(d.memoryGb ?? '').trim(),
        gpu,
        idleMin: String(d.idleMin ?? '').trim(),
        aloneHours: String(d.aloneHours ?? '').trim(),
      };
    }

    async function saveForm() {
      if (ui.busy || ui.view !== 'form' || !ui.draft) return;
      syncForm();
      const bad = validateDraft(ui.draft);
      if (bad) { ui.error = bad.error; paint(bad.focus); return; }
      ui.busy = 'save';
      ui.error = '';
      const payload = payloadOf(ui.draft);
      paint('#cc-remote-save');
      const res = await postRoute(POST_PATHS.save, payload);
      if (ui.busy !== 'save') return;
      ui.busy = null;
      if (res.ok === true) {
        const id = typeof res.id === 'string' ? res.id : '';
        ui.view = 'list'; ui.draft = null; ui.error = '';
        if (id !== '') {
          ui.verified[id] = 'ok';
          ui.feedback[id] = { tone: 'ok', text: tu('Connecté. « Essayer » démarre un ordinateur pour vérifier toute la chaîne.', 'Connected. “Try it” starts a computer to check the whole way.') };
        }
        ui.notice = '';
        await load();
        paint('[data-a="ccRemoteAdd"]');
        return;
      }
      ui.error = replyText(res);
      const code = typeof res.error === 'string' ? res.error : '';
      const focus = ['bad_address', 'insecure_address'].includes(code) ? '#cc-remote-address'
        : ['bad_key', 'key_needed'].includes(code) ? '#cc-remote-key'
          : ['bad_name', 'same_name'].includes(code) ? '#cc-remote-name'
            : code === 'bad_image' ? '#cc-remote-image'
              : '#cc-remote-save';
      paint(focus);
    }

    async function tryServer(arg) {
      if (ui.busy) return;
      const hit = rowAt(arg);
      if (!hit || hit.row.id === '') return;
      const id = hit.row.id;
      ui.busy = 'try:' + id;
      ui.feedback[id] = { tone: 'wait', text: tu('Démarrage d’un ordinateur d’essai. La première fois peut prendre quelques minutes.', 'Starting a trial computer. The first time can take a few minutes.') };
      paint('[data-a="ccRemoteTry:' + hit.index + '"]');
      const res = await postRoute(POST_PATHS.try, { id });
      if (ui.busy !== 'try:' + id) return;
      ui.busy = null;
      if (res.ok === true) {
        ui.verified[id] = 'ok';
        const size = sizeText(res.facts);
        const seconds = plain(res.facts) && Number.isFinite(res.facts.seconds) ? res.facts.seconds : null;
        const ready = seconds !== null ? tu('Tout fonctionne. Prêt en ', 'Everything works. Ready in ') + seconds + ' s' : tu('Tout fonctionne.', 'Everything works.');
        ui.feedback[id] = { tone: 'ok', text: ready + (size === '' ? '' : ' : ' + size) + '.' };
      } else {
        ui.verified[id] = 'bad';
        ui.feedback[id] = { tone: 'bad', text: replyText(res) };
      }
      paint('[data-a="ccRemoteTry:' + hit.index + '"]');
    }

    function askRemove(arg) {
      if (ui.busy) return;
      const hit = rowAt(arg);
      if (!hit || hit.row.id === '') return;
      const row = hit.row;
      const title = tu('Retirer le serveur ?', 'Remove server?');
      const warning = (row.awake + row.asleep + row.other) > 0
        ? tu('a des ordinateurs allumés ou en veille : ils s’arrêteront et leurs fichiers seront perdus. La clé sera oubliée sur cet ordinateur ; rien ne change sur le serveur.', 'has running or sleeping computers: they will stop and their files will be lost. The key will be forgotten on this computer; nothing changes on the server.')
        : tu('sera retiré de cet ordinateur. Sa clé sera oubliée ici ; rien ne change sur le serveur.', 'will be removed from this computer. Its key will be forgotten here; nothing changes on the server.');
      const body = `<p><b>${h(row.name)}</b> ${h(warning)}</p>`;
      const foot = btnS('close', tu('Annuler', 'Cancel'), 'soft') + btnS('ccRemoteRemoveGo:' + hit.index, tu('Retirer', 'Remove'), 'soft');
      if (typeof dlg === 'function') dlg(h(title), body, foot);
    }

    async function removeServer(arg) {
      if (ui.busy) return;
      const hit = rowAt(arg);
      if (!hit || hit.row.id === '') return;
      const id = hit.row.id;
      ui.busy = 'remove';
      const res = await postRoute(POST_PATHS.remove, { id });
      ui.busy = null;
      if (typeof A.close === 'function') { try { A.close(); } catch { /* dialog may already be closed */ } }
      if (res.ok === true) {
        delete ui.verified[id];
        delete ui.feedback[id];
        ui.notice = tu('Serveur retiré.', 'Server removed.');
        await load();
        paint('[data-a="ccRemoteAdd"]');
      } else {
        ui.feedback[id] = { tone: 'bad', text: replyText(res) };
        paint('[data-a="ccRemoteRemove:' + hit.index + '"]');
      }
    }

    function onField(event) {
      const target = event && event.target;
      if (!target || typeof target.id !== 'string' || !target.id.startsWith('cc-remote-')) return;
      if (!ui.draft) return;
      if (target.id === 'cc-remote-key') {
        if (!eventsBound) return;
        ui.draft.key = typeof target.value === 'string' ? target.value : '';
        return;
      }
      if (target.id === 'cc-remote-type') {
        if (!eventsBound || event.type !== 'change') return;
        syncForm(false);
        applyType(target.value);
        ui.error = '';
        paint('#cc-remote-type');
        return;
      }
      syncForm();
    }

    function onSubmit(event) {
      if (event && event.target && event.target.id === 'cc-remote-form') {
        event.preventDefault();
        void saveForm();
      }
    }

    function onKey(event) {
      if (!event || event.defaultPrevented || !ui.draft) return;
      const target = event.target;
      if (!target || typeof target.getAttribute !== 'function') return;
      if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown') &&
          target.getAttribute('role') === 'radio' && typeof target.classList?.contains === 'function' && target.classList.contains('cc-onprem-profile')) {
        if (ui.busy) return;
        event.preventDefault();
        syncForm();
        applyProfile(ui.draft.profile === 'gpu' ? 'cpu' : 'gpu');
        ui.error = '';
        paint('[data-a="ccRemoteProfile:' + ui.draft.profile + '"]');
        return;
      }
      if (event.key !== 'Enter' || typeof target.id !== 'string' || !target.id.startsWith('cc-remote-')) return;
      if (target.tagName === 'BUTTON' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') return;
      event.preventDefault();
      void saveForm();
    }

    function bindEvents() {
      if (eventsBound || typeof document === 'undefined' || !document || typeof document.addEventListener !== 'function') return;
      eventsBound = true;
      document.addEventListener('input', onField);
      document.addEventListener('change', onField);
      document.addEventListener('submit', onSubmit);
      document.addEventListener('keydown', onKey);
    }

    const stateBadge = row => {
      const verified = row.id !== '' ? ui.verified[row.id] : '';
      if (verified === 'ok') return bdg(tu('Connexion vérifiée', 'Connection verified'), 'green');
      if (verified === 'bad') return bdg(tu('Connexion en échec', 'Connection failed'), 'red');
      return bdg(tu('Connexion non testée', 'Connection not tested'), 'gray');
    };

    function serverCard(row, index) {
      const info = typeInfo(row.type);
      const host = (row.type === 'opensandbox' || row.type === 'e2b-own') ? hostOf(row.address) : '';
      const kindLine = [info.label, host].filter(Boolean).join(' · ');
      const specs = specsOf(row);
      const badges = [stateBadge(row)];
      if (row.awake > 0) badges.push(bdg(tu(`${row.awake} actif${row.awake > 1 ? 's' : ''}`, `${row.awake} active`), 'green'));
      if (row.asleep > 0) badges.push(bdg(tu(`${row.asleep} en veille`, `${row.asleep} asleep`), 'gray'));
      if (row.other > 0) badges.push(bdg(tu(`${row.other} autre${row.other > 1 ? 's' : ''}`, `${row.other} other`), 'gray'));
      if (row.awake + row.asleep + row.other === 0) badges.push(bdg(tu('Aucun lancé', 'None running'), 'gray'));
      const busy = ui.busy !== null;
      const trying = ui.busy === 'try:' + row.id;
      const actions = row.id === '' ? '' : `<div class="cc-onprem-actions">` +
        smallButton('ccRemoteTry:' + index, trying ? tu('Essai…', 'Trying…') : tu('Essayer', 'Try it'), 'soft', busy) +
        (info.supported ? smallButton('ccRemoteEdit:' + index, tu('Modifier', 'Edit'), 'soft', busy) : '') +
        smallButton('ccRemoteRemove:' + index, tu('Retirer', 'Remove'), 'soft', busy) +
        '</div>';
      const feedback = row.id !== '' ? ui.feedback[row.id] : null;
      const note = feedback
        ? `<p class="cc-onprem-fb" data-tone="${h(feedback.tone)}" role="${feedback.tone === 'bad' ? 'alert' : 'status'}">${h(feedback.text)}</p>`
        : '';
      return `<div class="cc-onprem-server">` +
        `<div class="cc-onprem-shead">${hardware(row.type === 'opensandbox' && row.gpu !== null)}` +
        `<div class="cc-onprem-stext"><h4 class="cc-onprem-sname">${h(row.name)}</h4>` +
        `<p class="cc-onprem-meta">${h(kindLine)}</p>` +
        (specs === '' ? '' : `<p class="cc-onprem-meta">${h(specs)}</p>`) +
        '</div>' +
        `<div class="cc-onprem-badges">${badges.join(' ')}</div>` +
        '</div>' +
        actions + note + '</div>';
    }

    function formField(id, label, inputHtml, hint = '') {
      return `<label class="cc-onprem-field" for="${h(id)}"><span>${h(label)}</span>${inputHtml}${hint === '' ? '' : `<small class="cc-onprem-hint">${h(hint)}</small>`}</label>`;
    }

    function remoteFormHtml() {
      const d = ui.draft;
      if (!d) return '';
      const gpu = d.profile === 'gpu';
      const os = d.type === 'opensandbox';
      const online = d.type === 'e2b';
      const editing = d.id !== '';
      const title = editing ? tu('Modifier le serveur', 'Edit server') : tu('Connecter un serveur', 'Connect a server');
      const profile = isGpu => {
        const on = isGpu === gpu;
        return `<button type="button" role="radio" class="cc-onprem-profile" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-a="ccRemoteProfile:${isGpu ? 'gpu' : 'cpu'}">${hardware(isGpu)}<span><b>${h(isGpu ? tu('Serveur GPU', 'GPU server') : tu('Serveur CPU', 'CPU server'))}</b><small>${h(isGpu ? tu('Modèles IA et rendu vidéo', 'AI models and video rendering') : tu('Scripts et automatisations', 'Scripts and automation'))}</small></span><i class="mkd" aria-hidden="true"></i></button>`;
      };
      const input = (id, key, extra = '') => `<input class="in" id="${id}" type="text" autocomplete="off" spellcheck="false" value="${h(d[key] ?? '')}"${extra ? ' ' + extra : ''}>`;
      const numberInput = (id, key, min, max, placeholder) => `<input class="in" id="${id}" type="number" inputmode="numeric" step="1" min="${min}" max="${max}" placeholder="${h(placeholder)}" value="${h(d[key] ?? '')}" autocomplete="off">`;
      const serviceOptions = [`<option value="opensandbox"${d.type === 'opensandbox' ? ' selected' : ''}>OpenSandbox</option>`,
        `<option value="e2b-own"${d.type === 'e2b-own' ? ' selected' : ''}>${h(tu('E2B auto-hébergé', 'Self-hosted E2B'))}</option>`];
      if (online) serviceOptions.push(`<option value="e2b" selected>${h(tu('E2B en ligne', 'E2B online'))}</option>`);
      const serviceField = gpu
        ? `<div class="cc-onprem-field"><span>${h(tu('Service sur site', 'On-prem service'))}</span><div class="in cc-readonly">OpenSandbox · GPU</div></div>`
        : `<label class="cc-onprem-field" for="cc-remote-type"><span>${h(tu('Service sur site', 'On-prem service'))}</span><select class="in" id="cc-remote-type" aria-label="${h(tu('Service sur site', 'On-prem service'))}">${serviceOptions.join('')}</select>${online ? `<small class="cc-onprem-hint">${h(tu('Service hébergé par e2b.dev, hors réseau privé.', 'Service hosted by e2b.dev, outside your private network.'))}</small>` : ''}</label>`;
      const keyPlaceholder = editing ? tu('Laisse vide pour garder la clé actuelle', 'Leave empty to keep the current key') : '';
      const keyField = `<label class="cc-onprem-field" for="cc-remote-key"><span>${h(tu('Clé d’accès', 'Access key'))}</span><input class="in" id="cc-remote-key" type="password" autocomplete="new-password" spellcheck="false" value="" placeholder="${h(keyPlaceholder)}"><small class="cc-onprem-hint">${h(tu('Gardée sur cet ordinateur, envoyée à ce serveur seulement.', 'Kept on this computer, sent to this server only.'))}</small></label>`;
      const nameField = formField('cc-remote-name', tu('Nom', 'Name'), input('cc-remote-name', 'name', `maxlength="40" placeholder="${h(tu('Serveur de calcul', 'Compute server'))}"`));
      const addressPlaceholder = d.type === 'e2b-own' ? 'http://10.0.0.5:3000' : 'http://10.0.0.5:8080';
      const addressField = online ? '' : formField('cc-remote-address', tu('Adresse du service', 'Service address'), input('cc-remote-address', 'address', `inputmode="url" maxlength="300" placeholder="${h(addressPlaceholder)}"`));
      const resources = os
        ? `<p class="cc-onprem-hint">${h(tu('Ces valeurs sont demandées au serveur, pas mesurées. « Essayer » démarre ensuite un ordinateur temporaire.', 'These are requested resources, not measurements. “Try it” then starts a temporary computer.'))}</p>` +
          `<div class="cc-form-row cc-res">${formField('cc-remote-cpu', 'CPU', numberInput('cc-remote-cpu', 'cpu', 1, 256, '2'))}${formField('cc-remote-memory', tu('Mémoire (Go)', 'Memory (GB)'), numberInput('cc-remote-memory', 'memoryGb', 1, 2048, '4'))}${gpu ? formField('cc-remote-gpu', 'GPU', numberInput('cc-remote-gpu', 'gpu', 1, 16, '1')) : ''}</div>`
        : `<p class="cc-onprem-hint">${h(tu('Le modèle E2B définit le CPU et la mémoire. Pas de GPU.', 'The E2B template sets CPU and memory. No GPU.'))}</p>`;
      const moreBox = d.more
        ? `<div class="cc-more-box">` +
          formField('cc-remote-image', os ? tu('Image de départ', 'Starting image') : tu('Modèle E2B', 'E2B template'), input('cc-remote-image', 'image', `maxlength="200" placeholder="${h(os ? 'python:3.12' : 'base')}"`), os ? tu('L’image Docker avec les outils dont tes tâches ont besoin.', 'The Docker image with the tools your tasks need.') : '') +
          (os ? '' : `<div class="cc-form-row cc-res">${formField('cc-remote-cpu', 'CPU', numberInput('cc-remote-cpu', 'cpu', 0, 256, tu('Ceux du modèle', 'From the template')))}${formField('cc-remote-memory', tu('Mémoire (Go)', 'Memory (GB)'), numberInput('cc-remote-memory', 'memoryGb', 0, 2048, tu('Celle du modèle', 'From the template')))}</div>`) +
          (d.type === 'e2b-own' ? formField('cc-remote-computers-address', tu('Adresse des ordinateurs', 'Address of the computers'), input('cc-remote-computers-address', 'computersAddress', 'inputmode="url" maxlength="300" placeholder="http://10.0.0.5:3002"'), tu('Laisse vide pour l’installation standard d’E2B.', 'Leave empty for the standard E2B setup.')) : '') +
          `<div class="cc-form-row cc-res">` +
          formField('cc-remote-idle', os ? tu('Arrêt sans activité (min)', 'Stop when idle (min)') : tu('Veille sans activité (min)', 'Sleep when idle (min)'), numberInput('cc-remote-idle', 'idleMin', 1, 1440, '10')) +
          formField('cc-remote-alone', tu('Continue sans Kybernos (h)', 'Runs on without Kybernos (h)'), `<input class="in" id="cc-remote-alone" type="number" inputmode="decimal" min="0.25" max="168" step="any" placeholder="${h(online ? '1' : '4')}" value="${h(d.aloneHours ?? '')}" autocomplete="off">`) +
          `</div><p class="cc-onprem-hint">${h(tu('« Continue sans Kybernos » : combien de temps une tâche peut tourner pendant que ton ordinateur est éteint.', '“Runs on without Kybernos”: how long a task can go on while your computer is off.'))}</p>` +
          '</div>'
        : '';
      const error = ui.error !== '' ? `<p class="cc-onprem-err" role="alert" data-cc-error>${h(ui.error)}</p>` : '';
      const saving = ui.busy === 'save';
      return `<form id="cc-remote-form" class="cc-onprem-form" novalidate>` +
        `<div class="cc-onprem-top"><button type="button" class="cc-onprem-back" data-a="ccRemoteCancel">${ic('chevron-left', 16)}<span>${h(tu('Mes serveurs', 'My servers'))}</span></button></div>` +
        `<h4 class="cc-onprem-title">${h(title)}</h4>` +
        `<p class="cc-onprem-sub">${h(tu('Utilise une machine de ton réseau, sans créer d’ordinateur chez Kybernos.', 'Use a machine on your network without creating a Kybernos cloud computer.'))}</p>` +
        `<div class="cc-onprem-profiles" role="radiogroup" aria-label="${h(tu('Type de serveur', 'Server type'))}">${profile(false)}${profile(true)}</div>` +
        `<section class="cc-onprem-sec"><div class="cc-onprem-sechead"><h5>${h(tu('Accès au serveur', 'Server access'))}</h5><button type="button" class="cc-onprem-link" data-a="ccRemoteExample">${h(tu('Remplir un exemple', 'Fill example'))}</button></div>` +
        `<p class="cc-onprem-hint">${h(tu('Le serveur doit déjà exécuter OpenSandbox ou E2B sur ton réseau. Pour un GPU, utilise OpenSandbox avec un GPU disponible. Demande l’adresse du service à ton administrateur.', 'The server must already run OpenSandbox or self-hosted E2B on your network. GPU workloads require OpenSandbox with an available GPU. Ask your administrator for the service address.'))}</p>` +
        `<div class="cc-form-row">${nameField}${addressField}</div>` +
        `<div class="cc-form-row">${serviceField}${keyField}</div>` +
        `</section>` +
        `<section class="cc-onprem-sec"><div class="cc-onprem-sechead"><h5>${h(tu('Ressources par tâche', 'Resources per task'))}</h5></div>${resources}</section>` +
        `<div><button type="button" class="cc-onprem-more" data-a="ccRemoteMore" aria-expanded="${d.more}">${h(d.more ? tu('Moins de réglages', 'Fewer settings') : tu('Plus de réglages', 'More settings'))}</button>${moreBox}</div>` +
        error +
        `<div class="cc-onprem-foot"><span class="cc-onprem-footnote">${ic('shield', 16)}<span>${h(tu('La clé est gardée sur cet ordinateur et vérifiée auprès du serveur.', 'The key is kept on this computer and checked against the server.'))}</span></span>` +
        `<button type="button" class="bt soft" data-a="ccRemoteCancel"${saving ? ' disabled' : ''}><span>${h(tu('Annuler', 'Cancel'))}</span></button>` +
        `<button type="button" class="bt dark" id="cc-remote-save" data-a="ccRemoteSave"${ui.busy ? ' disabled' : ''}><span>${h(saving ? tu('Vérification…', 'Checking…') : tu('Vérifier et enregistrer', 'Check and save'))}</span></button>` +
        `</div></form>`;
    }

    function remoteHtml() {
      const s = state.remote;
      const title = ccPrivateT('Mes serveurs sur site', 'My on-premise servers');
      if (s.state === 'loading') return sec(title, `<p class="hint" role="status">${h(tu('Lecture des ordinateurs distants…', 'Reading remote computers…'))}</p>`, manageRemote(), hintRemote);
      if (s.state === 'missing') {
        return sec(title, `<p class="hint">${h(tu('La gestion des ordinateurs distants n’est pas disponible sur cet ordinateur.', 'Remote computer management is not available on this computer.'))}</p>`, '', hintRemote);
      }
      if (s.state === 'error') {
        return sec(title, `<p class="hint" role="alert">${h(tu('Les ordinateurs distants n’ont pas pu être lus.', 'Remote computers could not be read.'))}</p><div class="rowb">${refreshButton()}</div>`, manageRemote(), hintRemote);
      }
      if ((s.state === 'ready' || s.state === 'empty') && ui.view === 'form' && ui.draft !== null) {
        return sec(title, remoteFormHtml(), '', hintRemote);
      }
      if (s.state === 'empty') {
        const body = `<div class="cc-onprem-empty">${hardware(false)}<h4>${h(tu('Aucun serveur connecté', 'No server connected'))}</h4>` +
          `<p>${h(tu('Ajoute un serveur CPU ou GPU déjà configuré sur ton réseau.', 'Add an existing CPU or GPU server on your network.'))}</p>` +
          `${btnS('ccRemoteAdd', tu('Connecter un serveur', 'Connect a server'), 'dark', 'plus')}</div>`;
        return sec(title, body, manageRemote(), hintRemote);
      }
      const cards = s.rows.map((row, index) => serverCard(row, index)).join('');
      let extra = ui.notice !== '' ? `<p class="cc-onprem-fb" data-tone="ok" role="status">${h(ui.notice)}</p>` : '';
      if (s.uses && (s.uses.tasks > 0 || s.uses.files > 0)) {
        extra += `<p class="hint" role="status">${h(tu(`Usage enregistré sur cet ordinateur : ${s.uses.tasks} tâche(s) et ${s.uses.files} fichier(s).`, `Recorded use on this computer: ${s.uses.tasks} task(s) and ${s.uses.files} file(s).`))}</p>`;
      }
      const tail = `<p class="cc-onprem-hint cc-onprem-tail">${h(tu('Dans un chat, choisis ensuite le serveur sous la zone de message. Kaby ne le sélectionne pas à ta place.', 'In a chat, choose the server below the message box. Kaby does not select it for you.'))}</p>`;
      return sec(title, extra + `<div class="cc-onprem-list">${cards}</div>` + tail, addButton(ui.busy !== null) + manageRemote(), hintRemote);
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
    A.ccRemoteAdd = () => {
      if (ui.busy || (state.remote.state !== 'ready' && state.remote.state !== 'empty')) return;
      ui.draft = blankDraft(); ui.view = 'form'; ui.error = ''; ui.notice = '';
      paint('#cc-remote-name');
    };
    A.ccRemoteEdit = arg => {
      if (ui.busy) return;
      const hit = rowAt(arg);
      if (!hit || hit.row.id === '' || !typeInfo(hit.row.type).supported) return;
      ui.draft = draftFromRow(hit.row); ui.view = 'form'; ui.error = ''; ui.notice = '';
      paint('#cc-remote-name');
    };
    A.ccRemoteCancel = () => {
      if (ui.busy) return;
      ui.view = 'list'; ui.draft = null; ui.error = '';
      paint('[data-a="ccRemoteAdd"]');
    };
    A.ccRemoteProfile = arg => {
      if (ui.busy || !ui.draft) return;
      syncForm();
      applyProfile(arg === 'gpu' ? 'gpu' : 'cpu');
      ui.error = '';
      paint(arg === 'gpu' ? '[data-a="ccRemoteProfile:gpu"]' : '[data-a="ccRemoteProfile:cpu"]');
    };
    A.ccRemoteType = arg => {
      if (ui.busy || !ui.draft) return;
      let next = arg;
      if (next === undefined) { const sel = elOf('cc-remote-type'); next = sel ? sel.value : undefined; }
      syncForm(false);
      applyType(next);
      ui.error = '';
      paint('#cc-remote-type');
    };
    A.ccRemoteMore = () => {
      if (ui.busy || !ui.draft) return;
      syncForm();
      ui.draft.more = !ui.draft.more;
      ui.error = '';
      paint('[data-a="ccRemoteMore"]');
    };
    A.ccRemoteExample = () => {
      if (ui.busy || !ui.draft) return;
      syncForm();
      fillExample();
      ui.error = '';
      paint('#cc-remote-name');
    };
    A.ccRemoteSave = () => saveForm();
    A.ccRemoteTry = arg => tryServer(arg);
    A.ccRemoteRemove = arg => askRemove(arg);
    A.ccRemoteRemoveGo = arg => removeServer(arg);

    bindEvents();
    return { load, html: () => serversHtml() + remoteHtml() };
  };
})();
