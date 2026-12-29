// Add only to a caller-selected ALM project. Never create a live database, edit
// an existing case, copy real inputs, or mark a result as passed here.
const title = 'Automations V3'
const rows = [
  ['NAV', 'smoke', 'Six destinations', 'Open Automations from Applications and visit each section.', 'Home, Automations, Runs, Rules, Templates and Settings render without errors. A build without Tables retains the original navigation.', 'Screen captures with and without Tables, browser errors.'],
  ['MOBILE', 'journey', 'French mobile layout', 'At 390 px in French, open Rules and scroll through permissions in both schemes.', 'Six tabs remain legible. No floating action obscures a permission.', 'Light and dark captures at 390 px.'],
  ['THEME', 'journey', 'Shared Mandarine appearance', 'Apply Mandarine twice in Settings, switch mode, reload and reopen Automations.', 'No duplicate preset. The selected mode persists and the same accent appears in both pages.', 'Active preset count, computed accents and screenshots.'],
  ['PAGES', 'deep', 'Bounded card reads', 'Use 500 tasks and inspect the first two pages, then filter to three tasks.', '20 cards per full page. Only visible cards request journals in the unfiltered cards view. The filtered page is reachable.', 'Network request IDs and visible card counts.'],
  ['RESULT', 'journey', 'Known verdicts only', 'Mix a completed, failed, stopped, pending and unread run.', '50% of two known results. No result is claimed if neither outcome is known.', 'Card and run summary with matching counts.'],
  ['HOLD', 'critical', 'Consecutive scheduler errors', 'Set a limit of two, save and reopen. Simulate two scheduler errors on a one-off and a second eligible job. Disable the rule.', 'The first slot stays due, the other job runs, and the held slot is released once only.', 'Isolated scheduler log, stored rule and launch counts.'],
  ['BUDGET', 'critical', 'Concurrent reservations', 'In a temporary ledger race ten processes against room for three. Reopen and replay an admitted effect.', 'Three admissions, seven denials. Restart cannot create a second reservation for a replay.', 'Reservation test output and decision counts.'],
  ['MIDNIGHT', 'critical', 'Midnight and uncertain charges', 'Keep an unconfirmed charge across midnight; attempt an incomplete settlement and a retry.', 'The lifetime run limit still applies. Unknown receipts cannot release headroom or permit a duplicate.', 'Charge decisions before and after the date change.'],
  ['WORKERS', 'critical', 'Cumulative worker denial', 'Deny different workers at default, preset, automation and task levels, and request each on a claimed automation turn.', 'All four are denied. A task allow cannot widen access. Corrupt policy data blocks external delegation.', 'Pre-execute decisions in the isolated host.'],
  ['HANDOFF', 'critical', 'Human handoff and child isolation', 'Queue a scheduled prompt in a shared chat, claim it, start a child and claim a subsequent human turn.', 'The initial human turn is unaffected. The child retains the restriction after handoff until disposed.', 'Event sequence and per-agent decisions.'],
  ['REVISION', 'critical', 'Stale worker policy edits', 'Save a task restriction, then submit an older revision and a malformed deny list.', 'Neither request clears the restriction; the first reports a revision conflict.', 'Worker store before and after both attempts.'],
  ['VAULT', 'critical', 'Scoped Vault reads', 'Use isolated dummy credentials and a stub transport. Change workspace or task after approval and try to replay the same ticket.', 'Only the reviewed read may proceed once. Scope changes, replay and payments are refused.', 'Redacted audit decisions and stub request count.'],
  ['BURST', 'critical', 'Distinct queued turns', 'Freeze the host clock and submit two runs of the same automation into one shared chat.', 'The prompts carry distinct request IDs; neither run consumes the other worker restriction.', 'Loopback request IDs and session counts under a frozen clock.'],
  ['GATE', 'critical', 'Edit with unavailable approval state', 'In a temporary profile, make the approval store unreadable and edit a disabled task. Restore the store and repeat with a valid change.', 'The first edit leaves task storage untouched. The valid edit clears previous proof and approval before publishing the new definition.', 'Before and after task bytes, gate revision and refusal code.'],
  ['HISTORY', 'critical', 'Restore a disabled copy', 'Edit local instructions and open Versions. Compare both texts at 390 px and desktop. Restore one previous definition, then retry with a stale source timestamp.', 'The source stays unchanged. The new copy starts disabled, has a fresh gate and no inherited grants, chat, hook or run history. The stale attempt is rejected.', 'Two previews, copy state, source comparison and stale refusal.'],
  ['PIN', 'critical', 'Pin the revision used at launch', 'In a sandbox start a task, change its instructions while dispatch is pending and inspect Versions and Runs. Repeat with two webhook payloads for one definition and a simulated failed start.', 'The first run still matches the previous definition. Webhook payloads do not change the version. An independent failed start cannot override the preceding run.', 'Scheduler and loopback tests plus matching version labels on desktop and phone.'],
  ['HOME-TURN', 'critical', 'Separate runs in a shared chat', 'Use two scheduled turns in a shared chat with a human message between them. Open each run and add another run while the older one is selected.', 'Results and tools belong to the selected occurrence only. The human turn is not shown as a run. Missing or ambiguous evidence stays unknown; no whole-chat cost is claimed.', 'Loopback event fixture, stable selection and per-run details.'],
  ['CALLS', 'critical', 'Limit local model attempts', 'Enable one model request per run and two per UTC day. Use an isolated fake adapter and send a second request from a child in the same run. Try removing the cap from a stale tab.', 'Only the first reaches the adapter. A human message is unaffected, the child stays capped, stale removal fails and changing UTC day does not reset a running task. No financial cap is claimed.', 'Adapter counters, response codes, settings reload and opt-out, no external traffic.'],
  ['CLOUD-ACK', 'critical', 'Unknown cloud publication outcome', 'Use a simulated computer. Drop a publication response, return a partial receipt, then try a batch containing an unsupported task limit.', 'The UI explains local-only rules. Missing or partial receipts keep the local copy paused. Invalid batches trigger no team install or publication; removal stays available.', 'Recorded request order, local state and simulated transport counters.'],
  ['RETURN', 'critical', 'Resume only after cloud removal', 'Use a simulated computer with 60 tasks. Request removal of the last task, reload while pending, and check again after a complete status report.', 'One delete before reload, none on check. Pending, stale or malformed evidence never permits a local restart. Only the matching fresh absence restores the previous enabled state.', 'Remote request sequence, complete list and local link state.'],
  ['MOVE', 'critical', 'Hand off one schedule between computers', 'Use two simulated computers. Start a move, reload while pending, then race two matching claims. Repeat with an unavailable destination and request local return.', 'No destination publication before source absence. Exactly one claim succeeds, the local copy stays paused during transfer, and a fallback requires a fresh check without another automatic delete.', 'Source and destination operation order, host policy results and pending-state screenshots.'],
  ['UNLINK', 'critical', 'Reject unverified local reactivation', 'Try an old direct unlink on a linked task. Simulate a rejected publish with remote inventory present and absent. Repeat with a lost response and a team install.', 'Direct unlink is denied. A known refusal permits only a read, not a delete. Only fresh matching absence may resume the original local schedule. A lost response keeps it paused.', 'Loopback gate result and browser request order for each case.'],
  ['USD', 'critical', 'Exact-route USD reservations', 'In a sandbox use a fixture adapter, set a maximum rate and run/day ceilings with six decimals. Reload, change the route in a second tab, attempt a stale save and try a request above the cap.', 'Only the exact configured route can be charged. An invalid or stale change is refused. No provider dispatch occurs above the ceiling. Unknown receipts remain reserved.', 'Adapter counters, integer microdollar records and saved settings.'],
  ['RESTART', 'critical', 'Keep local limits across process restarts', 'Queue two requests. Discard one, dispose the agent and reopen the same profile. Claim the second, start a child, exhaust a fixture USD limit and exit before idle. Reopen, resume and send a new human turn.', 'Only the matching request binds. The retained reservation stops both automated attempts before dispatch. The new human turn is independent; the child stays capped until idle.', 'Process sequence, fixture adapter call count and scope cleanup checks.'],
  ['DRAFT', 'critical', 'Separate private instructions from the live version', 'Save new instructions for an active local task, check the phone list, then discard. Race two saves and two publications, submitting a stale key and an injected activation flag.', 'Saving and discarding leave execution and certification intact. The proposal stays private. Only the exact stored draft can publish once; the new version is paused, asks for approval and needs fresh checks.', 'Task snapshot, gate revision, stale refusals and previous version archive.'],
  ['DENY', 'critical', 'Restrict exact tools on local automation turns', 'Deny a read tool on a local task. Run a fixture trial and start a child. Change the restriction, reopen the run, try a cloud transfer and send a later human message.', 'The launch restriction remains pinned, current exclusions apply too, adjacent reads stay available and the trial still blocks writes. The child retains its scope. A stale change and unsupported cloud transfer fail. The next human turn is independent.', 'Guard outcomes, policy revision, cloud refusal and three-process restart trace.'],
  ['CALLBACK', 'critical', 'Keep run keys unique without implicit callback arguments', 'Run node scripts/test-no-bare-callbacks.mjs and node packages/kybernos-plugin/test-automation-runs-client.mjs. Include two legacy runs with the same session and time, plus a run with a run ID.', 'No bare multi-argument callback. Explicit index and run list preserve distinct keys for duplicate legacy runs and stable keys for identified runs.', 'Both exit codes, duplicate key comparison and tested commit.'],
  ['CLOUDCLIENT', 'critical', 'Verify cloud account state after retry', 'Run node packages/kybernos-cloud/test-cloud-client.mjs with the same DOM dependencies as the shared gate. Retry the fixture account with exhausted free allowance, no password and MFA off.', 'Account text reflects all three fixture states and does not offer MFA setup without a password. A skipped DOM test is not a pass.', 'DOM dependency versions, account assertion and exit code. Use fixture data only.'],
  ['BOARD', 'critical', 'Keep spending controls separate from the automation board', 'Run node packages/kybernos-plugin/test-automation-board.mjs. Inspect the board and Rules separately and check the boundary used by the no-cost assertion.', 'The board does not display cost or currency amounts. The local USD controls remain in Rules. The board test passes without suppressing its cost check.', 'Board assertion, separate board and Rules captures and tested commit.'],
]
export const automationCases = rows.map(([suffix, level, title, action, expected, proof], i) => ({
  ref: 'AUTO-V3-' + suffix, title, position: i + 1, action, expected, proof, level,
  priority: level === 'critical' ? 'p1' : 'p2', state: 'ready',
}))

export function registerAutomationCases(db, project) {
  return db.together(() => {
    if (!project || !db.list('project').some(r => r.id === project)) return { ok: false, error: 'unknown-project' }
    const matches = db.list('test_scenario').filter(r => r.values.title === title && r.values.project === project)
    if (matches.length > 1) return { ok: false, error: 'ambiguous-scenario' }
    const existing = new Map(db.list('test_case').map(r => [r.values.ref, r.values]))
    let scenario = matches[0]?.id
    for (const row of automationCases) {
      const previous = existing.get(row.ref)
      if (previous && (!scenario || previous.scenario !== scenario || Object.entries(row).some(([k, v]) => previous[k] !== v))) {
        return { ok: false, error: 'case-conflict', ref: row.ref }
      }
    }
    if (!scenario) {
      const result = db.create('test_scenario', { title, project }, 'automation-v3')
      if (!result.ok) return result
      scenario = result.record.id
    }
    let added = 0
    for (const row of automationCases) {
      if (existing.has(row.ref)) continue
      const result = db.create('test_case', { ...row, scenario }, 'automation-v3')
      if (!result.ok) return result
      added++
    }
    return { ok: true, added, scenario }
  })
}
