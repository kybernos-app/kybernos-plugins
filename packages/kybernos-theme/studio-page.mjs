// A fixed manifest, never a request-controlled path. The preview has no host privileges.
import { readFileSync } from 'node:fs'
const text = name => readFileSync(new URL('./studio/' + name, import.meta.url), 'utf8')
const styles = ['ui', 'studio', 'native', 'unified', 'order', 'polish', 'custom', 'picker', 'embed']
const scripts = ['unified', 'polish', 'custom', 'picker', 'order', 'app', 'presets', 'embed']
export function studioPage () {
  const data = { ...JSON.parse(text('data.json')), studioFr: JSON.parse(text('fr.json')) }
  const font = readFileSync(new URL('./vendor/figtree/figtree-latin-wght-normal.woff2', import.meta.url), 'base64')
  const css = styles.map(name => text(name + '.css')).join('\n')
  const js = scripts.map(name => text(name + '.js')).join('\n;\n')
  const body = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; form-action 'none'"><title>Kybernos Studio</title><style>@font-face{font-family:Fig;src:url(data:font/woff2;base64,${font});font-weight:300 900}${css}</style><body><main id="main"></main><div role="status" id="toast" hidden></div><script>const {${Object.keys(data).join(',')}}=${JSON.stringify(data).replaceAll('<','\\u003c')};${js.replace(/<\/script/gi,'<\\/script')}</script></body></html>`
  return { body, icons: data.icons }
}
