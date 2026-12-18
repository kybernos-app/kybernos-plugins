// Only complete commands and literal values from this card can change its state.
const fold = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/’/g, "'").trim().replace(/\s+/g, ' ');

const views = new Map([
  ['metrics', ['indicateurs', 'chiffres cles', 'kpi', 'metriques']],
  ['bars', ['barres', 'histogramme', 'comparaison']],
  ['trend', ['courbe', 'tendance', 'evolution']],
  ['table', ['tableau', 'table', 'donnees']]
]);

function plural(name) {
  if (/[sxz]$/.test(name)) return name;
  if (name.endsWith('al')) return name.slice(0, -2) + 'aux';
  return name + (name.endsWith('eau') ? 'x' : 's');
}

function filterValues(phrase, node, state, dimensions) {
  // Keep the original spelling, and mark collisions rather than taking the first row.
  const values = new Map();
  for (const row of node.rows) {
    for (const index of dimensions) {
      const value = row[index];
      const key = fold(value);
      if (!key) continue;
      const previous = values.get(key);
      if (!previous) values.set(key, { index, value });
      else if (previous.index !== index || previous.value !== value) previous.ambiguous = true;
    }
  }

  // A connector may also be part of a name (e.g. « Arts et Métiers »).
  // Accept exactly one full segmentation; never drop unrecognised words.
  const suffixes = new Map();
  function parse(rest) {
    if (suffixes.has(rest)) return suffixes.get(rest);
    const matches = values.has(rest) ? [[values.get(rest)]] : [];
    for (const split of rest.matchAll(/ (?:en|a|et|sur|pour) /g)) {
      const value = values.get(rest.slice(0, split.index));
      if (!value) continue;
      for (const tail of parse(rest.slice(split.index + split[0].length))) {
        matches.push([value, ...tail]);
        if (matches.length === 2) break;
      }
      if (matches.length > 1) break;
    }
    suffixes.set(rest, matches);
    return matches;
  }
  const matches = parse(phrase);
  if (!matches.length) return { error: 'Commande non reconnue. Indiquez une valeur exacte ou une vue de la carte.' };
  const [parts] = matches;
  if (matches.length !== 1 || parts.some(part => part.ambiguous)) {
    return { error: 'Plusieurs valeurs correspondent. Précisez votre sélection.' };
  }
  if (new Set(parts.map(part => part.index)).size !== parts.length) {
    return { error: 'Choisissez une seule valeur par colonne.' };
  }
  const filters = new Map(state.filters);
  for (const { index, value } of parts) filters.set(index, value);
  const entries = [...filters];
  if (!node.rows.some(row => entries.every(([i, value]) => row[i] === value))) {
    return { error: 'Aucune ligne ne correspond. Essayez « Efface les filtres ».' };
  }
  return {
    next: { ...state, filters: entries },
    message: `Sélection : ${parts.map(part => part.value).join(' · ')}.`
  };
}

export function interpret(text, node, state) {
  if (typeof text !== 'string' || !text.trim() || text.length > 256) {
    return { error: 'Saisissez une commande courte.' };
  }
  const command = fold(text).replace(/ ?[.!?]$/, '');
  if (/^(annule|annuler|undo)$/.test(command)) return { action: 'undo', message: 'Modification annulée.' };
  if (/^(retablis|retablir|refais|redo)$/.test(command)) return { action: 'redo', message: 'Modification rétablie.' };
  if (/^(reinitialise(?: la carte| tout)?|reset)$/.test(command)) return { action: 'reset', message: 'Carte réinitialisée.' };
  if (/^(efface|retire|supprime|reinitialise) (tous )?les filtres$/.test(command)) {
    return { next: { ...state, filters: [] }, message: 'Filtres effacés.' };
  }

  const dimensions = node.columns.map((_, i) => i).filter(i => i !== node.measure);
  const axis = command.match(/^(tous les|toutes les|regroupe par|groupe par|compare|compare par|courbe par|evolution par) (.+)$/);
  if (axis) {
    const target = axis[2].replace(/^(?:les? |la |l')/, '');
    const found = dimensions.filter(i => {
      const name = fold(node.columns[i]);
      return name === target || plural(name) === target;
    });
    if (found.length !== 1) return { error: 'Choisissez une colonne de regroupement sans ambiguïté.' };
    const [index] = found;
    const name = node.columns[index];
    if (axis[1].startsWith('tou')) {
      return { next: { ...state, filters: state.filters.filter(([i]) => i !== index) }, message: `Filtre retiré : ${name}.` };
    }
    const trend = /^(courbe|evolution)/.test(axis[1]);
    const group = trend ? (state.group === index ? state.series : state.group) : index;
    const series = trend ? index : (state.series === index ? state.group : state.series);
    return { next: { ...state, group, series }, message: `${trend ? 'Courbe' : 'Regroupement'} : ${name}.` };
  }

  const view = command.match(/^(masque|cache|retire|remets|ajoute|affiche|montre) (?:(seulement|uniquement) )?(?:les? |la |l')?(.+)$/);
  if (view) {
    const id = [...views].find(([, names]) => names.includes(view[3]))?.[0];
    const hide = /^(masque|cache|retire)$/.test(view[1]);
    if (id && (!view[2] || /^(affiche|montre)$/.test(view[1]))) {
      const visible = view[2] ? [id] : hide ? state.views.filter(item => item !== id) : [...new Set([...state.views, id])];
      if (!visible.length) return { error: 'Gardez au moins une vue visible.' };
      return { next: { ...state, views: visible }, message: `Vue ${views.get(id)[0]} ${hide ? 'masquée' : 'affichée'}.` };
    }
    if (!/^(affiche|montre)$/.test(view[1])) return { error: 'Vue ou action non reconnue.' };
  }

  const phrase = command.replace(/^(?:(?:garde|affiche|montre) (?:seulement |uniquement )?|uniquement |seulement |filtre sur )/, '');
  return filterValues(phrase, node, state, dimensions);
}
