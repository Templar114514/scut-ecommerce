/**
 * 商品与购物车路由：首页、商品列表/搜索、商品详情、购物车、结算下单
 */
const express = require('express');
const { db, helpers } = require('../db');
const { requireLogin } = require('../middleware/auth');
const { sendMail, orderMailTemplate } = require('../services/mailer');
const { createOrder } = require('../services/order');

const router = express.Router();

/** 首页：分类导航 + 热销商品 */
router.get('/', (req, res) => {
  const hot = db.prepare('SELECT * FROM products WHERE on_sale = 1 ORDER BY sales_count DESC, id DESC LIMIT 8').all();
  const newest = db.prepare('SELECT * FROM products WHERE on_sale = 1 ORDER BY created_at DESC, id DESC LIMIT 8').all();
  res.render('home', { title: '首页', hot, newest, categories: helpers.categories() });
});

/** 商品列表：支持关键字搜索、分类筛选、排序、分页 */
router.get('/products', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const perPage = 9;
  const keyword = (req.query.q || '').trim();
  const category = (req.query.category || '').trim();
  const sort = req.query.sort || 'default';

  const { list, total } = helpers.listProducts({
    keyword,
    category,
    sort,
    limit: perPage,
    offset: (page - 1) * perPage
  });

  res.render('product-list', {
    title: keyword ? `搜索：${keyword}` : '全部商品',
    products: list,
    categories: helpers.categories(),
    keyword,
    category,
    sort,
    page,
    totalPages: Math.max(1, Math.ceil(total / perPage)),
    total
  });
});

/** 商品详情：同时记录浏览日志（顾客行为日志） */
router.get('/products/:id', (req, res) => {
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!product) {
    return res.status(404).render('error', { title: '商品不存在', message: '该商品可能已下架或被删除。' });
  }

  // 记录浏览日志：登录用户记录用户 id，未登录用户记录为游客
  db.prepare('INSERT INTO view_logs (user_id, product_id) VALUES (?, ?)').run(req.user ? req.user.id : null, product.id);

  const related = db.prepare('SELECT * FROM products WHERE category = ? AND id != ? AND on_sale = 1 LIMIT 4')
    .all(product.category, product.id);

  res.render('product-detail', { title: product.name, product, related });
});

/** 加入购物车 */
router.post('/cart/add', requireLogin, (req, res) => {
  const productId = Number(req.body.product_id);
  const quantity = Math.max(1, parseInt(req.body.quantity || '1', 10));

  const product = db.prepare('SELECT * FROM products WHERE id = ? AND on_sale = 1').get(productId);
  if (!product) return res.redirect('/products');

  // 已存在则累加数量
  const exist = db.prepare('SELECT * FROM cart_items WHERE user_id = ? AND product_id = ?')
    .get(req.user.id, productId);
  if (exist) {
    db.prepare('UPDATE cart_items SET quantity = quantity + ? WHERE id = ?').run(quantity, exist.id);
  } else {
    db.prepare('INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)')
      .run(req.user.id, productId, quantity);
  }

  res.redirect('/cart');
});

/** 修改购物车数量 */
router.post('/cart/update', requireLogin, (req, res) => {
  const id = Number(req.body.id);
  const quantity = parseInt(req.body.quantity, 10);
  const item = db.prepare('SELECT * FROM cart_items WHERE id = ? AND user_id = ?').get(id, req.user.id);
  if (item) {
    if (!quantity || quantity < 1) {
      db.prepare('DELETE FROM cart_items WHERE id = ?').run(id);
    } else {
      db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(quantity, id);
    }
  }
  res.redirect('/cart');
});

/** 删除购物车条目 */
router.post('/cart/remove', requireLogin, (req, res) => {
  db.prepare('DELETE FROM cart_items WHERE id = ? AND user_id = ?').run(Number(req.body.id), req.user.id);
  res.redirect('/cart');
});

/** 购物车页面 */
router.get('/cart', requireLogin, (req, res) => {
  const items = db.prepare(`
    SELECT c.id, c.quantity, p.id AS product_id, p.name, p.price, p.stock, p.image
    FROM cart_items c JOIN products p ON p.id = c.product_id
    WHERE c.user_id = ? ORDER BY c.id DESC`).all(req.user.id);

  const total = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  res.render('cart', { title: '我的购物车', items, total });
});

/** 结算页：填写收货信息并确认订单 */
router.get('/checkout', requireLogin, (req, res) => {
  const items = db.prepare(`
    SELECT c.id, c.quantity, p.id AS product_id, p.name, p.price, p.stock, p.image
    FROM cart_items c JOIN products p ON p.id = c.product_id
    WHERE c.user_id = ? ORDER BY c.id DESC`).all(req.user.id);

  if (!items.length) return res.redirect('/cart');

  const total = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  res.render('checkout', { title: '订单结算', items, total, error: null, form: req.user });
});

/** 提交订单：事务扣库存、写订单/明细/购买日志、清空购物车、发送确认邮件 */
router.post('/checkout', requireLogin, async (req, res) => {
  const { receiver, phone, address, payment_method } = req.body;

  if (!receiver || !phone || !address) {
    const items = db.prepare(`
      SELECT c.id, c.quantity, p.id AS product_id, p.name, p.price, p.stock, p.image
      FROM cart_items c JOIN products p ON p.id = c.product_id
      WHERE c.user_id = ? ORDER BY c.id DESC`).all(req.user.id);
    const total = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
    return res.render('checkout', {
      title: '订单结算',
      items,
      total,
      error: '收货人、电话与地址均为必填项',
      form: req.body
    });
  }

  const result = createOrder({
    user: req.user,
    receiver,
    phone,
    address,
    paymentMethod: payment_method || '货到付款'
  });

  if (!result.ok) {
    const items = db.prepare(`
      SELECT c.id, c.quantity, p.id AS product_id, p.name, p.price, p.stock, p.image
      FROM cart_items c JOIN products p ON p.id = c.product_id
      WHERE c.user_id = ? ORDER BY c.id DESC`).all(req.user.id);
    const total = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
    return res.render('checkout', {
      title: '订单结算',
      items,
      total,
      error: result.message,
      form: req.body
    });
  }

  // 下单成功后发送确认邮件（不影响下单流程，失败仅记录日志）
  try {
    await sendMail(
      req.user.email,
      `【订单确认】您的订单 ${result.order.order_no} 已提交`,
      orderMailTemplate({
        order: result.order,
        user: req.user,
        items: result.items,
        title: '订单提交成功',
        lines: [
          '感谢您在 <b>' + require('../config').siteName + '</b> 选购，您的订单已生成并完成付款确认。',
          '我们将在 1 个工作日内为您发货，请保持电话畅通。'
        ]
      })
    );
  } catch (e) {
    console.error('[shop] 确认邮件发送异常:', e.message);
  }

  res.render('order-success', { title: '下单成功', order: result.order, items: result.items, user: req.user });
});

module.exports = router;
