    // ── The record of one agent, for the screens of « AI Agents » (kybernos-db, screens/agents.js)
    // Those screens draw and change every setting on their own pages. What they show is read here (`kbAgentSheet`), what they change is written here (`kbAgentPut`), by the
    // same routes as the sheet of a team: kyber.yml through `kybers/save`, the look through `kybers/ui-save`, the calls, the voices, Kybernos Connect and the connected apps
    // through their own bundles. Nothing is kept twice. The vault, the lessons, the rules and the approvals are read by the screens themselves.
    const kbAgentRoles = (k) => (Array.isArray(k.roles) ? k.roles : []).filter((r) => r !== null && typeof r === 'object' && typeof r.id === 'string')
    const kbAgentRoleOf = (k, id) => kbAgentRoles(k).find((r) => r.id === id) || kbAgentRoles(k)[0] || null
    /** The whole text of a role's prompt, in a `|` block or on one line: the list of the teams carries it folded on one line and cut, which must never be saved back. Null: written in another way. */
    const kbYmlRolePrompt = (text, id) => {
      const lines = String(text).replace(/\r/g, '').split('\n')
      const deep = (l) => l.length - l.replace(/^ +/, '').length
      const at = lines.findIndex((l) => { const m = /^\s*-\s*id:\s*(.*)$/.exec(l); return m !== null && m[1].replace(/\s+#.*$/, '').trim().replace(/^["']|["']$/g, '') === id })
      for (let i = at + 1; at >= 0 && i < lines.length; i += 1) {
        if (lines[i].trim() !== '' && deep(lines[i]) <= deep(lines[at])) return null
        const one = /^\s*prompt:\s+([^|>\s].*)$/.exec(lines[i])
        if (one !== null) { const v = one[1].trim(); try { return v[0] === '"' ? JSON.parse(v) : v[0] === "'" ? v.slice(1, -1).replace(/''/g, "'") : v } catch (e) { return null } }
        const m = /^(\s*)prompt:\s*\|[-+]?\s*$/.exec(lines[i])
        if (m === null) continue
        const body = []
        for (let j = i + 1; j < lines.length && (lines[j].trim() === '' || deep(lines[j]) > m[1].length); j += 1) body.push(lines[j])
        const pad = Math.min(...body.filter((l) => l.trim() !== '').map(deep))
        return body.map((l) => l.slice(pad)).join('\n').trimEnd()
      }
      return null
    }
    /** The agent's `machine:` block in its kyber.yml (`size`: any/small/medium/large, `gpu`: any/no). Unknown or missing values read as no limit; the host refuses invalid writes. */
    const kbYmlMachine = (text) => {
      const out = { size: 'any', gpu: 'any' }
      const lines = String(text || '').replace(/\r/g, '').split('\n')
      let inBlock = false
      for (const line of lines) {
        if (!inBlock) { if (/^machine:\s*(?:#.*)?$/.test(line)) inBlock = true; continue }
        if (line.trim() === '' || /^\s*#/.test(line)) continue
        if (!/^\s/.test(line)) break
        const m = /^ {2}(size|gpu):\s*(.*)$/.exec(line)
        if (m === null) continue
        const v = m[2].replace(/\s+#.*$/, '').trim().replace(/^["']|["']$/g, '')
        if (m[1] === 'size' && ['any', 'small', 'medium', 'large'].includes(v)) out.size = v
        else if (m[1] === 'gpu' && ['any', 'no'].includes(v)) out.gpu = v
      }
      return out
    }
    const kbAgentPrefKey = (it) => 'kbm.team.' + it.rootId + '.' + it.k.id
    const kbAgentVoices = async (it) => {
      const got = await kbttsCharger()
      const out = []
      for (const m of got.engines) if (m !== null && typeof m === 'object' && m.ready === true) for (const v of (Array.isArray(m.voices) ? m.voices : [])) if (v !== null && typeof v === 'object') out.push({ id: String(m.id) + '::' + String(v.id), name: String(v.label || v.id), lang: typeof v.lang === 'string' ? v.lang : '', from: String(m.name || m.id) })
      const own = kbmPrefsGet(kbAgentPrefKey(it)).customVoices
      return out.concat((Array.isArray(own) ? own : []).map((v) => ({ id: String(v.id), name: String(v.name), lang: '', from: '', own: true })))
    }
    /** What the calls of one agent use, in the words of the person: its setup, where it answers, the faces and the ways of calling it can have. */
    const kbAgentCalls = (data, agent) => {
      const v = kbV9Calls(data, agent)
      if (v === null) return null
      const setup = (s) => ({ id: s.id, name: kbCallsTx(s.name), about: kbCallsTx(s.desc || ''), price: kbV9Money(s), managed: s.managed === true })
      return {
        same: v.same, base: v.base === null ? '' : v.base.id, setups: v.setups.map(setup), off: v.off,
        rows: v.rows.map((r) => ({ id: r.id, name: kbV9ChanWord(r.id), setup: r.setup === null ? '' : r.setup.id, state: r.state, about: r.text, on: r.on })),
        language: v.eff.language, languages: KB_CALL_LANGS_MORE, mode: v.eff.callMode, modes: (data.agentModes || []).map((m) => ({ id: m.id, name: m.id === 'cartesia' ? kbe('Full agent', 'Agent complet') : kbe('By stages', 'Par étages'), about: kbCallsTx(m.note), ready: m.ready === true })),
        face: v.eff.face, quality: v.eff.faceQuality, faces: (data.providers || []).filter((p) => p.slot === 'face').map((p) => ({ id: p.id, name: kbCallsTx(p.name), about: kbCallsTx(p.note), price: kbCallsTx(p.price), ready: p.ready === true, soon: p.available !== true })),
        silence: data.settings.silenceMinutes, longest: data.settings.maxMinutes,
      }
    }
    /** The logo of an app, as a picture (never as markup) for those screens. */
    const kbAgentLogo = (slug) => { try { const s = window.__KB_APP_LOGOS__.svg(slug); return typeof s === 'string' ? 'data:image/svg+xml,' + encodeURIComponent(s) : '' } catch (e) { return '' } }
    const kbAgentApps = (it, yml) => {
      const conns = kbConnScan()
      if (conns === null) return { state: 'reading', rows: [] }
      if (conns.offline === true) return { state: 'off', rows: [] }
      const used = {}
      for (const t of kbYmlTools(yml)) used[t.nom.toLowerCase().split(/[_:. ]/)[0]] = true
      const rows = conns.connections.flatMap((c) => c.accounts.map((a) => ({ slug: String(c.toolkit), name: kbAppName(c.toolkit), logo: kbAgentLogo(c.toolkit), account: String(a.id || ''), who: String(a.identity || a.alias || ''), used: used[String(c.toolkit).toLowerCase()] === true })))
      return { state: conns.configured === true ? 'ok' : 'off', rows: rows }
    }
    const kbAgentAppChoices = async () => {
      const r = await fetch(kbApiBase() + '/composio/catalog').then((x) => (x.ok ? x.json() : null)).catch(() => null)
      const list = Array.isArray(r) ? r : (r !== null && Array.isArray(r.apps) ? r.apps : [])
      return list.map((a) => String(a.s || a.slug || '')).filter((s) => s !== '').map((s) => ({ slug: s, name: kbAppName(s), logo: kbAgentLogo(s) }))
    }
    const kbAgentSkillChoices = async (data) => {
      const out = {}
      const add = (name, about) => { const n = String(name || '').trim(); if (n !== '' && out[n.toLowerCase()] === undefined) out[n.toLowerCase()] = { name: n, about: String(about || '').slice(0, 160) } }
      const known = await kbSkillCatalog()
      for (const x of Object.values(known || {})) add(x.name, x.description)
      for (const root of (data !== null && data !== undefined && Array.isArray(data.roots) ? data.roots : [])) for (const k of root.kybers || []) for (const s of (Array.isArray(k.skillsDeclared) ? k.skillsDeclared : [])) add(typeof s === 'string' ? s : (s || {}).name, '')
      return Object.values(out).sort((a, b) => a.name.localeCompare(b.name))
    }
    // an agent talks: a model that only makes images, voices, vectors or verdicts is not offered
    const kbAgentTalker = (provider, id) => kbmTypeOf(id, kbPriceOf(provider, id)) === 'Chat' && !/speech|audio|realtime|-live|orpheus|playai|aqa|ocr|music|lyria|recraft|seedance|pixverse|hailuo|runway|voice|text2vec|(?:^|[/_-])(?:wan|e5)[-_.\d]/i.test(id)
    const kbAgentModels = (data) => {
      const all = data !== null && data !== undefined && data.catalog !== null && data.catalog !== undefined ? data.catalog.providers : null
      return Object.keys(all !== null && typeof all === 'object' ? all : {}).flatMap((p) => (Array.isArray(all[p]) ? all[p] : (all[p] !== null && Array.isArray((all[p] || {}).models) ? all[p].models : [])).map((m) => ({ provider: p, id: String(m.id), name: String(m.name || m.id) }))).filter((m) => kbAgentTalker(m.provider, m.id))
    }
    /** What happened lately: the talks the CRM keeps for this agent, newest first. Null: they cannot be read here. */
    const kbAgentTalks = async (it) => {
      const d = await fetch('/kybernos/crm/data?sync=0', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      if (d === null) return null
      const data = d.data !== undefined ? d.data : d
      const who = {}
      for (const c of (Array.isArray(data.contacts) ? data.contacts : [])) if (c !== null && c !== undefined) who[c.id] = String(c.name || c.email || '')
      return (Array.isArray(data.activities) ? data.activities : []).filter((x) => x !== null && x !== undefined && x.agentId === it.k.id).map((x) => ({ who: who[x.contactId] || '', text: String(x.subject || x.body || '').slice(0, 200), body: String(x.body || '').slice(0, 4000), at: String(x.time || x.at || ''), how: kbe(KB_CONV_CHANS[kbConvChan(x)][0], KB_CONV_CHANS[kbConvChan(x)][1]), todo: x.unhandled === true })).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200)
    }
    // The procedures of a team: the one it follows, in kyber.yml, then the drafts kept beside it. The list of the teams leaves out the conditions and the loops of a step, so the
    // steps are read from the file itself: saved back without them, a team would lose its branches.
    const kbAgentStages = (list) => (Array.isArray(list) ? list : []).map((x) => ({ id: String(x.id || ''), roles: Array.isArray(x.roles) ? x.roles.slice() : [], mode: typeof x.mode === 'string' ? x.mode : 'once', inputs: Array.isArray(x.inputs) ? x.inputs.slice() : [], maxRounds: typeof x.maxRounds === 'number' ? x.maxRounds : null, adversarial: x.adversarial === true, when: x.when || '', until: x.until || '', loopBack: x.loopBack || '' }))
    const kbAgentFlows = (k, yml) => {
      const topo = yml === null ? null : kbWfTraducteur.lireKyberYml(yml)
      const kept = Array.isArray((k.ui || {}).workflows) ? k.ui.workflows : []
      const meta = kept.find((w) => w.id === 'main') || {}
      const main = topo === null || !Array.isArray(topo.stages) || topo.stages.length === 0 ? [] : [{ id: 'main', name: meta.name || kbe('Main procedure', 'Procédure principale'), trigger: meta.trigger || 'conversation', topology: topo.topology || 'pipeline', stages: kbAgentStages(topo.stages) }]
      return main.concat(kept.filter((w) => w.id !== 'main' && Array.isArray(w.stages)).map((w) => Object.assign({}, w, { stages: kbAgentStages(w.stages) })))
    }
    /** Writes the drafts and the name of the main procedure (its steps stay in kyber.yml only). */
    const kbAgentFlowsStore = (it, list) => host.call('kybers/ui-save', { rootId: it.rootId, kyberId: it.k.id, onlyWorkflows: true, workflows: list.map((w) => w.id === 'main' ? { id: 'main', name: w.name, trigger: w.trigger } : { id: w.id, name: w.name, trigger: w.trigger, topology: w.topology, stages: w.stages }) })
    const kbAgentFlowWrite = async (it, flow, act) => {
      const file = await host.call('kybers/yaml', { path: it.k.file })
      if (file === null || file.ok !== true) return { ok: false, error: 'the file of the team cannot be read' }
      const all = kbAgentFlows(it.k, String(file.text))
      const save = (w) => host.call('kybers/save', { path: it.k.file, roles: {}, workflow: { topology: w.topology, stages: w.stages } })
      if (act === 'remove') return flow.id === 'main' ? { ok: false } : kbAgentFlowsStore(it, all.filter((w) => w.id !== flow.id))
      if (act === 'start') {
        // the draft becomes the one the team follows, and the one it followed becomes a draft, kept first: nothing is lost if the second write fails
        const next = all.find((w) => w.id === flow.id)
        const old = all.find((w) => w.id === 'main')
        if (next === undefined) return { ok: false }
        const r = await kbAgentFlowsStore(it, (old === undefined ? [] : [Object.assign({}, old, { id: next.id })]).concat(all.filter((w) => w.id !== next.id && w.id !== 'main'), [Object.assign({}, next, { id: 'main' })]))
        if (r === null || r === undefined || r.ok !== true) return r
        const done = await save(next)
        if (done === null || done === undefined || done.ok !== true) await kbAgentFlowsStore(it, all)
        return done
      }
      if (flow.id === 'main' || all.length === 0) {
        const r = await save(flow)
        return r === null || r === undefined || r.ok !== true ? r : kbAgentFlowsStore(it, all.filter((w) => w.id !== 'main').concat([Object.assign({}, flow, { id: 'main' })]))
      }
      return kbAgentFlowsStore(it, all.some((w) => w.id === flow.id) ? all.map((w) => (w.id === flow.id ? flow : w)) : all.concat([flow]))
    }
    const kbAgentSheet = async (it, roleId, data) => {
      const k = it.k
      const role = kbAgentRoleOf(k, roleId)
      const id = role === null ? '' : role.id
      const agent = kbCallAgentId(k.id, id)
      const soft = (p) => Promise.resolve(p).catch(() => null)
      const seam = kbConnectSeam()
      const [file, calls, voices, links, skills, quality, talks] = await Promise.all([
        soft(host.call('kybers/yaml', { path: k.file })), soft(kbCallsRead()), soft(kbAgentVoices(it)), soft(seam === null ? null : seam.list()), soft(kbAgentSkillChoices(data)),
        soft(host.call('kybers/quality', { kyberId: k.id, rootId: it.rootId, sessionId: null, days: 30 })), soft(kbAgentTalks(it))])
      const yml = file !== null && file.ok === true && typeof file.text === 'string' ? file.text : null
      const pref = (kbmPrefsGet(kbAgentPrefKey(it)).roles || {})[id] || {}
      const names = {}
      for (const root of (data !== null && data !== undefined && Array.isArray(data.roots) ? data.roots : [])) for (const x of root.kybers || []) names[x.id] = String((x.ui || {}).name || x.id)
      // Each model has its own levels: they are asked of the engine for the two this agent uses.
      const models = kbAgentModels(data)
      // New records keep `provider/model`; an older bare id is read on the role's own provider first, else the first provider that lists it.
      const rawBackup = role === null ? '' : String(role.fallback || '').trim()
      const backupAt = rawBackup.indexOf('/')
      const backup = backupAt > 0 ? rawBackup.slice(backupAt + 1) : rawBackup
      const backupProvider = backupAt > 0 ? rawBackup.slice(0, backupAt) : ((models.find((m) => m.id === backup && m.provider === role.provider) || models.find((m) => m.id === backup) || {}).provider || '')
      const routes = role === null ? [] : [[role.provider, role.model], [backupProvider, backup]].map((m) => (m[0] && m[1] ? m.join('/') : ''))
      const thinks = routes.every((m) => m === '') ? [] : (await soft(fetch(kbApiBase() + '/thinking-levels?' + routes.map((m) => 'm=' + encodeURIComponent(m)).join('&'), { credentials: 'same-origin' }).then((r) => r.json())) || {}).models || []
      const levels = (i, asked) => { const m = thinks[i] || { levels: [], normal: '' }; return { asked: typeof asked === 'string' ? asked : '', normal: m.normal, list: (m.levels || []).map((l) => ({ id: l.id, name: KB_EFFORT_WORDS[l.id] ? kbe(KB_EFFORT_WORDS[l.id][0], KB_EFFORT_WORDS[l.id][1]) : (l.name || l.id) })) } }
      const kp = quality !== null && quality.ok === true ? quality : null
      // The score, what moves it, and the real day-by-day trend the host read from its history. A day without a reading keeps a null score.
      const qualityOf = (x) => {
        if (x === null || typeof x !== 'object') return null
        const score = typeof x.score === 'number' && Number.isFinite(x.score) ? x.score : null
        const k = x.kpis !== null && typeof x.kpis === 'object' ? x.kpis : {}
        const num = (v) => typeof v === 'number' && Number.isFinite(v) ? v : null
        const parts = [
          [kbe('Your approvals', 'Tes avis'), k.approbation !== null && typeof k.approbation === 'object' ? num(k.approbation.pct) : null],
          [kbe('Jobs finished', 'Travaux terminés'), k.completion !== null && typeof k.completion === 'object' ? num(k.completion.pct) : null],
          [kbe('Skills', 'Skills'), k.skills !== null && typeof k.skills === 'object' ? num(k.skills.pct) : null],
          [kbe('Speed', 'Rapidité'), k.reactivite !== null && typeof k.reactivite === 'object' ? num(k.reactivite.score) : null],
        ].filter((y) => typeof y[1] === 'number')
        const tendance = Array.isArray(x.tendance) ? x.tendance.filter((p) => p !== null && typeof p === 'object' && typeof p.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.day) && (p.score === null || (typeof p.score === 'number' && Number.isFinite(p.score)))).map((p) => ({ day: p.day, score: p.score === null ? null : p.score })) : []
        return score === null && parts.length === 0 && tendance.length === 0 ? null : { score: score, parts: parts, tendance: tendance }
      }
      return {
        ok: true, role: id, provider: role === null ? '' : String(role.provider || ''), model: role === null ? '' : String(role.model || ''), fallback: backup, fallbackProvider: backupProvider,
        prompt: yml === null || role === null ? null : (kbYmlRolePrompt(yml, id) !== null ? kbYmlRolePrompt(yml, id) : (typeof role.prompt === 'string' && role.prompt.length < 600 ? role.prompt : (role.prompt ? null : ''))),
        level: levels(0, role === null ? '' : role.reasoningEffort), fallbackLevel: levels(1, role === null ? '' : role.fallbackReasoningEffort),
        models: models, skills: skills || [], apps: kbAgentApps(it, yml || ''), calls: calls === null ? null : kbAgentCalls(calls, agent),
        voices: voices || [], voice: typeof pref.voice === 'string' ? pref.voice : '',
        kinds: { telegram: kbAgentLogo('telegram'), whatsapp: kbAgentLogo('whatsapp') }, links: links === null ? null : links.map((l) => ({ id: l.id, kind: l.kind, logo: kbAgentLogo(l.kind), label: l.label, mine: l.agent === k.id, who: l.agent === 'kaby' ? 'Kaby' : (names[l.agent] || l.agent) })),
        starters: kbStartersFromUi(k.ui).map((s) => ({ title: s.title, prompt: s.prompt })), tags: Array.isArray((k.ui || {}).tags) ? k.ui.tags.map(String) : [],
        flows: kbAgentFlows(k, yml), yaml: yml,
        machine: kbYmlMachine(yml || ''),
        icons: KB_DEFAULT_ICONS.filter((x) => Array.isArray(kbIconCache[x])).slice(0, 36).map((x) => ({ id: x, nodes: kbIconCache[x] })), colors: KB_SWATCHES,
        quality: qualityOf(kp), talks: talks,
      }
    }
    /** « Try on past requests »: the requests of a trial, then its answer to one of them. Nothing is sent to anyone. */
    const kbAgentTrial = (it, a) => fetch(kbApiBase() + (a.id ? '/agent-trial/answer' : '/agent-trial'), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(a.id ? { id: a.id, at: a.at } : { kyberId: it.k.id, role: a.role }) }).then((r) => r.json()).catch(() => ({ ok: false }))
    /** One voice said aloud, in the words of its own language. */
    const kbAgentHear = async (it, id) => {
      const cut = String(id).indexOf('::')
      if (cut < 0) {
        const r = await fetch(kbApiBase() + '/voice-sample-audio?rootId=' + encodeURIComponent(it.rootId) + '&voiceId=' + encodeURIComponent(id))
        if (r.ok !== true) return false
        const el = new Audio(URL.createObjectURL(await r.blob()))
        el.onended = () => URL.revokeObjectURL(el.src)
        await el.play()
        return true
      }
      const v = (await kbAgentVoices(it)).find((x) => x.id === id)
      const lang = v !== undefined && v.lang !== '' ? v.lang : kbttsLangueUi()
      const r = await kbttsAppel('/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: kbttsTexte(lang), engine: id.slice(0, cut), voice: id.slice(cut + 2), lang: lang }) })
      if (r.corps === null || r.corps.ok !== true) return false
      await new Audio(r.corps.audio).play()
      return true
    }
    /** The look and the words of a team are written together: what is not changed is sent as it is. */
    const kbAgentUiSave = (it, patch) => {
      const ui = it.k.ui !== null && it.k.ui !== undefined ? it.k.ui : {}
      const text = (x) => typeof x === 'string' ? x : ''
      return host.call('kybers/ui-save', Object.assign({ rootId: it.rootId, kyberId: it.k.id, name: text(ui.name), icon: text(ui.icon), color: text(ui.color), category: text(ui.category), hosted: ui.hosted === true }, patch))
    }
    const KB_AGENT_WRITES = {
      model: (it, a) => host.call('kybers/save', { path: it.k.file, roles: { [a.role]: { provider: a.provider, model: a.model } } }),
      fallback: (it, a) => host.call('kybers/save', { path: it.k.file, roles: { [a.role]: { fallback: a.model } } }),
      level: (it, a) => host.call('kybers/save', { path: it.k.file, roles: { [a.role]: { [a.of === 'fallback' ? 'fallbackReasoningEffort' : 'reasoningEffort']: a.id } } }),
      machine: (it, a) => host.call('kybers/save', { path: it.k.file, roles: {}, machine: { size: a.size, gpu: a.gpu } }),
      prompt: (it, a) => host.call('kybers/save', { path: it.k.file, roles: { [a.role]: { prompt: a.text } } }),
      skills: (it, a) => host.call('kybers/save', { path: it.k.file, roles: {}, skills: a.names }),
      flow: (it, a) => kbAgentFlowWrite(it, a.flow, a.act),
      rolename: (it, a) => kbAgentUiSave(it, { roleNames: { [a.role]: a.name } }),
      tags: (it, a) => kbAgentUiSave(it, { tags: a.tags }),
      look: (it, a) => kbAgentUiSave(it, Object.assign({ clearAvatar: true }, a.icon === undefined ? {} : { icon: a.icon }, a.color === undefined ? {} : { color: a.color })),
      // a starter keeps the picture and the colour it had: the screens only change its words
      starters: (it, a) => { const old = kbStartersFromUi(it.k.ui); return kbAgentUiSave(it, { starters: a.list.map((s) => kbStarterNorm(Object.assign({}, old.find((o) => o.title === s.was) || {}, { title: s.title, prompt: s.prompt }))) }) },
      picture: (it, a) => a.role ? host.call('kybers/member-avatar-save', { rootId: it.rootId, kyberId: it.k.id, memberId: a.role, dataUrl: a.data }) : host.call('kybers/avatar-save', { rootId: it.rootId, kyberId: it.k.id, dataUrl: a.data }),
      calls: (it, a) => kbCallsWrite({ agents: { [kbCallAgentId(it.k.id, a.role)]: a.fields } }),
      voice: (it, a) => { const key = kbAgentPrefKey(it); const all = kbmPrefsGet(key); const roles = Object.assign({}, all.roles); roles[a.role] = Object.assign({}, roles[a.role], { voice: a.id }); kbmPrefsSet(key, Object.assign({}, all, { roles: roles })); return { ok: ((kbmPrefsGet(key).roles || {})[a.role] || {}).voice === a.id } },
      link: (it, a) => { const c = kbConnectSeam(); return c === null ? { ok: false } : c.setAgent(a.id, a.on === true ? it.k.id : 'kaby') },
      app: async (it, a) => { const r = await fetch(kbApiBase() + '/composio/accounts', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(a.account ? { action: 'remove', toolkit: a.slug, accountId: a.account } : { action: 'add', toolkit: a.slug }) }); const j = await r.json(); if (j.ok === true) { kbConnForget(); if (typeof j.redirectUrl === 'string') window.open(j.redirectUrl, '_blank', 'noopener') } return j },
      limits: (it, a) => kbCallsWrite(a.fields),
      delete: (it) => host.call('kybers/kyber-delete', { rootId: it.rootId, kyberId: it.k.id }),
    }
    // A write carries what the team already had, so it starts from the last thing read, never from what a page was drawn with: one write at a time, each followed by a reading that is
    // waited for to the end, even when another one takes its place. A reading that failed is done again before the next write, which is refused if it fails again.
    let kbAgentDue = false
    let kbAgentLine = Promise.resolve()
    const kbAgentReload = async () => {
      kbAgentDue = true
      try {
        await load(undefined, true)
        while (inflight !== null) await inflight
        kbAgentDue = state.error !== null && state.error !== undefined
      } catch (e) { /* still due */ }
    }
    const kbAgentLive = (it) => {
      for (const root of ((state.data || {}).roots || [])) {
        if (((typeof root.path === 'string' && root.path.length > 0) ? root.path : String(root.id)) !== it.rootPath) continue
        for (const k of root.kybers || []) if (String(k.id) === String(it.k.id)) return Object.assign({}, it, { k: k })
      }
      return null
    }
    const kbAgentTurn = (it, write) => {
      const turn = kbAgentLine.then(async () => {
        try {
          if (kbAgentDue) await kbAgentReload()
          const now = kbAgentDue ? null : kbAgentLive(it)
          if (now === null) return { ok: false, error: kbe('the agent could not be read again', 'l’agent n’a pas pu être relu') }
          const r = await write(now)
          if (r === null || r === undefined || r.ok !== true) return { ok: false, error: r !== null && r !== undefined ? String(r.error || r.code || '') : '' }
          await kbAgentReload()
          return { ok: true }
        } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
      })
      kbAgentLine = turn
      return turn
    }
    /** One change made on those screens. `{ ok }`, with the reason when it is refused. */
    const kbAgentPut = async (it, what, arg) => Object.prototype.hasOwnProperty.call(KB_AGENT_WRITES, what) !== true ? { ok: false, error: 'unknown setting' } : kbAgentTurn(it, (now) => KB_AGENT_WRITES[what](now, arg))
