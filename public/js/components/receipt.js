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

/** Cetak struk lewat dialog print browser (hanya area struk yang tercetak). */
export function printReceipt(transaction) {
  const printArea = document.getElementById('print-area');
  printArea.innerHTML = `<div class="receipt-paper">${receiptHTML(transaction)}</div>`;
  window.print();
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
