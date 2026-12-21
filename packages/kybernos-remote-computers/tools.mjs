// The agent's side: the prompt section that says where the person wants the work done, and the tools. They work only on the server the
// person chose in the composer's « Run on » menu: no tool takes a server, so a model cannot pick one.
import { join, relative, sep } from 'node:path'
import { backFolder, blobOf, leftLine, pick, save } from './files.mjs'
import { LIMITS } from './runtime.mjs'

/** What each failure means for the agent, in a sentence it can repeat to the person. */
const SAY = {
  not_chosen: 'No remote computer is chosen. The person chooses one in the « Run on » menu under the message box; do the work on this machine or ask them.',
  no_key: 'The key of this server is missing. Ask the person to enter it again in Settings › Remote computers.',
  bad_key: 'The server refused the key. Ask the person to check it in Settings › Remote computers.',
  unreachable: 'The server does not answer. It may be off, or the person\'s VPN may be disconnected.',
  computer_unreachable: 'The computer started but cannot be reached from this machine: its network does not let Kybernos in.',
  computer_gone: 'The remote computer no longer exists (its time was over, or it was stopped). What was on it is lost; the next command starts a new one.',
  too_many_computers: 'Too many remote computers are running (' + LIMITS.computers + ' at most). Ask the person to stop one in Settings › Remote computers.',
  no_gpu: 'This server has no GPU to offer: E2B does not provide any.',
  no_sizes: 'This E2B account cannot choose the CPU and the memory. Ask the person to leave them empty in Settings › Remote computers, or to give an E2B template made with the size they need.',
  no_image: 'The server could not get the image set for it. Ask the person to check it in Settings › Remote computers.',
  too_big: 'The server does not have the CPU or the GPU asked for. Ask the person to lower them in Settings › Remote computers.',
  no_task: 'No such task on this chat\'s remote computer.',
  busy: 'The server is at its limit for now. Try later, or ask the person to stop a computer.',
  unavailable: 'The server cannot do this right now.',
  timeout: 'The server took too long to answer.', cut: 'The connection was cut.', stopped: 'The person stopped it.', missing: 'No such file on the remote computer.',
  no_folder: 'This chat has no folder, so files cannot travel.', bad_request: 'The call is incomplete.',
}
export const explain = (e) => {
  const code = e !== null && typeof e === 'object' && typeof e.code === 'string' ? e.code : ''
  const said = SAY[code] ?? 'The remote computer answered with an error.'
  return said + (typeof e.detail === 'string' && e.detail !== '' ? ' The server said: ' + e.detail : '') + (typeof e.task === 'string' ? ' The task ' + e.task + ' may still be running: look at it with computer_list.' : '')
}

const sizeOf = (server) => [server.cpu > 0 ? server.cpu + ' CPU' : '', server.memoryGb > 0 ? server.memoryGb + ' GB of memory' : '', server.gpu > 0 ? server.gpu + ' GPU' : ''].filter((x) => x !== '').join(', ')

export const promptText = (server) => {
  if (server === null) return ''
  const size = sizeOf(server)
  return [
    '## Where this work runs: the remote computer “' + server.name + '”',
    'The person chose a remote computer' + (size === '' ? '' : ' (' + size + ')') + ' in the composer: that is where they expect the work to run. Run commands, scripts and calculations there with computer_exec, even short ones, instead of this machine\'s shell.',
    'Use this machine only to look at or edit the files of this chat, for git, or when they ask for it. If the remote computer fails, say so and ask before doing the work here instead.',
    'It does not see this machine: send the files it needs with computer_write, and bring the results back with computer_read before you finish. Give them to the person from remote/, where they arrive: no copy elsewhere unless they named a place. Files left on it are lost when it stops.',
    'A long command keeps running there by itself: computer_exec then answers with a task id. Tell the person it is running, and look at it later with computer_list. Never start the same work again because an answer was late.',
    'It starts on the first command (this can take a minute) and stops by itself when idle.',
  ].join('\n')
}

const taskLine = (t) => t.task + ' · ' + (t.state === 'running' ? 'running for ' + t.seconds + ' s' : t.state === 'done' ? 'finished in ' + t.seconds + ' s, exit code ' + t.exitCode + (t.exitCode === 137 ? ' (killed, most often for lack of memory)' : '') : t.state === 'stopped' ? 'stopped' : 'lost (the computer ended it, often for lack of memory)')
const taskText = (t) => [
  'Task ' + taskLine(t) + '.',
  t.output !== undefined ? (t.cut ? '(only the end of the output)\n' : '') + (t.output.trim() === '' ? '(no output yet)' : t.output) : '',
  t.state === 'running' ? 'It keeps running on the remote computer. Look again with computer_list and this task id.' : '',
].filter((x) => x !== '').join('\n')

/** deps: `runtime`, `chatOf(exec)` → the chat's id, `folderOf(exec)` → its folder or null, `textResult(text)`. */
export const createTools = ({ runtime, chatOf, folderOf, textResult }) => {
  const tool = (name, description, properties, required, run) => ({
    name, description,
    parameters: { type: 'object', additionalProperties: false, properties, required },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { ok: { type: 'boolean' }, text: { type: 'string' } }, required: ['ok', 'text'] },
      render: (args, value) => textResult(value.text),
    },
    async execute (args, exec) {
      try { return { ok: true, text: await run(args !== null && typeof args === 'object' ? args : {}, exec) } } catch (e) {
        if (typeof (e && e.code) !== 'string') console.error('[kybernos-remote-computers] ' + name + ': ' + String((e && e.message) || e))
        return { ok: false, text: explain(e) }
      }
    },
  })
  const bad = () => { throw Object.assign(new Error('bad request'), { code: 'bad_request' }) }
  const signalOf = (exec) => (exec !== null && exec !== undefined ? exec.signal : undefined)
  const folder = async (exec) => { const dir = await folderOf(exec); if (dir === null) throw Object.assign(new Error('no folder'), { code: 'no_folder' }); return dir }
  const task = { type: 'string', description: 'A task id given by computer_exec.' }

  return [
    tool('computer_exec', 'Runs a shell command on the remote computer the person chose in « Run on » (started if needed), in its working folder. Waits for the end up to wait_s seconds; a longer command keeps running there and the answer gives its task id.', {
      command: { type: 'string', description: 'The command, or a whole script.' },
      wait_s: { type: 'number', description: 'How long to wait for the end, in seconds (' + LIMITS.waitDefaultS + ' by default, ' + LIMITS.waitMaxS + ' at most). 0 to leave it running at once.' },
    }, ['command'], async (a, exec) => {
      if (typeof a.command !== 'string' || a.command.trim() === '' || a.command.length > 200000) bad()
      return taskText(await runtime.run(chatOf(exec), a.command, { waitS: a.wait_s ?? LIMITS.waitDefaultS, signal: signalOf(exec) }))
    }),
    tool('computer_write', 'Sends files to the remote computer: files of this chat\'s folder (any kind, 20 at most, 2 GB each), which keep their relative path there, or one text file written from `content`.', {
      files: { type: 'array', items: { type: 'string' }, description: 'Paths relative to this chat\'s folder. Files that look like secrets are never sent.' },
      path: { type: 'string', description: 'With `content`: where to write it, relative to the computer\'s working folder.' },
      content: { type: 'string', description: 'With `path`: the text to write.' },
    }, [], async (a, exec) => {
      const signal = signalOf(exec)
      const hasText = typeof a.path === 'string' && a.path !== '' && typeof a.content === 'string'
      const names = Array.isArray(a.files) ? a.files : []
      if (!hasText && names.length === 0) bad()
      const picked = names.length > 0 ? await pick(await folder(exec), names) : { files: [], left: [] }
      if (!hasText && picked.files.length === 0) return 'Nothing was sent. Stayed on this machine: ' + leftLine(picked.left) + '.'
      const computer = await runtime.ensure(chatOf(exec), signal)
      const sent = []
      if (hasText) { const to = runtime.at(computer, a.path); await runtime.put(computer, to, new Blob([a.content]), signal); sent.push(to) }
      for (const f of picked.files) { const to = runtime.at(computer, f.path); await runtime.put(computer, to, await blobOf(f.real), signal); sent.push(to) }
      return 'Now on the remote computer: ' + sent.join(', ') + '.' + (picked.left.length > 0 ? ' Stayed on this machine: ' + leftLine(picked.left) + '.' : '')
    }),
    tool('computer_read', 'Brings files back from the remote computer into this chat\'s folder, under remote/ (any kind, 20 at most, 2 GB each).', {
      files: { type: 'array', items: { type: 'string' }, description: 'Paths on the computer, relative to its working folder or absolute. Zip a folder first.' },
    }, ['files'], async (a, exec) => {
      const names = (Array.isArray(a.files) ? a.files : []).filter((f) => typeof f === 'string' && f !== '')
      if (names.length === 0 || names.length > 20) bad()
      const root = await folder(exec)
      const computer = runtime.computerOf(chatOf(exec))
      if (computer === undefined) return runtime.chosen(chatOf(exec)) === null ? SAY.not_chosen : 'No remote computer runs for this chat, so there is nothing to bring back.'
      const dir = await backFolder(root, new Date().toISOString().slice(0, 10) + ' ' + runtime.serverOf(computer.server).name)
      if (dir === null) throw Object.assign(new Error('no folder'), { code: 'no_folder' })
      const saved = []
      const left = []
      for (const name of names) {
        try {
          const got = await runtime.fetch(computer, runtime.at(computer, name), (body) => save(dir, name, body, { signal: signalOf(exec) }), signalOf(exec))
          saved.push('remote/' + relative(join(dir, '..'), got.path).split(sep).join('/'))
        } catch (e) {
          if (['missing', 'too_large'].includes(e.code)) left.push({ path: name, why: e.code })
          else if (saved.length === 0) throw e
          else left.push({ path: name, why: 'failed' })
        }
      }
      return [saved.length > 0 ? 'Now in this chat\'s folder: ' + saved.join(', ') + '.' : '', left.length > 0 ? 'Not brought back: ' + leftLine(left) + '.' : ''].filter((x) => x !== '').join(' ')
    }),
    tool('computer_list', 'Looks at this chat\'s remote computer and its tasks; with a task id, the state and the end of the output of that task (waits for its end up to wait_s seconds).', {
      task, wait_s: { type: 'number', description: 'With `task`: how long to wait for its end (0 by default, ' + LIMITS.waitMaxS + ' at most).' },
    }, [], async (a, exec) => {
      if (typeof a.task === 'string' && a.task !== '') return taskText(await runtime.look(chatOf(exec), a.task, a.wait_s ?? 0, signalOf(exec)))
      const server = runtime.chosen(chatOf(exec))
      if (server === null) return SAY.not_chosen
      const computer = runtime.computerOf(chatOf(exec))
      if (computer === undefined) return 'Remote computer “' + server.name + '”: not started yet. The first command starts it.'
      const facts = [computer.cpu !== null ? computer.cpu + ' CPU' : '', computer.memoryGb !== null ? computer.memoryGb + ' GB of memory' : '', computer.gpu ?? 'no GPU seen'].filter((x) => x !== '').join(', ')
      return ['Remote computer “' + server.name + '”: ' + computer.state + ', ' + facts + ', working folder ' + computer.dir + '.', ...computer.tasks.map((t) => '- ' + taskLine({ task: t.id, state: t.state, exitCode: t.exitCode, seconds: Math.round(((t.endedAt ?? Date.now()) - t.startedAt) / 1000) }) + ': ' + t.command)].join('\n')
    }),
    tool('computer_stop', 'Stops one task, or without a task id this chat\'s remote computer: what is on it is lost, so bring the results back first.', { task }, [], async (a, exec) => {
      if (typeof a.task === 'string' && a.task !== '') return 'Task ' + taskLine(await runtime.stopTask(chatOf(exec), a.task)) + '.'
      const computer = runtime.computerOf(chatOf(exec))
      if (computer === undefined) return 'No remote computer runs for this chat.'
      await runtime.stopComputer(computer.id)
      return 'The remote computer is stopped.'
    }),
  ]
}
