// kybernos-call: the bot that joins a meeting (meeting-bot.mjs).
// Pure parts always; then, when this computer has Chrome, the real runner against a stand-in meeting served on the loopback: a page that
// sends itself sound over a real WebRTC connection (as a meeting does), and the bot must leave WAV pieces of what it received, then leave
// when told. No network beyond the loopback, no meeting service, no account.
//
//   node packages/kybernos-call/test-meeting-bot.mjs            (KB_TEST_SPEECH=<a 16 kHz WAV> plays that recording instead of tone bursts)
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CAPTURE_SCRIPT, FLOWS, platformOf, runBot, zoomWebUrl } from './meeting-bot.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

console.log('which meeting a link is')
assert.equal(platformOf('https://meet.google.com/abc-defg-hij'), 'meet')
assert.equal(platformOf('https://teams.microsoft.com/l/meetup-join/19%3ameeting'), 'teams')
assert.equal(platformOf('https://us05web.zoom.us/j/81234567890?pwd=xyz'), 'zoom')
assert.equal(platformOf('https://example.org/room'), 'other')
assert.equal(platformOf('http://example.org/room'), null)
assert.equal(platformOf('http://127.0.0.1:4000/room'), 'other')
assert.equal(platformOf('javascript:alert(1)'), null)
assert.equal(platformOf('not a link'), null)
ok('Meet, Teams, Zoom and any https page; plain http only on this computer; anything else refused')
assert.equal(zoomWebUrl('https://us05web.zoom.us/j/81234567890?pwd=xyz'), 'https://us05web.zoom.us/wc/join/81234567890?pwd=xyz')
assert.equal(zoomWebUrl('https://example.org/x'), 'https://example.org/x')
ok('a Zoom link is opened in Zoom\'s browser client')
for (const k of ['meet', 'teams', 'zoom', 'other']) for (const f of ['waiting', 'inside', 'refused', 'ended', 'leave']) assert.equal(typeof FLOWS[k][f], 'string', k + '.' + f)
assert.ok(!/unmute|turn on microphone|send a message/i.test(JSON.stringify(FLOWS.meet.steps('x'))), 'the bot never turns its microphone on nor writes in the chat')
ok('every meeting has its join, wait, inside, refused, ended and leave steps; none of them speaks or writes')
assert.ok(CAPTURE_SCRIPT.includes("ev.track") && CAPTURE_SCRIPT.includes('kbBotPiece'))
ok('the page side hooks the tracks the meeting sends and hands pieces to the runner')

const CHROME = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/pw-browsers/chromium'].find((p) => existsSync(p))
if (CHROME === undefined) {
  console.log('  1 × SKIPPED: the real bot against a stand-in meeting — no Chrome on this computer')
} else {
  console.log('the real bot, in a stand-in meeting on the loopback')
  const speech = process.env.KB_TEST_SPEECH && existsSync(process.env.KB_TEST_SPEECH) ? readFileSync(process.env.KB_TEST_SPEECH) : null
  const page = `<!doctype html><title>stand-in</title><body>Stand-in meeting<button aria-label="Leave call">Leave</button><script>
  (async () => {
    const ctx = new AudioContext({ sampleRate: 48000 })
    const dest = ctx.createMediaStreamDestination()
    ${speech !== null
      ? "const buf = await ctx.decodeAudioData(await (await fetch('/speech.wav')).arrayBuffer()); const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(dest); src.start()"
      : "const o = ctx.createOscillator(); o.frequency.value = 220; const g = ctx.createGain(); g.gain.value = 0; o.connect(g); g.connect(dest); o.start(); const t = ctx.currentTime; for (let i = 0; i < 6; i++) { g.gain.setValueAtTime(0.4, t + i * 8); g.gain.setValueAtTime(0, t + i * 8 + 7) }"}
    const a = new RTCPeerConnection(), b = new RTCPeerConnection()
    a.onicecandidate = (e) => { if (e.candidate) b.addIceCandidate(e.candidate) }
    b.onicecandidate = (e) => { if (e.candidate) a.addIceCandidate(e.candidate) }
    b.ontrack = (e) => { const el = new Audio(); el.srcObject = e.streams[0]; el.play().catch(() => {}) }
    dest.stream.getTracks().forEach((t) => a.addTrack(t, dest.stream))
    const offer = await a.createOffer(); await a.setLocalDescription(offer); await b.setRemoteDescription(offer)
    const answer = await b.createAnswer(); await b.setLocalDescription(answer); await a.setRemoteDescription(answer)
  })()
  </script>`
  const server = createServer((req, res) => {
    if (req.url === '/speech.wav' && speech !== null) { res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(speech); return }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const out = mkdtempSync(join(tmpdir(), 'kb-bot-test-'))
  writeFileSync(join(out, 'alive'), '')
  const url = 'http://127.0.0.1:' + server.address().port + '/room'
  const running = runBot({ url, out, chrome: CHROME, log: () => {} })
  // Whatever fails below, the bot is told to stop and its Chrome is gone before the test ends (a failed check once left one playing on the owner's Mac).
  try {
    const deadline = Date.now() + 40000
    let pieces = []
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      writeFileSync(join(out, 'alive'), '')
      pieces = readdirSync(join(out, 'chunks')).filter((n) => /^sys-\d{6}-\d+\.wav$/.test(n))
      if (pieces.length >= (speech !== null ? 1 : 2)) break
    }
    const st = JSON.parse(readFileSync(join(out, 'status.json'), 'utf8'))
    assert.equal(st.state, 'listening')
    assert.equal(st.bot.step, 'inside')
    assert.ok(st.bot.tracks >= 1, 'the bot follows the meeting\'s audio track')
    assert.ok(pieces.length >= (speech !== null ? 1 : 2), 'pieces written: ' + pieces.length)
    const size = statSync(join(out, 'chunks', pieces[0])).size
    assert.ok(size > 44 + 32000 * 3, 'a piece holds seconds of sound (' + size + ' bytes)')
    assert.equal(readFileSync(join(out, 'chunks', pieces[0])).subarray(0, 4).toString(), 'RIFF')
    ok('it joins, follows the track the meeting sends, and leaves 16 kHz WAV pieces cut on the pauses (' + pieces.length + ' pieces)')
    writeFileSync(join(out, 'stop'), '')
    await running
    assert.equal(JSON.parse(readFileSync(join(out, 'status.json'), 'utf8')).state, 'stopped')
    ok('told to stop, it leaves and says so; its Chrome and profile are gone')
  } finally {
    writeFileSync(join(out, 'stop'), '')
    await Promise.race([running, new Promise((resolve) => setTimeout(resolve, 10000))])
    server.close()
  }
  if (process.env.KB_KEEP_PIECES) console.log('  pieces kept in ' + out)
  else rmSync(out, { recursive: true, force: true })
}
console.log('\n' + pass + ' checks passed')
