// REC-CLI-07: test the actual switch styles without starting an application or opening a user profile.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const core = read('sources/kybernos-plugin-client/07-row-dots.js')
const declarations = core.match(/const swThemeRow = [\s\S]+?const KB_SWITCH_CSS = `[\s\S]+?\n`/)[0]
const css = runInNewContext(declarations + '\nKB_SWITCH_CSS')
assert.match(core, /styles\.insert\(KB_SWITCH_CSS\)/)
assert.match(css, /--kb-sw-mark:var\(--kb-sw-check\)/)
assert.match(css, /--kb-sw-mark:var\(--kb-sw-cross\)/)
for (const [file, name] of [['kit', 'sw'], ['agents-pages', 'aeSw']]) {
  const line = read(`packages/kybernos-db/screens/${file}.js`).split('\n').find(s => s.startsWith(`const ${name} = `))
  const render = runInNewContext(line + '\n' + name, { h: s => s.replaceAll('"', '&quot;') })
  assert.doesNotMatch(render('a', true, 'A'), /disabled|title=/)
  assert.match(render('a', false, 'A', 'Need "A"'), /aria-checked="false".* disabled title="Need &quot;A&quot;"/)
}
const business = read('packages/kybernos-db/screens/screens.css')
assert.match(business, /button:is\(\.msw,\.sw,\.swi,\.apw\)\[role="switch"\]::before/)
for (const sheet of ['studio', 'order']) {
  const studio = read(`packages/kybernos-theme/studio/${sheet}.css`)
  for (const mark of ['✓', '×', '−']) assert.ok(studio.includes(`content:"${mark}" / ""`))
}
console.log('OK: switch styles and escaped disabled reasons')

const chrome = [process.env.KB_CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => p && existsSync(p))
if (!chrome) console.log('SKIPPED: install Chrome or set KB_CHROME to check computed styles')
else {
  const dir = mkdtempSync(join(tmpdir(), 'kb-switch-test-'))
  try {
    const file = join(dir, 'fixture.html')
    writeFileSync(file, `<!doctype html><style>body{--kybernos-accent:teal;--kybernos-on-accent:white;--dsw-alias-label-primary:black;--dsw-alias-bg-layer-1:white}
      #empty::before{inset:-8px}${css}</style>
      <button id="track" role="switch" aria-checked="false"><span></span></button>
      <button id="empty" role="switch" aria-checked="true"></button>
      <button id="row" data-kb="theme-pres" role="switch" aria-checked="true"><span>Label</span><i></i></button>
      <button id="pill" role="switch" aria-checked="false">Yes</button><input id="box" type="checkbox">
      <label><input id="lang" type="checkbox" role="switch" checked><i></i></label>
      <script>
      const el = id => document.getElementById(id), style = (id, pseudo) => getComputedStyle(el(id), pseudo)
      const check = (v, name) => { if (!v) throw Error(document.title = name) }
      const off = style('track','::after').maskImage
      check(off !== 'none' && style('track','::after').maskPosition.includes('75%'), 'off')
      el('track').setAttribute('aria-checked','true')
      const on = style('track','::after').maskImage
      check(on !== 'none' && on !== off && style('track','::after').maskPosition.includes('25%'), 'on')
      check(style('empty','::before').maskImage === on && style('empty','::before').top === '-8px', 'hit area')
      check(getComputedStyle(el('row').lastElementChild,'::before').maskImage === on, 'nested')
      check(getComputedStyle(el('lang').nextElementSibling,'::before').maskImage === on, 'language')
      for (const id of ['pill','row','box']) check(!style(id).getPropertyValue('--kb-sw-fill'), id)
      el('track').className='part';el('track').setAttribute('aria-checked','mixed')
      check(style('track','::after').maskImage.startsWith('linear-gradient'), 'mixed')
      el('track').disabled=true;check(+style('track').opacity < 1, 'disabled')
      document.title='states passed'</script>`)
    const result = execFileSync(chrome, ['--headless=new', '--no-first-run', '--use-mock-keychain', '--disable-background-networking', '--user-data-dir=' + join(dir, 'profile'), '--dump-dom', pathToFileURL(file).href], { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] })
    assert.equal(result.match(/<title>(.*?)<\/title>/)?.[1], 'states passed')
    console.log('OK: Chrome checked marks, hit area, nested tracks, mixed, disabled and non-switch controls')
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }) }
}
