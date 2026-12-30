// Run the actual progressive-enhancement script with a local DOM stub and synthetic replies.
import assert from 'node:assert/strict'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { renderLogin } from '../core/page.mjs'

const page = (lang, error) => renderLogin({ lang, nonce: 'fixture', next: '/', sessionDays: 1, error })

function form (lang, replies) {
  const html = page(lang)
  let focused, tick, delay, requests = 0
  const node = () => ({ style: {}, append (...children) { this.children = children }, appendChild (child) { this.message = child.textContent } })
  const fields = {}
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) {
    fields[id] = {
      ...node(), value: '', classList: {
        toggle (name, state) { this[name] = state }, add (name) { this[name] = true }, remove (name) { this[name] = false }
      },
      addEventListener (name, fn) { this[name] = fn }, focus () { focused = id },
      setAttribute (name, value) { this[name] = value }
    }
  }
  runInNewContext(html.match(/<script nonce="fixture">([\s\S]*?)<\/script>/)[1], {
    document: { getElementById: id => fields[id], createElement: node },
    setInterval (fn) { tick = fn; return 1 }, clearInterval () { tick = undefined },
    requestAnimationFrame: fn => fn(), setTimeout (fn, ms) { delay = ms },
    fetch: async () => {
      const { status, body } = replies[requests++]
      return { status, ok: status === 200, json: async () => body }
    }
  })
  const submit = async (user, pw, badUser, badPw, focus, count) => {
    fields.user.value = user; fields.pw.value = pw
    await fields.form.submit({ preventDefault () {} })
    assert.equal(requests, count)
    assert.equal(focused, focus)
    if (focus) assert.ok(fields.msg.message)
    for (const [id, wrapper, expected] of [['user', 'ufield', badUser], ['pw', 'field', badPw]]) {
      assert.equal(fields[id]['aria-invalid'], String(expected))
      assert.equal(fields[wrapper].classList.bad, expected)
    }
  }
  return { submit, fields, advance: () => tick(), focus: () => focused, delay: () => delay }
}

for (const lang of ['fr', 'en']) {
  test(`${lang}: both fields describe the message, including without JavaScript`, () => {
    for (const [error, bad] of [[undefined, false], [{ error: 'invalid', triesLeft: 1 }, true],
      [{ error: 'empty' }, true], [{ error: 'locked', retryAfter: 30 }, false], [{ error: 'failed' }, false]]) {
      const html = page(lang, error)
      assert.match(html, /<div id="msg"[^>]*role="alert"/)
      for (const id of ['user', 'pw']) {
        const tag = html.match(new RegExp(`<input id="${id}"[^>]*>`))[0]
        assert.ok(tag.includes('aria-describedby="msg"') && tag.includes(`aria-invalid="${bad}"`))
      }
    }
  })

  test(`${lang}: focus follows the missing field; service failures are not field errors`, async () => {
    const { submit } = form(lang, [{ status: 401, body: { error: 'invalid', triesLeft: 1 } }, { status: 500, body: {} }])
    await submit('', '', true, true, 'user', 0)
    await submit('x', '', false, true, 'pw', 0)
    await submit(' ', 'x', true, false, 'user', 0)
    await submit('x', 'x', true, true, 'user', 1)
    await submit('x', 'x', false, false, 'user', 2)
  })

  test(`${lang}: countdown changes in place and the next validation is an alert`, async () => {
    const ui = form(lang, [{ status: 429, body: { error: 'locked', retryAfter: 2 } }])
    await ui.submit('x', 'x', false, false, undefined, 1)
    const { msg, submit } = ui.fields
    const clock = msg.children[0].children[1]
    assert.equal(submit.disabled, true)
    assert.equal(msg.role, 'alert')
    assert.equal(clock.textContent, '0:02')
    ui.advance()
    assert.equal(msg.role, 'timer')
    assert.equal(clock.textContent, '0:01')
    ui.advance()
    assert.equal(submit.disabled, false)
    assert.equal(ui.focus(), 'user')
    await ui.submit('', '', true, true, 'user', 1)
    assert.equal(msg.role, 'alert')
  })

  test(`${lang}: successful response shows the confirmation before navigation`, async () => {
    const ui = form(lang, [{ status: 200, body: { ok: true } }])
    await ui.submit('x', 'x', false, false, undefined, 1)
    assert.equal(ui.fields.form.classList.hide, true)
    assert.equal(ui.fields.done.classList.hide, false)
    assert.equal(ui.fields.doneBar.classList.go, true)
    assert.equal(ui.delay(), 700)
  })
}
