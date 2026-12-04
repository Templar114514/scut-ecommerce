/**
 * 订单服务：下单、订单查询、订单状态流转等核心业务逻辑。
 * 使用 better-sqlite3 的事务接口，保证"写订单 + 扣库存 + 记日志 + 清购物车"要么全成功要么全回滚。
 */
const { db, transaction } = require('../db');

/** 生成订单号：SO + 年月日时分秒 + 4 位随机数 */
function generateOrderNo() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp =
    d.getFullYear() +
    pad(d.getMonth() + 1) +
    pad(d.getDate()) +
    pad(d.getHours()) +
    pad(d.getMinutes()) +
    pad(d.getSeconds());
  const rand = String(Math.floor(Math.random() * 9000) + 1000);
  return `SO${stamp}${rand}`;
}

/**
 * 创建订单
 * @returns {{ok: boolean, message?: string, order?: object, items?: array}}
 */
function createOrder({ user, receiver, phone, address, paymentMethod }) {
  // 读取购物车并关联商品信息
  const items = db.prepare(`
    SELECT c.id AS cart_id, c.quantity, p.id AS product_id, p.name, p.price, p.stock, p.on_sale
    FROM cart_items c JOIN products p ON p.id = c.product_id
    WHERE c.user_id = ?`).all(user.id);

  if (!items.length) return { ok: false, message: '购物车为空，无法下单' };

  // 校验库存与上架状态
  for (const it of items) {
    if (!it.on_sale) return { ok: false, message: `商品「${it.name}」已下架，请从购物车中移除` };
    if (it.stock < it.quantity) return { ok: false, message: `商品「${it.name}」库存不足（剩余 ${it.stock}）` };
  }

  const total = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const orderNo = generateOrderNo();

  // 事务：四张表的写入必须同时成功
  const createTx = transaction(() => {
    const orderInfo = db.prepare(`
      INSERT INTO orders (order_no, user_id, total, status, receiver, phone, address, payment_method)
      VALUES (?, ?, ?, 'paid', ?, ?, ?, ?)`)
      .run(orderNo, user.id, total, receiver, phone, address, paymentMethod);
    const orderId = orderInfo.lastInsertRowid;

    const insertItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, product_name, price, quantity)
      VALUES (?, ?, ?, ?, ?)`);
    const updateStock = db.prepare('UPDATE products SET stock = stock - ?, sales_count = sales_count + ? WHERE id = ?');
    const insertLog = db.prepare(`
      INSERT INTO purchase_logs (user_id, product_id, product_name, price, quantity, order_no)
      VALUES (?, ?, ?, ?, ?, ?)`);

    for (const it of items) {
      insertItem.run(orderId, it.product_id, it.name, it.price, it.quantity);
      updateStock.run(it.quantity, it.quantity, it.product_id);
      insertLog.run(user.id, it.product_id, it.name, it.price, it.quantity, orderNo);
    }

    // 下单成功后清空购物车
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);

    return orderId;
  });

  const orderId = createTx();
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  const orderItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);

  return { ok: true, order, items: orderItems };
}

/** 订单状态字典：状态 -> 中文名 */
const STATUS_TEXT = {
  paid: '已付款',
  shipped: '已发货',
  completed: '已完成',
  cancelled: '已取消'
};

/** 查询某顾客的订单列表（可按状态过滤） */
function listUserOrders(userId, status) {
  const where = ['user_id = ?'];
  const params = [userId];
  if (status && STATUS_TEXT[status]) {
    where.push('status = ?');
    params.push(status);
  }
  return db.prepare(`SELECT * FROM orders WHERE ${where.join(' AND ')} ORDER BY created_at DESC, id DESC`).all(params);
}

/** 订单明细 */
function getOrderItems(orderId) {
  return db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
}

module.exports = { createOrder, listUserOrders, getOrderItems, STATUS_TEXT, generateOrderNo };
