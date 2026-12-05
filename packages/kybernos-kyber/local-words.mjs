// What the person's own bots say, in French for a French-speaking sender and English otherwise, and how a long answer is cut. Shared by Telegram and WhatsApp.
const CHUNK = 4000

/** The bot's words, French for a French-speaking sender, English otherwise. */
export const WORDS = {
  claimed: ['C’est relié. Je suis Kaby, sur ton ordinateur : écris-moi ici. Je réponds tant que ton ordinateur est allumé et Kybernos ouvert.', 'Linked. I am Kaby, on your computer: write to me here. I answer while your computer is on and Kybernos is open.'],
  notOwner: ['Ce bot répond seulement à son propriétaire.', 'This bot only answers its owner.'],
  needStart: ['Écris /start pour relier ce bot à ton Kaby.', 'Write /start to link this bot to your Kaby.'],
  fresh: ['Nouvelle conversation.', 'New conversation.'],
  approval: ['J’attends ton accord sur l’écran de Kybernos, sur ton ordinateur.', 'I am waiting for your OK on the Kybernos screen, on your computer.'],
  question: ['J’ai une question pour toi sur l’écran de Kybernos, sur ton ordinateur.', 'I have a question for you on the Kybernos screen, on your computer.'],
  long: ['C’est long : je continue, et je t’écris quand c’est fini.', 'This is taking a while: I keep going and will write when it is done.'],
  failed: ['Je n’ai pas pu répondre ({why}). Réessaie dans un moment.', 'I could not answer ({why}). Try again in a moment.'],
  unavailable: ['Kybernos n’est pas prêt sur ton ordinateur. Réessaie dans un moment.', 'Kybernos is not ready on your computer. Try again in a moment.'],
  textOnly: ['Pour l’instant, je ne lis que le texte.', 'For now I only read text.'],
  waClaimed: ['C’est relié. Je suis Kaby, sur ton ordinateur : écris-moi ici. Je réponds tant que ton ordinateur est allumé et Kybernos ouvert.', 'Linked. I am Kaby, on your computer: write to me here. I answer while your computer is on and Kybernos is open.'],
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
