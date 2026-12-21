// Goal signals: turn one observed sample into a bounded, local, model-free signal.
//
// A goal (a mission the owner gave a Kaby) can follow a source over time: a raw text
// excerpt, or a number read from a market quote. This module compares the sample with the
// small JSON state returned by the previous call and reports whether something happened.
// It is pure, synchronous, needs no third-party dependency (only node:crypto's sha256),
// never stores the sample text (only its digest for `change`) and gives no financial
// advice: a signal is a fact to look at.
//
//   evaluateGoalSample({ rule, threshold, path, text, previous })
//     rule      'change' | 'variation' | 'trend'
//     threshold 'variation': a positive finite percent (2 = ±2 %); alert = |deltaPct| >= threshold.
//               'trend': 0, null or absent means NO threshold (kind 'trend' reports the
//               direction when deltaPct ≠ 0, else 'stable'; alert is always false);
//               otherwise a positive finite percent, alert = |deltaPct| >= threshold.
//     path      dotted path in a JSON answer, e.g. 'rates.USD' or 'result.XXBTZUSD.c.0'.
//               Absent / empty: JSON `price`, or a raw plain number. An explicit path
//               requires a JSON sample carrying that path (a plain number is refused).
//     text      the sampled raw text (or a finite number the caller already read)
//     previous  the `state` of the previous call, or null
//   -> { ok: true, signal: { kind, value?, deltaPct?, alert, count? }, state }
//   -> { ok: false, error }   (nothing is stored, the goal keeps its previous state)
//
// deltaPct is the raw percent change (no decimal rounding: a very small move keeps its
// sign and magnitude; 0.996 % is not 1 %). Threshold comparisons use that unrounded value
// with a tiny relative tolerance for floating-point equality. A percent change that would
// overflow the double range is refused ({ ok: false, error: 'delta overflow' }): no clamped,
// NaN or Infinity delta is ever returned or kept in the state.

import { createHash } from 'node:crypto'

export const TREND_WINDOW = 5
const TREND_WINDOW_MAX = 20
/** Relative tolerance used only to treat a floating-point near-equality as crossing. */
const CROSS_TOLERANCE = 1e-12

/** Plain decimal / scientific number, nothing around it. */
const PLAIN_NUMBER = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const finiteNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const positiveNumber = (value) => finiteNumber(value) && value > 0

/** sha256 hex of the raw text as given: 64 characters, never the text itself. */
const digest = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

/**
 * Percent change of `value` against `start` (both positive finite); 0 when equal.
 * Returns null when the percent would overflow the double range (1e-300 → 1e300): an
 * invalid delta is an error, never a clamped or infinite number. No intermediate rounding.
 */
function percentChange(value, start) {
  if (value === start) return 0
  const change = value - start // finite: both operands are finite positive doubles
  const pct = (change / start) * 100 // may overflow to ±Infinity for extreme ratios
  if (!Number.isFinite(pct)) return null
  return pct === 0 ? 0 : pct
}

/** Unrounded |percent| reaches the threshold, with a tiny relative tolerance for equality. */
const reaches = (absPercent, threshold) => absPercent + threshold * CROSS_TOLERANCE >= threshold

/** A single strict positive finite number: raw text or a numeric JSON leaf. Null otherwise. */
function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!PLAIN_NUMBER.test(trimmed)) return null
  const number = Number(trimmed)
  return Number.isFinite(number) ? number : null
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor'])

/** Read `path` from a parsed JSON value, own properties only, array indexes by digit segment. */
function readPath(root, path) {
  const segments = path.split('.')
  let current = root
  for (const segment of segments) {
    if (segment === '' || FORBIDDEN_KEYS.has(segment)) return { found: false }
    if (Array.isArray(current)) {
      if (!/^\d+$/.test(segment)) return { found: false }
      const index = Number(segment)
      if (!Number.isSafeInteger(index) || index >= current.length) return { found: false }
      current = current[index]
      continue
    }
    if (current === null || typeof current !== 'object') return { found: false }
    if (!Object.prototype.hasOwnProperty.call(current, segment)) return { found: false }
    current = current[segment]
  }
  return { found: true, value: current }
}

/**
 * Read the positive finite number of a sample.
 * With an explicit `path` the text must be JSON carrying that path; without one a raw plain
 * number wins, else the text is parsed as JSON and its `price` read.
 * @returns {{ ok: true, value: number } | { ok: false, error: string }}
 */
export function extractNumber(text, path) {
  if (path !== undefined && path !== null && typeof path !== 'string') return { ok: false, error: 'invalid path' }
  const explicitPath = typeof path === 'string' && path.trim() !== ''
  const raw = typeof text === 'number' ? text : typeof text === 'string' ? text.trim() : ''
  if (raw === '') return { ok: false, error: 'empty text' }

  let value = null
  if (!explicitPath) {
    if (typeof text === 'number') value = text
    else if (PLAIN_NUMBER.test(raw)) value = Number(raw)
  }

  if (value === null) {
    let document
    try { document = JSON.parse(raw) } catch { return { ok: false, error: explicitPath ? 'path requires JSON' : 'not a number or JSON' } }
    const resolved = readPath(document, explicitPath ? path.trim() : 'price')
    if (!resolved.found) return { ok: false, error: 'path not found' }
    if (typeof resolved.value === 'number') value = resolved.value
    else if (typeof resolved.value === 'string') value = parseNumber(resolved.value)
    if (value === null) return { ok: false, error: 'not a number' }
  }

  if (!Number.isFinite(value)) return { ok: false, error: 'not finite' }
  if (value <= 0) return { ok: false, error: 'non-positive number' }
  return { ok: true, value }
}

/** Previous state as a plain object, or null (first sample / anything unusable is a baseline). */
const previousState = (previous) => (isObject(previous) ? previous : null)

function evaluateChange({ text, previous }) {
  if (typeof text === 'number' && Number.isFinite(text)) text = String(text)
  if (typeof text !== 'string') return { ok: false, error: 'empty text' }
  if (text.trim() === '') return { ok: false, error: 'empty text' }
  const hash = digest(text)
  const prev = previousState(previous)
  if (prev === null || typeof prev.hash !== 'string' || prev.hash === '') {
    return { ok: true, signal: { kind: 'baseline', alert: false }, state: { hash } }
  }
  if (prev.hash === hash) {
    return { ok: true, signal: { kind: 'stable', alert: false }, state: { hash } }
  }
  return { ok: true, signal: { kind: 'change', alert: true }, state: { hash } }
}

function evaluateVariation({ threshold, text, path, previous }) {
  if (!positiveNumber(threshold)) return { ok: false, error: 'invalid threshold' }
  const read = extractNumber(text, path)
  if (!read.ok) return read
  const value = read.value
  const prev = previousState(previous)
  if (prev === null || !positiveNumber(prev.last)) {
    return { ok: true, signal: { kind: 'baseline', value, alert: false }, state: { last: value } }
  }
  const deltaPct = percentChange(value, prev.last)
  if (deltaPct === null) return { ok: false, error: 'delta overflow' }
  const alert = reaches(Math.abs(deltaPct), threshold)
  return {
    ok: true,
    signal: { kind: alert ? 'variation' : 'stable', value, deltaPct, alert },
    state: { last: value },
  }
}

function evaluateTrend({ threshold, text, path, previous, window }) {
  // Threshold: 0, null or absent means NO threshold (direction reported, no threshold alert);
  // otherwise it must be a positive finite percent.
  let limit = null
  if (threshold !== undefined && threshold !== null && threshold !== 0) {
    if (!positiveNumber(threshold)) return { ok: false, error: 'invalid threshold' }
    limit = threshold
  }
  const read = extractNumber(text, path)
  if (!read.ok) return read
  const value = read.value

  const size = window === undefined || window === null ? TREND_WINDOW
    : typeof window === 'number' && Number.isSafeInteger(window) && window >= 2 && window <= TREND_WINDOW_MAX ? window
      : null
  if (size === null) return { ok: false, error: 'invalid window' }

  const prev = previousState(previous)
  const earlier = prev !== null && Array.isArray(prev.window)
    ? prev.window.filter(positiveNumber).slice(-(size - 1))
    : []
  const series = [...earlier, value].slice(-size)
  const state = { last: value, window: series }

  if (series.length < 2) {
    return { ok: true, signal: { kind: 'baseline', value, alert: false, count: series.length }, state }
  }
  const deltaPct = percentChange(value, series[0])
  if (deltaPct === null) return { ok: false, error: 'delta overflow' }
  // No threshold: report the direction (kind 'trend') without raising a threshold alert.
  const alert = limit === null ? false : reaches(Math.abs(deltaPct), limit)
  const kind = limit === null ? (deltaPct === 0 ? 'stable' : 'trend') : alert ? 'trend' : 'stable'
  return {
    ok: true,
    signal: { kind, value, deltaPct, alert, count: series.length },
    state,
  }
}

/**
 * Evaluate one sample for a goal rule. Pure and synchronous; never throws on bad input.
 * @param {{rule?: string, threshold?: number, path?: string, text?: string|number, previous?: object|null, window?: number}} input
 * @returns {{ ok: true, signal: object, state: object } | { ok: false, error: string }}
 */
export function evaluateGoalSample(input) {
  try {
    if (!isObject(input)) return { ok: false, error: 'invalid input' }
    const { rule, threshold, path, text, previous, window } = input
    if (rule === 'change') return evaluateChange({ text, previous })
    if (rule === 'variation') return evaluateVariation({ threshold, text, path, previous })
    if (rule === 'trend') return evaluateTrend({ threshold, text, path, previous, window })
    return { ok: false, error: 'unknown rule' }
  } catch {
    return { ok: false, error: 'evaluation failed' }
  }
}
