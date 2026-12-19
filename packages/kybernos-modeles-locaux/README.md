# `@local/kybernos-modeles-locaux` — local models

Settings › AI Providers and Models › Providers › **Local**: the AI models that run on this computer, installed in one click.
Nothing is downloaded without a click, and nothing the models read leaves the computer.

## The page

One line (the computer, its memory, what is left for models), one filter by **use** (chat, read pictures, protect my data, sort,
voice, documents), one card per model: its role, « Recommended » on one first choice per use (the largest that fits when the
marked one is too heavy), what runs it as a plain tag, its size, Install. « More models » holds the rest of the catalogue, the
search, a Hugging Face link and the context of the wired models. Mock-up « IA locales », validated 2026-12-19.

## Three engines

| Engine | What for | Installed by |
| --- | --- | --- |
| Ollama | chat, pictures, PII-Tracer | `brew` (Mac) or `winget` (Windows) when absent, then `ollama pull`; its server is started if it is stopped |
| ONNX | small specialised models (`onnx-models.mjs`) | this plugin downloads the files itself: no terminal, no program, same files on Mac, Windows and Linux |
| LM Studio | what the person already has there | never installed nor started: seen in its usual folders, usable once its own server is on |

**ONNX** (`onnx-engine.mjs`): ONNX Runtime Web (WebAssembly, one core) and the Hugging Face tokenizers. Every file is pinned in
the code (address with its revision, size, sha256); one that differs is erased and never runs, and the engine's own files are
read again against their pins before each start. Kept in `<DSH home>/kybernos/onnx/`. Each model runs in its own thread, stopped
after five idle minutes. Memory while loaded is far more than the file: 1.5 GB measured for pii-redactor-small (0.3 GB). A cut download goes on where it stopped.

**Not tested:** Windows. The winget line, the two PowerShell picture scripts (`picture.mjs`, `read-text.mjs`) and LM Studio's Windows folders are written from their
documentation.

## What this computer can do, for the other plugins

```js
const { capabilities } = globalThis[Symbol.for('kybernos.localModels')]
await capabilities.best('classify.language')             // { id, engine } or null
await capabilities.run('classify.language', 'Bonjour')   // { ok: true, by, result: { label: 'fr', score, scores } } or { ok: false, error }
const off = capabilities.provide({ capability: 'ocr', id: 'mine', rank: 10, ready: () => true, run: async (input, { signal }) => … })
```

A plugin asks for a capability, never for a model: the best provider that is ready answers, and `error: 'none'` means nothing
installed can do it.

| Capability | Input | Result |
| --- | --- | --- |
| `pii.detect` | text | `[{ kind, start, end }]`, kinds person, email, phone, address, account, secret, other |
| `classify.phishing` `.language` `.mood` | text | `{ label, score, scores }` |
| `classify.document` | `{ file }` or `{ bytes }` | `{ label, score, scores }` (16 kinds of page: invoice, form, letter, resume…) |

Measured on an M4 (2026-12-19): 25 to 110 ms a text, 0.2 to 1.1 s the first time. `classify.phishing` is trained on English and
flags ordinary mail too often (2 of 8 in English, 5 of 8 in French): a hint, not a filter.

## The path, wired for real

1. **Detect** — `GET /modeles-locaux/machine`: chip and memory, Ollama and its models, the ONNX models on the disk, LM Studio.
   Cached 30 s, `?force=1` to force it. If the memory cannot be read the page says so with a Retry and gives no verdict.
2. **Install** — `POST /modeles-locaux/installer`: one job at a time whatever the engine; `POST /modeles-locaux/annuler`. A failed
   install is told on the card that was pressed, in plain words. `POST /modeles-locaux/supprimer` takes an ONNX model away.
3. **Wire** — a chat model goes into the picker by itself when its download ends: `remote.settings.mutate('llm-pi-ai', …)`
   declares `providers['ollama-local']` (or `lmstudio-local`, `http://127.0.0.1:1234/v1`) and its models (context window 32768,
   editable). Removed per model; the route goes when the list is empty.

## The catalogue, and what « Search for new models » does

The button runs three real calls, in this order, and the page names the one that is running:

1. `POST /modeles-locaux/decouvrir` — asks the Ollama server (`/api/tags`) what it holds and diffs it against the last look.
2. `GET /modeles-locaux/machine?force=1` — measures the machine again.
3. `POST /modeles-locaux/catalogue { op: 'refresh' }` — asks the online catalogue of recommended models.

The list the page shows comes from one of three places, and says which, always (« List: … · date »):

| Source | When |
| --- | --- |
| signed catalogue | the last refresh verified an online catalogue at least as recent as the shipped one |
| shipped with this version | `catalogue.json`, part of the bundle: works with no network and no key |
| built into the page | last resort when the host does not know the route yet (DSH not restarted) |

The online catalogue is `local-models.catalog.json` + `local-models.catalog.json.sig` on `main` (`modeles-catalogue.mjs`
`DEFAULT_URL`; the setting `modelesCatalogueUrl` of `<DSH home>/kybernos/settings.json` overrides it, `''` turns it off). It is
the same chain of trust as the theme gallery: an Ed25519 signature over the exact bytes, checked against `models-pubkey.json`
before anything is parsed; an unsigned, wrongly signed, malformed or **older** document (a rollback) is refused and the list
stays as it was. What is cached is the verified bytes, verified again on every read. An entry's id ends up in `ollama pull`,
so it must have the library's own shape (`name:tag`: no path, no flag, no namespace). `use`, `role` and `reco` (optional) put an entry among the cards.

`models-pubkey.json` holds no key until the maintainer generates one (`keygen --embed`): until then the online catalogue is
never asked and the page says so (« Online search is not active yet »).

### Publishing a new model (maintainer)

```bash
node scripts/modeles-locaux-catalogue.mjs draft            # what the Ollama library has that the catalogue does not (estimates)
# write catalog/local-models/<name>_<tag>.json for the ones worth recommending (size and RAM floor MEASURED, desc fr + en)
node scripts/modeles-locaux-catalogue.mjs build --bump     # sources -> packages/kybernos-modeles-locaux/catalogue.json
node scripts/modeles-locaux-catalogue.mjs sign --key <private-key-file>   # -> catalog/local-models.catalog.json(.sig)
node scripts/modeles-locaux-catalogue.mjs verify catalog/local-models.catalog.json catalog/local-models.catalog.json.sig
```

Commit the two signed files: installs pick them up from `main` at their next refresh, with no release. `draft` writes
nothing: a person decides what is recommended (a naive « newest first » would recommend niche models).

## What the bundle never writes

No configuration file on the host: `cordis.patch.yml` only inserts the plugin into the stack (without it the bundle is
skipped at boot); settings writes all go through the harness's validated settings channel. It keeps two
folders of its own under `<DSH home>/kybernos/`: the verified catalogue (`modeles-locaux-catalogue/`) and the ONNX files (`onnx/`).

## Checks

```bash
node packages/kybernos-modeles-locaux/test-modeles-catalogue.mjs   # rules of belief, refresh against a local server, the route
node packages/kybernos-modeles-locaux/test-machine.mjs
node packages/kybernos-modeles-locaux/test-seam.mjs
node packages/kybernos-modeles-locaux/test-onnx.mjs                # pins, download, thread
node packages/kybernos-modeles-locaux/test-capabilities.mjs
node packages/kybernos-modeles-locaux/test-fit.mjs                 # no verdict on an unmeasured machine; why a pull failed, in words
source scripts/sandbox/env.sh && node scripts/check-local-models-live.mjs   # the real page: the filter, the cards, an ONNX install, the search
```

## Seam for the first-run wizard

`window.__KB_LOCAL__ = { recommend(ramGo), connect(id) }` (published by `apply`, removed on dispose). `recommend` returns
`{id, tailleGo, ramMin}` (the largest chat model that fits, `kbRecommend`, on the list the page currently holds) or
`null`. `connect(id)` wires an already pulled model with the same profile as the « Use » button (`kbBuildProfile`) and the same
channel (`settings.mutate`); `{ok:true}` or `{ok:false, reason}` (`unknown_model`, `unavailable`, `readonly`,
`write_refused`, `refused`). The install itself stays the host's job (`/modeles-locaux/installer`).
