// Checks the design sheet of one module operation and simulates one fictitious change. Pure: it reads and
// writes nothing, generates no code, and its answers hold fixed codes and numbers, never a text from the sheet.
//   edit:   the field is stored and overwritten (a project's progress).
//   ledger: the field is a total derived from movements (a variant's stock); a change adds one movement.

const KEYS = ['module', 'version', 'object', 'field', 'role', 'mode', 'min', 'max', 'before', 'after', 'approval', 'conflict', 'hidden', 'relation']
const NAMES = ['module', 'object', 'field', 'role']
const ID_RE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/
const VERSION_RE = /^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/
const MAX_ID = 40
const MAX_HIDDEN = 60
const LIMIT = 1e9
const SCALE = 1e6

const COMMON_CHECKS = ['allowed_role_can_change', 'other_role_refused', 'nothing_written_before_approval', 'refused_approval_writes_nothing', 'below_min_refused', 'above_max_refused', 'stale_change_refused', 'change_recorded_in_history']
const MODE_CHECKS = {
  edit: ['only_target_field_changed', 'check_nullable_field_policy'],
  ledger: ['one_movement_added', 'past_movements_unchanged', 'total_matches_movements', 'repeated_request_adds_no_movement', 'direct_total_edit_refused']
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isId = (v) => typeof v === 'string' && v.length <= MAX_ID && ID_RE.test(v)
const hasExactly = (v, keys) => Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k))

/** A number as whole millionths, so that the delta is exact; null beyond the limit or 6 decimals. */
function units (v) {
  if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > LIMIT) return null
  const n = Math.round(v * SCALE)
  return n / SCALE === v ? n + 0 : null // + 0 turns -0 into 0
}

/** `{ ok: false, issues }` or `{ ok: true, impact: { before, after, delta }, checks }`. Never throws on JSON data. */
export function plan (input) {
  if (!isObject(input)) return { ok: false, issues: ['invalid_input'] }
  const issues = []
  if (Object.keys(input).some((k) => !KEYS.includes(k))) issues.push('unknown_property')
  if (KEYS.some((k) => !Object.hasOwn(input, k))) issues.push('missing_property')
  if (issues.length > 0) return { ok: false, issues }

  const { version, object, field, mode, approval, conflict, hidden, relation } = input
  const refuse = (when, code) => { if (when) issues.push(code) }
  const edit = mode === 'edit'
  const ledger = mode === 'ledger'

  for (const name of NAMES) refuse(!isId(input[name]), `invalid_${name}`)
  refuse(typeof version !== 'string' || !VERSION_RE.test(version), 'invalid_version')
  refuse(!edit && !ledger, 'invalid_mode')
  refuse(approval !== true, 'approval_required')
  refuse(conflict !== 'revision' && conflict !== 'fingerprint', 'invalid_conflict')
  refuse(ledger && conflict === 'revision', 'ledger_requires_fingerprint')

  const hiddenOk = Array.isArray(hidden) && hidden.length <= MAX_HIDDEN && hidden.every(isId) && new Set(hidden).size === hidden.length
  refuse(!hiddenOk, 'invalid_hidden')
  refuse(hiddenOk && hidden.includes(field), 'field_is_hidden')

  if (relation === null) {
    refuse(ledger, 'ledger_requires_relation')
  } else if (!isObject(relation) || !hasExactly(relation, ['field', 'target']) || !isId(relation.field) || !isId(relation.target)) {
    issues.push('invalid_relation')
  } else {
    refuse(relation.field === field, 'relation_field_is_changed_field')
    refuse(hiddenOk && hidden.includes(relation.field), 'relation_field_is_hidden')
    refuse(ledger && relation.target === object, 'ledger_relation_targets_itself')
  }

  const min = units(input.min)
  const max = units(input.max)
  const after = units(input.after)
  const unknown = input.before === null
  const before = unknown ? null : units(input.before)
  refuse(min === null, 'invalid_min')
  refuse(max === null, 'invalid_max')
  refuse(after === null, 'invalid_after')
  refuse(!unknown && before === null, 'invalid_before')
  refuse(edit && unknown, 'edit_requires_before')
  const bounded = min !== null && max !== null
  refuse(bounded && min >= max, 'invalid_range')
  refuse(ledger && min !== null && min < 0, 'ledger_requires_non_negative_min')
  if (bounded && min < max) {
    refuse(after !== null && (after < min || after > max), 'after_out_of_range')
    // A derived total may already be wrong (a negative stock): the change is what brings it back in range.
    refuse(edit && before !== null && (before < min || before > max), 'before_out_of_range')
  }
  refuse(edit && before !== null && before === after, 'no_change')
  if (issues.length > 0) return { ok: false, issues }

  const checks = [...COMMON_CHECKS, ...MODE_CHECKS[mode]]
  if (ledger && before === after) checks.push('matching_count_is_recorded_once')
  if (ledger && unknown) checks.push('unknown_total_shown_as_unknown')
  if (ledger && before !== null && before < min) checks.push('total_below_min_can_be_corrected')
  if (hidden.length > 0) checks.push('hidden_fields_not_disclosed')
  if (relation !== null) checks.push('missing_relation_target_refused', 'relation_unchanged')

  return {
    ok: true,
    impact: {
      before: unknown ? null : before / SCALE,
      after: after / SCALE,
      delta: (after - (before ?? 0)) / SCALE
    },
    checks
  }
}
