/*
 * 市有不動產活化地圖 — 資料整併管線
 *
 * 用法：node scripts/build_land.mjs
 * 將 14 份市有不動產資料正規化為統一紀錄，依「活化生命週期」分群、解析行政區、
 * 彙整各區統計，並複製區界 GeoJSON 與地上權落點。
 *
 * 產出：land_active_map/data/records.json、summary.json、districts.geojson、points.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(ROOT, 'land_active_map', 'data');

const num = v => { const n = Number(String(v ?? '').replace(/[, ]/g, '')); return isFinite(n) ? n : 0; };
const L = k => JSON.parse(fs.readFileSync(path.join(DIR, `${k}.json`), 'utf8'));

const DISTRICTS = ['中正', '大同', '中山', '松山', '大安', '萬華', '信義', '士林', '北投', '內湖', '南港', '文山'];
function district(...texts) {
  for (const t of texts) {
    if (!t) continue;
    const m = String(t).match(new RegExp(`(${DISTRICTS.join('|')})區?`));
    if (m) return m[1] + '區';
  }
  return null;
}

// 活化生命週期四階段
const GROUPS = {
  idle:    { label: '待活化（閒置／尚未利用）', color: '#C8A04B' },
  tender:  { label: '招標處分中（標租／標售）', color: '#1C6FB0' },
  renewal: { label: '都市更新中',               color: '#7B61A8' },
  active:  { label: '已活化（地上權／委外／都更分回）', color: '#1d9e75' },
};

// 各資料集設定：group、名稱欄、面積欄、金額欄(元)、行政區來源
const CFG = {
  idle_land:        { group: 'idle', sub: '閒置土地',     name: '土地標示',          area: '列管面積_㎡',                 distFrom: ['土地標示'], zone: '都市計畫使用分區' },
  unused_land:      { group: 'idle', sub: '尚未利用土地', name: '段代碼_段小段_地號', area: '面積_m2',                      distField: '行政區' },
  unused_building:  { group: 'idle', sub: '尚未利用建物', name: '門牌',              area: 'AREA_平方公尺',                distField: '行政區', use: '原使用用途' },
  adopt:            { group: 'idle', sub: '待認養綠美化', name: '土地標示',          area: '可提供使用面積_㎡',             distFrom: ['土地標示'], zone: '都市計畫使用分區' },
  lease:            { group: 'tender', sub: '公開標租',   name: '建物門牌/地號',     area: '出租面積_㎡', amount: '得標價_元', distFrom: ['建物門牌/地號'] },
  sale:             { group: 'tender', sub: '公開標售',   name: '標案名稱',          area: '面積_㎡',     amount: '得標價',   distFrom: ['土地標示', '建物門牌'] },
  renewal_progress: { group: 'renewal', sub: '參與都更（進行中）', name: '案名',     area: '更新前市有土地總面積（平方公尺）', distField: '地區別', status: '最新辦理情形' },
  renewal_lead:     { group: 'renewal', sub: '主導都更',  name: '案件名稱',          area: '市有地面積合計_AREA',           distField: '地區別', status: '辦理階段' },
  renewal_done:     { group: 'active', sub: '都更分回完工', name: '案名',            area: '更新前市有土地總面積（平方公尺）_AREA', distField: '地區別', status: '分回房屋使用現況' },
  superficies:      { group: 'active', sub: '設定地上權', name: '案名',              area: '基地面積_㎡', amountYi: '決標權利金_金額_億元', distFrom: ['地號'], status: '現況', tenant: '承租人' },
  mnd_coop:         { group: 'active', sub: '地上權（國有合作）', name: '案名',       area: '面積_m2',     amountYi: '得標權利金_億元', distFrom: ['地段號'], tenant: '得標人' },
  entrusted:        { group: 'active', sub: '委外經營',   name: '案件名稱',          distFrom: ['案件名稱'], tenant: '受託單位' },
};

function fieldLike(fields, exact) {
  if (fields.includes(exact)) return exact;
  const norm = s => s.replace(/[（）()]/g, '');
  return fields.find(f => norm(f) === norm(exact)) || null;
}

const records = [];
for (const [key, cfg] of Object.entries(CFG)) {
  const d = L(key);
  const f = d.fields;
  const areaF = cfg.area ? fieldLike(f, cfg.area) : null;
  const amtF = cfg.amount ? fieldLike(f, cfg.amount) : null;
  const amtYiF = cfg.amountYi ? fieldLike(f, cfg.amountYi) : null;
  for (const r of d.rows) {
    const name = (r[cfg.name] || '').trim();
    if (!name || name === '現無資料') continue;
    const dist = cfg.distField
      ? district(r[cfg.distField]) || district(...(cfg.distFrom || []).map(c => r[c]))
      : district(...(cfg.distFrom || []).map(c => r[c]));
    const amount = amtYiF ? num(r[amtYiF]) * 1e8 : amtF ? num(r[amtF]) : 0;
    records.push({
      ds: key, group: cfg.group, sub: cfg.sub, name,
      district: dist, area: areaF ? num(r[areaF]) : 0, amount,
      use: cfg.use ? (r[cfg.use] || '') : (cfg.zone ? (r[cfg.zone] || '') : ''),
      status: cfg.status ? (r[cfg.status] || '') : '',
      tenant: cfg.tenant ? (r[cfg.tenant] || '') : '',
    });
  }
}

// 各群組統計
const byGroup = {};
for (const g of Object.keys(GROUPS)) {
  const rs = records.filter(r => r.group === g);
  byGroup[g] = { label: GROUPS[g].label, color: GROUPS[g].color, count: rs.length, area: rs.reduce((s, r) => s + r.area, 0), amount: rs.reduce((s, r) => s + r.amount, 0) };
}

// 各行政區 × 群組
const byDistrict = {};
for (const dname of DISTRICTS.map(d => d + '區')) {
  const rs = records.filter(r => r.district === dname);
  const o = { total: rs.length, area: rs.reduce((s, r) => s + r.area, 0) };
  for (const g of Object.keys(GROUPS)) o[g] = rs.filter(r => r.group === g).length;
  byDistrict[dname] = o;
}
const noDistrict = records.filter(r => !r.district).length;

// 市有財產總額（最新年度）
const assets = L('assets_total');
const aF = assets.fields[assets.fields.length - 1];
const years = [...new Set(assets.rows.map(r => r['年度']))].sort();
const latestY = years[years.length - 1];
const assetTotal = assets.rows.filter(r => r['年度'] === latestY).reduce((s, r) => s + num(r[aF]), 0);

// 地上權落點（沿用 bot_cases 已核定座標）
let points = [];
try {
  const geo = JSON.parse(fs.readFileSync(path.join(ROOT, 'bot_cases/data/geo.json'), 'utf8'));
  points = geo.cases.filter(c => c.lat != null).map(c => ({
    name: c.geo_label || c.name, lat: c.lat, lng: c.lng,
    tenant: c.tenant, royalty: c.royalty, status: c.status,
  }));
} catch { /* 無則略過 */ }

// 複製區界 GeoJSON
try {
  fs.copyFileSync(path.join(ROOT, 'tax_dashboard/data/districts.geojson'), path.join(DIR, 'districts.geojson'));
} catch { /* */ }

const meta = { fetched_at: new Date().toISOString(), source: '臺北市資料大平臺 data.taipei（臺北市政府財政局）' };
fs.writeFileSync(path.join(DIR, 'records.json'), JSON.stringify({ ...meta, total: records.length, records }));
fs.writeFileSync(path.join(DIR, 'summary.json'), JSON.stringify({
  ...meta, byGroup, byDistrict, noDistrict,
  assetTotal, assetYear: latestY, groups: GROUPS,
}, null, 1));
fs.writeFileSync(path.join(DIR, 'points.json'), JSON.stringify({ ...meta, points }, null, 1));

console.log(`紀錄 ${records.length} 筆，可定位行政區 ${records.length - noDistrict}、無行政區 ${noDistrict}`);
for (const [g, v] of Object.entries(byGroup)) console.log(`  ${g.padEnd(8)} ${String(v.count).padStart(4)} 筆  面積 ${Math.round(v.area).toLocaleString()} ㎡  金額 ${(v.amount / 1e8).toFixed(1)} 億`);
console.log(`  地上權落點 ${points.length}、市有財產總額(${latestY}) ${(assetTotal / 1e12).toFixed(2)} 兆`);
