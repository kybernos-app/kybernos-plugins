const kraken = 'https://api.kraken.com/0/public/';
const paris = 'https://api.open-meteo.com/v1/forecast?latitude=48.8566&longitude=2.3522&hourly=temperature_2m&forecast_hours=24&timezone=UTC&timeformat=unixtime';
const rates = 'https://api.frankfurter.dev/v2/rates?base=EUR&quotes=USD';
const day = 86_400_000;
const isoDay = ms => new Date(ms).toISOString().slice(0, 10);

async function get(url, signal) {
  const response = await fetch(url, { signal, redirect: 'error', credentials: 'omit', cache: 'no-store' });
  if (!response.ok) throw new Error(`Feed HTTP ${response.status}`);
  const data = await response.json();
  if (data.error?.length || data.error === true) throw new Error('Provider error');
  return data;
}

function number(value) {
  if (typeof value === 'string' && value.trim()) value = Number(value);
  if (!Number.isFinite(value)) throw new Error('Invalid feed value');
  return value;
}

function series(points, interval) {
  points.sort((a, b) => a.t - b.t);
  if (!points.length || points.some(({ t }, i) => !Number.isSafeInteger(t) || t <= 0 ||
    (i && (interval ? t - points[i - 1].t !== interval : t <= points[i - 1].t)))) {
    throw new Error('Invalid feed timeline');
  }
  return points;
}

async function fx(signal) {
  const [candles, ticker] = await Promise.all([
    get(`${kraken}OHLC?pair=EURUSD&interval=1`, signal),
    get(`${kraken}Ticker?pair=EURUSD`, signal),
  ]);
  const quote = ticker.result.ZEURZUSD;
  const bid = number(quote.b[0]);
  const ask = number(quote.a[0]);
  if (bid <= 0 || ask < bid) throw new Error('Invalid quote');
  const points = candles.result.ZEURZUSD.slice(-90).map(([time, open, high, low, close]) => {
    const o = number(open), h = number(high), l = number(low), v = number(close);
    if (l <= 0 || l > Math.min(o, v) || h < Math.max(o, v)) throw new Error('Invalid candle');
    return { t: number(time) * 1000, v, o, h, l };
  });
  if (points.length !== 90) throw new Error('Incomplete candles');
  return { points: series(points, 60_000), bid, ask };
}

async function weather(signal) {
  const { hourly } = await get(paris, signal);
  if (hourly.time.length !== 24 || hourly.temperature_2m.length !== 24) throw new Error('Incomplete forecast');
  const points = hourly.time.map((time, i) => ({ t: number(time) * 1000, v: number(hourly.temperature_2m[i]) }));
  return { points: series(points, 3_600_000) };
}

async function stats(signal) {
  // Both bounds are inclusive. Keep publication gaps rather than inventing rates.
  const now = Date.now();
  const from = isoDay(now - 29 * day), to = isoDay(now);
  const rows = await get(`${rates}&from=${from}&to=${to}`, signal);
  const points = rows.map(({ date, base, quote, rate }) => {
    const t = Date.parse(`${date}T00:00:00Z`);
    const v = number(rate);
    if (base !== 'EUR' || quote !== 'USD' || v <= 0 || date < from || date > to || isoDay(t) !== date) {
      throw new Error('Invalid daily rate');
    }
    return { t, v };
  });
  return { points: series(points) };
}

export async function load(id, signal) {
  signal?.throwIfAborted();
  let data;
  switch (id) {
    case 'fx': data = await fx(signal); break;
    case 'weather': data = await weather(signal); break;
    case 'stats': data = await stats(signal); break;
    default: throw new RangeError('Unknown feed');
  }
  return { id, at: Date.now(), ...data };
}

// A feed read with a key of the vault (1.2). The host makes the request (kybernos-vault, vault-feeds.mjs): this page only gets numbers and times,
// from its own origin, with its own session. An ended grant stops the feed for good: only a new yes of the owner starts another.
const ENDED = {
  expired: 'Autorisation terminée · 2 h écoulées',
  closed: 'Autorisation terminée · carte fermée',
  revoked: 'Autorisation terminée · arrêtée',
  failing: 'Autorisation terminée · le site ne répond plus',
  unknown: 'Autorisation terminée',
};
export async function loadVault(grant, signal) {
  signal?.throwIfAborted();
  const response = await fetch(`/kybernos-vault/feed?id=${encodeURIComponent(grant)}`, { signal, credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) throw new Error(`Feed HTTP ${response.status}`);
  const { feed } = await response.json();
  if (!feed || feed.ok !== true) {
    const end = new Error(ENDED[feed?.ended] ?? ENDED.unknown);
    end.final = true;
    throw end;
  }
  if (!feed.points.length) throw new Error(feed.error ?? 'No reading yet');
  return { id: 'vault', at: feed.at, points: series(feed.points.map(({ t, v }) => ({ t: number(t), v: number(v) }))) };
}
