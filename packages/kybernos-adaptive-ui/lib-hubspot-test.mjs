// An invented HubSpot account behind the connector seam, for the tests and the sandbox check. Invented names only.
export function fakeHubspot () {
  const pipelines = [{ id: 'default', stages: [['s1', 'Devis envoyé'], ['s2', 'Négociation'], ['s3', 'Gagnée']].map(([id, label], displayOrder) => ({ id, label, displayOrder })) },
    { id: 'other', stages: [{ id: 'x1', label: 'Autre étape', displayOrder: 0 }] }]
  const owners = [{ id: '71', firstName: 'Inès', lastName: 'Valmont', email: 'ines@example.com' }, { id: '72', firstName: 'Théo', lastName: 'Marchal', email: 'theo@example.com' }]
  const rows = {
    deals: { 9001: { dealname: 'Atelier Nacre · refonte du site', dealstage: 's1', amount: '4200', closedate: '2027-01-15T12:00:00Z', hubspot_owner_id: '71', pipeline: 'default' }, 9002: { dealname: 'Atelier Brume', dealstage: 's2', amount: null, closedate: null, hubspot_owner_id: null, pipeline: 'default' } },
    contacts: { 301: { firstname: 'Lou', lastname: 'Ferrant', email: 'lou@example.com', phone: null, jobtitle: 'Gérance' } },
    companies: { 501: { name: 'Atelier Nacre', phone: '', city: 'Lyon', domain: 'example.com' } }
  }
  const log = []
  const hooks = { before: null, write: null } // before(tool, args): change the account, or answer in its place
  const row = (type, id) => ({ id: String(id), properties: { ...rows[type][id], hs_object_id: String(id) }, updatedAt: '2026-12-18T10:00:00Z', archived: false })
  const boxed = (data) => ({ ok: true, data: { response_data: data } })
  const call = async (tool, args, options) => {
    log.push({ tool, args, options })
    const early = await hooks.before?.(tool, args, log)
    if (early !== undefined) return early
    if (tool === 'HUBSPOT_READ_CRM_OBJECT_BY_ID') return rows[args.objectType]?.[args.objectId] ? boxed(row(args.objectType, args.objectId)) : { ok: false, error: '404 resource not found' }
    if (tool === 'HUBSPOT_RETRIEVE_ALL_PIPELINES_FOR_SPECIFIED_OBJECT_TYPE') return boxed({ results: pipelines })
    if (tool === 'HUBSPOT_RETRIEVE_OWNERS') return { ok: true, data: { results: owners } }
    if (tool === 'HUBSPOT_SEARCH_CRM_OBJECTS_BY_CRITERIA') {
      const results = Object.keys(rows[args.objectType]).map((id) => row(args.objectType, id)).filter((r) => JSON.stringify(r.properties).toLowerCase().includes(args.query.toLowerCase()))
      return boxed({ total: results.length, results })
    }
    if (tool === 'HUBSPOT_PARTIALLY_UPDATE_CRM_OBJECT_BY_ID') {
      const answer = hooks.write?.(args)
      if (answer !== undefined) return answer
      Object.assign(rows[args.objectType][args.objectId], args.properties)
      return boxed(row(args.objectType, args.objectId))
    }
    return { ok: false, error: 'unknown tool' }
  }
  return { call, rows, log, hooks, writes: () => log.filter((l) => l.tool.includes('UPDATE')) }
}
