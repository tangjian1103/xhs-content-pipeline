'use strict';

const { searchMock } = require('./mock');
const { searchMcp } = require('./mcp');
const { searchHttp } = require('./http');
const config = require('../config');
const { toCount } = require('../utils');

/**
 * 统一笔记结构（与 V1 工作流分析节点的字段说明一致）
 * { title, author, likes, collects, comments, isVideo, cover, url, content, tags }
 */
function normalizeNote(n) {
  const note = {
    title: String(n.title || '').trim(),
    author: String(n.author || '').trim(),
    likes: toCount(n.likes),
    collects: toCount(n.collects),
    comments: toCount(n.comments),
    isVideo: Boolean(n.isVideo),
    cover: n.cover || '',
    url: n.url || '',
  };
  if (n.content) note.content = String(n.content).trim();
  if (Array.isArray(n.tags) && n.tags.length) note.tags = n.tags.map(String);
  if (n.noteId) note.noteId = n.noteId;
  if (n.xsecToken) note.xsecToken = n.xsecToken;
  return note;
}

async function search({ keyword, topN, contentTopN, provider, sortBy }) {
  const picked = (provider || config.search.provider).toLowerCase();
  const opts = {
    keyword,
    topN: topN ?? config.search.topN,
    contentTopN: contentTopN ?? config.search.contentTopN,
    sortBy: sortBy || config.search.sort,
  };

  let raw;
  let source = picked;
  switch (picked) {
    case 'mcp':
      raw = await searchMcp(opts);
      break;
    case 'http':
      raw = await searchHttp(opts);
      break;
    case 'mock':
      raw = await searchMock(opts);
      break;
    default:
      throw new Error(`未知的搜索源：${picked}`);
  }

  const items = (raw || []).map(normalizeNote).filter((n) => n.title || n.content);
  return { source, items };
}

module.exports = { search, normalizeNote, toCount };
