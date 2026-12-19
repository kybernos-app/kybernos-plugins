// LM Studio, when the person already has it: seen, never installed and never started. Its models can be used once its own server is on.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const LMSTUDIO_BASE = 'http://127.0.0.1:1234'
const places = (home, env, platform) => [
  join(home, '.lmstudio'),
  ...(platform === 'darwin' ? ['/Applications/LM Studio.app', join(home, 'Applications', 'LM Studio.app')] : []),
  ...(platform === 'win32' && env.LOCALAPPDATA ? [join(env.LOCALAPPDATA, 'Programs', 'LM Studio'), join(env.LOCALAPPDATA, 'LM-Studio')] : [])
]

/** { present, server, models: [id] }. The server is only asked when LM Studio is here: another program may hold that port. */
export async function readLmStudio ({ home = homedir(), env = process.env, platform = process.platform, exists = existsSync, fetch = globalThis.fetch } = {}) {
  if (!places(home, env, platform).some((p) => exists(p))) return { present: false, server: false, models: [] }
  try {
    const r = await fetch(LMSTUDIO_BASE + '/v1/models', { signal: AbortSignal.timeout(1500) })
    const body = r.ok ? await r.json() : null
    if (body === null || typeof body !== 'object' || !Array.isArray(body.data)) return { present: true, server: false, models: [] }
    const models = body.data.map((m) => (m !== null && typeof m === 'object' ? m.id : null)).filter((id) => typeof id === 'string' && /^[\w@.:/-]{1,120}$/.test(id) && !/embed/i.test(id)).slice(0, 40)
    return { present: true, server: true, models }
  } catch (e) { return { present: true, server: false, models: [] } }
}
