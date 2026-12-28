import assert from 'node:assert/strict'
import { createChatRouting } from './chat.mjs'

const pool = ['a/org/one', 'a/two', 'b/three'].map((cle, index) => ({
  cle, route: cle[0], id: cle.slice(2), nom: cle, prix: 0.1, scores: { generic: 95 - index }, vitesse: 100, media: null
}))
const member = { team: 'desk', role: 'writer' }
const me = 'desk/writer'
const options = { member, sig: { field: 'generic', level: 'draft', style: 'direct' } }
let policy = { providers: { a: ['other/writer'] }, models: { 'a/org/one': [me] } }
const host = { reglagesBruts: () => ({}), catalogue: async () => pool, log () {}, now: Date.now }
const router = createChatRouting({ ...host, agentAccess: async () => policy })
const decide = (opts = options) => router.decide('Hello', opts)
const keys = result => result.cat.map(m => m.cle)
const restricted = await decide()
assert.deepEqual(keys(restricted), ['b/three'])
assert.equal(restricted.vue.pick, 'b/three')
assert.deepEqual(restricted.vue.chain, ['b/three'])
policy = { providers: { a: [me] }, models: { 'a/org/one': [], 'b/three': ['other/writer'] } }
assert.deepEqual(keys(await decide()), ['a/two'])
assert.deepEqual(keys(await decide({ ...options, member: null })), pool.map(m => m.cle))
policy = { providers: { a: [], b: [] }, models: {} }
assert.equal((await decide()).vue.pick, null)
assert.deepEqual(keys(await decide({ ...options, media: { extra: [pool[0]] } })), [])
policy = null
assert.deepEqual(keys(await decide()), [])
assert.deepEqual(keys(await createChatRouting(host).decide('Hello', options)), pool.map(m => m.cle))
console.log('Agent routing: provider inheritance, model restrictions, fallback, empty pool and compatibility passed')
