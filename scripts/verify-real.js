'use strict';
/** 真实链路验证：DeepSeek 跑四个节点（搜索可 mock），打印真实产出 */
const fs = require('node:fs');
const path = require('node:path');
const config = require('../src/config');
const { search } = require('../src/search');
const { generate } = require('../src/pipeline');
const { renderCovers } = require('../src/cover');

(async () => {
  const topic = process.argv[2] || '氨基酸洗面奶 干皮';
  const provider = process.argv[3]; // 可选：mcp / mock

  console.log('=== 真实链路验证 ===');
  console.log('LLM   :', config.llm.mode, '|', config.llm.model, '| key:', config.llm.apiKey ? '已配置' : '缺失');
  console.log('搜索  :', provider || config.search.provider);
  console.log('');

  const t0 = Date.now();
  const searchResult = await search({ keyword: topic, provider });
  console.log(`[1] 搜索 ${searchResult.items.length} 条，${Date.now() - t0}ms（来源 ${searchResult.source}）`);
  searchResult.items.slice(0, 3).forEach((n, i) => {
    console.log(`    ${i + 1}. ${n.title} | 赞 ${n.likes} | ${n.content ? '正文 ' + n.content.length + ' 字' : '无正文'}`);
  });

  const t1 = Date.now();
  const result = await generate({
    topic,
    background: '产品是氨基酸洁面，适合干皮，主打洗后不紧绷',
    style: '像闺蜜聊天，热情',
    searchResult,
    onEvent: (e) => process.stdout.write(`    → ${e.stage}\n`),
  });
  console.log(`[2] 生成完成 ${Date.now() - t1}ms`);
  console.log('    标题  :', result.title);
  console.log('    前言  :', result.foreword);
  console.log('    正文  :', result.body.replace(/\n/g, ' / ').slice(0, 180), '…');
  console.log('    标签  :', result.tags.join(' '));
  console.log('    分析  :', String(result.analysis.summary || '').slice(0, 160), '…');

  const runId = `real-${Date.now()}`;
  const dir = path.join(config.dataDir, runId);
  fs.mkdirSync(dir, { recursive: true });
  const t2 = Date.now();
  const files = await renderCovers(result, path.join(dir, 'covers'));
  console.log(`[3] 封面 ${files.length} 张，${Date.now() - t2}ms`);
  files.forEach((f) => console.log(`    ${path.basename(f)} ${(fs.statSync(f).size / 1024).toFixed(0)}KB`));

  fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ ...result, covers: files }, null, 2));
  console.log('\n产物:', dir);
})().catch((e) => {
  console.error('失败:', e.message);
  process.exit(1);
});
