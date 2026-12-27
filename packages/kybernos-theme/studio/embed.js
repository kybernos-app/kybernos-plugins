// Only a transferred port can commit; a canvas edit never changes the host.
let availableRows=[]
let accessBase=null, studioPort, pending = false, firstLook = true
function sendStudio(type, payload) { if (studioPort) studioPort.postMessage({type, payload}) }
function commitStudio(value) {
  if (pending || !studioPort) return
  const reason = window.studioError(value)
  if (reason) return notice(reason)
  pending = true
  document.querySelector('#main').inert = true
  sendStudio('apply', {value:clone(value),access:{less,large,contrast}})
}
window.addEventListener('message', event => {
  if (event.source !== parent || studioPort || event.data?.type !== 'studio-connect' || !event.ports[0]) return
  studioPort = event.ports[0]
  studioPort.onmessage = ({data}) => {
    if (data.type === 'init') {
      const {saved,trade,mode,accent,library,access,menu}=data
      const d = saved && !window.studioError(saved) ? saved : def(0)
      firstLook = d !== saved
      if (data.font>=0)d.font=data.font
      availableRows=data.available
      if (menu?.length) {d.items=menu;d.order=[...menu,...d.order.filter(n=>!menu.includes(n))]}
      if (hex8(accent)) d.accent = accent
      if (data.fields === 0 || data.fields === 1) d.extra.fields = data.fields
      d.trade = trade; d.mode = mode; night = data.dark
      accessBase=access; less = access.less; large = access.large; contrast = access.contrast
      window.studioLibrary(library)
      current=clone(d);adopt(current);sendStudio('baseline',current);draw()
    } else if (data.type === 'result') {
      pending=false;$('#main').inert=false
      if (!data.ok) return notice(data.reason || studioFr.embed_61)
      accessBase={less,large,contrast};previous=firstLook?null:clone(current);firstLook=false;current=clone(data.value);adopt(current)
      past=[];future=[];before=false;mobileEditor=false;draw();notice(studioFr.embed_62)
    } else if (data.type === 'notice') notice(data.text)
  }
  sendStudio('ready')
})
