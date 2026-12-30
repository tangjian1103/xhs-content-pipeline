'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const config = require('./config');

const W = 1080;
const H = 1440;
const RENDER_PS = path.join(config.root, 'scripts', 'render.ps1');

/** 主题：与模板文件解耦，直接给 PowerShell 渲染器 */
const TEMPLATES = {
  warm: {
    bg1: '#fff6ec',
    bg2: '#ffd9c2',
    ink: '#2b1d16',
    sub: '#7a5a45',
    accent: '#e4572e',
    chip: '#f9e2d6',
    deco: '#e4572e',
  },
  paper: {
    bg1: '#fbfaf6',
    bg2: '#efe9dc',
    ink: '#1f2a24',
    sub: '#5d6b63',
    accent: '#2f6f4f',
    chip: '#e6ece4',
    deco: '#2f6f4f',
  },
  dark: {
    bg1: '#2c3140',
    bg2: '#101318',
    ink: '#f6f2ea',
    sub: '#a6aab8',
    accent: '#ffd166',
    chip: '#3a3f4d',
    deco: '#ffd166',
  },
};

/* ------------------------------------------------------------------ *
 * 正文分页
 * ------------------------------------------------------------------ */

function splitParagraphs(body) {
  return String(body)
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s && !/^#[^\s#]+(\s+#[^\s#]+)*$/.test(s));
}

function chunkParagraphs(paras, maxChars = 120) {
  const pages = [];
  let cur = '';
  for (const p of paras) {
    const next = cur ? `${cur}\n${p}` : p;
    if (next.length > maxChars && cur) {
      pages.push(cur);
      cur = p;
    } else {
      cur = next;
    }
  }
  if (cur) pages.push(cur);
  return pages;
}

/* ------------------------------------------------------------------ *
 * 用 PowerShell + System.Drawing 渲染（零依赖，不受浏览器策略限制）
 * ------------------------------------------------------------------ */

function renderPage(spec, specPath) {
  fs.writeFileSync(specPath, JSON.stringify(spec, null, 2), 'utf8');
  return new Promise((resolve, reject) => {
    const args = [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      RENDER_PS,
      '-SpecPath',
      specPath,
    ];
    const child = spawn('powershell.exe', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('渲染超时'));
    }, 60000);
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0 && fs.existsSync(spec.output) && fs.statSync(spec.output).size > 1000) {
        resolve(spec.output);
      } else {
        reject(new Error(`渲染失败（exit ${code}）${(err || out).slice(0, 400)}`));
      }
    });
  });
}

/* ------------------------------------------------------------------ *
 * 对外
 * ------------------------------------------------------------------ */

async function renderCovers(result, outDir, { templates } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  if (!fs.existsSync(RENDER_PS)) throw new Error(`渲染脚本缺失：${RENDER_PS}`);

  const picked = (templates?.length ? templates : config.cover.templates).filter((t) => TEMPLATES[t]);
  const used = picked.length ? picked : ['warm'];

  const chunks = chunkParagraphs(splitParagraphs(result.body), 120).slice(
    0,
    Math.max(1, config.cover.maxPages - 2),
  );
  const total = chunks.length + 2;

  const pad = (n) => String(n).padStart(2, '0');
  const pages = [];

  pages.push({
    name: 'cover-01',
    spec: {
      width: W,
      height: H,
      output: '',
      layout: 'cover',
      theme: TEMPLATES[used[0]],
      eyebrow: `✦ ${result.topic} · 干货分享`,
      foreword: result.foreword,
      title: result.title,
      footLeft: `${pad(1)} / ${pad(total)}`,
      footRight: '滑动查看 →',
    },
  });

  chunks.forEach((text, i) => {
    pages.push({
      name: `cover-${pad(i + 2)}`,
      spec: {
        width: W,
        height: H,
        output: '',
        layout: 'content',
        theme: TEMPLATES[used[(i + 1) % used.length]],
        index: pad(i + 1),
        kicker: '划重点',
        text,
        footLeft: `${pad(i + 2)} / ${pad(total)}`,
        footRight: '继续往下看 →',
      },
    });
  });

  pages.push({
    name: `cover-${pad(total)}`,
    spec: {
      width: W,
      height: H,
      output: '',
      layout: 'end',
      theme: TEMPLATES[used[used.length - 1]],
      eyebrow: '✦ 收藏起来慢慢看',
      headline: '有用就存下，\n下次照着做。',
      subline: '评论区告诉我你的情况\n我一条条回',
      tags: (result.tags || []).slice(0, 8),
      footLeft: `${pad(total)} / ${pad(total)}`,
      footRight: '关注不迷路',
    },
  });

  const files = [];
  for (const page of pages) {
    const outPath = path.join(outDir, `${page.name}.png`);
    const specPath = path.join(outDir, `${page.name}.spec.json`);
    page.spec.output = outPath;
    await renderPage(page.spec, specPath);
    fs.unlinkSync(specPath);
    files.push(outPath);
  }
  return files;
}

module.exports = { renderCovers, TEMPLATES, W, H, splitParagraphs, chunkParagraphs };
