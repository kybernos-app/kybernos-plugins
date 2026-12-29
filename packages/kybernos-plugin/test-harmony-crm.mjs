// Harmony CRM contract: inline CSS only, shared 22/17/500 title ladder, 400 body/controls,
// 500 brand/active nav, distinct record name, wrapped 320px header with intact CTA.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const html = readFileSync(new URL('./apps/crm/index.html', import.meta.url), 'utf8')
const style = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'))
const flat = (s) => s.replace(/\s+/g, ' ').replace(/\s*([{}:;,])\s*/g, (_, c) => c).replace(/;}/g, '}')
const block = style.slice(style.indexOf('/* harmony-crm:start */'), style.indexOf('/* harmony-crm:end */'))
assert.ok(block.length > 0, 'one harmony-crm block')
const f = flat(block)

assert.ok(f.includes('body{font-weight:400}'), 'body is 400')
assert.ok(f.includes('.brand-name{font-weight:500}'), 'brand is 500')
assert.ok(f.includes('.nav-btn{font-weight:400}'), 'nav base is 400')
assert.ok(f.includes('.nav-btn.active{font-weight:500}'), 'active nav is 500')
assert.ok(/\.lhead h1\{[^}]*font-size:calc\(17px\*var\(--tk\)\)[^}]*font-weight:500/.test(f), 'mobile title is 17/500')
assert.ok(/@media ?\(min-width:860px\)\{\.lhead h1\{font-size:calc\(22px\*var\(--tk\)\);font-weight:500\}/.test(f), 'desktop title is 22/500')
assert.ok(/@media ?\(max-width:859px\)\{\.lhead h1\{font-size:calc\(17px\*var\(--tk\)\);font-weight:500\}/.test(f), 'compact title stays 17/500')
assert.ok(/\.lhead h1\{[^}]*white-space:normal[^}]*overflow:visible[^}]*text-overflow:clip[^}]*overflow-wrap:anywhere/.test(f), 'title wraps whole without clipping')
assert.ok(f.includes('.lhead.on-record h1{flex:none;min-width:0;max-width:100%;font-size:calc(13px*var(--tk));font-weight:500;line-height:1.25;color:var(--ink-3)}'), 'record context stays visible and distinct')
assert.ok(f.includes('.rec-title{font-weight:500;color:var(--ink)}'), 'record name is distinct 500 primary')
assert.ok(!/display:(none|hidden)?!|visibility:hidden|opacity:0/.test(f), 'no title or control hidden')
assert.ok(f.includes('.btn,.chip{font-weight:400}'), 'controls are 400')
assert.ok(/@media ?\(min-width:860px\)\{\.lhead h1\{[^}]*\}\.btn\{min-height:36px\}/.test(f), 'desktop buttons are 36px')
assert.ok(/@media ?\(max-width:859px\)\{\.lhead h1\{[^}]*\}\.btn\{min-height:44px\}/.test(f), 'touch buttons stay 44px')
assert.ok(f.includes('#lhead #primary-cta{flex:none;white-space:nowrap;font-weight:500}'), 'primary CTA stays whole')
assert.ok(/@media ?\(max-width:520px\)\{\.lhead\{height:auto;min-height:58px;flex-wrap:wrap;align-content:center;gap:4px 8px;padding:6px 10px\}/.test(f), 'narrow header wraps controls')
assert.ok(f.includes('.lhead .gap{flex:0 0 100%;width:0;height:0}'), 'controls get a coherent second row')
assert.ok(f.includes('#lhead #primary-cta{flex:0 0 auto;margin-left:auto}'), '320px primary CTA keeps its plus')
assert.match(block, /pointer:\s*coarse\)\s*\{\s*#lhead\s+:is\(#primary-cta,#filter-btn,#back-btn\)\s*\{\s*min-width:\s*44px;\s*min-height:\s*44px/)
assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(block), 'harmony block uses theme variables only')
assert.ok(html.includes('<h1 id="page-title">Contacts</h1>'), 'page title markup remains')

// Reuse the same button through multiple draws, including the Rules page with no action.
assert.match(html, /class="iconbtn" id="primary-cta"/)
assert.match(style, /\.iconbtn\[hidden\]\s*\{\s*display:\s*none/)
assert.match(style, /\.on-rules #primary-cta\s*\{\s*display:\s*none/)
const cta = {
  dataset: {},
  setAttribute(name, value) { this[name] = value },
  removeAttribute(name) { if (name === 'data-action') delete this.dataset.action; else delete this[name] },
}
const stub = { dataset: {}, classList: { toggle() {} }, setAttribute() {}, querySelector: () => ({}) }
const ui = { page: 'companies' }
const context = {
  document: { getElementById: id => id === 'primary-cta' ? cta : stub, querySelector: () => null },
  ui, loaded: true, held: null, PAGE_TITLE: {}, SEARCH: {}, word: en => en, esc: s => s, ic: () => '',
  isListPage: () => ui.page !== 'rules', listState: () => ({ flt: [] }), listHead: () => '',
}
const draw = vm.runInNewContext(html.slice(html.indexOf('function crmChrome('), html.indexOf('// Above every page:')) + '\nrenderHead', context)
draw()
assert.equal(cta.dataset.action, 'new-company')
ui.page = 'rules'; draw()
assert.deepEqual([cta.hidden, cta.disabled, cta.dataset.action, cta.title, cta.innerHTML], [true, true, undefined, undefined, ''])
ui.page = 'contacts'; context.held = 'base_off'; draw()
assert.deepEqual([cta.hidden, cta.disabled, cta.dataset.action], [false, true, 'new-contact'])
context.held = null; draw()
assert.deepEqual([cta.hidden, cta.disabled, cta.title, cta['aria-label']], [false, false, 'Add a contact', 'Add a contact'])
console.log('HARMONY CRM OK')
