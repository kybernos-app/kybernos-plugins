// Provenance and freshness of what a card shows (1.1).
// One pure function decides the badge for every kind of data, so that a demo, a dated snapshot,
// a local counter and a stopped feed never look alike. No React, no clock: `now` is passed in.

const MINUTE = 60000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** A snapshot older than this is shown as old. */
export const SNAPSHOT_STALE_MS = DAY

const pad = (n) => String(n).padStart(2, "0")

/** "dd-mm-yyyy HHhMM Paris" (the label stamp of a « Bilan ») → epoch ms, or null. */
export function parseParisStamp(stamp) {
  const m = /^(\d\d)-(\d\d)-(20\d\d) ([01]\d|2[0-3])h([0-5]\d) Paris$/.exec(String(stamp ?? ""))
  if (!m) return null
  const asUtc = Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5])
  // Paris is UTC+1 or UTC+2: take the offset Paris had at that moment.
  for (const offset of [1, 2]) {
    const t = asUtc - offset * HOUR
    if (parisParts(t) === `${m[1]}-${m[2]}-${m[3]} ${m[4]}h${m[5]}`) return t
  }
  return null
}

function parisParts(t) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("fr-FR", {
      timeZone: "Europe/Paris",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(t))
      .map((x) => [x.type, x.value]),
  )
  return `${p.day}-${p.month}-${p.year} ${p.hour}h${p.minute}`
}

/** The exact date, for the tooltip: "18/12/2026 04:12 (Paris)". */
export function exact(at) {
  if (!Number.isFinite(at)) return ""
  const [d, h] = parisParts(at).split(" ")
  return `${d.replaceAll("-", "/")} ${h.replace("h", ":")} (Paris)`
}

/** How long ago, in plain words: "à l'instant", "il y a 3 min", "il y a 2 h", "le 16/12 à 09:30". */
export function ago(at, now, locale = "fr-FR") {
  if (!Number.isFinite(at) || !Number.isFinite(now)) return ""
  const d = Math.max(0, now - at)
  if (locale === "en-US") {
    if (d < 45000) return "just now"
    if (d < HOUR) return `${Math.max(1, Math.round(d / MINUTE))} min ago`
    if (d < DAY) return `${Math.floor(d / HOUR)} h ago`
    const [day, hour] = parisParts(at).split(" ")
    return `on ${day.slice(3, 5)}/${day.slice(0, 2)} at ${hour.replace("h", ":")}`
  }
  if (d < 45000) return "à l’instant"
  if (d < HOUR) return `il y a ${Math.max(1, Math.round(d / MINUTE))} min`
  if (d < DAY) return `il y a ${Math.floor(d / HOUR)} h`
  const [day, hour] = parisParts(at).split(" ")
  return `le ${day.slice(0, 5).replace("-", "/")} à ${hour.replace("h", ":")}`
}

const badge = (key, label, tone, detail = "", at = null) => ({
  key,
  label,
  tone,
  detail,
  title: at === null ? detail || label : `${label} · ${exact(at)}`,
})

/**
 * The badge of a whole card, from its source.
 * card: { source: { kind, label } }, snapshotAt: epoch ms when the card is a dated « Bilan ».
 */
export function cardProvenance({ source, snapshotAt = null }, now, locale = "fr-FR") {
  const en = locale === "en-US"
  if (snapshotAt !== null) {
    const old = now - snapshotAt > SNAPSHOT_STALE_MS
    const label = old ? (en ? "Old snapshot" : "Instantané ancien") : (en ? "Snapshot" : "Instantané")
    return badge("snapshot", label, old ? "warn" : "neutral", (en ? "read " : "lu ") + ago(snapshotAt, now, locale), snapshotAt)
  }
  if (!source || source.kind === "demo") return badge("demo", en ? "Demo" : "Démo", "muted", en ? "fictional data" : "données fictives")
  if (source.kind === "public") return badge("public", en ? "Public source" : "Source publique", "neutral")
  if (source.kind === "user") return badge("user", en ? "Provided by you" : "Fourni par toi", "neutral", en ? "undated" : "non daté")
  if (source.kind === "vault") return badge("vault", en ? "Your private source" : "Ta source privée", "ok", en ? "via the vault" : "via le coffre")
  if (source.kind === "connector") return badge("connector", en ? "Your account" : "Ton compte", "neutral", en ? "linked record" : "fiche reliée")
  return badge("tool", en ? "Reported by AI" : "Indiqué par l’IA", "warn", en ? "unverified, undated" : "non vérifié, non daté")
}

/**
 * The badge of a feed (Live node), from the status live.jsx computes.
 * status: live | polling | simulating | paused | snapshot | offline | loading; at: last reading (ms).
 */
export function feedProvenance({ status, at = null, demo = false }, now, locale = "fr-FR") {
  const en = locale === "en-US"
  const when = Number.isFinite(at) ? ago(at, now, locale) : ""
  const last = when && (en ? "last read " : "dernière lecture ") + when
  const updated = when && (en ? "updated " : "mis à jour ") + when
  switch (status) {
    case "live":
      return badge("live", en ? "Live" : "En direct", "ok", updated, at)
    case "polling":
      return badge("live", en ? "Refreshed" : "Actualisé", "ok", updated, at)
    case "simulating":
      return badge("demo", "Simulation", "muted", en ? "fictional data" : "données fictives")
    case "paused":
      return badge("stopped", en ? "Paused" : "En pause", "warn", last, at)
    case "offline":
      return badge("offline", en ? "Offline" : "Hors ligne", "error", last, at)
    case "loading":
      return badge("loading", en ? "Connecting…" : "Connexion…", "neutral")
    default:
      return demo
        ? cardProvenance({}, now, locale)
        : badge("stopped", en ? "Feed stopped" : "Flux arrêté", "warn", last, at)
  }
}

/**
 * The badge of a local table counter (counter.jsx).
 * data: undefined while reading, null when unavailable, else { count, at }; auto: periodic check on; every: seconds.
 */
export function counterProvenance({ data, auto, every }, now, locale = "fr-FR") {
  const en = locale === "en-US"
  if (data === undefined) return badge("loading", en ? "Loading…" : "Lecture…", "neutral")
  if (data === null) return badge("offline", en ? "Unavailable" : "Indisponible", "error")
  const when = (en ? "read " : "lu ") + ago(data.at, now, locale)
  if (!auto) return badge("stopped", en ? "Counter paused" : "Compteur en pause", "warn", when, data.at)
  const late = now - data.at > Math.max(3 * every * 1000, 2 * MINUTE)
  const label = late ? (en ? "Counter delayed" : "Compteur en retard") : (en ? "Local counter" : "Compteur local")
  return badge("counter", label, late ? "warn" : "ok", when, data.at)
}

export const __test = { parisParts, pad }
