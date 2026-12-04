/**
 * 功能测试截图脚本
 *
 * 使用 puppeteer-core 驱动本机已安装的 Edge/Chrome 浏览器，
 * 自动完成"顾客下单"和"销售后台管理"两条主流程，并对每个关键页面截图，
 * 截图输出到 docs/screenshots/ 目录，供实验报告"功能测试"部分使用。
 *
 * 运行方式： npm run screenshot        （需先启动服务）
 */
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';
const OUT = path.join(__dirname, '..', 'docs', 'screenshots');

/** 常见浏览器安装路径（Windows） */
const BROWSER_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
].filter(Boolean);

function findBrowser() {
  for (const p of BROWSER_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('未找到可用的浏览器，请通过环境变量 CHROME_PATH 指定浏览器可执行文件路径。');
}

/** 顾客测试账号（由种子数据创建） */
const CUSTOMER = { username: 'alice', password: 'user123' };
const ADMIN = { username: 'admin', password: 'admin123' };

async function shot(page, file, name) {
  const filePath = path.join(OUT, file);
  await page.screenshot({ path: filePath, fullPage: true });
  console.log(`  📸 ${name}  ->  docs/screenshots/${file}`);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await puppeteer.launch({
    executablePath: findBrowser(),
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars']
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1360, height: 900, deviceScaleFactor: 1 });

  try {
    /* ---------------- 顾客端 ---------------- */
    console.log('\n【顾客端页面截图】');

    await page.goto(`${BASE}/`, { waitUntil: 'load' });
    await shot(page, '01-首页.png', '商城首页');

    await page.goto(`${BASE}/products`, { waitUntil: 'load' });
    await shot(page, '02-商品列表.png', '商品列表（全部商品）');

    await page.goto(`${BASE}/products?q=${encodeURIComponent('耳机')}`, { waitUntil: 'load' });
    await shot(page, '03-商品查询.png', '商品查询（关键字“耳机”）');

    await page.goto(`${BASE}/products/1`, { waitUntil: 'load' });
    await shot(page, '04-商品详情.png', '商品详情页');

    await page.goto(`${BASE}/login`, { waitUntil: 'load' });
    await shot(page, '05-登录页.png', '用户登录页');

    await page.goto(`${BASE}/register`, { waitUntil: 'load' });
    await shot(page, '06-注册页.png', '用户注册页');

    // 登录顾客账号
    await page.goto(`${BASE}/login`, { waitUntil: 'load' });
    await page.type('#username', CUSTOMER.username);
    await page.type('#password', CUSTOMER.password);
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'load' }),
      page.click('button[type=submit]')
    ]);
    console.log('  ✓ 顾客登录成功');

    // 加入购物车
    await page.goto(`${BASE}/products/1`, { waitUntil: 'load' });
    await page.click('form[action="/cart/add"] button[type=submit]');
    await page.waitForNavigation({ waitUntil: 'load' });
    await shot(page, '07-购物车.png', '购物车（已加入商品）');

    // 结算页
    await page.goto(`${BASE}/checkout`, { waitUntil: 'load' });
    await shot(page, '08-结算页.png', '订单结算页');

    // 提交订单
    await page.type('#receiver', '测试收货人');
    await page.type('#phone', '13800001234');
    await page.type('#address', '广州市天河区五山路 381 号');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'load' }),
      page.click('form[action="/checkout"] button[type=submit]')
    ]);
    await shot(page, '09-下单成功.png', '下单成功与订单确认');

    // 我的订单
    await page.goto(`${BASE}/orders`, { waitUntil: 'load' });
    await shot(page, '10-我的订单.png', '我的订单（历史订单列表）');

    // 订单详情
    const orderLink = await page.$('table.table a[href^="/orders/"]');
    if (orderLink) {
      await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), orderLink.click()]);
      await shot(page, '11-订单详情.png', '订单详情页');
    }

    /* ---------------- 销售后台 ---------------- */
    console.log('\n【销售后台页面截图】');

    // 注销后以管理员登录
    await page.goto(`${BASE}/logout`, { waitUntil: 'load' });
    await page.goto(`${BASE}/login`, { waitUntil: 'load' });
    await page.type('#username', ADMIN.username);
    await page.type('#password', ADMIN.password);
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'load' }),
      page.click('button[type=submit]')
    ]);
    console.log('  ✓ 管理员登录成功');

    await page.goto(`${BASE}/admin`, { waitUntil: 'load' });
    await shot(page, '12-销售看板.png', '销售看板（统计报表）');

    await page.goto(`${BASE}/admin/products`, { waitUntil: 'load' });
    await shot(page, '13-商品管理.png', '商品目录管理');

    await page.goto(`${BASE}/admin/products/new`, { waitUntil: 'load' });
    await shot(page, '14-商品编辑.png', '新增/编辑商品表单');

    await page.goto(`${BASE}/admin/orders`, { waitUntil: 'load' });
    await shot(page, '15-订单管理.png', '订单管理');

    const adminOrderLink = await page.$('table.table a[href^="/admin/orders/"]');
    if (adminOrderLink) {
      await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), adminOrderLink.click()]);
      await shot(page, '16-订单处理.png', '后台订单详情与状态处理');
    }

    await page.goto(`${BASE}/admin/customers`, { waitUntil: 'load' });
    await shot(page, '17-客户管理.png', '客户管理');

    const customerLink = await page.$('table.table a[href^="/admin/customers/"]');
    if (customerLink) {
      await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), customerLink.click()]);
      await shot(page, '18-客户行为.png', '顾客浏览/购买行为日志');
    }

    await page.goto(`${BASE}/admin/logs?type=view`, { waitUntil: 'load' });
    await shot(page, '19-浏览日志.png', '顾客浏览日志');

    await page.goto(`${BASE}/admin/logs?type=purchase`, { waitUntil: 'load' });
    await shot(page, '20-购买日志.png', '顾客购买日志');

    await page.goto(`${BASE}/admin/mail`, { waitUntil: 'load' });
    await shot(page, '21-邮件发件箱.png', '订单确认邮件发件箱');

    console.log('\n✅ 全部截图完成，输出目录：docs/screenshots\n');
  } catch (err) {
    console.error('截图过程出错：', err);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
