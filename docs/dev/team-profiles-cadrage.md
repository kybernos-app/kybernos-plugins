# One DSH per team: cadrage (2026-11-02, built)

The owner chose the **complete profile** for a team: memory, connectors, skills, agents, automations and settings follow the team, not only
the model route, billing and work folder (`docs/dev/teams.md` says what the space model covers today).

## Why the space model cannot get there

Every known exposure in `teams.md` (a turn billed to two teams, the deferred switch, the chat that keeps personal memory in its history,
the lost draft) comes from one thing: **one model route and one data folder per DSH instance**. Extending the space model means wiring
each bundle to the active team by hand; a second instance per team separates everything at once.

## Facts measured on 2026-11-02

- A DSH profile (`~/.dsh/profiles/<name>`) is only the set of installed plugins and their config (`web`: 1.0 GB). Our data
  (`~/.dsh/kybernos`, 3.7 GB), the sessions (0.9 GB), skills, mcp and credentials live in the DSH home. `--profile` alone separates nothing
  that matters: it takes a `DSH_HOME` per team.
- The real DSH is 680 MB resident.
- 101 plugin files name `.dsh`; 76 of them read `DSH_HOME`. Sorted: of the other 25, only three really built `<os home>/.dsh` themselves
  (the Claude memory import, the Webapp Creator's apps folder, skills and settings); the rest were comments, display strings, browser code
  or build scripts.
- `scripts/sandbox/` already runs a whole isolated DSH (APFS clone of the profile, own `HOME`/`DSH_HOME`, own port). The recipe exists.

## Design (recommended): one DSH per team, all alive at once

- Personal stays the DSH on :3080, untouched. A team gets its own home (`DSH_HOME`), its own port (remembered), its own cloud state whose
  model route names that team for good. No route rewrite, no switch guard.
- The switch in the account menu becomes "open that team's DSH" (started if it is not running). Nothing restarts: chats and automations of
  every team keep running.
- What follows from it: billing is fixed per instance; the team's own memory, written freely by the agent, lives in its home; personal
  memory is absent from its home (the account's memory on the server stays cut, see step 2); connectors, skills, agents, automations, settings are the team's own. Kaby, Telegram and
  personal scheduled work stay in Personal.
- Cost: about 0.7 GB of memory per running team; the profile clone is cheap at first and grows apart; a plugin update must reach every
  home; a new team needs a first setup (see decision 2).
- Kept for the record: one DSH restarted on another home at each switch. No extra memory, but it interrupts chats and only the active
  team's automations run.

## Steps

0. **Done.** Every server-side bundle honours `DSH_HOME`: the three strays are fixed, each with a behavioural test (`kybernos-memory`,
   `kybernos-webapp-creator`), and `scripts/test-dsh-home.mjs` now scans every runtime file under `packages/` and fails on one that builds
   `<os home>/.dsh` without reading `DSH_HOME`. No change of behaviour when `DSH_HOME` is unset.
1. **Done** (`packages/kybernos-cloud/team-instances.mjs`, three routes `/kybernos-cloud/team-dsh/{open,stop,list}`, README section of the
   bundle): the home is a copy-on-write copy of the personal profile, re-pointed at itself; a team DSH starts on first open on a port it keeps
   (3300-3399), stops itself after 30 minutes with no page, no reply running and no active automation, and the personal DSH never stops.
   Played with a stand-in `dsh` (unit) and with a real one on a sandbox (`scripts/check-team-dsh-live.mjs`: 12 s to mounted, own `DSH_HOME`,
   cloud plugin answers, clean stop). No supervisor is needed: nothing starts at boot. Nothing in the menu calls it yet.
   Found on the way:
   - **1b, the bundles: sorted (2026-11-02).** A copy of the personal profile loads everything the personal DSH loads, so the bundles were
     checked for a service two DSH could not both run. Method: a pattern scan of every bundle in the profile (fixed ports, `listen`, timers,
     LaunchAgents, `launchctl`, pid files), then the code around each hit read in sessions, mobile, free-llms, memory, call, multi-device,
     skills, workers, maintenance, computers, pulse, models and cloud, plus the core plugin's timers (record load, widget bridge tick,
     gateway watcher, templates shelf). Result: only two belong to the computer and are left out of a team's profile
     (`PERSONAL_ONLY_BUNDLES`: the restart tool aimed at :3080, the apps and LaunchAgents installer). None of the others starts a
     machine-level service by itself: no fixed port (the `3080` in the code is always the default of `DSH_WEB_PORT`, which a team DSH sets),
     no MCP server binds a port, the sessions watch (a LaunchAgent) is installed on demand and not at mount, the phone link reconnects only
     the phones paired in its own home (none, in a new one), and the timers (memory tidy, janitor, E2B sweeper, pulse, image heal,
     connections sync) all work on their own home. One real finding, fixed: the model-routing command of `kybernos-auto` always aimed at
     :3080 and would have asked the personal DSH from inside a team's (`hoteOf` in `cli/auto-router.mjs` now follows `DSH_WEB_PORT`).
     Limits: the engine's own `@deepseek-ai/*` bundles were not audited, and two DSH running together on a real machine (not a sandbox) were
     not played.
   - **What a team DSH should not offer is a menu question, not a loading one** (step 3). They belong to the account or the computer, not to
     a team: Settings › Kaby, the Telegram and WhatsApp doors and the Home computer (`/kybernos-cloud/telegram|whatsapp|computer/*`,
     `kyby/*`), the phone link (Settings › Remote control). Connectors are the one case in between: which apps are switched on is per home, so per team, but the
     OAuth connections behind them belong to the account (decision 2 below).
   - **One secret per home, and what that does to sign-in (corrected 2026-11-02).** A new home makes its own `.credentials.yaml`, hence its
     own browser-session secret. Earlier text here feared that two DSH on `127.0.0.1` would sign each other out because cookies ignore the
     port. The session cookie's NAME is derived from host and port (`dsh-auth-<hash of 127.0.0.1:PORT>`, `docs/dev/live-testing.md`,
     `scripts/cdp-lib.mjs`), so each DSH has its own cookie and they coexist. A person signs in to each DSH once, through its signed
     address (`dsh web: http…?token=…` in its log), which `team-dsh/open` will hand to the page. Not yet seen with two DSH in one browser.
     Step 4 no longer shares the secret.
2. **Done** (`index.js` of the cloud bundle, `pinnedSpace`): a team's own DSH answers its team as the active space, for good. Nothing switches
   it (`space/active` answers `espace_fixe` for any other space), nothing follows a chat (`space/for-folder` says `follow: false`, the
   claim-time switch decides nothing), so the model route names that team from the first mount. A team the person has since left is still
   named, so the server refuses the turn instead of billing Personal. The home starts signed in: at every opening the host copies the
   personal session (token, user, server; not the list of teams, the plan or the model-route record, which the team DSH reads itself) into
   the team home if it holds no connection, and the server registry with it. One session, two DSH: signing out of a team's DSH does not
   revoke it, and signing out of the personal one ends both (the team DSH clears itself at its next call). The record of the team folders
   is the personal home's, read by every DSH (a second record would make `<Documents>/Kybernos/<Team>` look taken). Played on a sandbox with
   a real `dsh web` and a made-up session (`scripts/check-team-dsh-live.mjs`: signed in, team active, refuses to switch).
   **Memory (2b), decided while doing it:** the copied session also opens the person's account memory on the server, so that stays cut in
   a team's DSH (the existing team-space cut, unchanged). The local lessons are different: the home is the team's alone, so the memory bundle
   uses them there (`seam.ownHome()`, `lessonsCut` in `kybernos-memory/team-space.mjs`); the side doors that name the personal memory stay
   refused. A bundle without the new seam field keeps the old, closed behaviour.
3. **Done: the menu (3a), the hiding (3b), and the desktop window (built in the desktop repository, not merged there yet).** Choosing a team in the account menu asks the host (`team-dsh/open`, which
   now also answers the team's signed address, the one its log printed) and opens that address with `window.open` in a window named after the
   team (`kybernos-team-<id>`), so a second choice finds the same window. The card says "Starting…" meanwhile (not "Switching…": nothing is billed
   differently in the DSH that shows the menu). From a team's DSH, "Personal" opens the personal DSH (`team-dsh/personal`: the personal DSH writes
   its port in its home, a team's DSH reads it; default 3080), and another team opens its own. A browser that refuses a window opened this long after
   the click gets a notice with an "Open" action. The page knows it is in a team's DSH from `state.team_dsh`. The old switch stays behind a flag
   the host always sent (`own_dsh`) until step 5, which retired it with everything that moved the personal DSH to a team. Played on the real page of a sandbox with the
   host's answers stubbed (`scripts/check-team-switch-live.mjs`, 14 checks) and, for the host, on a real `dsh web` (`check-team-dsh-live.mjs`).
   **3b, done (2026-11-02): what belongs to the account stays out of a team's DSH (Kaby, the Telegram and WhatsApp doors, the Home computer, Phone and
   channels).** Three parts, none of them a page reading `state.team_dsh` (the other bundles cannot read the cloud bundle's state before they draw):
   - *The pages are not loaded.* `PERSONAL_ONLY_BUNDLES` now also holds `kybernos-kyber` (Kaby's page, the doors, the Home computer), `kybernos-kaby-customisation`
     (Settings › Kaby) and `kybernos-mobile` (the phone link: Settings › Remote control, since 2026-11-27 its only screen).
     A home made before the list grew is brought up to date when its DSH next starts (`leaveOutPersonalBundles`; never while it runs, the manifest is hot-loaded).
     Price: the phone bundle also lays the page out on a narrow screen, so a team's DSH has no such layout until the phone has its own road (below).
   - *The server refuses them.* In a team's DSH the cloud bundle answers `403 personal_only` on `kyber`, `kyby/*`, `telegram/*`, `whatsapp/*` and `computer/*`
     (`personalOnlyRoute`, applied by the route wrapper) and closes the seam to the phone link (`/v1/remote/`). The new-chat page's Home computer line reads
     `kyber` and goes quiet on a refusal, so it needed no change. The cloud computers of the agents (`computers*`, plural) are not the Home computer and stay.
   - *The first-run wizard.* Found by looking at the real page: a new home opened on « Welcome to Kybernos ». A team's home now starts with the wizard done
     (`seedOnboarding`), carrying over only tastes (language, interface mode, style preset), never who the person is or what they said about themselves.
   Left as it is, and inert in a team's DSH: the host half of Kaby in the cloud bundle (its prompt block, the unattended gate), which acts on a Kaby chat a team home does not
   have. Played in `packages/kybernos-cloud/test-team-personal-only.mjs` (a real HTTP server, the wrapper itself), `test-team-instances.mjs` and, on real pages of the sandbox
   side by side with the personal DSH, `scripts/check-team-hidden-live.mjs` (16 checks: no Kaby in the sidebar nor in Settings, neither « Remote control » nor « Kybernos Connect », no Home
   computer line, no wizard; the personal page has all of them).
   **Desktop app: built, 2026-11-02, on the branch `feature/team-windows` of `kybernos-desktop` (local, not pushed, not merged; see decision 3).** Not tried
   against a real team engine nor in a packaged build.
4. **Done (2026-11-02): seed rules.** The Kybernos session (step 2) and the first-run tastes (step 3b) are copied; **the person's own provider keys are NOT**, and that is a choice,
   not a gap. The keys of the profile live in the DSH home's credential store (`.credentials.yaml`), which a new home makes for itself and nobody copies; the profile config
   holds only the names of the environment variables (`apiKeyEnv`). The one road by which a personal key could reach a team's DSH was the environment it inherits from the
   personal DSH, so `spawnSpec` now drops every `*_API_KEY`, `*_BOT_TOKEN` and `*_PASSWORD` variable (`PERSONAL_SECRET_ENV`). A team's DSH answers with the team's models (the
   copied session imports the catalogue at start-up, under the team's billing header). A team that wants a key of its own puts it in that DSH. Copying the person's keys on request is
   not built (it would be one explicit action in the menu, not a default). Played by `test-team-instances.mjs` (the spawn environment, and a sweep with a canary secret over the whole
   home) and, on a real team DSH, by `scripts/check-team-hidden-live.mjs` (credential-store checks).
5. **Done (2026-11-02): the single-instance switch is retired.** Deleted: `chat-space.mjs` (which team a chat belongs to, the in-flight reply counter), the follow-the-chat block of the page, the claim-time
   switch, the turn guard (`turn_running`, `space/busy`), the deferred switch, `space/for-folder`, the `own_dsh` flag, the new-chat-in-the-team-folder navigation, and their tests
   (`test-chat-space*.mjs`, `test-follow-chat.mjs`, `test-turn-guard-host.mjs`, `test-team-folder-nav.mjs`, `check-follow-chat-live.mjs`, `check-team-folder-live.mjs`). What stays is
   what a DSH that answers one space still needs: `switchSpace` (to mend the route), the stale-route hold before each turn (`holdForStaleRoute`: re-align or refuse naming the team,
   `test-route-hold.mjs`) and the repair timers. In the page, choosing a team, creating one with a plan and joining one all open the team's own DSH (`pickSpace`); a team without a plan
   opens nothing and the person is told. `created.activated` now means « can answer a model call ». **Known loss, for the owner:** switching to a team used to open a new chat in the
   team's folder; a team's DSH does not do that by itself (its composer shows the folder pill, nothing opens a chat there).
6. **Done (2026-11-02): two-account live test.** See « Step 6 result » below.

The phone (`kybernos-mobile`, `PLAN.md`) embeds one Node engine in the app, started once per process ("a crash needs a relaunch"), about 200 to
460 MB resident: it cannot hold several DSH. Later, and not yet checked on a device: one home at a time, a team switch relaunching the app on
the other `DSH_HOME` (step 0 is what makes that possible). The other road is the phone as a remote of the DSH running on the computer, one
connection per team (`PLAN.md` section 9, a proposal, nothing built). Until a road is chosen, a tap on a team on the phone is answered by the phone's engine with `dsh_not_found` (`team-instances.mjs`, no `dsh` to start), and the page says it out loud: a toast « Teams are not available on the phone yet. » (`teamDshPhone` in `kybernos-cloud/client.js`, FR + EN), because the account sheet has already closed when the answer comes and the footer card is not drawn on the phone. Since 2026-11-23 the locked Simple preset (`spaces` hidden in `locked-simple`, `packages/kybernos-theme/client.js`) draws no team path on the phone at all (the switcher, the team rows with Personal, the rule above the plan card, Create a team, Join, Team settings, Upgrade): the toast is only the fallback for a path a build forgot.

## Step 6 result (2026-11-02): two accounts, the real engine, the server replica

Played with `scripts/e2e-teams-run.sh` (replica, recording proxy, sandboxes A on :3098 and B on :3110, one team DSH per team on 3300-3399).

| Journey | Result | What it proves |
| --- | --- | --- |
| J9 (new, `j9-team-dsh.mjs`, replaces the follow-the-chat journey) | 21/21 | the personal DSH starts the DSH of two teams, three processes alive on three ports; each names its own space and refuses another (`espace_fixe`); Kaby answers `personal_only` in a team; a non-member cannot open a team's DSH; each message is billed to its own space from its first request and the server's usage read agrees; stopping one leaves the others running |
| J1 billing | 15/15 | a team chat bills the team, a personal chat bills Personal, with both DSH alive |
| J4 invitation | 27/27 | invite, accept, the new member's team DSH opens on the team |
| J2 memory | 11/14 | memory tools refuse in a team DSH, lesson tools work on the team DSH's own home, the lesson written by A reaches B's team DSH (B's team DSH holds it: 2 approved, 2 ready to send) |

- **A defect found by the run and fixed:** a new team DSH showed the person's name on the account card for about 3 s (an empty workspace list). `seedTeamHome` now copies `workspaces`; checked live.
- **J2 reds (3), not caused by this branch and ticketed:** « the personal canary is in the request », « the team OFF marker leads the request » and « B's team chat carries the approved lesson ». All three look for text a plugin puts in the system prompt, and in this sandbox the model request has the engine's one-line prompt (« You are a helpful software engineer assistant. ») and none of the plugin blocks, in the personal DSH too, where this branch changes nothing. The diff does not touch `mountAgentSections`. Not proven against a `dev` tip baseline (a second pair of sandboxes did not fit on the disk that day); first thing to check when it is picked up: does the stand-in model (`glm` through the replica) get a prompt without sections.
- **Not re-run after the move:** J3 (deleted with the folder switch), J5, J6, J7, J8. They only use `goTo` (now « open the team's own DSH »), covered by J9 and by `check-team-switch-live.mjs`.
- **Not tried:** the desktop window against a real team engine; a team whose owner has no plan; the 30-minute idle stop itself (the launcher's stop and reopen are covered by `test-team-instances.mjs`, not by waiting 30 minutes).

## Decisions for the owner

1. **Decided 2026-11-02: all teams alive at once.**
2. A new team's first setup: language and theme copied from Personal; model keys asked once per team, or shared from Personal. A shared
   key means the team's DSH can read the person's own key.
3. **Decided 2026-11-02: a team opens in its own window.** Desktop app (`kybernos-desktop`, read 2026-11-02): it is built for one engine. One
   window with the DSH in a view fenced to `127.0.0.1:<one port>` (`KYBERNOS_PORT`, 3080 by default), no preload in that view, and any
   `window.open` to a loopback address goes to the system browser. So a team's click would today open the browser, not an app window.
   Built there (branch `feature/team-windows`, `src/main/windows.mjs`, `dshTargetOf`): a window of the app per team on its port (3300-3399) when the page opens such
   an address (the bare one or the signed one `team-dsh/open` hands over; the cookie name comes from host and port, so no separate cookie jar is needed). The window
   is allowed rather than denied, so the page gets a window back and does not show its « blocked popup » notice; it has no preload and is fenced to its own port,
   and "Personal" asked from a team's window closes that window and brings the main one forward. The page still gets no app API: its only channel stays `window.open`
   to a loopback port. Played by 7 unit tests and `scripts/smoke-team-windows.mjs` (real Electron, fake engines, 12 checks).
