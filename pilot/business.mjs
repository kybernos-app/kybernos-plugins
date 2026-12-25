// One trusted business data service per space. No DSH, agent, dynamic tools, network or job executor.
// This pipe is private to the gateway. Never accept principals from public HTTP input.
import { createInterface } from 'node:readline'
import { createData } from './data.mjs'

const space = process.argv[2]
const p = process.permission
if (!space || !p || process.stdin.isTTY || process.stdout.isTTY ||
    ['child','worker','addons','net','ffi','inspector'].some(scope => p.has(scope)) ||
    p.has('fs.write') || p.has('fs.read')) throw Error('Restricted service required')
const db = createData(process.cwd())
const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj,k))
const deny = { status: 403 }
function handle({principal, source, request}) {
  if (!exact(principal,['id','role','space']) || principal.space !== space ||
      typeof principal.id !== 'string' || !principal.id || !['owner','member'].includes(principal.role)) return deny
  if (!['person','assistant'].includes(source)) return deny
  // Assistant is a projection of the person's grants, never an elevation to owner.
  const role = principal.role === 'owner' && source === 'person' ? 'owner' : 'reader'
  const actor = {id:principal.id,role}
  if (exact(request,['action']) && request.action === 'projects.list') {
    const { projects, contacts } = db.snapshot(actor)
    return { status:200, projects:projects.map(({id,title,status,customer}) => ({id,title,status,
      customer:contacts.find(c=>c.id === customer) ?? null})) }
  }
  if (role === 'owner' && exact(request,['action','id','name']) && request.action === 'contacts.rename' &&
      typeof request.id === 'string' && typeof request.name === 'string' && request.name.length <= 80 &&
      db.snapshot(actor).contacts.some(c=>c.id === request.id)) {
    db.rename(actor, request.id, request.name)
    return {status:200}
  }
  return deny
}
const write = value => process.stdout.write(JSON.stringify(value)+'\n')
write({ready:true})
try {
  for await (const line of createInterface({input:process.stdin})) {
    try { write(line.length <= 4096 ? handle(JSON.parse(line)) : deny) } catch { write(deny) }
  }
} finally { db.close() }
