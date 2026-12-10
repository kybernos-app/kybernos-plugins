// A document of offers as `GET /v1/offers` publishes it (schema 2, kybernos-server `docs/contract/in-app-subscription.md` § 6), with the
// launch catalogue's figures. Used by test-billing-proxy.mjs and by the stand-in server of a sandbox (scripts/fake-billing.mjs). It is a
// test fixture: the app reads the real figures from the server and writes none of its own.
const level = (key, name, budgets, times, year, month) => ({
  key, copy: { en: { name } }, access_tier: 1, features: ['byok', 'connections', 'hosted_runs', 'computers', 'remote'], usage_multiple: times, budgets,
  prices: { EUR: { year, month }, USD: { year, month } },
})

export const offersDocument = (change = {}) => ({
  schema: 2,
  version: 'sha256:' + '0'.repeat(64),
  tax_basis: 'inclusive',
  currencies: [{ code: 'EUR', decimals: 2 }, { code: 'USD', decimals: 2 }],
  feature_labels: { byok: { en: 'Your own model keys' } },
  plans: [
    {
      key: 'free', kind: 'free', model: 'free', sort: 0, plan_version: 3, copy: { en: { name: 'Free' } }, currencies: [],
      components: [{ key: 'free', copy: { en: { name: 'Free' } }, access_tier: 0, features: ['byok', 'connections', 'hosted_runs', 'computers', 'remote'], prices: {} }],
      welcome_credit: { amount_usd: '0.50', days: 30 },
    },
    {
      key: 'solo', kind: 'individual', model: 'level', sort: 1, plan_version: 3, copy: { en: { name: 'Individual' } }, currencies: ['EUR', 'USD'],
      components: [
        // The server catalogue since 2026-12-03 (ADR 0076): four pots for Plus and Pro, one pool for each size of Max. Checked against the
        // server's catalogue/solo.json by scripts/test-offers-sources.mjs (against the live GET /v1/offers, and the website grid when that repository is beside this one).
        level('solo', 'Plus', { models: '13.00', cloud: '3.00', connectors: '2.00', telephony: '1.00' }, 1, '19.00', '24.00'),
        level('studio', 'Pro', { models: '28.00', cloud: '6.00', connectors: '3.00', telephony: '2.00' }, 2.15, '39.00', '49.00'),
        level('max', 'Max', { all: '78.00' }, 4, '78.00', '98.00'),
        level('max-150', 'Max 150', { all: '150.00' }, 7.69, '150.00', '188.00'),
        level('max-250', 'Max 250', { all: '250.00' }, 12.85, '250.00', '313.00'),
        level('max-500', 'Max 500', { all: '500.00' }, 25.62, '500.00', '625.00'),
      ],
    },
    {
      key: 'team', kind: 'team', model: 'seat_bands', sort: 2, plan_version: 3, copy: { en: { name: 'Team' } }, currencies: ['EUR'], seats: { min: 2, max: 50 },
      components: [{ key: 'band:0', copy: { en: { name: '2-10 seats' } }, access_tier: 2, features: ['team.members'], prices: { EUR: { month: '29.00' } }, up_to: 10, price_mode: 'unit' }],
    },
    {
      key: 'topup', kind: 'topup', model: 'amount', sort: 3, plan_version: 3, copy: { en: { name: 'Top-up' } }, currencies: ['EUR', 'USD'],
      components: [{ key: 'pack', copy: { en: { name: 'Budget' } }, access_tier: 0, features: [], prices: { EUR: { once: '1.00' }, USD: { once: '1.00' } } }],
      pack: { min_qty: 10, max_qty: 2000, expires_months: 12, budget_usd: '1.00' },
    },
  ],
  tariffs: {},
  formulas: { interval_order: ['year', 'month'], months_in: { year: 12, month: 1 }, models: {}, vectors: [] },
  channels: { web: { provider: 'stripe' }, ios: { default: 'none', regions: {}, products: {} }, android: { default: 'none', regions: {}, products: {} }, android_direct: { default: 'none', regions: {} } },
  ...change,
})
