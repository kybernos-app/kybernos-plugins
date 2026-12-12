// kybernos-call: the meeting assistant's host half (meeting.mjs), with a stand-in listener, a stand-in Whisper and a stand-in session.
// No DSH, no network, no microphone: a temporary DSH home.
//
//   node packages/kybernos-call/test-meeting.mjs
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createMeetings, isHallucination, meetingTool, overlap, parsePiece, runningAppsOf, transcriptText, watchList, SUMMARY_REQUEST_FR, MEETING_BRIEF } from './meeting.mjs'
import { createAgentTool } from './call-tool.mjs'
import { createSpeechFeed } from './speech-feed.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const SESSION = 'session-1234567890ab'
const home = mkdtempSync(join(tmpdir(), 'kb-meeting-'))
const T0 = Date.UTC(2026, 11, 12, 9, 0, 0)

const wav = (seconds) => Buffer.alloc(44 + Math.round(seconds * 32000))

console.log('pure parts')
assert.deepEqual(parsePiece('mic-000003-1797031261457.wav'), { source: 'mic', seq: 3, at: 1797031261457 })
assert.equal(parsePiece('mic-000003-1797031261457.wav.part'), null)
assert.equal(parsePiece('../x.wav'), null)
ok('a piece name says its source and its time; a half-written piece is not one')
assert.equal(isHallucination('Sous-titres réalisés par la communauté d\'Amara.org'), true)
assert.equal(isHallucination('Merci.'), true)
assert.equal(isHallucination('Merci pour le devis, on signe lundi.'), false)
ok('what Whisper makes up on silence is recognised')
assert.ok(overlap('Le prix est de douze mille euros', 'le prix est de douze mille euros par an') >= 0.9)
assert.ok(overlap('On signe lundi', 'Le prix est élevé') < 0.3)
ok('the same sentence heard twice overlaps, two different ones do not')
{
  const lines = [{ at: T0, who: 'me', text: 'Bonjour' }, { at: T0 + 60000, who: 'them', text: 'Salut', name: 'Marc' }, { at: T0 + 120000, who: 'them', text: 'Le prix ?' }]
  const t = transcriptText(lines, 'fr')
  assert.match(t.text, /\] Moi: Bonjour/)
  assert.match(t.text, /\] Marc: Salut/)
  assert.match(t.text, /\] Réunion: Le prix \?/)
  const tail = transcriptText(lines, 'fr', 40)
  assert.equal(tail.cut, 2)
  ok('the transcript names who spoke, and its tail keeps whole lines')
}

console.log('a meeting from start to the filed summary')
{
  let launched = null
  const asked = []
  const heard = new Map([
    ['mic-000001', 'Bonjour à tous, on commence par le prix.'],
    ['sys-000001', 'Le prix est de douze mille euros par an, livraison en mars.'],
    ['mic-000002', 'Le prix est de douze mille euros par an, livraison en mars.'], // the loudspeaker heard by the microphone
    ['sys-000002', 'Sous-titres réalisés par la communauté d\'Amara.org'],
    ['mic-000003', 'Parfait, Marc envoie le contrat vendredi.']
  ])
  let failOnce = true
  const m = createMeetings({
    dshHome: async () => home,
    readKey: async (name) => (name === 'GROQ_API_KEY' ? 'gsk_test' : null),
    timers: null,
    now: () => T0 + 5000,
    log: () => {},
    launch: async ({ outDir, mic, system }) => { launched = { outDir, mic, system }; return { ok: true } },
    transcribe: async ({ file, language, key }) => {
      assert.equal(key, 'gsk_test')
      assert.equal(language, 'fr')
      const id = /((?:mic|sys)-\d{6})/.exec(file)[1]
      if (id === 'mic-000003' && failOnce) { failOnce = false; return { ok: false, retry: true, error: 'HTTP 503' } }
      return { ok: true, text: heard.get(id) }
    },
    ask: async ({ sessionId, request }) => {
      asked.push({ sessionId, request })
      if (request === SUMMARY_REQUEST_FR) return { ok: true, text: '## Résumé\nPrix : 12 000 € par an.\n\n## Tâches\n- Marc : contrat vendredi.' }
      return { ok: true, text: 'Il a dit 12 000 € par an.' }
    }
  })
  assert.equal((await m.start({ sessionId: 'nope' })).code, 'no-session')
  assert.equal((await m.start({ sessionId: SESSION, mic: false, system: false })).code, 'nothing-to-hear')
  const started = await m.start({ sessionId: SESSION, title: 'Point client / ACME', language: 'fr' })
  assert.equal(started.ok, true)
  assert.equal(started.meeting.phase, 'preparing')
  assert.equal((await m.start({ sessionId: SESSION })).code, 'busy')
  await sleep(10)
  assert.ok(launched !== null && launched.mic === true && launched.system === true)
  ok('it starts once, for a chat, and opens the listener on both sources')

  const audio = launched.outDir
  writeFileSync(join(audio, 'status.json'), JSON.stringify({ state: 'listening', mic: 'ok', system: 'ok', micLevel: 0.02, sysLevel: 0.01, at: T0 + 4000 }))
  await m.tick()
  assert.equal(m.status().meeting.phase, 'listening')
  assert.equal(m.status().meeting.listener.mic, 'ok')
  ok('the listener\'s own state is read (both sources heard)')

  writeFileSync(join(audio, 'chunks', 'mic-000001-' + (T0 + 1000) + '.wav'), wav(6))
  writeFileSync(join(audio, 'chunks', 'sys-000001-' + (T0 + 2000) + '.wav'), wav(8))
  writeFileSync(join(audio, 'chunks', 'mic-000002-' + (T0 + 2500) + '.wav'), wav(8))
  writeFileSync(join(audio, 'chunks', 'sys-000002-' + (T0 + 3000) + '.wav'), wav(3))
  writeFileSync(join(audio, 'chunks', 'mic-000003-' + (T0 + 9000) + '.wav.part'), wav(3))
  await m.tick()
  const s1 = m.status().meeting
  assert.deepEqual(s1.lines.map((l) => l.who + ':' + l.text.slice(0, 12)), ['me:Bonjour à to', 'them:Le prix est '])
  assert.equal(s1.echoes, 1)
  assert.deepEqual(readdirSync(join(audio, 'chunks')), ['mic-000003-' + (T0 + 9000) + '.wav.part'])
  ok('pieces become lines in order; the echo and the made-up line are dropped; the sound is deleted at once; a half-written piece waits')

  const ctx = m.contextFor(SESSION)
  assert.ok(ctx.startsWith(MEETING_BRIEF))
  assert.match(ctx, /Réunion: Le prix est de douze mille euros/)
  assert.equal(m.contextFor('session-otherotherother'), '')
  ok('the meeting\'s chat is told the transcript, another chat nothing')

  const answer = await m.ask({ question: 'Qu’a-t-il dit sur le prix ?' })
  assert.equal(answer.ok, true)
  assert.equal(answer.question.answer, 'Il a dit 12 000 € par an.')
  assert.equal(asked.at(-1).sessionId, SESSION)
  assert.equal((await m.ask({ question: '' })).code, 'bad-request')
  ok('a private question is a turn of the meeting\'s chat, and its answer is kept for the panel')

  const { renameSync } = await import('node:fs')
  renameSync(join(audio, 'chunks', 'mic-000003-' + (T0 + 9000) + '.wav.part'), join(audio, 'chunks', 'mic-000003-' + (T0 + 9000) + '.wav'))
  await m.tick() // fails once (503), stays for the next pass
  assert.equal(m.status().meeting.lineCount, 2)
  assert.equal(readdirSync(join(audio, 'chunks')).length, 1)
  writeFileSync(join(audio, 'status.json'), JSON.stringify({ state: 'stopped', mic: 'ok', system: 'ok', at: T0 + 5000 }))
  const stopping = await m.stop()
  assert.equal(stopping.meeting.phase, 'stopping')
  assert.ok(existsSync(join(audio, 'stop')))
  for (let i = 0; i < 100 && m.status().meeting.phase !== 'done'; i += 1) await sleep(20)
  const end = m.status().meeting
  assert.equal(end.phase, 'done')
  assert.equal(end.lineCount, 3)
  assert.equal(asked.at(-1).request, SUMMARY_REQUEST_FR)
  assert.equal(end.docPath.startsWith('Réunions/'), true)
  assert.match(end.docPath, /Point client ACME\.md$/)
  const doc = readFileSync(join(home, 'kybernos/kyby/knowledge', end.docPath), 'utf8')
  assert.match(doc, /^# Point client ACME — /)
  assert.match(doc, /## Résumé\nPrix : 12 000 € par an\./)
  assert.match(doc, /## Transcription/)
  assert.match(doc, /Moi: Parfait, Marc envoie le contrat vendredi\./)
  assert.match(doc, /Seul le texte a été gardé/)
  assert.equal(m.contextFor(SESSION), '')
  ok('stop: the listener is told, the last piece is written down, the chat writes the summary, the document is filed in Documents › Réunions')

  const meta = JSON.parse(readFileSync(join(home, 'kybernos/meetings', end.id, 'meeting.json'), 'utf8'))
  assert.equal(meta.phase, 'done')
  assert.equal(readFileSync(join(home, 'kybernos/meetings', end.id, 'transcript.jsonl'), 'utf8').trim().split('\n').length, 3) // the echo and the made-up line never reach the file
  assert.equal(m.dismiss().ok, true)
  assert.equal(m.status().meeting, null)
  ok('the meeting\'s folder keeps its record; the panel can be cleared')
}

console.log('refusals and failures')
{
  const m = createMeetings({ dshHome: async () => home, readKey: async () => null, timers: null, log: () => {} })
  assert.equal((await m.start({ sessionId: SESSION })).code, 'no-key')
  assert.equal((await m.stop()).code, 'no-meeting')
  assert.equal((await m.ask({ question: 'x' })).code, 'no-meeting')
  ok('no Groq key, nothing to stop, nothing to ask')
}
{
  const m = createMeetings({ dshHome: async () => home, readKey: async () => 'k', timers: null, log: () => {}, launch: async () => ({ ok: false, code: 'not-mac', error: 'only a Mac' }) })
  await m.start({ sessionId: SESSION })
  await sleep(10)
  assert.equal(m.status().meeting.phase, 'error')
  assert.equal(m.status().meeting.error.code, 'not-mac')
  const stopped = await m.stop()
  assert.equal(stopped.ok, true)
  for (let i = 0; i < 100 && m.status().meeting.phase !== 'done'; i += 1) await sleep(20)
  assert.equal(m.status().meeting.docPath, null)
  ok('a listener that cannot start is an error the panel can say, and the meeting still closes (nothing filed when nothing was heard)')
}
{
  let refused = 0
  const m = createMeetings({ dshHome: async () => home, readKey: async () => 'k', timers: null, log: () => {}, now: () => T0, launch: async () => ({ ok: true }),
    transcribe: async () => { refused += 1; return { ok: false, code: 'key-refused', retry: false, error: 'Groq refused the key' } } })
  const s = await m.start({ sessionId: SESSION })
  const audio = join(home, 'kybernos/meetings', s.meeting.id, 'audio')
  writeFileSync(join(audio, 'chunks', 'sys-000001-' + T0 + '.wav'), wav(6))
  writeFileSync(join(audio, 'chunks', 'sys-000002-' + (T0 + 1) + '.wav'), wav(6))
  await m.tick()
  await m.tick()
  assert.equal(refused, 2)
  assert.equal(m.status().meeting.lastError, 'Groq refused the key')
  await m.stop()
  ok('a refused key stops the transcription at once (no loop of paid requests) and is said')
}

console.log('the bot that joins the meeting (option B) feeds the same pipeline')
{
  let sent = null
  const m = createMeetings({ dshHome: async () => home, readKey: async () => 'k', timers: null, log: () => {}, now: () => T0,
    launchBot: async (a) => { sent = a; return { ok: true } },
    transcribe: async () => ({ ok: true, text: 'Le budget du projet Delta est de quarante mille euros.' }) })
  assert.equal((await m.start({ sessionId: SESSION, source: 'bot', url: 'ftp://x' })).code, 'bad-url')
  assert.equal((await m.start({ sessionId: SESSION, source: 'bot', url: '' })).code, 'bad-url')
  const s = await m.start({ sessionId: SESSION, source: 'bot', url: 'meet.google.com/abc-defg-hij', title: 'Delta' })
  assert.equal(s.ok, true)
  await sleep(10)
  assert.equal(sent.url, 'https://meet.google.com/abc-defg-hij')
  assert.equal(sent.name, 'Kaby – notes')
  const audio = join(home, 'kybernos/meetings', s.meeting.id, 'audio')
  writeFileSync(join(audio, 'status.json'), JSON.stringify({ state: 'listening', mic: 'off', system: 'starting', at: T0, bot: { platform: 'meet', step: 'waiting-admit', tracks: 0 } }))
  await m.tick()
  assert.equal(m.status().meeting.bot.step, 'waiting-admit')
  writeFileSync(join(audio, 'status.json'), JSON.stringify({ state: 'listening', mic: 'off', system: 'ok', at: T0, bot: { platform: 'meet', step: 'inside', tracks: 2 } }))
  writeFileSync(join(audio, 'chunks', 'sys-000001-' + T0 + '.wav'), wav(7))
  await m.tick()
  assert.equal(m.status().meeting.lines[0].text, 'Le budget du projet Delta est de quarante mille euros.')
  assert.equal(m.status().meeting.lines[0].who, 'them')
  writeFileSync(join(audio, 'status.json'), JSON.stringify({ state: 'stopped', at: T0, bot: { platform: 'meet', step: 'ended', tracks: 0 } }))
  await m.tick()
  assert.equal(m.status().meeting.error.code, 'meeting-ended')
  await m.stop()
  for (let i = 0; i < 100 && m.status().meeting.phase !== 'done'; i += 1) await sleep(20)
  assert.ok(m.status().meeting.docPath.endsWith('Delta.md') || m.status().meeting.docPath.includes('Delta'))
  ok('a pasted link without https is completed; the bot\'s steps (waiting to be let in, inside, the meeting ended) reach the panel; its pieces become lines and the summary is filed')
}

console.log('from the chat: the agent tool, the consent card, the words watched for, the Stop of the bar')
{
  assert.deepEqual(runningAppsOf('/Applications/zoom.us.app/Contents/MacOS/zoom.us\n/Applications/Safari.app/Contents/MacOS/Safari\n/bin/zsh'), [{ id: 'us.zoom.xos', name: 'Zoom' }, { id: 'com.apple.Safari', name: 'Safari' }])
  assert.deepEqual(runningAppsOf(''), [])
  assert.deepEqual(watchList(['devis Delta', 'x', 3, '  prix  ', 'a'.repeat(70)]), ['devis Delta', 'prix'])
  ok('the consent card offers only the known applications that run; the words to watch for are cleaned')

  const told = []
  let launched = null
  let said = 'Bon, pour le Devis délta on part sur douze mille euros.'
  const m = createMeetings({ dshHome: async () => home, readKey: async () => 'k', timers: null, log: () => {}, now: () => T0, askMs: 2000,
    runningApps: async () => [{ id: 'com.apple.Safari', name: 'Safari' }, { id: 'us.zoom.xos', name: 'Zoom' }],
    launch: async (a) => { launched = a; return { ok: true } },
    launchBot: async () => ({ ok: true }),
    transcribe: async () => ({ ok: true, text: said }),
    notify: async (n) => { told.push(n); return { ok: true } },
    ask: async () => ({ ok: true, text: 'Résumé : devis Delta à douze mille euros.' }) })
  const tool = meetingTool(m)
  assert.equal(tool.name, 'meeting_assistant')
  assert.deepEqual(tool.parameters.properties.action.enum, ['join', 'listen_here', 'stop', 'status'])
  const exec = { agent: { session: { id: SESSION } } }

  // a « no » on the card: nothing starts
  const refused = tool.execute({ action: 'listen_here', app: 'Zoom', title: 'Point' }, exec)
  for (let i = 0; i < 50 && m.status().ask === null; i += 1) await sleep(5)
  const ask1 = m.status().ask
  assert.equal(ask1.sessionId, SESSION)
  assert.deepEqual(ask1.apps.map((a) => a.id), ['us.zoom.xos', 'com.apple.Safari'])
  assert.equal(m.consent({ id: 'nope', choice: 'no' }).code, 'late')
  assert.equal(m.consent({ id: ask1.id, choice: 'com.evil.app' }).code, 'bad-request')
  assert.equal(m.consent({ id: ask1.id, choice: 'no' }).ok, true)
  assert.equal((await refused).code, 'refused')
  assert.equal(launched, null)
  assert.equal(m.status().ask, null)
  ok('listen_here waits for the card; the application Kaby was told comes first; a « no » starts nothing; an unknown answer or a stale card is refused')

  // a yes for Zoom: the listener hears Zoom only, with the frame; a watched word tells the chat once
  const going = tool.execute({ action: 'listen_here', app: 'Zoom', title: 'Point Delta', watch_for: ['devis Delta', 'Delta'] }, exec)
  for (let i = 0; i < 50 && m.status().ask === null; i += 1) await sleep(5)
  assert.equal(m.consent({ id: m.status().ask.id, choice: 'us.zoom.xos' }).ok, true)
  const r = await going
  assert.equal(r.ok, true)
  for (let i = 0; i < 50 && launched === null; i += 1) await sleep(5)
  assert.equal(launched.app, 'us.zoom.xos')
  assert.equal(launched.frame, true)
  assert.equal(launched.mic, false)
  assert.equal(launched.label, 'Zoom')
  assert.equal(launched.lang, 'fr')
  assert.match(m.contextFor(SESSION), /starting .*it has NOT ended/)
  const id = m.status().meeting.id
  const audio = join(home, 'kybernos/meetings', id, 'audio')
  writeFileSync(join(audio, 'status.json'), JSON.stringify({ state: 'listening', mic: 'off', system: 'ok', at: T0, app: 'us.zoom.xos', appFound: true }))
  writeFileSync(join(audio, 'chunks', 'sys-000001-' + T0 + '.wav'), wav(7))
  await m.tick()
  assert.equal(m.status().meeting.appName, 'Zoom')
  assert.equal(m.status().meeting.fromChat, true)
  assert.equal(told.length, 1)
  assert.equal(told[0].sessionId, SESSION)
  assert.match(told[0].text, /^\[Réunion\] « devis Delta », « Delta » vient d’être dit/)
  said = 'Le devis Delta est validé.'
  writeFileSync(join(audio, 'chunks', 'sys-000002-' + (T0 + 8000) + '.wav'), wav(7))
  await m.tick()
  assert.equal(told.length, 1)
  ok('after the yes, the listener hears Zoom only, draws the frame, and the chat is told once when « devis Delta » is said (accents and case ignored, not again within three minutes)')

  // the Stop button of the bar ends it like « End »: summary filed, the chat told
  writeFileSync(join(audio, 'status.json'), JSON.stringify({ state: 'stopped', stoppedBy: 'user', mic: 'off', system: 'ok', at: T0 }))
  await m.tick()
  for (let i = 0; i < 100 && m.status().meeting.phase !== 'done'; i += 1) await sleep(20)
  assert.equal(m.status().meeting.phase, 'done')
  assert.equal(told.length, 2)
  assert.match(told[1].text, /est terminée\. Le compte rendu est rangé dans Documents › /)
  ok('the Stop of the bar on the screen ends the meeting normally: the summary is filed and the chat is told where')

  // join: the bot, from the chat
  m.dismiss()
  const j = await tool.execute({ action: 'join', url: 'meet.google.com/abc-defg-hij', title: 'Devis', reply_language: 'fr' }, exec)
  assert.equal(j.ok, true)
  assert.match(j.message, /Admit/)
  assert.equal(m.status().meeting.source, 'bot')
  assert.equal(m.status().meeting.sessionId, SESSION)
  assert.equal((await tool.execute({ action: 'listen_here' }, exec)).code, 'busy')
  assert.match((await tool.execute({ action: 'status' }, exec)).message, /Devis/)
  assert.equal((await tool.execute({ action: 'stop' }, exec)).ok, true)
  for (let i = 0; i < 100 && m.status().meeting.phase !== 'done'; i += 1) await sleep(20)
  assert.equal((await tool.execute({ action: 'join', url: 'ftp://x' }, exec)).ok, false)
  assert.equal((await tool.execute({ action: 'nope' }, exec)).code, 'bad-request')
  assert.equal((await tool.execute(null, {})).ok, false)
  ok('join sends the bot for the chat that asked; a second meeting is refused while one runs; status and stop work; a bad link or action is refused, never thrown')

  // no answer on the card
  m.dismiss()
  const hold = setInterval(() => {}, 100) // the card's timer does not keep a process alive on its own (unref)
  const late = await tool.execute({ action: 'listen_here', app: 'all' }, exec)
  clearInterval(hold)
  assert.equal(late.code, 'timeout')
  ok('no answer on the card in time: nothing is listened to')
}

console.log('the private question does not make the chat a voice call')
{
  const feed = createSpeechFeed()
  const turns = []
  const tool = createAgentTool({ feed, quiet: true, turnMs: 2000, resultMax: 50, utterance: async ({ sessionId, text }) => {
    turns.push(text)
    setTimeout(() => {
      feed.ingest(sessionId, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'A long answer that goes beyond fifty characters for sure, yes.' }] } } })
      feed.ingest(sessionId, { type: 'turn/end', data: { reason: { kind: 'completed' } } })
    }, 20)
    return { ok: true }
  } })
  const pending = tool.ask({ sessionId: SESSION, request: 'Le prix ?' })
  await sleep(5)
  assert.equal(feed.active(SESSION), false)
  const got = await pending
  assert.equal(got.ok, true)
  assert.ok(got.text.length <= 50)
  ok('a quiet room is not a live call (no spoken-answer brief), and the answer keeps to its own length')
}

rmSync(home, { recursive: true, force: true })
console.log('\n' + pass + ' checks passed')
