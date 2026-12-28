// Normalize model proposals before DSH logs, validates or authorizes them.
// tools/execute is too late: its arguments are immutable and aborting its
// signal kills the process. A global shell cap would affect non-tool work.
const limit = 10_000

function policies (tools, fast) {
  const keys = new Map()
  for (const tool of tools) {
    const fields = tool.parameters?.properties
    if (tool.name === 'bash' && fields?.run_in_background?.type === 'boolean' &&
        fields.timeoutMs?.description?.includes('moves to the background as a job') &&
        !tools.some(t => t.name === 'change_host') &&
        !Object.values(fields).some(f => f?.description?.startsWith('Host to run this call on.'))) {
      keys.set('bash', 'timeoutMs')
    }
    if (tool.name === 'job_output' && fields?.wait?.type === 'boolean' && fields.timeout_ms?.type === 'number') {
      keys.set('job_output', 'timeout_ms')
    }
  }
  // Never force detachment if this tool profile cannot collect the result.
  if (!keys.has('job_output')) keys.delete('bash')
  // Only the foreground shell needs a detachment deadline. DSH already
  // bounds job reads and releases a wait on settlement or a user steer.
  // Leave their deltas untouched too, not just the final arguments.
  if (fast) keys.delete('job_output')
  return keys
}

function capped (block, key) {
  if (!key || typeof block.arguments !== 'string') return
  let args
  try { args = JSON.parse(block.arguments) } catch { return }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return
  if (key === 'timeoutMs') {
    if (typeof args.command !== 'string' || (args.run_in_background !== undefined && args.run_in_background !== false)) return
  } else if (args.wait !== true || typeof args.job_id !== 'string') return
  if (args[key] !== undefined && !(Number.isFinite(args[key]) && args[key] > limit)) return
  // Both native schemas are flat. Do not reserialize malformed nested values
  // or non-finite numbers into something the tool might accept.
  if (Object.entries(args).some(([k, v]) => k !== key && !['string', 'boolean'].includes(typeof v))) return
  return JSON.stringify({ ...args, [key]: limit })
}

// Keep interleaved chunk order (including the first-seen block order used by
// provider replay). Never synthesize a complete call from a broken stream.
async function * normalize (stream, keys) {
  const pending = new Map()
  const passthrough = new Set()
  let queue = [], size = 0
  try {
    for await (const chunk of stream) {
      const { type, index, block } = chunk
      if (type === 'tool-call-delta' && chunk.name && !keys.has(chunk.name) && !pending.has(index)) passthrough.add(index)
      if (type === 'tool-call-delta' && !passthrough.has(index)) {
        if (!pending.has(index)) pending.set(index, [])
        pending.get(index).push(queue.length)
        size += chunk.argumentsDelta?.length ?? 0
      }
      let output = chunk
      if (type === 'block-end') {
        const positions = pending.get(index) ?? []
        pending.delete(index)
        const args = !passthrough.delete(index) && block?.type === 'tool-call' && capped(block, keys.get(block.name))
        if (args && (!positions.length || (
          positions.every(i => queue[i].id === block.id && (queue[i].name === undefined || queue[i].name === block.name) && typeof queue[i].argumentsDelta === 'string') &&
          positions.map(i => queue[i].argumentsDelta).join('') === block.arguments
        ))) {
          for (const i of positions) queue[i] = { ...queue[i], argumentsDelta: i === positions[0] ? args : '' }
          output = { ...chunk, block: { ...block, arguments: args } }
        }
      }
      if (pending.size || queue.length) {
        queue.push(output)
        size += chunk.text?.length ?? block?.arguments?.length ?? 0
        if (pending.size && type !== 'finish' && queue.length < 16384 && size < 2_000_000) continue
        const ready = queue
        for (const id of pending.keys()) passthrough.add(id)
        pending.clear()
        queue = []
        size = 0
        yield * ready
      } else yield output
    }
  } catch (error) {
    // Preserve partial output on provider failure, never on consumer return.
    yield * queue
    throw error
  }
  yield * queue
}

export function mountExecutionTimeout (ctx, fast = true) {
  return ctx.on('llm/stream', (options, next) => {
    if (!options.sessionId || options.purpose !== undefined || !Array.isArray(options.tools)) return next()
    const keys = policies(options.tools, fast)
    return keys.size ? normalize(next(), keys) : next()
  })
}
