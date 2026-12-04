/**
 * 一键测试：自动启动服务 -> 运行功能测试 -> 关闭服务。
 *
 * 运行方式： npm run test:all
 */
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');

const PORT = process.env.TEST_PORT || 3111;
const BASE = `http://127.0.0.1:${PORT}`;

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
  console.log(`[test] 启动测试服务（端口 ${PORT}）...`);
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'test' },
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
