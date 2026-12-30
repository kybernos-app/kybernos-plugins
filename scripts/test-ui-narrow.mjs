#!/usr/bin/env node
/** Narrow-width CSS guards (spec docs/tests/ui-narrow-strategy.md rev 2): Team sheet #34/#52 and workspace dialog #42. */
import { readFileSync } from 'node:fs'

const read = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8')
const css = read('packages/kybernos-plugin/agent-team-sheet.css')
const kbm = read('sources/kybernos-plugin-client/28-workspace-settings.js')
const md = read('packages/kybernos-multi-device/client.js')
const need = (ok, msg) => { if (!ok) throw new Error('RED: ' + msg) }

need(kbm.includes('.kbm-members.kbm-v-cards{grid-template-columns:repeat(auto-fill,minmax(min(320px,100%),1fr))!important}'), 'kbm-v-cards track min(320px,100%)')
need(/\.kb9m \.ttl \.nm\{[^}]*flex-wrap:wrap/.test(css) && /\.kb9m \.ttl h1\{[^}]*max-width:100%/.test(css), 'team header name row wraps, pill intact')
const phone = css.split('@media (max-width:760px){').at(-1)
need(/\.kb9m \[data-kb="kaby-head"\] \.ttl \.meta\{[^}]*white-space:normal;overflow-wrap:anywhere;overflow:visible/.test(phone), 'Kaby description is not clipped')
need(/\.kb9m \.ttl h1\{[^}]*white-space:normal;overflow-wrap:anywhere/.test(phone), 'long agent names can wrap')
const targets = ['.top .crumb', '.top .iconbtn', '.top>.kbm-btn', '.top>button.pill', '.ph .kbm-btn', '.acts2 .kbm-btn', '.seg button', '.top .kb8-th-menu button']
need(css.includes('.kb9m :is(.top button,.ph button,.seg button,.kb9v-navsel):focus-visible{outline:2px solid var(--dsw-alias-label-primary)'), 'sheet controls keep a visible theme-aware keyboard focus')
for (const target of targets) {
  const hit = [...phone.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some(([, selectors, rule]) =>
    selectors.split(',').some(s => s.trim() === `.kb9m ${target}`) &&
    ['min-width', 'min-height'].every(p => rule.includes(`${p}:var(--kb-touch,44px)`)))
  need(hit, `phone touch target: ${target}`)
}
need(/\.kb9m \.top \.kb8-th-more\{margin-left:auto/.test(phone) && /\.kb9m \.top \.kb8-th-menu\{top:calc\(100%/.test(phone), 'wrapped actions menu stays right-aligned below its trigger')
need(/\.kbmd-ctx \.kbmd-crow\{[^}]*flex-wrap:wrap/.test(md) && /\.kbmd-ctx \.kbmd-crow>\.kbmd-path\{[^}]*flex:1 1 max-content/.test(md), 'ctx row wraps, short path keeps natural width')
need(/^\.kbmd-path\{[^}]*overflow-wrap:anywhere/m.test(md) && !/\.kbmd-ctx \.kbmd-crow>\.kbmd-path\{[^}]*ellipsis/.test(md), 'base path wrapping kept, no ctx ellipsis')
console.log('GREEN: ui-narrow')
