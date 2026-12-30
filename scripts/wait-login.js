'use strict';
/** 轮询登录状态，等待扫码完成（默认 150 秒） */
const { McpClient, unwrapToolResult } = require('../src/search/mcp');
const config = require('../src/config');

const TIMEOUT = Number(process.argv[2] || 150) * 1000;
const t0 = Date.now();

function isLoggedIn(payload) {
  const t = JSON.stringify(payload);
  if (/未登录|not\s*logged?/i.test(t)) return false;
  if (/"logged_?in"\s*:\s*true/i.test(t)) return true;
  return /登录成功|已登录|logged in/i.test(t);
}

(async () => {
  const cl = new McpClient(config.search.mcp);
  await cl.initialize();

  while (Date.now() - t0 < TIMEOUT) {
    try {
      const r = await cl.callTool('check_login_status', {});
      const p = unwrapToolResult(r);
      const text = JSON.stringify(p);
      if (isLoggedIn(p)) {
        console.log('LOGIN_OK');
        console.log(text.slice(0, 500));
        process.exit(0);
      }
      process.stdout.write('.');
    } catch (e) {
      process.stdout.write('x');
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.log('\nLOGIN_TIMEOUT（二维码可能已过期，需要重新获取）');
  process.exit(2);
})();
