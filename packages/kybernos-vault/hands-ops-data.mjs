// kybernos-vault — Hands operations on the DATA of the vault that are not plain CRUD: the 2FA code, the import of another manager's export, the icon of a site.
// Owned by the « data ops » lot-3 work. Each operation takes one params object and returns a plain value; none returns a secret except `totp` (a six-digit code the
// owner's own page shows, never a seed) and none is in the `agent` profile.
//
//   totp      { id }                    -> { code: '482913', expiresIn: 17 }          the current code of a login that has a 2FA seed (reads the seed inside Hands)
//   importCsv { text, format?, dryRun? } -> { format, items: [{ kind, name, origins, user, … no value }], skipped: [{ line, why }], added: number }
//                                          `format`: 'chrome' | '1password' | 'bitwarden' | undefined (detected from the header). `dryRun` true adds nothing.
//   icon      { id }                    -> { found: boolean }                          asks the SITE ITSELF for its icon once and keeps it in <dir>/icons/ (never a third-party service)
//   iconGet   { origin }                -> { dataUri: 'data:image/png;base64,…' } | { dataUri: null }   at most 16 KiB
//
// `ctx` is `{ dir, now, vault(): Promise<vault>, uses(): Promise<ledger> }` (see hands-server.mjs).
export const DATA_OPS = ['totp', 'importCsv', 'icon', 'iconGet']

const notYet = (name) => async () => { const e = new Error('« ' + name + ' » is not built yet.'); e.code = 'not_implemented'; throw e }

export function makeDataOps (ctx) {
  return { totp: notYet('totp'), importCsv: notYet('importCsv'), icon: notYet('icon'), iconGet: notYet('iconGet') }
}
