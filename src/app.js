/**
 * Express 应用装配：中间件、路由、错误处理。
 *
 * 与 server.js 分开是为了同时支持两种运行方式：
 *   - 本地 / 自建服务器：node src/server.js 由 server.js 监听端口
 *   - Vercel 等 Serverless 平台：api/index.js 直接导出本模块，由平台调用
 */
const fs = require('fs');
const express = require('express');
const session = require('express-session');
const morgan = require('morgan');

const config = require('./config');
const { isEmpty } = require('./db');
const { attachUser } = require('./middleware/auth');
const SqliteSessionStore = require('./middleware/session-store');

// 首次启动时自动写入演示用的种子数据
// （Serverless 平台在冷启动时同样会执行，保证站点随时有可演示的数据）
if (isEmpty()) {
  console.log('[init] 数据库为空，写入种子数据...');
  require('./db/seed').seed();
}

const app = express();

// 运行在反向代理之后（Vercel 等平台），信任代理头以取得真实协议与客户端地址
app.set('trust proxy', true);

// 视图引擎与模板目录
app.set('view engine', 'ejs');
app.set('views', config.viewsDir);

// 解析请求体
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// 种子数据的商品图：Serverless 平台上生成在临时目录，单独挂载一次
fs.mkdirSync(config.seedImgDir, { recursive: true });
app.use('/img/seed', express.static(config.seedImgDir));

// 静态资源（css、图片、种子数据里的商品图等）
app.use(express.static(config.publicDir));

// 商家后台上传的商品图片
// 本地放在 public/uploads（已包含在上面的静态目录中），Serverless 平台放在临时目录，
// 故单独挂载一次，保证两种环境都能通过 /uploads/xxx 访问到刚上传的图片
fs.mkdirSync(config.uploadDir, { recursive: true });
app.use('/uploads', express.static(config.uploadDir));

// 会话：会话数据存入 SQLite，重启服务登录状态不丢失
app.use(
  session({
    store: new SqliteSessionStore(config.sessionDbFile),
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 24 * 7 } // 7 天
  })
);

// 请求日志（部署到线上后关闭）
if (process.env.NODE_ENV !== 'production') app.use(morgan('dev'));

// 注入当前用户
app.use(attachUser);

// 业务路由
app.use('/', require('./routes/auth'));
app.use('/', require('./routes/shop'));
app.use('/', require('./routes/order'));
app.use('/admin', require('./routes/admin'));

// 404
app.use((req, res) => {
  res.status(404).render('error', { title: '页面不存在', message: `找不到路径 ${req.originalUrl}` });
});

// 统一错误处理
app.use((err, req, res, next) => {
  console.error('[error]', err);
  res.status(500).render('error', { title: '服务器内部错误', message: err.message });
});

module.exports = app;
