-- Idempotent: chạy lại bao nhiêu lần cũng không mất đơn hàng.
CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY, slug TEXT, name TEXT, short TEXT, detail TEXT, audience TEXT);
CREATE TABLE IF NOT EXISTS prices (id INTEGER PRIMARY KEY, product_id INTEGER, size TEXT, price INTEGER);
CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, customer_type TEXT, name TEXT, phone TEXT, product TEXT, quantity TEXT, note TEXT, status TEXT DEFAULT 'new');
CREATE INDEX IF NOT EXISTS idx_prices_product ON prices(product_id);
