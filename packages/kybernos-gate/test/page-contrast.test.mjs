import test from 'node:test'
import assert from 'node:assert/strict'
import { renderLogin, renderStarting } from '../core/page.mjs'

const nonce = 'contrast-test-nonce'
const login = renderLogin({ lang: 'en', nonce, next: '/', sessionDays: 30, error: undefined, user: '' })
const starting = renderStarting({ lang: 'en', nonce })
const styleOf = html => html.match(/<style[^>]*>([\s\S]*?)<\/style>/i)?.[1] ?? ''
const loginCss = styleOf(login), startingCss = styleOf(starting), css = loginCss

const parseVars = block => Object.fromEntries([...String(block).matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)].map(m => [m[1], m[2].trim()]))
const light = parseVars(css.match(/(?:^|\})\s*:root\s*\{([^}]*)\}/)?.[1])
const darkOverride = parseVars(css.match(/@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s*\{\s*:root\s*\{([^}]*)\}/)?.[1])
const dark = { ...light, ...darkOverride }

const num = p => p.endsWith('%') ? parseFloat(p) * 2.55 : Number(p)
const color = raw => {
  assert.equal(typeof raw, 'string', `missing color: ${raw}`)
  const s = raw.trim().toLowerCase()
  if (s.startsWith('#')) {
    let h = s.slice(1); if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join('')
    assert.ok(h.length === 6 || h.length === 8, `unsupported hex color: ${raw}`)
    return [...[0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1]
  }
  const m = s.match(/^rgba?\((.+)\)$/); assert.ok(m, `unsupported color: ${raw}`)
  const p = m[1].split(/[\s,/]+/).filter(Boolean), rgb = p.slice(0, 3).map(num)
  const a = p[3] === undefined ? 1 : p[3].endsWith('%') ? parseFloat(p[3]) / 100 : Number(p[3])
  assert.ok(rgb.length === 3 && rgb.every(v => Number.isFinite(v) && v >= 0 && v <= 255) && Number.isFinite(a) && a >= 0 && a <= 1, `invalid color: ${raw}`)
  return [...rgb, a]
}
const blend = (fg, bg) => fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3])).concat(1)
const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
const lum = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
const contrast = (fgName, bgName, palette) => {
  const bg = color(palette[bgName]), fg = blend(color(palette[fgName]), bg), l = [lum(fg), lum(bg)].sort((a, b) => b - a)
  assert.equal(bg[3], 1, `${bgName} must be opaque`); return (l[0] + 0.05) / (l[1] + 0.05)
}

const rule = selector => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), m = css.match(new RegExp(`(?:^|[}\\n])\\s*${escaped}\\s*\\{([^}]*)\\}`))
  assert.ok(m, `missing CSS rule: ${selector}`); return m[1]
}
const value = (selector, prop) => {
  const m = rule(selector).match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`)); assert.ok(m, `missing ${prop} on ${selector}`); return m[1].trim()
}
const usesVar = (selector, prop, name) => assert.ok(value(selector, prop).includes(`var(${name})`), `${selector} ${prop} must use var(${name})`)

test('login and starting share one CSS palette with expected variable wiring', () => {
  assert.ok(loginCss.length > 0, 'login page must include its CSS')
  assert.equal(startingCss, loginCss, 'renderStarting and renderLogin must share identical CSS')
  for (const name of ['--bg-page', '--bg-card', '--text-1', '--text-2', '--danger', '--primary', '--primary-text', '--warn', '--warn-bg', '--ok', '--ok-bg', '--kb-accent', '--field-edge']) {
    assert.equal(typeof light[name], 'string', `light palette missing ${name}`)
  }
  assert.ok(Object.keys(darkOverride).length > 0, 'dark override palette is missing')
  assert.notEqual(dark['--bg-card'], light['--bg-card'], 'dark override must change the card background')
  usesVar('body', 'background', '--bg-page'); usesVar('body', 'color', '--text-1')
  usesVar('.card', 'background', '--bg-card'); usesVar('input', 'color', '--text-1'); usesVar('input', 'background', '--bg-card')
  assert.match(rule('input'), /border(?:-color)?\s*:[^;]*var\(--field-edge\)/, 'input border must use var(--field-edge)')
  usesVar('.msg.err', 'color', '--danger'); usesVar('.box', 'background', '--warn-bg'); usesVar('.box b', 'color', '--warn')
  usesVar('.btn', 'color', '--primary-text'); usesVar('.btn', 'background', '--primary')
  usesVar('.ok .tick', 'background', '--ok-bg'); usesVar('.ok .tick', 'color', '--ok')
})

test('text and non-text contrasts meet thresholds in light and dark', () => {
  const pairs = [
    ['--text-1', '--bg-card', 4.5], ['--text-2', '--bg-card', 4.5], ['--danger', '--bg-card', 4.5], ['--text-2', '--bg-page', 4.5],
    ['--primary-text', '--primary', 4.5], ['--warn', '--warn-bg', 4.5],
    ['--kb-accent', '--bg-card', 3], ['--ok', '--ok-bg', 3], ['--field-edge', '--bg-card', 3],
  ]
  for (const [mode, palette] of [['light', light], ['dark', dark]]) {
    for (const [fg, bg, min] of pairs) {
      const ratio = contrast(fg, bg, palette)
      assert.ok(ratio >= min, `${mode}: ${fg} on ${bg} is ${ratio.toFixed(3)}, needs >= ${min}`)
    }
  }
})

test('placeholder is solid text-2 and input focus outline uses kb-accent', () => {
  assert.equal(value('input::placeholder', 'color'), 'var(--text-2)')
  assert.equal(Number(value('input::placeholder', 'opacity').replace(/\s*!important\s*$/, '')), 1, 'placeholder opacity must be 1')
  assert.match(rule('input:focus-visible'), /outline(?:-color)?\s*:[^;]*var\(--kb-accent\)/, 'input focus outline must use var(--kb-accent)')
  assert.equal(value('input', 'font-size'), '16px')
  assert.equal(value('input', 'height'), '44px')
  assert.equal(value('.card:has(>.ok:not(.hide))', 'text-align'), 'center')
})
