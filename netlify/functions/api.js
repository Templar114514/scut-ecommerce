/**
 * Netlify Functions 入口。
 *
 * Netlify 会把 netlify/functions/ 下的每个文件打包成一个函数，
 * netlify.toml 中的重定向把站点所有请求转发到 /.netlify/functions/api。
 *
 * 与 Vercel 不同，Netlify 的函数运行时只接受
 * (event, context) => ({statusCode, body, ...}) 形式的 handler，
 * 不能把 Express 应用直接导出为 handler（会报
 * "invalid status code returned from lambda: 0" 的 502），
 * 因此这里用 serverless-http 适配层把 Lambda 事件转成 Node 原生 req/res，
 * 再交给 src/app.js 这份唯一的应用装配代码处理。
 */
const serverless = require('serverless-http');
const app = require('../../src/app');

const handler = serverless(app);

// 重定向转发时部分事件的 path 带 /.netlify/functions/api 前缀，
// 剥掉后再交给 Express，保证 req.path 与原始请求一致。
const FUNCTION_PREFIX = '/.netlify/functions/api';

exports.handler = async (event, context) => {
  if (event.path && event.path.startsWith(FUNCTION_PREFIX)) {
    event = { ...event, path: event.path.slice(FUNCTION_PREFIX.length) || '/' };
  }
  return handler(event, context);
};
