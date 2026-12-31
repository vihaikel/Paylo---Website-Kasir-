import { escapeHtml, formatDateTime, icon, rupiah } from '../utils.js';
import { openModal } from './modal.js';

/** HTML struk — dipakai di modal dan area cetak. */
export function receiptHTML(transaction) {
  const items = Array.isArray(transaction.items) ? transaction.items : [];
  const itemRows = items
    .map(
      (item) => `
      <div class="receipt-item">
        <div>
          <div class="r-name">${escapeHtml(item.name)}</div>
          <div class="r-sub">${item.quantity} × ${rupiah(item.price)}</div>
        </div>
        <div class="r-amount">${rupiah(item.subtotal)}</div>
      </div>`
    )
    .join('');

  const isCash = transaction.payment_method === 'Tunai' && transaction.cash_received != null;
  const cashDetail = isCash
    ? `<div class="receipt-meta"><span>Tunai dibayar</span><span>${rupiah(transaction.cash_received)}</span></div>
       <div class="receipt-meta"><span>Kembalian</span><span>${rupiah(transaction.change || 0)}</span></div>`
    : '';

  return `
    <div class="receipt">
      <div class="receipt-head">
        <div class="receipt-brand">paylo<span>.</span></div>
        <div class="receipt-tagline">Struk Pembayaran</div>
      </div>
      <div class="receipt-divider"></div>
      <div class="receipt-meta"><span>No. Invoice</span><b>${escapeHtml(transaction.invoice)}</b></div>
      <div class="receipt-meta"><span>Waktu</span><span>${escapeHtml(formatDateTime(transaction.created_at))}</span></div>
      <div class="receipt-meta"><span>Metode</span><span>${escapeHtml(transaction.payment_method)}</span></div>
      <div class="receipt-divider"></div>
      <div class="receipt-items">${itemRows}</div>
      <div class="receipt-divider"></div>
      <div class="receipt-total"><span>Total</span><span>${rupiah(transaction.total)}</span></div>
      ${cashDetail}
      <div class="receipt-divider"></div>
      <div class="receipt-thanks">Terima kasih sudah berbelanja!</div>
    </div>`;
}

/**
 * Cetak struk lewat dialog print browser (hanya area struk yang tercetak).
 * Layout disiapkan untuk printer thermal 80 mm (area cetak ±72 mm) dan
 * tinggi halaman mengikuti panjang struk agar tidak terpotong ke halaman
 * berikutnya. Dialog cetak juga dicegah terbuka berkali-kali dari satu struk.
 */
let printLock = false;
let pageSizeStyle = null;

function receiptHeightMm(html) {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;left:-10000px;top:0;width:100mm;height:0;visibility:hidden;pointer-events:none;';
  const paper = document.createElement('div');
  paper.className = 'receipt-paper';
  paper.style.cssText =
    'width:72mm;max-width:none;margin:0;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;';
  paper.innerHTML = html;
  probe.appendChild(paper);
  document.body.appendChild(probe);
  const pxPerMm = probe.getBoundingClientRect().width / 100;
  const contentMm = paper.getBoundingClientRect().height / pxPerMm;
  probe.remove();
  // padding cetak atas+bawah 8 mm + sedikit ruang aman
  return Math.ceil(contentMm + 8 + 4);
}

function applyPageSize(heightMm) {
  if (!pageSizeStyle) {
    pageSizeStyle = document.createElement('style');
    pageSizeStyle.id = 'print-page-size';
    document.head.appendChild(pageSizeStyle);
  }
  pageSizeStyle.textContent = `@page { size: 80mm ${heightMm}mm; margin: 0; }`;
}

export function printReceipt(transaction) {
  if (printLock) return;
  printLock = true;

  const printArea = document.getElementById('print-area');
  const html = receiptHTML(transaction);
  printArea.innerHTML = `<div class="receipt-paper">${html}</div>`;
  applyPageSize(receiptHeightMm(html));

  const release = () => {
    printLock = false;
    window.removeEventListener('afterprint', release);
  };
  window.addEventListener('afterprint', release);

  try {
    window.print();
  } finally {
    window.setTimeout(release, 4000);
  }
}

/**
 * Tampilkan modal struk.
 * @param {object} transaction data transaksi (invoice, items, total, dll)
 * @param {{ success?: boolean }} options success=true setelah pembayaran berhasil
 */
export function showReceiptModal(transaction, { success = false } = {}) {
  const title = success ? 'Pembayaran Berhasil' : 'Detail Transaksi';
  const subtitle = success
    ? 'Transaksi tersimpan. Struk siap dicetak.'
    : 'Ringkasan transaksi dan cetak ulang struk.';

  openModal(
    `
    <div class="modal-head">
      <div class="modal-heading">
        ${success ? `<span class="success-check">${icon('check', 18)}</span>` : ''}
        <div>
          <h2>${title}</h2>
          <p>${subtitle}</p>
        </div>
      </div>
      <button class="icon-btn" type="button" data-close aria-label="Tutup modal">${icon('x', 20)}</button>
    </div>
    <div class="modal-body">
      <div class="receipt-paper">${receiptHTML(transaction)}</div>
      <div class="modal-actions">
        <button class="btn btn-ghost" type="button" data-print>${icon('printer', 17)} Cetak Struk</button>
        <button class="btn btn-primary" type="button" data-close data-autofocus>${success ? 'Transaksi Baru' : 'Tutup'}</button>
      </div>
    </div>
    `,
    {
      className: 'modal-receipt',
      onMount(modal) {
        const printButton = modal.querySelector('[data-print]');
        printButton?.addEventListener('click', () => printReceipt(transaction));
      },
    }
  );
}
