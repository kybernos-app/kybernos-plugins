// The pure part of the live view in the Browser tab: where the picture sits, which addresses it takes, what a key press sends, the line of acts, and the words when it cannot show.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../../sources/kybernos-plugin-client/25d-live-browser.js', import.meta.url), 'utf8')
const block = src.slice(src.indexOf('// <live-browser:begin>'), src.indexOf('// <live-browser:end>'))
const { fit, address, key, queue, why } = new Function(block + '\nreturn { fit: kbLvFit, address: kbLvAddress, key: kbLvKey, queue: kbLvQueue, why: kbLvWhy }')()

assert.deepEqual(fit({ width: 600, height: 800 }, { width: 600, height: 800 }), { left: 0, top: 0, width: 600, height: 800 })
assert.deepEqual(fit({ width: 600, height: 300 }, { width: 600, height: 600 }), { left: 150, top: 0, width: 300, height: 300 }, 'whole, centred across')
assert.deepEqual(fit({ width: 600, height: 300 }, { width: 0, height: 0 }), { left: 0, top: 0, width: 600, height: 300 }, 'no picture yet')

assert.equal(address('kybernos.app'), 'https://kybernos.app/')
assert.equal(address(' http://shop.example/a?b=1 '), 'http://shop.example/a?b=1')
for (const local of ['localhost:3000', 'http://127.0.0.1:8181/', '192.168.1.20', '10.0.0.4:80', '172.20.1.1', 'http://[::1]/', 'nas.local', 'nas', 'file:///etc/hosts', 'javascript:alert(1)', 'weather in Tunis', '']) assert.equal(address(local), null, local)

const press = (k, more = {}) => ({ key: k, code: '', keyCode: 0, ...more })
assert.equal(key(press('a')).act.text, 'a')
assert.equal(key(press('A', { shiftKey: true })).act.mods, 8)
assert.equal(key(press('Enter')).act.text, '\r')
assert.equal(key(press('@', { ctrlKey: true, altKey: true, getModifierState: (m) => m === 'AltGraph' })).act.text, '@', 'AltGr writes a character')
assert.equal(key(press('c', { metaKey: true }), true).copy, true)
assert.equal(key(press('c', { ctrlKey: true }), false).copy, true)
assert.deepEqual([key(press('x', { metaKey: true }), true).cut, key(press('x', { metaKey: true }), true).act.command], [true, 'cut'])
assert.equal(key(press('z', { metaKey: true, shiftKey: true }), true).act.command, 'redo')
assert.equal(key(press('Backspace', { altKey: true }), true).act.command, 'deleteWordBackward')
for (const left of [press('v', { metaKey: true }), press('k', { metaKey: true }), press('Dead'), press('Shift'), press('F5'), press('e', { isComposing: true })]) assert.equal(key(left, true), null, left.key)

const move = (x) => ({ do: 'mouse', type: 'move', x, y: 0 })
const wheel = (dy) => ({ do: 'mouse', type: 'wheel', dx: 0, dy })
assert.deepEqual(queue([move(1)], move(2)), [move(2)])
assert.deepEqual(queue([wheel(10)], wheel(5)), [wheel(15)])
assert.equal(queue([move(1)], { do: 'mouse', type: 'down', x: 1, y: 0 }).length, 2, 'a press is never dropped')

const en = (e) => e
assert.match(why('absent', en), /Vault/)
assert.match(why('no_chrome', en), /Chrome/)
assert.match(why('anything', en), /Try again/)
console.log('live view: picture, addresses, keys, line of acts, words: ok')
