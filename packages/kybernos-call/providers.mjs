// kybernos-call: the five slots of a call and the providers that can fill them.
//
// This file is the one place that says what a call is made of. The settings page draws itself from it (a provider page is
// its fields, its price, its key link and its test), the health check walks it, and the worker is told the choice through
// the dispatch metadata. Adding a provider to the page is adding an entry here; making it work is an adapter in the worker.
//
//   listen   your voice to text          think   who answers (the session's model: nothing to set)
//   speak    text to voice               face    an animated avatar (optional)
//   line     the live transport of voice and video (LiveKit)
//
// `cost` is the estimate in cents per minute of call, assuming the assistant speaks half the time and no free tier applies
// (prices read on the providers' own pages, October 2026).
//
// Every provider listed is one a call can really use today: a provider that is only planned is not listed (2026-12-06).
//
// `chain` says which of the two ways of calling a block belongs to: 'stages' (the chain run on this computer by the call engine, over
// LiveKit), 'agent' (the Kybernos agent: one agent on the Kybernos server listens, thinks and speaks; its key is the server's) or 'both'.
// `local: true`: the block runs on this computer, so a call that uses it only works while the computer is on. Setups (call-setups.mjs)
// are made of these blocks, and the channels a setup can serve are worked out from them.
//
// Text is { fr, en }: French is the source language of the app, English its pair.

const t = (fr, en) => ({ fr, en })

export const SLOTS = Object.freeze([
  { id: 'listen', icon: 'ear', name: t('Écoute', 'Listen'), sub: t('ta voix en texte', 'your voice to text'),
    help: t('Transforme ce que tu dis en texte pour que l’assistant puisse le lire. La précision et la vitesse comptent le plus. Gratuit ou presque.',
      'Turns what you say into text so the assistant can read it. Accuracy and speed matter most. Free or nearly free.') },
  { id: 'think', icon: 'bulb', name: t('Cerveau', 'Think'), sub: t('qui répond', 'who answers'),
    help: t('Qui répond : le modèle de l’agent, avec ses outils et ses droits, ou l’agent Kybernos qui lui demande ses outils.',
      'Who answers: the agent’s own model, with its tools and permissions, or the Kybernos agent, which asks it for its tools.') },
  { id: 'speak', icon: 'speaker', name: t('Voix', 'Speak'), sub: t('texte en voix', 'text to voice'),
    help: t('Lit la réponse à voix haute. C’est ici qu’on choisit une voix naturelle, ou la tienne. Si un fournisseur échoue, la voix du Mac prend le relais : un appel n’est jamais muet.',
      'Reads the answer aloud. This is where a natural voice, or your own cloned voice, comes from. If a provider fails, the Mac voice takes over so a call is never silent.') },
  { id: 'face', icon: 'face', name: t('Visage', 'Face'), sub: t('avatar animé', 'animated avatar'),
    help: t('Facultatif. Un avatar dont les lèvres suivent la voix. Un même fournisseur dessine le visage, synchronise les lèvres et envoie la vidéo.',
      'Optional. An avatar whose lips follow the voice. One provider draws the face, syncs the lips and sends the video.') },
  { id: 'line', icon: 'radio', name: t('Ligne', 'Line'), sub: t('par où arrivent les appels', 'how calls arrive'),
    help: t('Transporte la voix (et la vidéo) entre l’appelant et l’agent : le navigateur, un site, un numéro de téléphone. Une ligne peut avoir plusieurs transports.',
      'Carries the voice (and video) between the caller and the agent: the browser, a website, a phone number. A line may have several transports.') }
])

const secret = (name, fr, en) => ({ kind: 'secret', name, label: t(fr, en) })

/**
 * Field kinds:
 *   secret   a value written to kybernos/livekit.env, never shown again
 *   env      a plain value in that file (shown)
 *   switch   '0' / '1' in that file
 *   setting  a choice kept in settings.json under providers.<id>.<name>
 *   models   the same, but the choices are the audio models found in the user's Models ("<provider>:<model>", listen or speak):
 *            the page lists them, the call checks them when it uses them
 */
export const PROVIDERS = Object.freeze([
  // ── listen ───────────────────────────────────────────────────────────
  { id: 'groq', chain: 'stages', cost: 0.07, slot: 'listen', available: true, source: 'key', tags: ['online'], test: 'groq',
    name: t('Groq Whisper', 'Groq Whisper'), price: t('0,04 $ l’heure d’audio', '$0.04 per audio hour'), url: 'https://console.groq.com/keys',
    note: t('Rapide. Environ 12 % de mots faux (turbo), contre 10,3 % pour la grande version, trois fois plus chère.', 'Fast. About 12 % wrong words (turbo), against 10.3 % for the large version, three times the price.'),
    fields: [
      secret('GROQ_API_KEY', 'Clé API', 'API key'),
      { kind: 'setting', name: 'model', label: t('Modèle', 'Model'), default: 'whisper-large-v3-turbo', options: [
        { value: 'whisper-large-v3-turbo', label: t('whisper-large-v3-turbo · 0,04 $/h', 'whisper-large-v3-turbo · $0.04/h') },
        { value: 'whisper-large-v3', label: t('whisper-large-v3 · 0,111 $/h', 'whisper-large-v3 · $0.111/h') }] }] },
  { id: 'models-asr', chain: 'stages', cost: 0, slot: 'listen', available: true, source: 'models', tags: ['models'], test: 'models',
    name: t('Un modèle de tes Modèles', 'A model from your Models'), price: t('Inclus dans ton offre', 'Included in your plan'),
    note: t('Un modèle d’écoute d’un fournisseur déjà configuré dans Modèles : la clé est celle de ce fournisseur, rien à coller.', 'A listening model of a provider already set up in Models: the key is that provider’s, nothing to paste.'),
    fields: [{ kind: 'models', name: 'model', want: 'listen', label: t('Modèle d’écoute', 'Listening model') }] },
  { id: 'app-dictation', chain: 'stages', cost: 0, slot: 'listen', available: true, source: 'models', tags: ['models'], test: 'dictation',
    name: t('Dictée de l’app', 'App dictation'), price: t('Inclus dans ton offre', 'Included in your plan'),
    note: t('Le modèle qu’utilise déjà la dictée de l’app (le micro de la zone de message).', 'The model the app’s dictation already uses (the microphone of the message box).'), fields: [] },

  // The Kybernos agent's ear (Cartesia's streaming Whisper, on the Kybernos server): part of the agent, never of the chain of stages.
  { id: 'kybernos-listen', chain: 'agent', cost: 0, slot: 'listen', available: true, source: 'server', tags: ['online'],
    name: t('Écoute de l’agent Kybernos', 'Kybernos agent listening'), price: t('Comprise dans l’agent Kybernos', 'Included in the Kybernos agent'),
    note: t('Le Whisper temps réel de Cartesia, sur le serveur Kybernos. Aucune clé à coller : il faut être connecté à Kybernos.', 'Cartesia’s realtime Whisper, on the Kybernos server. No key to paste: you need to be signed in to Kybernos.'), fields: [] },

  // ── think ────────────────────────────────────────────────────────────
  { id: 'session', chain: 'stages', cost: 0, slot: 'think', available: true, source: 'none', tags: [],
    name: t('Le modèle de ta session', 'Your session’s model'), price: t('Déjà dans ton chat', 'Already in your chat'), note: t('Change-le dans le chat.', 'Change it in the chat.'), fields: [] },

  // The Kybernos agent (`cost` is the whole agent: listening, answer and voice; the AGENT_MODES estimate below).
  { id: 'kybernos-agent', chain: 'agent', cost: 6, slot: 'think', available: true, source: 'server', tags: ['online'],
    name: t('L’agent Kybernos', 'The Kybernos agent'), price: t('Environ 0,06 $ la minute avec l’écoute et la voix, compté par Kybernos', 'About $0.06 per minute with listening and voice, counted by Kybernos'),
    note: t('Un agent sur le serveur Kybernos répond avec les consignes du rôle (ou de Kaby). Pour un outil, un fichier ou une compétence, il les demande à l’assistant du rôle, comme dans le chat.', 'An agent on the Kybernos server answers with the role’s (or Kaby’s) instructions. For a tool, a file or a skill, it asks the role’s assistant, like in the chat.'), fields: [] },

  // ── speak: the first four are engines of the app's own voice system (the Voice settings); ElevenLabs is the clone provider ──
  { id: 'app', chain: 'stages', local: true, cost: 0, slot: 'speak', available: true, source: 'none', tags: ['local'], engine: null,
    name: t('Voix de l’app', 'App voice'), price: t('Gratuit', 'Free'), note: t('La voix choisie dans Réglages › Voix de l’app.', 'The voice chosen in the app’s Voice settings.'), fields: [] },
  { id: 'edge', chain: 'stages', cost: 0, slot: 'speak', available: true, source: 'none', tags: ['online'], engine: 'edge',
    name: t('Edge (Microsoft)', 'Edge (Microsoft)'), price: t('Gratuit, sans clé', 'Free, no key'), note: t('Voix neuronales naturelles. Le texte est envoyé à Microsoft pour être lu.', 'Natural neural voices. The text is sent to Microsoft to be read.'), fields: [] },
  { id: 'piper', chain: 'stages', local: true, cost: 0, slot: 'speak', available: true, source: 'none', tags: ['local'], engine: 'piper',
    name: t('Piper', 'Piper'), price: t('Gratuit, sur l’ordinateur', 'Free, on this computer'), note: t('Privé. Environ 1 s avant la première phrase.', 'Private. About 1 s before the first sentence.'), fields: [] },
  { id: 'supertonic', chain: 'stages', local: true, cost: 0, slot: 'speak', available: true, source: 'none', tags: ['local'], engine: 'supertonic',
    name: t('Supertonic', 'Supertonic'), price: t('Gratuit, sur l’ordinateur', 'Free, on this computer'), note: t('Multilingue. Environ 2 s avant la première phrase.', 'Multilingual. About 2 s before the first sentence.'), fields: [] },
  { id: 'say', chain: 'stages', local: true, cost: 0, slot: 'speak', available: true, source: 'none', tags: ['local'], engine: 'say',
    name: t('Voix du Mac', 'Mac voice'), price: t('Gratuit', 'Free'), note: t('Instantanée, mais robotique.', 'Instant, but robotic.'), fields: [] },
  { id: 'elevenlabs', chain: 'stages', cost: 8, slot: 'speak', available: true, source: 'key', tags: ['online', 'clone'], test: 'elevenlabs', clone: true, url: 'https://elevenlabs.io/app/settings/api-keys',
    name: t('ElevenLabs (voix clonées)', 'ElevenLabs (cloned voices)'), price: t('À partir de 6 $ par mois', 'From $6 per month'),
    note: t('Sert aux voix enregistrées : le clonage de voix est inclus dès l’offre à 6 $ (30 000 crédits). Environ 1 crédit par caractère.', 'Used for recorded voices: voice cloning is included from the $6 plan (30,000 credits). About 1 credit per character.'),
    fields: [
      secret('ELEVENLABS_API_KEY', 'Clé API', 'API key'),
      { kind: 'setting', name: 'model', label: t('Modèle', 'Model'), default: 'eleven_multilingual_v2', options: [
        { value: 'eleven_multilingual_v2', label: t('eleven_multilingual_v2 · 1 crédit par caractère', 'eleven_multilingual_v2 · 1 credit per character') },
        { value: 'eleven_flash_v2_5', label: t('eleven_flash_v2_5 · 0,5 crédit par caractère', 'eleven_flash_v2_5 · 0.5 credit per character') }] }] },
  { id: 'models-tts', chain: 'stages', cost: 0, slot: 'speak', available: true, source: 'models', tags: ['models'], engine: 'models',
    name: t('Un modèle de tes Modèles', 'A model from your Models'), price: t('Inclus dans ton offre', 'Included in your plan'),
    note: t('Un modèle de voix d’un fournisseur déjà configuré dans Modèles : la clé est celle de ce fournisseur, rien à coller. Le texte lui est envoyé.', 'A voice model of a provider already set up in Models: the key is that provider’s, nothing to paste. The text is sent to it.'), fields: [] },
  // The Kybernos agent's voice (Cartesia Sonic, on the Kybernos server): the voice is Kybernos's, chosen by the server for now.
  { id: 'kybernos-voice', chain: 'agent', cost: 0, slot: 'speak', available: true, source: 'server', tags: ['online'],
    name: t('Voix de l’agent Kybernos', 'Kybernos agent voice'), price: t('Comprise dans l’agent Kybernos', 'Included in the Kybernos agent'),
    note: t('Cartesia Sonic, sur le serveur Kybernos : très faible latence. La voix est celle de Kybernos pour l’instant.', 'Cartesia Sonic, on the Kybernos server: very low latency. The voice is Kybernos’s for now.'), fields: [] },

  // ── face ─────────────────────────────────────────────────────────────
  { id: 'none', chain: 'both', cost: 0, slot: 'face', available: true, source: 'none', tags: [],
    name: t('Pas de visage', 'No face'), price: t('Voix seule', 'Voice only'), note: t('L’appel reste vocal. Le bouton caméra est grisé et dit pourquoi.', 'Calls stay voice only. The camera button is off and says why.'), fields: [] },
  { id: 'liveavatar', chain: 'stages', cost: 9.5, slot: 'face', available: true, source: 'key', tags: ['online', 'catalogue'], test: 'liveavatar', url: 'https://app.liveavatar.com/developers',
    name: t('LiveAvatar (HeyGen)', 'LiveAvatar (HeyGen)'), price: t('1 crédit la minute (mode LITE)', '1 credit per minute (LITE mode)'),
    note: t('Gratuit : 10 crédits par mois, soit environ 10 minutes. Au-delà environ 0,09 à 0,095 $ le crédit.', 'Free: 10 credits a month, about 10 minutes. Beyond that about $0.09 to $0.095 per credit.'),
    fields: [
      secret('LIVEAVATAR_API_KEY', 'Clé API', 'API key'),
      { kind: 'env', name: 'LIVEAVATAR_AVATAR_ID', label: t('Identifiant du visage', 'Avatar ID'), avatars: true, required: true },
      { kind: 'switch', name: 'LIVEAVATAR_SANDBOX', label: t('Mode test gratuit (sandbox) : un seul visage, sessions courtes', 'Free test mode (sandbox): one face, short sessions') }] },
  // The face of the « full agent » call: Kybernos's own face service (FlashHead on a rented graphics card), asked of the Kybernos server. No key to paste: the server
  // hands the page a short token. `quality` is the one setting: Smooth is the default and the only one that is ever started on its own; High quality is a bigger
  // card (about twice the price), used only when this setting says so (docs/dev/call-agent-contract.md, « The face »). `cost` is the Smooth one.
  { id: 'kybernos', chain: 'agent', cost: 3.3, slot: 'face', available: true, source: 'server', tags: ['online', 'photo'],
    name: t('Visage Kybernos', 'Kybernos face'), price: t('Environ 0,033 $ la minute (Fluide), compté par Kybernos', 'About $0.033 per minute (Smooth), counted by Kybernos'),
    note: t('Un visage dessiné à partir d’une photo, dont les lèvres suivent la voix de l’agent complet. Il faut être connecté à Kybernos ; aucune clé à coller. Le visage met jusqu’à quelques minutes à démarrer la première fois : l’appel commence en voix seule et le visage arrive dès qu’il est prêt. Sans le mode « Agent complet », l’appel reste vocal.',
      'A face drawn from a photo, whose lips follow the voice of the full agent. You need to be signed in to Kybernos; no key to paste. The face can take a few minutes to start the first time: the call begins as voice only and the face arrives as soon as it is ready. Without the « Full agent » mode the call stays voice only.'),
    fields: [
      { kind: 'setting', name: 'quality', label: t('Qualité', 'Quality'), default: 'smooth', options: [
        { value: 'smooth', label: t('Fluide · environ 0,033 $/min', 'Smooth · about $0.033/min') },
        { value: 'high', label: t('Haute qualité · environ 0,072 $/min', 'High quality · about $0.072/min') }] }] },

  // ── line ─────────────────────────────────────────────────────────────
  { id: 'livekit', chain: 'stages', cost: 0.1, slot: 'line', available: true, source: 'key', tags: ['online'], test: 'livekit', url: 'https://cloud.livekit.io',
    name: t('LiveKit', 'LiveKit'), price: t('Gratuit pour commencer', 'Free to start'),
    note: t('LiveKit Cloud : 5 000 minutes de participants par mois, soit environ 2 500 minutes d’appel. Ou ton propre serveur LiveKit (LiveAvatar en mode LITE ne fonctionne pas avec).', 'LiveKit Cloud: 5,000 participant minutes a month, about 2,500 call minutes. Or your own LiveKit server (LiveAvatar LITE does not work with it).'),
    fields: [
      { kind: 'env', name: 'LIVEKIT_URL', label: t('Adresse du projet', 'Project address'), required: true },
      secret('LIVEKIT_API_KEY', 'Clé API', 'API key'),
      secret('LIVEKIT_API_SECRET', 'Secret API', 'API secret')] },
  // The page talks straight to the Kybernos agent (no LiveKit key). Voice; the Kybernos face is drawn by the page itself.
  { id: 'kybernos-web', chain: 'agent', cost: 0, slot: 'line', available: true, source: 'server', tags: ['online'],
    name: t('Web Kybernos', 'Kybernos web'), price: t('Compris dans l’agent Kybernos', 'Included in the Kybernos agent'),
    note: t('L’app, une page de ton site ou le widget parlent directement à l’agent Kybernos. Aucune clé à coller.', 'The app, a page of your site or the widget talk straight to the Kybernos agent. No key to paste.'), fields: [] },
  // Phone numbers (and WhatsApp calls on them) go through Telnyx to the Kybernos agent, on the server. The number is ordered and set in Kybernos Connect.
  { id: 'kybernos-phone', chain: 'agent', cost: 0, slot: 'line', available: true, source: 'server', tags: ['online', 'phone'],
    name: t('Téléphone Kybernos', 'Kybernos phone'), price: t('Selon ton numéro, compté par Kybernos', 'Depends on your number, counted by Kybernos'),
    note: t('Un numéro de téléphone Kybernos (Telnyx) répond avec l’agent Kybernos, et les appels WhatsApp sur ce numéro aussi. Le numéro se commande dans Kybernos Connect.', 'A Kybernos phone number (Telnyx) answers with the Kybernos agent, and so do WhatsApp calls to it. The number is ordered in Kybernos Connect.'), fields: [] }
])

/**
 * The two ways a call can be made (the setting `use.agent`). Not a slot of the chain above: a call is EITHER that chain (Listen, Think, Speak,
 * Face over a Line, the "by stages" mode, the default) OR one agent that listens, thinks and speaks by itself and is reached directly by
 * the page ("full agent"). The agent mode has no key to paste: Kybernos's own server holds the Cartesia key and hands the page a short session
 * (`call-agent.mjs`, docs/dev/call-agent-contract.md), so it needs the person signed in to Kybernos and nothing else. Both modes may put a face on top.
 */
export const AGENT_MODES = Object.freeze([
  { id: 'stages', cost: 0, available: true, source: 'none',
    name: t('Par étages', 'By stages'), price: t('Selon les fournisseurs choisis', 'Depends on the providers chosen'),
    note: t('Ton assistant de session répond, avec ses outils : un fournisseur écoute, un autre parle, un autre dessine le visage.', 'Your session’s assistant answers, with its tools: one provider listens, another speaks, another draws the face.') },
  { id: 'cartesia', cost: 6, available: true, source: 'server',
    name: t('Agent complet (Cartesia)', 'Full agent (Cartesia)'), price: t('Environ 0,06 $ la minute, compté par Kybernos', 'About $0.06 per minute, counted by Kybernos'),
    note: t('Un agent écoute, réfléchit et parle tout seul, comme au téléphone, avec la voix de Kybernos et les consignes du rôle (ou de Kaby). Quand il faut un outil, un fichier ou une compétence, l’agent les demande à l’assistant du rôle (ou de Kaby), comme dans le chat, si le serveur Kybernos le permet ; sinon l’outil de rendez-vous de la ligne téléphonique reste attaché. Il faut être connecté à Kybernos ; aucune clé à coller.', 'One agent listens, thinks and speaks by itself, like on the phone, with the role’s instructions (or Kaby’s). When a tool, a file or a skill is needed, the agent asks the role’s (or Kaby’s) assistant for it, like in the chat, if the Kybernos server allows it; otherwise the phone line’s appointment tool stays attached. You need to be signed in to Kybernos; no key to paste.') }
])
export const AGENT_MODE_IDS = Object.freeze(AGENT_MODES.map((m) => m.id))

// Keys that belong to no block of a call yet: listed only in Settings › AI Providers and Models › Your keys, never in a slot.
// Anam: the photo face an agent's page makes once from its portrait (anam-avatar.mjs, the route /kybernos-call/photo-face). The call
// worker does not draw an Anam face yet, so Anam is not a face provider of a call (see the rule at the top of this file).
// `price` is Anam's own, read on its page on 2026-10-22; the price of making a face is not published.
export const KEY_SERVICES = Object.freeze([
  { id: 'anam', slot: 'face', available: false, source: 'key', tags: ['online', 'photo'], url: 'https://lab.anam.ai',
    name: t('Anam (visage photo)', 'Anam (photo face)'), price: t('0,16 $ la minute d’appel, 30 minutes gratuites par mois', '$0.16 per minute of call, 30 free minutes a month'),
    note: t('Sert à faire un visage animé à partir du portrait d’un agent, sur sa page Visage. Les appels ne l’utilisent pas encore.', 'Used to make an animated face from an agent’s portrait, on its Face page. Calls do not use it yet.'),
    fields: [secret('ANAM_API_KEY', 'Clé API', 'API key')] }
])
export const DEFAULT_AGENT_MODE = 'cartesia' // since the split of Settings › Audio & Video Calls (2026-12-06): an agent's call is the full agent unless the agent's page says « By stages »

/** Is every secret (and every required value) of a provider set? `keys` is what the store reports: { NAME: { set } }. */
export const isConfigured = (provider, keys) => provider.fields
  .filter((f) => f.kind === 'secret' || f.required === true)
  .every((f) => keys[f.name] !== undefined && keys[f.name].set === true)


const MODEL_RE = /^[A-Za-z0-9._-]{1,80}:[A-Za-z0-9._:-]{1,80}$/
const byId = new Map(PROVIDERS.map((p) => [p.id, p]))
export const providerById = (id) => byId.get(id) ?? null
export const providersOf = (slot) => PROVIDERS.filter((p) => p.slot === slot)
export const availableIds = (slot) => providersOf(slot).filter((p) => p.available).map((p) => p.id)

/** The setting a provider's `setting` field may take: its default when nothing valid is saved. */
export const configOf = (providerId, saved) => {
  const p = providerById(providerId)
  const out = {}
  if (p === null) return out
  for (const f of p.fields) {
    const have = saved !== null && typeof saved === 'object' ? saved[f.name] : undefined
    if (f.kind === 'models') out[f.name] = (typeof have === 'string' && MODEL_RE.test(have)) ? have : ''
    else if (f.kind === 'setting') out[f.name] = (typeof have === 'string' && f.options.some((o) => o.value === have)) ? have : f.default
  }
  return out
}

/** Checks `providers: { id: { name: value } }` from a patch: only known `setting` fields with a listed option are kept. */
export const checkProviderConfig = (patch) => {
  const kept = {}
  const refused = {}
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return { kept, refused: { providers: 'an object of provider settings' } }
  for (const [id, values] of Object.entries(patch)) {
    const p = providerById(id)
    if (p === null) { refused['providers.' + id] = 'unknown provider'; continue }
    if (values === null || typeof values !== 'object' || Array.isArray(values)) { refused['providers.' + id] = 'an object'; continue }
    for (const [name, value] of Object.entries(values)) {
      const f = p.fields.find((x) => (x.kind === 'setting' || x.kind === 'models') && x.name === name)
      if (f === undefined) { refused['providers.' + id + '.' + name] = 'not a setting of this provider'; continue }
      if (f.kind === 'models') {
        // The models come from the user's own configuration: the shape is checked here, whether the model exists is checked when it is used.
        if (typeof value !== 'string' || !(value === '' || MODEL_RE.test(value))) { refused['providers.' + id + '.' + name] = 'a model as "<provider>:<model>"'; continue }
      } else if (typeof value !== 'string' || !f.options.some((o) => o.value === value)) { refused['providers.' + id + '.' + name] = 'one of: ' + f.options.map((o) => o.value).join(', '); continue }
      if (kept[id] === undefined) kept[id] = {}
      kept[id][name] = value
    }
  }
  return { kept, refused }
}
