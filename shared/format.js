/*
 * 共用格式化工具（三個應用共用）。以 ES module 匯出。
 * 金額來源多為「元」，自動換算為 億 / 萬，並提供千分位、百分比、民國年月解析。
 */

const YI = 1e8;   // 億
const WAN = 1e4;  // 萬

// 數值 → 億元（保留 n 位小數）
export function toYi(v, digits = 1) {
  const n = Number(v) || 0;
  return (n / YI).toFixed(digits);
}

// 數值 → 自適應「億 / 萬 / 元」字串
export function moneyAuto(v) {
  const n = Number(v) || 0;
  const a = Math.abs(n);
  if (a >= YI) return (n / YI).toFixed(a >= 10 * YI ? 0 : 1) + ' 億';
  if (a >= WAN) return Math.round(n / WAN).toLocaleString('en-US') + ' 萬';
  return Math.round(n).toLocaleString('en-US');
}

// 千分位整數
export function comma(v) {
  return Math.round(Number(v) || 0).toLocaleString('en-US');
}

// 百分比（已是百分比數值，例如 35.7）
export function pct(v, digits = 1) {
  const n = Number(v);
  if (!isFinite(n)) return '—';
  return n.toFixed(digits) + '%';
}

// 帶正負號的百分比
export function delta(v, digits = 1) {
  const n = Number(v);
  if (!isFinite(n)) return '—';
  return (n > 0 ? '+' : '') + n.toFixed(digits) + '%';
}

// 民國年月字串 "11505" → { roc: 115, year: 2026, month: 5, label: "115年5月" }
export function parseROC(ym) {
  const s = String(ym).trim();
  const roc = parseInt(s.slice(0, 3), 10);
  const month = parseInt(s.slice(3), 10);
  return { roc, year: roc + 1911, month, ym: s, label: `${roc}年${month}月` };
}

// "115年5月" 短標 → "5月"
export function monthLabel(ym) {
  return parseROC(ym).month + '月';
}

// CSV 字串解析（處理引號內逗號），回傳物件陣列。
export function parseCSV(text) {
  const clean = text.replace(/^﻿/, '');
  const rows = [];
  let row = [], field = '', inQ = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (inQ) {
      if (c === '"') {
        if (clean[i + 1] === '"') { field += '"'; i++; }
        else inQ = false;
      } else field += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c === '\r') { /* skip */ }
      else field += c;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  if (!rows.length) return [];
  const head = rows[0].map(h => h.trim());
  return rows.slice(1)
    .filter(r => r.length && r.some(c => c !== ''))
    .map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

// 把含逗號/空白的數字字串轉成 Number
export function num(v) {
  if (v == null) return 0;
  const s = String(v).replace(/[, ]/g, '');
  if (s === '' || s === '-' || s === '--') return 0;
  const n = Number(s);
  return isFinite(n) ? n : 0;
}
