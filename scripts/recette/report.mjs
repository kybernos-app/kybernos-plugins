#!/usr/bin/env node
// The recette's report: one HTML page from the case list and the results the threads append.
//
//   node scripts/recette/report.mjs record <id> ok|ko|na|untestable [--sev P0..P3] [--proof "…"] [--shot path.png] [--note "…"]
//       appends one line to <evidence>/results.jsonl (the last line of an id wins)
//   node scripts/recette/report.mjs html [--out <file>]
//       writes <evidence>/rapport.html (default) from docs/recette/cases-flydev.json and results.jsonl, and prints the counts
//
// Evidence lives outside git (rule 4): $RECETTE_EVIDENCE, default ~/kybernos-archive/recette-2026-12.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const CASES = join(ROOT, 'docs', 'recette', 'cases-flydev.json')
export const EVIDENCE = process.env.RECETTE_EVIDENCE ?? join(homedir(), 'kybernos-archive', 'recette-2026-12')
export const STATUSES = ['ok', 'ko', 'na', 'untestable']
export const SEVERITIES = ['P0', 'P1', 'P2', 'P3']

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/** Last result per case id. Unreadable lines are skipped and counted. */
export function readResults (text) {
  const byId = new Map()
  let bad = 0
  for (const line of String(text ?? '').split('\n')) {
    if (!line.trim()) continue
    try { const r = JSON.parse(line); if (r && r.id) byId.set(r.id, r); else bad++ } catch { bad++ }
  }
  return { byId, bad }
}

export function counts (cases, byId) {
  const c = { total: cases.length, ok: 0, ko: 0, na: 0, untestable: 0, todo: 0, openP0: 0, openP1: 0 }
  for (const k of cases) {
    const r = byId.get(k.id)
    if (!r) { c.todo++; continue }
    c[r.status]++
    const sev = r.sev ?? k.priority
    if (r.status === 'ko' && sev === 'P0') c.openP0++
    if (r.status === 'ko' && sev === 'P1') c.openP1++
  }
  return c
}

export function renderHtml (plan, byId, { evidenceDir = EVIDENCE, at = new Date().toISOString() } = {}) {
  const c = counts(plan.cases, byId)
  const label = { ok: 'OK', ko: 'KO', na: 'N/A', untestable: 'Non testable' }
  const rows = plan.cases.map((k) => {
    const r = byId.get(k.id)
    const st = r ? r.status : 'todo'
    const shots = (r?.shots ?? []).map((s) => `<a href="${esc(relative(evidenceDir, s) || s)}">${esc(s.split('/').pop())}</a>`).join(' ')
    return `<tr class="${st}" data-thread="${esc(k.thread)}"><td>${esc(k.id)}</td><td>${esc(k.thread)}</td><td>${esc(k.block)}</td><td>${esc(r?.sev ?? k.priority)}</td>` +
      `<td>${esc(k.title)}<div class="x">${esc(k.expect)}</div></td><td class="s">${esc(label[st] ?? 'À faire')}</td>` +
      `<td>${esc(r?.proof ?? '')}${r?.note ? `<div class="x">${esc(r.note)}</div>` : ''}${shots ? `<div>${shots}</div>` : ''}</td><td class="x">${esc(r?.at ?? '')}</td></tr>`
  }).join('\n')
  const threads = [...new Set(plan.cases.map((k) => k.thread))]
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Recette ${esc(plan.campaign)}</title>
<style>body{font:14px system-ui,sans-serif;margin:24px;color:#1d1d1f}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:6px 8px;vertical-align:top;text-align:left}
.x{color:#666;font-size:12px}.ok .s{color:#137333}.ko .s{color:#b3261e;font-weight:600}.na .s,.untestable .s{color:#8a6d00}.todo .s{color:#888}
.sum span{display:inline-block;margin-right:16px}button{margin:0 4px 12px 0}</style></head><body>
<h1>Recette ${esc(plan.campaign)}</h1><p class="x">Serveur ${esc(plan.server)} · généré ${esc(at)} · stratégie ${esc(plan.strategy)}</p>
<p class="sum"><span>${c.total} cas</span><span>OK ${c.ok}</span><span>KO ${c.ko}</span><span>N/A ${c.na}</span><span>Non testable ${c.untestable}</span><span>À faire ${c.todo}</span>
<span><b>P0 ouverts ${c.openP0}</b></span><span><b>P1 ouverts ${c.openP1}</b></span></p>
<div><button data-f="">Tous</button>${threads.map((t) => `<button data-f="${esc(t)}">${esc(t)}</button>`).join('')}<button data-f="ko">KO seulement</button></div>
<table><thead><tr><th>Id</th><th>Fil</th><th>Bloc</th><th>Prio</th><th>Cas</th><th>Statut</th><th>Preuve</th><th>Quand</th></tr></thead><tbody>
${rows}
</tbody></table>
<script>document.querySelectorAll('button').forEach(b=>b.onclick=()=>{const f=b.dataset.f;document.querySelectorAll('tbody tr').forEach(tr=>{tr.style.display=!f||(f==='ko'?tr.classList.contains('ko'):tr.dataset.thread===f)?'':'none'})})</script>
</body></html>`
}

function main () {
  const argv = process.argv.slice(2)
  const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined }
  const plan = JSON.parse(readFileSync(CASES, 'utf8'))
  const resultsFile = join(EVIDENCE, 'results.jsonl')
  if (argv[0] === 'record') {
    const [, id, status] = argv
    if (!plan.cases.some((k) => k.id === id)) { console.error(`unknown case ${id}`); process.exit(2) }
    if (!STATUSES.includes(status)) { console.error(`status must be one of ${STATUSES.join(', ')}`); process.exit(2) }
    const sev = opt('--sev')
    if (sev && !SEVERITIES.includes(sev)) { console.error('severity must be P0..P3'); process.exit(2) }
    if (status === 'ok' && !opt('--proof')) { console.error('an OK needs a --proof (a command, a measure or a screenshot)'); process.exit(2) }
    mkdirSync(EVIDENCE, { recursive: true, mode: 0o700 })
    const shots = argv.flatMap((a, i) => (a === '--shot' ? [argv[i + 1]] : []))
    appendFileSync(resultsFile, JSON.stringify({ id, status, ...(sev ? { sev } : {}), proof: opt('--proof') ?? '', note: opt('--note') ?? '', shots, at: new Date().toISOString() }) + '\n', { mode: 0o600 })
    console.log(`recorded ${id} ${status}`)
  } else if (argv[0] === 'html') {
    const { byId, bad } = readResults(existsSync(resultsFile) ? readFileSync(resultsFile, 'utf8') : '')
    const out = opt('--out') ?? join(EVIDENCE, 'rapport.html')
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, renderHtml(plan, byId))
    console.log(JSON.stringify({ out, ...counts(plan.cases, byId), unreadableLines: bad }))
  } else {
    console.error('usage: report.mjs record <id> <status> [...] | html [--out file]')
    process.exit(2)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
