'use strict';

const config = require('../config');
const { toCount } = require('../utils');

/* ------------------------------------------------------------------ *
 * 极简 MCP 客户端（Streamable HTTP）
 * 只实现用得到的：initialize / tools/list / tools/call
 * ------------------------------------------------------------------ */

class McpClient {
  constructor({ url, token, timeoutMs }) {
    this.url = url;
    this.token = token;
    this.timeoutMs = timeoutMs;
    this.sessionId = null;
    this.nextId = 1;
    this.protocolVersion = '2025-03-26';
  }

  headers() {
    const h = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': this.protocolVersion,
    };
    if (this.token) h.Authorization = `Bearer ${this.token}`;
    if (this.sessionId) h['Mcp-Session-Id'] = this.sessionId;
    return h;
  }

  async post(payload) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), this.timeoutMs);
    try {
      const res = await fetch(this.url, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
        signal: ac.signal,
      });

      const sid = res.headers.get('mcp-session-id');
      if (sid) this.sessionId = sid;

      if (res.status === 202 || res.status === 204) return null;

      const ct = res.headers.get('content-type') || '';
      const text = await res.text();
      if (!res.ok) {
        throw new Error(`MCP HTTP ${res.status}: ${text.slice(0, 300)}`);
      }
      if (!text) return null;

      if (ct.includes('text/event-stream')) {
        let last = null;
        for (const line of text.split(/\r?\n/)) {
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            const msg = JSON.parse(raw);
            if (msg && (msg.result !== undefined || msg.error)) last = msg;
          } catch {
            /* 忽略非 JSON 心跳 */
          }
        }
        if (!last) throw new Error('MCP 事件流里没有有效响应');
        return last;
      }

      return JSON.parse(text);
    } finally {
      clearTimeout(timer);
    }
  }

  async rpc(method, params) {
    const id = this.nextId++;
    const msg = await this.post({ jsonrpc: '2.0', id, method, params });
    if (msg?.error) {
      throw new Error(`MCP ${method} 失败: ${msg.error.message || JSON.stringify(msg.error)}`);
    }
    return msg?.result ?? msg;
  }

  async initialize() {
    const result = await this.rpc('initialize', {
      protocolVersion: this.protocolVersion,
      capabilities: {},
      clientInfo: { name: 'xhs-studio', version: '1.0.0' },
    });
    if (result?.protocolVersion) this.protocolVersion = result.protocolVersion;
    // notification，无 id，服务端一般回 202
    await this.post({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} }).catch(
      () => undefined,
    );
    return result;
  }

  async listTools() {
    const result = await this.rpc('tools/list', {});
    return Array.isArray(result?.tools) ? result.tools : [];
  }

  async callTool(name, args) {
    const result = await this.rpc('tools/call', { name, arguments: args });
    if (result?.isError) {
      const msg = (result.content || []).map((c) => c?.text).filter(Boolean).join(' ');
      throw new Error(`工具 ${name} 返回错误: ${msg || '未知错误'}`);
    }
    return result;
  }
}

/** 把 MCP 工具结果解成 JS 值：优先 structuredContent，其次 content[].text 里的 JSON */
function unwrapToolResult(result) {
  if (!result) return null;
  if (result.structuredContent) return result.structuredContent;
  const texts = (result.content || [])
    .filter((c) => c && c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text);
  if (!texts.length) return null;
  const joined = texts.join('\n');
  try {
    return JSON.parse(joined);
  } catch {
    return { _raw: joined };
  }
}

/* ------------------------------------------------------------------ *
 * 结构提取：小红书 feed 在不同版本里层级不一，用宽松遍历兜底
 * ------------------------------------------------------------------ */

function deepCollectFeeds(node, out = [], depth = 0) {
  if (!node || typeof node !== 'object' || depth > 8) return out;
  if (Array.isArray(node)) {
    for (const item of node) deepCollectFeeds(item, out, depth + 1);
    return out;
  }

  // 形态一：搜索结果 feeds[].noteCard
  const card = node.note_card || node.noteCard;
  if (card && typeof card === 'object') {
    out.push({ feed: node, card });
    return out;
  }

  // 形态二：详情 data.note（noteId + desc/interactInfo）
  if (
    node.noteId &&
    (node.desc !== undefined || node.interactInfo || node.interact_info || node.imageList)
  ) {
    out.push({ feed: node, card: node });
    return out;
  }

  for (const key of Object.keys(node)) {
    const v = node[key];
    if (v && typeof v === 'object') deepCollectFeeds(v, out, depth + 1);
  }
  return out;
}

function pickCover(card) {
  const c = card.cover || card.cover_info || card.coverInfo || {};
  return (
    c.url_default ||
    c.urlDefault ||
    c.url_pre ||
    c.urlPre ||
    c.url ||
    card.image_list?.[0]?.url_default ||
    card.imageList?.[0]?.urlDefault ||
    card.imageList?.[0]?.urlPre ||
    card.image_list?.[0]?.urlPre ||
    ''
  );
}

/** 正文里的小红书话题标记：#话题[话题]# */
const TAG_MARK = /#([^#\[\]\s]{1,30})(?:\[话题\])?#/g;

function tagsFromDesc(desc) {
  const out = [];
  let m;
  TAG_MARK.lastIndex = 0;
  while ((m = TAG_MARK.exec(String(desc || '')))) out.push(m[1]);
  return [...new Set(out)];
}

function pickTags(card) {
  const list = card.tag_list || card.tagList || card.tags;
  if (Array.isArray(list) && list.length) {
    const fromList = list
      .map((t) => (typeof t === 'string' ? t : t?.name))
      .filter(Boolean)
      .map((s) => String(s).replace(/^#/, ''));
    if (fromList.length) return [...new Set(fromList)];
  }
  return tagsFromDesc(card.desc);
}

/** 去掉正文里的话题标记，保留可读文字 */
function cleanDesc(desc) {
  if (!desc) return '';
  return String(desc)
    .replace(/#[^#\[\]\s]{1,30}\[话题\]#/g, ' ')
    .replace(/\[话题\]#/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function mapFeed({ feed, card }) {
  const interact = card.interact_info || card.interactInfo || {};
  const user = card.user || card.author || {};
  const id = feed.id || feed.note_id || card.note_id || card.noteId || '';
  const token = feed.xsec_token || feed.xsecToken || card.xsec_token || '';
  const rawDesc = card.desc || card.description || '';
  const note = {
    noteId: id,
    xsecToken: token,
    title: String(card.display_title || card.displayTitle || card.title || '').trim(),
    author: String(user.nickname || user.nick_name || user.nickName || user.name || '').trim(),
    likes: toCount(interact.liked_count ?? interact.likedCount),
    collects: toCount(interact.collected_count ?? interact.collectedCount),
    comments: toCount(interact.comment_count ?? interact.commentCount),
    isVideo: (card.type || card.note_type) === 'video',
    cover: pickCover(card),
    url: id ? `https://www.xiaohongshu.com/explore/${id}` : '',
  };
  const body = cleanDesc(rawDesc);
  if (body) note.content = body;
  const tags = pickTags(card);
  if (tags.length) note.tags = tags;
  return note;
}

/* ------------------------------------------------------------------ *
 * 对外：搜索 + 补正文
 * ------------------------------------------------------------------ */

async function withClient(fn) {
  const client = new McpClient(config.search.mcp);
  await client.initialize();
  const tools = await client.listTools().catch(() => []);
  return fn(client, tools);
}

/** 按工具 inputSchema 只传它认识的参数，避免因多余字段报错 */
function fitArgs(tools, toolName, desired) {
  const tool = (tools || []).find((t) => t.name === toolName);
  const props = tool?.inputSchema?.properties;
  if (!props) return desired;
  const out = {};
  for (const [k, v] of Object.entries(desired)) {
    if (k in props) out[k] = v;
  }
  return Object.keys(out).length ? out : desired;
}

async function fetchDetail(client, tools, note) {
  if (!note.noteId) return note;
  const desired = { feed_id: note.noteId, xsec_token: note.xsecToken, load_all_comments: false };
  const args = fitArgs(tools, 'get_feed_detail', desired);
  const result = await client.callTool('get_feed_detail', args);
  const payload = unwrapToolResult(result);
  const found = deepCollectFeeds(payload);
  if (!found.length) return note;
  return { ...note, ...mapFeed(found[0]) };
}

async function searchMcp({ keyword, topN = 10, contentTopN = 3, sortBy }) {
  return withClient(async (client, tools) => {
    const desired = {
      keyword,
      filters: sortBy ? { sort_by: sortBy } : {},
    };
    const args = fitArgs(tools, 'search_feeds', desired);
    const result = await client.callTool('search_feeds', args);
    const payload = unwrapToolResult(result);

    const found = deepCollectFeeds(payload);
    if (!found.length) {
      const hint = payload?._raw ? payload._raw.slice(0, 300) : JSON.stringify(payload)?.slice(0, 300);
      throw new Error(`搜索无结果，原始返回：${hint || '空'}`);
    }

    let notes = found.map(mapFeed).filter((n) => n.title || n.content);
    notes = notes.slice(0, topN);

    // 为前若干条补正文与标签（对应 V1 的 contentTopN 语义）
    // 部分视频笔记正文只有话题标签，补完仍无正文就继续试下一条，最多尝试 8 次
    const want = Math.min(contentTopN, notes.length);
    let filled = notes.filter((n) => n.content).length;
    for (let i = 0; i < notes.length && filled < want && i < 8; i++) {
      if (notes[i].content) continue;
      try {
        const detailed = await fetchDetail(client, tools, notes[i]);
        if (detailed.content) filled++;
        notes[i] = detailed;
      } catch {
        /* 详情失败不影响整体 */
      }
    }
    return notes;
  });
}

module.exports = { searchMcp, McpClient, unwrapToolResult, deepCollectFeeds, mapFeed };
