// What Kaby is told about installing applications on this machine: a marked section of `<DSH home>/AGENTS.md` (which DSH gives every session), written again at each start and left out
// where the machine has no Docker for them. Nothing else of the file is touched: the person's own instructions are in it (packages/kybernos-cloud/instructions.mjs).
import { lstatSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const OPEN = '<!-- kybernos:computer-apps v1 -->'
const CLOSE = '<!-- /kybernos:computer-apps -->'

/** @param {{ DOCKER_HOST?: string, KYBERNOS_GATE_APPS?: string, KYBERNOS_PUBLIC_HOST?: string }} env */
export function section (env) {
  const host = env.KYBERNOS_PUBLIC_HOST ?? ''
  if (!env.DOCKER_HOST || env.KYBERNOS_GATE_APPS !== 'on' || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/u.test(host)) return ''
  return `${OPEN}
## Applications on this cloud computer

You can install applications here with \`docker\` and \`docker compose\`: they work, with no \`sudo\`, and what they store is kept through restarts and repairs.

- One folder for each application in /data/work, with its \`compose.yml\`. Every service has \`restart: unless-stopped\`; data goes in named volumes.
- Take the current supported version its own documentation names (look it up), and write that tag: \`latest\` is often an old one.
- Publish the application's page on a free port from 8080 to 8089 (no other port can be opened by the person). Check it with \`curl http://localhost:<port>\`.
- The person opens it at https://${host.replace('.', '-<port>.')}/ : give them that address once it answers. It asks for the same sign-in as this computer, so it is not public.
- Make long random passwords for its databases and keep them in an \`.env\` file beside the \`compose.yml\`, never in the chat.
${CLOSE}
`
}

export function withSection (text, note) {
  const at = text.indexOf(OPEN)
  const end = text.indexOf(CLOSE)
  const rest = at >= 0 && end > at ? text.slice(0, at) + text.slice(end + CLOSE.length).replace(/^\n/u, '') : text
  if (note === '') return rest
  return rest === '' || rest.endsWith('\n\n') ? rest + note : rest.replace(/\n*$/u, '\n\n') + note
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = join(process.env.DSH_HOME, 'AGENTS.md')
  try {
    let before = ''
    try {
      // A link is the person's own arrangement: left alone.
      if (lstatSync(file).isSymbolicLink()) process.exit(0)
      before = readFileSync(file, 'utf8')
    } catch (e) { if (e.code !== 'ENOENT') throw e }
    const after = withSection(before, section(process.env))
    if (after !== before) {
      writeFileSync(`${file}.tmp`, after)
      renameSync(`${file}.tmp`, file)
    }
  } catch (e) { console.log(`[computer] the note about applications was not written (${e.code ?? 'error'})`) }
}
