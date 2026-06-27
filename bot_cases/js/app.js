/* 促參透明資料庫 — 以促參已簽約案件、地上權與委託經營資料，呈現投資規模、
   回饋率與監督視角。資料由 scripts/fetch_data.mjs 預先抓取至 data/。 */

import { renderSuite } from '../../shared/suite.js';
import { loadJSON, loadMeta, chartTheme } from '../../shared/data.js';
import { moneyAuto, comma, pct, num, toYi } from '../../shared/format.js';

renderSuite('bot_cases');

const charts = {};
function chart(id) {
  if (!charts[id]) charts[id] = echarts.init(document.getElementById(id), null, { renderer: 'svg' });
  return charts[id];
}
addEventListener('resize', () => Object.values(charts).forEach(c => c.resize()));

// 依關鍵字在欄位名稱中找出實際欄名（容忍全/半形括號差異）。
function colFinder(fields) {
  return (must, not = []) => fields.find(f =>
    must.every(m => f.includes(m)) && not.every(n => !f.includes(n))) || null;
}

const YI = 1e8;
let DS = {};       // 各資料集原始物件
let CONTRACTS = [];// 正規化後的合約列
let CC = {};       // contracts 欄名
let SUP = [];      // 正規化地上權列
let SC = {};
let ENT = [];

init();

async function init() {
  try {
    const [contracts, superficies, statSigned, statAll, entrusted, meta] = await Promise.all([
      loadJSON('data/contracts.json'),
      loadJSON('data/superficies.json'),
      loadJSON('data/stat_signed.json'),
      loadJSON('data/stat_all.json'),
      loadJSON('data/entrusted.json'),
      loadMeta('data'),
    ]);
    DS = { contracts, superficies, statSigned, statAll, entrusted, meta };
  } catch (e) {
    document.getElementById('kpis').innerHTML =
      `<div class="skeleton">資料載入失敗，請先執行 <code>node scripts/fetch_data.mjs</code>。<br>${e.message}</div>`;
    return;
  }

  prepContracts();
  prepSuperficies();
  prepEntrusted();

  renderPeriod();
  renderKPIs();
  renderTypeBar();
  renderStageBar();
  renderFeedback();
  buildCaseControls();
  renderCaseTable();
  renderSuperTable();
  buildEntControls();
  renderEntTable();
  renderSource();
}

/* ── 正規化 ───────────────────────── */
function prepContracts() {
  const f = DS.contracts.fields;
  const C = colFinder(f);
  CC = {
    no: C(['編號']) || f[0],
    type: C(['促參類型']) || f[1],
    name: C(['計畫名稱']) || f[2],
    inv: C(['民間投資']),
    royalty: C(['權利金累計']),
    rent: C(['當年度', '租金']),
    org: C(['辦理機關']),
    term: C(['契約期間']),
    signed: C(['簽約日']),
    vendor: C(['受委託廠商']),
    note: C(['備註']),
  };
  CONTRACTS = DS.contracts.rows.map(r => ({
    no: r[CC.no],
    type: (r[CC.type] || '').trim() || '其他',
    name: r[CC.name] || '',
    inv: num(r[CC.inv]),
    royalty: num(r[CC.royalty]),
    rent: num(r[CC.rent]),
    org: (r[CC.org] || '').trim() || '—',
    term: r[CC.term] || '',
    signed: r[CC.signed] || '',
    vendor: r[CC.vendor] || '',
  }));
}

function prepSuperficies() {
  const f = DS.superficies.fields;
  const C = colFinder(f);
  SC = {
    name: C(['案名']),
    tenant: C(['承租人']),
    royalty: C(['決標權利金']),
    rentCur: C(['當年度', '租金']),
    term: C(['存續期間']),
    status: C(['現況']),
    bid: C(['招標年度']),
  };
  SUP = DS.superficies.rows
    .filter(r => (r[SC.name] || '').trim())
    .map(r => ({
      name: r[SC.name],
      tenant: r[SC.tenant] || '—',
      royalty: num(r[SC.royalty]),     // 億元
      rentCur: num(r[SC.rentCur]),     // 億元
      term: r[SC.term] || '',
      status: r[SC.status] || '',
      bid: r[SC.bid] || '',
    }))
    .sort((a, b) => b.royalty - a.royalty);
}

function prepEntrusted() {
  const f = DS.entrusted.fields;
  const C = colFinder(f);
  const cols = {
    org: C(['辦理機關']),
    name: C(['案件名稱']),
    period: C(['委託經營期間']),
    unit: C(['受託單位']),
  };
  ENT = DS.entrusted.rows.map(r => ({
    org: (r[cols.org] || '').trim(),
    name: (r[cols.name] || '').trim(),
    period: (r[cols.period] || '').replace(/\s+/g, ' ').trim(),
    unit: (r[cols.unit] || '').trim(),
  })).filter(r => r.name);
}

/* ── 頁首期間 ───────────────────────── */
function renderPeriod() {
  const changed = (DS.contracts.changed || '').slice(0, 10);
  document.getElementById('period').textContent =
    `已簽約案件 ${CONTRACTS.length} 件 · 地上權 ${SUP.length} 案 · 委託經營 ${ENT.length} 案 · 資料更新 ${changed} · 金額單位：新臺幣`;
}

/* ── KPI（由 stat_signed 全促參類型加總） ───────────────────────── */
function statRows() {
  const f = DS.statSigned.fields;
  const C = colFinder(f);
  const cols = {
    type: C(['項目']) || f[1],
    count: C(['件數']),
    inv: C(['民間投資']),
    royalty: C(['權利金']),
    rent: C(['租金']),
  };
  return { cols, rows: DS.statSigned.rows };
}

function renderKPIs() {
  const { cols, rows } = statRows();
  const sum = key => rows.reduce((s, r) => s + num(r[cols[key]]), 0);
  const totCount = sum('count');
  const totInv = sum('inv');       // 億元
  const totRoyalty = sum('royalty');
  const totRent = sum('rent');     // 億元/年

  // 履約中件數（stat_all）
  const fa = DS.statAll.fields;
  const Ca = colFinder(fa);
  const onCol = Ca(['履約中']);
  const onGoing = DS.statAll.rows.reduce((s, r) => s + num(r[onCol]), 0);

  const cards = [
    { label: '已簽約案件總數', value: comma(totCount), sub: '含 BOT/BOO/ROT/OT、地上權、委託經營' },
    { label: '民間投資總額', value: comma(Math.round(totInv)) + ' <small>億元</small>', sub: `約 ${moneyAuto(totInv * YI)} 元` },
    { label: '權利金累計', value: comma(Math.round(totRoyalty)) + ' <small>億元</small>', sub: '回饋市庫之權利金' },
    { label: '年土地租金', value: totRent.toFixed(1) + ' <small>億元／年</small>', sub: '當年度土地租金合計' },
    { label: '履約中案件', value: comma(onGoing), sub: '已簽約且仍在履約中' },
  ];

  document.getElementById('kpis').innerHTML = cards.map(c =>
    `<div class="kpi"><div class="kpi__label">${c.label}</div>
      <div class="kpi__value">${c.value}</div>
      ${c.sub ? `<div class="kpi__sub">${c.sub}</div>` : ''}</div>`
  ).join('');
}

/* ── 各促參類型：件數 + 民間投資 ───────────────────────── */
function renderTypeBar() {
  const th = chartTheme();
  const { cols, rows } = statRows();
  const data = rows.map(r => ({
    name: r[cols.type],
    count: num(r[cols.count]),
    inv: num(r[cols.inv]),
  })).sort((a, b) => b.inv - a.inv);

  chart('typeBar').setOption({
    grid: { left: 56, right: 56, top: 16, bottom: 28 },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: ps => {
        const inv = ps.find(p => p.seriesName === '民間投資');
        const cnt = ps.find(p => p.seriesName === '件數');
        return `${ps[0].axisValue}<br/>民間投資：${comma(inv.value)} 億元<br/>件數：${comma(cnt.value)} 件`;
      },
    },
    xAxis: {
      type: 'category', data: data.map(d => d.name), axisTick: { show: false },
      axisLine: { lineStyle: { color: th.grid } }, axisLabel: { color: th.ink, fontSize: 12 },
    },
    yAxis: [
      { type: 'value', name: '億元', nameTextStyle: { color: th.sub, fontSize: 11 },
        splitLine: { lineStyle: { color: th.grid } }, axisLabel: { color: th.sub, fontSize: 11 } },
      { type: 'value', name: '件數', nameTextStyle: { color: th.sub, fontSize: 11 },
        splitLine: { show: false }, axisLabel: { color: th.sub, fontSize: 11 } },
    ],
    series: [
      { name: '民間投資', type: 'bar', barWidth: '46%', yAxisIndex: 0,
        itemStyle: { color: th.brand, borderRadius: [4, 4, 0, 0] }, data: data.map(d => d.inv) },
      { name: '件數', type: 'line', yAxisIndex: 1, smooth: true, symbol: 'circle', symbolSize: 7,
        lineStyle: { color: th.gold, width: 2 }, itemStyle: { color: th.gold }, data: data.map(d => d.count) },
    ],
  }, true);
}

/* ── 各辦理階段（堆疊長條） ───────────────────────── */
function renderStageBar() {
  const th = chartTheme();
  const f = DS.statAll.fields;
  const C = colFinder(f);
  const cols = {
    type: C(['項目']) || f[1],
    done: C(['已結案']),
    on: C(['履約中']),
    plan: C(['規劃']),
  };
  const rows = DS.statAll.rows.map(r => ({
    name: r[cols.type],
    done: num(r[cols.done]),
    on: num(r[cols.on]),
    plan: num(r[cols.plan]),
  }));
  rows.sort((a, b) => (a.done + a.on + a.plan) - (b.done + b.on + b.plan));

  const stack = (key, name, color) => ({
    name, type: 'bar', stack: 'total', itemStyle: { color },
    emphasis: { focus: 'series' }, barWidth: 18,
    data: rows.map(r => r[key]),
  });

  chart('stageBar').setOption({
    grid: { left: 84, right: 36, top: 12, bottom: 24 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => comma(v) + ' 件' },
    xAxis: { type: 'value', splitLine: { lineStyle: { color: th.grid } },
      axisLabel: { color: th.sub, fontSize: 11 } },
    yAxis: { type: 'category', data: rows.map(r => r.name), axisTick: { show: false },
      axisLine: { lineStyle: { color: th.grid } }, axisLabel: { color: th.ink, fontSize: 12 } },
    series: [
      stack('done', '已結案', th.palette[0]),
      stack('on', '履約中', th.palette[2]),
      stack('plan', '規劃辦理中', th.palette[4]),
    ],
  }, true);
}

/* ── ★監督視角：權利金回饋率 ───────────────────────── */
function renderFeedback() {
  const th = chartTheme();
  // 篩選：民間投資 > 1 億，且回饋率取合理範圍（避免小投資案放大失真）。
  const items = CONTRACTS
    .filter(c => c.inv >= 1 * YI && c.royalty > 0)
    .map(c => ({ name: c.name, type: c.type, inv: c.inv, royalty: c.royalty, rate: c.royalty / c.inv * 100 }))
    .sort((a, b) => b.rate - a.rate)
    .slice(0, 15)
    .sort((a, b) => a.rate - b.rate);

  document.getElementById('fbHint').textContent =
    '民間投資 ≥ 1 億元之案件，回饋率前 15 名（權利金累計為歷年加總）';

  const shortName = n => n.length > 18 ? n.slice(0, 17) + '…' : n;

  chart('feedback').setOption({
    grid: { left: 200, right: 64, top: 10, bottom: 28 },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: ps => {
        const d = items[ps[0].dataIndex];
        return `${d.name}<br/>類型：${d.type}<br/>回饋率：${pct(d.rate)}<br/>`
          + `權利金累計：${moneyAuto(d.royalty)} 元<br/>民間投資：${moneyAuto(d.inv)} 元`;
      },
    },
    xAxis: { type: 'value', axisLabel: { color: th.sub, fontSize: 11, formatter: '{value}%' },
      splitLine: { lineStyle: { color: th.grid } } },
    yAxis: { type: 'category', data: items.map(d => shortName(d.name)),
      axisLine: { lineStyle: { color: th.grid } }, axisTick: { show: false },
      axisLabel: { color: th.ink, fontSize: 12 } },
    series: [{
      type: 'bar', barWidth: 14, data: items.map(d => +d.rate.toFixed(1)),
      itemStyle: { color: p => p.value >= 100 ? th.pos : th.brand, borderRadius: [0, 4, 4, 0] },
      label: { show: true, position: 'right', formatter: '{c}%', color: th.sub, fontSize: 11 },
      markLine: { silent: true, symbol: 'none', lineStyle: { color: th.gold, type: 'dashed' },
        data: [{ xAxis: 100 }], label: { formatter: '回本 100%', color: th.gold, fontSize: 11 } },
    }],
  }, true);
}

/* ── 案件清單（篩選 + 搜尋） ───────────────────────── */
const caseState = { type: '全部', org: '全部', q: '' };

function buildCaseControls() {
  const types = ['全部', ...[...new Set(CONTRACTS.map(c => c.type))]];
  const orgs = ['全部', ...[...new Set(CONTRACTS.map(c => c.org))].sort((a, b) => a.localeCompare(b, 'zh-Hant'))];

  const typeSel = document.getElementById('typeSel');
  typeSel.innerHTML = types.map(t => `<option value="${t}">${t === '全部' ? '全部類型' : t}</option>`).join('');
  typeSel.onchange = () => { caseState.type = typeSel.value; renderCaseTable(); };

  const orgSel = document.getElementById('orgSel');
  orgSel.innerHTML = orgs.map(o => `<option value="${o}">${o === '全部' ? '全部機關' : o}</option>`).join('');
  orgSel.onchange = () => { caseState.org = orgSel.value; renderCaseTable(); };

  const search = document.getElementById('search');
  search.oninput = () => { caseState.q = search.value.trim(); renderCaseTable(); };
}

function renderCaseTable() {
  const q = caseState.q.toLowerCase();
  const rows = CONTRACTS.filter(c =>
    (caseState.type === '全部' || c.type === caseState.type) &&
    (caseState.org === '全部' || c.org === caseState.org) &&
    (!q || (c.name + c.vendor + c.org).toLowerCase().includes(q))
  ).sort((a, b) => b.inv - a.inv);

  const head = `<thead><tr>
    <th>計畫名稱</th><th>類型</th><th>民間投資</th><th>權利金累計</th>
    <th>辦理機關</th><th>契約期間</th><th>簽約日</th><th>受委託廠商</th></tr></thead>`;
  const body = rows.map(c => `<tr>
    <td class="cat">${c.name}</td>
    <td><span class="tag tag--type">${c.type}</span></td>
    <td class="num">${c.inv ? moneyAuto(c.inv) : '—'}</td>
    <td class="num">${c.royalty ? moneyAuto(c.royalty) : '—'}</td>
    <td>${c.org}</td>
    <td>${c.term || '—'}</td>
    <td>${c.signed || '—'}</td>
    <td class="wrap-cell">${c.vendor || '—'}</td>
  </tr>`).join('');

  document.getElementById('caseTable').innerHTML = head + '<tbody>' + body + '</tbody>';
  document.getElementById('caseCount').textContent =
    `顯示 ${rows.length} / ${CONTRACTS.length} 件（依民間投資由高至低排序，金額單位元）`;
}

/* ── 地上權專區 ───────────────────────── */
function renderSuperTable() {
  const head = `<thead><tr>
    <th>案名</th><th>承租人</th><th>決標權利金</th><th>當年度租金</th>
    <th>存續期間</th><th>現況</th></tr></thead>`;
  const body = SUP.map(s => `<tr>
    <td class="cat">${s.name}</td>
    <td class="wrap-cell">${s.tenant}</td>
    <td class="num">${s.royalty ? s.royalty.toFixed(2) + ' 億' : '—'}</td>
    <td class="num">${s.rentCur ? s.rentCur.toFixed(2) + ' 億' : '—'}</td>
    <td>${s.term || '—'}</td>
    <td class="wrap-cell">${s.status || '—'}</td>
  </tr>`).join('');
  document.getElementById('superTable').innerHTML = head + '<tbody>' + body + '</tbody>';
}

/* ── 委託經營 ───────────────────────── */
const entState = { q: '' };
function buildEntControls() {
  const search = document.getElementById('entSearch');
  search.oninput = () => { entState.q = search.value.trim(); renderEntTable(); };
}

function renderEntTable() {
  const q = entState.q.toLowerCase();
  const rows = ENT.filter(e =>
    !q || (e.name + e.org + e.unit).toLowerCase().includes(q));
  const head = `<thead><tr>
    <th>案件名稱</th><th>辦理機關</th><th>委託經營期間</th><th>受託單位</th></tr></thead>`;
  const body = rows.map(e => `<tr>
    <td class="cat">${e.name}</td>
    <td>${e.org || '—'}</td>
    <td class="wrap-cell">${e.period || '—'}</td>
    <td class="wrap-cell">${e.unit || '—'}</td>
  </tr>`).join('');
  document.getElementById('entTable').innerHTML = head + '<tbody>' + body + '</tbody>';
  document.getElementById('entCount').textContent = `顯示 ${rows.length} / ${ENT.length} 案`;
}

/* ── 資料來源 ───────────────────────── */
function renderSource() {
  const sets = [DS.contracts, DS.superficies, DS.statSigned, DS.statAll, DS.entrusted];
  const links = sets.map(d =>
    `<a href="${d.detailUrl}" target="_blank" rel="noopener">${d.title}</a>`).join('、');
  document.getElementById('source').innerHTML =
    `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
      aria-hidden="true"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/></svg>
     資料來源：臺北市資料大平臺 · 臺北市政府財政局 — ${links}`;
}
