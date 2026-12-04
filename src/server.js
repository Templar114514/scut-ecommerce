/**
 * 服务入口：监听端口启动 HTTP 服务。
 *
 * 只用于本地开发与自建服务器（Docker / 云主机）；部署到 Vercel 等 Serverless
 * 平台时，由 api/index.js 直接导出 app.js 里的 Express 实例，不经过本文件。
 */
const config = require('./config');
const app = require('./app');
const { db } = require('./db');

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
