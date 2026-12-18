// The numbers of a private feed come as the service gives them: a rate that moves at the fifth decimal must not be drawn as « 1,072 » all along.
const MAX = 8

/** How many decimals the readings carry, the most precise one deciding (at most 8). */
export function decimals(points) {
  let most = 0
  for (const { v } of points) {
    const text = String(v)
    const n = text.includes("e-") ? MAX : (text.split(".")[1] ?? "").length
    if (n > most) most = n
  }
  return Math.min(most, MAX)
}

/** A French number with those decimals always shown; an average of whole numbers may still show up to three. */
export const numberWith = (digits) =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: Math.max(digits, 3) }).format
