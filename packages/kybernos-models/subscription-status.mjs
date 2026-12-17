import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { delimiter, isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'
import { discoverClaudeModels } from './claude-catalog.mjs'
import { resolveClaude } from './claude-executable.mjs'

const runFile = promisify(execFile)
const empty = installed => ({ installed, connected: false, plan: '', models: [], quotas: [] })

// The CLI owns its login. Do not pass DSH secrets, API keys or project settings.
export function cliEnvironment () {
  const home = homedir()
  const paths = (process.env.PATH || '').split(delimiter).filter(isAbsolute)
  if (process.platform !== 'win32') paths.push(join(home, '.local', 'bin'), '/usr/local/bin', '/opt/homebrew/bin')
  const env = { HOME: home, PATH: paths.join(delimiter), NO_COLOR: '1', DISABLE_AUTOUPDATER: '1' }
  for (const key of ['USER', 'USERPROFILE', 'SystemRoot', 'APPDATA', 'LOCALAPPDATA', 'TMPDIR', 'TEMP', 'XDG_CONFIG_HOME']) {
    if (process.env[key]) env[key] = process.env[key]
  }
  return env
}

async function probe (run, binary, args) {
  try {
    const { stdout } = await run(binary, args, {
      cwd: homedir(), env: cliEnvironment(), shell: false, windowsHide: true,
      timeout: 8000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024, encoding: 'utf8'
    })
    return { installed: true, text: stdout }
  } catch (error) {
    // A non-zero exit may mean signed out. Never forward diagnostics or raw output.
    return { installed: error?.code !== 'ENOENT', text: '' }
  }
}

function claudeStatus ({ installed, text }) {
  let auth
  try { auth = JSON.parse(text) } catch { return empty(installed) }
  if (auth?.loggedIn !== true || auth.authMethod !== 'claude.ai' || auth.apiProvider !== 'firstParty') return empty(installed)
  const plan = ['Pro', 'Max', 'Ultra', 'Team', 'Enterprise', 'Free'].find(p => p.toLowerCase() === auth.subscriptionType) || ''
  // These are CLI selectors, not evidence that the account can run each model.
  const models = ['Sonnet', 'Opus', 'Haiku'].map(name => ({ id: name.toLowerCase(), name: `Claude ${name} (alias)` }))
  return { installed, connected: true, plan, models, quotas: [] }
}

export const isAgyModel = id => typeof id === 'string' && /^(?:gemini|claude|gpt)-[a-z0-9][a-z0-9.-]{0,71}$/.test(id)

function agyQuotas (text) {
  const quotas = new Map()
  for (const line of text.split(/\r?\n/)) {
    const match = /^(?:Gemini Models|Claude and GPT models)\t(Weekly|Five Hour) Limit Remaining\t(\d{1,3}(?:\.\d+)?)%(?:\t(.*))?$/.exec(line)
    if (!match || Number(match[2]) > 100) continue
    const label = match[1] === 'Weekly' ? 'Weekly' : '5-hour'
    const date = match[3] || ''
    const resetAt = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(date) && Number.isFinite(Date.parse(date)) ? date : null
    const group = line.startsWith('Gemini') ? 'Gemini' : 'Claude / GPT'
    quotas.set(group + label, { group, label, remainingPct: Number(match[2]), resetAt })
  }
  return [...quotas.values()]
}

/** Read-only snapshot. No prompts or API credentials. */
export async function subscriptionStatus (provider, run = runFile, discover = run === runFile ? discoverClaudeModels : null, resolve = run === runFile ? resolveClaude : () => 'claude') {
  if (provider === 'claude-local') {
    const env = cliEnvironment()
    let binary
    try { binary = await resolve(env) } catch { return empty(false) }
    const info = claudeStatus(await probe(run, binary, ['auth', 'status', '--json']))
    // The per-turn auth check injects its own runner and must not start another client.
    if (discover && info.connected && info.plan && info.plan !== 'Free') {
      const versions = await discover(env, undefined, binary).catch(() => [])
      info.models = [...versions.map(({ id, name }) => ({ id, name: `${name} · Anthropic` })), ...info.models]
    }
    return info
  }
  if (provider !== 'agy-local') throw new TypeError('Unsupported local provider')
  const [catalog, usage] = await Promise.all([probe(run, 'agy', ['models']), probe(run, 'agy', ['usage'])])
  const models = new Map()
  for (const line of catalog.text.split(/\r?\n/)) {
    const [id, label, ...rest] = line.split('\t')
    if (!isAgyModel(id) || rest.length || !label || !/^[A-Za-z0-9 .()+-]{1,90}$/.test(label)) continue
    const family = id.startsWith('gemini-') ? /^(Gemini|Orchestrator) / : id.startsWith('claude-') ? /^Claude / : /^GPT[ -]/
    if (!family.test(label)) continue
    const name = id.startsWith('claude-') ? `${label} · Google` : label
    models.set(id, { id, name })
    if (models.size === 64) break
  }
  if (!models.size) return empty(catalog.installed)
  return { installed: true, connected: true, plan: '', models: [...models.values()], quotas: agyQuotas(usage.text) }
}
