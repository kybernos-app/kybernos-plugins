import fs from "node:fs"
import { createRequire } from "node:module"
import { validate } from "./src/contract.js"

const require = createRequire(import.meta.url)
const { buildSync } = require("esbuild")
const opts = {
  // Match the installed bundle even outside the server checkout.
  tsconfigRaw: { compilerOptions: { alwaysStrict: true } },
  bundle: true,
  write: false,
  loader: { ".css": "text" },
  minify: true,
  legalComments: "inline",
  define: { "process.env.NODE_ENV": '"production"' },
}
// First: the host half imports it.
const face = buildSync({ ...opts, minify: false, entryPoints: ["src/face-html.jsx"], alias: { react: "./src/html.js" }, format: "esm" }).outputFiles[0].text
fs.writeFileSync("face-html.js", "// Built by build.mjs from src/face-html.jsx, src/face.jsx and src/face.css. Do not edit.\n" + face)
// Then the same pages for the web app of a team: the drawing, and one sheet (the policy of that app allows no inline style).
const web = "../kybernos-webapp-creator/templates/tables/"
const team = buildSync({ ...opts, minify: false, entryPoints: ["src/team.jsx"], alias: { react: "./src/html.js" }, format: "esm" }).outputFiles[0].text
fs.writeFileSync(web + "lib/team-draw.mjs", "// Built by packages/kybernos-adaptive-ui/build.mjs from its src/team.jsx and what that imports. Do not edit.\n" + team)
fs.writeFileSync(web + "public/team.css", "/* Built by packages/kybernos-adaptive-ui/build.mjs from its src/face.css, app.css and team.css. Do not edit. */\n" + ["face", "app", "team"].map((n) => fs.readFileSync(`src/${n}.css`, "utf8")).join(""))
const { comparison, sales } = await import("./index.js")
const body = buildSync({ ...opts, entryPoints: ["src/view.jsx"], external: ["react"], format: "cjs" })
  .outputFiles[0].text
// a fault disables this plugin, never the page (AGENTS.md rule 2, scripts/test-client-factory-guard.mjs)
fs.writeFileSync(
  "client.js",
  `window.__ModuleLoader__.load({id:'@local/kybernos-adaptive-ui',factory(require){const off=(e)=>{try{console.error('[kybernos-adaptive-ui] load failed: plugin disabled, GUI preserved',e)}catch(e2){}};try{const module={exports:{}};const kbHelpPill=(h)=>(typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-adaptive-ui' }) : null);${body}\nreturn {inject:['slots','sidebarRightTabs','sidebarRight','sessions','conversation'],apply(ctx){try{return module.exports.apply(ctx)}catch(e){off(e)}}}}catch(e){off(e);return{apply(){}}}}});`,
)
const runs = JSON.parse(fs.readFileSync("live.json", "utf8"))
const counts = { KabyCard: 0, KabyPatch: 0, Text: 0 }
for (const response of runs) {
  const kind = response.startsWith("```kaby-ui") ? JSON.parse(response.split("\n")[1]).type : "Text"
  if (!Object.hasOwn(counts, kind)) throw Error("Unknown response")
  counts[kind]++
}
const labels = ["Cartes", "Révisions", "Texte"],
  values = Object.values(counts)
const measured = validate({
  type: "KabyCard",
  version: sales.version,
  source: { kind: "tool", label: "Analyse locale · réponses du Mac" },
  id: "measured",
  revision: 0,
  body: [
    { type: "Text", id: "heading", tone: "title", text: "Résultats du modèle local" },
    { type: "Metric", id: "total", label: "Demandes testées", value: runs.length, unit: "count" },
    { type: "Chart", id: "chart", variant: "bar", labels, values },
    {
      type: "Table",
      id: "details",
      columns: ["Réponse", "Nombre"],
      rows: labels.map((v, i) => [v, values[i]]),
    },
  ],
})
for (const [name, value] of Object.entries({ sales, comparison, measured }))
  fs.writeFileSync(`${name}.json`, JSON.stringify(value, null, 2) + "\n")
if (fs.existsSync("src/lab.jsx")) {
  const js = buildSync({
    ...opts,
    nodePaths: process.env.NODE_PATH?.split(":") ?? [],
    entryPoints: [process.argv.includes('--direct') ? 'src/live-preview.jsx' : 'src/lab.jsx'],
    format: "iife",
  }).outputFiles[0].text
  const tokens = fs.readFileSync("src/tokens.css", "utf8")
  const licenses = ["react", "react-dom", "scheduler"]
    .map((n) =>
      fs.readFileSync(require.resolve(n + "/package.json").replace("package.json", "LICENSE"), "utf8"),
    )
    .join("\n")
  fs.mkdirSync("review", { recursive: true })
  if(process.argv.includes('--direct')) {
    fs.writeFileSync('review/Direct.html',`<!doctype html><html lang="fr" data-kb-theme="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>KabyCard · Direct</title><style>${tokens}</style><body><div id="lab"></div><script>${js.replaceAll('</script','<\\/script')}</script></body></html><!--${licenses.replaceAll('--','—')}-->`)
    process.exit(0)
  }
  const replay = process.argv.includes("--paris")
  const studio = process.argv.includes("--studio")
  fs.writeFileSync(
    studio
      ? "review/studio.html"
      : process.argv.includes("--kanban")
        ? "review/kanban.html"
        : replay
          ? "review/paris.html"
          : "review/index.html",
    `<!doctype html><html lang="fr" data-preview="${studio ? "studio" : replay ? "paris" : process.argv.includes("--kanban") ? "kanban" : ""}" data-kb-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KabyCard · Studio</title><style>${tokens}</style></head><body><div id="lab"></div><main class="work"><article><div id="commands"></div><div id="kc-result"></div></article><aside id="editor"></aside></main><script>${js.replaceAll("</script", "<\\/script")}</script></body></html><!--${licenses.replaceAll("--", "—")}-->`,
  )
}
