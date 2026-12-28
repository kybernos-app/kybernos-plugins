// Only this module builds provider requests. Never accept a plan, URL, command or cleanup target from a tool call.
import { guestScript } from './enterprise-guest.mjs'

export const origin = 'https://api.scaleway.com'
export const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)
const zone = 'fr-par-1'
const base = `/instance/v1/zones/${zone}`
const size = 40_000_000_000
const empty = list => Array.isArray(list) && list.length === 0
const keys = (value, ...names) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === names.length && names.every(k => Object.hasOwn(value, k))
const requireMatch = condition => { if (!condition) throw new Error('Unexpected trial state') }

export async function lifecycle ({ project, image, run, send, record, wait }) {
  const script = guestScript(run)
  const name = `kaby-trial-${run}`
  const disk = { name: `${name}-root`, volume_type: 'l_ssd', size }
  const group = {
    name, project, tags: [name], project_default: false, stateful: true,
    inbound_default_policy: 'drop', outbound_default_policy: 'drop', enable_default_security: true
  }
  const matches = (obj, expected) => Object.entries(expected).every(([k, v]) => obj?.[k] === v)
  function owned (obj) {
    requireMatch(uuid(obj?.id) && matches(obj, { zone, project, name }) && Array.isArray(obj.tags) && obj.tags.length === 1 && obj.tags[0] === name)
  }
  let sg, server, volume, creating = false, verified = false, cleaning = false
  let phase = 'preflight'
  async function request (method, path, statuses, body) {
    const r = await send(method, path, body, cleaning)
    requireMatch(!r.redirect && r.truncated === false && statuses.includes(r.status))
    return r
  }
  async function get (path, optional = false) {
    const r = await request('GET', path, optional ? [200, 404] : [200])
    if (r.status === 404) return null
    const data = JSON.parse(r.body)
    requireMatch(data && typeof data === 'object')
    return data
  }
  function checkGroup (obj, attached) {
    owned(obj)
    requireMatch((!sg || obj.id === sg) && obj.project_default === false && obj.organization_default === false && obj.state === 'available' &&
      obj.stateful === true && obj.inbound_default_policy === 'drop' && obj.outbound_default_policy === 'drop' && obj.enable_default_security === true)
    requireMatch(attached ? Array.isArray(obj.servers) && obj.servers.length === 1 && obj.servers[0].id === server : empty(obj.servers))
  }
  function checkServer (obj) {
    owned(obj)
    requireMatch((!server || obj.id === server) && obj.image?.id === image && obj.security_group?.id === sg && obj.commercial_type === 'DEV1-L' &&
      obj.protected === false && obj.dynamic_ip_required === false && obj.public_ip == null && empty(obj.public_ips) && empty(obj.private_nics) &&
      empty(obj.filesystems) && obj.placement_group == null && keys(obj.volumes, '0'))
    const root = obj.volumes[0]
    requireMatch(uuid(root?.id) && (!volume || root.id === volume) && matches(root, { ...disk, project }) && root.server?.id === obj.id)
    return obj.state
  }
  const groupPath = () => `${base}/security_groups/${sg}`
  const serverPath = () => `${base}/servers/${server}`
  async function stopped () {
    checkGroup((await get(groupPath())).security_group, true)
    requireMatch(checkServer((await get(serverPath())).server) === 'stopped')
  }
  async function provision () {
    const account = await get(`/account/v3/projects/${project}`)
    requireMatch(account.id === project && account.status === 'active')
    const snapshot = (await get(`${base}/images/${image}`)).image
    requireMatch(matches(snapshot, { id: image, project, zone, public: false, arch: 'x86_64', state: 'available' }) &&
      keys(snapshot.extra_volumes) && snapshot.root_volume?.volume_type === 'l_ssd' && Number.isSafeInteger(snapshot.root_volume.size) &&
      snapshot.root_volume.size > 0 && snapshot.root_volume.size <= size)

    phase = 'firewall'
    creating = true // Until a complete, verified 201, never guess whether a create committed.
    const firewall = JSON.parse((await request('POST', `${base}/security_groups`, [201], group)).body).security_group
    checkGroup(firewall, false)
    sg = firewall.id
    creating = false
    await record({ sg })
    checkGroup((await get(groupPath())).security_group, false)

    phase = 'server'
    creating = true
    const machine = JSON.parse((await request('POST', `${base}/servers`, [201], {
      project, name, image, tags: [name], commercial_type: 'DEV1-L', protected: false, security_group: sg,
      dynamic_ip_required: false, public_ips: [], volumes: { 0: disk }
    })).body).server
    requireMatch(checkServer(machine) === 'stopped')
    server = machine.id
    volume = machine.volumes[0].id
    creating = false
    await record({ server, volume })

    phase = 'install'
    await stopped()
    await request('PATCH', `${serverPath()}/user_data/cloud-init`, [200, 204], script)
    await stopped()
    await request('POST', `${serverPath()}/action`, [200, 202], { action: 'poweron' })
    phase = 'verify'
    for (let i = 0; i < 720; i++) {
      await wait(10_000, false)
      const marker = await request('GET', `${serverPath()}/user_data/kybernos-result`, [200, 404])
      if (marker.status === 404) continue
      requireMatch(marker.body === `${run}:ready` && checkServer((await get(serverPath())).server) === 'running')
      verified = true
      return
    }
  }

  async function remove (path) {
    await request('DELETE', path, [204])
    await request('GET', path, [404])
  }
  async function removeMachine () {
    const path = serverPath()
    let issued = false
    for (let i = 0; i < 60; i++) {
      const current = await get(path, true)
      if (!current) return
      const state = checkServer(current.server)
      if (!issued && state === 'stopped') return remove(path)
      if (!issued && state === 'running') {
        await request('POST', `${path}/action`, [200, 202], { action: 'terminate' })
        issued = true
      }
      await wait(3000, true)
    }
    throw new Error('Removal not confirmed')
  }
  async function cleanup () {
    if (server) {
      await removeMachine()
      const path = `${base}/volumes/${volume}`
      const remaining = await get(path, true)
      if (remaining) {
        requireMatch(matches(remaining.volume, { ...disk, id: volume, project, zone, server: null, state: 'available' }))
        await remove(path)
      }
    }
    if (sg) {
      const remaining = await get(groupPath(), true)
      if (remaining) {
        checkGroup(remaining.security_group, false)
        await remove(groupPath())
      }
    }
  }
  let clean = false
  try { await provision() } catch { /* Never return provider errors or response bodies. */ } finally {
    cleaning = true
    try { await cleanup(); clean = !creating } catch { /* Keep the recovery lock. */ }
  }
  return { clean, verified, phase }
}
