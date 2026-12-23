#!/usr/bin/env node
// Real Kybernos server fixture for a two-process DSH access trial.
//
//   node pilot/auth/start.mjs /absolute/path/to/kybernos-server
//   node pilot/auth/start.mjs /absolute/path/to/kybernos-server --business-login
//
// It boots the server's own vitest harness against an embedded Postgres in a
// throwaway temp directory, creates a team (alice, ben) and a separate
// workspace owner (dana), then serves a tiny loopback API:
//
//   GET  /me      Authorization: Bearer <alice|ben>
//                 -> 200 {id:"alice"|"ben", space:"north"}, a south owner or 403
//   GET  /principal -> actual user id, workspace id and role (noncached)
//   GET  /business-principal -> same, for owner|ben and only the business workspace
//   POST /sign-in  {email,password} (--business-login only)
//                 -> 200 {token} after the real password and second-factor routes
//   POST /v1/chat/completions (--business-login only, TEST-ONLY loopback)
//                 -> real harness route with the synthetic model; responses
//                    carry X-Pilot-Engine: fixture and are scripted, not inference
//   GET  /business-usage (--business-login only; active owner token)
//                 -> {calls, correct}: ledger rows count and synthetic proof
//   POST /sign-out -> end only the supplied synthetic login
//   POST /revoke  Authorization: Bearer <alice>
//                 -> removes ben from "north"; 200 on success
//
// Every /me checks the real Kybernos session (GET /v1/me) and the real
// workspace membership (GET /v1/workspaces) on each call; nothing is cached.
// The last line on stdout is JSON {url, alice, ben, dana, space}; with
// --business-login it also carries businessSpace and login{email,password} for
// a fresh synthetic team owner. Those values are synthetic boot secrets and
// are never printed anywhere else. With --business-login the owner has a real
// second factor, and ben is a real member of the owner's new team workspace.
//
// It stays up until stdin closes, then closes the HTTP server, drops the
// database, stops Postgres and removes its temp directory.
//
// No source file of the server is changed, no .env is read, no dependency is
// installed, and no remote service is contacted.

import { createServer } from "node:http"
import { platform, registerComputer, scriptedJson, withFailover } from './cloud-fixture.mjs'
import { randomBytes } from "node:crypto"
import { existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, isAbsolute, join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import {
  PILOT_ENGINE_HEADER,
  PILOT_ENGINE_VALUE,
  SYNTHETIC_MODEL,
  isSyntheticChatRequest,
  syntheticEngineResponse,
} from "./shared.mjs"

const CHAT_COMPLETIONS_PATH = "/v1/chat/completions"
const CHAT_BODY_LIMIT = 64 * 1024

const die = (message, code = 1) => {
  process.stderr.write(`kb-auth-fixture: ${message}\n`)
  process.exit(code)
}

const arg = process.argv[2]
if (typeof arg !== "string" || !arg.startsWith("/")) {
  die(
    "usage: node pilot/auth/start.mjs /absolute/path/to/kybernos-server [--business-login]",
    2,
  )
}
const deviceContract = process.argv[3] === "--device-contract"
const fleetContract = process.argv[3] === "--fleet-contract"
const threeMembers = process.argv[3] === "--three-members"
if (process.argv.length > 3 && !threeMembers && !fleetContract && !deviceContract && process.argv[3] !== "--business-login") {
  die(
    "usage: node pilot/auth/start.mjs /absolute/path/to/kybernos-server [--business-login]",
    2,
  )
}
const businessLogin = process.argv[3] === "--business-login"
if (!fleetContract && process.stdout.isTTY) {
  die("stdout must be a pipe: the JSON line carries the synthetic session tokens", 2)
}
let serverRoot
try {
  serverRoot = realpathSync(resolve(arg))
} catch {
  die(`server path not found: ${arg}`)
}
if (!existsSync(join(serverRoot, "package.json"))) {
  die(`not a kybernos-server checkout: ${arg}`)
}

// A throwaway TMPDIR: embedded Postgres and any other temp file stay inside it.
const tempBase = realpathSync(tmpdir())
const tempRoot = mkdtempSync(join(tempBase, "kb-auth-fixture-"))
process.env.TMPDIR = tempRoot
process.env.TMP = tempRoot
process.env.TEMP = tempRoot

// Keep the process away from the caller's environment: no real secret, no
// database URL, no .env value can leak into the server modules.
const KEEP = new Set([
  "PATH",
  "HOME",
  "TMPDIR",
  "TMP",
  "TEMP",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TZ",
  "USER",
  "LOGNAME",
  "SHELL",
  "SYSTEMROOT",
  "COMSPEC",
  "WINDIR",
  "LD_LIBRARY_PATH",
  "DYLD_LIBRARY_PATH",
])
for (const key of Object.keys(process.env)) {
  if (!KEEP.has(key)) delete process.env[key]
}
process.env.NODE_ENV = "test"
process.env.MAIL_TRANSPORT = "none"

const importServer = (relative) => import(pathToFileURL(join(serverRoot, relative)).href)

let pgServer
let emptyDb
let db
let harness
let business = null
let lastUsedTotpStep = -1
let totpForStep = null
let httpServer
let shuttingDown = false
let ready = false
let pendingStop = null
let cleaned = false
let stopPromise = null

function removeTempRoot() {
  if (typeof tempRoot !== "string" || !isAbsolute(tempRoot)) return
  try {
    const real = realpathSync(tempRoot)
    if (real !== tempRoot) return
    if (dirname(real) !== tempBase) return
    if (!basename(real).startsWith("kb-auth-fixture-")) return
    rmSync(real, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
  } catch {}
}

async function cleanup() {
  if (cleaned) return
  cleaned = true
  try {
    if (httpServer !== undefined) {
      httpServer.close()
      httpServer.closeAllConnections?.()
    }
  } catch {}
  try {
    if (db !== undefined) await db.drop()
  } catch {}
  try {
    if (pgServer !== undefined) await pgServer.stop()
  } catch {}
  removeTempRoot()
}

async function stop(code) {
  // One shutdown, whatever the number of triggers (stdin end + close, a
  // signal, a pending stop at startup): the first owns the exit status.
  if (stopPromise !== null) return stopPromise
  shuttingDown = true
  stopPromise = (async () => {
    await cleanup()
    process.exit(code)
  })()
  return stopPromise
}

function requestStop(code = 0) {
  if (shuttingDown) return
  // Startup is still holding Postgres or the app: stop once it has a handle
  // to close, never in the middle and leave a child process behind.
  if (!ready) {
    pendingStop = code
    return
  }
  void stop(code)
}

process.stdin.resume()
process.stdin.once("end", () => requestStop(0))
process.stdin.once("close", () => requestStop(0))
process.stdin.on("error", () => requestStop(0))
process.on("SIGINT", () => requestStop(0))
process.on("SIGTERM", () => requestStop(0))

try {
  const { startEmbeddedPg, createEmptyDatabase } = await importServer("scripts/pg-server.ts")
  const { createDb } = await importServer("src/db/client.ts")
  const { runMigrations } = await importServer("src/db/migrate.ts")
  const { createHarness } = await importServer("test/helpers/app.ts")
  const { createLogger } = await importServer("src/lib/logger.ts")

  pgServer = await startEmbeddedPg()
  const databaseName = `kyb_auth_fixture_${randomBytes(6).toString("hex")}`
  emptyDb = await createEmptyDatabase(pgServer.adminUrl, databaseName)

  const logger = createLogger("silent")
  const handle = createDb(emptyDb.url, logger, { max: 8 })
  await runMigrations(handle.pool)
  db = {
    ...handle,
    url: emptyDb.url,
    drop: async () => {
      await handle.close()
      await emptyDb.drop()
    },
  }
  // The test harness injects MemoryMailer; its non-production setting enables
  // verification. Keep the process-wide transport disabled and logger silent.
  harness = createHarness(db, { MAIL_TRANSPORT: fleetContract ? 'log' : 'none',
    ...(fleetContract ? { COMPUTERS_PROVIDER: 'fake', COMPUTERS_MODEL: SYNTHETIC_MODEL } : {}),
  }, { logger })

  if (fleetContract) {
    const { fleetTrial } = await import('./fleet-trial.mjs')
    await fleetTrial(harness, db)
    await cleanup()
    if (existsSync(tempRoot)) throw new Error('Temporary database still present')
    process.stdout.write('Two-user fleet contract passed (verified test mail, MFA, in-memory machines and providers only)\n')
    process.exit(0)
  }

  if (deviceContract) {
    // This mode never opens the HTTP listener or prints startup credentials.
    const { deviceTrial } = await import("./device-trial.mjs")
    await deviceTrial(harness, db)
    await stop(0)
  }

  // Synthetic people. MAIL_TRANSPORT=none means no mail and no e-mail
  // verification, as in the server's own tests.
  const alice = await harness.signUp("alice@fixture.example.test", "Alice")
  const ben = await harness.signUp("ben@fixture.example.test", "Ben")
  const dana = await harness.signUp("dana@fixture.example.test", "Dana")

  const sessionTokenOf = (cookie) => {
    if (typeof cookie !== "string") return undefined
    for (const part of cookie.split("; ")) {
      const eq = part.indexOf("=")
      if (eq <= 0) continue
      const name = part.slice(0, eq)
      if (name !== "better-auth.session_token" && name !== "__Secure-better-auth.session_token") continue
      const value = decodeURIComponent(part.slice(eq + 1))
      const token = value.split(".")[0]
      if (typeof token === "string" && token.length > 0) return token
    }
    return undefined
  }
  const bearerOf = (user) => {
    const token = sessionTokenOf(user.cookie)
    if (token === undefined) throw new Error("no session token in the synthetic user's cookie")
    return token
  }
  const cookieHeaderOf = (res) =>
    res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0] ?? "")
      .filter((c) => c !== "")
      .join("; ")
  const tokenOfResponse = (res) => {
    const fromCookie = sessionTokenOf(cookieHeaderOf(res))
    if (fromCookie !== undefined) return fromCookie
    const header = res.headers.get("set-auth-token")
    if (typeof header === "string" && header.length > 0) {
      const token = header.split(".")[0]
      if (token.length > 0) return token
    }
    return undefined
  }
  const aliceToken = bearerOf(alice)
  const benToken = bearerOf(ben)
  const danaToken = bearerOf(dana)
  const other = await harness.call("POST", "/v1/workspaces", {
    cookie: dana.cookie, json: { name: "south" },
  })
  if (other.status !== 201) throw new Error("second workspace unavailable")
  const southId = (await other.json()).id

  // The team workspace "north", owned by alice, with ben as a member.
  const created = await harness.call("POST", "/v1/workspaces", {
    cookie: alice.cookie,
    json: { name: "north" },
  })
  if (created.status !== 201) throw new Error(`workspace create answered ${created.status}`)
  const north = await created.json()
  const northId = north.id
  if (typeof northId !== "string" || northId.length === 0) throw new Error("workspace create gave no id")
  if (!southId || southId === northId) throw new Error("expected separate workspaces")

  // A team's owner needs a second factor to add or remove members; this uses
  // the real enrolment routes and stamps alice's current session as fresh.
  await harness.teamFactor(alice)

  const added = await harness.call("POST", `/v1/workspaces/${northId}/members`, {
    bearer: aliceToken,
    json: { user_id: ben.id, role: "member" },
  })
  if (added.status !== 200) throw new Error(`member add answered ${added.status}`)
  const third = threeMembers ? await harness.signUp("cleo@fixture.example.test", "Cleo") : null
  if (third) {
    const joined = await harness.call("POST", `/v1/workspaces/${northId}/members`, {
      bearer: aliceToken,
      json: { user_id: third.id, role: "member" },
    })
    if (joined.status !== 200) throw new Error(`third member add answered ${joined.status}`)
  }

  const workspaceOf = async (token, workspaceId, expectedRole) => {
    const res = await harness.call("GET", "/v1/workspaces", { bearer: token })
    if (res.status !== 200) return undefined
    const body = await res.json()
    if (!Array.isArray(body?.workspaces)) return undefined
    return body.workspaces.find(
      (w) =>
        w?.id === workspaceId &&
        w?.personal === false &&
        (expectedRole === undefined || w?.role === expectedRole),
    )
  }

  const currentTotpStep = () => Math.floor(Date.now() / 1000 / 30)
  const freshTotpCode = async (secret) => {
    for (;;) {
      const nowStep = currentTotpStep()
      const target = Math.max(nowStep, lastUsedTotpStep + 1)
      if (target <= nowStep + 1) {
        lastUsedTotpStep = target
        return totpForStep(secret, target)
      }
      const waitMs = (target - 1) * 30_000 - Date.now() + 25
      await new Promise((resolveWait) => setTimeout(resolveWait, Math.max(waitMs, 25)))
    }
  }

  async function setupBusinessOwner() {
    const email = `owner-${randomBytes(6).toString("hex")}@fixture.example.test`
    const password = randomBytes(32).toString("base64url")

    // Sign up with the throwaway password. The registration session exists only
    // to be cancelled and proven dead before the fresh sign-in.
    const created = await harness.call("POST", "/api/auth/sign-up/email", {
      json: { email, password, name: "Business Owner" },
    })
    if (created.status !== 200) throw new Error(`business sign-up answered ${created.status}`)
    let registrationToken = tokenOfResponse(created)
    if (registrationToken === undefined) {
      const registrationSignIn = await harness.call("POST", "/api/auth/sign-in/email", {
        json: { email, password },
      })
      if (registrationSignIn.status !== 200) {
        throw new Error(`registration sign-in answered ${registrationSignIn.status}`)
      }
      registrationToken = tokenOfResponse(registrationSignIn)
    }
    if (registrationToken === undefined) throw new Error("registration gave no session")
    const registrationOut = await harness.call("POST", "/api/auth/sign-out", {
      bearer: registrationToken,
      json: {},
    })
    if (registrationOut.status !== 200) {
      throw new Error(`registration sign-out answered ${registrationOut.status}`)
    }
    const registrationCheck = await harness.call("GET", "/v1/me", { bearer: registrationToken })
    if (registrationCheck.status === 200) {
      throw new Error("registration session remained valid after sign-out")
    }

    // A fresh password sign-in on the real route supplies the session that
    // creates the workspace, enrols the second factor and adds Ben.
    const signedIn = await harness.call("POST", "/api/auth/sign-in/email", {
      json: { email, password },
    })
    if (signedIn.status !== 200) throw new Error(`owner sign-in answered ${signedIn.status}`)
    const freshToken = tokenOfResponse(signedIn)
    if (freshToken === undefined) throw new Error("owner sign-in gave no session")
    const meRes = await harness.call("GET", "/v1/me", { bearer: freshToken })
    if (meRes.status !== 200) throw new Error(`owner identity answered ${meRes.status}`)
    const me = await meRes.json()
    const userId = me?.id
    if (typeof userId !== "string" || userId.length === 0) {
      throw new Error("owner identity gave no id")
    }

    const createdSpace = await harness.call("POST", "/v1/workspaces", {
      bearer: freshToken,
      json: { name: "business" },
    })
    if (createdSpace.status !== 201) {
      throw new Error(`business workspace create answered ${createdSpace.status}`)
    }
    const space = await createdSpace.json()
    const spaceId = space?.id
    if (typeof spaceId !== "string" || spaceId.length === 0) {
      throw new Error("business workspace gave no id")
    }
    if (spaceId === northId || spaceId === southId) {
      throw new Error("business workspace is not separate")
    }
    if ((await workspaceOf(freshToken, spaceId, "owner")) === undefined) {
      throw new Error("owner is not the owner of the business workspace")
    }

    // The server harness's teamFactor/enrollMfa uses its shared PASSWORD
    // constant, so the dedicated owner performs the same real enrolment routes
    // with its generated password here.
    const enroll = await harness.call("POST", "/v1/me/mfa/enroll", {
      bearer: freshToken,
      json: { password },
    })
    if (enroll.status !== 200) throw new Error(`owner mfa enroll answered ${enroll.status}`)
    const enrollBody = await enroll.json()
    const secret = enrollBody?.secret
    if (typeof secret !== "string" || secret.length === 0) {
      throw new Error("owner mfa enroll gave no secret")
    }
    const confirmStep = currentTotpStep()
    const confirm = await harness.call("POST", "/v1/me/mfa/confirm", {
      bearer: freshToken,
      json: { code: totpForStep(secret, confirmStep) },
    })
    if (confirm.status !== 200) throw new Error(`owner mfa confirm answered ${confirm.status}`)
    lastUsedTotpStep = confirmStep

    // Real membership: the existing synthetic Ben joins the new team workspace.
    const benAdded = await harness.call("POST", `/v1/workspaces/${spaceId}/members`, {
      bearer: freshToken,
      json: { user_id: ben.id, role: "member" },
    })
    if (benAdded.status !== 200) throw new Error(`ben member add answered ${benAdded.status}`)
    if ((await workspaceOf(benToken, spaceId, "member")) === undefined) {
      throw new Error("ben is not a member of the business workspace")
    }

    const computer = await registerComputer(harness, db, spaceId, userId, { bearer: freshToken })
    const setupOut = await harness.call("POST", "/api/auth/sign-out", {
      bearer: freshToken,
      json: {},
    })
    if (setupOut.status !== 200) throw new Error(`owner setup sign-out answered ${setupOut.status}`)
    const setupCheck = await harness.call("GET", "/v1/me", { bearer: freshToken })
    if (setupCheck.status === 200) {
      throw new Error("owner setup session remained valid after sign-out")
    }
    return { email, password, userId, spaceId, secret, computer }
  }

  async function configureSyntheticModel() {
    // Both scripted deployments use the same platform alias and test prices.
    const admin = await harness.signUp(
      `fixture-admin-${randomBytes(6).toString("hex")}@fixture.example.test`,
      "Fixture Admin",
    )
    await harness.becomeOwner(admin)
    await platform(harness, admin, business.spaceId)
  }

  if (businessLogin) {
    const totp = await importServer("test/helpers/totp.ts")
    totpForStep = (secret, step) => totp.hotpFromKey(totp.decodeBase32(secret), step)
  }

  const aliases = new Map([
    [alice.id, "alice"],
    [ben.id, "ben"],
    [dana.id, "dana"],
  ])
  if (third) aliases.set(third.id, "cleo")
  if (businessLogin) {
    business = await setupBusinessOwner()
    aliases.set(business.userId, "owner")
    await configureSyntheticModel()
  }

  // Real Kybernos Auth and real workspace membership, read on every request.
  const identityOf = async (token) => {
    if (typeof token !== "string" || token.length === 0) return undefined
    const res = await harness.call("GET", "/v1/me", { bearer: token })
    if (res.status !== 200) return undefined
    const me = await res.json()
    const alias = aliases.get(me?.id)
    if (alias === undefined) return undefined
    return { alias, userId: me.id }
  }

  const membership = async (token, workspaceId) => {
    const res = await harness.call("GET", "/v1/workspaces", { bearer: token })
    if (res.status !== 200) return undefined
    const body = await res.json()
    if (!Array.isArray(body?.workspaces)) return undefined
    return body.workspaces.find((w) => w?.id === workspaceId && w?.personal === false)
  }

  const tokenFromRequest = (req) => {
    const raw = req.headers.authorization
    if (typeof raw !== "string") return undefined
    const match = /^Bearer\s+(\S+)\s*$/i.exec(raw)
    return match === null ? undefined : match[1]
  }

  const reply = (res, status, body, extraHeaders = undefined) => {
    const text = JSON.stringify(body)
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(text),
      "Cache-Control": "no-store",
      ...(extraHeaders ?? {}),
    })
    res.end(text)
  }

  const replyChat = (res, status, body) =>
    reply(res, status, body, { [PILOT_ENGINE_HEADER]: PILOT_ENGINE_VALUE })

  const rawHeaderValues = (req, name) => {
    const values = []
    for (let i = 0; i + 1 < req.rawHeaders.length; i += 2) {
      if (req.rawHeaders[i].toLowerCase() === name) values.push(req.rawHeaders[i + 1])
    }
    return values
  }

  // The fixture never reads a request body. Drain it so a client that sends
  // one (an empty JSON object, for example) is not cut off mid-connection.
  const drainBody = (req, limit = 4096) =>
    new Promise((resolveDrain) => {
      let size = 0
      req.on("data", (chunk) => {
        size += chunk.length
        if (size > limit) {
          req.destroy()
          resolveDrain()
        }
      })
      req.once("end", resolveDrain)
      req.once("error", resolveDrain)
      req.once("aborted", resolveDrain)
      req.resume()
    })

  const readBodyLimited = (req, limit = 4096) =>
    new Promise((resolveRead) => {
      const chunks = []
      let size = 0
      let done = false
      const finish = (value) => {
        if (done) return
        done = true
        resolveRead(value)
      }
      req.on("data", (chunk) => {
        size += chunk.length
        if (size > limit) {
          chunks.length = 0
          return
        }
        chunks.push(chunk)
      })
      req.once("end", () => {
        if (size > limit) return finish({ tooLarge: true })
        finish({ text: Buffer.concat(chunks).toString("utf8") })
      })
      req.once("error", () => finish(undefined))
      req.once("aborted", () => finish(undefined))
      req.resume()
    })

  const signIn = async (res, raw) => {
    let input
    try {
      input = JSON.parse(raw)
    } catch {
      input = null
    }
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      return reply(res, 400, { error: "bad_request" })
    }
    const { email, password } = input
    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      email.length === 0 ||
      password.length === 0 ||
      email.length > 254 ||
      password.length > 256
    ) {
      return reply(res, 400, { error: "bad_request" })
    }
    if (business === null || email.toLowerCase() !== business.email.toLowerCase()) {
      return reply(res, 401, { error: "forbidden" })
    }
    const first = await harness.call("POST", "/api/auth/sign-in/email", {
      json: { email: business.email, password },
    })
    if (first.status !== 200) return reply(res, 401, { error: "forbidden" })
    let firstBody
    try {
      firstBody = await first.json()
    } catch {
      firstBody = null
    }
    let sessionToken
    if (
      firstBody !== null &&
      typeof firstBody === "object" &&
      firstBody.twoFactorRedirect === true
    ) {
      const challenge = cookieHeaderOf(first)
      if (challenge.length === 0) return reply(res, 401, { error: "forbidden" })
      const code = await freshTotpCode(business.secret)
      const verified = await harness.call("POST", "/api/auth/two-factor/verify-totp", {
        cookie: challenge,
        json: { code },
      })
      if (verified.status !== 200) return reply(res, 401, { error: "forbidden" })
      sessionToken = tokenOfResponse(verified)
    } else {
      sessionToken = tokenOfResponse(first)
    }
    if (sessionToken === undefined) return reply(res, 401, { error: "forbidden" })
    const check = await harness.call("GET", "/v1/me", { bearer: sessionToken })
    if (check.status !== 200) {
      await harness
        .call("POST", "/api/auth/sign-out", { bearer: sessionToken, json: {} })
        .catch(() => undefined)
      return reply(res, 401, { error: "forbidden" })
    }
    let checked
    try {
      checked = await check.json()
    } catch {
      checked = null
    }
    if (checked?.id !== business.userId) {
      await harness
        .call("POST", "/api/auth/sign-out", { bearer: sessionToken, json: {} })
        .catch(() => undefined)
      return reply(res, 403, { error: "forbidden" })
    }
    return reply(res, 200, { token: sessionToken })
  }

  const chatCompletions = async (res, req, read) => {
    // TEST-ONLY loopback synthetic path: real route, scripted engine answer.
    if (business === null) return replyChat(res, 404, { error: "not_found" })
    const authValues = rawHeaderValues(req, "authorization")
    if (authValues.length !== 1) return replyChat(res, 403, { error: "forbidden" })
    const match = /^Bearer\s+(\S+)\s*$/i.exec(authValues[0])
    if (match === null) return replyChat(res, 403, { error: "forbidden" })
    const token = match[1]
    const workspaceValues = rawHeaderValues(req, "x-kybernos-workspace")
    if (workspaceValues.length !== 1 || workspaceValues[0] !== business.spaceId) {
      return replyChat(res, 403, { error: "forbidden" })
    }
    const identity = await identityOf(token)
    if (identity === undefined || identity.alias !== "owner") {
      return replyChat(res, 403, { error: "forbidden" })
    }
    const member = await membership(token, business.spaceId)
    if (!member || member.role !== "owner") {
      return replyChat(res, 403, { error: "forbidden" })
    }
    if (read.tooLarge) return replyChat(res, 413, { error: "payload_too_large" })
    let input
    try {
      input = JSON.parse(read.text)
    } catch {
      input = null
    }
    if (!isSyntheticChatRequest(input)) {
      return replyChat(res, 400, { error: "invalid_request" })
    }
    harness.engine.respond(withFailover(input.stream ? syntheticEngineResponse : scriptedJson))
    // The checked web session authorizes the action. Only the matching
    // computer principal performs inference, never the web session itself.
    const upstream = await harness.call("POST", CHAT_COMPLETIONS_PATH, {
      bearer: business.computer.bearer,
      headers: { "x-kybernos-workspace": workspaceValues[0] },
      json: input,
    })
    const headers = { [PILOT_ENGINE_HEADER]: PILOT_ENGINE_VALUE }
    for (const name of ["content-type", "cache-control", "x-request-id", "retry-after"]) {
      const value = upstream.headers.get(name)
      if (value !== null) headers[name] = value
    }
    res.writeHead(upstream.status, headers)
    if (upstream.body === null) {
      res.end()
      return
    }
    try {
      for await (const chunk of upstream.body) {
        if (res.destroyed) {
          await upstream.body.cancel().catch(() => undefined)
          return
        }
        res.write(chunk)
      }
    } finally {
      res.end()
    }
  }

  const businessUsage = async (res, token) => {
    if (business === null) return reply(res, 403, { error: "forbidden" })
    const identity = await identityOf(token)
    if (identity === undefined || identity.alias !== "owner") {
      return reply(res, 403, { error: "forbidden" })
    }
    const member = await membership(token, business.spaceId)
    if (!member || member.role !== "owner") return reply(res, 403, { error: "forbidden" })
    const query = async () => {
      const result = await db.pool.query(
        `select workspace_id, user_id, model_name, kind, status, cost_nano, source,
                 funded_by_grant_nano, prompt_tokens, completion_tokens, computer_id,
                 device_token_id, attempts, provider_slug, failed_over_from
           from llm.usage_ledger`,
      )
      return result.rows
    }
    let rows = await query()
    // A streamed row settles just after its response can end; wait briefly for
    // both scripted turns, never hiding a missing or unrelated row.
    for (let i = 0; rows.length < 2 && i < 40; i++) {
      await new Promise((resolveWait) => setTimeout(resolveWait, 25))
      rows = await query()
    }
    const zero = (value) =>
      value !== null &&
      value !== undefined &&
      (typeof value === "bigint" ? value === 0n : String(value) === "0")
    const correct =
      rows.length === 2 &&
      harness.direct.calls.length === 0 &&
      harness.engine.calls[0]?.apiBase?.includes('pilot-main.example.test') &&
      harness.engine.calls.filter(c => c.apiBase?.includes('pilot-backup.example.test')).length === 2 &&
      rows.some(row => row.attempts === 2 && row.failed_over_from === 'pilot-main') &&
      rows.every(
        (row) =>
          row.workspace_id === business.spaceId &&
          row.user_id === business.userId &&
          row.computer_id === business.computer.id &&
          row.device_token_id === business.computer.device_token_id &&
          row.provider_slug === 'pilot-backup' &&
          row.model_name === SYNTHETIC_MODEL &&
          row.kind === "chat" &&
          row.status === "ok" &&
          row.source === 'platform' &&
          Number(row.cost_nano) > 0 &&
          Number(row.cost_nano) === 1000 * (Number(row.prompt_tokens) + 2 * Number(row.completion_tokens)) &&
          zero(row.funded_by_grant_nano),
      )
    return reply(res, 200, { calls: rows.length, correct })
  }

  httpServer = createServer(async (req, res) => {
    try {
      const bound = httpServer.address()
      const port = bound !== null && typeof bound === "object" ? bound.port : 0
      const host = req.headers.host
      if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
        return reply(res, 403, { error: "forbidden" })
      }
      const isChatPost = req.method === "POST" && req.url === CHAT_COMPLETIONS_PATH
      if (isChatPost && business === null) {
        const read = await readBodyLimited(req, CHAT_BODY_LIMIT)
        if (read === undefined) return
        return reply(res, 404, { error: "not_found" })
      }
      const wantsBusinessSignIn =
        business !== null && req.method === "POST" && req.url === "/sign-in"
      const wantsBusinessChat = business !== null && isChatPost
      let signInBody
      let chatBody
      if (wantsBusinessSignIn) {
        const read = await readBodyLimited(req)
        if (read === undefined) return
        if (read.tooLarge) return reply(res, 413, { error: "too_large" })
        signInBody = read.text
      } else if (wantsBusinessChat) {
        const read = await readBodyLimited(req, CHAT_BODY_LIMIT)
        if (read === undefined) return
        chatBody = read
      } else if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
        await drainBody(req)
        // A request that finished its body may already be destroyed by Node
        // (autoDestroy); only an incomplete or aborted one has no answer to give.
        if (req.aborted || !req.complete) return
      }

      if (req.method === "POST" && req.url === "/sign-in") {
        if (business === null) return reply(res, 404, { error: "not_found" })
        return await signIn(res, signInBody)
      }
      if (wantsBusinessChat) {
        return await chatCompletions(res, req, chatBody)
      }
      if (req.method === "GET" && req.url === "/business-principal" && business === null) {
        return reply(res, 404, { error: "not_found" })
      }
      if (req.method === "GET" && req.url === "/business-usage" && business === null) {
        return reply(res, 404, { error: "not_found" })
      }

      const token = tokenFromRequest(req)
      if (token === undefined) return reply(res, 403, { error: "forbidden" })

      if (req.method === "GET" && req.url === "/business-usage") {
        return await businessUsage(res, token)
      }

      if (business !== null && req.method === 'GET' && req.url.startsWith('/v1/')) {
        const base = `/v1/workspaces/${business.spaceId}/llm/`
        const allowed = ['/v1/me','/v1/workspaces',base+'models',base+'budget']
        // HTTP clients can normalize %3A to a literal colon in query strings.
        const query = new URL(req.url, 'http://127.0.0.1').searchParams
        const history = req.url.startsWith(base+'usage?group_by=detail&from=') && query.size === 2 &&
          /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(query.get('from'))
        if ((!allowed.includes(req.url) && !history) || req.headers['x-kybernos-workspace'] !== business.spaceId ||
            (await identityOf(token))?.alias !== 'owner' || (await membership(token, business.spaceId))?.role !== 'owner') {
          return reply(res, 403, { error: 'forbidden' })
        }
        const response = await harness.call('GET', req.url, { bearer: token })
        return reply(res, response.status, await response.json(), { [PILOT_ENGINE_HEADER]: PILOT_ENGINE_VALUE })
      }

      if (req.method === "GET" && req.url === "/business-principal") {
        if (business === null) return reply(res, 403, { error: "forbidden" })
        const identity = await identityOf(token)
        if (identity === undefined || (identity.alias !== "owner" && identity.alias !== "ben")) {
          return reply(res, 403, { error: "forbidden" })
        }
        const member = await membership(token, business.spaceId)
        if (!member) return reply(res, 403, { error: "forbidden" })
        return reply(res, 200, { id: identity.userId, space: member.id, role: member.role })
      }

      if (req.method === "GET" && (req.url === "/me" || req.url === "/principal")) {
        const identity = await identityOf(token)
        if (identity === undefined) return reply(res, 403, { error: "forbidden" })
        if (identity.alias === "owner" && business === null) {
          return reply(res, 403, { error: "forbidden" })
        }
        const workspaceId =
          identity.alias === "dana"
            ? southId
            : identity.alias === "owner"
              ? business.spaceId
              : northId
        const spaceLabel =
          identity.alias === "dana" ? "south" : identity.alias === "owner" ? "business" : "north"
        const member = await membership(token, workspaceId)
        if (!member) return reply(res, 403, { error: "forbidden" })
        if (req.url === "/principal") {
          return reply(res, 200, { id: identity.userId, space: member.id, role: member.role })
        }
        return reply(res, 200, { id: identity.alias, space: spaceLabel })
      }

      if (req.method === "POST" && req.url === "/sign-out") {
        if (!(await identityOf(token))) return reply(res, 403, { error: "forbidden" })
        const out = await harness.call("POST", "/api/auth/sign-out", { bearer: token, json: {} })
        if (out.status !== 200 || await identityOf(token)) return reply(res, 503, { error: "sign_out_failed" })
        return reply(res, 200, { signedOut: true })
      }

      if (req.method === "POST" && req.url === "/revoke") {
        const identity = await identityOf(token)
        if (identity === undefined || identity.alias !== "alice") {
          return reply(res, 403, { error: "forbidden" })
        }
        const removed = await harness.call("DELETE", `/v1/workspaces/${northId}/members`, {
          bearer: token,
          json: { user_id: ben.id },
        })
        if (removed.status !== 200) return reply(res, 403, { error: "forbidden" })
        return reply(res, 200, { id: "ben", space: "north", revoked: true })
      }

      return reply(res, 404, { error: "not_found" })
    } catch (err) {
      // Never echo a token or a request header.
      process.stderr.write(`kb-auth-fixture: request failed: ${err instanceof Error ? err.name : "error"}\n`)
      if (!res.headersSent) {
        if (req.method === "POST" && req.url === CHAT_COMPLETIONS_PATH && business !== null) {
          replyChat(res, 503, { error: "unavailable" })
        } else {
          reply(res, 503, { error: "unavailable" })
        }
      }
      else res.end()
    }
  })

  await new Promise((resolveListen, rejectListen) => {
    httpServer.once("error", rejectListen)
    httpServer.listen(0, "127.0.0.1", resolveListen)
  })
  const address = httpServer.address()
  if (address === null || typeof address === "string") throw new Error("no loopback port")
  const url = `http://127.0.0.1:${address.port}`

  // The only place the synthetic session tokens are written out.
  const startup = { url, alice: aliceToken, ben: benToken, dana: danaToken, space: northId }
  if (third) startup.cleo = bearerOf(third)
  if (business !== null) {
    startup.businessSpace = business.spaceId
    startup.login = { email: business.email, password: business.password }
  }
  process.stdout.write(JSON.stringify(startup) + "\n")
  ready = true
  if (pendingStop !== null) await stop(pendingStop)
} catch (err) {
  if (fleetContract) process.stderr.write('Fleet contract failed; server details withheld\n')
  else if (!deviceContract) process.stderr.write(`kb-auth-fixture: startup failed: ${err instanceof Error ? err.message : String(err)}\n`)
  await cleanup()
  process.exit(1)
}
