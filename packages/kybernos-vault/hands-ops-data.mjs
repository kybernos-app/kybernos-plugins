// kybernos-vault — Hands operations on the DATA of the vault that are not plain CRUD: the 2FA code, the import of another manager's export, the icon of a site.
// Each operation takes one params object and returns a plain value; none returns a secret except `totp` (a one-time code the owner's own page shows, never the
// seed) and none is in the `agent` profile. A refusal is an error with a `code` and a sentence that never holds a value.
//
//   totp      { id }                    -> { code: '482913', expiresIn: 17 }          the current code of a login that has a 2FA seed (the seed is read inside Hands;
//                                                                                     codes: not_found, cannot_be_opened, no_totp, bad_totp); logs a `totp` action
//   importCsv { text, format?, dryRun? } -> { format, items: [{ kind, name, origins, user, hasTotp, hasNote, line, warnings? }],
//                                            skipped: [{ line, why }], added: number, dryRun: boolean }
//                                          `format`: 'chrome' | '1password' | 'bitwarden' | undefined (detected from the header). `dryRun` true adds nothing and
//                                          `items` is then the plan. Never a password, a note or a 2FA key. Codes: too_large (5 MB), too_many_rows, empty, unknown_format,
//                                          bad_csv, bad_params. NOTE: Hands reads one request per line of at most MAX_LINE (1 MiB, hands-server.mjs), so a file above
//                                          about 1 MiB must be sent in parts (the header line in each) or MAX_LINE raised: the 5 MB cap here is the parser's own.
//   icon      { id }                    -> { found: boolean }                          asks the SITE ITSELF for its icon once (the first of the entry's websites that has
//                                                                                     one) and keeps it in <dir>/icons/ (never a third-party service)
//   iconGet   { origin }                -> { dataUri: 'data:image/png;base64,…' } | { dataUri: null }   at most 16 KiB; needs no key, the icons are not secret
//
// `ctx` is `{ dir, now, vault(): Promise<vault>, uses(): Promise<ledger> }` (see hands-server.mjs); `ctx.icons` can hold an icon store (tests).
import { createIconStore } from './vault-favicon.mjs'
import { runImport } from './vault-csv.mjs'

export const DATA_OPS = ['totp', 'importCsv', 'icon', 'iconGet']

const fail = (code, message) => Object.assign(new Error(message), { code })
const needId = (id) => { if (typeof id !== 'string' || id === '') throw fail('bad_params', 'An entry id is needed.') }

export function makeDataOps (ctx) {
  let icons = ctx.icons ?? null
  const store = () => { if (icons === null) icons = createIconStore({ dir: ctx.dir, now: ctx.now }); return icons }

  return {
    async totp ({ id } = {}) {
      needId(id)
      return (await ctx.vault()).totp(id)
    },

    async importCsv ({ text, format, dryRun } = {}) {
      if (typeof text !== 'string') throw fail('bad_params', 'The file text is needed.')
      return runImport(await ctx.vault(), text, { format, dryRun: dryRun === true })
    },

    async icon ({ id } = {}) {
      needId(id)
      const entry = (await ctx.vault()).list().find((e) => e.id === id)
      if (entry === undefined) throw fail('not_found', 'No such entry.')
      for (const origin of entry.origins ?? []) {
        try { if ((await store().fetchIcon(origin)).found) return { found: true } } catch (e) { /* this website has no icon to give: try the next */ }
      }
      return { found: false }
    },

    async iconGet ({ origin } = {}) {
      if (typeof origin !== 'string' || origin === '') throw fail('bad_params', 'A website is needed.')
      return store().get(origin)
    }
  }
}
