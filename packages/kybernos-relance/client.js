// ═══════════════════════════════════════════════════════════════════════════
// kybernos-relance — client half (no-op in DSH 0.2.x).
//
// Previously opened `new EventSource('/plugins/events')` to work around a
// DSH 0.1.x bug where `dsh-client-modules` assigned a random per-process
// `initialRevisionNonce` to every client module, causing a host restart to
// hot-reload all bundles and leave the UI black until a manual refresh.
//
// In DSH 0.2.x (`@deepseek-ai/dsh-client-hmr`), `/plugins/events` no longer
// exists (opening it caused a 404 on every page visit — DSH-05) and revisions
// are keyed on artifact mtime/ctime/size over the authenticated
// `pluginEvents/follow` Remote stream, so host restarts over unchanged
// artifacts no longer replace browser plugins.
//
// Kept as a guarded no-op client module for package/manifest compatibility
// while the host half (`index.js`) continues to provide the `relancer_dsh`
// tool.
// ═══════════════════════════════════════════════════════════════════════════

window.__ModuleLoader__.load({
  id: '@local/kybernos-relance',
  factory: () => {
    try {
      const NAME = 'kybernos-relance'
      const apply = () => {}
      return { name: NAME, inject: [], apply }
    } catch (error) {
      try { console.error('[kybernos-relance] load failed — plugin disabled, GUI preserved', error) } catch (e) { /* no console */ }
      return { name: 'kybernos-relance', inject: [], apply: () => {} }
    }
  }
})
