'use strict';

/** "2.3万" / "1,203" / "8900w" / 1234 → 整数 */
function toCount(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Math.round(v);
  const s = String(v).trim().replace(/,/g, '');
  const n = parseFloat(s);
  if (!Number.isFinite(n)) return 0;
  if (s.includes('万')) return Math.round(n * 10000);
  if (/[wW]$/.test(s)) return Math.round(n * 10000);
  return Math.round(n);
}

/** 估个热度分，用于我们自己排序 */
function heatScore(note) {
  return note.likes * 3 + note.collects * 5 + note.comments * 8;
}

module.exports = { toCount, heatScore };
