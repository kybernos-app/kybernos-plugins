// kybernos-call: what a spoken yes is, and what it may allow (voice-consent.mjs).   node packages/kybernos-call/test-voice-consent.mjs
import assert from 'node:assert/strict'
import { heard, mayBeSpoken, spokenOf } from './voice-consent.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

for (const s of ['Oui', 'oui.', 'Oui, vas-y !', 'Ok', 'D’accord', "D'accord", 'Envoie-le', 'C’est bon', 'Oui oui', 'Oui, s’il te plaît', 'Yes, send it.', 'Sure', 'Go ahead', 'Oui Kaby, envoie', 'نعم']) assert.equal(heard(s), 'yes', s)
for (const s of ['Non', 'non merci', 'Annule', 'Stop !', 'No', 'Cancel it', 'Non, attends', 'N’envoie pas', 'Don’t send it', 'Surtout pas', 'لا']) assert.equal(heard(s), 'no', s)
ok('a plain yes and a plain no are heard, with politeness, accents and punctuation')

for (const s of ['', '   ', 'Oui mais change l’heure', 'Oui ou non ?', 'oui non', 'Dis-lui oui', 'Yes but later', 'ok et supprime le reste', 'Qu’est-ce que tu as dit ?', 'oui '.repeat(40), 'Samir a dit oui', 'je ne sais pas', null, undefined, 42]) assert.notEqual(heard(s), 'yes', String(s))
ok('a yes with anything else in the sentence allows nothing, nor does the agent\'s own « oui ou non » picked up by the microphone')

const q = (action, args = { recipient_email: 'a@b.co', body: 'Hi' }, tool = 'connections_execute') => ({ tool, action, args })
for (const a of ['GMAIL_SEND_EMAIL', 'GMAIL_REPLY_TO_EMAIL', 'OUTLOOK_SEND_EMAIL', 'WHATSAPP_SEND_MESSAGE', 'GOOGLECALENDAR_CREATE_EVENT', 'GOOGLECALENDAR_UPDATE_EVENT']) assert.equal(mayBeSpoken(q(a)), true, a)
for (const a of ['GMAIL_DELETE_MESSAGE', 'GOOGLECALENDAR_DELETE_EVENT', 'STRIPE_CREATE_REFUND', 'STRIPE_SEND_INVOICE', 'PAYPAL_SEND_PAYMENT', 'TWITTER_CREATION_OF_A_POST', 'GMAIL_BATCH_SEND_EMAIL', 'GITHUB_MERGE_A_PULL_REQUEST', 'GMAIL_CREATE_FILTER', 'SLACK_SEND_MESSAGE_AND_DELETE_ALL', 'send', '', 'GMAIL_SEND_EMAIL; rm']) assert.equal(mayBeSpoken(q(a)), false, a)
for (const t of ['bash', 'cua', 'computer_do', 'write', 'mcp__gmail__send_email', '', undefined]) assert.equal(mayBeSpoken({ tool: t, action: 'GMAIL_SEND_EMAIL', args: {} }), false, String(t))
assert.equal(mayBeSpoken(null), false)
assert.equal(mayBeSpoken(q('GMAIL_SEND_EMAIL', { recipient_email: 'a@b.co', body: 'Mon mot de passe est azerty' })), false)
ok('a message and an appointment may be allowed by voice; a deletion, a payment, a password, a publication, a command, a window of the Mac and anything unknown may not')

assert.equal(spokenOf(q('GMAIL_SEND_EMAIL', { body: 'J’arrive dans dix minutes.', recipient_email: 'samir@example.com', subject: 'Retard', user_id: 'me', is_html: false })), 'gmail send email. recipient email: samir@example.com. subject: Retard. body: J’arrive dans dix minutes.')
assert.equal(spokenOf(q('GOOGLECALENDAR_CREATE_EVENT', { summary: 'Dentiste', start_datetime: '2026-12-21T10:00', attendees: ['a@b.co', 'c@d.co'] })), 'googlecalendar create event. attendees: a@b.co, c@d.co. summary: Dentiste. start datetime: 2026-12-21T10:00')
ok('the whole action is read out: who first, then every word, then when')
assert.equal(spokenOf(q('GMAIL_SEND_EMAIL', { recipient_email: 'a@b.co', body: 'Hi', attachment: { name: 'x.pdf' } })), null)
assert.equal(spokenOf(q('GMAIL_SEND_EMAIL', { recipient_email: 'a@b.co', body: 'x'.repeat(1000) })), null)
assert.equal(spokenOf(q('GMAIL_SEND_EMAIL', { body: 'Hi' })), null)
assert.equal(spokenOf(q('GMAIL_SEND_EMAIL', { recipient_email: 'a@b.co' })), null)
assert.equal(spokenOf(q('GMAIL_DELETE_MESSAGE')), null)
ok('what cannot be said in full (an attachment, a long text, nobody named) goes to the screen')
console.log(pass + ' checks passed')
