// ── Kybernos Cloud — pairing by device code + profile + catalogue (half host) ─
//
// This half does three things:
//   1. talk to the API of the active Kybernos server (the NEW default server: BUILTIN_API in server-profile.mjs);
//   2. keep the device secret OUT of the browser and OUT of the repo, in
//      <DSH home>/kybernos-cloud.json (~/.dsh by default, mode 0600) ;
//   3. when the user is signed in, AUTOMATICALLY import the model catalogue
//      of the Kybernos LiteLLM proxy (glm, deepseek…) into the harness:
//      `kybernos` provider route in settings.yaml + KYBERNOS_API_KEY credential.
//
// It knows NEITHER a password NOR a Supabase key. The user authenticates
// in THEIR browser, on the activation page served by Kybernos (device
// code flow, RFC 8628); this plugin then stores only the opaque `kys-…`
// minted at the claim — the same kind of token as a web session, revocable from
// the Kybernos app (Security → Sessions).
//
// Route contract (all same-origin, never exposed to the network):
//   POST /kybernos-cloud/start         → creates a pairing request
//   POST /kybernos-cloud/poll          → request state / token claim
//   GET  /kybernos-cloud/status        → local state, no network
//   POST /kybernos-cloud/refresh       → refreshes the profile from the API
//   POST /kybernos-cloud/disconnect    → revokes on the server + forgets the local state
//                                         (+ removes the imported catalogue)
//   GET  /kybernos-cloud/models        → detail of the imported catalogue
//   POST /kybernos-cloud/models/sync   → resynchronises the catalogue now
//   GET  /kybernos-cloud/artifacts     → the artifacts pushed (?limit=)
//   POST /kybernos-cloud/artifacts/push    → pushes an artifact (idempotent)
//   POST /kybernos-cloud/artifacts/detail  → detail + signed URL {id}
//
// The artifact routes (phase A) are the only path by which an artifact
// of the local chat reaches the app's store (`kybernos.artifacts` — the table
// where the `kybernos-chat` EF already writes). The token never leaves this module.
//
// Invariant: the `token` is NEVER returned to the client, never logged. The
// client only sees `publicState()` (profile, workspaces, state, summary of the
// catalogue). The subscription (glm, deepseek… available depending on the plan) is
// applied by the proxy on every request — this plugin filters nothing.
import { AsyncLocalStorage } from 'node:async_hooks'
import { createRequire } from 'node:module'
import { execFileSync, spawn } from 'node:child_process'
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import * as fsPromises from 'node:fs/promises'
import { appendFileSync, chmodSync, closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { homedir, hostname, platform } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { lireCatalogue, resoudreItem, slugSur, ymlDuKyber, verdictInstallation } from './marketplace-kyber.mjs'
import { sharingFailure, asSharingPage, asSubmission, asCommunityItem, shareBody, isShareId, SHARE_KINDS } from './sharing.mjs'
import { rank as rankByRelevance, tokens as relevanceTokens } from './relevance.mjs'
import { teamDeny } from './team-tools.mjs'
import { mountBusinessReport } from './business-report.mjs'
import { findDuplicateGroups, unclearPairs, likeness, negates, numbersOf } from './dedupe.mjs'
import { TEAM_CHUNK_NAME, TEAM_CHUNK_ORDER, TEAM_TUNING, teamWorkspace, displayName, asTeamLesson, teamFailure, teamPlan, renderTeamChunk, applicable } from './team-lessons.mjs'
import { teamSkillsBase, isSkillId, teamSkillsFailure, asTeamSkill, hiddenPlaceOf } from './team-skills.mjs'
import { createSkillCatalogue, CATALOGUE_SEAM, CATALOGUE_TUNING } from './skill-catalogue.mjs'
import { teamAutomationsBase, isAutomationId, teamAutomationsFailure, asTeamAutomation, asTeamAutomationsPage, teamAutomationShape, definitionOf, versionOf, accessEntry, TEAM_AUTOMATION_LIMITS, TEAM_AUTOMATION_VIEWS } from './team-automations.mjs'
import { cleanCloudStream } from './cloud-unavailable.mjs'
import { createConnections } from './connections-host.mjs'
import { normalizeTidySettings, patchTidySettings, tidyDue, tidyNext, pickAuto, AUTO_MAX_BRAIN_MERGES, autoRequest, removalChunks, readStudyChoice, brainGroups, askModel, brainPrompt, parseVerdicts, BRAIN_BATCH, BRAIN_TIMEOUT_MS } from './tidy.mjs'
import { zstdDecompressSync } from 'node:zlib'
import { activeServer, stateFileName, llmBase, publicProfile } from './server-profile.mjs'
import { agentsFile, readInstructions, writeInstructions } from './instructions.mjs'
import { createKybyRoutes, pairingSupport } from './kyby.mjs'
import { computersOf } from './computers-view.mjs'
import { createFleetReader } from './computer-fleet.mjs'
import { createFleetControl } from './fleet-control.mjs'
import { createFleetProvision } from './fleet-create.mjs'
import { createFleetAccess } from './fleet-access.mjs'
import { createFleetMaintenance } from './fleet-maintenance.mjs'
import { createFleetGpu } from './fleet-gpu.mjs'
import { createFleetSpending } from './fleet-spending.mjs'
import { createComputerSettings } from './computer-settings.mjs'
import { createComputerUpdate } from './computer-update.mjs'
import { createDoorSessions } from './door-sessions.mjs'
import { createMissionTransfer } from './mission-transfer.mjs'
import { createCloudTasks } from './cloud-tasks.mjs'
import { TEAM_ID, cloudRoles, leadLines, missingTeamOf, packTeam, readTeam } from './team-pack.mjs'
import { createComputerTurn, createComputerAsks, cloudComputerTaskTool, isPaidPlan, sheetFilesFolder, computerChoiceOf, storedComputerChoice, nextComputerChoice, choiceInWorkspace, renderComputerPrompt } from './computer-turn.mjs'
import { mountWorkspaceRequestHeaders } from './workspace-request-headers.mjs'
import { stopTurn } from './turn-stop.mjs'
import { createPublish } from './computers-publish.mjs'
import { createSetupHost } from './setup-host.mjs'
import { createOutboundApprovals } from './outbound-approvals.mjs'
import { approvalDoorGate, fromAnotherSite } from './approval-guard.mjs'
import { computersSource, connectorsSource, createApprovalsThread, register as approvalsRegister, sendsSource } from './approvals-thread.mjs'
import { createEmailSignIn } from './signin-email.mjs'
import { createSubscription } from './subscription.mjs'
import { createPayments } from './pay.mjs'
import { identityOf } from './computer-identity.mjs'
import { lireSecretSession, writeGuard } from './session-guard.mjs'
import { createRecetteGate } from './recette-gate.mjs'
import { createMandateStore } from './kyby-mandate-store.mjs'
import { shellIsReadOnly } from './turn-gate-rules.mjs'
import { createConnectorAsks } from './connector-ask.mjs'
import { createAgentLimits } from './agent-limits.mjs'
import { createAgentMachines } from './agent-machines.mjs'
import { createAnswerLedger } from './answer-ledger.mjs'
import { LIMITS_SEAM, createLimitsHost, jsonFile, stopWorker } from './agent-limits-host.mjs'
import { createAppGate, createAppRules, usesOf } from './app-rules.mjs'
import { createUntrustedChats, isSafeReadTool, riskOf, bringsUntrusted, opensAddress, hostOf, hostsIn, webGuardOn } from './untrusted-turn.mjs'
import { LIST_TEXT, UNATTENDED_NEVER, createUnattended } from './kyby-unattended.mjs'
import { createKybyNative, isSessionId, readPointer, writePointer } from './kyby-native.mjs'
import { appendEntry as journalAppend, journalTool, toolsOfTurn, turnEntry as journalEntry } from './kyby-journal.mjs'
import { createCloudJournalReader, createJournalSync } from './kyby-journal-sync.mjs'
import { actionKey, readItems as askRead, writeItems as askWrite, verdict as askVerdict, denyReason as askDeny, continuationText as askContinuation, ofRun as askOfRun, toContinue as askToContinue } from './automation-approvals.mjs'
import { knowledgeTool } from './kyby-knowledge.mjs'
import { fileShown, fileTool } from './kyby-filing.mjs'
import { createStepLog } from './kyby-steps.mjs'
import { patchShown } from './patch-files.mjs'
import { routeIdsOf, routeHolds } from './route-live.mjs'
import { makeJournalLink, pagesDir } from './kyby-journal-link.mjs'
import { accountTool } from './kyby-account.mjs'
import { createSiteTools, siteShown } from './site-publish.mjs'
import { imageTool, imageShown } from './kyby-image.mjs'
import { videoTool, videoShown, videoModels, videoPictures, pictureHashes, MAX_BYTES as VIDEO_MAX_BYTES } from './kyby-video.mjs'
import { audioTool, audioShown } from './kyby-audio.mjs'
import { bestOf, creationsView } from './creations.mjs'
import { createGpuMedia } from './gpu-media.mjs'
import { parseCatalogIds, creationKey, dimsKey, factsKey, priceKey, reasoningKey, visionIds } from './model-catalogue.mjs'
import { createShopTools, shopShown } from './shop-stock.mjs'
import { createLazyRetouch } from './shop-photo.mjs'
import { createPageMap, createSitePages } from './site-page.mjs'
import { readJson, writeJson } from './kyby-files.mjs'
import { UNREADABLE, spaceKind, publishSpaceSeam } from './team-space.mjs'
import { createGpuRoute, GPU_PATH, GPU_ROUTE } from './gpu-route.mjs'
import { documentsDir, ensureTeamFolder, isChildOf, rootOf } from './team-folder.mjs'
import { activeAutomationsIn, createTeamInstances, personalHomeOf, personalOnlyRoute, shouldExit, teamOfEnv } from './team-instances.mjs'
import { createAccountPages } from './account-pages.mjs'
import { localProgram } from './route-auth.mjs'
// Hosted instance: also accept the authorities declared to DSH with --trusted-host. The core bundle publishes the predicate
// (kybernos-plugin/trusted-authority.mjs); absent or failing, it answers false and the guard stays loopback-only.
const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }

/**
 * The DSH home, resolved the way DSH does (@deepseek-ai/dsh-home-paths): a non-blank
 * $DSH_HOME (trimmed, a leading ~ expanded), else <os home>/.dsh. Resolved at each use,
 * never cached: with DSH_HOME set (a second profile, an isolated instance, CI) every path
 * below must stay inside it and leave the user's real ~/.dsh alone.
 */
const dshHome = (env = process.env, osHome = homedir) => {
  const raw = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  if (raw === '') return join(osHome(), '.dsh')
  if (raw === '~') return osHome()
  return resolve(raw.startsWith('~/') || raw.startsWith('~\\') ? join(osHome(), raw.slice(2)) : raw)
}

/** Who this machine is as a cloud computer: its environment, or the identity a pooled computer was handed at its claim (computer-identity.mjs). `id` and `token` are '' on a machine that is not one. */
const computerSelf = () => identityOf(process.env, dshHome())
const serversFile = () => {
  const raw = typeof process.env.KYBERNOS_SERVERS_FILE === 'string' ? process.env.KYBERNOS_SERVERS_FILE.trim() : ''
  return raw === '' ? join(dshHome(), 'kybernos', 'servers.json') : raw
}
/** The server this DSH talks to (server-profile.mjs): read at each use, like the state, so a registry written by the
 *  Servers page is seen without a restart. */
const server = () => activeServer({ env: process.env, registryFile: serversFile() })
const defaultStateFile = (profile = server().profile) => join(dshHome(), stateFileName(profile))
const appliedFile = () => join(dshHome(), 'kybernos', 'server-applied.json')
const sessionsHome = () => join(dshHome(), 'sessions')
const categoriesFile = () => join(dshHome(), 'kybernos', 'categories.json')
const CLIENT_VERSION = '0.1.0'
const CLIENT_NAME = 'dsh'
const REQUEST_TIMEOUT_MS = 15000
const MAX_LABEL = 64

/** API base of the active server (Kybernos Cloud by default; KYBERNOS_CLOUD_API or the server registry replace it). */
const resolveApi = () => server().profile.api
/** Web address of the active server: this is where the space's page lives. */
const resolveWeb = () => server().profile.web

/** State file: <DSH home>/kybernos-cloud.json for the built-in server, kybernos-cloud-<id>.json for another one (each server
 *  keeps its own connection), overridable by KYBERNOS_CLOUD_STATE (tests, multi-profile). */
const stateFile = (profile) => {
  const raw = process.env.KYBERNOS_CLOUD_STATE
  const value = typeof raw === 'string' ? raw.trim() : ''
  return value === '' ? defaultStateFile(profile) : value
}

/** The port this DSH answers on, as the last request's socket said it (null until a page has asked). A second DSH on the same computer has another one. */
let listenPort = null
const noteListenPort = (req) => {
  const sock = req !== null && req !== undefined && req.socket !== null && req.socket !== undefined ? req.socket : null
  if (sock !== null && Number.isInteger(sock.localPort) && sock.localPort > 0) listenPort = sock.localPort
}
const DEFAULT_DSH_PORT = 3080

/** Device label as it will appear in « Security → Sessions »: the machine, and the port when it is not DSH's own default, so that two DSH of one computer (another
 *  profile, a test instance) do not read identically. The port is kept whole: it is the host name that is cut to fit. */
const deviceLabel = (port = listenPort) => {
  let host = 'dsh'
  try { host = hostname() || 'dsh' } catch (e) { host = 'dsh' }
  const suffix = Number.isInteger(port) && port > 0 && port !== DEFAULT_DSH_PORT ? ' (port ' + port + ')' : ''
  // The server keeps 64 BYTES: the host name is cut by bytes (on a character boundary), so that what it cuts is never the port.
  let name = ''
  for (const ch of 'DSH ' + host) {
    if (Buffer.byteLength(name + ch) > MAX_LABEL - Buffer.byteLength(suffix)) break
    name += ch
  }
  return name + suffix
}

// ── Files that must survive a cut (recette L3-83 and L3-57) ────────────────────────────────────────────────────────────────────────────────
// The connection file holds the device token: when it is damaged DSH takes the person for signed out (no message, the token lost, the device left alive at the server). It used to be written in
// place (opened and emptied, then filled), so a power cut, a full disk or a kill in between left a truncated file. Now it is written the way computer-identity.mjs writes the identity: a
// temporary file beside it, flushed to disk, then renamed over it, so a reader sees the old file or the new one, never half of either; and the last good version is kept as `<file>.bak`, which
// is read when the file itself cannot be (a file that is simply absent is NOT replaced by its copy: that is a sign-out, and `clearState` removes both).
const parseObject = (raw) => {
  try {
    const parsed = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object' && Array.isArray(parsed) !== true ? parsed : null
  } catch (e) { return null }
}
/** One JSON file that holds an object: `{ kind: 'absent' }`, `{ kind: 'unreadable' }` (there, but empty, cut, damaged, not an object, or refused by the disk) or `{ kind: 'ok', value }`. */
const loadObjectFile = (file) => {
  let raw
  try { raw = readFileSync(file, 'utf8') } catch (e) { return e !== null && typeof e === 'object' && (e.code === 'ENOENT' || e.code === 'ENOTDIR') ? { kind: 'absent' } : { kind: 'unreadable' } }
  const value = parseObject(raw)
  return value === null ? { kind: 'unreadable' } : { kind: 'ok', value }
}
/** `loadObjectFile`, and when the file is there but unreadable, its `.bak` (`fromBackup: true`). Absent stays absent. */
const loadWithBackup = (file) => {
  const main = loadObjectFile(file)
  if (main.kind !== 'unreadable') return main
  const copy = loadObjectFile(file + '.bak')
  if (copy.kind !== 'ok') return main
  // Said once in a while, not at every read (the footer reads the state every few seconds).
  const said = backupNotes.get(file)
  if (said === undefined || Date.now() - said > 10 * 60 * 1000) {
    backupNotes.set(file, Date.now())
    console.error('[kybernos-cloud] ' + file + ' could not be read: its last good copy (.bak) is used until the next write mends it')
  }
  return { kind: 'ok', value: copy.value, fromBackup: true }
}
const backupNotes = new Map()
/** The object a JSON file holds (or its `.bak`), else null. */
const readObjectFile = (file) => { const r = loadWithBackup(file); return r.kind === 'ok' ? r.value : null }
/** A rename that waits a moment and tries again when Windows says another process holds the target for an instant. */
const renameOver = (from, to) => {
  for (let attempt = 0; ; attempt += 1) {
    try { renameSync(from, to); return } catch (e) {
      const code = e !== null && typeof e === 'object' ? e.code : undefined
      if (attempt >= 3 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * (attempt + 1))
    }
  }
}
/** Before a file is replaced: its current content becomes `<file>.bak`, but only when it IS a good file (a damaged one never takes the place of a good copy). Never throws. */
const keepLastGood = (file) => {
  try {
    const raw = readFileSync(file, 'utf8')
    if (parseObject(raw) === null) return
    const tmp = file + '.bak.' + process.pid + '.tmp'
    try {
      writeFileSync(tmp, raw, { mode: 0o600 })
      try { chmodSync(tmp, 0o600) } catch (e) { /* exotic FS (Windows) */ }
      renameOver(tmp, file + '.bak')
    } catch (e) { try { rmSync(tmp, { force: true }) } catch (e2) { /* gone */ } }
  } catch (e) { /* no file yet, or not readable: nothing to keep */ }
}
/** Replaces `file` by `text`, whole or not at all: a temporary file in the same folder (mode 0600), written, flushed to disk, then renamed over it (and the folder flushed when the system lets it).
 *  `keepBackup`: the previous good version stays as `<file>.bak`. If the system refuses the rename for good (Windows, a process that holds the target), the text is written in place as it used to
 *  be: never worse than before. Throws when even that fails, like the plain write it replaces. */
const writeAtomic = (file, text, keepBackup) => {
  if (keepBackup === true) keepLastGood(file)
  const tmp = file + '.' + process.pid + '.tmp'
  try {
    const fd = openSync(tmp, 'w', 0o600)
    try { writeSync(fd, text); fsyncSync(fd) } finally { closeSync(fd) }
    try { chmodSync(tmp, 0o600) } catch (e) { /* exotic FS (Windows) */ }
    try { renameOver(tmp, file) } catch (e) {
      const code = e !== null && typeof e === 'object' ? e.code : undefined
      if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') throw e
      writeFileSync(file, text, { mode: 0o600 })
      try { rmSync(tmp, { force: true }) } catch (e2) { /* gone */ }
    }
  } catch (e) {
    try { rmSync(tmp, { force: true }) } catch (e2) { /* gone */ }
    throw e
  }
  // writeFileSync does not tighten the mode of an existing file, and a rename keeps the temporary file's: 0600 is forced all the same.
  try { chmodSync(file, 0o600) } catch (e) { /* exotic FS (Windows) */ }
  try {
    const dir = openSync(dirname(file), 'r')
    try { fsyncSync(dir) } finally { closeSync(dir) }
  } catch (e) { /* a file system that cannot sync a folder: the rename is still atomic */ }
}

const readState = () => readObjectFile(stateFile())

/** `readState` for a decision about the SPACE: no connection file is `null` (not connected), but a file that is there and cannot be read now (a write
 *  caught half way, bad rights, damaged JSON, and no good copy) is UNREADABLE — connected, space unknown — which `spaceOf` reads as a team space. */
const readStateForSpace = () => {
  const r = loadWithBackup(stateFile())
  return r.kind === 'ok' ? r.value : (r.kind === 'absent' ? null : UNREADABLE)
}
/** True when the connection file is there and neither it nor its copy can be read: the person is NOT signed out, the file is damaged (the footer says so instead of the first-time words). */
const stateUnreadable = () => loadWithBackup(stateFile()).kind === 'unreadable'

const writeState = (state) => {
  const file = stateFile()
  // The folder of the file actually written: with KYBERNOS_CLOUD_STATE set, creating the default folder would touch ~/.dsh for nothing.
  try { mkdirSync(dirname(file), { recursive: true, mode: 0o700 }) } catch (e) { /* already there */ }
  writeAtomic(file, JSON.stringify(state, null, 2) + '\n', true)
}

/** For a writer that read the state, then WAITED (the server, DSH's settings) and writes it back: it must not undo a switch of the active space made meanwhile (a call to `space/active`). The choice and its plan are read again from the file just before the write and win over the copy the writer holds; everything else stays the writer's. */
const keepingLatestChoice = (next) => {
  const latest = readState()
  if (latest === null || typeof latest !== 'object' || typeof latest.active_workspace_id !== 'string' || latest.active_workspace_id === next.active_workspace_id) return next
  return Object.assign({}, next, { active_workspace_id: latest.active_workspace_id, space_plan: latest.space_plan === undefined ? null : latest.space_plan })
}

/** The state a writer that waited should write its own fields onto: the file as it is NOW (a refresh, a switch, a team created or joined meanwhile have written theirs), else the copy it
 *  holds (signed out meanwhile: there is no file to be fresher than). A catalogue import holds the state across the server's answer and the rewrite of DSH's model route (about two
 *  seconds), and used to write the whole copy back: a profile refresh that finished inside that window lost the list of teams it had written. */
const latestOr = (held) => {
  const latest = readState()
  return latest !== null && typeof latest === 'object' && isConnected(latest) ? latest : held
}

/** Beside the state file: « this connection was ended by the server » (a device revoked from the account page, a server on a new database). Only the time and the
 *  reason, never the token: it is what lets the footer say « Sign in again » (and why) instead of the plain signed-out words, across a reload and a restart. */
const endedFile = () => stateFile() + '.ended'
const readEnded = () => {
  try {
    const parsed = JSON.parse(readFileSync(endedFile(), 'utf8'))
    return parsed !== null && typeof parsed === 'object' && typeof parsed.at === 'string' ? { at: parsed.at } : null
  } catch (e) {
    return null
  }
}

let chatsPushGeneration = 0

/** Forgets the connection, and the « ended » marker with it: a sign-out on purpose, a pairing that was refused or expired and a new pairing all start from « signed out ». */
const clearState = () => {
  chatsPushGeneration++
  // Both explicit sign-out and server revocation end the lifetime of cached prompts.
  emptyMemoryCache()
  emptyTeamCache()
  try { rmSync(stateFile(), { force: true }) } catch (e) { /* already absent */ }
  // The copy goes with it: a file removed on purpose (a sign-out) must not come back from its `.bak`.
  try { rmSync(stateFile() + '.bak', { force: true }) } catch (e) { /* already absent */ }
  try { rmSync(endedFile(), { force: true }) } catch (e) { /* already absent */ }
}

/** The server no longer accepts this device: what it imported leaves with the session (the proxy would refuse the calls), the state goes, and the marker stays so
 *  that the footer can say the session ended. */
let ending = null
const endSession = (state) => {
  // Two readers can find the same refusal at once (the profile read and the check below): the second joins the first, nothing is removed twice.
  if (ending !== null) return ending
  ending = (async () => {
    await removeImportedCatalog(state)
    clearState()
    try {
      mkdirSync(dirname(endedFile()), { recursive: true, mode: 0o700 })
      writeFileSync(endedFile(), JSON.stringify({ at: new Date().toISOString(), reason: 'revoked' }) + '\n', { mode: 0o600 })
    } catch (e) { /* the footer then says the plain signed-out words */ }
  })().finally(() => { ending = null })
  return ending
}

const isConnected = (state) => state !== null && typeof state.token === 'string' && state.token !== ''

/** Public view: no token, no device_secret, no code once consumed.
 *  The catalogue import is summarised (done/count/plan) — never the full ids
 *  here: the /kybernos-cloud/models route details them on demand. */
const publicState = (state) => ({
  connected: true,
  user: state.user !== undefined && state.user !== null ? state.user : null,
  workspaces: Array.isArray(state.workspaces) ? state.workspaces : [],
  // The ACTIVE space — what the sidebar footer row shows, and what the
  // switcher changes. As long as the user has chosen nothing, we DERIVE the
  // first space (the personal one, created at sign-in) without writing anything: a derived default
  // is not a choice, and writing it would suggest a decision.
  active_workspace_id: espaceActif(state),
  // The team this DSH was started for, null in the personal DSH: the page sends "Personal" to the personal DSH and keeps to the team's own business there.
  team_dsh: pinnedSpace() !== '' ? pinnedSpace() : null,
  ...(state.models_off === true ? { models_off: true } : {}),
  ...(spacePlanView(state) !== null ? { space_plan: spacePlanView(state) } : {}),
  // The working folder of the ACTIVE team (the composer's pill reads it) and of every team (the page tells a team's folder from the person's own when it picks a workspace for Personal).
  ...(spaceFolderOf(espaceActif(state)) !== null ? { space_folder: spaceFolderOf(espaceActif(state)) } : {}),
  team_folders: teamFolders(state),
  web_url: resolveWeb(),
  server: { id: server().profile.id, name: server().profile.name },
  device_label: state.device_label !== undefined ? state.device_label : null,
  expires_at: state.expires_at !== undefined ? state.expires_at : null,
  refreshed_at: state.refreshed_at !== undefined ? state.refreshed_at : null,
  models: state.models !== undefined && state.models !== null ? publicModels(state.models) : null,
  // Directory of DSH chats: last push (metadata, never content).
  chats_last_push: state.chats_last_push !== undefined ? state.chats_last_push : null,
})

/** The team a DSH was started for (team-instances.mjs), '' in the personal DSH. In a team's own DSH the active space IS that team, for good: nothing switches it
 *  (docs/dev/team-profiles-cadrage.md, step 2). The team is named even when the list no longer holds it (the person left): the model route then names a space the server refuses, which
 *  stops the turn, instead of billing Personal. */
const pinnedSpace = () => teamOfEnv()

/** Id of the active space: the explicit choice if it is still valid, else the
 *  first known space. Never an id that is no longer in the list. A team's own DSH answers its team. */
const espaceActif = (state) => {
  if (pinnedSpace() !== '') return pinnedSpace()
  const espaces = state !== null && state !== undefined && Array.isArray(state.workspaces) ? state.workspaces : []
  const ids = espaces.map((w) => (w !== null && typeof w.id === 'string' ? w.id : null)).filter((id) => id !== null)
  const choisi = typeof state.active_workspace_id === 'string' ? state.active_workspace_id : null
  if (choisi !== null && ids.indexOf(choisi) !== -1) return choisi
  return ids.length > 0 ? ids[0] : null
}

// ── One working folder per team (plan « Équipes », step 6) ──────────────────────────────────────────────────────────────
// The folder of a team is <Documents>/Kybernos/<Team>, made by team-folder.mjs from the name the SERVER holds for the team (other people wrote it: it is cut down to one safe segment
// there). Made when a team is created, joined, or switched to, and for the active team when it has none (a team joined before this existed). The page opens a NEW chat in it on a
// switch (a chat's folder is fixed when it starts: client.js, the `team-folder` block). A disk that refuses leaves the team without a folder, never without a switch.
// Where each team's folder is lives in `kybernos-cloud-folders.json` beside the state file, NOT in the state file: signing out wipes the state, and the team's folder must still be
// the team's when the person signs in again (a name found on the disk with no record is never taken over: it would be a second folder for the same team).
// KYBERNOS_DOCUMENTS_DIR moves Documents (tests and the sandbox).
const xdgDocuments = () => {
  try { return String(execFileSync('xdg-user-dir', ['DOCUMENTS'], { timeout: 1500, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).trim() } catch (e) { return null }
}
const folderDeps = {
  documents: () => documentsDir({ platform: platform(), home: homedir(), env: process.env, xdgDocuments }),
  io: {
    mkdir: (path, options) => { mkdirSync(path, options) },
    isDir: (path) => { try { return statSync(path).isDirectory() } catch (e) { return false } },
  },
}
// `documents()` runs `xdg-user-dir` on Linux: asked once per (Documents override, home), not at every status read.
let rootMemo = { key: null, root: null }
const folderRoot = () => {
  const key = String(process.env.KYBERNOS_DOCUMENTS_DIR) + '|' + homedir()
  if (rootMemo.key !== key) rootMemo = { key, root: rootOf(folderDeps.documents()) }
  return rootMemo.root
}
// A team's own DSH reads and writes the PERSONAL home's record: the folders are the computer's, and a second record would make `<Documents>/Kybernos/<Team>` look taken (a second folder per team).
const foldersFile = () => join(pinnedSpace() !== '' ? personalHomeOf(dshHome()) : dirname(stateFile()), 'kybernos-cloud-folders.json')
/** The recorded folders, `{ <workspace id>: <path> }`: only entries that are a DIRECT child of the root (a record edited by hand to point elsewhere is not followed or listed). */
const readFolders = () => {
  const parsed = readObjectFile(foldersFile())
  if (parsed === null) return {}
  const root = folderRoot()
  const out = {}
  for (const id of Object.keys(parsed)) if (typeof parsed[id] === 'string' && isChildOf(root, parsed[id])) out[id] = parsed[id]
  return out
}
const writeFolders = (map) => {
  const file = foldersFile()
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  writeAtomic(file, JSON.stringify(map, null, 2) + '\n', true)
}
/** The folder recorded for one space, or null. */
const spaceFolderOf = (id) => {
  const map = readFolders()
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(map, id) ? map[id] : null
}
/** The folders of the teams the person is in now (a team they left or that is gone is not listed). */
const teamFolders = (state) => {
  const map = readFolders()
  const spaces = state !== null && state !== undefined && Array.isArray(state.workspaces) ? state.workspaces : []
  return spaces.filter((w) => w !== null && typeof w === 'object' && w.personal !== true && typeof w.id === 'string' && Object.prototype.hasOwnProperty.call(map, w.id)).map((w) => map[w.id])
}
/** Makes (or finds) and records the folder of `id`, when `id` is a team of the state's list. A personal space, an unknown one, or a disk that refuses leaves everything as it is:
 *  `outcome` (when given) says `{ path, created }` or `{ error }`. Synchronous from the read of the records to their write, so two calls never lose each other's. Never throws. */
const ensureFolderFor = (state, id, outcome) => {
  const spaces = Array.isArray(state.workspaces) ? state.workspaces : []
  const space = spaces.filter((w) => w !== null && typeof w === 'object' && w.id === id)[0]
  if (space === undefined || space.personal === true || space.name === 'My workspace') { if (outcome !== undefined) outcome.error = space === undefined ? 'unknown_space' : 'personal_space'; return }
  let made = null
  try {
    const known = readFolders()
    made = ensureTeamFolder({ id, name: space.name, recorded: Object.prototype.hasOwnProperty.call(known, id) ? known[id] : undefined, documents: folderDeps.documents(), io: folderDeps.io })
    if (made.ok === true && known[id] !== made.path) writeFolders(Object.assign({}, known, { [id]: made.path }))
  } catch (e) { made = { ok: false, error: 'mkdir_failed' } }
  if (outcome !== undefined) { if (made.ok === true) { outcome.path = made.path; outcome.created = made.created } else outcome.error = made.error }
}

/** 'none' | 'personal' | 'team' (team-space.mjs): the kind of the ACTIVE space, read from the state each time it is asked. */
const spaceOf = (state) => spaceKind(state, state !== null && state !== undefined && state !== UNREADABLE ? espaceActif(state) : null)

/** The member's own extra budget as the server's plan route words it (kybernos-server ADR 0066): billed dollars as text, three figures and where the cap comes from. Null when the plan carries
 *  none (a personal space, a server from before it) or says anything else: nothing else passes, so the page draws money only from text that is money. */
const EXTRA_USD = /^\d{1,7}(\.\d{1,4})?$/
const extraLineOf = (raw) => {
  if (raw === null || raw === undefined || typeof raw !== 'object') return null
  const usd = (v) => (typeof v === 'string' && EXTRA_USD.test(v) ? v : null)
  const cap = usd(raw.cap_usd)
  const used = usd(raw.used_usd)
  const left = usd(raw.left_usd)
  if (cap === null || used === null || left === null) return null
  const pots = {}
  if (raw.used_by_pot !== null && typeof raw.used_by_pot === 'object') {
    for (const k of ['models', 'cloud', 'connectors']) { const v = usd(raw.used_by_pot[k]); if (v !== null) pots[k] = v }
  }
  return { cap_usd: cap, used_usd: used, left_usd: left, source: raw.source === 'member' || raw.source === 'everyone' ? raw.source : 'none', used_by_pot: pots }
}

/** The plan of ONE space, as the server's `/plan` of that space answers it. The profile's `plan` (/v1/me) is the ACCOUNT's word and says « team »
 *  as soon as the person is in any team; the footer, the menu and the team features belong to the ACTIVE space, so they read this instead.
 *  Never throws and never disconnects: a server that does not answer leaves the account-level word as the fallback. */
const readSpacePlan = async (state, id) => {
  if (typeof id !== 'string' || id === '' || isConnected(state) !== true) return null
  const res = await apiCall('/v1/workspaces/' + encodeURIComponent(id) + '/plan', { token: state.token })
  // A workspace that asks for a second factor turns away a member who has none, once the grace is over: the plan is unknown, the reason is not. DSH itself can only
  // say « API key is invalid » to that person (a 403 is AUTH to it), so the card carries the reason.
  if (res.status === 403 && res.body !== null && typeof res.body === 'object' && res.body.error === 'mfa_required_by_workspace') {
    return { workspace_id: id, key: 'none', name: null, level: null, label: null, status: null, credit_balance_credits: null, credit_balance_usd: null, mfa: { state: 'blocked', ends: null } }
  }
  if (res.status !== 200 || res.body === null || typeof res.body !== 'object') return null
  const b = res.body
  const plan = b.plan !== null && typeof b.plan === 'object' ? b.plan : null
  const key = plan !== null && typeof plan.key === 'string' && plan.key !== '' ? plan.key : 'none'
  const name = plan !== null && typeof plan.name === 'string' && plan.name !== '' ? plan.name : null
  const level = typeof b.level === 'string' && b.level !== '' ? b.level : null
  // « Solo Studio »: for an individual plan the level is part of what the person bought (Solo, at the Studio level). A team plan's level is a
  // price band (« 1-5 seats »), not a name, and « Free » / « Free » is just « Free ».
  const kind = plan !== null && typeof plan.kind === 'string' ? plan.kind : null
  const label = name === null ? null : (kind === 'individual' && level !== null && level.toLowerCase() !== name.toLowerCase() ? name + ' ' + level : name)
  const credits = Number(b.credit_balance_credits)
  // What the person is shown is dollars: the server's own `credit_balance_usd` (a decimal string such as '5.43'), never a conversion made here. Absent = unknown.
  const usd = typeof b.credit_balance_usd === 'string' && b.credit_balance_usd.trim() !== '' ? Number(b.credit_balance_usd) : (typeof b.credit_balance_usd === 'number' ? b.credit_balance_usd : NaN)
  const extra = extraLineOf(b.extra)
  // In a free trial the person must see how long is left: the plan only says « trialing », the subscription has the date. Unread, the menu still says « Free trial ».
  let trial = null
  if (b.status === 'trialing') {
    const sub = await apiCall('/v1/workspaces/' + encodeURIComponent(id) + '/billing/subscription', { token: state.token })
    const seen = sub.status === 200 ? subscriptionView(sub.body) : null
    trial = seen !== null && seen.trial !== undefined ? seen.trial : { ends_at: null }
  }
  return { workspace_id: id, key, name, level, label, status: typeof b.status === 'string' ? b.status : null,
    credit_balance_credits: Number.isFinite(credits) ? credits : null,
    credit_balance_usd: Number.isFinite(usd) ? usd : null,
    ...(extra !== null ? { extra } : {}),
    ...(trial !== null ? { trial } : {}),
    ...(res.grace !== null ? { mfa: { state: 'grace', ends: res.grace } } : {}) }
}

/** What the page may know of it: only when it was read for the space that is active NOW. */
const spacePlanView = (state) => {
  const sp = state !== null && state !== undefined && state.space_plan !== null && typeof state.space_plan === 'object' ? state.space_plan : null
  return sp !== null && sp.workspace_id === espaceActif(state) ? sp : null
}

/** Switches the active space. Fail-closed — an unknown id is REFUSED and never written: a space one cannot see does not become active. Switches run one at a time
 *  (a call to `space/active`, the repair of the model route and the hold of a turn all end in the same model route), so a later one reads the state the earlier one left.
 *  No page and no chat moves a DSH from one space to another any more (a team has a DSH of its own, docs/dev/team-profiles-cadrage.md), so nothing here waits for a reply to end: what still runs
 *  is the choice of the space the DSH already serves, which mends its model route. */
let switchChain = Promise.resolve()
const switchSpace = (voulu, options) => {
  const run = switchChain.then(() => switchSpaceNow(voulu, options), () => switchSpaceNow(voulu, options))
  switchChain = run.then(() => undefined, () => undefined)
  return run
}
const switchSpaceNow = async (voulu, options) => {
  const state = readState()
  if (!isConnected(state)) return { ok: false, error: 'non_connecte' }
  if (typeof voulu !== 'string' || voulu === '') return { ok: false, error: 'espace_absent' }
  // A team's own DSH keeps its team: choosing it again (to mend the model route) is the only switch there.
  if (pinnedSpace() !== '' && voulu !== pinnedSpace()) return { ok: false, error: 'espace_fixe' }
  const espaces = Array.isArray(state.workspaces) ? state.workspaces : []
  if (espaces.some((w) => w !== null && w.id === voulu) !== true) return { ok: false, error: 'espace_inconnu' }
  const read = await readSpacePlan(state, voulu)
  // A read that failed keeps the plan already known for the SAME space (choosing the active space again, to mend the model route, must not blank its card); another space's plan is never kept.
  const plan = read !== null ? read : (voulu === espaceActif(state) && state.space_plan !== undefined && state.space_plan !== null && state.space_plan.workspace_id === voulu ? state.space_plan : null)
  // On the state as it is NOW: a profile refresh may have written the list of teams while the plan was being read.
  const now = readState()
  const next = Object.assign({}, now !== null && isConnected(now) ? now : state, { active_workspace_id: voulu, space_plan: plan })
  ensureFolderFor(next, voulu)
  writeState(next)
  // The model route names the active space and lists its catalogue: it follows the choice (nothing is written when it already matches; `force` rewrites it whatever the state remembers).
  const route = routeOutcome(await importCatalog('space', options !== null && typeof options === 'object' && options.force === true ? { force: true } : {}))
  // A route that still names another space than the active one (the server did not answer): tried again by itself, and a turn is held to it (« A route that stays stale », below).
  noteRouteAfterSwitch(options)
  return { ok: true, state: publicState(readState()), route }
}

/** Route: choose the active space. */
const setActiveSpace = async (req, body) => switchSpace(body !== null && typeof body === 'object' && typeof body.workspace_id === 'string' ? body.workspace_id : '')

/** What became of the model route after a switch, for the footer that waits on it: `current` (it already named this space), `written` (rewritten: DSH reloads it, and `settings.mutate`
 *  returned once it had, about 1.8 s on a sandbox: docs/dev/live-testing.md, « The delay of a team switch »),
 *  `none` (this server has no model service) or `not_written` / `failed` (the route still names the PREVIOUS space, so a message sent now is billed to it). */
const routeOutcome = (imported) => {
  if (imported === null || typeof imported !== 'object') return 'failed'
  if (imported.no_llm === true) return 'none'
  if (imported.ok !== true) return 'failed'
  if (imported.connected === false || imported.current === true) return 'current'
  return imported.wrote === true ? 'written' : 'not_written'
}

/** The space the LIVE model route names, read from DSH's own view of the running plugin (`settings.describe()`: the config the plugin is running with, not the file
 *  that was written): a string, `null` (the route names none), or `undefined` when DSH cannot say (no settings service, the entry or the provider not found). */
const liveRouteSpace = () => {
  const svc = service('settings')
  if (svc === null || typeof svc.describe !== 'function') return undefined
  try {
    const forms = svc.describe()
    const form = Array.isArray(forms) ? forms.filter((f) => f !== null && typeof f === 'object' && f.ns === 'llm-pi-ai')[0] : undefined
    const providers = form !== undefined && form.value !== null && typeof form.value === 'object' ? form.value.providers : undefined
    const provider = providers !== null && typeof providers === 'object' ? providers[PROVIDER_ID] : undefined
    if (provider === null || typeof provider !== 'object') return undefined
    const headers = provider.headers !== null && typeof provider.headers === 'object' ? provider.headers : {}
    return typeof headers[SPACE_HEADER] === 'string' ? headers[SPACE_HEADER] : null
  } catch (e) { return undefined }
}

const liveRouteIds = () => {
  const svc = service('settings')
  if (svc === null || typeof svc.describe !== 'function') return undefined
  try { return routeIdsOf(svc.describe(), PROVIDER_ID) } catch (e) { return undefined }
}
// ── A route that stays stale (recette L3-76, decision DL-20) ───────────────────────────────────────────────────────────────────────────
// A switch writes the choice, THEN rewrites the model route. When the server does not answer in between the choice stands and the route still names the previous space: every model call
// is billed to it (the page says so for three seconds). Measured on the real GUI: the route mends itself at the next profile read, up to five minutes later; a second press on the
// team mends it at once. Now the host does the second press for the person: it tries again at 10 s, 30 s and 2 min after the failure, and a turn of a chat the person is looking at is held
// to the route (below): it re-aligns the route first, bounded, and is REFUSED with a sentence if the route is still stale, rather than billed to the wrong team.
const ROUTE_REPAIR_TUNING = { delaysMs: [10000, 30000, 120000] }
/** `{ live, wanted }` when DSH's RUNNING model route names another space than the active one (`wanted`: what the state says it should name, null for none), else null. Null as well when
 *  DSH cannot say (no settings service: nothing to compare), when the person is not connected and when the server has no model service. Never throws. */
const staleRoute = (state) => {
  try {
    if (isConnected(state) !== true || server().profile.services.llm === false) return null
    const live = liveRouteSpace()
    if (live === undefined) return null
    const headers = spaceHeaders(state)
    const wanted = headers !== undefined ? headers[SPACE_HEADER] : null
    return live === wanted ? null : { live, wanted }
  } catch (e) { return null }
}
let routeRepairTimers = []
const cancelRouteRepair = () => { for (const timer of routeRepairTimers) clearTimeout(timer); routeRepairTimers = [] }
/** One try, from a timer: nothing when the route is right, the person has gone, or a reply is running (rewriting the route under it would bill it to two teams: the next try, or the next turn, goes on). */
const repairRouteOnce = async () => {
  try {
    const state = readState()
    if (staleRoute(state) === null) { cancelRouteRepair(); return }
    const out = await switchSpace(espaceActif(state), { force: true, repair: true })
    if (out !== null && typeof out === 'object' && out.ok === true && staleRoute(readState()) === null) cancelRouteRepair()
  } catch (e) { /* the next try, or the profile read, mends it */ }
}
/** Tries at 10 s, 30 s and 2 min after a failure; a new failure starts the count again, so there is never more than one chain. The timers do not hold DSH up. */
const planRouteRepair = () => {
  cancelRouteRepair()
  routeRepairTimers = ROUTE_REPAIR_TUNING.delaysMs.map((ms) => {
    const timer = setTimeout(() => { void repairRouteOnce() }, ms)
    if (typeof timer.unref === 'function') timer.unref()
    return timer
  })
}
const noteRouteAfterSwitch = (options) => {
  if (staleRoute(readState()) === null) cancelRouteRepair()
  // A try from the timers does not start a new count: three tries after a failure, not three after every try.
  else if (options === undefined || options === null || options.repair !== true) planRouteRepair()
}
/** What a space is called in a sentence: « Personal » for the personal one (or for a route that names none: the server then bills the personal space), else the name the server holds. */
const spaceLabel = (state, id) => {
  if (typeof id !== 'string') return 'Personal'
  const spaces = state !== null && state !== undefined && Array.isArray(state.workspaces) ? state.workspaces : []
  const space = spaces.filter((w) => w !== null && typeof w === 'object' && w.id === id)[0]
  if (space === undefined) return 'your previous team'
  if (space.personal === true || space.name === 'My workspace') return 'Personal'
  const name = inviteText(space.name, 60)
  return name !== '' ? name : 'your previous team'
}
/** The refusal of a turn whose model route still names another space: the engine writes `message` in the chat's failure row, and the page words it in the person's language. */
class StaleRouteRefusal extends Error {
  constructor (label) { super('Your messages would be billed to ' + label + '. Try again.'); this.name = 'StaleRouteRefusal' }
}

/** Route: has DSH applied the model route of the space that was just chosen? `applied: true` once the running route names it, `false` while it still names another (or
 *  after a later switch took over: `superseded`), `null` when DSH cannot say (the page then waits a fixed minimum instead). Read-only, answers at once. */
const spaceApplied = async (req, body) => {
  const state = readState()
  if (!isConnected(state)) return { ok: false, error: 'non_connecte' }
  const asked = body !== null && typeof body === 'object' && typeof body.workspace_id === 'string' ? body.workspace_id : ''
  const active = espaceActif(state)
  if (asked === '' || asked !== active) return { ok: true, applied: false, superseded: asked !== '' }
  const live = liveRouteSpace()
  if (live === undefined) return { ok: true, applied: null }
  const want = spaceHeaders(state)
  return { ok: true, applied: live === (want !== undefined ? want[SPACE_HEADER] : null) }
}

/** Route: make (or find) the folder of one team. The page asks for the ACTIVE team when it has none recorded (a team joined before this existed): the folder is made on the first
 *  activation, and this is how a team that is already active gets its own. `folder: { path, created }` or `folder: { error }`; a personal space has none. */
const spaceFolder = async (req, body) => {
  const state = readState()
  if (!isConnected(state)) return { ok: false, error: 'non_connecte' }
  const id = body !== null && typeof body === 'object' && typeof body.workspace_id === 'string' ? body.workspace_id : ''
  if (id === '') return { ok: false, error: 'espace_absent' }
  const outcome = {}
  ensureFolderFor(state, id, outcome)
  return { ok: outcome.error === undefined, state: publicState(readState()), folder: outcome.error === undefined ? { path: outcome.path, created: outcome.created } : { error: outcome.error } }
}

const runningAgentIds = () => {
  const registry = service('agents')
  if (registry === null || typeof registry.list !== 'function') return null
  return registry.list().filter((agent) => agent !== null && typeof agent === 'object' && agent.status === 'running').map((agent) => agent.id)
}
// ── a team's own DSH (team-instances.mjs, docs/dev/team-profiles-cadrage.md) ──────────────────────────────────────────────────
// Any DSH of this person can open any of their teams: the registry lives in the personal home (`personalHomeOf` reads where a team's DSH was told it is).
// What a team's DSH starts from, once: the person's session (the same device token, which is also the key of the Kybernos model route: both DSH are the person's, on their computer), the
// server it talks to, the list of teams as this DSH last read it, and the team as its active space. The list goes with it because a team's DSH that starts with none shows the person's own
// name on its card instead of the team's for about three seconds (measured 2026-11-02), until it has read the server itself, which it does at its first mount and then replaces the copy.
// Not copied: the plan and the record of the model route (the team's DSH reads them itself), and the person's own provider keys. Seeded only while the team's DSH holds no connection of
// its own, so a sign-out there is followed by a fresh copy at the next opening.
const SEED_KEYS = ['token', 'user', 'expires_at', 'connected_at', 'api', 'device_label', 'workspaces']
const seedTeamHome = ({ teamId, teamHome }) => {
  const state = readState()
  if (!isConnected(state)) return { ok: false, error: 'non_connecte' }
  const target = join(teamHome, stateFileName(server().profile))
  if (!existsSync(target)) {
    const seed = {}
    for (const key of SEED_KEYS) if (state[key] !== undefined) seed[key] = state[key]
    seed.active_workspace_id = teamId
    mkdirSync(dirname(target), { recursive: true, mode: 0o700 })
    writeAtomic(target, JSON.stringify(seed, null, 2) + '\n', false)
  }
  // The server registry (a person on a server other than Kybernos Cloud) goes with it, unless an environment variable names the file for every DSH.
  const given = typeof process.env.KYBERNOS_SERVERS_FILE === 'string' ? process.env.KYBERNOS_SERVERS_FILE.trim() : ''
  const registryTarget = join(teamHome, 'kybernos', 'servers.json')
  if (given === '' && existsSync(serversFile()) && !existsSync(registryTarget)) {
    mkdirSync(dirname(registryTarget), { recursive: true, mode: 0o700 })
    copyFileSync(serversFile(), registryTarget)
  }
  return { ok: true }
}
const teamDsh = createTeamInstances({ personalHome: () => personalHomeOf(dshHome()), seed: seedTeamHome })
/** The team a request names: one of the teams the person is in, never their personal space (that one is the personal DSH itself). */
const teamNamed = (body) => {
  const state = readState()
  if (!isConnected(state)) return { error: 'non_connecte' }
  const id = body !== null && typeof body === 'object' && typeof body.workspace_id === 'string' ? body.workspace_id : ''
  const space = (Array.isArray(state.workspaces) ? state.workspaces : []).find((w) => w !== null && typeof w === 'object' && w.id === id)
  if (id === '' || space === undefined) return { error: 'espace_inconnu' }
  if (space.personal === true) return { error: 'espace_personnel' }
  return { id }
}
// Local acceptance only. Never infer a Business computer from list order, the
// invitation or a browser-supplied host. A failed pin never starts a local DSH.
const openBusinessTrial = async (id, pin) => {
  const denied = { ok: false, error: 'business_unavailable' }
  const [base, workspace, computer, host, ...extra] = pin.split('|')
  const uuid = new RegExp('^' + UUID_SRC + '$')
  if (extra.length || !uuid.test(workspace) || !uuid.test(computer) ||
      !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(base) ||
      !/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.kybernos\.test$/.test(host)) return denied
  if (workspace !== id) return teamDsh.open(id)
  const state = readState()
  const current = () => {
    const now = readState()
    return !onCloudComputer() && resolveApi() === base && isConnected(now) && now.api === base &&
      now.token === state.token && now.user?.id === state.user.id && process.env.KYBERNOS_BUSINESS_TRIAL === pin
  }
  if (!isConnected(state) || !state.user?.id || !current()) return denied
  const path = '/v1/workspaces/' + id + '/computers'
  const options = { base, token: state.token, timeoutMs: 15000 }
  const list = await apiCall(path, options)
  if (list.status !== 200 || !Array.isArray(list.body?.computers) || !current()) return denied
  const matches = list.body.computers.filter((c) => c?.id === computer)
  if (matches.length !== 1 || matches[0].workspace_id !== id || matches[0].kind !== 'cloud' ||
      matches[0].access !== 'all' || matches[0].state !== 'running' || matches[0].desired !== 'running') return denied
  const res = await apiCall(path + '/' + computer + '/ticket', { ...options, method: 'POST' })
  const link = res.body
  const prefix = 'https://' + host + '/__gate/ticket?t='
  if (!current() || res.status !== 200 || link?.computer_id !== computer || link.expires_in !== 60 ||
      typeof link.url !== 'string' || !link.url.startsWith(prefix) || !/^[A-Za-z0-9_-]{43}$/.test(link.url.slice(prefix.length))) return denied
  return { ok: true, signed_url: link.url }
}
/** Ordinary teams still open their own local DSH. */
const teamDshOpen = async (req, body) => {
  const team = teamNamed(body)
  if (team.error !== undefined) return { ok: false, error: team.error }
  const pin = process.env.KYBERNOS_BUSINESS_TRIAL
  return pin === undefined ? teamDsh.open(team.id) : openBusinessTrial(team.id, pin)
}
/** Route: stops a team's DSH. */
const teamDshStop = async (req, body) => {
  const team = teamNamed(body)
  return team.error !== undefined ? { ok: false, error: team.error } : teamDsh.stop(team.id)
}
/** Route: the teams that have a DSH, and whether it runs. */
const teamDshList = async () => ({ ok: true, teams: await teamDsh.list() })

// Where the personal DSH answers, for a team's DSH that has to send the person back to it ("Personal" in the menu): the personal DSH writes its port in its own home once, a team's DSH reads it there.
const PERSONAL_PORT_FILE = () => join(personalHomeOf(dshHome()), 'kybernos', 'personal-dsh.json')
let personalPortWritten = null
const notePersonalPort = () => {
  if (pinnedSpace() !== '' || !Number.isInteger(listenPort) || listenPort === personalPortWritten) return
  personalPortWritten = listenPort
  try {
    const file = PERSONAL_PORT_FILE()
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    writeAtomic(file, JSON.stringify({ port: listenPort }) + '\n', false)
  } catch (e) { personalPortWritten = null }
}
/** Route: the address of the personal DSH (the page of a team's DSH opens it for "Personal"). The default port when the personal DSH never said which. */
const personalDshAddress = async () => {
  let port = pinnedSpace() === '' ? listenPort : null
  if (port === null) {
    const written = readObjectFile(PERSONAL_PORT_FILE())
    if (written !== null && Number.isInteger(written.port)) port = written.port
  }
  return { ok: true, url: 'http://127.0.0.1:' + (Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_DSH_PORT) + '/' }
}

/** The last time a page or a call reached this DSH: what tells a team's DSH that nobody is there. */
let lastRequestAt = Date.now()
const TEAM_IDLE_TICK_MS = 60 * 1000
/** In a team's own DSH only: stops it (a normal shutdown) when nothing needs it. The personal DSH never stops. */
const mountTeamIdle = () => {
  if (teamOfEnv() === '') return
  const timer = setInterval(() => {
    const replies = runningAgentIds()
    if (shouldExit({ now: Date.now(), lastSeenAt: lastRequestAt, runningReplies: replies === null ? null : replies.length, activeAutomations: activeAutomationsIn(dshHome()) })) {
      console.error('[kybernos-cloud] this team DSH has been idle with nothing to run: stopping')
      process.kill(process.pid, 'SIGTERM')
    }
  }, TEAM_IDLE_TICK_MS)
  if (typeof timer.unref === 'function') timer.unref()
}


// ── A turn is held to the model route ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// Every DSH bills ONE space: the personal DSH Personal, a team's own DSH its team (docs/dev/team-profiles-cadrage.md). Nothing moves a DSH from one space to another while it runs, so no
// reply can be billed to two teams, and the model route is rewritten only to mend it (above). A turn is still held to the route: before its first request, a route that names another
// space than the DSH's own (a new team home starts from a copy of the personal profile, whose route names Personal until the team's own is written) is rewritten, bounded, and if it still
// names another one the turn is REFUSED with a sentence naming the team it would be billed to, and the retries (10 s, 30 s, 2 min) go on.
/** The longest the first request of a turn waits for the route to be mended: past it the turn is refused if the route is still stale. Shorter than the page's own wait: a request that waits that long looks hung. */
const ROUTE_HOLD_WAIT_MS = 10000
const heldTurns = new Map()
const holdForStaleRoute = async () => {
  let stale = staleRoute(readState())
  if (stale === null) return
  let timer = null
  try {
    await Promise.race([switchSpace(espaceActif(readState()), { force: true }), new Promise((resolve) => { timer = setTimeout(resolve, ROUTE_HOLD_WAIT_MS) })])
  } catch (e) { /* the route is looked at again below */ } finally { if (timer !== null) clearTimeout(timer) }
  const state = readState()
  stale = staleRoute(state)
  if (stale === null) return
  planRouteRepair()
  throw new StaleRouteRefusal(spaceLabel(state, stale.live))
}
const mountChatSpace = (ctx) => {
  // Outermost (prepend): what Auto Mode could not answer with another model is still said in plain words.
  ctx.effect(() => ctx.on('llm/stream', (options, next) => cleanCloudStream(options, next, (line) => console.warn(line)), { prepend: true }), 'kybernos-cloud: no supplier error in a chat')
  ctx.effect(() => ctx.on('agent/pre-step', async (payload, next) => {
    // Once per turn. Anything that goes wrong in here lets the turn go ahead; the one thing that does not is the refusal of a turn whose model route is stale (DL-20).
    try {
      const id = payload.agent.session.id
      if (heldTurns.get(id) !== payload.turn) {
        heldTurns.set(id, payload.turn)
        // A turn on « Mon GPU » never goes through the Kybernos route: its task names the active space itself, so a stale route cannot misbill it.
        const sel = payload.agent.model !== undefined && typeof payload.agent.model.current === 'function' ? payload.agent.model.current() : null
        if (!(sel !== null && typeof sel === 'object' && sel.provider === GPU_ROUTE)) await holdForStaleRoute()
      }
    } catch (e) { if (e instanceof StaleRouteRefusal) throw e }
    return next()
  }), 'kybernos-cloud: a turn is held to the model route')
  ctx.on('agent/disposed', ({ agent }) => { try { heldTurns.delete(agent.session.id) } catch (e) { /* gone */ } })
}

/** Route: create a space. The hosted server stays the master — we pass the
 *  name to POST /v1/workspaces; on a refusal (missing route, limited plan,
 *  missing permission) we fabricate NOTHING locally: we return the app's URL
 *  so that the creation happens where it is really decided. */
const createSpace = async (req, body) => {
  const state = readState()
  if (!isConnected(state)) return { ok: false, error: 'non_connecte', web_url: resolveWeb() }
  const nom = body !== null && typeof body === 'object' && typeof body.name === 'string' ? body.name.trim().slice(0, 60) : ''
  if (nom === '') return { ok: false, error: 'nom_absent' }
  const res = await apiCall('/v1/workspaces', { method: 'POST', token: state.token, body: { name: nom } })
  if (res.status !== 200 && res.status !== 201) {
    return { ok: false, error: 'creation_refusee', status: res.status, web_url: resolveWeb() }
  }
  const brut = res.body !== null && typeof res.body === 'object' ? (res.body.workspace !== undefined && res.body.workspace !== null ? res.body.workspace : res.body) : null
  const id = brut !== null && typeof brut.id === 'string' ? brut.id : null
  // A success that does not describe the space (an empty body, a page) did not create one: nothing is written.
  if (id === null) return { ok: false, error: 'creation_refusee', status: res.status, web_url: resolveWeb() }
  const espaces = Array.isArray(state.workspaces) ? state.workspaces.slice() : []
  if (id !== null && espaces.some((w) => w !== null && w.id === id) !== true) espaces.push(brut)
  // The new team is listed and has its folder; this DSH stays on the space it serves (a team has a DSH of its own, which the page opens). `activated` says whether the team can answer a model call:
  // a team that has no plan cannot (the server refuses every call), so the page tells the person and offers the plan page instead of opening it. A plan that could not be read counts as « not known to be plan-less ».
  const mine = await readSpacePlan(state, id)
  const planless = mine !== null && mine.key === 'none'
  const next = Object.assign({}, state, { workspaces: espaces })
  // Its folder is made now (a team that has no plan yet is still a team with a place to work).
  ensureFolderFor(next, id)
  writeState(next)
  await importCatalog('space')
  return { ok: true, state: publicState(readState()), created: { id, name: typeof brut.name === 'string' ? brut.name : nom, plan_key: mine !== null ? mine.key : null, activated: planless !== true } }
}

// ── Joining a team with an invitation link (plan « Équipes », step 4) ──────────────────────────────────────────────────
// The page parses what the person pasted and sends only the TOKEN. It is the credential of the invitation, so it goes to the ACTIVE server's own API (`apiCall` without a `base`) and
// nowhere else: never to a host that came out of a pasted link, never in an address (the body of a POST), never in a log or an answer. Two steps, each its own click: `preview`
// (the server's public « what is this link for », nothing is joined) then `accept` (with the device token: the account must own the invited address).
// The server answers ONE 404 for an unknown, used, withdrawn, expired or someone else's invitation, so the answer here is one code for all of them (`invitation_unusable`); a team
// without a free seat answers 409 `seat_limit` and the link stays valid; 429 is the server's rate limit.
const INVITE_TOKEN = /^[A-Za-z0-9_-]{16,200}$/
const inviteToken = (body) => {
  const t = body !== null && typeof body === 'object' && typeof body.token === 'string' ? body.token : ''
  return INVITE_TOKEN.test(t) ? t : null
}
/** A word of someone else's (a team's name, a person's) that goes back to the page: one line, no control character, bounded. */
const inviteText = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f-\u009f]+/gu, ' ').split(String.fromCharCode(0x2028)).join(' ').split(String.fromCharCode(0x2029)).join(' ').trim().slice(0, max) : '')
const inviteRefusal = (res) => {
  if (res.status === 0) return { ok: false, error: 'unreachable', status: 0, server: serverIdentity() }
  if (res.status === 404) return { ok: false, error: 'invitation_unusable', status: 404 }
  if (res.status === 429) return { ok: false, error: 'rate_limited', status: 429 }
  if (res.status === 409 && res.body !== null && typeof res.body === 'object' && res.body.error === 'seat_limit') return { ok: false, error: 'seat_limit', status: 409 }
  return { ok: false, error: 'refused', status: res.status }
}

/** Route: what an invitation's link is for (the team, who invited, the role, the address it was sent to). Public on the server, so no device token goes with it; it joins nobody. */
const invitationPreview = async (req, body) => {
  const state = readState()
  if (!isConnected(state)) return { ok: false, error: 'non_connecte' }
  const token = inviteToken(body)
  if (token === null) return { ok: false, error: 'token_shape' }
  const res = await apiCall('/v1/invitations/preview', { method: 'POST', body: { token }, timeoutMs: 15000 })
  if (res.status !== 200) return inviteRefusal(res)
  const b = res.body !== null && typeof res.body === 'object' ? res.body : {}
  const team = inviteText(b.workspace_name, 120)
  if (team === '') return { ok: false, error: 'refused', status: 200 }
  const inviter = inviteText(b.inviter_name, 120)
  return { ok: true, preview: { team, inviter: inviter !== '' ? inviter : null, email: inviteText(b.email, 254), role: b.role === 'owner' || b.role === 'admin' ? b.role : 'member', expires_at: inviteText(b.expires_at, 40) } }
}

/** Route: accept the invitation with the device token. The list of the person's teams is read again and the new one is NOT made active here: the page opens the team's own DSH
 *  (`team-dsh/open`), except for a team that has no plan (`joined.plan_key` is `none`): it cannot answer a model call, so the person stays where they are. */
const invitationAccept = async (req, body) => {
  const state = readState()
  if (!isConnected(state)) return { ok: false, error: 'non_connecte' }
  const token = inviteToken(body)
  if (token === null) return { ok: false, error: 'token_shape' }
  const res = await apiCall('/v1/invitations/accept', { method: 'POST', token: state.token, body: { token }, timeoutMs: 20000 })
  if (res.status !== 200) {
    if (res.status === 401 && await sessionEndedBy(res, state.token)) return { ok: false, error: 'non_connecte', status: 401 }
    return inviteRefusal(res)
  }
  const joined = res.body !== null && typeof res.body === 'object' && typeof res.body.id === 'string' ? res.body : null
  if (joined === null) return { ok: false, error: 'refused', status: 200 }
  const listed = await apiCall('/v1/workspaces', { token: state.token })
  const fresh = readState()
  if (isConnected(fresh) !== true || fresh.token !== state.token) return { ok: false, error: 'non_connecte' }
  let spaces = listed.status === 200 && listed.body !== null && Array.isArray(listed.body.workspaces) ? listed.body.workspaces : (Array.isArray(fresh.workspaces) ? fresh.workspaces.slice() : [])
  if (spaces.some((w) => w !== null && w.id === joined.id) !== true) spaces = spaces.concat([joined])
  const listed2 = Object.assign({}, fresh, { workspaces: spaces })
  ensureFolderFor(listed2, joined.id)
  writeState(listed2)
  const plan = await readSpacePlan(state, joined.id)
  return { ok: true, state: publicState(readState()), joined: { id: joined.id, name: inviteText(joined.name, 120), role: joined.role === 'owner' || joined.role === 'admin' ? joined.role : 'member', plan_key: plan !== null ? plan.key : null } }
}

const publicPairing = (state) => ({
  user_code: state.user_code !== undefined ? state.user_code : null,
  activation_url: state.activation_url !== undefined ? state.activation_url : null,
  expires_at: state.expires_at !== undefined ? state.expires_at : null,
})

/** Merges the server profile (/v1/me) into the cached `user`.
 *
 * Only the FILLED values overwrite: a server-side null `name`
 * (empty `kybernos_users.name` column) must not erase an already known name,
 * and the email is never touched — it only comes from the claim, the /v1/*
 * identity does not carry it. */
const mergeUser = (cached, profile) => {
  const base = cached !== null && typeof cached === 'object' ? cached : {}
  if (profile === null || typeof profile !== 'object') return base
  const next = Object.assign({}, base)
  for (const key of ['id', 'name', 'plan']) {
    const value = profile[key]
    if (typeof value === 'string' && value.trim() !== '') next[key] = value.trim()
  }
  // The email comes from the claim and is never overwritten. A cloud computer has no claim (it is born connected, with its own token): the
  // server's answer fills it in when there is none, so the account has a face there.
  if (typeof next.email !== 'string' || next.email.trim() === '') {
    const mail = typeof profile.email === 'string' ? profile.email.trim() : ''
    if (mail !== '' && mail.length <= 254 && mail.includes('@')) next.email = mail
  }
  return next
}

/** The most an answer of the server may weigh. The biggest legitimate one is an artifact (8 MiB of content, base64: ~11 MiB). Without
 *  a cap the whole body is held, then parsed: a 400 MB answer (a faulty endpoint, a proxy page) took DSH down for every session. */
const MAX_RESPONSE_BYTES = 32 * 1024 * 1024

/** The body of a response as text, never holding more than `max` bytes. `tooLarge` (the stream is cancelled, the socket dropped), or
 *  `error` when the body could not be read to its end (cut connection, timeout): a half answer is not an answer. */
const readBoundedText = async (res, max) => {
  const declared = Number(res.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > max) {
    try { await res.body.cancel() } catch (e) { /* already closed */ }
    return { tooLarge: true }
  }
  if (res.body === null) return { text: '' }
  const reader = res.body.getReader()
  const chunks = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > max) {
        await reader.cancel().catch(() => {})
        return { tooLarge: true }
      }
      chunks.push(value)
    }
  } catch (e) {
    return { error: String((e && e.message) || e) }
  }
  return { text: Buffer.concat(chunks).toString('utf8') }
}

/** API call: never throws, returns { status, body } (status 0 = network).
 *  The server is a JSON API, not a site: a redirect is never followed (it would carry the request body to another
 *  host and that host's answer would pass for the server's), a response that is too big or cut off is a network failure,
 *  and a success status with a body that is not JSON (a captive portal's page) is not a success. */
// « 100 % privé » (Settings › AI Routing, key `routingPrivateAll` of the shared settings.json): no AI call leaves the person's machines. The chat's own model is
// held by kybernos-auto (llm/stream); here, every call this bundle makes to the server's AI (a picture, a video, a decision, embeddings, a chat) is refused before
// it is sent. Read at most once a second; an unreadable file is « off », as the page shows it.
const PRIVATE_AI_PATH = /^\/v1\/(chat\/completions|completions|responses|messages|embeddings|images\/|videos\/|audio\/|decisions)/
let privateAllRead = { at: 0, on: false }
const privateAllOn = (file = join(dshHome(), 'kybernos', 'settings.json')) => {
  if (Date.now() - privateAllRead.at < 1000) return privateAllRead.on
  let on = false
  try { const v = JSON.parse(readFileSync(file, 'utf8')); on = v !== null && typeof v === 'object' && v.routingPrivateAll === true } catch (e) { on = false }
  privateAllRead = { at: Date.now(), on }
  return on
}
// The language of the page whose request is being answered, passed on to the server: it writes its e-mails (a payment, a plan, an invitation, a support answer) in the
// first language it is told, English when none is (R22-13).
const pageLanguage = new AsyncLocalStorage()
export const languageOfRequest = (req) => {
  const raw = req && req.headers ? req.headers['accept-language'] : undefined
  const first = typeof raw === 'string' ? raw.split(',')[0].split(';')[0].trim() : ''
  return /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(first) && first.length <= 35 ? first : null
}
const apiFetch = async (path, options = {}) => {
  if (typeof path === 'string' && PRIVATE_AI_PATH.test(path) && privateAllOn()) return { status: 403, body: { error: 'private_mode', message: '100 % private: no AI call leaves your machines.' } }
  const method = typeof options.method === 'string' ? options.method : 'GET'
  const token = typeof options.token === 'string' ? options.token : null
  const body = options.body !== undefined && options.body !== null ? options.body : null
  const ctrl = new AbortController()
  // A longer wait only for what is known to take longer (an action of a connected app: up to 30 s at the server).
  const timer = setTimeout(() => ctrl.abort(), Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : REQUEST_TIMEOUT_MS)
  try {
    const headers = { 'content-type': 'application/json' }
    const spoken = pageLanguage.getStore()
    if (typeof spoken === 'string') headers['accept-language'] = spoken
    if (options.headers !== undefined && options.headers !== null && typeof options.headers === 'object') Object.assign(headers, options.headers)
    if (token !== null) headers.authorization = 'Bearer ' + token
    const res = await fetch((typeof options.base === 'string' ? options.base : resolveApi()) + path, {
      method,
      headers,
      signal: ctrl.signal,
      redirect: 'manual',
      body: body === null ? undefined : JSON.stringify(body),
    })
    if (res.status >= 300 && res.status < 400) {
      try { await res.body.cancel() } catch (e) { /* nothing to cancel */ }
      return { status: 0, body: null, error: 'redirect_refused' }
    }
    const got = await readBoundedText(res, Number.isFinite(options.maxBytes) && options.maxBytes > 0 ? options.maxBytes : MAX_RESPONSE_BYTES)
    if (got.tooLarge === true) return { status: 0, body: null, error: 'response_too_large' }
    if (got.error !== undefined) return { status: 0, body: null, error: got.error }
    // `wantHeaders`: the sign-in reads the session, the wait and the second step's cookie; nothing else is handed over, and only to who asks.
    const wanted = Array.isArray(options.wantHeaders) ? options.wantHeaders : []
    const seen = wanted.length === 0 ? null : {
      headers: Object.fromEntries(wanted.filter((n) => n !== 'set-cookie').map((n) => [n, res.headers.get(n)])),
      cookies: wanted.includes('set-cookie') ? res.headers.getSetCookie() : [],
    }
    // `raw`: the caller wants the text as it came (a logo is an SVG, not JSON); it checks what it got.
    if (options.raw === true) return { status: res.status, body: null, text: got.text }
    let parsed = null
    let readable = true
    try { parsed = JSON.parse(got.text) } catch (e) { parsed = null; readable = got.text.trim() === '' }
    if (readable !== true && res.status >= 200 && res.status < 300) return { status: 0, body: null, error: 'invalid_response' }
    // When the workspace asks its members for a second factor, a member who has none is told when the grace ends on every answer of that workspace.
    const grace = res.headers !== undefined && res.headers !== null && typeof res.headers.get === 'function' ? res.headers.get('x-kybernos-mfa-grace-ends') : null
    // The server's own clock, for the times it names (a used-up window comes back at ITS time; the person's clock can be hours off).
    const date = res.headers !== undefined && res.headers !== null && typeof res.headers.get === 'function' ? res.headers.get('date') : null
    return { status: res.status, body: parsed, grace: typeof grace === 'string' && grace !== '' ? grace : null, date: typeof date === 'string' && date !== '' ? date : null, ...seen }
  } catch (e) {
    return { status: 0, body: null, error: String((e && e.message) || e) }
  } finally {
    clearTimeout(timer)
  }
}

// ── A token the server refuses ──────────────────────────────────────────────────────────────────────────────────────
// A device revoked from the account page, or a server on a new database, answers 401 to everything the host asks with the token. Only the 5-minute read (below) used
// to notice: the footer kept the account's name for minutes, « Team settings » said « try again in a moment » for a thing that never works again, and a chat failed
// with an engine error. Now the FIRST refused call asks the server once more, on the route that decides it (/v1/workspaces, the historical one: any other route may
// refuse a token that is fine, the /v1/me lesson), and ends the connection if that is refused too. One check at a time, and a check that finds the token fine is not
// repeated for a few seconds.
let refusalCheck = null
let refusalCheckedAt = 0
/** True when the server's own envelope says 401: the answer of a server that does not accept this token (not a firewall's page, not a cloud computer's route list). */
const tokenRefused = (res) => res !== null && res !== undefined && res.status === 401 && isServerRefusal(res.body) && res.body.error !== 'computer_route_not_allowed'
/** Asks /v1/workspaces with `token`; ends the connection when the server refuses it. Resolves true when that connection is over (now, or already), false when the token holds. */
const confirmRefusal = (token) => {
  if (refusalCheck !== null) return refusalCheck
  const current = readState()
  if (isConnected(current) !== true || current.token !== token) return Promise.resolve(readEnded() !== null)
  if (Date.now() - refusalCheckedAt < PROFILE_REFRESH_TUNING.probeGapMs) return Promise.resolve(false)
  refusalCheck = (async () => {
    try {
      const ws = await apiFetch('/v1/workspaces', { token })
      refusalCheckedAt = Date.now()
      if ((ws.status === 401 || ws.status === 403) && isServerRefusal(ws.body) && ws.body.error !== 'computer_route_not_allowed') {
        const now = readState()
        if (isConnected(now) === true && now.token === token) await endSession(now)
        return true
      }
      return false
    } catch (e) { return false } finally { refusalCheck = null }
  })()
  return refusalCheck
}
/** `apiFetch`, plus: a 401 of the server on a call that carried the device token starts the check above (in the background: this call's answer is not delayed). A caller that
 *  wants to tell the person at once awaits `sessionEndedBy`. */
const apiCall = async (path, options = {}) => {
  const res = await apiFetch(path, options)
  if (typeof options.token === 'string' && options.base === undefined && tokenRefused(res) === true) void confirmRefusal(options.token)
  return res
}
/** After a call that came back refused: true when the check confirms the connection is over. Never throws. */
const sessionEndedBy = async (res, token) => {
  if (tokenRefused(res) !== true) return false
  try { return await confirmRefusal(token) } catch (e) { return false }
}

// ── Operations ──────────────────────────────────────────────────────────────

const startPairing = async () => {
  const current = readState()
  if (isConnected(current)) return { ok: true, connected: true, state: publicState(current) }
  const res = await apiCall('/v1/device/start', {
    method: 'POST',
    body: { client: CLIENT_NAME, version: CLIENT_VERSION, device_label: deviceLabel() },
  })
  if (res.status !== 200 || res.body === null || typeof res.body.device_id !== 'string') {
    // Status 0 is the network (down, refused, timed out, a body that was not JSON): « cannot reach », not « the server said no ».
    // The server that did not answer is NAMED (label and host), so the sign-in card can say which one and offer another (R-V-06).
    return { ok: false, error: res.status === 429 ? 'trop_de_demandes' : (res.status === 0 ? 'reseau' : 'demarrage_impossible'), status: res.status, ...(res.status === 0 ? { server: serverIdentity() } : {}) }
  }
  const ttl = typeof res.body.expires_in === 'number' ? res.body.expires_in : 600
  const state = {
    device_id: res.body.device_id,
    device_secret: res.body.device_secret,
    user_code: res.body.user_code,
    activation_url: res.body.activation_url,
    expires_at: new Date(Date.now() + ttl * 1000).toISOString(),
    created_at: new Date().toISOString(),
    api: resolveApi(),
    device_label: deviceLabel(),
  }
  writeState(state)
  // The person has acted on « session ended »: a pairing is under way, the marker has done its job.
  try { rmSync(endedFile(), { force: true }) } catch (e) { /* already absent */ }
  return { ok: true, connected: false, status: 'pending', pairing: publicPairing(state) }
}

/** This computer's token has arrived (a claimed pairing, or the enrolment after a sign-in by e-mail code): it is kept, the account is read and
 *  its models are imported. `from` says which server it came from and how this computer is named there. */
const adoptToken = async (claimed, from = {}) => {
  const next = {
    token: claimed.token,
    user: claimed.user !== undefined ? claimed.user : null,
    expires_at: claimed.expires_at !== undefined ? claimed.expires_at : null,
    connected_at: new Date().toISOString(),
    api: from.api !== undefined ? from.api : resolveApi(),
    device_label: from.device_label !== undefined ? from.device_label : deviceLabel(),
  }
  writeState(next)
  // Connected again: « session ended » is over (the pairing already cleared it; this is for a claim that came by another way).
  try { rmSync(endedFile(), { force: true }) } catch (e) { /* already absent */ }
  // The claim carries the person, not their workspaces: read them (and the active space's plan) NOW, so the card, the model route's
  // workspace header and the Team features start from the right space instead of the account-level word, until a page asks. This
  // imports the catalogue too (cause `claim`); a server that cannot answer the lists leaves the claim standing, and the import
  // below is the old behaviour.
  const fresh = await readProfile('claim').catch(() => null)
  if (fresh !== null && fresh.ok === true && fresh.connected === true) {
    return { ok: true, connected: true, state: fresh.state, models: fresh.models, import_error: fresh.import_error }
  }
  if (fresh !== null && fresh.connected === false && fresh.status === 'revoked') return { ok: true, connected: false, status: 'revoked' }
  // Sign-in = catalogue import (cloud feature no. 1). The import never
  // throws and never calls into question the claim that has just succeeded:
  // an unavailable catalogue shows, gets resynchronised, blocks nothing.
  const imported = await importCatalog('claim')
  return {
    ok: true,
    connected: true,
    state: publicState(next),
    models: imported.summary !== undefined ? imported.summary : null,
    import_error: imported.ok === true ? undefined : imported.error,
  }
}

const pollPairingOnce = async () => {
  const state = readState()
  if (isConnected(state)) return { ok: true, connected: true, state: publicState(state) }
  if (state === null || typeof state.device_secret !== 'string') {
    return { ok: true, connected: false, status: 'none' }
  }
  const res = await apiCall('/v1/device/poll', {
    method: 'POST',
    body: { device_id: state.device_id, device_secret: state.device_secret },
  })
  if (res.status === 0) return { ok: false, error: 'reseau', status: 0, server: serverIdentity() }
  // Only the server's own verdict ends a pairing. A rate limit, a 5xx, a proxy page or a reply without a status says nothing about
  // the request: the pairing stays (it expires by itself), and the page tries again. Forgetting it here also lost a claim whose
  // answer had not come through.
  if (res.status === 429) return { ok: false, error: 'trop_de_demandes', status: 429 }
  const verdicts = ['pending', 'claimed', 'denied', 'expired']
  if (res.status !== 200 || res.body === null || typeof res.body !== 'object' || verdicts.indexOf(res.body.status) < 0) return { ok: false, error: 'reponse_illisible', status: res.status }
  const status = res.body.status
  // End of the pairing: the device secret and the code disappear here.
  if (status === 'claimed' && typeof res.body.token === 'string') return adoptToken(res.body, state)
  if (status === 'pending') {
    return { ok: true, connected: false, status: 'pending', pairing: publicPairing(state) }
  }
  // denied / expired: the request is dead, we forget everything (the user will
  // start another one; the server never re-mints a request that has already been handled).
  // Only that request: a sign-in by e-mail code that finished while this poll was away keeps its connection.
  const now = readState()
  if (now !== null && now.device_secret === state.device_secret) clearState()
  return { ok: true, connected: false, status }
}

// The footer asks as soon as a pairing is under way (so a refusal or an expiry is told where the person looks) and so does the card, when it is open: two askers at once
// make ONE call, because the server hands the token to the first one that asks after the claim, and both must hear the same verdict.
let pollFlight = null
const pollPairing = () => {
  if (pollFlight !== null) return pollFlight
  pollFlight = pollPairingOnce().finally(() => { pollFlight = null })
  return pollFlight
}

// Signing in with a code sent by e-mail, typed in the app (signin-email.mjs). `apiFetch`, not `apiCall`: the bearer of these calls is a
// short session, and a refusal of it says nothing about the device token.
const emailSignIn = createEmailSignIn({
  call: (path, options) => apiFetch(path, options),
  adopt: (claimed) => adoptToken(claimed),
  connected: () => { const state = readState(); return isConnected(state) ? { ok: true, connected: true, state: publicState(state) } : null },
  identity: () => ({ client: CLIENT_NAME, version: CLIENT_VERSION, device_label: deviceLabel() }),
  origin: () => new URL(resolveApi()).origin,
})

// The person's own subscription, shown and managed in the app (subscription.mjs), and what they buy there (pay.mjs). It is the person's own space
// whatever the active one is: a team is managed on the server's pages.
const ownSpace = () => {
  const state = readState()
  if (isConnected(state) !== true) return { error: 'not_connected' }
  const list = Array.isArray(state.workspaces) ? state.workspaces : []
  const mine = list.find((w) => w !== null && typeof w === 'object' && typeof w.id === 'string' && (w.personal === true || w.name === 'My workspace'))
  return mine === undefined ? { error: 'no_personal_space' } : { token: state.token, workspaceId: mine.id }
}
const ownSubscription = createSubscription({
  call: (path, options) => apiCall(path, options),
  ownSpace,
  ended: (res, token) => sessionEndedBy(res, token),
})
const payments = createPayments({
  call: (path, options) => apiCall(path, options),
  ownSpace,
  ended: (res, token) => sessionEndedBy(res, token),
  handOver: (req, body, url, deps, extra) => openOrHandBack(req, body, url, deps, extra),
})
/** The budgets, and whether the person's own space is the active one: the alert above the composer speaks of them only then (a team has its own notices). */
const ownBudgets = async (fresh) => {
  const answer = await ownSubscription.budgets(fresh)
  if (answer.ok !== true) return answer
  const own = ownSpace()
  return { ...answer, active: own.error === undefined && espaceActif(readState()) === own.workspaceId }
}

const statusRoute = () => {
  const state = readState()
  if (isConnected(state)) return { ok: true, connected: true, state: publicState(state) }
  if (state !== null && typeof state.device_secret === 'string') {
    return { ok: true, connected: false, status: 'pending', pairing: publicPairing(state) }
  }
  // A connection the server ended (a revoked device, a new database) is « revoked », with when: the footer says « Sign in again », not the plain signed-out words.
  const ended = readEnded()
  if (ended !== null) return { ok: true, connected: false, status: 'revoked', ended }
  // The connection file is there but neither it nor its copy can be read (damaged, cut): not « never connected » and not « ended by the server », and the footer says so (L3-83).
  if (stateUnreadable()) return { ok: true, connected: false, status: 'unreadable' }
  return { ok: true, connected: false, status: 'none' }
}

/** Does the server's catalogue for the active space list other models than the route holds? One read; nothing is written here, and the plan is
 *  not part of the comparison (a plan change alone has never rewritten the route). A server that cannot answer says « no change ». */
const catalogChanged = async (state, known) => {
  if (server().profile.services.llm === false || known === null || Array.isArray(known.ids) !== true) return false
  const cat = await fetchCatalog(state)
  if (cat.ok !== true) return false
  const key = (ids) => ids.slice().sort().join('\n')
  return key(known.ids) !== key(cat.models.map((e) => e.id)) || (known.embed === undefined || known.embed === null ? null : known.embed) !== (cat.embed === undefined || cat.embed === null ? null : cat.embed)
    || creationKey(known.creation).join('\n') !== creationKey(cat.creation).join('\n')
    || key(Array.isArray(known.vision) ? known.vision : []) !== key(visionIds(cat.models))
    || key(Array.isArray(known.reasoning) ? known.reasoning : []) !== key(reasoningKey(cat.models))
    || key(Array.isArray(known.dims) ? known.dims : []) !== key(dimsKey(cat.models))
    // A price or a provider's answer (zero retention, region) changed on the server: AI Routing chooses by them (2026-12-08, they stayed stale until a manual sync).
    || priceKey(known.prices).join('\n') !== priceKey(cat.prices).join('\n')
    || factsKey(known.facts).join('\n') !== factsKey(cat.facts).join('\n')
}

/** The server's own error envelope (`{ error: 'unauthorized', message, request_id }`), as opposed to JSON some intermediary wrote. */
const isServerRefusal = (body) => body !== null && typeof body === 'object' && Array.isArray(body) !== true && typeof body.error === 'string' && body.error !== ''

const readProfile = async (cause) => {
  const state = readState()
  if (!isConnected(state)) return { ok: true, connected: false, status: 'none' }
  // Two reads in parallel: the profile (/v1/me, added server-side for
  // this plugin) and the workspaces. The profile makes the NAME and the PLAN live
  // — without it, the identity would stay frozen at the moment of the claim: a name
  // filled in or a plan upgrade later would never come up.
  const [me, ws] = await Promise.all([
    apiCall('/v1/me', { token: state.token }),
    apiCall('/v1/workspaces', { token: state.token }),
  ])
  // Revocation is decided on /v1/workspaces, the historical route: it
  // answers 401/403 as soon as the token is dead. /v1/me is an ENRICHMENT —
  // a 401 on it never signs out. This is not theoretical: at the first
  // deployment of /v1/me, the route answered 401 to a valid token (it
  // fell into the middleware's « master key » regime); relying on it to
  // sign out would have ejected every user over a server bug.
  // Only the server's own refusal is a revocation: a firewall's or a proxy's page that says 401 / 403 is not the server speaking about
  // this token, and signing the person out on it also throws away the models imported for them. JSON alone does not make it the server
  // (a gateway answers `{}`, `[]` or `{ message: 'Forbidden' }` too): the server's error envelope names its error as a string.
  // `computer_route_not_allowed` is a cloud computer's restricted token meeting a route outside its list: the token is alive, nothing was revoked.
  if ((ws.status === 401 || ws.status === 403) && isServerRefusal(ws.body) && ws.body.error !== 'computer_route_not_allowed') {
    // Token revoked from the Kybernos app → « Reconnection required ». The
    // imported models would no longer be of any use (the proxy would refuse the
    // calls): they leave with the session, and the footer is told why (the ended marker).
    await endSession(state)
    return { ok: true, connected: false, status: 'revoked' }
  }
  // Anything but the list itself (a portal's page, an empty body, another shape) keeps the list the person has: only the server's own
  // `{ workspaces: [] }` empties it.
  if (ws.status !== 200 || ws.body === null || typeof ws.body !== 'object' || Array.isArray(ws.body.workspaces) !== true) return { ok: false, error: 'profil_indisponible', status: ws.status }
  const workspaces = ws.body.workspaces
  // /v1/me absent (older server: 404), broken (401/403) or down:
  // we keep the cached user and do NOT break the refresh. The email
  // is never overwritten — it only comes from the claim (the /v1/* identity does not
  // carry it).
  const profile = me.status === 200 && me.body !== null && typeof me.body === 'object' ? me.body : null
  const user = mergeUser(state.user, profile)
  const next = Object.assign({}, state, { user, workspaces, refreshed_at: new Date().toISOString() })
  // The plan of the active space; a read that fails keeps the one already known for the SAME space, never another's.
  const activeId = espaceActif(next)
  const spacePlan = await readSpacePlan(state, activeId)
  next.space_plan = spacePlan !== null ? spacePlan : (state.space_plan !== undefined && state.space_plan !== null && state.space_plan.workspace_id === activeId ? state.space_plan : null)
  writeState(keepingLatestChoice(next))
  // Cloud feature no. 1: if nothing has been imported yet (old state
  // file, DSH updated), the refresh imports in its turn. Otherwise, the plan
  // reported by /v1/me is reflected in the summary — the catalogue itself
  // is only re-downloaded on the manual sync (it is not filtered by plan:
  // the subscription is applied by the proxy, request by request).
  let models = null
  let import_error
  const known = state.models !== undefined && state.models !== null ? state.models : null
  const routeSpace = known !== null && typeof known.workspace === 'string' ? known.workspace : null
  if (known === null || known.provider !== PROVIDER_ID || routeSpace !== activeId) {
    // Nothing imported yet, or the route names another space than the active one (the list of spaces was not known at the claim, or the active one
    // is gone): import for the active space. An import for the same space is a no-op (fingerprint), so this is not churn.
    const imported = await importCatalog(cause)
    models = imported.summary !== undefined ? imported.summary : null
    if (imported.ok !== true) import_error = imported.error
  } else if (await catalogChanged(next, known)) {
    // The models of this space changed on the server (an owner shared a model with the team, or took one away): the route is rewritten.
    const imported = await importCatalog('refresh', { force: true })
    models = imported.summary !== undefined ? imported.summary : null
    if (imported.ok !== true) import_error = imported.error
  } else if (known.plan !== userPlan(next)) {
    const merged = Object.assign({}, known, { plan: userPlan(next) })
    writeState(keepingLatestChoice(Object.assign({}, next, { models: merged })))
    models = publicModels(merged)
  } else {
    models = publicModels(known)
  }
  return { ok: true, connected: true, state: publicState(readState()), models, ...(import_error !== undefined ? { import_error } : {}) }
}
/** Route: read the profile, the workspaces and the active space's plan again. The page that asks on a timer or a focus (the footer: a role changed, a removal, a team joined elsewhere) says
 *  `max_age_ms`: a read younger than that is not repeated, so several windows, or a focus event after a timer, cost the server one read, not one each. A page that wants the truth
 *  now (the open Cloud window, after a payment) says nothing and always reads. */
const REFRESH_MAX_AGE_CEILING_MS = 10 * 60 * 1000
const refreshProfile = (req, body) => {
  const asked = body !== null && typeof body === 'object' ? Number(body.max_age_ms) : 0
  if (Number.isFinite(asked) && asked > 0) {
    const state = readState()
    const at = isConnected(state) && typeof state.refreshed_at === 'string' ? Date.parse(state.refreshed_at) : NaN
    if (Number.isFinite(at) && Date.now() - at >= 0 && Date.now() - at < Math.min(asked, REFRESH_MAX_AGE_CEILING_MS)) return Promise.resolve({ ok: true, connected: true, state: publicState(state), skipped: true })
  }
  return readProfile('refresh')
}

// ── Keeping the account's picture current ─────────────────────────────────────────────────────────────────────────────
// The list of workspaces, the active one, its plan and the model route's `x-kybernos-workspace` are read at the claim and whenever a page asks
// (`/refresh`). Nothing else read them: a person removed from a team, a team deleted, a plan changed on the web or a token revoked from the account
// page left DSH naming a workspace the server no longer knew (every model call a 404 about a header the person never wrote, a card still showing
// the old plan) until they happened to open the account page. A slow tick, no page needed, so a headless DSH heals too. Never throws, never
// overlaps itself, and a read the server could not answer changes nothing (readProfile keeps the picture it has).
// `probeGapMs`: after a refused call found the token fine (a route's own 401), the same question is not asked again for this long.
const PROFILE_REFRESH_TUNING = { firstMs: 3000, tickMs: 5 * 60 * 1000, probeGapMs: 5000 }
let profileRefreshing = false
const profileRefreshTick = async () => {
  if (profileRefreshing === true) return null
  if (isConnected(readState()) !== true) return null
  profileRefreshing = true
  try { return await readProfile('refresh') } catch (e) { return null } finally { profileRefreshing = false }
}

const disconnect = async () => {
  const state = readState()
  const token = isConnected(state) ? state.token : null
  // The catalogue import lives in settings.yaml + the credentials store:
  // it leaves with the session, BEFORE the state file disappears
  // (removeImportedCatalog needs the state to know what it put there).
  await removeImportedCatalog(state)
  clearState()
  // A team's own DSH holds a copy of the personal DSH's session (seedTeamHome): leaving it must not revoke the one the personal DSH is still using.
  if (token === null || pinnedSpace() !== '') return { ok: true, revoked: false, status: 0 }
  const res = await apiCall('/v1/session', { method: 'DELETE', token })
  return { ok: true, revoked: res.status === 204 || res.status === 200, status: res.status }
}

// ── Kybernos LiteLLM model catalogue ────────────────────────────────────────
//
// When the user is signed in, DSH AUTOMATICALLY imports the models
// that the Kybernos LiteLLM proxy exposes (`GET /v1/models`, standard
// OpenAI-compatible list) into the harness: a `kybernos` provider route in
// `settings.yaml` (namespace `llm-pi-ai`) + the `kys-…` token set as
// the `KYBERNOS_API_KEY` credential. The proxy itself does the exchange
// session→personal key (session_token_swap): the session token IS
// the call identifier, and the subscription is applied proxy-side, on every
// request (plan gating, fail-closed) — never duplicated here.
//
// Triggers: at the claim (sign-in), at DSH start-up if already signed in,
// at the refresh if nothing has been imported yet, and on demand (POST
// /kybernos-cloud/models/sync, « Re-import » button). Sign-out and
// revocation remove the route and the credential — but ONLY what
// THIS feature put there (traced in the state: models.provider).
//
// Invariants: the token never leaves here (neither response nor log); a
// catalogue 401 NEVER signs out (the /v1/me lesson: revocation is decided
// on /v1/workspaces); the settings write goes through the `settings` service
// (the same path as the native Models page), errors degrade without
// ever breaking the pairing.

const CRED_REF = 'KYBERNOS_API_KEY'
const PROVIDER_ID = 'kybernos'
const PROVIDER_DISPLAY = 'Kybernos Cloud'

let hostCtx = null

/** A harness service, or null when the deployment does not mount it:
 *  settings and credentials are optional — their absence degrades the import
 *  (catalogue remembered, writes skipped) instead of breaking it. */
const service = (name) => {
  if (hostCtx === null || typeof hostCtx.get !== 'function') return null
  const svc = hostCtx.get(name)
  return svc === undefined ? null : svc
}

/** The current plan (may be absent from the profile). */
const userPlan = (state) => {
  const user = state !== null && state.user !== undefined && state.user !== null ? state.user : {}
  return typeof user.plan === 'string' ? user.plan : null
}

/** OpenAI-compatible base of the proxy: the Kybernos API + /v1 (chat completions,
 *  models). The server's kys→sk swap covers these native routes. */
const baseUrl = (state) => {
  const profile = server().profile
  // The profile names its LLM service when it has a separate one (DSH never deduces it from the account address); a server
  // with no LLM has no base at all, and importCatalog() does not reach this.
  if (typeof profile.services.llm === 'string') return llmBase(profile)
  const api = state !== null && typeof state.api === 'string' && state.api !== '' ? state.api : resolveApi()
  return api.replace(/\/+$/, '') + '/v1'
}

const fetchCatalog = async (state) => {
  // The catalogue is read where the route will point: the profile's LLM service when it has one, else the account API.
  const llm = server().profile.services.llm
  const res = await apiCall('/v1/models', { token: state.token, base: typeof llm === 'string' ? llm : undefined, headers: spaceHeaders(state) })
  if (res.status === 401 || res.status === 403) return { ok: false, error: 'catalogue_refuse', status: res.status }
  if (res.status !== 200 || res.body === null) {
    return { ok: false, error: res.status === 0 ? 'reseau' : 'catalogue_indisponible', status: res.status }
  }
  const parsed = parseCatalogIds(res.body)
  if (parsed === null) return { ok: false, error: 'catalogue_illisible', status: res.status }
  return { ok: true, models: parsed.models, embed: parsed.embed, creation: parsed.creation, cheapest: parsed.cheapest === undefined ? null : parsed.cheapest, prices: parsed.prices === undefined ? {} : parsed.prices, facts: parsed.facts === undefined ? {} : parsed.facts }
}

/** The workspace a model call is billed to is named by the CALLER (`x-kybernos-workspace`); without it the server bills the person's PERSONAL
 *  workspace. DSH's chat has nothing else to say it with, so the route carries the ACTIVE space's id: the one the Cloud card shows, and the one
 *  whose plan, pool and shared models (a team's own `byok/…` models) the person is meant to use. No known space, no header (the server's default). */
const SPACE_HEADER = 'x-kybernos-workspace'
const spaceHeaders = (state) => {
  const id = espaceActif(state)
  return id !== null ? { [SPACE_HEADER]: id } : undefined
}

/** The provider route written in `llm-pi-ai.providers.kybernos`. apiKeyEnv is
 *  a REFERENCE: the token lives in the credentials store, not here. */
const providerValue = (state, entries) => {
  const headers = spaceHeaders(state)
  return {
    displayName: PROVIDER_DISPLAY,
    api: 'openai-completions',
    baseURL: baseUrl(state),
    apiKeyEnv: CRED_REF,
    ...(headers !== undefined ? { headers } : {}),
    models: entries,
  }
}

/** Already imported identically? (comparison of sorted ids + plan + base) */
const catalogFingerprint = (state, entries, plan, embed, space, creation, vision, prices, reasoning, facts, dims) => JSON.stringify([
  baseUrl(state),
  plan,
  entries.map((e) => e.id).slice().sort(),
  embed === undefined || embed === null ? null : embed,
  typeof space === 'string' ? space : null,
  creationKey(creation),
  Array.isArray(vision) ? vision : [],
  priceKey(prices),
  Array.isArray(reasoning) ? reasoning.slice().sort() : [],
  factsKey(facts),
  Array.isArray(dims) ? dims.slice().sort() : [],
])

/** Import (or refresh): catalogue → settings → credential → state.
 *  Never throws: each failure is an explicit reason in the response. */
const importLlmCatalog = async (cause, options = {}) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: true, connected: false, status: 'none' }
  // Switched off by the person (AI Providers and Models): signed in as before, but the engine keeps no Kybernos Cloud model.
  if (state.models_off === true) {
    if (await removeCloudModels(state)) { const next = Object.assign({}, latestOr(state)); delete next.models; writeState(keepingLatestChoice(next)) }
    return { ok: true, connected: true, off: true, summary: null }
  }
  if (server().profile.services.llm === false) {
    const gone = await removeImportedCatalog(state)
    if (gone.removed === true) { const next = Object.assign({}, latestOr(state)); delete next.models; writeState(keepingLatestChoice(next)) }
    return { ok: true, connected: true, no_llm: true, summary: null }
  }
  const cat = await fetchCatalog(state)
  if (cat.ok !== true) {
    // A 401 from the catalogue does NOT sign out (same lesson as /v1/me):
    // revocation stays decided on /v1/workspaces; the previous import stays
    // in place (stale) until that verdict.
    return { ok: false, error: cat.error, status: cat.status, summary: publicModels(state.models) }
  }
  const plan = userPlan(state)
  // Already imported identically → no write (no settings churn on
  // every refresh); the manual resynchronisation always rewrites.
  const known = state.models !== undefined && state.models !== null ? state.models : null
  if (options.force !== true && known !== null && known.provider === PROVIDER_ID
    && known.settings === true && known.credential === true
    && known.plan === plan && known.base_url === baseUrl(state)
    && Array.isArray(known.ids) === true
    && catalogFingerprint(state, known.ids.map((id) => ({ id })), plan, known.embed, known.workspace, known.creation, known.vision, known.prices, known.reasoning, known.facts, known.dims) === catalogFingerprint(state, cat.models, plan, cat.embed, espaceActif(state), cat.creation, visionIds(cat.models), cat.prices, reasoningKey(cat.models), cat.facts, dimsKey(cat.models))
    && routeHolds(liveRouteIds(), known.ids)) {
    if (appliedServerId() === null) markApplied()   // an install from before servers existed: this route is the active server's
    return { ok: true, connected: true, current: true, summary: publicModels(known) }
  }
  const settingsOut = await writeProviderRoute(state, cat.models)
  let credentialStored = false
  if (settingsOut.wrote === true) credentialStored = await storeCredential(state.token)
  const models = {
    imported_at: new Date().toISOString(),
    cause: typeof cause === 'string' ? cause : 'auto',
    plan,
    count: cat.models.length,
    ids: cat.models.map((e) => e.id),
    embed: cat.embed,
    creation: cat.creation,
    cheapest: cat.cheapest,
    prices: cat.prices,
    // What the server says of each model's provider: zero retention and region (see `chatFacts`).
    facts: cat.facts === undefined ? {} : cat.facts,
    // The models that read pictures (`input: [text, image]` in the route): an import from before this field has none, and is rewritten once if the server lists some.
    vision: visionIds(cat.models),
    // The models that think, with their levels (see `reasoningEffortsOf`).
    reasoning: reasoningKey(cat.models),
    // Context/output dimensions so older imports with maxTokens >= contextWindow are rewritten once.
    dims: dimsKey(cat.models),
    // The space this route names on every call (and whose catalogue it lists): a later refresh compares it with the active one.
    workspace: espaceActif(state),
    provider: PROVIDER_ID,
    base_url: baseUrl(state),
    settings: settingsOut.wrote === true,
    credential: credentialStored,
    reason: settingsOut.wrote === true ? null : (settingsOut.reason || 'settings_absent'),
  }
  writeState(keepingLatestChoice(Object.assign({}, latestOr(state), { models })))
  if (settingsOut.wrote === true) markApplied()
  return {
    ok: true,
    connected: true,
    current: false,
    wrote: settingsOut.wrote === true,
    reason: settingsOut.wrote === true ? null : (settingsOut.reason || 'settings_absent'),
    summary: publicModels(models),
  }
}

const writeProviderRoute = async (state, entries) => {
  const svc = service('settings')
  if (svc === null || typeof svc.mutate !== 'function') return { wrote: false, reason: 'settings_absent' }
  // A space whose plan has no Kybernos Cloud model (a team that only has the Cloud GPU): the engine refuses a route with no model, and a route
  // left from another space would then hold every turn as « billed to another team » (seen live 2026-12-11). No model, no route.
  if (!Array.isArray(entries) || entries.length === 0) {
    try { await svc.mutate('llm-pi-ai', [{ op: 'unset', path: ['providers', PROVIDER_ID] }], undefined) } catch (e) { /* already absent */ }
    return { wrote: true, empty: true }
  }
  try {
    await svc.mutate('llm-pi-ai', [{ op: 'set', path: ['providers', PROVIDER_ID], value: providerValue(state, entries) }], undefined)
    return { wrote: true }
  } catch (e) {
    console.error('[kybernos-cloud] ecriture settings llm-pi-ai refusee : ' + String((e && e.message) || e))
    return { wrote: false, reason: 'settings_refuse' }
  }
}

const storeCredential = async (token) => {
  const cred = service('credentials')
  if (cred === null || typeof cred.set !== 'function') return false
  try { await cred.set(CRED_REF, token); return true } catch (e) {
    console.error('[kybernos-cloud] stockage credential ' + CRED_REF + ' refuse : ' + String((e && e.message) || e))
    return false
  }
}

/** Removes WHAT THIS FEATURE put there: the `providers.kybernos` route
 *  and the credential — never a kybernos route written by hand before
 *  the pairing (models.provider absent → no-op). */
const removeImportedCatalog = async (state) => {
  try { await gpuRoute.remove() } catch (e) { /* the next sync tries again */ }
  return removeCloudModels(state, true)
}

/** The Kybernos Cloud route alone (« Mon GPU » stays). `true`: signing out, `out` says what went. */
const removeCloudModels = async (state, full = false) => {
  const imported = state !== null && state.models !== undefined && state.models !== null
    && state.models.provider === PROVIDER_ID
  if (imported !== true) return full ? { removed: false } : false
  const out = { removed: true, settings: false, credential: false }
  const svc = service('settings')
  if (svc !== null && typeof svc.mutate === 'function') {
    try { await svc.mutate('llm-pi-ai', [{ op: 'unset', path: ['providers', PROVIDER_ID] }], undefined); out.settings = true } catch (e) {
      console.error('[kybernos-cloud] retrait providers.kybernos refuse : ' + String((e && e.message) || e))
    }
  }
  if (state.models.provider === PROVIDER_ID) {
    // The credential is always ours after an import (the set overwrites it on
    // every successful import): we remove it unconditionally, regardless of the LAST
    // summary — a degraded sync may have left a credential from an earlier
    // import. Removing an absent ref is a no-op.
    const cred = service('credentials')
    if (cred !== null && typeof cred.unset === 'function') {
      try { await cred.unset(CRED_REF); out.credential = true } catch (e) { /* left behind, with no consumer */ }
    }
  }
  return full ? out : out.settings
}

// ── « Mon GPU » (gpu-route.mjs) ─────────────────────────────────────────────────────────────────────────────────────
// The text models of the active space's GPUs, as a provider route of the engine whose address is this DSH: the request the engine builds (memory, skills, context
// included) goes from here to the GPU with a token signed for that one task, never through the server and never written down. Kept in line with the server on every
// import of the catalogue (sign-in, refresh, a switch of space), taken away on sign-out.
const gpuMarkFile = () => join(dshHome(), 'kybernos', 'gpu-route.json')
// Preferences outlive sign-out, but must never migrate to another account, space or server.
const gpuScope = () => {
  const state = readState()
  if (!isConnected(state) || server().profile.services.llm === false) return null
  const user = state.user?.id
  const space = espaceActif(state)
  if (typeof user !== 'string' || !user.trim() || !space) return null
  return createHash('sha256').update(JSON.stringify([resolveApi(), user, space])).digest('hex')
}
const gpuPreferenceFile = (scope) => join(dshHome(), 'kybernos', 'gpu-provider', scope + '.json')
const activeSpaceIsTeam = (state) => {
  const id = espaceActif(state)
  const w = (state !== null && Array.isArray(state.workspaces) ? state.workspaces : []).find((x) => x !== null && typeof x === 'object' && x.id === id)
  return w !== undefined && w.personal !== true && w.name !== 'My workspace'
}
const gpuRoute = createGpuRoute({
  keyFile: () => join(dshHome(), 'kybernos', 'gpu-local-key'),
  scope: gpuScope,
  preferenceFile: gpuPreferenceFile,
  writePreference: (scope, value) => {
    const file = gpuPreferenceFile(scope)
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    writeAtomic(file, JSON.stringify(value) + '\n', false)
  },
  connected: () => isConnected(readState()) === true && server().profile.services.llm !== false,
  team: () => activeSpaceIsTeam(readState()),
  port: () => (Number.isInteger(listenPort) ? listenPort : (Number.parseInt(String(process.env.DSH_WEB_PORT || ''), 10) || DEFAULT_DSH_PORT)),
  settings: () => service('settings'),
  credentials: () => service('credentials'),
  listModels: () => { const st = readState(); return apiFetch('/v1/gpu/models', { token: st.token, headers: spaceHeaders(st) }) },
  openJob: (body) => { const st = readState(); return apiFetch('/v1/gpu/jobs', { method: 'POST', token: st.token, headers: spaceHeaders(st), body }) },
  endJob: (id, failed) => { const st = readState(); return apiFetch('/v1/gpu/jobs/' + encodeURIComponent(id) + '/end', { method: 'POST', token: st.token, headers: spaceHeaders(st), body: { failed: failed === true } }) },
  leaveLine: (id) => { const st = readState(); return apiFetch('/v1/gpu/waits/' + encodeURIComponent(id), { method: 'DELETE', token: st.token, headers: spaceHeaders(st) }) },
  readMark: () => readObjectFile(gpuMarkFile()),
  writeMark: (m) => { try { mkdirSync(dirname(gpuMarkFile()), { recursive: true }); writeAtomic(gpuMarkFile(), JSON.stringify(m) + '\n', false) } catch (e) { /* written again at the next sync */ } },
  log: (m) => console.log('[kybernos-cloud] ' + m),
})
/** The catalogue, then « Mon GPU » beside it (its failures never change the catalogue's answer). */
const importCatalog = async (cause, options = {}) => {
  const out = await importLlmCatalog(cause, options)
  // Awaited (they never throw): the requests they make belong to this import, not to whatever comes next.
  await Promise.all([gpuRoute.sync(), noteGpuBlocked()])
  return out
}
/** Whether the Kybernos GPU refuses this space's next task for want of balance (`start_blocked`): Auto Mode then never sends a chat there (R22-36: a phone
 *  number in a message sent it to a GPU nobody had paid for, and the chat stopped). An answer that is not one changes nothing. */
const noteGpuBlocked = async () => {
  try {
    const st = readState()
    if (isConnected(st) !== true || server().profile.services.llm === false) return
    const space = espaceActif(st)
    const r = await apiFetch('/v1/gpu/offer', { token: st.token, headers: spaceHeaders(st) })
    if (r.status !== 200 || r.body === null || typeof r.body !== 'object') return
    const now = readState()
    const blocked = r.body.start_blocked === true || r.body.enabled === false
    if (isConnected(now) !== true || espaceActif(now) !== space || (now.gpu_blocked === true) === blocked) return
    writeState(keepingLatestChoice(Object.assign({}, latestOr(now), { gpu_blocked: blocked })))
  } catch (e) { /* the last known answer stays */ }
}

/** What the composer's panel lists under Creations. Two reads of the server; one that fails leaves its models out, and is said (`partial`). */
/** The settings.json the bundles share, as it is now; {} when it cannot be read. */
const sharedSettings = () => { try { const s = JSON.parse(readFileSync(join(dshHome(), 'kybernos', 'settings.json'), 'utf8')); return s !== null && typeof s === 'object' ? s : {} } catch (e) { return {} } }
const creationsRoute = async () => {
  const st = readState()
  if (isConnected(st) !== true || server().profile.services.llm === false) return { ok: true, connected: false, ...creationsView({ cloud: null, offer: null }) }
  const read = (path) => apiCall(path, { token: st.token, headers: spaceHeaders(st) })
  const [models, offer] = await Promise.all([read('/v1/models'), read('/v1/gpu/offer')])
  const missing = [...(models.status === 200 ? [] : ['cloud']), ...(offer.status === 200 ? [] : ['gpu'])]
  const view = creationsView({ cloud: models.status === 200 ? models.body : null, offer: offer.status === 200 ? offer.body : null })
  return { ok: true, connected: true, ...(missing.length > 0 ? { partial: missing } : {}), ...view, best: await bestOf(view, sharedSettings(), globalThis[Symbol.for('kybernos.recommendMedia')]) }
}

/** Public view of the import: no token, no secret — only the facts. */
const publicModels = (models) => {
  if (models === undefined || models === null) return null
  return {
    provider: models.provider !== undefined ? models.provider : PROVIDER_ID,
    base_url: models.base_url !== undefined ? models.base_url : null,
    imported_at: models.imported_at !== undefined ? models.imported_at : null,
    plan: models.plan !== undefined ? models.plan : null,
    count: typeof models.count === 'number' ? models.count : 0,
    ids: Array.isArray(models.ids) ? models.ids.slice() : [],
    embed: typeof models.embed === 'string' ? models.embed : null,
    // Pictures, videos and voices (see `creationEntry`): listed on the Models page, never in the chat route.
    creation: Array.isArray(models.creation) ? models.creation.slice() : [],
    // The cheapest general chat model by price, when the server gives prices (see `cheapestChat`).
    cheapest: typeof models.cheapest === 'string' ? models.cheapest : null,
    // What each chat model costs (see `chatPrices`): the model picker reads it with the status.
    prices: models.prices !== null && typeof models.prices === 'object' && !Array.isArray(models.prices) ? { ...models.prices } : {},
    facts: models.facts !== null && typeof models.facts === 'object' && !Array.isArray(models.facts) ? { ...models.facts } : {},
    settings: models.settings === true,
    credential: models.credential === true,
    cause: models.cause !== undefined ? models.cause : null,
  }
}

const addressOrigin = (url) => { try { return new URL(String(url)).origin } catch (e) { return null } }

/** A connection recorded against ANOTHER server's address than the active one's: an install from before the new server became the default
 *  (its file still says `api: <old stack>`), or a state copied by hand. Its token belongs to that server: it must not be sent to this
 *  one (the new server answers 401 and the old route kept chat and feedback going to the old address until then). A state with no
 *  `api` (a file older than the field) is trusted, as before. */
const foreignConnection = (state) => {
  if (state === null || typeof state !== 'object' || typeof state.api !== 'string' || state.api === '') return false
  const theirs = addressOrigin(state.api)
  const ours = addressOrigin(resolveApi())
  return theirs !== null && ours !== null && theirs !== ours
}

/** Boot, FIRST thing (before any timer or refresh can use the token): take a foreign connection out of the way. The file is MOVED aside
 *  under the name of its own host, never deleted (nothing is lost, an explicit opt-in to that server finds it again) and never read for
 *  this server: the person is « not connected » here and pairs again. Returns what was set aside (`{ raw }`), or null. Never throws. */
const setAsideForeignConnection = () => {
  try {
    const file = stateFile()
    const raw = readState()
    if (foreignConnection(raw) !== true) return null
    const host = String(addressOrigin(raw.api)).replace(/^[a-z]+:\/\//, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 60) || 'other'
    const aside = join(dirname(file), 'kybernos-cloud-' + host + '.json')
    renameSync(file, aside)
    try { chmodSync(aside, 0o600) } catch (e) { /* exotic FS */ }
    // Its last good copy belongs to the same connection: it goes along, and never stays here to be read for this server.
    try { renameSync(file + '.bak', aside + '.bak') } catch (e) { /* no copy */ }
    console.error('[kybernos-cloud] a connection recorded for another server (' + host + ') was set aside, not used for this one: pair again to connect to this server')
    return { raw }
  } catch (e) {
    console.error('[kybernos-cloud] could not set aside a connection of another server: ' + String((e && e.message) || e))
    return null
  }
}

/** Then, once the settings and credentials services are there: the « kybernos » model route and credential the set-aside connection
 *  imported point at the other server and go too, so chat never keeps talking to it. */
const cleanAfterForeignConnection = async (aside) => {
  chatsPushGeneration++
  try {
    await removeImportedCatalog(aside.raw)
    emptyMemoryCache()
    emptyTeamCache()
    markApplied()
  } catch (e) { /* the route stays, without a token to use it */ }
}

/** Import at DSH start-up when the session is already alive: without it, a
 *  restarted harness would only have the models after a card was opened. */
const autoImportAtBoot = (ctx, aside) => {
  if (aside !== null && aside !== undefined) {
    const kickForeign = () => { void cleanAfterForeignConnection(aside) }
    if (ctx.get('settings') !== undefined && ctx.get('credentials') !== undefined) kickForeign()
    else ctx.inject(['settings', 'credentials'], kickForeign)
    return
  }
  // The registry may have changed while DSH was down: then the previous server's route must go, connected or not.
  const changed = appliedServerId() !== null && appliedServerId() !== server().profile.id
  if (changed !== true && isConnected(readState()) !== true) return
  const kick = () => { void (changed === true ? serverApply() : importCatalog('boot')).catch(() => {}) }
  if (ctx.get('settings') !== undefined && ctx.get('credentials') !== undefined) kick()
  else ctx.inject(['settings', 'credentials'], kick)
}

/** Which server owns the « kybernos » model route now: the one whose catalogue was imported last. */
const markApplied = () => {
  try {
    mkdirSync(dirname(appliedFile()), { recursive: true, mode: 0o700 })
    writeFileSync(appliedFile(), JSON.stringify({ id: server().profile.id, at: new Date().toISOString() }) + '\n', { mode: 0o600 })
  } catch (e) { /* the marker is a convenience: the next apply just cleans nothing */ }
}

const appliedServerId = () => {
  try {
    const marker = JSON.parse(readFileSync(appliedFile(), 'utf8'))
    return marker !== null && typeof marker === 'object' && typeof marker.id === 'string' ? marker.id : null
  } catch (e) { return null }
}

/** Which server a call went to, for a sentence that names it (« the server X (host) does not answer »): the active server's label and host, never its full address, and
 *  whether the registry names another server to switch to. A call that failed because the server did not answer carries it (the footer and the phone link say WHICH one). */
const serverIdentity = () => {
  const active = server()
  let host = ''
  try { host = new URL(active.profile.api).host } catch (e) { host = '' }
  return { name: active.profile.name, host, can_switch: active.servers.some((s) => s.id !== active.profile.id) }
}

/** GET /kybernos-cloud/server: the active server and the others the registry names. Nothing secret lives in a profile. */
const serverRoute = async () => {
  const active = server()
  // `connected`: this DSH holds a sign-in for that server (its own connection file), never anything of the token itself.
  // The active server's own file is whatever stateFile() says (KYBERNOS_CLOUD_STATE included); the others have the usual name.
  const connectedTo = (id) => {
    if (id === active.profile.id) return isConnected(readState())
    try { return isConnected(readObjectFile(join(dshHome(), stateFileName({ id })))) } catch (e) { return false }
  }
  return { ok: true, server: publicProfile(active.profile), source: active.source, error: active.error, servers: active.servers.map((x) => Object.assign({ active: x.id === active.profile.id, connected: connectedTo(x.id) }, x)), rejected: active.rejected,
    // A cloud computer (the platform names it in the machine's environment). The page of this checkout no longer reads it: only the page bundle of a release that still frames
    // the server's console does, and the computer image patches that one (services/computer-image/patch-console.mjs). It goes with that patch.
    computer: computerSelf().id !== '' }
}

/** POST /kybernos-cloud/server/apply: the registry changed (the Servers page wrote it): make DSH follow. What the
 *  previous server left (the « kybernos » model route and its credential) is removed FIRST, so chat never keeps talking to a
 *  server the user left; then the new server's catalogue is imported if this DSH is connected to it. Idempotent. */
const serverApply = async () => {
  const active = server()
  const previousId = appliedServerId()
  let cleaned = false
  if (previousId !== null && previousId !== active.profile.id) {
    try {
      const before = readObjectFile(join(dshHome(), stateFileName({ id: previousId })))
      if (before === null) throw new Error('no connection file')
      cleaned = (await removeImportedCatalog(before)).removed === true
    } catch (e) { /* no connection file for it: nothing was imported */ }
  }
  markApplied()
  connections.sync()
  const out = { ok: true, server: publicProfile(active.profile), source: active.source, error: active.error, cleaned, connected: isConnected(readState()) }
  if (out.connected === true) {
    const imported = await importCatalog('server', { force: true })
    out.models = imported.summary !== undefined ? imported.summary : null
    if (imported.no_llm === true) out.no_llm = true
    if (imported.ok !== true) out.import_error = imported.error
  }
  return out
}

const modelsRoute = async () => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: true, connected: false, status: 'none' }
  return { ok: true, connected: true, plan: userPlan(state), models: publicModels(state.models) }
}

/** The providers the active workspace must accept before its calls reach them (server ADR 0048), with the server's own statement and the digest to send back:
 *  the Free models tab shows the statement of a free model's provider, and sends the digest when the person agrees. A read; the token stays here. */
const DIGEST_RE = /^[0-9a-f]{64}$/
const PROVIDER_ID_RE = /^[^\s/?#]{1,100}$/
const acceptancesRoute = async () => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: true, connected: false, providers: [] }
  const ws = espaceActif(state)
  if (ws === null) return { ok: false, error: 'no_workspace' }
  const res = await apiCall('/v1/workspaces/' + encodeURIComponent(ws) + '/llm/provider-acceptances', { token: state.token })
  if (res.status !== 200 || res.body === null || typeof res.body !== 'object' || !Array.isArray(res.body.providers)) return { ok: false, error: res.status === 0 ? 'reseau' : 'refuse', status: res.status }
  const providers = res.body.providers
    .filter((p) => p !== null && typeof p === 'object' && typeof p.provider_id === 'string' && PROVIDER_ID_RE.test(p.provider_id))
    .slice(0, 100)
    .map((p) => ({
      provider_id: p.provider_id,
      status: p.status === 'accepted' ? 'accepted' : 'required',
      statement: typeof p.statement === 'string' ? p.statement.slice(0, 4000) : '',
      digest: typeof p.digest === 'string' && DIGEST_RE.test(p.digest) ? p.digest : null,
      models: Array.isArray(p.models) ? p.models.filter((m) => typeof m === 'string').slice(0, 1000) : [],
      free_only: p.free_only === true,
    }))
  return { ok: true, connected: true, providers }
}

/** The person agreed to a provider's statement in the app: the digest they were shown goes to the server, which records who and when. Any provider, free or paid, since the server's
 *  owner decision of 2026-12-09 (before, only an all-free one); any other answer is passed on as a code, never retried. */
const acceptRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, error: 'not_connected' }
  const ws = espaceActif(state)
  const id = body !== null && typeof body === 'object' && typeof body.provider_id === 'string' && PROVIDER_ID_RE.test(body.provider_id) ? body.provider_id : null
  const digest = body !== null && typeof body === 'object' && typeof body.digest === 'string' && DIGEST_RE.test(body.digest) ? body.digest : null
  if (ws === null || id === null || digest === null) return { ok: false, error: 'bad_request' }
  const res = await apiCall('/v1/workspaces/' + encodeURIComponent(ws) + '/llm/provider-acceptances/' + encodeURIComponent(id), { token: state.token, method: 'PUT', body: { digest } })
  if (res.status === 200) {
    // The catalogue says which models wait for an acceptance (`blocked`): read it again now, so Auto may pick them without waiting for the next refresh.
    try { await importCatalog('accept') } catch (err) { /* the next refresh will */ }
    return { ok: true }
  }
  const e = res.body !== null && typeof res.body === 'object' ? res.body.error : null
  const code = typeof e === 'string' ? e : (e !== null && typeof e === 'object' && typeof e.code === 'string' ? e.code : (res.status === 0 ? 'reseau' : 'refuse'))
  return { ok: false, error: code.slice(0, 60), status: res.status }
}

/** One page of the remote catalogue (`before`: the id of the last item of the previous page; null for the first page). */
const marketplacePage = (state) => (before) => apiCall('/v1/marketplace' + (before === null ? '' : '?before=' + encodeURIComponent(before)), { token: state.token })

/**
 * The remote catalogue: what kybernos.app publishes, as it is.
 * Not linked -> an explicit `motif`; server unreachable -> a `motif` with the HTTP code.
 * It NEVER falls back on a local fixture passed off as the remote catalogue: that is exactly the lie this module replaces.
 *
 * The server pages the catalogue (200 at a time, `has_more`): every page is read (marketplace-kyber.mjs, `lireCatalogue`,
 * with hard limits). When a later page cannot be read the answer is still `ok` with the pages read, `partiel: true` and
 * a `motif` that says what is missing: the panel shows the first pages with a note, never an empty catalogue.
 */
const marketplaceRoute = async () => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, items: [], motif: 'no account linked to kybernos.app', raison: 'not-linked' }
  const cat = await lireCatalogue(marketplacePage(state))
  if (cat.echec === true) return { ok: false, connected: true, items: [], motif: cat.motif, raison: cat.raison }
  return Object.assign({ connected: true }, cat)
}

/** The switch of the Kybernos Cloud card: `{ enabled }`. Off is kept in the account state (gone at sign-out), so no refresh brings the models back. */
const modelsProviderRoute = async (_req, body) => {
  if (body === null || typeof body !== 'object' || typeof body.enabled !== 'boolean') return { ok: false, error: 'bad_request' }
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'not_connected' }
  const next = Object.assign({}, state, { models_off: body.enabled !== true })
  if (body.enabled) delete next.models_off
  writeState(next)
  const out = await importLlmCatalog('manuel', { force: true })
  return { ok: out.ok === true, connected: true, enabled: body.enabled, error: out.error }
}

const modelsSyncRoute = async () => {
  const out = await importCatalog('manuel', { force: true })
  // Same contract as poll/refresh: the summary is read in `models`.
  return Object.assign({}, out, { models: out.summary !== undefined ? out.summary : null, summary: undefined })
}

/**
 * The offer the server runs now, as `GET /v1/referral` reports it (`offer`), reduced to what the card may say: a positive amount of dollars as the server
 * wrote it, the number of days the credit lasts and when the offer ends (each null when absent or not of that shape). `null` when the server runs none
 * (`offer: null`), when an older server does not say, or when the value is not an amount: the card then says nothing about money, it never states a
 * figure of its own.
 */
const referralOffer = (raw) => {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const amount = typeof raw.amount_usd === 'string' ? raw.amount_usd.trim() : ''
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(amount) || !(Number(amount) > 0)) return null
  const days = typeof raw.valid_days === 'number' && Number.isInteger(raw.valid_days) && raw.valid_days > 0 && raw.valid_days <= 3650 ? raw.valid_days : null
  const ends = typeof raw.ends_at === 'string' && raw.ends_at.length <= 40 && Number.isFinite(Date.parse(raw.ends_at)) ? raw.ends_at : null
  return { amount_usd: amount, valid_days: days, ends_at: ends }
}

/**
 * The referral code of the linked account (sidebar footer invitation card).
 *
 * Why a route here: the code lives in `kybernos.profiles.referral_code`
 * (RLS « select own »), and the only service that returned it — the Edge Function
 * `kybernos-referral-info` — requires a WEB JWT. The plugin only has the
 * `kys-…` device token: measured on 24/09/2026, the function answers 401
 * UNAUTHORIZED_INVALID_JWT_FORMAT. The /v1/referral route was added to the
 * proxy to give the DSH account the same truth.
 *
 * Never an invented code: `code` stays null as long as the server has not
 * returned it — the card then falls back on manual pasting, it does not lie.
 * Never an invented amount either: `offer` is what the server says it pays now
 * (`referralOffer`), else null, and the card says nothing about money then.
 * Not linked → explicit reason; server unreachable → reason + HTTP code.
 */
const referralRoute = async () => {
  const state = readState()
  if (isConnected(state) !== true) {
    return { ok: false, connected: false, code: null, share_url: null, offer: null, motif: 'no account linked to kybernos.app' }
  }
  let res = null
  try {
    res = await apiCall('/v1/referral', { token: state.token })
  } catch (e) {
    return { ok: false, connected: true, code: null, share_url: null, offer: null, motif: 'referral unreachable: ' + String(e !== null && e.message !== undefined ? e.message : e) }
  }
  if (res === null || res.status !== 200 || res.body === null) {
    return { ok: false, connected: true, code: null, share_url: null, offer: null, motif: 'referral unavailable (code ' + String(res === null ? 'unknown' : res.status) + ')' }
  }
  const brut = res.body.code
  const code = typeof brut === 'string' && brut.trim() !== '' ? brut.trim() : null
  const lien = res.body.share_url
  const brutLien = typeof lien === 'string' && lien.trim() !== '' ? lien.trim() : null
  // No code → no link: a share_url without a code leads to an empty /r/. The
  // server does not produce it (it only builds the link with a code), but
  // the plugin never relays a dead link.
  const share = code === null ? null : brutLien
  // `ok: true` even without a code: the account answers, it simply has no code
  // yet — the card must be able to say that instead of asking for a paste.
  return { ok: true, connected: true, code: code, share_url: share, offer: referralOffer(res.body.offer), motif: code === null ? 'this account has no referral code yet' : null }
}

// ── Routes ──────────────────────────────────────────────────────────────────

/** The one answer that is not JSON: `{ status, type, body, maxAge }` from a route marked `raw` (a connected-app logo, an image for an <img>). Never sniffed, never run. */
const sendRaw = (res, out) => {
  try {
    const o = out !== null && typeof out === 'object' ? out : {}
    const ok = o.status === 200 && typeof o.body === 'string' && typeof o.type === 'string'
    const age = Number.isFinite(o.maxAge) ? o.maxAge : 0
    res.writeHead(ok ? 200 : 404, {
      'content-type': ok ? o.type : 'text/plain; charset=utf-8',
      'cache-control': age > 0 ? 'public, max-age=' + String(Math.floor(age)) : 'no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    })
    res.end(ok ? o.body : 'not found')
  } catch (e) { try { res.writeHead(500); res.end('') } catch (e2) { /* socket closed */ } }
}

const sendJson = (res, status, payload) => {
  try {
    const body = JSON.stringify(payload === undefined ? null : payload)
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(body)
  } catch (e) {
    try { res.writeHead(500); res.end('{}') } catch (e2) { /* socket closed */ }
  }
}

/** JSON body of a local request (bounded): `{}` if absent or unreadable. */
const readJsonBody = async (req, cap) => {
  const max = typeof cap === 'number' ? cap : 65536
  try {
    let size = 0
    const chunks = []
    for await (const chunk of req) {
      size += chunk.length
      if (size > max) return {}
      chunks.push(chunk)
    }
    const text = Buffer.concat(chunks).toString('utf8')
    if (text.length === 0) return {}
    const parsed = JSON.parse(text)
    return (parsed !== null && typeof parsed === 'object') ? parsed : {}
  } catch (e) { return {} }
}

/** The authority a request must name to be about THIS listener: the port the socket is really bound to, on 127.0.0.1 / localhost / [::1], or an authority the
 *  operator declared to DSH (`--trusted-host`). Null when the request has no socket (a test, a synthetic caller): nothing to compare with. */
const listenerAuthority = (req) => {
  const sock = req !== null && req !== undefined && req.socket !== null && req.socket !== undefined ? req.socket : null
  if (sock === null || typeof sock.localPort !== 'number') return null
  const port = ':' + sock.localPort
  return (authority) => ['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].indexOf(authority) >= 0 || kbTrusted(authority)
}
/** False when the Host header names an authority that is not this listener's: a page that rebinds its own name to this machine (DNS rebinding) reaches the
 *  routes with Host = its own name. DSH before 0.2.3 serves plugin routes BEFORE its own authentication and its `/api` Host fence does not cover them, so this is the
 *  fence. Applied to every route, the open ones (status, server, models) included. */
const hostAllowed = (req) => {
  try {
    const mine = listenerAuthority(req)
    const host = req.headers !== null && req.headers !== undefined && typeof req.headers.host === 'string' ? req.headers.host : null
    return mine === null || host === null || mine(host) === true
  } catch (e) { return false }
}

/** Same guard as the other local routes: never cross-origin.
 *  On a real connection the Origin is compared with what THIS listener really is, never with the Host header alone: « Origin.host === Host » let a page
 *  that rebinds its name send the same attacker-chosen authority as both (measured in the pre-production acceptance: memory/add and space/create
 *  answered 200 to Host = Origin = attacker.example). A request with no socket keeps the old comparison. */
const sameOrigin = (req) => {
  try {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : null
    const host = typeof req.headers.host === 'string' ? req.headers.host : null
    const mine = listenerAuthority(req)
    if (mine !== null) {
      if (host !== null && mine(host) !== true) return false
      return origin === null ? true : mine(new URL(origin).host) === true
    }
    if (origin === null || host === null) return true
    return new URL(origin).host === host
  } catch (e) {
    return false
  }
}

/** Strict variant for a route that hands out the account's data with its token: a request that names no origin at all is
 *  refused (any local process can omit a header; a browser page always sends Origin or Referer), and the origin must be
 *  this server's own address, taken from the socket and not from the client-supplied Host header. */
const sameOriginStrict = (req) => {
  try {
    const headers = req !== null && req !== undefined && req.headers !== null && req.headers !== undefined ? req.headers : {}
    const source = typeof headers.origin === 'string' && headers.origin !== '' ? headers.origin : (typeof headers.referer === 'string' && headers.referer !== '' ? headers.referer : null)
    if (source === null) return false
    const u = new URL(source)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
    const sock = req.socket !== null && req.socket !== undefined ? req.socket : null
    const port = sock !== null && typeof sock.localPort === 'number' ? ':' + sock.localPort : ''
    return (['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].indexOf(u.host) >= 0 || kbTrusted(u.host))
  } catch (e) { return false }
}

// A UUID, as the places that name a workspace by id write it (the console link, the active space).
const UUID_SRC = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

// ── The team console in the user's browser (the new server, ADR 0005 § 5) ──────
// The console page is served by the server and, in a browser, uses the person's own session. DSH holds a device token and a token never goes through a
// browser: it asks the server for a single-use link (valid 60 seconds) and hands THAT to the browser. The link is a bearer capability, so it is only
// returned when it points at the server this account is connected to (a hostile or broken answer cannot send the browser elsewhere), and the route is strict
// (a page of another origin cannot ask DSH for it).
/** Where a console link may land (`/account#<section>`): a short slug of the server's own page names, never a path or an address. */
const LINK_SECTION_RE = /^[a-z][a-z0-9-]{0,31}$/

/** This host is a cloud computer: a browser it opens is on a screen nobody looks at, in the cloud, while the person is in theirs. */
const onCloudComputer = () => computerSelf().id !== '' || String(process.env.KYBERNOS_POOL_SLOT || '') !== ''
/** « open: true »: this host runs on the person's machine, so it opens the SYSTEM browser with the address. Only for a caller on this machine; the address is handed back
 *  (opened: false) when no browser could be opened, and is NOT when one was. `extra` is merged into the answer (what the call is about). */
const openOrHandBack = async (req, body, url, deps, extra) => {
  if (body !== null && typeof body === 'object' && body.open === true) {
    const peer = req !== null && req !== undefined && req.socket !== null && req.socket !== undefined ? String(req.socket.remoteAddress || '') : ''
    let opened = false
    if (onCloudComputer() !== true && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].indexOf(peer) >= 0) {
      try { opened = (await (deps.openExternal || openExternal)(url)) === true } catch (e) { opened = false }
    }
    return opened ? Object.assign({ ok: true, opened: true }, extra) : Object.assign({ ok: true, opened: false, url }, extra)
  }
  return Object.assign({ ok: true, url }, extra)
}

const consoleLink = async (req, body, deps = {}) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, status: 'none', error: 'non connecte' }
  const asked = body !== null && typeof body === 'object' && typeof body.workspace_id === 'string' ? body.workspace_id.trim().toLowerCase() : ''
  const section = body !== null && typeof body === 'object' && typeof body.section === 'string' && LINK_SECTION_RE.test(body.section.trim()) ? body.section.trim() : ''
  const known = Array.isArray(state.workspaces) ? state.workspaces : []
  const mine = (id) => known.some((w) => w !== null && typeof w === 'object' && String(w.id).toLowerCase() === id)
  if (asked !== '' && (new RegExp('^' + UUID_SRC + '$', 'i').test(asked) !== true || mine(asked) !== true)) return { ok: false, error: 'espace_inconnu' }
  // On a cloud computer the page is shown in the person's own browser, where they are signed in: it gets the plain address of the account page. A single-use link would be refused there
  // (see below), and a link that signs in has no business on a machine an agent drives. Seen 2026-12-22: the button said « opening in your browser » and opened it in the cloud.
  // The computer belongs to one workspace: with none asked for, the page opens on that one, not on the first team the person is in.
  if (onCloudComputer()) {
    const ws = asked !== '' ? asked : (known.length === 1 && known[0] !== null && typeof known[0] === 'object' && new RegExp('^' + UUID_SRC + '$', 'i').test(String(known[0].id)) ? String(known[0].id).toLowerCase() : '')
    return openOrHandBack(req, body, new URL('/account#' + (section === '' ? 'plan' : section) + (ws === '' ? '' : '&ws=' + ws), resolveApi()).toString(), deps)
  }
  const ask = (page) => apiCall('/v1/console/link', { method: 'POST', token: state.token, body: Object.assign(asked === '' ? {} : { workspace_id: asked }, page !== '' ? { section: page } : {}) })
  let res = await ask(section)
  // A server that does not know `section` yet either ignores it (the link lands on its plan page) or refuses the body: ask again, with the nearest page it may know
  // (the Referral page is newer than the others: an older server still has its card on the Overview page), then without a section.
  const nearer = section === 'referral' ? ['overview', ''] : (section !== '' ? [''] : [])
  for (const page of nearer) {
    if (res.status !== 400 && res.status !== 422) break
    res = await ask(page)
  }
  // The server does not know this device any more: say so (and the footer with it), instead of « try again in a moment » for something that never works again.
  if (await sessionEndedBy(res, state.token)) return { ok: false, connected: false, status: 'revoked', error: 'session_ended' }
  if (res.status !== 200 || res.body === null || typeof res.body !== 'object') return { ok: false, status: res.status, error: res.status === 0 ? 'injoignable' : 'refuse', ...(res.status === 0 ? { server: serverIdentity() } : {}) }
  let url = null
  try {
    const u = new URL(String(res.body.url))
    if ((u.protocol === 'https:' || u.protocol === 'http:') && u.origin === new URL(resolveApi()).origin) url = u.toString()
  } catch (e) { url = null }
  if (url === null) return { ok: false, status: res.status, error: 'lien_invalide' }
  const expires = typeof res.body.expires_in === 'number' ? res.body.expires_in : 60
  // The server refuses a single-use link that arrives as a navigation a page started (a tab opened by this DSH page, pointed at the link, is « cross-site » for it:
  // the person lands on « link expired »), and accepts one the person's own OS opened (ADR 0005 § 5 of the server).
  return openOrHandBack(req, body, url, deps, { expires_in: expires })
}

// ── The plan catalogue, for the footer menu ─────────────────────────────────────────────────────────────────────────────────────────────
// Whether somebody is already on the top plan, and what the next level costs: the catalogue is public data of the server. What is bought, and how, is pay.mjs's. A failed read is a
// status and the server's error CODE, never its sentence.
const CURRENCY_RE = /^[A-Za-z]{3}$/
const ERROR_CODE_RE = /^[a-z][a-z0-9_]{0,48}$/

/** A failed call, as the page needs it. `status` 0 = the server did not answer. */
const billingFailure = (res) => {
  const code = res.body !== null && res.body !== undefined && typeof res.body === 'object' && typeof res.body.error === 'string' && ERROR_CODE_RE.test(res.body.error) ? res.body.error : null
  return { ok: false, status: res.status, error: code !== null ? code : (res.status === 0 ? 'injoignable' : 'refuse') }
}
const queryOf = (req) => { try { return new URL(String(req.url), 'http://localhost').searchParams } catch (e) { return new URLSearchParams() } }

/** GET /kybernos-cloud/plans?currency=: the plans on sale, from the active server, for the next level the limit strip offers. Public: no token is sent. */
const plansRoute = async (req) => {
  const currency = (queryOf(req).get('currency') || '').trim()
  if (currency !== '' && CURRENCY_RE.test(currency) !== true) return { ok: false, status: 400, error: 'unknown_currency' }
  const res = await apiCall('/v1/plans' + (currency === '' ? '' : '?currency=' + encodeURIComponent(currency.toUpperCase())))
  if (res.status !== 200 || res.body === null || typeof res.body !== 'object' || Array.isArray(res.body.plans) !== true) return billingFailure(res)
  return { ok: true, plans: res.body.plans }
}

/** Opens an http(s) address in the system browser, from the process that runs on the person's machine. True when it was handed over, false when it could not be (no desktop,
 *  no opener, a refusal). Never a shell: the address is ONE argument (a `&` in it must not become a command), and nothing but http(s) is ever handed over. */
const openExternal = (url, { platform = process.platform, env = process.env, spawnFn = spawn, waitMs = 3000 } = {}) => new Promise((resolve) => {
  let ok = false
  try { const u = new URL(String(url)); ok = u.protocol === 'https:' || u.protocol === 'http:' } catch (e) { ok = false }
  if (ok !== true) { resolve(false); return }
  let cmd = null
  let args = []
  if (platform === 'darwin') { cmd = 'open'; args = [String(url)] }
  else if (platform === 'win32') { cmd = 'rundll32'; args = ['url.dll,FileProtocolHandler', String(url)] }
  else if ((typeof env.DISPLAY === 'string' && env.DISPLAY !== '') || (typeof env.WAYLAND_DISPLAY === 'string' && env.WAYLAND_DISPLAY !== '')) { cmd = 'xdg-open'; args = [String(url)] }
  if (cmd === null) { resolve(false); return }
  let done = false
  let timer = null
  const finish = (value) => { if (done) return; done = true; if (timer !== null) clearTimeout(timer); resolve(value) }
  try {
    const child = spawnFn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true })
    child.once('error', () => finish(false))
    child.once('exit', (code) => finish(code === 0))
    if (typeof child.unref === 'function') child.unref()
    // An opener that keeps running (xdg-open waits for some browsers) has handed the address over.
    timer = setTimeout(() => finish(true), waitMs)
    if (typeof timer.unref === 'function') timer.unref()
  } catch (e) { finish(false) }
})

/** How much of a budget window is used, as the whole percent people are shown (never tokens, never dollars): the server's own `used_percent` when it gives one,
 *  else computed from what it spent and its limit by the same rule (100 only when used up, at least 1 once anything was spent, never 100 before). Null: unlimited,
 *  or nothing readable. */
const budgetPercent = (w) => {
  if (w === null || typeof w !== 'object') return null
  if (typeof w.used_percent === 'number' && Number.isFinite(w.used_percent)) return Math.min(100, Math.max(0, Math.round(w.used_percent)))
  if (w.limit_usd === null || w.limit_usd === undefined) return null
  const limit = Number(w.limit_usd)
  const used = Number(w.spent_usd)
  if (!Number.isFinite(limit) || !Number.isFinite(used)) return null
  if (limit <= 0 || used >= limit) return 100
  if (used <= 0) return 0
  return Math.min(99, Math.max(1, Math.round((used / limit) * 100)))
}

/** One window of the server's budget as the notice and the card read it: its length, whose it is (`member`: the person's own, `pool`: the team's), where its limit
 *  comes from, how much is used and, only while it is used up, when it opens again. No amounts of money: the allowance is a percentage. Null for a window that is
 *  unlimited or unreadable. */
const budgetWindowView = (w) => {
  if (w === null || typeof w !== 'object' || (w.kind !== 'member' && w.kind !== 'pool') || !Number.isFinite(w.window_seconds)) return null
  const exhausted = w.exhausted === true
  const percent = exhausted ? 100 : budgetPercent(w)
  if (percent === null) return null
  const at = typeof w.resets_at === 'string' && Number.isFinite(Date.parse(w.resets_at)) ? new Date(Date.parse(w.resets_at)).toISOString() : null
  // `resets_at`: when a window at 100 % has room again. The server gives it while the window is used up, whether calls are refused (`exhausted`) or the credit lets them
  // through (`lifted`): the Usage card says both « Opens again » and « Back under 100 % » with a date (owner, 2026-12-11).
  const view = { kind: w.kind, window_seconds: w.window_seconds, scope: typeof w.scope === 'string' ? w.scope : 'plan', used_percent: percent, exhausted, resets_at: exhausted || w.lifted_by_topup === true ? at : null }
  // `lifted`: the allowance is used up and the space's credit is what lets calls through (the server's `lifted_by_topup`).
  if (w.lifted_by_topup === true) view.lifted = true
  // `next_release_at`, asked of the server (not sent yet): when the oldest spend still in the window drops out of it. Passed on as is once it comes.
  if (typeof w.next_release_at === 'string' && Number.isFinite(Date.parse(w.next_release_at))) view.next_release_at = new Date(Date.parse(w.next_release_at)).toISOString()
  // A window whose limit is zero is not an allowance that fills and empties: nothing comes back into it (a Free space, once its credit is spent). A flag, not an amount.
  if ((exhausted || view.lifted === true) && w.limit_usd !== null && w.limit_usd !== undefined && Number(w.limit_usd) === 0) view.empty = true
  return view
}

/** What stopped the person's last call, for the notice that replaces DSH's « Request quota exhausted » (its own words, the same for every refusal: a window used up,
 *  a cap, a failed payment), and what the card of the active team shows as its meter. The facts are the server's, for the ACTIVE space and with the device token,
 *  which never leaves here: every window as a percent (the person's own, and the team's pool, which turns everyone away when it is used up) and whether the plan's
 *  payment is blocked. A server that does not answer gives no facts, and the notice then says what DSH said. */
const quotaFacts = async () => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, status: 'none' }
  const id = espaceActif(state)
  if (id === null) return { ok: false, error: 'espace_absent' }
  const [plan, budget] = await Promise.all([
    apiCall('/v1/workspaces/' + encodeURIComponent(id) + '/plan', { token: state.token }),
    apiCall('/v1/workspaces/' + encodeURIComponent(id) + '/llm/budget', { token: state.token }),
  ])
  // A device the server turned away: the footer must hear it with this very answer (it asks here every two minutes and at each focus).
  if (await sessionEndedBy(plan, state.token) || await sessionEndedBy(budget, state.token)) return { ok: false, connected: false, status: 'revoked', error: 'session_ended' }
  // Neither read got an answer: the server is down, which is not « the server refused ». The failure row of a model retry asks here whether it is, and names it.
  if (plan.status === 0 && budget.status === 0) return { ok: false, error: 'injoignable', server: serverIdentity() }
  if (plan.status !== 200 || plan.body === null || typeof plan.body !== 'object' || budget.status !== 200 || budget.body === null || typeof budget.body !== 'object') return { ok: false, error: 'indisponible' }
  const known = Array.isArray(state.workspaces) ? state.workspaces.filter((w) => w !== null && typeof w === 'object' && w.id === id)[0] : undefined
  const usage = (Array.isArray(budget.body.windows) ? budget.body.windows : []).map(budgetWindowView).filter((w) => w !== null)
    .sort((a, b) => a.window_seconds - b.window_seconds || (a.kind === b.kind ? 0 : a.kind === 'member' ? -1 : 1))
  // The server's own clock, as it stamped the answer (a Date header, one-second resolution): the page subtracts ITS clock when it receives this, so a used-up
  // window's `resets_at` (the server's time) is told against the server's now, whatever the person's clock says. Null when the server sent no usable Date.
  const stamped = Date.parse(String(budget.date !== null && budget.date !== undefined ? budget.date : plan.date))
  return {
    ok: true,
    workspace: { id, name: known !== undefined && typeof known.name === 'string' ? known.name : null, role: known !== undefined && typeof known.role === 'string' ? known.role : null, personal: known !== undefined && known.personal === true },
    payment_blocked: plan.body.payment_blocked === true,
    // A team nobody has bought a plan for: every model call is refused (402), and there is no window to read. The notice names that, the card says it.
    no_plan: plan.body.plan === null || plan.body.plan === undefined,
    usage,
    server_time: Number.isFinite(stamped) ? new Date(stamped).toISOString() : null,
  }
}

// ── The Settings pages « My account » and « Referral » (account-pages.mjs) ──────────────────────────────────────────────────────────────────
/** The person's OWN space as the account page words it: the plan's name and how much of the allowance is used (a percent, never money). `null` when there is no such space or the plan
 *  could not be read. The window that turns calls away, else the most used of the person's own, else of the space's. */
const personalPlan = async (state) => {
  const list = Array.isArray(state.workspaces) ? state.workspaces : []
  const mine = list.find((w) => w !== null && typeof w === 'object' && typeof w.id === 'string' && (w.personal === true || w.name === 'My workspace'))
  if (mine === undefined) return null
  const [plan, budget] = await Promise.all([
    readSpacePlan(state, mine.id),
    apiCall('/v1/workspaces/' + encodeURIComponent(mine.id) + '/llm/budget', { token: state.token }),
  ])
  if (plan === null) return null
  const windows = budget.status === 200 && budget.body !== null && typeof budget.body === 'object' && Array.isArray(budget.body.windows)
    ? budget.body.windows.map(budgetWindowView).filter((w) => w !== null) : []
  const most = (some) => some.slice().sort((a, b) => b.used_percent - a.used_percent)[0]
  const worst = windows.find((w) => w.exhausted === true) || most(windows.filter((w) => w.kind === 'member')) || most(windows)
  // `window_seconds`: which allowance the percent speaks of. `empty`: a window whose limit is zero was never an allowance (a Free space), so the page must not call it « used up ».
  // `lifted`: calls go on, paid from the credit, so the page must not say that nothing is left.
  const usage = worst === undefined ? null : { used_percent: worst.exhausted === true ? 100 : worst.used_percent, exhausted: worst.exhausted === true, window_seconds: worst.window_seconds, ...(worst.empty === true ? { empty: true } : {}), ...(worst.lifted === true ? { lifted: true } : {}) }
  return { workspace_id: mine.id, key: plan.key, label: plan.label, usage }
}
const accountPages = createAccountPages({ apiCall, readState, isConnected, sessionEndedBy, serverIdentity, apiBase: () => resolveApi(), personalPlan })

// ── What the account menu shows of each space the person belongs to ────────────────────────────────────────────────────────────────────────
// The list of spaces carries no usage and no head count, and the menu's rows show both (« Admin · 6 members », and how much of the allowance is used, as a percent). Read per space
// from the server with the device token, only when the menu opens: the usage views are `quotaFacts`' (percent only, never money), a team's head count is its member list's length (any
// member may read it) and a personal space's plan name is its own plan's (the account's word says « team » as soon as the person is in any). A read that fails leaves that
// field null: the row then just says less. Kept for a few seconds so that opening the menu twice does not ask the server twice.
const SPACES_SUMMARY_MAX = 12
const SPACES_SUMMARY_TTL_MS = 15000
let spacesMemo = { at: 0, key: '', value: null }
const spacesSummary = async () => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, status: 'none' }
  const list = (Array.isArray(state.workspaces) ? state.workspaces : []).filter((w) => w !== null && typeof w === 'object' && typeof w.id === 'string' && w.id !== '').slice(0, SPACES_SUMMARY_MAX)
  const key = server().profile.id + '|' + list.map((w) => w.id).join(',')
  if (spacesMemo.value !== null && spacesMemo.key === key && Date.now() - spacesMemo.at < SPACES_SUMMARY_TTL_MS) return spacesMemo.value
  let stamp = null
  const read = async (w) => {
    const base = '/v1/workspaces/' + encodeURIComponent(w.id)
    // The server marks the person's own space `personal`; an older one only names it « My workspace » (the page reads it the same way).
    const personal = w.personal === true || w.name === 'My workspace'
    const [budget, members, plan] = await Promise.all([
      apiCall(base + '/llm/budget', { token: state.token }),
      personal ? Promise.resolve(null) : apiCall(base + '/members', { token: state.token }),
      personal ? readSpacePlan(state, w.id) : Promise.resolve(null),
    ])
    if (stamp === null && budget.date !== null && budget.date !== undefined) stamp = Date.parse(String(budget.date))
    const windows = budget.status === 200 && budget.body !== null && typeof budget.body === 'object' && Array.isArray(budget.body.windows)
      ? budget.body.windows.map(budgetWindowView).filter((x) => x !== null).sort((a, b) => a.window_seconds - b.window_seconds || (a.kind === b.kind ? 0 : a.kind === 'member' ? -1 : 1))
      : null
    const count = members !== null && members.status === 200 && members.body !== null && typeof members.body === 'object' && Array.isArray(members.body.members) ? members.body.members.length : null
    return [w.id, { usage: windows, members: count, plan: plan !== null && plan !== undefined ? { key: plan.key, label: plan.label } : null }]
  }
  const rows = await Promise.all(list.map((w) => read(w).catch(() => [w.id, { usage: null, members: null, plan: null }])))
  const value = { ok: true, spaces: Object.fromEntries(rows), server_time: Number.isFinite(stamp) ? new Date(stamp).toISOString() : null }
  spacesMemo = { at: Date.now(), key, value }
  return value
}

// ── Artifacts (phase A) ─────────────────────────────────────────────────────
// The artifact from the local chat goes to `kybernos.artifacts` through `/v1/artifacts`
// (the app computes the sha256, resolves the implicit objective, uploads to the private
// bucket). Here we only carry the token: the client never touches it.
// Content bounded on the plugin side (the local body is bounded to 64 KiB by default);
// the app refuses anything above 8 MiB.
const ARTIFACT_CONTENT_MAX = 4 * 1024 * 1024

const artifactError = (res, fallback) => {
  const detail = res && res.body && typeof res.body.error === 'string' ? res.body.error : null
  return detail !== null ? detail : (res && res.error ? res.error : fallback)
}

const artifactPush = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, status: 'none', error: 'non connecte' }
  const text = (v) => (typeof v === 'string' ? v.trim() : '')
  const deliverableType = text(body.deliverable_type)
  const filename = text(body.filename)
  const title = text(body.title)
  const contentB64 = typeof body.content_b64 === 'string' ? body.content_b64 : ''
  if (contentB64 === '') return { ok: false, error: 'content_b64 requis' }
  if (title === '' && filename === '') return { ok: false, error: 'title ou filename requis' }
  if (contentB64.length > ARTIFACT_CONTENT_MAX) {
    return { ok: false, error: 'contenu trop gros (max ' + ARTIFACT_CONTENT_MAX + ' octets)' }
  }
  const payload = { content_b64: contentB64 }
  if (deliverableType !== '') payload.deliverable_type = deliverableType
  if (filename !== '') payload.filename = filename
  if (title !== '') payload.title = title
  if (text(body.mime) !== '') payload.mime = text(body.mime)
  if (text(body.kind) !== '') payload.kind = text(body.kind)
  const push = {}
  for (const key of ['session_id', 'run_id', 'workspace_id']) {
    if (text(body[key]) !== '') push[key] = text(body[key])
  }
  if (Object.keys(push).length > 0) payload.push = push
  const res = await apiCall('/v1/artifacts', { method: 'POST', token: state.token, body: payload })
  if (res.status !== 200 && res.status !== 201) {
    return { ok: false, status: res.status, error: artifactError(res, 'poussee refusee') }
  }
  const out = res.body !== null && typeof res.body === 'object' ? res.body : {}
  return { ok: true, created: out.created === true, artifact: out.artifact, status: res.status }
}


// ── Sharing (core.shares) ────────────────────────────────────────────
// Three DISTINCT paths: the router indexes by path, two routes on
// `/shares` would mask each other (observed on `/memory`).
// The audience is derived server-side (only_me | link | password); the
// password is returned only ONCE, by the call that sets or rotates it.
const shareError = (res, fallback) => {
  const detail = res && res.body && typeof res.body.error === 'string' ? res.body.error : null
  return detail !== null ? detail : (res && res.error ? res.error : fallback)
}

/** True when the SERVER says it has no such route (the new server's answer to an unknown path: 404 `{error:'not_found', message:'No such route.'}`).
 *  Public links and hosted chats (`/v1/shares`, `/v1/chats`) are paused on the new server (its ADR 0007 § 7): the pages are told
 *  « not on this server » instead of showing a raw `not_found`, and hide the control. A 404 about a resource has another message. */
const routeAbsent = (res) => res !== null && res !== undefined && res.status === 404 && res.body !== null && typeof res.body === 'object' && res.body.error === 'not_found' && /no such route/i.test(String(res.body.message === undefined ? '' : res.body.message))

// ── DSH chats → webapp (session directory) ───────────────────────────────────
// Pushes the LIST of local sessions (<DSH home>/sessions) to
// POST /v1/dsh/sessions — METADATA ONLY (session id, project, date,
// nothing of the conversations' content: the .jsonl.zstd files are never opened).
// The webapp reads the same list (GET /v1/dsh/sessions) to display
// « DSH Conversations ». Idempotent: the server upserts by (user, dsh_id).
const CHATS_PUSH_MAX = 100

const projetDuSlug = (slug) => {
  // « --Users-me-dev-kybernos-- » → « kybernos »; « ~0020 » = a space.
  const segments = String(slug || '').split('-').filter((s) => s !== '')
  const dernier = segments.length > 0 ? segments[segments.length - 1] : ''
  return dernier.split('~').join(' ').trim()
}

const chatsScan = () => {
  const items = []
  const sessions = sessionsHome()
  let slugs = []
  try {
    slugs = readdirSync(sessions)
  } catch (e) {
    return { items, error: 'sessions illisibles' }
  }
  // Real titles of renamed sessions (<DSH home>/kybernos/categories.json,
  // kept by the kybernos-sessions plugin) — fallback: the project name from the slug.
  let titres = {}
  try {
    titres = JSON.parse(readFileSync(categoriesFile(), 'utf8')) || {}
  } catch (e) { /* no renames: project from the slug for everyone */ }
  const titreDe = (sessionId, projet) => {
    const t = titres[sessionId] && typeof titres[sessionId].titre === 'string' ? titres[sessionId].titre.trim() : ''
    return t !== '' ? t : (projet !== '' ? projet : 'Session DSH')
  }
  for (const slug of slugs) {
    let sessionDirs = []
    try {
      sessionDirs = readdirSync(join(sessions, slug))
    } catch (e) {
      continue
    }
    for (const dir of sessionDirs) {
      if (!dir.startsWith('session-')) continue
      const dossier = join(sessions, slug, dir)
      let dernierMtimeMs = 0
      try {
        for (const f of readdirSync(dossier)) {
          if (!f.endsWith('.zstd')) continue
          const st = statSync(join(dossier, f))
          if (st.mtimeMs > dernierMtimeMs) dernierMtimeMs = st.mtimeMs
        }
      } catch (e) { /* unreadable session: skipped */ }
      if (dernierMtimeMs === 0) continue
      const projet = projetDuSlug(slug)
      items.push({
        dsh_id: dir,
        title: titreDe(dir, projet),
        kyber_name: '',
        preview: '',
        last_active: new Date(dernierMtimeMs).toISOString(),
      })
    }
  }
  items.sort((a, b) => (a.last_active < b.last_active ? 1 : -1))
  return { items: items.slice(0, CHATS_PUSH_MAX) }
}

// Processes sharing a profile serialize only registration and publication, never the network call.
// The single slot holds an opaque request id, not account data. A crash releases SQLite's lock.
const withPushSlot = (file, id, publish) => {
  let db
  try {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')
    db = new DatabaseSync(file + '.push.sqlite')
    chmodSync(file + '.push.sqlite', 0o600)
    db.exec('PRAGMA busy_timeout=100; BEGIN IMMEDIATE')
    if (publish === undefined) {
      db.exec('CREATE TABLE IF NOT EXISTS latest (slot INTEGER PRIMARY KEY, request TEXT NOT NULL)')
      db.prepare('INSERT OR REPLACE INTO latest VALUES (1, ?)').run(id)
    } else if (db.prepare('SELECT request FROM latest WHERE slot=1').get()?.request === id) {
      publish()
    }
    db.exec('COMMIT')
    return true
  } catch { return false } finally {
    try { db?.close() } catch { /* closing also rolls back unfinished transactions */ }
  }
}

const chatsPushRoute = async () => {
  const file = stateFile()
  const state = readObjectFile(file)
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const { items, error } = chatsScan()
  if (error !== undefined) return { ok: false, error }
  if (items.length === 0) return { ok: false, error: 'no local session found' }
  const request = randomUUID()
  if (!withPushSlot(file, request)) return { ok: false, error: 'push_status_unavailable' }
  if (stateFile() !== file) return { ok: false, error: 'profile_changed' }
  const generation = ++chatsPushGeneration
  const res = await apiCall('/v1/dsh/sessions', {
    method: 'POST',
    token: state.token,
    body: { sessions: items },
  })
  const ok = res.status === 200 || res.status === 201
  const detail = res && res.body && typeof res.body.error === 'string' ? res.body.error : null
  const out = {
    ok,
    scanned: items.length,
    pushed: ok && res.body && typeof res.body.pushed === 'number' ? res.body.pushed : 0,
    status: res.status,
    error: ok ? null : (detail !== null ? detail : (res.error || 'poussee refusee')),
  }
  // Return each caller's result, but only the latest push in this session may publish its status.
  if ((ok || res.status >= 400) && generation === chatsPushGeneration && stateFile() === file) {
    const recorded = withPushSlot(file, request, () => {
      if (stateFile() !== file) return
      const fresh = readObjectFile(file)
      if (!isConnected(fresh) || fresh.token !== state.token || fresh.user?.id !== state.user?.id || fresh.account?.id !== state.account?.id) return
      fresh.chats_last_push = { at: new Date().toISOString(), ok, scanned: out.scanned, pushed: out.pushed, error: out.error }
      writeAtomic(file, JSON.stringify(fresh, null, 2) + '\n', true)
    })
    if (!recorded) out.statusUnavailable = true
  }
  return out
}

const chatsStatusRoute = async () => {
  const state = readState()
  return {
    ok: true,
    connected: isConnected(state),
    last_push: state && state.chats_last_push ? state.chats_last_push : null,
  }
}

// Materialises a local (DSH) chat as `kybernos.chat_sessions`: a DSH chat
// has no hosted counterpart, it must be created before it can be shared. The
// transcript is REPLACED, never concatenated (pushing the same thread again does not duplicate
// the bubbles), and `external_ref` makes the call idempotent: two shares of the
// same thread land on the same session.
const chatEnsure = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, status: 'none', error: 'non connecte' }
  const ref = typeof body.external_ref === 'string' ? body.external_ref.trim() : ''
  if (ref === '') return { ok: false, error: 'external_ref requis' }
  const payload = { external_ref: ref }
  const titre = typeof body.title === 'string' ? body.title.trim() : ''
  if (titre !== '') payload.title = titre
  if (Array.isArray(body.messages)) {
    payload.messages = body.messages.filter((m) => m !== null && typeof m === 'object').slice(0, 500)
  }
  const res = await apiCall('/v1/chats', { method: 'POST', token: state.token, body: payload })
  if (routeAbsent(res)) return { ok: false, status: 404, error: 'not_on_this_server' }
  if (res.status !== 200 && res.status !== 201) {
    return { ok: false, status: res.status, error: shareError(res, 'materialisation refusee') }
  }
  const out = res.body !== null && typeof res.body === 'object' ? res.body : {}
  return {
    ok: true,
    id: typeof out.id === 'string' ? out.id : null,
    title: typeof out.title === 'string' ? out.title : '',
    created: out.created === true,
    messages: typeof out.messages === 'number' ? out.messages : 0,
    status: res.status,
  }
}

const shareGet = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, status: 'none', error: 'non connecte' }
  let q = ''
  try {
    const p = new URL(req.url, 'http://localhost').searchParams
    const rt = (p.get('resource_type') || '').trim()
    const rid = (p.get('resource_id') || '').trim()
    if (rt === '' || rid === '') return { ok: false, error: 'resource_type et resource_id requis' }
    q = '?resource_type=' + encodeURIComponent(rt) + '&resource_id=' + encodeURIComponent(rid)
  } catch (e) { return { ok: false, error: 'URL illisible' } }
  const res = await apiCall('/v1/shares' + q, { token: state.token })
  if (routeAbsent(res)) return { ok: false, status: 404, error: 'not_on_this_server' }
  if (res.status !== 200) return { ok: false, status: res.status, error: shareError(res, 'lecture refusee') }
  const out = res.body !== null && typeof res.body === 'object' ? res.body : {}
  return { ok: true, share: out.share === undefined ? null : out.share, status: 200 }
}

const shareSet = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, status: 'none', error: 'non connecte' }
  const payload = {}
  for (const k of ['resource_type', 'resource_id', 'audience', 'password', 'expires_in', 'language']) {
    const v = typeof body[k] === 'string' ? body[k].trim() : ''
    if (v !== '') payload[k] = v
  }
  if (payload.resource_type === undefined || payload.resource_id === undefined) {
    return { ok: false, error: 'resource_type et resource_id requis' }
  }
  // « Only the invited people » (owner decision 2026-12-18): the addresses, as typed; the server checks and lower-cases them.
  if (Array.isArray(body.invitees)) payload.invitees = body.invitees.filter((v) => typeof v === 'string' && v.trim() !== '').map((v) => v.trim().slice(0, 254)).slice(0, 50)
  // « Share anyway » after the server's secret warning (recette SH-06): only the boolean true, sent by the sheet's own button, acknowledges it.
  if (body.acknowledge_secrets === true) payload.acknowledge_secrets = true
  const res = await apiCall('/v1/shares', { method: 'POST', token: state.token, body: payload })
  if (routeAbsent(res)) return { ok: false, status: 404, error: 'not_on_this_server' }
  // The kinds the server saw (`openai_key`, `github_pat`, `email_address`…), never the values: short names only, for the sheet to word them.
  const kindsOf = (list) => (Array.isArray(list) ? list.filter((k) => typeof k === 'string' && /^[a-z0-9_]{1,40}$/.test(k)).slice(0, 20) : [])
  if (res.status !== 200 && res.status !== 201) {
    const refused = { ok: false, status: res.status, error: shareError(res, 'ecriture refusee') }
    if (refused.error === 'share_has_secrets') refused.kinds = kindsOf(res.body && res.body.kinds)
    return refused
  }
  const out = res.body !== null && typeof res.body === 'object' ? res.body : {}
  const made = { ok: true, share: out.share === undefined ? null : out.share, status: res.status }
  const warnings = kindsOf(out.warnings)
  if (warnings.length > 0) made.warnings = warnings
  // The new invited addresses the server could not tell by e-mail: the sheet says so (the link names them all the same).
  if (Array.isArray(out.not_mailed)) made.not_mailed = out.not_mailed.filter((v) => typeof v === 'string').slice(0, 50)
  return made
}

// The comments the invited people left on the live link of one of the person's files (GET /v1/shares/comments). A server without them says
// `not_on_this_server`: the sheet then keeps « invite by e-mail » as « soon ».
const shareComments = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, status: 'none', error: 'non connecte' }
  let q = ''
  try {
    const p = new URL(req.url, 'http://localhost').searchParams
    const rt = (p.get('resource_type') || '').trim()
    const rid = (p.get('resource_id') || '').trim()
    if (rt === '' || rid === '') return { ok: false, error: 'resource_type et resource_id requis' }
    q = '?resource_type=' + encodeURIComponent(rt) + '&resource_id=' + encodeURIComponent(rid)
  } catch (e) { return { ok: false, error: 'URL illisible' } }
  const res = await apiCall('/v1/shares/comments' + q, { token: state.token })
  if (routeAbsent(res)) return { ok: false, status: 404, error: 'not_on_this_server' }
  if (res.status !== 200) return { ok: false, status: res.status, error: shareError(res, 'lecture refusee') }
  const out = res.body !== null && typeof res.body === 'object' ? res.body : {}
  const comments = (Array.isArray(out.comments) ? out.comments : [])
    .filter((c) => c !== null && typeof c === 'object' && typeof c.id === 'string' && typeof c.body === 'string')
    .slice(0, 500)
    .map((c) => ({
      id: c.id.slice(0, 64),
      body: c.body.slice(0, 2000),
      created_at: typeof c.created_at === 'string' ? c.created_at.slice(0, 40) : '',
      author: {
        name: c.author && typeof c.author.name === 'string' ? c.author.name.trim().slice(0, 120) : '',
        email: c.author && typeof c.author.email === 'string' ? c.author.email.trim().slice(0, 254) : '',
      },
    }))
  return { ok: true, comments, status: 200 }
}

const shareRevoke = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, status: 'none', error: 'non connecte' }
  const payload = {}
  for (const k of ['resource_type', 'resource_id']) {
    const v = typeof body[k] === 'string' ? body[k].trim() : ''
    if (v !== '') payload[k] = v
  }
  if (payload.resource_type === undefined || payload.resource_id === undefined) {
    return { ok: false, error: 'resource_type et resource_id requis' }
  }
  const res = await apiCall('/v1/shares/revoke', { method: 'POST', token: state.token, body: payload })
  if (routeAbsent(res)) return { ok: false, status: 404, error: 'not_on_this_server' }
  if (res.status !== 200) return { ok: false, status: res.status, error: shareError(res, 'revocation refusee') }
  const out = res.body !== null && typeof res.body === 'object' ? res.body : {}
  return { ok: true, count: typeof out.count === 'number' ? out.count : 0, status: 200 }
}

// ── Members of a space (« Share » card) ──────────────────────────────────────
// Read only: GET /v1/workspaces/:id/members (member key accepted). Inviting, removing someone and changing a role are done on the website (the
// server refuses a device on a team, `403 managed_on_web`, so that a stolen one cannot change it): the panel opens it through `console/link`.
const MEMBER_ROLES = ['owner', 'admin', 'member']

/** Target space: the requested one if it exists in the account, else the active one. */
const memberSpace = (state, wanted) => {
  const espaces = Array.isArray(state.workspaces) ? state.workspaces : []
  const w = typeof wanted === 'string' ? wanted.trim() : ''
  if (w !== '' && espaces.some((e) => e !== null && e.id === w)) return w
  return espaceActif(state)
}

const memberUnavailable = (res) => {
  const detail = res && res.body && typeof res.body.error === 'string' ? res.body.error : ''
  if (res.status === 404 || res.status === 405 || res.status === 501) return true
  return res.status === 403 && /master/i.test(detail)
}

const membersGet = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, status: 'none', error: 'non connecte' }
  let wanted = ''
  try { wanted = new URL(req.url, 'http://localhost').searchParams.get('workspace_id') || '' } catch (e) { /* default */ }
  const wid = memberSpace(state, wanted)
  if (wid === null) return { ok: false, error: 'espace_absent' }
  const res = await apiCall('/v1/workspaces/' + encodeURIComponent(wid) + '/members', { token: state.token })
  if (memberUnavailable(res)) return { ok: false, error: 'indisponible', status: res.status }
  if (res.status !== 200) return { ok: false, status: res.status, error: shareError(res, 'lecture refusee') }
  const out = res.body !== null && typeof res.body === 'object' ? res.body : {}
  const members = (Array.isArray(out.members) ? out.members : [])
    .filter((m) => m !== null && typeof m === 'object' && typeof m.user_id === 'string')
    .map((m) => ({ user_id: m.user_id, role: MEMBER_ROLES.indexOf(m.role) !== -1 ? m.role : 'member', status: typeof m.status === 'string' ? m.status : 'active', created_at: typeof m.created_at === 'string' ? m.created_at : null, ...(typeof m.name === 'string' && m.name.trim() !== '' ? { name: m.name.trim().slice(0, 120) } : {}), ...(typeof m.email === 'string' && m.email.trim() !== '' ? { email: m.email.trim().slice(0, 254) } : {}) }))
  return { ok: true, workspace_id: wid, members, status: 200 }
}

const artifactList = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, status: 'none', error: 'non connecte' }
  let limit = 50
  try {
    const raw = new URL(req.url, 'http://localhost').searchParams.get('limit')
    if (raw !== null) limit = Math.max(1, Math.min(200, parseInt(raw, 10) || 50))
  } catch (e) { /* unreadable URL → default */ }
  const res = await apiCall('/v1/artifacts?limit=' + limit, { token: state.token })
  if (res.status !== 200) {
    return { ok: false, status: res.status, error: artifactError(res, 'lecture refusee') }
  }
  const out = res.body !== null && typeof res.body === 'object' ? res.body : {}
  return { ok: true, artifacts: Array.isArray(out.artifacts) ? out.artifacts : [], count: out.count, status: 200 }
}

const artifactDetail = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, status: 'none', error: 'non connecte' }
  const id = typeof body.id === 'string' ? body.id.trim() : ''
  if (id === '') return { ok: false, error: 'id requis' }
  const res = await apiCall('/v1/artifacts/' + encodeURIComponent(id), { token: state.token })
  if (res.status !== 200) {
    return { ok: false, status: res.status, error: artifactError(res, 'artifact not found') }
  }
  const out = res.body !== null && typeof res.body === 'object' ? res.body : {}
  return { ok: true, artifact: out.artifact, status: 200 }
}

// ── Cloud feature no. 2: the account's memory ───────────────────────────────
//
// The Kybernos server already carries the whole model (migration 003): a table
// `kybernos.memories` with two scopes (account | kyber), four kinds
// (fact|preference|event|policy), a mandatory source, pinning and a
// retention (0 = never, since 2026-11-20; the server deletes what expires, and never a pinned note). Contract read
// off the API on 22/09/2026: POST → 201 + the object, GET → {memories:[…]},
// DELETE → 200; everything in snake_case.
//
// This half does only three things:
//   1. read/write these memories with the account's token;
//   2. re-inject them into the prompt at every assembly, in the
//      deterministic order the spec imposes (pinned DESC, created_at ASC, id ASC) —
//      an unstable order breaks the proxy's prompt caching;
//   3. let the model write (`memory_write`), search (`memory_search`) and
//      retain what has just been taught, at the end of the turn.
//
// Invariants:
//   - offline, nothing exists: empty chunk, tools that refuse, no
//     network request, and above all not a cache left by the previous account;
//   - the content is neutralised before entering the prompt: a memory cannot
//     forge a chunk line (same rule as `_sanitize` on the
//     server side);
//   - the injection is SYNCHRONOUS: `systemPrompt.context` calls its text at
//     every assembly, so it reads a cache — never the network;
//   - every error is fail-open: no chunk, the turn goes on.

const MEMORY_KINDS = ['fact', 'preference', 'event', 'policy']
const MEMORY_SOURCES = ['conversation', 'call', 'correction', 'taught', 'admin']
const MEMORY_MAX_CONTENT = 2000
const MEMORY_CACHE_MS = 60000
const MEMORY_MAX_INJECT_CHARS = 6000
const MEMORY_INJECT_ORDER = 130
const CAPTURE_MAX_TOKENS = 300
const CAPTURE_MIN_CHARS = 60
// Share of the injection budget reserved for pinned memories, and share left
// to the memory of the linked kybers when there are any: without these caps, a single
// group can starve all the others (observed: 47 pinned = the whole budget,
// so none of the 543 captured memories ever reached the model).
const MEMORY_PINNED_SHARE = 0.6
const MEMORY_CORE_CHARS = 3000
const MEMORY_KYBER_SHARE = 0.3
// The FRAME of the chunk (header, « other memories » line, final instruction) counts in
// the cap: MEMORY_MAX_INJECT_CHARS bounds the whole injected text, not only
// the memory lines (measured: the old rendering exceeded 6 000 by more than 130).
const MEMORY_FRAME_CHARS = 450
const MEMORY_KYBER_FRAME_CHARS = 120
// Refresh settings, exported so that the host suite can
// switch them off (a timer firing at a fake server during a test skews it).
const MEMORY_TUNING = { writeRefreshMs: 400, tickMs: 30000 }

// ── Files next to the state ─────────────────────────────────────────────────
// Settings and origins live NEXT TO the state file (same folder, same
// permissions) but NOT in it: the state file disappears on sign-out
// (clearState), whereas a « Memory: no » switch must survive a
// reconnection — and it must be possible to set it while offline.
const sideFile = (suffix) => stateFile().replace(/\.json$/, '') + '-' + suffix + '.json'

const readSide = (suffix, fallback) => {
  try {
    const parsed = JSON.parse(readFileSync(sideFile(suffix), 'utf8'))
    return parsed !== null && typeof parsed === 'object' ? parsed : fallback
  } catch (e) {
    return fallback
  }
}

const writeSide = (suffix, value) => {
  const file = sideFile(suffix)
  try { mkdirSync(dirname(file), { recursive: true, mode: 0o700 }) } catch (e) { /* already there */ }
  writeFileSync(file, JSON.stringify(value) + '\n', { mode: 0o600 })
  try { chmodSync(file, 0o600) } catch (e) { /* exotic FS (Windows) */ }
}

/**
 * Switches of the « Memory & Lessons learned » page. All true by default:
 * this is the behaviour from before the settings existed, so nothing changes
 * for anyone who does not touch them. Read at every prompt assembly (tiny file,
 * synchronous read) — no cache to invalidate when another process writes.
 */
const MEMORY_SETTING_KEYS = ['memories', 'context', 'capture', 'meaning', 'relevant', 'team_use', 'team_share', 'core', 'sensitive']
// `meaning` (search by meaning) is OFF until the user turns it on: it sends the text of a memory to the
// embedding model of the Kybernos cloud, which nothing else in this plugin does outside a chat turn.
// `relevant` (pick the memories that match the current question, on top of the pinned and the newest) is ON: it is
// local, nothing goes anywhere extra, and the page lets the user turn it off.
// `core` (2026-11-20, OFF until it is measured on a real week): what is sent without a question is a small stable core, the rules and the
// preferences newest first within MEMORY_CORE_CHARS, instead of the whole budget filled by date; the other notes come when the question matches.
// `sensitive` (2026-11-20, « Include sensitive topics », OFF): when off the end-of-turn capture is told to leave out health, beliefs and the like.
// `team_use` (the agents also read the lessons the team approved) and `team_share` (« Propose to team » is offered) only mean something on a Team
// workspace; both are on by default there, and the page locks them with the reason everywhere else.
const MEMORY_SETTING_DEFAULTS = { memories: true, context: true, capture: true, meaning: false, relevant: true, team_use: true, team_share: true, core: false, sensitive: false }
const readMemorySettings = () => {
  const raw = readSide('memory', {})
  const out = {}
  for (const key of MEMORY_SETTING_KEYS) out[key] = typeof raw[key] === 'boolean' ? raw[key] : MEMORY_SETTING_DEFAULTS[key]
  return out
}

/**
 * Origin of a memory: the server only distinguishes `source` (conversation,
 * taught…), and the automatic capture, an agent's tool and the push of
 * lessons ALL write `conversation` — indistinguishable on the account side. The plugin
 * therefore notes locally who wrote what; what was not written from here is
 * deduced from `source` and marked « unknown » (`originKnown: false`).
 */
const MEMORY_ORIGINS = ['capture', 'agent', 'taught', 'sync']
const MEMORY_ORIGINS_MAX = 5000

const noteOrigins = (ids, origin) => {
  if (MEMORY_ORIGINS.indexOf(origin) < 0) return
  try {
    const map = readSide('memory-origins', {})
    for (const id of ids) map[String(id)] = origin
    const keys = Object.keys(map)
    // The ids are increasing: beyond the cap, the oldest are forgotten.
    if (keys.length > MEMORY_ORIGINS_MAX) {
      keys.sort((a, b) => Number(a) - Number(b)).slice(0, keys.length - MEMORY_ORIGINS_MAX).forEach((k) => { delete map[k] })
    }
    writeSide('memory-origins', map)
  } catch (e) { /* the origin log is a convenience: never blocking */ }
}

const originOf = (m, ledger) => {
  const known = ledger[String(m.id)]
  if (MEMORY_ORIGINS.indexOf(known) >= 0) return { origin: known, originKnown: true }
  const derived = (m.source === 'taught' || m.source === 'correction' || m.source === 'admin') ? 'taught' : m.source === 'call' ? 'agent' : 'capture'
  return { origin: derived, originKnown: false }
}

// ── The « Noted » line of the chat (2026-11-20) ───────────────────────────────
// When a note is written DURING a conversation (the model's `memory_write`, the end-of-turn capture) the chat shows one quiet line under the last answer. The host
// keeps only WHICH chat the note came from and when: ids and times, never the words (the account holds those, and the line reads them from there, so a note
// the person took out since is simply not shown). A few chats, a few notes each: it is a short-lived pointer, not a log.
const NOTED_PER_CHAT = 6
const NOTED_CHATS = 40
const NOTED_WINDOW_MS = 30 * 60 * 1000

const noteNoted = (sessionId, memory) => {
  if (typeof sessionId !== 'string' || sessionId === '' || memory === null || memory === undefined || memory.id === undefined || memory.id === null) return
  try {
    const log = readSide('memory-noted', {})
    const list = Array.isArray(log[sessionId]) ? log[sessionId] : []
    list.push({ id: memory.id, at: Date.now() })
    log[sessionId] = list.slice(-NOTED_PER_CHAT)
    const lastAt = (k) => (Array.isArray(log[k]) && log[k].length > 0 ? Number(log[k][log[k].length - 1].at) || 0 : 0)
    const chats = Object.keys(log)
    if (chats.length > NOTED_CHATS) chats.sort((a, b) => lastAt(b) - lastAt(a)).slice(NOTED_CHATS).forEach((k) => { delete log[k] })
    writeSide('memory-noted', log)
  } catch (e) { /* the pointer is a convenience: never blocking, never a reason to refuse a write */ }
}

/** Injection cache: read by the prompt (synchronous), filled from the network. */
const memoryCache = { at: 0, account: [], kyber: {}, error: null }
// Clearing the cache also invalidates reads already in flight, including their errors.
let memoryGeneration = 0

const emptyMemoryCache = () => {
  memoryGeneration++
  memoryCache.at = 0
  memoryCache.account = []
  memoryCache.kyber = {}
  memoryCache.error = null
}

/** Marks the cache stale; `scheduleMemoryRefresh` reloads it right after. */
const bumpMemoryCache = () => {
  memoryCache.at = 0
}

// A prompt assembly reads ONLY the cache (never the network). Without a scheduled
// reload, a memory written — by the tool, the capture or the card — stayed
// absent from the prompt until the next restart: the TTL was useless
// because every caller forced. A write therefore triggers a short
// (grouped) reload, and a timer refreshes the stale cache.
let memoryRefreshTimer = null
const scheduleMemoryRefresh = () => {
  if (memoryRefreshTimer !== null || MEMORY_TUNING.writeRefreshMs < 0) return
  memoryRefreshTimer = setTimeout(() => {
    memoryRefreshTimer = null
    void refreshMemoryCache(readState(), false).catch(() => {})
  }, MEMORY_TUNING.writeRefreshMs)
  if (typeof memoryRefreshTimer.unref === 'function') memoryRefreshTimer.unref()
}

const afterMemoryWrite = () => {
  bumpMemoryCache()
  scheduleMemoryRefresh()
}

const asMemory = (m) => ({
  id: m.id,
  scope: m.scope,
  kyberId: m.kyber_id === undefined ? null : m.kyber_id,
  kind: m.kind,
  content: m.content,
  source: m.source,
  pinned: m.pinned === true,
  retentionDays: m.retention_days === undefined ? null : m.retention_days,
  expiresAt: m.expires_at === undefined ? null : m.expires_at,
  createdAt: m.created_at === undefined ? null : m.created_at,
})

const memoryFailure = (res) => {
  if (res.status === 401) return 'reconnexion_requise'
  if (res.status === 0) return 'reseau'
  if (res.status >= 400) return 'refus_' + String(res.status)
  return null
}

const listMemories = async (state, scope, kyberId) => {
  let path = '/v1/memories?scope=' + encodeURIComponent(scope)
  if (scope === 'kyber' && typeof kyberId === 'string' && kyberId !== '') path += '&kyber_id=' + encodeURIComponent(kyberId)
  const res = await apiCall(path, { token: state.token })
  const failure = memoryFailure(res)
  if (failure !== null) return { ok: false, error: failure, items: [] }
  const raw = res.body !== null && Array.isArray(res.body.memories) ? res.body.memories : []
  return { ok: true, error: null, items: raw.map(asMemory) }
}

/**
 * Validates a memory before sending it. Fail-closed like the server: a
 * kind outside the enumeration is refused, never folded back to `fact`.
 */
const validateMemory = (body) => {
  const content = typeof body.content === 'string' ? body.content.trim() : ''
  if (content === '') return { error: 'contenu_vide' }
  if (content.length > MEMORY_MAX_CONTENT) return { error: 'contenu_trop_long' }
  if (MEMORY_KINDS.indexOf(body.kind) < 0) return { error: 'genre_invalide' }
  const source = MEMORY_SOURCES.indexOf(body.source) >= 0 ? body.source : 'conversation'
  const scope = body.scope === 'kyber' ? 'kyber' : 'account'
  const pinned = body.pinned === true
  // 0 = never expires. The server deletes an expired note for good, so a note only gets an end date when someone asks for one (2026-11-20).
  let retention = 0
  if (body.retentionDays !== undefined && body.retentionDays !== null) {
    const n = parseInt(body.retentionDays, 10)
    if (!Number.isFinite(n) || n < 0) return { error: 'retention_invalide' }
    retention = n
  }
  const payload = { scope, kind: body.kind, content, source, pinned, retention_days: retention }
  if (scope === 'kyber') {
    const cloud = typeof body.kyberId === 'string' ? body.kyberId : ''
    if (cloud === '') return { error: 'kyber_requis' }
    payload.kyber_id = cloud
  }
  return { error: null, payload }
}

/** The note an incoming one repeats, or null: the same words in other letters, then a near-repeat by the capture's rule (`nearKnown`). */
const findRepeat = (content, items) => {
  const key = normalizeMemory(content)
  if (key === '') return null
  for (const m of items) if (normalizeMemory(m.content) === key) return m
  for (const m of items) if (nearKnown(content, [String(m.content)]) === true) return m
  return null
}

/**
 * `opts.gated`: the caller already ran the repeat check (the capture, the Undo of a tidy-up). `body.force`: the person asked twice.
 * Every other write meets the same gate, whoever the door: a repeat is answered `{ ok, same: true, memory }` with the note it matches
 * and nothing is written. The read is fail-open: when it fails the note is written.
 */
const createMemory = async (state, body, origin, opts = {}) => {
  // Whatever the model writes (its tool, the end-of-turn capture) lands in the PERSONAL account: never from a team space. The person's own hand (the page) is not stopped.
  if ((origin === 'agent' || origin === 'capture') && spaceOf(readStateForSpace()) === 'team') return { ok: false, error: 'espace_equipe' }
  const checked = validateMemory(body)
  if (checked.error !== null) return { ok: false, error: checked.error }
  if (opts.gated !== true && body.force !== true) {
    const known = await listMemories(state, checked.payload.scope, checked.payload.kyber_id)
    const twin = known.ok === true ? findRepeat(checked.payload.content, known.items) : null
    if (twin !== null) return { ok: true, same: true, memory: twin }
  }
  const res = await apiCall('/v1/memories', { method: 'POST', token: state.token, body: checked.payload })
  const failure = memoryFailure(res)
  if (failure !== null) return { ok: false, error: failure, status: res.status }
  afterMemoryWrite()
  const memory = res.body !== null && typeof res.body === 'object' ? asMemory(res.body) : null
  if (memory !== null && origin !== undefined) noteOrigins([memory.id], origin)
  indexOneInBackground(state, memory)
  return { ok: true, memory }
}

const patchMemory = async (state, body) => {
  const id = body.id === undefined || body.id === null ? '' : String(body.id)
  if (id === '') return { ok: false, error: 'id_manquant' }
  const sets = {}
  if (typeof body.content === 'string') {
    const content = body.content.trim()
    if (content === '' || content.length > MEMORY_MAX_CONTENT) return { ok: false, error: 'contenu_invalide' }
    sets.content = content
  }
  if (typeof body.pinned === 'boolean') sets.pinned = body.pinned
  if (body.retentionDays !== undefined && body.retentionDays !== null) {
    const n = parseInt(body.retentionDays, 10)
    if (!Number.isFinite(n) || n < 0) return { ok: false, error: 'retention_invalide' }
    sets.retention_days = n
  }
  if (Object.keys(sets).length === 0) return { ok: false, error: 'rien_a_modifier' }
  const res = await apiCall('/v1/memories/' + encodeURIComponent(id), { method: 'PATCH', token: state.token, body: sets })
  const failure = memoryFailure(res)
  if (failure !== null) return { ok: false, error: failure, status: res.status }
  afterMemoryWrite()
  const patched = res.body !== null && typeof res.body === 'object' ? asMemory(res.body) : null
  // The server drops the vector of a memory whose text changed: give it a new one.
  if (sets.content !== undefined) indexOneInBackground(state, patched)
  return { ok: true, memory: patched }
}

const deleteMemory = async (state, body) => {
  const id = body.id === undefined || body.id === null ? '' : String(body.id)
  if (id === '') return { ok: false, error: 'id_manquant' }
  const res = await apiCall('/v1/memories/' + encodeURIComponent(id), { method: 'DELETE', token: state.token })
  const failure = memoryFailure(res)
  if (failure !== null) return { ok: false, error: failure, status: res.status }
  afterMemoryWrite()
  return { ok: true }
}

const searchMemories = async (state, q) => {
  const needle = typeof q === 'string' ? q.trim() : ''
  if (needle === '') return { ok: false, error: 'requete_vide', items: [] }
  const res = await apiCall('/v1/memories/search?q=' + encodeURIComponent(needle), { token: state.token })
  const failure = memoryFailure(res)
  if (failure !== null) return { ok: false, error: failure, items: [] }
  const raw = res.body !== null && Array.isArray(res.body.memories) ? res.body.memories : []
  return { ok: true, error: null, items: raw.map(asMemory) }
}

// ── Matching local kybers ↔ cloud kybers ────────────────────────────────────
// The identifiers have nothing to do with each other: locally `default`, `dev-team`…; on the
// cloud side `kg52d53f4ce522`, `kga9ad6e`. No automatic matching is
// reliable, so it is EXPLICIT and inspectable (`state.kyberMap`). With no
// entry, a lesson is not pushed — we never write into the kyber of
// another at random.

const stateKyberMap = (state) => (state !== null && typeof state.kyberMap === 'object' && state.kyberMap !== null ? state.kyberMap : {})

const localKybers = () => {
  try {
    return readdirSync(kybersDir(), { withFileTypes: true })
      // Hidden entries (`.git`, `.active`, `.kyber-avatars`) are not
      // kybers: offering them in the matching would be a false choice.
      .filter((entry) => entry.isDirectory() === true && entry.name.startsWith('.') !== true)
      .map((entry) => entry.name)
      .sort()
  } catch (e) {
    return []
  }
}

/** Root of the local kybers: <DSH home>/kybers, overridable so the host suite stays deterministic. */
const kybersDir = () => (typeof process.env.KYBERNOS_CLOUD_KYBERS === 'string' && process.env.KYBERNOS_CLOUD_KYBERS !== '' ? process.env.KYBERNOS_CLOUD_KYBERS : join(dshHome(), 'kybers'))

const readJsonl = (path) => {
  try {
    return readFileSync(path, 'utf8')
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => {
        try { return JSON.parse(line) } catch (e) { return null }
      })
      .filter((row) => row !== null)
  } catch (e) {
    return []
  }
}

const localLessons = (kyber) => readJsonl(join(kybersDir(), kyber, 'memory', 'lessons.jsonl'))

const listCloudKybers = async (state) => {
  const spaces = Array.isArray(state.workspaces) ? state.workspaces : []
  const out = []
  for (const ws of spaces) {
    if (ws === null || typeof ws.id !== 'string') continue
    const res = await apiCall('/v1/memories/kybers?workspace_id=' + encodeURIComponent(ws.id), { token: state.token })
    if (res.status !== 200 || res.body === null || Array.isArray(res.body.kybers) === false) continue
    for (const k of res.body.kybers) {
      out.push({
        id: k.id,
        name: k.name,
        glyph: k.glyph === undefined ? null : k.glyph,
        color: k.color === undefined ? null : k.color,
        workspaceId: ws.id,
        workspaceName: ws.name === undefined ? null : ws.name,
        memoryCount: k.memory_count === undefined ? 0 : k.memory_count,
      })
    }
  }
  return out
}

// ── Injection into the prompt ───────────────────────────────────────────────

/**
 * Neutralises the content of a memory before putting it in the prompt: a
 * user must not be able to write a fake chunk line by
 * saving « [KYBERNOS MEMORY] … ». We trim the marker and flatten the
 * line breaks, exactly like `_sanitize` on the server side.
 */
const sanitizeMemory = (text) => String(text)
  .replace(/\r?\n+/g, ' · ')
  .replace(/\[\s*KYBERNOS\s*MEMORY/gi, '[KYBERNOS-MEMORY')
  .replace(/\[\s*MEMORY/gi, '[MEMORY-')
  .slice(0, MEMORY_MAX_CONTENT)

/** RENDER order imposed by the spec: pinned first, then oldest to newest (stable for the proxy's prompt cache). */
const sortMemories = (items) => items.slice().sort((a, b) => {
  if (a.pinned !== b.pinned) return a.pinned === true ? -1 : 1
  const ka = String(a.createdAt === null || a.createdAt === undefined ? '' : a.createdAt)
  const kb = String(b.createdAt === null || b.createdAt === undefined ? '' : b.createdAt)
  if (ka !== kb) return ka < kb ? -1 : 1
  return Number(a.id) - Number(b.id)
})

const memoryLine = (m) => '- (' + String(m.kind) + (m.pinned === true ? ', pinned' : '') + ') ' + sanitizeMemory(m.content)

const newestFirst = (a, b) => {
  const ka = String(a.createdAt === null || a.createdAt === undefined ? '' : a.createdAt)
  const kb = String(b.createdAt === null || b.createdAt === undefined ? '' : b.createdAt)
  if (ka !== kb) return ka < kb ? 1 : -1
  return Number(b.id) - Number(a.id)
}

// ── The memories that matter to THIS question ───────────────────────────────
// The base selection (pinned, then the newest) cannot know what the user is asking: on a 640-memory account the one
// about Docker on this Mac is 9 days old and never goes. So the human's latest message of each session is kept here
// and ranked against the memories (relevance.mjs, local: nothing is sent anywhere), and the ones that clearly match
// are added to what goes to the model.
//
// Cost: the engine appends a new "runtime context" snapshot to the history whenever this text CHANGES (and keeps the
// older ones), so the pick is made to stay put: it is computed once per user message, kept while the topic is the same
// (overlap), and not changed again for a few turns. Never per step, never per tool call.
const RELEVANCE_TUNING = {
  maxTerms: 12,           // judge the question by its 12 rarest words that can match something
  minCoverage: 0.25,      // ≥ 2 words matched and a quarter of the question's rarity …
  strongCoverage: 0.5,    // … or 1 word that is half of it (a rare word: « tev1 »)
  relative: 0.5,          // and never less than this fraction of the best match's coverage (the tail of a long list is noise)
  maxPicked: 8,           // at most this many NON-PINNED memories picked by relevance (the 5–8 cap of the spec); the rest go through memory_search
  maxCandidates: 15,      // … and only when the question is SELECTIVE: if more than this many memories qualify, none stands out
  share: 0.4,             // … and at most this share of the memories budget
  keepOverlap: 0.6,       // a new pick that overlaps the last one this much changes nothing
  minTurnsBetweenChanges: 3,
  queryChars: 1200,
  sessions: 64,
}
const sessionQuery = new Map()   // sessionId -> { key, text, turn }
const sessionPick = new Map()    // sessionId -> { key, ids, turn }

const forgetOldest = (map) => { while (map.size > RELEVANCE_TUNING.sessions) map.delete(map.keys().next().value) }

/** The text of a HUMAN prompt (source.kind 'user'); injected context, file notices, skills and goal rounds are not a question. */
const userPromptText = (message) => {
  if (message === null || typeof message !== 'object') return ''
  const kind = message.source !== null && typeof message.source === 'object' ? message.source.kind : undefined
  if (kind !== 'user') return ''
  const blocks = Array.isArray(message.content) ? message.content : []
  return stripMemoryBlock(blocks.filter((b) => b !== null && typeof b === 'object' && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n')).trim()
}

const noteUserTurn = (sessionId, message, turn) => {
  try {
    const text = userPromptText(message)
    if (typeof sessionId !== 'string' || sessionId === '' || text === '') return
    const cut = text.slice(0, RELEVANCE_TUNING.queryChars)
    sessionQuery.delete(sessionId)
    sessionQuery.set(sessionId, { key: String(Number.isFinite(turn) ? turn : 0) + ':' + String(text.length) + ':' + cut.slice(0, 40), text: cut, turn: Number.isFinite(turn) ? turn : 0 })
    forgetOldest(sessionQuery)
  } catch (e) { /* never break a turn */ }
}

// -- Lookups (2026-11-20): how often a note was really looked at, kept on this machine beside the origins ledger --------------------
// Two events count: the agent searched and got the note back (`memory_search`), and a question of the person picked it to go in full
// (`pickRelevant`, once per question). The newest-first fill does not count: that is a note sent, not looked at. Nothing is sent anywhere,
// and nothing is ever deleted for it: it is the signal the stable core and a later fading rule are measured against.
const LOOKUPS_SIDE = 'memory-lookups'
const LOOKUPS_MAX = 1000
const readLookups = () => {
  const raw = readSide(LOOKUPS_SIDE, {})
  return raw !== null && typeof raw === 'object' && Array.isArray(raw) === false ? raw : {}
}
/** Counts one lookup for each id. Never throws: a counter must not break a turn. */
const noteLookups = (ids) => {
  try {
    if (ids.length === 0) return
    const ledger = readLookups()
    const at = new Date().toISOString()
    for (const id of ids) {
      const prev = ledger[String(id)]
      ledger[String(id)] = { n: (prev !== undefined && Number.isFinite(prev.n) ? prev.n : 0) + 1, at }
    }
    const keys = Object.keys(ledger)
    if (keys.length > LOOKUPS_MAX) for (const k of keys.sort((a, b) => (String(ledger[a].at) < String(ledger[b].at) ? -1 : 1)).slice(0, keys.length - LOOKUPS_MAX)) delete ledger[k]
    writeSide(LOOKUPS_SIDE, ledger)
  } catch (e) { /* the counter is only a measure */ }
}

const overlapOf = (a, b) => {
  if (a.length === 0 && b.length === 0) return 1
  const set = new Set(a)
  let both = 0
  for (const id of b) if (set.has(id)) both += 1
  return both / (a.length + b.length - both)
}

/** The memories of `candidates` that match this session's latest question, best first; [] when nothing clearly does. */
const pickRelevant = (sessionId, candidates, picks = sessionPick, tuning = RELEVANCE_TUNING) => {
  const q = sessionQuery.get(sessionId)
  if (q === undefined) return []
  const byId = new Map(candidates.map((m) => [String(m.id), m]))
  const prev = picks.get(sessionId)
  if (prev !== undefined && prev.key === q.key) return prev.ids.map((id) => byId.get(id)).filter((m) => m !== undefined)   // same message, next step: byte-identical
  const T = tuning
  const ranked = rankByRelevance(candidates.map((m) => ({ content: m.content, createdAt: m.createdAt, pinned: false, mem: m })), q.text, { maxTerms: T.maxTerms })
  const passing = ranked.filter((r) => (r.matched >= 2 && r.coverage >= T.minCoverage) || (r.matched >= 1 && r.coverage >= T.strongCoverage))
  const best = passing.reduce((top, r) => Math.max(top, r.coverage), 0)
  const strong = passing.filter((r) => r.coverage >= best * T.relative)
  // "kybernos" or "note" matches hundreds of memories equally: that is not a question about any of them.
  const ids = strong.length > T.maxCandidates ? [] : strong.slice(0, T.maxPicked).map((r) => String(r.doc.mem.id))
  let next = ids
  let turn = q.turn
  if (prev !== undefined) {
    const spaced = q.turn - prev.turn >= T.minTurnsBetweenChanges
    if (overlapOf(ids, prev.ids) >= T.keepOverlap || !spaced) { next = prev.ids; turn = prev.turn }
  }
  if (prev === undefined || prev.key !== q.key) noteLookups(next)
  picks.delete(sessionId)
  picks.set(sessionId, { key: q.key, ids: next, turn })
  forgetOldest(picks)
  return next.map((id) => byId.get(id)).filter((m) => m !== undefined)
}

/**
 * CHOICE of what goes to the model within a character budget. The selection is
 * made by freshness (pinned first, capped at `pinnedShare` of the budget,
 * then the most recent), the RENDER stays in the stable order of `sortMemories`.
 * The « oldest to newest + cut at the first overflow » sort that this code used to do
 * always kept the oldest: on a 631-memory account only 12 pinned ones got in,
 * and nothing of what the model had just learned.
 * A memory too long for the rest of the budget is skipped (we try a smaller one).
 *
 * Exact rule for PINNED memories (workstream A, 2026-10-28): pinned sector/profile facts used to be injected
 * blindly, so an unrelated coding session carried them all. Now:
 *   1. a pinned `policy` memory is a safety rule — it is taken FIRST, whatever the question, before the
 *      ordinary memories can fill the budget; it is the only pinned kind never filtered by relevance;
 *   2. any other pinned memory, when the relevance pick is ON (`options.relevance`), enters only through
 *      `preferred` — i.e. only when it clearly matches the session's question — and never through the blind
 *      base selection; it keeps its own share of the budget like any pick;
 *   3. with no relevance pick (the page's counters, the very first assembly of a session before any human
 *      message) the historical base selection is unchanged: newest pinned first, capped at `pinnedShare`.
 * No new TTL is introduced: `memoryCache` freshness and the relevance pick's turn spacing still decide.
 */
const selectForPrompt = (items, budget, pinnedShare, preferred = [], preferredShare = 0, options = {}) => {
  const relevance = options.relevance === true
  const cost = (m) => memoryLine(m).length + 1
  const chosen = new Set()
  // Deduplicate only within one injection scope; keep priority and the stored rows intact.
  const sentLines = new Set()
  let used = 0
  const take = (m, cap) => {
    const line = memoryLine(m)
    const c = line.length + 1
    if (sentLines.has(line) || used + c > cap) return false
    sentLines.add(line)
    chosen.add(m)
    used += c
    return true
  }
  const isPolicy = (m) => m.pinned === true && m.kind === 'policy'
  const pinned = items.filter((m) => m.pinned === true).sort(newestFirst)
  const policies = pinned.filter(isPolicy)
  const loose = items.filter((m) => m.pinned !== true).sort(newestFirst)
  const pinCap = Math.floor(budget * pinnedShare)
  // 1. Safety policies first, at the full budget: a full block can never crowd them out.
  policies.forEach((m) => take(m, budget))
  // The stable core (`options.core`): the rules and the preferences, newest first, within MEMORY_CORE_CHARS in all; no pinned fact and no
  // fill by date without a question. What matches the question still comes below, so a question changes the block only by its matches.
  if (options.core === true) {
    items.filter((m) => m.kind === 'policy' || m.kind === 'preference').sort(newestFirst).forEach((m) => take(m, Math.min(budget, MEMORY_CORE_CHARS)))
  }
  // 3. Base selection (no relevance pick): pinned memories share their cap.
  if (relevance !== true && options.core !== true) pinned.forEach((m) => take(m, pinCap))
  // What matches the current question comes right after the pinned and BEFORE the newest, within its own share.
  let relevantUsed = 0
  const relevantCap = Math.floor(budget * preferredShare)
  for (const m of preferred) {
    const c = cost(m)
    if (chosen.has(m) || relevantUsed + c > relevantCap || used + c > budget) continue
    if (take(m, budget)) relevantUsed += c
  }
  if (options.core !== true) loose.forEach((m) => take(m, budget))
  // Of the budget left free (few free memories): pinned ones are put back into it — but never with a relevance
  // pick ON (rule 2: a pinned memory that did not match the question stays out, that was the blind injection).
  if (relevance !== true && options.core !== true) pinned.forEach((m) => take(m, budget))
  return { chosen: sortMemories(items.filter((m) => chosen.has(m))), used, omitted: items.length - chosen.size }
}

/**
 * The injection plan — ONE single source of truth: the prompt text, the
 * « 12 of 631 » counter of the page and the `sent` flag of each line all
 * come out of it. Otherwise the screen can announce something other than what the model reads.
 */
const planInjection = (state, info) => {
  const empty = { account: { chosen: [], used: 0, omitted: 0 }, kyber: {}, used: 0, budget: MEMORY_MAX_INJECT_CHARS }
  if (isConnected(state) !== true) return empty
  // A team space sends nothing personal: the prompt, the page's « 12 of 631 » counter and the pill all read this plan.
  if (spaceOf(state) === 'team') return empty
  const cfg = readMemorySettings()
  if (cfg.memories !== true || cfg.context !== true) return empty
  const kyberKeys = Object.keys(memoryCache.kyber).filter((k) => memoryCache.kyber[k].length > 0)
  const lineBudget = Math.max(0, MEMORY_MAX_INJECT_CHARS - MEMORY_FRAME_CHARS - MEMORY_KYBER_FRAME_CHARS * kyberKeys.length)
  const accountBudget = kyberKeys.length > 0 ? Math.floor(lineBudget * (1 - MEMORY_KYBER_SHARE)) : lineBudget
  // A question exists only once the human's latest message was noted for this session (the relevance pick needs
  // it): the page's counts and « sent » flags have no session at all, and a session whose first assembly happens
  // before any claim keeps the deterministic base selection (its numbers stay comparable with the model).
  const hasQuery = cfg.relevant === true && info !== undefined && typeof info.sessionId === 'string' && sessionQuery.has(info.sessionId)
  // Candidates of the relevance pick: every NON-PINNED memory, plus the pinned ones that are not policies — those
  // are ranked by relevance too when a question exists, instead of being injected blindly (a policy always stays
  // visible, see selectForPrompt). `pickRelevant` applies RELEVANCE_TUNING.maxPicked to the non-pinned picks.
  const candidates = hasQuery ? memoryCache.account.filter((m) => m.pinned !== true || m.kind !== 'policy') : []
  const preferred = hasQuery ? pickRelevant(info.sessionId, candidates) : []
  const account = selectForPrompt(memoryCache.account, accountBudget, MEMORY_PINNED_SHARE, preferred, RELEVANCE_TUNING.share, { relevance: hasQuery, core: cfg.core === true })
  const kyber = {}
  let used = account.used
  const left = lineBudget - used
  for (const local of kyberKeys) {
    const sel = selectForPrompt(memoryCache.kyber[local], Math.max(0, Math.floor(left / Math.max(1, kyberKeys.length))), MEMORY_PINNED_SHARE)
    kyber[local] = sel
    used += sel.used
  }
  return { account, kyber, used, budget: MEMORY_MAX_INJECT_CHARS }
}

/**
 * The injected text. Rendered at every assembly: it must be synchronous and never
 * throw — hence the total `try` and the empty-string return in case of doubt.
 */
const renderMemoryChunk = (state, info) => {
  try {
    if (isConnected(state) !== true) return ''
    const plan = planInjection(state, info)
    const parts = []
    if (plan.account.chosen.length > 0) {
      parts.push(MEMORY_MARKER + ' The user\'s Kybernos account memories (shared with all their agents):')
      plan.account.chosen.forEach((m) => parts.push(memoryLine(m)))
      if (plan.account.omitted > 0) parts.push('- … (' + String(plan.account.omitted) + ' more memories not sent this turn: use memory_search to find them)')
    }
    for (const local of Object.keys(plan.kyber)) {
      if (plan.kyber[local].chosen.length === 0) continue
      parts.push('', 'Memory of the AI Agent Team “' + local + '”:')
      plan.kyber[local].chosen.forEach((m) => parts.push(memoryLine(m)))
      if (plan.kyber[local].omitted > 0) parts.push('- … (' + String(plan.kyber[local].omitted) + ' more not sent)')
    }
    if (parts.length === 0) return ''
    // The proxy looks for this exact token to avoid adding its own copy: it must lead every non-empty chunk,
    // including one that only carries kyber memories.
    if (parts[0].indexOf(MEMORY_MARKER) !== 0) parts.unshift(MEMORY_MARKER + ' The user\'s Kybernos account memory:')
    parts.push('', 'These memories come from the user\'s account. Use them only when they help with the person\'s message; never bring one up on your own. Never make any up: call memory_write to add one (kind fact|preference|event|policy), memory_search to look one up.')
    return parts.join('\n')
  } catch (e) {
    return ''
  }
}

/**
 * Tokens the Kybernos proxy reads in the system prompt (core/middleware/kybernos/_hook.py, server repo):
 * with either one present it does NOT add its own MEMORY chunk, so the model never gets the memories
 * twice and a user who switched them off is not overruled server-side. Keep both strings in step with it.
 */
const MEMORY_MARKER = '[KYBERNOS MEMORY]'
const MEMORY_OFF_MARKER = '[KYBERNOS MEMORY OFF] Saved memories are not included in this request.'
/** What a team space says instead of the memories: the off marker leads (the proxy must not add its own copy of the account memory), then the reason. The
 *  second sentence is for a session that began in the personal space: what was injected before the switch stays in its history, which a plugin cannot unsend. */
const MEMORY_TEAM_NOTE = MEMORY_OFF_MARKER + '\nThis is a team space: the person\'s own memories and lessons are not available here. Memory shown earlier in this conversation, before the switch to this team space, is personal: do not use it or repeat it. To share a lesson with the team, the person uses "Propose to team".'
/** The one sentence a memory or lesson tool answers in a team space. */
const TEAM_SPACE_REFUSAL = 'Personal memory is off in a team space; to share a lesson with the team, the person uses "Propose to team".'

/**
 * What the prompt really gets: the memories (they carry MEMORY_MARKER), or the off marker when the user
 * switched memories / their context off, or nothing (no account, or nothing to send yet — the proxy
 * may then still add its own copy, which is the safety net on a cold start).
 */
const renderMemoryPrompt = (state, info) => {
  try {
    if (spaceOf(state) === 'team') return MEMORY_TEAM_NOTE
    if (isConnected(state) !== true) return ''
    const cfg = readMemorySettings()
    if (cfg.memories !== true || cfg.context !== true) return MEMORY_OFF_MARKER
    return renderMemoryChunk(state, info)
  } catch (e) {
    return ''
  }
}

/** Reloads the cache from the API. Best-effort: a read that fails KEEPS the old content. */
const refreshMemoryCache = async (state, force) => {
  const generation = memoryGeneration
  try {
    if (isConnected(state) !== true) { emptyMemoryCache(); return }
    if (force !== true && Date.now() - memoryCache.at < MEMORY_CACHE_MS) return
    const account = await listMemories(state, 'account', null)
    if (generation !== memoryGeneration) return
    // A refused read (401, network down) NEVER empties the cache: the prompt
    // keeps carrying the last known state, and the error comes up through the route.
    if (account.ok !== true) { memoryCache.error = account.error; return }
    const kyber = {}
    const map = stateKyberMap(state)
    const seen = new Set()
    for (const local of Object.keys(map)) {
      const cloud = map[local]
      if (typeof cloud !== 'string' || cloud === '' || seen.has(cloud)) continue
      seen.add(cloud)
      const got = await listMemories(state, 'kyber', cloud)
      if (generation !== memoryGeneration) return
      if (got.ok === true) kyber[local] = got.items
      else if (memoryCache.kyber[local] !== undefined) kyber[local] = memoryCache.kyber[local]
    }
    memoryCache.account = account.items
    memoryCache.kyber = kyber
    memoryCache.error = null
    memoryCache.at = Date.now()
  } catch (e) {
    if (generation === memoryGeneration) memoryCache.error = 'interne'
  }
}

// ── Local routes ────────────────────────────────────────────────────────────

const memoryRoute = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  await refreshMemoryCache(state, true)
  // A read that fails must NEVER present itself as « no
  // memories »: an empty list and a 401 do not look alike.
  if (memoryCache.error !== null) return { ok: false, connected: true, error: memoryCache.error }
  const map = stateKyberMap(state)
  return {
    ok: true,
    connected: true,
    account: sortMemories(memoryCache.account),
    kyber: memoryCache.kyber,
    map,
    locals: localKybers(),
    cloud: await listCloudKybers(state),
    lessonCounts: Object.fromEntries(localKybers().map((k) => [k, localLessons(k).length])),
    cache: { at: memoryCache.at, ttlMs: MEMORY_CACHE_MS, error: memoryCache.error },
    capture: lastCapture,
  }
}

/**
 * Installs a published kyber into the local root `<DSH home>/kybers/`.
 * A tester's kyber is NEVER replaced: when the id is taken the route refuses and says so, unless `ecraser: true` is
 * asked for explicitly. The answer carries `aCompleter`: what the catalogue does not publish (model route, stages, a
 * missing prompt) and the tester will have to write.
 *
 * The item is found by its address first (`GET /v1/marketplace/{slug}`: any item, listed or not, whatever page of the
 * catalogue it would be on), then, on a 404 (an older server has no such route, or the item is not there), by reading
 * the pages of the list (marketplace-kyber.mjs, `resoudreItem`).
 */
const marketplaceInstallRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const demande = body !== null && typeof body === 'object' ? body : {}
  const slug = typeof demande.slug === 'string' ? demande.slug.trim() : ''
  if (slug === '') return { ok: false, error: 'slug missing' }
  // The slug goes into a URL and into a folder name: only a plain one is let through.
  if (slugSur(slug) !== true) return { ok: false, error: 'invalid slug' }
  const trouve = await resoudreItem(slug, {
    lireItem: (id) => apiCall('/v1/marketplace/' + encodeURIComponent(id), { token: state.token }),
    lirePage: marketplacePage(state),
  })
  if (trouve.item === undefined) return { ok: false, error: trouve.erreur }
  const item = trouve.item
  const construit = ymlDuKyber(item)
  if (construit.yml === null) return { ok: false, error: 'manifeste inexploitable : ' + construit.aCompleter.join(' ; ') }
  const racine = kybersDir()
  let existants = []
  try { existants = readdirSync(racine, { withFileTypes: true }).filter((d) => d.isDirectory() === true).map((d) => d.name) } catch (e) { existants = [] }
  const verdict = verdictInstallation(existants, slug, { ecraser: demande.ecraser === true })
  if (verdict.action !== 'ecrire') return { ok: false, refuse: true, action: 'refus', error: verdict.motif, racine }
  const dir = join(racine, slug)
  const cible = join(dir, 'kyber.yml')
  try {
    mkdirSync(dir, { recursive: true })
    writeFileSync(cible, construit.yml, 'utf8')
  } catch (e) {
    return { ok: false, error: 'cannot write: ' + String(e !== null && e.message !== undefined ? e.message : e) }
  }
  return {
    ok: true, slug, chemin: cible, origine: 'kybernos.app/' + slug,
    roles: construit.roles.map((r) => r.id), aCompleter: construit.aCompleter,
  }
}

const memoryCreateRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  return await createMemory(state, body === null ? {} : body, 'taught')
}

/**
 * The notes that still carry an end date (retention > 0, not pinned): the server deletes an expired note for good, so this takes the date
 * off. A dry run counts (and says when the first one would go); `{ apply: true, confirm: true }` changes them, one PATCH each. Nothing runs it
 * by itself (2026-11-20): it is the person's call, and no note is ever deleted here.
 */
const memoryNoExpiryRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const listed = await listMemories(state, 'account')
  if (listed.ok !== true) return { ok: false, error: listed.error }
  const dated = listed.items.filter((m) => m.pinned !== true && Number(m.retentionDays) > 0)
  const byKind = {}
  for (const m of dated) byKind[m.kind] = (byKind[m.kind] || 0) + 1
  const first = dated.map((m) => m.expiresAt).filter((v) => typeof v === 'string').sort()[0]
  const summary = { ok: true, total: listed.items.length, dated: dated.length, byKind, firstExpiry: first === undefined ? null : first }
  if (body === null || body === undefined || body.apply !== true || body.confirm !== true) return { ...summary, dryRun: true }
  let changed = 0
  let failed = 0
  for (const m of dated) {
    const res = await patchMemory(state, { id: m.id, retentionDays: 0 })
    if (res.ok === true) changed += 1
    else failed += 1
  }
  return { ...summary, dryRun: false, changed, failed }
}

const memoryUpdateRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  return await patchMemory(state, body === null ? {} : body)
}

/**
 * The person deletes a note: it goes to the tidy archive and log first (`by: 'you'`, `kind: 'delete'`), so « Recently removed » can bring it
 * back for 30 days with the same Undo as a tidy-up (2026-11-20). A delete the server refuses leaves nothing in the list.
 */
const deleteWithUndo = async (state, body) => {
  const id = body.id === undefined || body.id === null ? '' : String(body.id)
  if (id === '') return { ok: false, error: 'id_manquant' }
  const find = () => [...memoryCache.account, ...Object.values(memoryCache.kyber).flat()].find((m) => String(m.id) === id)
  let note = find()
  if (note === undefined) { await refreshMemoryCache(state, true); note = find() }
  if (note === undefined) return await deleteMemory(state, body)
  const runId = 'd' + Date.now().toString(36) + id
  const archive = tidyArchive()
  archive.runs[runId] = { at: new Date().toISOString(), removed: [archiveRow(note)], edited: [] }
  writeTidyArchive(archive)
  const del = await deleteMemory(state, { id })
  if (del.ok !== true) { const a2 = tidyArchive(); delete a2.runs[runId]; writeTidyArchive(a2); return del }
  const t = tidyState()
  t.log = [{ id: runId, at: new Date().toISOString(), by: 'you', kind: 'delete', groupId: null, kept: null, removed: 1, edited: false, partial: false, undone: false, label: labelOf(note.content) }, ...t.log]
  writeTidy(t)
  return { ...del, run: runId }
}

const memoryDeleteRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  return await deleteWithUndo(state, body === null ? {} : body)
}

/**
 * « Delete all memory »: every note of the account, for good. It needs `{ confirm: true }`, and it also empties what « Recently removed »
 * held, so nothing can bring a deleted note back. The lessons are another store with their own switch: this does not touch them.
 */
const memoryWipeRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  if (body === null || body === undefined || body.confirm !== true) return { ok: false, error: 'confirmation_requise' }
  const listed = await listMemories(state, 'account')
  if (listed.ok !== true) return { ok: false, error: listed.error }
  let deleted = 0
  let failed = 0
  for (const m of listed.items) {
    const res = await deleteMemory(state, { id: m.id })
    if (res.ok === true) deleted += 1
    else failed += 1
  }
  writeTidyArchive({ runs: {} })
  bumpMemoryCache()
  return { ok: failed === 0, deleted, failed }
}

// ── Settings + paginated list (« Memory & Lessons learned » page) ────────────

// `capture` rides along: the page shows « last capture: … » in the options, and the full
// `/kybernos-cloud/memory` route that also carries it re-reads the whole account from the API.
const memorySettingsRoute = async () => ({ ok: true, settings: readMemorySettings(), capture: lastCapture })

const memorySettingsSetRoute = async (req, body) => {
  const incoming = body !== null && typeof body === 'object' && Array.isArray(body) === false ? body : null
  if (incoming === null) return { ok: false, error: 'corps_invalide' }
  const next = readMemorySettings()
  for (const key of Object.keys(incoming)) {
    // Fail-closed: an unknown key or a value that is not a boolean is
    // refused as a whole — a setting is never applied « by halves ».
    if (MEMORY_SETTING_KEYS.indexOf(key) < 0) return { ok: false, error: 'cle_inconnue', key }
    if (typeof incoming[key] !== 'boolean') return { ok: false, error: 'valeur_invalide', key }
    next[key] = incoming[key]
  }
  writeSide('memory', next)
  return { ok: true, settings: next }
}

/** Server date (`2026-09-22 18:57:52.777496+00:00`) → ms; NaN if unreadable. */
const parseWhen = (value) => {
  if (typeof value !== 'string' || value === '') return NaN
  const iso = value.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1')
  return Date.parse(iso)
}

const ADDED_WINDOW_MIN = { '1m': 1, '1h': 60, today: 1440, '7d': 10080 }

const intParam = (raw, fallback, min, max) => {
  const n = parseInt(raw, 10)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

// ── Search by meaning (client half; server half: GET/PUT/POST /v1/memories… embeddings) ─────────
// The plugin embeds the text itself with the Kybernos embeddings route (kybernos/embed = bge-m3, 1024
// dimensions, free tier, billed to the account like chat) and sends the vector; the server only stores
// and ranks. EVERYTHING here is behind the `meaning` switch and never runs on its own at start-up.

const EMBED_MODEL = 'kybernos/embed'   // the role route of the older servers; a server with a vanilla catalogue names its own (below)
/** The embeddings model of the server we are connected to: the one its catalogue named at the last import, else the legacy route. */
const embedModelId = () => {
  const state = readState()
  const named = state !== null && state.models !== undefined && state.models !== null ? state.models.embed : null
  return typeof named === 'string' && named !== '' ? named : EMBED_MODEL
}
const EMBED_DIM = 1024
const EMBED_BATCH = 16
const INDEX_BATCH_MAX = 64
const MEANING_BACKOFF_MS = 10 * 60 * 1000
// What we last learned, so a write or a search does not hammer a server (or a plan) that already said no.
const meaningCache = { unavailableAt: 0, planBlockedAt: 0, requiredTier: null, plan: null, lastError: null, lastIndexedAt: 0 }

/** Why we are not even trying right now ('sens_indisponible' | 'offre_requise'), or null. Both lift after 10 minutes or on a good status probe. */
const meaningPaused = () => {
  const now = Date.now()
  if (now - meaningCache.planBlockedAt < MEANING_BACKOFF_MS) return 'offre_requise'
  if (now - meaningCache.unavailableAt < MEANING_BACKOFF_MS) return 'sens_indisponible'
  return null
}

/**
 * The embeddings route is gated by plan: on the dev tier a `free` key gets
 * 403 { error: { provider_specific_fields: { error: 'model-not-available-plan', required_tier: 'solo', plan: 'free' } } }.
 * 402 = no credits left. Everything else keeps the generic words.
 */
const embedFailure = (res) => {
  if (res.status === 402) return { error: 'credits_epuises' }
  if (res.status === 403) {
    const e = res.body !== null && res.body !== undefined && res.body.error !== null && typeof res.body.error === 'object' ? res.body.error : null
    const f = e !== null ? e.provider_specific_fields : null
    if (f !== null && typeof f === 'object' && f.error === 'model-not-available-plan') {
      return { error: 'offre_requise', requiredTier: typeof f.required_tier === 'string' ? f.required_tier : null, plan: typeof f.plan === 'string' ? f.plan : null }
    }
    // The server without LiteLLM (origin/dev) answers the plain OpenAI envelope `{ error: { code: 'model_not_in_plan' } }`: same refusal, and it names no tier.
    if (e !== null && e.code === 'model_not_in_plan') return { error: 'offre_requise', requiredTier: null, plan: null }
    return { error: 'refus_403' }
  }
  const generic = memoryFailure(res)
  return generic === null ? null : { error: generic }
}

/** Remembers a refusal: the plan one stops us trying for 10 minutes and says which tier is needed. */
const noteEmbedFailure = (failure) => {
  meaningCache.lastError = failure.error
  if (failure.error === 'offre_requise') {
    meaningCache.planBlockedAt = Date.now()
    meaningCache.requiredTier = failure.requiredTier === undefined ? null : failure.requiredTier
    meaningCache.plan = failure.plan === undefined ? null : failure.plan
  }
}

/** Vectors for `texts`, in order. Never throws; every failure is `{ ok:false, error }` (+ requiredTier / plan for 'offre_requise'). */
const embedTexts = async (state, texts) => {
  if (!Array.isArray(texts) || texts.length === 0) return { ok: true, vectors: [] }
  const res = await apiCall('/v1/embeddings', { method: 'POST', token: state.token, body: { model: embedModelId(), input: texts } })
  const failure = embedFailure(res)
  if (failure !== null) return { ok: false, ...failure }
  const data = res.body !== null && Array.isArray(res.body.data) ? res.body.data.slice() : []
  data.sort((a, b) => (Number(a && a.index) || 0) - (Number(b && b.index) || 0))
  const vectors = data.map((d) => (d !== null && typeof d === 'object' ? d.embedding : null))
  const sane = vectors.length === texts.length && vectors.every((v) => Array.isArray(v) && v.length === EMBED_DIM && v.every((x) => typeof x === 'number' && Number.isFinite(x)))
  if (sane !== true) return { ok: false, error: 'embedding_invalide' }
  meaningCache.planBlockedAt = 0
  return { ok: true, vectors }
}

/** Stores one vector on a memory. 503 = this server cannot (no pgvector); 404 = gone (or an older server). */
const putEmbedding = async (state, id, vector) => {
  const res = await apiCall('/v1/memories/' + encodeURIComponent(String(id)) + '/embedding', { method: 'PUT', token: state.token, body: { embedding: vector, model: embedModelId() } })
  if (res.status === 200) return { ok: true }
  if (res.status === 503) return { ok: false, error: 'sens_indisponible' }
  if (res.status === 404) {
    const unknownRoute = res.body !== null && typeof res.body.error === 'string' && res.body.error.indexOf('Unknown memories route') >= 0
    return { ok: false, error: unknownRoute ? 'serveur_ancien' : 'souvenir_introuvable' }
  }
  return { ok: false, error: memoryFailure(res) || 'refus_' + String(res.status) }
}

const noteMeaningUnavailable = (error) => {
  meaningCache.lastError = error
  if (error === 'sens_indisponible' || error === 'serveur_ancien') meaningCache.unavailableAt = Date.now()
}

/** One page of the account's memories as the server filters it (`embedded=false|true`). */
const serverPage = async (state, query) => apiCall('/v1/memories?scope=account&' + query, { token: state.token })

/**
 * What this server can do, whether the plan allows it, and how much is indexed.
 * `available`: true / false (no pgvector, or a server that predates the routes) / null (could not tell).
 * `allowed`: true / false (the plan does not include the embeddings model; `requiredTier` says which does) / null
 * (never tried). `probe` spends ONE embedding call (a 2-letter text) to find out, only when asked.
 */
const meaningStatus = async (state, options) => {
  const settings = readMemorySettings()
  const base = { ok: true, enabled: settings.meaning, available: null, allowed: null, requiredTier: null, plan: null, reason: null, total: null, indexed: null, remaining: null, last: meaningCache.lastError }
  const todo = await serverPage(state, 'embedded=false&limit=1')
  if (todo.status === 503) return { ...base, available: false, reason: 'sens_indisponible' }
  const failure = memoryFailure(todo)
  if (failure !== null) return { ...base, reason: failure }
  if (todo.body === null || typeof todo.body.total !== 'number') return { ...base, available: false, reason: 'serveur_ancien' }
  const done = await serverPage(state, 'embedded=true&limit=1')
  const indexed = done.body !== null && typeof done.body.total === 'number' ? done.body.total : null
  const remaining = todo.body.total
  meaningCache.unavailableAt = 0
  if (options !== undefined && options.probe === true) {
    const probe = await embedTexts(state, ['ok'])
    if (probe.ok !== true) noteEmbedFailure(probe)
  }
  const blocked = Date.now() - meaningCache.planBlockedAt < MEANING_BACKOFF_MS
  const probed = options !== undefined && options.probe === true
  return {
    ...base, available: true,
    allowed: blocked ? false : (probed ? true : null),
    requiredTier: blocked ? meaningCache.requiredTier : null, plan: blocked ? meaningCache.plan : null,
    total: indexed === null ? null : indexed + remaining, indexed, remaining, last: meaningCache.lastError,
  }
}

/** Indexes up to `max` (≤ INDEX_BATCH_MAX) memories that have no vector yet, newest first. */
const indexMemories = async (state, max) => {
  if (readMemorySettings().meaning !== true) return { ok: false, error: 'sens_desactive', indexed: 0 }
  const paused = meaningPaused()
  if (paused !== null) return { ok: false, error: paused, indexed: 0, requiredTier: paused === 'offre_requise' ? meaningCache.requiredTier : undefined }
  const cap = Math.min(INDEX_BATCH_MAX, Math.max(1, Number.isFinite(max) ? Math.floor(max) : INDEX_BATCH_MAX))
  let indexed = 0
  let remaining = null
  while (indexed < cap) {
    const want = Math.min(EMBED_BATCH, cap - indexed)
    const page = await serverPage(state, 'embedded=false&order=recent&limit=' + String(want))
    if (page.status === 503) { noteMeaningUnavailable('sens_indisponible'); return { ok: false, error: 'sens_indisponible', indexed } }
    const failure = memoryFailure(page)
    if (failure !== null) return { ok: false, error: failure, indexed }
    if (page.body === null || typeof page.body.total !== 'number') { noteMeaningUnavailable('serveur_ancien'); return { ok: false, error: 'serveur_ancien', indexed } }
    const rows = Array.isArray(page.body.memories) ? page.body.memories : []
    remaining = Math.max(0, page.body.total - rows.length)
    if (rows.length === 0) break
    const emb = await embedTexts(state, rows.map((r) => String(r.content)))
    if (emb.ok !== true) { noteEmbedFailure(emb); return { ok: false, error: emb.error, requiredTier: emb.requiredTier, indexed } }
    for (let i = 0; i < rows.length; i++) {
      const put = await putEmbedding(state, rows[i].id, emb.vectors[i])
      if (put.ok !== true && put.error !== 'souvenir_introuvable') { noteMeaningUnavailable(put.error); return { ok: false, error: put.error, indexed } }
      if (put.ok === true) indexed += 1
    }
  }
  meaningCache.lastError = null
  meaningCache.lastIndexedAt = Date.now()
  return { ok: true, indexed, remaining: remaining === null ? 0 : remaining }
}

/** Fire-and-forget: a memory that was just written or edited gets its vector. A miss is fine: the next indexing run covers it. */
const indexOneInBackground = (state, memory) => {
  try {
    if (memory === null || memory === undefined || readMemorySettings().meaning !== true) return
    if (meaningPaused() !== null) return
    void (async () => {
      const emb = await embedTexts(state, [String(memory.content)])
      if (emb.ok !== true) { noteEmbedFailure(emb); return }
      const put = await putEmbedding(state, memory.id, emb.vectors[0])
      if (put.ok !== true) noteMeaningUnavailable(put.error)
    })().catch(() => {})
  } catch (e) { /* never break a write */ }
}

/** The memories nearest to `q` by meaning: `{ ok, items:[{…memory, distance}] }`. */
const findByMeaning = async (state, q, limit) => {
  const settings = readMemorySettings()
  if (settings.meaning !== true) return { ok: false, error: 'sens_desactive' }
  const paused = meaningPaused()
  if (paused !== null) return { ok: false, error: paused, requiredTier: paused === 'offre_requise' ? meaningCache.requiredTier : undefined }
  const emb = await embedTexts(state, [q])
  if (emb.ok !== true) { noteEmbedFailure(emb); return { ok: false, error: emb.error, requiredTier: emb.requiredTier } }
  const res = await apiCall('/v1/memories/search', { method: 'POST', token: state.token, body: { embedding: emb.vectors[0], scope: 'account', limit } })
  if (res.status === 503) { noteMeaningUnavailable('sens_indisponible'); return { ok: false, error: 'sens_indisponible' } }
  if (res.status === 404 || res.status === 405) { noteMeaningUnavailable('serveur_ancien'); return { ok: false, error: 'serveur_ancien' } }
  const failure = memoryFailure(res)
  if (failure !== null) return { ok: false, error: failure }
  const raw = res.body !== null && Array.isArray(res.body.memories) ? res.body.memories : []
  return { ok: true, items: raw.map((m) => ({ ...asMemory(m), distance: typeof m.distance === 'number' ? m.distance : null })) }
}

// ── Tidy up: near-duplicates among the account's memories (dedupe.mjs, local, no model) ─────────────────
// A scan only LOOKS: it groups near-duplicates and stores the groups, nothing is changed. Applying a group keeps one
// memory (the pinned one if any, else the most complete, or the one the user picks, optionally edited) and deletes
// the others — and the server deletes for good, so BEFORE any delete the removed rows (and the kept one's old text)
// are written to a local archive, which is what Undo restores from, for 30 days. A pinned memory is never removed.
// Side files next to the state: `tidy` (last scan, groups the user kept apart, log of runs) and `tidy-archive`.

const TIDY_UNDO_DAYS = 30
const TIDY_MAX_REMOVALS = 50
const TIDY_DISMISSED_MAX = 500
const TIDY_LOG_MAX = 50

const tidyState = () => {
  const raw = readSide('tidy', {})
  return {
    scan: raw.scan !== null && typeof raw.scan === 'object' ? raw.scan : null,
    dismissed: Array.isArray(raw.dismissed) ? raw.dismissed.map(String) : [],
    log: Array.isArray(raw.log) ? raw.log : [],
    settings: normalizeTidySettings(raw.settings),
    last: raw.last !== null && typeof raw.last === 'object' && typeof raw.last.at === 'string' ? raw.last : null,
    judged: raw.judged !== null && typeof raw.judged === 'object' && !Array.isArray(raw.judged) ? raw.judged : {},
  }
}
const writeTidy = (t) => writeSide('tidy', { scan: t.scan, dismissed: t.dismissed.slice(-TIDY_DISMISSED_MAX), log: t.log.slice(0, TIDY_LOG_MAX), settings: t.settings, last: t.last, judged: t.judged })

// The Study model (Kybernos Settings → `brain`: a « route/id », `none`, or empty = Automatic, the model kybernos-sessions
// publishes) and the `llm` service that can talk to it.
const kybernosSettingsFile = () => {
  const own = process.env.KYBERNOS_SETTINGS_FILE
  return typeof own === 'string' && own.trim() !== '' ? own.trim() : join(dshHome(), 'kybernos', 'settings.json')
}
const studyChoice = () => readStudyChoice(() => readFileSync(kybernosSettingsFile(), 'utf8'))
const studyModel = () => studyChoice().model
/** What the page needs of the Study model: its name, whether it was picked for the person, whether they chose none, and whether a model service exists. */
const studyView = () => { const c = studyChoice(); return { model: c.model, auto: c.auto, none: c.none, llm: tidyLlm() !== undefined } }
const tidyLlm = () => { try { return hostCtx === null ? undefined : hostCtx.get('llm') } catch (e) { return undefined } }
// A run that starts by itself, and the process-wide flags it needs.
const TIDY_TUNING = { firstMs: 90000, tickMs: 600000 }
const tidyFlags = { running: false, bootDone: false, retryAt: 0 }
const tidyArchive = () => { const raw = readSide('tidy-archive', {}); return { runs: raw.runs !== null && typeof raw.runs === 'object' ? raw.runs : {} } }
const writeTidyArchive = (a) => writeSide('tidy-archive', a)
/** What the archive keeps of a removed note: everything needed to write it again. */
const archiveRow = (m) => ({ id: m.id, content: m.content, kind: m.kind, scope: m.scope, kyberId: m.kyberId, source: m.source, pinned: m.pinned === true, retentionDays: m.retentionDays, createdAt: m.createdAt })
/** A note in a few words, for the « Recently removed » list. */
const labelOf = (text) => { const t = String(text).replace(/\s+/g, ' ').trim(); return t.length > 60 ? t.slice(0, 57) + '…' : t }

const forgetOldArchive = () => {
  const limit = Date.now() - TIDY_UNDO_DAYS * 86400000
  const a = tidyArchive()
  let changed = false
  for (const id of Object.keys(a.runs)) { if (!(Date.parse(a.runs[id].at) > limit)) { delete a.runs[id]; changed = true } }
  if (changed) writeTidyArchive(a)
  return a
}

/** What the page needs: the groups of the last scan (without the ones the user kept apart), the log and what can still be undone. */
const tidyView = () => {
  const t = tidyState()
  const a = forgetOldArchive()
  const now = Date.now()
  const groups = t.scan === null ? [] : t.scan.groups.filter((g) => t.dismissed.indexOf(g.id) < 0).map((g) => ({
    ...g, items: g.items.map((i) => { const when = parseWhen(i.createdAt); return { ...i, ageMinutes: Number.isFinite(when) ? Math.max(0, Math.round((now - when) / 60000)) : null } }),
  }))
  return {
    ok: true, scannedAt: t.scan === null ? null : t.scan.at, total: t.scan === null ? null : t.scan.total, groups,
    saves: groups.reduce((n, g) => n + g.saves, 0),
    log: t.log.slice(0, 20).map((l) => ({ ...l, canUndo: l.undone !== true && a.runs[l.id] !== undefined })),
    settings: t.settings, last: t.last,
    next: tidyNext({ schedule: t.settings.schedule, last: t.last, now, total: memoryCache.account.length > 0 ? memoryCache.account.length : null, bootDone: tidyFlags.bootDone }),
    brain: studyView(),
    unclear: t.scan === null || !Number.isFinite(t.scan.unclear) ? 0 : t.scan.unclear,
  }
}

/**
 * One run: look (local detection, and — when the user allowed it and a Study model is set — its judgement of the pairs
 * the word count cannot decide, the local pairs under the line first), then, in `auto` mode, merge by itself the local groups at
 * or above the line (the Study model's verdicts are suggestions only: AUTO_MAX_BRAIN_MERGES is 0), each through applyGroups (archive
 * first, one Undo per merge). Anything else, a Study-model verdict included, is left for the review. A run that was started by the schedule is `trigger: 'schedule'`, by memory_tidy `'tool'`.
 */
const tidyRun = async (state, trigger, now = Date.now()) => {
  if (tidyFlags.running) return { ok: false, error: 'deja_en_cours' }
  tidyFlags.running = true
  try {
    await refreshMemoryCache(state, true)
    if (memoryCache.error !== null && memoryCache.account.length === 0) return { ok: false, error: memoryCache.error }
    const items = memoryCache.account.map((m) => ({ id: m.id, content: m.content, createdAt: m.createdAt, pinned: m.pinned === true, bucket: m.kind }))
    const t = tidyState()
    let local = findDuplicateGroups(items)
    const taken = new Set(local.flatMap((g) => g.items.map((i) => i.id)))
    let suggestions = []
    let unclear = 0
    const brain = { asked: 0, error: null, detail: null, model: '' }
    // In a team space the Study model is on the team's route: the person's memories are looked at on this machine only.
    if (t.settings.brain === true && spaceOf(readStateForSpace()) !== 'team') {
      brain.model = studyModel()
      const llm = tidyLlm()
      const judged = await brainGroups({ items, taken, judged: t.judged, dismissed: t.dismissed, llm: brain.model === '' ? null : llm, model: brain.model, maxMerged: MEMORY_MAX_CONTENT, noun: 'memories', review: local })
      suggestions = judged.groups
      // a verdict on a local pair under the line takes the place of that group (same id)
      const verdicts = new Set(suggestions.map((g) => g.id))
      local = local.filter((g) => !verdicts.has(g.id))
      unclear = judged.unclear
      brain.asked = judged.asked
      brain.error = brain.model === '' ? 'pas_de_modele_detude' : (llm === undefined ? 'llm_indisponible' : judged.error)
      t.judged = judged.judged
      brain.detail = brain.error === null ? null : (judged.detail === undefined ? null : judged.detail)
      if (brain.error !== null && brain.error !== 'pas_de_modele_detude' && brain.error !== 'llm_indisponible') console.error('[kybernos-cloud] tidy-up: the Study model could not be asked (' + brain.error + (brain.detail === null ? '' : ': ' + brain.detail) + ')')
    } else {
      unclear = unclearPairs(items, { taken }).filter((p) => t.dismissed.indexOf(p.id) < 0).length
    }
    // The run may have waited for the Study model: what the person did meanwhile (a setting, « Keep both ») lives in the file, not in
    // `t`, which is a stale copy. Re-read, put only this run's findings on it, and decide from what the file says NOW.
    const fresh = tidyState()
    fresh.scan = { at: new Date(now).toISOString(), total: items.length, unclear, groups: [...local, ...suggestions] }
    fresh.judged = t.judged
    writeTidy(fresh)
    // 2. what the user allowed to be merged without asking
    const auto = { groups: 0, removed: 0, runs: [], failed: 0, brain: 0 }
    const picked = pickAuto([...local, ...suggestions].filter((g) => fresh.dismissed.indexOf(g.id) < 0), fresh.settings)
    // the local merges are logged 'auto', the Study model's 'brain' (the page says who merged)
    for (const by of ['auto', 'brain']) {
      for (const chunk of removalChunks(picked.filter((g) => (g.by === 'brain') === (by === 'brain')), TIDY_MAX_REMOVALS)) {
        if (tidyState().settings.mode !== 'auto') break   // « ask » was chosen while this run was merging: stop
        const done = await applyGroups(state, chunk.map(autoRequest), by, now)
        if (done.error !== undefined) { auto.failed += chunk.length; continue }
        for (const r of done.results) {
          if (r.ok === true) { auto.groups += 1; auto.removed += r.removed || 0; if (by === 'brain') auto.brain += 1; if (r.run) auto.runs.push(r.run) } else auto.failed += 1
        }
      }
    }
    const after = tidyState()
    after.last = { at: new Date(now).toISOString(), trigger, total: items.length - auto.removed, found: local.length + suggestions.length, autoGroups: auto.groups, autoRemoved: auto.removed, autoBrain: auto.brain, brainAsked: brain.asked, brainError: brain.error, ok: true }
    writeTidy(after)
    return { ...tidyView(), auto, brain, counts: { before: items.length, after: items.length - auto.removed } }
  } finally {
    tidyFlags.running = false
  }
}
const tidyScan = (state) => tidyRun(state, 'manual')

const tidySettings = (body) => {
  const t = tidyState()
  const patched = patchTidySettings(t.settings, body)
  if (patched.ok !== true) return patched
  t.settings = patched.settings
  writeTidy(t)
  return { ok: true, settings: t.settings, view: tidyView() }
}

/** One look at whether a scheduled run is due; a run that fails waits an hour. Never throws, never runs offline. */
const tidyTick = async (now = Date.now()) => {
  try {
    // The tidy-up of the account memory may ask the Study model: on the team's route, the person's memories would leave under the team's bill.
    if (spaceOf(readStateForSpace()) === 'team') return { ran: false, why: 'espace_equipe' }
    const state = readState()
    if (isConnected(state) !== true || readMemorySettings().memories !== true) return { ran: false, why: 'hors_connexion' }
    const t = tidyState()
    const total = memoryCache.account.length > 0 ? memoryCache.account.length : null
    const due = tidyDue({ schedule: t.settings.schedule, last: t.last, now, total, bootDone: tidyFlags.bootDone, retryAt: tidyFlags.retryAt })
    if (t.settings.schedule === 'start') tidyFlags.bootDone = true
    if (!due) return { ran: false, why: 'pas_echu' }
    const res = await tidyRun(state, 'schedule', now)
    if (res.ok !== true) { tidyFlags.retryAt = now + 3600000; return { ran: false, why: res.error } }
    return { ran: true, auto: res.auto }
  } catch (e) {
    tidyFlags.retryAt = now + 3600000
    return { ran: false, why: 'erreur' }
  }
}

const mountProfileRefresh = (ctx) => {
  ctx.effect(() => {
    const first = setTimeout(() => { void profileRefreshTick() }, PROFILE_REFRESH_TUNING.firstMs)
    const timer = setInterval(() => { void profileRefreshTick() }, PROFILE_REFRESH_TUNING.tickMs)
    if (typeof first.unref === 'function') first.unref()
    if (typeof timer.unref === 'function') timer.unref()
    return () => { clearTimeout(first); clearInterval(timer) }
  }, 'kybernos-cloud: periodic profile read')
}
const mountTidySchedule = (ctx) => {
  ctx.effect(() => {
    const first = setTimeout(() => { void tidyTick() }, TIDY_TUNING.firstMs)
    const timer = setInterval(() => { void tidyTick() }, TIDY_TUNING.tickMs)
    if (typeof first.unref === 'function') first.unref()
    if (typeof timer.unref === 'function') timer.unref()
    return () => { clearTimeout(first); clearInterval(timer) }
  }, 'kybernos-cloud: nettoyage planifie')
}

const tidyDismiss = (body) => {
  const ids = body !== null && typeof body === 'object' && Array.isArray(body.groups) ? body.groups.map(String) : []
  if (ids.length === 0) return { ok: false, error: 'groupes_manquants' }
  const t = tidyState()
  if (body.restore === true) t.dismissed = t.dismissed.filter((d) => ids.indexOf(d) < 0)   // Undo of « Keep both »
  else for (const id of ids) if (t.dismissed.indexOf(id) < 0) t.dismissed.push(id)
  writeTidy(t)
  return tidyView()
}

/**
 * Applies the groups the user accepted. `body = { confirm: true, groups: [{ id, keep?, edit? }] }`. Every group is checked
 * against what the account holds NOW (a memory that changed or vanished since the scan is skipped, never guessed).
 */
const tidyApply = async (state, body) => {
  if (body === null || typeof body !== 'object' || body.confirm !== true) return { ok: false, error: 'confirmation_requise' }
  const asked = Array.isArray(body.groups) ? body.groups : []
  if (asked.length === 0) return { ok: false, error: 'groupes_manquants' }
  const done = await applyGroups(state, asked, 'you')
  if (done.error !== undefined) return { ok: false, error: done.error, ...(done.max === undefined ? {} : { max: done.max, wanted: done.wanted }) }
  return { ok: done.results.every((r) => r.ok === true), results: done.results, view: tidyView() }
}

/** The work of an apply, for the user's click (`by: 'you'`) and for a run that merges by itself (`by: 'auto'`). */
const applyGroups = async (state, asked, by, now = Date.now()) => {
  const t = tidyState()
  if (t.scan === null) return { error: 'aucun_scan', results: [] }
  await refreshMemoryCache(state, true)
  if (memoryCache.error !== null && memoryCache.account.length === 0) return { error: memoryCache.error, results: [] }
  const live = new Map(memoryCache.account.map((m) => [String(m.id), m]))
  // plan first (nothing is written until every group is judged): a request that would remove too much is refused whole
  const plan = []
  const results = []
  let removals = 0
  for (const want of asked) {
    const id = want !== null && typeof want === 'object' ? String(want.id) : ''
    const group = t.scan.groups.find((g) => g.id === id)
    if (group === undefined) { results.push({ id, ok: false, error: 'groupe_inconnu' }); continue }
    const members = group.items.map((i) => live.get(String(i.id)))
    if (members.some((m, k) => m === undefined || m.content !== group.items[k].content)) { results.push({ id, ok: false, error: 'a_change' }); continue }
    const pinned = members.filter((m) => m.pinned === true)
    let keepId = want.keep === undefined || want.keep === null ? String(group.keeperId) : String(want.keep)
    if (members.every((m) => String(m.id) !== keepId)) { results.push({ id, ok: false, error: 'garde_invalide' }); continue }
    if (pinned.length > 0 && pinned.some((m) => String(m.id) !== keepId)) { results.push({ id, ok: false, error: 'epingle_protege' }); continue }
    let edit = null
    if (typeof want.edit === 'string' && want.edit.trim() !== '') {
      edit = want.edit.trim()
      if (edit.length > MEMORY_MAX_CONTENT) { results.push({ id, ok: false, error: 'contenu_trop_long' }); continue }
    }
    const keeper = live.get(keepId)
    const removed = members.filter((m) => String(m.id) !== keepId)
    removals += removed.length
    plan.push({ group, keeper, removed, edit: edit !== null && edit !== keeper.content ? edit : null })
  }
  if (removals > TIDY_MAX_REMOVALS) return { error: 'trop_de_suppressions', max: TIDY_MAX_REMOVALS, wanted: removals, results: [] }
  const log = []
  for (const step of plan) {
    const runId = 't' + Date.now().toString(36) + step.group.id
    const archive = tidyArchive()
    // 1. the archive FIRST: if anything below fails half way, what was removed can always be put back
    archive.runs[runId] = { at: new Date().toISOString(), removed: step.removed.map(archiveRow), edited: step.edit === null ? [] : [{ id: step.keeper.id, before: step.keeper.content }] }
    writeTidyArchive(archive)
    let edited = false
    if (step.edit !== null) {
      const patched = await patchMemory(state, { id: step.keeper.id, content: step.edit })
      if (patched.ok !== true) { delete archive.runs[runId]; writeTidyArchive(archive); results.push({ id: step.group.id, ok: false, error: patched.error }); continue }
      edited = true
    }
    const gone = []
    let failure = null
    for (const m of step.removed) {
      const del = await deleteMemory(state, { id: m.id })
      if (del.ok !== true) { failure = del.error; break }
      gone.push(m.id)
    }
    // the archive keeps ONLY what was really deleted (and the old text only if it was really edited)
    const kept = tidyArchive()
    kept.runs[runId].removed = kept.runs[runId].removed.filter((r) => gone.indexOf(r.id) >= 0)
    if (!edited) kept.runs[runId].edited = []
    if (kept.runs[runId].removed.length === 0 && kept.runs[runId].edited.length === 0) delete kept.runs[runId]
    writeTidyArchive(kept)
    if (gone.length > 0 || edited) log.push({ id: runId, at: new Date(now).toISOString(), by, groupId: step.group.id, kept: step.keeper.id, removed: gone.length, edited, partial: failure !== null, undone: false, label: labelOf(step.keeper.content) })
    results.push({ id: step.group.id, ok: failure === null, removed: gone.length, edited, run: gone.length > 0 || edited ? runId : null, error: failure === null ? undefined : failure })
  }
  const after = tidyState()
  const done = new Set(results.filter((r) => r.ok === true).map((r) => r.id))
  if (after.scan !== null) after.scan.groups = after.scan.groups.filter((g) => !done.has(g.id))
  after.log = [...log.reverse(), ...after.log]
  writeTidy(after)
  return { results }
}

/** Puts a run back: the removed memories come back as NEW memories (new ids), the edited keeper gets its old text. */
const tidyUndo = async (state, body) => {
  const runId = body !== null && typeof body === 'object' ? String(body.run || '') : ''
  if (runId === '') return { ok: false, error: 'run_manquant' }
  const t = tidyState()
  const entry = t.log.find((l) => l.id === runId)
  if (entry === undefined) return { ok: false, error: 'run_inconnu' }
  if (entry.undone === true) return { ok: false, error: 'deja_annule' }
  const archive = tidyArchive()
  const run = archive.runs[runId]
  if (run === undefined) return { ok: false, error: 'archive_perimee' }
  let restored = 0
  const failed = []
  for (const r of run.removed) {
    const made = await createMemory(state, { scope: r.scope === 'kyber' ? 'kyber' : 'account', kind: r.kind, content: r.content, source: r.source, pinned: r.pinned === true, retentionDays: r.retentionDays, kyberId: r.kyberId === null ? undefined : r.kyberId }, 'taught', { gated: true })
    if (made.ok === true) restored += 1
    else failed.push(r)
  }
  let reverted = 0
  for (const e of run.edited) {
    const back = await patchMemory(state, { id: e.id, content: e.before })
    if (back.ok === true) reverted += 1
  }
  // what could not be put back stays in the archive, and the run stays undoable
  if (failed.length === 0) {
    delete archive.runs[runId]
    entry.undone = true
  } else {
    run.removed = failed
    run.edited = []
  }
  writeTidyArchive(archive)
  writeTidy(t)
  return { ok: failed.length === 0, restored, reverted, failed: failed.length, view: tidyView() }
}

// ── Team lessons ─────────────────────────────────────────────────────────────────────────────────────
// What the owners and admins of a TEAM workspace approved, read by every agent of it (team-lessons.mjs holds the rules; the server
// is /v1/workspaces/{id}/lessons). Three jobs here: keep the approved list in a small cache (the prompt only ever reads the cache),
// answer the page (list, propose, approve, reject, retire, withdraw) and add one block to the system prompt.
// The workspace is the ACTIVE one of the plugin (the sidebar's switcher); membership and roles are the server's business.

const teamCache = { at: 0, workspaceId: null, lessons: [], role: null, counts: { approved: 0, pending: 0 }, error: null }
const teamPickStore = new Map()   // sessionId -> { key, ids, turn } : the relevance pick of the team block, apart from the memories'
const TEAM_RELEVANCE = { ...RELEVANCE_TUNING, maxPicked: 3, maxCandidates: 8, share: 0.5 }

let teamGeneration = 0
const emptyTeamCache = () => {
  teamGeneration++
  teamCache.at = 0
  teamCache.workspaceId = null
  teamCache.lessons = []
  teamCache.role = null
  teamCache.counts = { approved: 0, pending: 0 }
  teamCache.error = null
  teamPickStore.clear()
}

const teamNow = (state) => teamWorkspace(state, state === null || state === undefined ? null : espaceActif(state))
const teamBase = (workspaceId) => '/v1/workspaces/' + encodeURIComponent(workspaceId) + '/lessons'

/** Re-reads the approved lessons of the active team workspace when the cache is older than its TTL (or `force`). Never throws. */
const refreshTeamCache = async (state, force) => {
  const ws = teamNow(state)
  if (ws.available !== true) { emptyTeamCache(); return ws }
  if (teamCache.workspaceId !== ws.workspaceId) emptyTeamCache()
  if (force !== true && teamCache.workspaceId === ws.workspaceId && Date.now() - teamCache.at < TEAM_TUNING.ttlMs) return ws
  // Only the latest started read may publish a result, including a failure or removal.
  const generation = ++teamGeneration
  const res = await apiCall(teamBase(ws.workspaceId) + '?view=approved&limit=' + String(TEAM_TUNING.fetchMax), { token: state.token })
  if (generation !== teamGeneration) return ws
  const failure = teamFailure(res.status, res.body)
  teamCache.workspaceId = ws.workspaceId
  if (failure !== null || res.body === null || !Array.isArray(res.body.lessons)) {
    teamCache.error = failure !== null ? failure : 'reponse_invalide'
    // a short retry delay, not the whole TTL; what was read before stays until the workspace is no longer ours
    teamCache.at = Date.now() - TEAM_TUNING.ttlMs + 60000
    if (teamCache.error === 'espace_introuvable') { teamCache.lessons = []; teamCache.role = null; teamCache.counts = { approved: 0, pending: 0 }; teamPickStore.clear() }
    return ws
  }
  // A row that is not an object (the server's list is typed, a proxy's or a broken deploy's is not) is not a lesson: it is dropped, and a list
  // with nothing usable in it is an invalid answer. This runs from fire-and-forget refreshes (`void refresh…`): a throw here ends DSH.
  const rows = res.body.lessons.filter((r) => r !== null && typeof r === 'object' && Array.isArray(r) !== true)
  if (res.body.lessons.length > 0 && rows.length === 0) {
    teamCache.error = 'reponse_invalide'
    teamCache.at = Date.now() - TEAM_TUNING.ttlMs + 60000
    return ws
  }
  teamCache.at = Date.now()
  teamCache.error = null
  teamCache.lessons = rows.map(asTeamLesson)
  teamCache.role = typeof res.body.role === 'string' ? res.body.role : null
  teamCache.counts = res.body.counts !== null && typeof res.body.counts === 'object' ? { approved: Number(res.body.counts.approved) || 0, pending: Number(res.body.counts.pending) || 0 } : { approved: teamCache.lessons.length, pending: 0 }
  return ws
}

/** The personal-lessons plugin's own switches (`kybernos-memory.json`): turning its context off also silences the team block. */
const lessonsSwitches = () => {
  const own = process.env.KYBERNOS_MEMORY_SETTINGS
  const file = typeof own === 'string' && own.trim() !== '' ? own.trim() : join(dshHome(), 'kybernos-memory.json')
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    return { lessons: raw.lessons !== false, context: raw.context !== false }
  } catch (e) { return { lessons: true, context: true } }
}

/** The registry keeps every team a chat ever ran: the prompt reads the most recent ones only (as kybernos-memory does). */
const ACTIVE_KYBERS_MAX = 4

/**
 * The kybers a chat runs, in the order they were activated (`<kybers>/.active/<session>`, which holds `{ kybers: [{ id, … }] }` and/or the
 * older `{ kyber }`; the file goes by `session-<uuid>`, the id as given or the bare uuid); [] when unknown.
 */
const activeKybersOf = (sessionId) => {
  if (typeof sessionId !== 'string') return []
  const bare = sessionId.replace(/^session-/, '')
  for (const name of new Set([sessionId, 'session-' + bare, bare])) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{5,79}$/.test(name)) continue
    try {
      const row = JSON.parse(readFileSync(join(kybersDir(), '.active', name), 'utf8'))
      const ids = (Array.isArray(row.kybers) ? row.kybers.map((entry) => (entry !== null && typeof entry === 'object' ? entry.id : null)) : []).concat(row.kyber)
      const found = [...new Set(ids.filter((id) => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id) && id.indexOf('..') < 0))]
      if (found.length > 0) return found.slice(-ACTIVE_KYBERS_MAX)
    } catch (e) { /* the next name */ }
  }
  return []
}

/** What a session receives: from the cache only (synchronous), and nothing unless every switch says so. */
const teamSelection = (state, sessionId) => {
  const none = { plan: { chosen: [], omitted: 0, used: 0 }, ws: teamNow(state), kybers: [], picked: [] }
  if (state === null || state === undefined) return none
  const ws = none.ws
  const cfg = readMemorySettings()
  const sw = lessonsSwitches()
  if (ws.available !== true || cfg.team_use !== true || sw.lessons !== true || sw.context !== true || teamCache.workspaceId !== ws.workspaceId) return none
  const kybers = activeKybersOf(sessionId)
  const pool = applicable(teamCache.lessons, kybers)
  let preferred = []
  if (cfg.relevant === true && typeof sessionId === 'string' && sessionId !== '') {
    const hits = pickRelevant(sessionId, pool.map((l) => ({ id: l.id, content: l.text + ' ' + l.tags.join(' '), createdAt: l.updatedAt })), teamPickStore, TEAM_RELEVANCE)
    preferred = hits.map((h) => pool.find((l) => l.id === h.id)).filter((l) => l !== undefined)
  }
  return { plan: teamPlan(teamCache.lessons, kybers, preferred), ws, kybers, picked: preferred.map((l) => l.id) }
}

/** The block of the system prompt. Synchronous and never throws: '' on any doubt. */
const renderTeamPrompt = (state, sessionId) => {
  try {
    const sel = teamSelection(state, sessionId)
    return renderTeamChunk(sel.plan, sel.ws.workspaceName === undefined ? '' : sel.ws.workspaceName)
  } catch (e) { return '' }
}

const isLessonId = (v) => (typeof v === 'number' && Number.isInteger(v) && v > 0) || (typeof v === 'string' && /^\d{1,18}$/.test(v))

const teamCall = async (state, method, suffix, body) => {
  const ws = teamNow(state)
  if (ws.available !== true) return { ok: false, error: ws.reason }
  const res = await apiCall(teamBase(ws.workspaceId) + suffix, { method, token: state.token, ...(body === undefined ? {} : { body }) })
  const failure = teamFailure(res.status, res.body)
  if (failure !== null) return { ok: false, error: failure }
  return { ok: true, body: res.body, ws }
}

const teamStatusRoute = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const ws = teamNow(state)
  if (ws.available === true) await refreshTeamCache(state, false)
  const cfg = readMemorySettings()
  let params = new URLSearchParams('')
  try { params = new URL(req.url, 'http://localhost').searchParams } catch (e) { /* no query */ }
  const sid = String(params.get('session') || '')
  const sel = sid === '' ? null : teamSelection(state, sid.replace(/^session-/, ''))
  const mine = ws.available === true && teamCache.workspaceId === ws.workspaceId
  return {
    ok: true, connected: true,
    team: { available: ws.available, reason: ws.reason, plan: ws.plan === undefined ? null : ws.plan, workspaceId: ws.workspaceId === undefined ? null : ws.workspaceId, workspaceName: ws.workspaceName === undefined ? null : ws.workspaceName,
      role: mine ? teamCache.role : null, counts: mine ? teamCache.counts : { approved: 0, pending: 0 }, error: mine ? teamCache.error : null },
    settings: { use: cfg.team_use === true, share: cfg.team_share === true },
    sent: sel === null ? null : { count: sel.plan.chosen.length, omitted: sel.plan.omitted, picked: sel.picked.length, kybers: sel.kybers },
  }
}

const teamListRoute = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const ws = teamNow(state)
  if (ws.available !== true) return { ok: false, error: ws.reason }
  let params = new URLSearchParams('')
  try { params = new URL(req.url, 'http://localhost').searchParams } catch (e) { /* no query */ }
  const view = ['approved', 'proposed', 'mine', 'all'].indexOf(params.get('view')) >= 0 ? params.get('view') : 'approved'
  let query = 'view=' + view + '&limit=' + String(intParam(params.get('limit'), 100, 1, 200)) + '&offset=' + String(intParam(params.get('offset'), 0, 0, 100000))
  if (params.get('kyber') !== null) query += '&kyber=' + encodeURIComponent(String(params.get('kyber')).slice(0, 64))
  const made = await teamCall(state, 'GET', '?' + query)
  if (made.ok !== true) return made
  const b = made.body !== null && typeof made.body === 'object' ? made.body : {}
  if (!Array.isArray(b.lessons)) return { ok: false, error: 'reponse_invalide' }
  return { ok: true, connected: true, role: typeof b.role === 'string' ? b.role : null, view: b.view, total: b.total, limit: b.limit, offset: b.offset, counts: b.counts, lessons: b.lessons.map(asTeamLesson), workspaceName: ws.workspaceName }
}

/** After a write: the cache is stale, and the next reading must see it. */
const afterTeamWrite = (state) => { teamCache.at = 0; void refreshTeamCache(state, true).catch(() => {}) }

const teamAddRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  if (readMemorySettings().team_share !== true) return { ok: false, error: 'partage_desactive' }
  const b = body !== null && typeof body === 'object' ? body : {}
  if (typeof b.text !== 'string' || b.text.trim() === '') return { ok: false, error: 'texte_invalide' }
  const payload = { text: b.text, name: displayName(state) }
  if (typeof b.kyber === 'string' && b.kyber !== '') payload.kyber = b.kyber
  if (Array.isArray(b.tags)) payload.tags = b.tags
  if (typeof b.note === 'string' && b.note.trim() !== '') payload.note = b.note
  const made = await teamCall(state, 'POST', '', payload)
  if (made.ok !== true) return made
  afterTeamWrite(state)
  return { ok: true, lesson: asTeamLesson(made.body) }
}

const teamReviewRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const b = body !== null && typeof body === 'object' ? body : {}
  if (!isLessonId(b.id)) return { ok: false, error: 'lecon_introuvable' }
  if (b.decision !== 'approve' && b.decision !== 'reject') return { ok: false, error: 'requete_invalide' }
  const payload = { decision: b.decision, name: displayName(state) }
  if (typeof b.note === 'string' && b.note.trim() !== '') payload.note = b.note
  if (b.decision === 'approve' && typeof b.text === 'string' && b.text.trim() !== '') payload.text = b.text
  if (b.decision === 'approve' && typeof b.kyber === 'string') payload.kyber = b.kyber
  const made = await teamCall(state, 'POST', '/' + String(b.id) + '/review', payload)
  if (made.ok !== true) return made
  afterTeamWrite(state)
  return { ok: true, lesson: asTeamLesson(made.body) }
}

const teamRetireRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const b = body !== null && typeof body === 'object' ? body : {}
  if (!isLessonId(b.id)) return { ok: false, error: 'lecon_introuvable' }
  const made = await teamCall(state, 'POST', '/' + String(b.id) + '/retire', { name: displayName(state) })
  if (made.ok !== true) return made
  afterTeamWrite(state)
  return { ok: true, lesson: asTeamLesson(made.body) }
}

const teamDeleteRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const b = body !== null && typeof body === 'object' ? body : {}
  if (!isLessonId(b.id)) return { ok: false, error: 'lecon_introuvable' }
  const made = await teamCall(state, 'DELETE', '/' + String(b.id))
  if (made.ok !== true) return made
  afterTeamWrite(state)
  return { ok: true }
}

// ── Team skills ──────────────────────────────────────────────────────────────────────
// A Team's private catalogue of skills (docs/dev/team-skills-contract.md): any member proposes one, an owner or admin approves it, every
// member can install it. Reserved to the Team plan by the same rule as the lessons (`teamWorkspace`). This side only talks to the server
// with the account token; reading a local skill and writing an installed one is kybernos-skills' business (the page carries the files
// from one to the other), so no skill content is ever kept here.
const teamSkillsCall = async (state, method, suffix, body) => {
  const ws = teamNow(state)
  if (ws.available !== true) return { ok: false, error: ws.reason }
  const res = await apiCall(teamSkillsBase(ws.workspaceId) + suffix, { method, token: state.token, ...(body === undefined ? {} : { body }) })
  const failure = teamSkillsFailure(res.status, res.body)
  if (failure !== null) return { ok: false, ...failure }
  return { ok: true, body: res.body, ws }
}

const paramsOf = (req) => {
  try { return new URL(req.url, 'http://localhost').searchParams } catch (e) { return new URLSearchParams('') }
}

// The Kybernos skill catalogue (skill-catalogue.mjs): the list, a version's files, and the revocation sweep handed to kybernos-skills.
const skillCatalogue = createSkillCatalogue({
  apiCall, readState, isConnected,
  seam: () => globalThis[CATALOGUE_SEAM],
  log: (m) => { try { console.log('[kybernos-cloud] ' + m) } catch (e) { /* console gone */ } }
})
const mountCatalogueSweep = (ctx) => {
  ctx.effect(() => {
    const first = setTimeout(() => { void skillCatalogue.sweep() }, CATALOGUE_TUNING.firstMs)
    const timer = setInterval(() => { void skillCatalogue.sweep() }, CATALOGUE_TUNING.tickMs)
    if (typeof first.unref === 'function') first.unref()
    if (typeof timer.unref === 'function') timer.unref()
    return () => { clearTimeout(first); clearInterval(timer) }
  }, 'kybernos-cloud: skill catalogue revocations')
}

const teamSkillsListRoute = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const params = paramsOf(req)
  const view = ['approved', 'proposed', 'mine', 'all'].indexOf(params.get('view')) >= 0 ? params.get('view') : 'approved'
  const query = 'view=' + view + '&limit=' + String(intParam(params.get('limit'), 100, 1, 200)) + '&offset=' + String(intParam(params.get('offset'), 0, 0, 100000))
  const made = await teamSkillsCall(state, 'GET', '?' + query)
  if (made.ok !== true) return made
  const b = made.body !== null && typeof made.body === 'object' ? made.body : {}
  if (!Array.isArray(b.skills)) return { ok: false, error: 'invalid_response' }
  return { ok: true, connected: true, role: typeof b.role === 'string' ? b.role : null, view: b.view, total: b.total, limit: b.limit, offset: b.offset, counts: b.counts, skills: b.skills.map(asTeamSkill), workspaceName: made.ws.workspaceName }
}

const teamSkillsItemRoute = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const id = paramsOf(req).get('id')
  if (!isSkillId(id)) return { ok: false, error: 'skill_not_found' }
  const made = await teamSkillsCall(state, 'GET', '/' + String(id))
  if (made.ok !== true) return made
  if (made.body === null || typeof made.body !== 'object' || !Array.isArray(made.body.files)) return { ok: false, error: 'invalid_response' }
  return { ok: true, skill: asTeamSkill(made.body) }
}

const teamSkillsAddRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const b = body !== null && typeof body === 'object' ? body : {}
  if (typeof b.name !== 'string' || b.name === '' || typeof b.description !== 'string' || !Array.isArray(b.files) || b.files.length === 0) return { ok: false, error: 'bad_request' }
  // Before anything is sent: what a person cannot see in a skill (DL-09) is refused here, with the file, as the server would (nothing is removed: the version is the hash of the exact text).
  const hiddenAt = hiddenPlaceOf({ description: b.description, note: b.note, files: b.files })
  if (hiddenAt !== null) return { ok: false, error: 'invalid_skill', reason: 'hidden', file: hiddenAt }
  const payload = { name: b.name, description: b.description, files: b.files, display_name: displayName(state) }
  if (typeof b.note === 'string' && b.note.trim() !== '') payload.note = b.note
  const made = await teamSkillsCall(state, 'POST', '', payload)
  if (made.ok !== true) return made
  return { ok: true, skill: asTeamSkill(made.body) }
}

// ── Sharing with Kybernos (lot 8): send a skill, an automation or an agent team to the community catalogue ──
// The server checks the share first (fixed rules, then the owner's judge model) and keeps it for the platform owner's yes. These routes are
// the person's own (no team needed): a personal account shares too.
const sharingCall = async (state, method, path, body) => {
  const res = await apiCall(path, { method, token: state.token, ...(body === undefined ? {} : { body }) })
  const failure = sharingFailure(res.status, res.body)
  if (failure !== null) return { ok: false, ...failure }
  return { ok: true, body: res.body }
}

const sharingMineRoute = async () => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const made = await sharingCall(state, 'GET', '/v1/sharing/submissions')
  if (made.ok !== true) return made
  return { ok: true, ...asSharingPage(made.body) }
}

const sharingSendRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const b = shareBody(body)
  if (b.ok !== true) return b
  const hiddenAt = hiddenPlaceOf({ description: b.value.description, files: b.value.files })
  if (hiddenAt !== null) return { ok: false, error: 'invalid_share', reason: 'hidden', file: hiddenAt }
  const made = await sharingCall(state, 'POST', '/v1/sharing/submissions', b.value)
  if (made.ok !== true) return made
  return { ok: true, submission: asSubmission(made.body) }
}

const sharingWithdrawRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const id = body !== null && typeof body === 'object' ? body.id : undefined
  if (!isShareId(id)) return { ok: false, error: 'share_not_found' }
  const made = await sharingCall(state, 'DELETE', '/v1/sharing/submissions/' + id)
  if (made.ok !== true) return made
  return { ok: true, submission: asSubmission(made.body) }
}

const sharingCommunityRoute = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const kind = paramsOf(req).get('kind')
  const made = await sharingCall(state, 'GET', '/v1/sharing/community' + (SHARE_KINDS.indexOf(kind) >= 0 ? '?kind=' + kind : ''))
  if (made.ok !== true) return made
  const items = made.body !== null && typeof made.body === 'object' && Array.isArray(made.body.items) ? made.body.items : []
  return { ok: true, items: items.filter((r) => r !== null && typeof r === 'object').map(asCommunityItem) }
}

const sharingCommunityItemRoute = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const id = paramsOf(req).get('id')
  if (!isShareId(id)) return { ok: false, error: 'share_not_found' }
  const made = await sharingCall(state, 'GET', '/v1/sharing/community/' + id)
  if (made.ok !== true) return made
  return { ok: true, item: asCommunityItem(made.body !== null && typeof made.body === 'object' ? made.body : {}) }
}

/** Counts an install of a community item (once per person; the author's own does not count). The files themselves are written by the page's own installer. */
const sharingCommunityInstalledRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const id = body !== null && typeof body === 'object' ? body.id : undefined
  if (!isShareId(id)) return { ok: false, error: 'share_not_found' }
  const made = await sharingCall(state, 'POST', '/v1/sharing/community/' + id + '/install', {})
  if (made.ok !== true) return made
  return { ok: true, installs: made.body !== null && typeof made.body === 'object' && Number.isFinite(made.body.installs) ? made.body.installs : 0 }
}

const teamSkillsReviewRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const b = body !== null && typeof body === 'object' ? body : {}
  if (!isSkillId(b.id)) return { ok: false, error: 'skill_not_found' }
  if (b.decision !== 'approve' && b.decision !== 'reject') return { ok: false, error: 'bad_request' }
  const payload = { decision: b.decision, display_name: displayName(state) }
  if (typeof b.note === 'string' && b.note.trim() !== '') payload.note = b.note
  const made = await teamSkillsCall(state, 'POST', '/' + String(b.id) + '/review', payload)
  if (made.ok !== true) return made
  return { ok: true, skill: asTeamSkill(made.body) }
}

const teamSkillsRetireRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const b = body !== null && typeof body === 'object' ? body : {}
  if (!isSkillId(b.id)) return { ok: false, error: 'skill_not_found' }
  const made = await teamSkillsCall(state, 'POST', '/' + String(b.id) + '/retire', { display_name: displayName(state) })
  if (made.ok !== true) return made
  return { ok: true, skill: asTeamSkill(made.body) }
}

const teamSkillsDeleteRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const b = body !== null && typeof body === 'object' ? body : {}
  if (!isSkillId(b.id)) return { ok: false, error: 'skill_not_found' }
  const made = await teamSkillsCall(state, 'DELETE', '/' + String(b.id))
  if (made.ok !== true) return made
  return { ok: true }
}

// ── Team automations ─────────────────────────────────────────────────────────────────────
// A Team's private catalogue of automations (docs/dev/team-automations-contract.md): any member proposes one of theirs, an owner or admin approves it, every member can install it
// as a paused copy. Same rule as the skills (`teamWorkspace`) and the same shape: this side only talks to the server with the account token. Reading a local automation into a
// proposal and installing one is kybernos-plugin's business (the page carries the definitions between the two), so nothing of an automation is kept here, journal included.
const TEAM_AUTOMATIONS_JOURNAL_MAX = 512 * 1024

/** One line per call that reached the server: who, when, what, how the server answered. Beside the state file; never a word of an automation, never a reason to fail the call. */
const noteTeamAutomationsAccess = (state, ws, fields) => {
  try {
    const entry = accessEntry({ at: new Date().toISOString(), user: state.user !== null && typeof state.user === 'object' ? state.user.id : undefined, workspace: ws.workspaceId, ...fields })
    if (entry === null) return
    const file = join(dirname(stateFile()), 'team-automations-access.jsonl')
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    // Two generations at most: a trace of recent use, not an archive.
    try { if (statSync(file).size > TEAM_AUTOMATIONS_JOURNAL_MAX) renameSync(file, file + '.1') } catch (e) { /* no journal yet */ }
    appendFileSync(file, JSON.stringify(entry) + '\n', { mode: 0o600 })
    try { chmodSync(file, 0o600) } catch (e) { /* exotic FS (Windows) */ }
  } catch (e) { /* a journal that cannot be written never fails the call */ }
}

const teamAutomationsCall = async (state, action, method, suffix, body, detail = {}) => {
  const ws = teamNow(state)
  if (ws.available !== true) return { ok: false, error: ws.reason }
  const res = await apiCall(teamAutomationsBase(ws.workspaceId) + suffix, { method, token: state.token, ...(body === undefined ? {} : { body }) })
  const failure = teamAutomationsFailure(res.status, res.body)
  const answered = res.body !== null && typeof res.body === 'object' ? res.body : {}
  // A proposal has no id until the server numbers it (or names the one it already has).
  noteTeamAutomationsAccess(state, ws, { action, id: detail.id !== undefined ? detail.id : (action === 'add' ? answered.id : undefined), view: detail.view, decision: detail.decision, result: failure === null ? 'ok' : failure.error })
  if (failure !== null) return { ok: false, ...failure }
  return { ok: true, body: res.body, ws }
}

/** The note of a proposal or a review: sent when it says something. */
const teamAutomationsNote = (b) => (typeof b.note === 'string' && b.note.trim() !== '' ? b.note : undefined)

/** What a proposal (add) and its dry run (check) send: the definition looked at here first, so the page hears the word before the server's, then rebuilt from its six fields and the note. */
const teamAutomationsProposal = (body) => {
  const b = body !== null && typeof body === 'object' ? body : {}
  const shape = teamAutomationShape(b)
  if (shape !== null) return { refusal: shape }
  const payload = definitionOf(b)
  const note = teamAutomationsNote(b)
  if (note !== undefined && note.length > TEAM_AUTOMATION_LIMITS.noteMax) return { refusal: { error: 'too_large' } }
  if (note !== undefined) payload.note = note
  return { payload }
}

const teamAutomationsListRoute = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const params = paramsOf(req)
  const view = TEAM_AUTOMATION_VIEWS.indexOf(params.get('view')) >= 0 ? params.get('view') : 'approved'
  const query = 'view=' + view + '&limit=' + String(intParam(params.get('limit'), 100, 1, 200)) + '&offset=' + String(intParam(params.get('offset'), 0, 0, 100000))
  const made = await teamAutomationsCall(state, 'list', 'GET', '?' + query, undefined, { view })
  if (made.ok !== true) return made
  const page = asTeamAutomationsPage(made.body)
  if (page === null) return { ok: false, error: 'invalid_response' }
  return { ok: true, connected: true, ...page, workspaceName: made.ws.workspaceName }
}

const teamAutomationsItemRoute = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const id = paramsOf(req).get('id')
  if (!isAutomationId(id)) return { ok: false, error: 'not_found' }
  const made = await teamAutomationsCall(state, 'item', 'GET', '/' + String(id), undefined, { id })
  if (made.ok !== true) return made
  const automation = asTeamAutomation(made.body)
  if (typeof automation.prompt !== 'string') return { ok: false, error: 'invalid_response' }
  // What an admin approved is exactly what a member installs: the page gets the definition only if it hashes to the version the server states for it.
  if (versionOf(automation) !== automation.version) return { ok: false, error: 'version_mismatch' }
  return { ok: true, automation }
}

const teamAutomationsCheckRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const proposal = teamAutomationsProposal(body)
  if (proposal.refusal !== undefined) return { ok: false, ...proposal.refusal }
  const made = await teamAutomationsCall(state, 'check', 'POST', '/check', proposal.payload)
  if (made.ok !== true) return made
  const version = made.body !== null && typeof made.body === 'object' ? made.body.version : undefined
  if (typeof version !== 'string' || !/^[0-9a-f]{64}$/.test(version)) return { ok: false, error: 'invalid_response' }
  return { ok: true, version }
}

const teamAutomationsAddRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const proposal = teamAutomationsProposal(body)
  if (proposal.refusal !== undefined) return { ok: false, ...proposal.refusal }
  const made = await teamAutomationsCall(state, 'add', 'POST', '', proposal.payload)
  if (made.ok !== true) return made
  return { ok: true, automation: asTeamAutomation(made.body) }
}

const teamAutomationsReviewRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const b = body !== null && typeof body === 'object' ? body : {}
  if (!isAutomationId(b.id)) return { ok: false, error: 'not_found' }
  if (b.decision !== 'approve' && b.decision !== 'reject') return { ok: false, error: 'bad_request' }
  const payload = { decision: b.decision }
  const note = teamAutomationsNote(b)
  if (note !== undefined && note.length > TEAM_AUTOMATION_LIMITS.noteMax) return { ok: false, error: 'too_large' }
  if (note !== undefined) payload.note = note
  const made = await teamAutomationsCall(state, 'review', 'POST', '/' + String(b.id) + '/review', payload, { id: b.id, decision: b.decision })
  if (made.ok !== true) return made
  return { ok: true, automation: asTeamAutomation(made.body) }
}

const teamAutomationsRetireRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const b = body !== null && typeof body === 'object' ? body : {}
  if (!isAutomationId(b.id)) return { ok: false, error: 'not_found' }
  const made = await teamAutomationsCall(state, 'retire', 'POST', '/' + String(b.id) + '/retire', {}, { id: b.id })
  if (made.ok !== true) return made
  return { ok: true, automation: asTeamAutomation(made.body) }
}

const teamAutomationsDeleteRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const b = body !== null && typeof body === 'object' ? body : {}
  if (!isAutomationId(b.id)) return { ok: false, error: 'not_found' }
  const made = await teamAutomationsCall(state, 'delete', 'DELETE', '/' + String(b.id), undefined, { id: b.id })
  if (made.ok !== true) return made
  return { ok: true }
}

/**
 * Paginated, filtered list of the ACCOUNT's memories. Everything is computed here, on the
 * cache: the server does not paginate yet (`GET /v1/memories` returns everything), so
 * the page must not receive 631 rows to display 25. `sent` comes from
 * `planInjection` — the same selection as the prompt. The search is textual
 * (`mode: exact`): relevance will need an index on the server side.
 */
/** The account's memories as the page shows them (newest first, with what is sent to the model), and the injection plan they were measured against. */
const accountRows = (state) => {
  const plan = planInjection(state)
  const sentIds = new Set(plan.account.chosen.map((m) => String(m.id)))
  const ledger = readSide('memory-origins', {})
  const lookups = readLookups()
  const now = Date.now()
  const rows = memoryCache.account.slice().sort(newestFirst).map((m) => {
    const o = originOf(m, ledger)
    const seen = lookups[String(m.id)]
    const when = parseWhen(m.createdAt)
    return {
      id: m.id, kind: m.kind, content: m.content, source: m.source, origin: o.origin, originKnown: o.originKnown,
      pinned: m.pinned === true, sent: sentIds.has(String(m.id)), createdAt: m.createdAt, expiresAt: m.expiresAt, retentionDays: m.retentionDays,
      lookups: seen === undefined ? 0 : seen.n, lastLookup: seen === undefined ? null : seen.at,
      ageMinutes: Number.isFinite(when) ? Math.max(0, Math.round((now - when) / 60000)) : null,
    }
  })
  return { plan, rows }
}

/**
 * What this chat has just noted, for the line under its last answer: `?sessionId=…` → `{ ok, notes: [{ id, at, item }] }`, `item` in the shape of the Memory page's rows (so « Open »
 * lands on the note without another read). Only the notes of the last half hour that the account still holds are listed, oldest first: one the person took out since
 * (Undo, or the page) is not there. A pointer to a note the cache does not know yet is checked with one fresh read of the account.
 */
const memoryNotedRoute = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  let sid = ''
  try { sid = String(new URL(req.url, 'http://localhost').searchParams.get('sessionId') || '') } catch (e) { sid = '' }
  const log = sid === '' ? [] : readSide('memory-noted', {})[sid]
  const recent = (Array.isArray(log) ? log : []).filter((n) => n !== null && typeof n === 'object' && n.id !== undefined && Date.now() - Number(n.at) < NOTED_WINDOW_MS)
  if (recent.length === 0) return { ok: true, notes: [] }
  await refreshMemoryCache(state, false)
  let rows = accountRows(state).rows
  if (recent.some((n) => !rows.some((r) => String(r.id) === String(n.id)))) { await refreshMemoryCache(state, true); rows = accountRows(state).rows }
  const notes = []
  for (const n of recent) {
    const item = rows.find((r) => String(r.id) === String(n.id))
    if (item !== undefined) notes.push({ id: item.id, at: n.at, item })
  }
  return { ok: true, notes }
}

const memoryListRoute = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  let params = new URLSearchParams('')
  try { params = new URL(req.url, 'http://localhost').searchParams } catch (e) { /* request without a query */ }
  // `fresh=1` is the page's own « look again » (it opens, or the person refreshes): a memory written on the web or by another
  // device is there at once. Without it the 60 s cache serves paging and filters, which must not call the server each time.
  await refreshMemoryCache(state, params.get('fresh') === '1')
  if (memoryCache.error !== null && memoryCache.account.length === 0) return { ok: false, connected: true, error: memoryCache.error }
  const limit = intParam(params.get('limit'), 25, 1, 200)
  const offset = intParam(params.get('offset'), 0, 0, 1000000)
  const show = ['pinned', 'sent'].indexOf(params.get('show')) >= 0 ? params.get('show') : 'all'
  const src = ['capture', 'agent', 'you', 'sync'].indexOf(params.get('src')) >= 0 ? params.get('src') : 'any'
  const added = ADDED_WINDOW_MIN[params.get('added')] !== undefined ? params.get('added') : 'any'
  const qRaw = String(params.get('q') || '').trim()
  const q = qRaw.toLowerCase()
  const wantMeaning = params.get('mode') === 'meaning' && q !== ''

  const { plan, rows } = accountRows(state)
  const youOrigin = (r) => r.origin === 'taught'
  const counts = {
    all: rows.length, pinned: rows.filter((r) => r.pinned).length, sent: rows.filter((r) => r.sent).length,
    capture: rows.filter((r) => r.origin === 'capture').length, agent: rows.filter((r) => r.origin === 'agent').length,
    you: rows.filter(youOrigin).length, sync: rows.filter((r) => r.origin === 'sync').length,
  }
  let list = rows
  if (show === 'pinned') list = list.filter((r) => r.pinned)
  if (show === 'sent') list = list.filter((r) => r.sent)
  if (src !== 'any') list = list.filter((r) => (src === 'you' ? youOrigin(r) : r.origin === src))
  if (added !== 'any') list = list.filter((r) => r.ageMinutes !== null && r.ageMinutes <= ADDED_WINDOW_MIN[added])
  // The words search ranks by relevance, locally (relevance.mjs): no model, no network, any plan. The order is
  // best first, and each item says how many of the query's words it matched.
  const byRelevance = (items) => rankByRelevance(items, qRaw).map((r) => ({ ...r.doc, matched: r.matched, of: r.of }))
  let search = { mode: 'relevance', relevance: true }
  if (wantMeaning) {
    // Search by meaning: the server ranks, we only decorate and filter. Any failure falls back to the words
    // search below, with the reason, so the page always shows something and says why it is not by meaning.
    const found = await findByMeaning(state, String(params.get('q')).trim(), 50)
    if (found.ok === true) {
      const byId = new Map(rows.map((r) => [String(r.id), r]))
      list = found.items.map((m) => {
        const known = byId.get(String(m.id))
        const base = known !== undefined ? known : { id: m.id, kind: m.kind, content: m.content, source: m.source, origin: 'sync', originKnown: false, pinned: m.pinned, sent: false, createdAt: m.createdAt, expiresAt: m.expiresAt, retentionDays: m.retentionDays, ageMinutes: null }
        return { ...base, closeness: typeof m.distance === 'number' ? Math.max(0, Math.min(100, Math.round((1 - m.distance) * 100))) : null }
      })
      if (show === 'pinned') list = list.filter((r) => r.pinned)
      if (show === 'sent') list = list.filter((r) => r.sent)
      if (src !== 'any') list = list.filter((r) => (src === 'you' ? youOrigin(r) : r.origin === src))
      if (added !== 'any') list = list.filter((r) => r.ageMinutes !== null && r.ageMinutes <= ADDED_WINDOW_MIN[added])
      search = { mode: 'meaning', relevance: true }
    } else {
      search = { mode: 'relevance', relevance: true, fallback: found.error, requiredTier: found.requiredTier === undefined ? null : found.requiredTier }
      list = byRelevance(list)
    }
  } else if (q !== '') {
    list = byRelevance(list)
  }
  // The chat this page is open next to (`?session=`): how many memories were picked for its latest message.
  const sid = String(params.get('session') || '')
  const pick = sid === '' ? undefined : (sessionPick.get(sid) || sessionPick.get(sid.replace(/^session-/, '')))
  const picked = pick === undefined ? null : { count: pick.ids.length, turn: pick.turn }
  return {
    ok: true, connected: true,
    total: list.length, limit, offset, items: list.slice(offset, offset + limit),
    counts, filters: { show, src, added, q },
    search, picked,
    budget: { cap: plan.budget, used: renderMemoryChunk(state).length, sent: plan.account.chosen.length, omitted: plan.account.omitted },
    settings: readMemorySettings(),
    cache: { at: memoryCache.at, error: memoryCache.error },
  }
}

/** Search by meaning: is it on, can this server do it, how much is indexed. Two light reads, no embedding call. */
const memoryIndexStatusRoute = async (req) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  let probe = false
  try { probe = new URL(req.url, 'http://localhost').searchParams.get('probe') === '1' } catch (e) { probe = false }
  // A probe embeds a 2-letter text: only when the switch is on, never on its own.
  return await meaningStatus(state, { probe: probe && readMemorySettings().meaning === true })
}

/** Indexes one batch (≤ 64) of the memories without a vector. The page calls it again until `remaining` is 0. */
const memoryIndexRunRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  const max = body !== null && typeof body === 'object' && body.max !== undefined ? Number(body.max) : INDEX_BATCH_MAX
  return await indexMemories(state, max)
}

const memoryTidyRoute = async () => tidyView()
const memoryTidyScanRoute = async () => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  return await tidyScan(state)
}
const memoryTidyApplyRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  return await tidyApply(state, body)
}
const memoryTidyDismissRoute = async (req, body) => tidyDismiss(body)
const memoryTidySettingsRoute = async (req, body) => tidySettings(body)
const memoryTidyUndoRoute = async (req, body) => {
  const state = readState()
  if (isConnected(state) !== true) return { ok: false, connected: false, error: 'non connecte' }
  return await tidyUndo(state, body)
}

// ── Tools exposed to the model ──────────────────────────────────────────────
// Built by hand: `defineTool` lives in `@deepseek-ai/dsh-tools`, which this
// plugin (without dependencies) cannot import, but `tools.register` requires
// only { name, parameters, output:{schema,render}, execute }.
// `kyber_id` is DELIBERATELY not exposed: a model must not be able to
// target another one's kyber (server spec §7, checker F4). The kyber scope is
// chosen by the caller on the DSH side, never by the model.

const TEXT_RESULT = (text) => [{
  type: 'text',
  text,
}]

const memoryWriteTool = () => ({
  name: 'memory_write',
  description: 'Saves a lasting memory in the Kybernos account (shared with the user\'s other agents). Use it only for an explicit teaching or a correction — never to guess. A fact the account already holds is not written twice: the answer says `same` and gives the id of the note it matches.',
  parameters: {
    type: 'object',
    additionalProperties: false,
    properties: {
      content: { type: 'string', description: 'The memory, in one sentence.' },
      kind: { type: 'string', enum: MEMORY_KINDS, description: 'fact | preference | event | policy' },
      source: { type: 'string', enum: MEMORY_SOURCES, description: 'Where the memory comes from. Default: conversation.' },
      pinned: { type: 'boolean', description: 'Pinned: never expires.' },
    },
    required: ['content', 'kind'],
  },
  output: {
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ok: { type: 'boolean' },
        id: { type: 'integer' },
        error: { type: 'string' },
        same: { type: 'boolean' },
      },
      required: ['ok'],
    },
    render: (args, value) => TEXT_RESULT(value.ok === true ? (value.same === true ? 'Already in the Kybernos account: nothing new was written.' : 'Memory saved in the Kybernos account (' + String(args.kind) + ').') : 'Memory not saved: ' + String(value.error)),
  },
  async execute(args, exec) {
    if (spaceOf(readStateForSpace()) === 'team') return { ok: false, error: TEAM_SPACE_REFUSAL }
    const state = readState()
    if (isConnected(state) !== true) return { ok: false, error: 'compte_kybernos_non_connecte' }
    if (readMemorySettings().memories !== true) return { ok: false, error: 'memoire_desactivee' }
    const made = await createMemory(state, {
      scope: 'account',
      kind: args.kind,
      content: args.content,
      source: typeof args.source === 'string' ? args.source : 'conversation',
      pinned: args.pinned === true,
    }, 'agent')
    if (made.ok !== true) return { ok: false, error: made.error }
    const id = made.memory === null ? 0 : Number(made.memory.id)
    // A note really written (not a repeat) is pointed at from this chat, for the line under the answer.
    if (made.same !== true) noteNoted(exec !== null && typeof exec === 'object' ? sessionIdOfAgent(exec.agent) : undefined, made.memory)
    return made.same === true ? { ok: true, same: true, id } : { ok: true, id }
  },
})

const memorySearchTool = () => ({
  name: 'memory_search',
  description: 'Searches the memories of the Kybernos account (facts, preferences, events, policies).',
  parameters: {
    type: 'object',
    additionalProperties: false,
    properties: {
      q: { type: 'string', description: 'Words to search for.' },
    },
    required: ['q'],
  },
  output: {
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ok: { type: 'boolean' },
        count: { type: 'integer' },
        found: { type: 'string' },
        error: { type: 'string' },
      },
      required: ['ok'],
    },
    render: (args, value) => TEXT_RESULT(value.ok === true ? (value.count === 0 ? 'No memory for “' + String(args.q) + '”.' : String(value.found)) : 'Search failed: ' + String(value.error)),
  },
  async execute(args) {
    if (spaceOf(readStateForSpace()) === 'team') return { ok: false, error: TEAM_SPACE_REFUSAL }
    const state = readState()
    if (isConnected(state) !== true) return { ok: false, error: 'compte_kybernos_non_connecte' }
    if (readMemorySettings().memories !== true) return { ok: false, error: 'memoire_desactivee' }
    const found = await searchMemories(state, args.q)
    if (found.ok !== true) return { ok: false, error: found.error }
    noteLookups(sortMemories(found.items).slice(0, 10).map((m) => m.id))
    const lines = sortMemories(found.items).slice(0, 10).map((m) => '#' + String(m.id) + ' (' + String(m.kind) + (m.scope === 'kyber' ? ', kyber' : '') + ') ' + String(m.content))
    return { ok: true, count: found.items.length, found: lines.join('\n') }
  },
})

// ── End-of-turn capture ─────────────────────────────────────────────────────
// DSH equivalent of the platform's « option C »: after a successful turn, a
// background completion (maxTokens 300) extracts what deserves to be
// retained and writes it to the account. Never blocks, never throws, and does
// nothing offline.

// Markers of the block THIS plugin injects into the prompt. The capture re-reads the
// messages of the current turn: when the turn received the injection, the extraction
// therefore re-read the memory block and REWROTE the same memory — a feedback
// loop observed live on 22/09/2026 (memory #53, exact duplicate of
// #51, which appeared at the end of the turn of a sub-agent that carried the injection). The block
// is removed BEFORE the text is submitted.
const MEMORY_BLOCK_HEAD = '[KYBERNOS MEMORY]'
const MEMORY_BLOCK_TAIL = 'memory_search to look one up.'

const stripMemoryBlock = (value) => {
  let text = String(value)
  for (;;) {
    const start = text.indexOf(MEMORY_BLOCK_HEAD)
    if (start < 0) break
    const end = text.indexOf(MEMORY_BLOCK_TAIL, start)
    text = text.slice(0, start) + (end < 0 ? '' : text.slice(end + MEMORY_BLOCK_TAIL.length))
  }
  return text.trim()
}

// Comparable form of a memory, for idempotence.
const normalizeMemory = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const lastTurnText = (messages) => {
  const text = (m) => {
    if (m === null || typeof m !== 'object' || Array.isArray(m.content) === false) return ''
    return m.content.filter((block) => block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string').map((block) => block.text).join('\n')
  }
  // DSH writes messages of its own with the user role (the runtime-context snapshot, the time sample, the skill catalogue, a model-switch note). They carry
  // `source.kind`, `user` for what the person typed: only those are the person's words (measured in a session log of DSH 0.2.1-alpha.4).
  const theirs = (m) => !(m.source !== null && typeof m.source === 'object' && typeof m.source.kind === 'string' && m.source.kind !== 'user')
  const user = messages.filter((m) => m.role === 'user' && theirs(m)).slice(-1)[0]
  const assistant = messages.filter((m) => m.role === 'assistant').slice(-1)[0]
  const left = stripMemoryBlock(user === undefined ? '' : text(user))
  const right = stripMemoryBlock(assistant === undefined ? '' : text(assistant))
  // Roles are NAMED: without a label, the extraction model cannot
  // tell what the user taught from what the agent asserted —
  // and the instruction « extract only what the user taught » becomes
  // inapplicable (observed risk: the agent quotes itself).
  // The agent's words come with the turn only as the context of a SHORT reply (« yes, Paris » answers the agent's question). After a question, or a message long enough to
  // stand alone, they are an answer or a recap (often of the person's own memory read back): measured live, « what do you know about me? » made the capture write three
  // memories it had just read, so they are not submitted.
  const withAgent = left === '' || (left.length <= CAPTURE_REPLY_MAX && /\?\s*$/u.test(left) === false)
  const both = (left === '' ? '' : 'USER:\n' + left + '\n\n') + (right === '' || withAgent === false ? '' : 'AGENT:\n' + right)
  return both.trim() === '' ? null : both.trim().slice(0, 6000)
}

/**
 * Is this fact, in other words, already in the account? The exact-text check does not see it, and an automation's turns wrote ten reworded copies of the same facts each
 * (measured on dev: 31 memories of one subject in an evening; every pair at 0.55 to 1.0 word overlap was the same fact). A little looser than the tidy-up's own merge rule
 * (0.8), which asks a person before it acts: here the cost of a wrong guess is one fact not written twice. A negation, or a number the other lacks, makes it a different fact.
 */
const CAPTURE_SAME = { jaccard: 0.6, containment: 0.9, containmentJaccard: 0.5, containmentMinWords: 5, minWords: 3 }
const numberSet = (text) => new Set(numbersOf(text).split(',').filter((n) => n !== ''))
const subsetOf = (a, b) => { for (const x of a) if (b.has(x) === false) return false; return true }
const nearKnown = (content, known) => {
  const mine = new Set(relevanceTokens(content))
  if (mine.size < CAPTURE_SAME.minWords) return false
  const myNumbers = numberSet(content)
  for (const other of known) {
    const theirs = new Set(relevanceTokens(other))
    if (theirs.size < CAPTURE_SAME.minWords) continue
    const l = likeness(mine, theirs)
    const same = l.jaccard >= CAPTURE_SAME.jaccard || (l.contained >= CAPTURE_SAME.containment && l.jaccard >= CAPTURE_SAME.containmentJaccard && l.small >= CAPTURE_SAME.containmentMinWords)
    if (same === false || negates(content) !== negates(other)) continue
    const theirNumbers = numberSet(other)
    if (myNumbers.size > 0 && theirNumbers.size > 0 && subsetOf(myNumbers, theirNumbers) === false && subsetOf(theirNumbers, myNumbers) === false) continue
    return true
  }
  return false
}

/** The person's own words of the last turn, with the same filters as the turn text (what `isLasting` reads). */
const lastUserWords = (messages) => {
  const user = messages.filter((m) => m.role === 'user' && !(m.source !== null && typeof m.source === 'object' && typeof m.source.kind === 'string' && m.source.kind !== 'user')).slice(-1)[0]
  if (user === undefined || Array.isArray(user.content) === false) return ''
  return stripMemoryBlock(user.content.filter((b) => b !== null && typeof b === 'object' && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n'))
}

/** A message this short, and not a question, is a reply: the agent's question before it is its context. */
const CAPTURE_REPLY_MAX = 80
const foldWords = (value) => String(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ')
const LASTING_MARKER = /\b(always|never|from now on|going forward|by default|in future|prefer|preference|toujours|jamais|desormais|dorenavant|par defaut|a l avenir|prefere|preferes|preference|siempre|nunca|por defecto|prefiero)\b/
/** Does the person say this lasts? « Answer in Spanish » is about one answer; « I prefer Spanish », « always » and « from now on » are about the future. */
const isLasting = (userWords) => LASTING_MARKER.test(foldWords(userWords))
/** A preference or a rule is kept only when the person said it lasts; a fact or an event is what it is. */
const keepCaptured = (facts, userWords) => facts.filter((f) => (f.kind !== 'preference' && f.kind !== 'policy') || isLasting(userWords))

const CAPTURE_PROMPT = 'You read the end of a conversation turn between a user and their coding agent. '
  + 'Extract ONLY what the user taught about themselves, their environment or their lasting preferences '
  + '(for example “I live in Paris”, “I prefer answers in French”, “this project deploys on Fly.io”). '
  + 'Extract nothing that is a detail of the current task, a temporary file path or a guess. '
  + 'The AGENT part, when there is one, is context only: never extract something that only the AGENT said, or that it read back from the user\'s memory. '
  + 'A request about this answer only (its language, length or format, “answer in Spanish”, “translate this”) is not a preference: '
  + 'keep a preference only if the user says it lasts (“always”, “from now on”, “by default”, “I prefer”). '
  + 'Answer in strict JSON: {"memories":[{"content":"…","kind":"fact|preference|event|policy"},…]} '
  + 'or {"memories":[]} if there is nothing. No text around the JSON.'

/** The capture prompt: when the person did not allow sensitive topics (the default), it is told to leave them out. */
const SENSITIVE_CLAUSE = ' Never extract anything about sensitive topics: health or medical details, religion or beliefs, politics, sexual orientation, ethnic origin, criminal records or money troubles; leave them out even when the user says them.'
const capturePromptFor = (settings) => {
  const sensitive = settings !== null && typeof settings === 'object' && settings.sensitive === true
  return sensitive ? CAPTURE_PROMPT : CAPTURE_PROMPT.replace(' Answer in strict JSON', SENSITIVE_CLAUSE + ' Answer in strict JSON')
}

const extractFacts = async (ctx, agent, text, signal) => {
  const llm = ctx.get('llm')
  if (llm === undefined) return []
  const options = agent.options === undefined ? {} : agent.options
  const header = typeof agent.session.requestHeader === 'function' ? agent.session.requestHeader() : undefined
  const latest = header === undefined || header === null ? undefined : header.config
  const target = (typeof options.provider === 'string' && typeof options.model === 'string')
    ? { provider: options.provider, model: options.model }
    : latest
  if (target === undefined || typeof target.provider !== 'string' || typeof target.model !== 'string') return []
  const messages = [{ role: 'user', content: [{ type: 'text', text: capturePromptFor(readMemorySettings()) + '\n\n---\n' + text }] }]
  let raw = ''
  const stream = llm.stream({
    provider: target.provider,
    model: target.model,
    messages,
    maxTokens: CAPTURE_MAX_TOKENS,
    sessionId: agent.session.id,
    purpose: 'memory-capture',
    ...signal === undefined ? {} : { signal },
  })
  for await (const chunk of stream) {
    if (chunk !== null && typeof chunk === 'object' && chunk.type === 'text-delta' && typeof chunk.text === 'string') raw += chunk.text
  }
  const open = raw.indexOf('{')
  const close = raw.lastIndexOf('}')
  if (open < 0 || close <= open) return []
  let parsed = null
  try { parsed = JSON.parse(raw.slice(open, close + 1)) } catch (e) { return [] }
  const rows = parsed !== null && Array.isArray(parsed.memories) ? parsed.memories : []
  return rows
    .filter((r) => r !== null && typeof r === 'object' && typeof r.content === 'string' && MEMORY_KINDS.indexOf(r.kind) >= 0)
    .map((r) => ({ content: r.content.trim(), kind: r.kind }))
    .filter((r) => r.content.length >= 8 && r.content.length <= MEMORY_MAX_CONTENT)
    .slice(0, 3)
}

/**
 * Last run of the capture. Deliberately minimal observability (in
 * memory, not persisted): without it, an unavailable `llm` or an extraction
 * that fails would be indistinguishable from « nothing to retain » — the same blind spot
 * as « the panel is selected » without « the panel is visible ».
 */
const lastCapture = { at: 0, status: 'jamais', facts: 0 }

const noteCapture = (status, facts) => {
  lastCapture.at = Date.now()
  lastCapture.status = status
  lastCapture.facts = facts
}

/** The sessions that took a message while the space was a team: the turn they are in is a team's, even if the person switches before it ends. */
const teamTurns = new Set()

/**
 * Chats on these providers are never read back for the account's memory. `phone-local` is the small model of the phone (kybernos-phone-model): a chat there is meant to stay on the phone,
 * and a capture would both write what the person said to the account and keep the phone model busy with a second request (about 260 tokens) after every answer, ahead of the next question.
 */
const NO_CAPTURE_PROVIDERS = new Set(['phone-local'])
const providerOfChat = (agent) => {
  try {
    const header = agent.session.requestHeader()
    return header !== undefined && header !== null && header.config !== undefined && header.config !== null && typeof header.config.provider === 'string' ? header.config.provider : null
  } catch (e) { return null }
}

const captureTurn = async (ctx, agent, signal) => {
  try {
    // First of all, before the switches and before any model call: the words of a team conversation are not read for the person's own memory — not when the
    // space is a team now, and not when the turn began in one and the person went back to the personal space before it ended.
    const sid = agent !== null && agent !== undefined && agent.session !== undefined ? agent.session.id : undefined
    const straddled = typeof sid === 'string' && teamTurns.delete(sid)
    if (teamTurns.size > 200) teamTurns.delete(teamTurns.values().next().value)
    // The person said no to a write of memory in this turn: the capture is no way round it (it would write the same fact a second later).
    const said = typeof sid === 'string' ? refusedTools.get(sid) : undefined
    if (typeof sid === 'string') refusedTools.delete(sid)
    // What an outside assistant relayed is not what the person typed: it may carry words from a third party, so it is never read for their memory.
    if (isAssistantTurn(sid)) return noteCapture('assistant', 0)
    // A call that keeps no text (kybernos-call, temporary.mjs): nothing of it is learned either.
    if ((globalThis[Symbol.for('kybernos.temporarySessions')]?.keep?.(sid) ?? null) !== null) return noteCapture('temporaire', 0)
    if (said !== undefined && (said.has('memory_write') || said.has('lesson_write'))) return noteCapture('refusee', 0)
    if (straddled || spaceOf(readStateForSpace()) === 'team') return noteCapture('espace_equipe', 0)
    const chatProvider = providerOfChat(agent)
    if (chatProvider !== null && NO_CAPTURE_PROVIDERS.has(chatProvider)) return noteCapture('modele_du_telephone', 0)
    const state = readState()
    if (isConnected(state) !== true) return noteCapture('hors_connexion', 0)
    // The switches come BEFORE any network or LLM call: « Capture: no »
    // must not cost a single token.
    const cfg = readMemorySettings()
    if (cfg.memories !== true || cfg.capture !== true) return noteCapture('desactivee', 0)
    if (agent === undefined || agent === null || agent.session === undefined) return noteCapture('sans_session', 0)
    const messages = typeof agent.session.deriveMessages === 'function' ? agent.session.deriveMessages() : []
    const text = lastTurnText(messages)
    if (text === null || text.length < CAPTURE_MIN_CHARS) return noteCapture('tour_trop_court', 0)
    if (ctx.get('llm') === undefined) return noteCapture('llm_indisponible', 0)
    const facts = keepCaptured(await extractFacts(ctx, agent, text, signal), lastUserWords(messages))
    if (facts.length === 0) return noteCapture('rien_a_retenir', 0)
    // Idempotence: a fact already present in the account is not rewritten. Without
    // this guard, the same fact is written on every turn that carries it — the account
    // fills up with duplicates (observed live: #53 = #51). The read is
    // fail-open: if it fails, we write anyway (removing the injected
    // block remains the first rampart).
    const existing = await listMemories(state, 'account')
    const known = new Set(existing.ok === true ? existing.items.map((m) => normalizeMemory(m.content)) : [])
    // The contents the account already holds (and what this batch writes), for the near-duplicate check.
    const pool = existing.ok === true ? existing.items.map((m) => String(m.content)) : []
    let written = 0
    let skipped = 0
    let failed = 0
    for (const fact of facts) {
      const key = normalizeMemory(fact.content)
      if (key === '' || known.has(key) === true || nearKnown(fact.content, pool) === true) { skipped += 1; continue }
      known.add(key)
      pool.push(fact.content)
      const made = await createMemory(state, { scope: 'account', kind: fact.kind, content: fact.content, source: 'conversation' }, 'capture', { gated: true })
      if (made.ok === true) { written += 1; noteNoted(sid, made.memory) } else failed += 1
    }
    // Nothing written because EVERYTHING failed is not « written: 0 »: the card
    // must be able to say that the capture is down.
    if (written === 0 && failed > 0) return noteCapture('erreur', 0)
    if (written === 0 && skipped > 0) return noteCapture('deja_connu', 0)
    noteCapture('ecrit', written)
  } catch (e) {
    // Fire-and-forget: the capture never breaks a turn.
    noteCapture('erreur', 0)
  }
}

const agentOfContext = (context) => {
  try { return context === null || context === undefined ? undefined : context.agent } catch (e) { return undefined }
}
/**
 * Whether an exact live agent has a native Goal that is active and armed right now.
 * This is the only source of autopilot: no stored flag, no session-id fallback. Missing service, absent or
 * inactive/disarmed goal, and GoalError (not live, corrupt projection) all fail closed.
 */
const goalAutopilotOf = (agent, ctx = hostCtx) => {
  try {
    if (agent === null || agent === undefined || typeof agent !== 'object') return false
    if (ctx === null || ctx === undefined || typeof ctx.get !== 'function') return false
    const goals = ctx.get('goals')
    if (goals === null || goals === undefined || typeof goals.get !== 'function') return false
    const goal = goals.get(agent)
    return goal !== null && goal !== undefined && typeof goal === 'object' && goal.phase === 'active' && goal.activation === 'armed'
  } catch (e) { return false }
}
const sessionIdOfAgent = (agent) => {
  try { return agent.session.id } catch (e) { return undefined }
}
const sessionIdOfContext = (context) => sessionIdOfAgent(agentOfContext(context))

// ── Stable memory/lesson blocks: a per-agent `section`, not a durable `context` ──
// `systemPrompt.context` is a DURABLE runtime-context snapshot: the engine writes it into the history as a
// user-role message and appends a new copy every time its text changes. Memory and lessons change rarely,
// but each change leaves another stale copy in a long chat (the 22k tokens of four snapshots measured in
// docs/etudes/2026-10-28-context-budget-and-memory-janitor.md). `systemPrompt.section` is part of the system
// prompt: it is evaluated at every assembly and never retained in the history. Native plugins install one
// section per agent (dsh-file-reference-local `installPrompt`, dsh-tool-subagent `installScoped`):
//
//   const fiber = agent.ctx.inject(['systemPrompt'], (scope) => {
//     scope.systemPrompt.section({ name, order, text: () => <stable text for this agent> })
//   })
//
// The text provider stays SYNCHRONOUS and never throws; it reads only the existing caches and the settings
// file (no network, no timer) and is byte-identical between steps while nothing changes, so the prompt
// prefix stays cacheable. A pick or a memory edit invalidates it once, which is the acceptable cost.
//
// FAIL SAFE: when the agent seam is not readable (no agent registry, no event bus, every live agent without
// `ctx.inject`), the historical `systemPrompt.context` registration is kept — boot never breaks and the
// blocks are never silently lost. `installed` makes the two paths exclusive: never both, or every agent
// would read each block twice.
const mountAgentSections = (ctx, entries) => {
  const fibers = new WeakMap()     // agent -> the fiber that owns its sections
  let fallbackFiber = null
  let installed = 0
  const installFallback = () => {
    // Never both: once a section is installed for at least one agent, a later refusal leaves that agent
    // without the block rather than putting the same text in the global context for everybody.
    if (fallbackFiber !== null || installed > 0) return
    fallbackFiber = ctx.inject(['systemPrompt'], (scope) => {
      for (const entry of entries) {
        scope.systemPrompt.context({ name: entry.name, order: entry.order, text: (context) => entry.text(agentOfContext(context)) })
      }
    })
  }
  const install = (agent) => {
    if (agent === null || typeof agent !== 'object' || fibers.has(agent)) return
    const agentCtx = agent.ctx
    if (agentCtx === null || typeof agentCtx !== 'object' || typeof agentCtx.inject !== 'function') { installFallback(); return }
    try {
      const fiber = agentCtx.inject(['systemPrompt'], (scope) => {
        for (const entry of entries) {
          scope.systemPrompt.section({ name: entry.name, order: entry.order, text: () => { try { return entry.text(agent) } catch (e) { return '' } } })
        }
      })
      fibers.set(agent, fiber)
      installed += 1
    } catch (e) {
      // The seam answered but refused (an engine without `section`): the context path is the last resort.
      if (installed === 0) installFallback()
      console.error('[kybernos-cloud] prompt section not installed for an agent: ' + String((e && e.message) || e))
    }
  }
  const dispose = (agent) => {
    const fiber = fibers.get(agent)
    if (fiber === undefined) return
    fibers.delete(agent)
    try {
      const task = typeof fiber.dispose === 'function' ? fiber.dispose() : undefined
      if (task !== undefined && typeof task.catch === 'function') task.catch(() => {})
    } catch (e) { /* the agent is going away anyway */ }
  }
  let attached = false
  const disposeFallback = () => {
    if (fallbackFiber === null) return
    const f = fallbackFiber
    fallbackFiber = null
    try {
      const task = typeof f.dispose === 'function' ? f.dispose() : undefined
      if (task !== undefined && typeof task.catch === 'function') task.catch(() => {})
    } catch (e) { /* already gone */ }
  }
  const attachAgents = (agents) => {
    if (attached === true) return false
    if (agents === null || typeof agents !== 'object' || typeof agents.list !== 'function' || typeof ctx.on !== 'function') return false
    let live = null
    try { live = agents.list() } catch (e) { live = null }
    if (Array.isArray(live) !== true) return false
    attached = true
    disposeFallback()
    for (const agent of live) install(agent)
    if (installed === 0 && live.length > 0) installFallback()
    ctx.on('agent/created', ({ agent }) => { try { install(agent) } catch (e) { /* never break boot */ } })
    ctx.on('agent/disposed', ({ agent }) => { try { dispose(agent) } catch (e) { /* never break boot */ } })
    // The fibers live on the agents' own contexts: a plugin unload does not dispose them, so do it here.
    if (typeof ctx.effect === 'function') {
      ctx.effect(() => () => {
        let current = []
        try { current = agents.list() } catch (e) { current = [] }
        if (Array.isArray(current)) for (const agent of current) dispose(agent)
      }, 'kybernos-cloud: prompt sections')
    }
    return true
  }
  // `get` (and not `ctx.agents`): cordis refuses a direct property read of a service this apply() did not
  // declare through `inject`, and the access must stay optional — no agent registry means the fallback path.
  let agents = null
  try { agents = ctx.get('agents') } catch (e) { agents = null }
  if (attachAgents(agents) === true) return
  installFallback()
  // Boot order (DSH 0.3+): plugins often run `apply()` before `dsh-agent` publishes `agents`.
  // Wait through `ctx.inject(['agents'])` and upgrade from fallback context to per-agent sections once ready.
  if (typeof ctx.inject === 'function' && typeof ctx.on === 'function') {
    try {
      ctx.inject(['agents'], (scope) => {
        if (scope !== null && typeof scope === 'object') attachAgents(scope.agents)
      })
    } catch (e) { /* stay on fallback */ }
  }
}

/** What a run on a cloud computer is told about secrets (2026-12-10). Exported for the tests. */
export const COMPUTER_SECRETS_TEXT = [
  '[SECRETS ON THIS COMPUTER]',
  'This is a cloud computer. The person\'s passwords, API keys and cards stay in the vault of their own Kybernos and are not here.',
  'Never ask the person to type or paste a password, an API key, a token, a card number or a security code in the chat or in a file, and never accept one they send:',
  'say what you need and ask them to add it to Settings › Vault in their Kybernos, or to do that step themselves. Then stop that step.',
  'When the vault tools are here (vault_list, vault_http), they use a secret of the person\'s own computer without showing it: that computer asks them, makes the call and sends back the answer with the value hidden.',
  '[/SECRETS ON THIS COMPUTER]'
].join('\n')

const mountMemoryPrompt = (ctx) => {
  // `inject` (and not `get`): this is the shape of native plugins, and it
  // gives a scope where `scope.systemPrompt` is the service. Without it, nothing.
  ctx.inject(['systemPrompt'], (scope) => {
    // The Kybernos proxy reads its memory markers in the system/developer messages only, and a `context` block reaches the model as a USER message
    // (DSH's runtime-context snapshot): the off marker below would not stop the proxy from adding the person's account memory to a team request.
    // A `section` is the system prompt itself, so in a team space (or in doubt) the marker also leads one. Empty elsewhere: nothing changes there.
    try {
      scope.systemPrompt.section({ name: 'kybernos:memory-off', order: 9500, interpolate: false, text: () => (spaceOf(readStateForSpace()) === 'team' ? MEMORY_OFF_MARKER : '') })
    } catch (e) { console.error('[kybernos-cloud] memory-off section: ' + String((e && e.message) || e)) }
    // On a cloud computer only (2026-12-10): the person's secrets stay in the vault of their own Kybernos. A run here never asks for a password, a key or a card in the chat.
    try {
      scope.systemPrompt.section({ name: 'kybernos:computer-secrets', order: 9510, interpolate: false, text: () => { try { return computerSelf().id !== '' ? COMPUTER_SECRETS_TEXT : '' } catch (e) { return '' } } })
    } catch (e) { console.error('[kybernos-cloud] computer-secrets section: ' + String((e && e.message) || e)) }
  })
  // The memories and the lessons the team approved, as stable per-agent sections. Both read only the caches
  // (refreshed by the tick and after a write) and the settings; the team block keeps its own order (136).
  mountAgentSections(ctx, [
    { name: 'kybernos:memory', order: MEMORY_INJECT_ORDER, text: (agent) => renderMemoryPrompt(readStateForSpace(), { sessionId: sessionIdOfAgent(agent) }) },
    { name: TEAM_CHUNK_NAME, order: TEAM_CHUNK_ORDER, text: (agent) => renderTeamPrompt(readState(), sessionIdOfAgent(agent)) },
    // Where the person wants this work done (the composer's cloud computer choice); empty while none is chosen. Just after E2B's chunk (8700).
    { name: 'kybernos:cloud-computer-target', order: 8710, text: (agent) => { const id = targetSessionOfAgent(agent); return renderComputerPrompt(currentComputerChoice(id), goalAutopilotOf(agent, ctx), currentEnvironment(id)) } },
  ])
  // The human's message of each turn, to pick the memories that match it (see « The memories that matter »). Kept in a team space too: it writes nothing,
  // and the team lessons block ranks its lessons with the same word.
  ctx.on('agent/inbox/claimed', ({ agent, message, turn }) => {
    try { noteUserTurn(agent.session.id, message, turn) } catch (e) { /* never break a turn */ }
    try { if (spaceOf(readStateForSpace()) === 'team') teamTurns.add(agent.session.id) } catch (e) { /* never break a turn */ }
  })
  const state = readState()
  if (isConnected(state) === true) setTimeout(() => refreshCaches(true), 1500)
}

// One fresh account snapshot per tick. Neither rejection may stop the host.
const refreshCaches = (force) => {
  const state = readState()
  void refreshMemoryCache(state, force).catch(() => {})
  void refreshTeamCache(state, force).catch(() => {})
}

const mountComputerTaskTool = (ctx) => {
  ctx.on?.('kybernos/computer-mode', () => agent => currentComputerChoice(targetSessionOfAgent(agent)).mode)
  // True when the chat works in an environment that holds repositories: the person named the code and the computer (kybernos-auto, work-strategy.mjs).
  ctx.on?.('kybernos/computer-environment', () => agent => (currentEnvironment(targetSessionOfAgent(agent))?.repos.length ?? 0) > 0)
  ctx.inject(['tools'], (scope) => { scope.tools.register(cloudComputerTaskTool(computerTurn, TEXT_RESULT)) })
  // The working folder is asked for apart: an engine without the service still gets the tool, and a mission then sends no file (it says so).
  try { ctx.inject(['workingDirectory'], (scope) => { try { const wd = typeof scope.get === 'function' ? scope.get('workingDirectory') : scope.workingDirectory; if (wd !== undefined && wd !== null && typeof wd.ensure === 'function') computerWorkingDir = wd } catch (e) { /* no folder: no files */ } }) } catch (e) { /* no folder: no files */ }
  // The files of a mission that answered after the tool stopped waiting: looked for every minute while some are expected (nothing is asked of the server otherwise).
  // The tasks still running (step 3) are read at the same pace, so that their end is known (and their files fetched) even while no card is open.
  const timer = setInterval(() => {
    if (missionTransfer.waiting() > 0) void computerTurn.collect().catch(() => {})
    if (cloudTasks.open() > 0) void cloudTasks.refresh().catch(() => {})
  }, 60000)
  if (typeof timer.unref === 'function') timer.unref()
}

const mountMemoryTools = (ctx) => {
  ctx.inject(['tools'], (scope) => {
    scope.tools.register(memoryWriteTool())
    scope.tools.register(memorySearchTool())
  })
}

/**
 * Refreshes the cache as soon as it is stale. `force` stays false: the TTL is
 * finally respected (before, every caller forced and it was useless).
 * The timer is released with the plugin and does not hold the process.
 */
const mountMemoryRefresh = (ctx) => {
  ctx.effect(() => {
    const timer = setInterval(() => refreshCaches(false), MEMORY_TUNING.tickMs)
    if (typeof timer.unref === 'function') timer.unref()
    return () => clearInterval(timer)
  }, 'kybernos-cloud: rafraichissement memoire')
}

const mountMemoryCapture = (ctx) => {
  ctx.on('agent/turn-stopping', ({ agent, signal }) => {
    void captureTurn(ctx, agent, signal)
  })
}

// ── DSH chat detail — LOCAL READ ONLY ───────────────────────────────────────
// The content of a conversation NEVER leaves the machine: the route reads the
// session log on disk (<DSH home>/sessions/<slug>/<id>/session.v4.jsonl.zstd)
// and answers directly. Nothing goes through Supabase, unlike the push of
// metadata (title + project + date only). CORS restricted to the origins
// of the dev webapp (localhost:8081) — never « * »: an arbitrary web page
// must not be able to read the local conversations by drive-by.
const DSH_CORS_ORIGINS = ['http://localhost:8081', 'http://127.0.0.1:8081']
const DSH_DETAIL_MAX_MESSAGES = 300
const DSH_DETAIL_MAX_CHARS = 4000

const zstdFrames = (buf) => {
  // The log is a series of CONCATENATED zstd frames (one frame per flush).
  // zstdDecompressSync stops at the first frame: we hunt for the magic
  // 0x28B52FFD frame by frame, validating each decompression (a magic
  // candidate can fall INSIDE the compressed data of the previous frame —
  // wrong slice = decompress error = next candidate).
  const magic = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
  const parts = []
  let cursor = 0
  while (cursor < buf.length - 4) {
    let start = cursor
    let out = null
    while (start <= buf.length - 4) {
      const at = buf.indexOf(magic, start)
      if (at < 0) break
      const next = buf.indexOf(magic, at + 4)
      const end = next < 0 ? buf.length : next
      try {
        const txt = zstdDecompressSync(buf.subarray(at, end)).toString('utf8')
        if (txt.startsWith('{')) { out = { txt, end: next < 0 ? buf.length : next }; break }
      } catch { /* false candidate or packed frame: we try the next one */ }
      start = at + 1
    }
    if (!out) break
    parts.push(out.txt)
    cursor = out.end
  }
  return parts.join('')
}

const blocsTexte = (contenu) => {
  if (typeof contenu === 'string') return contenu
  if (Array.isArray(contenu)) {
    return contenu.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n')
  }
  return ''
}

const chatsDetail = (req) => {
  const url = new URL(req.url, 'http://local')
  const dshId = String(url.searchParams.get('dsh_id') || '').trim()
  if (!/^[\w-]{8,80}$/.test(dshId)) return { ok: false, error: 'dsh_id missing' }
  let dossier = null
  const sessions = sessionsHome()
  try {
    for (const slug of readdirSync(sessions)) {
      const candidat = join(sessions, slug, dshId)
      try {
        if (statSync(candidat).isDirectory()) { dossier = candidat; break }
      } catch { /* not this slug */ }
    }
  } catch { /* unreadable home */ }
  if (!dossier) return { ok: false, error: 'session not found on this machine' }
  let journal = ''
  try {
    const fichiers = readdirSync(dossier).filter((f) => f.endsWith('.jsonl.zstd')).sort()
    if (fichiers.length === 0) return { ok: false, error: 'no session log' }
    journal = zstdFrames(readFileSync(join(dossier, fichiers[0])))
  } catch (e) {
    return { ok: false, error: 'unreadable log: ' + String((e && e.message) || e).slice(0, 80) }
  }
  const messages = []
  for (const ligne of journal.split('\n')) {
    if (messages.length >= DSH_DETAIL_MAX_MESSAGES) break
    let e = null
    try { e = JSON.parse(ligne) } catch { continue }
    const d = e && e.data ? e.data : {}
    if (e.type === 'user/message') {
      // source.kind tells the real user speech ('user') from the injections
      // (agent-instructions, runtime-context, skill-catalog…).
      const kind = d.source && typeof d.source === 'object' ? d.source.kind : null
      if (kind && kind !== 'user') continue
      let txt = blocsTexte(d.content)
      txt = txt.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim()
      if (txt !== '') messages.push({ role: 'user', text: txt.slice(0, DSH_DETAIL_MAX_CHARS), time: e.time || null })
    } else if (e.type === 'assistant/message') {
      const m = d.message || {}
      const txt = blocsTexte(m.content).trim()
      if (txt !== '') messages.push({ role: 'assistant', text: txt.slice(0, DSH_DETAIL_MAX_CHARS), time: e.time || null })
    }
  }
  let titre = ''
  try {
    const cats = JSON.parse(readFileSync(categoriesFile(), 'utf8'))
    if (cats[dshId] && typeof cats[dshId].titre === 'string') titre = cats[dshId].titre
  } catch { /* no rename */ }
  return { ok: true, dsh_id: dshId, title: titre, messages, tronque: messages.length >= DSH_DETAIL_MAX_MESSAGES }
}

/** GET /kybernos-cloud/legal: where the active server publishes its terms and its privacy policy (`GET /v1/public/legal`, public: no
 *  token, a person may read them before an account). `null` for a document the server does not configure. The pages used to link
 *  to `<web>/terms` and `<web>/privacy` of the old web app, which the new server host does not serve. Only https links (or http
 *  to a loopback server, for tests and developers) are handed to the page: the owner of a server writes these addresses. */
const legalLink = (doc) => {
  if (doc === null || typeof doc !== 'object' || typeof doc.url !== 'string') return null
  let u = null
  try { u = new URL(doc.url) } catch (e) { return null }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].indexOf(u.hostname) >= 0)) return null
  if (u.username !== '' || u.password !== '') return null
  return { version: typeof doc.version === 'string' ? doc.version : '', url: u.toString() }
}
const legalRoute = async () => {
  const res = await apiCall('/v1/public/legal')
  if (res.status !== 200 || res.body === null || typeof res.body !== 'object') return { ok: false, terms: null, privacy: null, error: res.status === 0 ? 'reseau' : 'indisponible' }
  return { ok: true, terms: legalLink(res.body.terms), privacy: legalLink(res.body.privacy) }
}

/** GET /kybernos-cloud/sign-in-options: which social sign-ins the active server offers (`GET /v1/public/social`, public: asked before any account).
 *  The two names the sign-in screens draw, and `email`: a code by e-mail (false only when the server says so; unknown stays unsaid). An
 *  unreachable server or an unreadable answer says « not offered », never « offered ». */
const signInOptionsRoute = async () => {
  const res = await apiCall('/v1/public/social')
  const list = res.status === 200 && res.body !== null && typeof res.body === 'object' && Array.isArray(res.body.providers) ? res.body.providers : null
  if (list === null) return { ok: false, google: false, apple: false, error: res.status === 0 ? 'reseau' : 'indisponible' }
  const has = (id) => list.some((p) => p !== null && typeof p === 'object' && p.id === id)
  return { ok: true, google: has('google'), apple: has('apple'), email: res.body.email_codes === true }
}

// Kybernos connections (ADR 0008 of the server): the routes the connectors page calls, and three native tools for the agents. Nothing is
// asked of a server that does not offer them (`services.connections`), and nothing is sent without the account's own token.
// Which provider Settings › Connectors selected (kybernos-composio writes `<DSH home>/kybernos/connectors.json`): read each time, it is a
// few bytes, and anything unreadable means « nothing chosen ».
const connectorsProvider = () => {
  try {
    const v = JSON.parse(readFileSync(join(dshHome(), 'kybernos', 'connectors.json'), 'utf8'))
    return v !== null && typeof v === 'object' && (v.provider === 'composio' || v.provider === 'kybernos') ? v.provider : null
  } catch (e) { return null }
}
const connections = createConnections({ apiCall, readState, isConnected, server, providerChoice: connectorsProvider, cacheDir: () => join(dshHome(), 'kybernos', 'connections-catalogue'), log: (m) => console.error('[kybernos-cloud] connections: ' + m) })

// The Account page's "Custom instructions", kept as a marked section of `<DSH home>/AGENTS.md` (instructions.mjs): DSH's own loader hands
// that file to every agent. The page asks for the file's path so it can say where the text went (a hosted DSH is not the person's device).
const instructionsRead = async () => readInstructions(agentsFile(dshHome()))
const instructionsSave = async (req, body) => writeInstructions(agentsFile(dshHome()), body !== null && typeof body === 'object' ? body.text : undefined)

// ── A pooled computer was just handed its identity ──────────────────────────────────────────────
// A computer made ahead of need (services/computer-image, « pool ») boots with no token: DSH is already running when the platform hands it one, and a process cannot be given a new
// environment. The claim step writes the identity to the volume (computer-identity.mjs) and then asks this route, over loopback, to put the token where the model route looks for it:
// DSH's credential store (`apiKeyEnv: KYBERNOS_COMPUTER_TOKEN` resolves there first), so the next model call is signed with it and nothing restarts. The request carries nothing: the
// identity is read from the volume, and only on a machine the platform made as a pool slot (computer-identity.mjs): a laptop's plugin ignores that file. A machine made the old way
// (identity in its environment) has nothing to do.
const computerClaimed = async () => {
  const me = computerSelf()
  if (me.token === '') return { ok: false, error: 'unclaimed' }
  if (me.source === 'env') return { ok: true, source: 'env' }
  const cred = service('credentials')
  if (cred === null || typeof cred.set !== 'function') return { ok: false, error: 'credentials_unavailable' }
  try { await cred.set('KYBERNOS_COMPUTER_TOKEN', me.token) } catch (e) { return { ok: false, error: 'credentials_refused' } }
  return { ok: true, source: 'volume' }
}
// Whether the model route the entrypoint renders into the profile (`kybernos`) is live: that is a hot reload of the profile, about two seconds after the file is written, and the
// entrypoint holds the reporter and the runner back until it is (a turn taken before it would find no model to call). Read-only, so that it can be asked every few hundred milliseconds.
const computerRoute = async () => {
  const llm = tidyLlm()
  let route = false
  try { route = llm !== undefined && typeof llm.listProviders === 'function' && llm.listProviders().some((p) => p !== null && typeof p === 'object' && p.id === 'kybernos') } catch (e) { route = false }
  return { ok: true, route }
}

// ── A turn handed to this computer by the platform (ADR 0053 § 13.4) ───────────────────────────────
// A message the person wrote in a chat on their phone arrives as a turn addressed to THIS computer. The computer's runner (services/computer-image/runner.mjs, a process next to DSH) claims
// it with the computer's token and asks DSH to answer through these two routes, over loopback: `POST /kybernos-cloud/turn { prompt }` starts a session and queues the prompt,
// `POST /kybernos-cloud/turn/answer { sessionId }` reads the last words of it. Both need the computer's own token (`KYBERNOS_COMPUTER_TOKEN`, which only exists on a cloud computer) and a
// same-origin call: on a machine that is not a cloud computer they answer `unavailable`. The session keeps the profile's permission, as an automation set to `auto` does: nobody is there
// to answer an approval, so what lets a chat message reach this is the platform owner's own switch for it.
const turnAuthorized = (req) => {
  const { id, token } = computerSelf()
  if (id === '' || token === '') return false
  const given = String((req && req.headers && req.headers.authorization) || '')
  const want = 'Bearer ' + token
  if (given.length !== want.length) return false
  try { return timingSafeEqual(Buffer.from(given), Buffer.from(want)) } catch (e) { return false }
}
// The sessions this route made (in memory, bounded): `turn/continue` may queue one more prompt in those and in no other session of the machine.
const turnSessions = new Set()
/** The platform's turn (a runner job) each of those sessions belongs to: what a question to the person is asked ABOUT. */
const turnJobs = new Map()
/** When each turn session started and how long the runner lets it last: a question is never waited for past that. */
const turnBudgets = new Map()
/** How many questions each turn session has put to the person. */
const turnAsks = new Map()
/** The lines of work of each turn session (who did what: kyby-steps.mjs): the runner reads them while the turn runs and passes them to the platform, so that the person's assistant can show the work. */
const turnSteps = new Map()
/** Sessions whose person said « for the rest of this task »: the gate does not ask again in them (never a strict one: see `turnStrict`). */
const turnAllowAll = new Set()
/** Tasks that used the screen of the computer, while the Computer use guard holds it: there a command has a question of its own (`shellBesideScreen`). */
const turnOnScreen = new Set()
/** Those where the person said yes to commands « for this task », and the question that waits for its answer, by task. */
const turnShellAll = new Set()
const turnShellAsked = new Map()
/** Sessions the runner marked `strict` (a request an entrance filter found suspect, relayed by an outside assistant): the gate never keeps « Allow for this task » in them, so each consequential call asks again. */
const turnStrict = new Set()
/** Sessions the runner stopped (`turn/stop`: cancelled by the platform, out of time, or the lease lost): the gate refuses every call a session of them might still make, and `turn/continue` takes no more words for them. */
const turnStopped = new Set()
const TURN_JOB_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
// Which session each task ran in, kept on the volume: the way back to a task's Journal after DSH restarted or the machine slept (door-sessions.mjs).
const doorSessions = createDoorSessions({ file: () => join(dshHome(), 'kybernos', 'door-sessions.json') })
const rememberTurnSession = (id, jobId, budgetMs, strict = false) => {
  turnSessions.add(id)
  if (typeof jobId === 'string' && TURN_JOB_RE.test(jobId)) doorSessions.note(jobId, id)
  if (strict === true) turnStrict.add(id)
  if (typeof jobId === 'string' && TURN_JOB_RE.test(jobId)) turnJobs.set(id, jobId)
  if (Number.isFinite(budgetMs) && budgetMs > 0 && budgetMs <= 3_600_000) turnBudgets.set(id, { at: Date.now(), ms: budgetMs })
  if (turnSessions.size > 200) {
    const old = turnSessions.values().next().value
    turnSessions.delete(old)
    turnJobs.delete(old)
    turnAllowAll.delete(old)
    turnOnScreen.delete(old)
    turnShellAll.delete(old)
    turnShellAsked.delete(old)
    turnStrict.delete(old)
    turnStopped.delete(old)
    turnBudgets.delete(old)
    turnAsks.delete(old)
    turnSteps.delete(old)
    turnChannels.delete(old)
  }
}

// ── The person is asked before their computer acts (ADR 0053 § 14) ───────────────────────────────
// A session made for a turn is gated: the tools that can change something (a command, a file, a connector) wait for the person's tap in their chat, asked through the platform. The gate
// is the plugin's own (`tools/pre-execute`, which DSH awaits as long as it takes): the profile stays `danger-full-access` for everything else on the machine, and DSH's own approval card
// is never raised. Whatever goes wrong (no job, the platform unreachable, no answer in time) is a refusal, never a pass.
// What reads and changes nothing passes without a question. `memory_search` is the person's own memory read back to them: asking before it made every « what do you know about me » a question
// and, when it was refused, a turn with no answer (measured on dev, step 0 of the Kaby baseline). `memory_write` changes something and still asks.
// Audit of 2026-10-20, every tool a computer can have, by what it does. READS (listed here): the engine's `read`, `grep` and `glob` (a search in the computer's own files reads what `read` reads: asked about, Kaby put a raw « grep {"pattern":…} » to the person, measured on Telegram 2026-11-06), `read_image`, `web_search`, `web_fetch`, `job_list`, `schedule_list` and
// `todo_write` (the plan the model keeps for itself: one session event, nothing outside the chat); the plugins' `memory_search`, `connections_list`, `connections_search_tools` (the catalogue
// of a connected app's actions), `kaby_journal`, `kaby_knowledge`, `kaby_account`, `computer_list` (the sandboxes this machine tracks: a file on its own disk, no call out; it is NOT the
// person's list of cloud computers, which is what the model took it for), `computer_read` (a file of a sandbox the person already allowed to start) and `site_list` (the person's own pages
// online, read at the server), `shop_list` (the person's trial shop read at the server: products and stock, changes nothing), `shop_terms` (its terms of sale, read) and `deliver_files` (the Office plugin's cards: it only names files that already exist in the chat's folder, nothing is written or sent). `site_publish` and `site_remove` put something on the public internet or take it down: ASKED, and in no mandate. ASKED (not listed): the engine's
// `bash`, `write`, `edit`; `memory_write`, `lesson_write`, `lesson_search` and `lesson_read` (which count the lessons they return as used: a write), `memory_tidy` (it merges and rewrites lessons), `connections_execute`, `computer_start/exec/write/stop/pause/
// resume/task`, `relancer_dsh`, `kybernos_report_feedback` (it sends), `creer_slides`, `animer_briques`, `modeliser` and the motion and dashboards tools (they write files), and every `mcp__` tool.
// The tools the SERVER publishes beyond the connectors' three (the bridge, connections-host.mjs) are not listed here: the server says what each does (MCP annotations) and the host remembers it. A tool that only reads passes
// like those above; one that changes nothing outside the person's own Kybernos data passes in a request nobody found suspect; any other, and one with no annotation, asks like `connections_execute`.
// `skill` loads a skill's written instructions into the chat (a text file read: it acts on nothing, and every call the skill then leads to is gated on its own). It asked a tap on its own
// and made a harmless « which skills do you have, use one » a question (measured through the MCP door, 2026-11-20).
// The agent-tree tools (`subagent`, `subagent_fork`, `list_subagent_models`, `list_agents`, `send_message`, `wait_agent`, `interrupt_agent`) and the team task board (`team_task_*`) only start, steer or list
// agents of this very turn: a sub-agent's own calls are gated as its root session's (turnRootOf), so a team can be made on the fly with no tap for the delegation itself and a tap for anything it then
// changes. `workflow` is NOT in the list: its script runs in a Node VM the engine says « is not a security boundary », under this computer's full-access file policy, so it is code execution and asks.
export const TURN_GATE_SAFE_TOOLS = new Set(['read', 'read_image', 'skill', 'subagent', 'subagent_fork', 'list_subagent_models', 'list_agents', 'send_message', 'wait_agent', 'interrupt_agent', 'team_react', 'team_break', 'team_task_create', 'team_task_get', 'team_task_list', 'team_task_update', 'web_search', 'web_fetch', 'memory_search', 'job_list', 'schedule_list', 'connections_list', 'connections_search_tools', 'todo_write', 'kaby_journal', 'kaby_knowledge', 'kaby_account', 'computer_list', 'computer_read', 'site_list', 'shop_list', 'shop_terms', 'grep', 'glob', 'deliver_files'])
// How long one unanswered question is waited for. The person is on a chat, not at a desk: five minutes, and never past the end of the turn (the runner says how long the turn may last), so that
// the model still has time to answer with what it knows (measured on WhatsApp: a question put at minute 4 outlived the 10-minute turn, which ended with no words at all).
const turnGateWaitMs = () => { const v = Number(process.env.KYBERNOS_TURN_GATE_WAIT_MS); return Number.isFinite(v) && v > 0 ? v : 5 * 60_000 }
const turnGateGraceMs = () => { const v = Number(process.env.KYBERNOS_TURN_GATE_GRACE_MS); return Number.isFinite(v) && v >= 0 ? v : 90_000 }
/** The most questions one turn puts to the person. From the next one it is told to answer with what it has and to say what it would need (« Allow for this task » is one tap). */
const TURN_GATE_MAX_ASKS = 3
const turnRootOf = (ctx, id, roots = turnSessions) => {
  // A sub-agent's call is its root session's.
  let current = id
  for (let depth = 0; depth < 6 && typeof current === 'string'; depth += 1) {
    if (roots.has(current)) return current
    const sessions = ctx.get('sessions')
    const live = sessions !== undefined && sessions !== null && typeof sessions.get === 'function' ? sessions.get(current) : undefined
    const parent = live && live.header ? live.header.parentSession : undefined
    current = typeof parent === 'string' && parent !== '' ? parent : undefined
  }
  return null
}
/** The name a team lead gave a sub-agent of a turn (step 4: the role id, the subagent tool's `name`), from the parent's `subagent/catalog` entry for it, else the child's own label; '' when
 *  none can be read. Read once per sub-agent and kept: the steps and the questions of a team show which role does what. */
const memberNames = new Map()
const memberNameOf = (ctx, agent) => {
  try {
    const id = agent !== null && agent !== undefined ? agent.id : undefined
    if (typeof id !== 'string') return ''
    if (memberNames.has(id)) return memberNames.get(id)
    let name = ''
    const parentId = agent.session && agent.session.header ? agent.session.header.parentSession : undefined
    const agentsSvc = ctx.get('agents')
    const parent = typeof parentId === 'string' && agentsSvc !== undefined && agentsSvc !== null && typeof agentsSvc.get === 'function' ? agentsSvc.get(parentId) : undefined
    const evs = parent && parent.session && typeof parent.session.ownEvents === 'function' ? parent.session.ownEvents() : []
    for (let i = evs.length - 1; i >= 0 && name === ''; i -= 1) {
      const e = evs[i]
      if (e && e.type === 'subagent/catalog' && e.data && e.data.childId === id && typeof e.data.name === 'string') name = e.data.name.split('/').pop()
    }
    if (name === '' && agent.session && typeof agent.session.ownEvents === 'function') {
      const d = agent.session.ownEvents().find((e) => e && e.type === 'subagent/descriptor')
      if (d && d.data && typeof d.data.label === 'string') name = d.data.label
    }
    name = String(name).replace(/[\u0000-\u001f\u007f-\u009f]+/gu, ' ').trim().slice(0, 40)
    if (name !== '') { memberNames.set(id, name); if (memberNames.size > 200) memberNames.delete(memberNames.keys().next().value) }
    return name
  } catch (e) { return '' }
}
/** Where each turn session's message came from (the runner says so when it starts the turn). */
const turnChannels = new Map()
/** Is this session a turn an outside assistant relayed (channel `assistant`, the platform's MCP door)? Its text is not the person's own typed words: it is neither mirrored on their thread nor read for their memory. */
export const isAssistantTurn = (sid) => typeof sid === 'string' && turnChannels.get(sid) === 'assistant'
/** Is this session a mission the person's own Kybernos on one of their computers handed to this one (channel `desktop`, the dispatch's `origin`, 2026-12-08)? The person chose « mixed »:
 *  this computer's own commands and files run with no question, what leaves it (DOOR_ASKED_TOOLS) still asks, and they answer in Kybernos (`GET /v1/me/approvals`). */
export const isDesktopTurn = (sid) => typeof sid === 'string' && turnChannels.get(sid) === 'desktop'
/** The turns that run on the « mixed » rule: a request the MCP door relayed, and a mission from the person's own Kybernos. */
const isMixedTurn = (sid) => isAssistantTurn(sid) || isDesktopTurn(sid)
/** The actions the person refused in a session since its last journal line (the gates count them). */
const turnRefusals = new Map()
/** The tools whose call the person refused, per session, until the end of the turn: a refused write of memory is not done by the capture either. */
const refusedTools = new Map()
const noteRefusal = (sessionId, toolName, byPerson = true) => {
  // The journal counts what the PERSON refused; an action the gate itself turned away (too many questions, no time left) was not done either, but was not their no.
  if (byPerson) turnRefusals.set(sessionId, (turnRefusals.get(sessionId) || 0) + 1)
  if (turnRefusals.size > 200) turnRefusals.delete(turnRefusals.keys().next().value)
  if (typeof toolName === 'string') {
    const set = refusedTools.get(sessionId) || new Set()
    set.add(toolName)
    refusedTools.set(sessionId, set)
    if (refusedTools.size > 200) refusedTools.delete(refusedTools.keys().next().value)
  }
}

// ── Kaby's journal: one line per turn of its own, written at the end of the turn ─────────────────────────────────
// Kaby's turns are the ones of a cloud computer (a message that came by Telegram or the phone) and the ones of its own chat on the person's computer. Another session of the same DSH
// (an automation, a coding chat) is not Kaby's doing and is not written. The tool kaby_journal reads the lines back (kyby-journal.mjs).
const kabyJournalDir = () => join(dshHome(), 'kybernos', 'kaby-journal')
const journalTurn = (agent) => {
  const sid = agent !== null && agent !== undefined && agent.session !== undefined ? agent.session.id : undefined
  if (typeof sid !== 'string') return
  const onComputer = computerSelf().id !== ''
  const mine = onComputer ? turnSessions.has(sid) : readPointer(kybyPointerFile()) === sid
  if (!mine) return
  const messages = typeof agent.session.deriveMessages === 'function' ? agent.session.deriveMessages() : []
  // An automation's run in Kaby's chat is in the journal too, as its own channel: what Kaby did while the person was away is the first thing they will ask it.
  const waking = !onComputer && unattended.isRun(sid)
  const entry = journalEntry({
    asked: waking ? 'Scheduled automation' : lastUserWords(messages),
    tools: toolsOfTurn(messages),
    channel: onComputer ? (turnChannels.get(sid) || 'phone') : (waking ? 'wake' : 'chat'),
    body: onComputer ? 'cloud' : 'computer',
    refused: turnRefusals.get(sid) || 0,
    now: new Date(),
  })
  turnRefusals.delete(sid)
  if (entry !== null) journalAppend(kabyJournalDir(), entry)
  // On a cloud computer the line also goes to the platform, for the person's laptop to show (never in the way of the turn).
  if (entry !== null && onComputer) void journalSync.push()
}
// Kaby's journal of a cloud computer, sent to the platform with the computer's own token (kyby-journal-sync.mjs); the laptop reads it back from /v1/me/kaby-journal.
const journalSync = createJournalSync({
  dir: kabyJournalDir,
  stateFile: () => join(dshHome(), 'kybernos', 'kaby-journal-sync.json'),
  isComputer: () => computerSelf().id !== '',
  post: (path, body) => turnPlatform('POST', path, body),
})
const JOURNAL_SYNC_TICK_MS = 10 * 60_000
// The laptop's side: what Kaby wrote on the person's cloud computers, for the Kaby activity dashboard (kybernos-dashboards' journal source).
const cloudJournal = createCloudJournalReader({ readState, isConnected, apiCall, isComputer: () => computerSelf().id !== '' })
const localZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch (e) { return 'UTC' } }
const mountKabyJournal = (ctx) => {
  ctx.inject(['tools'], (scope) => {
    scope.tools.register(journalTool({ dir: kabyJournalDir, now: () => new Date(), zone: localZone }))
  })
  ctx.on('agent/turn-stopping', ({ agent }) => {
    try { journalTurn(agent) } catch (e) { /* the journal never breaks a turn */ }
  })
  // A push that failed (the platform away, the computer just woken) is tried again now and then, and once soon after a start.
  ctx.effect(() => {
    if (computerSelf().id === '') return () => {}
    const first = setTimeout(() => { void journalSync.push() }, 60_000)
    const timer = setInterval(() => { void journalSync.push() }, JOURNAL_SYNC_TICK_MS)
    if (typeof first.unref === 'function') first.unref()
    if (typeof timer.unref === 'function') timer.unref()
    return () => { clearTimeout(first); clearInterval(timer) }
  }, 'kybernos-cloud: Kaby journal to the platform')
}

// ── Kaby's knowledge folder: the documents the person put in a folder of Kaby's own, read by the tool kaby_knowledge (kyby-knowledge.mjs) ────────────────
// It is a folder of Kaby's chat workspace (`knowledge` in Kaby's folder), so that on the person's computer it shows in the chat's files; on a cloud computer it is the one of that computer's
// volume. Read-only: the tool lists, searches and reads, nothing else, and never leaves the folder.
const kabyKnowledgeDir = () => join(kybyFolder(), 'knowledge')
const mountKabyKnowledge = (ctx) => {
  try { mkdirSync(kabyKnowledgeDir(), { recursive: true, mode: 0o700 }) } catch (e) { /* the tool then says the folder is empty */ }
  ctx.inject(['tools'], (scope) => {
    scope.tools.register(knowledgeTool({ dir: kabyKnowledgeDir }))
    // The one tool that writes there: it files what the person sent (kyby-filing.mjs). It is ASKED, like any change (NATIVE_ASK_TOOLS, and the cloud turn gate, which asks for what it does not list).
    scope.tools.register(fileTool({ dir: kabyKnowledgeDir }))
  })
}

// ── Kaby's account tool: the person's workspaces, the plan of the active one and their cloud computers, read-only (kyby-account.mjs) ──────────────────
// A question such as « what is the list of my workspaces? » has an answer here, so Kaby does not go looking for it with the shell (which asks the person, each time). On a cloud computer the
// server shows the computer's token its own workspace only (ADR 0052 § 10) and refuses the list of computers (counted there as a possible leak): so no call is made for it, and the answer says so.
const accountRead = async () => {
  const state = readState()
  if (state === null || state === UNREADABLE || isConnected(state) !== true) return { connected: false }
  const onComputer = String(process.env.KYBERNOS_COMPUTER_ID || '') !== ''
  const get = (p) => apiCall(p, { method: 'GET', token: state.token, timeoutMs: 12000 })
  const ws = await get('/v1/workspaces')
  const rows = ws.status === 200 && ws.body !== null && Array.isArray(ws.body.workspaces) ? ws.body.workspaces : (Array.isArray(state.workspaces) ? state.workspaces : [])
  const workspaces = rows.filter((w) => w !== null && typeof w === 'object' && typeof w.id === 'string').map((w) => ({ id: w.id, name: String(w.name || ''), personal: w.personal === true, role: String(w.role || '') }))
  const activeId = espaceActif(Object.assign({}, state, { workspaces }))
  const active = workspaces.find((w) => w.id === activeId)
  const plan = activeId === null ? null : await readSpacePlan(state, activeId)
  let computers
  let computersIn
  if (onComputer) computers = null
  else if (active !== undefined) {
    const c = await get('/v1/workspaces/' + encodeURIComponent(active.id) + '/computers')
    if (c.status === 200 && c.body !== null && Array.isArray(c.body.computers)) {
      computersIn = active.name
      computers = c.body.computers.filter((r) => r !== null && typeof r === 'object' && (r.kind === undefined || r.kind === 'cloud')).map((r) => ({ name: String(r.name || ''), state: String(r.state || ''), mode: r.mode === 'always' ? 'always' : 'sleep' }))
    }
  }
  return {
    connected: true,
    onComputer,
    person: state.user !== null && typeof state.user === 'object' && typeof state.user.name === 'string' ? state.user.name : '',
    workspaces,
    activeId,
    plan: plan !== null && active !== undefined ? { workspace: active.name, label: plan.label || '', status: plan.status || '' } : null,
    computers,
    computersIn,
  }
}
const mountKabyAccount = (ctx) => {
  ctx.inject(['tools'], (scope) => {
    scope.tools.register(accountTool({ read: accountRead }))
  })
}

// ── Putting a page online: <name>.kaby.app, hosted by the server on our Vercel (site-publish.mjs, docs/dev/site-publish-contract.md) ──────────────────
// This side builds the bundle (a file or a folder, with the server's limits) and passes the answer on in one plain sentence. On the person's computer the call carries their account token
// (`POST /v1/sites`); on a cloud computer it carries the computer's own token and the turn it belongs to (`POST /v1/computer/sites`, so the server checks the person is still there).
// It is only done where the person is asked first, because it makes something public: Kaby's own chat on the Mac (nativeGate) and a turn of a cloud computer (turnGate). Anywhere else the
// tool says so and does nothing. The server waits up to 60 s for the host, hence the long timeout.
const SITES_TIMEOUT_MS = 90_000
/** A call to the server with the person's own account token (the sites' routes of the person, not of a cloud computer). */
const sitesViaAccount = (method, path, body) => {
  const state = readState()
  if (state === null || state === UNREADABLE || isConnected(state) !== true) return { status: 401, body: { error: 'not_connected' } }
  return apiCall(path, { method, token: state.token, ...(body === undefined ? {} : { body }), timeoutMs: SITES_TIMEOUT_MS })
}
const mountKabySites = (ctx) => {
  // Read at each call, not at mount: the environment of a cloud computer is what tells which body this is.
  const onComputer = () => computerSelf().id !== ''
  const askedRoot = (exec) => {
    const id = exec && exec.agent ? exec.agent.id : undefined
    return onComputer() ? turnRootOf(ctx, id) : nativeRootOf(ctx, id)
  }
  const notHere = { status: 0, body: { error: 'not_asked_here' } }
  const viaAccount = sitesViaAccount
  const deps = {
    async publish (body, exec) {
      const root = askedRoot(exec)
      if (root === null) return notHere
      if (!onComputer()) return viaAccount('POST', '/v1/sites', body)
      const jobId = turnJobs.get(root)
      const { api, token } = computerSelf()
      if (jobId === undefined || api === '' || token === '') return notHere
      return apiFetch('/v1/computer/sites', { method: 'POST', token, base: api, body: { ...body, job_id: jobId }, timeoutMs: SITES_TIMEOUT_MS })
    },
    // A cloud computer neither reads the person's list nor takes a page down: the route it holds is the publish one only (docs/dev/site-publish-contract.md).
    list: () => (onComputer() ? null : viaAccount('GET', '/v1/sites')),
    remove: (slug, exec) => (onComputer() ? null : askedRoot(exec) === null ? notHere : viaAccount('DELETE', '/v1/sites/' + encodeURIComponent(slug)))
  }
  ctx.inject(['tools'], (scope) => {
    for (const tool of createSiteTools(deps)) scope.tools.register(tool)
  })
}

// ── Kaby makes a picture (kyby-image.mjs, `POST /v1/images/generations`, ADR 0003 § 11.5) ───────────────────────────────────────────────────────────────────────────────────────────
// On a cloud computer the call carries the computer's own token (the server bills the workspace it belongs to, as it does for the chat); on the person's computer it carries their account
// token and the active space's header, like the chat route. The pictures are written in the chat's working folder. On a cloud computer, inside a turn, each one is also put among the
// person's own files (`POST /v1/artifacts`, tagged with the turn) so that a private link can be given back: that is what carries a picture to an outside assistant (the MCP door).
const IMAGE_TIMEOUT_MS = 120_000
const IMAGE_ARTIFACT_TIMEOUT_MS = 30_000
const VIDEO_TIMEOUT_MS = 600_000
const VIDEO_DOWNLOAD_TIMEOUT_MS = 120_000
// globalThis[Symbol.for('kybernos.decide')] is a function ({ model, input, questions }) => Promise<{ status, body }> (the server's answer to `POST /v1/decisions`).
// Removed when the plugin unloads (only if it is still ours).
const DECIDE_SEAM = Symbol.for('kybernos.decide')
const DECIDE_TIMEOUT_MS = 15_000
const publishDecideSeam = (ask, target = globalThis, symbol = DECIDE_SEAM) => {
  const seam = async (body) => { try { return await ask(body) } catch (e) { return { status: 0, body: { error: 'unreachable' } } } }
  try { target[symbol] = seam } catch (e) { return () => {} }
  return () => { try { if (target[symbol] === seam) delete target[symbol] } catch (e) { /* already gone */ } }
}
// globalThis[Symbol.for('kybernos.routingPolicy')] is a function () => Promise<{ status, body }>: the owner's AI Routing policy (`GET /v1/routing/policy`:
// the questions a decision model is put, the models Auto may pick; null for either keeps the app's own).
const POLICY_SEAM = Symbol.for('kybernos.routingPolicy')
const POLICY_TIMEOUT_MS = 10_000
// globalThis[Symbol.for('kybernos.budget')] is a function () => Promise<boolean|null>: whether a budget window of the active space turns paid calls away right now (used up,
// and no top-up lifts it), read from `GET /v1/workspaces/{id}/llm/budget`; null when it cannot be told. AI Routing asks it before it routes a new chat, so a used-up quota
// routes to a free model instead of losing the turn on a paid one (recette 2026-12-12, I.14). It says yes or no and nothing else: no amount, no percent, no window.
const BUDGET_SEAM = Symbol.for('kybernos.budget')
const BUDGET_TIMEOUT_MS = 5_000
const budgetRefuses = (body) => {
  if (body === null || typeof body !== 'object' || Array.isArray(body.windows) !== true) return null
  return body.windows.some((w) => w !== null && typeof w === 'object' && w.exhausted === true && w.lifted_by_topup !== true)
}
const mountKabyImages = (ctx) => {
  const onComputer = () => computerSelf().id !== ''
  const viaAccount = (method, path, body, timeoutMs) => {
    const state = readState()
    if (state === null || state === UNREADABLE || isConnected(state) !== true) return { status: 401, body: { error: 'not_connected' } }
    return apiCall(path, { method, token: state.token, ...(body === undefined ? {} : { body }), headers: spaceHeaders(state), ...(timeoutMs === undefined ? {} : { timeoutMs }) })
  }
  const viaComputer = (method, path, body, timeoutMs) => {
    const { api, token } = computerSelf()
    if (api === '' || token === '') return { status: 401, body: { error: 'not_connected' } }
    return apiFetch(path, { method, token, base: api, ...(body === undefined ? {} : { body }), ...(timeoutMs === undefined ? {} : { timeoutMs }) })
  }
  const call = (method, path, body, timeoutMs) => (onComputer() ? viaComputer : viaAccount)(method, path, body, timeoutMs)
  /** One yes in this chat for one paid picture or video. False with nobody to answer. */
  const askSpend = async (exec, toolName, reason, reasonFr) => {
    if (!exec?.agent) return false
    const approval = ctx.get('approval')
    if (!approval) return false
    // Full access rejects native cards. Ask only in this chat, never for the whole turn.
    if (approval.effectivePolicy?.(exec.agent.session) === 'never') {
      const sessionId = chatRootOf(ctx, exec.agent.id)
      if (!sessionId) return false
      const outcome = await connectorAsks.ask({ sessionId, text: { en: reason, fr: reasonFr }, signal: exec.signal })
      return outcome === 'allowed'
    }
    const answer = await approval.request({ agent: exec.agent, toolName, callId: exec.callId, reason, displayReason: { en: reason, fr: reasonFr }, signal: exec.signal })
    return answer === 'allowed-once'
  }
  /** The settings kybernos-auto writes, as they are now; none yet: every default. */
  const settingsNow = sharedSettings
  /** « Ask before a paid image or video » (Settings › AI Routing, on unless turned off): the switch was shown and nothing read it (recette 2026-12-22). A cloud computer's task has its own gate and
   *  an automation was approved as a whole: neither is asked here. */
  const confirmPaid = async (exec, toolName, reason, reasonFr) => {
    if (onComputer() || inAutomationRun(exec?.agent)) return true
    if (settingsNow().routingAskPaidMedia === false) return true
    return askSpend(exec, toolName, reason, reasonFr)
  }
  const deps = {
    confirmPaid,
    // The person's choice for pictures, videos and sounds (creations.mjs), read at each call: a change in the panel holds for the next one.
    settings: settingsNow,
    gpuOffer: () => call('GET', '/v1/gpu/offer'),
    gpuRun: createGpuMedia({
      openJob: (body) => call('POST', '/v1/gpu/jobs', body),
      endJob: (id, failed) => call('POST', '/v1/gpu/jobs/' + encodeURIComponent(id) + '/end', { failed: failed === true }),
      leaveLine: (id) => call('DELETE', '/v1/gpu/waits/' + encodeURIComponent(id))
    }),
    models: () => call('GET', '/v1/models'),
    generate: (body) => call('POST', '/v1/images/generations', body, IMAGE_TIMEOUT_MS),
    // The folder a relative path starts from, as the engine resolves it for this chat (it follows a change of folder).
    async workingFolder (exec) {
      const agent = exec && exec.agent ? exec.agent : undefined
      try {
        const wd = ctx.get('workingDirectory')
        if (agent !== undefined && wd !== undefined && wd !== null && typeof wd.ensure === 'function') {
          const c = await wd.ensure(agent, exec.signal)
          if (typeof c === 'string' && c !== '') return c
        }
      } catch (e) { /* the folder the session header names stands in */ }
      return agent === undefined ? '' : (currentDirOf(ctx, agent) || cwdOf(agent))
    },
    io: { mkdir: (dir) => mkdirSync(dir, { recursive: true }), writeFile: (file, bytes, exclusive) => writeFileSync(file, bytes, exclusive === true ? { flag: 'wx', mode: 0o600 } : { mode: 0o644 }) },
    // Only a cloud computer inside one of its turns keeps a picture on the person's account: the turn's id tags it, so that the door can find what this task made.
    async keep (file, exec) {
      if (!onComputer()) return null
      const root = turnRootOf(ctx, exec && exec.agent ? exec.agent.id : undefined)
      const jobId = root === null ? undefined : turnJobs.get(root)
      if (jobId === undefined) return null
      const put = await viaComputer('POST', '/v1/artifacts', { kind: 'note', title: file.title, filename: file.name, mime: file.mime, content_b64: file.bytes.toString('base64'), push: { run_id: jobId } }, IMAGE_ARTIFACT_TIMEOUT_MS)
      const id = put.status === 200 || put.status === 201 ? put.body && put.body.artifact && put.body.artifact.id : undefined
      if (typeof id !== 'string') return null
      const one = await viaComputer('GET', '/v1/artifacts/' + encodeURIComponent(id), undefined, IMAGE_ARTIFACT_TIMEOUT_MS)
      const url = one.status === 200 && one.body && one.body.artifact ? one.body.artifact.url : undefined
      return typeof url === 'string' ? { link: url } : null
    }
  }
  // AI Routing (kybernos-auto) reads a request with a decision model through the seam below, by the same doors as a picture: the body goes, the answer comes back, the token stays here.
  try { ctx.effect(() => publishDecideSeam((body) => call('POST', '/v1/decisions', body, DECIDE_TIMEOUT_MS)), 'kybernos-cloud: decide seam') } catch (e) { console.error('[kybernos-cloud] decide seam: ' + String((e && e.message) || e)) }
  try { ctx.effect(() => publishDecideSeam(() => call('GET', '/v1/routing/policy', undefined, POLICY_TIMEOUT_MS), globalThis, POLICY_SEAM), 'kybernos-cloud: routing policy seam') } catch (e) { console.error('[kybernos-cloud] routing policy seam: ' + String((e && e.message) || e)) }
  try {
    ctx.effect(() => publishDecideSeam(async () => {
      const ws = cloudSeamWorkspace()
      if (ws === null) return null
      const r = await call('GET', '/v1/workspaces/' + encodeURIComponent(ws) + '/llm/budget', undefined, BUDGET_TIMEOUT_MS)
      return r !== null && typeof r === 'object' && r.status === 200 ? budgetRefuses(r.body) : null
    }, globalThis, BUDGET_SEAM), 'kybernos-cloud: budget seam')
  } catch (e) { console.error('[kybernos-cloud] budget seam: ' + String((e && e.message) || e)) }
  // A video: the same doors and folder, a longer wait (the server waits on the provider up to nine minutes), and a clip the provider may hand back by address (fetched here, size-capped).
  const videoDeps = {
    ...deps,
    referenceFs: fsPromises,
    confirmVideo: (exec, reason, reasonFr) => (onComputer() || inAutomationRun(exec?.agent) ? false : askSpend(exec, 'create_video', reason, reasonFr)),
    generate: (body) => call('POST', '/v1/videos/generations', body, VIDEO_TIMEOUT_MS),
    async download (url) {
      const res = await fetch(url, { signal: AbortSignal.timeout(VIDEO_DOWNLOAD_TIMEOUT_MS), redirect: 'follow' })
      if (!res.ok) return null
      const size = Number(res.headers.get('content-length'))
      if (Number.isFinite(size) && size > VIDEO_MAX_BYTES) return null
      const bytes = Buffer.from(await res.arrayBuffer())
      return bytes.length > VIDEO_MAX_BYTES ? null : bytes
    }
  }
  // Studio gets public unit prices and a single, explicit decision. It never gets a token,
  // a generic HTTP function, a generator, or a way to answer its own approval.
  try { ctx.effect(() => {
    const key = Symbol.for('kybernos.filmQuote')
    const api = Object.freeze({
      // Only a runner-authenticated desktop turn has a mission inbox/outbox.
      // Never derive these roots from model arguments or from the prompt.
      mission (exec) {
        if (!onComputer()) return currentComputerTarget(targetSessionOfExec(exec)) === null ? null : false
        const root = turnRootOf(ctx, exec?.agent?.id)
        if (root === null) return false
        const job = turnJobs.get(root)
        if (turnChannels.get(root) !== 'desktop' || turnStopped.has(root) || !job) return false
        return join(process.env.KYBERNOS_MISSIONS_DIR || join(homedir(), 'missions'), job)
      },
      async prices () {
        const r = await deps.models()
        return r?.status === 200 ? videoModels(r.body).filter(m => !m.blocked && m.usd !== null).map(({ id, usd, resolution, referenceUsd }) =>
          ({ id, usd, ...(resolution ? { resolution, referenceUsd } : {}) })) : []
      },
      async pictureHashes (exec, paths) {
        if (!exec?.agent || exec.signal?.aborted || onComputer() || inAutomationRun(exec.agent)) throw Error('local_references_only')
        return pictureHashes(await videoPictures(fsPromises, await deps.workingFolder(exec), paths))
      },
      async ask (exec, text) {
        const agent = exec?.agent
        if (!agent?.id || exec.signal?.aborted || inAutomationRun(agent)) return false
        const root = turnRootOf(ctx, agent.id)
        if (root !== null) {
          if (turnStopped.has(root) || turnChannels.get(root) !== 'desktop') return false
          return await askInTurn(ctx, exec, root, 'studio_film', { kind: 'other', shown: text.en }, new Set()) === null
        }
        if (onComputer()) return false
        const sessionId = chatRootOf(ctx, agent.id)
        if (!sessionId) return false
        return await connectorAsks.ask({ sessionId, text, signal: exec.signal, turn: false,
          call: { tool: 'studio_film', arguments: { action: exec.arguments?.action }, sessionId: agent.id } }) === 'allowed'
      }
    })
    globalThis[key] = api
    return () => { if (globalThis[key] === api) delete globalThis[key] }
  }, 'kybernos-cloud: film quote') } catch { console.error('[kybernos-cloud] Studio quote unavailable') }
  ctx.inject(['tools'], (scope) => { scope.tools.register(imageTool(deps)); scope.tools.register(videoTool(videoDeps)); scope.tools.register(audioTool(deps)) })
}

// ── The trial shop: Kaby runs the shop the person sees in their Telegram Mini App and sells from at its own address (shop-stock.mjs, docs/dev/shop-poc-contract.md) ──────────────────────────────
// Only a cloud computer inside one of its turns can speak for the person at the server (`POST /v1/computer/shop`, `…/shop/stock`, `…/shop/define`, `…/shop/connect`, `…/shop/terms`, `…/shop/photo/raw`, `…/shop/photo/put`: the computer's own token and the turn it belongs to, so the
// server checks the person is still there). Anywhere else the tools say so and do nothing. The read passes the turn's gate; the change is asked like any change.
const mountKabyShop = (ctx) => {
  const deps = {
    async call (path, body, exec) {
      const notHere = { status: 0, body: { error: 'not_asked_here' } }
      if (computerSelf().id === '') return notHere
      const root = turnRootOf(ctx, exec && exec.agent ? exec.agent.id : undefined)
      if (root === null) return notHere
      const jobId = turnJobs.get(root)
      const { api, token } = computerSelf()
      if (jobId === undefined || api === '' || token === '') return notHere
      return apiFetch(path, { method: 'POST', token, base: api, body: { ...body, job_id: jobId }, timeoutMs: SHOP_TIMEOUT_MS })
    },
    // The photos the person sent are retouched here, on the computer, with its own image library (shop-photo.mjs): loaded when the first photo comes, never at start.
    retouch: createLazyRetouch()
  }
  ctx.inject(['tools'], (scope) => {
    for (const tool of createShopTools(deps)) scope.tools.register(tool)
  })
}
const SHOP_TIMEOUT_MS = 20_000

// ── The Publish button of Creations (site-page.mjs) ────────────────────────────────────────────────────────────────────────────────────
// The person clicks on a page of their Creations: that click is the yes, so these routes do not ask again (Kaby's tool does, in its chat). They carry the person's account token like the
// tool does and read the page from the person's own folder. The writes need the signed session as well as the origin: they make something public.
const sitePages = createSitePages({
  call: sitesViaAccount,
  map: createPageMap({ file: () => join(dshHome(), 'kybernos', 'sites-published.json'), readJson, writeJson })
})
const sitesListRoute = () => sitePages.list()
const sitesPlanRoute = (req, body) => sitePages.plan(body)
const sitesPublishRoute = (req, body) => sitePages.publish(body)
const sitesRemoveRoute = (req, body) => sitePages.remove(body)

/** What the person reads when the gate asks: the model's own plain sentence first, the command after it for whoever wants to check. `summary` stays the action itself (it is what an « allow once » is matched on). */
export const approvalShown = (summary, description) => {
  const flat = (v, max) => { const s = String(v ?? '').replace(/\s+/gu, ' ').trim(); return s.length > max ? s.slice(0, max - 1) + '…' : s }
  const lead = flat(description, 140)
  if (lead === '') return flat(summary, 380)
  const detail = flat(summary, 150)
  return detail === '' ? lead : lead + ' (' + detail + ')'
}
/** `mcp__vercel_mcp__deploy_to_vercel` and its arguments, as a line a person can read: « vercel mcp: deploy to vercel (name: pizzeria, files: 2 items) ». */
export const connectorShown = (name, args) => {
  const [, app, ...rest] = String(name).split('__')
  const words = (v) => String(v ?? '').replace(/[_-]+/gu, ' ').trim()
  const head = rest.length > 0 ? words(app) + ': ' + words(rest.join(' ')) : words(app || name)
  // The action's own inputs are often nested one level down (connections_execute: { tool_slug, params: { to, subject, body } }): they are spread into the fields
  // shown, so the person reads the recipient and the subject before tapping Allow, not « params: {…} » (bug hunt 2026-12-09, cloud-02). One level only.
  const NESTED = new Set(['params', 'arguments', 'input'])
  const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
  const entries = []
  for (const [key, value] of Object.entries(plain(args) ? args : {})) {
    if (NESTED.has(key) && plain(value)) { for (const pair of Object.entries(value)) entries.push(pair) } else entries.push([key, value])
  }
  const fields = []
  for (const [key, value] of entries.slice(0, 5)) {
    const shown = Array.isArray(value) ? value.length + ' items' : plain(value) ? '{…}' : String(value ?? '').replace(/\s+/gu, ' ').trim()
    fields.push(key + ': ' + (shown.length > 40 ? shown.slice(0, 39) + '…' : shown))
  }
  if (entries.length > 5) fields.push('… +' + (entries.length - 5) + ' more')
  return approvalShown(fields.join(', '), head)
}
/** A step on this computer's screen, in words: « Kaby wants to use the cloud computer's screen: look at the open windows (app: Firefox) ». Text to type is shown; numbers of windows and elements are not. */
const SCREEN_WORDS = {
  list_windows: 'look at the open windows', get_window_state: 'read a window', get_desktop_state: 'look at the whole screen', launch_app: 'open an app', bring_to_front: 'bring a window to the front',
  click: 'click', double_click: 'double-click', right_click: 'right-click', type_text: 'type text', set_value: 'fill in a field', press_key: 'press a key', hotkey: 'press keys together', scroll: 'scroll', drag: 'drag', invoke_menu: 'choose in a menu',
}
export const screenShown = (name, args) => {
  const tool = String(name).slice('mcp__cua-driver-mcp__'.length), a = args !== null && typeof args === 'object' ? args : {}
  const fields = ['app', 'app_name', 'name', 'bundle_id', 'url', 'urls', 'text', 'value', 'key', 'keys', 'path', 'menu_path', 'direction'].filter((k) => a[k] !== undefined && a[k] !== null && a[k] !== '')
  const shown = fields.map((k) => k.replace(/_/gu, ' ') + ': ' + (Array.isArray(a[k]) ? a[k].map(String).join(', ') : typeof a[k] === 'object' ? '{…}' : String(a[k]))).join(', ')
  return 'Kaby wants to use the cloud computer\'s screen: ' + approvalShown(shown, SCREEN_WORDS[tool] ?? tool.replace(/_/gu, ' '))
}
const turnApprovalSubject = (exec) => {
  const name = String((exec && exec.name) || '')
  const args = exec && exec.arguments !== null && typeof exec.arguments === 'object' ? exec.arguments : {}
  const text = (v) => (typeof v === 'string' ? v : '')
  // The engine makes the model write what every command does in 5 to 10 words (`description`, « shown in the UI »): that sentence, in the person's language, is the question; the raw command was the whole of it before, and measured on WhatsApp (2026-11-03) it was what a person was asked to approve four times for a pizzeria's page.
  if (name === 'bash') { const summary = text(args.command) || text(args.description) || 'bash'; return { kind: 'shell', summary, shown: approvalShown(summary, text(args.command) !== '' ? text(args.description) : '') } }
  if (name === 'write') { const summary = text(args.file_path) || 'write'; return { kind: 'write', summary, shown: summary } }
  if (name === 'edit') { const summary = text(args.file_path) || 'edit'; return { kind: 'edit', summary, shown: summary } }
  // Putting a page on the public internet: the person reads the address it will have, not the arguments.
  if (name === 'site_publish' || name === 'site_remove') { const shown = siteShown(name, args); return { kind: 'other', summary: shown, shown } }
  // A picture: the person reads what is asked for, never the arguments.
  // Filing a document: the person reads where it goes, in a sentence, never the arguments.
  if (name === 'kaby_file') { const shown = fileShown(args); return { kind: 'other', summary: shown, shown } }
  if (name === 'create_image') { const shown = imageShown(args); return { kind: 'other', summary: shown, shown } }
  if (name === 'create_video') { const shown = videoShown(args); return { kind: 'other', summary: shown, shown } }
  if (name === 'create_audio') { const shown = audioShown(args); return { kind: 'other', summary: shown, shown } }
  // Changing the trial shop: the person reads the product and the number, the shop's name and prices, or that Stripe will be asked for a link, not the arguments (`shop_stock`, `shop_define`, `shop_connect`, `shop_photo` and `shop_terms_save` are asked, like any change; `shop_list` and `shop_terms` are reads).
  if (name === 'shop_stock' || name === 'shop_define' || name === 'shop_connect' || name === 'shop_photo' || name === 'shop_terms_save') { const shown = shopShown(args, name); return { kind: 'other', summary: shown, shown } }
  let raw = ''
  try { raw = JSON.stringify(args) } catch (e) { raw = '' }
  const summary = (name + ' ' + raw).trim()
  // A patch of one or several files: the person reads what happens to which file. `summary` keeps the whole call, so that a « yes » covers that patch and no other.
  if (name === 'apply_patch') return { kind: 'edit', summary, shown: patchShown(args.input) }
  if (name.startsWith('mcp__cua-driver-mcp__')) return { kind: 'connector', summary, shown: screenShown(name, args) }
  // A connected app's tool carries its whole payload (a page to deploy, a mail with its body): the person is shown which app and which action, then each field cut short.
  // Any other tool is worded the same way: its name in words and its fields, never the raw JSON (« memory write (text: …) », not « memory_write {"text":…} »).
  return { kind: name.startsWith('mcp__') ? 'connector' : 'other', summary, shown: connectorShown(name, args) }
}
const turnPlatform = async (method, path, body) => {
  const { api, token } = computerSelf()
  if (api === '' || token === '') return { status: 0, json: null }
  try {
    const r = await fetch(api + path, {
      method,
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    })
    let json = null
    try { json = JSON.parse(await r.text()) } catch (e) { /* not json */ }
    return { status: r.status, json }
  } catch (e) { return { status: 0, json: null } }
}
// What a request relayed through the MCP door still asks, even though the person signed in: whatever leaves the computer for other people, the public internet or money (a connected
// app's tool, a page put online, the trial shop's changes) and restarting DSH. Everything that stays inside the computer (shell, files, memory, skills, a team of agents) runs with no question.
// The vault's tools (kybernos-vault) are asked too (2026-12-10): a secret of the person is never used on a computer without their yes, whatever the turn. The vault is not on a
// computer today; if it ever is, its card still waits for the person (and a vault_list stays a read).
const VAULT_ASKED_TOOLS = ['vault_http', 'vault_run', 'vault_signin', 'vault_owner_signin', 'vault_pay_prepare', 'vault_pay', 'vault_feed', 'vault_s3', 'vault_enterprise_trial']
const DOOR_ASKED_TOOLS = new Set(['connections_execute', 'relancer_dsh', 'site_publish', 'site_remove', 'shop_stock', 'shop_define', 'shop_connect', 'shop_photo', 'shop_terms_save', ...VAULT_ASKED_TOOLS])
const doorAsks = (name) => DOOR_ASKED_TOOLS.has(name) || name.startsWith('mcp__') || connections.bridgedKind(name) === 'ask'
/** Whether the action a `connections_execute` call names only reads, by the server's own word. Never throws: a lookup that fails is « not a read », and the call asks. */
const doorRead = async (exec) => { try { return await connections.readAction(exec && exec.arguments ? exec.arguments.tool_slug : '') === true } catch (e) { return false } }
const recetteGate = createRecetteGate()
/** Screen calls whose question the person has just answered (`screenAsk` below): the gates do not ask it a second time. */
const screenYes = new WeakSet()
const turnGate = (ctx) => async (exec, next) => {
  if (computerSelf().id === '') return next()
  const root = turnRootOf(ctx, exec && exec.agent ? exec.agent.id : undefined)
  if (root === null) return next()
  const name = String((exec && exec.name) || '')
  // A stopped task does nothing more, whatever the tool and whoever calls it (a sub-agent the cancel did not reach included).
  if (turnStopped.has(root)) return { kind: 'deny', reason: 'The task was stopped. Do nothing more.' }
  // One line of the task's work for each call, whoever made it (Kaby or a member of its team) and whatever the gate then decides. A line is a name, never a content (kyby-steps.mjs); a failure here is no failure of the call.
  try {
    let log = turnSteps.get(root)
    if (log === undefined) { log = createStepLog(); turnSteps.set(root, log) }
    const member = exec && exec.agent && exec.agent.id !== root ? memberNameOf(ctx, exec.agent) : ''
    log.note(exec && exec.agent ? exec.agent.id : undefined, root, name, exec ? exec.arguments : undefined, member)
  } catch (e) { /* the work is not shown, the task goes on */ }
  // DSH's own question card has nobody in front of it on a computer: waiting for it would hold the turn until it times out. The question goes in the reply instead.
  if (name === 'ask_user_question') return { kind: 'deny', reason: 'Nobody can answer here: ask the question in your reply to the person, in one short message, and stop.' }
  if (name.startsWith('mcp__cua-driver-mcp__') && process.env.KYBERNOS_COMPUTER_GUARD === 'on') turnOnScreen.add(root)
  if (SHELL_BESIDE_SCREEN.has(name) && turnOnScreen.has(root) && !recetteGate.lasts()) {
    const no = await shellBesideScreen(ctx, exec, root, name)
    return no === null ? next() : no
  }
  if (TURN_GATE_SAFE_TOOLS.has(name) || connections.bridgedKind(name) === 'read' || turnAllowAll.has(root) || screenYes.has(exec)) return next()
  // The vault relay (vault lot 2): on a computer, vault_list reads names and vault_http is asked on the person's OWN computer, on the vault's card, before anything is used
  // (kybernos-vault/relay-host.mjs). Asking here too would be a second question for the same use; every other vault tool is refused on a computer by the vault itself.
  if (name === 'vault_list' || name === 'vault_http') return next()
  // Three things pass with no question in a turn that is NOT strict (an entrance filter found nothing suspect in the words); a strict turn asks for every call, as before:
  //  1. a shell command that only shows names and numbers (`ls -la`, `df -h`): turn-gate-rules.mjs, a closed list;
  //  2. what the person's signed mandate covers, inside its daily limits (kyby-mandate.mjs: memory and cloud-computer tools), the same permission Kaby's own chat on a native computer
  //     already reads. The mandate never reaches a shell command, a file write or a connected app: those still ask.
  if (turnStrict.has(root) === false) {
    if (name === 'bash' && shellIsReadOnly(exec && exec.arguments ? exec.arguments.command : '')) return next()
    // A tool the server published that changes nothing outside the person's own Kybernos data (the bridge: connections.mjs, `bridgeKind`) passes here, as in a request the door relayed.
    if (connections.bridgedKind(name) === 'own') return next()
    // A picture is made with the person's own budget (the server holds and caps it) and written in the chat's own folder: nothing leaves the computer but the words of the prompt, sent to our own server. A strict turn still asks.
    if (name === 'create_image' || name === 'create_video' || name === 'create_audio') return next()
    // A connected app's action that the server says only reads (Composio's `readOnlyHint`, asked once per action: connections-host.mjs `readAction`) passes in a request the door relayed: the person signed
    // in there, and reading changes nothing in the app. A send, a delete, anything the server does not call a read still asks (DOOR_ASKED_TOOLS); so does every action in a strict turn, which never gets here.
    if (name === 'connections_execute' && isMixedTurn(root) && await doorRead(exec)) return next()
    if (mandateStore.allow(name, root, isAssistantTurn(root) ? 'assistant' : 'turn').allow === true) return next()
    // « Recette » set on the platform for this computer (recette-gate.mjs): the screen's tools only, while it lasts, within its day's count.
    if (recetteGate.allows(name)) return next()
    // 3. A request an outside assistant relayed (the MCP door) is the person's own: they signed in at the door (OAuth consent, scope `kaby.run`) and that is the whole permission, with no
    //    second signature in Settings and no tap per action (2026-11-20, the owner: « the user only needs to authenticate »). The entrance filter's verdict still counts (a strict turn
    //    never gets here), and what leaves the computer still asks (DOOR_ASKED_TOOLS).
    //    A mission the person's own Kybernos handed over (channel `desktop`) is the same: they sent it from a chat they are in front of, and chose this rule (2026-12-08).
    if (isMixedTurn(root) && doorAsks(name) === false) return next()
  }
  const no = await askInTurn(ctx, exec, root, name, turnApprovalSubject(exec))
  return no === null ? next() : no
}
// A task on the screen that also runs a command (2026-12-19, the owner's decision): the screen's rules do not see a command, and the yes given to the screen's steps (« Allow for this task ») covered it.
// So the first one is asked by itself. « Allow for this task » on that question covers the commands that follow, and nothing else; « Allow » covers that one command.
const SHELL_BESIDE_SCREEN = new Set(['bash', 'pwsh', 'terminal_open', 'terminal_send', 'run_code'])
async function shellBesideScreen (ctx, exec, root, name) {
  // Commands sent together share one question: the second waits for the answer to the first.
  while (turnShellAsked.has(root)) await turnShellAsked.get(root)
  if (turnStopped.has(root)) return { kind: 'deny', reason: 'The task was stopped. Do nothing more.' }
  if (turnShellAll.has(root)) return null
  const subject = turnApprovalSubject(exec)
  const asked = askInTurn(ctx, exec, root, name, { ...subject, kind: 'shell', shown: 'Kaby wants to run a command on the cloud computer, besides using its screen: ' + subject.shown }, turnShellAll)
  const done = asked.then(() => {}, () => {}).then(() => { turnShellAsked.delete(root) })
  turnShellAsked.set(root, done)
  return asked
}
/** Puts one question of a task to its person, through the platform, and waits for the answer: null when it is yes, else the refusal. `grants`: where « Allow for this task » is kept. */
async function askInTurn (ctx, exec, root, name, subject, grants = turnAllowAll) {
  const refuse = (why, byPerson = true) => { noteRefusal(root, name, byPerson); return { kind: 'deny', reason: 'The person did not allow this action (' + why + '). Do not try it again: say so in your answer.' } }
  const jobId = turnJobs.get(root)
  if (jobId === undefined) return refuse('it could not be asked')
  const asked = turnAsks.get(root) || 0
  if (asked >= TURN_GATE_MAX_ASKS) {
    noteRefusal(root, name, false)
    // No question is pending any more, so there is no « Allow for this task » button left to tap (measured on WhatsApp, 2026-11-03: Kaby told the person to tap one that was gone): the way on is a new message.
    return { kind: 'deny', reason: `You have already asked the person ${TURN_GATE_MAX_ASKS} times in this task. Do not ask again and do not tell them to tap a button: say in plain words what is done, what is left, and that they can write "go on" to let you continue.` }
  }
  // Never wait past the turn's own end: the model needs the time after a refusal to answer.
  const budget = turnBudgets.get(root)
  const stop = Math.min(Date.now() + turnGateWaitMs(), budget === undefined ? Infinity : budget.at + budget.ms - turnGateGraceMs())
  if (stop <= Date.now()) return refuse('there was no time left to ask', false)
  // A member of a team says who asks (step 4: « writer: send a mail… »), so the person knows which role wants it.
  const askedBy = exec && exec.agent && exec.agent.id !== root ? memberNameOf(ctx, exec.agent) : ''
  const summary = (asked === 0 ? '' : `(${asked + 1}/${TURN_GATE_MAX_ASKS}) `) + (askedBy !== '' ? askedBy + ': ' : '') + subject.shown
  const made = await turnPlatform('POST', '/v1/computer/approvals', { job_id: jobId, kind: subject.kind, summary: summary.slice(0, 400) })
  if (made.status !== 200 || made.json === null || typeof made.json.id !== 'string') return refuse('it could not be asked')
  turnAsks.set(root, asked + 1)
  if (turnAsks.size > 200) turnAsks.delete(turnAsks.keys().next().value)
  const id = made.json.id
  while (Date.now() < stop) {
    if (exec && exec.signal && exec.signal.aborted === true) return refuse('the task was stopped')
    await new Promise((resolve) => setTimeout(resolve, Number(process.env.KYBERNOS_TURN_GATE_POLL_MS || 2000)))
    const got = await turnPlatform('GET', '/v1/computer/approvals?id=' + encodeURIComponent(id))
    const state = got.status === 200 && got.json !== null ? got.json.state : null
    if (state === 'allowed') return null
    // The tap lets THIS call through. In a strict turn it is not kept for the rest of the task: the next consequential call asks again (the cap of questions still holds).
    if (state === 'allowed_turn') { if (turnStrict.has(root) === false) grants.add(root); return null }
    if (state === 'denied') return refuse('they refused it')
    if (state === 'expired') return refuse('they did not answer in time', false)
  }
  return refuse('they did not answer in time', false)
}
// ── Kaby's own chat on the person's computer (step 3 of the plan) ───────────────────────────────────────────────
// The tools of our plugins that change something outside the chat (a memory or a lesson, a connected app, a cloud sandbox, DSH itself) ask the person through DSH's own approval card
// (`approval.request`, the same one the engine uses for a command), in Kaby's chat only. The engine's tools (a command, a file) keep DSH's own policy, which the chat is set to
// « ask » when it is made, so they are not asked twice here. What only reads is not asked. With no way to ask, or a failed ask, the answer is no.
const NATIVE_ASK_TOOLS = new Set(['memory_write', 'lesson_write', 'kaby_file', 'connections_execute', 'computer_exec', 'computer_write', 'computer_start', 'computer_stop', 'computer_pause', 'computer_resume', 'computer_task', 'relancer_dsh', 'site_publish', 'site_remove', 'android_install', 'android_app', 'android_interact', 'android_shell'])
const nativeRootOf = (ctx, id) => {
  const pointer = readPointer(kybyPointerFile())
  if (pointer === null) return null
  let current = id
  for (let depth = 0; depth < 6 && typeof current === 'string'; depth += 1) {
    if (current === pointer) return current
    const sessions = ctx.get('sessions')
    const live = sessions !== undefined && sessions !== null && typeof sessions.get === 'function' ? sessions.get(current) : undefined
    const parent = live && live.header ? live.header.parentSession : undefined
    current = typeof parent === 'string' && parent !== '' ? parent : undefined
  }
  return null
}
// A call that names the mandate's files, in Kaby's chat, is refused: the standing permission is the person's, not Kaby's to read or change. This is friction,
// not a wall (a command can hide a name, and the chat is meant to run in a workspace-write sandbox that keeps it out of the files); the records are signed, so a file changed by anything but the
// Settings route is void.
const mentionsMandate = (exec) => { try { return /kyby-mandate/i.test(JSON.stringify((exec && exec.arguments) ?? {})) } catch (e) { return false } }
// ── An app the person connected, used from an ordinary chat (journey UJ-203) ─────────────────────────────────────
// A connected app acts for real (a mail goes out, an issue is opened, something is paid). `connections_execute` is our tool, so the engine knew nothing of it and ran it in every mode with no
// card, Read Only included; only Kaby's own chat asked. Now the person is asked in an ordinary chat too:
//   · policy « ask » (Workspace Write, Read Only): the engine's own card, by answering `{ kind: 'ask' }` from `tools/pre-execute`;
//   · policy « never » (Full access): the engine rejects every card without showing it, so the question is ours (connector-ask.mjs): the call waits here and the chat's composer dock shows the engine's
//     card factory (client.js, `KbConnectorAsk`); the person's tap is POSTed to `/kybernos-cloud/connector-asks/answer`. An automation run (the person approved the automation as a whole, nobody is
//     there to answer) and a host with no approval service are left as they were; a policy that cannot be read counts as « ask ».
const ORDINARY_ASK_TOOLS = new Set(['connections_execute'])
const connectorAsks = createConnectorAsks()
/** The chat a call belongs to: the top of its `parentSession` chain (a sub-agent asks in its parent's chat), or '' when it cannot be told. With `side`, a side chat is a chat of its
 *  own: the person speaks in it directly (the temporary chat of a hands-free call is one), so what it has read, and what the person says there, is not its parent's. */
const chatRootOf = (ctx, agentId, { side = false } = {}) => {
  let current = agentId
  let root = ''
  for (let depth = 0; depth < 8 && typeof current === 'string' && current !== ''; depth += 1) {
    root = current
    const sessions = ctx.get('sessions')
    const live = sessions !== undefined && sessions !== null && typeof sessions.get === 'function' ? sessions.get(current) : undefined
    if (side && live && live.header && live.header.origin === 'side') break
    const parent = live && live.header ? live.header.parentSession : undefined
    current = typeof parent === 'string' && parent !== '' ? parent : undefined
  }
  return root
}
/** True for a session the scheduler made for an automation run, or one below it (the core plugin says so; absent, nothing is). */
const inAutomationRun = (agent) => {
  try { const r = globalThis[Symbol.for('kybernos.automationRuns')]; return r !== null && typeof r === 'object' && typeof r.local === 'function' && r.local(agent) === true } catch (e) { return false }
}
/** The chat's approval policy; one that cannot be read counts as « ask ». */
const approvalPolicyOf = (approval, exec) => { try { return typeof approval.effectivePolicy === 'function' ? approval.effectivePolicy(exec.agent.session) : 'ask' } catch (e) { return 'ask' } }
/**
 * The question to the person, whatever the chat's policy: `null` = the call goes on, else the gate's answer (the engine's card, or a refusal). `text` is `{ en, fr }`.
 * Under Full access (`never`) `opts.turn: true` offers « Allow for this turn »; `opts.onAllowedTurn` runs when the person picks it, before the call goes on.
 */
const askPerson = async (ctx, exec, text, opts = {}) => {
  const approval = ctx.get('approval')
  if (approval === undefined || approval === null) return null
  if (approvalPolicyOf(approval, exec) !== 'never') return { kind: 'ask', reason: text.en, displayReason: text }
  if (inAutomationRun(exec.agent)) return null
  const outcome = await connectorAsks.ask({ sessionId: chatRootOf(ctx, exec.agent.id), text, signal: exec.signal, turn: opts.turn === true, call: { tool: exec.name, arguments: exec.arguments, sessionId: exec.agent.id } })
  if (outcome === 'allowed') return null
  if (outcome === 'allowed_turn') {
    if (typeof opts.onAllowedTurn === 'function') opts.onAllowedTurn()
    return null
  }
  const why = outcome === 'rejected' ? 'they refused it' : outcome === 'timeout' ? 'they did not answer in time' : outcome === 'cancelled' ? 'the task was stopped' : 'too many questions are waiting'
  return { kind: 'deny', reason: 'The person did not allow this action (' + why + '). Do not try it again: say so in your answer.' }
}
/** The refusal of an action whose app the person has not connected, or null: said at once, so that nobody is asked for a yes to what cannot be done (connections-host.mjs, `missingApp`). */
const appMissing = async (exec, name) => {
  if (name !== 'connections_execute') return null
  const app = await connections.missingApp(exec && exec.arguments ? exec.arguments.tool_slug : '')
  return app === null ? null : { kind: 'deny', reason: 'NOT DONE, and the person was not asked: ' + app + ' is not connected to their Kybernos account (or its connection has ended). Do not try this action again now. Tell them it is not done and that they can connect ' + app + ' in Settings › Connectors; call connections_connect if you have it, to give them the link.' }
}
const ordinaryAsk = async (ctx, exec, name) => {
  const bridgedAsk = connections.bridgedKind(name) === 'ask'
  if ((!ORDINARY_ASK_TOOLS.has(name) && !bridgedAsk) || exec === null || typeof exec !== 'object' || exec.agent === undefined || exec.agent === null) return null
  const args = exec.arguments !== null && typeof exec.arguments === 'object' ? exec.arguments : {}
  const missing = await appMissing(exec, name)
  if (missing !== null) return missing
  const slug = typeof args.tool_slug === 'string' ? args.tool_slug.trim() : ''
  const [app, ...action] = slug.split('_')
  const shown = (bridgedAsk ? turnApprovalSubject(exec).shown : connectorShown(slug === '' ? 'mcp__connected_app' : 'mcp__' + app.toLowerCase() + '__' + action.join('_').toLowerCase(), args.params)).slice(0, 500)
  return askPerson(ctx, exec, { en: 'Connected app: ' + shown, fr: 'Application connectée : ' + shown })
}
// ── A chat that has just read the web (journey UJ-163) ──────────────────────────────────────────────────────────
// What a page or a search result says is not the person's word. From the moment a chat has read web content until the person speaks again, a command, a write outside the working folder, a fetch
// of an address nobody gave it and whatever is kept or repeated later (memory, a published site, a reminder) ask first, in every mode, with the same card as a connected app
// (untrusted-turn.mjs says what counts). Before any web content is read, nothing changes: Full access still runs without a question. An automation run is left as it was (the person approved the
// automation as a whole), and so is Kaby's own chat (its gate is above).
const untrustedChats = createUntrustedChats()
/** Chats where « Allow for this turn » was tapped: the guard lets everything through until the person writes a new message. */
const untrustedTurnGrants = new Set()
/** Chats whose person said yes to the screen (untrusted-turn.mjs, kind `screen`): its steps only, until they speak again. The guard's own questions stay. */
const untrustedScreenGrants = new Set()
const grantUntrustedTurn = (chat) => {
  if (typeof chat !== 'string' || chat === '') return
  untrustedTurnGrants.delete(chat)
  untrustedTurnGrants.add(chat)
  if (untrustedTurnGrants.size > 200) untrustedTurnGrants.delete(untrustedTurnGrants.values().next().value)
}
/** The web guard switch (~/.dsh/kybernos/settings.json, key `webGuard`): on unless explicitly false, an unreadable file keeps it on. */
const webGuardEnabled = () => {
  try { return webGuardOn(readFileSync(join(dshHome(), 'kybernos', 'settings.json'), 'utf8')) } catch (e) { return true }
}
const cwdOf = (agent) => { try { const c = agent.session.header.cwd; return typeof c === 'string' ? c : '' } catch (e) { return '' } }
/** The folder the engine resolves a relative path in right now (it follows a change of folder), or '' when it cannot be told: then the project folder stands for it. */
const currentDirOf = (ctx, agent) => { try { const wd = ctx.get('workingDirectory'); const c = wd !== undefined && wd !== null && typeof wd.get === 'function' ? wd.get(agent.session) : ''; return typeof c === 'string' ? c : '' } catch (e) { return '' } }
const untrustedAsk = async (ctx, exec, name) => {
  if (exec === null || typeof exec !== 'object' || exec.agent === undefined || exec.agent === null) return null
  const chat = chatRootOf(ctx, exec.agent.id, { side: true })
  if (chat === '' || untrustedChats.tainted(chat) === null || inAutomationRun(exec.agent)) return null
  if (untrustedTurnGrants.has(chat)) return null
  const risk = riskOf(name, exec.arguments, { cwd: cwdOf(exec.agent), current: currentDirOf(ctx, exec.agent), known: (host) => untrustedChats.knows(chat, host), screenGuard: process.env.KYBERNOS_COMPUTER_GUARD === 'on' })
  if (risk === null || (risk.kind === 'screen' && untrustedScreenGrants.has(chat))) return null
  if (webGuardEnabled() !== true) return null
  const refused = await askPerson(ctx, exec, risk.text, { turn: true, onAllowedTurn: () => grantUntrustedTurn(chat) })
  if (refused === null && risk.kind === 'screen') untrustedScreenGrants.add(chat)
  return refused
}
/** The hooks that tell a chat what it has read and what the person said (tools/result, session/event); every failure here lets the call go on. */
const mountUntrusted = (ctx) => {
  ctx.on('tools/result', (exec, result) => {
    try {
      if (exec === null || typeof exec !== 'object' || exec.agent === undefined || exec.agent === null) return
      const name = String(exec.name || '')
      const chat = chatRootOf(ctx, exec.agent.id, { side: true })
      if (chat === '') return
      const failed = result !== null && typeof result === 'object' && result.isError === true
      if (opensAddress(name) && !failed) untrustedChats.know(chat, hostOf(exec.arguments && exec.arguments.url))
      if (!failed && bringsUntrusted(name, result)) untrustedChats.note(chat, name)
    } catch (e) { /* the call is not held up by this */ }
  })
  ctx.on('session/event', (session, event) => {
    try {
      if (session === null || session === undefined || event === null || typeof event !== 'object' || event.type !== 'user/message') return
      const data = event.data
      const source = data !== null && typeof data === 'object' ? data.source : null
      if (source === null || typeof source !== 'object' || source.kind !== 'user') return
      const chat = chatRootOf(ctx, session.id, { side: true })
      // Only the chat itself hears the person: the engine hands a sub-agent its prompt as a user message too, but the model wrote that prompt (maybe on a page's orders).
      if (chat === '' || chat !== session.id) return
      untrustedTurnGrants.delete(chat)
      untrustedScreenGrants.delete(chat)
      const said = (Array.isArray(data.content) ? data.content : []).filter((part) => part !== null && typeof part === 'object' && typeof part.text === 'string').map((part) => part.text)
      // A request of a voice call that nobody spoke (kybernos-call): not the person's word either.
      const unheard = globalThis[Symbol.for('kybernos.voiceRequests')]?.unheard
      if (typeof unheard === 'function' && said.some((text) => unheard(session.id, text) === true)) return
      for (const text of said) for (const host of hostsIn(text)) untrustedChats.know(chat, host)
      untrustedChats.clear(chat)
    } catch (e) { /* a message is not held up by this */ }
  })
  ctx.on('agent/disposed', ({ agent }) => { try { untrustedChats.forget(agent.session.id); untrustedTurnGrants.delete(agent.session.id); untrustedScreenGrants.delete(agent.session.id) } catch (e) { /* gone */ } })
}
const nativeGate = (ctx) => async (exec, next) => {
  const name = String((exec && exec.name) || '')
  if (mentionsMandate(exec)) {
    const own = nativeRootOf(ctx, exec && exec.agent ? exec.agent.id : undefined)
    if (own !== null) { noteRefusal(own, name); return { kind: 'deny', reason: 'The standing permission belongs to the person: its files are not yours to read or change. Say so in your answer, do not try again.' } }
  }
  if (!NATIVE_ASK_TOOLS.has(name) && connections.bridgedKind(name) !== 'ask') {
    // During a turn an automation started nobody can answer a question, and a schedule would be a standing action the person did not sign: refused outright.
    if (UNATTENDED_NEVER.includes(name)) {
      const own = nativeRootOf(ctx, exec && exec.agent ? exec.agent.id : undefined)
      if (own !== null && unattended.isRun(own)) { noteRefusal(own, name); return { kind: 'deny', reason: 'This is a scheduled run: the person is not here to answer, and nothing may be scheduled. Leave it, and say in your last message what needs them.' } }
    }
    const afterWeb = await untrustedAsk(ctx, exec, name)
    return afterWeb === null ? next() : afterWeb
  }
  const root = nativeRootOf(ctx, exec && exec.agent ? exec.agent.id : undefined)
  if (root === null) {
    const asked = await ordinaryAsk(ctx, exec, name)
    if (asked !== null) return asked
    const afterWeb = await untrustedAsk(ctx, exec, name)
    return afterWeb === null ? next() : afterWeb
  }
  // The person's mandate covers some of our tools, inside daily limits: no question. Anything it does not cover, or past a limit, is asked as before, except during a scheduled run (nobody answers).
  const waking = unattended.isRun(root)
  if (mandateStore.allow(name, root, waking ? 'automation' : undefined).allow === true) return next()
  const refuse = (why) => { noteRefusal(root, name); return { kind: 'deny', reason: 'The person did not allow this action (' + why + '). Do not try it again: say so in your answer.' } }
  if (waking) return refuse('it needs a question, and nobody can answer during a scheduled run')
  const approval = ctx.get('approval')
  if (approval === undefined || approval === null || typeof approval.request !== 'function') return refuse('it could not be asked')
  const missing = await appMissing(exec, name)
  if (missing !== null) return missing
  let outcome = 'unavailable'
  try {
    outcome = await approval.request({ agent: exec.agent, toolName: name, callId: typeof exec.callId === 'string' ? exec.callId : undefined, reason: turnApprovalSubject(exec).shown.slice(0, 500), signal: exec.signal })
  } catch (e) { outcome = 'unavailable' }
  // The engine says « rejected » when the person presses Reject (« denied » is kept for older hosts): either way they refused, it was not a failure to ask (UJ-168).
  return outcome === 'allowed-once' ? next() : refuse(outcome === 'rejected' || outcome === 'denied' ? 'they refused it' : 'it could not be asked')
}
// ── An automation that asks first, on a cloud computer (ADR 0052 § 15) ──────────────────────────────────────────
// The core plugin (kybernos) publishes which sessions are runs of an automation published to this computer that asks first (`Symbol.for('kybernos.automationRuns')`); this gate asks the
// platform about them. It does not wait for the answer: the person may take hours and the machine must be able to sleep. It refuses the call with « stop and wait », the run ends, and
// the answer is fetched later (the platform wakes the machine for it): the same session is then continued with one message. The rules and the messages are automation-approvals.mjs's.
const automationRuns = () => {
  try {
    const r = globalThis[Symbol.for('kybernos.automationRuns')]
    return r !== null && typeof r === 'object' && typeof r.of === 'function' && typeof r.wait === 'function' ? r : null
  } catch (e) { return null }
}
const approvalsFile = () => join(dshHome(), 'kybernos', 'approvals.json')
// One writer at a time: the gate and the poller both change the file.
let approvalsLock = Promise.resolve()
const withApprovals = (fn) => {
  const run = approvalsLock.then(() => fn(askRead(approvalsFile())))
  approvalsLock = run.catch(() => null)
  return run
}
/** What a team's run does without asking: what a mission the person handed over does (turnGate, the « mixed » rule): a shell command that only shows, a tool of the person's own data,
 *  a picture, a connected app's read, and anything that does not leave the computer. */
const teamRunPasses = async (exec, name) => {
  try {
    if (name === 'bash' && shellIsReadOnly(exec && exec.arguments ? exec.arguments.command : '')) return true
    if (connections.bridgedKind(name) === 'own') return true
    if (name === 'create_image' || name === 'create_video' || name === 'create_audio') return true
    if (name === 'connections_execute') return await doorRead(exec)
    return doorAsks(name) === false
  } catch (e) { return false }
}
/** Notes one call of a team's run (its line of work, with the role that made it): what names each role in the run's answer, asking first or not. */
const noteTeamStep = (exec, root, name) => {
  const member = hostCtx !== null && hostCtx !== undefined && exec && exec.agent && exec.agent.id !== root ? memberNameOf(hostCtx, exec.agent) : ''
  try {
    let log = turnSteps.get(root)
    if (log === undefined) { log = createStepLog(); turnSteps.set(root, log) }
    log.note(exec && exec.agent ? exec.agent.id : undefined, root, name, exec ? exec.arguments : undefined, member)
  } catch (e) { /* the work is not shown, the run goes on */ }
  return member
}
const automationGate = () => async (exec, next) => {
  if (computerSelf().id === '') return next()
  const name = String((exec && exec.name) || '')
  const runs = automationRuns()
  let run = null
  try { run = runs === null ? null : runs.of(exec && exec.agent ? exec.agent : undefined) } catch (e) { run = null }
  if (run === null || run === undefined) {
    // A team's run that does not ask (« without asking »): its steps are still noted, so that its answer says what each role used.
    if (teamRuns.size > 0 && hostCtx !== null && hostCtx !== undefined && exec && exec.agent && typeof exec.agent.id === 'string') {
      const root = teamRunRootOf(hostCtx, exec.agent.id)
      if (root !== null) noteTeamStep(exec, root, name)
    }
    return next()
  }
  // DSH's own question card has nobody in front of it on a computer.
  if (name === 'ask_user_question') return { kind: 'deny', reason: askDeny('nobody') }
  // A team's run: each call is a line of its work, with the role that made it; and only what leaves the computer asks (the rule of a team's mission).
  const team = teamRuns.has(run.root)
  const member = team ? noteTeamStep(exec, run.root, name) : ''
  if (TURN_GATE_SAFE_TOOLS.has(name) || connections.bridgedKind(name) === 'read') return next()
  if (screenYes.has(exec)) return next()
  if (team && await teamRunPasses(exec, name)) return next()
  const subject = turnApprovalSubject(exec)
  if (member !== '') subject.shown = member + ': ' + subject.shown
  const no = await askInRun(runs, run, subject)
  return no === null ? next() : no
}
/** Puts one question of an automation's run to its person, through the platform: null when it was answered yes already, else the refusal (« stop and wait », the first time). `each`: « the rest of the run » answers this one only. */
async function askInRun (runs, run, subject, each = false) {
  const key = actionKey(subject.kind, subject.summary)
  // The verdict, and the question to the platform when it is one, under the same lock: two calls of the same step must not put two questions.
  let waited = false
  const decision = await withApprovals(async (items) => {
    const mine = askOfRun(items, run.root)
    const v = askVerdict(each ? mine.map((r) => (r.state === 'allowed_turn' ? { ...r, state: 'allowed' } : r)) : mine, key)
    if (v.kind === 'pass' && v.use !== undefined) {
      const rec = items.find((r) => r.id === v.use)
      if (rec !== undefined) { rec.used = true; askWrite(approvalsFile(), items) }
    }
    if (v.kind !== 'ask') return v
    const made = await turnPlatform('POST', '/v1/computer/approvals', { task_ref: run.ref, run_key: run.root, kind: subject.kind, summary: subject.shown.slice(0, 400) })
    if (made.status !== 200 || made.json === null || typeof made.json.id !== 'string') return { kind: 'deny', why: 'failed' }
    items.push({ id: made.json.id, sessionId: run.root, taskId: run.taskId, ref: run.ref, kind: subject.kind, summary: subject.summary.slice(0, 400), key, askedAt: new Date().toISOString(), state: 'pending' })
    askWrite(approvalsFile(), items)
    waited = true
    return { kind: 'deny', why: 'waiting' }
  }).catch(() => ({ kind: 'deny', why: 'failed' }))
  if (decision.kind === 'pass') return null
  if (waited === true) {
    // The run ends here, waiting: its record in the task list says so (so that it is not reported as ended), and the poller starts looking for the answer.
    try { await runs.wait(run.root, true) } catch (e) { /* the call is refused anyway: the next beat shows the run as it is */ }
    approvalPollSoon()
  }
  return { kind: 'deny', reason: askDeny(decision.why) }
}
// What was answered since: asked of the platform while a question of this computer is open (every 5 s), else now and then (every two minutes: a decision whose record is gone is still
// taken off the platform's list). Each answer continues its session once, at most: the record is marked before the message goes, so a crash cannot make an action run twice.
let approvalPollTimer = null
/** How often an open question is looked at, in ms (the test shortens it). Short, because an answer that arrives just as the idle delay runs out must be taken before the computer is put to sleep. */
const approvalPollMs = () => { const v = Number(process.env.KYBERNOS_APPROVAL_POLL_MS); return Number.isFinite(v) && v >= 10 ? v : 5_000 }
/** A computer with no question open looks eight times less often, never more often than every two minutes by default. */
const approvalIdleMs = () => (Number.isFinite(Number(process.env.KYBERNOS_APPROVAL_POLL_MS)) && Number(process.env.KYBERNOS_APPROVAL_POLL_MS) >= 10 ? approvalPollMs() * 8 : 120_000)
const approvalPollSoon = () => {
  if (approvalPollTimer !== null) clearTimeout(approvalPollTimer)
  approvalPollTimer = setTimeout(() => { approvalPollTick().catch(() => null) }, Math.min(2000, approvalPollMs()))
  if (typeof approvalPollTimer.unref === 'function') approvalPollTimer.unref()
}
let approvalPollRunning = false
const approvalPollTick = async () => {
  if (approvalPollRunning === true) return
  approvalPollRunning = true
  let again = approvalIdleMs()
  try {
    if (computerSelf().id !== '') {
      if (askRead(approvalsFile()).some((r) => r.continued !== true)) again = approvalPollMs()
      const got = await turnPlatform('GET', '/v1/computer/approvals/decided')
      if (got.status === 200 && got.json !== null && Array.isArray(got.json.approvals)) {
        // Matched against the volume as it is NOW and under the same lock as a question being put (a person can answer between the platform's reply and the record being written): an answer
        // that matches nothing here is then really one for nothing here. Each record is marked as continued before anything is sent, so a crash cannot make an action run twice.
        const todo = await withApprovals(async (cur) => {
          const out = askToContinue(cur, got.json.approvals)
          for (const t of out) if (t.record !== null) { t.record.state = t.state; t.record.continued = true }
          if (out.some((t) => t.record !== null)) askWrite(approvalsFile(), cur)
          return out
        })
        for (const t of todo) {
          if (t.record !== null) {
            const runs = automationRuns()
            try { if (runs !== null) await runs.wait(t.record.sessionId, false) } catch (e) { /* the run is continued all the same */ }
            await continueRun(t.record.sessionId, askContinuation(t.state, t.record.summary))
          }
          // Taken off the platform's list: the answer was acted on, or there was nothing here to act on.
          await turnPlatform('POST', '/v1/computer/approvals/' + encodeURIComponent(t.id) + '/ack')
        }
      }
    }
  } catch (e) { /* the next tick tries again */ }
  approvalPollRunning = false
  approvalPollTimer = setTimeout(() => { approvalPollTick().catch(() => null) }, again)
  if (typeof approvalPollTimer.unref === 'function') approvalPollTimer.unref()
}
/** One more prompt in the session of a run that waited for its answer; false when the session is not there any more. Its request id starts like a run's own (`kb-task-`): it is the run going on,
 *  not a message of the person's (the core plugin's time box and « when I write » rule tell them apart by that prefix). */
const continueRun = async (sessionId, text) => {
  const sc = hostCtx !== null && hostCtx !== undefined ? hostCtx.get('sessionController') : undefined
  if (sc === undefined || sc === null || typeof sc.prompt !== 'function') return false
  try {
    const ack = await sc.prompt({ requestId: 'kb-task-answer-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8), sessionId, mode: 'queue', content: [{ type: 'text', text: text.slice(0, 4000) }] }, new AbortController().signal)
    return !(ack !== null && typeof ack === 'object' && ack.ok === false)
  } catch (e) { return false }
}
const mountAutomationApprovals = () => {
  // The core plugin asks this before it accepts an automation that asks first, and before it starts one: without this gate, such a run would wait for DSH's own question card, which nobody sees.
  try { globalThis[Symbol.for('kybernos.computerGate')] = () => computerSelf().id !== '' } catch (e) { /* a frozen global: the core plugin refuses such automations */ }
  approvalPollSoon()
}
/**
 * The questions of the Computer use guard (`kybernos-guard`, computer-screen.mjs) about the screen of this computer, where nobody sees the engine's own card. They use the two queues above, so
 * an unanswered one is a refusal. They are put whatever else lets screen calls pass (« Allow for this task », the mandate, an automation that does not ask): those cover the ordinary
 * steps, not a message sent or an order placed. `ask` gives null where the engine's card serves: a chat its person is in front of, unless it is set to never ask.
 */
const publishScreenAsk = (ctx) => {
  const idOf = (exec) => (exec && exec.agent ? exec.agent.id : undefined)
  const ask = async (exec, reason) => {
    const name = String((exec && exec.name) || ''), root = turnRootOf(ctx, idOf(exec))
    // The words of the question are the action: the number of an element changes with each reading, so a yes to the raw call would never be found again by the run that waited for it.
    const subject = { kind: 'other', summary: 'screen: ' + reason.en, shown: 'On the screen: ' + reason.en }
    const said = (no) => { if (no === null) screenYes.add(exec); return no === null ? { ok: true } : { ok: false, reason: no.reason } }
    if (root !== null) return turnStopped.has(root) ? { ok: false, reason: 'The task was stopped. Do nothing more.' } : said(await askInTurn(ctx, exec, root, name, subject))
    const runs = automationRuns(), run = runs === null ? null : runs.of(exec.agent)
    if (run !== null && run !== undefined) return said(await askInRun(runs, run, subject, true))
    if (inAutomationRun(exec.agent)) return { ok: false, reason: 'This automation runs without asking, so this step is not done: it needs the person. Do not try it another way. Say what is done and what is left, and that the automation can be set to ask first.' }
    // A chat its person is in front of. Set to never ask, the engine's card says no by itself: the question is put in our own card (a call shows it too, for a tap). Else the engine's serves.
    const approval = ctx.get('approval')
    if (approval === undefined || approval === null) return null
    const card = await askPerson(ctx, exec, reason)
    return card === null ? { ok: true } : card.kind === 'ask' ? null : { ok: false, reason: card.reason }
  }
  const testRun = (exec) => { const root = turnRootOf(ctx, idOf(exec)); return (root === null || turnStrict.has(root) === false) && (recetteGate.lasts() || mandateStore.covers(String(exec.name))) }
  try { globalThis[Symbol.for('kybernos.screenAsk')] = Object.freeze({ version: 1, here: () => computerSelf().id !== '', ask, testRun }) } catch (e) { /* the guard then refuses what it would ask */ }
}
const toolGate = (ctx) => {
  const cloud = turnGate(ctx)
  const auto = automationGate()
  const native = nativeGate(ctx)
  // On a cloud computer a chat opened there directly runs without our questions. Not while the person is on a call with it: what it sends is read out and waits for their yes, as on their own computer.
  const onCall = (exec) => { try { return globalThis[Symbol.for('kybernos.voiceRequests')]?.busy(chatRootOf(ctx, exec.agent.id, { side: true })) === true } catch (e) { return false } }
  return (exec, next) => (computerSelf().id === '' ? native(exec, next) : cloud(exec, () => auto(exec, () => (onCall(exec) ? native(exec, next) : next()))))
}
/** Stops a chat's turn and its sub-agents' (turn-stop.mjs), for a voice call's « stop » (kybernos-call). */
const publishTurnStop = (ctx) => {
  try { globalThis[Symbol.for('kybernos.turns')] = Object.freeze({ version: 1, stop: (sessionId) => stopTurn({ sc: ctx.get('sessionController'), sessions: ctx.get('sessions'), sessionId }) }) } catch (e) { /* a call then cannot stop the work by voice */ }
}
/** Says to another bundle whether a chat waits on one of those questions (`kybernos-door`: the engine does not list them among a session's pending cards). `held` and `answer` are for a voice call
 *  (kybernos-call): the question is read out and the person's own yes, for what may be allowed by voice, answers it like a tap. */
const publishPendingAsks = () => {
  try { globalThis[Symbol.for('kybernos.connectorAsks')] = Object.freeze({ version: 1, waits: (sessionId) => connectorAsks.waits(sessionId), held: (sessionId) => connectorAsks.held(sessionId), answer: (id, answer) => connectorAsks.answer(id, answer) }) } catch (e) { /* the reader then sees the engine's own cards only */ }
}
// An AI Agent Team's automation (2026-12-09, docs/dev/cloud-team-automations.md): the core plugin starts a run of a published automation that names a team through
// `Symbol.for('kybernos.teamRuns')`. The team must be on this computer (its pack came in a job of its own, runner.mjs `installJobOf`). The run's lead session is then a team run: the lead
// is told the roles, every session of it gets the lean list of tools, its steps and what each role used are noted as a mission's are, its questions name the role, and only what leaves
// the computer asks (the mission's rule, which the person chose for a team: `doorAsks`). What it writes in its `out` folder, and its answer, go back to the person (the reporter).
const teamRuns = new Set()
const teamRunOutDir = (sessionId) => join(dshHome(), 'automation-runs', sessionId, 'out')
const teamHeld = (team) => {
  try {
    if (team === null || typeof team !== 'object' || !TEAM_ID.test(String(team.id)) || !/^[0-9a-f]{64}$/u.test(String(team.hash))) return false
    return readFileSync(join(dshHome(), 'kybers', String(team.id), '.kybernos-pack'), 'utf8').trim() === String(team.hash)
  } catch (e) { return false }
}
const teamRunBegin = async ({ sessionId, team }) => {
  if (computerSelf().id === '') return { ok: false, error: 'not_a_computer' }
  if (typeof sessionId !== 'string' || /^[A-Za-z0-9_-]{1,80}$/u.test(sessionId) === false) return { ok: false, error: 'invalid_session' }
  if (teamHeld(team) !== true) return { ok: false, error: 'team_missing' }
  let def
  try { def = readTeam(readFileSync(join(dshHome(), 'kybers', String(team.id), 'kyber.yml'), 'utf8')) } catch (e) { return { ok: false, error: 'team_missing' } }
  const out = teamRunOutDir(sessionId)
  try { mkdirSync(out, { recursive: true }) } catch (e) { return { ok: false, error: 'no_out_folder' } }
  teamRuns.add(sessionId)
  if (teamRuns.size > 200) { const old = teamRuns.values().next().value; teamRuns.delete(old); turnSteps.delete(old) }
  turnSteps.set(sessionId, createStepLog())
  if (hostCtx !== null && hostCtx !== undefined) leanTeamLead(hostCtx, sessionId)
  else teamMissions.add(sessionId)
  const lines = leadLines({ home: dshHome(), id: String(team.id), name: def.name || String(team.id), roles: cloudRoles(def.roles) })
  lines.push('This is a run of an automation: nobody is reading as it runs. Any file you make for the person (a report, a table, a picture) MUST be written in ' + out + ': what is in that folder, and your answer, are sent back to their Kybernos after the run (at most 20 files, 25 MB each, never a secret). Name the files in your answer.')
  return { ok: true, lines }
}
/** The root of a team run an agent belongs to (itself or a session below it), or null. */
const teamRunRootOf = (ctx, id) => (teamRuns.size === 0 ? null : turnRootOf(ctx, id, teamRuns))
const publishTeamRuns = () => {
  try { globalThis[Symbol.for('kybernos.teamRuns')] = Object.freeze({ version: 1, held: teamHeld, begin: teamRunBegin }) } catch (e) { /* the core plugin then refuses a team's automation */ }
}
// An AI Agent Team's mission (tokens, 2026-12-09): its lead and its roles are offered a lean list of tools (team-tools.mjs), since every model call carries every tool's description.
// The lead's session is known when the runner starts the turn (`team: true`); a role is an agent whose parent session belongs to such a turn, made lean when it is created, before its first call.
const teamMissions = new Set()
const leanAgents = new WeakSet()
const leanTools = (agent, member) => {
  if (agent === null || agent === undefined || leanAgents.has(agent)) return 0
  const tools = agent.ctx !== null && agent.ctx !== undefined ? agent.ctx.tools : undefined
  if (tools === undefined || tools === null || typeof tools.restrict !== 'function' || typeof tools.definitions !== 'function') return 0
  leanAgents.add(agent)
  const deny = teamDeny(tools.definitions(agent).map((d) => (d !== null && typeof d === 'object' ? d.name : '')), { member })
  if (deny.length === 0) return 0
  try { tools.restrict({ deny }); return deny.length } catch (e) { /* a name the engine will not restrict here (a tool of the agent's own scope): one by one */ }
  let n = 0
  for (const name of deny) { try { tools.restrict({ deny: [name] }); n += 1 } catch (e) { /* that one stays */ } }
  return n
}
const leanTeamLead = (ctx, sessionId) => {
  try {
    teamMissions.add(sessionId)
    if (teamMissions.size > 200) teamMissions.delete(teamMissions.values().next().value)
    const agents = ctx.get('agents')
    if (agents !== undefined && agents !== null && typeof agents.get === 'function') leanTools(agents.get(sessionId), false)
  } catch (e) { /* the full list then: more tokens, same work */ }
}
const mountTeamTools = (ctx) => {
  ctx.on('agent/created', ({ agent }) => {
    try {
      if (computerSelf().id === '' || agent === null || agent === undefined || typeof agent.id !== 'string') return
      if (teamMissions.has(agent.id)) { leanTools(agent, false); return }
      const parent = agent.session && agent.session.header ? agent.session.header.parentSession : undefined
      const root = typeof parent === 'string' && parent !== '' ? (turnRootOf(ctx, parent) ?? teamRunRootOf(ctx, parent)) : null
      if (root !== null && teamMissions.has(root)) leanTools(agent, true)
    } catch (e) { /* the full list then */ }
  })
}
// What each session of a turn used (step 4): its model and its tokens, read from its own events as they are written, so the runner can say at the end what each role of a team used.
const mountTurnUsage = (ctx) => {
  ctx.on('session/event', (session, event) => {
    try {
      if (computerSelf().id === '' || session === null || session === undefined || event === null || typeof event !== 'object') return
      if (event.type !== 'assistant/message' && event.type !== 'request/context') return
      const root = turnRootOf(ctx, session.id) ?? teamRunRootOf(ctx, session.id)
      if (root === null) return
      let log = turnSteps.get(root)
      if (log === undefined) { log = createStepLog(); turnSteps.set(root, log) }
      const d = event.data !== null && typeof event.data === 'object' ? event.data : {}
      if (event.type === 'request/context') { log.usage(session.id, root, { model: typeof d.model === 'string' ? d.model : '' }); return }
      const u = d.usage !== null && typeof d.usage === 'object' ? d.usage : null
      if (u === null) return
      const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0)
      log.usage(session.id, root, { tokens: n(u.inputTokens) + n(u.outputTokens) + n(u.cacheReadTokens) + n(u.cacheWriteTokens) })
    } catch (e) { /* only a help */ }
  })
}
// What the person lets each AI agent do (agent-limits.mjs): asked before every tool call, after the approval doors and before the gates of the chat itself.
const limitsFile = (name) => jsonFile(() => join(dshHome(), 'kybernos', name))
const agentLimits = createAgentLimits({ files: { limits: limitsFile('agent-limits.json'), spend: limitsFile('agent-spend.json') } })
let limitsHost = null
// Who used which model, for the page « Usage » (answer-ledger.mjs).
const answers = createAnswerLedger({ file: limitsFile('answer-ledger.json') })
const noteAnswer = (ctx, session, event) => {
  const u = event?.type === 'assistant/message' ? event.data?.usage : null
  if (u === null || u === undefined || typeof u !== 'object' || typeof session?.id !== 'string') return
  const from = event.data.message?.source ?? {}
  const price = globalThis[Symbol.for('kybernos.usdOf')]
  let usd = null
  try { usd = typeof price === 'function' ? price(from.provider, from.model, { input: u.inputTokens || 0, output: u.outputTokens || 0, cacheRead: u.cacheReadTokens || 0, cacheWrite: u.cacheWriteTokens || 0 }) : null } catch (e) { usd = null }
  answers.note({ chat: chatRootOf(ctx, session.id), agent: limitsHost.agentsOf(session.id)[0], provider: from.provider, model: from.model, usage: u, usd })
}
const mountAgentLimits = (ctx) => {
  const sessions = () => ctx.get('sessions')
  const teams = () => globalThis[Symbol.for('kybernos.agentTeams')]
  const agent = (id) => ctx.get('agents')?.get?.(id)
  limitsHost = createLimitsHost({
    limits: agentLimits,
    log: limitsFile('agent-stops.json'),
    session: (id) => sessions()?.get?.(id),
    sessions: () => { const all = sessions()?.list?.(); return (Array.isArray(all) ? all : []).map((x) => x?.id ?? x?.header?.id).filter((id) => typeof id === 'string') },
    nameOf: (a) => memberNameOf(ctx, a),
    agent,
    teams: () => (teams()?.list?.() ?? []).map((t) => ({ id: t.id, name: t.name, roles: Array.isArray(t.roles) ? t.roles : [] })),
    active: (chat) => activeKybersOf(chat),
    connected: (id) => globalThis[Symbol.for('kybernos.connect')]?.agentOfSession?.(id) ?? null,
    safe: isSafeReadTool,
    shown: (exec) => turnApprovalSubject(exec).shown.slice(0, 500),
    asksItself: (exec) => (ORDINARY_ASK_TOOLS.has(exec.name) || connections.bridgedKind(String(exec.name)) === 'ask') && !inAutomationRun(exec.agent) && computerSelf().id === '',
    // Without the engine's cards the question is ours: it waits in « To approve ».
    policy: (exec) => { const approval = ctx.get('approval'); return approval === undefined || approval === null ? 'never' : approvalPolicyOf(approval, exec) },
    ask: ({ exec, text, agent: who, turn }) => connectorAsks.ask({ sessionId: chatRootOf(ctx, exec.agent.id), text, signal: exec.signal, turn, agent: who, call: { tool: exec.name, arguments: exec.arguments, sessionId: exec.agent.id } }),
    price: (provider, model, usage) => { const f = globalThis[Symbol.for('kybernos.usdOf')]; return typeof f === 'function' ? f(provider, model, usage) : null },
    stop: (sessionId) => stopWorker({ sc: ctx.get('sessionController'), sessions: sessions(), sessionId, agent }),
  })
  ctx.on('tools/result', (exec) => { try { limitsHost.result(exec) } catch (e) { /* the call is not held up by this */ } })
  ctx.on('session/event', (session, event) => { try { limitsHost.event(session, event) } catch (e) { /* the answer is not held up by this */ } })
  ctx.on('session/event', (session, event) => { try { noteAnswer(ctx, session, event) } catch (e) { /* the answer is not held up by this */ } })
  try { globalThis[LIMITS_SEAM] = limitsHost.seam } catch (e) { /* the other bundles then start an agent as before: its tools are still held here */ }
  return limitsHost.gate
}
// What the person lets their agents do with each app and tool (app-rules.mjs, the module « Apps »): asked after the limits of the agent, before the gates of the chat itself; it also keeps what was used.
const appRules = createAppRules({ files: { rules: limitsFile('app-rules.json'), calls: limitsFile('app-calls.json') } })
const appNames = () => globalThis[Symbol.for('kybernos.appNames')] ?? {}
const mountAppRules = (ctx) => {
  const teams = () => globalThis[Symbol.for('kybernos.agentTeams')]?.list?.() ?? []
  const asksNext = (exec) => !inAutomationRun(exec.agent) && computerSelf().id === ''
  const host = createAppGate({
    rules: appRules,
    names: appNames,
    safe: isSafeReadTool,
    agentsOf: (id) => limitsHost.agentsOf(id),
    nameOf: (id) => { try { return teams().find((t) => t.id === id)?.name ?? id } catch (e) { return id } },
    titleOf: (key) => { const v = appRules.view(); const id = key.split(':').pop(); return v.apps[key]?.title ?? (key === 'web' ? 'Web Search' : id.charAt(0).toUpperCase() + id.slice(1)) },
    shown: (exec) => turnApprovalSubject(exec).shown.slice(0, 500),
    // A connected app's action is asked about by the chat's own gate, unless the server says it only reads: then the rule asks.
    asksItself: async (exec) => asksNext(exec) && (exec.name === 'connections_execute' ? await doorRead(exec) !== true : connections.bridgedKind(String(exec.name)) === 'ask'),
    policy: (exec) => { const approval = ctx.get('approval'); return approval === undefined || approval === null ? 'never' : approvalPolicyOf(approval, exec) },
    ask: ({ exec, text, agent, turn }) => connectorAsks.ask({ sessionId: chatRootOf(ctx, exec.agent.id), text, signal: exec.signal, turn, agent, call: { tool: exec.name, arguments: exec.arguments, sessionId: exec.agent.id } }),
  })
  // For the list of an MCP server's actions (kybernos-composio): does this one change something, as the rule counts it.
  const writes = (tool) => usesOf(String(tool), {}, { names: appNames(), safe: isSafeReadTool })[0]?.write === true
  globalThis[Symbol.for('kybernos.actionWrites')] = writes
  ctx.effect?.(() => () => { if (globalThis[Symbol.for('kybernos.actionWrites')] === writes) delete globalThis[Symbol.for('kybernos.actionWrites')] }, 'kybernos-cloud: which actions change something')
  ctx.on('tools/result', (exec, result) => { try { host.result(exec, result) } catch (e) { /* the call is not held up by this */ } })
  ctx.on('session/event', (session, event) => { try { host.event(session, event) } catch (e) { /* the answer is not held up by this */ } })
  return host.gate
}
// Kaby's work never reaches the answer of an approval (the routes, the device token, the session secret): only the person's tap on the card does
// (approval-guard.mjs, recette UC-08). It is asked first, on every computer and in every chat, before the turn gate.
const mountTurnGate = (ctx) => {
  const approvals = approvalDoorGate()
  const gate = toolGate(ctx)
  const limited = mountAgentLimits(ctx)
  const ruled = mountAppRules(ctx)
  // The machine limits of the agent (agent-machines.mjs): after its pause, rules and monthly budget, so those stay the first word.
  const machines = createAgentMachines({
    home: () => dshHome(),
    agentsOf: (id) => (limitsHost === null ? [] : limitsHost.agentsOf(id)),
    onStop: id => limitsHost?.machineStop(id),
    teamFile: id => globalThis[Symbol.for('kybernos.agentTeams')]?.resolve?.(id)?.file,
    chatOf: (exec) => targetSessionOfExec(exec),
    cloudComputerOf: (chat) => {
      const target = currentComputerChoice(chat).target
      if (target === null || computersAnswer.body === null || !Array.isArray(computersAnswer.body.computers) || Date.now() - computersAnswer.at > 8000 || computersAnswer.token !== readState().token) return null
      return computersAnswer.body.computers.find((computer) => computer.id === target.computer_id) || null
    },
  })
  ctx.on('tools/pre-execute', (exec, next) => approvals(exec, () => limited(exec, () => machines.gate(exec, () => ruled(exec, () => gate(exec, next))))))
  // A role on « Mon GPU » is also a graphics card: the same policy refuses that model call for the agent.
  ctx.on('agent/pre-step', async (payload, next) => {
    try {
      const id = payload?.agent?.session?.id
      const sel = payload?.agent?.model !== undefined && typeof payload.agent.model.current === 'function' ? payload.agent.model.current() : null
      if (sel !== null && typeof sel === 'object' && sel.provider === GPU_ROUTE) {
        const refused = machines.modelRefusal(id)
        if (refused !== null) throw new Error(refused)
      }
    } catch (e) { if (e instanceof Error && e.message.startsWith('NOT DONE.')) throw e }
    return next()
  })
  mountUntrusted(ctx)
  mountTurnUsage(ctx)
  mountTeamTools(ctx)
  publishTeamRuns()
  publishPendingAsks()
  mountApprovalsThread(ctx)
  publishTurnStop(ctx)
  publishScreenAsk(ctx)
}
const turnStart = async (req, body) => {
  if (turnAuthorized(req) !== true) return { ok: false, error: 'unavailable' }
  const prompt = body !== null && typeof body === 'object' && typeof body.prompt === 'string' ? body.prompt.trim() : ''
  if (prompt === '') return { ok: false, error: 'a prompt is expected' }
  const sc = hostCtx !== null && hostCtx !== undefined ? hostCtx.get('sessionController') : undefined
  if (sc === undefined || sc === null || typeof sc.create !== 'function' || typeof sc.prompt !== 'function') return { ok: false, error: 'sessions_unavailable' }
  const unwrap = (res) => {
    if (res === null || typeof res !== 'object') return null
    if (res.ok === false) throw new Error(res.error !== null && res.error !== undefined && res.error.message !== undefined ? String(res.error.message) : 'refused')
    const v = res.value !== undefined && res.value !== null ? res.value : res
    return typeof v.sessionId === 'string' ? v.sessionId : null
  }
  const sessionId = unwrap(await sc.create({}))
  if (sessionId === null) return { ok: false, error: 'no_session' }
  // Known to the gate BEFORE the prompt is queued: the first tool call must already find it gated.
  rememberTurnSession(sessionId, body.jobId, Number(body.budgetMs), body.strict === true)
  // A team's mission: the lead gets the lean list of tools before its first call, and so will its roles (mountTeamTools).
  if (body.team === true && hostCtx !== null && hostCtx !== undefined) leanTeamLead(hostCtx, sessionId)
  // The model the platform chose for this task (the job's own, e.g. the free model of a page asked with no credit left, recette 2026-12-10 W.24): the turn runs on it through the
  // platform's route, not on the computer's default. A model the engine will not select leaves the default, and the platform's refusal of that one says why.
  if (typeof body.model === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/u.test(body.model) && typeof sc.selectModel === 'function') {
    try { await sc.selectModel({ sessionId, provider: PROVIDER_ID, model: body.model }) } catch (e) { /* the default then */ }
  }
  // Where the message came from, as the runner knows it (a closed word, for the journal); anything else is a phone.
  turnChannels.set(sessionId, typeof body.channel === 'string' && /^[a-z]{2,20}$/u.test(body.channel) ? body.channel : 'phone')
  // Lets the session settle before the turn is assembled, as an automation's fire does.
  await new Promise((resolve) => setTimeout(resolve, 750))
  const controller = new AbortController()
  const ack = await sc.prompt({
    requestId: 'kb-turn-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
    sessionId,
    mode: 'queue',
    content: [{ type: 'text', text: prompt.slice(0, 100000) }],
  }, controller.signal)
  if (ack !== null && typeof ack === 'object' && ack.ok === false) return { ok: false, error: 'prompt_refused' }
  return { ok: true, sessionId }
}
// One more prompt in a session this route made: the runner asks for the words when a turn ended without any.
const turnContinue = async (req, body) => {
  if (turnAuthorized(req) !== true) return { ok: false, error: 'unavailable' }
  const sessionId = body !== null && typeof body === 'object' && typeof body.sessionId === 'string' ? body.sessionId : ''
  const prompt = body !== null && typeof body === 'object' && typeof body.prompt === 'string' ? body.prompt.trim() : ''
  if (turnSessions.has(sessionId) !== true || prompt === '') return { ok: false, error: 'unknown_session' }
  if (turnStopped.has(sessionId)) return { ok: false, error: 'stopped' }
  const sc = hostCtx !== null && hostCtx !== undefined ? hostCtx.get('sessionController') : undefined
  if (sc === undefined || sc === null || typeof sc.prompt !== 'function') return { ok: false, error: 'sessions_unavailable' }
  const controller = new AbortController()
  const ack = await sc.prompt({
    requestId: 'kb-turn-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
    sessionId,
    mode: 'queue',
    content: [{ type: 'text', text: prompt.slice(0, 4000) }],
  }, controller.signal)
  if (ack !== null && typeof ack === 'object' && ack.ok === false) return { ok: false, error: 'prompt_refused' }
  return { ok: true }
}

/**
 * Stops a turn for real (docs/dev/task-contract.md § 8): the session this route's own `turn` made and every sub-agent session below it are cancelled, what waits in their queues is removed,
 * and the turn is remembered as stopped. The runner calls it when the platform cancels the task, when the turn runs out of time and when its lease is lost; it is safe to call again.
 */
const turnStop = async (req, body) => {
  if (turnAuthorized(req) !== true) return { ok: false, error: 'unavailable' }
  const sessionId = body !== null && typeof body === 'object' && typeof body.sessionId === 'string' ? body.sessionId : ''
  if (turnSessions.has(sessionId) !== true) return { ok: false, error: 'unknown_session' }
  // Marked first: from this moment the gate refuses the turn's calls, even if the cancel below takes a moment to land.
  turnStopped.add(sessionId)
  const sc = hostCtx !== null && hostCtx !== undefined ? hostCtx.get('sessionController') : undefined
  const sessions = hostCtx !== null && hostCtx !== undefined ? hostCtx.get('sessions') : undefined
  return stopTurn({ sc, sessions, sessionId })
}

/**
 * The Journal of a turn as a page behind a link that expires (kyby-journal-link.mjs): the runner asks for it once the turn is done and hands the link to the platform with the answer, so that the
 * assistant who relayed the task can give the person the whole story of the work. Only a session this route's own `turn` made (like `continue`), and the page is built by the plugin that reads the chat
 * (`/kybernos/journal/page`, asked over loopback as the person's own page asks). Nothing here changes anything: a refusal or a failure is a short code and the answer goes on without a link.
 */
const turnJournal = async (req, body) => {
  if (turnAuthorized(req) !== true) return { ok: false, error: 'unavailable' }
  let sessionId = body !== null && typeof body === 'object' && typeof body.sessionId === 'string' ? body.sessionId : ''
  // By the TASK's id (a new link asked for hours later, by the assistant that relayed it): the session it ran in, from the file the `turn` route wrote. Never a session this route did not make.
  const byTask = sessionId === '' && body !== null && typeof body === 'object' && typeof body.jobId === 'string'
  if (byTask) sessionId = doorSessions.sessionOf(body.jobId) || ''
  if (sessionId === '' || (byTask !== true && turnSessions.has(sessionId) !== true)) return { ok: false, error: 'unknown_session' }
  const port = req !== null && req !== undefined && req.socket !== null && req.socket !== undefined && typeof req.socket.localPort === 'number' ? req.socket.localPort : 0
  if (port === 0) return { ok: false, error: 'no_port' }
  const home = dshHome()
  return makeJournalLink({ port, sessionId, computerToken: computerSelf().token, secret: lireSecretSession(home), dir: pagesDir(home), lang: body.lang })
}
const turnAnswer = async (req, body) => {
  if (turnAuthorized(req) !== true) return { ok: false, error: 'unavailable' }
  const sessionId = body !== null && typeof body === 'object' && typeof body.sessionId === 'string' ? body.sessionId : ''
  if (/^[A-Za-z0-9_-]{1,80}$/.test(sessionId) === false) return { ok: false, error: 'a session id is expected' }
  // `steps`: the lines of work noted so far from number `since` on, read from memory (the runner asks every few seconds while the turn runs; the session's own events are not read).
  if (body.steps === true) {
    if (turnSessions.has(sessionId) !== true && teamRuns.has(sessionId) !== true) return { ok: false, error: 'unknown_session' }
    const log = turnSteps.get(sessionId)
    const got = log === undefined ? { steps: [], total: 0, dropped: 0 } : log.since(Number(body.since))
    return { ok: true, steps: got.steps, total: got.total, dropped: got.dropped, roles: log === undefined ? [] : log.roles() }
  }
  const persistence = hostCtx !== null && hostCtx !== undefined ? hostCtx.get('sessionPersistence') : undefined
  if (persistence === undefined || persistence === null || typeof persistence.open !== 'function') return { ok: false, error: 'persistence_unavailable' }
  let events = []
  const handle = await persistence.open(sessionId, 'read')
  try {
    const read = await handle.read()
    events = read !== null && read !== undefined && Array.isArray(read.events) === true ? read.events : []
  } finally {
    try { if (handle !== null && handle !== undefined && typeof handle.close === 'function') await handle.close() } catch (e) { /* already closed */ }
  }
  let text = ''
  let tools = 0
  // What ended a turn that has no words, as a code: the type of the last event that says an error, and its `code` when it has one that is a code. Never a message (a message may carry the
  // person's words or a provider's): the runner passes this to the platform as the reason of a failed turn, where an owner can read it.
  let failure = ''
  let lastBlocks = ''
  // The answer is the last RUN of messages that have words: the ones that follow each other with no tool call between them. A sub-agent that finishes after the answer was written sends a notice, and
  // the model's one line about it (« the writer has finished, its output is above ») is a second message with words in the same run: taking only that one returned an answer that pointed at
  // nothing (measured through the MCP door, 2026-11-20). A message with words, then a tool call, then another message with words is still only the last of them, as before.
  let run = []
  let brokenByTool = false
  // A model that could not be reached: the engine logs each retry as `llm/retry` with the failure's code (RATE_LIMIT, SERVER, TIMEOUT, TRANSPORT, EMPTY_RESPONSE). The last cause, when the model
  // never answered after it, is the reason of the turn. `model_429` is the code the platform's door already reads as « busy ».
  let modelFailure = ''
  const MODEL_FAILURES = { rate_limit: 'model_429', server: 'model_server', timeout: 'model_timeout', transport: 'model_transport', empty_response: 'model_empty' }
  const codeOf = (v) => (typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,60}$/.test(v) ? v.toLowerCase() : '')
  for (const ev of events) {
    if (ev === null || ev === undefined) continue
    if (typeof ev.type === 'string' && ev.type.startsWith('tool/')) { tools += 1; brokenByTool = true }
    if (ev.type === 'llm/retry') {
      const f = ev.data !== null && ev.data !== undefined && typeof ev.data === 'object' ? ev.data.failure : null
      modelFailure = MODEL_FAILURES[codeOf(f !== null && f !== undefined && typeof f === 'object' ? f.code : '')] || 'model_error'
      continue
    }
    if (typeof ev.type === 'string' && /error|fail|refus/i.test(ev.type)) {
      const data = ev.data !== null && ev.data !== undefined && typeof ev.data === 'object' ? ev.data : {}
      failure = [codeOf(ev.type.replace(/[\/]/g, '_')), codeOf(data.code)].filter((x) => x !== '').join('.').slice(0, 80)
    }
    if (ev.type !== 'assistant/message') continue
    const message = ev.data !== null && ev.data !== undefined && typeof ev.data === 'object' ? ev.data.message : null
    if (message === null || message === undefined || Array.isArray(message.content) !== true) continue
    modelFailure = ''
    const parts = []
    const kinds = []
    for (const block of message.content) {
      if (block !== null && block !== undefined && typeof block.type === 'string' && kinds.length < 6) kinds.push(codeOf(block.type.replace(/[\\/]/g, '_')))
      if (block !== null && block !== undefined && block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
    }
    lastBlocks = kinds.filter((k) => k !== '').join('-')
    // The last run of messages that have words is the answer: a message that only called a tool has none.
    if (parts.join('').trim() !== '') {
      if (brokenByTool === true) { run = []; brokenByTool = false }
      run.push(parts.join('\n'))
      text = run.join('\n\n')
    }
    if (message.content.some((block) => block !== null && block !== undefined && typeof block.type === 'string' && /^tool/i.test(block.type))) brokenByTool = true
  }
  if (text === '' && modelFailure !== '') return { ok: true, text, tools, failure: modelFailure }
  // No error event: how the session ended, by the type of its last event (`ended_turn_end`), so that « no words » is never a mystery.
  if (text === '' && failure === '' && events.length > 0) {
    const last = events[events.length - 1]
    const kind = last !== null && last !== undefined && typeof last.type === 'string' ? codeOf(last.type.replace(/[\\/]/g, '_')) : ''
    failure = kind === '' ? '' : ('ended_' + kind).slice(0, 80)
  }
  // What the last message of the model was made of (`thinking`, `tool_use`, `text`): types only, so that an answer with no words says whether the model only thought or only called a tool.
  if (text === '' && lastBlocks !== '') failure = (failure + '.b_' + lastBlocks).replace(/^\./, '').slice(0, 90)
  return { ok: true, text, tools, ...(text === '' && failure !== '' ? { failure } : {}) }
}

// ── The Kyber tab's data (ADR 0053 § 14): where the person's assistant answers, and the computer it works on ───
// Read-only, from the active server with the account's token: the Telegram door's state (`GET /v1/me/telegram`) and the person's `Home` computer in their personal workspace. A device
// cannot link or unlink a chat (the server asks for a signed-in session): this route only says what is, and the tab sends the person to the bot and to their account page for the rest.
const kybyChosen = { at: 0, token: '', server: '', id: null, status: 0 }
const kyberRoute = async () => {
  const state = readState()
  if (!isConnected(state)) return { ok: true, connected: false }
  const get = (p) => apiCall(p, { method: 'GET', token: state.token, timeoutMs: 15000 })
  // The computer the person linked to their assistant (`GET /v1/me/kyby`, null = the default Home): read at most once a minute, an older server has none. Its status is kept
  // too: a 404 there is how a server older than the pairing routes (PR #230) shows, and the tile says so instead of offering a switch that cannot work.
  const chosen = async () => {
    const serverId = server().profile.id
    if (kybyChosen.token === state.token && kybyChosen.server === serverId && Date.now() - kybyChosen.at < 60000) return { id: kybyChosen.id, status: kybyChosen.status }
    const r = await get('/v1/me/kyby')
    const id = r.status === 200 && r.body !== null && typeof r.body === 'object' && typeof r.body.computer_id === 'string' ? r.body.computer_id : null
    kybyChosen.at = r.status === 200 || r.status === 404 ? Date.now() : 0
    kybyChosen.token = state.token
    kybyChosen.server = serverId
    kybyChosen.id = id
    kybyChosen.status = r.status
    return { id, status: r.status }
  }
  const [tg, wa, ws, kyby0] = await Promise.all([get('/v1/me/telegram'), get('/v1/me/whatsapp'), get('/v1/workspaces'), chosen()])
  const pick = kyby0.id
  const list = ws.status === 200 && ws.body !== null && Array.isArray(ws.body.workspaces) ? ws.body.workspaces : []
  const personal = list.find((w) => w !== null && typeof w === 'object' && w.personal === true)
  let home = null
  let computers = []
  if (personal !== undefined && typeof personal.id === 'string') {
    const c = await get('/v1/workspaces/' + encodeURIComponent(personal.id) + '/computers')
    const rows = c.status === 200 && c.body !== null && Array.isArray(c.body.computers) ? c.body.computers : []
    const cloud = rows.filter((r) => r !== null && typeof r === 'object' && typeof r.id === 'string' && (r.kind === undefined || r.kind === 'cloud'))
    computers = cloud.map((r) => ({ id: r.id, name: String(r.name || '').slice(0, 60), state: String(r.state || '') }))
    const found = (pick !== null ? rows.find((r) => r !== null && typeof r === 'object' && r.id === pick) : undefined)
      || rows.find((r) => r !== null && typeof r === 'object' && String(r.name).toLowerCase() === 'home')
    if (found !== undefined) {
      home = {
        id: String(found.id || ''),
        name: String(found.name || '').slice(0, 60),
        state: String(found.state || ''),
        desired: String(found.desired || ''),
        mode: String(found.mode || ''),
        region: String(found.region || ''),
        last_active_at: typeof found.last_active_at === 'string' ? found.last_active_at : null,
        version: typeof found.reported_version === 'string' ? found.reported_version : null,
        network: found.network !== null && typeof found.network === 'object' ? String(found.network.mode || '') : '',
        // Why it does not run when it should (hours used up, a budget, a guard…): the card says it instead of offering a wake that is refused.
        paused_reason: typeof found.paused_reason === 'string' ? found.paused_reason : null,
        // Whether this plan lets the person wake it, put it to sleep and open it by hand. Absent (an older server): the buttons stay, as before.
        manual_control: found.manual_control === false ? false : true,
      }
    }
  }
  const t = tg.status === 200 && tg.body !== null && typeof tg.body === 'object' ? tg.body : null
  // WhatsApp, the beta bridge (ADR 0053 § 13.8): the same shape as Telegram's, plus whether a bridge is open right now; a server with no such door says nothing of it.
  const w = wa.status === 200 && wa.body !== null && typeof wa.body === 'object' ? wa.body : null
  return {
    ok: true,
    connected: true,
    telegram: t === null ? null : {
      configured: t.configured === true,
      enabled: t.enabled === true,
      bot: typeof t.bot_username === 'string' ? t.bot_username : null,
      linked: t.linked !== null && typeof t.linked === 'object'
        ? { display: String(t.linked.display || ''), linked_at: String(t.linked.linked_at || ''), paused: t.linked.paused === true, blocked: t.linked.blocked === true }
        : null,
    },
    whatsapp: w === null ? null : {
      configured: w.configured === true,
      enabled: w.enabled === true,
      available: w.available === true,
      linked: w.linked !== null && typeof w.linked === 'object'
        ? { display: String(w.linked.display || ''), linked_at: String(w.linked.linked_at || ''), paused: w.linked.paused === true, blocked: w.linked.blocked === true }
        : null,
    },
    computers,
    home,
    // Which server this is (the footer's helper: its label, its host, whether the registry names another to switch to) and whether it has the pairing routes:
    // the tile says what to do when it has no bot, or is too old for them, instead of showing a switch that cannot work.
    server: serverIdentity(),
    pairing: pairingSupport(tg.status, kyby0.status),
  }
}

// ── The Home computer's three actions: wake, put to sleep, open (ADR 0052 § 13: POST …/computers/{id}/resume | suspend | ticket) ──
// The page never names a computer: this finds the person's own Home computer in their personal space, every time, and acts on
// THAT. Reversible (a wake and a sleep) or read-only (a single-use link), so no confirmation body; the strict same-origin guard
// of the turn routes still applies. The server decides who may (its own refusals are passed on as short codes, never as text).
const COMPUTER_VERBS = { resume: 'resume', suspend: 'suspend', open: 'ticket' }
const COMPUTER_REFUSALS = ['always_on', 'run_hours_exhausted', 'computer_deleting', 'computers_off_for_workspace', 'not_allowed_to_open', 'computer_not_ready', 'owner_left', 'rate_limited']
const findHomeComputer = async (state) => {
  const get = (p) => apiCall(p, { method: 'GET', token: state.token, timeoutMs: 15000 })
  const ws = await get('/v1/workspaces')
  // Status 0 is the network: a server that did not answer says nothing about whether the computer exists.
  if (ws.status === 0) return { unreachable: true }
  const list = ws.status === 200 && ws.body !== null && Array.isArray(ws.body.workspaces) ? ws.body.workspaces : []
  const personal = list.find((w) => w !== null && typeof w === 'object' && w.personal === true && typeof w.id === 'string')
  if (personal === undefined) return null
  const c = await get('/v1/workspaces/' + encodeURIComponent(personal.id) + '/computers')
  if (c.status === 0) return { unreachable: true }
  const rows = c.status === 200 && c.body !== null && Array.isArray(c.body.computers) ? c.body.computers : []
  const found = rows.find((r) => r !== null && typeof r === 'object' && String(r.name).toLowerCase() === 'home' && typeof r.id === 'string')
  return found === undefined ? null : { workspaceId: personal.id, computer: found }
}
/** The address of the ticket: https, no credentials, and the host the server itself names for THIS computer — never another. */
const ticketAddress = (body, computer) => {
  const raw = body !== null && typeof body === 'object' && typeof body.url === 'string' ? body.url : ''
  const want = typeof computer.origin_host === 'string' ? computer.origin_host.trim().toLowerCase() : ''
  if (raw === '' || want === '') return null
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:' || u.username !== '' || u.password !== '' || u.hostname.toLowerCase() !== want) return null
    return u.toString()
  } catch (e) { return null }
}
const computerAction = async (verb) => {
  if (Object.prototype.hasOwnProperty.call(COMPUTER_VERBS, verb) !== true) return { ok: false, error: 'unknown_action' }
  const state = readState()
  if (!isConnected(state)) return { ok: false, error: 'not_connected' }
  const home = await findHomeComputer(state)
  if (home === null) return { ok: false, error: 'no_computer' }
  if (home.unreachable === true) return { ok: false, error: 'server_unreachable' }
  const path = '/v1/workspaces/' + encodeURIComponent(home.workspaceId) + '/computers/' + encodeURIComponent(home.computer.id) + '/' + COMPUTER_VERBS[verb]
  const res = await apiCall(path, { method: 'POST', token: state.token, body: {}, timeoutMs: 25000 })
  if (res.status !== 200) {
    const code = res.body !== null && typeof res.body === 'object' && typeof res.body.error === 'string' ? res.body.error : ''
    return { ok: false, error: COMPUTER_REFUSALS.indexOf(code) >= 0 ? code : 'refused', status: res.status }
  }
  if (verb === 'open') {
    const url = ticketAddress(res.body, home.computer)
    return url === null ? { ok: false, error: 'refused' } : { ok: true, url }
  }
  const c = res.body !== null && typeof res.body === 'object' && res.body.computer !== null && typeof res.body.computer === 'object' ? res.body.computer : {}
  return { ok: true, state: String(c.state || ''), desired: String(c.desired || '') }
}

// ── Updating THIS cloud computer (computer-update.mjs; ADR 0052, addendum 2026-11-21) ─────────────────────────────────────────────────
const computerUpdate = createComputerUpdate({ computerSelf, apiCall })

// The person's cloud computers and how loaded each one is, for the strip on the Automations page (read-only). The list is the personal space's, as the
// Home actions above; the load of each is what the computer said in its last beat (computers-view.mjs cuts the rows down to a closed set of fields).
// One answer is shared for 8 seconds, the page asks every 10; a failure is an empty list with a short code, never the server's words.
const computersAnswer = { at: 0, token: null, body: null }
const computersRoute = async () => {
  const state = readState()
  if (!isConnected(state)) return { ok: true, connected: false, computers: [] }
  if (computersAnswer.body !== null && computersAnswer.token === state.token && Date.now() - computersAnswer.at < 8000) return computersAnswer.body
  const get = (p) => apiCall(p, { method: 'GET', token: state.token, timeoutMs: 8000 })
  const ws = await get('/v1/workspaces')
  const list = ws.status === 200 && ws.body !== null && Array.isArray(ws.body.workspaces) ? ws.body.workspaces : []
  const personal = list.find((w) => w !== null && typeof w === 'object' && w.personal === true && typeof w.id === 'string')
  if (personal === undefined) return { ok: true, connected: true, computers: [], error: ws.status === 200 ? undefined : 'unavailable' }
  const c = await get('/v1/workspaces/' + encodeURIComponent(personal.id) + '/computers')
  if (c.status !== 200 || c.body === null || typeof c.body !== 'object' || Array.isArray(c.body.computers) !== true) return { ok: true, connected: true, computers: [], error: 'unavailable' }
  const body = { ok: true, connected: true, computers: computersOf(c.body.computers, Date.now()) }
  computersAnswer.at = Date.now()
  computersAnswer.token = state.token
  computersAnswer.body = body
  return body
}

const fleetRoute = createFleetReader({ readState, isConnected, apiCall, activeSpace: espaceActif, server: resolveApi })
const fleetDeps = { readState, isConnected, apiCall, activeSpace: espaceActif, server: resolveApi, changed: () => { computersAnswer.body = null } }
const fleetControl = createFleetControl(fleetDeps)
const fleetProvision = createFleetProvision(fleetDeps)
const fleetAccess = createFleetAccess(fleetDeps)
const fleetMaintenance = createFleetMaintenance(fleetDeps)
const fleetGpu = createFleetGpu(fleetDeps)
const fleetSpending = createFleetSpending(fleetDeps)
const computerSettings = createComputerSettings({ readState, isConnected, apiCall, changed: () => { computersAnswer.body = null } })

// Publishing an automation to one of those computers, and reading how it went (computers-publish.mjs): the page sends the definition, the platform keeps it
// encrypted until the computer fetches it, nothing of it is kept or logged here.
const computersPublish = createPublish({ readState, isConnected, apiCall, installTeam: (input) => computerTurn.installTeam(input) })
// What Kaby asked to send or call and the server keeps for the person's « Allow » (ADR 0071 § 5.4): the card above the message box reads and answers it.
const outboundAsk = createOutboundApprovals({ readState, isConnected, apiCall })

// Kaby (ADR 0053): the Telegram pairing by QR code or link, where a message runs, and the person's own conversation with their Kaby.
// The pure half, and what each answer means, is kyby.mjs; the calls are made here with the account's token.
const kyby = createKybyRoutes({ readState, isConnected, apiCall, deviceLabel })
// Kaby's own chat is a native DSH conversation (kyby-native.mjs): which session it is, who Kaby is there, and the end of its turns written
// on the person's thread. The hooks are mounted below (mountKybyNative); the page asks for the session through the two routes under /kyby/native.
const kybyPointerFile = () => join(dshHome(), 'kybernos-kyby.json')
// The cloud computer a chat on this machine hands its work to (computer-turn.mjs): the composer's menu sets it FOR THIS CHAT, a prompt section tells the agent and the tool
// `cloud_computer_task` carries the mission. The choices are a small file of the DSH home (each chat's computer id and name, mode and target, no secret), read once per
// file and kept until a write; no choice reads as local and changes nothing. A choice made in one chat never applies to another (fixed 2026-12-21). Autopilot is never
// stored here: it is derived from the exact agent's live native Goal (active and armed).
const computerTargetFile = () => join(dshHome(), 'kybernos-cloud-computer.json')
const TARGET_SESSIONS_MAX = 200
const TARGET_SESSION_RE = /^[A-Za-z0-9_:.-]{1,128}$/
let computerTargetCache = { file: '', sessions: {} }
const readComputerTargets = () => {
  const file = computerTargetFile()
  if (computerTargetCache.file === file) return computerTargetCache.sessions
  let sessions = {}
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    // Version 1 kept ONE computer for every chat (the bug): it is not carried over into any session.
    if (raw !== null && typeof raw === 'object' && raw.version === 2 && raw.sessions !== null && typeof raw.sessions === 'object' && !Array.isArray(raw.sessions)) {
      for (const [key, value] of Object.entries(raw.sessions)) {
        if (!TARGET_SESSION_RE.test(key)) continue
        const stored = storedComputerChoice(value)
        if (Object.keys(stored).length > 0) sessions[key] = stored
        // This machine, chosen by hand in a workspace whose chats work in the cloud.
        else if (value !== null && typeof value === 'object' && value.mode === 'local') sessions[key] = { mode: 'local' }
      }
    }
  } catch (e) { sessions = {} }
  computerTargetCache = { file, sessions }
  return sessions
}
const saveComputerTargets = (sessions) => {
  const file = computerTargetFile()
  const keys = Object.keys(sessions)
  if (keys.length === 0) {
    rmSync(file, { force: true })
    computerTargetCache = { file, sessions: {} }
    return
  }
  const kept = {}
  for (const key of keys.slice(-TARGET_SESSIONS_MAX)) kept[key] = sessions[key]
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify({ version: 2, sessions: kept }), { mode: 0o600 })
  computerTargetCache = { file, sessions: kept }
}
/** The environments of a chat's workspace (kybernos-plugin, workspace-environments.mjs), or null: no such plugin, no environment. */
const workspaceEnvironments = () => { const s = globalThis[Symbol.for('kybernos.workspaceEnvironments')]; return s !== null && typeof s === 'object' && s.version === 1 ? s : null }
const environmentsOf = (sessionId) => { try { return workspaceEnvironments()?.forSession(sessionId) ?? null } catch (e) { return null } }
const currentComputerChoice = (sessionId) => {
  if (typeof sessionId !== 'string' || !TARGET_SESSION_RE.test(sessionId)) return computerChoiceOf(null)
  const sessions = readComputerTargets()
  return choiceInWorkspace(Object.prototype.hasOwnProperty.call(sessions, sessionId) ? sessions[sessionId] : null, environmentsOf(sessionId))
}
/** The environment a chat works in (`environments` of its workspace), or null. */
const currentEnvironment = (sessionId) => { const id = currentComputerChoice(sessionId).environment; return id === undefined ? null : environmentsOf(sessionId)?.environments.find((e) => e.id === id) ?? null }
const computerTurnEnvironment = (exec) => {
  const sessionId = targetSessionOfExec(exec)
  const env = currentEnvironment(sessionId)
  return env === null ? null : workspaceEnvironments()?.briefOf(sessionId, env.id) ?? null
}
const currentComputerTarget = (sessionId) => currentComputerChoice(sessionId).target
/** The chat id behind an agent (a sub-agent belongs to its parent's chat): the key both a choice and a mission use. */
const targetSessionOfAgent = (agent) => {
  if (agent === null || typeof agent !== 'object') return ''
  const sid = sessionIdOfAgent(agent)
  const id = typeof sid === 'string' && sid !== '' ? sid : (typeof agent.id === 'string' ? agent.id : '')
  if (id === '') return ''
  try { return chatRootOf(hostCtx, id) || id } catch (e) { return id }
}
const targetSessionOfExec = (exec) => targetSessionOfAgent(exec !== null && exec !== undefined ? exec.agent : null)
/** Whether the account's plan opens this beta (owner, 2026-12-08: paid accounts only): the plan of the PERSONAL space, the one the computers and Kaby's conversation belong to
 *  (`computersRoute`, `GET /v1/me/kyby`). The server's existing read (`GET /v1/workspaces/{id}/plan`, readSpacePlan), kept a minute per token; the plan already read for the active
 *  space stands in when the read fails. True / false / null (unknown: signed in but no personal space listed, or no reading at all). Never throws. */
const COMPUTER_PLAN_KEPT_MS = 60000
let computerPlanCache = { at: 0, token: '', value: null }
const computerPlanPaid = async () => {
  try {
    const state = readState()
    if (!isConnected(state)) return false
    if (computerPlanCache.token === state.token && Date.now() - computerPlanCache.at < COMPUTER_PLAN_KEPT_MS) return computerPlanCache.value
    const spaces = Array.isArray(state.workspaces) ? state.workspaces : []
    const personal = spaces.find((w) => w !== null && typeof w === 'object' && w.personal === true && typeof w.id === 'string')
    if (personal === undefined) return null
    const known = state.space_plan !== null && typeof state.space_plan === 'object' && state.space_plan.workspace_id === personal.id ? state.space_plan : null
    const read = await readSpacePlan(state, personal.id)
    const value = isPaidPlan(read !== null ? read : known)
    if (value !== null) computerPlanCache = { at: Date.now(), token: state.token, value }
    return value
  } catch (e) { return null }
}
/** Forgets the kept answer (the tests change the plan between two reads). */
computerPlanPaid.forget = () => { computerPlanCache = { at: 0, token: '', value: null } }
const computerTargetRoute = async (req) => {
  const sessionId = queryOf(req).get('session') || ''
  const choice = currentComputerChoice(sessionId)
  const space = environmentsOf(sessionId)
  // What a task runs with there when the chat's own model cannot follow: the composer's panel says it.
  const usual = computerTaskModel()
  return {
    ok: true, target: choice.target, mode: choice.mode, paid: await computerPlanPaid(), ...(usual !== null ? { task_model: usual } : {}),
    ...(choice.environment !== undefined ? { environment: choice.environment } : {}),
    // The names only: what an environment holds stays on the page that edits it.
    ...(space !== null ? { workspace: space.title, environments: space.environments.map((e) => ({ id: e.id, name: e.name, computer: e.computer })) } : {}),
  }
}
/** `{ computer_id, name, mode }` sets this chat's routing choice; autopilot is not an API field and any stale `autopilot` in a body or file is ignored.
 *  Legacy `{ computer_id, name }` still chooses cloud delegation, `{ computer_id: null }` goes back to local. The server decides later whether the person may use a
 *  computer; a plan known NOT to open the beta is refused here already (the menu greys the row, this is the second lock). Taking the choice away is always allowed. */
const computerTargetSet = async (req, body) => {
  const raw = body !== null && typeof body === 'object' ? body : {}
  const sessionId = typeof raw.sessionId === 'string' ? raw.sessionId : (queryOf(req).get('session') || '')
  if (!TARGET_SESSION_RE.test(sessionId)) return { ok: false, error: 'session_requise' }
  try {
    const next = nextComputerChoice(currentComputerChoice(sessionId), raw)
    if (next.ok !== true) return { ok: false, error: next.error }
    const space = environmentsOf(sessionId)
    // An environment names its computer: the page cannot pair it with another one.
    if (next.choice.environment !== undefined && space?.environments.find((e) => e.id === next.choice.environment)?.computer.id !== next.choice.target.computer_id) return { ok: false, error: 'environnement_inconnu' }
    if (next.requiresPaid && (await computerPlanPaid()) === false) return { ok: false, error: 'abonnement_requis' }
    const sessions = readComputerTargets()
    const stored = storedComputerChoice(next.choice)
    const updated = { ...sessions }
    if (Object.keys(stored).length === 0 && space?.cloud === true) updated[sessionId] = { mode: 'local' }
    else if (Object.keys(stored).length === 0) delete updated[sessionId]
    else updated[sessionId] = stored
    saveComputerTargets(updated)
    return { ok: true, target: next.choice.target, mode: next.choice.mode, ...(next.choice.environment !== undefined ? { environment: next.choice.environment } : {}) }
  } catch (e) { return { ok: false, error: 'ecriture_impossible' } }
}
/** The model a task handed to a cloud computer runs with: the server asks for one when Kaby's crew names none. The composer's panel says « Subtasks: same as Kaby »: the chat's own model then,
 *  when it is one the computer can reach (a Kybernos Cloud model of the account; a key, a subscription or a model of this Mac stays on this Mac). Otherwise, and when Auto picks for the
 *  tasks only, a fast, inexpensive model of the account's own list (the first of these that the account has, else the first of its list). Null when the account lists none. */
const COMPUTER_TASK_MODELS = Object.freeze(['deepseek-v4.1-flash', 'claude-haiku-5.5'])
const computerTaskModel = (exec) => {
  try {
    const s = readState()
    const ids = s !== null && s.models !== undefined && s.models !== null && Array.isArray(s.models.ids) ? s.models.ids.filter((m) => typeof m === 'string') : []
    const own = exec?.agent?.model?.current?.()
    if (own?.provider === PROVIDER_ID && ids.includes(own.model) && sharedSettings().routingTasks !== 'auto') return own.model
    const usual = COMPUTER_TASK_MODELS.find((m) => ids.includes(m))
    return usual !== undefined ? usual : ids.length > 0 ? ids[0] : null
  } catch (e) { return null }
}
const computerTurnToken = () => { try { const s = readState(); return isConnected(s) === true && typeof s.token === 'string' ? s.token : null } catch (e) { return null } }
const computerTurnTarget = (exec) => { const t = currentComputerTarget(targetSessionOfExec(exec)); return t === null ? null : t.computer_id }
const computerAsksTarget = (sessionId) => { const t = currentComputerTarget(sessionId); return t === null ? null : t.computer_id }
const computerTurnAutopilot = (exec) => goalAutopilotOf(exec !== null && exec !== undefined ? exec.agent : null)
// What the chosen computer asks before an action that leaves it, answered from the card above the message box (computer-turn.mjs, createComputerAsks).
const computerAsks = createComputerAsks({ apiCall, token: computerTurnToken, target: computerAsksTarget })
// The one « To approve » thread: the three circuits above and below, and what another bundle asks (approvals-thread.mjs).
const threadComputers = async () => {
  if (!isConnected(readState())) return []
  const r = await computersRoute()
  return r.error === undefined ? r.computers.map(({ id, name }) => ({ id, name })) : null
}
const threadSources = [sendsSource(outboundAsk), computersSource({ computers: threadComputers, publish: computersPublish, missions: computerAsks }), connectorsSource(connectorAsks)]
const approvalsThread = createApprovalsThread({ sources: () => [...threadSources, ...approvalsRegister().sources.values()], file: () => join(dshHome(), 'kybernos', 'kybernos-cloud', 'approvals-done.json') })
/** Who is at the page, when a bundle can tell (kybernos-db reads what the gate signed); left out otherwise: nothing is guessed. */
const threadPerson = (req) => { for (const s of approvalsRegister().sources.values()) { try { if (typeof s.who === 'function') return s.who(req) } catch (e) { /* unknown */ } } return undefined }
const mountApprovalsThread = (ctx) => {
  const reg = approvalsRegister()
  reg.open = true
  if (typeof ctx.effect === 'function') ctx.effect(() => () => { reg.open = false; approvalsThread.close() }, 'kybernos-cloud: the approvals thread')
}
// A mission's files (step 2): sent as they are (bytes, not JSON) and read back as bytes, so this is a call of its own beside apiFetch. Same server, same token, no redirect,
// a bounded answer. Never throws: `{ status: 0 }` when nothing came back.
const apiBinary = async (o) => {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), Number.isFinite(o.timeoutMs) && o.timeoutMs > 0 ? o.timeoutMs : REQUEST_TIMEOUT_MS)
  try {
    const headers = Object.assign({}, o.headers || {})
    if (typeof o.token === 'string') headers.authorization = 'Bearer ' + o.token
    if (o.bytes !== undefined && o.bytes !== null) headers['content-type'] = 'application/octet-stream'
    const res = await fetch(resolveApi() + o.path, { method: o.method, headers, signal: ctrl.signal, redirect: 'manual', body: o.bytes === undefined || o.bytes === null ? undefined : o.bytes })
    if (res.status >= 300 && res.status < 400) { try { await res.body.cancel() } catch (e) { /* nothing */ } return { status: 0, json: null, bytes: null } }
    const max = Number.isFinite(o.maxBytes) && o.maxBytes > 0 ? o.maxBytes : MAX_RESPONSE_BYTES
    const declared = Number(res.headers.get('content-length'))
    if (Number.isFinite(declared) && declared > max) { try { await res.body.cancel() } catch (e) { /* nothing */ } return { status: 0, json: null, bytes: null } }
    const chunks = []
    let size = 0
    if (res.body !== null) {
      for await (const chunk of res.body) {
        size += chunk.length
        if (size > max) { try { await res.body.cancel() } catch (e) { /* nothing */ } return { status: 0, json: null, bytes: null } }
        chunks.push(Buffer.from(chunk))
      }
    }
    const bytes = Buffer.concat(chunks)
    let json = null
    if (String(res.headers.get('content-type') || '').includes('json')) { try { json = JSON.parse(bytes.toString('utf8')) } catch (e) { json = null } }
    return { status: res.status, json, bytes }
  } catch (e) {
    return { status: 0, json: null, bytes: null }
  } finally { clearTimeout(timer) }
}
// The chat's working folder, from DSH's `workingDirectory` service (mountComputerTaskTool keeps it): where a mission's files are read and where they come back.
let computerWorkingDir = null
const missionTransfer = createMissionTransfer({
  binary: apiBinary,
  io: fsPromises,
  now: () => Date.now(),
  workingDir: async (exec) => {
    try {
      if (computerWorkingDir === null || exec === null || exec === undefined || exec.agent === undefined) return null
      const dir = await computerWorkingDir.ensure(exec.agent, exec.signal)
      return typeof dir === 'string' && dir !== '' ? dir : null
    } catch (e) { return null }
  },
})
// The person's tasks on their cloud computer (step 3): one thread each on the server, followed by the « Tâches dans le cloud » card. Kept in a small file of the profile.
const cloudTasksFile = () => join(dshHome(), 'kybernos', 'cloud-tasks.json')
const cloudTasks = createCloudTasks({
  apiCall,
  token: computerTurnToken,
  now: () => Date.now(),
  load: () => readJson(cloudTasksFile()),
  save: (list) => writeJson(cloudTasksFile(), list),
  // A team the computer no longer holds (its disk was renewed): forgotten here, so the next mission sends it again.
  ended: (t) => { const lost = missingTeamOf(t.answer); if (lost !== null && typeof t.computer === 'string') void cloudTeams.remember(t.computer, lost, null).catch(() => null) },
})
// The AI Agent Teams that go with a mission (step 4, team-pack.mjs): the one a chat turned on (`<DSH home>/kybers/.active/<chat id>`, written by kybernos-plugin), packed from its folder;
// and, per computer, the pack each one last received, so the same team is not sent again (`kybernos/cloud-team-sent.json`, the person's own profile).
const teamSentFile = () => join(dshHome(), 'kybernos', 'cloud-team-sent.json')
const cloudTeams = {
  // The chat's file is `session-<uuid>` (or `<uuid>`, older) and holds `{ kybers: [{ id }] }` (or `{ kyber }`, older). Only ONE team turned on goes by itself: with two, the model names one.
  active: async (exec) => {
    try {
      const sid = exec !== null && exec !== undefined && exec.agent !== undefined && exec.agent !== null && exec.agent.session ? String(exec.agent.session.id || '') : ''
      const uuid = (/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(sid) || [])[1]
      if (typeof uuid !== 'string') return null
      for (const name of ['session-' + uuid, uuid]) {
        let raw
        try { raw = JSON.parse(readFileSync(join(dshHome(), 'kybers', '.active', name), 'utf8')) } catch (e) { continue }
        if (raw === null || typeof raw !== 'object') continue
        const ids = Array.isArray(raw.kybers) ? raw.kybers.map((e) => (e !== null && typeof e === 'object' && typeof e.id === 'string' ? e.id.toLowerCase() : null)) : (typeof raw.kyber === 'string' ? [raw.kyber.toLowerCase()] : [])
        const on = Array.from(new Set(ids.filter((id) => typeof id === 'string' && TEAM_ID.test(id) && id !== 'default' && existsSync(join(dshHome(), 'kybers', id, 'kyber.yml')))))
        return on.length === 1 ? on[0] : null
      }
      return null
    } catch (e) { return null }
  },
  pack: (id) => packTeam({ home: dshHome(), id, io: fsPromises }),
  sent: async (computer, id) => { const all = readJson(teamSentFile()); const c = all !== null && typeof all === 'object' ? all[computer] : null; return c !== null && typeof c === 'object' && typeof c[id] === 'string' ? c[id] : null },
  remember: async (computer, id, hash) => {
    const all = readJson(teamSentFile())
    const next = all !== null && typeof all === 'object' && !Array.isArray(all) ? all : {}
    const c = next[computer] !== null && typeof next[computer] === 'object' ? next[computer] : {}
    if (hash === null) delete c[id]; else c[id] = hash
    next[computer] = c
    writeJson(teamSentFile(), next)
  },
}
// The results of the team automations this Mac published (2026-12-09): when a run of one ended on its computer, its answer and its files are brought into Creations
// (`<Creations>/cloud/<day>-<automation>/`) and deleted on the server. Looked at every two minutes while the account is connected, for the computers that received a team; a run is
// taken once (`kybernos/cloud-run-files.json`), and only within the seven days the server keeps its files.
const runFilesSeenFile = () => join(dshHome(), 'kybernos', 'cloud-run-files.json')
const RUN_FILES_DAYS_MS = 7 * 86_400_000
let runFilesBusy = false
const collectRunFiles = async () => {
  if (runFilesBusy === true || computerSelf().id !== '') return { taken: 0 }
  runFilesBusy = true
  let taken = 0
  try {
    const token = computerTurnToken()
    const sent = readJson(teamSentFile())
    if (token === null || sent === null || typeof sent !== 'object') return { taken: 0 }
    const local = readJson(join(dshHome(), 'kybernos', 'tasks.json'))
    const teamTasks = new Map((Array.isArray(local) ? local : []).filter((t) => t !== null && typeof t === 'object' && typeof t.id === 'string' && typeof t.agentTeam === 'string' && t.agentTeam !== '').map((t) => [t.id, String(t.name || t.agentTeam)]))
    if (teamTasks.size === 0) return { taken: 0 }
    const seenRaw = readJson(runFilesSeenFile())
    const seen = seenRaw !== null && typeof seenRaw === 'object' && !Array.isArray(seenRaw) ? seenRaw : {}
    const root = await sheetFilesFolder(null, { creationsFolder: globalThis[Symbol.for('kybernos.creationsFolder')], fallback: () => join(folderDeps.documents(), 'Kybernos', 'Cloud') })
    for (const computer of Object.keys(sent).slice(0, 10)) {
      const got = await computersPublish.runs(new URLSearchParams({ computerId: computer }))
      if (got.ok !== true) continue
      for (const r of got.runs) {
        if (r.outcome !== 'completed' || !teamTasks.has(r.ref) || seen[r.key] !== undefined || Date.now() - Date.parse(r.endedAt) > RUN_FILES_DAYS_MS) continue
        const back = await missionTransfer.bringRun(token, { computer, runKey: r.key, root, name: teamTasks.get(r.ref), endedAt: r.endedAt })
        if (back.listed !== true) continue
        seen[r.key] = new Date().toISOString()
        taken += back.saved.length
      }
    }
    // What is older than the server keeps is forgotten.
    for (const [k, at] of Object.entries(seen)) if (Date.now() - Date.parse(at) > 2 * RUN_FILES_DAYS_MS) delete seen[k]
    writeJson(runFilesSeenFile(), seen)
  } catch (e) { /* the next look tries again */ } finally { runFilesBusy = false }
  return { taken }
}
const mountRunFiles = () => {
  const tick = () => { collectRunFiles().catch(() => null).finally(() => { const t = setTimeout(tick, 120_000); if (typeof t.unref === 'function') t.unref() }) }
  const first = setTimeout(tick, 30_000)
  if (typeof first.unref === 'function') first.unref()
}
/** The person's AI Agent Teams on this machine, for the « Team » row of an automation that runs in the cloud: `{ ok, teams: [{ id, name }] }`, sorted by name, at most 100. */
const localTeams = async () => {
  const teams = []
  try {
    for (const id of readdirSync(join(dshHome(), 'kybers'))) {
      if (!TEAM_ID.test(id) || id === 'default') continue
      let name = id
      try { name = readTeam(readFileSync(join(dshHome(), 'kybers', id, 'kyber.yml'), 'utf8')).name || id } catch (e) { continue }
      teams.push({ id, name: String(name).replace(/[\u0000-\u001f\u007f-\u009f]+/gu, ' ').trim().slice(0, 80) || id })
      if (teams.length >= 100) break
    }
  } catch (e) { /* no teams folder */ }
  return { ok: true, teams: teams.sort((a, b) => a.name.localeCompare(b.name)) }
}
const computerTurn = createComputerTurn({
  transfer: missionTransfer,
  teams: cloudTeams,
  tasks: cloudTasks,
  model: computerTaskModel,
  paid: computerPlanPaid,
  autopilot: computerTurnAutopilot,
  asksWaiting: async (exec) => { const r = await computerAsks.list(targetSessionOfExec(exec)); return r.ok === true ? r.approvals.length : 0 },
  apiCall,
  token: computerTurnToken,
  target: computerTurnTarget,
  environment: computerTurnEnvironment,
  mode: (exec) => currentComputerChoice(targetSessionOfExec(exec)).mode,
  // The explicit team sheet is not a model tool call. An absent routing plugin keeps the original contract.
  allowed: (exec, mode, mission, extras, own) => {
    if (!exec) return true
    if (privateAllOn()) return false
    if (typeof hostCtx?.bail !== 'function') return true
    const policy = hostCtx.bail(exec.agent?.ctx || hostCtx, 'kybernos/work-location')
    return policy === undefined || (!extras && typeof policy === 'function' && policy(exec.agent, mode, mission, own) === mode)
  },
  sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
  now: () => Date.now(),
  turnId: () => 'dshct_' + randomUUID().replace(/-/g, '').slice(0, 20),
})
// « Your setup » (setup-host.mjs): this computer's teams, skills, lessons, workspaces, databases and automations as a file, or straight to another computer of the account.
/** A new folder for a workspace that arrives: under the cloud computer's own work folder, or beside the person's documents. Never one that exists. */
const setupFolder = (title) => {
  const base = onThisCloudComputer() && typeof process.env.KYBERNOS_WORKSPACE === 'string' && process.env.KYBERNOS_WORKSPACE !== '' ? process.env.KYBERNOS_WORKSPACE : join(folderDeps.documents(), 'Kybernos')
  const plainTitle = String(title).normalize('NFC').replace(/[\u0000-\u001f\u007f\\/:*?"<>|]+/gu, ' ').replace(/\s+/gu, ' ').replace(/^[. ]+|[. ]+$/gu, '').slice(0, 80) || 'Workspace'
  for (let n = 1; ; n += 1) {
    const path = join(base, n === 1 ? plainTitle : plainTitle + ' ' + String(n))
    if (existsSync(path)) continue
    mkdirSync(path, { recursive: true })
    return path
  }
}
const setupStore = () => {
  const registry = hostCtx === null ? undefined : hostCtx.get('workspaceRegistry')
  const db = globalThis[Symbol.for('kybernos.db')]
  return {
    tasks: globalThis[Symbol.for('kybernos.tasks')] ?? null,
    workspaces: registry === undefined || registry === null ? null : {
      list: async () => registry.list().map((w) => ({ id: String(w.id), title: String(w.title ?? ''), path: String(w.path ?? ''), sessions: Array.isArray(w.sessionIds) ? w.sessionIds.length : 0 })),
      folder: async (title) => setupFolder(title),
      create: async (path, title) => { const w = await registry.create(path, title); return { id: String(w.id) } },
      remove: async (id) => { await registry.delete(id) },
    },
    shippedSkills: globalThis[Symbol.for('kybernos.shippedSkills')] ?? {},
    dropDb: async (id) => { if (db !== undefined && db !== null && typeof db.discard === 'function') db.discard(id) },
  }
}
const setup = createSetupHost({
  home: () => dshHome(),
  self: () => { const cloud = onThisCloudComputer(); return { id: computerSelf().id, cloud, name: cloud ? 'Cloud computer' : hostname().replace(/\.(local|lan|home)$/iu, '').slice(0, 60) } },
  account: () => { const id = readState()?.user?.id; return typeof id === 'string' && id !== '' ? createHash('sha256').update('kybernos-setup ' + id).digest('hex').slice(0, 24) : '' },
  store: setupStore,
  computers: () => computersRoute(),
  job: (input) => computerTurn.runJob(input),
  bring: (jobId, dir) => missionTransfer.bringTo(computerTurnToken(), jobId, dir),
  log: (line) => console.error('[kybernos-cloud] ' + line),
})
const setupJobRoute = async (req, body) => {
  if (turnAuthorized(req) !== true) return { ok: false, error: 'unavailable' }
  return setup.jobRoute(body, { missions: String(process.env.KYBERNOS_MISSIONS_DIR || join(homedir(), 'missions')) })
}
/** « Run in the cloud » from a team's sheet: `{ team, mission, sessionId? }`. The answer is said in the card, not here: this returns as soon as the server took the task. Files come back
 *  to the folder Creations shows for the chat the person was in (`cloud/<date>-<mission>/`), so they are listed there. */
const teamTaskRoute = async (body) => {
  const team = body !== null && typeof body === 'object' && typeof body.team === 'string' ? body.team : ''
  const mission = body !== null && typeof body === 'object' && typeof body.mission === 'string' ? body.mission : ''
  if (!TEAM_ID.test(team)) return { ok: false, error: 'team_unknown' }
  const root = await sheetFilesFolder(body !== null && typeof body === 'object' ? body.sessionId : null, { creationsFolder: globalThis[Symbol.for('kybernos.creationsFolder')], fallback: () => join(folderDeps.documents(), 'Kybernos', 'Cloud') })
  const sessionId = typeof body.sessionId === 'string' && body.sessionId !== '' ? body.sessionId : ''
  const r = await computerTurn.run({ mission, team, wait: false, root, sessionId }, null)
  return r.ok === true ? { ok: true, task_id: r.task_id, roles_on_default_model: Array.isArray(r.roles_on_default_model) ? r.roles_on_default_model : [] } : { ok: false, error: r.error, hint: r.hint }
}
// The name the person gave Kaby: kybernos-kaby-customisation publishes its profile under this symbol (no bundle imports another). It is validated again
// where it is used (aliasOf), because it ends up in a prompt.
const kabyGivenName = () => { try { const read = globalThis[Symbol.for('kybernos.kabyProfile')]; const p = typeof read === 'function' ? read() : null; return p !== null && typeof p === 'object' ? p.name : null } catch (e) { return null } }
// The person's standing permission (kyby-mandate.mjs): three files of the DSH home written by the host only. The native gate reads it to let some of our tools run in Kaby's chat without a
// question, and the prompt carries its block (kyby-identity.mjs) so Kaby knows what it may do. Nothing outside the Settings route writes it.
const mandateStore = createMandateStore({ home: () => dshHome(), secret: () => lireSecretSession(dshHome()) })
// Kaby wakes by itself through an ordinary automation (kybernos-plugin): the rhythm, the time box, « when I write in its chat » and the Stop button are its own. What this package keeps is the
// gate: a turn that an automation started has nobody to answer (kyby-unattended.mjs). Desktop only: a cloud computer has its own scheduler.
const unattended = createUnattended()
export const kybyNative = createKybyNative({
  pointerFile: kybyPointerFile, readState, isConnected, apiCall, assistantName: kabyGivenName, mandate: () => mandateStore.text(),
  list: () => LIST_TEXT, isUnattended: (sid) => unattended.isRun(sid), isOutside: isAssistantTurn, platform: process.platform
})
// Kaby's own folder: its chat lives in a workspace of its own, so that DSH's « New chat » never reuses it (a chat with no message yet is a
// blank, and a blank is taken back by the next new chat of its workspace) and it has a home on this machine.
const kybyFolder = () => join(dshHome(), 'kybernos', 'kyby')
const kybySessionRoute = (req) => {
  const cwd = kybyFolder()
  try { mkdirSync(cwd, { recursive: true }) } catch (e) { return { ok: false, error: 'folder_failed' } }
  return { ok: true, sessionId: readPointer(kybyPointerFile()), cwd }
}
const kybySessionSet = (req, body) => {
  const id = body !== null && typeof body === 'object' ? body.sessionId : undefined
  if (id !== null && !isSessionId(id)) return { ok: false, error: 'invalid_session' }
  const r = writePointer(kybyPointerFile(), id)
  return r.ok === true ? { ok: true, sessionId: id } : { ok: false, error: r.error }
}
const mountKybyNative = (ctx) => {
  ctx.inject(['systemPrompt'], (scope) => {
    scope.systemPrompt.context({
      name: 'kybernos:kyby',
      order: MEMORY_INJECT_ORDER - 10,
      text: (context) => kybyNative.promptFor(sessionIdOfContext(context)),
    })
  })
  ctx.on('agent/inbox/claimed', ({ agent, message, turn }) => {
    try { kybyNative.noteClaim(agent.session.id) } catch (e) { /* never break a turn */ }
    try { unattended.noteClaim(agent.session.id, turn, message) } catch (e) { /* never break a turn */ }
  })
  ctx.on('agent/turn-stopping', ({ agent, signal }) => {
    void kybyNative.mirrorTurn(agent, signal)
  })
}

// `session: true` is a route that WRITES on the person's behalf: besides the same-origin rule it needs DSH's signed browser-session cookie
// (session-guard.mjs, the terminal's rule). DSH before 0.2.3 serves plugin routes before its own login and an Origin header is forgeable by any local
// program, so a `curl -X POST ...` with no header at all used to reach them. A-16 (audit 2026-10-20) counted 31 of them here: they are all
// under the rule now, because their caller is a page (Memory, Skills, Connectors, Team console, Share card, the servers page, the phone link
// — the phone's tunnel replays the machine's Origin and cookie). L3-04 and L3-05 (recette 2026-10-25) found fifteen more that had stayed at the
// Origin alone and that a page drives too: the Account page's instructions (the file every agent reads), the Telegram and WhatsApp pairing
// and unlinking, Kaby's computer, the Home computer's actions, the console link and the two payment pages.
// A POST row is either `session: true`, or it says in `noSession` which caller that is not a browser keeps it at the strict Origin alone
// (test-write-guard.mjs reads the table and fails on a row that is neither). Those are the only ones, seven: `turn`, `turn/answer`,
// `turn/continue`, `turn/journal`, `turn/stop`, `setup/job` and `computer/claimed`. docs/dev/route-origin-rule.md carries the table and the exceptions.
// `auth: localProgram` (route-auth.mjs) marks the rows a program of this computer calls with no browser session: DSH 0.2.3-alpha.2 and later
// ask for one on every other route.
const ROUTES = [
  { path: '/kybernos-cloud/kyber', method: 'GET', guarded: true, run: kyberRoute },
  // A pairing creates a link that, once opened in Telegram and confirmed there, connects the chat to the account's Kaby: same origin, strictly, and the signed session (L3-05).
  { path: '/kybernos-cloud/telegram/pairing', method: 'POST', guarded: true, strict: true, session: true, run: () => kyby.pairingStart() },
  { path: '/kybernos-cloud/telegram/pairing/state', method: 'GET', guarded: true, run: (req) => kyby.pairingState(req) },
  { path: '/kybernos-cloud/telegram/pairing/cancel', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body) => kyby.pairingCancel(req, body) },
  { path: '/kybernos-cloud/kyby/computer', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: async (req, body) => { kybyChosen.at = 0; return kyby.computer(req, body) } },
  { path: '/kybernos-cloud/telegram/unlink', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: () => kyby.unlink() },
  // WhatsApp, the beta bridge (ADR 0053 § 13.8): the same four calls on the other channel.
  { path: '/kybernos-cloud/whatsapp/pairing', method: 'POST', guarded: true, strict: true, session: true, run: () => kyby.pairingStart('whatsapp') },
  { path: '/kybernos-cloud/whatsapp/pairing/state', method: 'GET', guarded: true, run: (req) => kyby.pairingState(req, 'whatsapp') },
  { path: '/kybernos-cloud/whatsapp/pairing/cancel', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body) => kyby.pairingCancel(req, body, 'whatsapp') },
  { path: '/kybernos-cloud/whatsapp/unlink', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: () => kyby.unlink('whatsapp') },
  // Kaby's mandate: what the person lets it do without asking (kyby-mandate.mjs). Reading is open to the page; signing needs the strict Origin and the signed session, like every write here.
  // The card of a connected app in a chat set to « never ask » (connector-ask.mjs): the page reads the questions of its chat and sends the person's tap. Only the person's own page answers (strict origin, signed session).
  { path: '/kybernos-cloud/connector-asks', method: 'GET', guarded: true, run: (req) => ({ ok: true, asks: connectorAsks.list(queryOf(req).get('session') || '') }) },
  { path: '/kybernos-cloud/connector-asks/answer', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 512, run: (req, body) => connectorAsks.answer(body !== null && typeof body === 'object' ? body.id : undefined, body !== null && typeof body === 'object' ? body.answer : undefined) },
  // `screenHere`: this DSH is a cloud computer, where the image may give Kaby a browser and a screen (services/computer-image/screen.mjs); the page then offers « Recette ».
  { path: '/kybernos-cloud/kyby/mandate', method: 'GET', guarded: true, run: () => ({ ok: true, ...mandateStore.view(), screenHere: computerSelf().id !== '' }) },
  { path: '/kybernos-cloud/kyby/mandate/log', method: 'GET', guarded: true, run: () => ({ ok: true, entries: mandateStore.log() }) },
  { path: '/kybernos-cloud/kyby/mandate/set', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body) => { const r = mandateStore.set(body); return r.ok === true ? { ...r, view: { ...r.view, screenHere: computerSelf().id !== '' } } : r } },
  { path: '/kybernos-cloud/kyby/native', method: 'GET', guarded: true, run: kybySessionRoute },
  { path: '/kybernos-cloud/kyby/native/set', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: kybySessionSet },
  { path: '/kybernos-cloud/computer/resume', method: 'POST', guarded: true, strict: true, session: true, run: () => computerAction('resume') },
  { path: '/kybernos-cloud/computer/suspend', method: 'POST', guarded: true, strict: true, session: true, run: () => computerAction('suspend') },
  { path: '/kybernos-cloud/computer/open', method: 'POST', guarded: true, strict: true, session: true, run: () => computerAction('open') },
  { path: '/kybernos-cloud/computer/update', method: 'GET', guarded: true, run: () => computerUpdate.state() },
  { path: '/kybernos-cloud/computer/update/start', method: 'POST', guarded: true, strict: true, session: true, run: () => computerUpdate.start() },
  // The cloud computer a chat hands its work to: the composer's menu reads and sets it. It writes a choice that later spends the person's budget, so same origin strictly AND the signed session.
  { path: '/kybernos-cloud/computer/target', method: 'GET', guarded: true, run: computerTargetRoute },
  { path: '/kybernos-cloud/computer/target/set', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: computerTargetSet },
  // What the chosen computer asks before an action that leaves it (a mission from Kybernos, « mixed » rule): the card reads it; answering lets an action out, so same origin strictly AND the signed session.
  { path: '/kybernos-cloud/computer/approvals', method: 'GET', guarded: true, run: (req) => computerAsks.list(queryOf(req).get('session') || '') },
  // What Kaby did on the person's cloud computers (the journal the computer sent to the platform): the dashboard shows it with the rest of Kaby's activity.
  { path: '/kybernos-cloud/kaby-journal/cloud', method: 'GET', guarded: true, run: (req) => cloudJournal.read(queryOf(req)) },
  { path: '/kybernos-cloud/computer/approvals/decide', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 512, run: (req, body) => computerAsks.decide(body) },
  // The « Tâches dans le cloud » card (step 3): the tasks, read again from the server while some run, and « Arrêter ».
  { path: '/kybernos-cloud/tasks', method: 'GET', guarded: true, run: async () => { if (cloudTasks.open() > 0) await cloudTasks.refresh(); return cloudTasks.view() } },
  // « Run in the cloud » on an AI Agent Team's sheet (step 4): the team and a mission, to the chosen cloud computer, without waiting; the « Cloud tasks » card follows it. It spends the person's budget: strict origin AND the signed session.
  { path: '/kybernos-cloud/computer/team-task', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 24000, run: (req, body) => teamTaskRoute(body) },
  { path: '/kybernos-cloud/tasks/stop', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 256, run: (req, body) => cloudTasks.stop(body) },
  { path: '/kybernos-cloud/tasks/dismiss', method: 'POST', guarded: true, strict: true, session: true, run: () => cloudTasks.dismiss() },
  { path: '/kybernos-cloud/computers', method: 'GET', guarded: true, run: computersRoute },
  { path: '/kybernos-cloud/fleet', method: 'GET', guarded: true, session: true, run: fleetRoute },
  { path: '/kybernos-cloud/fleet/control', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 8000, run: (req, body) => fromAnotherSite(req) ? { ok: false, error: 'not_from_page' } : fleetControl(body) },
  { path: '/kybernos-cloud/fleet/offers', method: 'GET', guarded: true, session: true, run: () => fleetProvision.offers() },
  { path: '/kybernos-cloud/fleet/gpu', method: 'GET', guarded: true, session: true, run: () => fleetGpu.get() },
  { path: '/kybernos-cloud/fleet/spending', method: 'GET', guarded: true, session: true, run: req => fleetSpending.get(queryOf(req).get('id') ?? undefined) },
  { path: '/kybernos-cloud/fleet/spending/set', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body) => fromAnotherSite(req) ? { ok: false, error: 'not_from_page' } : fleetSpending.set(body) },
  { path: '/kybernos-cloud/fleet/gpu/set', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 24000, run: (req, body) => fromAnotherSite(req) ? { ok: false, error: 'not_from_page' } : fleetGpu.set(body) },
  { path: '/kybernos-cloud/fleet/access', method: 'GET', guarded: true, session: true, run: req => fleetAccess.get(queryOf(req).get('id') ?? undefined) },
  { path: '/kybernos-cloud/fleet/access/set', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 24000, run: (req, body) => fromAnotherSite(req) ? { ok: false, error: 'not_from_page' } : fleetAccess.set(body) },
  { path: '/kybernos-cloud/fleet/maintenance', method: 'GET', guarded: true, session: true, run: req => fleetMaintenance.get(queryOf(req).get('id')) },
  { path: '/kybernos-cloud/fleet/maintenance/set', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body) => fromAnotherSite(req) ? { ok: false, error: 'not_from_page' } : fleetMaintenance.set(body) },
  { path: '/kybernos-cloud/fleet/create', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 8000, run: (req, body) => fromAnotherSite(req) ? { ok: false, error: 'not_from_page' } : fleetProvision.create(body) },
  { path: '/kybernos-cloud/fleet/resize', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body) => fromAnotherSite(req) ? { ok: false, error: 'not_from_page' } : fleetProvision.resize(body) },
  { path: '/kybernos-cloud/computers/settings', method: 'GET', guarded: true, run: (req) => computerSettings.get(queryOf(req).get('id')) },
  { path: '/kybernos-cloud/computers/settings/set', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 8000, run: (req, body) => computerSettings.set(body) },
  // Sends (or takes away) automations on a computer: it writes on the person's behalf, so same origin strictly AND DSH's signed browser session.
  { path: '/kybernos-cloud/computers/publish', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 100000, run: (req, body) => computersPublish.publish(body) },
  { path: '/kybernos-cloud/computers/tasks', method: 'GET', guarded: true, run: (req) => computersPublish.states(queryOf(req)) },
  { path: '/kybernos-cloud/teams', method: 'GET', guarded: true, run: () => localTeams() },
  { path: '/kybernos-cloud/computers/runs', method: 'GET', guarded: true, run: (req) => computersPublish.runs(queryOf(req)) },
  { path: '/kybernos-cloud/computers/approvals', method: 'GET', guarded: true, run: (req) => computersPublish.approvals(queryOf(req)) },
  // The list hands the card a one-time value per request that « Allow » must carry back (approval-guard.mjs, recette UC-08), so the read is guarded like the write.
  { path: '/kybernos-cloud/outbound-approvals', method: 'GET', guarded: true, strict: true, session: true, run: () => outboundAsk.list() },
  // Allowing sends an e-mail or places a call in the person's name: same origin strictly AND DSH's signed browser session, and never from the phone link's replay.
  { path: '/kybernos-cloud/outbound-approvals/decide', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body) => (fromAnotherSite(req) ? { ok: false, error: 'not_from_card' } : outboundAsk.decide(body)) },
  // The « To approve » page: every request of every circuit, once. The read hands out the one-time values « Approve » carries back, so it is guarded like the write; every answer is the person's own click.
  { path: '/kybernos-cloud/approvals', method: 'GET', guarded: true, strict: true, session: true, run: (req) => approvalsThread.list({ person: threadPerson(req) }) },
  { path: '/kybernos-cloud/approvals/answer', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 2000, run: (req, body) => (fromAnotherSite(req) ? { ok: false, error: 'not_from_page' } : approvalsThread.answer(body, threadPerson(req))) },
  { path: '/kybernos-cloud/approvals/stop', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 512, run: (req, body) => approvalsThread.stop(body) },
  { path: '/kybernos-cloud/approvals/rules', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body) => (fromAnotherSite(req) ? { ok: false, error: 'not_from_page' } : approvalsThread.setRules(body, threadPerson(req))) },
  // What the person lets each AI agent do (agent-limits.mjs): read and set by their own page only, like the rules above.
  { path: '/kybernos-cloud/answers', method: 'GET', guarded: true, strict: true, session: true, run: (req) => answers.view(Number(queryOf(req).get('days')) || 30) },
  { path: '/kybernos-cloud/agent-limits', method: 'GET', guarded: true, strict: true, session: true, run: () => limitsHost === null ? { ok: false, error: 'unavailable' } : limitsHost.view() },
  { path: '/kybernos-cloud/agent-limits/set', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 2000, run: (req, body) => (fromAnotherSite(req) ? { ok: false, error: 'not_from_page' } : limitsHost === null ? { ok: false, error: 'unavailable' } : limitsHost.set(body)) },
  // What the person lets their agents do with each app (app-rules.mjs): read and set by the page « Apps » only.
  { path: '/kybernos-cloud/app-rules', method: 'GET', guarded: true, strict: true, session: true, run: () => appRules.view() },
  { path: '/kybernos-cloud/app-rules/set', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 60000, run: (req, body) => (fromAnotherSite(req) ? { ok: false, error: 'not_from_page' } : appRules.set(body)) },
  { path: '/kybernos-cloud/computers/approvals/decide', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 2000, run: (req, body) => computersPublish.decide(body) },
  // The sign-in by e-mail code: it signs this computer in, so same origin strictly AND the signed session.
  { path: '/kybernos-cloud/signin/code', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body) => emailSignIn.sendCode(body) },
  { path: '/kybernos-cloud/signin/verify', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body) => emailSignIn.verify(body) },
  { path: '/kybernos-cloud/signin/second-factor', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body) => emailSignIn.secondFactor(body) },
  { path: '/kybernos-cloud/signin/cancel', method: 'POST', guarded: true, strict: true, session: true, run: () => emailSignIn.cancel() },
  // The card and the invoices are in this answer: the read is guarded like a write. Stopping asks for {confirm: true}.
  { path: '/kybernos-cloud/subscription', method: 'GET', guarded: true, strict: true, session: true, run: () => ownSubscription.view() },
  { path: '/kybernos-cloud/subscription/stop', method: 'POST', guarded: true, strict: true, session: true, confirm: true, run: () => ownSubscription.stop() },
  { path: '/kybernos-cloud/subscription/resume', method: 'POST', guarded: true, strict: true, session: true, run: () => ownSubscription.resume() },
  // What is left of the person's own budgets (`?fresh=1` after a refused call or a payment).
  { path: '/kybernos-cloud/budgets', method: 'GET', guarded: true, strict: true, session: true, run: (req) => ownBudgets(queryOf(req).get('fresh') === '1') },
  { path: '/kybernos-cloud/start', method: 'POST', guarded: true, session: true, run: startPairing },
  { path: '/kybernos-cloud/poll', method: 'POST', guarded: true, session: true, run: pollPairing },
  { path: '/kybernos-cloud/status', method: 'GET', guarded: false, run: statusRoute },
  { path: '/kybernos-cloud/space/active', method: 'POST', guarded: true, session: true, body: true, run: setActiveSpace },
  { path: '/kybernos-cloud/space/applied', method: 'POST', guarded: true, session: true, body: true, run: spaceApplied },
  // The folder of a team: makes a directory on the person's disk, so strict same-origin and the signed session.
  { path: '/kybernos-cloud/space/folder', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: spaceFolder },
  { path: '/kybernos-cloud/spaces/summary', method: 'GET', guarded: true, run: spacesSummary },
  // A team's own DSH: starting a process and copying the profile write on the person's behalf, so strict same-origin and the signed session.
  { path: '/kybernos-cloud/team-dsh/open', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: teamDshOpen },
  { path: '/kybernos-cloud/team-dsh/stop', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: teamDshStop },
  { path: '/kybernos-cloud/team-dsh/list', method: 'GET', guarded: true, run: teamDshList },
  { path: '/kybernos-cloud/team-dsh/personal', method: 'GET', guarded: true, run: personalDshAddress },
  { path: '/kybernos-cloud/space/create', method: 'POST', guarded: true, session: true, body: true, run: createSpace },
  // Joining with an invitation link: the token is the credential. Both are strict same-origin and need the signed session: `accept` makes the person a member of a team, `preview` only reads one
  // invitation at the server for the token it is given, but a page is its only caller, so it follows the same rule (L3-04).
  { path: '/kybernos-cloud/invitation/preview', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: invitationPreview },
  { path: '/kybernos-cloud/invitation/accept', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: invitationAccept },
  { path: '/kybernos-cloud/refresh', method: 'POST', guarded: true, session: true, body: true, cap: 1024, run: refreshProfile },
  // `disconnect` revokes the session on the server side: irreversible. A bare POST
  // (campaign finding: `curl -X POST /kybernos-cloud/disconnect`) was enough to
  // trigger it. It now needs an EXPLICIT body `{confirm:true}`.
  { path: '/kybernos-cloud/disconnect', method: 'POST', guarded: true, session: true, confirm: true, run: disconnect },
  // Imported LiteLLM catalogue: detailed state + manual resynchronisation.
  // Catalogue of kybers published on kybernos.app (read only, no token
  // required for the local route: the link is verified plugin-side).
  { path: '/kybernos-cloud/marketplace', method: 'GET', guarded: false, run: marketplaceRoute },
  { path: '/kybernos-cloud/marketplace/install', method: 'POST', guarded: true, session: true, body: true, cap: 32768, run: marketplaceInstallRoute },
  { path: '/kybernos-cloud/server', method: 'GET', guarded: false, run: serverRoute },
  // A turn the platform addressed to this computer (ADR 0053 § 13.4): started, then read, by the computer's own runner (token and same origin).
  // A pooled computer has just been handed its identity (see computerClaimed): loopback, same origin, nothing in the request.
  // Strict only: its caller is the claim step of the cloud computer's image (services/computer-image/claimer.mjs), a process with an Origin and no browser session. The request carries nothing
  // and the identity comes from the volume (computer-identity.mjs), so a program that sends it can only ask DSH to read what the platform wrote there.
  { path: '/kybernos-cloud/computer/claimed', method: 'POST', auth: localProgram, strict: true, noSession: 'the claim step of the cloud computer image (services/computer-image/claimer.mjs) posts here over loopback with an Origin and no browser session', run: computerClaimed },
  { path: '/kybernos-cloud/computer/route', method: 'GET', auth: localProgram, guarded: true, run: computerRoute },
  // Strict only: the computer's own runner is the caller, a process with no browser session. The handlers add the runner's own check (`turnAuthorized`), so the Origin is not their only fence.
  { path: '/kybernos-cloud/turn', method: 'POST', auth: localProgram, strict: true, noSession: "the cloud computer's own runner starts a turn here with no browser session (turnAuthorized is the handler's own check)", body: true, cap: 200000, run: turnStart },
  { path: '/kybernos-cloud/turn/answer', method: 'POST', auth: localProgram, strict: true, noSession: "the cloud computer's own runner answers a turn here with no browser session (turnAuthorized is the handler's own check)", body: true, cap: 4096, run: turnAnswer },
  { path: '/kybernos-cloud/turn/continue', method: 'POST', auth: localProgram, strict: true, noSession: "the cloud computer's own runner continues a turn here with no browser session (turnAuthorized is the handler's own check)", body: true, cap: 8192, run: turnContinue },
  { path: '/kybernos-cloud/turn/stop', method: 'POST', auth: localProgram, strict: true, noSession: "the cloud computer's own runner stops a turn here with no browser session (turnAuthorized is the handler's own check)", body: true, cap: 1024, run: turnStop },
  { path: '/kybernos-cloud/turn/journal', method: 'POST', auth: localProgram, strict: true, noSession: "the cloud computer's own runner asks for the Journal page of a finished turn here with no browser session (turnAuthorized is the handler's own check)", body: true, cap: 1024, run: turnJournal },
  // The terms and privacy addresses of the active server (public document, no token).
  { path: '/kybernos-cloud/legal', method: 'GET', guarded: true, run: legalRoute },
  // Which social sign-ins that server offers (public document, no token): the first run draws Google and Apple and says plainly when one is not offered.
  { path: '/kybernos-cloud/sign-in-options', method: 'GET', guarded: true, run: signInOptionsRoute },
  // Called by the host of kybernos-servers (packages/kybernos-servers/host.mjs) when it applies the active server: that loopback call carries the session of the page that asked.
  { path: '/kybernos-cloud/server/apply', method: 'POST', guarded: true, strict: true, session: true, run: serverApply },
  { path: '/kybernos-cloud/models', method: 'GET', auth: localProgram, guarded: false, run: modelsRoute },
  // The models that make a picture, a video or a sound, cloud and GPU, for the « Creations » columns of the composer's panel.
  { path: '/kybernos-cloud/creations', method: 'GET', guarded: true, run: creationsRoute },
  { path: '/kybernos-cloud/models/sync', method: 'POST', guarded: true, session: true, run: modelsSyncRoute },
  { path: '/kybernos-cloud/models/provider', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 256, run: modelsProviderRoute },
  { path: '/kybernos-cloud/gpu/provider', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 65536,
    get: (req) => queryOf(req).get('summary') === '1' ? gpuRoute.summary() : gpuRoute.provider(), run: (_req, body) => gpuRoute.provider(body) },
  // The providers the workspace must accept (their statement and digest), and the acceptance the person gives in the Free models tab (owner decision 2026-12-07).
  { path: '/kybernos-cloud/llm/acceptances', method: 'GET', guarded: true, strict: true, run: acceptancesRoute },
  { path: '/kybernos-cloud/llm/accept', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 512, run: acceptRoute },
  // Referral code of the linked account (sidebar footer invitation card):
  // the card is served by the same origin, hence `guarded` — a third-party tab
  // has no business reading the account's code.
  { path: '/kybernos-cloud/referral', method: 'GET', guarded: true, run: referralRoute },
  // The Settings pages « My account » and « Referral » (account-pages.mjs). The reads hand out the account's data with its token, so they are strict (a request that names no origin is
  // refused); the one write (use somebody's referral code) needs the signed browser session like every write here.
  { path: '/kybernos-cloud/account', method: 'GET', guarded: true, strict: true, run: () => accountPages.account() },
  { path: '/kybernos-cloud/account/referral', method: 'GET', guarded: true, strict: true, run: () => accountPages.referral() },
  { path: '/kybernos-cloud/account/redeem', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 256, run: (req, body) => accountPages.redeem(req, body) },
  // Artifacts (phase A). `body: true` → the JSON body is read (bounded by `cap`)
  // and passed to the handler; the content can be a whole artifact in base64.
  { path: '/kybernos-cloud/artifacts', method: 'GET', guarded: true, run: artifactList },
  { path: '/kybernos-cloud/artifacts/push', method: 'POST', guarded: true, session: true, body: true, cap: ARTIFACT_CONTENT_MAX + 131072, run: artifactPush },
  { path: '/kybernos-cloud/artifacts/detail', method: 'POST', guarded: true, session: true, body: true, run: artifactDetail },
  // DSH chats → webapp: pushes the DIRECTORY of local sessions (metadata
  // only) to /v1/dsh/sessions; GET = state of the last push.
  // DSH chat detail: full content read IN PLACE, served only to the local
  // webapp origins (targeted CORS + guarded:false — the standard sameOrigin
  // would refuse the dev webapp on :8081).
  { path: '/kybernos-cloud/chats/detail', method: 'GET', guarded: false, cors: true, run: chatsDetail },
  { path: '/kybernos-cloud/chats', method: 'GET', guarded: true, run: chatsStatusRoute },
  { path: '/kybernos-cloud/chats/push', method: 'POST', guarded: true, session: true, run: chatsPushRoute },
  // Share of an artifact or a chat (core.shares). Three distinct paths.
  // Local chat → hosted session (prerequisite of sharing a chat).
  { path: '/kybernos-cloud/chat/ensure', method: 'POST', guarded: true, session: true, body: true, cap: 4194304, run: chatEnsure },
  { path: '/kybernos-cloud/shares', method: 'GET', guarded: true, run: shareGet },
  { path: '/kybernos-cloud/shares/set', method: 'POST', guarded: true, session: true, body: true, run: shareSet },
  { path: '/kybernos-cloud/shares/revoke', method: 'POST', guarded: true, session: true, body: true, run: shareRevoke },
  { path: '/kybernos-cloud/shares/comments', method: 'GET', guarded: true, run: shareComments },
  // Members of a space: real read; invitation and removal return
  // {ok:false,error:'indisponible'} as long as the server reserves them to the master key.
  { path: '/kybernos-cloud/members', method: 'GET', guarded: true, run: membersGet },
  // The Team console in the browser: a single-use link (60 s) requested from the server with the device token, never the token itself.
  { path: '/kybernos-cloud/console/link', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 2048, run: consoleLink },
  // The footer menu's catalogue, and the offers screens (public data of the server, no token sent).
  { path: '/kybernos-cloud/plans', method: 'GET', guarded: true, strict: true, run: plansRoute },
  { path: '/kybernos-cloud/offers', method: 'GET', guarded: true, strict: true, run: () => payments.offers() },
  // Buying, for the person's own space: the payment page, where it stands, opening it again, closing it, and the provider's page for the card (pay.mjs). Reading where a
  // payment stands can make the server apply it, so it asks for the signed session like the writes.
  { path: '/kybernos-cloud/billing/checkout', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body, deps) => payments.start(req, body, deps) },
  { path: '/kybernos-cloud/billing/checkout/status', method: 'GET', guarded: true, strict: true, session: true, run: (req) => payments.status(queryOf(req).get('session')) },
  { path: '/kybernos-cloud/billing/checkout/reopen', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body, deps) => payments.reopen(req, body, deps) },
  { path: '/kybernos-cloud/billing/checkout/cancel', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body) => payments.cancel(body) },
  { path: '/kybernos-cloud/billing/portal', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body, deps) => payments.portal(req, body, deps) },
  { path: '/kybernos-cloud/billing/change/preview', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body) => payments.preview(body) },
  // The card is charged here: `payments.change` asks for {confirm: true}, sent by the button that showed the amount.
  { path: '/kybernos-cloud/billing/change', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 1024, run: (req, body) => payments.change(body) },
  // The facts behind a refused model call (the quota notice): the active space's plan, its payment, and the windows of the person that are used up.
  { path: '/kybernos-cloud/quota', method: 'GET', guarded: true, run: quotaFacts },
  // Distinct paths: the router indexes by path, so a GET and a POST on one path would mask each other. The write is strict (a request that
  // names no origin is refused) and needs the signed session: it changes a file every agent reads, and an agent has a shell (L3-04).
  { path: '/kybernos-cloud/instructions', method: 'GET', guarded: true, run: instructionsRead },
  { path: '/kybernos-cloud/instructions/save', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 16384, run: instructionsSave },
  // Account memory (cloud feature no. 2): read, write, list and settings.
  // Each path is DISTINCT (the router indexes by path: two routes on
  // `/memory` would mask each other — observed by the host test).
  { path: '/kybernos-cloud/memory', method: 'GET', guarded: true, run: memoryRoute },
  { path: '/kybernos-cloud/memory/add', method: 'POST', guarded: true, session: true, body: true, run: memoryCreateRoute },
  { path: '/kybernos-cloud/memory/update', method: 'POST', guarded: true, session: true, body: true, run: memoryUpdateRoute },
  { path: '/kybernos-cloud/memory/no-expiry', method: 'POST', guarded: true, session: true, body: true, run: memoryNoExpiryRoute },
  { path: '/kybernos-cloud/memory/wipe', method: 'POST', guarded: true, session: true, body: true, run: memoryWipeRoute },
  { path: '/kybernos-cloud/memory/delete', method: 'POST', guarded: true, session: true, body: true, run: memoryDeleteRoute },
  // « Memory & Lessons learned » page: paginated/filtered list and settings.
  // Distinct paths (GET and POST cannot share a path).
  { path: '/kybernos-cloud/memory/list', method: 'GET', guarded: true, run: memoryListRoute },
  { path: '/kybernos-cloud/memory/noted', method: 'GET', guarded: true, run: memoryNotedRoute },
  { path: '/kybernos-cloud/memory/settings', method: 'GET', guarded: true, run: memorySettingsRoute },
  { path: '/kybernos-cloud/memory/settings/set', method: 'POST', guarded: true, session: true, body: true, run: memorySettingsSetRoute },
  // Search by meaning (off by default): status, then one indexing batch per POST — each batch calls the embeddings route.
  { path: '/kybernos-cloud/memory/index', method: 'GET', guarded: true, run: memoryIndexStatusRoute },
  { path: '/kybernos-cloud/memory/index/run', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: memoryIndexRunRoute },
  // Tidy up (near-duplicates): the last scan and the log, a scan (it only looks), what to apply / keep apart / undo.
  { path: '/kybernos-cloud/team/status', method: 'GET', guarded: true, run: teamStatusRoute },
  { path: '/kybernos-cloud/team/lessons', method: 'GET', guarded: true, run: teamListRoute },
  { path: '/kybernos-cloud/team/lessons/add', method: 'POST', guarded: true, session: true, body: true, cap: 16384, run: teamAddRoute },
  { path: '/kybernos-cloud/team/lessons/review', method: 'POST', guarded: true, session: true, body: true, cap: 16384, run: teamReviewRoute },
  { path: '/kybernos-cloud/team/lessons/retire', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: teamRetireRoute },
  { path: '/kybernos-cloud/team/lessons/delete', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: teamDeleteRoute },
  // Team skills: the server half only (files are read and written by kybernos-skills). A proposal carries up to 1 MiB of files.
  { path: '/kybernos-cloud/sharing', method: 'GET', guarded: true, run: sharingMineRoute },
  { path: '/kybernos-cloud/sharing/send', method: 'POST', guarded: true, session: true, body: true, cap: 1024 * 1024, run: sharingSendRoute },
  { path: '/kybernos-cloud/sharing/withdraw', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: sharingWithdrawRoute },
  { path: '/kybernos-cloud/sharing/community', method: 'GET', guarded: true, run: sharingCommunityRoute },
  { path: '/kybernos-cloud/sharing/community/item', method: 'GET', guarded: true, run: sharingCommunityItemRoute },
  { path: '/kybernos-cloud/sharing/community/installed', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: sharingCommunityInstalledRoute },
  { path: '/kybernos-cloud/team/skills', method: 'GET', guarded: true, run: teamSkillsListRoute },
  { path: '/kybernos-cloud/team/skills/item', method: 'GET', guarded: true, run: teamSkillsItemRoute },
  { path: '/kybernos-cloud/team/skills/add', method: 'POST', guarded: true, session: true, body: true, cap: 4 * 1024 * 1024, run: teamSkillsAddRoute },
  { path: '/kybernos-cloud/team/skills/review', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: teamSkillsReviewRoute },
  { path: '/kybernos-cloud/team/skills/retire', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: teamSkillsRetireRoute },
  { path: '/kybernos-cloud/team/skills/delete', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: teamSkillsDeleteRoute },
  // The Kybernos skill catalogue: the server half only (kybernos-skills writes the files). A fetch answers up to the files of one skill.
  { path: '/kybernos-cloud/skill-catalogue', method: 'GET', guarded: true, run: skillCatalogue.listRoute },
  { path: '/kybernos-cloud/skill-catalogue/fetch', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: skillCatalogue.fetchRoute },
  // Team automations: the server half only (the local automations are read and written by kybernos-plugin). A proposal is one definition, 8000 characters of prompt at most.
  { path: '/kybernos-cloud/team/automations', method: 'GET', guarded: true, run: teamAutomationsListRoute },
  { path: '/kybernos-cloud/team/automations/item', method: 'GET', guarded: true, run: teamAutomationsItemRoute },
  { path: '/kybernos-cloud/team/automations/check', method: 'POST', guarded: true, session: true, body: true, cap: 256 * 1024, run: teamAutomationsCheckRoute },
  { path: '/kybernos-cloud/team/automations/add', method: 'POST', guarded: true, session: true, body: true, cap: 256 * 1024, run: teamAutomationsAddRoute },
  { path: '/kybernos-cloud/team/automations/review', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: teamAutomationsReviewRoute },
  { path: '/kybernos-cloud/team/automations/retire', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: teamAutomationsRetireRoute },
  { path: '/kybernos-cloud/team/automations/delete', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: teamAutomationsDeleteRoute },
  // Kybernos connections: the account's connected apps. The routes sit here (the token does) and the connectors page calls them. A
  // link may carry the API key of a toolkit that has no OAuth, so its body is small and its handler never logs or echoes it.
  { path: '/kybernos-cloud/connections', method: 'GET', guarded: true, run: connections.listRoute },
  { path: '/kybernos-cloud/connections/apps', method: 'GET', guarded: true, run: connections.appsRoute },
  { path: '/kybernos-cloud/connections/logo', method: 'GET', guarded: true, raw: true, run: connections.logoRoute },
  { path: '/kybernos-cloud/connections/item', method: 'GET', guarded: true, run: connections.itemRoute },
  { path: '/kybernos-cloud/connections/tools', method: 'GET', guarded: true, run: connections.toolsRoute },
  { path: '/kybernos-cloud/connections/link', method: 'POST', guarded: true, session: true, body: true, cap: 16384, run: connections.linkRoute },
  { path: '/kybernos-cloud/connections/delete', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: connections.deleteRoute },
  // The Publish button of Creations: the pages the person has online, what a page would send, putting it online, taking it down.
  { path: '/kybernos-cloud/sites', method: 'GET', guarded: true, run: sitesListRoute },
  { path: '/kybernos-cloud/sites/plan', method: 'POST', guarded: true, session: true, body: true, cap: 8192, run: sitesPlanRoute },
  { path: '/kybernos-cloud/sites/publish', method: 'POST', guarded: true, session: true, body: true, cap: 8192, run: sitesPublishRoute },
  { path: '/kybernos-cloud/sites/remove', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: sitesRemoveRoute },
  // « Your setup » (setup-host.mjs): what this computer holds, a copy to or from another computer of the account, the file and its import. The file holds the person's databases:
  // the two rows that carry its bytes (`stream`) ask for the signed session too, reading included.
  { path: '/kybernos-cloud/setup', method: 'GET', guarded: true, run: () => setup.stateRoute() },
  { path: '/kybernos-cloud/setup/state', method: 'GET', guarded: true, run: (req) => setup.jobStateRoute(queryOf(req).get('id')) },
  { path: '/kybernos-cloud/setup/look', method: 'POST', guarded: true, session: true, body: true, cap: 1024, run: (req, body) => setup.lookRoute(body) },
  { path: '/kybernos-cloud/setup/copy', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: (req, body) => setup.copyRoute(body) },
  { path: '/kybernos-cloud/setup/stop', method: 'POST', guarded: true, session: true, body: true, cap: 1024, run: (req, body) => setup.stopRoute(body) },
  { path: '/kybernos-cloud/setup/undo', method: 'POST', guarded: true, session: true, body: true, cap: 1024, run: (req, body) => setup.undoRoute(body) },
  { path: '/kybernos-cloud/setup/save', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: (req, body) => setup.saveRoute(body) },
  { path: '/kybernos-cloud/setup/file', method: 'GET', guarded: true, session: true, stream: true, run: (req, res) => setup.fileRoute(queryOf(req).get('id'), res) },
  { path: '/kybernos-cloud/setup/upload', method: 'POST', guarded: true, session: true, run: (req) => setup.uploadRoute(req) },
  { path: '/kybernos-cloud/setup/open', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: (req, body) => setup.openRoute(body) },
  { path: '/kybernos-cloud/setup/read', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: (req, body) => setup.readRoute(body) },
  { path: '/kybernos-cloud/setup/import', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: (req, body) => setup.importRoute(body) },
  { path: '/kybernos-cloud/setup/job', method: 'POST', auth: localProgram, strict: true, noSession: "the cloud computer's own runner hands a copy of the setup here with no browser session (turnAuthorized is the handler's own check)", body: true, cap: 8192, run: setupJobRoute },
  { path: '/kybernos-cloud/memory/tidy', method: 'GET', guarded: true, run: memoryTidyRoute },
  { path: '/kybernos-cloud/memory/tidy/scan', method: 'POST', guarded: true, session: true, run: memoryTidyScanRoute },
  { path: '/kybernos-cloud/memory/tidy/apply', method: 'POST', guarded: true, session: true, body: true, cap: 65536, run: memoryTidyApplyRoute },
  { path: '/kybernos-cloud/memory/tidy/dismiss', method: 'POST', guarded: true, session: true, body: true, cap: 16384, run: memoryTidyDismissRoute },
  { path: '/kybernos-cloud/memory/tidy/undo', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: memoryTidyUndoRoute },
  { path: '/kybernos-cloud/memory/tidy/settings', method: 'POST', guarded: true, session: true, body: true, cap: 4096, run: memoryTidySettingsRoute },
]

const mountWebRoutes = (ctx, webServer) => {
  for (const route of ROUTES) {
    const handler = async (req, res) => {
      if (route.cors === true) {
        // Targeted CORS: only the known dev webapp origins — never
        // « * » (the content of conversations is local and private).
        // A page of any other origin, an opaque one (Origin: null, a sandboxed frame) included, is refused, and the header never says 'null': a browser lets an opaque page read that.
        // A request with no Origin (the GUI's own GET, a local process) is not a page of another site: it goes on to the route's other checks.
        const hasOrigin = req.headers !== undefined && req.headers !== null && typeof req.headers.origin === 'string'
        const origin = hasOrigin ? req.headers.origin : ''
        res.setHeader('Vary', 'Origin')
        if (hasOrigin && !DSH_CORS_ORIGINS.includes(origin)) return sendJson(res, 403, { ok: false, error: 'origine refusee' })
        if (hasOrigin) res.setHeader('Access-Control-Allow-Origin', origin)
        if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }
      }
      // A Host that is not this listener's is a rebound page: refused before anything is read, whatever the route (the open ones included).
      if (hostAllowed(req) !== true) return sendJson(res, 403, { ok: false, error: 'origine refusee' })
      noteListenPort(req)
      notePersonalPort()
      lastRequestAt = Date.now()
      // DSH registers one handler per exact path. Both verbs share all the same guards.
      const readVariant = req.method === 'GET' && typeof route.get === 'function'
      if (!readVariant && req.method !== route.method) return sendJson(res, 405, { ok: false, error: route.method + ' attendu' })
      // Kaby, its Telegram and WhatsApp doors and the Home computer belong to the account, not to a team: a team's own DSH does not serve them (the pages that draw them are left out of its profile too).
      if (pinnedSpace() !== '' && personalOnlyRoute(route.path) === true) return sendJson(res, 403, { ok: false, error: 'personal_only' })
      if (route.guarded === true && sameOrigin(req) === false) return sendJson(res, 403, { ok: false, error: 'origine refusee' })
      if (route.strict === true && sameOriginStrict(req) === false) return sendJson(res, 403, { ok: false, error: 'origine refusee' })
      if (route.session === true) {
        const refused = writeGuard(req)
        if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
      }
      if (route.confirm === true) {
        const body = await readJsonBody(req)
        if (body.confirm !== true) return sendJson(res, 400, { ok: false, error: 'confirmation requise : POST avec {"confirm":true}' })
      }
      try {
        // `body: true` → JSON body read here (bounded by `cap`) and passed to the
        // handler with the request; the other handlers ignore these arguments.
        if (route.stream === true) return await route.run(req, res)
        const body = !readVariant && route.body === true ? await readJsonBody(req, route.cap) : null
        const out = await pageLanguage.run(languageOfRequest(req), () => (readVariant ? route.get(req) : route.run(req, body)))
        if (route.raw === true) return sendRaw(res, out)
        sendJson(res, 200, out)
      } catch (e) {
        console.error('[kybernos-cloud] ' + route.path + ': ' + String((e && e.message) || e))
        sendJson(res, 500, { ok: false, error: 'internal error' })
      }
    }
    ctx.effect(() => webServer.register({ kind: 'exact', path: route.path, ...(route.auth === undefined ? {} : { auth: route.auth }), handler }), 'kybernos-cloud: route ' + route.path)
  }
  // « Mon GPU »: the engine's own calls (no Origin, no browser session): the route checks this computer's key itself (gpu-route.mjs).
  for (const path of [GPU_PATH + '/chat/completions', GPU_PATH + '/models']) {
    const handler = async (req, res) => {
      if (hostAllowed(req) !== true) return sendJson(res, 403, { ok: false, error: 'origine refusee' })
      noteListenPort(req)
      try { await gpuRoute.handle(req, res) } catch (e) {
        console.error('[kybernos-cloud] ' + path + ': ' + String((e && e.message) || e))
        if (!res.headersSent) sendJson(res, 500, { error: { message: 'internal error', type: 'kybernos_gpu', code: 'internal' } })
      }
    }
    // `auth: localProgram`: since engine 0.2.3 a route that does not say so needs a browser session, and the engine's own model call has none (seen
    // live 2026-12-11: « API key is invalid »). Loopback only; the handler then checks this computer's key in constant time.
    ctx.effect(() => webServer.register({ kind: 'exact', path, auth: localProgram, handler }), 'kybernos-cloud: route ' + path)
  }
  console.log('[kybernos-cloud] routes /kybernos-cloud/* enregistrees (start, poll, status, refresh, disconnect, models, models/sync, referral, artifacts, memory/*)')
}

// ── A narrow seam for sibling bundles ─────────────────────────────────────────────────────────────────────────────────
// A bundle that needs ONE authenticated call to the active server (kybernos-mobile: the phone link's pairing and relay tickets; kybernos-db: Publish onto the person's own cloud
// computer) reaches it through `globalThis[Symbol.for('kybernos.cloud')].call(path, { method, body })`. It never receives the account token: this file adds it. Only the routes
// below are reachable, so the seam is not a general proxy:
//   · /v1/remote/…                                                        the phone link (GET, POST, DELETE)
//   · /v1/workspaces/<the ACTIVE workspace>/team-space                    POST (publish onto a computer) and DELETE (give the space back, `?space=<id>` to name it)
//   · /v1/workspaces/<the ACTIVE workspace>/team-space/hosts              GET (the person's computers)
//   · /v1/calls/agent-sessions                                            POST only (kybernos-call, "full agent" mode: one short speech-agent session; docs/dev/call-agent-contract.md)
//   · /v1/calls/face-sessions, /v1/calls/face-wake                        POST only (kybernos-call, the Kybernos face of that mode: its address and a short token, and the wake-up of its card)
//   · /v1/calls/end                                                       POST only (kybernos-call: « this call is over », which stops the bill of the agent session and of the face on it)
//   · /v1/feedback/experience                                            POST only (kybernos-adaptive-ui: the anonymous totals of « Help improve Kybernos »)
//   · /v1/gpu/offer, /v1/gpu/models                                       GET only (kybernos-gpu: the Cloud GPU's offer and the text models of « Mon GPU »), billed space named
//   · /v1/gpu/jobs, /v1/gpu/jobs/<id>/end                                 POST only (kybernos-gpu: open one GPU task, say it is over); the task's data goes to the GPU, never here
//   · /v1/workspaces/<the ACTIVE workspace>/gpu/instances[/<id>], /gpu/policy   the workspace's GPU instances (GET, POST; PATCH, DELETE on one) and a team's GPU rules (GET, PUT)
// A path naming any other workspace is refused (`workspace_refused`): the active one is what the person chose, so a bundle cannot reach into another team. `workspace()` answers
// the id of that active workspace (an id, not a secret; null when signed out) so a caller can build the path.
const SEAM_PREFIXES = ['/v1/remote/']
const SEAM_METHODS = ['GET', 'POST', 'DELETE']
const SEAM_PATH = /^\/v1\/remote\/[A-Za-z0-9_\-/]{0,200}$/u
const TEAM_SPACE_PATH = /^\/v1\/workspaces\/([A-Za-z0-9_-]{1,64})\/team-space(\/hosts)?(\?space=[A-Za-z0-9][A-Za-z0-9_-]{0,63})?$/u
/** Which methods the team-space routes take: the computers are read with GET, a space is made with POST (no query) and given back with DELETE (query allowed). */
const teamSpaceMethodOk = (m, method) => (m[2] !== undefined ? method === 'GET' && m[3] === undefined : (method === 'POST' && m[3] === undefined) || method === 'DELETE')
const CALL_SESSION_PATHS = ['/v1/calls/agent-sessions', '/v1/calls/face-sessions', '/v1/calls/face-wake', '/v1/calls/end']
// The vault relay (vault lot 2): the person's own computer publishes what its vault holds (never a value), reads what their cloud computers ask, takes one and answers it.
// `?device=` (2026-12-11): the random id the computer keeps beside its vault, so the server lists and gives it only what its own vault holds (one list per computer of the person).
const VAULT_ME_PATH = /^\/v1\/me\/vault\/(catalogue|requests|requests\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(claim|result))(\?device=[A-Za-z0-9_-]{1,64})?$/u
const vaultMeMethodOk = (m, method) => (m[1] === 'catalogue' ? method === 'PUT' : m[1] === 'requests' ? method === 'GET' : method === 'POST')
/** The Cloud GPU (kybernos-gpu): a person's routes, with the method each takes; they name the active space in `x-kybernos-workspace` (its credits pay, its rules apply). */
const GPU_USER_PATH = /^\/v1\/gpu\/(offer|models|jobs|jobs\/[0-9a-f-]{36}\/end)$/u
const gpuUserMethodOk = (m, method) => (m[1] === 'offer' || m[1] === 'models' ? method === 'GET' : method === 'POST')
/** A workspace's GPU instances and a team's GPU rules. */
const GPU_WS_PATH = /^\/v1\/workspaces\/([A-Za-z0-9_-]{1,64})\/gpu\/(instances|instances\/[0-9a-f-]{36}|policy)$/u
const gpuWsMethodOk = (m, method) => (m[2] === 'instances' ? ['GET', 'POST'] : m[2] === 'policy' ? ['GET', 'PUT'] : ['PATCH', 'DELETE']).includes(method)
/** The anonymous totals of « Help improve Kybernos » (kybernos-adaptive-ui, its box ticked): POST only, at most 60 KB of fixed words the server checks again. */
const EXPERIENCE_PATH = '/v1/feedback/experience'
const experienceCall = async (options) => {
  const body = options?.body
  if (String(options?.method).toUpperCase() !== 'POST') return { status: 0, body: null, error: 'method_refused' }
  if (body === null || typeof body !== 'object' || Array.isArray(body) || JSON.stringify(body).length > 60000) return { status: 0, body: null, error: 'body_refused' }
  const state = readState()
  if (!isConnected(state)) return { status: 0, body: null, error: 'not_connected' }
  const r = await apiCall(EXPERIENCE_PATH, { method: 'POST', body, token: state.token, timeoutMs: 15000 })
  return { status: r.status, body: r.body, ...(r.error !== undefined ? { error: r.error } : {}) }
}
const cloudSeamCall = async (path, options) => {
  const p = typeof path === 'string' ? path : ''
  if (p === EXPERIENCE_PATH) return experienceCall(options)
  const callSession = CALL_SESSION_PATHS.includes(p)
  const vaultMe = VAULT_ME_PATH.exec(p)
  if (vaultMe !== null) return vaultMeCall(p, vaultMe, options)
  const remote = SEAM_PREFIXES.some((prefix) => p.startsWith(prefix)) === true && SEAM_PATH.test(p) === true && p.includes('//') !== true && p.includes('..') !== true
  const gpuUser = remote || callSession ? null : GPU_USER_PATH.exec(p)
  const gpuWs = remote || callSession || gpuUser !== null ? null : GPU_WS_PATH.exec(p)
  const team = (remote || callSession || gpuUser !== null) ? null : (gpuWs !== null ? gpuWs : TEAM_SPACE_PATH.exec(p))
  if (remote !== true && callSession !== true && gpuUser === null && team === null) return { status: 0, body: null, error: 'path_refused' }
  // The phone link pairs the account's phone with the DSH that asks: a team's own DSH has none.
  if (remote && pinnedSpace() !== '') return { status: 0, body: null, error: 'personal_only' }
  const o = options !== null && typeof options === 'object' ? options : {}
  const method = typeof o.method === 'string' ? o.method.toUpperCase() : 'GET'
  const methodOk = callSession ? method === 'POST' : remote ? SEAM_METHODS.includes(method) : gpuUser !== null ? gpuUserMethodOk(gpuUser, method) : gpuWs !== null ? gpuWsMethodOk(gpuWs, method) : teamSpaceMethodOk(team, method)
  if (methodOk !== true) return { status: 0, body: null, error: 'method_refused' }
  let body = null
  if (o.body !== undefined && o.body !== null) {
    if (typeof o.body !== 'object' || Array.isArray(o.body) || JSON.stringify(o.body).length > (callSession ? 16384 : 8192)) return { status: 0, body: null, error: 'body_refused' } // a call session carries the call's instructions (6000 characters, more once escaped)
    body = o.body
  }
  const state = readState()
  if (!isConnected(state)) return { status: 0, body: null, error: 'not_connected' }
  if (team !== null && team[1] !== espaceActif(state)) return { status: 0, body: null, error: 'workspace_refused' }
  const r = await apiCall(p, { method, body, token: state.token, timeoutMs: 15000, ...(gpuUser !== null ? { headers: spaceHeaders(state) } : {}) })
  return { status: r.status, body: r.body, ...(r.error !== undefined ? { error: r.error } : {}), ...(r.status === 0 ? { server: serverIdentity() } : {}) }
}
/** The person's own computer, for the vault relay: its routes only, with the person's token (a cloud computer has none of these: its vault is the person's computer's). */
const vaultMeCall = async (p, m, options) => {
  if (onThisCloudComputer()) return { status: 0, body: null, error: 'personal_only' }
  const o = options !== null && typeof options === 'object' ? options : {}
  const method = typeof o.method === 'string' ? o.method.toUpperCase() : 'GET'
  if (vaultMeMethodOk(m, method) !== true) return { status: 0, body: null, error: 'method_refused' }
  let body = null
  if (o.body !== undefined && o.body !== null) {
    if (typeof o.body !== 'object' || Array.isArray(o.body) || JSON.stringify(o.body).length > 300000) return { status: 0, body: null, error: 'body_refused' } // an answer of a site, at most 256 KB
    body = o.body
  }
  const state = readState()
  if (!isConnected(state)) return { status: 0, body: null, error: 'not_connected' }
  const r = await apiCall(p, { method, body, token: state.token, timeoutMs: 15000 })
  return { status: r.status, body: r.body, ...(r.error !== undefined ? { error: r.error } : {}) }
}
const onThisCloudComputer = () => { const me = computerSelf(); return me.api !== '' && me.token !== '' }
/** A cloud computer's own calls for the vault relay: its routes only, with the computer's token (`turnPlatform`), which is never handed out. Elsewhere: status 0. */
const VAULT_COMPUTER_PATH = /^\/v1\/computer\/vault\/(items(\?team=[a-z0-9][a-z0-9_-]{0,63})?|requests|requests\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/u
/** A cloud computer's own notification to its person's phone (kybernos-mobile, notify.mjs): POST only, one of two fixed sentences, nothing of a chat. */
const PUSH_COMPUTER_PATH = '/v1/computer/push'
const cloudSeamComputer = async (path, options) => {
  const p = typeof path === 'string' ? path : ''
  if (p === PUSH_COMPUTER_PATH) {
    if (!onThisCloudComputer()) return { status: 0, body: null, error: 'not_a_cloud_computer' }
    const b = options !== null && typeof options === 'object' ? options.body : null
    if (b === null || typeof b !== 'object' || !['approval', 'reply'].includes(b.kind)) return { status: 0, body: null, error: 'body_refused' }
    const r = await turnPlatform('POST', p, { token: String(b.token), kind: b.kind, lang: b.lang === 'fr' ? 'fr' : 'en' })
    return { status: r.status, body: r.json }
  }
  const m = VAULT_COMPUTER_PATH.exec(p)
  if (m === null) return { status: 0, body: null, error: 'path_refused' }
  const o = options !== null && typeof options === 'object' ? options : {}
  const method = typeof o.method === 'string' ? o.method.toUpperCase() : 'GET'
  if (method !== (m[1] === 'requests' ? 'POST' : 'GET')) return { status: 0, body: null, error: 'method_refused' }
  if (o.body !== undefined && o.body !== null && (typeof o.body !== 'object' || Array.isArray(o.body) || JSON.stringify(o.body).length > 80000)) return { status: 0, body: null, error: 'body_refused' }
  if (!onThisCloudComputer()) return { status: 0, body: null, error: 'not_a_cloud_computer' }
  const r = await turnPlatform(method, p, method === 'POST' ? (o.body ?? {}) : undefined)
  return { status: r.status, body: r.json }
}
const cloudSeamWorkspace = () => {
  try {
    const state = readState()
    return isConnected(state) ? espaceActif(state) : null
  } catch (e) { return null }
}
const publishCloudSeam = (target = globalThis) => {
  try { target[Symbol.for('kybernos.cloud')] = Object.freeze({ version: 1, call: cloudSeamCall, workspace: cloudSeamWorkspace, computer: cloudSeamComputer }) } catch (e) { /* a frozen global: the other bundles degrade */ }
}

// ── The person seam: who is signed in on this computer (the chat Journal records who decided) ──────────────────────────────────────────────────────
// `globalThis[Symbol.for('kybernos.person')].read()` answers `{ name, device }`, or null when nobody is signed in. `name` is how the account knows the person (the name they gave, else the
// address they signed up with); `device` is the label they gave THIS computer when they paired it. Never the id, the plan or the token. Both are flattened and cut: they go into a record
// that is read back later, and one day onto a page.
const PERSON_TEXT_MAX = 80
const personText = (value) => {
  if (typeof value !== 'string') return null
  const flat = value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/gu, ' ').trim()
  return flat === '' ? null : flat.slice(0, PERSON_TEXT_MAX)
}
const personSeamRead = () => {
  try {
    const state = readState()
    if (!isConnected(state)) return null
    const user = state.user !== null && typeof state.user === 'object' ? state.user : {}
    const name = personText(user.name) !== null ? personText(user.name) : personText(user.email)
    const device = personText(state.device_label)
    return name === null && device === null ? null : { name: name, device: device }
  } catch (e) { return null }
}
// `id()` is the account's own id, or null: two people may share a name, and a name changes. It is asked for apart, so that `read()` stays safe to show. The journal of the tables keeps
// it on this computer (kybernos-db core/sign.mjs), and Kybernos Gate names people by the same id.
const personSeamId = () => {
  try {
    const state = readState()
    return isConnected(state) && state.user !== null && typeof state.user === 'object' ? personText(state.user.id) : null
  } catch (e) { return null }
}
const PERSON_SEAM = Symbol.for('kybernos.person')
const publishPersonSeam = (target = globalThis) => {
  try { target[PERSON_SEAM] = Object.freeze({ version: 1, read: personSeamRead, id: personSeamId }) } catch (e) { /* a frozen global: the Journal records no name */ }
}

// ── The snapshots seam: a page that is shared as a link (the chat Journal; the shared dashboards later) ──────────────────────────────────────
// `globalThis[Symbol.for('kybernos.snapshots')]` gives a sibling bundle the three verbs of the server's `/v1/snapshots` (kybernos-server `docs/contract/snapshots.md`) and nothing else; the
// account token is added here and never handed over. Every verb answers `{ ok: true, … }` or `{ ok: false, error, message }`, never throws:
//   · status()                              what this account may do: `{ ok, available, allowed, maxBytes, maxCount, ttlDays, count, links: [{ id, url, expires, sealed, doc }] }`
//   · put({ id?, sealed, text, doc })       a new link (no `id`) or the replacement of one (`id`): `{ ok, id, url, expires, bytes }`; `doc` is `'dashboard'` or `'journal'`
//   · remove(id)                            takes a link down: `{ ok: true }`, or `error: 'not_found'` when it is already gone
// `error` is the server's own word (`invalid_snapshot`, `too_big`, `snapshot_limit`, `snapshots_not_in_plan`, `not_found`, `rate_limited`, …) or ours: `not_connected` (nobody is signed in:
// no network call), `not_on_this_server` (the server has no such route yet), `network` (it did not answer), `bad_request` (what was asked is not a link).
const SNAPSHOTS_SEAM = Symbol.for('kybernos.snapshots')
const SNAPSHOT_ID = /^[a-z2-7]{16}$/u
const SNAPSHOT_DOCS = ['dashboard', 'journal']
const SNAPSHOT_TIMEOUT_MS = 30000
const snapshotFailure = (res) => {
  if (res.status === 0) return { ok: false, error: 'network', message: String(res.error === undefined ? '' : res.error).slice(0, 200) }
  if (routeAbsent(res)) return { ok: false, error: 'not_on_this_server', message: 'This server has no shared links yet.' }
  const b = res.body !== null && typeof res.body === 'object' ? res.body : {}
  return { ok: false, error: typeof b.error === 'string' && b.error !== '' ? b.error.slice(0, 60) : 'http_' + res.status, message: typeof b.message === 'string' ? b.message.slice(0, 300) : '' }
}
const snapshotLink = (b) => ({ id: typeof b.id === 'string' ? b.id : null, url: typeof b.url === 'string' ? b.url : null, expires: typeof b.expires === 'string' ? b.expires : null, bytes: typeof b.bytes === 'number' ? b.bytes : null })
const snapshotsSeamStatus = async () => {
  try {
    const state = readState()
    if (!isConnected(state)) return { ok: false, available: false, error: 'not_connected', message: '' }
    const res = await apiCall('/v1/snapshots', { token: state.token, timeoutMs: 15000 })
    if (res.status !== 200) return { ...snapshotFailure(res), available: false }
    const b = res.body !== null && typeof res.body === 'object' ? res.body : {}
    const l = b.limits !== null && typeof b.limits === 'object' ? b.limits : {}
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
    const links = (Array.isArray(b.snapshots) ? b.snapshots : []).slice(0, 200).map((x) => (x !== null && typeof x === 'object' ? { ...snapshotLink(x), sealed: x.sealed === true, doc: typeof x.doc === 'string' ? x.doc : 'dashboard' } : null)).filter((x) => x !== null && x.id !== null)
    const allowed = b.allowed !== false
    return { ok: true, available: allowed, allowed: allowed, maxBytes: num(l.max_bytes), maxCount: num(l.max_count), ttlDays: num(l.ttl_days), count: num(l.count), links: links, ...(allowed ? {} : { error: 'snapshots_not_in_plan' }) }
  } catch (e) { return { ok: false, available: false, error: 'network', message: '' } }
}
const snapshotsSeamPut = async (input) => {
  try {
    const o = input !== null && typeof input === 'object' ? input : {}
    const doc = o.doc === undefined ? 'dashboard' : o.doc
    if (typeof o.sealed !== 'boolean' || typeof o.text !== 'string' || o.text === '' || SNAPSHOT_DOCS.includes(doc) !== true || (o.id !== undefined && (typeof o.id !== 'string' || SNAPSHOT_ID.test(o.id) !== true))) return { ok: false, error: 'bad_request', message: '' }
    const state = readState()
    if (!isConnected(state)) return { ok: false, error: 'not_connected', message: '' }
    const body = { sealed: o.sealed, text: o.text, doc: doc }
    const res = await apiCall('/v1/snapshots' + (o.id === undefined ? '' : '/' + o.id), { method: o.id === undefined ? 'POST' : 'PUT', token: state.token, body: body, timeoutMs: SNAPSHOT_TIMEOUT_MS })
    if (res.status !== 200 && res.status !== 201) return snapshotFailure(res)
    const link = snapshotLink(res.body !== null && typeof res.body === 'object' ? res.body : {})
    return link.id === null || link.url === null ? { ok: false, error: 'invalid_response', message: '' } : { ok: true, ...link }
  } catch (e) { return { ok: false, error: 'network', message: '' } }
}
const snapshotsSeamRemove = async (id) => {
  try {
    if (typeof id !== 'string' || SNAPSHOT_ID.test(id) !== true) return { ok: false, error: 'bad_request', message: '' }
    const state = readState()
    if (!isConnected(state)) return { ok: false, error: 'not_connected', message: '' }
    const res = await apiCall('/v1/snapshots/' + id, { method: 'DELETE', token: state.token, timeoutMs: 15000 })
    return res.status === 200 ? { ok: true } : snapshotFailure(res)
  } catch (e) { return { ok: false, error: 'network', message: '' } }
}
const publishSnapshotsSeam = (target = globalThis) => {
  try { target[SNAPSHOTS_SEAM] = Object.freeze({ version: 1, status: snapshotsSeamStatus, put: snapshotsSeamPut, remove: snapshotsSeamRemove }) } catch (e) { /* a frozen global: the Journal offers no link */ }
}

// ── The workspace members seam: read-only names for the active team ───────────────────────────────────────────
// `globalThis[Symbol.for('kybernos.workspaceMembers')]` is a frozen `{ version: 1, read }`.
// `read()` answers `{ teamId, members: [{ id, name }] }` or `null` when unknown/unavailable/refused. It never throws
// and exposes no token, email or role; it excludes owners and inactive members. No call happens on
// mount: the server is asked only when `read()` is called. The active space must be a non-personal team, the signed-in
// account must be a valid, named, active owner/admin matching the local active workspace role, and both the signed-in
// account and active team are re-read and compared after the server answer. Only UUID ids are emitted; names are
// flattened/cut and never derived from an email; unnamed or email-like names and missing/unknown roles or
// statuses are excluded. The signed-in account itself is never listed.
const WORKSPACE_MEMBERS_SEAM = Symbol.for('kybernos.workspaceMembers')
const WORKSPACE_MEMBERS_UUID = new RegExp('^' + UUID_SRC + '$', 'i')
const memberCleanName = (value) => {
  if (typeof value !== 'string') return ''
  return value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 120)
}
const workspaceMembersContext = (state, activeId) => {
  if (state === null || state === undefined || state === UNREADABLE || isConnected(state) !== true) return null
  const teamId = typeof activeId === 'string' ? activeId : espaceActif(state)
  if (typeof teamId !== 'string' || WORKSPACE_MEMBERS_UUID.test(teamId) !== true) return null
  const spaces = Array.isArray(state.workspaces) ? state.workspaces : []
  const team = spaces.find((w) => w !== null && typeof w === 'object' && w.id === teamId)
  if (team === undefined || team.personal !== false) return null
  if (team.role !== 'owner' && team.role !== 'admin') return null
  const user = state.user !== null && typeof state.user === 'object' && !Array.isArray(state.user) ? state.user : null
  if (user === null || typeof user.id !== 'string' || WORKSPACE_MEMBERS_UUID.test(user.id) !== true) return null
  const userName = memberCleanName(user.name)
  if (userName === '' || userName.includes('@')) return null
  if (typeof state.token !== 'string' || state.token === '') return null
  return { token: state.token, teamId, userId: user.id, userName, role: team.role }
}
/** Read-only member list of the active team; injectable state/api for the unit test. */
const readWorkspaceMembers = async (deps = {}) => {
  try {
    const getState = typeof deps.readState === 'function' ? deps.readState : readState
    const callApi = typeof deps.api === 'function' ? deps.api : apiCall
    const activeOf = typeof deps.activeId === 'function' ? deps.activeId : espaceActif
    const beforeState = await getState()
    const before = workspaceMembersContext(beforeState, activeOf(beforeState))
    if (before === null) return null
    const res = await callApi('/v1/workspaces/' + encodeURIComponent(before.teamId) + '/members', { token: before.token })
    if (res === null || typeof res !== 'object' || res.status !== 200 || res.body === null || typeof res.body !== 'object' || Array.isArray(res.body) || Array.isArray(res.body.members) !== true) return null
    const seen = new Set()
    const rows = []
    for (const raw of res.body.members) {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
      if (typeof raw.user_id !== 'string' || WORKSPACE_MEMBERS_UUID.test(raw.user_id) !== true) return null
      const role = raw.role
      if (role !== 'owner' && role !== 'admin' && role !== 'member') continue
      if (raw.status !== 'active') continue
      const name = memberCleanName(raw.name)
      if (name === '' || name.includes('@')) continue
      if (seen.has(raw.user_id)) return null
      seen.add(raw.user_id)
      rows.push({ id: raw.user_id, role, name })
    }
    const self = rows.find((m) => m.id === before.userId)
    if (self === undefined || self.name !== before.userName || self.role !== before.role) return null
    const afterState = await getState()
    const after = workspaceMembersContext(afterState, activeOf(afterState))
    if (after === null || after.token !== before.token || after.teamId !== before.teamId || after.userId !== before.userId || after.userName !== before.userName || after.role !== before.role) return null
    return {
      teamId: before.teamId,
      members: rows.filter((m) => m.role !== 'owner' && m.id !== before.userId).map((m) => ({ id: m.id, name: m.name })),
    }
  } catch (e) { return null }
}
/** Publishes the seam and answers the disposer (only if the seam is still ours). A frozen global is not an error. */
const publishWorkspaceMembersSeam = (target = globalThis, read = readWorkspaceMembers) => {
  const seam = Object.freeze({ version: 1, read: () => read() })
  try { target[WORKSPACE_MEMBERS_SEAM] = seam } catch (e) { return () => {} }
  return () => { try { if (target[WORKSPACE_MEMBERS_SEAM] === seam) delete target[WORKSPACE_MEMBERS_SEAM] } catch (e) { /* already gone */ } }
}

// ── The janitor seam: bounded, dirty-aware cleaning of the account memories ───────────────────────────────────────────
// kybernos-maintenance owns ONE host-level scheduler (janitor.mjs) and reaches this store through
// globalThis[Symbol.for('kybernos.janitor.memory')], a frozen { version: 1, enabled(), revision(), scanAndClean() }.
// SAME CONTRACT IN kybernos-memory (lessons). The janitor is the schedule/lock/backup/report layer; this file owns
// the data rules and reuses the paths that already exist (dedupe.mjs, pickAuto, applyGroups, tidy archive + Undo).
//
//   · SCAN-ONLY (apply !== true) IS INSPECT-ONLY: no Study-model call, no write of any kind — not even the tidy
//     scan side file — and no backup. A boot with the janitor mounted leaves no trace in the account and sends no
//     personal content anywhere. It only counts: exact duplicate groups (pass 1) and near-duplicate candidates.
//   · apply === true is the user's explicit approval (KYBERNOS_JANITOR=apply or the janitor state file). Then:
//       – a timestamped JSON backup of the rows as they were is written to options.backupPath BEFORE any change;
//       – pass 1 applies the store's OWN rule (findDuplicateGroups + pickAuto: tidy mode « auto », score >= 80);
//         only same-kind rows are compared; a pinned memory is the keeper of its group and is NEVER removed;
//         policies and explicit preferences are never touched outside that same-kind duplicate rule;
//       – pass 2 (Study model) runs only when the tidy `brain` setting is on and candidates exist, bounded to
//         20 candidates / 4 calls; only a « same » verdict is merged — « replaces » (a contradiction) is counted
//         in `conflicts` and both rows are KEPT, never auto-resolved; the keeper's own words are kept (a model
//         rewrite is never injected into the user's store);
//       – every removal goes through applyGroups, which writes the local tidy archive first (Undo, 30 days);
//       – at most `maxRemovals` items are removed (merges + archives counted together) and every number is returned.
//   · Expired ephemeral memories (expires_at / retention_days) are the SERVER's retention business: this seam
//     invents no TTL and never deletes on age alone.
//   · Nothing throws across the boundary: every failure returns { ok: false, error } and the store is untouched
//     (the backup is written before the first write; a refused backup stops the run before any change).
const JANITOR_MEMORY_BOUNDS = Object.freeze({ maxInspected: 200, maxCandidates: 20, maxModelCalls: 4, maxRemovals: 20 })
const JANITOR_MEMORY_SEAM = Symbol.for('kybernos.janitor.memory')

/** The janitor's bounds, never wider than the product defaults, whatever a caller asks. */
const janitorBounds = (bounds) => {
  const b = bounds !== null && typeof bounds === 'object' ? bounds : {}
  const num = (key, fallback) => (Number.isFinite(b[key]) && b[key] >= 0 ? Math.min(Math.floor(b[key]), fallback) : fallback)
  return {
    maxInspected: num('maxInspected', JANITOR_MEMORY_BOUNDS.maxInspected),
    maxCandidates: num('maxCandidates', JANITOR_MEMORY_BOUNDS.maxCandidates),
    maxModelCalls: num('maxModelCalls', JANITOR_MEMORY_BOUNDS.maxModelCalls),
    maxRemovals: num('maxRemovals', JANITOR_MEMORY_BOUNDS.maxRemovals),
  }
}

/** The memory rows the user and the model see, as dedupe items (bucket = kind: a policy only meets a policy). */
const janitorMemoryItems = () => memoryCache.account.map((m) => ({ id: m.id, content: m.content, createdAt: m.createdAt, pinned: m.pinned === true, bucket: m.kind }))

/** A stable hash of those rows: SYNCHRONOUS and no network (what the janitor compares between two runs). */
const janitorMemoryRevision = () => {
  try {
    if (!Array.isArray(memoryCache.account) || memoryCache.account.length === 0) return null
    const rows = memoryCache.account.map((m) => [String(m.id), String(m.content === undefined ? '' : m.content), m.pinned === true ? 1 : 0, String(m.kind === undefined ? '' : m.kind)])
    rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    return createHash('sha1').update(JSON.stringify(rows)).digest('hex')
  } catch (e) { return null }
}

/** enabled(): a connected account, the memories switch on, and NOT a team space. No network, never throws. */
const janitorMemoryEnabled = () => {
  try {
    if (isConnected(readState()) !== true) return false
    if (readMemorySettings().memories !== true) return false
    return spaceOf(readStateForSpace()) !== 'team'
  } catch (e) { return false }
}

/** The backup file, written atomically, next to everything else the janitor asked for. */
const writeJanitorBackup = (file, payload) => {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + '.tmp-' + String(process.pid)
  try {
    writeFileSync(tmp, JSON.stringify({ at: new Date().toISOString(), ...payload }, null, 2) + '\n', { mode: 0o600 })
    renameSync(tmp, file)
  } catch (e) {
    try { rmSync(tmp, { force: true }) } catch (e2) { /* nothing to clean */ }
    throw e
  }
}

/** The Study model's judgement of at most `maxCandidates` pairs, bounded by `maxModelCalls`. Never called in scan-only. */
const janitorJudgePairs = async (pairs, maxCalls) => {
  const model = { route: null, calls: 0 }
  const verdicts = []
  const route = studyModel()
  const llm = tidyLlm()
  if (route === '' || llm === undefined) return { model, verdicts }
  model.route = route
  for (let at = 0; at < pairs.length && model.calls < maxCalls; at += BRAIN_BATCH) {
    const batch = pairs.slice(at, at + BRAIN_BATCH)
    const res = await askModel(llm, route, brainPrompt(batch, 'memories'), { timeoutMs: BRAIN_TIMEOUT_MS })
    if (res.error !== undefined) break
    model.calls += 1
    const parsed = parseVerdicts(res.text, batch.length, MEMORY_MAX_CONTENT)
    batch.forEach((pair, index) => verdicts.push({ pair, verdict: parsed[index] }))
  }
  return { model, verdicts }
}

/**
 * The janitor's cleaning pass. See the contract above: scan-only inspects and counts, apply writes a backup
 * first then merges through applyGroups. Returns the numbers the janitor reports, or { ok: false, error }.
 */
const janitorMemoryScanAndClean = async (options = {}) => {
  try {
    const opts = options !== null && typeof options === 'object' ? options : {}
    const bounds = janitorBounds(opts.bounds)
    const apply = opts.apply === true
    const now = Date.now()
    const state = readState()
    if (isConnected(state) !== true) return { ok: false, unavailable: true, error: 'not_connected' }
    if (readMemorySettings().memories !== true) return { ok: false, unavailable: true, error: 'memoires_desactivees' }
    if (spaceOf(readStateForSpace()) === 'team') return { ok: false, unavailable: true, error: 'espace_equipe' }
    // The rows as the user sees them: a stale cache is refreshed (the janitor only gets here when it is due).
    await refreshMemoryCache(state, true)
    // A forced refresh that failed means the rows we hold may be stale: report it, never work on a stale picture.
    if (memoryCache.error !== null) return { ok: false, unavailable: true, error: memoryCache.error }
    const all = janitorMemoryItems()
    const inspectedItems = all.slice(0, bounds.maxInspected)
    const before = { items: all.length, chars: all.reduce((n, it) => n + String(it.content).length, 0) }
    const t = tidyState()
    // Pass 1 — deterministic and local.
    const local = findDuplicateGroups(inspectedItems).filter((g) => t.dismissed.indexOf(g.id) < 0)
    const taken = new Set(local.flatMap((g) => g.items.map((i) => i.id)))
    // Candidates for pass 2 — collected in every mode, asked only when the user approved an applying run.
    const unclear = unclearPairs(inspectedItems, { taken, max: bounds.maxCandidates }).filter((p) => t.dismissed.indexOf(p.id) < 0)
    const model = { route: null, calls: 0 }
    // A pass-1 « clash » (one text says « not », or the numbers differ) is a contradiction dedupe.mjs has already
    // refused to call a duplicate: it is COUNTED and both rows are kept, and the model is never asked to override it.
    const conflictIds = new Set(unclear.filter((p) => p.why === 'negation' || p.why === 'number').map((p) => p.id))
    const judgeable = unclear.filter((p) => !conflictIds.has(p.id))
    const semantic = []
    if (apply === true && t.settings.brain === true && judgeable.length > 0) {
      const judged = await janitorJudgePairs(judgeable, bounds.maxModelCalls)
      model.route = judged.model.route
      model.calls = judged.model.calls
      for (const judgedPair of judged.verdicts) {
        const p = judgedPair.pair
        const v = judgedPair.verdict
        if (v.verdict === 'replaces') { conflictIds.add(p.id); continue }   // a contradiction: counted, both rows kept
        if (v.verdict !== 'same') continue
        const pinned = [p.a, p.b].filter((x) => x.pinned === true)
        const newest = (parseWhen(p.a.createdAt) || 0) <= (parseWhen(p.b.createdAt) || 0) ? p.b : p.a
        const keeper = pinned.length > 0 ? pinned[0] : newest
        const other = keeper.id === p.a.id ? p.b : p.a
        if (other.pinned === true) continue   // never remove a pinned memory
        semantic.push({
          id: p.id, keeperId: keeper.id, type: 'merge', by: 'brain', score: null, saves: 1,
          items: [
            { id: keeper.id, content: keeper.content, createdAt: keeper.createdAt, pinned: keeper.pinned, keep: true, like: p.like / 100 },
            { id: other.id, content: other.content, createdAt: other.createdAt, pinned: other.pinned, keep: false, like: p.like / 100 },
          ],
        })
      }
    }
    // What may be applied: the store's own « merge without asking » rule decides pass 1 (mode « auto »); pass 2
    // only adds the model's « same » verdicts, and the janitor's removals budget caps the whole run.
    const order = apply === true && t.settings.mode === 'auto' ? [...pickAuto(local, t.settings), ...semantic.slice(0, AUTO_MAX_BRAIN_MERGES)] : []
    const picked = []
    let removals = 0
    for (const group of order) {
      const r = Math.max(0, group.items.length - 1)
      if (r === 0) continue
      if ((picked.length + 1) + (removals + r) > bounds.maxRemovals) continue
      picked.push(group)
      removals += r
    }
    let merges = 0
    let archives = 0
    let backupPath = null
    const counts = () => ({ ok: false, before, after: before, inspected: inspectedItems.length, candidates: unclear.length, merges, archives, conflicts: conflictIds.size, model: { route: model.calls > 0 ? model.route : null, calls: model.calls }, backupPath })
    if (apply === true && picked.length > 0) {
      if (typeof opts.backupPath !== 'string' || opts.backupPath.trim() === '') return { ...counts(), error: 'backup_requis' }
      writeJanitorBackup(opts.backupPath, { kind: 'memory', rows: memoryCache.account })
      backupPath = opts.backupPath
      // The store's own scan record: applyGroups re-checks every group against the rows it reads NOW.
      t.scan = { at: new Date(now).toISOString(), total: all.length, unclear: unclear.length, groups: [...local, ...semantic] }
      writeTidy(t)
      const done = await applyGroups(state, picked.map((g) => ({ id: g.id, keep: g.keeperId })), 'janitor', now)
      if (done.error !== undefined) return { ...counts(), error: done.error }
      let partial = false
      for (const r of done.results) {
        if (r.ok === true) { merges += 1; archives += Number.isFinite(r.removed) ? r.removed : 0 }
        else partial = true
      }
      if (partial) return { ...counts(), error: 'merge_partiel' }
    }
    if (merges > 0) await refreshMemoryCache(state, true)
    const remaining = janitorMemoryItems()
    const after = { items: remaining.length, chars: remaining.reduce((n, it) => n + String(it.content).length, 0) }
    return {
      ok: true, before, after,
      inspected: inspectedItems.length, candidates: unclear.length,
      merges, archives, conflicts: conflictIds.size,
      model: { route: model.calls > 0 ? model.route : null, calls: model.calls },
      backupPath, changed: merges > 0, protectedViolations: [],
    }
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) }
  }
}

// ── The memories tidy seam: memory_tidy (kybernos-memory) runs this tidy-up now ──────────────────────────────────────
// globalThis[Symbol.for('kybernos.memoriesTidy')] is a function ({ dryRun }) => Promise<{ ok, before, after, merged, suggestions, error }>:
// the run of "Clean up now" (trigger 'tool', the person's settings: auto or ask, brain on or off), or with `dryRun` a look that writes
// nothing and asks no model. Counts only: no memory text and never the account token leave this bundle. Not connected answers
// { ok: false, error: 'not_connected' }, which the caller says as a plain line. Removed when the plugin unloads.
const MEMORIES_TIDY_SEAM = Symbol.for('kybernos.memoriesTidy')

const memoriesTidyNow = async (options) => {
  const dryRun = options !== null && typeof options === 'object' && options.dryRun === true
  try {
    if (spaceOf(readStateForSpace()) === 'team') return { ok: false, error: 'espace_equipe' }
    const state = readState()
    if (isConnected(state) !== true) return { ok: false, error: 'not_connected' }
    if (readMemorySettings().memories !== true) return { ok: false, error: 'memoires_desactivees' }
    if (dryRun) {
      if (tidyFlags.running) return { ok: false, error: 'deja_en_cours' }
      await refreshMemoryCache(state, true)
      if (memoryCache.error !== null && memoryCache.account.length === 0) return { ok: false, error: String(memoryCache.error) }
      const t = tidyState()
      const items = memoryCache.account.map((m) => ({ id: m.id, content: m.content, createdAt: m.createdAt, pinned: m.pinned === true, bucket: m.kind }))
      const local = findDuplicateGroups(items).filter((g) => t.dismissed.indexOf(g.id) < 0)
      const picked = pickAuto(local, t.settings)
      const removals = picked.reduce((n, g) => n + g.items.length - 1, 0)
      return { ok: true, dryRun: true, before: items.length, after: items.length - removals, merged: picked.length, suggestions: local.length - picked.length, error: null }
    }
    const res = await tidyRun(state, 'tool')
    if (res.ok !== true) return { ok: false, error: String(res.error) }
    const studyError = res.brain.error === null || res.brain.error === 'pas_de_modele_detude' ? null : String(res.brain.error)
    return { ok: true, before: res.counts.before, after: res.counts.after, merged: res.auto.groups, suggestions: res.groups.length, error: studyError }
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e).slice(0, 160) }
  }
}

/** Publishes the seam and answers what takes it off again (only if it is still ours). A frozen global is not an error. */
const publishMemoriesTidySeam = (target = globalThis) => {
  const seam = (options) => memoriesTidyNow(options)
  try { target[MEMORIES_TIDY_SEAM] = seam } catch (e) { return () => {} }
  return () => { try { if (target[MEMORIES_TIDY_SEAM] === seam) delete target[MEMORIES_TIDY_SEAM] } catch (e) { /* already gone */ } }
}

const janitorMemorySeam = () => Object.freeze({
  version: 1,
  enabled: janitorMemoryEnabled,
  revision: janitorMemoryRevision,
  scanAndClean: janitorMemoryScanAndClean,
})

/** Publishes (or republishes) the seam. Last writer wins; a frozen global is not an error. */
const publishJanitorSeam = (target = globalThis) => {
  try { target[JANITOR_MEMORY_SEAM] = janitorMemorySeam() } catch (e) { /* a frozen global: the janitor degrades to "no seam" */ }
}

export function apply(ctx) {
  hostCtx = ctx
  try { publishCloudSeam() } catch (e) { console.error('[kybernos-cloud] seam: ' + String((e && e.message) || e)) }
  try { publishJanitorSeam() } catch (e) { console.error('[kybernos-cloud] janitor seam: ' + String((e && e.message) || e)) }
  try { publishPersonSeam() } catch (e) { console.error('[kybernos-cloud] person seam: ' + String((e && e.message) || e)) }
  try { publishSnapshotsSeam() } catch (e) { console.error('[kybernos-cloud] snapshots seam: ' + String((e && e.message) || e)) }
  try { ctx.effect(() => publishWorkspaceMembersSeam(), 'kybernos-cloud: workspace members seam') } catch (e) { console.error('[kybernos-cloud] workspace members seam: ' + String((e && e.message) || e)) }
  try { ctx.effect(() => publishMemoriesTidySeam(), 'kybernos-cloud: memories tidy seam') } catch (e) { console.error('[kybernos-cloud] memories tidy seam: ' + String((e && e.message) || e)) }
  // The other bundles ask here whether the active space is a team (kybernos-memory cuts its lessons there).
  try { publishSpaceSeam(() => spaceOf(readStateForSpace()), globalThis, () => pinnedSpace() !== '') } catch (e) { console.error('[kybernos-cloud] space seam: ' + String((e && e.message) || e)) }
  // Before anything can use a token: a connection of another server (an install from before the new server became the default) is set aside.
  const aside = setAsideForeignConnection()
  if (ctx.get('webServer') !== undefined) mountWebRoutes(ctx, ctx.get('webServer'))
  else ctx.inject(['webServer'], (hostCtx) => mountWebRoutes(ctx, hostCtx.webServer))
  // Memory: the chunk in the prompt, the two tools, the end-of-turn
  // capture. Each mount is independent and tolerates the absence of its service.
  try { mountTurnGate(ctx) } catch (e) { console.error('[kybernos-cloud] turn gate: ' + String((e && e.message) || e)) }
  try { mountAutomationApprovals() } catch (e) { console.error('[kybernos-cloud] automation approvals: ' + String((e && e.message) || e)) }
  try { mountRunFiles() } catch (e) { console.error('[kybernos-cloud] team run files: ' + String((e && e.message) || e)) }
  try { mountMemoryPrompt(ctx) } catch (e) { console.error('[kybernos-cloud] memory prompt: ' + String((e && e.message) || e)) }
  try { mountChatSpace(ctx) } catch (e) { console.error('[kybernos-cloud] the turns are not held to the model route: ' + String((e && e.message) || e)) }
  try { mountWorkspaceRequestHeaders(ctx, { home: dshHome(), expectedBaseURL: () => baseUrl(readState()) }) } catch { /* Optional on engines without the transport hook. */ }
  try { mountKybyNative(ctx) } catch (e) { console.error('[kybernos-cloud] native Kaby: ' + String((e && e.message) || e)) }
  try { mountKabyJournal(ctx) } catch (e) { console.error('[kybernos-cloud] Kaby journal: ' + String((e && e.message) || e)) }
  try { mountKabyKnowledge(ctx) } catch (e) { console.error('[kybernos-cloud] Kaby knowledge: ' + String((e && e.message) || e)) }
  try { mountKabyAccount(ctx) } catch (e) { console.error('[kybernos-cloud] Kaby account: ' + String((e && e.message) || e)) }
  try { mountKabySites(ctx) } catch (e) { console.error('[kybernos-cloud] Kaby sites: ' + String((e && e.message) || e)) }
  try { mountKabyImages(ctx) } catch (e) { console.error('[kybernos-cloud] Kaby images: ' + String((e && e.message) || e)) }
  try { mountKabyShop(ctx) } catch (e) { console.error('[kybernos-cloud] Kaby shop: ' + String((e && e.message) || e)) }
  try { mountMemoryTools(ctx) } catch (e) { console.error('[kybernos-cloud] memory tools: ' + String((e && e.message) || e)) }
  try { mountComputerTaskTool(ctx) } catch (e) { console.error('[kybernos-cloud] cloud computer task tool: ' + String((e && e.message) || e)) }
  try { mountBusinessReport(ctx) } catch { console.error('[kybernos-cloud] business report unavailable') }
  try { connections.mount(ctx) } catch (e) { console.error('[kybernos-cloud] connections: ' + String((e && e.message) || e)) }
  try { mountMemoryCapture(ctx) } catch (e) { console.error('[kybernos-cloud] memory capture: ' + String((e && e.message) || e)) }
  try { mountMemoryRefresh(ctx) } catch (e) { console.error('[kybernos-cloud] memory refresh: ' + String((e && e.message) || e)) }
  try { mountTidySchedule(ctx) } catch (e) { console.error('[kybernos-cloud] scheduled tidy-up: ' + String((e && e.message) || e)) }
  try { mountProfileRefresh(ctx) } catch (e) { console.error('[kybernos-cloud] periodic profile read: ' + String((e && e.message) || e)) }
  try { mountCatalogueSweep(ctx) } catch (e) { console.error('[kybernos-cloud] skill catalogue revocations: ' + String((e && e.message) || e)) }
  try { ctx.inject(['workspaceRegistry'], (scope) => { const timer = setTimeout(() => { setup.recover().catch((e) => console.error('[kybernos-cloud] setup recovery: ' + String((e && e.message) || e))) }, 5000); timer.unref(); scope.effect(() => () => clearTimeout(timer), 'kybernos-cloud: setup recovery') }) } catch (e) { console.error('[kybernos-cloud] setup recovery: ' + String((e && e.message) || e)) }
  try { mountTeamIdle() } catch (e) { console.error('[kybernos-cloud] team DSH idle stop: ' + String((e && e.message) || e)) }
  autoImportAtBoot(ctx, aside)
}

// Exported for the out-of-DSH test (scripts/test-cloud-host.mjs): no other
// public surface is promised.
export { chatFacts, chatPrices, cheapestChat, creationEntry, reasoningEffortsOf } from './model-catalogue.mjs'
export {
  cloudSeamCall, publishCloudSeam, SEAM_PREFIXES, publishDecideSeam, DECIDE_SEAM, POLICY_SEAM, BUDGET_SEAM, budgetRefuses, publishJanitorSeam, JANITOR_MEMORY_SEAM, publishMemoriesTidySeam, MEMORIES_TIDY_SEAM, memoriesTidyNow, publishPersonSeam, PERSON_SEAM, personSeamRead, publishSnapshotsSeam, SNAPSHOTS_SEAM,
  WORKSPACE_MEMBERS_SEAM, publishWorkspaceMembersSeam, readWorkspaceMembers,
  dshHome, resolveApi, stateFile, server, serverApply, serverRoute, deviceLabel, publicState, ROUTES, importCatalog, CRED_REF, PROVIDER_ID, connections,
  // Keeping the picture of the account current (test: kybernos-cloud/test-profile-refresh.mjs).
  profileRefreshTick, PROFILE_REFRESH_TUNING, ROUTE_REPAIR_TUNING, sameOrigin, hostAllowed,
  // The strict origin guard (test: kybernos-cloud/test-console-link.mjs).
  sameOriginStrict,
  // Memory — exported for the host suite (fake server, no real API).
  consoleLink, openExternal, plansRoute,
  asMemory, validateMemory, createMemory, patchMemory, deleteMemory, searchMemories, spaceOf, readStateForSpace, MEMORY_TEAM_NOTE, TEAM_SPACE_REFUSAL,
  sanitizeMemory, sortMemories, renderMemoryChunk, renderMemoryPrompt, MEMORY_MARKER, MEMORY_OFF_MARKER, RELEVANCE_TUNING, noteUserTurn, userPromptText, pickRelevant, sessionQuery, sessionPick,
  embedTexts, putEmbedding, meaningStatus, indexMemories, findByMeaning, meaningCache, EMBED_DIM, EMBED_MODEL,
  teamCache, teamPickStore, refreshTeamCache, emptyTeamCache, teamSelection, renderTeamPrompt, activeKybersOf, lessonsSwitches, TEAM_RELEVANCE,
  tidyScan, tidyRun, tidyApply, tidyUndo, tidyDismiss, tidySettings, tidyTick, tidyView, tidyFlags, TIDY_TUNING, TIDY_MAX_REMOVALS, studyModel,
  refreshMemoryCache, memoryCache, computerTaskModel, computerPlanPaid,
  emptyMemoryCache, bumpMemoryCache, localLessons, localKybers, stateKyberMap,
  listMemories, lastTurnText, isLasting, keepCaptured, nearKnown, CAPTURE_PROMPT, memoryWriteTool, memorySearchTool, MEMORY_KINDS, MEMORY_SOURCES,
  captureTurn, lastCapture, extractFacts, capturePromptFor, stripMemoryBlock, normalizeMemory,
  MEMORY_MAX_CONTENT, MEMORY_MAX_INJECT_CHARS, MEMORY_CORE_CHARS, MEMORY_TUNING,
  selectForPrompt, planInjection, readMemorySettings, noteOrigins, noteNoted, originOf, scheduleMemoryRefresh, parseWhen, readLookups,
}
