import { autoVariant } from "./adapt.js"

// Alternative views derived from a Table without external data, network access or
// guesses. Every transform is deterministic and returns new nodes/arrays so the
// source Table is never mutated or aliased.
export const VIEWS = ["table", "line", "bar", "map", "dashboard"]

const MAX_ARRAY = 256
const MAX_MAP_POINTS = 32
const MAX_DASHBOARD_MEASURES = 8
const ID_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/

const PREFERENCES = {
  general: ["table", "dashboard", "bar", "line", "map"],
  sales: ["line", "bar", "dashboard", "table", "map"],
  field: ["map", "table", "bar", "dashboard", "line"],
  analyst: ["dashboard", "line", "bar", "table", "map"],
}

const normalize = (value) =>
  String(value)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_./\\-]+/g, " ")
    .toLowerCase()
    .replace(/[^a-z0-9%€]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")

const labelKey = (value) => String(value).trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")

const LAT_HEADER = /^(?:lat|latitude)(?: (?:deg|degrees|degres|wgs ?84|gps|n|s))?$/
const LON_HEADER = /^(?:lon|lng|longitude)(?: (?:deg|degrees|degres|wgs ?84|gps|e|w|est|ouest))?$/

// Identifier, phone and other non-measure headers. Word boundaries keep "no"
// from matching "nombre" and "tel" from matching "hotel".
const IDENTIFIER_OR_PHONE =
  /\b(?:id|ids|uuid|guid|identifier|identifiant|identifiants|code|codes|sku|ref|reference|references|zip|postal|postcode|phone|phones|telephone|telephones|tel|mobile|portable|fax|gsm|whatsapp|siret|siren|iban|bic|numero|num|no|n|matricule|barcode|ean|upc|isbn|ssn|nir|imei|ip|mac)\b/

const DATE_LIKE =
  /\b(?:date|dates|datetime|timestamp|horodatage|heure|heures|time|jour|jours|day|days|mois|month|months|annee|annees|year|years|semaine|semaines|week|weeks|trimestre|quarters?|periode|period|echeance)\b/

const COORDINATE_LIKE =
  /\b(?:lat|latitude|lon|lng|long|longitude|coord|coords|coordonnee|coordonnees|gps|geo|x|y)\b/

const UNSAFE_MEASURE = new RegExp(
  `${IDENTIFIER_OR_PHONE.source}|${DATE_LIKE.source}|${COORDINATE_LIKE.source}`,
  "u",
)

const TEMPORAL_HEADER =
  /\b(?:date|dates|jour|journee|mois|month|annee|year|semaine|week|trimestre|quarter|periode|period|time|heure|horodatage)\b/

const NAME_LIKE =
  /\b(?:nom|name|ville|city|lieu|place|site|enseigne|etablissement|label|libelle|titre|title|point)\b/

const CATEGORY_LIKE =
  /\b(?:nom|name|libelle|label|categorie|category|type|statut|status|region|ville|city|pays|country|produit|product|client|customer|segment|groupe|group|canal|channel|magasin|store|service)\b/

// Rates, scores and unit prices must not be summed: their dashboard figure is
// an average, never a total.
const NON_ADDITIVE =
  /\b(?:pourcentage|pourcentages?|percent|percentage|taux|rate|rates|ratio|ratios|part|proportion|moyenne|moyennes?|average|avg|mean|score|scores|note|notes|age|ages|indice|indices?|index|temperature|temperatures?|temp|unitaire)\b|%/

const PERIOD_PATTERNS = [
  /^(?:lun(di)?|mar(di)?|mer(credi)?|jeu(di)?|ven(dredi)?|sam(edi)?|dim(anche)?|mon(day)?|tue(sday)?|wed(nesday)?|thu(rsday)?|fri(day)?|sat(urday)?|sun(day)?)\.?$/,
  /^(?:jan(v|ier|vier|uary)?|fe[vb](r|rier|ruary)?|mar(s|ch)?|avr(il)?|apr(il)?|mai|may|juin|jun(e)?|juil(let)?|jul(y)?|aout|aug(ust)?|sep(t|tembre|tember)?|oct(obre|ober)?|nov(embre|ember)?|dec(embre|ember)?)\.?(?: \d{4})?$/,
  /^(?:19|20)\d{2}(?:-(?:0[1-9]|1[012])(?:-\d{2})?)?$/,
  /^(?:[qt][1-4]|[sw]\d{1,2})(?: \d{4})?$/,
  /^(?:[01]?\d|2[0-3])(?:\s*h(?:\s*[0-5]\d)?|:[0-5]\d)$/,
]

const isCell = (value) =>
  (typeof value === "string" && value.length <= 4096) || (typeof value === "number" && Number.isFinite(value))

function validTable(node) {
  if (!node || typeof node !== "object" || node.type !== "Table") return false
  const { columns, rows } = node
  if (!Array.isArray(columns) || columns.length < 1 || columns.length > MAX_ARRAY) return false
  if (
    !columns.every(
      (column) => typeof column === "string" && column.trim().length > 0 && column.length <= 4096,
    )
  )
    return false
  if (!Array.isArray(rows) || rows.length > MAX_ARRAY) return false
  return rows.every((row) => Array.isArray(row) && row.length === columns.length && row.every(isCell))
}

function phoneLike(value) {
  if (!Number.isInteger(value)) return false
  const digits = String(Math.abs(value))
  return (
    (digits.length === 10 && digits.startsWith("0")) ||
    ((digits.length === 11 || digits.length === 12) && digits.startsWith("33"))
  )
}

function ymdDateLike(value) {
  if (!Number.isInteger(value)) return false
  const digits = String(value)
  if (digits.length !== 8) return false
  const year = Number(digits.slice(0, 4))
  const month = Number(digits.slice(4, 6))
  const day = Number(digits.slice(6, 8))
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function measureColumns(node) {
  const measures = []
  if (!node.rows.length) return measures
  for (let index = 0; index < node.columns.length; index += 1) {
    const values = node.rows.map((row) => row[index])
    if (!values.every((value) => typeof value === "number" && Number.isFinite(value))) continue
    const header = node.columns[index]
    const key = normalize(header)
    if (!key || UNSAFE_MEASURE.test(key)) continue
    if (values.every(phoneLike) || values.every(ymdDateLike)) continue
    measures.push({ index, header, key, values })
  }
  return measures
}

function isAdditive(key) {
  return !NON_ADDITIVE.test(key)
}

function unitFor(key) {
  if (/%|pourcent|percent/.test(key)) return "%"
  if (/€|\beur\b|\beuros?\b/.test(key)) return "EUR"
  return undefined
}

function looksTemporal(labels) {
  const keys = labels.map(labelKey)
  return keys.length > 0 && keys.every((key) => PERIOD_PATTERNS.some((pattern) => pattern.test(key)))
}

function dimensionScore(headerKey, labels) {
  let score = 0
  if (TEMPORAL_HEADER.test(headerKey)) score += 100
  if (looksTemporal(labels)) score += 50
  if (CATEGORY_LIKE.test(headerKey)) score += 20
  return score
}

function labelCandidates(node, measureIndexes) {
  const candidates = []
  for (let index = 0; index < node.columns.length; index += 1) {
    if (measureIndexes.has(index)) continue
    const header = node.columns[index]
    const key = normalize(header)
    if (!key) continue
    if (LAT_HEADER.test(key) || LON_HEADER.test(key)) continue
    if (IDENTIFIER_OR_PHONE.test(key)) continue
    const values = node.rows.map((row) => row[index])
    let labels
    if (values.every((value) => typeof value === "string" && value.trim().length > 0)) {
      labels = values
    } else if (
      TEMPORAL_HEADER.test(key) &&
      values.every((value) => typeof value === "number" && Number.isFinite(value))
    ) {
      // An explicitly named year/month/date column may be stored as numbers;
      // it is an axis, never a numeric measure.
      labels = values.map((value) => String(value))
    } else continue
    const keys = labels.map(labelKey)
    if (keys.includes("") || new Set(keys).size !== keys.length) continue
    candidates.push({ index, key, labels, score: dimensionScore(key, labels) })
  }
  return candidates
}

function chartData(node) {
  if (!validTable(node)) return null
  if (node.rows.length < 2 || node.rows.length > MAX_ARRAY) return null
  const measures = measureColumns(node)
  if (!measures.length) return null
  const measure = measures.find((candidate) => isAdditive(candidate.key)) ?? measures[0]
  const measureIndexes = new Set(measures.map((candidate) => candidate.index))
  const dimensions = labelCandidates(node, measureIndexes)
  if (!dimensions.length) return null
  dimensions.sort((left, right) => right.score - left.score || left.index - right.index)
  const dimension = dimensions[0]
  if (dimension.labels.length !== measure.values.length) return null
  const labels = dimension.labels.slice()
  const values = measure.values.slice()
  const line = autoVariant({ labels, values, variant: "bar" }) === "line"
  return { labels, values, line, measure, dimension }
}

function derivedId(id, suffix) {
  const raw = typeof id === "string" && ID_PATTERN.test(id) ? id : "table"
  const base = raw.slice(0, Math.max(1, 40 - suffix.length))
  const derived = `${base}${suffix}`
  return ID_PATTERN.test(derived) ? derived : `table${suffix}`
}

function coordinateIndices(node) {
  const latitudes = []
  const longitudes = []
  node.columns.forEach((column, index) => {
    const key = normalize(column)
    if (LAT_HEADER.test(key)) latitudes.push(index)
    else if (LON_HEADER.test(key)) longitudes.push(index)
  })
  if (latitudes.length !== 1 || longitudes.length !== 1) return null
  return { latitude: latitudes[0], longitude: longitudes[0] }
}

function mapNameIndex(node, coordinates) {
  let best = -1
  let bestScore = -Infinity
  for (let index = 0; index < node.columns.length; index += 1) {
    if (index === coordinates.latitude || index === coordinates.longitude) continue
    const key = normalize(node.columns[index])
    if (!key || LAT_HEADER.test(key) || LON_HEADER.test(key)) continue
    if (IDENTIFIER_OR_PHONE.test(key)) continue
    const values = node.rows.map((row) => row[index])
    if (!values.every((value) => typeof value === "string" && value.trim().length > 0)) continue
    let score = 0
    if (NAME_LIKE.test(key)) score += 20
    if (TEMPORAL_HEADER.test(key)) score -= 10
    if (score > bestScore) {
      best = index
      bestScore = score
    }
  }
  return best
}

function mapNode(node) {
  if (!validTable(node)) return null
  const count = node.rows.length
  if (count < 1 || count > MAX_MAP_POINTS) return null
  const coordinates = coordinateIndices(node)
  if (!coordinates) return null
  const latitudes = []
  const longitudes = []
  for (const row of node.rows) {
    const latitude = row[coordinates.latitude]
    const longitude = row[coordinates.longitude]
    if (
      typeof latitude !== "number" ||
      !Number.isFinite(latitude) ||
      Math.abs(latitude) > 90 ||
      typeof longitude !== "number" ||
      !Number.isFinite(longitude) ||
      Math.abs(longitude) > 180
    )
      return null
    latitudes.push(latitude)
    longitudes.push(longitude)
  }
  const nameIndex = mapNameIndex(node, coordinates)
  const points = node.rows.map((row, index) => [
    nameIndex >= 0 ? String(row[nameIndex]).trim() : `Point ${index + 1}`,
    latitudes[index],
    longitudes[index],
  ])
  return {
    type: "GeoMap",
    id: derivedId(node.id, "_map"),
    label: count === 1 ? "Carte · 1 point" : `Carte · ${count} points`,
    points,
  }
}

function shortHeader(header) {
  const cleaned = header.trim().replace(/\s+/g, " ")
  return cleaned.length <= 160 ? cleaned : `${cleaned.slice(0, 159)}…`
}

function dashboardNode(node) {
  if (!validTable(node)) return null
  if (node.rows.length < 1) return null
  const measures = measureColumns(node)
  if (!measures.length) return null
  const items = []
  const metricItems = []
  for (const measure of measures.slice(0, MAX_DASHBOARD_MEASURES)) {
    const total = measure.values.reduce((sum, value) => sum + value, 0)
    if (!Number.isFinite(total)) continue
    const additive = isAdditive(measure.key)
    let value = additive ? total : total / measure.values.length
    if (!Number.isFinite(value)) continue
    if (Object.is(value, -0)) value = 0
    const label = `${additive ? "Total" : "Moyenne"} ${shortHeader(measure.header)}`
    const metric = {
      type: "Metric",
      id: derivedId(node.id, `_dm${metricItems.length}`),
      label,
      value,
    }
    const unit = unitFor(measure.key)
    if (unit) metric.unit = unit
    metricItems.push(metric)
  }
  if (!metricItems.length) return null
  items.push({ type: "Text", id: derivedId(node.id, "_dt"), text: "Synthèse", tone: "title" })
  items.push({
    type: "Metric",
    id: derivedId(node.id, "_dr"),
    label: "Lignes",
    value: node.rows.length,
    unit: "count",
  })
  items.push(...metricItems)
  const series = chartData(node)
  if (series && series.labels.length <= 16) {
    items.push({
      type: "Text",
      id: derivedId(node.id, "_caption"),
      tone: "muted",
      text: shortHeader(series.measure.header),
    })
    items.push({ ...derive(node, series.line ? "line" : "bar"), id: derivedId(node.id, "_dc") })
  }
  return {
    type: "Container",
    id: derivedId(node.id, "_dash"),
    layout: "stack",
    items,
  }
}

export function chartCaption(node) {
  return chartData(node)?.measure.header || ""
}
// Views that can faithfully be built from this Table, in canonical order.
export function available(node) {
  if (!validTable(node)) return []
  const views = ["table"]
  const chart = chartData(node)
  if (chart) {
    if (chart.line) views.push("line")
    views.push("bar")
  }
  if (mapNode(node)) views.push("map")
  if (dashboardNode(node)) views.push("dashboard")
  return views
}

// Build the node for a single view. Returns null when the view is unavailable
// (including "table", which the parent renders itself) or the node is invalid.
export function derive(node, view) {
  if (!validTable(node)) return null
  if (view === "line" || view === "bar") {
    const chart = chartData(node)
    if (!chart) return null
    if (view === "line" && !chart.line) return null
    return {
      type: "Chart",
      id: derivedId(node.id, "_chart"),
      labels: [...chart.labels],
      values: [...chart.values],
      variant: view,
    }
  }
  if (view === "map") return mapNode(node)
  if (view === "dashboard") return dashboardNode(node)
  return null
}

// Deterministic preference per job; always returns a member of available(node),
// or null when nothing is meaningful.
export function recommend(node, job = "general") {
  const views = available(node)
  if (!views.length) return null
  const key = Object.hasOwn(PREFERENCES, job) ? job : "general"
  for (const view of PREFERENCES[key]) if (views.includes(view)) return view
  return views[0]
}
