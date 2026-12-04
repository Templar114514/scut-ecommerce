/**
 * 全局配置：端口、会话、数据库路径、邮件(SMTP) 参数。
 * 所有可变项都可以用环境变量覆盖，便于部署到 Render / Railway 等平台。
 */
require('dotenv').config();

const path = require('path');

const config = {
  // 服务端口，Render 等平台会通过 PORT 环境变量注入
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',

  // 会话密钥：生产环境务必通过环境变量指定，避免泄露
  sessionSecret: process.env.SESSION_SECRET || 'scut-ecommerce-dev-secret-change-me',

  // SQLite 数据库文件位置
  dbFile: process.env.DB_FILE || path.join(__dirname, '..', 'data', 'shop.db'),

  // 会话数据库文件位置（与业务库分开存放，便于备份，也便于测试时隔离）
  sessionDbFile: process.env.SESSION_DB_FILE || path.join(__dirname, '..', 'data', 'sessions.db'),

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
