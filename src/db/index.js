/**
 * 数据库访问层：使用 node-sqlite3-wasm（SQLite 官方 C 代码编译为 WebAssembly）。
 * 之所以不用原生 better-sqlite3：本机没有 Visual Studio 编译工具，无法编译原生模块；
 * WASM 版本无需任何编译，且接口与 better-sqlite3 基本一致，直接读写 .db 文件。
 *
 * 启动时自动建表，并对外暴露 db / helpers。
 */
const fs = require('fs');
const path = require('path');
const { Database } = require('./driver');
const config = require('../config');

// 确保数据目录存在
fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });

const db = new Database(config.dbFile);

// 打开外键约束，保证引用完整性
db.exec('PRAGMA foreign_keys = ON');

/**
 * 事务包装器：把一组写操作包成原子操作，失败自动回滚。
 * 用法： const tx = db.transaction((a, b) => { ... });  tx(1, 2);
 */
function transaction(fn) {
  return function wrapped(...args) {
    db.exec('BEGIN');
    try {
      const result = fn.apply(null, args);
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch (e) { /* 忽略回滚异常，抛出原始错误 */ }
      throw err;
    }
  };
}

// 执行建表脚本
const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

/** 判断数据库中是否已有用户（用于判断是否需要初始化种子数据） */
function isEmpty() {
  return db.get('SELECT COUNT(*) AS c FROM users').c === 0;
}

/** 常用查询的便捷封装 */
const helpers = {
  /**
   * 分页查询商品
   * @param {{keyword?:string, category?:string, onlyOnSale?:boolean, sort?:string, limit?:number, offset?:number}} opts
   */
  listProducts({ keyword = '', category = '', onlyOnSale = true, sort = 'default', limit = 50, offset = 0 } = {}) {
    const where = [];
    const params = [];

    if (onlyOnSale) where.push('on_sale = 1');
    if (category) {
      where.push('category = ?');
      params.push(category);
    }
    if (keyword) {
      where.push('(name LIKE ? OR description LIKE ? OR category LIKE ?)');
      const kw = `%${keyword}%`;
      params.push(kw, kw, kw);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    // 排序：默认（最新在前）、价格升/降、销量
    const orderSql = {
      default: 'on_sale DESC, created_at DESC, id DESC',
      price_asc: 'price ASC',
      price_desc: 'price DESC',
      sales: 'sales_count DESC'
    }[sort] || 'on_sale DESC, created_at DESC, id DESC';

    const list = db.all(
      `SELECT * FROM products ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const total = db.get(`SELECT COUNT(*) AS c FROM products ${whereSql}`, params).c;

    return { list, total };
  },

  /** 所有商品分类（去重） */
  categories() {
    return db.all('SELECT DISTINCT category FROM products ORDER BY category').map((r) => r.category);
  },

  /** 商品分类数量统计 */
  categoryStats() {
    return db.all('SELECT category, COUNT(*) AS count FROM products GROUP BY category ORDER BY count DESC');
  }
};

module.exports = { db, helpers, isEmpty, transaction };

// 进程退出时关闭数据库，释放驱动持有的文件锁
function closeDb() {
  try {
    db.close();
  } catch (e) {
    /* 忽略关闭异常 */
  }
}
process.on('exit', closeDb);
