import React from "react"
import paris from "./plan.json"
import lyon from "./atlas-lyon.json"
import { atlasFor, visibleTiles } from "./atlas.js"
const parisAreas = [
  ["Montmartre", 48.887, 2.34],
  ["Opéra", 48.8718, 2.332],
  ["Champs-Élysées", 48.868, 2.304],
  ["Montparnasse", 48.842, 2.324],
  ["Tour Eiffel", 48.8584, 2.2945],
  ["Passy", 48.858, 2.273],
  ["Louvre", 48.861, 2.337],
  ["Le Marais", 48.858, 2.361],
  ["Batignolles", 48.886, 2.317],
  ["Invalides", 48.855, 2.312],
  ["Porte Maillot", 48.878, 2.282],
  ["Saint-Lazare", 48.876, 2.326],
  ["Trocadéro", 48.863, 2.288],
  ["Quartier latin", 48.848, 2.346],
  ["Monceau", 48.88, 2.309],
  ["Boulogne", 48.842, 2.244],
]
const lyonAreas = [
  ["Bellecour", 45.7578, 4.832],
  ["Vieux Lyon", 45.762, 4.827],
  ["Fourvière", 45.7623, 4.8225],
  ["Croix-Rousse", 45.775, 4.832],
  ["Part-Dieu", 45.7604, 4.857],
  ["Terreaux", 45.7675, 4.8344],
  ["Perrache", 45.749, 4.826],
  ["Brotteaux", 45.768, 4.858],
  ["Guillotière", 45.754, 4.846],
  ["Confluence", 45.741, 4.817],
  ["Vaise", 45.776, 4.805],
  ["Jean Macé", 45.746, 4.842],
]
function draw(canvas, w, h, scale, xy, pins, { city, project }) {
  const plan = city === "paris" ? paris : lyon
  const areas = city === "paris" ? parisAreas : lyonAreas
  const ratio = Math.min(2, devicePixelRatio || 1)
  canvas.width = w * ratio
  canvas.height = h * ratio
  const c = canvas.getContext("2d")
  c.scale(ratio, ratio)
  c.fillStyle = "#efece5"
  c.fillRect(0, 0, w, h)
  function paint(lines, color, width) {
    c.beginPath()
    for (const line of lines) {
      for (let i = 0; i < line.length; i += 2) {
        const [x, y] = xy(line[i], line[i + 1])
        if (!i) c.moveTo(x, y)
        else c.lineTo(x, y)
      }
    }
    if (width) {
      c.strokeStyle = color
      c.lineWidth = width
      c.stroke()
    } else {
      c.fillStyle = color
      c.fill("evenodd")
    }
  }
  if (plan.parks) paint(plan.parks, "#c7ddbd")
  if (plan.water) paint(plan.water, "#a9d8ed")
  if (plan.rivers) paint(plan.rivers, "#a9d8ed", Math.max(3, scale * 12))
  paint(plan.minor, "#fffc", Math.min(3, scale * 2 + 0.45))
  paint(plan.major, "#ded6c9", Math.min(7, scale * 4 + 1.6))
  paint(plan.major, "#fffdf9", Math.min(6, scale * 4 + 0.64))
  c.setLineDash([3, 5])
  if (plan.districts) paint(plan.districts, "#92887966", 0.8)
  c.setLineDash([])
  const taken = pins.map(([x, y]) => [x - 20, y - 25, x + 20, y + 18])
  c.textAlign = "center"
  c.textBaseline = "middle"
  function label(name, [x, y], major) {
    c.font = major ? "600 11px system-ui" : "10px system-ui"
    const d = c.measureText(name).width / 2 + 5
    if (
      x - d < 0 ||
      x + d > w ||
      y < 16 ||
      y > h - 34 ||
      taken.some(([a, b, r, t]) => x + d > a && x - d < r && y + 10 > b && y - 10 < t)
    )
      return
    taken.push([x - d, y - 8, x + d, y + 8])
    c.lineWidth = 3
    c.strokeStyle = "#faf9f2"
    c.strokeText(name, x, y)
    c.fillStyle = major ? "#565852" : "#777066"
    c.fillText(name, x, y)
  }
  for (const [name, lat, lng] of areas) label(name, xy(...project(lat, lng)), true)
  if (scale > 0.88) for (const [x, y, name] of plan.names) label(name, xy(x, y), false)
}
export function BaseMap({ points, active, onSelect, onHover }) {
  const key = JSON.stringify(points.map((p) => [p.lat, p.lng]))
  return points.length ? <Viewport key={key} {...{ points, active, onSelect, onHover }} /> : null
}
function Viewport({ points, active, onSelect, onHover }) {
  const atlas = atlasFor(points)
  const [mode, setMode] = React.useState("offline")
  const online = mode === "online"
  const web = ["http:", "https:"].includes(location.protocol)
  const canvas = React.useRef(),
    drag = React.useRef(null),
    [w, size] = React.useState(0),
    [z, zoom] = React.useState(1),
    [pan, move] = React.useState([0, 0])
  const h = w < 340 ? 292 : 370
  React.useLayoutEffect(() => {
    const obs = new ResizeObserver(([e]) => {
      size(e.contentRect.width)
      if (!e.contentRect.width) setMode("offline")
    })
    obs.observe(canvas.current.parentElement)
    return () => obs.disconnect()
  }, [])
  const coords = points.map((p) => atlas.project(p.lat, p.lng)),
    xs = coords.map((p) => p[0]),
    ys = coords.map((p) => p[1])
  const mid = (a) => (Math.min(...a) + Math.max(...a)) / 2,
    span = (a) => Math.max(atlas.city ? 300 : 0.00006, Math.max(...a) - Math.min(...a))
  const fit = Math.min(Math.max(1, w - 92) / span(xs), (h - 124) / span(ys))
  const scale = atlas.city ? fit * z : Math.max(128, fit * z)
  const cx = mid(xs),
    cy = mid(ys),
    xy = (x, y) => [w / 2 + (x - cx) * scale + pan[0], h / 2 + 13 + (y - cy) * scale + pan[1]],
    pins = coords.map((p) => xy(...p))
  const key = JSON.stringify(pins)
  React.useLayoutEffect(() => {
    if (w && atlas.city) draw(canvas.current, w, h, scale, xy, pins, atlas)
  }, [w, h, scale, key, cx, cy])
  const tiles = w && online ? visibleTiles(w, h, scale, xy) : []
  const source = online ? "osm" : atlas.city || "coordinates"
  const osmLink = `https://www.openstreetmap.org/#map=${Math.max(0, Math.min(19, Math.floor(Math.log2(fit / 256))))}/${((Math.atan(Math.sinh(Math.PI * (1 - 2 * cy))) * 180) / Math.PI).toFixed(5)}/${(((cx * 360 + 360) % 360) - 180).toFixed(5)}`
  return (
    <div data-atlas={source}>
      <div
        style={{
          position: "relative",
          overflow: "hidden",
          borderRadius: 15,
          height: h,
          background: "var(--wash)",
          isolation: "isolate",
        }}
      >
        <canvas
          ref={canvas}
          aria-label={online ? "Plan OpenStreetMap" : atlas.title}
          style={{
            display: "block",
            width: "100%",
            height: "100%",
            touchAction: "none",
            cursor: "grab",
          }}
          onPointerDown={(e) => {
            drag.current = [e.clientX - pan[0], e.clientY - pan[1]]
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onLostPointerCapture={() => (drag.current = null)}
          onPointerMove={(e) => {
            if (drag.current) move([e.clientX - drag.current[0], e.clientY - drag.current[1]])
          }}
        />
        {tiles.map(({ id, src, style }) => (
          <img
            className="km-tile"
            key={id}
            alt=""
            draggable={false}
            referrerPolicy="strict-origin-when-cross-origin"
            style={style}
            onError={() => setMode("failed")}
            src={src}
          />
        ))}
        {points.map(({ index, name }, i) => (
          <button
            key={index}
            type="button"
            className="km-pin"
            aria-label={`Repère ${index + 1} · ${name}`}
            aria-pressed={active === index}
            title={name}
            onPointerEnter={() => onHover(index)}
            onPointerLeave={() => onHover(null)}
            onClick={() => onSelect(index)}
            style={{
              position: "absolute",
              left: pins[i][0],
              top: pins[i][1],
              transform: `translate(-50%,-55%) scale(${active === index ? 1.18 : 1})`,
              borderRadius: "50%",
              width: 32,
              height: 32,
              padding: 0,
              border: "2px solid white",
              boxShadow: "0 2px 6px #0004",
              background: active === index ? "#b64926" : "#193d37",
              color: "white",
              font: "bold 14px system-ui",
              cursor: "pointer",
              zIndex: active === index ? 2 : 1,
            }}
          >
            {index + 1}
          </button>
        ))}
        <div
          style={{
            display: "flex",
            position: "absolute",
            right: 8,
            top: 8,
            background: "white",
            borderRadius: 9,
            boxShadow: "0 1px 5px #0002",
            zIndex: 3,
          }}
        >
          {[
            ["−", "Dézoomer", 0.67],
            ["+", "Zoomer", 1.5],
            ["⌖", "Recentrer", 0],
          ].map(([icon, name, k]) => (
            <button
              type="button"
              key={name}
              aria-label={name}
              style={{
                width: 34,
                height: 34,
                border: 0,
                color: "#203933",
                background: "none",
                fontSize: 20,
                cursor: "pointer",
                padding: 0,
              }}
              onClick={() => {
                const min = atlas.city ? 0.7 : Math.min(1, 256 / fit)
                const max = atlas.city ? 8 : Math.max(1, (256 * 2 ** 19) / fit)
                const next = k ? Math.min(max, Math.max(min, z * k)) : 1
                move(k ? pan.map((v) => (v * next) / z) : [0, 0])
                zoom(next)
              }}
            >
              {icon}
            </button>
          ))}
        </div>
        {(atlas.city || online) && (
          <a
            style={{
              position: "absolute",
              bottom: 0,
              right: 0,
              zIndex: 3,
              padding: "3px 6px",
              background: "#fffffff0",
              color: "#384846",
              fontSize: 11,
            }}
            href={online ? "https://www.openstreetmap.org/copyright" : atlas.url}
            target="_blank"
            rel="noreferrer"
          >
            {online ? "© OpenStreetMap contributors" : atlas.credit}
          </a>
        )}
      </div>
      {!atlas.city && (
        <div style={{ marginTop: 8, fontSize: 12, overflowWrap: "anywhere" }}>
          {mode === "failed" && (
            <strong role="status" className="km-error">
              Fond indisponible.{" "}
            </strong>
          )}
          {!online && <>Repères seuls, sans fond de carte. </>}
          {atlas.polar ? (
            "Ces latitudes dépassent la couverture OpenStreetMap."
          ) : (
            <>
              {!web && "En fichier local, ouvre le plan dans un nouvel onglet. "}
              {web
                ? "En ligne, OpenStreetMap reçoit ton IP, le site d’origine et les zones affichées, sans les noms des lieux."
                : "OpenStreetMap recevra ton IP et la zone affichée."}
              <div style={{ marginTop: 6 }}>
                {web ? (
                  <button
                    className="km-online"
                    type="button"
                    aria-pressed={online}
                    style={{
                      padding: "8px 12px",
                      borderRadius: 9,
                      border: 0,
                      background: "var(--ink)",
                      color: "var(--paper)",
                      font: "inherit",
                      cursor: "pointer",
                    }}
                    onClick={() => setMode(online ? "offline" : "online")}
                  >
                    {online ? "Arrêter le plan en ligne" : "Charger OpenStreetMap"}
                  </button>
                ) : (
                  <a
                    className="km-external"
                    href={osmLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "inherit" }}
                  >
                    Ouvrir OpenStreetMap ↗
                  </a>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
