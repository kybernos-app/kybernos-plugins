import assert from "node:assert/strict"
import test from "node:test"
import { overlays } from "./overlays.js"

const point = (minute, v) => ({ t: Date.UTC(2026, 11, 16) + minute * 60_000, v })
const history = Array.from({ length: 52 }, (_, i) => point(i, i + 1))

test("SMA50 starts at the 50th close and drops the oldest close each step", () => {
  const { ma } = overlays(history, history.length)
  assert.deepEqual(ma, [...Array(49).fill(null), 25.5, 26.5, 27.5])
})

test("a short visible window keeps earlier closes for SMA50", () => {
  assert.deepEqual(overlays(history, 2).ma, [26.5, 27.5])
})

test("trend fits only visible closes by elapsed time, not sample index", () => {
  // At minutes 0, 1, 4 the residuals 3, -4, 1 are orthogonal to both 1 and time.
  const points = [point(-1, 1000), point(0, 13), point(1, 8), point(4, 19)]
  const { trend } = overlays(points, 3)
  assert.equal(trend.length, 3)
  for (const [i, expected] of [10, 12, 18].entries()) {
    assert.ok(Math.abs(trend[i] - expected) < 1e-8, `trend[${i}] = ${trend[i]}, expected ${expected}`)
  }
})

test("one visible close has no trend even with enough history for SMA50", () => {
  assert.deepEqual(overlays(history, 1), { ma: [27.5], trend: [null] })
})
