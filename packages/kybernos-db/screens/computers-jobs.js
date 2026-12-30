/* Tasks and command approvals for Cloud & Computers. Classic script loaded after kit.js and before computers.js.
   Reads the existing Kybernos Cloud routes for the personal workspace. The only write is an explicit decision on a
   pending approval, checked against the command shown before it is sent. No table, browser storage or demo data. */
(function () {
  'use strict';
  let active = null;

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('input', e => {
      const el = e.target;
      const key = el && el.dataset ? el.dataset.ccjQ : '';
      if (!key || !active) return;
      const pos = typeof el.selectionStart === 'number' ? el.selectionStart : null;
      active.setQuery(key, String(el.value || '').slice(0, 80), pos);
    });
  }

  window.ccJobs = ({ redraw } = {}) => {
    const ccjT = (fr, en) => fe(fr, en);
    const repaint = typeof redraw === 'function' ? redraw : () => {};

    const REF = /^[A-Za-z0-9_.:-]{1,64}$/u;
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
    const SAFE_CODE = /^[a-z0-9_]{1,64}$/u;
    const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029]/gu;
    const DECISIONS = ['allowed', 'allowed_turn', 'denied'];
    const APPROVAL_STATES = ['pending', 'allowed', 'allowed_turn', 'denied', 'expired'];
    const KINDS = ['shell', 'write', 'edit', 'connector', 'other'];
    const VIAS = ['cron', 'once', 'webhook', 'run_now'];
    const OUTCOMES = ['completed', 'error', 'capped', 'timeout', 'waiting_approval'];
    const TASK_STATES = ['pending', 'applied', 'error'];
    const LAST_STATUSES = ['completed', 'error', 'capped', 'timeout', 'waiting_approval'];
    const SIZES = Object.freeze({ approvals: 5, answers: 8, tasks: 8, runs: 10 });
    const WORKERS = 4;

    const clean = (value, max) => {
      if (typeof value !== 'string') return '';
      const flat = value.replace(CONTROL, ' ').replace(/\s+/gu, ' ').trim();
      return [...flat].slice(0, max).join('');
    };
    /* A command is shown as the server cleaned it: control characters removed, spacing and visible text kept. */
    const commandText = value => typeof value === 'string' ? [...value.replace(CONTROL, ' ')].slice(0, 400).join('') : '';
    const safeCode = value => typeof value === 'string' && SAFE_CODE.test(value) ? value : null;
    const isoOrNull = value => {
      if (typeof value !== 'string' && typeof value !== 'number') return null;
      const t = typeof value === 'number' ? value : Date.parse(value);
      return Number.isFinite(t) ? new Date(t).toISOString() : null;
    };
    const norm = value => String(value ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const when = iso => {
      const t = typeof iso === 'string' ? Date.parse(iso) : NaN;
      if (!Number.isFinite(t)) return '—';
      const d = new Date(t);
      return d.toLocaleString(LANG === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    };
    const span = (from, to) => {
      const a = typeof from === 'string' ? Date.parse(from) : NaN;
      const b = typeof to === 'string' ? Date.parse(to) : NaN;
      if (!Number.isFinite(a) || !Number.isFinite(b)) return '';
      const s = Math.max(0, Math.round((b - a) / 1000));
      if (s < 60) return `${s} s`;
      const m = Math.floor(s / 60), r = s % 60;
      return r ? `${m} min ${r} s` : `${m} min`;
    };

    const errText = code => {
      const map = {
        not_connected: ccjT('Ton compte n’est pas connecté.', 'Your account is not connected.'),
        unreachable: ccjT('Le serveur ne répond pas.', 'The server does not answer.'),
        unavailable: ccjT('La liste des ordinateurs n’a pas pu être lue.', 'The computer list could not be read.'),
        tasks_unavailable: ccjT('Ce serveur ne peut pas garder de tâches ni de validations pour l’instant.', 'This server cannot keep tasks or approvals for now.'),
        invalid_response: ccjT('La réponse du serveur n’a pas pu être lue.', 'The server’s answer could not be read.'),
        invalid_request: ccjT('La demande est incomplète.', 'The request is incomplete.'),
        invalid_tasks: ccjT('Le serveur n’a pas accepté cette automatisation telle qu’elle est écrite.', 'The server did not accept this automation as written.'),
        invalid_definition: ccjT('Cette automatisation est incomplète.', 'This automation is incomplete.'),
        approval_path_missing: ccjT('Cet ordinateur ne sait pas encore demander avant d’agir.', 'This computer cannot ask before acting yet.'),
        not_allowed: ccjT('Tu ne peux pas faire cela sur cet ordinateur.', 'You cannot do that on this computer.'),
        no_computer: ccjT('Cet ordinateur n’existe plus.', 'This computer no longer exists.'),
        computer_deleting: ccjT('Cet ordinateur est en cours de suppression.', 'This computer is being deleted.'),
        owner_left: ccjT('Le propriétaire de cet ordinateur a quitté l’espace de travail.', 'The owner of this computer left the workspace.'),
        run_hours_exhausted: ccjT('Cet ordinateur a utilisé ses heures ce mois-ci.', 'This computer has used its hours this month.'),
        budget: ccjT('Cet ordinateur a atteint son plafond de dépense.', 'This computer reached its spending ceiling.'),
        failed_runs: ccjT('Cet ordinateur est en pause après des échecs.', 'This computer is paused after failed runs.'),
        owner_locked: ccjT('Cet ordinateur est verrouillé par son propriétaire.', 'This computer is locked by its owner.'),
        too_many_pending: ccjT('Trop d’envois attendent déjà cet ordinateur.', 'Too many sends are already waiting for this computer.'),
        rate_limited: ccjT('Trop de demandes d’affilée. Réessaie dans une minute.', 'Too many requests in a row. Try again in a minute.'),
        late: ccjT('Trop tard : la demande a déjà reçu une réponse ou a expiré.', 'Too late: it was already answered or has expired.'),
        unknown: ccjT('Cette demande n’existe plus.', 'That request is no longer there.'),
        changed: ccjT('Cette demande a changé. Relis la commande avant de répondre.', 'This request changed. Read the command again before answering.'),
        refused: ccjT('Le serveur a refusé la demande.', 'The server refused the request.'),
        unauthorized: ccjT('Ta session a expiré. Reconnecte-toi dans Kybernos.', 'Your session has expired. Sign in again in Kybernos.'),
        team_unknown: ccjT('Cette équipe n’est plus sur ce Mac.', 'This team is no longer on this Mac.'),
        team_unpackable: ccjT('L’équipe n’a pas pu être envoyée.', 'The team could not be sent.'),
        team_installing: ccjT('L’ordinateur cloud se réveille pour recevoir l’équipe. Réessaie dans une minute.', 'The cloud computer is waking up to receive the team. Try again in a minute.'),
        team_missing: ccjT('L’ordinateur cloud n’a pas encore l’équipe. Réessaie.', 'The cloud computer does not have the team yet. Try again.'),
      };
      if (map[code]) return map[code];
      const safe = safeCode(code);
      return safe ? ccjT(`Refusé (${safe}).`, `Refused (${safe}).`) : ccjT('La demande a été refusée.', 'The request was refused.');
    };

    const computerWord = state => ({
      awake: ccjT('Actif', 'Awake'),
      asleep: ccjT('En veille', 'Asleep'),
      waking: ccjT('Démarrage', 'Waking up'),
      winding_down: ccjT('Mise en veille', 'Going to sleep'),
      off: ccjT('Arrêté', 'Off'),
    }[state] || ccjT('État inconnu', 'Unknown state'));
    const computerTone = state => state === 'awake' ? 'green' : state === 'waking' ? 'blue' : state === 'winding_down' ? 'orange' : 'gray';

    const taskState = state => ({
      pending: [ccjT('En attente de l’ordinateur', 'Waiting for the computer'), 'orange'],
      applied: [ccjT('Sur l’ordinateur', 'On the computer'), 'green'],
      error: [ccjT('Non appliquée', 'Not applied'), 'red'],
    }[state] || [ccjT('État inconnu', 'Unknown state'), 'gray']);
    const approvalState = state => ({
      pending: [ccjT('En attente', 'Waiting'), 'orange'],
      allowed: [ccjT('Autorisé', 'Allowed'), 'green'],
      allowed_turn: [ccjT('Autorisé pour cette tâche', 'Allowed for this task'), 'green'],
      denied: [ccjT('Refusé', 'Refused'), 'red'],
      expired: [ccjT('Sans réponse : refusé', 'No answer: refused'), 'gray'],
    }[state] || [ccjT('État inconnu', 'Unknown state'), 'gray']);
    const kindWord = kind => ({
      shell: ccjT('Commande', 'Command'),
      write: ccjT('Écriture d’un fichier', 'Write a file'),
      edit: ccjT('Modification d’un fichier', 'Edit a file'),
      connector: ccjT('Appli connectée', 'Connected app'),
      other: ccjT('Autre action', 'Other action'),
    }[kind] || ccjT('Autre action', 'Other action'));
    const viaWord = via => ({
      cron: ccjT('Planifiée', 'By schedule'),
      once: ccjT('Une seule fois', 'Once'),
      webhook: ccjT('Par webhook', 'By webhook'),
      run_now: ccjT('Lancée à la main', 'Run by hand'),
    }[via] || '');
    const outcomeState = outcome => ({
      completed: [ccjT('Terminée', 'Completed'), 'green'],
      error: [ccjT('Échec', 'Failed'), 'red'],
      capped: [ccjT('Plafond atteint', 'Hit a limit'), 'orange'],
      timeout: [ccjT('Trop longue', 'Timed out'), 'orange'],
      waiting_approval: [ccjT('Attend ton accord', 'Waiting for your OK'), 'orange'],
    }[outcome] || [ccjT('Résultat inconnu', 'Unknown outcome'), 'gray']);

    /* The fields kept from each answer: closed words, short clean strings and dates only. */
    const sanitizeComputers = list => {
      const out = [];
      const seen = new Set();
      for (const row of Array.isArray(list) ? list : []) {
        if (!row || typeof row !== 'object') continue;
        const id = typeof row.id === 'string' ? row.id : '';
        if (!REF.test(id) || seen.has(id)) continue;
        seen.add(id);
        out.push({
          id,
          name: clean(row.name, 60),
          state: ['awake', 'asleep', 'waking', 'winding_down', 'off'].includes(row.state) ? row.state : 'off',
          supported: UUID.test(id),
        });
      }
      return out;
    };

    const sanitizeTasks = list => {
      const out = [];
      const seen = new Set();
      for (const row of Array.isArray(list) ? list : []) {
        if (!row || typeof row !== 'object') continue;
        const ref = typeof row.ref === 'string' && REF.test(row.ref) ? row.ref : '';
        if (!ref || seen.has(ref)) continue;
        seen.add(ref);
        const state = TASK_STATES.includes(row.state) ? row.state : 'pending';
        const code = state === 'error' ? safeCode(row.code) : null;
        const s = row.schedule && typeof row.schedule === 'object' ? row.schedule : null;
        const schedule = s === null ? null : {
          enabled: s.enabled !== false,
          nextRunAt: isoOrNull(s.nextRunAt),
          lastRunAt: isoOrNull(s.lastRunAt),
          lastStatus: LAST_STATUSES.includes(s.lastStatus) ? s.lastStatus : null,
        };
        out.push({ ref, state, code, schedule });
        if (out.length >= 50) break;
      }
      return out;
    };

    const sanitizeRuns = list => {
      const out = [];
      const seen = new Set();
      for (const row of Array.isArray(list) ? list : []) {
        if (!row || typeof row !== 'object') continue;
        const ref = typeof row.ref === 'string' && REF.test(row.ref) ? row.ref : '';
        const endedAt = isoOrNull(row.endedAt);
        if (!ref || endedAt === null || !OUTCOMES.includes(row.outcome)) continue;
        const key = typeof row.key === 'string' && REF.test(row.key) ? row.key : endedAt + ':' + ref;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          key,
          ref,
          via: VIAS.includes(row.via) ? row.via : null,
          outcome: row.outcome,
          reason: safeCode(row.reason),
          startedAt: isoOrNull(row.startedAt) || endedAt,
          endedAt,
        });
        if (out.length >= 100) break;
      }
      return out;
    };

    const sanitizeApprovals = list => {
      const out = [];
      const seen = new Set();
      for (const row of Array.isArray(list) ? list : []) {
        if (!row || typeof row !== 'object') continue;
        const id = typeof row.id === 'string' && UUID.test(row.id) ? row.id : '';
        const ref = typeof row.ref === 'string' && REF.test(row.ref) ? row.ref : '';
        const expiresAt = isoOrNull(row.expiresAt);
        if (!id || !ref || seen.has(id) || expiresAt === null || !APPROVAL_STATES.includes(row.state)) continue;
        seen.add(id);
        out.push({
          id,
          ref,
          runKey: typeof row.runKey === 'string' && REF.test(row.runKey) ? row.runKey : null,
          kind: KINDS.includes(row.kind) ? row.kind : 'other',
          summary: commandText(row.summary),
          state: row.state,
          createdAt: isoOrNull(row.createdAt) || expiresAt,
          expiresAt,
          decidedAt: isoOrNull(row.decidedAt),
          via: row.via === 'app' || row.via === 'channel' ? row.via : null,
          notified: row.notified === true,
        });
        if (out.length >= 50) break;
      }
      return out;
    };

    const sectionOf = (res, field, parse) => {
      if (!res.ok) return { items: [], error: res.error || 'unreachable' };
      const body = res.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) return { items: [], error: 'invalid_response' };
      if (body.ok !== true) return { items: [], error: safeCode(body.error) || 'refused' };
      if (!Array.isArray(body[field])) return { items: [], error: 'invalid_response' };
      return { items: parse(body[field]), error: null };
    };

    function flight(signal, timeoutMs) {
      if (typeof AbortController !== 'function') return { signal: signal || undefined, done: () => {} };
      const controller = new AbortController();
      let timer = null;
      const stop = () => { try { controller.abort(); } catch { /* already aborted */ } };
      if (signal) {
        if (signal.aborted) stop();
        else if (typeof signal.addEventListener === 'function') signal.addEventListener('abort', stop, { once: true });
      }
      timer = setTimeout(stop, timeoutMs);
      return {
        signal: controller.signal,
        done: () => {
          if (timer !== null) { clearTimeout(timer); timer = null; }
          if (signal && typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', stop);
        },
      };
    }

    async function requestJson(url, init, signal, timeoutMs) {
      if (signal && signal.aborted) return { ok: false, status: 0, body: null, error: 'aborted' };
      const f = flight(signal, timeoutMs || 15000);
      try {
        const res = await fetch(url, {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
          ...init,
          signal: f.signal,
        });
        let body = null;
        try { body = await res.json(); } catch { body = null; }
        return { ok: true, status: res.status, body };
      } catch {
        return { ok: false, status: 0, body: null, error: signal && signal.aborted ? 'aborted' : 'unreachable' };
      } finally {
        f.done();
      }
    }

    let latest = 0;
    let snapshot = null;
    let busyIds = new Set();
    let errors = Object.create(null);
    let localDecisions = Object.create(null);
    let search = Object.create(null);
    let pageNo = Object.create(null);

    const displayName = computer => computer && computer.name ? computer.name : ccjT('Ordinateur', 'Computer');
    const shortText = (value, max) => {
      const chars = [...String(value ?? '')];
      return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : chars.join('');
    };
    const automationLabel = (computer, ref) => {
      const known = computer && computer.names && typeof computer.names.get === 'function' ? computer.names.get(ref) : '';
      if (known) return shortText(known, 48);
      return ccjT(`Automatisation ${shortText(ref, 28)}`, `Automation ${shortText(ref, 28)}`);
    };
    const sigOf = (computerId, approval) => {
      const s = computerId + '\n' + approval.id + '\n' + approval.summary;
      let x = 0x811c9dc5;
      for (let i = 0; i < s.length; i += 1) {
        x ^= s.charCodeAt(i);
        x = Math.imul(x, 0x01000193);
      }
      return (x >>> 0).toString(16).padStart(8, '0');
    };
    const tokenFor = (computer, approval, decision) =>
      [computer.id, approval.id, decision, sigOf(computer.id, approval)].join('|');

    const findApproval = (computerId, id) => {
      if (!snapshot || snapshot.status !== 'ok' || !Array.isArray(snapshot.computers)) return { computer: null, approval: null };
      const computer = snapshot.computers.find(c => c.id === computerId && c.supported && c.jobs);
      const approval = computer ? computer.jobs.approvals.items.find(a => a.id === id) : null;
      return { computer: computer || null, approval: approval || null };
    };

    async function refreshApprovals(computerId) {
      const snap = snapshot;
      const res = await requestJson('/kybernos-cloud/computers/approvals?computerId=' + encodeURIComponent(computerId), { method: 'GET', headers: { accept: 'application/json' } }, null, 15000);
      if (snapshot !== snap || !res.ok || !res.body || typeof res.body !== 'object' || res.body.ok !== true || !Array.isArray(res.body.approvals)) return;
      const list = sanitizeApprovals(res.body.approvals);
      const computer = snap && snap.status === 'ok' && Array.isArray(snap.computers) ? snap.computers.find(c => c.id === computerId) : null;
      if (computer && computer.jobs) computer.jobs.approvals = { items: list, error: null };
    }

    async function readNames(signal, alive) {
      const byComputer = new Map();
      const res = await requestJson('/kybernos/tasks', {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'list' }),
      }, signal, 5000);
      if (!alive() || !res.ok || !res.body || typeof res.body !== 'object' || res.body.ok !== true || !Array.isArray(res.body.tasks)) return byComputer;
      for (const row of res.body.tasks) {
        if (!row || typeof row !== 'object') continue;
        const ref = typeof row.id === 'string' && REF.test(row.id) ? row.id : '';
        const cloud = row.cloud && typeof row.cloud === 'object' ? row.cloud : null;
        const computerId = cloud && typeof cloud.computerId === 'string' && UUID.test(cloud.computerId) ? cloud.computerId : '';
        const name = clean(row.name, 120);
        if (!ref || !computerId || !name) continue;
        if (!byComputer.has(computerId)) byComputer.set(computerId, new Map());
        if (!byComputer.get(computerId).has(ref)) byComputer.get(computerId).set(ref, name);
      }
      return byComputer;
    }

    async function readJobs(computers, signal, alive) {
      const out = new Map();
      const queue = computers.slice();
      const worker = async () => {
        while (alive() && queue.length) {
          const computer = queue.shift();
          const q = 'computerId=' + encodeURIComponent(computer.id);
          const [tasksRes, runsRes, approvalsRes] = await Promise.all([
            requestJson('/kybernos-cloud/computers/tasks?' + q, { method: 'GET' }, signal, 15000),
            requestJson('/kybernos-cloud/computers/runs?' + q, { method: 'GET' }, signal, 15000),
            requestJson('/kybernos-cloud/computers/approvals?' + q, { method: 'GET' }, signal, 15000),
          ]);
          if (!alive()) return;
          out.set(computer.id, {
            tasks: sectionOf(tasksRes, 'tasks', sanitizeTasks),
            runs: sectionOf(runsRes, 'runs', sanitizeRuns),
            approvals: sectionOf(approvalsRes, 'approvals', sanitizeApprovals),
          });
        }
      };
      await Promise.all(Array.from({ length: Math.min(WORKERS, queue.length) }, worker));
      return out;
    }

    /* Stores one complete answer. Never redraws and never writes on the computers. */
    async function load(signal) {
      const seq = ++latest;
      if (signal && signal.aborted) return;
      const alive = () => seq === latest && !(signal && signal.aborted);
      const statusRes = await requestJson('/kybernos-cloud/status', { method: 'GET' }, signal, 15000);
      if (!alive()) return;
      if (!statusRes.ok || !statusRes.body || typeof statusRes.body !== 'object' || statusRes.body.ok !== true) {
        snapshot = { status: 'error', error: !statusRes.ok ? (statusRes.error || 'unreachable') : (safeCode(statusRes.body && statusRes.body.error) || 'invalid_response') };
        return;
      }
      const status = statusRes.body;
      if (status.connected !== true) {
        snapshot = { status: 'signed-out', revoked: status.status === 'revoked' };
        return;
      }
      const spaces = Array.isArray(status.state?.workspaces) ? status.state.workspaces : [];
      const activeId = typeof status.state?.active_workspace_id === 'string' ? status.state.active_workspace_id : '';
      const space = spaces.find(w => w && typeof w === 'object' && w.id === activeId);
      if (!activeId || space?.personal !== true || status.state?.team_dsh) {
        snapshot = { status: 'scope' };
        return;
      }
      const computersRes = await requestJson('/kybernos-cloud/computers', { method: 'GET' }, signal, 15000);
      if (!alive()) return;
      if (!computersRes.ok) {
        snapshot = { status: 'error', error: computersRes.error || 'unreachable' };
        return;
      }
      const computersBody = computersRes.body;
      if (computersBody && typeof computersBody === 'object' && computersBody.connected === false) {
        snapshot = { status: 'signed-out' };
        return;
      }
      if (!computersBody || computersBody.error || typeof computersBody !== 'object' || computersBody.ok !== true || !Array.isArray(computersBody.computers)) {
        snapshot = { status: 'error', error: safeCode(computersBody && computersBody.error) || 'invalid_response' };
        return;
      }
      const computers = sanitizeComputers(computersBody.computers);
      const supported = computers.filter(c => c.supported);
      if (!supported.length) {
        snapshot = { status: 'ok', computers: computers.map(c => ({ ...c, jobs: null, names: new Map() })) };
        return;
      }
      const [namesByComputer, jobsByComputer] = await Promise.all([
        readNames(signal, alive),
        readJobs(supported, signal, alive),
      ]);
      if (!alive()) return;
      snapshot = {
        status: 'ok',
        computers: computers.map(c => c.supported
          ? {
            ...c,
            names: namesByComputer.get(c.id) || new Map(),
            jobs: jobsByComputer.get(c.id) || {
              tasks: { items: [], error: 'unreachable' },
              runs: { items: [], error: 'unreachable' },
              approvals: { items: [], error: 'unreachable' },
            },
          }
          : { ...c, names: new Map(), jobs: null }),
      };
    }

    /* ---------- reading the stored answer for drawing ---------- */
    const line = (text, role = 'status') => `<p class="hint" role="${role}">${h(text)}</p>`;

    const collect = () => {
      const result = {
        pending: [], answered: [], tasks: [], runs: [], unsupported: [], supportedCount: 0,
        errors: { approvals: [], tasks: [], runs: [] },
      };
      const computers = snapshot && snapshot.status === 'ok' && Array.isArray(snapshot.computers) ? snapshot.computers : [];
      for (const computer of computers) {
        if (!computer.supported || !computer.jobs) {
          if (!computer.supported) result.unsupported.push(computer);
          continue;
        }
        result.supportedCount += 1;
        const name = displayName(computer);
        const jobs = computer.jobs;
        if (jobs.approvals.error) result.errors.approvals.push({ name, code: jobs.approvals.error });
        if (jobs.tasks.error) result.errors.tasks.push({ name, code: jobs.tasks.error });
        if (jobs.runs.error) result.errors.runs.push({ name, code: jobs.runs.error });
        for (const approval of jobs.approvals.items) {
          const real = approval.state === 'pending' && localDecisions[approval.id] ? localDecisions[approval.id] : approval.state;
          const entry = { computer, approval, state: real };
          entry._search = norm([name, approval.ref, approval.kind, approval.summary, approval.state, real].join(' '));
          if (real === 'pending') result.pending.push(entry);
          else result.answered.push(entry);
        }
        for (const task of jobs.tasks.items) {
          const entry = { computer, task };
          entry._search = norm([name, task.ref, task.state, task.code || '', task.schedule && task.schedule.lastStatus || ''].join(' '));
          result.tasks.push(entry);
        }
        for (const run of jobs.runs.items) {
          const entry = { computer, run };
          entry._search = norm([name, run.ref, run.via || '', run.outcome, run.reason || ''].join(' '));
          result.runs.push(entry);
        }
      }
      result.pending.sort((a, b) => Date.parse(a.approval.expiresAt) - Date.parse(b.approval.expiresAt) || a.approval.id.localeCompare(b.approval.id));
      result.answered.sort((a, b) => {
        const ta = Date.parse(a.approval.decidedAt || a.approval.expiresAt);
        const tb = Date.parse(b.approval.decidedAt || b.approval.expiresAt);
        return tb - ta;
      });
      result.tasks.sort((a, b) => displayName(a.computer).localeCompare(displayName(b.computer)) || automationLabel(a.computer, a.task.ref).localeCompare(automationLabel(b.computer, b.task.ref)) || a.task.ref.localeCompare(b.task.ref));
      result.runs.sort((a, b) => Date.parse(b.run.endedAt) - Date.parse(a.run.endedAt) || a.run.key.localeCompare(b.run.key));
      return result;
    };

    const errorsBlock = (list, prefix = '') => {
      if (!list.length) return '';
      const grouped = new Map();
      for (const item of list) {
        const code = item.code || 'other';
        if (!grouped.has(code)) grouped.set(code, new Set());
        grouped.get(code).add(item.name);
      }
      return [...grouped.entries()].map(([code, names]) =>
        `<p class="merr" role="alert">${h(prefix + [...names].join(', ') + ' · ' + errText(code))}</p>`).join('');
    };

    const unsupportedBlock = list => {
      if (!list.length) return '';
      return list.map(c => `<p class="hint">${h(displayName(c) + ' · ' + ccjT('Les tâches et validations ne sont pas disponibles pour cet ordinateur.', 'Tasks and approvals are not available for this computer.'))}</p>`).join('');
    };

    const approvalCard = entry => {
      const { computer, approval: a, state } = entry;
      const busy = busyIds.has(a.id);
      const error = errors[a.id];
      const disabledBtn = (text, cls) => `<button class="bt ${cls}" disabled>${h(text)}</button>`;
      const decideBtn = (decision, text, cls) => busy
        ? disabledBtn(text, cls)
        : btnS('ccJobDecide:' + tokenFor(computer, a, decision), text, cls);
      const word = approvalState(state);
      const head = `<div class="mkt"><b>${h(shortText(displayName(computer), 36))}</b>${bdg(computerWord(computer.state), computerTone(computer.state))}${bdg(kindWord(a.kind), 'gray')}${bdg(word[0], word[1])}${a.notified ? bdg(ccjT('Aussi envoyé sur ton téléphone', 'Also sent to your phone'), 'gray') : ''}</div>`;
      const command = `<div class="md"><pre><code>${h(a.summary || ccjT('Action sans description', 'Action without a description'))}</code></pre></div>`;
      if (state !== 'pending') {
        const detail = a.decidedAt
          ? ccjT('Répondu le {when}', 'Answered {when}').replace('{when}', when(a.decidedAt))
          : ccjT('Expirée le {when}', 'Expired {when}').replace('{when}', when(a.expiresAt));
        return `<div class="card" data-ccj-approval="${h(a.id)}">${head}${command}<p class="hint">${h(detail)}</p></div>`;
      }
      const expiry = ccjT('Sans réponse au {when}, c’est un refus.', 'No answer by {when} counts as a refusal.').replace('{when}', when(a.expiresAt));
      const actions = `<div class="mkt">${decideBtn('allowed', ccjT('Autoriser une fois', 'Allow once'), 'dark')}${decideBtn('allowed_turn', ccjT('Autoriser pour cette tâche', 'Allow for this task'), 'soft')}${decideBtn('denied', ccjT('Refuser', 'Refuse'), 'soft')}${busy ? `<span class="hint">${h(ccjT('Envoi de la réponse…', 'Sending your answer…'))}</span>` : ''}</div>`;
      const alert = error ? `<p class="merr" role="alert">${h(errText(error))}</p>` : '';
      return `<div class="card" data-ccj-approval="${h(a.id)}">${head}<p class="hint">${h(ccjT('Cet ordinateur demande avant d’agir :', 'This computer asks before acting:'))}</p>${command}<p class="hint">${h(expiry)}</p>${alert}${actions}</div>`;
    };

    const taskLine = entry => {
      const { computer, task } = entry;
      const word = taskState(task.state);
      const title = automationLabel(computer, task.ref);
      const bits = [displayName(computer)];
      if (task.state === 'error') bits.push(errText(task.code || 'other'));
      const s = task.schedule;
      if (s) {
        if (!s.enabled) bits.push(ccjT('En pause', 'Paused'));
        if (s.nextRunAt) bits.push(ccjT('Prochaine exécution : ', 'Next run: ') + when(s.nextRunAt));
        if (s.lastRunAt) bits.push(ccjT('Dernière exécution : ', 'Last run: ') + when(s.lastRunAt) + (s.lastStatus ? ' · ' + outcomeState(s.lastStatus)[0] : ''));
      }
      return it(task.state === 'error' ? 'triangle-alert' : task.state === 'pending' ? 'clock' : 'circle-check', title, bits.join(' · '), bdg(word[0], word[1]));
    };

    const runLine = entry => {
      const { computer, run } = entry;
      const word = outcomeState(run.outcome);
      const title = automationLabel(computer, run.ref);
      const bits = [displayName(computer), when(run.endedAt)];
      if (run.via) bits.push(viaWord(run.via));
      const took = span(run.startedAt, run.endedAt);
      if (took) bits.push(took);
      if (run.reason && run.outcome !== 'completed' && run.outcome !== 'waiting_approval') bits.push(errText(run.reason));
      return it(run.outcome === 'completed' ? 'circle-check' : run.outcome === 'error' ? 'triangle-alert' : 'clock', title, bits.join(' · '), bdg(word[0], word[1]));
    };

    /* ---------- search and pages, kept inside this module ---------- */
    const paged = (key, items) => {
      const size = SIZES[key] || 8;
      const canSearch = items.length > size;
      const q = canSearch ? norm(search[key] || '') : '';
      if (!canSearch) { search[key] = ''; pageNo[key] = 0; }
      const filtered = q ? items.filter(x => String(x._search || '').includes(q)) : items;
      const pages = Math.max(1, Math.ceil(filtered.length / size));
      const p = Math.max(0, Math.min(pageNo[key] || 0, pages - 1));
      pageNo[key] = p;
      return { size, canSearch, q, filtered, pages, p, slice: filtered.slice(p * size, p * size + size), total: items.length };
    };

    const searchInput = (key, q) => `<label class="mkq">${ic('search', 15)}<input class="in" type="search" data-ccj-q="${h(key)}" maxlength="80" value="${h(q)}" placeholder="${h(ccjT('Rechercher', 'Search'))}" aria-label="${h(ccjT('Rechercher dans cette liste', 'Search this list'))}"></label>`;

    const pager = (key, view) => {
      if (!view.canSearch) return '';
      const total = view.filtered.length;
      const from = total ? view.p * view.size + 1 : 0;
      const to = Math.min(total, (view.p + 1) * view.size);
      const prev = ccjT('Page précédente', 'Previous page');
      const next = ccjT('Page suivante', 'Next page');
      return `<div class="mkpg"><span>${from}–${to} ${h(ccjT('sur', 'of'))} ${total}</span>` +
        `<button class="ib" data-a="${h('ccJobPage:' + key + '|' + (view.p - 1))}" data-ccj-page="${h(key)}:prev" aria-label="${h(prev)}" title="${h(prev)}"${view.p <= 0 ? ' disabled' : ''}>${ic('chevron-left', 16)}</button>` +
        `<button class="ib" data-a="${h('ccJobPage:' + key + '|' + (view.p + 1))}" data-ccj-page="${h(key)}:next" aria-label="${h(next)}" title="${h(next)}"${view.p >= view.pages - 1 ? ' disabled' : ''}>${ic('chevron-right', 16)}</button></div>`;
    };

    const rowsLong = (key, rows, lineFor) => {
      if (typeof MK !== 'undefined' && MK && MK.pg && MK.filt) {
        MK.pg['ccjobs-' + key] = 0;
        MK.filt['ccjobs-' + key] = '';
      }
      return long('ccjobs-' + key, rows, lineFor, '', Math.max(1, rows.length), 1);
    };

    const rowsBlock = (key, items, lineFor, emptyText) => {
      const view = paged(key, items);
      if (!items.length) return emptyText ? `<p class="hint">${h(emptyText)}</p>` : '';
      const head = view.canSearch ? searchInput(key, view.q) : '';
      const body = view.filtered.length
        ? rowsLong(key, view.slice, lineFor)
        : `<p class="hint">${h(ccjT('Rien avec ce mot.', 'Nothing with this word.'))}</p>`;
      return head + body + pager(key, view);
    };

    const cardsBlock = (key, items, renderOne, emptyText) => {
      const view = paged(key, items);
      if (!items.length) return emptyText ? `<p class="hint">${h(emptyText)}</p>` : '';
      const head = view.canSearch ? searchInput(key, view.q) : '';
      const body = view.filtered.length
        ? `<div class="mks">${view.slice.map(renderOne).join('')}</div>`
        : `<p class="hint">${h(ccjT('Rien avec ce mot.', 'Nothing with this word.'))}</p>`;
      return head + body + pager(key, view);
    };

    /* ---------- the page and the home block ---------- */
    function html() {
      const title = ccjT('Tâches et validations', 'Tasks and approvals');
      if (!snapshot) return sec(title, line(ccjT('Lecture des tâches et validations…', 'Reading tasks and approvals…')));
      if (snapshot.status === 'signed-out') {
        return sec(title, line(snapshot.revoked
          ? ccjT('Ta session Kybernos Cloud a pris fin. Reconnecte-toi dans Kybernos.', 'Your Kybernos Cloud session has ended. Sign in again in Kybernos.')
          : ccjT('Connecte-toi à Kybernos Cloud pour voir les tâches et validations de commandes.', 'Sign in to Kybernos Cloud to see tasks and command approvals.')));
      }
      if (snapshot.status === 'scope') {
        return sec(title, line(ccjT('Les tâches et validations ne sont montrées que dans ton espace personnel pour l’instant. Passe dans ton espace personnel pour les voir.', 'Tasks and command approvals are only shown in your personal workspace for now. Switch to your personal workspace to see them.')));
      }
      if (snapshot.status === 'error') {
        return sec(title, line(ccjT('Les tâches et validations ne sont pas disponibles pour l’instant.', 'Tasks and approvals are not available right now.'), 'alert') + `<p class="hint">${h(errText(snapshot.error))}</p>`);
      }
      const data = collect();
      if (!data.supportedCount && !data.unsupported.length) {
        return sec(title, line(ccjT('Aucun ordinateur cloud dans ton espace personnel pour l’instant.', 'No cloud computer in your personal workspace yet.')));
      }
      if (!data.supportedCount) {
        return sec(title, unsupportedBlock(data.unsupported));
      }
      const hasAny = data.pending.length || data.answered.length || data.tasks.length || data.runs.length;
      const hasErrors = data.errors.approvals.length || data.errors.tasks.length || data.errors.runs.length;
      if (!hasAny && !hasErrors) {
        return sec(title, line(ccjT('Rien à suivre sur tes ordinateurs cloud pour l’instant.', 'Nothing to follow on your cloud computers yet.')) + unsupportedBlock(data.unsupported));
      }
      const parts = [];
      const pendingTitle = ccjT('En attente de ton accord', 'Waiting for your OK');
      const pendingEmpty = data.errors.approvals.length ? '' : ccjT('Aucune commande n’attend ta réponse.', 'No command is waiting for your answer.');
      parts.push(sec(pendingTitle,
        cardsBlock('approvals', data.pending, approvalCard, pendingEmpty) + errorsBlock(data.errors.approvals),
        data.pending.length ? bdg(String(data.pending.length), 'orange') : '',
        h(ccjT('Une commande ne s’exécute que si tu l’autorises explicitement.', 'A command only runs if you explicitly allow it.'))));

      if (data.answered.length) {
        parts.push(sec(ccjT('Réponses récentes', 'Recent answers'),
          cardsBlock('answers', data.answered, approvalCard, ''),
          data.answered.length > SIZES.answers ? bdg(String(data.answered.length), 'gray') : ''));
      }

      const tasksTitle = ccjT('Automatisations sur tes ordinateurs', 'Automations on your computers');
      const tasksBody = rowsBlock('tasks', data.tasks, taskLine, data.errors.tasks.length ? '' : ccjT('Aucune automatisation n’a encore été envoyée à tes ordinateurs.', 'No automation has been sent to your computers yet.')) + errorsBlock(data.errors.tasks);
      parts.push(sec(tasksTitle, tasksBody, data.tasks.length ? bdg(String(data.tasks.length), 'gray') : ''));

      const runsTitle = ccjT('Dernières exécutions', 'Latest runs');
      const runsBody = rowsBlock('runs', data.runs, runLine, data.errors.runs.length ? '' : ccjT('Aucune exécution n’a encore été rapportée.', 'No run has been reported yet.')) + errorsBlock(data.errors.runs);
      parts.push(sec(runsTitle, runsBody, data.runs.length ? bdg(String(data.runs.length), 'gray') : ''));

      if (data.unsupported.length) parts.push(sec(ccjT('Ordinateurs non pris en charge', 'Unsupported computers'), unsupportedBlock(data.unsupported)));
      return parts.join('');
    }

    function home() {
      if (!snapshot || snapshot.status !== 'ok') return '';
      const data = collect();
      if (!data.pending.length) return '';
      return sec(ccjT('En attente de ton accord', 'Waiting for your OK'),
        `<div class="mks">${data.pending.map(approvalCard).join('')}</div>`,
        bdg(String(data.pending.length), 'orange'),
        h(ccjT('Une commande ne s’exécute que si tu l’autorises explicitement.', 'A command only runs if you explicitly allow it.')));
    }

    /* Read-only view for the Cloud home: pending approvals, running/last work and errors, never raw answers. */
    function overview() {
      if (!snapshot) return { status: 'loading' };
      if (snapshot.status !== 'ok') return { status: snapshot.status, error: snapshot.error || null, revoked: snapshot.revoked === true };
      const data = collect();
      return {
        status: 'ok',
        pending: data.pending.length,
        approvalErrors: errorsBlock(data.errors.approvals) + unsupportedBlock(data.unsupported),
        taskErrors: errorsBlock(data.errors.tasks, ccjT('État des tâches indisponible : ', 'Task status unavailable: ')),
        runs: data.runs,
        runLine,
        runErrors: errorsBlock(data.errors.runs),
        supportedCount: data.supportedCount,
        unsupportedCount: data.unsupported.length,
      };
    }

    function setQuery(key, value, pos) {
      if (!Object.prototype.hasOwnProperty.call(SIZES, key)) return;
      search[key] = String(value || '').slice(0, 80);
      pageNo[key] = 0;
      repaint();
      if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
      const restore = () => {
        const el = document.querySelector('[data-ccj-q="' + key + '"]');
        if (!el || typeof el.focus !== 'function') return;
        try {
          el.focus({ preventScroll: true });
          if (pos !== null && typeof el.setSelectionRange === 'function') el.setSelectionRange(pos, pos);
        } catch { /* the field is gone or is not a text input */ }
      };
      restore();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => { if (document.activeElement === document.body) restore(); });
      }
    }

    /* ---------- user actions ---------- */
    A.ccJobPage = arg => {
      const s = String(arg || '');
      const i = s.indexOf('|');
      const key = s.slice(0, i);
      const target = parseInt(s.slice(i + 1), 10);
      if (!Object.prototype.hasOwnProperty.call(SIZES, key) || !Number.isFinite(target)) return;
      pageNo[key] = Math.max(0, target);
      repaint();
      const wanted = target > 0 ? 'next' : 'prev';
      if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
        const btn = document.querySelector('[data-ccj-page="' + key + ':' + wanted + '"]');
        if (btn && typeof btn.focus === 'function') btn.focus({ preventScroll: true });
      }
    };

    A.ccJobDecide = async arg => {
      const parts = String(arg || '').split('|');
      if (parts.length !== 4) return;
      const [computerId, id, decision, sig] = parts;
      if (!DECISIONS.includes(decision) || !UUID.test(computerId) || !UUID.test(id) || !/^[0-9a-f]{8}$/u.test(sig)) return;
      const found = findApproval(computerId, id);
      if (!found.computer || !found.approval) {
        errors[id] = 'late';
        repaint();
        return;
      }
      const effective = found.approval.state === 'pending' && localDecisions[id] ? localDecisions[id] : found.approval.state;
      if (effective !== 'pending') {
        errors[id] = 'late';
        repaint();
        return;
      }
      if (sigOf(computerId, found.approval) !== sig) {
        errors[id] = 'changed';
        repaint();
        return;
      }
      if (busyIds.has(id)) return;
      busyIds.add(id);
      delete errors[id];
      repaint();
      let outcome = { ok: false, error: 'unreachable' };
      try {
        const res = await requestJson('/kybernos-cloud/computers/approvals/decide', {
          method: 'POST',
          headers: { accept: 'application/json', 'content-type': 'application/json' },
          body: JSON.stringify({ computerId, id, decision }),
        }, null, 15000);
        if (res.ok && res.body && typeof res.body === 'object' && res.body.ok === true) {
          outcome = { ok: true, body: res.body };
        } else if (res.ok) {
          const body = res.body && typeof res.body === 'object' ? res.body : {};
          outcome = { ok: false, error: safeCode(body.error) || (res.status === 409 ? 'late' : res.status === 404 ? 'unknown' : 'refused') };
        } else {
          outcome = { ok: false, error: res.error === 'aborted' ? 'unreachable' : (res.error || 'unreachable') };
        }
      } catch {
        outcome = { ok: false, error: 'unreachable' };
      }
      if (outcome.ok) {
        const state = APPROVAL_STATES.includes(outcome.body.state) && outcome.body.state !== 'pending' ? outcome.body.state : decision;
        localDecisions[id] = state;
        const current = findApproval(computerId, id).approval;
        if (current) current.state = state;
        delete errors[id];
        if (typeof toast === 'function') toast(ccjT('Réponse envoyée', 'Answer sent'));
        await refreshApprovals(computerId);
      } else {
        errors[id] = outcome.error;
        if (outcome.error === 'late' || outcome.error === 'unknown') await refreshApprovals(computerId);
      }
      busyIds.delete(id);
      repaint();
    };

    const instance = { load, html, home, setQuery, overview };
    active = instance;
    return { load, html, home, overview };
  };
})();
