// The seam that gives a running member « <team>-<role> » the name and the portrait of AI Agents (read by the Team chat tab).   node packages/kybernos-plugin/test-agent-teams-member.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const cut = (from, to) => { const a = source.indexOf(from); const b = source.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return source.slice(a, b) }
const box = { kbApiBase: () => '/kybernos', reloads: 0, encodeURIComponent }
vm.runInNewContext('let kbStoreReload = () => { reloads += 1 }\n' + cut('const kbMemberAvatarUrl =', '// Description physique') + cut('let kbAgentTeamsNow = []', 'try { globalThis[Symbol.for(') + '\nfill = kbAgentTeamsFill; seam = kbAgentTeamsSeam', box)
assert.equal(box.seam.member('sales-closer'), null)
box.fill({ roots: [{ id: 'home', kybers: [
  { id: 'sales', roles: [{ id: 'closer', name: 'Clara' }, { id: 'writer' }], ui: { members: { closer: { avatar: '.kyber-avatars/x', avatarAt: '2026' } } } },
  { id: 'sales-eu', roles: [{ id: 'closer', name: 'Uwe' }] }
] }] })
const plain = (v) => JSON.parse(JSON.stringify(v))
assert.deepEqual(plain(box.seam.member('sales-closer')), { team: 'sales', role: 'closer', name: 'Clara', portrait: '/kybernos/member-avatar?rootId=home&kyberId=sales&memberId=closer&v=2026' })
assert.deepEqual(plain(box.seam.member('sales-writer')), { team: 'sales', role: 'writer', name: 'writer', portrait: null })
assert.equal(box.seam.member('sales-eu-closer').name, 'Uwe', 'the longest team id wins')
for (const no of ['ines', 'sales-nobody', 'sales', '', undefined]) assert.equal(box.seam.member(no), null)
box.seam.refresh()
assert.equal(box.reloads, 1)
console.log('ok — a running member has the name and the portrait of its role')
