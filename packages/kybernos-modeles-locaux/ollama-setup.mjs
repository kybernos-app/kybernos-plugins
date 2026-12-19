// Ollama without a terminal: where its program is, how it is installed (Homebrew on a Mac, winget on Windows: both already there), how its server is started.
// The Windows half has never run on a Windows computer (2026-12-19).
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export const OLLAMA_URL = 'http://127.0.0.1:11434'

/** The program to call. Windows does not give a running app the new PATH after an installation, so the usual place is looked at too. */
export const ollamaProgram = (platform = process.platform, env = process.env, exists = existsSync) => {
  const usual = platform === 'win32' ? (env.LOCALAPPDATA ? join(env.LOCALAPPDATA, 'Programs', 'Ollama', 'ollama.exe') : null) : null
  return usual !== null && exists(usual) ? usual : 'ollama'
}

/** { cmd, args } that installs Ollama here, or null when this system has no quiet way. */
export const installCommand = (platform = process.platform) => (platform === 'darwin' ? { cmd: 'brew', args: ['install', 'ollama'] }
  : platform === 'win32' ? { cmd: 'winget', args: ['install', '--id', 'Ollama.Ollama', '--exact', '--silent', '--disable-interactivity', '--accept-package-agreements', '--accept-source-agreements'] }
    : null)

const answers = async (fetch) => { try { const r = await fetch(OLLAMA_URL + '/', { signal: AbortSignal.timeout(2000) }); return r.ok } catch (e) { return false } }

/** The server answers, or is started (it outlives the app) and waited for, 30 seconds at most. */
export async function ensureServer ({ fetch = globalThis.fetch, start = () => { const c = spawn(ollamaProgram(), ['serve'], { detached: true, stdio: 'ignore', windowsHide: true }); c.on('error', () => {}); c.unref() }, wait = (ms) => new Promise((r) => setTimeout(r, ms)), signal } = {}) {
  if (await answers(fetch)) return true
  start()
  for (let i = 0; i < 30; i++) {
    if (signal !== undefined && signal.aborted) return false
    await wait(1000)
    if (await answers(fetch)) return true
  }
  return false
}
