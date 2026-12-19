// kybernos-guard: requests so plain that no model is needed to understand them: « scroll down », « onglet suivant », « press Refresh in Notes », « écris "Bonjour" dans le champ Message ».
//
// The WHOLE message has to be one of these sentences (or up to four, joined by « and », « then », « puis »): one word too many and the model gets it, as before. What comes out is an ordinary
// call of `computer_do`, so the guard's rules, its cards, its budget and Stop apply unchanged. A button or a field has to be in the window under exactly these words, and only once.
const APP = /^(?<rest>.*)\s+(?:in|on|dans|sur)\s+(?:(?:the|l['’]app(?:lication)?|the\s+app|app)\s+)?(?<app>\p{Lu}[\p{L}\p{N} .&+-]{0,40}?|[\w-]+(?:\.[\w-]+){2,})(?:\s+app)?$/u
const POLITE = /^(?:(?:please|kaby|stp|svp|s['’]il te pla[iî]t)[\s,]+)+|[\s,]+(?:please|stp|svp|s['’]il te pla[iî]t)$/giu
const KEYS = [
  [/^(?:scroll|page) down|^(?:défile|descends|scrolle)(?: vers le bas| en bas)?$/iu, 'PageDown', { en: 'Scrolled down', fr: 'Défilé vers le bas' }],
  [/^(?:scroll|page) up$|^(?:remonte|(?:défile|scrolle) (?:vers le haut|en haut))$/iu, 'PageUp', { en: 'Scrolled up', fr: 'Remonté' }],
  [/^(?:go to (?:the )?)?next tab$|^(?:(?:passe à )?l['’])?onglet suivant$/iu, 'ctrl+Tab', { en: 'Next tab', fr: 'Onglet suivant' }],
  [/^(?:go to (?:the )?)?previous tab$|^(?:(?:reviens à )?l['’])?onglet précédent$/iu, 'ctrl+shift+Tab', { en: 'Previous tab', fr: 'Onglet précédent' }],
  [/^close (?:the |this )?(?:window|tab)$|^ferme (?:la |cette |l['’]|cet )?(?:fenêtre|onglet)$/iu, 'cmd+w', { en: 'Closed', fr: 'Fermé' }]
]
const WRITE = /^(?:write|type|put|enter|écris|mets|saisis)\s+(?:"(?<a>[^"]{1,500})"|“(?<b>[^”]{1,500})”|«\s*(?<c>[^»]{1,500}?)\s*»)\s+(?:in|into|dans)\s+(?:the\s+|le\s+(?:champ\s+)?|la\s+|champ\s+)?(?<field>[\p{L}\p{N} -]{1,40}?)(?:\s+field)?$/iu
const PRESS = /^(?:press|click|click on|push|appuie sur|clique sur|clique|presse)\s+(?:the\s+|le\s+(?:bouton\s+)?|la\s+|bouton\s+)?["“«]?\s*(?<button>[\p{L}\p{N} -]{1,40}?)\s*["”»]?(?:\s+button)?$/iu
const FRENCH = /^(?:défile|descends|scrolle|remonte|passe|reviens|l['’]onglet|onglet|ferme|écris|mets|saisis|appuie|clique|presse)/iu
const UNSURE = /(?<!\p{L})(?:and|then|twice|times|until|if|not|et|puis|fois|jusqu|si|pas|all|every|tous|toutes|chaque)(?!\p{L})/iu // a word that says more than the name of a button

/** The clauses of a message, cut outside quotes. */
const clauses = (message) => {
  const kept = []
  const bare = message.replace(/"[^"]*"|“[^”]*”|«[^»]*»/g, (q) => '\u0001' + (kept.push(q) - 1) + '\u0001')
  return bare.split(/\s*,?\s+(?:and then|then|and|et puis|puis|et)\s+|\s*;\s*/iu).map((c) => c.replace(/\u0001(\d+)\u0001/g, (_, n) => kept[Number(n)]).trim())
}

/** { app, steps, french, says } for a message made only of such sentences, or null. `app` is undefined when it names none. */
export function instantRequest (message) {
  let text = String(message || '').trim().replace(/[.!]+$/, '').replace(POLITE, '').trim()
  if (text === '' || text.length > 700 || /[\r\n?{}]/.test(text)) return null
  let app
  const tail = APP.exec(text)
  if (tail !== null && !/["”»]/.test(tail.groups.app)) { const cut = tail.groups.rest; if (readAll(cut) !== null) { app = tail.groups.app.trim(); text = cut } }
  const all = readAll(text)
  return all === null ? null : { app, french: FRENCH.test(text), ...all }
}
function readAll (text) {
  const parts = clauses(text)
  if (parts.length > 4) return null
  const steps = [], says = []
  for (const part of parts) {
    const key = KEYS.find(([form]) => { const m = form.exec(part); return m !== null && m[0].length === part.length })
    if (key !== undefined) { if (parts.length > 1) return null; steps.push({ do: 'key', key: key[1] }); says.push(key[2]); continue }
    const w = WRITE.exec(part)
    if (w !== null && !UNSURE.test(w.groups.field)) {
      const { a, b, c, field } = w.groups
      steps.push({ do: 'set', target: field, text: a ?? b ?? c, role: 'field' }); says.push({ en: 'text written in ' + field, fr: 'texte écrit dans ' + field }); continue
    }
    const p = PRESS.exec(part)
    if (p === null || UNSURE.test(p.groups.button)) return null
    steps.push({ do: 'click', target: p.groups.button }); says.push({ en: p.groups.button + ' pressed', fr: 'appui sur ' + p.groups.button })
  }
  return { steps, says }
}

/** The sentence that ends the answer. */
export const instantSentence = ({ french, says }, app) => { const t = says.map((s) => s[french ? 'fr' : 'en']).join(', '); return t[0].toUpperCase() + t.slice(1) + (french ? ' dans ' : ' in ') + app + '.' }

/** The bundle id of the application in front, from `lsappinfo info -only bundleid`; '' for one that has none (a program without a bundle), null when the answer is not one. */
export const readFront = (text) => (/bundleID="([^"]*)"/i.exec(text) || [])[1] ?? (/bundleID=\[ NULL \]/i.test(text) ? '' : null)
/** For how long nobody has touched the keyboard or the mouse, in ms, from `ioreg`; null when the answer is not one. */
export const readIdle = (text) => { const ns = (/"HIDIdleTime" = (\d+)/.exec(text) || [])[1]; return ns === undefined ? null : Math.floor(Number(ns) / 1e6) }
/** The applications of `lsappinfo list` that have a Dock icon: { name, bundleId }. About 10 ms, where the driver's own list takes about half a second (2026-12-19). */
export const readRunning = (text) => String(text).split(/^\s*\d+\) /m).slice(1).filter((x) => /\stype="Foreground"/.test(x)).map((x) => ({ name: (/^"([^"]*)"/.exec(x) || [])[1] || '', bundleId: (/bundleID="([^"]*)"/.exec(x) || [])[1] || '' })).filter((a) => a.name !== '' && a.bundleId !== '')
