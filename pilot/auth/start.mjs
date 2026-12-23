#!/usr/bin/env node
// Real Kybernos server fixture for a two-process DSH access trial.
//
//   node pilot/auth/start.mjs /absolute/path/to/kybernos-server
//
// It boots the server's own vitest harness against an embedded Postgres in a
// throwaway temp directory, creates a team (alice, ben) and a separate
// workspace owner (dana), then serves a tiny loopback API:
//
//   GET  /me      Authorization: Bearer <alice|ben>
//                 -> 200 {id:"alice"|"ben", space:"north"}, a south owner or 403
//   POST /sign-out -> end only the supplied synthetic login
//   POST /revoke  Authorization: Bearer <alice>
//                 -> removes ben from "north"; 200 on success
//
// Every /me checks the real Kybernos session (GET /v1/me) and the real
// workspace membership (GET /v1/workspaces) on each call; nothing is cached.
// The last line on stdout is JSON {url, alice, ben, dana, space}. The tokens are synthetic
// session tokens and are never printed anywhere else.
//
// It stays up until stdin closes, then closes the HTTP server, drops the
// database, stops Postgres and removes its temp directory.
//
// No source file of the server is changed, no .env is read, no dependency is
// installed, and no remote service is contacted.

import { createServer } from "node:http"
import { randomBytes } from "node:crypto"
import { existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, isAbsolute, join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

const die = (message, code = 1) => {
  process.stderr.write(`kb-auth-fixture: ${message}\n`)
  process.exit(code)
}

const arg = process.argv[2]
if (typeof arg !== "string" || !arg.startsWith("/")) {
  die("usage: node pilot/auth/start.mjs /absolute/path/to/kybernos-server", 2)
}
if (process.stdout.isTTY) {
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
  harness = createHarness(db, { MAIL_TRANSPORT: "none" }, { logger })

  // Synthetic people. MAIL_TRANSPORT=none means no mail and no e-mail
  // verification, as in the server's own tests.
  const alice = await harness.signUp("alice@fixture.example.test", "Alice")
  const ben = await harness.signUp("ben@fixture.example.test", "Ben")
  const dana = await harness.signUp("dana@fixture.example.test", "Dana")

  const bearerOf = (user) => {
    for (const part of user.cookie.split("; ")) {
      const eq = part.indexOf("=")
      if (eq <= 0) continue
      const name = part.slice(0, eq)
      if (name !== "better-auth.session_token" && name !== "__Secure-better-auth.session_token") continue
      const value = decodeURIComponent(part.slice(eq + 1))
      const token = value.split(".")[0]
      if (typeof token === "string" && token.length > 0) return token
    }
    throw new Error("no session token in the synthetic user's cookie")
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

  const aliases = new Map([
    [alice.id, "alice"],
    [ben.id, "ben"],
    [dana.id, "dana"],
  ])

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

  const reply = (res, status, body) => {
    const text = JSON.stringify(body)
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(text),
      "Cache-Control": "no-store",
    })
    res.end(text)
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

  httpServer = createServer(async (req, res) => {
    try {
      const bound = httpServer.address()
      const port = bound !== null && typeof bound === "object" ? bound.port : 0
      const host = req.headers.host
      if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
        return reply(res, 403, { error: "forbidden" })
      }
      if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
        await drainBody(req)
        // A request that finished its body may already be destroyed by Node
        // (autoDestroy); only an incomplete or aborted one has no answer to give.
        if (req.aborted || !req.complete) return
      }

      const token = tokenFromRequest(req)
      if (token === undefined) return reply(res, 403, { error: "forbidden" })

      if (req.method === "GET" && (req.url === "/me" || req.url === "/principal")) {
        const identity = await identityOf(token)
        if (identity === undefined) return reply(res, 403, { error: "forbidden" })
        const south = identity.alias === "dana"
        const member = await membership(token, south ? southId : northId)
        if (!member) return reply(res, 403, { error: "forbidden" })
        if (req.url === "/principal") {
          return reply(res, 200, { id: identity.userId, space: member.id, role: member.role })
        }
        return reply(res, 200, { id: identity.alias, space: south ? "south" : "north" })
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
      if (!res.headersSent) reply(res, 503, { error: "unavailable" })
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
  process.stdout.write(JSON.stringify({ url, alice: aliceToken, ben: benToken, dana: danaToken, space: northId }) + "\n")
  ready = true
  if (pendingStop !== null) await stop(pendingStop)
} catch (err) {
  process.stderr.write(`kb-auth-fixture: startup failed: ${err instanceof Error ? err.message : String(err)}\n`)
  await cleanup()
  process.exit(1)
}
