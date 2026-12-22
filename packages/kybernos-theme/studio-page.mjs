// A fixed manifest, never a request-controlled path. The preview has no host privileges.
import { readFileSync } from 'node:fs'
const text = name => readFileSync(new URL('./studio/' + name, import.meta.url), 'utf8')
const styles = ['ui', 'studio', 'native', 'unified', 'order', 'polish', 'custom', 'picker', 'embed']
const scripts = ['unified', 'polish', 'custom', 'picker', 'order', 'app', 'presets', 'embed']
/** The studio in French or in English (every other language reads English, as the rest of the Theme page does). `studioFr` holds the
 *  texts of the page's language; the French table of icon names and search words has no English side: Lucide's own names are English. */
export function studioPage (lang = 'fr') {
  const studioLang = lang === 'en' ? 'en' : 'fr'
  const data = { ...JSON.parse(text('data.json')), studioLang, studioFr: JSON.parse(text(studioLang + '.json')) }
  const font = readFileSync(new URL('./vendor/figtree/figtree-latin-wght-normal.woff2', import.meta.url), 'base64')
  const css = styles.map(name => text(name + '.css')).join('\n')
  const js = scripts.map(name => text(name + '.js')).join('\n;\n')
  const body = `<!doctype html><html lang="${studioLang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; form-action 'none'"><title>Kybernos Studio</title><style>@font-face{font-family:Fig;src:url(data:font/woff2;base64,${font});font-weight:300 900}${css}</style><body><main id="main"></main><div role="status" id="toast" hidden></div><script>const {${Object.keys(data).join(',')}}=${JSON.stringify(data).replaceAll('<','\\u003c')};${js.replace(/<\/script/gi,'<\\/script')}</script></body></html>`
  return { body, icons: data.icons }
}
