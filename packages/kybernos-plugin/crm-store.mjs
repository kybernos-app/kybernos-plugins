// Shared CRM store, HTTP request handler, and Kaby agent tools.
// Stored at ~/.dsh/kybernos/crm-data.json (or any caller-supplied path for tests).

import { appendFileSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomBytes } from 'node:crypto'
import { fetchAssetEvents } from './assets-tools.mjs'
import { activitiesFromBase, linkActivities, pushActivities, baseDoor, fromBase, linkCrm, pushToBase } from './crm-base-link.mjs'

export const CRM_STAGES = Object.freeze(['Lead', 'Qualified', 'Proposal', 'Customer'])
export const CRM_ACTIVITY_TYPES = Object.freeze(['call', 'sms', 'email', 'task', 'note'])
// An agent's id on an activity: 'kaby' or a team's id (the shape the AI Agent Teams seam lists).
export const AGENT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/
import { agentHasTool } from './tool-profiles.mjs'

export const CRM_CHUNK_NAME = 'kybernos:crm'
export const CRM_CHUNK_ORDER = 142
export const CRM_PROMPT = [
  'CRM tools (Kybernos): you share a live CRM database with the user\'s Kybernos CRM app.',
  'Read with crm_list_contacts, crm_list_companies and crm_list_activities (the calls, SMS, emails and notes on the timeline).',
  'Write with crm_upsert_contact and crm_upsert_company (name, email, phone, role, companyId, stage, dealValue, agent, needsAction for a contact; name, domain, industry, size, location, arr for a company). They update the record they match (by id, then e-mail for a contact, domain or name for a company) instead of creating a new one, and the answer says so: tell the user when you updated a record rather than created one.',
  'Use crm_add_activity to log a call, SMS, email or note, and crm_delete_contact to delete a contact (ask first unless the user already said to).',
  'Every write is journaled with its author. crm_list_changes shows what changed (by you, the user or a sync); crm_undo_change puts one change back, and is refused rather than forced when the record has changed since.'
].join('\n')

const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/
const MAX_STR = 400
const MAX_BODY = 4000
const DAY_MS = 86400000

const cleanStr = (v, max = MAX_STR) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const cleanNum = (v, fallback = 0) => {
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback
}
const makeId = (prefix) => prefix + '_' + randomBytes(5).toString('hex')

/**
 * The sample records older versions put in every new CRM (invented people and companies). A CRM now starts empty; they are kept to recognise them in a CRM that
 * already has them (`sampleIds`), so they are labelled and can be taken out in one go, and to fill a test.
 */
export function buildSeedCrmData (nowMs = Date.now()) {
  const isoAgo = (daysAgo, hour = 10, min = 0) => {
    const d = new Date(nowMs - daysAgo * DAY_MS)
    d.setHours(hour, min, 0, 0)
    return d.toISOString()
  }
  const companies = [
    { id: 'co_helios', name: 'Helios Design', domain: 'heliosdesign.io', industry: 'Product Studio', workspaceLine: '+44 20 7946 0200', size: '45 people', location: 'London', arr: 48000 },
    { id: 'co_apex', name: 'Apex Logistics', domain: 'apexlogistics.com', industry: 'Supply Chain', workspaceLine: '+1 312-555-0100', size: '210 people', location: 'Chicago', arr: 112000 },
    { id: 'co_nordic', name: 'Nordic Cloud', domain: 'nordiccloud.net', industry: 'Infrastructure', workspaceLine: '+46 8 555 0100', size: '90 people', location: 'Stockholm', arr: 84000 },
    { id: 'co_meridian', name: 'Meridian Labs', domain: 'meridianlabs.ai', industry: 'Biotech SaaS', workspaceLine: '+1 617-555-0100', size: '64 people', location: 'Boston', arr: 66000 }
  ]
  const contacts = [
    { id: 'ct_1', name: 'Claire Bennett', role: 'VP Operations', companyId: 'co_apex', email: 'claire@apexlogistics.com', phone: '+1 312-555-0148', stage: 'Proposal', dealValue: 64000, agent: 'Kaby Sales', needsAction: true, lastTouch: '12m ago' },
    { id: 'ct_2', name: 'Marcus Lindholm', role: 'Head of Platform', companyId: 'co_nordic', email: 'marcus@nordiccloud.net', phone: '+46 8 555 0192', stage: 'Qualified', dealValue: 42000, agent: 'Kaby Sales', needsAction: true, lastTouch: '41m ago' },
    { id: 'ct_3', name: 'Hannah Okafor', role: 'Design Director', companyId: 'co_helios', email: 'hannah@heliosdesign.io', phone: '+44 20 7946 0211', stage: 'Customer', dealValue: 48000, agent: 'Kaby Desk', needsAction: false, lastTouch: '3h ago' },
    { id: 'ct_4', name: 'David Chen', role: 'CTO', companyId: 'co_meridian', email: 'david@meridianlabs.ai', phone: '+1 617-555-0183', stage: 'Proposal', dealValue: 55000, agent: 'Kaby Sales', needsAction: true, lastTouch: '5h ago' },
    { id: 'ct_5', name: 'Sofia Alvarez', role: 'Procurement Lead', companyId: 'co_apex', email: 'sofia@apexlogistics.com', phone: '+1 312-555-0199', stage: 'Lead', dealValue: 28000, agent: 'Kaby Sales', needsAction: false, lastTouch: '1d ago' },
    { id: 'ct_6', name: 'Liam Gallagher', role: 'Engineering Manager', companyId: 'co_nordic', email: 'liam@nordiccloud.net', phone: '+46 8 555 0134', stage: 'Customer', dealValue: 36000, agent: 'Kaby Desk', needsAction: false, lastTouch: '2d ago' }
  ]
  const activities = [
    { id: 'act_1', contactId: 'ct_1', companyId: 'co_apex', type: 'call', direction: 'Inbound', time: 'Today, 10:18', createdAt: isoAgo(0, 10, 18), duration: '02:44', freq: 440, responseMinutes: 8, body: 'Asked about SOC 2 report and annual billing discount for 80 seats.', summary: 'Kaby summary: Ready to sign if security pack and 10% annual terms arrive by Friday.', unhandled: true },
    { id: 'act_2', contactId: 'ct_2', companyId: 'co_nordic', type: 'sms', direction: 'Inbound', time: 'Today, 09:45', createdAt: isoAgo(0, 9, 45), responseMinutes: 11, body: 'Can we move tomorrow\'s technical walkthrough to 14:00 CET?', summary: 'Kaby draft ready: Propose 14:00 CET and attach calendar invite.', unhandled: true },
    { id: 'act_3', contactId: 'ct_4', companyId: 'co_meridian', type: 'email', direction: 'Inbound', time: 'Today, 08:30', createdAt: isoAgo(0, 8, 30), responseMinutes: 15, body: 'Subject: Sandbox API limits — Could you confirm webhook retry windows before we finalize?', summary: 'Kaby draft ready: Explain 5x exponential backoff over 24h.', unhandled: true },
    { id: 'act_4', contactId: 'ct_3', companyId: 'co_helios', type: 'call', direction: 'Outbound', time: 'Yesterday, 16:10', createdAt: isoAgo(1, 16, 10), duration: '04:12', freq: 523, responseMinutes: 12, body: 'Quarterly check-in on workspace seats and custom templates.', summary: 'Kaby summary: Team happy; interested in adding 12 contractor seats next quarter.', unhandled: false },
    { id: 'act_5', contactId: 'ct_1', companyId: 'co_apex', type: 'email', direction: 'Outbound', time: 'Yesterday, 11:20', createdAt: isoAgo(1, 11, 20), responseMinutes: 18, body: 'Sent updated enterprise order form with multi-region hosting addendum.', summary: 'Kaby draft approved: Order form sent with DPA annex.', unhandled: false },
    { id: 'act_6', contactId: 'ct_5', companyId: 'co_apex', type: 'note', direction: 'Internal', time: '2 days ago', createdAt: isoAgo(2, 15, 0), body: 'Procurement cycle closes on the 25th; align legal review with Claire.', summary: '', unhandled: false },
    { id: 'act_7', contactId: 'ct_6', companyId: 'co_nordic', type: 'sms', direction: 'Outbound', time: '2 days ago', createdAt: isoAgo(2, 11, 40), responseMinutes: 9, body: 'Confirmed SSO metadata XML was applied in staging.', summary: 'Kaby draft approved: Confirmed staging SAML assertion.', unhandled: false },
    { id: 'act_8', contactId: 'ct_4', companyId: 'co_meridian', type: 'email', direction: 'Outbound', time: '3 days ago', createdAt: isoAgo(3, 14, 15), responseMinutes: 19, body: 'Shared HIPAA BAA checklist and EU data residency architecture sheet.', summary: 'Kaby draft approved: Sent security and residency pack.', unhandled: false },
    { id: 'act_9', contactId: 'ct_2', companyId: 'co_nordic', type: 'call', direction: 'Outbound', time: '3 days ago', createdAt: isoAgo(3, 10, 5), duration: '05:18', freq: 494, responseMinutes: 14, body: 'Architecture discovery call covering SSO, audit logs, and custom agents.', summary: 'Kaby summary: Needs Okta SAML and role-based workspace isolation.', unhandled: false },
    { id: 'act_10', contactId: 'ct_3', companyId: 'co_helios', type: 'email', direction: 'Inbound', time: '4 days ago', createdAt: isoAgo(4, 13, 22), responseMinutes: 16, body: 'Requested invoice copy for finance and seat usage breakdown.', summary: 'Kaby draft approved: Sent PDF invoice and seat export.', unhandled: false },
    { id: 'act_11', contactId: 'ct_5', companyId: 'co_apex', type: 'sms', direction: 'Inbound', time: '4 days ago', createdAt: isoAgo(4, 9, 50), responseMinutes: 10, body: 'Do you support PO-based invoicing on annual enterprise plans?', summary: 'Kaby draft approved: Confirmed Net-30 PO invoicing.', unhandled: false },
    { id: 'act_12', contactId: 'ct_1', companyId: 'co_apex', type: 'email', direction: 'Inbound', time: '5 days ago', createdAt: isoAgo(5, 17, 5), responseMinutes: 21, body: 'Shared redlines on MSA section 8 (liability cap).', summary: 'Kaby summary: Flagged 2x annual fee cap request for legal review.', unhandled: false },
    { id: 'act_13', contactId: 'ct_6', companyId: 'co_nordic', type: 'call', direction: 'Inbound', time: '6 days ago', createdAt: isoAgo(6, 11, 30), duration: '03:05', freq: 392, responseMinutes: 13, body: 'Verified staging webhook delivery and rate-limit headers.', summary: 'Kaby summary: Staging integration green; ready for production cutover.', unhandled: false }
  ]
  return { version: 1, companies, contacts, activities }
}

const SAMPLE = buildSeedCrmData(0)
const sampleOf = (list) => new Map(list.map((e) => [e.id, e]))
const SAMPLE_BY_KIND = Object.freeze({ companies: sampleOf(SAMPLE.companies), contacts: sampleOf(SAMPLE.contacts), activities: sampleOf(SAMPLE.activities) })
const SAMPLE_FIELDS = Object.freeze({ companies: ['name', 'domain', 'arr'], contacts: ['name', 'email', 'phone', 'stage', 'dealValue'], activities: ['type', 'body'] })
/**
 * The ids of the sample records still as they were shipped: `{ companies, contacts, activities }` (sets). A record the person edited, a sample contact that has a
 * real activity and a sample company that has a real contact are theirs now, and are not in it.
 */
export function sampleIds (data) {
  const untouched = (kind) => new Set(data[kind].filter((e) => { const s = SAMPLE_BY_KIND[kind].get(e.id); return s !== undefined && SAMPLE_FIELDS[kind].every((k) => String(e[k]) === String(s[k])) }).map((e) => e.id))
  const activities = untouched('activities')
  const contacts = untouched('contacts')
  for (const a of data.activities) if (!activities.has(a.id)) contacts.delete(a.contactId)
  const companies = untouched('companies')
  for (const d of data.deals || []) { contacts.delete(d.contactId); companies.delete(d.companyId) }
  for (const c of data.contacts) if (!contacts.has(c.id)) companies.delete(c.companyId)
  for (const a of data.activities) if (!activities.has(a.id)) companies.delete(a.companyId)
  return { companies, contacts, activities }
}
const withoutSamples = (data) => {
  const ids = sampleIds(data)
  return { ...data, companies: data.companies.filter((e) => !ids.companies.has(e.id)), contacts: data.contacts.filter((e) => !ids.contacts.has(e.id)), activities: data.activities.filter((e) => !ids.activities.has(e.id)) }
}
const emptyCrm = () => ({ version: 1, companies: [], contacts: [], activities: [] })

function normalizeCompany (raw, fallbackId) {
  if (raw === null || typeof raw !== 'object') return null
  const name = cleanStr(raw.name, 120)
  if (!name) return null
  const id = typeof raw.id === 'string' && ID_RE.test(raw.id.trim()) ? raw.id.trim() : (fallbackId || makeId('co'))
  return {
    id,
    name,
    domain: cleanStr(raw.domain, 160),
    industry: cleanStr(raw.industry, 120),
    workspaceLine: cleanStr(raw.workspaceLine, 80),
    size: cleanStr(raw.size, 80),
    location: cleanStr(raw.location, 120),
    arr: cleanNum(raw.arr, 0)
  }
}

function normalizeContact (raw, fallbackId) {
  if (raw === null || typeof raw !== 'object') return null
  const name = cleanStr(raw.name, 120)
  if (!name) return null
  const id = typeof raw.id === 'string' && ID_RE.test(raw.id.trim()) ? raw.id.trim() : (fallbackId || makeId('ct'))
  const rawStage = cleanStr(raw.stage, 40)
  const stage = CRM_STAGES.includes(rawStage) ? rawStage : 'Lead'
  const ct = {
    id,
    name,
    role: cleanStr(raw.role, 120),
    companyId: typeof raw.companyId === 'string' && ID_RE.test(raw.companyId.trim()) ? raw.companyId.trim() : '',
    email: cleanStr(raw.email, 180),
    phone: cleanStr(raw.phone, 60),
    stage,
    dealValue: cleanNum(raw.dealValue, 0),
    agent: cleanStr(raw.agent, 80),
    needsAction: Boolean(raw.needsAction),
    lastTouch: cleanStr(raw.lastTouch, 60) || 'Just now'
  }
  if (typeof raw.source === 'string' && raw.source.trim()) ct.source = cleanStr(raw.source, 60)
  return ct
}

function normalizeActivity (raw, fallbackId) {
  if (raw === null || typeof raw !== 'object') return null
  const subject = cleanStr(raw.subject, 300)
  const remoteAddress = cleanStr(raw.remoteAddress || raw.remote_address, 180)
  const body = cleanStr(raw.body || raw.body_text, MAX_BODY) || subject || remoteAddress
  if (!body) return null
  const id = typeof raw.id === 'string' && ID_RE.test(raw.id.trim()) ? raw.id.trim() : (fallbackId || makeId('act'))
  const rawType = cleanStr(raw.type, 20).toLowerCase()
  // a chat is written by the HelpDesk, in the base: the CRM shows it and keeps its kind, its own tools do not make one
  const type = rawType === 'chat' || CRM_ACTIVITY_TYPES.includes(rawType) ? rawType : 'note'
  const createdAt = typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt))
    ? raw.createdAt
    : new Date().toISOString()
  const act = {
    id,
    contactId: typeof raw.contactId === 'string' && ID_RE.test(raw.contactId.trim()) ? raw.contactId.trim() : '',
    companyId: typeof raw.companyId === 'string' && ID_RE.test(raw.companyId.trim()) ? raw.companyId.trim() : '',
    type,
    direction: cleanStr(raw.direction, 40) || (type === 'note' ? 'Internal' : 'Outbound'),
    time: cleanStr(raw.time, 60) || 'Just now',
    createdAt,
    body,
    summary: cleanStr(raw.summary, 600),
    unhandled: Boolean(raw.unhandled)
  }
  if (typeof raw.duration === 'string' && raw.duration.trim()) act.duration = raw.duration.trim().slice(0, 20)
  if (typeof raw.freq === 'number' && Number.isFinite(raw.freq)) act.freq = raw.freq
  if (typeof raw.responseMinutes === 'number' && Number.isFinite(raw.responseMinutes) && raw.responseMinutes >= 0) {
    act.responseMinutes = Math.round(raw.responseMinutes)
  }
  if (typeof raw.source === 'string' && raw.source.trim()) act.source = cleanStr(raw.source, 40)
  if (typeof raw.assetEventId === 'string' && raw.assetEventId.trim()) act.assetEventId = cleanStr(raw.assetEventId, 80)
  if (remoteAddress) act.remoteAddress = remoteAddress
  if (subject) act.subject = subject
  if (typeof raw.status === 'string' && raw.status.trim()) act.status = cleanStr(raw.status, 40).toLowerCase()
  const rawRecUrl = raw.recordingUrl || raw.recording_url
  if (typeof rawRecUrl === 'string' && (/^https?:\/\//i.test(rawRecUrl.trim()) || /^\/(?:kybernos\/crm\/recording\/|v1\/workspaces\/)/i.test(rawRecUrl.trim()))) {
    act.recordingUrl = rawRecUrl.trim().slice(0, 500)
  }
  if (raw.unmatched === true) act.unmatched = true
  // The agent that handled it: 'kaby' (the default agent) or a team's id (AI Agent Teams), and its name as it was then, so the
  // conversation still reads after the team is renamed or deleted. An id that is not of that shape is left out, never guessed.
  const agentId = typeof raw.agentId === 'string' ? raw.agentId.trim() : ''
  if (AGENT_ID_RE.test(agentId)) {
    act.agentId = agentId
    const agentName = cleanStr(raw.agentName, 80)
    if (agentName) act.agentName = agentName
  }
  return act
}

/**
 * Atomic write to disk (temp file in same directory + rename).
 * `beforeRename`, when given, runs once the new data is staged and before it is published: the change journal
 * appends its entry there, so a failure leaves neither the entry nor the change.
 */
export function writeCrmData (filePath, data, beforeRename) {
  const dir = dirname(filePath)
  mkdirSync(dir, { recursive: true })
  const payload = JSON.stringify({
    version: 1,
    ...(isPlain(data.link) ? { link: data.link } : {}),
    companies: Array.isArray(data.companies) ? data.companies : [],
    contacts: Array.isArray(data.contacts) ? data.contacts : [],
    ...(data.deals?.length ? { deals: data.deals } : {}),
    activities: Array.isArray(data.activities) ? data.activities : []
  }, null, 2) + '\n'
  const tmp = filePath + '.tmp-' + process.pid + '-' + randomBytes(4).toString('hex')
  writeFileSync(tmp, payload, 'utf8')
  if (typeof beforeRename === 'function') {
    try { beforeRename() } catch (e) { try { unlinkSync(tmp) } catch (e2) { /* already gone */ } throw e }
  }
  renameSync(tmp, filePath)
}

const isPlainObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const linkTried = new Set()
const activitiesTried = new Set()
/**
 * The contacts and companies of the business base in place of the file's, once the CRM is linked to it (crm-base-link.mjs). The first read that finds the base
 * moves the CRM's rows into it, once per file and process; a failure leaves the CRM on its file. Never throws.
 */
function withBase (filePath, data) {
  const door = baseDoor()
  if (door === null) return data
  try {
    // the base was deleted for good: the CRM's own copy is what is left, and it goes into the next base like a first time
    if (isPlainObj(data.link) && baseStateOf(door) === 'missing') { delete data.link; linkTried.delete(filePath); activitiesTried.delete(filePath) }
    if (!isPlainObj(data.link)) {
      if (linkTried.has(filePath)) return data
      linkTried.add(filePath)
      // the invented records an older version put in the CRM never go into the person's base (linkCrm keeps a copy of the file first)
      Object.assign(data, withoutSamples(data))
      const r = linkCrm(door, data, { filePath })
      if (!r.ok) { console.warn('[kybernos-crm] the contacts could not move into the business base:', r.error); return data }
      data.link = { db: r.db, at: new Date().toISOString() }
      const listed = door.list()
      if (listed.ok) Object.assign(data, normalizedFromBase(listed.records))
      writeCrmData(filePath, data)
      console.log('[kybernos-crm] contacts moved into the business base: companies ' + JSON.stringify(r.companies) + ', people ' + JSON.stringify(r.contacts) + ', copy ' + r.backup)
      return withActivities(filePath, data, door)
    }
    const listed = door.list()
    return withActivities(filePath, listed.ok ? { ...data, ...normalizedFromBase(listed.records) } : data, door)
  } catch (e) {
    return data
  }
}
/** The same for the activities: moved once, then read from the base (`link.activities` says since when). Any failure leaves them on the file. */
function withActivities (filePath, data, door) {
  if (!isPlainObj(door.activities)) return data
  const clean = (list) => list.map((a) => normalizeActivity(a)).filter(Boolean)
  try {
    if (typeof data.link.activities !== 'string') {
      if (activitiesTried.has(filePath)) return data
      activitiesTried.add(filePath)
      const byId = (list) => new Map(list.map((a) => [a.id, stableJson(a)]))
      const same = (list) => { const got = byId(clean(list)); return data.activities.every((a) => got.get(a.id) === stableJson(a)) }
      const r = linkActivities(door, data, { filePath, same })
      if (!r.ok) { console.warn('[kybernos-crm] the activities stay in the CRM file:', r.error); return data }
      data.link = { ...data.link, activities: new Date().toISOString() }
      writeCrmData(filePath, data)
      console.log('[kybernos-crm] activities moved into the business base: ' + r.moved + ', copy ' + r.backup)
    }
    const rows = door.activities.list(); const people = door.list()
    return rows.ok && people.ok ? { ...data, activities: clean(activitiesFromBase(rows.records, people.records)) } : data
  } catch (e) { return data }
}
/** `on`, `archived`, `off`, `missing` or `unreadable`; a door of an older kybernos-db, which cannot say, counts as `on`. */
const baseStateOf = (door) => (door !== null && typeof door.state === 'function' ? door.state() : 'on')
/** Why nothing can be written now (`base_archived`, `base_off`, `base_unreadable`), or null. Only a CRM linked to the business base can be held. */
export function crmHeld (data) {
  if (!isPlainObj(data.link)) return null
  const door = baseDoor()
  if (door === null) return null
  const state = baseStateOf(door)
  return state === 'on' || state === 'missing' ? null : 'base_' + state
}
class CrmHeldError extends Error { constructor (code) { super(code); this.code = code } }
const HELD_CODES = Object.freeze(['base_archived', 'base_off', 'base_unreadable'])
const normalizedFromBase = (records) => {
  const b = fromBase(records)
  return { companies: b.companies.map((c) => normalizeCompany(c)).filter(Boolean), contacts: b.contacts.map((c) => normalizeContact(c)).filter(Boolean) }
}

/**
 * Reads CRM data from disk. A missing file is an empty CRM; a file that cannot be read is set aside under another name (nothing is overwritten) and the CRM is empty.
 * Never throws.
 */
export function readCrmData (filePath) {
  if (typeof filePath !== 'string' || filePath === '') return emptyCrm()
  let raw = null
  try { raw = readFileSync(filePath, 'utf8') } catch (e) { return e.code === 'ENOENT' ? withBase(filePath, emptyCrm()) : emptyCrm() }
  try {
    const parsed = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('corrupt_root')
    }
    const companies = Array.isArray(parsed.companies) ? parsed.companies.map((c) => normalizeCompany(c)).filter(Boolean) : []
    const contacts = Array.isArray(parsed.contacts) ? parsed.contacts.map((c) => normalizeContact(c)).filter(Boolean) : []
    const activities = Array.isArray(parsed.activities) ? parsed.activities.map((a) => normalizeActivity(a)).filter(Boolean) : []
    return withBase(filePath, { version: 1, ...(isPlainObj(parsed.link) ? { link: parsed.link } : {}), companies, contacts, activities,
      ...(Array.isArray(parsed.deals) ? { deals: parsed.deals.map(normalizeDeal).filter(Boolean) } : {}) })
  } catch (e) {
    try { renameSync(filePath, filePath.replace(/\.json$/i, '') + '.unreadable-' + Date.now() + '.json') } catch (e2) { /* read-only fs */ }
    return emptyCrm()
  }
}

// ── Change journal and undo ──────────────────────────────────────────────────
// Every write made through this module appends ONE entry to a sibling file, `<data file without .json>.journal.jsonl`
// (one JSON object per line, append-only, newest CRM_JOURNAL_MAX_ENTRIES kept). An entry holds who (author), what (op), the
// entity before and after, and the side effects on other entities (the contact an activity touches). The entry is appended after
// the new data is staged and before the rename that publishes it (writeCrmData): a failed write leaves neither; a crash between the two
// can only leave an entry whose change never landed, which undo refuses because the entity does not equal the entry's `after`.
// A torn last line is skipped by readers and fenced off by the next append. The journal holds the same personal data as the data file.

export const CRM_JOURNAL_MAX_ENTRIES = 1000
export const CRM_AUTHORS = Object.freeze(['kaby', 'person', 'sync', 'unknown'])
const KIND_KEYS = Object.freeze({ company: 'companies', contact: 'contacts', activity: 'activities', deal: 'deals' })
const NORMALIZERS = Object.freeze({ company: normalizeCompany, contact: normalizeContact, activity: normalizeActivity, deal: normalizeDeal })
const SYNC_IDS_MAX = 200

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const stableJson = (v) => JSON.stringify(v, (k, val) => (isPlain(val) ? Object.fromEntries(Object.entries(val).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : val))
const authorOf = (opts) => (isPlain(opts) && CRM_AUTHORS.includes(opts.author) ? opts.author : 'unknown')
const snapshotCrm = (data) => structuredClone({ deals: data.deals || [], companies: data.companies, contacts: data.contacts, activities: data.activities })

export function crmJournalPath (filePath) {
  return String(filePath).replace(/\.json$/i, '') + '.journal.jsonl'
}

/** Entities that differ between two snapshots: `{ kind, entityId, before, after, index }` (index = position in the array before the change). */
function diffCrm (before, after) {
  const changes = []
  for (const [kind, key] of Object.entries(KIND_KEYS)) {
    const prev = new Map(before[key].map((e, i) => [e.id, { e, i }]))
    const seen = new Set()
    for (const e of after[key] || []) {
      seen.add(e.id)
      const p = prev.get(e.id)
      if (!p) changes.push({ kind, entityId: e.id, before: null, after: e })
      else if (stableJson(p.e) !== stableJson(e)) changes.push({ kind, entityId: e.id, before: p.e, after: e, index: p.i })
    }
    for (const [id, p] of prev) if (!seen.has(id)) changes.push({ kind, entityId: id, before: p.e, after: null, index: p.i })
  }
  return changes
}

/** Names of the fields whose value differs between two versions of an entity. */
const changedFields = (before, after) => Object.keys({ ...before, ...after }).filter((k) => stableJson(before[k]) !== stableJson(after[k]))

function changeLabel (c) {
  const e = c.after || c.before
  const subject = c.kind === 'deal' ? e.title : typeof e.name === 'string' && e.name ? e.name : (typeof e.body === 'string' && e.body ? e.body.slice(0, 40) : c.entityId)
  let label = `${!c.before ? 'Created' : !c.after ? 'Deleted' : 'Updated'} ${c.kind} “${subject}”`
  if (c.before && c.after) {
    const fields = changedFields(c.before, c.after).filter(k => k !== 'revision')
    if (fields.length > 0) label += ': ' + fields.slice(0, 4).join(', ') + (fields.length > 4 ? ', …' : '')
  }
  return label.slice(0, 160)
}

const isChange = (c) => isPlain(c) && Object.hasOwn(KIND_KEYS, c.kind) && typeof c.entityId === 'string' && ID_RE.test(c.entityId) &&
  (c.before === null || isPlain(c.before)) && (c.after === null || isPlain(c.after)) && (c.before !== null || c.after !== null)
const isEntry = (e) => isPlain(e) && typeof e.id === 'string' && ID_RE.test(e.id) && typeof e.at === 'string' && !Number.isNaN(Date.parse(e.at)) &&
  CRM_AUTHORS.includes(e.author) && typeof e.op === 'string' && typeof e.label === 'string' &&
  (e.kind === 'sync' ? e.entityId === null : isChange(e)) &&
  (e.effects === undefined || (Array.isArray(e.effects) && e.effects.every(isChange))) &&
  (e.undoOf === undefined || (typeof e.undoOf === 'string' && ID_RE.test(e.undoOf)))

/** Entries oldest first. Never throws: a missing file is an empty journal; a line that is not a valid entry is skipped and counted. */
function readJournalFile (filePath) {
  const entries = []
  let skipped = 0
  let text = ''
  try { text = readFileSync(crmJournalPath(filePath), 'utf8') } catch (e) { return { entries, skipped } }
  const ids = new Set()
  for (const line of text.split('\n')) {
    if (line === '') continue
    let e = null
    try { e = JSON.parse(line) } catch (err) { /* torn or foreign line */ }
    if (isEntry(e) && !ids.has(e.id)) { ids.add(e.id); entries.push(e) } else skipped += 1
  }
  return { entries, skipped }
}

function appendJournal (filePath, entry) {
  const path = crmJournalPath(filePath)
  mkdirSync(dirname(path), { recursive: true })
  let text = ''
  try { text = readFileSync(path, 'utf8') } catch (e) { if (e.code !== 'ENOENT') throw e }
  const lines = text.split('\n').filter((l) => l !== '')
  const line = JSON.stringify(entry)
  if (lines.length < CRM_JOURNAL_MAX_ENTRIES) {
    // `\n` first when the last line was torn by a crash, so the new entry never fuses with the fragment.
    appendFileSync(path, (text === '' || text.endsWith('\n') ? '' : '\n') + line + '\n', 'utf8')
    return
  }
  // At the cap: keep the newest valid entries and swap the file in one rename.
  const kept = lines.filter((l) => { try { return isEntry(JSON.parse(l)) } catch (e) { return false } }).slice(-(CRM_JOURNAL_MAX_ENTRIES - 1))
  kept.push(line)
  const tmp = path + '.tmp-' + process.pid + '-' + randomBytes(4).toString('hex')
  writeFileSync(tmp, kept.join('\n') + '\n', 'utf8')
  renameSync(tmp, path)
}

function syncSummary (changes, counts) {
  const ids = (kind, wanted) => changes.filter((c) => c.kind === kind && wanted(c)).map((c) => c.entityId).slice(0, SYNC_IDS_MAX)
  return {
    ...counts,
    activityIdsCreated: ids('activity', (c) => !c.before),
    activityIdsUpdated: ids('activity', (c) => c.before),
    contactIdsCreated: ids('contact', (c) => !c.before),
    contactIdsUpdated: ids('contact', (c) => c.before)
  }
}

/**
 * Publishes `data` and journals what changed since `snap` (taken after the read, before the mutation). `meta` is
 * `{ op, kind, id }` for the entity the operation is about (other changed entities become `effects`), plus `undoOf` / `label` for an
 * undo, or `{ op, kind: 'sync', counts, label, author }` for the one summary entry of a sync run. Nothing changed: no entry.
 */
/** The business rules about the deals, which only live here (kybernos-db/modules/rules.mjs), or null without that bundle. */
const dealRules = () => { try { return globalThis[Symbol.for('kybernos.db')]?.rules ?? null } catch (e) { return null } }

function commitCrm (filePath, snap, data, meta, opts) {
  const changes = diffCrm(snap, data)
  const held = changes.length > 0 ? crmHeld(data) : null
  if (held !== null) throw new CrmHeldError(held)
  if (meta.kind !== 'sync') {
    for (const c of changes) {
      const stop = c.kind === 'deal' && c.after !== null ? dealRules()?.check(c.before, c.after, authorOf(opts)) ?? null : null
      if (stop !== null) throw Object.assign(new Error(stop.message), { code: 'rule', rule: stop.rule })
    }
  }
  // linked to the business base: its contacts and companies are written there first; a refusal stops the whole write
  if (isPlain(data.link) && changes.length > 0) {
    const door = baseDoor(); const by = { kaby: 'kaby', person: 'person' }[authorOf(opts)] || 'crm'
    if (door !== null && changes.some((c) => c.kind === 'company' || c.kind === 'contact')) pushToBase(door, changes, by)
    if (door !== null && typeof data.link.activities === 'string' && isPlain(door.activities) && changes.some((c) => c.kind === 'activity')) pushActivities(door, changes, by)
  }
  if (changes.length === 0) { writeCrmData(filePath, data); return null }
  const entry = { id: makeId('chg'), at: new Date().toISOString(), author: meta.author || authorOf(opts), op: meta.op }
  if (meta.kind === 'sync') {
    Object.assign(entry, { kind: 'sync', entityId: null, before: null, after: null, summary: syncSummary(changes, meta.counts), label: meta.label })
  } else {
    const primary = changes.find((c) => c.kind === meta.kind && c.entityId === meta.id) || changes[0]
    Object.assign(entry, primary, { label: meta.label || changeLabel(primary) })
    const effects = changes.filter((c) => c !== primary)
    if (effects.length > 0) entry.effects = effects
    if (meta.undoOf) entry.undoOf = meta.undoOf
  }
  writeCrmData(filePath, data, () => appendJournal(filePath, entry))
  return entry
}

/** Map entryId -> id of the undo entry currently in force on it (an undone undo puts the original back). Forward pass, so a forged cycle cannot loop. */
function undoStates (entries) {
  const by = new Map()
  const seen = new Map()
  for (const e of entries) {
    if (e.undoOf && seen.has(e.undoOf)) {
      by.set(e.undoOf, e.id)
      const target = seen.get(e.undoOf)
      if (target.undoOf && by.get(target.undoOf) === target.id) by.delete(target.undoOf)
    }
    seen.set(e.id, e)
  }
  return by
}

const clampInt = (v, min, max, fallback) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Math.trunc(Number(v)))) : fallback)

/**
 * Reads the journal, newest first, paged. Filters (all optional, equality): `kind` (contact | company | activity | sync), `entityId`, `author`.
 * Each entry carries `undoneBy` (id of the undo entry in force, or null). Never throws.
 * @returns {{ ok: true, entries: object[], total: number, offset: number, limit: number, hasMore: boolean, skipped: number }}
 */
export function listJournal (filePath, opts = {}) {
  const o = isPlain(opts) ? opts : {}
  const limit = clampInt(o.limit, 1, 200, 50)
  const offset = clampInt(o.offset, 0, Number.MAX_SAFE_INTEGER, 0)
  const { entries, skipped } = readJournalFile(filePath)
  const by = undoStates(entries)
  const matching = entries.filter((e) =>
    (typeof o.kind !== 'string' || e.kind === o.kind) &&
    (typeof o.entityId !== 'string' || e.entityId === o.entityId || (e.effects || []).some((x) => x.entityId === o.entityId)) &&
    (typeof o.author !== 'string' || e.author === o.author)).reverse()
  const page = matching.slice(offset, offset + limit).map((e) => ({ ...e, undoneBy: by.get(e.id) || null }))
  return { ok: true, entries: page, total: matching.length, offset, limit, hasMore: offset + limit < matching.length, skipped }
}

const currentOf = (data, c) => (data[KIND_KEYS[c.kind]] || []).find((e) => e.id === c.entityId) || null
const matchesAfter = (data, c) => stableJson(currentOf(data, c)) === stableJson(c.after)

/** Puts `c.before` back (in place if the entity exists, at its old position if it was deleted, removed if the change created it). False if `before` is not a valid entity. */
function restoreChange (data, c) {
  const arr = (data[KIND_KEYS[c.kind]] ??= [])
  const pos = arr.findIndex((e) => e.id === c.entityId)
  if (c.before === null) { if (pos >= 0) arr.splice(pos, 1); return true }
  const entity = NORMALIZERS[c.kind]({ ...c.before, id: c.entityId }, c.entityId)
  if (!entity) return false
  if (pos >= 0) arr[pos] = entity
  else arr.splice(Math.min(Number.isInteger(c.index) ? Math.max(c.index, 0) : 0, arr.length), 0, entity)
  return true
}

/**
 * Undoes one journal entry: the entity goes back to its `before` (removed if the entry created it, recreated if the entry deleted it).
 * Refuses, and changes nothing, when the entity is no longer equal to the entry's `after` (`changed_since`): never a silent overwrite.
 * Side effects on other entities (the contact an activity touched) are restored only if they still equal their own `after`; the others are listed in `skipped`.
 * The undo is itself journaled, so it can be undone. A sync entry is a summary, not undoable.
 * Errors: invalid_id, entry_not_found, not_undoable, already_undone, changed_since, corrupt_entry.
 */
export function undoEntry (filePath, entryId, opts = {}) {
  if (typeof entryId !== 'string' || !ID_RE.test(entryId.trim())) return { ok: false, error: 'invalid_id' }
  const id = entryId.trim()
  const { entries } = readJournalFile(filePath)
  const entry = entries.find((e) => e.id === id)
  if (!entry) return { ok: false, error: 'entry_not_found' }
  if (entry.kind === 'sync') return { ok: false, error: 'not_undoable' }
  if (undoStates(entries).has(id)) return { ok: false, error: 'already_undone' }
  const data = readCrmData(filePath)
  const snap = snapshotCrm(data)
  if (!matchesAfter(data, entry)) return { ok: false, error: 'changed_since', kind: entry.kind, entityId: entry.entityId, current: currentOf(data, entry) }
  if (!entry.before && data.deals?.some(d => (entry.kind === 'contact' && d.contactId === entry.entityId) ||
    (entry.kind === 'company' && d.companyId === entry.entityId))) return { ok: false, error: 'changed_since' }
  if (!restoreChange(data, entry)) return { ok: false, error: 'corrupt_entry' }
  const skipped = []
  for (const eff of entry.effects || []) {
    if (!(matchesAfter(data, eff) && restoreChange(data, eff))) skipped.push({ kind: eff.kind, entityId: eff.entityId })
  }
  const undo = commitCrm(filePath, snap, data, { op: 'undo', kind: entry.kind, id: entry.entityId, undoOf: entry.id, label: ('Undid: ' + entry.label).slice(0, 160) }, opts)
  return { ok: true, undone: entry.id, changeId: undo ? undo.id : null, skipped, data }
}

// ── CRUD Operations ──────────────────────────────────────────────────────────
// Every write takes `opts.author` ('kaby' | 'person' | 'sync'); without it the journal says 'unknown', never 'person'.

// Reject unknown fields before normalization. Only the creation form sends _isNew.
const CONTACT_FIELDS = new Set(['id', 'name', 'role', 'companyId', 'email', 'phone', 'stage', 'dealValue', 'agent', 'needsAction', 'lastTouch', 'source'])
function unsupportedContactField (input, creating = false) {
  return Object.keys(input).some(key => !CONTACT_FIELDS.has(key) && !(creating && key === '_isNew' && input[key] === true))
}

export function createContact (filePath, input, opts) {
  if (!isPlain(input)) return { ok: false, error: 'invalid_contact' }
  if (unsupportedContactField(input, true)) return { ok: false, error: 'unsupported_contact_field' }
  const contact = normalizeContact(input)
  if (!contact) return { ok: false, error: 'invalid_contact' }
  const data = readCrmData(filePath)
  const snap = snapshotCrm(data)
  const existing = data.contacts.findIndex((c) => c.id === contact.id)
  if (existing >= 0) {
    data.contacts[existing] = contact
  } else {
    data.contacts.unshift(contact)
  }
  const entry = commitCrm(filePath, snap, data, { op: 'create_contact', kind: 'contact', id: contact.id }, opts)
  // `replaced`: the id already existed and the whole record was overwritten by the input (the journal holds the old one).
  return { ok: true, contact, data, replaced: existing >= 0, changeId: entry ? entry.id : null }
}

export function updateContact (filePath, id, patch, opts) {
  if (typeof id !== 'string' || !ID_RE.test(id.trim())) return { ok: false, error: 'invalid_id' }
  if (!isPlain(patch)) return { ok: false, error: 'invalid_payload' }
  const cleanId = id.trim()
  if (unsupportedContactField(patch) || (Object.hasOwn(patch, 'id') && patch.id !== cleanId)) return { ok: false, error: 'unsupported_contact_field' }
  const data = readCrmData(filePath)
  const snap = snapshotCrm(data)
  const idx = data.contacts.findIndex((c) => c.id === cleanId)
  if (idx < 0) return { ok: false, error: 'not_found' }
  const merged = normalizeContact({ ...data.contacts[idx], ...patch, id: cleanId }, cleanId)
  if (!merged) return { ok: false, error: 'invalid_contact' }
  data.contacts[idx] = merged
  const entry = commitCrm(filePath, snap, data, { op: 'update_contact', kind: 'contact', id: cleanId }, opts)
  return { ok: true, contact: merged, data, changeId: entry ? entry.id : null }
}

/**
 * Creates a contact, or updates the one it matches: by `id`, else by e-mail (case-insensitive), else by the same phone AND the same name (a call gives a
 * number, not an e-mail; a number alone may be a shop's shared line, and two e-mails that differ are two people). The answer says which, so a caller never
 * merges silently: `created`, `matchedBy` ('id' | 'email' | 'phone' | null), `merged` (true when it was not an id that found the existing contact) and
 * `changed` (the fields that differ).
 */
export function upsertContact (filePath, input, opts) {
  if (!isPlain(input)) return { ok: false, error: 'invalid_payload' }
  if (unsupportedContactField(input)) return { ok: false, error: 'unsupported_contact_field' }
  const data = readCrmData(filePath)
  const snap = snapshotCrm(data)
  let idx = -1
  let matchedBy = null
  if (typeof input.id === 'string' && ID_RE.test(input.id.trim())) {
    idx = data.contacts.findIndex((c) => c.id === input.id.trim())
    if (idx >= 0) matchedBy = 'id'
  }
  if (idx < 0 && typeof input.email === 'string' && input.email.trim() !== '') {
    const targetEmail = input.email.trim().toLowerCase()
    idx = data.contacts.findIndex((c) => c.email.toLowerCase() === targetEmail)
    if (idx >= 0) matchedBy = 'email'
  }
  if (idx < 0 && typeof input.phone === 'string' && typeof input.name === 'string' && nameKey(input.name) !== '') {
    const mail = typeof input.email === 'string' ? input.email.trim() : ''
    idx = data.contacts.findIndex((c) => nameKey(c.name) === nameKey(input.name) && phonesMatch(c.phone, input.phone) && (mail === '' || c.email.trim() === ''))
    if (idx >= 0) matchedBy = 'phone'
  }
  if (idx >= 0) {
    const keptId = data.contacts[idx].id
    const before = data.contacts[idx]
    // Found by e-mail: the two addresses are equal ignoring case, so the stored spelling stays (the match key is never an edit).
    // Found by phone: same for the number and the name, and an empty e-mail never erases the one already there.
    const kept = matchedBy === 'email' ? { email: before.email } : (matchedBy === 'phone' ? { phone: before.phone, name: before.name, email: before.email || input.email } : {})
    const merged = normalizeContact({ ...before, ...input, ...kept, id: keptId }, keptId)
    if (!merged) return { ok: false, error: 'invalid_contact' }
    data.contacts[idx] = merged
    const entry = commitCrm(filePath, snap, data, { op: 'upsert_contact', kind: 'contact', id: keptId }, opts)
    return { ok: true, created: false, matchedBy, merged: matchedBy !== 'id', changed: changedFields(before, merged), contact: merged, data, changeId: entry ? entry.id : null }
  }
  const created = normalizeContact(input)
  if (!created) return { ok: false, error: 'invalid_contact' }
  data.contacts.unshift(created)
  const entry = commitCrm(filePath, snap, data, { op: 'upsert_contact', kind: 'contact', id: created.id }, opts)
  return { ok: true, created: true, matchedBy: null, merged: false, changed: [], contact: created, data, changeId: entry ? entry.id : null }
}

export function deleteContact (filePath, id, opts) {
  if (typeof id !== 'string' || !ID_RE.test(id.trim())) return { ok: false, error: 'invalid_id' }
  const cleanId = id.trim()
  const data = readCrmData(filePath)
  const snap = snapshotCrm(data)
  const idx = data.contacts.findIndex((c) => c.id === cleanId)
  if (idx < 0) return { ok: false, error: 'not_found' }
  if (data.deals?.some(d => d.contactId === data.contacts[idx].id)) return { ok: false, error: 'linked_deal' }
  const [removed] = data.contacts.splice(idx, 1)
  const entry = commitCrm(filePath, snap, data, { op: 'delete_contact', kind: 'contact', id: cleanId }, opts)
  return { ok: true, removed, data, changeId: entry ? entry.id : null }
}

/** Takes out every sample record still as shipped, in one journaled change that can be undone: `{ ok, removed: { companies, contacts, activities }, data, changeId }`. */
export function removeSamples (filePath, opts) {
  const data = readCrmData(filePath)
  const snap = snapshotCrm(data)
  const ids = sampleIds(data)
  const removed = { companies: ids.companies.size, contacts: ids.contacts.size, activities: ids.activities.size }
  Object.assign(data, withoutSamples(data))
  const first = [...ids.contacts][0]
  const entry = commitCrm(filePath, snap, data, { op: 'remove_samples', kind: 'contact', id: first, label: `Removed the sample records: ${removed.contacts} contacts, ${removed.companies} companies, ${removed.activities} activities` }, opts)
  return { ok: true, removed, data, changeId: entry ? entry.id : null }
}

export function createCompany (filePath, input, opts) {
  const company = normalizeCompany(input)
  if (!company) return { ok: false, error: 'invalid_company' }
  const data = readCrmData(filePath)
  const snap = snapshotCrm(data)
  const existing = data.companies.findIndex((c) => c.id === company.id)
  if (existing >= 0) {
    data.companies[existing] = company
  } else {
    data.companies.unshift(company)
  }
  const entry = commitCrm(filePath, snap, data, { op: 'create_company', kind: 'company', id: company.id }, opts)
  return { ok: true, company, data, replaced: existing >= 0, changeId: entry ? entry.id : null }
}

export function updateCompany (filePath, id, patch, opts) {
  if (typeof id !== 'string' || !ID_RE.test(id.trim())) return { ok: false, error: 'invalid_id' }
  if (patch === null || typeof patch !== 'object') return { ok: false, error: 'invalid_payload' }
  const cleanId = id.trim()
  const data = readCrmData(filePath)
  const snap = snapshotCrm(data)
  const idx = data.companies.findIndex((c) => c.id === cleanId)
  if (idx < 0) return { ok: false, error: 'not_found' }
  const merged = normalizeCompany({ ...data.companies[idx], ...patch, id: cleanId }, cleanId)
  if (!merged) return { ok: false, error: 'invalid_company' }
  data.companies[idx] = merged
  const entry = commitCrm(filePath, snap, data, { op: 'update_company', kind: 'company', id: cleanId }, opts)
  return { ok: true, company: merged, data, changeId: entry ? entry.id : null }
}

/**
 * Creates a company, or updates the one it matches: by `id`, else by domain, else by name (both case-insensitive, blank never matches). The answer
 * says which (`created`, `matchedBy`: 'id' | 'domain' | 'name' | null, `changed`), so a caller never merges silently.
 */
export function upsertCompany (filePath, input, opts) {
  if (input === null || typeof input !== 'object') return { ok: false, error: 'invalid_payload' }
  const data = readCrmData(filePath)
  const snap = snapshotCrm(data)
  const same = (a, b) => a !== '' && a.toLowerCase() === b.toLowerCase()
  let idx = -1
  let matchedBy = null
  if (typeof input.id === 'string' && ID_RE.test(input.id.trim())) {
    idx = data.companies.findIndex((c) => c.id === input.id.trim())
    if (idx >= 0) matchedBy = 'id'
  }
  const domain = cleanStr(input.domain, 160)
  if (idx < 0 && domain !== '') {
    idx = data.companies.findIndex((c) => same(c.domain, domain))
    if (idx >= 0) matchedBy = 'domain'
  }
  const name = cleanStr(input.name, 120)
  if (idx < 0 && name !== '') {
    idx = data.companies.findIndex((c) => same(c.name, name))
    if (idx >= 0) matchedBy = 'name'
  }
  if (idx >= 0) {
    const keptId = data.companies[idx].id
    const before = data.companies[idx]
    // Found by domain or name: that key is equal ignoring case, so the stored spelling stays (the match key is never an edit).
    const merged = normalizeCompany({ ...before, ...input, ...(matchedBy === 'domain' ? { domain: before.domain } : {}), ...(matchedBy === 'name' ? { name: before.name } : {}), id: keptId }, keptId)
    if (!merged) return { ok: false, error: 'invalid_company' }
    data.companies[idx] = merged
    const entry = commitCrm(filePath, snap, data, { op: 'upsert_company', kind: 'company', id: keptId }, opts)
    return { ok: true, created: false, matchedBy, changed: changedFields(before, merged), company: merged, data, changeId: entry ? entry.id : null }
  }
  const created = normalizeCompany(input)
  if (!created) return { ok: false, error: 'invalid_company' }
  data.companies.unshift(created)
  const entry = commitCrm(filePath, snap, data, { op: 'upsert_company', kind: 'company', id: created.id }, opts)
  return { ok: true, created: true, matchedBy: null, changed: [], company: created, data, changeId: entry ? entry.id : null }
}

// A deal belongs to the CRM journal, not to the legacy estimate on a person.
function normalizeDeal (raw) {
  if (!isPlain(raw) || !ID_RE.test(raw.id || '') || !cleanStr(raw.title, 160) ||
    !['Lead', 'Qualified', 'Proposal', 'Won', 'Lost'].includes(raw.stage) ||
    !Number.isFinite(raw.amount) || raw.amount < 0 || raw.amount > 1e12 ||
    !Number.isFinite(raw.odds) || raw.odds < 0 || raw.odds > 100) return null
  return { id: raw.id, revision: raw.revision, title: cleanStr(raw.title, 160), stage: raw.stage,
    amount: Math.round(raw.amount * 100) / 100, odds: raw.stage === 'Won' ? 100 : raw.stage === 'Lost' ? 0 : raw.odds,
    contactId: raw.contactId || '', companyId: raw.companyId || '', notes: cleanStr(raw.notes, 4000) }
}

function linkedParty (data, item) {
  const person = data.contacts.find(c => c.id === item.contactId)
  if (item.contactId && !person) return false
  if (!item.companyId && person) item.companyId = person.companyId || ''
  return !item.companyId || data.companies.some(c => c.id === item.companyId)
}

function saveDeal (filePath, input, opts) {
  if (!isPlain(input)) return { ok: false, error: 'invalid_deal' }
  const data = readCrmData(filePath)
  const snap = snapshotCrm(data)
  const deals = (data.deals ??= [])
  const index = deals.findIndex(d => d.id === input.id)
  if (input.id && (index < 0 || deals[index].revision !== input.revision)) return { ok: false, error: 'changed_since' }
  const deal = normalizeDeal({ ...input, id: input.id || makeId('deal'), revision: makeId('rev') })
  if (!deal || !linkedParty(data, deal)) return { ok: false, error: 'invalid_deal' }
  if (index < 0) deals.unshift(deal)
  else deals[index] = deal
  const was = index < 0 ? null : snap.deals.find((d) => d.id === deal.id) ?? null
  const entry = commitCrm(filePath, snap, data, { op: 'save_deal', kind: 'deal', id: deal.id }, opts)
  // what the rules do with it (a call planned) is done once it is kept, and never undoes it
  let acted = 0
  try { acted = dealRules()?.saved(was, deal, authorOf(opts)) ?? 0 } catch (e) { acted = 0 }
  return { ok: true, deal, data: acted > 0 ? readCrmData(filePath) : data, changeId: entry.id, ...(acted > 0 ? { acted } : {}) }
}

/** Nine in the morning of the next working day, on this computer. */
function nextMorning (now) {
  const d = new Date(now)
  d.setHours(9, 0, 0, 0)
  do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6)
  return d.toISOString()
}
/** What the CRM offers to the business rules: its deals with the last time something happened around them, and a planned task, which is internal: nothing is sent and nobody is called. */
export const crmDoor = (filePath, now = Date.now) => Object.freeze({
  version: 1,
  deals () {
    const data = readCrmData(filePath)
    const moved = new Map()
    for (const e of readJournalFile(filePath).entries) if (e.kind === 'deal') moved.set(e.entityId, e.at)
    const later = (a, b) => (a !== undefined && (b === undefined || Date.parse(a) >= Date.parse(b)) ? a : b)
    return (data.deals || []).map((d) => {
      let touched = moved.get(d.id)
      for (const a of data.activities) {
        const about = d.contactId ? a.contactId === d.contactId : d.companyId !== '' && a.companyId === d.companyId
        if (about && !(planned(a) && a.status !== 'done') && Number.isFinite(Date.parse(a.createdAt))) touched = later(a.createdAt, touched)
      }
      return { id: d.id, title: d.title, stage: d.stage, amount: d.amount, odds: d.odds, contactId: d.contactId, companyId: d.companyId, touched: touched ?? null }
    })
  },
  /** `contact` and `company` are rows of the business base, `contactId` and `companyId` records of the CRM. */
  plan ({ kind, title, about, contactId, companyId, contact, company, registrationKey }) {
    const door = contact || company ? baseDoor() : null
    const rows = door === null ? [] : door.list().records ?? []
    const crmId = (id) => { const r = rows.find((x) => x.id === id); return r === undefined ? '' : r.values.crm_ref || r.id }
    return storeActivity(filePath, {
      type: 'task', source: { call: 'plan_call', message: 'plan_followup' }[kind] || 'plan_task', status: 'planned', time: nextMorning(now()),
      body: String(title) + (about ? ' (' + String(about) + ')' : ''), contactId: contactId || crmId(contact), companyId: companyId || crmId(company)
    }, { author: 'unknown' }, registrationKey)
  }
})


// A planned call is an internal task, never an outbound call or a recent touch.
const planned = a => Boolean(a?.source?.startsWith('plan_'))
function validPlan (data, a) {
  return a.type === 'task' && ['plan_task', 'plan_call', 'plan_followup', 'plan_meeting'].includes(a.source) &&
    ['planned', 'done'].includes(a.status) && !a.unhandled && !a.assetEventId &&
    Number.isFinite(Date.parse(a.time)) && new Date(a.time).toISOString() === a.time && linkedParty(data, a)
}

export function addActivity (filePath, input, opts) {
  return storeActivity(filePath, input, opts)
}

function storeActivity (filePath, input, opts, registrationKey) {
  const activity = normalizeActivity(input)
  if (activity && activity.type === 'chat') activity.type = 'note' // the base may not have the HelpDesk's kind
  if (!activity) return { ok: false, error: 'invalid_activity' }
  const data = readCrmData(filePath)
  const snap = snapshotCrm(data)
  if (planned(activity)) {
    if (!validPlan(data, activity) || input.id) return { ok: false, error: 'invalid_activity' }
    activity.direction = 'Internal'
    if (registrationKey !== undefined) {
      if (typeof registrationKey !== 'string' || !/^reg_[A-Za-z0-9_-]{43}$/.test(registrationKey)) return { ok: false, error: 'invalid_activity' }
      const prior = data.activities.find(a => a.id === registrationKey)
      if (prior) return prior.type === 'task' && prior.source === activity.source && prior.contactId === activity.contactId
        ? { ok: true, activity: prior, data, changeId: null } : { ok: false, error: 'activity_conflict' }
      activity.id = registrationKey
    }
    activity.createdAt = new Date().toISOString()
  }
  if (!activity.companyId && activity.contactId) {
    const ct = data.contacts.find((c) => c.id === activity.contactId)
    if (ct && ct.companyId) activity.companyId = ct.companyId
  }
  data.activities.unshift(activity)
  if (!planned(activity) && activity.contactId) {
    const ct = data.contacts.find((c) => c.id === activity.contactId)
    if (ct) {
      ct.lastTouch = 'Just now'
      if (activity.unhandled) ct.needsAction = true
    }
  }
  const entry = commitCrm(filePath, snap, data, { op: 'add_activity', kind: 'activity', id: activity.id }, opts)
  return { ok: true, activity, data, changeId: entry ? entry.id : null }
}

export function updateActivity (filePath, id, patch, opts) {
  if (typeof id !== 'string' || !ID_RE.test(id.trim())) return { ok: false, error: 'invalid_id' }
  if (patch === null || typeof patch !== 'object') return { ok: false, error: 'invalid_payload' }
  const cleanId = id.trim()
  const data = readCrmData(filePath)
  const snap = snapshotCrm(data)
  const idx = data.activities.findIndex((a) => a.id === cleanId)
  if (idx < 0) return { ok: false, error: 'not_found' }
  const merged = normalizeActivity({ ...data.activities[idx], ...patch, id: cleanId }, cleanId)
  if (!merged) return { ok: false, error: 'invalid_activity' }
  if (planned(merged) !== planned(data.activities[idx]) || (planned(merged) &&
    (!validPlan(data, merged) || Object.keys(patch).some(k => !['id', 'status', 'body', 'source', 'time', 'contactId', 'companyId'].includes(k))))) {
    return { ok: false, error: 'invalid_activity' }
  }
  data.activities[idx] = merged
  if (merged.contactId && patch.unhandled === false) {
    const stillUnhandled = data.activities.some((a) => a.contactId === merged.contactId && a.unhandled)
    const ct = data.contacts.find((c) => c.id === merged.contactId)
    if (ct) ct.needsAction = stillUnhandled
  }
  const entry = commitCrm(filePath, snap, data, { op: 'update_activity', kind: 'activity', id: cleanId }, opts)
  return { ok: true, activity: merged, data, changeId: entry ? entry.id : null }
}

// ── Live Workspace Asset Events Sync ─────────────────────────────────────────

function normalizePhoneDigits (value) {
  return String(value || '').replace(/\D+/g, '')
}

const UNKNOWN_CALLER_TOKENS = new Set([
  'unknown', 'inconnu', 'inconnue', 'anonymous', 'anonyme',
  'private', 'restricted', 'unavailable', 'withheld', 'blocked',
  'caller', 'client', 'customer', 'contact', 'lead', 'prospect',
  'appelant', 'numero masque', 'inbound', 'outbound',
  'inbound call', 'outbound call', 'call', 'phone', 'phone call',
  'voicemail', 'missed call'
])

function normalizeTokenKey (value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

function isPhoneNumberAddress (value) {
  const raw = cleanStr(value, 180).replace(/^tel:/i, '').trim()
  if (!raw || raw.includes('@')) return false
  if (UNKNOWN_CALLER_TOKENS.has(normalizeTokenKey(raw))) return false
  if (!/^[+\d\s().-]+$/.test(raw)) return false
  const digits = normalizePhoneDigits(raw)
  return digits.length >= 6 && digits.length <= 15
}

function formatPhoneNumber (value) {
  const raw = cleanStr(value, 60).replace(/^tel:/i, '').trim()
  if (!raw) return ''
  const compact = raw.replace(/[\s().-]+/g, '')
  const frMatch = compact.match(/^\+33(\d)(\d{2})(\d{2})(\d{2})(\d{2})$/)
  if (frMatch) return `+33 ${frMatch[1]} ${frMatch[2]} ${frMatch[3]} ${frMatch[4]} ${frMatch[5]}`
  const naMatch = compact.match(/^\+1(\d{3})(\d{3})(\d{4})$/)
  if (naMatch) return `+1 ${naMatch[1]}-${naMatch[2]}-${naMatch[3]}`
  return raw
}

function extractContactNameFromSubject (subject, formattedPhone) {
  const fallback = `Phone ${formattedPhone}`
  const s = cleanStr(subject, 300)
  if (!s) return fallback
  const m = s.match(/^(?:(?:inbound|outbound|missed|voice|phone)\s+)?(?:call(?:\s+note)?|appel|note\s+d['’]appel|callback)\s*(?:[—–:-]|from|with|to|avec|de)\s*(.+)$/i)
  if (!m) return fallback
  const cand = m[1].trim().replace(/^["'«(\[]+|["'»)\]]+$/g, '').trim()
  if (cand.length < 2 || cand.length > 60) return fallback
  if (!/[a-zA-ZÀ-ÿ]/.test(cand)) return fallback
  if (normalizePhoneDigits(cand).length >= 6) return fallback
  if (UNKNOWN_CALLER_TOKENS.has(normalizeTokenKey(cand))) return fallback
  if (/^(?:client|caller|contact|customer|phone|number|num[eé]ro|appelant)\s*[+\d\s().-]+$/i.test(cand)) return fallback
  return cand
}

/** A name as it is compared: no case, accent or extra space. */
const nameKey = (v) => String(v || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

function phonesMatch (a, b) {
  const da = normalizePhoneDigits(a)
  const db = normalizePhoneDigits(b)
  if (da.length < 6 || db.length < 6) return false
  if (da === db) return true
  if (da.length >= 9 && db.length >= 9 && da.slice(-9) === db.slice(-9)) return true
  return false
}

function matchContactByRemoteAddress (contacts, remoteAddress) {
  const addr = cleanStr(remoteAddress, 180)
  if (!addr || !Array.isArray(contacts)) return null
  if (addr.includes('@')) {
    const target = addr.toLowerCase()
    return contacts.find((c) => typeof c.email === 'string' && c.email.trim().toLowerCase() === target) || null
  }
  return contacts.find((c) => phonesMatch(c.phone, addr)) || null
}

function formatEventTimeLabel (isoStr, nowMs = Date.now()) {
  const ts = Date.parse(isoStr)
  if (Number.isNaN(ts)) return 'Just now'
  const d = new Date(ts)
  const now = new Date(nowMs)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  if (sameDay) return `Today, ${hh}:${mm}`
  const yest = new Date(nowMs - DAY_MS)
  const isYesterday = d.getFullYear() === yest.getFullYear() && d.getMonth() === yest.getMonth() && d.getDate() === yest.getDate()
  if (isYesterday) return `Yesterday, ${hh}:${mm}`
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${months[d.getMonth()]} ${d.getDate()}, ${hh}:${mm}`
}

function formatDurationSeconds (seconds) {
  const n = Number(seconds)
  if (!Number.isFinite(n) || n <= 0) return ''
  const total = Math.round(n)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0')
}

function mapAssetEventType (rawKind) {
  const k = cleanStr(rawKind, 30).toLowerCase()
  if (k === 'call' || k === 'phone' || k === 'voice') return 'call'
  if (k === 'email' || k === 'mail') return 'email'
  if (k === 'sms' || k === 'text') return 'sms'
  if (k === 'task' || k === 'todo') return 'task'
  return 'note'
}

function mapAssetEventDirection (rawDir) {
  const d = cleanStr(rawDir, 30).toLowerCase()
  if (d === 'inbound' || d === 'incoming' || d === 'in') return 'Inbound'
  if (d === 'outbound' || d === 'outgoing' || d === 'out') return 'Outbound'
  return 'Inbound'
}

/** The opt-in incoming routes seam (kybernos-kyber), read at each sync when that bundle is installed. Never required: without it the CRM works as before. */
const inboundSeam = () => {
  try {
    const s = globalThis[Symbol.for('kybernos.inbound')]
    return s !== null && s !== undefined && typeof s.assign === 'function' && typeof s.notify === 'function' ? s : null
  } catch (e) { return null }
}

/**
 * Merges kybernos-server asset_events into the local CRM store idempotently.
 * Matches remote_address (phone or email) to existing CRM contacts; unmatched events
 * are preserved with unmatched: true so they surface in the Unmatched / Inbound feed.
 * New inbound email/call/SMS events are also offered to the configured agent route (kybernos-kyber's `kybernos.inbound` seam):
 * the activity carries that agent, and the chosen agent handles the event in its own conversation under its usual approvals.
 */
export function mergeAssetEventsIntoCrm (filePath, events, opts = {}) {
  const list = Array.isArray(events) ? events : []
  const nowMs = typeof opts.nowMs === 'number' ? opts.nowMs : Date.now()
  const data = readCrmData(filePath)
  const snap = snapshotCrm(data)
  const inbound = inboundSeam()
  const toRoute = []

  let added = 0
  let updated = 0
  let matched = 0
  let unmatched = 0
  let contactsCreated = 0

  for (const ev of list) {
    if (!ev || typeof ev !== 'object') continue
    const rawEventId = cleanStr(ev.id, 80)
    if (!rawEventId) continue

    const safeEventId = rawEventId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 58)
    const actId = 'ae_' + safeEventId
    const type = mapAssetEventType(ev.kind || ev.type)
    const direction = mapAssetEventDirection(ev.direction)
    const remoteAddress = cleanStr(ev.remote_address || ev.remoteAddress || ev.from || ev.to, 180)
    const subject = cleanStr(ev.subject, 300)
    const bodyText = cleanStr(ev.body_text || ev.body || ev.summary, MAX_BODY)
    const body = bodyText || subject || (remoteAddress ? `${direction} ${type} (${remoteAddress})` : `${direction} ${type} event`)
    const status = cleanStr(ev.status, 40).toLowerCase() || 'completed'
    const createdAt = typeof (ev.created_at || ev.createdAt) === 'string' && !Number.isNaN(Date.parse(ev.created_at || ev.createdAt))
      ? (ev.created_at || ev.createdAt)
      : new Date(nowMs).toISOString()
    const time = formatEventTimeLabel(createdAt, nowMs)
    const duration = formatDurationSeconds(ev.duration_seconds != null ? ev.duration_seconds : ev.durationSeconds)
    const rawRec = typeof (ev.recording_url || ev.recordingUrl) === 'string' ? (ev.recording_url || ev.recordingUrl).trim() : ''
    let recordingUrl = ''
    if (rawRec) {
      if (/\/v1\/workspaces\/[^/]+\/asset-events\/[^/]+\/recording(?:[?#].*)?$/i.test(rawRec)) {
        recordingUrl = '/kybernos/crm/recording/' + encodeURIComponent(rawEventId)
      } else if (/^https?:\/\//i.test(rawRec) || /^\/kybernos\/crm\/recording\//i.test(rawRec)) {
        recordingUrl = rawRec.slice(0, 500)
      }
    }

    let ct = matchContactByRemoteAddress(data.contacts, remoteAddress)
    if (!ct && type === 'call' && isPhoneNumberAddress(remoteAddress)) {
      const formattedPhone = formatPhoneNumber(remoteAddress)
      const autoName = extractContactNameFromSubject(subject, formattedPhone)
      const autoContact = normalizeContact({
        name: autoName,
        phone: formattedPhone,
        stage: 'Lead',
        source: 'Phone call',
        agent: 'Kaby',
        needsAction: direction === 'Inbound' && status !== 'failed',
        lastTouch: time
      })
      if (autoContact) {
        data.contacts.unshift(autoContact)
        ct = autoContact
        contactsCreated += 1
      }
    }
    const contactId = ct ? ct.id : ''
    const companyId = ct && ct.companyId ? ct.companyId : ''
    const isUnmatched = !ct
    if (ct) matched += 1
    else unmatched += 1

    const existingIdx = data.activities.findIndex((a) => a.assetEventId === rawEventId || a.id === actId)
    if (existingIdx >= 0) {
      const prev = data.activities[existingIdx]
      const next = normalizeActivity({
        ...prev,
        id: prev.id,
        contactId: contactId || prev.contactId,
        companyId: companyId || prev.companyId,
        type,
        direction,
        time,
        createdAt,
        body,
        source: 'asset_event',
        assetEventId: rawEventId,
        remoteAddress,
        subject,
        status,
        duration: duration || prev.duration,
        recordingUrl: recordingUrl || prev.recordingUrl,
        unmatched: !(contactId || prev.contactId),
        unhandled: prev.unhandled
      }, prev.id)
      if (next && JSON.stringify(prev) !== JSON.stringify(next)) {
        data.activities[existingIdx] = next
        updated += 1
      }
    } else {
      // Only a new inbound activity is offered to a route: a repeated sync never re-runs an event already filed, and an outbound or failed event is never routed.
      let routed = null
      if (inbound !== null && direction === 'Inbound' && status !== 'failed') {
        try {
          routed = inbound.assign({ id: rawEventId, kind: ev.kind || ev.type, direction: ev.direction, status: ev.status, remote_address: remoteAddress, subject, body_text: bodyText, created_at: createdAt, duration_seconds: ev.duration_seconds })
        } catch (e) { routed = null }
      }
      const created = normalizeActivity({
        id: actId,
        contactId,
        companyId,
        type,
        direction,
        time,
        createdAt,
        body,
        summary: '',
        source: 'asset_event',
        assetEventId: rawEventId,
        remoteAddress,
        subject,
        status,
        duration,
        recordingUrl,
        unmatched: isUnmatched,
        unhandled: direction === 'Inbound' && status !== 'failed',
        ...(routed === null ? {} : { agentId: routed.agentId, agentName: routed.agentName }),
      }, actId)
      if (created) {
        data.activities.unshift(created)
        added += 1
        if (routed !== null) {
          toRoute.push({ id: rawEventId, kind: ev.kind || ev.type, direction: ev.direction, status: ev.status, remote_address: remoteAddress, subject, body_text: bodyText, created_at: createdAt, duration_seconds: ev.duration_seconds })
        }
        if (ct) {
          ct.lastTouch = time
          if (created.unhandled) ct.needsAction = true
        }
      }
    }
  }

  // the base is put away: the events wait on the server, the next sync after it is back brings them
  if (crmHeld(data) !== null) return { ok: true, synced: list.length, added: 0, updated: 0, matched: 0, unmatched: 0, contactsCreated: 0, data: readCrmData(filePath) }
  if (added > 0 || updated > 0 || contactsCreated > 0) {
    data.activities.sort((a, b) => {
      const ta = Date.parse(a.createdAt || '') || 0
      const tb = Date.parse(b.createdAt || '') || 0
      return tb - ta
    })
    // One summary entry for the whole run (ids created / updated), never one per event; a sync is not undoable (the next run would bring the events back).
    const label = `Synced ${list.length} workspace event${list.length === 1 ? '' : 's'}: ${added} new, ${updated} updated` + (contactsCreated > 0 ? `, ${contactsCreated} contact${contactsCreated === 1 ? '' : 's'} created` : '')
    commitCrm(filePath, snap, data, { op: 'sync_asset_events', kind: 'sync', author: 'sync', label, counts: { synced: list.length, added, updated, matched, unmatched, contactsCreated } })
  }

  // After the CRM write is durable: hand the new inbound events to the routed agents. Routing never throws back into the sync.
  if (toRoute.length > 0 && inbound !== null) {
    try { inbound.notify(toRoute) } catch (e) { /* the CRM record stays; the next event can still route */ }
  }
  return { ok: true, synced: list.length, added, updated, matched, unmatched, contactsCreated, data }
}

/**
 * Fetches live asset_events from kybernos-server and merges them into the CRM store.
 * Falls back cleanly to local CRM data when offline or unauthenticated.
 */
export async function syncAssetEventsToCrm (filePath, options = {}) {
  const res = await fetchAssetEvents({
    dshHome: options.dshHome,
    env: options.env,
    getConfig: options.getConfig,
    workspaceId: options.workspaceId,
    fetchImpl: options.fetchImpl,
    limit: typeof options.limit === 'number' ? options.limit : 50,
    kind: options.kind,
    timeoutMs: typeof options.timeoutMs === 'number' ? options.timeoutMs : 8000
  })
  if (!res.ok) {
    const data = readCrmData(filePath)
    return {
      ok: false,
      offline: true,
      error: res.error || 'sync_unavailable',
      message: res.text || 'Could not sync workspace asset events.',
      synced: 0,
      added: 0,
      updated: 0,
      matched: 0,
      unmatched: 0,
      data
    }
  }
  const merged = mergeAssetEventsIntoCrm(filePath, res.events, options)
  return {
    ...merged,
    offline: false,
    workspaceId: res.workspaceId
  }
}

// ── Pure HTTP Handler ────────────────────────────────────────────────────────

const UNDO_STATUS = Object.freeze({ invalid_id: 400, entry_not_found: 404, not_undoable: 409, already_undone: 409, changed_since: 409, corrupt_entry: 409 })

/**
 * Pure HTTP handler for:
 *   GET    /kybernos/crm/data
 *                                          (`held`: why nothing can be written now, or null; `samples`: the ids of the sample records left)
 *   DELETE /kybernos/crm/samples           (takes the sample records out, one change that can be undone)
 *   POST   /kybernos/crm/restore-base      (takes the archived business base back out)
 *   POST   /kybernos/crm/contacts
 *   PATCH  /kybernos/crm/contacts/:id
 *   DELETE /kybernos/crm/contacts/:id
 *   POST   /kybernos/crm/companies
 *   PATCH  /kybernos/crm/companies/:id
 *   POST   /kybernos/crm/deals
 *   POST   /kybernos/crm/activities
 *   PATCH  /kybernos/crm/activities/:id
 *   GET    /kybernos/crm/journal           ?limit &offset &kind &entityId &author  (the change journal, newest first; `opts.query` carries them)
 *   POST   /kybernos/crm/journal/:id/undo  (puts one change back; 404 unknown, 409 not undoable / already undone / changed since)
 */
export function handleCrmRequest (filePath, method, pathname, body, opts) {
  try { return answerCrm(filePath, method, pathname, body, opts) } catch (e) {
    // nothing was written: the page says why instead of pretending it is saved
    if (HELD_CODES.includes(e.code)) return { status: 409, body: { ok: false, error: e.code } }
    if (e.code === 'rule' || e.code === 'waiting') return { status: 409, body: { ok: false, error: e.code, message: e.message, ...(e.rule ? { rule: { id: e.rule.id, title: e.rule.title, phrase: e.rule.phrase } } : {}) } }
    throw e
  }
}

/** The made-up contacts the business base holds (kybernos-db/modules/sample-data.mjs). */
const baseSamples = () => { try { return baseDoor()?.samples?.() ?? [] } catch (e) { return [] } }
/** What the page reads besides the records. */
export function crmStatusOf (data) {
  const ids = sampleIds(data)
  return { deals: data.deals || [], held: crmHeld(data), samples: { companies: [...ids.companies], contacts: [...ids.contacts], activities: [...ids.activities], base: baseSamples() } }
}

function answerCrm (filePath, method, pathname, body, opts) {
  const m = String(method || 'GET').toUpperCase()
  const path = String(pathname || '').replace(/\/+$/, '')

  if (path === '/kybernos/crm/data') {
    if (m !== 'GET') return { status: 405, body: { ok: false, error: 'method_not_allowed' } }
    const data = readCrmData(filePath)
    return { status: 200, body: { ok: true, contacts: data.contacts, companies: data.companies, activities: data.activities, ...crmStatusOf(data) } }
  }

  if (path === '/kybernos/crm/samples') {
    if (m !== 'DELETE') return { status: 405, body: { ok: false, error: 'method_not_allowed' } }
    return { status: 200, body: removeSamples(filePath, opts) }
  }

  if (path === '/kybernos/crm/restore-base') {
    if (m !== 'POST') return { status: 405, body: { ok: false, error: 'method_not_allowed' } }
    const door = baseDoor()
    const res = door !== null && typeof door.restore === 'function' ? door.restore() : { ok: false, error: 'unavailable' }
    return { status: res.ok ? 200 : 409, body: res }
  }

  if (path === '/kybernos/crm/contacts') {
    if (m === 'POST') {
      const res = createContact(filePath, body, opts)
      return res.ok ? { status: 200, body: res } : { status: 400, body: res }
    }
    return { status: 405, body: { ok: false, error: 'method_not_allowed' } }
  }

  if (path.startsWith('/kybernos/crm/contacts/')) {
    const id = decodeURIComponent(path.slice('/kybernos/crm/contacts/'.length))
    if (m === 'PATCH') {
      const res = updateContact(filePath, id, body, opts)
      if (!res.ok) return { status: res.error === 'not_found' ? 404 : 400, body: res }
      return { status: 200, body: res }
    }
    if (m === 'DELETE') {
      const res = deleteContact(filePath, id, opts)
      if (!res.ok) return { status: res.error === 'not_found' ? 404 : 400, body: res }
      return { status: 200, body: res }
    }
    return { status: 405, body: { ok: false, error: 'method_not_allowed' } }
  }

  if (path === '/kybernos/crm/companies') {
    if (m === 'POST') {
      const res = createCompany(filePath, body, opts)
      return res.ok ? { status: 200, body: res } : { status: 400, body: res }
    }
    return { status: 405, body: { ok: false, error: 'method_not_allowed' } }
  }

  if (path.startsWith('/kybernos/crm/companies/')) {
    const id = decodeURIComponent(path.slice('/kybernos/crm/companies/'.length))
    if (m === 'PATCH') {
      const res = updateCompany(filePath, id, body, opts)
      if (!res.ok) return { status: res.error === 'not_found' ? 404 : 400, body: res }
      return { status: 200, body: res }
    }
    return { status: 405, body: { ok: false, error: 'method_not_allowed' } }
  }

  if (path === '/kybernos/crm/deals') {
    if (m !== 'POST') return { status: 405, body: { ok: false, error: 'method_not_allowed' } }
    const res = saveDeal(filePath, body, opts)
    return { status: res.ok ? 200 : res.error === 'changed_since' ? 409 : 400, body: res }
  }

  if (path === '/kybernos/crm/activities') {
    if (m === 'POST') {
      const res = addActivity(filePath, body, opts)
      return res.ok ? { status: 200, body: res } : { status: 400, body: res }
    }
    return { status: 405, body: { ok: false, error: 'method_not_allowed' } }
  }

  if (path.startsWith('/kybernos/crm/activities/')) {
    const id = decodeURIComponent(path.slice('/kybernos/crm/activities/'.length))
    if (m === 'PATCH') {
      const res = updateActivity(filePath, id, body, opts)
      if (!res.ok) return { status: res.error === 'not_found' ? 404 : 400, body: res }
      return { status: 200, body: res }
    }
    return { status: 405, body: { ok: false, error: 'method_not_allowed' } }
  }

  if (path === '/kybernos/crm/journal') {
    if (m !== 'GET') return { status: 405, body: { ok: false, error: 'method_not_allowed' } }
    const q = isPlain(opts) && isPlain(opts.query) ? opts.query : {}
    const pick = (k) => (typeof q[k] === 'string' && q[k] !== '' ? { [k]: q[k] } : {})
    return { status: 200, body: listJournal(filePath, { ...pick('limit'), ...pick('offset'), ...pick('kind'), ...pick('entityId'), ...pick('author') }) }
  }

  const undoMatch = /^\/kybernos\/crm\/journal\/([^/]+)\/undo$/.exec(path)
  if (undoMatch) {
    if (m !== 'POST') return { status: 405, body: { ok: false, error: 'method_not_allowed' } }
    let id = ''
    try { id = decodeURIComponent(undoMatch[1]) } catch (e) { return { status: 400, body: { ok: false, error: 'invalid_id' } } }
    const res = undoEntry(filePath, id, opts)
    if (res.ok) return { status: 200, body: res }
    return { status: UNDO_STATUS[res.error] || 400, body: res }
  }

  return { status: 404, body: { ok: false, error: 'not_found' } }
}

// ── Kaby Agent Tools ─────────────────────────────────────────────────────────

const TEXT = (text) => [{ type: 'text', text }]

const RENDER = { schema: {}, render: (args, value) => TEXT(value && typeof value.text === 'string' ? value.text : 'Done.') }

const UNDO_WORDS = Object.freeze({
  invalid_id: 'That is not a change id: take one from crm_list_changes.',
  entry_not_found: 'No change has that id (the journal keeps the newest 1000).',
  not_undoable: 'A sync run cannot be undone: the next sync would bring its events back.',
  already_undone: 'That change was already undone. To put it back, undo the undo entry that crm_list_changes shows.',
  changed_since: 'Not undone: the record was changed after this change, and undoing would overwrite that. Tell the user and ask what they want.',
  corrupt_entry: 'Not undone: the journal entry is damaged.'
})

const undoHint = (changeId) => (changeId ? ` Undo with crm_undo_change ${changeId}.` : '')
const whenOf = (iso) => String(iso || '').slice(0, 16).replace('T', ' ')
const cut = (v, n) => { const t = String(v == null ? '' : v); return t.length > n ? t.slice(0, n - 1) + '…' : t }

const HELD_WORDS = Object.freeze({
  base_archived: 'Nothing was saved: the business base the CRM writes to is archived. Tell the user; restoring it (Applications, archived apps, or the button in the CRM) is their decision.',
  base_off: 'Nothing was saved: the CRM module of the business base is turned off. Tell the user.',
  base_unreadable: 'Nothing was saved: the business base cannot be read. Tell the user.'
})

export function crmToolDefinitions (filePath) {
  return toolList(filePath).map((def) => ({
    ...def,
    execute: async (args) => {
      try { return await def.execute(args) } catch (e) {
        if (HELD_CODES.includes(e.code)) return { ok: false, error: e.code, text: HELD_WORDS[e.code] }
        if (e.code === 'rule') return { ok: false, error: e.code, text: 'Nothing was saved. ' + e.message + ' Tell the user; only they change or pause their rules.' }
        if (e.code === 'waiting') return { ok: false, error: e.code, text: 'Not saved yet: the change waits for the person in « To approve ». Tell them, and do not try again.' }
        throw e
      }
    }
  }))
}

function toolList (filePath) {
  return [
    {
      name: 'crm_list_contacts',
      description: 'List CRM contacts from the shared Kybernos CRM store. Supports optional stage or search query filtering.',
      parameters: {
        type: 'object',
        properties: {
          stage: { type: 'string', enum: ['Lead', 'Qualified', 'Proposal', 'Customer'], description: 'Optional stage filter.' },
          query: { type: 'string', description: 'Optional case-insensitive substring match against name, email, role, or company.' }
        }
      },
      execute: async (args) => {
        const data = readCrmData(filePath)
        const stage = args && typeof args.stage === 'string' ? args.stage.trim() : ''
        const q = args && typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
        const coMap = new Map(data.companies.map((c) => [c.id, c.name]))
        const contacts = data.contacts.filter((c) => {
          if (stage && c.stage !== stage) return false
          if (q) {
            const hay = [c.name, c.email, c.phone, c.role, coMap.get(c.companyId) || ''].join(' ').toLowerCase()
            if (!hay.includes(q)) return false
          }
          return true
        })
        if (contacts.length === 0) return { ok: true, contacts: [], text: 'No matching CRM contacts found.' }
        const lines = contacts.map((c) => `• ${c.name} (${c.id}) — ${c.stage}, €${c.dealValue}, ${c.email || 'no email'}${coMap.get(c.companyId) ? ', ' + coMap.get(c.companyId) : ''}`)
        return { ok: true, contacts, text: `CRM contacts (${contacts.length}):\n` + lines.join('\n') }
      },
      output: RENDER
    },
    {
      name: 'crm_upsert_contact',
      description: 'Create or update a contact in the shared Kybernos CRM store. It updates the existing contact it matches (by id, else by e-mail, else by the same name and phone) instead of creating a duplicate, and the answer says which it did (created, or updated and matched by id, e-mail or phone) and which fields changed: tell the user when you updated an existing contact. To change one field of a contact, give its id and only that field.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Existing contact id to update.' },
          name: { type: 'string', description: 'Contact full name (required to create a contact; leave out to change another field of an existing one).' },
          role: { type: 'string', description: 'Job title or role.' },
          companyId: { type: 'string', description: 'Linked company id (e.g. co_apex).' },
          email: { type: 'string', description: 'Email address.' },
          phone: { type: 'string', description: 'Phone number.' },
          stage: { type: 'string', enum: ['Lead', 'Qualified', 'Proposal', 'Customer'], description: 'Pipeline stage.' },
          dealValue: { type: 'number', description: 'Estimated deal value in euros.' },
          agent: { type: 'string', description: 'Assigned Kaby agent name.' },
          needsAction: { type: 'boolean', description: 'Whether the contact currently needs follow-up.' }
        }
      },
      execute: async (args) => {
        const res = upsertContact(filePath, args || {}, { author: 'kaby' })
        if (!res.ok) return { ok: false, error: res.error, text: 'Could not save CRM contact: ' + res.error }
        const c = res.contact
        if (res.created) {
          return { ok: true, created: true, contact: c, changeId: res.changeId, text: `Created CRM contact “${c.name}” (id: ${c.id}, stage: ${c.stage}, deal: €${c.dealValue}).` + undoHint(res.changeId) }
        }
        const how = res.matchedBy === 'email' ? `an existing contact with the same e-mail (${c.email}), NOT a new one` : res.matchedBy === 'phone' ? `an existing contact with the same name and phone (${c.phone}), NOT a new one` : 'the existing contact with that id'
        const what = res.changed.length > 0 ? `changed: ${res.changed.join(', ')}` : 'nothing changed'
        return { ok: true, created: false, matchedBy: res.matchedBy, merged: res.merged, changed: res.changed, contact: c, changeId: res.changeId, text: `Updated ${how}: “${c.name}” (id: ${c.id}); ${what}.` + undoHint(res.changeId) }
      },
      output: RENDER
    },
    {
      name: 'crm_delete_contact',
      description: 'Delete a contact from the CRM. Ask the user first unless they already said to delete it. The contact\'s calls, SMS, emails and notes stay on the timeline. It is journaled and can be undone with crm_undo_change.',
      parameters: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', description: 'Contact id (e.g. ct_1), from crm_list_contacts.' }
        }
      },
      execute: async (args) => {
        const res = deleteContact(filePath, args && args.id, { author: 'kaby' })
        if (!res.ok) return { ok: false, error: res.error, text: 'Could not delete CRM contact: ' + res.error }
        return { ok: true, removed: res.removed, changeId: res.changeId, text: `Deleted CRM contact “${res.removed.name}” (id: ${res.removed.id}); its activities stay on the timeline.` + undoHint(res.changeId) }
      },
      output: RENDER
    },
    {
      name: 'crm_list_companies',
      description: 'List companies from the shared Kybernos CRM store.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional case-insensitive filter on name, domain, or industry.' }
        }
      },
      execute: async (args) => {
        const data = readCrmData(filePath)
        const q = args && typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
        const companies = data.companies.filter((co) => {
          if (!q) return true
          return [co.name, co.domain, co.industry, co.location].join(' ').toLowerCase().includes(q)
        })
        if (companies.length === 0) return { ok: true, companies: [], text: 'No matching CRM companies found.' }
        const lines = companies.map((co) => `• ${co.name} (${co.id}) — ${co.industry}, ${co.domain || 'no domain'}, ARR €${co.arr}`)
        return { ok: true, companies, text: `CRM companies (${companies.length}):\n` + lines.join('\n') }
      },
      output: RENDER
    },
    {
      name: 'crm_upsert_company',
      description: 'Create or update a company in the shared Kybernos CRM store. It updates the existing company it matches (by id, else by domain, else by name) instead of creating a duplicate, and the answer says which it did and which fields changed: tell the user when you updated an existing company. To change one field, give the id and only that field.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Existing company id to update.' },
          name: { type: 'string', description: 'Company name (required to create a company).' },
          domain: { type: 'string', description: 'Web domain, e.g. apexlogistics.com.' },
          industry: { type: 'string', description: 'Industry or sector.' },
          workspaceLine: { type: 'string', description: 'Main phone line of the company.' },
          size: { type: 'string', description: 'Size, e.g. “45 people”.' },
          location: { type: 'string', description: 'City or region.' },
          arr: { type: 'number', description: 'Annual recurring revenue in euros.' }
        }
      },
      execute: async (args) => {
        const res = upsertCompany(filePath, args || {}, { author: 'kaby' })
        if (!res.ok) return { ok: false, error: res.error, text: 'Could not save CRM company: ' + res.error }
        const co = res.company
        if (res.created) return { ok: true, created: true, company: co, changeId: res.changeId, text: `Created CRM company “${co.name}” (id: ${co.id}).` + undoHint(res.changeId) }
        const what = res.changed.length > 0 ? `changed: ${res.changed.join(', ')}` : 'nothing changed'
        return { ok: true, created: false, matchedBy: res.matchedBy, changed: res.changed, company: co, changeId: res.changeId, text: `Updated the existing company matched by ${res.matchedBy}, NOT a new one: “${co.name}” (id: ${co.id}); ${what}.` + undoHint(res.changeId) }
      },
      output: RENDER
    },
    {
      name: 'crm_list_activities',
      description: 'List the calls, SMS, emails, tasks and notes on the CRM timeline, newest first. Filter by contact, company, type, or only those that still need the user\'s review. Bodies are cut at 500 characters.',
      parameters: {
        type: 'object',
        properties: {
          contactId: { type: 'string', description: 'Only this contact\'s activities.' },
          companyId: { type: 'string', description: 'Only this company\'s activities.' },
          type: { type: 'string', enum: ['call', 'sms', 'email', 'task', 'note'], description: 'Only this type.' },
          unhandled: { type: 'boolean', description: 'true: only what the user still has to review (the Inbox). false: only what is handled.' },
          query: { type: 'string', description: 'Optional case-insensitive substring match against subject, body, summary or address.' },
          agentId: { type: 'string', description: 'Only what this agent handled: kaby, or a team\'s id.' },
          limit: { type: 'number', description: 'How many to return (default 20, at most 100).' }
        }
      },
      execute: async (args) => {
        const a = isPlain(args) ? args : {}
        const data = readCrmData(filePath)
        const names = new Map(data.contacts.map((c) => [c.id, c.name]))
        const q = typeof a.query === 'string' ? a.query.trim().toLowerCase() : ''
        const limit = clampInt(a.limit, 1, 100, 20)
        const time = (x) => Date.parse(x.createdAt) || 0
        const all = data.activities.filter((x) =>
          (typeof a.contactId !== 'string' || a.contactId === '' || x.contactId === a.contactId.trim()) &&
          (typeof a.companyId !== 'string' || a.companyId === '' || x.companyId === a.companyId.trim()) &&
          (typeof a.type !== 'string' || a.type === '' || x.type === a.type) &&
          (typeof a.unhandled !== 'boolean' || x.unhandled === a.unhandled) &&
          (typeof a.agentId !== 'string' || a.agentId === '' || x.agentId === a.agentId.trim()) &&
          (!q || [x.subject, x.body, x.summary, x.remoteAddress].join(' ').toLowerCase().includes(q))
        ).sort((x, y) => time(y) - time(x))
        const activities = all.slice(0, limit).map((x) => ({ ...x, body: cut(x.body, 500) }))
        if (activities.length === 0) return { ok: true, activities: [], total: 0, text: 'No matching CRM activities found.' }
        const lines = activities.map((x) => `• ${x.id} · ${whenOf(x.createdAt)} · ${x.type} ${x.direction} · ${names.get(x.contactId) || (x.remoteAddress ? x.remoteAddress : 'no contact')} — ${cut(x.subject || x.body, 100)}${x.unhandled ? ' [needs review]' : ''}`)
        return { ok: true, activities, total: all.length, text: `CRM activities (${activities.length} of ${all.length}):\n` + lines.join('\n') }
      },
      output: RENDER
    },
    {
      name: 'crm_add_activity',
      description: 'Log a call, SMS, email, or internal note on a CRM contact or company timeline.',
      parameters: {
        type: 'object',
        required: ['type', 'body'],
        properties: {
          contactId: { type: 'string', description: 'Contact id (e.g. ct_1).' },
          companyId: { type: 'string', description: 'Company id (optional if contactId is given).' },
          type: { type: 'string', enum: ['call', 'sms', 'email', 'note'], description: 'Activity channel/type.' },
          direction: { type: 'string', enum: ['Inbound', 'Outbound', 'Internal'], description: 'Inbound: the contact reached out to us. Outbound: we reached out to them. Internal: a note for the team. Defaults to Internal for a note, Outbound otherwise.' },
          body: { type: 'string', description: 'Activity details or message summary.' },
          summary: { type: 'string', description: 'Optional Kaby summary or draft note.' },
          agentId: { type: 'string', description: 'The agent that handled it: kaby, or the id of the team that answered (AI Agent Teams). Leave it out when no agent did.' },
          agentName: { type: 'string', description: 'That agent\'s name, kept so the conversation still reads if the team is renamed or deleted.' },
          unhandled: { type: 'boolean', description: 'true only for an inbound message the user still has to answer or review: it raises the contact\'s needs-action flag and shows in the Inbox. false (the default) for anything already dealt with, notes included.' }
        }
      },
      execute: async (args) => {
        const res = addActivity(filePath, args || {}, { author: 'kaby' })
        if (!res.ok) return { ok: false, error: res.error, text: 'Could not log CRM activity: ' + res.error }
        return { ok: true, activity: res.activity, changeId: res.changeId, text: `Logged ${res.activity.type} activity (${res.activity.id}) on the CRM timeline.` + undoHint(res.changeId) }
      },
      output: RENDER
    },
    {
      name: 'crm_list_changes',
      description: 'List the latest changes made to the CRM, newest first: by you (kaby), by the user (person) or by a sync. Each has an id that crm_undo_change takes. Use it to answer “what did you change?” and to find the change to undo.',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'number', description: 'How many to return (default 10, at most 50).' },
          kind: { type: 'string', enum: ['contact', 'company', 'activity', 'sync'], description: 'Only changes to this kind of record.' },
          entityId: { type: 'string', description: 'Only changes that touched this record id (e.g. ct_1).' },
          author: { type: 'string', enum: ['kaby', 'person', 'sync'], description: 'Only changes by this author.' },
          includeValues: { type: 'boolean', description: 'Also return the record before and after each change (default false).' }
        }
      },
      execute: async (args) => {
        const a = isPlain(args) ? args : {}
        const res = listJournal(filePath, { limit: clampInt(a.limit, 1, 50, 10), kind: a.kind, entityId: a.entityId, author: a.author })
        const entries = res.entries.map((e) => {
          const out = { id: e.id, at: e.at, author: e.author, op: e.op, kind: e.kind, entityId: e.entityId, label: e.label, undoneBy: e.undoneBy }
          if (a.includeValues === true) { out.before = e.before; out.after = e.after }
          return out
        })
        if (entries.length === 0) return { ok: true, entries: [], total: res.total, text: 'No changes recorded.' }
        const lines = entries.map((e) => `• ${e.id} · ${whenOf(e.at)} · ${e.author} — ${e.label}${e.undoneBy ? ` (undone by ${e.undoneBy})` : ''}`)
        return { ok: true, entries, total: res.total, text: `CRM changes (${entries.length} of ${res.total}, newest first):\n` + lines.join('\n') }
      },
      output: RENDER
    },
    {
      name: 'crm_undo_change',
      description: 'Undo one change to the CRM, by the change id from crm_list_changes or from the answer of a write. The record goes back to what it was before that change (a created record is removed, a deleted one comes back). It is refused, never forced, when the record has been changed since, or when the change was already undone; then tell the user. The undo is itself a change and can be undone.',
      parameters: {
        type: 'object',
        required: ['changeId'],
        properties: {
          changeId: { type: 'string', description: 'The change id, e.g. chg_1a2b3c4d5e.' }
        }
      },
      execute: async (args) => {
        const res = undoEntry(filePath, args && args.changeId, { author: 'kaby' })
        if (!res.ok) return { ok: false, error: res.error, text: UNDO_WORDS[res.error] || 'Could not undo that change: ' + res.error }
        const skipped = res.skipped.length > 0 ? ` Left alone because they changed since: ${res.skipped.map((x) => `${x.kind} ${x.entityId}`).join(', ')}.` : ''
        return { ok: true, undone: res.undone, changeId: res.changeId, skipped: res.skipped, text: `Undid change ${res.undone}.` + skipped + (res.changeId ? ` To put it back, undo ${res.changeId}.` : '') }
      },
      output: RENDER
    }
  ]
}

/** The rights of the Tables (kybernos-db/access), or null without that bundle. The CRM has no rights of its own: once somebody here is limited, it is an administrator's. */
const rightsOfTables = () => { try { return globalThis[Symbol.for('kybernos.db')]?.rights ?? null } catch (e) { return null } }
/** Whether this request of the page is refused the CRM. */
export const crmClosedTo = (req) => rightsOfTables()?.closed(req) === true
const CLOSED = Object.freeze({ ok: false, error: 'forbidden', text: 'The CRM is for administrators only while the rights of this Kybernos are on, and somebody else could be asking you: tell the person to do it on the CRM page.' })
/** A tool of the CRM, refused while an agent cannot say for whom it works. */
export const guardedCrmTool = (def) => ({ ...def, execute: async (...args) => (rightsOfTables()?.shared() === true ? CLOSED : def.execute(...args)) })

/**
 * Registers CRM tools and systemPrompt.context chunk on the plugin context.
 */
export function registerCrmTools (ctx, filePath, guard) {
  const run = typeof guard === 'function'
    ? guard
    : (_name, fn) => { try { fn() } catch (e) { /* never stop DSH from starting */ } }

  run('crm-door', () => { globalThis[Symbol.for('kybernos.crm')] = crmDoor(filePath) })

  run('crm-tools', () => {
    ctx.inject(['tools'], (scope) => {
      if (scope.tools === undefined || typeof scope.tools.register !== 'function') return
      for (const def of crmToolDefinitions(filePath)) {
        scope.tools.register(guardedCrmTool(def))
      }
    })
  })

  run('crm-prompt', () => {
    ctx.inject(['systemPrompt'], (scope) => {
      if (scope.systemPrompt === undefined || typeof scope.systemPrompt.context !== 'function') return
      scope.systemPrompt.context({
        name: CRM_CHUNK_NAME,
        order: CRM_CHUNK_ORDER,
        interpolate: false,
        text: (context) => (agentHasTool(context?.agent, 'crm_list_contacts') ? CRM_PROMPT : '')
      })
    })
  })
}
