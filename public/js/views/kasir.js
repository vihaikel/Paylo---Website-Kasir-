import { api } from '../api.js';
import {
  PAYMENT_METHODS,
  categoryIcon,
  escapeHtml,
  formatDateLong,
  formatNumber,
  formatThousands,
  icon,
  localDateString,
  rupiah,
} from '../utils.js';
import { toast } from '../components/toast.js';
import { showReceiptModal } from '../components/receipt.js';

export function renderKasir(container) {
  let destroyed = false;

  const state = {
    menus: [],
    summary: { revenue: 0, transactions: 0, items_sold: 0 },
    cart: new Map(), // menuId -> quantity
    category: 'Semua',
    search: '',
    payment: 'Tunai',
    cashDigits: '',
    submitting: false,
    requestId: null,
  };

  const today = localDateString();

  /* ------------------------------ data loading ------------------------------ */

  async function loadData(showLoading = true) {
    if (showLoading) container.innerHTML = loadingHTML();
    try {
      const [menusResponse, todayResponse] = await Promise.all([
        api.getMenus({ availableOnly: true }),
        api.getTodaySummary(),
      ]);
      if (destroyed) return;
      state.menus = menusResponse.menus;
      state.summary = todayResponse.summary;
      pruneCart();
      renderShell();
    } catch (error) {
      if (destroyed) return;
      if (showLoading) renderError(error.message);
      else toast(error.message, 'error');
    }
  }

  function pruneCart() {
    const availableIds = new Set(state.menus.map((menu) => menu.id));
    for (const id of [...state.cart.keys()]) {
      if (!availableIds.has(id)) state.cart.delete(id);
    }
  }

  function loadingHTML() {
    return `
      <div class="loading-block">
        <span class="spinner" aria-hidden="true"></span>
        <span>Memuat menu dan data kasir…</span>
      </div>`;
  }

  function renderError(message) {
    container.innerHTML = `
      <div class="page-head">
        <div class="page-title">
          <p class="kicker">Kasir</p>
          <h1>Pilih menu, <span class="hl">bayar, selesai.</span></h1>
        </div>
      </div>
      <div class="card">
        <div class="empty-state">
          <div class="es-icon">${icon('alert', 28)}</div>
          <h3>Gagal memuat data kasir</h3>
          <p>${escapeHtml(message)}</p>
          <button class="btn btn-primary" type="button" id="kasir-retry">${icon('refresh', 16)} Coba Lagi</button>
        </div>
      </div>`;
    container.querySelector('#kasir-retry')?.addEventListener('click', () => loadData(true));
  }

  /* --------------------------------- helpers -------------------------------- */

  const findMenu = (id) => state.menus.find((menu) => menu.id === id);

  function cartCount() {
    let count = 0;
    for (const quantity of state.cart.values()) count += quantity;
    return count;
  }

  function cartTotal() {
    let total = 0;
    for (const [id, quantity] of state.cart) {
      const menu = findMenu(id);
      if (menu) total += menu.price * quantity;
    }
    return total;
  }

  function cashValue() {
    return state.cashDigits ? Number(state.cashDigits) : 0;
  }

  function newRequestId() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }

  /** Perubahan isi pesanan/metode membuat ID permintaan baru agar tidak tertukar. */
  function resetRequestId() {
    state.requestId = null;
  }

  function todayChipsHTML() {
    return `
      <div class="chip-stat">
        <span class="chip-icon chip-icon-green">${icon('trendUp', 17)}</span>
        <div><small>Omzet hari ini</small><b class="num">${rupiah(state.summary.revenue)}</b></div>
      </div>
      <div class="chip-stat">
        <span class="chip-icon chip-icon-amber">${icon('receipt', 17)}</span>
        <div><small>Transaksi hari ini</small><b class="num">${formatNumber(state.summary.transactions)}</b></div>
      </div>`;
  }

  async function refreshToday() {
    try {
      const response = await api.getTodaySummary();
      if (destroyed) return;
      state.summary = response.summary;
      const chips = container.querySelector('#today-chips');
      if (chips) chips.innerHTML = todayChipsHTML();
    } catch {
      /* ringkasan hari ini opsional — abaikan kegagalan refresh */
    }
  }

  async function refreshAvailableMenus() {
    try {
      const response = await api.getMenus({ availableOnly: true });
      if (destroyed) return;
      state.menus = response.menus;
      pruneCart();
      renderTabs();
      renderGrid();
      renderCartItems();
      updateCartUI();
    } catch {
      /* abaikan; error utama sudah ditampilkan */
    }
  }

  /* -------------------------------- rendering ------------------------------- */

  function renderShell() {
    container.innerHTML = `
      <div class="page-head">
        <div class="page-title">
          <p class="kicker">Kasir</p>
          <h1>Pilih menu, <span class="hl">bayar, selesai.</span></h1>
          <p class="page-sub">${formatDateLong(today)}</p>
        </div>
        <div class="today-chips" id="today-chips">${todayChipsHTML()}</div>
      </div>

      <div class="kasir-layout">
        <section class="menu-panel card" aria-label="Daftar menu">
          <div class="menu-toolbar">
            <div class="tabs" id="category-tabs" role="tablist" aria-label="Filter kategori menu"></div>
            <label class="search-box">
              ${icon('search', 17)}
              <input type="search" id="menu-search" placeholder="Cari menu..." autocomplete="off" aria-label="Cari menu" />
            </label>
          </div>
          <div class="menu-groups" id="menu-groups"></div>
        </section>

        <aside class="cart-panel card" id="cart-panel" aria-label="Pesanan">
          <div class="cart-head">
            <div class="cart-title">
              ${icon('cart', 19)} Pesanan <span class="cart-count" id="cart-count">0</span>
            </div>
            <div class="cart-head-actions">
              <button class="cart-clear" id="cart-clear" type="button">${icon('trash', 14)} Kosongkan</button>
              <button class="icon-btn cart-close" id="cart-close" type="button" aria-label="Tutup panel pesanan">${icon('x', 20)}</button>
            </div>
          </div>

          <div class="cart-body" id="cart-body"></div>

          <div class="cart-foot" id="cart-foot">
            <div class="total-row">
              <span class="label">Total Bayar</span>
              <span class="value num" id="cart-total">Rp 0</span>
            </div>

            <p class="pay-label">Metode Pembayaran</p>
            <div class="pay-methods" id="pay-methods">
              ${PAYMENT_METHODS.map(
                (method) => `
                <button type="button" class="pay-method" data-method="${method.value}">
                  ${icon(method.icon, 17)}<span>${method.value}</span>
                </button>`
              ).join('')}
            </div>

            <div class="cash-box" id="cash-box">
              <div class="cash-label-row">
                <label class="pay-label" for="cash-input">Uang Diterima</label>
              </div>
              <div class="cash-input-wrap">
                <span>Rp</span>
                <input id="cash-input" inputmode="numeric" autocomplete="off" placeholder="0" aria-label="Uang diterima" />
              </div>
              <div class="quick-cash" id="quick-cash"></div>
              <div class="change-row">
                <span id="change-label">Kembalian</span>
                <span class="change-value" id="change-value">Rp 0</span>
              </div>
            </div>

            <button class="btn btn-primary btn-lg pay-btn" id="pay-btn" type="button">
              ${icon('check', 18)}<span id="pay-btn-text">Bayar Sekarang</span>
            </button>
          </div>
        </aside>
      </div>

      <div class="sheet-backdrop" id="sheet-backdrop"></div>
      <button class="cart-fab" id="cart-fab" type="button" aria-label="Lihat pesanan">
        <span class="fab-left">
          ${icon('cart', 19)}
          <span class="fab-label">Lihat Pesanan</span>
          <span class="fab-count" id="fab-count">0</span>
        </span>
        <span class="fab-total num" id="fab-total">Rp 0</span>
      </button>`;

    bindEvents();
    renderTabs();
    renderGrid();
    renderCartItems();
    updateCartUI();
  }

  function renderTabs() {
    const counts = {
      Semua: state.menus.length,
      Makanan: state.menus.filter((menu) => menu.category === 'Makanan').length,
      Minuman: state.menus.filter((menu) => menu.category === 'Minuman').length,
    };
    const tabs = container.querySelector('#category-tabs');
    if (!tabs) return;
    tabs.innerHTML = ['Semua', 'Makanan', 'Minuman']
      .map(
        (category) => `
        <button type="button" role="tab" class="tab ${state.category === category ? 'active' : ''}"
          aria-selected="${state.category === category}" data-category="${category}">
          ${category} <span class="count">${counts[category]}</span>
        </button>`
      )
      .join('');
  }

  function menuFootHTML(menu, quantity) {
    const name = escapeHtml(menu.name);
    return `
      <span class="menu-price num">${rupiah(menu.price)}</span>
      ${
        quantity > 0
          ? `<div class="menu-stepper" role="group" aria-label="Jumlah ${name} di pesanan">
               <button type="button" class="ms-btn ms-dec" data-dec="${menu.id}" aria-label="Kurangi jumlah ${name}">${icon('minus', 14)}</button>
               <span class="ms-qty num" aria-live="polite">${quantity}</span>
               <button type="button" class="ms-btn ms-inc" data-inc="${menu.id}" aria-label="Tambah jumlah ${name}">${icon('plus', 14)}</button>
             </div>`
          : `<button type="button" class="menu-add" data-add="${menu.id}" aria-label="Tambah ${name} ke pesanan">${icon('plus', 17)}</button>`
      }`;
  }

  function menuCardHTML(menu) {
    const quantity = state.cart.get(menu.id) || 0;
    const isFood = menu.category === 'Makanan';
    const name = escapeHtml(menu.name);
    return `
      <article class="menu-card ${quantity > 0 ? 'in-cart' : ''}" data-menu-id="${menu.id}">
        <button type="button" class="menu-card-main" data-add="${menu.id}" aria-label="Tambah ${name} ke pesanan">
          <span class="menu-cover ${isFood ? 'food' : 'drink'}">
            <span class="menu-cover-fallback">${icon(categoryIcon(menu.category), 36)}</span>
            ${
              menu.image_url
                ? `<img class="menu-cover-img" src="${escapeHtml(menu.image_url)}" alt="" loading="lazy" decoding="async" onerror="this.remove()" />`
                : ''
            }
            <span class="menu-cat-chip">${icon(categoryIcon(menu.category), 12)}${menu.category}</span>
          </span>
          <span class="menu-body">
            <span class="menu-name">${name}</span>
          </span>
        </button>
        <div class="menu-foot">${menuFootHTML(menu, quantity)}</div>
      </article>`;
  }

  function menuSectionHTML(category, menus) {
    const isFood = category === 'Makanan';
    return `
      <section class="menu-section" data-section="${category}" aria-label="Menu ${category}">
        <div class="menu-section-head">
          <span class="section-icon ${isFood ? 'food' : 'drink'}">${icon(categoryIcon(category), 16)}</span>
          <h2 class="section-title">${category}</h2>
          <span class="section-count">${menus.length} menu</span>
          <span class="section-line" aria-hidden="true"></span>
        </div>
        <div class="menu-grid">${menus.map(menuCardHTML).join('')}</div>
      </section>`;
  }

  function renderGrid() {
    const groups = container.querySelector('#menu-groups');
    if (!groups) return;

    const keyword = state.search.trim().toLowerCase();
    const filtered = state.menus.filter((menu) => {
      const matchCategory = state.category === 'Semua' || menu.category === state.category;
      const matchSearch = !keyword || menu.name.toLowerCase().includes(keyword);
      return matchCategory && matchSearch;
    });

    if (filtered.length === 0) {
      const noMenusAtAll = state.menus.length === 0;
      groups.innerHTML = `
        <div class="empty-state menu-empty">
          <div class="es-icon">${icon(noMenusAtAll ? 'utensils' : 'search', 28)}</div>
          <h3>${noMenusAtAll ? 'Belum ada menu tersedia' : 'Menu tidak ditemukan'}</h3>
          <p>${
            noMenusAtAll
              ? 'Tambahkan menu atau aktifkan menu yang habis di halaman Kelola Menu.'
              : 'Coba kata kunci lain atau pilih kategori yang berbeda.'
          }</p>
          ${noMenusAtAll ? `<a class="btn btn-primary" href="#/menu">${icon('plus', 16)} Kelola Menu</a>` : ''}
        </div>`;
      return;
    }

    // Di tab "Semua", menu selalu dipisah menjadi seksi Makanan dan Minuman
    // (termasuk saat mencari); seksi yang tidak punya hasil disembunyikan.
    if (state.category === 'Semua') {
      groups.innerHTML = ['Makanan', 'Minuman']
        .map((category) => {
          const items = filtered.filter((menu) => menu.category === category);
          return items.length > 0 ? menuSectionHTML(category, items) : '';
        })
        .join('');
      return;
    }

    groups.innerHTML = `<div class="menu-grid">${filtered.map(menuCardHTML).join('')}</div>`;
  }

  /** Perbarui satu kartu di tempat agar fokus keyboard & posisi gulir tidak hilang. */
  function syncCard(id) {
    const card = container.querySelector(`.menu-card[data-menu-id="${id}"]`);
    const menu = findMenu(id);
    if (!card || !menu) return;
    const quantity = state.cart.get(id) || 0;
    const focused = card.contains(document.activeElement) ? document.activeElement : null;

    let focusSelector = null;
    if (focused) {
      if (focused.matches('[data-dec]')) focusSelector = quantity > 0 ? '[data-dec]' : '[data-add]';
      else if (focused.matches('[data-inc]')) focusSelector = '[data-inc]';
      else if (focused.matches('[data-add]')) focusSelector = quantity > 0 ? '[data-inc]' : '[data-add]';
    }

    card.classList.toggle('in-cart', quantity > 0);
    const foot = card.querySelector('.menu-foot');
    if (foot) foot.innerHTML = menuFootHTML(menu, quantity);

    if (focusSelector) {
      const target =
        card.querySelector(`.menu-foot ${focusSelector}`) || card.querySelector(focusSelector);
      target?.focus({ preventScroll: true });
    }
  }

  function syncAllCards() {
    container.querySelectorAll('.menu-card[data-menu-id]').forEach((card) => {
      syncCard(Number(card.dataset.menuId));
    });
  }

  function renderCartItems() {
    const body = container.querySelector('#cart-body');
    if (!body) return;

    if (state.cart.size === 0) {
      body.innerHTML = `
        <div class="cart-empty">
          <div class="empty-icon">${icon('cart', 26)}</div>
          <b>Keranjang masih kosong</b>
          <span>Pilih menu untuk mulai menambahkan pesanan.</span>
        </div>`;
      return;
    }

    body.innerHTML = [...state.cart]
      .map(([id, quantity]) => {
        const menu = findMenu(id);
        if (!menu) return '';
        const subtotal = menu.price * quantity;
        return `
          <div class="cart-item">
            <div class="ci-top">
              <div>
                <div class="ci-name">${escapeHtml(menu.name)}</div>
                <span class="ci-unit num">${rupiah(menu.price)}</span>
              </div>
              <button class="icon-btn ci-remove" type="button" data-remove="${id}"
                aria-label="Hapus ${escapeHtml(menu.name)} dari pesanan">${icon('trash', 15)}</button>
            </div>
            <div class="ci-bottom">
              <div class="stepper">
                <button type="button" data-dec="${id}" aria-label="Kurangi jumlah ${escapeHtml(menu.name)}">${icon('minus', 14)}</button>
                <span class="num">${quantity}</span>
                <button type="button" data-inc="${id}" aria-label="Tambah jumlah ${escapeHtml(menu.name)}">${icon('plus', 14)}</button>
              </div>
              <span class="ci-subtotal num">${rupiah(subtotal)}</span>
            </div>
          </div>`;
      })
      .join('');
  }

  function cashSuggestions(total) {
    if (total <= 0) return [];
    const roundUp = (step) => Math.ceil(total / step) * step;
    const unique = [...new Set([total, roundUp(50000), roundUp(100000), roundUp(200000)])];
    return unique.slice(0, 3);
  }

  function updateCartUI() {
    const count = cartCount();
    const total = cartTotal();
    const cash = cashValue();

    const setText = (selector, value) => {
      const el = container.querySelector(selector);
      if (el) el.textContent = value;
    };

    setText('#cart-count', String(count));
    setText('#fab-count', String(count));
    setText('#cart-total', rupiah(total));
    setText('#fab-total', rupiah(total));

    container.querySelector('#cart-panel')?.classList.toggle('is-empty', count === 0);

    const clearButton = container.querySelector('#cart-clear');
    if (clearButton) clearButton.hidden = count === 0;

    // Metode pembayaran
    container.querySelectorAll('.pay-method').forEach((button) => {
      const active = button.dataset.method === state.payment;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    // Area tunai
    const cashBox = container.querySelector('#cash-box');
    if (cashBox) cashBox.hidden = state.payment !== 'Tunai';

    const cashInput = container.querySelector('#cash-input');
    if (cashInput) {
      const formatted = formatThousands(state.cashDigits);
      if (cashInput.value !== formatted) cashInput.value = formatted;
    }

    // Kembalian
    const changeLabel = container.querySelector('#change-label');
    const changeValue = container.querySelector('#change-value');
    if (changeLabel && changeValue) {
      changeValue.classList.remove('ok', 'warn');
      if (state.payment !== 'Tunai') {
        changeLabel.textContent = 'Kembalian';
        changeValue.textContent = rupiah(0);
      } else if (cash === 0) {
        changeLabel.textContent = 'Kembalian';
        changeValue.textContent = rupiah(0);
      } else if (cash < total) {
        changeLabel.textContent = 'Uang kurang';
        changeValue.textContent = rupiah(total - cash);
        changeValue.classList.add('warn');
      } else {
        changeLabel.textContent = 'Kembalian';
        changeValue.textContent = rupiah(cash - total);
        changeValue.classList.add('ok');
      }
    }

    // Saran nominal cepat
    const quickCash = container.querySelector('#quick-cash');
    if (quickCash) {
      const suggestions = cashSuggestions(total);
      quickCash.innerHTML = suggestions
        .map((amount, index) => {
          const isExact = amount === total;
          const active = cash === amount && cash > 0;
          return `<button type="button" class="quick-chip ${active ? 'active' : ''}" data-cash="${amount}">
            ${isExact ? 'Uang pas' : rupiah(amount)}
          </button>`;
        })
        .join('');
    }

    // Tombol bayar
    const payButton = container.querySelector('#pay-btn');
    if (payButton) {
      const cashOk = state.payment !== 'Tunai' || cash >= total;
      const canPay = count > 0 && cashOk && !state.submitting;
      payButton.disabled = !canPay;
      payButton.innerHTML = state.submitting
        ? `<span class="btn-spinner" aria-hidden="true"></span><span>Memproses…</span>`
        : `${icon('check', 18)}<span id="pay-btn-text">Bayar Sekarang</span>`;
    }
  }

  /* --------------------------------- actions -------------------------------- */

  function addToCart(id) {
    const menu = findMenu(id);
    if (!menu || !menu.is_available) return;
    resetRequestId();
    state.cart.set(id, (state.cart.get(id) || 0) + 1);
    syncCard(id);
    renderCartItems();
    updateCartUI();
  }

  function decrement(id) {
    const current = state.cart.get(id) || 0;
    resetRequestId();
    if (current <= 1) state.cart.delete(id);
    else state.cart.set(id, current - 1);
    syncCard(id);
    renderCartItems();
    updateCartUI();
  }

  function increment(id) {
    const menu = findMenu(id);
    if (!menu || !menu.is_available) return;
    resetRequestId();
    state.cart.set(id, (state.cart.get(id) || 0) + 1);
    syncCard(id);
    renderCartItems();
    updateCartUI();
  }

  function removeItem(id) {
    resetRequestId();
    state.cart.delete(id);
    syncCard(id);
    renderCartItems();
    updateCartUI();
  }

  function clearCart() {
    if (state.cart.size === 0) return;
    resetRequestId();
    state.cart.clear();
    state.cashDigits = '';
    syncAllCards();
    renderCartItems();
    updateCartUI();
  }

  function openSheet() {
    const panel = container.querySelector('#cart-panel');
    const backdrop = container.querySelector('#sheet-backdrop');
    panel?.classList.add('open');
    backdrop?.classList.add('show');
    document.body.classList.add('sheet-open');
  }

  function closeSheet() {
    const panel = container.querySelector('#cart-panel');
    const backdrop = container.querySelector('#sheet-backdrop');
    panel?.classList.remove('open');
    backdrop?.classList.remove('show');
    document.body.classList.remove('sheet-open');
  }

  async function pay() {
    if (state.submitting) return;
    const total = cartTotal();
    const cash = cashValue();

    if (state.cart.size === 0) return;
    if (state.payment === 'Tunai' && cash < total) {
      toast('Uang diterima masih kurang dari total tagihan.', 'error');
      return;
    }

    const payload = {
      items: [...state.cart].map(([menuId, quantity]) => ({ menu_id: menuId, quantity })),
      payment_method: state.payment,
    };
    if (state.payment === 'Tunai') payload.cash_received = cash;

    if (!state.requestId) state.requestId = newRequestId();
    payload.request_id = state.requestId;

    state.submitting = true;
    updateCartUI();

    try {
      const { transaction } = await api.createTransaction(payload);
      if (destroyed) return;

      state.submitting = false;
      state.requestId = null;
      state.cart.clear();
      state.cashDigits = '';
      closeSheet();
      syncAllCards();
      renderCartItems();
      updateCartUI();
      refreshToday();
      showReceiptModal(transaction, { success: true });
    } catch (error) {
      if (destroyed) return;
      state.submitting = false;
      updateCartUI();
      toast(error.message, 'error');
      refreshAvailableMenus();
    }
  }

  /* --------------------------------- events --------------------------------- */

  function bindEvents() {
    const tabs = container.querySelector('#category-tabs');
    tabs?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-category]');
      if (!button) return;
      state.category = button.dataset.category;
      renderTabs();
      renderGrid();
    });

    const searchInput = container.querySelector('#menu-search');
    searchInput?.addEventListener('input', () => {
      state.search = searchInput.value;
      renderGrid();
    });

    const groups = container.querySelector('#menu-groups');
    groups?.addEventListener('click', (event) => {
      const dec = event.target.closest('[data-dec]');
      if (dec) {
        decrement(Number(dec.dataset.dec));
        return;
      }
      const inc = event.target.closest('[data-inc]');
      if (inc) {
        increment(Number(inc.dataset.inc));
        return;
      }
      const add = event.target.closest('[data-add]');
      if (add) addToCart(Number(add.dataset.add));
    });

    const cartBody = container.querySelector('#cart-body');
    cartBody?.addEventListener('click', (event) => {
      const inc = event.target.closest('[data-inc]');
      if (inc) return increment(Number(inc.dataset.inc));
      const dec = event.target.closest('[data-dec]');
      if (dec) return decrement(Number(dec.dataset.dec));
      const remove = event.target.closest('[data-remove]');
      if (remove) return removeItem(Number(remove.dataset.remove));
    });

    container.querySelector('#cart-clear')?.addEventListener('click', clearCart);
    container.querySelector('#cart-close')?.addEventListener('click', closeSheet);
    container.querySelector('#sheet-backdrop')?.addEventListener('click', closeSheet);
    container.querySelector('#cart-fab')?.addEventListener('click', openSheet);

    const payMethods = container.querySelector('#pay-methods');
    payMethods?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-method]');
      if (!button) return;
      state.payment = button.dataset.method;
      resetRequestId();
      updateCartUI();
    });

    const cashInput = container.querySelector('#cash-input');
    cashInput?.addEventListener('input', () => {
      const digits = cashInput.value.replace(/\D/g, '').slice(0, 12).replace(/^0+(?=\d)/, '');
      state.cashDigits = digits;
      resetRequestId();
      cashInput.value = formatThousands(digits);
      updateCartUI();
    });

    const quickCash = container.querySelector('#quick-cash');
    quickCash?.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-cash]');
      if (!chip) return;
      state.cashDigits = chip.dataset.cash;
      resetRequestId();
      updateCartUI();
    });

    container.querySelector('#pay-btn')?.addEventListener('click', pay);
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') closeSheet();
  }
  document.addEventListener('keydown', onKeyDown);

  loadData(true);

  return () => {
    destroyed = true;
    document.removeEventListener('keydown', onKeyDown);
    document.body.classList.remove('sheet-open');
  };
}
