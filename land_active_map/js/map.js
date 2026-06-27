/* 市有不動產活化地圖 — 行政區面量圖（依活化階段）＋ 地上權地標點位。獨立於 app.js。 */

import { loadJSON, chartTheme } from '../../shared/data.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lerp = (a, b, t) => {
  const h = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
  const [r1, g1, b1] = h(a), [r2, g2, b2] = h(b), m = (x, y) => Math.round(x + (y - x) * t);
  return `rgb(${m(r1, r2)},${m(g1, g2)},${m(b1, b2)})`;
};

let SUM, GEO, PTS, map, layer, ptLayer, th, state = { group: '' };

init();

async function init() {
  th = chartTheme();
  try {
    SUM = await loadJSON('data/summary.json');
    GEO = await loadJSON('data/districts.geojson');
    PTS = (await loadJSON('data/points.json')).points || [];
  } catch { return; }

  const sel = document.getElementById('statusSel');
  const gkeys = Object.keys(SUM.groups);
  sel.innerHTML = `<option value="">全部階段（案件數）</option>` +
    gkeys.map(k => `<option value="${k}">${SUM.groups[k].label.split('（')[0]}</option>`).join('');
  sel.onchange = () => { state.group = sel.value; draw(); };
  document.getElementById('ptToggle').onchange = e => {
    if (e.target.checked) ptLayer.addTo(map); else ptLayer.remove();
  };

  map = L.map('map', { scrollWheelZoom: false }).setView([25.07, 121.55], 11);
  map.on('mouseover', () => map.scrollWheelZoom.enable()).on('mouseout', () => map.scrollWheelZoom.disable());
  L.tileLayer(`https://{s}.basemaps.cartocdn.com/${th.dark ? 'dark_all' : 'light_all'}/{z}/{x}/{y}{r}.png`,
    { subdomains: 'abcd', maxZoom: 19, attribution: '© OpenStreetMap © CARTO' }).addTo(map);

  buildPoints();
  draw();
  addEventListener('resize', () => map.invalidateSize());
}

function valAt(name) {
  const o = SUM.byDistrict[name];
  if (!o) return 0;
  return state.group ? (o[state.group] || 0) : o.total;
}

function draw() {
  const g = state.group;
  const hi = g ? SUM.groups[g].color : '#0B3D6B';
  const lo = th.dark ? '#1a2632' : '#e7eef6';
  const vals = GEO.features.map(f => valAt(f.properties.name));
  const min = Math.min(...vals), max = Math.max(...vals);
  const color = v => lerp(lo, hi, max > min ? (v - min) / (max - min) : 0.5);

  if (layer) layer.remove();
  layer = L.geoJSON(GEO, {
    style: f => ({ fillColor: color(valAt(f.properties.name)), weight: 1, color: th.dark ? '#0e1620' : '#fff', fillOpacity: 0.82 }),
    onEachFeature: (f, lyr) => {
      const n = f.properties.name, o = SUM.byDistrict[n] || {};
      lyr.bindTooltip(
        `<b>${n}</b>　共 ${o.total || 0} 案<br>` +
        Object.keys(SUM.groups).map(k => `${SUM.groups[k].label.split('（')[0]}：${o[k] || 0}`).join('<br>'),
        { sticky: true });
      lyr.on({ mouseover: e => e.target.setStyle({ weight: 2.5, color: th.gold }), mouseout: e => layer.resetStyle(e.target) });
    },
  }).addTo(map);
  layer.bringToBack();
  map.fitBounds(layer.getBounds(), { padding: [12, 12] });

  const steps = 6;
  const ramp = Array.from({ length: steps }, (_, i) => `<span style="background:${lerp(lo, hi, i / (steps - 1))}"></span>`).join('');
  const label = g ? SUM.groups[g].label.split('（')[0] : '全部案件';
  document.getElementById('mapLegend').innerHTML =
    `<span>${min} 案</span><div class="ramp">${ramp}</div><span>${max} 案</span><span style="margin-left:auto">顏色越深＝${label}越多</span>`;

  const ranked = GEO.features.map(f => [f.properties.name, valAt(f.properties.name)]).sort((a, b) => b[1] - a[1]);
  document.getElementById('mapNote').textContent =
    `${label}最多：${ranked[0][0]}（${ranked[0][1]} 案）。綠點為 17 處設定地上權已活化地標（圓圈大小＝決標權利金）；地號級案件無逐筆座標，以行政區彙整呈現。`;
}

function buildPoints() {
  const maxR = Math.max(...PTS.map(p => p.royalty || 0), 1);
  ptLayer = L.layerGroup();
  for (const p of PTS) {
    L.circleMarker([p.lat, p.lng], {
      radius: 6 + Math.sqrt((p.royalty || 0) / maxR) * 16,
      color: '#fff', weight: 1.4, fillColor: '#1d9e75', fillOpacity: 0.9,
    }).bindPopup(
      `<div style="font-weight:500;margin-bottom:3px">${esc(p.name)}</div>
       <div style="font-size:12.5px;line-height:1.7">承租人：${esc(p.tenant)}<br>
       決標權利金：<b>${p.royalty ? p.royalty.toFixed(2) + ' 億元' : '—'}</b><br>現況：${esc(p.status || '—')}</div>`,
      { maxWidth: 250}).addTo(ptLayer);
  }
  ptLayer.addTo(map);
}
