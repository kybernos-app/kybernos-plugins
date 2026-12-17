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

// A fresh process per turn. DSH supplies bounded context; no CLI session is resumed.
// Drivers are trusted plugin code, never supplied by a chat or a worker recipe.
// Refusing ACP requests does not sandbox a binary. Drivers must disable native tools.
export async function * streamAcpChat (driver, { model, prompt, signal }, launch = spawn) {
  const { fail, label } = driver
  if (!driver.validModel(model) || !Array.isArray(prompt) || !prompt.length) throw fail()
  signal?.throwIfAborted()
  const cwd = await mkdtemp(join(tmpdir(), 'ky-acy-'))
  const deadline = AbortSignal.timeout(120000)
  const stop = signal ? AbortSignal.any([signal, deadline]) : deadline
  let child, closed
  try {
    const { command, args } = await driver.prepare(cwd)
    stop.throwIfAborted()
    child = launch(command, args, {
      cwd, env: cliEnvironment(), stdio: ['pipe', 'pipe', 'ignore'], shell: false, windowsHide: true, signal: stop, killSignal: 'SIGKILL'
    })
    closed = new Promise(resolve => child.once('close', resolve))
    child.on('error', () => child.stdout.destroy())
    child.stdin.on('error', () => child.stdout.destroy())
    const send = frame => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...frame }) + '\n')
    const request = (id, method, params) => send({ id, method, params })
    let phase = 1, sessionId
    request(1, 'initialize', { protocolVersion: 1, clientCapabilities: {} })
    for await (const frame of frames(child.stdout, fail)) {
      stop.throwIfAborted()
      if (frame.method) {
        if (frame.id != null) {
          if (frame.method === 'session/request_permission') send({ id: frame.id, result: { outcome: { outcome: 'cancelled' } } })
          else send({ id: frame.id, error: { code: -32601, message: 'Not available' } })
          throw new Error(`${label} requested a capability outside this chat.`)
        }
        if (frame.method !== 'session/update') continue
        const u = frame.params?.update
        if (u?.sessionUpdate === 'tool_call' || u?.sessionUpdate === 'tool_call_update') throw new Error(`${label} tool use is not supported in chat.`)
        if (!sessionId || frame.params?.sessionId !== sessionId) continue
        if (phase === 4 && u?.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text' && typeof u.content.text === 'string') yield u.content.text
        continue
      }
      if (frame.id !== phase) throw fail()
      if (frame.error?.code === 429) throw Object.assign(new Error(`${label} usage limit reached.`), { code: 'RATE_LIMIT' })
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
        request(++phase, 'session/set_model', { sessionId, modelId: model })
      } else if (phase === 3) {
        request(++phase, 'session/prompt', { sessionId, prompt })
      } else {
        if (r?.stopReason !== 'end_turn') throw fail()
        return
      }
    }
    stop.throwIfAborted()
    throw fail()
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    await closed
    await rm(cwd, { force: true, recursive: true })
  }
}
