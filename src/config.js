/**
 * 全局配置：端口、会话、数据库路径、邮件(SMTP) 参数。
 * 所有可变项都可以用环境变量覆盖，便于部署到 Vercel / Docker 等平台。
 */
require('dotenv').config();

const fs = require('fs');
const path = require('path');

/**
 * 定位运行期需要的源码根目录。
 *
 * 源码原样打包时（本地、Vercel），__dirname 就在 src/ 下面，直接用 __dirname 拼路径没问题；
 * 但 Netlify 等平台会先用打包器把源码内联进函数包，此时 __dirname 变成函数包的输出目录，
 * 再用 __dirname 拼路径就找不到 EJS 视图与静态资源了。
 * 因此从 __dirname 与 process.cwd() 逐级向上查找含有 src/views 的目录。
 */
function findRootDir() {
  const isRoot = (dir) => fs.existsSync(path.join(dir, 'src', 'views'));
  for (const start of [__dirname, process.cwd()]) {
    let dir = path.resolve(start);
    for (let i = 0; i < 8; i++) {
      if (isRoot(dir)) return dir;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return path.join(__dirname, '..');
}

const rootDir = findRootDir();

// 数据根目录：Serverless 平台（Vercel / Netlify）只允许写入 /tmp，其余平台写项目目录
const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const dataRoot = process.env.DATA_ROOT || (isServerless ? '/tmp' : rootDir);

const config = {
  // 服务端口，Vercel 等平台会通过 PORT 环境变量注入
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',

  // 是否运行在 Serverless（无持久磁盘）环境中
  serverless: isServerless,

  // 运行期目录：打包器可能改写 __dirname，这里统一以定位到的源码根目录为准
  rootDir: rootDir,
  viewsDir: path.join(rootDir, 'src', 'views'),
  publicDir: path.join(rootDir, 'public'),
  schemaFile: path.join(rootDir, 'src', 'db', 'schema.sql'),

  // 会话密钥：生产环境务必通过环境变量指定，避免泄露
  sessionSecret: process.env.SESSION_SECRET || 'scut-ecommerce-dev-secret-change-me',

  // SQLite 数据库文件位置
  dbFile: process.env.DB_FILE || path.join(dataRoot, 'data', 'shop.db'),

  // 会话数据库文件位置（与业务库分开存放，便于备份，也便于测试时隔离）
  sessionDbFile: process.env.SESSION_DB_FILE || path.join(dataRoot, 'data', 'sessions.db'),

  // 上传图片目录：本地放 public/uploads，Serverless 平台放临时目录
  uploadDir: process.env.UPLOAD_DIR
    || (isServerless ? path.join(dataRoot, 'uploads') : path.join(rootDir, 'public', 'uploads')),

  // 种子商品图片目录：Serverless 平台的函数包是只读的，不能往 public/ 里写，
  // 故改放临时目录，再由应用通过 /img/seed 路由提供访问
  seedImgDir: process.env.SEED_IMG_DIR
    || (isServerless ? path.join(dataRoot, 'seed-img') : path.join(rootDir, 'public', 'img', 'seed')),

  // 站点信息
  siteName: process.env.SITE_NAME || 'SCUT 网上商城',
  siteUrl: process.env.SITE_URL || `http://localhost:${process.env.PORT || 3000}`,

  // 邮件服务：留空时邮件写入本地数据库的"发件箱"，演示时不依赖外网
  mail: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'no-reply@scut-mall.example.com'
  }
};

// 未配置 SMTP 主机时进入"离线发件箱"模式
config.mail.enabled = Boolean(config.mail.host && config.mail.user);

module.exports = config;
