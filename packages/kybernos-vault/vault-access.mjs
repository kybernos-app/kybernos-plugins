// kybernos-vault — who may use an entry (« allowed for »), who is calling, and how long an owner's yes lasts for that caller. Pure, no engine import, tested over plain objects.
//
// An entry carries an `access` list, kept in clear next to its sites (it is not a secret, the list needs it to draw itself):
//   'chats'            the owner's own chats with Kaby, where no AI Agent Team is active (the default of a new entry, and of every entry saved before the list existed)
//   'team:<id>'        an AI Agent Team (the folder name under <DSH home>/kybers): its lead and its members
//   'workspace:<id>'   a workspace (DSH's own id): when an entry names one or more, it is usable only from those
//
// The rule (decided by the owner on 2026-12-10: narrowest wins, never the union):
//   · a call where one or more teams are active needs `team:<id>` for EVERY active team; a call with no team needs 'chats';
//   · if the entry names workspaces, the call must come from one of them; an entry that names none is not limited by workspace.
//
// Who is calling (`caller`): `{ via, sub, teams, workspace }`.
//   via   'direct'      a chat the owner types in, in the app or the desktop
//         'door'        a task from an outside assistant through the Kaby MCP door (kaby_do)
//         'messaging'   the owner's own Telegram or WhatsApp bot
//         'cloud'       a run on a cloud computer
//         'automation'  a scheduled run (nobody is there: the vault holds every use)
//   sub   true for a sub-agent (a session started under the chat)
//
// How long a yes lasts (the owner's rule, 2026-12-10): in the owner's own chat (direct, no team, not a sub-agent) for the task, as before; for a team in the owner's chat at most one
// hour, and never past the owner's next message; anywhere else (door, Telegram/WhatsApp, cloud, a sub-agent with no team) the card comes back for every use.
// vault_run and a card's automatic payment are for the owner's own chat only.

export const CHATS = 'chats'
export const DEFAULT_ACCESS = Object.freeze([CHATS])
export const MAX_ACCESS = 20
const ID = /^[A-Za-z0-9][A-Za-z0-9 ._:-]{0,119}$/
export const VIAS = Object.freeze(['direct', 'door', 'messaging', 'cloud', 'automation'])
export const TASK_MS = 8 * 60 * 60 * 1000
export const TEAM_MS = 60 * 60 * 1000

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const clip = (s, n = 60) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n)

export class AccessError extends Error {
  constructor (message, code = 'bad_access') { super(message); this.code = code }
}

/** One grant, normalised (team ids are lower case, as the Agent Teams pages write them), or null when it is not one. */
export function grantOf (raw) {
  if (typeof raw !== 'string') return null
  const g = raw.trim()
  if (g === CHATS) return CHATS
  const m = /^(team|workspace):(.+)$/.exec(g)
  if (m === null || !ID.test(m[2])) return null
  return m[1] + ':' + (m[1] === 'team' ? m[2].toLowerCase() : m[2])
}

/** The list to store: distinct grants, at most MAX_ACCESS, at least one that a call can match (a list of workspaces alone would let nobody in). Throws AccessError. */
export function normalizeAccess (raw) {
  if (!Array.isArray(raw)) throw new AccessError('« Allowed for » must be a list.')
  const out = []
  for (const r of raw) {
    const g = grantOf(r)
    if (g === null) throw new AccessError('« Allowed for » holds something that is not « chats », a team or a workspace: ' + clip(r) + '.')
    if (!out.includes(g)) out.push(g)
  }
  if (out.length > MAX_ACCESS) throw new AccessError('At most ' + MAX_ACCESS + ' grants can be given to one entry.', 'too_many_grants')
  if (!out.some((g) => g === CHATS || g.startsWith('team:'))) throw new AccessError('Choose who may use it: your chats, a team, or both.', 'no_grant')
  return out
}

/** The grants of an entry as stored or summarised: an entry saved before the list existed is the owner's chats only. */
export function accessOf (entry) {
  if (!isObj(entry) || !Array.isArray(entry.access)) return [...DEFAULT_ACCESS]
  const list = entry.access.map(grantOf).filter((g) => g !== null)
  return list.length > 0 ? list : [...DEFAULT_ACCESS]
}

/**
 * The grants after one switch of a team's or a workspace's « Coffre » page: `grant` added (`on`) or taken away. `chats` is Kaby's own switch. Taking away the last team of an entry not open to the
 * owner's chats gives it back to them; taking « chats » away from an entry no team may use is refused (the default of an entry), so a switch can never leave an entry nobody may use. Throws AccessError like `normalizeAccess`.
 */
export function switchGrant (access, grant, on) {
  const g = grantOf(grant)
  if (g === null) throw new AccessError('A switch is for « chats », a team or a workspace.', 'bad_access')
  const cur = accessOf({ access })
  let next = on === true ? (cur.includes(g) ? cur : cur.concat([g])) : cur.filter((x) => x !== g)
  if (!next.some((x) => x === CHATS || x.startsWith('team:'))) {
    if (g === CHATS) throw new AccessError('Only your own chats may use this item: open it to a team first, or delete it in Settings › Vault.', 'no_grant')
    next = [CHATS].concat(next)
  }
  return normalizeAccess(next)
}

/** A caller, cleaned: unknown fields become the safe value (an unknown `via` is NOT the owner's chat). */
export function callerOf (raw) {
  if (!isObj(raw)) return null
  const via = VIAS.includes(raw.via) ? raw.via : 'door'
  const teams = (Array.isArray(raw.teams) ? raw.teams : []).filter((t) => typeof t === 'string' && ID.test(t)).map((t) => t.toLowerCase()).slice(0, 8)
  const workspace = typeof raw.workspace === 'string' && ID.test(raw.workspace) ? raw.workspace : null
  return { via, sub: raw.sub === true, teams: [...new Set(teams)], workspace }
}

/** The owner's own chat: typed by them, in the app or the desktop, no team, not a sub-agent. */
export const isOwnChat = (caller) => caller === null || caller === undefined || (caller.via === 'direct' && caller.sub !== true && (caller.teams ?? []).length === 0)

const DENY = {
  team: { en: '“{name}” is not open to the team {teams}. Nothing was used. The owner can open it to this team in Settings › Vault (« Allowed for »).', fr: '« {name} » n’est pas ouvert à l’équipe {teams}. Rien n’a été utilisé. Le propriétaire peut l’ouvrir à cette équipe dans Réglages › Coffre (« Autorisé pour »).' },
  chats: { en: '“{name}” is kept for a team, not for chats with no team. Nothing was used. The owner can change « Allowed for » in Settings › Vault.', fr: '« {name} » est réservé à une équipe, pas aux conversations sans équipe. Rien n’a été utilisé. Le propriétaire peut changer « Autorisé pour » dans Réglages › Coffre.' },
  space: { en: '“{name}” can only be used in its own workspace, not in this one. Nothing was used.', fr: '« {name} » ne peut être utilisé que dans son ou ses espaces de travail, pas dans celui-ci. Rien n’a été utilisé.' },
  spaces: { en: '“{name}” can only be used in its own workspaces, not in this one. Nothing was used.', fr: '« {name} » ne peut être utilisé que dans son ou ses espaces de travail, pas dans celui-ci. Rien n’a été utilisé.' }
}

const QUOTES = { en: ['“', '”'], fr: ['« ', ' »'] }

/** `{ en, fr }` from a dictionary pair: {name} is the entry's name, {teams} the quoted team names. */
function fillPair (pair, { name, teams = [] }) {
  const out = {}
  for (const lang of ['en', 'fr']) {
    const [a, b] = QUOTES[lang]
    out[lang] = pair[lang].replace('{name}', () => name).replace('{teams}', () => teams.map((t) => a + t + b).join(', '))
  }
  return out
}

/**
 * May this caller use this entry? `{ ok: true }` or `{ ok: false, code, reason: { en, fr } }`. A caller of null is the old host (no caller known): it is treated as the
 * owner's chat, so that an older host keeps working; every host of this version sends one.
 */
export function allows (entry, caller, teamName = (id) => id) {
  if (entry?.kind === 's3' && (caller?.via !== 'direct' || caller.sub !== false || !Array.isArray(caller.teams) || caller.teams.length !== 0 || !Array.isArray(entry.access) || entry.access.length !== 1 || entry.access[0] !== CHATS)) {
    return { ok: false, code: 'own_chat_only', reason: { en: 'S3 is for your own chat only.', fr: 'S3 est réservé à ta propre conversation.' } }
  }
  if (caller === null || caller === undefined) return { ok: true }
  const access = accessOf(entry)
  const name = clip(entry?.name, 80)
  if (caller.teams.length > 0) {
    const missing = caller.teams.filter((t) => !access.includes('team:' + t))
    if (missing.length > 0) {
      return {
        ok: false, code: 'not_allowed_for_team',
        reason: fillPair(DENY.team, { name, teams: missing.map((t) => clip(teamName(t), 40)) })
      }
    }
  } else if (!access.includes(CHATS)) {
    return {
      ok: false, code: 'not_allowed_for_chats',
      reason: fillPair(DENY.chats, { name })
    }
  }
  const spaces = access.filter((g) => g.startsWith('workspace:')).map((g) => g.slice('workspace:'.length))
  if (spaces.length > 0 && (caller.workspace === null || !spaces.includes(caller.workspace))) {
    return {
      ok: false, code: 'not_allowed_in_workspace',
      reason: fillPair(spaces.length > 1 ? DENY.spaces : DENY.space, { name })
    }
  }
  return { ok: true }
}

/** How long a yes of the owner is reused for this caller, in ms: 0 means « ask again for every use ». */
export function reuseMs (caller) {
  if (isOwnChat(caller)) return TASK_MS
  if (caller.via === 'direct' && caller.teams.length > 0) return TEAM_MS
  return 0
}

/** The part of an approval key that says who was asked about: a yes for Kaby is not a yes for a team, nor one team's for another's. */
export const callerKey = (caller) => (isOwnChat(caller) ? 'own' : caller.via + (caller.sub ? '+sub' : '') + (caller.teams.length > 0 ? '|team:' + caller.teams.join(',') : ''))

const VIA_TEXT = {
  direct: { en: 'your chat', fr: 'ta conversation' },
  door: { en: 'an outside assistant (Kaby MCP)', fr: 'un assistant extérieur (Kaby MCP)' },
  messaging: { en: 'your Telegram or WhatsApp', fr: 'ton Telegram ou ton WhatsApp' },
  cloud: { en: 'a cloud computer', fr: 'un ordinateur cloud' },
  automation: { en: 'an automation', fr: 'une automatisation' }
}

/** `{ en, fr }`: one line for the card, saying who asks. Null for the owner's own chat (the card is the one it always was). */
export function askedBy (caller, teamName = (id) => id) {
  if (isOwnChat(caller)) return null
  const via = VIA_TEXT[caller.via] ?? VIA_TEXT.door
  const teams = caller.teams.map((t) => '“' + clip(teamName(t), 60) + '”')
  const who = teams.length > 0
    ? { en: 'the team ' + teams.join(', ') + ', from ' + via.en, fr: 'l’équipe ' + teams.join(', ') + ', depuis ' + via.fr }
    : caller.sub ? { en: 'a sub-agent, from ' + via.en, fr: 'un sous-agent, depuis ' + via.fr } : { en: via.en, fr: via.fr }
  return { en: '  Asked by: ' + who.en, fr: '  Demandé par : ' + who.fr }
}

/** `{ en, fr }`: the « Lasts » line of the card for this caller. */
export function lastsText (caller, own) {
  const ms = reuseMs(caller)
  if (ms === TASK_MS) return own
  if (ms === TEAM_MS) return { en: '  Lasts: this team, this site, at most one hour and until your next message', fr: '  Durée : cette équipe, ce site, une heure au plus et jusqu’à ton prochain message' }
  return { en: '  Lasts: this use only (you are asked again next time)', fr: '  Durée : cette utilisation seulement (on te redemandera la prochaine fois)' }
}

/** A short label of the caller for the activity log (no value, no personal text). */
export const callerLabel = (caller) => (caller === null || caller === undefined ? null : clip(caller.via + (caller.sub ? '+sub' : '') + (caller.teams.length > 0 ? ' team:' + caller.teams.join(',') : '') + (caller.workspace !== null ? ' ws:' + caller.workspace : ''), 200))
