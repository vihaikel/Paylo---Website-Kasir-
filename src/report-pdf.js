import PDFDocument from 'pdfkit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONT_DIR = path.join(__dirname, '..', 'public', 'fonts', 'ttf');

const FONTS = {
  FigtreeMedium: 'Figtree-Medium.ttf',
  FigtreeSemi: 'Figtree-SemiBold.ttf',
  InterRegular: 'Inter-Regular.ttf',
  InterMedium: 'Inter-Medium.ttf',
  InterSemi: 'Inter-SemiBold.ttf',
};

const C = {
  primary: '#1257E3',
  onPrimary: '#FFFFFF',
  onSurface: '#0B1220',
  variant: '#5A6475',
  tray: '#EEF2F8',
  tint: '#DCEBFD',
  hairline: '#E4E8EF',
  hairlineStrong: '#C9D0DC',
  skyLow: '#4A90EA',
  success: '#176B39',
  successBg: '#DFF5E4',
  error: '#C5221F',
  errorBg: '#FDE7E5',
  white: '#FFFFFF',
};

const BULAN = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const nf = new Intl.NumberFormat('id-ID');

function rupiah(value) {
  const number = Math.round(Number(value) || 0);
  const sign = number < 0 ? '−' : '';
  return `${sign}Rp ${nf.format(Math.abs(number))}`;
}

function formatNumber(value) {
  return nf.format(Math.round(Number(value) || 0));
}

function formatPercent(value) {
  return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(value)}%`;
}

function formatDateShort(dateString) {
  const [, m, d] = dateString.split('-').map(Number);
  return `${d} ${BULAN[m - 1].slice(0, 3)}`;
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { date: '-', time: '-' };
  const d = `${date.getDate()} ${BULAN[date.getMonth()].slice(0, 3)} ${date.getFullYear()}`;
  const time = `${String(date.getHours()).padStart(2, '0')}.${String(date.getMinutes()).padStart(2, '0')}`;
  return { date: d, time };
}

function formatGeneratedAt(date = new Date()) {
  const d = `${date.getDate()} ${BULAN[date.getMonth()]} ${date.getFullYear()}`;
  const time = `${String(date.getHours()).padStart(2, '0')}.${String(date.getMinutes()).padStart(2, '0')}`;
  return `${d}, ${time}`;
}

function fitText(doc, text, font, size, maxWidth) {
  const value = String(text ?? '');
  doc.font(font).fontSize(size);
  if (doc.widthOfString(value) <= maxWidth) return value;
  let cut = value;
  while (cut.length > 1 && doc.widthOfString(`${cut}…`) > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut.trimEnd()}…`;
}

function drawRingMark(doc, cx, cy, radius, track = C.tint, arc = C.primary) {
  doc.save();
  doc.lineWidth(Math.max(1.8, radius * 0.34));
  doc.lineCap('round');
  doc.circle(cx, cy, radius).strokeColor(track).stroke();
  // Busur 250° dari arah kiri atas mengikuti lingkaran.
  const start = Math.PI * 0.75;
  const end = Math.PI * -0.65;
  const steps = 28;
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = start + ((end - start) * i) / steps;
    pts.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius]);
  }
  doc.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) doc.lineTo(pts[i][0], pts[i][1]);
  doc.strokeColor(arc).stroke();
  doc.restore();
}

function changeChip(doc, change, x, y, { onDark = false } = {}) {
  if (!change) return;
  let label = 'Stabil';
  let bg = onDark ? '#0B3A9E' : C.tray;
  let fg = onDark ? C.white : C.variant;

  if (change.direction === 'new') {
    label = 'Baru';
    bg = onDark ? '#0B3A9E' : C.tint;
    fg = onDark ? C.white : C.primary;
  } else if (change.direction === 'up') {
    label = 'Naik';
    bg = onDark ? '#0B3A9E' : C.successBg;
    fg = onDark ? C.white : C.success;
  } else if (change.direction === 'down') {
    label = 'Turun';
    bg = onDark ? '#0B3A9E' : C.errorBg;
    fg = onDark ? C.white : C.error;
  }

  doc.font('InterMedium').fontSize(7.5);
  const w = doc.widthOfString(label) + 10;
  doc.roundedRect(x, y, w, 13, 6.5).fill(bg);
  doc.fillColor(fg).text(label, x, y + 3, { width: w, align: 'center', lineBreak: false });
}

/**
 * Susun PDF laporan keuangan bulanan dari data laporan.
 * @param {object} report hasil buildReport (period monthly)
 * @returns {Promise<Buffer>}
 */
export function renderMonthlyReportPdf(report) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 44,
      bufferPages: true,
      info: {
        Title: `Laporan Keuangan paylo — ${report.label}`,
        Author: 'paylo',
        Subject: 'Laporan keuangan bulanan',
      },
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      for (const [name, file] of Object.entries(FONTS)) {
        doc.registerFont(name, path.join(FONT_DIR, file));
      }
      drawReport(doc, report);
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

function drawReport(doc, report) {
  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const left = 44;
  const contentWidth = pageWidth - left * 2;
  const bottomLimit = pageHeight - 58;

  const { totals, changes, daily, by_payment: byPayment, top_menus: topMenus, transactions } = report;
  const previousPeriod = report.previous_period || {};
  const previousLabel = previousPeriod.label || '';

  /* ------------------------------- kop halaman ------------------------------ */

  drawRingMark(doc, left + 11, 56, 8);
  doc.font('FigtreeSemi').fontSize(21).fillColor(C.onSurface).text('paylo', left + 27, 44, { lineBreak: false });
  doc
    .font('InterMedium')
    .fontSize(8.5)
    .fillColor(C.variant)
    .text('LAPORAN KEUANGAN BULANAN', left, 50, { width: contentWidth, align: 'right', lineBreak: false, characterSpacing: 0.6 });

  doc.font('FigtreeMedium').fontSize(26).fillColor(C.onSurface);
  const lead = 'Laporan Keuangan ';
  doc.text(lead, left, 84, { lineBreak: false });
  const leadWidth = doc.widthOfString(lead);
  doc.fillColor(C.primary).text('Bulanan', left + leadWidth, 84, { lineBreak: false });

  doc.font('InterRegular').fontSize(11).fillColor(C.variant).text(report.label, left, 118, { lineBreak: false });
  doc
    .font('InterRegular')
    .fontSize(8.5)
    .fillColor(C.variant)
    .text(`Dibuat ${formatGeneratedAt()}`, left, 119, { width: contentWidth, align: 'right', lineBreak: false });

  doc
    .font('InterRegular')
    .fontSize(7.2)
    .fillColor(C.variant)
    .text(
      previousLabel
        ? `Perbandingan dihitung dibanding bulan sebelumnya (${previousLabel}).`
        : 'Perbandingan dihitung dibanding bulan sebelumnya.',
      left,
      132,
      { width: contentWidth, lineBreak: false }
    );

  doc.moveTo(left, 146);
  doc.lineTo(left + contentWidth, 146);
  doc.lineWidth(0.8);
  doc.strokeColor(C.hairline);
  doc.stroke();

  /* ---------------------------------- KPI ----------------------------------- */

  const gap = 10;
  const kpiWidth = (contentWidth - gap * 3) / 4;
  const kpis = [
    { label: 'Total Omzet', value: rupiah(totals.revenue), sub: 'Pendapatan kotor bulan ini', change: changes?.revenue, featured: true },
    { label: 'Jumlah Transaksi', value: formatNumber(totals.transactions), sub: 'Transaksi tercatat', change: changes?.transactions },
    { label: 'Rata-rata / Transaksi', value: rupiah(totals.avg), sub: 'Nilai belanja rata-rata', change: changes?.avg },
    { label: 'Item Terjual', value: formatNumber(totals.items_sold), sub: 'Total item terjual', change: changes?.items_sold },
  ];

  kpis.forEach((kpi, index) => {
    const x = left + index * (kpiWidth + gap);
    const y = 160;
    const h = 76;
    if (kpi.featured) {
      const grad = doc.linearGradient(x, y, x + kpiWidth, y + h);
      grad.stop(0, '#1552C8').stop(1, '#1B63D6');
      doc.roundedRect(x, y, kpiWidth, h, 12).fill(grad);
    } else {
      doc.roundedRect(x, y, kpiWidth, h, 12).lineWidth(0.8).fillAndStroke(C.white, C.hairline);
    }

    const labelColor = kpi.featured ? 'rgba(255,255,255,0.86)' : C.variant;
    const valueColor = kpi.featured ? C.white : C.onSurface;

    doc.font('InterMedium').fontSize(8).fillColor(labelColor).text(kpi.label, x + 12, y + 10, { width: kpiWidth - 24, lineBreak: false });

    let valueSize = 15;
    doc.font('InterSemi').fontSize(valueSize);
    while (valueSize > 9 && doc.widthOfString(kpi.value) > kpiWidth - 24) {
      valueSize -= 1;
      doc.fontSize(valueSize);
    }
    doc.fillColor(valueColor).text(kpi.value, x + 12, y + 27, { lineBreak: false });

    doc.font('InterRegular').fontSize(7).fillColor(labelColor);
    if (kpi.change && kpi.change.direction !== 'flat') {
      changeChip(doc, kpi.change, x + 12, y + 51, { onDark: kpi.featured });
    } else {
      doc
        .font('InterRegular')
        .fontSize(7)
        .fillColor(labelColor)
        .text(fitText(doc, kpi.sub, 'InterRegular', 7, kpiWidth - 24), x + 12, y + 55, { lineBreak: false });
    }
  });

  /* ------------------------------ grafik harian ----------------------------- */

  let y = 254;
  doc.font('FigtreeSemi').fontSize(13).fillColor(C.onSurface).text('Pendapatan Harian', left, y, { lineBreak: false });
  doc.font('InterRegular').fontSize(8.5).fillColor(C.variant).text(`Omzet per hari di ${report.label}`, left, y + 17, { lineBreak: false });

  if (totals.revenue > 0) {
    const topDay = daily.reduce((best, item) => (item.revenue > best.revenue ? item : best), daily[0]);
    doc
      .font('InterMedium')
      .fontSize(8.5)
      .fillColor(C.primary)
      .text(`Puncak: ${rupiah(topDay.revenue)} · ${formatDateShort(topDay.date)}`, left, y + 2, {
        width: contentWidth,
        align: 'right',
        lineBreak: false,
      });
  }

  const chartX = left;
  const chartY = y + 34;
  const chartW = contentWidth;
  const chartH = 118;
  doc.roundedRect(chartX, chartY, chartW, chartH, 12).lineWidth(0.8).fillAndStroke(C.white, C.hairline);

  const plotLeft = chartX + 38;
  const plotRight = chartX + chartW - 14;
  const plotTop = chartY + 14;
  const plotBottom = chartY + chartH - 20;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;
  const maxRevenue = Math.max(...daily.map((day) => day.revenue), 0);

  // Garis bantu horizontal + label sumbu Y
  const gridLines = 3;
  for (let i = 0; i <= gridLines; i += 1) {
    const gy = plotTop + (plotH * i) / gridLines;
    doc.moveTo(plotLeft, gy);
    doc.lineTo(plotRight, gy);
    doc.lineWidth(i === gridLines ? 0.9 : 0.5);
    doc.strokeColor(i === gridLines ? C.hairlineStrong : C.hairline);
    doc.stroke();
    const value = Math.round((maxRevenue * (gridLines - i)) / gridLines);
    doc
      .font('InterRegular')
      .fontSize(6.5)
      .fillColor(C.variant)
      .text(value > 0 ? formatNumber(value) : '0', chartX + 6, gy - 3.5, {
        width: 28,
        align: 'right',
        lineBreak: false,
      });
  }

  if (maxRevenue > 0) {
    const slot = plotW / daily.length;
    const barW = Math.max(2.5, Math.min(14, slot * 0.62));
    daily.forEach((day, index) => {
      if (day.revenue <= 0) return;
      const barH = Math.max(2, (day.revenue / maxRevenue) * plotH);
      const bx = plotLeft + index * slot + (slot - barW) / 2;
      const by = plotBottom - barH;
      const grad = doc.linearGradient(bx, by, bx, plotBottom);
      grad.stop(0, C.primary).stop(1, C.skyLow);
      doc.roundedRect(bx, by, barW, barH, 2.5).fill(grad);
    });
  } else {
    doc
      .font('InterRegular')
      .fontSize(9)
      .fillColor(C.variant)
      .text('Belum ada pendapatan pada bulan ini.', plotLeft, plotTop + plotH / 2 - 5, {
        width: plotW,
        align: 'center',
        lineBreak: false,
      });
  }

  // Label sumbu X (tanggal terpilih)
  const step = daily.length > 16 ? 5 : daily.length > 8 ? 2 : 1;
  daily.forEach((day, index) => {
    const isLast = index === daily.length - 1;
    const show = index === 0 || isLast || (index + 1) % step === 0;
    if (!show) return;
    const slot = plotW / daily.length;
    const lx = plotLeft + index * slot + slot / 2;
    doc
      .font('InterRegular')
      .fontSize(6.5)
      .fillColor(C.variant)
      .text(String(day.day), lx - 12, plotBottom + 5, { width: 24, align: 'center', lineBreak: false });
  });

  /* ------------------ metode pembayaran & menu terlaris ------------------- */

  y = chartY + chartH + 18;
  const colGap = 12;
  const colW = (contentWidth - colGap) / 2;
  const cardH = 160;

  const drawPanel = (px, py, pw, ph, title, subtitle) => {
    doc.roundedRect(px, py, pw, ph, 12).lineWidth(0.8).fillAndStroke(C.white, C.hairline);
    doc.font('FigtreeSemi').fontSize(11.5).fillColor(C.onSurface).text(title, px + 14, py + 12, { lineBreak: false });
    if (subtitle) {
      doc.font('InterRegular').fontSize(7.5).fillColor(C.variant).text(subtitle, px + 14, py + 28, { lineBreak: false });
    }
  };

  // Panel metode pembayaran
  drawPanel(left, y, colW, cardH, 'Metode Pembayaran', 'Kontribusi omzet per metode');
  const payRows = byPayment.filter((row) => row.transactions > 0 || row.revenue > 0);
  const payList = payRows.length > 0 ? payRows : byPayment;
  payList.slice(0, 4).forEach((row, index) => {
    const ry = y + 48 + index * 25;
    const innerX = left + 14;
    const innerW = colW - 28;
    const label = row.transactions > 0 || row.revenue > 0 ? row.method : `${row.method} — belum ada`;
    doc.font('InterMedium').fontSize(8.5).fillColor(C.onSurface).text(label, innerX, ry, { lineBreak: false });
    doc
      .font('InterRegular')
      .fontSize(7)
      .fillColor(C.variant)
      .text(`${formatNumber(row.transactions)} transaksi · ${formatPercent(row.percentage)}`, innerX, ry + 11, { lineBreak: false });
    doc
      .font('InterSemi')
      .fontSize(8.5)
      .fillColor(C.onSurface)
      .text(rupiah(row.revenue), innerX, ry + 1, { width: innerW, align: 'right', lineBreak: false });
    doc.roundedRect(innerX, ry + 21, innerW, 3, 1.5).fill(C.tray);
    if (row.percentage > 0) {
      const barW = Math.max(2, (innerW * Math.min(100, row.percentage)) / 100);
      doc.roundedRect(innerX, ry + 21, barW, 3, 1.5).fill(C.primary);
    }
  });

  // Panel menu terlaris
  const rightX = left + colW + colGap;
  drawPanel(rightX, y, colW, cardH, 'Menu Terlaris', '5 menu dengan penjualan terbanyak');
  if (topMenus.length === 0) {
    doc
      .font('InterRegular')
      .fontSize(8.5)
      .fillColor(C.variant)
      .text('Belum ada menu terjual pada bulan ini.', rightX + 14, y + 62, { width: colW - 28, align: 'center' });
  } else {
    topMenus.forEach((menu, index) => {
      const ry = y + 47 + index * 20;
      const innerX = rightX + 14;
      const innerW = colW - 28;
      // peringkat
      doc.circle(innerX + 8, ry + 6.5, 8).fill(index === 0 ? C.primary : C.tray);
      doc
        .font('InterSemi')
        .fontSize(7.5)
        .fillColor(index === 0 ? C.onPrimary : C.variant)
        .text(String(index + 1), innerX, ry + 3, { width: 16, align: 'center', lineBreak: false });
      doc
        .font('InterMedium')
        .fontSize(8.5)
        .fillColor(C.onSurface)
        .text(fitText(doc, menu.name, 'InterMedium', 8.5, innerW - 16 - 92), innerX + 22, ry + 0.5, { lineBreak: false });
      doc
        .font('InterRegular')
        .fontSize(7)
        .fillColor(C.variant)
        .text(`${formatNumber(menu.quantity)} terjual`, innerX + 22, ry + 10.5, { lineBreak: false });
      doc
        .font('InterSemi')
        .fontSize(8.5)
        .fillColor(C.onSurface)
        .text(rupiah(menu.revenue), innerX, ry + 3, { width: innerW, align: 'right', lineBreak: false });
    });
  }

  /* ----------------------------- tabel transaksi --------------------------- */

  y += cardH + 22;
  doc.font('FigtreeSemi').fontSize(13).fillColor(C.onSurface).text('Rincian Transaksi', left, y, { lineBreak: false });
  doc
    .font('InterRegular')
    .fontSize(8.5)
    .fillColor(C.variant)
    .text(`${formatNumber(totals.transactions)} transaksi pada ${report.label}`, left, y + 17, { lineBreak: false });
  y += 36;

  const HEAD_H = 24;
  const ROW_H = 18;
  const CONT_TOP = 52;

  const colX = {
    invoice: left + 12,
    waktu: left + 108,
    metode: left + 196,
    item: left + 258,
  };
  const totalW = 110;
  const totalX = left + contentWidth - 12 - totalW;

  const drawTableHead = (ty) => {
    doc.roundedRect(left, ty, contentWidth, HEAD_H, 6).fill(C.tray);
    doc.font('InterMedium').fontSize(7.2).fillColor(C.variant);
    doc.text('INVOICE', colX.invoice, ty + 8.5, { lineBreak: false, characterSpacing: 0.5 });
    doc.text('WAKTU', colX.waktu, ty + 8.5, { lineBreak: false, characterSpacing: 0.5 });
    doc.text('METODE', colX.metode, ty + 8.5, { lineBreak: false, characterSpacing: 0.5 });
    doc.text('ITEM', colX.item, ty + 8.5, { lineBreak: false, characterSpacing: 0.5 });
    doc.text('TOTAL', totalX, ty + 8.5, { width: totalW, align: 'right', lineBreak: false, characterSpacing: 0.5 });
  };

  drawTableHead(y);
  y += HEAD_H;

  if (transactions.length === 0) {
    doc
      .font('InterRegular')
      .fontSize(8.5)
      .fillColor(C.variant)
      .text('Belum ada transaksi pada bulan ini.', left, y + 16, { width: contentWidth, align: 'center' });
  } else {
    // Bagi baris per halaman lebih dahulu supaya halaman terakhir tidak
    // berisi sisa 1–3 baris saja dan tidak ada baris yang terpotong.
    const firstRowsTop = y;
    const contRowsTop = CONT_TOP + HEAD_H;
    const firstCap = Math.max(1, Math.floor((bottomLimit - firstRowsTop) / ROW_H));
    const contCap = Math.max(1, Math.floor((bottomLimit - contRowsTop) / ROW_H));
    const pageRows = [];
    let remaining = transactions.length;
    const firstTake = Math.min(firstCap, remaining);
    pageRows.push(firstTake);
    remaining -= firstTake;
    while (remaining > 0) {
      const take = Math.min(contCap, remaining);
      pageRows.push(take);
      remaining -= take;
    }
    if (pageRows.length >= 2) {
      const lastIdx = pageRows.length - 1;
      const lastCount = pageRows[lastIdx];
      const prevCount = pageRows[lastIdx - 1];
      if (lastCount < 6 && prevCount >= 8) {
        const total = prevCount + lastCount;
        const balancedLast = Math.min(contCap, Math.ceil(total / 2));
        const balancedPrev = total - balancedLast;
        if (balancedPrev >= 1 && balancedLast <= contCap) {
          pageRows[lastIdx - 1] = balancedPrev;
          pageRows[lastIdx] = balancedLast;
        }
      }
    }

    let pageIndex = 0;
    let rowsOnPage = 0;

    for (const transaction of transactions) {
      if (rowsOnPage >= pageRows[pageIndex]) {
        pageIndex += 1;
        doc.addPage();
        y = CONT_TOP;
        drawTableHead(y);
        y += HEAD_H;
        rowsOnPage = 0;
      }
      const { date, time } = formatDateTime(transaction.created_at);
      const itemCount = (transaction.items || []).reduce((sum, item) => sum + item.quantity, 0);

      doc.font('InterMedium').fontSize(7.8).fillColor(C.onSurface).text(transaction.invoice, colX.invoice, y + 5, { lineBreak: false });

      doc.font('InterRegular').fontSize(7.8);
      const dateWidth = doc.widthOfString(date);
      doc.fillColor(C.onSurface).text(date, colX.waktu, y + 5, { lineBreak: false });
      doc.fillColor(C.variant).text(`· ${time}`, colX.waktu + dateWidth + 4, y + 5, { lineBreak: false });

      doc.font('InterRegular').fontSize(7.8).fillColor(C.onSurface).text(transaction.payment_method, colX.metode, y + 5, { lineBreak: false });
      doc.font('InterRegular').fontSize(7.8).fillColor(C.onSurface).text(`${itemCount} item`, colX.item, y + 5, { lineBreak: false });
      doc
        .font('InterSemi')
        .fontSize(7.8)
        .fillColor(C.onSurface)
        .text(rupiah(transaction.total), totalX, y + 5, { width: totalW, align: 'right', lineBreak: false });

      y += ROW_H;
      rowsOnPage += 1;
      doc.moveTo(left, y);
      doc.lineTo(left + contentWidth, y);
      doc.lineWidth(0.5);
      doc.strokeColor(C.hairline);
      doc.stroke();
    }
  }

  /* --------------------------------- footer --------------------------------- */

  const range = doc.bufferedPageRange();
  const totalPages = range.count;
  for (let i = 0; i < totalPages; i += 1) {
    doc.switchToPage(range.start + i);
    // Footer sengaja diletakkan di bawah margin bawah; cegah PDFKit menambah halaman baru.
    doc.page.margins.bottom = 0;
    const footerY = pageHeight - 34;
    doc.moveTo(left, footerY - 8);
    doc.lineTo(left + contentWidth, footerY - 8);
    doc.lineWidth(0.5);
    doc.strokeColor(C.hairline);
    doc.stroke();
    doc
      .font('InterRegular')
      .fontSize(7)
      .fillColor(C.variant)
      .text(`paylo · Laporan Keuangan Bulanan · ${report.label}`, left, footerY, { lineBreak: false });
    doc
      .font('InterRegular')
      .fontSize(7)
      .fillColor(C.variant)
      .text(`Halaman ${i + 1} dari ${totalPages}`, left, footerY, { width: contentWidth, align: 'right', lineBreak: false });
  }
}
