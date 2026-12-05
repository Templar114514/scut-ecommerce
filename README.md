# SCUT 网上商城 —— 电子商务网站的设计、实现与在线部署

> 课程实验项目：设计并实现一个电子商务网站的开发和在线部署
>
> **学号**：202430451387　　**姓名**：施沛然　　**班级**：计科二班
> **代码托管地址**：https://github.com/Templar114514/scut-ecommerce
> **部署在线网站**：
> - Netlify（免费、免绑卡、**国内可访问**，演示主站）：`https://scut-ecommerce.netlify.app`
> - Vercel Hobby（免费、免绑卡，备用）：`https://scut-ecommerce-2333.vercel.app`
>   （Vercel 上项目名 `scut-ecommerce` 已被占用，故追加 `2333` 后缀；
>   `*.vercel.app` 在国内部分网络下被阻断，打不开时请用上面的 Netlify 主站）

---

## 一、项目简介

一个功能完整、可在线运行的轻量级电子商务网站，采用 **Node.js + Express + SQLite** 的前后端同构方案：

- **顾客侧**：注册 / 登录 / 注销、商品列表与关键字查询、商品详情、加入购物车、结算付款（自动）、下单后发送电子邮件确认收货、查看订单状态与历史订单；
- **销售侧**：商品目录的增删改查与上下架、订单管理与状态流转（已付款 → 已发货 → 已完成）、销售统计报表（趋势图 / 分类占比 / 热销榜）、客户管理、顾客浏览与购买日志记录。

技术特点：

- 零编译依赖：所有依赖均为纯 JavaScript 或 WebAssembly，`npm install` 在任何服务器上一次成功；
- 零外部 CDN：样式表、图表、占位图全部本地化，内网 / 离线环境同样正常显示；
- 数据持久化：SQLite 单文件数据库，便于备份与迁移；部署到无持久磁盘的 Serverless 平台时，
  冷启动会自动重新灌入种子数据，保证站点始终可演示。

## 二、技术选型

| 层次 | 技术 | 说明 |
| ---- | ---- | ---- |
| 运行时 | Node.js 18+ | Express 应用运行平台 |
| Web 框架 | Express 4 | 路由、中间件、静态资源、模板渲染 |
| 模板引擎 | EJS 3 | 服务端渲染，视图放在 `src/views` |
| 数据库 | SQLite（node-sqlite3-wasm） | 单文件数据库，WASM 版本无需编译工具链 |
| 会话 | express-session + 自定义 SQLite Store | 登录状态持久化到 `data/sessions.db` |
| 密码 | bcryptjs | 加盐哈希存储，数据库中不保存明文 |
| 邮件 | Nodemailer | SMTP 发送订单确认邮件；未配置时降级为本地发件箱 |
| 文件上传 | Multer | 后台商品图片上传 |
| 自动化测试 | Node 内置 fetch + 自研断言脚本 | 62 项接口级功能测试 |
| 界面测试截图 | puppeteer-core + 本机 Edge | 自动走通下单流程并截图 |

## 三、快速开始（本地运行）

```bash
# 1. 安装依赖
npm install

# 2. 初始化演示数据（可选，首次启动会自动写入种子数据）
npm run seed

# 3. 启动服务
npm start
```

打开 <http://127.0.0.1:3000> 即可访问。

### 测试账号

| 角色 | 用户名 | 口令 | 说明 |
| ---- | ------ | ---- | ---- |
| 顾客 | `alice` | `user123` | 已有历史订单，可直接查看订单与统计 |
| 顾客 | `bob` | `user123` | 同上 |
| 顾客 | `zhangsan` | `123456` | 同上 |
| 销售管理员 | `admin` | `admin123` | 可进入 `/admin` 后台 |

## 四、功能测试

```bash
npm run test:all      # 自动启停服务并执行全部功能测试（62 项）
npm run screenshot    # 自动走通下单流程并生成截图到 docs/screenshots/
```

测试使用独立的数据库文件（`data/test/`），与开发数据相互隔离，因此即使本机正开着服务，
`npm run test:all` 也能照常运行并得到稳定可复现的结果。

测试覆盖：注册登录注销、商品列表/查询/详情、购物车增删改、结算下单与库存校验、订单查询与确认收货、后台商品增删改查与上下架、订单状态流转、统计报表、客户管理、浏览/购买日志、邮件确认、越权访问拦截。

## 五、目录结构与文件说明

```
scut-ecommerce/
├── api/
│   └── index.js               # Vercel Serverless 函数入口：直接导出 Express 应用
├── netlify/
│   └── functions/
│       └── api.js             # Netlify Functions 函数入口：直接导出 Express 应用
├── src/
│   ├── app.js                 # Express 应用装配：中间件、路由、错误处理（供本地与 Serverless 共用）
│   ├── server.js              # 服务入口：监听端口启动 HTTP 服务（本地 / 自建服务器）
│   ├── config.js              # 全局配置（端口、会话、数据库路径、SMTP），支持环境变量覆盖
│   ├── db/
│   │   ├── driver.js          # SQLite 驱动适配层（统一参数绑定、失效锁清理、退出释放）
│   │   ├── index.js           # 数据库连接、建表、常用查询 helpers、事务封装
│   │   ├── schema.sql         # 全部数据表结构定义（8 张表）
│   │   └── seed.js            # 种子数据：4 个用户、12 个商品、8 笔历史订单、行为日志
│   ├── middleware/
│   │   ├── auth.js            # 认证与权限：注入当前用户、未登录拦截、管理员校验
│   │   └── session-store.js   # 基于 SQLite 的会话存储（自研，替代原生依赖）
│   ├── routes/
│   │   ├── auth.js            # 注册 / 登录 / 注销
│   │   ├── shop.js            # 首页、商品列表与查询、商品详情、购物车、结算下单
│   │   ├── order.js           # 我的订单、订单详情、确认收货
│   │   └── admin.js           # 销售后台：看板统计、商品管理、订单管理、客户管理、日志、发件箱
│   ├── services/
│   │   ├── order.js           # 订单核心业务：事务下单、库存扣减、订单状态流转
│   │   └── mailer.js          # 邮件服务：订单确认邮件模板与发送（支持离线发件箱降级）
│   └── views/                 # EJS 视图
│       ├── partials/          # 公共头部 / 页脚
│       ├── home.ejs           # 首页
│       ├── product-list.ejs   # 商品列表与查询结果
│       ├── product-detail.ejs # 商品详情
│       ├── cart.ejs           # 购物车
│       ├── checkout.ejs       # 订单结算
│       ├── order-success.ejs  # 下单成功
│       ├── orders.ejs         # 我的订单
│       ├── order-detail.ejs   # 订单详情
│       ├── login.ejs          # 登录
│       ├── register.ejs       # 注册
│       ├── error.ejs          # 错误页
│       └── admin/             # 后台视图：看板、商品、订单、客户、日志、发件箱
├── public/
│   ├── css/style.css          # 全站样式（手写，不依赖 CDN）
│   ├── img/seed/              # 商品占位图（SVG，自动生成）
│   └── uploads/               # 后台上传的商品图片
├── test/
│   ├── smoke-test.js          # 62 项接口级功能测试
│   ├── run-all.js             # 一键启停服务的测试入口
│   └── screenshot.js          # 浏览器端功能测试截图脚本
├── docs/
│   ├── DEPLOY.md              # 部署详解（Netlify / Vercel / Docker 自建）
│   └── screenshots/           # 功能测试截图（报告用）
├── Dockerfile                 # 容器镜像定义
├── vercel.json                # Vercel 平台部署配置（Serverless 函数与路由改写）
├── netlify.toml               # Netlify 平台部署配置（函数目录、附带文件、路由重写）
├── Procfile                   # 平台进程声明
├── .env.example               # 环境变量示例
└── package.json
```

## 六、数据表设计

| 表名 | 用途 | 主要字段 |
| ---- | ---- | -------- |
| `users` | 用户（顾客 / 管理员） | username, email, password_hash, role, phone, address |
| `products` | 商品目录 | name, category, price, stock, image, on_sale, sales_count |
| `orders` | 订单主表 | order_no, user_id, total, status, receiver, phone, address |
| `order_items` | 订单明细 | order_id, product_id, product_name, price, quantity |
| `cart_items` | 购物车 | user_id, product_id, quantity（同一商品唯一约束） |
| `view_logs` | 顾客浏览日志 | user_id, product_id, viewed_at |
| `purchase_logs` | 顾客购买日志 | user_id, product_id, quantity, order_no |
| `mail_outbox` | 邮件发件箱 | to_email, subject, body, status |

## 七、订单状态机

```
已付款(paid) ──销售发货──> 已发货(shipped) ──顾客确认收货──> 已完成(completed)
     │
     └──销售取消──> 已取消(cancelled)
```

## 八、在线部署

详见 [`docs/DEPLOY.md`](docs/DEPLOY.md)，提供三种方案：

| 方案 | 地址 | 费用 | 特点 |
| ---- | ---- | ---- | ---- |
| **Netlify**（推荐，演示主站） | `https://scut-ecommerce.netlify.app` | 免费、免绑卡 | `*.netlify.app` 在国内可正常访问 |
| **Vercel Hobby**（备用） | `https://scut-ecommerce-2333.vercel.app` | 免费、免绑卡 | `*.vercel.app` 在国内部分网络下被阻断 |
| **Docker 自建** | 服务器 IP / 自有域名 | 服务器费用 | 数据持久、国内访问最快 |

> **为什么多部署一份 Netlify**：实测本机所在网络对 `*.vercel.app` 存在 DNS 污染与
> TLS SNI 阻断（解析结果被指向无关 IP，直连真实 IP 也会被 RST 重置），
> 而 `*.netlify.app` 可以正常访问。为了保证课堂现场演示时用国内网络也能打开，
> 项目同时提供 Netlify 部署配置（`netlify.toml` + `netlify/functions/api.js`），
> 两份部署共用同一份 `src/app.js` 应用代码。

### 免费 Serverless 方案的两个限制（务必了解）

1. **没有持久磁盘**：Vercel / Netlify 的函数运行时只提供临时文件系统，函数实例回收或重新部署后
   `data/shop.db` 会丢失。本项目已做处理——**冷启动时检测到数据库为空会自动重新写入种子数据**
   （商品、演示账号、历史订单等），因此站点随时打开都有完整可演示的数据。
   课堂演示中现场新建的订单，在实例回收后不会保留；如需长期保存业务数据，可改用
   对象存储 / KV 存放数据库快照，或按 `docs/DEPLOY.md` 的 Docker 方案自建带持久磁盘的服务器。
2. **冷启动有延迟**：函数长时间未被访问会被回收，下次访问需要重新初始化运行时（约 1 秒）。
   课堂演示前建议提前访问一次把函数唤醒。

> 邮件发送：未配置 `SMTP_*` 环境变量时，系统运行在「离线发件箱」模式——订单确认邮件写入
> `mail_outbox` 表，可在后台 `/admin/mail` 中查看，下单流程不受影响；这是免费方案下推荐的做法。

## 九、参考文献

1. Express 官方文档：<https://expressjs.com/>
2. EJS 模板引擎：<https://ejs.co/>
3. SQLite 官方文档：<https://www.sqlite.org/docs.html>
4. node-sqlite3-wasm：<https://github.com/waqasjar/node-sqlite3-wasm>
5. Nodemailer 文档：<https://nodemailer.com/>
6. express-session 文档：<https://github.com/expressjs/session>
7. Vercel 部署文档：<https://vercel.com/docs>
8. 《Web 应用程序开发》课程讲义
