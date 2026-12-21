#!/usr/bin/env node
// The plans, from three places that must say the same thing (owner, 2026-12-10: « the plans on the website and in the app differ: why was it
// not checked? »). Nothing compared them: the app's test fixture still had the budgets of before 2026-12-03, the website test checked only
// itself, and the app's reader dropped the Telephony pot and every Max level without a red test anywhere.
//
// The server's catalogue is the source (`GET /v1/offers`: one credit for each level since 2026-12-18). Checked:
//   1. the app's reader (packages/kybernos-cloud/pay.mjs `offersView`) on the server's live document keeps EVERY individual level (a computer sold by itself is not one), each
//      with its credit;
//   2. the app's test fixture (lib-offers-test.mjs) has the server's levels, prices and budgets, and its Team plan's seats,
//      per-seat prices and credit (the Team figures are also asserted offline, without the server);
//   3. the website's grid (kybernos-website/src/data/pricing-catalogue.ts, when that repository is beside this one) has the same prices,
//      the same credit for Plus and Pro, and the same Max sizes.
//
//   node scripts/test-offers-sources.mjs [--offers <url>] [--website <dir>] [--require]
//
// The server: KB_OFFERS_URL or --offers, else the development server. Offline, or without the website: that part is SKIPPED and said so
// (exit 0), unless --require (exit 1). Exit 1 when a figure differs.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { offersView } from '../packages/kybernos-cloud/pay.mjs'
import { offersDocument } from '../packages/kybernos-cloud/lib-offers-test.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined }
const REQUIRE = process.argv.includes('--require')
const URL_OFFERS = arg('--offers') || process.env.KB_OFFERS_URL || 'https://kybernos-dev-server.fly.dev/v1/offers'
// Beside this repository's main checkout (a worktree sits deeper, under .claude/worktrees/).
const mainCheckout = (() => { try { return dirname(execFileSync('git', ['-C', here, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()) } catch (e) { return join(here, '..') } })()
const WEBSITE = resolve(arg('--website') || process.env.KB_WEBSITE_DIR || join(mainCheckout, '..', 'kybernos-website'))

let failed = 0
let skipped = 0
const check = (name, ok, detail) => { if (ok) console.log('  ✓ ' + name); else { failed += 1; console.log('  ✗ ' + name + (detail !== undefined ? '  — ' + detail : '')) } }
const skip = (name, why) => { skipped += 1; console.log('  - ' + name + ' SKIPPED: ' + why) }
const cents = (v) => Math.round(Number(v) * 100)
/** A level as compared: key, monthly and yearly USD price, budgets in cents by pot. */
const shape = (l) => ({ key: l.key, month: cents(l.prices.USD.month), year: cents(l.prices.USD.year), budgets: Object.fromEntries(Object.entries(l.budgets).map(([k, v]) => [k, cents(v)])) })
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
/** The Team plan as compared: the seats it sells and its one per-seat band's prices, credit and seat range. */
const teamShape = (p) => {
  const band = Array.isArray(p.components) ? p.components.find((c) => c.key === 'band:0') : undefined
  const sorted = (o) => o === undefined ? null : Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]))
  return {
    seats: p.seats === undefined ? null : { min: p.seats.min, max: p.seats.max },
    prices: band === undefined || band.prices === undefined ? null : Object.fromEntries(Object.keys(band.prices).sort().map((cur) => [cur, { year: band.prices[cur].year, month: band.prices[cur].month }])),
    budgets: band === undefined ? null : sorted(band.budgets),
    up_to: band === undefined ? null : band.up_to,
    price_mode: band === undefined ? null : band.price_mode,
    usage_multiple: band === undefined ? null : band.usage_multiple,
  }
}

const doc = offersDocument()
const fixture = offersView(doc).individual.levels.map(shape)
const fixtureTeam = doc.plans.find((p) => p.key === 'team')
const band = fixtureTeam === undefined ? undefined : fixtureTeam.components.find((c) => c.key === 'band:0')
console.log('the app\'s test fixture — Team, offline')
check('Team sells 2 to 999 seats', fixtureTeam !== undefined && fixtureTeam.seats !== undefined && fixtureTeam.seats.min === 2 && fixtureTeam.seats.max === 999, JSON.stringify(fixtureTeam && fixtureTeam.seats))
const prices = band === undefined || band.prices === undefined ? null : band.prices
const perSeat = (currency, interval) => cents(prices !== null && prices[currency] !== undefined ? prices[currency][interval] : NaN) === (interval === 'month' ? 4900 : 3900)
check('Team is 49.00 a month per seat, 39.00 a month on a yearly commitment, in EUR and USD', band !== undefined && band.price_mode === 'unit' && band.up_to === 999 && band.usage_multiple === 2 && ['EUR', 'USD'].every((c) => perSeat(c, 'month') && perSeat(c, 'year')), JSON.stringify(prices))
check('each Team seat carries 20.00 of credit a month', band !== undefined && band.budgets !== undefined && cents(band.budgets.all) === 2000, JSON.stringify(band && band.budgets))

console.log('the server\'s offers (' + URL_OFFERS + ')')
let live = null
try {
  const r = await fetch(URL_OFFERS, { signal: AbortSignal.timeout(10000), headers: { accept: 'application/json' } })
  if (r.ok) live = await r.json()
} catch (e) { live = null }
if (live === null) {
  if (REQUIRE) check('the server answers its offers', false); else skip('the server\'s offers', 'not reachable')
} else {
  const plan = (live.plans || []).find((p) => p.kind === 'individual')
  const view = offersView(live)
  check('the app reads the server\'s document', view !== null && view.individual !== null)
  if (view !== null && view.individual !== null && plan !== undefined) {
    const sent = plan.components.map((c) => c.key).filter((k) => !k.startsWith('machine-'))
    const kept = view.individual.levels.map((l) => l.key)
    check('the app keeps every level the server sells (' + sent.join(', ') + ')', same(sent, kept), 'kept: ' + kept.join(', '))
    check('each level the app keeps has its one credit', view.individual.levels.every((l) => cents(l.budgets.all) > 0), JSON.stringify(view.individual.levels.map((l) => [l.key, l.budgets])))
    const server = view.individual.levels.map(shape)
    check('the app\'s test fixture has the server\'s levels, prices and budgets', same(server, fixture), '\n      server  ' + JSON.stringify(server) + '\n      fixture ' + JSON.stringify(fixture))
  }
  const liveTeam = (live.plans || []).find((p) => p.key === 'team')
  const serverTeam = liveTeam === undefined ? null : teamShape(liveTeam)
  const ourTeam = fixtureTeam === undefined ? null : teamShape(fixtureTeam)
  check('the app\'s test fixture has the server\'s Team seats, prices and credit', liveTeam !== undefined && same(serverTeam, ourTeam), '\n      server  ' + JSON.stringify(serverTeam) + '\n      fixture ' + JSON.stringify(ourTeam))
}

console.log('the website\'s grid (' + WEBSITE + ')')
const gridFile = join(WEBSITE, 'src', 'data', 'pricing-catalogue.ts')
if (!existsSync(gridFile)) {
  if (REQUIRE) check('the website\'s grid is beside this repository', false); else skip('the website\'s grid', 'no ' + gridFile)
} else {
  const src = readFileSync(gridFile, 'utf8')
  // The grid is data written out; it is read with patterns, so a change of its shape makes this red rather than silently green.
  const planOf = (key) => {
    const m = new RegExp("\\{ key: '" + key + "'[^\\n]*?annual: \\{ USD: (\\d+)[^}]*\\}, monthly: \\{ USD: (\\d+)[^}]*\\} \\}, budgets: \\{ all: (\\d+) \\}").exec(src)
    return m === null ? null : { year: Number(m[1]) * 100, month: Number(m[2]) * 100, budgets: { all: Number(m[3]) * 100 } }
  }
  const maxBlock = /export const MAX_LEVELS[^=]*=\s*\[([\s\S]*?)\];/.exec(src)
  const maxLevels = maxBlock === null ? [] : [...maxBlock[1].matchAll(/annual: \{ USD: (\d+)[^}]*\}, monthly: \{ USD: (\d+)/g)].map((m) => ({ year: Number(m[1]) * 100, month: Number(m[2]) * 100 }))
  const ref = live !== null && offersView(live) !== null && offersView(live).individual !== null ? offersView(live).individual.levels.map(shape) : fixture
  const by = (k) => ref.find((l) => l.key === k)
  for (const [site, key] of [['plus', 'solo'], ['pro', 'studio']]) {
    const s = planOf(site)
    const r = by(key)
    check('website ' + site + ' = server ' + key + ': prices and credit', s !== null && r !== undefined && same(s, { year: r.year, month: r.month, budgets: r.budgets }), JSON.stringify({ site: s, server: r }))
  }
  const pools = ref.filter((l) => /^max(-|$)/.test(l.key)).map((l) => ({ year: l.year, month: l.month }))
  check('website Max sizes = server Max levels (price a month, by the year and month by month)', maxLevels.length > 0 && same(maxLevels, pools), JSON.stringify({ site: maxLevels, server: pools }))
}

console.log(failed === 0 ? '\noffers sources agree' + (skipped > 0 ? ' (' + skipped + ' part(s) SKIPPED)' : '') : '\n' + failed + ' check(s) failed')
process.exit(failed === 0 ? 0 : 1)
