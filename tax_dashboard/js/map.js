/* 各行政區稅負面量圖（choropleth）— 獨立於 app.js。
 * 資料：地價稅／房屋稅開徵概況（按性別分，即自然人）＋ 臺北市區界 GeoJSON。 */

import { loadJSON, chartTheme } from '../../shared/data.js';

const num = v => { const n = Number(String(v ?? '').replace(/[, ]/g, '')); return isFinite(n) ? n : 0; };
const NAME = '行政區別';

const METRICS = [
  { key: 'land_tax',    label: '地價稅查定稅額', unit: '億元', ds: 'district_land',  match: '查定稅額', scale: v => v * 1000 / 1e8 },
  { key: 'house_count', label: '房屋稅納稅戶數', unit: '戶',   ds: 'district_house', match: '戶數',     scale: v => v },
  { key: 'house_value', label: '房屋課稅現值',   unit: '億元', ds: 'district_house', match: '現值',     scale: v => v / 1e8 },
];

const fmt = (v, unit) => unit === '戶'
  ? Math.round(v).toLocaleString('en-US') + ' 戶'
  : v.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' 億';

// 兩端色之間線性插值
function lerpColor(a, b, t) {
  const h = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
  const [r1, g1, b1] = h(a), [r2, g2, b2] = h(b);
  const m = (x, y) => Math.round(x + (y - x) * t);
  return `rgb(${m(r1, r2)},${m(g1, g2)},${m(b1, b2)})`;
}

let DATA = {}, GEO, map, layer, state = {}, th;

init();

async function init() {
  th = chartTheme();
  try {
    GEO = await loadJSON('data/districts.geojson');
    DATA.district_land = await loadJSON('data/district_land.json');
    DATA.district_house = await loadJSON('data/district_house.json');
  } catch { return; }

  state.metric = METRICS[0];
  buildSelect();

  map = L.map('taxmap', { scrollWheelZoom: false, zoomControl: true }).setView([25.07, 121.55], 11);
  map.on('mouseover', () => map.scrollWheelZoom.enable()).on('mouseout', () => map.scrollWheelZoom.disable());
  L.tileLayer(`https://{s}.basemaps.cartocdn.com/${th.dark ? 'dark_all' : 'light_all'}/{z}/{x}/{y}{r}.png`,
    { subdomains: 'abcd', maxZoom: 19, attribution: '© OpenStreetMap © CARTO' }).addTo(map);

  render();
  addEventListener('resize', () => map.invalidateSize());
}

function buildSelect() {
  const sel = document.getElementById('mapMetric');
  sel.innerHTML = METRICS.map((m, i) => `<option value="${i}">${m.label}（${m.unit}）</option>`).join('');
  sel.onchange = () => { state.metric = METRICS[+sel.value]; render(); };
}

// 各行政區數值（男+女合計）
function valuesFor(metric) {
  const ds = DATA[metric.ds];
  const cols = ds.fields.filter(f => f.includes(metric.match));
  const out = {};
  for (const r of ds.rows) {
    const name = (r[NAME] || ds.fields[0] && r[ds.fields[0]] || '').trim();
    const raw = cols.reduce((s, c) => s + num(r[c]), 0);
    out[name] = metric.scale(raw);
  }
  return out;
}

function render() {
  const m = state.metric;
  const vals = valuesFor(m);
  const arr = Object.values(vals);
  const min = Math.min(...arr), max = Math.max(...arr);
  const lo = th.dark ? '#14304a' : '#dde8f3';
  const hi = th.dark ? '#5fa0e0' : '#0B3D6B';
  const color = v => lerpColor(lo, hi, max > min ? (v - min) / (max - min) : 0.5);

  if (layer) layer.remove();
  layer = L.geoJSON(GEO, {
    style: f => ({
      fillColor: color(vals[f.properties.name] ?? min),
      weight: 1, color: th.dark ? '#0e1620' : '#ffffff', fillOpacity: 0.85,
    }),
    onEachFeature: (f, lyr) => {
      const name = f.properties.name;
      const v = vals[name] ?? 0;
      lyr.bindTooltip(`<b>${name}</b><br>${m.label}：${fmt(v, m.unit)}`, { sticky: true });
      lyr.on({
        mouseover: e => e.target.setStyle({ weight: 2.5, color: th.gold }),
        mouseout: e => layer.resetStyle(e.target),
      });
    },
  }).addTo(map);
  map.fitBounds(layer.getBounds(), { padding: [12, 12] });

  renderLegend(min, max, m, lo, hi);
  const ranked = Object.entries(vals).sort((a, b) => b[1] - a[1]);
  document.getElementById('mapNote').textContent =
    `最高 ${ranked[0][0]} ${fmt(ranked[0][1], m.unit)}、最低 ${ranked.at(-1)[0]} ${fmt(ranked.at(-1)[1], m.unit)}。` +
    `資料：${DATA[m.ds].title}（按性別分，即自然人合計）；更新 ${(DATA[m.ds].changed || '').slice(0, 10)}。`;
}

function renderLegend(min, max, m, lo, hi) {
  const steps = 6;
  const ramp = Array.from({ length: steps }, (_, i) =>
    `<span style="background:${lerpColor(lo, hi, i / (steps - 1))}"></span>`).join('');
  document.getElementById('mapLegend').innerHTML =
    `<span>${fmt(min, m.unit)}</span><div class="ramp">${ramp}</div><span>${fmt(max, m.unit)}</span>
     <span style="margin-left:auto">顏色越深＝${m.label}越高</span>`;
}
