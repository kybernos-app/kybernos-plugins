// A fresh, explicit user opt-in per turn. DSH still owns execution and approval.
const extras = new Set(['bash', 'apply_patch', 'mcp__repomap__code_map', 'mcp__repomap__code_read_symbol', 'mcp__lsp__lsp_diagnostics'])
export function codeMode (message, tools) {
  const first = message.content[0]
  if (first?.type !== 'text' || !/^\[code\]\s+\S/.test(first.text)) return
  const available = new Map()
  for (const t of tools ?? []) {
    if (!extras.has(t.name) || !t.parameters?.properties) continue
    const keys = Object.keys(t.parameters.properties).filter(k => !['sandbox_permissions', 'justification', 'run_in_background'].includes(k))
    const required = t.parameters.required ?? []
    if (!keys.length || !required.every(k => keys.includes(k))) continue
    available.set(t.name, { keys, required })
  }
  return {
    available,
    valid (name, args) {
      const spec = available.get(name)
      if (!spec || !args || typeof args !== 'object' || Array.isArray(args)) return false
      if (!Object.keys(args).every(k => spec.keys.includes(k)) || !spec.required.every(k => Object.hasOwn(args, k))) return false
      if (JSON.stringify(args).length > 64000) return false
      if (name === 'bash' && (typeof args.command !== 'string' || !args.command.trim())) return false
      if (name === 'apply_patch' && typeof args.input !== 'string') return false
      return true
    }
  }
}
