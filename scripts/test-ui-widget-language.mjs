// Verify language changes at runtime without a DOM dependency or a network request.
import assert from 'node:assert/strict'
import { panelWord, panelLocale, wt } from '../packages/kybernos-adaptive-ui/src/panel-lang.js'
import { badgeOf, cardOf } from '../packages/kybernos-adaptive-ui/src/trade.js'
import { ago, cardProvenance, counterProvenance, feedProvenance } from '../packages/kybernos-adaptive-ui/src/provenance.js'
import { addWidget } from '../packages/kybernos-adaptive-ui/src/trade-store.js'

const view = { id: 'mine:sample', name: { en: 'Orders', fr: 'Commandes' } }
const saved = JSON.stringify(cardOf(view))
const reject = async () => Response.json({ ok: false, error: 'not_a_widget' })
const previous = globalThis.document
try {
  globalThis.document = { documentElement: {} }
  for (const lang of ['en-US', 'fr-CA', 'kybernos', 'en']) {
    globalThis.document.documentElement.lang = lang
    const en = lang.startsWith('en')
    const locale = panelLocale()
    assert.equal(locale, en ? 'en-US' : 'fr-FR')
    assert.equal(panelWord(view.name), en ? 'Orders' : 'Commandes')
    assert.equal(panelWord({ fr: 'Atelier' }), 'Atelier')
    assert.equal(panelWord('Mon atelier'), 'Mon atelier')
    assert.equal(wt('Fermer', 'Close'), en ? 'Close' : 'Fermer')
    const age = ago(0, 120000, locale)
    assert.equal(age, en ? '2 min ago' : 'il y a 2 min')
    const counter = { data: { count: 2, at: 0 }, auto: true, every: 60 }
    assert.equal(counterProvenance(counter, 120000, locale).label, en ? 'Local counter' : 'Compteur local')
    assert.equal(counterProvenance({ ...counter, auto: false }, 120000, locale).label, en ? 'Counter paused' : 'Compteur en pause')
    assert.equal(counterProvenance(counter, 181000, locale).tone, 'warn')
    assert.equal(counterProvenance({}, 0, locale).label, en ? 'Loading…' : 'Lecture…')
    assert.equal(counterProvenance({ data: null }, 0, locale).label, en ? 'Unavailable' : 'Indisponible')
    assert.equal(cardProvenance({ snapshotAt: 0 }, 120000, locale).detail, en ? 'read 2 min ago' : 'lu il y a 2 min')
    assert.equal(cardProvenance({}, 0, locale).detail, en ? 'fictional data' : 'données fictives')
    assert.equal(feedProvenance({ status: 'live', at: 0 }, 0, locale).label, en ? 'Live' : 'En direct')
    assert.equal(feedProvenance({ status: 'offline', at: 0 }, 120000, locale).detail, en ? 'last read 2 min ago' : 'dernière lecture il y a 2 min')
    const data = { status: 'ready', rows: 2, samples: 0 }
    const badge = badgeOf({ data }, age, locale)
    assert.equal(badge.label, en ? 'Your Tables' : 'Tes Tables')
    assert.ok(badge.detail.endsWith(age))
    assert.equal(badgeOf({ data, failed: true }, age, locale).key, 'stopped')
    assert.equal(badgeOf({ data: { ...data, samples: 2 } }, age, locale).key, 'demo')
    await assert.rejects(addWidget('invalid', reject), en ? /not a widget code/ : /pas le code/)
    assert.equal(JSON.stringify(cardOf(view)), saved)
  }
} finally {
  if (previous === undefined) delete globalThis.document
  else globalThis.document = previous
}
console.log('Widget language: runtime labels, refusal, provenance and stable card identity passed.')
