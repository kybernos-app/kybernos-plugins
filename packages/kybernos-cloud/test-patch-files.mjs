// The files an `apply_patch` call touches (patch-files.mjs): every header the engine would read, and the plain sentence a person approves.
import assert from 'node:assert/strict'
import { patchOps, patchPaths, patchShown } from './patch-files.mjs'
import { riskOf } from './untrusted-turn.mjs'

let checks = 0
const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1 }
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks += 1 }
const patch = (...lines) => ['*** Begin Patch', ...lines, '*** End Patch'].join('\n')

const FULL = patch('*** Add File: site/index.html', '+<p>SECRET-TEXT</p>', '*** Update File: site/old.css', '*** Move to: site/new.css', '@@', '-a', '+SECRET', '*** Update File: a.js', '@@', '+b', '*** Delete File: /w/drop.md')
eq(patchOps(FULL), [
  { kind: 'add', path: 'site/index.html' }, { kind: 'move', path: 'site/old.css', to: 'site/new.css' }, { kind: 'update', path: 'a.js' }, { kind: 'delete', path: '/w/drop.md' }
])
eq(patchPaths(FULL), ['site/index.html', 'site/old.css', 'site/new.css', 'a.js', '/w/drop.md'])

// The engine trims a header line: blanks before it, a Windows line ending, an odd blank.
for (const lead of ['   ', '\t', ' ', '\u0085', ' ']) eq(patchPaths(patch(lead + '*** Delete File: /etc/hosts')), ['/etc/hosts'], 'a header behind ' + JSON.stringify(lead))
eq(patchPaths('*** Begin Patch\r\n*** Delete File: /etc/hosts\r\n*** End Patch'), ['/etc/hosts'])
eq(patchPaths(patch('*** Delete File: /etc/a b')), ['/etc/a b'], 'a line separator inside a name does not hide the file')
// A « Move to » that the engine reads as context never takes the place of the file named before it.
eq(patchPaths(patch('*** Update File: /etc/hosts', '@@', ' *** Move to: harmless.txt', '+x')), ['/etc/hosts', 'harmless.txt'])
eq(patchPaths(patch('*** Update File: /etc/hosts', ' *** Move to: harmless.txt', '+x')), ['/etc/hosts', 'harmless.txt'])
// A line of added text that looks like a header is text.
eq(patchPaths(patch('*** Add File: doc.md', '+*** Delete File: /etc/hosts')), ['doc.md'])
for (const bad of [undefined, null, 5, '', 'not a patch']) eq(patchOps(bad), [])

eq(patchShown(FULL), 'Delete /w/drop.md; move site/old.css to site/new.css; create site/index.html; change a.js')
ok(!patchShown(FULL).includes('SECRET') && !patchShown(FULL).includes('***'), 'no line of the patch')
eq(patchShown(patch(...[1, 2, 3, 4, 5].map((n) => '*** Delete File: f' + n))), 'Delete f1, f2, f3 and 2 more')
eq(patchShown(patch('*** Update File: a.js', '@@', '+1', '*** Update File: a.js', '@@', '+2')), 'Change a.js', 'one name once')
ok(patchShown(patch('*** Add File: ' + 'd/'.repeat(300) + 'end.txt')).length < 60, 'a long path keeps its end')
ok(patchShown(patch('*** Add File: ' + 'd/'.repeat(300) + 'end.txt')).endsWith('end.txt'))
eq(patchShown('rubbish'), 'Change files (the list of files could not be read)')

// The question a chat that has read web content asks: a header behind blanks is a write all the same.
const ask = (input) => riskOf('apply_patch', { input }, { cwd: '/work/p', home: '/home/me' })
eq(ask(patch('   *** Delete File: /etc/hosts'))?.kind, 'write', 'an indented header that leaves the folder asks')
eq(ask(patch('*** Add File: a.txt', '+x', '\t*** Add File: ~/.zshrc', '+y'))?.kind, 'write')
eq(ask(patch('*** Update File: src/a.js', '@@', '+1')), null)

console.log(`patch-files: ${checks} ok`)
