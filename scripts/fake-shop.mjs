#!/usr/bin/env node
// A pretend shop on this computer, to try « Live orders » with no real store.
//
//   node scripts/fake-shop.mjs [--home ~/.dsh] [--port 4747] [--dsh http://127.0.0.1:3080] [--feed fd_…]
//
// Open http://127.0.0.1:4747 : « Place an order » sends a Shopify-shaped order to the feed of « My business » (with the feed's own secret,
// the `x-hook-secret` header), and the page lists the « shipped » calls Kybernos sends back when a card moves to Shipped (signature checked).
// When the feed has no call back address yet, this script sets it to its own (a local http address, which the feed accepts).
// It reads `<home>/kybernos/kybernos-db/live-feeds.json` at each order, so it may start before the feed exists. Nothing else is written.

import { createServer } from 'node:http'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt }
const HOME = arg('home', join(homedir(), '.dsh'))
const PORT = Number(arg('port', '4747'))
const DSH = arg('dsh', 'http://127.0.0.1:3080').replace(/\/$/, '')
const FEED = arg('feed', '')
const FILE = join(HOME, 'kybernos', 'kybernos-db', 'live-feeds.json')
const BACK = 'http://127.0.0.1:' + PORT + '/kybernos/shipped'

const readAll = () => { try { const d = JSON.parse(readFileSync(FILE, 'utf8')); return d && Array.isArray(d.feeds) ? d : null } catch (e) { return null } }
const feedOf = (d) => d === null ? null : (FEED ? d.feeds.find((f) => f.id === FEED) : d.feeds[d.feeds.length - 1]) || null

/** Points the feed's call back at this shop, once, when it has none. Same atomic write as the bundle. */
function adoptCallBack () {
  const d = readAll(); const f = feedOf(d)
  if (f === null || f.outbound !== null) return
  f.outbound = { url: BACK, token: '' }
  const tmp = FILE + '.fake-shop.tmp'
  writeFileSync(tmp, JSON.stringify(d, null, 2) + '\n', { mode: 0o600 })
  renameSync(tmp, FILE)
  console.log('call back address of ' + f.id + ' set to ' + BACK)
}

const PEOPLE = [['Camille', 'Martin'], ['Hugo', 'Bernard'], ['Léa', 'Dubois'], ['Lucas', 'Moreau'], ['Chloé', 'Laurent'], ['Nathan', 'Simon'], ['Inès', 'Michel'], ['Louis', 'Garcia']]
const ITEMS = [['Tasse en grès', 18], ['Bougie parfumée', 24], ['Carnet A5', 12.5], ['Plaid en laine', 59], ['Savon artisanal', 7.9], ['Affiche 30×40', 29]]
let next = 1001 + Math.floor((Date.now() / 1000) % 9000)
const sent = []
const shipped = []

function makeOrder () {
  const [first, last] = PEOPLE[Math.floor(Math.random() * PEOPLE.length)]
  const lines = []
  for (let i = 0, n = 1 + Math.floor(Math.random() * 3); i < n; i++) { const [title, price] = ITEMS[Math.floor(Math.random() * ITEMS.length)]; lines.push({ title, quantity: 1 + Math.floor(Math.random() * 2), price }) }
  const total = lines.reduce((s, l) => s + l.quantity * l.price, 0).toFixed(2)
  const email = (first + '.' + last).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + '@example.com'
  return { name: '#' + next++, total_price: total, email, customer: { first_name: first, last_name: last }, line_items: lines.map(({ title, quantity }) => ({ title, quantity })), created_at: new Date().toISOString() }
}

async function placeOrder () {
  const f = feedOf(readAll())
  if (f === null) return { ok: false, text: 'No feed yet: create « Commandes en direct » in Mon entreprise first.' }
  adoptCallBack()
  const order = makeOrder()
  const body = JSON.stringify(order)
  const r = await fetch(DSH + '/kybernos-db/feed?id=' + f.id, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hook-secret': f.secret }, body }).catch((e) => ({ status: 0, text: async () => String(e.message) }))
  const line = { at: new Date().toLocaleTimeString('fr-FR'), number: order.name, who: order.customer.first_name + ' ' + order.customer.last_name, total: order.total_price, status: r.status }
  sent.unshift(line)
  return { ok: r.status === 201 || r.status === 200, text: order.name + ' → ' + r.status }
}

const eq = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y) }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

function page () {
  const f = feedOf(readAll())
  const rows = (list, cells) => list.length === 0 ? '<p class="none">Rien pour l\'instant.</p>' : '<table>' + list.slice(0, 30).map((x) => '<tr>' + cells(x).map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</table>'
  return `<!doctype html><meta charset="utf-8"><title>Boutique de test</title><meta http-equiv="refresh" content="3">
<style>body{font:15px system-ui;max-width:720px;margin:32px auto;padding:0 16px;color:#222}h1{font-size:22px}h2{font-size:16px;margin-top:28px}
button{font:inherit;padding:10px 18px;border-radius:8px;border:0;background:#111;color:#fff;cursor:pointer}td{padding:4px 12px 4px 0}.none,.note{color:#777}.ok{color:#0a7d32}</style>
<h1>Boutique de test</h1>
<p class="note">${f === null ? 'Pas encore de flux : crée « Commandes en direct » dans Mon entreprise, puis recharge.' : 'Branchée sur ' + esc(DSH) + ', flux ' + esc(f.id) + (f.paused ? ' (en pause)' : '')}</p>
<form method="post" action="/order"><button>Passer une commande</button></form>
<h2>Commandes envoyées</h2>${rows(sent, (x) => [x.at, x.number, x.who, x.total + ' €', x.status === 201 || x.status === 200 ? 'reçue' : 'refusée (' + x.status + ')'])}
<h2>Expéditions annoncées par Kybernos</h2>${rows(shipped, (x) => [x.at, x.number, x.signed ? 'signature vérifiée' : 'signature fausse'])}`
}

const server = createServer((req, res) => {
  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', async () => {
    const raw = Buffer.concat(chunks).toString('utf8')
    if (req.method === 'POST' && req.url === '/order') { await placeOrder(); res.writeHead(303, { location: '/' }); return res.end() }
    if (req.method === 'POST' && req.url === '/kybernos/shipped') {
      const f = feedOf(readAll())
      const want = f === null ? '' : 'sha256=' + createHmac('sha256', f.secret).update(raw).digest('hex')
      let number = '?'; try { number = JSON.parse(raw).order.number } catch (e) {}
      shipped.unshift({ at: new Date().toLocaleTimeString('fr-FR'), number, signed: want !== '' && eq(req.headers['x-kybernos-signature'] || '', want) })
      console.log('shipped call for ' + number)
      res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}')
    }
    if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?'))) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(page()) }
    res.writeHead(404); res.end()
  })
})
server.listen(PORT, '127.0.0.1', () => { console.log('fake shop on http://127.0.0.1:' + PORT + ' → ' + DSH); try { adoptCallBack() } catch (e) {} })
