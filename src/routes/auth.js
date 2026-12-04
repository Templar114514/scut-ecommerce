/**
 * 认证路由：注册 / 登录 / 注销
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../db');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

/** 注册页面 */
router.get('/register', (req, res) => {
  if (req.user) return res.redirect('/');
  res.render('register', { title: '用户注册', error: null, form: {}, msg: req.query.msg || null });
});

/** 处理注册：校验 -> 判重 -> 加密入库 -> 自动登录 */
router.post('/register', (req, res) => {
  const { username, email, password, confirm, phone = '', address = '' } = req.body;
  const form = { username, email, phone, address };

  if (!username || !email || !password) {
    return res.render('register', { title: '用户注册', error: '用户名、邮箱和密码均为必填项', form, msg: null });
  }
  if (password.length < 6) {
    return res.render('register', { title: '用户注册', error: '密码长度不能少于 6 位', form, msg: null });
  }
  if (password !== confirm) {
    return res.render('register', { title: '用户注册', error: '两次输入的密码不一致', form, msg: null });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.render('register', { title: '用户注册', error: '邮箱格式不正确', form, msg: null });
  }

  const exists = db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(username, email);
  if (exists) {
    return res.render('register', { title: '用户注册', error: '用户名或邮箱已被注册', form, msg: null });
  }

  // bcrypt 加盐哈希后存储，数据库中不保存明文密码
  const hash = bcrypt.hashSync(password, 10);
  const info = db
    .prepare('INSERT INTO users (username, email, password_hash, role, phone, address) VALUES (?, ?, ?, ?, ?, ?)')
    .run(username, email, hash, 'customer', phone, address);

  req.session.userId = info.lastInsertRowid;
  res.redirect('/');
});

/** 登录页面 */
router.get('/login', (req, res) => {
  if (req.user) return res.redirect('/');
  res.render('login', { title: '用户登录', error: null, form: {}, next: req.query.next || '/', msg: req.query.msg || null });
});

/** 处理登录 */
router.post('/login', (req, res) => {
  const { username, password } = req.body;
  const nextUrl = req.body.next || '/';

  if (!username || !password) {
    return res.render('login', { title: '用户登录', error: '请输入用户名和密码', form: { username }, next: nextUrl, msg: null });
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(username, username);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.render('login', { title: '用户登录', error: '用户名或密码错误', form: { username }, next: nextUrl, msg: null });
  }

  // 登录成功：把用户 id 写入会话
  req.session.userId = user.id;
  // 管理员登录后直接进入后台
  res.redirect(user.role === 'admin' && nextUrl === '/' ? '/admin' : nextUrl);
});

/** 注销：销毁会话并清空 Cookie */
router.get('/logout', requireLogin, (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.redirect('/');
  });
});

module.exports = router;
