// Test of the first run's pure core: the shipped texts (4 languages), the language choice, the starter kit, the colour of a field, the
// conversation rules, the theme probe and the chat's cards. It runs the block marked KB-OB-CORE of packages/kybernos-plugin/client.js as-is
// (the client is one bundle with no relative imports, hence the extraction, same as test-brand.mjs), then reads the UI block and the
// stylesheet as text. The screens themselves are played on a DOM by test-onboarding-flow.mjs.
// Usage: node scripts/test-onboarding.mjs   (exit 0 = everything passes)
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadPacks } from '../packages/kybernos-plugin/domain-pack.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const src = readFileSync(root + 'packages/kybernos-plugin/client.js', 'utf8')
const brand = src.match(/\/\/ KB-BRAND-CORE-BEGIN([\s\S]*?)\/\/ KB-BRAND-CORE-END/)
const core = src.match(/\/\/ KB-OB-CORE-BEGIN([\s\S]*?)\/\/ KB-OB-CORE-END/)
const ui = src.match(/\/\/ KB-OB-UI-BEGIN([\s\S]*?)\/\/ KB-OB-UI-END/)
if (core === null || ui === null) { console.error('BLOCKS KB-OB-CORE / KB-OB-UI NOT FOUND in packages/kybernos-plugin/client.js'); process.exit(1) }
const names = 'KB_OB_LANGS, KB_OB_MODES, KB_OB_PROVIDERS, KB_OB_T, kbObPickLang, kbObText, kbObHasModel, kbObIsDark, kbObKeyShape, kbObProviderFromKey, kbObNeedModel, kbObModelDown, kbObNoModel, kbObPackText, kbObPackOf, kbObGoalsOf, kbObKitOf, kbObMenuOverlay, kbObFold, kbObDomainFromText, kbObMix, kbObContrast, kbObInk, kbObAccentCss, KB_OB_SURFACE, kbObCronLabel, kbObAutoMade, kbObMemoryText, kbObSkillText, KB_OB_PRESETS, kbObModeOf, kbObAgentsOf, KB_OB_HOME_TILE, kbObTileOrder, kbObTileSort, kbObFieldSkills, kbObFieldConnectors, kbObSections, kbObThemeOf, kbObThemeSeam, kbObThemeApplied, KB_OB_SENSITIVE, kbObCanAnswer, kbObStarterOf, kbObKitRows, kbObKitTodo, kbObAnswered, kbObAfterRead, kbObAfterWrite, kbObAfterNext, kbObAutoOffer, kbObSkillsUsed, KB_OB_AFTER, kbObThemes, kbObThemeFor, kbObThemeTaken, kbObStartInAssistant, kbObCover, KB_OB_STARTED'
const mod = await import('data:text/javascript,' + encodeURIComponent(core[1] + '\nexport { ' + names + ' }'))

let fails = 0
const eq = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) { fails++; console.log('FAIL', label, '| got', JSON.stringify(got), '| want', JSON.stringify(want)) } else console.log('ok  ', label)
}

/* ── 1. The shipped texts: four languages, no hole, same placeholders ────── */
const ids = mod.KB_OB_LANGS.map((l) => l.id)
eq('languages: English first (the default), then French, Spanish, Arabic', ids, ['en', 'fr', 'es', 'ar'])
eq('only Arabic is right-to-left', mod.KB_OB_LANGS.filter((l) => l.rtl).map((l) => l.id), ['ar'])
const keys = Object.keys(mod.KB_OB_T)
eq('every text has one entry per language', keys.filter((k) => mod.KB_OB_T[k].length !== ids.length), [])
eq('no text is empty', keys.filter((k) => mod.KB_OB_T[k].some((t) => typeof t !== 'string' || t.trim() === '')), [])
const holes = (t) => (t.match(/\{[a-z]+\}/g) || []).sort().join(',')
eq('every language keeps the placeholders of the English text', keys.filter((k) => mod.KB_OB_T[k].some((t) => holes(t) !== holes(mod.KB_OB_T[k][0]))), [])
eq('a translated text is not left as the English one (apart from names and shared words)',
  keys.filter((k) => {
    const [en, ...rest] = mod.KB_OB_T[k]
    return rest.every((t) => t === en) && !/^(chat\.|fin\.cloud|loc\.engine|loc\.pulled\.n|ok\.line)/.test(k) && en.length > 12
  }), [])
eq('no raw HTML or script marker in any text', keys.filter((k) => mod.KB_OB_T[k].some((t) => /<\/?[a-z]|javascript:|on[a-z]+=/i.test(t))), [])
eq('no raw HTML or script marker in any text', keys.filter((k) => mod.KB_OB_T[k].some((t) => /<\/?[a-z]|javascript:|on[a-z]+=/i.test(t))), [])

/* ── 2. The families of keys the UI builds by concatenation ──────────────── */
eq('the display mode ids are the ones the previous wizard stored', mod.KB_OB_MODES, ['code', 'bureau'])
const family = (list) => list.filter((k) => mod.KB_OB_T[k] === undefined)
// « Skip » opens a real new chat since 2026-11-26: the « Where to start? » screen and its texts are gone.
eq('no text is left of the screen « Skip » used to open', [Object.keys(mod.KB_OB_T).filter((k) => /^where\./.test(k)), /whereScreen|kb-ob-where/.test(ui[1])], [[], false])
eq('every step of the side list has a name', family(['signin', 'field', 'goal', 'kit'].map((id) => 'step.' + id)), [])
eq('every message of the key form and every refusal of a local install has a text', family(['format', 'invalid', 'denied', 'unreach', 'fail'].map((k) => 'key.err.' + k).concat(['noengine', 'busy', 'fail', 'connect'].map((k) => 'loc.' + k))), [])
const ownBlock = ui[1] + src.slice(src.indexOf('const KbFreeOffer'), src.indexOf("id: 'kybernos-first-answer'"))
const asked = new Set()
// Only whole keys: the families built by concatenation are checked above.
for (const m of ownBlock.matchAll(/\bT\('([a-z0-9.]+)'\s*[,)]/g)) asked.add(m[1])
eq('the screens and the cards ask for texts that exist', [...asked].filter((k) => mod.KB_OB_T[k] === undefined), [])
eq('and ask for a reasonable number of distinct texts', asked.size > 60, true)

/* ── 3. Which language the wizard starts in ──────────────────────────────── */
const pick = mod.kbObPickLang
eq('nothing known: English', pick(null, null), 'en')
eq('a shell in English: English', pick(null, 'en'), 'en')
eq('the app was set to French (the plugin stores « kybernos »): French', pick('kybernos', null), 'fr')
eq('the app choice wins over the shell', pick('en', 'fr'), 'en')
eq('a region tag is folded: es-ES', pick('es-ES', 'en'), 'es')
eq('an underscore tag is folded: ar_SA', pick('ar_SA', null), 'ar')
eq('the shell is used when the app has no choice', pick(null, 'fr'), 'fr')
eq('a language we do not ship falls back to the shell, then English', [pick('de', 'es'), pick('de', 'ja'), pick('', 'zz')], ['es', 'en', 'en'])
eq('rubbish is English', [pick(42, {}), pick(undefined, undefined)], ['en', 'en'])

/* ── 4. Texts ────────────────────────────────────────────────────────────── */
const T = mod.kbObText
eq('the first words, in the four languages', ids.map((l) => T(l, 'hi.t')), [mod.KB_OB_T['hi.t'][0], mod.KB_OB_T['hi.t'][1], mod.KB_OB_T['hi.t'][2], mod.KB_OB_T['hi.t'][3]])
eq('the words the brief fixes', [T('en', 'hi.t'), T('en', 'hi.s'), T('en', 'free.s'), T('en', 'free.ack'), T('en', 'nomodel.t')], ['Hi, I’m Kaby.', 'Sign in and we start.', 'Your prompts may be kept to improve them.', 'I understand', 'This chat can’t answer yet.'])
eq('placeholders are filled', T('en', 'si.na', { name: 'Apple' }).includes('Apple'), true)
eq('an unknown language reads English', T('de', 'start'), 'Start')
eq('an unknown key answers itself', T('en', 'nope.nothing'), 'nope.nothing')

/* ── 5a. The starter kit ─────────────────────────────────────────────────── */
const marketIds = [...src.slice(src.indexOf('const KB_MARKET_TEAMS = ['), src.indexOf('// Manifest read-only')).matchAll(/^        id: '([a-z0-9-]+)', name:/gm)].map((m) => m[1])
eq('the marketplace of the bundle holds the teams the packs point at', marketIds.sort(), ['inbound-closer', 'research-desk', 'studencik'])
const packs = loadPacks(root + 'packages/kybernos-plugin/domains').packs
const pack = (id) => mod.kbObPackOf(packs, id)
const edu = pack('edu')
eq('a field of work is found by its id, anything else is null', [pack('edu').id, mod.kbObPackOf(packs, 'nope'), mod.kbObPackOf(null, 'edu'), mod.kbObPackOf(packs, 7)], ['edu', null, null, null])
const names2 = (kit) => [kit.skills.map((x) => x.name), kit.teams]
eq('the kit of some goals is their skills and teams, each once, in the pack\'s order (not the order they were ticked)',
  names2(mod.kbObKitOf(edu, ['courses', 'exams'])), [['study-plan', 'flashcards', 'pdf', 'docx', 'quiz-builder'], ['studencik', 'research-desk']])
eq('a goal listed twice, or one the pack does not know, changes nothing', names2(mod.kbObKitOf(edu, ['exams', 'exams', 'nope'])), [['study-plan', 'flashcards'], ['studencik']])
eq('no goal, no pack or no list: an empty kit', [mod.kbObKitOf(edu, []), mod.kbObKitOf(null, ['exams']), mod.kbObKitOf(edu, null), mod.kbObKitOf(edu, 'exams')], Array(4).fill({ skills: [], teams: [], autos: [], soon: [], learn: null }))
eq('what is planned is listed once, whichever goals ask for it', mod.kbObKitOf(pack('sante'), ['notes', 'notes']).soon.map((x) => x.en), ['Cabinet Assistant team'])
eq('the automations of the ticked goals come with the kit, each once, in the pack\'s order', mod.kbObKitOf(pack('sante'), ['appointments', 'notes', 'appointments']).autos.map((x) => x.id), ['day-reports', 'tomorrow-reminders'])
eq('a skill the plugin ships is in the kit like any other, with the source that routes it to the plugin', mod.kbObKitOf(pack('sante'), ['notes']).skills.map((x) => x.source + ' ' + x.name), ['anthropics/skills pdf', 'anthropics/skills docx', 'kybernos consult-notes'])
eq('a skill of a kit carries what the install route needs: a GitHub source, a name, a text per language',
  packs.flatMap((p) => mod.kbObKitOf(p, p.goals.map((g) => g.id)).skills).filter((x) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x.name) || !/^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(x.source) && x.source !== 'kybernos' || mod.kbObPackText('en', x.d) === '' || typeof x.d.fr !== 'string').length, 0)
const kit = mod.kbObKitOf(edu, ['exams', 'courses'])
// What the kit offers is kbObKitRows + kbObKitTodo (below); the old « ticked by default » list (kbObKitDefaults) is gone with its tests.
eq('an automation already made is found by its name in any language the pack writes it in', [mod.kbObAutoMade(kit.autos.find((a) => a.id === 'revision-plan'), ['Mettre à jour mon plan de révision']), mod.kbObAutoMade(kit.autos.find((a) => a.id === 'revision-plan'), ['refresh my revision PLAN']), mod.kbObAutoMade(kit.autos.find((a) => a.id === 'revision-plan'), [])], [true, true, false])
// « Learn my business »: offered with every field once a goal is ticked, never one of the pack's own automations (those are created switched off)
eq('Learn my business is offered once a goal is ticked, and only then', [mod.kbObKitOf(edu, ['exams']).learn, mod.kbObKitOf(edu, []).learn, mod.kbObKitOf(null, ['exams']).learn], [{ id: 'learn-my-business', sensitive: false }, null, null])
eq('...it is not counted among the pack\'s own automations', mod.kbObKitOf(edu, ['exams']).autos.some((a) => a.id === 'learn-my-business'), false)
eq('Law and Health are the sensitive fields (their mail is never read)', ['droit', 'sante', 'immo', 'edu'].map((id) => { const pk = pack(id); return pk === null ? null : mod.kbObKitOf(pk, [pk.goals[0].id]).learn.sensitive }), [true, true, false, false])
eq('Learn my business is offered with only an own goal (no pack goal ticked), never without any goal', [mod.kbObKitOf(edu, [], true).learn, mod.kbObKitOf(edu, [], false).learn, mod.kbObKitOf(edu, [], undefined).learn, mod.kbObKitOf(null, [], true).learn], [{ id: 'learn-my-business', sensitive: false }, null, null, null])
eq('...and the kit of an own goal alone holds nothing else', (() => { const k = mod.kbObKitOf(edu, [], true); return [k.skills.length, k.teams.length, k.autos.length] })(), [0, 0, 0])
eq('the memory line names the goals of the pack and the ones the person wrote', mod.kbObMemoryText('en', 'Education', ['Exams', 'Prepare my thesis defence'], 'bureau', null), 'Field of work: Education. Wants help with: Exams, Prepare my thesis defence. Prefers: Office mode.')
eq('a skill reads in French, other languages read English', [mod.kbObSkillText('fr', kit.skills[0]), mod.kbObSkillText('es', kit.skills[0]), mod.kbObSkillText('ar', kit.skills[0])], ['Planifie les sessions de révision jusqu’à l’examen', 'Plan revision sessions up to the exam', 'Plan revision sessions up to the exam'])
eq('the memory sentence names the field, the goals and the display mode, in the wizard\'s language',
  [mod.kbObMemoryText('en', 'Health', ['Notes', 'Appointments'], 'bureau'), mod.kbObMemoryText('fr', 'Santé', ['Comptes rendus'], 'code')],
  ['Field of work: Health. Wants help with: Notes, Appointments. Prefers: Office mode.', 'Domaine : Santé. Veut de l’aide pour : Comptes rendus. Préfère : Mode Code.'])
eq('with only some of the three it says only that, with none it says nothing', [mod.kbObMemoryText('en', 'Law', [], null), mod.kbObMemoryText('en', null, ['Notes'], null), mod.kbObMemoryText('en', null, [], 'code'), mod.kbObMemoryText('en', null, null, null), mod.kbObMemoryText('en', '', [], 'nope')],
  ['Field of work: Law.', 'Wants help with: Notes.', 'Prefers: Coding mode.', null, null])

/* ── 5b'. Finding the field from a sentence, the colour, the schedule label ── */
eq('accents and capitals do not matter', [mod.kbObFold('Kiné À LYON'), mod.kbObFold(null)], ['kine a lyon', ''])
const field = (t) => mod.kbObDomainFromText(packs, t)
eq('a sentence finds its field, in French or English', [field('kiné en libéral à Lyon'), field('I am a lawyer in Paris'), field('agent immobilier, mandats et locataires'), field('prof de maths au lycée'), field('Comptable en cabinet'), field('community manager et SEO'), field('développeur backend')],
  ['sante', 'droit', 'immo', 'edu', 'fin', 'mkt', 'dev'])
eq('a keyword counts at the start of a word only', [field('luxe'), field('retail manager'), field('codex')], [null, 'com', 'dev'])
eq('nothing found, an empty sentence or no packs: no field', [field('xyzzy'), field(''), field(null), mod.kbObDomainFromText([], 'avocat'), mod.kbObDomainFromText(null, 'avocat')], Array(5).fill(null))
eq('a colour mixed with white or black stays a #rrggbb', [mod.kbObMix('#000000', '#ffffff', 0.5), mod.kbObMix('#1B7F76', '#ffffff', 0), mod.kbObMix('#1B7F76', '#ffffff', 1)], ['#808080', '#1b7f76', '#ffffff'])
eq('a schedule reads as words in the four languages, and an odd one as itself',
  [mod.kbObCronLabel('en', '0 17 * * 5'), mod.kbObCronLabel('en', '30 18 * * 1-5'), mod.kbObCronLabel('fr', '0 8 * * 1'), mod.kbObCronLabel('es', '0 9 5 * *'), mod.kbObCronLabel('ar', '0 8 * * *'), mod.kbObCronLabel('en', '*/5 * * * *'), mod.kbObCronLabel('en', null)],
  ['Fridays, 17:00', 'weekdays, 18:30', 'le lundi, 08:00', 'el día 5 de cada mes, 09:00', 'كل يوم، 08:00', '*/5 * * * *', ''])
eq('every schedule of every pack reads as words', packs.flatMap((p) => p.goals.flatMap((g) => g.automations.map((a) => mod.kbObCronLabel('en', a.cron)))).filter((t) => t.includes('*')), [])
eq('an automation already made is found by name, accents and capitals aside', [mod.kbObAutoMade(edu.goals[0].automations[0], ['Refresh my revision plan']), mod.kbObAutoMade(edu.goals[0].automations[0], ['METTRE à jour mon plan de revision']), mod.kbObAutoMade(edu.goals[0].automations[0], ['Other']), mod.kbObAutoMade(edu.goals[0].automations[0], null)], [true, true, false, false])

/* ── 5b. One accent per field, readable in both themes ───────────────────── */
eq('ten fields of work, each with a colour', [packs.length, packs.every((p) => /^#[0-9a-fA-F]{6}$/.test(p.accent))], [10, true])
eq('the accent as text reaches 4.5:1 on the hardest surface of each theme, for every field', packs.flatMap((p) => ['light', 'dark'].filter((t) => mod.kbObContrast(mod.kbObInk(p.accent, mod.KB_OB_SURFACE[t]), mod.KB_OB_SURFACE[t]) < 4.5).map((t) => p.id + ':' + t)), [])
eq('white text reads on the solid accent of every field', packs.filter((p) => mod.kbObContrast(mod.kbObInk(p.accent, '#ffffff'), '#ffffff') < 4.5).map((p) => p.id), [])
const accentCss = mod.kbObAccentCss(packs)
eq('one rule per field, from the pack, nothing else', [accentCss.split('\n').length, packs.every((p) => accentCss.includes('[data-pack="' + p.id + '"]') && accentCss.includes('--ob-accent:' + p.accent))], [10, true])
eq('a pack with an odd id or colour writes no rule', mod.kbObAccentCss([{ id: 'a"]{}', accent: '#000000' }, { id: 'ok-id', accent: 'red;}' }, null]), '')

/* ── 5c. The rules of the conversation ───────────────────────────────────── */
eq('law and health are the confidential fields', mod.KB_OB_SENSITIVE.slice().sort(), ['droit', 'sante'])
const can = mod.kbObCanAnswer
eq('the chat can answer with a key or a local model; an account needs at least one model; nothing at all cannot', [can({ model: 'key' }), can({ model: 'local' }), can({ model: 'cloud', accountModels: 2 }), can({ model: 'cloud', accountModels: null }), can({ model: 'cloud', accountModels: 0 }), can({ model: null, ready: 'cloud', accountModels: 0 }), can({ model: null, ready: null }), can({ model: 'later', ready: null })], [true, true, true, true, false, false, false, false])
eq('the first task: the person\'s own words, else the starter of the chosen goal, else of the first goal', [mod.kbObStarterOf('en', edu, ['exams'], '  my words '), mod.kbObStarterOf('en', edu, ['exams'], '') === mod.kbObPackText('en', edu.goals.find((g) => g.id === 'exams').starter), mod.kbObStarterOf('fr', edu, [], '') === mod.kbObPackText('fr', edu.goals[0].starter), mod.kbObStarterOf('en', null, [], '')], ['my words', true, true, ''])
const kitRows = mod.kbObKitRows(kit, { skills: ['pdf'], teams: [], autos: [] }, [{ id: 'studencik', name: 'Studencik' }, { id: 'research-desk', name: 'Research Desk' }])
eq('the rows of the kit: every skill, at most one team, every automation; what is there is marked', [kitRows.filter((r) => r.kind === 'skill').length, kitRows.filter((r) => r.kind === 'team').length, kitRows.filter((r) => r.kind === 'auto').length === kit.autos.length, kitRows.filter((r) => r.done).map((r) => r.key)], [kit.skills.length, 1, true, ['s:pdf']])
eq('a tap installs the rows that are on and not there yet', [mod.kbObKitTodo(kitRows, new Set(['s:docx'])).map((r) => r.key).includes('s:docx'), mod.kbObKitTodo(kitRows, new Set()).map((r) => r.key).includes('s:pdf'), mod.kbObKitTodo(kitRows, null).length], [false, false, kitRows.length - 1])
const step = (text, more) => ({ kind: 'assistant-step', data: { blocks: text === null ? [] : [{ kind: 'text', text }], finalNode: {}, ...more } })
eq('a chat has answered once a finished assistant step holds text (the engine\u2019s node shape)', [mod.kbObAnswered(null), mod.kbObAnswered([{ kind: 'user' }]), mod.kbObAnswered([step(null)]), mod.kbObAnswered([step('  ')]), mod.kbObAnswered([step('Hel', { finalNode: undefined })]), mod.kbObAnswered([{ kind: 'user' }, step('Hello')])], [false, false, false, false, false, true])
const store = new Map()
const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
mod.kbObAfterWrite(storage, { sid: 's1', step: 'about', account: true })
eq('what follows the first answer is kept in the page, read back, and removed', [mod.kbObAfterRead(storage).sid, (mod.kbObAfterWrite(storage, null), mod.kbObAfterRead(storage)), mod.kbObAfterRead({ getItem: () => '{"sid":3}' }), mod.kbObAfterRead({ getItem: () => { throw new Error('no') } })], ['s1', null, null, null])
{
  // The automation is offered after the first answer, off until yes; the skills added in silence show when they serve (owner, 2026-12-03).
  eq('after an automation offer comes « about », with the offer forgotten', mod.kbObAfterNext({ sid: 's', step: 'auto', account: true, auto: { name: 'x' } }, false), { sid: 's', step: 'about', account: true, auto: null })
  eq('an offer is kept as its words in the chosen language and its schedule', [mod.kbObAutoOffer({ name: { en: 'Weekly digest' }, prompt: { en: 'Sum up' }, cron: '0 9 * * 1' }, 'en'), mod.kbObAutoOffer({ name: { en: 'x' } }, 'en'), mod.kbObAutoOffer(null, 'en')], [{ name: 'Weekly digest', prompt: 'Sum up', cron: '0 9 * * 1' }, null, null])
  eq('the stored step may be « auto »', mod.kbObAfterRead({ getItem: () => '{"sid":"s","step":"auto"}' }).step, 'auto')
  const call = (name, args, extra) => ({ kind: 'tool-call', data: { root: { name, argsRaw: JSON.stringify(args), subCalls: [], ...(extra || {}) } } })
  const done = (name, args, isError) => ({ kind: 'tool-call', data: { root: { kind: 'tool-result', call: { name, argsRaw: JSON.stringify(args) }, isError: isError === true, subCalls: [] } } })
  eq('the skills a chat used are read from its skill calls, each once, three at most, nested calls included, failed ones and other tools left out',
    mod.kbObSkillsUsed([call('skill', { name: 'lesson-plan' }), done('Skill', { skill: 'grading' }), done('skill', { name: 'broken' }, true), call('read', { path: 'a' }), call('skill', { name: 'lesson-plan' }),
      { kind: 'tool-call', data: { root: { name: 'subagent', argsRaw: '{}', subCalls: [{ name: 'skill', argsRaw: '{"name":"quiz"}', subCalls: [] }, { name: 'skill', argsRaw: '{"name":"fourth"}', subCalls: [] }] } } }, { kind: 'assistant-step' }, null]),
    ['lesson-plan', 'grading', 'quiz'])
  eq('no node, no skill', [mod.kbObSkillsUsed(null), mod.kbObSkillsUsed([call('skill', 'not json')])], [[], []])
}
eq('the plans card comes once, after « about », only with an account, never in the phone app', [mod.kbObAfterNext({ sid: 's', step: 'about', account: true }, false).step, mod.kbObAfterNext({ sid: 's', step: 'about', account: false }, false), mod.kbObAfterNext({ sid: 's', step: 'about', account: true }, true), mod.kbObAfterNext({ sid: 's', step: 'plan', account: true }, false), mod.kbObAfterNext(null, false)], ['plan', null, null, null, null])

/* ── 5b''. The field's style: its preset id, the seam, and the one line (A1-kit-wizard) ── */
// A pack may name a style preset (`theme`, one id); the wizard applies it through the theme bundle's own seam when the kit is added, announces it
// with one plain line, and sends the id (or null) in the complete answer. The seam is READ here, never minted: a shape change belongs to its batch.
const themeOf = mod.kbObThemeOf
eq('kit theme: the pack theme id is read, an absent or invalid one answers null',
  [themeOf({ theme: 'cabinet-medical' }), themeOf({ theme: 'recrutement-ssii' }), themeOf({ theme: ' ' }), themeOf({}), themeOf({ theme: 42 }), themeOf(null), themeOf('sante')],
  ['cabinet-medical', 'recrutement-ssii', null, null, null, null, null])
const seamOf = mod.kbObThemeSeam
const appliedWith = mod.kbObThemeApplied
const accepting = () => ({ ok: true })
const throwingRead = Object.defineProperty({}, '__KB_THEME_APPLY__', { get() { throw new Error('boom') } })
eq('kit theme: the seam is read in try/catch and applied only when it accepts',
  {
    absent: seamOf({}), notAFunction: seamOf({ __KB_THEME_APPLY__: 'nope' }), getterThrows: seamOf(throwingRead), noWindow: seamOf(null), found: seamOf({ __KB_THEME_APPLY__: accepting }) === accepting,
    ok: await appliedWith({ __KB_THEME_APPLY__: accepting }, 'x'),
    refused: await appliedWith({ __KB_THEME_APPLY__: () => ({ ok: false, reason: 'no' }) }, 'x'),
    throws: await appliedWith({ __KB_THEME_APPLY__: () => { throw new Error('no') } }, 'x'),
    undefinedAnswer: await appliedWith({ __KB_THEME_APPLY__: () => undefined }, 'x'),
    garbage: await appliedWith({ __KB_THEME_APPLY__: () => 'ok' }, 'x'),
    missing: await appliedWith({}, 'x'),
    appliedNoWindow: await appliedWith(null, 'x'),
    promised: await appliedWith({ __KB_THEME_APPLY__: () => Promise.resolve({ ok: true }) }, 'x'),
    idIsTheArgument: await appliedWith({ __KB_THEME_APPLY__: (id) => (id === 'cabinet-medical' ? { ok: true } : { ok: false }) }, 'recrutement-ssii'),
  },
  { absent: null, notAFunction: null, getterThrows: null, noWindow: null, found: true, ok: true, refused: false, throws: false, undefinedAnswer: false, garbage: false, missing: false, appliedNoWindow: false, promised: true, idIsTheArgument: false })

/* ── 5b'''. The answer to the first question is a theme (2026-11-30) ──────── */
const themeSeam = (over = {}) => ({ v: 1, list: () => [{ id: 'assistant', kind: 'general' }, { id: 'cowork', kind: 'general' }, { id: 'droit', kind: 'trade' }], reloads: () => false, use: async () => ({ ok: true }), ...over })
eq('the Theme seam is taken only whole, in try/catch',
  [mod.kbObThemes({}), mod.kbObThemes({ __KB_THEMES__: { v: 1, list: () => [], use: () => null } }), mod.kbObThemes({ __KB_THEMES__: themeSeam({ v: 2 }) }), mod.kbObThemes(null), mod.kbObThemes({ __KB_THEMES__: themeSeam() }) !== null], [null, null, null, null, true])
eq('a trade answers its theme; « Something else », own words and a field with no theme answer Assistant',
  ['droit', 'general', 'nope', 'cowork'].map((f) => mod.kbObThemeFor(themeSeam(), f)), ['droit', 'assistant', 'assistant', 'assistant'])
const used = []
const taking = (over) => ({ __KB_THEMES__: themeSeam({ use: async (id) => { used.push(id); return { ok: true } }, ...over }) })
eq('the theme is taken only when the page stays, and only a yes counts',
  [await mod.kbObThemeTaken(taking(), 'droit'), await mod.kbObThemeTaken(taking({ reloads: () => true }), 'droit'), await mod.kbObThemeTaken(taking({ use: async () => ({ ok: false }) }), 'droit'),
    await mod.kbObThemeTaken(taking({ use: async () => { throw new Error('no') } }), 'droit'), await mod.kbObThemeTaken(taking({ list: () => { throw new Error('no') } }), 'droit'), await mod.kbObThemeTaken({}, 'droit'), used],
  [true, false, false, false, false, false, ['droit']])
eq('each card shows the photograph of its theme; « Something else » shows the one of Assistant, and an id never leaves the folder',
  [mod.kbObCover('edu'), mod.kbObCover('general'), mod.kbObCover('a/b')], ['/kybernos-theme/covers/edu.jpg', '/kybernos-theme/covers/assistant.jpg', '/kybernos-theme/covers/a%2Fb.jpg'])
/** A page as the display left it, and what was asked of its seam. */
const displayPage = (o = {}) => {
  const asked = []
  const stored = o.stored || new Map()
  const seam = { state: () => ({ pref: o.seamPref || 'auto', mode: o.mode || 'complete' }), set: async (v) => { asked.push(v); return o.taken !== false } }
  const w = {
    asked, stored, ticks: 0,
    document: { documentElement: { getAttribute: (k) => ({ 'data-kb-mode': o.mode || 'complete', 'data-kb-mode-source': o.source || 'default' })[k] || null } },
    sessionStorage: o.noStorage === true ? { getItem: () => { throw new Error('no') }, setItem: () => {} } : { getItem: (k) => (stored.has(k) ? stored.get(k) : null), setItem: (k, v) => stored.set(k, v) },
    setTimeout: (fn) => { w.ticks += 1; if (w.ticks === o.late) w.__KB_MODE__ = seam; setTimeout(fn, 0) },
    __KB_MODE__: o.seam === false || o.late !== undefined ? undefined : seam,
  }
  return w
}
const starts = async (o) => { const w = displayPage(o); return [await mod.kbObStartInAssistant(w), w.asked] }
eq('a new person on a computer is put in Assistant before the first run opens', await starts(), [true, ['simple']])
const once = new Map()
await mod.kbObStartInAssistant(displayPage({ stored: once }))
eq('once a tab: a choice that was not kept never draws the page twice', [await starts({ stored: once }), once.get(mod.KB_OB_STARTED)], [[false, []], '1'])
eq('the phone app, a touch screen, a choice made before, a page with no display and one with no storage are left as they are',
  [await starts({ source: 'shell' }), await starts({ source: 'touch', mode: 'simple' }), await starts({ source: 'choice' }), await starts({ seam: false }), await starts({ noStorage: true }), await starts({ seamPref: 'creator' }), await starts({ taken: false })],
  [[false, []], [false, []], [false, []], [false, []], [false, []], [false, []], [false, ['simple']]])
const chosen = displayPage({ source: 'choice' })
await mod.kbObStartInAssistant(chosen)
eq('a display that comes a moment later is waited for; nothing is waited for where nothing will be asked', [await starts({ late: 3 }), await mod.kbObStartInAssistant(null), chosen.ticks], [[true, ['simple']], false, 0])
eq('only a first run asks for it, and a page that is not drawn again still gets the first run', /j\.firstRun === true && \(await kbObStartInAssistant\(win\)\)\) \{ win\.setTimeout\(\(\) => show\(j\), 8000\); return \}/.test(src), true)

/* ── 5c. The menu wording a pack gives ───────────────────────────────────── */
const health = pack('sante')
eq('a field never renames the menu, in any language (owner, 2026-11-26)', ['fr', 'en', 'es', 'ar'].map((l) => mod.kbObMenuOverlay(health, l).labels), [{}, {}, {}, {}])
eq('a pack hides the rows it names', [mod.kbObMenuOverlay(health, 'en').hide, mod.kbObMenuOverlay(pack('dev'), 'en')], [['documents'], { labels: {}, hide: [] }])
eq('no pack, a pack without a menu or a pack with odd values: the menu is left as it is',
  [mod.kbObMenuOverlay(null, 'en'), mod.kbObMenuOverlay({}, 'en'), mod.kbObMenuOverlay({ menu: { labels: { dashboards: 3, aiteams: { en: 'Team' } }, hide: [1, 'documents'] } }, 'en')],
  [{ labels: {}, hide: [] }, { labels: {}, hide: [] }, { labels: {}, hide: ['documents'] }])

/* ── 5d. What a field puts forward on the pages ──────────────────────────── */
const law = pack('droit')
eq('the creation tiles a field wants first are its new-chat templates read as tiles, the rest have no tile',
  [mod.kbObTileOrder(law), mod.kbObTileOrder(pack('mkt')), mod.kbObTileOrder(pack('dev')), mod.kbObTileOrder(null), mod.kbObTileOrder({})], [['documents', 'spreadsheets'], ['slides', 'images', 'documents'], ['websites'], [], []])
eq('every template of a pack that has a tile maps to one of the Creations tiles', packs.every((p) => mod.kbObTileOrder(p).every((t) => ['slides', 'websites', 'documents', 'spreadsheets', 'images', 'av', 'miniapp'].indexOf(t) >= 0)), true)
const tileIds = ['slides', 'websites', 'documents', 'spreadsheets', 'images', 'av', 'miniapp'].map((id) => ({ id }))
eq('the tiles come in the field\'s order and the others keep theirs; the list is a new one',
  [mod.kbObTileSort(tileIds, ['documents', 'spreadsheets']).map((d) => d.id), mod.kbObTileSort(tileIds, []).map((d) => d.id), mod.kbObTileSort(tileIds, ['av', 'nope', 'slides']).map((d) => d.id), mod.kbObTileSort(tileIds, ['documents']) === tileIds],
  [['documents', 'spreadsheets', 'slides', 'websites', 'images', 'av', 'miniapp'], ['slides', 'websites', 'documents', 'spreadsheets', 'images', 'av', 'miniapp'], ['av', 'slides', 'websites', 'documents', 'spreadsheets', 'images', 'miniapp'], false])
const fs = mod.kbObFieldSkills(law, ['deadlines'], 'fr')
eq('the skills of a field: each once, the ticked goal\'s first, with the goal and the pack\'s text in the language',
  [fs[0].name, fs[0].goal, fs[0].ticked, fs[0].shipped, fs[0].d === 'Contrôle les délais de procédure et de prescription à partir de la date de départ.' || fs[0].d.length > 0, fs.filter((x) => x.ticked).length, new Set(fs.map((x) => x.name)).size === fs.length],
  ['deadline-check', 'Échéances', true, true, true, 1, true])
eq('no goal ticked: the field\'s skills in the pack\'s order, none flagged; a language the pack does not write reads English; at most eight',
  [mod.kbObFieldSkills(law, [], 'en').some((x) => x.ticked), mod.kbObFieldSkills(law, [], 'es')[0].goal, mod.kbObFieldSkills(law, null, 'en')[0].name, packs.every((p) => mod.kbObFieldSkills(p, [], 'en').length <= 8), mod.kbObFieldSkills(law, [], 'en', 2).length],
  [false, 'Contracts', 'review-contract', true, 2])
eq('the apps of a field: each once, the ticked goal\'s first, with the goal; at most eight; none for no pack',
  [mod.kbObFieldConnectors(law, ['deadlines'], 'en').slice(0, 2), new Set(mod.kbObFieldConnectors(law, [], 'en').map((x) => x.app)).size === mod.kbObFieldConnectors(law, [], 'en').length, packs.every((p) => { const l = mod.kbObFieldConnectors(p, [], 'en'); return l.length >= 1 && l.length <= 8 }), mod.kbObFieldConnectors(null, [], 'en'), mod.kbObFieldSkills(null, [], 'en')],
  [[{ app: 'googlecalendar', goal: 'Deadlines', ticked: true }, { app: 'outlook', goal: 'Deadlines', ticked: true }], true, true, [], []])
eq('an unknown goal id is ignored and a skill shared by two goals shows once under the first', [mod.kbObFieldSkills(law, ['nope'], 'en').some((x) => x.ticked), mod.kbObFieldSkills(law, ['drafting', 'contracts'], 'en').filter((x) => x.name === 'docx').length], [false, 1])

/* ── 5e. What a field presets ────────────────────────────────────────────── */
const dev = pack('dev')
eq('a field starts in its display mode and with its agents preset, with the reason it gives: Development codes and acts, Law and Health are careful, anything else is balanced',
  [mod.kbObModeOf(dev), mod.kbObModeOf(pack('droit')), mod.kbObAgentsOf(dev).preset, mod.kbObAgentsOf(pack('droit')).preset, mod.kbObAgentsOf(pack('sante')).preset, mod.kbObAgentsOf(pack('edu')).preset, mod.kbObPackText('fr', mod.kbObAgentsOf(pack('droit')).why).startsWith('Secret professionnel')],
  ['code', 'bureau', 'auto', 'prudent', 'prudent', 'balanced', true])
eq('no pack or a pack without the keys: office mode and balanced, no reason', [mod.kbObModeOf(null), mod.kbObAgentsOf(null), mod.kbObModeOf({}), mod.kbObAgentsOf({ agents: { preset: 'wild' } })], ['bureau', { preset: 'balanced', why: null }, 'bureau', { preset: 'balanced', why: null }])
eq('the memory sentence carries what the person said and how much the agents may do alone',
  [mod.kbObMemoryText('en', 'Law', ['Contracts'], 'bureau', { site: 'roux-avocat.example', profile: 'linkedin.com/in/claire-roux', words: 'Family law.', agents: 'prudent' })],
  ['Field of work: Law. Wants help with: Contracts. Prefers: Office mode. Website: roux-avocat.example. Profile: linkedin.com/in/claire-roux. In their own words: Family law. Agents: careful, they prepare drafts and never send without approval.'])
eq('empty answers and an unknown preset add nothing; the extra alone still makes a sentence', [mod.kbObMemoryText('en', 'Law', [], null, { site: '', profile: '', words: '', agents: 'wild' }), mod.kbObMemoryText('fr', null, [], null, { agents: 'auto' }), mod.kbObMemoryText('en', null, [], null, null)],
  ['Field of work: Law.', 'Agents : autonomes, ils agissent seuls et préviennent.', null])

/* ── 5b. The pasted key ──────────────────────────────────────────────────── */
eq('a key is one printable string of 8 to 400 characters', [mod.kbObKeyShape('sk-ant-api03-abcdefghij'), mod.kbObKeyShape('  sk-0123456789 \n')], ['sk-ant-api03-abcdefghij', 'sk-0123456789'])
eq('what is not a key is refused', ['', 'short', 'with space 123456789', 'tab\tkey-0123456789', 'é-0123456789ab', 'x'.repeat(401), 42, null, undefined].map((v) => mod.kbObKeyShape(v)), Array(9).fill(null))
eq('the provider is named by the prefixes that are unambiguous', [mod.kbObProviderFromKey('sk-ant-api03-x'), mod.kbObProviderFromKey('AIzaSyabc'), mod.kbObProviderFromKey('sk-proj-abc'), mod.kbObProviderFromKey(''), mod.kbObProviderFromKey(7)], ['anthropic', 'google', null, null, null])

/* ── 5c. « Other providers » ─────────────────────────────────────────────── */
const cat = [
  { id: 'openrouter', nom: 'OpenRouter', libre: true }, { id: 'nvidia', nom: 'NVIDIA NIM', libre: true },
  { id: 'openai', nom: 'OpenAI' }, { id: 'groq', nom: 'Groq' }, { id: 'zzz-small', nom: 'Zzz Small Lab' }, { id: 'abc-cloud', nom: 'ABC Cloud' },
]
const sec = (q) => mod.kbObSections(cat, ['openai', 'openrouter', 'groq', 'missing'], q).map((x) => [x.id, x.items.map((p) => p.id)])
eq('no search: the free-quota ones, the popular ones in the given order, then all the others', sec(''), [['free', ['openrouter', 'nvidia']], ['pop', ['openai', 'groq']], ['all', ['zzz-small', 'abc-cloud']]])
eq('a free provider is shown once, in « free », even when it is popular; an unknown popular id is ignored', sec('').flat(1).filter((x) => Array.isArray(x)).flat().filter((id) => id === 'openrouter').length, 1)
eq('a search is one flat list that matches the name or the id, whatever the case', [sec(' ROU'), sec('nim'), sec('small')], [[['res', ['openrouter']]], [['res', ['nvidia']]], [['res', ['zzz-small']]]])
eq('a search with no match keeps its (empty) list so the screen can say so', sec('nothing-like-it'), [['res', []]])
eq('nothing breaks on a missing or malformed catalogue', [mod.kbObSections(null, null, ''), mod.kbObSections([null, 3, { id: 'x' }], [], ''), mod.kbObSections(undefined, undefined, 'a')].map((r) => r.map((x) => [x.id, x.items.length])), [[], [], [['res', 0]]])
eq('the four providers of the wizard each have a logo of the models page, and « other » none', mod.KB_OB_PROVIDERS.map((p) => p.logo), ['anthropic', 'openai', 'deepseek', 'google', null])

/* ── 6. Light or dark ────────────────────────────────────────────────────── */
const dark = mod.kbObIsDark
eq('the dark page of the site', dark('rgb(23, 24, 26)'), true)
eq('the cream page of the site', dark('rgb(246, 244, 238)'), false)
eq('white', dark('rgb(255, 255, 255)'), false)
eq('black', dark('rgba(0, 0, 0, 1)'), true)
eq('transparent says nothing', [dark('rgba(0, 0, 0, 0)'), dark('transparent'), dark('')], [null, null, null])

/* ── 7b. The card: a failed turn that wants a model ──────────────────────── */
// The shapes below are the ones read from the real chat (useChat): nodes.valuesCache and navigation.current.
const SENTENCE = 'llm-pi-ai: no credential for provider route "xiaomi-token-plan-ams"; its profile resolves XIAOMI_TOKEN_PLAN_AMS_API_KEY, which is not set — store XIAOMI_TOKEN_PLAN_AMS_API_KEY through the credentials service'
const errNode = (turn, code, message) => ({ key: turn + ':turn-error', kind: 'turn-error', data: { kind: 'error', seq: 19, turn, step: 1, message, code } })
const other = { key: '12:turn-process1', kind: 'turn-process', data: { turn: 1 } }
const need = mod.kbObNeedModel
eq('no nodes, junk: nothing', [need(null, []), need(undefined, null), need('x', 7), need({}, [])].every((v) => v === null), true)
eq('no failed turn: nothing', need([other], [{ turn: 1, prompt: 'hi' }]), null)
eq('another failure code: nothing (the card is only for a missing key)', need([errNode(1, 'RATE_LIMIT', 'slow down')], [{ turn: 1, prompt: 'hi' }]), null)
eq('a missing key is read: the route, the reference, the message to put back',
  JSON.stringify(need([other, errNode(1, 'MISSING_CREDENTIAL', SENTENCE)], [{ turn: 1, prompt: 'Hello, are you there?' }])),
  JSON.stringify({ turn: 1, route: 'xiaomi-token-plan-ams', ref: 'XIAOMI_TOKEN_PLAN_AMS_API_KEY', prompt: 'Hello, are you there?' }))
eq('a sentence of another shape still shows the card, without a route or a reference',
  JSON.stringify(need([errNode(2, 'MISSING_CREDENTIAL', 'something else')], [{ turn: 1, prompt: 'a' }, { turn: 2, prompt: 'b' }])),
  JSON.stringify({ turn: 2, route: null, ref: null, prompt: 'b' }))
eq('only the latest turn counts: after a new message the card is gone',
  need([errNode(1, 'MISSING_CREDENTIAL', SENTENCE)], [{ turn: 1, prompt: 'a' }, { turn: 2, prompt: 'b' }]), null)
eq('and it is back when that new turn fails the same way',
  need([errNode(1, 'MISSING_CREDENTIAL', SENTENCE), errNode(2, 'MISSING_CREDENTIAL', SENTENCE)], [{ turn: 1, prompt: 'a' }, { turn: 2, prompt: 'b' }]).turn, 2)
eq('a reference that is not a *_API_KEY name is not taken',
  need([errNode(1, 'MISSING_CREDENTIAL', 'provider route "x"; its profile resolves PATH, which is not set')], [{ turn: 1, prompt: 'a' }]).ref, null)
eq('a route cannot carry a quote or a line break out of the sentence',
  need([errNode(1, 'MISSING_CREDENTIAL', 'provider route "a\nb"; its profile resolves K_API_KEY, x')], [{ turn: 1, prompt: 'a' }]).route, null)
eq('the model is chosen after each way is connected: the account, the key and the local model', [/autoSelect\('kybernos'\)/.test(ui[1]), /await autoSelect\(provider\)/.test(ui[1]), /autoSelect\('ollama-local', id\)/.test(ui[1])], [true, true, true])
eq('the first run offers no free model, and asks for none', [/opencode|auto-enable/.test(ui[1]), /'other\.free|'free\.go'|'conf\./.test(core[1])], [false, false])
eq('the chat\'s card asks for it on behalf of that chat, forced', /body\.sessionId = env\.sessionId; body\.force = true/.test(ui[1]), true)
eq('every text the card asks for exists', [...src.matchAll(/\bT\('(nm\.[a-z.]+)'/g)].map((m) => m[1]).filter((k, i, a) => a.indexOf(k) === i && mod.KB_OB_T[k] === undefined), [])
eq('the card sits above the composer, in the input dock', /name: 'conversation\.input\.dock', id: 'kybernos-need-model'/.test(src), true)
eq('the card reads the failure from the chat, not from the DOM', /useChat\(\(c\) => \{ try \{ return c\.nodes\.valuesCache/.test(src), true)
eq('the card puts the message back, it does not send it', /kbPrefillDraft\(need\.prompt/.test(src) && !/inputActions\.submit|\.submit\(\)/.test(src.slice(src.indexOf('const KbNeedModel'), src.indexOf('const KbNeedModel') + 6000)), true)

/* ── 7b''. The card under a failed turn whose model was down or busy (T-021 of the soft-takeoff recette) ──────────────────── */
// The engine prints the server's body as it came (`502: {"message": …}`, code SERVER; `429: …`, code RATE_LIMIT) in its red row, which stays: this card says it in plain words.
const down = mod.kbObModelDown
const RAW502 = '502: {"message":"The model is temporarily unavailable.","type":"server_error","param":null,"code":"upstream_unavailable"}'
eq('no nodes, junk: nothing', [down(null, []), down(undefined, null), down('x', 7), down({}, [])].every((v) => v === null), true)
eq('no failed turn: nothing', down([other], [{ turn: 1, prompt: 'hi' }]), null)
eq('a missing key is not this card\'s (the card above has it)', down([errNode(1, 'MISSING_CREDENTIAL', SENTENCE)], [{ turn: 1, prompt: 'hi' }]), null)
eq('a 502 (code SERVER) reads as « down », with the message to put back',
  JSON.stringify(down([other, errNode(1, 'SERVER', RAW502)], [{ turn: 1, prompt: 'Hello?' }])), JSON.stringify({ turn: 1, kind: 'down', prompt: 'Hello?' }))
eq('a 429 (code RATE_LIMIT) reads as « busy »', down([errNode(1, 'RATE_LIMIT', '429: slow down')], [{ turn: 1, prompt: 'a' }]).kind, 'busy')
eq('a key its provider refused reads as « key », with a way to check it', down([errNode(1, 'KEY_REFUSED', 'x')], [{ turn: 1, prompt: 'a' }]).kind === 'key' && /'data-kb': 'model-down-key'/.test(src), true)
eq('a key Auto Mode worked around is said in its own card, told once, and it blocks nothing', /'data-kb': 'key-refused', role: 'status'/.test(src) && /refused-keys', \{ method: 'POST'/.test(src), true)
eq('a call turned away by the supplier behind Kybernos Cloud reads as « cloud »', down([errNode(1, 'CLOUD_UNAVAILABLE', 'x')], [{ turn: 1, prompt: 'a' }]).kind, 'cloud')
eq('only the latest turn counts: after a new message the card is gone', down([errNode(1, 'SERVER', RAW502)], [{ turn: 1, prompt: 'a' }, { turn: 2, prompt: 'b' }]), null)
eq('and it is back when that new turn fails the same way, with that turn\'s message',
  JSON.stringify(down([errNode(1, 'SERVER', RAW502), errNode(2, 'RATE_LIMIT', '429')], [{ turn: 1, prompt: 'a' }, { turn: 2, prompt: 'b' }])), JSON.stringify({ turn: 2, kind: 'busy', prompt: 'b' }))
eq('the card never shows the server\'s body: its texts hold no JSON, no status code and no technical word',
  ['nm.down.t.down', 'nm.down.s.down', 'nm.down.t.busy', 'nm.down.s.busy', 'nm.down.t.cloud', 'nm.down.s.cloud', 'nm.down.t.key', 'nm.down.s.key', 'nm.down.t.gone', 'nm.down.s.gone', 'nm.down.t.quota', 'nm.down.s.quota', 'nm.key.check', 'nm.key.t', 'nm.key.s', 'nm.down.pick'].every((k) => mod.KB_OB_T[k].length === 4 && mod.KB_OB_T[k].every((t) => t.length > 8 && !/[{}]|\b(50[0-9]|429|json|server_error|upstream)\b/i.test(t.replace(/\{name\}/g, '')))), true)
eq('the card sits in the input dock, beside the other one', /name: 'conversation\.input\.dock', id: 'kybernos-model-down'/.test(src), true)
{
  const card = src.slice(src.indexOf('const KbModelDown'), src.indexOf("id: 'kybernos-model-down'"))
  eq('it reads the failure from the chat, puts the message back and never sends it', /useChat\(\(c\) => \{ try \{ return c\.nodes\.valuesCache/.test(card) && /kbPrefillDraft\(down\.prompt/.test(card) && !/inputActions\.submit|\.submit\(\)/.test(card), true)
  eq('it opens the model selector of its own conversation', /'data-kb': 'model-down-pick', onClick: pick/.test(card) && /\.kbmsl-trigger/.test(card), true)
  eq('it can be closed, and carries a hook for the checks', /kbnm-x/.test(card) && /'data-kb': 'model-down'/.test(card), true)
}

/* ── 7b'. The card before any failure: the engine's catalog holds no model at all (AC-03, account campaign 2026-10-18) ──────────── */
// The picker says « No models available. » with nothing to do about it (the engine's own words): the dock says it in a person's words and offers the two ways forward.
// The shape is the engine's shared catalog snapshot (`ctx.modelDirectories.catalog.store`): { value: { groups: [{ id, models: [...] }] } | null, status }.
const noModel = mod.kbObNoModel
eq('nothing read, junk: no verdict (the card stays away)', [noModel(null), noModel(undefined), noModel('x'), noModel(7), noModel([]), noModel({})].every((v) => v === false), true)
eq('a catalog that has not loaded yet (no value): not « empty »', [noModel({ status: 'idle', value: null }), noModel({ status: 'loading', value: null }), noModel({ status: 'error', value: null, error: 'x' })].every((v) => v === false), true)
eq('a value that is not a list of groups: not « empty »', [noModel({ status: 'ready', value: {} }), noModel({ status: 'ready', value: { groups: 'none' } }), noModel({ status: 'ready', value: { groups: null } })].every((v) => v === false), true)
eq('loaded, no group at all: no model', noModel({ status: 'ready', value: { groups: [] } }), true)
eq('loaded, groups with no model (or a group that is not one): no model', noModel({ status: 'ready', value: { groups: [{ id: 'a', models: [] }, { id: 'b' }, null, 'c'] } }), true)
eq('one model in any group: there is a model', noModel({ status: 'ready', value: { groups: [{ id: 'a', models: [] }, { id: 'b', models: [{ id: 'm' }] }] } }), false)
eq('the verdict follows the last value even while the catalog reloads (no flicker when a credential changes)', [noModel({ status: 'loading', value: { groups: [] } }), noModel({ status: 'idle', value: { groups: [{ models: [{ id: 'm' }] }] } })], [true, false])
{
  const card = src.slice(src.indexOf('const KbNeedModel'), src.indexOf("ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register(\n      { name: 'conversation.input.dock', id: 'kybernos-need-model'"))
  eq('the card reads the engine\'s own catalog and follows it (subscribe), through a guarded read', /ctx\.get\('modelDirectories'\)/.test(src) && /\.catalog\.store/.test(src) && /store\.subscribe\(/.test(card), true)
  eq('a failed turn that wants a key keeps its own card: the empty one is only for when there is no such failure', /need === null/.test(card) && /kbObNoModel\(/.test(card), true)
  eq('it says it is signed in or not from the account status, and offers the sign-in only to someone who is not', /fetch\('\/kybernos-cloud\/status'/.test(card) && /connected === true/.test(card), true)
  eq('« Sign in to Kybernos » opens the account sheet (the window event the Models page uses)', /new CustomEvent\('kybernos-cloud:open'\)/.test(card), true)
  eq('« Add a model » opens Settings on the AI Providers and Models page', /kbOpenSettingsPage\(\['kybernos-models'/.test(card), true)
  eq('it can be dismissed for the rest of the page (no nag on every chat)', /kbNoModelAway/.test(card), true)
  eq('and it carries a hook for the checks', /'data-kb': 'no-model'/.test(card), true)
  eq('the wizard\'s « open Settings » and the card\'s are ONE helper (the wizard had its own copy)', (src.match(/const kbOpenSettingsPage = /g) || []).length === 1 && /openSettings: \(names\) => kbOpenSettingsPage\(names\)/.test(src), true)
  for (const k of ['nm.none.t', 'nm.none.s', 'nm.none.s.in', 'nm.none.signin', 'nm.none.link', 'nm.none.add']) eq('the text ' + k + ' exists in the four languages and says something in each', mod.KB_OB_T[k] !== undefined && mod.KB_OB_T[k].length === 4 && mod.KB_OB_T[k].every((t) => t.trim().length > 3), true)
  eq('the empty card says what to do in English, in plain words (sign in or add a model)', /sign in/i.test(mod.KB_OB_T['nm.none.s'][0]) && /add a model/i.test(mod.KB_OB_T['nm.none.s'][0]), true)
  eq('the buttons are named for what they do', [mod.KB_OB_T['nm.none.signin'][0], mod.KB_OB_T['nm.none.add'][0]], ['Sign in to Kybernos', 'Add a model'])
}

// R-A5-03: on a phone the card's cross is a 44 px target (it measured 24 x 36)
eq('on a phone the card\'s dismiss cross is 44 x 44', /@media \(max-width:700px\)\{\.kbnm-x\{top:0;inset-inline-end:0;width:44px;height:44px\}\.kbnm-t\{padding-inline-end:44px\}\}/.test(src), true)

eq('on a phone the card\'s buttons (sign in, add a model, save the key) are 44 px high', /@media \(max-width:700px\)\{\.kbnm-btn\{height:44px\}\}/.test(src), true)


/* ── 7c. « Use free models » on the empty card, and the two cards after the first answer ── */
{
  const offer = src.slice(src.indexOf('const KbFreeOffer'), src.indexOf('const kbNoModelCard'))
  // Since 2026-12-07 the free models are the Kybernos Cloud catalogue's $0 ones (Vercel AI Gateway), not OpenCode's locked tier: the card asks
  // the account's catalogue, offers them only when it has one, and makes the first one the person's choice.
  eq('the empty card offers the free Kybernos Cloud models behind the same acknowledgement', [/'free\.ack'/.test(offer), /disabled: ackPair\[0\] !== true/.test(offer), /'\/kybernos-cloud\/models'/.test(offer), /chosen: true/.test(offer), /auto-enable|opencode-free/.test(offer), /KbFreeOffer, \{ lang: lang \}/.test(src), offer.indexOf('/kybernos-cloud/llm/accept') > 0 && offer.indexOf('/kybernos-cloud/llm/accept') < offer.indexOf('/kybernos/model/auto'), /no-model-statement/.test(offer)], [true, true, true, true, false, true, true, true])
  const after = src.slice(src.indexOf('const KbObAfter'), src.indexOf("id: 'kybernos-first-answer'"))
  eq('the cards after the first answer sit in the input dock, wait for an answer, and are one at a time', [/name: 'conversation\.input\.dock', id: 'kybernos-first-answer'/.test(src), /!kbObAnswered\(nodes\)\) return null/.test(after), /state\.sid !== sid/.test(after)], [true, true, true])
  eq('« Not now » is always there, nothing is sent without a press, and « Learn my business » is an unticked box shown only with pages to read', [/'first-about-no'/.test(after), /'first-plan-no'/.test(after), /learnPair = React\.useState\(false\)/.test(after), /pages \? h\('label'/.test(after)], [true, true, true, true])
  eq('the plans card shows no price and no form, opens the account\'s upgrade view, and is never in the phone app', [/upgrade === null \|\| phone\) return null/.test(after), /upgrade\.open\(\)/.test(after), /price|\$\{|€/.test(after.slice(after.indexOf("state.step === 'plan'"), after.indexOf('const about ='))), /h\('form'/.test(after)], [true, true, false, false])
  eq('the automation is made only by « Yes », turned on there, and « No thanks » makes nothing', [/'first-auto-yes'/.test(after), /'first-auto-no'/.test(after), (after.match(/action: 'create'/g) || []).length, /btn\('', T\('auto\.no'\), done,/.test(after)], [true, true, 1, true])
  eq('the skill line points to the Skills page, a page the Settings nav knows', [/kbOpenSettingsPage\(\['kybernos-skills'\]\)/.test(after), /id: 'kybernos-skills', order/.test(readFileSync(root + 'packages/kybernos-skills/client.js', 'utf8'))], [true, true])
  const send = src.slice(src.indexOf('const kbSendInNewChat'), src.indexOf('window.__KB_SEND__ = kbSendInNewChat'))
  eq('the first task is sent from a new chat, and only left as a draft where the person already wrote one', [/shell\.actions\.submit\(\)/.test(send), /reused === true && before\.trim\(\) !== ''/.test(send), /kbAwaitNewSession\(/.test(send)], [true, true, true])
}

/* ── 8. Reading the client file ──────────────────────────────────────────── */
eq('the UI block holds no personal path', /\/Users\//.test(core[1] + ui[1]), false)
eq('the old wizard is gone: its classes, texts and screens', [/'ob\.(bienvenue|metier|slogan|suivant)/.test(src), /kb-ob-tiles|kb-ob-pv-|kbObPlan\(|kbObPreviewOf|KB_OB_ROWS/.test(src)], [false, false])
// A key written twice in the table silently takes the second sentence (« Not quite » once showed « Not now »).
{
  const keys = [...core[1].slice(core[1].indexOf('const KB_OB_T'), core[1].indexOf('const KB_OB_T') + 200000).matchAll(/^\s{6}'([a-z0-9.]+)': \[/gm)].map((m) => m[1])
  eq('every sentence of the first run has one key, written once', [keys.length > 50, keys.filter((k, i) => keys.indexOf(k) !== i)], [true, []])
}
// The welcome waits for the person: four promises and one button, no timer that takes it away (owner, 2026-12-03).
eq('the welcome: four promises, one button, no timer', [(ui[1].match(/'wel\.p[1-4]'/g) || []).length + (ui[1].match(/T\('wel\.p' \+ n\)/g) || []).length, /data-ob-first', 'start'/.test(ui[1]), /later\('splash'/.test(ui[1])], [1, true, false])
eq('Arabic is a right-to-left base of the app too', /KB_RTL_BASES = \[[^\]]*'ar'/.test(src), true)
eq('the wizard never calls a host route it does not know', [...ui[1].matchAll(/'(\/(?:kybernos-cloud|kybernos-models|kybernos|modeles-locaux|free-llms)[^']*)'/g)].map((m) => m[1]).filter((p, i, a) => a.indexOf(p) === i).sort(),
  ['/kybernos-cloud/computer/open', '/kybernos-cloud/connections', '/kybernos-cloud/connections/apps', '/kybernos-cloud/connections/item?id=', '/kybernos-cloud/connections/link', '/kybernos-cloud/connections/logo?slug=', '/kybernos-cloud/disconnect', '/kybernos-cloud/legal', '/kybernos-cloud/memory/add', '/kybernos-cloud/memory/update', '/kybernos-cloud/poll', '/kybernos-cloud/server', '/kybernos-cloud/sign-in-options', '/kybernos-cloud/start', '/kybernos-cloud/status',
    '/kybernos-models/key/check', '/kybernos-skills/install', '/kybernos-skills/skills', '/kybernos/domain/skill', '/kybernos/domains', '/kybernos/model/auto', '/kybernos/onboarding/lookup', '/kybernos/onboarding/suggest', '/kybernos/tasks', '/modeles-locaux/annuler', '/modeles-locaux/installation', '/modeles-locaux/installer', '/modeles-locaux/machine'])
// The pages it hands over to are named by the id the Settings nav gives them (language-proof), and must be ids that nav knows.
const navKeys = src.match(/const KB_NAV_KEYS = \{([\s\S]*?)\n\}/)[1]
const known = new Set([...navKeys.matchAll(/(?:'([a-z0-9-]+)'|\b([a-z]+)):\s*'/g)].map((m) => m[1] || m[2]))
const handedTo = new Set([...ui[1].matchAll(/toSettings\(\[([^\]]+)\]\)/g)].flatMap((m) => [...m[1].matchAll(/'([a-z0-9-]+)'/g)].map((x) => x[1])))
eq('the wizard hands over to pages that exist in the Settings nav, the two it needs (Ollama is the Local filter of AI Providers and Models)', [[...handedTo].filter((k) => !known.has(k)), [...handedTo].sort()], [[], ['kybernos-models', 'models']])
eq('the two seams it reads are the ones the bundles publish', [/__KB_MODELS__/.test(ui[1]), /__KB_LOCAL__/.test(ui[1])], [true, true])
// Installing is reached only from a tap: one function installs one row; it is run by the kit's tap (withKit), by « Retry » and by the first request's send
// (quietKit), each inside a button's own handler.
eq('one door to an installation', [(ui[1].match(/\binstallOne\(/g) || []).length, (ui[1].match(/(?<![A-Za-z.])install\(/g) || []).length], [1, 3])
eq('and it is opened by a tap only', ui[1].split('\n').filter((l) => /\bwithKit\(/.test(l) && !/const withKit = |=> withKit\(|\(v\) => withKit\(|withKit\(async/.test(l)), [])

/* ── Replaying the first run updates the first memory instead of adding a second (L1-04) ── */
{
  const a = ui[1].indexOf('const memoryWrite = async () => {')
  const b = ui[1].indexOf('      /** A new person starts on one low-cost general model', a)
  eq('the memory write is in the UI block', a > 0 && b > a, true)
  const onboardingState = await import('../packages/kybernos-plugin/onboarding-state.mjs')
  const host = { memories: [], nextId: 20, calls: [] }
  const call = async (path, method, body) => {
    host.calls.push(path.replace('/kybernos-cloud/memory/', '') + (body && body.id !== undefined ? ':' + typeof body.id + ':' + body.id : ''))
    if (path === '/kybernos-cloud/memory/add') { const m = { id: host.nextId++, content: body.content }; host.memories.push(m); return { ok: true, memory: { ...m } } }
    if (path === '/kybernos-cloud/memory/update') {
      const m = host.memories.find((x) => String(x.id) === String(body.id))
      if (m === undefined) return { ok: false, error: 'not_found' }
      m.content = body.content
      return { ok: true, memory: { ...m } }
    }
    return null
  }
  const pass = (memoryId) => {
    const S = { model: null, ready: 'cloud', lang: 'en', goals: [], customGoal: '', mode: 'bureau', agents: null, memoryId }
    const run = new Function('S', 'call', 'pack', 'fieldName', 'P', 'kbObGoalsOf', 'kbObMemoryText', ui[1].slice(a, b) + '\nreturn memoryWrite')(S, call, () => null, () => 'Law', (t) => t, () => [], mod.kbObMemoryText)
    return run().then(() => S)
  }
  // The first pass of the wizard: no id yet → one memory is added; the wizard keeps the id (as text) and posts it with `complete`.
  const first = await pass(null)
  eq('first pass: one memory added', [host.calls, host.memories.length], [['add'], 1])
  eq('the wizard keeps the numeric id the server answered, as text', first.memoryId, '20')
  const saved = onboardingState.publicView(onboardingState.complete(onboardingState.defaultState(new Date('2026-10-25T09:00:00Z')), { profil: 'law', uiMode: 'bureau', model: 'cloud', lang: 'en', memoryId: first.memoryId }, new Date('2026-10-25T09:05:00Z')))
  eq('and the onboarding file keeps it for the next replay', saved.memoryId, '20')
  // The replay: the wizard opens with that id (`typeof init.memoryId === 'string'`) → the same memory is updated, nothing is added.
  host.calls.length = 0
  const again = await pass(typeof saved.memoryId === 'string' ? saved.memoryId : null)
  eq('replay: the first memory is updated (its id sent as text) and no second one is added', [host.calls, host.memories.length], [['update:string:20'], 1])
  eq('and the id stays', again.memoryId, '20')
  // The memory was deleted in between: the update is refused and the wizard adds one again (and keeps the new id).
  host.memories.length = 0
  host.calls.length = 0
  const lost = await pass('20')
  eq('replay after the memory was deleted: update refused, then one add', [host.calls, host.memories.length, lost.memoryId], [['update:string:20', 'add'], 1, '21'])
}

/* ── 9. The stylesheet: one owner, one prefix, no private rules ──────────── */
{
  const at = src.indexOf('const KB_OB_CSS = [')
  const css = src.slice(at, src.indexOf("].join('')", at))
  const rules = [...css.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]).join('')
  eq('the stylesheet is there', rules.length > 2000, true)
  eq('no capitals forced by the style', /text-transform\s*:\s*uppercase/.test(rules), false)
  eq('logical sides only, so Arabic mirrors', rules.match(/[;{](?:margin|padding|border)-(?:left|right)\s*:|[;{](?:left|right)\s*:|text-align\s*:\s*right|float\s*:/g), null)
  const animated = [...rules.matchAll(/([^{}]+)\{[^{}]*animation\s*:\s*(?!none)[^{}]*\}/g)].flatMap((m) => [...m[1].matchAll(/\.(kb-ob-[a-z-]+)/g)].map((x) => x[1]).slice(-1))
  const calm = (rules.match(/@media \(prefers-reduced-motion:\s*reduce\)\{([\s\S]*?)\}\}/g) || [])
  eq('one reduced-motion rule', calm.length, 1)
  eq('and it names every animated class', [...new Set(animated)].filter((c) => !(calm[0] || '').includes('.' + c)), [])
  eq('the screens write no inline style', ui[1].match(/\.style\.|setAttribute\('style'|style:\s*['{]/g), null)
}

/* ── The one published seam, read consumer-aware (adversarial review F-39/F-40, narrowed 2026-10-28) ── */
{
  const reads = (t) => t.split('__KB_THEME_APPLY__').length - 1
  const coreAt = src.indexOf('// KB-OB-CORE-BEGIN')
  const coreEnd = src.indexOf('// KB-OB-CORE-END')
  const first = src.indexOf('__KB_THEME_APPLY__')
  const ports = src.slice(src.indexOf('const kbThPorts = () => {'), src.indexOf('const kbThPresence ='))
  eq('exactly one raw read of the seam in the file', reads(src), 1)
  eq('...and it sits inside KB-OB-CORE, the block that publishes it', first > coreAt && first < coreEnd, true)
  eq('the wizard UI reads it through kbObThemeSeam, never raw', [reads(ui[1]), /kbObThemeApplied\s*\(win,/.test(ui[1])], [0, true])
  eq('the installer page\'s style port reads through the helper too', [ports.length > 0, reads(ports)], [true, 0])
  const family = ['pack.kit', '.kit.teams', '.kit.automations', 'kit.themes'].map((t) => (core[1] + ui[1]).split(t).length - 1)
  eq('the wizard\'s own blocks consume no pack.kit family token', family, [0, 0, 0, 0])
  eq('the wizard still derives its kit from the pack\'s goals (kbObKitOf)', /const kbObKitOf = \(pack, goalIds/.test(core[1]), true)
}
eq('the field\'s look is applied at the tap, never while the kit is only shown', [/const finalize = async[\s\S]*?kbObThemeApplied\(win, themeId\)/.test(ui[1]), /const addKitOnly = [\s\S]*?kbObThemeApplied\(win, themeId\)/.test(ui[1])], [true, true])

console.log(fails === 0 ? '\nall checks passed' : '\n' + fails + ' check(s) FAILED')
process.exit(fails === 0 ? 0 : 1)
