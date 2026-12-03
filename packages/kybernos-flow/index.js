// ═══════════════════════════════════════════════════════════════════════════
// kybernos-flow — host half: the conversation flow, WITHOUT an engine patch.
//
// Two functions that used to live in the installed DSH packages (rewritten
// silently at every update) live here, as a plugin:
//   1. auto-continue (`auto-continue.mjs`) — resumes the turns cut short by the
//      output-token limit (replaces patch-dsh-auto-continue.mjs);
//   2. queue-move (`queue-move.mjs`) — the `/kybernos/queue-move` route that
//      reorders the waiting queue (replaces patch-dsh-queue-move.mjs); the
//      drag handle is in `client.js`.
// and a safety net: the turn-storm breaker (`turn-storm-breaker.mjs`), which cuts
// a session that fails turn after turn.
//
// The third tweak, the write rights of the Claude Code sub-agent
// (`permissionMode`), needs no code: it is a profile setting.
//
// No `@deepseek-ai/*` import: a plugin linked as `@local/…` cannot resolve them.
// ═══════════════════════════════════════════════════════════════════════════

import { installerAutoContinue } from './auto-continue.mjs'
import { installTurnStormBreaker } from './turn-storm-breaker.mjs'
import { monterRoutes } from './queue-move.mjs'

export const name = 'kybernos-flow'

const dire = (message) => console.log('[kybernos-flow] ' + message)

export function apply (ctx) {
  try {
    installerAutoContinue(ctx)
    dire('auto-continue on (cap KYBERNOS_AUTO_CONTINUE_MAX, default 3)')
  } catch (erreur) {
    dire('auto-continue not installed: ' + String(erreur?.message ?? erreur))
  }

  // A session whose turns keep ending in an error is cut (its queue cleared), so the engine's loop cannot retry the same failure for ever (2026-12-03: 6,791 turns in
  // 17 minutes, then an out-of-memory death of the whole app). KYBERNOS_TURN_STORM_MAX, default 6 in a row within 30 s; 0 = off.
  try {
    installTurnStormBreaker(ctx)
    dire('turn-storm breaker on (KYBERNOS_TURN_STORM_MAX, default 6 failed turns in a row)')
  } catch (erreur) {
    dire('turn-storm breaker not installed: ' + String(erreur?.message ?? erreur))
  }

  const liens = { agents: () => ctx.get('agents'), effect: (fn, etiquette) => ctx.effect(fn, etiquette) }
  const monter = (webServer) => {
    try {
      monterRoutes(webServer, liens)
      dire('route /kybernos/queue-move mounted')
    } catch (erreur) {
      dire('route queue-move not mounted: ' + String(erreur?.message ?? erreur))
    }
  }
  if (ctx.get('webServer') !== undefined) monter(ctx.get('webServer'))
  else ctx.inject(['webServer'], (hote) => monter(hote.webServer))
}
