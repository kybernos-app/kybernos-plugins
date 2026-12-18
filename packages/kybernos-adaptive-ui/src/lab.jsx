import React from "react"
import { createPortal } from "react-dom"
import { createRoot } from "react-dom/client"
import comparison from "../comparison.json"
import sales from "../sales.json"
import { patch, examples } from "./contract.js"
import { Demo } from "./demo.jsx"
import css from "./lab.css"
import { decode } from "./store.js"
import { Fence, Panel, Board } from "./view.jsx"
import cases from "../cases.json"
import fences from "../fences.json"
import live from "../live.json"
import measured from "../measured.json"
import paris from "../paris.json"
import layouts from "../layouts.json"
const salesRows = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin"].flatMap((month, m) =>
  ["Lyon", "Paris", "Lille"].flatMap((city, c) =>
    ["Web", "Boutique"].map((channel, k) => [
      month,
      city,
      channel,
      [840, 1180, 720][c] +
        [0, 190, 70, 380, 240, 590][m] +
        (k ? 130 : -70) +
        (((m + 2) * (c + 1) * (k + 3) * 47) % 310),
    ]),
  ),
)
const studio = {
  ...paris,
  id: "studio",
  source: { kind: "demo", label: "Ventes fictives" },
  body: [
    {
      type: "Explore",
      id: "ventes",
      title: "Ventes du premier semestre",
      columns: ["Mois", "Ville", "Canal", "Ventes"],
      measure: 3,
      group: 1,
      series: 0,
      unit: "€",
      filters: [],
      views: ["metrics", "bars", "trend", "table"],
      rows: salesRows,
    },
  ],
}
const playback = layouts.map((x, j) => ({
  type: "KabyPatch",
  version: "0.9",
  target: "studio",
  baseRevision: j,
  ops: [
    { op: "test", path: "/body/0/id", value: "ventes" },
    {
      op: "replace",
      path: "/body/0",
      value: {
        ...studio.body[0],
        group: x.group === "ville" ? 1 : 2,
        filters: [
          ...(x.city === "toutes" ? [] : [[1, x.city[0].toUpperCase() + x.city.slice(1)]]),
          ...(x.channel === "tous" ? [] : [[2, x.channel[0].toUpperCase() + x.channel.slice(1)]]),
        ],
        views: studio.body[0].views.filter((v) => x[v]),
      },
    },
  ],
}))
const preview = document.documentElement.dataset.preview
function city(id, title, rows) {
  return {
    ...paris,
    id,
    source: { kind: "tool", label: "Géoplateforme · Base Adresse Nationale" },
    body: [
      { type: "Text", id: "titre", tone: "title", text: title },
      {
        type: "Table",
        id: "places",
        columns: ["Lieu", "Quartier", "Ambiance", "Latitude", "Longitude"],
        rows,
      },
    ],
  }
}
const cities = {
  [-5]: studio,
  [-2]: paris,
  [-3]: city("lyon", "Trois places au cœur de Lyon", [
    ["Place Bellecour", "Lyon 2e", "Sur la Presqu’île", 45.757597, 4.831662],
    ["Place Saint-Jean", "Lyon 5e", "Au pied de la cathédrale", 45.760954, 4.826479],
    ["Place des Terreaux", "Lyon 1er", "Devant le musée des Beaux-Arts", 45.767177, 4.833576],
  ]),
  [-4]: city("marseille", "Marseille, du Vieux-Port à la Joliette", [
    ["Quai des Belges", "Marseille 1er", "Face au Vieux-Port", 43.29461, 5.37462],
    ["Place de la Joliette", "Marseille 2e", "Les Docks", 43.304786, 5.365914],
  ]),
}
const titles = [
  "Ventes · courbe",
  "Ventes · barres",
  "Ventes · tableau",
  "Préparation du salon",
  "Devis et TVA",
  "Sélection italienne",
  "Réassort",
  "Inscriptions",
  "Menu du midi",
  "Prêts de livres",
  "Révisions",
  "Budget du festival",
  "Message aux visiteurs",
  "Recette",
  "Températures",
  "Catalogue",
  "Impression",
  "Conversion",
  "Étapes à vélo",
  "Fréquentation du musée",
]

const gallery = {
  ...sales,
  id: "dinner",
  body: [
    { type: "Text", id: "name", tone: "title", text: "Trois idées pour ce soir" },
    {
      type: "Carousel",
      id: "selection",
      items: ["alba", "forno", "piazza"].map((asset, i) => ({
        id: asset,
        type: "Image",
        asset,
        alt: [
          "Maison Alba · Farfalle au pesto",
          "Forno · Tagliatelles aux champignons",
          "Piazza · Pizza au feu de bois",
        ][i],
      })),
    },
    { type: "Action", id: "open", label: "Voir en grand", action: "expand" },
  ],
}
const invoice = {
  ...sales,
  id: "draft",
  body: [
    { type: "Text", id: "title", tone: "title", text: "Brouillon de facture" },
    {
      type: "Container",
      layout: "row",
      id: "info",
      items: [
        { type: "Metric", id: "budget", label: "Budget prévu", value: 2000, unit: "EUR" },
        { type: "Metric", id: "deposit", label: "Acompte reçu", value: 600, unit: "EUR" },
      ],
    },
    { type: "Progress", id: "paid", label: "Budget déjà versé", value: 30 },
    { type: "Form", id: "amount", label: "Prestation HT (€)", amount: 1500, tax: 20 },
    {
      type: "Text",
      tone: "muted",
      id: "note",
      text: "Le total TTC est calculé avant déduction de l’acompte. Aucun envoi.",
    },
  ],
}
const samples = [
    sales,
    gallery,
    invoice,
    measured,
    ...examples.map((node) => ({
      type: "KabyCard",
      id: "demo_" + node.id,
      version: "0.9",
      revision: 0,
      source: { kind: "demo", label: "Exemple local" },
      body: [node],
    })),
  ],
  names = ["Ventes", "Restaurants", "Facture", "Campagne réelle"]
const pretty = (v) => JSON.stringify(v, null, 2)
function Lab() {
  const [panel, setPanel] = React.useState(null)
  const [scenario, chooseCase] = React.useState(() => {
    try {
      const n = Number(sessionStorage.getItem("kc02-case"))
      return cases[n] ? n : 0
    } catch {
      return 0
    }
  })
  const [apple, switchSource] = React.useState(() => {
    try {
      return sessionStorage.getItem("kc02-source") === "apple"
    } catch {
      return false
    }
  })
  function sequence(n, local = false) {
    return local
      ? live
          .slice(n < 3 ? 0 : n, n + 1)
          .filter((t) => t.startsWith("```kaby-ui"))
          .map((t) => decode(t.split("\n")[1]))
      : cases.slice(n < 3 ? 0 : n, n + 1).map((c) => c.response)
  }
  function replay(n, local = apple) {
    const next = sequence(n, local)
    chooseCase(n)
    choose(-1)
    set(next)
    write(next.length ? pretty(next.at(-1)) : "")
    fail("")
    try {
      sessionStorage.setItem("kc02-case", String(n))
      sessionStorage.setItem("kc02-source", local ? "apple" : "reference")
    } catch {
      /* Preview without storage. */
    }
  }
  const [i, choose] = React.useState(
      preview === "studio"
        ? -5
        : preview === "kanban"
          ? 4
          : location.hash === "#paris" || preview === "paris"
            ? -2
            : -1,
    ),
    [events, set] = React.useState(() =>
      i === 4 ? [samples[4]] : cities[i] ? [cities[i]] : sequence(scenario, apple),
    ),
    [text, write] = React.useState(() => pretty(events.at(-1)) ?? ""),
    [error, fail] = React.useState(""),
    [dark, theme] = React.useState(false),
    [room, switchRoom] = React.useState("A")
  function reset(j) {
    if (cities[j]) {
      choose(j)
      set([cities[j]])
      write(pretty(cities[j]))
      fail("")
      return
    }
    if (j === -1) return replay(scenario)
    choose(j)
    set([samples[j]])
    write(pretty(samples[j]))
    fail("")
  }
  function apply(raw) {
    try {
      const obj = decode(raw)
      if (obj.type === "KabyCard") set([obj])
      else {
        let card = events[0]
        for (const e of events.slice(1)) card = patch(card, e.ops)
        if (card.id !== obj.target || card.revision !== obj.baseRevision)
          throw Error("La cible ou la révision ne correspond pas à la carte affichée.")
        patch(card, obj.ops)
        set([...events, obj])
      }
      write(pretty(obj))
      fail(obj.type === "KabyCard" ? "Carte appliquée." : "Révision appliquée.")
    } catch (e) {
      fail("JSON refusé · " + e.message.slice(0, 200))
    }
  }
  let kind
  try {
    kind = JSON.parse(text)?.type
  } catch {
    kind = null
  }
  const isPatch = kind === "KabyPatch"
  const nodes = React.useMemo(
    () =>
      events.map((event, j) => {
        const idx = cases.findIndex((c) => JSON.stringify(c.response) === JSON.stringify(event))
        return {
          kind: "assistant",
          messageId: `demo-${j}`,
          blocks: [
            { kind: "text", text: idx < 0 ? "```kaby-ui\n" + JSON.stringify(event) + "\n```" : fences[idx] },
          ],
        }
      }),
    [events],
  )
  const useDemoChat = (selector) => selector({ legacy: { nodes } })
  const portal = (id, node) => createPortal(node, document.getElementById(id))
  return (
    <>
      <style>{css}</style>
      <header>
        <strong>
          KabyCard <small>0.12</small>
        </strong>
        <div>
          <button
            type="button"
            onClick={() => {
              switchRoom(room === "A" ? "B" : "A")
              reset(i)
            }}
          >
            Conversation {room} ⇄
          </button>
          <button
            type="button"
            onClick={() => {
              theme(!dark)
              document.documentElement.dataset.kbTheme = dark ? "light" : "dark"
            }}
          >
            {dark ? "Clair" : "Sombre"}
          </button>
        </div>
      </header>
      {portal(
        "commands",
        <>
          {preview && (
            <style>{`#commands nav button:nth-child(n+3):nth-last-child(n+5),#commands .steps,#commands .kc-lab-actions,#commands .lead{display:none}#commands nav{display:flex;gap:5px;flex-wrap:wrap}#commands nav button{flex:0 1 auto}#commands p{font-size:13px;opacity:.8}#commands nav .studio{order:-1}.replay{margin-top:12px;font-size:14px}.replay summary{cursor:pointer}.replay button{display:block;text-align:left;margin:6px 0;white-space:normal}`}</style>
          )}
          <nav>
            <button
              type="button"
              className={i >= 4 ? "primary" : ""}
              aria-pressed={i >= 4}
              onClick={() => reset(4)}
            >
              {preview ? "Kanban" : "Bibliothèque"}
            </button>
            <button type="button" onClick={() => setPanel({ board: true })}>
              Mes widgets
            </button>
            <button type="button" aria-pressed={i === -1} onClick={() => replay(0)}>
              20 demandes
            </button>
            {names.map((name, j) => (
              <button type="button" key={name} aria-pressed={i === j} onClick={() => reset(j)}>
                {name}
              </button>
            ))}
            <button type="button" aria-pressed={i === -2} onClick={() => reset(-2)}>
              Paris à deux
            </button>
            <button type="button" aria-pressed={i === -3} onClick={() => reset(-3)}>
              Lyon
            </button>
            <button type="button" aria-pressed={i === -4} onClick={() => reset(-4)}>
              Marseille
            </button>
            <button type="button" className="studio" aria-pressed={i === -5} onClick={() => reset(-5)}>
              Studio
            </button>
          </nav>
          {i === -5 && (
            <details className="replay">
              <summary>Rejouer les 3 demandes traitées par Apple Intelligence</summary>
              {layouts.map((x, j) => (
                <button
                  type="button"
                  key={x.request}
                  aria-pressed={events.length === j + 2}
                  onClick={() => set([studio, ...playback.slice(0, j + 1)])}
                >
                  {j + 1}. {x.request}
                </button>
              ))}
              <button type="button" onClick={() => reset(-5)}>
                Retour au départ
              </button>
            </details>
          )}
          {i === -2 && <p>Photos créditées sur les fiches · notes et disponibilités non vérifiées.</p>}
          {i >= 4 && (
            <div className="steps">
              <select aria-label="Composant" value={i} onChange={(e) => reset(Number(e.target.value))}>
                {examples.map((n, j) => (
                  <option key={n.id} value={j + 4}>
                    {
                      [
                        "Kanban",
                        "Calendrier",
                        "Chronologie",
                        "Organigramme",
                        "Indicateur",
                        "Anneau",
                        "Histogramme",
                        "Carte de chaleur",
                        "Radar",
                        "Géographie",
                        "Galerie",
                        "Comparateur",
                        "Questionnaire",
                      ][j]
                    }{" "}
                    · {n.title || n.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          {i === -1 && (
            <div className="steps">
              <button
                type="button"
                aria-pressed={!apple}
                onClick={() => {
                  switchSource(false)
                  replay(scenario, false)
                }}
              >
                Référence
              </button>
              <button
                type="button"
                aria-pressed={apple}
                onClick={() => {
                  switchSource(true)
                  replay(scenario, true)
                }}
              >
                Rejeu IA du Mac
              </button>
              <select aria-label="Demande" value={scenario} onChange={(e) => replay(Number(e.target.value))}>
                {titles.map((title, j) => (
                  <option key={title} value={j}>
                    {j + 1} / 20 · {title}
                  </option>
                ))}
              </select>
            </div>
          )}
          {i >= -2 && i < 4 && (
            <p className="lead">
              {i === -1
                ? cases[scenario].prompt
                : [
                    "Montre-moi les ventes de la semaine.",
                    "Une table italienne pour deux à Paris ?",
                    "Calcule la TVA sur cette prestation.",
                    "Quels résultats a donnés le test du modèle local ?",
                  ][i === -2 ? 1 : i]}
            </p>
          )}
          <div className="kc-lab-actions">
            {i === -1 && (
              <>
                <button type="button" className="primary" onClick={() => replay((scenario + 1) % 20)}>
                  {scenario === 0
                    ? "Passer en barres"
                    : scenario === 1
                      ? "Ajouter le tableau"
                      : scenario === 19
                        ? "Recommencer"
                        : "Demande suivante"}
                </button>
                {scenario > 0 && (
                  <button type="button" onClick={() => replay(scenario - 1)}>
                    Précédente
                  </button>
                )}
              </>
            )}
            {i === 0 && events.length === 1 && events[0].id === "sales" && (
              <button type="button" className="primary" onClick={() => apply(pretty(comparison))}>
                Comparer avec la semaine précédente
              </button>
            )}
            {events.length > 1 && i !== -1 && (
              <button
                type="button"
                onClick={() => {
                  set(events.slice(0, -1))
                  write(pretty(events.at(-2)))
                  fail("")
                }}
              >
                Annuler la révision
              </button>
            )}
            {i >= 4 ? (
              <button type="button" onClick={() => reset(i === samples.length - 1 ? 4 : i + 1)}>
                Composant suivant →
              </button>
            ) : (
              <button type="button" onClick={() => reset(i)}>
                Réinitialiser
              </button>
            )}
          </div>
        </>,
      )}
      {portal(
        "kc-result",
        !events.length ? (
          <p role="status">{live[scenario]}</p>
        ) : (
          events.map((event, j) => (
            <Fence
              key={j}
              openPanel={setPanel}
              useChat={useDemoChat}
              sessionId={"atelier-" + room}
              code={JSON.stringify(event)}
              streaming={false}
            >
              Carte non prise en charge.
            </Fence>
          ))
        ),
      )}
      {portal(
        "editor",
        panel?.board ? (
          <div className="lab-dock">
            <div className="source">
              <b>KabyCard</b>
              <button type="button" onClick={() => setPanel(null)}>
                Fermer
              </button>
            </div>
            <Board />
          </div>
        ) : panel && panel.scope === `kabycard:0.2:atelier-${room}` && events[0]?.id === panel.id ? (
          <div className="lab-dock">
            <div className="source">
              <b>KabyCard</b>
              <button type="button" onClick={() => setPanel(null)}>
                Fermer
              </button>
            </div>
            <Panel
              sessionId={"atelier-" + room}
              useChat={useDemoChat}
              useTabInfo={() => ({ tab: { navigation: { params: panel } } })}
            />
          </div>
        ) : cities[i] || (i === 4 && preview) ? (
          <style>
            {
              ".work:has(#editor > style){grid-template-columns:minmax(0,1fr);max-width:1130px;margin-inline:auto}#editor:has(> style){display:none}"
            }
          </style>
        ) : i >= 4 ? (
          <Demo />
        ) : !events.length ? (
          <p>Réponse en texte simple · aucune carte générée pour cette demande.</p>
        ) : (
          <>
            <div className="source">
              <b>{isPatch ? "Patch JSON" : "Carte JSON"}</b>
              <button
                type="button"
                onClick={() => {
                  write(pretty(events[0]))
                  fail("")
                }}
              >
                Source initiale
              </button>
            </div>
            <textarea
              spellCheck={false}
              aria-label="JSON"
              value={text}
              onChange={(e) => {
                write(e.target.value)
                fail("")
              }}
            />
            <div role="status">{error}</div>
            <div className="kc-lab-actions">
              <button type="button" className="primary" onClick={() => apply(text)}>
                {isPatch
                  ? "Appliquer le patch"
                  : events.length > 1
                    ? "Remplacer la carte et ses révisions"
                    : "Appliquer le JSON"}
              </button>
              <button
                type="button"
                onClick={() => {
                  write(pretty(events.at(-1)))
                  fail("")
                }}
              >
                Rétablir le texte
              </button>
            </div>
            <p>
              Rejeu hors ligne · 20 réponses préparées par IA, sans génération en direct. Modifier la carte
              complète remplace ses révisions.
            </p>
          </>
        ),
      )}
    </>
  )
}
createRoot(document.querySelector("#lab")).render(<Lab />)
