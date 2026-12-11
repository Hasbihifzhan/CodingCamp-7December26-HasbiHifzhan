/**
 * BudgetVis – app.js
 * Expense & Budget Visualizer
 *
 * Features (MVP):
 *  - Add transactions (name, amount, category) with validation
 *  - Scrollable, deletable transaction list
 *  - Total balance auto-updates
 *  - Pie chart via Chart.js, auto-updates
 *
 * Bonus (3 of 5):
 *  1. Custom categories
 *  2. Sort by amount / category / date
 *  3. Highlight spending over a set limit
 *  + Dark/light mode toggle
 *  + Category filter chips
 *
 * Data is persisted in localStorage.
 */

/* ── Constants ─────────────────────────────────────────────────── */
const STORAGE_KEY_TX   = 'budgetvis_transactions';
const STORAGE_KEY_CATS = 'budgetvis_categories';
const STORAGE_KEY_LIM  = 'budgetvis_limit';
const STORAGE_KEY_THEME = 'budgetvis_theme';

const DEFAULT_CATEGORIES = [
  { name: 'Food',      emoji: '🍜' },
  { name: 'Transport', emoji: '🚌' },
  { name: 'Fun',       emoji: '🎮' },
];

/** Colour palette for chart – cycling if more than 8 categories */
const CHART_COLOURS = [
  '#4f46e5', '#7c3aed', '#ec4899', '#f97316',
  '#eab308', '#10b981', '#06b6d4', '#6366f1',
];

/* ── State ──────────────────────────────────────────────────────── */
let transactions = [];    // { id, name, amount, category, date }
let categories   = [];    // { name, emoji }
let spendingLimit = null; // number | null
let activeFilter  = 'All';
let chartInstance = null;

/* ── Boot ───────────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  loadFromStorage();
  applyTheme(localStorage.getItem(STORAGE_KEY_THEME) || 'light');
  bindEvents();
  renderAll();
});

/* ── Storage ────────────────────────────────────────────────────── */
function loadFromStorage() {
  try {
    const txRaw  = localStorage.getItem(STORAGE_KEY_TX);
    const catRaw = localStorage.getItem(STORAGE_KEY_CATS);
    const limRaw = localStorage.getItem(STORAGE_KEY_LIM);

    transactions  = txRaw  ? JSON.parse(txRaw)  : [];
    categories    = catRaw ? JSON.parse(catRaw)  : [...DEFAULT_CATEGORIES];
    spendingLimit = limRaw ? Number(limRaw)       : null;
  } catch {
    transactions  = [];
    categories    = [...DEFAULT_CATEGORIES];
    spendingLimit = null;
  }
}

function saveTransactions() {
  localStorage.setItem(STORAGE_KEY_TX, JSON.stringify(transactions));
}

function saveCategories() {
  localStorage.setItem(STORAGE_KEY_CATS, JSON.stringify(categories));
}

function saveLimit() {
  if (spendingLimit !== null) {
    localStorage.setItem(STORAGE_KEY_LIM, String(spendingLimit));
  } else {
    localStorage.removeItem(STORAGE_KEY_LIM);
  }
}

/* ── Theme ──────────────────────────────────────────────────────── */
function applyTheme(theme) {
  document.body.classList.toggle('dark',  theme === 'dark');
  document.body.classList.toggle('light', theme === 'light');
  document.getElementById('themeIcon').textContent = theme === 'dark' ? '☀️' : '🌙';
  localStorage.setItem(STORAGE_KEY_THEME, theme);
  // Redraw chart so colours adapt to new background
  if (chartInstance) renderChart();
}

function toggleTheme() {
  const isDark = document.body.classList.contains('dark');
  applyTheme(isDark ? 'light' : 'dark');
}

/* ── Event Bindings ─────────────────────────────────────────────── */
function bindEvents() {
  // Theme toggle
  document.getElementById('themeToggle').addEventListener('click', toggleTheme);

  // Add transaction form
  document.getElementById('transactionForm').addEventListener('submit', handleAddTransaction);

  // Sort change
  document.getElementById('sortBy').addEventListener('change', renderTransactionList);

  // Spending limit
  document.getElementById('setLimitBtn').addEventListener('click', handleSetLimit);
  document.getElementById('clearLimitBtn').addEventListener('click', handleClearLimit);

  // Custom category modal
  document.getElementById('openAddCategoryBtn').addEventListener('click', () => {
    document.getElementById('addCategoryModal').classList.remove('hidden');
  });
  document.getElementById('cancelAddCategory').addEventListener('click', closeAddCategoryModal);
  document.getElementById('confirmAddCategory').addEventListener('click', handleAddCategory);
  document.getElementById('addCategoryModal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeAddCategoryModal();
  });

  // Allow Enter in limit input
  document.getElementById('limitInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleSetLimit();
  });
}

/* ── Add Transaction ────────────────────────────────────────────── */
function handleAddTransaction(e) {
  e.preventDefault();

  const nameEl     = document.getElementById('itemName');
  const amountEl   = document.getElementById('amount');
  const categoryEl = document.getElementById('category');

  const name     = nameEl.value.trim();
  const amount   = parseFloat(amountEl.value);
  const category = categoryEl.value;

  // Clear previous errors
  clearErrors();

  let valid = true;

  if (!name) {
    showError('itemNameError', 'Item name is required.');
    nameEl.classList.add('input-error');
    valid = false;
  }

  if (!amountEl.value.trim() || isNaN(amount) || amount <= 0) {
    showError('amountError', 'Enter a valid amount greater than 0.');
    amountEl.classList.add('input-error');
    valid = false;
  }

  if (!category) {
    showError('categoryError', 'Please select a category.');
    categoryEl.classList.add('input-error');
    valid = false;
  }

  if (!valid) return;

  const tx = {
    id:       crypto.randomUUID(),
    name,
    amount,
    category,
    date:     new Date().toISOString(),
  };

  transactions.unshift(tx);
  saveTransactions();

  // Reset form
  nameEl.value     = '';
  amountEl.value   = '';
  categoryEl.value = '';
  nameEl.focus();

  renderAll();
}

function showError(id, msg) {
  document.getElementById(id).textContent = msg;
}

function clearErrors() {
  ['itemNameError', 'amountError', 'categoryError'].forEach(id => {
    document.getElementById(id).textContent = '';
  });
  ['itemName', 'amount', 'category'].forEach(id => {
    document.getElementById(id).classList.remove('input-error');
  });
}

/* ── Delete Transaction ─────────────────────────────────────────── */
function deleteTransaction(id) {
  transactions = transactions.filter(tx => tx.id !== id);
  saveTransactions();
  renderAll();
}

/* ── Spending Limit ─────────────────────────────────────────────── */
function handleSetLimit() {
  const input = document.getElementById('limitInput');
  const val   = parseFloat(input.value);
  if (isNaN(val) || val <= 0) {
    input.style.borderColor = 'var(--danger)';
    setTimeout(() => { input.style.borderColor = ''; }, 1500);
    return;
  }
  spendingLimit = val;
  saveLimit();
  input.value = '';
  renderLimitUI();
  renderBalance();
  renderTransactionList();
}

function handleClearLimit() {
  spendingLimit = null;
  saveLimit();
  document.getElementById('limitInput').value = '';
  renderLimitUI();
  renderBalance();
  renderTransactionList();
}

function renderLimitUI() {
  const currentEl = document.getElementById('limitCurrent');
  if (spendingLimit !== null) {
    currentEl.textContent = `Current limit: ${formatRp(spendingLimit)}`;
  } else {
    currentEl.textContent = 'No limit set.';
  }
}

/* ── Custom Categories ──────────────────────────────────────────── */
function handleAddCategory() {
  const emojiEl  = document.getElementById('newCategoryEmoji');
  const nameEl   = document.getElementById('newCategoryName');
  const errorEl  = document.getElementById('newCategoryError');

  const emoji = emojiEl.value.trim() || '📦';
  const name  = nameEl.value.trim();

  errorEl.textContent = '';

  if (!name) {
    errorEl.textContent = 'Category name is required.';
    return;
  }

  if (categories.find(c => c.name.toLowerCase() === name.toLowerCase())) {
    errorEl.textContent = 'That category already exists.';
    return;
  }

  categories.push({ name, emoji });
  saveCategories();

  // Add to dropdown
  rebuildCategorySelect();

  // Auto-select the new category
  document.getElementById('category').value = name;

  closeAddCategoryModal();
}

function closeAddCategoryModal() {
  document.getElementById('addCategoryModal').classList.add('hidden');
  document.getElementById('newCategoryName').value  = '';
  document.getElementById('newCategoryEmoji').value = '';
  document.getElementById('newCategoryError').textContent = '';
}

function rebuildCategorySelect() {
  const select = document.getElementById('category');
  // Keep placeholder
  select.innerHTML = '<option value="">— Select category —</option>';
  categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value       = cat.name;
    opt.textContent = `${cat.emoji} ${cat.name}`;
    select.appendChild(opt);
  });
}

/* ── Filter Chips ───────────────────────────────────────────────── */
function rebuildFilterChips() {
  const container = document.getElementById('filterChips');
  container.innerHTML = '';

  const allChip = createChip('All');
  container.appendChild(allChip);

  // Only show categories that have at least one transaction
  const usedCats = [...new Set(transactions.map(tx => tx.category))];
  usedCats.forEach(cat => {
    container.appendChild(createChip(cat));
  });

  // Ensure active filter still exists; fall back to All
  if (activeFilter !== 'All' && !usedCats.includes(activeFilter)) {
    activeFilter = 'All';
  }

  // Apply active class
  container.querySelectorAll('.chip').forEach(chip => {
    chip.classList.toggle('active', chip.dataset.filter === activeFilter);
  });
}

function createChip(label) {
  const btn = document.createElement('button');
  btn.className   = 'chip';
  btn.dataset.filter = label;
  btn.textContent = label;
  btn.addEventListener('click', () => {
    activeFilter = label;
    rebuildFilterChips();
    renderTransactionList();
  });
  return btn;
}

/* ── Helpers ────────────────────────────────────────────────────── */
function getTotal() {
  return transactions.reduce((sum, tx) => sum + tx.amount, 0);
}

function formatRp(num) {
  return 'Rp ' + num.toLocaleString('id-ID');
}

function formatDate(isoString) {
  return new Date(isoString).toLocaleDateString('id-ID', {
    day:   '2-digit',
    month: 'short',
    year:  'numeric',
  });
}

function getCategoryMeta(catName) {
  return categories.find(c => c.name === catName) || { name: catName, emoji: '📦' };
}

function getSortedFiltered() {
  const sortBy = document.getElementById('sortBy').value;
  let list = transactions.filter(tx =>
    activeFilter === 'All' || tx.category === activeFilter
  );

  switch (sortBy) {
    case 'newest':      list.sort((a, b) => new Date(b.date) - new Date(a.date)); break;
    case 'oldest':      list.sort((a, b) => new Date(a.date) - new Date(b.date)); break;
    case 'amount-desc': list.sort((a, b) => b.amount - a.amount); break;
    case 'amount-asc':  list.sort((a, b) => a.amount - b.amount); break;
    case 'category':    list.sort((a, b) => a.category.localeCompare(b.category)); break;
  }

  return list;
}

/* ── Render: Balance ────────────────────────────────────────────── */
function renderBalance() {
  const total = getTotal();
  document.getElementById('totalBalance').textContent = formatRp(total);
  document.getElementById('txCount').textContent =
    `${transactions.length} transaction${transactions.length !== 1 ? 's' : ''}`;

  const card   = document.getElementById('balanceCard');
  const banner = document.getElementById('limitBanner');
  const limitDisplayEl = document.getElementById('limitDisplay');

  if (spendingLimit !== null && total > spendingLimit) {
    banner.classList.remove('hidden');
    limitDisplayEl.textContent = formatRp(spendingLimit);
    card.classList.add('over-limit');
    // Remove animation class after it finishes so it can re-trigger later
    card.addEventListener('animationend', () => card.classList.remove('over-limit'), { once: true });
  } else {
    banner.classList.add('hidden');
  }
}

/* ── Render: Transaction List ───────────────────────────────────── */
function renderTransactionList() {
  const list      = document.getElementById('transactionList');
  const emptyEl   = document.getElementById('emptyState');
  const sorted    = getSortedFiltered();

  list.innerHTML = '';

  if (transactions.length === 0) {
    emptyEl.classList.remove('hidden');
    list.classList.add('hidden');
    return;
  }

  emptyEl.classList.add('hidden');
  list.classList.remove('hidden');

  if (sorted.length === 0) {
    // Filter is active but no items match
    const li = document.createElement('li');
    li.className = 'empty-state';
    li.textContent = `No transactions in "${activeFilter}".`;
    list.appendChild(li);
    return;
  }

  sorted.forEach(tx => {
    const meta    = getCategoryMeta(tx.category);
    const isOver  = spendingLimit !== null && tx.amount > spendingLimit;

    const li = document.createElement('li');
    li.className = `tx-item${isOver ? ' over-limit-item' : ''}`;
    li.dataset.id = tx.id;

    li.innerHTML = `
      <span class="tx-emoji" title="${tx.category}">${meta.emoji}</span>
      <div class="tx-info">
        <div class="tx-name">${escapeHtml(tx.name)}</div>
        <div class="tx-meta">
          <span class="tx-category">${escapeHtml(tx.category)}</span>
          <span class="tx-date">${formatDate(tx.date)}</span>
        </div>
      </div>
      <span class="tx-amount">${formatRp(tx.amount)}</span>
      <button class="tx-delete btn-icon" title="Delete" data-id="${tx.id}">🗑️</button>
    `;

    li.querySelector('.tx-delete').addEventListener('click', (e) => {
      e.stopPropagation();
      deleteTransaction(tx.id);
    });

    list.appendChild(li);
  });
}

/** Minimal HTML escape to prevent XSS from user input */
function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

/* ── Render: Chart ──────────────────────────────────────────────── */
function renderChart() {
  const canvas  = document.getElementById('spendingChart');
  const emptyEl = document.getElementById('chartEmpty');

  if (transactions.length === 0) {
    canvas.classList.add('hidden');
    emptyEl.classList.remove('hidden');
    if (chartInstance) { chartInstance.destroy(); chartInstance = null; }
    return;
  }

  canvas.classList.remove('hidden');
  emptyEl.classList.add('hidden');

  // Aggregate amounts by category
  const totals = {};
  transactions.forEach(tx => {
    totals[tx.category] = (totals[tx.category] || 0) + tx.amount;
  });

  const labels = Object.keys(totals);
  const data   = Object.values(totals);
  const colours = labels.map((_, i) => CHART_COLOURS[i % CHART_COLOURS.length]);

  // Determine readable text colour for chart legend / labels
  const isDark  = document.body.classList.contains('dark');
  const textColour = isDark ? '#e2e8f0' : '#1a1a2e';

  if (chartInstance) {
    chartInstance.data.labels            = labels;
    chartInstance.data.datasets[0].data  = data;
    chartInstance.data.datasets[0].backgroundColor = colours;
    chartInstance.options.plugins.legend.labels.color = textColour;
    chartInstance.update();
    return;
  }

  chartInstance = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor:  colours,
        borderColor:       isDark ? '#1a1a2e' : '#ffffff',
        borderWidth:       3,
        hoverOffset:       8,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      cutout: '58%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            color:     textColour,
            padding:   12,
            font:      { size: 12, family: "'Segoe UI', system-ui, sans-serif" },
            usePointStyle: true,
            pointStyleWidth: 10,
          },
        },
        tooltip: {
          callbacks: {
            label(ctx) {
              const val   = ctx.parsed;
              const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
              const pct   = ((val / total) * 100).toFixed(1);
              return ` ${formatRp(val)} (${pct}%)`;
            },
          },
        },
      },
    },
  });
}

/* ── Render All ─────────────────────────────────────────────────── */
function renderAll() {
  rebuildCategorySelect();
  rebuildFilterChips();
  renderBalance();
  renderLimitUI();
  renderTransactionList();
  renderChart();
}
