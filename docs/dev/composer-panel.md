# The composer's one panel: who does what

One window sets what used to live in three places: the model that answers, the computer that works, and the models that create. Built 2026-12-24, made simpler 2026-12-28.

## What the person sees

The rule of the window: a question shows only when its answer matters. No list of models on Auto, no « Confirm » before something changed.

- **Simple**: « Which model? », *Auto* or *I choose*.
  - *Auto*: its priority only (the triangle: better, cheaper, faster).
  - *I choose*: the search, one quiet line of filters (favorites, free, my machines, ZDR, EU, provider), then every model, favorites first. Picking one folds the list; its thinking level, its way
    (API or subscription) and, on a private GPU, where the message goes take its place. « Change » opens the list again.
  - A favorite keeps a thinking level: its star opens it under the row, and picking the favorite applies it. A row never moves while the list is open.
  - What is set in Advanced is said in one line (« Set in Advanced: … ») with « Back to basic ».
- **Advanced** (the switch at the bottom left): « Who does what? », three lines, one open. *Kaby* adds which models Auto can use, its rules, the rest of its settings, what the model can do, and « Works on ».
  *Subtasks* follows Kaby or takes Auto. *Creations* has three kinds (image, video, audio), each on *Ask me*, *Auto* or *Always one*.
- The models Auto can use, and the ones of a creation, open on a page of their own: the « A » in front of a model means Auto may use it, and the whole row gives or takes it.
- « ? » plays a short help in the window (45 seconds, eight parts). It is no video: the window's own parts, drawn on example models, moved by a cursor; it touches no setting.
- Everything is a draft until **Confirm**, except the favorites. Leaving with changes asks first.

## Where it lives

| Part | File |
|---|---|
| The window (pure rules at the top, `KB_SEL_KINDS` to `kbSelPlaceWrite`) | `sources/kybernos-plugin-client/33-replay-welcome-tail.js`, `packages/kybernos-plugin/model-seat.css` |
| Its parts: the « i », the thinking slider, the short help (`KB_SEAT_HELP`) | `sources/kybernos-plugin-client/32a-model-seat-parts.js` |
| The Auto settings: priority, rules, « More about Auto » | `packages/kybernos-auto/client.js` (`KbAutoPane`; `view: 'simple'` draws the priority only). It draws with the pieces the window lends (`kit`: `line`, `tip`, `sign`, `icon`) |
| The rule of each kind, kept with the Auto settings (`routingCreations`) | `packages/kybernos-auto/chat.mjs`, `/kybernos-auto/seat`, `/kybernos-auto/routing/settings` |
| The models that create, cloud and GPU, and what a rule picks | `packages/kybernos-cloud/creations.mjs`, `GET /kybernos-cloud/creations` |
| One creation on a GPU; the sound tool | `packages/kybernos-cloud/gpu-media.mjs`, `kyby-audio.mjs` |
| The computers | `RunOn` in `packages/kybernos-cloud/client.js`, lent through `window.__KB_RUN_ON__` (event `kybernos-run-on`) |

The panel raises `window.__KB_SEAT_PLACE__`: the button of `RunOn` is then hidden, and a click on it (the phone's « + » sheet) opens « Works on » (`kbmsl:open-place`).
While the company's own servers hold the menu (`__KB_ENV_SELECTOR__`), nothing is lent and the panel has no « Works on ».

## What to know before changing it

- The window grows from its bottom edge when it opens above the composer, so what is under the pointer stays there. A list has a fixed height; the other states take what they need (`layout`, `tall`).
- The priority shows from `reglages` in `/kybernos-auto/seat`. `/kybernos-auto/routing` asks Ollama and the decision models and can take seconds: only Advanced reads it.
- A chat always runs on this computer. « Kaby works on Studio » means that it hands its work to Studio (the mode `cloud`); subtasks alone there is `hybrid`. A computer reaches the Kybernos Cloud models only.
- A model named in the message wins over any rule. A rule that cannot be met is said, never replaced in silence. The question before spending is separate and stays.
- A GPU has no price per picture, only per hour. Studio pages and pictures made from a reference do not use a GPU.
- The cloud voices that are paid for are listed and greyed: the server has no route for them yet.
- Confirm writes the computer first. If it is refused, nothing else is written.
- In the chat of a subtask, the engine takes a model only while the main chat above it is loaded, and nothing is loaded after a restart: it refuses with
  `subagent/model-selection-unavailable`. The panel then loads the main chat (`POST /kybernos/chat-wake`, `chat-wake.mjs`: no turn, no message) and sends the choice once more.

## Checks

`node packages/kybernos-plugin/test-model-seat.mjs`, `node packages/kybernos-cloud/test-creations.mjs`, `test-cloud-runon.mjs`. Real page: `scripts/check-model-seat-panel-live.mjs` (sandbox; the account side is a stand-in).
`check-model-seat-auto-live.mjs`, `check-model-seat-auto-pane-live.mjs` and `check-model-seat-tasks-live.mjs` describe the panel before 2026-12-24 and are to be rewritten on this one.
So are the steps of `check-auto-mode-usability-live.mjs`, `check-model-seat-levels-live.mjs`, `check-memory-routing-live.mjs`, `check-privacy-everywhere-live.mjs`, `check-simple-settings-live.mjs` and `check-why-demo-live.mjs`
that go through this window: they expect the list, or the Auto settings, as soon as it opens.
