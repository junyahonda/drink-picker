import test from 'node:test';
import assert from 'node:assert/strict';
import { DRINKS, CATEGORIES, OCCASIONS, FLAVORS, BUDGETS } from '../data/drinks.js';
import {
  filterDrinks,
  sortDrinks,
  parsePrice,
  getStylesForCategory,
  getCategoryCounts,
  pickRecommendation,
  getSimilarDrinks,
  formatPriceTier,
  formatShoppingList,
} from '../lib/picker.js';

test('catalog integrity: unique ids, valid categories, flavors, occasions, and broad coverage', () => {
  const ids = new Set();
  const validCategories = new Set(CATEGORIES.map((c) => c.id).filter((id) => id !== 'all'));
  const validOccasions = new Set(OCCASIONS.map((o) => o.id));
  const validFlavors = new Set(FLAVORS.map((f) => f.id));

  assert.ok(DRINKS.length >= 90, `Expected at least 90 drinks, got ${DRINKS.length}`);

  const counts = getCategoryCounts(DRINKS);
  assert.ok(counts.beer >= 25, `Expected at least 25 beers, got ${counts.beer}`);
  assert.ok(counts.wine >= 25, `Expected at least 25 wines, got ${counts.wine}`);
  assert.ok(counts.spirits >= 35, `Expected at least 35 spirits, got ${counts.spirits}`);

  for (const d of DRINKS) {
    assert.ok(d.id && !ids.has(d.id), `Duplicate or empty id: ${d.id}`);
    ids.add(d.id);
    assert.ok(validCategories.has(d.category), `Invalid category on ${d.id}: ${d.category}`);
    assert.ok(d.brand && d.name && d.style && d.summary, `Missing required text on ${d.id}`);
    assert.ok(d.priceTier >= 1 && d.priceTier <= 4, `Invalid priceTier on ${d.id}`);
    const price = parsePrice(d.priceRange);
    assert.ok(Number.isFinite(price), `Unparseable priceRange on ${d.id}: ${d.priceRange}`);
    const expectedTier = price < 15 ? 1 : price <= 35 ? 2 : price <= 65 ? 3 : 4;
    assert.equal(d.priceTier, expectedTier, `priceTier mismatch on ${d.id} (${d.priceRange})`);
    assert.ok(typeof d.abv === 'number' && d.abv >= 0 && d.abv <= 80, `Invalid ABV on ${d.id}`);
    assert.ok(d.flavors.length > 0, `No flavors on ${d.id}`);
    assert.ok(d.occasions.length > 0, `No occasions on ${d.id}`);
    for (const f of d.flavors) assert.ok(validFlavors.has(f), `Unknown flavor ${f} on ${d.id}`);
    for (const o of d.occasions) assert.ok(validOccasions.has(o), `Unknown occasion ${o} on ${d.id}`);
  }
});

test('filterDrinks filters by category, style, occasion, flavor, budget, and accent-insensitive query', () => {
  const beers = filterDrinks(DRINKS, { category: 'beer' });
  assert.ok(beers.every((d) => d.category === 'beer'));

  const tequilas = filterDrinks(DRINKS, { category: 'spirits', style: 'Tequila' });
  assert.ok(tequilas.length >= 5);
  assert.ok(tequilas.every((d) => d.style === 'Tequila'));

  const smokySippers = filterDrinks(DRINKS, { flavor: 'smoky', occasion: 'sipping' });
  assert.ok(smokySippers.some((d) => d.id === 'lagavulin-16'));

  const budgetOne = filterDrinks(DRINKS, { budget: 1 });
  assert.ok(budgetOne.length > 0 && budgetOne.every((d) => d.priceTier === 1));

  // Accent-insensitive search (Espolòn / Patrón / Moët)
  const patron = filterDrinks(DRINKS, { query: 'patron' });
  assert.ok(patron.some((d) => d.id === 'patron-silver'));

  const espolon = filterDrinks(DRINKS, { query: 'espolon margarita' });
  assert.ok(espolon.some((d) => d.id === 'espolon-blanco'));

  // Curly vs straight apostrophes
  const tommys = filterDrinks(DRINKS, { query: "Tommy's Margarita" });
  assert.ok(tommys.some((d) => d.id === 'olmeca-altos-plata'));

  // Major household brands across beer, wine, spirits
  for (const brand of [
    'Budweiser',
    'Barefoot',
    'Yellow Tail',
    'Sutter Home',
    'Smirnoff',
    'Hennessy',
    'Jim Beam',
    'Crown Royal',
    'Jose Cuervo',
    'Malibu',
    'Kahlua',
    'Jagermeister',
  ]) {
    const hits = filterDrinks(DRINKS, { query: brand });
    assert.ok(hits.length > 0, `Expected catalog to include ${brand}`);
  }
});

test('savedOnly filter returns only bookmarked ids', () => {
  const saved = new Set(['modelo-especial', 'buffalo-trace']);
  const results = filterDrinks(DRINKS, { savedOnly: true, savedIds: saved });
  assert.equal(results.length, 2);
  assert.deepEqual(
    results.map((d) => d.id).sort(),
    ['buffalo-trace', 'modelo-especial']
  );
});

test('sortDrinks sorts by displayed numeric price, abv, and name without mutating input', () => {
  const subset = DRINKS.filter((d) => ['four-roses-small-batch', 'wild-turkey-101', 'buffalo-trace'].includes(d.id));
  const byPriceAsc = sortDrinks(subset, 'price-asc');
  assert.notEqual(byPriceAsc, subset);
  assert.deepEqual(
    byPriceAsc.map((d) => d.id),
    ['wild-turkey-101', 'buffalo-trace', 'four-roses-small-batch']
  );
  const byPriceDesc = sortDrinks(subset, 'price-desc');
  assert.deepEqual(
    byPriceDesc.map((d) => d.id),
    ['four-roses-small-batch', 'buffalo-trace', 'wild-turkey-101']
  );
  const byAbvDesc = sortDrinks(DRINKS, 'abv-desc');
  assert.ok(byAbvDesc[0].abv >= byAbvDesc[byAbvDesc.length - 1].abv);
});

test('pickRecommendation avoids repeating excluded id when alternatives exist', () => {
  const candidates = DRINKS.slice(0, 3);
  const picked = pickRecommendation(candidates, candidates[0].id, () => 0);
  assert.notEqual(picked.id, candidates[0].id);
  assert.equal(pickRecommendation([], null), null);
});

test('getSimilarDrinks returns relevant alternatives excluding self and preserves NA choice', () => {
  const target = DRINKS.find((d) => d.id === 'buffalo-trace');
  const similar = getSimilarDrinks(target, DRINKS, 3);
  assert.equal(similar.length, 3);
  assert.ok(similar.every((d) => d.id !== target.id));
  assert.ok(similar.every((d) => d.category === 'spirits'));

  const naTarget = DRINKS.find((d) => d.id === 'athletic-run-wild-na');
  const naSimilar = getSimilarDrinks(naTarget, DRINKS, 3);
  assert.ok(naSimilar.length > 0);
  assert.ok(naSimilar.every((d) => d.abv < 0.5));
});

test('getStylesForCategory, formatPriceTier, and formatShoppingList', () => {
  const wineStyles = getStylesForCategory(DRINKS, 'wine');
  assert.ok(wineStyles.some((s) => s.style === 'Cabernet Sauvignon'));
  assert.equal(formatPriceTier(3), '$$$');
  assert.equal(BUDGETS.length, 5);

  const list = formatShoppingList([DRINKS[0]]);
  assert.ok(list.includes(DRINKS[0].name));
});
