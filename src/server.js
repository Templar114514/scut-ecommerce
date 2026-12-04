/**
 * 服务入口：装配中间件、路由、错误处理，启动 HTTP 服务。
 */
const path = require('path');
const express = require('express');
const session = require('express-session');
const morgan = require('morgan');

const config = require('./config');
const { db, isEmpty } = require('./db');
const { attachUser } = require('./middleware/auth');
const SqliteSessionStore = require('./middleware/session-store');

// 首次启动时自动写入演示用的种子数据
if (isEmpty()) {
  console.log('[init] 数据库为空，写入种子数据...');
  require('./db/seed').seed();
}

const app = express();

// 视图引擎与模板目录
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// 解析请求体
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// 静态资源
app.use(express.static(path.join(__dirname, '..', 'public')));

// 会话：会话数据存入 SQLite，重启服务登录状态不丢失
app.use(
  session({
    store: new SqliteSessionStore(path.join(__dirname, '..', 'data', 'sessions.db')),
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 24 * 7 } // 7 天
  })
);

// 请求日志（部署到线上后可关闭）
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

// 启动
const server = app.listen(config.port, config.host, () => {
  console.log(`\n  ${config.siteName} 已启动`);
  console.log(`  本地访问: http://localhost:${config.port}`);
  console.log(`  销售后台: http://localhost:${config.port}/admin\n`);
});

process.on('SIGTERM', () => {
  server.close(() => {
    db.close();
    process.exit(0);
  });
});

module.exports = app;
