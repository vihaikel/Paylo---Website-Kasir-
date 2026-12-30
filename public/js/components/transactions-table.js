import { escapeHtml, formatDateTimeParts, icon, methodBadge, rupiah } from '../utils.js';

/** Tabel transaksi (dipakai di Riwayat dan Laporan Bulanan). */
export function transactionsTableHTML(transactions) {
  const rows = transactions
    .map((transaction) => {
      const { date, time } = formatDateTimeParts(transaction.created_at);
      const itemCount = (transaction.items || []).reduce((sum, item) => sum + item.quantity, 0);
      return `
        <tr>
          <td><span class="inv-code">${escapeHtml(transaction.invoice)}</span></td>
          <td>
            <div class="cell-main">${date}</div>
            <div class="cell-sub">${time}</div>
          </td>
          <td>${methodBadge(transaction.payment_method)}</td>
          <td><span class="cell-main">${itemCount} item</span></td>
          <td class="text-right"><b class="num">${rupiah(transaction.total)}</b></td>
          <td class="text-right">
            <button class="btn btn-ghost btn-sm" type="button" data-detail="${transaction.id}">
              ${icon('receipt', 15)} Detail
            </button>
          </td>
        </tr>`;
    })
    .join('');

  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Invoice</th>
            <th>Waktu</th>
            <th>Metode</th>
            <th>Item</th>
            <th class="text-right">Total</th>
            <th class="text-right">Aksi</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}
