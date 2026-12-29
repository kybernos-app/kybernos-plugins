/* GPU and model management for Cloud & Computers. Classic script after kit.js: sections only, no header, no storage, no account/email/key data. */
(function () {
  'use strict';
  const ccGpuT = (fr, en) => fe(fr, en);
  const enc = encodeURIComponent;
  const MEMBERS = ['all', 'listed', 'admins'], IDLE = [120, 300, 600, 1800];
  let active = null;
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('input', e => {
      const el = e.target, d = el && el.dataset;
      if (!d || !active) return;
      if (d.gq) active.query(d.gq, String(el.value || ''), typeof el.selectionStart === 'number' ? el.selectionStart : null);
      else if (d.gfield) active.field(d.gfield, String(el.value || ''));
    });
  }
  const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const money = c => Number.isFinite(c) ? '$' + (c / 100).toLocaleString(LANG === 'fr' ? 'fr-FR' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
  const dur = s => !Number.isFinite(s) ? '—' : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min${s % 60 ? ' ' + (s % 60) + ' s' : ''}` : `${s} s`;
  const when = iso => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? new Date(t).toLocaleString(LANG === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—'; };
  const capWord = c => c === 'llm' ? ccGpuT('texte', 'text') : c === 'image' ? ccGpuT('image', 'image') : c === 'video' ? ccGpuT('vidéo', 'video') : c === 'music' ? ccGpuT('musique', 'music') : c === 'audio' ? ccGpuT('voix', 'speech') : c === 'stt' ? ccGpuT('transcription', 'speech to text') : c === 's2s' ? ccGpuT('voix en direct', 'live voice') : c === 'call' ? ccGpuT('appel', 'call') : ccGpuT('routeur', 'router');
  const stateWord = s => s === 'active' ? ccGpuT('Actif', 'Active') : ccGpuT('En pause', 'Paused');
  const statusWord = s => s === 'settled' ? ccGpuT('Terminée', 'Settled') : s === 'running' ? ccGpuT('En cours', 'Running') : s === 'starting' ? ccGpuT('Démarre', 'Starting') : s === 'failed' ? ccGpuT('Échec', 'Failed') : ccGpuT('En attente', 'Pending');
  const statusTone = s => s === 'settled' ? 'green' : s === 'failed' ? 'red' : 'orange';
  const memberWord = m => m === 'all' ? ccGpuT('Tous les membres', 'Everyone') : m === 'listed' ? ccGpuT('Membres choisis', 'Selected members') : ccGpuT('Propriétaires et administrateurs', 'Owners and administrators');
  const roleWord = r => r === 'owner' ? ccGpuT('Propriétaire', 'Owner') : r === 'admin' ? ccGpuT('Administrateur', 'Administrator') : r === 'member' ? ccGpuT('Membre', 'Member') : '';
  const shareWord = i => i.shared ? (i.members === null ? ccGpuT('Partagée avec l’équipe', 'Shared with the team') : ccGpuT('Partagée avec les membres choisis', 'Shared with selected members')) : ccGpuT('Administrateurs seulement', 'Administrators only');
  const providerWord = p => p === 'kybernos' ? ccGpuT('GPU Kybernos', 'Kybernos GPU') : p;
  const capText = c => c === null || c === undefined ? ccGpuT('Tâches illimitées', 'Unlimited tasks') : c === 1 ? ccGpuT('Une tâche à la fois', 'One task at a time') : ccGpuT(`${c} tâches à la fois`, `${c} tasks at once`);
  const idleText = s => s === null || s === undefined ? ccGpuT('Veille par défaut', 'Default sleep') : ccGpuT(`Veille après ${Math.round(s / 60)} min`, `Sleeps after ${Math.round(s / 60)} min`);
  const sayGpu = code => ({
    not_connected: ccGpuT('Tu n’es pas connecté à Kybernos Cloud.', 'You are not signed in to Kybernos Cloud.'),
    forbidden: ccGpuT('Tu ne peux pas gérer ce GPU dans cet espace.', 'You cannot manage this GPU in this workspace.'),
    invalid_request: ccGpuT('Vérifie les valeurs saisies.', 'Check the values entered.'),
    unavailable: ccGpuT('Le serveur ne répond pas.', 'The server does not answer.'),
    busy: ccGpuT('Une autre demande est en cours. Patiente un instant.', 'Another request is in progress. Wait a moment.'),
    stale: ccGpuT('La demande a changé. Vérifie à nouveau le résumé avant de confirmer.', 'The request changed. Review the summary again before confirming.'),
    uncertain: ccGpuT('L’enregistrement n’est pas confirmé. Vérifie le résumé avant de recommencer.', 'The save is not confirmed. Check the summary before trying again.'),
    rate_limited: ccGpuT('Trop de demandes d’affilée. Réessaie dans une minute.', 'Too many requests in a row. Try again in a minute.'),
    gpu_policy_personal: ccGpuT('Un espace personnel n’a pas de règles d’équipe.', 'A personal workspace has no team rules.'),
    gpu_policy_not_member: ccGpuT('Une des personnes choisies ne fait plus partie de l’équipe.', 'One of the selected people is no longer in the team.'),
    gpu_policy_duplicate: ccGpuT('Une personne est choisie deux fois.', 'A person is selected twice.'),
    gpu_model_invalid: ccGpuT('Un des modèles choisis n’est pas valide.', 'One of the selected models is not valid.'),
    gpu_models_too_many: ccGpuT('Trop de modèles à la fois.', 'Too many models at once.'),
    gpu_member_unknown: ccGpuT('Une des personnes choisies ne fait pas partie de l’équipe.', 'One of the selected people is not in the team.'),
    gpu_month_cap_invalid: ccGpuT('Le plafond mensuel est entre 1 $ et 1 000 000 $, pour le GPU Kybernos seulement.', 'The monthly cap is between $1 and $1,000,000, for the Kybernos GPU only.'),
    gpu_idle_invalid: ccGpuT('La veille se fait après 2, 5, 10 ou 30 minutes.', 'Sleep is after 2, 5, 10 or 30 minutes.'),
    gpu_instance_name_taken: ccGpuT('Ce nom d’instance est déjà pris.', 'That instance name is already taken.'),
    gpu_not_in_plan: ccGpuT('Cette offre n’est pas dans ton forfait.', 'This offer is not in your plan.'),
    gpu_not_allowed: ccGpuT('Les règles de l’équipe ne permettent pas ce GPU.', 'The team’s rules do not allow this GPU.'),
    gpu_off_for_computer: ccGpuT('Les règles de l’équipe ne permettent pas ce GPU.', 'The team’s rules do not allow this GPU.'),
    not_configured: ccGpuT('Le serveur n’est pas configuré pour cela.', 'The server is not configured for this.'),
  }[code] || ccGpuT('La demande n’a pas abouti.', 'The request did not go through.'));
  const codeOf = res => res.body && typeof res.body.error === 'string' ? res.body.error : res.status === 0 ? 'unavailable' : 'refused';

  async function request(url, options, signal) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    let timer = null;
    const stop = () => { try { ctrl?.abort(); } catch { /* already aborted */ } };
    if (ctrl) {
      if (signal) { if (signal.aborted) stop(); else if (typeof signal.addEventListener === 'function') signal.addEventListener('abort', stop, { once: true }); }
      timer = setTimeout(stop, 15000);
    }
    try {
      const r = await fetch(url, { cache: 'no-store', credentials: 'same-origin', ...options, ...(ctrl ? { signal: ctrl.signal } : {}), headers: { accept: 'application/json', ...(options && options.body ? { 'content-type': 'application/json' } : {}) } });
      let j = null; try { j = await r.json(); } catch { j = null; }
      return { ok: r.ok, status: r.status, body: j };
    } catch {
      return { ok: false, status: signal && signal.aborted ? -1 : 0, body: null };
    } finally {
      if (timer !== null) clearTimeout(timer);
      if (signal && typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', stop);
    }
  }

  window.ccGpu = ({ redraw, reload } = {}) => {
    const repaint = typeof redraw === 'function' ? redraw : () => {};
    let status = 'idle', data = null, error = '', latest = 0, cur = null;
    const search = Object.create(null), pages = Object.create(null);
    const line = (text, role = 'status') => `<p class="hint" role="${role}">${h(text)}</p>`;
    const restoreFocus = (sel, pos) => {
      if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
      const run = () => {
        const el = document.querySelector(sel);
        if (!el || typeof el.focus !== 'function') return;
        try { el.focus({ preventScroll: true }); if (pos !== null && typeof el.setSelectionRange === 'function') el.setSelectionRange(pos, pos); } catch { /* gone */ }
      };
      run();
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { if (document.activeElement === document.body) run(); });
    };

    async function load(signal) {
      const seq = ++latest;
      if (signal && signal.aborted) return;
      const res = await request('/kybernos-cloud/fleet/gpu', { method: 'GET' }, signal);
      if (seq !== latest || (signal && signal.aborted)) return;
      const j = res.body;
      if (!res.ok || !j || typeof j !== 'object' || j.ok !== true) { status = 'error'; data = null; error = codeOf(res); return; }
      if (!j.offer || !j.policy || !Array.isArray(j.members) || !Array.isArray(j.offer.models) || !Array.isArray(j.offer.instances)) { status = 'error'; data = null; error = 'unavailable'; return; }
      status = 'ok'; data = j; error = '';
    }

    const listBlock = (key, items, size, textOf, lineFor, emptyText) => {
      if (!items.length) return `<p class="hint">${h(emptyText)}</p>`;
      const canSearch = items.length > size;
      if (!canSearch) { search[key] = ''; pages[key] = 0; }
      const q = canSearch ? norm(search[key] || '') : '';
      const filtered = q ? items.filter(x => norm(textOf(x)).includes(q)) : items;
      const count = Math.max(1, Math.ceil(filtered.length / size));
      const p = Math.min(pages[key] || 0, count - 1); pages[key] = p;
      const slice = filtered.slice(p * size, p * size + size);
      let out = '';
      if (canSearch) out += `<label class="mkq">${ic('search', 15)}<input class="in" type="search" data-gq="${h(key)}" maxlength="60" value="${h(search[key] || '')}" placeholder="${h(ccGpuT('Rechercher', 'Search'))}" aria-label="${h(ccGpuT('Rechercher dans cette liste', 'Search this list'))}"></label>`;
      out += slice.length ? `<div class="rl">${slice.map(lineFor).join('')}</div>` : `<p class="hint">${h(ccGpuT('Rien avec ce mot.', 'Nothing with this word.'))}</p>`;
      if (canSearch) {
        const prev = ccGpuT('Page précédente', 'Previous page'), next = ccGpuT('Page suivante', 'Next page');
        out += `<div class="mkpg"><span>${filtered.length ? p * size + 1 : 0}–${Math.min(filtered.length, (p + 1) * size)} ${h(ccGpuT('sur', 'of'))} ${filtered.length}</span><button class="ib" data-a="${h('ccGpuPage:' + key + '|' + (p - 1))}" aria-label="${h(prev)}" title="${h(prev)}"${p <= 0 ? ' disabled' : ''}>${ic('chevron-left', 16)}</button><button class="ib" data-a="${h('ccGpuPage:' + key + '|' + (p + 1))}" aria-label="${h(next)}" title="${h(next)}"${p >= count - 1 ? ' disabled' : ''}>${ic('chevron-right', 16)}</button></div>`;
      }
      return out;
    };

    const namesOf = (ids, members) => {
      const by = new Map((members || []).map(m => [m.user_id, m]));
      const list = (Array.isArray(ids) ? ids : []).map(id => { const m = by.get(id); return m && m.name ? m.name : ccGpuT('Ancien membre', 'Former member'); });
      return list.length ? list.join(', ') : ccGpuT('personne', 'no one');
    };

    function html() {
      const title = ccGpuT('GPU et modèles', 'GPU and models');
      if (status === 'idle') return sec(title, line(ccGpuT('Lecture du GPU et des modèles…', 'Reading GPU and models…')));
      if (status === 'error' || !data || !data.offer || !data.policy) return sec(title, line(sayGpu(error || 'unavailable')));
      const d = data, o = d.offer, p = d.policy, parts = [];
      const rows = [];
      const from = o.from_cents_per_hour !== null && o.from_cents_per_hour !== undefined ? ' · ' + ccGpuT('à partir de ', 'from ') + money(o.from_cents_per_hour) + '/h' : '';
      rows.push(it('credit-card', ccGpuT('Crédits', 'Credits'), money(o.credit_cents) + from, o.low_credit ? bdg(ccGpuT('Solde bas', 'Low balance'), 'orange') : ''));
      rows.push(it('clock', ccGpuT('Aujourd’hui (toi)', 'Today (you)'), dur(o.day.seconds) + ' / ' + dur(o.day.max_seconds), o.day.alert ? bdg(ccGpuT('Proche de la limite', 'Near limit'), 'orange') : ''));
      rows.push(it('cpu', ccGpuT('Ce mois (espace)', 'This month (workspace)'), money(o.month.cents) + ' · ' + dur(o.month.seconds), ''));
      if (!o.enabled) rows.push(it('server', ccGpuT('GPU Kybernos', 'Kybernos GPU'), ccGpuT('Désactivé par le serveur.', 'Turned off by the server.'), bdg(ccGpuT('Désactivé', 'Off'), 'gray')));
      else {
        const allowed = o.may_use && o.kybernos_allowed;
        rows.push(it('server', ccGpuT('GPU Kybernos', 'Kybernos GPU'), ccGpuT('Payé par les crédits de l’espace.', 'Paid by the workspace’s credits.'), bdg(allowed ? ccGpuT('Autorisé', 'Allowed') : ccGpuT('Non autorisé', 'Not allowed'), allowed ? 'green' : 'orange')));
      }
      if (o.start_blocked) rows.push(it('triangle-alert', ccGpuT('Démarrage bloqué', 'Start blocked'), ccGpuT('Le solde est trop bas pour lancer une tâche GPU.', 'The balance is too low to start a GPU task.'), ''));
      if (!o.may_use) rows.push(it('lock', ccGpuT('Règles de l’équipe', 'Team rules'), ccGpuT('Elles ne te permettent pas d’utiliser le GPU.', 'They do not allow you to use the GPU.'), ''));
      for (const g of d.live && Array.isArray(d.live.gpus) ? d.live.gpus : []) {
        if (!g.running && !g.waiting && !g.awake) continue;
        const inst = o.instances.find(i => i.id === g.target);
        const target = g.target === 'kybernos' ? ccGpuT('GPU Kybernos', 'Kybernos GPU') : inst ? inst.name : ccGpuT('Instance GPU', 'GPU instance');
        rows.push(it('gauge', target, `${g.running} ${ccGpuT('en cours', 'running')} · ${g.waiting} ${ccGpuT('en attente', 'waiting')}${g.my_place !== null ? ' · ' + ccGpuT('ta place : ', 'your place: ') + g.my_place : ''}`, bdg(g.awake ? ccGpuT('Éveillé', 'Awake') : ccGpuT('En veille', 'Asleep'), g.awake ? 'green' : 'gray')));
      }
      parts.push(sec(ccGpuT('GPU et crédits', 'GPU and credits'), rows));

      const allowedModel = m => o.allowed_models.length === 0 || o.allowed_models.includes(m.id);
      const modelRow = m => {
        const bits = [m.id, capWord(m.capability), `${m.vram_gb} ${ccGpuT('Go', 'GB')}`, m.from_cents_per_hour !== null && m.from_cents_per_hour !== undefined ? money(m.from_cents_per_hour) + '/h' : '—'];
        if (m.context) bits.push(`${m.context} ctx`);
        const end = !allowedModel(m) ? bdg(ccGpuT('Non autorisé', 'Not allowed'), 'orange') : m.available ? bdg(ccGpuT('Disponible', 'Available'), 'green') : bdg(m.not_served ? ccGpuT('Pas encore servi', 'Not served yet') : ccGpuT('Indisponible', 'Unavailable'), 'gray');
        return it('cpu', m.name, bits.join(' · '), end);
      };
      parts.push(sec(ccGpuT('Modèles disponibles', 'Available models'), listBlock('models', o.models, 8, m => [m.id, m.name, m.capability].join(' '), modelRow, ccGpuT('Aucun modèle dans cette offre.', 'No model in this offer.')), o.models.length ? bdg(String(o.models.length), 'gray') : ''));

      const instanceRow = i => {
        const bits = [providerWord(i.provider), stateWord(i.state), shareWord(i), capText(i.capacity), idleText(i.idle_seconds)];
        if (i.models.length) bits.push(ccGpuT(`${i.models.length} modèle(s)`, `${i.models.length} model(s)`));
        if (i.month_cap_cents !== null && i.month_cap_cents !== undefined) bits.push((typeof i.month_spent_cents === 'number' ? money(i.month_spent_cents) + ' / ' : '') + money(i.month_cap_cents) + ' ' + ccGpuT('par mois', 'a month'));
        const end = (d.can_manage ? btnS('ccGpuInstance:' + enc(i.id), ccGpuT('Gérer', 'Manage'), 'soft') : '') + bdg(i.state === 'active' ? stateWord('active') : stateWord('paused'), i.state === 'active' ? 'green' : 'gray');
        return it('server', i.name, bits.join(' · '), end);
      };
      parts.push(sec(ccGpuT('Instances GPU', 'GPU instances'), listBlock('instances', o.instances, 6, i => [i.name, i.provider, i.state, i.card || '', ...i.models].join(' '), instanceRow, ccGpuT('Aucune instance GPU visible. En ajouter se fait dans le portail.', 'No GPU instance visible. Adding one is done in the portal.')), o.instances.length ? bdg(String(o.instances.length), 'gray') : ''));

      const modelName = id => (o.models.find(m => m.id === id) || {}).name || id;
      const whoText = p.members === 'listed' ? memberWord('listed') + ' · ' + namesOf(p.listed.map(x => x.user_id), d.members) : memberWord(p.members);
      const limits = [
        p.max_vram_gb !== null && p.max_vram_gb !== undefined ? ccGpuT(`${p.max_vram_gb} Go de VRAM au plus`, `Up to ${p.max_vram_gb} GB VRAM`) : ccGpuT('VRAM sans limite', 'No VRAM limit'),
        p.member_day_seconds !== null && p.member_day_seconds !== undefined ? ccGpuT(`${dur(p.member_day_seconds)} par membre et par jour`, `${dur(p.member_day_seconds)} per member a day`) : ccGpuT('Plafond du jour : plateforme', 'Day limit: platform'),
        p.max_concurrent !== null && p.max_concurrent !== undefined ? ccGpuT(`${p.max_concurrent} à la fois`, `${p.max_concurrent} at once`) : ccGpuT(`À la fois : plafond de la plateforme (${p.platform_max_concurrent})`, `At once: platform ceiling (${p.platform_max_concurrent})`),
      ];
      const policyRows = [
        it('lock', ccGpuT('Qui peut utiliser', 'Who may use'), whoText, ''),
        it('server', ccGpuT('GPU Kybernos', 'Kybernos GPU'), p.kybernos ? ccGpuT('Autorisé', 'Allowed') : ccGpuT('Non autorisé', 'Not allowed'), bdg(p.kybernos ? ccGpuT('Oui', 'Yes') : ccGpuT('Non', 'No'), p.kybernos ? 'green' : 'gray')),
        it('cpu', ccGpuT('Modèles autorisés', 'Allowed models'), p.models.length ? ccGpuT(`${p.models.length} modèle(s) choisi(s)`, `${p.models.length} selected model(s)`) : ccGpuT('Tous les modèles', 'All models'), ''),
        it('clock', ccGpuT('Limites', 'Limits'), limits.join(' · '), ''),
      ];
      parts.push(sec(ccGpuT('Règles GPU de l’équipe', 'Team GPU rules'), p.personal ? line(ccGpuT('Espace personnel : pas de règles d’équipe.', 'Personal workspace: no team rules.')) : policyRows, !p.personal && d.can_manage_policy ? btnS('ccGpuPolicy', ccGpuT('Modifier', 'Edit'), 'soft') : ''));

      const historyRows = (d.history && Array.isArray(d.history.jobs) ? d.history.jobs : []).map(j => {
        const cost = j.cost_cents !== null && j.cost_cents !== undefined ? money(j.cost_cents) : j.cost_usd !== null && j.cost_usd !== undefined ? '$' + j.cost_usd.toFixed(2) : ccGpuT('coût en attente', 'cost pending');
        return it('clock', modelName(j.model), [when(j.created_at), dur(j.seconds), cost].join(' · '), bdg(statusWord(j.status), statusTone(j.status)));
      });
      parts.push(sec(ccGpuT('Mes dernières exécutions GPU', 'My latest GPU runs'), historyRows.length ? historyRows : `<p class="hint">${h(ccGpuT('Aucune exécution GPU à toi dans cet espace.', 'No GPU run of yours in this workspace.'))}</p>`));
      return parts.join('');
    }

    /* ---------- native preview/confirm dialogs for policy and existing instance controls ---------- */
    const clearPreview = s => { s.preview = null; s.body = null; s.err = ''; };
    const fieldLabel = (s, key, label, min, max) => `<label class="fd"><span>${h(label)}</span><input class="in" type="number" step="1" min="${min}" max="${max}" data-gfield="${key}" value="${h(s.form[key] || '')}" autocomplete="off"></label>`;
    const dialogFooter = (s, checkLabel) => {
      const cancel = btnS('close', ccGpuT('Annuler', 'Cancel'), 'soft');
      if (s.preview) return cancel + (s.busy ? `<button class="bt dark" disabled>${h(ccGpuT('Envoi…', 'Sending…'))}</button>` : btnS('ccGpuConfirm', ccGpuT('Confirmer', 'Confirm'), 'dark'));
      return cancel + (s.busy ? `<button class="bt dark" disabled>${h(ccGpuT('Vérification…', 'Checking…'))}</button>` : btnS('ccGpuPreview', checkLabel || ccGpuT('Vérifier', 'Review'), 'dark'));
    };
    const errorLine = s => s.err ? `<p class="merr" role="alert">${h(s.err)}</p>` : '';
    const memberLine = s => m => {
      const on = s.kind === 'policy' && s.listedSel.has(m.user_id), role = roleWord(m.role);
      return `<button type="button" class="mkc" role="checkbox" aria-checked="${on}" data-a="${h('ccGpuMember:' + m.i)}"><i class="mkd"></i><i class="mic">${ic('user', 18)}</i><span><b>${h(m.name)}</b>${role ? `<small>${h(role)}</small>` : ''}</span></button>`;
    };
    const modelLine = s => m => {
      const on = s.modelsSel.has(m.id);
      return `<button type="button" class="mkc" role="checkbox" aria-checked="${on}" data-a="${h('ccGpuModel:' + m.i)}"><i class="mkd"></i><i class="mic">${ic('cpu', 18)}</i><span><b>${h(m.name)}</b><small>${h(m.id + (m.available ? '' : ' · ' + ccGpuT('indisponible', 'unavailable')))}</small></span></button>`;
    };
    const policySummary = (s, side) => {
      const who = memberWord(side.members) + (side.members === 'listed' ? ' · ' + namesOf(side.listed.map(m => m.user_id), s.members) : '');
      const models = side.models.length ? side.models.map(id => (s.modelChoices.find(m => m.id === id) || {}).name || id).join(', ') : ccGpuT('tous les modèles', 'all models');
      const vram = side.max_vram_gb !== null && side.max_vram_gb !== undefined ? ccGpuT(`VRAM max ${side.max_vram_gb} Go`, `max VRAM ${side.max_vram_gb} GB`) : ccGpuT('VRAM sans limite', 'no VRAM limit');
      const day = side.member_day_seconds !== null && side.member_day_seconds !== undefined ? ccGpuT(`jour ${dur(side.member_day_seconds)}`, `day ${dur(side.member_day_seconds)}`) : ccGpuT('jour : plafond de la plateforme', 'day: platform limit');
      const conc = side.max_concurrent !== null && side.max_concurrent !== undefined ? ccGpuT(`à la fois ${side.max_concurrent}`, `at once ${side.max_concurrent}`) : ccGpuT('à la fois : plafond de la plateforme', 'at once: platform ceiling');
      return [who, side.kybernos ? ccGpuT('GPU Kybernos autorisé', 'Kybernos GPU allowed') : ccGpuT('GPU Kybernos non autorisé', 'Kybernos GPU not allowed'), ccGpuT('modèles : ', 'models: ') + models, vram, day, conc].join(' · ');
    };
    const instanceSummary = (s, side) => {
      const bits = [stateWord(side.state), shareWord(side), capText(side.capacity), idleText(side.idle_seconds)];
      if (s.instance.provider === 'kybernos') bits.push(side.month_cap_cents !== null && side.month_cap_cents !== undefined ? ccGpuT(`plafond ${money(side.month_cap_cents)} par mois`, `cap ${money(side.month_cap_cents)} a month`) : ccGpuT('sans plafond mensuel', 'no monthly cap'));
      return bits.join(' · ');
    };
    const validPolicySide = side => !!side && typeof side === 'object' && MEMBERS.includes(side.members) && typeof side.kybernos === 'boolean' && Array.isArray(side.models) && Array.isArray(side.listed) && side.models.every(m => typeof m === 'string') && side.listed.every(m => m && typeof m === 'object' && typeof m.user_id === 'string');
    const validInstanceSide = (s, side) => !!side && typeof side === 'object' && side.id === s.instance.id && ['active', 'paused'].includes(side.state) && typeof side.shared === 'boolean' && (side.capacity === null || Number.isInteger(side.capacity)) && (side.idle_seconds === null || IDLE.includes(side.idle_seconds)) && (side.members === null || Array.isArray(side.members));
    const draftPolicySide = s => {
      const vram = integer(s.form.max_vram_gb, 1, 1024), day = integer(s.form.member_day_seconds, 0, 86400), conc = integer(s.form.max_concurrent, 1, 1000);
      return {
        members: s.membersMode, kybernos: s.kybernos,
        models: s.modelChoices.filter(m => s.modelsSel.has(m.id)).map(m => m.id),
        listed: s.membersMode === 'listed' ? s.members.filter(m => s.listedSel.has(m.user_id)).map(m => ({ user_id: m.user_id, day_seconds: s.listedMap.has(m.user_id) ? s.listedMap.get(m.user_id) : null })) : [],
        max_vram_gb: vram.ok ? vram.value : null, member_day_seconds: day.ok ? day.value : null, max_concurrent: conc.ok ? conc.value : null,
      };
    };
    const draftInstanceSide = s => {
      const i = s.instance, cap = integer(s.form.capacity, 1, 1000), idle = s.form.idle_seconds === '' ? null : Number(s.form.idle_seconds);
      let capCents = i.month_cap_cents;
      if (i.provider === 'kybernos') {
        const raw = String(s.form.month_cap_dollars ?? '').trim();
        if (raw === '') capCents = null;
        else if (/^\d+(\.\d{1,2})?$/.test(raw)) capCents = Math.round(Number(raw) * 100);
      }
      return { ...i, state: s.form.state, shared: s.form.shared, capacity: cap.ok ? cap.value : i.capacity, idle_seconds: idle === null || IDLE.includes(idle) ? idle : i.idle_seconds, month_cap_cents: capCents };
    };
    const renderDialog = () => {
      const s = cur;
      if (!s) return;
      if (s.kind === 'policy') {
        let body = `<div class="mkt">${MEMBERS.map(o => btnS('ccGpuPick:members:' + o, memberWord(o), s.membersMode === o ? 'dark' : 'soft')).join('')}</div>`;
        if (s.membersMode === 'listed') body += `<p class="hint"><b>${h(ccGpuT('Membres', 'Members'))} · ${s.listedSel.size}</b></p>` + long('ccgpu-members', s.members, memberLine(s), ccGpuT('Aucun membre dans cette équipe.', 'No member in this team.'), 5);
        body += `<p class="hint"><b>${h(ccGpuT('GPU Kybernos', 'Kybernos GPU'))}</b></p><div class="mkt">${btnS('ccGpuPick:kybernos:true', ccGpuT('Autorisé', 'Allowed'), s.kybernos ? 'dark' : 'soft')}${btnS('ccGpuPick:kybernos:false', ccGpuT('Non autorisé', 'Not allowed'), !s.kybernos ? 'dark' : 'soft')}</div>`;
        body += `<p class="hint"><b>${h(ccGpuT('Modèles autorisés', 'Allowed models'))} · ${s.modelsSel.size}</b> — ${h(ccGpuT('aucun coché = tous', 'none checked = all'))}</p>` + long('ccgpu-models', s.modelChoices, modelLine(s), ccGpuT('Aucun modèle.', 'No model.'), 5);
        body += `<div class="mks">${fieldLabel(s, 'max_vram_gb', ccGpuT('VRAM max en Go (vide = toute)', 'Max VRAM in GB (empty = any)'), 1, 1024)}${fieldLabel(s, 'member_day_seconds', ccGpuT('Secondes GPU par membre et par jour (vide = plateforme)', 'GPU seconds per member a day (empty = platform)'), 0, 86400)}${fieldLabel(s, 'max_concurrent', ccGpuT('Tâches à la fois (vide = plafond de la plateforme)', 'Tasks at once (empty = platform ceiling)'), 1, 1000)}</div>`;
        if (s.preview) body += `<p class="hint"><b>${h(ccGpuT('Avant', 'Before'))} :</b> ${h(policySummary(s, s.preview.before))}</p><p class="hint"><b>${h(ccGpuT('Après confirmation', 'After confirming'))} :</b> ${h(policySummary(s, s.preview.after))}</p>`;
        else body += `<p class="hint"><b>${h(ccGpuT('Actuel', 'Current'))} :</b> ${h(policySummary(s, draftPolicySide(s)))}</p>`;
        dlg(h(ccGpuT('Règles GPU de l’équipe', 'Team GPU rules')), body + errorLine(s), dialogFooter(s), 'sm');
      } else {
        const i = s.instance;
        let body = `<p class="hint"><b>${h(ccGpuT('État', 'State'))}</b></p><div class="mkt">${['active', 'paused'].map(o => btnS('ccGpuPick:state:' + o, stateWord(o), s.form.state === o ? 'dark' : 'soft')).join('')}</div>`;
        body += `<p class="hint"><b>${h(ccGpuT('Qui peut l’utiliser', 'Who may use it'))}</b></p><div class="mkt">${btnS('ccGpuPick:shared:true', ccGpuT('Partagée avec les membres', 'Shared with members'), s.form.shared ? 'dark' : 'soft')}${btnS('ccGpuPick:shared:false', ccGpuT('Administrateurs seulement', 'Administrators only'), !s.form.shared ? 'dark' : 'soft')}</div>`;
        body += `<p class="hint"><b>${h(ccGpuT('Veille après', 'Sleep after'))}</b></p><div class="mkt">${['null', ...IDLE.map(String)].map(o => btnS('ccGpuPick:idle:' + o, o === 'null' ? ccGpuT('Par défaut', 'Default') : `${Number(o) / 60} min`, String(s.form.idle_seconds) === (o === 'null' ? '' : o) ? 'dark' : 'soft')).join('')}</div>`;
        body += `<div class="mks">${fieldLabel(s, 'capacity', ccGpuT('Capacité (vide = illimitée)', 'Capacity (empty = unlimited)'), 1, 1000)}${i.provider === 'kybernos' ? fieldLabel(s, 'month_cap_dollars', ccGpuT('Plafond mensuel en $ (vide = aucun)', 'Monthly cap in $ (empty = none)'), 1, 1000000) : `<p class="hint">${h(ccGpuT('Plafond mensuel : réservé au GPU Kybernos.', 'Monthly cap: for the Kybernos GPU only.'))}</p>`}</div>`;
        if (typeof i.month_spent_cents === 'number' && i.provider === 'kybernos') body += `<p class="hint">${h(ccGpuT('Dépensé ce mois : ', 'Spent this month: ') + money(i.month_spent_cents))}</p>`;
        if (s.preview) body += `<p class="hint"><b>${h(ccGpuT('Avant', 'Before'))} :</b> ${h(instanceSummary(s, s.preview.before))}</p><p class="hint"><b>${h(ccGpuT('Après confirmation', 'After confirming'))} :</b> ${h(instanceSummary(s, s.preview.after))}</p>`;
        else body += `<p class="hint"><b>${h(ccGpuT('Actuel', 'Current'))} :</b> ${h(instanceSummary(s, draftInstanceSide(s)))}</p>`;
        dlg(h(ccGpuT('Contrôles du GPU', 'GPU controls') + ' · ' + i.name), body + errorLine(s), dialogFooter(s), 'sm');
      }
    };
    const openDialog = (st) => {
      const render = () => renderDialog();
      cur = st;
      for (const key of ['ccgpu-members', 'ccgpu-models']) { if (MK.filt) MK.filt[key] = ''; if (MK.pg) MK.pg[key] = 0; }
      MK.dlg = render;
      try {
        const el = $('#dlg');
        if (el && typeof el.addEventListener === 'function') el.addEventListener('close', () => { if (cur === st) { cur = null; if (MK.dlg === render) MK.dlg = null; } }, { once: true });
      } catch { /* outside a page */ }
      render();
    };
    const ensureData = () => data && data.offer && data.policy ? data : null;
    const openPolicy = () => {
      const d = ensureData();
      if (!d || !d.can_manage_policy) return;
      const p = d.policy, by = new Map(), members = [];
      for (const m of d.members || []) {
        if (!m || typeof m.user_id !== 'string' || by.has(m.user_id)) continue;
        by.set(m.user_id, m);
        const o = { name: m.name || ccGpuT('Sans nom', 'Unnamed'), role: m.role };
        Object.defineProperty(o, 'user_id', { value: m.user_id }); Object.defineProperty(o, 'i', { value: members.length });
        members.push(o);
      }
      const listedMap = new Map((p.listed || []).map(x => [x.user_id, x.day_seconds ?? null]));
      for (const id of listedMap.keys()) if (!by.has(id)) {
        by.set(id, { user_id: id, name: ccGpuT('Ancien membre', 'Former member') });
        const o = { name: ccGpuT('Ancien membre', 'Former member'), role: '' };
        Object.defineProperty(o, 'user_id', { value: id }); Object.defineProperty(o, 'i', { value: members.length });
        members.push(o);
      }
      const choices = [];
      for (const m of d.offer.models) { const o = { id: m.id, name: m.name, available: m.available, capability: m.capability }; Object.defineProperty(o, 'i', { value: choices.length }); choices.push(o); }
      for (const id of p.models || []) if (!choices.some(m => m.id === id)) { const o = { id, name: id, available: false, capability: '' }; Object.defineProperty(o, 'i', { value: choices.length }); choices.push(o); }
      openDialog({
        kind: 'policy', data: d, members, modelChoices: choices, membersMode: p.members, kybernos: p.kybernos,
        listedSel: new Set(listedMap.keys()), listedMap, modelsSel: new Set(p.models || []),
        form: { max_vram_gb: p.max_vram_gb !== null && p.max_vram_gb !== undefined ? String(p.max_vram_gb) : '', member_day_seconds: p.member_day_seconds !== null && p.member_day_seconds !== undefined ? String(p.member_day_seconds) : '', max_concurrent: p.max_concurrent !== null && p.max_concurrent !== undefined ? String(p.max_concurrent) : '' },
        busy: false, preview: null, body: null, err: '',
      });
    };
    const openInstance = id => {
      const d = ensureData();
      if (!d || !d.can_manage) return;
      const i = d.offer.instances.find(x => x.id === id);
      if (!i) return;
      openDialog({
        kind: 'instance', data: d, instance: i,
        form: { state: i.state, shared: i.shared, capacity: i.capacity !== null ? String(i.capacity) : '', idle_seconds: i.idle_seconds !== null ? String(i.idle_seconds) : '', month_cap_dollars: i.month_cap_cents !== null ? String(i.month_cap_cents / 100) : '' },
        busy: false, preview: null, body: null, err: '',
      });
    };
    const integer = (raw, min, max) => {
      const t = String(raw ?? '').trim();
      if (t === '') return { ok: true, value: null };
      if (!/^\d+$/.test(t)) return { ok: false };
      const n = Number(t);
      return Number.isSafeInteger(n) && n >= min && n <= max ? { ok: true, value: n } : { ok: false };
    };
    const buildPolicyBody = s => {
      const vram = integer(s.form.max_vram_gb, 1, 1024), day = integer(s.form.member_day_seconds, 0, 86400), conc = integer(s.form.max_concurrent, 1, 1000);
      if (!vram.ok || !day.ok || !conc.ok) return null;
      const models = s.modelChoices.filter(m => s.modelsSel.has(m.id)).map(m => m.id);
      const policy = { members: s.membersMode, kybernos: s.kybernos, models, max_vram_gb: vram.value, member_day_seconds: day.value, max_concurrent: conc.value };
      if (s.membersMode === 'listed') policy.listed = s.members.filter(m => s.listedSel.has(m.user_id)).map(m => ({ user_id: m.user_id, day_seconds: s.listedMap.has(m.user_id) ? s.listedMap.get(m.user_id) : null }));
      return { policy };
    };
    const buildInstanceBody = s => {
      const i = s.instance, cap = integer(s.form.capacity, 1, 1000);
      if (!cap.ok) return null;
      const idle = s.form.idle_seconds === '' ? null : Number(s.form.idle_seconds);
      if (idle !== null && !IDLE.includes(idle)) return null;
      let capCents = i.month_cap_cents;
      if (i.provider === 'kybernos') {
        const raw = String(s.form.month_cap_dollars ?? '').trim();
        if (raw === '') capCents = null;
        else {
          if (!/^\d+(\.\d{1,2})?$/.test(raw)) return { invalid: 'gpu_month_cap_invalid' };
          capCents = Math.round(Number(raw) * 100);
          if (!Number.isSafeInteger(capCents) || capCents < 100 || capCents > 100000000) return { invalid: 'gpu_month_cap_invalid' };
        }
      }
      const patch = {};
      if (s.form.state !== i.state) patch.state = s.form.state;
      if (s.form.shared !== i.shared) patch.shared = s.form.shared;
      if (cap.value !== i.capacity) patch.capacity = cap.value;
      if (idle !== i.idle_seconds) patch.idle_seconds = idle;
      if (i.provider === 'kybernos' && capCents !== i.month_cap_cents) patch.month_cap_cents = capCents;
      if (Object.keys(patch).length === 0) return { empty: true };
      return { instance: { id: i.id, ...patch } };
    };
    const runPreview = async (s, body, valid) => {
      s.busy = true; s.preview = null; s.body = null; s.err = ''; s.body = body; renderDialog();
      const res = await request('/kybernos-cloud/fleet/gpu/set', { method: 'POST', body: JSON.stringify({ ...body, confirm: false }) }, null);
      if (cur !== s) return;
      s.busy = false;
      const j = res.body;
      if (!res.ok || !j || typeof j !== 'object' || j.ok !== true) { s.body = null; s.err = sayGpu(codeOf(res)); renderDialog(); return; }
      if (!valid(j)) { s.body = null; s.err = sayGpu('unavailable'); renderDialog(); return; }
      s.preview = j; s.err = ''; renderDialog();
    };

    A.ccGpuPage = arg => {
      const s = String(arg || ''), k = s.indexOf('|'), key = s.slice(0, k), target = parseInt(s.slice(k + 1), 10);
      if (!['models', 'instances'].includes(key) || !Number.isFinite(target)) return;
      pages[key] = Math.max(0, target); repaint(); restoreFocus(`[data-a="${CSS.escape('ccGpuPage:' + key + '|' + target)}"]`, null);
    };
    A.ccGpuPolicy = () => openPolicy();
    A.ccGpuInstance = arg => { try { openInstance(decodeURIComponent(String(arg || ''))); } catch { /* bad id */ } };
    A.ccGpuPick = arg => {
      const s = cur; if (!s || s.busy) return;
      const raw = String(arg || ''), k = raw.indexOf(':'), field = raw.slice(0, k), val = raw.slice(k + 1);
      if (s.kind === 'policy') {
        if (field === 'members' && MEMBERS.includes(val)) s.membersMode = val;
        else if (field === 'kybernos' && (val === 'true' || val === 'false')) s.kybernos = val === 'true';
        else return;
      } else {
        if (field === 'state' && ['active', 'paused'].includes(val)) s.form.state = val;
        else if (field === 'shared' && (val === 'true' || val === 'false')) s.form.shared = val === 'true';
        else if (field === 'idle' && (val === 'null' || IDLE.includes(Number(val)))) s.form.idle_seconds = val === 'null' ? '' : val;
        else return;
      }
      clearPreview(s); renderDialog();
    };
    A.ccGpuMember = arg => {
      const s = cur; if (!s || s.busy || s.kind !== 'policy' || s.membersMode !== 'listed') return;
      const m = s.members.find(x => String(x.i) === String(arg)); if (!m) return;
      if (s.listedSel.has(m.user_id)) s.listedSel.delete(m.user_id); else s.listedSel.add(m.user_id);
      clearPreview(s); renderDialog();
    };
    A.ccGpuModel = arg => {
      const s = cur; if (!s || s.busy || s.kind !== 'policy') return;
      const m = s.modelChoices.find(x => String(x.i) === String(arg)); if (!m) return;
      if (s.modelsSel.has(m.id)) s.modelsSel.delete(m.id); else s.modelsSel.add(m.id);
      clearPreview(s); renderDialog();
    };
    A.ccGpuPreview = async () => {
      const s = cur; if (!s || s.busy) return;
      if (s.kind === 'policy') {
        const body = buildPolicyBody(s);
        if (!body) { s.err = sayGpu('invalid_request'); s.preview = null; s.body = null; renderDialog(); return; }
        await runPreview(s, body, j => typeof j.ticket === 'string' && j.ticket !== '' && j.kind === 'policy' && validPolicySide(j.after) && (j.before === undefined || validPolicySide(j.before)));
      } else {
        const body = buildInstanceBody(s);
        if (!body || body.invalid || body.empty) { s.err = body && body.empty ? ccGpuT('Aucun changement.', 'No change.') : sayGpu(body && body.invalid ? body.invalid : 'invalid_request'); s.preview = null; s.body = null; renderDialog(); return; }
        await runPreview(s, body, j => typeof j.ticket === 'string' && j.ticket !== '' && j.kind === 'instance' && validInstanceSide(s, j.after) && (j.before === undefined || validInstanceSide(s, j.before)));
      }
    };
    A.ccGpuConfirm = async () => {
      const s = cur; if (!s || s.busy || !s.preview || !s.body) return;
      s.busy = true; s.err = ''; renderDialog();
      const res = await request('/kybernos-cloud/fleet/gpu/set', { method: 'POST', body: JSON.stringify({ ...s.body, confirm: true, ticket: s.preview.ticket }) }, null);
      if (cur !== s) return;
      s.busy = false;
      const j = res.body;
      if (res.ok && j && typeof j === 'object' && j.ok === true && j.accepted === true) {
        s.preview = null; s.body = null;
        if (typeof toast === 'function') toast(ccGpuT('Enregistré', 'Saved'));
        try { if (typeof A.close === 'function') A.close(); } catch { /* already closed */ }
        try { if (typeof reload === 'function') await reload(); } catch { /* saved */ }
        await load(); repaint();
        return;
      }
      const code = j && typeof j.error === 'string' ? j.error : res.status === 0 ? 'unavailable' : res.ok && j && j.ok === true ? 'uncertain' : 'refused';
      s.preview = null; s.body = null; s.err = sayGpu(code);
      if (code === 'stale' || code === 'uncertain') { await load(); repaint(); }
      if (cur === s) renderDialog();
    };

    const api = {
      load, html, query(key, value, pos) {
        if (!['models', 'instances'].includes(key)) return;
        search[key] = String(value || '').slice(0, 60); pages[key] = 0; repaint();
        restoreFocus(`[data-gq="${key}"]`, pos);
      },
      field(key, value) {
        if (!cur || cur.busy) return;
        if (!['max_vram_gb', 'member_day_seconds', 'max_concurrent', 'capacity', 'month_cap_dollars'].includes(key)) return;
        cur.form[key] = String(value || '');
      },
    };
    active = api;
    return { load, html };
  };
})();
