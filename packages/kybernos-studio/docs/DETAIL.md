# Studio

Studio is the local project library for Kaby Studio on Kybernos. It adds a Studio row to the left sidebar and opens the My projects page.

## What this version does

- Lists local video projects.
- Creates a project with a name and a frame rate.
- Renames an existing project.
- Opens a project's details, including its frame rate.
- Keeps project history in a local SQLite store on this computer.

## Limits

This first version does not import media, play video, or edit a timeline. The non-destructive timeline core and persistent revision store ship with it for the next stages, but the user interface currently stops at the project library.

Studio does not call network services. Projects stay in the local workspace; nothing is uploaded or shared.

## Display metadata

The Studio plugin exposes English and French titles and descriptions. Its original clapperboard icon is exported to DSH as `./icon`.
