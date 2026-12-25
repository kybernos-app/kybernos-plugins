# The composer's one panel: who does what

One window sets what used to live in three places: the model that answers, the computer that works, and the models that create. Built 2026-12-24.

## What the person sees

- **Without « Advanced mode »**: « Which model? », picked by Auto or by me. Nothing else. The rest is on its basic setup (subtasks like Kaby, everything on this computer, creations ask first).
  When something else is set, one line says it (« Set in Advanced: … ») with « Back to basic ».
- **With it**: three cards, *Kaby* (the main chat), *Subtasks* and *Creations*. The first two have « Model picked by » and « Works on ».
  Creations has three kinds side by side (image, video, audio), each on *Ask me*, *Auto* or *Always one*. The « A » in front of a model means Auto may use it.
- Everything is a draft until **Confirm**, except the favorites. Leaving with changes asks first.

## Where it lives

| Part | File |
|---|---|
| The window (pure rules at the top, `KB_SEL_KINDS` to `kbSelPlaceWrite`) | `sources/kybernos-plugin-client/33-replay-welcome-tail.js`, `packages/kybernos-plugin/model-seat.css` |
| The Auto settings on the right, the « leans to » line | `packages/kybernos-auto/client.js` (`KbAutoPane`, `view`: `simple`, `bar`, or the full pane) |
| The rule of each kind, kept with the Auto settings (`routingCreations`) | `packages/kybernos-auto/chat.mjs`, `/kybernos-auto/seat`, `/kybernos-auto/routing/settings` |
| The models that create, cloud and GPU, and what a rule picks | `packages/kybernos-cloud/creations.mjs`, `GET /kybernos-cloud/creations` |
| One creation on a GPU; the sound tool | `packages/kybernos-cloud/gpu-media.mjs`, `kyby-audio.mjs` |
| The computers | `RunOn` in `packages/kybernos-cloud/client.js`, lent through `window.__KB_RUN_ON__` (event `kybernos-run-on`) |

The panel raises `window.__KB_SEAT_PLACE__`: the button of `RunOn` is then hidden, and a click on it (the phone's « + » sheet) opens « Works on » (`kbmsl:open-place`).
While the company's own servers hold the menu (`__KB_ENV_SELECTOR__`), nothing is lent and the panel has no « Works on ».

## What to know before changing it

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
