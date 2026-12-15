#!/usr/bin/env node
// V14-B1 / V13-A4: archived workspaces leave the native sidebar, and the workspace
// menu gains « Archive workspace and chats » with an inline confirmation.
// The pure block (CSS builder + unarchived chat list) is imported from the built
// client, the house way, and the wiring is checked in the bundle text.
// Usage: node scripts/test-workspace-archive-menu.mjs   (exit 0 = all pass)
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = join(here, '..')
const client = readFileSync(join(repo, 'packages/kybernos-plugin/client.js'), 'utf8')

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || !detail ? '' : '  -- ' + detail)); if (!cond) failed += 1 }

/* ── The pure block, imported from the built bundle ─────────────────────── */
const parts = client.split('// KB-WS-ARCHIVE-MENU-BEGIN')
ok('pure block marker exists exactly once', parts.length === 2)
const block = parts.length === 2 ? parts[1].split('// KB-WS-ARCHIVE-MENU-END')[0] : ''
const B = await import('data:text/javascript,' + encodeURIComponent(
  block + '\nexport { KB_ARCHIVED_WS_HOST, kbArchivedWsCss, kbWorkspaceOpenSessions }'))

const WS_A = '11111111-2222-4333-8444-555555555555'
const WS_B = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const snapshot = {
  items: [
    { workspaceId: WS_A, sessionIds: ['session-one', 'session-two', 'session-three'] },
    { workspaceId: WS_B, sessionIds: ['session-four'] },
  ],
  archivedSessionIds: ['session-two', 'session-four'],
}
const ui = {
  [WS_A]: { archived: true, name: 'Kept' },
  [WS_B]: { archived: false, name: 'Visible' },
  'not a valid id"': { archived: true },
  broken: null,
}

/* ── kbArchivedWsCss ─────────────────────────────────────────────────────── */
const css = B.kbArchivedWsCss(ui, snapshot)
ok('no archived workspace: no CSS', B.kbArchivedWsCss({}, snapshot) === '' && B.kbArchivedWsCss(null, null) === '')
ok('archived workspace: its leaf section is hidden whole', css.includes('[class*="groupSection"]:has(> span > [data-row-key="workspace:' + WS_A + '"]):not(:has(> div[role="group"])){display:none!important}'))
ok('archived workspace: its header wrapper is hidden (nested children stay)', css.includes('span:has(> [data-row-key="workspace:' + WS_A + '"]){display:none!important}'))
ok('archived workspace: its overflow button is hidden', css.includes('[data-row-key="overflow:' + WS_A + '"]{display:none!important}'))
ok('archived workspace: every own chat row is hidden', ['session-one', 'session-two', 'session-three'].every((s) => css.includes('span:has(> [data-row-key="session:' + s + '"]){display:none!important}')))
ok('a workspace archived:false is left visible', css.includes(WS_B) === false)
ok('an invalid id is ignored (no selector injection)', css.includes('not a valid id') === false)
ok('the CSS is scoped to the sidebar workspace slot', css.indexOf(B.KB_ARCHIVED_WS_HOST) === 0)
ok('native filter show/only: no hiding rules (the native tree already filters)', B.kbArchivedWsCss(ui, snapshot, 'show') === '' && B.kbArchivedWsCss(ui, snapshot, 'only') === '')
ok('native filter default (or absent): hiding rules as before', B.kbArchivedWsCss(ui, snapshot, 'default') === css && B.kbArchivedWsCss(ui, snapshot) === css)

/* ── kbWorkspaceOpenSessions ─────────────────────────────────────────────── */
ok('unarchived chats of one workspace only', JSON.stringify(B.kbWorkspaceOpenSessions(snapshot, WS_A)) === JSON.stringify(['session-one', 'session-three']))
ok('a workspace whose only chat is archived has none to archive', B.kbWorkspaceOpenSessions(snapshot, WS_B).length === 0)
ok('unknown workspace or missing snapshot: no chats', B.kbWorkspaceOpenSessions(snapshot, 'missing').length === 0 && B.kbWorkspaceOpenSessions(null, WS_A).length === 0)

/* ── The menu action (V13-A4) ────────────────────────────────────────────── */
ok('workspace menu contribution registered at order 260', client.includes("id: 'kybernos.archive-workspace'") && client.includes("target: 'workspace'") && client.includes('order: 260'))
ok('bilingual label « Archive workspace and chats »', client.includes("kbe('Archive workspace and chats', 'Archiver l’espace et ses chats')"))
ok('inline confirmation is a submenu with confirm and cancel', client.includes("id: 'kbArchiveWorkspaceConfirm'") && client.includes("id: 'kbArchiveWorkspaceCancel'") && client.includes("kbe('Cancel', 'Annuler')") && client.includes('danger: true'))
ok('the confirm row states the chat count and stays short enough for the submenu', client.includes('kbArchiveWorkspaceConfirmLabel(chats)') && client.includes("Confirm: archive workspace and "))
ok('no action for an already archived workspace or a refused chat archive', client.includes('current.archived === true) return []') && client.includes("access.source('workspace', workspaceId, 'workspace/archiveAllSessions').getSnapshot() !== true"))
ok('confirm archives all chats through DSH then sets the workspace flag', client.includes('await uiWorkspaceSvc.archiveAllSessions(workspaceId)') && client.includes("'kybers/workspace-ui-save', { workspaceId, name: typeof entry.name === 'string'"))
ok('running chats: nothing is flagged and the refusal is explained', client.includes("rpc.code === 'workspace/sessions-active'") && client.includes('still running: stop'))
ok('flag write failure restores the chats just archived', client.includes('await uiWorkspaceSvc.unarchiveSession(archivedIds[i])'))
ok('local flag update hides the sidebar row at once, then a forced store read confirms it (never a pre-write in-flight answer)', client.includes('kbWorkspaceUiLocal(workspaceId, true)') && client.includes('await load(undefined, true)'))

/* ── Sidebar hiding (V14-B1) ─────────────────────────────────────────────── */
ok('the shared store load accepts a forced fresh read (a pre-write in-flight answer never wins)', client.includes('const load = (sidArg, force) => {') && client.includes('if (inflight !== null && force !== true) {'))
ok('sidebar CSS element exists and follows the shared store', client.includes("id = 'kb-archived-workspaces-css'") && client.includes('subs.add(kbArchivedWsPaint)'))
ok('sidebar CSS also follows the DSH workspace snapshot', client.includes('wss.list.subscribe(kbArchivedWsPaint)'))
ok('archiving from the workspace page reflects the flag locally and forces a fresh read', client.includes('kbWorkspaceUiLocal(ws.workspaceId, arch === true)') && client.includes('load(undefined, true)'))
ok('restoring removes the flag (archived:false => no CSS rule)', client.includes('else delete entry.archived') && css.includes(WS_B) === false)

process.exit(failed ? 1 : 0)
