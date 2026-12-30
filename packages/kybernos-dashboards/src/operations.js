// Local brand paths: Iconify Logos (gilbarbara/logos), Stripe glyph from Simple Icons v13.
// Only fixed fill/path pairs, never external markup or a network request.
// Bilingual strings of the live operations player: [French, English], resolved through the bundle's kt(fr, en).
const OPS_FR_EN = {
  failed: ['Échec', 'Failed'],
  completedTurn: ['Tour terminé', 'Completed turn'],
  toolCalls: [' appels d’outils', ' tool calls'],
  startAndDurationUnknown: ['Début et durée inconnus', 'Start and duration unknown'],
  today: ['Aujourd’hui', 'Today'],
  yesterday: ['Hier', 'Yesterday'],
  d7Days: ['7 jours', '7 days'],
  d30Days: ['30 jours', '30 days'],
  loading: ['Lecture…', 'Loading…'],
  journalUnavailable: ['Journal indisponible', 'Journal unavailable'],
  noEventsInThisPeriod: ['Aucun événement sur cette période', 'No events in this period'],
  chatHistory: ['Journal des chats', 'Chat history'],
  sampleData: ['Données fictives', 'Sample data'],
  events: [' événements', ' events'],
  aiCostUnavailable: ['Coût IA indisponible', 'AI cost unavailable'],
  estAITotal: ['Cumul IA estimé : ', 'Est. AI total: '],
  sample: ['Démo', 'Sample'],
  live: ['Direct', 'Live'],
  liveOffline: ['Direct hors ligne', 'Live offline'],
  fullJournal: ['Tout le journal', 'Full journal'],
  replaySample: ['Revoir la démo', 'Replay sample'],
  replayMyChats: ['Revoir mes chats', 'Replay my chats'],
  restart: ['Relire', 'Restart'],
  play: ['Lecture', 'Play'],
  fit: ['Vue entière', 'Fit'],
  activeFlow: ['Parcours actif', 'Active flow'],
  journalPeriod: ['Période du journal', 'Journal period'],
  period: ['Période', 'Period'],
  custom: ['Personnalisée', 'Custom'],
  last24H: ['Dernières 24 h', 'Last 24 h'],
  to: [' Au ', ' To '],
  from: ['Du ', 'From '],
  apply: ['Appliquer', 'Apply'],
  invalidRangeOrOlderThan30Days: ['Période invalide ou antérieure à 30 jours', 'Invalid range or older than 30 days'],
  previous: ['Précédent', 'Previous'],
  event: ['Événement', 'Event'],
  next: ['Suivant', 'Next'],
  readOnly: ['Lecture seule', 'Read only'],
  d24HEvery30S: ['24 h · relevé toutes les 30 s', '24 h · every 30 s'],
  finishedTurnsUpTo30Days: ['Tours terminés · 30 jours maximum', 'Finished turns · up to 30 days'],
  sampleTOOLS: ['OUTILS SIMULÉS', 'SAMPLE TOOLS'],
  calendar: ['Agenda', 'Calendar'],
  d26SPerEventAt1: [' · 2,6 s par événement à 1×', ' · 2.6 s per event at 1×'],
  decisionsActivity: ['Décisions & activité', 'Decisions & activity'],
  activityJournal: ['Journal d’activité', 'Activity journal'],
  d1Decision: ['1 décision', '1 decision'],
  d5000TurnLimitReachedHistoryMayBeIncomplete: ['Limite de 5 000 tours atteinte. Historique potentiellement incomplet.', '5,000 turn limit reached. History may be incomplete.'],
  simulation: ['Simulation', 'Simulation'],
  portalFridayDashboardMonday: ['Portail vendredi, tableau de bord lundi.', 'Portal Friday, dashboard Monday.'],
  allMonday: ['Tout lundi.', 'All Monday.'],
  unsentDraft: [' Brouillon non envoyé.', ' Unsent draft.'],
  trainingFridayTheDashboardWillBeReadyMondayWhatShipsFriday: ['Formation vendredi. Le tableau de bord sera prêt lundi. Que livrer vendredi ?', 'Training Friday. The dashboard will be ready Monday. What ships Friday?'],
  change: ['Modifier', 'Change'],
  portalFriday: ['Portail vendredi', 'Portal Friday'],
  allMonday2: ['Tout lundi', 'All Monday'],
  estimatedAICostSample: ['Coût IA estimé · démo', 'Estimated AI cost · sample'],
  turnEnd: ['Fin du tour', 'Turn end'],
  showOlderEvents: ['Voir les événements précédents', 'Show older events'],
  toolCallsPerTurnAllChats: ['Appels d’outils par tour · tous les chats', 'Tool calls per turn · all chats'],
  completed: ['Terminé', 'Completed'],
  clientQuote: ['Devis client', 'Client quote'],
  billing: ['Facturation', 'Billing'],
  campaign: ['Campagne', 'Campaign'],
  request: ['Demande', 'Request'],
  quote: ['Devis', 'Quote'],
  stock: ['Stock', 'Stock'],
  review: ['Relecture', 'Review'],
  call: ['Appel', 'Call'],
  schedule: ['Planning', 'Schedule'],
  decision: ['Décision', 'Decision'],
  invoice: ['Facture', 'Invoice'],
  check: ['Contrôle', 'Check'],
  bank: ['Banque', 'Bank'],
  matched: ['Rapproché', 'Matched'],
  design: ['Création', 'Design'],
  artwork: ['Visuels', 'Artwork'],
  quoteRequestReceivedByEmail: ['Demande de devis reçue par e-mail.', 'Quote request received by email.'],
  noePreparesAnEstimate: ['Noé prépare une première estimation.', 'Noé prepares an estimate.'],
  linaConfirmsAvailability: ['Lina confirme la disponibilité des articles.', 'Lina confirms availability.'],
  noeReviewsTheQuoteBeforeApproval: ['Noé relit le devis avant validation.', 'Noé reviews the quote before approval.'],
  leaConfirmsFridayTraining: ['Léa confirme la formation de vendredi.', 'Léa confirms Friday training.'],
  alixChecksTheDatesPortalFridayDashboardMonday: ['Alix vérifie les dates : portail vendredi, tableau de bord lundi.', 'Alix checks the dates: portal Friday, dashboard Monday.'],
  horizonAwaitsADeliveryChoiceNothingSent: ['Horizon attend un choix de livraison. Aucun message envoyé.', 'Horizon awaits a delivery choice. Nothing sent.'],
  invoiceReceivedByTheStudio: ['Facture reçue dans la boîte du studio.', 'Invoice received by the studio.'],
  kabyChecksTheAmountAndReference: ['Kaby vérifie le montant et la référence.', 'Kaby checks the amount and reference.'],
  matchingTransferFound: ['Le virement correspondant est identifié.', 'Matching transfer found.'],
  invoiceAndPaymentMatched: ['Facture et règlement rapprochés.', 'Invoice and payment matched.'],
  theStudioSharesTheBriefWithMaya: ['Le studio transmet le brief à Maya.', 'The studio shares the brief with Maya.'],
  mayaPreparesTwoCampaignVariants: ['Maya prépare deux variantes de la campagne.', 'Maya prepares two campaign variants.'],
  twoVisualsReadyForReview: ['Deux visuels prêts pour la revue.', 'Two visuals ready for review.'],
  meetings: ['Rendez-vous', 'Meetings'],
  requests: ['Demandes', 'Requests'],
  payments: ['Règlements', 'Payments'],
  accounting: ['Comptabilité', 'Accounting'],
  sampleRoutes: ['Parcours simulés', 'Sample routes'],
  chiefOfStaff: ['Coordination', 'Chief of staff'],
  noe: ['Noé', 'Noé'],
  lea: ['Léa', 'Léa'],
}
const opsKt = (key) => kt(...OPS_FR_EN[key])

const opsMarks = {
  Gmail: [256, 193, [["#4285f4", "M58.182 192.05V93.14L27.507 65.077L0 49.504v125.091c0 9.658 7.825 17.455 17.455 17.455z"], ["#34a853", "M197.818 192.05h40.727c9.659 0 17.455-7.826 17.455-17.455V49.505l-31.156 17.837l-27.026 25.798z"], ["#ea4335", "m58.182 93.14l-4.174-38.647l4.174-36.989L128 69.868l69.818-52.364l4.669 34.992l-4.669 40.644L128 145.504z"], ["#fbbc04", "M197.818 17.504V93.14L256 49.504V26.231c0-21.585-24.64-33.89-41.89-20.945z"], ["#c5221f", "m0 49.504l26.759 20.07L58.182 93.14V17.504L41.89 5.286C24.61-7.66 0 4.646 0 26.23z"]]],
  Meet: [256, 211, [["#00832d", "m144.822 105.322l24.957 28.527l33.562 21.445l5.838-49.792l-5.838-48.669l-34.205 18.839z"], ["#0066da", "M0 150.66v42.43c0 9.688 7.864 17.554 17.554 17.554h42.43l8.786-32.059l-8.786-27.925l-29.11-8.786z"], ["#e94235", "M59.984 0L0 59.984l30.876 8.765l29.108-8.765l8.626-27.545z"], ["#2684fc", "M.001 150.679h59.983V59.983H.001z"], ["#00ac47", "M241.659 25.398L203.34 56.834v98.46l38.477 31.558c5.76 4.512 14.186.4 14.186-6.922V32.18c0-7.403-8.627-11.495-14.345-6.781"], ["#00ac47", "M144.822 105.322v45.338H59.984v59.984h125.804c9.69 0 17.553-7.866 17.553-17.554v-37.796z"], ["#ffba00", "M185.788 0H59.984v59.984h84.838v45.338l58.52-48.49V17.555c0-9.69-7.864-17.554-17.554-17.554"]]],
  Calendar: [256, 256, [["#fff", "M195.368 60.632H60.632v134.736h134.736z"], ["#ea4335", "M195.368 256L256 195.368l-30.316-5.172l-30.316 5.172l-5.533 27.73z"], ["#188038", "M0 195.368v40.421C0 246.956 9.044 256 20.21 256h40.422l6.225-30.316l-6.225-30.316l-33.033-5.172z"], ["#1967d2", "M256 60.632V20.21C256 9.044 246.956 0 235.79 0h-40.422q-5.532 22.554-5.533 33.196q0 10.641 5.533 27.436q20.115 5.76 30.316 5.76T256 60.631"], ["#fbbc04", "M256 60.632h-60.632v134.736H256z"], ["#34a853", "M195.368 195.368H60.632V256h134.736z"], ["#4285f4", "M195.368 0H20.211C9.044 0 0 9.044 0 20.21v175.158h60.632V60.632h134.736z"], ["#4285f4", "M88.27 165.154c-5.036-3.402-8.523-8.37-10.426-14.94l11.689-4.816q1.59 6.063 5.558 9.398c2.627 2.223 5.827 3.318 9.566 3.318q5.734 0 9.852-3.487c2.746-2.324 4.127-5.288 4.127-8.875q0-5.508-4.345-8.994c-2.897-2.324-6.535-3.486-10.88-3.486h-6.754v-11.57h6.063q5.608 0 9.448-3.033c2.56-2.02 3.84-4.783 3.84-8.303c0-3.132-1.145-5.625-3.435-7.494c-2.29-1.87-5.188-2.813-8.708-2.813c-3.436 0-6.164.91-8.185 2.745a16.1 16.1 0 0 0-4.413 6.754l-11.57-4.817c1.532-4.345 4.345-8.185 8.471-11.503s9.398-4.985 15.798-4.985c4.733 0 8.994.91 12.767 2.745c3.772 1.836 6.736 4.379 8.875 7.613c2.14 3.25 3.2 6.888 3.2 10.93c0 4.126-.993 7.613-2.98 10.476s-4.43 5.052-7.327 6.585v.69a22.25 22.25 0 0 1 9.398 7.327c2.442 3.284 3.672 7.208 3.672 11.79c0 4.58-1.163 8.673-3.487 12.26c-2.324 3.588-5.54 6.417-9.617 8.472c-4.092 2.055-8.69 3.1-13.793 3.1c-5.912.016-11.369-1.685-16.405-5.087m71.797-58.005l-12.833 9.28l-6.417-9.734l23.023-16.607h8.825v78.333h-12.598z"]]],
  Slack: [256, 256, [["#e01e5a", "M53.841 161.32c0 14.832-11.987 26.82-26.819 26.82S.203 176.152.203 161.32c0-14.831 11.987-26.818 26.82-26.818H53.84zm13.41 0c0-14.831 11.987-26.818 26.819-26.818s26.819 11.987 26.819 26.819v67.047c0 14.832-11.987 26.82-26.82 26.82c-14.83 0-26.818-11.988-26.818-26.82z"], ["#36c5f0", "M94.07 53.638c-14.832 0-26.82-11.987-26.82-26.819S79.239 0 94.07 0s26.819 11.987 26.819 26.819v26.82zm0 13.613c14.832 0 26.819 11.987 26.819 26.819s-11.987 26.819-26.82 26.819H26.82C11.987 120.889 0 108.902 0 94.069c0-14.83 11.987-26.818 26.819-26.818z"], ["#2eb67d", "M201.55 94.07c0-14.832 11.987-26.82 26.818-26.82s26.82 11.988 26.82 26.82s-11.988 26.819-26.82 26.819H201.55zm-13.41 0c0 14.832-11.988 26.819-26.82 26.819c-14.831 0-26.818-11.987-26.818-26.82V26.82C134.502 11.987 146.489 0 161.32 0s26.819 11.987 26.819 26.819z"], ["#ecb22e", "M161.32 201.55c14.832 0 26.82 11.987 26.82 26.818s-11.988 26.82-26.82 26.82c-14.831 0-26.818-11.988-26.818-26.82V201.55zm0-13.41c-14.831 0-26.818-11.988-26.818-26.82c0-14.831 11.987-26.818 26.819-26.818h67.25c14.832 0 26.82 11.987 26.82 26.819s-11.988 26.819-26.82 26.819z"]]],
  Figma: [256, 384, [["#0acf83", "M64 384c35.328 0 64-28.672 64-64v-64H64c-35.328 0-64 28.672-64 64s28.672 64 64 64"], ["#a259ff", "M0 192c0-35.328 28.672-64 64-64h64v128H64c-35.328 0-64-28.672-64-64"], ["#f24e1e", "M0 64C0 28.672 28.672 0 64 0h64v128H64C28.672 128 0 99.328 0 64"], ["#ff7262", "M128 0h64c35.328 0 64 28.672 64 64s-28.672 64-64 64h-64z"], ["#1abcfe", "M256 192c0 35.328-28.672 64-64 64s-64-28.672-64-64s28.672-64 64-64s64 28.672 64 64"]]],
  Stripe: [24, 24, [["#635bff", "M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z"]]],
 }
function opsLogo (app, size, centered = false) {
  const [w, height, paths] = opsMarks[app]
  const attrs = { 'data-ops-app': app, 'aria-label': app, role:'img' }
  const shapes = paths.map(([fill,d],key)=>h('path',{key,fill,d}))
  if (centered) return h('g', { ...attrs, transform:`scale(${size/Math.max(w,height)}) translate(${-w/2} ${-height/2})` }, shapes)
  return h('svg', { ...attrs, viewBox:`0 0 ${w} ${height}`, width:size, height:size, style:{width:size,height:size} }, shapes)
}
const opsCost = cents => (cents/100).toLocaleString(langBase()==='fr'?'fr-FR':'en-US',{style:'currency',currency:'EUR'})

// Native operations player. The sample topology is never applied to recorded turns.
function LiveOperations ({ scenario, canRead, inView }) {
  const [selection, select] = useState({ mode:'sample' })
  const { mode } = selection
  useEffect(() => { if (!canRead && ['live','history'].includes(mode)) select({mode:'sample'}) }, [canRead, mode])
  const real = canRead && (mode === 'live' || mode === 'history')
  return h(OpsPlayer, { key: JSON.stringify(selection)+Boolean(real), real, selection, select, scenario, canRead, inView })
}

const opsLocal = ms => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
const opsTime = ms => new Date(ms).toTimeString().slice(0, 8)
const opsDay = ms => opsLocal(ms).slice(0,10)
const opsDate = ms => new Date(ms).toLocaleDateString(langBase()==='fr'?'fr-FR':'en-US',{day:'numeric',month:'short',year:'numeric'})
function opsMidnight (ms, offset=0) {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()+offset).getTime()
}
function opsRange (period, now, real) {
  const end = real ? now : opsMidnight(now,1)-1
  if (period==='rolling') return [now-86400000,now]
  if (period==='yesterday') return [opsMidnight(now,-1),opsMidnight(now)-1]
  return [opsMidnight(now,period==='month'?-29:period==='week'?-6:0),end]
}

function OpsPlayer ({ real, selection, select, scenario, canRead, inView }) {
  const { mode, overview=false, period=real?'rolling':'today' } = selection
  const setMode = mode => select({mode})
  const replay = mode === 'history' || mode === 'replay'
  const [now] = useState(Date.now)
  const demo = useMemo(()=>opsDemo(now),[now])
  const [range] = useState(()=>selection.range || opsRange(period,now,real))
  const [draft,setDraft] = useState(() => range.map(opsLocal))
  const [custom,setCustom] = useState(false)
  const [limit,setLimit] = useState(40)
  const journal = (key,dates) => select({mode:real?'history':'replay', period:key, range:dates || opsRange(key,Date.now(),real), overview:true, revision:(selection.revision||0)+1})
  const [snapshot,setSnapshot] = useState(null)
  const [paused,setPaused] = useState(replay || (!real && reduceMotion()))
  const [speed,setSpeed] = useState(1)
  const [cursor,setCursor] = useState(overview ? Number.MAX_SAFE_INTEGER : replay ? 0 : 9)
  const [zoom,setZoom] = useState(true)
  const root = useRef(null)
  const narrow = useSize(root).w < 680
  const [choice,update] = scenario
  const invalid = draft.some(x=>!Number.isFinite(Date.parse(x))) || draft[0]>draft[1] || (real && Date.parse(draft[0]) < Date.now()-720*3600000)
  const pending = custom && draft.some((d,i)=>d!==opsLocal(range[i]))
  const live = real && !replay
  useEffect(() => {
    if (!real || (live && paused)) return
    const controller = new AbortController()
    let timer
    async function read () {
      const end = live ? Date.now() : range[1], start = live ? end-86400000 : range[0]
      // Round up with a small allowance for the time between client and server clocks.
      const hours = Math.min(720, Math.max(1,Math.ceil((Date.now()-start+60000)/3600000)))
      try {
        const r = await fetch('/kybernos-log/turns?hours='+hours,{method:'GET',credentials:'same-origin',cache:'no-store',signal:controller.signal})
        const j = await r.json()
        if (!r.ok || !j.ok || !Array.isArray(j.turns)) throw Error('turns')
        const rows = j.turns.filter(t=>Number.isFinite(t?.at) && t.at>=start && t.at<=end && ['completed','failed'].includes(t.status)).map(t=>({
          at:t.at, tools:Number.isFinite(t.started) && t.started>0 && Number.isFinite(t.tools)? t.tools:null, title:t.status==='failed'?opsKt('failed'):opsKt('completedTurn'), failed:t.status==='failed',
          text:Number.isFinite(t.started) && t.started>0 && t.started<=t.at ? ((t.at-t.started)/1000).toFixed(1)+' s · '+t.tools+opsKt('toolCalls') : opsKt('startAndDurationUnknown')
        })).sort((a,b)=>a.at-b.at)
        if (!controller.signal.aborted) { setSnapshot({rows,partial:j.turns.length>=5000}); setCursor(live || overview ?Math.max(0,rows.length-1):0) }
      } catch { if (!controller.signal.aborted) setSnapshot({rows:[],error:true}) }
      if (live && !controller.signal.aborted) timer=setTimeout(read,30000)
    }
    read()
    return ()=>{ controller.abort(); clearTimeout(timer) }
  },[real,range,live,paused && live])
  const events = real ? snapshot?.rows || [] : demo.filter(e=>e.at>=range[0] && e.at<=range[1])
  const last = events.length-1, index = Math.min(cursor,last), current=events[index]
  const moving = inView && !paused && !live && last>0
  useEffect(()=>{
    if (!moving) return
    if (replay && index===last) { setPaused(true); return }
    const timer=setTimeout(()=>setCursor((index+1)%(last+1)),2600/speed)
    return ()=>clearTimeout(timer)
  },[moving,index,last,speed,replay])
  const feed = useRef(null)
  const inspect = i=>{
    setPaused(true)
    setCursor(i)
    if (feed.current) feed.current.scrollTop = 0
  }
  const btn = (key,label,click,props={})=>h('button',{key,type:'button','data-ops':key,onClick:click,...props},label)
  const apply = ()=>journal('custom',[Date.parse(draft[0]),Date.parse(draft[1])+59999])
  const presets = [['today',opsKt('today')],['yesterday',opsKt('yesterday')],['week',opsKt('d7Days')],['month',opsKt('d30Days')]]
  const dateLabel = opsDate(range[0]) + (period==='custom' ? ' '+opsTime(range[0]).slice(0,5) : '') + (opsDay(range[0])!==opsDay(range[1]) || period==='custom' ? ' → '+(opsDay(range[0])!==opsDay(range[1])?opsDate(range[1])+' ':'')+(period==='custom'?opsTime(range[1]).slice(0,5):'') : '')
  const mapEvents = !real && current ? events.filter(e=>opsDay(e.at)===opsDay(current.at)) : []
  const mapStart = events.indexOf(mapEvents[0])
  const message = real && !snapshot ? (live && paused ? 'Pause' : opsKt('loading')) : snapshot?.error ? opsKt('journalUnavailable') : !current ? opsKt('noEventsInThisPeriod') : ''
  const recorded = real ? opsKt('chatHistory') : opsKt('sampleData')
  const decision = !real && !replay
  const total = real || !current ? null : events.slice(0,index+1).reduce((sum,e)=>sum+e.cents,0)
  const cards = events.slice(Math.max(0,index-limit+1),index+1).reverse()
  const choose = value=>update(s=>({...s,choice:value}))
  return h('div',{ref:root,className:'kbdb-ops','data-mc':'operations'},
    h('div',{className:'op-left'},
      h('div',{className:'op-heading'},
        h('div',{className:'op-bar op-title'},h('i',{className:'op-dot',style:paused?{background:'#efa122'}:{}}),'LIVE BUSINESS OPERATIONS',h('span',{style:{color:'var(--green)'}},recorded+' · '+(index+1)+' / '+events.length+opsKt('events')),h('span',{className:'op-total','data-ops':'total'},real ? opsKt('aiCostUnavailable') : opsKt('estAITotal')+(total===null?'—':opsCost(total)))),
        h('div',{className:'op-bar'},btn('sample',opsKt('sample'),()=>setMode('sample'),{'aria-pressed':mode==='sample'}),btn('live',canRead? opsKt('live'):opsKt('liveOffline'),()=>setMode('live'),{disabled:!canRead,'aria-pressed':!!live}),
          btn('replay','↺ Replay',()=>{
            if (!replay) return setMode(real?'history':'replay')
            inspect(0)
            if (last>0) setPaused(false)
          },{'aria-pressed':replay,disabled:pending || (replay && !current)}),
          replay && current && index<last && btn('journal',opsKt('fullJournal'),()=>inspect(last)),
          replay && canRead && btn('source',real?opsKt('replaySample'):opsKt('replayMyChats'),()=>setMode(real?'replay':'history')),
          btn('pause',paused?(index===last&&!live?'↺ '+opsKt('restart'):'▶ '+opsKt('play')):'Ⅱ Pause',()=>{if(paused && index===last && !live)setCursor(0);setPaused(!paused)},{disabled:(!live && last<1) || pending}),
          !live && [.5,1,2].map(n=>btn('speed'+n,n+'×',()=>setSpeed(n),{'aria-pressed':speed===n})),
          !real && narrow && btn('zoom',zoom?opsKt('fit'):opsKt('activeFlow'),()=>setZoom(!zoom),{className:'op-mobile'})),
        h('div',{className:'op-bar op-period','aria-label':opsKt('journalPeriod')},
          h('b',null,opsKt('period')),
          presets.map(([key,label])=>btn(key,label,()=>journal(key),{'aria-pressed':!custom && period===key})),
          btn('custom',opsKt('custom'),()=>{setDraft(range.map(opsLocal));setCustom(!custom);setPaused(true)},{'aria-expanded':custom,'aria-pressed':custom || period==='custom'}),
          h('span',{'data-ops':'dates'},live?opsKt('last24H'):dateLabel)),
        custom && h('div',{className:'op-bar',style:{marginTop:8}},draft.map((v,i)=>h('label',{key:i},i?opsKt('to'):opsKt('from'),h('input',{type:'datetime-local',value:v,onChange:e=>{setPaused(true);setDraft(draft.map((d,k)=>k===i?e.target.value:d))}}))),btn('apply',opsKt('apply'),apply,{disabled:invalid}),invalid && opsKt('invalidRangeOrOlderThan30Days'))),
      h('div',{className:'op-map'},message ? h('b',{style:{margin:'auto'},role:'status'},message) : real ? h(OpsHistory,{events,index,inspect}) : h(OpsMap,{events:mapEvents,index:index-mapStart,inspect:i=>inspect(i+mapStart),moving,speed,compact:narrow && zoom}),
      ),
      replay && current && h('div',{className:'op-bar op-transport'},btn('prev','◀',()=>inspect(index-1),{disabled:index===0,'aria-label':opsKt('previous')}),opsTime(current.at),h('input',{type:'range','data-ops':'seek',min:0,max:last,value:index,'aria-label':opsKt('event'),onChange:e=>inspect(Number(e.target.value))}),btn('next','▶',()=>inspect(index+1),{disabled:index===last,'aria-label':opsKt('next')}),opsKt('readOnly')),
      h('div',{className:'op-bar op-tools'},real ? (live ? opsKt('d24HEvery30S') : opsKt('finishedTurnsUpTo30Days')) : [opsKt('sampleTOOLS'),...Object.keys(opsMarks).map(t=>h('span',{key:t},opsLogo(t,15),t==='Calendar'?opsKt('calendar'):t))], replay && opsKt('d26SPerEventAt1'))),
    h('div',{className:'op-feed',ref:feed},h('div',{className:'op-bar'},decision?opsKt('decisionsActivity'):opsKt('activityJournal'),h('span',{style:{color:'var(--amber)'}},replay?opsKt('readOnly'):decision&&!choice.choice?opsKt('d1Decision'):live?'24 h':'Studio Forma')),
      snapshot?.partial && h('p',{role:'status'},opsKt('d5000TurnLimitReachedHistoryMayBeIncomplete')),
      decision && h('div',{className:'op-card op-alert'},h('div',{className:'op-bar'},'◆ Horizon · '+opsKt('simulation')),h('b',null,choice.choice?(choice.choice==='split'?opsKt('portalFridayDashboardMonday'):opsKt('allMonday'))+opsKt('unsentDraft'):opsKt('trainingFridayTheDashboardWillBeReadyMondayWhatShipsFriday')),h('div',null,choice.choice?btn('change',opsKt('change'),()=>choose('')):[btn('split',opsKt('portalFriday'),()=>choose('split')),btn('monday',opsKt('allMonday2'),()=>choose('monday'))])),
      cards.map((e,i)=>h(React.Fragment,{key:index-i},
        (!i || opsDay(e.at)!==opsDay(cards[i-1].at)) && h('div',{className:'op-day','data-ops':'day'},opsDate(e.at)),
        btn('row'+(index-i),h(React.Fragment,null,h('span',{className:'op-bar',style:e.failed?{color:'var(--amber)'}:{}},e.app && opsLogo(e.app,16),e.title,h('time',null,opsTime(e.at)),!real && h('strong',{'data-ops':'cost',title:opsKt('estimatedAICostSample')},opsCost(e.cents))),e.text,paused && !i && h('div',{style:{marginTop:6,color:'var(--kbdb-t2)'}},new Date(e.at).toLocaleDateString(langBase()==='fr'?'fr-FR':'en-US')+' · '+(real?opsKt('turnEnd'):e.node.slice(0,2).join(' → ')))),()=>inspect(index-i),{'data-ops':'event',className:'op-card'+(!i&&paused?' op-focus':'')}))),
      index+1>limit && btn('more',opsKt('showOlderEvents'),()=>setLimit(n=>n+40),{style:{marginTop:10}})))
}

function OpsHistory ({ events,index,inspect }) {
  const rows=events.slice(Math.max(0,index-11),index+1)
  const peak=Math.max(1,...rows.map(e=>e.tools || 0))
  return h('div',{style:{width:'100%',padding:20}},h('b',null,opsKt('toolCallsPerTurnAllChats')),
    h('div',{style:{display:'flex',gap:4,alignItems:'end',height:140}},rows.map((e,i)=>h('button',{key:i,title:opsTime(e.at)+' · '+e.title,'aria-label':opsTime(e.at)+' · '+e.title,onClick:()=>inspect(index-rows.length+1+i),style:{flex:1,padding:0,height:26+100*(e.tools||0)/peak,background:e.failed?'var(--amber)':'var(--green)',borderRadius:6,color:'var(--paper)',opacity:i===rows.length-1?1:.8}},e.tools ?? '–'))),
    h('div',{className:'op-bar',style:{justifyContent:'space-between',marginTop:9}},opsTime(rows[0].at),h('span',{style:{color:'var(--green)'}},opsKt('completed')),h('span',{style:{color:'var(--amber)'}},opsKt('failed')),opsTime(events[index].at)))
}

const operationsCSS = `
.kbdb-grid .kbdb-w:has(.kbdb-ops){grid-column:span 12;grid-row:span 10;padding:0;overflow:hidden}
.kbdb-grid .kbdb-w:has(.kbdb-ops)>.kbdb-wb{container-type:inline-size;margin:0;overflow:auto}
.kbdb-grid .kbdb-w:has(.kbdb-ops)>.kbdb-wh,.kbdb-grid .kbdb-w:has(.kbdb-ops)>.kbdb-wf{display:none}
.kbdb-ops{--line:var(--kbdb-b2);--paper:var(--kbdb-l1);--mist:color-mix(in srgb,var(--paper),var(--kbdb-t3) 6%);--green:color-mix(in srgb,var(--kbdb-s3),black 34%);--amber:color-mix(in srgb,var(--kbdb-s4),black 42%);display:grid;grid-template-columns:70% 30%;height:100%;flex:none;font:12px/1.45 system-ui;color:var(--kbdb-t1)}
[data-ds-dark-theme] .kbdb-ops{--green:color-mix(in srgb,var(--kbdb-s3),white 38%);--amber:color-mix(in srgb,var(--kbdb-s4),white 35%)}
.kbdb-ops :is(button,input){border:1px solid var(--line);background:var(--mist);border-radius:20px;padding:5px 11px;color:inherit;font:600 11px/1.3 ui-monospace,monospace;cursor:pointer;min-width:0}
.kbdb-ops button:hover:not(:disabled),.kbdb-ops button:focus-visible{border-color:var(--kbdb-accent)}
.kbdb-ops button:disabled{opacity:.55;cursor:default}
.kbdb-ops button[aria-pressed=true]{background:var(--kbdb-accent);color:white}
.kbdb-ops .op-left{display:flex;flex-direction:column;min-width:0;min-height:0}
.kbdb-ops .op-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font:600 11px/1.4 ui-monospace,monospace}
.kbdb-ops .op-period{margin-top:11px;padding-top:10px;border-top:1px solid var(--line);font-family:system-ui}
.kbdb-ops .op-period button{font:600 11px/1.3 system-ui;border-radius:7px;padding:5px 9px}
.kbdb-ops .op-period button[aria-pressed=true]{color:var(--kbdb-t1);border-color:var(--kbdb-accent);background:color-mix(in srgb,var(--kbdb-accent),transparent 90%)}
.kbdb-ops .op-period span{margin-left:auto;color:var(--kbdb-t2)}
.kbdb-ops .op-day{font:600 11px/1.4 system-ui;color:var(--kbdb-t2);padding:10px 2px 0}
.kbdb-ops .op-heading{padding:13px 16px 10px;border-bottom:1px solid var(--line)}
.kbdb-ops .op-title{margin-bottom:10px;gap:11px}
.kbdb-ops .op-dot{width:8px;height:8px;border-radius:50%;background:var(--kbdb-s3);outline:1px solid color-mix(in srgb,var(--kbdb-s3),transparent 55%);outline-offset:4px}
.kbdb-ops .op-map{flex:1;min-height:240px;display:flex;overflow:auto;align-items:center}
.kbdb-ops svg{width:100%;height:100%;display:block;flex:none}
.kbdb-ops svg text{fill:var(--kbdb-t1);font:700 11px system-ui;text-anchor:middle}
.kbdb-ops svg .op-sub{fill:var(--kbdb-t2);font:500 9.5px ui-monospace,monospace}
.kbdb-ops svg [role=button]{cursor:pointer}
.kbdb-ops svg [role=button]:is(:focus,:hover) circle{stroke:var(--kbdb-s1);stroke-width:3}
.kbdb-ops .op-tools,.kbdb-ops .op-transport{padding:9px 14px;border-top:1px solid var(--line);background:var(--mist);color:var(--kbdb-t2)}
.kbdb-ops .op-total{margin-left:auto;color:var(--kbdb-t1);font-variant-numeric:tabular-nums}
.kbdb-ops .op-card strong{color:var(--kbdb-t1);white-space:nowrap;border-left:1px solid var(--line);padding-left:7px}
.kbdb-ops .op-bar svg{background:white;border-radius:4px;padding:1px;box-sizing:border-box}
.kbdb-ops .op-tools span{display:inline-flex;align-items:center;gap:4px;background:var(--paper);border:1px solid var(--line);padding:3px 8px;border-radius:6px;color:var(--kbdb-t1)}
.kbdb-ops .op-transport input[type=range]{flex:1;min-width:75px;accent-color:var(--kbdb-accent);padding:0}
.kbdb-ops input[type=datetime-local]{border-radius:7px;background:var(--paper);max-width:100%;padding:5px}
.kbdb-ops .op-feed{background:var(--mist);border-left:1px solid var(--line);overflow:auto;padding:0 12px 12px}
.kbdb-ops .op-feed>.op-bar{padding:13px 3px;border-bottom:1px solid var(--line);justify-content:space-between}
.kbdb-ops .op-card{display:block;width:100%;text-align:left;background:var(--paper);border:1px solid var(--line);padding:11px 13px;border-radius:14px;margin-top:9px;font:12px/1.5 system-ui;overflow-wrap:anywhere}
.kbdb-ops .op-card .op-bar{margin-bottom:5px;color:var(--green);text-transform:uppercase}
.kbdb-ops time{margin-left:auto;font-weight:400;color:var(--kbdb-t2)}
.kbdb-ops .op-alert{background:color-mix(in srgb,var(--paper),var(--kbdb-s4) 9%);border-color:var(--kbdb-s4)}
.kbdb-ops .op-alert .op-bar{color:var(--amber)}
.kbdb-ops .op-alert button{margin:8px 5px 0 0;background:var(--paper)}
.kbdb-ops .op-alert button:first-of-type{background:var(--kbdb-s3);color:black}
.kbdb-ops .op-focus{border-color:var(--kbdb-s1);background:color-mix(in srgb,var(--paper),var(--kbdb-s1) 6%)}
.kbdb-ops .op-mobile{display:none}
@container kbdb (max-width:900px){.kbdb-grid .kbdb-w:has(.kbdb-ops){grid-row:span 16;grid-column:span 12}}
@container (max-width:900px){.kbdb-ops{grid-template-columns:100%;grid-template-rows:auto minmax(270px,1fr)}.kbdb-ops .op-feed{border-left:0;border-top:1px solid var(--line)}.kbdb-ops .op-map{height:365px;flex:none}.kbdb-ops .op-heading{padding:12px}.kbdb-ops .op-mobile{display:block}}
@container (max-width:680px){.kbdb-ops .op-map{height:290px}.kbdb-ops .op-tools{display:none}.kbdb-ops .op-title{font-size:10px}.kbdb-ops .op-bar{gap:5px}.kbdb-ops button{padding:6px 9px}}
`

function opsDemo (now) {
  const morning = new Date(now)
  morning.setHours(9,0,0,0)
  const start = +morning
  const groups = [opsKt('clientQuote'), 'Horizon', opsKt('billing'), opsKt('campaign')]
  const nodes = [
    [opsKt('request'), 'Gmail', 1], [opsKt('quote'), opsKt('noe'), 0], [opsKt('stock'), 'Lina', 3], [opsKt('review'), opsKt('noe'), 4],
    [opsKt('call'), opsKt('lea'), 2], [opsKt('schedule'), 'Alix', 3], [opsKt('decision'), 'Horizon', 4],
    [opsKt('invoice'), 'Gmail', 1], [opsKt('check'), 'Kaby', 3], [opsKt('bank'), 'EUR', 3], [opsKt('matched'), 'Stripe', 3],
    ['Brief', 'Studio', 0], [opsKt('design'), 'Maya', 0], [opsKt('artwork'), 'Maya', 3]
  ]
  // Fictional AI estimates in euro cents per event, not app fees or invoice amounts.
  const costs = [1,6,2,4,9,3,0,1,2,1,2,1,12,8]
  const apps = ['Gmail',null,null,null,'Meet','Calendar',null,'Gmail',null,null,'Stripe','Slack','Figma','Figma']
  const order = [7, 0, 4, 11, 8, 1, 5, 9, 12, 6, 2, 10, 3, 13]
  const descriptions = [
    opsKt('quoteRequestReceivedByEmail'), opsKt('noePreparesAnEstimate'), opsKt('linaConfirmsAvailability'), opsKt('noeReviewsTheQuoteBeforeApproval'),
    opsKt('leaConfirmsFridayTraining'), opsKt('alixChecksTheDatesPortalFridayDashboardMonday'), opsKt('horizonAwaitsADeliveryChoiceNothingSent'),
    opsKt('invoiceReceivedByTheStudio'), opsKt('kabyChecksTheAmountAndReference'), opsKt('matchingTransferFound'), opsKt('invoiceAndPaymentMatched'),
    opsKt('theStudioSharesTheBriefWithMaya'), opsKt('mayaPreparesTwoCampaignVariants'), opsKt('twoVisualsReadyForReview')
  ]
  const sample = order.map((id, i) => {
    const group = id < 4 ? 0 : id < 7 ? 1 : id < 11 ? 2 : 3
    return { at: start + i * 120000, id, group, cents:costs[id], app:apps[id], title: groups[group], text: descriptions[id], node: nodes[id] }
  })
  // One route per prior day. Keep each day's topology separate during playback.
  const history = []
  for (let days=29; days>0; days--) {
    const date = new Date(start)
    date.setDate(date.getDate()-days)
    date.setHours(9+days%7)
    const ids = days===1 ? [7,8,9,10,0] : [[0,1],[4,5],[11,12],[7,8]][days%4]
    ids.forEach((id,i)=>history.push({...sample.find(e=>e.id===id), at:+date+i*120000}))
  }
  return history.concat(sample)
}

function OpsMap ({ events, index, inspect, moving, speed, compact }) {
  const svg = useRef(null)
  useEffect(() => {
    const el = svg.current
    if (moving && !reduceMotion()) el.unpauseAnimations(); else el.pauseAnimations()
  }, [moving])
  const colors = ['#0898b9', '#ed4938', '#6557fa', '#008b77', '#ed4991']
  const icons = ['M-5 -3H2V3H-5Z M2 0L6 -3V3Z','M-5 -3H5V4H-5Z M-5 -3L0 1L5 -3','M3 -3Q-3 -5 -3 -2C-3 1 3 -1 3 2Q3 5 -3 3 M0 -5V5','M-5 -2L0 -5L5 -2Z M-4 0V3 M0 0V3 M4 0V3 M-5 5H5','M-2 -2A2 2 0 1 0 2 -2A2 2 0 1 0 -2 -2 M-4 4Q0 -2 4 4','M-4 0L-1 3L4 -3']
  const sources = [['Google Meet',opsKt('meetings')],['Gmail',opsKt('requests')],['Stripe',opsKt('payments')],[opsKt('bank'),opsKt('accounting')],['Slack','Studio Forma']]
  const centers = [[455,105],[704,105],[455,305],[704,305]]
  const focus = events[index]
  const paths = [], labels = []
  function link (d, color, active, key) {
    paths.push(h('path', { key, d, fill: 'none', stroke: color, opacity: active ? .62 : .19, strokeWidth: active ? 1.6 : 1 }))
    if (active && !key.startsWith('n') && !reduceMotion()) paths.push(h('g', { key: 'p'+key }, h('circle',{r:9,fill:color,opacity:.22}), h('circle',{r:5,fill:color,style:{filter:'blur(1px)'}}),h('circle',{r:2,fill:'white'}), h('animateMotion', { path:d, dur:(2.8/speed)+'s', repeatCount:'indefinite' })))
  }
  function orb (key,x,y,icon,label,sub,dy,selected,action,dim,app) {
    const source = key[0] === 's', color = colors[icon] || '#05976f'
    const text = { x:source ? -19 : 0, y:dy, style:{textAnchor:source?'end':'middle'} }
    labels.push(h('g',{key,transform:`translate(${x} ${y})`,opacity:dim ? .65 : 1,...(action ? {role:'button',tabIndex:0,'aria-label':label+' · '+sub,onClick:action,onKeyDown:e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();action()}}} : {})},
      h('circle',{r:source?14:11,fill:app?'white':color,style:{filter:`drop-shadow(0 1px 6px ${color}66)`}}),
      selected && h('circle',{r:15,fill:'none',stroke:color,strokeWidth:1.6}),
      app ? opsLogo(app,source?19:15,true) : h('path',{d:icons[icon],fill:'none',stroke:'white',strokeWidth:1.4,strokeLinejoin:'round',strokeLinecap:'round'}),
      h('text',text,label),h('text',{...text,y:dy+12,className:'op-sub'},sub)))
  }
  const channel = ({ Gmail:1, Meet:0, Stripe:2, Slack:4 })[focus?.app] ?? [1,0,3,4][focus?.group]
  sources.forEach(([a,b],i)=>{
    if (compact) return
    const y=57+i*74
    link(`M140 ${y} C204 ${y} 202 205 268 205`,i===channel?colors[i]:'#8290a4',i===channel,'src'+i)
    orb('s'+i,140,y,i,a,b,-2,false,null,false,['Meet','Gmail','Stripe',null,'Slack'][i])
  })
  centers.forEach(([x,y],g)=>{
    if (compact && focus.group!==g) return
    const col=['#04966c','#079dc1','#e68416','#039e88'][g], active=focus?.group===g
    const group=events.filter(e=>e.group===g).sort((a,b)=>a.id-b.id)
    const pts=g%2?[[-59,-23],[59,-23],[0,41]]:[[-67,0],[0,-40],[67,0],[0,40]]
    if (!group.length) return
    const [entryX,entryY] = pts[group[0].id-[0,4,7,11][g]]
    const bend = g===1 || g===3 ? 205 : y+entryY
    link(`M268 205 C350 205 ${x-144} ${bend} ${x+entryX} ${y+entryY}`,col,active,'g'+g)
    paths.push(h('ellipse',{key:'e'+g,cx:x,cy:y,rx:90,ry:58,fill:'none',stroke:col,strokeDasharray:'3 6',opacity:.43}))
    group.forEach(e=>{
      const p=e.id-[0,4,7,11][g], [dx,dy]=pts[p], seen=events.indexOf(e)<=index
      const prior=pts[p-1]
      if(prior) link(`M${x+prior[0]} ${y+prior[1]}L${x+dx} ${y+dy}`,col,seen && group.some(t=>t.id===e.id-1),'n'+e.id)
      orb('n'+e.id,x+dx,y+dy,seen && e!==focus && e.id!==6?5:e.node[2],e.node[0],e.node[1],dy<0?-31:25,e===focus,seen?()=>inspect(events.indexOf(e)):null,!seen,e.app)
    })
    if(group.length) labels.push(h('g',{key:'t'+g,transform:`translate(${x} ${y})`},h('rect',{x:-51,y:-10,width:102,height:20,rx:10,fill:'var(--paper)',stroke:col,strokeOpacity:.5}),h('text',{y:3.5,style:{font:'600 10px ui-monospace,monospace',fill:g===2?'var(--amber)':'var(--kbdb-t1)'}},group[0].title)))
  })
  return h('svg',{ref:svg,viewBox:compact ? `${centers[focus.group][0]-146} ${centers[focus.group][1]-100} 292 200` : '0 0 850 410','aria-label':opsKt('sampleRoutes')},
    h('path',{d:'M455 105H704V305H455Z',fill:'none',stroke:'#eea945',opacity:.32,strokeDasharray:'4 8'}),paths,labels,
    h('circle',{cx:268,cy:205,r:24,fill:'#2563eb',style:{filter:'drop-shadow(0 0 15px #2563eb80)'}}),h('text',{x:268,y:213,style:{fontSize:23,fill:'white'}},'K'),h('text',{x:268,y:245},'Kaby'),h('text',{x:268,y:258,className:'op-sub'},opsKt('chiefOfStaff')))
}
