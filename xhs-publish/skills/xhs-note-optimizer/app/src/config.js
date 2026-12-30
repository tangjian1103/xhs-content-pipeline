'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

/** 极简 env 解析，零依赖；先读 .env.default，再用 .env 覆盖 */
function readEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function loadEnv() {
  const merged = {
    ...readEnvFile(path.join(ROOT, '.env.default')),
    ...readEnvFile(path.join(ROOT, '.env')),
  };
  for (const [key, val] of Object.entries(merged)) {
    if (process.env[key] === undefined) process.env[key] = val;
  }
}
loadEnv();

const num = (v, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};

const config = {
  root: ROOT,
  port: num(process.env.PORT, 3211),
  publicDir: path.join(ROOT, 'public'),
  dataDir: path.join(ROOT, 'data'),

  llm: {
    baseUrl: (process.env.LLM_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, ''),
    apiKey: process.env.LLM_API_KEY || '',
    model: process.env.LLM_MODEL || 'deepseek-chat',
    temperature: num(process.env.LLM_TEMPERATURE, 0.7),
    mode: (process.env.LLM_MODE || 'live').toLowerCase(), // live | mock
  },

  search: {
    provider: (process.env.SEARCH_PROVIDER || 'mock').toLowerCase(),
    topN: num(process.env.SEARCH_TOP_N, 10),
    contentTopN: num(process.env.SEARCH_CONTENT_TOP_N, 3),
    sort: process.env.SEARCH_SORT || '最多点赞',
    mcp: {
      url: process.env.MCP_URL || 'http://127.0.0.1:18060/mcp',
      token: process.env.MCP_TOKEN || '',
      timeoutMs: num(process.env.MCP_TIMEOUT_MS, 120000),
    },
    httpUrl: process.env.SEARCH_HTTP_URL || 'http://127.0.0.1:3210/api/search',
  },

  mcpBrowserBin: process.env.MCP_BROWSER_BIN || '',

  cover: {
    templates: (process.env.COVER_TEMPLATES || 'warm,paper,dark')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    maxPages: num(process.env.COVER_MAX_PAGES, 6),
  },
};

module.exports = config;
