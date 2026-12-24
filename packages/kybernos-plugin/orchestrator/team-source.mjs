import { compilePlan } from './plan.mjs'

// Host supplies the parser, authenticated team id and source bytes. Never resolve
// packages, filenames, custom tags or templates from a team's working directory.
export function readTeamPlan ({ source, expectedId, yaml }) {
  if (typeof source !== 'string' || Buffer.byteLength(source) > 1024 * 1024) throw new Error('INVALID_TEAM_SOURCE')
  if (typeof yaml?.parseDocument !== 'function') throw new Error('YAML_UNAVAILABLE')
  let team
  try {
    const doc = yaml.parseDocument(source, { schema: 'core', strict: true, uniqueKeys: true,
      resolveKnownTags: false, merge: false, prettyErrors: false, stringKeys: true })
    if (doc.errors.length || doc.warnings.length || doc.directives.yaml.explicit || Object.keys(doc.directives.tags).some(k => k !== '!!')) throw new Error()
    team = doc.toJS({ maxAliasCount: 0 })
  } catch { throw new Error('INVALID_TEAM_YAML') }
  if (!expectedId || team?.id !== expectedId) throw new Error('TEAM_ID_MISMATCH')
  if (![2, '2'].includes(team.specVersion)) throw new Error('EXPLICIT_V2_PLAN_REQUIRED')
  return compilePlan(team)
}
