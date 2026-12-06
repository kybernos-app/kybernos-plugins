#!/usr/bin/env node
// Settings › Audio & Video Calls was split on 2026-12-06: what ONE agent sets (language, call mode, face, test call) lives on its own pages,
// what is for the whole app (providers, keys, health, limits, cost) stays in Settings.
//
//   node scripts/test-calls-split.mjs
//
// No browser. The sources are read as they ship:
// 1. The core client has the two agent cards (voice calls, face), each saving per agent through /kybernos-call/settings, and shares them on the seam.
// 2. The spokesperson sheet (Overview tile + hero, Voice, Face) and the team's role page use them; the old « same as Settings » face is gone.
// 3. A call opened for a role or for Kaby carries WHO it is for (`agent`), never the face (the host reads it from the agent's settings).
// 4. Kaby's sheet takes the cards from the seam, and keeps its own old ones when the call plugin is absent.
// 5. Settings › Audio & Video Calls keeps no mode or language control, and every whole-app control is still there. Nothing was lost.
// 6. The cards style with theme tokens only, no uppercase transform, and every text is bilingual.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages')
const read = (p) => readFileSync(join(root, p), 'utf8')
const core = read('kybernos-plugin/client.js')
const kaby = read('kybernos-kaby-customisation/client.js')
const call = read('kybernos-call/client.js')
let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!ok) failed += 1
}
const cut = (src, from, to) => { const a = src.indexOf(from); const b = src.indexOf(to, a + 1); return a < 0 || b < 0 ? '' : src.slice(a, b) }

console.log('the two agent cards (core)')
const voice = cut(core, 'const KbAgentVoiceCalls = (props)', 'const KbAgentFace = (props)')
const face = cut(core, 'const KbAgentFace = (props)', 'window.__KB_AGENT_CALLS__')
check('both cards are in the core client', voice.length > 800 && face.length > 800, { voice: voice.length, face: face.length })
for (const [what, re] of [
  ['the call language (auto, French, English, another)', /agent-calls-language['"][\s\S]*agent-calls-language-more/],
  ['the call mode (Full agent, By stages)', /agent-calls-mode['"]/],
  ['the « Call me to test » button', /agent-calls-test/],
  ['a link to the whole-app page', /agent-calls-open-settings/],
]) check('Voice calls has ' + what, re.test(voice))
for (const [what, re] of [
  ['the providers list', /agent-calls-face-provider/], ['the Kybernos preview', /agent-calls-face-preview/], ['the quality choice', /agent-calls-face-quality/],
  ['the video test', /agent-calls-face-test/], ['« Use for … »', /agent-calls-face-use/], ['a link to the keys, which stay whole-app', /agent-calls-face-keys/],
]) check('Face has ' + what, re.test(face))
check('choosing a provider row only shows it (the save is the « Use » button)', /onClick: \(\) => viewPair\[1\]\(p\.id\)/.test(face) && !/onClick: \(\) => \{ viewPair/.test(face))
check('they save per agent through the settings route', /KB_CALLS_API/.test(core) && /agents:\s*\{\s*\[agentId\]/.test(core) || /agents:/.test(cut(core, 'const kbUseAgentCalls', 'const kbKabyCallVoice')))
check('an agent id is built from the team and the role, with safe characters', /const kbCallAgentId = \(kyberId, roleId\)/.test(core) && /replace\(\/\[\^A-Za-z0-9:_\.\/-\]/.test(cut(core, 'const kbCallAgentId', 'const kbCallsTx')))
check('the cards are shared on the seam', /window\.__KB_AGENT_CALLS__ = \{\s*Voice: KbAgentVoiceCalls,\s*Face: KbAgentFace/.test(core), core.slice(core.indexOf('window.__KB_AGENT_CALLS__'), core.indexOf('window.__KB_AGENT_CALLS__') + 120))

console.log('the spokesperson and the roles')
const spokes = cut(core, 'const KB_SPOKES_SECTIONS', 'const KB_SPOKES_AGENT') + cut(core, 'const KB_SPOKES_AGENT', 'KbAgentFace, { agent: KB_SPOKES_AGENT')
check('the spokesperson has a Voice and a Face page, both live', /presence[\s\S]{0,80}\['voice', ?'face'\]|\['voice', ?'face'\]/.test(spokes) && /KbAgentVoiceCalls, \{ agent: KB_SPOKES_AGENT/.test(core) && /KbAgentFace, \{ agent: KB_SPOKES_AGENT/.test(core))
check('its Overview has the live test button and a Voice tile', /spokes-call-test/.test(core) && /spokes-hero/.test(core))
check('a role\'s Calls section is the two cards, no « same as Settings » face', /h\(KbAgentVoiceCalls, \{ agent: r\.callAgent/.test(core) && /h\(KbAgentFace, \{ agent: r\.callAgent/.test(core) && !/KBM_ROLE_FACES|kbmRoleFaceWord|setCallFace|openCallSettings/.test(core))
const open = cut(core, 'const kbOpenCall = ', '\n    }\n')
check('a call opened for a role says who it is for and carries no face', /agent: kbCallAgentId\(kyberId, roleId\)/.test(core) && !/face:\s*rs\.face|callFace/.test(core), open.slice(0, 200))

console.log('Kaby\'s sheet')
check('Voice and Face use the seam cards when the call plugin is there', /agentCalls\(\)\.Voice/.test(kaby) && /agentCalls\(\)\.Face/.test(kaby))
check('…and keep their old cards when it is not', /: \[eVoiceCard, eOwnVoiceCard, eCallsCard\]/.test(kaby) && /: \[faceBlock\]/.test(kaby))
check('the Kaby header call says it is for Kaby', /agent: kaby !== null \? 'kaby' : undefined/.test(call))

console.log('Settings › Audio & Video Calls (the whole app)')
const settings = cut(call, 'kybernos-call-per-agent', 'kybernos-call-cost') + call
check('no call-mode row, no call-language row, no stages fold', !/kybernos-call-mode['"]/.test(call) && !/kybernos-call-language['"]/.test(call) && !/kybernos-call-stages-fold/.test(call))
check('a pointer says where those controls went, with a button to Kaby\'s voice and face', /kybernos-call-per-agent/.test(call) && /__KB_OPEN__/.test(call))
for (const [what, re] of [
  // Since 2026-12-06 the page is made of setups: the channels a setup serves replace the two ready lines, its blocks the stages.
  ['the channels worked out for each setup', /kybernos-call-channels/], ['the chain blocks, never folded', /className: 'kbcl-blk'/],
  ['the cost estimate of each setup', /cents\(st\.cost\)/], ['the silence and the length limits', /silenceMinutes[\s\S]*maxMinutes/],
  ['the face wait', /faceWait|face-wait|waitSeconds/i], ['the call sounds', /sounds/i],
]) check('the page keeps ' + what, re.test(settings))

console.log('the style')
const css = core.slice(core.indexOf('/* The calls of one agent'), core.indexOf('.kb8-th{'))
check('the card CSS is read', css.length > 1500, css.length)
check('theme tokens only, no hard-coded colour', !/#[0-9a-fA-F]{3,8}\b/.test(css) && !/rgba?\(/.test(css), css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g))
check('no uppercase text-transform', !/text-transform\s*:\s*uppercase/.test(css))
const strings = [...(voice + face).matchAll(/h\([^;]*?\bkbe\(/g)]
check('every visible text goes through kbe(en, fr)', strings.length > 10 && !/>\s*'[A-Z][a-z]+ [a-z]+/.test(voice.replace(/kbe\([^)]*\)/g, '')), strings.length)

console.log(failed === 0 ? '\nOK' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
