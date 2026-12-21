// A document of offers as `GET /v1/offers` publishes it (schema 2, kybernos-server `docs/contract/in-app-subscription.md` § 6), with the
// launch catalogue's figures. Used by test-billing-proxy.mjs and by the stand-in server of a sandbox (scripts/fake-billing.mjs). It is a
// test fixture: the app reads the real figures from the server and writes none of its own.
const level = (key, name, budgets, times, year, month) => ({
  key, copy: { en: { name } }, access_tier: 1, features: ['byok', 'connections', 'hosted_runs', 'computers', 'remote'], usage_multiple: times, budgets,
  prices: { EUR: { year, month }, USD: { year, month } },
})

/** A computer by itself: no plan's credit, so no multiple of the first level's. */
const machine = (key, name, year, month) => { const { usage_multiple: _, ...rest } = level(key, name, { all: '0.65' }, null, year, month); return { ...rest, computer: { shape: '2x2g', disk_gb: 10 } } }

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
        // The server catalogue since 2026-12-18: one credit for each level, and computers sold by themselves (« machine-… »), which the app's plans leave out. Checked against the
        // server's live GET /v1/offers by scripts/test-offers-sources.mjs (and the website grid when that repository is beside this one).
        // The smallest plan (2026-12-18): the one with a free trial, and a computer of 1 GB.
        { ...level('starter', 'Starter', { all: '0.50' }, 0.05, '9.00', '11.00'), access_tier: 0, computer: { shape: '1x1g', disk_gb: 10 } },
        machine('machine-2', 'Computer 2 GB', '9.00', '11.00'),
        level('solo', 'Plus', { all: '10.00' }, 1, '19.00', '24.00'),
        machine('machine-4', 'Computer 4 GB', '19.00', '24.00'),
        level('studio', 'Pro', { all: '20.00' }, 2, '39.00', '49.00'),
        machine('machine-8', 'Computer 8 GB', '38.00', '47.00'),
        level('max', 'Max', { all: '40.00' }, 4, '78.00', '98.00'),
        level('max-150', 'Max 150', { all: '75.00' }, 7.5, '150.00', '188.00'),
        level('max-250', 'Max 250', { all: '125.00' }, 12.5, '250.00', '313.00'),
        level('max-500', 'Max 500', { all: '250.00' }, 25, '500.00', '625.00'),
      ],
      trial: { days: 7, usd: '0.50', level: 'starter', keep_days: 7 },
    },
    {
      key: 'team', kind: 'team', model: 'seat_bands', sort: 2, plan_version: 3, copy: { en: { name: 'Team' } }, currencies: ['EUR', 'USD'], seats: { min: 2, max: 999 },
      components: [
        // The Team grid of 2026-12-18 (catalogue/team.json): one band from 2 to 999 seats, 49 a month per seat (39 on a yearly commitment), in EUR and USD, each with its own
        // 2x4g computer and 20.00 of credit a month.
        {
          key: 'band:0', copy: { en: { name: 'Per seat' } }, access_tier: 2,
          features: ['team.members', 'team.lessons', 'team.skills', 'team.automations', 'byok', 'connections', 'hosted_runs', 'computers', 'computers.always_on', 'calls.agent', 'mcp.kaby'],
          usage_multiple: 2, budgets: { all: '20.00' }, computer: { shape: '2x4g', disk_gb: 25 },
          prices: { EUR: { year: '39.00', month: '49.00' }, USD: { year: '39.00', month: '49.00' } },
          up_to: 999, price_mode: 'unit',
        },
      ],
      shared_computer: { shape: '2x4g', disk_gb: 25 },
      extra_computers: [
        { key: 'machine-2', copy: { en: { name: 'Computer 2 GB' } }, computer: { shape: '2x2g', disk_gb: 10 }, usd: '0.00', prices: { EUR: { year: '9.00', month: '11.00' }, USD: { year: '9.00', month: '11.00' } } },
        { key: 'machine-2-credit', copy: { en: { name: 'Computer 2 GB with credit' } }, computer: { shape: '2x2g', disk_gb: 10 }, usd: '10.00', prices: { EUR: { year: '19.00', month: '24.00' }, USD: { year: '19.00', month: '24.00' } } },
        { key: 'machine-4', copy: { en: { name: 'Computer 4 GB' } }, computer: { shape: '2x4g', disk_gb: 25 }, usd: '0.00', prices: { EUR: { year: '19.00', month: '24.00' }, USD: { year: '19.00', month: '24.00' } } },
        { key: 'machine-4-credit', copy: { en: { name: 'Computer 4 GB with credit' } }, computer: { shape: '2x4g', disk_gb: 25 }, usd: '20.00', prices: { EUR: { year: '39.00', month: '49.00' }, USD: { year: '39.00', month: '49.00' } } },
        { key: 'machine-8', copy: { en: { name: 'Computer 8 GB' } }, computer: { shape: '4x8g', disk_gb: 50 }, usd: '0.00', prices: { EUR: { year: '38.00', month: '47.00' }, USD: { year: '38.00', month: '47.00' } } },
        { key: 'machine-8-credit', copy: { en: { name: 'Computer 8 GB with credit' } }, computer: { shape: '4x8g', disk_gb: 50 }, usd: '40.00', prices: { EUR: { year: '78.00', month: '98.00' }, USD: { year: '78.00', month: '98.00' } } },
      ],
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
