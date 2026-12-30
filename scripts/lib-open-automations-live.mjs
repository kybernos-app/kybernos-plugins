// Opens the Automations page and shows one of its sections through the stable DOM hooks: the main-menu row carries
// `data-kb-row="automations"`, the module's rail (or the standalone tabs bar) carries `data-kb="section-<id>"`, and the
// toolbar carries `data-kb="view-<view>"`. When Tables is mounted the module lands on Home, so checks that read the list
// or a row must ask for the section instead of assuming the landing screen.
import { clickText, waitFor } from './live-page.mjs'

export const AUTOMATIONS_ROW = '.kb4-menu [data-kb-row="automations"]'
export const AUTOMATIONS_PAGE = '[data-kb="page-automations"]'
export const automationsSection = (id) => `[data-kb="section-${id}"]`

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const clickSelector = (page, sel, ms = 5000) => page.evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e) e.click(); return !!e })()`, ms).then((r) => r.val === true)

/** Opens the Automations page by the sidebar row's stable hook (label fallback for an older shell). */
export async function openAutomationsPage(page, ms = 20000) {
  const row = await waitFor(page, `!!document.querySelector(${JSON.stringify(AUTOMATIONS_ROW)})`, Math.min(ms, 12000))
  if (row !== null) await clickSelector(page, AUTOMATIONS_ROW)
  else await clickText(page, 'Automations')
  return (await waitFor(page, `!!document.querySelector(${JSON.stringify(AUTOMATIONS_PAGE)})`, ms)) !== null
}

/** Shows one section: the rail entry in the module (`data-kb="section-yours"`), or the tab of the standalone page. */
export async function showAutomationsSection(page, id = 'yours') {
  const clicked = await clickSelector(page, automationsSection(id))
  if (clicked) await sleep(250)
  return clicked
}

/** Presses the List view of the toolbar when it is offered (a saved choice could be a board or cards). */
export async function showAutomationsListView(page) {
  const clicked = await clickSelector(page, '[data-kb="view-list"]')
  if (clicked) await sleep(250)
  return clicked
}

/** Opens Automations, shows the List section and presses the List view when the toolbar offers it. */
export async function openAutomationsList(page, ms = 20000) {
  if (!(await openAutomationsPage(page, ms))) return false
  await showAutomationsSection(page, 'yours')
  await waitFor(page, `!!document.querySelector('[data-kb="view-list"]') || !!document.querySelector('[data-kb="automations-onboarding"]') || !!document.querySelector('.kba-rowline')`, Math.min(ms, 12000))
  await showAutomationsListView(page)
  return true
}

export { clickSelector, sleep }
