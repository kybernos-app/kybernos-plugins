// The ready cards the shipped themes bring to the chat (kybernos/adaptive-ui#view), read the way the card reads them: the real registry, the real Tables with the
// theme's sample rows, and the card's own arithmetic, checked against the rows themselves. Hermetic (lib-template-world.mjs: a temp folder only).
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openWorld } from './lib-template-world.mjs'
import { offeredViews, viewsGuide } from '../packages/kybernos-adaptive-ui/views.mjs'
import { readView } from '../packages/kybernos-adaptive-ui/src/trade-store.js'
import { badgeOf } from '../packages/kybernos-adaptive-ui/src/trade.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'kybernos-plugin', 'themes')
const signal = new AbortController().signal
const now = Date.now()
const themes = readdirSync(ROOT).filter((d) => existsSync(join(ROOT, d, 'views')))
assert.ok(themes.includes('ecommerce'))

for (const dir of themes) {
  const themeDir = join(ROOT, dir)
  const world = openWorld({ themeDir, now })
  const bare = openWorld({ themeDir, now, sample: false })
  try {
    const views = offeredViews(world.registry)
    assert.equal(views.length, readdirSync(join(themeDir, 'views')).length, dir + ': every file is offered')
    for (const v of views) {
      const ask = (w) => async (path) => w.fetch({ method: 'GET', path })
      const r = await readView(v, signal, ask(world))
      assert.equal(r.status, 'ready', v.id)
      assert.equal(r.broken, 0, v.id + ': every table and field it reads is in the theme\'s database')
      assert.equal(r.samples, r.rows, v.id + ': the rows of the theme are known as examples')
      assert.equal(badgeOf({ data: r, at: now }, '').key, 'demo')
      assert.equal((await readView(v, signal, ask(bare))).status, 'empty', v.id + ': no row, no figure')
      assert.ok(viewsGuide(views).includes(v.id))
      console.log('ok   ' + v.id)
    }
    if (dir === 'ecommerce') {
      const rows = JSON.parse(readFileSync(join(themeDir, 'demo', 'db-sample.json'), 'utf8')).rows
      const orders = rows.orders.map((x) => x.values)
      const low = rows.product.map((x) => x.values).filter((p) => p.status !== 'draft' && typeof p.stock === 'number' && typeof p.reorder_at === 'number' && p.stock <= p.reorder_at)
      const today = await readView(views.find((v) => v.id === 'ecommerce:today'), signal, async (path) => world.fetch({ method: 'GET', path }))
      assert.deepEqual(today.metrics.map((m) => m.value), [orders.filter((o) => ['paid', 'packed'].includes(o.stage)).length, orders.filter((o) => o.stage === 'new').length, low.length])
      assert.equal(today.chart.points.reduce((n, p) => n + p.value, 0) + today.chart.none, orders.length)
      console.log('ok   ecommerce: the figures are those of the rows', today.metrics.map((m) => m.value).join(' '))
    }
  } finally { world.close(); bare.close() }
}
