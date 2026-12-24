// Kaby makes a sound: `create_audio` reads a text aloud (a voice) or writes a piece of music, saves it in the working folder and says what it cost. The third of kyby-image.mjs and
// kyby-video.mjs. Its models run on a GPU of the workspace (gpu-media.mjs); the voices Kybernos Cloud lists have no route on the server yet, so they are told as such and never used.
// Pure: the models, the GPU, the folder and the disk are given by `deps`.
import { basename, isAbsolute, join, relative, resolve } from 'node:path'
import { dataLine } from './kyby-identity.mjs'
import { slugOf } from './kyby-image.mjs'
import { cloudCreations, gpuCreations, gpuQuestion, pickCreation } from './creations.mjs'
import { sayGpuRefusal } from './gpu-media.mjs'

export const TOOL = 'create_audio'
export const MAX_TEXT = 4000
export const DEFAULT_FOLDER = 'audio'
export const DEFAULT_SECONDS = 30
export const LANGUAGES = ['en', 'fr', 'de', 'es', 'it', 'pt', 'ru', 'ja', 'ko', 'zh', 'hi']
/** The shortest and longest piece of each family of music models (the gateway's own limits): checked here so that a GPU is not started for a refusal. */
const MUSIC_SECONDS = [[/^stable-audio/u, 1, 47], [/^ace-/u, 10, 600], [/^minimax/u, 1, 240]]
export const secondsOf = (model) => { const r = MUSIC_SECONDS.find(([re]) => re.test(model)); return r === undefined ? [1, 47] : [r[1], r[2]] }

export const DESCRIPTION = 'Makes a sound and saves it as a file in the working folder: "voice" reads a text aloud (a voice-over, a message, an announcement), "music" writes a piece from a description '
  + '(a jingle, a background track, a song with lyrics). Use it for EVERY request for a voice-over or music instead of looking for another generator or writing code. For a voice, "prompt" is the exact text to '
  + 'say, in its own language; for music it describes the style, mood and instruments. It runs on a GPU billed by the second, which may take a few minutes to start. Leave "model" out unless the person named '
  + 'one. The answer gives the file path; say it in one line, and hand the file over with deliver_files. If it says no model can be used or the balance is too low, say so in one line and stop. '
  + 'Never imitate the voice of a real person.'

export const PARAMETERS = {
  kind: { type: 'string', enum: ['voice', 'music'], description: '"voice" reads the text aloud, "music" composes from the description.' },
  prompt: { type: 'string', description: 'The text to say, or what the music sounds like. Up to ' + MAX_TEXT + ' characters.' },
  language: { type: 'string', description: 'For a voice, the language of the text: ' + LANGUAGES.join(', ') + '.' },
  voice: { type: 'string', description: 'For a voice, one of the model\'s own voices. Leave it out for the usual one.' },
  seconds: { type: 'integer', description: 'For music, how long (default ' + DEFAULT_SECONDS + ').' },
  lyrics: { type: 'string', description: 'For music, the words to sing. Leave it out for an instrumental.' },
  model: { type: 'string', description: 'An audio model\'s id, only when the person named one.' },
  name: { type: 'string', description: 'A short name for the file (letters and digits). Default: the first words of the prompt.' },
  folder: { type: 'string', description: 'A folder of the working folder to put the file in (default "' + DEFAULT_FOLDER + '"). Relative only.' }
}

const fail = (text) => ({ ok: false, text })

/** The kind of sound a run of bytes is, by its first bytes: `{ ext, mime }` or null. */
export const audioKind = (b) => {
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE') return { ext: 'wav', mime: 'audio/wav' }
  if (b.length >= 4 && b.toString('latin1', 0, 4) === 'OggS') return { ext: 'ogg', mime: 'audio/ogg' }
  if (b.length >= 4 && b.toString('latin1', 0, 4) === 'fLaC') return { ext: 'flac', mime: 'audio/flac' }
  if (b.length >= 3 && (b.toString('latin1', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0))) return { ext: 'mp3', mime: 'audio/mpeg' }
  return null
}

/**
 * The tool. deps: `models()` and `gpuOffer()` → `{ status, body }`, `gpuRun(task, signal)` (gpu-media.mjs), `settings()`, `confirmPaid(exec, tool, en, fr)`, `workingFolder(exec)`,
 * `io` `{ mkdir, writeFile }`, `now()` and `keep(file, exec)` (optional).
 */
export function audioTool (deps) {
  const now = typeof deps.now === 'function' ? deps.now : () => new Date()
  return {
    name: TOOL,
    description: DESCRIPTION,
    parameters: { type: 'object', additionalProperties: false, properties: PARAMETERS, required: ['kind', 'prompt'] },
    output: {
      schema: { type: 'object', additionalProperties: true, properties: { ok: { type: 'boolean' }, text: { type: 'string' } }, required: ['ok', 'text'] },
      render: (args, v) => [{ type: 'text', text: String(v.text) }]
    },
    async execute (args, exec) {
      const a = args !== null && typeof args === 'object' ? args : {}
      if (a.kind !== 'voice' && a.kind !== 'music') return fail('"kind" is "voice" or "music".')
      const music = a.kind === 'music'
      const prompt = typeof a.prompt === 'string' ? a.prompt.trim() : ''
      if (prompt === '') return fail(music ? 'Say what the music sounds like: "prompt" is empty.' : 'Give the text to say: "prompt" is empty.')
      if (prompt.length > MAX_TEXT) return fail('The prompt is longer than ' + MAX_TEXT + ' characters: shorten it, or make it in several parts.')
      const seconds = a.seconds === undefined || a.seconds === null ? DEFAULT_SECONDS : a.seconds
      if (music && (!Number.isInteger(seconds) || seconds < 1)) return fail('"seconds" is a whole number.')
      const lyrics = typeof a.lyrics === 'string' ? a.lyrics.trim() : ''
      if (lyrics.length > MAX_TEXT) return fail('The lyrics are longer than ' + MAX_TEXT + ' characters.')
      const language = typeof a.language === 'string' ? a.language.trim().toLowerCase().slice(0, 2) : ''
      if (!music && language !== '' && !LANGUAGES.includes(language)) return fail('"language" is one of ' + LANGUAGES.join(', ') + '.')
      const voice = typeof a.voice === 'string' ? a.voice.trim() : ''
      if (voice.length > 40) return fail('That voice name is too long.')
      const folderGiven = typeof a.folder === 'string' && a.folder.trim() !== '' ? a.folder.trim() : DEFAULT_FOLDER
      const cwd = await Promise.resolve(deps.workingFolder(exec)).catch(() => '')
      if (typeof cwd !== 'string' || cwd === '') return fail('There is no working folder to put the sound in.')
      const dir = resolve(cwd, folderGiven)
      const rel = relative(cwd, dir)
      if (isAbsolute(folderGiven) || rel.startsWith('..') || isAbsolute(rel)) return fail('The sound goes inside the working folder: give a relative folder, or none.')

      const read = async (f) => { try { const r = await f(); return r?.status === 200 ? r.body : null } catch (e) { return null } }
      const [catalogue, offer] = await Promise.all([read(deps.models), read(deps.gpuOffer)])
      if (catalogue === null && offer === null) return fail('The audio models could not be read right now. Say so in one line.')
      const chosen = await pickCreation({
        kind: 'audio', capability: music ? 'music' : 'audio', asked: typeof a.model === 'string' ? a.model.trim() : '',
        cloud: cloudCreations(catalogue, 'audio'), gpu: gpuCreations(offer, 'audio'), settings: deps.settings(), line: (m) => dataLine(m.id, 60)
      })
      if (chosen.error !== undefined) return fail(chosen.error)
      const m = chosen.entry
      if (music) {
        const [min, max] = secondsOf(m.model)
        if (seconds < min || seconds > max) return fail(dataLine(m.name, 60) + ' makes pieces of ' + min + ' to ' + max + ' seconds. Nothing was made: ask for another length or another model.')
      }

      const [en, fr] = gpuQuestion(m, music ? seconds + ' s of music' : 'A voice for ' + prompt.length + ' characters', music ? seconds + ' s de musique' : 'Une voix pour ' + prompt.length + ' caractères')
      let yes = false
      try { yes = await deps.confirmPaid(exec, TOOL, en, fr) } catch (e) { yes = false }
      if (yes !== true || exec?.signal?.aborted) return fail('The person did not allow this sound. Nothing was sent and nothing was charged. Do not retry.')

      const made = await deps.gpuRun({
        capability: m.capability, model: m.model, ...(m.instance !== undefined ? { instance: m.instance } : {}),
        body: music ? { prompt, seconds, ...(lyrics !== '' ? { lyrics } : {}) } : { input: prompt, ...(voice !== '' ? { voice } : {}), ...(language !== '' ? { language } : {}) }
      }, exec?.signal)
      if (made.ok !== true) return fail(sayGpuRefusal(made))
      const kind = audioKind(made.bytes)
      if (kind === null) return fail('The GPU answered, but with no sound that could be read. Its time may be billed. Say so in one line.')

      const stem = slugOf(a.name) || slugOf(prompt.split(/\s+/u).slice(0, 5).join(' ')) || a.kind
      const stamp = now().toISOString().replace(/[-:]/gu, '').replace(/\.\d+Z$/u, '').replace('T', '-')
      const file = join(dir, stem + '-' + stamp + '.' + kind.ext)
      try { await deps.io.mkdir(dir); await deps.io.writeFile(file, made.bytes) } catch (e) { return fail('The sound was made (and paid) but could not be written in the working folder. Say so in one line.') }
      let link = null
      if (typeof deps.keep === 'function') { try { link = await deps.keep({ name: basename(file), mime: kind.mime, bytes: made.bytes, title: dataLine(prompt, 80) }, exec) } catch (e) { link = null } }
      return { ok: true, text: [
        'Made ' + (music ? 'a ' + seconds + '-second piece of music' : 'a voice') + ' with ' + dataLine(m.id, 160) + (made.seconds !== null ? ', ' + made.seconds + ' s of GPU' : '') + ':',
        '- ' + relative(cwd, file) + (typeof link?.link === 'string' ? ' — private link for the person, valid one hour: ' + link.link : ''),
        ...(chosen.note !== undefined ? [chosen.note] : []),
        'Hand the file over with deliver_files. If it is published, tell the person to say it was made with AI.'
      ].join('\n') }
    }
  }
}

/** What a person reads when a gate asks about this tool. */
export const audioShown = (args) => {
  const a = args !== null && typeof args === 'object' ? args : {}
  return (a.kind === 'music' ? 'Make music: ' : 'Make a voice say: ') + dataLine(a.prompt, 120)
}
