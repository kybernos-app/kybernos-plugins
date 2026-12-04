// kybernos-vault — the routes of the Vault page (Settings › Vault), mounted on the host's web server. Owned by the « page » lot-3 work.
// `mount(ctx, seam)` must never throw and must never start Hands at start-up (call `seam.hands()` only when a request comes).
// Every route that changes anything checks the origin (docs/dev/route-origin-rule.md) and needs the signed session.
export function mountRoutes (ctx, seam) {
  // lot 3 (page): the routes under /kybernos-vault/
}
