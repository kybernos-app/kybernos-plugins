import { AUDIO_RATE, sampleAt, TICKS, validateProject } from './model.mjs'

// Declarative input for both preview and export. Uncovered intervals are black
// or silent. Time is half-open; neither a playback device nor UI state is read.
export function playbackPlan (project) {
  validateProject(project)
  const tracks = new Map(project.tracks.map(t => [t.id, t]))
  const assets = new Map(project.assets.map(a => [a.id, a]))
  const picture = []
  const audio = []
  let duration = 0
  for (const clip of [...project.clips].sort((a, b) => a.start - b.start)) {
    const { id, trackId, assetId, start, offset, fadeIn, fadeOut } = clip
    const end = start + clip.duration
    duration = Math.max(duration, end)
    const track = tracks.get(trackId)
    const event = { id, trackId, assetId, start, end, offset }
    if (track.kind === 'video') {
      picture.push({ ...event, kind: assets.get(assetId).kind })
    } else {
      // Round the source-to-timeline displacement once. It is invariant across
      // splits, unlike rounding each new source offset independently.
      const startSample = sampleAt(start)
      const sourceSample = startSample + Math.round((offset - start) * AUDIO_RATE / TICKS)
      audio.push({ ...event, gain: track.muted ? 0 : track.gain * clip.gain,
        startSample, endSample: sampleAt(end), sourceSample,
        fadeInEnd: sampleAt(start + fadeIn), fadeOutStart: sampleAt(end - fadeOut) })
    }
  }
  return { ticksPerSecond: TICKS, sampleRate: AUDIO_RATE, fps: { ...project.fps }, duration, picture, audio }
}
