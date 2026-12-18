// #privacy rules and #routing recipes frozen on the lessons (Auto Mode lot 4, 2026-12-18).
//   node packages/kybernos-memory/test-routing-notes.mjs
// A #privacy note is read ONCE into a rule kept on its own line; it changes only when the note's text changes or the tag goes.
// Every lesson file here lives in a mkdtemp folder (KYBERNOS_MEMORY_KYBERS): the real ~/.dsh kybers are never read.
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ROOT = mkdtempSync(join(tmpdir(), 'kbmem-rnotes-'))
process.env.KYBERNOS_MEMORY_KYBERS = join(ROOT, 'kybers')
mkdirSync(join(ROOT, 'kybers', 'default', 'memory'), { recursive: true })
const store = await import('./lessons-store.mjs')
const notes = await import('./routing-notes.mjs')

let failed = 0
let passed = 0
const check = (name, ok, detail) => {
  if (ok) passed += 1; else failed += 1
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 400)))
}
const fichier = join(ROOT, 'kybers', 'default', 'memory', 'lessons.jsonl')
const ligne = (id) => store.readLessons('default').find((l) => store.lessonId('default', l) === id)

console.log('reading a note once')
{
  const t = notes.traduirePrivacy
  check('patients\' data never kept by a provider → health data, no-retention providers (or my machines)', JSON.stringify(t('Les données de mes patients ne doivent jamais être gardées par un fournisseur.')) === JSON.stringify({ when: ['health'], require: ['zdr'], check: false }))
  check('payslips stay on my machines → payslip data, local only', JSON.stringify(t('Mes fiches de paie restent sur mes machines.')) === JSON.stringify({ when: ['payslip'], require: ['local'], check: false }))
  check('in English too', JSON.stringify(t('Patient data must stay on this computer.')) === JSON.stringify({ when: ['health'], require: ['local'], check: false }))
  check('Europe is a requirement of its own', t('Mes données bancaires restent en Europe, jamais conservées.').require.join() === 'zdr,eu')
  check('unclear words: the strictest rule (local or ZDR), « to check »', JSON.stringify(t('Fais attention.')) === JSON.stringify({ when: 'any', require: ['local_or_zdr'], check: true }))
  check('...a place but no kind of data: every private data, « to check »', t('Tout doit rester en Europe.').when === 'any' && t('Tout doit rester en Europe.').check === true)
  const r = notes.traduireRecette('Pour le code, je préfère Opus qui pilote des workers DeepSeek.')
  check('a recipe: the field, who leads the chat, who helps', r.fields.join() === 'coding' && r.main.join() === 'opus' && r.tasks.join() === 'deepseek' && r.check === false, r)
  check('...a recipe that names no model is kept « to check »', notes.traduireRecette('Fais des brouillons pas chers.').check === true)
}

console.log('the rule lives on the lesson and moves only with its text')
{
  const a = store.addLesson('default', { text: 'Les données de mes patients ne doivent jamais être gardées par un fournisseur.', tags: ['privacy'] })
  check('a lesson added with #privacy carries its rule, with the fingerprint of its text', a.ok === true && a.lesson.privacyRule !== null && a.lesson.privacyRule.when.join() === 'health' && a.lesson.privacyRule.of === notes.empreinte(a.lesson.text), a.lesson)
  const at = a.lesson.privacyRule.at
  // Another tag, a title: the text is the same, so is the rule (its date says it was not read again).
  const b = store.updateLesson(a.lesson.id, { tags: ['privacy', 'sante'], title: 'Patients' })
  check('a frozen rule does not change while its note does not: same rule, same date, after a tag and a title', b.ok === true && JSON.stringify(b.lesson.privacyRule) === JSON.stringify(a.lesson.privacyRule) && b.lesson.privacyRule.at === at)
  // Something tampers with the rule on disk without touching the text: it is kept as it is, never re-read.
  const raw = readFileSync(fichier, 'utf8').split('\n').filter((x) => x !== '').map((x) => JSON.parse(x))
  raw[0].privacyRule.require = ['local']
  writeFileSync(fichier, raw.map((x) => JSON.stringify(x)).join('\n') + '\n')
  check('...nor when the lessons are listed again (the bulk read leaves a rule of the same text alone)', store.figerToutesLesRegles() === 0 && ligne(b.lesson.id).privacyRule.require.join() === 'local')
  const c = store.updateLesson(b.lesson.id, { text: 'Les données de mes patients restent sur cet ordinateur.' })
  check('a new text is read again into a new rule', c.ok === true && c.lesson.privacyRule.require.join() === 'local' && c.lesson.privacyRule.of === notes.empreinte(c.lesson.text) && c.lesson.privacyRule.of !== a.lesson.privacyRule.of)
  const d = store.updateLesson(c.lesson.id, { tags: ['sante'] })
  check('the #privacy tag taken away takes its rule away', d.ok === true && d.lesson.privacyRule === null && ligne(d.lesson.id).privacyRule === undefined)
  const e = store.updateLesson(d.lesson.id, { tags: ['sante', 'routing'] })
  check('#routing puts a recipe instead (none named here: « to check »)', e.lesson.routingRecipe !== null && e.lesson.routingRecipe.check === true && e.lesson.privacyRule === null)
}

console.log('a tag the agent put by its own CLI')
{
  // memory.cjs writes whole lines and keeps the fields it does not know: a #privacy tag with no rule yet.
  const avant = readFileSync(fichier, 'utf8')
  writeFileSync(fichier, avant + JSON.stringify({ ts: '2026-12-18T09:00:00.000Z', text: 'Ne jamais envoyer mes mots de passe hors de mes machines.', tags: ['privacy'], uses: 2, lastUsed: null, from: 'cli', autre: 'gardé' }) + '\n')
  check('listing the lessons reads it into its rule, once', store.figerToutesLesRegles() === 1 && store.figerToutesLesRegles() === 0)
  const l = store.readLessons('default').find((x) => x.from === 'cli')
  check('...the rule is the note\'s, and the CLI\'s own fields are kept', l.privacyRule.when.join() === 'password' && l.privacyRule.require.join() === 'local' && l.autre === 'gardé' && l.uses === 2, l)
  const listed = store.listLessons({ tag: 'privacy' })
  check('the list filters on one tag, and each row shows its rule', listed.items.length === 1 && listed.items[0].privacyRule.when.join() === 'password' && store.listLessons({ tag: 'routing' }).items.length === 1 && store.listLessons({}).items.length === 2)
}

rmSync(ROOT, { recursive: true, force: true })
console.log('\n' + passed + ' passed, ' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
