// Fabrique d'argv du run one-shot — pur, testable sans DSH. Aucun modèle en dur.
export const argv = (bin, model, taches) => {
  const a = [bin, 'run']
  if (model != null && model !== '') a.push('-m', model)
  // OpenCode v2 refuses an unknown flag: its auto-approval is `--auto` (v1's --dangerously-skip-permissions is gone, 2026-12-07).
  a.push('--auto', taches.join('\n\n'))
  return a
}
