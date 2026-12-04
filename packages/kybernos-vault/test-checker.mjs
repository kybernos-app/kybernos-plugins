// The checker and the words of the approval card: pure, no Hands, no network.
//   node packages/kybernos-vault/test-checker.mjs
import { check, entryOrigins, originOfUrl } from './vault-checker.mjs'
import { approvalKey, approvalText, createRuns, createTasks, showCommand, failureOf, DESCRIPTIONS } from './vault-tools.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!cond) failed += 1 }

const stripe = { id: 'e1', kind: 'login', name: 'Stripe — test mode', origin: 'https://api.stripe.com', status: 'ok' }
const work = { id: 'e2', kind: 'login', name: 'Work', origin: 'https://www.example.com', status: 'ok' }
const work2 = { id: 'e3', kind: 'login', name: 'Work (admin)', origin: 'https://example.com', status: 'ok' }
const local = { id: 'e4', kind: 'login', name: 'Local app', origin: 'http://127.0.0.1:3000', status: 'ok' }
const key = { id: 'e5', kind: 'apikey', name: 'A key with no site', status: 'ok' }
const multi = { id: 'e6', kind: 'apikey', name: 'Two sites', origins: ['https://a.example.org', 'https://b.example.org'], status: 'ok' }
const card = { id: 'e7', kind: 'card', name: 'Visa', hint: '•••• 4242', status: 'ok' }
const broken = { id: 'e8', kind: 'login', name: 'Broken', origin: 'https://broken.example.com', status: 'cannot_be_opened' }
const entries = [stripe, work, work2, local, key, multi, card, broken]

console.log('the address (check 1)')
ok('a plain https address gives its origin', originOfUrl('https://api.stripe.com/v1/charges?x=1').origin === 'https://api.stripe.com')
ok('http is refused for a public address, with a sentence in both languages', (() => { const r = originOfUrl('http://api.stripe.com/'); return r.ok === false && r.code === 'bad_url' && /https/.test(r.reason.en) && /https/.test(r.reason.fr) })())
ok('http is accepted for an address on this computer', originOfUrl('http://127.0.0.1:3000/x').origin === 'http://127.0.0.1:3000' && originOfUrl('http://localhost:8080/').origin === 'http://localhost:8080')
ok('a user name or password in the address, another scheme, an empty or absurd address are refused', ['https://u:p' + String.fromCharCode(64) + 'api.stripe.com/', 'file:///etc/passwd', 'ftp://x.example.com', '', '   ', 'not a url', 'https://' + 'a'.repeat(5000) + '.com'].every((u) => originOfUrl(u).ok === false))
ok('a host without a dot is refused', originOfUrl('https://intranet/').ok === false)
ok('the first refusal wins: a bad address is refused before any entry is looked at', check({ entries, entryId: 'nope', url: 'ftp://x.example.com' }).code === 'bad_url')

console.log('the account (check 2)')
ok('the entry named is the one used', check({ entries, entryId: 'e1', url: 'https://api.stripe.com/v1' }).entry.id === 'e1')
ok('an unknown entry is refused', check({ entries, entryId: 'zzz', url: 'https://api.stripe.com/v1' }).code === 'no_entry')
ok('with no entry named, the only one that fits is taken', check({ entries, url: 'https://api.stripe.com/v1' }).entry.id === 'e1')
ok('with no entry named and none that fits, nothing is taken', check({ entries, url: 'https://nothing.example.net/' }).code === 'no_entry')
ok('with no entry named and several that fit (www and root), the owner is not guessed for: ambiguous, the names are listed', (() => { const r = check({ entries, url: 'https://example.com/a' }); return r.code === 'ambiguous' && /Work/.test(r.reason.en) && /Work \(admin\)/.test(r.reason.fr) })())
ok('a card is never used by these tools', check({ entries, entryId: 'e7', url: 'https://api.stripe.com/' }).code === 'card_not_usable' && check({ entries, entryId: 'e7' }).code === 'card_not_usable')
ok('an entry that cannot be opened is refused, and is never « the only one that fits »', check({ entries, entryId: 'e8', url: 'https://broken.example.com/' }).code === 'cannot_be_opened' && check({ entries, url: 'https://broken.example.com/' }).code === 'no_entry')
ok('a run (no address) needs the entry named', check({ entries }).code === 'no_entry' && check({ entries, entryId: 'e5' }).entry.id === 'e5')

console.log('the entry\'s own allowed sites (check 3)')
ok('exact origin: another site is refused and nothing says a value', (() => { const r = check({ entries, entryId: 'e1', url: 'https://evil.example.net/' }); return r.code === 'origin_not_allowed' && /api\.stripe\.com/.test(r.reason.en) && /Rien n’a été envoyé/.test(r.reason.fr) })())
ok('another subdomain, another port, another protocol never match', ['https://x.api.stripe.com/', 'https://api.stripe.com:8443/', 'http://api.stripe.com/'].every((u) => check({ entries, entryId: 'e1', url: u }).ok === false))
ok('www and the root are the same site', check({ entries, entryId: 'e2', url: 'https://example.com/x' }).ok === true && check({ entries, entryId: 'e3', url: 'https://www.example.com/x' }).ok === true)
ok('an entry bound to an address on this computer takes http there, and only there', check({ entries, entryId: 'e4', url: 'http://127.0.0.1:3000/x' }).ok === true && check({ entries, entryId: 'e4', url: 'http://127.0.0.1:3001/x' }).ok === false && check({ entries, entryId: 'e4', url: 'http://localhost:3000/x' }).ok === false)
ok('an entry with no site cannot be sent to one (and the reason says how to fix it)', (() => { const r = check({ entries, entryId: 'e5', url: 'https://api.stripe.com/' }); return r.code === 'no_origin' && /Vault/.test(r.reason.en) })())
ok('an entry with a list of sites takes each of them', check({ entries, entryId: 'e6', url: 'https://b.example.org/x' }).ok === true && check({ entries, entryId: 'e6', url: 'https://c.example.org/x' }).ok === false)
ok('entryOrigins reads a list, a single origin, or nothing', entryOrigins(multi).length === 2 && entryOrigins(stripe).join() === 'https://api.stripe.com' && entryOrigins(key).length === 0 && entryOrigins(null).length === 0)

console.log('nobody there (check 4)')
{
  const held = check({ entries, entryId: 'e1', url: 'https://api.stripe.com/v1', unattended: true })
  ok('a scheduled or unattended run is HELD, not run', held.ok === false && held.held === true && held.code === 'held' && /Held/.test(held.reason.en) && /Retenu/.test(held.reason.fr))
  ok('unless the owner\'s instruction says it may', check({ entries, entryId: 'e1', url: 'https://api.stripe.com/v1', unattended: true, allowScheduled: (e) => e.id === 'e1' }).ok === true)
  ok('the cheaper refusals come first: a wrong site in a scheduled run is a refusal, not a hold', check({ entries, entryId: 'e1', url: 'https://evil.example.net/', unattended: true }).code === 'origin_not_allowed')
  ok('a run with someone there is not held', check({ entries, entryId: 'e5', unattended: false }).ok === true && check({ entries, entryId: 'e5', unattended: true }).held === true)
}

console.log('the words of the card')
{
  const http = { method: 'post', url: 'https://api.stripe.com/v1/charges', inject: { where: 'header', name: 'Authorization', template: 'Bearer {{secret}}' } }
  const t = approvalText('http', { entry: stripe, origin: 'https://api.stripe.com', args: http })
  ok('vault_http: the question names the entry and the site, in English and in French', /^Use “Stripe — test mode” to call api\.stripe\.com\?/.test(t.en) && /^Utiliser « Stripe — test mode » pour appeler api\.stripe\.com \?/.test(t.fr))
  ok('vault_http: it shows the request, where the secret goes, how long it lasts, and what the assistant never sees', /POST https:\/\/api\.stripe\.com\/v1\/charges/.test(t.en) && /header Authorization/.test(t.en) && /l’en-tête Authorization/.test(t.fr) && /this task only, this site only/.test(t.en) && /cette tâche seulement, ce site seulement/.test(t.fr) && /never sees the value/.test(t.en) && /ne voit jamais la valeur/.test(t.fr))
  const run = { argv: ['node', '-e', 'console.log(process.env.TOKEN)'], env: { TOKEN: 'value' }, cwd: '/work/app' }
  const r = approvalText('run', { entry: key, origin: null, args: run })
  ok('vault_run: the exact command is shown, with the variable that gets the secret and the folder', /node -e 'console\.log\(process\.env\.TOKEN\)'/.test(r.en) && /TOKEN ← value/.test(r.en) && /\/work\/app/.test(r.fr) && /Lancer cette commande avec « A key with no site » \?/.test(r.fr))
  ok('a long command shows its start, its end and its length', (() => { const s = showCommand(['sh', '-c', 'echo start; ' + 'x'.repeat(3000) + '; rm -rf /tmp/END']); return s.startsWith('sh -c') && /rm -rf \/tmp\/END'?$|END.*\[\d+ characters\]$/.test(s) && /\[\d+ characters\]$/.test(s) && s.length < 1000 })())
  ok('an argument with a space or a quote is quoted so the card is not ambiguous', showCommand(['echo', 'a b', "it's"]) === "echo 'a b' 'it'\\''s'")
  ok('what an approval covers: an entry on a site; an exact command', approvalKey('http', stripe, 'https://api.stripe.com', http) === approvalKey('http', stripe, 'https://api.stripe.com', { ...http, url: 'https://api.stripe.com/other' }) && approvalKey('run', key, null, run) !== approvalKey('run', key, null, { ...run, argv: ['node', '-e', 'other'] }) && approvalKey('run', key, null, run) !== approvalKey('run', key, null, { ...run, cwd: '/elsewhere' }) && approvalKey('http', stripe, 'https://api.stripe.com', http) !== approvalKey('http', work, 'https://api.stripe.com', http))
}

console.log('tasks, unattended runs, failures, descriptions')
{
  let t = 1000
  const tasks = createTasks({ now: () => t })
  tasks.approve('chatA', 'k')
  ok('an approval holds for the rest of the task', tasks.approved('chatA', 'k') === true && tasks.approved('chatB', 'k') === false && tasks.approved('chatA', 'other') === false)
  tasks.begin('chatA')
  ok('the owner speaking again starts a new task: everything is forgotten', tasks.approved('chatA', 'k') === false && /#2$/.test(tasks.label('chatA')))
  tasks.approve('chatA', 'k')
  t += 9 * 60 * 60 * 1000
  ok('a task that lasts more than eight hours asks again', tasks.approved('chatA', 'k') === false)
  const runs = createRuns()
  runs.noteClaim('s1', 3, { source: { rpcId: 'kb-task-abc' } })
  ok('a turn claimed from an automation\'s message is unattended', runs.isRun('s1') === true && runs.isRun('s2') === false)
  runs.noteClaim('s1', 3, { source: { rpcId: 'rpc-1' } })
  ok('the same turn does not end it, a later turn with another message does', runs.isRun('s1') === true)
  runs.noteClaim('s1', 4, { source: { rpcId: 'rpc-2' } })
  ok('the owner is back', runs.isRun('s1') === false)
  runs.noteClaim(undefined, 1, null); runs.noteClaim('s9', NaN, undefined)
  ok('a malformed note never throws', true)
  ok('failures: locked, uncertain, refused, error are distinct statuses', failureOf({ code: 'locked', message: 'x' }).status === 'locked' && failureOf({ code: 'hands_gone', message: 'x' }).status === 'uncertain' && failureOf({ code: 'uncertain', message: 'It may have reached.' }).status === 'uncertain' && failureOf({ code: 'origin_not_allowed', message: 'x' }).status === 'refused' && failureOf({ code: 'bad_request', message: 'x' }).status === 'error' && failureOf(new Error('boom')).status === 'refused')
  ok('the descriptions tell the model what it needs: never echo, uncertain is not to be repeated, no values', /Never print, echo/.test(DESCRIPTIONS.vault_run) && /argv list, never a shell line/.test(DESCRIPTIONS.vault_run) && /uncertain/.test(DESCRIPTIONS.vault_http) && /Never a value/.test(DESCRIPTIONS.vault_list))
}

process.exit(failed === 0 ? 0 : 1)
