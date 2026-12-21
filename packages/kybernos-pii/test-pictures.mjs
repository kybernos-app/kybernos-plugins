// The pictures a person attaches: what is covered, where, and that nothing leaves as it is when the boxes cannot be painted. Fakes only, no reader.
import { boxesOf, createPictures, wordsIn } from './pictures.mjs'
import { createVault } from './mask.mjs'
import { ORIGINAL, createProtection } from './protect.mjs'

let bad = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : ' — ' + JSON.stringify(detail))); if (!cond) bad++ }
/** A line whose words are side by side, each letter 0.01 wide. */
const line = (text, y, more = {}) => ({ text, box: [0.1, y, text.length * 0.01, 0.05], words: [...text.matchAll(/\S+/g)].map((m) => ({ start: m.index, end: m.index + m[0].length, box: [0.1 + m.index * 0.01, y, m[0].length * 0.01, 0.05] })), ...more })
const sheet = { width: 1000, height: 1000, unreadable: false, lines: [line('Client : Ana Ruiz', 0.1), line('06 12 34 56 78', 0.2), line('A quote for the kitchen', 0.3)], zones: [] }

console.log('where the boxes fall')
{
  const v = createVault()
  v.add('person', 'Ana Ruiz'); v.add('phone', '06 12 34 56 78')
  const b = boxesOf(sheet, v)
  ok('on the words of the value, not on the line; from the top', b.length === 2 && b[0].value === 'Ana Ruiz' && Math.abs(b[0].box[0] - 0.184) < 0.001 && b[0].box[2] < 0.1 && b[1].kind === 'phone' && b.every((x) => x.sure), b)
  ok('with a little air, and never outside the picture', b[0].box[1] < 0.1 && boxesOf({ ...sheet, lines: [line('Ana Ruiz', 0.98)].map((l) => ({ ...l, words: l.words.map((w) => ({ ...w, box: [0.95, 0.98, 0.2, 0.05] })) })) }, v).every((x) => x.box[0] + x.box[2] <= 1 && x.box[1] + x.box[3] <= 1))
  ok('a word with no place: its whole line', boxesOf({ ...sheet, lines: [{ ...sheet.lines[0], words: sheet.lines[0].words.map((w) => ({ ...w, box: null })) }] }, v)[0].box[2] > 0.17)
  const doubt = boxesOf({ ...sheet, lines: [line('Anna Rv1z', 0.1, { doubt: true }), sheet.lines[2]], zones: [[0.2, 0.7, 0.3, 0.1]] }, v)
  ok('a doubtful line and a zone nobody read: covered, and not called sure', doubt.length === 2 && doubt.every((x) => x.kind === 'unsure' && x.sure === false) && doubt[0].value === 'Anna Rv1z' && doubt[1].value === '')
  ok('a doubtful line is not searched', !wordsIn({ lines: [line('x y', 0, { doubt: true }), line('z', 0)] }).includes('x'))
  ok('the same picture gives the same boxes, with the same keys', JSON.stringify(boxesOf(sheet, v)) === JSON.stringify(b) && new Set(b.map((x) => x.key)).size === 2)
}

console.log('a call with a picture')
const ref = (id, name) => ({ attachmentId: id, mediaType: 'image/jpeg', bytes: 3, width: 1000, height: 1000, ...(name ? { name } : {}) })
const find = async (text) => [...text.matchAll(/Ana Ruiz/g)].map((m) => ({ kind: 'person', start: m.index, end: m.index + 8 }))
const world = ({ read = async () => ({ ok: true, result: sheet }), cover = async () => ({ ok: true, result: { data: new Uint8Array([9]), mediaType: 'image/jpeg' } }), ...more } = {}) => {
  const ran = []; const sent = []; const logs = []; const painted = []
  const store = { readImage: async (r) => ({ ref: r, data: new Uint8Array([1, 2, 3]) }), saveImage: async ({ data, mediaType }) => ({ attachmentId: 'copy-' + data.join(), mediaType, bytes: data.length, width: 1000, height: 1000 }) }
  const run = async (c, input, o) => { ran.push(c); if (c === 'ocr') return read(input, o); painted.push(input.boxes); return cover(input, o) }
  const pictures = createPictures({ run, store: () => store, log: (l) => logs.push(l) })
  const p = createProtection({ isLocal: async (o) => o.provider === 'ollama', names: { find }, pictures, log: (l) => logs.push(l), ...more })
  const stream = (o) => p.onStream(o, () => (async function * () { sent.push(o); yield { type: 'finish', reason: { kind: 'stop' } } })(), stream)
  const say = async (o) => { for await (const c of stream(o)) void c; return sent.at(-1) }
  return { p, pictures, say, sent, ran, logs, painted }
}
const image = (r) => ({ type: 'image', attachment: r })
const mine = (id, ...content) => ({ id, role: 'user', content })
const call = (messages, more = {}) => Object.freeze({ provider: 'cloud', model: 'm', sessionId: 's', tools: [], messages: Object.freeze(messages), ...more })
for (const box of [[], null, [0, 0, 0, 0.1], [1.1, 0, 0.1, 0.1], [0, 0, null, 0.2]]) {
  const w = world({ read: async () => ({ ok: true, result: { ...sheet, lines: [line('Example', 0.1, { doubt: true, box })] } }) })
  const preview = await w.p.preview('s', ref('a'))
  ok('invalid OCR geometry is already withheld in the preview', preview.state === 'withheld' && preview.boxes.length === 0)
  const left = await w.say(call([mine('m1', image(ref('a')))]))
  ok('invalid OCR geometry withholds the picture without painting', left.messages[0].content[0].type === 'text' && w.painted.length === 0 && w.p.hidden('s').messages.m1.pictures[0].state === 'withheld')
}
{
  const w = world()
  const c = call([mine('m1', image(ref('a', 'CV Ana Ruiz.png')), { type: 'text', text: 'Prepare the quote' })])
  const left = await w.say(c)
  const b = left.messages[0].content[0]
  ok('the covered copy leaves instead of the picture', b.type === 'image' && b.attachment.attachmentId === 'copy-9' && left[ORIGINAL] === c && !JSON.stringify(left).includes('"a"'), b)
  ok('the name of its file too', b.attachment.name === 'CV [PERSON_1].png')
  ok('the model is told what black boxes are, and nothing of tags it did not get', left.system.includes('black boxes') && !left.system.includes('[PERSON_1], '), left.system)
  ok('the words around stay', left.messages[0].content[1].text === 'Prepare the quote')
  const h = w.p.hidden('s').messages.m1
  ok('the message knows what is under its boxes, and where they are', h.items.map((x) => x.value).join() === 'Ana Ruiz,06 12 34 56 78' && h.items.every((x) => typeof x.box === 'string') && h.pictures.length === 1 && h.pictures[0].state === 'read' && h.pictures[0].boxes.length === 2, h)
  ok('the places hold no value', !/Ruiz|06 12/.test(JSON.stringify(h.pictures)))
  await w.say(call(c.messages.concat([{ role: 'assistant', content: [] }, mine('m2', { type: 'text', text: 'Thanks' })])))
  ok('the next message: read once, painted once, the same copy', w.ran.join() === 'ocr,picture.cover' && w.sent[1].messages[0].content[0].attachment.attachmentId === 'copy-9')
  ok('nothing private is logged', !/Ruiz|06 12/.test(w.logs.join()))
  const before = w.ran.length
  await w.say(call([mine('l', image(ref('b')))], { provider: 'ollama', sessionId: 'l' }))
  ok('a model of this computer gets the picture itself, unread', w.ran.length === before && w.sent.at(-1).messages[0].content[0].attachment.attachmentId === 'b')
  await w.say(call([{ id: 't', role: 'tool', toolCallId: 'x', content: [image(ref('shot'))] }, { ...mine('j', image(ref('shot'))), source: { kind: 'background-task' } }], { sessionId: 't' }))
  ok('a picture a tool brought back is left alone', w.ran.length === before && w.sent.at(-1).messages[0].content[0].attachment.attachmentId === 'shot')
}
{
  const w = world()
  const shown = await w.p.preview('s', ref('a'))
  ok('before sending: the boxes, with no value', shown.state === 'read' && shown.boxes.length === 2 && shown.boxes.every((x) => x.open === false) && !/Ruiz|06 12/.test(JSON.stringify(shown)), shown)
  w.pictures.choose('s', 'a', [shown.boxes[0].key])
  await w.say(call([mine('m1', image(ref('a')))]))
  ok('a box taken off is not painted, and not counted', w.painted[0].length === 1 && w.p.hidden('s').messages.m1.items.map((x) => x.kind).join() === 'phone')
  await w.say(call([mine('m1', image(ref('a')))], { sessionId: 'other' }))
  ok('in another chat it is still there', w.painted[1].length === 2)
  w.pictures.choose('s', 'a', shown.boxes.map((x) => x.key))
  await w.say(call([mine('m9', image(ref('a')))]))
  ok('all of them taken off: the picture itself', w.sent.at(-1).messages[0].content[0].attachment.attachmentId === 'a')
}
{
  const w = world({ cover: async () => ({ ok: false, error: 'PICTURE' }) })
  const left = await w.say(call([mine('m1', image(ref('a')))]))
  ok('boxes that cannot be painted: the picture does not leave', left.messages[0].content[0].type === 'text' && /not sent/.test(left.messages[0].content[0].text) && w.p.hidden('s').messages.m1.pictures[0].state === 'withheld')
}
{
  let up = false
  const w = world({ read: async () => (up ? { ok: true, result: sheet } : { ok: false, error: 'PICTURE' }) })
  const left = await w.say(call([mine('m1', image(ref('a')))]))
  ok('a reading that fails: it leaves as it is, and that is said', left.messages[0].content[0].attachment.attachmentId === 'a' && w.p.hidden('s').messages.m1.pictures[0].state === 'unread')
  up = true
  ok('and it is tried again', (await w.p.preview('s', ref('a'))).state === 'read')
  const blank = world({ read: async () => ({ ok: true, result: { ...sheet, lines: [], unreadable: true } }) })
  ok('a page with nothing readable: « unread »', (await blank.p.preview('s', ref('a'))).state === 'unread')
  const none = world({ read: async () => ({ ok: false, error: 'none' }) })
  ok('no reader on this computer: « none »', (await none.p.preview('s', ref('a'))).state === 'none')
  const gone = createProtection({ isLocal: async () => false, names: { find }, pictures: createPictures({ run: async () => ({ ok: true, result: sheet }), store: () => undefined }) })
  const out = []
  for await (const c of gone.onStream(call([mine('m1', image(ref('a')), { type: 'text', text: 'Ana Ruiz' })]), () => (async function * () {})(), (o) => (async function * () { out.push(o) })())) void c
  ok('a DSH with no attachment service still masks the words', out[0].messages[0].content[1].text === '[PERSON_1]')
}
console.log(bad === 0 ? 'all green' : bad + ' failed'); process.exit(bad === 0 ? 0 : 1)
