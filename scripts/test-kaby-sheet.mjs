#!/usr/bin/env node
// Kaby's sheet in AI Agent Teams is the same sheet as an agent's or a team's (mockup v9, 2026-12-06).
//
//   node scripts/test-kaby-sheet.mjs
//
// No browser. The two clients are read as they ship:
// 1. The menu is the one of the mockup (eight groups, twenty-one pages, shared by every sheet), every page has a head and an icon that exists.
// 2. The old addresses (voice, face, messaging, apps, reset…) land on a page that exists; every part the lent panel draws is a page.
// 3. The Overview is the one overview component (twelve tiles in the mockup's order, the blue « moved here » banner).
// 4. Nothing the old Settings › Kaby page did is lost: the lent panel draws each part (character, name, persona, portrait,
//    import, voices + listen + own voice, face providers, where, permissions, wake-ups, reset) and still has the whole page.
// 5. The sheet uses the shared frame classes and the theme tokens only (dark theme), with no uppercase transform.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages')
const src = readFileSync(join(root, 'kybernos-plugin', 'client.js'), 'utf8')
const cust = readFileSync(join(root, 'kybernos-kaby-customisation', 'client.js'), 'utf8')
let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!ok) failed += 1
}
const cut = (s, from, to) => { const a = s.indexOf(from); const b = s.indexOf(to, a + 1); return a < 0 || b < 0 ? '' : s.slice(a, b) }

// The constants, evaluated as they are written.
const consts = cut(src, 'const KB_V9_MENU = [', 'const kbV9Word')
const { SECTIONS, ICONS } = new Function(consts.replace(/const (KB_V9_MENU|KB_V9_IDS|KB_V9_ICONS)/g, 'var $1') + '\nreturn { SECTIONS: KB_V9_MENU, ICONS: KB_V9_ICONS }')()
const ALIASES = new Function('return ' + cut(src, 'const KB_V9_ALIASES = ', '\n').replace('const KB_V9_ALIASES = ', ''))()
const PARTS = new Function('return ' + cut(src, 'const KB_KABY_PARTS = ', '\n').replace('const KB_KABY_PARTS = ', ''))()
const ids = SECTIONS.reduce((a, g) => a.concat(g[1]), [])

console.log('the menu (mockup v9: one list for Kaby, an agent and a team)')
check('eight groups, in the mockup\'s order', SECTIONS.map((g) => g[0]).join() === ',agent,voicecalls,channels,capabilities,work,monitoring,settings', SECTIONS.map((g) => g[0]))
check('twenty-one pages, in the mockup\'s order (« Vault » after Connectors, vault lot 2)', ids.join() === 'overview,conversations,identity,instructions,members,workflows,vface,calls,connect,widget,model,skills,connectors,vault,where,permissions,wake,insight,quality,settings,danger', ids)
check('no page twice', new Set(ids).size === ids.length)
const icons = cut(src, 'const LUCIDE = {', 'const Icon = (name, size)')
check('every page has an icon, and the icon exists in the icon table', ids.every((id) => ICONS[id] !== undefined && new RegExp('\\b' + ICONS[id] + '\\s*:').test(icons)), ids.filter((id) => ICONS[id] === undefined || !new RegExp('\\b' + ICONS[id] + '\\s*:').test(icons)))
const heads = cut(src, 'const kabyHeads', 'const kabyHead ')
const ownHead = ['members', 'workflows', 'calls', 'connect', 'model', 'widget']
check('every page has a head: in the sheet\'s heads, or drawn by its own v9 page', heads.length > 0 && ids.every((id) => ownHead.includes(id) || new RegExp('\\b' + id + ':\\s*\\[').test(heads)), ids.filter((id) => !ownHead.includes(id) && !new RegExp('\\b' + id + ':\\s*\\[').test(heads)))
check('the menu word of every page exists', ids.every((id) => new RegExp('\\b' + id + ':\\s*(kb[et]\\(|\')').test(cut(src, 'const kbV9Word', 'const KB_V9_ALIASES'))))
check('Kaby\'s sheet draws the shared menu', /h\(KbV9Nav, \{ current: section, counts: kabyCounts/.test(src))
check('a team\'s sheet draws the same menu', /h\(KbV9Nav, \{ current: roleOn \? 'members' : v9Cur,/.test(src) && /hook: 'team-section'/.test(src))

console.log('old addresses and parts')
check('every old address lands on a page of the menu', Object.values(ALIASES).every((id) => ids.includes(id)), ALIASES)
check('every part the lent panel draws is a page of the menu', PARTS.every((id) => ids.includes(id)), PARTS)
check('the sheet opens on the Overview and an unknown address falls back to it', /KB_V9_IDS\.indexOf\(a\) >= 0 \? a : 'overview'/.test(src))
check('the Instructions page still draws the Kybernos plugin\'s panel', /if \(section === 'instructions'\) return h\(KbKabyInstructions/.test(src))

console.log('the overview')
const ov = cut(src, 'const KbV9Overview', 'const KbV9OneMembers')
check('one overview component for every sheet, with the twelve tiles of the mockup', /KB_V9_TILES\.map/.test(ov) && /\['members', 'users'\], \['workflows', 'zap'\], \['vface', 'mic'\], \['calls', 'phone'\], \['connect', 'send'\], \['widget', 'globe'\], \['model', 'cpu'\], \['where', 'monitor'\], \['permissions', 'shield'\], \['wake', 'alarmClock'\], \['quality', 'target'\], \['conversations', 'messageCircle'\]/.test(src))
check('the blue banner says where Settings › Kaby went', /Settings › Kaby moved here/.test(src) && /\.kb8-kaby-banner\{[^}]*color-mix/.test(src))
check('Kaby\'s tiles read real values (the lent summary), none invented', /__KB_KABY__/.test(cut(src, 'const KbV9KabyOverview', 'const KbV9KabyMembers')) && /summary: summary/.test(cust))

console.log('nothing of the old page is lost')
for (const [what, needle] of [
  ['character grid', 'kaby-custom-identity'], ['name', 'nameDraft'], ['persona', 'lookDraft'], ['generate portrait', '/portrait'], ['import an image', 'import'],
  ['listen to a voice', 'kaby-custom-listen'], ['own voice (record / upload)', 'upload-sample'], ['voice search', 'kaby-custom-voice-search'],
  ['face providers and keys', 'kaby-custom-face'], ['where it works', 'kaby-custom-where'], ['permissions', 'kaby-custom-mandate'],
  ['wake-ups', 'kaby-custom-wake'], ['reset', 'kaby-custom-reset']
]) check(what, cust.includes(needle), needle)
check('the lent panel lists the sheet\'s parts', /EMBED_SECTIONS = \['identity', 'voice', 'face', 'vface', 'where', 'wake', 'permissions', 'reset'\]/.test(cust))
check('Settings › Kaby is still the whole page when AI Agent Teams is absent (the standalone cards are kept)', /kaby-custom-identity/.test(cust) && /kaby-custom-own-voice/.test(cust) && /kaby-custom-voice'/.test(cust))
check('reset never touches memory, permissions, conversations or wake-ups: it patches the profile and removes the portrait and the voice sample only', /change\('\/profile'/.test(cust) && /\/portrait\/remove/.test(cust) && /\/voice-sample\/remove/.test(cust) && !/\/mandate|\/tasks/.test(cut(cust, 'const doReset', 'const eReset')))

console.log('the content of Skills, Connectors, Insight and the menu counts (real data, nothing invented)')
const skillsC = cut(src, 'const KbKabySkills', 'const KbKabyApps')
check('Skills lists the Skills plugin\'s catalogue for the session shown, and turns a skill on or off with its own toggle route', /\/kybernos-skills\/skills' \+/.test(skillsC) && /sessionId=/.test(skillsC) && /\/kybernos-skills\/toggle/.test(skillsC))
check('Skills: turned on first, then « Add » with a search; a skill the app cannot write is shown read-only, never a dead button', /Turned on · \{n\}/.test(skillsC) && /kaby-skills-search/.test(skillsC) && /sk\.writable === true/.test(skillsC) && /Read-only/.test(skillsC))
check('Skills: the same empty state as a team\'s page, and a plain note when the Skills plugin does not answer', /No skill detected in the environment/.test(skillsC) && /The Skills plugin is not answering/.test(skillsC))
const appsC = cut(src, 'const KbKabyApps', 'const kbKabyPane')
check('Connectors reads the account\'s connections with the team page\'s own helpers and disconnects with the same two-step action', /kbConnScan\(\)/.test(appsC) && /kbConnRowsOf\(/.test(appsC) && /kbConnActionOf\(/.test(appsC) && /KbConnTile/.test(appsC))
check('Connectors says what it knows: no key, nothing connected, still reading', /No Composio key configured/.test(appsC) && /No app connected yet/.test(appsC) && /Reading the Composio connections/.test(appsC))
check('no per-app allow list is invented: Kaby may use every connected app', /Kaby may use all of them/.test(appsC) && !/checkbox|role: 'switch'/.test(appsC))
const insC = cut(src, 'const KbKabyInsight', 'const KbKabySkills')
check('Insight draws the project\'s and the workspace\'s figures with the team page\'s own component, and says they are not split per agent', /KbiProjetWsInsight/.test(insC) && /kaby-insight-note/.test(insC) && !/'kyber'/.test(insC))
check('Quality says it is not measured for Kaby (the score is a team\'s), it does not draw a made-up one', /Not measured for Kaby yet/.test(src))
check('the menu counts are the connections Kaby holds and the apps connected to the account, and only appear once read', /kabyCounts = \{ connect: msgPair\[0\], connectors: appsCount \}/.test(src) && /typeof p\.counts\[id\] === 'number'/.test(src))
check('the head of Skills and Connectors carries the one action of the mockup', /kaby-skills-browse/.test(src) && /kaby-apps-connect/.test(src) && /\.kb8-ph-act\{/.test(src))
check('Identity: the name rule says what the page really enforces, no « Empty = Kaby » (an empty name is refused)', /kaby-custom-name-rule/.test(cust) && /letters, digits, spaces, apostrophes/.test(cust) && !/Empty = Kaby/.test(cust))
const idt = cut(cust, 'const faceInner', '// Voice: the app voice')
check('Identity is the team page\'s own cards: Name (label + one-line hint), Appearance with the Icon | Image tabs and the same tile, Portrait, Live preview', /kb8-parent/.test(idt) && /kb8-idt-h/.test(idt) && /kb8-idt-look/.test(idt) && /kb8-wfe-seg/.test(idt) && /kb8-cf-ic s/.test(idt) && /kb8-idt-side/.test(idt) && /Conversation header/.test(idt) && /idtMode/.test(cust))
check('Identity: the six characters are the choices of the Icon tab (the team\'s icon grid), « Your image » is the Image tab, and the portrait card keeps generate, import, persona and the image-model line', /kb8-iconpick/.test(idt) && /FACE_IDS\.map/.test(idt) && /kaby-custom-tab-image/.test(idt) && /kaby-custom-generate/.test(idt) && /kaby-custom-import'/.test(idt) && /kaby-custom-look/.test(idt) && /image model of your Models/.test(idt) && /kaby-custom-consent/.test(idt) && /kaby-custom-remove-image/.test(idt))
check('Identity: Kaby has no colour and no widget, so no swatch row and no widget bubble are drawn', !/kb8-swatch|kbLookColor|Widget bubble/.test(idt))
check('Voice: the call settings stay Settings › Audio & Video Calls\'s own, and the card opens them through the Calls seam only where it exists', /kaby-custom-voice-calls/.test(cust) && /__KB_CALL__/.test(cust) && /openSettings/.test(cust))

console.log('the frame')
const css = cut(src, '.kb8-kaby-parts{', '.kb8-sp-card{')
check('the sheet\'s own rules read the theme tokens or the shared tokens, no fixed light colour', !/#[0-9a-fA-F]{3,8}\b/.test(src.slice(src.indexOf('.kb8-kaby-banner'), src.indexOf('.kb8-kaby-banner') + 400).replace(/var\([^)]*\)/g, '')))
check('no uppercase transform on the new rules', !/text-transform\s*:\s*uppercase/.test(css))
check('the lent panel\'s embed rules read the theme tokens', !/#[0-9a-fA-F]{3,8}\b/.test(cust.slice(cust.indexOf('.kbkc-embed')).replace(/var\([^)]*\)/g, '')))
check('every client factory of the sheet is guarded (a missing seam never stops the sheet)', /try \{ const k = window\.__KB_KABY__/.test(src))

if (failed > 0) { console.log('\n' + failed + ' FAILED'); process.exit(1) }
console.log('\nkaby sheet: all checks OK')
