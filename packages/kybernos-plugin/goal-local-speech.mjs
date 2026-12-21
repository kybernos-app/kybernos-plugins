import childProcess from 'node:child_process'
import { accessSync, constants, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'

const fail = error => ({ ok: false, error })

function usable(path, mode) {
  try {
    if (!isAbsolute(path) || !statSync(path).isFile()) return false
    accessSync(path, mode)
    return true
  } catch { return false }
}

function localPaths() {
  const { KYBERNOS_WHISPER_CLI: override, KYBERNOS_WHISPER_MODEL: modelOverride } = process.env
  const candidates = override === undefined
    ? ['/opt/homebrew/bin/whisper-cli', '/usr/local/bin/whisper-cli', '/usr/bin/whisper-cli', join(homedir(), '.local/bin/whisper-cli')]
    : [override]
  const cli = candidates.find(path => usable(path, constants.X_OK))
  const model = modelOverride ?? join(homedir(), '.local/share/whisper-cpp/ggml-large-v3-turbo-q5_0.bin')
  return cli && usable(model, constants.R_OK) ? { cli, model } : null
}

export function goalSpeechAvailable() {
  return localPaths() !== null
}

// Require 100 ms of activity above ~-50 dBFS, excluding DC offset and isolated clicks.
function hasActivity(pcm) {
  let active = 0
  for (let start = 0; start + 640 <= pcm.length; start += 640) {
    let sum = 0, squares = 0
    for (let offset = start; offset < start + 640; offset += 2) {
      const sample = pcm.readInt16LE(offset)
      sum += sample
      squares += sample * sample
    }
    if (squares / 320 - (sum / 320) ** 2 > 100 ** 2 && ++active >= 5) return true
  }
  return false
}

function wav(pcm) {
  const data = Buffer.alloc(44 + pcm.length)
  data.write('RIFF', 0)
  data.writeUInt32LE(36 + pcm.length, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20) // PCM
  data.writeUInt16LE(1, 22) // mono
  data.writeUInt32LE(16000, 24)
  data.writeUInt32LE(32000, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(pcm.length, 40)
  pcm.copy(data, 44)
  return data
}

// The UI locale (lang) says nothing about the speaker. Never force it or translate.
export async function transcribeGoalAudio({ pcm, lang, signal }) {
  if (signal?.aborted || !Buffer.isBuffer(pcm) || pcm.length > 160000 || pcm.length % 2) return fail('analysis-unavailable')
  if (!hasActivity(pcm)) return fail('no-speech')
  const paths = localPaths()
  if (!paths) return fail('model-unavailable')
  try {
    return await new Promise(resolve => {
      // Stdin otherwise defaults to output basename '-', which suppresses live stdout.
      // Set a non-dash basename but enable NO file format (older CLIs write '-.txt' with -otxt).
      const args = ['-m', paths.model, '-l', 'auto', '-nt', '-np', '-sns', '-nf', '-of', 'stdout', '-f', '-']
      const stop = () => child.kill('SIGKILL')
      const child = childProcess.execFile(paths.cli, args, {
        shell: false, killSignal: 'SIGKILL', timeout: 20000, maxBuffer: 8192, encoding: 'utf8',
      }, (error, stdout) => {
        signal?.removeEventListener('abort', stop)
        if (error || signal?.aborted) return resolve(fail('analysis-unavailable'))
        const text = stdout.replace(/\s+/gu, ' ').trim()
        if (!/[\p{L}\p{N}]/u.test(text) || /^\[(?:blank_audio|silence|music|noise)\]$/i.test(text)) return resolve(fail('no-speech'))
        resolve({ ok: true, text })
      })
      signal?.addEventListener('abort', stop, { once: true })
      child.stdin.once('error', stop)
      child.stdin.end(wav(pcm))
    })
  } catch { return fail('analysis-unavailable') }
}
