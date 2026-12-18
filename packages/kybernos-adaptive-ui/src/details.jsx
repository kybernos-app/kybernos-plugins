import React, { useLayoutEffect, useRef, useState } from "react"

const formats = ["image/jpeg", "image/png", "image/webp", "image/gif"]
const priorities = ["Basse", "Normale", "Haute", "Urgente"]
const photoLimit = 3

async function shrinkPhoto(file) {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext("2d")
    ctx.fillStyle = "white"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const jpeg = canvas.toDataURL("image/jpeg", 0.84)
    if (!jpeg.startsWith("data:image/jpeg;base64,")) throw Error("JPEG encoding failed")
    return jpeg
  } finally {
    bitmap.close()
  }
}

// Only structural React nodes and literal text, even when the source contains HTML.
function Preview({ text }) {
  const blocks = []
  let list = []
  function flush() {
    if (list.length) blocks.push(<ul key={blocks.length}>{list}</ul>)
    list = []
  }
  for (const line of text.split("\n")) {
    const bullet = /^[-*] /.test(line)
    const body = bullet ? line.slice(2) : line
    const parts = body.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, i) => {
      if (!(i % 2)) return part
      return part.startsWith("**") ? (
        <strong key={i}>{part.slice(2, -2)}</strong>
      ) : (
        <em key={i}>{part.slice(1, -1)}</em>
      )
    })
    if (bullet) {
      list.push(<li key={list.length}>{parts}</li>)
    } else {
      flush()
      blocks.push(<div key={blocks.length}>{line ? parts : <br />}</div>)
    }
  }
  flush()
  return <div className="kd-preview">{blocks}</div>
}

function Description({ value, update, readonly }) {
  const area = useRef(null)
  const [preview, show] = useState(false)
  function format(marker) {
    const node = area.current
    const start = node.selectionStart,
      end = node.selectionEnd
    const list = marker === "- "
    const from = list ? value.slice(0, start).lastIndexOf("\n") + 1 : start
    const selection = value.slice(from, end) || (list ? "Élément" : "Texte")
    const insert = list ? selection.replace(/^/gm, marker) : marker + selection + marker
    update("description", value.slice(0, from) + insert + value.slice(end))
    node.focus()
    requestAnimationFrame(() =>
      node.setSelectionRange(from + marker.length, from + insert.length - (list ? 0 : marker.length)),
    )
  }
  return (
    <div>
      <div className="kd-bar">
        <b>Description</b>
        {!readonly && (
          <>
            {!preview && (
              <>
                <button type="button" aria-label="Gras" title="Gras" onClick={() => format("**")}>
                  <b>G</b>
                </button>
                <button type="button" aria-label="Italique" title="Italique" onClick={() => format("*")}>
                  <i>I</i>
                </button>
                <button
                  type="button"
                  aria-label="Liste à puces"
                  title="Liste à puces"
                  onClick={() => format("- ")}
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                    <path
                      stroke="currentColor"
                      strokeWidth="1.5"
                      d="M1 3h2m2 0h10M1 8h2m2 0h10M1 13h2m2 0h10"
                    />
                  </svg>
                </button>
              </>
            )}
            <button type="button" onClick={() => show(!preview)}>
              {preview ? "Modifier" : "Aperçu"}
            </button>
          </>
        )}
      </div>
      {readonly || preview ? (
        <Preview text={value || "Aucune description"} />
      ) : (
        <textarea
          name="description"
          aria-label="Description"
          ref={area}
          rows={3}
          value={value}
          placeholder="Ajouter des notes, un objectif…"
          onChange={(e) => update("description", e.target.value)}
        />
      )}
    </div>
  )
}

function Checklist({ items, update, readonly, entry, setEntry }) {
  const input = useRef(null)
  function add() {
    if (!entry.trim()) return
    update("checklist", [...items, { text: entry.trim(), done: false }])
    setEntry("")
    input.current.focus()
  }
  function change(index, patch) {
    update(
      "checklist",
      items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    )
  }
  return (
    <div>
      <div className="kd-bar">
        <b>Sous-tâches</b>
        {!!items.length && (
          <span aria-live="polite">
            {items.filter((item) => item.done).length} / {items.length}
          </span>
        )}
      </div>
      {items.map((item, i) => (
        <div className="kd-item" key={i}>
          <input
            type="checkbox"
            aria-label={item.text || `Sous-tâche ${i + 1}`}
            checked={item.done}
            disabled={readonly}
            onChange={(e) => change(i, { done: e.target.checked })}
          />
          {readonly ? (
            <span>{item.text}</span>
          ) : (
            <>
              <input
                aria-label={`Sous-tâche ${i + 1}`}
                value={item.text}
                onChange={(e) => change(i, { text: e.target.value })}
              />
              <button
                type="button"
                aria-label={`Retirer la sous-tâche ${i + 1}`}
                onClick={() =>
                  update(
                    "checklist",
                    items.filter((_, n) => n !== i),
                  )
                }
              >
                ×
              </button>
            </>
          )}
        </div>
      ))}
      {!readonly && (
        <div className="kd-item">
          <input
            ref={input}
            name="subtask"
            aria-label="Nouvelle sous-tâche"
            placeholder="Ajouter une sous-tâche"
            value={entry}
            onChange={(e) => setEntry(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                add()
              }
            }}
          />
          <button type="button" onClick={add} disabled={!entry.trim()} aria-label="Ajouter la sous-tâche">
            +
          </button>
        </div>
      )}
    </div>
  )
}

export function Details({ card, columns, onSave, onClose, readonly }) {
  const dialog = useRef(null)
  const picker = useRef(null)
  const replace = useRef(false)
  const [draft, setDraft] = useState({ owner: "", priority: "Normale", due: "", checklist: [], ...card })
  const [error, setError] = useState("")
  const [entry, setEntry] = useState("")
  const [busy, setBusy] = useState(false)
  const data = readonly ? card : draft
  const photos = [data.image, ...(Array.isArray(data.extraImages) ? data.extraImages : [])]
    .filter((src) => typeof src === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(src))
    .slice(0, photoLimit)
  const items = data.checklist || []

  useLayoutEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])

  function update(name, value) {
    setDraft((current) => ({ ...current, [name]: value }))
  }
  function field(name) {
    return { name, value: draft[name] ?? "", onChange: (event) => update(name, event.target.value) }
  }
  function setPhotos([image = "", ...extraImages]) {
    setDraft((current) => ({ ...current, image, extraImages }))
    setError("")
  }
  async function pickPhoto(event) {
    const files = Array.from(event.target.files)
    const keep = replace.current ? photos.slice(1) : photos
    replace.current = false
    event.target.value = ""
    if (!files.length) return
    if (keep.length + files.length > photoLimit) return setError("Trois photos maximum par carte.")
    if (files.some((file) => !formats.includes(file.type)))
      return setError("Choisissez un fichier JPEG, PNG, WebP ou GIF.")
    if (files.some((file) => file.size > 16 * 1024 * 1024))
      return setError("Choisissez une photo de 16 Mo maximum.")
    setBusy(true)
    setError("")
    try {
      const added = []
      for (const file of files) added.push(await shrinkPhoto(file))
      setPhotos(keep.length === photos.length ? [...keep, ...added] : [...added, ...keep])
    } catch {
      setError("Impossible de lire cette photo. Essayez un autre fichier.")
    } finally {
      setBusy(false)
    }
  }
  function save() {
    if (readonly || busy || !draft.title.trim()) return
    const checklist = items.map(({ text, done }) => ({ text: text.trim(), done })).filter((item) => item.text)
    const pending = entry.trim()
    if (pending) checklist.push({ text: pending, done: false })
    onSave({ ...draft, title: draft.title.trim(), owner: draft.owner.trim(), checklist })
  }
  return (
    <dialog
      ref={dialog}
      className="kc-details"
      aria-label={readonly ? card.title : "Modifier la carte"}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !e.nativeEvent.isComposing) {
          e.preventDefault()
          save()
        }
      }}
    >
      <div className="kc-details-body">
        <div className="kc-details-head">
          {readonly ? (
            <h2>{card.title}</h2>
          ) : (
            <input
              className="kd-title"
              aria-label="Titre"
              placeholder="Titre de la carte"
              {...field("title")}
              required
            />
          )}
          <button type="button" aria-label="Fermer" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="kd-properties">
          <label>
            <span>Colonne</span>
            <span className="kd-stage" data-color={columns.indexOf(data.stage) % 4}>
              {readonly ? (
                data.stage
              ) : (
                <select {...field("stage")}>
                  {columns.map((col) => (
                    <option key={col}>{col}</option>
                  ))}
                </select>
              )}
            </span>
          </label>
          {(!readonly || data.owner) && (
            <label>
              <span>Responsable</span>
              {readonly ? data.owner : <input {...field("owner")} placeholder="Non attribuée" />}
            </label>
          )}
          {(!readonly || data.priority) && (
            <label>
              <span>Priorité</span>
              {readonly ? (
                data.priority
              ) : (
                <select {...field("priority")}>
                  {priorities.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              )}
            </label>
          )}
          {(!readonly || data.due) && (
            <label>
              <span>Échéance</span>
              {readonly ? (
                data.due.split("-").reverse().join("/")
              ) : (
                <input type="date" lang="fr" {...field("due")} />
              )}
            </label>
          )}
          {(!readonly || data.detail) && (
            <label>
              <span>Détail</span>
              {readonly ? data.detail : <input {...field("detail")} placeholder="Ajouter un détail" />}
            </label>
          )}
        </div>
        {(!readonly || data.description) && (
          <Description readonly={readonly} value={data.description || ""} update={update} />
        )}
        {(!readonly || !!items.length) && (
          <Checklist items={items} update={update} readonly={readonly} entry={entry} setEntry={setEntry} />
        )}
        {(!readonly || !!photos.length) && (
          <div className="kc-photo-actions">
            {photos.map((src, i) => (
              <div key={i} className="kd-thumbnail">
                <img className="kc-photo" src={src} alt={`Photo ${i + 1} de la carte ${data.title}`} />
                {!readonly && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={i ? `Retirer la photo ${i + 1}` : "Retirer la photo"}
                    onClick={() => setPhotos(photos.filter((_, n) => n !== i))}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            {!readonly && (
              <>
                <input
                  hidden
                  ref={picker}
                  name="image"
                  type="file"
                  multiple
                  accept={formats.join(",")}
                  onChange={pickPhoto}
                  disabled={busy}
                />
                {photos.length < photoLimit && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      replace.current = false
                      picker.current.click()
                    }}
                  >
                    <svg
                      width="17"
                      height="17"
                      viewBox="0 0 20 20"
                      aria-hidden="true"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    >
                      <rect x="2" y="3" width="16" height="14" rx="3" />
                      <circle cx="7" cy="8" r="1.3" />
                      <path d="m3 15 4-4 3 3 4-5 4 5" />
                    </svg>
                    {busy ? "Préparation…" : "Ajouter une photo"}
                  </button>
                )}
                {!!photos.length && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      replace.current = true
                      picker.current.click()
                    }}
                  >
                    Changer la photo
                  </button>
                )}
              </>
            )}
          </div>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      {!readonly && (
        <div className="kc-details-actions">
          <button type="button" onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className="kc-details-save"
            disabled={busy || !draft.title.trim()}
            onClick={save}
          >
            Enregistrer
          </button>
        </div>
      )}
    </dialog>
  )
}
