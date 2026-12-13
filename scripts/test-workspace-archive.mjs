#!/usr/bin/env node
// Lot 4 (docs/lot-2026-12-13/RAPPORT.md): archive a workspace + Danger zone tab.
// The DSH registry has no workspace archive, so the flag lives in the plugin's
// workspace UI store (`archived` in `.kyber-workspaces.json`, written by
// saveWorkspaceUi): archiving hides the workspace from the projects list and
// touches no session, folder or log; restoring clears the flag.
// Usage: node scripts/test-workspace-archive.mjs   (exit 0 = all pass)
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = join(here, '..')
const client = readFileSync(join(repo, 'packages/kybernos-plugin/client.js'), 'utf8')
const server = readFileSync(join(repo, 'packages/kybernos-plugin/index.js'), 'utf8')

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || !detail ? '' : '  -- ' + detail)); if (!cond) failed += 1 }

// Server: saveWorkspaceUi writes/clears the flag, preserves it when absent.
ok('server: archived=true sets the flag', server.includes('if (req.archived === true) next.archived = true'))
ok('server: archived=false clears the flag (restore)', server.includes('else if (req.archived === false) next.archived = null'))
ok('server: the flag is set on the entry copied from the previous one (other fields preserved)',
  server.includes('const next = Object.assign({}, prev)') && server.indexOf('next.archived = true') > server.indexOf('const next = Object.assign({}, prev)'))

// Projects list: archived workspaces are out of the default list, reachable by the toggle.
ok('list: the filter drops archived workspaces by default', client.includes('if (archivedOf(w) !== showArchived) return false'))
ok('list: the toggle button exists with its hook', client.includes("'data-kb': 'projects-archived-toggle'"))
ok('list: cards and rows wear the archived tag', (client.match(/archivedOf\(w\) === true \? archTag\(\)/g) || []).length === 2)

// Project page: Danger zone tab with Archive (no confirmation) and Delete (named, armed).
ok('page: the Danger zone tab is in TABS', client.includes("kbt('kbui.insight'), kbt('kbui.dangerzone')]"))
ok('page: the archive zone block exists', client.includes("'data-kb': 'ws-archive-zone'"))
ok('page: archive button, one click (no armed state)', client.includes("'ws-archive-btn'") && client.includes('onClick: () => wsSetArchived(wsArchivedNow !== true)'))
ok('page: restore button shown for an archived workspace', client.includes("'ws-restore-btn'"))
ok('page: delete keeps its named two-click confirmation', client.includes("kbe('Delete « ' + nomDuProjet + ' »?'") && client.includes('onClick: () => (wsDelArm === true ? wsDelete() : setWsDelArm(true))'))
ok('page: delete appears exactly once (moved out of Details, not duplicated)', (client.match(/'data-kb': 'ws-danger-zone'/g) || []).length === 1)
ok('page: archive restates the saved details and the flag in one call',
  client.includes("'kybers/workspace-ui-save', { workspaceId: ws.workspaceId") && client.includes('archived: arch === true }'))
ok('page: archiving returns to the projects list', client.includes("if (arch === true) set({ view: 'projects' })"))

process.exit(failed ? 1 : 0)
