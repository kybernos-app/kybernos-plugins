// Settings popup and Providers contracts. Default mode is pure Node (no browser, server or generated bundle).
// The optional --live mode only operates a guarded isolated DSH sandbox.
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(resolve(root, rel), 'utf8')
const popup = read('sources/kybernos-plugin-client/25a-settings-popup.js')
const models = read('sources/kybernos-plugin-client/14m-model-screens.js')
const footer = read('sources/kybernos-plugin-client/30-sidebar-footer.js')
const language = read('packages/kybernos-language/client.js')
const remote = read('packages/kybernos-remote-computers/client.js')
const memory = read('packages/kybernos-memory/client.js')
const polish = read('packages/kybernos-plugin/polish.css').replace(/\/\*[\s\S]*?\*\//g, '')
const popupPages = new Map([
  ['Workers', 'kybernos-workers'], ['Memory & Lessons', 'kybernos-memory'], ['Language', 'kybernos-language'],
  ['Automations', 'kybernos-automations'], ['Remote computers', 'kybernos-remote-computers']
])
let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ok  ' : '  FAIL') + ' ' + name + (ok || detail === undefined ? '' : ' — ' + String(detail)))
  if (!ok) failed += 1
}
const cssRules = (source) => [...source.matchAll(/([^{}\n]+)\{([^{}]*)\}/g)].map(([, sel, decl]) => ({ sel: sel.trim(), decl }))
const has = (rules, selRe, declRe) => rules.some((r) => selRe.test(r.sel) && declRe.test(r.decl))
const unwrap = (source) => {
  const marker = 'styles.insert(`'
  const start = source.indexOf(marker)
  const end = source.indexOf("`), 'kybers: settings popup styles')", start)
  return start < 0 || end < 0 ? '' : source.slice(start + marker.length, end)
}

console.log('settings popup contract')
const pRules = cssRules(unwrap(popup))
check('Memory shares the native popup h2 size and bold weight', memory.includes("pageHead({ id: 'kybernos-memory', title: pageTitle(), as: 'h2'") && !has(pRules, /settings-popup-box.*\.kbhp-title/, /font-size\s*:/) && has(pRules, /settings-popup-box.*\.kbhp-title/, /font-weight\s*:\s*(?:700|bold)/))
check('scoped body is border-box with full width and top close band', has(pRules, /^\[data-kb="settings-popup-box"\] \.kbsp-body$/, /box-sizing\s*:\s*border-box/) && has(pRules, /^\[data-kb="settings-popup-box"\] \.kbsp-body$/, /width\s*:\s*100%/) && has(pRules, /^\[data-kb="settings-popup-box"\] \.kbsp-body$/, /padding\s*:\s*54px\s+24px\s+24px/))
check('narrow popup reserves the 44px close plus 8px top gap', has(pRules, /settings-popup-box.*\.kbsp-body/, /padding\s*:\s*calc\(58px\s*\+\s*env\(safe-area-inset-top\)\)\s+16px\s+16px/))
check('no popup-scoped rule disguises overflow with hidden or clip', !pRules.some((r) => /settings-popup-box/.test(r.sel) && /overflow(?:-x)?\s*:\s*(?:hidden|clip)/.test(r.decl)))
check('core popup scope contains no private module selector lists', !pRules.some((r) => /settings-popup-box/.test(r.sel) && /\.(?:kbrc|kbwk|kbln|kbmem|kbac)-/.test(r.sel)))
check('title keeps help beside it', has(pRules, /settings-popup-box.*\[data-kb="page-head"\]:has\(>\[data-kb="help"\]\)/, /display:flex/) && has(pRules, /settings-popup-box.*\[data-kb="page-head"\]>\[data-kb="help"\]/, /flex:none/))
check('focus trap keeps Tab in the top dialog and defers nested modals', /ev\.key !== 'Tab'/.test(popup) && /top !== box\.current/.test(popup) && /focusable\.length === 0/.test(popup) && /ev\.shiftKey/.test(popup))
check('Escape remains popup-only and restores the opener', /back\.isConnected/.test(popup) && /back\.focus\(\)/.test(popup) && /ev\.key === 'Escape'/.test(popup))

// Padding inside a scrolling body only protects Close at scrollTop=0. The optional
// shared layer must reserve the same space outside that body, even in RTL.
const boxSelector = '[data-kb="settings-popup-box"]'
const closeSelector = boxSelector + '>[data-kb="settings-popup-close"]'
const bodySelector = boxSelector + '>.kbsp-body[data-slot="settings.section"]'
const registry = read('sources/kybernos-plugin-client/01-settings-nav-search.js').match(/const KB_SETTINGS_POPUPS = Object\.freeze\(\[([^\]]+)\]/)?.[1] || ''
check('Window checks map to distinct registered settings pages',
  new Set(popupPages.values()).size === 5 && [...popupPages.values()].every(id => registry.includes(`'${id}'`)) && popup.includes("'data-page': cur.id"))
const popupRules = cssRules(polish).filter(r => r.sel.startsWith(boxSelector))
const hasDecls = (selector, ...values) => popupRules.some(r => r.sel === selector && values.every(value => r.decl.split(';').includes(value)))
check('Close is a nonshrinking flex sibling before the scroller',
  has(pRules, /^\.kbsp$/, /display:flex;flex-direction:column/) &&
  /'data-kb': 'settings-popup-close'[^\n]*\n\s*h\('div', \{ className: 'kbsp-body', 'data-slot': 'settings.section'/.test(popup) &&
  hasDecls(closeSelector, 'position:static', 'flex:none', 'align-self:flex-end', 'margin-block:14px 4px', 'margin-inline-end:14px'))
check('Only the settings slot moves its top padding outside the scrollport',
  hasDecls(bodySelector, 'padding-top:4px') && popupRules.every(r => !r.sel.includes('.kbsp-body') || r.sel.startsWith(bodySelector)))
check('Touch Close retains safe-area clearance and a 44px target',
  hasDecls(closeSelector, 'width:var(--kb-touch)', 'height:var(--kb-touch)', 'margin-block-start:calc(6px + env(safe-area-inset-top))') &&
  /@media\s*\(max-width:760px\),\s*\(pointer:coarse\)\s*\{\s*\[data-kb="settings-popup-box"\]>\[data-kb="settings-popup-close"\]/.test(polish))
check('Language alternative help stays beside a shrinkable title',
  language.includes("after: h('button', { className: 'kbln-help-btn'") &&
  hasDecls(bodySelector + ' [data-kb="page-head"]:has(>.kbhp-tail)', 'display:flex', 'align-items:center') &&
  hasDecls(bodySelector + ' [data-kb="page-head"]>.kbhp-tail', 'flex:none'))

console.log('package-scoped layout fixes')
const fRules = cssRules(footer)
check('Automations text wraps and block rows narrow at 560px', has(fRules, /\.kbac-row-txt$/, /flex-basis\s*:\s*100%/) && has(fRules, /\.kbac-row-d$/, /overflow-wrap\s*:\s*anywhere/) && has(fRules, /\.kbac-row$/, /flex-wrap\s*:\s*wrap/))
const lRules = cssRules(language)
const phone = language.slice(language.indexOf('@media (max-width:640px)')).split('@media (max-width:600px){')[1]?.split('\n}')[0] || ''
check('Language removes indentation and wraps actions at 600px after the 640px rule', has(cssRules(phone), /^\.kbln-lang-act$/, /flex-wrap:wrap;padding-inline-start:0/) && has(lRules, /\.kbln-lang-act/, /box-sizing:border-box/))
check('Language page and progress lines can shrink and wrap', has(lRules, /\.kbln-page$/, /width\s*:\s*100%/) && has(lRules, /\.kbln-prog-line/, /flex-wrap\s*:\s*wrap/))
const rRules = cssRules(remote)
check('Remote page and header shrink instead of clipping at 320', has(rRules, /\.kbrc-page$/, /width\s*:\s*100%/) && !has(rRules, /\.kbrc-head>div$/, /min-width\s*:\s*230px/) && has(rRules, /\.kbrc-who$/, /min-width\s*:\s*0/))
check('Memory still owns no title size override', !/\.kbmem-h1\s*[{,]/.test(memory))

console.log('Providers journey contract')
const openModels = models.slice(models.indexOf('const kbOpenModels'), models.indexOf('// A link that asks'))
check('Providers closes the verified native Settings close control directly', /data-shortcut-modal="settings"/.test(openModels) && /:scope > \[class\$="_header"\] button\[class\$="_close"\]/.test(openModels) && /close\.click\(\)/.test(openModels))
check('Providers selects the kybers panel and keeps absent-screen fallback', /selectPanel\('kybers'\)/.test(openModels) && /if \(kbModelScreens\(\) === null\) return false/.test(models))
check('Providers navigation synthesizes no Escape', !/KeyboardEvent|kbLeaveSettings\(\)|kbCloseSettings\(\)\s*$/.test(openModels.replace(/typeof kbCloseSettings === 'function'\) kbCloseSettings\(\)/g, '')))

if (failed > 0) {
  console.error('\n' + failed + ' UI dialog contract(s) failed')
  process.exit(1)
}
console.log('\nUI dialog contracts: all green')

if (!process.argv.includes('--live')) process.exit(0)

// Optional real journey runner. Refuse anything except the isolated harmonize sandbox.
const guard = (() => {
  const host = process.env.KB_HOST
  const real = process.env.KB_REAL_HOME
  const dsh = process.env.DSH_HOME
  if (host !== '127.0.0.1:3141' || !real || !dsh) return 'KB_HOST must be 127.0.0.1:3141 and KB_REAL_HOME/DSH_HOME must come from scripts/sandbox/env.sh'
  try {
    const expected = realpathSync(resolve(real, '.kybernos-sandbox/harmonize-2912/home/.dsh'))
    if (!existsSync(dsh) || realpathSync(resolve(dsh)) !== expected) return 'DSH_HOME is not the isolated harmonize-2912 sandbox'
  } catch (e) { return 'isolated sandbox path is missing: ' + String(e.message || e) }
  return ''
})()
if (guard !== '') { console.error('refusing --live: ' + guard); process.exit(2) }

const { openLivePage } = await import('./live-page.mjs')
const live = await openLivePage({ authority: '127.0.0.1:3141', width: 1440, height: 920, lang: 'en-US', keepKeyDialog: true,
  args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] })
const page = live.page
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms))
const ev = async (expression) => {
  const r = await page.evalJs(expression, 12000)
  if (r.err) throw new Error(typeof r.err === 'string' ? r.err : JSON.stringify(r.err))
  return r.val
}
const until = async (expression, ms = 9000) => {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await ev(expression)) return true; await sleep(180) }
  return false
}
const width = async (w) => {
  await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: w > 800 ? 920 : 844, deviceScaleFactor: 1, mobile: false })
  await sleep(450)
}
const keyEscape = async () => {
  for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 })
  await sleep(350)
}
const freshApps = async () => {
  await width(1440)
  if (!await until("!!document.querySelector('[data-kb-row=applications]')", 15000)) throw new Error('Apps row missing in isolated DSH')
  await ev("document.querySelector('[data-kb-row=applications]').click()")
  if (!await until("!!document.querySelector('.khh-app')")) throw new Error('Applications not ready')
}
const openSettings = async () => {
  if (!await until("!!document.querySelector('[class*=\"settingsArea\"] button[class*=\"trigger\"]')")) throw new Error('Settings trigger missing')
  await ev("document.querySelector('[class*=\"settingsArea\"] button[class*=\"trigger\"]').click()")
  if (!await until("!!document.querySelector('.kbs-search input')")) throw new Error('Settings search missing')
  await sleep(600)
}
const searchOpen = async (title) => {
  await ev(`document.querySelector('.kbs-search input').focus()`)
  await page.send('Input.insertText', { text: title })
  const result = `[...document.querySelectorAll('.kbs-rr')].find(e=>e.offsetWidth && e.querySelector('.kbs-rn')?.textContent.trim().toLowerCase()===${JSON.stringify(title.toLowerCase())})`
  if (!await until(`!!${result}`)) throw new Error('search result missing: ' + title + ' (input, results, locale: ' + await ev(`[document.querySelector('.kbs-search input')?.value?.length,document.querySelectorAll('.kbs-rr').length,navigator.language].join(', ')`) + ')')
  await ev(`${result}.click()`)
}
const wrapTab = async (title) => {
  const box = `document.querySelector('[data-kb="settings-popup"][data-page="${popupPages.get(title)}"] > [data-kb="settings-popup-box"]')`
  const edges = `(() => {const a=[...${box}.querySelectorAll('button,input,a[href],select,textarea,[tabindex]')].filter(e=>e.tabIndex>=0 && !e.disabled && e.offsetWidth && e.offsetHeight && getComputedStyle(e).visibility!=='hidden');return [a[0],a.at(-1)]})()`
  check(title + ': initial focus is on the dialog', await ev(`document.activeElement===${box}`))
  for (const [shift, label] of [[0, 'Tab from dialog reaches Close'], [1, 'Shift+Tab reaches last control'], [0, 'Tab returns to Close']]) {
    for (const type of ['keyDown','keyUp']) await page.send('Input.dispatchKeyEvent', {type, key:'Tab', code:'Tab', windowsVirtualKeyCode:9, modifiers:8*shift})
    check(title + ': ' + label, await ev(`document.activeElement===${edges}[${shift}] && ${edges}[0]===${box}.querySelector(':scope > [data-kb="settings-popup-close"]')`))
  }
}
const metrics = `(() => {
  const box=document.querySelector('[data-kb="settings-popup-box"]'); if(!box) return {missing:true};
  const body=box.querySelector(':scope > .kbsp-body[data-slot="settings.section"]'), close=box.querySelector(':scope > [data-kb="settings-popup-close"]'), title=body && body.querySelector('.kbhp-title');
  if(!body||!close||!title) return {missing:true};
  const b=body.getBoundingClientRect(), c=close.getBoundingClientRect(), cs=getComputedStyle(body), right=b.right-(parseFloat(cs.paddingRight)||0), left=b.left+(parseFloat(cs.paddingLeft)||0);
  const visible=(e)=>{const r=e.getBoundingClientRect(); return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'};
  const buttons=[...body.querySelectorAll('button')].filter(visible).filter((e)=>{const r=e.getBoundingClientRect(); return r.top>=b.top-0.5&&r.bottom<=b.bottom+0.5});
  const out=buttons.filter((e)=>{const r=e.getBoundingClientRect(); return r.right>right+0.5||r.left<left-0.5}).map((e)=>(e.innerText||e.getAttribute('aria-label')||'').slice(0,40));
  const hit=buttons.filter((e)=>{const r=e.getBoundingClientRect(); return r.right>c.left&&r.left<c.right&&r.bottom>c.top&&r.top<c.bottom}).length;
  const ts=getComputedStyle(title);
  const help=title.parentElement.querySelector('.kbhp-btn, .kbhp-tail button')?.getBoundingClientRect(), heading=title.getBoundingClientRect();
  if (!help || !help.width || !help.height || help.top>=heading.bottom || help.bottom<=heading.top) out.push('missing or detached help');
  const initial=body.scrollTop, end=body.scrollHeight-body.clientHeight;
  const clearAt=[];
  try {
    for (const y of new Set([0,Math.round(end/2),end])) {
      body.scrollTo({top:y,behavior:'instant'});
      const rect=close.getBoundingClientRect(), under=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
      clearAt.push(Math.abs(body.scrollTop-y)<=1 && body.getBoundingClientRect().top>=rect.bottom && close.contains(under));
    }
  } finally { body.scrollTo({top:initial,behavior:'instant'}) }
  return {missing:false, page:box.parentElement.dataset.page, title:title.textContent.trim(), focused:box.contains(document.activeElement), titleFs:ts.fontSize, titleFw:ts.fontWeight, overflow:body.scrollWidth-body.clientWidth, out, hit, clearAt, closeSize:Math.min(c.width,c.height)};
})()`
const openPopup = async (title) => {
  await searchOpen(title)
  if (!await until(`!!document.querySelector('[data-kb="settings-popup"][data-page="${popupPages.get(title)}"] > [data-kb="settings-popup-box"]')`)) throw new Error('expected popup did not open: ' + title)
  await sleep(650)
}

try {
  await sleep(1400)
  await freshApps(); await openSettings()
  for (const [title, pageId] of popupPages) {
    await openPopup(title)
    await wrapTab(title)
    for (const w of [1440, 390, 320]) {
      await width(w)
      const m = await ev(metrics)
      if (m.missing || m.page !== pageId || m.title !== title) throw new Error(title + ': wrong page or missing popup geometry')
      check(title + ' ' + w + ': Close remains separate and hit-testable throughout scroll', m.clearAt.every(Boolean) && m.closeSize >= (w <= 760 ? 44 : 32), JSON.stringify(m))
      check(title + ' ' + w + ': focus, 27/700, no overflow/edge/close hit', m.focused && m.titleFs === '27px' && Number(m.titleFw) >= 700 && m.overflow <= 1 && m.out.length === 0 && m.hit === 0, JSON.stringify(m))
    }
    await width(1440)
    if (title === 'Workers') {
      await ev("document.querySelector('[data-kb=\"wk-add-worker\"]').click()")
      if (!await until("!!document.querySelector('.kbwk-scrim')")) throw new Error('Workers wizard did not open')
      await keyEscape()
      check('Workers wizard Escape closes only the wizard', await ev("!document.querySelector('.kbwk-scrim') && !!document.querySelector('[data-kb=\"settings-popup-box\"]')"))
    }
    await keyEscape()
    check(title + ': Escape closes popup only and keeps Settings/focus', await ev("!document.querySelector('[data-kb=\"settings-popup-box\"]') && !!document.querySelector('[data-shortcut-modal=\"settings\"]') && document.activeElement === document.querySelector('.kbs-search input')"))
  }

  // Providers journey 1: Apps search must navigate to the module with no Settings dialog left.
  await searchOpen('AI Providers and Models')
  if (!await until("!!document.querySelector('[data-kb-page=\"ai-models\"]')", 12000)) throw new Error('Providers module did not mount from Apps search')
  const sessionKey = `(() => { const e=document.querySelector('[data-row-key^="session:"][aria-current="true"],[data-row-key^="session:"][data-active="true"]'); return e ? e.dataset.rowKey : null })()`
  const prior = await ev(sessionKey)
  const href = await ev('location.href')
  check('Providers from Apps: module visible, Settings and popup gone', await ev("!!document.querySelector('[data-kb-page=\"ai-models\"]') && !document.querySelector('[data-shortcut-modal=\"settings\"]') && !document.querySelector('[data-kb=\"settings-popup-box\"]')"))
  await keyEscape()
  check('Providers from Apps: Escape reveals nothing and session/href stay', await ev("!document.querySelector('[data-shortcut-modal=\"settings\"]') && !document.querySelector('[data-kb=\"settings-popup-box\"]') && !!document.querySelector('[data-kb-page=\"ai-models\"]')") && prior === await ev(sessionKey) && href === await ev('location.href'))

  // Providers journey 2: fresh chat entry. Use the public hook only when it exists, else a visible control.
  await page.send('Page.navigate', { url: 'http://127.0.0.1:3141/' })
  if (!await until("!!document.querySelector('[data-kb-row=applications]')", 15000)) throw new Error('GUI not ready for chat journey')
  await sleep(500)
  const priorChat = await ev(sessionKey)
  const triggered = await ev(`(() => {
    if (typeof window.__KB_SETTINGS_PAGE__ === 'function') { window.__KB_SETTINGS_PAGE__(['kybernos-models']); return 'hook' }
    const b=[...document.querySelectorAll('button')].find(e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&/default model|choose a model|provider/i.test((e.innerText||'')+' '+(e.getAttribute('aria-label')||'')+' '+(e.title||''))})
    if(!b) return 'missing'; b.click(); return 'control'
  })()`)
  if (triggered === 'missing') throw new Error('Providers entry: neither visible default-model/provider control nor __KB_SETTINGS_PAGE__ is available')
  if (!await until("!!document.querySelector('[data-kb-page=\"ai-models\"]')", 12000)) throw new Error('Providers module did not mount from fresh chat via ' + triggered)
  check('Providers from chat: module visible, Settings and popup gone', await ev("!!document.querySelector('[data-kb-page=\"ai-models\"]') && !document.querySelector('[data-shortcut-modal=\"settings\"]') && !document.querySelector('[data-kb=\"settings-popup-box\"]')"))
  await keyEscape()
  check('Providers from chat: Escape reveals nothing and session stays', await ev("!document.querySelector('[data-shortcut-modal=\"settings\"]') && !document.querySelector('[data-kb=\"settings-popup-box\"]') && !!document.querySelector('[data-kb-page=\"ai-models\"]')") && priorChat === await ev(sessionKey))
} finally {
  await live.close()
}
if (failed > 0) { console.error('\n' + failed + ' live UI dialog check(s) failed'); process.exit(1) }
console.log('\nLive UI dialog journeys: all green')
