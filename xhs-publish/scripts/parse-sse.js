'use strict';
/** 解析 SSE 日志并汇总 */
const fs = require('node:fs');
const file = process.argv[2] || 'sse-real.log';
const t = fs.readFileSync(file, 'utf8');
const events = t
  .split(/\n\n/)
  .map((b) => b.split('\n').find((l) => l.startsWith('data:')))
  .filter(Boolean)
  .map((l) => {
    try {
      return JSON.parse(l.slice(5));
    } catch {
      return null;
    }
  })
  .filter(Boolean);

console.log('事件序列:', events.map((e) => e.type + (e.stage ? ':' + e.stage : '')).join(' → '));
const err = events.find((e) => e.type === 'error');
if (err) console.log('错误:', err.message);
const warn = events.filter((e) => e.type === 'warn');
warn.forEach((w) => console.log('警告:', w.message));
const sr = events.find((e) => e.type === 'search');
if (sr) console.log(`搜索: ${sr.source} / ${sr.count} 条`);
const r = events.find((e) => e.type === 'result');
if (r) {
  const d = r.data;
  console.log('\n标题:', d.title);
  console.log('前言:', d.foreword);
  console.log('正文:', d.body.length, '字');
  console.log('标签:', d.tags.join(' '));
  console.log('封面:', d.covers.length, '张');
  console.log('runId:', d.runId);
  console.log('参考笔记前3:');
  (d.search?.top || []).slice(0, 3).forEach((n, i) => {
    console.log(`  ${i + 1}. ${n.title} | 赞${n.likes} | ${n.content ? '有正文' : '无正文'}`);
  });
}
