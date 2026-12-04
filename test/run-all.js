/**
 * 一键测试：自动启动服务 -> 运行功能测试 -> 关闭服务。
 *
 * 运行方式： npm run test:all
 */
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');

const PORT = process.env.TEST_PORT || 3111;
const BASE = `http://127.0.0.1:${PORT}`;

// 测试使用独立的数据库文件，与开发/生产数据隔离，
// 这样即使本机正开着服务（占用 data/shop.db 的文件锁），测试也能照常运行。
const TEST_DIR = path.join(__dirname, '..', 'data', 'test');
const TEST_DB = path.join(TEST_DIR, 'shop.db');
const TEST_SESSION_DB = path.join(TEST_DIR, 'sessions.db');

/** 等待服务端口就绪 */
function waitForServer(timeout = 20000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tryConnect = () => {
      const req = http.get(BASE + '/', (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeout) reject(new Error('服务启动超时'));
        else setTimeout(tryConnect, 300);
      });
    };
    tryConnect();
  });
}

(async () => {
  // 清空上一次的测试数据，保证每次回归都从同样的种子状态开始
  try {
    fs.rmSync(TEST_DIR, { recursive: true, force: true });
  } catch (err) {
    console.warn(`[test] 清理测试数据目录失败（可能有残留进程占用）：${err.message}`);
  }
  fs.mkdirSync(TEST_DIR, { recursive: true });

  console.log(`[test] 启动测试服务（端口 ${PORT}，独立测试库 data/test）...`);
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
    env: {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: 'test',
      DB_FILE: TEST_DB,
      SESSION_DB_FILE: TEST_SESSION_DB
    },
    stdio: 'inherit'
  });

  let code = 1;
  try {
    await waitForServer();
    console.log('[test] 服务已就绪，开始执行功能测试\n');
    const test = spawn(process.execPath, [path.join(__dirname, 'smoke-test.js')], {
      env: { ...process.env, BASE_URL: BASE },
      stdio: 'inherit'
    });
    code = await new Promise((resolve) => test.on('exit', resolve));
  } catch (err) {
    console.error('[test] 执行出错：', err.message);
  } finally {
    server.kill('SIGTERM');
    // 等待服务完全退出，释放数据库锁
    await new Promise((resolve) => {
      server.on('exit', resolve);
      setTimeout(resolve, 3000);
    });
  }
  process.exit(code);
})();
