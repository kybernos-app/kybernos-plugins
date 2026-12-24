// The model of a picture or video call, as a coloured pill beside the call in the chat (owner, item 10 of lot 8, 2026-12-11: « like
// Antigravity: Started Infographic Designer [Neon Banana] »). A picture costs money and the person wants to see at a glance WHICH model made
// it: create_image / create_video (the model of their arguments, else the one their answer names: « Made 1 picture with flux-klein … »), and a
// subagent started on a picture or video model (`model` of its arguments).
//
// Served by the host at /kybernos-technique/media-model-pill.js and imported once by client.js (its 4 MB cap). No engine patch: DSH draws the
// call row (`[data-tool]`, dsh-client-ui-tool); the pill is ONE extra node in that row, and the row's own React props (the call's block:
// arguments and answer) are read, never written. A row without them (another engine build) gets no pill: nothing else changes.

/** A picture or video model id, by its name: the creation models of the account and the usual ones a subagent may name. */
const IMAGE_RE = /(^|[-_/.])(image|imagen|flux|banana|dall-?e|gpt-image|seedream|ideogram|recraft|sdxl|stable-diffusion|midjourney|qwen-image|hidream|kontext)([-_/.]|\d|$)/i
const VIDEO_RE = /(^|[-_/.])(video|veo|kling|sora|seedance|runway|gen-?[34]|luma|ray-?2|hailuo|pika|wan-?2|hunyuan-?video|ltx|mochi)([-_/.]|\d|$)/i

/** 'image' | 'video' | null: what kind of creation model an id names. */
export const kindOfModel = (id) => {
  const s = String(id ?? '')
  if (s === '') return null
  if (VIDEO_RE.test(s)) return 'video'
  if (IMAGE_RE.test(s)) return 'image'
  return null
}

/** The model id a call's answer names: « Made 1 picture with flux-klein (1024x1536), … », « Made a 5 s video with veo-3.1-fast, … ». */
export const modelInAnswer = (text) => {
  const m = /^Made\s+(?:\d+\s+pictures?|an?\s+\d+(?:\s+s|-second)\s+(?:video|piece of music)|a voice)\s+with\s+([A-Za-z0-9._:/@-]+)/u.exec(String(text ?? ''))
  return m === null ? null : m[1]
}

/** The text shown in the pill: the id without its provider prefix (« bfl/flux-klein » → « flux-klein »), at most 40 characters. */
export const pillText = (id) => {
  // A GPU's own id (« qwen-image@<uuid> ») says nothing to a person.
  const s = String(id ?? '').split('/').pop().replace(/@[0-9a-f-]{36}$/i, '')
  return s.length > 40 ? s.slice(0, 39) + '…' : s
}

/**
 * Pure. `{ model, kind }` for a call, or null when it deserves no pill.
 * @param {{ toolName: string, args: object|null, answer: string|null }} call
 */
export const pillFor = ({ toolName, args, answer }) => {
  const name = String(toolName ?? '')
  const a = args !== null && typeof args === 'object' ? args : {}
  const given = typeof a.model === 'string' && a.model.trim() !== '' ? a.model.trim() : null
  if (name === 'create_image' || name === 'create_video' || name === 'create_audio') {
    const model = given ?? modelInAnswer(answer)
    return model === null ? null : { model, kind: { create_video: 'video', create_audio: 'audio' }[name] || 'image' }
  }
  if (name === 'subagent' || name.startsWith('subagent_')) {
    const kind = kindOfModel(given)
    return kind === null ? null : { model: given, kind }
  }
  return null
}

/** The call's arguments from DSH's block: an object, a JSON string, or the streamed `{ chunks: [...] }` form. null when unreadable. */
export const argsOf = (block) => {
  if (block === null || typeof block !== 'object') return null
  let v = block.args
  try { if (typeof v === 'function') v = v() } catch (e) { v = null }
  if (v !== null && typeof v === 'object' && Array.isArray(v.chunks)) v = v.chunks.join('')
  if (typeof v !== 'string' && typeof block.argsRaw === 'string') v = block.argsRaw
  if (typeof v === 'string') { try { v = JSON.parse(v) } catch (e) { return null } }
  return v !== null && typeof v === 'object' ? v : null
}

/** The text of the call's answer in DSH's block, or null. */
export const answerOf = (block) => {
  const c = block !== null && typeof block === 'object' ? block.content : null
  if (!Array.isArray(c)) return null
  return c.filter((x) => x !== null && typeof x === 'object' && x.type === 'text' && typeof x.text === 'string').map((x) => x.text).join('\n') || null
}

const CSS = `
.kb-mm-pill{display:inline-flex;align-items:center;flex:0 0 auto;height:18px;padding:0 7px;margin-inline:6px 2px;border-radius:9px;font-size:11px;font-weight:600;
  line-height:1;letter-spacing:.01em;white-space:nowrap;vertical-align:1px;border:1px solid transparent}
.kb-mm-pill[data-kind="image"]{background:#fde68a;color:#713f12;border-color:#facc15}
.kb-mm-pill[data-kind="video"]{background:#e9d5ff;color:#581c87;border-color:#c084fc}
.kb-mm-pill[data-kind="audio"]{background:#bae6fd;color:#0c4a6e;border-color:#38bdf8}
[data-ds-theme-source="dark"] .kb-mm-pill[data-kind="audio"],body[data-ds-dark-theme] .kb-mm-pill[data-kind="audio"]{background:rgba(56,189,248,.18);color:#bae6fd;border-color:rgba(56,189,248,.45)}
[data-ds-theme-source="dark"] .kb-mm-pill[data-kind="image"],body[data-ds-dark-theme] .kb-mm-pill[data-kind="image"]{background:rgba(250,204,21,.18);color:#fde047;border-color:rgba(250,204,21,.45)}
[data-ds-theme-source="dark"] .kb-mm-pill[data-kind="video"],body[data-ds-dark-theme] .kb-mm-pill[data-kind="video"]{background:rgba(192,132,252,.18);color:#e9d5ff;border-color:rgba(192,132,252,.45)}
`

/** The call block DSH hands to the row's view, found in the React props above the row (at most 8 levels). */
const blockOfRow = (row) => {
  const key = Object.keys(row).find((k) => k.startsWith('__reactFiber'))
  let f = key === undefined ? null : row[key]
  for (let i = 0; i < 8 && f; i += 1) {
    const p = f.memoizedProps
    if (p && typeof p === 'object' && p.block && typeof p.block === 'object') return { block: p.block, toolName: p.toolName }
    f = f.return
  }
  return null
}

const decorate = (row) => {
  const found = blockOfRow(row)
  if (found === null) return
  const toolName = String(found.toolName || row.getAttribute('data-tool') || '')
  const pill = pillFor({ toolName, args: argsOf(found.block), answer: answerOf(found.block) })
  const old = row.querySelector(':scope .kb-mm-pill')
  const want = pill === null ? '' : pill.kind + ':' + pill.model
  if ((old === null ? '' : old.getAttribute('data-kb-media-model')) === want) return
  if (old !== null) old.remove()
  if (pill === null) return
  const el = document.createElement('span')
  el.className = 'kb-mm-pill'
  el.setAttribute('data-kb-media-model', want)
  el.setAttribute('data-kind', pill.kind)
  el.title = pill.model
  el.textContent = pillText(pill.model)
  // Next to the name: a subagent's name is its summary (« Infographic Designer »), a picture call's is the row's title.
  const sub = toolName === 'subagent' || toolName.startsWith('subagent_')
  const anchor = sub ? row.querySelector('[class*="_summary"]') : row.querySelector('[class*="_title"]')
  if (anchor !== null && anchor.parentNode !== null) anchor.parentNode.insertBefore(el, anchor.nextSibling)
}

const SELECTOR = '[data-tool="create_image"],[data-tool="create_video"],[data-tool="create_audio"],[data-tool="subagent"],[data-tool^="subagent_"]'

export function start (doc = document) {
  if (doc.getElementById('kb-mm-pill-css') === null) {
    const st = doc.createElement('style')
    st.id = 'kb-mm-pill-css'
    st.textContent = CSS
    doc.head.appendChild(st)
  }
  let queued = false
  const pass = () => { queued = false; try { doc.querySelectorAll(SELECTOR).forEach((row) => { try { decorate(row) } catch (e) { /* one row */ } }) } catch (e) { /* the page */ } }
  const later = () => { if (!queued) { queued = true; setTimeout(pass, 120) } }
  const mo = new MutationObserver((records) => { if (records.every((r) => r.target instanceof Element && r.target.closest('.kb-mm-pill') !== null)) return; later() })
  mo.observe(doc.body, { childList: true, subtree: true })
  pass()
  return () => mo.disconnect()
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.__KB_MM_PILL__ !== true) {
  window.__KB_MM_PILL__ = true
  try { start(document) } catch (e) { /* the chat stays as DSH draws it */ }
}
