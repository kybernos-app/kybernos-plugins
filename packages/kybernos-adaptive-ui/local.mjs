export function loadLocal(id, at = Date.now()) {
  if (!["inventory", "sales"].includes(id)) throw Error("Unknown example")
  const index = Math.floor(at / 5000)
  return {
    id,
    at,
    simulated: true,
    points: Array.from({ length: 24 }, (_, i) => {
      const j = index - 23 + i
      return {
        t: j * 5000,
        v:
          id === "sales"
            ? 240 + Math.round(75 * Math.cos(j * 0.61) + 53 * Math.sin(j * 0.37)) + (j % 39)
            : 120 - (j % 66) + Math.round(6 * Math.sin(j * 0.61)),
      }
    }),
  }
}
