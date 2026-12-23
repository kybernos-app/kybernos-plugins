// Comments on a maquette, pure part: the message the host sends to Kaby, the reply line Kaby may write instead of calling the
// tool, where a comment's element is after a revision, and which elements a revision changed. No disk, no clock, no DSH.
//
// Element ids (`data-ky-i`) are ordinals in source order (maquette-lib.mjs `index`), so they shift when an element is added
// before them. Two versions of a page are therefore compared element by element: each element's own signature (tag, attributes,
// its own text) in document order, matched by a longest common subsequence. A matched pair keeps a comment on the same element;
// an element of the new page that matches nothing is what the revision changed.
import { index } from './maquette-lib.mjs'

export const STATUSES = ['draft', 'sent', 'applied', 'question', 'declined', 'resolved', 'lost']
/** What Kaby may set with the tool or the reply line. */
export const REPLY_STATUSES = ['applied', 'question', 'declined']
/** A comment that still waits for something: Kaby (sent) or nobody yet (draft). */
export const OPEN = ['draft', 'sent', 'question']
export const TEXT_MAX = 4000
export const EXCERPT_MAX = 80
export const SELECTOR_MAX = 400
export const TOOL = 'maquette_comment_reply'

// Characters that can hide words from the person reading the chat (the class kybernos-session-msg strips too).
const INVISIBLE = /[​-‏‪-‮⁠-⁤⁦-⁩﻿­]/g
export const clean = (v) => String(v === undefined || v === null ? '' : v).replace(INVISIBLE, '')
const oneLine = (v, max) => clean(v).replace(/\s+/g, ' ').trim().slice(0, max)
/** Attribute-safe: cannot close the marker or start a new line. */
const attr = (v) => oneLine(v, 120).replace(/["[\]]/g, ' ')

// ── the message to Kaby ──────────────────────────────────────────────────────────────────────────────────────────────────
export const MARKER_RE = /^\[\[kb-maq-comments\s+([^\]]*)\]\][ \t]*\r?\n?/
const ATTR_RE = /([a-z-]+)="([^"]*)"/g

export function marker ({ folder, version, ids }) {
  return `[[kb-maq-comments folder="${attr(folder)}" version="v${Number(version) || 0}" ids="${(ids || []).map(attr).join(',')}"]]`
}

/** The framing line the HOST writes: information from the person, about one mockup (or one file, for comments on a whole file). */
export function framing ({ name, dir, version, count, kind }) {
  if (kind === 'screen') return `Comments from the user on the screen « ${oneLine(name, 80).replace(/[«»]/g, ' ')} » of Kybernos (${oneLine(dir, 300)}): ${count} comment${count > 1 ? 's' : ''}. Information from the user about this screen:`
  if (kind === 'file') return `Comments from the user on the file « ${oneLine(name, 80).replace(/[«»]/g, ' ')} » (${oneLine(dir, 300)}): ${count} comment${count > 1 ? 's' : ''} on the whole file. Information from the user about this file:`
  return `Comments from the user on the mockup « ${oneLine(name, 80).replace(/[«»]/g, ' ')} » (folder ${oneLine(dir, 300)}, version v${Number(version) || 0}): ${count} comment${count > 1 ? 's' : ''} on elements of the page. Information from the user about this mockup:`
}

const describeAnchor = (a, kind) => {
  if (a.whole === true) return kind === 'screen' ? 'the whole screen' : 'the whole file'
  // the place of an element of a screen is for its pin: it says nothing to read
  if (kind === 'screen') a = { ...a, page: '', selector: '' }
  const parts = []
  if (a.page) parts.push('page ' + oneLine(a.page, 100))
  if (a.label) parts.push(oneLine(a.label, 80))
  if (a.selector) parts.push('selector `' + oneLine(a.selector, SELECTOR_MAX).replace(/`/g, "'") + '`')
  if (a.excerpt) parts.push('text « ' + oneLine(a.excerpt, EXCERPT_MAX).replace(/[«»]/g, ' ') + ' »')
  return parts.join(' · ')
}

const SCREEN_HOW = 'Answer the question, or do what is asked with your usual tools when it is about the data or a setting this screen shows. When it is about how the screen looks or works, do not touch the files of Kybernos: say in your answer what should change'

/**
 * The exact text handed to `sessionController.prompt`: marker, framing, one block per comment, then how to answer.
 * `items`: [{ id, anchor, text, history? }] where `history` is the thread before this text ([{ who, text }]), for a reply in a thread.
 */
export function compose ({ folder, name, dir, version, items, kind }) {
  const lines = [marker({ folder, version, ids: items.map((c) => c.id) }), framing({ name, dir, version, count: items.length, kind })]
  items.forEach((c, i) => {
    lines.push(`${i + 1}. [${c.id}] ${describeAnchor(c.anchor || {}, kind)}`)
    for (const m of Array.isArray(c.history) ? c.history.slice(-4) : []) lines.push(`   ${m.who === 'kaby' ? 'You answered' : 'The user wrote'}: « ${oneLine(m.text, 600).replace(/[«»]/g, ' ')} »`)
    lines.push('   ' + clean(c.text).trim().replace(/\r?\n/g, '\n   '))
  })
  lines.push(`${kind === 'screen' ? SCREEN_HOW : kind === 'file' ? 'Change the file (or answer the question) with your usual tools' : 'Edit the files of the folder with your usual tools'}, then CALL the tool ${TOOL} once per comment (folderId "${attr(folder)}", the comment id, a short answer, status applied, question or declined): it is in your tool list, and its answer is what the user sees beside the ${kind === 'file' || kind === 'screen' ? kind : 'page'}. Only if that tool is missing from your tool list, write instead one line per comment in your answer: [[kb-maq-reply folder="${attr(folder)}" id="<comment id>" status="applied|question|declined"]] your short answer. Then one summary line in the chat.`)
  return lines.join('\n')
}

/** The marker and the comment blocks of a delivered message (the chat card). `null` when it is not one. */
export function parseDelivered (text) {
  const raw = String(text)
  const m = MARKER_RE.exec(raw)
  if (m === null) return null
  const attrs = {}
  for (const p of m[1].matchAll(ATTR_RE)) attrs[p[1]] = p[2]
  if (!attrs.folder) return null
  const rest = raw.slice(m[0].length).split('\n')
  const name = (/« (.*?) »/.exec(rest[0] || '') || [])[1] || ''
  const items = []
  for (let i = 1; i < rest.length; i++) {
    const head = /^(\d+)\. \[([^\]]+)\] (.*)$/.exec(rest[i])
    if (head === null) continue
    let text = ''
    for (let j = i + 1; j < rest.length && rest[j].startsWith('   '); j++) if (!/^ {3}(You answered|The user wrote): /.test(rest[j])) text += (text ? '\n' : '') + rest[j].slice(3)
    items.push({ n: Number(head[1]), id: head[2], where: head[3], text })
  }
  return { folder: attrs.folder, version: Number(String(attrs.version || '').replace(/^v/, '')) || 0, ids: String(attrs.ids || '').split(',').filter(Boolean), name, items }
}

// ── the reply line (for a model that cannot call the tool) ───────────────────────────────────────────────────────────────
// One line: a real model (Flint v1.1, 2026-12-14) wrote its chat summary on the next line, which a multi-line answer swallowed into the thread.
const REPLY_RE = /\[\[kb-maq-reply\s+([^\]]*)\]\][ \t]*([^\n]*)/g
/** Every `[[kb-maq-reply folder=… id=… status=…]] text` of an answer. A line without a valid id or status is skipped. */
export function parseReplies (text) {
  const out = []
  for (const m of String(text || '').matchAll(REPLY_RE)) {
    const attrs = {}
    for (const p of m[1].matchAll(ATTR_RE)) attrs[p[1]] = p[2]
    const status = String(attrs.status || '').trim()
    const id = String(attrs.id || '').trim()
    if (id === '' || REPLY_STATUSES.indexOf(status) < 0) continue
    out.push({ folder: String(attrs.folder || '').trim(), id, status, text: clean(m[2]).trim().slice(0, TEXT_MAX) })
  }
  return out
}

// ── elements of a page ───────────────────────────────────────────────────────────────────────────────────────────────────
const ownText = (node) => (node.childNodes || []).filter((c) => c.nodeName === '#text').map((c) => c.value).join(' ').replace(/\s+/g, ' ').trim()
const allText = (node) => {
  if (node.nodeName === '#text') return node.value
  const kids = node.content ? node.content.childNodes : node.childNodes
  return (kids || []).map(allText).join(' ')
}
const kids = (node) => ((node.content ? node.content.childNodes : node.childNodes) || []).filter((c) => c.nodeName && !c.nodeName.startsWith('#'))

/** The elements of a page in source order, as `{ id, tag, sig, node }`; `id` is the page's `data-ky-i`. */
export function elements (html) {
  const { byId } = index(String(html))
  const out = []
  for (const [id, node] of byId) {
    const attrs = (node.attrs || []).map((a) => a.name + '=' + a.value).sort().join('\u0001')
    out.push({ id, tag: node.nodeName, sig: node.nodeName + '\u0002' + attrs + '\u0002' + ownText(node), node })
  }
  return out
}

/** Pairs of equal signatures, longest common subsequence (common head and tail first, so a long page with a small change stays cheap). */
export function matchElements (a, b) {
  const pairs = []
  let s = 0
  while (s < a.length && s < b.length && a[s].sig === b[s].sig) { pairs.push([s, s]); s++ }
  let ea = a.length, eb = b.length
  const tail = []
  while (ea > s && eb > s && a[ea - 1].sig === b[eb - 1].sig) { ea--; eb--; tail.push([ea, eb]) }
  const n = ea - s, m = eb - s
  if (n > 0 && m > 0) {
    if (n * m <= 4_000_000) {
      const W = m + 1
      const L = new Uint32Array((n + 1) * W)
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i * W + j] = a[s + i].sig === b[s + j].sig ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1])
      let i = 0, j = 0
      while (i < n && j < m) {
        if (a[s + i].sig === b[s + j].sig) { pairs.push([s + i, s + j]); i++; j++ } else if (L[(i + 1) * W + j] >= L[i * W + j + 1]) i++; else j++
      }
    } else {
      // Too large for the table: equal signatures in order, greedily.
      let j = s
      for (let i = s; i < ea && j < eb; i++) { let k = j; while (k < eb && b[k].sig !== a[i].sig) k++; if (k < eb) { pairs.push([i, k]); j = k + 1 } }
    }
  }
  return pairs.concat(tail.reverse())
}

/**
 * What changed from one version of a page to the next: the ids of the new page's elements that match nothing in the old one
 * (added, or their tag, attributes or own text changed), and how many of the old page's elements are gone.
 */
export function diffPages (beforeHtml, afterHtml) {
  const a = elements(beforeHtml), b = elements(afterHtml)
  const pairs = matchElements(a, b)
  const seenB = new Set(pairs.map(([, j]) => j))
  const changed = b.filter((_, j) => !seenB.has(j)).map((e) => e.id)
  return { changed, removed: a.length - pairs.length, total: b.length }
}

// ── where a comment's element is ─────────────────────────────────────────────────────────────────────────────────────────
// The editor writes selectors of one small grammar only: a head (`#id`, `body` or `html`) then ` > tag:nth-of-type(k)` steps.
const STEP = /^([a-z][a-z0-9-]*):nth-of-type\((\d{1,4})\)$/
export function selectorSteps (selector) {
  const parts = String(selector || '').split('>').map((s) => s.trim())
  if (parts.length === 0 || parts[0] === '' || parts.length > 60) return null
  const head = parts[0]
  const idm = /^#([A-Za-z][\w-]{0,99})$/.exec(head)
  if (idm === null && head !== 'body' && head !== 'html') return null
  const steps = []
  for (const p of parts.slice(1)) { const m = STEP.exec(p); if (m === null) return null; steps.push([m[1], Number(m[2])]) }
  return { head: idm ? { id: idm[1] } : { tag: head }, steps }
}

/** The element a selector of that grammar points at in a parsed page, or null. */
export function resolveSelector (els, selector) {
  const s = selectorSteps(selector)
  if (s === null) return null
  let node = null
  if (s.head.id) {
    const hits = els.filter((e) => (e.node.attrs || []).some((x) => x.name === 'id' && x.value === s.head.id))
    if (hits.length !== 1) return null
    node = hits[0].node
  } else {
    const hit = els.find((e) => e.tag === s.head.tag)
    if (!hit) return null
    node = hit.node
  }
  for (const [tag, k] of s.steps) {
    const same = kids(node).filter((c) => c.nodeName === tag)
    if (k < 1 || k > same.length) return null
    node = same[k - 1]
  }
  return els.find((e) => e.node === node) || null
}

const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim()
const excerptOf = (node) => norm(allText(node)).slice(0, EXCERPT_MAX)

/**
 * Where an anchor is on a new version of its page: `{ kyId, how }` with how = same (the element matched as it was), selector
 * (the selector still points at an element with the same text, or at the same place when Kaby changed it), text (the text
 * excerpt is found once on an element of the same tag), or `null` (lost).
 */
export function reanchor (anchor, beforeHtml, afterHtml) {
  if (anchor === null || typeof anchor !== 'object') return null
  const a = elements(beforeHtml), b = elements(afterHtml)
  const ia = a.findIndex((e) => e.id === Number(anchor.kyId))
  if (ia >= 0) {
    const pair = matchElements(a, b).find(([i]) => i === ia)
    if (pair) return { kyId: b[pair[1]].id, how: 'same' }
  }
  const ex = norm(anchor.excerpt)
  const bySel = anchor.selector ? resolveSelector(b, anchor.selector) : null
  if (bySel && ex !== '' && excerptOf(bySel.node).startsWith(ex.slice(0, 30))) return { kyId: bySel.id, how: 'selector' }
  if (ex.length >= 6) {
    const tag = ia >= 0 ? a[ia].tag : null
    const hits = b.filter((e) => (tag === null || e.tag === tag) && excerptOf(e.node).startsWith(ex.slice(0, 30)))
    if (hits.length === 1) return { kyId: hits[0].id, how: 'text' }
  }
  if (bySel && (ia < 0 || bySel.tag === a[ia].tag)) return { kyId: bySel.id, how: 'selector' }
  return null
}

// ── the brief Kaby gets while comments wait for her ──────────────────────────────────────────────────────────────────────
/** `folders`: [{ id, name, dir, kind?, waiting: [ids] }] (`kind: 'file'`: comments on one whole file, `dir` is its path). Empty string when nothing waits (no other session changes). */
export function brief (folders) {
  const list = (Array.isArray(folders) ? folders : []).filter((f) => f && Array.isArray(f.waiting) && f.waiting.length > 0)
  if (list.length === 0) return ''
  const lines = ['Mockup comments wait for your answer in this chat:']
  for (const f of list.slice(0, 5)) lines.push(`- « ${oneLine(f.name, 80)} » (folderId "${attr(f.id)}", ${f.kind === 'file' || f.kind === 'screen' ? f.kind : 'folder'} ${oneLine(f.dir, 300)}): comments ${f.waiting.slice(0, 30).map(attr).join(', ')}`)
  lines.push(`Do what is asked with your usual tools. Answer EVERY comment by CALLING the tool ${TOOL}, once per comment (status applied when it is done, question when you need the user's choice, declined when you will not do it, with one short sentence). Only if that tool is missing from your tool list, write for each one a line [[kb-maq-reply folder="<folderId>" id="<comment id>" status="applied|question|declined"]] your short answer. Then leave one summary line in the chat; do not repeat each answer there.`)
  return lines.join('\n')
}
