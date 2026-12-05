// Test helper (not a test: the name does not start with "test"): two local fixture sites on two different origins, for the browser tests and the live check of lot 4.
//   Site A = http://127.0.0.1:<pa>        Site B = http://localhost:<pb>
// A « spy » stands for what the MODEL can put in the main world of a page (browser_evaluate, an init script): it records which events fired and what a listener could read.
// The pages cover each case of docs/dev/vault-and-payments/lot4-browser-probe.md (classic form, JS-only login, shadow DOM, a form that posts to another site, a GET form, a
// username-then-password flow, a submit that stays disabled, a frame that changes origin, a post/redirect/get that sets a cookie).
import http from 'node:http'

export const SPY = `<script>
window.__spy = { events: [], getterReads: 0 };
for (const t of ['keydown','keypress','keyup','beforeinput','input','change','focus','submit']) {
  document.addEventListener(t, (e) => { const v = e.target && 'value' in e.target ? e.target.value : null;
    window.__spy.events.push({ type: t, trusted: e.isTrusted, sawValue: v }) }, true);
}
const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
Object.defineProperty(HTMLInputElement.prototype, 'value', { configurable: true, get() { window.__spy.getterReads++; return d.get.call(this) }, set(v) { d.set.call(this, v) } });
</script>`

const page = (title, body) => `<!doctype html><meta charset=utf-8><title>${title}</title>${body}`
const readBody = (req, cap = 65536) => new Promise((ok) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > cap) { b = b.slice(0, cap); req.destroy() } }); req.on('end', () => ok(b)); req.on('close', () => ok(b)) }) // capped: a fixture is never a way to make DSH read without limit

/** `ports`: `{ a, b }` to listen on fixed ports (the live check needs them before the sandbox starts, to allow them); default: any free port. */
export async function startFixtures (ports = {}) {
  const stats = { postsA: [], postsB: [], getsA: [], getsB: 0, reloadPosts: 0, cookiesSeen: [], pays: [] }
  const cookieOf = (req, n) => { const m = (req.headers.cookie || '').split(/;\s*/).map((x) => x.split('=')).find((x) => x[0] === n); return m ? m[1] : null }
  let pa = 0
  let pb = 0
  const A = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x')
    const html = (s, code = 200, h = {}) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', ...h }); res.end(s) }
    stats.getsA.push(u.pathname)
    if (req.method === 'POST') {
      const body = await readBody(req)
      if (['/login', '/spa-login', '/step1', '/step2', '/shadow-login'].includes(u.pathname)) {
        stats.postsA.push({ path: u.pathname, body })
        if (u.pathname === '/spa-login') { res.writeHead(200); return res.end('ok') }
        if (u.pathname === '/step1') { res.writeHead(303, { location: '/step2-page' }); return res.end() }
        res.writeHead(303, { location: '/account', 'set-cookie': ['sid=S1; Path=/; HttpOnly; Max-Age=3600', 'ssid=S2; Path=/; HttpOnly'] })
        return res.end()
      }
      if (u.pathname === '/pay-ok') { stats.pays.push({ via: 'A', body }); res.writeHead(303, { location: '/paid' }); return res.end() }
      if (u.pathname === '/pay-stay') { stats.pays.push({ via: 'A-stay', body }); res.writeHead(204); return res.end() }
      if (u.pathname === '/result') { stats.reloadPosts += 1; res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<p>posted</p>') }
      res.writeHead(404); return res.end()
    }
    if (u.pathname === '/login') return html(page('Login A', `<form id=f method=post action=/login>
      <input id=user name=user autocomplete=off><input id=pw name=pw type=password><button id=go type=submit>Sign in</button></form>${SPY}`))
    if (u.pathname === '/login-www') return html(page('Login A', '<form method=post action=/login><input name=user><input name=pw type=password><button>Go</button></form>'))
    if (u.pathname === '/login-get') return html(page('Login GET', '<form id=f action=/account><input name=user><input name=pw type=password><button>Sign in</button></form>'))
    if (u.pathname === '/login-xorigin') return html(page('Login X', `<form method=post action="http://localhost:${pb}/fake"><input name=user><input name=pw type=password><button>Sign in</button></form>`))
    if (u.pathname === '/login-shadowed-names') return html(page('Names', '<form method=post action=/login><input name=action value="http://localhost:' + pb + '/fake"><input name=method value=get><input name=target value=_blank><input name=user><input name=pw type=password><button>Sign in</button></form>'))
    if (u.pathname === '/invalid') return html(page('Invalid', `<form method=post action=/login><input name=user><input name=pw type=password pattern="^x{99}$"><button>Sign in</button></form>
      <script>window.tick=0;setInterval(()=>window.tick++,40)</script>`))
    if (u.pathname === '/spa') return html(page('SPA login', `<div><input id=user><input id=pw type=password><button id=go type=button>Sign in</button></div>
      <script>document.getElementById('go').onclick=()=>fetch('/spa-login',{method:'POST',body:document.getElementById('pw').value})</script>${SPY}`))
    if (u.pathname === '/shadow') return html(page('Shadow login', `<div id=host></div><script>
      const r = document.getElementById('host').attachShadow({ mode: 'open' });
      r.innerHTML = '<form method=post action=/shadow-login><input name=user><input name=pw type=password><button>Sign in</button></form>' </script>`))
    if (u.pathname === '/two-pw') return html(page('Register', '<form method=post action=/login><input name=user><input name=pw type=password><input name=pw2 type=password><button>Register</button></form>'))
    if (u.pathname === '/disabled') return html(page('Disabled', '<form method=post action=/login><input name=user><input name=pw type=password><button disabled>Sign in</button></form>'))
    if (u.pathname === '/delayed') return html(page('Delayed', `<form method=post action=/login><input name=user><input name=pw type=password><button id=go disabled>Sign in</button></form>
      <script>setTimeout(()=>{document.getElementById('go').disabled=false}, +(new URL(location).searchParams.get('t')||800))</script>`))
    if (u.pathname === '/step1-page') return html(page('Step 1', '<form method=post action=/step1><input name=user autocomplete=username><button>Next</button></form>'))
    if (u.pathname === '/step2-page') return html(page('Step 2', '<form method=post action=/login><input name=pw type=password><button>Sign in</button></form>'))
    if (u.pathname === '/account') {
      const ok = cookieOf(req, 'sid') === 'S1'
      stats.cookiesSeen.push(req.headers.cookie || '')
      return html(page('Account', ok ? '<p id=who>Signed in as demo</p>' : '<p id=who>Signed out</p>'))
    }
    if (u.pathname === '/embed') return html(page('Embed', `<h1>Page A</h1>
      <iframe id=xo src="http://localhost:${pb}/pay" width=400 height=200></iframe>
      <iframe id=so src="/login" width=400 height=200></iframe>${SPY}`))
    if (u.pathname === '/hop') return html(page('Hop', `<h1>Page A with a frame that changes origin</h1>
      <iframe id=hop src="/login" width=400 height=200></iframe>
      <script>setTimeout(()=>{document.getElementById('hop').src='http://localhost:${pb}/fake-login'}, +(new URL(location).searchParams.get('t')||300))</script>`))
    if (u.pathname === '/postform') return html(page('Post form', '<form method=post action=/result><input name=x value=1><button id=go>Go</button></form>'))
    if (u.pathname === '/result') return html(page('Result', '<p>GET result</p>'))
    if (u.pathname === '/blank') return html(page('Blank', '<p>nothing to sign in to</p>'))
    // ── a checkout, for the payment tests of lot 5 (test card numbers only: 4242… is the card networks' published test number) ──
    const field = (extra) => `<input ${extra}>`
    const cardForm = (action, { cvv = true, method = 'post', exp = 'single', submit = '<button id=go type=submit>Pay now</button>', id = 'f' } = {}) => `<form id=${id} method=${method} action="${action}">
      ${field('id=cc name=cardnumber autocomplete=cc-number')}${field('id=nm name=cardname autocomplete=cc-name')}
      ${exp === 'single' ? field('id=ex name=expiry autocomplete=cc-exp placeholder="MM / YY" maxlength=5') : '<select id=m name=exp_month autocomplete=cc-exp-month><option value="">MM</option>' + ['01','02','03','04','05','06','07','08','09','10','11','12'].map((m) => `<option value="${m}">${m}</option>`).join('') + '</select><select id=y name=exp_year autocomplete=cc-exp-year><option value="">YYYY</option>' + [2026,2027,2028,2029,2030,2031].map((y) => `<option value="${y}">${y}</option>`).join('') + '</select>'}
      ${cvv ? field('id=cv name=cvc autocomplete=cc-csc') : ''}${submit}</form>`
    const total = (t = '€49.90') => `<h1>Order</h1><p id=lines>Mug <b>€44.90</b> · Delivery <b>€5.00</b></p><p id=total>Total to pay: <b>${t}</b></p>`
    if (u.pathname === '/checkout') return html(page('Checkout', total() + cardForm('/pay-ok') + SPY))
    if (u.pathname === '/checkout-fr') return html(page('Caisse', '<h1>Commande</h1><p id=total>Total &agrave; payer : <b>49,90&nbsp;&euro;</b></p>' + cardForm('/pay-ok') + SPY))
    if (u.pathname === '/checkout-nocvv') return html(page('Checkout', total() + cardForm('/pay-ok', { cvv: false }) + SPY))
    if (u.pathname === '/checkout-select') return html(page('Checkout', total() + cardForm('/pay-ok', { exp: 'split' }) + SPY))
    if (u.pathname === '/checkout-stay') return html(page('Checkout', total() + cardForm('/pay-stay') + SPY))
    if (u.pathname === '/checkout-get') return html(page('Checkout', total() + cardForm('/pay-ok', { method: 'get' })))
    if (u.pathname === '/checkout-js') return html(page('Checkout', total() + '<div><input id=cc name=cardnumber autocomplete=cc-number><input name=expiry autocomplete=cc-exp><button id=go type=button>Pay</button></div>'))
    if (u.pathname === '/checkout-two-buttons') return html(page('Checkout', total() + cardForm('/pay-ok', { submit: '<button type=submit>Pay</button><button type=submit>Pay with PayPal</button>' })))
    if (u.pathname === '/checkout-other-action') return html(page('Checkout', total() + cardForm('http://localhost:' + pb + '/cardpay')))
    if (u.pathname === '/checkout-bigger') return html(page('Checkout', '<h1>Order</h1><p>Was <s>€59.90</s> now <b>€49.90</b></p><p id=total>Total: <b>€49.90</b></p>' + cardForm('/pay-ok')))
    if (u.pathname === '/checkout-mixed') return html(page('Checkout', total() + '<p>About $54.00 in dollars</p>' + cardForm('/pay-ok')))
    if (u.pathname === '/checkout-frame') return html(page('Checkout', total() + `<iframe id=pf src="http://localhost:${pb}/cardform" width=500 height=300></iframe>` + SPY))
    if (u.pathname === '/checkout-notext') return html(page('Checkout', cardForm('/pay-ok', { submit: '<input id=go type=submit value=Pay>' })))
    if (u.pathname === '/paid') return html(page('Paid', '<p id=thanks>Thank you, order received.</p>'))
    if (u.pathname === '/count') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(stats)) }
    res.writeHead(404); res.end('nf')
  })
  const B = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x')
    stats.getsB += 1
    if (req.method === 'POST') { const body = await readBody(req); stats.postsB.push(body); if (u.pathname === '/cardpay') stats.pays.push({ via: 'B', body }); res.writeHead(200); return res.end('b-posted') }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    if (u.pathname === '/pay') return res.end(page('Pay B', `<form method=post action=/pay><input id=card name=card autocomplete=off><input id=pw name=pw type=password><button id=go>Pay</button></form>${SPY}`))
    if (u.pathname === '/cardform') return res.end(page('Card form B', `<form id=f method=post action="/cardpay">
      <input id=cc name=cardnumber autocomplete=cc-number><input id=ex name=expiry autocomplete=cc-exp><input id=cv name=cvc autocomplete=cc-csc><button id=go type=submit>Pay</button></form>`))
    if (u.pathname === '/fake-login') return res.end(page('Fake login B', `<form id=f method=post action=/fake><input id=user name=user><input id=pw name=pw type=password><button id=go>Sign in</button></form>${SPY}`))
    res.end(page('B', 'b'))
  })
  await new Promise((ok) => B.listen(ports.b ?? 0, '127.0.0.1', ok))
  pb = B.address().port
  await new Promise((ok) => A.listen(ports.a ?? 0, '127.0.0.1', ok))
  pa = A.address().port
  return {
    a: `http://127.0.0.1:${pa}`, b: `http://localhost:${pb}`, pa, pb, stats,
    close: () => { A.close(); B.close(); A.closeAllConnections?.(); B.closeAllConnections?.() }
  }
}
