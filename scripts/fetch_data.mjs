/*
 * 臺北市財政局開放資料 — 本地快照抓取腳本
 *
 * 用法：
 *   node scripts/fetch_data.mjs            # 抓全部三個應用
 *   node scripts/fetch_data.mjs tax_dashboard
 *
 * 流程：pid → dataset.view 取得 rid 與中介資料 → resource.download 下載 CSV
 *       → 解析為 JSON，寫入 <app>/data/<key>.json 與 <app>/data/_meta.json
 *
 * 不需 API 金鑰，不需登入；資料來源 https://data.taipei
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE = 'https://data.taipei/api/frontstage/tpeod';

const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'datasets.json'), 'utf8'));
const onlyApp = process.argv[2];

// ── CSV 解析（處理引號內逗號） ──────────────────────
function parseCSV(text) {
  const clean = text.replace(/^﻿/, '');
  const rows = [];
  let row = [], field = '', inQ = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (inQ) {
      if (c === '"') { if (clean[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c === '\r') { /* skip */ }
    else field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  if (!rows.length) return { fields: [], rows: [] };
  const fields = rows[0].map(h => h.trim());
  const out = rows.slice(1)
    .filter(r => r.some(c => c !== ''))
    .map(r => Object.fromEntries(fields.map((h, i) => [h, (r[i] ?? '').trim()])));
  return { fields, rows: out };
}

// 以 UTF-8 解碼；若出現亂碼字元，改用 Big5。
function decode(buf) {
  const u8 = new TextDecoder('utf-8').decode(buf);
  if (!u8.includes('�')) return u8;
  try { return new TextDecoder('big5').decode(buf); } catch { return u8; }
}

async function fetchJSON(url) {
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

async function fetchDataset(ds) {
  const view = await fetchJSON(`${BASE}/dataset.view?id=${ds.pid}`);
  const p = view.payload;
  const res = (p.resources || []).find(r => /csv/i.test(r.mimetype || r.file_name || '')) || p.resources?.[0];
  if (!res) throw new Error(`無資源檔：${ds.title}`);

  const buf = await (await fetch(`${BASE}/dataset/resource.download?rid=${res.rid}`)).arrayBuffer();
  const { fields, rows } = parseCSV(decode(buf));

  return {
    key: ds.key,
    title: p.title || ds.title,
    pid: ds.pid,
    rid: res.rid,
    detailUrl: `https://data.taipei/dataset/detail?id=${ds.pid}`,
    updateFreq: p.update_freq_desc || '',
    changed: p.changed || '',
    fields,
    rowCount: rows.length,
    rows,
  };
}

async function run() {
  const apps = Object.keys(config).filter(k => !k.startsWith('_') && (!onlyApp || k === onlyApp));
  for (const app of apps) {
    const dir = path.join(ROOT, app, 'data');
    fs.mkdirSync(dir, { recursive: true });
    const meta = { fetched_at: new Date().toISOString(), source: config._source, datasets: [] };
    console.log(`\n▌ ${app}`);
    for (const ds of config[app]) {
      try {
        const data = await fetchDataset(ds);
        fs.writeFileSync(path.join(dir, `${ds.key}.json`), JSON.stringify(data));
        meta.datasets.push({ key: ds.key, title: data.title, changed: data.changed, updateFreq: data.updateFreq, rows: data.rowCount, detailUrl: data.detailUrl });
        console.log(`  ✓ ${ds.key.padEnd(15)} ${data.rowCount} 列  (${data.changed})`);
      } catch (e) {
        console.log(`  ✗ ${ds.key.padEnd(15)} ${e.message}`);
      }
    }
    fs.writeFileSync(path.join(dir, '_meta.json'), JSON.stringify(meta, null, 2));
  }
  console.log('\n完成。');
}

run().catch(e => { console.error(e); process.exit(1); });
