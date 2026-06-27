/* 市庫健康 — 公民導向單頁敘事：歲入結構、支出、公共債務與市有財產。
   各資料集單位不同，統一以「factor → 元」正規化，圖表多以「億元」呈現。 */

import { renderSuite } from '../../shared/suite.js';
import { loadJSON, chartTheme } from '../../shared/data.js';
import { moneyAuto, comma, pct, num } from '../../shared/format.js';

renderSuite('money_healthy');

const YI = 1e8; // 億
const toYi = (yuan) => yuan / YI; // 元 → 億（數值）

// 各資料集「金額欄位」換算成「元」的乘數
const TO_YUAN = {
  debt_now: 1,        // 元
  debt_hist: YI,      // 億元 → 元（顯示時再除回）
  revenue_struct: 1e6,// 百萬元 → 元
  revenue_budget: 1e6,// 百萬元 → 元
  revenue_exec: 1e3,  // 千元 → 元
  spend: 1,           // 元
  assets: 1,          // 元
};

const charts = {};
function chart(id) {
  if (!charts[id]) charts[id] = echarts.init(document.getElementById(id), null, { renderer: 'svg' });
  return charts[id];
}
addEventListener('resize', () => Object.values(charts).forEach(c => c.resize()));

const trim = (s) => String(s == null ? '' : s).replace(/\s+/g, '');

let D = {};

init();

async function init() {
  try {
    const [debtNow, debtHist, revStruct, revBudget, spendFn, assets] = await Promise.all([
      loadJSON('data/debt_now.json'),
      loadJSON('data/debt_hist.json'),
      loadJSON('data/revenue_struct.json'),
      loadJSON('data/revenue_budget.json'),
      loadJSON('data/spend_function.json'),
      loadJSON('data/assets.json'),
    ]);
    D = { debtNow, debtHist, revStruct, revBudget, spendFn, assets };
  } catch (e) {
    document.getElementById('kpis').innerHTML =
      `<div class="skeleton">資料載入失敗，請先執行 <code>node scripts/fetch_data.mjs</code>。<br>${e.message}</div>`;
    return;
  }

  renderPeriod();
  renderKPIs();
  renderStruct();
  renderBudget();
  renderSpend();
  renderDebt();
  renderAssets();
  renderSource();
}

// ── 頁首資料期間 ──────────────────────────
function renderPeriod() {
  const dn = D.debtNow.rows[0];
  const m = dn['月份'];
  document.getElementById('period').textContent =
    `公共債務截至 ${dn['年度']}年${m}月 · 歲入決算最新 114 年度 · 市有財產 114 年 · 單位：新臺幣`;
}

// ── Hero KPI ──────────────────────────
function renderKPIs() {
  const dn = D.debtNow.rows[0];
  const debtLong = num(dn['一年以上公共債務未償餘額（元）']);     // 元
  const perPerson = num(dn['平均每人負擔公共債務']);              // 元
  const selfDebt = num(dn['自償性公共債務未償餘額（含非營業特種基金）']); // 元
  const interest = num(dn['債務利息（累積數）']);                 // 元

  const cards = [
    { label: '公共債務未償餘額', value: comma(toYi(debtLong).toFixed(0)) + ' <small>億元</small>',
      sub: '一年以上債務（不含自償性）' },
    { label: '平均每人負擔', value: comma(perPerson) + ' <small>元</small>',
      sub: '每位市民平均分攤的公共債務' },
    { label: '自償性債務餘額', value: comma(toYi(selfDebt).toFixed(0)) + ' <small>億元</small>',
      sub: '由事業收入自行償還' },
    { label: '債務利息（累積）', value: moneyAuto(interest) + ' <small>元</small>',
      sub: '本年度累積支付利息' },
  ];
  document.getElementById('kpis').innerHTML = cards.map(c =>
    `<div class="kpi"><div class="kpi__label">${c.label}</div>
      <div class="kpi__value">${c.value}</div>
      <div class="kpi__sub">${c.sub}</div></div>`).join('');
}

// ── 1. 歲入結構（最新年度，donut，排除總計）──────────────
function renderStruct() {
  const th = chartTheme();
  const years = [...new Set(D.revStruct.rows.map(r => r['年度']))].sort();
  const year = years[years.length - 1];
  const rows = D.revStruct.rows.filter(r => r['年度'] === year);

  // 取主要彙總項目（非明細稅目）：稅課收入、稅外收入細項
  const MAIN = ['稅課收入', '中央統籌分配稅', '補助收入', '營業盈餘及事業收入',
    '財產收入', '規費收入', '罰款及賠償收入', '其他收入'];
  const isTotal = (it) => trim(it).includes('總計');
  const total = rows.find(r => isTotal(r['項目']));
  const totalYuan = num(total['金額']) * TO_YUAN.revenue_struct;

  // 稅課收入為大項；其餘明細稅目（遺贈/印花/地價…）併入「稅課收入」已含，故只取 MAIN
  const data = MAIN.map(name => {
    const r = rows.find(x => trim(x['項目']) === trim(name));
    const v = r ? num(r['金額']) * TO_YUAN.revenue_struct : 0;
    return { name, value: +toYi(v).toFixed(0) };
  }).filter(d => d.value > 0).sort((a, b) => b.value - a.value);

  document.getElementById('structHint').textContent = `${year} 年度 · 共 ${comma(toYi(totalYuan).toFixed(0))} 億元`;
  document.getElementById('leadRevenue').textContent =
    `${year} 年度本市歲入決算共 ${comma(toYi(totalYuan).toFixed(0))} 億元，其中以「稅課收入」為最大來源。`;

  chart('struct').setOption({
    color: th.palette,
    tooltip: { trigger: 'item', formatter: p => `${p.name}<br/>${comma(p.value)} 億元 (${p.percent}%)` },
    legend: { type: 'scroll', orient: 'vertical', right: 0, top: 'middle',
      itemWidth: 10, itemHeight: 10, textStyle: { color: th.sub, fontSize: 12 } },
    series: [{
      type: 'pie', radius: ['46%', '72%'], center: ['33%', '50%'], avoidLabelOverlap: true,
      itemStyle: { borderColor: th.surface, borderWidth: 2 },
      label: { show: false }, labelLine: { show: false }, data,
    }],
  }, true);
}

// ── 1b. 預算 vs 決算（總計，逐年）──────────────
function renderBudget() {
  const th = chartTheme();
  const rows = D.revBudget.rows.filter(r => trim(r['項目']) === '總計')
    .sort((a, b) => num(a['年度']) - num(b['年度']));
  const years = rows.map(r => r['年度'] + '年');
  const budget = rows.map(r => +toYi(num(r['預算']) * TO_YUAN.revenue_budget).toFixed(0));
  const actual = rows.map(r => +toYi(num(r['決算']) * TO_YUAN.revenue_budget).toFixed(0));
  const over = rows.map(r => +toYi(num(r['超（短）收數']) * TO_YUAN.revenue_budget).toFixed(0));

  chart('budget').setOption({
    grid: { left: 50, right: 50, top: 16, bottom: 28 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => comma(v) + ' 億' },
    xAxis: { type: 'category', data: years, axisTick: { show: false },
      axisLine: { lineStyle: { color: th.grid } }, axisLabel: { color: th.sub, fontSize: 10, interval: 1 } },
    yAxis: [
      { type: 'value', name: '億元', nameTextStyle: { color: th.sub, fontSize: 11 },
        splitLine: { lineStyle: { color: th.grid } }, axisLabel: { color: th.sub, fontSize: 11 } },
      { type: 'value', name: '超短收', position: 'right', nameTextStyle: { color: th.sub, fontSize: 11 },
        splitLine: { show: false }, axisLabel: { color: th.sub, fontSize: 11 } },
    ],
    series: [
      { name: '預算', type: 'bar', barGap: 0, itemStyle: { color: th.palette[1], borderRadius: [3, 3, 0, 0] }, data: budget },
      { name: '決算', type: 'bar', itemStyle: { color: th.brand, borderRadius: [3, 3, 0, 0] }, data: actual },
      { name: '超（短）收', type: 'line', yAxisIndex: 1, smooth: true, symbol: 'circle', symbolSize: 5,
        lineStyle: { color: th.gold, width: 2 }, itemStyle: { color: th.gold }, data: over },
    ],
  }, true);
}

// ── 2. 各政事別支出（horizontal bar）──────────────
function renderSpend() {
  const th = chartTheme();
  const SKIP = new Set(['第二預備金', '還本付息事務支出']);
  const data = D.spendFn.rows
    .filter(r => !SKIP.has(trim(r['政事別名稱'])))
    .map(r => ({ name: r['政事別名稱'], v: +toYi(num(r['本年支付數']) * TO_YUAN.spend).toFixed(0) }))
    .filter(d => d.v > 0)
    .sort((a, b) => b.v - a.v)
    .slice(0, 12)
    .sort((a, b) => a.v - b.v);

  const top = data[data.length - 1];
  document.getElementById('leadSpend').textContent =
    `市府支出中以「${top.name}」金額最高，約 ${comma(top.v)} 億元，其次為警政、交通與社會福利等。`;

  chart('spend').setOption({
    grid: { left: 96, right: 60, top: 10, bottom: 24 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => comma(v) + ' 億' },
    xAxis: { type: 'value', axisLabel: { color: th.sub, fontSize: 11 },
      splitLine: { lineStyle: { color: th.grid } } },
    yAxis: { type: 'category', data: data.map(d => d.name),
      axisLine: { lineStyle: { color: th.grid } }, axisTick: { show: false }, axisLabel: { color: th.ink, fontSize: 12 } },
    series: [{
      type: 'bar', barWidth: 15, data: data.map(d => d.v),
      itemStyle: { color: p => p.dataIndex === data.length - 1 ? th.gold : th.brand, borderRadius: [0, 4, 4, 0] },
      label: { show: true, position: 'right', formatter: p => comma(p.value) + ' 億', color: th.sub, fontSize: 11 },
    }],
  }, true);
}

// ── 3. 歷年公共債務（line, 億元）──────────────
function renderDebt() {
  const th = chartTheme();
  const rows = D.debtHist.rows.slice().sort((a, b) => num(a['年度']) - num(b['年度']));
  const years = rows.map(r => r['年度']);
  const vals = rows.map(r => +num(r['債務未償餘額實際數（億元）']).toFixed(1)); // 已是億元
  const last = vals[vals.length - 1];
  const lastYear = years[years.length - 1];
  const peak = Math.max(...vals);

  const dn = D.debtNow.rows[0];
  const perPerson = comma(num(dn['平均每人負擔公共債務']));
  document.getElementById('leadDebt').textContent =
    `本市公共債務未償餘額自高峰逐步下降，${lastYear} 年度為 ${comma(last)} 億元；平均每位市民負擔約 ${perPerson} 元。`;

  chart('debt').setOption({
    grid: { left: 56, right: 24, top: 18, bottom: 28 },
    tooltip: { trigger: 'axis', valueFormatter: v => comma(v) + ' 億' },
    xAxis: { type: 'category', data: years, boundaryGap: false, axisTick: { show: false },
      axisLine: { lineStyle: { color: th.grid } },
      axisLabel: { color: th.sub, fontSize: 10, interval: 3, formatter: v => v + '年' } },
    yAxis: { type: 'value', name: '億元', nameTextStyle: { color: th.sub, fontSize: 11 },
      splitLine: { lineStyle: { color: th.grid } }, axisLabel: { color: th.sub, fontSize: 11 } },
    series: [{
      type: 'line', smooth: true, symbol: 'none', data: vals,
      lineStyle: { color: th.brand, width: 2.5 },
      areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
        { offset: 0, color: 'rgba(11,61,107,.28)' }, { offset: 1, color: 'rgba(11,61,107,.02)' }]) },
      markPoint: { symbolSize: 0, label: { color: th.neg, fontSize: 11, fontWeight: 500,
        formatter: p => `高峰 ${comma(Math.round(p.value))} 億` },
        data: [{ type: 'max' }] },
      markLine: { silent: true, symbol: 'none', lineStyle: { color: th.gold, type: 'dashed' },
        data: [{ yAxis: last }], label: { formatter: `最新 ${comma(last)} 億`, color: th.gold, fontSize: 11, position: 'insideEndTop' } },
    }],
  }, true);
}

// ── 4. 市有財產（hero + 構成 bar）──────────────
function renderAssets() {
  const th = chartTheme();
  const years = [...new Set(D.assets.rows.map(r => r['年度']))].sort();
  const year = years[years.length - 1];
  const rows = D.assets.rows.filter(r => r['年度'] === year);

  let total = 0;
  const byItem = {};
  rows.forEach(r => {
    const v = num(r['金額（元）']) * TO_YUAN.assets;
    total += v;
    const k = r['項目'];
    byItem[k] = (byItem[k] || 0) + v;
  });

  const tYi = toYi(total);
  document.getElementById('assetTotal').innerHTML =
    (tYi / 1e4).toFixed(2) + ' <small>兆元</small>';
  document.getElementById('assetSub').textContent =
    `${year} 年度 · 約 ${comma(tYi.toFixed(0))} 億元（含公務用、公共用、事業用、非公用）`;
  document.getElementById('leadAssets').textContent =
    `截至 ${year} 年度，本市市有財產總額約 ${(tYi / 1e4).toFixed(2)} 兆元，其中以土地及土地改良物占絕大部分。`;

  const data = Object.entries(byItem)
    .map(([name, v]) => ({ name, value: +toYi(v).toFixed(0) }))
    .sort((a, b) => a.value - b.value);

  chart('assets').setOption({
    grid: { left: 108, right: 70, top: 10, bottom: 24 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => comma(v) + ' 億' },
    xAxis: { type: 'log', min: 1, axisLabel: { color: th.sub, fontSize: 11 },
      splitLine: { lineStyle: { color: th.grid } } },
    yAxis: { type: 'category', data: data.map(d => d.name),
      axisLine: { lineStyle: { color: th.grid } }, axisTick: { show: false }, axisLabel: { color: th.ink, fontSize: 12 } },
    series: [{
      type: 'bar', barWidth: 16, data: data.map(d => d.value),
      itemStyle: { color: p => p.dataIndex === data.length - 1 ? th.gold : th.palette[2], borderRadius: [0, 4, 4, 0] },
      label: { show: true, position: 'right', formatter: p => comma(p.value) + ' 億', color: th.sub, fontSize: 11 },
    }],
  }, true);
}

// ── 資料來源 ──────────────────────────
function renderSource() {
  const ds = [D.debtNow, D.debtHist, D.revStruct, D.revBudget, D.spendFn, D.assets];
  const links = ds.map(d =>
    `<a href="${d.detailUrl}" target="_blank" rel="noopener">${d.title}</a>`).join('、');
  document.getElementById('source').innerHTML =
    `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
      aria-hidden="true"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/></svg>
     資料來源：臺北市資料大平臺 — ${links}`;
}
