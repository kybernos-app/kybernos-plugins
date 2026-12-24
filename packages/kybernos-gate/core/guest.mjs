// Fixed guest entry. Never print parser diagnostics, including on broken pipes.
import { control } from './control.mjs'

process.stdout.on('error', () => process.exit(1))
try {
  const [major, minor] = process.versions.node.split('.').map(Number)
  if (major < 22 || (major === 22 && minor < 19)) process.exit(1)
  if (process.argv.length !== 2 || process.platform !== 'linux' || process.geteuid() !== 0) process.exit(1)
  await control(process.stdin, process.stdout)
  process.exit(0)
} catch {
  process.exit(1)
}
