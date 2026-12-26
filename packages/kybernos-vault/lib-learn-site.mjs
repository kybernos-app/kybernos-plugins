// The site the learned-app tests play on: a small supplier's portal of our own, invented, with a sign-in, a list read by script, a page made by the server, an invoice, an order, a search
// sent as a POST, statistics, and a worker. `site.orders` counts what truly reached it.
import http from 'node:http'

const ORDERS = [
  { ref: 'LU-1187', month: '2026-12', state: 'En préparation', total: { ht: 238 }, contact: { email: 'lea@lumen.test' } },
  { ref: 'LU-1184', month: '2026-12', state: 'Expédiée', total: { ht: 196 }, contact: { email: 'lea@lumen.test' } },
  { ref: 'LU-1171', month: '2026-11', state: 'Livrée', total: { ht: 352 }, contact: { email: 'max@lumen.test' } }
]
const page = (title, body) => '<!doctype html><title>' + title + ' | Comptoir Lumen</title><style>body{margin:0;font:16px system-ui;color:#13302e}a,button,select,input{position:absolute;left:20px;width:240px;height:36px;font-size:15px;box-sizing:border-box}#out{position:absolute;top:320px;left:20px}</style>' + body

export async function startLumen () {
  const site = { orders: [], hits: [], version: 1, signedIn: true, down: false }
  const server = http.createServer(async (req, res) => {
    let body = ''
    for await (const c of req) { body += c; if (body.length > 65536) { res.writeHead(413, { connection: 'close' }); return res.end() } }
    const u = new URL(req.url, 'http://x')
    site.hits.push(req.method + ' ' + u.pathname)
    const html = (t, b, h = {}) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', ...h }); res.end(page(t, b)) }
    const json = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
    const inside = site.signedIn && /sid=s3cr3t-session-cookie/.test(req.headers.cookie ?? '')
    if (u.pathname === '/login' && req.method === 'POST') { res.writeHead(302, { location: '/orders', 'set-cookie': 'sid=s3cr3t-session-cookie; HttpOnly; Path=/' }); site.signedIn = true; return res.end() }
    if (u.pathname === '/cgu') return html('Conditions', '<h1>Conditions générales d’utilisation</h1><p>' + 'Le site sert à commander. '.repeat(30) + '</p><p>Le client s’interdit d’utiliser tout robot ou système automatisé pour accéder au site.</p>')
    if (u.pathname === '/libre') return html('Conditions', '<h1>Conditions</h1><p>' + 'Le site sert à commander, sans autre limite. '.repeat(30) + '</p>')
    if (u.pathname === '/inner') return html('Dedans', '<button style="top:10px" onclick="fetch(\'/quote\',{method:\'POST\',body:\'ref=frame\'})">Payer</button>', { 'x-frame-options': 'ALLOWALL' })
    if (u.pathname === '/quote') { site.orders.push('form:' + body); return html('Devis', '<h1>Demande reçue</h1><p>Merci.</p>') }
    if (!inside && u.pathname.startsWith('/api/')) return json({ error: 'signin' }, 401)
    if (!inside) return html('Connexion', '<form method="post" action="/login"><input name="user" style="top:20px" aria-label="E-mail"><input name="pw" type="password" style="top:70px" aria-label="Mot de passe"><button style="top:120px">Se connecter</button></form><a href="/cgu" style="top:180px">Conditions d’utilisation</a>')
    if (u.pathname.startsWith('/api/') && req.headers['x-csrf-token'] !== 'tick-' + site.version) return json({ error: 'ticket' }, 419)
    if (u.pathname === '/api/orders' && req.method === 'GET') { // version 2 of the site: another address, another shape
      if (site.version === 2) return json({ error: 'gone' }, 410)
      return json({ meta: { page: 1 }, data: { orders: ORDERS.filter((o) => !u.searchParams.get('month') || o.month === u.searchParams.get('month')) } })
    }
    if (u.pathname === '/api/v2/orders') return json({ results: ORDERS.filter((o) => !u.searchParams.get('month') || o.month === u.searchParams.get('month')).map((o) => ({ ...o, discount: 5 })) })
    if (u.pathname === '/api/search') return json({ found: [{ name: 'Ampoule E27', price: 4.9 }] })
    if (u.pathname === '/api/orders' && req.method === 'POST') { site.orders.push(JSON.parse(body)); return json({ number: 'LU-1190', total: 58.8, email: 'lea@lumen.test' }, 201) }
    if (u.pathname === '/stats/collect') { site.orders.push('stats'); return json({}) }
    const inv = /^\/orders\/(LU-\d+)\/invoice$/.exec(u.pathname)
    if (inv) { res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="facture-' + inv[1] + '.pdf"' }); return res.end('%PDF-1.4 ' + inv[1]) }
    if (u.pathname === '/history') return html('Historique', '<a href="/orders" style="top:10px">Retour</a><table style="margin-top:60px"><tr><th>Numéro</th><th>État</th><th>E-mail</th></tr>' + ORDERS.map((o) => '<tr><td>' + o.ref + '</td><td>' + o.state + '</td><td>' + o.contact.email + '</td></tr>').join('') + '</table>')
    if (u.pathname === '/new') return html('Nouvelle commande', '<meta name="csrf" content="tick-' + site.version + '"><label><input id="r" name="ref" aria-label="Article" style="top:20px"></label><input id="q" name="qty" type="number" aria-label="Quantité" style="top:70px"><button id="b" style="top:120px">Commander</button><button id="s" style="top:170px">Chercher</button><div id="out"></div>' +
      '<script>const T=document.querySelector("meta[name=csrf]").content;const post=(p,b)=>fetch(p,{method:"POST",headers:{"content-type":"application/json","x-csrf-token":T},body:JSON.stringify(b)}).then(r=>r.json()).then(j=>{out.textContent=JSON.stringify(j);document.title="ok"},()=>{document.title="refused"});b.onclick=()=>post("/api/orders",{lines:[{ref:r.value,qty:Number(q.value)}],address:"3 rue des Lampes"});s.onclick=()=>post("/api/search",{q:r.value})</script>')
    if (u.pathname === '/form') { site.tickets = (site.tickets ?? 0) + 1; return html('Formulaire', '<form method="post" action="/quote" target="_blank"><input name="ref" aria-label="Référence" style="top:20px"><input type="hidden" name="authenticity_token" value="one-time-' + site.tickets + '"><button style="top:70px">Demander</button></form>') }
    if (u.pathname === '/framed') return html('Cadre', '<iframe src="http://' + site.other + '/inner" style="position:absolute;top:0;left:0;width:400px;height:200px;border:0"></iframe>')
    const api = site.version === 2 ? '/api/v2/orders' : '/api/orders'
    return html('Mes commandes', '<select id="m" name="month" aria-label="Mois" style="top:20px"><option value="">Tous<option value="2026-12">Décembre<option value="2026-11">Novembre</select><a href="/orders/LU-1184/invoice" style="top:70px">Facture LU-1184</a><a href="/history" style="top:120px">Historique</a><a href="/new" style="top:170px">Nouvelle commande</a><a href="/cgu" style="top:220px">Conditions d’utilisation</a><div id="out"></div>' +
      '<script>const load=()=>fetch("' + api + '?month="+m.value+"&page=1",{headers:{"x-csrf-token":"tick-' + site.version + '"}}).then(r=>r.json()).then(j=>{const l=j.results||j.data.orders;out.innerHTML=l.map(o=>o.ref+" "+o.state).join("<br>");document.title="n"+l.length});m.onchange=load;load();fetch("/stats/collect")</script>')
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  site.base = 'http://127.0.0.1:' + server.address().port
  site.host = '127.0.0.1:' + server.address().port
  site.other = 'localhost:' + server.address().port // the same server under another name: another site for the browser
  site.close = () => { server.closeAllConnections?.(); server.close() }
  return site
}
