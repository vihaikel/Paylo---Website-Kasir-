import { api } from '../api.js';
import {
  PAYMENT_METHODS,
  addDays,
  escapeHtml,
  formatDateLong,
  formatNumber,
  formatWeekRange,
  formatWeekdayShort,
  icon,
  localDateString,
  localMonthString,
  mondayOf,
  parseLocalDate,
  rupiah,
} from '../utils.js';
import { showReceiptModal } from '../components/receipt.js';
import { openModal } from '../components/modal.js';
import { transactionsTableHTML } from '../components/transactions-table.js';
import { toast } from '../components/toast.js';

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

/** Chip perubahan vs periode sebelumnya — hanya label (naik = hijau, turun = merah, baru = biru). */
function changeChipHTML(change, { onDark = false, label = '' } = {}) {
  if (!change) return '';
  const title = label ? ` title="${escapeHtml(label)}"` : '';
  if (change.direction === 'new') {
    return `<span class="change-chip change-new${onDark ? ' on-dark' : ''}"${title}>${icon('arrowUp', 13)} Baru</span>`;
  }
  if (change.direction === 'flat') {
    return `<span class="change-chip change-flat${onDark ? ' on-dark' : ''}"${title}>Stabil</span>`;
  }
  const up = change.direction === 'up';
  return `<span class="change-chip ${up ? 'change-up' : 'change-down'}${onDark ? ' on-dark' : ''}"${title}>
    ${icon(up ? 'arrowUp' : 'arrowDown', 13)} ${up ? 'Naik' : 'Turun'}
  </span>`;
}

/** Modal detail penjualan satu tanggal: menu terlaris + metode pembayaran. */
function showDayDetailModal(day) {
  const topMenus = Array.isArray(day.top_menus) ? day.top_menus : [];
  const payments = (Array.isArray(day.by_payment) ? day.by_payment : [])
    .filter((row) => row.transactions > 0 || row.revenue > 0)
    .sort((a, b) => b.transactions - a.transactions || b.revenue - a.revenue);
  const maxQty = Math.max(...topMenus.map((menu) => menu.quantity), 0);
  const topMethod = payments[0];

  const head = `
    <div class="modal-head">
      <div class="modal-heading">
        <span class="day-detail-icon">${icon('calendar', 20)}</span>
        <div>
          <h2>Detail Penjualan</h2>
          <p>${escapeHtml(formatDateLong(day.date))}</p>
        </div>
      </div>
      <button class="icon-btn" type="button" data-close aria-label="Tutup modal">${icon('x', 20)}</button>
    </div>`;

  const summary = `
    <div class="day-summary">
      <div class="day-stat">
        <span class="day-stat-label">Total Omzet</span>
        <b class="num">${rupiah(day.revenue)}</b>
      </div>
      <div class="day-stat">
        <span class="day-stat-label">Transaksi</span>
        <b class="num">${formatNumber(day.transactions)}</b>
      </div>
      <div class="day-stat">
        <span class="day-stat-label">Item Terjual</span>
        <b class="num">${formatNumber(day.items_sold || 0)}</b>
      </div>
    </div>`;

  if (!day.transactions) {
    openModal(
      `${head}
      <div class="modal-body">
        ${summary}
        <div class="empty-state small">
          <div class="es-icon">${icon('receipt', 24)}</div>
          <h3>Belum ada transaksi</h3>
          <p>Tidak ada penjualan yang tercatat pada tanggal ini.</p>
        </div>
        <div class="modal-actions">
          <button class="btn btn-primary" type="button" data-close data-autofocus>Tutup</button>
        </div>
      </div>`,
      { className: 'modal-day-detail' }
    );
    return;
  }

  const menuRows = topMenus
    .map(
      (menu, index) => `
        <div class="top-row">
          <div class="top-row-main">
            <span class="rank">${String(index + 1).padStart(2, '0')}</span>
            <div class="top-info">
              <b>${escapeHtml(menu.name)}</b>
              <small>${escapeHtml(menu.category)} · ${rupiah(menu.revenue)}</small>
            </div>
            <div class="top-figures">
              <b class="num">${formatNumber(menu.quantity)}</b>
              <small>terjual</small>
            </div>
          </div>
          <div class="rank-track" role="presentation">
            <span class="rank-bar ${index === 0 ? 'top' : ''}" style="width:${maxQty > 0 ? Math.max(4, (menu.quantity / maxQty) * 100).toFixed(1) : 0}%"></span>
          </div>
        </div>`
    )
    .join('');

  const paymentRows = payments
    .map((row) => {
      const meta = PAYMENT_METHODS.find((method) => method.value === row.method) || { icon: 'banknote' };
      return `
        <div class="pay-row">
          <div class="pay-row-main">
            <span class="pay-ico">${icon(meta.icon, 18)}</span>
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
            <span class="progress-bar" style="width:${row.percentage}%"></span>
          </div>
        </div>`;
    })
    .join('');

  openModal(
    `${head}
    <div class="modal-body">
      ${summary}
      <section class="day-section">
        <div class="day-section-head">
          <h3>Menu Terlaris</h3>
          <p>Menu yang paling banyak terjual pada tanggal ini.</p>
        </div>
        ${
          topMenus.length > 0
            ? `<div class="top-list">${menuRows}</div>`
            : '<p class="day-empty-note">Belum ada menu terjual pada tanggal ini.</p>'
        }
      </section>
      <section class="day-section">
        <div class="day-section-head">
          <h3>Metode Pembayaran</h3>
          <p>${
            topMethod
              ? `Diurutkan dari yang paling sering dipakai — terpopuler: <b>${escapeHtml(topMethod.method)}</b> (${formatNumber(topMethod.transactions)} transaksi).`
              : 'Belum ada pembayaran pada tanggal ini.'
          }</p>
        </div>
        ${
          payments.length > 0
            ? `<div class="pay-list">${paymentRows}</div>`
            : '<p class="day-empty-note">Belum ada pembayaran.</p>'
        }
      </section>
      <div class="modal-actions">
        <button class="btn btn-primary" type="button" data-close data-autofocus>Tutup</button>
      </div>
    </div>`,
    { className: 'modal-day-detail' }
  );
}

export function renderLaporan(container) {
  let destroyed = false;
  const today = localDateString();
  const currentMonth = localMonthString();
  const currentWeekStart = mondayOf(today);

  let mode = 'monthly'; // 'monthly' | 'weekly'
  let month = currentMonth;
  let weekDate = today;
  let report = null;
  let requestSeq = 0;

  container.innerHTML = `
    <div class="page-head">
      <div class="page-title">
        <p class="kicker">Laporan</p>
        <h1>Laporan <span class="hl">Keuangan</span></h1>
        <p class="page-sub" id="report-sub">Pantau omzet, transaksi, dan menu terlaris setiap bulan.</p>
      </div>
      <div class="page-actions">
        <a class="btn btn-primary" id="download-pdf" href="#" download>
          <span id="download-pdf-label">Unduh PDF</span>
        </a>
      </div>
    </div>

    <section class="report-toolbar" aria-label="Kontrol periode laporan">
      <div class="segmented" id="report-mode" role="tablist" aria-label="Tampilan periode laporan" data-index="1">
        <span class="seg-indicator" aria-hidden="true"></span>
        <button type="button" class="seg-btn" role="tab" data-mode="weekly" aria-selected="false">Minggu</button>
        <button type="button" class="seg-btn active" role="tab" data-mode="monthly" aria-selected="true">Bulan</button>
      </div>

      <div class="period-nav" role="group" aria-label="Pilih periode laporan">
        <button class="icon-btn period-arrow" type="button" id="prev-period" aria-label="Periode sebelumnya">${icon('arrowLeft', 18)}</button>
        <div class="period-field">
          <input type="month" id="report-month" value="${month}" max="${currentMonth}" aria-label="Bulan laporan" />
          <input type="date" id="report-date" value="${weekDate}" max="${today}" aria-label="Tanggal dalam minggu laporan" hidden />
        </div>
        <button class="icon-btn period-arrow" type="button" id="next-period" aria-label="Periode berikutnya">${icon('arrowRight', 18)}</button>
        <button class="btn btn-secondary btn-sm" type="button" id="current-period">Bulan Ini</button>
      </div>
    </section>

    <div id="report-body"></div>`;

  const body = container.querySelector('#report-body');
  const subEl = container.querySelector('#report-sub');
  const modeControl = container.querySelector('#report-mode');
  const monthInput = container.querySelector('#report-month');
  const dateInput = container.querySelector('#report-date');
  const prevButton = container.querySelector('#prev-period');
  const nextButton = container.querySelector('#next-period');
  const currentButton = container.querySelector('#current-period');
  const pdfLink = container.querySelector('#download-pdf');
  const pdfLabel = container.querySelector('#download-pdf-label');

  function loadingHTML() {
    return `
      <div class="loading-block">
        <span class="spinner" aria-hidden="true"></span>
        <span>Menyusun laporan…</span>
      </div>`;
  }

  function syncControls() {
    const weekly = mode === 'weekly';
    modeControl.dataset.index = weekly ? '0' : '1';
    modeControl.querySelectorAll('[data-mode]').forEach((button) => {
      const active = button.dataset.mode === mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });

    subEl.textContent = weekly
      ? 'Pantau omzet, transaksi, dan menu terlaris setiap minggu (Senin–Minggu).'
      : 'Pantau omzet, transaksi, dan menu terlaris setiap bulan.';

    monthInput.hidden = weekly;
    dateInput.hidden = !weekly;
    monthInput.value = month;
    dateInput.value = weekDate;

    nextButton.disabled = weekly ? mondayOf(weekDate) >= currentWeekStart : month >= currentMonth;
    currentButton.textContent = weekly ? 'Minggu Ini' : 'Bulan Ini';
    prevButton.setAttribute('aria-label', weekly ? 'Minggu sebelumnya' : 'Bulan sebelumnya');
    nextButton.setAttribute('aria-label', weekly ? 'Minggu berikutnya' : 'Bulan berikutnya');

    pdfLink.hidden = weekly;
    pdfLink.href = api.monthlyReportPdfUrl(month);
    pdfLabel.textContent = 'Unduh PDF';
    pdfLink.setAttribute('download', `laporan-paylo-${month}.pdf`);
    pdfLink.setAttribute('aria-label', `Unduh laporan keuangan bulanan PDF`);
  }

  function setMode(nextMode) {
    if (nextMode !== 'monthly' && nextMode !== 'weekly') return;
    if (nextMode === mode) return;
    mode = nextMode;
    report = null;
    syncControls();
    loadReport();
  }

  function setMonth(nextMonth) {
    if (!/^\d{4}-\d{2}$/.test(nextMonth || '')) return;
    if (nextMonth > currentMonth) nextMonth = currentMonth;
    if (nextMonth === month && report) return;
    month = nextMonth;
    syncControls();
    loadReport();
  }

  function setWeekDate(nextDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate || '')) return;
    if (nextDate > today) nextDate = today;
    if (mondayOf(nextDate) > currentWeekStart) nextDate = today;
    const sameWeek = report && mondayOf(nextDate) === mondayOf(weekDate) && mode === 'weekly';
    weekDate = nextDate;
    syncControls();
    if (sameWeek) return;
    loadReport();
  }

  async function loadReport() {
    const seq = ++requestSeq;
    body.innerHTML = loadingHTML();
    try {
      const data = mode === 'weekly' ? await api.getWeeklyReport(weekDate) : await api.getMonthlyReport(month);
      if (destroyed || seq !== requestSeq) return;
      report = data;
      renderReport();
    } catch (error) {
      if (destroyed || seq !== requestSeq) return;
      body.innerHTML = `
        <div class="panel">
          <div class="empty-state">
            <div class="es-icon">${icon('alert', 28)}</div>
            <h3>Gagal memuat laporan</h3>
            <p>${escapeHtml(error.message)}</p>
            <button class="btn btn-primary" type="button" id="report-retry">Coba Lagi</button>
          </div>
        </div>`;
      body.querySelector('#report-retry')?.addEventListener('click', () => loadReport());
    }
  }

  function periodInfo() {
    const weekly = report.period?.type === 'weekly';
    const prev = report.previous_period || {};
    if (weekly) {
      const label = formatWeekRange(report.period.start, report.period.end);
      const prevLabel = prev.start && prev.end ? formatWeekRange(prev.start, prev.end) : '';
      return {
        weekly,
        label,
        rangeText: `${formatDateLong(report.period.start)} – ${formatDateLong(report.period.end)}`,
        kpiSub: 'Pendapatan kotor minggu ini',
        chartSub: `Omzet per hari · ${label}`,
        tableSub: `${formatNumber(report.totals.transactions)} transaksi pada minggu ${label}`,
        compareLabel: prevLabel ? `Dibanding minggu sebelumnya (${prevLabel})` : 'Dibanding minggu sebelumnya',
        compareNote: prevLabel
          ? `Perbandingan dihitung dibanding minggu sebelumnya (${prevLabel}).`
          : 'Perbandingan dihitung dibanding minggu sebelumnya.',
        emptyChart: 'Transaksi yang selesai di minggu ini akan tampil sebagai grafik di sini.',
        emptyTable: 'Transaksi yang terjadi di minggu ini akan tercatat di sini.',
      };
    }
    const prevLabel = prev.label || '';
    return {
      weekly,
      label: report.label,
      rangeText: formatDateLong(report.period.start) + ' – ' + formatDateLong(report.period.end),
      kpiSub: 'Pendapatan kotor bulan ini',
      chartSub: `Omzet per hari di ${report.label}`,
      tableSub: `${formatNumber(report.totals.transactions)} transaksi pada ${report.label}`,
      compareLabel: prevLabel ? `Dibanding bulan sebelumnya (${prevLabel})` : 'Dibanding bulan sebelumnya',
      compareNote: prevLabel
        ? `Perbandingan dihitung dibanding bulan sebelumnya (${prevLabel}).`
        : 'Perbandingan dihitung dibanding bulan sebelumnya.',
      emptyChart: 'Transaksi yang selesai di bulan ini akan tampil sebagai grafik di sini.',
      emptyTable: 'Transaksi yang terjadi di bulan ini akan tercatat di sini.',
    };
  }

  function periodLineHTML(info) {
    return `
      <div class="report-period-line">
        <h2 class="report-period-title" id="report-period-title">${escapeHtml(info.label)}</h2>
        <p class="report-compare-note">${icon('info', 15)}<span>${escapeHtml(info.compareNote)}</span></p>
      </div>`;
  }

  function kpiHTML(totals, changes, info) {
    const chip = (change) => changeChipHTML(change, { label: info.compareLabel });
    return `
      <div class="kpi-grid">
        <article class="kpi kpi-featured">
          <div class="kpi-top">
            <span class="kpi-icon">${icon('wallet', 20)}</span>
            ${chip(changes.revenue)}
          </div>
          <p class="kpi-label">Total Omzet</p>
          <p class="kpi-value num">${rupiah(totals.revenue)}</p>
          <p class="kpi-sub">${info.kpiSub}</p>
        </article>
        <article class="kpi">
          <div class="kpi-top">
            <span class="kpi-icon">${icon('receipt', 20)}</span>
            ${chip(changes.transactions)}
          </div>
          <p class="kpi-label">Jumlah Transaksi</p>
          <p class="kpi-value num">${formatNumber(totals.transactions)}</p>
          <p class="kpi-sub">${totals.transactions > 0 ? 'Transaksi tercatat' : 'Belum ada transaksi'}</p>
        </article>
        <article class="kpi">
          <div class="kpi-top">
            <span class="kpi-icon">${icon('trendUp', 20)}</span>
            ${chip(changes.avg)}
          </div>
          <p class="kpi-label">Rata-rata / Transaksi</p>
          <p class="kpi-value num">${rupiah(totals.avg)}</p>
          <p class="kpi-sub">Nilai belanja rata-rata</p>
        </article>
        <article class="kpi">
          <div class="kpi-top">
            <span class="kpi-icon">${icon('box', 20)}</span>
            ${chip(changes.items_sold)}
          </div>
          <p class="kpi-label">Item Terjual</p>
          <p class="kpi-value num">${formatNumber(totals.items_sold)}</p>
          <p class="kpi-sub">Total item terjual</p>
        </article>
      </div>`;
  }

  function chartHTML(data, info) {
    const { daily, totals } = data;

    if (totals.revenue === 0) {
      return `
        <section class="panel chart-card">
          <div class="card-head">
            <div>
              <h2 class="card-title">Pendapatan Harian</h2>
              <p class="card-sub">${escapeHtml(info.chartSub)}</p>
            </div>
          </div>
          <div class="empty-state small">
            <div class="es-icon">${icon('trendUp', 26)}</div>
            <h3>Belum ada pendapatan</h3>
            <p>${escapeHtml(info.emptyChart)}</p>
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
        const label = info.weekly ? formatWeekdayShort(day.date) : String(day.day);
        const subLabel = info.weekly ? `<span class="bar-date">${day.day}</span>` : '';
        return `
          <button type="button" class="bar-col" data-date="${day.date}" aria-haspopup="dialog"
            aria-label="${escapeHtml(formatDateLong(day.date))}: ${rupiah(day.revenue)}, ${formatNumber(day.transactions)} transaksi. Klik untuk detail.">
            <span class="bar-track">
              <span class="bar ${isTop ? 'top' : ''} ${hasRevenue ? '' : 'zero'}"
                style="height:${hasRevenue ? height.toFixed(2) : 0}%"></span>
            </span>
            <span class="bar-label">${label}</span>
            ${subLabel}
            <span class="tip">
              <span class="tip-date">${shortDayMonth(day.date)}</span>
              <b class="num">${rupiah(day.revenue)}</b>
              <span>${formatNumber(day.transactions)} transaksi · klik detail</span>
            </span>
          </button>`;
      })
      .join('');

    return `
      <section class="panel chart-card">
        <div class="card-head">
          <div>
            <h2 class="card-title">Pendapatan Harian</h2>
            <p class="card-sub">${escapeHtml(info.chartSub)}</p>
          </div>
          <div class="chart-highlight">
            <span class="chart-highlight-dot"></span>
            <span>Puncak: <b class="num">${rupiah(topDay.revenue)}</b> · ${shortDayMonth(topDay.date)}</span>
          </div>
        </div>
        <div class="chart ${info.weekly ? 'chart-weekly' : ''}" role="group" aria-label="Grafik pendapatan harian ${escapeHtml(info.label)}">
          <div class="chart-bars">${bars}</div>
        </div>
        <div class="chart-legend">
          <span class="legend-item"><i class="legend-dot legend-primary"></i>Pendapatan harian</span>
          <span class="legend-item"><i class="legend-dot legend-top"></i>Omzet tertinggi</span>
          <span class="legend-item legend-hint">${icon('info', 14)} Klik bar untuk lihat menu terlaris &amp; metode pembayaran</span>
        </div>
      </section>`;
  }

  function paymentHTML(byPayment) {
    const rows = byPayment
      .map((row) => {
        const meta = PAYMENT_METHODS.find((method) => method.value === row.method) || { icon: 'banknote' };
        return `
          <div class="pay-row">
            <div class="pay-row-main">
              <span class="pay-ico">${icon(meta.icon, 18)}</span>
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
              <span class="progress-bar" style="width:${row.percentage}%"></span>
            </div>
          </div>`;
      })
      .join('');

    return `
      <section class="panel breakdown-card">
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
    const maxQuantity = Math.max(...topMenus.map((menu) => menu.quantity), 0);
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
                  <div class="top-row-main">
                    <span class="rank">${String(index + 1).padStart(2, '0')}</span>
                    <div class="top-info">
                      <b>${escapeHtml(menu.name)}</b>
                      <small>${escapeHtml(menu.category)} · ${rupiah(menu.revenue)}</small>
                    </div>
                    <div class="top-figures">
                      <b class="num">${formatNumber(menu.quantity)}</b>
                      <small>terjual</small>
                    </div>
                  </div>
                  <div class="rank-track" role="presentation">
                    <span class="rank-bar ${index === 0 ? 'top' : ''}" style="width:${maxQuantity > 0 ? Math.max(4, (menu.quantity / maxQuantity) * 100).toFixed(1) : 0}%"></span>
                  </div>
                </div>`
              )
              .join('')}
          </div>`;

    return `
      <section class="panel breakdown-card">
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
    const { totals, changes, by_payment: byPayment, top_menus: topMenus, transactions } = report;
    const info = periodInfo();

    body.innerHTML = `
      ${periodLineHTML(info)}
      ${kpiHTML(totals, changes || {}, info)}
      ${chartHTML(report, info)}
      <div class="report-grid">
        ${paymentHTML(byPayment)}
        ${topMenuHTML(topMenus)}
      </div>
      <section class="panel table-card report-table-card">
        <div class="table-head">
          <div>
            <h2 class="card-title">Rincian Transaksi</h2>
            <p class="card-sub">${escapeHtml(info.tableSub)}</p>
          </div>
        </div>
        ${
          transactions.length > 0
            ? transactionsTableHTML(transactions)
            : `<div class="empty-state small">
                 <div class="es-icon">${icon('receipt', 26)}</div>
                 <h3>Belum ada transaksi</h3>
                 <p>${escapeHtml(info.emptyTable)}</p>
               </div>`
        }
      </section>`;
  }

  /* --------------------------------- events --------------------------------- */

  modeControl.addEventListener('click', (event) => {
    const button = event.target.closest('[data-mode]');
    if (button) setMode(button.dataset.mode);
  });

  prevButton.addEventListener('click', () => {
    if (mode === 'weekly') setWeekDate(addDays(weekDate, -7));
    else setMonth(shiftMonth(month, -1));
  });

  nextButton.addEventListener('click', () => {
    if (mode === 'weekly') {
      if (mondayOf(weekDate) < currentWeekStart) setWeekDate(addDays(weekDate, 7));
    } else if (month < currentMonth) {
      setMonth(shiftMonth(month, 1));
    }
  });

  currentButton.addEventListener('click', () => {
    if (mode === 'weekly') {
      weekDate = today;
      syncControls();
      loadReport();
    } else {
      setMonth(currentMonth);
    }
  });

  monthInput.addEventListener('change', () => {
    if (!monthInput.value) {
      syncControls();
      return;
    }
    setMonth(monthInput.value);
  });

  dateInput.addEventListener('change', () => {
    if (!dateInput.value) {
      syncControls();
      return;
    }
    setWeekDate(dateInput.value);
  });

  pdfLink.addEventListener('click', () => {
    toast(`Menyiapkan PDF laporan ${report?.label || month}…`, 'info');
  });

  body.addEventListener('click', (event) => {
    const bar = event.target.closest('.bar-col[data-date]');
    if (bar && report) {
      const day = (report.daily || []).find((item) => item.date === bar.dataset.date);
      if (day) showDayDetailModal(day);
      return;
    }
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
