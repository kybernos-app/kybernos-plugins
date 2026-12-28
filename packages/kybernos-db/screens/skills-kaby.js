/* kybernos-db screens: what the Skills app asks Kaby. Writing, importing and changing a skill open the window of Kaby (kaby.js) with the first words in its message box: the chat does the work with the tools of
   kybernos-skills (skill_propose, skill_find, skill_install, skill_change), and what it asks for comes back here, under « To approve ». Without that window (an older core, the page alone), a new chat gets the words. */
const kfe = (fr, en) => fe(fr, en);
const kLine = (text, a = '', label = '') => `<p>${text}${a ? ` <button class="lk2" data-a="${h(a)}">${label}</button>` : ''}</p>`;
let KNEW = null; // what Kaby has just asked for, said above the chat until it is read
Object.assign(SIDES, {
  snew: () => kLine(kfe('Raconte ce que tu refais souvent, ou donne un exemple, puis envoie. Kaby laisse le skill dans « À valider ».', 'Tell what you do over and over, or give an example, then send. Kaby leaves the skill under “To approve”.'), 'byhand', kfe('L’écrire à la main', 'Write it by hand')),
  simp: () => kLine(kfe('Colle un lien GitHub, ou dis ce que tu cherches, puis envoie. Rien n’est installé avant ton accord.', 'Paste a GitHub link, or say what you look for, then send. Nothing is installed before your yes.'), 'nav:' + K('catalog').name, kfe('Choisir dans le catalogue', 'Choose in the catalogue')),
  sedit: () => kLine(kfe('Dis ce qu’il faut changer, puis envoie. Tu verras la différence avant de l’accepter.', 'Say what should change, then send. You will see the difference before you accept it.')),
  sready: () => KNEW && rec('ask', KNEW) ? kLine(kfe(`« ${h(rec('ask', KNEW).title)} » attend ta réponse.`, `“${h(rec('ask', KNEW).title)}” waits for your answer.`), to1('ask', KNEW), kfe('Relire', 'Read it')) : '',
});
const toKaby = (side, text) => { if (S.dirty && S.name && S.name !== '*') return toast(kfe('Enregistre d’abord tes changements', 'Save your changes first')); if (!kaby({ side, text })) askKaby(text); };
Object.assign(A, {
  knew: () => toKaby('snew', kfe('Crée un skill avec moi. Ce que je refais souvent : ', 'Make a skill with me. What I do over and over: ')),
  kimp: () => toKaby('simp', kfe('Importe un skill de GitHub. Le lien, ou ce que je cherche : ', 'Import a skill from GitHub. The link, or what I look for: ')),
  kedit: () => { const r = live(); if (!r) return; if (lock(r)) return A.dup2(1); toKaby('sedit', kfe(`Modifie mon skill « ${r.title} » (${r.name}) : `, `Change my skill “${r.title}” (${r.name}): `)); },
  /* what the person asked for several times: the sentence Kaby wrote about it starts the message */
  kwhat: id => { const f = SK.seen.find(x => x.id === id); if (!f) return; call('POST', HERE + 'learned/notice/answer', { id, answer: 'yes' }); toKaby('snew', kfe('Crée un skill avec moi. Ce que je refais souvent : ', 'Make a skill with me. What I do over and over: ') + f.label); },
});
/* while the window is open, what Kaby asks for shows here within seconds */
const kHeard = was => { const n = K('ask').rows.find(a => a.k !== 'team' && !was.has(a.name)); if (!n || !KW.open || KW.ask || BR) return; KNEW = n.name; KW.side = 'sready'; drawKw(); };
