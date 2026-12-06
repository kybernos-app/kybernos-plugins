// node scripts/test-project.mjs — the kaby-project script on a temporary folder.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { init, updateBoard, readBoard, check, owns } from './project.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const root = mkdtempSync(join(tmpdir(), 'kaby-project-'))
let n = 0
const t = (label, fn) => { fn(); n += 1; console.log('ok  ', label) }
try {
  t('init creates the plan, the board and the two folders', () => {
    assert.deepEqual(init(root, 'Ship it'), ['PLAN.md', 'BOARD.md'])
    for (const p of ['PLAN.md', 'BOARD.md', 'briefs', 'reports']) assert.ok(existsSync(join(root, '.kaby-project', p)))
    assert.match(readFileSync(join(root, '.kaby-project', 'PLAN.md'), 'utf8'), /Goal: Ship it/)
  })
  t('init never overwrites', () => { assert.deepEqual(init(root, 'Other'), []) })
  t('a thread writes its block, a second write keeps the other fields', () => {
    updateBoard(root, 'write-page', { Owns: 'site/connect.html, site/assets/**', Doing: 'layout' })
    updateBoard(root, 'write-faq', { Owns: 'site/faq.md' })
    updateBoard(root, 'write-page', { Doing: 'copy' })
    const b = readBoard(readFileSync(join(root, '.kaby-project', 'BOARD.md'), 'utf8'))
    assert.equal(b['write-page'].Owns, 'site/connect.html, site/assets/**')
    assert.equal(b['write-page'].Doing, 'copy')
    assert.equal(b['write-faq'].Owns, 'site/faq.md')
  })
  t('ownership: exact file, folder with /**, a star in one folder, nothing', () => {
    assert.ok(owns('site/connect.html', 'site/connect.html'))
    assert.ok(owns('site/assets/**', 'site/assets/img/a.png'))
    assert.ok(owns('src/*.ts', 'src/list.ts'))
    assert.ok(!owns('src/*.ts', 'src/deep/list.ts'))
    assert.ok(!owns('site/faq.md', 'site/faq.md.bak'))
    assert.ok(!owns('nothing (read only)', 'a.md'))
  })
  t('check names the files outside and who owns them', () => {
    const b = readBoard(readFileSync(join(root, '.kaby-project', 'BOARD.md'), 'utf8'))
    const r = check(b, 'write-page', ['site/connect.html', 'site/faq.md', 'notes.txt'])
    assert.deepEqual(r.outside, ['site/faq.md', 'notes.txt'])
    assert.deepEqual(r.owners, { 'site/faq.md': 'write-faq', 'notes.txt': null })
  })
  t('the command line: board then check exits 2 on a clash, 0 when clean', () => {
    const run = (...a) => spawnSync(process.execPath, [join(HERE, 'project.mjs'), ...a], { encoding: 'utf8' })
    assert.equal(run('board', root, 'review', '--owns', 'review.md').status, 0)
    assert.equal(run('check', root, 'review', 'review.md').status, 0)
    const bad = run('check', root, 'review', 'site/faq.md')
    assert.equal(bad.status, 2)
    assert.equal(JSON.parse(bad.stdout).owners['site/faq.md'], 'write-faq')
    assert.equal(run('nope').status, 1)
  })
} finally { rmSync(root, { recursive: true, force: true }) }
console.log('\n' + n + ' tests passed')
