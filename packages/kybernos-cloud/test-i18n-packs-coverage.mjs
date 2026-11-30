#!/usr/bin/env node
/** The subscription, plan, usage, team and budget screens speak French, Spanish and Arabic.
 *
 *  A text with no translation shows in English, silently. This reads the sources of those screens and requires, for each text:
 *  French in the bundle's own dictionary, Spanish and Arabic in the ready-made packs (kybernos-plugin/i18n/ready), under the id
 *  the screen looks it up by, with the same {placeholders}. No language may speak of « credits »: the product speaks of budgets.
 *  Files are only read: nothing is started, no network, no DSH.
 *
 *  Usage: node packages/kybernos-cloud/test-i18n-packs-coverage.mjs   (exit 0 = all pass) */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const packages = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(join(packages, path), 'utf8')
const json = (path) => JSON.parse(read(path))

let pass = 0
let fail = 0
const check = (name, problems) => {
  if (problems.length === 0) { pass += 1; console.log('  ✓ ' + name) } else {
    fail += 1
    console.log('  ✗ ' + name + ' — ' + problems.length + ': ' + problems.slice(0, 12).join(' | '))
  }
}

/** The object literal `const <name> = { … }` of a source file, cut at the line that closes it (`close`). */
const literal = (path, name, close) => {
  const source = read(path)
  const start = source.indexOf('const ' + name + ' = {')
  const end = source.indexOf(close, start)
  if (start < 0 || end < 0) throw new Error(path + ': const ' + name + ' not found')
  return new Function('return ' + source.slice(source.indexOf('{', start), end + close.length))()
}

const cloud = literal('kybernos-cloud/client.js', 'DICT', '\n    }\n')
const usage = literal('kybernos-usage/client.js', 'S', '\n      }\n')
const phrases = literal('kybernos-plugin/client.js', 'KB_FR_EN', '\n}\n')
const coreFr = json('kybernos-plugin/i18n/fr.json')
const coreEn = json('kybernos-plugin/i18n/en.json')

// In the core plugin: the account menu, the settings pages, the team plan screens, the spending ceiling, the budget panel.
const CORE = /^(menu\.(acct|page|referral)\.|kbta\.(lock|cta)\.|kbwr\.err\.budget$)/
const PHRASE = /budget|abonnement|ton offre|ton plan|consommation de cette session/i

// One row per text: the id a translated language looks it up by, its French and its English.
const rows = [
  ...Object.keys(cloud.en).map((k) => ({ where: 'cloud', id: 'cloud.' + k, fr: cloud.fr[k], en: cloud.en[k] })),
  ...Object.values(usage).map(([fr, en]) => ({ where: 'usage', id: fr, fr, en })),
  ...Object.keys(coreEn).filter((k) => CORE.test(k)).map((k) => ({ where: 'core', id: k, fr: coreFr[k], en: coreEn[k] })),
  ...Object.keys(phrases).filter((fr) => PHRASE.test(fr) && !/\.[a-z]{3,4}$/.test(fr)).map((fr) => ({ where: 'phrase', id: fr, fr, en: phrases[fr] })),
]
const count = (where) => rows.filter((r) => r.where === where).length

const placeholders = (text) => (String(text).match(/\{\w+\}/g) || []).sort().join(' ')
const label = (row) => row.where + ' ' + JSON.stringify(row.id.slice(0, 50))
const filled = (text) => typeof text === 'string' && text.trim() !== ''

console.log('the texts of the subscription, plan, usage, team and budget screens')
check('they were found: ' + ['cloud', 'usage', 'core', 'phrase'].map((w) => w + ' ' + count(w)).join(', '),
  count('cloud') > 600 && count('usage') > 100 && count('core') > 60 && count('phrase') > 5 ? [] : ['a source table is no longer read'])

console.log('\nfr')
check('every text has its French and its English', [
  ...rows.filter((r) => !filled(r.fr) || !filled(r.en)).map(label),
  ...Object.keys(cloud.fr).filter((k) => cloud.en[k] === undefined).map((k) => 'cloud.' + k + ' has no English'),
])
check('French and English carry the same {placeholders}', rows.filter((r) => r.where !== 'phrase' && placeholders(r.fr) !== placeholders(r.en)).map(label))

// What Arabic may leave in Latin letters: placeholders and names of products.
const NAMES = /\{\w+\}|\bKybernos Cloud\b|\b(Kaby|Kybernos|MCP|Atlas|Suite|Connect)\b/g
const packs = {}
for (const lang of ['es', 'ar']) {
  console.log('\n' + lang)
  const pack = packs[lang] = json('kybernos-plugin/i18n/ready/' + lang + '.pack.json')
  check('every text is in the ready pack', rows.filter((r) => !filled(pack.kb[r.id])).map(label))
  check('every translation carries the {placeholders} of the English', rows.filter((r) => filled(pack.kb[r.id]) && placeholders(pack.kb[r.id]) !== placeholders(r.en)).map(label))
  if (lang === 'ar') {
    check('Arabic is written in Arabic', rows.filter((r) => filled(pack.kb[r.id]) && /[A-Za-z]{3}/.test(String(r.en).replace(NAMES, '')) && !/[؀-ۿ]/.test(pack.kb[r.id])).map(label))
  }
}

console.log('\nwhat the cloud screens print from a pack')
{
  const source = read('kybernos-cloud/client.js')
  const from = source.indexOf("const KB_PACK_PREFIX = 'cloud.'")
  const make = new Function('DICT', 'kbPackFor', 'lang', source.slice(from, source.indexOf('const fmtDate = ', from)) + '\nreturn t')
  const translator = (lang, kb) => make(cloud, () => kb, () => lang)
  for (const lang of ['es', 'ar']) {
    // As the translation job writes them: trimmed. Some rows are the second sentence of a message and must keep their space.
    const trimmed = Object.fromEntries(Object.entries(packs[lang].kb).map(([id, text]) => [id, text.trim()]))
    const t = translator(lang, trimmed)
    check(lang + ': a row that follows another sentence keeps its leading space', Object.keys(cloud.en).filter((k) => /^\s/.test(cloud.en[k]) && !/^\s/.test(t(k))))
    check(lang + ': a count of 1 reads its own row', t('rfpValid1') === trimmed['cloud.rfpValid1'] ? [] : [t('rfpValid1')])
  }
  check('a translated language with no row for 1 gives the key back, so that the plural row is used', translator('de', { 'cloud.rfpValid': 'x' })('rfpValid1') === 'rfpValid1' ? [] : ['rfpValid1'])
}

console.log('\nbudgets, never « credits »')
const CREDITS = { en: /\bcredits?\b/i, fr: /\bcr[ée]dits?\b/i, es: /(?<![a-záéíóúñ])cr[ée]ditos?(?![a-záéíóúñ])|\bcredits?\b/i, ar: /رصيد|أرصدة|\bcredits?\b/i }
// A bank's « credit card » is not the product's money.
const CARD = /credit cards?|cartes? de cr[ée]dit|tarjetas? de cr[ée]dito/gi
const said = (lang, text) => CREDITS[lang].test(String(text).replace(CARD, ''))
for (const lang of ['en', 'fr']) check(lang + ': the screens’ own texts', rows.filter((r) => said(lang, r[lang])).map(label))
for (const lang of ['es', 'ar']) check(lang + ': the whole ready pack', Object.entries(packs[lang].kb).filter(([, text]) => said(lang, text)).map(([id]) => JSON.stringify(id.slice(0, 50))))

console.log('\n' + pass + ' ✓  ' + fail + ' ✗')
process.exit(fail === 0 ? 0 : 1)
