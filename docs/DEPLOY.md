# 在线部署详解

本项目为标准 Node.js 应用，部署时不需要任何编译工具链。
下面给出三种方案：**Netlify（免费、免绑卡、国内可访问，推荐）**、
**Vercel Hobby（免费、免绑卡，备用）** 与 **云服务器 + Docker（数据持久、国内访问最快）**。

> 为什么不再用 Render / Railway：这两个平台的免费方案都需要先绑定信用卡（Render 会做
> $29 预授权、Railway 需要绑定支付方式），没有信用卡就无法开通。Vercel Hobby 与 Netlify
> 的免费方案注册即可用，全程不需要绑定任何支付方式。

> 为什么准备了两份 Serverless 配置：实测本机所在网络对 `*.vercel.app` 存在 DNS 污染与
> TLS SNI 阻断（域名被解析到无关 IP，直连真实 IP 也会被 RST 重置），而 `*.netlify.app`
> 访问正常。为了保证课堂现场用国内网络也能打开演示地址，项目同时提供 Netlify 部署配置，
> 两份部署**共用同一份 `src/app.js` 应用代码**，不存在两份实现不一致的问题。

---

## 方案一：Netlify（免费、免绑卡、国内可访问，推荐作为演示主站）

Netlify 免费方案提供：每月 100 GB 流量、125 000 次函数调用、自动 HTTPS、
`*.netlify.app` 免费域名，**注册即可使用，无需绑定信用卡**。

站点以 **Netlify Functions** 方式运行：`netlify/functions/api.js` 导出 Express 应用，
`netlify.toml` 把所有请求重写到该函数；`publish = "public"` 目录里的静态文件由 Netlify CDN 直接分发。

### 步骤 1：把代码推送到 GitHub

同下文 Vercel 方案的步骤 1（仓库地址 <https://github.com/Templar114514/scut-ecommerce>），
推送前确认 `README.md` 顶部的 **学号、姓名、班级** 已填写（实验要求）。

### 步骤 2：创建站点（本次实际采用官方 CLI）

1. 打开 <https://app.netlify.com>，使用 **GitHub 账号**登录（也可直接用邮箱注册）；
2. 安装官方 CLI 并登录授权：

   ```bash
   npm install -g netlify-cli
   netlify login        # 会打开浏览器完成授权
   ```

3. 创建站点（也可以在网页端 **Add new site → Import an existing project** 导入仓库，效果相同）：

   ```bash
   netlify sites:create --name scut-ecommerce
   # 得到 https://scut-ecommerce.netlify.app
   ```

### 步骤 3：配置环境变量

```bash
netlify env:set SESSION_SECRET <一段随机长字符串>   # 会话签名密钥，必填
netlify env:set SITE_URL https://scut-ecommerce.netlify.app
netlify env:set NODE_ENV production
```

（也可在网页端 **Site configuration → Environment variables** 中添加。）

> 数据库与上传目录不用手动配置：程序检测到 Serverless 环境
> （`AWS_LAMBDA_FUNCTION_NAME`）后，会自动把 SQLite 数据库放到 `/tmp/data/`、
> 上传图片放到 `/tmp/uploads/`、种子商品图放到 `/tmp/seed-img/`。

### 步骤 4：生产部署

```bash
netlify deploy --prod
```

构建命令、发布目录、函数目录、打包器与路由改写均由 `netlify.toml` 自动指定，
平台依次执行：`npm install --omit=dev` → 用 nft 打包器打函数包 → 上传静态资源与函数 → 部署上线。

> ⚠️ **新建站点默认是「需要登录」的私有状态**：直接访问会返回 401 并跳转
> Netlify 授权页。需在 **Site configuration → Site access** 中改为 **Public**，
> 任何访客才能直接打开（本项目部署时踩过此坑）。

### 步骤 5：了解 netlify.toml 与函数入口的作用

```toml
[build]
  command = "npm install --omit=dev --no-audit --no-fund"
  publish = "public"

[functions]
  directory = "netlify/functions"
  # 用 nft 打包器而不是默认的 esbuild：esbuild 会把依赖内联进单个文件，
  # 运行时用 __dirname 读取的 .wasm 二进制就找不到了
  node_bundler = "nft"
  included_files = ["src/views/**", "src/db/schema.sql", "public/**",
                    "node_modules/node-sqlite3-wasm/dist/*.wasm"]

[[redirects]]
  from = "/*"
  to = "/.netlify/functions/api/:splat"
  status = 200
```

- `included_files` 是**打包器追踪不到、但运行时才读取**的文件，必须显式带上：
  EJS 视图（`src/views/**`）、建表脚本（`src/db/schema.sql`）、
  静态资源（`public/**`）与 SQLite 的 WASM 二进制（`node-sqlite3-wasm/dist/*.wasm`）。
  漏掉 WASM 时函数会在启动阶段直接报 `ENOENT`。
- `[[redirects]]` 把所有请求交给 Express 处理；Netlify 会先匹配静态文件，
  命中的直接由 CDN 返回，未命中的才走这条重写；`:splat` 把原始路径转发给函数。

> ⚠️ **函数入口必须用 serverless-http 适配**：Vercel 允许把 Express 应用直接
> 导出为 handler，Netlify 则只接受 `(event, context) => ({statusCode, body, ...})`
> 形式——直接导出 Express 会在线上返回 502
> （`error decoding lambda response: invalid status code returned from lambda: 0`）。
> 因此 `netlify/functions/api.js` 用 `serverless-http` 包了一层
> （`exports.handler = serverless(app)`），这也是 `package.json` 依赖它的原因。

### 步骤 6：验证部署

浏览器访问 <https://scut-ecommerce.netlify.app>，用 `admin / admin123` 登录后台，
使用 `alice / user123` 登录顾客端完成一次下单，再到 `/admin/mail` 查看订单确认邮件。

### Netlify 免费方案的两个限制（务必了解）

1. **没有持久磁盘**：函数运行时只提供临时文件系统，实例被回收或重新部署后
   `/tmp/data/shop.db` 会丢失。本项目已做处理——**冷启动时检测到数据库为空会自动重新写入
   种子数据**，站点随时打开都有完整可演示的数据；课堂现场新建的订单在实例回收后不会保留。
2. **冷启动有延迟**：函数长时间未被访问会被回收，下次访问需要重新初始化运行时（约 1 秒），
   课堂演示前建议提前访问一次把函数唤醒。

> 另：Netlify 免费方案仅允许个人非商业用途，课程实验项目符合该要求。

---

## 方案二：Vercel Hobby（免费、免绑卡，备用方案）

Vercel Hobby 免费方案提供：每月 100 GB 流量、100 万次函数调用、自动 HTTPS、
`*.vercel.app` 免费域名，**注册即可使用，无需绑定信用卡**。

站点以 **Serverless 函数** 方式运行：`api/index.js` 导出 Express 应用，
`vercel.json` 把所有请求改写到该函数，静态资源（CSS / 图片）由 Vercel CDN 直接分发。

> ⚠️ **国内访问提示**：实测部分国内网络对 `*.vercel.app` 存在 DNS 污染与 SNI 阻断，
> 域名会解析到无关 IP，直连真实 IP 也会被重置。因此本项目把 **Netlify 作为演示主站**、
> Vercel 作为备用地址；若你的网络能正常打开 `*.vercel.app`，两者功能完全一致
> （共用同一份 `src/app.js`）。

### 步骤 1：把代码推送到 GitHub

```bash
cd ecommerce-site
git init
git add .
git commit -m "feat: 电子商务网站初始版本"
git branch -M main
git remote add origin https://github.com/<你的用户名>/scut-ecommerce.git
git push -u origin main
```

> 推送前请确认 `README.md` 顶部的 **学号、姓名、班级** 已填写（实验要求）。

### 步骤 2：在 Vercel 导入仓库

1. 打开 <https://vercel.com>，使用 **GitHub 账号**登录（也可直接用邮箱注册）；
2. 首页点击 **Add New… → Project**；
3. 选择刚才推送的 `scut-ecommerce` 仓库，点击 **Import**；
4. 在项目设置页确认：

   | 字段 | 填写内容 |
   | ---- | -------- |
   | Framework Preset | `Other` |
   | Root Directory | 仓库根目录（留空即可） |
   | Build Command | 留空（`vercel.json` 中已用 `installCommand` 指定依赖安装命令） |
   | Output Directory | 留空 |

5. 点击 **Deploy**。

### 步骤 3：配置环境变量

在项目的 **Settings → Environment Variables** 中添加：

| Key | Value | 说明 |
| --- | ----- | ---- |
| `SESSION_SECRET` | 一段随机长字符串（如 `openssl rand -hex 32` 的结果） | 会话签名密钥，必填 |
| `SITE_URL` | `https://scut-ecommerce-2333.vercel.app` | 邮件正文中的站点链接，改成实际域名 |
| `NODE_ENV` | `production` | 生产模式（关闭访问日志） |

保存后需要 **Redeploy** 一次，环境变量才会生效。

> 数据库与上传目录不用手动配置：程序检测到 Vercel 环境（`VERCEL=1`）后，
> 会自动把 SQLite 数据库放到 `/tmp/data/`、上传图片放到 `/tmp/uploads/`。

### 步骤 4：查看构建日志

Vercel 会依次执行：

```
Installing dependencies...
npm install --omit=dev --no-audit --no-fund
✓ Compiled api/index.js
Ready! Deployment complete
```

函数首次启动时会检测到数据库为空，**自动写入种子数据**（4 个用户、12 个商品、8 笔历史订单），
因此打开网页就能看到完整的商品列表与统计报表。

如果日志提示找不到 EJS 视图、`schema.sql` 或 `node-sqlite3-wasm.wasm`，
说明函数打包时漏掉了这些文件——`vercel.json` 中
`functions.api/index.js.includeFiles` 已包含 `src/views/**`、`src/db/schema.sql`、
`public/**` 与 `node_modules/node-sqlite3-wasm/dist/*.wasm`。

> 注意：`includeFiles` 必须是**字符串**（平台按 JSON Schema 校验，写成数组会报
> `should be string`），多个通配符用花括号合并成一个字符串即可。

### 步骤 5：验证部署

浏览器访问 `https://scut-ecommerce-2333.vercel.app`（Vercel 上项目名 `scut-ecommerce` 已被占用，
因此创建时在末尾追加了 `2333`，访问域名随之变为 `scut-ecommerce-2333.vercel.app`），
用 `admin / admin123` 登录后台，使用 `alice / user123` 登录顾客端完成一次下单，
再到 `/admin/mail` 查看订单确认邮件。

### 关于免费方案的两个限制（务必了解）

1. **没有持久磁盘**：Vercel 的 Serverless 运行时只提供临时文件系统，函数实例被回收或
   重新部署后，`/tmp/data/shop.db` 会丢失。本项目已做处理——**冷启动时检测到数据库为空
   会自动重新写入种子数据**，站点随时打开都有完整可演示的数据。
   课堂演示中现场新建的订单在实例回收后不会保留；若需长期保存业务数据，见文末「数据持久化的进一步方案」。
2. **冷启动有延迟**：函数长时间未被访问会被回收，下次访问需要重新初始化运行时（约 1 秒）。
   课堂演示前建议提前访问一次把函数唤醒。

> 另：Hobby 方案仅允许个人非商业用途，课程实验项目符合该要求。

### 关于邮件发送

未配置 `SMTP_*` 环境变量时，系统运行在「离线发件箱」模式——订单确认邮件写入 `mail_outbox` 表，
可在后台 `/admin/mail` 中查看，**下单流程不受影响**。这是免费方案下推荐的做法。

若确实需要真实邮件，有三条路：

1. 改用 **HTTPS 邮件 API**（Resend / SendGrid / Postmark / Brevo 等，走 443 端口，任何套餐都不受限），
   需要改写 `src/services/mailer.js` 中的 transporter 创建逻辑；
2. 部署到自己的云服务器（见方案三），此时 SMTP 端口不受平台限制；
3. 升级到 Vercel 的付费方案后按平台出站端口策略配置 `SMTP_*` 环境变量。

### 数据持久化的进一步方案（可选）

若希望订单等业务数据长期保留，可在 Vercel 上接入 **Blob 存储**（Hobby 方案免费赠送 1 GB，
同样免绑卡）：

1. 项目 **Storage** 页签 → **Create Database** → 选 **Blob** → 复制生成的 `BLOB_READ_WRITE_TOKEN`；
2. 在 `src/db/` 下新增快照模块：程序启动时若本地数据库为空，则从 Blob 下载最近一次快照恢复；
   每次写库后延迟几秒把数据库文件重新上传覆盖；
3. 把 `BLOB_READ_WRITE_TOKEN` 加入环境变量并重新部署。

课程演示一般不需要这一步，本项目默认采用「冷启动自动灌种子数据」的方案。

---

## 方案三：云服务器 + Docker（国内访问最快、数据持久）

适用于有阿里云 / 腾讯云 ECS 主机的同学，数据库与上传图片都落在自己的磁盘上，长期不丢。

### 步骤 1：安装 Docker

```bash
# Ubuntu / Debian
sudo apt update && sudo apt install -y docker.io
sudo systemctl enable --now docker
```

### 步骤 2：构建并运行镜像

```bash
# 在项目根目录执行
docker build -t scut-ecommerce:1.0 .

# 后台运行，映射端口 3000，并把数据目录挂载到宿主机持久化
docker run -d --name scut-ecommerce \
  -p 3000:3000 \
  -v $(pwd)/data:/opt/app/data \
  -v $(pwd)/public/uploads:/opt/app/public/uploads \
  -e SESSION_SECRET=请替换为随机长字符串 \
  -e SITE_URL=http://<你的服务器IP>:3000 \
  --restart always \
  scut-ecommerce:1.0
```

### 步骤 3：使用 docker-compose（可选，更简洁）

```bash
docker compose up -d
```

### 步骤 4：配置 Nginx 反向代理与域名（可选）

```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/ecommerce /etc/nginx/sites-enabled/
sudo nginx -s reload
```

### 步骤 5：开放安全组

在云服务器控制台的安全组中放行 80 / 443 端口（以及测试用的 3000 端口）。

---

## 部署后的验收清单

| 检查项 | 期望结果 |
| ------ | -------- |
| 访问首页 | 显示商品卡片与分类导航，无 500 错误 |
| 注册新账号 | 注册成功并自动登录 |
| 加入购物车 → 结算 → 下单 | 生成 `SO…` 订单号，购物车被清空 |
| `/orders` | 能看到刚才的订单与状态 |
| 后台 `/admin` | 显示销售额、趋势图、热销榜等统计 |
| `/admin/products` | 能新增、修改、删除商品 |
| `/admin/mail` | 能看到订单确认邮件记录 |
| 越权访问 | 顾客访问 `/admin` 返回 403 |
