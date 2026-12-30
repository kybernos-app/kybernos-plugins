path: complet
raison: The three-route pilot touches the native frame, its React adapter, and the standalone chat integration. The operational handlers and cloud permissions are unchanged.

chemin: complet
raison: Fixing 23 defects and harmonizing 134 screens across 66 packages requires multiple batches touching shared Settings/shell UI, cross-package public rendering paths and broad regression tests.
sensibles: packages/kybernos-plugin/client.js, sources/kybernos-plugin-client, packages/*/client.js

path: complet
raison: Standalone CRM and classic Sales render outside the native screen engine. Verify common action semantics in each renderer, including read-only and empty states, without changing persistence, access checks or the host bridge.

path: complet
raison: Four native list adapters still alter rendered controls. Move those decisions into the shared renderer and verify restricted views, empty states and responsive layouts without changing authorization or persistence.

path: complet
raison: Native business and host-backed pages share a script but still copy the title structure and move sidebar actions after rendering. Consolidating these across families needs route checks, a propagation experiment and a regression guard. No new host route or change to stored data.

# Products integration and shared navigation

path: complet
raison: Native Products and the shared business screens introduce overlapping Kaby controls and tests. The mobile drawer needs a separate layout check. No change to the host, permissions or persistence is requested.

## Previous Vault work

chemin: complet
raison: Vault must open independently of Settings using the common module kit. Multiple UI and launcher boundaries and sensitive records require the full pipeline.
sensibles: packages/kybernos-vault/client.js, packages/kybernos-db/screens, sources/kybernos-plugin-client

## Previous theme work

chemin: complet
raison: Phase A is four batches (theme seam, registry multi-point scan, two end-to-end packs, starter plus docs page) across kybernos-plugin, kybernos-registry and kybernos-theme, opening a new public apply-a-preset call and new extension points, so it breaks the one-batch, three-file and no-public-API-change limits.
sensibles: packages/kybernos-plugin/client.js, packages/kybernos-registry/registry.mjs, packages/kybernos-theme/preset-store.mjs
