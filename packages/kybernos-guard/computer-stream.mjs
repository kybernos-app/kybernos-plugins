// kybernos-guard: the arguments of `computer_do` read while the model is still writing them, so that the first steps run before the call is complete (computer-steps.mjs, « early »).
// Pure: text in, whole values out. Nothing is guessed: a step is handed over once its closing brace is there.

/** `push(text)` takes the next piece; `app`, `goal` and `steps` hold what is complete so far. `odd`: not written the way we can follow, so wait for the whole call. */
export function argumentReader () {
  const out = { app: undefined, goal: false, steps: [], odd: false }
  let text = '', at = 0, depth = 0, quoted = false, escaped = false, from = 0, key = null, naming = true
  const read = (a, b) => { try { return JSON.parse(text.slice(a, b)) } catch { out.odd = true; return undefined } }
  out.push = (piece) => {
    text += piece
    for (; at < text.length && !out.odd; at += 1) {
      const c = text[at]
      if (quoted) {
        if (escaped) escaped = false
        else if (c === '\\') escaped = true
        else if (c === '"') {
          quoted = false
          if (depth !== 1) continue
          const value = read(from, at + 1)
          if (naming) { key = value; if (key === 'goal') out.goal = true } else if (key === 'app') out.app = value
          else if (key === 'steps') out.odd = true // a list sent as text
        }
        continue
      }
      if (c === '"') { quoted = true; if (depth === 1) from = at } else if (c === '{' || c === '[') {
        depth += 1
        if (depth === 3 && key === 'steps' && c === '{') from = at
      } else if (c === '}' || c === ']') {
        if (depth === 3 && key === 'steps' && c === '}') { const step = read(from, at + 1); if (step !== undefined) out.steps.push(step) }
        depth -= 1
      } else if (depth === 1 && c === ':') naming = false
      else if (depth === 1 && c === ',') naming = true
    }
  }
  return out
}

/** What a model would have streamed for one call of a tool: the engine runs it, shows it and keeps it like any other. */
export async function * oneCall (id, name, args) {
  const text = JSON.stringify(args)
  yield { type: 'block-start', index: 0, blockType: 'tool-call' }
  yield { type: 'tool-call-delta', index: 0, id, name, argumentsDelta: text }
  yield { type: 'block-end', index: 0, block: { type: 'tool-call', id, name, arguments: text } }
  yield { type: 'usage', usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 } }
  yield { type: 'finish', reason: { kind: 'tool-calls' } }
}
