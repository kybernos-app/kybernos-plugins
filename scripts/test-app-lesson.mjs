#!/usr/bin/env node
// « Teach Kaby an app »: the pure parts of the lesson tab (sources/kybernos-plugin-client/25e-app-lesson.js) and the contract between its three halves: the Apps page, the tab, the vault's routes.
// The whole path in a real Chrome is scripts/check-learned-apps.mjs.
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!cond) failed += 1 }

const lesson = read('sources/kybernos-plugin-client/25e-app-lesson.js')
const block = lesson.slice(lesson.indexOf('// <app-lesson:begin>'), lesson.indexOf('// <app-lesson:end>'))
const { kbLsCount, kbLsValues, kbLsWhy } = new Function(block + '\nreturn { kbLsCount, kbLsValues, kbLsWhy }')()
const fr = (en, f) => f
ok('one step, several steps', kbLsCount(1, fr) === '1 étape' && kbLsCount(3, fr) === '3 étapes')
const fields = [{ id: 'a', free: true, raw: '2026-12' }, { id: 'b', free: true, raw: '12' }, { id: 'c', free: false, raw: 'x' }, { id: 'd', free: true, raw: '' }]
ok('a try takes what was typed, else what was shown; a fixed or an unknown value is not sent', JSON.stringify(kbLsValues(fields, { a: '2026-11', b: '' })) === '{"a":"2026-11","b":"12"}', kbLsValues(fields, { a: '2026-11', b: '' }))
ok('an unknown error still has words', kbLsWhy('whatever', fr) !== '' && kbLsWhy('nothing_seen', fr) !== kbLsWhy('whatever', fr))

const apps = read('packages/kybernos-composio/client.js')
const routes = read('packages/kybernos-vault/vault-routes.mjs')
const known = new Set([...routes.matchAll(/^ {2}learn\('([a-z]+)'/gm)].map((m) => m[1]))
const asked = new Set([...lesson.matchAll(/(?:kbLsCall|run)\('([a-z]+)/g), ...apps.matchAll(/(?:kbLnCall|\bcall)\('([a-z]+)/g)].map((m) => m[1]))
ok('every route the two screens ask for exists', asked.size >= 12 && [...asked].every((n) => known.has(n)), [...asked].filter((n) => !known.has(n)))
ok('the event that starts a lesson has one name', apps.includes("CustomEvent('kb-learn-app'") && lesson.includes("addEventListener('kb-learn-app'"))
ok('a kept action redraws the Apps page', lesson.includes("CustomEvent('kb-learned-changed')") && apps.includes("addEventListener('kb-learned-changed'"))
ok('terms that forbid it never block: a sentence, a box, then it goes on', apps.includes("right: risk ? 'risk' : 'own'") && /disabled: !ok, 'data-kb': 'learn-go'/.test(apps))
ok('without the vault nothing is offered', apps.includes("learned === null ? null : h('button', { type: 'button', role: 'menuitem', 'data-kb': 'add-learn'"))
ok('a file shown to Kaby is not refused in words', lesson.includes('seat.current.learning = recording') && read('sources/kybernos-plugin-client/25d-live-browser.js').includes("r.notice === 'download' && seat.learning !== true"))
ok('the lesson comes back in front of a tab that opens by itself, never after a gesture of the person', (lesson.match(/pane\.openContent\(KB_LS_KIND/g) ?? []).length === 2 && /if \(!touched && seat !== null && seat\.offsetParent === null\)/.test(lesson))
console.log(failed === 0 ? 'App lesson: all green.' : failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
