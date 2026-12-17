import { lstatSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// The host remains responsible for attaching the correct per-computer disk.
export function validPilotMount(info) {
  if (typeof info !== 'string') return false
  const rows = info.trim().split('\n').map(line => line.split(' '))
  const roots = rows.filter(row => row[4] === '/')
  const volumes = rows.filter(row => row[4] === '/data')
  if (roots.length !== 1 || volumes.length !== 1 || rows.some(row => row[4]?.startsWith('/data/'))) return false
  const volume = volumes[0]
  const sep = volume.indexOf('-')
  const rw = options => options?.split(',').includes('rw') && !options.split(',').includes('ro')
  return sep >= 6 && volume.length === sep + 4 && /^\d+:\d+$/.test(roots[0][2]) &&
    /^[1-9]\d*:\d+$/.test(volume[2]) && volume[2] !== roots[0][2] && volume[3] === '/' &&
    rw(volume[5]) && volume[sep + 1] === 'ext4' && /^\/dev\/vd[a-z]$/.test(volume[sep + 2]) && rw(volume[sep + 3])
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!validPilotMount(readFileSync('/proc/self/mountinfo', 'utf8')) || !lstatSync('/data').isDirectory()) throw new Error()
    for (const dir of ['/data/dsh', '/data/work']) {
      const current = lstatSync(dir, { throwIfNoEntry: false })
      if (current && !current.isDirectory()) throw new Error()
    }
  } catch {
    console.error('[pilot] persistent volume unavailable or invalid; refusing startup')
    process.exitCode = 1
  }
}
