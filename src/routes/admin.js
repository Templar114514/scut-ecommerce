/**
 * 销售后台路由：商品目录管理、订单管理、销售统计报表、客户管理、浏览/购买日志、邮件发件箱
 * 所有路由均需管理员权限（requireAdmin）。
 */
const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const { db, helpers } = require('../db');
const config = require('../config');
const { requireAdmin } = require('../middleware/auth');
const { STATUS_TEXT } = require('../services/order');
const { sendMail, orderMailTemplate } = require('../services/mailer');

const router = express.Router();

// 整个后台路由组统一加上管理员校验
router.use(requireAdmin);

/* ------------------------------------------------------------------ *
 *  上传图片处理（multer）
 * ------------------------------------------------------------------ */
const uploadDir = config.uploadDir;
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
  }
});
const upload = multer({ storage, limits: { fileSize: 2 * 1024 * 1024 } });

/* ------------------------------------------------------------------ *
 *  销售看板 / 统计报表
 * ------------------------------------------------------------------ */
router.get('/', (req, res) => {
  // —— 汇总指标 ——
  const summary = db.prepare(`
    SELECT
      (SELECT COALESCE(SUM(total), 0) FROM orders WHERE status != 'cancelled') AS total_sales,
      (SELECT COUNT(*) FROM orders WHERE status != 'cancelled')                  AS total_orders,
      (SELECT COUNT(*) FROM products)                                          AS total_products,
      (SELECT COUNT(*) FROM users WHERE role = 'customer')                     AS total_customers,
      (SELECT COUNT(*) FROM products WHERE stock = 0)                          AS out_of_stock,
      (SELECT COUNT(*) FROM orders WHERE status = 'paid')                      AS pending_ship
  `).get();

  // —— 近 12 个月销售趋势（用 strftime 归并月份）——
  const trend = db.prepare(`
    SELECT strftime('%Y-%m', created_at) AS ym,
           COUNT(*) AS orders,
           SUM(total) AS sales
    FROM orders
    WHERE status != 'cancelled' AND created_at >= date('now', 'localtime', '-11 months', 'start of month')
    GROUP BY ym ORDER BY ym`).all();

  // —— 分类销售占比（按订单明细统计）——
  const byCategory = db.prepare(`
    SELECT p.category,
           SUM(oi.quantity) AS qty,
           SUM(oi.price * oi.quantity) AS sales
    FROM order_items oi
    JOIN products p ON p.id = oi.product_id
    JOIN orders o    ON o.id = oi.order_id
    WHERE o.status != 'cancelled'
    GROUP BY p.category ORDER BY sales DESC`).all();

  // —— 热销商品 TOP 10 ——
  const topProducts = db.prepare(`
    SELECT p.id, p.name, p.category, p.price, p.sales_count, p.stock,
           SUM(oi.quantity) AS sold_qty
    FROM order_items oi
    JOIN products p ON p.id = oi.product_id
    JOIN orders o    ON o.id = oi.order_id
    WHERE o.status != 'cancelled'
    GROUP BY p.id ORDER BY sold_qty DESC LIMIT 10`).all();

  // —— 订单状态分布 ——
  const statusDist = db.prepare('SELECT status, COUNT(*) AS c FROM orders GROUP BY status').all();

  // —— 最近 10 笔订单 ——
  const recentOrders = db.prepare(`
    SELECT o.*, u.username FROM orders o JOIN users u ON u.id = o.user_id
    ORDER BY o.created_at DESC, o.id DESC LIMIT 10`).all();

  // —— 服务端计算柱状图几何数据（不依赖任何外部图表库，部署后离线可用）——
  const CW = 760, CH = 210, PAD_L = 55, PAD_R = 12, PAD_T = 16, PAD_B = 30;
  const maxSales = Math.max(1, ...trend.map((t) => t.sales));
  const slot = trend.length ? (CW - PAD_L - PAD_R) / trend.length : 0;
  const barW = Math.max(12, slot * 0.55);
  const bars = trend.map((t, i) => {
    const h = (t.sales / maxSales) * (CH - PAD_T - PAD_B);
    return {
      x: PAD_L + i * slot + (slot - barW) / 2,
      y: CH - PAD_B - h,
      w: barW,
      h,
      label: t.ym.slice(5) + '月',
      sales: Number(t.sales).toFixed(2),
      orders: t.orders
    };
  });

  // 分类占比（用于 CSS 横向条形图）
  const totalCategorySales = byCategory.reduce((s, c) => s + c.sales, 0) || 1;
  const categoryBars = byCategory.map((c) => ({
    name: c.category,
    qty: c.qty,
    sales: Number(c.sales).toFixed(2),
    percent: ((c.sales / totalCategorySales) * 100).toFixed(1)
  }));

  res.render('admin/dashboard', {
    title: '销售看板',
    summary,
    trend,
    bars,
    chart: { w: CW, h: CH, padL: PAD_L, padB: PAD_B, maxSales },
    categoryBars,
    byCategory,
    topProducts,
    statusDist,
    recentOrders,
    statusText: STATUS_TEXT
  });
});

/* ------------------------------------------------------------------ *
 *  商品目录管理
 * ------------------------------------------------------------------ */
router.get('/products', (req, res) => {
  const keyword = (req.query.q || '').trim();
  const { list, total } = helpers.listProducts({
    keyword,
    onlyOnSale: false,
    limit: 100,
    offset: 0
  });
  res.render('admin/products', { title: '商品管理', products: list, keyword, total });
});

/** 新增 / 编辑表单 */
router.get('/products/new', (req, res) => {
  res.render('admin/product-form', {
    title: '新增商品',
    product: { on_sale: 1, stock: 0, price: 0, category: '', name: '', description: '', image: '' },
    categories: helpers.categories(),
    error: null
  });
});

router.get('/products/:id/edit', (req, res) => {
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!product) return res.status(404).render('error', { title: '商品不存在', message: '没有找到该商品。' });
  res.render('admin/product-form', { title: '编辑商品', product, categories: helpers.categories(), error: null });
});

/** 保存商品（新增或更新） */
router.post('/products/save', upload.single('image_file'), (req, res) => {
  const id = Number(req.body.id || 0);
  const { name, category, price, stock, description, on_sale } = req.body;

  const fail = (msg) =>
    res.render('admin/product-form', {
      title: id ? '编辑商品' : '新增商品',
      product: { ...req.body, id },
      categories: helpers.categories(),
      error: msg
    });

  if (!name || !category) return fail('商品名称和分类均为必填项');
  if (isNaN(Number(price)) || Number(price) < 0) return fail('价格必须是非负数字');
  if (isNaN(Number(stock)) || Number(stock) < 0) return fail('库存必须是非负整数');

  // 图片：优先使用上传的文件，否则使用表单填写的相对路径或图片网址
  let image = (req.body.image || '').trim();
  if (req.file) image = `/uploads/${req.file.filename}`;

  // 表单提交的是字符串 '1' / '0'，注意不能直接用真值判断
  const saleFlag = on_sale === '1' || on_sale === 'true' || on_sale === 'on' ? 1 : 0;

  if (id) {
    db.prepare(`
      UPDATE products SET name = ?, category = ?, price = ?, stock = ?,
        description = ?, image = ?, on_sale = ?, updated_at = datetime('now','localtime')
      WHERE id = ?`)
      .run(name, category, Number(price), Number(stock), description || '', image, saleFlag, id);
  } else {
    db.prepare(`
      INSERT INTO products (name, category, price, stock, description, image, on_sale)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(name, category, Number(price), Number(stock), description || '', image, saleFlag);
  }

  res.redirect('/admin/products');
});

/** 删除商品 */
router.post('/products/:id/delete', (req, res) => {
  const id = Number(req.params.id);
  // 先删除外键关联的明细，避免触发外键约束错误；
  // 历史订单的金额不受影响（订单总价的快照保存在 orders.total 中）
  db.prepare('DELETE FROM order_items WHERE product_id = ?').run(id);
  db.prepare('DELETE FROM cart_items WHERE product_id = ?').run(id);
  db.prepare('DELETE FROM view_logs WHERE product_id = ?').run(id);
  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  res.redirect('/admin/products');
});

/* ------------------------------------------------------------------ *
 *  订单管理
 * ------------------------------------------------------------------ */
router.get('/orders', (req, res) => {
  const status = req.query.status || '';
  const where = [];
  const params = [];
  if (status && STATUS_TEXT[status]) {
    where.push('o.status = ?');
    params.push(status);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const orders = db.prepare(`
    SELECT o.*, u.username, u.email,
           (SELECT SUM(quantity) FROM order_items WHERE order_id = o.id) AS item_count
    FROM orders o JOIN users u ON u.id = o.user_id
    ${whereSql} ORDER BY o.created_at DESC, o.id DESC LIMIT 200`).all(params);

  const statusDist = db.prepare('SELECT status, COUNT(*) AS c FROM orders GROUP BY status').all();
  res.render('admin/orders', { title: '订单管理', orders, status, statusText: STATUS_TEXT, statusDist });
});

/** 订单详情 */
router.get('/orders/:id', (req, res) => {
  const order = db.prepare('SELECT o.*, u.username, u.email FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?')
    .get(req.params.id);
  if (!order) return res.status(404).render('error', { title: '订单不存在', message: '没有找到该订单。' });
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
  res.render('admin/order-detail', { title: `订单 ${order.order_no}`, order, items, statusText: STATUS_TEXT });
});

/** 修改订单状态（发货 / 取消） */
router.post('/orders/:id/status', async (req, res) => {
  const order = db.prepare('SELECT o.*, u.username, u.email FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?')
    .get(req.params.id);
  if (!order) return res.status(404).render('error', { title: '订单不存在', message: '没有找到该订单。' });

  const target = req.body.status;
  if (!STATUS_TEXT[target]) return res.redirect(`/admin/orders/${order.id}`);

  db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(target, order.id);

  // 发货时通知顾客
  if (target === 'shipped') {
    try {
      const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
      await sendMail(
        order.email,
        `【订单发货】订单 ${order.order_no} 已发货`,
        orderMailTemplate({
          order,
          user: { username: order.username },
          items,
          title: '您的订单已发货',
          lines: ['您购买的商品已经发货，请注意查收！']
        })
      );
    } catch (e) {
      console.error('[admin] 发货邮件异常:', e.message);
    }
  }

  res.redirect(req.body.back || `/admin/orders/${order.id}`);
});

/* ------------------------------------------------------------------ *
 *  客户管理
 * ------------------------------------------------------------------ */
router.get('/customers', (req, res) => {
  const keyword = (req.query.q || '').trim();
  const where = ["u.role = 'customer'"];
  const params = [];
  if (keyword) {
    where.push('(u.username LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)');
    const kw = `%${keyword}%`;
    params.push(kw, kw, kw);
  }

  const customers = db.prepare(`
    SELECT u.id, u.username, u.email, u.phone, u.address, u.created_at,
           COUNT(DISTINCT o.id) AS order_count,
           COALESCE(SUM(CASE WHEN o.status != 'cancelled' THEN o.total ELSE 0 END), 0) AS total_spent,
           (SELECT COUNT(*) FROM view_logs v WHERE v.user_id = u.id) AS view_count
    FROM users u
    LEFT JOIN orders o ON o.user_id = u.id
    WHERE ${where.join(' AND ')}
    GROUP BY u.id ORDER BY total_spent DESC`).all(params);

  res.render('admin/customers', { title: '客户管理', customers, keyword });
});

/** 客户详情：基本资料 + 浏览日志 + 购买日志 */
router.get('/customers/:id', (req, res) => {
  const customer = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'customer'").get(req.params.id);
  if (!customer) return res.status(404).render('error', { title: '客户不存在', message: '没有找到该客户。' });

  const viewLogs = db.prepare(`
    SELECT v.viewed_at, p.name, p.id AS product_id FROM view_logs v
    JOIN products p ON p.id = v.product_id
    WHERE v.user_id = ? ORDER BY v.viewed_at DESC, v.id DESC LIMIT 100`).all(customer.id);

  const purchaseLogs = db.prepare(`
    SELECT * FROM purchase_logs WHERE user_id = ? ORDER BY purchased_at DESC, id DESC LIMIT 100`).all(customer.id);

  const orders = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC').all(customer.id);

  res.render('admin/customer-detail', {
    title: `客户 ${customer.username}`,
    customer,
    viewLogs,
    purchaseLogs,
    orders,
    statusText: STATUS_TEXT
  });
});

/* ------------------------------------------------------------------ *
 *  浏览 / 购买日志
 * ------------------------------------------------------------------ */
router.get('/logs', (req, res) => {
  const type = req.query.type === 'purchase' ? 'purchase' : 'view';

  const viewLogs = db.prepare(`
    SELECT v.id, v.viewed_at, v.user_id, u.username, p.name AS product_name, p.id AS product_id
    FROM view_logs v
    LEFT JOIN users u ON u.id = v.user_id
    JOIN products p ON p.id = v.product_id
    ORDER BY v.viewed_at DESC, v.id DESC LIMIT 200`).all();

  const purchaseLogs = db.prepare(`
    SELECT l.id, l.purchased_at, l.user_id, u.username, l.product_name, l.quantity, l.price, l.order_no
    FROM purchase_logs l
    LEFT JOIN users u ON u.id = l.user_id
    ORDER BY l.purchased_at DESC, l.id DESC LIMIT 200`).all();

  res.render('admin/logs', { title: '顾客行为日志', type, viewLogs, purchaseLogs });
});

/* ------------------------------------------------------------------ *
 *  邮件发件箱（查看系统发出的订单确认邮件）
 * ------------------------------------------------------------------ */
router.get('/mail', (req, res) => {
  const mails = db.prepare('SELECT * FROM mail_outbox ORDER BY id DESC LIMIT 100').all();
  res.render('admin/mail', { title: '邮件发件箱', mails });
});

/* ------------------------------------------------------------------ *
 *  管理员：重置顾客密码（演示用）
 * ------------------------------------------------------------------ */
router.post('/customers/:id/reset', (req, res) => {
  const id = Number(req.params.id);
  const pwd = String(req.body.password || '123456');
  const hash = bcrypt.hashSync(pwd, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ? AND role = \'customer\'').run(hash, id);
  res.redirect(`/admin/customers/${id}`);
});

module.exports = router;
