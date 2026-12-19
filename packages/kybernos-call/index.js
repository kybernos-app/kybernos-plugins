// ═══════════════════════════════════════════════════════
// kybernos-call: host half.
//
// Voice (and, later, face) calls from any chat session. The logic lives in call-host.mjs and
// call-routes.mjs (testable without DSH); this file only plugs them into DSH's web server.
//
// Everything in apply() is guarded: an error here must never stop DSH from starting.
// No @deepseek-ai/* import (an @local/… plugin does not resolve them).
// ═══════════════════════════════════════════════════════
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAdmin } from './call-admin.mjs'
import { createHealth } from './call-health.mjs'
import { createInstaller } from './engine-install.mjs'
import { renderCallBrief } from './call-brief.mjs'
import { createCall } from './call-host.mjs'
import { mountCallRoutes } from './call-routes.mjs'
import { createServices } from './call-services.mjs'
import { createSpeechFeed } from './speech-feed.mjs'
import { createStore } from './call-store.mjs'
import { createAgentTool } from './call-tool.mjs'
import { dshHomeSync } from './dsh-home.mjs'
import { botLauncher, createMeetings, macLauncher, macOpenUrl, macRunningApps, meetingTool } from './meeting.mjs'
import { publishWorkerCheck } from './worker-token.mjs'

export const name = 'kybernos-call'

const say = (message) => console.log('[kybernos-call] ' + message)

export function apply (ctx) {
  try {
    const pluginDir = dirname(fileURLToPath(import.meta.url))
    // One brain: the call speaks what the session's assistant writes. The host sees every session event;
    // without that event source (an engine that does not offer it) a call keeps the worker's own voice model.
    let feed = null
    try {
      if (typeof ctx.on === 'function') {
        const candidate = createSpeechFeed()
        ctx.on('session/event', (session, event) => { try { candidate.ingest(session && session.id, event) } catch (e) { /* never break a session */ } })
        feed = candidate
      }
    } catch (e) { feed = null; say('session events not followed: ' + String(e && e.message ? e.message : e)) }
    // While a call is live, the session's assistant is told that its answer is read aloud (short, no menus).
    // Outside a call the chunk is empty, so no other session changes. Fail-open: a prompt chunk never stops DSH.
    try {
      if (feed !== null) {
        ctx.inject(['systemPrompt'], (scope) => {
          try { scope.systemPrompt.context({ name: 'kybernos:call-voice', order: 9000, text: (context) => renderCallBrief(feed, context) }) } catch (e) { say('voice brief not registered: ' + String(e && e.message ? e.message : e)) }
        })
      }
    } catch (e) { say('voice brief not registered: ' + String(e && e.message ? e.message : e)) }
    const store = createStore()
    const seam = (name) => { try { return globalThis[Symbol.for(name)] ?? null } catch (e) { return null } }
    const archiveSession = async (sessionId) => ctx.get('workspaceRegistry')?.archiveSession?.(sessionId, { stopActivity: true })
    const call = createCall({ pluginDir, feed, store, archiveSession, connectorAsks: () => seam('kybernos.connectorAsks'), stopTurn: async (sessionId) => seam('kybernos.turns')?.stop?.(sessionId) ?? { ok: false } })
    // The chats of the calls that keep no text: known from their first event, removed with the call, and at the next start when a crash left one. Other bundles ask here what they may keep.
    try {
      if (typeof ctx.on === 'function') ctx.on('session/created', call.temporary.created)
      ctx.effect(() => {
        const seams = [['kybernos.temporarySessions', { version: 1, keep: call.temporary.keep }], ['kybernos.voiceRequests', { version: 1, unheard: call.unheard, busy: call.onCall }]].map(([name, seam]) => [Symbol.for(name), Object.freeze(seam)])
        for (const [key, mine] of seams) globalThis[key] = mine
        return () => { for (const [key, mine] of seams) if (globalThis[key] === mine) delete globalThis[key] }
      }, 'kybernos-call: temporary chats')
      call.temporary.sweep().catch((e) => say('temporary chats not swept: ' + String(e && e.message ? e.message : e)))
    } catch (e) { say('temporary chats off: ' + String(e && e.message ? e.message : e)) }
    // An approval asked while a call goes on may be answered out loud (voice-asks.mjs). Ahead of the page's answerer, which keeps its card; outside a call it steps aside.
    try {
      if (feed !== null) {
        ctx.on('session/event', (session, event) => { call.voiceAsks.ingest(session && session.id, event) })
        ctx.on('approval/request', (req, next) => call.voiceAsks.answerer(req, next), { prepend: true })
      }
    } catch (e) { say('spoken approvals off: ' + String(e && e.message ? e.message : e)) }
    const services = createServices()
    const admin = createAdmin({ store, services, call, health: createHealth({ store, services, call }), installer: createInstaller({ pluginDir }) })
    const effect = (fn, label) => ctx.effect(fn, label)
    // The meeting assistant (meeting.mjs): this Mac listens, the meeting's chat answers privately (quiet turns: no spoken-answer brief) and writes the summary.
    let meetings = null
    try {
      const quietTool = feed !== null ? createAgentTool({ feed, utterance: call.utterance, quiet: true, turnMs: 180000, resultMax: 12000 }) : null
      const dshHome = async () => dshHomeSync(process.env)
      meetings = createMeetings({
        dshHome,
        readKey: async (name) => { try { const k = await store.readKeys(); return typeof k[name] === 'string' ? k[name] : null } catch (e) { return null } },
        ask: quietTool !== null ? quietTool.ask : null,
        launch: macLauncher({ pluginDir, dshHome }),
        launchBot: botLauncher({ pluginDir }),
        openUrl: macOpenUrl(),
        runningApps: macRunningApps(),
        // A meeting started from the chat tells the chat (words it watches for, the end): a turn Kaby answers in the open.
        notify: async ({ sessionId, text }) => { try { return await call.utterance({ sessionId, text, mode: 'queue' }) } catch (e) { return null } }
      })
      effect(() => () => { try { meetings.dispose() } catch (e) { /* stopping anyway */ } }, 'kybernos-call: meeting listener')
      // The agent tool: « Kaby, join this meeting » / « listen to my Zoom » from the chat. A missing seam drops the tool only.
      try {
        ctx.inject(['tools'], (scope) => {
          try { if (scope !== null && typeof scope === 'object' && scope.tools !== undefined && typeof scope.tools.register === 'function') scope.tools.register(meetingTool(meetings)) } catch (e) { say('meeting tool not registered: ' + String(e && e.message ? e.message : e)) }
        })
      } catch (e) { say('meeting tool not registered: ' + String(e && e.message ? e.message : e)) }
      ctx.inject(['systemPrompt'], (scope) => {
        try { scope.systemPrompt.context({ name: 'kybernos:meeting', order: 9001, text: (context) => { try { return meetings.contextFor(context.agent.session.id) } catch (e) { return '' } } }) } catch (e) { say('meeting brief not registered: ' + String(e && e.message ? e.message : e)) }
      })
    } catch (e) { meetings = null; say('meeting assistant off: ' + String(e && e.message ? e.message : e)) }
    // The core's voice routes (transcribe, listen, probe, speak) also accept this worker's one-run secret: the check is published for them, and withdrawn with the plugin.
    try {
      effect(() => {
        const withdraw = publishWorkerCheck(call.workerAccepts)
        return () => { withdraw(); call.dropWorker() }
      }, 'kybernos-call: worker credential')
    } catch (e) { say('worker credential not published: ' + String(e && e.message ? e.message : e)) }
    const mount = (webServer) => {
      try { mountCallRoutes(webServer, call, pluginDir, effect, feed, admin, meetings); say('routes mounted' + (feed === null ? ' (the worker answers with its own voice model)' : '')) } catch (e) { say('routes not mounted: ' + String(e && e.message ? e.message : e)) }
    }
    if (ctx.get('webServer') !== undefined) mount(ctx.get('webServer'))
    else ctx.inject(['webServer'], (host) => mount(host.webServer))
  } catch (e) {
    say('disabled: ' + String(e && e.message ? e.message : e))
  }
}
