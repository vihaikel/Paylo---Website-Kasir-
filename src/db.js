import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

export const pool = new Pool({
  host: process.env.PGHOST || 'localhost',
  port: Number(process.env.PGPORT) || 5432,
  user: process.env.PGUSER || 'postgres',
  password: process.env.PGPASSWORD || '',
  database: process.env.PGDATABASE || 'db_kasir',
});

const SCHEMA = `
CREATE TABLE IF NOT EXISTS menus (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  category VARCHAR(20) NOT NULL CHECK (category IN ('Makanan', 'Minuman')),
  price INTEGER NOT NULL CHECK (price > 0),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  image_url TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT LOCALTIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT LOCALTIMESTAMP
);

ALTER TABLE menus ADD COLUMN IF NOT EXISTS image_url TEXT;

CREATE TABLE IF NOT EXISTS transactions (
  id SERIAL PRIMARY KEY,
  invoice VARCHAR(30) NOT NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT LOCALTIMESTAMP,
  payment_method VARCHAR(20) NOT NULL CHECK (payment_method IN ('Tunai', 'QRIS', 'Debit/Kartu', 'E-Wallet')),
  total INTEGER NOT NULL CHECK (total >= 0),
  cash_received INTEGER,
  change INTEGER,
  item_count INTEGER NOT NULL DEFAULT 0,
  request_id VARCHAR(64)
);

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS request_id VARCHAR(64);

CREATE TABLE IF NOT EXISTS transaction_items (
  id SERIAL PRIMARY KEY,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  menu_id INTEGER REFERENCES menus(id) ON DELETE SET NULL,
  menu_name VARCHAR(80) NOT NULL,
  category VARCHAR(20) NOT NULL,
  price INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  subtotal INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions (created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_request_id ON transactions (request_id) WHERE request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_transaction_items_transaction_id ON transaction_items (transaction_id);
`;

// Menu contoh (harga dalam Rupiah) — hanya diisi saat tabel menus masih kosong.
const SEED_MENUS = [
  // Makanan
  { name: 'Nasi Goreng Spesial', category: 'Makanan', price: 25000 },
  { name: 'Ayam Geprek Sambal Matah', category: 'Makanan', price: 22000 },
  { name: 'Mie Goreng Jawa', category: 'Makanan', price: 20000 },
  { name: 'Nasi Ayam Bakar', category: 'Makanan', price: 28000 },
  { name: 'Soto Ayam Lamongan', category: 'Makanan', price: 20000 },
  { name: 'Bakso Sapi Urat', category: 'Makanan', price: 22000 },
  { name: 'Sate Ayam 10 Tusuk', category: 'Makanan', price: 25000 },
  { name: 'Gado-Gado', category: 'Makanan', price: 18000 },
  { name: 'French Fries', category: 'Makanan', price: 15000 },
  { name: 'Roti Bakar Cokelat Keju', category: 'Makanan', price: 16000 },
  // Minuman
  { name: 'Es Teh Manis', category: 'Minuman', price: 6000 },
  { name: 'Es Jeruk Peras', category: 'Minuman', price: 10000 },
  { name: 'Air Mineral', category: 'Minuman', price: 5000 },
  { name: 'Es Kopi Susu Gula Aren', category: 'Minuman', price: 18000 },
  { name: 'Americano', category: 'Minuman', price: 15000 },
  { name: 'Cappuccino', category: 'Minuman', price: 20000 },
  { name: 'Matcha Latte', category: 'Minuman', price: 22000 },
  { name: 'Lemon Tea', category: 'Minuman', price: 12000 },
  { name: 'Es Campur', category: 'Minuman', price: 15000 },
  { name: 'Teh Tarik', category: 'Minuman', price: 14000 },
];

export async function initDatabase() {
  await pool.query(SCHEMA);

  const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM menus');
  if (rows[0].count > 0) return { seeded: 0 };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const menu of SEED_MENUS) {
      await client.query(
        'INSERT INTO menus (name, category, price) VALUES ($1, $2, $3)',
        [menu.name, menu.category, menu.price]
      );
    }
    await client.query('COMMIT');
    return { seeded: SEED_MENUS.length };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
