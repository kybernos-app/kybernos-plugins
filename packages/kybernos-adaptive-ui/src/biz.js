const rows = "(string|number)[][]"
export const schemas = {
  Kanban: { title: "string", columns: "string[]", cards: rows },
  Calendar: { title: "string", month: "string", events: rows },
  Timeline: { title: "string", milestones: rows },
  Hierarchy: { title: "string", members: rows },
}

const text = (value) => typeof value === "string" && !!value.trim()
function requireShape(ok, field) {
  if (!ok) throw new TypeError(`Invalid ${field}`)
}
function tuples(list, key, valid) {
  requireShape(Array.isArray(list) && list.length > 0, key)
  for (const [i, row] of list.entries()) {
    requireShape(Array.isArray(row) && row.length === 3 && valid(row, i), `${key}/${i}`)
  }
}

// The contract checks ids, allowed fields and primitive bounds before this step.
export function check(node) {
  if (!Object.hasOwn(schemas, node.type)) return
  requireShape(text(node.title), "title")
  switch (node.type) {
    case "Kanban": {
      const { columns } = node
      requireShape(
        Array.isArray(columns) &&
          columns.length >= 2 &&
          columns.length <= 8 &&
          columns.every(text) &&
          new Set(columns).size === columns.length,
        "columns",
      )
      tuples(
        node.cards,
        "cards",
        ([name, detail, stage]) => text(name) && text(detail) && columns.includes(stage),
      )
      break
    }
    case "Calendar": {
      requireShape(text(node.month) && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(node.month), "month")
      const [year, month] = node.month.split("-").map(Number)
      const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
      tuples(
        node.events,
        "events",
        ([day, time, name]) =>
          Number.isInteger(day) &&
          day >= 1 &&
          day <= last &&
          text(time) &&
          /^([01]\d|2[0-3]):[0-5]\d$/.test(time) &&
          text(name),
      )
      break
    }
    case "Timeline":
      tuples(
        node.milestones,
        "milestones",
        ([date, name, detail], i) =>
          text(date) &&
          /^\d{4}-\d{2}-\d{2}$/.test(date) &&
          Number.isFinite(Date.parse(date)) &&
          new Date(date).toISOString().startsWith(date) &&
          (!i || node.milestones[i - 1][0] <= date) &&
          text(name) &&
          text(detail),
      )
      break
    case "Hierarchy": {
      const levels = []
      tuples(node.members, "members", ([name, role, parent], i) => {
        if (
          !text(name) ||
          !text(role) ||
          !Number.isInteger(parent) ||
          (i === 0 ? parent !== -1 : parent < 0 || parent >= i)
        )
          return false
        levels[i] = i === 0 ? 1 : levels[parent] + 1
        return levels[i] <= 8
      })
      break
    }
  }
}

export const examples = [
  {
    type: "Kanban",
    id: "bizSales",
    title: "Suivi des ventes · clients fictifs",
    columns: ["Premier contact", "Devis envoyé", "Signé"],
    cards: [
      ["Atelier Brume", "Illustrations · 1 800 €", "Premier contact"],
      ["Maison Sureau", "Identité visuelle · 4 200 €", "Premier contact"],
      ["Café Solstice", "Cartes de saison · 950 €", "Devis envoyé"],
      ["Studio Nacre", "Catalogue · 2 600 €", "Signé"],
    ],
  },
  {
    type: "Calendar",
    id: "bizAgenda",
    title: "Rendez-vous de l’atelier",
    month: "2026-12",
    events: [
      [8, "11:00", "Découverte · Atelier Brume"],
      [16, "09:30", "Maquettes · Studio Nacre"],
      [16, "14:00", "Dégustation · Café Solstice"],
      [21, "16:30", "Brief · Maison Sureau"],
    ],
  },
  {
    type: "Timeline",
    id: "bizPrint",
    title: "Catalogue hiver · Studio Nacre",
    milestones: [
      ["2026-12-09", "Direction artistique", "Choisir la couverture et arrêter la palette de couleurs."],
      ["2026-12-16", "Présentation des maquettes", "Comparer les deux formats avec l’équipe du studio."],
      ["2026-12-18", "Bon à tirer", "Vérifier les épreuves avant le tirage de 500 exemplaires."],
    ],
  },
  {
    type: "Hierarchy",
    id: "bizTeam",
    title: "L’équipe du catalogue",
    members: [
      ["Inès Roy", "Direction de projet", -1],
      ["Léon Marchal", "Création", 0],
      ["Lou Nguyen", "Illustration", 1],
      ["Yasmine Diallo", "Production", 0],
      ["Hugo Colin", "Impression", 3],
    ],
  },
]
