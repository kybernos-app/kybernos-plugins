import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { packs, stripeMode, createCheckout, verifyEvent, StripeError } from './stripe.mjs';

const ENV = {
  STRIPE_SECRET_KEY: 'sk_test_local_dummy_key',
  STRIPE_WEBHOOK_SECRET: 'whsec_local_dummy_secret',
};
const SESSION_ID = 'cs_test_mock123';
const SESSION_URL = `https://checkout.stripe.com/c/pay/${SESSION_ID}#fid=mock`;
const NOW_SECONDS = 1_700_000_000;
const NOW_MS = NOW_SECONDS * 1000;

function fakeResponse(body, { ok = true, status = 200 } = {}) {
  return { ok, status, async json() { return body; } };
}

function fakeFetch(responseBody = { id: SESSION_ID, url: SESSION_URL, livemode: false }) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return fakeResponse(responseBody);
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

function makeEvent(sessionOverrides = {}, eventOverrides = {}) {
  return {
    id: 'evt_test_mock',
    object: 'event',
    type: 'checkout.session.completed',
    livemode: false,
    ...eventOverrides,
    data: {
      object: {
        id: SESSION_ID,
        object: 'checkout.session',
        livemode: false,
        mode: 'payment',
        payment_status: 'paid',
        currency: 'eur',
        amount_total: 999,
        client_reference_id: 'order-42',
        ...sessionOverrides,
      },
    },
  };
}

function signPayload(payload, { secret = ENV.STRIPE_WEBHOOK_SECRET, timestamp = NOW_SECONDS } = {}) {
  const raw = Buffer.isBuffer(payload) ? payload : Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload));
  const digest = createHmac('sha256', secret).update(`${timestamp}.`).update(raw).digest('hex');
  return { raw, header: `t=${timestamp},v1=${digest}`, digest };
}

function hasCode(code) {
  return (error) => error instanceof StripeError && error.code === code;
}

test('packs expose the exact fixed catalogue and are immutable', () => {
  assert.deepEqual(packs, [
    { coins: 500, cents: 499 },
    { coins: 1200, cents: 999 },
    { coins: 2700, cents: 1999 },
    { coins: 7500, cents: 4999 },
  ]);
  assert.ok(Object.isFrozen(packs));
  for (const pack of packs) assert.ok(Object.isFrozen(pack));
});

test('stripeMode is demo only when both variables are absent', () => {
  assert.equal(stripeMode({}), 'demo');
  assert.equal(stripeMode({ STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '' }), 'demo');
});

test('stripeMode is test only for non-empty test prefixes on both variables', () => {
  assert.equal(stripeMode(ENV), 'test');
  assert.equal(stripeMode({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_y' }), 'test');
  for (const env of [
    { STRIPE_SECRET_KEY: 'sk_test_x' },
    { STRIPE_WEBHOOK_SECRET: 'whsec_y' },
    { STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_WEBHOOK_SECRET: 'whsec_y' },
    { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_live_like' },
    { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'wrong_y' },
    { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_' },
    { STRIPE_SECRET_KEY: 'sk_test_', STRIPE_WEBHOOK_SECRET: 'whsec_y' },
    { STRIPE_SECRET_KEY: 'pk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_y' },
    { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: '' },
    { STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: 'whsec_y' },
  ]) {
    assert.equal(stripeMode(env), 'disabled');
  }
});

test('createCheckout sends a one-time EUR card Checkout request and returns only {id,url}', async () => {
  const fetchImpl = fakeFetch();
  const result = await createCheckout('order-42', 0, 'https://pico.example', { env: ENV, fetchImpl });

  assert.deepEqual(result, { id: SESSION_ID, url: SESSION_URL });
  assert.equal(fetchImpl.calls.length, 1);
  const call = fetchImpl.calls[0];
  assert.equal(call.url, 'https://api.stripe.com/v1/checkout/sessions');
  assert.equal(call.init.method, 'POST');
  assert.equal(call.init.headers.Authorization, `Bearer ${ENV.STRIPE_SECRET_KEY}`);
  assert.equal(call.init.headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.equal(call.init.headers.Accept, 'application/json');
  assert.equal(
    call.init.headers['Idempotency-Key'],
    `pico-checkout-${createHash('sha256').update('order-42', 'utf8').digest('hex')}`,
  );

  const body = new URLSearchParams(call.init.body);
  assert.equal(body.get('mode'), 'payment');
  assert.equal(body.get('client_reference_id'), 'order-42');
  assert.equal(body.get('success_url'), 'https://pico.example/?checkout=success');
  assert.equal(body.get('cancel_url'), 'https://pico.example/?checkout=cancel');
  assert.equal(body.get('payment_method_types[0]'), 'card');
  assert.equal(body.get('line_items[0][quantity]'), '1');
  assert.equal(body.get('line_items[0][price_data][currency]'), 'eur');
  assert.equal(body.get('line_items[0][price_data][unit_amount]'), '499');
  assert.equal(body.get('line_items[0][price_data][product_data][name]'), '500 KyCoins');
});

test('createCheckout maps every catalogue pack to its exact price and accepts index, coins or entry', async () => {
  const fetchImpl = fakeFetch();
  for (const [index, pack] of packs.entries()) {
    const result = await createCheckout(`order-${index}`, index, 'https://pico.example', { env: ENV, fetchImpl });
    assert.equal(result.id, SESSION_ID);
    const body = new URLSearchParams(fetchImpl.calls.at(-1).init.body);
    assert.equal(body.get('line_items[0][price_data][unit_amount]'), String(pack.cents));
    assert.equal(body.get('line_items[0][price_data][product_data][name]'), `${pack.coins} KyCoins`);
  }
  const callsBefore = fetchImpl.calls.length;
  await createCheckout('order-coins', packs[1].coins, 'https://pico.example', { env: ENV, fetchImpl });
  await createCheckout('order-entry', packs[1], 'https://pico.example', { env: ENV, fetchImpl });
  assert.equal(fetchImpl.calls.length, callsBefore + 2);
  for (const call of fetchImpl.calls.slice(-2)) {
    const body = new URLSearchParams(call.init.body);
    assert.equal(body.get('line_items[0][price_data][unit_amount]'), '999');
    assert.equal(body.get('line_items[0][price_data][product_data][name]'), '1200 KyCoins');
  }
});

test('createCheckout appends exactly the checkout result query to the given origin path', async () => {
  const fetchImpl = fakeFetch();
  await createCheckout('order-origin', 0, 'https://pico.example/play?old=1#fragment', { env: ENV, fetchImpl });
  const body = new URLSearchParams(fetchImpl.calls[0].init.body);
  assert.equal(body.get('success_url'), 'https://pico.example/play?checkout=success');
  assert.equal(body.get('cancel_url'), 'https://pico.example/play?checkout=cancel');
});

test('createCheckout reuses a stable idempotency key per order and differs across orders', async () => {
  const fetchImpl = fakeFetch();
  await createCheckout('same-order', 0, 'https://pico.example', { env: ENV, fetchImpl });
  await createCheckout('same-order', 0, 'https://pico.example', { env: ENV, fetchImpl });
  await createCheckout('other-order', 0, 'https://pico.example', { env: ENV, fetchImpl });
  const keys = fetchImpl.calls.map((call) => call.init.headers['Idempotency-Key']);
  assert.equal(keys[0], keys[1]);
  assert.notEqual(keys[0], keys[2]);
  assert.match(keys[0], /^pico-checkout-[0-9a-f]{64}$/);
});

test('createCheckout rejects demo, disabled and live configurations before touching fetch', async () => {
  let called = 0;
  const fetchImpl = async () => {
    called += 1;
    throw new Error('network must not be called');
  };
  for (const env of [{}, { STRIPE_SECRET_KEY: 'sk_test_only' }, { STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_WEBHOOK_SECRET: 'whsec_y' }]) {
    await assert.rejects(
      createCheckout('order-42', 0, 'https://pico.example', { env, fetchImpl }),
      hasCode('STRIPE_MODE'),
    );
  }
  assert.equal(called, 0);
});

test('createCheckout validates order, pack and origin before touching fetch', async () => {
  const fetchImpl = fakeFetch();
  await assert.rejects(createCheckout('', 0, 'https://pico.example', { env: ENV, fetchImpl }), hasCode('INVALID_ORDER'));
  await assert.rejects(createCheckout(' padded ', 0, 'https://pico.example', { env: ENV, fetchImpl }), hasCode('INVALID_ORDER'));
  await assert.rejects(createCheckout('order-x', 9, 'https://pico.example', { env: ENV, fetchImpl }), hasCode('INVALID_PACK'));
  await assert.rejects(createCheckout('order-x', { coins: 500, cents: 1 }, 'https://pico.example', { env: ENV, fetchImpl }), hasCode('INVALID_PACK'));
  for (const origin of ['', 'not a url', 'javascript:alert(1)', 'ftp://pico.example', 'https://user:pass@pico.example']) {
    await assert.rejects(createCheckout('order-x', 0, origin, { env: ENV, fetchImpl }), hasCode('INVALID_ORIGIN'));
  }
  assert.equal(fetchImpl.calls.length, 0);
});

test('createCheckout surfaces Stripe and network errors without leaking the secret key', async () => {
  await assert.rejects(
    createCheckout('order-err', 0, 'https://pico.example', {
      env: ENV,
      fetchImpl: async () => fakeResponse({ error: { message: 'Invalid API Key' } }, { ok: false, status: 401 }),
    }),
    (error) => error.code === 'CHECKOUT_FAILED' && /HTTP 401/.test(error.message) && !error.message.includes(ENV.STRIPE_SECRET_KEY),
  );
  await assert.rejects(
    createCheckout('order-offline', 0, 'https://pico.example', {
      env: ENV,
      fetchImpl: async () => { throw new Error('offline mock'); },
    }),
    (error) => error.code === 'CHECKOUT_FAILED' && !error.message.includes(ENV.STRIPE_SECRET_KEY),
  );
});

test('createCheckout rejects non-test or malformed sessions returned by the endpoint', async () => {
  const invalidPayloads = [
    { id: 'cs_live_mock', url: 'https://checkout.stripe.com/c/pay/cs_live_mock', livemode: false },
    { id: SESSION_ID, url: 'https://checkout.stripe.com/c/pay/cs_live_mock', livemode: false },
    { id: SESSION_ID, url: SESSION_URL, livemode: true },
    { id: SESSION_ID, url: `https://evil.example/c/pay/${SESSION_ID}`, livemode: false },
    { id: SESSION_ID, url: `http://checkout.stripe.com/c/pay/${SESSION_ID}`, livemode: false },
    { id: SESSION_ID, url: 'https://checkout.stripe.com/c/pay/other', livemode: false },
    { id: SESSION_ID, url: 'not a url', livemode: false },
    { id: SESSION_ID, livemode: false },
  ];
  for (const payload of invalidPayloads) {
    await assert.rejects(
      createCheckout('order-bad-response', 0, 'https://pico.example', { env: ENV, fetchImpl: fakeFetch(payload) }),
      hasCode('INVALID_RESPONSE'),
    );
  }
});

test('verifyEvent accepts a paid EUR test checkout completion and returns only the fulfilment data', () => {
  const { raw, header } = signPayload(makeEvent());
  assert.deepEqual(verifyEvent(raw, header, { env: ENV, now: NOW_MS }), {
    orderId: 'order-42',
    sessionId: SESSION_ID,
    cents: 999,
  });
});

test('verifyEvent ignores unrelated event types and non-qualifying completed sessions', () => {
  const cases = [
    makeEvent({}, { type: 'payment_intent.succeeded' }),
    makeEvent({ payment_status: 'unpaid' }),
    makeEvent({ payment_status: undefined }),
    makeEvent({ currency: 'usd' }),
    makeEvent({ currency: undefined }),
    makeEvent({ mode: 'subscription' }),
  ];
  for (const event of cases) {
    const { raw, header } = signPayload(event);
    assert.equal(verifyEvent(raw, header, { env: ENV, now: NOW_MS }), null);
  }
});

test('verifyEvent still rejects an invalid signature on an unrelated event', () => {
  const { raw } = signPayload(makeEvent({}, { type: 'payment_intent.succeeded' }));
  const { header } = signPayload(makeEvent(), { secret: 'whsec_wrong_secret' });
  assert.throws(() => verifyEvent(raw, header, { env: ENV, now: NOW_MS }), hasCode('INVALID_SIGNATURE'));
});

test('verifyEvent rejects tampered bodies, wrong secrets and malformed signatures', () => {
  const { raw, header, digest } = signPayload(makeEvent());
  const tampered = Buffer.from(raw.toString('utf8').replace('order-42', 'order-99'));
  assert.throws(() => verifyEvent(tampered, header, { env: ENV, now: NOW_MS }), hasCode('INVALID_SIGNATURE'));

  const wrongSecret = signPayload(makeEvent(), { secret: 'whsec_wrong_secret' });
  assert.throws(() => verifyEvent(wrongSecret.raw, wrongSecret.header, { env: ENV, now: NOW_MS }), hasCode('INVALID_SIGNATURE'));

  const badHeaders = [
    '',
    'nonsense',
    `v1=${digest}`,
    `t=${NOW_SECONDS}`,
    `t=${NOW_SECONDS},v1=`,
    `t=${NOW_SECONDS},v1=zzzz`,
    `t=${NOW_SECONDS},v1=${'0'.repeat(64)}`,
    `t=${NOW_SECONDS},v1=${'a'.repeat(62)}`,
    `t=${NOW_SECONDS},v1=${'a'.repeat(66)}`,
    `t=${NOW_SECONDS},v1=${digest},t=${NOW_SECONDS}`,
    `t=${NOW_SECONDS+1},v1=${digest}`,
    `t=abc,v1=${digest}`,
  ];
  for (const bad of badHeaders) {
    assert.throws(() => verifyEvent(raw, bad, { env: ENV, now: NOW_MS }), hasCode('INVALID_SIGNATURE'));
  }
});

test('verifyEvent accepts any valid v1 during secret rotation and ignores v0', () => {
  const { raw, header, digest } = signPayload(makeEvent());
  const rotated = `t=${NOW_SECONDS},v0=${'0'.repeat(64)},v1=${'f'.repeat(64)},v1=${digest}`;
  assert.equal(header.includes(digest), true);
  assert.deepEqual(verifyEvent(raw, rotated, { env: ENV, now: NOW_MS }), {
    orderId: 'order-42',
    sessionId: SESSION_ID,
    cents: 999,
  });
});

test('verifyEvent enforces the default 300 second timestamp tolerance in both directions', () => {
  for (const delta of [-300, 0, 300]) {
    const { raw, header } = signPayload(makeEvent(), { timestamp: NOW_SECONDS + delta });
    assert.ok(verifyEvent(raw, header, { env: ENV, now: NOW_MS }));
  }
  for (const delta of [-301, 301]) {
    const { raw, header } = signPayload(makeEvent(), { timestamp: NOW_SECONDS + delta });
    assert.throws(() => verifyEvent(raw, header, { env: ENV, now: NOW_MS }), hasCode('INVALID_SIGNATURE'));
  }
  const { raw, header } = signPayload(makeEvent());
  assert.throws(() => verifyEvent(raw, header, { env: ENV, now: NOW_MS + 1, tolerance: 0 }), hasCode('INVALID_SIGNATURE'));
  assert.ok(verifyEvent(raw, header, { env: ENV, now: () => NOW_MS, tolerance: 0 }));
});

test('verifyEvent accepts raw bytes as Buffer-like input', () => {
  const { raw, header } = signPayload(makeEvent());
  const bytes = new Uint8Array(raw);
  assert.deepEqual(verifyEvent(bytes, header, { env: ENV, now: NOW_MS }), {
    orderId: 'order-42',
    sessionId: SESSION_ID,
    cents: 999,
  });
});

test('verifyEvent requires test configuration and refuses live or malformed signed events', () => {
  const { raw, header } = signPayload(makeEvent());
  for (const env of [{}, { STRIPE_SECRET_KEY: 'sk_test_only' }, { STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_WEBHOOK_SECRET: ENV.STRIPE_WEBHOOK_SECRET }]) {
    assert.throws(() => verifyEvent(raw, header, { env, now: NOW_MS }), hasCode('STRIPE_MODE'));
  }

  const notJson = signPayload('{not json');
  assert.throws(() => verifyEvent(notJson.raw, notJson.header, { env: ENV, now: NOW_MS }), hasCode('INVALID_EVENT'));

  const invalidEvents = [
    makeEvent({}, { livemode: true }),
    makeEvent({ livemode: true }),
    makeEvent({ id: 'cs_live_mock' }),
    makeEvent({ object: 'payment_intent' }),
    makeEvent({ client_reference_id: undefined }),
    makeEvent({ client_reference_id: '' }),
    makeEvent({ amount_total: 0 }),
    makeEvent({ amount_total: -499 }),
    makeEvent({ amount_total: 499.5 }),
    makeEvent({ amount_total: undefined }),
    { type: 'checkout.session.completed', data: {} },
  ];
  for (const event of invalidEvents) {
    const signed = signPayload(event);
    assert.throws(() => verifyEvent(signed.raw, signed.header, { env: ENV, now: NOW_MS }), hasCode('INVALID_EVENT'));
  }
});
