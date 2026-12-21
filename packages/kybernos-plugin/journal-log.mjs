import { zstdDecompressSync } from 'node:zlib'

const str = (v) => (typeof v === 'string' ? v : null)

// ── raw session log: concatenated zstd frames + JSONL ───────────────────────
// A session artifact is a CONCATENATION of independent zstd frames: both
// zstdDecompressSync and createZstdDecompress stop after the first frame (1 line
// instead of the whole log). Split on the frame magic and decode every frame.
const ZSTD_MAGIC = Buffer.from([0x28, 0xB5, 0x2F, 0xFD])
/**
 * Decode a raw session artifact (concatenated zstd frames) to text.
 * @param {Buffer|Uint8Array|null|undefined} buffer raw file bytes.
 * @returns {string|null} decoded text, or null when nothing decodes.
 */
export function decodeZstdFrames(buffer) {
  if (buffer === null || buffer === undefined || typeof buffer.length !== 'number' || buffer.length === 0) return null
  const buf = Buffer.isBuffer(buffer) === true ? buffer : Buffer.from(buffer)
  const starts = []
  let at = 0
  while (true) {
    const i = buf.indexOf(ZSTD_MAGIC, at)
    if (i < 0) break
    starts.push(i)
    at = i + ZSTD_MAGIC.length
  }
  if (starts.length === 0) {
    try { return zstdDecompressSync(buf).toString('utf8') } catch (e) { return null }
  }
  let text = ''
  for (let i = 0; i < starts.length; i += 1) {
    const end = i + 1 < starts.length ? starts[i + 1] : buf.length
    try { text += zstdDecompressSync(buf.subarray(starts[i], end)).toString('utf8') } catch (e) { /* Keep the other frames when one is unreadable. */ }
  }
  return text.length > 0 ? text : null
}
/**
 * Parse a decoded session log (JSONL) into events. The header line and every
 * unreadable line are skipped. Never throws.
 * @param {string|null|undefined} text decoded log text.
 * @returns {Array<object>} events ({type, seq, time, data}); [] when nothing parses.
 */
export function eventsFromLogText(text) {
  const out = []
  if (typeof text !== 'string' || text.length === 0) return out
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line.length === 0) continue
    let obj = null
    try { obj = JSON.parse(line) } catch (e) { continue }
    if (obj === null || typeof obj !== 'object' || typeof obj.type !== 'string') continue
    if (obj.type === 'session') continue
    out.push(obj)
  }
  return out
}
// ── runs index: cheap markers over a raw log ────────────────────────────────
const RUN_START_MARKER = '"type":"tool-workflow/run-start"'
/**
 * Count the workflow run-start events of a decoded log without materialising the
 * event objects (the index only needs the count).
 * @param {string|null|undefined} text decoded log text.
 * @returns {number} number of tool-workflow/run-start occurrences.
 */
export function countRunStarts(text) {
  return countLogMarkers(text, RUN_START_MARKER)
}
/**
 * Count occurrences of a raw marker in a decoded log without materialising the
 * event objects (same trick as countRunStarts, parameterised).
 * @param {string|null|undefined} text decoded log text.
 * @param {string} marker exact substring to count.
 * @returns {number} occurrences.
 */
export function countLogMarkers(text, marker) {
  if (typeof text !== 'string' || text.length === 0 || typeof marker !== 'string' || marker.length === 0) return 0
  let count = 0
  let at = 0
  while (true) {
    const i = text.indexOf(marker, at)
    if (i < 0) break
    count += 1
    at = i + marker.length
  }
  return count
}
/**
 * Real workspace of a session: the `cwd` field of the log header line (never the
 * mangled directory name). Only the first lines are inspected.
 * @param {string|null|undefined} text decoded log text.
 * @returns {string|null} absolute cwd, or null when the header does not carry one.
 */
export function cwdOfLogText(text) {
  if (typeof text !== 'string' || text.length === 0) return null
  const lines = text.split('\n')
  for (let i = 0; i < lines.length && i < 5; i += 1) {
    const line = lines[i].trim()
    if (line.length === 0) continue
    let obj = null
    try { obj = JSON.parse(line) } catch (e) { continue }
    if (obj !== null && typeof obj === 'object' && obj.type === 'session') return str(obj.cwd)
  }
  return null
}
/**
 * Pure extraction of one child session's real route facts from its durable events.
 *
 * The projection cache only serves what its in-memory tables already hold, so a child of a
 * run from an earlier process has no cache cells at all and cachedSnapshot is useless there.
 * The child's log is the durable record and carries the raw facts itself:
 *   - request/context {provider, model} (last one wins), with request/header.header.config
 *     as a fallback;
 *   - assistant/message.usage {inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens},
 *     summed over the log. inputTokens is exactly the uncached input count the cache exposes
 *     as uncachedInputTokens, and the sum of the four reconstitutes its total.
 * Verified against the projection cache on 38 real children: identical provider, model, tokens.
 * @param {ReadonlyArray<unknown>} events child session events ({type, seq, time, data}).
 * @returns {{provider: string|null, model: string|null, tokens: number|null, source: string}|null}
 */
export function routeFactFromEvents(events) {
  const list = Array.isArray(events) === true ? events : []
  let provider = null
  let model = null
  let input = 0
  let output = 0
  let cacheRead = 0
  let cacheWrite = 0
  let calls = 0
  let sawUsage = false
  let sawContext = false
  let sawHeader = false
  // Ignore negative and non-finite usage counts.
  const usageCount = (v) => (typeof v === 'number' && Number.isFinite(v) === true && v >= 0 ? v : null)
  for (let i = 0; i < list.length; i += 1) {
    const ev = list[i]
    if (ev === null || ev === undefined || typeof ev !== 'object') continue
    const data = ev.data !== null && ev.data !== undefined && typeof ev.data === 'object' ? ev.data : null
    if (data === null) continue
    if (ev.type === 'request/context') {
      const p = str(data.provider)
      const m = str(data.model)
      if (p !== null) provider = p
      if (m !== null) model = m
      if (p !== null || m !== null) sawContext = true
    } else if (ev.type === 'request/header') {
      const header = data.header !== null && data.header !== undefined && typeof data.header === 'object' ? data.header : null
      const config = header !== null && header.config !== null && header.config !== undefined && typeof header.config === 'object' ? header.config : null
      if (config !== null) {
        const hadRoute = provider !== null || model !== null
        if (provider === null) provider = str(config.provider)
        if (model === null) model = str(config.model)
        if (hadRoute === false && (provider !== null || model !== null)) sawHeader = true
      }
    } else if (ev.type === 'assistant/message') {
      const u = data.usage !== null && data.usage !== undefined && typeof data.usage === 'object' ? data.usage : null
      if (u === null) continue
      sawUsage = true
      calls += 1
      const inTok = usageCount(u.inputTokens)
      const outTok = usageCount(u.outputTokens)
      const readTok = usageCount(u.cacheReadTokens)
      const writeTok = usageCount(u.cacheWriteTokens)
      if (inTok !== null) input += inTok
      if (outTok !== null) output += outTok
      if (readTok !== null) cacheRead += readTok
      if (writeTok !== null) cacheWrite += writeTok
    }
  }
  const tokens = sawUsage === true ? input + output + cacheRead + cacheWrite : null
  if (provider === null && model === null && tokens === null) return null
  return {
    provider: provider,
    model: model,
    tokens: tokens,
    calls: calls > 0 ? calls : null,
    usage: sawUsage === true ? { input: input, output: output, cacheRead: cacheRead, cacheWrite: cacheWrite } : null,
    source: provider !== null || model !== null
      ? (sawContext === true ? 'sessionLog.requestContext' : 'sessionLog.requestHeader')
      : 'sessionLog.assistantUsage',
  }
}
