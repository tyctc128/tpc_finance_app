/*
 * 共用「重點洞察 + 相關輿情」元件（三應用共用）。
 * 在 index.html 加入 <section id="insights"></section> 與 <section id="opinion"></section>，
 * 再 import { mountAnalysis } from '../shared/insights.js'; mountAnalysis();
 * 會讀取該應用 data/analysis.json 並渲染。
 */

const TONE = {
  pos:   { c: 'var(--pos)',  label: '正向', icon: 'M5 12l5 5L20 7' },
  neg:   { c: 'var(--neg)',  label: '負向', icon: 'M18 6 6 18M6 6l12 12' },
  watch: { c: 'var(--warn)', label: '留意', icon: 'M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z' },
  info:  { c: 'var(--brand-600)', label: '資訊', icon: 'M12 16v-4m0-4h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z' },
};
const SENT = {
  pos: { c: 'var(--pos)',  label: '正面' },
  neu: { c: 'var(--text-muted)', label: '中性' },
  neg: { c: 'var(--neg)',  label: '負面' },
};
const SENT_OF = { pos: 'pos', info: 'neu', watch: 'neg', neg: 'neg', neu: 'neu' };

function ic(d, color) {
  return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${color}"
    stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function mountAnalysis(path = 'data/analysis.json') {
  let a;
  try { a = await (await fetch(path, { cache: 'no-cache' })).json(); }
  catch { return; }

  renderInsights(a);
  renderOpinion(a);
}

function renderInsights(a) {
  const el = document.getElementById('insights');
  if (!el || !a.insights?.length) return;
  const cards = a.insights.map(i => {
    const t = TONE[i.tone] || TONE.info;
    return `<div class="insight" style="--tone:${t.c}">
      <div class="insight__head">${ic(t.icon, t.c)}<span class="insight__title">${esc(i.title)}</span></div>
      <div class="insight__detail">${esc(i.detail)}</div>
    </div>`;
  }).join('');
  el.innerHTML = `<div class="card">
    <div class="block-head">
      <h2 class="card__title">重點洞察</h2>
      <span class="tag tag--ai">AI 研判 · 數據取自開放資料</span>
    </div>
    <div class="insight-grid">${cards}</div>
  </div>`;
}

function renderOpinion(a) {
  const el = document.getElementById('opinion');
  if (!el || !a.news?.length) return;
  const s = a.sentiment || { pos: 0, neu: 0, neg: 0 };
  const total = (s.pos + s.neu + s.neg) || 1;
  const segs = ['pos', 'neu', 'neg'].map(k =>
    s[k] ? `<span style="width:${s[k] / total * 100}%;background:${SENT[k].c}" title="${SENT[k].label} ${s[k]}"></span>` : '').join('');
  const pills = ['pos', 'neu', 'neg'].map(k =>
    `<span class="senti-pill"><i style="background:${SENT[k].c}"></i>${SENT[k].label} ${s[k] || 0}</span>`).join('');

  const list = a.news.map(it => {
    const sk = SENT_OF[it.sentiment] || 'neu';
    return `<a class="news-item" href="${esc(it.url)}" target="_blank" rel="noopener">
      <span class="news-dot" style="background:${SENT[sk].c}" aria-hidden="true"></span>
      <span class="news-main">
        <span class="news-title">${esc(it.title)}</span>
        <span class="news-sum">${esc(it.summary || '')}</span>
        <span class="news-meta">${esc(it.date)} · ${esc(it.source)} <span class="news-topic">${esc(it.topic)}</span></span>
      </span>
    </a>`;
  }).join('');

  el.innerHTML = `<div class="card">
    <div class="block-head">
      <h2 class="card__title">相關輿情 · 近期新聞</h2>
      <span class="senti-pills">${pills}</span>
    </div>
    <div class="senti-bar">${segs}</div>
    <div class="news-list">${list}</div>
    <div class="opinion-foot">資料來源：${esc(a.news_source || 'Google News')} ｜ 情緒為 AI 研判，僅供參考，點擊標題前往原始報導。</div>
  </div>`;
}
