import test from 'node:test'
import { receiveMission, sendBack } from './runner.mjs'
import { testDirector } from '../../packages/kybernos-studio/test-director.mjs'

test('a Studio film returns only final assets and reopens for another approved mission', async () => {
  await testDirector({ receiveMission, sendBack })
})
