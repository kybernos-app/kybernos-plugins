import React from "react"
import { createRoot } from "react-dom/client"
import { apply } from "./view.jsx"
import { vaultDraft } from "../vault-guide.js"
import {sources,requestFor} from './sources.js'
import css from "./live-preview.css"
import { intent } from "./live-intent.js"
const sessionId = "preview",
  binding = { sessionId }
const choices = {
  fx: ["Marchés", "Kraken", "Affiche-moi l’EUR/USD en direct."],
  weather: ["Météo", "Open-Meteo", "Météo à Paris"],
  stats: ["Référence", "Frankfurter", "Montre les taux EUR/USD des 30 derniers jours."],
  inventory: ["Stocks", "Simulation", "Simule un suivi de stock."],
  sales: ["Ventes", "Simulation", "Simule les ventes en barres."],
}
function Preview() {
  const [feed, select] = React.useState("fx"),
    [dark, theme] = React.useState(true),
    [query, type] = React.useState(""),
    [error, warn] = React.useState(""),
    [turns, change] = React.useState([{ q: choices.fx[2], view: "line" }]),
    [panel, set] = React.useState(null),
    [draft, write] = React.useState("")
  const registry = React.useMemo(() => {
    const result = {}
    apply({
      slots: {
        inject: (_, f) => f(),
        register: ({ key }, component) => {
          result[key] = component
        },
      },
      sidebarRightTabs: { register: () => {} },
      effect: (f) => f(),
      sidebarRight: { openContent: (_, params) => set(params),openTab:()=>set({}) },
      sessions: {
        binding: () => binding,
        scope: () => ({
          get: () => ({
            input: {
              requestDraftInitialization: (b, { prompt }) => {
                if (b !== binding || (prompt !== vaultDraft&&!sources.some(s=>requestFor(s.label)===prompt)&&!prompt.startsWith('Action KabyCard · ')) || document.querySelector("#draft")?.value)
                  return "kept"
                write(prompt)
                return "applied"
              },
            },
          }),
        }),
      },
    })
    return result
  }, [])
  const Fence = registry["kaby-ui"],
    Panel = registry["@local/kybernos-adaptive-ui/card"]
  const [sequence,nextCard]=React.useReducer(n=>n+1,0)
  const cardId=`card_${feed}_${sequence}`
  function ask(q) {
    const r = intent(q, feed)
    if (!r)
      return warn("Commande non reconnue. Essaie « météo Paris », « EUR/USD en direct » ou « en tableau ».")
    if (r.feed === feed && turns.length >= 64)
      return warn("Limite de révisions atteinte. Choisis une nouvelle source.")
    type("")
    warn("")
    const turn = { q, view: r.view }
    if (r.feed !== feed) {
      nextCard()
      select(r.feed)
      set(null)
      change([turn])
    } else change([...turns, turn])
  }
  const [, label] = choices[feed],
    demo = label === "Simulation"
  const events = [
    {
      type: "KabyCard",
      version: "0.9",
      source: { kind: demo ? "demo" : "public", label },
      id: cardId,
      revision: 0,
      body: [{ type: "Live", id: "market", feed, view: turns[0].view, preset:'auto' }],
    },
  ]
  for (const [i, t] of turns.slice(1).entries())
    events.push({
      type: "KabyPatch",
      version: "0.9",
      target: cardId,
      baseRevision: i,
      ops: [
        { op: "test", path: "/body/0/id", value: "market" },
        { op: "replace", path: "/body/0/view", value: t.view },
      ],
    })
  if(location.hash==='#table-test'){
    events[0]={type:'KabyCard',id:'adaptive',version:'0.9',revision:0,source:{kind:'demo',label:'Simulation'},body:[{type:'Table',id:'rows',columns:['Agence','Ventes (€)','Latitude','Longitude'],rows:[['Paris',110,48.8566,2.3522],['Lyon',160,45.764,4.8357],['Nice',94,43.7102,7.262]],view:'auto',job:'field'}]}
  }
  if(location.hash==='#report-test')events[0]={type:'KabyCard',id:'report',version:'0.9',revision:0,source:{kind:'tool',label:'Bilan · Gmail · 16-12-2026 10h05 Paris'},body:[{type:'Table',id:'rows',columns:['Catégorie','Nombre'],rows:[['Lus',22],['Non lus',7]],view:'auto'}]}
  const nodes = events.map((event, i) => ({
    kind: "assistant",
    messageId: `m${i}`,
    blocks: [{ kind: "text", text: "```kaby-ui\n" + JSON.stringify(event) + "\n```" }],
  }))
  const useChat = (fn) => fn({ legacy: { nodes } })
  return (
    <>
      <style>{css}</style>
      <header>
        <strong>
          KabyCard <span>/ Direct</span>
        </strong>
        <button
          onClick={() => {
            document.documentElement.dataset.kbTheme = dark ? "light" : "dark"
            theme(!dark)
          }}
        >
          {dark ? "Mode clair" : "Mode sombre"}
        </button>
      </header>
      <nav>
        {Object.entries(choices).map(([k, [name]]) => (
          <button
            key={k}
            aria-pressed={k === feed}
            onClick={() => {
              if (k !== feed) ask(k === "stats" ? "Historique EUR/USD" : choices[k][2])
            }}
          >
            {name}
          </button>
        ))}
      </nav>
      <form
        style={{ display: "flex", gap: 6 }}
        onSubmit={(e) => {
          e.preventDefault()
          ask(query)
        }}
      >
        <input
          style={{
            minWidth: 0,
            flex: 1,
            padding: 12,
            borderRadius: 12,
            background: "var(--soft)",
            color: "inherit",
            font: "inherit",
            border: "1px solid var(--soft)",
          }}
          aria-label="Commande locale"
          placeholder="Ex. Passe en chandeliers"
          maxLength={140}
          value={query}
          onChange={(e) => type(e.target.value)}
        />
        <button
          style={{
            borderRadius: 12,
            border: 0,
            padding: "0 14px",
            background: "#95e0c3",
            color: "#112520",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Afficher
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <main key={feed}>
        <div className="bubble">{turns.at(-1).q}</div>
        <b>Kaby</b>
        <Fence key={feed} sessionId={sessionId} useChat={useChat} code={JSON.stringify(events[0])} />
        {events.length > 1 && (
          <div className="revision">
            <Fence sessionId={sessionId} useChat={useChat} code={JSON.stringify(events.at(-1))} />
          </div>
        )}
        <footer>
          Commandes locales, sans IA · EUR/USD, météo Paris, historique EUR/USD, simule les stocks ou les
          ventes. Les flux publics démarrent à ta demande.
        </footer>
      </main>
      {draft && (
        <section>
          <label>
            Brouillon local · aucun envoi
            <textarea id="draft" value={draft} onChange={(e) => write(e.target.value)} />
          </label>
          <button onClick={() => write("")}>Effacer</button>
        </section>
      )}
      {panel && (
        <aside>
          <button onClick={() => set(null)}>Fermer le panneau</button>
          <Panel
            sessionId={sessionId}
            useChat={useChat}
            useTabInfo={() => ({ tab: { navigation: { params: panel } } })}
          />
        </aside>
      )}
    </>
  )
}
document.documentElement.dataset.kbTheme = "dark"
createRoot(document.querySelector("#lab")).render(<Preview />)
