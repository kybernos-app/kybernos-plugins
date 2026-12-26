/* The same editor, inside a record of the Creative Studio app (kybernos-db/screens/creative-video.js).
   The record already has the title, the assets, the comments and Kaby: `embed` tells the editor what the page around it does.
   embed: { title, pick (button, { add, files }), onFile (item, file), onChange (state, commands), onRender (job) }: `onRender` is told when a render starts; the page follows it with `job` of the bridge */
function Embedded ({ id, scope, embed }) {
  const [version, setVersion] = useState(0)
  return h('section', { className: 'kbst', 'data-kb': 'studio-embedded' }, h('style', null, css),
    h(Editor, { key: version, id, scope, embed, initial: [], consumed: () => {}, reload: () => setVersion(v => v + 1) }))
}
