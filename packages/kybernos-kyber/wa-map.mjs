// What the WhatsApp child keeps of a message: pure, so it is tested without WhatsApp. Only a plain text (with the words it answers, if any) or a reaction of a one-to-one chat is kept; a group, a status, a picture
// (even with a caption), a sticker or a poll is not, and nothing is answered for it. Wrappers WhatsApp puts around a text (disappearing, view once) are looked through by
// `normalize` (Baileys' normalizeMessageContent, handed in).

/** A one-to-one chat: a phone number's address or a `lid`. Never a group (@g.us), a status, a broadcast or a newsletter. */
export const oneToOne = (jid) => typeof jid === 'string' && /^[0-9]{5,20}(:[0-9]+)?@(s\.whatsapp\.net|lid)$/.test(jid)

/** `{ id, chat, alt, text, fromMe }` or null. `chat` is where to answer; `alt` the other address WhatsApp sometimes gives for the same person. */
export function mapText (message, normalize = (m) => m) {
  const key = message !== null && typeof message === 'object' ? message.key : null
  if (key === null || key === undefined || typeof key.id !== 'string' || key.id === '' || !oneToOne(key.remoteJid)) return null
  let content = null
  try { content = normalize(message.message) } catch (e) { content = null }
  const text = typeof content?.conversation === 'string' ? content.conversation
    : typeof content?.extendedTextMessage?.text === 'string' ? content.extendedTextMessage.text : null
  if (text === null || text.trim() === '') return null
  // A message that answers another one (WhatsApp's « Reply ») carries the words it answers.
  const q = content?.extendedTextMessage?.contextInfo?.quotedMessage
  const quoted = typeof q?.conversation === 'string' ? q.conversation : typeof q?.extendedTextMessage?.text === 'string' ? q.extendedTextMessage.text : ''
  return { id: key.id, chat: key.remoteJid, alt: oneToOne(key.remoteJidAlt) ? key.remoteJidAlt : null, text, quoted, fromMe: key.fromMe === true }
}

/** A reaction in a one-to-one chat: `{ chat, alt, fromMe, target, emoji }` (`target` the id of the message it is under; an empty emoji takes a reaction back), or null. */
export function mapReaction (message, normalize = (m) => m) {
  const key = message !== null && typeof message === 'object' ? message.key : null
  if (key === null || key === undefined || !oneToOne(key.remoteJid)) return null
  let content = null
  try { content = normalize(message.message) } catch (e) { content = null }
  const r = content?.reactionMessage
  if (r === null || typeof r !== 'object' || typeof r.key?.id !== 'string' || r.key.id === '' || typeof r.text !== 'string') return null
  return { chat: key.remoteJid, alt: oneToOne(key.remoteJidAlt) ? key.remoteJidAlt : null, fromMe: key.fromMe === true, target: r.key.id, emoji: r.text }
}
