'use strict';
/**
 * 按外部给好的文案渲染封面图集（不调用任何大模型）
 * 用法：
 *   node xhs-render.js --input content.json --out "<目录>" --templates warm,paper,dark
 * 参数：
 *   --input      文案 JSON 文件路径：topic / title / foreword / body / tags / analysis（可选）
 *   --out        产出目录，默认当前目录
 *   --templates  封面模板，逗号分隔，默认 warm,paper,dark
 *   --help       帮助
 *
 * 会自动确保本地服务在跑（不需要手动启动）。
 * 产出：<out>/covers/cover-NN.png、<out>/result.json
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
if (args.help || !args.input) {
  console.log('用法: node xhs-render.js --input content.json --out "<目录>" --templates warm,paper,dark');
  process.exit(args.help ? 0 : 1);
}

const outDir = path.resolve(args.out || process.cwd());
fs.mkdirSync(outDir, { recursive: true });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

let content;
try {
  content = JSON.parse(fs.readFileSync(path.resolve(args.input), 'utf8'));
} catch (e) {
  log('[错误] 读不到文案文件:', args.input, e.message);
  process.exit(1);
}
if (!content.title || !content.body) {
  log('[错误] content.json 缺少 title 或 body');
  process.exit(1);
}

const templates = String(args.templates || 'warm,paper,dark')
  .split(/[,，、\s]+/)
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

function postJSON(port, pathname, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request(
      { host: '127.0.0.1', port, path: pathname, method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
        timeout: 5 * 60 * 1000 },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let j;
          try { j = JSON.parse(text); } catch { return reject(new Error(`返回不是 JSON: ${text.slice(0, 200)}`)); }
          if (res.statusCode !== 200) return reject(new Error(j.error || `HTTP ${res.statusCode}`));
          resolve(j);
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', function () { this.destroy(new Error('请求超时')); });
    req.write(data);
    req.end();
  });
}

function download(port, urlPath, dest) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: urlPath, timeout: 30000 }, (res) => {
      if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode} ${urlPath}`));
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { fs.writeFileSync(dest, Buffer.concat(chunks)); resolve(); });
    }).on('error', reject).on('timeout', function () { this.destroy(new Error('下载超时')); });
  });
}

(async () => {
  let port;
  try {
    ({ port } = await service.ensure(log));
  } catch (e) {
    log('[错误] 服务启动失败:', e.message);
    process.exit(1);
  }

  log('请求', `http://127.0.0.1:${port}/api/render`, `标题 ${String(content.title).length} 字 / 正文 ${String(content.body).length} 字 / 模板 ${templates.join(',')}`);

  let result;
  try {
    result = await postJSON(port, '/api/render', {
      topic: content.topic || '',
      title: content.title,
      foreword: content.foreword || '',
      body: content.body,
      tags: content.tags || [],
      analysis: content.analysis || null,
      search: content.search || null,
      coverTemplates: templates,
    });
  } catch (e) {
    log('[错误] 渲染失败:', e.message);
    process.exit(1);
  }

  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(result, null, 2), 'utf8');
  const covers = Array.isArray(result.covers) ? result.covers : [];
  const dir = path.join(outDir, 'covers');
  fs.mkdirSync(dir, { recursive: true });
  for (const c of covers) {
    const dest = path.join(dir, path.basename(c));
    try {
      await download(port, c, dest);
      log('封面已下载:', dest);
    } catch (e) {
      log('[警告] 封面下载失败:', c, e.message);
    }
  }
  log('[页面] 打开 http://127.0.0.1:' + port + '/?run=' + result.runId + ' 可以看到成品');
  log('完成，产出目录:', outDir, '| runId:', result.runId);
  process.exit(0);
})();
