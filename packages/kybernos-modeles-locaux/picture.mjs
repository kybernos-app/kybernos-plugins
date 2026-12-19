// A picture turned into plain pixels, with what the computer already has: `sips` on a Mac, .NET's System.Drawing on Windows. Nothing is installed.
// The Windows half has never run on a Windows computer (2026-12-19): its failure reads as « cannot read this picture ».
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const run = (cmd, args, env) => new Promise((resolve, reject) => execFile(cmd, args, { timeout: 20000, windowsHide: true, env: env === undefined ? process.env : { ...process.env, ...env } }, (e) => (e === null ? resolve() : reject(Object.assign(new Error('cannot read this picture'), { code: 'PICTURE' })))))
// The paths travel in the environment, never inside the command.
const RESIZE_PS = "Add-Type -AssemblyName System.Drawing; $i=[System.Drawing.Image]::FromFile($env:KB_IN); $b=New-Object System.Drawing.Bitmap([int]$env:KB_W),([int]$env:KB_H),([System.Drawing.Imaging.PixelFormat]::Format24bppRgb); $g=[System.Drawing.Graphics]::FromImage($b); $g.Clear([System.Drawing.Color]::White); $g.DrawImage($i,0,0,$b.Width,$b.Height); $b.Save($env:KB_OUT,[System.Drawing.Imaging.ImageFormat]::Bmp)"

/** An uncompressed BMP (24 or 32 bits) → { width, height, rgb }. */
export function readBmp (b) {
  const bad = () => Object.assign(new Error('not a plain bitmap'), { code: 'PICTURE' })
  if (b.length < 54 || b.toString('latin1', 0, 2) !== 'BM') throw bad()
  const start = b.readUInt32LE(10)
  const width = b.readInt32LE(18)
  const rows = b.readInt32LE(22)
  const bits = b.readUInt16LE(28)
  const packing = b.readUInt32LE(30)
  const height = Math.abs(rows)
  const step = Math.ceil(width * bits / 32) * 4
  if ((bits !== 24 && bits !== 32) || (packing !== 0 && packing !== 3) || width <= 0 || height === 0 || start + step * height > b.length) throw bad()
  const rgb = new Uint8Array(width * height * 3)
  for (let y = 0; y < height; y++) {
    const row = start + (rows > 0 ? height - 1 - y : y) * step
    for (let x = 0; x < width; x++) {
      const p = row + x * bits / 8
      const o = (y * width + x) * 3
      rgb[o] = b[p + 2]; rgb[o + 1] = b[p + 1]; rgb[o + 2] = b[p]
    }
  }
  return { width, height, rgb }
}

/** `input`: { file } or { bytes }. The picture stretched to `side` × `side`. */
export async function pixels (input, side, { platform = process.platform, exec = run } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kb-picture-'))
  try {
    let from = input !== null && typeof input === 'object' && typeof input.file === 'string' ? input.file : null
    if (from === null) { from = join(dir, 'in'); writeFileSync(from, input.bytes, { mode: 0o600 }) }
    const to = join(dir, 'out.bmp')
    if (platform === 'darwin') await exec('/usr/bin/sips', ['-s', 'format', 'bmp', '-z', String(side), String(side), from, '--out', to])
    else if (platform === 'win32') await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', RESIZE_PS], { KB_IN: from, KB_OUT: to, KB_W: String(side), KB_H: String(side) })
    else throw Object.assign(new Error('no picture reader on this system'), { code: 'PICTURE' })
    return readBmp(readFileSync(to))
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
