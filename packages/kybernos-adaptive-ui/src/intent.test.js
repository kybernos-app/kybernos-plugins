import assert from 'node:assert/strict';
import test from 'node:test';
import { interpret } from './intent.js';

const node = {
  columns: ['Mois', 'Ville', 'Canal', 'Ventes'], measure: 3, group: 1, series: 0,
  views: ['metrics', 'bars', 'trend', 'table'],
  rows: [['Mars', 'Paris', 'Web', 42], ['Mars', 'Lyon', 'Web', 32], ['Février', 'Lyon', 'Boutique', 10]]
};
const state = { group: 1, series: 0, filters: [], views: node.views, extra: { sort: 2 } };
function edit(text, current = state, card = node) {
  const before = structuredClone(current);
  const result = interpret(text, card, current);
  assert.deepEqual(current, before);
  assert.ok(result.next && result.message, `${text}: ${result.error}`);
  assert.deepEqual(result.next.extra, current.extra);
  return result.next;
}

test('filter edits compose and retain exact row spelling', () => {
  const lyon = edit('Garde seulement Lyon');
  assert.deepEqual(lyon.filters, [[1, 'Lyon']]);
  const paris = edit('Paris en mars', lyon);
  assert.deepEqual(new Map(paris.filters), new Map([[0, 'Mars'], [1, 'Paris']]));
  const web = edit(' UNIQUEMENT   web à LYON !', paris);
  assert.deepEqual(new Map(web.filters), new Map([[0, 'Mars'], [1, 'Lyon'], [2, 'Web']]));
  assert.deepEqual(edit('Toutes les villes', web).filters, [[0, 'Mars'], [2, 'Web']]);
  assert.deepEqual(edit('efface les filtres', web).filters, []);
  assert.deepEqual(edit('fevrier').filters, [[0, 'Février']]);
});

test('grouping and series swap axes only when they overlap', () => {
  const canal = edit('Regroupe par canal');
  assert.equal(canal.group, 2);
  assert.deepEqual(edit('compare les villes', canal), state);
  const swapped = { ...state, group: 0, series: 1 };
  assert.deepEqual(edit('Regroupe par mois'), swapped);
  assert.deepEqual(edit('courbe par ville'), swapped);
  assert.deepEqual(edit('compare les canaux'), canal);
});

test('views remain unique and nonempty', () => {
  assert.deepEqual(edit('masque le tableau').views, ['metrics', 'bars', 'trend']);
  const table = edit('affiche seulement le tableau');
  assert.deepEqual(table.views, ['table']);
  assert.ok(interpret('masque le tableau', node, table).error);
  const trend = edit('remets la courbe', table);
  assert.deepEqual(trend.views, ['table', 'trend']);
  assert.deepEqual(edit('remets la courbe', trend), trend);
  assert.deepEqual(edit('affiche uniquement les indicateurs').views, ['metrics']);
});

test('history commands leave history to the caller', () => {
  for (const [command, action] of [['annule', 'undo'], ['RÉTABLIS', 'redo'], ['réinitialise', 'reset']]) {
    const result = interpret(command, node, state);
    assert.equal(result.action, action);
    assert.ok(result.message && !result.next);
  }
});

test('no partial matches, incompatible selections, measure edits or arbitrary writes', () => {
  for (const text of [null, '', 'Lyon et Paris', 'Lyon ou Paris', 'Paris en février', 'Lyon sauf Web',
    'compare les ventes', 'annule et réinitialise', 'masque et affiche la courbe', 'masque le tableau et Lyon',
    'affiche une carte', 'Quel temps à Lyon ?', '42', '__proto__', 'state.title = 0', 'a'.repeat(257)]) {
    assert.deepEqual(Object.keys(interpret(text, node, state)), ['error'], String(text));
  }
  assert.ok(interpret('Boutique', node, edit('Paris')).error);
});

test('literal multi-word values, ambiguous dimensions, accents and segmentations', () => {
  const card = { ...node, measure: 1, columns: ['Zone', 'CA', 'Région'],
    rows: [['Île de France', 1, 'Centre'], ['Centre', 2, 'Est'], ['Été', 3, 'Sud'], ['Ete', 4, 'Nord'],
      ['Paris en mars', 5, 'Ouest'], ['Paris', 6, 'Mars']] };
  const current = { ...state, group: 2 };
  assert.deepEqual(edit('ile de france', current, card).filters, [[0, 'Île de France']]);
  for (const text of ['centre', 'été', 'Paris en mars']) assert.ok(interpret(text, card, current).error);
});

test('six-column cards support five simultaneous dimensions', () => {
  const card = { columns: ['Ville', 'District', 'Année', 'Mois', 'Canal', 'Total'], measure: 5,
    rows: [['Paris', 'Arts et Métiers', '2026', 'Mars', 'Web', 42]] };
  const next = edit('Web à Paris en Mars en 2026 et Arts et Métiers', state, card);
  assert.deepEqual(new Map(next.filters), new Map(card.rows[0].slice(0, 5).map((v, i) => [i, v])));
});
