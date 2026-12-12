// kybernos-db — the agent's tools for live links (the `live-link` skill): a table kept in step with another app through a connector, with no model in the way once set up.
//
//   live_link_test     read the other app once through the link, write nothing: the first rows as the table would get them       (free: a read)
//   live_link_save     save the link (new, or changed by id); from then on the host reads every `every` seconds                   (the person approves a card)
//   live_link_list     the links, their state and their last events                                                               (read)
//   live_link_remove   stop and forget a link (the rows it wrote stay)                                                             (free: nothing is lost)

export const LINK_NAMES = ['live_link_test', 'live_link_save', 'live_link_list', 'live_link_remove']
const TEXT = (text) => [{ type: 'text', text }]
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

const LINK_PROPS = {
  db: { type: 'string', description: 'The database id (db_list).' },
  object: { type: 'string', description: 'The table key the rows go into (db_list).' },
  app: { type: 'string', description: 'The connector\'s name, lower case: shopify, woocommerce, hubspot, pipedrive, salesforce…' },
  label: { type: 'string', description: 'What the person reads on the table\'s strip, such as « Shopify · commandes ».' },
  read: {
    type: 'object',
    description: 'The tool that lists the other app\'s rows: `tool` its slug (found with the connector\'s tool search), `args` its arguments (filters, a limit, newest first), `list` the dot path of the array in its answer (such as orders or data.items; empty when the answer is the array).',
    properties: { tool: { type: 'string' }, args: { type: 'object' }, list: { type: 'string' } },
    required: ['tool'],
  },
  key: { type: 'object', description: '`from`: the path of the other app\'s id in one row (such as id); `to`: the text or number field of the table that keeps it. A row seen again is updated, never duplicated.', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] },
  map: { type: 'object', description: 'Each field of the table and the path of its value in one row of the other app: { "amount": "total_price", "customer_email": "email", "items": "line_items" }. Lists of items become « 2 × Mug ».' },
  defaults: { type: 'object', description: 'Values a NEW row gets besides the mapped ones, such as { "status": "new" } so it lands in the first column of a board. A row already here keeps its own.' },
  every: { type: 'number', description: 'Seconds between two reads, 30 to 86400; 60 by default.' },
  back: {
    type: 'array',
    description: 'Calls back: when a person (or you) sets `field` (a choice field) to the option `to` here, call `tool` there with `args`, where "{{field_key}}" is that record\'s value. At most 5.',
    items: { type: 'object', properties: { field: { type: 'string' }, to: { type: 'string' }, tool: { type: 'string' }, args: { type: 'object' } }, required: ['field', 'to', 'tool'] },
  },
}

/** `links` is makeLinks(); `service` the dbs service, to name the table on the card. */
export function linkTools (links) {
  const testTool = {
    name: 'live_link_test',
    description: 'Reads the other app once through a link you are designing and writes nothing: how many rows came, how many lack an id, the first five rows as the table would get them, and one raw row to fix the paths. Call it until the preview is right, then live_link_save.',
    parameters: { type: 'object', additionalProperties: false, properties: LINK_PROPS, required: ['db', 'object', 'app', 'read', 'key', 'map'] },
    output: { schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] }, render: (a, v) => TEXT(v.ok ? v.count + ' row(s) read' + (v.noKey ? ', ' + v.noKey + ' without an id' : '') + '\n' + JSON.stringify(v.preview, null, 1).slice(0, 3000) + '\nRaw row: ' + (v.sample || '—') : 'Not read: ' + v.error + (v.detail ? ' — ' + v.detail : '')) },
    async execute (args) { return links.test(args) },
  }
  const saveTool = {
    name: 'live_link_save',
    description: 'Saves the link after live_link_test showed the right rows; the person approves a card. From then on this computer reads the other app every `every` seconds with no model, writes new and changed rows, and makes the calls back of `back`. Give `id` to change a saved link.',
    parameters: { type: 'object', additionalProperties: false, properties: { id: { type: 'string' }, ...LINK_PROPS }, required: ['db', 'object', 'app', 'read', 'key', 'map'] },
    output: { schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] }, render: (a, v) => TEXT(v.ok ? 'Link saved: ' + v.link.id + ', first read within a few seconds' : 'Not saved: ' + v.error + (v.detail ? ' — ' + v.detail : '')) },
    async execute (args) { return links.save(args) },
  }
  const listTool = {
    name: 'live_link_list',
    description: 'The live links of this computer: their table, app, tool, mapping, calls back, state (paused, last read, last error) and last events.',
    parameters: { type: 'object', additionalProperties: false, properties: { db: { type: 'string' } } },
    output: { schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] }, render: (a, v) => TEXT(v.ok ? (v.links.length === 0 ? 'No live link.' : v.links.map((l) => l.id + ' ' + l.label + ' → ' + l.object + (l.paused ? ' (paused)' : '') + (l.lastError ? ' last error: ' + l.lastError : '')).join('\n')) + (v.connector ? '' : '\nThe connectors are not available on this computer.') : v.error) },
    async execute (args) { return links.list(plain(args) ? args : {}) },
  }
  const removeTool = {
    name: 'live_link_remove',
    description: 'Stops and forgets a live link. The rows it wrote stay in the table.',
    parameters: { type: 'object', additionalProperties: false, properties: { id: { type: 'string' } }, required: ['id'] },
    output: { schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] }, render: (a, v) => TEXT(v.ok ? 'Link removed.' : 'Not removed: ' + v.error) },
    async execute (args) { return links.remove(args) },
  }
  return [testTool, saveTool, listTool, removeTool]
}

const SAY = {
  keep: { en: 'Keep the table « ', fr: 'Garder la table « ' },
  with: { en: ' » in step with ', fr: ' » à jour avec ' },
  every: { en: ': read every ', fr: ' : lecture toutes les ' },
  rows: { en: ' s, new and changed rows written. ', fr: ' s, lignes nouvelles et modifiées écrites. ' },
  none: { en: 'Nothing is sent back.', fr: 'Rien n’est renvoyé.' },
  when: { en: 'When ', fr: 'Quand ' },
  becomes: { en: ' becomes ', fr: ' passe à ' },
  called: { en: ' is called.', fr: ' est appelé.' },
}

/** The card of live_link_save: what will be read, how often, and what will be called back. */
export function linkGate (service, exec) {
  if (!plain(exec) || exec.name !== 'live_link_save') return null
  const a = plain(exec.arguments) ? exec.arguments : {}
  let table = String(a.object || '?')
  try { const r = service.byId(a.db); if (r.ok) { const o = r.db.objects().find((x) => x.key === a.object); if (o) table = (plain(o.label) ? o.label.fr || o.label.en : o.label) || o.key } } catch (e) { /* the card names the key */ }
  const app = String(a.label || a.app || '?')
  const every = Number(a.every) > 0 ? Math.round(Number(a.every)) : 60
  const backs = Array.isArray(a.back) ? a.back.filter(plain) : []
  const say = (l) => SAY.keep[l] + table + SAY.with[l] + app + SAY.every[l] + every + SAY.rows[l] + (backs.length === 0 ? SAY.none[l] : backs.map((b) => SAY.when[l] + b.field + SAY.becomes[l] + b.to + ', ' + b.tool + SAY.called[l]).join(' '))
  const en = say('en')
  const fr = say('fr')
  return { kind: 'ask', reason: en, displayReason: { en, fr } }
}
