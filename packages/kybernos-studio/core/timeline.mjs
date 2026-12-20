import { check, fields, id, ticks, validateProject } from './model.mjs'

const track = (id, kind) => ({ id, kind, locked: false, gain: 1, muted: false })

export function createProject ({ id, title, fps = { num: 24, den: 1 }, assets = [] }) {
  return validateProject({ version: 1, id, title, fps: structuredClone(fps), assets: structuredClone(assets),
    tracks: [track('v1', 'video'), track('a1', 'audio')], clips: [] })
}

// Only this set can enter an assistant preview. This module has no storage or approval rights.
const edits = new Map(Object.entries({
  'clip.place': ['trackId', 'assetId', 'start', 'offset', 'duration'],
  'clip.move': ['start'],
  'clip.trim': ['start', 'duration'],
  'clip.split': ['at', 'rightId'],
  'clip.lift': [],
  'clip.link': ['otherId'],
  'clip.unlink': [],
  'track.gain': ['gain'],
  'track.mute': ['muted'],
  'clip.gain': ['gain'],
  'clip.fade': ['fadeIn', 'fadeOut']
}))
const manual = new Map(Object.entries({
  'project.rename': ['title'], 'track.addAudio': [], 'track.removeEmpty': [], 'track.lock': ['locked']
}))
export const proposalTypes = Object.freeze([...edits.keys()])

function cut (project, c, at, rightId, linkedId) {
  const length = at - c.start
  check(length > 0 && length < c.duration, 'invalid_cut')
  // Splitting inside a ramp cannot preserve its curve with the v1 fade model.
  check(length >= c.fadeIn && c.duration - length >= c.fadeOut, 'cut_in_fade')
  project.clips.push({ ...c, id: id(rightId), start: at, offset: c.offset + length,
    duration: c.duration - length, linkedId, fadeIn: 0 })
  c.duration = length
  c.fadeOut = 0
}

function edit (p, cmd, preview) {
  const type = cmd?.type
  const args = edits.get(type) ?? (preview ? undefined : manual.get(type))
  check(args, 'unsupported_command')
  const extra = type === 'clip.split' && Object.hasOwn(cmd, 'peerRightId') ? ['peerRightId'] : []
  fields(cmd, ['type', 'id', ...args, ...extra])
  const key = id(cmd.id)
  function writable (trackId) {
    const t = p.tracks.find(t => t.id === trackId)
    check(t, 'missing_track')
    check(!t.locked || type === 'track.lock', 'locked')
    return t
  }
  function clip (clipId) {
    const c = p.clips.find(c => c.id === clipId)
    check(c, 'missing_clip')
    writable(c.trackId)
    return c
  }
  if (type === 'project.rename') {
    check(key === p.id, 'wrong_project')
    p.title = cmd.title
  } else if (type === 'track.addAudio') {
    p.tracks.push(track(key, 'audio'))
  } else if (type.startsWith('track.')) {
    const t = writable(key)
    if (type === 'track.lock') t.locked = cmd.locked
    else {
      check(t.kind === 'audio', 'not_audio')
      if (type === 'track.removeEmpty') {
        check(!p.clips.some(c => c.trackId === key), 'track_in_use')
        p.tracks.splice(p.tracks.indexOf(t), 1)
      } else if (type === 'track.gain') t.gain = cmd.gain
      else if (type === 'track.mute') t.muted = cmd.muted
    }
  } else if (type === 'clip.place') {
    writable(cmd.trackId)
    const { trackId, assetId, start, offset, duration } = cmd
    p.clips.push({ id: key, trackId, assetId, start, offset, duration, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 })
  } else {
    const c = clip(key)
    if (type === 'clip.gain' || type === 'clip.fade') {
      check(writable(c.trackId).kind === 'audio', 'not_audio')
      if (type === 'clip.gain') c.gain = cmd.gain
      else { c.fadeIn = cmd.fadeIn; c.fadeOut = cmd.fadeOut }
      return
    }
    const peer = c.linkedId === null ? null : clip(c.linkedId)
    const group = peer ? [c, peer] : [c]
    switch (type) {
      case 'clip.link': {
        const other = clip(cmd.otherId)
        check(!peer && !other.linkedId, 'already_linked')
        c.linkedId = other.id
        other.linkedId = c.id
        break
      }
      case 'clip.unlink':
        check(peer, 'not_linked')
        c.linkedId = peer.linkedId = null
        break
      case 'clip.lift':
        p.clips = p.clips.filter(item => !group.includes(item))
        break
      case 'clip.trim':
      case 'clip.move':
        for (const item of group) {
          if (type === 'clip.trim') {
            item.offset += ticks(cmd.start) - item.start
            item.duration = cmd.duration
          }
          item.start = cmd.start
        }
        break
      case 'clip.split':
        check(Boolean(peer) === Boolean(extra.length), 'invalid_split_ids')
        cut(p, c, ticks(cmd.at), cmd.rightId, peer ? cmd.peerRightId : null)
        if (peer) cut(p, peer, cmd.at, cmd.peerRightId, cmd.rightId)
        break
      default: check(false, 'unsupported_command')
    }
  }
}

function evaluate (state, commands, preview) {
  check(Array.isArray(commands) && commands.length > 0 && commands.length <= 20, 'batch_size')
  const next = structuredClone(validateProject(state))
  for (const cmd of commands) {
    edit(next, cmd, preview)
    validateProject(next)
  }
  return next
}

export const applyEdits = (state, commands) => evaluate(state, commands, false)
export const previewEdits = (state, commands) => evaluate(state, commands, true)
