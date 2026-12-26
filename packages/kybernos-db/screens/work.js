/* kybernos-db screens: what the lists of the ALM, Knowledge and Creative Studio add to smart.js: an example of search, and the warnings a sentence or the panel can ask for. */
const wkt = (fr, en) => kt(fr, en);
/* not finished yet, late, finished: said the same way in every table that has a status */
const openF = [wkt('Pas terminé', 'Not done'), /\b(pas termines?e?s?|a faire|a traiter|not done|unresolved)\b/], lateF = [wkt('En retard', 'Late'), /en retard|\blate\b|overdue/];
const workTable = (key, ex, due) => {
  const d = () => BYKEY[key], open = r => !isDone(d(), r);
  SMART[key] = { ex, ...(due ? { dates: { [due]: 'next' } } : {}), flags: [['open', ...openF, open, 5], ...(due ? [['late', ...lateF, r => open(r) && !!r[due] && r[due] < day(0), 9]] : [])] };
};
if (APP.id === 'alm') {
  workTable('bug', wkt('P1 ouverts', 'open P1'));
  workTable('test_run', wkt('web en cours', 'running web'));
  workTable('milestone', wkt('en retard', 'late'), 'due_date');
  workTable('improvement', wkt('proposées, effort S', 'proposed, effort S'));
  SMART.test_case = { ex: wkt('P1 échoués', 'failed P1') };
  SMART.test_result = { ex: wkt('bloqués', 'blocked') };
} else if (APP.id === 'knowledge') SMART.knowledge_article = { ex: wkt('brouillons facturation', 'draft billing') };
else if (APP.id === 'creative') {
  SMART.creation = { ex: wkt('vidéos à approuver', 'videos to approve') };
  SMART.creative_asset = { ex: wkt('images à vérifier', 'images to check') };
}
