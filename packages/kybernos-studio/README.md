# Studio

Studio is an opt-in DSH plugin. **Studio → My projects** opens a workspace's local video projects. Choose **New project**, type a name, choose a fixed frame rate and create. Open a card for project details and **Rename**. The most recently modified projects come first. Use the search button to filter the list. Theme → Menu can show or reposition the row when a custom menu hides it.

## Media import

Choose **Start from files** to pick media before naming a new project. In any new or existing project, choose **Import media** or drop several video, audio and image files into the media area. Studio copies each accepted file (up to 512 MiB) into that project's storage on the computer running Studio, scoped by workspace. Moving the original will not break the project. Select a file to preview it and see its size and, when supported by the browser, dimensions or duration. Import does not transcode, and there is no timeline editing UI or export yet.

## Integration boundary

The client registers the `studio` row and the keyed `main.kybernos-business` page, and removes both on unload. It needs the Kybernos core menu. The host accepts project list, create and rename routes and media routes under `/kybernos-studio`, checks the signed session and restricts writes to the same origin. The browser never chooses a storage path. Each workspace has its own local database and its own project media copies, not a shared cloud drive. A changed workspace or project revision requires a refresh. Retrying an identical submission with its original request ID does not duplicate a project.

There is no timeline editing UI, export, encoder, publication, agent write tool or external media request. The editing library takes immutable asset descriptors; `media.mjs` owns the imported bytes and their metadata and maps each asset version to a distinct ID. Input is plain JSON data, not executable configuration.

## Timeline

`core/timeline.mjs` exports `createProject({id, title, fps, assets})`, `applyEdits(project, commands)` and `previewEdits(project, commands)`. A project has one picture track (`v1`) and initially one audio track (`a1`), with at most 64 audio tracks. Each asset has `{id, kind, duration}`; `kind` is `audio`, `video` or `image`. An image's duration is its available hold. Imported video sound must have its own audio descriptor. IDs are 1–96 ASCII letters, digits, underscores or hyphens; the caller must allocate fresh occurrence IDs, not file paths.

All times are integer ticks at 240,000 per second, at most 24 hours. Rates use `{num, den}` and must give an integer frame length, including 30000/1001. Video positions, durations and source offsets lie on the project frame grid. Audio can follow a fractional frame cut. `core/plan.mjs` produces the same event list for a future player and renderer. Audio sample positions are rounded from **absolute** boundaries at 48 kHz. Uncovered intervals remain gaps; muted tracks still affect duration. No media is decoded here.

Every command has `type` and `id` (the target or new ID). One to 20 ordered commands produce a new project or throw with an error `code`; each intermediate state must be valid. A failed operation never changes the input. Preview is pure and restricted to the first eleven operations below; it is not an approval.

| Type | Additional fields | Effect |
| --- | --- | --- |
| `clip.place` | `assetId, trackId, start, offset, duration` | Insert without overlap. |
| `clip.move` | `start` | Translate the clip and its linked peer. |
| `clip.trim` | `start, duration` | Set absolute bounds; adjust source offset by the start delta. |
| `clip.split` | `at, rightId` and `peerRightId` only for pairs | Cut at absolute time, preserving outer fades. Refuse a cut inside a fade. |
| `clip.lift` | — | Remove the occurrence and linked peer, never the source. |
| `clip.link` / `clip.unlink` | `otherId` for link only | Pair one picture and audio occurrence with matching bounds, or separate them. |
| `track.gain` / `clip.gain` | `gain` | Linear audio amplitude multiplier, 0–4. |
| `track.mute` | `muted` | Persist audio track mute, independent of temporary monitoring. |
| `clip.fade` | `fadeIn, fadeOut` | Fade lengths in ticks, without overlap. |
| `track.addAudio` / `track.removeEmpty` | — | Manual audio track management. |
| `track.lock` | `locked` | Manual edit protection. A linked operation checks both tracks. |
| `project.rename` | `title` | Manual rename; `id` must match the project. |

## Local history

`openStudio(file)` in `store.mjs` lazily loads `node:sqlite` (target Node 22.19+). Use a dedicated database in a trusted, isolated workspace, off the UI thread. `create(options)` makes revision zero. `read(projectId, rev?)` returns `{rev, project}`. `preview(projectId, base, commands)` cannot write. Only a trusted host may call `commit(projectId, {requestId, base, action, commands})` with `action: 'edit'` or `action: 'undo' | 'redo'` without commands. No approval or authentication service is exposed by this library.

Validation runs outside the SQLite write lock. An immediate transaction rechecks the head, records one snapshot per accepted edit batch and advances a monotone revision for every undo and redo. An identical request (same ID and serialized payload) returns its original revision, not necessarily today's head. A different payload under that ID is refused. Re-read the head after a stale revision. A new edit after undo clears forward navigation but keeps old revisions readable. History is unpruned in this first cut; storage quotas, long-term retention and media garbage collection belong to later integration. Close each connection with `close()`.

From the repository root, run `node scripts/run-all-tests.mjs --only kybernos-studio`. The tests cover deterministic random edits, transactional rollback, two connections, process restart, history branches and frame/sample boundaries. No checkout configuration is required.
