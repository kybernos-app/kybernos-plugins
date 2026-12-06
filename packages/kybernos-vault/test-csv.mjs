// The CSV import: the RFC 4180 parser, the three formats, the skips and the hostile cases. A temp vault, no network.
//   node packages/kybernos-vault/test-csv.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { newKey } from './vault-crypto.mjs'
import { openVault } from './vault-store.mjs'
import { parseCsv, parseExport, detectFormat, runImport, MAX_CSV_BYTES, CsvError } from './vault-csv.mjs'

let failed = 0
let total = 0
const ok = (name, cond, detail) => {
  total += 1
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!cond) failed += 1
}
const codeOf = (fn) => { try { fn(); return null } catch (e) { return e.code ?? 'error' } }
const tmp = () => mkdtempSync(join(tmpdir(), 'kbcsv-'))
const memStore = (key) => ({ id: 'memory', configured: true, getKey: async () => Buffer.from(key) })
const SEED = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
const PW = 'Sup3r-Secret-pw!'

console.log('the parser (RFC 4180)')
{
  ok('plain rows and a trailing newline', JSON.stringify(parseCsv('a,b\n1,2\n').map((r) => r.cells)) === '[["a","b"],["1","2"]]')
  ok('CRLF, LF and CR end a row', parseCsv('a,b\r\n1,2\r3,4\n5,6').length === 4)
  ok('a quoted cell holds a comma, a quote ("") and a newline', (() => { const r = parseCsv('a,b\n"x, y","say ""hi""\nsecond line"\n'); return r[1].cells[0] === 'x, y' && r[1].cells[1] === 'say "hi"\nsecond line' })())
  ok('a BOM is dropped', parseCsv('﻿name,url\nx,y')[0].cells[0] === 'name')
  ok('line numbers follow the file, embedded newlines included', (() => { const r = parseCsv('h\n"a\nb"\nc\n\nd'); return r.map((x) => x.line).join() === '1,2,4,6' })(), parseCsv('h\n"a\nb"\nc\n\nd').map((x) => x.line))
  ok('an empty cell, an empty quoted cell and a last empty cell are kept', JSON.stringify(parseCsv('a,"",\n')[0].cells) === '["a","",""]')
  ok('blank lines are dropped', parseCsv('a\n\n\nb').length === 2)
  ok('no final newline works', parseCsv('a,b\n1,2')[1].cells.join() === '1,2')
  ok('a quoted cell that is never closed is an error naming the line, not the content', (() => { try { parseCsv('a,b\nx,"secret-never-closed\n1,2'); return false } catch (e) { return e instanceof CsvError && /line 2/.test(e.message) && !e.message.includes('secret') } })())
  ok('a stray quote inside an unquoted cell is kept', parseCsv('a,b"c,d')[0].cells[1] === 'b"c')
}

console.log('the formats')
const CHROME = 'name,url,username,password,note\n' +
  'Reports,https://reports.example.com/login?x=1,ada@example.com,' + PW + ',"Team login,\nsecond line"\n' +
  'Bank,https://pro.banque.example,compta@example.com,bank-pass-1,\n'
const ONEPASSWORD = '﻿Title,Website,Username,Password,Notes,Type,Archived,OTPAuth\r\n' +
  'Docs,https://docs.example.com,ada@example.com,docs-pass-1,my note,Login,false,otpauth://totp/Docs:ada?secret=' + SEED + '&digits=8\r\n' +
  'Old site,https://old.example.com,ada@example.com,old-pass-1,,Login,true,\r\n' +
  'Visa,,,,,Credit Card,false,\r\n' +
  'Wiki,https://wiki.example.com,ada@example.com,wiki-pass-1,,Login,false,\r\n'
const BITWARDEN = 'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n' +
  ',0,login,GitHub,,,0,"https://github.com\nhttps://gist.github.com\nhttps://www.github.com\nhttps://github.example.org",ada,gh-pass-1,' + SEED + '\n' +
  ',0,note,A secure note,remember this,,0,,,,\n' +
  ',0,card,Visa,,,0,,,,\n' +
  ',0,login,No site,,,0,,someone,pw-nosite-1,\n' +
  ',0,login,Notion,,,0,https://www.notion.so,ada@example.com,notion-pass-1,not a valid key!\n'
{
  ok('the header tells the format', detectFormat(['name', 'url', 'username', 'password', 'note']) === 'chrome' && detectFormat(['Title', 'Website', 'Username', 'Password', 'Notes']) === '1password' && detectFormat(['type', 'name', 'login_uri', 'login_username', 'login_password']) === 'bitwarden' && detectFormat(['a', 'b']) === null)
  const c = parseExport(CHROME)
  ok('Chrome: two logins, the site cut to its origin, a multi-line note kept', c.format === 'chrome' && c.rows.length === 2 && c.rows[0].origins[0] === 'https://reports.example.com' && c.rows[0].note === 'Team login,\nsecond line' && c.rows[0].line === 2 && c.rows[1].line === 4, c.rows.map((r) => r.line))
  const o = parseExport(ONEPASSWORD)
  ok('1Password: archived and non-login items are skipped with their line and a reason', o.format === '1password' && o.rows.length === 2 && o.skipped.map((s) => s.line).join() === '3,4' && /archived/.test(o.skipped[0].why) && /not a login/.test(o.skipped[1].why), o.skipped)
  ok('1Password: the 2FA key is taken, with its digits', o.rows[0].totp.startsWith('otpauth://totp/') && o.rows[1].totp === '')
  const b = parseExport(BITWARDEN)
  ok('Bitwarden: only logins; notes and cards are skipped', b.format === 'bitwarden' && b.rows.map((r) => r.name).join() === 'GitHub,Notion' && b.skipped.some((s) => /not a login \(note\)/.test(s.why)) && b.skipped.some((s) => /not a login \(card\)/.test(s.why)), b.skipped)
  ok('Bitwarden: several addresses become up to three origins, www folded in as distinct', b.rows[0].origins.join() === 'https://github.com,https://gist.github.com,https://www.github.com', b.rows[0].origins)
  ok('Bitwarden: a login with no site is skipped with its line', b.skipped.some((s) => s.line === 8 && /no website/.test(s.why)), b.skipped)
  ok('Bitwarden: the 2FA key is taken; an invalid one is left out with a warning', b.rows[0].totp === SEED && b.rows[1].totp === '' && b.rows[1].warnings.length === 1)
  ok('a format given by the caller wins; one that does not fit the header is refused', parseExport(CHROME, { format: 'chrome' }).rows.length === 2 && codeOf(() => parseExport(CHROME, { format: 'bitwarden' })) === 'unknown_format' && codeOf(() => parseExport(CHROME, { format: 'lastpass' })) === 'bad_params')
  ok('a file that is none of them, an empty file and a non-text input are refused', codeOf(() => parseExport('a,b\n1,2')) === 'unknown_format' && codeOf(() => parseExport('')) === 'empty' && codeOf(() => parseExport(42)) === 'bad_params')
}

console.log('hostile files')
{
  const H = 'name,url,username,password,note\n'
  const f = parseExport(H + '=HYPERLINK("http://evil.example"),https://a.example.com,=cmd|\' /C calc\'!A0,=1+1,+SUM(A1)\n')
  ok('a formula-looking cell is kept as plain text, never changed', f.rows.length === 1 && f.rows[0].name === '=HYPERLINK("http://evil.example")' && f.rows[0].username === '=cmd|\' /C calc\'!A0' && f.rows[0].password === '=1+1' && f.rows[0].note === '+SUM(A1)')
  const j = parseExport(H + 'x,javascript:alert(1),u,pw-aaaa,\ny,JaVaScRiPt://x,u,pw-aaaa,\nz,data:text/html;base64,AAAA,u,pw-aaaa,\nw,android://hash@com.example.app/,u,pw-aaaa,\nv,file:///etc/passwd,u,pw-aaaa,\nu,ftp://example.com,u,pw-aaaa,\nt,http://insecure.example.com,u,pw-aaaa,\n')
  ok('javascript:, data:, android://, file:, ftp: and plain http addresses are skipped, each with a reason', f.rows.length === 1 && j.rows.length === 0 && j.skipped.length === 7 && j.skipped.every((s) => typeof s.why === 'string' && s.why.length > 0), j.skipped)
  ok('http://localhost and a host:port with no scheme are accepted', parseExport(H + 'l,http://localhost:3000/x,u,pw-aaaa,\nm,example.com:8443/a,u,pw-aaaa,\n').rows.map((r) => r.origins[0]).join() === 'http://localhost:3000,https://example.com:8443')
  ok('a row with no user name or no password is skipped', parseExport(H + 'a,https://a.example.com,,pw-aaaa,\nb,https://b.example.com,u,,\n').skipped.map((s) => s.why).join() === 'no user name,no password')
  ok('a name over 80 characters is cut and an empty one becomes the host', parseExport(H + ('x'.repeat(200)) + ',https://a.example.com,u,pw-aaaa,\n,https://b.example.com,u,pw-aaaa,\n').rows.map((r) => r.name.length + ':' + r.name.slice(0, 3)).join() === '80:xxx,13:b.e')
  const big = H + 'a,https://a.example.com,u,' + 'p'.repeat(MAX_CSV_BYTES) + ',\n'
  ok('a file above the cap (' + MAX_CSV_BYTES + ' bytes) is refused before it is parsed', codeOf(() => parseExport(big)) === 'too_large')
  ok('a file just under the cap is parsed', (() => { const pw = 'p'.repeat(MAX_CSV_BYTES - 200); return parseExport(H + 'a,https://a.example.com,u,' + pw + ',\n').rows[0].password.length === pw.length })())
  ok('a multi-byte file is measured in bytes, not characters', codeOf(() => parseExport(H + 'a,https://a.example.com,u,' + 'é'.repeat(MAX_CSV_BYTES / 2) + ',\n')) === 'too_large')
  ok('too many rows are refused', codeOf(() => parseExport(H + 'a,https://a.example.com,u,pw-aaaa,\n'.repeat(5001))) === 'too_many_rows')
}

console.log('against a vault')
{
  const dir = tmp()
  const key = newKey()
  const vault = await openVault({ dir, keyStore: memStore(key) })
  const dry = await runImport(vault, CHROME, { dryRun: true })
  ok('a dry run returns the plan and adds nothing', dry.items.length === 2 && dry.added === 0 && dry.dryRun === true && vault.list().length === 0)
  const text = JSON.stringify(dry)
  ok('the result never holds a password, a note or a 2FA key', !text.includes(PW) && !text.includes('bank-pass') && !text.includes('Team login') && !JSON.stringify(await runImport(vault, ONEPASSWORD, { dryRun: true })).includes(SEED))
  ok('an item shows its name, websites and user name, and whether it has a 2FA key or a note', dry.items[0].name === 'Reports' && dry.items[0].user === 'ada@example.com' && dry.items[0].origins[0] === 'https://reports.example.com' && dry.items[0].hasNote === true && dry.items[0].hasTotp === false)
  const done = await runImport(vault, CHROME)
  const rows = vault.list()
  ok('the real run adds through the vault: two logins', done.added === 2 && rows.length === 2 && rows.every((r) => r.kind === 'login' && r.status === 'ok'))
  ok('the note is sealed with the password and revealed with it', vault.reveal(rows[0].id).note === 'Team login,\nsecond line' && vault.reveal(rows[0].id).password === PW)
  ok('nothing of the file is readable on disk', !readFileSync(join(dir, 'vault.json'), 'utf8').includes(PW) && !readFileSync(join(dir, 'vault.json'), 'utf8').includes('Team login') && !readFileSync(join(dir, 'activity.jsonl'), 'utf8').includes(PW))
  const again = await runImport(vault, CHROME)
  ok('importing the same file again adds nothing: every row is « already in the vault »', again.added === 0 && again.skipped.length === 2 && again.skipped.every((s) => s.why === 'already in the vault') && vault.list().length === 2, again.skipped)
  const mixed = await runImport(vault, ONEPASSWORD + 'Docs again,https://docs.example.com,ada@example.com,docs-pass-1,,Login,false,\r\n')
  ok('a repeated row in one file is skipped and names the first line', mixed.added === 2 && mixed.skipped.some((s) => /same as line 2/.test(s.why)), mixed.skipped)
  ok('the 2FA key of an import works: the vault gives a code', (() => { const d = vault.list().find((r) => r.name === 'Docs'); return d.hasTotp === true && vault.totp(d.id, { at: 59000 }).code.length === 8 })())
  ok('the same site with another password is a different login', (await runImport(vault, CHROME.replace(PW, 'another-pw-2'))).added === 1)
  const bw = await runImport(vault, BITWARDEN)
  ok('Bitwarden through the vault: GitHub keeps three websites, Notion has no 2FA key', bw.added === 2 && vault.list().find((r) => r.name === 'GitHub').origins.length === 3 && vault.list().find((r) => r.name === 'Notion').hasTotp === false, bw)
  ok('a row the vault refuses is skipped with a reason, the others go on', await (async () => {
    const r = await runImport(vault, 'name,url,username,password\nOk,https://fine.example.com,u,pw-1234\nTwo,https://x.example.com,u,\n')
    return r.added === 1 && r.skipped.length === 1
  })())
  ok('the activity log records the adds and no value', vault.activity({ limit: 50 }).filter((a) => a.action === 'add').length >= 8 && !JSON.stringify(vault.activity({ limit: 500 })).includes('pass-1'))
  ok('a file that fails to parse changes nothing', await (async () => { const n = vault.list().length; try { await runImport(vault, 'name,url,username,password\n"x,https://a.example.com,u,pw-aaaa\n'); return false } catch (e) { return e.code === 'bad_csv' && vault.list().length === n } })())
  rmSync(dir, { recursive: true, force: true })
}

console.log('\n' + (total - failed) + ' ✓  ' + failed + ' ✗')
process.exit(failed === 0 ? 0 : 1)
