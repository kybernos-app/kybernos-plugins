// Pure rules for retiring the old OpenCode free gateway (owner decision 2026-12-07): no I/O, index.js reads and writes.

/** The provider route the old gateway wrote into `llm-pi-ai`. */
export const OLD_ROUTE = 'opencode-free'

/** 'retire' when an earlier version wired the route and it was not retired yet; 'nothing' otherwise (never wired, no marker, done). Pure. */
export const retireDecision = (state) => {
  if (state === null || typeof state !== 'object') return 'nothing'
  if (state.retired === true) return 'nothing'
  return state.wired === true ? 'retire' : 'nothing'
}

/** The marker once the route is gone: not wired, retired, with the date. Pure. */
export const retiredState = (state, now) => ({
  ...(state !== null && typeof state === 'object' ? state : {}),
  wired: false,
  retired: true,
  retiredAt: (now instanceof Date ? now : new Date()).toISOString(),
})
