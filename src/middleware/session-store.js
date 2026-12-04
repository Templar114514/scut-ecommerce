/**
 * 会话存储：把 express-session 的会话数据保存到 SQLite 文件中。
 *
 * 为什么自己实现而不用 connect-sqlite3：
 * connect-sqlite3 依赖原生模块 sqlite3，需要本地编译工具链；
 * 本项目统一使用 node-sqlite3-wasm（纯 WASM，无需编译），
 * 保证在任何服务器上 `npm install` 都能一次成功。
 */
const { Store } = require('express-session');
const { Database } = require('../db/driver');
const fs = require('fs');
const path = require('path');

class SqliteSessionStore extends Store {
  /**
   * @param {string} file 会话数据库文件路径
   */
  constructor(file) {
    super();
    fs.mkdirSync(path.dirname(file), { recursive: true });

    this.db = new Database(file);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        sid     TEXT PRIMARY KEY,
        sess    TEXT NOT NULL,
        expires INTEGER NOT NULL
      );
    `);

    // 定时清理过期会话
    this.cleanupTimer = setInterval(() => this.cleanup(), 15 * 60 * 1000);
    if (this.cleanupTimer.unref) this.cleanupTimer.unref();
  }

  /** 读取会话 */
  get(sid, cb) {
    try {
      const row = this.db.get('SELECT sess, expires FROM sessions WHERE sid = ?', [sid]);
      if (!row) return cb(null, null);
      if (row.expires && row.expires < Date.now()) {
        this.destroy(sid, () => cb(null, null));
        return cb(null, null);
      }
      cb(null, JSON.parse(row.sess));
    } catch (err) {
      cb(err);
    }
  }

  /** 写入 / 更新会话 */
  set(sid, session, cb) {
    try {
      const expires = session.cookie && session.cookie.expires
        ? new Date(session.cookie.expires).getTime()
        : Date.now() + 7 * 24 * 3600 * 1000;
      this.db.run(
        'INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?) ' +
        'ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires',
        [sid, JSON.stringify(session), expires]
      );
      cb && cb(null);
    } catch (err) {
      cb && cb(err);
    }
  }

  /** 删除会话（注销登录时调用） */
  destroy(sid, cb) {
    try {
      this.db.run('DELETE FROM sessions WHERE sid = ?', [sid]);
      cb && cb(null);
    } catch (err) {
      cb && cb(err);
    }
  }

  /** 定期清理过期会话 */
  cleanup() {
    try {
      this.db.run('DELETE FROM sessions WHERE expires < ?', [Date.now()]);
    } catch (err) {
      console.error('[session-store] 清理过期会话失败:', err.message);
    }
  }
}

module.exports = SqliteSessionStore;
