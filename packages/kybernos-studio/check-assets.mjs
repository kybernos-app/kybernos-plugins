// Pure contract checks for the V7 Assets library fragment. No browser, no DOM mocks.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(root, 'ui/assets.js'), 'utf8')
let checks = 0
const check = (label, fn) => {
  fn()
  checks++
  console.log('  ok   ' + label)
}

new vm.Script(source, { filename: 'ui/assets.js' })
const exposed = [
  'MediaMime', 'StarPath', 'Icons', 'Categories', 'Favorites', 'FavoritesKey',
  'ToggleFavorite', 'FavoriteCommand', 'Info', 'Time', 'Dims', 'Peaks', 'SearchText',
  'Filter', 'Sort', 'Counts', 'HasFiles', 'DefaultTrack', 'TrackOptions', 'TrackName',
  'Source', 'Reason', 'Style', 'Assets'
]
vm.runInThisContext(
  'let __assetsLang = "en"; const kt = (fr, en) => __assetsLang === "fr" ? fr : en\n' +
  source +
  '\nglobalThis.__assetsSetLang = value => { __assetsLang = value };\n' +
  'globalThis.__assets = {' + exposed.map(name => `"${name}": ${name === 'Assets' ? 'Assets' : 'libAssets' + name}`).join(',') + '};',
  { filename: 'ui/assets.js' }
)
const lib = globalThis.__assets
const setLang = globalThis.__assetsSetLang

check('fragment is plain JS with no imports, exports or rendering calls at load', () => {
  assert.doesNotMatch(source, /^\s*(import|export)\b/m)
  assert.match(source, /function Assets \(\{[^}]*project[^}]*items[^}]*info[^}]*urlFor[^}]*addMedia[^}]*importFiles[^}]*commit[^}]*busy[^}]*back[^}]*recipes[^}]*\}\)/)
  assert.equal(typeof lib.Assets, 'function')
})

check('every helper uses the unique libAssets prefix', () => {
  const helpers = [...source.matchAll(/^(?:async\s+)?function\s+([A-Za-z][A-Za-z0-9_]*)/gm)].map(match => match[1]).filter(name => name !== 'Assets')
  assert.ok(helpers.length >= 18)
  assert.deepEqual(helpers.filter(name => !name.startsWith('libAssets')), [])
  assert.deepEqual([...source.matchAll(/^const\s+([A-Za-z][A-Za-z0-9_]*)/gm)].map(match => match[1]).filter(name => !name.startsWith('libAssets')), [])
})

check('style is inserted inline in the component and scopes every rule under .sv7.lib-page', () => {
  assert.match(source, /h\('style', null, libAssetsStyle\)/)
  assert.match(source, /\.sv7\.lib-page\{[^}]*container-type:inline-size/)
  const css = lib.Style
  assert.match(css, /grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/)
  assert.match(css, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
  assert.match(css, /grid-template-columns:208px minmax\(0,1fr\)/)
  const selectors = []
  let inKeyframes = false
  let depth = 0
  for (const line of css.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (trimmed.startsWith('@keyframes')) { inKeyframes = true; depth = 0; continue }
    const opens = (trimmed.match(/\{/g) || []).length
    const closes = (trimmed.match(/\}/g) || []).length
    if (inKeyframes) {
      depth += opens - closes
      if (depth === 0) inKeyframes = false
      continue
    }
    if (opens && !trimmed.startsWith('@') && !trimmed.startsWith('.sv7.lib-page')) selectors.push(trimmed)
  }
  assert.deepEqual(selectors, [])
  assert.doesNotMatch(css, /(^|\})\s*(body|html|#app|\*)\s*\{/)
  assert.ok(!/\.sv7\s+\.lib-/.test(css), 'library classes must require .lib-page, not merely .sv7')
  assert.ok(css.includes('.sv7.lib-page .lib-main'))
  assert.ok(css.includes('@media(hover:none){.sv7.lib-page .lib-quick'))
  assert.ok(css.includes('@container (max-width:940px)') && css.includes('.sv7.lib-page .lib-grid'))
})

check('V7 required color variables are used', () => {
  const css = lib.Style
  for (const variable of ['--s-bg', '--s-panel', '--s-text', '--s-dim', '--s-line', '--s-hover', '--s-accent', '--s-ink', '--s-music', '--s-fx']) {
    assert.ok(source.includes(variable), variable)
  }
  for (const option of lib.TrackOptions('audio')) assert.ok(source.includes(option.css), option.css)
  assert.ok(source.includes('--s-voice'))
})

check('rail and right heading contract is present', () => {
  for (const label of ['Tout', 'Plans', 'Images', 'Audio', 'Favoris', 'Modèles', 'Importer']) assert.ok(source.includes(`'${label}'`), label)
  assert.ok(source.includes("'Bibliothèque', 'Library'"))
  assert.ok(source.includes("'Retour au montage', 'Back to editor'"))
  assert.ok(source.includes("'Assets'"))
  assert.match(source, /libAssetsCategories\.map\(entry => h\('button'/)
  assert.match(source, /title: project && project\.title/)
})

check('favorites are sanitized, immutable and toggled on and off', () => {
  assert.deepEqual(lib.Favorites({ meta: { favorites: ['a', 'a', 'b', 3, '', null] } }), ['a', 'b'])
  assert.deepEqual(lib.Favorites({}), [])
  assert.deepEqual(lib.Favorites(null), [])
  assert.deepEqual(lib.Favorites({ meta: { favorites: 'a' } }), [])
  const original = ['a']
  const added = lib.ToggleFavorite(original, 'b')
  assert.deepEqual(added, ['a', 'b'])
  assert.deepEqual(original, ['a'])
  assert.deepEqual(lib.ToggleFavorite(added, 'a'), ['b'])
  assert.deepEqual(lib.ToggleFavorite(added, 'b'), ['a'])
  assert.deepEqual(lib.ToggleFavorite(['a', 'a'], ''), ['a'])
  assert.notEqual(lib.FavoritesKey({ meta: { favorites: ['a', 'b'] } }), lib.FavoritesKey({ meta: { favorites: ['b', 'a'] } }))
})

check('favorite commit uses the one project.meta command and preserves other meta', () => {
  const project = { id: 'st_1', meta: { favorites: ['old'], volume: 0.8, title: 'keep' } }
  assert.deepEqual(lib.FavoriteCommand(project, ['a', 'b', 'a']), {
    type: 'project.meta',
    id: 'st_1',
    meta: { favorites: ['a', 'b'], volume: 0.8, title: 'keep' }
  })
  assert.deepEqual(lib.FavoriteCommand({ id: 'st_2' }, ['x']), { type: 'project.meta', id: 'st_2', meta: { favorites: ['x'] } })
  assert.equal(lib.FavoriteCommand({ id: 'st_3', meta: [] }, []).meta.favorites.length, 0)
})

check('time, dimensions and waveform helpers ignore missing metadata safely', () => {
  assert.equal(lib.Time(0), '0:00')
  assert.equal(lib.Time(9.4), '0:09')
  assert.equal(lib.Time(65), '1:05')
  assert.equal(lib.Time(3723), '1:02:03')
  assert.equal(lib.Time(600), '10:00')
  assert.equal(lib.Time(''), '')
  assert.equal(lib.Time(null), '')
  assert.equal(lib.Time(undefined), '')
  assert.equal(lib.Time(-3), '')
  assert.equal(lib.Time('nope'), '')
  assert.equal(lib.Dims({ width: 1920, height: 1080 }), '1920 × 1080')
  assert.equal(lib.Dims({ width: 0, height: 10 }), '')
  assert.equal(lib.Dims({}), '')
  assert.deepEqual(lib.Peaks({ peaks: [0, 0.25, 0.5, 1, 2] }, 5), [0, 0.25, 0.5, 1, 0.02])
  assert.deepEqual(lib.Peaks({ peaks: [] }), [])
  assert.deepEqual(lib.Peaks({}), [])
  assert.equal(lib.Peaks({ peaks: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8] }, 4).length, 4)
  assert.deepEqual(lib.Info({ a: { duration: 2 } }, 'a'), { duration: 2 })
  assert.deepEqual(lib.Info(null, 'a'), {})
})

const media = [
  { id: 'v1', name: 'L’été au port.mp4', kind: 'video', size: 900, createdAt: 10 },
  { id: 'i1', name: 'Portrait été.jpg', kind: 'image', size: 300, createdAt: 40 },
  { id: 'a1', name: 'Voix off.wav', kind: 'audio', size: 1200, createdAt: 20 },
  { id: 'a2', name: 'Thème 10.mp3', kind: 'audio', size: 800, createdAt: 30 },
  { id: 'i2', name: 'Logo.png', kind: 'image', size: 100, createdAt: 50 }
]

check('category and search filters compose without mutating the library', () => {
  const before = media.map(item => item.id)
  assert.deepEqual(lib.Filter(media, 'all', '', []).map(item => item.id), before)
  assert.deepEqual(lib.Filter(media, 'plans', '', []).map(item => item.id), ['v1'])
  assert.deepEqual(lib.Filter(media, 'images', '', []).map(item => item.id), ['i1', 'i2'])
  assert.deepEqual(lib.Filter(media, 'audio', '', []).map(item => item.id), ['a1', 'a2'])
  assert.deepEqual(lib.Filter(media, 'favorites', '', ['a2', 'i1']).map(item => item.id), ['i1', 'a2'])
  assert.deepEqual(lib.Filter(media, 'all', 'ete', []).map(item => item.id), ['v1', 'i1'])
  assert.deepEqual(lib.Filter(media, 'audio', 'THEME', []).map(item => item.id), ['a2'])
  assert.deepEqual(lib.Filter(media, 'all', 'absente', []).map(item => item.id), [])
  assert.deepEqual(media.map(item => item.id), before)
  assert.deepEqual(lib.Filter(null, 'all', '', []), [])
})

check('sorting covers recent, natural name, duration and size deterministically', () => {
  assert.deepEqual(lib.Sort(media, 'recent', {}).map(item => item.id), ['i2', 'i1', 'a2', 'a1', 'v1'])
  assert.deepEqual(lib.Sort(media, 'name', {}).map(item => item.id), ['v1', 'i2', 'i1', 'a2', 'a1'])
  const info = { v1: { duration: 12 }, i1: { duration: '3.5' }, a1: { duration: 7 }, a2: { duration: 30 }, i2: {} }
  assert.deepEqual(lib.Sort(media, 'duration', info).map(item => item.id), ['a2', 'v1', 'a1', 'i1', 'i2'])
  assert.deepEqual(lib.Sort(media, 'size', {}).map(item => item.id), ['a1', 'v1', 'a2', 'i1', 'i2'])
  const copy = media.slice()
  lib.Sort(copy, 'name', {})
  assert.deepEqual(media.map(item => item.id), copy.map(item => item.id))
})

check('sidebar counts follow the same kind and favorite membership', () => {
  assert.deepEqual(lib.Counts(media, ['a2', 'i1', 'nope']), { all: 5, plans: 1, images: 2, audio: 2, favorites: 2 })
  assert.deepEqual(lib.Counts(null, null), { all: 0, plans: 0, images: 0, audio: 0, favorites: 0 })
})

check('drag MIME and file-drop detection are explicit', () => {
  assert.equal(lib.MediaMime, 'text/x-studio-media')
  assert.match(source, /event\.dataTransfer\.setData\(libAssetsMediaMime, item\.id\)/)
  assert.equal(lib.HasFiles({ types: ['Files'] }), true)
  assert.equal(lib.HasFiles({ types: ['text/x-studio-media'] }), false)
  assert.equal(lib.HasFiles({ types: { 0: 'Files', length: 1 } }), true)
  assert.equal(lib.HasFiles(null), false)
})

check('default track and audio track choices match the timeline contract', () => {
  assert.equal(lib.DefaultTrack('video'), 'v1')
  assert.equal(lib.DefaultTrack('image'), 'v1')
  assert.equal(lib.DefaultTrack('audio'), 'a1')
  setLang('en')
  assert.deepEqual(lib.TrackOptions('video'), [])
  assert.deepEqual(lib.TrackOptions('image'), [])
  const options = lib.TrackOptions('audio')
  assert.deepEqual(options.map(option => option.id), ['a1', 'a2', 'a3'])
  assert.deepEqual(options.map(option => option.label), ['Voice', 'Music', 'SFX'])
  assert.deepEqual(options.map(option => option.color), ['voice', 'music', 'fx'])
  assert.deepEqual(options.map(option => option.css), ['var(--s-voice)', 'var(--s-music)', 'var(--s-fx)'])
  setLang('fr')
  assert.deepEqual(lib.TrackOptions('audio').map(option => option.label), ['Voix', 'Musique', 'Bruitages'])
  assert.equal(lib.TrackName('a1'), 'Voix')
  assert.equal(lib.TrackName('a2'), 'Musique')
  assert.equal(lib.TrackName('a3'), 'Bruitages')
  assert.equal(lib.TrackName('v1'), 'Vidéo')
  setLang('en')
  assert.equal(lib.TrackName('a1'), 'Voice')
  assert.equal(lib.TrackName('a2'), 'Music')
  assert.equal(lib.TrackName('a3'), 'SFX')
  assert.equal(lib.TrackName('v1'), 'Video')
  assert.match(source, /addItem\(selected, chosenTrack\)/)
  assert.match(source, /addItem\(item, libAssetsDefaultTrack\(item\.kind\)\)/)
  assert.ok(!source.includes('translate('))
})

check('asset source and error reasons never throw or leak raw codes', () => {
  assert.equal(lib.Source(id => '/media/' + id, { id: 'm1' }), '/media/m1')
  assert.equal(lib.Source(() => { throw new Error('gone') }, { id: 'm1' }), '')
  assert.equal(lib.Source(null, { id: 'm1' }), '')
  assert.equal(lib.Source(id => 42, { id: 'm1' }), '')
  setLang('en')
  assert.match(lib.Reason(new Error('media_too_large')), /512 MiB/)
  assert.match(lib.Reason('invalid_media'), /Unrecognized format/)
  assert.match(lib.Reason('upload_interrupted'), /Incomplete transfer/)
  assert.match(lib.Reason('workspace_changed'), /workspace changed/)
  assert.match(lib.Reason('storage_unavailable'), /Local storage unavailable/)
  assert.match(lib.Reason('something_else'), /Could not complete the action/)
  assert.doesNotMatch(lib.Reason('something_else'), /something_else/)
  setLang('fr')
  assert.match(lib.Reason({ code: 'media_quota' }), /2 Gio/)
  assert.match(lib.Reason('too_many_uploads'), /Deux imports/)
  setLang('en')
})

check('interaction contract is wired to the supplied callbacks', () => {
  assert.match(source, /importFiles\(files\)/)
  assert.match(source, /addMedia\(item\.id, target\)/)
  assert.match(source, /commit\(\[libAssetsFavoriteCommand\(project, next\)\]\)/)
  assert.match(source, /picker\(filePick, runImport\)/)
  assert.match(source, /h\(Preview, \{ key: selected\.id, item: selected, src: selectedSource \}\)/)
  assert.match(source, /if \(typeof recipes === 'function'\) recipes\(\)/)
  assert.match(source, /onClick: \(\) => \{ if \(typeof back === 'function'\) back\(\) \}/)
  assert.match(source, /onDrop/)
  assert.match(source, /lib-drop/)
  assert.match(source, /onDragEnter/)
  assert.match(source, /aria-pressed/)
})

console.log(`Assets library: ${checks} checks passed`)
