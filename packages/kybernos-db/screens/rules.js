/* kybernos-db screens: « Rules », one page of an app (`rules: 1` in SCREEN_APPS) where a person writes a rule as a sentence, sees what was understood, what it would have changed, and switches it on.
   The host reads the sentence, tries it and carries it out (core/business-rules.mjs, modules/rules.mjs, `POST /rules`): this file only draws what it answers. */
const rkt = (fr, en) => kt(fr, en);
PARTS.pages = {};
const EFF = {
  block: [rkt('Empêcher', 'Block'), 'ban', 'red'], ask: [rkt('Demander mon accord', 'Ask for my approval'), 'shield-check', 'blue'],
  act: [rkt('Agir', 'Act'), 'zap', 'teal'], guide: [rkt('Guider Kaby', 'Guide Kaby'), 'kaby-comment', 'purple'],
};
const RST = { active: [rkt('Active', 'On'), 'green'], draft: [rkt('Brouillon', 'Draft'), 'gray'], paused: [rkt('En pause', 'Paused'), 'orange'] };
const ROUT = { todo: [rkt('À faire', 'To do'), 'orange'], done: [rkt('Fait', 'Done'), 'green'], blocked: [rkt('Bloqué', 'Blocked'), 'red'], asked: [rkt('Demandé', 'Asked'), 'blue'] };
const ROP = { '>': rkt('plus de', 'more than'), '>=': rkt('au moins', 'at least'), '<': rkt('moins de', 'less than') };
const RWHO = { all: rkt('Tout le monde', 'Everybody'), agents: rkt('Kaby et les agents', 'Kaby and the agents') };
const REX = {
  products: [[rkt('Quand le stock d’un produit passe sous 8 pièces, me prévenir', 'When the stock of a product falls below 8 units, tell me')], [rkt('Empêcher un prix si la marge passe sous 40 %', 'Block a price if the margin is under 40%')], [rkt('Si Kaby baisse un prix de 15 % ou plus, demander mon accord', 'If Kaby lowers a price by 15% or more, ask for my approval')]],
  crm: [[rkt('Si une affaire dépasse 2 000 €, programmer un appel', 'If a deal is over €2,000, schedule a call')], [rkt('Quand une entreprise de type banque est créée, demander deux contacts', 'When a company in the banking sector is created, ask for two contacts')], [rkt('Si une affaire n’a pas bougé depuis 7 jours, préparer une relance', 'If a deal has not moved for 7 days, prepare a follow-up')]],
  helpdesk: [[rkt('Si Kaby rembourse plus de 50 €, demander mon accord', 'If Kaby refunds more than €50, ask for my approval')], [rkt('Si un ticket est urgent, le confier à une personne', 'If a ticket is urgent, hand it over to a person')], [rkt('Si un client attend une réponse depuis au moins 2 jours, me prévenir', 'If a customer has been waiting for an answer for at least 2 days, tell me')]],
  sales: [[rkt('Quand une commande est en retard, me prévenir', 'When an order is late, tell me')], [rkt('Empêcher d’expédier une commande sans adresse', 'Block shipping an order without an address')], [rkt('Si Kaby annule une commande, demander mon accord', 'If Kaby cancels an order, ask for my approval')]],
  properties: [[rkt('Quand il reste moins de 30 jours de mandat, me prévenir', 'When the mandate ends in less than 30 days, tell me')], [rkt('Empêcher de mettre un bien en vente sans photo', 'Block a property put on sale without a photo')], [rkt('Si Kaby baisse le prix d’un bien de plus de 5 %, demander mon accord', 'If Kaby lowers the price of a property by more than 5%, ask for my approval')]],
  alm: [[rkt('Quand un bug P1 est créé, me prévenir', 'When a P1 bug is created, tell me')], [rkt('Empêcher un test échoué sans preuve', 'Block a failed test without evidence')], [rkt('Si un bug P1 est ouvert depuis plus de 7 jours, me prévenir', 'If a P1 bug has been open for more than 7 days, tell me')]],
  knowledge: [[rkt('Avant que Kaby publie un article, demander mon accord', 'Before Kaby publishes an article, ask for my approval')], [rkt('Empêcher de publier un article sans texte', 'Block an article that is published without text')], [rkt('Si un article publié n’a pas été modifié depuis plus de 180 jours, me prévenir', 'If a published article has not been updated for more than 180 days, tell me')]],
  creative: [[rkt('Empêcher de publier une création aux droits à vérifier', 'Block a creation that is published with rights to check')], [rkt('Avant que Kaby publie une création, demander mon accord', 'Before Kaby publishes a creation, ask for my approval')], [rkt('Quand une création est en retard, me prévenir', 'When a creation is late, tell me')]],
  appointments: [[rkt('Quand un rendez-vous de plus de 90 € est annulé, me prévenir', 'When an appointment over €90 is cancelled, tell me')], [rkt('Si Kaby annule un rendez-vous, demander mon accord', 'If Kaby cancels an appointment, ask for my approval')], [rkt('Quand un client ne vient pas, préparer un message', 'When a customer does not come, prepare a message')]],
  website: [[rkt('Si Kaby publie une page, demander mon accord', 'If Kaby publishes a page, ask for my approval')], [rkt('Empêcher de publier une page vide', 'Block publishing a page that is empty')], [rkt('Quand une page est publiée, me prévenir', 'When a page is published, tell me')]],
  blog: [[rkt('Si Kaby publie un article, demander mon accord', 'If Kaby publishes an article, ask for my approval')], [rkt('Empêcher de publier un article sans résumé', 'Block publishing an article without a summary')], [rkt('Quand un article est publié, me prévenir', 'When an article is published, tell me')]],
  shop: [[rkt('Quand une commande dépasse 100 €, me prévenir', 'When an order is over €100, tell me')], [rkt('Empêcher d’expédier une commande sans adresse', 'Block shipping an order without an address')], [rkt('Si Kaby annule une commande, demander mon accord', 'If Kaby cancels an order, ask for my approval')]],
  forms: [[rkt('Quand une nouvelle réponse est créée, me prévenir', 'When a new answer is created, tell me')], [rkt('Si Kaby publie un formulaire, demander mon accord', 'If Kaby publishes a form, ask for my approval')], [rkt('Si Kaby ferme un formulaire, demander mon accord', 'If Kaby closes a form, ask for my approval')]],
  people: [[rkt('Quand une absence dure plus de 5 jours, me prévenir', 'When a time off lasts more than 5 days, tell me')], [rkt('Si Kaby accepte une absence, demander mon accord', 'If Kaby accepts a time off, ask for my approval')], [rkt('Si Kaby refuse une absence, demander mon accord', 'If Kaby refuses a time off, ask for my approval')]],
  'project-work': [[rkt('Quand un projet a dépensé plus de 90 % de son budget, me prévenir', 'When a project has spent more than 90% of its budget, tell me')], [rkt('Quand une tâche est en retard, me prévenir', 'When a task is late, tell me')], [rkt('Si Kaby termine un projet, demander mon accord', 'If Kaby marks a project as finished, ask for my approval')]],
  time: [[rkt('Quand un temps dépasse 10 heures, me prévenir', 'When a time entry is over 10 hours, tell me')], [rkt('Empêcher de confirmer des heures sans projet', 'Block hours that are confirmed without a project')], [rkt('Si Kaby confirme des heures, demander mon accord', 'If Kaby marks hours as confirmed, ask for my approval')]],
  leave: [[rkt('Empêcher une absence si 2 personnes sont déjà absentes ce jour-là', 'Block a time off if 2 employees are already off that day')], [rkt('Quand une absence dure plus de 5 jours, me prévenir', 'When a time off lasts more than 5 days, tell me')], [rkt('Quand une absence est acceptée, me prévenir', 'When a time off is accepted, tell me')]],
  payroll: [[rkt('Quand une ligne de paie dépasse 1 000 €, me prévenir', 'When a payroll line is over €1,000, tell me')], [rkt('Si Kaby change une ligne de paie de plus de 200 €, demander mon accord', 'If Kaby changes a payroll line over €200, ask for my approval')], [rkt('Quand une ligne de paie est à vérifier, me prévenir', 'When a payroll line is to check, tell me')]],
  skills: [[rkt('Empêcher d’installer un skill dont un contrôle de sécurité a échoué', 'Block installing a skill with a failed security check')], [rkt('Empêcher Kaby d’installer un skill qui peut lancer des commandes', 'Block Kaby from installing a skill that can run commands')], [rkt('Si un skill n’a pas servi depuis 60 jours, me prévenir', 'If a skill has not been used for 60 days, tell me')]],
};
/* what a rule really holds for, where its sentence could promise more */
const RKNOW = {
  refund: rkt('Kaby attend ton accord avant d’inscrire le remboursement sur le ticket. Kybernos ne verse rien : tu rembourses avec ton outil de paiement.', 'Kaby waits for your approval before writing the refund on the ticket. Kybernos pays nothing: you refund with your own payment tool.'),
  nosource: rkt('Vaut pour la réponse écrite sur le ticket. Kybernos vérifie qu’une source est donnée, pas qu’elle est juste.', 'Holds for the answer written on the ticket. Kybernos checks that a source is given, not that it is right.'),
  angry: rkt('Kybernos ne devine pas le ton : la règle joue quand « Client en colère » est coché sur le ticket, par toi ou par Kaby.', 'Kybernos does not guess the tone: the rule plays when you or Kaby tick “Angry customer” on the ticket.'),
  security: rkt('La règle joue quand « Signalement de sécurité » est coché sur le ticket, par toi ou par Kaby.', 'The rule plays when you or Kaby tick “Security report” on the ticket.'),
  auditfail: rkt('Les contrôles sont ceux que publie skills.sh. Un skill de ton équipe ou vérifié par Kybernos n’en a pas, il n’est donc pas concerné.', 'The checks are those skills.sh publishes. A skill of your team, or checked by Kybernos, has none, so it is not concerned.'),
  runs: rkt('Kybernos le lit dans le texte du skill : un bloc de commandes, un script ou un programme demandé. Ce n’est pas une analyse complète.', 'Kybernos reads it in the text of the skill: a block of commands, a script or a program it asks for. It is not a full analysis.'),
  installs: rkt('Le nombre est celui de skills.sh. Il n’existe pas pour un skill de ton équipe ou vérifié par Kybernos.', 'The number is that of skills.sh. There is none for a skill of your team or checked by Kybernos.'),
}; RKNOW.refunded = RKNOW.refund; RKNOW.auditwarn = RKNOW.auditfail;
/* RP: the rules of this app as the host gave them; `id` the open one, `f` the state shown. RK: the exchange that writes a new one */
/* `rule` in the address: the one the CRM asks to open */
const RP = { rules: null, runs: [], id: QS.get('rule'), f: '', q: '', bad: '', seen: '' };
let RK = null;
const ruleOf = id => RP.rules?.find(r => r.id === id), effI = (e, s = 17) => `<i class="ef ${EFF[e]?.[2] || ''}">${ic(EFF[e]?.[1] || 'info', s)}</i>`;
const rTodo = () => RP.runs.filter(x => x.outcome === 'todo');
async function rAct(op, more = {}) {
  const r = await api('POST', '/rules', { op, app: APP.id, lang: LANG, ...more });
  if (!r.ok) toast(rkt('Pas fait : ', 'Not done: ') + ({ forbidden: rkt('seul un administrateur écrit les règles', 'only an administrator writes the rules'), incomplete: rkt('il manque encore quelque chose', 'something is still missing'), missing: rkt('cette règle n’existe plus', 'this rule is not there any more') }[r.error] || why(r)));
  return r;
}
async function readRules(op = 'list') {
  const r = await api('POST', '/rules', { op, app: APP.id, lang: LANG }), s = JSON.stringify(r); if (s === RP.seen) return false; RP.seen = s;
  RP.bad = r.ok ? '' : r.error === 'forbidden' ? rkt('Seul un administrateur voit et écrit les règles.', 'Only an administrator sees and writes the rules.') : r.error === 'no_rules' ? 'none' : why(r);
  if (r.ok) Object.assign(RP, { rules: r.rules, runs: r.runs }); return true;
}
const rAgain = async () => { await readRules(); draw(); };

/* ---------- what was understood: the same lines in the exchange and on the rule ---------- */
const rSel = (k, v, l, lab) => `<span class="qf sel"><select data-rc="${k}" data-k="rc-${k}" aria-label="${h(lab)}">${l.map(([a, t]) => `<option value="${h(a)}"${a === v ? ' selected' : ''}>${h(t)}</option>`).join('')}</select>${ic('chevrons-up-down', 14)}</span>`;
const rUnit = (u, v) => ({ money: cash(0).replace(/[\d.,\s\u202f\u00a0]/g, ''), '%': '%', unit: v < 2 ? rkt('pièce', 'unit') : rkt('pièces', 'units'), day: v < 2 ? rkt('jour', 'day') : rkt('jours', 'days'), contact: v < 2 ? 'contact' : 'contacts', hour: v < 2 ? rkt('heure', 'hour') : rkt('heures', 'hours'), person: v < 2 ? rkt('personne', 'employee') : rkt('personnes', 'employees'), install: v < 2 ? rkt('installation', 'install') : rkt('installations', 'installs') }[u] || '');
const rMiss = c => c.missing.filter(m => !(c.knot === 'or' && (m === 'words' || m === 'case'))).map(m => ({ effect: rkt('ce que je dois faire', 'what I must do'), case: rkt('dans quel cas', 'in which case'), words: rkt(`le sens de « ${c.unread.join(' ')} »`, `the meaning of “${c.unread.join(' ')}”`), search: rkt('un moyen de chercher en dehors de Kybernos, ce n’est pas encore possible', 'a way to look outside Kybernos, which is not possible yet'), ask: APP.id === 'skills' ? rkt('un autre effet : Kaby te demande déjà ton accord avant chaque installation', 'another effect: Kaby already asks for your approval before every install') : rkt('un cas où cet accord servirait : aujourd’hui Kaby ne modifie pas les affaires', 'a case where this approval would serve: today Kaby does not change deals') }[m]));
function readHtml(c, small, noTry) {
  const s = c.spec, effs = Object.entries(EFF).map(([k, e]) => [k, e[0]]);
  if (s.eff === 'guide') return `<dl class="rr"><div><dt>${rkt('Consigne', 'Instruction')}</dt><dd>${rkt('Kaby la lit avant de répondre ou d’agir.', 'Kaby reads it before answering or acting.')}</dd></div><div><dt>${rkt('Limite', 'Limit')}</dt><dd>${rkt('Kaby la suit, mais rien ne la garantit. Pour un interdit sûr, choisis « Empêcher ».', 'Kaby follows it, but nothing guarantees it. To forbid something for sure, choose “Block”.')}${APP.id === 'helpdesk' ? rkt(' La voix qui répond au téléphone ne la lit pas encore : elle vaut dans les chats de Kybernos.', ' The voice that answers the phone does not read it yet: it holds in the chats of Kybernos.') : ''}</dd></div><div><dt>${rkt('Alors', 'Then')}</dt><dd>${rSel('eff', s.eff, effs, rkt('Effet', 'Effect'))}</dd></div></dl>`;
  const l = c.lines.filter(x => !x.does), unread = !c.unread.length || c.knot === 'or' ? '' : ` <button class="lk2" data-a="rwords">${c.knot ? rkt('Continuer sans cette exception', 'Go on without this exception') : rkt('Ignorer ces mots', 'Ignore these words')}</button>`, still = rMiss(c),
    knot = { or: rkt('Une règle ne peut pas dire « ou ». Écris deux règles, une par condition.', 'One rule cannot say “or”. Write two rules, one per condition.'), except: rkt('Une règle ne sait pas faire d’exception : sans elle, la règle s’appliquera aussi dans ce cas.', 'A rule cannot make an exception: without it, the rule will also apply in that case.') }[c.knot];
  return `<dl class="rr"><div><dt>${rkt('Quand', 'When')}</dt><dd>${c.whens ? rSel('ev', s.ev, Object.entries(c.whens), rkt('Quand', 'When')) : h(c.when)}${c.guessed ? `<small>${rkt('Tu n’as pas dit de quoi il s’agit, j’ai choisi pour toi.', 'You did not say what it is about, I chose for you.')}</small>` : ''}</dd></div>
  <div><dt>${rkt('Si', 'If')}</dt><dd>${l.map(x => `<span class="cr">${x.op ? `${h(x.label)} ${rSel('op|' + x.i, x.op, Object.entries(ROP), rkt('Comparaison', 'Comparison'))}<span><input class="in" type="number" min="0" step="any" value="${x.v}" data-rc="v|${x.i}" data-k="rc-v|${x.i}" aria-label="${h(x.label)}">${h(rUnit(x.unit, x.v))}</span>` : h(x.value ? `${x.label}${rkt(' : ', ': ')}${x.value}` : x.label)}${c.lines.length > 1 ? `<button class="ib" data-a="rdrop:${x.i}" aria-label="${rkt('Retirer', 'Remove')} ${h(x.label)}">${ic('x', 14)}</button>` : ''}</span>`).join('') || (c.lines.length || s.ev === 'create' ? rkt('Toujours', 'Always') : `<span class="warn1">${rkt('À préciser', 'To be said')}</span>`)}</dd></div>
  <div><dt>${rkt('Alors', 'Then')}</dt><dd>${rSel('eff', s.eff, [...(s.eff ? [] : [['', rkt('À choisir', 'To choose')]]), ...effs], rkt('Effet', 'Effect'))}${s.eff === 'act' ? `<textarea class="in ract" rows="1" data-rc="act" data-k="rc-act" aria-label="${rkt('Action', 'Action')}">${h(s.act)}</textarea>` : ''}</dd></div>
  <div><dt>${rkt('Pour qui', 'For whom')}</dt><dd>${s.eff === 'ask' ? h(RWHO.agents) : rSel('who', s.who, Object.entries(RWHO), rkt('Pour qui', 'For whom'))}</dd></div></dl>
  ${s.conds.map(x => RKNOW[x.f || x.k]).filter(Boolean).slice(0, 1).map(t => `<p class="mut1">${t}</p>`).join('')}
  ${s.eff === 'act' && !c.search ? `<p class="mut1">${{ call: rkt('Un appel est prévu pour le prochain jour ouvré. Personne n’est appelé automatiquement.', 'A call is planned for the next working day. Nobody is called automatically.'), person: rkt('Le ticket passe à une personne et une ligne « À faire » apparaît, une fois par ticket.', 'The ticket goes to a person and a “To do” line appears, once per ticket.'), message: rkt('Une tâche est créée pour préparer le message. Rien ne part tout seul.', 'A task is created to prepare the message. Nothing is sent by itself.') }[s.kind] || rkt('Une ligne « À faire » apparaît, une fois par fiche.', 'A “To do” line appears, once per record.')}</p>` : ''}
  ${c.missing.length ? `<p class="rmis">${ic('triangle-alert', 17)}<span>${knot ? h(knot) + ' ' : ''}${still.length ? `${rkt('Il me manque ', 'I still need ')}${h(still.join(rkt(', et ', ', and ')))}.` : ''}${unread}</span></p>` : noTry || !c.trial ? '' : tryHtml(c.trial, small)}`;
}
const rOpens = on => BYKEY[on] && appTables().has(on) ? `openRec:${BYKEY[on].name}/` : host('__KB_CRM_OPEN__') ? `rout:${on}/` : '';
const rPic = (on, id) => { const r = BYKEY[on] && rowOf(BYKEY[on], id); return r && on === 'product' ? pic(BYKEY[on], r) : ''; };
/* a line about a record: it opens when this app, or the one around, can show it */
const rLine = (on, id, title, sub, end = '') => { const to = id && rOpens(on), t = to ? 'button' : 'div'; return `<${t}${to ? ` data-a="${h(to + id)}"` : ''}>${rPic(on, id)}<span>${h(title)}<small>${h(sub)}</small></span>${end}</${t}>`; };
function tryHtml(t, small) {
  const l = t.records.slice(0, small ? 3 : 5), n = t.n;
  return `<section class="try1"><h4>${t.past ? rkt(`Depuis 30 jours : <b>${n} cas</b> sur ${t.of}`, `Over 30 days: <b>${plu(n, 'case')}</b> out of ${t.of}`) : rkt(`Aujourd’hui : <b>${plu(n, rkt('fiche concernée', 'record'), rkt('fiches concernées', 'records'))}</b> sur ${t.of}`, `Today: <b>${plu(n, 'record')}</b> out of ${t.of}`)}</h4>${n ? `<div class="rl">${l.map(x => rLine(x.on, small ? '' : x.id, x.title, [x.text, x.at && agoL(+new Date(x.at))].filter(Boolean).join(', '))).join('')}</div>${n > l.length ? `<p class="mut1">${rkt('et ', 'and ')}${plu(n - l.length, rkt('autre', 'more'), rkt('autres', 'more'))}</p>` : ''}` : `<p class="mut1">${t.past ? rkt('Elle n’aurait rien changé.', 'It would have changed nothing.') : rkt('Rien ne correspond pour l’instant.', 'Nothing matches for now.')}</p>`}</section>`;
}

/* ---------- the page ---------- */
const rSwitch = r => r.status === 'draft' ? `<span class="bd gray">${RST.draft[0]}</span>` : `<button class="sw" role="switch" aria-checked="${r.status === 'active'}" data-a="rsw:${h(r.id)}" aria-label="${h(r.title)}" title="${RST[r.status][0]}"><i></i></button>`;
const rTile = r => `<article class="gc${RP.id === r.id ? ' cur' : ''}" data-a="rule:${h(r.id)}"><div class="rt"><header>${effI(r.card.spec.eff)}<span>${h(EFF[r.card.spec.eff]?.[0] || rkt('À compléter', 'To complete'))}</span>${rSwitch(r)}</header><a href="#" data-a="rule:${h(r.id)}">${h(r.card.phrase)}</a><footer><span>${h(r.title)}</span>${r.pending ? `<em>${rkt('Modification en attente', 'Change waiting')}</em>` : r.status === 'draft' ? '' : `<small>${r.card.spec.eff === 'guide' ? rkt('Toujours lue', 'Always read') : r.runs ? rkt(`${numF(r.runs)} fois en 30 jours`, `${numF(r.runs)} in 30 days`) : rkt('Pas encore servi', 'Not used yet')}</small>`}</footer></div></article>`;
const rRun = (x, named) => rLine(x.on, x.record, x.title, [named ? ruleOf(x.rule)?.title : '', x.note, agoL(+new Date(x.at))].filter(Boolean).join(', '), x.outcome === 'todo' ? '' : `<span class="bd ${ROUT[x.outcome]?.[1]}">${h(ROUT[x.outcome]?.[0] || '')}</span>`) + (x.outcome === 'todo' ? `<div class="rdn"><button class="bt soft" data-a="rdone:${h(x.id)}">${ic('check')}<span>${rkt('C’est fait', 'It is done')}</span></button></div>` : '');
const rRuns = (l, named) => `<div class="rl rgo">${l.map(x => `<div class="rgln">${rRun(x, named)}</div>`).join('')}</div>`;
function ruleHtml(r) {
  const c = r.pending || r.card, off = c.missing.length ? ' disabled' : '', go1 = l => `<button class="bt dark" data-a="ron"${off}>${ic('check')}<span>${l}</span></button>`, runs = RP.runs.filter(x => x.rule === r.id);
  return `<header class="hd fm"><h1><span>${h(r.title)}</span></h1><span class="bd ${RST[r.status][1]}">${RST[r.status][0]}</span><span class="sp"></span><button class="ib soft" data-a="rmore" aria-label="${T('More')}" aria-haspopup="menu">${ic('ellipsis')}</button><button class="ib soft" data-a="rshut" aria-label="${T('Close')}">${ic('x')}</button></header>
  <div class="fhero"><div class="rh">${effI(c.spec.eff, 20)}<textarea class="rph" rows="2" maxlength="400" data-rc="text" data-k="rc-text" aria-label="${rkt('Phrase de la règle', 'Sentence of the rule')}">${h(c.phrase)}</textarea></div>${readHtml(c, 0, r.status !== 'draft' && !r.pending)}
  ${c.near ? `<p class="hint">${rkt('Une règle proche existe déjà : ', 'A rule like this one exists already: ')}<button class="lk2" data-a="rule:${h(c.near.id)}">${h(c.near.title)}</button></p>` : ''}
  <div class="rowb">${r.pending ? `${go1(rkt('Activer la modification', 'Switch the change on'))}${btnS('rback', rkt('Annuler', 'Cancel'))}<small class="rnt">${r.status === 'active' ? rkt('L’ancienne version reste active en attendant.', 'The former version stays on until then.') : rkt('L’ancienne version reste en pause en attendant.', 'The former version stays paused until then.')}</small>` : r.status === 'draft' ? `${go1(rkt('Activer', 'Switch on'))}${c.spec.eff === 'guide' ? '' : `<small class="rnt">${rkt('Elle agira sur la suite, pas sur les fiches déjà là.', 'It acts on what comes next, not on the records already there.')}</small>`}` : r.status === 'active' ? btnS('rsw:' + r.id, rkt('Mettre en pause', 'Pause'), 'soft', 'pause') : btnS('rsw:' + r.id, rkt('Réactiver', 'Switch on again'), 'dark', 'play')}</div></div>
  ${r.status === 'draft' || c.spec.eff === 'guide' ? '' : sect(rkt('Dernières fois', 'Last times'), runs.length ? rRuns(runs.slice(0, 12)) : `<p class="hint">${rkt('Elle n’a pas encore servi.', 'It has not been used yet.')}</p>`)}`;
}
PARTS.pages.rules = () => {
  const all = RP.rules || [], q = norm(RP.q), l = all.filter(r => (!RP.f || r.status === RP.f) && (!q || norm(r.title + ' ' + r.card.phrase).includes(q))), todo = rTodo(), open = ruleOf(RP.id);
  if (RP.rules && RP.id && !open) RP.id = null;
  const head = `<header class="hd">${APP.solo ? '' : burger}<h1 class="w"><i class="hi">${ic('list-checks', 19)}</i><span>${rkt('Règles', 'Rules')}</span><small class="ct0">${l.length === all.length ? numF(all.length) : rkt(`${l.length} sur ${all.length}`, `${l.length} of ${all.length}`)}</small></h1><span class="sp"></span><button class="bt dark" data-a="radd" aria-label="${rkt('Ajouter une règle', 'Add a rule')}"${RP.bad ? ' disabled' : ''}>${ic('plus')}<span>${rkt('Ajouter une règle', 'Add a rule')}</span></button></header>`;
  if (RP.bad && RP.bad !== 'none') return head + `<div class="em"><p>${h(RP.bad)}</p></div>`;
  if (!RP.rules) return head + `<div class="em" role="status"><p>${RP.bad ? rkt('Active d’abord l’app dans ta base pour écrire ses règles.', 'Add the app to your base first to write its rules.') : T('Loading…')}</p></div>`;
  const n = k => all.filter(r => r.status === k).length, pick = [['', rkt('Toutes', 'All'), all.length], ...Object.entries(RST).map(([k, x]) => [k, { active: rkt('Actives', 'On'), draft: rkt('Brouillons', 'Drafts'), paused: x[0] }[k], n(k)])].filter(x => x[2] || x[0] === RP.f);
  return head + `<div class="prow"><label class="lq${RP.q ? ' on' : ''}">${ic('search')}<input id="rq" data-k="rq" value="${h(RP.q)}" placeholder="${rkt('Rechercher une règle', 'Search the rules')}" aria-label="${rkt('Rechercher une règle', 'Search the rules')}" autocomplete="off"></label><div class="rfs" role="group" aria-label="${rkt('État', 'State')}">${pick.map(([k, t, c]) => `<button data-a="rflt:${k}" aria-pressed="${RP.f === k}">${h(t)} <small>${c}</small></button>`).join('')}</div></div>
  <div id="body" class="v-gallery">${todo.length ? `<section class="rtd"><h3>${rkt('À faire', 'To do')} <small>${todo.length}</small></h3>${rRuns(todo.slice(0, RP.all ? 200 : 4), 1)}${todo.length > 4 && !RP.all ? `<button class="lk2" data-a="rall">${rkt('Tout voir', 'See all')}</button>` : ''}</section>` : ''}<div class="gl">${l.map(rTile).join('') || `<div class="em"><p>${all.length ? rkt('Aucune règle ne correspond.', 'No rule matches.') : rkt('Aucune règle pour l’instant. Écris la première comme tu la dirais à un collègue.', 'No rule yet. Write the first one as you would say it to a colleague.')}</p>${all.length ? '' : btnS('radd', rkt('Ajouter une règle', 'Add a rule'), 'soft', 'plus')}</div>`}</div></div>${open ? `<section class="pk" aria-label="${h(open.title)}">${ruleHtml(open)}</section>` : ''}`;
};

/* ---------- a new rule: an exchange on the right ---------- */
const rSay = (by, text) => RK.log.push([by, text]);
function drawRK() {
  let e = $('#kb1'); document.body.classList.toggle('kabying', !!RK); if (!RK) return e?.remove();
  if (!e) { e = document.createElement('section'); e.id = 'kb1'; e.setAttribute('aria-label', rkt('Nouvelle règle avec Kaby', 'New rule with Kaby')); document.body.append(e); }
  const c = RK.card, at = document.activeElement, foc = at?.closest?.('#kb1') && (at.dataset.k || at.id), said = $('#kbt')?.value || '', off = !c || c.missing.length ? ' disabled' : '';
  e.innerHTML = `<header>${ic('kaby-comment', 19)}<span><b>Kaby</b><small>${rkt('Nouvelle règle', 'New rule')}</small></span><button class="ib" data-a="kshut" aria-label="${T('Close')}">${ic('x')}</button></header><div class="kml" aria-live="polite">${RK.log.map(([by, t]) => `<div class="${by === 'me' ? 'kme' : 'kkb'}">${h(t)}</div>`).join('')}${RK.busy ? `<div class="kkb">${rkt('Je lis ta phrase…', 'Reading your sentence…')}</div>` : ''}
  ${RK.log.length === 1 ? `<div class="kop">${(REX[APP.id] || []).map(([t]) => `<button data-a="rtry">${h(t)}</button>`).join('')}</div>` : ''}
  ${c && !c.spec.eff ? `<div class="kop">${['block', 'ask', 'act'].map(k => `<button data-a="reff:${k}">${h(k === 'act' ? rkt('Me prévenir', 'Tell me') : EFF[k][0])}</button>`).join('')}</div>` : c ? `<div class="kcd"><p class="kph">${h(c.phrase)}</p>${readHtml(c, 1)}${c.near ? `<p class="hint">${rkt('Une règle proche existe déjà : ', 'A rule like this one exists already: ')}<button class="lk2" data-a="rule:${h(c.near.id)}">${h(c.near.title)}</button></p>` : ''}<div class="rowb"><button class="bt dark" data-a="rnew:1"${off}>${ic('check')}<span>${rkt('Activer', 'Switch on')}</span></button>${btnS('rnew:', rkt('Garder en brouillon', 'Keep as a draft'))}</div>${off || c.spec.eff === 'guide' ? '' : `<small class="mut1">${rkt('Elle agira sur la suite, pas sur les fiches déjà là.', 'It acts on what comes next, not on the records already there.')}</small>`}</div>` : ''}</div>
  <footer><input class="in" id="kbt" maxlength="400" placeholder="${c ? rkt('Corriger ou compléter…', 'Correct or complete…') : rkt('Si…, alors…', 'If…, then…')}" aria-label="${rkt('Écrire la règle', 'Write the rule')}" autocomplete="off"><button class="ib dark" data-a="ksend" aria-label="${rkt('Envoyer', 'Send')}">${ic('arrow-up')}</button></footer>`;
  $('#kbt').value = said; $('.kml', e).scrollTop = 1e6; const f = foc && $(`[data-k="${CSS.escape(foc)}"],#${CSS.escape(foc)}`, e); f?.focus?.({ preventScroll: true });
}
async function rTell(text) {
  const k = RK; if (!text || k.busy) return; k.busy = true; $('#kbt').value = ''; rSay('me', text); drawRK();
  const r = await rAct('read', { text, ...(k.card ? { card: k.card } : {}) }); k.busy = false; if (RK !== k) return; if (!r.ok) return drawRK();
  if (r.did === 'nothing') { rSay('kaby', rkt('Je n’ai pas compris le cas ni l’action. Dis-le par exemple ainsi : « ', 'I understood neither the case nor the action. Say it like this, for example: “') + REX[APP.id][0][0] + rkt(' ».', '”.')); return drawRK(); }
  k.card = r.card;
  rSay('kaby', r.did === 'number' ? rkt('C’est changé. Voici le nouvel essai.', 'Changed. Here is the new trial.') : !r.card.spec.eff ? rkt('J’ai compris le cas. Que dois-je faire à ce moment-là ?', 'I understood the case. What must I do then?') : r.card.missing.length ? rkt('Il manque encore quelque chose pour l’activer.', 'Something is still missing to switch it on.') : rkt('Voici ce que j’ai compris. Tu peux tout changer ici.', 'Here is what I understood. You can change everything here.') + (r.by === 'grammar' ? rkt(' L’IA n’a pas donné de réponse sûre, je l’ai lue sans elle : vérifie chaque ligne.', ' The AI gave no reliable answer, so I read it without it: check each line.') : ''));
  drawRK();
}
/* a line changed by hand: in the exchange, or on the open rule (a draft changes at once, a rule that is on keeps its former version) */
async function rTweak(change, inK) {
  if (inK) { const k = RK, r = await rAct('tweak', { card: k.card, change }); if (r.ok && RK === k) k.card = r.card; return RK && drawRK(); }
  const r = await rAct('edit', { id: RP.id, change }); if (r.ok) RP.id = r.rule.id; await rAgain();
}
const rIn = el => !!el.closest('#kb1');

Object.assign(A, {
  rule: id => { if (RK) { RK = null; drawRK(); } const was = RP.id; RP.id = id; if (S.page !== 'rules') return go({ page: 'rules' }); draw(); if (!was) $('.pk')?.classList.add('new'); if ($('.pk')) $('.pk').scrollTop = 0; },
  rshut: () => { RP.id = null; draw(); }, rflt: k => { RP.f = k; draw(); }, rall: () => { RP.all = true; draw(); },
  /* said to Kaby in her window: she keeps a draft (`rule_draft`), which is read and switched on here. Without a chat, or by choice, the exchange below */
  radd: () => { if (typeof kaby !== 'function' || !kaby({ text: rkt('Écris cette règle : ', 'Write this rule: '), side: 'rule' })) A.rform(); },
  rform: () => { if (typeof kwShut === 'function') kwShut(); $('#toast').hidden = true; DOCK = null; RP.id = null; RK = { log: [], card: null }; rSay('kaby', rkt('Écris ta règle comme tu la dirais à un collègue. Je te montre ce que j’ai compris et ce qu’elle aurait changé, puis tu l’actives.', 'Write your rule as you would say it to a colleague. I show you what I understood and what it would have changed, then you switch it on.')); draw(); drawRK(); $('#kbt').focus({ preventScroll: true }); },
  rtry: (_, el) => rTell(el.textContent), reff: k => { rSay('kaby', rkt('Voici ce que j’ai compris. Tu peux tout changer ici.', 'Here is what I understood. You can change everything here.')); rTweak({ part: 'eff', value: k }, true); },
  rdrop: (i, el) => rTweak({ part: 'drop', i: +i }, rIn(el)), rwords: (_, el) => rTweak({ part: 'words' }, rIn(el)),
  rnew: async on => { const r = await rAct('create', { card: RK.card, active: !!on }); if (!r.ok) return; RK = null; drawRK(); await rAgain(); toast((on ? rkt('Règle active : ', 'Rule on: ') : rkt('Brouillon gardé : ', 'Draft kept: ')) + r.rule.title, async () => { await rAct('remove', { id: r.rule.id }); rAgain(); }); },
  ron: async () => { const r = await rAct('activate', { id: RP.id }); await rAgain(); if (r.ok) toast(rkt('Règle active : ', 'Rule on: ') + r.rule.title); },
  rback: async () => { await rAct('discard', { id: RP.id }); rAgain(); },
  rsw: async id => { const on = ruleOf(id)?.status !== 'active', r = await rAct(on ? 'resume' : 'pause', { id }); await rAgain(); if (r.ok) toast((on ? rkt('Règle active : ', 'Rule on: ') : rkt('Règle en pause : ', 'Rule paused: ')) + r.rule.title, async () => { await rAct(on ? 'pause' : 'resume', { id }); rAgain(); }); },
  rdone: async id => { const r = await rAct('done', { id }); await rAgain(); if (r.ok) toast(rkt('C’est noté', 'Noted'), async () => { await rAct('done', { id, undo: true }); rAgain(); }); },
  rmore: (_, el) => pop(el, mi('pencil', rkt('Renommer', 'Rename'), 'rname') + '<hr>' + mi('trash-2', rkt('Supprimer la règle', 'Delete the rule'), 'rdel'), { w: 210, right: 1 }),
  rname: () => { dlg(rkt('Renommer la règle', 'Rename the rule'), `<input class="in" id="rnm" maxlength="80" value="${h(ruleOf(RP.id).title)}" aria-label="${T('Name')}">`, btnS('rname2', T('Save'), 'dark'), 'sm'); $('#rnm').select(); },
  rname2: async () => { const title = $('#rnm').value.trim(); if (!title) return $('#rnm').focus(); A.close(); await rAct('rename', { id: RP.id, title }); rAgain(); },
  rdel: async () => { const id = RP.id, t = ruleOf(id).title, r = await rAct('remove', { id }); if (!r.ok) return; RP.id = null; await rAgain(); toast(rkt('Règle supprimée : ', 'Rule deleted: ') + t, async () => { await rAct('restore', { id }); rAgain(); }); },
  rout: a => { const i = a.indexOf('/'), on = a.slice(0, i), id = a.slice(i + 1), r = on !== 'deal' && BYKEY.contact && rowOf(BYKEY.contact, id); host('__KB_CRM_OPEN__')?.(on, r?.crm_ref || id); },
});

if (APP.rules) {
  const shut0 = A.kshut, send0 = A.ksend, dock0 = openDock;
  A.kshut = () => { if (!RK) return shut0(); RK = null; drawRK(); }; A.ksend = () => RK ? rTell($('#kbt').value.trim()) : send0(); openDock = (...a) => { RK = null; dock0(...a); };
  /* a write that a rule prevents: nothing was saved, what was typed stays on screen (model.js, refused) */
  PARTS.ruled = r => { $('#toast').hidden = true; dlg(rkt('Une règle l’empêche', 'A rule prevents it'), `<p class="kph">${h(r.rule.phrase)}</p><p>${rkt(`Rien n’a été enregistré. Tu peux corriger la fiche, ou mettre la règle « ${h(r.rule.title)} » en pause dans le menu Règles.`, `Nothing was saved. You can correct the record, or pause the rule “${h(r.rule.title)}” in the Rules menu.`)}</p>`, btnS('rsee:' + r.rule.id, rkt('Voir la règle', 'See the rule')) + btnS('close', rkt('Compris', 'Understood'), 'dark'), 'sm'); readRules(); };
  A.rsee = id => { A.close(); A.rule(id); };
  /* on a record: what the rules left to do on it, and those that watch it */
  APP.rules.forEach(k => { const t0 = PARTS.tail[k]; PARTS.tail[k] = (d, r) => {
    const id = real(r.name), todo = rTodo().filter(x => x.on === k && x.record === id), l = (RP.rules || []).filter(x => x.status === 'active' && x.card.spec.on === k && x.card.spec.eff !== 'guide' && x.card.spec.ev !== 'install');
    return (todo.length ? sect(rkt('À faire', 'To do'), rRuns(todo.slice(0, 5), 1)) : '') + (t0?.(d, r) || '') + (l.length ? sect(rkt('Règles', 'Rules'), `<div class="rl rs">${l.slice(0, 4).map(x => `<button data-a="rule:${h(x.id)}">${effI(x.card.spec.eff, 15)}<span>${h(x.title)}<small>${h(x.card.phrase)}</small></span></button>`).join('')}</div>${l.length > 4 ? `<button class="lk2" data-a="nav:rules">${rkt('Toutes les règles', 'All the rules')}</button>` : ''}`) : '');
  }; });
  document.addEventListener('input', e => { if (e.target.id === 'rq') { RP.q = e.target.value; draw(); } });
  document.addEventListener('change', e => {
    const k = e.target.dataset?.rc; if (!k) return; const [part, i] = k.split('|'), v = e.target.value, inK = rIn(e.target);
    if (part === 'text') { const id = RP.id; if (v.trim() && v.trim() !== (ruleOf(id)?.pending || ruleOf(id)?.card)?.phrase) rAct('edit', { id, text: v }).then(rAgain); else draw(); return; }
    if (part === 'v' && (v === '' || !(+v >= 0))) { toast(rkt('Écris un nombre positif.', 'Write a positive number.')); return inK ? drawRK() : draw(); }
    rTweak({ part, value: part === 'v' ? +v : v, ...(i === undefined ? {} : { i: +i }) }, inK);
  });
  document.addEventListener('keydown', e => {
    if (RK && e.key === 'Enter' && e.target.id === 'kbt') { e.preventDefault(); A.ksend(); } else if (RK && e.key === 'Escape' && e.target.closest?.('#kb1')) { e.stopPropagation(); A.kshut(); }
    else if (e.key === 'Enter' && e.target.id === 'rnm') A.rname2(); else if (e.key === 'Enter' && e.target.matches?.('.rph,.ract')) { e.preventDefault(); e.target.blur(); }
    else if (S.page === 'rules' && RP.id && e.key === 'Escape' && !popAt && !$('#dlg').open) { e.preventDefault(); A.rshut(); }
  }, true);
  document.addEventListener('click', e => { if (S.page === 'rules' && RP.id && !popAt && !$('#dlg').open && e.target.isConnected && e.target.closest('#main') && !e.target.closest('.pk,[data-a]') && !downAt?.closest?.('.pk')) A.rshut(); });
  /* the first look makes the page ready (the host puts the module in the base); leaving the page closes what was open on it */
  let onPage = false, OPENED = false;
  PARTS.after.push(() => { const on = S.page === 'rules'; if (on === onPage) return; onPage = on; if (!on) { RP.id = null; if (RK) { RK = null; drawRK(); } return; } readRules(OPENED ? 'list' : 'open').then(news => { OPENED = true; if (news) draw(); }); });
  setTimeout(() => readRules().then(n => n && S.dt && !typing() && draw()), 500);
  setInterval(async () => { if (document.visibilityState !== 'hidden' && !RK && await readRules() && !typing()) draw(); }, 12000);
}
