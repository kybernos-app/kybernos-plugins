// Static file server for a landing page (stack: statique). Serves ./public on the PORT the runtime
// gives. No database, no API: the day a form appears, upgrade the app to the `web` stack.
// Template shell — the hardened server (Hono, strict security) lands with the foundation batch.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')

const port = Number(process.env.PORT || 0)
const ROOT = path.join(__dirname, 'public')
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' }

http.createServer((req, res) => {
  let url
  // An address that is not one (`/%`): refused. Thrown here, it stopped the whole app.
  try { url = decodeURIComponent(String(req.url || '/').split('?')[0]) } catch (e) { res.writeHead(400, { 'content-type': 'text/plain' }); res.end('bad address'); return }
  let file = path.normalize(path.join(ROOT, url))
  if (file !== ROOT && file.startsWith(ROOT + path.sep) !== true) { res.writeHead(403, { 'content-type': 'text/plain' }); res.end('forbidden'); return }
  if (fs.existsSync(file) === true && fs.statSync(file).isDirectory() === true) file = path.join(file, 'index.html')
  if (fs.existsSync(file) !== true) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('not found'); return }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
}).listen(port, '127.0.0.1', () => console.log('listening ' + port))
