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

1. **Data Ingestion (`src/core/BinanceStream.ts`)**
   - Membuka WebSocket `<symbol>@aggTrade`, `<symbol>@depth20@100ms`, dan `!forceOrder@arr` dengan auto-reconnect, visibility recovery, sinkronisasi clock offset server Binance (`getServerNowMs`), serta flush buffer otomatis per 1 detik dan pada event `pagehide` / `beforeunload`.

   - Melakukan backfill historis via REST (`/fapi/v1/klines`, `/fapi/v1/aggTrades`, `/futures/data/openInterestHist`, `/fapi/v1/openInterest`), lazy-load candle lebih lama saat scroll kiri (`loadOlderKlines`), dan menyimpan cache ke IndexedDB (`tsh_orderflow_db_v2` v3).

   - Menyediakan **Independent VP Store** (`vp_minute_buckets` per menit + fallback 1m kline bertanda `isSynthetic`) dan cache notable trades yang diakses via `getIndependentVpBins()`, `getSymbolVpBuckets()`, `getSymbolNotableTrades()`, `getVpDataRevision()`, dan `subscribeVpRevision()`.

2. **Aggregation Engine (`src/core/CandleAggregator.ts` & `src/core/vpAnalytics.ts`)**
   - Mengagregasi tick `AggTrade` menjadi `FootprintCandle` berdasarkan `timeframe` dan `baseTick` (`getSymbolBaseTick(symbol)`), termasuk roll-over bucket tepat waktu (`ensureCurrentBucket`), rekonstruksi level harga candle dari `vp_minute_buckets` (`applyVpBucketsToCandle`), dan sinkronisasi `notable_trades` per candle (`syncCachedOrderflowIntoCandles`) agar `getBigTrades()` dan `getAbsorptionEvents()` tetap membaca data orderflow asli pada resolusi base tick halus setelah reload.

   - `vpAnalytics.ts` memisahkan kalkulasi Session VWAP (`calculateSessionVwap`), deteksi HVN/LVN dengan 3-bin smoothing + prominence threshold (`detectVolumeNodes`), dan helper level touch (`findLevelTouchCandleIdx`).

   - Menggunakan `dataRevision` (integer counter) untuk memicu redraw canvas secara efisien tanpa React re-render.

3. **Canvas Rendering (`src/plugins/FootprintPrimitive.ts` & `src/plugins/DrawingPrimitive.ts`)**
   - `FootprintPrimitive` mengimplementasikan `ISeriesPrimitive<Time>` (`paneViews` + `priceAxisViews`) untuk menggambar Footprint Cluster (`buildMergedCells` dari `baseTick` ke `effectiveStep`), Stacked Imbalance Zones, Big Trades, Absorption (Buyer/Seller & Bullish/Bearish, score label canvas, base asset tooltip), Liquidations, Auto Volume Profile (mirror axis di `xStart`, `anchorActiveRight`, Session VWAP, HVN/LVN highlight, `outsideVaOpacity`, `net_delta` colorMode, filter `!isSynthetic` untuk Delta, badge price-axis untuk sesi berjalan), Auto VWAP, dan Bid/Ask lines.

   - `FootprintTablePrimitive` menggambar tabel statistik di pane bawah.

   - `DrawingPrimitive` menangani drawing tools interaktif (Trendline, Fib, Position, FRVP, AVP, AVWAP) dengan cache kalkulasi profil VP berbasis `getVpDataRevision(symbol)` (`getCachedVolumeProfileRange`) dan area `hitTestDrawing` penuh pada `frvp`.

4. **React Orchestration & UI (`src/components/`)**
   - `ChartContainer.tsx`: Menginisialisasi chart, menghubungkan `BinanceStream` ke `CandleAggregator` dan `FootprintPrimitive`, mengelola sub-pane series (Volume Delta, Open Interest), lazy-load histori klines saat scroll kiri, countdown tersinkronisasi server, tombol Jump to Latest (`>>`), Quick Ruler (`Shift + Drag` / Middle-Click Drag), double-click scale reset, shortcut drawing (`Ctrl+Z`, `Ctrl+Y`/`Ctrl+Shift+Z`, `Ctrl+D`), penempatan & drag level Price Alert dengan sinkronisasi posisi vertikal DOM transform 60fps di `syncAxisBadgesDom` serta pengecekan crossing harga live di `onTrade` dengan audio beep (`alertAudio.ts`) dan toast notifikasi, export snapshot `.png` beresolusi DPR penuh (`snapshotTrigger`), serta menyinkronkan settings dari Zustand store.

   - `OrderflowSidebar.tsx`: Merender L2 Order Book (DOM) dan Live Tape (Time & Sales) secara throttled dari `latestDepthRef` dan `aggregatorRef`, mendukung mode full-height tunggal atau side-by-side (`flex-row`) saat keduanya aktif, 20 level full-height tanpa celah kosong, serta DOM Wall highlight berbasis threshold USD per pair.

   - `useTerminalStore.ts`: Menyimpan state terminal, layout panel (`showDomPanel`, `showTapePanel`, `tapeOnlyBigTrades`, `domVolumeThresholdBySymbol`), filter per-simbol (`bigTradesBySymbol`, `tickSizeBySymbol`), daftar `indicators: IndicatorInstance[]`, `ALL_INDICATOR_CATALOG`, preset indikator (`getBuiltInIndicatorPresets` & `tsh-chart-indicator-presets-v1`), preset drawing (`drawingPresets` & `tsh-chart-drawing-presets-v1`), `snapshotTrigger`, theme, drawings beserta undo/redo stack & clone (`drawingHistoryBySymbol`), serta `priceAlertsBySymbol`.

   - `IndicatorSettingsModal.tsx` & `DrawingSettingsModal.tsx`: UI konfigurasi per-instance indikator dan drawing (memakai `<NumericInput/>` agar input angka bisa dihapus sampai kosong sebelum di-commit).

## 3. Key Files

| File                                        | Responsibility                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/types/market.ts`                       | Seluruh kontrak TypeScript (`IndicatorId`, `IndicatorInstance`, `IndicatorPreset`, `FootprintCandle`, `OrderBookSnapshot`, `DrawingType`, `DrawingStyleValues`, `DrawingStylePreset`, `DrawingObject`, `PriceAlert`, settings & event types)                                                                                                                                                                                            |
| `src/store/useTerminalStore.ts`             | Zustand store, `ALL_INDICATOR_CATALOG`, default settings, persistence `localStorage` (`tsh-chart-layout-v1`, `tsh-chart-dom-threshold-v1`, `tsh-chart-bigtrades-map-v1`, `tsh-chart-alerts-v1`, `tsh-chart-indicator-presets-v1`, `tsh-chart-drawing-presets-v1`, dll.), `snapshotTrigger` + `requestChartSnapshot()`, CRUD indikator, preset indikator, drawing (+ undo/redo/clone & template style per `DrawingType`), & price alerts |
| `src/utils/alertAudio.ts`                   | Utilitas Web Audio API (`playPriceAlertBeep`) untuk menghasilkan chime 2-nada tanpa file audio eksternal                                                                                                                                                                                                                                                                                                                                |
| `src/utils/asciiCanvas.ts`                  | Utilitas rendering dot-matrix / ASCII berbasis grid piksel presisi DPR (`drawDotMatrixHorizontalBar`, `drawDotMatrixVerticalBar`, `drawDotMatrixCircle`, `drawDotMatrixSquare`, `drawDotMatrixDiamond`)                                                                                                                                                                                                                                 |
| `src/core/BinanceStream.ts`                 | REST backfill, lazy-load older klines, server clock offset, WS `@aggTrade`, `@depth20@100ms` & `!forceOrder@arr`, OI hist/poller, IndexedDB v3 (`notable_trades`, `vp_minute_buckets`, `liquidations`), `getIndependentVpBins()`                                                                                                                                                                                                        |
| `src/core/CandleAggregator.ts`              | Tick-to-candle pada resolusi `baseTick` (`getSymbolBaseTick(symbol)`), `ensureCurrentBucket()`, `FootprintCell` binning, `applyVpBucketsToCandle()`, `syncCachedOrderflowIntoCandles()`, `getBigTrades()`, `getAbsorptionEvents()`, OI & Liquidations aggregation/cache                                                                                                                                                                 |
| `src/core/vpAnalytics.ts`                   | Kalkulasi Session VWAP (`calculateSessionVwap`), deteksi HVN/LVN (`detectVolumeNodes`), dan helper level touch (`findLevelTouchCandleIdx`)                                                                                                                                                                                                                                                                                              |
| `src/plugins/FootprintPrimitive.ts`         | Canvas renderer utama (Footprint `buildMergedCells` dari `baseTick` ke `effectiveStep`, Big Trades, Absorption, Liquidations, Auto VP + `priceAxisViews`, Auto VWAP, Footprint Table)                                                                                                                                                                                                                                                   |
| `src/plugins/DrawingPrimitive.ts`           | Canvas renderer untuk drawing tools, FRVP (dengan cache `getCachedVolumeProfileRange` & `hitTestDrawing` penuh), AVP, AVWAP                                                                                                                                                                                                                                                                                                             |
| `src/components/Header.tsx`                 | Topbar terminal: symbol search, timeframe bar, dropdown indikator (+ section Templates preset), status koneksi, tombol kamera Take Chart Snapshot (`.png`), settings, dan tombol toggle independen `DOM` & `T&S`                                                                                                                                                                                                                        |
| `src/components/LeftDrawingToolbar.tsx`     | Toolbar drawing kiri (11 tools, Add Price Alert `BellPlus`, Undo/Redo, Magnet, Stay in Mode, Lock, Hide, Clear)                                                                                                                                                                                                                                                                                                                         |
| `src/components/FloatingDrawingBar.tsx`     | Floating toolbar saat drawing dipilih (style/warna/VP mode, popover `Templates` per `DrawingType`, Clone `Ctrl+D`, Settings, Lock, Delete)                                                                                                                                                                                                                                                                                              |
| `src/components/NumericInput.tsx`           | Komponen input numerik berbasis `type="text"` yang membolehkan penghapusan nilai sampai kosong sebelum di-commit (`allowEmpty` & `onClear`)                                                                                                                                                                                                                                                                                             |
| `src/components/DrawingSettingsModal.tsx`   | Modal konfigurasi style & koordinat drawing (menggunakan `<NumericInput/>` & dropdown `Templates` per `DrawingType`)                                                                                                                                                                                                                                                                                                                    |
| `src/components/ChartContainer.tsx`         | Lifecycle chart, stream bindings, lazy scroll-left loader, Jump to Latest (`>>`), Quick Ruler, double-click scale reset, shortcut drawing, Price Alert placement/drag/DOM-sync 60fps/crossing check, snapshot `.png` export (gabungan canvas + overlay + alert + stamp), countdown roll-over, sub-pane OI/Delta, `visible*` indicator memo & sync ke primitive                                                                          |
| `src/components/IndicatorSettingsModal.tsx` | Modal konfigurasi parameter & visual setiap indikator                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/components/SettingsModal.tsx`          | Pengaturan tampilan chart, warna candle, skala, dan tema terminal                                                                                                                                                                                                                                                                                                                                                                       |
| `src/components/SymbolSearchModal.tsx`      | Pencarian dan perpindahan pair Binance Futures                                                                                                                                                                                                                                                                                                                                                                                          |
| `src/components/TvColorPicker.tsx`          | Color picker gaya Figma/TradingView dengan opacity & preset palette                                                                                                                                                                                                                                                                                                                                                                     |
| `src/components/OrderflowSidebar.tsx`       | Panel kanan: L2 DOM ladder (20 level full-height dengan `Wall ≥ $...` threshold highlight) & Live Tape (Time & Sales, state `Big Only` dari store) dalam mode tunggal atau side-by-side (`flex-row`)                                                                                                                                                                                                                                    |
| `src/App.tsx`                               | Layout utama terminal, inisialisasi `CandleAggregator` dengan `symbol`, koordinasi visibilitas `<OrderflowSidebar />` (\`showDomPanel                                                                                                                                                                                                                                                                                                   |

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
  - **Decoupled Base Tick Engine:** `CandleAggregator` menyimpan `candle.levels` pada resolusi `baseTick` halus (`getSymbolBaseTick(symbol)`) sehingga sensitivitas Absorption independen dari `tickSize` Footprint, sementara `FootprintPrimitive` melakukan merge ke `effectiveStep` saat render (`buildMergedCells`).

  - **Footprint & Footprint Table:** Cluster `Sell x Buy` per price bin, POC candle, `3:1` Diagonal Imbalance & Stacked Imbalance Zones, plus tabel statistik di sub-pane bawah.

  - **Absorption Detector (`absorption`):** Deteksi Buyer/Seller & Bullish/Bearish absorption di zona ekstrem candle dengan score label canvas, rejection zone (`zoneBars`), dan hover tooltip detail volume base asset.

  - **Big Trades (`big_trades`):** Filter volume/USD per simbol (`bigTradesBySymbol`), bubble/bar overlay di canvas.

  - **Auto Volume Profile (`auto_vp`) & Auto VWAP (`auto_vwap`):** Split Buy/Sell, `bid_ask`, & `volume_delta_side` / `net_delta` mode, Session VWAP + SD bands, HVN/LVN highlight, `anchorActiveRight`, `outsideVaOpacity`, dan badge price-axis sesi berjalan.

  - **Volume Delta / CVD, Open Interest & Liquidations:** Sub-pane Volume Delta/CVD, histori & live poller Open Interest (`open_interest` / OI Delta), dan marker likuidasi (`liquidations`).

- **Interactive Drawing Suite & Price Alerts:**
  - 11+ drawing tools (Trendline, Ray, Horizontal Line, Channel, Fib, Long/Short Position, FRVP, AVP, AVWAP) dengan cache kalkulasi VP (`getCachedVolumeProfileRange`), `FloatingDrawingBar`, `DrawingSettingsModal` (`<NumericInput/>`), `TvColorPicker`, Magnet, Stay in Mode, Lock, dan Hide.

  - Per-symbol Undo/Redo (`Ctrl+Z`, `Ctrl+Y`/`Ctrl+Shift+Z`), Clone (`Ctrl+D`), serta **Drawing Style Templates** per `DrawingType` (`tsh-chart-drawing-presets-v1`) di `FloatingDrawingBar` dan `DrawingSettingsModal`.

  - **Price Alerts:** Penempatan & drag level langsung di chart dengan sinkronisasi DOM transform 60fps (`syncAxisBadgesDom`), persistence per simbol (`tsh-chart-alerts-v1`), crossing detection di `onTrade`, toast notifikasi, dan chime 2-nada via Web Audio API (`alertAudio.ts`).

- **Navigation, Orderflow Sidebar & Workspace:**
  - **Navigasi Chart:** Tombol Jump to Latest (`>>`), Quick Ruler (`Shift + Drag` / Middle-Click Drag), dan Double-Click Scale Reset (Price Scale & Time Scale).

  - **Split Sidebar (`DOM` & `T&S`):** Toggle independen `DOM` dan `T&S` (bisa tunggal atau side-by-side dengan resize hairline `1px`), L2 DOM 20 level full-height dengan `Wall ≥ $...` threshold highlight per pair, meteran Bid/Ask ASCII saat `asciiUiEnabled` aktif, dan Live Tape dengan filter `Big Only`.

  - **Workspace Tools:** Export **Chart Snapshot (`.png`)** beresolusi DPR penuh (gabungan canvas chart, orderflow, Price Alert, dan stamp pair/timeframe) serta **Indicator Presets / Templates** (save/delete preset kustom dengan preservasi `tickSize` per simbol).

- **UI/UX Theme System & Toggleable ASCII / Dot-Matrix Renderer:**
  - **Obsidian Dark / Paper Light Theme:** Token CSS variables global (`--tsh-canvas` s/d `--tsh-accent-fg` di `src/index.css`) dengan layout borderless berpemisah hairline `1px`, modal indikator minimalis (`<NumericInput/>`), dan badge price-axis sejajar rata kanan.

  - **Toggleable ASCII UI Icons (`asciiUiEnabled`):** 30 glyph UI (`<TerminalIcon/>`) dan 11 glyph drawing tools (`<AsciiDrawingToolIcon/>`) pada grid `24x24` di `src/components/AsciiIcons.tsx` dengan fallback `lucide-react`.

  - **Dot-Matrix / ASCII Canvas Renderer (`src/utils/asciiCanvas.ts`):** Render dot-matrix presisi DPR pada **Candle Body** (`theme.asciiCandles`), **CVD / Volume Delta Histogram** (`DeltaAsciiPrimitive`), **Auto Volume Profile** (`volume`, `delta`, `bid_ask`, `volume_delta_side`), **FRVP / AVP** (`vpAsciiRender`), **Big Trades** (`circle` & `square`), dan **Absorption** (`diamond`), lengkap dengan toggle di `SettingsModal.tsx` & `IndicatorSettingsModal.tsx`.

## 6. Architectural Notes

### Aturan Kerja & Edit File

- **Cek `CONTEXT.md` Sebelum Edit File:** Bila mau edit suatu file, cek `CONTEXT.md` terlebih dahulu dan cukup sebutkan nama file serta fungsinya.

### Catatan Desain

- **Unfinished Auction (AU) Di-drop:** Untuk market crypto (`BTCUSDT`) dan gold (`XAUUSDT`) di Binance, tick rapat dan order ritel membuat UA menghasilkan terlalu banyak noise dibanding CME futures (`ES`/`NQ`).

- **Absorption vs Footprint Tick:** `CandleAggregator` menyimpan `candle.levels` pada resolusi `baseTick` halus (`getSymbolBaseTick(symbol)`) sehingga sensitivitas `getAbsorptionEvents()` independen dari `tickSize` Footprint, sementara `FootprintPrimitive` melakukan merge ke `effectiveStep` saat render.

## 7. Pending TODOs

1. **Fix PWA Standalone**

   $$
   DONE
   $$
   - **File diubah:** `index.html` (tambah `<link rel="manifest">`, `theme-color` `#0D0D11`, `mobile-web-app-capable`, `apple-mobile-web-app-*`, `apple-touch-icon`, `viewport-fit=cover`, dan registrasi `/sw.js`).

   - **File baru:**
     - `public/manifest.webmanifest` (Web App Manifest `standalone`, `start_url: "/"`, icon `192x192`, `512x512`, `maskable`).

     - `public/sw.js` (service worker minimal network-first khusus same-origin shell tanpa menyentuh endpoint Binance).

     - `scripts/generate-pwa-icons.mjs` + `public/icon-192.png`, `public/icon-512.png`, `public/icon-maskable-512.png`.

2. **Toggle Fullscreen di Header**

   $$
   DONE
   $$
   - **File diubah:**
     - `src/components/AsciiIcons.tsx` — Menambah glyph dot-matrix `"maximize"` dan `"minimize"` pada `renderAsciiGlyph()` serta mapping `Maximize2` / `Minimize2` di `LUCIDE_MAP`.

     - `src/components/Header.tsx` — Menambah state `isFullscreen`, listener `fullscreenchange` / `webkitfullscreenchange`, handler `toggleFullscreen()`, dan tombol toggle Fullscreen di topbar kanan.

3. **Responsive Mobile Layout (Header, Toolbar & Drawer)**

   $$
   DONE
   $$
   - **File diubah:**
     - `src/index.css` — Menambah `@utility no-scrollbar` dan mengubah root height ke `100dvh`.

     - `src/components/Header.tsx` — Mode compact di `< md` (`whitespace-nowrap`, ringkas label brand & indikator, timeframe aktif tunggal di mobile) serta positioning `fixed` pada dropdown timeframe dan indikator agar tidak ter-clip.

     - `src/components/LeftDrawingToolbar.tsx` — Toolbar kiri collapsible di mobile (`< md`) dengan tombol toggle floating di pojok kiri bawah.

     - `src/components/OrderflowSidebar.tsx` — Menambah deteksi viewport `< 768px` (`isMobileViewport`) agar panel `DOM` & `T&S` tampil full-width (`h-[42dvh] border-t`) sebagai bottom split di mobile.

     - `src/App.tsx` — Mengubah `<main>` menjadi `flex-col md:flex-row`, menyembunyikan resize handle vertikal dan footer di `< md`.

4. ~~**Konfirmasi Pelemahan Buyer/Seller (CVD + Delta Divergence / Exhaustion)**~~ **[DONE]**

   Arsitektur dibagi dua jalur sesuai posisi di layar dan dieksekusi bertahap:
   - **Batch 04A — CVD Line Overlay (Sub-Pane Volume Delta)** **\[DONE\]**
     - **File diubah (Batch 04A):**
       - `src/types/market.ts` — Menambah `showHistogram`, `showCvdLine`, `cvdColor`, dan `cvdSessionReset` pada `DeltaSettings`.

       - `src/store/useTerminalStore.ts` — Menambah default values CVD pada `DEFAULT_DELTA_SETTINGS`.

       - `src/components/ChartContainer.tsx` — Menambah `buildCvdSeriesData()`, `cvdSeries` (`LineSeries`) dengan `priceScaleId: "cvd-overlay"` dan `scaleMargins` selaras dengan sub-pane `"delta"`, serta sinkronisasi real-time/rollover/backfill via `cvdTrackerRef`.

       - `src/components/IndicatorSettingsModal.tsx` — Menambah kontrol `Show Delta Bars`, `Show CVD Line`, `CVD Line Color`, dan `Reset CVD per Session (UTC)` pada tab Volume Delta.

   - ~~**Batch 04B — Delta Divergence & Exhaustion (Indikator Terpisah di Main Chart)**~~ **[DONE]**
     - **File diubah (Batch 04B):**
       - `src/types/market.ts` — Menambah `"delta_exhaustion"` ke `IndicatorId`, tipe `DeltaExhaustionSide`, `DeltaExhaustionKind`, `DeltaExhaustionEvent`, `DeltaExhaustionSettings`, dan field `deltaExhaustion` pada `IndicatorInstance`.

       - `src/store/useTerminalStore.ts` — Daftarkan `delta_exhaustion` di `ALL_INDICATOR_CATALOG`, `DEFAULT_DELTA_EXHAUSTION_SETTINGS`, serta handler format/create/update instance.

       - `src/core/CandleAggregator.ts` — Menambah `getDeltaExhaustionEvents()` dengan caching berbasis `dataRevision` untuk deteksi Delta Divergence di swing high/low lokal dan Aggressive Exhaustion di ujung wick pada resolusi `baseTick`.

       - `src/plugins/FootprintPrimitive.ts` — Menambah render marker segitiga reguler & dot-matrix ASCII (`drawDotMatrixTriangle`), tag label (`DIV` / `EXH` / `DIV+EXH`), serta hover tooltip interaktif.

       - `src/components/ChartContainer.tsx` & `src/components/IndicatorSettingsModal.tsx` — Menambah memo `visibleDeltaExhaustions` + sinkronisasi primitive dan panel pengaturan parameter/warna/ASCII render.

5. **Upgrade Fitur Snapshot (Full Workspace + Copy to Clipboard)**
   - Tambah pilihan mode capture pada `snapshotTrigger` (`Chart Only` vs `Full Workspace` termasuk Header dan panel DOM/T&S) serta opsi **Copy Image to Clipboard** selain download file `.png`.

6. **Polish Tool Rectangle (Garis Tengah 50% / Equilibrium)**
   - Tambah opsi toggle `Show Midline (50%)` di `DrawingSettingsModal.tsx` dan `DrawingPrimitive.ts` khusus untuk Rectangle tool agar praktis menandai titik tengah zona supply/demand.
