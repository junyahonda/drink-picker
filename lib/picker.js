export function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .trim();
}

export function getStylesForCategory(drinks, category = 'all') {
  const counts = new Map();
  for (const drink of drinks) {
    if (category !== 'all' && drink.category !== category) continue;
    counts.set(drink.style, (counts.get(drink.style) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([style, count]) => ({ style, count }));
}

export function getCategoryCounts(drinks) {
  const counts = { all: drinks.length, beer: 0, wine: 0, spirits: 0 };
  for (const drink of drinks) {
    if (drink.category in counts) counts[drink.category] += 1;
  }
  return counts;
}

export function matchesQuery(drink, rawQuery) {
  const q = normalizeText(rawQuery);
  if (!q) return true;
  const haystack = normalizeText(
    [
      drink.name,
      drink.brand,
      drink.category,
      drink.style,
      drink.origin,
      drink.summary,
      drink.notes,
      drink.serve,
      ...(drink.flavors ?? []),
      ...(drink.occasions ?? []),
      ...(drink.pairings ?? []),
    ].join(' ')
  );
  const terms = q.split(/\s+/).filter(Boolean);
  return terms.every((term) => haystack.includes(term));
}

export function filterDrinks(drinks, filters = {}) {
  const {
    category = 'all',
    style = 'all',
    occasion = 'all',
    flavor = 'all',
    budget = 0,
    query = '',
    savedOnly = false,
    savedIds = new Set(),
  } = filters;

  return drinks.filter((drink) => {
    if (savedOnly && !savedIds.has(drink.id)) return false;
    if (category !== 'all' && drink.category !== category) return false;
    if (style !== 'all' && drink.style !== style) return false;
    if (occasion !== 'all' && !(drink.occasions ?? []).includes(occasion)) return false;
    if (flavor !== 'all' && !(drink.flavors ?? []).includes(flavor)) return false;
    if (budget > 0 && drink.priceTier !== budget) return false;
    if (!matchesQuery(drink, query)) return false;
    return true;
  });
}

export function parsePrice(priceRange) {
  const match = String(priceRange ?? '').match(/\$(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : Number.NaN;
}

export function sortDrinks(drinks, sortBy = 'popular') {
  const copy = [...drinks];
  const priceOf = (d) => {
    const parsed = parsePrice(d.priceRange);
    return Number.isFinite(parsed) ? parsed : d.priceTier * 20;
  };
  switch (sortBy) {
    case 'price-asc':
      return copy.sort((a, b) => priceOf(a) - priceOf(b) || a.name.localeCompare(b.name));
    case 'price-desc':
      return copy.sort((a, b) => priceOf(b) - priceOf(a) || a.name.localeCompare(b.name));
    case 'abv-asc':
      return copy.sort((a, b) => a.abv - b.abv || a.name.localeCompare(b.name));
    case 'abv-desc':
      return copy.sort((a, b) => b.abv - a.abv || a.name.localeCompare(b.name));
    case 'name':
      return copy.sort((a, b) => a.name.localeCompare(b.name));
    case 'popular':
    default:
      return copy;
  }
}

export function pickRecommendation(candidates, excludeId = null, randomFn = Math.random) {
  if (!candidates || candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];
  const pool = excludeId ? candidates.filter((d) => d.id !== excludeId) : candidates;
  const source = pool.length > 0 ? pool : candidates;
  const idx = Math.floor(randomFn() * source.length);
  return source[Math.min(Math.max(idx, 0), source.length - 1)];
}

export function isNonAlcoholic(drink) {
  return typeof drink?.abv === 'number' && drink.abv < 0.5;
}

export function getSimilarDrinks(target, allDrinks, limit = 3) {
  if (!target) return [];
  const targetIsNA = isNonAlcoholic(target);
  const scored = [];
  for (const drink of allDrinks) {
    if (drink.id === target.id) continue;
    if (isNonAlcoholic(drink) !== targetIsNA) continue;
    let score = 0;
    if (drink.category === target.category) score += 3;
    if (drink.style === target.style) score += 4;
    for (const f of drink.flavors ?? []) {
      if ((target.flavors ?? []).includes(f)) score += 2;
    }
    for (const o of drink.occasions ?? []) {
      if ((target.occasions ?? []).includes(o)) score += 1;
    }
    if (Math.abs(drink.priceTier - target.priceTier) <= 1) score += 1;
    if (score > 0) scored.push({ drink, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.drink.name.localeCompare(b.drink.name))
    .slice(0, limit)
    .map((entry) => entry.drink);
}

export function formatPriceTier(tier) {
  return '$'.repeat(Math.max(1, Math.min(4, Number(tier) || 1)));
}

export function formatShoppingList(drinks) {
  if (!drinks.length) return '';
  return drinks
    .map((d) => `• ${d.name} (${d.style}, ${d.priceRange})`)
    .join('\n');
}
