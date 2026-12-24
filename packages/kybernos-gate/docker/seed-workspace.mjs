// First-run convenience for the container: give DSH one workspace (a folder it can work in), so the first screen is
// the chat and not a folder picker.
//
//   node seed-workspace.mjs <workspace.json> <folder>
//
// DSH creates `<dsh home>/storages/workspace.json` at its first start with no workspace in it. This adds one only when
// the file has EXACTLY that empty shape: unit "workspace" version 2 (one path per workspace) or version 3 (one owned
// environment per workspace). Any non-empty, incomplete or unknown layout is left alone. It never throws.
import { randomUUID } from 'node:crypto'
import { readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const plainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const emptyTable = (value) => plainObject(value) && Object.keys(value).length === 0
const absentOrEmptyList = (value) => value === undefined || (Array.isArray(value) && value.length === 0)

/** The physical directory to store, or null when `folder` is missing or is not a directory. */
const physicalFolder = (folder) => {
  try {
    const path = realpathSync(folder)
    return statSync(path).isDirectory() ? path : null
  } catch (e) { return null }
}

export function seedWorkspace (file, folder) {
  let doc
  try { doc = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { return false }
  const emptyV2 = doc !== null && typeof doc === 'object' &&
    doc.unit?.name === 'workspace' && doc.unit?.version === 2 &&
    Array.isArray(doc.global?.workspaceIds) && doc.global.workspaceIds.length === 0 &&
    doc.tables?.workspaces !== null && typeof doc.tables?.workspaces === 'object' && Object.keys(doc.tables.workspaces).length === 0
  const emptyV3 = plainObject(doc) &&
    doc.unit?.name === 'workspace' && doc.unit?.version === 3 &&
    plainObject(doc.global) && doc.global.initialized === true &&
    doc.global.defaultWorkspaceId === undefined && doc.global.pendingMutation === undefined &&
    absentOrEmptyList(doc.global.archivedSessionIds) && absentOrEmptyList(doc.global.pinnedSessionIds) &&
    Array.isArray(doc.global.workspaceIds) && doc.global.workspaceIds.length === 0 &&
    plainObject(doc.tables) &&
    Object.keys(doc.tables).every((key) => key === 'workspaces' || key === 'environments') &&
    emptyTable(doc.tables.workspaces) && emptyTable(doc.tables.environments)
  if (!emptyV2 && !emptyV3) return false
  // A v3 environment stores the physical main directory. Keep v2's historical fallback for a caller that only has a spelling.
  const storedFolder = physicalFolder(folder)
  if (emptyV3 && storedFolder === null) return false
  const directory = storedFolder ?? folder
  const id = randomUUID()
  const now = new Date().toISOString()
  doc.global.workspaceIds.push(id)
  if (emptyV3) {
    const environmentId = randomUUID()
    doc.tables.environments[environmentId] = {
      resources: [{ kind: 'dir', path: directory }],
      createdAt: now,
      updatedAt: now,
    }
    doc.tables.workspaces[id] = {
      title: basename(directory),
      defaultEnvironmentId: environmentId,
      sessionIds: [],
      createdAt: now,
      updatedAt: now,
    }
  } else {
    doc.tables.workspaces[id] = { path: directory, title: basename(directory), sessionIds: [], createdAt: now, updatedAt: now }
  }
  try { writeFileSync(file, JSON.stringify(doc)) } catch (e) { return false }
  return true
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, folder] = process.argv.slice(2)
  if (file && folder && seedWorkspace(file, folder)) console.log(`[entrypoint] first workspace: ${folder}`)
}
