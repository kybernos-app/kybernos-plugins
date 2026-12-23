import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { demoStock } from '../packages/kybernos-plugin/launcher/demos.js'

function frame (connect) {
  const replies = []
  const port = { postMessage: reply => replies.push(structuredClone(reply)) }
  connect(port)
  return (seq, op, lines, ok, stock, sale) => {
    port.onmessage({ data: structuredClone({ seq, op, lines, sale }) })
    assert.deepEqual(replies.splice(0), [{ seq, ok, stock }], `${op} #${seq}`)
  }
}

const towel = 'FC-TWL-02', mug = 'FC-MUG-02'
const one = [{ ref: towel, q: 1 }]
const seed = [...one, { ref: mug, q: 2 }]
const full = { [towel]: 1, [mug]: 2 }
const sold = { ...full, [towel]: 0 }

test('invalid initialization cannot seed or trade on another frame’s stock', () => {
  const connect = demoStock(), broken = frame(connect)
  broken(1, 'init', [...one, ...one], false, {})
  frame(connect)(1, 'init', seed, true, full)
  broken(2, 'sell', one, false, full)
  frame(connect)(1, 'init', one, false, full)
})

test('competing baskets, foreign void, single reversal and resale', () => {
  const connect = demoStock()
  const shop = frame(connect), pos = frame(connect)
  shop(1, 'init', seed, true, full)
  pos(1, 'init', seed, true, full)
  shop(2, 'sell', one, true, sold)
  pos(2, 'sell', one, false, sold)
  pos(3, 'void', [], false, sold, 2)
  shop(3, 'void', [], true, full, 2)
  shop(4, 'void', [], false, full, 2)
  pos(4, 'sell', one, true, sold)
})

test('reject the entire basket on missing, insufficient or invalid lines', () => {
  const send = frame(demoStock())
  send(1, 'init', seed, true, full)
  let seq = 1
  for (const lines of [[], [...one, ...one], [...one, { ref: 'FC-XXX-01', q: 1 }],
    ...[3, 0, -1, 0.5, '1', null, NaN, Infinity, 10001].map(q => [...one, { ref: mug, q }])]) {
    send(++seq, 'sell', lines, false, full)
  }
  send(++seq, 'sell', seed, true, { [mug]: 0, [towel]: 0 })
})

test('replay cannot consume another available unit or reset stock across frames', () => {
  const connect = demoStock(), send = frame(connect)
  const line = [{ ref: mug, q: 1 }], remaining = { ...full, [mug]: 1 }
  send(1, 'init', seed, true, full)
  send(2, 'sell', line, true, remaining)
  send(2, 'sell', line, false, remaining)
  frame(demoStock())(1, 'init', seed, true, full)
  frame(connect)(1, 'init', seed, true, remaining)
  send(3, 'void', [], true, full, 2)
})

test('shop and POS seed the same unique SKUs and quantities', () => {
  const connect = demoStock()
  let expected
  for (const page of ['shop', 'pos']) {
    const url = new URL(`../packages/kybernos-plugin/launcher/demo/${page}.html`, import.meta.url)
    const html = readFileSync(url, 'utf8')
    const rows = JSON.parse(html.match(/(?:\bP\s*=|\bitems:)\s*(\[\s*\{"id"[\s\S]*?\])/)[1])
    const lines = rows.map(({ ref, q }) => ({ ref, q }))
    const stock = Object.fromEntries(lines.map(({ ref, q }) => [ref, q]))
    assert.equal(Object.keys(stock).length, rows.length)
    assert.equal(stock[towel], 3)
    expected ??= stock
    assert.deepEqual(stock, expected)
    frame(connect)(1, 'init', lines, true, expected)
  }
})
