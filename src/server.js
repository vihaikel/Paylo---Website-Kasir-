import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { pool, initDatabase, withTransaction } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const CATEGORIES = ['Makanan', 'Minuman'];
const PAYMENT_METHODS = ['Tunai', 'QRIS', 'Debit/Kartu', 'E-Wallet'];
const MAX_PRICE = 1_000_000_000;
const MAX_QTY = 9999;

// Gambar menu disimpan sebagai file di public/uploads/menus dan URL-nya di database.
const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads', 'menus');
const UPLOAD_URL_PREFIX = '/uploads/menus/';
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const IMAGE_EXTENSIONS = { png: 'png', jpeg: 'jpg', webp: 'webp' };

app.disable('x-powered-by');
app.use(express.json({ limit: '8mb' }));

/* ---------------------------------- helpers --------------------------------- */

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

const pad2 = (value) => String(value).padStart(2, '0');

function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function isValidDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isValidMonth(value) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(value || ''));
  if (!match) return false;
  const month = Number(match[2]);
  return month >= 1 && month <= 12;
}

function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw httpError(400, 'ID tidak valid.');
  return id;
}

function parseMenuInput(body, { partial = false } = {}) {
  const input = body && typeof body === 'object' ? body : {};
  const result = {};

  if (input.name !== undefined || !partial) {
    const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
    if (!name) throw httpError(400, 'Nama menu wajib diisi.');
    if (name.length > 80) throw httpError(400, 'Nama menu maksimal 80 karakter.');
    result.name = name;
  }

  if (input.category !== undefined || !partial) {
    if (!CATEGORIES.includes(input.category)) {
      throw httpError(400, 'Kategori harus Makanan atau Minuman.');
    }
    result.category = input.category;
  }

  if (input.price !== undefined || !partial) {
    const price = input.price;
    if (!Number.isInteger(price) || price <= 0) {
      throw httpError(400, 'Harga harus berupa angka bulat lebih dari 0.');
    }
    if (price > MAX_PRICE) throw httpError(400, 'Harga terlalu besar.');
    result.price = price;
  }

  if (input.is_available !== undefined) {
    if (typeof input.is_available !== 'boolean') {
      throw httpError(400, 'Status ketersediaan tidak valid.');
    }
    result.is_available = input.is_available;
  } else if (!partial) {
    result.is_available = true;
  }

  return result;
}

const MENU_COLUMNS = 'id, name, category, price, is_available, image_url';

/* ------------------------------ gambar menu ------------------------------- */

function hasImageSignature(buffer, ext) {
  if (ext === 'png') {
    return (
      buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    );
  }
  if (ext === 'jpg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === 'webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

/** Simpan data URL gambar ke folder upload; mengembalikan URL publiknya. */
async function saveMenuImage(image) {
  if (typeof image !== 'string') throw httpError(400, 'Format gambar tidak valid.');
  const match = IMAGE_DATA_URL_RE.exec(image.trim());
  if (!match) throw httpError(400, 'Gambar harus berformat JPG, PNG, atau WebP.');

  const ext = IMAGE_EXTENSIONS[match[1]];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) throw httpError(400, 'File gambar kosong.');
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw httpError(400, 'Ukuran gambar terlalu besar (maksimal 3 MB).');
  }
  if (!hasImageSignature(buffer, ext)) {
    throw httpError(400, 'Isi file gambar tidak valid.');
  }

  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const filename = `menu-${randomUUID()}.${ext}`;
  await fs.writeFile(path.join(UPLOAD_DIR, filename), buffer);
  return `${UPLOAD_URL_PREFIX}${filename}`;
}

/** Hapus file gambar lama; kegagalan hapus tidak menggagalkan permintaan. */
async function deleteMenuImage(imageUrl) {
  if (typeof imageUrl !== 'string' || !imageUrl.startsWith(UPLOAD_URL_PREFIX)) return;
  const filename = imageUrl.slice(UPLOAD_URL_PREFIX.length);
  if (!filename || filename !== path.basename(filename)) return;
  try {
    await fs.unlink(path.join(UPLOAD_DIR, filename));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.warn('[gambar] Gagal menghapus file lama:', error.message);
    }
  }
}

async function fetchMenus({ onlyAvailable = false } = {}) {
  const { rows } = await pool.query(
    `SELECT ${MENU_COLUMNS} FROM menus
     ${onlyAvailable ? 'WHERE is_available = TRUE' : ''}
     ORDER BY CASE category WHEN 'Makanan' THEN 1 ELSE 2 END, id`
  );
  return rows;
}

/* ----------------------------------- API ----------------------------------- */

app.get('/api/health', async (req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok' });
});

/* ---------- Menus ---------- */

app.get('/api/menus', async (req, res) => {
  const onlyAvailable = req.query.available === 'true' || req.query.available === '1';
  res.json({ menus: await fetchMenus({ onlyAvailable }) });
});

app.post('/api/menus', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const data = parseMenuInput(body);
  const imageUrl =
    body.image !== undefined && body.image !== null && body.image !== ''
      ? await saveMenuImage(body.image)
      : null;

  try {
    const { rows } = await pool.query(
      `INSERT INTO menus (name, category, price, is_available, image_url)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${MENU_COLUMNS}`,
      [data.name, data.category, data.price, data.is_available, imageUrl]
    );
    res.status(201).json({ menu: rows[0] });
  } catch (error) {
    if (imageUrl) await deleteMenuImage(imageUrl);
    throw error;
  }
});

app.put('/api/menus/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const data = parseMenuInput(body);

  const { rows: existingRows } = await pool.query(
    `SELECT ${MENU_COLUMNS} FROM menus WHERE id = $1`,
    [id]
  );
  const existing = existingRows[0];
  if (!existing) throw httpError(404, 'Menu tidak ditemukan.');

  // `image` berisi gambar baru (data URL); `remove_image: true` menghapus gambar
  // tanpa menggantinya; bila keduanya tidak dikirim, gambar lama dipertahankan.
  const hasNewImage = body.image !== undefined && body.image !== null && body.image !== '';
  const savedImageUrl = hasNewImage ? await saveMenuImage(body.image) : null;
  const nextImageUrl = savedImageUrl ?? (body.remove_image === true ? null : existing.image_url);

  let updated;
  try {
    const { rows } = await pool.query(
      `UPDATE menus
       SET name = $1, category = $2, price = $3, is_available = $4, image_url = $5,
           updated_at = LOCALTIMESTAMP
       WHERE id = $6
       RETURNING ${MENU_COLUMNS}`,
      [data.name, data.category, data.price, data.is_available, nextImageUrl, id]
    );
    if (rows.length === 0) throw httpError(404, 'Menu tidak ditemukan.');
    updated = rows[0];
  } catch (error) {
    if (savedImageUrl) await deleteMenuImage(savedImageUrl);
    throw error;
  }

  if (existing.image_url && existing.image_url !== nextImageUrl) {
    await deleteMenuImage(existing.image_url);
  }
  res.json({ menu: updated });
});

app.delete('/api/menus/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const { rows } = await pool.query('DELETE FROM menus WHERE id = $1 RETURNING image_url', [id]);
  if (rows.length === 0) throw httpError(404, 'Menu tidak ditemukan.');
  if (rows[0].image_url) await deleteMenuImage(rows[0].image_url);
  res.json({ success: true });
});

/* ---------- Transaksi ---------- */

const TRANSACTION_SELECT = `
  SELECT
    t.id,
    t.invoice,
    to_char(t.created_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS created_at,
    t.payment_method,
    t.total,
    t.cash_received,
    t.change,
    t.item_count,
    COALESCE(
      json_agg(
        json_build_object(
          'menu_id', ti.menu_id,
          'name', ti.menu_name,
          'category', ti.category,
          'price', ti.price,
          'quantity', ti.quantity,
          'subtotal', ti.subtotal
        ) ORDER BY ti.id
      ) FILTER (WHERE ti.id IS NOT NULL),
      '[]'
    ) AS items
  FROM transactions t
  LEFT JOIN transaction_items ti ON ti.transaction_id = t.id
`;

async function getTransactionsBetween(start, end, limit = 500) {
  const { rows } = await pool.query(
    `${TRANSACTION_SELECT}
     WHERE t.created_at >= $1::timestamp AND t.created_at < $2::timestamp
     GROUP BY t.id
     ORDER BY t.created_at DESC, t.id DESC
     LIMIT $3`,
    [start, end, limit]
  );
  return rows;
}

async function getDailySummary(date) {
  const { rows } = await pool.query(
    `SELECT
       COALESCE(SUM(total), 0)::int AS revenue,
       COUNT(*)::int AS transactions,
       COALESCE(SUM(item_count), 0)::int AS items_sold
     FROM transactions
     WHERE created_at >= $1::timestamp AND created_at < ($1::date + INTERVAL '1 day')`,
    [date]
  );
  return rows[0];
}

app.get('/api/dashboard/today', async (req, res) => {
  const date = localToday();
  res.json({ date, summary: await getDailySummary(date) });
});

app.get('/api/transactions', async (req, res) => {
  const date = req.query.date ? String(req.query.date) : localToday();
  if (!isValidDate(date)) throw httpError(400, 'Format tanggal tidak valid (gunakan YYYY-MM-DD).');

  let limit = Number(req.query.limit) || 200;
  if (!Number.isInteger(limit) || limit < 1) limit = 200;
  limit = Math.min(limit, 500);

  const start = `${date} 00:00:00`;
  const endDate = new Date(`${date}T00:00:00`);
  endDate.setDate(endDate.getDate() + 1);
  const end = `${endDate.getFullYear()}-${pad2(endDate.getMonth() + 1)}-${pad2(endDate.getDate())} 00:00:00`;

  const [summary, transactions] = await Promise.all([
    getDailySummary(date),
    getTransactionsBetween(start, end, limit),
  ]);

  res.json({ date, summary, transactions });
});

app.post('/api/transactions', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const { items, payment_method: paymentMethod } = body;

  if (!Array.isArray(items) || items.length === 0) {
    throw httpError(400, 'Pesanan masih kosong.');
  }
  if (items.length > 200) throw httpError(400, 'Jumlah item pesanan terlalu banyak.');

  // Gabungkan menu yang sama dan validasi bentuk data.
  const quantityByMenu = new Map();
  for (const item of items) {
    if (!item || typeof item !== 'object') throw httpError(400, 'Item pesanan tidak valid.');
    const menuId = Number(item.menu_id);
    const quantity = Number(item.quantity);
    if (!Number.isInteger(menuId) || menuId <= 0) throw httpError(400, 'Menu pada pesanan tidak valid.');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY) {
      throw httpError(400, 'Jumlah item harus berupa angka bulat minimal 1.');
    }
    quantityByMenu.set(menuId, (quantityByMenu.get(menuId) || 0) + quantity);
  }

  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    throw httpError(400, 'Metode pembayaran tidak valid.');
  }

  const menuIds = [...quantityByMenu.keys()];
  let cashReceived = null;
  if (paymentMethod === 'Tunai') {
    cashReceived = Number(body.cash_received);
    if (!Number.isInteger(cashReceived) || cashReceived < 0) {
      throw httpError(400, 'Uang diterima harus berupa angka bulat.');
    }
  }

  const result = await withTransaction(async (client) => {
    const { rows: menus } = await client.query(
      'SELECT id, name, category, price, is_available FROM menus WHERE id = ANY($1::int[])',
      [menuIds]
    );
    const menuById = new Map(menus.map((menu) => [menu.id, menu]));

    const lineItems = [];
    let total = 0;
    let itemCount = 0;

    for (const menuId of menuIds) {
      const menu = menuById.get(menuId);
      if (!menu) throw httpError(400, 'Ada menu yang sudah tidak tersedia. Muat ulang halaman.');
      if (!menu.is_available) {
        throw httpError(400, `Menu "${menu.name}" sedang habis. Hapus dari pesanan terlebih dahulu.`);
      }
      const quantity = quantityByMenu.get(menuId);
      const subtotal = menu.price * quantity;
      if (!Number.isSafeInteger(subtotal) || subtotal > 2_000_000_000) {
        throw httpError(400, 'Total pesanan terlalu besar.');
      }
      total += subtotal;
      itemCount += quantity;
      lineItems.push({ menu_id: menu.id, name: menu.name, category: menu.category, price: menu.price, quantity, subtotal });
    }

    let change = null;
    if (paymentMethod === 'Tunai') {
      if (cashReceived < total) {
        throw httpError(400, 'Uang diterima kurang dari total tagihan.');
      }
      change = cashReceived - total;
    }

    // Serialisasi pembuatan nomor invoice harian.
    await client.query('SELECT pg_advisory_xact_lock($1)', [20261230]);

    const { rows: clock } = await client.query(
      `SELECT to_char(LOCALTIMESTAMP, 'YYYYMMDD') AS ymd`
    );
    const prefix = `INV-${clock[0].ymd}-`;
    const { rows: seqRows } = await client.query(
      `SELECT COALESCE(MAX(split_part(invoice, '-', 3)::int), 0)::int AS last_seq
       FROM transactions WHERE invoice LIKE $1`,
      [`${prefix}%`]
    );
    const invoice = `${prefix}${String(seqRows[0].last_seq + 1).padStart(4, '0')}`;

    const { rows: inserted } = await client.query(
      `INSERT INTO transactions (invoice, payment_method, total, cash_received, change, item_count)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, invoice, to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS created_at,
                 payment_method, total, cash_received, change, item_count`,
      [invoice, paymentMethod, total, cashReceived, change, itemCount]
    );
    const transaction = inserted[0];

    for (const item of lineItems) {
      await client.query(
        `INSERT INTO transaction_items (transaction_id, menu_id, menu_name, category, price, quantity, subtotal)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [transaction.id, item.menu_id, item.name, item.category, item.price, item.quantity, item.subtotal]
      );
    }

    return { ...transaction, items: lineItems };
  });

  res.status(201).json({ transaction: result });
});

/* ---------- Laporan bulanan ---------- */

app.get('/api/reports/monthly', async (req, res) => {
  const month = req.query.month ? String(req.query.month) : localToday().slice(0, 7);
  if (!isValidMonth(month)) throw httpError(400, 'Format bulan tidak valid (gunakan YYYY-MM).');

  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthNumber = Number(monthStr);
  const start = `${month}-01 00:00:00`;
  const nextMonthNumber = monthNumber === 12 ? 1 : monthNumber + 1;
  const nextYear = monthNumber === 12 ? year + 1 : year;
  const end = `${nextYear}-${pad2(nextMonthNumber)}-01 00:00:00`;
  const daysInMonth = new Date(year, monthNumber, 0).getDate();

  const [totalsResult, paymentResult, dailyResult, topMenusResult, transactions] = await Promise.all([
    pool.query(
      `SELECT
         COALESCE(SUM(total), 0)::int AS revenue,
         COUNT(*)::int AS transactions,
         COALESCE(SUM(item_count), 0)::int AS items_sold
       FROM transactions
       WHERE created_at >= $1::timestamp AND created_at < $2::timestamp`,
      [start, end]
    ),
    pool.query(
      `SELECT payment_method AS method, COUNT(*)::int AS transactions, COALESCE(SUM(total), 0)::int AS revenue
       FROM transactions
       WHERE created_at >= $1::timestamp AND created_at < $2::timestamp
       GROUP BY payment_method`,
      [start, end]
    ),
    pool.query(
      `SELECT to_char(created_at::date, 'YYYY-MM-DD') AS date,
              COALESCE(SUM(total), 0)::int AS revenue,
              COUNT(*)::int AS transactions
       FROM transactions
       WHERE created_at >= $1::timestamp AND created_at < $2::timestamp
       GROUP BY 1`,
      [start, end]
    ),
    pool.query(
      `SELECT ti.menu_name AS name, ti.category,
              SUM(ti.quantity)::int AS quantity,
              SUM(ti.subtotal)::int AS revenue
       FROM transaction_items ti
       JOIN transactions t ON t.id = ti.transaction_id
       WHERE t.created_at >= $1::timestamp AND t.created_at < $2::timestamp
       GROUP BY ti.menu_name, ti.category
       ORDER BY quantity DESC, revenue DESC, name ASC
       LIMIT 5`,
      [start, end]
    ),
    getTransactionsBetween(start, end, 1000),
  ]);

  const totalsRaw = totalsResult.rows[0];
  const totals = {
    revenue: totalsRaw.revenue,
    transactions: totalsRaw.transactions,
    items_sold: totalsRaw.items_sold,
    avg: totalsRaw.transactions > 0 ? Math.round(totalsRaw.revenue / totalsRaw.transactions) : 0,
  };

  const paymentMap = new Map(paymentResult.rows.map((row) => [row.method, row]));
  const byPayment = PAYMENT_METHODS.map((method) => {
    const row = paymentMap.get(method);
    const revenue = row ? row.revenue : 0;
    const transactionsCount = row ? row.transactions : 0;
    return {
      method,
      transactions: transactionsCount,
      revenue,
      percentage: totals.revenue > 0 ? Math.round((revenue / totals.revenue) * 1000) / 10 : 0,
    };
  });

  const dailyMap = new Map(dailyResult.rows.map((row) => [row.date, row]));
  const daily = Array.from({ length: daysInMonth }, (_, index) => {
    const date = `${month}-${pad2(index + 1)}`;
    const row = dailyMap.get(date);
    return {
      date,
      day: index + 1,
      revenue: row ? row.revenue : 0,
      transactions: row ? row.transactions : 0,
    };
  });

  res.json({
    month,
    totals,
    daily,
    by_payment: byPayment,
    top_menus: topMenusResult.rows,
    transactions,
  });
});

/* ------------------------------ Static & errors ----------------------------- */

app.use(express.static(path.join(__dirname, '..', 'public')));

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Format permintaan tidak valid.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Ukuran permintaan terlalu besar.' });
  }
  const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) {
    console.error('[server error]', err);
  }
  res.status(status).json({ error: status >= 500 ? 'Terjadi kesalahan pada server.' : err.message });
});

/* ---------------------------------- Start ---------------------------------- */

async function start() {
  try {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const info = await initDatabase();
    if (info.seeded > 0) console.log(`[db] ${info.seeded} menu contoh berhasil ditambahkan.`);
    app.listen(PORT, () => {
      console.log(`paylo kasir berjalan di http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('\n[db] Gagal terhubung ke PostgreSQL / menyiapkan tabel.');
    console.error('     Periksa konfigurasi di file .env lalu pastikan PostgreSQL sudah berjalan.');
    console.error('     Detail:', error.message, '\n');
    process.exit(1);
  }
}

start();
