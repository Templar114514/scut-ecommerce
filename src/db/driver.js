/**
 * SQLite 驱动适配层。
 *
 * 1) node-sqlite3-wasm 的绑定参数要求写成数组（run([a, b])），
 *    而 better-sqlite3 的写法是 run(a, b)。这里做一层薄包装，
 *    让业务代码可以使用更常见、可读性更好的可变参数写法。
 *
 * 2) 该驱动使用自定义 VFS，用 `<数据库文件>.lock` 目录实现文件锁。
 *    如果进程异常退出没有关闭数据库，锁目录会残留，导致下次启动报
 *    "database is locked"。这里在启动时检测并清理失效锁，
 *    同时在进程退出时主动关闭数据库释放锁。
 */
const fs = require('fs');
const path = require('path');
const { Database: RawDatabase } = require('node-sqlite3-wasm');

/** 把可变参数统一成驱动需要的"单个 values 参数" */
function normalize(args) {
  if (args.length === 0) return undefined;
  if (args.length === 1) return args[0];
  return args;
}

/** 判断某个进程是否还活着 */
function isProcessAlive(pid) {
  try {
    process.kill(pid, 0); // 发送 0 号信号只做存在性检查
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

/** 清理失效的锁目录（进程已退出的残留锁） */
function clearStaleLock(file) {
  const lockDir = `${file}.lock`;
  if (!fs.existsSync(lockDir)) return;

  let pid = null;
  try {
    pid = parseInt(fs.readFileSync(path.join(lockDir, 'owner.pid'), 'utf8').trim(), 10);
  } catch (e) {
    pid = null;
  }

  if (pid && pid !== process.pid && isProcessAlive(pid)) {
    throw new Error(`数据库文件被进程 ${pid} 占用，请先结束该进程后再启动服务。`);
  }

  try {
    fs.rmSync(lockDir, { recursive: true, force: true });
    console.warn(`[db] 已清理失效的数据库锁目录：${lockDir}`);
  } catch (e) {
    console.warn(`[db] 清理锁目录失败：${e.message}`);
  }
}

/** 在锁目录中记录当前进程 PID，便于下次启动判断锁是否失效 */
function stampOwner(file) {
  const lockDir = `${file}.lock`;
  try {
    if (!fs.existsSync(lockDir)) return;
    const pidFile = path.join(lockDir, 'owner.pid');
    const current = fs.existsSync(pidFile) ? fs.readFileSync(pidFile, 'utf8').trim() : '';
    if (current !== String(process.pid)) fs.writeFileSync(pidFile, String(process.pid));
  } catch (e) {
    /* 标记失败不影响主流程 */
  }
}

/** 预处理语句的包装 */
class Statement {
  constructor(raw, onWrite) {
    this.raw = raw;
    this.onWrite = onWrite;
  }

  /** 执行写入，返回 { changes, lastInsertRowid } */
  run(...args) {
    const info = this.raw.run(normalize(args));
    // 驱动返回 BigInt，这里统一转成 Number，避免会话序列化时报错
    if (info && typeof info.lastInsertRowid === 'bigint') {
      info.lastInsertRowid = Number(info.lastInsertRowid);
    }
    this.onWrite();
    return info;
  }

  /** 查询多行 */
  all(...args) {
    return this.raw.all(normalize(args));
  }

  /** 查询单行 */
  get(...args) {
    return this.raw.get(normalize(args));
  }

  /** 释放语句资源 */
  finalize() {
    this.raw.finalize();
  }
}

/** 数据库对象的包装 */
class Database {
  constructor(file) {
    clearStaleLock(file);
    this.file = file;
    this.raw = new RawDatabase(file);
    this.onWrite = () => stampOwner(file);
  }

  prepare(sql) {
    return new Statement(this.raw.prepare(sql), this.onWrite);
  }

  all(sql, ...args) {
    return this.raw.all(sql, normalize(args));
  }

  get(sql, ...args) {
    return this.raw.get(sql, normalize(args));
  }

  run(sql, ...args) {
    const info = this.raw.run(sql, normalize(args));
    if (info && typeof info.lastInsertRowid === 'bigint') {
      info.lastInsertRowid = Number(info.lastInsertRowid);
    }
    this.onWrite();
    return info;
  }

  exec(sql) {
    const res = this.raw.exec(sql);
    this.onWrite();
    return res;
  }

  close() {
    try {
      this.raw.close();
    } catch (e) {
      /* 忽略关闭异常 */
    }
  }

  get isOpen() {
    return this.raw.isOpen;
  }
}

module.exports = { Database, Statement, normalize, clearStaleLock };
