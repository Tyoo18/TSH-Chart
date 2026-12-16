# TSH-Chart — Project Context & Development Guide

## 1. Overview & Tech Stack

**TSH-Chart** adalah web terminal analisis orderflow dan likuiditas real-time untuk pasar **Binance USDT-M Futures** (`fapi.binance.com` / `fstream.binance.com`).

- **Framework:** Vite 8 + React 19 + TypeScript 6

- **Styling:** Tailwind CSS v4 + Lucide Icons

- **Charting Engine:** TradingView Lightweight Charts v5 (`ISeriesPrimitive` custom canvas renderers)

- **State Management:** Zustand v5 (persisted ke `localStorage`)

- **Local Persistence:** IndexedDB (`tsh_orderflow_db_v2`, v3) untuk raw `aggTrade` (12 jam), 1m klines (14 hari), coverage intervals, `vp_minute_buckets` (30 hari), `notable_trades` (>= \$2,500, 30 hari), dan `liquidations` (30 hari)

## 2. Core Architecture & Data Flow

Arsitektur sengaja memisahkan **market data engine** dari **React render cycle** agar stream `aggTrade` dan `depth20@100ms` tetap berjalan mulus di 60fps:

1. **Data Ingestion (`src/core/BinanceStream.ts` & `src/core/LiquidityHeatmapTracker.ts`)**
   - Membuka WebSocket `<symbol>@aggTrade`, `<symbol>@depth20@100ms`, dan `!forceOrder@arr` dengan auto-reconnect, visibility recovery, sinkronisasi clock offset server Binance (`getServerNowMs`), serta flush buffer otomatis per 1 detik dan pada event `pagehide` / `beforeunload`.

   - Melakukan backfill historis via REST (`/fapi/v1/klines`, `/fapi/v1/aggTrades`, `/futures/data/openInterestHist`, `/fapi/v1/openInterest`), lazy-load candle lebih lama saat scroll kiri (`loadOlderKlines`), polling deep depth (`/fapi/v1/depth?limit=500` tiap 2 detik via `startDeepDepthPoller` -> `onDeepDepth`), dan menyimpan cache ke IndexedDB (`tsh_orderflow_db_v2` v3).

   - `LiquidityHeatmapTracker.ts` melakukan binning depth per price bin (`getDefaultHeatmapBinMultiplier` / `getDefaultHeatmapWallUsd`), tracking histori ketebalan wall, serta deteksi _touched_ vs _pulled wall_ (`ingestFullDepth`, `ingestTopDepth`, `onTradePrice`, `getTracks`).

   - Menyediakan **Independent VP Store** (`vp_minute_buckets` per menit + fallback 1m kline bertanda `isSynthetic`) dan cache notable trades yang diakses via `getIndependentVpBins()`, `getSymbolVpBuckets()`, `getSymbolNotableTrades()`, `getVpDataRevision()`, dan `subscribeVpRevision()`.

2. **Aggregation Engine (`src/core/CandleAggregator.ts` & `src/core/vpAnalytics.ts`)**
   - Mengagregasi tick `AggTrade` menjadi `FootprintCandle` berdasarkan `timeframe` dan `baseTick` (`getSymbolBaseTick(symbol)`), termasuk roll-over bucket tepat waktu (`ensureCurrentBucket`), rekonstruksi level harga candle dari `vp_minute_buckets` (`applyVpBucketsToCandle`), dan sinkronisasi `notable_trades` per candle (`syncCachedOrderflowIntoCandles`) agar `getBigTrades()` dan `getAbsorptionEvents()` tetap membaca data orderflow asli pada resolusi base tick halus setelah reload.

   - `vpAnalytics.ts` memisahkan kalkulasi Session VWAP (`calculateSessionVwap`), deteksi HVN/LVN dengan 3-bin smoothing + prominence threshold (`detectVolumeNodes`), dan helper level touch (`findLevelTouchCandleIdx`).

   - Menggunakan `dataRevision` (integer counter) untuk memicu redraw canvas secara efisien tanpa React re-render.

3. **Canvas Rendering (`src/plugins/FootprintPrimitive.ts` & `src/plugins/DrawingPrimitive.ts`)**
   - `FootprintPrimitive` mengimplementasikan `ISeriesPrimitive<Time>` (`paneViews` + `priceAxisViews`) untuk menggambar **Liquidity Heatmap** (strip horizontal 1 price-bin dengan opacity / dot-matrix Ordered Dither, tag nominal USD wall aktif di sisi kanan, dan penanda garis putus + `x` untuk _pulled wall_), Footprint Cluster (`buildMergedCells` dari `baseTick` ke `effectiveStep`), Stacked Imbalance Zones, Big Trades, Absorption (Buyer/Seller & Bullish/Bearish, score label canvas, base asset tooltip), Liquidations, Auto Volume Profile (mirror axis di `xStart`, `anchorActiveRight`, Session VWAP, HVN/LVN highlight, `outsideVaOpacity`, `net_delta` colorMode, filter `!isSynthetic` untuk Delta, badge price-axis untuk sesi berjalan), Auto VWAP, dan Bid/Ask lines.

   - `FootprintTablePrimitive` menggambar tabel statistik di pane bawah.

   - `DrawingPrimitive` menangani drawing tools interaktif (Trendline, Fib, Position, FRVP, AVP, AVWAP) dengan cache kalkulasi profil VP berbasis `getVpDataRevision(symbol)` (`getCachedVolumeProfileRange`) dan area `hitTestDrawing` penuh pada `frvp`.

4. **React Orchestration & UI (`src/components/`)**
   - `ChartContainer.tsx`: Menginisialisasi chart, menghubungkan `BinanceStream` ke `CandleAggregator`, `LiquidityHeatmapTracker` (`onDeepDepth`, `onDepth`, `onTrade`), dan `FootprintPrimitive`, mengelola sub-pane series (Volume Delta, Open Interest), lazy-load histori klines saat scroll kiri, countdown tersinkronisasi server, tombol Jump to Latest (`>>`), Quick Ruler (`Shift + Drag` / Middle-Click Drag), double-click scale reset, shortcut drawing (`Ctrl+Z`, `Ctrl+Y`/`Ctrl+Shift+Z`, `Ctrl+D`), penempatan & drag level Price Alert dengan sinkronisasi posisi vertikal DOM transform 60fps di `syncAxisBadgesDom` serta pengecekan crossing harga live di `onTrade` dengan audio beep (`alertAudio.ts`) dan toast notifikasi, export snapshot `.png` beresolusi DPR penuh (`snapshotTrigger`), serta menyinkronkan settings dari Zustand store.

   - `OrderflowSidebar.tsx`: Merender L2 Order Book (DOM) dan Live Tape (Time & Sales) secara throttled dari `latestDepthRef` dan `aggregatorRef`, mendukung mode full-height tunggal atau side-by-side (`flex-row`) saat keduanya aktif, 20 level full-height tanpa celah kosong, serta DOM Wall highlight berbasis threshold USD per pair.

   - `useTerminalStore.ts`: Menyimpan state terminal, sesi aktif (`tsh-chart-active-session-v1` untuk `symbol` & `timeframe` dengan fallback `XAUUSDT` / `1m`), layout panel (`showDomPanel`, `showTapePanel`, `tapeOnlyBigTrades`, `domVolumeThresholdBySymbol`), filter per-simbol (`bigTradesBySymbol`, `tickSizeBySymbol`), daftar `indicators: IndicatorInstance[]` (termasuk `liquidity_heatmap`), `ALL_INDICATOR_CATALOG`, preset indikator (`tsh-chart-indicator-presets-v1`), preset drawing (`drawingPresets` & `tsh-chart-drawing-presets-v1`), `snapshotTrigger`, theme, drawings beserta undo/redo stack & clone (`drawingHistoryBySymbol`), serta `priceAlertsBySymbol`.

   - `IndicatorSettingsModal.tsx` & `DrawingSettingsModal.tsx`: UI konfigurasi per-instance indikator dan drawing (memakai `<NumericInput/>` agar input angka bisa dihapus sampai kosong sebelum di-commit).

## 3. Key Files

| File                                        | Responsibility                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/types/market.ts`                       | Seluruh kontrak TypeScript (`IndicatorId` termasuk `"liquidity_heatmap"`, `IndicatorInstance`, `IndicatorPreset`, `LiquidityHeatmapSettings`, `LiquidityWallTrack`, `FootprintCandle`, `OrderBookSnapshot`, `DrawingType`, `DrawingStyleValues`, `DrawingStylePreset`, `DrawingObject`, `AlertTriggerMode`, `PriceAlert`, `AsciiDitherMode`, `ChartThemeSettings` (`uiBidColor`/`uiAskColor`), settings & event types)                                                                                              |
| `src/store/useTerminalStore.ts`             | Zustand store, `ALL_INDICATOR_CATALOG`, default settings (`DEFAULT_LIQUIDITY_HEATMAP_SETTINGS`, dll.), persistence `localStorage` (`tsh-chart-active-session-v1`, `tsh-chart-layout-v1`, `tsh-chart-dom-threshold-v1`, `tsh-chart-bigtrades-map-v1`, `tsh-chart-alerts-v1`, `tsh-chart-indicator-presets-v1`, `tsh-chart-drawing-presets-v1`, dll.), `snapshotTrigger` + `requestChartSnapshot()`, CRUD indikator, preset indikator, drawing (+ undo/redo/clone & template style per `DrawingType`), & price alerts |
| `src/utils/alertAudio.ts`                   | Utilitas Web Audio API (`unlockAlertAudio` pada interaksi user pertama & `playPriceAlertBeep`) untuk menghasilkan chime 2-nada tanpa file audio eksternal                                                                                                                                                                                                                                                                                                                                                           |
| `src/utils/asciiCanvas.ts`                  | Utilitas rendering dot-matrix / ASCII berbasis grid piksel presisi DPR + Ordered Dithering (`BAYER_4X4`, `BAYER_8X8`, `DitherFadeDirection`, `DotMatrixDitherOptions`, `getBayerThreshold`, `shouldDrawDitherDot`, `resolveDitherDensity`, `drawDotMatrixHorizontalBar`, `drawDotMatrixVerticalBar`, `drawDotMatrixCircle`, `drawDotMatrixSquare`, `drawDotMatrixDiamond`, `drawDotMatrixTriangle`)                                                                                                                 |
| `src/core/BinanceStream.ts`                 | REST backfill, lazy-load older klines, server clock offset, WS `@aggTrade`, `@depth20@100ms` & `!forceOrder@arr`, deep depth poller (`startDeepDepthPoller` -> `onDeepDepth`), OI hist/poller, IndexedDB v3 (`notable_trades`, `vp_minute_buckets`, `liquidations`), `getIndependentVpBins()`                                                                                                                                                                                                                       |
| `src/core/LiquidityHeatmapTracker.ts`       | Engine binning depth, tracking histori ketebalan wall per price bin, deteksi _touched_ vs _pulled wall_, serta helper default per simbol (`getDefaultHeatmapWallUsd`, `getDefaultHeatmapBinMultiplier`)                                                                                                                                                                                                                                                                                                             |
| `src/core/CandleAggregator.ts`              | Tick-to-candle pada resolusi `baseTick` (`getSymbolBaseTick(symbol)`), `ensureCurrentBucket()`, `FootprintCell` binning, `applyVpBucketsToCandle()`, `syncCachedOrderflowIntoCandles()`, `getBigTrades()`, `getAbsorptionEvents()`, OI & Liquidations aggregation/cache                                                                                                                                                                                                                                             |
| `src/core/vpAnalytics.ts`                   | Kalkulasi Session VWAP (`calculateSessionVwap`), deteksi HVN/LVN (`detectVolumeNodes`), dan helper level touch (`findLevelTouchCandleIdx`)                                                                                                                                                                                                                                                                                                                                                                          |
| `src/plugins/FootprintPrimitive.ts`         | Canvas renderer utama (`resolveCanvasDither()`, Liquidity Heatmap + Pulled Wall Marker, Footprint `buildMergedCells` dari `baseTick` ke `effectiveStep`, Big Trades, Absorption, Liquidations, Auto VP + `priceAxisViews`, Auto VWAP, Footprint Table, `DeltaAsciiPaneRenderer`)                                                                                                                                                                                                                                    |
| `src/plugins/DrawingPrimitive.ts`           | Canvas renderer untuk drawing tools, FRVP (dengan cache `getCachedVolumeProfileRange` & `hitTestDrawing` penuh), AVP, AVWAP                                                                                                                                                                                                                                                                                                                                                                                         |
| `src/components/Header.tsx`                 | Topbar terminal: symbol search, timeframe bar, dropdown indikator (+ section Templates preset), status koneksi, tombol kamera Take Chart Snapshot (`.png`), settings, dan tombol toggle independen `DOM` & `T&S`                                                                                                                                                                                                                                                                                                    |
| `src/components/LeftDrawingToolbar.tsx`     | Toolbar drawing kiri (11 tools, Add Price Alert `BellPlus`, Undo/Redo, Magnet, Stay in Mode, Lock, Hide, Clear)                                                                                                                                                                                                                                                                                                                                                                                                     |
| `src/components/FloatingDrawingBar.tsx`     | Floating toolbar saat drawing dipilih (style/warna/VP mode, popover `Templates` per `DrawingType`, Clone `Ctrl+D`, Settings, Lock, Delete)                                                                                                                                                                                                                                                                                                                                                                          |
| `src/components/NumericInput.tsx`           | Komponen input numerik berbasis `type="text"` yang membolehkan penghapusan nilai sampai kosong sebelum di-commit (`allowEmpty` & `onClear`)                                                                                                                                                                                                                                                                                                                                                                         |
| `src/components/DrawingSettingsModal.tsx`   | Modal konfigurasi style & koordinat drawing (menggunakan `<NumericInput/>` & dropdown `Templates` per `DrawingType`)                                                                                                                                                                                                                                                                                                                                                                                                |
| `src/components/ChartContainer.tsx`         | Lifecycle chart, stream bindings, integrasi `LiquidityHeatmapTracker` (`onDeepDepth`, `onDepth`, `onTrade`), lazy scroll-left loader, Jump to Latest (`>>`), Quick Ruler, double-click scale reset, shortcut drawing, Price Alert placement/drag/DOM-sync 60fps/crossing check, snapshot `.png` export (gabungan canvas + overlay + alert + stamp), countdown roll-over, sub-pane OI/Delta, `visible*` indicator memo & sync ke primitive                                                                           |
| `src/components/IndicatorSettingsModal.tsx` | Modal konfigurasi parameter & visual setiap indikator (termasuk `liquidity_heatmap`, `asciiRender` & sub-toggle `Ordered dither fade` / `asciiDither`)                                                                                                                                                                                                                                                                                                                                                              |
| `src/components/SettingsModal.tsx`          | Pengaturan tampilan chart, warna candle, skala, tema terminal, serta kontrol **Bayer Dither Matrix** (`Off`/`4x4`/`8x8`) & **Dot-Matrix Dither Density** (`30%–150%`)                                                                                                                                                                                                                                                                                                                                               |
| `src/components/SymbolSearchModal.tsx`      | Pencarian dan perpindahan pair Binance Futures                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `src/components/TvColorPicker.tsx`          | Color picker gaya Figma/TradingView dengan opacity & preset palette                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `src/components/OrderflowSidebar.tsx`       | Panel kanan: L2 DOM ladder (20 level full-height dengan `Wall >= $...` threshold highlight, meteran Bid/Ask dot-matrix 2-baris Bayer dither fade saat `asciiUiEnabled` aktif) & Live Tape (Time & Sales, state `Big Only` dari store) dalam mode tunggal atau side-by-side (`flex-row`)                                                                                                                                                                                                                             |
| `src/App.tsx`                               | Layout utama terminal, inisialisasi `CandleAggregator` dengan `symbol`, koordinasi visibilitas `<OrderflowSidebar />` (`showDomPanel` & `showTapePanel`)                                                                                                                                                                                                                                                                                                                                                            |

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

## 5. Implemented Features

- **Market Data & Local Persistence:**
  - Real-time WebSocket streams (`@aggTrade`, `@depth20@100ms`, `!forceOrder@arr`) dengan auto-reconnect, visibility recovery, dan sinkronisasi clock server Binance.

  - REST backfill & lazy-load histori klines saat scroll ke kiri, tersimpan di IndexedDB (`tsh_orderflow_db_v2` v3: raw trades, 1m klines, `vp_minute_buckets`, `notable_trades`, dan `liquidations`).

  - Independent VP Store & orderflow reconstruction sehingga Footprint, Big Trades, Absorption, dan VP tetap akurat pasca-reload.

- **Orderflow & Indicators:**
  - **Minimalist Wall-Only Liquidity Heatmap & Pulled Wall Marker (`liquidity_heatmap`):** Polling REST depth 500 level (`startDeepDepthPoller` -> `onDeepDepth`) yang digabung dengan `@depth20@100ms` dan `onTrade` melalui `LiquidityHeatmapTracker.ts`; merender strip tipis horizontal 1 price-bin (opacity & dot-matrix Ordered Dither), tag nominal USD wall aktif di sisi kanan, serta penanda garis putus + `x` untuk _pulled wall_, lengkap dengan panel pengaturan di `IndicatorSettingsModal.tsx` (Min Wall USD, Bin Multiplier, Min Persistence, Max Tracks, Bid/Ask Color, Min/Max Opacity, Active Wall USD Tag, Pulled Wall Marker + Fade Bars, dan Dot-matrix / ASCII + Ordered Dither).

  - **Decoupled Base Tick Engine:** `CandleAggregator` menyimpan `candle.levels` pada resolusi `baseTick` halus (`getSymbolBaseTick(symbol)`) sehingga sensitivitas Absorption independen dari `tickSize` Footprint, sementara `FootprintPrimitive` melakukan merge ke `effectiveStep` saat render (`buildMergedCells`).

  - **Footprint & Footprint Table:** Cluster `Sell x Buy` per price bin, POC candle, `3:1` Diagonal Imbalance & Stacked Imbalance Zones, plus tabel statistik di sub-pane bawah.

  - **Absorption Detector (`absorption`):** Deteksi Buyer/Seller & Bullish/Bearish absorption di zona ekstrem candle dengan score label canvas, rejection zone (`zoneBars`), dan hover tooltip detail volume base asset.

  - **Big Trades (`big_trades`):** Filter volume/USD per simbol (`bigTradesBySymbol`), bubble/bar overlay di canvas.

  - **Auto Volume Profile (`auto_vp`) & Auto VWAP (`auto_vwap`):** Split Buy/Sell, `bid_ask`, & `volume_delta_side` / `net_delta` mode, Session VWAP + SD bands, HVN/LVN highlight, `anchorActiveRight`, `outsideVaOpacity`, dan badge price-axis sesi berjalan.

  - **Volume Delta / CVD, Open Interest & Liquidations:** Sub-pane Volume Delta/CVD, histori & live poller Open Interest (`open_interest` / OI Delta), dan marker likuidasi (`liquidations`).

- **Interactive Drawing Suite & Price Alerts:**
  - 11+ drawing tools (Trendline, Ray, Horizontal Line, Channel, Fib, Long/Short Position, FRVP, AVP, AVWAP) dengan cache kalkulasi VP (`getCachedVolumeProfileRange`), `FloatingDrawingBar`, `DrawingSettingsModal` (`<NumericInput/>`), `TvColorPicker`, Magnet, Stay in Mode, Lock, dan Hide.

  - Per-symbol Undo/Redo (`Ctrl+Z`, `Ctrl+Y`/`Ctrl+Shift+Z`), Clone (`Ctrl+D`), serta **Drawing Style Templates** per `DrawingType` (`tsh-chart-drawing-presets-v1`) di `FloatingDrawingBar` dan `DrawingSettingsModal`.

  - **Price Alerts:** Penempatan, click-to-select, & drag level langsung di chart dengan sinkronisasi DOM transform 60fps (`syncAxisBadgesDom`), inline edit harga (double-click), toggle mode trigger `Once` (`1x`) / `Repeat` (`∞`, cooldown `1500ms`), re-arm (`↺`), hapus via tombol/`Delete`/`Backspace` (`selectedAlertId`), persistence per simbol (`tsh-chart-alerts-v1`), crossing detection di `onTrade`, toast notifikasi, serta `unlockAlertAudio()` + chime 2-nada via Web Audio API (`alertAudio.ts`).

- **Navigation, Orderflow Sidebar & Workspace:**
  - **Navigasi Chart:** Tombol Jump to Latest (`>>`), Quick Ruler (`Shift + Drag` / Middle-Click Drag), dan Double-Click Scale Reset (Price Scale & Time Scale).

  - **Split Sidebar (`DOM` & `T&S`):** Toggle independen `DOM` dan `T&S` (bisa tunggal atau side-by-side dengan resize hairline `1px`), L2 DOM 20 level full-height dengan `Wall >= $...` threshold highlight per pair, meteran Bid/Ask dot-matrix 2-baris (`getBayerThreshold`, `asciiDitherMode`, & `asciiDitherDensity`) menuju titik keseimbangan saat `asciiUiEnabled` aktif, dan Live Tape dengan filter `Big Only`.

  - **Active Session Persistence:** Menyimpan `symbol` dan `timeframe` terakhir ke `localStorage` (`ACTIVE_SESSION_STORAGE_KEY` = `tsh-chart-active-session-v1`) melalui `loadActiveSession()` dengan fallback `XAUUSDT` / `1m`, serta auto-save di `setSymbol()` dan `setTimeframe()`.

  - **Workspace Tools:** Export **Chart Snapshot (`.png`)** beresolusi DPR penuh (gabungan canvas chart, orderflow, Price Alert, dan stamp pair/timeframe) serta **Indicator Presets / Templates** (save/delete preset kustom dengan preservasi `tickSize` per simbol).

- **UI/UX Theme System & Toggleable ASCII / Dot-Matrix Renderer:**
  - **Obsidian Dark / Paper Light Theme:** Token CSS variables global (`--tsh-canvas` s/d `--tsh-accent-fg` di `src/index.css`) dengan layout borderless berpemisah hairline `1px`, pemisahan token `uiBidColor` (`#15803d`) & `uiAskColor` (`#be123c`) di `PAPER_LIGHT_THEME` untuk Orderbook/T&S/DOM snapshot/HUD agar kontras di background terang, serta penggunaan penuh token `theme.*` dinamis pada seluruh modal (`IndicatorSettingsModal`, `DrawingSettingsModal`, `SymbolSearchModal`, `TvColorPicker`), HUD legend, dan pill Price Alert.

  - **Toggleable Discrete Dot-Matrix UI Icons (`asciiUiEnabled`):** 32 glyph UI (`UI_GLYPH_MATRICES` via `<TerminalIcon/>` dengan fallback `LUCIDE_MAP`) dan 11 glyph drawing tools (`DRAWING_TOOL_MATRICES` via `<AsciiDrawingToolIcon/>`) menggunakan matriks titik bulat (`<circle>`) pada grid `14x14` (`GRID_SIZE = 14`, `CELL_PITCH = 14`, `DOT_RADIUS = 6`, `VIEWBOX_SIZE = 196`) dengan `renderMatrixDots` & `DotMatrixSvg` (dukungan titik penuh `#` dan sekunder `:`) di `src/components/AsciiIcons.tsx`.

  - **Dot-Matrix / ASCII Canvas Renderer & Ordered Dithering (`src/utils/asciiCanvas.ts`):** Render dot-matrix presisi DPR dengan engine Ordered Dithering (`BAYER_4X4`, `BAYER_8X8`, `getBayerThreshold()`, `shouldDrawDitherDot()`, `resolveDitherDensity()`, `DotMatrixDitherOptions`, `DitherFadeDirection`) pada `drawDotMatrixHorizontalBar`, `drawDotMatrixVerticalBar`, `drawDotMatrixCircle`, `drawDotMatrixSquare`, `drawDotMatrixDiamond`, dan `drawDotMatrixTriangle` (kini diekspor dari `asciiCanvas.ts`), dengan kepadatan dither berbasis data: **Candle Body** (`theme.asciiCandles`) & **CVD / Volume Delta Histogram** (`DeltaAsciiPaneRenderer`) merespons bobot volume/delta relatif, **Auto Volume Profile** (`volume`, `delta`, `bid_ask`, `volume_delta_side`) memakai gradasi Bayer dither + kepadatan VA/HVN/LVN + kontinuitas melintasi split Buy/Sell, **FRVP / AVP** (`vpAsciiRender`) membedakan kontras VA vs luar VA, **Stacked Imbalance Zones** memakai dither fade memanjang, **Liquidity Heatmap** memakai strip horizontal Ordered Dither per price bin, serta **Big Trades** (`circle` & `square`), **Absorption** (`diamond`), dan **Delta Divergence & Exhaustion** (`drawDotMatrixTriangle`) memakai dither radial/directional, lengkap dengan kontrol `AsciiDitherMode` (`"off" | "bayer4" | "bayer8"`, default `"bayer8"`), `asciiDitherDensity` (default `100`, `30%–150%`), `asciiDither` per indikator (default `true`), helper `resolveCanvasDither()` di `FootprintPrimitive.ts`, serta UI **Bayer Dither Matrix**, **Dot-Matrix Dither Density**, dan sub-toggle **Ordered dither fade** di `SettingsModal.tsx` & `IndicatorSettingsModal.tsx`.

- **CVD Line Overlay & Delta Divergence / Exhaustion:**
  - **CVD Line Overlay (Sub-Pane Volume Delta):** Layer `LineSeries` (`priceScaleId: "cvd-overlay"`) di sub-pane Volume Delta dengan skala independen, toggle `Show Delta Bars` / `Show CVD Line`, warna kustom, serta opsi `Reset CVD per Session (UTC)` dengan sinkronisasi real-time, rollover, dan backfill (`cvdTrackerRef`).

  - **Delta Divergence & Exhaustion (`delta_exhaustion`):** Indikator terpisah di main chart (`ALL_INDICATOR_CATALOG`) dengan `getDeltaExhaustionEvents()` di `CandleAggregator.ts` berbasis `baseTick` untuk mendeteksi Delta Divergence di swing high/low lokal dan Aggressive Exhaustion di ujung wick, lengkap dengan marker segitiga reguler & dot-matrix ASCII, tag label (`DIV` / `EXH` / `DIV+EXH`), hover tooltip interaktif di `FootprintPrimitive.ts`, serta blok UI konfigurasi lengkap (`DEFAULT_DELTA_EXHAUSTION_SETTINGS`) di `IndicatorSettingsModal.tsx`.

- **PWA Standalone, Fullscreen & Responsive Mobile Layout:**
  - **PWA Standalone & Custom Favicon:** Konfigurasi `public/manifest.webmanifest` (`standalone`), service worker network-first (`public/sw.js`) khusus same-origin shell, meta tags iOS/Android di `index.html`, generator ikon (`scripts/generate-pwa-icons.mjs`), serta `public/favicon.svg` kustom yang sinkron dengan ikon PWA (tanpa aset template bawaan Vite).

  - **Fullscreen Toggle:** Tombol toggle Fullscreen (`maximize`/`minimize`) di `Header.tsx` dengan listener `fullscreenchange` / `webkitfullscreenchange`.

  - **Responsive Mobile Layout (`< md`):** Root height `100dvh` & `@utility no-scrollbar` di `src/index.css`, header compact dengan dropdown `fixed` anti-clip di `Header.tsx`, toolbar drawing collapsible dengan floating toggle di `LeftDrawingToolbar.tsx`, serta bottom-split panel `DOM` & `T&S` (`h-[42dvh] border-t`) di `OrderflowSidebar.tsx` dan `App.tsx`.

- **Upgraded Snapshot & Rectangle 50% Midline:**
  - **Snapshot (`Chart Only` & `Full Workspace`):** Popover menu di `Header.tsx` untuk memilih `Chart Only` vs `Full Workspace` (komposit penuh Header, Toolbar, Chart + badge sumbu harga + Price Alerts, DOM, T&S, Footer) dengan aksi `Save .png` maupun `Copy to Clipboard` (`ClipboardItem` + fallback download).

  - **Rectangle 50% Equilibrium Midline:** Opsi `showMidline` pada `DrawingObject` (`DrawingPrimitive.ts`) yang menggambar garis putus-putus horizontal 50%, disertai checkbox `Show Midline (50%)` di `DrawingSettingsModal.tsx` dan tombol toggle cepat `50%` di `FloatingDrawingBar.tsx`.

## 6. Architectural Notes

### Aturan Kerja & Edit File

- **Cek `CONTEXT.md` Sebelum Edit File:** Bila mau edit suatu file, cek `CONTEXT.md` terlebih dahulu dan cukup sebutkan nama file serta fungsinya.

### Catatan Desain

- **Unfinished Auction (AU) Di-drop:** Untuk market crypto (`BTCUSDT`) dan gold (`XAUUSDT`) di Binance, tick rapat dan order ritel membuat UA menghasilkan terlalu banyak noise dibanding CME futures (`ES`/`NQ`).

- **Absorption vs Footprint Tick:** `CandleAggregator` menyimpan `candle.levels` pada resolusi `baseTick` halus (`getSymbolBaseTick(symbol)`) sehingga sensitivitas `getAbsorptionEvents()` independen dari `tickSize` Footprint, sementara `FootprintPrimitive` melakukan merge ke `effectiveStep` saat render.

## 7. Pending TODOs

- [x] **Priority 1 — Minimalist Wall-Only Liquidity Heatmap + Pulled Wall Marker**
  - [x] **2A — Kontrak Tipe & Deep Orderbook Wall Engine:** Definisi type indikator di `src/types/market.ts` + pengambilan kedalaman orderbook jauh di atas/bawah harga berjalan di `src/core/BinanceStream.ts` (`startDeepDepthPoller` -> `onDeepDepth`), binning harga, buffer histori ketebalan wall, dan deteksi _pulled liquidity_ di `src/core/LiquidityHeatmapTracker.ts`.
  - [x] **2B — Store & Canvas Renderer:** Daftarkan indikator di `src/store/useTerminalStore.ts` + render di `src/plugins/FootprintPrimitive.ts` sebagai strip tipis horizontal 1 price-bin menggunakan warna `uiBidColor`/`uiAskColor` (dengan fallback default) dan opacity / dot-matrix Ordered Dither (`src/utils/asciiCanvas.ts`), tag nominal wall aktif, dan penanda putus/`x` untuk _pulled wall_.
  - [x] **2C — Integrasi Chart & Settings UI:** Sambungkan stream data & `LiquidityHeatmapTracker` ke primitive di `src/components/ChartContainer.tsx` + tambah tab pengaturan `Liquidity Heatmap` di `src/components/IndicatorSettingsModal.tsx`.

- [ ] **[SKIPPED] Priority 2 — Header Telemetry Pill: Funding Rate & Perp-Spot Basis**
  - [ ] _(Skipped)_ **Step 2A — Kontrak Tipe & Stream `@markPrice@1s`:**
    - `src/types/market.ts`: Menambah kontrak data telemetri (`MarkPriceTelemetry`: `markPrice`, `indexPrice`, `fundingRate`, `nextFundingTime`, `basisPct`).
    - `src/core/BinanceStream.ts`: Subscribe WebSocket `<symbol>@markPrice@1s` lengkap dengan auto-reconnect, visibility recovery, dan cleanup di `disconnect()`.
  - [ ] _(Skipped)_ **Step 2B — State Wiring & UI Pill di Header:**
    - `src/components/ChartContainer.tsx` & `src/App.tsx` (atau `useTerminalStore.ts`): Menyambungkan callback telemetri dari `BinanceStream` ke `Header`.
    - `src/components/Header.tsx`: Menampilkan pill ringkas Funding Rate & Perp-Spot Basis dengan 3 status otomatis (`Normal`, `Elevated`, `Warning`) serta tooltip deskriptif singkat mengenai kondisi _crowded positioning_ atau potensi _trap/squeeze_.

- [ ] **Priority 3 — Paper Trading / Sim Execution (MT5 Ticket-Based + Anti-Clutter)**
  - [ ] Model _ticket-based_ ala MT5 (mendukung _layering_: tiap entry punya garis harga & SL/TP independen, tidak dilebur jadi satu harga rata-rata) dengan eksekusi `Buy/Sell Market` cepat maupun klik langsung di baris DOM (`src/components/OrderflowSidebar.tsx`) untuk pasang `Limit`/`Stop`.
  - [ ] Tampilkan garis entry tiap layer + opsi garis _Total Break-Even_, sementara garis SL/TP penuh hanya muncul untuk ticket yang sedang dipilih/di-hover, lengkap dengan tombol `Close 50%`, `BE`, simulasi fee Maker/Taker, saldo virtual, dan trade log lokal.

- [ ] **Priority 4 — 2-Pane Split View (Synced Crosshair)**
  - [ ] Layout split kiri-kanan `[1 | 2]` dengan divider `1px` resizable untuk analisa multi-timeframe atau korelasi antar pair, dengan daftar indikator independen per pane.
  - [ ] Deduplikasi stream & cache IndexedDB di `src/core/BinanceStream.ts` saat kedua pane membuka simbol yang sama, sinkronisasi fokus pane aktif ke `Header`, `LeftDrawingToolbar`, dan `OrderflowSidebar`, HUD mini per pane, `Synced Crosshair`, serta toggle opsional `Sync Scroll`.

- [ ] **Priority 5 — Global Liquidation Cascade & Whale Impulse Scanner**
  - [ ] Manfaatkan stream global `!forceOrder@arr` dan tambah `!miniTicker@arr` di `src/core/BinanceStream.ts` untuk mendeteksi _liquidation cascade_ (akumulasi likuidasi dalam jendela 15–30 detik di atas threshold USD) serta lonjakan harga/volume mendadak pada pair likuid (dengan filter minimal 24h volume agar bebas noise koin receh).
  - [ ] Tambahkan sebagai tab di `src/components/OrderflowSidebar.tsx` (plus badge indikator di `Header.tsx`) dengan _one-click jump_ ke pane aktif atau Pane 2 saat Split View aktif.
