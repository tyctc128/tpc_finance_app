/*
 * 地理編碼（建置時快照）— 將 bot_cases 的市有土地活化案定位到經緯度。
 *
 * 用法：node scripts/geocode.mjs
 * 產出：bot_cases/data/geo.json （案名、座標、權利金、現況、定位方式）
 *
 * 定位來源：
 *  1) OVERRIDE 人工核定座標（地標／興建中案件，最準）
 *  2) OpenStreetMap Nominatim 地理編碼（免金鑰，遵守 1 req/sec）
 * 兩者皆失敗則標記 unresolved，地圖上不顯示。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const UA = 'TaipeiFinanceOpenData/1.0 (Taipei Finance Bureau open-data course demo)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const num = v => { const n = Number(String(v).replace(/[, ]/g, '')); return isFinite(n) ? n : 0; };

// 人工核定座標（依現況建築 / 地段；信義計畫區地標與興建中案件）
const OVERRIDE = {
  '1':  [25.0359, 121.5670, '新光三越信義新天地 A9（松壽路9號）'],
  '5':  [25.0338, 121.5645, '臺北101（信義路五段7號）'],
  '3':  [25.0369, 121.5686, '遠東百貨信義 A13（松仁路58號）'],
  '4':  [25.0334, 121.5675, '全豐盛大樓（信義計畫區 B5）'],
  '7':  [25.0922, 121.5238, '台北士林萬麗酒店（基河路）'],
  '9':  [25.0556, 121.6157, '南軟經貿大樓（南港軟體園區）'],
  '10': [25.0518, 121.5335, '渣打銀行大樓（中山長春段）'],
  '11': [25.0398, 121.5685, '富邦信義 A25 總部（松高路）'],
  '12': [25.0436, 121.5130, '臺北市議會舊址（中正區公園段）'],
  '13': [25.0436, 121.5133, '臺北市議會舊址（中正區公園段）'],
  '14': [25.0772, 121.3660, '新北林口力行段'],
  '15': [25.0350, 121.5680, '信義段四小段32（興建中）'],
  '16': [25.0639, 121.5872, '內湖潭美段（緯創，興建中）'],
  '17': [25.0642, 121.5868, '內湖潭美段（緯穎，興建中）'],
};

async function nominatim(q) {
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1&countrycodes=tw`;
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) return null;
  const d = await r.json();
  if (!d.length) return null;
  return [parseFloat(d[0].lat), parseFloat(d[0].lon), d[0].display_name];
}

function queries(row) {
  const cur = (row['現況'] || '').trim();
  const built = cur && !/興建中|規劃中|建築/.test(cur);
  const out = [];
  if (built) out.push('台北 ' + cur, cur);
  return out;
}

async function run() {
  const sup = JSON.parse(fs.readFileSync(path.join(ROOT, 'bot_cases/data/superficies.json'), 'utf8'));
  const fK = sup.fields.find(f => f.includes('決標權利金'));
  const out = [];
  for (const row of sup.rows) {
    const id = String(row['項目']);
    let coord = null, method = '', label = '';
    if (OVERRIDE[id]) { coord = OVERRIDE[id].slice(0, 2); method = 'curated'; label = OVERRIDE[id][2]; }
    else {
      for (const q of queries(row)) {
        const hit = await nominatim(q);
        await sleep(1200);
        if (hit) { coord = [hit[0], hit[1]]; method = 'nominatim'; label = hit[2]; break; }
      }
    }
    out.push({
      id, name: row['案名'], status: row['現況'] || '', tenant: row['承租人'] || '',
      royalty: num(row[fK]), lot: row['地號'] || '',
      lat: coord ? coord[0] : null, lng: coord ? coord[1] : null,
      method: coord ? method : 'unresolved', geo_label: label,
    });
  }
  const dir = path.join(ROOT, 'bot_cases/data');
  const resolved = out.filter(x => x.lat != null).length;
  fs.writeFileSync(path.join(dir, 'geo.json'), JSON.stringify({
    fetched_at: new Date().toISOString(),
    source: 'OpenStreetMap Nominatim + 人工核定座標',
    note: '座標為地標建築/地段定位，部分案件興建中為概略位置。',
    resolved, total: out.length, cases: out,
  }, null, 1));
  console.log(`地上權 ${resolved}/${out.length} 已定位`);
  for (const c of out) console.log(`  ${c.method === 'curated' ? '◆' : c.lat ? '○' : '✗'} ${c.id.padStart(2)} ${c.status.padEnd(6)} ${c.lat?.toFixed?.(4) ?? '----'},${c.lng?.toFixed?.(4) ?? '----'}  ${c.name.slice(0, 26)}`);
}

run().catch(e => { console.error(e); process.exit(1); });
