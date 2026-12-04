# 在线部署详解

本项目为标准 Node.js 应用，部署时不需要任何编译工具链。
下面给出两种方案：**Vercel（免费、免绑卡，推荐）** 与 **云服务器 + Docker（数据持久、国内访问最快）**。

> 为什么不再用 Render / Railway：这两个平台的免费方案都需要先绑定信用卡（Render 会做
> $29 预授权、Railway 需要绑定支付方式），没有信用卡就无法开通。Vercel 的 Hobby 免费方案
> 注册即可用，全程不需要绑定任何支付方式。

---

## 方案一：Vercel Hobby（免费、免绑卡，推荐，适合课程演示）

Vercel Hobby 免费方案提供：每月 100 GB 流量、100 万次函数调用、自动 HTTPS、
`*.vercel.app` 免费域名，**注册即可使用，无需绑定信用卡**。

站点以 **Serverless 函数** 方式运行：`api/index.js` 导出 Express 应用，
`vercel.json` 把所有请求改写到该函数，静态资源（CSS / 图片）由 Vercel CDN 直接分发。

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
2. 部署到自己的云服务器（见方案二），此时 SMTP 端口不受平台限制；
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

## 方案二：云服务器 + Docker（国内访问最快、数据持久）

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
