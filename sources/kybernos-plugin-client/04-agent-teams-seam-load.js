// ── The AI Agent Teams seam (`kybernos.agentTeams`)
// What another plugin (Kybernos Connect, which routes a messaging connection to an agent) may know of the person's teams: their ids,
// names, look and, for one team, its mission and its roles' routes. Filled from the teams the page last loaded (`kybers/load`); nothing
// is fetched for a caller. `kaby` is reserved for the default agent and is never a team: `resolve('kaby')` is null.
let kbAgentTeamsNow = []
const kbAgentTeamsFill = (data) => {
  try {
    const out = []
    const seen = {}
    const roots = (data !== null && data !== undefined && Array.isArray(data.roots)) ? data.roots : []
    for (const root of roots) {
      for (const k of (root !== null && root !== undefined && Array.isArray(root.kybers) ? root.kybers : [])) {
        if (k === null || k === undefined || typeof k.id !== 'string' || k.id === '' || k.id === 'kaby' || seen[k.id] === true) continue
        if (/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(k.id) !== true) continue
        seen[k.id] = true
        out.push(Object.assign({}, k, { rootId: typeof k.rootId === 'string' ? k.rootId : (root !== null && typeof root.id === 'string' ? root.id : null) }))
      }
    }
    kbAgentTeamsNow = out
  } catch (e) { /* the seam keeps what it had */ }
}
const kbAgentTeamsSeam = Object.freeze({
  version: 1,
  list: () => kbAgentTeamsNow.map((k) => ({ id: k.id, name: typeof k.name === 'string' && k.name !== '' ? k.name : k.id, icon: typeof k.icon === 'string' ? k.icon : null, color: typeof k.color === 'string' ? k.color : null, rootId: typeof k.rootId === 'string' ? k.rootId : null })),
  resolve: (id) => {
    if (typeof id !== 'string' || id === 'kaby') return null
    const k = kbAgentTeamsNow.find((x) => x.id === id)
    if (k === undefined) return null
    return {
      id: k.id,
      name: typeof k.name === 'string' && k.name !== '' ? k.name : k.id,
      mission: typeof k.mission === 'string' ? k.mission : '',
      roles: (Array.isArray(k.roles) ? k.roles : []).filter((r) => r !== null && r !== undefined && typeof r.id === 'string').map((r) => ({
        id: r.id, kind: typeof r.role === 'string' ? r.role : (typeof r.kind === 'string' ? r.kind : null),
        provider: typeof r.provider === 'string' ? r.provider : null, model: typeof r.model === 'string' ? r.model : null,
        prompt: typeof r.prompt === 'string' ? r.prompt : ''
      }))
    }
  },
  // A running member is named « <team>-<role> »: its role's name and the portrait the person sees in AI Agents (null when it has none), or null for a name that is no member of a team.
  member: (label) => {
    if (typeof label !== 'string') return null
    const k = kbAgentTeamsNow.filter((x) => label.startsWith(x.id + '-')).sort((a, b) => b.id.length - a.id.length)[0]
    if (k === undefined) return null
    const id = label.slice(k.id.length + 1)
    const role = (Array.isArray(k.roles) ? k.roles : []).find((r) => r !== null && r !== undefined && r.id === id)
    if (role === undefined) return null
    const face = k.ui !== null && k.ui !== undefined && k.ui.members !== null && k.ui.members !== undefined ? k.ui.members[id] : undefined
    return { team: k.id, role: id, name: typeof role.name === 'string' && role.name !== '' ? role.name : id, portrait: face !== undefined && face !== null && typeof k.rootId === 'string' ? kbMemberAvatarUrl(k.rootId, k.id, id, face.avatarAt) : null }
  },
  // Reads the teams again, for a page that opens before anything loaded them.
  refresh: () => { try { if (typeof kbStoreReload === 'function') kbStoreReload() } catch (e) { /* the seam keeps what it had */ } }
})
try { globalThis[Symbol.for('kybernos.agentTeams')] = kbAgentTeamsSeam } catch (e) { /* outside a browser */ }
// Kybernos Connect's own seam, when it is installed: the connections and which agent answers each.
const kbConnectSeam = () => {
  try {
    const c = globalThis[Symbol.for('kybernos.connect')]
    return (c !== null && c !== undefined && typeof c.list === 'function' && typeof c.setAgent === 'function') ? c : null
  } catch (e) { return null }
}

const kbCollect = async (args) => {
  console.log('[kybers] collect: start', { sid: (args !== null && args !== undefined) ? args.sessionId : null, kbSid: kbSid })
  const out = { ok: true, roots: [], team: null, artifacts: [], pricing: null, warnings: [], goal: null, usage: null, summary: null, catalogErrors: [] }
  const home = kbHome()
  const wf = kbWf()
  if (home === null || wf === null) {
    console.log('[kybers] collect: services unavailable', { home: home, wf: wf !== null })
    out.ok = false
    out.error = 'remote services unavailable (home or workspaceFiles)'
    return out
  }
  const sid = (args !== null && args !== undefined && typeof args.sessionId === 'string') ? args.sessionId : kbSid
  if (typeof sid === 'string' && sid.length > 0) kbSid = sid
  const rootPath = home + '/.dsh/kybers'
  const root = { id: 'installed', label: kbt('ui.installed'), path: rootPath, exists: false, error: null, probe: null, kybers: [], notes: [] }
  const activeList = []
  const dirNames = await kbDiscoverNames(wf, rootPath, sid, activeList)
  // Crews actifs de la session (v2 + legacy) : la vue Crew en fait une carte par kyber.
  out.active = activeList
  root.exists = true
  console.log('[kybers] collect: candidats', { path: rootPath, n: dirNames.length })
  // This fallback runs where the server half has no routes, so it cannot read the person's model list (the server half does, and checks every role
  // against it). It used to show a frozen list as « available »; now it says that nothing is checked and judges no role.
  const noList = { providers: {} }
  out.catalogErrors.push(kbt('ui.nomodellist'))
  const artifacts = []
  for (const name of dirNames) {
    const childDir = joinPath(rootPath, name)
    let text = null
    let target = null
    for (const cand of ['kyber.yml', 'kyber.yaml']) {
      try {
        const t = await kbReadText(wf, joinPath(childDir, cand), 4000)
        if (t !== '') { text = t; target = joinPath(childDir, cand); break }
      } catch (e) { /* pas ce nom */ }
    }
    if (text === null) continue
    const doc = parseKyber(text)
    const kyber = buildKyber(doc, name, target, noList, null)
    for (const r of kyber.roles) r.unchecked = true
    try {
      const extras = await kbListDir(wf, childDir)
      const rows = []
      const skills = []
      for (const e of (extras === null ? [] : extras)) {
        if (e === null || e === undefined) continue
        const n = String(e.name || '')
        if (n.length === 0 || n.charAt(0) === '.') continue
        if (e.type === 'directory') { rows.push({ name: n, type: 'dir' }); if (n === 'skills') {
          try { const sk = await kbListDir(wf, joinPath(childDir, 'skills')); for (const s of (sk === null ? [] : sk)) { if (s !== null && s !== undefined && String(s.name || '').charAt(0) !== '.') skills.push(String(s.name)) } } catch (e2) { /* pas de skills */ }
        } } else rows.push({ name: n, type: 'file', size: typeof e.size === 'number' ? e.size : null })
      }
      rows.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : (a.type === 'dir' ? -1 : 1)))
      kyber.docs = rows.slice(0, 14)
      kyber.skills = skills.sort().slice(0, 12)
    } catch (e) { kyber.docs = []; kyber.skills = [] }
    if (kyber.id !== name) root.notes.push(name + kbt('ui.declaredid') + kyber.id + kbt('ui.differentfolder'))
    root.kybers.push(kyber)
    // artefacts : reports/ + fichiers du dossier (2 niveaux)
    try {
      const scan = await kbListDir(wf, childDir)
      for (const e of (scan === null ? [] : scan)) {
        if (e === null || e === undefined) continue
        const n = String(e.name || '')
        if (n.length === 0 || n.charAt(0) === '.') continue
        const p = joinPath(childDir, n)
        if (e.type === 'file') artifacts.push({ path: p, name: n, size: typeof e.size === 'number' ? e.size : null, workspaceId: name, workspace: name })
        else if (n === 'reports' || n === 'artifacts') {
          try { const inner = await kbListDir(wf, p); for (const f of (inner === null ? [] : inner)) { if (f !== null && f !== undefined && f.type === 'file') { const fn = String(f.name || ''); if (fn.charAt(0) !== '.') artifacts.push({ path: joinPath(p, fn), name: fn, size: typeof f.size === 'number' ? f.size : null, workspaceId: name + '/' + n, workspace: name + '/' + n }) } } } catch (e2) { /* listing impossible */ }
        }
      }
    } catch (e) { console.log('[kybers] artifacts scan fail', name, errText(e)) }
  }
  try {
    const sidecar = await kbReadText(wf, joinPath(rootPath, '.kyber-ui.json'), 8000)
    if (sidecar !== '') {
      const uiMap = JSON.parse(sidecar)
      if (uiMap !== null && typeof uiMap === 'object') {
        for (const k of root.kybers) {
          const u = uiMap[k.id]
          if (u !== null && u !== undefined && typeof u === 'object') k.ui = { name: typeof u.name === 'string' ? u.name : null, icon: typeof u.icon === 'string' ? u.icon : null, color: typeof u.color === 'string' ? u.color : null, category: typeof u.category === 'string' ? u.category : null, hosted: u.hosted === true, tags: Array.isArray(u.tags) === true ? u.tags.filter((t) => typeof t === 'string') : [], avatar: typeof u.avatar === 'string' ? u.avatar : null, avatarAt: typeof u.avatarAt === 'string' ? u.avatarAt : null, members: kbMembersOf(u.members), workflows: Array.isArray(u.workflows) ? u.workflows.filter((w) => w !== null && typeof w === 'object' && typeof w.id === 'string') : [], portraitSheet: kbSheetOf(u.portraitSheet) }
        }
      }
    }
  } catch (e) { /* sidecar optionnel */ }
  out.roots.push(root)
  out.artifacts = artifacts
  console.log('[kybers] collect v1:', { kybers: root.kybers.length, artifacts: artifacts.length, dirNames: dirNames.length, sid: kbSid })
  try {
    const sSvc = kbCtx.get('sessions')
    const snap = sSvc.list.getSnapshot()
    const items = (snap !== null && snap !== undefined && Array.isArray(snap.items) === true) ? snap.items : []
    const members = []
    for (const r of root.kybers) {
      for (const role of r.roles || []) {
        const rid = String(role.id || '').toLowerCase()
        if (rid.length === 0) continue
        for (const it of items) {
          const t = String((it !== null && it !== undefined && it.title !== undefined) ? it.title : '').toLowerCase()
          if (t.length > 0 && t.indexOf(rid) >= 0) { members.push({ name: rid, sessionId: String(it.sessionId || it.id || '') }); break }
        }
      }
    }
    if (members.length > 0) out.team = { members: members }
  } catch (e) { out.team = null }
  return out
}

// KB-TASKS-CLIENT-BEGIN
// Pure helpers of the host calls and of the Automations page, tested by
// packages/kybernos-plugin/test-tasks-client.mjs (which extracts this block).
// Routes that have a local fallback (the page reads the workspace files itself) when the host has no
// routes at all. Any other route has no local copy of its data, so a failed call must say what happened.
const KB_ROUTES_WITH_LOCAL_FALLBACK = new Set(['kybers/load', 'kybers/art-read', 'kybers/art-previews', 'kybers/art-reveal', 'kybers/yaml', 'kybers/save', 'kybers/ui-save'])
// What to do with the answer of a host route. `reply` is { ok, status, json } or null when the request
// itself failed (`failure` is the error). Only a 404 means "this host has no routes": one dropped
// request or one 500 must not switch every later call off until the page is reloaded.
const kbRemoteOutcome = (name, reply, failure) => {
  if (reply !== null && reply.ok === true && reply.json !== undefined) return { use: 'remote', value: reply.json }
  if (reply !== null && reply.status === 404) return { use: 'fallback', hostHasNoRoutes: true }
  if (KB_ROUTES_WITH_LOCAL_FALLBACK.has(name) === true) return { use: 'fallback', hostHasNoRoutes: false }
  if (reply !== null && reply.json !== null && typeof reply.json === 'object' && reply.json.ok === false) return { use: 'remote', value: reply.json }
  const why = reply === null ? String(failure !== null && typeof failure === 'object' && typeof failure.message === 'string' ? failure.message : failure) : (reply.ok === true ? 'unexpected reply' : 'HTTP ' + reply.status)
  return { use: 'error', value: { ok: false, error: why } }
}
const kbMachineTz = () => {
  try { const z = new Intl.DateTimeFormat().resolvedOptions().timeZone; return typeof z === 'string' && z.length > 0 ? z : 'UTC' } catch (e) { return 'UTC' }
}
// The city of an IANA zone: "Asia/Kolkata" -> "Kolkata". What names the clock of an automation that is not the person's own.
const kbZoneLabel = (tz) => (typeof tz === 'string' && tz.length > 0 ? tz.split('/').pop().replace(/_/g, ' ') : '')
// The name of a weekday (0 and 7 are Sunday) and the ordinal of a day of the month, in the language of the page.
const kbDayName = (dow, locale) => {
  try { return new Intl.DateTimeFormat(locale || 'en', { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, 0, 7 + (dow % 7))) } catch (e) { return String(dow) }
}
const kbDayOrdinal = (d, locale) => {
  const lang = String(locale || 'en').split(/[-_]/)[0]
  if (lang === 'en') return String(d) + (d % 100 >= 11 && d % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][d % 10] || 'th'))
  return lang === 'fr' && d === 1 ? '1er' : String(d)
}
// "Sat, Oct 17": the one way the page writes a day (the board's own, kbBoardDayLong); the year only when it is not this year.
const kbDayLabel = (y, mo, d, locale, withYear) => {
  try { return new Intl.DateTimeFormat(locale || 'en', Object.assign({ weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }, withYear === true ? { year: 'numeric' } : {})).format(Date.UTC(y, mo - 1, d, 12)) } catch (e) { return String(d) + '/' + String(mo) }
}
// "Every Monday, 08:30", "Every 2 hours", "Every month on the 1st, 08:00": only what the label can say exactly.
const kbCronHuman = (cron, tr, locale, zoneName) => {
  const raw = String(cron || '').trim()
  const c = raw.split(/\s+/)
  if (c.length !== 5) return raw
  const mi = c[0]; const hh = c[1]; const dom = c[2]; const mon = c[3]; const dow = c[4]
  const fallback = tr('tasks.cron') + ' · ' + raw
  const whole = (x, max) => /^\d{1,2}$/.test(x) && Number(x) <= max
  const two = (x) => String(Number(x)).padStart(2, '0')
  const step = (x) => { const s = /^\*\/(\d{1,2})$/.exec(x); return s === null ? 0 : Number(s[1]) }
  if (mon !== '*') return fallback
  if (dom === '*' && dow === '*') {
    // Intervals: whole steps of the hour (60 / n) or of the day (24 / n), so the rhythm never breaks at the wrap.
    const hourly = (n) => (Number(mi) === 0 ? tr(n === 1 ? 'tasks.every.hour' : 'tasks.every.hours') : tr(n === 1 ? 'tasks.every.hour.at' : 'tasks.every.hours.at').replace('{minute}', two(mi))).replace('{n}', String(n))
    if (hh === '*' && mi === '*') return tr('tasks.every.minute')
    if (hh === '*' && step(mi) > 0) return step(mi) === 1 ? tr('tasks.every.minute') : (step(mi) < 60 && 60 % step(mi) === 0 ? tr('tasks.every.minutes').replace('{n}', String(step(mi))) : fallback)
    if (hh === '*' && whole(mi, 59) === true) return hourly(1)
    if (step(hh) > 0 && whole(mi, 59) === true) return step(hh) === 1 || (step(hh) < 24 && 24 % step(hh) === 0) ? hourly(step(hh)) : fallback
  }
  // Hours that are not one time of day, at a fixed minute: a window ("0 8-20/4 * * *": the steps start at the first hour and stop
  // at the last one they reach, so the sentence names exactly those two times; a window that fires only once is left to the
  // expression) or a short list ("0 8,12,16,20 * * *": the times themselves). `daily` is the sentence for every day, `when` the
  // part the weekday templates put where they have a time ("Weekdays, <when>").
  let daily = null
  let when = null
  const win = kbCronWindow(raw)
  if (win !== null) {
    if (win.ok === true) {
      const last = win.from + Math.floor((win.to - win.from) / win.step) * win.step
      daily = tr('tasks.every.window').replace('{every}', () => tr(win.step === 1 ? 'tasks.every.hour' : 'tasks.every.hours').replace('{n}', String(win.step))).replace('{from}', () => two(win.from) + ':' + two(mi)).replace('{to}', () => two(last) + ':' + two(mi))
      when = daily.charAt(0).toLowerCase() + daily.slice(1)
    }
  } else if (/^\d{1,2}(,\d{1,2}){1,5}$/.test(hh) === true && whole(mi, 59) === true) {
    const hours = hh.split(',').map(Number)
    if (hours.every((x, i) => x <= 23 && (i === 0 || x > hours[i - 1])) === true) {
      when = hours.map((x) => two(x) + ':' + two(mi)).join(', ')
      daily = tr('tasks.every.times').replace('{times}', () => when)
    }
  }
  if (daily !== null && dom === '*') {
    let w = null
    if (dow === '*') w = daily
    else if (dow === '1-5') w = tr('tasks.weekdays8').replace(/\d{1,2}:\d{2}( [AP]M)?/, () => when)
    else if (/^[0-7]$/.test(dow) === true) w = tr('tasks.every.dow').replace('{day}', () => kbDayName(Number(dow), locale)).replace('{time}', () => when)
    if (w === null) return fallback
    return typeof zoneName === 'string' && zoneName.length > 0 ? w + ' (' + zoneName + ')' : w
  }
  if (whole(mi, 59) === false || whole(hh, 23) === false) return fallback
  const hm = two(hh) + ':' + two(mi)
  const at = (key) => tr(key).replace(/\d{1,2}:\d{2}( [AP]M)?/, hm)
  let words = null
  if (dom === '*' && dow === '*') words = at('tasks.everyday8')
  else if (dom === '*' && dow === '1-5') words = at('tasks.weekdays8')
  else if (dom === '*' && /^[0-7]$/.test(dow) === true) words = tr('tasks.every.dow').replace('{day}', kbDayName(Number(dow), locale)).replace('{time}', hm)
  else if (dow === '*' && /^\d{1,2}$/.test(dom) === true && Number(dom) >= 1 && Number(dom) <= 28) words = tr('tasks.every.month').replace('{day}', kbDayOrdinal(Number(dom), locale)).replace('{time}', hm)
  if (words === null) return fallback
  return typeof zoneName === 'string' && zoneName.length > 0 ? words + ' (' + zoneName + ')' : words
}
// The time of day of a schedule the form's time field can edit (a fixed minute and a fixed hour), else null.
const kbCronTime = (cron) => {
  const c = String(cron || '').trim().split(/\s+/)
  if (c.length !== 5 || /^\d{1,2}$/.test(c[0]) === false || /^\d{1,2}$/.test(c[1]) === false || Number(c[0]) > 59 || Number(c[1]) > 23) return null
  return { hh: Number(c[1]), mi: Number(c[0]) }
}
// The same schedule at another time of day (the days stay), or null when the schedule has no single time.
const kbCronAt = (cron, hh, mi) => {
  const c = String(cron || '').trim().split(/\s+/)
  if (kbCronTime(cron) === null || Number.isInteger(hh) === false || Number.isInteger(mi) === false || hh < 0 || hh > 23 || mi < 0 || mi > 59) return null
  return String(mi) + ' ' + String(hh) + ' ' + c.slice(2).join(' ')
}
// The minute and hour fields of a schedule that runs at a FIXED minute (one time of day, an hour window, a list of hours), as
// written, else null. A fixed minute keeps two runs at least an hour apart, so keeping these fields can never make the schedule
// the host refuses below five minutes.
const kbCronMinuteHour = (cron) => {
  const c = String(cron || '').trim().split(/\s+/)
  if (c.length !== 5 || /^\d{1,2}$/.test(c[0]) === false || Number(c[0]) > 59 || /^[0-9*,/-]+$/.test(c[1]) === false) return null
  return { mi: String(Number(c[0])), hh: /^\d{1,2}$/.test(c[1]) === true ? String(Number(c[1])) : c[1] }
}
// The same time of day on other days (`days` is the weekday field: '*', '1-5', '1'...): what a preset does. The hours stay as
// they are, a window ("8-20/4") or a list included; a schedule with no fixed minute (every 5 minutes) becomes the preset at 08:00.
const kbCronOnDays = (cron, days) => {
  const t = kbCronMinuteHour(cron)
  return t === null ? '0 8 * * ' + days : t.mi + ' ' + t.hh + ' * * ' + days
}
// An hour window at a fixed minute ("0 8-20/4 * * 1-5"), as the form's « Every N hours » row edits it: `{ mi, from, to, step, days, ok }`, else null. `ok` says the window
// fires at least twice (the steps start at `from` and stop at the last hour they reach), the rule the sentence uses too. `days` is the weekday field as written.
const kbCronWindow = (cron) => {
  const c = String(cron || '').trim().split(/\s+/)
  if (c.length !== 5 || c[2] !== '*' || c[3] !== '*' || /^\d{1,2}$/.test(c[0]) === false || Number(c[0]) > 59) return null
  const m = /^(\d{1,2})-(\d{1,2})(?:\/(\d{1,2}))?$/.exec(c[1])
  if (m === null) return null
  const from = Number(m[1]); const to = Number(m[2]); const step = m[3] === undefined ? 1 : Number(m[3])
  const last = step > 0 ? from + Math.floor((to - from) / step) * step : from
  return { mi: Number(c[0]), from, to, step, days: c[4], ok: step > 0 && to <= 23 && from < last }
}
// The window as a schedule (a step of 1 is written "8-20"): the minute and the weekdays are the ones given.
const kbCronWindowOf = (mi, from, to, step, days) => String(mi) + ' ' + String(from) + '-' + String(to) + (step > 1 ? '/' + String(step) : '') + ' * * ' + days
// A one-time date as written in the automation's own zone: "One time · Sat, Oct 17 · 10:00".
// A date written with `Z` or an offset is an instant, not a wall-clock time (the reminder tool writes it in UTC): it is read in `readZone`, the automation's
// own zone, or the person's, so the board's first time and its « Today · 14:52 » agree (UJ-175).
const kbOnceLabel = (at, tr, nowYear, locale, zoneName, readZone) => {
  let m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})/.exec(String(at || ''))
  if (m !== null && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(String(at).trim()) === true && typeof readZone === 'string' && readZone.length > 0) {
    const ms = Date.parse(String(at).trim())
    if (Number.isFinite(ms) === true) {
      try {
        const parts = {}
        for (const x of new Intl.DateTimeFormat('en-GB', { timeZone: readZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms))) parts[x.type] = x.value
        m = [null, parts.year, parts.month, parts.day, parts.hour, parts.minute]
      } catch (e) { /* unknown zone: the date as written */ }
    }
  }
  if (m === null) return tr('tasks.onetime')
  const year = Number.isFinite(nowYear) === true ? nowYear : new Date().getFullYear()
  return tr('tasks.onetime') + ' · ' + kbDayLabel(Number(m[1]), Number(m[2]), Number(m[3]), locale, Number(m[1]) !== year) + ' · ' + m[4].padStart(2, '0') + ':' + m[5] + (typeof zoneName === 'string' && zoneName.length > 0 ? ' (' + zoneName + ')' : '')
}
// When a run happens, in the zone of the automation (a New York schedule reads in New York time, not
// in whatever the browser is set to); an unreadable date is a dash, never "NaN/NaN".
const kbFmtWhen = (iso, tz) => {
  if (typeof iso !== 'string' || iso.length === 0) return '—'
  const d = new Date(iso)
  if (Number.isFinite(d.getTime()) === false) return '—'
  if (typeof tz === 'string' && tz.length > 0) {
    try {
      const parts = {}
      for (const x of new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d)) parts[x.type] = x.value
      return parts.day + '/' + parts.month + ' ' + parts.hour + ':' + parts.minute
    } catch (e) { /* unknown zone: the browser's time */ }
  }
  const p = (x) => (x < 10 ? '0' + x : String(x))
  return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}
// A list from the host, without anything that is not an automation (a null entry used to crash the page).
// A suggestion (switched off and flagged by the host, waiting for Add) is not an automation of the list yet: `kbTasksList(raw)` leaves it out, `kbTasksList(raw, true)` is only the suggestions.
const kbTasksList = (raw, suggested) => (Array.isArray(raw) === true ? raw.filter((x) => x !== null && typeof x === 'object' && Array.isArray(x) === false && (x.suggested === true) === (suggested === true)) : [])
const kbSuggestedList = (raw) => kbTasksList(raw, true)
// The suggestions the person has looked at (their ids), kept in this browser. The dot of the menu row lights only for the ones that came after that look; the tab of the page counts every
// suggestion that still waits (list items 04 and 07: a calm badge, and a count that lives in a tab). `store` is for the tests; the page uses the browser's.
const KB_SUG_SEEN_KEY = 'kybernos.tasks.sug-seen'
const kbSugSeenRead = (store) => {
  try {
    const j = JSON.parse((store !== undefined && store !== null ? store : window.localStorage).getItem(KB_SUG_SEEN_KEY))
    return Array.isArray(j) === true ? j.filter((x) => typeof x === 'string') : []
  } catch (e) { return [] }
}
const kbSugSeenWrite = (ids, store) => {
  try { (store !== undefined && store !== null ? store : window.localStorage).setItem(KB_SUG_SEEN_KEY, JSON.stringify(ids.slice(-200))) } catch (e) { /* a convenience only */ }
}
/** How many of the waiting suggestions the person has not looked at yet. */
const kbSugUnseen = (suggested, seen) => {
  const known = new Set(Array.isArray(seen) === true ? seen : [])
  return (Array.isArray(suggested) === true ? suggested : []).filter((t) => t !== null && typeof t === 'object' && known.has(t.id) !== true).length
}
/** The order of the Journal tab: what runs now first, then the newest run, then the ones that never ran (the list's own order among equals). `rows` are the page's rows (`lastCls`, `_t.lastRun`). */
const kbJournalOrder = (rows) => {
  const at = (r) => { const t = r !== null && typeof r === 'object' && r._t !== null && typeof r._t === 'object' ? r._t : {}; const ms = Date.parse(t.lastRun); return Number.isFinite(ms) === true ? ms : 0 }
  const live = (r) => (r !== null && typeof r === 'object' && r.lastCls === 'run' ? 1 : 0)
  return (Array.isArray(rows) === true ? rows : []).map((r, i) => ({ r: r, i: i })).sort((a, b) => (live(b.r) - live(a.r)) || (at(b.r) - at(a.r)) || (a.i - b.i)).map((x) => x.r)
}
/** What to keep as « looked at » once the Suggestions tab was on screen: the ids that wait now (one that went away, accepted or ignored, drops out of the list). */
const kbSugSeenAfterLook = (suggested) => (Array.isArray(suggested) === true ? suggested : []).filter((t) => t !== null && typeof t === 'object' && typeof t.id === 'string').map((t) => t.id)
// The session of the latest run of each automation: [{ id, sid }], to know which ones are working now.
const kbTasksLastSessions = (raw) => {
  const out = []
  for (const t of kbTasksList(raw)) {
    const hist = Array.isArray(t.history) === true ? t.history : []
    const last = hist.length > 0 ? hist[hist.length - 1] : null
    // Skipped or failed ticks (e.g. gate `approval required`) never ran a live turn, so they must not drive a sidebar spinner (V10-B1).
    if (last !== null && typeof last === 'object' && (last.status === 'skipped' || last.status === 'failed' || last.status === 'error')) continue
    if (typeof t.id === 'string' && last !== null && typeof last === 'object' && typeof last.sessionId === 'string' && last.sessionId !== '') out.push({ id: t.id, sid: last.sessionId })
  }
  return out
}
// The ids of the automations whose latest run is working now (`statuses` from uiSession.sessionStatus beats stale `byId.running`, V10-B1).
const kbTasksRunningIds = (pairs, byId, statuses) => {
  if (byId === null || typeof byId !== 'object') return []
  const statusOf = (sid) => {
    if (statuses === null || statuses === undefined || typeof statuses !== 'object') return undefined
    const bare = String(sid).replace(/^session-/, '')
    for (const k of [sid, bare, 'session-' + bare]) {
      const v = typeof statuses.get === 'function' ? statuses.get(k) : statuses[k]
      if (v !== undefined) return v
    }
    return undefined
  }
  return (Array.isArray(pairs) === true ? pairs : []).filter((e) => {
    const st = statusOf(e.sid)
    if (st !== undefined && st !== null && typeof st.running === 'boolean') return st.running === true
    return Object.prototype.hasOwnProperty.call(byId, e.sid) === true && byId[e.sid] !== null && typeof byId[e.sid] === 'object' && byId[e.sid].running === true
  }).map((e) => e.id)
}
// The apps the automations ask for: { slug: [names of the automations] }, from the suggestions and from the ones that are switched on.
const kbTasksNeeds = (raw) => {
  const out = {}
  for (const t of (Array.isArray(raw) === true ? raw : []).filter((x) => x !== null && typeof x === 'object' && Array.isArray(x) === false && (x.suggested === true || x.active === true))) {
    for (const slug of (Array.isArray(t.needs) === true ? t.needs : [])) {
      if (typeof slug !== 'string' || slug === '') continue
      if (out[slug] === undefined) out[slug] = []
      if (typeof t.name === 'string' && out[slug].indexOf(t.name) < 0) out[slug].push(t.name)
    }
  }
  return out
}
// Why each asked-for app is asked: { slug: 'run' | 'set' }. 'run' when an automation that is switched on needs it (it cannot run without the app),
// 'set' when only suggestions do (Kaby cannot set them up). The proposal card of Connectors words what a refusal costs from it.
const kbTasksNeedsKind = (raw) => {
  const out = {}
  for (const t of (Array.isArray(raw) === true ? raw : []).filter((x) => x !== null && typeof x === 'object' && Array.isArray(x) === false && (x.suggested === true || x.active === true))) {
    for (const slug of (Array.isArray(t.needs) === true ? t.needs : [])) {
      if (typeof slug !== 'string' || slug === '') continue
      if (t.active === true) out[slug] = 'run'
      else if (out[slug] === undefined) out[slug] = 'set'
    }
  }
  return out
}
// What a suggestion shows under its name: the proof the host kept (a count, a period, where it was seen) and its note.
const kbSuggestionMeta = (t) => {
  const pr = t !== null && typeof t === 'object' && t.origin !== null && typeof t.origin === 'object' && t.origin.proof !== null && typeof t.origin.proof === 'object' ? t.origin.proof : null
  if (pr === null) return { line: '', note: '' }
  const parts = []
  if (Number.isFinite(pr.n) === true) parts.push(String(pr.n) + '\u00d7')
  if (typeof pr.span === 'string' && pr.span !== '') parts.push(pr.span)
  if (typeof pr.where === 'string' && pr.where !== '') parts.push(pr.where)
  return { line: parts.join(' \u00b7 '), note: typeof pr.note === 'string' ? pr.note : '' }
}
// What a suggestion says in plain words, for the person who has to decide on it: its job (the first line of its prompt), why Kaby proposes it
// (the note of its proof, else the count and period), the steps (the other lines, numbers dropped) and what was seen. Nothing is invented:
// every part is the stored text, shortened. A prompt whose first line is already a numbered step has no intro: that step is the job.
const KB_SUG_STEPS_MAX = 12
const kbSuggestionSummary = (t) => {
  const meta = kbSuggestionMeta(t)
  const raw = t !== null && typeof t === 'object' && typeof t.prompt === 'string' ? t.prompt : ''
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '')
  const num = /^\d+[.)]\s+/
  const cut = (s, n) => (Array.from(s).length > n ? Array.from(s).slice(0, n - 1).join('') + '…' : s)
  const from = lines.length > 0 && num.test(lines[0]) === true ? 0 : 1
  const rest = lines.slice(from)
  return {
    what: lines.length > 0 ? cut(lines[0].replace(num, ''), 200) : '',
    why: meta.note !== '' ? meta.note : meta.line,
    seen: meta.note !== '' ? meta.line : '',
    steps: rest.slice(0, KB_SUG_STEPS_MAX).map((l) => cut(l.replace(num, ''), 300)),
    numbered: rest.some((l) => num.test(l) === true),
    extra: Math.max(0, rest.length - KB_SUG_STEPS_MAX),
  }
}
// What an exported file holds: the definition of the automation, never its webhook secret or its history.
const kbExportTask = (t) => {
  const out = {}
  for (const k of ['name', 'prompt', 'schedule', 'runsOn', 'active', 'approvals']) { if (t[k] !== undefined) out[k] = t[k] }
  return out
}
// A copy is created paused: an active copy would run the same work twice at the same time.
const kbCloneDefinition = (t, name) => ({
  name,
  prompt: typeof t.prompt === 'string' ? t.prompt : '',
  schedule: (t.schedule !== null && t.schedule !== undefined && typeof t.schedule === 'object') ? t.schedule : { mode: 'once' },
  runsOn: 'local',
  active: false,
  approvals: t.approvals === 'auto' ? 'auto' : 'ask',
  workspaceHint: typeof t.workspaceHint === 'string' && t.workspaceHint.length > 0 ? t.workspaceHint : null,
})
// The trigger line of the read-only code view: the automation's own zone and kind (it said Europe/Paris and cron: "" for everything).
const kbTaskTriggerCode = (sc) => {
  const s = sc !== null && typeof sc === 'object' ? sc : {}
  const tz = JSON.stringify(typeof s.tz === 'string' && s.tz.length > 0 ? s.tz : kbMachineTz())
  if (s.mode === 'webhook') return '  trigger: webhook(),'
  if (s.mode === 'once') return '  trigger: once({ at: ' + JSON.stringify(String(s.at || '')) + ', tz: ' + tz + ' }),'
  return '  trigger: schedule({ cron: ' + JSON.stringify(String(s.cron || '')) + ', tz: ' + tz + ' }),'
}
// The trigger of an automation as two facts: what it runs on (schedule, date or webhook alone) and
const kbTriggerParts = (t, tr, locale, viewerZone) => {
  const sc = t !== null && typeof t === 'object' && t.schedule !== null && typeof t.schedule === 'object' ? t.schedule : {}
  const away = typeof sc.tz === 'string' && sc.tz.length > 0 && typeof viewerZone === 'string' && viewerZone.length > 0 && sc.tz !== viewerZone
  const zoneName = away === true ? kbZoneLabel(sc.tz) : ''
  const label = sc.mode === 'webhook' ? tr('tasks.trigger.webhook') : (sc.mode === 'once' ? kbOnceLabel(sc.at, tr, undefined, locale, zoneName, typeof sc.tz === 'string' && sc.tz.length > 0 ? sc.tz : viewerZone) : kbCronHuman(sc.cron || '', tr, locale, zoneName))
  const hooked = t !== null && typeof t === 'object' && t.trigger !== null && t.trigger !== undefined && t.trigger.type === 'webhook' && sc.mode !== 'webhook'
  const tip = sc.mode === 'webhook' ? '' : (sc.mode === 'once' ? (away === true ? sc.tz : '') : String(sc.cron || '').trim() + (away === true ? ' · ' + sc.tz : ''))
  return { label, hooked, tip }
}
// The line under the name in the list: how the automation runs (an automation is not bound to an Agent Team of its own: it
// starts a session in the workspace), the same words the cards of the board use.
const kbTaskWho = (t, tr) => (t !== null && typeof t === 'object' && t.approvals === 'auto' ? tr('tasks.auto') : tr('tasks.ask'))
// V-19, « Edit → chat »: the text put in the composer of a NEW chat. It names the automation-creator skill the way « Create »
// does, says this is an edit and carries the definition as it stands, so the person only has to say what to change. Never
// the webhook secret, the hook id or the history. `{x}` is replaced by a function: a prompt holding « $& » stays as written.
const kbEditChatText = (t, tr, locale) => {
  const x = t !== null && typeof t === 'object' ? t : {}
  const sc = x.schedule !== null && typeof x.schedule === 'object' ? x.schedule : {}
  const parts = kbTriggerParts(x, tr, locale)
  const zone = typeof sc.tz === 'string' && sc.tz.length > 0 ? sc.tz : kbMachineTz()
  const detail = sc.mode === 'cron' ? ' (cron ' + String(sc.cron || '') + ', ' + zone + ')' : (sc.mode === 'once' ? ' (' + String(sc.at || '') + ', ' + zone + ')' : '')
  const vars = {
    id: String(x.id || ''), name: String(x.name || ''), runs: parts.label + (parts.hooked === true ? ' ' + tr('tasks.trigger.plushook') : '') + detail,
    approvals: x.approvals === 'auto' ? tr('tasks.auto') + ' (auto)' : tr('tasks.ask') + ' (ask)',
    active: x.active === false ? tr('tasks.no') : tr('tasks.yes'),
    prompt: typeof x.prompt === 'string' ? x.prompt : '',
  }
  return tr('tasks.edit.chat').replace(/\{(id|name|runs|approvals|active|prompt)\}/g, (all, k) => vars[k]) + '\n\n' + tr('tasks.edit.chat.ask')
}
// What the list shows. Only a list the host actually answered can be "empty": while it loads there is a
// skeleton, and when the host could not answer there is the reason with a retry (both used to show
// "create your first automation", as if the user had none).
// The computer's load as a row of ticks and a percentage (GET /kybernos/automation-load). The colour is the LEVEL (green, amber, red), the length is how
// close the machine is to red. No figure to show (the reading is switched off, or nothing could be measured): nothing is drawn.
const KB_GAUGE_TICKS = 24
const KbLoadGauge = (props) => {
  const v = props.load
  if (v === null || v === undefined || typeof v !== 'object' || typeof v.pressure !== 'number' || Number.isFinite(v.pressure) !== true) return null
  const level = v.level === 'busy' || v.level === 'high' ? v.level : 'ok'
  const pressure = Math.max(0, Math.min(100, Math.round(v.pressure)))
  const filled = pressure === 0 ? 0 : Math.max(1, Math.round((pressure / 100) * KB_GAUGE_TICKS))
  const ticks = []
  for (let i = 0; i < KB_GAUGE_TICKS; i += 1) ticks.push(h('i', { key: i, className: i < filled ? (i === filled - 1 ? 'on head' : 'on') : '' }))
  return h('span', { className: 'kbac-gauge kbac-gauge-' + level, role: 'meter', 'data-kb': 'load-gauge', 'data-level': level, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pressure, 'aria-label': kbt('kbauto.set.load') },
    h('span', { className: 'kbac-gauge-ticks', 'aria-hidden': 'true' }, ticks),
    h('b', { className: 'kbac-gauge-n' }, String(pressure) + '%'))
}
// ── The computer's load over time: the strip right of the tabs, its detail, and the weight of a run in the list
// Fed by GET /kybernos/automation-load (automation-load.mjs): the level and the room, the last five minutes, the memory split, the runs going and who
// waits. Nothing is invented here: a figure the host did not give is not drawn.
const KB_LD_POINTS = 30
const kbLdLevel = (v) => (v !== null && v !== undefined && typeof v === 'object' && (v.level === 'busy' || v.level === 'high') ? v.level : 'ok')
const kbLdTone = (pct) => 'var(--dsw-alias-state-' + (typeof pct === 'number' && pct >= 100 ? 'error' : typeof pct === 'number' && pct >= 50 ? 'warn' : 'success') + '-primary)'
// A reading as a line and the area under it; the newest point sits at the right edge, a gap (null) lifts the pen.
const kbLdPath = (vals, w, ht, lo, hi, max) => {
  const list = Array.isArray(vals) ? vals : []
  let d = ''
  let pen = false
  let x0 = null
  let x1 = 0
  list.forEach((v, i) => {
    if (typeof v !== 'number' || Number.isFinite(v) !== true) { pen = false; return }
    const x = ((max - list.length + i) / (max - 1)) * w
    const y = ht - ((Math.min(Math.max(v, lo), hi) - lo) / (hi - lo)) * (ht - 3) - 1.5
    d += (pen ? ' L' : (d === '' ? 'M' : ' M')) + x.toFixed(1) + ' ' + y.toFixed(1)
    pen = true
    if (x0 === null) x0 = x
    x1 = x
  })
  return { line: d, area: x0 === null ? '' : d + ' L' + x1.toFixed(1) + ' ' + ht + ' L' + x0.toFixed(1) + ' ' + ht + ' Z' }
}
// A count over time as stairs (runs going).
const kbLdSteps = (vals, w, ht, hi, max) => {
  const list = (Array.isArray(vals) ? vals : []).filter((v) => typeof v === 'number' && Number.isFinite(v) === true)
  let d = ''
  let py = 0
  list.forEach((v, i) => {
    const x = ((max - list.length + i) / (max - 1)) * w
    const y = ht - (Math.min(Math.max(v, 0), hi) / hi) * (ht - 3) - 1.5
    d += i === 0 ? 'M' + x.toFixed(1) + ' ' + y.toFixed(1) : ' L' + x.toFixed(1) + ' ' + py.toFixed(1) + ' L' + x.toFixed(1) + ' ' + y.toFixed(1)
    py = y
  })
  return { line: d, area: '' }
}
const kbLdRing = (pct) => { const c = 2 * Math.PI * 24; const p = Math.max(0, Math.min(100, typeof pct === 'number' ? pct : 0)); return (c * p / 100).toFixed(1) + ' ' + c.toFixed(1) }
const kbLdClock = (ms) => {
  const sec = Math.max(0, Math.floor((typeof ms === 'number' ? ms : 0) / 1000))
  const hh = Math.floor(sec / 3600)
  const two = (n) => (n < 10 ? '0' : '') + String(n)
  return (hh > 0 ? String(hh) + ':' + two(Math.floor((sec % 3600) / 60)) : two(Math.floor(sec / 60))) + ':' + two(sec % 60)
}
// The same rule as automation-load.mjs `pressureParts` (the page imports no host module; a test holds the two together): 0 at `zero`, 0.5 at `busy`, 1 at `high`.
const kbLdRamp = (v, zero, busy, high) => {
  const t1 = (v - zero) / (busy - zero)
  if (t1 <= 0) return 0
  if (t1 < 1) return 0.5 * t1
  const t2 = (v - busy) / (high - busy)
  return t2 >= 1 ? 1 : 0.5 + 0.5 * t2
}
const kbLdInt = (p) => (p >= 1 ? 100 : Math.min(99, Math.round(p * 100)))
// What a cloud computer said in its last beat (GET /kybernos-cloud/computers → `load`), as the kind of reading the strip draws; null when it has none to give
// (asleep, waking, off, or awake but silent). The curves are not in it: the platform keeps the last beat, not a history (see kbLdPush).
const kbLdCloudView = (c, nowMs) => {
  const l = c !== null && typeof c === 'object' && c.state === 'awake' && c.load !== null && typeof c.load === 'object' ? c.load : null
  if (l === null) return null
  const availPct = Math.max(0, Math.min(100, Math.round((l.memAvailMb / Math.max(1, l.memTotalMb)) * 100)))
  const cpu = kbLdInt(kbLdRamp(l.cpuPerCore, 0, 1.5, 2.5))
  const mem = kbLdInt(Math.max(kbLdRamp(availPct, 100, 20, 10), kbLdRamp(l.memAvailMb, 800, 400, 200)))
  const runs = (Array.isArray(l.runningTasks) ? l.runningTasks : []).map((t) => ({ taskId: t.taskRef, sessions: 1, elapsedMs: Math.max(0, nowMs - Date.parse(t.startedAt)), subagents: 0, lighter: l.level !== 'ok', activity: [] }))
  return {
    ok: true, cloud: true, level: l.level, pressure: l.pressure, inFlight: l.running, allowed: l.allowed, waiting: l.waiting,
    maxParallel: Math.max(1, l.allowed, l.running), subagents: { limit: l.level === 'high' ? 0 : l.level === 'busy' ? 1 : null, active: 0, refused: 0 },
    reasons: [], loadPerCpu: l.cpuPerCore, memAvailablePct: availPct, held: false, waitingIds: [],
    cpu: { pressure: cpu, loadPerCpu: l.cpuPerCore },
    mem: { pressure: mem, availPct, usedPct: 100 - availPct, kybernosPct: null, otherPct: null, availMb: l.memAvailMb, totalMb: l.memTotalMb },
    series: { total: [], cpu: [], mem: [], runs: [] }, runs,
  }
}
// The readings of a cloud computer kept while the page is open: thirty at most, one per poll.
const kbLdPush = (hist, v) => {
  const base = hist !== null && typeof hist === 'object' ? hist : {}
  const add = (list, x) => (Array.isArray(list) ? list : []).concat([x]).slice(-KB_LD_POINTS)
  return { total: add(base.total, v.pressure), cpu: add(base.cpu, v.cpu.pressure), mem: add(base.mem, v.mem.pressure), runs: add(base.runs, v.inFlight) }
}
const kbLdIcon = (kind, tone) => h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: tone, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
  kind === 'cpu' ? [h('rect', { key: 'a', x: 7, y: 7, width: 10, height: 10, rx: 1.5 }), h('path', { key: 'b', d: 'M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3' })]
    : kind === 'mem' ? [h('rect', { key: 'a', x: 3, y: 8, width: 18, height: 8, rx: 2 }), h('path', { key: 'b', d: 'M7 8v8M12 8v8M17 8v8' })]
      : kind === 'branch' ? [h('circle', { key: 'a', cx: 6, cy: 6, r: 2.2 }), h('circle', { key: 'b', cx: 6, cy: 18, r: 2.2 }), h('circle', { key: 'c', cx: 18, cy: 9, r: 2.2 }), h('path', { key: 'd', d: 'M6 8.2v7.6M18 11.2v1c0 2-2 3-6 3' })]
        : kind === 'leaf' ? [h('path', { key: 'a', d: 'M5 19c0-8 5-13 14-14 0 9-5 14-13 14z' }), h('path', { key: 'b', d: 'M5 19c3-5 6-8 10-10' })]
          : [h('rect', { key: 'a', x: 4, y: 5, width: 16, height: 4, rx: 1 }), h('rect', { key: 'b', x: 4, y: 10, width: 16, height: 4, rx: 1 }), h('rect', { key: 'c', x: 4, y: 15, width: 16, height: 4, rx: 1 })])
const kbLdSpark = (paths, ht, tone, key) => h('svg', { key, className: 'kbld-spark', width: '100%', height: ht, viewBox: '0 0 160 ' + ht, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
  paths.area !== '' ? h('path', { d: paths.area, fill: tone, fillOpacity: 0.18 }) : null,
  paths.line !== '' ? h('path', { d: paths.line, fill: 'none', stroke: tone, strokeWidth: 1.5, strokeLinejoin: 'round', strokeLinecap: 'round', vectorEffect: 'non-scaling-stroke' }) : null)
const kbLdRingSvg = (pct, label, tone, aria) => h('svg', { width: 58, height: 58, viewBox: '0 0 60 60', role: 'img', 'aria-label': aria },
  h('circle', { cx: 30, cy: 30, r: 24, fill: 'none', stroke: 'var(--dsw-alias-border-l2)', strokeWidth: 6 }),
  typeof pct === 'number' ? h('circle', { cx: 30, cy: 30, r: 24, fill: 'none', stroke: tone, strokeWidth: 6, strokeLinecap: 'round', strokeDasharray: kbLdRing(pct), transform: 'rotate(-90 30 30)' }) : null,
  h('text', { x: 30, y: 34, textAnchor: 'middle', fontSize: 12, fontWeight: 700, fill: 'var(--dsw-alias-label-primary)' }, label))
const kbLdSubs = (n) => kbt(n === 1 ? 'kbld.sub1' : 'kbld.subN').replace('{n}', String(n))
const kbLdKids = (v) => (Array.isArray(v.runs) ? v.runs.reduce((n, r) => n + (typeof r.subagents === 'number' ? r.subagents : 0), 0) : 0)
// The one line under the gauge: what the automations hold and what waits.
const kbLdMeta = (v) => {
  const max = typeof v.maxParallel === 'number' ? v.maxParallel : 3
  const n = typeof v.inFlight === 'number' ? v.inFlight : 0
  const w = typeof v.waiting === 'number' ? v.waiting : 0
  const kids = kbLdKids(v)
  const level = kbLdLevel(v)
  if (n === 0 && w === 0 && level === 'ok') return kbt(max === 1 ? 'kbld.m.idle1' : 'kbld.m.idle').replace('{max}', String(max))
  const parts = []
  parts.push(n === 0 ? kbt('kbld.m.runs0') : (typeof v.allowed === 'number' && v.allowed > 0
    ? (v.allowed === 1 ? kbt('kbld.m.runsOf1').replace('{n}', String(n)) : kbt('kbld.m.runs').replace('{n}', String(n)).replace('{a}', String(v.allowed)))
    : kbt(n === 1 ? 'kbld.m.runs1' : 'kbld.m.runsN').replace('{n}', String(n))))
  parts.push(w > 0 ? kbt('kbld.m.waiting').replace('{n}', String(w)) : kbt('kbld.m.nowait'))
  if (level === 'high') parts.push(kbt('kbld.m.nosub'))
  else if (level === 'busy') parts.push(kbt('kbld.m.subof').replace('{n}', String(kids)).replace('{max}', '1'))
  else if (kids > 0) parts.push(kbLdSubs(kids))
  return parts.join(' · ')
}
// The tab strip that pages share (Automations draws it; another bundle reads it from window.__KB_TABS__.Bar): a row of tabs, the first one the place that waits for the person.
// `tabs`: [{ id, label }] (anything else is skipped); `value` the open one; `onChange(id)`; `extra`: nodes drawn after the tabs (the Team segment). One look: `.kba-sub`.
const KbTabsBar = (props) => {
  const tabs = (Array.isArray(props.tabs) === true ? props.tabs : []).filter((t) => t !== null && t !== undefined && typeof t === 'object' && typeof t.id === 'string')
  return h('div', { className: 'kba-sub', role: 'tablist', 'data-kb': props.dataKb },
    tabs.map((t) => h('button', { key: t.id, type: 'button', role: 'tab', 'aria-selected': props.value === t.id ? 'true' : 'false', className: props.value === t.id ? 'on' : '', 'data-kb': 'section-' + t.id, onClick: () => props.onChange(t.id) }, t.label)).concat(Array.isArray(props.extra) === true ? props.extra : []))
}
try { window.__KB_TABS__ = { Bar: KbTabsBar } } catch (e) { /* no window */ }
const KbLoadStrip = (props) => {
  const local = props.load
  const computers = Array.isArray(props.computers) ? props.computers : []
  const openPair = React.useState(false)
  const open = openPair[0]
  const selPair = React.useState('here')
  const box = React.useRef(null)
  const keep = React.useRef({ at: null, byId: {} })
  React.useEffect(() => {
    if (open !== true) return undefined
    const away = (ev) => { try { if (box.current !== null && box.current.contains(ev.target) !== true) openPair[1](false) } catch (e) { /* gone */ } }
    const esc = (ev) => { if (ev.key === 'Escape') openPair[1](false) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  const nowMs = Date.now()
  // What each cloud computer said, kept while the page is open (once per answer of the host): the platform gives the last beat, not a history.
  if (keep.current.at !== props.computersAt) {
    keep.current.at = props.computersAt
    for (const c of computers) { const cv = kbLdCloudView(c, nowMs); if (cv !== null) keep.current.byId[c.id] = kbLdPush(keep.current.byId[c.id], cv) }
  }
  const hasLocal = local !== null && local !== undefined && typeof local === 'object' && typeof local.level === 'string'
  const sel = selPair[0] !== 'here' && computers.some((c) => c.id === selPair[0]) ? selPair[0] : 'here'
  const cloud = sel === 'here' ? null : computers.find((c) => c.id === sel)
  if (cloud === null && hasLocal !== true) return null
  const many = computers.length > 0
  const cv = cloud === null ? null : kbLdCloudView(cloud, nowMs)
  if (cv !== null) cv.series = Object.assign({ total: [], cpu: [], mem: [], runs: [] }, keep.current.byId[cloud.id])
  const v = cloud === null ? local : cv
  // A computer with no reading to give (asleep, waking, off, silent) has a word of its own and no gauge.
  const stateKey = cloud === null ? null : cloud.state === 'awake' ? 'noreading' : cloud.state
  const level = v === null ? 'asleep' : kbLdLevel(v)
  const word = v === null ? kbt('kbld.st.' + stateKey) : kbt('kbld.level.' + level)
  // The reading is switched off or forced: the figure would not be the machine's, so there is no gauge, only the level (and no strip at all when there is one machine).
  if (v !== null && typeof v.pressure !== 'number' && many !== true) return h('div', { className: 'kbld', 'data-kb': 'load-strip', 'data-kbld-level': level }, h('span', { className: 'kbld-off' }, kbt('kbld.title') + ' · ' + word))
  const pressure = v !== null && typeof v.pressure === 'number' ? v.pressure : null
  const name = cloud === null ? kbt('kbld.here') : cloud.name
  const meta = (many === true ? name + ' · ' : '') + (v === null ? word : kbLdMeta(v))
  const filled = pressure === null || pressure <= 0 ? 0 : Math.max(1, Math.round((pressure / 100) * 24))
  const ticks = []
  for (let i = 0; i < 24; i += 1) ticks.push(h('i', { key: i, className: i < filled ? (i === filled - 1 ? 'on head' : 'on') : '' }))
  const series = v !== null && v.series !== null && typeof v.series === 'object' ? v.series : {}
  const total = kbLdPath(series.total, 92, 26, 0, 100, KB_LD_POINTS)
  const tone = 'var(--kbld-c)'
  // Another computer that is busy while this one is looked at: said on the strip, so that nobody has to open the detail to find out.
  const elsewhere = []
  if (many === true) {
    if (cloud !== null && hasLocal === true && kbLdLevel(local) !== 'ok') elsewhere.push({ name: kbt('kbld.here'), level: kbLdLevel(local) })
    for (const c of computers) if (c.id !== sel && c.state === 'awake' && c.load !== null && typeof c.load === 'object' && c.load.level !== 'ok') elsewhere.push({ name: c.name, level: kbLdLevel(c.load) })
  }
  const worst = elsewhere.some((e) => e.level === 'high') ? 'high' : 'busy'
  const elseText = elsewhere.length === 1 ? kbt('kbld.else1').replace('{name}', elsewhere[0].name).replace('{level}', kbt('kbld.level.' + elsewhere[0].level).toLowerCase()) : kbt('kbld.elseN').replace('{n}', String(elsewhere.length))
  const cpu = v !== null && v.cpu !== null && typeof v.cpu === 'object' ? v.cpu : {}
  const mem = v !== null && v.mem !== null && typeof v.mem === 'object' ? v.mem : {}
  const max = v !== null && typeof v.maxParallel === 'number' ? v.maxParallel : 3
  const kids = v === null ? 0 : kbLdKids(v)
  const subs = v !== null && v.subagents !== null && typeof v.subagents === 'object' ? v.subagents : { limit: null, refused: 0 }
  const line = (label, value) => h('span', { className: 'kbld-kv' }, h('span', null, label), h('b', null, value))
  const pips = []
  // Drawn as SVG: the shell rounds the corners of its boxes its own way, and a `border-radius: 50%` comes out as a squircle.
  for (let i = 0; v !== null && i < max; i += 1) {
    const kind = i < v.inFlight ? 'busy' : i < v.allowed ? 'free' : 'locked'
    pips.push(h('svg', { key: i, className: 'kbld-pip ' + kind, width: 36, height: 36, viewBox: '0 0 36 36', 'aria-hidden': 'true' },
      kind === 'busy' ? h('circle', { cx: 18, cy: 18, r: 17, fill: 'var(--kbld-c)' })
        : kind === 'free' ? h('circle', { cx: 18, cy: 18, r: 15, fill: 'none', stroke: 'var(--dsw-alias-state-success-primary)', strokeWidth: 2 })
          : h('circle', { cx: 18, cy: 18, r: 15, fill: 'none', stroke: 'var(--dsw-alias-state-idle-primary)', strokeWidth: 2, strokeDasharray: '4 3' })))
  }
  const bar = typeof mem.availPct === 'number' && typeof mem.kybernosPct === 'number'
    ? [['kyb', mem.kybernosPct, 'var(--dsw-alias-state-business-primary)'], ['other', mem.otherPct, 'var(--dsw-alias-state-idle-primary)'], ['free', mem.availPct, 'var(--dsw-alias-state-success-primary)']] : []
  const isCloudView = v !== null && v.cloud === true
  const gb = cloud !== null && typeof cloud.memoryMb === 'number' ? String(cloud.memoryMb / 1024) + ' ' + kbt('kbld.unit.gb') : (isCloudView === true && typeof mem.totalMb === 'number' ? String(mem.totalMb) + ' ' + kbt('kbld.unit.mb') : '')
  const tabs = many === true ? h('div', { className: 'kbld-tabs', role: 'tablist', 'aria-label': kbt('kbld.tabs'), 'data-kb': 'load-tabs' },
    [{ id: 'here', name: kbt('kbld.here'), lvl: hasLocal === true ? kbLdLevel(local) : 'ok', sub: hasLocal === true ? kbt('kbld.level.' + kbLdLevel(local)) : '' }].concat(computers.map((c) => {
      const live = kbLdCloudView(c, nowMs)
      return { id: c.id, name: c.name, lvl: live === null ? 'asleep' : kbLdLevel(live), sub: live === null ? kbt('kbld.st.' + (c.state === 'awake' ? 'noreading' : c.state)) : kbt('kbld.level.' + kbLdLevel(live)) }
    })).map((t) => h('button', { key: t.id, type: 'button', role: 'tab', className: 'kbld-tab', 'aria-selected': t.id === sel ? 'true' : 'false', 'data-kb': 'load-tab', 'data-kb-id': t.id, 'data-kbld-level': t.lvl, onClick: () => selPair[1](t.id) },
      h('span', { className: 'kbld-tl' }, h('i', { className: 'kbld-dot' }), h('span', { className: 'kbld-name' }, t.name)), h('span', { className: 'kbld-sub' }, t.sub)))) : null
  const memLines = isCloudView === true
    ? [line(kbt('kbld.mem.avail'), mem.availMb + ' ' + kbt('kbld.unit.mb')), line(kbt('kbld.busyAt'), '400 ' + kbt('kbld.unit.mb')), line(kbt('kbld.redAt'), '200 ' + kbt('kbld.unit.mb'))]
    : [line(kbt('kbld.mem.avail'), typeof mem.availPct === 'number' ? mem.availPct + ' %' : '—'), line(kbt('kbld.busyAt'), '20 %'), line(kbt('kbld.redAt'), '10 %')]
  return h('div', { className: 'kbld', ref: box, 'data-kb': 'load-strip', 'data-kbld-level': level },
    h('button', { type: 'button', className: 'kbld-btn', 'data-kb': 'load-strip-btn', 'aria-expanded': open === true ? 'true' : 'false', 'aria-haspopup': 'dialog', onClick: () => openPair[1](!open),
      'aria-label': kbt('kbld.aria').replace('{title}', many === true ? name : kbt('kbld.title')).replace('{pct}', pressure === null ? '—' : String(pressure)).replace('{word}', word).replace('{meta}', meta + (elsewhere.length > 0 ? '. ' + elseText : '')) },
      h('span', { className: 'kbld-l1' },
        h('span', { className: 'kbld-ticks', 'aria-hidden': 'true' }, ticks),
        h('span', { className: 'kbld-pct' }, pressure === null ? '—' : String(pressure) + '%'),
        h('span', { className: 'kbld-word' }, word),
        h('span', { className: 'kbld-sp' }),
        h('svg', { className: 'kbld-mini', width: 92, height: 26, viewBox: '0 0 92 26', 'aria-hidden': 'true' },
          total.area !== '' ? h('path', { d: total.area, fill: tone, fillOpacity: 0.16 }) : null,
          total.line !== '' ? h('path', { d: total.line, fill: 'none', stroke: tone, strokeWidth: 1.6, strokeLinejoin: 'round', strokeLinecap: 'round' }) : null),
        h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', className: 'kbld-chev' }, h('path', { d: 'm6 9 6 6 6-6' }))),
      h('span', { className: 'kbld-l2row' },
        h('span', { className: 'kbld-l2', 'data-kb': 'load-meta' }, meta),
        h('span', { className: 'kbld-sp' }),
        elsewhere.length > 0 ? h('span', { className: 'kbld-chip lvl kbld-else', 'data-kb': 'load-else', 'data-kbld-level': worst }, h('i', { className: 'kbld-dot' }), elseText) : null)),
    open === true ? h('div', { className: 'kbld-pop', role: 'dialog', 'aria-label': kbt('kbld.title'), 'data-kb': 'load-pop' },
      h('div', { className: 'kbld-ph' },
        h('b', null, kbt('kbld.title')),
        v === null ? null : h('span', { className: 'kbld-chip lvl' }, word),
        h('span', { className: 'kbld-sp' }),
        h('span', { className: 'kbld-l2' }, isCloudView === true ? kbt('kbld.sinceOpen') : (v === null ? '' : kbt('kbld.last5')))),
      tabs,
      v === null ? h('div', { className: 'kbld-note', 'data-kb': 'load-note' }, kbt('kbld.note.' + stateKey).replace('{name}', name)) : h('div', { className: 'kbld-cards' },
        h('div', { className: 'kbld-card', 'data-kb': 'load-card-cpu' },
          h('div', { className: 'kbld-ct' }, kbLdIcon('cpu', 'var(--dsw-alias-state-business-primary)'), kbt('kbld.cpu')),
          h('div', { className: 'kbld-cm' },
            kbLdRingSvg(typeof cpu.pressure === 'number' ? cpu.pressure : null, typeof cpu.pressure === 'number' ? cpu.pressure + '%' : '—', kbLdTone(cpu.pressure), kbt('kbld.cpu')),
            h('div', { className: 'kbld-kvs' }, line(kbt('kbld.cpu.load'), typeof cpu.loadPerCpu === 'number' ? cpu.loadPerCpu.toFixed(2) : '—'), line(kbt('kbld.busyAt'), '1.5'), line(kbt('kbld.redAt'), '2.5'))),
          kbLdSpark(kbLdPath(series.cpu, 160, 44, 0, 100, KB_LD_POINTS), 44, kbLdTone(cpu.pressure))),
        h('div', { className: 'kbld-card', 'data-kb': 'load-card-mem' },
          h('div', { className: 'kbld-ct' }, kbLdIcon('mem', 'var(--dsw-alias-state-warn-primary)'), kbt('kbld.mem') + (gb === '' ? '' : ' · ' + gb)),
          h('div', { className: 'kbld-cm' },
            kbLdRingSvg(typeof mem.usedPct === 'number' ? mem.usedPct : null, typeof mem.usedPct === 'number' ? mem.usedPct + '%' : '—', kbLdTone(mem.pressure), kbt('kbld.mem')),
            h('div', { className: 'kbld-kvs' }, memLines)),
          bar.length > 0 ? h('div', { className: 'kbld-bar', role: 'img', 'aria-label': bar.map((b) => b[1] + ' %').join(' · ') }, bar.map((b) => h('span', { key: b[0], style: { width: b[1] + '%', background: b[2] } }))) : null,
          bar.length > 0 ? h('div', { className: 'kbld-legend' }, [['kyb', 'kbld.mem.kyb'], ['other', 'kbld.mem.other'], ['free', 'kbld.mem.free']].map((l, i) => h('span', { key: l[0] }, h('i', { style: { background: bar[i][2] } }), kbt(l[1])))) : null,
          kbLdSpark(kbLdPath(series.mem, 160, 30, 0, 100, KB_LD_POINTS), 30, kbLdTone(mem.pressure))),
        h('div', { className: 'kbld-card', 'data-kb': 'load-card-auto' },
          h('div', { className: 'kbld-ct' }, kbLdIcon('auto', 'var(--dsw-alias-state-success-primary)'), kbt('kbld.auto')),
          h('div', { className: 'kbld-pips' }, pips),
          h('div', { className: 'kbld-kvs' },
            line(kbt('kbld.auto.waiting'), String(v.waiting)),
            line(kbt('kbld.auto.sub'), subs.limit === null ? (kids > 0 ? kbt('kbld.sub.going').replace('{n}', String(kids)) : kbt('kbld.sub.none')) : subs.limit === 0 ? kbt('kbld.sub.zero') : kbt('kbld.sub.of').replace('{n}', String(kids)).replace('{max}', String(subs.limit))),
            line(kbt('kbld.auto.refused'), String(typeof subs.refused === 'number' ? subs.refused : 0))),
          kbLdSpark(kbLdSteps(series.runs, 160, 30, Math.max(1, max), KB_LD_POINTS), 30, 'var(--dsw-alias-state-success-primary)'))),
      v === null && cloud !== null ? null : h('div', { className: 'kbld-foot' },
        h('span', { className: 'kbld-sp' }, v === null ? '' : kbt('kbld.foot.' + level + (level === 'ok' && max === 1 ? '1' : '')).replace('{max}', String(max))),
        // Only this machine has a settings page: a computer in the cloud has no link here (its own page is opened from the account).
        cloud === null ? h('button', { type: 'button', className: 'kbld-link', 'data-kb': 'load-settings', onClick: () => { openPair[1](false); kbOpenSettingsPage(['kybernos-automations']) } }, kbt('kbld.settings')) : null)) : null)
}
// <kbwr-core>
// Where an automation runs: the pure rules of the tab (tested on their own).
/** True when the automation was changed here after it was last sent to its cloud computer (a second of slack: the link and the task share a moment). */
const kbwDirty = (t) => {
  const c = t !== null && t !== undefined && typeof t === 'object' && t.cloud !== null && typeof t.cloud === 'object' ? t.cloud : null
  if (c === null) return false
  const a = Date.parse(t.updatedAt)
  const b = Date.parse(c.at)
  return Number.isFinite(a) && Number.isFinite(b) && a - b > 1000
}
/** How many automations are linked to a computer. */
const kbwCount = (tasks, computerId) => (Array.isArray(tasks) ? tasks.filter((x) => x !== null && typeof x === 'object' && x.cloud !== null && typeof x.cloud === 'object' && x.cloud.computerId === computerId).length : 0)
/** True when a cloud computer said it can ask its person before acting (`ask_approvals`, from its last `ready`). */
const kbwCanAsk = (c) => c !== null && c !== undefined && typeof c === 'object' && Array.isArray(c.capabilities) && c.capabilities.indexOf('ask_approvals') >= 0
/** Why an automation cannot be published now (a key of the closed list off, none, old), or null. An automation that asks first needs a computer that can ask. */
const kbwBlock = (t, computers, connected) => {
  if (t === null || t === undefined || typeof t !== 'object') return 'none'
  // Said before anything else: a cloud computer has no door for a webhook yet (the platform serves no `POST /v1/hooks/{id}`), so the automation would be paused here and never start there.
  if (t.schedule !== null && t.schedule !== undefined && typeof t.schedule === 'object' && t.schedule.mode === 'webhook') return 'webhook'
  if (t.callLimits != null || t.budget != null || t.failureLimit != null) return 'local_limits'
  if (connected !== true) return 'off'
  if (!Array.isArray(computers) || computers.length === 0) return 'none'
  if (t.approvals !== 'auto' && computers.some(kbwCanAsk) !== true) return 'old'
  return null
}
/** Where a computer is in what it was sent: sending (the page is sending it), error, pending (not picked up yet), checking (applied, no schedule row yet), running. */
const kbwPhase = (st, sending) => {
  if (sending === true) return 'sending'
  if (st === null || st === undefined || typeof st !== 'object') return 'pending'
  if (st.state === 'error') return 'error'
  if (st.state === 'pending') return 'pending'
  return st.schedule !== null && st.schedule !== undefined && typeof st.schedule === 'object' ? 'running' : 'checking'
}
/** The computer picked by default: Home, else the first; for an automation that asks first, among the computers that can ask. */
const kbwDefaultPick = (computers, needAsk) => {
  const list = (Array.isArray(computers) ? computers : []).filter((c) => needAsk !== true || kbwCanAsk(c) === true)
  const home = list.find((c) => c.isHome === true)
  return home !== undefined ? home.id : (list.length > 0 ? list[0].id : null)
}
/** The six fields the platform keeps of an automation (the host reads them again). `wasOn` is whether the copy here was on before it was linked. */
const kbwDefinition = (t, wasOn) => {
  const d = { name: t.name, prompt: t.prompt, schedule: t.schedule, active: wasOn === true, approvals: t.approvals }
  if (Array.isArray(t.needs) && t.needs.length > 0) d.needs = t.needs
  // An AI Agent Team's automation (2026-12-09): the host puts the team on the computer and sends its digest; a run is boxed (15 minutes unless the automation says).
  if (typeof t.agentTeam === 'string' && t.agentTeam !== '') d.team = t.agentTeam
  if (Number.isInteger(t.maxMinutes) && t.maxMinutes > 0) d.maxMinutes = t.maxMinutes
  return d
}
/** The computers an automation is linked to, as one sorted, comma-separated string (a stable key for an effect); '' when none. */
const kbwLinkedIds = (tasks) => {
  const ids = new Set()
  for (const x of Array.isArray(tasks) ? tasks : []) if (x !== null && typeof x === 'object' && x.cloud !== null && typeof x.cloud === 'object' && typeof x.cloud.computerId === 'string' && x.cloud.computerId !== '') ids.add(x.cloud.computerId)
  return Array.from(ids).sort().join(',')
}
/** The runs a computer reported for one automation, newest first (by the time they ended, whatever order they came in). */
const kbwRunsFor = (runs, ref) => (Array.isArray(runs) ? runs.filter((r) => r !== null && typeof r === 'object' && r.ref === ref && Number.isFinite(Date.parse(r.endedAt))).sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt)) : [])
/** The newest run of an automation among the runs of its computer, or null. */
const kbwRunLast = (runs, ref) => { const mine = kbwRunsFor(runs, ref); return mine.length > 0 ? mine[0] : null }
/** True when a run ended badly: it failed, ran out of time or hit a limit. */
const kbwRunBad = (r) => r !== null && r !== undefined && typeof r === 'object' && (r.outcome === 'error' || r.outcome === 'timeout' || r.outcome === 'capped')
/** How long a run took, in words that cannot be read as a time of day: « 45 s », « 4 min », « 1 min 10 s », « 1 h 05 min » (the same letters in both languages). */
const kbwSpan = (seconds) => {
  const sec = Math.max(0, Math.round(typeof seconds === 'number' && Number.isFinite(seconds) ? seconds : 0))
  if (sec < 60) return String(sec) + ' s'
  const min = Math.floor(sec / 60)
  if (min < 60) return String(min) + ' min' + (min < 10 && sec % 60 > 0 ? ' ' + String(sec % 60) + ' s' : '')
  const rest = min % 60
  return String(Math.floor(min / 60)) + ' h' + (rest > 0 ? ' ' + (rest < 10 ? '0' : '') + String(rest) + ' min' : '')
}
/** The runs of a computer as the list's history: what the Sessions column counts and the success bars draw (a run that ended badly is an error). */
const kbwHistoryOf = (runs, ref) => kbwRunsFor(runs, ref).map((r) => ({ at: r.endedAt, status: kbwRunBad(r) === true ? 'error' : 'ok', via: r.via === null ? '' : r.via }))
/** What an automation's computer is waiting to be allowed (newest first), from the computer's list of questions: still pending, for this automation. */
const kbwPending = (approvals, ref) => (Array.isArray(approvals) ? approvals.filter((a) => a !== null && typeof a === 'object' && a.ref === ref && a.state === 'pending').sort((x, y) => Date.parse(y.createdAt) - Date.parse(x.createdAt)) : [])
/** What was answered or ran out lately for an automation (newest first, at most five). */
const kbwAnswered = (approvals, ref) => (Array.isArray(approvals) ? approvals.filter((a) => a !== null && typeof a === 'object' && a.ref === ref && a.state !== 'pending').sort((x, y) => Date.parse(y.decidedAt || y.expiresAt) - Date.parse(x.decidedAt || x.expiresAt)).slice(0, 5) : [])
/** The run an automation is running now on its computer, from the beat's `running_tasks` (`{ taskRef, startedAt }`), or null. */
const kbwRunningNow = (computer, ref) => {
  const l = computer !== null && computer !== undefined && typeof computer === 'object' && computer.load !== null && typeof computer.load === 'object' ? computer.load : null
  const x = l !== null && Array.isArray(l.runningTasks) ? l.runningTasks.find((r) => r !== null && typeof r === 'object' && r.taskRef === ref) : undefined
  return x !== undefined && Number.isFinite(Date.parse(x.startedAt)) ? x : null
}
// Only a definite rejection permits a rollback of the local pause.
const kbwUncertain = result => result?.ok !== true && (!result?.error || ['publication_uncertain', 'unreachable', 'unknown'].includes(result.error))
// </kbwr-core>
// When a run will happen, in the person's zone and language, as the board writes it.
const kbwWhen = (iso) => {
  const ms = Date.parse(iso)
  if (Number.isFinite(ms) !== true) return '—'
  const lang = String(kbLangResolve())
  return kbBoardWhen(ms, Date.now(), kbMachineTz(), lang === 'kybernos' ? 'fr' : (lang.split(/[-_]/)[0] || 'en'))
}
const kbwErrText = (code) => {
  const key = 'kbwr.err.' + String(code)
  const text = kbt(key)
  return text === key ? kbt('kbwr.err.other').replace('{code}', String(code)) : text
}
const kbwPost = (computerId, ops) => fetch('/kybernos-cloud/computers/publish', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ computerId, ops }) })
  .then(async r => {
    const result = await r.json()
    if (r.status >= 500 || r.status === 408 || typeof result?.ok !== 'boolean') return { ok: false, error: 'publication_uncertain' }
    if (!result.ok) return kbwUncertain(result) ? { ok: false, error: 'publication_uncertain' } : result
    const pending = new Set(ops.map(op => op.ref))
    if (!r.ok || !Array.isArray(result.ops) || result.ops.length !== ops.length || !result.ops.every(o => o?.state === 'pending' && pending.delete(o.ref))) return { ok: false, error: 'publication_uncertain' }
    return result
  }).catch(() => ({ ok: false, error: 'publication_uncertain' }))
const kbwCheckRemoval = async (computerId, ref, returnId) => {
  const query = new URLSearchParams({ computerId, verifyRemoval: ref, returnId })
  const response = await fetch('/kybernos-cloud/computers/tasks?' + query, { cache: 'no-store', credentials: 'same-origin' })
  const observed = response.ok ? await response.json() : null
  return observed?.ok === true ? observed.removal : 'unknown'
}
// Do not take a negative publication receipt as evidence that no schedule
// exists. A read-only check must match the exact link the host just issued.
const kbwRollback = async (id, link, unlink) => {
  if (!link?.computerId || !link.at) return false
  try {
    const intent = await host.call('kybers/tasks', { action: 'cloud-return', id, computerId: link.computerId, linkedAt: link.at, verifyOnly: true })
    if (!intent?.ok || !intent.returnId || intent.send !== false) return false
    if (await kbwCheckRemoval(link.computerId, id, intent.returnId) !== 'absent') return false
    return await unlink() === true
  } catch { return false }
}
// « Where it runs » of an automation: this computer or a cloud computer, the publishing, and how it went. It is drawn inside the Where card of the Overview sheet
// (`bare`: the card already says what it is), handed to the sheet by the page, because the sheet itself never calls the host.
const KbWhereTab = (props) => {
  const t = props.task
  const computers = Array.isArray(props.computers) ? props.computers : []
  // An automation that asks first can only go to a computer that said it can ask.
  const needAsk = t.approvals !== 'auto'
  const linked = t.cloud !== null && t.cloud !== undefined && typeof t.cloud === 'object' ? t.cloud : null
  const choicePair = React.useState(linked !== null ? 'cloud' : 'here')
  const pickPair = React.useState(null)
  const movingPair = React.useState(false)
  const busyPair = React.useState(null)
  const errPair = React.useState(null)
  const statePair = React.useState(null)
  const linkedId = linked === null ? '' : linked.computerId
  // The person's AI Agent Teams on this Mac, for the « Team » row (read once).
  const teamsPair = React.useState(null)
  React.useEffect(() => {
    let alive = true
    fetch('/kybernos-cloud/teams', { cache: 'no-store', credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (alive === true) teamsPair[1](j !== null && typeof j === 'object' && j.ok === true && Array.isArray(j.teams) ? j.teams : []) }).catch(() => { if (alive === true) teamsPair[1]([]) })
    return () => { alive = false }
  }, [])
  React.useEffect(() => {
    if (linkedId === '') { statePair[1](null); return undefined }
    let alive = true
    let timer = null
    const read = () => fetch('/kybernos-cloud/computers/tasks?computerId=' + encodeURIComponent(linkedId), { cache: 'no-store', credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (alive !== true) return
      const mine = j !== null && typeof j === 'object' && j.ok === true && Array.isArray(j.tasks) ? (j.tasks.find((x) => x.ref === t.id) || null) : null
      statePair[1]({ st: mine, code: j !== null && typeof j === 'object' && j.ok === false ? String(j.error) : null })
      timer = setTimeout(read, kbwPhase(mine, false) === 'running' ? 20000 : 3000)
    }).catch(() => { if (alive === true) timer = setTimeout(read, 10000) })
    read()
    return () => { alive = false; if (timer !== null) clearTimeout(timer) }
  }, [linkedId, t.id])
  const block = kbwBlock(t, computers, props.connected)
  const busy = busyPair[0]
  const moving = movingPair[0]
  const choice = linked !== null ? 'cloud' : choicePair[0]
  const pickId = pickPair[0] !== null && computers.some((c) => c.id === pickPair[0] && (needAsk !== true || kbwCanAsk(c) === true)) ? pickPair[0] : kbwDefaultPick(computers, needAsk)
  const target = computers.find((c) => c.id === pickId)
  const sending = busy === 'publish' || busy === 'move' || busy === 'update'
  const dirty = linked?.needsPublish === true || kbwDirty(t)
  const fail = (code) => errPair[1](code)
  const finish = () => { busyPair[1](null); if (typeof props.onChanged === 'function') props.onChanged() }
  const wasOn = linked !== null ? linked.wasActive === true : t.active !== false
  const publish = async (to) => {
    busyPair[1]('publish'); errPair[1](null)
    // Pause before dispatch. A lost acknowledgement must leave the local copy paused.
    let receipt = null
    const l = await props.link({ computerId: to.id, name: to.name }, value => { receipt = value })
    if (l !== true) { fail('refused'); return finish() }
    const r = await kbwPost(to.id, [{ op: 'put', ref: t.id, task: kbwDefinition(t, wasOn) }])
    if (kbwUncertain(r)) { fail('publication_uncertain'); return finish() }
    if (r.ok !== true) {
      const restored = await kbwRollback(t.id, receipt, () => props.link(null))
      fail(restored ? r.error : 'removal_pending')
    } else { movingPair[1](false); choicePair[1]('cloud') }
    finish()
  }
  const update = async () => {
    if (linked === null) return
    busyPair[1]('update'); errPair[1](null)
    const r = await kbwPost(linked.computerId, [{ op: 'put', ref: t.id, task: kbwDefinition(t, wasOn) }])
    if (r.ok !== true) fail(r.error)
    else await props.link({ computerId: linked.computerId, name: linked.name })
    finish()
  }
  // A move shares the durable removal protocol with a return. Never publish
  // to the destination while the source still owns a scheduled copy.
  const back = async (retry = false, destination = linked?.moveTo) => {
    if (!linked || busy !== null) return
    const to = destination && computers.find(c => c.id === destination.computerId)
    if (destination && (!to || (needAsk && !kbwCanAsk(to)))) return fail('move_unavailable')
    busyPair[1](to ? 'move' : 'back'); errPair[1](null)
    try {
      const intent = await host.call('kybers/tasks', { action: 'cloud-return', id: t.id, computerId: linked.computerId, linkedAt: linked.at, ...(to ? { moveTo: destination, expectedUpdatedAt: t.updatedAt } : {}), ...(retry === true ? { retryId: linked.returnId } : {}), ...(destination === null && linked.moveTo ? { returnInstead: linked.returnId } : {}) })
      if (!intent?.ok || !intent.returnId) return fail('refused')
      if (intent.send) {
        const d = await kbwPost(linked.computerId, [{ op: 'delete', ref: t.id }])
        if (!d.ok) return fail(d.error)
      }
      const observed = await kbwCheckRemoval(linked.computerId, t.id, intent.returnId)
      if (observed !== 'absent') return fail(observed === 'error' || observed === 'listed' ? 'removal_retry' : 'removal_pending')
      if (to) {
        const claimed = await props.link({ computerId: to.id, name: to.name, transferId: intent.returnId, expectedUpdatedAt: t.updatedAt })
        if (!claimed) return fail('refused')
        movingPair[1](false)
        const sent = await kbwPost(to.id, [{ op: 'put', ref: t.id, task: kbwDefinition(t, wasOn) }])
        if (!sent.ok) return fail(sent.error)
        if (!await props.link({ computerId: to.id, name: to.name })) return fail('publication_uncertain')
        return
      }
      if (await props.link(null) !== true) return fail('refused')
      choicePair[1]('here')
    } catch { fail('removal_pending') } finally { finish() }
  }
  const dot = (cls) => h('i', { className: 'kbwr-dot ' + cls })
  const fact = (icon, a, b) => h('div', { className: 'kbwr-fact' }, Icon(icon, 16), h('div', null, h('b', null, kbt(a)), h('div', { className: 'kbwr-d' }, kbt(b))))
  const facts = h('div', { className: 'kbwr-facts' }, fact('moon', 'kbwr.f1', 'kbwr.f1.d'), fact('folder', 'kbwr.f2', 'kbwr.f2.d'), fact('lock', needAsk ? 'kbwr.f3.ask' : 'kbwr.f3', needAsk ? 'kbwr.f3.ask.d' : 'kbwr.f3.d'))
  const seg = h('div', { className: 'kbwr-seg', role: 'group', 'aria-label': kbt('kbwr.where') },
    h('button', { type: 'button', 'data-kb': 'where-here', 'aria-pressed': choice === 'here' ? 'true' : 'false', disabled: linked !== null, onClick: () => choicePair[1]('here') }, Icon('monitor', 14), kbt('kbld.here')),
    h('button', { type: 'button', 'data-kb': 'where-cloud', 'aria-pressed': choice === 'cloud' ? 'true' : 'false', onClick: () => choicePair[1]('cloud') }, Icon('cloud', 14), kbt('kbwr.cloud')))
  const teams = Array.isArray(teamsPair[0]) ? teamsPair[0] : []
  const teamRow = choice === 'cloud' && (teams.length > 0 || (typeof t.agentTeam === 'string' && t.agentTeam !== '')) && typeof props.setTeam === 'function'
    ? h('div', { className: 'kbwr-card kbwr-team', 'data-kb': 'where-team' },
      h('label', { className: 'kbwr-pick', htmlFor: 'kbwr-team-' + t.id }, kbt('kbwr.team')),
      h('select', { id: 'kbwr-team-' + t.id, className: 'field sm', 'data-kb': 'where-team-select', value: typeof t.agentTeam === 'string' ? t.agentTeam : '', disabled: busy !== null,
        onChange: async (e) => { busyPair[1]('team'); errPair[1](null); const ok = await props.setTeam(e.target.value === '' ? null : e.target.value); if (ok !== true) fail('refused'); finish() } },
        h('option', { value: '' }, kbt('kbwr.team.none')),
        teams.map((x) => h('option', { key: x.id, value: x.id }, x.name)),
        typeof t.agentTeam === 'string' && t.agentTeam !== '' && !teams.some((x) => x.id === t.agentTeam) ? h('option', { value: t.agentTeam }, t.agentTeam) : null),
      h('div', { className: 'kbwr-d' }, kbt('kbwr.team.d')))
    : null
  const err = errPair[0] === null ? null : h('div', { className: 'kbwr-card kbwr-err', role: 'alert', 'data-kb': 'where-error' }, dot('err'), h('div', null, h('b', null, kbt(['publication_uncertain', 'removal_pending'].includes(errPair[0]) ? 'kbwr.uncertain.title' : 'kbwr.err.title')), h('div', { className: 'kbwr-d' }, errPair[0] === 'oldcopy' ? kbt('kbwr.err.oldcopy') : kbwErrText(errPair[0]))))
  let body = null
  if (linked?.returnId) {
    body = h('div', { className: 'kbwr-stack', 'data-kb': 'return-pending' },
      h('div', { className: 'kbwr-card kbwr-warn', role: 'status' }, dot('warn'), h('span', null, linked.moveTo ? kbt('kbwr.moveWaiting').replace('{name}', () => linked.moveTo.name) : kbt('kbwr.returnWaiting'))),
      h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'where-check-return', disabled: busy !== null, onClick: () => back() }, kbt(linked.moveTo ? 'kbwr.checkMove' : 'kbwr.checkReturn')),
      linked.moveTo ? h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'where-return-instead', disabled: busy !== null, onClick: () => back(false, null) }, kbt('kbwr.returnInstead')) : null,
      errPair[0] === 'removal_retry' ? h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'where-retry-return', disabled: busy !== null, onClick: () => back(true) }, kbt('kbwr.retryReturn')) : null)
  } else if (choice === 'here') body = h('p', { className: 'kbwr-note', 'data-kb': 'where-local' }, kbt('kbwr.local.note'))
  else if (linked !== null && moving !== true) {
    const st = statePair[0] === null ? null : statePair[0].st
    const phase = kbwPhase(st, sending)
    const live = computers.find((c) => c.id === linked.computerId)
    const name = live !== undefined ? live.name : linked.name
    const step = (label, state) => h('div', { key: label, className: 'kbwr-step ' + state }, dot(state === 'done' ? 'ok' : state === 'now' ? 'spin' : 'idle'), h('span', null, label))
    const steps = h('div', { className: 'kbwr-card kbwr-steps', 'data-kb': 'where-steps' },
      step(kbt('kbwr.step.send'), phase === 'sending' ? 'now' : 'done'),
      step(kbt('kbwr.step.wait').replace('{name}', name), phase === 'sending' ? 'todo' : phase === 'pending' ? 'now' : 'done'),
      step(kbt('kbwr.step.check'), phase === 'running' ? 'done' : phase === 'checking' ? 'now' : 'todo'),
      phase === 'pending' ? h('div', { className: 'kbwr-d' }, kbt('kbwr.hint.wait')) : null)
    const sch = st !== null && st !== undefined && st.schedule !== null && typeof st.schedule === 'object' ? st.schedule : null
    const done = h('div', { className: 'kbwr-card kbwr-ok', 'data-kb': 'where-running' }, dot('ok'),
      h('div', null, h('b', null, kbt('kbwr.done').replace('{name}', name)),
        h('div', { className: 'kbwr-d' }, (sch !== null && typeof sch.nextRunAt === 'string' ? kbt('kbwr.next').replace('{when}', kbwWhen(sch.nextRunAt)) : kbt('kbwr.nonext')) + ' ' + kbt('kbwr.paused'))))
    const bad = phase === 'error' ? h('div', { className: 'kbwr-card kbwr-err', role: 'alert', 'data-kb': 'where-refused' }, dot('err'), h('div', null, h('b', null, kbt('kbwr.err.title')), h('div', { className: 'kbwr-d' }, kbwErrText(st.code === null || st.code === undefined ? 'refused' : st.code)))) : null
    body = h('div', { className: 'kbwr-stack' },
      phase === 'running' ? done : phase === 'error' ? bad : steps,
      dirty === true && busy === null ? h('div', { className: 'kbwr-card kbwr-warn', 'data-kb': 'where-dirty' }, dot('warn'), h('span', null, kbt(linked.needsPublish ? 'kbwr.moveIncomplete' : 'kbwr.dirty'))) : null,
      h('div', { className: 'kbwr-actions' },
        dirty === true || busy === 'update' ? h('button', { type: 'button', className: 'kba-btn kbwr-pri', 'data-kb': 'where-update', disabled: busy !== null, onClick: update }, kbt('kbwr.update')) : null,
        phase === 'error' ? h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'where-retry', disabled: busy !== null, onClick: update }, kbt('kbwr.retry')) : null,
        h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'where-change', disabled: busy !== null || computers.length < 2, title: computers.length < 2 ? kbt('kbwr.more') : undefined, onClick: () => { movingPair[1](true); pickPair[1](null) } }, kbt('kbwr.change')),
        h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'where-back', disabled: busy !== null, onClick: () => back() }, kbt('kbwr.back'))))
  } else if (block !== null) {
    body = h('div', { className: 'kbwr-card kbwr-warn', 'data-kb': 'where-blocked', 'data-reason': block }, dot('warn'), h('span', null, kbt('kbwr.block.' + block)))
  } else {
    const same = moving === true && linked !== null && target !== undefined && target.id === linked.computerId
    const options = computers.map((c) => {
      const n = kbwCount(props.tasks, c.id)
      const here = moving === true && linked !== null && c.id === linked.computerId
      const on = c.id === pickId
      const stale = needAsk === true && kbwCanAsk(c) !== true
      return h('button', { key: c.id, type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', disabled: stale, className: 'kbwr-opt' + (on ? ' on' : ''), 'data-kb': 'where-opt', 'data-kb-id': c.id, onClick: () => pickPair[1](c.id) },
        h('i', { className: 'kbwr-radio' + (on ? ' on' : '') }),
        h('span', { className: 'kbwr-optt' },
          h('span', { className: 'kbwr-optn' }, c.name, c.isHome === true ? h('span', { className: 'kbld-chip' }, kbt('kbwr.defaultComputer')) : null),
          h('span', { className: 'kbwr-d' }, stale ? kbt('kbwr.opt.old') : here ? kbt('kbwr.opt.here') : n === 0 ? kbt('kbwr.opt.0') : n === 1 ? kbt('kbwr.opt.1') : kbt('kbwr.opt.N').replace('{n}', String(n)))),
        h('span', { className: 'kbld-chip', 'data-kbld-level': c.state === 'awake' ? 'ok' : 'asleep' }, h('i', { className: 'kbld-dot' }), c.state === 'awake' ? kbt('kbwr.awake') : kbt('kbld.st.' + c.state)))
    })
    body = h('div', { className: 'kbwr-stack' },
      h('div', { className: 'kbwr-pick' }, kbt('kbwr.pick')),
      h('div', { className: 'kbwr-opts', role: 'radiogroup', 'aria-label': kbt('kbwr.cloud') }, options),
      computers.length < 2 ? h('p', { className: 'kbwr-d' }, kbt('kbwr.more')) : null,
      facts,
      h('div', { className: 'kbwr-card kbwr-warn', 'data-kb': 'where-local-rules' }, dot('warn'), h('span', null, kbt('kbwr.localRules'))),
      h('div', { className: 'kbwr-actions' },
        h('button', { type: 'button', className: 'kba-btn kbwr-pri', 'data-kb': 'where-publish', disabled: busy !== null || target === undefined || same, onClick: () => (moving === true ? back(false, { computerId: target.id, name: target.name }) : publish(target)) },
          busy === 'publish' || busy === 'move' ? kbt('kbwr.step.send') : (moving === true ? kbt('kbwr.move') : kbt('kbwr.publish')).replace('{name}', target === undefined ? '' : target.name)),
        moving === true ? h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'where-cancel', onClick: () => movingPair[1](false) }, kbt('kbwr.cancel')) : null,
        h('span', { className: 'kbwr-d' }, moving === true && linked !== null ? kbt('kbwr.move.note').replace('{name}', linked.name) : kbt('kbwr.publish.note'))))
  }
  return h('div', { className: 'kbwr', 'data-kb': 'where-tab' }, props.bare === true ? null : h('div', { className: 'kbwr-h' }, kbt('kbwr.where')), seg, teamRow, body, err)
}
const kbwDot = (cls) => h('i', { className: 'kbwr-dot ' + cls })
const kbwDecide = (computerId, id, decision) => fetch('/kybernos-cloud/computers/approvals/decide', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ computerId, id, decision }) })
  .then((r) => r.json()).then((j) => (j !== null && typeof j === 'object' ? j : { ok: false, error: 'unreachable' })).catch(() => ({ ok: false, error: 'unreachable' }))
// The runs of an automation that runs in the cloud: what its computer reported of them (GET /kybernos-cloud/computers/runs), and the run it is doing now.
// The details of a run stay on the computer: the platform only keeps its time and how it ended, and so does this.
const KbCloudRuns = (props) => {
  const t = props.task
  const computerId = t.cloud.computerId
  const pair = React.useState({ runs: null, error: null })
  React.useEffect(() => {
    let alive = true
    let timer = null
    const read = () => fetch('/kybernos-cloud/computers/runs?computerId=' + encodeURIComponent(computerId) + '&ref=' + encodeURIComponent(t.id), { cache: 'no-store', credentials: 'same-origin' }).then((r) => r.json()).then((j) => {
      if (alive !== true) return
      const good = j !== null && typeof j === 'object' && j.ok === true && Array.isArray(j.runs)
      pair[1]((prev) => ({ runs: good ? j.runs : prev.runs, error: good ? null : (j !== null && typeof j === 'object' && typeof j.error === 'string' ? j.error : 'unreachable') }))
      timer = setTimeout(read, good ? 15000 : 60000)
    }).catch(() => { if (alive === true) { pair[1]((prev) => ({ runs: prev.runs, error: 'unreachable' })); timer = setTimeout(read, 60000) } })
    read()
    return () => { alive = false; if (timer !== null) clearTimeout(timer) }
  }, [computerId, t.id])
  // What the automation's computer is waiting to be allowed (GET /kybernos-cloud/computers/approvals): asked again every 10 s while this tab is open, and straight after an answer.
  // A platform with no such route says nothing is waiting: an error here is not shown, the list just stays as it was.
  const askPair = React.useState({ list: null, busy: null, sent: {}, fail: {} })
  const tickPair = React.useState(0)
  React.useEffect(() => {
    let alive = true
    let timer = null
    const read = () => fetch('/kybernos-cloud/computers/approvals?computerId=' + encodeURIComponent(computerId), { cache: 'no-store', credentials: 'same-origin' }).then((r) => r.json()).then((j) => {
      if (alive !== true) return
      const good = j !== null && typeof j === 'object' && j.ok === true && Array.isArray(j.approvals)
      if (good) askPair[1]((prev) => Object.assign({}, prev, { list: j.approvals }))
      timer = setTimeout(read, good ? 10000 : 60000)
    }).catch(() => { if (alive === true) timer = setTimeout(read, 60000) })
    read()
    return () => { alive = false; if (timer !== null) clearTimeout(timer) }
  }, [computerId, tickPair[0]])
  const computers = Array.isArray(props.computers) ? props.computers : []
  const live = computers.find((c) => c.id === computerId)
  const name = live !== undefined ? live.name : String(t.cloud.name)
  const now = kbwRunningNow(live, t.id)
  const pending = kbwPending(askPair[0].list, t.id)
  const answered = kbwAnswered(askPair[0].list, t.id)
  const decide = async (a, decision) => {
    askPair[1]((prev) => Object.assign({}, prev, { busy: a.id }))
    const r = await kbwDecide(computerId, a.id, decision)
    askPair[1]((prev) => Object.assign({}, prev, { busy: null, sent: r.ok === true ? Object.assign({}, prev.sent, { [a.id]: decision }) : prev.sent, fail: Object.assign({}, prev.fail, { [a.id]: r.ok === true ? null : String(r.error) }) }))
    tickPair[1]((n) => n + 1)
  }
  const askCard = (a) => h('div', { key: a.id, className: 'kbwr-card kbwr-warn kbwr-ask', 'data-kb': 'cloud-approval', 'data-kind': a.kind },
    kbwDot('warn'),
    h('div', { className: 'kbwr-askbody' },
      h('div', { className: 'kbwr-askhead' }, h('b', null, kbt('kbwr.ap.title')), a.notified === true ? h('span', { className: 'kbld-chip' }, kbt('kbwr.ap.phone')) : null),
      h('div', { className: 'kbwr-d' }, kbt('kbwr.ap.what').replace('{name}', name)),
      h('div', { className: 'kbwr-askline' }, h('span', { className: 'kbld-chip' }, kbt('kbwr.ap.kind.' + a.kind)), h('code', { className: 'kbwr-code' }, a.summary)),
      h('div', { className: 'kbwr-d' }, kbt('kbwr.ap.expires').replace('{when}', kbwWhen(a.expiresAt))),
      askPair[0].fail[a.id] ? h('div', { className: 'kbwr-d kbwr-bad', role: 'alert', 'data-kb': 'ap-error' }, kbt('kbwr.ap.err') + ' ' + kbwErrText(askPair[0].fail[a.id])) : null,
      h('div', { className: 'kbwr-actions' },
        h('button', { type: 'button', className: 'kba-btn kbwr-pri', 'data-kb': 'ap-once', disabled: askPair[0].busy !== null, onClick: () => decide(a, 'allowed') }, kbt('kbwr.ap.once')),
        h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'ap-run', disabled: askPair[0].busy !== null, onClick: () => decide(a, 'allowed_turn') }, kbt('kbwr.ap.run')),
        h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'ap-no', disabled: askPair[0].busy !== null, onClick: () => decide(a, 'denied') }, kbt('kbwr.ap.no')))))
  const answeredRow = (a) => h('div', { key: a.id, className: 'kbwr-run', 'data-kb': 'cloud-answered', 'data-state': a.state },
    kbwDot(a.state === 'denied' || a.state === 'expired' ? 'err' : 'ok'),
    h('span', { className: 'kbwr-rwhen' }, kbwWhen(a.decidedAt || a.expiresAt)),
    h('b', { className: 'kbwr-rout' }, kbt('kbwr.ap.st.' + a.state)),
    h('span', { className: 'kbwr-d kbwr-rdet kba-ell', title: a.summary }, a.summary + (askPair[0].sent[a.id] !== undefined ? ' \u00b7 ' + kbt('kbwr.ap.sent').replace('{name}', name) : '')))
  const runs = kbwRunsFor(pair[0].runs, t.id)
  const word = live === undefined ? null : live.state === 'awake' ? kbt('kbwr.awake') : kbt('kbld.st.' + live.state)
  const row = (r) => {
    const bad = kbwRunBad(r)
    const secs = Math.round((Date.parse(r.endedAt) - Date.parse(r.startedAt)) / 1000)
    const bits = [r.via === null ? null : kbt('kbwr.runs.via.' + r.via), secs >= 1 ? kbwSpan(secs) : null].filter((x) => x !== null)
    return h('div', { key: r.key, className: 'kbwr-run', 'data-kb': 'cloud-run', 'data-outcome': r.outcome },
      kbwDot(bad ? 'err' : r.outcome === 'completed' ? 'ok' : 'warn'),
      h('span', { className: 'kbwr-rwhen' }, kbwWhen(r.endedAt)),
      h('b', { className: 'kbwr-rout' + (bad ? ' err' : '') }, kbt('kbwr.runs.out.' + r.outcome)),
      h('span', { className: 'kbwr-d kbwr-rdet' }, bits.join(' · ')))
  }
  return h('div', { className: 'kbwr', 'data-kb': 'cloud-runs' },
    h('div', { className: 'kbwr-runbar' },
      h('span', { className: 'kbld-chip', 'data-kbld-level': live !== undefined && live.state === 'awake' ? 'ok' : 'asleep' }, h('i', { className: 'kbld-dot' }), word === null ? name : name + ' \u00b7 ' + word)),
    now === null ? null : h('div', { className: 'kbwr-card kbwr-ok', 'data-kb': 'cloud-running-now' }, kbwDot('spin'), h('b', null, kbt('kbwr.runs.running').replace('{time}', kbwSpan((Date.now() - Date.parse(now.startedAt)) / 1000)))),
    pending.map(askCard),
    answered.length === 0 ? null : h('div', null, h('div', { className: 'kbwr-h' }, kbt('kbwr.ap.answered')), h('div', { className: 'kbwr-runs' }, answered.map(answeredRow))),
    pair[0].error !== null ? h('div', { className: 'kbwr-card kbwr-warn', role: 'status', 'data-kb': 'cloud-runs-error' }, kbwDot('warn'), h('div', null, h('b', null, kbt('kbwr.runs.err')), h('div', { className: 'kbwr-d' }, kbwErrText(pair[0].error)))) : null,
    h('div', null,
      h('div', { className: 'kbwr-h' }, kbt('kbwr.runs.title').replace('{name}', name)),
      h('div', { className: 'kbwr-d' }, kbt('kbwr.runs.note').replace('{name}', name))),
    pair[0].runs === null ? null : runs.length === 0
      ? h('p', { className: 'kbwr-note', 'data-kb': 'cloud-runs-empty' }, kbt('kbwr.runs.empty').replace('{name}', name))
      : h('div', { className: 'kbwr-runs' }, runs.map(row)))
}
// The tab Sessions of an automation that runs in the cloud: the runs its computer reported, and, when it also ran here before it was sent, the sessions from then.
const KbCloudSessions = (props) => {
  const viewPair = React.useState('cloud')
  const n = props.localCount
  const view = n > 0 ? viewPair[0] : 'cloud'
  const btn = (id, icon, label) => h('button', { type: 'button', 'data-kb': 'sessions-' + id, 'aria-pressed': view === id ? 'true' : 'false', onClick: () => viewPair[1](id) }, Icon(icon, 14), label)
  return h('div', { className: 'kbwr-sw', 'data-kb': 'cloud-sessions' },
    n > 0 ? h('div', { className: 'kbwr-seg', role: 'group', 'aria-label': kbt('kbwr.where') }, btn('cloud', 'cloud', props.task.cloud.name), btn('local', 'monitor', kbt('kbld.here') + ' \u00b7 ' + String(n))) : null,
    view === 'cloud' ? h(KbCloudRuns, { key: props.task.id, task: props.task, computers: props.computers }) : props.local)
}
// What a row of the List says about a run: its weight (time, activity, slot, sub-agents, lighter) or that it waits for the machine.
const kbLdRowWeight = (load, task, running, nowMs) => {
  if (load === null || load === undefined || typeof load !== 'object') return null
  const level = kbLdLevel(load)
  if (running === true) {
    const run = Array.isArray(load.runs) ? load.runs.find((r) => r.taskId === task.id) : undefined
    return run === undefined ? null : { kind: 'run', run, level }
  }
  const rank = load.held === true && Array.isArray(load.waitingIds) ? load.waitingIds.indexOf(task.id) : -1
  if (rank < 0) return null
  const due = typeof task.nextRun === 'string' ? Date.parse(task.nextRun) : NaN
  const mins = Number.isFinite(due) ? Math.max(1, Math.round((nowMs - due) / 60000)) : 1
  return { kind: 'wait', rank: rank + 1, waited: kbt('kbld.minutes').replace('{n}', String(mins)), level }
}
// The weight of a run (time, curve of its activity, slots, sub-agents, lighter) or its wait for the machine, as two lines: shared by the List (a cell of
// the State column), and by the Columns and Cards views (a block in the card).
const kbLdInner = (w, label) => {
  const chip = (key, cls, kids) => h('span', { key, className: 'kbld-chip' + (cls === '' ? '' : ' ' + cls) }, kids)
  if (w.kind === 'run') {
    const act = kbLdPath(w.run.activity, 64, 18, 0, Math.max(1, ...w.run.activity), Math.max(2, w.run.activity.length))
    return [
      h('span', { key: 'l1', className: 'kbld-w1' }, h('span', { className: 'kb-spin', role: 'status', 'aria-label': label }), h('span', { className: 'kba-ell', title: label }, label), h('span', { className: 'kbld-time' }, kbLdClock(w.run.elapsedMs))),
      h('span', { key: 'l2', className: 'kbld-w2' },
        h('svg', { className: 'kbld-act', width: 64, height: 18, viewBox: '0 0 64 18', 'aria-hidden': 'true' }, act.line !== '' ? h('path', { d: act.line, fill: 'none', stroke: 'var(--kbld-c)', strokeWidth: 1.5, strokeLinejoin: 'round', strokeLinecap: 'round' }) : null),
        chip('slot', '', [h('i', { key: 'd', className: 'kbld-dot' }), w.run.sessions > 1 ? kbt('kbld.chip.slots').replace('{n}', String(w.run.sessions)) : kbt('kbld.chip.slot')]),
        w.run.subagents > 0 ? chip('sub', '', [kbLdIcon('branch', 'currentColor'), kbLdSubs(w.run.subagents)]) : null,
        w.run.lighter === true ? chip('light', 'lvl', [kbLdIcon('leaf', 'currentColor'), kbt('kbld.chip.lighter')]) : null),
    ]
  }
  return [
    h('span', { key: 'l1', className: 'kbld-w1 kbld-waitword' }, Icon('clock', 14), h('span', { className: 'kba-ell' }, kbt('kbld.wait'))),
    h('span', { key: 'l2', className: 'kbld-q' }, kbt(w.rank === 1 ? 'kbld.q.first' : 'kbld.q.n').replace('{r}', String(w.rank)).replace('{w}', w.waited)),
  ]
}
const kbLdStateCell = (a) => h('span', { className: 'kba-last' + (a.weight.kind === 'run' ? ' run' : '') + ' kbld-w', 'data-kbld-level': a.weight.level, 'data-kb': a.weight.kind === 'run' ? 'row-weight' : 'row-waiting' }, kbLdInner(a.weight, a.lastLabel))
const kbLdBlock = (w, label) => h('div', { className: 'kbld-w kbld-block', 'data-kbld-level': w.level, 'data-kb': w.kind === 'run' ? 'card-weight' : 'card-waiting' }, kbLdInner(w, label))
const kbListState = (tasks, loadError) => {
  if (tasks === null || tasks === undefined) return loadError !== null && loadError !== undefined ? 'error' : 'loading'
  return kbTasksList(tasks).length === 0 ? 'empty' : 'list'
}
// The host answers in a fixed set of messages; the page shows them in its own language.
const KB_TASK_ERRORS = {
  'name required': 'tasks.needname', 'prompt required': 'tasks.needprompt', 'invalid cron expression': 'tasks.err.cron',
  'invalid one-off date': 'tasks.err.date', 'unknown time zone': 'tasks.err.tz', 'that date is in the past': 'tasks.err.past',
  'this schedule never fires': 'tasks.err.never', 'sign-in required': 'tasks.err.signin', 'request body too large': 'tasks.err.large',
  'task not found': 'tasks.err.notfound', 'active must be true or false': 'tasks.err.active', 'automation paused': 'tasks.err.paused',
  'frequent schedule': 'tasks.err.frequent', 'invalid workspace': 'tasks.err.workspace', 'runs in the cloud': 'tasks.err.cloud',
  'not running': 'tasks.err.notrunning', 'could not stop': 'tasks.err.stopfail', 'invalid duration': 'tasks.err.duration',
  'approval required': 'tasks.err.approval',
}
const kbTaskError = (message, tr) => (Object.prototype.hasOwnProperty.call(KB_TASK_ERRORS, message) === true ? tr(KB_TASK_ERRORS[message]) : String(message))
// Why a run failed, in the person's words where the engine's own sentence is a code (« Provider is not configured: openai-codex »).
const kbRunWhy = (message, tr) => {
  const text = String(message || '')
  const m = /provider is not configured:?\s*([\w.-]+)?/i.exec(text)
  return m === null ? text : tr('tasks.why.provider').replace('{name}', () => m[1] || '?')
}
// KB-TASKS-CLIENT-END
// KB-AUTOBOARD-BEGIN
// The Automations board (the Columns and Calendar views): its pure part, tested by test-automation-board.mjs, which
const KB_BOARD_WINDOW_DAYS = 7
const KB_BOARD_DONE_MAX = 20
// The tick is 30 s: three minutes late is a scheduler that is not running, not a busy tick.
const KB_BOARD_OVERDUE_MS = 180000
const KB_BOARD_DAY_MS = 86400000
const kbBoardPad = (n) => (n < 10 ? '0' + String(n) : String(n))
// `cards` is what the shared toolbar stored before this page had three views: it reads as `list`, the old screen.
const kbBoardView = (mode) => (mode === 'columns' || mode === 'calendar' || mode === 'cards' ? mode : 'list')
const kbBoardFmts = new Map()
const kbBoardFmt = (zone) => {
  const key = typeof zone === 'string' ? zone : ''
  let f = kbBoardFmts.get(key)
  if (f === undefined) {
    const opts = { hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }
    try { f = new Intl.DateTimeFormat('en-US', key === '' ? opts : Object.assign({ timeZone: key }, opts)) } catch (e) { f = new Intl.DateTimeFormat('en-US', opts) }
    if (kbBoardFmts.size > 40) kbBoardFmts.clear()
    kbBoardFmts.set(key, f)
  }
  return f
}
// The wall clock of an instant in a zone ('' is the browser's own).
const kbBoardParts = (ms, zone) => {
  const p = {}
  for (const x of kbBoardFmt(zone).formatToParts(new Date(ms))) { if (x.type !== 'literal') p[x.type] = x.value }
  return { y: Number(p.year), mo: Number(p.month), d: Number(p.day), h: Number(p.hour) % 24, mi: Number(p.minute) }
}
const kbBoardDayKey = (ms, zone) => { const p = kbBoardParts(ms, zone); return String(p.y) + '-' + kbBoardPad(p.mo) + '-' + kbBoardPad(p.d) }
const kbBoardHm = (ms, zone) => { const p = kbBoardParts(ms, zone); return kbBoardPad(p.h) + ':' + kbBoardPad(p.mi) }
// Calendar days are plain 'YYYY-MM-DD' keys: arithmetic on them needs no zone (a day is a day).
const kbBoardKeyUtc = (key) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key)); return m === null ? NaN : Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) }
const kbBoardKeyOf = (utc) => { const d = new Date(utc); return String(d.getUTCFullYear()) + '-' + kbBoardPad(d.getUTCMonth() + 1) + '-' + kbBoardPad(d.getUTCDate()) }
const kbBoardAddDays = (key, n) => kbBoardKeyOf(kbBoardKeyUtc(key) + n * KB_BOARD_DAY_MS)
// Weeks start on Monday.
const kbBoardWeekStart = (key) => kbBoardAddDays(key, -((new Date(kbBoardKeyUtc(key)).getUTCDay() + 6) % 7))
const kbBoardWeekKeys = (todayKey, offset) => {
  const start = kbBoardAddDays(kbBoardWeekStart(todayKey), 7 * offset)
  return [0, 1, 2, 3, 4, 5, 6].map((i) => kbBoardAddDays(start, i))
}
// The weeks of a month, whole weeks, so the grid has no hole: { year, month (1-12), weeks: [[key x 7]...], first, last }.
const kbBoardMonthGrid = (todayKey, offset) => {
  const m = /^(\d{4})-(\d{2})/.exec(String(todayKey))
  const base = Number(m[1]) * 12 + (Number(m[2]) - 1) + offset
  const year = Math.floor(base / 12)
  const month = (base % 12 + 12) % 12 + 1
  const first = String(year) + '-' + kbBoardPad(month) + '-01'
  const last = kbBoardKeyOf(Date.UTC(year, month, 0))
  const weeks = []
  const end = kbBoardAddDays(kbBoardWeekStart(last), 6)
  for (let k = kbBoardWeekStart(first); k <= end; k = kbBoardAddDays(k, 7)) weeks.push([0, 1, 2, 3, 4, 5, 6].map((i) => kbBoardAddDays(k, i)))
  return { year, month, weeks, first, last }
}
// How many weeks away the week of `dayKey` is from this week (what a click on a day of the month grid opens).
const kbBoardWeekOffset = (todayKey, dayKey) => Math.round((kbBoardKeyUtc(kbBoardWeekStart(dayKey)) - kbBoardKeyUtc(kbBoardWeekStart(todayKey))) / (7 * KB_BOARD_DAY_MS))
// The labels that depend on a language (never on the zone): the keys are days, read at noon UTC.
const kbBoardDayName = (key, locale, style) => { try { return new Intl.DateTimeFormat(locale, { weekday: style === 'long' ? 'long' : 'short', timeZone: 'UTC' }).format(kbBoardKeyUtc(key) + 12 * 3600000) } catch (e) { return key } }
const kbBoardMonthName = (year, month, locale) => { try { return new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(Date.UTC(year, month - 1, 15)) } catch (e) { return String(month) } }
const kbBoardDayLong = (key, locale, withYear) => { try { return new Intl.DateTimeFormat(locale, Object.assign({ weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }, withYear === true ? { year: 'numeric' } : {})).format(kbBoardKeyUtc(key) + 12 * 3600000) } catch (e) { return key } }
// The title of a week is the language's own range (« October 12 – 18, 2026 », « 12–18 octobre 2026 »): the same order as the day on a card
// (« Sun, Oct 18 »), not a day-first sentence of ours (A5-10). A runtime without formatRange keeps the plain sentence below.
const kbBoardWeekTitle = (keys, locale) => {
  try {
    const noon = 12 * 3600000
    return new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).formatRange(kbBoardKeyUtc(keys[0]) + noon, kbBoardKeyUtc(keys[keys.length - 1]) + noon)
  } catch (e) { /* the sentence below */ }
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(keys[0])
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(keys[keys.length - 1])
  const nameA = kbBoardMonthName(Number(a[1]), Number(a[2]), locale)
  const nameB = kbBoardMonthName(Number(b[1]), Number(b[2]), locale)
  return String(Number(a[3])) + (a[2] !== b[2] ? ' ' + nameA : '') + (a[1] !== b[1] ? ' ' + a[1] : '') + ' – ' + String(Number(b[3])) + ' ' + nameB + ' ' + b[1]
}
const kbBoardMonthTitle = (grid, locale) => kbBoardMonthName(grid.year, grid.month, locale) + ' ' + String(grid.year)
// « Today · 08:00 », « Tomorrow · 08:00 », « Wed 14 Oct · 08:00 »: the day in the viewer's zone, never invented. The year
// is added when it is not this year's (« Fri, Jan 1, 2027 · 09:00 »): without it a date a year away reads as this year's.
const kbBoardWhen = (ms, nowMs, zone, locale) => {
  const key = kbBoardDayKey(ms, zone)
  const today = kbBoardDayKey(nowMs, zone)
  const diff = Math.round((kbBoardKeyUtc(key) - kbBoardKeyUtc(today)) / KB_BOARD_DAY_MS)
  let day = kbBoardDayLong(key, locale, key.slice(0, 4) !== today.slice(0, 4))
  if (diff >= -1 && diff <= 1) {
    try { const w = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(diff, 'day'); day = w.charAt(0).toUpperCase() + w.slice(1) } catch (e) { /* the date stays */ }
  }
  return day + ' · ' + kbBoardHm(ms, zone)
}
// « in 12 minutes », « in 3 hours », « in 2 days » in the viewer's language; '' when the engine has no formatter.
const kbBoardIn = (ms, nowMs, locale) => {
  const minutes = Math.max(0, Math.round((ms - nowMs) / 60000))
  try {
    const f = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
    if (minutes < 60) return f.format(minutes, 'minute')
    if (minutes < 2880) return f.format(Math.round(minutes / 60), 'hour')
    return f.format(Math.round(minutes / 1440), 'day')
  } catch (e) { return '' }
}
// What the engine says about a session, as a lookup: sessionId -> { running, waiting: 'approval' | 'question' |
// 'plan-review' | null, pending } or null when this page cannot tell (the list is not loaded, or the session is
// not in it). `listSnap` is sessions.list.getSnapshot(), `statusMap` the Map of uiSession.sessionStatus.
const kbBoardLiveOf = (listSnap, statusMap) => {
  if (listSnap === null || typeof listSnap !== 'object' || listSnap.phase !== 'ready' || listSnap.byId === null || typeof listSnap.byId !== 'object') return () => null
  return (sessionId) => {
    if (typeof sessionId !== 'string' || Object.prototype.hasOwnProperty.call(listSnap.byId, sessionId) !== true) return null
    const row = listSnap.byId[sessionId]
    if (row === null || row === undefined || typeof row !== 'object') return null
    const st = statusMap !== null && statusMap !== undefined && typeof statusMap.get === 'function' ? statusMap.get(sessionId) : null
    const known = st !== null && st !== undefined && typeof st === 'object'
    const pending = known === true && st.pendingInteraction !== null && st.pendingInteraction !== undefined && typeof st.pendingInteraction === 'object' ? st.pendingInteraction : null
    const kind = pending !== null && (pending.kind === 'approval' || pending.kind === 'question' || pending.kind === 'plan-review') ? pending.kind : null
    const running = known === true && typeof st.running === 'boolean' ? st.running : row.running === true
    return { running: running === true, waiting: kind, pending: kind === 'approval' ? pending : null }
  }
}
// The state of one run: 'failed' (it did not start: the reason is on the entry; or its last turn ended with an error,
const kbBoardRunState = (status, live, outcome) => {
  if (status === 'error') return 'failed'
  if (live === null || live === undefined) return 'started'
  if (live.waiting !== null) return 'waiting'
  if (live.running === true) return 'running'
  if (outcome !== null && outcome !== undefined && outcome.failed === true) return 'failed'
  return outcome !== null && outcome !== undefined && outcome.stopped === true ? 'stopped' : 'ended'
}
// Every run of every automation, from the histories: { key, taskId, atMs, state, sessionId, via, error, last, live }.
const kbBoardRuns = (tasks, liveOf, nowMs, outcomeOf) => {
  const out = []
  for (const t of Array.isArray(tasks) ? tasks : []) {
    if (t === null || typeof t !== 'object' || typeof t.id !== 'string') continue
    const hist = Array.isArray(t.history) === true ? t.history : []
    // The newest line that is a run: a trial after a failed run must not hide that failure.
    let lastRun = hist.length - 1
    while (lastRun >= 0 && hist[lastRun] !== null && typeof hist[lastRun] === 'object' && (hist[lastRun].status === 'trial' || hist[lastRun].status === 'skipped')) lastRun -= 1
    for (let i = 0; i < hist.length; i += 1) {
      const e = hist[i]
      if (e === null || typeof e !== 'object') continue
      // A supervised trial, or a tick the gate skipped, is not a run of the automation (no session): the board would file it as « started ».
      if (e.status === 'trial' || e.status === 'skipped') continue
      const atMs = Date.parse(e.at)
      if (Number.isFinite(atMs) !== true || atMs > nowMs + 60000) continue
      const sessionId = typeof e.sessionId === 'string' && e.sessionId.length > 0 ? e.sessionId : null
      const status = e.status === 'error' ? 'error' : (e.status === 'queued' ? 'queued' : 'fired')
      const live = status === 'fired' && sessionId !== null && typeof liveOf === 'function' ? liveOf(sessionId) : null
      const outcome = live !== null && live !== undefined && typeof outcomeOf === 'function' ? outcomeOf(sessionId) : null
      const state = kbBoardRunState(status, live, outcome)
      const why = typeof e.error === 'string' && e.error !== '' ? e.error : (state === 'failed' && outcome !== null && outcome !== undefined && typeof outcome.message === 'string' ? outcome.message : '')
      out.push({ key: t.id + '@' + String(e.at) + '#' + String(i), taskId: t.id, atMs, state, sessionId, via: e.via === 'webhook' ? 'webhook' : 'schedule', error: why, last: i === lastRun, live: live === undefined ? null : live })
    }
  }
  return out
}
const kbBoardMode = (t) => (t !== null && typeof t === 'object' && t.schedule !== null && typeof t.schedule === 'object' ? t.schedule.mode : null)
// Paused is an automation switched off by the person. A one-time automation that ran switches itself off: it is done, not paused.
const kbBoardIsPaused = (t) => t.active === false && !(kbBoardMode(t) === 'once' && Array.isArray(t.history) === true && t.history.length > 0)
// The ids of the active automations the scheduler should have started more than three minutes ago.
const kbBoardOverdue = (tasks, nowMs) => {
  const out = []
  for (const t of Array.isArray(tasks) ? tasks : []) {
    if (t === null || typeof t !== 'object' || t.active !== true || (kbBoardMode(t) !== 'cron' && kbBoardMode(t) !== 'once')) continue
    const due = Date.parse(t.nextRun)
    if (Number.isFinite(due) === true && nowMs - due > KB_BOARD_OVERDUE_MS) out.push(String(t.id))
  }
  return out
}
// The planned runs of the calendar: the host's occurrences of the automations still active here.
const kbBoardPlanned = (tasks, plan) => {
  const active = new Set()
  for (const t of Array.isArray(tasks) ? tasks : []) { if (t !== null && typeof t === 'object' && t.active === true && typeof t.id === 'string') active.add(t.id) }
  const out = []
  const occ = plan !== null && plan !== undefined && Array.isArray(plan.occurrences) === true ? plan.occurrences : []
  for (let i = 0; i < occ.length; i += 1) {
    const o = occ[i]
    if (o === null || typeof o !== 'object' || active.has(o.id) !== true) continue
    const atMs = Date.parse(o.at)
    if (Number.isFinite(atMs) !== true) continue
    out.push({ key: String(o.id) + '@' + String(o.at) + '#p', taskId: o.id, atMs, state: 'planned', sessionId: null, via: 'schedule', error: '', last: false, live: null })
  }
  return out
}
// The four columns. Runs, not automations: one automation can be in two of them.
//   upcoming  the next run of each active scheduled automation (its stored next run, else the host's plan)
//   running   runs whose session is running
//   approve   runs the engine holds for the person, then the last run of an automation when it failed (7 days)
//   done      runs of the last 7 days whose session ended or cannot be seen (the newest 20)
// Webhook-only automations have no time: `hooks`. Paused ones are counted, not drawn.
const kbBoardColumns = (tasks, runs, plan, nowMs) => {
  const list = (Array.isArray(tasks) ? tasks : []).filter((t) => t !== null && typeof t === 'object' && typeof t.id === 'string')
  const firstPlanned = new Map()
  const occ = plan !== null && plan !== undefined && Array.isArray(plan.occurrences) === true ? plan.occurrences : []
  for (const o of occ) {
    if (o === null || typeof o !== 'object') continue
    const atMs = Date.parse(o.at)
    if (Number.isFinite(atMs) === true && (firstPlanned.has(o.id) !== true || atMs < firstPlanned.get(o.id))) firstPlanned.set(o.id, atMs)
  }
  const pausedIds = new Set()
  const upcoming = []
  const hooks = []
  for (const t of list) {
    if (kbBoardIsPaused(t) === true) { pausedIds.add(t.id); continue }
    const mode = kbBoardMode(t)
    if (mode === 'webhook') {
      const hist = Array.isArray(t.history) === true ? t.history : []
      let lastAtMs = null
      for (const e of hist) { const at = e !== null && typeof e === 'object' ? Date.parse(e.at) : NaN; if (Number.isFinite(at) === true && (lastAtMs === null || at > lastAtMs)) lastAtMs = at }
      hooks.push({ taskId: t.id, lastAtMs })
      continue
    }
    if (t.active !== true) continue
    let atMs = Date.parse(t.nextRun)
    if (Number.isFinite(atMs) !== true) atMs = firstPlanned.has(t.id) === true ? firstPlanned.get(t.id) : null
    if (atMs === null) continue
    upcoming.push({ taskId: t.id, atMs, due: atMs <= nowMs })
  }
  upcoming.sort((a, b) => a.atMs - b.atMs)
  const within = (r) => nowMs - r.atMs <= KB_BOARD_WINDOW_DAYS * KB_BOARD_DAY_MS
  const running = runs.filter((r) => r.state === 'running').sort((a, b) => b.atMs - a.atMs)
  const waiting = runs.filter((r) => r.state === 'waiting').sort((a, b) => a.atMs - b.atMs)
  const failed = runs.filter((r) => r.state === 'failed' && r.last === true && within(r) === true && pausedIds.has(r.taskId) !== true).sort((a, b) => b.atMs - a.atMs)
  const done = runs.filter((r) => (r.state === 'ended' || r.state === 'stopped' || r.state === 'started') && within(r) === true && pausedIds.has(r.taskId) !== true).sort((a, b) => b.atMs - a.atMs)
  return {
    upcoming, running, approve: waiting.concat(failed), done: done.slice(0, KB_BOARD_DONE_MAX), doneMore: Math.max(0, done.length - KB_BOARD_DONE_MAX),
    hooks, paused: pausedIds.size, cannotFire: plan !== null && plan !== undefined && Array.isArray(plan.cannotFire) === true ? plan.cannotFire : [],
    overdue: kbBoardOverdue(list, nowMs),
  }
}
// The runs and planned runs of each visible day, a same automation's runs of one day folded into one entry.
// Precedence of the folded state: waiting, failed, running, then `mixed` (past and planned together), planned, ended, stopped, started.
const kbBoardGroupState = (items) => {
  const has = (s) => items.some((i) => i.state === s)
  for (const s of ['waiting', 'failed', 'running']) { if (has(s) === true) return s }
  const past = items.some((i) => i.state === 'ended' || i.state === 'stopped' || i.state === 'started')
  if (has('planned') === true) return past === true ? 'mixed' : 'planned'
  if (has('ended') === true) return 'ended'
  return has('stopped') === true ? 'stopped' : 'started'
}
const kbBoardDays = (items, dayKeys, zone) => {
  const wanted = new Set(dayKeys)
  const byDay = new Map()
  for (const it of items) {
    const key = kbBoardDayKey(it.atMs, zone)
    if (wanted.has(key) !== true) continue
    if (byDay.has(key) !== true) byDay.set(key, [])
    byDay.get(key).push(it)
  }
  const out = new Map()
  for (const key of dayKeys) {
    const day = (byDay.get(key) || []).slice().sort((a, b) => a.atMs - b.atMs)
    const byTask = new Map()
    for (const it of day) {
      if (byTask.has(it.taskId) !== true) byTask.set(it.taskId, [])
      byTask.get(it.taskId).push(it)
    }
    const groups = []
    for (const [taskId, its] of byTask) groups.push({ key: 'g:' + taskId + '@' + key, taskId, atMs: its[0].atMs, items: its, n: its.length, state: kbBoardGroupState(its) })
    groups.sort((a, b) => a.atMs - b.atMs)
    out.set(key, groups)
  }
  return out
}
// The text of a question the engine holds: the localized copy of the asker when it has one for this language,
// else its English, else its reason, else the name of the tool. Never the arguments (the page never has them).
const kbBoardReason = (pending, lang) => {
  if (pending === null || pending === undefined || typeof pending !== 'object') return ''
  const d = pending.displayReason
  if (typeof d === 'string' && d.length > 0) return d
  if (d !== null && d !== undefined && typeof d === 'object') {
    for (const k of [String(lang), String(lang).split(/[-_]/)[0], 'en']) { if (typeof d[k] === 'string' && d[k].length > 0) return d[k] }
  }
  if (typeof pending.reason === 'string' && pending.reason.length > 0) return pending.reason
  return typeof pending.toolName === 'string' ? pending.toolName : ''
}
