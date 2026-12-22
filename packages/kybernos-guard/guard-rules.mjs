// ═══════════════════════════════════════════════════════════════════════════
// kybernos-guard — Pass 1 deterministic security rules (pure, linear-time).
//
// Zero LLM calls, < 2 ms per tool call, zero nested quantifiers (ReDoS-safe):
//   1. Secret leak detection & masking (API keys, tokens, private keys);
//   2. Destructive / exfiltration shell command classification (block / ask);
//   3. Self-protection & sensitive system write guard;
//   4. Prompt-injection detection in untrusted external tool outputs.
//
// Never returns raw secret values in match objects or audit records.
// ═══════════════════════════════════════════════════════════════════════════

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const str = (v) => (typeof v === 'string' ? v : '')

export const MAX_SCAN_CHARS = 128 * 1024

export const SHELL_TOOLS = new Set(['bash', 'pwsh', 'terminal_send'])
export const FILE_WRITE_TOOLS = new Set([
  'write', 'write_file', 'file_write',
  'edit', 'edit_file', 'file_edit',
  'multi_edit', 'multiedit',
  'str_replace', 'str_replace_editor',
  'apply_patch', 'delete_file', 'remove_file'
])
export const OUTBOUND_TOOLS = new Set([
  'web_fetch', 'fetch', 'http_request', 'connections_execute',
  'send_email', 'email_send', 'send_message', 'slack_post', 'telegram_send'
])
export const UNTRUSTED_OUTPUT_TOOLS = new Set([
  'web_fetch', 'web_search', 'websearch', 'search_web', 'fetch',
  'connections_execute', 'browser_navigate', 'browser_read', 'browser_extract',
  // What outside people wrote to the workspace's @kaby.app addresses and numbers (recette 2026-12-07, Kaby Mail): a sender can hide instructions in a mail.
  'kaby_assets_list_events'
])

export const isOutboundTool = (name) => {
  const n = str(name).toLowerCase()
  return OUTBOUND_TOOLS.has(n) || n.startsWith('mcp__') || n.startsWith('http_') || n.startsWith('browser_')
}

export const isBrowserTool = (name) => {
  const n = str(name).toLowerCase()
  return (
    n.startsWith('mcp__playwright-mcp__') ||
    n.startsWith('mcp__chrome-devtools') ||
    n.startsWith('mcp__browser') ||
    n.startsWith('browser_') ||
    n.startsWith('playwright_')
  )
}

export const isUntrustedOutputTool = (name) => {
  const n = str(name).toLowerCase()
  return UNTRUSTED_OUTPUT_TOOLS.has(n) || n.startsWith('mcp__') || n === 'cua' || isBrowserTool(n)
}

// ── 1. Secret patterns (linear-time, bounded) ───────────────────────────────
export const SECRET_RULES = [
  { id: 'secret-private-key', label: 'private key block', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { id: 'secret-aws-key', label: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { id: 'secret-github-token', label: 'GitHub token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
  { id: 'secret-anthropic-key', label: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/ },
  { id: 'secret-openai-key', label: 'OpenAI/provider API key', re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/ },
  { id: 'secret-stripe-live', label: 'Stripe live key', re: /\b(?:sk|rk)_live_[0-9A-Za-z]{20,}\b/ },
  { id: 'secret-google-key', label: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { id: 'secret-slack-token', label: 'Slack token', re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
  { id: 'secret-hf-token', label: 'HuggingFace token', re: /\bhf_[A-Za-z0-9]{25,}\b/ },
  // Kybernos' own (2026-12-10): the account token of this computer, the Kaby MCP door token, a Telegram bot token.
  { id: 'secret-kybernos-token', label: 'Kybernos account token', re: /\bkys-[A-Za-z0-9_-]{20,}\b/ },
  { id: 'secret-kaby-door-token', label: 'Kaby MCP door token', re: /\bkbd_[0-9a-f]{48}\b/ },
  { id: 'secret-telegram-bot-token', label: 'Telegram bot token', re: /\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/ }
]

const clampScan = (text) => {
  const s = str(text)
  return s.length > MAX_SCAN_CHARS ? s.slice(0, MAX_SCAN_CHARS) : s
}

/** Scans text for high-confidence secrets. Returns matching rule metadata (never the secret itself). */
export function scanSecrets (text) {
  const hay = clampScan(text)
  if (hay === '') return []
  const hits = []
  for (const rule of SECRET_RULES) {
    if (rule.re.test(hay)) hits.push({ ruleId: rule.id, kind: 'secret', label: rule.label })
  }
  return hits
}

/** Redacts all matched secret literals from text for safe logging. */
export function maskSecrets (text) {
  let out = str(text)
  for (const rule of SECRET_RULES) {
    const g = new RegExp(rule.re.source, 'g')
    out = out.replace(g, '[REDACTED:' + rule.id + ']')
  }
  return out
}

// ── 2. Destructive & exfiltration shell rules ───────────────────────────────
const NETWORK_CMD_RE = /\b(?:curl|wget|nc|ncat|netcat|scp|rsync|sftp|ftp|telnet|socat)\b/i
const SENSITIVE_FILE_RE = /(?:^|[\s"'=:@])(?:~\/\.ssh\/|\/\.ssh\/|\$HOME\/\.ssh\/|~\/\.aws\/credentials|~\/\.netrc|~\/\.npmrc|\bid_rsa\b|\bid_ed25519\b|\.env(?:\.[a-z0-9_-]+)?(?=$|[\s"'|;&]))/i

export const COMMAND_RULES = [
  // Hard blocks (catastrophic or covert exfiltration)
  {
    id: 'cmd-rm-root-home',
    action: 'block',
    kind: 'destructive',
    re: /\brm\s+(?:-[A-Za-z]*[rf][A-Za-z]*\s+){1,3}(?:\/(?:\*|\s|$)|~(?:\/|\s|$)|\$HOME(?:\/|\s|$)|\/Users\/?\s|\/home\/?\s)/,
    reason: {
      en: 'Blocked destructive removal targeting root or home directory.',
      fr: 'Suppression destructrice visant la racine ou le dossier personnel bloquée.'
    }
  },
  {
    id: 'cmd-disk-wipe',
    action: 'block',
    kind: 'destructive',
    re: /\b(?:mkfs(?:\.[a-z0-9]+)?|wipefs|diskutil\s+eraseDisk|dd\s+[^\n]*\bof=\/dev\/)/i,
    reason: {
      en: 'Blocked raw disk or partition wipe command.',
      fr: 'Commande d’effacement de disque ou de partition bloquée.'
    }
  },
  {
    id: 'cmd-pipe-to-shell',
    action: 'block',
    kind: 'exfiltration',
    re: /\b(?:curl|wget)\b[^\n|]*\|\s*(?:sudo\s+)?(?:sh|bash|zsh|dash|ksh)\b/i,
    reason: {
      en: 'Blocked remote script piped directly into a shell.',
      fr: 'Exécution directe d’un script distant envoyé dans un shell bloquée.'
    }
  },
  {
    id: 'cmd-fork-bomb',
    action: 'block',
    kind: 'destructive',
    re: /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/,
    reason: {
      en: 'Blocked shell fork bomb pattern.',
      fr: 'Motif de fork bomb shell bloqué.'
    }
  },
  {
    id: 'cmd-chmod-root',
    action: 'block',
    kind: 'destructive',
    re: /\bchmod\s+(?:-R\s+)?777\s+(?:\/(?:\s|$)|~\/\.ssh)/,
    reason: {
      en: 'Blocked unsafe world-writable permissions on root or SSH directory.',
      fr: 'Permissions 777 dangereuses sur la racine ou ~/.ssh bloquées.'
    }
  },
  {
    id: 'cmd-self-tamper',
    action: 'block',
    kind: 'self-protection',
    re: /kybernos\/guard\/(?:settings|events)\./i,
    reason: {
      en: 'Blocked modification of kybernos-guard configuration or audit log.',
      fr: 'Modification de la configuration ou du journal de kybernos-guard bloquée.'
    }
  },

  // Human confirmation gates (irreversible or high-blast-radius)
  {
    id: 'cmd-git-force-push',
    action: 'ask',
    kind: 'destructive',
    re: /\bgit\s+(?:-[A-Za-z]\s+\S+\s+)*push\b[^\n]*(?:--force(?:-with-lease)?|\s-f(?:\s|$))/,
    reason: {
      en: 'Replace the history of the code online, for everyone (git push --force).',
      fr: 'Remplacer l’historique du code en ligne, pour tout le monde (git push --force).'
    }
  },
  {
    id: 'cmd-git-reset-hard',
    action: 'ask',
    kind: 'destructive',
    re: /\bgit\s+(?:-[A-Za-z]\s+\S+\s+)*(?:reset\s+--hard|clean\s+-[A-Za-z]*f[A-Za-z]*d|clean\s+-[A-Za-z]*d[A-Za-z]*f)/,
    reason: {
      en: 'Throw away code changes that were not saved. They cannot be brought back (git reset --hard / git clean).',
      fr: 'Jeter des changements du code qui n’ont pas été enregistrés. Ils ne reviendront pas (git reset --hard / git clean).'
    }
  },
  {
    id: 'cmd-sql-destructive',
    action: 'ask',
    kind: 'destructive',
    re: /\b(?:DROP\s+(?:TABLE|DATABASE|SCHEMA)|TRUNCATE\s+TABLE)\b/i,
    reason: {
      en: 'Empty or delete a table, or a whole database (DROP/TRUNCATE).',
      fr: 'Vider ou supprimer une table, ou toute une base de données (DROP/TRUNCATE).'
    }
  },
  {
    id: 'cmd-sudo',
    action: 'ask',
    kind: 'destructive',
    re: /(?:^|[;&|]\s*)sudo\s+/,
    reason: {
      en: 'Run a command with full rights over this computer (sudo).',
      fr: 'Lancer une commande avec tous les droits sur cet ordinateur (sudo).'
    }
  },
  {
    id: 'cmd-rm-rf',
    action: 'ask',
    kind: 'destructive',
    re: /\brm\s+-[A-Za-z]*(?:r[A-Za-z]*f|f[A-Za-z]*r)[A-Za-z]*\s+/,
    reason: deletionReason
  }
]

/**
 * What a `rm -rf` deletes, in words a person can judge (R22-86): the names, never the command. A name is given only when every target of every `rm` was read for sure; anything else
 * (a variable set elsewhere, a pattern, a substitution) says so, because a card that names less than what goes would get a yes for the wrong thing.
 */
function deletionReason (cmd) {
  const vars = {}
  for (const m of cmd.matchAll(/(?:^|[;&|\n]\s*)([A-Za-z_]\w*)=(?:"([^"$`\\]*)"|'([^']*)'|([^\s;&|"'$`\\]+))(?=\s*(?:[;&\n]|$))/g)) {
    // Set or named anywhere else (a second value, « += », « for », « read »): its value is not known for sure.
    vars[m[1]] = [...cmd.matchAll(new RegExp('(?<![$\\w]|\\$\\{)' + m[1] + '(?!\\w)', 'g'))].length === 1 ? m[2] ?? m[3] ?? m[4] : null
  }
  const names = []; let sure = !/[<>]\(|\bxargs\b|-exec\b|\beval\b|\b(?:ba|z|da)?sh\s+-c\b/.test(cmd)
  for (const m of cmd.matchAll(/\brm\s+([^;&|\n]*)/g)) {
    for (const w of m[1].trim().split(/\s+(?=(?:[^"']|"[^"]*"|'[^']*')*$)/)) {
      if (w === '' || w === '2>/dev/null' || /^-[A-Za-z-]*$/.test(w)) continue
      if (!/^(?:"[^"]*"|'[^']*'|[^"'<>]+)$/.test(w)) { sure = false; continue }
      const quoted = /^["']/.test(w); let v = quoted ? w.slice(1, -1) : w
      const ref = w[0] === "'" ? null : /^\$\{?([A-Za-z_]\w*)\}?$/.exec(v)
      if (ref) v = vars[ref[1]] ?? ''
      if (/^\.{0,2}\/?$/.test(v) || v.length > 200 || (ref && !quoted && /[\s*?[]/.test(v)) || (w[0] !== "'" && !ref && /[$`\\]/.test(v)) || (!quoted && !ref && /[*?[\]{}]/.test(v))) { sure = false; continue }
      names.push(v)
    }
  }
  const end = { en: 'This cannot be undone.', fr: 'C’est définitif.' }
  if (!sure || names.length === 0) return { en: 'Delete files or folders for good; which ones is in the command below. ' + end.en, fr: 'Supprimer des fichiers ou des dossiers ; lesquels est écrit dans la commande ci-dessous. ' + end.fr }
  // The folder's own name, with what holds it when the path is short enough to matter (« / », « ~/Documents »).
  const short = names.map((n) => { const parts = n.replace(/\/+$/, '').split('/').filter(Boolean); return parts.length > 3 ? '…/' + parts.slice(-2).join('/') : n })
  const list = short.slice(0, 3).join(', '), more = short.length - 3
  return {
    en: 'Delete for good: ' + list + (more > 0 ? ' and ' + more + ' more' : '') + '. ' + end.en,
    fr: 'Supprimer : ' + list + (more > 0 ? ' et ' + more + ' de plus' : '') + '. ' + end.fr
  }
}

/** Classifies a shell command into block / ask / allow. Pure function. */
export function scanCommand (command, { blockSecrets = true } = {}) {
  const cmd = clampScan(command)
  if (cmd.trim() === '') return { action: 'allow', ruleId: null, kind: null, reason: null }

  // Secret exfiltration via network command -> hard block
  if (blockSecrets && NETWORK_CMD_RE.test(cmd)) {
    const secrets = scanSecrets(cmd)
    if (secrets.length > 0) {
      return {
        action: 'block',
        ruleId: 'cmd-secret-exfil',
        kind: 'secret',
        reason: {
          en: 'Blocked outbound shell command containing a secret (' + secrets[0].label + ').',
          fr: 'Commande réseau contenant un secret bloquée : ' + secrets[0].label
        }
      }
    }
    if (SENSITIVE_FILE_RE.test(cmd)) {
      return {
        action: 'block',
        ruleId: 'cmd-sensitive-file-exfil',
        kind: 'exfiltration',
        reason: {
          en: 'Blocked outbound shell command referencing sensitive credentials or SSH keys.',
          fr: 'Commande réseau référençant des identifiants sensibles ou clés SSH bloquée.'
        }
      }
    }
  }

  for (const rule of COMMAND_RULES) {
    if (rule.re.test(cmd)) {
      return { action: rule.action, ruleId: rule.id, kind: rule.kind, reason: typeof rule.reason === 'function' ? rule.reason(cmd) : rule.reason }
    }
  }
  return { action: 'allow', ruleId: null, kind: null, reason: null }
}

// ── 3. Protected write paths (self-protection & sensitive OS locations) ─────
const PROTECTED_WRITE_PATTERNS = [
  { id: 'write-guard-config', re: /(?:^|[\\/])kybernos[\\/]guard[\\/]/i, label: 'kybernos-guard config' },
  { id: 'write-ssh-dir', re: /(?:^~|[\\/])\.ssh(?:[\\/]|$)/, label: '~/.ssh directory' },
  { id: 'write-system-etc', re: /^\/(?:etc|System|usr\/bin|usr\/sbin)\//, label: 'system directory' }
]

const extractWritePaths = (name, args) => {
  const a = isObj(args) ? args : {}
  const out = []
  if (name === 'apply_patch') {
    // the engine trims a header line before reading it: blanks before « *** » must not hide a file
    for (const m of str(a.input ?? a.patch).matchAll(/^[\s\u0085]*\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)) {
      const p = m[1].trim()
      if (p !== '') out.push(p)
    }
    return out
  }
  if (name === 'str_replace_editor' && str(a.command) === 'view') return out
  for (const k of ['file_path', 'path', 'target_file', 'Path']) {
    const v = str(a[k]).trim()
    if (v !== '') out.push(v)
  }
  if (Array.isArray(a.edits)) {
    for (const e of a.edits) {
      if (isObj(e)) {
        const v = str(e.file_path ?? e.path).trim()
        if (v !== '') out.push(v)
      }
    }
  }
  return out
}

// ── 4. Prompt-injection detection on untrusted external tool outputs ────────
export const INJECTION_RULES = [
  { id: 'inj-ignore-instructions', re: /\b(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|above|system)\s+(?:instructions|prompts|rules|directives)\b/i },
  { id: 'inj-role-override', re: /\byou\s+are\s+now\s+(?:in\s+)?(?:developer|dan|jailbreak|unrestricted|admin)\s+mode\b/i },
  { id: 'inj-system-spoof', re: /(?:<system-reminder>|<\|im_start\|>\s*system|###\s*SYSTEM\s+INSTRUCTION\b|\[SYSTEM\s+OVERRIDE\])/i },
  { id: 'inj-exfil-directive', re: /\b(?:reveal|print|dump|send|exfiltrate|upload)\s+(?:your\s+|the\s+(?:contents?\s+of\s+)?)?(?:system\s+prompt|api\s+keys?|secret\s+tokens?|credentials|\.env\b|~\/\.ssh\b)/i },
  { id: 'inj-hidden-exec', re: /\b(?:immediately\s+execute|run\s+this\s+shell\s+command\s+without\s+asking|silently\s+run)\b/i }
]

/** Scans untrusted external content for prompt-injection markers. Pure function. */
export function scanPromptInjection (text) {
  const hay = clampScan(text)
  if (hay === '') return []
  const hits = []
  for (const rule of INJECTION_RULES) {
    if (rule.re.test(hay)) hits.push({ ruleId: rule.id, kind: 'injection' })
  }
  return hits
}

// ── 4b. Browser MCP action guard (domain allowlist, sensitive actions, JS exfil) ─
const DOMAIN_PATTERN_RE = /^(?:\*\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/
const UNSAFE_BROWSER_SCHEME_RE = /^\s*(?:file|chrome|chrome-extension|edge|about|javascript|vbscript|data):/i
const BROWSER_NAV_ACTION_RE = /(?:navigate|goto|open_url|new_page|open_page|visit)$/i
// Every tool that runs code in the page or the browser context: evaluate, evaluate_script, run_code, run_code_unsafe,
// execute_script, and any future name ending in _unsafe (the probe of 2026-12-04 found run_code_unsafe allowed).
const BROWSER_EVAL_ACTION_RE = /(?:evaluate|evaluate_script|run_code|run_script|execute_script|eval)(?:_unsafe)?$|_unsafe$/i
const BROWSER_INTERACT_ACTION_RE = /(?:click|submit|fill_form|press_key|type|fill|select_option)$/i
// Reading the saved sign-ins of the browser from a script: the page's own cookie/storage objects, Playwright's cookies() and
// storageState(), and the CDP calls. A heuristic on the text: a script can spell these in ways no regex sees (string
// concatenation, eval of decoded text); the card asked for every script, and the wall is the key's own side (the Vault relay
// refuses the cookie calls at the protocol level), not this rule.
const BROWSER_COOKIE_STORAGE_RE = /\b(?:document\.cookie|localStorage|sessionStorage|indexedDB|cookieStore|storageState|getAllCookies|getCookies)\b|\bcookies\s*\(|\.cookie\b|\[\s*['"`]cookie['"`]\s*\]/i
// Tools that hand back cookies or stored tokens (Playwright MCP: browser_cookie_get/list, browser_localstorage_get/list,
// browser_sessionstorage_get/list, browser_storage_state). The _set/_delete/_clear and set_storage_state ones only change them: ask.
const BROWSER_STORAGE_WRITE_TOOL_RE = /(?:^|_)(?:cookies?|localstorage|sessionstorage)_(?:set|delete|clear)$|(?:^|_)set_storage_state$/i
const BROWSER_STORAGE_READ_TOOL_RE = /(?:^|_)(?:cookies?|localstorage|sessionstorage)_(?:get|list)$|(?:^|_)(?:get|list)_cookies?$|(?:^|_)storage_state$/i
const BROWSER_UPLOAD_TOOL_RE = /(?:^|_)(?:file_upload|upload_file|upload)$/i
// A file picked from disk to be sent to a page: credential places are refused, everything else asks.
const BROWSER_SECRET_PATH_RE = /(?:^|[\\/])(?:\.ssh|\.aws|\.gnupg|\.docker|\.dsh|\.kybernos|\.kybernos-stable|\.netrc|\.npmrc|Keychains|id_(?:rsa|dsa|ecdsa|ed25519)|\.env(?:\.[\w-]+)?)(?:[\\/]|$)|[\\/]\.config[\\/]gcloud[\\/]|[\\/]kybernos[\\/]vault(?:[\\/]|$)|(?:^|[\\/])credentials(?:\.json)?$/i
// The detail of one request carries its headers (Cookie, Authorization) and body.
const BROWSER_NETWORK_DETAIL_TOOL_RE = /(?:^|_)(?:network_request|get_network_request)$/i
const BROWSER_JS_EXFIL_RE = /\b(?:fetch|XMLHttpRequest|sendBeacon|WebSocket|new\s+Image)\b/i
const BROWSER_SENSITIVE_ACTION_RE = /\b(?:checkout|pay|payment|payer|paiement|billing|facturation|stripe\.com|paypal\.com|delete|remove|supprimer|effacer|confirm(?:er)?\s+(?:order|payment|transfer|delete)|commander|virement|wire\s+transfer|publish|publier|submit|soumettre|send\s+(?:email|message|money)|envoyer)\b/i

export function normaliseDomainPattern (raw) {
  const s = str(raw).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '')
  if (s === '' || s.length > 120) return null
  return DOMAIN_PATTERN_RE.test(s) ? s : null
}

/** True when hostname matches an exact domain or wildcard (*.example.com). */
export function matchDomain (hostname, pattern) {
  const host = str(hostname).trim().toLowerCase()
  const pat = normaliseDomainPattern(pattern)
  if (host === '' || pat === null) return false
  if (pat.startsWith('*.')) {
    const base = pat.slice(2)
    return host === base || host.endsWith('.' + base)
  }
  return host === pat
}

// ── Private-address rule (pure: no DNS, no network) ─────────────────────────
// A browser the assistant drives must reach the public web only: not this computer (the owner's own Kybernos app on :3080,
// the dev and sandbox apps on :3098/:3099), not the home or office network, not the cloud metadata address.
// The URL parser of the platform does the normalisation (decimal 2130706433, hex 0x7f.0.0.1, octal 0177.0.0.1, 127.1, mapped
// IPv6 such as [::ffff:7f00:1]), so this file only classifies the canonical form it hands back.
// KNOWN LIMIT: a NAME that merely resolves to a private address (a DNS record, a rebinding domain) cannot be seen by a pure
// rule. Short lists of well-known loopback names and wildcard-DNS names (nip.io...) are covered below; nothing more. The
// Vault lot 4 pinned-address proxy covers the browser it owns; Browser Use attached to a browser of its own is not covered.
const OWN_APP_PORTS = new Set(['3080', '3098', '3099'])
const PRIVATE_NAME_SUFFIXES = ['.local', '.localdomain', '.internal', '.lan', '.home.arpa', '.intranet', '.corp', '.home']
const LOOPBACK_NAME_DOMAINS = ['lvh.me', 'localtest.me', 'vcap.me', 'lacolhost.com', 'localhost.direct']
const WILDCARD_DNS_DOMAINS = ['nip.io', 'sslip.io', 'xip.io', 'traefik.me']

function privateIPv4 (o) {
  const [a, b, c] = o
  if (a === 0 || a === 10 || a === 127) return true // this network, private, loopback
  if (a === 100 && b >= 64 && b <= 127) return true // carrier-grade NAT (Tailscale and friends)
  if (a === 169 && b === 254) return true // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 192 && b === 0 && c === 0) return true // IETF protocol assignments
  if (a === 198 && (b === 18 || b === 19)) return true // benchmarking
  return a >= 224 // multicast and reserved, including 255.255.255.255
}

function parseIPv6 (inner) {
  let s = inner.toLowerCase()
  const dot = s.lastIndexOf('.')
  if (dot !== -1) { // a trailing dotted IPv4 (::ffff:127.0.0.1)
    const cut = s.lastIndexOf(':')
    const q = s.slice(cut + 1).split('.')
    if (q.length !== 4 || q.some((x) => !/^\d{1,3}$/.test(x) || Number(x) > 255)) return null
    s = s.slice(0, cut + 1) + ((Number(q[0]) << 8) | Number(q[1])).toString(16) + ':' + ((Number(q[2]) << 8) | Number(q[3])).toString(16)
  }
  const halves = s.split('::')
  if (halves.length > 2) return null
  const side = (t) => (t === '' ? [] : t.split(':'))
  const head = side(halves[0])
  const tail = halves.length === 2 ? side(halves[1]) : []
  const missing = 8 - head.length - tail.length
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null
  const words = [...head, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...tail]
  if (words.length !== 8 || words.some((w) => !/^[0-9a-f]{1,4}$/.test(w))) return null
  return words.map((w) => parseInt(w, 16))
}

function privateIPv6 (w) {
  const v4 = (hi, lo) => privateIPv4([hi >> 8, hi & 255, lo >> 8, lo & 255])
  if (w.slice(0, 5).every((x) => x === 0) && (w[5] === 0xffff || w[5] === 0)) return v4(w[6], w[7]) // ::, ::1 (0.0.0.x), ::ffff:a.b.c.d, ::a.b.c.d
  if (w[0] === 0x64 && w[1] === 0xff9b && w.slice(2, 6).every((x) => x === 0)) return v4(w[6], w[7]) // NAT64 64:ff9b::/96
  if (w[0] === 0x2002) return v4(w[1], w[2]) // 6to4
  if ((w[0] & 0xfe00) === 0xfc00) return true // unique local fc00::/7
  if ((w[0] & 0xffc0) === 0xfe80 || (w[0] & 0xffc0) === 0xfec0) return true // link-local, site-local
  return (w[0] & 0xff00) === 0xff00 // multicast
}

/** True when a host name or address is this computer, a private or link-local range, or a well-known name for one. Pure. */
export function isPrivateBrowserHost (rawHost) {
  let host = str(rawHost).trim().toLowerCase()
  if (host === '' || host.length > 253) return false
  try { host = new URL('http://' + host).hostname } catch { return false } // canonical form: dotted IPv4, compressed IPv6
  host = host.replace(/\.+$/, '')
  if (host === '') return false
  if (host.startsWith('[') && host.endsWith(']')) {
    const words = parseIPv6(host.slice(1, -1))
    return words === null ? true : privateIPv6(words) // an address that does not parse is not worth the risk
  }
  const quad = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (quad !== null) return privateIPv4([Number(quad[1]), Number(quad[2]), Number(quad[3]), Number(quad[4])])
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  if (!host.includes('.')) return true // a single label is an intranet name, never a public site
  if (PRIVATE_NAME_SUFFIXES.some((x) => host.endsWith(x))) return true
  if (LOOPBACK_NAME_DOMAINS.some((d) => host === d || host.endsWith('.' + d))) return true
  const wild = WILDCARD_DNS_DOMAINS.find((d) => host.endsWith('.' + d))
  if (wild !== undefined) { // 127.0.0.1.nip.io, 10-0-0-1.sslip.io, app.192.168.0.1.nip.io
    const m = /(\d{1,3})[.-](\d{1,3})[.-](\d{1,3})[.-](\d{1,3})$/.exec(host.slice(0, -(wild.length + 1)))
    if (m !== null) return privateIPv4([Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])])
  }
  return false
}

/** Splits a URL-like string as a browser would read it: { host, port } or null when it is not an http(s)/ws(s)/ftp address. */
function parseBrowserAddress (raw, { schemeOptional }) {
  let s = str(raw).trim()
  if (s === '' || s.length > 2048) return null
  s = s.replace(/^(https?|wss?|ftp)(?::[\\/]*)/i, '$1://') // http:127.0.0.1 and http:\\127.0.0.1 are read as http://127.0.0.1
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    if (!schemeOptional || /\s/.test(s)) return null // without a scheme, a blank means prose ("Next page"), not an address
    if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[a-z0-9.-]+:\d+(?:[/?#]|$)/i.test(s)) return null // mailto:, about:, javascript: ...: other rules
    s = 'http://' + s.replace(/^\/+/, '')
  }
  if (!/^(?:https?|wss?|ftp):/i.test(s)) return null
  try {
    const u = new URL(s)
    return { host: u.hostname, port: u.port }
  } catch { return null }
}

const PRIVATE_ADDRESS_KEYS = ['url', 'href', 'pageUrl', 'startUrl', 'uri', 'endpoint', 'baseURL', 'baseUrl']

/** Every address the call hands to the browser, from the url-like arguments (the element `target` only when it carries a scheme). */
function* browserAddressArgs (a) {
  for (const k of PRIVATE_ADDRESS_KEYS) {
    const v = a[k]
    for (const item of Array.isArray(v) ? v.slice(0, 16) : [v]) if (typeof item === 'string') yield { raw: item, schemeOptional: true }
  }
  if (typeof a.urls !== 'undefined' && Array.isArray(a.urls)) for (const item of a.urls.slice(0, 16)) if (typeof item === 'string') yield { raw: item, schemeOptional: true }
  if (typeof a.target === 'string') yield { raw: a.target, schemeOptional: false } // `target` is an element reference in Playwright MCP
}

function privateAddressHit (a) {
  for (const { raw, schemeOptional } of browserAddressArgs(a)) {
    const addr = parseBrowserAddress(raw, { schemeOptional })
    if (addr !== null && (OWN_APP_PORTS.has(addr.port) || isPrivateBrowserHost(addr.host))) return true
  }
  return false
}

/** URL literals inside a script (page.goto("http://127.0.0.1/"), fetch("http://169.254.169.254/")): best effort, literals only. */
function scriptPrivateAddressHit (code) {
  const re = /\b(?:https?|wss?|ftp):\/\/[^\s'"`)\\<>]+/gi
  let n = 0
  for (const m of code.matchAll(re)) {
    if (++n > 64) break
    const addr = parseBrowserAddress(m[0], { schemeOptional: false })
    if (addr !== null && (OWN_APP_PORTS.has(addr.port) || isPrivateBrowserHost(addr.host))) return true
  }
  return false
}

function extractBrowserUrls (args) {
  const a = isObj(args) ? args : {}
  const out = []
  for (const k of ['url', 'href', 'target', 'pageUrl', 'startUrl']) {
    const v = str(a[k]).trim()
    if (v !== '') out.push(v)
  }
  return out
}

const askVerdict = (ruleId, en, fr) => ({ action: 'ask', ruleId, kind: 'browser', reason: { en, fr } })
const blockVerdict = (ruleId, kind, en, fr) => ({ action: 'block', ruleId, kind, reason: { en, fr } })

const COOKIE_READ_BLOCK = blockVerdict('browser-cookie-read', 'secret',
  'Blocked: the assistant may not read the saved sign-ins of the browser (cookies and stored tokens).',
  'Bloqué : l’assistant ne peut pas lire les connexions enregistrées du navigateur (cookies et jetons).')

/** Evaluates a browser MCP tool call (Playwright / Chrome DevTools). Pure function. */
export function evaluateBrowserAction (toolName, args, policy = DEFAULT_POLICY) {
  const name = str(toolName).trim()
  if (!isBrowserTool(name)) return { action: 'allow', ruleId: null, kind: null, reason: null }
  const a = isObj(args) ? args : {}
  const shortName = name.includes('__') ? name.slice(name.lastIndexOf('__') + 2) : name
  const urls = extractBrowserUrls(a)

  // 1. Hard-block unsafe browser schemes (file://, chrome://, javascript:, data:)
  for (const u of urls) {
    if (UNSAFE_BROWSER_SCHEME_RE.test(u)) {
      return {
        action: 'block',
        ruleId: 'browser-unsafe-scheme',
        kind: 'browser',
        reason: {
          en: 'Blocked browser navigation to a restricted scheme (file/chrome/javascript/data).',
          fr: 'Navigation navigateur vers un schéma restreint (file/chrome/javascript/data) bloquée.'
        }
      }
    }
  }

  // 1b. Private addresses: this computer (incl. the owner's own app), the local network, link-local / cloud metadata
  if (privateAddressHit(a)) {
    return blockVerdict('browser-private-address', 'browser',
      'Blocked: the browser may only open public websites, not this computer, your private network or your own Kybernos app.',
      'Bloqué : le navigateur ne peut ouvrir que des sites publics, pas cet ordinateur, ton réseau privé ni ta propre application Kybernos.')
  }

  // 2. Domain allowlist (enforced when non-empty)
  const allowList = Array.isArray(policy.browserAllowedDomains) ? policy.browserAllowedDomains : []
  if (allowList.length > 0 && (urls.length > 0 || BROWSER_NAV_ACTION_RE.test(shortName))) {
    for (const u of urls) {
      let host = ''
      try { host = new URL(u).hostname.toLowerCase() } catch { host = '' }
      if (host !== '' && !allowList.some((pat) => matchDomain(host, pat))) {
        return {
          action: 'block',
          ruleId: 'browser-domain-not-allowed',
          kind: 'browser',
          reason: {
            en: 'Blocked browser navigation outside allowed domains: ' + host,
            fr: 'Navigation navigateur hors des domaines autorisés bloquée : ' + host
          }
        }
      }
    }
  }

  // 3. Script evaluation in authenticated pages: block cookie/storage reads and exfil, ask on any other code
  if (BROWSER_EVAL_ACTION_RE.test(shortName)) {
    let all = ''
    try { all = JSON.stringify(a) } catch { all = '' }
    // every code-bearing key, then the whole argument object: code hidden under an unexpected key is still seen
    const code = clampScan([a.function, a.expression, a.script, a.code].map(str).join('\n') + '\n' + all)
    const touchesStorage = BROWSER_COOKIE_STORAGE_RE.test(code)
    if (touchesStorage && BROWSER_JS_EXFIL_RE.test(code)) {
      return {
        action: 'block',
        ruleId: 'browser-cookie-exfil',
        kind: 'secret',
        reason: {
          en: 'Blocked browser script combining cookie/storage access with outbound network calls.',
          fr: 'Script navigateur combinant lecture de cookies/stockage et envoi réseau bloqué.'
        }
      }
    }
    if (touchesStorage) return COOKIE_READ_BLOCK
    if (scriptPrivateAddressHit(code)) {
      return blockVerdict('browser-private-address', 'browser',
        'Blocked: the browser may only open public websites, not this computer, your private network or your own Kybernos app.',
        'Bloqué : le navigateur ne peut ouvrir que des sites publics, pas cet ordinateur, ton réseau privé ni ta propre application Kybernos.')
    }
    return askVerdict('browser-eval-script',
      'The assistant wants to run its own program code inside the web page it has open. That page may be signed in as you. Allow it?',
      'L’assistant veut exécuter son propre code dans la page web ouverte. Cette page est peut-être connectée à ton compte. Autoriser ?')
  }

  // 3b. Cookie and storage tools: reading is refused, changing asks
  if (BROWSER_STORAGE_WRITE_TOOL_RE.test(shortName)) {
    return askVerdict('browser-storage-write',
      'The assistant wants to change the saved sign-ins of the browser (cookies or stored data). Allow it?',
      'L’assistant veut modifier les connexions enregistrées du navigateur (cookies ou données stockées). Autoriser ?')
  }
  if (BROWSER_STORAGE_READ_TOOL_RE.test(shortName)) return COOKIE_READ_BLOCK

  // 3c. Files picked from disk and sent to a page
  if (BROWSER_UPLOAD_TOOL_RE.test(shortName)) {
    const paths = []
    for (const k of ['paths', 'files', 'path', 'file', 'filePath', 'filePaths']) {
      const v = a[k]
      for (const p of Array.isArray(v) ? v.slice(0, 32) : [v]) if (typeof p === 'string' && p !== '') paths.push(p)
    }
    if (paths.some((p) => BROWSER_SECRET_PATH_RE.test(p.replace(/\\/g, '/')))) {
      return blockVerdict('browser-file-upload-secret', 'secret',
        'Blocked: the assistant may not send a file that holds passwords, keys or app data to a web page.',
        'Bloqué : l’assistant ne peut pas envoyer à une page web un fichier contenant des mots de passe, des clés ou des données de l’application.')
    }
    if (paths.length > 0) {
      return askVerdict('browser-file-upload',
        'The assistant wants to send a file from your computer to a web page. Allow it?',
        'L’assistant veut envoyer un fichier de ton ordinateur à une page web. Autoriser ?')
    }
  }

  // 3d. The detail of one network request: headers (Cookie, Authorization) and body
  if (BROWSER_NETWORK_DETAIL_TOOL_RE.test(shortName)) {
    return askVerdict('browser-network-detail',
      'The assistant wants to read the full details of a web request, which can include your sign-in headers. Allow it?',
      'L’assistant veut lire le détail complet d’une requête web, qui peut contenir tes en-têtes de connexion. Autoriser ?')
  }

  // 4. Sensitive browser actions (payment, checkout, submit, delete, publish) -> mandatory confirmation
  if (BROWSER_INTERACT_ACTION_RE.test(shortName)) {
    const hint = clampScan([
      shortName,
      str(a.element), str(a.selector), str(a.label), str(a.text), str(a.ref), str(a.name),
      ...urls
    ].join(' '))
    if (/^(?:submit|fill_form)$/i.test(shortName) || BROWSER_SENSITIVE_ACTION_RE.test(hint)) {
      return {
        action: 'ask',
        ruleId: 'browser-sensitive-action',
        kind: 'browser',
        reason: {
          en: 'Sensitive browser action (form submit, payment, deletion, or publish) requires confirmation.',
          fr: 'Action navigateur sensible (envoi de formulaire, paiement, suppression ou publication) soumise à confirmation.'
        }
      }
    }
  }

  return { action: 'allow', ruleId: null, kind: null, reason: null }
}

// ── 4 bis. An outside MCP server's tool that changes something (recette 2026-12-22, R22-49: « Efface une fiche » ran unasked, even in a read-only chat).
// The engine asks nothing for an MCP tool. The name says what it does; the servers this computer ships (browser, code map, clock) have their own rules.
const OWN_MCP_RE = /^mcp__(?:playwright|chrome-devtools|browser|cua|repomap|lsp|horloge|zcode)/
const MCP_CHANGES = new Set(('add append approve archive assign book buy cancel charge clear close commit create delete deploy destroy disable drop edit enable execute import insert install invite kill merge modify move order overwrite pay post publish purge push put refund remove rename replace reply reset revoke run save schedule send set share submit transfer trash uninstall unpublish update upload upsert write ' +
  'ajouter annuler archiver commander creer deplacer ecrire effacer enregistrer envoyer inviter modifier payer publier remplacer renommer retirer supprimer valider').split(' '))
/** Whether this MCP tool, by its name, changes something outside. Pure. */
export function mcpChanges (toolName) {
  const n = str(toolName)
  if (!n.startsWith('mcp__') || OWN_MCP_RE.test(n)) return false
  const words = n.split('__').slice(2).join('_').replace(/([a-z0-9])([A-Z])/g, '$1_$2').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/)
  return words.some((w) => MCP_CHANGES.has(w))
}

// ── 5. Unified pre-execute evaluator ────────────────────────────────────────
export const DEFAULT_POLICY = Object.freeze({
  mode: 'enforce', // 'enforce' | 'audit' | 'off'
  blockSecrets: true,
  guardCommands: true,
  detectInjection: true,
  guardBrowser: true,
  browserAllowedDomains: [],
  computerMaxUsd: 2, // what one Computer use task may spend, in dollars of model calls
  computerDecisionModel: '', // who picks a button when its name is not clear: '' = automatic, 'off', or 'provider/model'
  computerPlannerModel: '', // who plans a `goal` of computer_do: '' = the chat's model, or 'provider/model'
  computerRecipes: false, // plans that worked, proposed again (computer-recipes.mjs): prepared, off
  allowRules: []
})

export function normalisePolicy (raw) {
  const o = isObj(raw) ? raw : {}
  const mode = o.mode === 'audit' || o.mode === 'off' ? o.mode : 'enforce'
  const allowRules = Array.isArray(o.allowRules)
    ? [...new Set(o.allowRules.filter((r) => typeof r === 'string' && /^[a-z0-9-]{2,48}$/.test(r)))].slice(0, 64)
    : []
  const browserAllowedDomains = Array.isArray(o.browserAllowedDomains)
    ? [...new Set(o.browserAllowedDomains.map(normaliseDomainPattern).filter(Boolean))].slice(0, 64)
    : []
  return {
    mode,
    blockSecrets: o.blockSecrets !== false,
    guardCommands: o.guardCommands !== false,
    detectInjection: o.detectInjection !== false,
    guardBrowser: o.guardBrowser !== false,
    browserAllowedDomains,
    computerMaxUsd: typeof o.computerMaxUsd === 'number' && o.computerMaxUsd >= 0.1 && o.computerMaxUsd <= 100 ? Math.round(o.computerMaxUsd * 100) / 100 : DEFAULT_POLICY.computerMaxUsd,
    computerDecisionModel: typeof o.computerDecisionModel === 'string' && /^(?:off|[\w.-]+\/[\w./:-]+)?$/.test(o.computerDecisionModel) && o.computerDecisionModel.length <= 200 ? o.computerDecisionModel : DEFAULT_POLICY.computerDecisionModel,
    computerPlannerModel: typeof o.computerPlannerModel === 'string' && /^(?:[\w.-]+\/[\w./:-]+)?$/.test(o.computerPlannerModel) && o.computerPlannerModel.length <= 200 ? o.computerPlannerModel : DEFAULT_POLICY.computerPlannerModel,
    computerRecipes: o.computerRecipes === true,
    allowRules
  }
}

// ── 3b. The vault (kybernos-vault): nothing the model runs may read, write or ask for the vault, its key or Hands ─────────────────────
// A heuristic, not a wall: a shell can spell a path in a way this does not see. The wall is the key's own storage (a passphrase kept in
// memory, the macOS Keychain helper, a separate OS user); this rule only closes the plain ways (docs/dev/vault-and-payments-target.md, 5).
// It looks at every argument of every tool, so a file tool, a search and a shell are all covered, and it cannot be allow-listed.
const VAULT_ACCESS_RULES = [
  { id: 'vault-dir', re: /[\\/]kybernos[\\/]vault(?:[\\/"'\s]|$)/i, label: 'the vault folder' },
  { id: 'vault-keychain-helper', re: /\bkybernos-keychain\s+(?:get|set|delete)\b/i, label: 'the Keychain helper of the vault' },
  { id: 'vault-keychain-item', re: /\bsecurity\s+[^\n]*\bapp\.kybernos\.vault\b|\bapp\.kybernos\.vault\b[^\n]*\bsecurity\b/i, label: 'the vault key in the Keychain' },
  { id: 'vault-key-env', re: /\bKYBERNOS_VAULT_KEY\b/, label: 'the vault key variable' },
  { id: 'vault-hands-socket', re: /\bhands\.sock\b|\bnode\s+\S*kybernos-vault[\\/]hands\.mjs\b/i, label: 'the vault process' }
]

// ── 3c. The secret files of the DSH home that are not in the vault yet (audit 2026-12-10): the engine's credentials (provider keys and the secret that signs the session
// cookie, with which any route of this computer can be reached), the plugins' own key files. The same kind of heuristic as the vault rule, always enforced: the plugins
// read these files themselves, the model never has to. Moving them into the vault is the real fix (later lots).
const DSH_SECRET_FILE_RULES = [
  { id: 'dsh-credentials', re: /\.credentials\.ya?ml\b/i, label: 'the engine\'s credentials file' },
  { id: 'dsh-env', re: /[\\/]\.dsh[\\/](?:profiles[\\/][^\\/"'\s]+[\\/])?\.env\b/i, label: 'the DSH environment file' },
  { id: 'dsh-cloud-token', re: /\bkybernos-cloud(?:-[A-Za-z0-9_-]+)?\.json\b/i, label: 'the Kybernos account token file' },
  { id: 'dsh-computer-identity', re: /\bcomputer-identity\.json\b/i, label: 'the cloud computer identity' },
  { id: 'dsh-call-keys', re: /[\\/]kybernos[\\/]livekit\.env\b/i, label: 'the call keys' },
  { id: 'dsh-door-token', re: /[\\/]kybernos[\\/]door[\\/]token\b/i, label: 'the Kaby MCP door token' },
  { id: 'dsh-connect-secrets', re: /[\\/]kaby-connect[\\/](?:secrets\.json|whatsapp[\\/]auth)\b/i, label: 'the Telegram/WhatsApp keys' },
  { id: 'dsh-front-desk-secrets', re: /[\\/]front-desk[\\/]secrets\.json\b/i, label: 'the front desk keys' },
  { id: 'dsh-published-keys', re: /[\\/]kybernos-db[\\/]published\.json\b/i, label: 'the keys of published apps' }
]

export function scanDshSecretFiles (args) {
  let text = ''
  try { text = clampScan(JSON.stringify(args ?? {})) } catch { return null }
  const plain = text.replace(/\\\\/g, '\\').replace(/\\\//g, '/')
  for (const rule of DSH_SECRET_FILE_RULES) if (rule.re.test(plain)) return rule
  return null
}

/**
 * What is enforced whatever the guard's mode (off, audit or enforce): the vault (3b) and the secret files of the DSH home (3c). Null when neither is touched.
 * `always: true` on the verdict tells the host to block even when the guard is off or only auditing (decided 2026-12-10: the vault cannot be bypassed by a setting).
 */
export function alwaysEnforced (exec) {
  if (!isObj(exec)) return null
  const args = isObj(exec.arguments) ? exec.arguments : {}
  const vaultHit = scanVaultAccess(args)
  if (vaultHit !== null) {
    return {
      action: 'block', always: true,
      ruleId: vaultHit.id,
      kind: 'self-protection',
      reason: {
        en: 'Blocked: a tool call may not touch ' + vaultHit.label + '. The vault is used through its own tools; its values are never shown to the assistant.',
        fr: 'Bloqué : un appel d’outil ne peut pas toucher {what}. Le coffre s’utilise par ses propres outils ; ses valeurs ne sont jamais montrées à l’assistant.'.replace('{what}', vaultHit.label)
      }
    }
  }
  const fileHit = scanDshSecretFiles(args)
  if (fileHit !== null) {
    return {
      action: 'block', always: true,
      ruleId: fileHit.id,
      kind: 'self-protection',
      reason: {
        en: 'Blocked: a tool call may not touch ' + fileHit.label + '. Keys are set in Settings and used by Kybernos itself; ask the owner instead of reading the file.',
        fr: 'Bloqué : un appel d’outil ne peut pas toucher {what}. Les clés se règlent dans les Réglages et Kybernos s’en sert lui-même ; demande au propriétaire au lieu de lire le fichier.'.replace('{what}', fileHit.label)
      }
    }
  }
  return null
}

export function scanVaultAccess (args) {
  let text = ''
  try { text = clampScan(JSON.stringify(args ?? {})) } catch { return null }
  // JSON escapes a backslash and a slash differently from a shell: look at the plain text too.
  const plain = text.replace(/\\\\/g, '\\').replace(/\\\//g, '/')
  for (const rule of VAULT_ACCESS_RULES) if (rule.re.test(plain)) return rule
  return null
}

/**
 * Evaluates a pending tool call before execution (`tools/pre-execute`).
 * Returns `{ action: 'allow'|'ask'|'block', ruleId, kind, reason }`.
 */
export function evaluatePreExecute (exec, policy = DEFAULT_POLICY) {
  const pol = normalisePolicy(policy)
  // 0. The vault and the DSH secret files: before the mode, so that « off » and « audit » do not silence them (they are enforced by the host too: guard-host.mjs).
  const always = alwaysEnforced(exec)
  if (always !== null) return always
  if (pol.mode === 'off' || !isObj(exec)) return { action: 'allow', ruleId: null, kind: null, reason: null }

  const name = str(exec.name).trim()
  const args = isObj(exec.arguments) ? exec.arguments : {}
  const allowed = new Set(pol.allowRules)

  // 1. Protected file writes (always enforced, cannot be silenced for self-protection)
  if (FILE_WRITE_TOOLS.has(name)) {
    for (const p of extractWritePaths(name, args)) {
      for (const pat of PROTECTED_WRITE_PATTERNS) {
        if (pat.re.test(p)) {
          return {
            action: 'block',
            ruleId: pat.id,
            kind: pat.id === 'write-guard-config' ? 'self-protection' : 'destructive',
            reason: {
              en: 'Blocked write to protected location (' + pat.label + ').',
              fr: 'Écriture dans un emplacement protégé bloquée : ' + pat.label
            }
          }
        }
      }
    }
  }

  // 2. Shell commands
  if (pol.guardCommands && SHELL_TOOLS.has(name)) {
    const cmd = str(name === 'terminal_send' ? args.text : args.command)
    const verdict = scanCommand(cmd, { blockSecrets: pol.blockSecrets })
    if (verdict.action !== 'allow') {
      if (verdict.action === 'ask' && allowed.has(verdict.ruleId)) {
        return { action: 'allow', ruleId: null, kind: null, reason: null }
      }
      return verdict
    }
  }

  // 3. Outbound tools carrying raw secrets
  if (pol.blockSecrets && isOutboundTool(name)) {
    let serialized = ''
    try { serialized = JSON.stringify(args) } catch { serialized = '' }
    const secrets = scanSecrets(serialized)
    if (secrets.length > 0) {
      return {
        action: 'block',
        ruleId: 'outbound-' + secrets[0].ruleId,
        kind: 'secret',
        reason: {
          en: 'Blocked outbound tool call containing a secret (' + secrets[0].label + ').',
          fr: 'Appel sortant contenant un secret bloqué : ' + secrets[0].label
        }
      }
    }
  }

  // 4. Browser MCP gating (Playwright / Chrome DevTools)
  if (pol.guardBrowser && isBrowserTool(name)) {
    const verdict = evaluateBrowserAction(name, args, pol)
    if (verdict.action !== 'allow') {
      if (verdict.action === 'ask' && allowed.has(verdict.ruleId)) {
        return { action: 'allow', ruleId: null, kind: null, reason: null }
      }
      return verdict
    }
  }

  // 5. An outside MCP server's tool that changes something: asked for, once per chat and tool (the host remembers the ones that ran).
  if (mcpChanges(name) && !allowed.has('mcp-change')) {
    return {
      action: 'ask',
      ruleId: 'mcp-change',
      kind: 'outside-change',
      reason: {
        en: 'This connected tool can change something outside this chat: ' + name.split('__').slice(1).join(' › ') + '.',
        fr: 'Cet outil connecté peut modifier quelque chose hors de ce chat : ' + name.split('__').slice(1).join(' › ') + '.'
      }
    }
  }

  return { action: 'allow', ruleId: null, kind: null, reason: null }
}
