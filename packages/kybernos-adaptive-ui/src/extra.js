export const schemas = {
  Gallery: { title: "string", images: "string[]", captions: "string[]" },
  Compare: { title: "string", options: "string[]", rows: "(string|number)[][]" },
  Questionnaire: { title: "string", questions: "(string|number)[][]" },
}

const localImages = new Set(["alba", "forno", "piazza"])
const text = (value) => typeof value === "string" && value.trim().length > 0
const list = (values, min, max, valid) =>
  Array.isArray(values) && values.length >= min && values.length <= max && Array.from(values).every(valid)
const distinct = (values) => new Set(values.map((value) => value.trim())).size === values.length

// Core validation already checks ids, field names, primitive types and global limits.
export function check(node) {
  if (!Object.hasOwn(schemas, node.type)) return
  if (!text(node.title)) throw new TypeError(`${node.type}: expected a title`)
  if (node.type === "Gallery") {
    if (!list(node.images, 1, localImages.size, (key) => localImages.has(key)) || !distinct(node.images))
      throw new TypeError("Gallery: expected distinct local images (alba, forno, piazza)")
    if (!list(node.captions, node.images.length, node.images.length, text))
      throw new TypeError("Gallery: expected one caption per image")
  }
  if (node.type === "Compare") {
    if (!list(node.options, 2, 2, text) || !distinct(node.options))
      throw new TypeError("Compare: expected two distinct options")
    if (!list(node.rows, 1, 24, (row) => list(row, 3, 3, (v, i) => text(v) || (i > 0 && Number.isFinite(v)))))
      throw new TypeError("Compare: expected rows of criterion, left value, right value")
  }
  if (node.type === "Questionnaire") {
    if (!list(node.questions, 1, 12, (row) => list(row, 3, 7, text) && distinct(row.slice(1))))
      throw new TypeError("Questionnaire: expected questions with 2 to 6 distinct text choices each")
  }
}

export const examples = [
  {
    type: "Gallery",
    id: "lunchGallery",
    title: "Trois assiettes à découvrir",
    images: ["alba", "forno", "piazza"],
    captions: [
      "Farfalle au pesto · Maison Alba",
      "Tagliatelles aux champignons · Forno",
      "Pizza au feu de bois · Piazza",
    ],
  },
  {
    type: "Compare",
    id: "lunchCompare",
    title: "Deux formules pour le déjeuner",
    options: ["Sur le pouce", "À table"],
    rows: [
      ["Prix par personne", "14,50 €", "19 €"],
      ["Menu", "Plat du jour", "Plat et dessert"],
      ["Temps à prévoir", "20 min", "45 min"],
    ],
  },
  {
    type: "Questionnaire",
    id: "lunchChoices",
    title: "Qu’est-ce qui vous ferait plaisir ?",
    questions: [
      ["Pour le plat", "Farfalle au pesto", "Tagliatelles aux champignons", "Pizza au feu de bois"],
      ["Et pour finir ?", "Tarte aux pommes", "Tiramisu", "Sans dessert"],
    ],
  },
]
