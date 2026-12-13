# TSH-Chart — Project Context & Development Guide

## 1. Overview & Tech Stack

**TSH-Chart** adalah web terminal analisis orderflow dan likuiditas real-time untuk pasar **Binance USDT-M Futures** (`fapi.binance.com` / `fstream.binance.com`).

- **Framework:** Vite 8 + React 19 + TypeScript 6
- **Styling:** Tailwind CSS v4
- **Charting Engine:** TradingView Lightweight Charts v5 (`ISeriesPrimitive` custom canvas renderers)
- **State Management:** Zustand v5 (persisted ke `localStorage`)
- **Local Persistence:** IndexedDB (`tsh_orderflow_db_v2`, v3) untuk raw `aggTrade` (12 jam), 1m klines (14 hari), coverage intervals, `vp_minute_buckets` (30 hari), `notable_trades` (>= \$2,500, 30 hari), dan `liquidations` (30 hari)

## 2. Core Architecture & Data Flow

Arsitektur sengaja memisahkan **market data engine** dari **React render cycle** agar stream `aggTrade` dan `depth20@100ms` tetap berjalan mulus di 60fps:

1. **Data Ingestion (`src/core/BinanceStream.ts`)**
   - Membuka WebSocket `<symbol>@aggTrade`, `<symbol>@depth20@100ms`, dan `!forceOrder@arr` dengan auto-reconnect, visibility recovery, sinkronisasi clock offset server Binance (`getServerNowMs`), serta flush buffer otomatis per 1 detik dan pada event `pagehide` / `beforeunload`.
   - Melakukan backfill historis via REST (`/fapi/v1/klines`, `/fapi/v1/aggTrades`, `/futures/data/openInterestHist`, `/fapi/v1/openInterest`), lazy-load candle lebih lama saat scroll kiri (`loadOlderKlines`), dan menyimpan cache ke IndexedDB (`tsh_orderflow_db_v2` v3).
   - Menyediakan **Independent VP Store** (`vp_minute_buckets` per menit + fallback 1m kline bertanda `isSynthetic`) dan cache notable trades yang diakses via `getIndependentVpBins()`, `getSymbolVpBuckets()`, `getSymbolNotableTrades()`, `getVpDataRevision()`, dan `subscribeVpRevision()`.

2. **Aggregation Engine (`src/core/CandleAggregator.ts` & `src/core/vpAnalytics.ts`)**
   - Mengagregasi tick `AggTrade` menjadi `FootprintCandle` berdasarkan `timeframe` dan `tickSize`, termasuk roll-over bucket tepat waktu (`ensureCurrentBucket`), rekonstruksi level harga candle dari `vp_minute_buckets` (`applyVpBucketsToCandle`), dan sinkronisasi `notable_trades` per candle (`syncCachedOrderflowIntoCandles`) agar `getBigTrades()` dan `getAbsorptionEvents()` tetap membaca data orderflow asli setelah reload.
   - `vpAnalytics.ts` memisahkan kalkulasi Session VWAP (`calculateSessionVwap`), deteksi HVN/LVN dengan 3-bin smoothing + prominence threshold (`detectVolumeNodes`), dan helper level touch (`findLevelTouchCandleIdx`).
   - Menggunakan `dataRevision` (integer counter) untuk memicu redraw canvas secara efisien tanpa React re-render.

3. **Canvas Rendering (`src/plugins/FootprintPrimitive.ts` & `DrawingPrimitive.ts`)**
   - `FootprintPrimitive` mengimplementasikan `ISeriesPrimitive<Time>` (`paneViews` + `priceAxisViews`) untuk menggambar Footprint Cluster, Stacked Imbalance Zones, Big Trades, Absorption (Buyer/Seller & Bullish/Bearish, score label canvas, base asset tooltip), Liquidations, Auto Volume Profile (mirror axis di `xStart`, `anchorActiveRight`, Session VWAP, HVN/LVN highlight, `outsideVaOpacity`, `net_delta` colorMode, filter `!isSynthetic` untuk Delta, badge price-axis untuk sesi berjalan), Auto VWAP, dan Bid/Ask lines.
   - `FootprintTablePrimitive` menggambar tabel statistik di pane bawah.
   - `DrawingPrimitive` menangani drawing tools interaktif (Trendline, Fib, Position, FRVP, AVP, AVWAP).

4. **React Orchestration & UI (`src/components/`)**
   - `ChartContainer.tsx`: Menginisialisasi chart, menghubungkan `BinanceStream` ke `CandleAggregator` dan `FootprintPrimitive`, mengelola sub-pane series (Volume Delta, Open Interest), lazy-load histori klines saat scroll kiri, countdown tersinkronisasi server, tombol Jump to Latest (`>>`), Quick Ruler (`Shift + Drag` / Middle-Click Drag), double-click scale reset, serta menyinkronkan settings dari Zustand store.
   - `OrderflowSidebar.tsx`: Merender L2 Order Book (DOM) dan Live Tape (Time & Sales) secara throttled dari `latestDepthRef` dan `aggregatorRef`, mendukung mode full-height tunggal atau side-by-side (`flex-row`) saat keduanya aktif, 20 level full-height tanpa celah kosong, serta DOM Wall highlight berbasis threshold USD per pair.
   - `useTerminalStore.ts`: Menyimpan state terminal, layout panel (`showDomPanel`, `showTapePanel`, `tapeOnlyBigTrades`, `domVolumeThresholdBySymbol`), filter per-simbol (`bigTradesBySymbol`, `tickSizeBySymbol`), daftar `indicators: IndicatorInstance[]`, `ALL_INDICATOR_CATALOG`, theme, dan drawings.
   - `IndicatorSettingsModal.tsx`: UI konfigurasi per-instance indikator.

## 3. Key Files

| File                                        | Responsibility                                                                                                                                                                                                                   |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/types/market.ts`                       | Seluruh kontrak TypeScript (`IndicatorId`, `IndicatorInstance`, `FootprintCandle`, `OrderBookSnapshot`, settings & event types)                                                                                                  |
| `src/store/useTerminalStore.ts`             | Zustand store, `ALL_INDICATOR_CATALOG`, default settings, persistence `localStorage` (`tsh-chart-layout-v1`, `tsh-chart-dom-threshold-v1`, `tsh-chart-bigtrades-map-v1`, dll.), CRUD indikator & drawing                         |
| `src/core/BinanceStream.ts`                 | REST backfill, lazy-load older klines, server clock offset, WS `@aggTrade`, `@depth20@100ms` & `!forceOrder@arr`, OI hist/poller, IndexedDB v3 (`notable_trades`, `vp_minute_buckets`, `liquidations`), `getIndependentVpBins()` |
| `src/core/CandleAggregator.ts`              | Tick-to-candle, `ensureCurrentBucket()`, `FootprintCell` binning, `applyVpBucketsToCandle()`, `syncCachedOrderflowIntoCandles()`, `getBigTrades()`, `getAbsorptionEvents()`, OI & Liquidations aggregation/cache                 |
| `src/core/vpAnalytics.ts`                   | Kalkulasi Session VWAP (`calculateSessionVwap`), deteksi HVN/LVN (`detectVolumeNodes`), dan helper level touch (`findLevelTouchCandleIdx`)                                                                                       |
| `src/plugins/FootprintPrimitive.ts`         | Canvas renderer utama (Footprint, Big Trades, Absorption, Liquidations, Auto VP + `priceAxisViews`, Auto VWAP, Footprint Table)                                                                                                  |
| `src/plugins/DrawingPrimitive.ts`           | Canvas renderer untuk drawing tools, FRVP, AVP, AVWAP                                                                                                                                                                            |
| `src/components/Header.tsx`                 | Topbar terminal: symbol search, timeframe bar, dropdown indikator, status koneksi, settings, dan tombol toggle independen `DOM` & `T&S`                                                                                          |
| `src/components/ChartContainer.tsx`         | Lifecycle chart, stream bindings, lazy scroll-left loader, Jump to Latest (`>>`), Quick Ruler, double-click scale reset, countdown roll-over, sub-pane OI/Delta, `visible*` indicator memo & sync ke primitive                   |
| `src/components/IndicatorSettingsModal.tsx` | Modal konfigurasi parameter & visual setiap indikator                                                                                                                                                                            |
| `src/components/OrderflowSidebar.tsx`       | Panel kanan: L2 DOM ladder (20 level full-height dengan `Wall ≥ $...` threshold highlight) & Live Tape (Time & Sales, state `Big Only` dari store) dalam mode tunggal atau side-by-side (`flex-row`)                             |
| `src/App.tsx`                               | Layout utama terminal, koordinasi visibilitas `<OrderflowSidebar />` (`showDomPanel \|\| showTapePanel`), serta `handleSidebarResizeDown` per panel saat side-by-side                                                            |

## 4. Checklist Menambah Indikator Baru

Setiap indikator baru di TSH-Chart mengikuti alur standar berikut:

1. **`src/types/market.ts`**: Tambahkan ID baru ke `IndicatorId`, buat interface `<Name>Settings` (dan `<Name>Event` jika perlu), lalu tambahkan field opsionalnya ke `IndicatorInstance`.
2. **`src/store/useTerminalStore.ts`**:
   - Daftarkan di `ALL_INDICATOR_CATALOG`.
   - Buat `DEFAULT_<NAME>_SETTINGS`.
   - Update `formatIndicatorInstanceName()`, `createDefaultInstance()`, `loadInitialIndicators()`, `updateIndicatorInstance()`, dan `resetIndicatorInstance()`.
3. **`src/core/`**: Tambahkan ingestion/stream di `BinanceStream.ts` (jika butuh endpoint/WS baru) dan komputasi/caching di `CandleAggregator.ts` (atau module terpisah di `src/core/`).
4. **`src/plugins/FootprintPrimitive.ts`** (atau primitive baru): Tambahkan state/options, logic hit-test tooltip (jika interaktif), dan canvas drawing di `draw()`.
5. **`src/components/ChartContainer.tsx`**: Filter `indicators` untuk ID baru dan teruskan ke primitive pada efek sinkronisasi.
6. **`src/components/IndicatorSettingsModal.tsx`**: Tambahkan tab/section UI untuk mengatur setting indikator baru.

## 5. Indicator Roadmap & Status

### Keputusan Desain & Catatan Terbaru

- **Unfinished Auction (AU) Di-drop:** Tidak diimplementasikan (`git restore`). Untuk market crypto (`BTCUSDT`) dan gold (`XAUUSDT`) di Binance, tick rapat dan order ritel membuat UA menghasilkan terlalu banyak noise dibanding CME futures (`ES`/`NQ`).
- **Catatan Arsitektur Absorption vs Footprint Tick:** Saat ini `CandleAggregator` mem-binning `candle.levels` menggunakan `tickSize` Footprint sehingga menaikkan `tickSize` Footprint ikut mengurangi sensitivitas `getAbsorptionEvents()`. Jika diperlukan ke depan, `candle.levels` sebaiknya disimpan di base tick halus sementara Footprint melakukan merge saat render.

### 1. Absorption Detector — **DONE**

- **Status:** Sudah terimplementasi end-to-end.
- **Implementasi Saat Ini:**
  - Types: `AbsorptionSide`, `AbsorptionLabelStyle`, `AbsorptionEvent` (dengan `absorbedVolume` & `zoneDelta`), `AbsorptionSettings` (dengan `labelStyle` & `showScoreLabels`) di `src/types/market.ts` (`id: "absorption"`).
  - Engine: `CandleAggregator.getAbsorptionEvents()` menghitung volume zona ekstrem (`low` / `high` candle sesuai `zoneHeightPct`) terhadap baseline rata-rata `lookbackCandles`. Mendeteksi **Buyer Absorption** / Bullish (aggressive sell tinggi di low, namun `close >= lowMaxP`) dan **Seller Absorption** / Bearish (aggressive buy tinggi di high, namun `close <= highMinP`), lengkap dengan `absorptionCache` berbasis `dataRevision` dan dukungan data orderflow pasca-reload via `syncCachedOrderflowIntoCandles()`.
  - Visual & UI: Dirender di `FootprintPrimitive.ts` (marker diamond, score label di canvas via `showScoreLabels`, rejection zone yang bisa extend sampai tertembus harga via `zoneBars: 0`, dan hover tooltip 3 baris termasuk volume base asset terserap). Pengaturan lengkap tersedia di `IndicatorSettingsModal.tsx` dan `useTerminalStore.ts`.

### 2. Open Interest (OI) Delta + Liquidations (`!forceOrder@arr`) — **DONE**

- **Status:** Sudah terimplementasi end-to-end.
- **Ringkasan Implementasi:**
  - Dipecah menjadi dua indikator terpisah (`"open_interest"` dan `"liquidations"`).
  - `BinanceStream.ts`: WebSocket `wss://fstream.binance.com/ws/!forceOrder@arr` (filter `activeSymbol`, auto-reconnect, visibility recovery, IndexedDB v3 store `liquidations` retensi 30 hari), fetcher histori `/futures/data/openInterestHist` (`>= 5m`), dan live poller `/fapi/v1/openInterest` per 5 detik.
  - `CandleAggregator.ts`, `FootprintPrimitive.ts`, `ChartContainer.tsx`, `IndicatorSettingsModal.tsx`: Terhubung penuh termasuk auto-stacking margin sub-pane bawah untuk OI Delta & OI Line.

### 3. Split Sidebar Toggle (`DOM` & `T&S`) + DOM Volume Threshold — **DONE**

- **Status:** Sudah terimplementasi end-to-end.
- **Ringkasan Implementasi:**
  - `src/store/useTerminalStore.ts`: Menambah state & persistence (`tsh-chart-layout-v1`, `tsh-chart-dom-threshold-v1`, `tsh-chart-bigtrades-map-v1`) untuk `showDomPanel`, `showTapePanel`, `tapeOnlyBigTrades`, `domVolumeThresholdBySymbol`, dan `bigTradesBySymbol` (agar `filterMin`, `filterMax`, dan `inputMode` Big Trades tersimpan per pair tanpa ke-reset saat ganti simbol), serta actions `toggleDomPanel`, `toggleTapePanel`, `toggleTapeOnlyBigTrades`, dan `setDomVolumeThreshold`.
  - `src/components/Header.tsx` & `src/App.tsx`: Memecah tombol toggle sidebar kanan menjadi dua tombol independen (`DOM` dan `T&S`), menyesuaikan visibilitas `<OrderflowSidebar />` berdasarkan `showDomPanel || showTapePanel`, dan menyesuaikan `handleSidebarResizeDown` untuk menghitung lebar per panel saat DOM & T&S tampil side-by-side.
  - `src/components/OrderflowSidebar.tsx`: Mengubah layout DOM & T&S menjadi side-by-side (`flex-row`) saat keduanya aktif, menyambungkan `Big Only` ke Zustand store (`tapeOnlyBigTrades`), merapikan header DOM satu baris (`Wall ≥ $... ▾` interaktif + teks status `100ms`), tombol close per panel, pengaturan inline threshold (input K USD + preset `Off`/`25K`/`50K`/`100K`), relative intensity highlight pada level Bid/Ask yang menembus threshold, serta merender 20 level full-height (`min-h-5 max-h-7 flex-1`) tanpa celah kosong atas-bawah.

### 4. Quality-of-Life & Terminal UX Enhancements

#### 4A. Navigasi & Pengukuran Chart — **DONE**

- **Ringkasan Implementasi (`src/components/ChartContainer.tsx`):**
  - **Tombol Jump to Latest (`>>`):** Muncul di pojok kanan bawah saat chart di-scroll ke histori kiri (`barsFromLatest > 2`) dan otomatis hilang saat kembali ke candle live; sekali klik memanggil `scrollToRealTime()`.
  - **Quick Ruler (`Shift + Drag` / Middle-Click Drag):** Mengukur selisih harga, persentase, jumlah bar, dan durasi waktu via overlay SVG + label HUD tanpa menambah objek ke daftar drawing.
  - **Double-Click Scale Reset:** Double-click pada Price Scale kanan mereset `autoScale: true`, dan double-click pada Time Scale bawah mereset zoom ke `barSpacing: 14, rightOffset: 8`.

#### 4B. Drawing & Alert Level — **TODO (Next)**

- **Undo / Redo Drawing (`Ctrl+Z` / `Ctrl+Y`) & Clone (`Ctrl+D`):** Riwayat perubahan drawing (tambah, hapus, geser, edit) serta duplikasi cepat drawing terpilih.
- **Price Alert + Audio Beep:** Garis alert horizontal pada level harga tertentu dengan suara beep ringan via Web Audio API saat `lastPrice` menyentuh level target.

#### 4C. Workspace — **TODO**

- **Quick Chart Snapshot:** Tombol kamera untuk export tampilan canvas chart beserta overlay orderflow ke file `.png` untuk jurnal trading.
- **Indicator Preset / Template:** Simpan dan muat kombinasi pengaturan indikator (mis. `Scalp 1m` vs `Intraday 15m`) dalam satu klik.
