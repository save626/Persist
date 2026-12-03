// 本地端到端验证：起一个假 SMTP 收信端，跑真实接口，检查有没有真的把信发出去。
// 不需要 QQ 授权码，也不产生真实邮件。
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SMTPServer } from 'smtp-server';

const SMTP_PORT = 2526;
const APP_PORT = 3155;
const BASE = `http://127.0.0.1:${APP_PORT}`;
const inbox = [];

const smtp = new SMTPServer({
  authOptional: true,
  allowInsecureAuth: true,
  disabledCommands: ['STARTTLS'],
  onAuth(auth, session, callback) {
    callback(null, { user: auth.username });
  },
  onData(stream, session, callback) {
    let raw = '';
    stream.on('data', (chunk) => { raw += chunk.toString('utf8'); });
    stream.on('end', () => {
      inbox.push({ raw, to: session.envelope.rcptTo.map((item) => item.address), from: session.envelope.mailFrom.address });
      callback();
    });
  }
});

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
}

async function waitForHealth() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const response = await fetch(`${BASE}/healthz`);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('接口未在 15 秒内就绪');
}

function post(body, ip, extraHeaders = {}) {
  return fetch(`${BASE}/api/contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, ...extraHeaders },
    body: JSON.stringify(body)
  });
}

function decodeQuotedPrintable(input) {
  const source = input.replace(/=\r?\n/g, '');
  const bytes = [];
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(source.slice(i + 1, i + 3))) {
      bytes.push(parseInt(source.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(source.charCodeAt(i) & 0xff);
    }
  }
  return Buffer.from(bytes).toString('utf8');
}

function splitMessage(raw) {
  const index = raw.search(/\r?\n\r?\n/);
  if (index < 0) return { head: raw, body: '' };
  return { head: raw.slice(0, index), body: raw.slice(index).replace(/^\r?\n\r?\n/, '') };
}

function decodePart(raw) {
  const { head, body } = splitMessage(raw);
  const cte = (/Content-Transfer-Encoding:\s*([^\s;]+)/i.exec(head) || [])[1]?.toLowerCase();
  const boundary = (/boundary="?([^";]+)"?/i.exec(head) || [])[1];
  if (boundary) {
    return body
      .split(`--${boundary}`)
      .filter((chunk) => chunk.trim() && !chunk.trim().startsWith('--'))
      .map((chunk) => decodePart(chunk.replace(/^\r?\n/, '')))
      .join('\n');
  }
  if (cte === 'base64') return Buffer.from(body.replace(/[^A-Za-z0-9+/=]/g, ''), 'base64').toString('utf8');
  if (cte === 'quoted-printable') return decodeQuotedPrintable(body);
  return body;
}

const decodeRaw = decodePart;

function decodeSubject(head) {
  const value = (/^Subject:\s*(.+)$/im.exec(head) || [])[1] || '';
  const decoded = value.replace(/=\?UTF-8\?B\?([^?]+)\?=/gi, (_, b64) => Buffer.from(b64, 'base64').toString('utf8'));
  return decoded.replace(/=\?UTF-8\?Q\?([^?]+)\?=/gi, (_, q) => decodeQuotedPrintable(q.replace(/_/g, ' ')));
}

const results = [];
function check(name, pass, detail = '') {
  results.push({ name, pass, detail });
  if (!pass) console.error(`✗ ${name} ${detail}`);
}

const child = spawn(process.execPath, ['src/server.mjs'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  env: {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: String(APP_PORT),
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(SMTP_PORT),
    SMTP_SECURE: 'false',
    SMTP_USER: 'site@example.com',
    SMTP_PASS: 'test-pass',
    MAIL_TO: 'owner@example.com',
    ALLOWED_ORIGINS: 'https://example.test',
    CONTACT_MIN_FILL_MS: '1000'
  },
  stdio: ['ignore', 'pipe', 'pipe']
});
child.stderr.on('data', (chunk) => process.stderr.write(`[server] ${chunk}`));

try {
  await listen(smtp, SMTP_PORT);
  await waitForHealth();

  // 1. 正常提交
  let response = await post({ name: '张三', email: 'zhangsan@example.com', message: '想聊聊官网合作的事，方便吗？', t: 4000 }, '10.0.0.1');
  let payload = await response.json();
  await new Promise((resolve) => setTimeout(resolve, 400));
  check('正常提交返回 200', response.status === 200 && payload.ok === true, JSON.stringify(payload));
  check('SMTP 真的收到 1 封', inbox.length === 1, `inbox=${inbox.length}`);
  const mail = inbox[0] || { raw: '', to: [], from: '' };
  const mailHead = mail.raw.split(/\r?\n\r?\n/)[0] || '';
  const mailText = decodeRaw(mail.raw);
  check('收件人是站点主人', mail.to.includes('owner@example.com'), JSON.stringify(mail.to));
  check('回信地址是访客邮箱', /^Reply-To:.*zhangsan@example\.com/im.test(mailHead), 'Reply-To 未指向访客');
  check('主题带访客称呼', decodeSubject(mailHead).includes('张三'), decodeSubject(mailHead));
  check('正文含留言内容', mailText.includes('想聊聊官网合作的事'), mailText.slice(0, 120));

  // 2. 缺留言
  response = await post({ email: 'a@b.com', message: '', t: 4000 }, '10.0.0.2');
  check('空留言被拒 400', response.status === 400, `status=${response.status}`);

  // 3. 邮箱格式错
  response = await post({ email: 'not-an-email', message: '这是一条测试留言', t: 4000 }, '10.0.0.3');
  check('非法邮箱被拒 400', response.status === 400, `status=${response.status}`);

  // 4. 蜜罐命中：假装成功，不发送
  const before = inbox.length;
  response = await post({ email: 'bot@example.com', message: '机器人提交的内容', company: 'bot-corp', t: 4000 }, '10.0.0.4');
  await new Promise((resolve) => setTimeout(resolve, 300));
  check('蜜罐静默通过但不发信', response.status === 200 && inbox.length === before, `inbox=${inbox.length}`);

  // 5. 秒填：视为机器人
  const beforeFast = inbox.length;
  response = await post({ email: 'fast@example.com', message: '瞬间填完的留言', t: 100 }, '10.0.0.5');
  await new Promise((resolve) => setTimeout(resolve, 300));
  check('过快的提交不发信', response.status === 200 && inbox.length === beforeFast, `inbox=${inbox.length}`);

  // 6. 限流：同 IP 第 4 封
  const ip = '10.0.0.9';
  const statuses = [];
  for (let i = 0; i < 4; i += 1) {
    const res = await post({ email: `r${i}@example.com`, message: '限流测试留言内容', t: 4000 }, ip);
    statuses.push(res.status);
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  check('同 IP 第 4 封被限流 429', statuses[3] === 429, statuses.join(','));

  // 7. CORS 预检
  response = await fetch(`${BASE}/api/contact`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://example.test', 'Access-Control-Request-Method': 'POST' }
  });
  check('允许来源的预检返回 204 + ACAO', response.status === 204 && response.headers.get('access-control-allow-origin') === 'https://example.test', `status=${response.status}`);

  // 8. 未授权来源不发 ACAO
  response = await fetch(`${BASE}/api/contact`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://evil.test', 'Access-Control-Request-Method': 'POST' }
  });
  check('未授权来源不下发 ACAO', response.headers.get('access-control-allow-origin') === null, '不应有 ACAO');

  const failed = results.filter((item) => !item.pass);
  console.log(`\n${results.length - failed.length}/${results.length} 项通过`);
  if (failed.length) process.exitCode = 1;
} catch (error) {
  console.error('测试异常：', error);
  process.exitCode = 1;
} finally {
  child.kill();
  smtp.close();
}
