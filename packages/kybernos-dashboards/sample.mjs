// kybernos-dashboards: the « sample data » of a dashboard that offers it (`sample: true`), shown only when the person turns it on.
// They are the answers the routes would give on a busy day, built around `now`, so a new install can see what the page will show.
// Pure and self-contained (the build pastes it into the page): no import, no clock of its own, never mixed with real answers.

const HOUR = 3600000
const DAY = 86400000

/**
 * The route answers of every source a sample can feed, keyed like each provider's plan: { [provider]: parts }.
 * `isFr` picks the language of the sample words. A provider not listed here has no sample (its widget shows « no sample »).
 */
export function sampleParts (now, isFr) {
  const kt = (fr, en) => (isFr ? fr : en)
  const iso = (ms) => new Date(ms).toISOString()
  const ago = (h) => iso(now - h * HOUR)

  const journal = {
    ok: true,
    kaby: 'session-kaby',
    entries: [
      { at: ago(0.3), channel: 'phone', body: 'computer', asked: kt('Prendre RDV avec M. Durand jeudi', 'Book Mr Durand on Thursday'), tools: { mcp__composio__GOOGLECALENDAR_CREATE_EVENT: 1 }, refused: 0 },
      { at: ago(0.9), channel: 'whatsapp', body: 'cloud', asked: kt('Où en est ma commande 4821 ?', 'Where is my order 4821?'), tools: { mcp__composio__SHOPIFY_GET_ORDER: 1, mcp__composio__GMAIL_SEND_EMAIL: 1 }, refused: 0 },
      { at: ago(1.6), channel: 'chat', body: 'computer', asked: kt('Rembourser la commande 4790', 'Refund order 4790'), tools: { mcp__composio__STRIPE_CREATE_REFUND: 1 }, refused: 1 },
      { at: ago(2.4), channel: 'telegram', body: 'cloud', asked: kt('Résume mes e-mails de ce matin', 'Sum up this morning’s e-mails'), tools: { mcp__composio__GMAIL_FETCH_EMAILS: 2 }, refused: 0 },
      { at: ago(3.5), channel: 'phone', body: 'computer', asked: kt('Devis pour une fuite sous l’évier', 'Quote for a leak under the sink'), tools: { mcp__composio__GOOGLEDRIVE_CREATE_FILE: 1 }, refused: 0 },
      { at: ago(5.2), channel: 'wake', body: 'computer', asked: kt('Relancer les factures en retard', 'Chase the late invoices'), tools: { mcp__composio__GMAIL_SEND_EMAIL: 3 }, refused: 0 },
      { at: ago(7.8), channel: 'whatsapp', body: 'cloud', asked: kt('Horaires d’ouverture samedi ?', 'Opening hours on Saturday?'), tools: {}, refused: 0 },
      { at: ago(26), channel: 'chat', body: 'computer', asked: kt('Prépare la newsletter de décembre', 'Draft the December newsletter'), tools: { mcp__notion__create_page: 1 }, refused: 0 },
    ],
  }
  const tasks = {
    ok: true,
    tasks: [
      { id: 'invoices', name: kt('Relance des factures', 'Invoice reminders'), active: true, schedule: { kind: 'daily', time: '09:00' }, history: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ at: iso(now - d * DAY - 2 * HOUR), sessionId: 'session-inv-' + d, status: d === 3 ? 'failed' : 'completed', ...(d === 3 ? { error: kt('Gmail ne répondait pas', 'Gmail did not answer') } : {}) })) },
      { id: 'reviews', name: kt('Réponses aux avis Google', 'Replies to Google reviews'), active: true, schedule: { kind: 'daily', time: '18:00' }, history: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ at: iso(now - d * DAY - 5 * HOUR), sessionId: 'session-rev-' + d, status: 'completed' })) },
      { id: 'stock', name: kt('Point stock du lundi', 'Monday stock check'), active: true, schedule: { kind: 'weekly', day: 1, time: '08:00' }, history: [0, 7, 14].map((d) => ({ at: iso(now - d * DAY - 26 * HOUR), sessionId: 'session-stock-' + d, status: d === 0 ? 'failed' : 'completed' })) },
    ],
  }
  const turns = {
    ok: true,
    titles: { 'chat-site': kt('Refonte de la page d’accueil', 'Home page rework'), 'chat-compta': kt('Export comptable', 'Accounting export') },
    turns: [
      { at: now - 1.2 * HOUR, session: 'session-chat-site', tools: 6, status: 'completed' },
      { at: now - 4.1 * HOUR, session: 'session-chat-compta', tools: 2, status: 'failed' },
      { at: now - 2 * HOUR, session: 'session-inv-0', tools: 3, status: 'completed' },
      { at: now - 5 * HOUR, session: 'session-rev-0', tools: 2, status: 'completed' },
    ],
  }
  const connectorEvents = {
    ok: true,
    titles: { 'session-kaby': 'Kaby', 'session-chat-site': kt('Refonte de la page d’accueil', 'Home page rework') },
    events: [
      ['session-kaby', 0.3, 'GOOGLECALENDAR_CREATE_EVENT'], ['session-kaby', 0.9, 'SHOPIFY_GET_ORDER'], ['session-kaby', 0.9, 'GMAIL_SEND_EMAIL'],
      ['session-kaby', 1.6, 'STRIPE_CREATE_REFUND'], ['session-kaby', 2.4, 'GMAIL_FETCH_EMAILS'], ['session-kaby', 2.4, 'GMAIL_FETCH_EMAILS'],
      ['session-kaby', 3.5, 'GOOGLEDRIVE_CREATE_FILE'], ['session-inv-0', 2, 'GMAIL_SEND_EMAIL'], ['session-inv-0', 2, 'GMAIL_SEND_EMAIL'],
      ['session-chat-site', 1.2, 'NOTION_SEARCH'], ['session-rev-0', 5, 'SLACK_SEND_MESSAGE'],
    ].map((e) => ({ at: now - e[1] * HOUR, session: e[0], type: 'connector', kind: 'call', tool: 'connections_execute', action: e[2] })),
  }
  const approvals = {
    outbound: { ok: true, approvals: [
      { id: 'a1', kind: 'email', to: 'client@exemple.fr', subject: kt('Devis pour la salle de bain', 'Your bathroom quote'), expiresAt: iso(now + 50 * 60000) },
      { id: 'a2', kind: 'call', to: '+33 6 12 34 56 78', subject: kt('Rappeler pour confirmer le RDV', 'Call back to confirm the visit'), expiresAt: iso(now + 20 * 60000) },
    ] },
    computer: { ok: true, approvals: [{ id: 'a3', kind: 'connector', summary: kt('Rembourser 49 € sur la commande 4790', 'Refund €49 on order 4790'), expiresAt: iso(now + 8 * 60000) }] },
    log: { ok: true, events: [], titles: {} },
  }
  const models = { 'anthropic/claude-sonnet-5-5': { u: 2.1e6, o: 4.2e5, cr: 5.4e6, cw: 1.2e5 }, 'deepseek-official/deepseek-v4': { u: 9e5, o: 2e5, cr: 1.1e6, cw: 0 }, 'kybernos/kaby-fast': { u: 6e5, o: 1.5e5, cr: 0, cw: 0 } }
  const daily = []
  for (let d = 13; d >= 0; d--) {
    const k = new Date(now - d * DAY)
    const day = k.getFullYear() + '-' + String(k.getMonth() + 1).padStart(2, '0') + '-' + String(k.getDate()).padStart(2, '0')
    const f = 0.4 + ((d * 7) % 5) / 6
    const m = {}
    for (const key of Object.keys(models)) { const x = models[key]; m[key] = { u: Math.round(x.u * f / 7), o: Math.round(x.o * f / 7), cr: Math.round(x.cr * f / 7), cw: Math.round(x.cw * f / 7) } }
    daily.push({ day, models: m })
  }
  const summary = { ok: true, period: { days: 14, from: daily[0].day, to: daily[13].day }, daily, models, sessionCount: 64, sessions: [], since: daily[0].day }
  const price = (i, o, cr) => ({ ok: true, match: { costIn: i, costOut: o, cacheRead: cr, cacheWrite: i * 1.25 } })
  const usage = { summary, 'price:anthropic/claude-sonnet-5-5': price(3, 15, 0.3), 'price:deepseek-official/deepseek-v4': price(0.27, 1.1, 0.07) }
  const lessons = { ok: true, kybers: [
    { id: kt('Accueil client', 'Front desk'), totalLecons: 4, totalRuns: 23, derniereActivite: ago(1) },
    { id: kt('Devis et factures', 'Quotes and invoices'), totalLecons: 2, totalRuns: 11, derniereActivite: ago(3) },
    { id: kt('Contenu et réseaux', 'Content and socials'), totalLecons: 1, totalRuns: 3, derniereActivite: ago(30) },
  ] }
  const kabyChat = { ok: true, kaby: 'session-kaby' }
  // the teams as the flow sees them: their definition (names, roles and the apps each role may use) and their members' runs
  const team = (id, name, roles) => ({ id, ui: { name }, roles: roles.map(([r, tools]) => ({ id: r, tools: tools.map((t) => 'mcp__composio__' + t) })) })
  const load = { ok: true, roots: [{ kybers: [
    team('front-desk', kt('Accueil client', 'Front desk'), [[kt('Accueil téléphone', 'Phone desk'), ['GOOGLECALENDAR_CREATE_EVENT']], [kt('Réponses WhatsApp', 'WhatsApp replies'), ['SHOPIFY_GET_ORDER']], [kt('Retours', 'Returns'), ['STRIPE_CREATE_REFUND']]]),
    team('quotes', kt('Devis et factures', 'Quotes and invoices'), [[kt('Devis', 'Quotes'), ['GOOGLEDRIVE_CREATE_FILE']], [kt('Relances', 'Reminders'), ['GMAIL_SEND_EMAIL']]]),
    team('content', kt('Contenu et réseaux', 'Content and socials'), [[kt('Rédaction', 'Writing'), ['NOTION_SEARCH']], [kt('Réseaux', 'Socials'), ['SLACK_SEND_MESSAGE']]]),
  ] }] }
  const member = (role, runs, outcome) => ({ role, runs, dernier: ago(2), outcome })
  const flowLessons = { ok: true, kybers: [
    { id: 'front-desk', totalRuns: 23, membres: [member(kt('Accueil téléphone', 'Phone desk'), 12, 'ok'), member(kt('Réponses WhatsApp', 'WhatsApp replies'), 8, 'ok'), member(kt('Retours', 'Returns'), 3, 'ok')] },
    { id: 'quotes', totalRuns: 11, membres: [member(kt('Devis', 'Quotes'), 6, 'ok'), member(kt('Relances', 'Reminders'), 5, 'failed')] },
    { id: 'content', totalRuns: 3, membres: [member(kt('Rédaction', 'Writing'), 2, 'ok'), member(kt('Réseaux', 'Socials'), 1, 'ok')] },
  ] }
  return {
    'approvals.pending': approvals,
    'kaby.journal': { journal, turns, tasks },
    'log.connectors': { log: connectorEvents, kabyChat, tasks },
    'automations.runs': { tasks, kabyChat },
    'automations.list': { tasks },
    'teams.lessons': { state: lessons },
    'usage.models': usage,
    'usage.totals': { summary },
    'usage.daily': { summary },
    // the composed sources: each route key carries the letter of the provider it comes from
    'kaby.flow': { 'j/journal': journal, 'j/turns': turns, 'j/tasks': tasks, 'c/log': connectorEvents, 'c/kabyChat': kabyChat, 't/load': load, 'l/state': flowLessons },
    'kaby.gain': { 'j/journal': journal, 'j/turns': turns, 'j/tasks': tasks, 'u/summary': summary, 'u/price:anthropic/claude-sonnet-5-5': usage['price:anthropic/claude-sonnet-5-5'], 'u/price:deepseek-official/deepseek-v4': usage['price:deepseek-official/deepseek-v4'] },
  }
}
