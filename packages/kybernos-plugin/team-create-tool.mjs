// Agent tool `kybernos_create_team` (skill `ai-team-creator`, the « Create an AI Agent Team with Kybernos » button of the Agent Teams page): the chat makes an Agent
// Team through the very function the « New team » screen uses (createKyber: the id rule, the person's default model for a role that names none, validation, the UI
// sidecar), written into the person's own folder (`home: true`). The route /kybernos/create stays the page's alone (strict origin + DSH's signed session), so an agent
// never reaches it by curl.
//
// Registered through the plugin seam `ctx.inject(['tools'])`, like every other agent tool of this plugin. It used to be registered on a `harness` global that the
// engine does not give a plugin: the tool was never there, and the guided chat answered « unknown tool kybernos_create_team » after a good interview
// (golden recette 2026-12-09, H.13).

const TEXT = (text) => [{ type: 'text', text }]

/** A list the model may send as a JSON text (« "[{…}]" ») when it is unsure of the schema: read it as the list it means, anything else as nothing. */
export const listOf = (value) => {
  if (Array.isArray(value)) return value
  if (typeof value !== 'string' || value.trim() === '') return undefined
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : undefined } catch (e) { return undefined }
}

/** What a chat made starts paused (kybernos-cloud, agent-limits.mjs), when that bundle is there. */
const startsPaused = (id) => { try { return globalThis[Symbol.for('kybernos.agentLimits')]?.born?.(id) === true } catch (e) { return false } }

/** The tool as a literal the registry accepts. `createKyber(args)` is the host's own function; it answers `{ ok, id, path }` or `{ ok: false, error }`. */
export const teamCreateTool = (createKyber) => ({
  name: 'kybernos_create_team',
  description: 'Creates an AI Agent Team (a kyber) in the person\'s own folder, as the « New team » screen does. Call it ONLY after the person said yes to the proposal (name, mission, roles). A role without provider and model runs on the person\'s default model: do not invent one.',
  parameters: {
    type: 'object',
    additionalProperties: false,
    properties: {
      name: { type: 'string', description: 'The team\'s name, 60 characters at most.' },
      mission: { type: 'string', description: 'What the team must produce, and when it is done.' },
      roles: {
        type: 'array',
        description: 'One object per role. A one-role team is a valid team.',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'A short id, for example "writer".' },
            role: { type: 'string', description: 'lead, doer, checker…' },
            prompt: { type: 'string', description: 'The role\'s instructions.' },
            provider: { type: 'string', description: 'Only if the person asked for one.' },
            model: { type: 'string', description: 'Only if the person asked for one.' }
          },
          required: ['id', 'prompt']
        }
      },
      category: { type: 'string', description: 'A category shown on the card (optional).' },
      tags: { type: 'array', items: { type: 'string' }, description: 'Up to ten tags (optional).' }
    },
    required: ['name', 'mission', 'roles']
  },
  output: {
    schema: { type: 'object' },
    render: (args, value) => TEXT(value !== null && typeof value === 'object' && value.ok === true
      ? 'AI Agent Team created: ' + String(value.id) + '. It is on the AI Agents page.' + (value.paused === true ? ' It is paused: tell the person to read it there and to start it when they are ready. You cannot start it.' : '')
      : 'AI Agent Team not created: ' + String(value !== null && typeof value === 'object' ? value.error : 'unknown error'))
  },
  async execute (args) {
    const a = args !== null && typeof args === 'object' ? args : {}
    const roles = listOf(a.roles)
    if (roles === undefined || roles.length === 0) return { ok: false, error: 'roles: give at least one role, as a list of { id, role, prompt }' }
    const tags = listOf(a.tags)
    try {
      const made = await createKyber({ name: a.name, mission: a.mission, roles, home: true, ui: { name: a.name, category: a.category, tags } })
      return made !== null && typeof made === 'object' && made.ok === true ? { ok: true, id: made.id, path: made.path, ...(startsPaused(made.id) ? { paused: true } : {}) } : { ok: false, error: String(made !== null && typeof made === 'object' ? made.error : 'no answer') }
    } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
  }
})

/** Mounts the tool. Guarded: a missing seam drops the tool only (a bundle never stops DSH from starting), and says so in the log. */
export function mountTeamCreateTool (ctx, createKyber, log = () => {}) {
  try {
    ctx.inject(['tools'], (scope) => {
      if (scope === null || typeof scope !== 'object' || scope.tools === undefined || typeof scope.tools.register !== 'function') return
      scope.tools.register(teamCreateTool(createKyber))
    })
  } catch (e) { log('create_team tool not mounted: ' + String((e && e.message) || e)) }
}
