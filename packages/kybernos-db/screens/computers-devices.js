/* Connected devices for Cloud & Computers: sessions signed in to the account,
   phones paired to this computer and Android phones reachable over USB.
   Classic script loaded after kit.js and before computers.js. It only reads the
   existing GET routes: nothing is enabled, paired, revoked or signed out here. */
window.ccDevices = ({ redraw } = {}) => {
  const repaint = typeof redraw === 'function' ? redraw : () => {};
  const T = (fr, en) => fe(fr, en);
  const ROUTES = Object.freeze({
    account: '/kybernos-cloud/account',
    linked: '/kybernos-mobile/remote/status',
    usb: '/kybernos-phone-usb/status',
  });
  const READ_TIMEOUT_MS = 9500;
  const MAX_ROWS = 200;

  const clean = (value, max = 80) => {
    if (typeof value !== 'string') return '';
    const flat = value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/gu, ' ').trim();
    return [...flat].slice(0, max).join('');
  };
  const stamp = (value) => {
    if (typeof value !== 'string' && typeof value !== 'number') return null;
    const t = typeof value === 'number' ? value : Date.parse(value);
    return Number.isFinite(t) ? t : null;
  };

  /* One GET at a time, cancelled by the caller or after a short timeout. */
  const flightFor = (signal) => {
    if (typeof AbortController !== 'function') return { signal, done: () => {} };
    const controller = new AbortController();
    let timer = null;
    const stop = () => { try { controller.abort(); } catch { /* already aborted */ } };
    const onAbort = () => stop();
    if (signal) {
      if (signal.aborted) stop();
      else if (typeof signal.addEventListener === 'function') signal.addEventListener('abort', onAbort, { once: true });
    }
    timer = setTimeout(stop, READ_TIMEOUT_MS);
    return {
      signal: controller.signal,
      done: () => {
        if (timer !== null) { clearTimeout(timer); timer = null; }
        if (signal && typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', onAbort);
      },
    };
  };

  const read = async (url, signal) => {
    if (signal?.aborted) return { kind: 'aborted' };
    const flight = flightFor(signal);
    try {
      let res;
      try {
        res = await fetch(url, {
          method: 'GET',
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
          signal: flight.signal,
        });
      } catch {
        return signal?.aborted ? { kind: 'aborted' } : { kind: 'error' };
      }
      if (signal?.aborted) return { kind: 'aborted' };
      if (flight.signal?.aborted) return { kind: 'error' };
      if (res.status === 404 || res.status === 501) return { kind: 'missing' };
      if (!res.ok) return { kind: 'error' };
      const type = typeof res.headers?.get === 'function' ? String(res.headers.get('content-type') || '').toLowerCase() : '';
      if (type && !type.includes('json')) return { kind: 'missing' };
      let data;
      try { data = await res.json(); } catch { return signal?.aborted ? { kind: 'aborted' } : { kind: 'error' }; }
      if (signal?.aborted) return { kind: 'aborted' };
      if (!data || typeof data !== 'object' || Array.isArray(data)) return { kind: 'error' };
      return { kind: 'ok', data };
    } finally {
      flight.done();
    }
  };

  /* Only the fields the page shows are kept: no id, digest, flag or address. */
  const parseAccount = (data) => {
    if (data.ok !== true) {
      if (data.connected === false) {
        if (data.status === 'unreadable') return { state: 'error' };
        return { state: 'signed-out', revoked: data.status === 'revoked' };
      }
      return { state: 'error' };
    }
    if (data.connected === false) return { state: 'signed-out', revoked: data.status === 'revoked' };
    const devices = data.devices;
    if (!devices || typeof devices !== 'object' || !Array.isArray(devices.list)) return { state: 'error' };
    const rows = [];
    for (const item of devices.list.slice(0, MAX_ROWS)) {
      if (!item || typeof item !== 'object') continue;
      const kind = item.kind === 'browser' ? 'browser' : item.kind === 'device' ? 'device' : '';
      if (!kind) continue;
      const label = clean(item.label);
      const client = clean(item.client);
      if (!label && !client) continue;
      rows.push({
        kind,
        label,
        client,
        current: item.current === true,
        lastUsed: stamp(item.last_used_at),
        createdAt: stamp(item.created_at),
      });
    }
    if (!rows.length) {
      const total = Number.isInteger(devices.total) && devices.total > 0 ? devices.total : 0;
      return devices.list.length > 0 || total > 0 ? { state: 'error' } : { state: 'empty' };
    }
    const total = Number.isInteger(devices.total) && devices.total > rows.length ? devices.total : rows.length;
    return { state: 'ready', rows, total };
  };

  const parseLinked = (data) => {
    if (data.ok !== true) return { state: 'error' };
    if (data.enabled === false) return { state: 'disabled' };
    if (data.available === false) return { state: 'unsupported' };
    if (!Array.isArray(data.devices)) return { state: 'error' };
    const rows = [];
    for (const item of data.devices.slice(0, MAX_ROWS)) {
      if (!item || typeof item !== 'object') continue;
      const label = clean(item.label);
      const raw = clean(item.state, 24);
      const state = raw === 'serving' ? 'online'
        : raw === 'locked' ? 'locked'
          : (raw === 'waiting' || raw === 'connecting' || raw === 'verify') ? 'pending'
            : item.online === true ? 'online' : 'offline';
      rows.push({ label, state, createdAt: stamp(item.created_at), lastSeenAt: stamp(item.last_seen_at) });
    }
    if (!rows.length) return data.devices.length > 0 ? { state: 'error' } : { state: 'empty' };
    return { state: 'ready', rows };
  };

  const parseUsb = (data) => {
    if (data.ok !== true) return { state: 'error' };
    const adb = data.adb;
    if (!adb || typeof adb !== 'object') return { state: 'error' };
    if (adb.available !== true) return { state: 'unavailable' };
    if (!Array.isArray(data.devices)) return { state: 'error' };
    const rows = [];
    for (const item of data.devices.slice(0, MAX_ROWS)) {
      if (!item || typeof item !== 'object') continue;
      const raw = clean(item.state, 32).toLowerCase();
      const state = raw === 'device' ? 'ready'
        : (raw === 'unauthorized' || raw === 'authorizing') ? 'authorize'
          : raw === 'offline' ? 'offline'
            : (raw === 'no' || raw.startsWith('no ') || raw === 'denied') ? 'denied'
              : 'unknown';
      rows.push({
        name: clean(item.model),
        state,
        detail: state === 'unknown' ? clean(item.state, 24) : '',
        emulator: item.connection === 'emulator',
      });
    }
    if (!rows.length) return data.devices.length > 0 ? { state: 'error' } : { state: 'empty' };
    return { state: 'ready', rows };
  };

  const settle = (result, parse) => {
    if (result.kind === 'missing') return { state: 'missing' };
    if (result.kind !== 'ok') return { state: 'error' };
    try { return parse(result.data); } catch { return { state: 'error' }; }
  };

  let latest = 0;
  let state = {
    account: { state: 'loading' },
    linked: { state: 'loading' },
    usb: { state: 'loading' },
  };

  /* Stores the three answers. It never redraws and never throws on a failed read. */
  const load = async (signal) => {
    const seq = ++latest;
    if (signal?.aborted) return;
    const [account, linked, usb] = await Promise.all([
      read(ROUTES.account, signal),
      read(ROUTES.linked, signal),
      read(ROUTES.usb, signal),
    ]);
    if (signal?.aborted || seq !== latest) return;
    if (account.kind === 'aborted' || linked.kind === 'aborted' || usb.kind === 'aborted') return;
    state = {
      account: settle(account, parseAccount),
      linked: settle(linked, parseLinked),
      usb: settle(usb, parseUsb),
    };
  };

  const line = (text, role = 'status') => `<p class="hint" role="${role}">${h(text)}</p>`;
  const retry = () => `<div class="rowb">${btnS('ccDevicesRefresh', T('Réessayer', 'Try again'), 'soft', 'refresh-cw')}</div>`;

  const sessionRow = (session) => {
    const kind = session.kind === 'browser' ? T('Navigateur', 'Browser') : T('Appareil', 'Device');
    const title = session.label || session.client
      || (session.kind === 'browser' ? T('Session navigateur', 'Browser session') : T('Appareil', 'Device'));
    const client = session.client && session.client !== title ? session.client : '';
    const when = session.lastUsed !== null
      ? T('Dernière activité ', 'Last active ') + agoT(session.lastUsed)
      : session.createdAt !== null ? T('Ouverte ', 'Opened ') + agoT(session.createdAt) : '';
    return it(
      session.kind === 'browser' ? 'monitor' : 'smartphone',
      title,
      [kind, client, when].filter(Boolean).join(' · '),
      session.current ? bdg(T('Actuelle', 'Current'), 'green') : '',
    );
  };

  const accountHtml = () => {
    const s = state.account;
    const title = T('Appareils connectés à votre compte', 'Devices signed in to your account');
    const hint = T('Sessions ouvertes sur votre compte Kybernos. Lecture seule.', 'Sessions open on your Kybernos account. Read only.');
    if (s.state === 'loading') return sec(title, line(T('Lecture des appareils connectés…', 'Reading signed-in devices…')), '', hint);
    if (s.state === 'missing') return sec(title, line(T('Kybernos Cloud n’est pas disponible sur cet ordinateur.', 'Kybernos Cloud is not available on this computer.')), '', hint);
    if (s.state === 'signed-out') {
      const message = s.revoked
        ? T('Votre session Kybernos Cloud a pris fin. Reconnectez-vous dans Kybernos.', 'Your Kybernos Cloud session has ended. Sign in again in Kybernos.')
        : T('Vous n’êtes pas connecté à Kybernos Cloud.', 'You are not signed in to Kybernos Cloud.');
      return sec(title, line(message), '', hint);
    }
    if (s.state === 'error') return sec(title, line(T('Les appareils connectés n’ont pas pu être lus.', 'The signed-in devices could not be read.'), 'alert') + retry(), '', hint);
    if (s.state === 'empty') return sec(title, line(T('Aucun appareil n’est connecté à ce compte.', 'No device is signed in to this account.')), '', hint);
    const rows = s.rows.map(sessionRow);
    const extra = s.total > rows.length
      ? T(`${rows.length} sur ${s.total} sessions affichées.`, `${rows.length} of ${s.total} sessions shown.`)
      : '';
    return sec(title, long('ccdev-account', rows, x => x, '', 8), '', [extra, hint].filter(Boolean).join(' '));
  };

  const linkedRow = (phone) => {
    const look = {
      online: [T('En ligne', 'Online'), 'green'],
      pending: [T('En attente', 'Waiting'), 'orange'],
      locked: [T('Verrouillé', 'Locked'), 'red'],
      offline: [T('Hors ligne', 'Offline'), 'gray'],
    }[phone.state] || [T('Hors ligne', 'Offline'), 'gray'];
    const sub = phone.state === 'online'
      ? T('Connecté maintenant', 'Connected now')
      : phone.lastSeenAt !== null ? T('Vu ', 'Seen ') + agoT(phone.lastSeenAt)
        : phone.createdAt !== null ? T('Associé ', 'Paired ') + agoT(phone.createdAt) : '';
    return it('smartphone', phone.label || T('Téléphone', 'Phone'), sub, bdg(look[0], look[1]));
  };

  const linkedHtml = () => {
    const s = state.linked;
    const title = T('Téléphones associés', 'Paired phones');
    const hint = T('Téléphones appairés à cet ordinateur par un code. Ils peuvent ouvrir vos chats à distance.', 'Phones paired to this computer with a code. They can reach your chats remotely.');
    if (s.state === 'loading') return sec(title, line(T('Lecture des téléphones associés…', 'Reading paired phones…')));
    if (s.state === 'missing' || s.state === 'unsupported') return sec(title, line(T('L’appairage de téléphone n’est pas disponible sur cet ordinateur.', 'Phone pairing is not available on this computer.')));
    if (s.state === 'disabled') return sec(title, line(T('L’appairage de téléphone est désactivé dans les réglages de cet ordinateur.', 'Phone pairing is turned off in this computer’s settings.')));
    if (s.state === 'error') return sec(title, line(T('Les téléphones associés n’ont pas pu être lus.', 'The paired phones could not be read.'), 'alert') + retry());
    if (s.state === 'empty') return sec(title, line(T('Aucun téléphone n’est associé à cet ordinateur.', 'No phone is paired to this computer.')), '', hint);
    return sec(title, long('ccdev-linked', s.rows.map(linkedRow), x => x, '', 8), '', hint);
  };

  const usbRow = (phone) => {
    const look = {
      ready: [T('Prêt', 'Ready'), 'green'],
      authorize: [T('À accepter', 'To accept'), 'orange'],
      denied: [T('Accès refusé', 'Access denied'), 'red'],
      offline: [T('Hors ligne', 'Offline'), 'gray'],
      unknown: [T('État inconnu', 'Unknown state'), 'gray'],
    }[phone.state] || [T('État inconnu', 'Unknown state'), 'gray'];
    const sub = phone.state === 'authorize' ? T('Sur le téléphone', 'On the phone')
      : phone.state === 'unknown' ? phone.detail
        : phone.emulator ? T('Émulateur Android', 'Android emulator') : '';
    return it('smartphone', phone.name || T('Téléphone Android', 'Android phone'), sub, bdg(look[0], look[1]));
  };

  const usbHtml = () => {
    const s = state.usb;
    const title = T('Téléphones Android en USB', 'Android phones on USB');
    const hint = T('Chaque conversation garde son propre téléphone. Le débogage USB doit rester actif sur le téléphone.', 'Each chat keeps its own phone. USB debugging must stay on on the phone.');
    if (s.state === 'loading') return sec(title, line(T('Recherche des téléphones Android…', 'Looking for Android phones…')));
    if (s.state === 'missing') return sec(title, line(T('Android USB n’est pas disponible sur cet ordinateur.', 'Android USB is not available on this computer.')));
    if (s.state === 'unavailable') return sec(title, line(T('ADB n’est pas installé ou n’est pas accessible sur cet ordinateur.', 'ADB is not installed or not reachable on this computer.')));
    if (s.state === 'error') return sec(title, line(T('Les téléphones Android n’ont pas pu être lus.', 'The Android phones could not be read.'), 'alert') + retry());
    if (s.state === 'empty') return sec(title, line(T('Aucun téléphone Android détecté. Activez le débogage USB dans les options pour développeur, puis branchez le téléphone.', 'No Android phone found. Turn on USB debugging in the phone’s developer options, then plug it in.')));
    return sec(title, long('ccdev-usb', s.rows.map(usbRow), x => x, '', 8), '', hint);
  };

  const title = () => (typeof burger === 'string' ? burger : '');
  const refreshLabel = () => T('Actualiser', 'Refresh');
  const html = () => `<header class="hd">${title()}<h1 class="w"><i class="hi">${ic('smartphone', 19)}</i><span>${h(T('Appareils', 'Devices'))}</span></h1><span class="sp"></span><button class="ib soft" data-a="ccDevicesRefresh" aria-label="${h(refreshLabel())}" title="${h(refreshLabel())}">${ic('rotate-ccw', 17)}</button></header><div class="mfi"><div class="mcols"><div>${accountHtml()}${linkedHtml()}${usbHtml()}</div></div></div>`;

  /* The one user action of this screen is a fresh read; it repaints once the read is stored. */
  A.ccDevicesRefresh = async () => {
    await load();
    repaint();
  };

  return { load, html };
};
