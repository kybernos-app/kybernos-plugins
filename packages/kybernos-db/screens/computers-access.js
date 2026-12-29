/* Access dialogs for Cloud & Computers. Classic script after kit.js: no tables, no storage, no account data beyond the names the host shares. */
(function () {
  'use strict';
  const ccAccessT = (fr, en) => fe(fr, en);
  const ACC = ['me', 'some', 'admins', 'all'], WHO = ['admins', 'any', 'chosen'];
  const enc = encodeURIComponent, KEY = 'ccacc-members';
  const accWord = o => o === 'me' ? ccAccessT('Moi seul', 'Only me') : o === 'some' ? ccAccessT('Membres choisis', 'Selected members') : o === 'admins' ? ccAccessT('Propriétaires et administrateurs', 'Owners and administrators') : ccAccessT('Tous les membres', 'Everyone');
  const whoWord = o => o === 'admins' ? ccAccessT('Propriétaires et administrateurs', 'Owners and administrators') : o === 'any' ? ccAccessT('Tous les membres', 'Everyone') : ccAccessT('Membres choisis', 'Selected members');
  const roleWord = r => r === 'owner' ? ccAccessT('Propriétaire', 'Owner') : r === 'admin' ? ccAccessT('Administrateur', 'Administrator') : r === 'member' ? ccAccessT('Membre', 'Member') : '';
  const say = code => ({
    not_connected: ccAccessT('Tu n’es pas connecté à Kybernos Cloud.', 'You are not signed in to Kybernos Cloud.'),
    forbidden: ccAccessT('Tu ne peux pas modifier cet accès.', 'You cannot change this access.'),
    invalid_request: ccAccessT('La demande est incomplète.', 'The request is incomplete.'),
    invalid_members: ccAccessT('Choisis au moins un membre qui peut ouvrir cet ordinateur.', 'Choose at least one member who can open this computer.'),
    not_a_member: ccAccessT('Cette personne ne fait plus partie de l’équipe. Actualise la liste.', 'This person is no longer a member of the team. Refresh the list.'),
    too_many_members: ccAccessT('Trop de membres à la fois.', 'Too many members at once.'),
    rate_limited: ccAccessT('Trop de demandes d’affilée. Réessaie dans une minute.', 'Too many requests in a row. Try again in a minute.'),
    refused: ccAccessT('Le serveur a refusé la demande.', 'The server refused the request.'),
    unavailable: ccAccessT('Le serveur ne répond pas.', 'The server does not answer.'),
    busy: ccAccessT('Une autre demande est en cours. Patiente un instant.', 'Another request is in progress. Wait a moment.'),
    stale: ccAccessT('La demande a changé. Vérifie à nouveau le résumé avant de confirmer.', 'The request changed. Review the summary again before confirming.'),
    uncertain: ccAccessT('L’enregistrement n’est pas confirmé. Vérifie le résumé avant de recommencer.', 'The save is not confirmed. Check the summary before trying again.'),
  }[code] || ccAccessT('La demande n’a pas abouti.', 'The request did not go through.'));
  const codeOf = res => res.body && typeof res.body.error === 'string' ? res.body.error : res.status === 0 ? 'unavailable' : 'refused';
  async function call(url, options) {
    try {
      const r = await fetch(url, { cache: 'no-store', credentials: 'same-origin', ...options, headers: { accept: 'application/json', ...(options && options.body ? { 'content-type': 'application/json' } : {}) } });
      let j = null; try { j = await r.json(); } catch { j = null; }
      return { ok: r.ok, status: r.status, body: j };
    } catch { return { ok: false, status: 0, body: null }; }
  }
  window.ccAccess = ({ reload } = {}) => {
    let cur = null;
    const nameOf = m => m.former ? ccAccessT('Ancien membre', 'Former member') : m.name || ccAccessT('Sans nom', 'Unnamed');
    const namesOf = (members, ids) => {
      const by = new Map((members || []).map(m => [m.user_id, m])), list = (Array.isArray(ids) ? ids : []).map(id => { const m = by.get(id); return m ? nameOf(m) : ccAccessT('Ancien membre', 'Former member'); });
      return list.length ? list.join(', ') : ccAccessT('personne', 'no one');
    };
    const sideOf = s => s.id ? { access: s.access, access_members: s.access === 'some' ? [...s.sel] : [] } : { who_creates: s.who, creators: [...s.sel] };
    const sideText = (s, side) => s.id ? ACC.includes(side && side.access) ? accWord(side.access) + (side.access === 'some' ? ' · ' + namesOf(s.members, side.access_members) : '') : ''
      : WHO.includes(side && side.who_creates) ? whoWord(side.who_creates) + (side.who_creates === 'chosen' ? ' · ' + namesOf(s.members, side.creators) : '') : '';
    const currentText = s => s.id && s.access === 'some' && !s.listKnown ? accWord('some') + ' · ' + ccAccessT('destinataires non communiqués', 'recipients not shared') : sideText(s, sideOf(s));
    const validSide = (s, side) => !!side && typeof side === 'object' && (s.id ? ACC.includes(side.access) && (side.access !== 'some' || Array.isArray(side.access_members))
      : WHO.includes(side.who_creates) && (side.who_creates !== 'chosen' || Array.isArray(side.creators)));
    const validPreview = (s, j) => {
      if (!j || typeof j.ticket !== 'string' || !j.ticket) return false;
      if (s.id) return j.kind === 'computer' && ACC.includes(j.after && j.after.access) && Array.isArray(j.after.access_members) && (j.before === undefined || validSide(s, j.before));
      return j.kind === 'policy' && WHO.includes(j.after && j.after.who_creates) && Array.isArray(j.after.creators) && (j.before === undefined || validSide(s, j.before));
    };
    const parseData = (sid, j) => {
      if (!j || typeof j !== 'object' || !Array.isArray(j.members)) return null;
      const members = [], seen = new Set();
      const add = (i, user_id, name, role, former) => { const o = { name, role }; for (const [k, v] of [['i', i], ['user_id', user_id], ['former', former]]) Object.defineProperty(o, k, { value: v, enumerable: false }); return o; };
      for (const m of j.members) {
        if (!m || typeof m !== 'object' || typeof m.user_id !== 'string' || !m.user_id || seen.has(m.user_id)) continue;
        seen.add(m.user_id); members.push(add(members.length, m.user_id, typeof m.name === 'string' ? m.name : '', typeof m.role === 'string' ? m.role : '', false));
      }
      const withFormer = sel => { const list = members.slice(); for (const id of sel) if (!list.some(m => m.user_id === id)) list.push(add(list.length, id, '', '', true)); return list; };
      if (sid) {
        const c = j.computer, can = !!c && typeof c === 'object' && c.can_manage === true;
        if (!c || typeof c !== 'object' || !ACC.includes(c.access)) return null;
        const list = Array.isArray(c.access_members) ? c.access_members.filter(x => typeof x === 'string') : null;
        if (can && list === null) return null;
        const sel = new Set(list || []);
        return { members: withFormer(sel), sel, can, access: c.access, who: '', listKnown: list !== null, name: typeof c.name === 'string' ? c.name : '' };
      }
      const p = j.policy;
      if (!p || typeof p !== 'object' || !WHO.includes(p.who_creates) || !Array.isArray(p.creators)) return null;
      const sel = new Set(p.creators.filter(x => typeof x === 'string'));
      return { members: withFormer(sel), sel, can: j.can_manage_policy === true, access: '', who: p.who_creates, listKnown: true, name: '' };
    };
    const memberLine = s => m => {
      const on = s.sel.has(m.user_id), role = roleWord(m.role);
      return `<button type="button" class="mkc" role="checkbox" aria-checked="${on}" data-a="${h('ccAccessMember:' + m.i)}"><i class="mkd"></i><i class="mic">${ic('user', 18)}</i><span><b>${h(nameOf(m))}</b>${role ? `<small>${h(role)}</small>` : ''}</span></button>`;
    };
    const picker = s => `<p class="hint"><b>${h(ccAccessT('Membres', 'Members'))} · ${s.sel.size}</b></p>` + long(KEY, s.members, memberLine(s), ccAccessT('Aucun membre dans cette équipe.', 'No member in this team.'), 6);
    const disabled = label => `<button class="bt dark" disabled>${h(label)}</button>`;
    const render = () => {
      const s = cur;
      if (!s) return;
      const title = h(s.id ? ccAccessT('Accès à l’ordinateur', 'Computer access') + (s.name ? ' · ' + s.name : '') : ccAccessT('Qui peut créer un ordinateur', 'Who can create a computer'));
      let body = '', foot = '';
      if (s.loading) {
        body = `<p class="hint" role="status">${h(ccAccessT('Lecture des accès…', 'Reading access…'))}</p>`;
        foot = btnS('close', ccAccessT('Annuler', 'Cancel'), 'soft');
      } else if (!s.data) {
        body = `<p class="merr" role="alert">${h(s.err || say('unavailable'))}</p>`;
        foot = btnS('close', ccAccessT('Fermer', 'Close'), 'soft') + btnS('ccAccessRefresh', ccAccessT('Réessayer', 'Try again'), 'dark');
      } else {
        if (s.can) {
          if (s.id) body += `<div class="mkt">${ACC.map(o => btnS('ccAccessPick:access:' + o, accWord(o), s.access === o ? 'dark' : 'soft')).join('')}</div>`;
          else body += `<div class="mkt">${WHO.map(o => btnS('ccAccessPick:who:' + o, whoWord(o), s.who === o ? 'dark' : 'soft')).join('')}</div>`;
        }
        body += `<p class="hint"><b>${h(s.id ? ccAccessT('Accès actuel', 'Current access') : ccAccessT('Qui crée', 'Who creates'))} :</b> ${h(currentText(s))}</p>`;
        if (s.can && (s.id ? s.access === 'some' : s.who === 'chosen')) body += picker(s);
        if (s.preview) {
          const before = validSide(s, s.preview.before) ? s.preview.before : sideOf(s);
          body += `<p class="hint"><b>${h(ccAccessT('Avant', 'Before'))} :</b> ${h(sideText(s, before))}</p>`;
          body += `<p class="hint"><b>${h(ccAccessT('Après confirmation', 'After confirming'))} :</b> ${h(sideText(s, s.preview.after))}</p>`;
        }
        if (s.err) body += `<p class="merr" role="alert">${h(s.err)}</p>`;
        if (!s.can) {
          body += `<p class="hint">${h(ccAccessT('Tu ne peux pas modifier cet accès.', 'You cannot change this access.'))}</p>`;
          foot = btnS('close', ccAccessT('Fermer', 'Close'), 'soft');
        } else if (s.preview) {
          foot = btnS('close', ccAccessT('Annuler', 'Cancel'), 'soft') + (s.busy ? disabled(ccAccessT('Envoi…', 'Sending…')) : btnS('ccAccessConfirm', ccAccessT('Confirmer', 'Confirm'), 'dark'));
        } else {
          foot = btnS('close', ccAccessT('Annuler', 'Cancel'), 'soft') + (s.busy ? disabled(ccAccessT('Vérification…', 'Checking…')) : btnS('ccAccessPreview', ccAccessT('Vérifier', 'Review'), 'dark'));
        }
      }
      dlg(title, body, foot, 'sm');
    };

    async function pull(s) {
      const res = await call('/kybernos-cloud/fleet/access' + (s.id ? '?id=' + enc(s.id) : ''), { method: 'GET' });
      if (cur !== s) return;
      s.loading = false;
      const j = res.body;
      if (!res.ok || !j || typeof j !== 'object' || j.ok !== true) {
        s.data = null; s.err = say(codeOf(res)); render(); return;
      }
      const parsed = parseData(s.id, j);
      if (!parsed) { s.data = null; s.err = say('unavailable'); render(); return; }
      s.data = j; s.members = parsed.members; s.sel = parsed.sel; s.can = parsed.can;
      s.access = parsed.access; s.who = parsed.who; s.listKnown = parsed.listKnown; s.name = parsed.name;
      s.preview = null; s.body = null;
      render();
    }

    async function open(id) {
      const key = typeof id === 'string' ? id.trim() : '';
      const st = { id: key, loading: true, data: null, busy: false, err: '', preview: null, body: null, sel: new Set(), members: [], can: false, access: '', who: '', listKnown: false, name: '' };
      cur = st;
      MK.filt[KEY] = ''; MK.pg[KEY] = 0;
      MK.dlg = render;
      try {
        const el = $('#dlg');
        if (el && typeof el.addEventListener === 'function') el.addEventListener('close', () => { if (cur === st) { cur = null; if (MK.dlg === render) MK.dlg = null; } }, { once: true });
      } catch { /* no dialog element outside a page */ }
      render();
      await pull(st);
    }

    A.ccAccessPick = arg => {
      const s = cur;
      if (!s || !s.data || s.busy || !s.can) return;
      const i = String(arg || '').indexOf(':');
      const field = String(arg || '').slice(0, i), val = String(arg || '').slice(i + 1);
      if (s.id && field === 'access' && ACC.includes(val)) {
        if (s.access === val) return;
        s.access = val; s.preview = null; s.body = null; s.err = ''; render();
      } else if (!s.id && field === 'who' && WHO.includes(val)) {
        if (s.who === val) return;
        s.who = val; s.preview = null; s.body = null; s.err = ''; render();
      }
    };
    A.ccAccessMember = arg => {
      const s = cur;
      if (!s || !s.data || s.busy || !s.can) return;
      if (s.id ? s.access !== 'some' : s.who !== 'chosen') return;
      const m = s.members.find(x => String(x.i) === String(arg));
      if (!m) return;
      const id = m.user_id;
      if (s.sel.has(id)) s.sel.delete(id); else s.sel.add(id);
      s.preview = null; s.body = null; s.err = ''; render();
    };
    A.ccAccessRefresh = async () => {
      const s = cur;
      if (!s || s.busy) return;
      s.err = ''; s.loading = true; s.preview = null; s.body = null; render();
      await pull(s);
    };
    A.ccAccessPreview = async () => {
      const s = cur;
      if (!s || !s.data || s.busy || !s.can) return;
      s.err = '';
      let body;
      if (s.id) {
        if (s.access === 'some' && s.sel.size === 0) { s.err = say('invalid_members'); s.preview = null; render(); return; }
        body = { id: s.id, access: s.access, ...(s.access === 'some' ? { access_members: [...s.sel] } : {}) };
      } else {
        body = s.who === 'chosen' ? { policy: { who_creates: 'chosen', creators: [...s.sel] } } : { policy: { who_creates: s.who } };
      }
      s.busy = true; s.preview = null; s.body = null; render();
      const res = await call('/kybernos-cloud/fleet/access/set', { method: 'POST', body: JSON.stringify({ ...body, confirm: false }) });
      if (cur !== s) return;
      s.busy = false;
      const j = res.body;
      if (!res.ok || !j || typeof j !== 'object' || j.ok !== true) { s.err = say(codeOf(res)); render(); return; }
      if (!validPreview(s, j)) { s.err = say('unavailable'); render(); return; }
      s.preview = j; s.body = body; s.err = ''; render();
    };
    A.ccAccessConfirm = async () => {
      const s = cur;
      if (!s || !s.data || s.busy || !s.can || !s.preview) return;
      s.busy = true; s.err = ''; render();
      const res = await call('/kybernos-cloud/fleet/access/set', { method: 'POST', body: JSON.stringify({ ...(s.body || {}), confirm: true, ticket: s.preview.ticket }) });
      if (cur !== s) return;
      s.busy = false;
      const j = res.body;
      if (res.ok && j && typeof j === 'object' && j.ok === true && j.accepted === true) {
        s.preview = null; s.body = null;
        if (typeof toast === 'function') toast(ccAccessT('Enregistré', 'Saved'));
        try { if (typeof A.close === 'function') A.close(); } catch { /* already closed */ }
        try { if (typeof reload === 'function') await reload(); } catch { /* the answer is saved */ }
        return;
      }
      const code = j && typeof j.error === 'string' ? j.error : res.status === 0 ? 'unavailable' : res.ok && j && j.ok === true ? 'uncertain' : 'refused';
      s.preview = null; s.body = null;
      if (code === 'stale' || code === 'uncertain') await pull(s);
      if (cur !== s) return;
      s.err = say(code); render();
    };
    return { open };
  };
})();
