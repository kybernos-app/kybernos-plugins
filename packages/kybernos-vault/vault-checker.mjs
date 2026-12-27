// kybernos-vault — the checker: may this tool call use this vault entry? Pure and deterministic, cheapest check first, the FIRST refusal wins.
//
//   check({ entries, entryId?, url?, unattended?, allowScheduled? })
//     -> { ok: true, entry, origin }                      origin is the address's origin, or null when the call has no address (vault_run)
//     -> { ok: false, held?: true, code, reason: { en, fr } }
//
// The order (docs/dev/vault-and-payments-target.md, section 6):
//   1. the address: a plain http(s) origin (no user name or password in it); `https` only, `http` only for an address on this computer;
//   2. the account: the one named, or the only one that fits the address;
//   2b. who is calling: the entry's « allowed for » list (vault-access.mjs: the owner's chats, a team, a workspace);
//   3. the entry's own list of allowed sites (exact origin; `www` and the root are the same site, another subdomain, protocol or port never is);
//   4. nobody there: a scheduled or unattended run is HELD (not run) unless the entry says it may be used by scheduled runs.
//
// `entries` are the summaries Hands gives (`list`): no value ever reaches this file. A reason is a sentence in English and in French, it names the entry and the
// website (neither is a secret) and never a value. The same function runs in the host (before the owner is asked) and in Hands (the last word, with the real entries).
import { normalizeOrigin, originMatches } from './vault-origin.mjs'
import { allows } from './vault-access.mjs'

const refuse = (code, en, fr, extra = {}) => ({ ok: false, code, reason: { en, fr }, ...extra })
const clip = (s, n = 80) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n)

/** The sites an entry is bound to: `origins` (a list) when the store gives one, else the single `origin` of a login. */
export function entryOrigins (entry) {
  if (entry === null || typeof entry !== 'object') return []
  const raw = Array.isArray(entry.origins) ? entry.origins : (typeof entry.origin === 'string' && entry.origin !== '' ? [entry.origin] : [])
  return raw.filter((o) => typeof o === 'string' && o !== '')
}

/** The origin of an address the tools may call, or a refusal. Never throws. */
export function originOfUrl (url) {
  if (typeof url !== 'string' || url.trim() === '' || url.length > 4096) return refuse('bad_url', 'The address is missing or too long.', 'L’adresse est absente ou trop longue.')
  let parsed
  try { parsed = new URL(url.trim()) } catch (e) { return refuse('bad_url', 'The address is not valid.', 'L’adresse n’est pas valide.') }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return refuse('bad_url', 'Only https addresses can be used.', 'Seules les adresses https peuvent être utilisées.')
  if (parsed.username !== '' || parsed.password !== '') return refuse('bad_url', 'The address must not contain a user name or a password.', 'L’adresse ne doit contenir ni nom d’utilisateur ni mot de passe.')
  let origin
  try { origin = normalizeOrigin(parsed.origin) } catch (e) {
    return refuse('bad_url', 'Only https addresses can be used (http is allowed for an address on this computer).', 'Seules les adresses https peuvent être utilisées (http est permis pour une adresse de cet ordinateur).')
  }
  return { ok: true, origin, url: parsed.href }
}

/**
 * `entries`: the summaries; `entryId`: the one named (optional with an address: the only one that fits is taken); `url`: the address for vault_http, absent for vault_run;
 * `unattended`: nobody is there to answer (a scheduled run); `allowScheduled`: the owner's instruction, a function `(entry) -> boolean` (none today: nothing sets it).
 */
export function check ({ entries, entryId, url, unattended = false, allowScheduled = () => false, caller = null, teamName = (id) => id }) {
  const list = Array.isArray(entries) ? entries : []

  // 1. the address
  let origin = null
  if (url !== undefined) {
    const o = originOfUrl(url)
    if (o.ok !== true) return o
    origin = o.origin
  }

  // 2. the account
  let entry
  if (typeof entryId === 'string' && entryId !== '') {
    entry = list.find((e) => e.id === entryId)
    if (entry === undefined) return refuse('no_entry', 'There is no such entry in the vault. Call vault_list to see the entries.', 'Cette entrée n’existe pas dans le coffre. Appelle vault_list pour voir les entrées.')
  } else {
    if (origin === null) return refuse('no_entry', 'Name the entry to use (its id, from vault_list).', 'Nomme l’entrée à utiliser (son identifiant, donné par vault_list).')
    const fit = list.filter((e) => e.kind !== 'card' && e.kind !== 's3' && e.status !== 'cannot_be_opened' && entryOrigins(e).some((o) => originMatches(o, origin)) && allows(e, caller).ok === true)
    if (fit.length === 0) return refuse('no_entry', 'No entry in the vault is saved for ' + clip(origin) + '.', 'Aucune entrée du coffre n’est enregistrée pour ' + clip(origin) + '.')
    if (fit.length > 1) return refuse('ambiguous', 'Several entries fit ' + clip(origin) + ': name one by its id (' + fit.map((e) => clip(e.name, 40)).join(', ') + ').', 'Plusieurs entrées conviennent à ' + clip(origin) + ' : nomme-en une par son identifiant (' + fit.map((e) => clip(e.name, 40)).join(', ') + ').')
    entry = fit[0]
  }
  if (entry.kind === 's3') return refuse('s3_only', 'Use vault_s3 for S3 configuration only.', 'Seul vault_s3 peut consulter la configuration S3.')
  if (entry.kind === 'card') return refuse('card_not_usable', 'A card is never used by vault_http or vault_run: it is entered by the payment step, with the owner’s own code.', 'Une carte n’est jamais utilisée par vault_http ou vault_run : elle est saisie par l’étape de paiement, avec le code du propriétaire.')
  if (entry.status === 'cannot_be_opened') return refuse('cannot_be_opened', '“' + clip(entry.name) + '” cannot be opened with the current key. The owner can delete it or restore the key.', '« ' + clip(entry.name) + ' » ne peut pas être ouverte avec la clé actuelle. Le propriétaire peut la supprimer ou rétablir la clé.')

  // 2b. who is calling
  const who = allows(entry, caller, teamName)
  if (who.ok !== true) return refuse(who.code, who.reason.en, who.reason.fr)

  // 3. the entry's own allowed sites (only a call with an address has a site to compare)
  if (origin !== null) {
    const allowed = entryOrigins(entry)
    if (allowed.length === 0) return refuse('no_origin', '“' + clip(entry.name) + '” is not tied to any website, so it cannot be sent to one. The owner can add the website to the entry in the Vault.', '« ' + clip(entry.name) + ' » n’est liée à aucun site, elle ne peut donc pas être envoyée à un site. Le propriétaire peut ajouter le site à l’entrée dans le Coffre.')
    if (!allowed.some((o) => originMatches(o, origin))) {
      return refuse('origin_not_allowed', '“' + clip(entry.name) + '” is saved for ' + allowed.map((o) => clip(o, 60)).join(', ') + ', not for ' + clip(origin) + '. Nothing was sent.', '« ' + clip(entry.name) + ' » est enregistrée pour ' + allowed.map((o) => clip(o, 60)).join(', ') + ', pas pour ' + clip(origin) + '. Rien n’a été envoyé.')
    }
  }

  // 4. nobody there to answer
  if (unattended === true && allowScheduled(entry) !== true) {
    return refuse('held', 'Held: this is a scheduled or unattended run, and the owner has not told it to use “' + clip(entry.name) + '”. Nothing was used. Say in your last message what needs the owner.', 'Retenu : c’est une tâche planifiée ou sans personne devant l’écran, et le propriétaire ne lui a pas dit d’utiliser « ' + clip(entry.name) + ' ». Rien n’a été utilisé. Dis dans ton dernier message ce qui attend le propriétaire.', { held: true })
  }
  return { ok: true, entry, origin }
}
