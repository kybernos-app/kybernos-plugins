// Is a switch of the core (features.json) on? Pure: the host asks it for its routes, the robot for `satellites --liste`.
// The choices live in the activation file of the satellites (~/.dsh/kybernos/satellites-actives.json):
//   defaut "developpement"  off, unless the id is in `developpement` (switched on by name);
//   defaut "actif"          on, unless the id is in `desactives` (switched off by name).
// A switch features.json does not declare is off: an unreadable list never opens what is not ready.

/**
 * @param {{ features: object|null, brut: any, id: string }} what
 *   features: the `features` object of features.json; brut: the parsed activation file (null when there is none).
 */
export function featureOn ({ features, brut, id }) {
  if (features === null || typeof features !== 'object' || !Object.hasOwn(features, id)) return false
  const holds = (list) => Array.isArray(brut?.[list]) && brut[list].includes(id)
  return features[id]?.defaut === 'developpement' ? holds('developpement') : !holds('desactives')
}
