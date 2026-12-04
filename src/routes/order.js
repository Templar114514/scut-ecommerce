/**
 * 订单路由（顾客视角）：我的订单列表、订单详情、确认收货
 */
const express = require('express');
const { db } = require('../db');
const { requireLogin } = require('../middleware/auth');
const { listUserOrders, getOrderItems, STATUS_TEXT } = require('../services/order');
const { sendMail, orderMailTemplate } = require('../services/mailer');

const router = express.Router();

/** 我的订单：可按状态筛选 */
router.get('/orders', requireLogin, (req, res) => {
  const status = req.query.status || '';
  const orders = listUserOrders(req.user.id, status);

  // 统计各状态订单数量，用于页签上的数字
  const counts = db.prepare(`
    SELECT status, COUNT(*) AS c FROM orders WHERE user_id = ? GROUP BY status`).all(req.user.id);
  const countMap = { all: orders.length };
  for (const c of counts) countMap[c.status] = c.c;

  res.render('orders', { title: '我的订单', orders, status, statusText: STATUS_TEXT, countMap });
});

/** 订单详情 */
router.get('/orders/:id', requireLogin, (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!order) {
    return res.status(404).render('error', { title: '订单不存在', message: '没有找到该订单，或它不属于当前账号。' });
  }
  const items = getOrderItems(order.id);
  res.render('order-detail', { title: `订单 ${order.order_no}`, order, items, statusText: STATUS_TEXT });
});

/** 确认收货：状态由 shipped 变为 completed */
router.post('/orders/:id/confirm', requireLogin, async (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);

  if (!order) {
    return res.status(404).render('error', { title: '订单不存在', message: '没有找到该订单。' });
  }
  if (order.status !== 'shipped') {
    return res.redirect(`/orders/${order.id}`);
  }

  db.prepare("UPDATE orders SET status = 'completed' WHERE id = ?").run(order.id);

  // 确认收货后发送邮件通知
  try {
    await sendMail(
      req.user.email,
      `【收货确认】订单 ${order.order_no} 已确认收货`,
      orderMailTemplate({
        order,
        user: req.user,
        items: getOrderItems(order.id),
        title: '已确认收货',
        lines: ['您已确认收货，感谢您的购买！如需售后可联系客服。']
      })
    );
  } catch (e) {
    console.error('[order] 收货确认邮件异常:', e.message);
  }

  res.redirect(`/orders/${order.id}`);
});

module.exports = router;
