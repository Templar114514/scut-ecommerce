# 在线部署详解

本项目为标准 Node.js 应用，部署时不需要任何编译工具链，
下面给出三种方案：**Render（免费，推荐）**、**Railway**、**国内云服务器 + Docker**。

---

## 方案一：Render（免费，推荐，适合课程演示）

Render 提供免费 Web 服务，支持从 GitHub / Gitee 仓库直接构建部署。

### 步骤 1：把代码推送到代码托管平台

```bash
cd ecommerce-site
git init
git add .
git commit -m "feat: 电子商务网站初始版本"
git branch -M main
git remote add origin https://gitee.com/<你的用户名>/scut-ecommerce.git
git push -u origin main
```

> 推送前请确认 `README.md` 顶部的 **学号、姓名、班级** 已填写（实验要求）。

### 步骤 2：在 Render 创建 Blueprint

1. 打开 <https://render.com>，使用 GitHub / Gitee 账号登录；
2. 点击 **New + → Blueprint**；
3. 选择刚才推送的仓库，Render 会自动读取仓库根目录下的 `render.yaml`；
4. 在表单中填写：

   | 字段 | 填写内容 |
   | ---- | -------- |
   | Name | `scut-ecommerce` |
   | Region | `Singapore`（离国内网络较近） |
   | Instance Type | `Free` |
   | `SITE_URL` | 先留空，部署成功后再填实际域名 |

5. 点击 **Apply**。

### 步骤 3：查看构建日志

Render 会依次执行：

```
==> Build Command
$ npm install --omit=dev --no-audit --no-fund
==> Deploy
Web Service connected
```

首次启动时，服务检测到数据库为空，会自动写入种子数据（4 个用户、12 个商品、8 笔历史订单），
因此打开网页就能看到完整的商品列表与统计报表。

### 步骤 4：配置环境变量

在 Render 控制台的 **Environment** 页面添加：

| Key | Value | 说明 |
| --- | ----- | ---- |
| `SITE_URL` | `https://scut-ecommerce.onrender.com` | 邮件正文中的站点链接（改成实际域名） |
| `SESSION_SECRET` | 平台已自动生成 | 会话密钥，Blueprint 中 `generateValue: true` |
| `DB_FILE` | `/opt/render/project/src/data/shop.db` | 业务数据库路径 |

> `SITE_URL` 与 `SESSION_SECRET` 在 Blueprint 中已声明（`SESSION_SECRET` 由平台随机生成），
> 只有 `SITE_URL` 需要部署成功后手动填一次。

### 关于邮件发送的重要限制（务必阅读）

**Render 免费实例会封锁出站 SMTP 端口 25、465、587**（2025-09-26 起全区域生效；
付费实例只封锁 25）。封锁方式是**静默丢包**，因此：

- 配置了 `SMTP_*` 环境变量后，邮件**不会**真正发出去，请求会一直等到超时；
- 本项目为此做了两点处理：
  1. nodemailer 显式设置了 10 秒连接超时（`src/services/mailer.js`），失败会快速暴露；
  2. 发送失败时自动把邮件写入 `mail_outbox` 表并标记为 `failed: ...`，
     **下单流程本身不受影响**，后台 `/admin/mail` 仍能看到邮件内容。

因此在 Render 免费实例上，**请不要配置 `SMTP_*` 环境变量**，
让系统运行在「离线发件箱」模式即可 —— 下单后到 `/admin/mail` 查看订单确认邮件，
功能演示完全正常。

若确实需要真实邮件，有三条路：

1. **升级到 Render 付费实例**（`plan: starter` 等），此时 465 / 587 端口可用，
   只需在 Environment 中补上 `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` /
   `SMTP_USER` / `SMTP_PASS` / `MAIL_FROM`；
2. **改用 HTTPS 邮件 API**（Resend / SendGrid / Postmark / Brevo 等，走 443 端口，任何套餐都不受限），
   需要改写 `src/services/mailer.js` 中的 transporter 创建逻辑；
3. **部署到自己的云服务器**（见方案三），此时 SMTP 端口不受平台限制，
   按方案三配置 `.env` 即可真实发信。

### 步骤 5：验证部署

浏览器访问 `https://scut-ecommerce.onrender.com`（若 `scut-ecommerce` 这个服务名已被占用，
平台会分配 `https://scut-ecommerce-xxxx.onrender.com` 形式的地址，以控制台显示的为准），
用 `admin / admin123` 登录后台，使用 `alice / user123` 登录顾客端完成一次下单，
再到 `/admin/mail` 查看订单确认邮件。

> **免费实例的休眠机制**：Render 免费实例在 15 分钟无访问后会休眠，
> 下次访问需要等待约 1 分钟完成冷启动才会返回页面。
> 课堂演示前最好提前访问一次把实例唤醒。

### 关于数据持久化（重要）

Render 免费版的文件系统是**临时的**，每次重新部署都会重置 `data/shop.db`。
两种应对方式：

1. **接受重置**（课程演示足够）：每次部署后自动重新写入种子数据；
2. **挂载持久化磁盘**（付费版）：在 `render.yaml` 中取消 `disk` 段落的注释，
   并把 `DB_FILE` 指向挂载路径：
   ```yaml
   disk:
     name: data
     mountPath: /opt/render/project/src/data
     sizeGB: 1
   ```

---

## 方案二：Railway

1. 打开 <https://railway.app>，用 GitHub 账号登录；
2. **New Project → Deploy from GitHub Repo**，选择本项目仓库；
3. Railway 检测到 `Procfile` 后自动使用 `web: node src/server.js` 启动；
4. 在 **Variables** 中添加 `SESSION_SECRET`（必填）与 `SITE_URL`；
5. 点击 **Settings → Generate Domain**，得到形如 `xxx.up.railway.app` 的公网地址。

> Railway 的免费额度已调整，若提示超出额度可改用方案一或方案三。

---

## 方案三：云服务器 + Docker（国内访问最快）

适用于有阿里云 / 腾讯云 ECS 主机的同学。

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
