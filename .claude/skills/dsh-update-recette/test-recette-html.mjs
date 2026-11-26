// Smoke test of the standalone recipe HTML in a throw-away headless Chrome.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connect } from '../../../scripts/cdp-lib.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const chromePath = process.env.KB_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const profile = mkdtempSync(join(tmpdir(), 'kb-recette-'))
const port = 9477
const chrome = spawn(chromePath, ['--headless=new','--remote-debugging-port='+port,'--user-data-dir='+profile,'--use-mock-keychain','--password-store=basic','--no-first-run','--no-default-browser-check','--allow-file-access-from-files','--window-size=1400,1000','about:blank'], { stdio: 'ignore' })
let page = null
try {
  let target = null
  for (let i = 0; i < 60 && target === null; i += 1) {
    await sleep(300)
    try { const list = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(); target = list.find((t) => t.type === 'page') || null } catch (e) {}
  }
  if (!target) throw new Error('Chrome did not start')
  page = await connect(target)
  await page.send('Page.enable', {})
  const url = 'file:///Users/miled/kybernos-projects/kybernos-plugins/recette-dsh-2026-11-25/recette-dsh.html'
  await page.send('Page.navigate', { url })
  await sleep(1500)
  const ev = async (js) => (await page.evalJs(js, 8000)).val
  await ev('localStorage.clear(); true')
  await page.send('Page.reload', {}); await sleep(1200)
  const checks = []
  const check = (name, ok, detail) => { checks.push({ name, ok, detail }); console.log((ok ? '  ✓ ' : '  ✗ ') + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 220))) }
  check('la page est chargée', (await ev('document.title')) === 'Recette DSH — checklist d\'acceptation')
  const cases = await ev('document.querySelectorAll("#cases .case").length')
  check('102 cas rendus', cases === 102, cases)
  const shots = await ev('document.querySelectorAll("#shots .shot").length')
  check('41 captures rendues', shots === 41, shots)
  const decs = await ev('document.querySelectorAll("#decisions .decision").length')
  check('12 décisions rendues', decs === 12, decs)
  // Click OK on the first case, add a note, choose a decision, validate.
  await ev(`(() => { const b=document.querySelector('#cases .case .status button[data-s="ok"]'); b.click(); const t=document.querySelector('#cases .case textarea'); t.value='preuve test'; t.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#decisions input[type=radio]').click(); return true })()`)
  await sleep(300)
  const first = await ev(`JSON.stringify({status:document.querySelector('#cases .case .status button.on')?.dataset.s, note:document.querySelector('#cases .case textarea')?.value, dec:localStorage.getItem('dsh-update-recette-v1')?.length||0})`)
  check('clic OK + note + décision enregistrés', /"status":"ok"/.test(first) && /preuve test/.test(first) && /"dec":\d+/.test(first), first)
  const progress = await ev('document.getElementById("pText").textContent')
  check('barre de progression mise à jour', /1 \/ 102/.test(progress), progress)
  // The owner's answers are pre-filled now: empty them first to prove the gate still blocks.
  await ev(`(() => { const k='dsh-update-recette-v1'; const s=JSON.parse(localStorage.getItem(k)||'{}'); s.decisions={}; s.validatedAt=null; localStorage.setItem(k,JSON.stringify(s)); return true })()`)
  await page.send('Page.reload', {}); await sleep(1200)
  await ev(`document.getElementById('validateDecisions').click()`)
  await sleep(300)
  const blocked = await ev(`JSON.stringify({msg:document.getElementById('decisionMsg').textContent, display:getComputedStyle(document.getElementById('decisionSummary')).display, validated:JSON.parse(localStorage.getItem('dsh-update-recette-v1')||'{}').validatedAt||null})`)
  check('validation des décisions bloquée si incomplètes', /À cocher/.test(blocked) && /"display":"none"/.test(blocked) && /"validated":null/.test(blocked), blocked)
  await ev(`(() => { document.querySelectorAll('#decisions .decision').forEach(d => { const r=d.querySelector('input[type=radio]'); if(r) r.click() }); document.getElementById('validateDecisions').click(); return true })()`)
  await sleep(300)
  const validated = await ev(`JSON.stringify({display:getComputedStyle(document.getElementById('decisionSummary')).display, validated:JSON.parse(localStorage.getItem('dsh-update-recette-v1')||'{}').validatedAt||null})`)
  check('validation des décisions complètes acceptée', /"display":"block"/.test(validated) && /"validated":"20/.test(validated), validated)
  // Reload and check persistence.
  await page.send('Page.reload', {}); await sleep(1200)
  const persisted = await ev(`JSON.stringify({status:document.querySelector('#cases .case .status button.on')?.dataset.s, note:document.querySelector('#cases .case textarea')?.value})`)
  check('persistance après rechargement', /"status":"ok"/.test(persisted) && /preuve test/.test(persisted), persisted)
  const errs = page.errs.filter((e) => /Uncaught|TypeError|ReferenceError|SyntaxError/.test(e))
  check('aucune erreur JS', errs.length === 0, errs.slice(0, 3))
  await page.shot('/Users/miled/kybernos-projects/kybernos-plugins/recette-dsh-2026-11-25/recette-apercu.png')
  await ev(`document.querySelector('nav.tabs button[data-tab="captures"]').click()`); await sleep(400)
  await page.shot('/Users/miled/kybernos-projects/kybernos-plugins/recette-dsh-2026-11-25/recette-apercu-captures.png')
  await ev(`document.querySelector('nav.tabs button[data-tab="decisions"]').click()`); await sleep(400)
  await page.shot('/Users/miled/kybernos-projects/kybernos-plugins/recette-dsh-2026-11-25/recette-apercu-decisions.png')
  await ev(`document.querySelector('nav.tabs button[data-tab="rapport"]').click()`); await sleep(400)
  await page.shot('/Users/miled/kybernos-projects/kybernos-plugins/recette-dsh-2026-11-25/recette-apercu-rapport.png')
  const failed = checks.filter((c) => !c.ok).length
  console.log('\n' + (checks.length - failed) + '/' + checks.length + ' vérifications vertes')
  process.exit(failed === 0 ? 0 : 1)
} finally {
  try { if (page) page.close() } catch (e) {}
  try { chrome.kill() } catch (e) {}
  await sleep(300)
  try { rmSync(profile, { recursive: true, force: true }) } catch (e) {}
}
