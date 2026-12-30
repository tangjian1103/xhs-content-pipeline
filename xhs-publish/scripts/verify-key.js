'use strict';
/** 验证 DeepSeek Key 可用性 */
const key = process.argv[2];
if (!key) {
  console.error('用法: node scripts/verify-key.js sk-xxx');
  process.exit(1);
}

(async () => {
  const t = Date.now();
  const r = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: 'deepseek-chat',
      messages: [{ role: 'user', content: '只回复两个字：可用' }],
      max_tokens: 20,
      stream: false,
    }),
    signal: AbortSignal.timeout(60000),
  });
  const text = await r.text();
  console.log('HTTP', r.status, `(${Date.now() - t}ms)`);
  if (r.ok) {
    const j = JSON.parse(text);
    console.log('model:', j.model);
    console.log('reply:', j.choices?.[0]?.message?.content);
    console.log('usage:', JSON.stringify(j.usage));
  } else {
    console.log('body:', text.slice(0, 300));
  }
})().catch((e) => console.error('ERR', e.message));
