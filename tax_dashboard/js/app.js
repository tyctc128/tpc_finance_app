/* 稅收儀表板 — 以「各項稅收快報」為主資料，呈現稅目占比、預算達成率與逐月趨勢。 */

import { renderSuite } from '../../shared/suite.js';
import { loadJSON, chartTheme } from '../../shared/data.js';
import { moneyAuto, comma, pct, delta, parseROC, num } from '../../shared/format.js';

renderSuite('tax_dashboard');

const charts = {};
function chart(id) {
  if (!charts[id]) charts[id] = echarts.init(document.getElementById(id), null, { renderer: 'svg' });
  return charts[id];
}
addEventListener('resize', () => Object.values(charts).forEach(c => c.resize()));

// 依關鍵字在欄位名稱中找出實際欄名（容忍全/半形差異）。
function colFinder(fields) {
  return (must, not = []) => fields.find(f =>
    must.every(m => f.includes(m)) && not.every(n => !f.includes(n))) || null;
}

// 非稅目的小計/附徵項目（占比與達成率排除）
const TOTAL = '稅捐收入';
const SKIP = new Set(['教育捐', '房屋稅附徵', '娛樂稅附徵', '特別及臨時稅課', '工程受益費', '田賦']);

let DATA, C, COLS, periods, state = {};

init();

async function init() {
  try {
    DATA = await loadJSON('data/kuaibao.json');
  } catch (e) {
    document.getElementById('kpis').innerHTML =
      `<div class="skeleton">資料載入失敗，請先執行 <code>node scripts/fetch_data.mjs</code>。<br>${e.message}</div>`;
    return;
  }
  const f = DATA.fields;
  C = colFinder(f);
  COLS = {
    ym: C(['資料年月']) || f[0],
    item: C(['項目別']) || f[1],
    budgetYear: C(['全年預算']),
    monthActual: C(['本月實徵淨額'], ['上年', '占', '與', '增減']),
    cumActual: C(['累計實徵淨額'], ['上年', '占', '與', '增減', '前年']),
    cumPctBudget: C(['累計實徵淨額占全年預算']),
    lastYearMonth: C(['上年度同月實徵淨額']),
    cumYoY: C(['累計', '上年', '增減']),
    monthYoY: C(['本月', '上年', '增減']),
  };

  periods = [...new Set(DATA.rows.map(r => r[COLS.ym]))].sort();
  state.year = String(parseROC(periods[periods.length - 1]).roc);

  buildYearSelect();
  buildTaxSelect();
  renderSource();
  renderAll();
}

// 該年度可用月份（資料年月）
function monthsOfYear(year) {
  return periods.filter(p => p.startsWith(year));
}
function rowsAt(ym) {
  return DATA.rows.filter(r => r[COLS.ym] === ym);
}
function row(ym, item) {
  return rowsAt(ym).find(r => r[COLS.item] === item);
}
// 該年度有實徵數的稅目（排除小計與全 0 項）
function activeTaxes(year) {
  const months = monthsOfYear(year);
  const last = months[months.length - 1];
  return rowsAt(last)
    .filter(r => r[COLS.item] !== TOTAL && !SKIP.has(r[COLS.item]) && num(r[COLS.cumActual]) > 0)
    .map(r => r[COLS.item]);
}

function buildYearSelect() {
  const years = [...new Set(periods.map(p => p.slice(0, 3)))].sort().reverse();
  const sel = document.getElementById('yearSel');
  sel.innerHTML = years.map(y => `<option value="${y}">${y} 年度（民國）</option>`).join('');
  sel.value = state.year;
  sel.onchange = () => { state.year = sel.value; buildTaxSelect(); renderAll(); };
}

function buildTaxSelect() {
  const sel = document.getElementById('taxSel');
  const taxes = [TOTAL, ...activeTaxes(state.year)];
  if (!taxes.includes(state.tax)) state.tax = TOTAL;
  sel.innerHTML = taxes.map(t => `<option value="${t}">${t === TOTAL ? '全部稅目（稅捐收入）' : t}</option>`).join('');
  sel.value = state.tax;
  sel.onchange = () => { state.tax = sel.value; renderTrend(); };
}

function renderAll() {
  const months = monthsOfYear(state.year);
  const last = months[months.length - 1];
  const p = parseROC(last);
  document.getElementById('period').textContent =
    `資料期間 ${state.year}年1–${p.month}月 · 資料更新 ${(DATA.changed || '').slice(0, 10)} · 單位：新臺幣`;
  renderKPIs(last);
  renderDonut(last);
  renderGauge(last);
  renderTrend();
  renderAchieve(last);
  renderTable(last);
}

function renderKPIs(ym) {
  const t = row(ym, TOTAL);
  const taxes = activeTaxes(state.year).map(name => ({ name, v: num(row(ym, name)[COLS.cumActual]) }));
  taxes.sort((a, b) => b.v - a.v);
  const top = taxes[0] || { name: '—', v: 0 };
  const cumTotal = num(t[COLS.cumActual]);

  const cards = [
    { label: `本月實徵淨額（${parseROC(ym).month}月）`, value: moneyAuto(num(t[COLS.monthActual])) + ' 元',
      d: COLS.monthYoY ? num(t[COLS.monthYoY]) : null, dlabel: '較上年同月' },
    { label: '本年累計實徵', value: moneyAuto(cumTotal) + ' 元',
      d: COLS.cumYoY ? num(t[COLS.cumYoY]) : null, dlabel: '較上年同期' },
    { label: '全年預算達成率', value: pct(num(t[COLS.cumPctBudget])),
      sub: `全年預算 ${moneyAuto(num(t[COLS.budgetYear]))} 元` },
    { label: '最大稅目', value: top.name, sub: `占 ${pct(cumTotal ? top.v / cumTotal * 100 : 0)} · ${moneyAuto(top.v)} 元` },
  ];

  document.getElementById('kpis').innerHTML = cards.map(c => {
    let d = '';
    if (c.d != null) {
      const cls = c.d > 0 ? 'up' : c.d < 0 ? 'down' : 'flat';
      const arrow = c.d > 0 ? '▲' : c.d < 0 ? '▼' : '–';
      d = `<div class="kpi__delta ${cls}">${arrow} ${c.dlabel} ${delta(c.d)}</div>`;
    } else if (c.sub) d = `<div class="kpi__sub">${c.sub}</div>`;
    return `<div class="kpi"><div class="kpi__label">${c.label}</div>
      <div class="kpi__value">${c.value}</div>${d}</div>`;
  }).join('');
}

function renderDonut(ym) {
  const th = chartTheme();
  const data = activeTaxes(state.year)
    .map(name => ({ name, value: +(num(row(ym, name)[COLS.cumActual]) / 1e8).toFixed(1) }))
    .filter(d => d.value > 0)
    .sort((a, b) => b.value - a.value);
  chart('donut').setOption({
    color: th.palette,
    tooltip: { trigger: 'item', formatter: p => `${p.name}<br/>${comma(p.value)} 億元 (${p.percent}%)` },
    legend: { type: 'scroll', orient: 'vertical', right: 0, top: 'middle',
      itemWidth: 10, itemHeight: 10, textStyle: { color: th.sub, fontSize: 12 } },
    series: [{
      type: 'pie', radius: ['46%', '72%'], center: ['34%', '50%'], avoidLabelOverlap: true,
      itemStyle: { borderColor: th.surface, borderWidth: 2 },
      label: { show: false }, labelLine: { show: false }, data,
    }],
  }, true);
}

function renderGauge(ym) {
  const th = chartTheme();
  const v = +num(row(ym, TOTAL)[COLS.cumPctBudget]).toFixed(1);
  document.getElementById('gaugeHint').textContent = '本年累計 / 全年預算';
  chart('gauge').setOption({
    series: [{
      type: 'gauge', startAngle: 210, endAngle: -30, min: 0, max: 100, radius: '94%', center: ['50%', '56%'],
      progress: { show: true, width: 16, itemStyle: { color: th.gold } },
      axisLine: { lineStyle: { width: 16, color: [[1, th.grid]] } },
      pointer: { show: false }, axisTick: { show: false }, splitLine: { show: false },
      axisLabel: { distance: -4, color: th.muted, fontSize: 11 },
      title: { offsetCenter: [0, '26%'], color: th.sub, fontSize: 13 },
      detail: { offsetCenter: [0, '-4%'], formatter: '{value}%', color: th.ink, fontSize: 32, fontWeight: 500 },
      data: [{ value: v, name: `截至 ${parseROC(ym).month} 月` }],
    }],
  }, true);
}

function renderTrend() {
  const th = chartTheme();
  const months = monthsOfYear(state.year);
  const labels = months.map(m => parseROC(m).month + '月');
  const cur = months.map(m => +(num(row(m, state.tax)[COLS.monthActual]) / 1e8).toFixed(2));
  const prev = months.map(m => +(num(row(m, state.tax)[COLS.lastYearMonth]) / 1e8).toFixed(2));
  chart('trend').setOption({
    grid: { left: 46, right: 16, top: 16, bottom: 28 },
    tooltip: { trigger: 'axis', valueFormatter: v => comma(v) + ' 億' },
    xAxis: { type: 'category', data: labels, axisTick: { show: false },
      axisLine: { lineStyle: { color: th.grid } }, axisLabel: { color: th.sub, fontSize: 11 } },
    yAxis: { type: 'value', name: '億元', nameTextStyle: { color: th.sub, fontSize: 11 },
      splitLine: { lineStyle: { color: th.grid } }, axisLabel: { color: th.sub, fontSize: 11 } },
    series: [
      { name: '本年', type: 'bar', barWidth: '52%', itemStyle: { color: th.brand, borderRadius: [4, 4, 0, 0] }, data: cur },
      { name: '去年同月', type: 'line', smooth: true, symbol: 'circle', symbolSize: 6,
        lineStyle: { color: th.gold, width: 2 }, itemStyle: { color: th.gold }, data: prev },
    ],
  }, true);
}

function renderAchieve(ym) {
  const th = chartTheme();
  const data = activeTaxes(state.year)
    .map(name => ({ name, v: +num(row(ym, name)[COLS.cumPctBudget]).toFixed(1) }))
    .filter(d => isFinite(d.v) && d.v > 0)
    .sort((a, b) => a.v - b.v);
  chart('achieve').setOption({
    grid: { left: 90, right: 48, top: 10, bottom: 24 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => v + '%' },
    xAxis: { type: 'value', axisLabel: { color: th.sub, fontSize: 11, formatter: '{value}%' },
      splitLine: { lineStyle: { color: th.grid } } },
    yAxis: { type: 'category', data: data.map(d => d.name),
      axisLine: { lineStyle: { color: th.grid } }, axisTick: { show: false }, axisLabel: { color: th.ink, fontSize: 12 } },
    series: [{
      type: 'bar', barWidth: 14, data: data.map(d => d.v),
      itemStyle: { color: p => p.value >= 100 ? th.pos : th.brand, borderRadius: [0, 4, 4, 0] },
      label: { show: true, position: 'right', formatter: '{c}%', color: th.sub, fontSize: 11 },
      markLine: { silent: true, symbol: 'none', lineStyle: { color: th.gold, type: 'dashed' },
        data: [{ xAxis: 100 }], label: { formatter: '預算 100%', color: th.gold, fontSize: 11 } },
    }],
  }, true);
}

function renderTable(ym) {
  document.getElementById('tableHint').textContent = `${parseROC(ym).label}累計`;
  const total = row(ym, TOTAL);
  const rows = [total, ...activeTaxes(state.year).map(n => row(ym, n))];
  const head = `<thead><tr><th>項目別</th><th>本月實徵</th><th>本年累計</th>
    <th>全年預算</th><th>達成率</th><th>較上年同期</th></tr></thead>`;
  const body = rows.map(r => {
    const isTotal = r[COLS.item] === TOTAL;
    const yoy = COLS.cumYoY ? num(r[COLS.cumYoY]) : null;
    const yoyCls = yoy > 0 ? 'tag--pos' : yoy < 0 ? 'tag--neg' : '';
    return `<tr style="${isTotal ? 'font-weight:500;background:var(--surface-2)' : ''}">
      <td class="cat">${r[COLS.item]}</td>
      <td class="num">${moneyAuto(num(r[COLS.monthActual]))}</td>
      <td class="num">${moneyAuto(num(r[COLS.cumActual]))}</td>
      <td class="num">${moneyAuto(num(r[COLS.budgetYear]))}</td>
      <td class="num">${pct(num(r[COLS.cumPctBudget]))}</td>
      <td class="num">${yoy == null ? '—' : `<span class="tag ${yoyCls}">${delta(yoy)}</span>`}</td>
    </tr>`;
  }).join('');
  document.getElementById('detailTable').innerHTML = head + '<tbody>' + body + '</tbody>';
}

function renderSource() {
  document.getElementById('source').innerHTML =
    `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
      aria-hidden="true"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/></svg>
     資料來源：<a href="${DATA.detailUrl}" target="_blank" rel="noopener">臺北市資料大平臺 · ${DATA.title}</a>
     （更新頻率 ${DATA.updateFreq || '不定期'}）`;
}
