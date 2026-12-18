export const schemas = {
  KPI: { label: "string", value: "number", previous: "number", period: "string", "unit?": "string" },
  Plot: {
    label: "string",
    variant: ["donut", "histogram", "heatmap", "radar"],
    labels: "string[]",
    values: "number[]",
    "rowLabels?": "string[]",
    "max?": "number",
  },
  GeoMap: { label: "string", points: "(string|number)[][]" },
}

const text = (s) => typeof s === "string" && s.trim().length > 0
const list = (a, max, valid) =>
  Array.isArray(a) && a.length > 0 && a.length <= max && Array.from(a).every(valid)

// The contract validates keys and scalar types; enforce relationships and domains here.
export function check(node) {
  const { type, label, variant, labels, values, rowLabels, max } = node
  if (!Object.hasOwn(schemas, type)) return
  if (!text(label)) throw new TypeError("Expected a nonempty label")
  if (type === "KPI") {
    if (
      !text(node.period) ||
      !Number.isFinite(node.value) ||
      !Number.isFinite(node.previous) ||
      (node.unit !== undefined && !text(node.unit))
    )
      throw new TypeError("Invalid KPI comparison")
    return
  }
  if (type === "GeoMap") {
    if (
      !list(
        node.points,
        32,
        (p) =>
          Array.isArray(p) &&
          p.length === 3 &&
          text(p[0]) &&
          Number.isFinite(p[1]) &&
          Math.abs(p[1]) <= 90 &&
          Number.isFinite(p[2]) &&
          Math.abs(p[2]) <= 180,
      )
    ) {
      throw new TypeError("Expected 1..32 points [name, latitude, longitude] in geographic bounds")
    }
    return
  }
  if (
    !schemas.Plot.variant.includes(variant) ||
    !list(labels, 16, text) ||
    !list(values, 256, (v) => Number.isFinite(v) && v >= 0)
  )
    throw new TypeError("Invalid plot data")
  // Heatmap values are row-major; histogram values are pre-binned frequencies.
  if (variant === "heatmap" ? !list(rowLabels, 16, text) : rowLabels !== undefined) {
    throw new TypeError("Only heatmaps require rowLabels")
  }
  if (values.length !== labels.length * (rowLabels?.length ?? 1))
    throw new TypeError("Plot dimensions mismatch")
  if (variant === "radar") {
    if (labels.length < 3 || !Number.isFinite(max) || max <= 0 || Math.max(...values) > max) {
      throw new TypeError("Radar requires at least three axes and a positive scale covering all values")
    }
  } else if (max !== undefined) throw new TypeError("Only radar accepts max")
  if (variant === "donut") {
    const total = values.reduce((a, b) => a + b, 0)
    if (!Number.isFinite(total) || total <= 0) throw new TypeError("Expected a finite positive donut total")
  }
}

export const examples = [
  {
    type: "KPI",
    id: "vizRevenue",
    label: "Chiffre d’affaires de la semaine",
    value: 12600,
    previous: 11250,
    period: "la semaine précédente",
    unit: "€",
  },
  {
    type: "Plot",
    id: "vizChannels",
    label: "Commandes par canal",
    variant: "donut",
    labels: ["Sur place", "À emporter", "Livraison"],
    values: [316, 182, 102],
  },
  {
    type: "Plot",
    id: "vizDelay",
    label: "Temps d’attente en minutes · 600 commandes",
    variant: "histogram",
    labels: ["0–4", "5–9", "10–14", "15–19", "20–24", "25–29"],
    values: [61, 216, 174, 88, 47, 14],
  },
  {
    type: "Plot",
    id: "vizService",
    label: "Commandes par service",
    variant: "heatmap",
    labels: ["Mer.", "Jeu.", "Ven.", "Sam.", "Dim."],
    rowLabels: ["Midi", "Soir"],
    values: [35, 40, 56, 68, 61, 39, 45, 80, 99, 77],
  },
  {
    type: "Plot",
    id: "vizQuality",
    label: "Avis des clients",
    variant: "radar",
    labels: ["Accueil", "Cuisine", "Rapidité", "Cadre", "Prix"],
    values: [4.6, 4.9, 3.2, 4.4, 3.8],
    max: 5,
  },
  {
    type: "GeoMap",
    id: "vizLocations",
    label: "Nos restaurants",
    points: [
      ["Paris", 48.8566, 2.3522],
      ["Nantes", 47.2184, -1.5536],
      ["Lyon", 45.764, 4.8357],
      ["Bordeaux", 44.8378, -0.5792],
    ],
  },
]
