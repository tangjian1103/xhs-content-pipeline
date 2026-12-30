'use strict';
/**
 * 一键启动：检查配置 → 启动小红书搜索服务(MCP) → 引导扫码登录 → 启动网页服务 → 打开浏览器
 * 用法: node scripts/launch.js
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const config = require('../src/config');
const { McpClient, unwrapToolResult } = require('../src/search/mcp');

const ROOT = path.resolve(__dirname, '..');
const ENV = path.join(ROOT, '.env');
const ENV_EXAMPLE = path.join(ROOT, '.env.example');
const EXE = path.join(ROOT, 'vendor', 'xiaohongshu-mcp-windows-amd64.exe');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function openWindow(title, args) {
  // start 的第一个带引号参数是窗口标题
  spawn('cmd', ['/c', 'start', `"${title}"`, 'cmd', '/k', ...args], {
    cwd: ROOT,
    stdio: 'ignore',
    windowsHide: false,
  });
}

function isLoggedIn(payload) {
  const t = JSON.stringify(payload);
  if (/未登录|not\s*logged?/i.test(t)) return false;
  return /已登录|登录成功|logged in/i.test(t);
}

async function waitMcp(timeoutMs) {
  const t0 = Date.now();
  let lastErr = '';
  while (Date.now() - t0 < timeoutMs) {
    try {
      const cl = new McpClient(config.search.mcp);
      await cl.initialize();
      return cl;
    } catch (e) {
      lastErr = e.message;
      await sleep(2000);
    }
  }
  throw new Error(`MCP 服务未就绪（${lastErr}）`);
}

async function waitPort(port, timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      await fetch(`http://127.0.0.1:${port}/api/status`, { signal: AbortSignal.timeout(2000) });
      return true;
    } catch {
      await sleep(1000);
    }
  }
  return false;
}

(async () => {
  console.log('========================================');
  console.log('  小红书运营一条龙 - 启动检查');
  console.log('========================================\n');

  // 1. .env 检查
  if (!fs.existsSync(ENV)) {
    if (fs.existsSync(ENV_EXAMPLE)) {
      fs.copyFileSync(ENV_EXAMPLE, ENV);
      console.log('[1/5] 已生成 .env 配置文件');
      console.log('      请用记事本打开 .env，把 LLM_API_KEY= 后面填上你的 DeepSeek Key，保存后重新双击 start.bat');
      process.exit(1);
    }
    console.log('[1/5] 缺少 .env，也没有 .env.example，无法继续');
    process.exit(1);
  }

  const envText = fs.readFileSync(ENV, 'utf8');
  const m = envText.match(/^\s*LLM_API_KEY\s*=\s*(.*)$/m);
  const key = m ? m[1].trim() : '';
  if (!key || /^(sk-)?x+$|your|填/.test(key)) {
    console.log('[1/5] LLM_API_KEY 还没填');
    console.log('      请用记事本打开 .env，把 LLM_API_KEY= 后面填上你的 DeepSeek Key，保存后重新双击 start.bat');
    process.exit(1);
  }
  console.log('[1/5] 配置检查通过');

  // 2. 启动 MCP
  if (!fs.existsSync(EXE)) {
    console.log('[2/5] 找不到 vendor\\xiaohongshu-mcp-windows-amd64.exe');
    console.log('      请先运行: npm run download:mcp');
    process.exit(1);
  }
  console.log('[2/5] 启动小红书搜索服务（会弹出一个黑色窗口，别关它）…');
  openWindow('XHS-Search', ['node', 'scripts\\start-mcp.js']);
  console.log('      等待服务就绪（首次运行要下载约 190MB 浏览器，可能需要几分钟）…');

  let client;
  try {
    client = await waitMcp(240000);
  } catch (e) {
    console.log('      ' + e.message);
    console.log('      请看弹出的 XHS-Search 窗口里的报错');
    process.exit(1);
  }
  console.log('      搜索服务已就绪');

  // 3. 登录检查
  let logged = false;
  try {
    const r = await client.callTool('check_login_status', {});
    logged = isLoggedIn(unwrapToolResult(r));
  } catch (e) {
    console.log('      检查登录状态失败: ' + e.message);
  }

  if (logged) {
    console.log('[3/5] 小红书已登录，跳过扫码');
  } else {
    console.log('[3/5] 还没登录小红书');
    console.log('      正在打开二维码窗口…（会弹出一个浏览器窗口，用小红书 App 扫里面的二维码）');
    try {
      await client.callTool('get_login_qrcode', {});
    } catch (e) {
      console.log('      获取二维码失败: ' + e.message);
    }
    const t0 = Date.now();
    while (Date.now() - t0 < 300000) {
      await sleep(3000);
      try {
        const r = await client.callTool('check_login_status', {});
        if (isLoggedIn(unwrapToolResult(r))) {
          logged = true;
          break;
        }
      } catch {
        /* 继续等 */
      }
    }
    if (!logged) {
      console.log('      等待超时（5 分钟）。可以重新双击 start.bat 再试一次');
      process.exit(1);
    }
    console.log('      扫码登录成功');
  }

  // 4. 启动网页服务
  console.log('[4/5] 启动网页服务（会再弹出一个黑色窗口，别关它）…');
  openWindow('XHS-Web', ['node', 'src\\server.js']);
  const up = await waitPort(config.port, 30000);
  if (!up) {
    console.log('      网页服务启动超时，请看 XHS-Web 窗口里的报错');
    process.exit(1);
  }
  console.log('      网页服务已就绪');

  // 5. 打开浏览器
  spawn('cmd', ['/c', 'start', '', `http://127.0.0.1:${config.port}`], {
    stdio: 'ignore',
    windowsHide: true,
  });
  console.log('[5/5] 已打开浏览器: http://127.0.0.1:' + config.port);
  console.log('\n全部就绪。以后每次使用：双击 start.bat 即可（登录状态会记住）。');
  console.log('关闭服务：把两个黑色窗口都关掉。');
})().catch((e) => {
  console.error('启动失败:', e.message);
  process.exit(1);
});
