'use strict';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const fmt = (n) => (n >= 10000 ? (n / 10000).toFixed(1).replace(/\.0$/, '') + '万' : String(n ?? 0));

let lastStamp = '';
let showing = {};

function setState(stage) {
  const led = $('led');
  const txt = $('stateText');
  led.className = 'led';
  if (stage === 'searching') { led.classList.add('on'); txt.textContent = '正在搜索小红书…'; }
  else if (stage === 'searched') { led.classList.add('ok'); txt.textContent = '搜索完成'; }
  else if (stage === 'done') { led.classList.add('ok'); txt.textContent = '已生成'; }
  else if (stage === 'error') { led.classList.add('on'); txt.textContent = '出错了'; }
  else { txt.textContent = '等待操作'; }
}

function renderNotes(search) {
  const box = $('notes');
  box.innerHTML = '';
  if (!search || !search.items || !search.items.length) {
    box.append(el('p', 'empty', '在对话里让 AI 助手搜索小红书笔记'));
    $('searchMeta').textContent = '还没有搜索';
    return;
  }
  $('searchMeta').textContent = `${search.topic || ''} · ${search.source || ''} · ${search.count} 篇`;
  search.items.forEach((n, i) => {
    const item = el('div', 'note');
    const img = el('img');
    img.src = n.cover || '';
    img.alt = '';
    img.onerror = () => (img.style.visibility = 'hidden');
    const mid = el('div');
    mid.append(el('div', 't', `${i + 1}. ${n.title || '（无标题）'}`));
    mid.append(el('div', 'a', `${n.author || '匿名'} · ${n.isVideo ? '视频' : '图文'}${n.content ? ' · 正文 ' + n.content.length + ' 字' : ''}`));
    const s = el('div', 's');
    s.append(el('div', null, `赞 ${fmt(n.likes)}`), el('div', null, `藏 ${fmt(n.collects)}`), el('div', null, `评 ${fmt(n.comments)}`));
    item.append(img, mid, s);
    if (n.url) { item.style.cursor = 'pointer'; item.onclick = () => window.open(n.url, '_blank'); }
    box.append(item);
  });
}

function renderResult(r) {
  const box = $('result');
  box.innerHTML = '';
  if (!r) {
    box.append(el('p', 'empty', '还没有生成内容'));
    $('resultMeta').textContent = '';
    return;
  }
  $('resultMeta').textContent = r.runId ? `runId: ${r.runId}` : '';

  if (r.covers && r.covers.length) {
    const b = el('div', 'block');
    b.append(el('h3', null, '封面图集'));
    const grid = el('div', 'covers');
    r.covers.forEach((src, i) => {
      const fig = el('figure');
      const img = el('img');
      img.src = src;
      img.alt = `封面 ${i + 1}`;
      img.loading = 'lazy';
      fig.append(img);
      fig.onclick = () => openLightbox(src);
      grid.append(fig);
    });
    b.append(grid);
    box.append(b);
  }

  if (r.title) {
    const b = el('div', 'block');
    b.append(el('h3', null, '标题'), el('p', 'title-out', r.title));
    box.append(b);
  }
  if (r.foreword) {
    const b = el('div', 'block');
    b.append(el('h3', null, '封面前言'), el('p', 'foreword-out', r.foreword));
    box.append(b);
  }
  if (r.body) {
    const b = el('div', 'block');
    b.append(el('h3', null, '正文'), el('pre', 'body-out', r.body));
    box.append(b);
  }
  if (r.tags && r.tags.length) {
    const b = el('div', 'block');
    b.append(el('h3', null, '标签'));
    const tags = el('div', 'tags');
    r.tags.forEach((t) => tags.append(el('span', 'tag', '#' + t)));
    b.append(tags);
    box.append(b);
  }

  const refs = (r.search && r.search.items) || [];
  if (refs.length) {
    const b = el('div', 'block');
    b.append(el('h3', null, '参考笔记'));
    const table = el('table', 'reflist');
    const head = el('tr');
    ['#', '标题', '作者', '赞', '藏', '评'].forEach((h) => head.append(el('th', null, h)));
    table.append(head);
    refs.forEach((n, i) => {
      const tr = el('tr');
      tr.append(el('td', null, String(i + 1)));
      tr.append(el('td', null, n.title || '（无标题）'));
      tr.append(el('td', null, n.author || ''));
      tr.append(el('td', null, fmt(n.likes)));
      tr.append(el('td', null, fmt(n.collects)));
      tr.append(el('td', null, fmt(n.comments)));
      table.append(tr);
    });
    b.append(table);
    box.append(b);
  }
}

function openLightbox(src) {
  const lb = $('lightbox');
  lb.querySelector('img').src = src;
  lb.hidden = false;
}
$('lightbox').onclick = () => ($('lightbox').hidden = true);

async function poll() {
  try {
    const j = await (await fetch('/api/last', { cache: 'no-store' })).json();
    const stamp = `${j.updatedAt}|${j.stage}|${(j.result && j.result.runId) || ''}`;
    setState(j.stage);
    if (stamp !== lastStamp) {
      lastStamp = stamp;
      if (j.search && j.search !== showing.search) {
        showing.search = j.search;
        renderNotes(j.search);
      }
      if (j.result && j.result !== showing.result) {
        showing.result = j.result;
        renderResult(j.result);
      }
    }
    if (j.stage === 'searching') {
      $('searchMeta').textContent = '正在搜索…';
    }
  } catch {
    setState('idle');
  }
}

(async function init() {
  const q = new URLSearchParams(location.search);
  const runId = q.get('run');
  if (runId) {
    try {
      const r = await (await fetch(`/api/result?runId=${encodeURIComponent(runId)}`)).json();
      showing.result = r;
      renderResult(r);
      setState('done');
      if (r.search) { showing.search = r.search; renderNotes(r.search); }
    } catch {
      /* 忽略，继续轮询 */
    }
  }
  renderNotes(null);
  renderResult(null);
  poll();
  setInterval(poll, 1500);
})();
