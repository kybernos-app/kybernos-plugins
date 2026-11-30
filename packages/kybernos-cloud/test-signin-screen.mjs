#!/usr/bin/env node
// The e-mail sign-in page (client.js): the words it says for each answer of the host, the terms sentence, and how it is wired. The page itself is seen on a
// sandbox; this runs without React.
//
//   node packages/kybernos-cloud/test-signin-screen.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CODE_LENGTH, classify } from './signin-email.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, 'client.js'), 'utf8')
const between = (from, to) => {
  const a = source.indexOf(from)
  const b = source.indexOf(to, a)
  assert.ok(a >= 0 && b > a, 'block not found: ' + from)
  return source.slice(a, b)
}
let passed = 0
const test = (name, run) => { run(); passed += 1; console.log('  ✓ ' + name) }

const words = new Function(between('// <signin-words>', '// </signin-words>') + '\nreturn { SIGNIN_CODE_LENGTH, SIGNIN_CODE_TRIES, SIGNIN_ERRORS, signInWords, signInDocs, signInTermsKey, signInSentence }')()

// The two dictionaries, as written: { key: sentence }.
const dictionary = (from, to) => {
  const out = {}
  for (const m of between(from, to).matchAll(/^ {8}([A-Za-z][A-Za-z0-9_]*): '((?:\\.|[^'\\])*)',?$/gm)) out[m[1]] = m[2]
  return out
}
const fr = dictionary('      fr: {', '      en: {')
const en = dictionary('      en: {', '\n      },')

test('the page and the host agree on the number of digits', () => {
  assert.equal(words.SIGNIN_CODE_LENGTH, CODE_LENGTH)
})

test('every refusal the host can report has its own sentence, or the plain « something went wrong »', () => {
  // The words `classify` produces, from the server's answers it knows.
  const answers = [
    { status: 0 }, { status: 429 }, { status: 423, body: { code: 'ACCOUNT_LOCKED' } }, { status: 401, body: { code: 'INVALID_TWO_FACTOR_COOKIE' } },
    { status: 429, body: { code: 'TOO_MANY_ATTEMPTS' } }, { status: 403, body: { code: 'TOO_MANY_ATTEMPTS' } }, { status: 400, body: { code: 'OTP_EXPIRED' } },
    { status: 400, body: { code: 'INVALID_OTP' } }, { status: 403, body: { code: 'REGISTRATION_CLOSED' } }, { status: 400, body: { code: 'TERMS_REQUIRED' } },
    { status: 400, body: { code: 'INVALID_EMAIL' } }, { status: 500 },
  ]
  for (const res of answers) {
    const refusal = classify({ headers: {}, body: {}, ...res })
    // The page deals with these two by itself: another step, never a sentence.
    if (refusal.error === 'terms_required' || refusal.error === 'unsupported') continue
    const said = words.signInWords(refusal, null)
    assert.ok(refusal.error === 'failed' ? said.key === 'siFailed' : said.key !== 'siFailed', refusal.error + ' → ' + said.key)
  }
  assert.equal(words.signInWords({ error: 'something_new' }, null).key, 'siFailed')
  assert.equal(words.signInWords({ error: 'toString' }, null).key, 'siFailed', 'a word of the language itself is not a refusal')
  assert.equal(words.signInWords(null, null).key, 'siFailed')
  assert.equal(words.signInWords({ error: 'busy' }, null).key, 'siBusy')
})

test('a wrong code says how many tries are left, then asks for a new code', () => {
  const tries = words.SIGNIN_CODE_TRIES
  assert.deepEqual(words.signInWords({ error: 'wrong_code' }, tries - 1), { key: 'siWrong', n: 4 })
  assert.deepEqual(words.signInWords({ error: 'wrong_code' }, 1), { key: 'siWrongLast', n: 1 })
  assert.deepEqual(words.signInWords({ error: 'wrong_code' }, 0), { key: 'siTooMany' })
  assert.deepEqual(words.signInWords({ error: 'wrong_code' }, null), { key: 'siWrongPlain' }, 'the second step counts nothing')
})

test('the terms sentence names the documents the server publishes, and only web addresses', () => {
  const both = { ok: true, terms: { version: '1', url: 'https://example.test/terms' }, privacy: { version: '1', url: 'http://example.test/privacy' } }
  assert.deepEqual(words.signInDocs(both), ['terms', 'privacy'])
  assert.deepEqual(words.signInDocs({ ...both, privacy: null }), ['terms'])
  assert.deepEqual(words.signInDocs({ ...both, terms: { url: 'javascript:alert(1)' } }), ['privacy'])
  assert.deepEqual(words.signInDocs({ ok: false }), [])
  assert.deepEqual(words.signInDocs(null), [])
  assert.equal(words.signInTermsKey([], false), null)
  assert.equal(words.signInTermsKey(['terms', 'privacy'], false), 'siGoOnBoth')
  assert.equal(words.signInTermsKey(['privacy'], true), 'siYesPrivacy')
  assert.deepEqual(words.signInSentence('Accept the {terms} and the {privacy}.'), [{ text: 'Accept the ' }, { doc: 'terms' }, { text: ' and the ' }, { doc: 'privacy' }, { text: '.' }])
})

test('French and English have every sentence of the page, with the same blanks', () => {
  const keys = Object.keys(en).filter((k) => /^si[A-Z]/.test(k))
  assert.ok(keys.length > 40, 'the page has its sentences: ' + keys.length)
  assert.deepEqual(Object.keys(fr).filter((k) => /^si[A-Z]/.test(k)), keys, 'same keys, same order')
  const blanks = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join()
  for (const k of keys) assert.equal(blanks(fr[k]), blanks(en[k]), 'blanks of ' + k)
  const needed = new Set(Object.values(words.SIGNIN_ERRORS).concat(['siFailed', 'siWrong', 'siWrongLast', 'siWrongPlain', 'siTooMany']))
  for (const accepting of [true, false]) for (const docs of [['terms', 'privacy'], ['terms'], ['privacy']]) needed.add(words.signInTermsKey(docs, accepting))
  for (const k of needed) assert.ok(fr[k] !== undefined && en[k] !== undefined, 'missing: ' + k)
  // No credits, no pairing code on this page (owner 2026-11-29).
  for (const k of keys) assert.equal(/cr[ée]dit|appairage|pairing/i.test(fr[k] + en[k]), false, k)
})

const page = between('const SignInScreen = (props) => {', 'const CloudCard = (props) => {')
const card = between('const CloudCard = (props) => {', '// ── THE LIST OF SPACES')

test('the page asks the host only: its four sign-in routes, and never keeps or shows a token', () => {
  for (const route of ['/signin/code', '/signin/verify', '/signin/second-factor', '/signin/cancel']) assert.ok(page.includes("'" + route + "'"), route)
  assert.equal(/localStorage|sessionStorage|\.token\b|device_token|Authorization/.test(page), false)
  assert.equal(page.includes("'/start'"), false, 'the browser pairing is the card\'s business')
})

test('the yes to the terms is sent only after the sentence was on screen', () => {
  assert.ok(page.includes("acceptRef.current === true ? { accept_terms: true } : {}"))
  assert.ok(page.includes('acceptRef.current = docs.length > 0'), 'continuing with the sentence on screen')
  assert.ok(page.includes('acceptRef.current = props.accepted === true'), 'or typed on the first run\'s screen, which says whether it showed it')
  assert.equal((page.match(/acceptRef\.current = /g) || []).length, 3, 'those two, and « Accept and continue »')
})

test('Google and Apple are drawn, greyed and marked « Soon » until they are plugged in', () => {
  assert.ok(page.includes("soon('google', googleMark, t('siGoogle'))") && page.includes("soon('apple', appleMark, t('siApple'))"))
  assert.ok(page.includes("className: 'kbsi-sso', disabled: true"))
})

test('the page replaces the code card only where the host offers it, never inside the phone app', () => {
  assert.ok(card.includes("if (inPhoneApp === true || browserRef.current === true) return false"))
  assert.ok(card.includes("o.ok === true && o.email === true"), 'an older host says nothing of e-mail: the code card stays')
  assert.ok(card.includes("(view.phase === 'disconnected' || view.phase === 'revoked') && view.email === true"), 'a pairing under way keeps its card')
  assert.ok(card.includes("if (view.email !== true) void connect()"), 'the page never starts a pairing by itself')
  assert.ok(card.indexOf("shellCan('signin') === true") < card.indexOf('await emailOffered() === true'), 'the phone app\'s own door comes first')
  assert.ok(card.includes("ev.key === 'Escape' && pageRef.current !== true"), 'Escape on the page goes back one step; it does not close from under it')
})

test('the page is the whole screen even where the phone layer narrows dialogs', () => {
  const rule = between('.kbsi{', '}')
  for (const part of ['width:100%!important', 'max-width:none!important', 'max-height:none!important', 'margin:0!important']) assert.ok(rule.includes(part), part)
})

test('the first run opens this page above itself, with the address already typed', () => {
  assert.ok(page.includes("React.useState(typeof props.email === 'string' ? props.email : '')"))
  assert.ok(page.includes("if (typeof props.email !== 'string' || props.email.trim() === '') return") && page.includes('void sendCode(false)'), 'the code is asked for at once, and only for a typed address')
  assert.ok(page.includes("props.over === true ? 'kbsi kbsi-over' : 'kbsi'"))
  const z = (css) => Number(/z-index:(\d+)/.exec(css)[1])
  assert.ok(z(between('.kbsi.kbsi-over{', '}')) > 2147483000, 'above the first run (z-index 2147483000)')
  assert.ok(source.includes("window.__KB_SIGNIN__ = seam") && source.includes('if (inPhoneApp === true) return undefined\n            const seam = { v: 1, open:'), 'published by the footer, never in the phone app')
  assert.ok(source.includes('over: true,\n                email: guest.email,') && source.includes("new Event('kybernos-cloud:profile-changed')"))
})

test('no step without a field takes the focus onto « Accept »', () => {
  assert.ok(page.includes("boxRef.current.querySelector('[data-first]') || boxRef.current\n"), 'the page itself, not a button')
})

console.log('\nkybernos-cloud sign-in page — ' + passed + ' checks OK')
