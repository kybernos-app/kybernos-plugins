const el = selector => document.querySelector(selector)
let space, contact, events, closed = false, revision = 0
function stop () {
  closed = true
  events?.close()
  el('section')?.remove()
  el('#state').hidden = false
  el('#state').textContent = 'Accès interrompu'
}
async function load () {
  const seq = ++revision
  const r = await fetch('/spaces/' + space)
  if (!r.ok) return stop()
  const data = await r.json()
  if (closed || seq !== revision) return
  el('h1').textContent = space === 'north' ? 'Entreprise Nord' : 'Entreprise Sud'
  el('#identity').textContent = ({ alice: 'Alice', ben: 'Ben', cleo: 'Cléo' })[data.id] + ' · ' + (data.role === 'owner' ? 'Propriétaire' : 'Lecture seule')
  el('#projects').replaceChildren()
  for (const project of data.projects) {
    const row = document.createElement('div')
    row.className = 'row'
    const text = document.createElement('div')
    const name = document.createElement('strong')
    name.textContent = project.title
    const customer = document.createElement('div')
    customer.className = 'sub'
    customer.textContent = data.contacts.find(c => c.id === project.customer)?.name ?? 'Sans client'
    text.append(name, customer)
    const tag = document.createElement('span')
    tag.className = 'tag'
    tag.textContent = ({ planned: 'Planifié', in_progress: 'En cours', done: 'Terminé', cancelled: 'Annulé' })[project.status] || 'À planifier'
    row.append(text, tag)
    el('#projects').append(row)
  }
  if (data.role === 'owner') {
    contact ??= data.contacts.find(c => c.name === 'Atelier Lune')?.id ?? data.contacts[0].id
    el('#name').value = data.contacts.find(c => c.id === contact).name
    el('#editor').hidden = false
  }
  el('#state').hidden = true
  el('section').hidden = false
}
el('form').onsubmit = async e => {
  e.preventDefault()
  const r = await fetch(`/spaces/${space}/rename`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contact, name: el('#name').value }) }).catch(() => null)
  if (!r?.ok) stop()
}
async function start () {
  const r = await fetch('/me')
  if (!r.ok) return stop()
  space = (await r.json()).space
  events = new EventSource('/events')
  events.onmessage = e => e.data === 'revoked' ? stop() : load().catch(stop)
  events.onerror = stop
}
start().catch(stop)
