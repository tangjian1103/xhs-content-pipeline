'use strict';
/** 获取小红书登录二维码，保存为 PNG */
const fs = require('node:fs');
const path = require('node:path');
const { McpClient, unwrapToolResult } = require('../src/search/mcp');
const config = require('../src/config');

(async () => {
  const cl = new McpClient(config.search.mcp);
  await cl.initialize();
  const r = await cl.callTool('get_login_qrcode', {});
  const payload = unwrapToolResult(r);

  const text = JSON.stringify(payload);
  const m = text.match(/data:image\/[a-z]+;base64,([A-Za-z0-9+/=]+)/);
  let b64 = m ? m[1] : null;
  if (!b64 && typeof payload === 'string' && payload.length > 500) b64 = payload;
  if (!b64 && payload?.img) b64 = String(payload.img).replace(/^data:image\/\w+;base64,/, '');

  if (!b64) {
    console.log('未找到二维码数据，原始返回：');
    console.log(text.slice(0, 800));
    process.exit(1);
  }

  const dir = path.join(config.dataDir, 'login');
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, 'qrcode.png');
  fs.writeFileSync(out, Buffer.from(b64, 'base64'));

  // 顺带记录非图片字段（超时时间等）
  const meta = { ...payload };
  if (meta.img) meta.img = '(base64 omitted)';
  console.log('二维码已保存:', out, `(${(fs.statSync(out).size / 1024).toFixed(0)}KB)`);
  console.log('附加信息:', JSON.stringify(meta).slice(0, 300));
})().catch((e) => {
  console.error('ERR', e.message);
  process.exit(1);
});
