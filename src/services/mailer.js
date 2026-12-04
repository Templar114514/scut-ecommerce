/**
 * 邮件服务：发送订单确认邮件。
 *
 * - 若在 .env 中配置了 SMTP（邮箱 163/QQ/Gmail 均可），走 nodemailer 真实发送；
 * - 若未配置，则降级为"离线发件箱"模式：把邮件写入数据库 mail_outbox 表，
 *   销售后台可以查看邮件内容，方便课堂演示与功能测试。
 */
const nodemailer = require('nodemailer');
const config = require('../config');
const { db } = require('../db');

let transporter = null;
if (config.mail.enabled) {
  transporter = nodemailer.createTransport({
    host: config.mail.host,
    port: config.mail.port,
    secure: config.mail.secure,
    auth: { user: config.mail.user, pass: config.mail.pass },
    // 显式设置超时：Render 等平台的免费实例会封锁出站 SMTP 端口（25/465/587），
    // 且封锁方式是静默丢包，若不设超时，请求会一直挂到默认的 120 秒才失败。
    // 这里让失败在 10 秒内暴露，邮件随即降级写入本地发件箱，不影响下单流程。
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000
  });
}

/**
 * 发送一封邮件
 * @param {string} to 收件人邮箱
 * @param {string} subject 主题
 * @param {string} html 正文（HTML）
 * @returns {Promise<{ok: boolean, mode: string, info?: string}>}
 */
async function sendMail(to, subject, html) {
  // 离线模式：直接落库
  if (!transporter) {
    const text = html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    db.prepare('INSERT INTO mail_outbox (to_email, subject, body, status) VALUES (?, ?, ?, ?)')
      .run(to, subject, text, 'local');
    return { ok: true, mode: 'local', info: '已写入本地发件箱（未配置 SMTP）' };
  }

  try {
    const info = await transporter.sendMail({ from: config.mail.from, to, subject, html });
    db.prepare('INSERT INTO mail_outbox (to_email, subject, body, status) VALUES (?, ?, ?, ?)')
      .run(to, subject, html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(), 'sent');
    return { ok: true, mode: 'smtp', info: info.messageId };
  } catch (err) {
    console.error('[mailer] 发送失败:', err.message);
    db.prepare('INSERT INTO mail_outbox (to_email, subject, body, status) VALUES (?, ?, ?, ?)')
      .run(to, subject, html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(), 'failed: ' + err.message);
    return { ok: false, mode: 'smtp', info: err.message };
  }
}

/**
 * 订单确认邮件模板（下单成功 + 后台发货时各发一封）
 */
function orderMailTemplate({ order, user, items, title, lines }) {
  const rows = items
    .map(
      (i) => `<tr>
        <td style="padding:8px;border-bottom:1px solid #eee">${i.product_name}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;text-align:center">${i.quantity}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;text-align:right">¥${Number(i.price).toFixed(2)}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;text-align:right">¥${(i.price * i.quantity).toFixed(2)}</td>
      </tr>`
    )
    .join('');

  return `
  <div style="font-family:'Microsoft YaHei',Arial,sans-serif;color:#333;max-width:640px">
    <h2 style="color:#c0392b">${config.siteName}</h2>
    <h3>${title}</h3>
    <p>尊敬的 <b>${user.username}</b>，您好！</p>
    ${lines.map((l) => `<p>${l}</p>`).join('')}
    <table style="width:100%;border-collapse:collapse;margin:16px 0">
      <thead>
        <tr style="background:#f7f7f7">
          <th style="padding:8px;text-align:left">商品</th>
          <th style="padding:8px">数量</th>
          <th style="padding:8px;text-align:right">单价</th>
          <th style="padding:8px;text-align:right">小计</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <p>订单号：<b>${order.order_no}</b>，订单金额：<b style="color:#c0392b">¥${Number(order.total).toFixed(2)}</b></p>
    <p>收货信息：${order.receiver} / ${order.phone} / ${order.address}</p>
    <p>登录 <a href="${config.siteUrl}">${config.siteUrl}</a> 可在"我的订单"中查看订单状态。</p>
    <hr style="border:none;border-top:1px solid #eee" />
    <p style="color:#999;font-size:12px">本邮件由 ${config.siteName} 自动发送，请勿直接回复。</p>
  </div>`;
}

module.exports = { sendMail, orderMailTemplate };
