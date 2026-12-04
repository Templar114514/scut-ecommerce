/**
 * 种子数据：初始化管理员、顾客、商品与若干历史订单，
 * 便于课堂演示与统计报表有数据可看。
 *
 * 运行方式： npm run seed     （数据库为空时才写入）
 *            npm run reset    （清空数据库后重新写入）
 */
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { db, transaction } = require('./index');

/* ---------------- 商品图片（生成 SVG 占位图，离线可用） ---------------- */
const IMG_DIR = path.join(__dirname, '..', '..', 'public', 'img', 'seed');

/** 生成一张带渐变背景和商品名的 SVG 图片 */
function makeSvg(file, color1, color2, label, sub) {
  if (fs.existsSync(file)) return;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="${color1}"/><stop offset="100%" stop-color="${color2}"/>
  </linearGradient></defs>
  <rect width="480" height="360" fill="url(#g)"/>
  <circle cx="380" cy="70" r="46" fill="rgba(255,255,255,.18)"/>
  <circle cx="90" cy="300" r="60" fill="rgba(255,255,255,.12)"/>
  <text x="240" y="180" font-family="Microsoft YaHei,Arial" font-size="34" font-weight="bold"
        fill="#fff" text-anchor="middle">${label}</text>
  <text x="240" y="216" font-family="Microsoft YaHei,Arial" font-size="17"
        fill="rgba(255,255,255,.85)" text-anchor="middle">${sub}</text>
</svg>`;
  fs.writeFileSync(file, svg, 'utf8');
}

/* ---------------- 商品清单 ---------------- */
const PRODUCTS = [
  ['华为 MateBook 14 笔记本', '数码电子', 6499, 25, '14 英寸 2.8K 触控全面屏，16G+512G，深度学习/编程开发适用', '#4facfe', '#00f2fe', 'MateBook 14', '2.8K 触控全面屏'],
  ['小米 Redmi K70 手机', '数码电子', 2499, 40, '骁龙 8 Gen2，6.67 英寸 2K 直屏，5000mAh 电池', '#fa709a', '#fee140', 'Redmi K70', '骁龙 8 Gen2 / 2K 直屏'],
  ['索尼 WH-1000XM5 耳机', '数码电子', 2299, 18, '主动降噪耳机，30 小时续航，支持 LDAC 高解析音频', '#8e2de2', '#4a00e0', 'WH-1000XM5', '主动降噪 / 30h 续航'],
  ['罗技 MX Master 3S 鼠标', '数码电子', 699, 60, '静音无线办公鼠标，8000DPI 传感器，跨设备切换', '#43cea2', '#185a9d', 'MX Master 3S', '静音无线办公鼠标'],
  ['美的变频空调 1.5匹', '家用电器', 3299, 12, '新一级能效，智能自清洁，适用面积 15-23 平方米', '#f6d365', '#fda085', '变频空调', '新一级能效'],
  ['戴森 V12 无线吸尘器', '家用电器', 3499, 15, '无绳手持吸尘器，60 分钟续航，全方位激光探测', '#a8edea', '#fed6e3', '戴森 V12', '无绳 / 60 分钟续航'],
  ['九阳破壁机豆浆机', '家用电器', 499, 30, '高速破壁免洗预约款，30 段菜单，容量 1.2L', '#f093fb', '#f5576c', '破壁豆浆机', '免洗 / 30 段菜单'],
  ['苏泊尔不粘炒锅 32cm', '家用电器', 259, 45, '不粘涂层少油烹饪，适用电磁炉/明火双通用', '#ffecd2', '#fcb69f', '不粘炒锅', '少油 / 双通用'],
  ['《数据结构与算法分析(C语言版)》', '图书音像', 45, 200, '经典数据结构教材，配习题详解与实验指导', '#84fab0', '#8fd3f4', '数据结构与算法', '经典教材 / C语言版'],
  ['《Python编程：从入门到实践》', '图书音像', 59, 150, '零基础入门与项目实践，含 Django、爬虫实战', '#fddb92', '#d1fdff', 'Python 编程', '入门到实践'],
  ['《机器学习周志华》', '图书音像', 79, 80, '西瓜书，机器学习经典教材，配套课件与习题', '#c2e9fb', '#a1c4fd', '机器学习', '西瓜书 / 经典教材'],
  ['蓝牙耳机保护套 3代', '数码电子', 39, 120, '适用 AirPods 3 代，防摔硅胶保护壳，多色可选', '#d4fc79', '#96e6a1', '耳机保护套', '防摔硅胶']
];

/* ---------------- 用户清单 ---------------- */
const USERS = [
  ['admin', 'admin@scut-mall.example.com', 'admin123', 'admin', '020-8755xxxx', '广州市天河区五山路 381 号'],
  ['alice', 'alice@example.com', 'user123', 'customer', '13800000001', '广州市海珠区新港中路 100 号'],
  ['bob', 'bob@example.com', 'user123', 'customer', '13800000002', '广州市天河区体育东路 88 号'],
  ['zhangsan', 'zhangsan@example.com', '123456', 'customer', '13800000003', '佛山市禅城区祖庙路 20 号']
];

/** 写入全部种子数据 */
function seed() {
  const tx = transaction(() => {
    // ---------- 用户 ----------
    const insertUser = db.prepare(`
      INSERT INTO users (username, email, password_hash, role, phone, address)
      VALUES (?, ?, ?, ?, ?, ?)`);
    const userIds = {};
    for (const [username, email, pwd, role, phone, address] of USERS) {
      const hash = bcrypt.hashSync(pwd, 10);
      const r = insertUser.run(username, email, hash, role, phone, address);
      userIds[username] = r.lastInsertRowid;
    }

    // ---------- 商品 ----------
    fs.mkdirSync(IMG_DIR, { recursive: true });
    const insertProduct = db.prepare(`
      INSERT INTO products (name, category, price, stock, description, image, on_sale, sales_count)
      VALUES (?, ?, ?, ?, ?, ?, 1, 0)`);
    const productIds = [];
    PRODUCTS.forEach(([name, category, price, stock, desc, c1, c2, label, sub], i) => {
      const file = path.join(IMG_DIR, `p${i + 1}.svg`);
      makeSvg(file, c1, c2, label, sub);
      const r = insertProduct.run(name, category, price, stock, desc, `/img/seed/p${i + 1}.svg`);
      productIds.push(r.lastInsertRowid);
    });

    // ---------- 历史订单（让统计报表有数据） ----------
    const insertOrder = db.prepare(`
      INSERT INTO orders (order_no, user_id, total, status, receiver, phone, address, payment_method, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insertItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, product_name, price, quantity) VALUES (?, ?, ?, ?, ?)`);
    const updateStock = db.prepare('UPDATE products SET stock = stock - ?, sales_count = sales_count + ? WHERE id = ?');
    const insertLog = db.prepare(`
      INSERT INTO purchase_logs (user_id, product_id, product_name, price, quantity, order_no)
      VALUES (?, ?, ?, ?, ?, ?)`);

    // [顾客, [(商品下标, 数量), ...], 状态, 付款方式, 下单时间]
    const ORDERS = [
      ['alice', [[0, 1], [4, 1]], 'completed', '微信支付', '-35 days'],
      ['alice', [[1, 2], [7, 1]], 'shipped', '支付宝', '-12 days'],
      ['bob', [[2, 1], [3, 2]], 'completed', '货到付款', '-28 days'],
      ['bob', [[8, 3], [9, 2]], 'shipped', '微信支付', '-9 days'],
      ['bob', [[5, 1]], 'paid', '支付宝', '-3 days'],
      ['zhangsan', [[6, 2], [11, 3]], 'completed', '货到付款', '-20 days'],
      ['zhangsan', [[10, 1], [0, 1]], 'paid', '微信支付', '-2 days'],
      ['alice', [[9, 1]], 'cancelled', '支付宝', '-6 days']
    ];

    let seq = 1;
    for (const [customer, picks, status, pay, daysAgo] of ORDERS) {
      const userId = userIds[customer];
      let total = 0;
      const lines = [];
      for (const [idx, qty] of picks) {
        const p = db.prepare('SELECT * FROM products WHERE id = ?').get(productIds[idx]);
        lines.push({ ...p, qty });
        total += p.price * qty;
      }
      const d = new Date();
      d.setDate(d.getDate() + parseInt(daysAgo, 10));
      const created = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ` +
        `${String(9 + (seq % 9)).padStart(2, '0')}:${String((seq * 7) % 60).padStart(2, '0')}:00`;
      const orderNo = `SO${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}` +
        `${String(1000 + seq * 37).slice(0, 4)}`;
      const info = insertOrder.run(orderNo, userId, total, status, USERS.find((u) => u[0] === customer)[4],
        USERS.find((u) => u[0] === customer)[3], USERS.find((u) => u[0] === customer)[5], pay, created);
      const orderId = info.lastInsertRowid;
      for (const l of lines) {
        insertItem.run(orderId, l.id, l.name, l.price, l.qty);
        if (status !== 'cancelled') {
          updateStock.run(l.qty, l.qty, l.id);
          insertLog.run(userId, l.id, l.name, l.price, l.qty, orderNo);
        }
      }
      seq++;
    }

    // ---------- 浏览日志 ----------
    const insertView = db.prepare('INSERT INTO view_logs (user_id, product_id, viewed_at) VALUES (?, ?, ?)');
    const VIEWS = [
      ['alice', 0, '-35 days'], ['alice', 1, '-12 days'], ['alice', 4, '-12 days'], ['alice', 9, '-1 days'],
      ['bob', 2, '-28 days'], ['bob', 3, '-28 days'], ['bob', 8, '-9 days'], ['bob', 5, '-3 days'],
      ['zhangsan', 6, '-20 days'], ['zhangsan', 0, '-2 days'], [null, 0, '-2 days'], [null, 6, '-1 days']
    ];
    for (const [u, p, off] of VIEWS) {
      const d = new Date();
      d.setDate(d.getDate() + parseInt(off, 10));
      insertView.run(u, productIds[p], `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} 10:30:00`);
    }
  });

  tx();
  console.log('[seed] 种子数据写入完成：%d 个用户，%d 个商品', USERS.length, PRODUCTS.length);
}

/** 关闭数据库连接，释放驱动持有的文件锁 */
function close() {
  try {
    db.close();
  } catch (e) {
    /* 忽略关闭异常 */
  }
}

module.exports = { seed };

// 直接执行时（npm run seed / npm run reset）运行
if (require.main === module) {
  const reset = process.argv.includes('--reset');
  if (reset) {
    // 清空所有业务数据（保留表结构）
    db.exec(`DELETE FROM purchase_logs; DELETE FROM view_logs; DELETE FROM mail_outbox;
             DELETE FROM order_items; DELETE FROM orders; DELETE FROM cart_items;
             DELETE FROM products; DELETE FROM users;
             DELETE FROM sqlite_sequence;`);
    console.log('[seed] 已清空原有数据');
  }
  seed();
  close();
}
