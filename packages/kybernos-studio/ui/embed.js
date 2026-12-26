/* The same editor, inside a record of the Creative Studio app (kybernos-db/screens/creative-video.js).
   The record already has the title, the assets, the comments and Kaby: `embed` tells the editor what the page around it does.
   embed: { title, pick (button, { add, files }), onFile (item, file), onChange (state, commands), onRender (job) } */
function Embedded ({ id, scope, embed }) {
  const [version, setVersion] = useState(0)
  return h('section', { className: 'kbst', 'data-kb': 'studio-embedded' }, h('style', null, css),
    h(Editor, { key: version, id, scope, embed, initial: [], consumed: () => {}, reload: () => setVersion(v => v + 1) }))
}
/** Follow a render to its end, even when its panel is closed. */
function followRender (id, scope, jobId, done) {
  const wait = failures => setTimeout(async () => {
    try {
      const { job } = await editorCall(id, scope, { action: 'status' })
      if (job.jobId !== jobId) return
      if (job.state === 'running') return wait(0)
      if (job.state === 'ready') done(job)
    } catch { if (failures < 5) wait(failures + 1) }
  }, 1000)
  wait(0)
}
