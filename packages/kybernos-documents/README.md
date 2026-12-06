# @local/kybernos-documents

The « Documents » page: what Kaby filed for the person in its knowledge folder (`<DSH_HOME>/kybernos/kyby/knowledge`, the folder the `kaby_knowledge` tool reads), as a tree of folders, a grid of previews or a list, a « Favoris » view and a side panel.

- **Kaby files, the page shows.** Kaby files with its tool `kaby_file` (kybernos-cloud, asked each time unless the mandate covers it): a photo or file sent in the chat is copied into the right folder, never over another file, never deleted. The page lists and shows. It writes two things only: the favourites list (`<DSH_HOME>/kybernos/documents/favorites.json`) and « Envoyer à Kaby », which puts a file in the folder `Inbox` of the knowledge folder and opens the chat with a sentence asking Kaby to file it.
- **Contained.** Paths are relative to the folder; `..`, absolute paths, hidden parts and secret-looking names (`.env*`, `*.key`, `*.pem`, `.credentials*`) are refused, a symbolic link is never listed, and a file's real path must be inside the folder. The listing stops at 4 levels of folders (as `kaby_knowledge` reads) and 5,000 entries (`truncated`).
- **Guarded.** Every route, the reads included, takes the Host fence and DSH's signed session cookie (`session-guard.mjs`, a copy compared by test). A file is served with `nosniff` and `Content-Security-Policy: sandbox`, inline only for images, plain text, audio and video, as a download otherwise (a PDF is a download: the browser's viewer does not run under a sandbox policy).

## Routes

- `GET  /kybernos-documents/list`
- `GET  /kybernos-documents/file?path=<relative path>[&download=1]`
- `POST /kybernos-documents/favorite` `{ path, on }`
- `POST /kybernos-documents/upload` the file's bytes, its name in `x-file-name` (percent-encoded), at most 20 MB, no program or script, into `Inbox`

## Tests

```bash
node packages/kybernos-documents/test-documents.mjs
```
