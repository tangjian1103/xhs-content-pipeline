'use strict';

const config = require('../config');

/**
 * 兼容 V1 工作流里的搜索接口形态：
 *   POST { url }  body { keywords, sort, contentTopN }
 * 返回接受：数组 / {items:[]} / {data:[]} / {notes:[]}
 */
async function searchHttp({ keyword, topN = 10, contentTopN = 3 }) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 60000);
  try {
    const res = await fetch(config.search.httpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        keywords: keyword,
        sort: 'popularity_descending',
        contentTopN,
      }),
      signal: ac.signal,
    });
    if (!res.ok) {
      throw new Error(`搜索接口 ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }
    const data = await res.json();
    const list = Array.isArray(data)
      ? data
      : data.items || data.data || data.notes || data.results || [];
    if (!Array.isArray(list)) throw new Error('搜索接口返回结构无法识别');
    return list.slice(0, topN);
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { searchHttp };
