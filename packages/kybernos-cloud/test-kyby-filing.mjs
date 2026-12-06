// Filing in Kaby's knowledge folder (kyby-filing.mjs, the tool `kaby_file`): what it writes, and everything it must refuse. Run: node test-kyby-filing.mjs
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, truncateSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileShown, fileTool, makeFolder, moveFile, saveFile } from './kyby-filing.mjs'
import { listFiles } from './kyby-knowledge.mjs'

let fail = 0
const ok = (name, cond, detail) => { if (cond) console.log('ok   ' + name); else { fail += 1; console.log('FAIL ' + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail).slice(0, 400))) } }

const tmp = mkdtempSync(join(tmpdir(), 'kb-filing-'))
const root = join(tmp, 'knowledge')
const inbox = join(tmp, 'chat')
mkdirSync(inbox)
writeFileSync(join(inbox, 'devis.pdf'), '%PDF-1.4 devis')
writeFileSync(join(inbox, 'photo.jpg'), 'jpeg')
writeFileSync(join(inbox, 'big.bin'), '')
truncateSync(join(inbox, 'big.bin'), 21 * 1024 * 1024)
symlinkSync(join(inbox, 'devis.pdf'), join(inbox, 'link.pdf'))
mkdirSync(join(tmp, '.ssh'))
writeFileSync(join(tmp, '.ssh', 'config'), 'secret')
writeFileSync(join(inbox, 'server.key'), 'k')

// ── saving a file the person sent ──
{
  const r = saveFile(root, { from: join(inbox, 'devis.pdf'), folder: 'Clients/Dupont SARL', name: 'Devis 2026-114.pdf' })
  ok('a file is copied into a folder that is made on the way', r.ok === true && r.path === 'Clients/Dupont SARL/Devis 2026-114.pdf' && readFileSync(join(root, r.path), 'utf8') === '%PDF-1.4 devis', r)
  ok('the original stays where it was (copy, not move)', existsSync(join(inbox, 'devis.pdf')))
  const again = saveFile(root, { from: join(inbox, 'devis.pdf'), folder: 'Clients/Dupont SARL', name: 'Devis 2026-114.pdf' })
  ok('a name that is taken is numbered, never overwritten', again.ok === true && again.path === 'Clients/Dupont SARL/Devis 2026-114 (2).pdf' && /numbered/.test(again.text), again)
  const noName = saveFile(root, { from: join(inbox, 'photo.jpg') })
  ok('with no name the file keeps its own, at the top', noName.ok === true && noName.path === 'photo.jpg', noName)
  ok('what it filed is listed by kaby_knowledge’s own lister (the two sides agree)', listFiles(root).files.some((f) => f.path === 'Clients/Dupont SARL/Devis 2026-114.pdf') === true)
  ok('accents and spaces in names are kept', saveFile(root, { text: 'ok', name: 'Idées brutes', folder: 'Notes' }).path === 'Notes/Idées brutes.md')
}

// ── a note from text ──
{
  const r = saveFile(root, { text: '# Visite\n\nMur porteur.', name: 'Notes de visite.md', folder: 'Clients/Dupont SARL' })
  ok('a note is written from text', r.ok === true && readFileSync(join(root, r.path), 'utf8').startsWith('# Visite'), r)
  ok('a note needs a name', saveFile(root, { text: 'x' }).ok === false)
  ok('either from or text, never both nor neither', saveFile(root, { from: join(inbox, 'devis.pdf'), text: 'x', name: 'a' }).ok === false && saveFile(root, { name: 'a' }).ok === false)
  ok('a note over 200000 characters is refused', saveFile(root, { text: 'x'.repeat(200_001), name: 'long' }).ok === false)
}

// ── what it refuses ──
{
  const before = JSON.stringify(readdirSync(root))
  const refused = [
    ['a way out with ..', saveFile(root, { text: 'x', name: 'a.md', folder: '../outside' })],
    ['an absolute folder', saveFile(root, { text: 'x', name: 'a.md', folder: '/etc' })],
    ['a hidden folder', saveFile(root, { text: 'x', name: 'a.md', folder: '.hidden' })],
    ['a hidden file', saveFile(root, { text: 'x', name: '.env' })],
    ['a secret-looking name', saveFile(root, { text: 'x', name: 'prod.pem' })],
    ['a program', saveFile(root, { text: 'x', name: 'run.sh' })],
    ['a folder 5 levels deep', saveFile(root, { text: 'x', name: 'a.md', folder: 'a/b/c/d/e' })],
    ['a file over 20 MB', saveFile(root, { from: join(inbox, 'big.bin') })],
    ['a link as source', saveFile(root, { from: join(inbox, 'link.pdf') })],
    ['a relative source', saveFile(root, { from: 'devis.pdf' })],
    ['a missing source', saveFile(root, { from: join(inbox, 'nope.pdf') })],
    ['a source in a key folder', saveFile(root, { from: join(tmp, '.ssh', 'config') })],
    ['a secret source', saveFile(root, { from: join(inbox, 'server.key') })],
    ['a folder as source', saveFile(root, { from: inbox })],
    ['a source already in the folder', saveFile(root, { from: join(root, 'photo.jpg') })],
  ]
  for (const [what, r] of refused) ok('refused: ' + what, r.ok === false && /^Not filed/.test(r.text), r)
  ok('nothing was created by the refusals', JSON.stringify(readdirSync(root)) === before)
  // a link inside the folder that points outside is never followed to write
  mkdirSync(join(tmp, 'outside'))
  symlinkSync(join(tmp, 'outside'), join(root, 'door'))
  const viaLink = saveFile(root, { text: 'x', name: 'a.md', folder: 'door' })
  ok('a link that leaves the folder is never written through', viaLink.ok === false && readdirSync(join(tmp, 'outside')).length === 0, viaLink)
}

// ── folders ──
{
  ok('a folder is made, with its parents', makeFolder(root, { folder: 'Factures/2026/Novembre' }).ok === true && existsSync(join(root, 'Factures', '2026', 'Novembre')))
  ok('making it again is fine', makeFolder(root, { folder: 'Factures/2026/Novembre' }).ok === true)
  ok('a folder needs a name and stays inside', makeFolder(root, {}).ok === false && makeFolder(root, { folder: '../x' }).ok === false && makeFolder(root, { folder: 'a/b/c/d/e' }).ok === false)
}

// ── moving ──
{
  const r = moveFile(root, { path: 'photo.jpg', folder: 'Photos en vrac' })
  ok('a file moves to another folder', r.ok === true && r.path === 'Photos en vrac/photo.jpg' && !existsSync(join(root, 'photo.jpg')) && existsSync(join(root, r.path)), r)
  const rn = moveFile(root, { path: 'Photos en vrac/photo.jpg', name: 'terrasse.jpg' })
  ok('a file is renamed where it is', rn.ok === true && rn.path === 'Photos en vrac/terrasse.jpg', rn)
  saveFile(root, { text: 'b', name: 'terrasse.jpg', folder: 'Photos en vrac' })
  const clash = moveFile(root, { path: 'Photos en vrac/terrasse.jpg', name: 'terrasse.jpg', folder: 'Photos en vrac' })
  ok('moving onto itself changes nothing', clash.ok === true && /already there/.test(clash.text), clash)
  saveFile(root, { text: 'c', name: 'other.jpg' })
  const over = moveFile(root, { path: 'other.jpg', folder: 'Photos en vrac', name: 'terrasse.jpg' })
  ok('a move never overwrites: the name is numbered', over.ok === true && over.path === 'Photos en vrac/terrasse (3).jpg', over)
  ok('refused: a file that is not there, a way out, a folder, a link', [moveFile(root, { path: 'nope.pdf' }), moveFile(root, { path: '../x' }), moveFile(root, { path: 'Factures' }), moveFile(root, { path: 'door/x' }), moveFile(root, { path: 'photo.jpg', folder: '../out' }), moveFile(root, { path: 'Notes/Idées brutes.md', name: 'x.sh' })].every((x) => x.ok === false && /^Not moved/.test(x.text)))
}

// ── the tool ──
{
  const tool = fileTool({ dir: () => root })
  ok('the tool is called kaby_file and has a render', tool.name === 'kaby_file' && typeof tool.output.render === 'function' && tool.parameters.required[0] === 'action')
  const declared = tool.output.schema
  const fits = (v) => v !== null && typeof v === 'object' && Object.keys(v).every((k) => declared.properties[k] !== undefined) && declared.required.every((k) => k in v)
  const results = [await tool.execute({ action: 'save', text: 'hello', name: 'tool-note' }), await tool.execute({ action: 'folder', folder: 'Via tool' }), await tool.execute({ action: 'move', path: 'tool-note.md', folder: 'Via tool' }), await tool.execute({ action: 'nope' }), await tool.execute(null), await tool.execute({ action: 'save' })]
  ok('every way a call can end fits the declared output schema', results.every(fits), results)
  ok('save, folder and move work through the tool', results[0].ok && results[1].ok && results[2].ok && existsSync(join(root, 'Via tool', 'tool-note.md')))
  ok('bad arguments never throw and say what to do', results[3].ok === false && /action/.test(results[3].text) && results[4].ok === false)
  ok('a folder that cannot be made does not throw', (await fileTool({ dir: () => { throw new Error('home gone') } }).execute({ action: 'folder', folder: 'a' })).ok === false)
  ok('the folder given as a plain path works too', (await fileTool({ dir: root }).execute({ action: 'folder', folder: 'Plain' })).ok === true)
}

// ── what the person is asked ──
{
  ok('the question is one plain sentence naming the file and the folder', fileShown({ action: 'save', name: 'Devis.pdf', folder: 'Clients/Dupont' }) === 'Kaby files « Devis.pdf » in your documents, folder « Clients/Dupont »')
  ok('a file with no name is named from its path', /« devis.pdf »/.test(fileShown({ action: 'save', from: '/tmp/x/devis.pdf' })))
  ok('moves and folders have their own sentence', /moves/.test(fileShown({ action: 'move', path: 'a.pdf', folder: 'B' })) && /makes the folder/.test(fileShown({ action: 'folder', folder: 'B' })))
  ok('a long name is cut', fileShown({ action: 'save', name: 'x'.repeat(300) }).length < 140)
  ok('bad arguments do not throw', typeof fileShown(null) === 'string')
}

console.log(fail === 0 ? '\nall good' : '\n' + fail + ' failed')
process.exit(fail === 0 ? 0 : 1)
