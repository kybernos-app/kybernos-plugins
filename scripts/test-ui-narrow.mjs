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
need(/\.kbmd-ctx \.kbmd-crow\{[^}]*flex-wrap:wrap/.test(md) && /\.kbmd-ctx \.kbmd-crow>\.kbmd-path\{[^}]*flex:1 1 max-content/.test(md), 'ctx row wraps, short path keeps natural width')
need(/^\.kbmd-path\{[^}]*overflow-wrap:anywhere/m.test(md) && !/\.kbmd-ctx \.kbmd-crow>\.kbmd-path\{[^}]*ellipsis/.test(md), 'base path wrapping kept, no ctx ellipsis')
console.log('GREEN: ui-narrow')
