import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const version = /^claude-(opus|sonnet|haiku)-(\d{1,2})(?:-(\d{1,2}))?(?:-(\d{8}))?(\[1m\])?$/
const efforts = new Map([['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'XHigh'], ['max', 'Max']])
const request = JSON.stringify({ type: 'control_request', request_id: 'catalog', request: { subtype: 'initialize' } }) + '\n'

// Keep saved suffixed routes resolvable, but expose a single composer row.
export function claudeRoutes (models) {
  const groups = new Map()
  for (const { id, name } of models) {
    const [base, level] = id.split('~')
    if (level && !claudeModelArgs(id)) continue
    if (!groups.has(base)) groups.set(base, { name: name.replace(/ · (Low|Medium|High|XHigh|Max)$/, ''), levels: new Set() })
    const group = groups.get(base)
    if (level) group.levels.add(level)
    else { group.base = true; group.name = name }
  }
  return [...groups].map(([id, group]) => {
    const choices = [...efforts].filter(([key]) => group.levels.has(key)).map(([id, name]) => ({ id, name }))
    const reasoning = { efforts: choices }
    if (!group.base && choices.length) reasoning.defaultEffort = choices[0].id
    const contextWindow = id.endsWith('[1m]') ? 1000000 : 200000
    return { id, name: group.name, contextWindow, context: { contextWindow }, ...(choices.length ? { reasoning } : {}) }
  })
}

// Never hand a composite id to --model.
export function claudeModelArgs (id) {
  if (typeof id !== 'string') return null
  if (['opus', 'sonnet', 'haiku'].includes(id)) return ['--model', id]
  const [model, effort, extra] = id.split('~')
  if (!version.test(model) || extra !== undefined) return null
  if (effort === undefined) return ['--model', model]
  return efforts.has(effort) ? ['--model', model, '--effort', effort] : null
}

function catalog (stdout) {
  const models = new Map()
  for (const line of stdout.split('\n')) {
    if (!line.trim()) continue
    const frame = JSON.parse(line)
    const reply = frame?.response
    if (frame?.type !== 'control_response' || reply?.subtype !== 'success' || reply.request_id !== 'catalog') continue
    const data = reply.response
    if (data?.account?.apiProvider !== 'firstParty' || !Array.isArray(data.models)) return []
    for (const entry of data.models) {
      const id = entry?.resolvedModel ?? entry?.value
      const match = typeof id === 'string' && version.exec(id)
      if (!match) continue
      const [, family, major, minor, date, extended] = match
      const name = `Claude ${family[0].toUpperCase() + family.slice(1)} ${major}${minor ? '.' + minor : ''}${date ? ' (' + date + ')' : ''}${extended ? ' [1M]' : ''}`
      models.set(id, name)
      if (entry.supportsEffort === true && Array.isArray(entry.supportedEffortLevels)) {
        for (const level of entry.supportedEffortLevels) {
          if (efforts.has(level)) models.set(`${id}~${level}`, `${name} · ${efforts.get(level)}`)
        }
      }
    }
    break
  }
  return [...models].slice(0, 60).map(([id, name]) => ({ id, name }))
}

// Call only after a successful subscription auth check. No user frame or prompt:
// the CLI answers initialize with account metadata, then exits on stdin EOF.
export async function discoverClaudeModels (env, run = execFile, binary = 'claude') {
  let cwd
  try {
    cwd = await mkdtemp(join(tmpdir(), 'kybernos-catalog-'))
    const args = ['-p', '--tools', '', '--permission-mode', 'dontAsk', '--disable-slash-commands',
      '--strict-mcp-config', '--setting-sources', '', '--settings', '{"disableAllHooks":true}',
      '--no-session-persistence', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose']
    const safeEnv = {}
    for (const key of ['PATH', 'HOME', 'USER', 'USERPROFILE', 'SystemRoot', 'APPDATA', 'LOCALAPPDATA', 'XDG_CONFIG_HOME', 'NO_COLOR', 'DISABLE_AUTOUPDATER']) {
      if (env[key]) safeEnv[key] = env[key]
    }
    const options = {
      cwd, shell: false, windowsHide: true, timeout: 8000, killSignal: 'SIGKILL', maxBuffer: 128 * 1024, encoding: 'utf8',
      env: { ...safeEnv, TMPDIR: cwd, TEMP: cwd, TMP: cwd, CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', CLAUDE_CODE_MAX_RETRIES: '0' }
    }
    const stdout = await new Promise((resolve, reject) => {
      const child = run(binary, args, options, (err, output) => err ? reject(err) : resolve(output))
      child.stdin.on('error', () => child.kill('SIGKILL'))
      child.stdin.end(request)
    })
    return catalog(stdout)
  } catch { return [] } finally {
    if (cwd) await rm(cwd, { force: true, recursive: true }).catch(() => {})
  }
}
