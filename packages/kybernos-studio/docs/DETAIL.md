# Studio

Studio is the local video library and editor for Kaby Studio on Kybernos. It adds a Studio row to the left sidebar and opens the My projects page.

## What this version does

- Lists the projects of the active workspace, most recently modified first, with search.
- Creates a project with a name and a fixed frame rate, starts from files (pick videos, images and audio before naming the project), or imports a portable Studio 0.3 project. A project can be renamed.
- Opens a project on the **Montage** editor or on **Assets**, the media library, and switches between them.
- In **Assets**, imports or drops videos, images and audio, previews them with their size and, when the browser knows them, dimensions or duration, browses categories (All, Video, Images, Audio, Favorites), searches and sorts. Select an item and add it to the timeline: video and images go to the video track, audio goes to the Voice, Music or SFX track chosen for it. Favorites stay saved with the project.
- In **Montage**, edits one video track plus Voice, Music and SFX audio tracks. The original sound of a video stays on its own linked audio track: moving, trimming or splitting the picture carries the linked sound along; it can be unlinked and linked again.
- Drags clips on the timeline, trims their ends and splits them. Undo and redo are saved with the project and survive reloads and restarts.
- Mixes audio with track and clip gain, fades and mute.
- Adds timed notes to a moment or range of the edit. They are annotations, not subtitles.
- Grades the project: brightness, contrast and saturation.
- Previews local edit proposals without calling a model. Nothing changes until you apply them yourself.
- In chat, Kaby can turn a sentence into a script and a new editable project. Existing media, locally composed music and supplied sound files need no video generation. New video shots use the account’s native video tool after approval of a priced plan. The provider receives the shot descriptions. Corrections to the project require a separate confirmation.
- Exports the **whole timeline** or a **selection** to an MP4 file with FFmpeg on the computer running Studio. The finished file downloads locally; nothing is sent to an external conversion service.
- Exports and imports a **portable Studio 0.3 JSON project** up to 40 MiB. Private notes are left out of the portable file.
- Keeps each workspace isolated: its own projects, media copies and history on this computer, separate from other workspaces. Originals are never modified.
- Keeps project history in a local SQLite store on this computer.

## Limits

- Each imported file is at most 512 MiB; a workspace holds at most 2 GiB of media.
- Accepted media: MP4, WebM, MOV, MP3, WAV, M4A, Ogg, JPEG, PNG, WebP and GIF. Import copies files without transcoding; playback depends on the browser.
- A portable Studio 0.3 JSON project is at most 40 MiB and leaves out private notes.
- Export and media probing need FFmpeg installed and available on the computer running Studio.
- Timed notes are not subtitles: subtitle burn-in or subtitle export is not promised.
- Chat productions are limited to 24 shots and 120 seconds. Voice files are supplied, not synthesized. On a selected Cloud Computer only files up to 25 MiB each return through the mission. No automatic publishing.

## Display metadata

The Studio plugin exposes English and French titles and descriptions. Its original clapperboard icon is exported to DSH as `./icon`.
