#!/usr/bin/env node
// The Local page (Settings › AI Providers and Models › Providers › Local) in a real GUI, on a SANDBOX: the line about the computer, the filter by
// use, the cards and their engine, an install with each engine, what is said when one fails, and « More models » with the search.
//
//   scripts/sandbox/setup.sh; source scripts/sandbox/env.sh; node scripts/check-local-models-live.mjs --prepare
//   PATH="$KB_SANDBOX_STATE/bin:$PATH" scripts/sandbox/start.sh; node scripts/check-local-models-live.mjs [--shots <dir>] [--onnx]
//
// --prepare writes a stand-in « ollama » in the sandbox's own folder: no model is pulled, the Ollama of this computer is not touched. --onnx installs
// the real 90 MB dit-base-rvlcdip from Hugging Face in the sandbox, then deletes it. Refuses :3080. Exit code 0 / 1 / 3.
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { openLivePage } from './live-page.mjs'

const args = process.argv.slice(2)
const shotDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0
let fail = 0
const check = (name, ok, detail) => { if (ok) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail))) } }

const host = process.env.KB_HOST || '127.0.0.1:3080'
if (host === '127.0.0.1:3080' || !/sandbox/.test(process.env.DSH_HOME || '')) { console.error('○ inconclusive: this check needs a sandbox (source scripts/sandbox/env.sh), not the DSH on :3080.'); process.exit(3) }
if (args.includes('--prepare')) {
  const bin = join(process.env.KB_SANDBOX_STATE, 'bin')
  mkdirSync(bin, { recursive: true })
  const list = join(bin, 'list.txt')
  writeFileSync(list, '')
  writeFileSync(join(bin, 'ollama'), `#!/bin/bash
case "$1" in
  --version) echo "ollama version is 0.40.5";;
  list) echo "NAME ID SIZE MODIFIED"; cat '${list}';;
  pull) if [ "$2" = "d1:3b" ]; then echo "Error: pull model manifest: file does not exist" >&2; exit 1; fi
    for p in 12 48 83 100; do echo "pulling abc: $p% ▕ 1.0 GB/3.3 GB"; sleep 1; done; echo "$2 abc 3.3 GB now" >> '${list}';;
esac
`)
  chmodSync(join(bin, 'ollama'), 0o755)
  console.log('prepared: start the sandbox with PATH="' + bin + ':$PATH"')
  process.exit(0)
}

// Without the stand-in this check installs real models in the Ollama of this computer (it did on 2026-12-22: 3.7 GB): the sandbox must have been started with it.
{
  const bin = join(process.env.KB_SANDBOX_STATE || '', 'bin')
  let started = ''
  try { started = execFileSync('ps', ['-Eww', '-o', 'command=', '-p', readFileSync(join(process.env.KB_SANDBOX_STATE, 'sandbox.pid'), 'utf8').trim()], { encoding: 'utf8' }) } catch { /* not running */ }
  if (!existsSync(join(bin, 'ollama')) || !started.includes(bin + ':')) { console.error('○ inconclusive: run --prepare, then start the sandbox with PATH="' + bin + ':$PATH".'); process.exit(3) }
}
const live = await openLivePage({ width: 1500, height: 1000 }).catch((e) => { console.error('○ inconclusive: ' + e.message); process.exit(3) })
const { page } = live
const val = async (e, ms) => (await page.evalJs(e, ms)).val
const poll = async (fn, ms = 10000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await sleep(150) } }
const text = (sel) => val(`(document.querySelector(${JSON.stringify(sel)}) || { innerText: '' }).innerText`)
const click = (sel) => val(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.click(); return true })()`)
const card = (id) => `[data-kml="cartes"] [data-kml-carte="${id}"]`
const shown = () => val(`Array.from(document.querySelectorAll('[data-kml="cartes"] [data-kml-carte]')).map((e) => e.dataset.kmlCarte)`)
const shot = async (name) => { if (shotDir !== null) { try { await page.shot(join(shotDir, name + '.png')) } catch (e) { /* no screenshot */ } } }
const open = async () => {
  await val(`(() => { const e = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.trim() === 'Configure later'); if (e) e.click(); return true })()`)
  if (!(await val(`/Back to workspace/.test(document.body.innerText)`))) await val(`(() => { const b = document.querySelector('[class*="settingsArea"] button[class*="trigger"]'); if (b) b.click(); return true })()`)
  await poll(() => val(`/Back to workspace/.test(document.body.innerText)`), 8000)
  await val(`(() => { const b = Array.from(document.querySelectorAll('button[class*="navCell"]')).find((x) => x.innerText.trim().split('\\n')[0] === 'AI Providers and Models'); if (b) b.click(); return true })()`)
  await poll(() => val(`!!document.querySelector('[data-kbm="tab-providers"]')`), 8000)
  await click('[data-kbm="tab-providers"]')
  await sleep(300)
  await click('[data-kbm="tier-local"]')
  return poll(() => val(`document.querySelectorAll('[data-kml="cartes"] [data-kml-carte]').length >= 12 && / GB/.test((document.querySelector('[data-kml="ordinateur"]') || { innerText: '' }).innerText)`), 25000)
}

try {
  await sleep(3000)
  check('the page opens with its cards', (await open()) === true)
  check('the first line says what this computer can hold', /· \d+ GB · about \d+ GB free for models/.test(await text('[data-kml="ordinateur"]')), await text('[data-kml="ordinateur"]'))
  const all = await shown()
  const uses = await val(`Array.from(document.querySelectorAll('[data-kml-use]')).map((b) => b.innerText.trim())`)
  check('one filter by use', uses.join() === 'All,Chat,Read pictures,Protect my data,Sort,Voice,Documents', uses)
  check('what runs a model is a tag: Ollama or ONNX', /Ollama/.test(await text(card('qwen3.5:9b'))) && /ONNX/.test(await text(card('pii-redactor-small'))))
  await shot('local-all')
  for (const [use, ids] of [['privacy', ['PII-Tracer', 'pii-redactor-small']], ['classify', ['d1:3b', 'phishing-email-detection', 'xlm-roberta-language-detection', 'multilingual-sentiments', 'dit-base-rvlcdip']], ['documents', ['qwen3-embedding:0.6b']]]) {
    await click(`[data-kml-use="${use}"]`)
    await sleep(150)
    const seen = await shown()
    check('« ' + use + ' » keeps its models and nothing else', seen.slice().sort().join() === ids.slice().sort().join(), seen)
  }
  await click('[data-kml-use="classify"]')
  await sleep(150)
  await shot('local-sort')
  await click(card('d1:3b') + ' [data-kml="installer"]')
  check('a failed install is told on its card, in words, with Retry', (await poll(() => val(`/Ollama has no model under this name/.test((document.querySelector(${JSON.stringify(card('d1:3b'))}) || { innerText: '' }).innerText)`), 15000)) === true && /Retry/.test(await text(card('d1:3b'))), await text(card('d1:3b')))
  await shot('local-failed')
  await click('[data-kml-use="tout"]')
  await sleep(150)
  await click(card('qwen3.5:4b') + ' [data-kml="installer"]')
  check('an install shows its percent on the card', (await poll(() => val(`/\\d+ %/.test((document.querySelector(${JSON.stringify(card('qwen3.5:4b'))}) || { innerText: '' }).innerText)`), 8000)) === true)
  await shot('local-installing')
  await click('[data-kbm="tab-models"]')
  await sleep(400)
  await open()
  check('the download is still there when the page comes back', (await poll(() => val(`/%|Installed/.test((document.querySelector(${JSON.stringify(card('qwen3.5:4b'))}) || { innerText: '' }).innerText)`), 5000)) === true, await text(card('qwen3.5:4b')))
  check('then « Installed »', (await poll(() => val(`/Installed/.test((document.querySelector(${JSON.stringify(card('qwen3.5:4b'))}) || { innerText: '' }).innerText)`), 15000)) === true, await text(card('qwen3.5:4b')))
  await click(card('qwen3.5:4b') + ' .kml-nom')
  await sleep(400)
  check('it went into the model picker by itself', (await poll(() => val(`!!document.querySelector('[data-kml="retirer"]')`), 5000)) === true, await text('[data-kml="panneau-modele"]'))
  await shot('local-panel')
  await click('[data-kml="retirer"]')
  check('removed from the picker, it can be used again', (await poll(() => val(`!!document.querySelector(${JSON.stringify(card('qwen3.5:4b') + ' [data-kml="brancher"]')})`), 5000)) === true, await text(card('qwen3.5:4b')))
  if (args.includes('--onnx')) {
    const id = 'dit-base-rvlcdip'
    await click(card(id) + ' [data-kml="installer"]')
    check('ONNX: one click, no terminal, the percent moves', (await poll(() => val(`/[1-9]\\d* %/.test((document.querySelector(${JSON.stringify(card(id))}) || { innerText: '' }).innerText)`), 60000)) === true, await text(card(id)))
    check('ONNX: installed', (await poll(() => val(`/Installed/.test((document.querySelector(${JSON.stringify(card(id))}) || { innerText: '' }).innerText)`), 300000)) === true, await text(card(id)))
    const folder = join(process.env.DSH_HOME, 'kybernos', 'onnx', 'models', id)
    check('ONNX: its files are in the app\'s own folder', existsSync(join(folder, 'model.onnx')))
    await click(card(id) + ' .kml-nom')
    await sleep(400)
    await shot('local-onnx-panel')
    await click('[data-kml="supprimer"]')
    check('ONNX: deleted from its panel', (await poll(() => val(`/Install\\b/.test((document.querySelector(${JSON.stringify(card(id))}) || { innerText: '' }).innerText)`), 10000)) === true && !existsSync(folder))
  }
  await click('[data-kml="plus"]')
  check('« More models » holds the rest of the catalogue and where it comes from', (await poll(() => val(`document.querySelectorAll('[data-kml="liste"] [data-kml-carte]').length >= 6`), 5000)) === true && /^List: /.test(await text('.kml-scan-source[data-source]')))
  await val(`window.__kmlSteps = []; new MutationObserver(() => { const e = document.querySelector('[data-etape]'); if (e && window.__kmlSteps[window.__kmlSteps.length - 1] !== e.dataset.etape) window.__kmlSteps.push(e.dataset.etape) }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })`)
  await click('[data-kml="scan"]')
  check('the search ends with an answer about the catalogue', (await poll(() => val(`!!document.querySelector('[data-cat]')`), 30000)) === true)
  const steps = await val(`window.__kmlSteps`)
  check('the three real calls are named, in order', JSON.stringify(steps) === JSON.stringify(['ollama', 'machine', 'catalogue']), steps)
  const state = await val(`(document.querySelector('[data-cat]') || { getAttribute: () => null }).getAttribute('data-cat')`)
  check('the answer about the catalogue is one a person can act on', state === 'refused' ? /not active yet|up to date: published/.test(await text('[data-cat]')) : ['ok', 'offline', 'off'].includes(state), { state, text: await text('[data-cat]') })
  await val(`document.querySelector('[data-kml="plus"]').scrollIntoView(); true`)
  await sleep(300)
  await shot('local-more')
  // The same page on a phone.
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await sleep(900)
  await open()
  await sleep(600)
  const wide = await val(`(() => { const r = document.querySelector('.kml-root'); if (!r) return null; const w = r.getBoundingClientRect(); return JSON.stringify({ right: Math.round(w.right), over: Array.from(r.querySelectorAll('.kbpv-card')).filter((c) => c.getBoundingClientRect().right > 391).length, small: Array.from(r.querySelectorAll('.kml-uses button, [data-kml="cartes"] [data-kml="installer"]')).filter((b) => b.getBoundingClientRect().height < 32).length }) })()`)
  check('phone: nothing wider than the screen, buttons large enough for a finger', typeof wide === 'string' && JSON.parse(wide).right <= 391 && JSON.parse(wide).over === 0 && JSON.parse(wide).small === 0, wide)
  await val(`(() => { const e = document.querySelector('.kml-root'); if (e) e.scrollIntoView(); return true })()`)
  await sleep(300)
  await shot('local-phone')
  check('all the cards came from the host, the ONNX ones included', all.includes('dit-base-rvlcdip') && all.includes('qwen3.5:9b') && readFileSync(join(process.env.KB_SANDBOX_STATE, 'bin', 'list.txt'), 'utf8').startsWith('qwen3.5:4b'))
} catch (e) {
  fail += 1
  console.log('  ✗ the check stopped: ' + e.message)
} finally {
  await live.close()
}
console.log('\n' + pass + ' ✓  ' + fail + ' ✗')
process.exit(fail === 0 ? 0 : 1)
