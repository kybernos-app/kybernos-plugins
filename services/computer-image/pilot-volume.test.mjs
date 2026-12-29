// pilot-volume.mjs: `validPilotMount(mountInfoString)` reads the TEXT of /proc/self/mountinfo (as the pilot guest sees it on Scaleway)
// and tells whether the boot volume really is the one the guest was promised: one root `/` and one `/data` on a distinct block
// device, ext4 from /dev/vd[a-z], the filesystem root `/`, mount and superblock read-write, and nothing mounted below `/data`.
//
// No Linux and no mount happens here: every case below is a fixture line in the mountinfo grammar
//   id parent major:minor root mountpoint options optional-fields - fstype source super-options
// What is proven is the decision on that text, NOT that a guest on Scaleway actually produces such a table (that is measured on
// the pilot machine itself).
import test from 'node:test'
import assert from 'node:assert/strict'
import { validPilotMount } from './pilot-volume.mjs'

// One mountinfo line; `optional` is the space-separated optional field (shared:1 master:2 ...), empty when there is none.
const line = (fields = {}) => {
  const {
    id = 1,
    parent = 0,
    dev = '8:1',
    root = '/',
    point = '/',
    opts = 'rw,relatime',
    optional = '',
    fstype = 'ext4',
    source = '/dev/vda1',
    super: superOpts = 'rw',
  } = fields
  return [id, parent, dev, root, point, opts, optional, '-', fstype, source, superOpts].filter((f) => f !== '').join(' ')
}

const ROOT = { id: 1, parent: 0, dev: '8:1', root: '/', point: '/', opts: 'rw,relatime', fstype: 'ext4', source: '/dev/vda1', super: 'rw' }
const DATA = { id: 2, parent: 1, dev: '254:2', root: '/', point: '/data', opts: 'rw,relatime', fstype: 'ext4', source: '/dev/vdb', super: 'rw' }
const table = (...lines) => lines.map((l) => (typeof l === 'string' ? l : line(l))).join('\n') + '\n'

test('valid: one root / and one distinct /data ext4 from /dev/vdb, rw on both sides', () => {
  assert.equal(validPilotMount(table(ROOT, DATA)), true)
})

test('valid: any /dev/vd[a-z] block device, optional fields and unrelated mounts are accepted', () => {
  const mounts = table(
    ROOT,
    { id: 10, parent: 1, dev: '0:5', root: '/', point: '/proc', opts: 'rw,nosuid,nodev,noexec,relatime', fstype: 'proc', source: 'proc', super: 'rw' },
    { id: 11, parent: 1, dev: '0:6', root: '/', point: '/tmp', opts: 'rw,nosuid,nodev', fstype: 'tmpfs', source: 'tmpfs', super: 'rw' },
    { id: 12, parent: 1, dev: '254:3', root: '/', point: '/data2', opts: 'rw,relatime', fstype: 'ext4', source: '/dev/vdz', super: 'rw' },
    { ...DATA, id: 13, optional: 'shared:1 master:2 propagate_from:3', dev: '254:4', source: '/dev/vdd' },
  )
  assert.equal(validPilotMount(mounts), true)
})

test('missing: no /data mount at all', () => {
  assert.equal(validPilotMount(table(ROOT, { id: 3, parent: 1, dev: '0:6', point: '/tmp', fstype: 'tmpfs', source: 'tmpfs' })), false)
})

test('missing: empty / null input is refused', () => {
  assert.equal(validPilotMount(''), false)
  assert.equal(validPilotMount(null), false)
  assert.equal(validPilotMount(undefined), false)
})

test('missing root: no / mount', () => {
  assert.equal(validPilotMount(table(DATA)), false)
})

test('duplicate: two /data lines', () => {
  assert.equal(validPilotMount(table(ROOT, DATA, { ...DATA, id: 4, dev: '254:3', source: '/dev/vdc' })), false)
})

test('duplicate: two root / lines', () => {
  assert.equal(validPilotMount(table(ROOT, { ...ROOT, id: 5, dev: '8:2', source: '/dev/vda2' }, DATA)), false)
})

test('same device: /data shares major:minor with root', () => {
  assert.equal(validPilotMount(table(ROOT, { ...DATA, dev: ROOT.dev })), false)
})

test('read-only mount: /data options say ro', () => {
  assert.equal(validPilotMount(table(ROOT, { ...DATA, opts: 'ro,relatime' })), false)
})

test('read-only superblock: /data super options say ro', () => {
  assert.equal(validPilotMount(table(ROOT, { ...DATA, super: 'ro' })), false)
})

test('read-only system root does not invalidate a separate writable volume', () => {
  assert.equal(validPilotMount(table({ ...ROOT, opts: 'ro,relatime' }, DATA)), true)
  assert.equal(validPilotMount(table({ ...ROOT, super: 'ro' }, DATA)), true)
})

test('tmpfs: /data is not ext4 on a block device', () => {
  assert.equal(validPilotMount(table(ROOT, { ...DATA, fstype: 'tmpfs', source: 'tmpfs' })), false)
  // even with an ext4-looking source, a non-ext4 filesystem is refused
  assert.equal(validPilotMount(table(ROOT, { ...DATA, fstype: 'xfs', source: '/dev/vdb' })), false)
})

test('source: /data must come from /dev/vd[a-z], not another disk or a network/loop source', () => {
  assert.equal(validPilotMount(table(ROOT, { ...DATA, source: '/dev/sdb' })), false)
  assert.equal(validPilotMount(table(ROOT, { ...DATA, source: '/dev/vdb1' })), false)
  assert.equal(validPilotMount(table(ROOT, { ...DATA, source: 'server:/export' })), false)
})

test('nested: anything mounted below /data refuses the whole table', () => {
  const nested = { id: 20, parent: 2, dev: '254:2', root: '/work', point: '/data/work', opts: 'rw,relatime', fstype: 'ext4', source: '/dev/vdb', super: 'rw' }
  assert.equal(validPilotMount(table(ROOT, DATA, nested)), false)
  const nestedTmpfs = { id: 21, parent: 2, dev: '0:9', root: '/', point: '/data/dsh/tmp', opts: 'rw', fstype: 'tmpfs', source: 'tmpfs', super: 'rw' }
  assert.equal(validPilotMount(table(ROOT, DATA, nestedTmpfs)), false)
})

test('bind subdir: /data mounted from a subdirectory of its filesystem (root not /)', () => {
  assert.equal(validPilotMount(table(ROOT, { ...DATA, root: '/srv/data' })), false)
})
