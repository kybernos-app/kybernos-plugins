import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { URL, URLSearchParams } from 'node:url';

/**
 * Pico coin packs. Amounts are in euro cents; the catalogue is the only
 * source of truth for what createCheckout will sell.
 */
export const packs = Object.freeze(
  [
    { coins: 500, cents: 499 },
    { coins: 1200, cents: 999 },
    { coins: 2700, cents: 1999 },
    { coins: 7500, cents: 4999 },
  ].map(Object.freeze),
);

export class StripeError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.name = 'StripeError';
    this.code = code;
  }
}

const SK_PREFIX = 'sk_test_';
const WH_PREFIX = 'whsec_';
const CHECKOUT_ENDPOINT = 'https://api.stripe.com/v1/checkout/sessions';
const CHECKOUT_HOST = 'checkout.stripe.com';
const TEST_SESSION_ID = /^cs_test_[A-Za-z0-9_-]+$/;
const TEST_SESSION_PATH = /^\/c\/pay\/cs_test_[A-Za-z0-9_-]+/;
const SIGNATURE_HEX = /^[0-9a-fA-F]{64}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/**
 * 'demo' when neither Stripe variable is present; 'test' only when both are
 * present with their test prefixes and a non-empty value; 'disabled' otherwise.
 */
export function stripeMode(env = process.env) {
  const secret = env?.STRIPE_SECRET_KEY;
  const webhook = env?.STRIPE_WEBHOOK_SECRET;
  if (!secret && !webhook) return 'demo';
  if (
    typeof secret === 'string' &&
    secret.startsWith(SK_PREFIX) &&
    secret.length > SK_PREFIX.length &&
    typeof webhook === 'string' &&
    webhook.startsWith(WH_PREFIX) &&
    !webhook.startsWith('whsec_live_') && !/\s/.test(secret+webhook) &&
    webhook.length > WH_PREFIX.length
  ) {
    return 'test';
  }
  return 'disabled';
}

function isOrderId(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 200 &&
    value.trim() === value &&
    !CONTROL_CHARS.test(value)
  );
}

function requireOrderId(orderId, code) {
  if (!isOrderId(orderId)) {
    throw new StripeError(code, 'orderId must be a non-empty trimmed string of at most 200 characters');
  }
  return orderId;
}

function resolvePack(pack) {
  let found;
  if (Number.isInteger(pack)) {
    found = pack >= 0 && pack < packs.length ? packs[pack] : packs.find((entry) => entry.coins === pack);
  } else if (typeof pack === 'number' && Number.isFinite(pack)) {
    found = packs.find((entry) => entry.coins === pack);
  } else if (pack && typeof pack === 'object') {
    found = packs.find((entry) => entry.coins === pack.coins && entry.cents === pack.cents);
  }
  if (!found) {
    throw new StripeError('INVALID_PACK', 'pack must be a catalogue index, coin amount, or {coins,cents} entry');
  }
  return found;
}

function redirectUrl(origin, status) {
  if (typeof origin !== 'string' || origin.length === 0) {
    throw new StripeError('INVALID_ORIGIN', 'origin must be an absolute http(s) URL');
  }
  let base;
  try {
    base = new URL(origin);
  } catch {
    throw new StripeError('INVALID_ORIGIN', 'origin must be an absolute http(s) URL');
  }
  if ((base.protocol !== 'http:' && base.protocol !== 'https:') || base.username || base.password) {
    throw new StripeError('INVALID_ORIGIN', 'origin must be an absolute http(s) URL without credentials');
  }
  base.search = '';
  base.hash = '';
  base.searchParams.set('checkout', status);
  return base.toString();
}

function idempotencyKey(orderId) {
  return `pico-checkout-${createHash('sha256').update(orderId, 'utf8').digest('hex')}`;
}

/**
 * Creates a one-time card Checkout Session in Stripe test mode.
 *
 * @param {string} orderId - non-empty trimmed id, <=200 chars, stored as client_reference_id.
 * @param {number|{coins:number,cents:number}} pack - pack index (0..3), coin amount, or catalogue entry.
 * @param {string} origin - absolute http(s) URL; ?checkout=success / ?checkout=cancel is appended.
 * @param {{fetchImpl?: Function, env?: object}} [options] - dependency injection, mainly for tests.
 * @returns {Promise<{id:string,url:string}>}
 *
 * The request is POST https://api.stripe.com/v1/checkout/sessions with
 * Idempotency-Key = pico-checkout-<sha256(orderId)>. Only a test session
 * (cs_test_ id and checkout.stripe.com /c/pay/cs_test_... URL) is returned.
 */
export async function createCheckout(orderId, pack, origin, options = {}) {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (stripeMode(env) !== 'test') {
    throw new StripeError('STRIPE_MODE', 'Stripe test mode requires STRIPE_SECRET_KEY=sk_test_... and STRIPE_WEBHOOK_SECRET=whsec_...');
  }
  if (typeof fetchImpl !== 'function') {
    throw new StripeError('CHECKOUT_FAILED', 'fetch is not available');
  }

  requireOrderId(orderId, 'INVALID_ORDER');
  const selected = resolvePack(pack);
  const successUrl = redirectUrl(origin, 'success');
  const cancelUrl = redirectUrl(origin, 'cancel');
  const secret = env.STRIPE_SECRET_KEY;

  const body = new URLSearchParams();
  body.set('mode', 'payment');
  body.set('success_url', successUrl);
  body.set('cancel_url', cancelUrl);
  body.set('client_reference_id', orderId);
  body.append('payment_method_types[0]', 'card');
  body.set('line_items[0][quantity]', '1');
  body.set('line_items[0][price_data][currency]', 'eur');
  body.set('line_items[0][price_data][unit_amount]', String(selected.cents));
  body.set('line_items[0][price_data][product_data][name]', `${selected.coins} KyCoins`);

  let response;
  try {
    response = await fetchImpl(CHECKOUT_ENDPOINT, {
      signal: AbortSignal.timeout(12000), redirect: 'error',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secret}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': idempotencyKey(orderId),
        Accept: 'application/json',
      },
      body: body.toString(),
    });
  } catch (cause) {
    throw new StripeError('CHECKOUT_FAILED', 'Stripe Checkout request failed', { cause });
  }

  if (!response || typeof response.json !== 'function') {
    throw new StripeError('CHECKOUT_FAILED', 'Stripe Checkout returned no response');
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const detail = typeof payload?.error?.message === 'string'
      ? payload.error.message.replace(CONTROL_CHARS, ' ').slice(0, 200)
      : '';
    const status = Number.isInteger(response.status) ? ` (HTTP ${response.status})` : '';
    throw new StripeError('CHECKOUT_FAILED', `Stripe Checkout failed${status}${detail ? `: ${detail}` : ''}`);
  }

  const id = payload?.id;
  const rawUrl = payload?.url;
  if (typeof id !== 'string' || !TEST_SESSION_ID.test(id) || payload?.livemode === true) {
    throw new StripeError('INVALID_RESPONSE', 'Stripe Checkout did not return a test-mode session');
  }
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new StripeError('INVALID_RESPONSE', 'Stripe Checkout returned an invalid URL');
  }
  if (
    url.protocol !== 'https:' ||
    url.hostname !== CHECKOUT_HOST ||
    !TEST_SESSION_PATH.test(url.pathname) ||
    url.port || url.username || url.password || url.pathname !== `/c/pay/${id}`
  ) {
    throw new StripeError('INVALID_RESPONSE', 'Stripe Checkout URL is not a test Checkout URL');
  }
  return { id, url: url.href };
}

function invalidSignature() {
  return new StripeError('INVALID_SIGNATURE', 'Invalid Stripe signature');
}

function invalidEvent(message = 'Invalid Stripe event payload', cause) {
  return new StripeError('INVALID_EVENT', message, cause ? { cause } : undefined);
}

function toRawBuffer(rawBuffer) {
  if (Buffer.isBuffer(rawBuffer)) return rawBuffer;
  if (typeof rawBuffer === 'string') return Buffer.from(rawBuffer, 'utf8');
  if (rawBuffer instanceof Uint8Array) return Buffer.from(rawBuffer.buffer, rawBuffer.byteOffset, rawBuffer.byteLength);
  if (rawBuffer instanceof ArrayBuffer) return Buffer.from(rawBuffer);
  throw new TypeError('rawBuffer must be a Buffer, Uint8Array, ArrayBuffer or string');
}

function parseSignatureHeader(signature) {
  if (typeof signature !== 'string' || signature.length === 0) throw invalidSignature();
  let timestamp = null;
  const signatures = [];
  for (const part of signature.split(',')) {
    const item = part.trim();
    if (item.length === 0) continue;
    const separator = item.indexOf('=');
    if (separator <= 0) throw invalidSignature();
    const key = item.slice(0, separator).trim();
    const value = item.slice(separator + 1).trim();
    if (key === 't') {
      if (timestamp !== null) throw invalidSignature();
      timestamp = value;
    } else if (key === 'v1') {
      signatures.push(value);
    }
  }
  if (timestamp === null || !/^[0-9]{1,16}$/.test(timestamp) || signatures.length === 0) {
    throw invalidSignature();
  }
  const seconds = Number(timestamp);
  if (!Number.isSafeInteger(seconds)) throw invalidSignature();
  return { timestamp: seconds, signatures };
}

/**
 * Verifies a raw Stripe webhook payload and returns the paid test Checkout only.
 *
 * @param {Buffer|Uint8Array|ArrayBuffer|string} rawBuffer - exact raw request body.
 * @param {string} signature - Stripe-Signature header (t=..., v1=...).
 * @param {{env?: object, now?: number|(() => number), tolerance?: number}} [options]
 * @returns {{orderId:string, sessionId:string, cents:number}|null} null for unrelated,
 *   unpaid, non-EUR, subscription or otherwise non-qualifying events.
 * @throws {StripeError} STRIPE_MODE if not test-configured; INVALID_SIGNATURE for bad HMAC,
 *   malformed header or timestamp outside tolerance (default 300 s); INVALID_EVENT for a
 *   signed but malformed/live checkout completion.
 */
export function verifyEvent(rawBuffer, signature, options = {}) {
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now;
  const tolerance = options.tolerance ?? 300;
  if (stripeMode(env) !== 'test') {
    throw new StripeError('STRIPE_MODE', 'Stripe test mode requires STRIPE_SECRET_KEY=sk_test_... and STRIPE_WEBHOOK_SECRET=whsec_...');
  }
  if (typeof tolerance !== 'number' || !Number.isFinite(tolerance) || tolerance < 0) {
    throw new TypeError('tolerance must be a non-negative finite number of seconds');
  }
  const nowMs = typeof now === 'function' ? now() : now;
  if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) {
    throw new TypeError('now must provide a finite millisecond timestamp');
  }

  const secret = env.STRIPE_WEBHOOK_SECRET;
  const raw = toRawBuffer(rawBuffer);
  const { timestamp, signatures } = parseSignatureHeader(signature);
  if (Math.abs(nowMs - timestamp * 1000) > tolerance * 1000) throw invalidSignature();

  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(raw).digest();
  let matched = false;
  for (const candidateHex of signatures) {
    if (!SIGNATURE_HEX.test(candidateHex)) continue;
    const candidate = Buffer.from(candidateHex, 'hex');
    if (candidate.length === expected.length && timingSafeEqual(expected, candidate)) matched = true;
  }
  if (!matched) throw invalidSignature();

  let event;
  try {
    event = JSON.parse(raw.toString('utf8'));
  } catch (cause) {
    throw invalidEvent('Stripe webhook body is not valid JSON', cause);
  }
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    throw invalidEvent('Stripe webhook body must be a JSON object');
  }
  if (event.type !== 'checkout.session.completed') return null;

  const session = event.data?.object;
  if (!session || typeof session !== 'object' || Array.isArray(session) || session.object !== 'checkout.session') {
    throw invalidEvent('Stripe event does not contain a checkout session');
  }
  if (event.livemode === true || session.livemode === true) {
    throw invalidEvent('Live-mode Stripe events are not accepted');
  }
  if (session.mode !== undefined && session.mode !== 'payment') return null;
  if (session.payment_status !== 'paid') return null;
  if (typeof session.currency !== 'string' || session.currency.toLowerCase() !== 'eur') return null;
  if (typeof session.id !== 'string' || !TEST_SESSION_ID.test(session.id)) {
    throw invalidEvent('Stripe checkout session is not a test session');
  }
  const orderId = session.client_reference_id;
  if (!isOrderId(orderId)) throw invalidEvent('Stripe checkout session has no valid order reference');
  const cents = session.amount_total;
  if (typeof cents !== 'number' || !Number.isSafeInteger(cents) || cents <= 0) {
    throw invalidEvent('Stripe checkout session has no valid paid amount');
  }
  return { orderId, sessionId: session.id, cents };
}
