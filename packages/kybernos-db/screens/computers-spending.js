/* Monetary strings are kept decimal, including sub-cent model limits. */
window.ccSpending = ({ reload }) => {
  const ccCostT = (fr, en) => fe(fr, en);
  const url = '/kybernos-cloud/fleet/spending';
  const title = ccCostT('Budget et consommation', 'Budget and usage');
  const cap = ccCostT('Plafond mensuel des modèles', 'Monthly model limit');
  const unset = ccCostT('Sans plafond par machine', 'No per-computer limit');
  const money = n => n == null ? '—' : `${LANG === 'fr' ? String(n).replace('.', ',') : n} USD`;
  const decimal = n => String(n).padStart(10, '0').replace(/(\d{9})$/, '.$1').replace(/0+$/, '').replace(/\.$/, '');
  const amount = n => n === null ? unset : money(decimal(n));
  const cancel = () => btnS('close', ccCostT('Annuler', 'Cancel'));
  let state, busy = false, pending, target;
  async function call(path, body, signal) {
    try {
      const timeout = AbortSignal.timeout(body ? 38000 : 15000);
      const r = await fetch(url + path, { cache: 'no-store', credentials: 'same-origin', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
      if (r.ok) return await r.json();
    } catch { /* No automatic retries. */ }
    return { ok: false, error: body?.confirm ? 'uncertain' : 'unavailable' };
  }
  async function load(signal) {
    state = undefined;
    const data = await call('', null, signal);
    if (!signal.aborted) state = data;
  }
  function html() {
    if (!state?.ok) return sec(title, `<p class="hint">${state === undefined ? ccCostT('Lecture…', 'Loading…') : ccCostT('Consommation indisponible pour cet espace.', 'Usage is unavailable for this workspace.')}</p>`);
    const { usage: u, plan } = state, c = u.cloud;
    const rows = [it('credit-card', plan.plan?.name || ccCostT('Forfait', 'Plan'), new Date(u.period_start).toLocaleDateString(LANG, { timeZone: 'UTC' }) + ' → ' + new Date(u.period_end).toLocaleDateString(LANG, { timeZone: 'UTC' }) + ' UTC')];
    if (c) rows.push(it('cloud', ccCostT('Consommation cloud', 'Cloud usage'), money(c.used_usd) + (c.budget_usd == null ? '' : ' / ' + money(c.budget_usd))),
      it('credit-card', ccCostT('Budget restant', 'Remaining budget'), money(c.left_usd)), it('plus', ccCostT('Recharges', 'Top-ups'), money(c.topup_usd)));
    const quota = (icon, label, key) => it(icon, label, `${u[key + '_used'].toLocaleString(LANG)} / ${u[key + '_included'].toLocaleString(LANG)}`);
    rows.push(quota('server', ccCostT('Ordinateurs', 'Computers'), 'computers'), quota('zap', ccCostT('Exécutions', 'Runs'), 'runs'),
      c ? it('clock', ccCostT('Heures utilisées', 'Hours used'), u.run_hours_used.toLocaleString(LANG)) : quota('clock', ccCostT('Heures utilisées', 'Hours used'), 'run_hours'));
    return sec(title, rows);
  }
  async function edit(body) {
    if (busy) return;
    busy = true;
    const box = $('#dlg .db');
    const r = await call(body ? '/set' : '?id=' + encodeURIComponent(target), body);
    busy = false;
    if (box !== $('#dlg .db') || !$('#dlg').open) return;
    if (!r.ok) {
      const message = r.error === 'uncertain' ? ccCostT('Résultat inconnu. Relis le plafond avant de réessayer.', 'Outcome unknown. Check the limit before retrying.') : ccCostT('Le plafond est indisponible ou a changé. Rouvre la fiche.', 'The limit is unavailable or has changed. Reopen this computer.');
      return dlg(cap, `<p>${message}</p>`, cancel());
    }
    if (!body) {
      if (r.computer?.id !== target) return A.close();
      const value = r.computer.budget_nano;
      const used = r.usage.by_computer.find(c => c.id === target)?.model_nano;
      dlg(cap, `<div class="cc-form"><h3>${h(r.computer.name)}</h3>${used != null ? `<p>${ccCostT('Modèles consommés', 'Model usage')} : ${h(amount(used))}</p>` : ''}<label>${cap} (USD)<input id="cc-limit" class="in" inputmode="decimal" maxlength="19" value="${value == null ? '' : h(decimal(value))}"></label><p>${ccCostT('Laisse vide pour retirer le plafond de cette machine. Les limites du forfait restent en vigueur.', 'Leave blank to remove this computer’s limit. Plan limits still apply.')}</p><p id="cc-limit-error" role="alert"></p></div>`, cancel() + btnS('ccLimitReview', ccCostT('Vérifier', 'Review'), 'dark'));
    } else if (!body.confirm && r.ticket && r.id === target) {
      pending = { ...body, ticket: r.ticket, confirm: true };
      dlg(cap, `<div class="cc-form"><h3>${h(r.name)}</h3><p>${h(amount(r.before.budget_nano))} → ${h(amount(r.after.budget_nano))}</p></div>`, cancel() + btnS('ccLimitApply', ccCostT('Confirmer', 'Confirm'), 'dark'));
    } else if (body.confirm && r.accepted) { A.close(); toast(ccCostT('Plafond enregistré', 'Limit saved')); reload(); }
  }
  A.ccLimitReview = () => {
    const value = $('#cc-limit').value.trim().replace(',', '.');
    if (value && (!/^\d{1,9}(\.\d{1,9})?$/.test(value) || !/[1-9]/.test(value))) {
      $('#cc-limit-error').textContent = ccCostT('Montant positif attendu en USD.', 'Enter a positive USD amount.'); return;
    }
    const [whole, fraction = ''] = value.split('.');
    return edit({ id: target, budget_nano: value ? (whole + fraction.padEnd(9, '0')).replace(/^0+/, '') : null, confirm: false });
  };
  A.ccLimitApply = () => { if (pending && !busy) { const data = pending; pending = null; return edit(data); } };
  return { load, html, open(id) { if (!busy) { target = id; pending = null; dlg(cap, '…', cancel()); return edit(null); } } };
};
