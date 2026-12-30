import { api } from '../api.js';
import {
  PAYMENT_METHODS,
  escapeHtml,
  formatDateShort,
  formatMonthLong,
  formatNumber,
  icon,
  localMonthString,
  parseLocalDate,
  rupiah,
} from '../utils.js';
import { showReceiptModal } from '../components/receipt.js';
import { transactionsTableHTML } from '../components/transactions-table.js';

const pad2 = (value) => String(value).padStart(2, '0');

function shiftMonth(monthString, delta) {
  const [year, month] = monthString.split('-').map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

function shortDayMonth(dateString) {
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(parseLocalDate(dateString));
}

function percentText(value) {
  return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(value)}%`;
}

export function renderLaporan(container) {
  let destroyed = false;
  const currentMonth = localMonthString();
  let month = currentMonth;
  let report = null;
  let requestSeq = 0;

  container.innerHTML = `
    <div class="page-head">
      <div>
        <p class="eyebrow">Laporan</p>
        <h1>Laporan Bulanan</h1>
        <p class="page-sub">Pantau omzet, transaksi, dan menu terlaris setiap bulan.</p>
      </div>
      <div class="month-picker" role="group" aria-label="Pilih bulan laporan">
        <button class="icon-btn month-nav" type="button" id="prev-month" aria-label="Bulan sebelumnya">${icon('arrowLeft', 18)}</button>
        <input type="month" id="report-month" value="${month}" max="${currentMonth}" aria-label="Bulan laporan" />
        <button class="icon-btn month-nav" type="button" id="next-month" aria-label="Bulan berikutnya" disabled>${icon('arrowRight', 18)}</button>
      </div>
    </div>
    <div id="report-body"></div>`;

  const body = container.querySelector('#report-body');
  const monthInput = container.querySelector('#report-month');
  const prevButton = container.querySelector('#prev-month');
  const nextButton = container.querySelector('#next-month');

  function loadingHTML() {
    return `
      <div class="loading-block">
        <span class="spinner" aria-hidden="true"></span>
        <span>Menyusun laporan…</span>
      </div>`;
  }

  function syncControls() {
    monthInput.value = month;
    nextButton.disabled = month >= currentMonth;
  }

  function setMonth(nextMonth) {
    if (!/^\d{4}-\d{2}$/.test(nextMonth || '')) return;
    if (nextMonth > currentMonth) nextMonth = currentMonth;
    if (nextMonth === month && report) return;
    month = nextMonth;
    syncControls();
    loadReport();
  }

  async function loadReport() {
    const seq = ++requestSeq;
    body.innerHTML = loadingHTML();
    try {
      const data = await api.getMonthlyReport(month);
      if (destroyed || seq !== requestSeq) return;
      report = data;
      renderReport();
    } catch (error) {
      if (destroyed || seq !== requestSeq) return;
      body.innerHTML = `
        <div class="card">
          <div class="empty-state">
            <div class="es-icon">${icon('alert', 28)}</div>
            <h3>Gagal memuat laporan</h3>
            <p>${escapeHtml(error.message)}</p>
            <button class="btn btn-primary" type="button" id="report-retry">${icon('refresh', 16)} Coba Lagi</button>
          </div>
        </div>`;
      body.querySelector('#report-retry')?.addEventListener('click', () => loadReport());
    }
  }

  function kpiHTML(totals) {
    return `
      <div class="kpi-grid">
        <article class="kpi kpi-hero">
          <div class="kpi-icon">${icon('wallet', 22)}</div>
          <p class="kpi-label">Total Omzet</p>
          <p class="kpi-value num">${rupiah(totals.revenue)}</p>
          <p class="kpi-sub">Pendapatan kotor bulan ini</p>
        </article>
        <article class="kpi">
          <div class="kpi-icon">${icon('receipt', 22)}</div>
          <p class="kpi-label">Jumlah Transaksi</p>
          <p class="kpi-value num">${formatNumber(totals.transactions)}</p>
          <p class="kpi-sub">${totals.transactions > 0 ? 'Transaksi tercatat' : 'Belum ada transaksi'}</p>
        </article>
        <article class="kpi">
          <div class="kpi-icon">${icon('trendUp', 22)}</div>
          <p class="kpi-label">Rata-rata / Transaksi</p>
          <p class="kpi-value num">${rupiah(totals.avg)}</p>
          <p class="kpi-sub">Nilai belanja rata-rata</p>
        </article>
        <article class="kpi">
          <div class="kpi-icon">${icon('box', 22)}</div>
          <p class="kpi-label">Item Terjual</p>
          <p class="kpi-value num">${formatNumber(totals.items_sold)}</p>
          <p class="kpi-sub">Total item terjual</p>
        </article>
      </div>`;
  }

  function chartHTML(data) {
    const { daily, totals } = data;

    if (totals.revenue === 0) {
      return `
        <section class="card chart-card">
          <div class="card-head">
            <div>
              <h2 class="card-title">Pendapatan Harian</h2>
              <p class="card-sub">Omzet per hari di ${formatMonthLong(data.month)}</p>
            </div>
          </div>
          <div class="empty-state small">
            <div class="es-icon">${icon('trendUp', 26)}</div>
            <h3>Belum ada pendapatan</h3>
            <p>Transaksi yang selesai di bulan ini akan tampil sebagai grafik di sini.</p>
          </div>
        </section>`;
    }

    const maxRevenue = Math.max(...daily.map((day) => day.revenue));
    const topDay = daily.reduce((best, day) => (day.revenue > best.revenue ? day : best), daily[0]);

    const bars = daily
      .map((day) => {
        const hasRevenue = day.revenue > 0;
        const height = hasRevenue ? Math.max(4, (day.revenue / maxRevenue) * 100) : 0;
        const isTop = hasRevenue && day.revenue === topDay.revenue;
        return `
          <div class="bar-col">
            <div class="bar-track">
              <div class="bar ${isTop ? 'top' : ''} ${hasRevenue ? '' : 'zero'}"
                style="height:${hasRevenue ? height.toFixed(2) : 0}%">
                ${hasRevenue ? `<span class="tip"><span class="tip-date">${formatDateShort(day.date)}</span><b>${rupiah(day.revenue)}</b><span>${formatNumber(day.transactions)} transaksi</span></span>` : `<span class="tip"><span class="tip-date">${formatDateShort(day.date)}</span><b>Rp 0</b><span>Tidak ada transaksi</span></span>`}
              </div>
            </div>
            <span class="bar-label">${day.day}</span>
          </div>`;
      })
      .join('');

    return `
      <section class="card chart-card">
        <div class="card-head">
          <div>
            <h2 class="card-title">Pendapatan Harian</h2>
            <p class="card-sub">Omzet per hari di ${formatMonthLong(data.month)}</p>
          </div>
          <div class="chart-highlight">
            <span class="chart-highlight-dot"></span>
            <span>Puncak: <b>${rupiah(topDay.revenue)}</b> · ${shortDayMonth(topDay.date)}</span>
          </div>
        </div>
        <div class="chart" role="img" aria-label="Grafik pendapatan harian bulan ${formatMonthLong(data.month)}">
          <div class="chart-bars">${bars}</div>
        </div>
        <div class="chart-legend">
          <span class="legend-item"><i class="legend-dot legend-green"></i>Pendapatan harian</span>
          <span class="legend-item"><i class="legend-dot legend-amber"></i>Omzet tertinggi</span>
        </div>
      </section>`;
  }

  function paymentHTML(byPayment) {
    const rows = byPayment
      .map((row) => {
        const meta = PAYMENT_METHODS.find((method) => method.value === row.method) || {
          icon: 'banknote',
          tone: 'green',
        };
        return `
          <div class="pay-row">
            <div class="pay-row-main">
              <span class="pay-ico tone-${meta.tone}">${icon(meta.icon, 18)}</span>
              <div class="pay-info">
                <b>${escapeHtml(row.method)}</b>
                <small>${formatNumber(row.transactions)} transaksi</small>
              </div>
              <div class="pay-figures">
                <b class="num">${rupiah(row.revenue)}</b>
                <small class="num">${percentText(row.percentage)}</small>
              </div>
            </div>
            <div class="progress" role="presentation">
              <span class="progress-bar tone-${meta.tone}" style="width:${row.percentage}%"></span>
            </div>
          </div>`;
      })
      .join('');

    return `
      <section class="card breakdown-card">
        <div class="card-head">
          <div>
            <h2 class="card-title">Metode Pembayaran</h2>
            <p class="card-sub">Kontribusi omzet per metode.</p>
          </div>
        </div>
        <div class="pay-list">${rows}</div>
      </section>`;
  }

  function topMenuHTML(topMenus) {
    const content =
      topMenus.length === 0
        ? `
          <div class="empty-state small">
            <div class="es-icon">${icon('utensils', 26)}</div>
            <h3>Belum ada menu terjual</h3>
            <p>Menu terlaris akan muncul setelah ada transaksi.</p>
          </div>`
        : `
          <div class="top-list">
            ${topMenus
              .map(
                (menu, index) => `
                <div class="top-row">
                  <span class="rank rank-${index + 1}">${index + 1}</span>
                  <div class="top-info">
                    <b>${escapeHtml(menu.name)}</b>
                    <small>${escapeHtml(menu.category)}</small>
                  </div>
                  <div class="top-figures">
                    <b>${formatNumber(menu.quantity)} terjual</b>
                    <small class="num">${rupiah(menu.revenue)}</small>
                  </div>
                </div>`
              )
              .join('')}
          </div>`;

    return `
      <section class="card breakdown-card">
        <div class="card-head">
          <div>
            <h2 class="card-title">Menu Terlaris</h2>
            <p class="card-sub">5 menu dengan penjualan terbanyak.</p>
          </div>
        </div>
        ${content}
      </section>`;
  }

  function renderReport() {
    const { totals, by_payment: byPayment, top_menus: topMenus, transactions } = report;

    body.innerHTML = `
      ${kpiHTML(totals)}
      ${chartHTML(report)}
      <div class="report-grid">
        ${paymentHTML(byPayment)}
        ${topMenuHTML(topMenus)}
      </div>
      <section class="card table-card report-table-card">
        <div class="table-head">
          <div>
            <h2 class="card-title">Rincian Transaksi</h2>
            <p class="card-sub">${formatNumber(totals.transactions)} transaksi pada ${formatMonthLong(report.month)}</p>
          </div>
        </div>
        ${
          transactions.length > 0
            ? transactionsTableHTML(transactions)
            : `<div class="empty-state small">
                 <div class="es-icon">${icon('receipt', 26)}</div>
                 <h3>Belum ada transaksi</h3>
                 <p>Transaksi yang terjadi di bulan ini akan tercatat di sini.</p>
               </div>`
        }
      </section>`;
  }

  /* --------------------------------- events --------------------------------- */

  prevButton.addEventListener('click', () => setMonth(shiftMonth(month, -1)));
  nextButton.addEventListener('click', () => {
    if (month < currentMonth) setMonth(shiftMonth(month, 1));
  });
  monthInput.addEventListener('change', () => {
    if (!monthInput.value) {
      syncControls();
      return;
    }
    setMonth(monthInput.value);
  });

  body.addEventListener('click', (event) => {
    const button = event.target.closest('[data-detail]');
    if (!button || !report) return;
    const transaction = report.transactions.find((item) => item.id === Number(button.dataset.detail));
    if (transaction) showReceiptModal(transaction);
  });

  syncControls();
  loadReport();

  return () => {
    destroyed = true;
  };
}
