// Describe exactly the tools DSH advertises for this turn. Nothing runs here:
// DSH owns full schema validation, approvals and execution.
const SUMMARY_LIMIT = 18000
const ARGS_LIMIT = 64000
const MIN_TEXT = 40
const MAX_TEXT = 160
const unsafeKeys = new Set(['__proto__', 'constructor', 'prototype'])
// Sample values and defaults written in prose must not reach the summary either.
const sample = /\be\.g\.|\bex\.\s|\bsuch as\b|\bfor (?:example|instance)\b|\bexamples?\s*[:>=]|\bby default\b|\bdefaults?\s*(?:to\b|is\b|value\b|[:="'`\d])|[(,;]\s*default\b|\bpar (?:exemple|défaut)\b|\bexemples?\s*:/i

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const label = key => /^[\w$.-]+$/.test(key) ? key : JSON.stringify(key)
const clip = (text, max) => text.length <= max ? text : text.slice(0, max - 1).replace(/\p{Cs}$/u, '') + '…'

function brief (description) {
  if (typeof description !== 'string') return ''
  const text = description.replace(/[\s\p{Cc}]+/gu, ' ').trim()
  const cut = text.search(sample)
  return (cut < 0 ? text : text.slice(0, cut).replace(/[\s([,;:–—-]+$/, '')).split(/(?<=[.!?]) /, 1)[0]
}

// Plain JSON data only. The node budget also ends cycles and oversized values.
function isJson (value, budget, depth = 0) {
  if (--budget.nodes < 0 || depth > 64) return false
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value !== 'object') return false
  if (Array.isArray(value)) {
    return value.length <= budget.nodes && Array.from(value).every(v => isJson(v, budget, depth + 1))
  }
  const proto = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) return false
  return Reflect.ownKeys(value).every(key => {
    if (typeof key !== 'string' || unsafeKeys.has(key)) return false
    const own = Object.getOwnPropertyDescriptor(value, key)
    return own.enumerable && Object.hasOwn(own, 'value') && isJson(own.value, budget, depth + 1)
  })
}

// Names and required keys always stay. When space runs out, descriptions
// shrink first, then optional keys; "…" means describe() has more.
function summarize (rows) {
  const head = (row, cap) => {
    const more = row.open || row.optional.length > cap
    return `${row.name}(${[...row.required.map(label), ...row.optional.slice(0, cap).map(k => label(k) + '?'), ...(more ? ['…'] : [])].join(', ')})`
  }
  // Three characters per line: the ": " separator and the line break.
  const heads = cap => rows.reduce((sum, row) => sum + head(row, cap).length + 3, 0)
  const reserve = rows.reduce((sum, row) => sum + Math.min(row.text.length, MIN_TEXT), 0)
  let cap = rows.reduce((max, row) => Math.max(max, row.optional.length), 0)
  while (cap && heads(cap) + reserve > SUMMARY_LIMIT) cap--
  let room = SUMMARY_LIMIT - heads(cap)
  return rows.map((row, i) => {
    const share = Math.min(MAX_TEXT, Math.floor(room / (rows.length - i)))
    const text = share < 12 ? '' : clip(row.text, share)
    room -= text.length
    return head(row, cap) + (text && ': ' + text)
  }).join('\n')
}

export function toolCatalog (tools) {
  const specs = new Map()
  for (const { name, description, parameters } of tools ?? []) {
    if (typeof name !== 'string' || !/^[^\s\p{Cc}]+$/u.test(name) || specs.has(name)) throw new Error('Invalid or duplicate tool name.')
    const schema = isObject(parameters) ? parameters : {}
    const required = [...new Set(Array.isArray(schema.required) ? schema.required.filter(k => typeof k === 'string') : [])]
    const keys = isObject(schema.properties) ? Object.keys(schema.properties) : []
    specs.set(name, {
      name,
      required,
      optional: keys.filter(k => !required.includes(k)),
      open: ['$ref', 'allOf', 'anyOf', 'oneOf'].some(k => Object.hasOwn(schema, k)),
      text: brief(description),
      // Serialized now, so a later change to the source cannot alter this turn.
      json: JSON.stringify({ name, description: description ?? '', parameters: parameters ?? {} })
    })
  }
  return {
    names: new Set(specs.keys()),
    summary: summarize([...specs.values()]),
    describe (name) {
      const spec = specs.get(name)
      if (!spec) throw new Error('Unknown tool.')
      return spec.json
    },
    accepts (name, args) {
      const spec = specs.get(name)
      return !!spec && isObject(args) && isJson(args, { nodes: ARGS_LIMIT }) &&
        spec.required.every(k => Object.hasOwn(args, k)) && JSON.stringify(args).length <= ARGS_LIMIT
    }
  }
}
