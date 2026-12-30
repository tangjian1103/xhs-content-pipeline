'use strict';
/**
 * 小红书搜索（不调用任何大模型）
 * 用法：
 *   node xhs-search.js --topic "手机支架" --top-n 5 --out "<目录>"
 * 参数：
 *   --topic         主题/关键词（必填）
 *   --top-n         要搜多少篇（默认 5）
 *   --content-top-n 其中多少篇要补正文（默认 3）
 *   --provider      搜索源，默认跟随服务端（mcp）
 *   --out           产出目录，默认当前目录
 *   --help          帮助
 *
 * 会自动确保本地服务在跑（搜索 MCP + 网页服务），不需要手动启动。
 * 产出：<out>/search-items.json；需要扫码时另存 <out>/login-qr.txt
 */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const service = require('./xhs-service');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    if (key === 'help') { out.help = true; continue; }
    const val = argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : '';
    out[key] = val;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.topic) {
  console.log(`用法: node xhs-search.js --topic "手机支架" --top-n 5 --out "<目录>"
可选: --content-top-n 3 --provider mcp`);
  process.exit(args.help ? 0 : 1);
}

const outDir = path.resolve(args.out || process.cwd());
fs.mkdirSync(outDir, { recursive: true });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const payload = {
  topic: String(args.topic).trim(),
  topN: args['top-n'] ? Number(args['top-n']) : 5,
  contentTopN: args['content-top-n'] ? Number(args['content-top-n']) : undefined,
};
if (args.provider) payload.provider = String(args.provider).toLowerCase();

function handle(msg) {
  if (msg.type === 'progress') {
    log('[进度]', msg.stage, msg.label || '');
  } else if (msg.type === 'notice') {
    log('[提示]', msg.message);
  } else if (msg.type === 'qr') {
    const img = String(msg.image || '');
    fs.writeFileSync(path.join(outDir, 'login-qr.txt'), img, 'utf8');
    log('[二维码] 需要扫码登录：二维码已存到', path.join(outDir, 'login-qr.txt'), '（登录窗口已弹出，等待中，勿重发请求）');
  } else if (msg.type === 'search') {
    fs.writeFileSync(path.join(outDir, 'search-items.json'), JSON.stringify(msg, null, 2), 'utf8');
    log('[搜索] 来源', msg.source, '共', msg.count, '篇');
    (msg.items || []).forEach((n, i) => {
      log(`  #${i + 1}`, n.title || '（无标题）');
      log(`      作者 ${n.author || '未知'} | 赞 ${n.likes} | 藏 ${n.collects} | 评 ${n.comments} | ${n.isVideo ? '视频' : '图文'}${n.content ? ' | 正文 ' + n.content.length + ' 字' : ' | 无正文'}`);
      if (n.tags && n.tags.length) log(`      标签: ${n.tags.join(' / ')}`);
      if (n.url) log(`      链接: ${n.url}`);
    });
    log('[完整数据]', path.join(outDir, 'search-items.json'));
  } else if (msg.type === 'error') {
    log('[错误]', msg.message);
    fs.writeFileSync(path.join(outDir, 'last-error.txt'), msg.message || '', 'utf8');
    process.exit(1);
  } else {
    log('[其他]', msg.type);
  }
}

function run(port) {
  const bodyStr = JSON.stringify(payload);
  log('请求', `http://127.0.0.1:${port}/api/search`, '参数', bodyStr);

  const req = http.request(
    {
      host: '127.0.0.1',
      port,
      path: '/api/search',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(bodyStr) },
      timeout: 10 * 60 * 1000,
    },
    (res) => {
      log('HTTP', res.statusCode);
      if (res.statusCode !== 200) {
        let t = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (t += c));
        res.on('end', () => { log('[错误] 服务返回', res.statusCode, t.slice(0, 300)); process.exit(1); });
        return;
      }
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const frame = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const line = frame.split('\n').find((l) => l.startsWith('data:'));
          if (!line) continue;
          let msg;
          try { msg = JSON.parse(line.slice(5).trim()); } catch { continue; }
          handle(msg);
        }
      });
      res.on('end', () => { log('SSE 流结束'); process.exit(0); });
    }
  );

  req.on('timeout', () => { log('[超时] 请求超时'); req.destroy(); process.exit(2); });
  req.on('error', (e) => { log('[请求错误]', e.message); process.exit(3); });
  req.write(bodyStr);
  req.end();
}

(async () => {
  try {
    const { port } = await service.ensure(log);
    log('[页面] 打开 http://127.0.0.1:' + port + ' 可以看到搜索过程');
    run(port);
  } catch (e) {
    log('[错误] 服务启动失败:', e.message);
    process.exit(1);
  }
})();
