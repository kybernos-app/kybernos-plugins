# Studio

Studio is the local video project library for Kaby Studio on Kybernos. It adds a Studio row to the left sidebar and opens the My projects page.

## What this version does

- Lists local video projects.
- Creates a project with a name and a frame rate.
- Renames an existing project.
- Opens a project's details, including its frame rate.
- Offers **Start from files** on the home page and **Import media** inside every project.
- Imports several video, audio and image files at once, chosen from disk or dropped onto the project, up to 512 MiB each.
- Copies every accepted file durably into local storage under the project, scoped by workspace, so the original can move or disappear.
- Shows each imported file's size and, when the browser supports reading them, image or video dimensions or audio or video duration.
- Plays or previews the local original in the browser.
- Keeps project history in a local SQLite store on this computer.

## Limits

This version does not include timeline editing UI, export or transcoding. The non-destructive timeline core and persistent revision store ship with it for the next stages. Files larger than 512 MiB are refused.

Studio copies files to the computer hosting the workspace. It does not publish them or send them to a conversion service.

## Display metadata

The Studio plugin exposes English and French titles and descriptions. Its original clapperboard icon is exported to DSH as `./icon`.
