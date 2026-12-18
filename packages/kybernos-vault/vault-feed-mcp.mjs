// kybernos-vault — a live feed read from a custom MCP connector (Adaptive UI 1.2): ONE tool, ONE set of arguments, both shown on the approval card.
//
// The tool must say it only reads (`annotations.readOnlyHint: true`): checked once, right after the owner's yes and before the grant is given. That hint is the
// connector's own word, so the card also shows the exact call: the owner approves what is sent, not a promise.
// The requests go through Hands like any vault_http: the key never reaches this file, the browser or the model.
//
// Pure: `post(g, useId, body, session)` makes one request and resolves Hands' answer `{ status, headers, body, truncated }`.
const PROTOCOL = '2025-06-18'
const PAGES = 5
export const TOOL = /^[A-Za-z0-9_./-]{1,120}$/
export const ARGS_MAX = 1000 // characters of JSON: the approval card shows them whole

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const fail = (code) => { const e = new Error(code); e.code = code; return e }

/** `{ tool, args }` from the `mcp` argument of vault_feed, or null when it is not valid. */
export function parseMcp (m) {
  if (!isObj(m) || Object.keys(m).some((k) => k !== 'tool' && k !== 'arguments') || typeof m.tool !== 'string' || !TOOL.test(m.tool)) return null
  const args = m.arguments === undefined ? {} : m.arguments
  if (!isObj(args)) return null
  let text
  try { text = JSON.stringify(args) } catch (e) { return null }
  return text.length > ARGS_MAX ? null : { tool: m.tool, args: JSON.parse(text) }
}

/** The JSON-RPC answer to request `id`, from a JSON body or an event stream; null when there is none. */
export function answerTo (raw, id) {
  const tries = [String(raw ?? ''), ...String(raw ?? '').split(/\r?\n\r?\n/).map((block) => block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n'))]
  for (const text of tries) {
    try {
      const got = JSON.parse(text)
      for (const m of Array.isArray(got) ? got : [got]) if (isObj(m) && m.id === id && (m.result !== undefined || m.error !== undefined)) return m
    } catch (e) { /* not this one */ }
  }
  return null
}

/** What the number is looked for in: the structured answer, else the first text block that is JSON, else the text itself under « text ». */
export function valueOf (result) {
  if (isObj(result?.structuredContent)) return result.structuredContent
  const texts = (Array.isArray(result?.content) ? result.content : []).filter((c) => isObj(c) && c.type === 'text' && typeof c.text === 'string').map((c) => c.text)
  for (const t of texts) { try { const v = JSON.parse(t); if (v !== null && typeof v === 'object') return v } catch (e) { /* plain text */ } }
  return { text: texts[0] ?? null }
}

export function createMcpReader ({ post }) {
  const rpc = async (g, useId, method, params) => {
    const s = g.mcpState
    const id = ++s.seq
    const r = await post(g, useId + '-' + id, JSON.stringify({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) }), s)
    if (r?.status === 404 && s.session !== null) throw fail('session_gone')
    if (!(r?.status >= 200 && r.status < 300)) throw fail('site_status_' + Number(r?.status ?? 0))
    const sid = r.headers?.['mcp-session-id']
    if (method === 'initialize' && typeof sid === 'string' && /^[\x21-\x7e]{1,500}$/.test(sid)) s.session = sid
    const m = answerTo(r.body, id)
    if (m === null) throw fail(r.truncated === true ? 'answer_too_large' : 'not_mcp')
    if (m.error !== undefined) throw fail('mcp_error')
    return m.result
  }

  async function open (g, useId) {
    g.mcpState = { session: null, protocol: null, seq: g.mcpState?.seq ?? 0 }
    const hello = await rpc(g, useId, 'initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'kybernos', version: '1.0' } })
    g.mcpState.protocol = typeof hello?.protocolVersion === 'string' && /^[\d-]{10}$/.test(hello.protocolVersion) ? hello.protocolVersion : PROTOCOL
    await post(g, useId + '-ready', JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }), g.mcpState)
    let cursor
    for (let page = 0; page < PAGES; page += 1) {
      const list = await rpc(g, useId, 'tools/list', cursor === undefined ? {} : { cursor })
      const found = (Array.isArray(list?.tools) ? list.tools : []).find((t) => isObj(t) && t.name === g.mcp.tool)
      if (found !== undefined) {
        if (found.annotations?.readOnlyHint !== true) throw fail('tool_not_read_only')
        return
      }
      if (typeof list?.nextCursor !== 'string' || list.nextCursor === '') break
      cursor = list.nextCursor
    }
    throw fail('no_such_tool')
  }

  return {
    open,
    /** One reading, in the shape of an http answer. A session the server dropped is opened again once (and the tool checked again). */
    async read (g, useId) {
      const call = async (tag) => {
        if (g.mcpState === undefined) await open(g, useId + tag)
        const result = await rpc(g, useId + tag, 'tools/call', { name: g.mcp.tool, arguments: g.mcp.args })
        if (result?.isError === true) throw fail('tool_error')
        return { status: 200, body: JSON.stringify(valueOf(result)) }
      }
      try { return await call('') } catch (e) {
        if (e?.code !== 'session_gone') throw e
        g.mcpState = undefined
        return await call('-again')
      }
    }
  }
}
