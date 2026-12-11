// « 100 % privé » under every plugin's fetch (garde-prive.mjs): what counts as an AI service, and the wrapped fetch holds it before it leaves.
//   node packages/kybernos-auto/test-garde-prive.mjs
import { estAppelIa, installerGarde } from './garde-prive.mjs'

let failed = 0
let passed = 0
const check = (name, ok, detail) => {
  if (ok) passed += 1; else failed += 1
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
}

console.log('what is an AI service outside the person\'s machines')
for (const u of ['https://api.openai.com/v1/images/generations', 'https://api.groq.com/openai/v1/audio/transcriptions', 'https://generativelanguage.googleapis.com/v1beta/models/x:generateContent',
  'https://queue.fal.run/fal-ai/flux', 'https://api.elevenlabs.io/v1/text-to-speech/x', 'https://server.kybernos.app/v1/chat/completions', 'https://api.deepinfra.com/v1/openai/chat/completions',
  'https://llm.example.org/v1/messages', 'https://x.modal.run/face', 'https://server.kybernos.app/v1/images/generations']) check('held: ' + u, estAppelIa(u) === true)
for (const u of ['http://127.0.0.1:3080/kybernos-cloud/gpu/v1/chat/completions', 'http://localhost:11434/v1/chat/completions', 'https://server.kybernos.app/v1/me',
  'https://server.kybernos.app/v1/gpu/jobs', 'https://api.telegram.org/botX/sendMessage', 'https://graph.facebook.com/v21.0/123/messages', 'https://api.github.com/repos/a/b', 'data:text/plain,hi', 'https://server.kybernos.app/v1/support/tickets/7f3a9c21-0b4e-4c1d-9e2f-3a4b5c6d7e8f/messages', 'https://server.kybernos.app/v1/threads/01a262d8-e320-7edf/messages']) check('goes on: ' + u, estAppelIa(u) === false)
check('an allowed origin (a GPU gateway « Mon GPU » opened a task on) goes on', estAppelIa('https://gpu-vast.kybernos.dev/v1/chat/completions', { autorises: new Set(['https://gpu-vast.kybernos.dev']) }) === false && estAppelIa('https://gpu-vast.kybernos.dev/v1/chat/completions') === true)

console.log('the wrapped fetch')
{
  const avant = globalThis.fetch
  const vus = []
  globalThis.fetch = async (u) => { vus.push(String(u)); return new Response('ok') }
  let on = false
  const logs = []
  const retirer = installerGarde({ actif: () => on, log: (l) => logs.push(l) })
  await fetch('https://api.openai.com/v1/chat/completions')
  check('off: nothing is held', vus.length === 1)
  on = true
  let err = null
  try { await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', body: '{"secret":"x"}' }) } catch (e) { err = e }
  check('on: an AI call fails before it leaves, and says why', err !== null && /100 % private/.test(err.message) && vus.length === 1 && logs.length === 1 && !logs[0].includes('secret'))
  err = null
  try { await fetch(new Request('https://api.anthropic.com/v1/messages')) } catch (e) { err = e }
  check('a Request object is read too', err !== null && vus.length === 1)
  await fetch('https://api.telegram.org/botX/sendMessage')
  check('on: a call that is not AI goes on', vus.length === 2)
  const re = installerGarde({ actif: () => true })
  await fetch('https://api.github.com/x')
  check('installed twice: one net (a second install is a no-op)', vus.length === 3)
  re()
  retirer()
  await fetch('https://api.openai.com/v1/chat/completions')
  check('removed: the original fetch is back', vus.length === 4)
  globalThis.fetch = async () => new Response('ok')
  const r2 = installerGarde({ actif: () => { throw new Error('unreadable') } })
  err = null
  try { await fetch('https://api.openai.com/v1/chat/completions') } catch (e) { err = e }
  check('a switch that cannot be read holds the call (fail closed)', err !== null)
  r2()
  globalThis.fetch = avant
}

console.log('\n' + passed + ' passed, ' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
