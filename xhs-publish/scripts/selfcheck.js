'use strict';

/** 离线自检：不启 HTTP，直接跑 搜索→生成→封面，验证链路 */
const fs = require('node:fs');
const path = require('node:path');
const config = require('../src/config');
const { search } = require('../src/search');
const { generate } = require('../src/pipeline');
const { renderCovers } = require('../src/cover');

(async () => {
  const topic = process.argv[2] || '氨基酸洗面奶 干皮';
  console.log('→ 配置');
  console.log('  llm   :', config.llm.mode, config.llm.apiKey ? '(有 Key)' : '(无 Key → mock)');
  console.log('  搜索  :', config.search.provider);
  console.log('  封面  : PowerShell + System.Drawing');
  console.log('');

  const t0 = Date.now();
  const searchResult = await search({ keyword: topic });
  console.log(`→ 搜索：${searchResult.items.length} 条（${searchResult.source}，${Date.now() - t0}ms）`);
  for (const n of searchResult.items.slice(0, 3)) {
    console.log(`   · ${n.title} | 赞 ${n.likes} | ${n.content ? '有正文' : '无正文'}`);
  }

  const t1 = Date.now();
  const result = await generate({
    topic,
    background: '',
    style: '热情、像闺蜜聊天',
    searchResult,
    onEvent: (e) => console.log(`   [stage] ${e.stage}`),
  });
  console.log(`→ 生成完成（${Date.now() - t1}ms）`);
  console.log('   标题:', result.title);
  console.log('   前言:', result.foreword);
  console.log('   正文:', result.body.length, '字');
  console.log('   标签:', result.tags.join(' '));

  const runId = `selfcheck-${Date.now()}`;
  const dir = path.join(config.dataDir, runId);
  fs.mkdirSync(dir, { recursive: true });
  const t2 = Date.now();
  const files = await renderCovers(result, path.join(dir, 'covers'));
  console.log(`→ 封面 ${files.length} 张（${Date.now() - t2}ms）`);
  for (const f of files) {
    const kb = (fs.statSync(f).size / 1024).toFixed(0);
    console.log(`   · ${path.basename(f)}  ${kb} KB`);
  }

  fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ ...result, covers: files }, null, 2));
  console.log('\n输出目录:', dir);
})().catch((e) => {
  console.error('自检失败:', e.message);
  process.exit(1);
});
