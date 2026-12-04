/**
 * 把 HTML 文档渲染成 PNG 图片（用于实验报告中的架构图）。
 * 使用 puppeteer-core 驱动本机 Edge 浏览器完成渲染。
 *
 * 运行方式： node test/shot-html.js docs/architecture.html docs/screenshots/架构图.png
 */
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const BROWSER_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
].filter(Boolean);

function findBrowser() {
  for (const p of BROWSER_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('未找到浏览器，可通过环境变量 CHROME_PATH 指定。');
}

const input = process.argv[2] || path.join(__dirname, '..', 'docs', 'architecture.html');
const output = process.argv[3] || path.join(__dirname, '..', 'docs', 'screenshots', '架构图.png');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: findBrowser(),
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars']
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1240, height: 900, deviceScaleFactor: 2 });
    await page.goto('file:///' + path.resolve(input).replace(/\\/g, '/'), { waitUntil: 'load' });
    fs.mkdirSync(path.dirname(output), { recursive: true });
    await page.screenshot({ path: output, fullPage: true });
    console.log(`✅ 已生成：${output}`);
  } finally {
    await browser.close();
  }
})();
