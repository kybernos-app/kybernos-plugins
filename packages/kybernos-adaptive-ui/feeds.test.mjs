import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { load } from './feeds.mjs';

const now = Date.parse('2026-01-05T02:37:00Z');
const signal = new AbortController().signal;

function mock(t, respond) {
  t.mock.method(Date, 'now', () => now);
  return t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.signal, signal);
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    return Response.json(respond(url));
  });
}

test('fx: latest 90 one-minute candles and correct quote sides', async t => {
  const rows = Array.from({ length: 91 }, (_, i) => [now / 1000 - 60 * (90 - i) - 37, '1.1', '1.3', '1', '1.2']);
  const fetch = mock(t, url => {
    if (url === 'https://api.kraken.com/0/public/OHLC?pair=EURUSD&interval=1') return { result: { ZEURZUSD: rows } };
    assert.equal(url, 'https://api.kraken.com/0/public/Ticker?pair=EURUSD');
    return { result: { ZEURZUSD: { a: ['1.23'], b: ['1.21'] } } };
  });
  const result = await load('fx', signal);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(result.bid, 1.21);
  assert.equal(result.ask, 1.23);
  assert.equal(result.points.length, 90);
  assert.deepEqual(result.points[0], { t: rows[1][0] * 1000, v: 1.2, o: 1.1, h: 1.3, l: 1 });
});

test('weather: UTC seconds to milliseconds; zero is valid, missing is not', async t => {
  const time = Array.from({ length: 24 }, (_, i) => Date.UTC(2026, 0, 5, i + 2) / 1000);
  const temperatures = time.map((_, i) => i - 1);
  mock(t, url => {
    assert.equal(new URL(url).hostname, 'api.open-meteo.com');
    return { hourly: { time, temperature_2m: temperatures } };
  });
  const result = await load('weather', signal);
  assert.deepEqual(result.points[1], { t: Date.UTC(2026, 0, 5, 3), v: 0 });
  temperatures[1] = null;
  await assert.rejects(load('weather', signal), /Invalid feed value/);
});

test('stats: inclusive 30 UTC days across years, sorted without filling gaps', async t => {
  mock(t, url => {
    assert.equal(url, 'https://api.frankfurter.dev/v2/rates?base=EUR&quotes=USD&from=2025-12-07&to=2026-01-05');
    return ['2026-01-05', '2026-01-02'].map(date => ({ date, base: 'EUR', quote: 'USD', rate: 1.2 }));
  });
  assert.deepEqual(await load('stats', signal), {
    id: 'stats', at: now, points: [{ t: Date.UTC(2026, 0, 2), v: 1.2 }, { t: Date.UTC(2026, 0, 5), v: 1.2 }],
  });
});

test('unknown feeds and cancelled requests never reach fetch; HTTP errors propagate', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }));
  await assert.rejects(load('https://example.org'), RangeError);
  await assert.rejects(load('fx', AbortSignal.abort()), { name: 'AbortError' });
  assert.equal(fetch.mock.callCount(), 0);
  await assert.rejects(load('stats'), /HTTP 429/);
});

test('saved snapshots match the public feed contract', async () => {
  const data = JSON.parse(await readFile(new URL('./samples.json', import.meta.url), 'utf8'));
  for (const id of ['fx', 'weather', 'stats']) {
    const { points, at } = data[id];
    assert.equal(data[id].id, id);
    assert.ok(Number.isSafeInteger(at));
    assert.ok(id === 'stats' ? points.length > 0 && points.length <= 30 : points.length === (id === 'fx' ? 90 : 24));
    for (const [i, point] of points.entries()) {
      assert.ok(Number.isSafeInteger(point.t) && (!i || point.t > points[i - 1].t));
      assert.ok(Number.isFinite(point.v));
      if (id === 'fx') assert.ok([point.o, point.h, point.l].every(Number.isFinite));
      else assert.deepEqual(Object.keys(point).sort(), ['t', 'v']);
    }
  }
  assert.ok(data.fx.ask >= data.fx.bid && data.fx.bid > 0);
});
