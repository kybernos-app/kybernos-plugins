// Test helper (not a test: the name does not start with "test"). The write routes of this bundle that need DSH's signed session cookie
// besides the right Origin, and the way the person's browser calls them. A test that calls one of them by hand dresses its request with
// `asBrowser` (the machine secret is given to the guard here).
//
// A-16 (audit 2026-10-20) put every cloud write a page drives under the origin rule of docs/dev/route-origin-rule.md; L3-04 and L3-05 (recette
// 2026-10-25) found fifteen that had stayed at the Origin alone (the Account page's instructions, the Telegram and WhatsApp pairing, the console
// link, the payment pages, the Home computer's actions). This list is now the whole POST surface of the bundle except the routes whose caller is
// not only a browser: STRICT_ONLY_EXCEPTIONS names them with the caller, and ROUTES carries the same words as `noSession`.
import { sessionSource } from './session-guard.mjs'
import { SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'

sessionSource.secret = () => SESSION_SECRET

/** Every POST route of the bundle that needs the signed session cookie (`session: true` in ROUTES). */
export const SESSION_WRITE_PATHS = new Set([
  '/kybernos-cloud/fleet/control', '/kybernos-cloud/fleet/create', '/kybernos-cloud/fleet/resize',
  '/kybernos-cloud/fleet/access/set', '/kybernos-cloud/fleet/maintenance/set', '/kybernos-cloud/fleet/gpu/set', '/kybernos-cloud/fleet/spending/set',
  '/kybernos-cloud/setup/copy', '/kybernos-cloud/setup/import', '/kybernos-cloud/setup/look', '/kybernos-cloud/setup/open', '/kybernos-cloud/setup/read', '/kybernos-cloud/setup/save', '/kybernos-cloud/setup/stop', '/kybernos-cloud/setup/undo', '/kybernos-cloud/setup/upload',
  '/kybernos-cloud/approvals/answer', '/kybernos-cloud/approvals/rules', '/kybernos-cloud/approvals/stop', '/kybernos-cloud/artifacts/detail', '/kybernos-cloud/artifacts/push', '/kybernos-cloud/chat/ensure', '/kybernos-cloud/chats/push',
  '/kybernos-cloud/connections/delete', '/kybernos-cloud/connections/link', '/kybernos-cloud/connector-asks/answer', '/kybernos-cloud/disconnect', '/kybernos-cloud/invitation/accept',
  '/kybernos-cloud/gpu/provider', '/kybernos-cloud/kyby/mandate/set', '/kybernos-cloud/kyby/native/set', '/kybernos-cloud/llm/accept', '/kybernos-cloud/marketplace/install',
  '/kybernos-cloud/memory/add', '/kybernos-cloud/memory/delete', '/kybernos-cloud/memory/index/run', '/kybernos-cloud/memory/no-expiry', '/kybernos-cloud/memory/wipe',
  '/kybernos-cloud/memory/settings/set', '/kybernos-cloud/memory/tidy/apply', '/kybernos-cloud/memory/tidy/dismiss',
  '/kybernos-cloud/memory/tidy/scan', '/kybernos-cloud/memory/tidy/settings', '/kybernos-cloud/memory/tidy/undo', '/kybernos-cloud/memory/update',
  '/kybernos-cloud/models/provider', '/kybernos-cloud/models/sync', '/kybernos-cloud/outbound-approvals/decide', '/kybernos-cloud/poll', '/kybernos-cloud/refresh', '/kybernos-cloud/server/apply', '/kybernos-cloud/shares/revoke', '/kybernos-cloud/shares/set',
  // The Publish button of the Creations: the person's click puts a page online, so the signed session is what proves it is a person in a browser.
  '/kybernos-cloud/sites/plan', '/kybernos-cloud/sites/publish', '/kybernos-cloud/sites/remove',
  '/kybernos-cloud/space/active', '/kybernos-cloud/space/applied', '/kybernos-cloud/space/create', '/kybernos-cloud/space/folder',
  '/kybernos-cloud/start', '/kybernos-cloud/team/lessons/add', '/kybernos-cloud/team/lessons/delete',
  // Signing in with a code sent by e-mail: these four sign this computer in.
  '/kybernos-cloud/signin/code', '/kybernos-cloud/signin/verify', '/kybernos-cloud/signin/second-factor', '/kybernos-cloud/signin/cancel',
  '/kybernos-cloud/team/lessons/retire', '/kybernos-cloud/team/lessons/review', '/kybernos-cloud/team/skills/add', '/kybernos-cloud/team/skills/delete', '/kybernos-cloud/skill-catalogue/fetch',
  '/kybernos-cloud/team/skills/retire', '/kybernos-cloud/team/skills/review',
  // Sharing with Kybernos (lot 8): sending a share, withdrawing it, counting an install.
  '/kybernos-cloud/sharing/send', '/kybernos-cloud/sharing/withdraw', '/kybernos-cloud/sharing/community/installed',
  '/kybernos-cloud/team/automations/add', '/kybernos-cloud/team/automations/check', '/kybernos-cloud/team/automations/delete', '/kybernos-cloud/team/automations/retire', '/kybernos-cloud/team/automations/review',
  // The Automations page's two writes to the person's cloud computers (they were under the rule already, and missing here).
  '/kybernos-cloud/computers/publish', '/kybernos-cloud/computers/settings/set', '/kybernos-cloud/computers/approvals/decide',
  // L3-04 / L3-05: the fifteen that were at the Origin alone.
  '/kybernos-cloud/instructions/save', '/kybernos-cloud/telegram/pairing', '/kybernos-cloud/telegram/pairing/cancel', '/kybernos-cloud/telegram/unlink',
  '/kybernos-cloud/whatsapp/pairing', '/kybernos-cloud/whatsapp/pairing/cancel', '/kybernos-cloud/whatsapp/unlink', '/kybernos-cloud/kyby/computer',
  '/kybernos-cloud/computer/open', '/kybernos-cloud/computer/resume', '/kybernos-cloud/computer/suspend', '/kybernos-cloud/computer/target/set', '/kybernos-cloud/computer/approvals/decide', '/kybernos-cloud/tasks/stop', '/kybernos-cloud/tasks/dismiss', '/kybernos-cloud/computer/team-task', '/kybernos-cloud/computer/update/start', '/kybernos-cloud/console/link',
  '/kybernos-cloud/billing/checkout', '/kybernos-cloud/billing/checkout/reopen', '/kybernos-cloud/billing/checkout/cancel', '/kybernos-cloud/billing/portal', '/kybernos-cloud/billing/change/preview', '/kybernos-cloud/billing/change', '/kybernos-cloud/invitation/preview',
  // « My subscription »: stopping and resuming are the person's click.
  '/kybernos-cloud/subscription/stop', '/kybernos-cloud/subscription/resume',
  // What an AI agent may do and spend is the person's decision.
  '/kybernos-cloud/agent-limits/set',
  // What the agents may do with each app, too.
  '/kybernos-cloud/app-rules/set',
  // The Settings page « Referral »: using somebody's code is a write on the account.
  '/kybernos-cloud/account/redeem',
  // A team's own DSH: starting a process and copying a profile.
  '/kybernos-cloud/team-dsh/open', '/kybernos-cloud/team-dsh/stop',
])

/** Every POST route that may stay at the strict Origin alone, with the caller that makes it so. ROUTES marks the same paths `noSession` and writes the
 *  reason; test-write-guard.mjs checks that the two lists are the same, so a route cannot be left out of the cookie rule, or put back to the Origin
 *  alone, without a reason written down in both places. Their tests send their own headers. */
export const STRICT_ONLY_EXCEPTIONS = new Map([
  ['/kybernos-cloud/turn', "computer's own runner"],
  ['/kybernos-cloud/turn/answer', "computer's own runner"],
  ['/kybernos-cloud/turn/continue', "computer's own runner"],
  ['/kybernos-cloud/turn/journal', "computer's own runner"],
  ['/kybernos-cloud/turn/stop', "computer's own runner"],
  ['/kybernos-cloud/setup/job', "computer's own runner"],
  ['/kybernos-cloud/computer/claimed', 'computer image claimer'],
])

/** `req` as the person's own browser sends it to `path`: the page's Origin and DSH's session cookie. The cookie is signed for the authority
 *  the request reports on its socket (a test that moves the listener's port gets a cookie for that port, as DSH does). */
export const asBrowser = (path, req) => {
  if (SESSION_WRITE_PATHS.has(String(path).split('?')[0]) !== true) return req
  const socket = req.socket !== undefined ? req.socket : { localPort: 3080, remoteAddress: '127.0.0.1' }
  const authority = '127.0.0.1:' + (typeof socket.localPort === 'number' ? socket.localPort : 3080)
  return {
    ...req,
    socket,
    headers: {
      ...req.headers,
      origin: req.headers.origin !== undefined ? req.headers.origin : 'http://' + authority,
      cookie: sessionCookie(authority),
    },
  }
}
