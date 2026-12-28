/* kybernos-db screens: how long an AI agent thinks, next to its model, and « Try on past requests ». agents-pages.js shows them in the record.
   A trial asks the page around (op `trial`) for the past requests of the agent, then for its answer of today to each: the agent has no tool there, so nothing is sent. */
const atT = (fr, en) => fe(fr, en);

/* ---------- the thinking level: the levels are the model's own, and a model without any shows nothing ---------- */
const thSet = (el, n) => { const x = el.closest('.mth2'), i = $('input', x), last = +i.max; i.value = n; i.style.setProperty('--n', last ? n / last * 100 + '%' : '100%'); const l = [...x.querySelectorAll('.mlev button')]; l.forEach((b, j) => b.setAttribute('aria-pressed', j === +n)); i.setAttribute('aria-valuetext', l[+n].textContent); };
const thOf = (v, of, model) => {
  const l = v?.list || []; if (l.length < 2) return ''; const n = Math.max(0, l.findIndex(x => x.id === (l.some(y => y.id === v.asked) ? v.asked : v.normal))), at = i => `left:${i / (l.length - 1) * 100}%`;
  return `<div class="mth2"><div class="mtks" aria-hidden="true">${l.map((_, i) => `<i style="${at(i)}"></i>`).join('')}</div><input type="range" min="0" max="${l.length - 1}" step="1" value="${n}" data-ae="level:${of}" data-k="aelevel${of}" aria-label="${h(atT('Réflexion de ', 'Thinking of ') + model)}" aria-valuetext="${h(l[n].name)}" style="--n:${n / (l.length - 1) * 100}%"><div class="mlev">${l.map((x, i) => `<button tabindex="-1" data-a="aelevel:${i}" aria-pressed="${i === n}" style="${at(i)}">${h(x.name)}</button>`).join('')}</div></div>`;
};
document.addEventListener('input', e => { if (e.target.dataset?.ae?.startsWith('level:')) thSet(e.target, e.target.value); });

/* ---------- the trial ---------- */
const AT = { on: 0, r: null, id: '', l: [], v: [], now: [] };
const atOpen = n => AT.on === n && $('#dlg').open && !!$('#dlg .mtrp');
const atBar = () => `<div class="mtrp" role="img" aria-label="${atT(`${AT.v.length} sur ${AT.l.length} comparées`, `${AT.v.length} of ${AT.l.length} compared`)}">${AT.l.map((_, i) => `<i class="${i < AT.v.length ? AT.v[i].ok ? 'g' : 'b' : i === AT.v.length ? 'on' : ''}"></i>`).join('')}</div>`;
const AT_WHY = { budget: () => atT('Son budget du mois est dépensé.', 'Its budget for this month is used.'), 'no-model': () => atT('Il n’a pas de modèle. Choisis-en un dans Capacités.', 'It has no model. Pick one in Abilities.'), timeout: () => atT('Son modèle a mis trop de temps.', 'Its model took too long.') };
AT_WHY.manager = () => atT('Il lui faut un responsable pour faire cet essai.', 'Assign a manager before running this trial.');
AT_WHY.unreadable = () => atT('Ses règles ne peuvent pas être vérifiées.', 'Its rules could not be verified.');
/* one answer at a time; the next one is asked while the person reads this one */
function atAsk(i) {
  if (!AT.l[i] || AT.now[i]) return; const n = AT.on, one = AT.now[i] = { t: '', why: '' };
  agHost('trial', { key: AT.r.t.key, id: AT.id, at: i }).catch(() => null).then(x => { if (x?.ok === true) one.t = x.answer; else one.why = (AT_WHY[x?.error] || (() => atT('Son modèle n’a pas répondu.', 'Its model did not answer.')))(); if (!atOpen(n)) return; if (i === AT.v.length) atDraw(); if (one.t && i <= AT.v.length) atAsk(i + 1); });
}
function atDraw() {
  const n = AT.v.length, me = h(AT.r.title), title = atT(`Essai de ${me}`, `Trial of ${me}`), good = AT.v.filter(x => x.ok).length, bad = n - good;
  if (n === AT.l.length) {
    const off = !AT.r.role && agLim(AT.r.t.id).paused !== undefined;
    return dlg(title, `${atBar()}<p class="mtrs">${good} ${atT('sur', 'of')} ${n}</p><p>${bad ? atT(`${bad} ${bad > 1 ? 'réponses ne te conviennent' : 'réponse ne te convient'} pas. ${me} a retenu la bonne, tu peux essayer encore.`, `${plu(bad, 'answer')} did not suit you. ${me} has learned the right one, and you can try again.`) : atT(`Chaque réponse te convient. ${me} peut travailler.`, `Every answer suits you. ${me} can work.`)}</p>${AT.v.map((x, i) => x.ok ? '' : `<div class="mtrq"><small>${atT('À corriger', 'To correct')}</small>${h(AT.l[i].question)}<br><b>${h(AT.l[i].answer)}</b></div>`).join('')}`, btnS('aetry:' + AT.r.name, atT('Essayer encore', 'Try again'), 'soft') + (off ? btnS('aetryon', atT('Mettre au travail', 'Put to work'), 'dark', 'play') : btnS('close', atT('Terminé', 'Done'), 'dark', 'check')));
  }
  const x = AT.l[n], now = AT.now[n];
  dlg(title, `${atBar()}<p class="mwx">${atT(`${me} répond de nouveau à ${AT.l.length} ${AT.l.length > 1 ? 'anciennes demandes' : 'ancienne demande'}. Rien n’est envoyé à personne, et ses apps restent fermées.`, `${me} answers again ${plu(AT.l.length, 'past request')}. Nothing is sent to anyone, and its apps stay closed.`)}</p><div class="mtrq"><small>${atT('Demande', 'Request')} ${n + 1} ${atT('sur', 'of')} ${AT.l.length}${x.at ? ', ' + h(aeWhen(x.at)) : ''}</small>${h(x.question)}</div><div class="mtra"><div><small>${atT('Ce qui a été répondu alors', 'What was answered then')}</small>${h(x.answer)}</div><div class="me2" aria-live="polite"><small>${atT(`Ce que ${me} répond maintenant`, `What ${me} answers now`)}</small>${now?.t ? h(now.t) : now?.why ? h(now.why) : aeWaitH()}</div></div>`,
    (n ? btnS('aetryb', atT('Retour', 'Back'), 'soft') : btnS('close', T('Cancel'))) + (now?.why ? btnS('aetrya', atT('Réessayer', 'Try again'), 'dark') : now?.t ? btnS('aetryv:0', atT('Pas bon', 'Not good'), 'soft', 'x') + btnS('aetryv:1', atT('Bon', 'Good'), 'dark', 'check') : ''));
}
/* a lesson holds 500 characters: the start of the request, and as much of the right answer as fits */
const atLesson = x => { const one = (s, n) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; }; return atT(`« ${one(x.question, 140)} » La bonne réponse : ${one(x.answer, 310)}`, `“${one(x.question, 140)}” The right answer: ${one(x.answer, 310)}`); };
Object.assign(A, {
  aelevel: (i, el) => { thSet(el, i); $('input', el.closest('.mth2')).dispatchEvent(new Event('change', { bubbles: true })); },
  aetry: async name => {
    const r = agRow(name), n = ++AT.on; if (!r?.t) return; Object.assign(AT, { r, id: '', l: [], v: [], now: [] }); const title = atT(`Essai de ${h(r.title)}`, `Trial of ${h(r.title)}`);
    dlg(title, `<div class="mtrp"></div><p>${atT('Recherche de ses anciennes demandes…', 'Looking for its past requests…')}</p>`, btnS('close', T('Cancel')));
    const x = await agHost('trial', { key: r.t.key, role: aeRole(r) }).catch(() => null); if (!atOpen(n)) return;
    if (x?.ok !== true || !x.requests.length) return dlg(title, `<p>${x?.ok === true ? atT(`${h(r.title)} n’a pas encore reçu de demande. Parle avec lui, puis reviens l’essayer.`, `${h(r.title)} has had no request yet. Chat with it, then come back to try it.`) : atT('Ses anciennes demandes ne peuvent pas être lues ici.', 'Its past requests cannot be read here.')}</p>`, btnS('close', T('Close')) + (x?.ok === true ? btnS('agchat:' + r.name, 'Chat', 'dark', 'message-circle') : ''), 'sm');
    AT.id = x.id; AT.l = x.requests; atAsk(0); atDraw();
  },
  aetrya: () => { delete AT.now[AT.v.length]; atAsk(AT.v.length); atDraw(); },
  aetryv: async v => {
    const n = AT.on, x = AT.l[AT.v.length], one = { ok: v === '1', lesson: '' }; AT.v.push(one); atAsk(AT.v.length); atDraw(); if (one.ok) return;
    const a = await (one.wait = agCall('POST', '/lessons/add', { kyber: AT.r.t.id, text: atLesson(x), tags: [] }, '/kybernos-memory')); if (a.ok !== true) return void toast(atT('La leçon n’est pas enregistrée.', 'The lesson was not saved.')); one.lesson = a.duplicate ? '' : a.lesson?.id || ''; if (AT.on === n && AG.facts[AT.r.t.id]) AG.facts[AT.r.t.id].at = 0;
  },
  /* back on an answer that did not suit: what it had learned from it is forgotten */
  aetryb: async () => { const one = AT.v.pop(); atDraw(); await one?.wait; if (one?.lesson) await agCall('POST', '/lessons/delete', { id: one.lesson }, '/kybernos-memory'); },
  aetryon: () => { const r = AT.r; A.close(); if (agLim(r.t.id).paused !== undefined) A.agpause(r.name); },
});
