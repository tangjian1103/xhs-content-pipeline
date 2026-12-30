'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const config = require('./config');
const { search } = require('./search');
const { generate } = require('./pipeline');
const { renderCovers, TEMPLATES } = require('./cover');
const mcp = require('./search/mcp');

/** 供网页展示用的“最近一次状态”，由技能脚本触发搜索/渲染时更新 */
const runtime = { stage: 'idle', label: '', search: null, result: null, updatedAt: 0 };
const PORT_FILE = path.join(config.root, '.port');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limit = 1 << 20) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error('请求体不是合法 JSON'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

function safeJoin(root, rel) {
  const target = path.resolve(root, '.' + path.sep + rel.replace(/^[\\/]+/, ''));
  return target.startsWith(path.resolve(root)) ? target : null;
}

/* ------------------------------------------------------------------ */

async function status() {
  let mcpOk = false;
  let mcpError = '';
  if (config.search.provider === 'mcp') {
    try {
      const client = new mcp.McpClient(config.search.mcp);
      await client.initialize();
      mcpOk = true;
    } catch (e) {
      mcpError = e.message;
    }
  }
  return {
    llm: {
      mode: config.llm.mode,
      hasKey: Boolean(config.llm.apiKey),
      model: config.llm.model,
      baseUrl: config.llm.baseUrl,
    },
    search: {
      provider: config.search.provider,
      topN: config.search.topN,
      contentTopN: config.search.contentTopN,
      mcpOk,
      mcpError,
      mcpUrl: config.search.mcp.url,
    },
    cover: {
      ok: fs.existsSync(path.join(config.root, 'scripts', 'render.ps1')),
      renderer: 'PowerShell + System.Drawing',
      templates: Object.keys(TEMPLATES),
      size: '1080x1440',
    },
  };
}

/* ------------------------------------------------------------------ *
 * 搜索前先确保小红书已登录：未登录时打开二维码窗口并等待扫码
 * ------------------------------------------------------------------ */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function payloadLoggedIn(payload) {
  const t = JSON.stringify(payload);
  if (/未登录|not\s*logged?/i.test(t)) return false;
  return /已登录|登录成功|logged in/i.test(t);
}

async function mcpLoggedIn(client) {
  const r = await client.callTool('check_login_status', {});
  return payloadLoggedIn(mcp.unwrapToolResult(r));
}

const COOKIES_FILE = path.join(config.root, 'vendor', 'cookies.json');

/** 读 cookies.json 里的某个 cookie 值（登录成功的凭证是 web_session） */
function readCookieValue(name) {
  try {
    const raw = fs.readFileSync(COOKIES_FILE, 'utf8');
    const j = JSON.parse(raw);
    const arr = Array.isArray(j) ? j : j.cookies || [];
    const hit = arr.find((c) => c && c.name === name);
    return hit ? String(hit.value || '') : '';
  } catch {
    return '';
  }
}

/** 当前登录 token（web_session）；登录成功后 MCP 会写入新的值 */
function sessionToken() {
  return readCookieValue('web_session');
}

/** 登录弹窗是否还开着：MCP 的 Chromium 窗口标题以 “- Chromium” 结尾 */
function loginWindowAlive() {
  return new Promise((resolve) => {
    execFile(
      'tasklist',
      ['/v', '/fi', 'imagename eq chrome.exe', '/fo', 'csv', '/nh'],
      { windowsHide: true, timeout: 8000 },
      (err, stdout) => {
        if (err || !stdout) return resolve(true); // 检测失败时不误判
        resolve(/- Chromium"/.test(stdout));
      },
    );
  });
}

/** 从 get_login_qrcode 的返回里取二维码图片（MCP 可能返回 image 内容块或 data URL 文本） */
function extractQrImage(result) {
  const content = result?.content;
  if (!Array.isArray(content)) return '';
  for (const c of content) {
    if (!c) continue;
    if (c.type === 'image' && c.data) {
      return `data:${c.mimeType || 'image/png'};base64,${c.data}`;
    }
    if (c.type === 'text' && typeof c.text === 'string') {
      const m = c.text.match(/data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+/);
      if (m) return m[0];
    }
  }
  return '';
}

async function ensureMcpLogin(send, isClosed) {
  // MCP 的二维码会话自身超时 4 分钟，这里留一点余量
  const waitMs = Number(process.env.MCP_LOGIN_WAIT_MS || 250000);
  const client = new mcp.McpClient(config.search.mcp);
  await client.initialize();

  let logged = false;
  try {
    logged = await mcpLoggedIn(client);
  } catch (e) {
    throw new Error(`无法连接小红书搜索服务：${e.message}`);
  }
  if (logged) return;

  const beforeToken = sessionToken();

  send({ type: 'progress', stage: 'login', label: '等待扫码登录小红书…' });
  send({
    type: 'notice',
    message:
      '需要登录小红书：已打开登录窗口，请用小红书 App 扫描二维码（扫完会自动继续，约 4 分钟内有效）',
  });

  try {
    const r = await client.callTool('get_login_qrcode', {});
    const img = extractQrImage(r);
    if (img) send({ type: 'qr', image: img });
  } catch (e) {
    throw new Error(`打开登录二维码失败：${e.message}`);
  }

  // 等待期间绝不调用 check_login_status（它每次都会刷新浏览器页面、冲掉二维码窗口）
  // 成功判据：cookies.json 里的 web_session 换成了新的非空值；同时用弹窗是否关闭做辅助判断
  const t0 = Date.now();
  const graceUntil = t0 + 10000; // 给浏览器窗口留出打开时间，期间不判定“已关闭”
  let closedCount = 0;
  let tick = 0;
  while (Date.now() - t0 < waitMs) {
    if (isClosed()) throw new Error('已取消');
    await sleep(1500);

    const token = sessionToken();
    if (token && token !== beforeToken) {
      send({ type: 'notice', message: '登录成功，继续搜索…' });
      await sleep(5000); // 等页面状态稳定一下
      return;
    }

    // 弹窗还在不在（每 2 轮查一次，避免频繁开进程；连续两次都检测不到才算关闭）
    if (Date.now() > graceUntil && tick++ % 2 === 0) {
      const alive = await loginWindowAlive();
      closedCount = alive ? 0 : closedCount + 1;
    }
    if (closedCount >= 2) {
      // 窗口已关闭：给写文件留一点余量，再确认一次 token
      await sleep(1500);
      const after = sessionToken();
      if (after && after !== beforeToken) {
        send({ type: 'notice', message: '登录成功，继续搜索…' });
        await sleep(5000);
        return;
      }
      throw new Error('登录窗口已关闭，但没有拿到新的登录凭证，请重新点「生成一条龙」');
    }
  }
  throw new Error('扫码登录超时，请重新点「生成一条龙」');
}

async function handleGenerate(req, res) {
  const body = await readBody(req);
  const topic = String(body.topic || '').trim();
  if (!topic) return sendJSON(res, 400, { error: '请填写主题' });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const send = (obj) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(obj)}\n\n`);
  };
  const keepAlive = setInterval(() => {
    if (!res.writableEnded) res.write(': ping\n\n');
  }, 15000);

  let closed = false;
  req.on('close', () => {
    closed = true;
    clearInterval(keepAlive);
  });

  try {
    const provider = String(body.provider || config.search.provider).toLowerCase();
    if (provider === 'mcp') {
      send({ type: 'progress', stage: 'login', label: '检查小红书登录状态…' });
      await ensureMcpLogin(send, () => closed);
      if (closed) return;
    }
    send({ type: 'progress', stage: 'search', label: '正在搜索小红书热门笔记…' });
    const searchResult = await search({
      keyword: topic,
      provider: body.provider,
      topN: body.topN,
      contentTopN: body.contentTopN,
    });
    if (!searchResult.items.length) throw new Error('搜索没有返回任何笔记，换个关键词试试');
    if (closed) return;
    send({
      type: 'search',
      source: searchResult.source,
      count: searchResult.items.length,
      items: searchResult.items.slice(0, 10),
    });

    const result = await generate({
      topic,
      background: String(body.background || ''),
      style: String(body.style || ''),
      searchResult,
      onEvent: ({ stage }) => {
        const labels = {
          analyze: '正在分析爆款规律…',
          write: '正在生成标题与正文…',
          foreword: '正在写封面前言…',
        };
        send({ type: 'progress', stage, label: labels[stage] || stage });
      },
    });

    const runId = `run-${Date.now()}`;
    const dir = path.join(config.dataDir, runId);
    fs.mkdirSync(dir, { recursive: true });

    send({ type: 'progress', stage: 'cover', label: '正在渲染封面图集…' });
    let covers = [];
    try {
      covers = await renderCovers(
        result,
        path.join(dir, 'covers'),
        { templates: body.coverTemplates },
      );
    } catch (e) {
      send({ type: 'warn', message: `封面渲染失败：${e.message}` });
    }

    const finalOut = {
      ...result,
      covers: covers.map((p) => `/files/${runId}/covers/${path.basename(p)}`),
      runId,
    };
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(finalOut, null, 2), 'utf8');
    send({ type: 'result', data: finalOut });
  } catch (e) {
    send({ type: 'error', message: e.message || String(e) });
  } finally {
    clearInterval(keepAlive);
    if (!res.writableEnded) res.end();
  }
}

/* ------------------------------------------------------------------ *
 * MCP 登录辅助（扫码）
 * ------------------------------------------------------------------ */

async function handleMcpQrcode(req, res) {
  try {
    const client = new mcp.McpClient(config.search.mcp);
    await client.initialize();
    const tools = await client.listTools().catch(() => []);
    const result = await client.callTool('get_login_qrcode', {});
    const payload = mcp.unwrapToolResult(result);
    const text = JSON.stringify(payload);
    // 常见返回：{img: "data:image/png;base64,..."} 或直接 base64
    const m = text.match(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/);
    const bare = !m && typeof payload === 'string' ? payload : null;
    const image = m ? m[0] : bare && bare.length > 200 ? `data:image/png;base64,${bare}` : '';
    sendJSON(res, image ? 200 : 500, {
      image,
      tools: tools.map((t) => t.name),
      raw: image ? undefined : text.slice(0, 600),
    });
  } catch (e) {
    sendJSON(res, 500, { error: e.message });
  }
}

async function handleMcpStatus(req, res) {
  try {
    const client = new mcp.McpClient(config.search.mcp);
    await client.initialize();
    const result = await client.callTool('check_login_status', {});
    sendJSON(res, 200, { ok: true, result: mcp.unwrapToolResult(result) });
  } catch (e) {
    sendJSON(res, 500, { ok: false, error: e.message });
  }
}

/* ------------------------------------------------------------------ *
 * 无模型模式（给技能/外部脚本用）：只搜索、只渲染封面
 *   POST /api/search  → SSE：progress / notice / qr / search / error
 *   POST /api/render  → JSON：用外部给好的标题/正文/前言/标签渲染封面
 * ------------------------------------------------------------------ */

async function handleSearch(req, res) {
  const body = await readBody(req);
  const topic = String(body.topic || '').trim();
  if (!topic) return sendJSON(res, 400, { error: '请填写主题' });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const send = (obj) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(obj)}\n\n`);
  };
  const keepAlive = setInterval(() => {
    if (!res.writableEnded) res.write(': ping\n\n');
  }, 15000);
  let closed = false;
  req.on('close', () => {
    closed = true;
    clearInterval(keepAlive);
  });

  try {
    runtime.stage = 'searching';
    runtime.label = '正在搜索小红书热门笔记…';
    runtime.updatedAt = Date.now();
    const provider = String(body.provider || config.search.provider).toLowerCase();
    if (provider === 'mcp') {
      send({ type: 'progress', stage: 'login', label: '检查小红书登录状态…' });
      await ensureMcpLogin(send, () => closed);
      if (closed) return;
    }
    send({ type: 'progress', stage: 'search', label: '正在搜索小红书热门笔记…' });
    const searchResult = await search({
      keyword: topic,
      provider: body.provider,
      topN: body.topN,
      contentTopN: body.contentTopN,
    });
    if (!searchResult.items.length) throw new Error('搜索没有返回任何笔记，换个关键词试试');
    if (closed) return;
    runtime.stage = 'searched';
    runtime.search = {
      topic,
      source: searchResult.source,
      count: searchResult.items.length,
      items: searchResult.items,
      at: new Date().toISOString(),
    };
    runtime.updatedAt = Date.now();
    send({
      type: 'search',
      source: searchResult.source,
      count: searchResult.items.length,
      items: searchResult.items,
    });
  } catch (e) {
    runtime.stage = 'error';
    runtime.label = String(e.message || e);
    runtime.updatedAt = Date.now();
    send({ type: 'error', message: e.message || String(e) });
  } finally {
    clearInterval(keepAlive);
    if (!res.writableEnded) res.end();
  }
}

async function handleRender(req, res) {
  const body = await readBody(req);
  const title = String(body.title || '').trim();
  const text = String(body.body || '').trim();
  if (!title || !text) return sendJSON(res, 400, { error: '缺少 title 或 body' });

  const topic = String(body.topic || '').trim() || title.slice(0, 12);
  const foreword = String(body.foreword || '').trim() || title.slice(0, 40);
  const tags = Array.isArray(body.tags) ? body.tags.map((t) => String(t).trim()).filter(Boolean) : [];

  const runId = `run-${Date.now()}`;
  const dir = path.join(config.dataDir, runId);
  fs.mkdirSync(dir, { recursive: true });

  const result = {
    topic,
    title,
    body: text,
    foreword,
    tags,
    analysis: body.analysis || null,
    search: body.search || null,
    meta: { llmMode: 'external', model: 'external', at: new Date().toISOString() },
  };

  try {
    const covers = await renderCovers(result, path.join(dir, 'covers'), {
      templates: body.coverTemplates,
    });
    const out = {
      ...result,
      covers: covers.map((p) => `/files/${runId}/covers/${path.basename(p)}`),
      runId,
    };
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(out, null, 2), 'utf8');
    runtime.stage = 'done';
    runtime.result = out;
    runtime.updatedAt = Date.now();
    sendJSON(res, 200, out);
  } catch (e) {
    sendJSON(res, 500, { error: e.message || String(e) });
  }
}

/* ------------------------------------------------------------------ */

async function handler(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
  const p = decodeURIComponent(url.pathname);

  try {
    if (p === '/api/status' && req.method === 'GET') return sendJSON(res, 200, await status());
    if (p === '/api/last' && req.method === 'GET') {
      return sendJSON(res, 200, {
        stage: runtime.stage,
        label: runtime.label,
        search: runtime.search,
        result: runtime.result,
        updatedAt: runtime.updatedAt,
        port: currentPort,
      });
    }
    if (p === '/api/result' && req.method === 'GET') {
      const runId = url.searchParams.get('runId') || '';
      if (!/^run-\d+$/.test(runId)) return sendJSON(res, 400, { error: 'runId 不合法' });
      const file = path.join(config.dataDir, runId, 'result.json');
      try {
        return sendJSON(res, 200, JSON.parse(fs.readFileSync(file, 'utf8')));
      } catch {
        return sendJSON(res, 404, { error: '找不到该结果' });
      }
    }
    if (p === '/api/generate' && req.method === 'POST') return handleGenerate(req, res);
    if (p === '/api/search' && req.method === 'POST') return handleSearch(req, res);
    if (p === '/api/render' && req.method === 'POST') return handleRender(req, res);
    if (p === '/api/mcp/login-qrcode' && req.method === 'POST') return handleMcpQrcode(req, res);
    if (p === '/api/mcp/status' && req.method === 'GET') return handleMcpStatus(req, res);

    if (p.startsWith('/files/')) {
      const file = safeJoin(config.dataDir, p.slice('/files/'.length));
      if (!file) return sendJSON(res, 400, { error: 'bad path' });
      return serveStatic(res, file);
    }

    if (req.method === 'GET') {
      const file = safeJoin(config.publicDir, p === '/' ? '/index.html' : p);
      if (file) return serveStatic(res, file);
    }

    sendJSON(res, 404, { error: 'not found' });
  } catch (e) {
    if (!res.headersSent) sendJSON(res, 500, { error: e.message });
    else res.end();
  }
}

let currentPort = 0;

function list(port, attempt) {
  if (attempt > 20) {
    console.error('端口被占满，无法启动');
    process.exit(1);
  }
  const srv = http.createServer(handler);
  srv.once('error', (e) => {
    if (e.code === 'EADDRINUSE') return list(port + 1, attempt + 1);
    console.error('启动失败:', e.message);
    process.exit(1);
  });
  srv.listen(port, '127.0.0.1', () => {
    currentPort = port;
    try {
      fs.writeFileSync(PORT_FILE, String(port), 'utf8');
    } catch {
      /* ignore */
    }
    console.log('');
    console.log('  小红书内容助手 已启动');
    console.log(`  →  http://127.0.0.1:${port}`);
    console.log(`  搜索 : ${config.search.provider}`);
    console.log('  封面 : PowerShell 渲染 1080x1440');
    console.log('');
  });
}

list(Number(config.port) || 3211, 0);

process.on('SIGINT', () => process.exit(0));
