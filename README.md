# 臺北市財政局開放資料應用（Taipei Finance Open Data Suite）

以 [臺北市資料大平臺 data.taipei](https://data.taipei) 的臺北市政府財政局公開資料，
打造四個共用同一套視覺語言的網站應用。純靜態（HTML + CSS + 原生 JS + ECharts + Leaflet），
資料以本地 JSON 快照供應，免後端、免 API 金鑰。`index.html` 為四應用入口首頁。

## 四個應用

| 資料夾 | 應用 | 內容 |
|---|---|---|
| `tax_dashboard/` | 稅收儀表板 | 各稅目占比、預算達成率、逐月本年 vs 去年趨勢、**各行政區稅負面量圖**、明細表 |
| `bot_cases/` | 促參／BOT 透明資料庫 | 促參概覽、★監督視角（權利金回饋率）、**市有土地活化地圖**、案件清單、地上權專區、委託經營 |
| `money_healthy/` | 市庫健康 | 一頁式敘事：錢從哪來／怎麼花／欠多少／家底 |
| `land_active_map/` | 市有不動產活化地圖 | 活化生命週期（待活化→招標→都更→已活化）、行政區面量圖＋地上權地標、案件清單 |

每個應用除了資料視覺化，另含兩個分析區塊：
- **重點洞察**：由開放資料實際數值導出的關鍵發現（建置時 AI 研判，數據可溯源）。
- **相關輿情**：來自 Google News（台灣）的近期真實新聞，附情緒研判（正/中/負）與原文連結，與資料對照閱讀。

## 目錄結構

```
web_app/
├─ index.html          入口首頁（四應用導覽＋即時重點數字）
├─ shared/             共用層（四 app 共用）
│  ├─ tokens.css       設計系統：深藍/金、深淺色模式、卡片/KPI/表格、洞察/輿情元件
│  ├─ format.js        金額→億/萬、千分位、百分比、民國年月、CSV 解析
│  ├─ suite.js         共用頁首 + 四應用切換列（logo 可回首頁）
│  ├─ data.js          本地 JSON 載入器、ECharts 主題色
│  └─ insights.js      重點洞察 + 相關輿情共用元件
├─ scripts/
│  ├─ datasets.json    各應用對應的 data.taipei 資料集（pid 清單）
│  ├─ fetch_data.mjs   抓開放資料：pid→rid→下載 CSV→轉 JSON
│  ├─ fetch_news.mjs   抓 Google News（台灣）輿情
│  ├─ build_analysis.py 產生重點洞察 + 情緒策展 → analysis.json
│  ├─ build_land.mjs   整併市有不動產 14 份清冊 → records/summary/points
│  └─ geocode.mjs      設定地上權案地理編碼 → geo.json
├─ tax_dashboard/      ┐
├─ bot_cases/          ├ 各含 index.html / css/ / js/ / data/(JSON 快照)
├─ money_healthy/      │
└─ land_active_map/    ┘
```

## 如何執行

ES module 與 fetch 需透過 HTTP（不能用 file://）。在本資料夾啟動任一靜態伺服器：

```bash
# Python（內建）
python -m http.server 8765

# 或 Node
npx serve -l 8765
```

開啟瀏覽器：
- **入口首頁** http://localhost:8765/ （`index.html`，四個應用導覽＋即時重點數字）
- http://localhost:8765/tax_dashboard/index.html
- http://localhost:8765/bot_cases/index.html
- http://localhost:8765/money_healthy/index.html
- http://localhost:8765/land_active_map/index.html

## 更新資料

資料快照已預先抓好放在各 `*/data/`。要更新為 data.taipei 最新版：

```bash
node scripts/fetch_data.mjs                 # 全部應用
node scripts/fetch_data.mjs tax_dashboard   # 只更新單一應用
node scripts/build_land.mjs                 # 市有不動產活化地圖：整併 14 份清冊→records/summary/points
```

腳本會依 `scripts/datasets.json` 的 pid，自動解析資源 rid、下載最新 CSV、
寫入各 `*/data/<key>.json` 及 `_meta.json`（含各資料集更新時間）。

## 更新輿情與分析

```bash
node scripts/fetch_news.mjs        # 抓 Google News（台灣）最新相關新聞 → */data/news_raw.json
python scripts/build_analysis.py   # 產出洞察 + 情緒策展 → */data/analysis.json
```

- `fetch_news.mjs`：依各應用主題關鍵字抓真實新聞中介資料（標題、來源、日期、連結），可重跑。
- `build_analysis.py`：結合 `data/*.json` 實際數值與策展新聞，產出 `analysis.json`（重點洞察、情緒分布、策展新聞）。
  情緒與洞察為**建置時 AI 研判**，網頁端不需金鑰；要更新判讀內容時編輯本檔的策展設定後重跑即可。

## 更新地圖座標

`bot_cases` 的「市有土地活化地圖」以 Leaflet 呈現設定地上權案落點：

```bash
node scripts/geocode.mjs    # 地理編碼 → bot_cases/data/geo.json
```

- 座標來源：OpenStreetMap Nominatim（免金鑰）＋ 地標／興建中案件的人工核定座標（`geocode.mjs` 內 `OVERRIDE` 表）。
- 興建中案件為依地段的概略位置；如需地號級精度可改接內政部 TGOS 地籍 API。

`tax_dashboard` 的「各行政區稅負面量圖」以 Leaflet 呈現 12 行政區，可切換指標
（地價稅查定稅額／房屋稅納稅戶數／房屋課稅現值，皆為按性別分之自然人合計）。
區界檔 `tax_dashboard/data/districts.geojson` 由 data.taipei「臺北市區界圖」SHP
經 mapshaper 轉為 WGS84 GeoJSON：

```bash
npx mapshaper 臺北市區界圖.shp -proj wgs84 -simplify 12% keep-shapes \
  -rename-fields name=TNAME -filter-fields name -o districts.geojson
```

## 資料來源

全部資料來自臺北市政府財政局，發布於臺北市資料大平臺 https://data.taipei。
各頁底部「資料來源」均連結至原始資料集頁面。
