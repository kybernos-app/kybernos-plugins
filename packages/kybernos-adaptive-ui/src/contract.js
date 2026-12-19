import * as biz from "./biz.js"
import * as viz from "./viz.js"
import * as extra from "./extra.js"
import { BUCKETS, viewId } from "./trade.js"
import { appId } from "./app.js"
const extensions = [biz, viz, extra]
export const examples = extensions.flatMap((x) => x.examples)
const publicFeeds = { fx: "Kraken", stats: "Frankfurter", weather: "Open-Meteo" }
// The same closed field list drives the prompt, validation and patch permissions.
const appearance={"palette?":["classique","océan","violet"],"density?":["normal","compact","aéré"]}
const fields = {
  ...biz.schemas,
  ...viz.schemas,
  ...extra.schemas,
  Text: { text: "string", "tone?": ["title", "muted", "body"] },
  Container: { items: "Node[]", "layout?": ["row", "stack"] },
  Metric: { label: "string", value: "number", "unit?": ["EUR", "%", "count"] },
  Chart: { ...appearance, labels: "string[]", values: "number[]", "previous?": "number[]", variant: ["line", "bar"], "preset?": ["auto"], "display?":["chart","table"] },
  Live: { ...appearance, feed: [...Object.keys(publicFeeds), "inventory", "sales", "vault"], view: ["line", "candle", "bar", "table"], "preset?": ["auto"], "minutes?":[15,30,60,90], "overlay?":["MM50 + tendance","MM50","tendance","sans indicateur"], "grant?": "string", "label?": "string", "unit?": "string", "every?": [15, 30, 60, 300] },
  Image: { asset: ["alba", "forno", "piazza"], alt: "string" },
  Carousel: { items: "Image[]" },
  Table: { ...appearance, columns: "string[]", rows: "(string|number)[][]", "view?":["table","bar","line","map","dashboard","auto"], "job?":["general","sales","field","analyst"] },
  Record: { record: "string" },
  View: { view: "string", "show?": [...BUCKETS] },
  App: { app: "string" },
  Explore: {
    title: "string", columns: "string[]", rows: "(string|number)[][]",
    measure: "number", group: "number", series: "number", unit: "string",
    views: "string[]", "filters?": "(string|number)[][]",
  },
  Form: { label: "string", amount: "number", tax: "number" },
  Progress: { label: "string", value: "number 0..100" },
  Action: { label: "string", action: ["expand", "panel", "compare"] },
}
const limits = { nodes: 100, depth: 8, arrayLength: 256, stringLength: 4096, operations: 32 }
const idPattern = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/
const credentialId = /^(?:sk-|ghp_|github_pat_|xox[baprs]-|AKIA|bearer[-_]|token[-_]|api[-_]?key[-_])/i
export const versions = Object.freeze(["0.2", "0.3", "0.5", "0.6", "0.7", "0.8", "0.9"])
const sourceKinds = ["demo", "user", "tool", "public", "vault", "connector", "tables"]
const vaultGrant = /^kvf_[A-Za-z0-9_-]{22}$/
const recordHandle = /^kbr_[A-Za-z0-9_-]{22}$/
const sourceLength = 120

export const catalog = {
  root: { type: "KabyCard", version: "0.2", id: "uniqueId", revision: 0, body: "Node[]" },
  versions,
  source: {
    kind: [...sourceKinds],
    label: `Plain display name, 1..${sourceLength} characters. No URLs, identifiers or secrets.`,
  },
  node: "Use type and id plus only the fields listed for that type. ? means optional; arrays of choices are enums.",
  ids: `Unique across root and nodes: ${idPattern.source}`,
  fields: structuredClone(fields),
  live: {
    publicFeeds: { ...publicFeeds },
    rules: "0.9 only. For public feeds use source kind public and exact provider label above. For inventory and sales use demo. Feed vault only with a grant returned by vault_feed: source kind vault, grant, label, unit and every exactly as returned; never otherwise. Only fx supports candle, minutes and overlay. Patch presentation only, never feed.",
  },
  record: "0.9 only. The card hubspot_record returned, alone in the body, source kind connector label HubSpot. Never invent a handle, never patch.",
  view: "0.9 only. Only the block show_business_view or make_widget returned, copied exactly: alone in the body, source kind tables. Patch show only.",
  app: "0.9 only. Only the block make_app returned, copied exactly: alone in the body, source kind tables. Never patch: call make_app again.",
  limits: { ...limits },
  rules:
    "Source required except in 0.2 where forbidden. Finite numbers, nonempty arrays. Match chart series to labels and row widths to columns. Plain text only. New in 0.8: Kanban 2-8 columns; cards [name,detail,column name]. Calendar month YYYY-MM events [day number,HH:mm,name] Paris. Timeline sorted milestones [YYYY-MM-DD,name,detail]. Hierarchy members [name,role,parent index] root -1, parents first. GeoMap points [name,latitude,longitude]. Gallery demo only distinct alba,forno,piazza with matching captions. Compare exactly two options, rows [criterion,left,right]. Questionnaire rows [question,2 to 6 distinct text choices]. Plot values nonnegative, one per label (16 max labels); histogram pre-binned, heatmap requires rowLabels and flattened row-major values, radar requires max and 3+ axes. No other variant takes max or rowLabels.",
  explore: "0.9 only. 3..6 unique columns, 1..60 full rows. Zero-based indices: measure is numeric, all other columns are string dimensions. group and series are distinct dimensions. Pick 1..4 distinct views from metrics, bars, trend, table. filters defaults to []: [dimension index, exact existing string] once per filtered dimension.",
  patch:
    "Match the card version. Array of {op,path,value}. Optional test on /id or a node id. add or replace whole node data fields, e.g. /body/0/items/1/variant. Only Explore permits whole-node replace at its path with unchanged id and type. Only add at /body/- can append one complete new node. Never replace body or change source, items, type, id, version or revision.",
}

function check(ok, path, reason) {
  if (!ok) throw new TypeError(`${path}: ${reason}`)
}

function record(value, path) {
  check(
    value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype,
    path,
    "expected a JSON object",
  )
}

function shape(value, path, required, optional = []) {
  record(value, path)
  for (const key of required) check(Object.hasOwn(value, key), `${path}/${key}`, "required")
  for (const key of Reflect.ownKeys(value)) {
    check(required.includes(key) || optional.includes(key), path, "unknown field")
  }
}

function list(value, path, min = 1, max = limits.arrayLength) {
  check(
    Array.isArray(value) && value.length >= min && value.length <= max,
    path,
    `expected array of length ${min}..${max}`,
  )
  for (let i = 0; i < value.length; i++) check(Object.hasOwn(value, i), path, "missing element")
}

function data(value, rule, path) {
  if (Array.isArray(rule)) {
    check(rule.includes(value), path, `expected ${rule.join(" | ")}`)
  } else if (rule.endsWith("[]")) {
    list(value, path, rule === "(string|number)[][]" ? 0 : 1)
    for (const [i, item] of value.entries()) data(item, rule.slice(0, -2), `${path}/${i}`)
  } else if (rule === "string" || (rule === "(string|number)" && typeof value === "string")) {
    check(typeof value === "string" && value.length <= limits.stringLength, path, "expected bounded text")
  } else {
    check(Number.isFinite(value), path, "expected finite number")
    if (rule === "number 0..100") check(value >= 0 && value <= 100, path, "outside 0..100")
  }
}

function validateExplore(node, path) {
  const { columns, rows, measure, group, series, views, filters = [] } = node
  list(columns, `${path}/columns`, 3, 6)
  check(new Set(columns).size === columns.length, path, "duplicate column")
  const index = (i) => Number.isInteger(i) && i >= 0 && i < columns.length
  const dimension = (i) => index(i) && i !== measure
  check(index(measure), path, "invalid measure index")
  check(dimension(group) && dimension(series) && group !== series, path, "expected distinct dimensions")
  list(rows, `${path}/rows`, 1, 60)
  for (const [i, row] of rows.entries()) {
    check(row.length === columns.length, `${path}/rows/${i}`, "row width must match columns")
    row.forEach((value, j) => check(
      j === measure ? Number.isFinite(value) : typeof value === "string",
      `${path}/rows/${i}/${j}`, "expected numeric measure or text dimension",
    ))
  }
  list(views, `${path}/views`, 1, 4)
  check(new Set(views).size === views.length, path, "duplicate view")
  for (const view of views) data(view, ["metrics", "bars", "trend", "table"], `${path}/views`)
  const seen = new Set()
  for (const pair of filters) {
    const [i, value] = pair
    check(pair.length === 2 && dimension(i) && !seen.has(i), `${path}/filters`, "expected one pair per dimension")
    check(rows.some((row) => row[i] === value), `${path}/filters`, "unknown dimension value")
    seen.add(i)
  }
}

import {snapshotSource} from './sources.js'
function validateSource(source) {
  shape(source, "/source", ["kind", "label"])
  data(source.kind, sourceKinds, "/source/kind")
  const { label } = source
  check(typeof label === "string" && label.length <= sourceLength, "/source/label", "expected bounded text")
  // A display name, not a locator or an opaque reference to the underlying data.
  const name = label.normalize("NFKC")
  check(
    /\p{L}/u.test(name) &&
      /^[\p{L}\p{M}\p{N} '’(),&·–—:;«»-]+$/u.test(name) &&
      !/[:;](?! )|\b(?:https?|file|javascript|data|mailto|ftp|tel) *:/i.test(name) &&
      !/\b(?:bearer|token|password|secret|api[ -]?key|sk-|ghp-|github-pat|xox[baprs]-|AKIA|id[ -])/i.test(
        name,
      ) &&
      !/[a-z0-9-]{24,}|[a-f0-9]{16,}|\d{8,}/i.test(name),
    "/source/label",
    "expected a display name without URLs, identifiers or credentials",
  )
}

export function validate(card) {
  return validateTree(card, false)
}

function validateTree(card, subtree) {
  const ids = new Set()
  let hasLive = false
  let hasRecord = false
  let hasView = false
  function identify(id, path) {
    check(
      typeof id === "string" && idPattern.test(id) && !ids.has(id),
      `${path}/id`,
      "invalid or duplicate id",
    )
    ids.add(id)
  }

  function visit(nodes, path, depth, imagesOnly = false) {
    list(nodes, path)
    check(depth <= limits.depth, path, "too deeply nested")
    nodes.forEach((node, i) => {
      const here = `${path}/${i}`
      record(node, here)
      const { type } = node
      check(typeof type === "string" && Object.hasOwn(fields, type), here, "unknown node type")
      check(!imagesOnly || type === "Image", here, "expected Image")
      const required = ["id", "type"]
      const optional = []
      for (const name of Object.keys(fields[type])) {
        if (name.endsWith("?")) optional.push(name.slice(0, -1))
        else required.push(name)
      }
      shape(node, here, required, optional)
      check(ids.size <= limits.nodes, here, "too many nodes")
      identify(node.id, here)
      if (['Chart','Live','Table'].includes(type)&&['preset','palette','density','minutes','overlay','job','view','display'].some(k=>Object.hasOwn(node,k))) check(card.version==='0.9',here,'presets require 0.9')
      for (const key of Object.keys(node)) {
        if (key === "id" || key === "type") continue
        const rule = fields[type][key] ?? fields[type][`${key}?`]
        if (key === "items") visit(node.items, `${here}/items`, depth + 1, type === "Carousel")
        else data(node[key], rule, `${here}/${key}`)
      }
      for (const extension of extensions)
        if (Object.hasOwn(extension.schemas, type)) {
          check(["0.8", "0.9"].includes(card.version), here, "requires version 0.8 or later")
          extension.check(node)
        }
      if (type === "Explore") {
        check(card.version === "0.9", here, "requires version 0.9")
        validateExplore(node, here)
      }
      if (type === "Live") {
        check(card.version === "0.9", here, "requires version 0.9")
        check(node.view !== "candle" || node.feed === "fx", here, "candles require fx")
        check(node.feed==='fx'||(node.minutes===undefined&&node.overlay===undefined),here,'FX only')
        const provider = publicFeeds[node.feed]
        const keyed = node.feed === "vault"
        for (const key of ["grant", "label", "unit", "every"]) check(keyed || !Object.hasOwn(node, key), here, "vault feed fields only")
        if (keyed) {
          check(card.source.kind === "vault", here, "expected vault source")
          check(typeof node.grant === "string" && vaultGrant.test(node.grant), here, "expected a vault_feed grant")
          check(typeof node.label === "string" && node.label.trim() !== "" && node.label.length <= 80, here, "expected a short label")
          check(node.unit === undefined || node.unit.length <= 12, here, "expected a short unit")
          check(node.every !== undefined, here, "expected every")
          check(node.view !== "candle", here, "candles require fx")
        } else if (provider) {
          check(card.source.kind === "public" && card.source.label === provider, here, "expected public feed provider")
        } else check(card.source.kind === "demo", here, "expected demo source")
        hasLive = true
      }
      if (type === "Record") {
        check(card.version === "0.9", here, "requires version 0.9")
        check(card.source.kind === "connector" && card.source.label === "HubSpot", here, "expected connector source")
        check(recordHandle.test(node.record), here, "expected a hubspot_record handle")
        check(depth === 1 && nodes.length === 1, here, "a record is alone in its card")
        hasRecord = true
      }
      if (type === "View") {
        check(card.version === "0.9", here, "requires version 0.9")
        check(card.source.kind === "tables", here, "expected tables source")
        check(viewId.test(node.view), here, "expected a listed view")
        check(depth === 1 && nodes.length === 1, here, "a view is alone in its card")
        hasView = true
      }
      if (type === "App") {
        check(card.version === "0.9" && card.source.kind === "tables", here, "expected version 0.9 and tables source")
        check(appId.test(node.app), here, "expected an App of make_app")
        check(depth === 1 && nodes.length === 1, here, "an App is alone in its card")
        hasView = true
      }
      if (type === "Chart") {
        check(
          node.labels.length === node.values.length &&
            (!node.previous || node.previous.length === node.values.length),
          here,
          "chart series must match labels",
        )
      }
      if (type === "Table") {
        check(
          node.rows.every((row) => row.length === node.columns.length),
          here,
          "row width must match columns",
        )
      }
    })
  }

  const required = ["type", "version", "id", "revision", "body"]
  if (card?.version !== "0.2") required.push("source")
  shape(card, "card", required)
  check(card.type === "KabyCard" && versions.includes(card.version), "card", "unsupported KabyCard version")
  if (card.version !== "0.2") validateSource(card.source)
  check(
    Number.isSafeInteger(card.revision) && card.revision >= 0,
    "/revision",
    "expected nonnegative safe integer",
  )
  identify(card.id, "card")
  visit(card.body, "/body", 1)
  if (hasLive) for (const id of ids) check(!credentialId.test(id), "/id", "unexpected credential prefix")
  if (!subtree) check(card.source?.kind !== "public" || hasLive, "/source", "public requires a Live feed")
  if (!subtree) check(card.source?.kind !== "vault" || hasLive, "/source", "vault requires a Live feed")
  if (!subtree) check(card.source?.kind !== "connector" || hasRecord, "/source", "connector requires a Record")
  if (!subtree) check(card.source?.kind !== "tables" || hasView, "/source", "tables requires a View or an App")
  if(!subtree)snapshotSource(card)
  return card
}

export function patch(card, ops) {
  list(ops, "patch", 1, limits.operations)
  const next = structuredClone(validate(card))
  let edited = false
  for (const operation of ops) {
    shape(operation, "operation", ["op", "path", "value"])
    const { op, path, value } = operation
    check(card.source?.kind !== "connector", "operation", "a record is changed in its card")
    check(card.source?.kind !== "tables" || op === "test" || path === "/body/0/show", "operation", "only the presentation of a view changes")
    check(next.body[0].type !== "App" || op === "test", "operation", "an App changes through make_app")
    if(snapshotSource(card)&&op!=='test')check(/^\/body\/0\/(view|palette|density|job)$/.test(path),path,'snapshot is read-only')
    if (op === "add" && path === "/body/-") {
      // Check the complete subtree before cloning; validate global limits and ids at commit.
      validateTree({ ...next, body: [value] }, true)
      next.body.push(structuredClone(value))
      edited = true
      continue
    }
    check(
      typeof path === "string" &&
        (path === "/id" || /^\/body\/(0|[1-9]\d*)(?:\/items\/(0|[1-9]\d*))*(?:\/[a-z]+)?$/.test(path)),
      "operation",
      "unsupported path",
    )
    const parts = path.split("/")
    // A numeric final segment targets a complete node, not one of its fields.
    const key = /^\d+$/.test(parts.at(-1)) ? null : parts.pop()
    let node = next
    let siblings
    for (let i = 1; i < parts.length; i += 2) {
      siblings = node[parts[i]]
      node = siblings?.[parts[i + 1]]
      check(node, path, "missing node")
    }
    if (key === null) {
      check(op === "replace" && node.type === "Explore" && value?.type === node.type && value.id === node.id,
        path, "expected same Explore id and type")
      validateTree({ ...next, body: [value] }, true)
      siblings[parts.at(-1)] = structuredClone(value)
      edited = true
      continue
    }
    if (op === "test") {
      check(key === "id" && value === node.id, path, "id test failed")
      continue
    }
    check(op === "add" || op === "replace", path, "unsupported operation")
    check(key!=='preset',path,'preset mode is immutable')
    if (node.type === "Live") check((op === "replace" && key === "view")||['palette','density','minutes','overlay'].includes(key), path, "only edit Live presentation")
    const schema = fields[node.type]
    check(
      schema && key !== "items" && (Object.hasOwn(schema, key) || Object.hasOwn(schema, `${key}?`)),
      path,
      "field not editable",
    )
    check(op !== "replace" || Object.hasOwn(node, key), path, "missing field")
    data(value, schema[key] ?? schema[`${key}?`], path)
    node[key] = structuredClone(value)
    edited = true
  }
  check(edited, "patch", "at least one edit required")
  next.revision++
  return validate(next)
}
