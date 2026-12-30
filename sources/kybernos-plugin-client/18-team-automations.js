    // ── Team automations ──
    // The « Team » segment of the Automations page (docs/dev/team-automations-contract.md): a Team keeps a private catalogue of automations, a
    // member proposes one of theirs, an owner or admin approves it, and every member installs it as a PAUSED copy that belongs to them.
    // Three halves that never import each other (this page moves the data between them, and the server never sees a local id):
    //   - kybernos-cloud:  /kybernos-cloud/team/automations*   the relay to the server (the account token, the active workspace);
    //   - this plugin's host: /kybernos/automation/team-*       pack a local automation, list the copies, install, update;
    //   - this page: the segment, the tab, and the four sheets (Propose, Review, Install, Update).
    // The pure rules come first (<kbta-core>, tested alone by test-team-automations-client.mjs); the screens follow.

    // <kbta-core>
    // The note to the reviewers is at most 2 000 characters (the contract's « Trimming and the note »); the reason of a refusal is the same kind of text.
    const KBTA_LIMITS = Object.freeze({ description: 500, note: 2000, reason: 2000, list: 200, needs: 6 })
    const KBTA_ROUTE = '/kybernos-cloud/team/automations'
    const KBTA_LOCAL = '/kybernos/automation/'
    const KBTA_MARKS = new RegExp('[' + String.fromCharCode(0x300) + '-' + String.fromCharCode(0x36f) + ']', 'g')
    const kbtaStr = (v) => (typeof v === 'string' ? v : '')
    const kbtaOwn = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k)
    /** Lower case, accents removed: what the search compares. */
    const kbtaNorm = (s) => kbtaStr(s).normalize('NFD').replace(KBTA_MARKS, '').toLowerCase()
    /** The `key` of a Team automation, derived from its name as the contract says: accents removed, lower case, other runs of characters become one « - », at most 64 characters. */
    const kbtaKeyOf = (name) => kbtaNorm(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 64).replace(/-+$/, '')
    const kbtaLowerFirst = (s) => (s === '' ? '' : s.charAt(0).toLowerCase() + s.slice(1))
    /** « Léa Martin » → « Léa M. »: not needed, the server already sends the display name. A name that is only blanks is « — ». */
    const kbtaWho = (s) => (kbtaStr(s).trim() === '' ? '—' : kbtaStr(s).trim())

    /** The schedule of a definition as the contract writes it: `{ mode: 'cron', cron }` or `{ mode: 'webhook' }`, never a zone. */
    const kbtaSchedule = (s) => {
      if (s !== null && typeof s === 'object' && s.mode === 'webhook') return { mode: 'webhook' }
      return { mode: 'cron', cron: kbtaStr(s !== null && typeof s === 'object' ? s.cron : '').trim().split(/\s+/).join(' ') }
    }
    const kbtaSameSchedule = (a, b) => {
      const x = kbtaSchedule(a)
      const y = kbtaSchedule(b)
      return x.mode === y.mode && (x.mode === 'webhook' || x.cron === y.cron)
    }
    /** The apps a definition needs: names only, unique, sorted, at most six. */
    const kbtaNeeds = (v) => Array.from(new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && /^[a-z0-9_-]{2,40}$/.test(x)))).sort().slice(0, KBTA_LIMITS.needs)

    /** A row of the relay (or of a stand-in): the fields the page uses, under one spelling. Both spellings of a name are read, the server's (`proposed_by_name`) and the relay's (`proposedName`). */
    const kbtaRow = (r) => {
      const o = r !== null && typeof r === 'object' && Array.isArray(r) !== true ? r : {}
      const first = (a, b) => (o[a] !== undefined && o[a] !== null ? o[a] : (o[b] !== undefined && o[b] !== null ? o[b] : null))
      const text = (v) => (typeof v === 'string' ? v : null)
      return {
        id: o.id === undefined ? null : o.id,
        key: kbtaStr(o.key),
        name: kbtaStr(o.name),
        description: kbtaStr(o.description),
        version: kbtaStr(o.version),
        revision: Number.isInteger(o.revision) && o.revision > 0 ? o.revision : null,
        status: kbtaStr(o.status),
        schedule: kbtaSchedule(o.schedule),
        needs: kbtaNeeds(o.needs),
        prompt: typeof o.prompt === 'string' ? o.prompt : null,
        proposedBy: text(first('proposedName', 'proposed_by_name')),
        proposedAt: text(first('proposedAt', 'proposed_at')),
        reviewedBy: text(first('reviewedName', 'reviewed_by_name')),
        reviewedAt: text(first('reviewedAt', 'reviewed_at')),
        note: text(o.note),
        reviewNote: text(first('reviewNote', 'review_note')),
        replaces: first('replaces', 'replaces'),
        supersededBy: first('supersededBy', 'superseded_by'),
        mine: o.mine === true,
        // The relay's verdict on the text: it holds a character a person cannot see (the server refuses these now; a text approved before may still have them).
        hidden: o.hidden === true,
        // The server's prompt-injection check (lot 8), shown to the proposer and the admins: { verdict, findings: [{ by, severity, file, quote, why }] }, or null.
        check: o.check !== null && typeof o.check === 'object' && typeof o.check.verdict === 'string' ? o.check : null,
      }
    }
    const KBTA_VERDICT_KEY = { clean: 'kbta.v.clean', doubtful: 'kbta.v.doubtful', refused: 'kbta.v.refused', unchecked: 'kbta.v.unchecked' }
    /** The prompt-injection check of a share (lot 8): the verdict, then each passage it quoted, word for word, with why. null when there is none. */
    const kbtaCheckCard = (check, key) => {
      if (check === null || check === undefined) return null
      const tone = check.verdict === 'clean' ? 'ok' : (check.verdict === 'unchecked' ? 'warn' : 'err')
      return h('div', { key: key || 'inj', className: 'kbwr-card' + (check.verdict === 'clean' || check.verdict === 'unchecked' ? '' : ' kbwr-err'), 'data-kb': 'share-check', 'data-verdict': check.verdict },
        h('div', { className: 'kbta-grow' },
          h('div', { className: 'kbta-foundhead' }, kbtaChip(tone, kbt(KBTA_VERDICT_KEY[check.verdict] || 'kbta.v.unchecked'))),
          (Array.isArray(check.findings) ? check.findings : []).map((f, i) => h('div', { key: i },
            h('div', { className: 'kbwr-d' }, kbtaStr(f.file) + ' · ' + kbt(f.by === 'model' ? 'kbta.v.model' : 'kbta.v.rule') + ' · ' + kbtaStr(f.severity)),
            h('div', { className: 'kbta-mono kbta-excerpt' }, kbtaStr(f.quote)),
            kbtaStr(f.why) !== '' ? h('div', { className: 'kbwr-d' }, kbtaStr(f.why)) : null))))
    }
    /** An automation as the files a share to Kybernos carries: its definition and its prompt (packages/kybernos-cloud/sharing.mjs, automationShareFiles). */
    const kbtaShareFiles = (body) => [
      { path: 'automation.json', content: JSON.stringify({ name: body.name, description: body.description, schedule: body.schedule, needs: body.needs }, null, 2) + '\n' },
      { path: 'prompt.md', content: body.prompt },
    ]
    /** The version of a definition as the page names it: « v4 » when the row carries its number, else the first characters of its hash (the contract has no number). */
    const kbtaVer = (row) => {
      if (row === null || typeof row !== 'object') return ''
      if (Number.isInteger(row.revision) && row.revision > 0) return 'v' + String(row.revision)
      const v = kbtaStr(row.version)
      return v === '' ? '' : '#' + v.slice(0, 7)
    }

    /** What a local automation (a team copy) is to the approved item with its key: install, update (another version), or installed (the same one). */
    const kbtaRelation = (item, copies, workspaceId) => {
      const mine = (Array.isArray(copies) ? copies : []).filter((c) => c !== null && typeof c === 'object' && c.key === item.key && (workspaceId === '' || c.workspaceId === workspaceId))
      if (mine.length === 0) return { kind: 'install', copy: null, edited: false }
      const same = mine.find((c) => c.version === item.version)
      if (same !== undefined) return { kind: 'installed', copy: same, edited: same.edited === true }
      return { kind: 'update', copy: mine[0], edited: mine[0].edited === true }
    }
    /** The button of a row of the approved table: `{ kind, primary, disabled }`; the words are the screen's. `ready` is false while the host half has not answered (nothing can be installed then). */
    const kbtaRowButton = (rel, ready) => ({
      kind: rel.kind,
      primary: rel.kind === 'install',
      disabled: rel.kind === 'installed' || ready !== true,
    })

    /** Why the Team tab shows what it shows. `answer` is the relay's list answer (null when it was not JSON: kybernos-cloud is not loaded). `space` is `{ personal }` from the account state, when it was read.
     *  null = no lock; 'absent' = the tab does not exist here; else plan | signin | personal | server | reconnect | net | other. */
    const KBTA_LOCK_WORDS = Object.freeze({
      non_connecte: 'signin', 'non connecte': 'signin', not_signed_in: 'signin', signed_out: 'signin', unauthorized: 'reconnect',
      plan_required: 'plan', offre_requise: 'plan', aucun_espace: 'space', workspace_not_found: 'space',
      not_on_this_server: 'server', reconnect_required: 'reconnect', network: 'net',
    })
    const kbtaLockKind = (answer, space) => {
      if (answer === null || typeof answer !== 'object' || Array.isArray(answer) === true) return 'absent'
      if (answer.ok === true) return null
      if (answer.error === 'absent') return 'absent'
      if (answer.connected === false) return 'signin'
      const word = typeof answer.error === 'string' ? answer.error : ''
      const kind = kbtaOwn(KBTA_LOCK_WORDS, word) ? KBTA_LOCK_WORDS[word] : 'other'
      const personal = space !== null && typeof space === 'object' && space.personal === true
      if (kind === 'space') return 'personal'
      // A personal space has no plan with the feature either: the server (and the relay) answer « plan » for both, the account state tells them apart.
      if (kind === 'plan' && personal) return 'personal'
      return kind
    }
    /** The active space as the account state tells it: `{ id, name, personal, plan }` (empty strings when unknown). */
    const kbtaSpaceOf = (status) => {
      const st = status !== null && typeof status === 'object' && status.state !== null && typeof status.state === 'object' ? status.state : null
      if (st === null) return { id: '', name: '', personal: false, plan: '' }
      const spaces = Array.isArray(st.workspaces) ? st.workspaces.filter((w) => w !== null && typeof w === 'object') : []
      const id = kbtaStr(st.active_workspace_id)
      const active = spaces.find((w) => w.id === id)
      const sp = st.space_plan !== null && typeof st.space_plan === 'object' && st.space_plan.workspace_id === id ? st.space_plan : null
      const plan = sp !== null ? kbtaStr(sp.name) || kbtaStr(sp.key) : ''
      return {
        id,
        name: active === undefined ? '' : kbtaStr(active.name),
        personal: active !== undefined && active.personal === true,
        plan: plan === '' ? '' : plan.charAt(0).toUpperCase() + plan.slice(1),
      }
    }
    /** The initial in the segment: the first letter of the team's name, upper case. */
    const kbtaInitial = (name) => { const s = kbtaStr(name).trim(); return s === '' ? '' : Array.from(s)[0].toUpperCase() }

    /** A role that reviews: an owner or an admin. */
    const kbtaIsAdmin = (role) => role === 'owner' || role === 'admin'
    /** The filter the person asked for, among the ones this role has (a member has no « To review »). */
    const kbtaView = (view, role) => (view === 'review' && kbtaIsAdmin(role) !== true ? 'approved' : (view === 'mine' || view === 'review' ? view : 'approved'))
    /** Does an item match the search box? Every word, in the name, the description, the author or the apps it needs, accents and case ignored. */
    const kbtaMatch = (row, query) => {
      const words = kbtaNorm(query).split(/\s+/).filter((w) => w !== '')
      if (words.length === 0) return true
      const hay = kbtaNorm([row.name, row.description, row.proposedBy, row.key, Array.isArray(row.needs) ? row.needs.join(' ') : ''].join(' '))
      return words.every((w) => hay.indexOf(w) >= 0)
    }

    /** A line diff for the reviewer and the updater: `{ k: 'ctx' | 'add' | 'del' | 'gap', t }` lines, two lines of context around a change. null when a side is too long to compare. */
    const kbtaLineDiff = (before, after) => {
      const a = kbtaStr(before).split('\n')
      const b = kbtaStr(after).split('\n')
      if (a.length > 400 || b.length > 400) return null
      const n = a.length
      const m = b.length
      const dp = []
      for (let i = 0; i <= n; i++) dp.push(new Array(m + 1).fill(0))
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
      const out = []
      let i = 0
      let j = 0
      while (i < n && j < m) {
        if (a[i] === b[j]) { out.push({ k: 'ctx', t: a[i] }); i++; j++ } else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ k: 'del', t: a[i] }); i++ } else { out.push({ k: 'add', t: b[j] }); j++ }
      }
      while (i < n) out.push({ k: 'del', t: a[i++] })
      while (j < m) out.push({ k: 'add', t: b[j++] })
      const keep = out.map(() => false)
      out.forEach((l, at) => { if (l.k !== 'ctx') for (let d = -2; d <= 2; d++) if (at + d >= 0 && at + d < out.length) keep[at + d] = true })
      const lines = []
      let gap = false
      out.forEach((l, at) => {
        if (keep[at]) { if (gap) lines.push({ k: 'gap', t: '…' }); lines.push(l); gap = false } else gap = true
      })
      if (gap) lines.push({ k: 'gap', t: '…' })
      return lines
    }
    /** What changed between the definition as it was (`base`: the copy's own record of it, or the previously approved item) and the one on offer. */
    const kbtaChanges = (base, next) => {
      const was = base !== null && typeof base === 'object' ? base : {}
      const now = next !== null && typeof next === 'object' ? next : {}
      const nameChanged = kbtaStr(was.name) !== kbtaStr(now.name)
      const whenChanged = kbtaSameSchedule(was.schedule, now.schedule) !== true
      const wasNeeds = kbtaNeeds(was.needs)
      const nowNeeds = kbtaNeeds(now.needs)
      const needsChanged = wasNeeds.join(',') !== nowNeeds.join(',')
      const promptChanged = kbtaStr(was.prompt) !== kbtaStr(now.prompt)
      const diff = promptChanged ? kbtaLineDiff(was.prompt, now.prompt) : []
      return {
        name: nameChanged, when: whenChanged, needs: needsChanged, prompt: promptChanged,
        same: nameChanged !== true && whenChanged !== true && needsChanged !== true && promptChanged !== true,
        diff, tooLong: diff === null,
        added: nowNeeds.filter((x) => wasNeeds.indexOf(x) < 0), removed: wasNeeds.filter((x) => nowNeeds.indexOf(x) < 0),
      }
    }
    /** The mode an update starts on: a copy the person edited keeps their work (nothing is lost until they choose it); an untouched one is simply replaced. */
    const kbtaUpdateStart = (edited) => (edited === true ? 'both' : 'replace')
    const KBTA_UPDATE_MODES = Object.freeze(['keep', 'both', 'replace'])

    /** A line of the prompt the scanner flagged, with whatever looks like a secret hidden: a word with a digit in it (6 characters or more), or a very long one, keeps its first letters only. */
    const kbtaMask = (line) => {
      const text = kbtaStr(line).replace(/\s+$/, '')
      const clip = text.length > 160 ? text.slice(0, 160) + '…' : text
      return clip.split(/(\s+)/).map((tok) => {
        if (tok === '' || /^\s+$/.test(tok)) return tok
        const core = tok.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '')
        if (core.length < 6 || (/[0-9]/.test(core) !== true && core.length < 20)) return tok
        const lead = /^[A-Za-z]{0,6}[-_]/.exec(core)
        return tok.slice(0, tok.indexOf(core)) + (lead === null ? core.slice(0, 2) : lead[0]) + '•'.repeat(8) + tok.slice(tok.indexOf(core) + core.length)
      }).join('')
    }
    /** The line N (1-based) of a prompt, or ''. */
    const kbtaLineOf = (prompt, n) => { const lines = kbtaStr(prompt).split('\n'); return Number.isInteger(n) && n >= 1 && n <= lines.length ? lines[n - 1] : '' }
    /** Where the server's scan hit: `{ field: 'name' | 'description' | 'note' | 'prompt', line }`, or null when the answer is not a scan refusal. */
    const kbtaScanHit = (answer) => {
      if (answer === null || typeof answer !== 'object' || answer.error !== 'scan_rejected') return null
      const field = answer.field === 'name' || answer.field === 'description' || answer.field === 'note' ? answer.field : 'prompt'
      return { field, line: field === 'prompt' && Number.isInteger(answer.line) && answer.line >= 1 ? answer.line : null }
    }

    /** The body of a proposal (and of its dry run): the definition the host packed, with the description the person left in the field. Name, description and prompt go TRIMMED (the contract hashes them trimmed). */
    const kbtaProposalBody = (proposal, description, note) => {
      const p = proposal !== null && typeof proposal === 'object' ? proposal : {}
      const body = {
        key: kbtaStr(p.key), name: kbtaStr(p.name).trim(), description: kbtaStr(description).trim(),
        prompt: kbtaStr(p.prompt).trim(), schedule: kbtaSchedule(p.schedule), needs: kbtaNeeds(p.needs),
      }
      const n = kbtaStr(note).trim()
      if (n !== '') body.note = n
      return body
    }
    /** Is this description fit to send? 1 to 500 characters once trimmed (the length the field counts). */
    const kbtaDescriptionLen = (d) => kbtaStr(d).trim().length
    const kbtaDescriptionOk = (d) => { const n = kbtaDescriptionLen(d); return n >= 1 && n <= KBTA_LIMITS.description }
    /** The note to the reviewers: optional, at most 2 000 characters once trimmed. Beyond that Send stays off and the sheet says why (the text is never cut for the person). */
    const kbtaNoteLen = (n) => kbtaStr(n).trim().length
    const kbtaNoteOk = (n) => kbtaNoteLen(n) <= KBTA_LIMITS.note
    const kbtaDefinition = (item) => ({ id: item.id, key: item.key, name: item.name, description: item.description, prompt: kbtaStr(item.prompt), schedule: kbtaSchedule(item.schedule), needs: kbtaNeeds(item.needs), version: item.version })
    /** The body the host's `team-install` takes: the approved definition (with the server id), the workspace, the approval mode and the switch. `confirmFrequent` is sent only after the person said yes to an every-minute rhythm. */
    const kbtaInstallBody = (item, workspaceId, approvals, turnOn, confirmFrequent) => {
      const body = { definition: kbtaDefinition(item), workspaceId, approvals: approvals === 'auto' ? 'auto' : 'ask', turnOn: turnOn === true }
      if (confirmFrequent === true) body.confirmFrequent = true
      return body
    }
    /** The body of `team-update`. */
    const kbtaUpdateBody = (taskId, item, mode, confirmFrequent) => {
      const body = { taskId, mode: KBTA_UPDATE_MODES.indexOf(mode) >= 0 ? mode : 'replace', definition: kbtaDefinition(item) }
      if (confirmFrequent === true) body.confirmFrequent = true
      return body
    }
    /** The host refuses a rhythm under 5 minutes unless the request carries `confirmFrequent`: that answer is a question for the person, not an error. */
    const kbtaIsFrequent = (answer) => answer !== null && typeof answer === 'object' && answer.ok === false && answer.error === 'frequent schedule'
    /** The switch « Turn it on after installing »: off while an app the automation needs is not connected, and while it cannot be told (nothing is turned on by guess). Returns `{ allowed, missing, known }`. */
    const kbtaTurnOn = (needs, conn) => {
      const list = Array.isArray(needs) ? needs : []
      const states = list.map((s) => kbtaConnected(conn, s))
      const missing = list.filter((s, i) => states[i] === false)
      const known = states.every((x) => x !== null)
      return { allowed: missing.length === 0 && known, missing, known }
    }
    /** The apps a list of rows asks for, once each (the connections are read for all of them in one go). */
    const kbtaSlugsOf = (rows) => Array.from(new Set([].concat(...(Array.isArray(rows) ? rows : []).map((r) => (r !== null && typeof r === 'object' && Array.isArray(r.needs) ? r.needs : []))))).sort().slice(0, 40)
    /** Is an app connected, according to the connections the connectors plugin reported (`null` = not known yet)? */
    const kbtaConnected = (conn, slug) => {
      if (conn === null || conn === undefined || typeof conn !== 'object' || conn.ok !== true || Array.isArray(conn.connections) !== true) return null
      return conn.connections.some((c) => c !== null && typeof c === 'object' && c.toolkit === slug && Array.isArray(c.accounts) && c.accounts.length > 0)
    }
    /** The local automation a team item comes from or goes back to: the copy's own mark first, else the same key. */
    const kbtaTaskForKey = (tasks, key) => (Array.isArray(tasks) ? tasks : []).find((t) => t !== null && typeof t === 'object' && t.suggested !== true && (kbtaOwn(t, 'team') && t.team !== null && typeof t.team === 'object' ? t.team.key === key : kbtaKeyOf(t.name) === key)) || null
    /** The words of a relay answer that are not locks: the code to show a sentence for. */
    const kbtaCode = (answer) => (answer !== null && typeof answer === 'object' && typeof answer.error === 'string' && answer.error !== '' ? answer.error : 'other')
    // </kbta-core>

    // ── The screens of the Team tab
    /** A sentence of the table with its `{name}` holes filled (split and join: a value holding « $& » stays as written). */
    const kbtaT = (key, vars) => {
      let s = kbt(key)
      if (vars !== undefined && vars !== null) for (const n of Object.keys(vars)) s = s.split('{' + n + '}').join(String(vars[n]))
      return s
    }
    /** One word of the relay or of the host → a sentence, in the page's language. A word nobody planned is still shown, with its code. */
    const kbtaSay = (answer) => {
      const code = kbtaCode(answer)
      if (code === 'invalid_automation') {
        const reason = answer !== null && typeof answer === 'object' && typeof answer.reason === 'string' ? answer.reason : ''
        const rk = 'kbta.e.invalid.' + reason.replace(/[^a-z_]+/g, '')
        if (reason !== '' && kbt(rk) !== rk) return kbt(rk)
        return kbtaT('kbta.e.invalid_automation', { reason: reason === '' ? '?' : reason })
      }
      const key = 'kbta.e.' + code.replace(/[^A-Za-z0-9_]+/g, '_')
      const text = kbt(key)
      return text === key ? kbtaT('kbta.e.other', { code }) : text
    }
    /** A call to the relay or to the host half. Never throws: a page that is not JSON means the route is not there (`absent`), a dropped request is `network`. */
    const kbtaCall = async (method, path, body) => {
      try {
        const res = await fetch(path, method === 'GET'
          ? { method: 'GET', cache: 'no-store', credentials: 'same-origin', headers: { accept: 'application/json' } }
          : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body === undefined ? {} : body) })
        let json = null
        try { json = await res.json() } catch (e) { json = null }
        if (json !== null && typeof json === 'object' && Array.isArray(json) !== true) return json
        return { ok: false, error: res.status >= 500 ? 'invalid_response' : 'absent', status: res.status }
      } catch (e) { return { ok: false, error: 'network' } }
    }
    /** The item of an `…/item?id=` answer, as a normal row (with its prompt), or null. */
    const kbtaItemOf = (j) => {
      if (j === null || typeof j !== 'object' || j.ok !== true) return null
      const raw = j.automation !== undefined && j.automation !== null ? j.automation : (j.item !== undefined && j.item !== null ? j.item : (typeof j.prompt === 'string' ? j : null))
      if (raw === null || typeof raw !== 'object' || typeof raw.prompt !== 'string') return null
      return kbtaRow(raw)
    }
    /** How long ago, in the page's words (« 2 hours ago », « yesterday »), else the date. */
    const kbtaAgo = (iso) => {
      const ms = Date.parse(iso)
      if (Number.isFinite(ms) !== true) return ''
      const ago = kbRunAgo(ms, Date.now(), kbBoardLocale())
      return ago !== '' ? ago : kbWhenOf(iso)
    }
    /** When it runs, in words: the page's own label of a schedule (a Team definition has no zone: every member reads it in theirs). */
    const kbtaWhenLabel = (schedule) => kbTriggerParts({ schedule: kbtaSchedule(schedule) }, kbt, kbBoardLocale(), '').label
    const kbtaChip = (kind, text, extra) => h('span', Object.assign({ className: 'kbta-chip' + (kind === '' ? '' : ' ' + kind) }, extra === undefined ? null : extra), text)
    const kbtaAppName = (slug) => kbAppName(slug)
    /** The chips of the apps a definition needs; an app that is known not to be connected says so (and is drawn as a warning). */
    const kbtaNeedChips = (needs, conn) => (needs.length === 0
      ? [h('span', { key: 'none', className: 'kba-team' }, '—')]
      : needs.map((slug) => {
        const on = kbtaConnected(conn, slug)
        return h('span', { key: slug, className: 'kbta-chip' + (on === false ? ' warn' : ''), 'data-app': slug, title: on === false ? kbtaT('kbta.notconn', { app: kbtaAppName(slug) }) : undefined }, on === false ? kbtaT('kbta.notconn', { app: kbtaAppName(slug) }) : kbtaAppName(slug))
      }))
    /** « New automation » or « Update · v3 → v4 » (the old one is the approved row this proposal replaces). */
    const kbtaKindOf = (row, approvedRows) => {
      if (row.replaces === null || row.replaces === undefined) return kbt('kbta.k.new')
      const old = (Array.isArray(approvedRows) ? approvedRows : []).find((x) => x.id === row.replaces)
      return old !== undefined ? kbtaT('kbta.k.upd', { old: kbtaVer(old), new: kbtaVer(row) }) : kbt('kbta.k.upd.plain')
    }
    const kbtaIcon = (name, size) => Icon(name, size === undefined ? 14 : size)
    const kbtaBlank = () => ({ phase: 'loading', rows: [], counts: null, error: null })

    // Why the tab says nothing to do: signed out, a personal space, no plan, a server without the routes, offline. One screen, one sentence, one door out.
    const KbTeamLocked = (props) => {
      const kind = props.kind
      const known = ['plan', 'signin', 'personal', 'server', 'net', 'reconnect'].indexOf(kind) >= 0
      const planPair = React.useState('')
      React.useEffect(() => {
        if (kind !== 'plan') return undefined
        let alive = true
        fetch('/kybernos-cloud/server', { headers: { accept: 'application/json' } }).then((r) => r.json().catch(() => null))
          .then((j) => { if (alive === true && j !== null && j.ok === true && j.server !== null && typeof j.server === 'object' && typeof j.server.console === 'string') planPair[1](j.server.console) })
          .catch(() => { /* no link: the plain button below asks the account menu */ })
        return () => { alive = false }
      }, [kind])
      const fire = (name, detail) => { try { window.dispatchEvent(new CustomEvent(name, detail === undefined ? undefined : { detail })) } catch (e) { /* no window events here */ } }
      const spaceId = props.space !== null && props.space !== undefined && typeof props.space.id === 'string' ? props.space.id : ''
      const btn = (id, label, onClick, primary) => h('button', { key: id, type: 'button', className: 'kba-btn' + (primary === true ? ' pri' : ''), 'data-kb': 'team-lock-' + id, onClick }, label)
      // Not delivered: the honest state is « Bientôt » with no button. A network or a plan problem, by contrast, keeps
      // its door out (retry, plans, servers) — that is the difference this branch makes.
      const soon = kind === 'server' || kind === 'absent'
      const acts = []
      if (soon === true) { /* no action at all: nothing to retry, no page to open */ } else if (kind === 'plan') acts.push(planPair[0] !== '' ? h('a', { key: 'plans', className: 'kba-btn pri', 'data-kb': 'team-lock-plans', href: planPair[0], target: '_blank', rel: 'noopener noreferrer', style: { textDecoration: 'none' } }, kbt('kbta.cta.plans')) : btn('plans', kbt('kbta.cta.plans'), () => fire('kybernos-cloud:plan', spaceId === '' ? undefined : { workspace_id: spaceId }), true))
      else if (kind === 'signin' || kind === 'reconnect') acts.push(btn('signin', kbt('kbta.cta.signin'), () => fire('kybernos-cloud:open'), true))
      else if (kind === 'personal') { acts.push(btn('create', kbt('kbta.cta.create'), () => fire('kybernos-cloud:open'), true)); acts.push(btn('join', kbt('kbta.cta.join'), () => fire('kybernos-cloud:open'))) }
      else acts.push(btn('retry', kbt('kbta.retry'), () => { if (typeof props.onRetry === 'function') props.onRetry() }, true))
      if ((kind === 'reconnect' || kind === 'other') && typeof props.onRetry === 'function') acts.push(btn('retry', kbt('kbta.retry'), () => props.onRetry()))
      const plan = kind === 'plan' && typeof props.plan === 'string' && props.plan !== '' ? kbtaT('kbta.lock.plan.yours', { plan: props.plan }) : ''
      return h('div', { className: 'kba-card kbta-lock', 'data-kb': 'team-locked', 'data-lock': soon === true ? 'soon' : kind, role: 'status' },
        kbtaIcon(kind === 'net' || kind === 'other' || kind === 'server' ? 'triangleAlert' : 'lock', 28),
        soon === true ? h('span', { className: 'kb8-soon', 'data-kb': 'team-soon' }, kbt('kbta.soon')) : null,
        h('div', { className: 'kbta-lock-t' }, soon === true ? kbt('kbta.lock.soon.t') : (known ? kbt('kbta.lock.' + kind + '.t') : kbt('kbta.lock.other.t'))),
        h('div', { className: 'kbta-lock-b' }, soon === true ? kbt('kbta.lock.soon.b') : (known ? plan + kbt('kbta.lock.' + kind + '.b') : kbtaT('kbta.lock.other.b', { code: props.detail === undefined || props.detail === '' ? '?' : props.detail }))),
        h('div', { className: 'kbta-lock-acts' }, acts))
    }

    // The drawer every sheet of the tab sits in: a title, a body that scrolls, a foot with the way out and the way on. Escape and a press outside close it (not while it is sending).
    const KbTaSheet = (props) => {
      const boxRef = React.useRef(null)
      const latest = React.useRef(props)
      latest.current = props
      React.useEffect(() => {
        let opener = null
        try { opener = document.activeElement } catch (e) { opener = null }
        try { if (boxRef.current !== null && typeof boxRef.current.focus === 'function') boxRef.current.focus() } catch (e) { /* focus */ }
        const onKey = (e) => {
          if (e === null || e === undefined) return
          if (e.key === 'Escape') { e.stopPropagation(); if (latest.current.busy !== true) latest.current.onClose(); return }
          if (e.key !== 'Tab' || boxRef.current === null) return
          const list = Array.from(boxRef.current.querySelectorAll('button,input,select,textarea,a[href]')).filter((x) => x.disabled !== true)
          if (list.length === 0) return
          const at = list.indexOf(document.activeElement)
          const to = at < 0 ? (e.shiftKey === true ? list.length - 1 : 0) : (at + (e.shiftKey === true ? -1 : 1) + list.length) % list.length
          if (at < 0 || (e.shiftKey !== true && at === list.length - 1) || (e.shiftKey === true && at === 0)) { e.preventDefault(); e.stopPropagation(); list[to].focus() }
        }
        document.addEventListener('keydown', onKey, true)
        return () => { document.removeEventListener('keydown', onKey, true); try { if (opener !== null && opener !== undefined && typeof opener.focus === 'function') opener.focus() } catch (e) { /* focus */ } }
      }, [])
      const f = props.footer
      const busy = props.busy === true
      return kbPortalDe(h('div', { className: 'kbta-scrim', 'data-kb': 'team-scrim', onMouseDown: (e) => { if (e !== null && e.target === e.currentTarget && busy !== true) props.onClose() } },
        h('div', { className: 'kbta-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': props.title, 'data-kb': 'team-sheet', 'data-sheet': props.kind, tabIndex: -1, ref: boxRef },
          h('div', { className: 'kbta-shead' },
            h('div', { className: 'kbta-sheadtxt' }, h('div', { className: 'kbta-stitle' }, props.title), props.sub !== undefined && props.sub !== '' ? h('div', { className: 'kbta-ssub' }, props.sub) : null),
            h('button', { type: 'button', className: 'kba-btn kbta-x', 'aria-label': kbt('kbta.sheet.close'), title: kbt('kbta.sheet.close'), 'data-kb': 'team-sheet-close', disabled: busy, onClick: props.onClose }, '✕')),
          h('div', { className: 'kbta-sbody' }, props.children),
          h('div', { className: 'kbta-sfoot' },
            f.note !== undefined && f.note !== '' ? h('span', { className: 'kbta-fnote', 'data-kb': 'team-sheet-note' }, f.note) : null,
            f.cancel !== false ? h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'team-sheet-cancel', disabled: busy, onClick: props.onClose }, kbt('kbta.cancel')) : null,
            h('button', { type: 'button', className: 'kba-btn pri', 'data-kb': 'team-sheet-go', disabled: f.disabled === true || busy, onClick: f.go }, f.label)))))
    }
    const kbtaLab = (text, extra) => h('div', Object.assign({ className: 'kbta-lab' }, extra === undefined ? null : extra), text)
    const kbtaKv = (rows) => h('div', { className: 'kbta-card' }, rows.map((r) => h('div', { key: r[0], className: 'kbta-kv' }, h('span', { className: 'kbta-k' }, r[0]), h('span', { className: 'kbta-v' }, r[1]))))
    const kbtaOpt = (props, on, content) => h('button', Object.assign({ type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', className: 'kbwr-opt' + (on ? ' on' : '') }, props), h('i', { className: 'kbwr-radio' + (on ? ' on' : '') }), content)
    const kbtaDiffBox = (diff) => (diff === null
      ? h('div', { className: 'kbta-card kbta-dim' }, kbt('kbta.r.toolong'))
      : h('div', { className: 'kbta-card kbta-diff', 'data-kb': 'team-diff' }, diff.map((l, i) => h('div', { key: i, className: 'kbta-dl ' + l.k, 'data-k': l.k }, (l.k === 'del' ? '− ' : (l.k === 'add' ? '+ ' : (l.k === 'gap' ? '' : '  '))) + l.t))))
    /** The lines that say what else changed than the prompt: the name, the time, the apps; then what stayed the same. */
    const kbtaChangeLines = (ch, v) => {
      const out = []
      if (ch.name) out.push(h('div', { key: 'n', className: 'kbta-chg' }, kbtaT('kbta.chg.name', { a: ch.was.name, b: ch.now.name })))
      if (ch.when) out.push(h('div', { key: 'w', className: 'kbta-chg' }, kbtaT('kbta.chg.when', { a: kbtaWhenLabel(ch.was.schedule), b: kbtaWhenLabel(ch.now.schedule) })))
      if (ch.added.length > 0) out.push(h('div', { key: 'a', className: 'kbta-chg' }, kbtaT('kbta.chg.add', { apps: ch.added.map(kbtaAppName).join(', ') })))
      if (ch.removed.length > 0) out.push(h('div', { key: 'r', className: 'kbta-chg' }, kbtaT('kbta.chg.del', { apps: ch.removed.map(kbtaAppName).join(', ') })))
      const same = ch.when !== true && ch.needs !== true ? 'both' : (ch.when !== true ? 'when' : (ch.needs !== true ? 'needs' : ''))
      if (same !== '') out.push(h('div', { key: 's', className: 'kbta-dimline' }, kbtaT('kbta.same.' + same, { v })))
      return out
    }

    // ── Propose: choose one of yours, see what the team will see, the dry run, a note, send
    const KbTaPropose = (props) => {
      const admin = props.admin === true
      const tasks = kbTasksList(props.tasks)
      const start = typeof props.taskId === 'string' && tasks.some((t) => t.id === props.taskId) ? props.taskId : ''
      const [pick, setPick] = React.useState(start)
      const [pack, setPack] = React.useState({ phase: 'idle' })
      const [desc, setDesc] = React.useState('')
      const [note, setNote] = React.useState('')
      const [check, setCheck] = React.useState({ phase: 'idle' })
      const [repack, setRepack] = React.useState(0)
      const [recheck, setRecheck] = React.useState(0)
      const [sending, setSending] = React.useState(false)
      const [err, setErr] = React.useState('')
      const [sent, setSent] = React.useState(false)
      // Where it goes (lot 8): the team (an admin approves) or Kybernos (checked, then the platform owner decides).
      const [dest, setDest] = React.useState('team')
      const [refusal, setRefusal] = React.useState(null)
      const toKyb = dest === 'kybernos'
      const alive = React.useRef(true)
      // The description is the host's sentence until the person writes their own; reading the automation again keeps what they wrote.
      const touched = React.useRef(false)
      React.useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
      // The host reads the automation and says what would travel; nothing leaves the computer here.
      React.useEffect(() => {
        if (pick === '') { setPack({ phase: 'idle' }); setCheck({ phase: 'idle' }); return undefined }
        let stop = false
        setPack({ phase: 'loading' }); setCheck({ phase: 'idle' }); setErr('')
        kbtaCall('POST', KBTA_LOCAL + 'team-pack', { id: pick }).then((j) => {
          if (stop || alive.current !== true) return
          if (j.ok === true && j.proposal !== null && typeof j.proposal === 'object') {
            setPack({ phase: 'ready', proposal: j.proposal, team: j.team !== undefined ? j.team : null })
            if (touched.current !== true) setDesc(kbtaStr(j.proposal.description).trim().slice(0, KBTA_LIMITS.description))
          } else setPack({ phase: 'bad', text: kbtaSay(j) })
        })
        return () => { stop = true }
      }, [pick, repack])
      // The dry run on the server: it validates and scans, and stores nothing. It runs again when the description or the note changes (both are scanned).
      React.useEffect(() => {
        if (pack.phase !== 'ready') return undefined
        if (kbtaDescriptionLen(desc) === 0) { setCheck({ phase: 'needdesc' }); return undefined }
        if (kbtaDescriptionOk(desc) !== true) { setCheck({ phase: 'toolong' }); return undefined }
        if (kbtaNoteOk(note) !== true) { setCheck({ phase: 'notetoolong' }); return undefined }
        let stop = false
        setCheck({ phase: 'running' })
        const timer = setTimeout(() => {
          kbtaCall('POST', KBTA_ROUTE + '/check', kbtaProposalBody(pack.proposal, desc, note)).then((j) => {
            if (stop || alive.current !== true) return
            if (j.ok === true) { setCheck({ phase: 'ok' }); return }
            const hit = kbtaScanHit(j)
            setCheck(hit !== null ? { phase: 'found', hit } : { phase: 'bad', text: kbtaSay(j) })
          })
        }, 350)
        return () => { stop = true; clearTimeout(timer) }
      }, [pack, desc, note, recheck])
      const send = async () => {
        if (sending === true || check.phase !== 'ok' || pack.phase !== 'ready') return
        setSending(true); setErr(''); setRefusal(null)
        try {
          const body = kbtaProposalBody(pack.proposal, desc, note)
          const j = toKyb
            ? await kbtaCall('POST', '/kybernos-cloud/sharing/send', { kind: 'automation', name: body.name, description: body.description, files: kbtaShareFiles(body) })
            : await kbtaCall('POST', KBTA_ROUTE + '/add', body)
          if (alive.current !== true) return
          if (j.error === 'share_refused') { setRefusal(j.check !== undefined ? j.check : null); setErr(kbt('kbta.e.share_refused')); return }
          if (j.ok === true) { setSent(true); if (toKyb !== true) props.onSent() } else {
            const hit = kbtaScanHit(j)
            if (hit !== null) setCheck({ phase: 'found', hit })
            else setErr(kbtaSay(j))
            if (j.error === 'duplicate' || j.error === 'team_full' || j.error === 'too_many_proposals') props.onSent()
          }
        } finally { if (alive.current === true) setSending(false) }
      }
      const team = props.team
      const title = toKyb ? kbt('kbta.p.title.kyb') : (admin ? kbtaT('kbta.p.title.admin', { team }) : kbtaT('kbta.p.title', { team }))
      if (sent === true && toKyb) {
        return h(KbTaSheet, { kind: 'propose', title, sub: pack.phase === 'ready' ? kbtaStr(pack.proposal.name) : '', onClose: props.onClose, busy: false,
          footer: { cancel: false, label: kbt('kbta.sent.btn'), go: props.onClose } },
        h('div', { className: 'kbta-done', 'data-kb': 'kyb-sent' }, kbtaIcon('check', 30), h('div', { className: 'kbta-done-t' }, kbt('kbta.sent.kyb.t')), h('div', { className: 'kbta-done-b' }, kbt('kbta.sent.kyb.b'))))
      }
      if (sent === true) {
        return h(KbTaSheet, { kind: 'propose', title, sub: pack.phase === 'ready' ? kbtaStr(pack.proposal.name) : '', onClose: props.onClose, busy: false,
          footer: { cancel: false, label: kbt(admin ? 'kbta.added.btn' : 'kbta.sent.btn'), go: props.onSeen } },
        h('div', { className: 'kbta-done', 'data-kb': 'team-sent' }, kbtaIcon('check', 30), h('div', { className: 'kbta-done-t' }, kbt(admin ? 'kbta.added.t' : 'kbta.sent.t')), h('div', { className: 'kbta-done-b' }, kbtaT(admin ? 'kbta.added.b' : 'kbta.sent.b', { team }))))
      }
      const mine = Array.isArray(props.mine) ? props.mine : []
      const options = tasks.map((t) => {
        const once = t.schedule !== null && typeof t.schedule === 'object' && t.schedule.mode === 'once'
        const key = t.team !== null && t.team !== undefined && typeof t.team === 'object' && typeof t.team.key === 'string' ? t.team.key : kbtaKeyOf(t.name)
        const rows = mine.filter((r) => r.key === key)
        const live = rows.find((r) => r.status === 'approved')
        const waiting = rows.find((r) => r.status === 'proposed')
        const chip = live !== undefined ? kbtaChip('ok', kbtaT('kbta.p.shared', { v: kbtaVer(live) })) : (waiting !== undefined ? kbtaChip('warn', kbt('kbta.st.proposed')) : null)
        return kbtaOpt({ key: t.id, disabled: once, 'data-kb': 'tp-pick', 'data-id': t.id, onClick: () => { if (once !== true && t.id !== pick) { touched.current = false; setPick(t.id) } } }, pick === t.id,
          [h('span', { key: 'tx', className: 'kbwr-optt' }, h('span', { className: 'kbwr-optn' }, t.name || t.id), h('span', { className: 'kbwr-d' }, once ? kbt('kbta.p.once') : kbScheduleLabel(t, true))), chip === null ? null : h('span', { key: 'ch' }, chip)])
      })
      const d = pack.phase === 'ready' ? pack.proposal : null
      const descLen = kbtaDescriptionLen(desc)
      const noteLen = kbtaNoteLen(note)
      let ckBody = null
      if (check.phase === 'running') ckBody = h('div', { className: 'kbwr-card', 'data-kb': 'tp-check', 'data-state': 'running' }, h('i', { className: 'kbwr-dot spin' }), h('span', null, kbt('kbta.ck.running')))
      else if (check.phase === 'ok') ckBody = h('div', { className: 'kbwr-card', 'data-kb': 'tp-check', 'data-state': 'ok' }, kbtaChip('ok', kbt('kbta.ck.ok')), h('span', null, kbt('kbta.ck.ok.t')))
      else if (check.phase === 'needdesc') ckBody = h('div', { className: 'kbwr-card', 'data-kb': 'tp-check', 'data-state': 'needdesc' }, h('span', null, kbt('kbta.ck.needdesc')))
      else if (check.phase === 'toolong') ckBody = h('div', { className: 'kbwr-card kbwr-err', role: 'alert', 'data-kb': 'tp-check', 'data-state': 'toolong' }, h('span', null, kbtaT('kbta.ck.toolong', { max: KBTA_LIMITS.description })))
      else if (check.phase === 'notetoolong') ckBody = h('div', { className: 'kbwr-card kbwr-err', role: 'alert', 'data-kb': 'tp-check', 'data-state': 'notetoolong' }, h('span', null, kbtaT('kbta.p.note.toolong', { max: KBTA_LIMITS.note })))
      else if (check.phase === 'bad') ckBody = h('div', { className: 'kbwr-card kbwr-err', role: 'alert', 'data-kb': 'tp-check', 'data-state': 'bad' }, h('div', { className: 'kbta-grow' }, kbtaT('kbta.ck.failed', { why: check.text })), h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'tp-recheck', onClick: () => setRecheck((n) => n + 1) }, kbt('kbta.retry')))
      else if (check.phase === 'found') {
        const hit = check.hit
        const field = hit.field
        ckBody = h('div', { className: 'kbwr-card kbwr-err kbta-found', role: 'alert', 'data-kb': 'tp-check', 'data-state': 'found', 'data-field': field },
          h('div', { className: 'kbta-grow' },
            h('div', { className: 'kbta-foundhead' }, kbtaChip('err', kbt('kbta.ck.found')), h('b', null, field === 'prompt' ? kbtaT('kbta.ck.line', { n: hit.line === null ? '?' : hit.line }) : kbt('kbta.ck.' + (field === 'description' ? 'desc' : field)))),
            field === 'prompt' && hit.line !== null && d !== null ? h('div', { className: 'kbta-mono kbta-excerpt', 'data-kb': 'tp-excerpt' }, kbtaMask(kbtaLineOf(d.prompt, hit.line))) : null,
            h('div', { className: 'kbwr-d' }, kbt(field === 'prompt' ? 'kbta.ck.fix' : 'kbta.ck.fix.field'))),
          h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'tp-recheck', onClick: () => setRepack((n) => n + 1) }, kbt('kbta.ck.again')))
      }
      const canSend = pack.phase === 'ready' && check.phase === 'ok' && sending !== true
      return h(KbTaSheet, { kind: 'propose', title, sub: kbt(toKyb ? 'kbta.p.sub.kyb' : (admin ? 'kbta.p.sub.admin' : 'kbta.p.sub')), onClose: props.onClose, busy: sending,
        footer: { cancel: true, label: sending ? kbt('kbta.p.sending') : kbt(toKyb ? 'kbta.p.send.kyb' : (admin ? 'kbta.p.send.admin' : 'kbta.p.send')), disabled: canSend !== true, go: send } },
      kbtaLab(kbt('kbta.dest')),
      h('div', { className: 'kbwr-opts', role: 'radiogroup', 'aria-label': kbt('kbta.dest') },
        kbtaOpt({ key: 'team', 'data-kb': 'share-dest-team', onClick: () => { setDest('team'); setErr(''); setRefusal(null) } }, dest === 'team', [h('span', { key: 't', className: 'kbwr-optt' }, h('span', { className: 'kbwr-optn' }, kbtaT('kbta.dest.team', { team })))]),
        kbtaOpt({ key: 'kyb', 'data-kb': 'share-dest-kybernos', onClick: () => { setDest('kybernos'); setErr(''); setRefusal(null) } }, dest === 'kybernos', [h('span', { key: 't', className: 'kbwr-optt' }, h('span', { className: 'kbwr-optn' }, kbt('kbta.dest.kyb')))])),
      kbtaLab(kbt('kbta.p.s1')),
      tasks.length === 0
        ? h('div', { className: 'kbwr-card', 'data-kb': 'tp-none' }, kbt('kbta.p.none'))
        : h('div', { className: 'kbwr-opts kbta-picks', role: 'radiogroup', 'aria-label': kbt('kbta.p.s1') }, options),
      pick === '' && typeof props.goneName === 'string' && props.goneName !== '' ? h('div', { className: 'kbwr-card kbwr-warn', 'data-kb': 'tp-gone' }, kbtaT('kbta.p.gone', { name: props.goneName })) : null,
      pack.phase === 'loading' ? h('div', { className: 'kbta-dimline', 'data-kb': 'tp-reading' }, kbt('kbta.p.reading')) : null,
      pack.phase === 'bad' ? h('div', { className: 'kbwr-card kbwr-err', role: 'alert', 'data-kb': 'tp-bad' }, pack.text) : null,
      d === null ? null : [
        kbtaLab(kbtaT('kbta.p.s2', { team }), { key: 'l2' }),
        h('div', { key: 'c2' }, kbtaKv([
          [kbt('kbta.kv.name'), h('b', { key: 'n' }, kbtaStr(d.name))],
          [kbt('kbta.kv.when'), [kbtaWhenLabel(d.schedule) + ' ', h('span', { key: 'z', className: 'kbta-dim' }, kbt('kbta.p.zone'))]],
          [kbt('kbta.kv.needs'), h('span', { key: 'nd', className: 'kbta-chips' }, kbtaNeedChips(kbtaNeeds(d.needs), null), h('span', { className: 'kbta-dim kbta-small' }, kbt('kbta.p.appnames')))],
          [kbt('kbta.kv.prompt'), h('div', { key: 'p', className: 'kbta-mono kbta-promptbox', 'data-kb': 'tp-prompt' }, kbtaStr(d.prompt).trim())]])),
        h('div', { key: 'dd', className: 'kbta-field' },
          h('label', { htmlFor: 'kbta-desc', className: 'kbta-lab2' }, kbt('kbta.p.desc')),
          h('textarea', { id: 'kbta-desc', className: 'kbta-input', rows: 2, value: desc, 'data-kb': 'tp-desc', 'aria-describedby': 'kbta-desc-hint', onChange: (e) => { touched.current = true; setDesc(e.target.value) } }),
          h('div', { className: 'kbta-fieldfoot' }, h('span', { id: 'kbta-desc-hint', className: 'kbwr-d' }, kbt('kbta.p.desc.hint')), h('span', { className: 'kbta-count' + (descLen > KBTA_LIMITS.description ? ' over' : ''), 'data-kb': 'tp-desc-count' }, kbtaT('kbta.p.desc.count', { n: descLen, max: KBTA_LIMITS.description })))),
        kbtaLab(kbt('kbta.p.never'), { key: 'l3' }),
        h('div', { key: 'nv', className: 'kbta-never' }, [1, 2, 3, 4, 5].map((i) => h('div', { key: i, className: 'kbta-neverrow' }, kbtaIcon('lock', 13), kbt('kbta.never.' + i)))),
        kbtaLab(kbt('kbta.p.check'), { key: 'l4' }),
        h('div', { key: 'ck' }, ckBody),
        h('div', { key: 'nt', className: 'kbta-field' },
          h('label', { htmlFor: 'kbta-note', className: 'kbta-lab2' }, kbt(admin ? 'kbta.p.note.admin' : 'kbta.p.note')),
          h('textarea', { id: 'kbta-note', className: 'kbta-input', rows: 3, value: note, placeholder: kbt('kbta.p.note.ph'), 'data-kb': 'tp-note', onChange: (e) => setNote(e.target.value) }),
          noteLen > 0 ? h('div', { className: 'kbta-fieldfoot' }, h('span', null), h('span', { className: 'kbta-count' + (noteLen > KBTA_LIMITS.note ? ' over' : ''), 'data-kb': 'tp-note-count' }, kbtaT('kbta.p.note.count', { n: noteLen, max: KBTA_LIMITS.note }))) : null)],
      err !== '' ? h('div', { className: 'kbwr-card kbwr-err', role: 'alert', 'data-kb': 'tp-error' }, err) : null,
      refusal !== null ? kbtaCheckCard(refusal, 'refusal') : null)
    }

    // ── Review (owners and admins): what is proposed, what changed, approve or refuse with a reason ──
    const KbTaReview = (props) => {
      const row = props.item
      const [st, setSt] = React.useState({ phase: 'loading' })
      const [tab, setTab] = React.useState('details')
      const [decision, setDecision] = React.useState('approve')
      const [reason, setReason] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [err, setErr] = React.useState('')
      const alive = React.useRef(true)
      React.useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
      React.useEffect(() => {
        let stop = false
        setSt({ phase: 'loading' })
        const base = row.replaces !== null && row.replaces !== undefined ? kbtaCall('GET', KBTA_ROUTE + '/item?id=' + encodeURIComponent(row.replaces)) : Promise.resolve(null)
        Promise.all([kbtaCall('GET', KBTA_ROUTE + '/item?id=' + encodeURIComponent(row.id)), base]).then(([a, b]) => {
          if (stop || alive.current !== true) return
          const cur = kbtaItemOf(a)
          if (cur === null) { setSt({ phase: 'error', text: kbtaSay(a) }); return }
          setSt({ phase: 'ready', cur, prev: b === null ? null : kbtaItemOf(b), isUpdate: row.replaces !== null && row.replaces !== undefined })
        })
        return () => { stop = true }
      }, [row.id])
      const refuse = decision === 'refuse'
      const reasonLen = reason.trim().length
      const reasonOk = refuse !== true || (reasonLen >= 1 && reasonLen <= KBTA_LIMITS.reason)
      const go = async () => {
        if (busy === true || st.phase !== 'ready' || reasonOk !== true) return
        setBusy(true); setErr('')
        try {
          const body = { id: row.id, decision: refuse ? 'reject' : 'approve' }
          if (refuse) body.note = reason.trim()
          const j = await kbtaCall('POST', KBTA_ROUTE + '/review', body)
          if (alive.current !== true) return
          if (j.ok === true) props.onDone(kbtaT(refuse ? 'kbta.n.refused' : 'kbta.n.approved', { name: row.name }))
          else if (j.error === 'not_pending' || j.error === 'not_found') props.onDone(kbtaSay(j))
          else setErr(kbtaSay(j))
        } finally { if (alive.current === true) setBusy(false) }
      }
      const sub = kbtaT('kbta.r.sub', { by: kbtaWho(row.proposedBy), when: kbtaAgo(row.proposedAt), kind: kbtaKindOf(row, props.approved) })
      const footer = { cancel: true, label: refuse ? kbt('kbta.r.go.refuse') : kbt('kbta.r.go.approve'), disabled: st.phase !== 'ready' || reasonOk !== true, go, note: refuse && reasonLen === 0 ? kbt('kbta.r.reason.need') : (refuse && reasonOk !== true ? kbtaT('kbta.r.reason.toolong', { max: KBTA_LIMITS.reason }) : '') }
      const shell = (kids) => h(KbTaSheet, { kind: 'review', title: kbtaT('kbta.r.title', { name: row.name }), sub, onClose: props.onClose, busy, footer }, kids)
      if (st.phase === 'loading') return shell(h('div', { className: 'kbta-dimline', 'data-kb': 'tr-loading' }, kbt('kbta.loading.one')))
      if (st.phase === 'error') return shell(h('div', { className: 'kbwr-card kbwr-err', role: 'alert', 'data-kb': 'tr-error' }, st.text))
      const cur = st.cur
      const changes = st.prev !== null ? kbtaChanges(st.prev, cur) : null
      if (changes !== null) { changes.was = st.prev; changes.now = cur }
      const showChanges = changes !== null && tab === 'changes'
      const prevV = st.prev !== null ? kbtaVer(st.prev) : ''
      const tabBtn = (id, label) => h('button', { key: id, type: 'button', role: 'tab', 'aria-selected': (tab === id || (id === 'details' && showChanges !== true && tab === 'changes')) ? 'true' : 'false', className: tab === id ? 'on' : '', 'data-kb': 'tr-tab-' + id, onClick: () => setTab(id) }, label)
      const approveHint = st.isUpdate === true
        ? (prevV !== '' ? kbtaT('kbta.r.approve.upd', { old: prevV }) : kbt('kbta.r.approve.upd.plain'))
        : (cur.revision !== null ? kbtaT('kbta.r.approve.new.v', { v: kbtaVer(cur) }) : kbt('kbta.r.approve.new'))
      return shell([
        changes !== null ? h('div', { key: 'tabs', className: 'kba-sub kbta-tabs', role: 'tablist' }, tabBtn('details', kbt('kbta.r.details')), tabBtn('changes', kbtaT('kbta.r.changes', { v: prevV }))) : null,
        st.isUpdate === true && st.prev === null ? h('div', { key: 'nb', className: 'kbwr-card kbwr-warn', 'data-kb': 'tr-nobase' }, kbt('kbta.r.nobase')) : null,
        showChanges !== true ? [
          kbtaLab(kbt('kbta.r.proposed'), { key: 'l1' }),
          h('div', { key: 'c1' }, kbtaKv([
            [kbt('kbta.kv.when'), kbtaWhenLabel(cur.schedule)],
            [kbt('kbta.kv.needs'), h('span', { key: 'n', className: 'kbta-chips' }, kbtaNeedChips(cur.needs, props.conn))],
            [kbt('kbta.kv.prompt'), h('div', { key: 'p', className: 'kbta-mono kbta-promptbox', 'data-kb': 'tr-prompt' }, cur.prompt === null ? '' : cur.prompt)]])),
          row.note !== null && row.note !== '' ? [kbtaLab(kbt('kbta.r.note'), { key: 'ln' }), h('div', { key: 'cn', className: 'kbta-card', 'data-kb': 'tr-note' }, row.note)] : null,
          kbtaLab(kbt('kbta.r.check'), { key: 'l2' }),
          // « Checked » only over text that can be read in full: with an invisible or direction-changing character in it the sheet says so instead (same card as a secret found).
          cur.hidden === true || row.hidden === true
            ? h('div', { key: 'c2', className: 'kbwr-card kbwr-err', role: 'alert', 'data-kb': 'tr-hidden' }, kbtaChip('err', kbt('kbta.r.hidden')), h('span', null, kbt('kbta.r.hidden.t')))
            : h('div', { key: 'c2', className: 'kbwr-card' }, kbtaChip('ok', kbt('kbta.ck.ok')), h('span', null, kbt('kbta.r.checked.t'))),
          kbtaCheckCard(cur.check || row.check, 'c3')
        ] : [
          kbtaLab(kbt('kbta.r.diff'), { key: 'l1' }),
          cur.prompt !== null && changes.prompt ? h('div', { key: 'd' }, kbtaDiffBox(changes.diff)) : h('div', { key: 'd', className: 'kbta-dimline' }, kbtaT('kbta.r.nopromptchange', { v: prevV })),
          h('div', { key: 'cl', className: 'kbta-chglist' }, kbtaChangeLines(changes, prevV))
        ],
        kbtaLab(kbt('kbta.r.get'), { key: 'lg' }),
        h('div', { key: 'cg', className: 'kbta-card kbta-dim' }, kbt('kbta.r.get.b')),
        kbtaLab(kbt('kbta.r.decision'), { key: 'ld' }),
        h('div', { key: 'dec', className: 'kbwr-opts', role: 'radiogroup', 'aria-label': kbt('kbta.r.decision') },
          kbtaOpt({ 'data-kb': 'tr-approve', onClick: () => setDecision('approve') }, refuse !== true, h('span', { className: 'kbwr-optt' }, h('span', { className: 'kbwr-optn' }, kbt('kbta.r.approve')), h('span', { className: 'kbwr-d' }, approveHint))),
          kbtaOpt({ 'data-kb': 'tr-refuse', onClick: () => setDecision('refuse') }, refuse, h('span', { className: 'kbwr-optt' }, h('span', { className: 'kbwr-optn' }, kbt('kbta.r.refuse')), h('span', { className: 'kbwr-d' }, kbt('kbta.r.refuse.hint'))))),
        refuse ? h('div', { key: 'rs', className: 'kbta-field' },
          h('label', { htmlFor: 'kbta-reason', className: 'kbta-lab2' }, kbt('kbta.r.reason')),
          h('textarea', { id: 'kbta-reason', className: 'kbta-input', rows: 3, value: reason, placeholder: kbt('kbta.r.reason.ph'), 'data-kb': 'tr-reason', onChange: (e) => setReason(e.target.value) })) : null,
        err !== '' ? h('div', { key: 'er', className: 'kbwr-card kbwr-err', role: 'alert', 'data-kb': 'tr-fail' }, err) : null
      ])
    }

    // ── Install: where it runs, how it asks, the switch; the copy is paused and belongs to the person ──
    const KbTaInstall = (props) => {
      const row = props.item
      const [st, setSt] = React.useState({ phase: 'loading' })
      const [where, setWhere] = React.useState('local')
      const [pickId, setPickId] = React.useState('')
      const [approvals, setApprovals] = React.useState('ask')
      const [turnOn, setTurnOn] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const [err, setErr] = React.useState('')
      const [done, setDone] = React.useState(null)
      const [freq, setFreq] = React.useState(null)
      const [again, setAgain] = React.useState(0)
      const alive = React.useRef(true)
      React.useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
      React.useEffect(() => {
        let stop = false
        setSt({ phase: 'loading' })
        kbtaCall('GET', KBTA_ROUTE + '/item?id=' + encodeURIComponent(row.id)).then((j) => {
          if (stop || alive.current !== true) return
          const def = kbtaItemOf(j)
          setSt(def === null ? { phase: 'error', text: kbtaSay(j) } : { phase: 'ready', def })
        })
        return () => { stop = true }
      }, [row.id, again])
      const def = st.phase === 'ready' ? st.def : null
      const needs = def !== null ? def.needs : row.needs
      // Which apps are connected is this page's knowledge (the Connectors state), not the host's: the host turns it on whenever it is asked to.
      const tu = kbtaTurnOn(needs, props.conn)
      const missing = tu.missing
      const hasMissing = missing.length > 0
      const names = (list) => list.map(kbtaAppName).join(kbt('kbta.i.and'))
      // The cloud computer: only what the page's own « Where it runs » tab allows. Otherwise the choice is off and says why.
      const computers = Array.isArray(props.computers) ? props.computers : []
      const needAsk = approvals !== 'auto'
      const block = def === null ? 'none' : kbwBlock({ schedule: kbtaSchedule(def.schedule), approvals }, computers, props.connected)
      const candidates = computers.filter((c) => needAsk !== true || kbwCanAsk(c) === true)
      const chosenId = pickId !== '' && candidates.some((c) => c.id === pickId) ? pickId : kbwDefaultPick(computers, needAsk)
      const target = computers.find((c) => c.id === chosenId)
      const cloudOk = block === null && target !== undefined
      const place = where === 'cloud' && cloudOk ? 'cloud' : 'local'
      const wantOn = turnOn === true && tu.allowed
      const run = async (confirmFrequent) => {
        if (busy === true || def === null) return
        setBusy(true); setErr(''); setFreq(null)
        try {
          const j = await kbtaCall('POST', KBTA_LOCAL + 'team-install', kbtaInstallBody(def, props.sum.workspaceId, approvals, place === 'cloud' ? false : wantOn, confirmFrequent))
          if (alive.current !== true) return
          if (kbtaIsFrequent(j)) { setFreq({ every: Number.isFinite(j.everyMinutes) ? j.everyMinutes : null }); return }
          if (j.ok !== true) { setErr(kbtaSay(j)); if (j.error === 'already_installed') props.onInstalled(); return }
          let cloudErr = ''
          if (place === 'cloud') {
            const like = { id: j.taskId, name: def.name, prompt: def.prompt, schedule: Object.assign({}, kbtaSchedule(def.schedule), { tz: kbMachineTz() }), approvals, needs: def.needs }
            let receipt = null
            const linked = await props.link(j.taskId, { computerId: target.id, name: target.name }, value => { receipt = value })
            if (linked !== true) cloudErr = kbwErrText('refused')
            else {
              const r = await kbwPost(target.id, [{ op: 'put', ref: j.taskId, task: kbwDefinition(like, wantOn) }])
              if (kbwUncertain(r)) cloudErr = kbwErrText('publication_uncertain')
              else if (r.ok !== true) {
                const restored = await kbwRollback(j.taskId, receipt, () => props.link(j.taskId, null))
                cloudErr = kbwErrText(restored ? r.error : 'removal_pending')
              }
            }
          }
          if (alive.current !== true) return
          setDone({ active: place === 'cloud' ? (cloudErr === '' && wantOn) : j.active === true, missing: Array.isArray(j.missingApps) ? j.missingApps.filter((x) => typeof x === 'string') : [], place: place === 'cloud' && cloudErr === '' ? 'cloud' : 'local', cloudErr })
          props.onInstalled()
        } finally { if (alive.current === true) setBusy(false) }
      }
      const title = kbtaT('kbta.i.title', { name: row.name })
      const sub = row.reviewedBy !== null && row.reviewedBy !== '' ? kbtaT('kbta.i.sub', { v: kbtaVer(row), by: kbtaWho(row.proposedBy), rev: row.reviewedBy }) : kbtaT('kbta.i.sub.norev', { v: kbtaVer(row), by: kbtaWho(row.proposedBy) })
      if (done !== null) {
        const gaps = done.missing.length > 0 ? done.missing : (done.active === true ? [] : missing)
        const when = def === null ? '' : kbtaLowerFirst(kbtaWhenLabel(def.schedule))
        return h(KbTaSheet, { kind: 'install', title, sub: kbtaVer(row), onClose: props.onClose, busy: false, footer: { cancel: false, label: kbt('kbta.i.done.btn'), go: props.onOpenYours } },
          h('div', { className: 'kbta-done', 'data-kb': 'team-installed', 'data-active': done.active ? 'true' : 'false' },
            kbtaIcon('check', 30),
            h('div', { className: 'kbta-done-t' }, kbt(done.active ? 'kbta.i.done.on.t' : 'kbta.i.done.off.t')),
            h('div', { className: 'kbta-done-b' }, done.active
              ? kbtaT('kbta.i.done.on.b', { when, where: kbt(done.place === 'cloud' ? 'kbta.i.where.cloud' : 'kbta.i.where.local') })
              : kbtaT('kbta.i.done.off.b', { after: gaps.length > 0 ? kbtaT('kbta.i.done.after', { apps: names(gaps) }) : '' })),
            done.cloudErr !== '' ? h('div', { className: 'kbwr-card kbwr-warn', role: 'alert', 'data-kb': 'ti-cloud-error' }, kbtaT('kbta.i.done.cloud.err', { why: done.cloudErr })) : null))
      }
      const footer = { cancel: true, label: busy ? kbt('kbta.i.going') : kbt(wantOn ? 'kbta.i.go.on' : 'kbta.i.go'), disabled: def === null || props.hostReady !== true, go: () => run(false) }
      const shell = (kids) => h(KbTaSheet, { kind: 'install', title, sub, onClose: props.onClose, busy, footer }, kids)
      if (st.phase === 'loading') return shell(h('div', { className: 'kbta-dimline', 'data-kb': 'ti-loading' }, kbt('kbta.loading.one')))
      if (st.phase === 'error') return shell([h('div', { key: 'e', className: 'kbwr-card kbwr-err', role: 'alert', 'data-kb': 'ti-error' }, st.text), h('div', { key: 'r' }, h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'ti-retry', onClick: () => setAgain((n) => n + 1) }, kbt('kbta.retry')))])
      const askOpt = (id, label, hint, rec) => kbtaOpt({ key: id, 'data-kb': id === 'ask' ? 'ti-ask' : 'ti-allow', onClick: () => setApprovals(id) }, approvals === id,
        h('span', { className: 'kbwr-optt' }, h('span', { className: 'kbwr-optn' }, label, rec === true ? kbtaChip('', kbt('kbta.i.recommended')) : null), h('span', { className: 'kbwr-d' }, hint)))
      const whereHint = place === 'cloud' ? kbtaT(target.state === 'awake' ? 'kbta.i.hint.awake' : 'kbta.i.hint.asleep', { name: target.name }) : kbt('kbta.i.hint.local')
      return shell([
        kbtaLab(kbt('kbta.i.what'), { key: 'l1' }),
        h('div', { key: 'c1', className: 'kbta-card', 'data-kb': 'ti-what' }, def.description),
        kbtaLab(kbt('kbta.i.copy'), { key: 'l2' }),
        h('div', { key: 'c2' }, kbtaKv([
          [kbt('kbta.kv.when'), [kbtaWhenLabel(def.schedule) + ' ', h('span', { key: 'z', className: 'kbta-dim' }, kbtaT('kbta.i.zone', { tz: kbMachineTz() }))]],
          [kbt('kbta.kv.needs'), h('span', { key: 'n', className: 'kbta-chips' }, kbtaNeedChips(needs, props.conn))],
          hasMissing ? [' ', h('span', { key: 'm', className: 'kbta-dim', 'data-kb': 'ti-missing' }, kbtaT(missing.length === 1 ? 'kbta.i.missing.one' : 'kbta.i.missing.many', { apps: names(missing) }) + ' ',
            h('button', { key: 'cb', type: 'button', className: 'kba-btn kbta-sm', 'data-kb': 'ti-connect', onClick: () => { props.onClose(); kbOpenSettingsPage(['kybernos-composio', 'connectors']) } }, kbtaT('kbta.i.connect', { app: kbtaAppName(missing[0]) })))] : null].filter((r) => r !== null))),
        kbtaLab(kbt('kbta.i.where'), { key: 'l3' }),
        h('div', { key: 'sg', className: 'kbwr-seg', role: 'group', 'aria-label': kbt('kbta.i.where') },
          h('button', { type: 'button', 'data-kb': 'ti-where-local', 'aria-pressed': place === 'local' ? 'true' : 'false', onClick: () => setWhere('local') }, kbtaIcon('monitor'), kbt('kbta.i.local')),
          h('button', { type: 'button', 'data-kb': 'ti-where-cloud', 'aria-pressed': place === 'cloud' ? 'true' : 'false', disabled: cloudOk !== true, title: cloudOk !== true && block !== null ? kbt('kbwr.block.' + block) : undefined, onClick: () => setWhere('cloud') }, kbtaIcon('cloud'), target === undefined ? kbt('kbwr.cloud') : kbtaT('kbta.i.cloud', { name: target.name }))),
        candidates.length > 1 && cloudOk && place === 'cloud'
          ? h('select', { key: 'sel', className: 'kbta-input kbta-select', 'aria-label': kbt('kbwr.cloud'), 'data-kb': 'ti-computer', value: chosenId === null ? '' : chosenId, onChange: (e) => setPickId(e.target.value) }, candidates.map((c) => h('option', { key: c.id, value: c.id }, c.name)))
          : null,
        h('div', { key: 'wh', className: 'kbwr-d kbta-whyline', 'data-kb': 'ti-where-hint' }, cloudOk !== true && block !== null ? kbt('kbwr.block.' + block) : whereHint),
        place === 'cloud' ? h('div', { key: 'local-rules', className: 'kbwr-d' }, kbt('kbwr.localRules')) : null,
        kbtaLab(kbt('kbta.i.asks'), { key: 'l4' }),
        h('div', { key: 'ak', className: 'kbwr-opts', role: 'radiogroup', 'aria-label': kbt('kbta.i.asks') },
          askOpt('ask', kbt('kbta.i.ask'), kbt('kbta.i.ask.b'), true),
          askOpt('auto', kbt('kbta.i.allow'), kbt('kbta.i.allow.b'), false)),
        h('div', { key: 'sw', className: 'kbta-switchrow' },
          h('span', { className: 'kbta-grow' }, h('span', { className: 'kbta-swt' }, kbt('kbta.i.turnon')), h('span', { className: 'kbwr-d', 'data-kb': 'ti-turnon-hint' }, hasMissing ? kbtaT('kbta.i.turnon.missing', { apps: names(missing) }) : (tu.known ? kbt('kbta.i.turnon.hint') : kbt('kbta.i.turnon.unknown')))),
          h('button', { type: 'button', role: 'switch', 'aria-checked': wantOn ? 'true' : 'false', 'aria-label': kbt('kbta.i.turnon'), 'data-kb': 'ti-turnon', className: 'kba-toggle kbta-toggle' + (wantOn ? ' on' : ''), disabled: tu.allowed !== true, onClick: () => setTurnOn(!turnOn) }, h('span', { className: 'kba-toggle-knob' }))),
        freq !== null ? h('div', { key: 'fq', className: 'kbwr-card kbwr-warn kbta-freq', role: 'alert', 'data-kb': 'ti-frequent' },
          h('div', { className: 'kbta-grow' }, h('b', null, kbt('kbta.freq.t')), h('div', { className: 'kbwr-d' }, kbt('tasks.err.frequent') + (freq.every === null ? '' : ' ' + (freq.every === 1 ? kbt('kbta.freq.every1') : kbtaT('kbta.freq.every', { n: freq.every }))))),
          h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'ti-frequent-yes', disabled: busy, onClick: () => run(true) }, kbt('kbta.freq.install'))) : null,
        props.hostReady !== true ? h('div', { key: 'ho', className: 'kbwr-card kbwr-warn', role: 'alert', 'data-kb': 'ti-host' }, kbt('kbta.host.old')) : null,
        err !== '' ? h('div', { key: 'er', className: 'kbwr-card kbwr-err', role: 'alert', 'data-kb': 'ti-fail' }, err) : null
      ])
    }

    // ── Update: what changed since the version installed, and what happens to a copy the person edited ──
    const KbTaUpdate = (props) => {
      const row = props.item
      const copy = props.copy
      const task = kbTasksList(props.tasks).find((t) => t.id === copy.taskId) || null
      const edited = copy.edited === true
      const [st, setSt] = React.useState({ phase: 'loading' })
      const [mode, setMode] = React.useState(kbtaUpdateStart(edited))
      const [busy, setBusy] = React.useState(false)
      const [err, setErr] = React.useState('')
      const [freq, setFreq] = React.useState(null)
      const [again, setAgain] = React.useState(0)
      const alive = React.useRef(true)
      React.useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
      React.useEffect(() => {
        let stop = false
        setSt({ phase: 'loading' })
        kbtaCall('GET', KBTA_ROUTE + '/item?id=' + encodeURIComponent(row.id)).then((j) => {
          if (stop || alive.current !== true) return
          const def = kbtaItemOf(j)
          setSt(def === null ? { phase: 'error', text: kbtaSay(j) } : { phase: 'ready', def })
        })
        return () => { stop = true }
      }, [row.id, again])
      const oldV = kbtaVer(copy) !== '' ? kbtaVer(copy) : '#' + kbtaStr(copy.version).slice(0, 7)
      const newV = kbtaVer(row)
      const baseOf = copy.base !== null && typeof copy.base === 'object' ? copy.base : (task !== null && task.team !== null && typeof task.team === 'object' && task.team.base !== null && typeof task.team.base === 'object' ? task.team.base : null)
      const effective = edited ? mode : 'replace'
      const go = async (confirmFrequent) => {
        if (busy === true || st.phase !== 'ready') return
        // Keeping the copy changes nothing: there is nothing to ask the host.
        if (effective === 'keep') { props.onDone(kbtaT('kbta.n.kept', { name: row.name })); return }
        setBusy(true); setErr(''); setFreq(null)
        try {
          const j = await kbtaCall('POST', KBTA_LOCAL + 'team-update', kbtaUpdateBody(copy.taskId, st.def, effective, confirmFrequent))
          if (alive.current !== true) return
          if (kbtaIsFrequent(j)) { setFreq({ every: Number.isFinite(j.everyMinutes) ? j.everyMinutes : null }); return }
          if (j.ok === true) props.onDone(kbtaT(effective === 'both' ? 'kbta.n.updated.both' : 'kbta.n.updated', { name: row.name, v: newV }))
          else {
            setErr(kbtaSay(j))
            // The host knows better than the page whether the copy was edited: the list is read again.
            if (j.error === 'not_edited' || j.error === 'not_a_team_copy' || j.error === 'key_mismatch') props.onStale()
          }
        } finally { if (alive.current === true) setBusy(false) }
      }
      const label = busy ? kbt('kbta.u.going') : (edited ? (mode === 'keep' ? kbt('kbta.u.go.keep') : (mode === 'both' ? kbt('kbta.u.go.both') : kbtaT('kbta.u.go.replace', { new: newV }))) : kbtaT('kbta.u.go.clean', { new: newV }))
      const sub = row.reviewedBy !== null && row.reviewedBy !== '' ? kbtaT('kbta.u.sub', { old: oldV, new: newV, when: kbtaAgo(row.reviewedAt), by: row.reviewedBy }) : kbtaT('kbta.u.sub.noby', { old: oldV, new: newV, when: kbtaAgo(row.reviewedAt) })
      const shell = (kids) => h(KbTaSheet, { kind: 'update', title: kbtaT('kbta.u.title', { name: row.name }), sub, onClose: props.onClose, busy, footer: { cancel: true, label, disabled: st.phase !== 'ready' || (props.hostReady !== true && effective !== 'keep'), go: () => go(false) } }, kids)
      if (st.phase === 'loading') return shell(h('div', { className: 'kbta-dimline', 'data-kb': 'tu-loading' }, kbt('kbta.loading.one')))
      if (st.phase === 'error') return shell([h('div', { key: 'e', className: 'kbwr-card kbwr-err', role: 'alert', 'data-kb': 'tu-error' }, st.text), h('div', { key: 'r' }, h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'tu-retry', onClick: () => setAgain((n) => n + 1) }, kbt('kbta.retry')))])
      const changes = baseOf !== null ? Object.assign(kbtaChanges(baseOf, st.def), { was: baseOf, now: st.def }) : null
      const opt = (id, label2, hint) => kbtaOpt({ key: id, 'data-kb': 'tu-' + id, onClick: () => setMode(id) }, mode === id, h('span', { className: 'kbwr-optt' }, h('span', { className: 'kbwr-optn' }, label2), h('span', { className: 'kbwr-d' }, hint)))
      return shell([
        edited ? h('div', { key: 'ed', className: 'kbwr-card kbwr-warn', role: 'alert', 'data-kb': 'tu-edited' }, kbtaChip('warn', kbt('kbta.u.edited')), h('span', null, kbt('kbta.u.edited.b'))) : null,
        kbtaLab(kbtaT('kbta.u.changes', { old: oldV }), { key: 'l1' }),
        changes === null ? h('div', { key: 'nb', className: 'kbta-card kbta-dim', 'data-kb': 'tu-nobase' }, kbt('kbta.u.nobase'))
          : [changes.prompt ? h('div', { key: 'd' }, kbtaDiffBox(changes.diff)) : h('div', { key: 'd', className: 'kbta-dimline' }, kbtaT('kbta.r.nopromptchange', { v: oldV })), h('div', { key: 'cl', className: 'kbta-chglist' }, kbtaChangeLines(changes, oldV))],
        edited ? [
          kbtaLab(kbt('kbta.u.copy'), { key: 'l2' }),
          h('div', { key: 'op', className: 'kbwr-opts', role: 'radiogroup', 'aria-label': kbt('kbta.u.copy') },
            opt('keep', kbt('kbta.u.keep'), kbtaT('kbta.u.keep.b', { old: oldV })),
            opt('both', kbt('kbta.u.both'), kbtaT('kbta.u.both.b', { name: row.name, new: newV })),
            opt('replace', kbtaT('kbta.u.replace', { new: newV }), kbt('kbta.u.replace.b')))
        ] : h('div', { key: 'cl2', className: 'kbta-card kbta-dim', 'data-kb': 'tu-clean' }, kbt('kbta.u.clean')),
        freq !== null ? h('div', { key: 'fq', className: 'kbwr-card kbwr-warn kbta-freq', role: 'alert', 'data-kb': 'tu-frequent' },
          h('div', { className: 'kbta-grow' }, h('b', null, kbt('kbta.freq.t')), h('div', { className: 'kbwr-d' }, kbt('tasks.err.frequent') + (freq.every === null ? '' : ' ' + (freq.every === 1 ? kbt('kbta.freq.every1') : kbtaT('kbta.freq.every', { n: freq.every }))))),
          h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'tu-frequent-yes', disabled: busy, onClick: () => go(true) }, kbt('kbta.freq.update'))) : null,
        props.hostReady !== true ? h('div', { key: 'ho', className: 'kbwr-card kbwr-warn', role: 'alert', 'data-kb': 'tu-host' }, kbt('kbta.host.old')) : null,
        err !== '' ? h('div', { key: 'er', className: 'kbwr-card kbwr-err', role: 'alert', 'data-kb': 'tu-fail' }, err) : null
      ])
    }

    // ── The tab itself: the approved table, the person's own proposals, the admins' queue
    const KbTeamReady = (props) => {
      const sum = props.sum
      const admin = kbtaIsAdmin(sum.role)
      const team = sum.workspaceName !== '' ? sum.workspaceName : kbt('kbui.team')
      const [view, setView] = React.useState('approved')
      const [query, setQuery] = React.useState('')
      const [lists, setLists] = React.useState({ approved: kbtaBlank(), mine: kbtaBlank(), review: kbtaBlank() })
      const [copies, setCopies] = React.useState({ phase: 'loading', list: [], code: '' })
      const [sheet, setSheet] = React.useState(null)
      const [tick, setTick] = React.useState(0)
      const [busy, setBusy] = React.useState({})
      const [retire, setRetire] = React.useState(null)
      const alive = React.useRef(true)
      const lastReq = React.useRef(0)
      React.useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
      const reload = () => { setTick((n) => n + 1); if (typeof sum.reload === 'function') sum.reload() }
      // The shared catalogue (metadata only, no prompt) and the local half's list of copies.
      React.useEffect(() => {
        let stop = false
        const one = async (name, relayView) => {
          const j = await kbtaCall('GET', KBTA_ROUTE + '?view=' + relayView + '&limit=' + String(KBTA_LIMITS.list))
          if (stop || alive.current !== true) return
          setLists((m) => Object.assign({}, m, { [name]: j.ok === true && Array.isArray(j.automations) ? { phase: 'ready', rows: j.automations.map(kbtaRow), counts: j.counts !== undefined ? j.counts : null, error: null } : { phase: 'error', rows: m[name].rows, counts: null, error: j } }))
        }
        one('approved', 'approved')
        one('mine', 'mine')
        if (admin) one('review', 'proposed')
        kbtaCall('POST', KBTA_LOCAL + 'team-copies', {}).then((j) => {
          if (stop || alive.current !== true) return
          if (j.ok === true && Array.isArray(j.copies)) setCopies({ phase: 'ready', list: j.copies.filter((c) => c !== null && typeof c === 'object'), code: '' })
          else setCopies({ phase: 'old', list: [], code: kbtaCode(j) })
        })
        return () => { stop = true }
      }, [tick, sum.workspaceId, admin])
      // « Propose to team… » on a row of Yours opens this tab with the sheet.
      React.useEffect(() => {
        const r = props.req
        if (r !== null && r !== undefined && r.n !== lastReq.current) {
          lastReq.current = r.n
          setSheet({ type: 'propose', taskId: r.taskId, goneName: '' })
          if (typeof props.onReq === 'function') props.onReq()
        }
      }, [props.req])
      kbUseConnRev()
      const slugs = kbtaSlugsOf(lists.approved.rows.concat(lists.review.rows, lists.mine.rows))
      const conn = slugs.length > 0 ? kbComposioConnections(slugs) : null
      const v = kbtaView(view, sum.role)
      const hostReady = copies.phase === 'ready'
      const cur = lists[v]
      const rows = cur.rows.filter((r) => kbtaMatch(r, query))
      const count = (name) => (lists[name].phase === 'ready' ? String(lists[name].rows.length) : (name === 'approved' && sum.counts ? String(sum.counts.approved) : (name === 'review' && sum.counts ? String(sum.counts.pending) : '…')))
      const callAct = async (path, body, okText) => {
        const key = path + ':' + String(body.id)
        if (busy[key] === true) return
        setBusy((m) => Object.assign({}, m, { [key]: true }))
        try {
          const j = await kbtaCall('POST', KBTA_ROUTE + path, body)
          if (alive.current !== true) return
          props.notify(j.ok === true ? okText : kbtaSay(j))
        } finally {
          if (alive.current === true) { setBusy((m) => { const n = Object.assign({}, m); delete n[key]; return n }); reload() }
        }
      }
      const proposeAgain = (row) => {
        const task = kbtaTaskForKey(kbTasksList(props.tasks), row.key)
        setSheet({ type: 'propose', taskId: task === null ? null : task.id, goneName: task === null ? row.name : '' })
      }
      const close = () => setSheet(null)

      // ── the tables ──
      const whenOf = (r) => kbtaWhenLabel(r.schedule)
      const approvedRow = (r, i) => {
        const rel = kbtaRelation(r, copies.list, sum.workspaceId)
        const btn = kbtaRowButton(rel, hostReady)
        const verText = rel.kind === 'update' ? kbtaT('kbta.ver.have', { v: kbtaVer(r), old: kbtaVer(rel.copy) !== '' ? kbtaVer(rel.copy) : '#' + kbtaStr(rel.copy.version).slice(0, 7) }) : kbtaVer(r)
        const label = rel.kind === 'installed' ? kbt('kbta.installed') : (rel.kind === 'update' ? kbtaT('kbta.update', { v: kbtaVer(r) }) : kbt('kbta.install'))
        const aria = kbtaT(rel.kind === 'installed' ? 'kbta.installed.aria' : (rel.kind === 'update' ? 'kbta.update.aria' : 'kbta.install.aria'), { name: r.name })
        return h('div', { key: r.id, className: 'kba-rowline kbta-row' + kbIn(i), 'data-kb': 'team-row', 'data-key': r.key, 'data-state': rel.kind },
          h('div', { className: 'kbta-cols kbta-cols-approved' },
            h('span', { className: 'kbta-c kbta-c-name' }, h('span', { className: 'kba-name', title: r.name }, r.name), h('span', { className: 'kba-team', title: r.description }, r.description)),
            h('span', { className: 'kbta-c' }, h('span', { className: 'kba-ell', title: r.schedule.mode === 'cron' ? r.schedule.cron : '' }, whenOf(r))),
            h('span', { className: 'kbta-c' }, h('span', { className: 'kbta-chips' }, kbtaNeedChips(r.needs, conn))),
            h('span', { className: 'kbta-c' }, h('span', { className: 'kba-ell', title: verText }, verText), h('span', { className: 'kba-team' }, kbtaT('kbta.by', { name: kbtaWho(r.proposedBy) }))),
            h('span', { className: 'kbta-c kbta-c-act' },
              admin ? h('button', { type: 'button', className: 'kba-btn kbta-sm kbta-quiet', 'data-kb': 'team-retire', onClick: () => setRetire(r) }, kbt('kbta.retire')) : null,
              h('button', { type: 'button', className: 'kba-btn kbta-sm' + (btn.primary ? ' pri' : ''), 'data-kb': 'team-' + rel.kind, 'aria-label': aria, title: hostReady !== true && rel.kind !== 'installed' && copies.phase !== 'loading' ? kbt('kbta.host.old') : undefined, disabled: btn.disabled,
                onClick: () => setSheet(rel.kind === 'update' ? { type: 'update', item: r, copy: rel.copy } : { type: 'install', item: r }) }, label))))
      }
      const mineRow = (r, i) => {
        const kind = r.status === 'proposed' ? 'warn' : (r.status === 'rejected' ? 'err' : (r.status === 'approved' ? 'ok' : ''))
        const status = r.status === 'approved' ? kbtaT('kbta.st.approved.v', { v: kbtaVer(r) }) : kbt('kbta.st.' + (['proposed', 'rejected', 'retired'].indexOf(r.status) >= 0 ? r.status : 'approved'))
        const detail = r.status === 'proposed' ? kbtaT('kbta.d.proposed', { when: kbtaAgo(r.proposedAt) })
          : (r.status === 'rejected' ? (r.reviewNote !== null && r.reviewNote !== '' ? kbtaT('kbta.d.rejected', { by: kbtaWho(r.reviewedBy), note: r.reviewNote }) : kbtaT('kbta.d.rejected.nonote', { by: kbtaWho(r.reviewedBy) }))
            : (r.status === 'approved' ? kbtaT('kbta.d.approved', { when: kbtaAgo(r.reviewedAt) }) : kbtaT('kbta.d.retired', { by: kbtaWho(r.reviewedBy) })))
        const key = '/delete:' + String(r.id)
        let act = null
        if (r.status === 'proposed') act = h('button', { type: 'button', className: 'kba-btn kbta-sm', 'data-kb': 'team-withdraw', disabled: busy[key] === true, onClick: () => callAct('/delete', { id: r.id }, kbt('kbta.n.withdrawn')) }, kbt('kbta.act.withdraw'))
        else if (r.status === 'rejected') act = h('button', { type: 'button', className: 'kba-btn kbta-sm', 'data-kb': 'team-again', onClick: () => proposeAgain(r) }, kbt('kbta.act.again'))
        else if (r.status === 'approved') act = h('button', { type: 'button', className: 'kba-btn kbta-sm', 'data-kb': 'team-update-mine', onClick: () => proposeAgain(r) }, kbt('kbta.act.update'))
        else if (admin) act = h('button', { type: 'button', className: 'kba-btn kbta-sm', 'data-kb': 'team-delete', disabled: busy[key] === true, onClick: () => callAct('/delete', { id: r.id }, kbt('kbta.n.deleted')) }, kbt('kbta.act.delete'))
        return h('div', { key: r.id, className: 'kba-rowline kbta-row' + kbIn(i), 'data-kb': 'team-row', 'data-key': r.key, 'data-status': r.status },
          h('div', { className: 'kbta-cols kbta-cols-mine' },
            h('span', { className: 'kbta-c kbta-c-name' }, h('span', { className: 'kba-name', title: r.name }, r.name)),
            h('span', { className: 'kbta-c' }, kbtaChip(kind, status)),
            h('span', { className: 'kbta-c' }, h('span', { className: 'kba-team kbta-wrap' }, detail)),
            h('span', { className: 'kbta-c kbta-c-act' }, act)))
      }
      const reviewRow = (r, i) => h('div', { key: r.id, className: 'kba-rowline kbta-row' + kbIn(i), 'data-kb': 'team-row', 'data-key': r.key, 'data-status': r.status },
        h('div', { className: 'kbta-cols kbta-cols-review' },
          h('span', { className: 'kbta-c kbta-c-name' }, h('span', { className: 'kba-name', title: r.name }, r.name), h('span', { className: 'kba-team' }, kbtaKindOf(r, lists.approved.rows))),
          h('span', { className: 'kbta-c' }, h('span', { className: 'kba-ell' }, kbtaWho(r.proposedBy))),
          h('span', { className: 'kbta-c' }, h('span', { className: 'kbta-chips' }, kbtaNeedChips(r.needs, conn))),
          h('span', { className: 'kbta-c' }, h('span', { className: 'kba-team' }, kbtaAgo(r.proposedAt))),
          h('span', { className: 'kbta-c kbta-c-act' }, h('button', { type: 'button', className: 'kba-btn pri kbta-sm', 'data-kb': 'team-review', onClick: () => setSheet({ type: 'review', item: r }) }, kbt('kbta.review')))))
      const head = (cols) => h('div', { className: 'kba-rowline kba-rowline-head kbta-row' }, h('div', { className: 'kbta-cols kbta-cols-' + cols[0] }, cols[1].map((c, i) => h('span', { key: i, className: 'kba-tabver' }, c))))
      const skeleton = () => kbSkelWrap(kbt('kbta.loading'), 'kba-card kba-lcard', [0, 1, 2].map((i) => h('div', { key: i, className: 'kba-rowline kbta-row kb-sk-row' },
        h('div', { className: 'kbta-cols kbta-cols-approved' }, h('span', { className: 'kbta-c' }, kbBone(i % 2 === 0 ? '62%' : '48%', 13)), h('span', { className: 'kbta-c' }, kbBone('60%', 12)), h('span', { className: 'kbta-c' }, kbBone('55%', 12)), h('span', { className: 'kbta-c' }, kbBone('40%', 12)), h('span', { className: 'kbta-c' }, kbBone(70, 26, 'pill'))))))
      let body
      if (cur.phase === 'loading' && cur.rows.length === 0) body = skeleton()
      else if (cur.phase === 'error' && cur.rows.length === 0) {
        const kind = kbtaLockKind(cur.error, sum.space)
        body = kind !== null && kind !== 'absent' && kind !== 'other'
          ? h(KbTeamLocked, { kind, detail: kbtaCode(cur.error), space: sum.space, plan: sum.space ? sum.space.plan : '', onRetry: reload })
          : h('div', { className: 'kba-card kbta-empty', role: 'alert', 'data-kb': 'team-list-error' }, h('div', { className: 'kbta-empty-t' }, kbt('kbta.list.err')), h('div', { className: 'kbta-empty-b' }, kbtaSay(cur.error)), h('button', { type: 'button', className: 'kba-btn pri', 'data-kb': 'team-retry', onClick: reload }, kbt('kbta.retry')))
      } else if (rows.length === 0) {
        const searching = query.trim() !== '' && cur.rows.length > 0
        const e = v === 'review' ? 'review' : (v === 'mine' ? 'mine' : 'approved')
        body = h('div', { className: 'kba-card kbta-empty', 'data-kb': 'team-empty', 'data-view': v },
          h('div', { className: 'kbta-empty-t' }, kbt(searching ? 'kbta.empty.search.t' : 'kbta.empty.' + e + '.t')),
          h('div', { className: 'kbta-empty-b' }, searching ? kbt('kbta.empty.search.b') : kbtaT('kbta.empty.' + e + '.b', { team })),
          searching ? null : h('button', { type: 'button', className: 'kba-btn pri', 'data-kb': 'team-empty-propose', onClick: () => setSheet({ type: 'propose', taskId: null, goneName: '' }) }, kbt(admin ? 'kbta.add.cta' : 'kbta.propose.cta')))
      } else if (v === 'approved') body = h('div', { className: 'kba-card kba-lcard kbta-table', 'data-kb': 'team-table', 'data-view': v }, head(['approved', [kbt('kbta.th.name'), kbt('kbta.th.when'), kbt('kbta.th.needs'), kbt('kbta.th.version'), '']]), rows.map(approvedRow))
      else if (v === 'mine') body = h('div', { className: 'kba-card kba-lcard kbta-table', 'data-kb': 'team-table', 'data-view': v }, head(['mine', [kbt('kbta.th.name'), kbt('kbta.th.status'), kbt('kbta.th.detail'), '']]), rows.map(mineRow))
      else body = h('div', { className: 'kba-card kba-lcard kbta-table', 'data-kb': 'team-table', 'data-view': v }, head(['review', [kbt('kbta.th.proposal'), kbt('kbta.th.from'), kbt('kbta.th.needs'), kbt('kbta.th.sent'), '']]), rows.map(reviewRow))

      // ── the sheets ──
      let sheetEl = null
      if (sheet !== null && sheet.type === 'propose') {
        sheetEl = h(KbTaPropose, { key: 'propose', team, admin, tasks: props.tasks, mine: lists.mine.rows, taskId: sheet.taskId, goneName: sheet.goneName, onClose: close, onSent: reload,
          onSeen: () => { close(); setView(admin ? 'approved' : 'mine') } })
      } else if (sheet !== null && sheet.type === 'install') {
        sheetEl = h(KbTaInstall, { key: 'install:' + String(sheet.item.id), item: sheet.item, sum, conn, computers: props.computers, connected: props.connected, hostReady, link: props.link, onClose: close,
          onInstalled: () => { reload(); props.refreshTasks() }, onOpenYours: () => { close(); props.onOpenYours() } })
      } else if (sheet !== null && sheet.type === 'update') {
        sheetEl = h(KbTaUpdate, { key: 'update:' + String(sheet.item.id), item: sheet.item, copy: sheet.copy, tasks: props.tasks, hostReady, onClose: close, onStale: reload,
          onDone: (text) => { close(); props.notify(text); reload(); props.refreshTasks() } })
      } else if (sheet !== null && sheet.type === 'review') {
        sheetEl = h(KbTaReview, { key: 'review:' + String(sheet.item.id), item: sheet.item, conn, approved: lists.approved.rows, onClose: close, onDone: (text) => { close(); props.notify(text); reload() } })
      }
      const pill = (id, label) => h('button', { key: id, type: 'button', className: 'kb-task-chip' + (v === id ? ' on' : ''), 'aria-pressed': v === id ? 'true' : 'false', 'data-kb': 'team-filter-' + id, onClick: () => setView(id) }, label + ' ', h('span', { className: 'kbta-n' }, count(id)))
      return h('div', { className: 'kbta', 'data-kb': 'team-automations', 'data-role': admin ? 'admin' : 'member' },
        h('div', { className: 'kbta-head' },
          h('div', { className: 'kbta-headtxt' },
            h('div', { className: 'kbta-team' }, team),
            h('div', { className: 'kbta-sub' }, kbt('kbta.head.sub')),
            h('div', { className: 'kbta-hint', 'data-kb': 'team-hint' }, kbtaT(admin ? 'kbta.hint.admin' : 'kbta.hint.member', { team }))),
          h('button', { type: 'button', className: 'kba-btn pri', 'data-kb': 'team-propose', onClick: () => setSheet({ type: 'propose', taskId: null, goneName: '' }) }, kbt(admin ? 'kbta.add.cta' : 'kbta.propose.cta'))),
        copies.phase !== 'ready' && copies.phase !== 'loading' ? h('div', { className: 'kbwr-card kbwr-warn', role: 'status', 'data-kb': 'team-host-old' }, kbt(copies.code === 'absent' ? 'kbta.host.old' : 'kbta.e.other').replace('{code}', copies.code)) : null,
        h('div', { className: 'kbta-bar' },
          h('div', { className: 'kb-task-chips', role: 'group', 'aria-label': kbt('kbta.f.group') }, pill('approved', kbt('kbta.f.approved')), pill('mine', kbt('kbta.f.mine')), admin ? pill('review', kbt('kbta.f.review')) : null),
          h('input', { type: 'text', className: 'kbta-search', 'data-kb': 'team-search', placeholder: kbt('kbta.search'), 'aria-label': kbt('kbta.search.aria'), value: query, onChange: (e) => setQuery(e.target.value) })),
        body,
        sheetEl,
        retire !== null ? h(KbConfirm, { title: kbtaT('kbta.retire.title', { name: retire.name }), body: kbt('kbta.retire.body'), confirmLabel: kbt('kbta.retire.yes'), onConfirm: async () => { await callAct('/retire', { id: retire.id }, kbtaT('kbta.n.retired', { name: retire.name })) }, onClose: () => setRetire(null) }) : null)
    }
    /** The tab for whatever the summary says: waiting, locked with the reason, or ready. */
    const KbTeamAutomations = (props) => {
      const sum = props.sum
      if (sum.phase === 'loading') return kbSkelWrap(kbt('kbta.loading'), 'kba-card kba-lcard', [0, 1, 2].map((i) => h('div', { key: i, className: 'kba-rowline kbta-row kb-sk-row' }, h('div', { className: 'kbta-cols kbta-cols-approved' }, h('span', { className: 'kbta-c' }, kbBone('55%', 13)), h('span', { className: 'kbta-c' }, kbBone('60%', 12)), h('span', { className: 'kbta-c' }, kbBone('50%', 12)), h('span', { className: 'kbta-c' }, kbBone('40%', 12)), h('span', { className: 'kbta-c' }, kbBone(70, 26, 'pill'))))))
      if (sum.phase === 'locked') return h(KbTeamLocked, { kind: sum.kind, detail: sum.detail, space: sum.space, plan: sum.space ? sum.space.plan : '', onRetry: sum.reload })
      if (sum.phase !== 'ready') return null
      return h(KbTeamReady, props)
    }
    // What the page knows of the Team before the tab is opened: the segment's initial and count, and the person's own proposals (the « Shared » chip of Yours). One cheap call, again whenever the tab is opened.
    const kbtaUseSummary = (section) => {
      const pair = React.useState({ phase: 'loading', mine: [] })
      const alive = React.useRef(true)
      React.useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
      const run = React.useCallback(async () => {
        const j = await kbtaCall('GET', KBTA_ROUTE + '?view=approved&limit=1')
        if (alive.current !== true) return
        let kind = kbtaLockKind(j, null)
        if (kind === 'absent') { pair[1]({ phase: 'absent', mine: [] }); return }
        const wid0 = kbtaStr(j.workspaceId) !== '' ? kbtaStr(j.workspaceId) : kbtaStr(j.workspace_id)
        let space = { id: '', name: '', personal: false, plan: '' }
        // The account state tells a personal space from a plan without the feature, gives the workspace when the list did not, and names the team in the segment.
        if (kind !== null || wid0 === '') {
          space = kbtaSpaceOf(await kbtaCall('GET', '/kybernos-cloud/status'))
          if (alive.current !== true) return
          kind = kbtaLockKind(j, space)
        }
        if (kind !== null) { pair[1]({ phase: 'locked', kind, detail: kbtaCode(j), space, workspaceName: space.name, mine: [] }); return }
        const counts = j.counts !== null && typeof j.counts === 'object' ? { approved: Number(j.counts.approved) || 0, pending: Number(j.counts.pending) || 0 } : { approved: 0, pending: 0 }
        pair[1]((prev) => ({ phase: 'ready', role: typeof j.role === 'string' ? j.role : 'member', counts, workspaceName: kbtaStr(j.workspaceName) !== '' ? kbtaStr(j.workspaceName) : space.name, workspaceId: wid0 !== '' ? wid0 : space.id, space, mine: Array.isArray(prev.mine) ? prev.mine : [] }))
        const m = await kbtaCall('GET', KBTA_ROUTE + '?view=mine&limit=' + String(KBTA_LIMITS.list))
        if (alive.current === true && m.ok === true && Array.isArray(m.automations)) pair[1]((prev) => (prev.phase === 'ready' ? Object.assign({}, prev, { mine: m.automations.map(kbtaRow) }) : prev))
      }, [])
      React.useEffect(() => { run() }, [section === 'team'])
      return Object.assign({}, pair[0], { reload: run })
    }
    /** What Yours says of an automation that came from the team: « Team copy », at the end of the line under its name (the name is cut to its column, a chip after it would not show). */
    const kbtaRowMark = (t) => (t !== null && typeof t === 'object' && t.team !== null && t.team !== undefined && typeof t.team === 'object' ? kbt('kbta.mark.copy') : '')
    /** What Yours says of an automation the person proposed (a copy from the team is not theirs to share): a chip in the State column. */
    const kbtaRowShared = (t, team) => {
      if (t === null || typeof t !== 'object' || (t.team !== null && t.team !== undefined && typeof t.team === 'object')) return null
      if (team.phase !== 'ready' || Array.isArray(team.mine) !== true) return null
      const key = kbtaKeyOf(t.name)
      const rows = team.mine.filter((r) => r.key === key)
      const live = rows.find((r) => r.status === 'approved')
      if (live !== undefined) return kbtaChip('ok', kbtaT('kbta.mark.shared', { team: team.workspaceName, v: kbtaVer(live) }), { 'data-kb': 'row-shared' })
      if (rows.some((r) => r.status === 'proposed')) return kbtaChip('warn', kbtaT('kbta.mark.proposed', { team: team.workspaceName }), { 'data-kb': 'row-shared' })
      return null
    }
    /** The segment button: the team's initial, « Team », and the count of proposals waiting for an admin (or a lock when the tab says why it cannot be used). */
    const kbtaSegment = (team, section, onPick) => {
      if (team.phase === 'absent') return null
      const admin = team.phase === 'ready' && kbtaIsAdmin(team.role)
      const pending = admin && team.counts ? team.counts.pending : 0
      const ini = kbtaInitial(team.phase === 'ready' || team.phase === 'locked' ? team.workspaceName : '')
      return h('button', { key: 'team', type: 'button', role: 'tab', 'aria-selected': section === 'team' ? 'true' : 'false', className: section === 'team' ? 'on' : '', 'data-kb': 'section-team', 'aria-label': pending > 0 ? kbt('kbta.tab.aria') + ' · ' + kbtaT('kbta.tab.pending', { n: pending }) : kbt('kbta.tab.aria'), onClick: onPick },
        ini === '' ? null : h('span', { className: 'kbta-ini', 'aria-hidden': 'true' }, ini),
        kbt('kbta.team'),
        team.phase === 'locked' ? h('span', { className: 'kbta-lockico', title: kbt('kbta.tab.locked') }, kbtaIcon('lock', 12)) : null,
        pending > 0 ? kbtaChip('warn', String(pending), { 'data-kb': 'team-pending' }) : null)
    }
    // </kbta-block>

    // Home is a projection, never a second task store. Rows navigate only;
    // approvals and execution stay behind the existing detail-page checks.
    const KbAutomationHomeGroup = ({ title, rows, onOpen, activity, empty }) => {
      const [limit, setLimit] = React.useState(5)
      if (rows.length === 0) {
        return empty !== undefined && empty !== null && empty !== ''
          ? h('section', { className: 'kba-card kba-jcard kba-home-group' },
            h('h2', null, title),
            h('p', { className: 'kba-home-empty', 'data-kb': 'home-nothing-waiting' }, empty))
          : null
      }
      return h('section', { className: 'kba-card kba-jcard kba-home-group' },
        h('h2', null, title),
        rows.slice(0, limit).map((row) => {
          const review = !activity && (row.reason === 'approval' || row.reason === 'failure')
          const label = review ? kbt(row.reason === 'failure' ? 'tasks.home.failure' : 'tasks.home.approval') : kbWhenOf(row.at)
          return h('button', { type: 'button', key: row.id, className: 'kba-jrow', 'data-kb': 'home-' + row.reason, onClick: () => onOpen(row) },
            h('span', { className: 'kba-jname' }, row.name),
            h('span', { className: 'kba-jwhen' + (row.reason === 'failure' ? ' fail' : '') }, label), Icon('chevronRight', 14))
        }),
        rows.length > 5 ? h('button', { type: 'button', className: 'kba-btn', onClick: () => setLimit(limit < rows.length ? limit + 10 : 5) }, kbt(limit < rows.length ? 'tasks.home.more' : 'tasks.home.less')) : null)
    }
    // The shared explanation of the three guarantees behind a new automation: checks, a trial where nothing leaves, then the person's yes.
    const KbAutoHowDialog = ({ onClose }) => {
      React.useEffect(() => {
        const onKey = (e) => { if (e !== null && e.key === 'Escape') { e.stopPropagation(); onClose() } }
        document.addEventListener('keydown', onKey, true)
        return () => document.removeEventListener('keydown', onKey, true)
      }, [])
      const row = (k, icon, title, desc) => h('div', { key: k, className: 'kba-how-row' },
        h('span', { className: 'kba-ob-icon' }, Icon(icon, 18)),
        h('div', { className: 'kba-how-txt' }, h('b', null, title), h('span', null, desc)))
      return h('div', { className: 'kb-task-modal-scrim', onMouseDown: (e) => { if (e !== null && e.target === e.currentTarget) onClose() } },
        h('div', { className: 'kb-task-modal kb-task-confirm', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'kba-how-title', 'data-kb': 'automation-how' },
          h('h3', { id: 'kba-how-title' }, Icon('zap', 16), kbt('tasks.home.how.title')),
          h('div', { className: 'kba-how-list' },
            row('checks', 'list', kbt('tasks.home.how.checks'), kbt('tasks.home.how.checks.d')),
            row('trial', 'shield', kbt('tasks.home.how.trial'), kbt('tasks.home.how.trial.d')),
            row('yes', 'check', kbt('tasks.home.how.yes'), kbt('tasks.home.how.yes.d'))),
          h('div', { className: 'kb-task-foot' },
            h('button', { type: 'button', className: 'kb-task-btn', autoFocus: true, onClick: onClose }, kbt('tasks.home.how.close')))))
    }
    const KbAutomationHome = (props) => {
      const { tasks, sums, onOpen, onList, moduleFrame } = props
      const data = kbAutomationHome(tasks, Date.now(), sums)
      const suggested = (Array.isArray(props.suggestions) ? props.suggestions : []).filter((t) => t !== null && typeof t === 'object').slice(0, 2)
      const initiatives = (Array.isArray(props.initiatives) ? props.initiatives : []).filter((it) => it !== null && typeof it === 'object')
      const initShown = initiatives.slice(0, Math.max(0, 2 - suggested.length))
      const waitingTotal = typeof props.waitingCount === 'number' && Number.isFinite(props.waitingCount) ? props.waitingCount : suggested.length + initiatives.length
      const shown = suggested.length + initShown.length
      const group = (title, rows, activity, empty) => h(KbAutomationHomeGroup, { title, rows, onOpen, activity, empty })
      const ideaRow = (t) => {
        const sum = kbSuggestionSummary(t)
        const why = sum.why !== '' ? sum.why : sum.what
        return h('div', { key: 'idea-' + t.id, className: 'kba-idea', 'data-kb': 'home-idea' },
          h('div', { className: 'kba-idea-main' },
            h('strong', { className: 'kba-idea-t' }, t.name),
            why !== '' ? h('span', { className: 'kba-idea-s' }, why) : null),
          h('div', { className: 'kba-idea-acts' },
            h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'home-idea-no', onClick: () => { if (typeof props.onDiscardSuggestion === 'function') props.onDiscardSuggestion(t.id) } }, kbt('tasks.home.ideas.no')),
            h('button', { type: 'button', className: 'kba-btn pri', 'data-kb': 'home-idea-add', onClick: () => { if (typeof props.onAcceptSuggestion === 'function') props.onAcceptSuggestion(t.id) } }, kbt('tasks.sug.add'))))
      }
      const initRow = (it) => {
        const ev = it.evidence !== null && typeof it.evidence === 'object' ? it.evidence : {}
        const proof = [Number.isFinite(ev.n) && ev.n > 0 ? String(ev.n) : '', typeof ev.span === 'string' ? ev.span : '', typeof ev.where === 'string' ? ev.where : ''].filter((s) => s !== '').join(' · ')
        return h('div', { key: 'init-' + it.id, className: 'kba-idea', 'data-kb': 'home-idea' },
          h('div', { className: 'kba-idea-main' },
            h('strong', { className: 'kba-idea-t' }, it.title),
            proof !== '' ? h('span', { className: 'kba-idea-s' }, proof) : null),
          h('div', { className: 'kba-idea-acts' },
            h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'home-idea-review', onClick: () => { if (typeof props.onSuggestions === 'function') props.onSuggestions() } }, kbt('tasks.home.ideas.review'))))
      }
      const ideasCard = h('section', { className: 'kba-card kba-jcard kba-home-group kba-ideas', 'data-kb': 'home-ideas' },
        h('h2', null, kbt('tasks.home.ideas.title')),
        waitingTotal === 0 || shown === 0
          ? h('p', { className: 'kba-home-empty', 'data-kb': 'home-ideas-empty' }, kbt('tasks.home.ideas.empty'))
          : h(React.Fragment, null, suggested.map(ideaRow), initShown.map(initRow)),
        waitingTotal > shown ? h('button', { type: 'button', className: 'kba-btn kba-idea-more', 'data-kb': 'home-ideas-all', onClick: () => { if (typeof props.onSuggestions === 'function') props.onSuggestions() } }, kbt('tasks.home.ideas.all')) : null)
      const startStep = (n, key, onClick, primary) => h('li', { key, className: 'kba-home-step', 'data-kb': 'home-start-' + key },
        h('span', { className: 'kba-home-num', 'aria-hidden': 'true' }, String(n)),
        h('span', { className: 'kba-home-steptxt' },
          h('strong', null, kbt('tasks.home.start.' + key + '.title')),
          h('span', null, kbt('tasks.home.start.' + key + '.desc'))),
        h('button', { type: 'button', className: 'kba-btn' + (primary ? ' pri' : ''), 'data-kb': 'home-start-' + key + '-btn', onClick }, kbt('tasks.home.start.' + key + '.btn')))
      const startCard = h('section', { className: 'kba-card kba-jcard kba-home-group kba-start', 'data-kb': 'home-start' },
        h('h2', null, kbt('tasks.home.start.title')),
        h('ol', { className: 'kba-home-steps' },
          startStep(1, 'step1', () => { if (typeof props.onTell === 'function') props.onTell() }, true),
          startStep(2, 'step2', () => { if (typeof props.onTemplates === 'function') props.onTemplates() }, false),
          startStep(3, 'step3', () => { if (typeof props.onHow === 'function') props.onHow() }, false)))
      if (moduleFrame === true) {
        // Decisions precede the summary. Only show figures derived from this snapshot.
        const kpi = (label, value) => h('div', { className: 'kba-kpi', key: label },
          h('span', { className: 'kba-kpi-l' }, label),
          h('strong', { className: 'kba-kpi-v' }, String(value)))
        return h('div', { className: 'kba-home kba-home-module', 'data-kb': 'automation-home' },
          group(kbt('tasks.home.waiting'), data.attention, false, kbt('tasks.home.nothingWaiting')),
          ideasCard,
          startCard,
          h('div', { className: 'kba-home-kpis', 'data-kb': 'automation-home-kpis' },
            kpi(kbt('tasks.module.yours'), data.total),
            kpi(kbt('tasks.home.attention'), data.attention.length),
            kpi(kbt('tasks.home.upcoming'), data.upcoming.length),
            kpi(kbt('tasks.home.recent'), data.recent.length)),
          h('button', { type: 'button', className: 'kba-jrow kba-card', onClick: onList },
            h('strong', null, kbt('tasks.home.enabled').replace('{enabled}', String(data.enabled)).replace('{total}', String(data.total))),
            h('span', { className: 'kba-jwhen' }, kbt('tasks.tab.yours'))),
          group(kbt('tasks.home.upcoming'), data.upcoming),
          group(kbt('tasks.home.recent'), data.recent, true))
      }
      return h('div', { className: 'kba-home', 'data-kb': 'automation-home' },
        group(kbt('tasks.home.waiting'), data.attention, false, kbt('tasks.home.nothingWaiting')),
        ideasCard,
        startCard,
        h('button', { type: 'button', className: 'kba-jrow kba-card', onClick: onList },
          h('strong', null, kbt('tasks.home.enabled').replace('{enabled}', String(data.enabled)).replace('{total}', String(data.total))),
          h('span', { className: 'kba-jwhen' }, kbt('tasks.tab.yours'))),
        group(kbt('tasks.home.upcoming'), data.upcoming),
        group(kbt('tasks.home.recent'), data.recent, true))
    }

    // KB-AUTO-MONEY-BEGIN
    // Convert through digit strings: no binary rounding at the microdollar boundary.
    const kbUsdMicros = text => {
      const match = /^([0-9]{1,10})(?:[.,]([0-9]{1,6}))?$/.exec(String(text).trim())
      if (!match) return null
      const n = Number(match[1] + (match[2] || '').padEnd(6, '0'))
      return Number.isSafeInteger(n) && n > 0 ? n : null
    }
    const kbUsdText = n => {
      if (!Number.isSafeInteger(n) || n <= 0) return ''
      const digits = String(n).padStart(7, '0')
      const fraction = digits.slice(-6).replace(/0+$/, '')
      return digits.slice(0, -6) + (fraction ? '.' + fraction : '')
    }
    const kbMoneyDraft = fields => {
      const provider = fields.provider.trim(), model = fields.model.trim()
      if (![provider, model].every(s => /^[a-zA-Z0-9._:/@+-]{1,160}$/.test(s))) return null
      const [rate, run, day] = [fields.rate, fields.run, fields.day].map(kbUsdMicros)
      return rate && run && day && run <= day ? { provider, model, rate, run, day } : null
    }
    const kbMoneyRoutes = list => {
      const pairs = new Map()
      for (const row of Array.isArray(list?.mods) ? list.mods : []) {
        if (!row?.on || row.made || ![row.route, row.m].every(s => typeof s === 'string' && /^[a-zA-Z0-9._:/@+-]{1,160}$/.test(s))) continue
        pairs.set(JSON.stringify([row.route, row.m]), { provider: row.route, model: row.m })
      }
      return [...pairs.values()]
    }
    // KB-AUTO-MONEY-END
    const KbCallLimits = ({ initial, url, money = false }) => {
      const [saved, setSaved] = React.useState(initial)
      const [enabled, setEnabled] = React.useState(initial !== null)
      const [fields, setFields] = React.useState(() => {
        const format = money ? kbUsdText : n => String(n ?? '')
        return { run: format(initial?.run), day: format(initial?.day), rate: kbUsdText(initial?.rate), provider: initial?.provider || '', model: initial?.model || '' }
      })
      const [phase, setPhase] = React.useState('ready')
      const { run, day } = fields
      const whole = [run, day].every(v => /^[1-9][0-9]{0,5}$/.test(v) && Number(v) <= 100000) && Number(run) <= Number(day)
      const value = !enabled ? null : money ? kbMoneyDraft(fields) : whole ? { run: Number(run), day: Number(day) } : null
      const valid = !enabled || value !== null
      const keys = money ? ['run', 'day', 'rate', 'provider', 'model'] : ['run', 'day']
      const same = (a, b) => (a === null) === (b === null) && keys.every(k => a?.[k] === b?.[k])
      const pending = phase === 'saving'
      const prefix = money ? 'money' : 'calls'
      const routes = React.useMemo(() => {
        if (!money || !enabled) return []
        try { return kbMoneyRoutes(window.__KB_MODEL_SCREEN__?.('list')) } catch { return [] }
      }, [money, enabled])
      const currentRoute = routes.findIndex(r => r.provider === fields.provider && r.model === fields.model)
      const save = async () => {
        if (pending || !valid || same(value, saved) || phase === 'conflict') return
        setPhase('saving')
        try {
          const patch = money ? { moneyLimits: value, expectedMoneyLimits: saved } : { callLimits: value, expectedCallLimits: saved }
          const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) })
          const j = await r.json()
          if (r.status === 409 && j.error === 'conflict') { setPhase('conflict'); return }
          if (!r.ok || !j?.ok || !same(money ? j.moneyLimits : j.callLimits, value)) { setPhase('error'); return }
          setSaved(value); setPhase('saved')
        } catch { setPhase('error') }
      }
      const field = (name, label) => {
        const route = name === 'provider' || name === 'model'
        return h('label', { key: name }, kbt(label), h('input', {
          type: money ? 'text' : 'number', inputMode: route ? 'text' : money ? 'decimal' : 'numeric',
          ...(money ? { maxLength: route ? 160 : 17, autoComplete: 'off', spellCheck: false } : { min: 1, max: 100000, step: 1 }),
          value: fields[name], disabled: pending || phase === 'conflict', 'data-kb': prefix + '-' + name,
          onChange: e => { const text = e.target.value; setFields(old => ({ ...old, [name]: text, ...(route ? { rate: '' } : {}) })); setPhase('ready') },
        }))
      }
      return h('section', { className: 'kba-card kba-rule', 'data-kb': money ? 'money-limits' : 'call-limits' },
        h('strong', null, kbt(money ? 'tasks.money.title' : 'tasks.calls.title')),
        h('p', null, kbt(money ? 'tasks.money.description' : 'tasks.calls.description')),
        h('label', null, h('input', { type: 'checkbox', checked: enabled, disabled: pending || phase === 'conflict', onChange: e => { setEnabled(e.target.checked); setPhase('ready') } }), ' ', kbt(money ? 'tasks.money.enable' : 'tasks.calls.enable')),
        enabled && money ? h(React.Fragment, null,
          routes.length ? h('label', { className: 'kba-route-choice' }, kbt('tasks.money.route'),
            h('select', { value: currentRoute, disabled: pending || phase === 'conflict', 'data-kb': 'money-route', onChange: e => {
              const route = routes[Number(e.target.value)]
              setFields(old => ({ ...old, provider: route?.provider ?? '', model: route?.model ?? '', rate: '' })); setPhase('ready')
            } }, h('option', { value: -1 }, kbt('tasks.money.manual')), routes.map((r, i) => h('option', { key: i, value: i }, r.provider + ' · ' + r.model)))) : null,
          h('div', { className: 'kba-call-fields kba-money-fields' }, field('provider', 'tasks.money.provider'), field('model', 'tasks.money.model')),
          h('p', null, kbt('tasks.money.scope'))) : null,
        enabled ? h('div', { className: money ? 'kba-call-fields kba-money-fields' : 'kba-rule-controls kba-call-fields' },
          money ? field('rate', 'tasks.money.rate') : null, field('run', money ? 'tasks.money.run' : 'tasks.calls.run'), field('day', money ? 'tasks.money.day' : 'tasks.calls.day')) : null,
        !valid ? h('p', { role: 'alert' }, kbt(money ? 'tasks.money.invalid' : 'tasks.calls.invalid')) : null,
        phase === 'conflict' ? h('p', { role: 'alert' }, kbt('tasks.money.conflict')) :
          !same(value, saved) || !valid ? h('button', { type: 'button', className: 'kba-btn', style: { justifySelf: 'start' }, disabled: pending || !valid, onClick: save }, kbt('tasks.calls.apply')) : null,
        phase === 'saved' || phase === 'error' ? h('span', { role: phase === 'error' ? 'alert' : 'status' }, kbt(phase === 'error' ? 'tasks.module.error' : 'tasks.module.saved')) : null)
    }

    const KbToolLimits = ({ items, refresh }) => {
      const [id, select] = React.useState('')
      const [base, setBase] = React.useState(null)
      const [value, setValue] = React.useState('')
      const [phase, setPhase] = React.useState('ready')
      const options = items.map(a => a._t).filter(t => t?.gate && !t.team && !t.suggested && !t.cloud && !t.published)
      const task = options.find(t => t.id === id)
      const text = key => kbt('tasks.tools.' + key)
      const names = value.split(/[\s,]+/).filter(Boolean).sort()
      const valid = names.length <= 64 && names.length === new Set(names).size && names.every(n => /^[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,159}$/.test(n))
      const stale = phase === 'conflict' || (base && task?.updatedAt !== base.updatedAt)
      const busy = phase === 'saving' || phase === 'loading'
      const choose = async next => {
        select(next); setBase(null); setValue(''); setPhase('ready')
        if (!next) return
        const t = options.find(row => row.id === next)
        setPhase('loading')
        try {
          const r = await host.call('kybers/tasks', { action: 'draft-read', id: next })
          if (!r?.ok || !r.revision || !r.updatedAt || r.updatedAt !== t.updatedAt) { setPhase('conflict'); return }
          setBase({ updatedAt: r.updatedAt, revision: r.revision, names: [...(t.deniedTools || [])].sort() })
          setValue((t.deniedTools || []).join(', ')); setPhase('ready')
        } catch { setPhase('error') }
      }
      const save = async () => {
        if (!base || !valid || busy || stale) return
        setPhase('saving')
        try {
          const r = await host.call('kybers/tasks', { action: 'tool-restrict', id, revision: base.revision, expectedUpdatedAt: base.updatedAt, deniedTools: names })
          if (!r?.ok || r.task?.active !== false || JSON.stringify(r.task.deniedTools || []) !== JSON.stringify(names)) { setPhase(r?.error === 'conflict' ? 'conflict' : 'error'); return }
          await refresh(); setBase(null); select(''); setPhase('saved')
        } catch { setPhase('error') }
      }
      if (!options.length && !id) return null
      return h('section', { className: 'kba-card kba-rule', 'data-kb': 'tool-limits' },
        h('strong', null, text('title')), h('p', null, text('info')),
        h('div', { className: 'kba-rule-controls' }, h('select', { value: id, disabled: busy, style: { maxWidth: '100%', minWidth: 0 }, 'aria-label': text('choose'), onChange: e => choose(e.target.value) },
          h('option', { value: '' }, text('choose')), options.map(t => h('option', { key: t.id, value: t.id }, t.name + ' · ' + (t.deniedTools?.length || 0))))),
        base ? h('div', { className: 'kba-proposal' }, h('label', null, text('names'), h('textarea', { rows: 2, value, disabled: busy, readOnly: !!stale, spellCheck: false, onChange: e => { setValue(e.target.value); setPhase('ready') } })),
          h('p', null, text('pause')), h('div', { className: 'kba-rule-controls' }, h('button', { type: 'button', className: 'kba-btn pri', disabled: busy || !!stale || !valid || JSON.stringify(names) === JSON.stringify(base.names), onClick: save }, text('save')))) : null,
        stale || !valid || phase === 'error' ? h('span', { role: 'alert' }, text(stale ? 'conflict' : valid ? 'error' : 'invalid')) : phase === 'saved' ? h('span', { role: 'status' }, text('saved')) : null)
    }

    const KbAutomationRules = ({ items, onOpen, refresh }) => {
      const [callCaps, setCallCaps] = React.useState(undefined)
      const [moneyCaps, setMoneyCaps] = React.useState(undefined)
      const [limit, setLimit] = React.useState(null)
      const [saved, setSaved] = React.useState(null)
      const [phase, setPhase] = React.useState('loading')
      const [count, setCount] = React.useState(10)
      const url = '/kybernos/automation-settings'
      React.useEffect(() => {
        const controller = new AbortController()
        fetch(url, { cache: 'no-store', credentials: 'same-origin', signal: controller.signal })
          .then(r => r.ok ? r.json() : null).then(j => {
            if (controller.signal.aborted) return
            if (!j || !j.ok || !Number.isInteger(j.failureLimit)) { setPhase('unavailable'); return }
            if (j.callMeter === true) { setCallCaps(j.callLimits); setMoneyCaps(j.moneyLimits) }
            setLimit(j.failureLimit); setSaved(j.failureLimit); setPhase('ready')
          }).catch(() => { if (!controller.signal.aborted) setPhase('error') })
        return () => controller.abort()
      }, [])
      const save = async () => {
        if (phase === 'saving' || limit === null || limit === saved) return
        setPhase('saving')
        try {
          const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ failureLimit: limit }) })
          const j = r.ok ? await r.json() : null
          if (!j || !j.ok || j.failureLimit !== limit) { setPhase('error'); return }
          setSaved(limit); setPhase('saved')
        } catch (e) { setPhase('error') }
      }
      return h('div', { className: 'kba-home', 'data-kb': 'automation-rules' },
        phase === 'unavailable' || phase === 'loading' ? null : h('section', { className: 'kba-card kba-rule' },
          h('strong', null, kbt('tasks.module.schedules')),
          h('p', null, kbt('tasks.module.hold')),
          limit === null ? null : h('div', { className: 'kba-rule-controls' },
            h('select', { 'aria-label': kbt('tasks.module.hold'), value: limit, disabled: phase === 'saving', onChange: e => { setLimit(Number(e.target.value)); setPhase('ready') } },
              Array.from({ length: 11 }, (_, n) => h('option', { key: n, value: n }, n === 0 ? kbt('tasks.module.off') : String(n)))),
            h('button', { type: 'button', className: 'kba-btn', disabled: phase === 'saving' || limit === saved, onClick: save }, kbt('tasks.module.save'))),
          phase === 'saved' || phase === 'error' ? h('span', { role: phase === 'error' ? 'alert' : 'status' }, kbt(phase === 'error' ? 'tasks.module.error' : 'tasks.module.saved')) : null),
        callCaps !== undefined ? h(KbCallLimits, { initial: callCaps, url }) : null,
        moneyCaps !== undefined ? h(KbCallLimits, { initial: moneyCaps, url, money: true }) : null,
        h(KbToolLimits, { items, refresh }),
        h('section', { className: 'kba-card kba-jcard kba-home-group' },
          h('h2', null, kbt('tasks.module.permissions')),
          items.length === 0 ? h('div', { className: 'kba-empty' }, kbt('tasks.module.empty')) : null,
          items.slice(0, count).map(a => h('button', { type: 'button', className: 'kba-jrow', key: a.id, onClick: () => onOpen(a.id) },
            h('span', { className: 'kba-jname' }, a.name),
            h('span', { className: 'kba-jwhen' }, kbt(a._t.approvals === 'auto' ? 'tasks.module.auto' : 'tasks.module.ask')))),
          count < items.length ? h('button', { type: 'button', className: 'kba-btn', onClick: () => setCount(count + 10) }, kbt('tasks.home.more')) : null))
    }

    const KbTaskVersions = ({ task, onCreated, notify }) => {
      const [snapshot, setSnapshot] = React.useState(null)
      const [fields, setFields] = React.useState(null)
      const [phase, setPhase] = React.useState('loading')
      const [open, setOpen] = React.useState(false)
      const [reload, setReload] = React.useState(0)
      const lock = React.useRef(false)
      const eligible = !!task.gate && !task.team && !task.cloud && !task.published
      const text = key => kbt('tasks.proposal.' + key)
      React.useEffect(() => {
        if (!eligible) return
        let alive = true
        setPhase('loading')
        host.call('kybers/tasks', { action: 'draft-read', id: task.id }).then(r => {
          if (!alive) return
          if (!r?.ok || !r.revision || !r.updatedAt) { setPhase('failed'); return }
          setSnapshot(r)
          setFields({ name: r.draft?.name ?? task.name, prompt: r.draft?.prompt ?? task.prompt })
          setOpen(!!r.draft); setPhase('ready')
        }).catch(() => { if (alive) setPhase('failed') })
        return () => { alive = false }
      }, [task.id, reload, eligible])
      const draft = snapshot?.draft
      const busy = phase === 'saving' || phase === 'loading'
      const conflict = phase === 'conflict' || (snapshot && snapshot.updatedAt !== task.updatedAt)
      const blocked = busy || conflict || phase === 'failed'
      const changed = fields && (fields.name !== (draft ?? task).name || fields.prompt !== (draft ?? task).prompt)
      const submit = async op => {
        if (lock.current || blocked || !snapshot) return
        lock.current = true; setPhase('saving')
        try {
          const r = await host.call('kybers/tasks', { action: 'draft-' + op, id: task.id, key: draft?.key ?? null,
            revision: snapshot.revision, expectedUpdatedAt: snapshot.updatedAt, ...(op === 'save' ? { draft: fields } : {}) })
          if (!r?.ok) { setPhase(r?.error === 'conflict' ? 'conflict' : r?.error === 'private content' ? 'private' : r?.error === 'unchanged' ? 'unchanged' : 'failed'); return }
          if (op === 'publish') {
            if (r.task?.active !== false || r.task.id !== task.id) { setPhase('failed'); return }
            notify(text('published')); setOpen(false); setSnapshot(null); await onCreated(); setReload(n => n + 1); return
          }
          if (op === 'discard') { setReload(n => n + 1); return }
          if (!r.draft?.key) { setPhase('failed'); return }
          setSnapshot({ ...snapshot, draft: r.draft }); setFields({ name: r.draft.name, prompt: r.draft.prompt }); setPhase('saved')
        } catch { setPhase('failed') } finally { lock.current = false }
      }
      const button = (key, click, disabled = false, primary = false) => h('button', { type: 'button', className: 'kba-btn' + (primary ? ' pri' : ''), 'data-kb': 'draft-' + key, disabled: busy || disabled, onClick: click }, text(key))
      const field = (key, maxLength) => h('label', null, text(key), h(key === 'name' ? 'input' : 'textarea', {
        'data-kb': 'draft-' + key, value: fields[key], maxLength, readOnly: !!blocked || !!draft?.stale, rows: key === 'prompt' ? 5 : undefined,
        onChange: e => { setFields({ ...fields, [key]: e.target.value }); setPhase('ready') }
      }))
      return h('section', { className: 'kba-versions', 'data-kb': 'local-versions' },
        eligible && (conflict || phase === 'failed') ? h('div', { className: 'kba-rule-controls', role: 'alert' }, text(conflict ? 'conflict' : 'failed'), button('reload', async () => { await onCreated(); setReload(n => n + 1) })) : null,
        eligible && snapshot && fields ? (!open ? button(draft ? 'resume' : 'open', () => setOpen(true), blocked, true) : h('section', { className: 'kba-proposal' },
          h('div', { className: 'kba-version-grid' },
            h('div', { className: 'kba-card kba-version' }, h('strong', null, kbt('tasks.versions.current')), h('span', null, task.name), h('small', null, kbScheduleLabel(task)), h('pre', null, task.prompt)),
            h('div', { className: 'kba-card kba-version' }, h('strong', null, text('title')), field('name', 120), field('prompt', 8000))),
          h('p', null, text(draft?.stale ? 'stale' : 'info')),
          ['saved','private','unchanged'].includes(phase) ? h('strong', { role: phase === 'saved' ? 'status' : 'alert' }, text(phase)) : null,
          phase === 'confirm' || phase === 'remove' ? h('div', { className: 'kba-rule-controls' }, h('strong', null, text(phase)), button('cancel', () => setPhase('ready')), button(phase === 'confirm' ? 'accept' : 'delete', () => submit(phase === 'confirm' ? 'publish' : 'discard'), blocked, true)) :
            h('div', { className: 'kba-rule-controls' },
              !draft?.stale ? button('save', () => submit('save'), blocked || !changed || !fields.name.trim() || !fields.prompt.trim(), !draft || changed) : null,
              draft && !draft.stale ? button('publish', () => setPhase('confirm'), blocked || changed, !changed) : null,
              draft && !changed ? button('history', () => setOpen(false)) : null,
              draft ? button('discard', () => setPhase('remove'), blocked) : button('cancel', () => { setOpen(false); setFields({ name: task.name, prompt: task.prompt }); setPhase('ready') })))) : null,
        !open || !eligible ? h(KbVersionHistory, { key: task.updatedAt, task, onCreated }) : null)
    }

    const KbVersionHistory = ({ task, onCreated }) => {
      const [history, setHistory] = React.useState(null)
      const [selected, setSelected] = React.useState(0)
      const [phase, setPhase] = React.useState('loading')
      const lock = React.useRef(false)
      React.useEffect(() => {
        let alive = true
        host.call('kybers/tasks', { action: 'versions', id: task.id }).then(r => {
          if (!alive) return
          if (!r?.ok || !Array.isArray(r.versions)) { setPhase('unavailable'); return }
          setHistory(r); setPhase('ready')
        }).catch(() => { if (alive) setPhase('unavailable') })
        return () => { alive = false }
      }, [task.id])
      if (!history) return h('div', { className: 'kba-empty', role: 'status' }, kbt(phase === 'loading' ? 'tasks.versions.loading' : 'tasks.versions.unavailable'))
      const row = history.versions[selected]
      const copy = async () => {
        if (lock.current || !row || phase !== 'ready') return
        lock.current = true
        setPhase('saving')
        try {
          const r = await host.call('kybers/tasks', { action: 'version-restore', id: task.id, key: row.key, expectedUpdatedAt: history.updatedAt })
          if (r?.ok && r.task?.active === false) { setPhase('created'); onCreated(); return }
        } catch { /* Do not retry an uncertain create. */ }
        setPhase('failed')
      }
      const preview = (label, data, revision) => h('section', { className: 'kba-card kba-version' },
        h('strong', null, label), kbRevisionLabel(revision), h('span', null, data.name), h('small', null, kbScheduleLabel(data)), h('pre', null, data.prompt))
      return h(React.Fragment, null,
        h('p', null, kbt('tasks.versions.info')),
        !row ? h('div', null, kbRevisionLabel(history.revision), h('p', null, kbt('tasks.versions.empty'))) : h(React.Fragment, null,
          h('select', { 'aria-label': kbt('tasks.versions.previous'), value: selected, disabled: phase !== 'ready', onChange: e => setSelected(Number(e.target.value)) },
            history.versions.map((r, i) => h('option', { key: r.key, value: i }, (history.versions.length - i) + ' · ' + kbWhenOf(r.at)))),
          h('div', { className: 'kba-version-grid' }, preview(kbt('tasks.versions.previous'), row.draft, row.revision), preview(kbt('tasks.versions.current'), task, history.revision)),
          h('p', null, kbt('tasks.versions.note')),
          phase === 'created' || phase === 'failed' ? h('strong', { role: 'status' }, kbt(phase === 'created' ? 'tasks.versions.created' : 'tasks.versions.failed')) :
            h('button', { type: 'button', className: 'kba-btn pri', 'data-kb': 'version-copy', disabled: phase !== 'ready', onClick: copy }, kbt('tasks.versions.copy'))))
    }

    const ScheduledTasksPage = () => {
      const tasksPair = React.useState(null)
      const tasks = tasksPair[0]
      const setTasks = tasksPair[1]
      const modalPair = React.useState(null)
      const modal = modalPair[0]
      const setModal = modalPair[1]
      const msgPair = React.useState(null)
      const msg = msgPair[0]
      const setMsg = msgPair[1]
      // Barre unifiée (recherche, facettes, tri, favoris) : même hook persistant
      const tbAuto = useToolbarState('automations', { sort: 'name', viewMode: 'list', initial: avInitial })
      // Four views: Columns, Calendar, Cards and List (the old screen, still the default).
      const boardView = kbBoardView(tbAuto[0].viewMode)
      const onAutoUpdate = (patch) => {
        let next = patch
        if (next !== null && typeof next === 'object' && Array.isArray(next.types) === true && next.types.indexOf('all') >= 0) next = Object.assign({}, next, { types: [] })
        if (next !== null && typeof next === 'object' && next.dir !== undefined) next = Object.assign({}, next, { dirTouched: true })
        tbAuto[1](next)
      }
      // Favoris (étoile) des automations : map localStorage, rechargée après
      // chaque bascule pour repeindre la liste et le compteur du chip.
      const auFavPair = React.useState(() => kbFavRead())
      const auFavs = auFavPair[0]
      const setAuFavs = auFavPair[1]
      const auFavToggle = (id) => { setAuFavs(kbFavToggle('automations', id)) }
      const detailPair = React.useState(null)
      const detail = detailPair[0]
      const setDetail = detailPair[1]
      // The suggestions whose detail is unfolded in their row, by id.
      const sugOpenPair = React.useState({})
      const sugOpen = sugOpenPair[0]
      const setSugOpen = sugOpenPair[1]
      const confirmPair = React.useState(null)
      const confirmAsk = confirmPair[0]
      const setConfirm = confirmPair[1]
      const loadErrPair = React.useState(null)
      const loadErr = loadErrPair[0]
      const setLoadErr = loadErrPair[1]
      // What the journals of the runs drawn in the list say, the newest of each automation first: a run that started and then failed is « ok » in the history, and never on this page.
      const listSumPair = React.useState(() => { const o = {}; kbRunsCache.forEach((v, k) => { o[k] = v }); return o })
      const listSums = listSumPair[0]
      // Keep navigation stable across refreshes and preserve the original page without Tables.
      const [moduleMode] = React.useState(() => typeof window !== 'undefined' && !!window.__KB_TABLES__)
      // Module frame: a rail folded to icons, a drawer under 760 px (closed on Escape, focus kept inside while open).
      const [sideMini, setSideMini] = React.useState(false)
      const [drawerOpen, setDrawerOpen] = React.useState(false)
      const pageRef = React.useRef(null)
      const sideRef = React.useRef(null)
      const menuBtnRef = React.useRef(null)
      React.useEffect(() => {
        if (moduleMode !== true || drawerOpen !== true) return undefined
        const side = sideRef.current
        if (side === null) return undefined
        const focusables = () => Array.prototype.slice.call(side.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')).filter((el) => el.offsetParent !== null)
        const first = focusables()[0]
        // A keyboard user may already have reached a drawer action before this effect runs.
        if (first !== undefined && !side.contains(document.activeElement)) {
          try { first.focus({ preventScroll: true }) } catch (err) { first.focus() }
        }
        const onKey = (e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            setDrawerOpen(false)
            try { if (menuBtnRef.current !== null) menuBtnRef.current.focus({ preventScroll: true }) } catch (err) { /* focus returns to the trigger */ }
            return
          }
          if (e.key !== 'Tab') return
          const list = focusables()
          if (list.length === 0) return
          const last = list[list.length - 1]
          if (e.shiftKey && document.activeElement === list[0]) { e.preventDefault(); last.focus() }
          else if (e.shiftKey !== true && document.activeElement === last) { e.preventDefault(); list[0].focus() }
        }
        document.addEventListener('keydown', onKey)
        const resize = new ResizeObserver(() => { if (!menuBtnRef.current?.offsetWidth) setDrawerOpen(false) })
        resize.observe(side.parentElement)
        return () => { document.removeEventListener('keydown', onKey); resize.disconnect() }
      }, [moduleMode, drawerOpen])
      const sectionPair = React.useState(moduleMode ? 'home' : 'yours')
      const section = sectionPair[0]
      const setSection = sectionPair[1]
      // Cards request their own visible journals. A global failure filter needs all latest verdicts.
      const scanFailures = Array.isArray(tbAuto[0].types) && tbAuto[0].types.includes('attention')
      const readList = detail === null && (section === 'journal' || (section === 'yours' && (boardView !== 'cards' || scanFailures)))
      const listRuns = (readList && Array.isArray(tasks) ? tasks : []).map((t) => kbRunsOf(t !== null && typeof t === 'object' ? t.history : null).slice(0, 10))
      const listRunIds = Array.from({ length: 10 }, (x, i) => listRuns.map((r) => kbRunLookup(r[i]))).flat().filter((x) => x !== null)
      React.useEffect(() => kbRunsRead(listRunIds, (add) => listSumPair[1]((prev) => Object.assign({}, prev, add))), [listRunIds.join(',')])
      // The computer's load, for the banner: an automation held back by the cap is not a stopped scheduler.
      const machineLoadPair = React.useState(null)
      React.useEffect(() => {
        let alive = true
        const read = () => fetch('/kybernos/automation-load', { cache: 'no-store', credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
          if (alive === true) machineLoadPair[1](j !== null && typeof j === 'object' && j.ok === true ? j : null)
        }).catch(() => { if (alive === true) machineLoadPair[1](null) })
        read()
        const timer = setInterval(read, 10000)
        return () => { alive = false; clearInterval(timer) }
      }, [])
      // The cloud computers and how loaded each one is (GET /kybernos-cloud/computers, the account's own list). Without the cloud plugin, or when nobody is connected,
      // the answer is empty and the strip is the one of this machine alone; with none to show it asks once a minute, not every ten seconds.
      const computersPair = React.useState({ at: 0, list: [], connected: false })
      React.useEffect(() => {
        let alive = true
        let timer = null
        const read = () => fetch('/kybernos-cloud/computers', { cache: 'no-store', credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
          const list = j !== null && typeof j === 'object' && j.ok === true && Array.isArray(j.computers) ? j.computers : []
          if (alive === true) { computersPair[1]({ at: Date.now(), list, connected: j !== null && typeof j === 'object' && j.connected === true }); timer = setTimeout(read, list.length > 0 ? 10000 : 60000) }
        }).catch(() => { if (alive === true) { computersPair[1]({ at: Date.now(), list: [], connected: false }); timer = setTimeout(read, 60000) } })
        read()
        return () => { alive = false; if (timer !== null) clearTimeout(timer) }
      }, [])
      // What each cloud computer reported of its runs (every automation of the computer, newest first): the List says « last run failed » from it and the tab Sessions counts
      // from it. One call per computer that has an automation linked to it, every 30 s; none while nothing is linked.
      const cloudRunsPair = React.useState({})
      const cloudIds = kbwLinkedIds(tasks)
      React.useEffect(() => {
        const ids = cloudIds === '' ? [] : cloudIds.split(',')
        if (ids.length === 0) { cloudRunsPair[1]({}); return undefined }
        let alive = true
        let timer = null
        const one = (id) => fetch('/kybernos-cloud/computers/runs?computerId=' + encodeURIComponent(id), { cache: 'no-store', credentials: 'same-origin' }).then((r) => r.json()).then((j) => [id, j !== null && typeof j === 'object' && j.ok === true && Array.isArray(j.runs) ? j.runs : null]).catch(() => [id, null])
        const read = () => Promise.all(ids.map(one)).then((got) => {
          if (alive !== true) return
          cloudRunsPair[1]((prev) => { const next = {}; for (const g of got) next[g[0]] = g[1] !== null ? g[1] : (prev[g[0]] || null); return next })
          timer = setTimeout(read, 30000)
        })
        read()
        return () => { alive = false; if (timer !== null) clearTimeout(timer) }
      }, [cloudIds])
      // What each computer's automations are waiting to be allowed, for the List (« waiting for your OK »): the same cadence and the same rule as the runs above.
      const cloudAsksPair = React.useState({})
      React.useEffect(() => {
        const ids = cloudIds === '' ? [] : cloudIds.split(',')
        if (ids.length === 0) { cloudAsksPair[1]({}); return undefined }
        let alive = true
        let timer = null
        const one = (id) => fetch('/kybernos-cloud/computers/approvals?computerId=' + encodeURIComponent(id), { cache: 'no-store', credentials: 'same-origin' }).then((r) => r.json()).then((j) => [id, j !== null && typeof j === 'object' && j.ok === true && Array.isArray(j.approvals) ? j.approvals : null]).catch(() => [id, null])
        const read = () => Promise.all(ids.map(one)).then((got) => {
          if (alive !== true) return
          cloudAsksPair[1]((prev) => { const next = {}; for (const g of got) next[g[0]] = g[1] !== null ? g[1] : (prev[g[0]] || null); return next })
          timer = setTimeout(read, 30000)
        })
        read()
        return () => { alive = false; if (timer !== null) clearTimeout(timer) }
      }, [cloudIds])
      const tabPair = React.useState('overview')
      const tab = tabPair[0]
      const setTab = tabPair[1]
      const viewPair = React.useState('flow')
      const view = viewPair[0]
      const setView = viewPair[1]
      const nodeSelPair = React.useState(null)
      const nodeSel = nodeSelPair[0]
      const setNodeSel = nodeSelPair[1]
      const runSelPair = React.useState({})
      const runSel = runSelPair[0]
      const setRunSel = runSelPair[1]
      // Team: what the page knows of the team before its tab is opened (the segment's initial and count), and the request of a row of Yours
      // (« Propose to team… ») to open the tab with the Propose sheet. A server or a build without the Team routes hides the segment altogether.
      const team = kbtaUseSummary(section)
      const proposeReqPair = React.useState(null)
      const proposeReq = proposeReqPair[0]
      const setProposeReq = proposeReqPair[1]
      React.useEffect(() => { if (section !== 'team') setProposeReq(null) }, [section])
      React.useEffect(() => { if (section === 'team' && team.phase === 'absent') setSection('yours') }, [section, team.phase])
      // Suggestions (list items 04 and 07): the page opens on its Suggestions tab the first time something NEW waits (the dot of the menu row leads here), and having that tab on screen is the
      // look that clears the dot (it lights again only for a suggestion that comes after). The tab itself counts every suggestion that waits.
      const sugOpenedRef = React.useRef(false)
      React.useEffect(() => {
        if (sugOpenedRef.current === true || Array.isArray(tasks) !== true) return
        sugOpenedRef.current = true
        if (kbSugUnseen(kbSuggestedList(tasks), kbSugSeenRead()) > 0) setSection('suggestions')
      }, [tasks])
      React.useEffect(() => {
        if (section !== 'suggestions' || Array.isArray(tasks) !== true) return
        const w = kbSuggestedList(tasks)
        if (w.length > 0) { kbSugSeenWrite(kbSugSeenAfterLook(w)); kbPublishTasks(tasks) }
      }, [section, tasks])
      // The address of the webhook is hidden until the person asks for it.
      const hookShownPair = React.useState(false)
      const hookShown = hookShownPair[0]
      const setHookShown = hookShownPair[1]
      const draftPair = React.useState({})
      const draft = draftPair[0]
      const setDraft = draftPair[1]
      // Aide ( ? ) de l'en-tête : rouvre l'accueil « première automation »
      // (l'onboarding maquette) même quand la liste n'est plus vide.
      const guidePair = React.useState(false)
      const guide = guidePair[0]
      const setGuide = guidePair[1]
      const howOpenPair = React.useState(false)
      const howOpen = howOpenPair[0]
      const setHowOpen = howOpenPair[1]
      const deadRef = React.useRef(false)
      const msgTimer = React.useRef(null)
      // Redraws when the menu's watcher learns that a run started or ended.
      const menuBump = React.useState(0)[1]
      React.useEffect(() => KB_MENU_STATE.subscribe(() => menuBump((n) => n + 1)), [])
      const toast = (m) => {
        setMsg(m)
        try { if (msgTimer.current !== null) clearTimeout(msgTimer.current) } catch (e) { /* timer */ }
        try { msgTimer.current = setTimeout(() => { if (deadRef.current === false) setMsg(null) }, 3200) } catch (e) { /* timer indisponible */ }
      }
      const refresh = async () => {
        try {
          const r = await host.call('kybers/tasks', { action: 'list' })
          if (deadRef.current === true) return
          if (r !== null && r !== undefined && r.ok === true) {
            const list = Array.isArray(r.tasks) === true ? r.tasks : []
            setTasks(list)
            setLoadErr(null)
            kbPublishTasks(list)
          } else setLoadErr(r !== null && r !== undefined && typeof r.error === 'string' ? kbTaskError(r.error, kbt) : 'HTTP error')
        } catch (e) { setLoadErr(errText(e)) /* the next poll retries */ }
      }
      React.useEffect(() => {
        deadRef.current = false
        const consume = async () => {
          let r = null
          try { r = await host.call('kybers/tasks', { action: 'list' }) } catch (e) { if (deadRef.current === false) setLoadErr(errText(e)); return }
          if (deadRef.current === true) return
          // A list the host could not give is reported (and the next poll retries); it used to be ignored.
          if (r === null || r === undefined || r.ok !== true || Array.isArray(r.tasks) !== true) { setLoadErr(r !== null && r !== undefined && typeof r.error === 'string' ? kbTaskError(r.error, kbt) : 'HTTP error'); return }
          setTasks(r.tasks)
          setLoadErr(null)
          kbPublishTasks(r.tasks)
          for (const t of r.tasks) {
            if (t === null || typeof t !== 'object' || t.pendingFire !== true) continue
            try {
              const before = []
              try { const snap = sessionsSvc.list.getSnapshot(); if (snap !== null && snap !== undefined && Array.isArray(snap.ids) === true) before.push.apply(before, snap.ids) } catch (e) {}
              try { kbShellStartSession() } catch (e) {}
              const text = typeof t.prompt === 'string' ? t.prompt : ''
              kbAwaitNewSession(before, (sid, isNew) => { try { kbPrefillDraft(text, 0, sid, isNew === false) } catch (e) {} }, () => { try { kbPrefillDraft(text, 0) } catch (e) {} })
              await host.call('kybers/tasks', { action: 'consume-fire', id: t.id })
              if (deadRef.current === false) toast(kbt('tasks.ran'))
            } catch (e) { /* prochaine boucle */ }
          }
        }
        consume()
        const iv = setInterval(consume, 15000)
        return () => { deadRef.current = true; clearInterval(iv) }
      }, [])
      const act = async (action, id, extra) => {
        const flight = action + ':' + String(id)
        if (kbActInflight[flight] === true) return
        kbActInflight[flight] = true
        try {
          const r = await host.call('kybers/tasks', Object.assign({ action: action, id: id }, (extra !== null && extra !== undefined) ? extra : {}))
          if (r !== null && r !== undefined && r.ok === true) {
            if (action === 'run-now') toast(r.queued === true ? kbt('tasks.queued') : kbt('tasks.ran'))
            if (action === 'stop') toast(kbt('tasks.stop.asked'))
            if (action === 'delete') toast(kbt('tasks.deleted'))
            if (action === 'accept') toast(kbt('tasks.sug.added'))
            if (action === 'update') toast(kbt('tasks.interpreted'))
          } else if (r !== null && r !== undefined && typeof r.error === 'string') toast(kbTaskError(r.error, kbt))
        } catch (e) { toast(String((e !== null && typeof e === 'object' && e.message !== undefined) ? e.message : e)) }
        kbActInflight[flight] = false
        refresh()
      }
      // ── The certification gate and the initiative queue, as the page drives them
      // The gate record rides on the answer this page already polls (`list`, 15 s, `task.gate`), so no seam is subscribed and no
      // second request is written for it: the panel draws `kbGateOf(task)` and a record written elsewhere shows up at the next poll.
      // The six actions of the route are called from a click only — nothing here fires on mount but the queue's own read, once.
      const gateOpenPair = React.useState({})
      const gateOpen = gateOpenPair[0]
      const setGateOpen = gateOpenPair[1]
      const gatePhasePair = React.useState(null)
      const gatePhase = gatePhasePair[0]
      const setGatePhase = gatePhasePair[1]
      // The running flag of a trial is LOCAL state and deliberately not persisted: the proof, the record and the status live on the
      // host, so a reload mid-trial finds them again with one `trial-report` on the next expansion.
      const trialPair = React.useState(null)
      const trialRun = trialPair[0]
      const setTrialRun = trialPair[1]
      const trialTimer = React.useRef(null)
      const trialCalls = React.useRef(0)
      const initPair = React.useState({ phase: 'idle', items: [], cap: KB_INIT_MAX, at: 0, expanded: false, busy: null })
      const init = initPair[0]
      const setInit = initPair[1]
      // What waits for the person, for the Suggestions tab: the suggested automations and the ideas of Kaby. The tab is there while something waits; when the last one is dealt with, the page goes back to the automations.
      const initWaiting = (init.phase === 'ready' && Array.isArray(init.items) === true) ? kbInitView(init.items, init.cap).items.length : 0
      const waitingCount = (Array.isArray(tasks) === true ? kbSuggestedList(tasks).length : 0) + initWaiting
      React.useEffect(() => { if (section === 'suggestions' && Array.isArray(tasks) === true && waitingCount === 0) setSection('yours') }, [section, waitingCount, tasks])

      // The one refusal message a person reads: the host's string mapped to the family this page translates.
      const gateErr = (message) => {
        const family = kbGateError(message)
        // A refusal the page already knows ('task not found', 'runs in the cloud', 'frequent schedule'…) keeps its own message; the
        // gate families win, because they are the ones this surface exists for.
        if (family === 'other' && typeof message === 'string' && Object.prototype.hasOwnProperty.call(KB_TASK_ERRORS, message) === true) { toast(kbTaskError(message, kbt)); return }
        toast(kbt(KB_GATE_ERR_KEY[family]))
      }
      // One host call, one toast on refusal, and the record refreshed from the host afterwards: never an optimistic local state.
      const gateCall = async (action, id, extra) => {
        const flight = 'gate:' + action + ':' + String(id)
        if (kbActInflight[flight] === true) return null
        kbActInflight[flight] = true
        if (deadRef.current === false) setGatePhase(action)
        try {
          const r = await host.call('kybers/tasks', Object.assign({ action: action, id: id }, extra !== null && extra !== undefined ? extra : {}))
          if (r !== null && r !== undefined && r.ok === true) return r
          const message = r !== null && r !== undefined && typeof r.error === 'string' ? r.error : 'HTTP error'
          gateErr(message)
          return r !== null && r !== undefined ? r : null
        } catch (e) {
          toast(String(e !== null && typeof e === 'object' && e.message !== undefined ? e.message : e))
          return null
        } finally {
          kbActInflight[flight] = false
          if (deadRef.current === false) setGatePhase(null)
        }
      }
      // The person's own toggle wins for the session; the default is expanded exactly when a person is expected (a blocker, or a
      // decision to take). Never persisted: a reload comes back to the default.
      const gateOpenOf = (task) => {
        if (task === null || typeof task !== 'object') return false
        const chosen = gateOpen[String(task.id)]
        if (typeof chosen === 'boolean') return chosen
        const rec = kbGateOf(task)
        if (rec.status === 'static-failed' || rec.status === 'awaiting-approval') return true
        return trialRun !== null && trialRun.id === task.id
      }
      const gateSetOpen = (task, value) => {
        if (task === null || typeof task !== 'object') return
        setGateOpen((prev) => Object.assign({}, prev, { [String(task.id)]: value === true }))
      }
      // The gesture of every switch: an unapproved automation opens the review instead of flipping. No host call is made, so a
      // permissive fallback has nowhere to hide; the toast says why, in the person's language.
      const gateReview = (task) => {
        if (task === null || typeof task !== 'object') return
        gateSetOpen(task, true)
        toast(kbt('tasks.gate.activate.gated'))
      }
      const gateToggle = async (task) => {
        if (task === null || typeof task !== 'object') return
        const r = await gateCall('toggle', task.id, { active: task.active === false })
        if (r === null || r.ok !== true) {
          if (kbGateError(r !== null && r !== undefined && typeof r.error === 'string' ? r.error : '') === 'approval') gateReview(task)
        }
        refresh()
      }
      const gateCheck = async (task) => {
        await gateCall('gate-check', task.id, null)
        refresh()
      }
      const stopTrialPoll = () => {
        try { if (trialTimer.current !== null) clearTimeout(trialTimer.current) } catch (e) { /* timer */ }
        trialTimer.current = null
      }
      React.useEffect(() => () => { stopTrialPoll() }, [])
      // `trial-report` takes the id and nothing else, and answers the proof. It is asked every 2 s, at most 30 times for one trial;
      // it stops on a proof whose outcome is not `open`, on unmount, and while the tab is hidden (the proof waits on the host).
      const trialPoll = (id, n) => {
        stopTrialPoll()
        trialCalls.current = n
        if (deadRef.current === true) return
        if (n > 30) { setTrialRun(null); return }
        trialTimer.current = setTimeout(async () => {
          trialTimer.current = null
          if (deadRef.current === true) return
          if (typeof document !== 'undefined' && document.hidden === true) { setTrialRun(null); return }
          let r = null
          try { r = await host.call('kybers/tasks', { action: 'trial-report', id: id }) } catch (e) { r = null }
          if (deadRef.current === true) return
          const report = r !== null && r !== undefined && r.ok === true && r.report !== null && typeof r.report === 'object' ? r.report : null
          const open = report !== null && report.outcome !== null && typeof report.outcome === 'object' && report.outcome.state === 'open'
          if (report !== null) setTrialRun({ id: id, report: report })
          if (open === true) { trialPoll(id, trialCalls.current + 1); return }
          setTrialRun(null)
          refresh()
        }, 2000)
      }
      const gateTrial = async (task) => {
        const r = await gateCall('trial-start', task.id, null)
        refresh()
        if (r === null || r.ok !== true) return
        setTrialRun({ id: task.id, report: null })
        trialPoll(task.id, 1)
      }
      // `approve` carries the three fields B3 requires and this page invents none of them: the person's decision, the record's own
      // revision (the one on screen), and the automation. The answer carries the gate only; the task comes back with the next list.
      const gateDecide = async (task, decision) => {
        if (decision !== 'grant' && decision !== 'refuse') return
        const rec = kbGateOf(task)
        if (rec.rev === null) { toast(kbt('tasks.gate.err.other')); return }
        const r = await gateCall('approve', task.id, { decision: decision, rev: rec.rev })
        if (r !== null && r.ok === true) toast(kbt(decision === 'grant' ? 'tasks.gate.approved.toast' : 'tasks.gate.refused.toast'))
        refresh()
      }
      const gateAskRefuse = (task) => setConfirm({
        title: kbt('tasks.gate.refuse.title'),
        body: kbt('tasks.gate.refuse.body'),
        confirmLabel: kbt('tasks.gate.refuse'),
        onConfirm: async () => { await gateDecide(task, 'refuse') },
      })
      // The queue: read once on mount and after every human answer, never faster than 30 s. An `unknown action` means this host has
      // no queue at all (the block is not drawn); any other refusal is drawn as one line, never as an empty frame.
      const loadInit = async (force) => {
        if (force !== true && Date.now() - init.at < 30000) return
        let r = null
        try { r = await host.call('kybers/tasks', { action: 'queue list' }) } catch (e) { r = null }
        if (deadRef.current === true) return
        if (r !== null && r !== undefined && r.ok === true && Array.isArray(r.items) === true) {
          setInit((prev) => Object.assign({}, prev, { phase: 'ready', items: r.items, cap: Number.isSafeInteger(r.cap) === true ? r.cap : KB_INIT_MAX, at: Date.now(), busy: null }))
          return
        }
        const family = kbGateError(r !== null && r !== undefined && typeof r.error === 'string' ? r.error : '')
        setInit((prev) => Object.assign({}, prev, { phase: family === 'unknown-action' ? 'unavailable' : 'error', at: Date.now(), busy: null }))
      }
      React.useEffect(() => { loadInit(true) }, [])
      const initAskText = (item) => kbt('tasks.init.title') + ' — ' + String(item.title)
      const initAct = async (item, status) => {
        if (init.busy !== null) return
        setInit((prev) => Object.assign({}, prev, { busy: item.id }))
        let r = null
        try { r = await host.call('kybers/tasks', { action: 'queue act', id: item.id, status: status }) } catch (e) { r = null }
        if (r === null || r === undefined || r.ok !== true) gateErr(r !== null && r !== undefined && typeof r.error === 'string' ? r.error : '')
        else if (status === 'asked') { try { kbStartChatText(initAskText(item)) } catch (e) { /* no chat to open: the answer is recorded */ } }
        await loadInit(true)
      }
      // Cloner (28/09, gabarit) : l'action `create` de l'hôte re-sanitise
      // l'entrée et régénère id/createdAt/updatedAt/history/lastRun/nextRun —
      // on ne transmet donc QUE la définition, sans l'identité ni l'historique
      // de la tâche d'origine. Le suffixe du nom passe par i18n.
      const cloneTask = async (a) => {
        const t = a._t
        const nom = (String(a.name || t.id) + kbt('kbui.action.clone.suffix')).slice(0, 120)
        toast(kbe('Cloning…'))
        try {
          const r = await host.call('kybers/tasks', { action: 'create', task: kbCloneDefinition(t, nom) })
          if (r !== null && r !== undefined && r.ok === true) toast(kbe('Automation cloned: ') + nom)
          else toast(kbe('Clone refused: ') + ((r !== null && r !== undefined && typeof r.error === 'string') ? kbTaskError(r.error, kbt) : kbe('unknown reason')))
        } catch (e) { toast(kbe('Clone refused: ') + errText(e)) }
        refresh()
      }
      // Exporter : le JSON de la tâche réelle (id en tête de nom de fichier,
      // l'id est déjà un slug).
      const exportTask = (a) => {
        const t = a._t
        try {
          const blob = new Blob([JSON.stringify(kbExportTask(t), null, 2)], { type: 'application/json' })
          const url = URL.createObjectURL(blob)
          const dl = document.createElement('a')
          dl.href = url
          dl.download = String(t.id || 'automation') + '.automation.json'
          document.body.appendChild(dl)
          dl.click()
          dl.remove()
          try { URL.revokeObjectURL(url) } catch (e2) { /* fuite bénigne */ }
          toast(kbe('Export started'))
        } catch (e) { toast(kbe('Export failed')) }
      }
      // « Edit → chat » (V-19): a NEW chat, the way « Create » opens one (the draft names the automation-creator skill), with the
      // automation as it stands, so the person says what to change in words and sends. The form stays the manual way; it is also
      // what opens when no chat can be started from here.
      const editInChat = (t) => {
        try { kbStartChatText(kbEditChatText(t, kbt, kbBoardLocale())) } catch (e) { setModal(t) }
      }

      // Discover: a template opens a NEW chat where the automation-creator skill asks the questions of the template.
      const useTemplate = (tpl) => {
        try { kbStartChatText(kbTplChatText(tpl, kbt, kbTplPick, kbTplLangName(kbLangResolve()))) } catch (e) { toast(kbt('tasks.tpl.nochat')) }
      }
      // Team: « Propose to team… » (a row, or the menu of the page of an automation) opens the Team tab with the Propose sheet on that automation.
      const proposeTask = (id) => { setDetail(null); setNodeSel(null); setSection('team'); setProposeReq({ taskId: id, n: Date.now() }) }
      // Team: the cloud computer an installed copy is sent to follows the page's own « Where it runs » order (linked and paused here first).
      const cloudLink = async (id, cloud, onLinked) => {
        let r = null
        try { r = await host.call('kybers/tasks', { action: 'cloud-link', id, cloud }) } catch (e) { r = null }
        if (r?.ok && onLinked) onLinked(r.task?.cloud)
        return r !== null && r !== undefined && r.ok === true
      }

      const list = kbTasksList(tasks)
      const sug = kbSuggestedList(tasks)
      const runIds = (KB_MENU_STATE.get('tasks') !== null && Array.isArray(KB_MENU_STATE.get('tasks').ids) === true) ? KB_MENU_STATE.get('tasks').ids : []
      const askDelete = (id, name, core) => setConfirm({
        title: kbt('tasks.delete.title').replace('{name}', String(name)),
        body: kbt('tasks.delete.body') + (core === true ? ' ' + kbt('tasks.delete.core') : ''),
        confirmLabel: kbt('tasks.delete'),
        onConfirm: async () => { await act('delete', id); if (detail === id) setDetail(null) },
      })
      // The shared skeleton (see KB_SKEL_CSS): the card, the real header and rows with the SAME grid as the real ones, bones inside.
      // The header of the List, shared by the skeleton and the real list: one grid (see .kba-lcard), so a column header always sits over its cells.
      const kbaListHead = () => h('div', { key: 'hd', className: 'kba-rowline kba-rowline-head' },
        h('div', { className: 'kba-rowhead' },
          h('span', { className: 'kba-tabver' }, kbt('tasks.col.name')),
          h('span', { className: 'kba-tabver' }, kbt('tasks.col.trigger')),
          h('span', { className: 'kba-tabver' }, kbt('tasks.col.state')),
          h('span', { className: 'kba-tabver' }, kbt('tasks.col.success')),
          h('span', { className: 'kba-tabver' }, kbt('tasks.col.sessions'))),
        h('span', null),
        h('span', { className: 'kba-oncol' }, h('span', { className: 'kba-tabver' }, kbt('tasks.col.on'))))
      const kbaSkeleton = () => kbSkelWrap(kbt('tasks.loading'), 'kba-card kba-lcard', [
        kbaListHead(),
        [0, 1, 2, 3].map((i) => h('div', { key: 'r' + i, className: 'kba-rowline kb-sk-row' },
          h('div', { className: 'kba-rowbtn', style: { cursor: 'default' } },
            h('span', { style: { display: 'flex', flexDirection: 'column', gap: '3px' } }, kbBone(i % 2 === 0 ? '62%' : '48%', 13), kbBone('36%', 10)),
            kbBone('72%', 12), kbBone('70%', 12), kbBone('60%', 12), kbBone(20, 12)),
          h('span', null),
          h('span', { className: 'kba-oncol' }, kbBone(34, 20, 'pill'))))])
      const kbaLoadError = () => h('div', { className: 'kba-card' },
        h('div', { className: 'kba-banner', role: 'alert' },
          h('div', { style: { flex: 1, minWidth: 0 } }, h('b', null, kbt('tasks.load.error.title')), h('span', null, String(loadErr))),
          h('button', { type: 'button', className: 'kba-btn pri', 'data-kb': 'tasks-retry', onClick: () => { setLoadErr(null); setTasks(null); refresh() } }, kbt('tasks.retry'))))
      const items = list.map((t) => {
        const hist = Array.isArray(t.history) === true ? t.history : []
        const last = hist.length > 0 ? hist[hist.length - 1] : null
        // The newest line that is not a trial: a tick the gate skipped (nothing ran) must not read as « No session » (UJ-167).
        const lastLine = hist.slice().reverse().find((e) => e !== null && typeof e === 'object' && e.status !== 'trial') || null
        const cloudLinked = t.cloud !== null && t.cloud !== undefined && typeof t.cloud === 'object'
        const cloudBad = cloudLinked === true && kbwRunBad(kbwRunLast(cloudRunsPair[0][t.cloud.computerId], t.id)) === true
        const cloudWait = cloudLinked === true && kbwPending(cloudAsksPair[0][t.cloud.computerId], t.id).length > 0
        const cloudHist = cloudLinked === true ? kbwHistoryOf(cloudRunsPair[0][t.cloud.computerId], t.id) : null
        const newest = kbRunsOf(t.history)[0]
        const failed = (last !== null && last.status === 'error') || cloudBad === true || (cloudLinked !== true && newest !== undefined && newest.sessionId !== null && kbRunState(newest, kbRunSummary(newest, listSums)) === 'failed')
        let lastLabel = kbt('tasks.no.session')
        let lastCls = ''
        if (runIds.indexOf(t.id) >= 0) { lastLabel = kbt('tasks.board.chip.running'); lastCls = 'run' }
        else if (cloudLinked === true) { lastLabel = kbt(cloudWait === true ? 'kbwr.row.cloudWait' : kbwDirty(t) === true ? 'kbwr.row.cloudDirty' : cloudBad === true ? 'kbwr.row.cloudFailed' : 'kbwr.row.cloud').replace('{name}', () => String(t.cloud.name)); lastCls = cloudWait === true || kbwDirty(t) === true ? 'cloudwarn' : cloudBad === true ? 'fail' : 'cloud' }
        else if (kbOnceDone(t) === true) { lastLabel = failed ? kbt('tasks.failed.at').replace('{when}', kbWhenOf(last.at)) : kbe('Done'); lastCls = failed ? 'fail' : 'ok' }
        else if (t.active === false) { lastLabel = kbt('tasks.paused'); lastCls = '' }
        else if (failed) { lastLabel = kbt('tasks.failed.at').replace('{when}', kbWhenOf(last.at)); lastCls = 'fail' }
        else if (lastLine !== null && lastLine.status === 'skipped') { lastLabel = kbt(lastLine.error === 'approval required' ? 'tasks.skipped.approval' : 'tasks.skipped.at').replace('{when}', kbWhenOf(lastLine.at)); lastCls = 'fail' }
        else if (t.lastRun !== null && t.lastRun !== undefined) { lastLabel = kbWhenOf(t.lastRun) + ' \u00b7 ' + kbt('tasks.list.ok'); lastCls = 'ok' }
        const parts = kbTriggerParts(t, kbt, kbBoardLocale(), kbMachineTz())
        return {
          id: t.id, name: kbCoreName(t, kbTplPick) || t.id, core: kbCoreOf(t) !== null, team: kbTaskWho(t, kbt) + (t.cloud !== null && t.cloud !== undefined && typeof t.cloud === 'object' ? ' \u00b7 ' + kbt('kbwr.row.sub').replace('{name}', () => String(t.cloud.name)) : '') + (kbtaRowMark(t) !== '' ? ' · ' + kbtaRowMark(t) : ''), trigger: parts.label, tip: parts.tip, hooked: parts.hooked, active: t.active !== false,
          sessions: cloudHist !== null ? cloudHist.length : hist.filter((e) => e !== null && typeof e === 'object' && e.status !== 'trial' && e.status !== 'skipped').length, succ: kbRunBars(cloudHist !== null ? cloudHist : t.history, listSums), lastLabel: lastLabel, lastCls: lastCls, failed: failed === true || t.pendingFire === true, _t: t,
          weight: kbLdRowWeight(machineLoadPair[0], t, runIds.indexOf(t.id) >= 0, Date.now()),
        }
      })
      // The suggestions waiting for Add, in a dashed card above the list, in every view: the same look as the suggested skills.
      // Each row says, in three short lines, what the automation does, why Kaby proposes it and when; \u00ab See details \u00bb unfolds the steps in the row, and the full editor is one link inside it.
      const sugRow = (t) => {
        const sum = kbSuggestionSummary(t)
        const trig = kbTriggerParts(t, kbt, kbBoardLocale(), kbMachineTz())
        const open = sugOpen[t.id] === true
        const detailId = 'kba-sugd-' + String(t.id)
        const line = (key, label, text) => h('div', { className: 'kba-sugline', 'data-kb': 'suggested-' + key }, h('span', { className: 'kba-suglab' }, label), text)
        return h('div', { key: t.id, className: 'kba-sugrow', 'data-kb': 'suggested-row' },
          h('div', { className: 'kba-sugmain' },
            h('div', { className: 'kba-sugname' }, h('span', { className: 'kb-ping', 'aria-hidden': 'true' }), h('span', { className: 'kba-ell', title: t.name }, t.name), h('span', { className: 'kba-sugchip' }, kbt('tasks.sug.chip'))),
            sum.what !== '' ? line('what', kbt('tasks.sug.what'), sum.what) : null,
            sum.why !== '' ? line('why', kbt('tasks.sug.why'), sum.why) : null,
            line('when', kbt('tasks.sug.when'), trig.label)),
          h('div', { className: 'kba-sugacts' },
            h('button', { type: 'button', className: 'kb8-primary kba-sugbtn', 'data-kb': 'suggested-add', title: kbt('tasks.sug.safe'), onClick: () => act('accept', t.id) }, kbt('tasks.sug.add')),
            h('button', { type: 'button', className: 'kb-task-btn kba-sugbtn', 'data-kb': 'suggested-more', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': detailId, onClick: () => setSugOpen((cur) => Object.assign({}, cur, { [t.id]: !open })) }, kbt(open ? 'tasks.sug.less' : 'tasks.sug.more')),
            h('button', { type: 'button', className: 'kb-task-btn kba-sugbtn', 'data-kb': 'suggested-discard', onClick: () => act('delete', t.id) }, kbt('tasks.sug.discard'))),
          open ? h('div', { id: detailId, className: 'kba-sugdetail', role: 'region', 'aria-label': t.name, 'data-kb': 'suggested-detail' },
            sum.steps.length > 0 ? h('div', { className: 'kba-suglab' }, kbt('tasks.sug.steps')) : null,
            sum.steps.length > 0 ? h(sum.numbered === true ? 'ol' : 'ul', { className: 'kba-sugsteps' }, sum.steps.map((s, i) => h('li', { key: i }, s))) : null,
            sum.extra > 0 ? h('div', { className: 'kba-sugline' }, kbt('tasks.sug.extra').replace('{n}', () => String(sum.extra))) : null,
            sum.seen !== '' ? line('seen', kbt('tasks.sug.seen'), sum.seen) : null,
            line('how', kbt('tasks.sug.how'), kbTaskWho(t, kbt)),
            h('div', { className: 'kba-sugsafe' }, kbt('tasks.sug.safe')),
            h('button', { type: 'button', className: 'kba-suglink', 'data-kb': 'suggested-edit', onClick: () => { setDetail(t.id); setTab('flow'); setNodeSel(null) } }, kbt('tasks.sug.editfull'))) : null)
      }
      const sugEl = (section === 'suggestions' && sug.length > 0) ? h('div', { className: 'kba-card kba-lcard kba-sugcard', 'data-kb': 'suggested-block', role: 'region', 'aria-label': kbt('tasks.sug.title') }, sug.map(sugRow)) : null
      // The initiative cards of Yours, right under the suggested card: Kaby's bounded queue of drafts, each with the proof it came
      // from. A host that does not know the queue action draws no block at all (degradation, not failure); a queue that could not be
      // read draws one line. Nothing here creates or switches anything on: a card opens a chat, which is the whole point.
      const initView = kbInitView(init.items, init.cap)
      const initEl = (section !== 'suggestions' || init.phase === 'idle' || init.phase === 'unavailable')
        ? null
        : h(KbInitiativeCards, {
          view: initView,
          unavailable: init.phase === 'error',
          expanded: init.expanded === true,
          busy: init.busy !== null,
          onAsk: (it) => initAct(it, 'asked'),
          onDrop: (it) => initAct(it, 'dropped'),
          onMore: (v) => setInit((prev) => Object.assign({}, prev, { expanded: v === true })),
        })
      const activeCount = items.filter((a) => a.active === true).length
      const attentionCount = items.filter((a) => a.failed === true).length
      const auFavOf = (a) => kbFavOn(auFavs, 'automations', a.id) === true
      // Lecture de la barre : une seule facette active à la fois (« Toutes » =
      // types vide), recherche normalisée (accents retirés) sur le nom, étoile
      // sur le magasin partagé kybernos.favorites.v1 scope `automations`.
      const autoTypesRaw = (Array.isArray(tbAuto[0].types) === true) ? tbAuto[0].types : []
      const autoType = autoTypesRaw.indexOf('all') >= 0 ? 'all' : (autoTypesRaw.length > 0 ? autoTypesRaw[0] : 'all')
      const autoQuery = kbNorm(String(tbAuto[0].query || '').trim())
      const filteredSorted = items.filter((a) => {
        if (!avMatches(a, tbAuto[0], auFavOf(a))) return false
        if (tbAuto[0].fav === true && auFavOf(a) !== true) return false
        if (autoType === 'active' && a.active !== true) return false
        if (autoType === 'attention' && a.failed !== true) return false
        if (autoQuery !== '' && kbNorm(a.name).indexOf(autoQuery) < 0) return false
        return true
      })
      // Dernière activité réelle de la tâche : `lastRun` du host (horodatage
      // ISO), sinon la dernière entrée d'historique. Une date absente ou
      // illisible compte 0 — elle part donc en fin de liste au tri « Activité
      // la plus récente », jamais en tête.
      const auRecency = (a) => {
        const t0 = (a !== null && a !== undefined && a._t !== null && typeof a._t === 'object') ? a._t : null
        if (t0 === null) return 0
        let best = 0
        const cand = [t0.lastRun, (Array.isArray(t0.history) === true && t0.history.length > 0) ? t0.history[t0.history.length - 1].at : null]
        for (const c of cand) {
          if (typeof c !== 'string' || c.length === 0) continue
          const d = new Date(c).getTime()
          if (Number.isFinite(d) === true && d > best) best = d
        }
        return best
      }
      // Sens EFFECTIF : sans dirTouched, le sens par défaut de la barre (desc)
      // mettrait le tri A → Z à l'envers dès la première ouverture. Les critères sont appliqués dans leur ordre explicite.
      const autoDir = (tbAuto[0].dirTouched === true)
        ? (tbAuto[0].dir === 'asc' ? 'asc' : 'desc')
        : (tbAuto[0].sort === 'name' ? 'asc' : 'desc')
      // Le bandeau de la barre lit `state.dir` : lui passer la vue dérivée (même
      // contrat que Projets), sinon il annonçait « Nom Z → A » pendant que la
      // liste triait A → Z.
      const tbAutoView = Object.assign({}, tbAuto[0], { dir: autoDir, viewMode: boardView })
      const filtered = filteredSorted.slice().sort((x, y) => {
        for (const criterion of avOrder(tbAutoView)) {
          const r = criterion.sort === 'sessions' ? x.sessions - y.sessions
            : criterion.sort === 'recent' ? auRecency(x) - auRecency(y)
              : String(x.name).localeCompare(String(y.name), kbLocaleTag())
          if (r) return r * (criterion.dir === 'asc' ? 1 : -1)
        }
        return String(x.name).localeCompare(String(y.name), kbLocaleTag())
      })

      const t = (detail !== null) ? list.concat(sug).filter((x) => x === detail || x.id === detail)[0] || null : null
      const wfSums = kbUseRunSums(t !== null ? t.history : null, 5)
      const wfUses = kbRunUses(t !== null ? t.history : null, wfSums, 5)
      const appLogos = kbUseAppLogos()
      if (t !== null) {
        // ── écran détail : sessions réelles + workflow Text·Flow·Code
        const textVal = draft[t.id] !== undefined ? draft[t.id] : (typeof t.prompt === 'string' ? t.prompt : '')
        const dirty = draft[t.id] !== undefined && draft[t.id] !== t.prompt
        const gr = kbTaskNodes(t)
        const cards = kbTaskCards(gr.nodes, wfUses)
        const nodeIx = nodeSel !== null ? gr.nodes.findIndex((n) => n.id === nodeSel) : -1
        const node = nodeIx >= 0 ? gr.nodes[nodeIx] : null
        const codeLines = kbTaskCode(t)
        // The webhook is a trigger of the workflow, not a tab of its own: its card is on the canvas and its settings are in the panel of
        // that card (the address is hidden until the person asks for it). A workflow without one offers to add it in the schedule's panel.
        const trig = (t.trigger !== null && t.trigger !== undefined && typeof t.trigger === 'object') ? t.trigger : null
        const hooked = trig !== null && trig.type === 'webhook'
        const hookUrl = (hooked === true && typeof trig.hookId === 'string')
          ? String(window.location.origin) + kbApiBase() + '/hooks?hook=' + trig.hookId
          : ''
        const hookSecret = (hooked === true && typeof trig.secret === 'string') ? trig.secret : ''
        const genHook = () => {
          if (kbHookBusy === true) return
          kbHookBusy = true
          host.call('kybers/tasks', { action: 'hook-generate', id: t.id }).then((r) => {
            if (r !== null && r !== undefined && r.ok === true) { setHookShown(false); setNodeSel('hook'); refresh(); toast(kbt('tasks.hook.generated')) }
            else toast((r !== null && r !== undefined && typeof r.error === 'string') ? kbTaskError(r.error, kbt) : kbt('tasks.hook.err'))
          }).catch((e) => toast(String(e))).finally(() => { kbHookBusy = false })
        }
        const testHook = () => {
          if (hookUrl === '') return
          fetch(hookUrl, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hook-secret': hookSecret }, body: JSON.stringify({ test: true, at: new Date().toISOString() }) })
            .then((r) => r.json())
            .then((j) => { toast(j !== null && j.ok === true ? kbt('tasks.hook.tested') : (j !== null && typeof j.error === 'string' ? kbTaskError(j.error, kbt) : kbt('tasks.hook.err'))) })
            .catch(() => toast(kbt('tasks.hook.err')))
        }
        const copyUrl = () => {
          try { navigator.clipboard.writeText(hookUrl).then(() => toast(kbt('tasks.hook.copied')), () => {}) } catch (e) { /* clipboard unavailable */ }
        }
        const copySecret = () => {
          try { navigator.clipboard.writeText(hookSecret).then(() => toast(kbt('tasks.hook.secretCopied')), () => {}) } catch (e) { /* clipboard unavailable */ }
        }
        const revokeHook = () => {
          if (kbHookBusy === true) return
          kbHookBusy = true
          host.call('kybers/tasks', { action: 'hook-revoke', id: t.id }).then((r) => {
            if (r !== null && r !== undefined && r.ok === true) { setNodeSel(null); setHookShown(false); refresh(); toast(kbt('tasks.hook.revoked')) }
            else toast((r !== null && r !== undefined && typeof r.error === 'string') ? kbTaskError(r.error, kbt) : kbt('tasks.hook.err'))
          }).catch((e) => toast(String(e))).finally(() => { kbHookBusy = false })
        }
        const hookBlock = h('div', { className: 'kba-nc-sec', 'data-kb': 'hook-panel' },
          h('span', { className: 'v' }, kbt('tasks.hook.intro')),
          h('span', { className: 'k' }, kbt('tasks.hook.url')),
          h('code', { className: 'kba-nc-code kba-hookurl', 'data-kb': 'hook-url' }, hookUrl),
          h('span', { className: 'k' }, kbt('tasks.hook.secret')),
          h('code', { className: 'kba-nc-code kba-hookurl', 'data-kb': 'hook-secret' }, hookShown === true ? hookSecret : '••••••••••••'),
          h('span', { className: 'kba-hookrow' },
            h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'hook-copy', onClick: copyUrl }, kbt('tasks.hook.copy')),
            h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'hook-reveal', onClick: () => setHookShown(hookShown !== true) }, kbt(hookShown === true ? 'tasks.hook.hide' : 'tasks.hook.reveal')),
            h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'hook-copy-secret', onClick: copySecret }, kbt('tasks.hook.copySecret')),
            h('button', { type: 'button', className: 'kba-btn pri', 'data-kb': 'hook-test', onClick: testHook }, kbt('tasks.hook.test'))),
          h('span', { className: 'kba-hookrow' },
            h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'hook-regen', onClick: () => setConfirm({ title: kbt('tasks.hook.regen.title'), body: kbt('tasks.hook.regen.body'), confirmLabel: kbt('tasks.hook.regen'), onConfirm: async () => { genHook() } }) }, kbt('tasks.hook.regen')),
            h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'hook-revoke', onClick: () => setConfirm({ title: kbt('tasks.hook.revoke.title'), body: kbt('tasks.hook.revoke.body'), confirmLabel: kbt('tasks.hook.revokeBtn'), onConfirm: async () => { revokeHook() } }) }, kbt('tasks.hook.revokeBtn'))),
          h('span', { className: 'v dim' }, kbt('tasks.hook.local')))
        const schedBlock = h('div', { className: 'kba-nc-sec', 'data-kb': 'sched-panel' },
          h('span', { className: 'kba-hookrow' }, h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'sched-edit', onClick: () => setModal(t) }, kbt('tasks.editsched'))),
          (hooked === true ? null : h('span', { className: 'v dim' }, kbt('tasks.hook.none'))),
          (hooked === true ? null : h('span', { className: 'kba-hookrow' }, h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'hook-add', onClick: genHook }, kbt('tasks.hook.create')))))
        // What the runs used for a step: the model, the Agent Team, and what the step's own text names (a skill, an app or a teammate).
        const stepUses = (node !== null && (node.how === 'ai' || node.how === 'act'))
          ? (() => {
            const men = kbStepMentions(node.full, wfUses)
            const row = (k, v) => h('span', { key: k, className: 'kba-urow' }, h('b', null, kbt('tasks.uses.' + k)), v)
            const named = men.skills.map((x) => x.name).concat(men.apps.map((x) => x.name), men.agents.map((x) => x.name))
            return h('div', { className: 'kba-nc-sec', 'data-kb': 'step-uses' },
              h('span', { className: 'k' }, kbt('tasks.uses.panel')),
              (wfUses.read === 0 ? h('span', { className: 'v dim' }, kbt('tasks.uses.none')) : [
                (wfUses.models.length > 0 ? row('model', wfUses.models.map((m) => m.name + (m.provider !== '' ? ' (' + m.provider + ')' : '')).join(', ') + ' \u00b7 ' + kbt(wfUses.chosen === true ? 'tasks.uses.chosen' : 'tasks.uses.default')) : null),
                (wfUses.agents.length > 0 ? row('agents', wfUses.agents.map((a) => a.name + (a.model !== '' ? ' \u00b7 ' + a.model : '')).join(', ')) : null),
                (named.length > 0 ? row('named', named.join(', ')) : null)]))
          })()
          : null
        const panelEl = node === null ? null : h('div', { className: 'kba-nodecard', 'data-kb': 'flow-node-panel' },
          h('div', { className: 'kba-nc-head' },
            h('span', { className: 'kba-cc cc-' + node.c }, node.ic),
            h('span', { className: 'kba-tabver mono' }, kbt('tasks.flow.kind.' + node.c)),
            (node.guard === true ? h('span', { className: 'kba-nc-guard' }, kbt('tasks.flow.guard')) : null),
            h('span', { style: { flex: 1 } }),
            h('button', { type: 'button', className: 'kba-nc-x', 'aria-label': kbt('tasks.flow.close'), onClick: () => setNodeSel(null) }, '✕')),
          h('span', { className: 't' }, node.l),
          h('span', { className: 's' }, node.s),
          (node.how === 'hook' ? hookBlock : null),
          (node.how === 'trg' ? schedBlock : null),
          (node.full !== '' && node.how !== 'trg' ? h('div', { className: 'kba-nc-sec' }, h('span', { className: 'k' }, kbt('tasks.flow.what')), h('span', { className: 'v' }, node.full)) : null),
          h('div', { className: 'kba-nc-sec' }, h('span', { className: 'k' }, kbt('tasks.flow.how')), h('span', { className: 'v' }, kbt('tasks.flow.how.' + node.how)),
            (node.how === 'ai' || node.how === 'act' ? h('code', { className: 'kba-nc-code' }, (node.how === 'ai' ? 'ai.run' : 'tools.call') + '(' + kbt('tasks.flow.step') + ' ' + node.ic + ')') : null)),
          stepUses,
          h('div', { className: 'kba-nc-foot' },
            h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'flow-prev', disabled: nodeIx <= 0, onClick: () => setNodeSel(gr.nodes[Math.max(0, nodeIx - 1)].id) }, '‹ ' + kbt('tasks.flow.prev')),
            h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'flow-next', disabled: nodeIx >= gr.nodes.length - 1, onClick: () => setNodeSel(gr.nodes[Math.min(gr.nodes.length - 1, nodeIx + 1)].id) }, kbt('tasks.flow.next') + ' ›')),
          (node.how === 'ai' || node.how === 'act' ? h('button', { type: 'button', className: 'kba-btn', style: { alignSelf: 'flex-start' }, onClick: () => { setView('text'); setNodeSel(null) } }, kbt('tasks.edittext')) : null))
        // Flow, Text and Code are three ways to read the same workflow: three quiet icons in the toolbar of the frame, Flow first; the text stays the source.
        const viewBtn = (v, icn) => h('button', { key: v, type: 'button', className: 'kbfc-tb', 'aria-pressed': view === v ? 'true' : 'false', 'data-kb': 'view-' + v, title: kbt('tasks.view.' + v), 'aria-label': kbt('tasks.view.' + v), onClick: () => { setView(v); if (v !== 'flow') setNodeSel(null) } }, Icon(icn, 15))
        const viewBtns = [viewBtn('flow', 'flowView'), viewBtn('text', 'textView'), viewBtn('code', 'codeView')]
        const frame = (inner) => h('div', { className: 'kbfc kbfc-frame', 'data-kb': 'flow-frame' }, h('div', { className: 'kbfc-body' }, inner), h('div', { className: 'kbfc-tools' }, viewBtns), h('span', { className: 'kbfc-note' }, kbt('tasks.flow.hint')))
        const folderOf = (() => { const c = kbWsChoice(t.workspaceHint, kbPinsSnapshots().items); return c.kind === 'ws' ? c.name : kbt(c.kind === 'gone' ? 'tasks.ws.meta.gone' : 'tasks.ws.meta.dedicated') })()
        const sheetProps = { key: t.id, task: t, uses: wfUses, sums: wfSums, logos: appLogos, scheduleLabel: kbScheduleLabel(t), nextRun: t.nextRun ? kbWhenOf(t.nextRun) : '', machineTz: kbMachineTz(), folderText: folderOf, steps: kbTaskSteps(t).length,
          onEditChat: () => editInChat(t), onEditText: () => { setView('text'); setTab('flow'); setNodeSel(null) }, onEdit: () => setModal(t), onWorkflow: () => setTab('flow'), onSessions: () => setTab('sessions'),
          onCreateHook: () => { setTab('flow'); genHook() }, onShowHook: () => { setTab('flow'); setNodeSel('hook') },
          whereBody: h(KbWhereTab, { key: t.id, bare: true, task: t, computers: computersPair[0].list, connected: computersPair[0].connected === true, tasks: tasks,
            link: (cloud, onLinked) => cloudLink(t.id, cloud, onLinked),
            setTeam: async (team) => { let r = null; try { r = await host.call('kybers/tasks', { action: 'team-set', id: t.id, team }) } catch (e) { r = null } return r !== null && r !== undefined && r.ok === true },
            onChanged: refresh }) }
        const autoSettings = kbAutoSheetOf(t)
        const autoRow = (k, label, value, extra) => h('div', { key: k, className: 'kba-autoset-row', 'data-kb': 'detail-setting-' + k },
          h('span', { className: 'kba-autoset-k' }, label),
          h('span', { className: 'kba-autoset-v' }, value),
          extra || null)
        const versionsAllowed = moduleMode && !t.cloud && !t.published && !t.suggested && !kbIsReminder(t)
        const autoSettingsEl = h('div', { className: 'kba-autoset', 'data-kb': 'detail-settings' },
          h('section', { className: 'kba-card kba-sheet-card' },
            h('div', { className: 'kba-sheet-ch' }, Icon('settings', 15), h('span', null, kbt('tasks.autoset.title'))),
            h('div', { className: 'kba-autoset-rows' },
              autoRow('name', kbt('tasks.autoset.name'), kbCoreName(t, kbTplPick) || t.id, h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'detail-setting-edit', onClick: () => setModal(t) }, kbt('tasks.autoset.edit'))),
              autoRow('schedule', kbt('tasks.autoset.schedule'), kbScheduleLabel(t)),
              autoRow('workspace', kbt('tasks.autoset.workspace'), folderOf),
              autoRow('chat', kbt('tasks.autoset.chat'), autoSettings.chat === 'home' ? kbt('tasks.autoset.chat.same') : kbt('tasks.autoset.chat.new')))),
          h('section', { className: 'kba-card kba-sheet-card' },
            h('div', { className: 'kba-sheet-ch' }, Icon('monitor', 15), h('span', null, kbt('tasks.autoset.where'))),
            h('div', { className: 'kba-autoset-body' }, sheetProps.whereBody)),
          h('section', { className: 'kba-card kba-sheet-card' },
            h('div', { className: 'kba-sheet-ch' }, Icon('link', 15), h('span', null, kbt('tasks.autoset.webhook'))),
            h('div', { className: 'kba-autoset-acts' },
              autoSettings.hooked
                ? h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'detail-hook-show', onClick: () => { setTab('flow'); setNodeSel('hook') } }, kbt('tasks.autoset.hook.show'))
                : h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'detail-hook-create', onClick: () => { setTab('flow'); genHook() } }, kbt('tasks.autoset.hook.create')))),
          h('section', { className: 'kba-card kba-sheet-card' },
            h('div', { className: 'kba-sheet-ch' }, Icon('copy', 15), h('span', null, kbt('tasks.autoset.copy'))),
            h('div', { className: 'kba-autoset-acts' },
              h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'detail-clone', onClick: () => cloneTask({ _t: t, name: kbCoreName(t, kbTplPick) || t.id }) }, kbt('tasks.autoset.duplicate')),
              h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'detail-export', onClick: () => exportTask({ _t: t, name: kbCoreName(t, kbTplPick) || t.id }) }, kbt('tasks.autoset.export')))),
          h('section', { className: 'kba-card kba-sheet-card' },
            h('div', { className: 'kba-sheet-ch' }, Icon('trash', 15), h('span', null, kbt('tasks.autoset.danger'))),
            h('div', { className: 'kba-autoset-acts' },
              h('button', { type: 'button', className: 'kba-btn kba-danger', 'data-kb': 'detail-delete', onClick: () => askDelete(t.id, kbCoreName(t, kbTplPick) || t.id, kbCoreOf(t) !== null) }, kbt('tasks.autoset.delete')))),
          versionsAllowed
            ? h('section', { className: 'kba-card kba-sheet-card', 'data-kb': 'detail-versions' },
              h('div', { className: 'kba-sheet-ch' }, Icon('gitBranch', 15), h('span', null, kbt('tasks.autoset.versions'))),
              h(KbTaskVersions, { key: t.id, task: t, onCreated: refresh, notify: toast }))
            : null)
        const tabRunsCount = kbt('tasks.tab.sessions').replace('{n}', String(t.cloud !== null && t.cloud !== undefined && typeof t.cloud === 'object' ? kbwRunsFor(cloudRunsPair[0][t.cloud.computerId], t.id).length : kbRunsOf(t.history).length))
        const tabRunsLabel = kbt('tasks.tab.runsCount').replace('{n}', String(t.cloud !== null && t.cloud !== undefined && typeof t.cloud === 'object' ? kbwRunsFor(cloudRunsPair[0][t.cloud.computerId], t.id).length : kbRunsOf(t.history).length))
        const bodyEl = tab === 'overview'
          ? h(KbAutoSheet, sheetProps)
          : tab === 'safety'
          ? h(KbAutoSheet, Object.assign({}, sheetProps, { key: t.id + '-safety', only: ['safety', 'cost'] }))
          : tab === 'settings'
          ? autoSettingsEl
          : tab === 'sessions'
          ? (() => {
            const localPane = h(KbRunsPane, {
              key: t.id,
              runs: kbRunsOf(t.history),
              sel: typeof runSel[t.id] === 'string' ? runSel[t.id] : null,
              onSelect: (key) => setRunSel(Object.assign({}, runSel, { [t.id]: key })),
              onOpenChat: (id) => { try { uiWorkspaceSvc.openSession(id) } catch (er) { /* navigation unavailable */ } },
              approvalLabel: t.approvals === 'auto' ? kbt('tasks.auto') : kbt('tasks.ask'),
              taskId: t.id,
              emptyText: kbt('tasks.sessions.empty').replace('{trigger}', kbScheduleLabel(t)),
            })
            return t.cloud !== null && t.cloud !== undefined && typeof t.cloud === 'object'
              ? h(KbCloudSessions, { key: t.id, task: t, computers: computersPair[0].list, localCount: kbRunsOf(t.history).length, local: localPane })
              : localPane
          })()
          : h('div', { className: 'kba-flowwrap' }, kbUsesStrip(wfUses, appLogos),
            (view === 'text' ? frame(h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 } },
                  (dirty === true ? h('div', { className: 'kba-dirty' },
                    h('span', { className: 'kba-kdot wait' }),
                    h('span', { style: { flex: 1 } }, kbt('tasks.dirty')),
                    h('button', { type: 'button', className: 'kba-btn', onClick: () => { const d = Object.assign({}, draft); delete d[t.id]; setDraft(d) } }, kbt('tasks.revert')),
                    h('button', { type: 'button', className: 'kba-btn pri', onClick: () => { const d = Object.assign({}, draft); delete d[t.id]; setDraft(d); act('update', t.id, { task: { prompt: textVal, name: t.name, schedule: t.schedule, active: t.active, notify: t.notify, approvals: t.approvals } }) } }, kbt('tasks.interpret'))) : null),
                  h('textarea', { className: 'kba-textarea', 'aria-label': 'Workflow text', spellCheck: 'false', value: textVal, onChange: (e) => { const v = e.target === null || e.target === undefined ? '' : e.target.value; const d = Object.assign({}, draft); d[t.id] = v; setDraft(d) } })))
              : view === 'flow' ? h('div', { className: 'kba-flowrow' },
                h(KbFlowCanvas, { nodes: cards, links: gr.links, selId: nodeSel, onSelect: (id) => setNodeSel(nodeSel === id ? null : id), storeKey: 'wf.' + t.id, fitHeight: 640, note: kbt('tasks.flow.hint.planned'), extra: [h('span', { key: 'sep', className: 'kbfc-sep' })].concat(viewBtns) }),
                panelEl)
                : frame(h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 } },
                      h('div', { className: 'kba-derived' },
                        h('span', { className: 'kba-kdot ok' }),
                        h('span', { style: { flex: 1 } }, kbt('tasks.code.readonly')),
                        h('span', { className: 'mono', style: { fontSize: 11.5 } }, 'TypeScript')),
                      h('div', { className: 'kba-code' },
                        h('div', { className: 'kba-codein' },
                          codeLines.map((l, i) => {
                            const cm = /^\s*\/\//.test(l)
                            return h('div', { key: i, className: 'kba-ln' + (cm ? ' cm' : '') },
                              h('i', null, String(i + 1)),
                              h('span', null, l.trim()))
                          })))))))
        return h('div', { className: 'kba-detail' },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--dsw-alias-label-secondary)', flexWrap: 'wrap' } },
            h('button', { type: 'button', className: 'kba-crumb', onClick: () => { setDetail(null); setNodeSel(null) } }, kbt('tasks.module.yours')),
            h('span', null, '/'),
            h('span', { style: { color: 'var(--dsw-alias-label-primary)' } }, kbCoreName(t, kbTplPick) || t.id)),
          h('div', { className: 'kba-dhead' },
            h('span', { className: 'kba-trigger-icon', style: { width: 34, height: 34 } }, Icon('zap', 16)),
            h('div', { className: 'kba-dtitle' },
              h('h1', null, kbCoreName(t, kbTplPick) || t.id),
              h('div', { className: 'kba-dmeta' }, kbScheduleLabel(t, true)
                + ' \u00b7 ' + (t.cloud !== null && t.cloud !== undefined && typeof t.cloud === 'object' ? kbt('kbwr.runson').replace('{name}', () => String(t.cloud.name)) : kbt('tasks.runson.local'))
                + ' \u00b7 ' + (() => { const c = kbWsChoice(t.workspaceHint, kbPinsSnapshots().items); return c.kind === 'ws' ? kbt('tasks.ws.meta').replace('{name}', () => c.name) : kbt(c.kind === 'gone' ? 'tasks.ws.meta.gone' : 'tasks.ws.meta.dedicated') })()
                + ' \u00b7 ' + (t.approvals === 'auto' ? kbt('tasks.auto') : kbt('tasks.ask'))
                + (t.nextRun ? ' \u00b7 ' + kbt('tasks.next').replace('{when}', kbWhenOf(t.nextRun)) : ''))),
            h(KbGateBadge, { gate: kbGateOf(t), hidden: t.cloud !== null && t.cloud !== undefined && typeof t.cloud === 'object' }),
            h(KbGateCount, { gate: kbGateOf(t), hidden: t.cloud !== null && t.cloud !== undefined && typeof t.cloud === 'object' }),
            h('span', { role: 'switch', 'aria-checked': (t.active !== false) ? 'true' : 'false', 'aria-label': kbt('tasks.toggle.aria'), className: 'kba-toggle' + (t.active !== false ? ' on' : ''), tabIndex: 0, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (kbGateToggleIntent(kbGateOf(t), t) === 'review') gateReview(t); else gateToggle(t) } }, onClick: () => { if (kbGateToggleIntent(kbGateOf(t), t) === 'review') gateReview(t); else gateToggle(t) } },
              h('span', { className: 'kba-toggle-knob' })),
            // While a run of it is going, the button that starts one gives way to the one that stops it (cancels the turn; the person's own messages in that chat are kept).
            (runIds.indexOf(t.id) >= 0
              ? h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'detail-stop', style: { color: 'var(--dsw-alias-state-error-primary)' }, onClick: () => act('stop', t.id) }, Icon('square', 12), ' ', kbt('tasks.stoprun'))
              : h('button', { type: 'button', className: 'kba-btn', onClick: () => act('run-now', t.id) }, Icon('play', 13), ' ', kbt('tasks.runnow'))),
            h(KbMoreMenu, { label: kbt('tasks.more'), items: [
              { kb: 'detail-edit-chat', icon: Icon('messageSquare', 14), label: kbt('tasks.edit.chat.act'), run: () => editInChat(t) },
              { kb: 'detail-schedule', icon: Icon('clock', 14), label: kbt('tasks.editsched'), run: () => setModal(t) },
              ...(team.phase !== 'absent' ? [{ kb: 'detail-propose', icon: Icon('users', 14), label: kbt('kbta.propose.menu'), run: () => proposeTask(t.id) }] : []),
              null,
              { kb: 'detail-delete', icon: Icon('trash', 14), label: kbt('tasks.delete'), danger: true, run: () => askDelete(t.id, kbCoreName(t, kbTplPick) || t.id, kbCoreOf(t) !== null) }] })),
          // The gate of this automation, ABOVE the tabs so it stays readable on all three. Collapsed it is one strip: the status,
          // the three rungs and the one step a person is expected to take. Expanded it holds the checks, the trial and its proof,
          // and the two decisions — the only way to an approval is the click on `gate-approve`.
          kbIsReminder(t) === true ? null : h(KbGatePanel, {
            key: 'gate',
            gate: kbGateOf(t),
            task: t,
            cloud: t.cloud !== null && t.cloud !== undefined && typeof t.cloud === 'object',
            open: gateOpenOf(t),
            phase: gatePhase,
            running: trialRun !== null && trialRun.id === t.id,
            onOpen: (v) => gateSetOpen(t, v),
            onCheck: () => gateCheck(t),
            onTrial: () => gateTrial(t),
            onApprove: () => gateDecide(t, 'grant'),
            onActivate: () => gateToggle(t),
            onRefuse: () => gateAskRefuse(t),
          }),
          h('div', { className: 'kba-sub', role: 'tablist', 'data-kb': 'detail-tabs' },
            h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'overview' ? 'true' : 'false', className: tab === 'overview' ? 'on' : '', 'data-kb': 'tab-overview', onClick: () => setTab('overview') }, kbt('tasks.tab.overview')),
            h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'flow' ? 'true' : 'false', className: tab === 'flow' ? 'on' : '', 'data-kb': 'tab-flow', onClick: () => setTab('flow') }, kbt('tasks.tab.steps')),
            h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'sessions' ? 'true' : 'false', className: tab === 'sessions' ? 'on' : '', 'data-kb': 'tab-sessions', 'aria-label': tabRunsLabel, title: tabRunsCount, onClick: () => setTab('sessions') }, kbt('tasks.tab.runs')),
            h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'safety' ? 'true' : 'false', className: tab === 'safety' ? 'on' : '', 'data-kb': 'tab-safety', onClick: () => setTab('safety') }, kbt('tasks.tab.safety')),
            h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'settings' ? 'true' : 'false', className: tab === 'settings' ? 'on' : '', 'data-kb': 'tab-settings', onClick: () => setTab('settings') }, kbt('tasks.tab.settings'))),
          h('div', { className: 'kba-body' }, bodyEl),
          (msg !== null ? h('div', { className: 'kba-toast', role: 'status' }, h('span', { className: 'kba-kdot ok' }), h('span', { style: { flex: 1 } }, msg), h('button', { type: 'button', 'aria-label': kbt('tasks.dismiss'), onClick: () => setMsg(null) }, '\u2715')) : null),
          (confirmAsk !== null ? h(KbConfirm, { title: confirmAsk.title, body: confirmAsk.body, confirmLabel: confirmAsk.confirmLabel, onConfirm: confirmAsk.onConfirm, onClose: () => setConfirm(null) }) : null),
          (modal !== null ? h(KbTaskModal, { task: modal, onClose: () => setModal(null), onSaved: (m) => { setModal(null); toast(m); refresh() } }) : null))
      }

      // Start Here (the onboarding shown to an empty account and reopened by 「 ? 」):
      // three steps that match the 28 December mockup. Every action really exists:
      // Tell Kaby opens the automation-creator chat, See the templates opens Discover,
      // and How it works shows the checks, the trial and the person's yes.
      const debuterAutomation = () => {
        try { kbStartChatText(kbt('tasks.wiz.chat.launch')) } catch (e) { /* chat unavailable: nothing else to open */ }
      }
      const kbaOnboard = (avecFermeture) => h('section', { className: 'kba-onboard', 'data-kb': 'automations-onboarding', 'aria-label': kbt('tasks.onboard.aria') },
        (avecFermeture === true ? h('button', { type: 'button', className: 'kba-ob-close', 'data-kb': 'automation-help-close', 'aria-label': kbt('tasks.help.close'), title: kbt('tasks.help.close'), onClick: () => setGuide(false) }, '\u2715') : null),
        h('span', { className: 'kba-ob-badge', 'aria-hidden': 'true' }, Icon('bot', 18)),
        h('h2', { className: 'kba-ob-title' }, kbt('tasks.home.start.title')),
        (avecFermeture === true ? h('p', { className: 'kba-ob-sub kba-ob-lead', 'data-kb': 'automation-help-lead' }, kbt('tasks.subtitle')) : null),
        h('p', { className: 'kba-ob-sub', 'data-kb': 'automation-onboard-sub' }, kbt('tasks.onboard.sub')),
        h('ol', { className: 'kba-ob-steps' },
          h('li', { className: 'kba-ob-step', 'data-kb': 'onboard-tell' },
            h('span', { className: 'kba-ob-num', 'aria-hidden': 'true' }, '1'),
            h('span', { className: 'kba-ob-steptxt' },
              h('strong', null, kbt('tasks.home.start.step1.title')),
              h('span', null, kbt('tasks.home.start.step1.desc'))),
            h('button', { type: 'button', className: 'kba-btn pri', 'data-kb': 'new-automation-onboard', onClick: debuterAutomation }, kbt('tasks.home.start.step1.btn'))),
          h('li', { className: 'kba-ob-step', 'data-kb': 'onboard-templates' },
            h('span', { className: 'kba-ob-num', 'aria-hidden': 'true' }, '2'),
            h('span', { className: 'kba-ob-steptxt' },
              h('strong', null, kbt('tasks.home.start.step2.title')),
              h('span', null, kbt('tasks.home.start.step2.desc'))),
            h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'onboard-templates-btn', onClick: () => { setGuide(false); setSection('discover') } }, kbt('tasks.home.start.step2.btn'))),
          h('li', { className: 'kba-ob-step', 'data-kb': 'onboard-how' },
            h('span', { className: 'kba-ob-num', 'aria-hidden': 'true' }, '3'),
            h('span', { className: 'kba-ob-steptxt' },
              h('strong', null, kbt('tasks.home.start.step3.title')),
              h('span', null, kbt('tasks.home.start.step3.desc'))),
            h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'onboard-how-btn', onClick: () => setHowOpen(true) }, kbt('tasks.home.start.step3.btn')))),
        h('span', { className: 'kba-ob-ctanote', 'data-kb': 'automation-onboard-note' }, kbt('tasks.onboard.note')))

      // ── écran liste : tâches réelles uniquement
      // Action primaire du gabarit : `trailing` de la barre quand elle est là,
      // `.kb6-headacts` sinon (liste vide → pas de barre) — même position.
      const boardEl = boardView === 'list' ? null : h(KbBoardBoundary, { key: boardView, onList: () => tbAuto[1]({ viewMode: 'list' }) },
        boardView === 'cards'
          ? h(KbAutoCards, { load: machineLoadPair[0], tasks: filtered.map((a) => a._t), onOpen: (id) => { setDetail(id); setTab('overview'); setNodeSel(null) }, onToggle: (t) => act('toggle', t.id, { active: t.active === false }), onGateReview: (t) => gateReview(t) })
          : h(KbAutoBoard, {
          view: boardView, tasks: filtered.map((a) => a._t), rawTasks: tasks, loadErr: loadErr, load: machineLoadPair[0],
          onRetry: () => { setLoadErr(null); refresh() },
          act: act, toast: toast,
          openSession: (sid) => { try { uiWorkspaceSvc.openSession(sid) } catch (er) { /* navigation indisponible */ } },
          openTask: (id) => { setDetail(id); setTab('sessions'); setNodeSel(null) },
        }))
      // The tabs (list item 07, mockup 2026-11-24): Suggestions with its count first while something waits, then the automations (« Active » on a phone, where the tab is short), the Journal, Discover, and the Team segment.
      const autoTabs = [
        list.length > 0 ? { id: 'home', label: kbt('tasks.home.title') } : null,
        waitingCount > 0 ? { id: 'suggestions', label: kbt('tasks.tab.suggestions').replace('{n}', String(waitingCount)) } : null,
        { id: 'yours', label: kbt(kbOnPhone() === true ? 'tasks.tab.active' : 'tasks.tab.yours') },
        list.length > 0 ? { id: 'journal', label: kbt('tasks.tab.journal') } : null,
        { id: 'discover', label: kbt('tasks.tab.discover') },
      ]
      // The Journal: what each automation did last, newest first, in the words of the list (a paused or failed one says so); a row opens the automation on its sessions.
      const kbaJournal = () => h('div', { className: 'kba-card kba-lcard kba-jcard', 'data-kb': 'automations-journal' },
        kbJournalOrder(items).map((a) => h('button', { key: a.id, type: 'button', className: 'kba-jrow', 'data-kb': 'journal-row', onClick: () => { setDetail(a.id); setTab('sessions'); setNodeSel(null) } },
          h('span', { className: 'kba-jname kba-ell', title: a.name }, a.name),
          h('span', { className: 'kba-jwhen' + (a.lastCls !== '' ? ' ' + a.lastCls : '') }, a.lastLabel))))
      const autoActions = [
        h('button', { type: 'button', key: 'new', className: 'kb8-primary kba-new-btn', 'data-kb': 'new-automation', onClick: () => { try { kbStartChatText(kbt('tasks.wiz.chat.launch')) } catch (e) { /* chat unavailable: nothing else to open */ } } },
          Icon('plus', 14), ' ', kbt('kbui.create')),
      ]
      const autoToolbar = list.length > 0 && section === 'yours'
        ? h(KbToolbar, {
          page: true,
          barScope: 'automations', automationViews: true,
          state: tbAutoView,
          onUpdate: onAutoUpdate,
          views: ['columns', 'calendar', 'cards', 'list'],
          viewLabels: true,
          hideSort: boardView === 'columns' || boardView === 'calendar',
          searchPlaceholder: kbt('kbui.search.task'),
          sortOptions: [{ id: 'name', label: kbt('kbui.sort.az') }, { id: 'sessions', label: kbt('tasks.sort.mostsessions') }, { id: 'recent', label: kbt('tasks.sort.recent') }],
          facets: { type: { options: [
            { id: 'all', label: kbt('tasks.filter.all'), count: list.length },
            { id: 'active', label: kbt('tasks.filter.active'), count: activeCount },
            { id: 'attention', label: kbt('tasks.filter.attention'), count: attentionCount },
          ] } },
          total: items.length, shown: filtered.length,
          trailing: moduleMode ? null : autoActions,
        })
        : null
      const mainContent = (
        (section === 'suggestions' ? (sug.length === 0 && initEl === null ? h('div', { className: 'kba-card' }, h('div', { className: 'kba-empty', 'data-kb': 'suggestions-empty' }, kbt('tasks.sug.tabempty'))) : null)
          : section === 'settings' ? h(KbAutomationsSettings, {
            onOpenRules: () => { setDetail(null); setNodeSel(null); setSection('rules') },
            onOpenTeam: team.phase !== 'absent' ? () => { setDetail(null); setNodeSel(null); setSection('team') } : null,
            teamPending: team.phase === 'ready' && team.counts ? team.counts.pending : 0,
          })
          : moduleMode && section !== 'discover' && section !== 'team' && loadErr !== null ? kbaLoadError()
          : moduleMode && (section === 'rules' || section === 'journal') && tasks === null ? kbaSkeleton()
          : section === 'rules' ? h(KbAutomationRules, { items, refresh, onOpen: (id) => { setDetail(id); setTab('overview'); setNodeSel(null) } })
          : section === 'home' && loadErr !== null ? kbaLoadError()
          : section === 'home' && (list.length > 0 || sug.length > 0 || initWaiting > 0) ? h(KbAutomationHome, {
            tasks: items.map((item) => ({ ...item._t, name: item.name })), sums: listSums, onList: () => setSection('yours'), moduleFrame: moduleMode,
            suggestions: sug, initiatives: initView.items, waitingCount,
            onTell: debuterAutomation,
            onTemplates: () => { setGuide(false); setDetail(null); setNodeSel(null); setSection('discover') },
            onHow: () => setHowOpen(true),
            onSuggestions: () => { setDetail(null); setNodeSel(null); setSection('suggestions') },
            onAcceptSuggestion: (id) => act('accept', id),
            onDiscardSuggestion: (id) => act('delete', id),
            onOpen: (row) => {
              const task = list.find((entry) => entry.id === row.id)
              if (!task) return
              if (row.reason === 'approval') gateSetOpen(task, true)
              setTab(row.reason === 'failure' || row.reason === 'started' ? 'sessions' : 'overview')
              setNodeSel(null)
              setDetail(task.id)
            },
          })
          : section === 'journal' ? (list.length === 0 ? h('div', { className: 'kba-empty' }, kbt('tasks.module.noRuns')) : kbaJournal())
          : section === 'team' ? h(KbTeamAutomations, { sum: team, tasks, computers: computersPair[0].list, connected: computersPair[0].connected === true, req: proposeReq, onReq: () => setProposeReq(null), notify: toast, refreshTasks: refresh, link: cloudLink, onOpenYours: () => { setSection('yours') } }) : section === 'discover' ? h(KbDiscover, { onUse: useTemplate }) : kbListState(tasks, loadErr) === 'loading' ? (boardView === 'list' ? kbaSkeleton() : kbBoardSkeleton(boardView)) : kbListState(tasks, loadErr) === 'error' ? kbaLoadError() : (list.length === 0 || filtered.length === 0)
          ? (list.length === 0
            ? kbaOnboard(false)
            : h('div', { className: 'kba-card' }, h('div', { className: 'kba-empty' }, kbt('tb.empty.title'))))
          : (boardEl !== null ? boardEl : h('div', { className: 'kba-card kba-lcard', 'data-av-hide': (tbAutoView.hidden || []).join(' '), style: { '--av-grid': ['minmax(0,1.3fr)', ...avFields.filter(id => !(tbAutoView.hidden || []).includes(id)).map(id => id === 'sessions' ? '82px' : 'minmax(0,1fr)')].join(' '), '--av-narrow': ['minmax(0,1.3fr)', ...avFields.slice(0, 2).filter(id => !(tbAutoView.hidden || []).includes(id)).map(() => 'minmax(0,1fr)')].join(' ') } },
            kbaListHead(),
            filtered.map((a, i) => h('div', { key: a.id, className: 'kba-rowline' + kbIn(i) },
              h('button', { type: 'button', className: 'kba-rowbtn', onClick: () => { setDetail(a.id); setTab('overview'); setNodeSel(null) } },
                h('span', { className: 'kba-namecell' }, h('span', { className: 'kba-name', title: a.name }, a.name, a._t.cloud !== null && a._t.cloud !== undefined && typeof a._t.cloud === 'object' ? h('span', { className: 'kbwr-mark', 'data-kb': 'row-cloud', title: kbt('kbwr.row.mark'), role: 'img', 'aria-label': kbt('kbwr.row.mark') }, Icon('cloud', 13)) : null, a.core === true ? h('span', { className: 'kbm-tag kba-coremark', 'data-tone': 'info', 'data-kb': 'row-core', title: kbt('tasks.core.tip') }, kbt('tasks.core.mark')) : null), h('span', { className: 'kba-team', title: a.team }, a.team)),
                h('span', { className: 'kba-trgcell' }, h('span', { className: 'kba-trigger-icon' }, Icon('zap', 12)), h('span', { className: 'kba-trg-stack' }, h('span', { className: 'kba-ell', title: a.tip !== '' ? a.trigger + ' · ' + a.tip : a.trigger }, a.trigger), a.hooked === true ? h('span', { className: 'kba-team' }, kbt('tasks.trigger.plushook')) : null)),
                a.weight !== null ? kbLdStateCell(a) : h('span', { className: 'kba-last' + (a.lastCls !== '' ? ' ' + a.lastCls : '') + (kbtaRowShared(a._t, team) !== null ? ' kbta-wraprow' : '') }, a.lastCls === 'run' ? h('span', { className: 'kb-spin', role: 'status', 'aria-label': a.lastLabel }) : h('span', { className: 'kba-kdot ' + a.lastCls }), h('span', { className: 'kba-ell', title: a.lastLabel }, a.lastLabel), kbtaRowShared(a._t, team), h(KbGateBadge, { gate: kbGateOf(a._t), hidden: a._t.cloud !== null && a._t.cloud !== undefined && typeof a._t.cloud === 'object' }), h(KbGateCount, { gate: kbGateOf(a._t), hidden: a._t.cloud !== null && a._t.cloud !== undefined && typeof a._t.cloud === 'object' })),
                h('span', { className: 'kba-succ', 'data-kb': 'row-success' },
                  (a.succ.pct === null ? h('span', { className: 'kba-ell' }, '\u2014') : h('span', { className: 'kba-pct ' + (a.succ.pct >= 95 ? 'g' : (a.succ.pct >= 85 ? 'a' : 'r')) }, String(a.succ.pct) + '%')),
                  h('span', { className: 'kba-bars', 'aria-hidden': 'true' }, a.succ.bars.map((b, i) => h('i', { key: i, className: b === 'bad' ? 'x' : '' })))),
                h('span', { className: 'kba-td-num' }, String(a.sessions))),
              // The row's actions sit at the right, shown on hover and on focus (always on a touch screen): they used to stand to the
              // left of the name and push it away from its column.
              h('span', { className: 'kba-lacts' },
                h('button', { type: 'button', className: 'kb-favbtn', 'data-kb': 'action-edit-chat', title: kbt('tasks.edit.chat.act'), 'aria-label': kbt('tasks.edit.chat.aria').replace('{name}', () => a.name), onClick: (e2) => { e2.stopPropagation(); editInChat(a._t) } }, Icon('messageSquare', 13)),
                h('button', { type: 'button', className: 'kb-favbtn' + (auFavOf(a) === true ? ' on' : ''), 'data-kb': 'favorite-star', 'data-scope': 'automations', 'data-id': a.id, title: kbt(auFavOf(a) === true ? 'kbui.unfav' : 'kbui.fav'), 'aria-label': kbt(auFavOf(a) === true ? 'tasks.row.unfav' : 'tasks.row.fav').replace('{name}', () => a.name), onClick: (e2) => { e2.stopPropagation(); auFavToggle(a.id) } }, Icon('star', 13)),
                h('button', { type: 'button', className: 'kb-favbtn', 'data-kb': 'action-clone', title: kbt('kbui.action.clone'), 'aria-label': kbt('tasks.row.clone').replace('{name}', () => a.name), onClick: (e2) => { e2.stopPropagation(); cloneTask(a) } }, Icon('copy', 13)),
                h('button', { type: 'button', className: 'kb-favbtn', 'data-kb': 'action-export', title: kbt('kbui.action.export'), 'aria-label': kbt('tasks.row.export').replace('{name}', () => a.name), onClick: (e2) => { e2.stopPropagation(); exportTask(a) } }, Icon('download', 13)),
                (team.phase !== 'absent' ? h('button', { type: 'button', className: 'kb-favbtn', 'data-kb': 'action-propose', title: kbt('kbta.propose.menu'), 'aria-label': kbt('kbta.propose.row').replace('{name}', () => a.name), onClick: (e2) => { e2.stopPropagation(); proposeTask(a.id) } }, Icon('users', 13)) : null),
                h('button', { type: 'button', className: 'kb-favbtn kba-trash', 'data-kb': 'action-delete', title: kbt('tasks.delete'), 'aria-label': kbt('tasks.row.delete').replace('{name}', () => a.name), onClick: (e2) => { e2.stopPropagation(); askDelete(a.id, a.name, a.core === true) } }, Icon('trash', 13))),
              h('span', { role: 'switch', 'aria-checked': a.active === true ? 'true' : 'false', 'aria-label': kbt('tasks.row.toggle').replace('{name}', () => a.name), className: 'kba-toggle' + (a.active === true ? ' on' : ''), tabIndex: 0, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (kbGateToggleIntent(kbGateOf(a._t), a._t) === 'review') gateReview(a._t); else gateToggle(a._t) } }, onClick: () => { if (kbGateToggleIntent(kbGateOf(a._t), a._t) === 'review') gateReview(a._t); else gateToggle(a._t) } },
                h('span', { className: 'kba-toggle-knob' })))))))
      )
      const autoToasts = [
        (msg !== null ? h('div', { className: 'kba-toast', role: 'status' }, h('span', { className: 'kba-kdot ok' }), h('span', { style: { flex: 1 } }, msg), h('button', { type: 'button', 'aria-label': kbt('tasks.dismiss'), onClick: () => setMsg(null) }, '\u2715')) : null),
        (confirmAsk !== null ? h(KbConfirm, { title: confirmAsk.title, body: confirmAsk.body, confirmLabel: confirmAsk.confirmLabel, onConfirm: confirmAsk.onConfirm, onClose: () => setConfirm(null) }) : null),
        (howOpen === true ? h(KbAutoHowDialog, { onClose: () => setHowOpen(false) }) : null),
        (modal !== null ? h(KbTaskModal, { task: modal, onClose: () => setModal(null), onSaved: (m, extra) => { setModal(null); toast(m); refresh(); if (extra !== null && extra !== undefined && typeof extra.openWebhookOf === 'string') { setDetail(extra.openWebhookOf); setTab('flow'); setView('flow'); setNodeSel('hook') } } }) : null),
      ]
      // The module frame: the same rail and header as the native app screens, drawn by the shared pure renderers.
      // The standalone page (no Tables) keeps its own header, tabs and strip below, untouched.
      if (moduleMode) {
        const moduleTitle = kbDomainTitle('tasks', kbt('tasks.title'))
        const sideActive = section === 'yours' && boardView === 'calendar' ? 'calendar' : section
        const sideGo = (id) => {
          if (id === 'calendar') { setSection('yours'); tbAuto[1]({ viewMode: 'calendar' }); setDetail(null) }
          else { setSection(id); if (id === 'yours' && boardView === 'calendar') tbAuto[1]({ viewMode: 'list' }) }
          if (drawerOpen === true) {
            setDrawerOpen(false)
            try { if (menuBtnRef.current !== null) menuBtnRef.current.focus({ preventScroll: true }) } catch (e) { /* focus returns to the trigger */ }
          }
        }
        const sideRow = (id, iconName, label, badge) => h('button', {
          type: 'button', className: 'si' + (sideActive === id ? ' on' : ''), 'data-a': 'nav:' + id, 'data-kb': 'section-' + id,
          'aria-current': sideActive === id ? 'page' : undefined, 'aria-label': sideMini === true ? label : undefined, title: label, onClick: () => sideGo(id),
        }, Icon(iconName, 16), h('span', null, label), badge > 0 ? h('small', { className: 'kba-sidecnt' }, String(badge)) : null)
        const teamPending = team.phase === 'ready' && team.counts ? team.counts.pending : 0
        const sideRows = [
          { html: sideRow('home', 'house', kbt('tasks.home.title')), home: true },
          { html: sideRow('yours', 'zap', kbt('tasks.module.yours')) },
          { html: sideRow('journal', 'activity', kbt('tasks.tab.runs')) },
          { html: sideRow('calendar', 'calendar', kbt('tb.view.calendar')) },
          { html: sideRow('discover', 'layers', kbt('tasks.module.discover')) },
          { html: sideRow('settings', 'settings', kbt('tasks.module.settings')) },
        ].filter(Boolean)
        const sideLauncher = h(KbModuleActions, { id: 'tasks', title: moduleTitle, target: pageRef })
        const sideTop = h('div', { className: 'ah' },
          h('div', { className: 'appsw', 'data-kb': 'module-name' }, h('i', { className: 'kba-appico' }, Icon('zap', 15)), h('span', null, moduleTitle)))
        const allApps = kbe('All apps', 'Toutes les apps')
        const foldLabel = sideMini === true ? kbe('Expand the sidebar', 'Déplier le menu') : kbe('Collapse the sidebar', 'Replier le menu')
        const sideFooter = h('div', { className: 'sf' },
          h('button', { type: 'button', className: 'swt', 'data-a': 'apps', title: allApps, 'aria-label': allApps, onClick: () => { try { window.__KB_OPEN__({ view: 'applications' }) } catch (e) { /* no applications page from here */ } } },
            h('i', null, Icon('grid', 12)), h('span', null, allApps)),
          h('button', { type: 'button', className: 'sf-fold', 'data-a': 'sidefold', 'aria-expanded': sideMini !== true ? 'true' : 'false', 'aria-label': foldLabel, title: foldLabel, onClick: () => setSideMini(sideMini !== true) }, Icon('panelRight', 16)))
        const closeOnAsk = e => { if (drawerOpen && e.target.closest?.('.kb-ask')) setDrawerOpen(false) }
        const sideNode = h('aside', { ref: sideRef, id: 'kba-module-side', 'data-kb': 'module-side', 'aria-label': moduleTitle, onClick: closeOnAsk },
          ...moduleFrameSide(h, { top: sideTop, rows: sideRows, launcher: sideLauncher, footer: sideFooter }))
        // The empty « Yours » tab already shows the home the « ? » would open: there the button would do nothing visible, so it is not drawn (UJ-15).
        const moduleHelp = list.length === 0 && section === 'yours'
          ? (kbOnPhone() ? kbPagePill('automations', kbt('tasks.subtitle'), moduleTitle) : null)
          : h(KbHelpButton, { open: guide === true, dataKb: 'automation-help', title: kbt('tasks.help'), onClick: () => setGuide(guide === false) })
        const moduleActions = section === 'rules' || section === 'settings' ? null : h('div', { className: 'kba-hdacts' }, autoActions)
        const drawerButton = h('button', { type: 'button', ref: menuBtnRef, className: 'kba-burger', 'data-kb': 'module-menu', 'aria-label': kbe('Open the menu', 'Ouvrir le menu'), 'aria-controls': 'kba-module-side', 'aria-expanded': drawerOpen === true ? 'true' : 'false', onClick: () => setDrawerOpen(true) }, Icon('list', 20))
        const quickFrame = moduleFrameHeader(h, { icon: Icon('zap', 20), title: moduleTitle, menu: drawerButton, titleTools: moduleHelp, actions: moduleActions })
        const loadRow = h('div', { className: 'kbld-row kba-modload' }, h(KbLoadStrip, { load: machineLoadPair[0], computers: computersPair[0].list, computersAt: computersPair[0].at }))
        const loadLast = section === 'home' || section === 'suggestions'
        return h('div', { className: 'kba-root kba-module' + (sideMini === true ? ' kba-side-mini' : '') + (drawerOpen === true ? ' kba-drawer-open' : ''), 'data-kb': 'page-automations' },
          h('div', { className: 'kba-frame' },
            sideNode,
            drawerOpen === true ? h('button', { type: 'button', className: 'kba-scrim', tabIndex: -1, 'aria-label': kbe('Close the menu', 'Fermer le menu'), onClick: () => setDrawerOpen(false) }) : null,
            h('div', { className: 'kba-main' },
              quickFrame,
              h('div', { className: 'kba-mbody', ref: pageRef },
                (guide === true && !(list.length === 0 && section === 'yours') ? kbaOnboard(true) : null),
                autoToolbar && h('div', { className: 'kba-controls' }, autoToolbar),
                loadLast ? null : loadRow,
                sugEl,
                initEl,
                mainContent,
                loadLast ? loadRow : null),
              autoToasts)))
      }
      return h('div', { className: 'kba-root', 'data-kb': 'page-automations' },
        h('div', { className: 'kb6-headrow' },
          h('div', { className: 'kb6-headcol' },
            h('div', { className: 'kb6-titlerow' },
              h(KbHomeButton),
              h('h1', { className: 'kb6-title' }, kbDomainTitle('tasks', kbt('tasks.title'))),
              // The empty « Yours » tab already shows the home the « ? » would open: there the button would do nothing visible, so it is not drawn (UJ-15).
              // On a phone the home below is cut down to its three doors and its button, and the words that were around them wait behind this « ? ».
              (list.length === 0 && section === 'yours' ? (kbOnPhone() ? kbPagePill('automations', kbt('tasks.subtitle'), kbDomainTitle('tasks', kbt('tasks.title'))) : null) : h(KbHelpButton, { open: guide === true, dataKb: 'automation-help', title: kbt('tasks.help'), onClick: () => setGuide(guide === false) })))),
          h(KbSettingsGear, { page: 'kybernos-automations', dataKb: 'automations-settings' }),
          h(KbModuleActions, { id: 'tasks', title: kbDomainTitle('tasks', kbt('tasks.title')) }),
          (autoToolbar !== null ? autoToolbar : section === 'rules' || section === 'settings' ? null : h('div', { className: 'kb6-headacts' }, autoActions))),
        // Aide ( ? ) : l'accueil onboarding rouvre AU-DESSUS de la liste, sur chaque onglet ;
        // seul l'onglet « Yours » vide l'a déjà à l'écran (et n'a alors pas de « ? »).
        (guide === true && !(list.length === 0 && section === 'yours') ? kbaOnboard(true) : null),
        h('div', { className: 'kbld-row' },
          h(KbTabsBar, { dataKb: 'automations-sections', value: section, onChange: setSection, tabs: autoTabs, extra: [kbtaSegment(team, section, () => setSection('team'))] }),
          h(KbLoadStrip, { load: machineLoadPair[0], computers: computersPair[0].list, computersAt: computersPair[0].at })),
        sugEl,
        initEl,
        mainContent,
        autoToasts)
    }

    const KB_MOCK_SKILLS = [
      { name: 'Invoice chaser', repo: 'acme/invoice-chaser', desc: 'Builds a polite, escalating dunning email for each overdue invoice and stops on payment.', status: kbt('kbui.operational'), risk: 'Medium risk', health: [1, 1, 1, 1], tags: ['Private', kbt('kbui.documents'), 'v2.4.1'], kybers: '2 AI Agent Teams' },
      { name: 'Standup summarizer', repo: 'platon-oss/standup-summarizer', desc: 'Reads the raw activity feed and emits a chronological standup note with blockers.', status: 'Needs watching', risk: kbt('kbui.highrisk'), health: [1, 1, 0, 1], tags: ['Public', 'Communication', 'v1.9.0'], kybers: '2 AI Agent Teams' },
      { name: 'Churn radar', repo: 'acme/churn-radar', desc: 'Scores seat usage decay over the last 8 weeks and flags accounts drifting away.', status: 'Failing', risk: 'Medium risk', health: [0, 0, 0, 0], tags: ['Private', 'Data', 'v0.8.3'], kybers: '1 AI Agent Team' },
      { name: 'Changelog drafter', repo: 'acme/changelog-craft', desc: 'Consumes merged PR titles and turns them into a categorised changelog entry.', status: kbt('kbui.operational'), risk: kbt('kbui.highrisk'), health: [0, 1, 1, 1], tags: ['Private', kbt('kbui.documents'), 'v1.2.0'], kybers: '1 AI Agent Team' },
      { name: 'Onboarding prober', repo: 'platon-oss/onboard-probe', desc: 'Generates a 5-day activation checklist per workspace from the template and usage facts.', status: kbt('kbui.operational'), risk: kbt('kbui.highrisk'), health: [0, 1, 1, 1], tags: ['Public', 'Productivity', 'v2.0.0'], kybers: '2 AI Agent Teams' },
      { name: 'Web Scraper', repo: 'openskills/web-scraper', desc: 'Fetches and cleans a page into markdown, with configurable depth and rate limiting.', status: kbt('kbui.operational'), risk: 'Low risk', health: [0, 1, 1, 1], tags: ['Public', 'Developer', 'v3.0.2'], kybers: '1 AI Agent Team' },
    ]

    const KB_MOCK_DOCS = {
      folders: [
        { id: 'legal', name: 'Legal', sub: 'Contracts and articles', parent: null, color: '#7A3F7A', icon: 'settings', starred: false },
        { id: 'legal-2026', name: 'Contracts 2026', sub: '', parent: 'legal', color: '#8A4630', icon: 'fileText', starred: false },
        { id: 'design', name: 'Design', sub: 'Mockups and exports', parent: null, color: '#3F6B8A', icon: 'grid', starred: false },
        { id: 'chemistry', name: 'Chemistry 204', sub: 'Shared by Prof. Ravel · read only', parent: null, color: '#8A6A2E', icon: 'folder', starred: false },
      ],
      files: [
        { name: 'Product brief v4.pdf', modified: 'Yesterday, 16:20', size: '2.4 MB', share: 'Team', parent: null, icon: 'fileText', color: '#C93B4C', starred: true },
        { name: kbe('Budget forecast 2026.xlsx'), modified: 'Yesterday, 09:04', size: '780 KB', share: 'Private', parent: null, icon: 'grid', color: '#2F6B54', starred: false },
        { name: 'Architecture diagram.png', modified: '9 Aug', size: '3.1 MB', share: 'Link', parent: null, icon: 'folder', color: '#8A4630', starred: false },
        { name: 'Research notes.md', modified: '1 Aug', size: '18 KB', share: 'Private', parent: null, icon: 'fileText', color: '#5C5A54', starred: false },
        { name: 'Signed service contract.pdf', modified: '4 Aug', size: '1.2 MB', share: 'Private', parent: 'legal', icon: 'fileText', color: '#7A3F7A', starred: false },
        { name: 'Lab reactions.pdf', modified: '12 Aug', size: '900 KB', share: 'Read', parent: 'chemistry', icon: 'fileText', color: '#8A6A2E', starred: false },
      ],
    }


    // (Maquettes d'onglets projet supprimees : les onglets Threads, Documents,
    // Goals, Deliverables, Skills, Connectors et Budget ne montrent plus que des
    // donnees reelles, ou un etat vide explicite.)
    // ── Marketplace : 2 templates de test, manifest complet (kyber.yml + ui) ──
    // A template declares only skills that ship with the plugin (the `skills/<name>` folders of the bundles): the ones it used to name, `kyber-routing` and
    // `kyber-memory`, exist on no other machine, and Atlas flagged « Declares the skill … not among your installed skills » right after the first install (audit R-V-03).
    // test-marketplace-templates.mjs keeps it so.
    // A role names NO provider and NO model: `kybers/create` writes it with the model the person chose (index.js, kyber-roles.mjs), so a team never runs on a
    // model a plugin picked in advance; the same test keeps it so.
    const KB_MARKET_TEAMS = [
      {
        id: 'inbound-closer', name: 'Inbound Closer', color: '#c4712c', icon: 'line-chart', category: 'Sales',
        desc: 'Answers every inbound in under an hour, qualifies it and books the call.',
        mission: 'Takes an inbound lead end to end: qualifies it on fit, budget and timing, then books the call — and hands the rest to you.',
        topology: 'pipeline', tags: ['inbound', 'pipeline', 'crm'],
        skills: [],
        roles: [
          { id: 'qualifier', kind: 'scout', prompt: 'Score every inbound on fit, budget and timing within the hour. Ask at most two questions before deciding, and never let a qualified lead wait.' },
          { id: 'closer', kind: 'doer', prompt: 'Write the follow-ups and handle objections in the prospect\u2019s own words. Book the call as soon as intent is clear — never quote a price without Finance.' },
          { id: 'analyst', kind: 'checker', prompt: 'Keep the pipeline honest: flag what has not moved in seven days, say why, and propose the one action that unblocks it.' },
        ],
        stages: [
          { id: 'qualify', roles: ['qualifier'], mode: 'once', cap: 1, gate: false, inputs: [] },
          { id: 'compose', roles: ['closer', 'analyst'], mode: 'forEach', cap: 4, gate: false, inputs: ['qualify'] },
          { id: 'respond', roles: ['closer'], mode: 'once', cap: 1, gate: true, inputs: ['compose'] },
        ],
      },
      {
        id: 'research-desk', name: 'Research Desk', color: '#3f6b8a', icon: 'book-open', category: 'Research',
        desc: 'Primary sources, cited, synthesised into five minutes of reading.',
        mission: 'Reads the sources, keeps the notes, and turns a week of reading into one briefing — every claim separated from every fact.',
        topology: 'mapreduce', tags: ['sources', 'synthesis', 'briefing'],
        skills: [],
        roles: [
          { id: 'researcher', kind: 'scout', prompt: 'Gather primary sources, cite them, and separate what is established from what is claimed. Never paraphrase a number you have not read.' },
          { id: 'synthesist', kind: 'doer', prompt: 'Turn the findings into something a busy person can read in five minutes: one page, no filler, every claim linked to its source.' },
          { id: 'tutor', kind: 'checker', prompt: 'Check understanding with short exercises, and adapt the pace to what was actually retained — not to what was read.' },
        ],
        stages: [
          { id: 'source', roles: ['researcher'], mode: 'forEach', cap: 6, gate: false, inputs: [] },
          { id: 'synthesize', roles: ['synthesist'], mode: 'once', cap: 1, gate: false, inputs: ['source'] },
          { id: 'review', roles: ['tutor'], mode: 'once', cap: 1, gate: true, inputs: ['synthesize'] },
        ],
      },
      // Meme equipe que l App template `studencik` du depot kybernos
      // (core/templates/app-templates/studencik.json) : ingestion du corpus,
      // production d artefacts par lots, tutorat, planification, coaching.
      {
        id: 'studencik', name: 'Studencik', color: '#7C5CFF', icon: 'library', category: 'Education',
        desc: kbe('Drop your courses: the crew turns them into quizzes, flashcards and summaries you replay until you know them.'),
        mission: 'Takes a body of course material — uploaded documents or a Google Drive folder — sorts it by subject and chapter, then produces batches of replayable artifacts (quizzes, flashcards, summaries, sheets) and keeps the revision rhythm up to the exam.',
        topology: 'pipeline', tags: ['education', 'documents', 'artifacts', 'revision'],
        skills: [],
        roles: [
          { id: 'curator', kind: 'scout', prompt: 'Receive the course documents or connect the Drive, sort them by subject and chapter, then start the batch production. You organise and you check: you do not write the artifacts yourself. Say what you could not read instead of guessing it.' },
          { id: 'maker', kind: 'doer', prompt: 'Turn each chapter into a batch of replayable artifacts — quiz, flashcards, summary, sheet — following the shared artifact contract: a kind, a title, items, a payload per item. Name each file after its kind (`<subject>-quiz.json`, `<subject>-cards.json`, `<subject>-resume.json`, `<subject>-fiche.json`): Creations reads the kind from the name, not from the file, and a badly named artifact shows as raw JSON. Nothing that does not come from a document you really read: an invented quiz gets learned by heart.' },
          { id: 'tutor', kind: 'checker', prompt: 'Help with the Socratic method: never the answer straight away, one targeted question at a time. When the student stumbles twice on the same notion, ask the Maker for a targeted artifact rather than repeating the explanation.' },
          { id: 'planner', kind: 'doer', prompt: 'Cut the workload into sessions of 25 to 45 minutes with a single goal, order them by deadline and by weakness, and schedule spaced repetition at D+1, D+3, D+7 as active recall. An artifact that is never replayed is not a notion that is learned.' },
          { id: 'coach', kind: 'checker', prompt: 'Install one habit at a time, with a tiny entry threshold and a fixed trigger. Ask for facts (durations, sessions done) rather than intentions, and treat a broken streak as an accident to analyse, not as a failure.' },
        ],
        stages: [
          { id: 'ingest', roles: ['curator'], mode: 'once', cap: 1, gate: false, inputs: [] },
          { id: 'produce', roles: ['maker'], mode: 'forEach', cap: 6, gate: false, inputs: ['ingest'] },
          { id: 'rehearse', roles: ['tutor'], mode: 'forEach', cap: 4, gate: false, inputs: ['produce'] },
          { id: 'schedule', roles: ['planner', 'coach'], mode: 'once', cap: 2, gate: true, inputs: ['rehearse'] },
        ],
      },
    ]
    // Manifest read-only : sections repliables (Preview Marketplace + onglet Team d'Edit Kyber)
    // `editable` (onglet Team) : le bloc Crew devient un éditeur — prompt, fournisseur
    // et modèle par rôle, alimenté par le catalogue réel du host (`data.catalog`),
    // sauvegardé via `kybers/save` (écriture chirurgicale + .bak).
