// Only a trusted, authenticated host can supply this service. A shared profile's
// Cloud account or the currently selected workspace cannot stand in for a chat.
export const reportName = 'business_projects_report'

export function mountBusinessReport(ctx) {
  return ctx.inject(['tools', 'agents', 'businessReports'], scope => {
    const service = scope.businessReports
    scope.tools.register({
      name: reportName,
      description: 'Prepare a private CSV of aggregate project status counts for this signed-in Business chat. Owners only. No project names or contacts.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: {
        schema: { type: 'object', properties: { ready: { type: 'boolean' } }, required: ['ready'], additionalProperties: false },
        render: (_, value) => [{ type: 'text', text: value.ready ? 'Private project report prepared.' : 'Report unavailable.' }],
      },
      async execute(args, execution) {
        const agent = execution?.agent
        const session = agent?.session
        const id = session?.id
        const current = () => typeof id === 'string' && id.length > 0 && agent.session === session &&
          session.id === id && scope.agents.get(id) === agent && !execution.signal?.aborted
        try {
          if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length || !current()) return { ready: false }
          const ready = await service.prepare(agent, execution.signal)
          return { ready: current() && ready === true }
        } catch { return { ready: false } }
      },
    })
  })
}
