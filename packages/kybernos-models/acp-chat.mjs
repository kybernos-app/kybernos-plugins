import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cliEnvironment } from './subscription-status.mjs'

// Bound both individual NDJSON frames and the entire response, including ignored thoughts.
async function * frames (stdout, fail) {
  let rest = '', bytes = 0
  for await (const chunk of stdout.setEncoding('utf8')) {
    bytes += Buffer.byteLength(chunk)
    if (bytes > 12 * 1024 * 1024) throw fail()
    const lines = (rest + chunk).split('\n')
    rest = lines.pop()
    if (Buffer.byteLength(rest) > 4 * 1024 * 1024) throw fail()
    for (const line of lines) {
      if (Buffer.byteLength(line) > 4 * 1024 * 1024) throw fail()
      if (!line.trim()) continue
      let frame
      try { frame = JSON.parse(line) } catch { throw fail() }
      if (frame?.jsonrpc !== '2.0') throw fail()
      yield frame
    }
  }
}

// After an error or a stop only: a finished turn has already asked for it and had the answer.
async function forget (child, closed, sessionId) {
  const frame = rest => JSON.stringify({ jsonrpc: '2.0', ...rest, params: { sessionId } }) + '\n'
  await settle(closed, 700, () => child.stdin.write(frame({ method: 'session/cancel' }) + frame({ id: 'forget', method: 'session/delete' })))
}

async function settle (closed, ms, act) {
  let timer
  try {
    act()
    await Promise.race([closed, new Promise(resolve => { timer = setTimeout(resolve, ms) })])
  } catch { /* the process is going away */ } finally { clearTimeout(timer) }
}

// A fresh process per turn. DSH supplies bounded context; no CLI session is resumed.
// Drivers are trusted plugin code, never supplied by a chat or a worker recipe.
// Refusing ACP requests does not sandbox a binary. Drivers must disable native tools.
// Optional for a driver: `prepare` may add to the environment, `selectModel` replaces session/set_model (null: already
// chosen), `group` also stops the processes the CLI started, `forget` deletes the session from the CLI's own history,
// `quiet` is how long the model may send nothing (ms); the turn may then last ten minutes instead of two;
// `turn` sets the length of the whole turn (ms) without watching for silence;
// `spent(frame)` recognises the CLI's own notice that it keeps retrying a spent quota.
export async function * streamAcpChat (driver, options, launch = spawn) {
  if (!driver.validModel(options.model) || !Array.isArray(options.prompt) || !options.prompt.length) throw driver.fail()
  yield * converse(driver, options, launch)
}

/** What session/new answers (the models, usually). No message is sent. */
export async function openAcpSession (driver, launch = spawn) {
  for await (const session of converse(driver, { model: null, signal: AbortSignal.timeout(30000) }, launch)) return session
  throw driver.fail()
}

async function * converse (driver, { model, prompt, signal }, launch) {
  const { fail, label } = driver
  const limit = () => Object.assign(new Error(`${label} usage limit reached.`), { code: 'RATE_LIMIT' })
  signal?.throwIfAborted()
  const cwd = await mkdtemp(join(tmpdir(), 'ky-acy-'))
  const deadline = AbortSignal.timeout(driver.turn ?? (driver.quiet ? 600000 : 120000))
  const silence = new AbortController()
  const stop = AbortSignal.any([deadline, silence.signal, ...(signal ? [signal] : [])])
  let silent
  const listen = () => {
    clearTimeout(silent)
    if (driver.quiet) silent = setTimeout(() => silence.abort(new Error(`${label} sent nothing for a minute. Check its usage, or pick another model.`)), driver.quiet)
  }
  const group = driver.group === true && process.platform !== 'win32'
  const send = frame => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...frame }) + '\n')
  const request = (id, method, params) => send({ id, method, params })
  let child, closed, sessionId, missing, opened, forgotten = false
  const halt = () => child.stdout.destroy()
  try {
    const { command, args, env } = await driver.prepare(cwd, model)
    stop.throwIfAborted()
    child = launch(command, args, {
      cwd, env: { ...cliEnvironment(), ...env }, stdio: ['pipe', 'pipe', 'ignore'], shell: false, windowsHide: true,
      // A session to forget needs its process a moment longer than the abort.
      ...(driver.forget ? {} : { signal: stop, killSignal: 'SIGKILL' }), ...(group ? { detached: true } : {})
    })
    closed = new Promise(resolve => child.once('close', resolve))
    child.on('error', error => { if (error?.code === 'ENOENT') missing = error; halt() })
    child.stdin.on('error', halt)
    if (driver.forget) stop.addEventListener('abort', halt, { once: true })
    let phase = 1
    request(1, 'initialize', { protocolVersion: 1, clientCapabilities: {} })
    for await (const frame of frames(child.stdout, fail)) {
      stop.throwIfAborted()
      if (frame.method) {
        if (driver.spent?.(frame)) throw limit()
        if (frame.id != null) {
          if (frame.method === 'session/request_permission') send({ id: frame.id, result: { outcome: { outcome: 'cancelled' } } })
          else send({ id: frame.id, error: { code: -32601, message: 'Not available' } })
          throw new Error(`${label} requested a capability outside this chat.`)
        }
        if (frame.method !== 'session/update') continue
        const u = frame.params?.update
        if (u?.sessionUpdate === 'tool_call' || u?.sessionUpdate === 'tool_call_update') throw new Error(`${label} tool use is not supported in chat.`)
        if (!sessionId || frame.params?.sessionId !== sessionId) continue
        if (phase === 4 && /^agent_(?:message|thought)_chunk$/.test(u?.sessionUpdate) && u.content?.text) listen()
        if (phase === 4 && u?.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text' && typeof u.content.text === 'string') yield u.content.text
        continue
      }
      if (frame.id !== phase) throw fail()
      if (phase === 5) { // deleted, or refused: the turn itself is complete
        forgotten = true
        if (opened) yield opened
        return
      }
      if (frame.error?.code === 429) throw limit()
      if (frame.error) throw fail()
      const r = frame.result
      if (!r || typeof r !== 'object' || Array.isArray(r)) throw fail()
      if (phase === 1) {
        if (r.protocolVersion !== 1) throw fail()
        await driver.checkInit(r)
        stop.throwIfAborted()
        request(++phase, 'session/new', { cwd, mcpServers: [], _meta: driver.sessionMeta })
      } else if (phase === 2) {
        sessionId = r?.sessionId
        if (typeof sessionId !== 'string' || !sessionId.trim()) throw fail()
        await driver.checkSession(r, model)
        stop.throwIfAborted()
        if (model === null) {
          if (!driver.forget) { yield r; return }
          opened = r
          request(phase = 5, 'session/delete', { sessionId })
          continue
        }
        const choice = driver.selectModel ? driver.selectModel(sessionId, model, r) : { method: 'session/set_model', params: { sessionId, modelId: model } }
        if (choice) request(++phase, choice.method, choice.params)
        else { request(phase = 4, 'session/prompt', { sessionId, prompt }); listen() }
      } else if (phase === 3) {
        request(++phase, 'session/prompt', { sessionId, prompt })
        listen()
      } else {
        if (r?.stopReason !== 'end_turn') throw fail()
        if (!driver.forget) return
        request(++phase, 'session/delete', { sessionId })
      }
    }
    stop.throwIfAborted()
    throw fail()
  } catch (error) {
    if (missing) throw missing
    stop.throwIfAborted()
    throw error?.code === 'ERR_STREAM_PREMATURE_CLOSE' ? fail() : error
  } finally {
    clearTimeout(silent)
    stop.removeEventListener('abort', halt)
    const running = () => child && child.exitCode === null && child.signalCode === null
    if (driver.forget && sessionId && !forgotten && running()) await forget(child, closed, sessionId)
    // Left a moment to finish by itself, a launcher does not write in the folder that is about to be removed.
    if (group && running() && !stop.aborted) await settle(closed, 700, () => child.stdin.end())
    if (group && child?.pid !== undefined) try { process.kill(-child.pid, 'SIGKILL') } catch { /* already gone */ }
    if (running()) child.kill('SIGKILL')
    await closed
    await rm(cwd, { force: true, recursive: true, maxRetries: 5, retryDelay: 50 })
  }
}
