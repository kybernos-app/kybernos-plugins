// Writes packages/kybernos-plugin/icons-modern.json from icons-modern.src.mjs (the modern icon set of the chat platform, fetched by the client).
//   node scripts/build-icons-modern.mjs          write it
//   node scripts/build-icons-modern.mjs --check  exit 1 when the JSON on disk is not what the source gives
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SET } from '../packages/kybernos-plugin/icons-modern.src.mjs'

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'kybernos-plugin', 'icons-modern.json')
export const render = () => JSON.stringify({ version: 1, set: 'modern', icons: SET }) + '\n'

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = render()
  if (process.argv.includes('--check')) {
    let now = ''
    try { now = readFileSync(out, 'utf8') } catch (e) { /* missing */ }
    if (now !== text) { console.error('icons-modern.json is stale: run node scripts/build-icons-modern.mjs'); process.exit(1) }
    console.log('icons-modern.json up to date (' + Object.keys(SET).length + ' icons)')
  } else {
    writeFileSync(out, text)
    console.log('wrote ' + out + ' (' + Object.keys(SET).length + ' icons, ' + text.length + ' bytes)')
  }
}
