// Minimal MCP stdio client (newline-delimited JSON-RPC), enough to drive @playwright/mcp the way DSH's driver does.
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export function mcpSpawn (cli, args, env = {}) {
  const child = spawn(process.execPath, [cli, ...args], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...env }, cwd: mkdtempSync(join(tmpdir(), 'kb-probe-mcp-')) }) // the server writes .playwright-mcp/ in its cwd
  let buf = ''; let id = 0; const pending = new Map(); let err = ''
  child.stderr.on('data', (d) => { err += d })
  child.stdout.on('data', (d) => {
    buf += d.toString('utf8'); let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue
      let m; try { m = JSON.parse(line) } catch { continue }
      if (m.id !== undefined && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.ok(m.result) }
    }
  })
  const rpc = (method, params, ms = 30000) => new Promise((ok, rej) => {
    const myId = ++id; const to = setTimeout(() => { pending.delete(myId); rej(new Error('mcp timeout ' + method)) }, ms)
    pending.set(myId, { ok: (r) => { clearTimeout(to); ok(r) }, rej: (e) => { clearTimeout(to); rej(e) } })
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: myId, method, params }) + '\n')
  })
  return {
    child, getErr: () => err,
    async init () {
      const r = await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'kb-probe', version: '0' } })
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
      return r
    },
    tools: async () => (await rpc('tools/list', {})).tools,
    async call (name, args = {}, ms) { const r = await rpc('tools/call', { name, arguments: args }, ms); return (r.content || []).map((c) => c.text || '').join('\n') + (r.isError ? '\n[isError]' : '') },
    close: () => { try { child.kill('SIGTERM') } catch {} }
  }
}
// ref of the first snapshot line that matches a regex, e.g. /textbox.*Username/ → 'e5'
export const refOf = (snap, re) => { const l = snap.split('\n').find((x) => re.test(x)); const m = l && l.match(/\[ref=([^\]]+)\]/); return m ? m[1] : null }
