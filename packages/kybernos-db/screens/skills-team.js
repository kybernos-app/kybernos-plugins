/* kybernos-db screens: what the members of the team propose, for the administrator who answers. A proposal waits in « To Approve » of the Skills app with what Kaby asks for; its record shows every file it
   would copy, and what changes, before the answer. skills.html loads this file before skills.js, whose names are read when something is drawn. Routes: kybernos-cloud, `/team/skills*`
   (docs/dev/team-skills-contract.md). A proposal is never edited here: it is approved as it is, or refused with a word for the person who sent it. */
const stT = (fr, en) => LANG === 'fr' ? fr : en;
const teamAdmin = () => ['owner', 'admin'].includes(SK.team?.role);
/* what is read of the team besides the approved skills: what waits for an administrator. A list that does not answer keeps what was there and says why */
async function readQueue() { if (!teamAdmin()) { SK.queue = []; SK.queueBad = null; return; } const r = await call('GET', CLOUD + 'team/skills' + params({ view: 'proposed', limit: 200 })); SK.queueBad = r.ok ? null : r; if (r.ok) SK.queue = r.skills.filter(x => x.status === 'proposed'); }
const queueRows = () => SK.queue.map(t => mk('team_' + t.id, t.proposedAt, { title: nice(t.name), kind: opt('ask', 'kind', 'team'), k: 'team', src: t.proposedName || stT('un membre', 'a member'), score: '', when: iso(t.proposedAt), skill: t.name, desc: t.description, q: t }));
/* the answer the team gave to my last proposal of this skill, when it was a refusal */
const refusedOf = n => { const l = SK.mine.filter(x => x.name === n).sort((a, b) => new Date(b.proposedAt) - new Date(a.proposedAt))[0]; return l?.status === 'rejected' ? l : null; };

/* the files of a proposal, next to those of the approved version it would replace */
async function openProposal(t) {
  if (SK.props.has(t.id)) return; SK.props.set(t.id, { wait: true });
  const item = id => call('GET', CLOUD + 'team/skills/item' + params({ id })), [a, b] = await Promise.all([item(t.id), t.replaces == null ? null : item(t.replaces)]);
  SK.props.set(t.id, a.ok && Array.isArray(a.skill.files) ? { files: a.skill.files, base: b?.ok && Array.isArray(b.skill.files) ? b.skill.files : null, hidden: a.skill.hidden === true, check: a.skill.check || null } : { bad: a });
  if (S.dt === K('ask').name && S.name === 'team_' + t.id) draw();
}
/* line by line, `[' ' | '-' | '+', text]`; null when the two texts are too long to compare */
function linesBetween(was, now) {
  const a = String(was).split('\n'), b = String(now).split('\n'); let i = 0, j = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const x = a.slice(i, a.length - j), y = b.slice(i, b.length - j), w = y.length + 1; if (x.length * y.length > 4e6) return null;
  const t = new Uint32Array((x.length + 1) * w); for (let p = x.length - 1; p >= 0; p--) for (let q = y.length - 1; q >= 0; q--) t[p * w + q] = x[p] === y[q] ? t[(p + 1) * w + q + 1] + 1 : Math.max(t[(p + 1) * w + q], t[p * w + q + 1]);
  const out = a.slice(0, i).map(l => [' ', l]); let p = 0, q = 0; while (p < x.length || q < y.length) { if (p < x.length && q < y.length && x[p] === y[q]) { out.push([' ', x[p]]); p++; q++; } else if (q >= y.length || (p < x.length && t[(p + 1) * w + q] >= t[p * w + q + 1])) out.push(['-', x[p++]]); else out.push(['+', y[q++]]); }
  return [...out, ...a.slice(a.length - j).map(l => [' ', l])];
}
/* the lines that changed, with three around each; what is left out is said */
function diffOf(was, now) {
  const l = linesBetween(was, now); if (!l) return nt(stT('Trop long pour une comparaison ligne à ligne. Voici le nouveau texte.', 'Too long to compare line by line. Here is the new text.')) + `<pre class="raw">${h(now)}</pre>`;
  const near = l.map((_, i) => l.slice(Math.max(0, i - 3), i + 4).some(x => x[0] !== ' ')); let gap = 0, s = ''; const skip = () => { if (gap) s += `<i>${h(plu(gap, stT('ligne identique', 'unchanged line'), stT('lignes identiques', 'unchanged lines')))}</i>`; gap = 0; };
  l.forEach(([k, t], i) => { if (!near[i]) { gap++; return; } skip(); s += k === ' ' ? `<span>  ${h(t)}</span>` : k === '+' ? `<ins>+ ${h(t)}</ins>` : `<del>- ${h(t)}</del>`; }); skip(); return `<pre class="raw df">${s}</pre>`;
}
const isScript = f => /\.(sh|bash|zsh|fish|py|js|mjs|cjs|ts|rb|pl|php|ps1|bat|cmd)$/i.test(f.path) || /^scripts?\//i.test(f.path) || String(f.content).startsWith('#!');
function teamPage(a) {
  const q = a.q, x = SK.props.get(q.id) || { wait: true }, up = q.replaces != null, files = x.files || [], old = p => x.base?.find(f => f.path === p), st = f => !x.base ? '' : !old(f.path) ? 'new' : old(f.path).content === f.content ? 'same' : 'changed';
  const list = [...files.map(f => [f, st(f)]), ...(x.base || []).filter(f => !files.some(y => y.path === f.path)).map(f => [f, 'gone'])], first = list.find(l => ['changed', 'new', 'gone'].includes(l[1])) || list.find(l => l[0].path === 'SKILL.md') || list[0], scripts = files.filter(isScript), c = x.check;
  const word = { new: [stT('Nouveau', 'New'), 'green'], changed: [stT('Modifié', 'Changed'), 'orange'], gone: [stT('Supprimé', 'Removed'), 'red'], same: [stT('Identique', 'Unchanged'), 'gray'] };
  const verdict = { clean: stT('Aucun passage ne cherche à détourner un agent', 'No passage tries to turn an agent away'), doubtful: stT('Un passage est à relire', 'A passage needs a read'), refused: stT('Un passage cherche à détourner un agent', 'A passage tries to turn an agent away'), unchecked: stT('Contrôlé par des règles fixes seulement, sans IA', 'Checked by fixed rules only, without AI') };
  const ok = !!x.files, dis = ok ? '' : ' dis';
  return { bar: '', body: `<div class="fw one"><div class="fb"><section class="fs"><div class="skh">${tileI(a.skill, 24, 'big')}<div class="skn"><b>${up ? stT(`Une mise à jour de « ${h(a.title)} »`, `An update of “${h(a.title)}”`) : stT('Un nouveau skill pour l’équipe', 'A new skill for the team')}</b><small>${h(a.desc)}</small></div></div>
  <p class="sklead">${stT('Proposé par ', 'Proposed by ')}${h(a.src)}${a._c ? ', ' + h(agoL(a._c)) : ''}.${q.note ? ` ${stT('Son mot :', 'Their word:')} “${h(q.note)}”` : ''}</p>
  <div class="mm">${b1('yes', stT('Approuver pour l’équipe', 'Approve for the team'), 'dark' + dis, 'check')}${b1('no', stT('Refuser…', 'Refuse…'), 'soft' + dis)}</div>${nt(up ? stT('Approuver remplace la version que les membres installent aujourd’hui. Ceux qui l’ont déjà verront « Mettre à jour ».', 'Approving replaces the version members install today. Those who have it will see “Update”.') : stT('Une fois approuvé, chaque membre peut l’installer, et ses agents le suivront.', 'Once approved, every member can install it, and their agents will follow it.'))}</section>
  ${x.hidden ? ban(`<b>${stT('Des caractères invisibles sont dans ces fichiers.', 'Invisible characters are in these files.')}</b> ${stT('Tu ne peux pas tout lire ici. Refuse ce skill : il ne pourrait pas être installé.', 'You cannot read everything here. Refuse this skill: it could not be installed.')}`, '', 'triangle-alert') : ''}
  ${sect(up && x.base ? stT('Ce qui change', 'What Changes') : stT('Ce qui sera copié', 'What Gets Copied'), x.wait ? nt(T('Loading…')) : x.bad ? nt(h(sayS(x.bad))) + b1('tagain', T('Try again')) : (up && !x.base ? nt(stT('La version approuvée n’a pas pu être lue : le texte est montré en entier.', 'The approved version could not be read: the whole text is shown.')) : '') + list.map(l => { const [f, s] = l; return `<details class="dt1"${l === first ? ' open' : ''}><summary>${ic(isScript(f) ? 'triangle-alert' : 'file', 16)}<span><code>${h(f.path)}</code></span>${s ? `<b class="bd ${word[s][1]}">${word[s][0]}</b>` : ''}${ic('chevron-down', 15)}</summary><div class="mt2">${s === 'changed' ? diffOf(old(f.path).content, f.content) : `<pre class="raw">${h(f.content)}</pre>`}</div></details>`; }).join(''))}
  ${ok ? sect(stT('Contrôles', 'Checks'), `<ul class="ck1">${x.hidden ? '' : okL(stT('Aucun mot de passe ni clé, vérifié par le serveur', 'No password or key, checked by the server'), true)}${scripts.length ? okL(stT('Contient un programme : ', 'Holds a program: ') + h(scripts.map(f => f.path).join(', ')), false) : okL(stT('Du texte seulement, aucun programme', 'Text only, no program'), true)}${c ? okL(verdict[c.verdict] || verdict.unchecked, c.verdict === 'clean') : ''}</ul>${(c?.findings || []).map(f => `<div class="try2"><small>${h([f.file, f.by === 'model' ? stT('trouvé par une IA', 'found by an AI') : stT('trouvé par une règle', 'found by a rule')].filter(Boolean).join(', '))}</small><p>“${h(f.quote)}”</p>${f.why ? `<small>${h(f.why)}</small>` : ''}</div>`).join('')}`) : ''}</div></div>` };
}
async function teamAnswer(decision, note) {
  const a = S.draft, q = a.q, r = await act1(() => call('POST', CLOUD + 'team/skills/review', { id: q.id, decision, ...(note ? { note } : {}) })); SK.props.delete(q.id); await readShelves();
  if (!r) { follow(); return draw(); } nextAsk((decision === 'approve' ? stT('Approuvé pour l’équipe : ', 'Approved for the team: ') : stT('Refusé : ', 'Refused: ')) + a.title);
}
const teamReady = () => { const x = SK.props.get(S.draft.q.id); if (!x?.files) toast(stT('Les fichiers ne sont pas encore lus', 'The files are not read yet')); return !!x?.files; };
const teamYes = () => { if (teamReady()) teamAnswer('approve'); };
const teamNo = () => { if (teamReady()) dlg(stT('Refuser cette proposition', 'Refuse This Proposal'), `<label class="fd"><span class="lb">${stT('Pourquoi ? La personne qui l’a proposée le lira.', 'Why? The person who proposed it will read it.')}</span><textarea class="in" id="tnote" maxlength="280" rows="3"></textarea></label>`, b1('close', T('Cancel')) + b1('tno', stT('Refuser', 'Refuse'), 'dark'), 'sm'); };
A.tno = () => { const note = $('#tnote').value.trim(); A.close(); teamAnswer('reject', note); };
A.tagain = () => { SK.props.delete(S.draft.q.id); openProposal(S.draft.q); draw(); };
/* an approved skill the team no longer wants */
A.tretire = () => dlg(stT('Retirer de l’équipe', 'Take off the Team'), `<p>${stT(`Retirer « ${h(S.draft.title)} » ? Ceux qui l’ont installé gardent leur copie, et personne d’autre ne pourra l’installer.`, `Take off “${h(S.draft.title)}”? Those who installed it keep their copy, and nobody else can install it.`)}</p>`, b1('close', T('Cancel')) + b1('tret2', stT('Retirer', 'Take off'), 'dark'), 'sm');
A.tret2 = async () => { const r = S.draft; A.close(); if (!await act1(() => call('POST', CLOUD + 'team/skills/retire', { id: r.tid }), r.title + stT(' est retiré de l’équipe', ' is off the team'))) return; await readShelves(); go({ dt: K('catalog').name }, 1); };
