import { api } from '../api.js';
import { escapeHtml, formatDateLong, formatNumber, icon, localDateString, rupiah } from '../utils.js';
import { showReceiptModal } from '../components/receipt.js';
import { transactionsTableHTML } from '../components/transactions-table.js';

export function renderRiwayat(container) {
  let destroyed = false;
  let date = localDateString();
  let data = null;
  let requestSeq = 0;
  const today = localDateString();

  container.innerHTML = `
    <div class="page-head">
      <div class="page-title">
        <p class="kicker">Riwayat</p>
        <h1>Riwayat <span class="hl">Transaksi</span></h1>
        <p class="page-sub">Lihat semua transaksi per hari dan cetak ulang struknya.</p>
      </div>
      <div class="page-actions date-picker">
        <input type="date" id="history-date" value="${date}" max="${today}" aria-label="Pilih tanggal transaksi" />
        <button class="btn btn-secondary" id="today-btn" type="button">${icon('calendar', 16)} Hari Ini</button>
      </div>
    </div>
    <div class="summary-chips" id="history-summary"></div>
    <section class="card table-card" aria-label="Tabel riwayat transaksi">
      <div class="table-head">
        <div>
          <h2 class="card-title" id="history-title">Transaksi</h2>
          <p class="card-sub" id="history-sub">Memuat data…</p>
        </div>
      </div>
      <div id="history-body"></div>
    </section>`;

  const dateInput = container.querySelector('#history-date');
  const todayButton = container.querySelector('#today-btn');
  const summaryEl = container.querySelector('#history-summary');
  const titleEl = container.querySelector('#history-title');
  const subEl = container.querySelector('#history-sub');
  const body = container.querySelector('#history-body');

  function loadingHTML() {
    return `
      <div class="loading-block">
        <span class="spinner" aria-hidden="true"></span>
        <span>Memuat riwayat transaksi…</span>
      </div>`;
  }

  function syncControls() {
    dateInput.value = date;
    todayButton.disabled = date === today;
  }

  async function loadHistory() {
    const seq = ++requestSeq;
    data = null;
    summaryEl.innerHTML = '';
    titleEl.textContent = 'Transaksi';
    subEl.textContent = formatDateLong(date);
    body.innerHTML = loadingHTML();

    try {
      const result = await api.getTransactions({ date });
      if (destroyed || seq !== requestSeq) return;
      data = result;
      render();
    } catch (error) {
      if (destroyed || seq !== requestSeq) return;
      body.innerHTML = `
        <div class="empty-state">
          <div class="es-icon">${icon('alert', 28)}</div>
          <h3>Gagal memuat riwayat</h3>
          <p>${escapeHtml(error.message)}</p>
          <button class="btn btn-primary" type="button" id="history-retry">${icon('refresh', 16)} Coba Lagi</button>
        </div>`;
      body.querySelector('#history-retry')?.addEventListener('click', () => loadHistory());
    }
  }

  function render() {
    const { summary, transactions } = data;
    const dateLabel = formatDateLong(data.date);

    summaryEl.innerHTML = `
      <div class="chip-stat">
        <span class="chip-icon chip-icon-green">${icon('banknote', 17)}</span>
        <div><small>Omzet</small><b class="num">${rupiah(summary.revenue)}</b></div>
      </div>
      <div class="chip-stat">
        <span class="chip-icon chip-icon-amber">${icon('receipt', 17)}</span>
        <div><small>Transaksi</small><b class="num">${formatNumber(summary.transactions)}</b></div>
      </div>
      <div class="chip-stat">
        <span class="chip-icon chip-icon-green">${icon('box', 17)}</span>
        <div><small>Item terjual</small><b class="num">${formatNumber(summary.items_sold)}</b></div>
      </div>`;

    titleEl.textContent = `Transaksi ${dateLabel}`;
    subEl.textContent =
      transactions.length > 0
        ? `${formatNumber(summary.transactions)} transaksi · ${formatNumber(summary.items_sold)} item terjual`
        : dateLabel;

    body.innerHTML =
      transactions.length > 0
        ? transactionsTableHTML(transactions)
        : `<div class="empty-state small">
             <div class="es-icon">${icon('receipt', 26)}</div>
             <h3>Belum ada transaksi</h3>
             <p>Tidak ada transaksi yang tercatat pada ${dateLabel}.</p>
           </div>`;
  }

  /* --------------------------------- events --------------------------------- */

  dateInput.addEventListener('change', () => {
    if (!dateInput.value) {
      syncControls();
      return;
    }
    date = dateInput.value;
    syncControls();
    loadHistory();
  });

  todayButton.addEventListener('click', () => {
    if (date === today) return;
    date = today;
    syncControls();
    loadHistory();
  });

  body.addEventListener('click', (event) => {
    const button = event.target.closest('[data-detail]');
    if (!button || !data) return;
    const transaction = data.transactions.find((item) => item.id === Number(button.dataset.detail));
    if (transaction) showReceiptModal(transaction);
  });

  syncControls();
  loadHistory();

  return () => {
    destroyed = true;
  };
}
