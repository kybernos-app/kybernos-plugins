// Pure state of the first-run onboarding (~/.dsh/kybernos/onboarding.json).
//
// No I/O here: index.js reads and writes the file and hands the parsed object to these
// functions, so the rules below can be tested without a host.
//
// The version stays at 1 on purpose: the page opens the wizard when `completed` is false
// OR the stored version differs from the served one, so raising it would reopen the
// wizard for every existing user. New facts go in new fields instead; an older file
// simply reads them as null.

export const ONBOARDING_VERSION = 1

/** How the person chose to power the agents. `later` = left the step without choosing. */
export const MODEL_CHOICES = ['cloud', 'key', 'local', 'later']

const TEXT_MAX = 60
const LANG_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/

/** A trimmed non-empty string, cut to `max` characters, or null. */
const text = (value, max = TEXT_MAX) => {
  if (typeof value !== 'string') return null
  const clean = value.trim()
  return clean === '' ? null : Array.from(clean).slice(0, max).join('')
}

/** A language tag such as `en`, `fr`, `pt-BR`, or null. */
const lang = (value) => {
  const clean = text(value, 12)
  return clean !== null && LANG_RE.test(clean) ? clean : null
}

/** An id the cloud memory handed back (opaque, printable, short), or null. */
const memoryId = (value) => {
  const clean = text(value, 80)
  return clean !== null && /^[\x21-\x7e]+$/.test(clean) ? clean : null
}

/** The goals ticked in the wizard (ids of a domain pack): valid ids only, each once, at most GOALS_MAX. */
export const GOALS_MAX = 12
const GOAL_RE = /^[a-z][a-z0-9-]{1,23}$/
const goalList = (value) => (Array.isArray(value)
  ? [...new Set(value.filter((g) => typeof g === 'string' && GOAL_RE.test(g)))].slice(0, GOALS_MAX)
  : [])

/** How much the agents may do alone (the « agents » step): the three presets of the wizard, or null. */
export const AGENT_PRESETS = ['prudent', 'balanced', 'auto']
const agentPreset = (value) => (typeof value === 'string' && AGENT_PRESETS.indexOf(value) >= 0 ? value : null)

/**
 * The style preset the wizard starts from: the id of one preset of the style layer, never its settings (Settings › Style has the last word), or null.
 * The existence of the id is the style layer's business: a preset the person deleted must not make this file unreadable.
 */
const THEME_RE = /^[a-z0-9][a-z0-9-]{0,39}$/
const themeId = (value) => (typeof value === 'string' && THEME_RE.test(value) ? value : null)

/**
 * What the person typed about themselves (the « about you » step): a website, a social profile and a free word, each optional and bounded.
 * It stays in this local file and is never part of what GET answers (DSH before 0.2.3 serves that route before its own sign-in).
 */
export const ABOUT_MAX = { site: 200, profile: 200, words: 600 }
const line = (value, max) => {
  if (typeof value !== 'string') return null
  const clean = value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()
  return clean === '' ? null : Array.from(clean).slice(0, max).join('')
}
const aboutOf = (value) => {
  if (value === null || typeof value !== 'object') return null
  const out = { site: line(value.site, ABOUT_MAX.site), profile: line(value.profile, ABOUT_MAX.profile), words: line(value.words, ABOUT_MAX.words) }
  return out.site === null && out.profile === null && out.words === null ? null : out
}

/**
 * The goals the person wrote in their own words (the « something else » field of the goals step): a few short lines, no ready-made kit behind them. Like `about`, they are
 * personal text: kept in this local file, returned only to the wizard's own page, never part of the public view.
 */
export const OWN_GOALS_MAX = 6
export const OWN_GOAL_CHARS = 60
const ownGoalList = (value) => {
  if (!Array.isArray(value)) return []
  const out = []
  for (const v of value) {
    const g = line(typeof v === 'string' ? v.replace(/\s+/g, ' ') : v, OWN_GOAL_CHARS)
    if (g !== null && out.every((x) => x.toLowerCase() !== g.toLowerCase())) out.push(g)
    if (out.length >= OWN_GOALS_MAX) break
  }
  return out
}

/** The goals the person wrote themselves, as stored: for the wizard's own replay, never for the public view. */
export const ownGoalsView = (state) => ownGoalList(state !== null && typeof state === 'object' ? state.customGoals : null)

/** What the person said about themselves, as stored (null when nothing): for the wizard's own replay, never for the public view. */
export const aboutView = (state) => aboutOf(state !== null && typeof state === 'object' ? state.about : null)

/**
 * The field the person wrote when none of the packs fits (« Architecture »): their own words, one short line. Like `about`, it is personal text:
 * kept in this local file, returned only to the wizard's own page, never part of the public view.
 */
export const CUSTOM_FIELD_MAX = 60
const customFieldOf = (value) => line(typeof value === 'string' ? value.replace(/\s+/g, ' ') : value, CUSTOM_FIELD_MAX)
export const customFieldView = (state) => customFieldOf(state !== null && typeof state === 'object' ? state.customField : null)

/**
 * The working instruction of the field (`ai.guidance` of the pack) as the person left it: null = the pack's own text, '' = removed,
 * a string = their own words. At most GUIDANCE_MAX characters.
 */
export const GUIDANCE_MAX = 600
const guidanceOf = (value) => {
  if (typeof value !== 'string') return null
  const clean = value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()
  return Array.from(clean).slice(0, GUIDANCE_MAX).join('')
}
export const guidanceChoice = (state) => guidanceOf(state !== null && typeof state === 'object' ? state.guidance : null)
/** Has this person finished the first run once (today or before)? */
export const hasFinished = (state) => state !== null && typeof state === 'object' && (state.completedOnce === true || state.completed === true)
/** The instruction the system prompt carries: the person's choice, else the pack's text, else nothing. Nothing before the first run is finished. */
export const guidanceText = (state, pack) => {
  if (hasFinished(state) !== true) return ''
  const own = guidanceChoice(state)
  if (own !== null) return own
  return pack !== null && pack !== undefined && pack.ai !== null && typeof pack.ai === 'object' && typeof pack.ai.guidance === 'string' ? pack.ai.guidance : ''
}
export const setGuidance = (state, body) => {
  const input = body !== null && typeof body === 'object' ? body : {}
  return { ...state, guidance: input.guidance === null ? null : guidanceOf(input.guidance) }
}

/** « Tell Kaby about you », after the first answer: only that answer moves. */
export const setAbout = (state, body) => {
  const input = body !== null && typeof body === 'object' ? body : {}
  return { ...state, about: aboutOf(input.about) }
}

/** « Who is it for? »: `me`, `team` or null. */
export const audienceOf = (value) => (value === 'me' || value === 'team' ? value : null)

/** A model choice from MODEL_CHOICES, or null. */
const modelChoice = (value) => (typeof value === 'string' && MODEL_CHOICES.indexOf(value) >= 0 ? value : null)

/** The file a fresh install starts from. */
export const defaultState = (now = new Date()) => ({
  version: ONBOARDING_VERSION,
  completed: false,
  installedAt: now.toISOString(),
  completedAt: null,
  profil: null,
  uiMode: null,
  audience: null,
  model: null,
  lang: null,
  memoryId: null,
  goals: [],
  customGoals: [],
  agents: null,
  theme: null,
  about: null,
  customField: null,
  guidance: null,
  completedOnce: false,
})

/** What GET answers: the completion flag already folds the version in. */
export const publicView = (state) => ({
  completed: state.completed === true && state.version === ONBOARDING_VERSION,
  version: ONBOARDING_VERSION,
  installedAt: state.installedAt || null,
  completedAt: state.completedAt || null,
  profil: state.profil || null,
  uiMode: state.uiMode || null,
  model: modelChoice(state.model),
  lang: lang(state.lang),
  memoryId: memoryId(state.memoryId),
  goals: goalList(state.goals),
  agents: agentPreset(state.agents),
  theme: themeId(state.theme),
})

/** The person went through (or left) the wizard: record the choices, stamp the date. */
export const complete = (state, body, now = new Date()) => {
  const input = body !== null && typeof body === 'object' ? body : {}
  return {
    ...state,
    version: ONBOARDING_VERSION,
    completed: true,
    completedAt: now.toISOString(),
    // True once the person has been through the first run, and it stays so after « Replay »: who is « new » (the starting model, the splash).
    completedOnce: true,
    // The field in the person's own words: sent with every completion (null clears it); a client that sends none keeps the saved one.
    customField: input.customField !== undefined ? customFieldOf(input.customField) : customFieldOf(state.customField),
    profil: text(input.profil),
    uiMode: text(input.uiMode),
    // « Who is it for? » (owner, 2026-12-03): `me`, `team`, or null when the person did not say; a client that sends nothing keeps the saved answer.
    audience: input.audience !== undefined ? audienceOf(input.audience) : audienceOf(state.audience),
    model: modelChoice(input.model),
    lang: lang(input.lang),
    // The memory the wizard wrote about the profession: kept across replays so a replay updates it instead of adding another.
    memoryId: memoryId(input.memoryId) || memoryId(state.memoryId),
    // `profil` is the domain (an id of domains/*.json) and `goals` the ones ticked; a client that sends no `goals` keeps the saved ones.
    goals: Array.isArray(input.goals) ? goalList(input.goals) : goalList(state.goals),
    // The goals the person wrote in their own words; a client that sends none keeps the saved ones.
    customGoals: Array.isArray(input.customGoals) ? ownGoalList(input.customGoals) : ownGoalList(state.customGoals),
    // The autonomy the person picked for the agents, and what they said about themselves; a client that sends neither keeps what is saved.
    agents: agentPreset(input.agents) || agentPreset(state.agents),
    // The style preset the wizard started from: a client that sends no theme keeps the saved one, and removing it is Settings › Style's business.
    theme: themeId(input.theme) || themeId(state.theme),
    about: input.about !== undefined ? aboutOf(input.about) : aboutOf(state.about),
  }
}

/** A new domain and goals chosen later (the starter kit opened on its own): only those two answers move, the wizard's completion is left as it is. */
export const chooseDomain = (state, body) => {
  const input = body !== null && typeof body === 'object' ? body : {}
  return { ...state, profil: text(input.profil), goals: goalList(input.goals) }
}

/** « Replay onboarding » in Settings: the next page load opens the wizard again. The old answers stay. */
export const replay = (state) => ({ ...state, completed: false, completedAt: null, completedOnce: state.completedOnce === true || state.completed === true })
