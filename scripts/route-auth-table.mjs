// The plugin routes that are called WITHOUT DSH's browser session, written down with who calls them and what the handler checks instead.
//
// DSH 0.2.3-alpha.2 and later ask for a browser session on every plugin route unless the route declares `auth`; the others answer a bare
// `401 unauthorized` before the handler runs. Older engines ignore the field. `node scripts/test-route-auth.mjs` mounts every bundle and fails
// when a route listed here does not declare it (the caller named here would be refused), when a route declares it and is not listed here, when
// the rule admits more or less than the entry says, or when the handler of a fenced route answers an outsider with a 2xx.
//
// An entry: the bundle, `path` (or `paths`), `who`, optionally `methods` (the only methods opened; none = all), `fence` and `reason`.
//   who    'local'   a program of this computer: `auth: localProgram` (route-auth.mjs), open over the loopback only
//          'anyone'  `auth: 'anonymous'`: any caller the engine's Host and Origin fence lets in
//   fence  what the handler checks by itself: 'secret' · 'token' · 'origin' · 'host' · 'published' (a widget the owner switched on) · 'public' (nothing to protect)
//
// Everything not listed here keeps the engine's default. Adding an entry opens a route: it is reviewed as a decision.
//
// The engine runs its own fence first, whatever a route declares: the Host must be the loopback, the listener's address or a `--trusted-host`
// name, a request a browser marks `cross-site` is refused, and an Origin, when there is one, must name that same Host (docs/dev/route-origin-rule.md).
export const SESSIONLESS = [
  // ── anyone ────────────────────────────────────────────────────────────────────────────────────────────────────
  { bundle: 'kybernos-plugin', path: '/kybernos/hooks', who: 'anyone', fence: 'secret',
    reason: 'The webhook receiver: the outside service that fires an automation has the automation\'s own secret and no session.' },
  { bundle: 'kybernos-db', path: '/kybernos-db/feed', who: 'anyone', fence: 'secret',
    reason: 'Live orders: the shop posts each order from another machine with no session; the feed\'s secret, or the shop\'s own signature over the body with the key the person pasted, is the fence (kybernos-db/live).' },
  { bundle: 'kybernos-db', paths: ['/kybernos-db/esign/sign/open', '/kybernos-db/esign/sign/document', '/kybernos-db/esign/sign/submit', '/kybernos-db/esign/sign/decline', '/kybernos-db/esign/sign/copy', '/kybernos-db/esign/sign/copy/file'], who: 'anyone', fence: 'token',
    reason: 'The signing page: a signer has no DSH session; their one-time token (in a header) is the fence, rate limited, and the handler admits only a loopback peer at the loopback Host (kybernos-db/esign/sign-routes.mjs).' },
  { bundle: 'kybernos-db', paths: ['', '/app.mjs', '/page.css', '/ink.mjs', '/pdf.min.mjs', '/pdf.worker.min.mjs'].map((f) => '/kybernos-db/esign/sign' + f), who: 'anyone', fence: 'host',
    reason: 'The files of that page: public code, the same for everybody, no data. The handler admits only this computer (loopback peer and Host).' },
  { bundle: 'kybernos-plugin', path: '/kybernos/s', who: 'anyone', fence: 'token',
    reason: 'A share link: the token is the whole fence (GET and HEAD only).' },
  { bundle: 'kybernos-plugin', path: '/kybernos/widget.js', who: 'anyone', fence: 'public',
    reason: 'The website widget\'s script: a static file.' },
  { bundle: 'kybernos-plugin', path: '/kybernos/widget/api/config', who: 'anyone', methods: ['GET'], fence: 'public',
    reason: 'The public projection of a widget (title, colour, greeting). The write (POST) is the owner\'s page and keeps the session.' },
  { bundle: 'kybernos-plugin', path: '/kybernos/widget/api/message', who: 'anyone', fence: 'published',
    reason: 'A visitor\'s message: accepted only for a widget the owner published and left on; a conversation is read by its id.' },
  { bundle: 'kybernos-plugin', path: '/kybernos/widget/api/history-delete', who: 'anyone', fence: 'token',
    reason: 'A visitor deletes their own conversation with the token minted when it was created.' },
  { bundle: 'kybernos-mobile', paths: ['/kybernos-mobile/pwa/apple-touch-icon.png', '/kybernos-mobile/pwa/icon-192.png', '/kybernos-mobile/pwa/icon-512.png', '/kybernos-mobile/pwa/icon-maskable-512.png', '/kybernos-mobile/pwa/manifest.webmanifest'], who: 'anyone', fence: 'host',
    reason: 'The web app manifest and its icons: public files, and a browser reads a manifest without cookies.' },
  { bundle: 'kybernos-door', path: '/kybernos-door/mcp', who: 'anyone', fence: 'token',
    reason: 'Kaby MCP: an assistant on this computer, with the door\'s bearer token; the handler also refuses any Host but the loopback and any Origin (door-http.mjs).' },
  // ── programs of this computer ─────────────────────────────────────────────────────────────────────────────────
  { bundle: 'kybernos-plugin', path: '/kybernos/workspace-event', who: 'local', methods: ['POST'], fence: 'secret',
    reason: 'A loopback sender has no browser session. Its per-connection bearer only supplies the latest event to enabled workspace sources; cookies and browser origins are refused.' },
  { bundle: 'kybernos-hub', path: '/kybernos-hub/state', who: 'local', fence: 'host',
    reason: 'The start and « open » scripts (kybernos-open, dsh-lifecycle, the desktop launcher) ask it to know DSH and its plugins are up.' },
  { bundle: 'kybernos-plugin', paths: ['/kybernos/voice/transcribe', '/kybernos/models/audio/listen', '/kybernos/tts/speak'], who: 'local', fence: 'token',
    reason: 'The call worker (kybernos-call, agent/*.py): its one-run secret, else the session (the handler checks).' },
  { bundle: 'kybernos-call', paths: ['/kybernos-call/utterance', '/kybernos-call/speech'], who: 'local', fence: 'token',
    reason: 'The call worker: its one-run secret, else the session (the handler checks).' },
  { bundle: 'kybernos-plugin', path: '/kybernos/tasks/apply', who: 'local', fence: 'token',
    reason: 'The cloud computer\'s reporter (services/computer-image/reporter.mjs): the token file it made, 0600.' },
  { bundle: 'kybernos-plugin', path: '/kybernos/tasks/fire', who: 'local', fence: 'token',
    reason: 'The cloud computer\'s runner (services/computer-image/runner.mjs) fires a run the platform asked for (automation_run, webhook_run): the same token file.' },
  { bundle: 'kybernos-plugin', path: '/kybernos/automation-load', who: 'local', fence: 'origin',
    reason: 'The same reporter reads the load before it takes a run. Read-only: a level and counts.' },
  { bundle: 'kybernos-cloud', paths: ['/kybernos-cloud/turn', '/kybernos-cloud/turn/answer', '/kybernos-cloud/turn/continue', '/kybernos-cloud/turn/journal', '/kybernos-cloud/turn/stop', '/kybernos-cloud/setup/job'], who: 'local', fence: 'token',
    reason: 'The cloud computer\'s runner (services/computer-image/runner.mjs): the computer\'s own token (turnAuthorized).' },
  { bundle: 'kybernos-cloud', paths: ['/kybernos-cloud/computer/claimed', '/kybernos-cloud/computer/route'], who: 'local', fence: 'origin',
    reason: 'The cloud computer\'s claim step (services/computer-image/claimer.mjs). One asks DSH to read the identity on the volume, the other says whether the model route is live.' },
  { bundle: 'kybernos-cloud', paths: ['/kybernos-cloud/gpu/v1/chat/completions', '/kybernos-cloud/gpu/v1/models'], who: 'local', fence: 'token',
    reason: '« Mon GPU »: the engine\'s own model call to this DSH (no session); the handler checks this computer\'s GPU key in constant time (gpu-route.mjs).' },
  { bundle: 'kybernos-cloud', path: '/kybernos-cloud/models', who: 'local', fence: 'host',
    reason: 'The video skills (photo-alive, video-creator, tiktok-studio) read the models and prices with curl.' },
  { bundle: 'kybernos-auto', paths: ['/kybernos-auto/router', '/kybernos-auto/report'], who: 'local', fence: 'origin',
    reason: 'cli/auto-router.mjs, which the agent runs.' },
  { bundle: 'kybernos-pulse', paths: ['/kybernos-pulse/panel', '/kybernos-pulse/state'], who: 'local', fence: 'host',
    reason: 'The Mac menu-bar app (helper/) loads the panel and reads the state.' },
  { bundle: 'kybernos-pulse', paths: ['/kybernos-pulse/settings', '/kybernos-pulse/inbox'], who: 'local', fence: 'token',
    reason: 'The Mac menu-bar app\'s two writes: its own token file, else the session (the handler checks).' },
  { bundle: 'kybernos-pulse', path: '/kybernos-pulse/widgets', who: 'local', fence: 'token',
    reason: 'The Mac menu-bar app reads the figures of the kept widgets: its own token file, else the session (the handler checks).' },
]
