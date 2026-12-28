// kybernos-vault — read-only Scaleway Paris S3 configuration summary for one credential pair.
// No objects are read, nothing is written, redirects and proxies are disabled, and credentials only reach
// `/usr/bin/curl` through its stdin config. Results are plain sanitized objects: never a raw body, header,
// identifier, secret or exception.
//
// Success: { ok: true, operation, ... }
//   versioning  { status: 'enabled' | 'suspended' | 'unversioned' }
//   object-lock { status: 'enabled' | 'missing', defaultRetention: null | { mode, days|years } }
//   lifecycle   { status: 'present' | 'missing', activeRules, overlap }  // overlap with kim/v1/
//   policy      { status: 'present' | 'missing' }
// Failure: { ok: false, code, httpStatus? } with code one of:
//   invalid_pair, invalid_operation, curl_unavailable, timeout, network_error, response_too_large,
//   invalid_response, access_denied, http_error
import { spawn } from 'node:child_process'
import { TextDecoder } from 'node:util'

export const S3_OPERATIONS = Object.freeze(['versioning', 'object-lock', 'lifecycle', 'policy'])
export const S3_ORIGIN = 'https://s3.fr-par.scw.cloud'

const CURL = '/usr/bin/curl'
const PYTHON = '/usr/bin/python3'
const LIMIT = 262144
const STATUS_LIMIT = LIMIT + 16 // room for "\n%{http_code}"
const PYTHON_LIMIT = 65536
const CONNECT_TIMEOUT_S = 5
const MAX_TIME_S = 12
const CURL_KILL_MS = 15_000
const PYTHON_KILL_MS = 4000

// Match the entire input, including any trailing control characters.
const BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9](?![\s\S])/
const ACCESS = /^SCW[A-Za-z0-9]{12,40}(?![\s\S])/
const SECRET = /^[A-Za-z0-9_+/=.-]{20,128}(?![\s\S])/ // UUID-like secrets are inside this allowlist

const MISSING = Object.freeze({
  'object-lock': 'ObjectLockConfigurationNotFoundError',
  lifecycle: 'NoSuchLifecycleConfiguration',
  policy: 'NoSuchBucketPolicy'
})

/** True only for a DNS-safe lowercase bucket name of 3–63 letters, digits and inner hyphens. */
export function validS3Bucket (name) {
  return typeof name === 'string' && BUCKET.test(name)
}

/** True only for a SCW alphanumeric access key ID and a safe secret (UUID-like allowed) that differ. */
export function validS3Pair (pair) {
  try {
    if (!pair || typeof pair !== 'object' || Array.isArray(pair)) return false
    const { bucket, accessKeyId, secretAccessKey } = pair
    return validS3Bucket(bucket) &&
      typeof accessKeyId === 'string' && ACCESS.test(accessKeyId) &&
      typeof secretAccessKey === 'string' && SECRET.test(secretAccessKey) &&
      accessKeyId !== secretAccessKey
  } catch {
    return false
  }
}

function curlArgv (bucket, operation) {
  return [CURL, '-q', '--silent', '--proto', '=https', '--tlsv1.2', '--noproxy', '*', '--no-netrc',
    '--connect-timeout', String(CONNECT_TIMEOUT_S), '--max-time', String(MAX_TIME_S),
    '--max-filesize', String(LIMIT), '--request', 'GET', '--config', '-',
    '--aws-sigv4', 'aws:amz:fr-par:s3', '--write-out', '\n%{http_code}',
    '--url', `${S3_ORIGIN}/${bucket}?${operation}=`]
}

// Run one local process with a minimal environment, stderr discarded, bounded output and a hard kill timer.
function collect (command, args, input, killMs, maxOut) {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(command, args, { env: { LC_ALL: 'C' }, stdio: ['pipe', 'pipe', 'ignore'] })
    } catch {
      resolve({ code: null, out: Buffer.alloc(0), timedOut: false, tooLarge: false, spawnError: true })
      return
    }
    const chunks = []
    let size = 0
    let settled = false
    let timer = null
    const done = (value) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve(value)
    }
    timer = setTimeout(() => {
      child.kill('SIGKILL')
      done({ code: null, out: Buffer.alloc(0), timedOut: true, tooLarge: false, spawnError: false })
    }, killMs)
    child.on('error', () => done({ code: null, out: Buffer.alloc(0), timedOut: false, tooLarge: false, spawnError: true }))
    child.stdout.on('data', (chunk) => {
      size += chunk.length
      if (size > maxOut) {
        child.kill('SIGKILL')
        done({ code: null, out: Buffer.alloc(0), timedOut: false, tooLarge: true, spawnError: false })
        return
      }
      chunks.push(chunk)
    })
    child.on('close', (code) => done({ code, out: Buffer.concat(chunks), timedOut: false, tooLarge: false, spawnError: false }))
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
}

const runCurl = (argv, stdin) => collect(argv[0], argv.slice(1), stdin, CURL_KILL_MS, STATUS_LIMIT)

// The body never reaches argv or the environment. `-I -S -B` = isolated, no site packages, no bytecode writes.
const XML_SCRIPT = String.raw`
import json, re, sys
import xml.etree.ElementTree as ET

S3 = 'http://s3.amazonaws.com/doc/2006-03-01/'
PREFIX = 'kim/v1/'
MISSING = ('ObjectLockConfigurationNotFoundError', 'NoSuchLifecycleConfiguration', 'NoSuchBucketPolicy')

class Bad(Exception):
    pass

def parse(body, expected):
    # A DTD, entity declaration, comment or CDATA starts with '<!': refuse all of them before parsing.
    if not body or b'\x00' in body or b'<!' in body:
        raise Bad()
    try:
        root = ET.fromstring(body.decode('utf-8'))
    except Exception:
        raise Bad()
    for node in root.iter():
        tag = node.tag
        if tag.startswith('{'):
            if not tag.startswith('{' + S3 + '}'):
                raise Bad()
            node.tag = tag[len(S3) + 2:]
    if root.tag != expected:
        raise Bad()
    return root

def one(node, name):
    found = node.findall(name)
    if len(found) != 1:
        raise Bad()
    return found[0]

def versioning(root):
    statuses = root.findall('Status')
    if any(n.tag not in ('Status', 'MfaDelete', 'MFADelete') or len(n) for n in root) or (root.text or '').strip():
        raise Bad()
    if not statuses:
        return {'ok': True, 'status': 'unversioned'}
    if len(statuses) != 1:
        raise Bad()
    value = statuses[0].text
    if value == 'Enabled':
        return {'ok': True, 'status': 'enabled'}
    if value == 'Suspended':
        return {'ok': True, 'status': 'suspended'}
    raise Bad()

def object_lock(root):
    if one(root, 'ObjectLockEnabled').text != 'Enabled':
        raise Bad()
    rules = root.findall('Rule')
    if not rules:
        if len(list(root)) != 1:
            raise Bad()
        return {'ok': True, 'status': 'enabled', 'defaultRetention': None}
    if len(rules) != 1 or len(list(root)) != 2:
        raise Bad()
    rule = rules[0]
    if len(list(rule)) != 1:
        raise Bad()
    retention = one(rule, 'DefaultRetention')
    if len(list(retention)) != 2:
        raise Bad()
    mode = one(retention, 'Mode').text
    if mode not in ('COMPLIANCE', 'GOVERNANCE'):
        raise Bad()
    days = retention.findall('Days')
    years = retention.findall('Years')
    if len(days) + len(years) != 1:
        raise Bad()
    value = (days or years)[0].text or ''
    if not re.fullmatch(r'[1-9][0-9]{0,5}', value):
        raise Bad()
    out = {'mode': mode}
    out['days' if days else 'years'] = int(value)
    return {'ok': True, 'status': 'enabled', 'defaultRetention': out}

def overlaps(rule):
    prefixes = rule.findall('Prefix') + rule.findall('Filter/Prefix') + rule.findall('Filter/And/Prefix')
    # Missing, tag-only, duplicated or nested-outside-the-known-shape scope cannot be dismissed.
    if (len(prefixes) != 1 or len(prefixes[0]) or len(rule.findall('Filter')) > 1 or
            len(list(rule.iter('Prefix'))) != 1 or
            (rule.find('Prefix') is not None and rule.find('Filter') is not None)):
        return True
    prefix = prefixes[0].text or ''
    return PREFIX.startswith(prefix) or prefix.startswith(PREFIX)

def lifecycle(root):
    rules = root.findall('Rule')
    if not rules or len(rules) != len(root):
        raise Bad()
    active = 0
    overlap = False
    for rule in rules:
        status = one(rule, 'Status').text
        if status not in ('Enabled', 'Disabled'):
            raise Bad()
        if status == 'Enabled':
            active += 1
            if overlaps(rule):
                overlap = True
    return {'ok': True, 'status': 'present', 'activeRules': active, 'overlap': overlap}

def summarize(mode, body):
    if mode == 'error':
        code = one(parse(body, 'Error'), 'Code').text
        if code not in MISSING:
            raise Bad()
        return {'ok': True, 'code': code}
    expected = {'versioning': 'VersioningConfiguration',
                'object-lock': 'ObjectLockConfiguration',
                'lifecycle': 'LifecycleConfiguration'}[mode]
    root = parse(body, expected)
    if mode == 'versioning':
        return versioning(root)
    if mode == 'object-lock':
        return object_lock(root)
    return lifecycle(root)

try:
    mode = sys.argv[1]
    if mode not in ('error', 'versioning', 'object-lock', 'lifecycle'):
        raise Bad()
    result = summarize(mode, sys.stdin.buffer.read())
except Exception:
    result = {'ok': False}
sys.stdout.write(json.dumps(result, separators=(',', ':')))
`

async function parseXml (mode, body) {
  const got = await collect(PYTHON, ['-I', '-S', '-B', '-c', XML_SCRIPT, mode], body, PYTHON_KILL_MS, PYTHON_LIMIT)
  if (got.spawnError || got.timedOut || got.tooLarge || got.code !== 0) return null
  try {
    const parsed = JSON.parse(got.out.toString('utf8'))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

const decoder = new TextDecoder('utf-8', { fatal: true })
const badResponse = (httpStatus) => ({ ok: false, code: 'invalid_response', httpStatus })

function missingSummary (operation) {
  if (operation === 'object-lock') return { ok: true, operation, status: 'missing', defaultRetention: null }
  if (operation === 'lifecycle') return { ok: true, operation, status: 'missing', activeRules: 0, overlap: false }
  return { ok: true, operation, status: 'missing' }
}

// Copy only whitelisted fields out of the parser result.
function summarize (operation, parsed) {
  if (operation === 'versioning') {
    return parsed.ok === true && ['enabled', 'suspended', 'unversioned'].includes(parsed.status)
      ? { ok: true, operation, status: parsed.status }
      : null
  }
  if (operation === 'object-lock') {
    if (parsed.ok !== true || parsed.status !== 'enabled') return null
    const r = parsed.defaultRetention
    if (r === null) return { ok: true, operation, status: 'enabled', defaultRetention: null }
    if (!r || typeof r !== 'object' || !['COMPLIANCE', 'GOVERNANCE'].includes(r.mode)) return null
    const days = r.days !== undefined && !('years' in r) && Number.isInteger(r.days) && r.days >= 1 && r.days <= 999999
    const years = r.years !== undefined && !('days' in r) && Number.isInteger(r.years) && r.years >= 1 && r.years <= 999999
    if (!days && !years) return null
    const defaultRetention = days ? { mode: r.mode, days: r.days } : { mode: r.mode, years: r.years }
    return { ok: true, operation, status: 'enabled', defaultRetention }
  }
  if (operation === 'lifecycle') {
    if (parsed.ok !== true || parsed.status !== 'present' || !Number.isInteger(parsed.activeRules) ||
      parsed.activeRules < 0 || typeof parsed.overlap !== 'boolean') return null
    return { ok: true, operation, status: 'present', activeRules: parsed.activeRules, overlap: parsed.overlap }
  }
  return null
}

/**
 * Read one S3 configuration summary for `operation`. The optional third argument exists for offline tests
 * (`{ exec(argv, stdin) }`); callers normally pass neither. It never rejects.
 */
export async function readS3Config (pair, operation, options = {}) {
  if (!validS3Pair(pair)) return { ok: false, code: 'invalid_pair' }
  if (typeof operation !== 'string' || !S3_OPERATIONS.includes(operation)) return { ok: false, code: 'invalid_operation' }
  try {
    const exec = typeof options?.exec === 'function' ? options.exec : runCurl
    let got
    try {
      // The validated pair is the only content of the stdin config; no secret is ever in argv or env.
      got = await exec(curlArgv(pair.bucket, operation), `user = "${pair.accessKeyId}:${pair.secretAccessKey}"\n`)
    } catch {
      return { ok: false, code: 'network_error' }
    }
    if (!got || typeof got !== 'object') return { ok: false, code: 'network_error' }
    if (got.spawnError === true) return { ok: false, code: 'curl_unavailable' }
    if (got.timedOut === true || got.code === 28) return { ok: false, code: 'timeout' }
    if (got.tooLarge === true || got.code === 63) return { ok: false, code: 'response_too_large' }
    if (got.code !== 0) return { ok: false, code: 'network_error' }

    const out = Buffer.isBuffer(got.out) ? got.out : (got.out instanceof Uint8Array ? Buffer.from(got.out) : Buffer.alloc(0))
    if (out.length > STATUS_LIMIT) return { ok: false, code: 'response_too_large' }
    const cut = out.lastIndexOf(10)
    if (cut < 0) return { ok: false, code: 'invalid_response' }
    const statusText = out.subarray(cut + 1).toString('latin1')
    if (!/^[1-5][0-9]{2}(?![\s\S])/.test(statusText)) return { ok: false, code: 'invalid_response' }
    const httpStatus = Number(statusText)
    const body = out.subarray(0, cut)
    if (body.length > LIMIT) return { ok: false, code: 'response_too_large' }

    if (httpStatus === 404 && MISSING[operation]) {
      const parsed = await parseXml('error', body)
      if (parsed && parsed.ok === true && parsed.code === MISSING[operation]) return missingSummary(operation)
      return { ok: false, code: 'http_error', httpStatus }
    }
    if (httpStatus === 401 || httpStatus === 403) return { ok: false, code: 'access_denied', httpStatus }
    if (httpStatus !== 200) return { ok: false, code: 'http_error', httpStatus }

    if (operation === 'policy') {
      let policy
      try {
        policy = JSON.parse(decoder.decode(body))
      } catch {
        return badResponse(httpStatus)
      }
      if (!policy || typeof policy !== 'object' || Array.isArray(policy)) return badResponse(httpStatus)
      const statement = policy.Statement
      const present = Array.isArray(statement)
        ? statement.length > 0
        : !!statement && typeof statement === 'object' && Object.keys(statement).length > 0
      return present ? { ok: true, operation, status: 'present' } : badResponse(httpStatus)
    }
    const parsed = await parseXml(operation, body)
    if (!parsed || parsed.ok !== true) return badResponse(httpStatus)
    return summarize(operation, parsed) || badResponse(httpStatus)
  } catch {
    return { ok: false, code: 'invalid_response' }
  }
}
