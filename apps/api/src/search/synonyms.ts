/**
 * Clothing terms shoppers in India and the Gulf use interchangeably, or spell differently.
 * Applied at search time, so re-wording this list only needs a restart, not a reindex.
 * Keep every term in exactly one group.
 */
export const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['kurta', 'kurti', 'kurtas', 'kurtis'],
  ['abaya', 'abayah', 'abayas'],
  ['kandura', 'kandoora', 'dishdasha', 'thobe', 'thawb', 'kanduras'],
  ['dupatta', 'chunni', 'odhni', 'stole'],
  ['lehenga', 'lehnga', 'ghagra', 'lehengas'],
  ['salwar', 'shalwar', 'salwaar'],
  ['churidar', 'churidaar'],
  ['saree', 'sari', 'sarees', 'saris'],
  ['palazzo', 'palazzos', 'plazo'],
  ['jeans', 'denim', 'denims'],
  ['tee', 't-shirt', 'tshirt', 'tees', 't-shirts', 'tshirts'],
  ['sneakers', 'trainers', 'kicks'],
  ['hijab', 'shayla', 'headscarf', 'hijabs'],
  ['kaftan', 'caftan', 'kaftans'],
  ['jutti', 'mojari', 'juttis', 'mojaris'],
  ['co-ord', 'coord', 'co-ords', 'coords', 'co-ord set', 'coord set'],
  ['anarkali', 'anarkalis'],
  ['pyjama', 'pajama', 'pyjamas', 'pajamas'],
  ['hoodie', 'hooded sweatshirt', 'hoodies'],
  ['jacket', 'jackets', 'coat'],
  ['dress', 'frock', 'dresses', 'frocks'],
  ['blouse', 'choli', 'blouses'],
];

/** Solr-style rules (`a, b, c`), the inline format the OpenSearch synonym_graph filter takes. */
export function synonymRules(): string[] {
  return SYNONYM_GROUPS.map((group) => group.map((t) => t.toLowerCase()).join(', '));
}
