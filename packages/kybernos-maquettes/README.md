# kybernos-maquettes

The « Maquettes » page: open the HTML screens Kaby drew for you (or you drew) and change them by clicking on the page. Text, colours, sizes, spacing, blocks,
pictures. **The file is patched in place and only what you touch changes**: every other byte of the page stays as it was, so a maquette Kaby wrote can be edited by
hand and by Kaby in turn without either undoing the other.

Optional (a satellite, off by default). Design decision and the other editors it sits beside: `docs/dev/office-editors-open-save-contract-2026-11-03.md`; what it
may hold in the catalogue: `docs/dev/skills-vs-plugins.md` (an executable test, a use counter).

## Using it

1. **Creations › Mockups** (or the « Mockups » row of the menu while Creations is not there). Type the full path of the folder of a maquette (`~/Documents/my-mockup`)
   and click **Add**. The folder must hold at least one `.html` page at its top level; it cannot be your home folder or the whole disk.
2. **Open**. The page appears in a frame; click **Edit** on the page (top right). Click a text to write over it, a block to move, copy, restyle or delete it;
   **Insert** adds one of 15 blocks (headings, cards, buttons, forms, a gallery…) or a picture from your computer. A change waits in the list until **Save**.
3. **Save** writes the file. **Undo** puts the page back as it was before the last save; **Reset** puts the original back (the first state the editor saw).
   Text a script of the page builds itself cannot be changed by hand: the editor offers to write the request for Kaby (it opens a chat with the message written;
   it is never sent for you).

Several pages in the folder show as tabs; links between the pages keep the editor.

## How it holds together

| File | Role |
|---|---|
| `maquette-lib.mjs` | The patch rules, pure (no disk, no clock). The page is parsed with parse5 keeping every node's position in the source, the stylesheet with postcss; a change is a splice at those positions. Text, style, rule, attribute, structure (move, copy, delete, insert), script-literal text. Anything it cannot place exactly is **refused**, never approximated. |
| `maquette-host.mjs` | The disk: the registry of folders, the tokens, numbering a served copy, applying a patch (hash check, snapshot, temp file + rename, rollback), undo, reset, pictures. |
| `routes.mjs` | The routes under `/kybernos-maquettes`; `session-guard.mjs` is the terminal's guard, copied (`test-session-guard.mjs` keeps the copies identical). |
| `editor/ky-edit.js` | The editor, injected by the host into each served page. |
| `client.js` | The DSH page: the folders, the frame, the bridge, the list of comments; in the chat, the card of the comments sent. |
| `comments-lib.mjs` | Comments, pure: the message to Kaby, the reply line, the selector grammar, the element diff and re-anchoring, the brief. |
| `comments-host.mjs` | Comments on disk, the link folder → chat, sending, Kaby's tool, the session events. |
| `versions-host.mjs` | Versions: the copies, a version per pass, comments moved after each, the changes, « go back », read-only tokens. |
| `vendor/` | parse5 and postcss as single ES modules, with licences and the rebuild recipe (`NOTICES.md`). |

### Safety

- The page of a maquette is untrusted code. It runs in an `<iframe sandbox>` **without `allow-same-origin`** and the host adds `Content-Security-Policy: sandbox`:
  it has no cookie, no storage, no way into DSH. The address of a page holds an unguessable token (128 random bits, kept in memory, minted by `POST /open`).
- The editor reaches the host only by `postMessage` to the DSH page, which forwards a short allowlist of calls (`hash`, `find`, `apply`, `undo`, `reset`,
  `unupload`, `blocks`, plus `upload`, the pending-changes store and the four comment calls) with the session cookie and **its own token**. Only the iframe it opened is answered.
- DSH before 0.2.3 serves plugin routes before its own login, so every route that writes takes a strict same-origin request **and** the signed session cookie
  (`docs/dev/route-origin-rule.md`); the reads and the file view keep the Host fence.
- Nothing is written outside the folder you registered: the host resolves every name, refuses `..`, absolute paths and links that leave the folder, and refuses a
  file that changed since the editor opened it (`409 stale`) instead of overwriting it.

### What it stores, and where

- The folders you registered: `<DSH home>/kybernos/kybernos-maquettes/folders.json`.
- Snapshots for Undo/Reset: `<DSH home>/kybernos/kybernos-maquettes/snapshots/<id>/` (not in your folder). Undo and Reset refuse if the files changed since the last save
  of the editor (you or Kaby edited them meanwhile), unless Reset is confirmed.
- Pictures you add: `<your folder>/img/` (or next to the page, see `maquette-host.mjs`), named by the hash of their bytes; a picture a saved page no longer uses is removed.
- A use counter (folders added, saves, undos…) next to the registry, for the catalogue rule.

### Limits

- The scripts of a maquette get an in-memory `localStorage`/`sessionStorage` (the sandbox has none): they work, nothing is kept after a reload.
- `fetch()` of a local file from a maquette works (the view answers with `Access-Control-Allow-Origin: *`, behind the token); the network is the page's own business.
- Only the top-level `.html` pages of a folder are edited; deeper pages are served as they are.
- There is no folder picker: the full path is typed.
- A few messages from the host (a refusal's reason) are English in every language.

## Comments for Kaby

A mockup Kaby drew in a chat can be commented on, element by element, and the comments go back to that chat.

1. In the chat, the page Kaby wrote opens in DSH's preview on the right (its file card, « Preview in sidebar »). **Comment** there registers the folder
   (if it is not yet) and links it to that chat: that click is the person's consent, nothing is registered by itself. A page Kaby writes into a folder
   already registered and linked to no chat links it to that chat. (Until 2026-12-14 a card under Kaby's answer listed the pages with Open and
   Comment; it duplicated DSH's own file cards and was removed.)
2. **Comment** (on the page, or in the list beside it): hovering outlines an element, a click opens a small bubble « Ta remarque pour Kaby ». The comment
   becomes a numbered pin on the page and a draft in the list.
3. **Send N comments to Kaby** sends ONE message to the chat (queue mode, exactly as kybernos-session-msg does): a machine line
   `[[kb-maq-comments folder=… version=vN ids=…]]`, a framing line (information from the person about this mockup), then each comment with its number,
   element, selector, text excerpt and words. In the chat it shows as one card, not as raw text.
4. Kaby edits the files with her usual tools and answers each comment with the tool `maquette_comment_reply` (`applied`, `question` or `declined`); the
   answers appear in each thread beside the page. Answering in a thread sends that one comment again, with what was said before. **Resolved** closes a thread.

The tool writes only threads of a folder linked to the chat that calls it. While comments wait for Kaby in a chat, and only then, a short brief
(`systemPrompt.context`) tells her what to do; every other chat gets nothing.

Store: `<DSH home>/kybernos/kybernos-maquettes/comments/<folderId>.json` (threads), `links.json` (folder → chat). Every write is a temp file then a rename. Every comment route, the reads included (they hand out the person's own
words), takes a strict same-origin request and the signed session cookie.

### Versions

Once a folder has comments (or is linked to a chat), each state worth keeping is copied under
`<DSH home>/kybernos/kybernos-maquettes/versions/<folderId>/v<n>/` (top-level text files: pages, styles, scripts, data; pictures stay in the folder) with
`versions.json`: the first state, the end of each of Kaby's turns that changed a file, each save of the editor, and the page changed by hand before a
send (that in-between state is the version Kaby is told about). The comments Kaby marked `applied` in a turn get `appliedIn` = the version that turn made.

After every new version each open comment is moved to its element on the new page: the same element (elements matched by tag, attributes and own text, in
order), else its selector or its text excerpt; else it is **lost** (an element Kaby removed while answering « applied » stays applied, with no place).
Beside the page: a version picker (an older one opens read-only: no Edit, every write refuses its token), **See the changes** (the elements that version
changed, outlined in green on the page) and **Go back to this version**, which copies it over the folder and records it as a NEW version: nothing is deleted.
At most 60 copies are kept (the first always): an older copy is removed and its line marked pruned.

### Three questions settled before building (DSH 0.3.0-rc.1, 2026-12-14)

- **A panel beside the chat?** The engine has a session side panel (`conversation.session.panel.section`, used by the core for the chat's metrics and
  sub-agents), but it is a narrow column of labelled sections, made for a list, not for a page in a frame with its comments. The review view stays the
  Maquettes page (the frame and, beside it, the list of comments); (2026-12-14: superseded, the comments now happen in DSH's own file preview, see above).
- **Is the tool seen by every model?** `tools.register` adds to the engine's one tool list, offered to every model the DSH agent loop drives (Kybernos Cloud,
  a local Ollama model through dsh-llm). It is NOT seen by a model that cannot call tools (some small local models), nor by a worker CLI (Claude Code,
  Codex through `dsh-subagent-*`), which brings its own tools. Hence the fallback: Kaby writes `[[kb-maq-reply folder="…" id="…" status="…"]] answer` in her
  message, and the host reads it from the session's events (an answer read twice is kept once). The comments message and the brief both say so.
  Known limit: that line stays visible in her answer as written. DSH has a seam to redraw a user message (`uiConversation.userText`, used for
  the comments card), none for an answer's text, and rule 1 forbids an engine patch. With the tool (the normal way) nothing shows in the chat.
- **Can the host see what Kaby's tools wrote?** Yes: `ctx.on('session/event')` carries `tool/call` (the tool's name and its JSON arguments, so the
  `file_path` of `write` and `edit`) and `turn/end` (its sequence number). A file written by `bash` is not named, which is why the versions compare the files'
  hashes at the end of every turn instead of trusting the list. A folder is never registered without the person's click on « Comment » in the preview.

## Tests

```bash
cd packages/kybernos-maquettes && npm test
```

`test-lib.mjs` (114 checks of the patch rules), `test-disk.mjs` (the disk: tokens, apply, rollback, undo, pictures), `test-host.mjs` (the routes over a real HTTP
listener), `test-write-guard.mjs` (every write refused without the signed session), `test-editor.mjs` (the editor script: no way out but the bridge, the French of every
sentence), `test-client.mjs` (the DSH page, the bridge, the sandbox), `test-comments.mjs` (the comments: the message and its card, the reply line, the threads, the send, the tool's scope, the brief, the routes' guard), `test-versions.mjs` (versions per pass, appliedIn, comments that follow or are lost, the changes, « go back », read-only tokens). The page in a real browser: `node scripts/check-kybernos-maquettes-live.mjs` against the sandbox
(`docs/dev/live-testing.md`). The comments end to end (a stub model draws a page, two comments, the tool's answers, v2 and its highlights, a
reply in a thread answered by the fallback line, the cards in the chat): `node scripts/check-maquette-comments-live.mjs --out <dir>` against the
sandbox (it adds a stub model and puts the profile back).
