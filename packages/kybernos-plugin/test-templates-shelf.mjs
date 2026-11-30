#!/usr/bin/env node
/** The templates shelf, host half (templates-shelf.mjs): the catalogue shipped as text, the check of everything the server sends, the disk copy,
 *  the pictures kept on first ask, and the rule that a silent server changes nothing. No real network: the server is a function.
 *
 *  Usage: node packages/kybernos-plugin/test-templates-shelf.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SHELF_PUBLIC_BASE, SHELF_SCHEMA, createShelf, shelfBundled, shelfImageName, shelfPlayUrl, shelfValidate, shelfVideoAnswer, shelfVideoName } from './templates-shelf.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))
const J = (v) => JSON.parse(JSON.stringify(v))
const webp = (n = 40) => Buffer.concat([Buffer.from('RIFF'), Buffer.from([n, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(n)])
const tmp = mkdtempSync(join(tmpdir(), 'kb-shelf-'))
process.on('exit', () => { try { rmSync(tmp, { recursive: true, force: true }) } catch (e) { /* gone */ } })

// 1. the text shipped with the plugin: the floor of the page
{
  const raw = JSON.parse(readFileSync(join(here, 'templates-fallback.json'), 'utf8'))
  const b = shelfBundled()
  assert.ok(b !== null, 'the shipped catalogue is valid')
  assert.equal(b.schema, SHELF_SCHEMA)
  assert.equal(b.types.length, 16, 'the 16 types of the shelf')
  const TEXT_TYPES = ['sheet', 'doc', 'skill', 'team', 'plugin', 'automation']
  assert.equal(b.templates.length, raw.templates.length, 'no entry is dropped by the check (a drop would be a typo in the file)')
  // the check changes nothing the file says: a text over its limit (a picture's description: 160 characters) would reach the page cut mid-sentence
  const changed = []
  const compare = (said, read, at) => {
    if (said !== null && typeof said === 'object') {
      for (const [k, v] of Object.entries(said)) compare(v, read?.[k], at + '.' + (v?.id ?? k))
    } else if (said !== read) changed.push(typeof said === 'string' ? `${at} (${said.length} characters in the file, ${String(read ?? '').length} read)` : at)
  }
  compare(raw, b, 'catalogue')
  assert.deepEqual(changed, [], 'the check of the host changes no text of the shipped catalogue')
  assert.equal(b.templates.length, 116)
  for (const t of b.types) assert.equal(b.templates.filter((x) => x.type === t.id).length, t.id === 'video' || t.id === 'dashboard' ? 8 : t.id === 'model3d' ? 4 : TEXT_TYPES.includes(t.id) || t.id === 'audio' ? 6 : 9, t.id + ' has its examples')
  assert.equal(new Set(b.templates.map((t) => t.id)).size, b.templates.length, 'ids are unique')
  for (const t of b.templates.filter((x) => x.kind !== 'prompt')) {
    assert.ok(t.image !== undefined && shelfImageName(t.image.src) === t.image.src, t.id + ' names a card picture')
    assert.ok(t.image.src === t.id + '.webp' && (t.image.large === undefined || t.image.large === 'large/' + t.id + '.webp'), t.id + ': pictures are named after the template')
  }
  // every example has its larger picture, the one the dialog shows (the 3D ones are screenshots of the real pages: docs/dev/templates-lots/model3d-1.json)
  assert.deepEqual([...new Set(b.templates.filter((t) => t.kind !== 'prompt' && t.image.large === undefined).map((t) => t.type))].sort(), [])
  // the text carries neither the model of a generated example nor its clip: those come with the server's catalogue
  assert.ok(b.templates.every((t) => t.made === undefined && t.audio === undefined && t.video === undefined), 'text only')
  // no picture, no personal path, no line separator in git (AGENTS rules 4 and 7)
  const file = readFileSync(join(here, 'templates-fallback.json'), 'utf8')
  assert.ok(!/\/Users\/|[\u2028\u2029]|data:image/.test(file), 'text only')
  // an App template that ships a kit names the folder of that kit; the folder exists
  const kits = b.templates.filter((t) => t.kit !== undefined)
  assert.deepEqual(kits.map((t) => t.kit).sort(), ['ecommerce', 'real-estate', 'recruitment'])
  for (const t of kits) assert.ok(existsSync(join(here, 'themes', t.kit, 'plugin.json')), t.id + ' → themes/' + t.kit + ' exists')
  // the six text types: only cards of text (docs/dev/templates-lots/text-*-1.json), two of each field, the summary short and the prompt a real brief, nothing offered dead
  for (const id of TEXT_TYPES) {
    const list = b.templates.filter((t) => t.type === id)
    assert.ok(list.every((t) => t.kind === 'prompt' && t.image === undefined && t.kit === undefined), id + ': cards of text only, no picture, no kit')
    assert.deepEqual(list.map((t) => t.tag).sort(), ['Business', 'Business', 'Education', 'Education', 'Research', 'Research'], id + ': two cards per field')
    for (const t of list) assert.ok(t.line.length <= 80 && t.prompt.length >= 300 && t.prompt.length <= 700 && t.prompt.length > 4 * t.line.length && /(^|[.:] )First (ask|interview) me/.test(t.prompt), t.id + ': a short summary and a prompt that asks for the person\u2019s own inputs first')
  }
  // the two kinds of App entry: a template (a kit, sample rows) and a simple start
  assert.deepEqual(J(b.templates.filter((t) => t.type === 'app').map((t) => t.kind).sort()), ['start', 'start', 'start', 'template', 'template', 'template', 'template', 'template', 'template'])
  ok('the shipped catalogue is valid text: 16 types, 116 examples, 9 each (8 of video and of dashboard, 4 of 3D, 6 of audio, one of them a card of text, 6 of each of the six text types, all cards of text), kits that exist, no picture in git')
}

// 2. everything the server sends is checked again
{
  const good = JSON.parse(readFileSync(join(here, 'templates-fallback.json'), 'utf8'))
  const mini = (extra) => Object.assign({ schema: SHELF_SCHEMA, version: 3, types: [{ id: 'doc', name: 'Document', group: 'Documents', blurb: 'b' }], templates: [{ id: 'doc_a', type: 'doc', name: 'A', tag: 't', line: 'l', meta: 'm', prompt: 'Write a document' }] }, extra)
  assert.equal(shelfValidate(null), null)
  assert.equal(shelfValidate({}), null)
  assert.equal(shelfValidate(mini({ schema: 'other/1' })), null, 'another schema is refused')
  assert.equal(shelfValidate(mini({ version: 0 })), null)
  assert.equal(shelfValidate(mini({ version: '2' })), null)
  assert.equal(shelfValidate(mini({ types: [] })), null)
  assert.equal(shelfValidate(mini({ templates: [] })), null)
  assert.equal(shelfValidate(mini({ types: [{ id: 'doc', name: 'x' }, { id: 'doc', name: 'y' }] })), null, 'a type twice')
  assert.equal(shelfValidate(mini({ types: [{ id: '../x', name: 'x' }] })), null, 'a type id that is not an id')
  // one bad entry costs only itself
  const mixed = shelfValidate(mini({ templates: [
    { id: 'doc_a', type: 'doc', name: 'A', prompt: 'p' },
    { id: 'doc_a', type: 'doc', name: 'again', prompt: 'p' },        // twice
    { id: 'Doc B', type: 'doc', name: 'B', prompt: 'p' },           // not an id
    { id: 'doc_c', type: 'nope', name: 'C', prompt: 'p' },          // an unknown type
    { id: 'doc_d', type: 'doc', name: '', prompt: 'p' },            // no name
    { id: 'doc_e', type: 'doc', name: 'E', prompt: '' },            // no request
    { id: 'doc_f', type: 'doc', name: 'F', prompt: 'p', kit: '../x' }, // a kit that is a path
    { id: 'doc_g', type: 'doc', name: 'G', prompt: 'p', kind: 'evil' },
    { id: 'doc_h', type: 'doc', name: 'H', prompt: 'p' },
  ] }))
  assert.deepEqual(J(mixed.templates.map((t) => t.id)), ['doc_a', 'doc_h'])
  // text is clipped and cleaned; unknown keys are not passed on
  const dirty = shelfValidate(mini({ templates: [{ id: 'doc_a', type: 'doc', name: 'N'.repeat(500), tag: 'a\u2028b\u0000c', line: 'l', meta: 'm', prompt: 'p', onclick: 'x()', html: '<img>' }], extraKey: 1 }))
  assert.equal(dirty.templates[0].name.length, 80)
  assert.equal(dirty.templates[0].tag, 'a b c')
  assert.equal(dirty.templates[0].onclick, undefined)
  assert.equal(dirty.extraKey, undefined)
  assert.equal(dirty.imageBase, 'shelf/', 'the picture folder is ours, not the server\'s')
  // picture names: only <id>.webp and large/<id>.webp
  for (const bad of ['../a.webp', 'large/../a.webp', 'a.png', 'a.webp/', '/a.webp', 'a b.webp', 'large/large/a.webp', '', null, 3, 'A.webp', '.webp', 'a.svg']) assert.equal(shelfImageName(bad), '', String(bad))
  for (const fine of ['a.webp', 'large/a.webp', 'app_ecommerce.webp', 'large/audio_lofi.webp']) assert.equal(shelfImageName(fine), fine)
  // a table link that points outside the tables is dropped, not kept
  const app = shelfValidate(mini({ templates: [{ id: 'app_a', type: 'doc', name: 'A', prompt: 'p', tables: ['One', 'Two'], links: [[0, 1], [0, 5], [-1, 0], 'x'], layout: [[0], [1]] }] })).templates[0]
  assert.deepEqual(J(app.links), [[0, 1]])
  assert.deepEqual(J(app.layout), [[0], [1]])
  // how an example was made: the model's id and the knobs are kept, anything that is not a plain id or a sensible number is dropped (the example stays)
  const made = (m) => shelfValidate(mini({ templates: [{ id: 'image_a', type: 'doc', name: 'A', prompt: 'p', made: m }] })).templates[0].made
  assert.deepEqual(J(made({ model: 'black-forest-labs/FLUX-2-dev', label: 'FLUX.2 dev', seed: 421, width: 1280, height: 800, steps: 28, extra: 1 })), { model: 'black-forest-labs/FLUX-2-dev', label: 'FLUX.2 dev', seed: 421, width: 1280, height: 800, steps: 28 })
  assert.deepEqual(J(made({ model: 'a/b', seed: -1, width: 1280, steps: 0 })), { model: 'a/b' }, 'a seed, a size or steps out of range are left out; a width with no height is no size')
  for (const bad of [{ model: '../x' }, { model: 'a b' }, { model: '' }, { model: 'x'.repeat(81) }, { model: 3 }, { label: 'no model' }, 'x', null, [1]]) assert.equal(made(bad), undefined, JSON.stringify(bad))
  assert.ok(shelfValidate(good) !== null)
  ok('what a server sends is checked: schema, ids, picture names, links; a bad entry costs only itself; text clipped')
}

// 3. no folder, no server: the page still has its catalogue
{
  const s = createShelf({ dir: () => null, api: () => '', fetchFn: () => { throw new Error('no network expected') } })
  const c = await s.catalogue()
  assert.equal(c.source, 'bundled')
  assert.equal(c.templates.length, 116)
  assert.ok(c.templates.filter((t) => t.kind !== 'prompt').every((t) => t.image.ready === false), 'no picture is claimed that is not there')
  assert.equal(await s.image('doc_a.webp'), null, 'no server, no folder: no picture')
  assert.equal(await s.image('../../etc/passwd'), null)
  assert.deepEqual(J(await s.load({ force: true })), { ok: false, error: 'no_server' })
  ok('with no folder and no server the page gets the shipped text and no picture')
}

// 4. a server: the catalogue and its pictures are kept; a silent or wrong server changes nothing
{
  const dir = join(tmp, 'home')
  const base = JSON.parse(readFileSync(join(here, 'templates-fallback.json'), 'utf8'))
  const docs = base.templates.filter((t) => t.type === 'slides')
  const A = docs[0].id
  const B = docs[1].id
  const server = { calls: [], catalogue: Object.assign({}, base, { version: 7 }), status: 200, pics: 'ok', slow: 0 }
  const fetchFn = async (url, opts) => {
    server.calls.push(String(url))
    assert.equal(opts.redirect, 'manual', 'redirects are not followed')
    assert.ok(opts.signal !== undefined, 'every call has a timeout')
    const u = new URL(url)
    assert.equal(u.search, '', 'nothing is sent in the query')
    assert.equal(opts.headers.authorization, undefined, 'no token')
    const reply = (status, body, type) => ({ status, headers: { get: (k) => (k.toLowerCase() === 'content-length' && body !== null ? String(body.length) : null) }, arrayBuffer: async () => (body === null ? new ArrayBuffer(0) : body.buffer.slice(body.byteOffset, body.byteOffset + body.length)) })
    if (server.status !== 200) return reply(server.status, null)
    if (u.pathname === '/v1/templates/catalogue.json') return reply(200, Buffer.from(JSON.stringify(server.catalogue)))
    if (u.pathname.startsWith('/v1/templates/shelf/')) {
      if (server.pics === 'missing') return reply(404, null)
      if (server.pics === 'html') return reply(200, Buffer.from('<html>not a picture</html>'))
      if (server.pics === 'huge') return reply(200, Buffer.alloc(2 * 1024 * 1024, 1))
      return reply(200, webp(60))
    }
    return reply(404, null)
  }
  let clock = 1_000_000_000_000
  const s = createShelf({ dir: () => dir, api: () => 'https://server.example.test/', fetchFn, now: () => clock, pace: { batch: 5, everyMs: 0 } })
  // before any load: shipped text
  assert.equal((await s.catalogue()).source, 'bundled')
  assert.equal(await s.due(), true, 'nothing kept: a load is due')
  const r = await s.load()
  assert.equal(r.ok, true)
  assert.equal(r.version, 7)
  assert.equal(r.images, 79, 'every card picture was asked once')
  assert.ok(server.calls[0] === 'https://server.example.test/v1/templates/catalogue.json', server.calls[0])
  assert.ok(server.calls.some((u) => u === 'https://server.example.test/v1/templates/shelf/app_ecommerce.webp'))
  assert.ok(!server.calls.some((u) => u.includes('/large/')), 'dialog pictures wait for a person to open one')
  const c = await s.catalogue()
  assert.equal(c.source, 'server')
  assert.equal(c.version, 7)
  assert.ok(c.templates.filter((t) => t.kind !== 'prompt').every((t) => t.image.ready === true && (t.image.large === undefined ? t.image.readyLarge === undefined : t.image.readyLarge === false)))
  assert.equal(readdirSync(join(dir, 'shelf')).filter((f) => f.endsWith('.webp')).length, 79)
  assert.ok(existsSync(join(dir, 'catalogue.json')))
  assert.equal(await s.due(), false, 'a copy under a day old is enough')
  const before = server.calls.length
  assert.deepEqual(J(await s.load()), { ok: true, skipped: true })
  assert.equal(server.calls.length, before, 'nothing is asked when the copy is fresh')
  // a picture on disk is served without the server
  assert.ok((await s.image(A + '.webp')).length > 12)
  assert.equal(server.calls.length, before)
  // the dialog picture comes on first ask, once, even asked together
  const [x, y] = await Promise.all([s.image('large/' + A + '.webp'), s.image('large/' + A + '.webp')])
  assert.ok(x.length > 12 && y.length > 12)
  assert.equal(server.calls.filter((u) => u.endsWith('/shelf/large/' + A + '.webp')).length, 1, 'one request for two asks')
  assert.equal((await s.catalogue()).templates.find((t) => t.id === A).image.readyLarge, true)
  // a restart reads the folder again
  const s2 = createShelf({ dir: () => dir, api: () => '', fetchFn: () => { throw new Error('offline') }, now: () => clock })
  const c2 = await s2.catalogue()
  assert.equal(c2.source, 'server')
  assert.equal(c2.version, 7)
  assert.ok(c2.templates.find((t) => t.id === A).image.ready)
  ok('the catalogue and the card pictures are loaded once, kept on disk, served offline after a restart; dialog pictures come on first ask')

  // a day later the copy is due; a server that answers 404 (nothing published) or garbage leaves the copy as it is
  clock += 25 * 3600 * 1000
  const old = new Date(clock - 25 * 3600 * 1000)
  utimesSync(join(dir, 'catalogue.json'), old, old)
  const s3 = createShelf({ dir: () => dir, api: () => 'https://server.example.test', fetchFn, now: () => clock, pace: { batch: 5, everyMs: 0 } })
  assert.equal(await s3.due(), true)
  server.status = 404
  assert.deepEqual(J(await s3.load()), { ok: false, error: 'not_published' })
  assert.equal((await s3.catalogue()).version, 7, 'the older copy stays')
  assert.equal(await s3.due(), false, 'a server with nothing published is not asked again at every check')
  clock += 7 * 3600 * 1000
  assert.equal(await s3.due(), true, 'but it is asked again a few hours later')
  server.status = 200
  server.catalogue = { schema: 'nope' }
  assert.deepEqual(J(await s3.load({ force: true })), { ok: false, error: 'unreadable' })
  assert.equal((await s3.catalogue()).version, 7, 'a catalogue that does not check is not kept')
  server.catalogue = Object.assign({}, base, { version: 8 })
  const up = await s3.load({ force: true })
  assert.equal(up.ok, true)
  assert.equal(up.version, 8)
  assert.equal(up.images, 0, 'the pictures already here are not asked again')
  assert.equal((await s3.catalogue()).version, 8)
  ok('a day later it is renewed; a silent, empty or wrong server leaves the older copy and is not hammered')

  // pictures that are not pictures are never kept
  rmSync(join(dir, 'shelf'), { recursive: true, force: true })
  const s4 = createShelf({ dir: () => dir, api: () => 'https://server.example.test', fetchFn, now: () => clock })
  server.pics = 'html'
  assert.equal(await s4.image(B + '.webp'), null, 'html is not a picture')
  server.pics = 'huge'
  assert.equal(await s4.image(B + '.webp'), null, 'too big')
  server.pics = 'missing'
  assert.equal(await s4.image(B + '.webp'), null)
  assert.ok(!existsSync(join(dir, 'shelf', B + '.webp')))
  server.pics = 'ok'
  const calls = server.calls.length
  for (const bad of ['../' + B + '.webp', 'large/../../x.webp', B + '.png', 'DOC.webp', '']) assert.equal(await s4.image(bad), null)
  assert.equal(server.calls.length, calls, 'a name outside the shape is never asked of the server')
  assert.ok((await s4.image(B + '.webp')).length > 12)
  ok('a reply that is not a picture, or too big, is not kept; a name outside the shape is never asked for')
}

// 4b. pictures that were never published (404) never stop the others; a source that is silent does, and a fresh copy with holes is completed once
{
  const base = JSON.parse(readFileSync(join(here, 'templates-fallback.json'), 'utf8'))
  const cards = base.templates.filter((t) => t.image !== undefined)
  const unpublished = new Set(cards.filter((t) => t.type === 'slides').map((t) => t.image.src))
  assert.ok(unpublished.size >= 9 && cards[0].type === 'slides', 'the shipped catalogue opens on a whole type: its pictures are the first ones asked')
  const server = { calls: [], bucket: 'ok', second: 404 }
  const reply = (status, body) => ({ status, headers: { get: (k) => (k.toLowerCase() === 'content-length' && body !== null ? String(body.length) : null) }, arrayBuffer: async () => (body === null ? new ArrayBuffer(0) : body.buffer.slice(body.byteOffset, body.byteOffset + body.length)) })
  const fetchFn = async (url) => {
    server.calls.push(String(url))
    const u = new URL(url)
    if (u.hostname === 'server.example.test') { if (server.second === 'down') throw new Error('down'); return reply(server.second, null) }
    if (server.bucket === 'down') throw new Error('down')
    if (typeof server.bucket === 'number') return reply(server.bucket, null)
    if (u.pathname === '/catalogue.json') return reply(200, Buffer.from(JSON.stringify(Object.assign({}, base, { version: 9 }))))
    const name = u.pathname.slice('/shelf/'.length)
    return unpublished.has(name) ? reply(404, null) : reply(200, webp(60))
  }
  let clock = 1_000_000_000_000
  const make = (dir) => createShelf({ dir: () => dir, api: () => 'https://server.example.test', publicBase: 'https://bucket.example.test/', fetchFn, now: () => clock, pace: { batch: 3, everyMs: 0 } })
  // the second source answering 404 or nothing changes nothing: the first one said the picture is not there
  for (const second of [404, 'down']) {
    server.second = second
    const dir = join(tmp, 'holes-' + second)
    const r = await make(dir).load()
    assert.equal(r.ok, true)
    assert.equal(r.images, cards.length - unpublished.size, 'every published picture is here although the first ' + unpublished.size + ' asked were not (second source: ' + second + ')')
    const ready = (await make(dir).catalogue()).templates.filter((t) => t.image !== undefined && t.image.ready === true)
    assert.ok(ready.some((t) => t.type === 'model3d') && ready.some((t) => t.type === 'audio'), 'the 3D and audio cards have their picture')
  }
  // a fresh copy that misses pictures (an earlier version gave up half way) is completed once after a start, and only the holes are asked
  server.second = 404
  const dir = join(tmp, 'holes-404')
  clock = Date.now()
  const lost = cards.filter((t) => t.type === 'model3d').map((t) => t.image.src)
  for (const f of lost) rmSync(join(dir, 'shelf', f))
  const s = make(dir)
  assert.equal(await s.due(), false, 'the copy is fresh')
  server.calls.length = 0
  assert.deepEqual(J(await s.load()), { ok: true, skipped: true, images: lost.length })
  assert.ok(!server.calls.some((u) => u.endsWith('catalogue.json')), 'the catalogue itself is not asked again')
  assert.equal(server.calls.filter((u) => u.startsWith('https://bucket.')).length, lost.length + unpublished.size, 'only what is missing')
  server.calls.length = 0
  assert.deepEqual(J(await s.load()), { ok: true, skipped: true })
  assert.equal(server.calls.length, 0, 'once per start: the next hourly look asks nothing')
  // a source that is silent, failing or redirecting stops the loading after three batches, and is asked again later
  for (const state of ['down', 503, 429, 302]) {
    server.bucket = state
    rmSync(join(dir, 'shelf'), { recursive: true, force: true })
    const t = make(dir)
    server.calls.length = 0
    assert.deepEqual(J(await t.load()), { ok: true, skipped: true, images: 0 })
    assert.equal(server.calls.filter((u) => u.startsWith('https://bucket.')).length, 9, state + ': three batches of three, then it stops')
    server.calls.length = 0
    assert.deepEqual(J(await t.load()), { ok: true, skipped: true })
    assert.equal(server.calls.length, 0, state + ': not hammered')
    server.bucket = 'ok'
    clock += 7 * 3600 * 1000
    const again = await t.load()
    assert.equal(again.images, cards.length - unpublished.size, state + ': a few hours later the pictures come')
    clock = Date.now()
  }
  ok('pictures that are not published never stop the others; a silent source does and is asked again later; a fresh copy with holes is completed once')
}

// 5. an address that is not https (or the loopback) is never asked; the cycle can be stopped
{
  const calls = []
  const f = async (u) => { calls.push(u); return { status: 404, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(0) } }
  for (const api of ['http://server.example.test', 'ftp://x', 'file:///etc', 'not a url', '']) {
    const s = createShelf({ dir: () => null, api: () => api, fetchFn: f })
    assert.deepEqual(J(await s.load({ force: true })), { ok: false, error: 'no_server' }, api)
  }
  assert.equal(calls.length, 0)
  const local = createShelf({ dir: () => null, api: () => 'http://127.0.0.1:9', fetchFn: f })
  await local.load({ force: true })
  assert.equal(calls.length, 1, 'the loopback is allowed (a local server, tests)')
  const stop = createShelf({ dir: () => null, api: () => '', fetchFn: f }).start({ firstMs: 3_600_000, everyMs: 3_600_000 })
  assert.equal(typeof stop, 'function')
  stop()
  // the host glue wires both routes and the cycle, read only
  const idx = readFileSync(join(here, 'index.js'), 'utf8')
  assert.ok(idx.includes("path: '/kybernos/templates-catalogue'") && idx.includes("path: '/kybernos/templates-image'") && idx.includes("path: '/kybernos/templates-video'"))
  assert.ok(/route templates-catalogue[\s\S]{0,40}$/m.test(idx) || idx.includes("'kybernos: route templates-catalogue'"))
  assert.ok(idx.includes('KYBERNOS_NO_TEMPLATES_LOAD'), 'the background load can be switched off')
  ok('only an https address (or the loopback) is asked; the cycle stops; the three routes are wired, read only')
}

// 6. video examples: a clip name and a length are checked, the sample's own prompt is kept, a clip is asked of the server only when someone plays it, and it is answered with ranges
{
  const mini = (templates) => ({ schema: SHELF_SCHEMA, version: 5, types: [{ id: 'video', name: 'Video', group: 'Media', blurb: 'b' }], templates })
  const ex = (id, extra) => Object.assign({ id, type: 'video', name: 'N', tag: 't', line: 'l', meta: 'm', prompt: 'Make a video', image: { src: id + '.webp', width: 720, height: 450, alt: 'a', large: 'large/' + id + '.webp' } }, extra)
  for (const bad of ['../a.mp4', 'video/../a.mp4', 'a.mp4', 'video/a.webp', 'video/A.mp4', 'video/a b.mp4', 'video/video/a.mp4', 'video/.mp4', '/video/a.mp4', '', null, 3]) assert.equal(shelfVideoName(bad), '', String(bad))
  for (const fine of ['video/a.mp4', 'video/video_ad_bottle.mp4']) assert.equal(shelfVideoName(fine), fine)
  const v = (video) => shelfValidate(mini([ex('video_a', { video })])).templates[0].video
  assert.deepEqual(J(v({ src: 'video/video_a.mp4', width: 832, height: 480, seconds: 5.26, extra: 1 })), { src: 'video/video_a.mp4', width: 832, height: 480, seconds: 5.3 })
  assert.deepEqual(J(v({ src: 'video/video_a.mp4' })), { src: 'video/video_a.mp4', width: 832, height: 480, seconds: 5 }, 'sizes and length have a default')
  assert.equal(v({ src: 'video/video_a.mp4', seconds: 3600 }).seconds, 5, 'a length outside 1 to 60 seconds is not believed')
  for (const bad of [{ src: '../x.mp4' }, { src: 'video/x.webm' }, { width: 10 }, 'x', null, [1]]) assert.equal(v(bad), undefined, JSON.stringify(bad))
  assert.equal(shelfValidate(mini([ex('video_a', { video: { src: '../x.mp4' } })])).templates.length, 1, 'a bad clip name costs the clip, not the example')
  const made = (m) => shelfValidate(mini([ex('video_a', { made: m })])).templates[0].made
  assert.deepEqual(J(made({ model: 'heygen/heygen-video-1', label: 'HeyGen Video 1', prompt: 'A slow push-in', seed: 4201, width: 832, height: 480 })), { model: 'heygen/heygen-video-1', label: 'HeyGen Video 1', prompt: 'A slow push-in', seed: 4201, width: 832, height: 480 })
  assert.equal(made({ model: 'a/b', prompt: 'p'.repeat(2000) }).prompt.length, 700)
  assert.deepEqual(J(made({ model: 'kybernos-motion', prompt: '  ' })), { model: 'kybernos-motion' }, 'an empty sample prompt is left out')

  // the answer with ranges: a player asks for the start, a seek, the end
  const mp4 = (n) => Buffer.concat([Buffer.from([0, 0, 0, 32]), Buffer.from('ftypisom'), Buffer.alloc(n, 7)])
  const file = mp4(988)   // 1000 bytes
  const whole = shelfVideoAnswer(file, undefined)
  assert.equal(whole.status, 200)
  assert.equal(whole.headers['content-type'], 'video/mp4')
  assert.equal(whole.headers['accept-ranges'], 'bytes')
  assert.equal(whole.headers['content-length'], '1000')
  assert.equal(whole.headers['x-content-type-options'], 'nosniff')
  assert.ok(/sandbox/.test(whole.headers['content-security-policy']))
  assert.equal(whole.body.length, 1000)
  const part = (r) => shelfVideoAnswer(file, r)
  assert.deepEqual([part('bytes=0-99').status, part('bytes=0-99').headers['content-range'], part('bytes=0-99').body.length], [206, 'bytes 0-99/1000', 100])
  assert.deepEqual([part('bytes=900-').headers['content-range'], part('bytes=900-').headers['content-length']], ['bytes 900-999/1000', '100'])
  assert.equal(part('bytes=-100').headers['content-range'], 'bytes 900-999/1000', 'the last hundred bytes')
  assert.equal(part('bytes=0-999999').headers['content-range'], 'bytes 0-999/1000', 'an end past the file is clamped')
  assert.equal(part('bytes=5-5').body.length, 1)
  assert.equal(part('bytes=2000-').status, 416)
  assert.equal(part('bytes=2000-').headers['content-range'], 'bytes */1000')
  assert.equal(part('bytes=50-10').status, 416)
  assert.equal(part('bytes=-0').status, 416)
  for (const odd of ['', 'bytes=', 'bytes=-', 'items=0-5', 'bytes=0-5,10-20', 'bytes=a-b', 'bytes=0-5; evil', null, 7]) assert.equal(part(odd).status, 200, String(odd) + ' is no range: the whole file')
  assert.equal(part('bytes=0-99').headers['content-type'], 'video/mp4')

  // the host: the catalogue marks a clip ready once it is on disk; the load never asks for clips; a click on Play asks once and the clip is kept
  const dir = join(tmp, 'clips-home')
  const cat = mini([ex('video_a', { video: { src: 'video/video_a.mp4', width: 832, height: 480, seconds: 5.3 } }), ex('video_b', { video: { src: 'video/video_b.mp4' } })])
  const server = { calls: [], clip: 'ok' }
  const reply = (status, body) => ({ status, headers: { get: (k) => (k.toLowerCase() === 'content-length' && body !== null ? String(body.length) : null) }, arrayBuffer: async () => (body === null ? new ArrayBuffer(0) : body.buffer.slice(body.byteOffset, body.byteOffset + body.length)) })
  const fetchFn = async (url, opts) => {
    server.calls.push(String(url))
    assert.equal(opts.redirect, 'manual')
    const u = new URL(url)
    if (u.pathname === '/v1/templates/catalogue.json') return reply(200, Buffer.from(JSON.stringify(cat)))
    if (u.pathname === '/v1/templates/shelf/video/video_a.mp4' || u.pathname === '/v1/templates/shelf/video/video_b.mp4') {
      if (server.clip === 'missing') return reply(404, null)
      if (server.clip === 'html') return reply(200, Buffer.from('<html>not a video, but long enough</html>'))
      if (server.clip === 'huge') return reply(200, Buffer.alloc(9 * 1024 * 1024, 1))
      return reply(200, mp4(988))
    }
    return reply(200, webp(60))
  }
  const s = createShelf({ dir: () => dir, api: () => 'https://server.example.test', fetchFn, pace: { batch: 5, everyMs: 0 } })
  const r = await s.load({ force: true })
  assert.equal(r.ok, true)
  assert.ok(!server.calls.some((u) => u.includes('/video/')), 'the load asks for pictures, never for clips')
  assert.equal((await s.catalogue()).templates.find((t) => t.id === 'video_a').video.ready, false)
  server.clip = 'html'
  assert.equal(await s.video('video/video_a.mp4'), null, 'a page is not a clip')
  server.clip = 'huge'
  assert.equal(await s.video('video/video_a.mp4'), null, 'too big')
  server.clip = 'missing'
  assert.equal(await s.video('video/video_a.mp4'), null)
  assert.ok(!existsSync(join(dir, 'shelf', 'video', 'video_a.mp4')))
  server.clip = 'ok'
  const before = server.calls.length
  for (const bad of ['../video_a.mp4', 'video_a.mp4', 'video/VIDEO_A.mp4', 'video/video_a.webp', 'large/video_a.webp', '']) assert.equal(await s.video(bad), null)
  assert.equal(server.calls.length, before, 'a name outside the shape is never asked of the server')
  const [x, y] = await Promise.all([s.video('video/video_a.mp4'), s.video('video/video_a.mp4')])
  assert.ok(x.length === 1000 && y.length === 1000)
  assert.equal(server.calls.slice(before).filter((u) => u.endsWith('/shelf/video/video_a.mp4')).length, 1, 'one request for two asks')
  assert.equal((await s.catalogue()).templates.find((t) => t.id === 'video_a').video.ready, true)
  assert.equal((await s.catalogue()).templates.find((t) => t.id === 'video_b').video.ready, false)
  const again = server.calls.length
  assert.equal((await s.video('video/video_a.mp4')).length, 1000)
  assert.equal(server.calls.length, again, 'a clip on disk is served without the server')
  const s2 = createShelf({ dir: () => dir, api: () => '', fetchFn: () => { throw new Error('offline') } })
  assert.equal((await s2.video('video/video_a.mp4')).length, 1000, 'after a restart it is still there')
  assert.equal((await s2.catalogue()).templates.find((t) => t.id === 'video_a').video.ready, true)
  // a catalogue and its pictures put on disk while the host runs (an install) are seen without a restart
  const home = join(tmp, 'install-home')
  mkdirSync(join(home, 'shelf', 'large'), { recursive: true })
  writeFileSync(join(home, 'catalogue.json'), JSON.stringify(mini([ex('video_old')])))
  writeFileSync(join(home, 'shelf', 'video_old.webp'), webp(60))
  const running = createShelf({ dir: () => home, api: () => '', fetchFn: () => { throw new Error('offline') } })
  assert.equal((await running.catalogue()).templates[0].image.ready, true)
  writeFileSync(join(home, 'shelf', 'video_new.webp'), webp(60))
  writeFileSync(join(home, 'catalogue.json'), JSON.stringify(mini([ex('video_new')])))
  const later = new Date(Date.now() + 5000)
  utimesSync(join(home, 'catalogue.json'), later, later)
  const seen = await running.catalogue()
  assert.equal(seen.templates[0].id, 'video_new')
  assert.equal(seen.templates[0].image.ready, true, 'the picture installed with the new catalogue is shown, not the placeholder art')
  ok('a catalogue installed on disk while the host runs brings its pictures in without a restart')
  ok('a clip name and length are checked, the sample prompt is kept; the load never asks for clips, Play asks once and the clip is kept; ranges are answered')
}

// 6b. audio examples: a sound name, a length and the wave are checked; the sound is asked of the server only when someone plays it, kept, and answered as audio/mpeg with ranges
{
  const mini = (templates) => ({ schema: SHELF_SCHEMA, version: 5, types: [{ id: 'audio', name: 'Audio', group: 'Media', blurb: 'b' }], templates })
  const ex = (id, extra) => Object.assign({ id, type: 'audio', name: 'N', tag: 't', line: 'l', meta: 'm', prompt: 'Read this', image: { src: id + '.webp', width: 720, height: 450, alt: 'a', large: 'large/' + id + '.webp' } }, extra)
  for (const bad of ['audio/a.mp4', 'video/a.mp3', 'audio/../a.mp3', 'a.mp3', 'audio/A.mp3', 'audio/a b.mp3', 'audio/audio/a.mp3', 'audio/.mp3', '/audio/a.mp3', 'audio/a.wav']) assert.equal(shelfVideoName(bad), '', bad)
  for (const fine of ['audio/a.mp3', 'audio/audio_business_en.mp3']) assert.equal(shelfVideoName(fine), fine)
  const wave = Array.from({ length: 96 }, (_, i) => (i * 7) % 101)
  const au = (audio) => shelfValidate(mini([ex('audio_a', { audio })])).templates[0].audio
  assert.deepEqual(J(au({ src: 'audio/audio_a.mp3', seconds: 17.68, peaks: wave, hue: 215, extra: 1 })), { src: 'audio/audio_a.mp3', seconds: 17.7, peaks: wave, hue: 215 })
  assert.equal(au({ src: 'audio/audio_a.mp3', seconds: 5, peaks: wave }).hue, undefined, 'the colour is optional')
  assert.equal(au({ src: 'audio/audio_a.mp3', seconds: 5, peaks: wave, hue: 400 }).hue, undefined, 'a hue outside 0 to 359 is dropped, the sound stays')
  for (const bad of [{ src: 'video/a.mp4', seconds: 5, peaks: wave }, { src: 'audio/a.mp3', seconds: 600, peaks: wave }, { src: 'audio/a.mp3', seconds: 5 }, { src: 'audio/a.mp3', seconds: 5, peaks: wave.slice(0, 8) },
    { src: 'audio/a.mp3', seconds: 5, peaks: wave.map((p, i) => (i === 3 ? 101 : p)) }, { src: 'audio/a.mp3', seconds: 5, peaks: wave.map((p, i) => (i === 3 ? 'x' : p)) }, 'x', null, [1]]) assert.equal(au(bad), undefined, JSON.stringify(bad).slice(0, 60))
  assert.equal(au({ src: 'audio/a.mp3', seconds: 5, peaks: Array.from({ length: 300 }, () => 50) }).peaks.length, 128, 'a wave is at most 128 slices')
  assert.equal(shelfValidate(mini([ex('audio_a', { audio: { src: '../x.mp3' } })])).templates.length, 1, 'a bad sound costs the sound, not the example')

  const mp3 = (n) => Buffer.concat([Buffer.from('ID3'), Buffer.alloc(n - 3, 5)])
  const sync = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(996, 9)])
  assert.equal(shelfVideoAnswer(mp3(1000), undefined).headers['content-type'], 'audio/mpeg')
  assert.equal(shelfVideoAnswer(sync, undefined).headers['content-type'], 'audio/mpeg', 'a file that starts on a frame, without a tag, is a sound too')
  assert.equal(shelfVideoAnswer(Buffer.concat([Buffer.from([0, 0, 0, 32]), Buffer.from('ftypisom'), Buffer.alloc(988, 7)]), undefined).headers['content-type'], 'video/mp4', 'a clip stays a clip')
  const part = shelfVideoAnswer(mp3(1000), 'bytes=100-199')
  assert.ok(part.status === 206 && part.body.length === 100 && part.headers['content-range'] === 'bytes 100-199/1000' && part.headers['content-type'] === 'audio/mpeg')

  const dir = join(tmp, 'sounds-home')
  const cat = mini([ex('audio_a', { audio: { src: 'audio/audio_a.mp3', seconds: 17.7, peaks: wave } }), ex('audio_b', { audio: { src: 'audio/audio_b.mp3', seconds: 9, peaks: wave } })])
  const server = { calls: [], sound: 'ok' }
  const reply = (status, body) => ({ status, headers: { get: (k) => (k.toLowerCase() === 'content-length' && body !== null ? String(body.length) : null) }, arrayBuffer: async () => (body === null ? new ArrayBuffer(0) : body.buffer.slice(body.byteOffset, body.byteOffset + body.length)) })
  const fetchFn = async (url) => {
    server.calls.push(String(url))
    const u = new URL(url)
    if (u.pathname === '/v1/templates/catalogue.json') return reply(200, Buffer.from(JSON.stringify(cat)))
    if (u.pathname.startsWith('/v1/templates/shelf/audio/')) {
      if (server.sound === 'html') return reply(200, Buffer.from('<html>not a sound, but long enough</html>'))
      if (server.sound === 'clip') return reply(200, Buffer.concat([Buffer.from([0, 0, 0, 32]), Buffer.from('ftypisom'), Buffer.alloc(988, 7)]))
      return reply(200, mp3(1000))
    }
    return reply(200, webp(60))
  }
  const s = createShelf({ dir: () => dir, api: () => 'https://server.example.test', fetchFn, pace: { batch: 5, everyMs: 0 } })
  assert.equal((await s.load({ force: true })).ok, true)
  assert.ok(!server.calls.some((u) => u.includes('/audio/')), 'the load asks for pictures, never for sounds')
  assert.equal((await s.catalogue()).templates.find((t) => t.id === 'audio_a').audio.ready, false)
  server.sound = 'html'
  assert.equal(await s.video('audio/audio_a.mp3'), null, 'a page is not a sound')
  server.sound = 'clip'
  assert.equal(await s.video('audio/audio_a.mp3'), null, 'a clip is not a sound')
  assert.ok(!existsSync(join(dir, 'shelf', 'audio', 'audio_a.mp3')))
  server.sound = 'ok'
  const before = server.calls.length
  for (const bad of ['audio_a.mp3', 'audio/AUDIO_A.mp3', 'audio/audio_a.wav', '../audio/audio_a.mp3']) assert.equal(await s.video(bad), null)
  assert.equal(server.calls.length, before, 'a name outside the shape is never asked of the server')
  assert.equal((await s.video('audio/audio_a.mp3')).length, 1000)
  assert.equal((await s.catalogue()).templates.find((t) => t.id === 'audio_a').audio.ready, true)
  assert.equal((await s.catalogue()).templates.find((t) => t.id === 'audio_b').audio.ready, false)
  const again = server.calls.length
  assert.equal((await s.video('audio/audio_a.mp3')).length, 1000)
  assert.equal(server.calls.length, again, 'a sound on disk is served without the server')
  const s2 = createShelf({ dir: () => dir, api: () => '', fetchFn: () => { throw new Error('offline') } })
  assert.equal((await s2.video('audio/audio_a.mp3')).length, 1000, 'after a restart it is still there')
  assert.equal((await s2.catalogue()).templates.find((t) => t.id === 'audio_a').audio.ready, true)
  // a card of text: no picture, the summary in `line`, the prompt in `prompt`; an unknown kind still costs the example
  const prompt = shelfValidate(mini([{ id: 'audio_p', type: 'audio', kind: 'prompt', name: 'N', tag: 'Podcast', line: 'The summary', meta: 'Prompt', prompt: 'The whole prompt' }])).templates[0]
  assert.deepEqual(J(prompt), { id: 'audio_p', type: 'audio', name: 'N', tag: 'Podcast', line: 'The summary', meta: 'Prompt', prompt: 'The whole prompt', kind: 'prompt' })
  assert.equal(shelfValidate(mini([ex('audio_a'), { id: 'audio_q', type: 'audio', kind: 'shout', name: 'N', tag: 't', line: 'l', meta: 'm', prompt: 'p' }])).templates.length, 1, 'an unknown kind is dropped')
  ok('a sound name, length and wave are checked; the load never asks for sounds, Play asks once and the sound is kept; it is answered as audio/mpeg, with ranges')
}

// 7. the public bucket is asked first, the server second; only https (or the loopback) is ever asked
{
  const base = JSON.parse(readFileSync(join(here, 'templates-fallback.json'), 'utf8'))
  const cat = Object.assign({}, base, { version: 9, templates: base.templates.filter((t) => t.type === 'slides').slice(0, 2).concat(base.templates.filter((t) => t.type === 'video').slice(0, 1)) })
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 32]), Buffer.from('ftypisom'), Buffer.alloc(100, 7)])
  const reply = (status, body) => ({ status, headers: { get: (k) => (k.toLowerCase() === 'content-length' && body !== null ? String(body.length) : null) }, arrayBuffer: async () => (body === null ? new ArrayBuffer(0) : body.buffer.slice(body.byteOffset, body.byteOffset + body.length)) })
  const make = (hosts, publicBase, api = 'https://server.example.test') => {
    const calls = []
    const fetchFn = async (url) => {
      calls.push(String(url))
      const u = new URL(url)
      const h = hosts[u.host]
      if (h === undefined) throw new Error('no route to ' + u.host)
      if (h === 'down') throw new Error('network')
      if (h === 404) return reply(404, null)
      if (/catalogue\.json$/.test(u.pathname)) return reply(200, Buffer.from(JSON.stringify(cat)))
      if (u.pathname.endsWith('.mp4')) return reply(200, mp4)
      return reply(200, webp(50))
    }
    return { calls, shelf: createShelf({ dir: () => null, api: () => api, publicBase, fetchFn, pace: { batch: 5, everyMs: 0 } }) }
  }
  assert.ok(/^https:\/\/[a-z0-9.-]+\/$/.test(SHELF_PUBLIC_BASE), 'the shipped address of the public bucket is https and ends with a slash')
  // the bucket has it: the server is never asked
  let t = make({ 'bucket.example.test': 'ok', 'server.example.test': 'ok' }, 'https://bucket.example.test/')
  assert.equal((await t.shelf.load({ force: true })).ok, true)
  assert.equal(t.calls[0], 'https://bucket.example.test/catalogue.json')
  assert.ok(t.calls.every((u) => u.startsWith('https://bucket.example.test/')), 'every file came from the bucket')
  assert.ok(t.calls.some((u) => u === 'https://bucket.example.test/shelf/' + cat.templates[0].id + '.webp'))
  assert.equal((await t.shelf.video('video/' + cat.templates[2].id + '.mp4')).length, mp4.length)
  assert.equal(t.calls[t.calls.length - 1], 'https://bucket.example.test/shelf/video/' + cat.templates[2].id + '.mp4')
  // a path in the address is kept, with or without a closing slash
  t = make({ 'cdn.example.test': 'ok' }, 'https://cdn.example.test/templates', '')
  assert.equal((await t.shelf.load({ force: true })).ok, true)
  assert.equal(t.calls[0], 'https://cdn.example.test/templates/catalogue.json')
  // nothing published there (404) or the bucket is down: the server answers
  for (const state of [404, 'down']) {
    t = make({ 'bucket.example.test': state, 'server.example.test': 'ok' }, 'https://bucket.example.test/')
    assert.equal((await t.shelf.load({ force: true })).ok, true, String(state))
    assert.deepEqual(t.calls.slice(0, 2), ['https://bucket.example.test/catalogue.json', 'https://server.example.test/v1/templates/catalogue.json'])
  }
  // nowhere has it: « not published » (a 404 somewhere) rather than « network »
  t = make({ 'bucket.example.test': 404, 'server.example.test': 'down' }, 'https://bucket.example.test/')
  assert.deepEqual(J(await t.shelf.load({ force: true })), { ok: false, error: 'not_published' })
  t = make({ 'bucket.example.test': 'down', 'server.example.test': 'down' }, 'https://bucket.example.test/')
  assert.deepEqual(J(await t.shelf.load({ force: true })), { ok: false, error: 'network' })
  // only https (or the loopback) is asked: a plain http address, a file, a word are ignored
  for (const bad of ['http://bucket.example.test/', 'ftp://bucket.example.test/', 'file:///etc/', 'not a url']) {
    t = make({ 'bucket.example.test': 'ok' }, bad, '')
    assert.deepEqual(J(await t.shelf.load({ force: true })), { ok: false, error: 'no_server' }, bad)
    assert.equal(t.calls.length, 0, bad)
  }
  t = make({ '127.0.0.1:9': 'ok' }, 'http://127.0.0.1:9/', '')
  assert.equal((await t.shelf.load({ force: true })).ok, true, 'the loopback is allowed (a local mirror, tests)')
  // the host glue gives it the shipped address, and a variable can replace it
  const idx = readFileSync(join(here, 'index.js'), 'utf8')
  assert.ok(idx.includes('publicBase: typeof process.env.KYBERNOS_TEMPLATES_BASE') && idx.includes('SHELF_PUBLIC_BASE'))
  ok('the public bucket is asked first (a path in its address is kept), the server second; a 404 or a silent bucket falls through; only https or the loopback is asked')
}

// 8. `play`: where an example can be tried. https only, bounded, no user name; a bad address costs the field, never the example
{
  const base = JSON.parse(readFileSync(join(here, 'templates-fallback.json'), 'utf8'))
  const one = (play) => shelfValidate(Object.assign({}, base, { templates: [Object.assign({}, base.templates[0], { play })] })).templates
  const good = 'https://games.example.test/games/ember-isle?level=2#start'
  assert.equal(one(good)[0].play, good, 'an https address is kept as it is')
  assert.equal(shelfPlayUrl('https://games.example.test'), 'https://games.example.test/')
  const bad = [undefined, null, 7, ['https://a.test/'], '', 'http://games.example.test/g', 'javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', '//games.example.test/g', 'https:games.example.test', 'HTTPS://games.example.test/',
    'https://', 'https://user:pw@games.example.test/', 'https://user@games.example.test/', ' https://games.example.test/', 'https://games.example.test/a b', 'https://games.example.test/\n', 'https://games.example.test\\@evil.test/',
    'https://games.example.test/' + 'a'.repeat(300), 'https://games.example.test/' + '\u00e9'.repeat(120)]
  for (const v of bad) {
    const list = one(v)
    assert.equal(list.length, 1, 'the example stays: ' + JSON.stringify(v))
    assert.equal(list[0].play, undefined, 'no address: ' + JSON.stringify(v))
  }
  // the plan of the game lot: every cell has an address the host keeps, and a still
  const plan = JSON.parse(readFileSync(join(here, '..', '..', 'docs', 'dev', 'templates-lots', 'game-1.json'), 'utf8'))
  assert.equal(plan.type, 'game')
  assert.ok(plan.cells.length > 0 && plan.cells.every((c) => typeof c.still === 'string' && shelfPlayUrl(c.play) === c.play && c.request.length <= 700))
  ok('an example\'s play address is https only and bounded; a bad one is left out and the example stays; the game plan\'s addresses pass')
}

console.log('\n' + pass + ' groups passed')
