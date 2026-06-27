/* 市有不動產活化地圖 — KPI、生命週期、各區結構、案件清單（地圖見 map.js）。 */

import { renderSuite } from '../../shared/suite.js';
import { loadJSON, chartTheme } from '../../shared/data.js';
import { comma, moneyAuto } from '../../shared/format.js';

renderSuite('land_active_map');

const charts = {};
const chart = id => (charts[id] ||= echarts.init(document.getElementById(id), null, { renderer: 'svg' }));
addEventListener('resize', () => Object.values(charts).forEach(c => c.resize()));

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const m2 = v => comma(v) + ' ㎡';

let SUM, REC, GROUPS, gkeys, state = {};

init();

async function init() {
  try {
    SUM = await loadJSON('data/summary.json');
    REC = (await loadJSON('data/records.json')).records;
  } catch (e) {
    document.getElementById('kpis').innerHTML = `<div class="skeleton">資料載入失敗，請先執行 <code>node scripts/build_land.mjs</code>。<br>${e.message}</div>`;
    return;
  }
  GROUPS = SUM.groups;
  gkeys = Object.keys(GROUPS);

  document.getElementById('period').textContent =
    `共 ${REC.length} 筆市有不動產 · 已定位行政區 ${REC.length - SUM.noDistrict} 筆 · 資料來源 data.taipei`;

  renderKPIs();
  renderFunnel();
  renderDistBar();
  buildFilters();
  renderList();
  renderSource();
}

function renderKPIs() {
  const g = SUM.byGroup;
  const cards = [
    { k: 'idle',    extra: m2(g.idle.area) + ' 待處分' },
    { k: 'tender',  extra: '得標 ' + moneyAuto(g.tender.amount) + ' 元' },
    { k: 'renewal', extra: m2(g.renewal.area) + ' 更新中' },
    { k: 'active',  extra: '權利金 ' + moneyAuto(g.active.amount) + ' 元' },
  ].map(c => `<div class="kpi">
      <div class="kpi__label"><span class="kpi__chip" style="background:${GROUPS[c.k].color}"></span>${GROUPS[c.k].label}</div>
      <div class="kpi__value">${comma(g[c.k].count)} <small>案</small></div>
      <div class="kpi__sub" style="font-size:12px;color:var(--text-muted);margin-top:4px">${c.extra}</div>
    </div>`).join('');
  const asset = `<div class="kpi">
      <div class="kpi__label">市有財產總額（${SUM.assetYear}）</div>
      <div class="kpi__value">${(SUM.assetTotal / 1e12).toFixed(2)} <small>兆元</small></div>
      <div class="kpi__sub" style="font-size:12px;color:var(--text-muted);margin-top:4px">全市市有財產帳面總值</div>
    </div>`;
  document.getElementById('kpis').innerHTML = cards + asset;
}

// 生命週期：100% 堆疊單列，呈現各階段案件占比
function renderFunnel() {
  const th = chartTheme();
  const g = SUM.byGroup;
  const series = gkeys.map(k => ({
    name: GROUPS[k].label, type: 'bar', stack: 'all', barWidth: 40,
    itemStyle: { color: GROUPS[k].color },
    label: { show: true, formatter: p => `${GROUPS[k].label.split('（')[0]}\n${g[k].count} 案`, color: '#fff', fontSize: 12, lineHeight: 16 },
    data: [g[k].count],
  }));
  chart('funnel').setOption({
    grid: { left: 4, right: 4, top: 8, bottom: 4 },
    tooltip: { trigger: 'item', formatter: p => `${p.seriesName}<br>${comma(p.value)} 案` },
    xAxis: { type: 'value', show: false }, yAxis: { type: 'category', show: false, data: [''] },
    series,
  }, true);
}

function renderDistBar() {
  const th = chartTheme();
  const ds = Object.entries(SUM.byDistrict).filter(([, o]) => o.total > 0)
    .sort((a, b) => b[1].total - a[1].total);
  const names = ds.map(d => d[0]);
  document.getElementById('barLegend').innerHTML = gkeys.map(k =>
    `<span><i style="background:${GROUPS[k].color}"></i>${GROUPS[k].label.split('（')[0]}</span>`).join('');
  chart('distBar').setOption({
    grid: { left: 50, right: 16, top: 10, bottom: 28 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { show: false },
    xAxis: { type: 'category', data: names, axisTick: { show: false }, axisLine: { lineStyle: { color: th.grid } }, axisLabel: { color: th.sub, fontSize: 12 } },
    yAxis: { type: 'value', name: '案件數', nameTextStyle: { color: th.sub, fontSize: 11 }, splitLine: { lineStyle: { color: th.grid } }, axisLabel: { color: th.sub, fontSize: 11 } },
    series: gkeys.map(k => ({
      name: GROUPS[k].label, type: 'bar', stack: 'g', barWidth: '58%',
      itemStyle: { color: GROUPS[k].color }, data: names.map(n => SUM.byDistrict[n][k]),
    })),
  }, true);
}

function buildFilters() {
  const fg = document.getElementById('fGroup');
  fg.innerHTML = `<option value="">全部階段</option>` + gkeys.map(k => `<option value="${k}">${GROUPS[k].label.split('（')[0]}</option>`).join('');
  const dists = [...new Set(REC.map(r => r.district).filter(Boolean))].sort();
  document.getElementById('fDist').innerHTML = `<option value="">全部行政區</option>` +
    dists.map(d => `<option value="${d}">${d}</option>`).join('') + `<option value="__none">未分區</option>`;
  for (const id of ['fGroup', 'fDist']) document.getElementById(id).onchange = renderList;
  document.getElementById('fSearch').oninput = renderList;
}

function renderList() {
  const g = document.getElementById('fGroup').value;
  const d = document.getElementById('fDist').value;
  const q = document.getElementById('fSearch').value.trim();
  let rows = REC.filter(r =>
    (!g || r.group === g) &&
    (!d || (d === '__none' ? !r.district : r.district === d)) &&
    (!q || (r.name + r.tenant + (r.use || '') + (r.status || '')).includes(q)));
  rows = rows.slice().sort((a, b) => b.amount - a.amount || b.area - a.area);

  const head = `<thead><tr><th>案件</th><th>活化階段</th><th>行政區</th><th>面積</th><th>金額</th><th>用途／狀態</th></tr></thead>`;
  const body = rows.slice(0, 400).map(r => `<tr>
      <td class="name">${esc(r.name)}${r.tenant ? `<br><span style="color:var(--text-muted);font-size:12px">${esc(r.tenant)}</span>` : ''}</td>
      <td><span class="gtag" style="background:${GROUPS[r.group].color}">${esc(r.sub)}</span></td>
      <td>${esc(r.district || '—')}</td>
      <td class="num">${r.area ? m2(r.area) : '—'}</td>
      <td class="num">${r.amount ? moneyAuto(r.amount) : '—'}</td>
      <td style="text-align:left;color:var(--text-2);font-size:12.5px">${esc(r.use || r.status || '—')}</td>
    </tr>`).join('');
  document.getElementById('listTable').innerHTML = head + '<tbody>' + body + '</tbody>';
  document.getElementById('listCount').textContent =
    `符合 ${rows.length} 筆${rows.length > 400 ? '（顯示前 400 筆）' : ''}`;
}

function renderSource() {
  document.getElementById('source').innerHTML =
    `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/></svg>
     資料來源：臺北市資料大平臺 data.taipei（臺北市政府財政局）— 閒置／尚未利用／標租／標售／都更／設定地上權／委外經營等 14 份清冊整併；
     行政區由地號／門牌解析，部分委外案無行政區欄位歸為「未分區」。`;
}
