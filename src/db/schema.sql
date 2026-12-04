-- ============================================================
--  电子商务网站 数据库结构（SQLite）
--  建表语句由 src/db/index.js 在服务启动时自动执行
-- ============================================================

-- 用户表：顾客与销售（管理员）共用，通过 role 区分
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE,
  email         TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL DEFAULT 'customer',   -- customer | admin
  phone         TEXT    DEFAULT '',
  address       TEXT    DEFAULT '',
  created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- 商品表：销售后台可增删改查
CREATE TABLE IF NOT EXISTS products (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  category    TEXT    NOT NULL,
  price       REAL    NOT NULL CHECK (price >= 0),
  stock       INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  description TEXT    DEFAULT '',
  image       TEXT    DEFAULT '',
  on_sale     INTEGER NOT NULL DEFAULT 1,              -- 1 上架 / 0 下架
  sales_count INTEGER NOT NULL DEFAULT 0,              -- 累计销量，统计报表使用
  created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- 订单表
CREATE TABLE IF NOT EXISTS orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no       TEXT    NOT NULL UNIQUE,
  user_id        INTEGER NOT NULL,
  total          REAL    NOT NULL,
  status         TEXT    NOT NULL DEFAULT 'paid',       -- paid | shipped | completed | cancelled
  receiver       TEXT    DEFAULT '',
  phone          TEXT    DEFAULT '',
  address        TEXT    DEFAULT '',
  payment_method TEXT    DEFAULT '货到付款',
  created_at     TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  FOREIGN KEY (user_id) REFERENCES users (id)
);

-- 订单明细表
CREATE TABLE IF NOT EXISTS order_items (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id     INTEGER NOT NULL,
  product_id   INTEGER NOT NULL,
  product_name TEXT    NOT NULL,
  price        REAL    NOT NULL,
  quantity     INTEGER NOT NULL,
  FOREIGN KEY (order_id)   REFERENCES orders (id),
  FOREIGN KEY (product_id) REFERENCES products (id)
);

-- 购物车表（同一商品合并数量）
CREATE TABLE IF NOT EXISTS cart_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  quantity   INTEGER NOT NULL DEFAULT 1,
  UNIQUE (user_id, product_id),
  FOREIGN KEY (user_id)    REFERENCES users (id),
  FOREIGN KEY (product_id) REFERENCES products (id)
);

-- 浏览日志表：记录顾客浏览过哪些商品
CREATE TABLE IF NOT EXISTS view_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER,
  product_id INTEGER NOT NULL,
  viewed_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  FOREIGN KEY (product_id) REFERENCES products (id)
);

-- 购买日志表：记录顾客购买过哪些商品（与订单明细对应）
CREATE TABLE IF NOT EXISTS purchase_logs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL,
  product_id   INTEGER NOT NULL,
  product_name TEXT    NOT NULL,
  price        REAL    NOT NULL,
  quantity     INTEGER NOT NULL,
  order_no     TEXT    NOT NULL,
  purchased_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- 邮件发件箱：未配置 SMTP 时把确认邮件写入本地，便于演示与验收
CREATE TABLE IF NOT EXISTS mail_outbox (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email   TEXT NOT NULL,
  subject    TEXT,
  body       TEXT,
  status     TEXT DEFAULT 'sent',
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- 常用查询索引
CREATE INDEX IF NOT EXISTS idx_products_category ON products (category);
CREATE INDEX IF NOT EXISTS idx_orders_user      ON orders (user_id);
CREATE INDEX IF NOT EXISTS idx_order_items_oid  ON order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_view_logs_user   ON view_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_purchase_logs_u  ON purchase_logs (user_id);
