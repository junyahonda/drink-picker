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

  occasionSelect: document.getElementById('occasion-select'),
  flavorSelect: document.getElementById('flavor-select'),
  budgetSelect: document.getElementById('budget-select'),
  styleSelect: document.getElementById('style-select'),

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

function getAgeStatus() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('resetAge') === '1') {
    try {
      localStorage.removeItem(AGE_KEY);
    } catch {
      // ignore
    }
    return 'unset';
  }
  try {
    const val = localStorage.getItem(AGE_KEY);
    if (val === 'true') return 'verified';
    if (val === 'denied') return 'denied';
    return 'unset';
  } catch {
    return 'unset';
  }
}

function setAgeStatus(status) {
  try {
    if (status === 'verified') {
      localStorage.setItem(AGE_KEY, 'true');
    } else if (status === 'denied') {
      localStorage.setItem(AGE_KEY, 'denied');
    } else {
      localStorage.removeItem(AGE_KEY);
    }
  } catch {
    // ignore
  }
}

function showAgeGate(denied = false) {
  els.ageGate.hidden = false;
  els.ageGateActions.hidden = denied;
  els.ageDeniedPanel.hidden = !denied;
  els.appShell.hidden = true;
  if (denied) {
    els.ageRetryBtn.focus();
  } else {
    els.ageConfirmBtn.focus();
  }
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
  const wasSavedOnly = state.savedOnly;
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
  if (wasSavedOnly && history.state?.dpView === 'saved') {
    history.back();
  }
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
    renderDetailSheet(id, { pushHistory: false });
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

function renderFilterSelects() {
  els.occasionSelect.innerHTML = [
    { id: 'all', label: 'Any occasion' },
    ...OCCASIONS,
  ]
    .map(
      (item) =>
        `<option value="${item.id}"${state.occasion === item.id ? ' selected' : ''}>${escapeHtml(item.label)}</option>`
    )
    .join('');
  els.occasionSelect.classList.toggle('is-active', state.occasion !== 'all');

  els.flavorSelect.innerHTML = [
    { id: 'all', label: 'Any flavor' },
    ...FLAVORS,
  ]
    .map(
      (item) =>
        `<option value="${item.id}"${state.flavor === item.id ? ' selected' : ''}>${escapeHtml(item.label)}</option>`
    )
    .join('');
  els.flavorSelect.classList.toggle('is-active', state.flavor !== 'all');

  els.budgetSelect.innerHTML = BUDGETS.map(
    (item) =>
      `<option value="${item.id}"${state.budget === item.id ? ' selected' : ''}>${escapeHtml(
        item.id === 0 ? 'Any budget' : item.label
      )}</option>`
  ).join('');
  els.budgetSelect.classList.toggle('is-active', state.budget !== 0);

  const styles = getStylesForCategory(DRINKS, state.category);
  if (state.style !== 'all' && !styles.some((s) => s.style === state.style)) {
    state.style = 'all';
  }
  els.styleSelect.innerHTML = [
    { style: 'all', label: 'All styles' },
    ...styles.map((s) => ({ style: s.style, label: `${s.style} (${s.count})` })),
  ]
    .map(
      (item) =>
        `<option value="${escapeHtml(item.style)}"${state.style === item.style ? ' selected' : ''}>${escapeHtml(item.label)}</option>`
    )
    .join('');
  els.styleSelect.classList.toggle('is-active', state.style !== 'all');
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

function renderDetailSheet(id, { pushHistory = true } = {}) {
  const drink = DRINKS_BY_ID.get(id);
  if (!drink) return;
  const wasClosed = els.detailBackdrop.hidden;
  if (wasClosed && document.activeElement instanceof HTMLElement) {
    lastFocusedElement = document.activeElement;
  }
  state.activeDetailId = id;
  if (pushHistory) {
    if (wasClosed) {
      history.pushState(
        { dpView: 'detail', detailId: id, savedOnly: state.savedOnly },
        ''
      );
    } else if (history.state?.dpView === 'detail') {
      history.replaceState(
        { dpView: 'detail', detailId: id, savedOnly: state.savedOnly },
        ''
      );
    }
  }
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

function closeDetailSheet({ fromPopstate = false } = {}) {
  if (!state.activeDetailId && els.detailBackdrop.hidden) return;
  state.activeDetailId = null;
  els.detailBackdrop.hidden = true;
  els.appShell.inert = false;
  document.body.style.overflow = '';
  if (lastFocusedElement && lastFocusedElement.isConnected) {
    lastFocusedElement.focus();
  }
  lastFocusedElement = null;
  if (!fromPopstate && history.state?.dpView === 'detail') {
    history.back();
  }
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
  renderFilterSelects();
  renderRecommendation();
  renderDrinkCards(getFilteredDrinks());
}

// ==================== EVENT LISTENERS ====================
els.ageConfirmBtn.addEventListener('click', () => {
  setAgeStatus('verified');
  history.replaceState({ dpView: 'catalog' }, '');
  unlockApp();
});

els.ageDenyBtn.addEventListener('click', () => {
  setAgeStatus('denied');
  history.pushState({ dpView: 'age-denied' }, '');
  showAgeGate(true);
});

els.ageRetryBtn.addEventListener('click', () => {
  setAgeStatus('unset');
  if (history.state?.dpView === 'age-denied') {
    history.back();
  } else {
    showAgeGate(false);
  }
});

els.resetAgeBtn.addEventListener('click', () => {
  setAgeStatus('unset');
  state.savedOnly = false;
  closeDetailSheet({ fromPopstate: true });
  history.replaceState({ dpView: 'age-gate' }, '');
  showAgeGate(false);
});

els.categoryTabs.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-category]');
  if (!btn) return;
  state.category = btn.dataset.category;
  state.style = 'all';
  state.recommendedId = null;
  renderAll();
});

document.querySelector('.filters-section').addEventListener('change', (e) => {
  const select = e.target.closest('select[data-filter]');
  if (!select) return;
  const { filter } = select.dataset;
  if (filter === 'budget') {
    state.budget = Number(select.value) || 0;
  } else {
    state[filter] = select.value;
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
  const nextSavedOnly = !state.savedOnly;
  state.savedOnly = nextSavedOnly;
  state.recommendedId = null;
  if (nextSavedOnly) {
    history.pushState({ dpView: 'saved' }, '');
    renderAll();
  } else if (history.state?.dpView === 'saved') {
    history.back();
  } else {
    renderAll();
  }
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

window.addEventListener('popstate', (e) => {
  const view = e.state?.dpView;

  // Handle Android Back while age gate is shown
  if (!els.ageGate.hidden) {
    if (view === 'age-denied') {
      setAgeStatus('denied');
      showAgeGate(true);
    } else {
      if (getAgeStatus() === 'denied') {
        setAgeStatus('unset');
      }
      showAgeGate(false);
    }
    return;
  }

  // Handle Android Back while detail sheet is open
  if (state.activeDetailId && view !== 'detail') {
    closeDetailSheet({ fromPopstate: true });
    if (view === 'saved' && !state.savedOnly) {
      state.savedOnly = true;
      renderAll();
    } else if (view !== 'saved' && state.savedOnly) {
      state.savedOnly = false;
      renderAll();
    }
    return;
  }

  // Handle Forward into a detail sheet
  if (view === 'detail' && e.state?.detailId) {
    if (typeof e.state.savedOnly === 'boolean' && state.savedOnly !== e.state.savedOnly) {
      state.savedOnly = e.state.savedOnly;
      renderAll();
    }
    renderDetailSheet(e.state.detailId, { pushHistory: false });
    return;
  }

  // Handle Android Back / Forward between Saved List and Catalog
  const shouldBeSaved = view === 'saved';
  if (state.savedOnly !== shouldBeSaved) {
    state.savedOnly = shouldBeSaved;
    state.recommendedId = null;
    renderAll();
  }
});

window.addEventListener('storage', (e) => {
  if (e.key === SAVED_KEY) {
    state.savedIds = loadSavedIds();
    if (!els.appShell.hidden) {
      renderAll();
      if (state.activeDetailId) {
        renderDetailSheet(state.activeDetailId, { pushHistory: false });
      }
    }
  } else if (e.key === AGE_KEY) {
    const status = getAgeStatus();
    if (status === 'verified') {
      if (!els.ageGate.hidden) {
        history.replaceState({ dpView: state.savedOnly ? 'saved' : 'catalog' }, '');
      }
      unlockApp();
    } else if (status === 'denied') {
      closeDetailSheet({ fromPopstate: true });
      if (history.state?.dpView !== 'age-denied') {
        history.pushState({ dpView: 'age-denied' }, '');
      }
      showAgeGate(true);
    } else {
      closeDetailSheet({ fromPopstate: true });
      showAgeGate(false);
    }
  }
});

// ==================== INIT ====================
const initialAgeStatus = getAgeStatus();
if (initialAgeStatus === 'verified') {
  const initialView = history.state?.dpView;
  if (initialView === 'saved') {
    state.savedOnly = true;
    unlockApp();
  } else if (initialView === 'detail' && DRINKS_BY_ID.has(history.state.detailId)) {
    state.savedOnly = Boolean(history.state.savedOnly);
    unlockApp();
    renderDetailSheet(history.state.detailId, { pushHistory: false });
  } else {
    history.replaceState({ dpView: 'catalog' }, '');
    unlockApp();
  }
} else if (initialAgeStatus === 'denied') {
  if (history.state?.dpView !== 'age-denied') {
    history.replaceState({ dpView: 'age-gate' }, '');
    history.pushState({ dpView: 'age-denied' }, '');
  }
  showAgeGate(true);
} else {
  history.replaceState({ dpView: 'age-gate' }, '');
  showAgeGate(false);
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
