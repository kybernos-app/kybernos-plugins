// The provider keys that were refused (401): Auto Mode leaves their provider out, for every chat, until the key changes or works again.
//
// Owner's app, 2026-12-18: his Anthropic key was no longer valid, Auto Mode picked Claude Haiku for five new chats in a row, and the first
// message of each ended in red. The failure was noted per model and read only after a failure, never when a new chat chose its model.
//
// What is kept on disk: the route, when, and a short fingerprint of the key that was refused (to see that it changed), never the key.
import { createHash } from 'node:crypto'

/** With no fingerprint to compare (the profile names no key), a refused provider gets another try after an hour. */
export const REESSAI_MS = 3600_000
/** Routes whose access is not a key the person typed: Kybernos Cloud (a sign-in) and « My GPU » (this DSH). */
const SANS_CLE = ['kybernos', 'kybernos-gpu']

const statut = (f) => {
  if (Number.isFinite(f.status)) return f.status
  const m = /^\s*(40[13])\b/.exec(typeof f.message === 'string' ? f.message : '')
  return m === null ? null : Number(m[1])
}
/** A failure about access (401, 403), whoever it is about. Pure. */
export const refusAcces = (f) => f !== null && typeof f === 'object' && (f.code === 'AUTH' || statut(f) === 401)
/** Whether it is the KEY that is refused, not one model the key may not use (403 « not included in this plan »). Pure. */
export const refusCle = (route, f) => {
  if (SANS_CLE.indexOf(route) >= 0 || !refusAcces(f)) return false
  return statut(f) !== 403 || /api.?key|authentication|unauthori[sz]ed|credential/i.test(String(f.message || ''))
}
/** « anthropic » → « Anthropic », « opencode-go » → « Opencode Go ». Pure. */
export const nomRoute = (route) => String(route).split(/[-_]/).filter((x) => x !== '').map((x) => x[0].toUpperCase() + x.slice(1)).join(' ')
/** The fingerprint of a key: enough to see a change, useless to find the key. */
export const empreinteDeCle = (route, cle) => (typeof cle === 'string' && cle !== '' ? createHash('sha256').update(route + '\n' + cle).digest('hex').slice(0, 12) : null)

/**
 * @param {() => object} io.lire / @param {(o: object) => void} io.ecrire the file: { [route]: { at, key, seen } }
 * @param {(route: string) => Promise<string|null>} io.empreinte the fingerprint of the route's key now
 */
export const creerClesRefusees = ({ lire, ecrire, empreinte = async () => null, now = () => Date.now(), log = () => {} }) => {
  const tout = () => { try { const o = lire(); return o !== null && typeof o === 'object' ? o : {} } catch (e) { return {} } }
  const oublier = (route, pourquoi) => {
    const o = tout()
    if (o[route] === undefined) return
    delete o[route]
    try { ecrire(o) } catch (e) { /* read again next time */ }
    log('key of ' + route + ' ' + pourquoi + ': Auto Mode may use it again')
  }
  return {
    /** The routes left out now. A key that changed since its refusal gives its route back. */
    async routes () {
      const out = new Set()
      for (const [route, r] of Object.entries(tout())) {
        if (r === null || typeof r !== 'object') continue
        let cle = null
        try { cle = await empreinte(route) } catch (e) { cle = null }
        if (cle !== null && r.key ? cle !== r.key : now() - (Number(r.at) || 0) > REESSAI_MS) { oublier(route, cle !== null && r.key ? 'changed' : 'may be tried again'); continue }
        out.add(route)
      }
      return out
    },
    async refuser (route) {
      let cle = null
      try { cle = await empreinte(route) } catch (e) { cle = null }
      const o = tout()
      const avant = o[route]
      // The same key refused again: said once already.
      o[route] = { at: now(), key: cle, seen: avant !== undefined && avant !== null && avant.seen === true && avant.key === cle }
      try { ecrire(o) } catch (e) { /* the next refusal writes it */ }
      log('the key of ' + route + ' was refused: Auto Mode leaves this provider out until the key changes')
    },
    /** The provider answered: its key works. */
    marche (route) { if (tout()[route] !== undefined) oublier(route, 'works') },
    /** The refusals the person has not been told about yet. */
    async aDire () { const ici = await this.routes(); const o = tout(); return [...ici].filter((r) => o[r] && o[r].seen !== true).map((r) => ({ route: r, name: nomRoute(r) })) },
    dit (route) { const o = tout(); if (o[route] === undefined || o[route] === null) return false; o[route] = { ...o[route], seen: true }; try { ecrire(o) } catch (e) { return false } return true }
  }
}
