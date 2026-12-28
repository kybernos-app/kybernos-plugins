// Offline checks for the read-only Scaleway Paris S3 configuration reader.
// Synthetic data only: no cloud or network request is made and no real secret is used.
//   node packages/kybernos-vault/test-s3.mjs
import { execFileSync } from 'node:child_process'
import { S3_OPERATIONS, S3_ORIGIN, readS3Config, validS3Bucket, validS3Pair } from './vault-s3.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!cond) failed += 1 }
const keys = (o) => Object.keys(o).sort().join(',')
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const PAIR = {
  bucket: 'kybernos-synthetic-bucket',
  accessKeyId: 'SCWTESTONLY1234567890',
  secretAccessKey: 'synthetic-secret_0123456789.ABCD'
}
const NS = ' xmlns="http://s3.amazonaws.com/doc/2006-03-01/"'
const VERSION_ON = `<VersioningConfiguration${NS}><Status>Enabled</Status></VersioningConfiguration>`
const VERSION_SUSPENDED = `<VersioningConfiguration><Status>Suspended</Status></VersioningConfiguration>`
const VERSION_EMPTY = `<VersioningConfiguration${NS}/>`
const LOCK = (mode = 'COMPLIANCE', tag = 'Days', n = 14) => `<ObjectLockConfiguration${NS}><ObjectLockEnabled>Enabled</ObjectLockEnabled><Rule><DefaultRetention><Mode>${mode}</Mode><${tag}>${n}</${tag}></DefaultRetention></Rule></ObjectLockConfiguration>`
const LOCK_EMPTY = `<ObjectLockConfiguration${NS}><ObjectLockEnabled>Enabled</ObjectLockEnabled></ObjectLockConfiguration>`
const LC = (rules) => `<LifecycleConfiguration${NS}>${rules}</LifecycleConfiguration>`
const RULE = (scope, status = 'Enabled') => `<Rule><Status>${status}</Status>${scope}</Rule>`
const ERR = (code, ns = '') => `<Error${ns}><Code>${code}</Code></Error>`

const reply = (status, body) => ({ code: 0, out: Buffer.concat([Buffer.from(body), Buffer.from('\n' + status)]), timedOut: false, tooLarge: false, spawnError: false })
const replyOut = (out) => ({ code: 0, out, timedOut: false, tooLarge: false, spawnError: false })

// Every readS3Config call in this file goes through a fake exec: nothing can reach curl or the network.
const results = []
const fakeCurl = (answer) => {
  const calls = []
  const exec = async (argv, stdin) => {
    calls.push({ argv, stdin })
    const got = typeof answer === 'function' ? await answer(argv, stdin) : answer
    if (got instanceof Error) throw got
    return got
  }
  return { exec, calls }
}
const ask = async (operation, answer, pair = PAIR) => {
  const f = fakeCurl(answer)
  const result = await readS3Config(pair, operation, { exec: f.exec })
  results.push(result)
  return { result, calls: f.calls }
}
const expectFailure = async (name, operation, answer, expected) => {
  const { result, calls } = await ask(operation, answer)
  const body = expected.httpStatus === undefined ? { ok: false, code: expected.code } : { ok: false, code: expected.code, httpStatus: expected.httpStatus }
  ok(name, calls.length === 1 && same(result, body) && keys(result) === Object.keys(body).sort().join(','), { result, calls: calls.length })
}
const urlOf = (calls) => calls[0]?.argv[calls[0].argv.indexOf('--url') + 1]

console.log('exports and bucket validation')
ok('S3_OPERATIONS is frozen and exact', Object.isFrozen(S3_OPERATIONS) && same([...S3_OPERATIONS], ['versioning', 'object-lock', 'lifecycle', 'policy']))
let mutationRefused = false
try { S3_OPERATIONS.push('delete') } catch { mutationRefused = true }
ok('S3_OPERATIONS cannot be extended', mutationRefused && S3_OPERATIONS.length === 4)
ok('S3_ORIGIN is the fixed Paris endpoint', S3_ORIGIN === 'https://s3.fr-par.scw.cloud')
ok('validS3Bucket accepts DNS bucket boundaries', ['abc', 'a'.repeat(63), 'a-b', 'bucket-0123', 'a'.repeat(62) + '1'].every(validS3Bucket))
const badBuckets = ['ab', 'a'.repeat(64), '-abc', 'abc-', 'ABC', 'a_b', 'a.b', 'a b', 'a/b', 'a?b', 'a#b', 'abc\n', 'abc\r', '', 'ébc', 'ab\u0000c', null, 42, ['abc']]
ok('validS3Bucket rejects bad DNS, injection and non-string values', badBuckets.every((b) => validS3Bucket(b) === false), badBuckets.filter(validS3Bucket))

console.log('credential pair validation')
const withKey = (accessKeyId, secretAccessKey = PAIR.secretAccessKey) => validS3Pair({ ...PAIR, accessKeyId, secretAccessKey })
const goodIds = ['SCW' + 'A'.repeat(12), 'SCW' + 'B2'.repeat(6), 'SCW' + 'c'.repeat(40)]
ok('SCW alphanumeric IDs of 12–40 characters are accepted', goodIds.every((id) => withKey(id)))
ok('a UUID-like secret is accepted', validS3Pair({ ...PAIR, secretAccessKey: '12345678-1234-1234-1234-123456789abc' }))
ok('secret boundaries 20 and 128 are accepted', withKey(goodIds[0], 's'.repeat(20)) && withKey(goodIds[0], 's'.repeat(128)))
const badIds = [
  'SCW' + 'A'.repeat(12) + '@12345678-1234-1234-1234-123456789abc',
  '12345678-1234-1234-1234-123456789abc',
  'scw' + 'A'.repeat(16),
  'SCW' + 'A'.repeat(11),
  'SCW' + 'A'.repeat(41),
  'SCW' + 'A'.repeat(12) + '-',
  'SCW' + 'A'.repeat(12) + '_x',
  'SCW' + 'A'.repeat(12) + ' ',
  'SCW' + 'A'.repeat(12) + '\n',
  'SCW' + 'A'.repeat(12) + '\r',
  'SCW' + 'A'.repeat(12) + '"',
  'SCW' + 'A'.repeat(12) + '\\',
  'synthetic-safe-token-without-scw',
  'A'.repeat(40),
  '',
  null,
  42,
  ['SCWA'.repeat(5)]
]
ok('no ID accepts @, punctuation, UUID, non-SCW or non-string forms', badIds.every((id) => withKey(id) === false), badIds.filter((id) => withKey(id)))
const badSecrets = [
  's'.repeat(19), 's'.repeat(129), 'secret with space 1234567890', 'secret"quote_1234567890AB', "secret'squote_1234567890AB",
  'secret\\backslash_123456789', 'secret\nnewline_1234567890', 'secret\rreturn_1234567890A', 'secret:colon_1234567890AB',
  'secret@at_1234567890ABCD', 'secret#hash_1234567890AB', 'secret;semi_1234567890ABC', 'secret\ttab_123456789012AB',
  'secret\u0000null_1234567890', '', null, 123456789012345678901234
]
ok('secrets outside the safe 20–128 charset are rejected', badSecrets.every((s) => withKey(goodIds[0], s) === false), badSecrets.filter((s) => withKey(goodIds[0], s)))
const shared = 'SCW' + 'S'.repeat(16)
ok('access key ID and secret must differ', withKey(shared, shared) === false)
ok('missing fields, arrays, null and primitives are rejected', [null, undefined, [], 'pair', 7, {}, { ...PAIR, bucket: undefined }, { ...PAIR, accessKeyId: undefined }, { ...PAIR, secretAccessKey: undefined }].every((p) => validS3Pair(p) === false))
ok('extra metadata does not invalidate a pair', validS3Pair({ ...PAIR, label: 'synthetic', createdAt: 1 }) === true)
const hostile = { bucket: PAIR.bucket, get accessKeyId () { throw new Error('PRIVATE-FIXTURE') } }
ok('a pair with a throwing getter is rejected as boolean', validS3Pair(hostile) === false)

console.log('refusals before any process')
let called = 0
const never = async () => { called += 1; return reply(200, VERSION_ON) }
const badPairs = [null, {}, hostile, { ...PAIR, bucket: 'Bad_Bucket' }, { ...PAIR, bucket: 'abc\n' }, { ...PAIR, accessKeyId: 'SCW1234' }, { ...PAIR, accessKeyId: PAIR.secretAccessKey }, { ...PAIR, secretAccessKey: 'short' }, { ...PAIR, secretAccessKey: 'bad"secret_0123456789ABCD' }]
const badPairResults = []
for (const pair of badPairs) badPairResults.push(await readS3Config(pair, 'versioning', { exec: never }))
results.push(...badPairResults)
ok('invalid pairs are refused before any process', badPairResults.every((r) => same(r, { ok: false, code: 'invalid_pair' })), badPairResults)
const badOps = ['', 'GET', 'versioning=', 'object-lock ', ' policy', 'policy;', '__proto__', 'toString', 'DELETE', 'get', null, undefined, 7, {}, ['policy']]
const badOpResults = []
for (const op of badOps) badOpResults.push(await readS3Config(PAIR, op, { exec: never }))
results.push(...badOpResults)
ok('invalid operations are refused before any process', badOpResults.every((r) => same(r, { ok: false, code: 'invalid_operation' })), badOpResults)
ok('no process was spawned for refused inputs', called === 0)

console.log('curl request construction')
{
  const { result, calls } = await ask('object-lock', reply(200, LOCK()))
  const argv = calls[0].argv
  const arg = (flag) => argv[argv.indexOf(flag) + 1]
  ok('one call with the exact fixed HTTPS URL and query', calls.length === 1 && result.ok === true &&
    urlOf(calls) === `${S3_ORIGIN}/${PAIR.bucket}?object-lock=` && argv.filter((x) => x === '--url').length === 1 && argv.filter((x) => x.startsWith('http')).length === 1)
  ok('curl -q is first, GET only, AWS SigV4 Paris S3', argv[0] === '/usr/bin/curl' && argv[1] === '-q' && argv.includes('--silent') &&
    arg('--request') === 'GET' && arg('--aws-sigv4') === 'aws:amz:fr-par:s3' && arg('--config') === '-')
  ok('HTTPS only, no proxies/netrc, bounded time and size', arg('--proto') === '=https' && argv.includes('--tlsv1.2') && arg('--noproxy') === '*' && argv.includes('--no-netrc') &&
    arg('--connect-timeout') === '5' && arg('--max-time') === '12' && arg('--max-filesize') === '262144' && arg('--write-out') === '\n%{http_code}')
  ok('credentials are absent from argv and only on stdin', !JSON.stringify(argv).includes(PAIR.accessKeyId) && !JSON.stringify(argv).includes(PAIR.secretAccessKey) &&
    !JSON.stringify(argv).includes('user =') && calls[0].stdin === `user = "${PAIR.accessKeyId}:${PAIR.secretAccessKey}"\n`)
  ok('no redirect, retry, cookie, proxy or netrc flag', !['-L', '--location', '--retry', '--retry-all-errors', '-x', '--proxy', '--preproxy', '--cookie', '--cookie-jar', '--netrc-file', '--resolve'].some((f) => argv.includes(f)))
}

console.log('versioning')
{
  const enabled = await ask('versioning', reply(200, VERSION_ON))
  ok('enabled with S3 namespace', same(enabled.result, { ok: true, operation: 'versioning', status: 'enabled' }) && enabled.calls.length === 1 && urlOf(enabled.calls) === `${S3_ORIGIN}/${PAIR.bucket}?versioning=`, enabled.result)
  const decl = await ask('versioning', reply(200, '<?xml version="1.0" encoding="UTF-8"?>\n' + VERSION_ON))
  ok('XML declaration is tolerated', same(decl.result, { ok: true, operation: 'versioning', status: 'enabled' }), decl.result)
  const suspended = await ask('versioning', reply(200, VERSION_SUSPENDED))
  ok('suspended is reported as suspended', same(suspended.result, { ok: true, operation: 'versioning', status: 'suspended' }), suspended.result)
  const unversioned = await ask('versioning', reply(200, VERSION_EMPTY))
  ok('absent status means unversioned', same(unversioned.result, { ok: true, operation: 'versioning', status: 'unversioned' }), unversioned.result)
  for (const [name, body] of [
    ['unknown status', '<VersioningConfiguration><Status>Paused</Status></VersioningConfiguration>'],
    ['duplicate status', '<VersioningConfiguration><Status>Enabled</Status><Status>Enabled</Status></VersioningConfiguration>'],
    ['wrong root', '<Other/>'],
    ['foreign namespace', '<VersioningConfiguration xmlns="urn:test"><Status>Enabled</Status></VersioningConfiguration>'],
    ['DTD is refused', '<!DOCTYPE x [<!ENTITY a "b">]><VersioningConfiguration><Status>Enabled</Status></VersioningConfiguration>'],
    ['NUL is refused', Buffer.from('<VersioningConfiguration>\u0000</VersioningConfiguration>', 'utf8')],
    ['invalid UTF-8 is refused', Buffer.from([0x3c, 0x56, 0xff, 0x3e])]
  ]) {
    const bad = await ask('versioning', reply(200, body))
    ok(`invalid versioning (${name}) is a fixed invalid_response`, same(bad.result, { ok: false, code: 'invalid_response', httpStatus: 200 }) && bad.calls.length === 1, bad.result)
  }
}

console.log('object lock')
{
  const days = await ask('object-lock', reply(200, LOCK('COMPLIANCE', 'Days', 14)))
  ok('COMPLIANCE default retention in days', same(days.result, { ok: true, operation: 'object-lock', status: 'enabled', defaultRetention: { mode: 'COMPLIANCE', days: 14 } }) &&
    days.calls.length === 1 && urlOf(days.calls) === `${S3_ORIGIN}/${PAIR.bucket}?object-lock=`, days.result)
  const years = await ask('object-lock', reply(200, LOCK('GOVERNANCE', 'Years', 2)))
  ok('GOVERNANCE default retention in years', same(years.result, { ok: true, operation: 'object-lock', status: 'enabled', defaultRetention: { mode: 'GOVERNANCE', years: 2 } }), years.result)
  const empty = await ask('object-lock', reply(200, LOCK_EMPTY))
  ok('enabled without a default rule gives null retention', same(empty.result, { ok: true, operation: 'object-lock', status: 'enabled', defaultRetention: null }), empty.result)
  const rule = `<Rule><DefaultRetention><Mode>COMPLIANCE</Mode><Days>1</Days></DefaultRetention></Rule>`
  for (const [name, body] of [
    ['bad mode', LOCK('BAD', 'Days', 14)],
    ['both days and years', `<ObjectLockConfiguration${NS}><ObjectLockEnabled>Enabled</ObjectLockEnabled><Rule><DefaultRetention><Mode>COMPLIANCE</Mode><Days>1</Days><Years>1</Years></DefaultRetention></Rule></ObjectLockConfiguration>`],
    ['zero days', LOCK('COMPLIANCE', 'Days', 0)],
    ['leading-zero days', LOCK('COMPLIANCE', 'Days', '014')],
    ['extra retention child', `<ObjectLockConfiguration${NS}><ObjectLockEnabled>Enabled</ObjectLockEnabled><Rule><DefaultRetention><Mode>COMPLIANCE</Mode><Days>1</Days><Other>x</Other></DefaultRetention></Rule></ObjectLockConfiguration>`],
    ['missing enabled flag', `<ObjectLockConfiguration${NS}>${rule}</ObjectLockConfiguration>`],
    ['disabled flag', `<ObjectLockConfiguration${NS}><ObjectLockEnabled>Disabled</ObjectLockEnabled></ObjectLockConfiguration>`],
    ['duplicate rule', `<ObjectLockConfiguration${NS}><ObjectLockEnabled>Enabled</ObjectLockEnabled>${rule}${rule}</ObjectLockConfiguration>`]
  ]) {
    const bad = await ask('object-lock', reply(200, body))
    ok(`invalid object lock (${name}) is a fixed invalid_response`, same(bad.result, { ok: false, code: 'invalid_response', httpStatus: 200 }), bad.result)
  }
  const missing = await ask('object-lock', reply(404, ERR('ObjectLockConfigurationNotFoundError')))
  ok('exact 404 code means missing configuration', same(missing.result, { ok: true, operation: 'object-lock', status: 'missing', defaultRetention: null }), missing.result)
  const missingNs = await ask('object-lock', reply(404, `<Error${NS}><Code>ObjectLockConfigurationNotFoundError</Code><Message>PRIVATE-FIXTURE</Message></Error>`))
  ok('missing 404 with S3 namespace and message does not leak', same(missingNs.result, { ok: true, operation: 'object-lock', status: 'missing', defaultRetention: null }), missingNs.result)
  await expectFailure('a different 404 code is http_error 404', 'object-lock', reply(404, ERR('NoSuchBucket')), { code: 'http_error', httpStatus: 404 })
  await expectFailure('a DTD in a 404 error cannot turn it into missing', 'object-lock', reply(404, '<!DOCTYPE x>' + ERR('ObjectLockConfigurationNotFoundError')), { code: 'http_error', httpStatus: 404 })
  await expectFailure('403 is access_denied even with a missing-config body', 'object-lock', reply(403, ERR('ObjectLockConfigurationNotFoundError')), { code: 'access_denied', httpStatus: 403 })
}

console.log('lifecycle')
{
  const scopes = [
    ['exact kim/v1/', RULE('<Filter><Prefix>kim/v1/</Prefix></Filter>'), true],
    ['descendant kim/v1/locks/', RULE('<Filter><Prefix>kim/v1/locks/</Prefix></Filter>'), true],
    ['ancestor kim/', RULE('<Filter><Prefix>kim/</Prefix></Filter>'), true],
    ['legacy single-letter ancestor', RULE('<Prefix>k</Prefix>'), true],
    ['empty Filter prefix', RULE('<Filter><Prefix></Prefix></Filter>'), true],
    ['empty legacy prefix', RULE('<Prefix/>'), true],
    ['no scope at all', RULE(''), true],
    ['tag-only Filter', RULE('<Filter><Tag><Key>a</Key><Value>b</Value></Tag></Filter>'), true],
    ['And with tag only', RULE('<Filter><And><Tag><Key>a</Key><Value>b</Value></Tag></And></Filter>'), true],
    ['legacy prefix plus Filter', RULE('<Prefix>private/</Prefix><Filter><Prefix>other/</Prefix></Filter>'), true],
    ['two Filter prefixes', RULE('<Filter><Prefix>private/</Prefix></Filter><Filter><Prefix>other/</Prefix></Filter>'), true],
    ['prefix nested in unknown place', RULE('<Filter><Or><Prefix>private/</Prefix></Or></Filter>'), true],
    ['unrelated private/', RULE('<Filter><Prefix>private/</Prefix></Filter>'), false],
    ['unrelated sibling kim/v10/', RULE('<Filter><Prefix>kim/v10/</Prefix></Filter>'), false],
    ['And private/ plus tag', RULE('<Filter><And><Prefix>private/</Prefix><Tag><Key>a</Key><Value>b</Value></Tag></And></Filter>'), false],
    ['And kim/v1/data plus tag', RULE('<Filter><And><Prefix>kim/v1/data</Prefix><Tag><Key>a</Key><Value>b</Value></Tag></And></Filter>'), true]
  ]
  for (const [name, scope, overlap] of scopes) {
    const got = await ask('lifecycle', reply(200, LC(scope)))
    ok(`${name}: active rule overlap=${overlap}`, same(got.result, { ok: true, operation: 'lifecycle', status: 'present', activeRules: 1, overlap }) &&
      got.calls.length === 1 && urlOf(got.calls) === `${S3_ORIGIN}/${PAIR.bucket}?lifecycle=`, got.result)
  }
  const disabled = await ask('lifecycle', reply(200, LC(RULE('<Filter><Prefix>kim/v1/</Prefix></Filter>', 'Disabled'))))
  ok('disabled kim/v1/ rule is neither active nor overlapping', same(disabled.result, { ok: true, operation: 'lifecycle', status: 'present', activeRules: 0, overlap: false }), disabled.result)
  const mixedSafe = await ask('lifecycle', reply(200, LC(RULE('<Filter><Prefix>kim/v1/</Prefix></Filter>', 'Disabled') + RULE('<Filter><Prefix>private/</Prefix></Filter>'))))
  ok('disabled ancestor plus unrelated active rule stays overlap=false', same(mixedSafe.result, { ok: true, operation: 'lifecycle', status: 'present', activeRules: 1, overlap: false }), mixedSafe.result)
  const mixedUnsafe = await ask('lifecycle', reply(200, LC(RULE('<Filter><Prefix>private/</Prefix></Filter>') + RULE('<Filter><Prefix>kim/v1/data</Prefix></Filter>'))))
  ok('two active rules count and any overlap flags true', same(mixedUnsafe.result, { ok: true, operation: 'lifecycle', status: 'present', activeRules: 2, overlap: true }), mixedUnsafe.result)
  const missing = await ask('lifecycle', reply(404, ERR('NoSuchLifecycleConfiguration')))
  ok('exact 404 lifecycle code means missing configuration', same(missing.result, { ok: true, operation: 'lifecycle', status: 'missing', activeRules: 0, overlap: false }), missing.result)
  await expectFailure('lifecycle 404 with another code is http_error', 'lifecycle', reply(404, ERR('NoSuchBucket')), { code: 'http_error', httpStatus: 404 })
  for (const [name, body] of [
    ['empty configuration', `<LifecycleConfiguration${NS}/>`],
    ['non-Rule child', LC('<Rule><Status>Enabled</Status><Prefix>private/</Prefix></Rule><Other/>')],
    ['missing Status', LC('<Rule><Prefix>private/</Prefix></Rule>')],
    ['bad Status', LC('<Rule><Status>Paused</Status><Prefix>private/</Prefix></Rule>')],
    ['duplicate Status', LC('<Rule><Status>Enabled</Status><Status>Enabled</Status><Prefix>private/</Prefix></Rule>')],
    ['wrong root', '<Other/>']
  ]) {
    const bad = await ask('lifecycle', reply(200, body))
    ok(`invalid lifecycle (${name}) is a fixed invalid_response`, same(bad.result, { ok: false, code: 'invalid_response', httpStatus: 200 }), bad.result)
  }
}

console.log('policy')
{
  const text = '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Resource":"PRIVATE-FIXTURE"}]}'
  const present = await ask('policy', reply(200, text))
  ok('policy Statement presence without a body leak', same(present.result, { ok: true, operation: 'policy', status: 'present' }) &&
    present.calls.length === 1 && urlOf(present.calls) === `${S3_ORIGIN}/${PAIR.bucket}?policy=`, present.result)
  const pretty = await ask('policy', reply(200, '{\n  "Statement": {\n    "Effect": "Allow"\n  }\n}\n'))
  ok('pretty-printed JSON with a Statement object and trailing newline is present', same(pretty.result, { ok: true, operation: 'policy', status: 'present' }), pretty.result)
  for (const [name, body] of [
    ['empty Statement array', '{"Statement":[]}'],
    ['empty Statement object', '{"Statement":{}}'],
    ['missing Statement', '{"Version":"2012-10-17"}'],
    ['top-level array', '[{"Statement":[]}]'],
    ['JSON null', 'null'],
    ['invalid JSON', '{not json'],
    ['XML instead of JSON', '<Error><Code>NoSuchBucketPolicy</Code></Error>'],
    ['raw marker', 'PRIVATE-FIXTURE']
  ]) {
    const bad = await ask('policy', reply(200, body))
    ok(`invalid policy (${name}) is a fixed invalid_response`, same(bad.result, { ok: false, code: 'invalid_response', httpStatus: 200 }), bad.result)
  }
  const missing = await ask('policy', reply(404, `<Error${NS}><Code>NoSuchBucketPolicy</Code><Message>PRIVATE-FIXTURE</Message></Error>`))
  ok('exact 404 policy code means missing configuration', same(missing.result, { ok: true, operation: 'policy', status: 'missing' }), missing.result)
  await expectFailure('unknown 404 policy code is http_error', 'policy', reply(404, ERR('NoSuchBucket')), { code: 'http_error', httpStatus: 404 })
  await expectFailure('a 404 with an invalid body is never missing', 'policy', reply(404, '<html>PRIVATE-FIXTURE</html>'), { code: 'http_error', httpStatus: 404 })
}

console.log('HTTP, transport and parsing failures')
{
  await expectFailure('401 is access_denied without raw details', 'policy', reply(401, `PRIVATE-FIXTURE ${PAIR.secretAccessKey} Authorization: x-amz`), { code: 'access_denied', httpStatus: 401 })
  await expectFailure('403 is access_denied without raw details', 'lifecycle', reply(403, `<Error><Code>AccessDenied</Code><Message>PRIVATE-FIXTURE ${PAIR.secretAccessKey}</Message></Error>`), { code: 'access_denied', httpStatus: 403 })
  await expectFailure('500 is a fixed http_error', 'versioning', reply(500, `PRIVATE-FIXTURE ${PAIR.accessKeyId}`), { code: 'http_error', httpStatus: 500 })
  await expectFailure('302 is not followed and returns http_error', 'policy', reply(302, `PRIVATE-FIXTURE ${PAIR.bucket}`), { code: 'http_error', httpStatus: 302 })
  await expectFailure('204 is not a success', 'versioning', reply(204, ''), { code: 'http_error', httpStatus: 204 })
  await expectFailure('unknown 404 on versioning is http_error', 'versioning', reply(404, ERR('NoSuchBucket')), { code: 'http_error', httpStatus: 404 })
  await expectFailure('404 with DTD is not treated as known missing config', 'policy', reply(404, '<!DOCTYPE x [<!ENTITY a "b">]>' + ERR('NoSuchBucketPolicy')), { code: 'http_error', httpStatus: 404 })

  await expectFailure('curl timeout exit 28 is fixed timeout', 'versioning', { code: 28, out: Buffer.alloc(0) }, { code: 'timeout' })
  await expectFailure('hard-kill timeout is fixed timeout', 'versioning', { code: null, timedOut: true, out: Buffer.alloc(0) }, { code: 'timeout' })
  await expectFailure('curl max-filesize exit 63 is response_too_large', 'versioning', { code: 63, out: Buffer.alloc(0) }, { code: 'response_too_large' })
  await expectFailure('stream overflow is response_too_large', 'versioning', { code: 0, tooLarge: true, out: Buffer.alloc(0) }, { code: 'response_too_large' })
  await expectFailure('other curl exit is network_error', 'versioning', { code: 7, out: Buffer.alloc(0) }, { code: 'network_error' })
  await expectFailure('spawn failure is curl_unavailable', 'versioning', { code: null, spawnError: true, out: Buffer.alloc(0) }, { code: 'curl_unavailable' })
  await expectFailure('exec rejection with a secret in its message stays network_error', 'versioning', new Error(`boom ${PAIR.secretAccessKey}`), { code: 'network_error' })
  await expectFailure('exec resolving nothing is network_error', 'versioning', undefined, { code: 'network_error' })
  await expectFailure('missing HTTP status line is invalid_response', 'versioning', replyOut(Buffer.from('<VersioningConfiguration/>')), { code: 'invalid_response' })
  await expectFailure('non-numeric HTTP status is invalid_response', 'versioning', replyOut(Buffer.from('<VersioningConfiguration/>\nabc')), { code: 'invalid_response' })
  await expectFailure('overlong HTTP status is invalid_response', 'versioning', replyOut(Buffer.from('<VersioningConfiguration/>\n2000')), { code: 'invalid_response' })
  await expectFailure('body over LIMIT is response_too_large', 'versioning', replyOut(Buffer.concat([Buffer.alloc(262145, 0x61), Buffer.from('\n200')])), { code: 'response_too_large' })
  await expectFailure('stdout over the hard cap is response_too_large', 'versioning', replyOut(Buffer.alloc(262144 + 17, 0x61)), { code: 'response_too_large' })
}

console.log('sanitization')
{
  const all = JSON.stringify(results)
  ok('results are plain JSON objects with boolean ok', results.length > 20 && results.every((r) => r && typeof r === 'object' && !Array.isArray(r) && typeof r.ok === 'boolean'))
  ok('results never contain raw XML, headers, markers or exceptions', !all.includes('<') && !all.includes('PRIVATE-FIXTURE') && !all.includes('Authorization') && !all.includes('x-amz') && !all.includes('Traceback') && !all.includes('boom'))
  ok('results never contain the synthetic bucket, access key, secret or curl config', ![PAIR.bucket, PAIR.accessKeyId, PAIR.secretAccessKey, 'user =', 'synthetic-secret'].some((s) => all.includes(s)))
  ok('every successful result has only whitelisted status fields', results.filter((r) => r.ok).every((r) => {
    const allowed = ['ok', 'operation', 'status', 'defaultRetention', 'activeRules', 'overlap']
    return Object.keys(r).every((k) => allowed.includes(k)) && !('code' in r) && !('httpStatus' in r)
  }))
}

console.log('local tooling (no network)')
{
  let curlHelp = ''
  try { curlHelp = execFileSync('/usr/bin/curl', ['-q', '--help', 'auth'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch {}
  ok('/usr/bin/curl advertises --aws-sigv4', curlHelp.includes('--aws-sigv4'))
  let pyOut = ''
  try { pyOut = execFileSync('/usr/bin/python3', ['-I', '-S', '-B', '-c', 'import xml.etree.ElementTree, json; print("ok")'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch {}
  ok('/usr/bin/python3 -I -S -B provides the XML stdlib', pyOut.trim() === 'ok', pyOut)
}

console.log(failed === 0 ? '\nPASS: offline S3 configuration checks' : `\nFAIL: ${failed} check(s)`)
process.exit(failed === 0 ? 0 : 1)
