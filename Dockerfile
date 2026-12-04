# ============================================================
#  电子商务网站 —— Docker 镜像
#  依赖全部为纯 JS / WASM，镜像构建无需任何编译工具链
# ============================================================
FROM node:18-alpine

# 时区与中文支持
ENV TZ=Asia/Shanghai \
    NODE_ENV=production

WORKDIR /opt/app

# 先拷贝依赖清单，利用 Docker 层缓存加速重建
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund

# 拷贝源码
COPY . .

# 数据目录（SQLite 数据库与会话文件存放位置）
RUN mkdir -p /opt/app/data /opt/app/public/uploads

EXPOSE 3000

# 以非 root 用户运行
RUN chown -R node:node /opt/app
USER node

CMD ["node", "src/server.js"]
