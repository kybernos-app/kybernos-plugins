// Run while the image is built: the engine's browser and computer-use packages (installed in a folder of their own, Dockerfile) must use the ENGINE's copy of every package both have.
// With a second copy of `dsh-scope`, a browser mounted for one chat was registered for the whole computer: the first chat opened, every later one was refused (« failed to create
// session: mcp-client(playwright-mcp) … », the cause being « tool already registered », seen on a real computer on 2026-12-19). Node resolves a link to its real path, hence one copy.
//
//   node share-engine.mjs <folder of the added packages>/node_modules <engine>/node_modules
import { existsSync, lstatSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const SCOPE = '@deepseek-ai'
const versionOf = (dir) => { try { return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version } catch (e) { return null } }

/** Replaces each package of the scope the engine has too by a link to the engine's. Throws on a version the engine does not have: two versions side by side are the same defect. */
export function shareEngine (added, engine) {
  const shared = []
  for (const name of readdirSync(join(added, SCOPE))) {
    const mine = join(added, SCOPE, name)
    const its = join(engine, SCOPE, name)
    if (!existsSync(its) || lstatSync(mine).isSymbolicLink()) continue
    if (versionOf(mine) !== versionOf(its)) throw Error(name + ': ' + versionOf(mine) + ' here, ' + versionOf(its) + ' in the engine')
    rmSync(mine, { recursive: true })
    symlinkSync(its, mine)
    shared.push(name)
  }
  if (!shared.includes('dsh-scope')) throw Error('dsh-scope is not shared with the engine (' + engine + ')')
  return shared
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log('shared with the engine: ' + shareEngine(process.argv[2], process.argv[3]).join(', '))
}
