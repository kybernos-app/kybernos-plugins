import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { delimiter, isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'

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

function geminiQuotas (text) {
  const quotas = new Map()
  for (const line of text.split(/\r?\n/)) {
    const match = /^Gemini Models\t(Weekly|Five Hour) Limit Remaining\t(\d{1,3}(?:\.\d+)?)%(?:\t(.*))?$/.exec(line)
    if (!match || Number(match[2]) > 100) continue
    const label = match[1] === 'Weekly' ? 'Weekly' : '5-hour'
    const date = match[3] || ''
    const resetAt = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(date) && Number.isFinite(Date.parse(date)) ? date : null
    quotas.set(label, { label, remainingPct: Number(match[2]), resetAt })
  }
  return [...quotas.values()]
}

/** Read-only snapshot. Only the three fixed commands below can be run. */
export async function subscriptionStatus (provider, run = runFile) {
  if (provider === 'claude-local') return claudeStatus(await probe(run, 'claude', ['auth', 'status', '--json']))
  if (provider !== 'agy-local') throw new TypeError('Unsupported local provider')
  const [catalog, usage] = await Promise.all([probe(run, 'agy', ['models']), probe(run, 'agy', ['usage'])])
  const models = new Map()
  for (const line of catalog.text.split(/\r?\n/)) {
    const match = /^(gemini-[a-z0-9][a-z0-9.-]{0,71})\t((?:Gemini|Orchestrator) [A-Za-z0-9 .()+-]{1,72})$/.exec(line)
    if (match) models.set(match[1], { id: match[1], name: match[2] })
    if (models.size === 64) break
  }
  if (!models.size) return empty(catalog.installed)
  return { installed: true, connected: true, plan: '', models: [...models.values()], quotas: geminiQuotas(usage.text) }
}
