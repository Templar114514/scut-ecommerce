/**
 * Vercel Serverless 函数入口。
 *
 * Vercel 会把 api/ 目录下的文件打包成函数（/api/index.js → 路由 /api），
 * vercel.json 中的 rewrite 把站点所有请求转发到这里，
 * 由 Express 应用统一处理页面、接口与静态资源路由。
 */
module.exports = require('../src/app');
