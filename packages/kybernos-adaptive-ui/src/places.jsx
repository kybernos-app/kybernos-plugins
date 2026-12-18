import React from "react"
import assets from "./assets.json"
import venueImages from "./venue-images.json"
import { locations } from "./locations.js"
import { BaseMap } from "./basemap.jsx"
import css from "./places.css"

const illustrations = ["alba", "forno", "piazza"]
const bookingPage = /^https:\/\/www\.thefork\.fr\/restaurant\/[a-z0-9]+(?:-[a-z0-9]+)*-r[1-9][0-9]*$/
const labels = {
  restaurant: "Restaurants",
  hotel: "Hôtels",
  commerce: "Commerces",
  lieu: "Lieux",
  bien: "Biens",
}

function display(value) {
  if (typeof value === "number") return value.toLocaleString("fr-FR", { maximumFractionDigits: 20 })
  return String(value ?? "")
    .replace(/(?:\b[a-z][\w+.-]*:\/\/|\/\/|\bwww\.|\b(?:data|javascript|mailto):)\S+/gi, "")
    .trim()
}

function coordinate(value, limit) {
  const text = String(value ?? "")
    .trim()
    .replace(",", ".")
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text) && Math.abs(Number(text)) <= limit) return Number(text)
  return null
}

function describe({ columns, rows }) {
  const keys = columns.map((col) => col.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase())
  const field = (...names) => keys.findIndex((key) => names.includes(key))
  const kind = field(...Object.keys(labels))
  const restaurant = keys[kind] === "restaurant"
  const title = kind < 0 ? Math.max(0, field("nom", "name", "etablissement")) : kind
  const area = field("quartier", "neighbourhood", "neighborhood", "ville")
  const mood = field("ambiance", "description")
  const photo = field("photo")
  const booking = field("reservation", "thefork")
  const address = field("adresse", "address")
  const latitude = field("latitude", "lat")
  const longitude = field("longitude", "lng", "lon")
  const price = field("prix", "prix moyen", "budget", "tarif", "prix (€)", "prix moyen (€)")
  const rating = field("note", "rating", "note /10", "note /5")
  const cuisine = field("cuisine", "type de cuisine", "specialite")
  const highlight = field("a retenir")
  const used = [title, area, mood, photo, address, latitude, longitude, price, rating, cuisine]
  const points = []
  const places = rows.map((row, index) => {
    const cells = row.map(display)
    const name = cells[title] || `Adresse ${index + 1}`
    const candidate = restaurant && Object.hasOwn(locations, name) ? locations[name] : null
    const streetKey = (s) =>
      String(s || "")
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
    const match =
      candidate &&
      (cells[address]
        ? streetKey(cells[address]) === streetKey(candidate.address)
        : /^Paris\b/i.test(cells[area] || ""))
    const known = match && latitude < 0 && longitude < 0 ? candidate : null
    const explicit = latitude >= 0 || longitude >= 0
    const lat = coordinate(explicit ? row[latitude] : known?.lat, 90)
    const lng = coordinate(explicit ? row[longitude] : known?.lng, 180)
    const mapped = lat !== null && lng !== null
    const verified =
      candidate &&
      mapped &&
      Math.hypot((lat - candidate.lat) * 111000, (lng - candidate.lng) * 73000) < 65 &&
      (!cells[address] || match)
    const photoInfo = verified && Object.hasOwn(venueImages, name) ? venueImages[name] : null
    if (mapped) points.push({ lat, lng, index, name })
    const street = cells[address] || display(known?.address)
    const destination = mapped
      ? `${lat},${lng}`
      : [cells[title], street, cells[area]].filter(Boolean).join(", ")
    const link = restaurant && bookingPage.test(row[booking]) ? row[booking] : null
    const image = illustrations.includes(cells[photo])
      ? cells[photo]
      : illustrations[index % illustrations.length]
    const score =
      cells[rating] || (/^\d+(?:[,.]\d+)?\s*\/\s*(?:10|5)\b/.test(cells[highlight]) ? cells[highlight] : "")
    const details = cells.flatMap((value, j) => {
      if (!value || used.includes(j) || (j === highlight && value === score)) return []
      return [{ label: columns[j], value }]
    })
    return {
      index,
      name,
      street,
      link,
      details,
      image: photoInfo?.src || (restaurant ? assets[image] : null),
      photoInfo,
      area: cells[area],
      mood: cells[mood],
      cuisine: cells[cuisine],
      rating: score && score + (score.includes("/") ? "" : (keys[rating]?.match(/\/\d+$/)?.[0] ?? "")),
      price:
        cells[price] && cells[price] + (keys[price].includes("€") && !cells[price].includes("€") ? " €" : ""),
      directions:
        destination &&
        `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`,
    }
  })
  return { label: labels[keys[kind]] || labels.lieu, places, points }
}

function favoriteKey(scope, node) {
  let hash = 2166136261
  for (const char of JSON.stringify([scope, node])) hash = Math.imul(hash ^ char.codePointAt(0), 16777619)
  return `kc.places.v1.${(hash >>> 0).toString(36)}`
}

function favorites(key, length) {
  try {
    const values = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(values))
      return new Set(values.filter((i) => Number.isInteger(i) && i >= 0 && i < length))
  } catch {
    /* Storage is optional in embedded views. */
  }
  return new Set()
}

function CopyName({ name }) {
  const [status, setStatus] = React.useState("")
  async function copy() {
    try {
      await navigator.clipboard.writeText(name)
      setStatus("Nom copié")
    } catch {
      setStatus("Copiez le nom manuellement :")
    }
  }
  return (
    <div>
      <button type="button" className="kc-place-copy" onClick={copy} aria-label={`Copier le nom : ${name}`}>
        Copier le nom
      </button>
      <div role="status">{status}</div>
      {status && status !== "Nom copié" && (
        <input readOnly aria-label="Nom à copier" value={name} onFocus={(event) => event.target.select()} />
      )}
    </div>
  )
}

function Place({ place, active, selected, saved, toggle, select, hover }) {
  const { index, name, image, mood, street, area, cuisine, price, rating, details, directions, link } = place
  return (
    <article
      className="kc-place"
      data-index={index}
      data-active={active}
      data-expanded={selected}
      onMouseEnter={() => hover(index)}
      onMouseLeave={() => hover(null)}
    >
      {image && (
        <figure>
          <img src={image} alt={place.photoInfo ? `Photo de ${name}` : ""} />
          <figcaption>
            {place.photoInfo ? (
              <a
                href={place.photoInfo.source}
                target="_blank"
                rel="noreferrer"
                title={place.photoInfo.credit}
              >
                Source photo ↗
              </a>
            ) : (
              "Illustration culinaire"
            )}
          </figcaption>
        </figure>
      )}
      <div className="kc-place-body">
        <div className="kc-place-heading">
          <span className="kc-place-number" aria-hidden="true">
            {index + 1}
          </span>
          <h3>
            <button
              type="button"
              className="kc-place-open"
              aria-expanded={selected}
              onFocus={() => hover(index)}
              onBlur={() => hover(null)}
              onClick={() => select(selected ? -1 : index)}
            >
              {name}
            </button>
          </h3>
          <button
            type="button"
            className="kc-place-favorite"
            aria-label={`Favori : ${name}`}
            aria-pressed={saved}
            onClick={toggle}
          >
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="1.8"
              fill={saved ? "currentColor" : "none"}
              aria-hidden="true"
            >
              <path d="M12 21 3.8 13C-2 7.2 5.3-.9 12 5.6 18.7-.9 26 7.2 20.2 13Z" />
            </svg>
          </button>
        </div>
        {(area || cuisine || price) && (
          <div className="kc-place-area">{[area, cuisine, price].filter(Boolean).join(" · ")}</div>
        )}
        {mood && <div className="kc-place-mood">{mood}</div>}
        {rating && (
          <div className="kc-place-rating">
            <span aria-hidden="true">★ </span>
            {rating}
          </div>
        )}
        {selected && (
          <div className="kc-place-details">
            {street && <div>{street}</div>}
            {details.map(({ label, value }, i) => (
              <div key={i}>
                <strong>{label} :</strong> {value}
              </div>
            ))}
            {!link && <CopyName name={name} />}
          </div>
        )}
        <div className="kc-place-action">
          {link && (
            <a
              className="kc-place-book"
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
            >
              Réserver sur TheFork ↗
            </a>
          )}
          {directions && (
            <a
              className="kc-place-directions"
              href={directions}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
            >
              Itinéraire ↗
            </a>
          )}
          <span aria-hidden="true">{selected ? "Réduire −" : "Détails +"}</span>
        </div>
      </div>
    </article>
  )
}

function Explorer({ model: { places, points, label }, storageKey }) {
  const [saved, setSaved] = React.useState(() => favorites(storageKey, places.length))
  const [plan, setPlan] = React.useState(false)
  const [selected, select] = React.useState(-1)
  const [hovered, hover] = React.useState(null)
  const list = React.useRef(null)
  const active = hovered ?? selected
  function toggle(index) {
    const next = new Set(saved)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    setSaved(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify([...next]))
    } catch {
      /* Keep in memory. */
    }
  }
  function selectMarker(index) {
    select(index)
    hover(null)
    requestAnimationFrame(() => list.current?.children[index]?.scrollIntoView({ block: "nearest" }))
  }
  return (
    <section className="kc-places" aria-label={label} data-plan={plan} data-mapped={points.length > 0}>
      {points.length > 0 && (
        <>
          <div className="kc-places-switch" role="group" aria-label="Affichage">
            <button type="button" aria-pressed={!plan} onClick={() => setPlan(false)}>
              Liste ({places.length})
            </button>
            <button type="button" aria-pressed={plan} onClick={() => setPlan(true)}>
              Plan ({points.length})
            </button>
          </div>
          <div className="kc-places-map">
            <BaseMap points={points} active={active} onSelect={selectMarker} onHover={hover} />
          </div>
        </>
      )}
      <div ref={list} className="kc-places-list">
        {places.map((place) => (
          <Place
            key={place.index}
            place={place}
            saved={saved.has(place.index)}
            toggle={() => toggle(place.index)}
            active={active === place.index}
            selected={selected === place.index}
            select={select}
            hover={hover}
          />
        ))}
      </div>
    </section>
  )
}

export function Places({ node, scope }) {
  const model = React.useMemo(() => describe(node), [node])
  const key = favoriteKey(scope, node)
  return (
    <>
      <style>{css}</style>
      <Explorer key={key} storageKey={key} model={model} />
    </>
  )
}
