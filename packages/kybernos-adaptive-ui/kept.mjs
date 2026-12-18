// What the person pinned in « Mes widgets » and the presentations they raised the thumb for, on this computer: the same in every browser that opens it.
// A browser tells what it changed and gets everything back (src/sync.js). Nothing here leaves the computer.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { door } from './door.mjs'
import { dshHome } from './session-guard.mjs'
import { LIMIT, checkKey, checkPin } from './src/pins.js'
import { BUCKETS, viewId } from './src/trade.js'

export const KEPT_ROUTE = '/kybernos-adaptive-ui/kept'
const BODY_LIMIT = 2 * 1024 * 1024 // 24 pins of 64 000 bytes
const LOOKS = 200
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const pinOf = (p) => { try { if (Object.keys(p).length !== 5) return null; checkPin(p); return p } catch (e) { return null } }
const keyOf = (k) => { try { checkKey(k); return true } catch (e) { return false } }
const looksOf = (v, also = []) => Object.entries(isObj(v) ? v : {}).filter(([id, show]) => viewId.test(id) && (BUCKETS.includes(show) || also.includes(show)))

export function openKept ({ file = () => join(dshHome(), 'kybernos', 'adaptive-ui', 'kept.json'), now = Date.now } = {}) {
  const read = () => {
    let text
    try { text = readFileSync(file(), 'utf8') } catch (e) { if (e.code === 'ENOENT') return { pins: [], looks: {} }; throw e }
    try {
      const saved = JSON.parse(text)
      if (saved?.v === 1 && Array.isArray(saved.pins)) return { pins: saved.pins.map(pinOf).filter(Boolean), looks: Object.fromEntries(looksOf(saved.looks)) }
    } catch (e) { /* put aside below */ }
    renameSync(file(), file() + '.damaged-' + now()) // never written over: the person can get it back
    return { pins: [], looks: {} }
  }
  const write = (state) => {
    const path = file()
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    writeFileSync(path + '.tmp', JSON.stringify({ v: 1, ...state }) + '\n', { mode: 0o600 })
    renameSync(path + '.tmp', path)
  }
  return {
    /** `{ pins, gone, looks }` changed in one browser → what there is now. `left`: the keys of the pins there was no room for. */
    sync ({ pins = [], gone = [], looks = {} }) {
      const before = read()
      const all = new Map(before.pins.map((p) => [p.key, p]))
      const left = []
      for (const key of Array.isArray(gone) ? gone.filter(keyOf) : []) all.delete(key)
      for (const p of (Array.isArray(pins) ? pins : []).map(pinOf).filter(Boolean)) {
        if ((all.get(p.key)?.at ?? -1) > p.at) continue // a later copy from another browser stays
        if (!all.has(p.key) && all.size >= LIMIT) left.push(p.key)
        else all.set(p.key, p)
      }
      const shows = { ...before.looks }
      for (const [id, show] of looksOf(looks, [null])) { if (show === null) delete shows[id]; else if (id in shows || Object.keys(shows).length < LOOKS) shows[id] = show }
      const state = { pins: [...all.values()].sort((a, b) => b.at - a.at), looks: shows }
      if (JSON.stringify(state) !== JSON.stringify(before)) write(state)
      return { ok: true, ...state, left }
    }
  }
}

export const keptHandler = ({ kept = openKept(), guard } = {}) => door({ sync: (body) => kept.sync(body) }, { limit: BODY_LIMIT, ...(guard ? { guard } : {}) })
