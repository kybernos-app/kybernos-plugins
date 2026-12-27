// What the person's own bots say, in French for a French-speaking sender and English otherwise, and how a long answer is cut. Shared by Telegram and WhatsApp.
const CHUNK = 4000

/** The bot's words, French for a French-speaking sender, English otherwise. */
export const WORDS = {
  claimed: ['C’est relié. Je suis {name}, sur ton ordinateur : écris-moi ici. Je réponds tant que ton ordinateur est allumé et Kybernos ouvert.', 'Linked. I am {name}, on your computer: write to me here. I answer while your computer is on and Kybernos is open.'],
  notOwner: ['Ce bot répond seulement à son propriétaire.', 'This bot only answers its owner.'],
  needStart: ['Écris /start pour relier ce bot à {name}.', 'Write /start to link this bot to {name}.'],
  fresh: ['Nouvelle conversation.', 'New conversation.'],
  approval: ['J’attends ton accord sur l’écran de Kybernos, sur ton ordinateur.', 'I am waiting for your OK on the Kybernos screen, on your computer.'],
  question: ['J’ai une question pour toi sur l’écran de Kybernos, sur ton ordinateur.', 'I have a question for you on the Kybernos screen, on your computer.'],
  long: ['C’est long : je continue, et je t’écris quand c’est fini.', 'This is taking a while: I keep going and will write when it is done.'],
  failed: ['Je n’ai pas pu répondre ({why}). Réessaie dans un moment.', 'I could not answer ({why}). Try again in a moment.'],
  unavailable: ['Kybernos n’est pas prêt sur ton ordinateur. Réessaie dans un moment.', 'Kybernos is not ready on your computer. Try again in a moment.'],
  paused: ['{name} est en pause. Tu peux relancer cet agent dans Kybernos.', '{name} is paused. You can start this agent again in Kybernos.'],
  nobody: ['{name} n’a pas de responsable humain, donc il ne fait rien. Tu peux en choisir un dans Kybernos.', '{name} has no human manager, so it does nothing. You can choose one in Kybernos.'],
  spent: ['{name} a utilisé son budget du mois. Tu peux le changer dans Kybernos.', '{name} has used its budget for this month. You can change it in Kybernos.'],
  textOnly: ['Pour l’instant, je ne lis que le texte.', 'For now I only read text.'],
  waClaimed: ['C’est relié. Je suis {name}, sur ton ordinateur : écris-moi ici. Je réponds tant que ton ordinateur est allumé et Kybernos ouvert.', 'Linked. I am {name}, on your computer: write to me here. I answer while your computer is on and Kybernos is open.'],
}
export const say = (key, lang, vars) => {
  const pair = WORDS[key]
  let s = /^fr/i.test(String(lang || '')) ? pair[0] : pair[1]
  for (const k of Object.keys(vars || {})) s = s.split('{' + k + '}').join(String(vars[k]))
  return s
}

/** Splits a long answer into messages of at most 4000 characters, on a line break when one is near. */
export function chunks (text) {
  const out = []
  let rest = String(text)
  while (rest.length > CHUNK) {
    let cut = rest.lastIndexOf('\n', CHUNK)
    if (cut < CHUNK / 2) cut = CHUNK
    out.push(rest.slice(0, cut))
    rest = rest.slice(cut).replace(/^\n+/, '')
  }
  if (rest.trim() !== '') out.push(rest)
  return out
}

/** What the agent is told with each message from a phone: answer like a chat, not like a document. Kept short: it is part of the conversation. */
export const BRIEF = '[From {app} on the phone. Reply briefly, like a chat message: a few short lines, no headings, no tables.]'

const BUBBLE = 350
const BUBBLES_MAX = 6
/** Markdown a phone shows as raw signs: bold and heading marks go, the words stay. Code fences are left as they are. */
const plain = (p) => p.startsWith('```') ? p : p.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/^#{1,6}\s+/gm, '')
/**
 * An answer cut into a few short messages, the way a person writes in a chat: one paragraph per message, short neighbours joined up to about 350 characters, a code block
 * never cut in two, at most six messages (the rest joined in the last one), none longer than Telegram's limit.
 */
export function bubbles (text) {
  const paras = []
  let cur = []
  let fence = false
  for (const line of String(text).replace(/\r\n/g, '\n').split('\n')) {
    if (/^\s*```/.test(line)) fence = !fence
    if (!fence && line.trim() === '' && !/^\s*```/.test(line)) { if (cur.length > 0) { paras.push(cur.join('\n')); cur = [] } continue }
    cur.push(line)
  }
  if (cur.length > 0) paras.push(cur.join('\n'))
  const joined = []
  for (const p of paras.map((x) => plain(x.trim())).filter((x) => x !== '')) {
    const last = joined.length - 1
    if (last >= 0 && joined[last].length + p.length + 2 <= BUBBLE && !p.startsWith('```') && !joined[last].startsWith('```')) joined[last] += '\n\n' + p
    else joined.push(p)
  }
  if (joined.length > BUBBLES_MAX) joined.splice(BUBBLES_MAX - 1, joined.length, joined.slice(BUBBLES_MAX - 1).join('\n\n'))
  return joined.flatMap((b) => chunks(b))
}
