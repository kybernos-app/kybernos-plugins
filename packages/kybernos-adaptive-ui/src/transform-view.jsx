import { derive } from "./transforms.js"

// Renders one alternative derived from the source Table through the host's own
// `render` function. The parent owns the controls and the Table fallback.
// No state, effects, timers or network access: the same node/view always gives
// the same existing widget node (Chart, GeoMap or the dashboard Container).
export function TransformView({ node, view, render }) {
  if (typeof render !== "function" || !node || node.type !== "Table") return null
  if (!view || view === "table") return null
  const derived = derive(node, view)
  if (!derived) return null
  return render(derived)
}

export default TransformView
