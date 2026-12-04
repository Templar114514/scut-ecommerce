/**
 * 认证与权限中间件。
 */
const { db } = require('../db');

/** 把当前登录用户挂到 res.locals，所有模板可直接使用 req.user / res.locals.user */
function attachUser(req, res, next) {
  req.user = null;
  if (req.session && req.session.userId) {
    req.user = db.prepare('SELECT id, username, email, role, phone, address FROM users WHERE id = ?')
      .get(req.session.userId) || null;
    // 会话中的用户已被删除，则清除会话
    if (!req.user) req.session.destroy(() => {});
  }
  res.locals.user = req.user;
  res.locals.cartCount = req.user
    ? db.prepare('SELECT COALESCE(SUM(quantity),0) AS c FROM cart_items WHERE user_id = ?').get(req.user.id).c
    : 0;
  res.locals.siteName = require('../config').siteName;

  // 后台二级导航高亮：/admin -> dashboard，/admin/products -> products …
  if (req.path.startsWith('/admin')) {
    const seg = req.path.replace(/^\/admin\/?/, '').split('/')[0];
    res.locals.current = seg === '' ? 'dashboard' : seg;
  }

  next();
}

/** 未登录则跳转登录页 */
function requireLogin(req, res, next) {
  if (req.user) return next();
  const back = encodeURIComponent(req.originalUrl);
  return res.redirect(`/login?next=${back}&msg=${encodeURIComponent('请先登录')}`);
}

/** 必须是销售/管理员才能访问后台 */
function requireAdmin(req, res, next) {
  if (req.user && req.user.role === 'admin') return next();
  return res.status(403).render('error', {
    title: '无权访问',
    message: '该页面仅对销售人员开放，请使用管理员账号登录。'
  });
}

module.exports = { attachUser, requireLogin, requireAdmin };
