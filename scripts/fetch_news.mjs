/*
 * 輿情新聞抓取 — Google News 台灣 RSS（真實、可重跑、免金鑰）
 *
 * 用法：node scripts/fetch_news.mjs [app]
 * 產出：<app>/data/news_raw.json （標題、來源、日期、連結、查詢主題）
 *
 * 注意：本腳本只抓「真實新聞中介資料」。情緒判讀與洞察摘要屬建置時 AI 分析，
 *       另存於 <app>/data/analysis.json，並於頁面標示「AI 研判」。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const onlyApp = process.argv[2];

const QUERIES = {
  tax_dashboard: [
    { topic: '房屋稅地價稅', q: '臺北市 房屋稅 地價稅' },
    { topic: '稅捐稽徵',     q: '臺北市 稅捐稽徵處' },
    { topic: '土增稅契稅',   q: '臺北市 土地增值稅 契稅' },
    { topic: '稅收',         q: '臺北市 稅收 實徵' },
  ],
  bot_cases: [
    { topic: 'BOT促參',   q: '臺北市 BOT 促參' },
    { topic: '設定地上權', q: '臺北市 設定地上權' },
    { topic: '市有地開發', q: '臺北市 市有土地 開發 標租' },
    { topic: '委外經營',   q: '臺北市 市有財產 委託經營' },
  ],
  money_healthy: [
    { topic: '公共債務', q: '臺北市 公共債務' },
    { topic: '預算歲入', q: '臺北市政府 總預算 歲入' },
    { topic: '市有財產', q: '臺北市 市有財產' },
    { topic: '財政紀律', q: '臺北市 財政 紀律 賸餘' },
  ],
  land_active_map: [
    { topic: '市有地標售', q: '臺北市 市有地 標售 標租' },
    { topic: '土地活化',   q: '臺北市 市有土地 活化' },
    { topic: '設定地上權', q: '臺北市 設定地上權 招商' },
    { topic: '都市更新',   q: '臺北市 市有土地 都市更新' },
  ],
};

const unescape = s => s
  .replace(/<!\[CDATA\[(.*?)\]\]>/gs, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

function parseRSS(xml) {
  const items = [...xml.matchAll(/<item>(.*?)<\/item>/gs)].map(m => m[1]);
  return items.map(it => {
    const pick = (re) => { const m = it.match(re); return m ? unescape(m[1].trim()) : ''; };
    let title = pick(/<title>(.*?)<\/title>/s);
    const source = pick(/<source[^>]*>(.*?)<\/source>/s);
    // Google News 標題格式為「標題 - 來源」，去掉尾端來源
    if (source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3));
    const pub = pick(/<pubDate>(.*?)<\/pubDate>/s);
    const date = pub ? new Date(pub).toISOString().slice(0, 10) : '';
    return { title, source, date, link: pick(/<link>(.*?)<\/link>/s) };
  }).filter(x => x.title);
}

async function fetchApp(app) {
  const seen = new Set();
  let all = [];
  for (const { topic, q } of QUERIES[app]) {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=zh-TW&gl=TW&ceid=TW:zh-Hant`;
    try {
      const xml = await (await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })).text();
      for (const it of parseRSS(xml)) {
        const key = it.title.replace(/\s/g, '');
        if (seen.has(key)) continue;
        seen.add(key);
        all.push({ ...it, topic });
      }
    } catch (e) { console.log(`  ✗ ${topic}: ${e.message}`); }
  }
  // 近 180 天、依日期新到舊、上限 60
  const cutoff = new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10);
  all = all.filter(x => x.date >= cutoff).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60);
  return all;
}

async function run() {
  const apps = Object.keys(QUERIES).filter(a => !onlyApp || a === onlyApp);
  for (const app of apps) {
    console.log(`\n▌ ${app}`);
    const news = await fetchApp(app);
    const dir = path.join(ROOT, app, 'data');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'news_raw.json'),
      JSON.stringify({ fetched_at: new Date().toISOString(), source: 'Google News (台灣)', count: news.length, items: news }, null, 2));
    console.log(`  ✓ ${news.length} 則新聞`);
  }
  console.log('\n完成。請接著以建置時 AI 分析篩選並判讀情緒，產出 analysis.json。');
}

run().catch(e => { console.error(e); process.exit(1); });
