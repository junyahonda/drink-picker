import { DRINKS, CATEGORIES, OCCASIONS, FLAVORS, BUDGETS } from './data/drinks.js';
import {
  filterDrinks,
  sortDrinks,
  getStylesForCategory,
  getCategoryCounts,
  pickRecommendation,
  getSimilarDrinks,
  formatPriceTier,
  formatShoppingList,
} from './lib/picker.js';

const AGE_KEY = 'drink_picker_age_verified_v1';
const SAVED_KEY = 'drink_picker_saved_ids_v1';

const FLAVOR_LABELS = Object.fromEntries(FLAVORS.map((f) => [f.id, f.label]));
const OCCASION_LABELS = Object.fromEntries(OCCASIONS.map((o) => [o.id, o.label]));
const DRINKS_BY_ID = new Map(DRINKS.map((d) => [d.id, d]));

const state = {
  category: 'all',
  style: 'all',
  occasion: 'all',
  flavor: 'all',
  budget: 0,
  query: '',
  sortBy: 'popular',
  savedOnly: false,
  savedIds: loadSavedIds(),
  recommendedId: null,
  activeDetailId: null,
};

const els = {
  ageGate: document.getElementById('age-gate'),
  ageGateActions: document.getElementById('age-gate-actions'),
  ageDeniedPanel: document.getElementById('age-denied-panel'),
  ageConfirmBtn: document.getElementById('age-confirm-btn'),
  ageDenyBtn: document.getElementById('age-deny-btn'),
  ageRetryBtn: document.getElementById('age-retry-btn'),
  resetAgeBtn: document.getElementById('reset-age-btn'),

  appShell: document.getElementById('app-shell'),
  categoryTabs: document.getElementById('category-tabs'),
  savedToggleBtn: document.getElementById('saved-toggle-btn'),
  savedCount: document.getElementById('saved-count'),
  searchInput: document.getElementById('search-input'),
  searchClearBtn: document.getElementById('search-clear-btn'),
  pickForMeBtn: document.getElementById('pick-for-me-btn'),
  recBanner: document.getElementById('recommendation-banner'),

  occasionChips: document.getElementById('occasion-chips'),
  flavorChips: document.getElementById('flavor-chips'),
  budgetChips: document.getElementById('budget-chips'),
  styleChips: document.getElementById('style-chips'),

  resultsCount: document.getElementById('results-count'),
  clearFiltersBtn: document.getElementById('clear-filters-btn'),
  copyListBtn: document.getElementById('copy-list-btn'),
  sortSelect: document.getElementById('sort-select'),
  drinksList: document.getElementById('drinks-list'),
  emptyState: document.getElementById('empty-state'),
  emptyStateTitle: document.getElementById('empty-state-title'),
  emptyStateCopy: document.getElementById('empty-state-copy'),
  emptyResetBtn: document.getElementById('empty-reset-btn'),

  detailBackdrop: document.getElementById('detail-backdrop'),
  detailContent: document.getElementById('detail-content'),
  toast: document.getElementById('toast'),
};

let toastTimer = null;
let lastFocusedElement = null;

function loadSavedIds() {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id) => DRINKS_BY_ID.has(id)));
  } catch {
    return new Set();
  }
}

function persistSavedIds() {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify([...state.savedIds]));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

function isAgeVerified() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('resetAge') === '1') {
    try {
      localStorage.removeItem(AGE_KEY);
    } catch {
      // ignore
    }
    return false;
  }
  try {
    return localStorage.getItem(AGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function setAgeVerified(verified) {
  try {
    if (verified) {
      localStorage.setItem(AGE_KEY, 'true');
    } else {
      localStorage.removeItem(AGE_KEY);
    }
  } catch {
    // ignore
  }
}

function showAgeGate() {
  els.ageGate.hidden = false;
  els.ageGateActions.hidden = false;
  els.ageDeniedPanel.hidden = true;
  els.appShell.hidden = true;
  els.ageConfirmBtn.focus();
}

function unlockApp() {
  els.ageGate.hidden = true;
  els.appShell.hidden = false;
  renderAll();
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2200);
}

function getFilteredDrinks() {
  const filtered = filterDrinks(DRINKS, state);
  return sortDrinks(filtered, state.sortBy);
}

function hasActiveFilters() {
  return (
    state.category !== 'all' ||
    state.style !== 'all' ||
    state.occasion !== 'all' ||
    state.flavor !== 'all' ||
    state.budget !== 0 ||
    state.query.trim() !== '' ||
    state.savedOnly
  );
}

function resetFilters() {
  state.category = 'all';
  state.style = 'all';
  state.occasion = 'all';
  state.flavor = 'all';
  state.budget = 0;
  state.query = '';
  state.savedOnly = false;
  state.recommendedId = null;
  els.searchInput.value = '';
  els.searchClearBtn.hidden = true;
  renderAll();
}

function toggleSaved(id) {
  const drink = DRINKS_BY_ID.get(id);
  if (!drink) return;
  const latest = loadSavedIds();
  if (latest.has(id)) {
    latest.delete(id);
    showToast(`Removed ${drink.brand} from list`);
  } else {
    latest.add(id);
    showToast(`Saved ${drink.name}`);
  }
  state.savedIds = latest;
  persistSavedIds();
  renderAll();
  if (state.activeDetailId === id) {
    renderDetailSheet(id);
  }
}

function renderCategoryTabs() {
  const counts = getCategoryCounts(DRINKS);
  els.categoryTabs.innerHTML = CATEGORIES.map((cat) => {
    const active = state.category === cat.id;
    return `
      <button
        type="button"
        class="cat-tab"
        data-category="${cat.id}"
        aria-pressed="${active}"
      >
        <span>${escapeHtml(cat.label)}</span>
        <span class="cat-count">${counts[cat.id]}</span>
      </button>
    `;
  }).join('');
}

function renderFilterChips() {
  els.occasionChips.innerHTML = [
    { id: 'all', label: 'Any' },
    ...OCCASIONS,
  ]
    .map(
      (item) => `
        <button
          type="button"
          class="chip"
          data-filter="occasion"
          data-value="${item.id}"
          aria-pressed="${state.occasion === item.id}"
        >${escapeHtml(item.label)}</button>
      `
    )
    .join('');

  els.flavorChips.innerHTML = [
    { id: 'all', label: 'Any' },
    ...FLAVORS,
  ]
    .map(
      (item) => `
        <button
          type="button"
          class="chip"
          data-filter="flavor"
          data-value="${item.id}"
          aria-pressed="${state.flavor === item.id}"
        >${escapeHtml(item.label)}</button>
      `
    )
    .join('');

  els.budgetChips.innerHTML = BUDGETS.map(
    (item) => `
      <button
        type="button"
        class="chip"
        data-filter="budget"
        data-value="${item.id}"
        aria-pressed="${state.budget === item.id}"
      >${escapeHtml(item.label)}</button>
    `
  ).join('');

  const styles = getStylesForCategory(DRINKS, state.category);
  if (state.style !== 'all' && !styles.some((s) => s.style === state.style)) {
    state.style = 'all';
  }
  els.styleChips.innerHTML = [
    { style: 'all', label: 'All styles' },
    ...styles.map((s) => ({ style: s.style, label: `${s.style} (${s.count})` })),
  ]
    .map(
      (item) => `
        <button
          type="button"
          class="chip"
          data-filter="style"
          data-value="${escapeHtml(item.style)}"
          aria-pressed="${state.style === item.style}"
        >${escapeHtml(item.label)}</button>
      `
    )
    .join('');
}

function renderRecommendation() {
  if (state.savedOnly && state.recommendedId && !state.savedIds.has(state.recommendedId)) {
    state.recommendedId = null;
  }
  if (!state.recommendedId) {
    els.recBanner.hidden = true;
    els.recBanner.innerHTML = '';
    return;
  }
  const drink = DRINKS_BY_ID.get(state.recommendedId);
  if (!drink) {
    els.recBanner.hidden = true;
    return;
  }
  const saved = state.savedIds.has(drink.id);
  els.recBanner.hidden = false;
  els.recBanner.innerHTML = `
    <div class="rec-header">
      <span class="rec-kicker">Top Pick For You</span>
      <button type="button" class="rec-dismiss" data-action="dismiss-rec" aria-label="Dismiss pick">&times;</button>
    </div>
    <h2 class="rec-title">${escapeHtml(drink.name)}</h2>
    <p class="rec-meta">${escapeHtml(drink.style)} &middot; ${escapeHtml(drink.priceRange)} &middot; ${drink.abv}% ABV &middot; ${escapeHtml(drink.origin)}</p>
    <p class="rec-summary">${escapeHtml(drink.summary)}</p>
    <div class="rec-actions">
      <button type="button" class="btn btn-primary" data-action="open-detail" data-id="${drink.id}">Details &amp; pairings</button>
      <button type="button" class="btn btn-secondary" data-action="toggle-save" data-id="${drink.id}">${saved ? '★ Saved' : '☆ Save to list'}</button>
      <button type="button" class="btn btn-secondary" data-action="reroll-pick">Try another</button>
    </div>
  `;
}

function renderDrinkCards(drinks) {
  els.savedCount.textContent = String(state.savedIds.size);
  els.savedToggleBtn.setAttribute('aria-pressed', String(state.savedOnly));
  els.clearFiltersBtn.hidden = !hasActiveFilters();
  els.copyListBtn.hidden = !(state.savedOnly && drinks.length > 0);

  const label = state.savedOnly
    ? `${drinks.length} saved ${drinks.length === 1 ? 'drink' : 'drinks'}`
    : `${drinks.length} ${drinks.length === 1 ? 'drink' : 'drinks'}`;
  els.resultsCount.textContent = label;

  if (drinks.length === 0) {
    els.drinksList.innerHTML = '';
    els.emptyState.hidden = false;
    if (state.savedOnly && state.savedIds.size === 0) {
      els.emptyStateTitle.textContent = 'Your shopping list is empty.';
      els.emptyStateCopy.textContent = 'Tap the star on any drink to save it for your store run.';
      els.emptyResetBtn.textContent = 'Browse all drinks';
    } else {
      els.emptyStateTitle.textContent = 'No drinks match those filters.';
      els.emptyStateCopy.textContent = 'Try loosening a filter or searching another brand, food, or cocktail.';
      els.emptyResetBtn.textContent = 'Reset filters';
    }
    return;
  }

  els.emptyState.hidden = true;
  els.drinksList.innerHTML = drinks
    .map((drink) => {
      const saved = state.savedIds.has(drink.id);
      const badgeClass = `badge-${drink.category}`;
      return `
        <article class="drink-card">
          <div class="card-top">
            <div class="card-badges">
              <span class="badge ${badgeClass}">${escapeHtml(drink.style)}</span>
              <span class="badge badge-neutral">${formatPriceTier(drink.priceTier)}</span>
            </div>
            <button
              type="button"
              class="save-btn"
              data-action="toggle-save"
              data-id="${drink.id}"
              aria-pressed="${saved}"
              aria-label="${saved ? `Remove ${escapeHtml(drink.name)} from list` : `Save ${escapeHtml(drink.name)} to list`}"
            >${saved ? '&#9733;' : '&#9734;'}</button>
          </div>
          <button type="button" class="card-body-btn" data-action="open-detail" data-id="${drink.id}">
            <h2 class="drink-name">${escapeHtml(drink.name)}</h2>
            <p class="drink-meta">
              <span class="price-tag">${escapeHtml(drink.priceRange)}</span>
              <span>&middot;</span>
              <span>${drink.abv}% ABV</span>
              <span>&middot;</span>
              <span>${escapeHtml(drink.origin)}</span>
            </p>
            <p class="drink-summary">${escapeHtml(drink.summary)}</p>
            <div class="card-tags">
              ${drink.flavors
                .slice(0, 3)
                .map((f) => `<span class="mini-tag">${escapeHtml(FLAVOR_LABELS[f] ?? f)}</span>`)
                .join('')}
            </div>
          </button>
        </article>
      `;
    })
    .join('');
}

function renderDetailSheet(id) {
  const drink = DRINKS_BY_ID.get(id);
  if (!drink) return;
  const wasClosed = els.detailBackdrop.hidden;
  if (wasClosed && document.activeElement instanceof HTMLElement) {
    lastFocusedElement = document.activeElement;
  }
  state.activeDetailId = id;
  const saved = state.savedIds.has(drink.id);
  const similar = getSimilarDrinks(drink, DRINKS, 3);
  const badgeClass = `badge-${drink.category}`;

  els.detailContent.innerHTML = `
    <div class="sheet-header">
      <div>
        <div class="card-badges">
          <span class="badge ${badgeClass}">${escapeHtml(drink.style)}</span>
          <span class="badge badge-neutral">${escapeHtml(drink.brand)}</span>
        </div>
        <h2 id="detail-title" class="sheet-title">${escapeHtml(drink.name)}</h2>
      </div>
      <button type="button" class="sheet-close" data-action="close-detail" aria-label="Close details">&times;</button>
    </div>

    <div class="sheet-stats">
      <div class="stat-box">
        <span class="stat-label">Typical Price</span>
        <span class="stat-value">${escapeHtml(drink.priceRange)}</span>
      </div>
      <div class="stat-box">
        <span class="stat-label">ABV</span>
        <span class="stat-value">${drink.abv}%</span>
      </div>
      <div class="stat-box">
        <span class="stat-label">Origin</span>
        <span class="stat-value">${escapeHtml(drink.origin)}</span>
      </div>
    </div>

    <div class="sheet-section">
      <h3>Why buy it</h3>
      <p>${escapeHtml(drink.summary)}</p>
    </div>

    <div class="sheet-section">
      <h3>Tasting notes</h3>
      <p>${escapeHtml(drink.notes)}</p>
    </div>

    <div class="sheet-section">
      <h3>How to serve</h3>
      <p>${escapeHtml(drink.serve)}</p>
    </div>

    <div class="sheet-section">
      <h3>Best with</h3>
      <div class="card-tags">
        ${drink.pairings.map((p) => `<span class="mini-tag">${escapeHtml(p)}</span>`).join('')}
      </div>
    </div>

    <div class="sheet-section">
      <h3>Vibe &amp; flavor</h3>
      <div class="card-tags">
        ${drink.occasions.map((o) => `<span class="mini-tag">${escapeHtml(OCCASION_LABELS[o] ?? o)}</span>`).join('')}
        ${drink.flavors.map((f) => `<span class="mini-tag">${escapeHtml(FLAVOR_LABELS[f] ?? f)}</span>`).join('')}
      </div>
    </div>

    <div class="sheet-actions">
      <button type="button" class="btn btn-primary" data-action="toggle-save" data-id="${drink.id}">
        ${saved ? '★ Saved in My List' : '☆ Save to My List'}
      </button>
    </div>

    ${
      similar.length > 0
        ? `
      <div class="sheet-section">
        <h3>If it's out of stock, try</h3>
        <div class="similar-list">
          ${similar
            .map(
              (alt) => `
                <button type="button" class="similar-btn" data-action="open-detail" data-id="${alt.id}">
                  <div>
                    <div class="similar-name">${escapeHtml(alt.name)}</div>
                    <div class="similar-sub">${escapeHtml(alt.style)} &middot; ${escapeHtml(alt.priceRange)}</div>
                  </div>
                  <span aria-hidden="true">&rsaquo;</span>
                </button>
              `
            )
            .join('')}
        </div>
      </div>
    `
        : ''
    }
  `;

  els.detailBackdrop.hidden = false;
  els.appShell.inert = true;
  document.body.style.overflow = 'hidden';
  const closeBtn = els.detailContent.querySelector('.sheet-close');
  if (closeBtn instanceof HTMLElement) {
    closeBtn.focus();
  }
}

function closeDetailSheet() {
  state.activeDetailId = null;
  els.detailBackdrop.hidden = true;
  els.appShell.inert = false;
  document.body.style.overflow = '';
  if (lastFocusedElement && lastFocusedElement.isConnected) {
    lastFocusedElement.focus();
  }
  lastFocusedElement = null;
}

function triggerPickForMe() {
  const candidates = getFilteredDrinks();
  if (candidates.length === 0) {
    showToast('No matching drinks to pick from');
    return;
  }
  const picked = pickRecommendation(candidates, state.recommendedId);
  if (picked) {
    state.recommendedId = picked.id;
    renderRecommendation();
    els.recBanner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function renderAll() {
  renderCategoryTabs();
  renderFilterChips();
  renderRecommendation();
  renderDrinkCards(getFilteredDrinks());
}

// ==================== EVENT LISTENERS ====================
els.ageConfirmBtn.addEventListener('click', () => {
  setAgeVerified(true);
  unlockApp();
});

els.ageDenyBtn.addEventListener('click', () => {
  setAgeVerified(false);
  els.ageGateActions.hidden = true;
  els.ageDeniedPanel.hidden = false;
});

els.ageRetryBtn.addEventListener('click', () => {
  els.ageGateActions.hidden = false;
  els.ageDeniedPanel.hidden = true;
  els.ageConfirmBtn.focus();
});

els.resetAgeBtn.addEventListener('click', () => {
  setAgeVerified(false);
  closeDetailSheet();
  showAgeGate();
});

els.categoryTabs.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-category]');
  if (!btn) return;
  state.category = btn.dataset.category;
  state.style = 'all';
  state.recommendedId = null;
  renderAll();
});

document.querySelector('.filters-section').addEventListener('click', (e) => {
  const chip = e.target.closest('[data-filter]');
  if (!chip) return;
  const { filter, value } = chip.dataset;
  if (filter === 'budget') {
    const num = Number(value);
    state.budget = state.budget === num ? 0 : num;
  } else {
    state[filter] = state[filter] === value ? 'all' : value;
  }
  state.recommendedId = null;
  renderAll();
});

els.searchInput.addEventListener('input', (e) => {
  state.query = e.target.value;
  els.searchClearBtn.hidden = state.query.length === 0;
  state.recommendedId = null;
  renderDrinkCards(getFilteredDrinks());
  renderRecommendation();
});

els.searchClearBtn.addEventListener('click', () => {
  state.query = '';
  els.searchInput.value = '';
  els.searchClearBtn.hidden = true;
  els.searchInput.focus();
  renderDrinkCards(getFilteredDrinks());
});

els.sortSelect.addEventListener('change', (e) => {
  state.sortBy = e.target.value;
  renderDrinkCards(getFilteredDrinks());
});

els.pickForMeBtn.addEventListener('click', triggerPickForMe);
els.clearFiltersBtn.addEventListener('click', resetFilters);
els.emptyResetBtn.addEventListener('click', resetFilters);

els.savedToggleBtn.addEventListener('click', () => {
  state.savedOnly = !state.savedOnly;
  state.recommendedId = null;
  renderAll();
});

els.copyListBtn.addEventListener('click', async () => {
  const savedDrinks = getFilteredDrinks();
  const text = formatShoppingList(savedDrinks);
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showToast('Shopping list copied');
  } catch {
    showToast('Could not copy to clipboard');
  }
});

document.addEventListener('click', (e) => {
  const actionEl = e.target.closest('[data-action]');
  if (!actionEl) return;
  const { action, id } = actionEl.dataset;
  if (action === 'toggle-save' && id) {
    toggleSaved(id);
  } else if (action === 'open-detail' && id) {
    renderDetailSheet(id);
  } else if (action === 'close-detail') {
    closeDetailSheet();
  } else if (action === 'dismiss-rec') {
    state.recommendedId = null;
    renderRecommendation();
  } else if (action === 'reroll-pick') {
    triggerPickForMe();
  }
});

els.detailBackdrop.addEventListener('click', (e) => {
  if (e.target === els.detailBackdrop) closeDetailSheet();
});

document.addEventListener('keydown', (e) => {
  if (!state.activeDetailId) return;
  if (e.key === 'Escape') {
    closeDetailSheet();
    return;
  }
  if (e.key === 'Tab') {
    const focusables = Array.from(
      els.detailContent.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});

window.addEventListener('storage', (e) => {
  if (e.key === SAVED_KEY) {
    state.savedIds = loadSavedIds();
    if (!els.appShell.hidden) {
      renderAll();
      if (state.activeDetailId) renderDetailSheet(state.activeDetailId);
    }
  }
});

// ==================== INIT ====================
if (isAgeVerified()) {
  unlockApp();
} else {
  showAgeGate();
}
