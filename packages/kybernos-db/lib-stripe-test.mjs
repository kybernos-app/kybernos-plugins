// A Stripe that lives in memory, for the tests of the card readers (pay/cards.mjs) and for trying the till without a network. It keeps what the real one keeps: idempotency keys, one payment at a time on
// a reader, a payment that stays open after a refusal, a refund never larger than the payment.
//
//   const s = fakeStripe()        s.fetch is given to makeCards({ fetch })
//   s.card = 'visa' | 'declined' | 'funds' | null      what the customer presents, at the next look; null: nothing yet
//   s.cut = 'before' | 'after'    the next request is lost before it arrives, or its answer is lost after the work is done
export function fakeStripe ({ readers = [{ id: 'tmr_counter1', label: 'Comptoir', device_type: 'simulated_wisepos_e', status: 'online', serial_number: 'WSC-1' }], locations = [{ id: 'tml_1' }] } = {}) {
  const s = { readers, locations, intents: {}, refunds: [], calls: [], once: {}, card: null, cut: null }
  const err = (status, error) => ({ status, body: { error } })
  const show = (i) => ({ ...i, latest_charge: i.status === 'succeeded' ? { payment_method_details: { card_present: { brand: 'visa', last4: '4242' } } } : null })
  const present = () => {
    for (const r of s.readers) {
      const i = s.intents[r.action?.process_payment_intent.payment_intent]
      if (s.card === null || r.action?.status !== 'in_progress') continue
      if (s.card === 'visa') { i.status = 'succeeded'; r.action.status = 'succeeded' } else { r.action.status = 'failed'; r.action.failure_code = 'card_declined'; i.last_payment_error = { code: 'card_declined', decline_code: s.card === 'funds' ? 'insufficient_funds' : 'generic_decline' } }
      s.card = null
    }
  }
  const work = (method, path, f) => {
    const [, , a, b, c, d] = path.split('/')
    if (path === '/v1/account') return { body: { country: 'FR', settings: { dashboard: { display_name: 'Atelier' } } } }
    if (path === '/v1/terminal/locations') { if (method === 'POST') { const l = { id: 'tml_' + (s.locations.length + 1), city: f.get('address[city]') }; s.locations.push(l); return { body: l } } return { body: { data: s.locations.slice(0, 1) } } }
    if (path === '/v1/terminal/readers' && method === 'GET') return { body: { data: s.readers } }
    if (path === '/v1/terminal/readers') { if (f.get('registration_code') !== 'simulated-wpe') return err(400, { message: 'No such registration code' }); const r = { id: 'tmr_new' + s.readers.length, label: f.get('label'), device_type: 'simulated_wisepos_e', status: 'online', serial_number: 'WSC-2' }; s.readers.push(r); return { body: r } }
    if (a === 'terminal' && b === 'readers') {
      const r = s.readers.find((x) => x.id === c)
      if (r === undefined) return err(404, { message: 'No such reader' })
      if (method === 'DELETE') { s.readers = s.readers.filter((x) => x !== r); return { body: { deleted: true } } }
      if (d === undefined) return { body: r }
      if (d === 'cancel_action') { r.action = null; return { body: r } }
      if (r.status !== 'online') return err(400, { code: 'terminal_reader_offline', message: 'Reader is offline' })
      if (r.action?.status === 'in_progress') return err(400, { code: 'terminal_reader_busy', message: 'Reader is busy' })
      r.action = { type: 'process_payment_intent', status: 'in_progress', process_payment_intent: { payment_intent: f.get('payment_intent') } }
      return { body: r }
    }
    if (path.startsWith('/v1/test_helpers/')) { s.card = 'visa'; return { body: {} } }
    if (path === '/v1/payment_intents') { const i = { id: 'pi_' + (Object.keys(s.intents).length + 1) + 'abcd', amount: +f.get('amount'), currency: f.get('currency'), status: 'requires_payment_method' }; s.intents[i.id] = i; return { body: i } }
    if (a === 'payment_intents') { const i = s.intents[b]; if (i === undefined) return err(404, { message: 'No such payment' }); if (c === 'cancel') { if (i.status === 'succeeded') return err(400, { code: 'payment_intent_unexpected_state', message: 'It succeeded' }); i.status = 'canceled' } return { body: show(i) } }
    if (path === '/v1/refunds' && method === 'GET') return { body: { data: s.refunds.filter((x) => x.payment_intent === f.get('payment_intent')) } }
    if (path === '/v1/refunds') {
      const i = s.intents[f.get('payment_intent')]
      const left = (i?.amount ?? 0) - s.refunds.filter((x) => x.payment_intent === i?.id).reduce((n, x) => n + x.amount, 0)
      const amount = f.has('amount') ? +f.get('amount') : left
      if (i?.status !== 'succeeded' || amount > left) return err(400, { message: 'Refund amount is greater than the payment' })
      const r = { id: 're_' + s.refunds.length, payment_intent: i.id, amount, status: 'succeeded', metadata: { kybernos: f.get('metadata[kybernos]') } }
      s.refunds.push(r)
      return { body: r }
    }
    return err(404, { message: 'Unrecognized request' })
  }
  s.fetch = async (url, { method, headers, body }) => {
    const u = new URL(url)
    const form = method === 'GET' ? u.searchParams : new URLSearchParams(body)
    s.calls.push({ method, path: u.pathname, form, headers })
    if (s.cut === 'before') { s.cut = null; throw new TypeError('fetch failed') }
    if (!/^Bearer (sk|rk)_test_good/.test(headers.authorization)) return Response.json({ error: { message: 'Invalid API Key' } }, { status: 401 })
    present()
    const key = headers['idempotency-key']
    const r = key !== undefined && s.once[key] !== undefined ? s.once[key] : work(method, u.pathname, form)
    if (key !== undefined) s.once[key] = r
    if (s.cut === 'after') { s.cut = null; throw new TypeError('terminated') }
    return Response.json(r.body, { status: r.status ?? 200 })
  }
  return s
}
