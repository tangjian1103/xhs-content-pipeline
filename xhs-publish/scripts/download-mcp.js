'use strict';
/**
 * 通过 api.github.com 下载 release 资产（github.com 网页在本机被拦截）
 * 用法: node scripts/download-mcp.js
 */
const fs = require('node:fs');
const path = require('node:path');

const REPO = 'xpzouying/xiaohongshu-mcp';
const OUT = path.join(__dirname, '..', 'vendor');
const WANT = ['xiaohongshu-login-windows-amd64.exe', 'xiaohongshu-mcp-windows-amd64.exe'];

const HDR = { 'User-Agent': 'xhs-studio', Accept: 'application/vnd.github+json' };

async function getJSON(url) {
  const r = await fetch(url, { headers: HDR, signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(`GET ${url} -> ${r.status}`);
  return r.json();
}

/** 流式下载，带进度；跟随重定向到 objects.githubusercontent.com */
async function download(assetId, dest) {
  const url = `https://api.github.com/repos/${REPO}/releases/assets/${assetId}`;
  const r = await fetch(url, {
    headers: { 'User-Agent': 'xhs-studio', Accept: 'application/octet-stream' },
    redirect: 'follow',
    signal: AbortSignal.timeout(600000),
  });
  if (!r.ok) throw new Error(`asset ${assetId} -> ${r.status}`);

  const total = Number(r.headers.get('content-length') || 0);
  const tmp = dest + '.part';
  const file = fs.createWriteStream(tmp);
  let got = 0;
  let lastPct = -1;

  for await (const chunk of r.body) {
    got += chunk.length;
    if (!file.write(chunk)) await new Promise((res) => file.once('drain', res));
    if (total) {
      const pct = Math.floor((got / total) * 100);
      if (pct !== lastPct && pct % 10 === 0) {
        lastPct = pct;
        process.stdout.write(`  ${path.basename(dest)} ${pct}%\n`);
      }
    }
  }
  await new Promise((res) => file.end(res));
  fs.renameSync(tmp, dest);
  return { size: got, total };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const rel = await getJSON(`https://api.github.com/repos/${REPO}/releases/latest`);
  console.log('release:', rel.tag_name);

  for (const name of WANT) {
    const asset = rel.assets.find((a) => a.name === name);
    if (!asset) {
      console.log('跳过（未找到）:', name);
      continue;
    }
    const dest = path.join(OUT, name);
    if (fs.existsSync(dest) && fs.statSync(dest).size === asset.size) {
      console.log('已存在，跳过:', name);
      continue;
    }
    console.log('下载:', name, `(${(asset.size / 1024 / 1024).toFixed(1)}MB)`);
    const { size } = await download(asset.id, dest);
    const ok = size === asset.size;
    console.log(`  ${ok ? 'OK' : '大小不符!'} ${size} / ${asset.size}`);
    if (!ok) process.exitCode = 1;
  }
  console.log('\n目录:', OUT);
  console.log(fs.readdirSync(OUT).map((f) => `  ${f}`).join('\n'));
})().catch((e) => {
  console.error('下载失败:', e.message);
  process.exit(1);
});
