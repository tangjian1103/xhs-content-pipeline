'use strict';
/**
 * 确保本地服务在跑（技能自举）：
 *   1. 小红书搜索 MCP（127.0.0.1:18060）—— 没起来就用技能自带的 exe 拉起来
 *   2. 网页服务（默认 3211，占用则自动顺延）—— 没起来就用 node 拉起来
 * 被其它脚本 require，也可单独运行：node xhs-service.js
 */
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'app');
const VENDOR = path.join(APP, 'vendor');
const MCP_EXE = path.join(VENDOR, 'xiaohongshu-mcp-windows-amd64.exe');
const PORT_FILE = path.join(APP, '.port');
const MCP_PORT = 18060;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function portOpen(port, timeout = 800) {
  return new Promise((resolve) => {
    const sock = net.connect({ host: '127.0.0.1', port });
    const done = (v) => { sock.destroy(); resolve(v); };
    sock.setTimeout(timeout);
    sock.once('connect', () => done(true));
    sock.once('timeout', () => done(false));
    sock.once('error', () => done(false));
  });
}

function httpJSON(port, urlPath, timeout = 3000) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: urlPath, timeout }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch { resolve(null); }
      });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', function () { this.destroy(); resolve(null); });
  });
}

async function probePorts() {
  const list = [];
  try {
    const saved = Number(fs.readFileSync(PORT_FILE, 'utf8').trim());
    if (saved) list.push(saved);
  } catch { /* 没跑过 */ }
  for (let p = 3211; p <= 3231; p++) if (!list.includes(p)) list.push(p);
  for (const p of list) {
    if (!(await portOpen(p))) continue;
    const st = await httpJSON(p, '/api/status');
    if (st && st.cover) return p;
  }
  return 0;
}

async function ensureMcp(log = console.log) {
  if (await portOpen(MCP_PORT)) return true;
  if (!fs.existsSync(MCP_EXE)) throw new Error(`找不到搜索程序：${MCP_EXE}`);
  log('[服务] 启动小红书搜索服务（首次运行会下载内置浏览器，约 190MB，请耐心等）…');
  const child = spawn(MCP_EXE, ['-headless=false'], {
    cwd: VENDOR,
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();
  const t0 = Date.now();
  while (Date.now() - t0 < 300000) {
    await sleep(1500);
    if (await portOpen(MCP_PORT)) {
      log('[服务] 搜索服务已就绪');
      return true;
    }
  }
  throw new Error('搜索服务启动超时（看是否被杀毒软件拦了，或首次浏览器下载太慢）');
}

async function ensureWeb(log = console.log) {
  const running = await probePorts();
  if (running) return running;

  if (!fs.existsSync(path.join(APP, 'src', 'server.js'))) {
    throw new Error(`找不到网页服务代码：${path.join(APP, 'src', 'server.js')}`);
  }
  log('[服务] 启动网页服务…');
  const child = spawn(process.execPath, [path.join(APP, 'src', 'server.js')], {
    cwd: APP,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();

  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    await sleep(800);
    const p = await probePorts();
    if (p) {
      log(`[服务] 网页服务已就绪 http://127.0.0.1:${p}`);
      return p;
    }
  }
  throw new Error('网页服务启动超时');
}

async function ensure(log = console.log) {
  await ensureMcp(log);
  const port = await ensureWeb(log);
  return { port, mcpPort: MCP_PORT };
}

module.exports = { ensure, ensureMcp, ensureWeb, probePorts, MCP_PORT };

if (require.main === module) {
  ensure()
    .then(({ port }) => console.log(`OK 网页: http://127.0.0.1:${port}`))
    .catch((e) => { console.error('失败:', e.message); process.exit(1); });
}
