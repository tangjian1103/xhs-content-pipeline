'use strict';

const config = require('./config');

class LLMError extends Error {}

/**
 * OpenAI 兼容 chat completion（默认 DeepSeek）
 * 带超时 + 一次重试，失败抛 LLMError
 */
async function chat({ system, user, temperature, json = false, maxTokens = 2048 }) {
  const { baseUrl, apiKey, model } = config.llm;
  if (!apiKey) throw new LLMError('未配置 LLM_API_KEY');

  const body = {
    model,
    messages: [
      ...(system ? [{ role: 'system', content: system }] : []),
      { role: 'user', content: user },
    ],
    temperature: temperature ?? config.llm.temperature,
    max_tokens: maxTokens,
    stream: false,
  };
  if (json) body.response_format = { type: 'json_object' };

  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 120000);
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: ac.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new LLMError(`LLM ${res.status}: ${text.slice(0, 300)}`);
      }
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (!content) throw new LLMError('LLM 返回为空');
      return content.trim();
    } catch (err) {
      lastErr = err.name === 'AbortError' ? new LLMError('LLM 请求超时') : err;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 1200));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

/** 从模型输出里抠出 JSON（容忍 ```json 包裹和前后废话） */
function parseJSON(text) {
  const cleaned = String(text)
    .replace(/^\uFEFF/, '')
    .replace(/```(?:json)?/gi, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new LLMError(`无法解析 JSON：${cleaned.slice(0, 200)}`);
  }
}

module.exports = { chat, parseJSON, LLMError };
