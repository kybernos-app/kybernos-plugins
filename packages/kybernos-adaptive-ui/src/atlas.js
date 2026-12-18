// Local vectors use the same integer grids as geodata.py and atlas.py.
export function atlasFor(points) {
  const inside = (s, n, w, e) => points.every(({ lat, lng }) => lat >= s && lat <= n && lng >= w && lng <= e)
  if (inside(48.813, 48.905, 2.223, 2.47))
    return {
      city: "paris",
      project: (lat, lng) => [(lng - 2.2) * 10000, (48.92 - lat) * 15000],
      credit: "Ville de Paris · ODbL 1.0",
      url: "https://opendata.paris.fr/explore/dataset/voie/",
      title: "Plan des rues de Paris",
    }
  if (inside(45.74, 45.79, 4.795, 4.875))
    return {
      city: "lyon",
      project: (lat, lng) => [(lng - 4.78) * 10000, (45.8 - lat) * 14330],
      credit: "Métropole de Lyon · LO 2.0",
      url: "https://www.data.gouv.fr/datasets/denomination-des-voies-de-la-metropole-de-lyon",
      title: "Plan des rues de Lyon",
    }
  // Cut the world in its widest empty gap, not necessarily at the date line.
  const longitudes = points.map((p) => p.lng).sort((a, b) => a - b)
  let start = longitudes[0],
    gap = start + 360 - longitudes.at(-1)
  for (let i = 1; i < longitudes.length; i++) {
    const distance = longitudes[i] - longitudes[i - 1]
    if (distance > gap) {
      start = longitudes[i]
      gap = distance
    }
  }
  const polar = points.some((p) => Math.abs(p.lat) > 85.05112878)
  return {
    polar,
    title: "Position des repères",
    project: (lat, lng) => [
      (lng + 180 + (lng < start ? 360 : 0)) / 360,
      polar ? (90 - lat) / 180 : (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2,
    ],
  }
}

// Only the tiles intersecting this viewport, at a single resolution.
export function visibleTiles(w, h, scale, xy) {
  const level = Math.max(0, Math.min(19, Math.round(Math.log2(scale / 256))))
  const n = 2 ** level,
    side = scale / n
  const [left, top] = xy(0, 0)
  const tiles = []
  for (let y = Math.max(0, Math.floor(-top / side)); y < n && top + y * side < h; y++) {
    for (let x = Math.floor(-left / side); left + x * side < w; x++) {
      const column = ((x % n) + n) % n
      const px = Math.round(left + x * side),
        py = Math.round(top + y * side)
      tiles.push({
        id: `${level}/${x}/${y}`,
        src: `https://tile.openstreetmap.org/${level}/${column}/${y}.png`,
        style: {
          position: "absolute",
          left: px,
          top: py,
          width: Math.round(left + (x + 1) * side) - px,
          height: Math.round(top + (y + 1) * side) - py,
          maxWidth: "none",
          pointerEvents: "none",
        },
      })
    }
  }
  return tiles
}
