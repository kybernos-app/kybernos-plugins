// The memory's notes that steer AI Routing (Auto Mode lot 4, 2026-12-18), read from the agent teams' lessons
// (`<DSH home>/kybers/<kyber>/memory/lessons.jsonl`, written by kybernos-memory and by the agent's own CLI). Read-only here.
//
//   · a lesson tagged #privacy carries `privacyRule`, frozen by kybernos-memory from its text when the tag was put. A rule missing, or
//     frozen from an older text (its `of` is not this text's fingerprint), counts as the STRICTEST rule until kybernos-memory reads it
//     again: a note's words never make the routing looser by being unread.
//   · a lesson tagged #routing carries `routingRecipe` the same way; missing or older, it is simply not used.
// The recipes' use counts are kept in `<DSH home>/kybernos/routing-recipes.json` ({ <lesson id>: n }): a new text is a new lesson id,
// so a new count.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const norm = (t) => String(t === undefined || t === null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’‘]/g, "'").toLowerCase()
/** kybernos-memory's fingerprint of a text (routing-notes.mjs `empreinte`), the same on both sides. */
export const empreinte = (text) => createHash('sha1').update(norm(text).replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 12)
/** kybernos-memory's id of a lesson (lessons-store.mjs `lessonId`). */
export const idLecon = (kyber, l) => kyber + ':' + createHash('sha1').update(String(l.ts) + '\n' + String(l.text)).digest('hex').slice(0, 12)
const KYBER = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

/** The routing notes of a set of lessons: `{ regles: [{ id, kyber, text, rule, check }], recettes: [{ id, kyber, text, recipe }] }`. */
export const notesDesLecons = (kyber, lecons) => {
  const regles = []
  const recettes = []
  for (const l of Array.isArray(lecons) ? lecons : []) {
    if (l === null || typeof l !== 'object' || typeof l.text !== 'string' || l.text.trim() === '') continue
    const tags = Array.isArray(l.tags) ? l.tags : []
    const of = empreinte(l.text)
    const id = idLecon(kyber, l)
    if (tags.indexOf('privacy') >= 0) {
      const r = l.privacyRule
      const frais = r !== null && typeof r === 'object' && r.of === of
      regles.push({ id, kyber, text: l.text, rule: frais ? { when: r.when, require: r.require, check: r.check === true } : { when: 'any', require: ['local_or_zdr'], check: true }, pending: !frais })
    }
    if (tags.indexOf('routing') >= 0) {
      const r = l.routingRecipe
      if (r !== null && typeof r === 'object' && r.of === of) recettes.push({ id, kyber, text: l.text, recipe: { fields: r.fields, main: r.main, tasks: r.tasks, check: r.check === true } })
      else recettes.push({ id, kyber, text: l.text, recipe: null, pending: true })
    }
  }
  return { regles, recettes }
}

/** A reader of every agent team's routing notes, read again only when a lessons file changes (a few stat calls a message). */
export function lecteurNotes (racine) {
  let cache = { cle: null, v: { regles: [], recettes: [] } }
  return () => {
    let kybers = []
    try { kybers = readdirSync(racine).filter((k) => KYBER.test(k) && !k.startsWith('.')).sort() } catch (e) { return { regles: [], recettes: [] } }
    const fichiers = []
    for (const k of kybers) {
      const f = join(racine, k, 'memory', 'lessons.jsonl')
      try { const s = statSync(f); fichiers.push({ k, f, m: s.mtimeMs + ':' + s.size }) } catch (e) { /* no lessons */ }
    }
    const cle = fichiers.map((x) => x.k + '@' + x.m).join('|')
    if (cle === cache.cle) return cache.v
    const v = { regles: [], recettes: [] }
    for (const x of fichiers) {
      let lignes = []
      try { lignes = readFileSync(x.f, 'utf8').split('\n') } catch (e) { continue }
      const lecons = []
      for (const l of lignes) { if (l.trim() === '') continue; try { const o = JSON.parse(l); if (o !== null && typeof o === 'object') lecons.push(o) } catch (e) { /* a broken line is no lesson */ } }
      const n = notesDesLecons(x.k, lecons)
      v.regles.push(...n.regles)
      v.recettes.push(...n.recettes)
    }
    cache = { cle, v }
    return v
  }
}
