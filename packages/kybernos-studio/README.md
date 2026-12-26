# Studio

Studio is an opt-in DSH plugin for local video projects and editing. **Studio → My projects** lists the projects of the active workspace, most recently modified first, with search. Choose **New project** (name, frame rate, optional media), **Start from files** (pick media before naming the project) or **Import project** (portable Studio 0.3 JSON project). Open a project card to rename or edit it. Theme → Menu can show or reposition the row when a custom menu hides it.

## Directing a short film in chat

Ask Kaby, for example: “Make a ten-second suspense film about two robots racing to restart a lighthouse.” The chat model writes the story, a shared style and time-coded shots. `studio_film` validates the plan (1–24 shots, 120 s total, 24 fps), keeps it in the current workspace and chat, and tells the model the next step. A standalone raw clip still uses `create_video` directly.

- Named local material is imported without a generation request. If new shots are needed, Kaby quotes the model and seconds in USD. Approval sends shot descriptions to the account’s video provider through `create_video`, not local video files. Chat inference may itself run remotely. The account budget and provider terms still apply.
- In a local chat, HeyGen Video 1 at 768p accepts 5–15 s and up to nine ordered local JPEG/PNG references per shot (204 KiB together). A mixed film sums the selected text and reference rates separately. The production card lists the files. A separate native confirmation applies to reference uploads and clips longer than ten seconds. An invalid or changed shot fails before that confirmation; the one-use claim checks again after it. Cloud missions support ordinary text clips up to ten seconds, not these extensions.
- For connected action, supply `continuity` on every angle. Within a scene the focus and its last known state carry over, even across a cutaway. A change requires a visible cause; reversing camera side requires a neutral bridge. This checks the plan, not the pixels: inspect the real cut, the action and its physical consequence before delivery.
- Before asking for a paid shot, Studio probes supplied media, checks types and verifies the requested ranges against reported durations. Each dispatch rechecks file identity, size and timestamps, including earlier shots. A missing or replaced file stops the next charge. A returned shot that fails validation leaves the claim uncertain: check the provider, never automatically retry it. These checks cannot guarantee a provider result or refund a charge.
- A decision applies only to that plan for one hour. Recheck the catalog price before each shot. An interrupted or uncertain shot is not retried automatically: check what the provider actually charged before starting another production.
- Assembly creates a new, editable project. Each soundtrack can use a locally composed instrumental bed, source audio and supplied voice or effects files. No synthesized narration. Ask for a change such as “halve the music for the last two seconds.” Kaby previews a gain, fade, move or trim, asks on a separate card, then edits the checked revision. Undo in Studio. No new generation for a mix change.
- Exports are decoded with FFmpeg before handoff. A portable project is included when it fits. The MP4 and backup are separate files, not a publication.
- For a selected Cloud Computer the desktop sends a single mission with the authorized sources. The machine needs Studio, FFmpeg and the matching Cloud plugin. Only finalized outputs go to the mission outbox (25 MiB per file); lower the height if the MP4 exceeds the limit. The returned MP4 name contains a reference for a later mission on that computer. Reopening requires consent and grants no right to generate. The cloud workspace and the desktop do not automatically share an edit history.

## Projects and the editor

A project opens on the **Montage** editor or on **Assets**, the media library; switch between them while editing.

**Assets** imports or accepts dropped videos, images and audio (MP4, WebM, MOV, MP3, WAV, M4A, Ogg, JPEG, PNG, WebP, GIF; up to 512 MiB per file). It shows categories (All, Video, Images, Audio, Favorites), search, sorting, a preview with size and, when the browser knows them, dimensions or duration, and favorites saved with the project. Select an item and **Add to timeline**: video and images go to the video track; audio goes to the Voice, Music or SFX track you choose.

**Montage** edits one video track plus Voice, Music and SFX audio tracks (up to 64 audio tracks in the project core):

- A video clip's original sound stays as a linked audio clip on its own track: moving, trimming and splitting the picture moves or cuts the linked sound with it; unlink or link them again to edit them independently.
- Drag clips on the timeline, trim their ends and split them at the playhead. A split preserves outer fades and refuses a cut inside a fade.
- Undo and redo are persisted in the project's local history and survive reloads and restarts; a new edit after undo clears forward history but keeps old revisions readable.
- Mix audio with track and clip gain, fade in/out and mute; the video track has neither gain nor mute.
- Timed notes annotate a moment or range of the edit, optionally tied to a clip. They are annotations, not subtitles.
- Grade adjusts brightness, contrast and saturation for the project.
- **Local Kaby proposals**: the editor previews plain edit commands without a model call. Applying them in Studio and approving a chat correction are separate actions.
- Playback previews the edit in the browser from the workspace media copy.

## Export and portable projects

Export renders the **whole timeline** or a **selection** to an MP4 file with FFmpeg on the computer hosting the workspace. The export job runs locally, reports its status and can be cancelled; the finished file downloads from Studio. Nothing is sent to an external conversion service. Rendering captions requires FFmpeg with drawtext and a supported local font. Timed notes are private, not subtitles.

A portable **Studio 0.3 JSON** project file can be exported and imported, up to **40 MiB**; private notes are left out. Media originals are never modified.

## Limits and non-goals

- One file is at most 512 MiB; a workspace holds at most 2 GiB of media (the workspace media quota).
- A portable Studio 0.3 project file is at most 40 MiB and leaves out private notes.
- Timeline time is at most 24 hours; the project core allows one video track and up to 64 audio tracks, up to 10,000 assets and 10,000 clips, 2000 timed notes and 256 KiB of serialized project metadata (see `core/model.mjs`).
- Export and media probing require FFmpeg installed and available on the computer running Studio.
- Import does not transcode; browser preview depends on codec support. Studio keeps its own copy per project, so moving the original does not break the project.
- The editor has no model or publication endpoint. Only the chat director coordinates generation through the account’s existing native video tool.

## The editor inside another app

`window.__KB_STUDIO__` (version 1) lets a page of the same origin show this editor and use this store: `projects`, `create`, `items`, `state`, `job` (the last render of a project), `send`, `attach` (a media of another project of the workspace, one file on disk for both), `url`, `download`, `message` and `mount(element, { id, scope, embed })`. `ui/embed.js` lists what `embed` answers. Creative Studio in `kybernos-db` uses it; the page keeps its own title, assets, comments and Kaby, so the embedded editor leaves these out, and it follows a render itself: the render goes on when the editor is closed.

## Integration boundary

The client registers the `studio` row and the keyed `main.kybernos-business` page, and removes both on unload. It needs the Kybernos core menu. The host accepts project list, create and rename routes under `/kybernos-studio/projects`, media upload, list and stream routes under `/kybernos-studio/media`, and editor state, edits, preview, undo/redo, media probe and local export job routes under `/kybernos-studio/editor`. The host checks the signed session and restricts writes to the same origin. The browser never chooses a storage path. Each workspace has its own local database and its own project media copies, not a shared cloud drive: projects, media, editor state and export downloads are scoped to the active workspace and refused across workspaces. A changed workspace or project revision requires a refresh. Retrying an identical submission with its original request ID does not duplicate a project or an edit.

## Timeline core

`core/model.mjs` defines project time: 240,000 ticks per second, representing both 48 kHz audio samples and common integer and fractional video frames exactly; any time is at most 24 hours. `core/timeline.mjs` exports `createProject({id, title, fps, assets})`, `applyEdits(project, commands)` and `previewEdits(project, commands)`. A project has one picture track (`v1`) and initially one audio track (`a1`), with at most 65 tracks (64 audio plus the video track). Each asset has `{id, kind, duration}`; `kind` is `audio`, `video` or `image`. Imported video sound has its own audio descriptor. IDs are 1–96 ASCII letters, digits, underscores or hyphens; the caller allocates fresh occurrence IDs, not file paths.

All times are integer ticks at 240,000 per second, at most 24 hours. Rates use `{num, den}` and must give an integer frame length, including 30000/1001. Video positions, durations and source offsets lie on the project frame grid. Audio can follow a fractional frame cut. `core/plan.mjs` produces the same deterministic event list for browser preview and rendering; audio sample positions are rounded from absolute boundaries at 48 kHz, uncovered intervals stay gaps and muted tracks still affect duration. No media is decoded by the core.

Each command has `type` and `id` (the target or new ID). One to 20 ordered commands produce a new project or throw with an error `code`; each intermediate state must stay valid. A failed operation never changes the input. `previewEdits` is pure and restricted to the first eleven edit types: `clip.place`, `clip.move`, `clip.trim`, `clip.split`, `clip.lift`, `clip.link`, `clip.unlink`, `track.gain`, `track.mute`, `clip.gain`, `clip.fade`. Other manual commands are `project.rename`, `project.meta`, `project.restore`, `asset.add`, `clip.swap`, `track.addAudio`, `track.removeEmpty` and `track.lock`. Preview is not an approval.

Project metadata (`meta`, optional, at most 256 KiB serialized) holds timed notes, captions, favorites, grade (`brightness`, `contrast`, `saturation`, each 0–200) and aspect (`16:9`, `9:16`, `1:1`). Notes and captions are capped at 2000 entries each and favorites at 10,000. A manual restore keeps locked tracks and every clip they hold unchanged.

## Local history

`openStudio(file, {now})` in `store.mjs` lazily loads `node:sqlite` (target Node 22.19+). Use a dedicated database in a trusted, isolated workspace. `create(options)` makes revision zero. `read(projectId, rev?)` returns `{rev, project}`. `preview(projectId, base, commands)` cannot write. Only a trusted host may call `commit(projectId, {requestId, base, action, commands})` with `action: 'edit'` or `action: 'undo' | 'redo'` without commands. No approval or authentication service is exposed by this library.

Validation runs outside the SQLite write lock. An immediate transaction rechecks the head, records one snapshot per accepted edit batch and advances a monotone revision for every undo and redo. An identical request (same ID and serialized payload) returns its original revision, not necessarily today's head. A different payload under that ID is refused. Re-read the head after a stale revision. A new edit after undo clears forward navigation but keeps old revisions readable. History is unpruned in this cut; storage quotas, long-term retention and media garbage collection belong to later integration. Close each connection with `close()`.

## Changing the interface

The client interface lives in `ui/*`. Edit those sources and run `node build-client.mjs` in this directory to regenerate `client.js`, the file shipped to DSH; do not edit `client.js` by hand. The interface picks French or English with `kt(fr, en)`; plugin metadata is in `locale/en.json` and `locale/fr.json`.

## Tests

From the repository root, run `npm --prefix packages/kybernos-studio test`. The tests cover deterministic random edits, transactional rollback, connections, process restart, history branches, media import, editor routes and render/export checks. Use a host with FFmpeg installed for the media tests.

For the in-process DSH integration check run `node packages/kybernos-studio/check-runtime.mjs <engine-directory>` with a trusted engine installation containing `node_modules`. This assembles the actual system prompt and dispatches scripted JSON calls through Cordis and the native tool registry. It checks unload, resume, duplicate rejection, corrections and export. The session, approval decisions and video provider are fixtures; no model, profile, web server or remote service is used. This is not a live conversation test. Run `node --test services/computer-image/studio.test.mjs` separately for the two-mission transport fixture.
