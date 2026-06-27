/*
 * 本地資料快照載入器。資料由 scripts/fetch_data.mjs 預先抓取至 <app>/data/。
 * 直接讀本地 JSON，避免 data.taipei 的 CORS 與不穩定。
 */

export async function loadJSON(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`載入失敗 ${path} (${res.status})`);
  return res.json();
}

// 載入該應用 data/ 下的 _meta.json（各資料集更新時間）
export async function loadMeta(dir = 'data') {
  try { return await loadJSON(`${dir}/_meta.json`); }
  catch { return { datasets: [], fetched_at: null }; }
}

// ECharts 共用主題色（隨深淺模式切換）。
export function chartTheme() {
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const css = getComputedStyle(document.documentElement);
  const v = n => css.getPropertyValue(n).trim();
  return {
    dark,
    ink: dark ? '#e7edf4' : '#1a2430',
    sub: dark ? '#a9b6c4' : '#5a6877',
    muted: dark ? '#7d8a99' : '#8b97a6',
    grid: dark ? '#283543' : '#e8ebf0',
    surface: dark ? '#18222e' : '#ffffff',
    palette: [v('--c1'), v('--c2'), v('--c3'), v('--c4'), v('--c5'), v('--c6'), v('--c7'), v('--c8')],
    brand: v('--brand') || '#0B3D6B',
    gold: v('--gold') || '#C8A04B',
    pos: v('--pos') || '#1d9e75',
    neg: v('--neg') || '#c0433b',
  };
}
