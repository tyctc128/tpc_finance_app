/* 市有土地活化地圖 — 以 Leaflet 呈現設定地上權案落點，獨立於 app.js。 */

import { loadJSON } from '../../shared/data.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BUILT = '#0B3D6B', WIP = '#C8A04B';
const isWIP = s => /興建中|規劃中|建築/.test(s || '');

init();

async function init() {
  let geo;
  try { geo = await loadJSON('data/geo.json'); }
  catch { return; }

  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const map = L.map('map', { scrollWheelZoom: false, attributionControl: true }).setView([25.045, 121.55], 12);
  map.on('mouseover', () => map.scrollWheelZoom.enable()).on('mouseout', () => map.scrollWheelZoom.disable());
  L.tileLayer(
    `https://{s}.basemaps.cartocdn.com/${dark ? 'dark_all' : 'light_all'}/{z}/{x}/{y}{r}.png`,
    { subdomains: 'abcd', maxZoom: 19, attribution: '© OpenStreetMap © CARTO' }
  ).addTo(map);

  const pts = geo.cases.filter(c => c.lat != null);
  const royalties = pts.map(c => c.royalty).filter(v => v > 0);
  const maxR = Math.max(...royalties, 1);
  const radius = v => 7 + Math.sqrt(Math.max(v, 0) / maxR) * 20;

  const bounds = [];
  for (const c of pts) {
    const wip = isWIP(c.status);
    const color = wip ? WIP : BUILT;
    const m = L.circleMarker([c.lat, c.lng], {
      radius: radius(c.royalty), color: '#fff', weight: 1.5,
      fillColor: color, fillOpacity: 0.82,
    }).addTo(map);
    m.bindPopup(`
      <div style="font-weight:500;margin-bottom:4px">${esc(c.geo_label || c.name)}</div>
      <div style="font-size:12.5px;line-height:1.7">
        承租人：${esc(c.tenant)}<br>
        決標權利金：<b>${c.royalty ? c.royalty.toFixed(2) + ' 億元' : '—'}</b><br>
        現況：${esc(c.status || '—')}<br>
        <span style="color:#888">${esc(c.lot)}</span>
      </div>`, { maxWidth: 260 });
    bounds.push([c.lat, c.lng]);
  }
  if (bounds.length) map.fitBounds(bounds, { padding: [40, 40] });

  const wipN = pts.filter(c => isWIP(c.status)).length;
  document.getElementById('mapHint').textContent =
    `共 ${geo.total} 案、已定位 ${pts.length} 案（已啟用 ${pts.length - wipN}、興建/規劃中 ${wipN}）。座標來源：${geo.source}；興建中案件為概略位置。`;

  addEventListener('resize', () => map.invalidateSize());
}
