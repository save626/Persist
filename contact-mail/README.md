# 官网联系表单邮件接口

个人官网「联系我」表单的后端：校验访客提交，用 QQ 邮箱 SMTP 发到站点主人邮箱。
前端只提交 JSON，SMTP 授权码只在服务器环境变量里。

> **当前接入状态（2026-12-03）**：线上个人首页已改为「邮箱地址一键复制」，不再渲染联系表单。因此本目录是保留的**可选独立邮件服务源码**，未接入当前线上首页；只有重新启用表单时才需要部署本服务。当前有效自动化测试为接口级 `test/e2e.mjs`，旧页面表单 UI 测试已归档，不作为本模块验收依据。

## 目录

```
contact-mail/
├─ src/server.mjs        # 接口本体（Fastify + nodemailer）
├─ test/e2e.mjs          # 接口级验证：假 SMTP 收信，13 项断言
├─ deploy/persist-contact.service  # systemd 单元
└─ .env.example          # 配置模板
```

## 一、你只需要做三件事

### 1. 拿 QQ 邮箱授权码

QQ 邮箱 → 设置 → 账号 → 「POP3/IMAP/SMTP/Exchange/CardDAV/CalDAV 服务」→ 开启 **SMTP 服务** → 按提示验证 → 得到 **16 位授权码**。

注意：授权码不是 QQ 登录密码，只显示一次，丢了重新生成；生成后旧码失效。

### 2. 服务器上放代码并配置

```bash
# 示例路径，可自行调整
sudo mkdir -p /opt/wpersist-contact
sudo rsync -av --exclude node_modules contact-mail/ /opt/wpersist-contact/
cd /opt/wpersist-contact
npm install --omit=dev
cp .env.example .env
sudo nano .env          # 填 SMTP_USER / SMTP_PASS / MAIL_TO
sudo chown -R www-data:www-data /opt/wpersist-contact
sudo chmod 600 /opt/wpersist-contact/.env
```

`.env` 关键三项：

```
SMTP_USER=2137153161@qq.com
SMTP_PASS=这里放16位授权码
MAIL_TO=2137153161@qq.com
```

### 3. 挂 systemd + Nginx

```bash
sudo cp deploy/persist-contact.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now persist-contact
systemctl status persist-contact --no-pager
curl -s 127.0.0.1:3100/healthz   # 期望 {"ok":true}
```

Nginx：现有配置里 `location /api/` 已经反代到 3000（Persist 产品服务）。
给联系接口加一条**精确匹配**，放在那个前缀块之前即可，`=` 优先级最高，不影响产品接口：

```nginx
# 联系表单发信：独立小服务，不走 Persist 产品后端
location = /api/contact {
    proxy_pass http://127.0.0.1:3100;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_read_timeout 30s;
}
```

改完 `nginx -t && systemctl reload nginx`。

## 二、真实验证

部署后，在**线上域名**页面填一次表。或用命令行直接打接口：

```bash
curl -s -X POST https://你的域名/api/contact \
  -H 'Content-Type: application/json' \
  -d '{"name":"自测","email":"you@example.com","message":"这是一封部署自测邮件","t":5000}'
```

期望 `{"ok":true}`，QQ 邮箱收到主题为「官网留言 · 自测」的邮件，直接点回复就是填表人的邮箱。

## 三、本地怎么跑

```bash
cp .env.example .env   # 先填授权码；不填只能验证报错分支
npm start              # 监听 127.0.0.1:3100
```

官网是单文件 HTML，用 `file://` 打开时表单会**自动退回 mailto**（浏览器不允许本地文件跨域发请求），这是预期行为。要本地走通完整链路，用任意静态服务器把 HTML 挂在 http 上，并把 `/api/contact` 反代到 3100。

自动化验证不需要授权码：

```bash
npm test                        # 接口级：13 项，使用本地假 SMTP，不发真实邮件
```

当前个人首页没有联系表单，因此不保留页面提交测试；重新启用表单后，应先补充与当时页面结构一致的 UI 验收，再部署本服务。

## 四、已经内置的防护

- 同 IP 每小时 3 封（`CONTACT_RATE_MAX` / `CONTACT_RATE_WINDOW_MS` 可调），超限 429
- 蜜罐字段 + 最短填写时长（1.5s），命中静默返回成功但不发信
- 邮箱格式、留言长度（5–2000 字）校验，正文超长截断
- 请求体上限 16 KB
- 邮件正文纯文本 + 转义 HTML，不拼接访客原始标签
- 授权码只读环境变量，日志不打印凭据
- 服务只监听 127.0.0.1，由 Nginx 反代，不直接暴露公网

## 五、需要注意

- 大陆服务器对外提供 Web 服务，域名必须已完成 ICP 备案，与现有站点一致。
- 阿里云默认封 25 端口，本方案用 465（SSL），不受影响。
- 邮件是「自己发给自己」，送达率稳定；访客地址放在 Reply-To，不要拿去当 From，QQ 会拒。
- 若把接口放到独立子域，需要在 `.env` 里配 `ALLOWED_ORIGINS=https://站点域名`，否则浏览器跨域会被拦。
- 想换邮箱服务商只需改 `.env` 的 SMTP_*，代码不用动。
