const feeds = {
  fx: /^(?:cours |paire |cours de |taux )?(?:eur ?usd|euro dollar)(?: en direct| en temps reel| live)?$/,
  weather: /^(?:meteo|temperatures?|previsions meteo)(?: a| pour| de)? paris(?: demain)?$/,
  stats:
    /^(?:frankfurter|(?:taux de reference|historique|reference) (?:eur ?usd|euro dollar)|(?:eur ?usd|euro dollar) (?:sur 30 jours|frankfurter))$/,
  inventory: /^(simule|simulation|demo) (?:suivi de )?stocks?$/,
  sales: /^(simule|simulation|demo) ventes?$/,
}
const views = {
  line: /\b(?:courbes?|ligne)$/,
  candle: /\b(?:chandeliers?(?: japonais)?|bougies?|candles?)$/,
  bar: /\b(?:barres?|histogramme)$/,
  table: /\b(?:tableau|table)$/,
}
export function intent(raw, current) {
  if (typeof raw !== "string" || raw.length > 140 || /[:@=<>]/.test(raw)) return null
  let text = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/['’.,!?/\-]/g, " ")
    .replace(/\b(?:l|le|la|les|des|du|un|une|moi|mes|s il te plait|stp)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:affiche|montre|donne|veux|je veux|passe|mets|reviens|trace|voir|quelles?) /, "")
  const view = Object.keys(views).find((k) => views[k].test(text))
  if (view)
    text = text
      .replace(views[view], "")
      .trim()
      .replace(/(?:^| )(?:en|sous forme de|avec|sous forme)$/, "")
      .trim()
  const feed = text ? Object.keys(feeds).find((k) => feeds[k].test(text)) : view && current
  if (!feed || !Object.hasOwn(feeds, feed) || (view === "candle" && feed !== "fx")) return null
  return { feed, view: view || (["sales", "inventory"].includes(feed) ? "bar" : "line") }
}
