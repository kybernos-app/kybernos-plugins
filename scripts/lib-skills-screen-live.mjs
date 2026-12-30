// Locates the Skills page in the real GUI: the kybernos-skills client page in the host document (`.kbs-root`, the fallback
// when Tables is off) or the kybernos-db module screen rendered in an iframe (`screens/skills.html`).
import { waitFor } from './live-page.mjs'

export const SKILLS_FRAME = '[data-kb="tables-page"][data-screen="skills"] iframe[data-kb="alm-screens"]'
export const SKILLS_ROW = '.kb4-menu [data-kb-row="skills"]'

/** Clicks the Skills menu row and waits for either rendering. Returns 'legacy' | 'iframe' | null. */
export async function openSkillsScreen(page, ms = 20000) {
  await waitFor(page, `!!document.querySelector(${JSON.stringify(SKILLS_ROW)})`, ms)
  await page.evalJs(`(() => { const r = document.querySelector(${JSON.stringify(SKILLS_ROW)}); if (r) r.click(); return !!r })()`, 5000)
  return waitFor(page, `(() => {
    if (document.querySelector('.kbs-root')) return 'legacy'
    const f = document.querySelector(${JSON.stringify(SKILLS_FRAME)})
    try { const d = f && f.contentDocument; if (d && d.querySelector('#main') && (d.querySelector('#main').innerText || '').trim() !== '') return 'iframe' } catch (e) { /* not ready */ }
    return null
  })()`, ms)
}

/** JS expression for the document that holds the Skills page. */
export const skillsDocument = (kind) => kind === 'iframe' ? `(document.querySelector(${JSON.stringify(SKILLS_FRAME)}) || {}).contentDocument` : 'document'
