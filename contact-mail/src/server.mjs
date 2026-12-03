// 个人官网「联系我」表单的发送接口。
// 只做一件事：校验访客提交的内容，用 SMTP 发到站点主人的邮箱。
// 凭据只从环境变量读取，不落代码、不回传前端。
import Fastify from 'fastify';
import nodemailer from 'nodemailer';

const {
  PORT = '3100',
  HOST = '127.0.0.1',
  SMTP_HOST = 'smtp.qq.com',
  SMTP_PORT = '465',
  SMTP_SECURE = 'true',
  SMTP_USER = '',
  SMTP_PASS = '',
  MAIL_TO = '',
  SITE_ORIGIN = '',
  ALLOWED_ORIGINS = '',
  CONTACT_RATE_MAX = '3',
  CONTACT_RATE_WINDOW_MS = '3600000',
  CONTACT_MIN_FILL_MS = '1500'
} = process.env;

const MAILBOX = MAIL_TO || SMTP_USER;
const RATE_MAX = Math.max(1, Number(CONTACT_RATE_MAX) || 3);
const RATE_WINDOW = Math.max(60_000, Number(CONTACT_RATE_WINDOW_MS) || 3_600_000);
const MIN_FILL_MS = Math.max(0, Number(CONTACT_MIN_FILL_MS) || 1500);

const origins = [SITE_ORIGIN, ...ALLOWED_ORIGINS.split(',')]
  .map((item) => item.trim().replace(/\/$/, ''))
  .filter(Boolean);

const app = Fastify({
  logger: { level: process.env.LOG_LEVEL || 'info' },
  trustProxy: true,
  bodyLimit: 16 * 1024
});

// 同一 IP 的滑动窗口计数。单实例内存足够：这个接口的量级是每天个位数。
const hits = new Map();
function tooMany(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((time) => now - time < RATE_WINDOW);
  if (list.length >= RATE_MAX) {
    hits.set(ip, list);
    return true;
  }
  list.push(now);
  hits.set(ip, list);
  return false;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, list] of hits) {
    const alive = list.filter((time) => now - time < RATE_WINDOW);
    if (alive.length) hits.set(ip, alive);
    else hits.delete(ip);
  }
}, 10 * 60_000).unref();

const mailer = nodemailer.createTransport({
  host: SMTP_HOST,
  port: Number(SMTP_PORT),
  secure: SMTP_SECURE !== 'false',
  auth: { user: SMTP_USER, pass: SMTP_PASS },
  pool: true,
  maxConnections: 1,
  connectionTimeout: 12_000,
  greetingTimeout: 12_000,
  socketTimeout: 20_000
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

function clean(value, limit) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

app.addHook('onRequest', async (request, reply) => {
  const origin = request.headers.origin;
  if (origin && origins.includes(origin.replace(/\/$/, ''))) {
    reply.header('Access-Control-Allow-Origin', origin);
    reply.header('Vary', 'Origin');
    reply.header('Access-Control-Allow-Methods', 'POST, OPTIONS');
    reply.header('Access-Control-Allow-Headers', 'Content-Type');
    reply.header('Access-Control-Max-Age', '600');
  }
  if (request.method === 'OPTIONS') {
    return reply.code(204).send();
  }
});

app.get('/healthz', async () => ({ ok: true }));

app.post('/api/contact', async (request, reply) => {
  const body = request.body && typeof request.body === 'object' ? request.body : {};

  // 蜜罐与填写时长：命中就静默返回成功，不给机器人任何反馈。
  if (clean(body.company, 120)) return { ok: true };
  const fillMs = Number(body.t);
  if (Number.isFinite(fillMs) && fillMs >= 0 && fillMs < MIN_FILL_MS) return { ok: true };

  const name = clean(body.name, 40) || '访客';
  const email = clean(body.email, 120);
  const message = clean(body.message, 2000);

  if (!EMAIL_RE.test(email)) {
    return reply.code(400).send({ ok: false, error: 'invalid_email' });
  }
  if (message.length < 5) {
    return reply.code(400).send({ ok: false, error: 'message_too_short' });
  }

  const ip = request.ip || 'unknown';
  if (tooMany(ip)) {
    reply.header('Retry-After', String(Math.ceil(RATE_WINDOW / 1000)));
    return reply.code(429).send({ ok: false, error: 'rate_limited' });
  }

  const safeName = name.replace(/[\r\n]+/g, ' ');
  const stamp = new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });

  try {
    await mailer.sendMail({
      from: `"官网留言" <${SMTP_USER}>`,
      to: MAILBOX,
      replyTo: `"${safeName}" <${email}>`,
      subject: `官网留言 · ${safeName}`,
      text: `姓名：${name}\n邮箱：${email}\n时间：${stamp}\n\n${message}\n`,
      html: `<p><strong>姓名：</strong>${escapeHtml(name)}<br><strong>邮箱：</strong>${escapeHtml(email)}<br><strong>时间：</strong>${escapeHtml(stamp)}</p><hr><p style="white-space:pre-wrap">${escapeHtml(message)}</p>`,
      headers: { 'X-Contact-Form': 'wpersist-homepage' }
    });
    request.log.info({ len: message.length, ok: true }, 'contact mail sent');
    return { ok: true };
  } catch (error) {
    request.log.error({ message: error?.message, code: error?.code }, 'contact mail failed');
    return reply.code(502).send({ ok: false, error: 'send_failed' });
  }
});

if (!SMTP_USER || !SMTP_PASS) {
  app.log.warn('SMTP_USER / SMTP_PASS 未配置，发送会失败（本地验证可指向测试 SMTP）');
}

await app.listen({ port: Number(PORT), host: HOST });
