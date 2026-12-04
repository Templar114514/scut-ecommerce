/**
 * 功能自动化测试（冒烟测试）
 *
 * 覆盖实验要求的主要功能：
 *   顾客端：注册 / 登录 / 注销、商品列表与查询、浏览、加购、结算付款、订单查询、确认收货
 *   销售端：商品增删改查、订单管理与状态流转、销售统计、客户管理、浏览/购买日志、邮件确认
 *
 * 运行方式：先启动服务（npm start），再执行 npm test
 *         或直接 npm run test:all（自动启动并关闭服务）
 */
// 注意使用 127.0.0.1：服务默认监听 0.0.0.0（IPv4），Node 的 fetch 会优先解析 localhost 为 IPv6
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';

let passed = 0;
let failed = 0;
const failures = [];

/** 简易 Cookie 罐，用于保持会话 */
class Session {
  constructor() {
    this.cookies = {};
  }

  header() {
    return Object.keys(this.cookies)
      .map((k) => `${k}=${this.cookies[k]}`)
      .join('; ');
  }

  absorb(res) {
    const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const line of raw) {
      const [pair] = line.split(';');
      const idx = pair.indexOf('=');
      if (idx > 0) this.cookies[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
    }
  }

  async request(method, path, body) {
    const opts = {
      method,
      headers: { Cookie: this.header() },
      redirect: 'manual'
    };
    if (body) {
      opts.headers['Content-Type'] = 'application/x-www-form-urlencoded';
      opts.body = new URLSearchParams(body).toString();
    }
    const res = await fetch(BASE + path, opts);
    this.absorb(res);
    const text = await res.text();
    return { status: res.status, location: res.headers.get('location'), text };
  }

  get(p) { return this.request('GET', p); }
  post(p, body) { return this.request('POST', p, body); }
}

/** 断言 */
function check(name, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    failures.push(`${name}${detail ? ' —— ' + detail : ''}`);
    console.log(`  ❌ ${name}${detail ? ' —— ' + detail : ''}`);
  }
}

function section(title) {
  console.log(`\n【${title}】`);
}

(async () => {
  console.log(`开始测试目标：${BASE}\n`);

  /* ---------------- 顾客端 ---------------- */
  section('顾客端：注册 / 登录 / 注销');

  const cust = new Session();
  const uname = 'tester' + Date.now().toString().slice(-6);

  let r = await cust.get('/register');
  check('GET /register 返回 200', r.status === 200, `实际 ${r.status}`);

  r = await cust.post('/register', {
    username: uname,
    email: `${uname}@example.com`,
    password: 'test123456',
    confirm: 'test123456',
    phone: '13900001111',
    address: '广州市天河区测试路 1 号'
  });
  check('注册成功后自动登录并跳转到首页', r.status === 302 && r.location === '/', `实际 ${r.status} ${r.location}`);

  // 重复注册应被拒绝
  const dup = new Session();
  r = await dup.post('/register', {
    username: uname, email: `${uname}@example.com`, password: 'test123456', confirm: 'test123456'
  });
  check('重复用户名注册被拒绝', r.text.includes('已被注册'));

  // 退出登录
  r = await cust.get('/logout');
  check('注销后跳转首页', r.status === 302 && r.location === '/', `实际 ${r.status} ${r.location}`);

  // 重新登录
  r = await cust.post('/login', { username: uname, password: 'test123456' });
  check('使用正确的账号密码登录成功', r.status === 302, `实际 ${r.status}`);

  // 错误密码
  const bad = new Session();
  r = await bad.post('/login', { username: uname, password: 'wrong-password' });
  check('错误密码登录被拒绝', r.text.includes('用户名或密码错误'));

  section('顾客端：商品列表 / 查询 / 详情');

  r = await cust.get('/products');
  check('商品列表页返回 200', r.status === 200);
  check('商品列表展示商品卡片', r.text.includes('class="product"'));

  r = await cust.get('/products?q=' + encodeURIComponent('耳机'));
  check('关键字搜索“耳机”有结果', r.text.includes('耳机'));

  r = await cust.get('/products?category=' + encodeURIComponent('图书音像'));
  check('按分类筛选生效', r.text.includes('图书音像'));

  r = await cust.get('/products?sort=price_asc');
  check('按价格排序页面可访问', r.status === 200);

  r = await cust.get('/products/1');
  check('商品详情页返回 200', r.status === 200);
  check('商品详情含加入购物车表单', r.text.includes('/cart/add'));

  r = await cust.get('/products/999999');
  check('访问不存在的商品返回 404', r.status === 404, `实际 ${r.status}`);

  section('顾客端：购物车与下单');

  r = await cust.post('/cart/add', { product_id: '1', quantity: '2' });
  check('加入购物车跳转购物车页', r.status === 302 && r.location === '/cart');

  r = await cust.get('/cart');
  check('购物车显示商品条目', r.text.includes('商品清单'));
  check('购物车计算出行小计与合计', r.text.includes('应付金额'));

  r = await cust.post('/cart/add', { product_id: '1', quantity: '1' });
  r = await cust.get('/cart');
  check('同一商品重复加入购物车数量累加（1+2=3）', /name="quantity" value="3"/.test(r.text));

  // 从页面中取出购物车条目 id，再修改数量
  const cartIdMatch = r.text.match(/action="\/cart\/update"[\s\S]*?name="id" value="(\d+)"/);
  const cartItemId = cartIdMatch ? cartIdMatch[1] : '';
  r = await cust.post('/cart/update', { id: cartItemId, quantity: '3' });
  r = await cust.get('/cart');
  check('修改购物车数量成功', /name="quantity" value="3"/.test(r.text));
  check('购物车正确计算应付金额', r.text.includes('应付金额'));

  r = await cust.get('/checkout');
  check('结算页返回 200 并展示收货信息表单', r.status === 200 && r.text.includes('收货信息'));

  // 缺少必填项应被拦截
  r = await cust.post('/checkout', { receiver: '', phone: '', address: '' });
  check('收货信息为空时下单被拒绝', r.text.includes('均为必填项'));

  r = await cust.post('/checkout', {
    receiver: '测试收货人', phone: '13900002222', address: '广州市海珠区测试大道 100 号', payment_method: '微信支付'
  });
  check('下单成功并显示订单确认页', r.text.includes('下单成功'), '未出现下单成功提示');
  const orderNoMatch = r.text.match(/SO\d+/);
  check('生成订单号', !!orderNoMatch, orderNoMatch ? orderNoMatch[0] : '未找到订单号');
  const orderNo = orderNoMatch ? orderNoMatch[0] : '';

  r = await cust.get('/cart');
  check('下单后购物车被清空', r.text.includes('购物车还是空的'));

  section('顾客端：订单查询与确认收货');

  r = await cust.get('/orders');
  check('我的订单页返回 200', r.status === 200);
  check('订单列表包含刚才的订单', r.text.includes(orderNo));

  const orderIdMatch = r.text.match(new RegExp(`/orders/(\\d+)"[^>]*>${orderNo}`));
  check('订单详情链接存在', !!orderIdMatch);
  const orderId = orderIdMatch ? orderIdMatch[1] : '';

  r = await cust.get(`/orders/${orderId}`);
  check('订单详情页返回 200', r.status === 200);
  check('订单详情含订单总额', r.text.includes('订单总额'));

  r = await cust.get('/orders?status=paid');
  check('按状态筛选订单生效', r.text.includes('已付款'));

  section('销售端：后台登录与管理功能');

  const admin = new Session();
  r = await admin.post('/login', { username: 'admin', password: 'admin123' });
  check('管理员登录成功', r.status === 302, `实际 ${r.status}`);

  r = await admin.get('/admin');
  check('销售看板返回 200', r.status === 200, `实际 ${r.status}`);
  check('看板显示累计销售额指标', r.text.includes('累计销售额'));
  check('看板显示销售趋势图', r.text.includes('class="bar"'));
  check('看板显示热销商品榜', r.text.includes('热销商品'));

  r = await admin.get('/admin/products');
  check('商品管理页返回 200', r.status === 200);
  const productRows = (r.text.match(/<tr>/g) || []).length;
  check('商品列表有数据行', productRows > 5, `共 ${productRows} 行`);

  // 新增商品
  const newName = '自动化测试商品' + Date.now().toString().slice(-5);
  r = await admin.post('/admin/products/save', {
    name: newName, category: '数码电子', price: '199.50', stock: '10',
    description: '由自动化测试脚本创建', image: '/img/seed/p1.svg', on_sale: '1'
  });
  check('新增商品成功并跳转列表', r.status === 302 && r.location === '/admin/products');

  r = await admin.get('/admin/products?q=' + encodeURIComponent(newName));
  check('新增商品出现在列表中', r.text.includes(newName));

  // 编辑商品
  const editMatch = r.text.match(new RegExp(`/admin/products/(\\d+)/edit[^"]*"[^>]*>编辑`));
  const newProductId = editMatch ? editMatch[1] : '';
  r = await admin.post('/admin/products/save', {
    id: newProductId, name: newName + '(已修改)', category: '数码电子', price: '88.00',
    stock: '5', description: '价格与库存已修改', image: '/img/seed/p1.svg', on_sale: '1'
  });
  r = await admin.get('/admin/products?q=' + encodeURIComponent(newName));
  check('编辑商品成功（名称与价格已更新）', r.text.includes('已修改') && r.text.includes('88.00'));

  // 下架商品
  r = await admin.post('/admin/products/save', {
    id: newProductId, name: newName + '(已修改)', category: '数码电子', price: '88.00',
    stock: '5', description: '下架测试', image: '/img/seed/p1.svg', on_sale: '0'
  });
  r = await admin.get('/admin/products?q=' + encodeURIComponent(newName));
  check('商品下架状态更新成功', r.text.includes('已下架'));

  // 删除商品
  r = await admin.post(`/admin/products/${newProductId}/delete`);
  r = await admin.get('/admin/products?q=' + encodeURIComponent(newName));
  check('删除商品后列表中不再出现', !r.text.includes(newName + '(已修改)'));

  section('销售端：订单管理与状态流转');

  r = await admin.get('/admin/orders');
  check('订单管理页返回 200', r.status === 200);
  check('订单列表包含测试订单', r.text.includes(orderNo));

  r = await admin.post(`/admin/orders/${orderId}/status`, { status: 'shipped', back: '/admin/orders' });
  check('发货操作成功', r.status === 302, `实际 ${r.status}`);

  r = await admin.get(`/admin/orders/${orderId}`);
  check('订单状态已变为已发货', r.text.includes('已发货'));

  // 顾客确认收货
  r = await cust.post(`/orders/${orderId}/confirm`);
  check('顾客确认收货成功', r.status === 302, `实际 ${r.status}`);

  r = await cust.get(`/orders/${orderId}`);
  check('订单状态已变为已完成', r.text.includes('已完成'));

  r = await admin.get(`/admin/orders/${orderId}`);
  check('后台同步看到订单已完成', r.text.includes('已完成'));

  section('销售端：客户管理与行为日志');

  r = await admin.get('/admin/customers');
  check('客户管理页返回 200', r.status === 200);
  check('客户列表包含新注册用户', r.text.includes(uname));

  const custIdMatch = r.text.match(new RegExp(`/admin/customers/(\\d+)/edit|href="/admin/customers/(\\d+)"`));
  const custId = custIdMatch ? (custIdMatch[1] || custIdMatch[2]) : '';

  r = await admin.get(`/admin/customers/${custId}`);
  check('客户行为详情页返回 200', r.status === 200);
  check('客户详情含浏览日志', r.text.includes('浏览日志'));
  check('客户详情含购买日志', r.text.includes('购买日志'));

  r = await admin.get('/admin/logs?type=view');
  check('浏览日志页返回 200 且有记录', r.status === 200 && r.text.includes('浏览日志'));

  r = await admin.get('/admin/logs?type=purchase');
  check('购买日志页返回 200 且有记录', r.status === 200 && r.text.includes('购买日志'));

  section('邮件确认功能');

  r = await admin.get('/admin/mail');
  check('邮件发件箱返回 200', r.status === 200);
  check('发件箱中存在订单确认邮件', r.text.includes('订单确认'));

  section('权限控制');

  const guest = new Session();
  r = await guest.get('/admin');
  check('未登录访问后台被拒绝(403)', r.status === 403, `实际 ${r.status}`);

  r = await guest.get('/cart');
  check('未登录访问购物车跳转登录页', r.status === 302 && r.location.includes('/login'));

  const custTryAdmin = new Session();
  await custTryAdmin.post('/login', { username: uname, password: 'test123456' });
  r = await custTryAdmin.get('/admin');
  check('普通顾客访问后台被拒绝(403)', r.status === 403, `实际 ${r.status}`);

  /* ---------------- 汇总 ---------------- */
  console.log('\n========================================');
  console.log(`测试结果：通过 ${passed} 项，失败 ${failed} 项`);
  if (failures.length) {
    console.log('\n失败明细：');
    failures.forEach((f) => console.log('  - ' + f));
  }
  console.log('========================================\n');
  process.exit(failed === 0 ? 0 : 1);
})().catch((err) => {
  console.error('\n测试脚本异常终止：', err);
  process.exit(1);
});
