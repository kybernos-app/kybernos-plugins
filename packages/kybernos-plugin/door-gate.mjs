// What a task that came in through the local door (kybernos-door: an outside assistant on this computer) may do. Pure: a tool name and its arguments in, a verdict out.
//
// Such a task stays with Kaby and in its folder. The engine's sandbox already holds the writes of its commands and file tools in the session's directory (Workspace Write), and the file tools of
// the Kybernos bundles take paths inside it only. The rest is decided here, by name:
//   deny  what would hand the work to a program that sandbox does not hold (an outside worker), or move the folder itself;
//   ask   what by nature leaves the folder or the computer: a card waits for the person on the Kybernos screen.
// Everything else goes on as in any « ask first » chat (MCP tools have their own by-name gate in index.js).
//
// A closed list: a tool added to Kybernos or to the engine that acts outside the folder has to be added here.

/** Kaby's own sub-agents (the engine's in-process ones): their calls are gated as the task's. Every other `subagent_*` tool is an outside worker (Claude Code, Codex, Antigravity, …). */
const OWN_AGENTS = new Set(['subagent', 'subagent_fork', 'subagent_spawn'])
const MOVES = new Set(['enter_worktree', 'exit_worktree'])
/** `dashboard_share` actions that publish nothing and take nothing down. Any other, a new one included, is asked. */
const SHARE_QUIET = new Set(['check', 'file', 'list'])

export const REFUSED_WORKER = 'This task came in from an outside assistant: it stays with Kaby. Outside workers (Claude Code, Codex, Antigravity and the like) are not available in it. Do the work yourself, with your own tools, in the working folder.'
export const REFUSED_MOVE = 'This task came in from an outside assistant: it stays in its own folder. Do the work there.'

// The words that finish « it wants to … », French first.
const SHARE = ['partager ou retirer un tableau de bord en ligne', 'share a dashboard online, or take it down']
const CLOUD = ['confier du travail à ton ordinateur cloud', 'hand work to your cloud computer']
const SCRIPT = ['lancer un script que le dossier de la tâche ne retient pas', 'run a script that the task folder does not hold in']
const SHOP = ['modifier ta boutique', 'change your shop']
const LATER = ['programmer un travail qui se lancera plus tard', 'plan work that runs later']
const PHONE_USB = ['agir sur ton téléphone Android branché en USB', 'act on your Android phone connected over USB']
const ASKED = new Map([
  ['relancer_dsh', ['redémarrer Kybernos', 'restart Kybernos']],
  ['plugin_manager', ['changer les plugins de Kybernos', 'change the plugins of Kybernos']],
  ['site_publish', ['mettre une page en ligne', 'put a page online']],
  ['site_remove', ['retirer une page en ligne', 'take a page offline']],
  ['cua', ['agir sur cet ordinateur (souris, clavier, fenêtres)', 'act on this computer (mouse, keyboard, windows)']],
  ['cua_run_code', ['lancer un programme qui peut agir sur tout cet ordinateur', 'run a program that can act on this whole computer']],
  ['connections_execute', ['agir sur une application connectée', 'act on a connected app']],
  ['cloud_computer_task', CLOUD], ['computer_task', CLOUD], ['computer_exec', CLOUD], ['computer_write', CLOUD],
  ['workflow', SCRIPT], ['bash_local', SCRIPT],
  // Not in the door's preset; asked all the same for a task that had to be opened with the person's own preset.
  ['schedule_create', LATER], ['schedule_edit', LATER],
  ['shop_connect', SHOP], ['shop_define', SHOP], ['shop_photo', SHOP], ['shop_stock', SHOP], ['shop_terms_save', SHOP],
  ['android_install', PHONE_USB], ['android_app', PHONE_USB], ['android_interact', PHONE_USB], ['android_shell', PHONE_USB],
])

const argsOf = (a) => {
  if (typeof a !== 'string') return a !== null && typeof a === 'object' ? a : null
  try { return argsOf(JSON.parse(a) ?? null) } catch (e) { return null }
}

/** `null`: go on. `{ deny }`: refused, in the words the model reads. `{ ask: { fr, en } }`: the person decides. */
export function doorVerdict (toolName, args) {
  const name = String(toolName ?? '').trim()
  if ((name === 'subagent' || name.startsWith('subagent_')) && OWN_AGENTS.has(name) === false) return { deny: REFUSED_WORKER }
  if (MOVES.has(name) === true) return { deny: REFUSED_MOVE }
  if (name === 'dashboard_share') {
    const a = argsOf(args)
    const action = a === null ? '' : String(a.action ?? 'check')
    return SHARE_QUIET.has(action) === true ? null : { ask: { fr: SHARE[0], en: SHARE[1] } }
  }
  const words = ASKED.get(name)
  return words === undefined ? null : { ask: { fr: words[0], en: words[1] } }
}
