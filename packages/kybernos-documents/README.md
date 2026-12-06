# @local/kybernos-documents

The « Documents » page: what Kaby filed for the person in its knowledge folder (`<DSH_HOME>/kybernos/kyby/knowledge`, the folder the `kaby_knowledge` tool reads), as a tree of folders, a grid of previews or a list, a « Favoris » view and a side panel.

- **Kaby files, you manage.** Kaby files with its tool `kaby_file` (kybernos-cloud). From the page the person adds files (drop from the desktop onto the page or a folder, or « Ajouter »), creates, moves, renames and reorders folders and files (by drag or from the « ⋯ » menu), searches inside text files, and sends files to Kaby (they wait in `Inbox`, protected). « Supprimer » moves to a Trash kept in `<DSH_HOME>/kybernos/documents/trash/` (outside the knowledge folder); only emptying the Trash erases, an empty folder is removed after a confirm. Nothing is ever overwritten (a name taken gets « (2) »). Favourites, folder order and the Trash index live in `<DSH_HOME>/kybernos/documents/` (`favorites.json`, `order.json`, `trash.json`).
- **Linked to the Knowledge Base, on request.** When `kybernos-knowledge` is on, the page offers a switch « Kaby peut chercher dedans » (`GET /index-state`, `POST /index`): it registers the knowledge folder as the collection « Documents » of that plugin's index (`knowledge-link.mjs`, through the `kybernos.knowledge` seam), so that `knowledge_search` finds passages inside PDF and Word files with their citation, and the page's search adds them. The index is brought up to date 5 s after a change; unlinking removes the collection and never touches a file. Without the plugin the page shows no switch.
- **Contained.** Paths are relative to the folder; `..`, absolute paths, hidden parts and secret-looking names (`.env*`, `*.key`, `*.pem`, `.credentials*`) are refused, a symbolic link is never listed, and a file's real path must be inside the folder. The listing stops at 4 levels of folders (as `kaby_knowledge` reads) and 5,000 entries (`truncated`).
- **Guarded.** Every route, the reads included, takes the Host fence and DSH's signed session cookie (`session-guard.mjs`, a copy compared by test). A file is served with `nosniff` and `Content-Security-Policy: sandbox`, inline only for images, plain text, audio and video, as a download otherwise (a PDF is a download: the browser's viewer does not run under a sandbox policy).

## Routes

- `GET  /kybernos-documents/list`, `/trash-list`, `/search?q=`, `/file?path=<relative path>[&download=1]`
- `POST /kybernos-documents/favorite` `{ path, on }`, `/mkdir` `{ parent, name }`, `/move` `{ path, to }`, `/rename` `{ path, name }`, `/trash` `{ path }`, `/restore` `{ id }`, `/empty-trash`, `/order` `{ parent, names }`
- `GET  /kybernos-documents/index-state`, `POST /kybernos-documents/index` `{ on }`
- `POST /kybernos-documents/upload` the file's bytes, its name in `x-file-name` and its folder in `x-folder` (both percent-encoded; default `Inbox`), at most 20 MB, no program or script

## Tests

```bash
node packages/kybernos-documents/test-documents.mjs
```
