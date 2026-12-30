'use strict';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

const STAGES = [
  ['login', '登录小红书'],
  ['search', '搜索热门笔记'],
  ['analyze', '爆款分析'],
  ['write', '标题 + 正文'],
  ['foreword', '封面前言'],
  ['cover', '封面图集'],
];

let current = null;
let loginSeen = false;

/* ---------------- 状态 ---------------- */
async function loadStatus() {
  try {
    const s = await (await fetch('/api/status')).json();
    const box = $('badges');
    box.innerHTML = '';

    const llmOk = s.llm.mode !== 'mock' && s.llm.hasKey;
    box.append(
      badge(
        llmOk ? 'ok' : 'warn',
        '模型',
        llmOk ? s.llm.model : 'mock 模式',
      ),
      badge(
        s.search.mcpOk ? 'ok' : s.search.provider === 'mcp' ? 'err' : 'warn',
        '搜索',
        s.search.provider === 'mcp'
          ? s.search.mcpOk
            ? 'xiaohongshu-mcp 在线'
            : 'MCP 未连接'
          : s.search.provider,
      ),
      badge(s.cover.ok ? 'ok' : 'err', '封面', s.cover.ok ? s.cover.size : '渲染器缺失'),
    );
    if (s.search.provider === 'mcp' && !s.search.mcpOk && s.search.mcpError) {
      console.warn('MCP:', s.search.mcpError);
    }
  } catch (e) {
    $('badges').append(badge('err', '服务', '不可用'));
  }
}

function badge(level, label, value) {
  const b = el('span', 'badge');
  b.append(el('span', `led ${level}`), el('span', null, label), el('b', null, value));
  return b;
}

/* ---------------- 生成 ---------------- */
async function generate() {
  const topic = $('topic').value.trim();
  if (!topic) {
    $('topic').focus();
    return;
  }
  const checked = [...document.querySelectorAll('#tplChips input:checked')].map((i) => i.value);
  const extra = $('tplInput').value
    .split(/[,，、\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const templates = [...new Set([...checked, ...extra])];

  const topNraw = Math.floor(Number($('topN').value));
  const topN = Number.isFinite(topNraw) && topNraw > 0 ? Math.min(50, topNraw) : undefined;
  const btn = $('go');
  btn.disabled = true;
  btn.textContent = '生成中…';
  $('empty').hidden = true;
  $('result').hidden = true;
  $('progress').hidden = false;
  document.querySelectorAll('.err-banner,.warn-banner,.notice-banner').forEach((n) => n.remove());
  loginSeen = false;
  renderSteps('');

  try {
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic,
        background: $('background').value.trim(),
        style: $('style').value.trim(),
        provider: $('provider').value || undefined,
        topN,
        coverTemplates: templates,
      }),
    });
    if (!res.ok || !res.body) throw new Error(`服务返回 ${res.status}`);

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const chunks = buf.split('\n\n');
      buf = chunks.pop();
      for (const chunk of chunks) {
        const line = chunk.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;
        let msg;
        try {
          msg = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }
        handleEvent(msg);
      }
    }
  } catch (e) {
    showError(e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '生成一条龙';
  }
}

function renderSteps(active) {
  const box = $('steps');
  box.innerHTML = '';
  const list = loginSeen ? STAGES : STAGES.filter(([k]) => k !== 'login');
  const order = list.map((s) => s[0]);
  const ai = order.indexOf(active);
  list.forEach(([key, label], i) => {
    const cls = i < ai ? 'step done' : i === ai ? 'step active' : 'step';
    const s = el('span', cls);
    if (i === ai) s.append(el('span', 'spin'));
    s.append(el('span', null, (i < ai ? '✓ ' : '') + label));
    box.append(s);
  });
}

function handleEvent(msg) {
  if (msg.type === 'progress') {
    if (msg.stage === 'login') loginSeen = true;
    renderSteps(msg.stage);
  } else if (msg.type === 'notice') {
    document.querySelectorAll('.notice-banner').forEach((n) => n.remove());
    const n = el('div', 'notice-banner', msg.message);
    $('progress').after(n);
  } else if (msg.type === 'qr') {
    document.querySelectorAll('.notice-banner').forEach((n) => n.remove());
    const n = el('div', 'notice-banner');
    n.append(el('div', null, '请用小红书 App 扫描下面的二维码（扫完会自动继续）'));
    const img = el('img', 'qr-img');
    img.src = msg.image;
    img.alt = '小红书登录二维码';
    n.append(img);
    $('progress').after(n);
  } else if (msg.type === 'search') {
    $('searchMeta').textContent = `${msg.source} · ${msg.count} 条`;
  } else if (msg.type === 'warn') {
    const w = el('div', 'warn-banner', msg.message);
    $('result').before(w);
  } else if (msg.type === 'error') {
    showError(msg.message);
  } else if (msg.type === 'result') {
    renderResult(msg.data);
  }
}

function showError(msg) {
  const e = el('div', 'err-banner', '生成失败：' + msg);
  $('progress').after(e);
  $('progress').hidden = true;
  if (!current) $('empty').hidden = false;
}

/* ---------------- 渲染 ---------------- */
function renderResult(r) {
  current = r;
  $('progress').hidden = true;
  $('empty').hidden = true;
  $('result').hidden = false;

  $('coverMeta').textContent = r.covers?.length ? `${r.covers.length} 张 · 1080×1440` : '未生成';
  const covers = $('covers');
  covers.innerHTML = '';
  (r.covers || []).forEach((src, i) => {
    const fig = el('figure');
    const img = el('img');
    img.src = src;
    img.alt = `封面 ${i + 1}`;
    img.loading = 'lazy';
    fig.append(img);
    fig.onclick = () => openLightbox(src);
    covers.append(fig);
  });

  $('outTitle').textContent = r.title || '';
  $('outForeword').textContent = r.foreword || '';
  $('outBody').textContent = r.body || '';

  const tags = $('outTags');
  tags.innerHTML = '';
  (r.tags || []).forEach((t) => tags.append(el('span', 'tag', '#' + t)));

  $('outAnalysis').textContent = r.analysis?.summary || '';

  const fields = $('outFields');
  fields.innerHTML = '';
  const add = (k, v) => {
    if (!v || (Array.isArray(v) && !v.length)) return;
    const kv = el('div', 'kv');
    kv.append(el('div', 'k', k), el('div', 'v', Array.isArray(v) ? v.join('；') : v));
    fields.append(kv);
  };
  add('标题套路', r.analysis?.title_patterns);
  add('正文结构', r.analysis?.structure);
  add('高频词', r.analysis?.keywords);
  add('技巧', r.analysis?.tricks);
  add('避坑', r.analysis?.pitfalls);

  const notes = $('outNotes');
  notes.innerHTML = '';
  (r.search?.top || []).forEach((n) => {
    const item = el('div', 'note');
    const img = el('img');
    img.src = n.cover || '';
    img.alt = '';
    img.onerror = () => (img.style.visibility = 'hidden');
    const mid = el('div');
    mid.append(el('div', 't', n.title || '（无标题）'));
    mid.append(el('div', 'a', `${n.author || '匿名'} · ${n.isVideo ? '视频' : '图文'}`));
    const s = el('div', 's');
    s.append(el('div', null, `赞 ${fmt(n.likes)}`));
    s.append(el('div', null, `藏 ${fmt(n.collects)}`));
    item.append(img, mid, s);
    item.onclick = () => n.url && window.open(n.url, '_blank');
    notes.append(item);
  });

  $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

const fmt = (n) => (n >= 10000 ? (n / 10000).toFixed(1).replace(/\.0$/, '') + '万' : String(n ?? 0));

function openLightbox(src) {
  const lb = $('lightbox');
  lb.querySelector('img').src = src;
  lb.hidden = false;
}
$('lightbox').onclick = () => ($('lightbox').hidden = true);

/* ---------------- 复制 ---------------- */
document.querySelectorAll('[data-copy]').forEach((btn) => {
  btn.onclick = async () => {
    if (!current) return;
    const key = btn.dataset.copy;
    const text = key === 'body' ? `${current.body}\n\n${(current.tags || []).map((t) => '#' + t).join(' ')}` : current[key];
    try {
      await navigator.clipboard.writeText(text || '');
      const old = btn.textContent;
      btn.textContent = '已复制';
      setTimeout(() => (btn.textContent = old), 1200);
    } catch {
      btn.textContent = '复制失败';
    }
  };
});

/* ---------------- MCP 登录 ---------------- */
$('mcpQr').onclick = async () => {
  $('mcpQr').disabled = true;
  $('mcpBody').innerHTML = '<div class="mcp-log">正在向 MCP 请求二维码…</div>';
  try {
    const data = await (await fetch('/api/mcp/login-qrcode', { method: 'POST' })).json();
    $('mcpBody').innerHTML = '';
    if (data.image) {
      const img = el('img', 'qr');
      img.src = data.image;
      $('mcpBody').append(img, el('div', 'mcp-log ok', '用小红书 App 扫码登录，完成后点「检查状态」'));
    } else {
      $('mcpBody').append(el('div', 'mcp-log err', data.error || '未拿到二维码'));
      if (data.raw) $('mcpBody').append(el('div', 'mcp-log', data.raw));
    }
  } catch (e) {
    $('mcpBody').innerHTML = '';
    $('mcpBody').append(el('div', 'mcp-log err', e.message));
  } finally {
    $('mcpQr').disabled = false;
  }
};

$('mcpStatus').onclick = async () => {
  const box = $('mcpBody');
  const line = el('div', 'mcp-log', '检查中…');
  box.append(line);
  try {
    const data = await (await fetch('/api/mcp/status')).json();
    line.className = 'mcp-log ' + (data.ok ? 'ok' : 'err');
    line.textContent = data.ok
      ? '已登录：' + JSON.stringify(data.result).slice(0, 200)
      : '未就绪：' + (data.error || '未知');
  } catch (e) {
    line.className = 'mcp-log err';
    line.textContent = e.message;
  }
};

/* ---------------- 启动 ---------------- */
$('go').onclick = generate;
$('topic').addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') generate();
});
loadStatus();
