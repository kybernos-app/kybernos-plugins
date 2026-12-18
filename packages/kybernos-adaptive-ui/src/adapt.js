const periods = [
  /^(?:lun(di)?|mar(di)?|mer(credi)?|jeu(di)?|ven(dredi)?|sam(edi)?|dim(anche)?|mon(day)?|tue(sday)?|wed(nesday)?|thu(rsday)?|fri(day)?|sat(urday)?|sun(day)?)\.?$/,
  /^(?:jan(v|ier|vier|uary)?|fe[vb](r|rier|ruary)?|mar(s|ch)?|avr(il)?|apr(il)?|mai|may|juin|jun(e)?|juil(let)?|jul(y)?|aout|aug(ust)?|sep(t|tembre|tember)?|oct(obre|ober)?|nov(embre|ember)?|dec(embre|ember)?)\.?(?: \d{4})?$/,
  /^(?:19|20)\d{2}(?:-(?:0[1-9]|1[012])(?:-\d{2})?)?$/,
  /^(?:[qt][1-4]|[sw]\d{1,2})(?: \d{4})?$/,
  /^(?:[01]?\d|2[0-3])(?:\s*h(?:\s*[0-5]\d)?|:[0-5]\d)$/,
]

const normalize = (text) => text.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")

export function autoVariant({ labels, values, variant }) {
  if (values.length < 3) return "bar"
  const keys = labels.map(normalize)
  const fallback = variant === "line" ? "line" : "bar"
  if (keys.length !== values.length || keys.includes("") || new Set(keys).size !== keys.length)
    return fallback
  if (periods.some((pattern) => keys.every((key) => pattern.test(key)))) return "line"
  if (keys.some((key) => /\d/.test(key) || periods.some((pattern) => pattern.test(key)))) return fallback
  return "bar"
}

const identifier =
  /#|n[°º]|\b(?:id|uuid|identifier|identifiant|code|sku|ref|reference|zip|postal|phone|telephone|siret|siren|iban|numero|matricule|barcode|ean)\b/

export function fromTable(node) {
  if (node?.type !== "Table") return null
  const { columns, rows, id } = node
  if (!Array.isArray(columns) || columns.length !== 2 || !Array.isArray(rows) || !rows.length) return null
  for (const column of columns) {
    if (typeof column !== "string" || !column.trim()) return null
    if (identifier.test(normalize(column.replace(/([a-z])([A-Z])/g, "$1 $2")).replaceAll("_", " ")))
      return null
  }
  const index = Number.isFinite(rows[0]?.[0]) ? 0 : 1
  const labels = [],
    values = [],
    seen = new Set()
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2 || !Number.isFinite(row[index])) return null
    const label = row[1 - index]
    if (typeof label !== "string" || !label.trim() || seen.has(normalize(label))) return null
    seen.add(normalize(label))
    labels.push(label)
    values.push(row[index])
  }
  return { type: "Chart", id, labels, values, variant: autoVariant({ labels, values }) }
}
