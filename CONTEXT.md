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
   - Mengagregasi tick `AggTrade` menjadi `FootprintCandle` berdasarkan `timeframe` dan `tickSize`, termasuk roll-over bucket tepat waktu (`ensureCurrentBucket`), rekonstruksi level harga candle dari `vp_minute_buckets` (`applyVpBucketsToCandle`), dan sinkronisasi `notable_trades` per candle (`syncCachedOrderflowIntoCandles`) agar `getBigTrades()` dan `getAbsorptionEvents()` tetap membaca data orderflow asli setelah reload.

   - `vpAnalytics.ts` memisahkan kalkulasi Session VWAP (`calculateSessionVwap`), deteksi HVN/LVN dengan 3-bin smoothing + prominence threshold (`detectVolumeNodes`), dan helper level touch (`findLevelTouchCandleIdx`).

   - Menggunakan `dataRevision` (integer counter) untuk memicu redraw canvas secara efisien tanpa React re-render.

3. **Canvas Rendering (`src/plugins/FootprintPrimitive.ts` & `src/plugins/DrawingPrimitive.ts`)**
   - `FootprintPrimitive` mengimplementasikan `ISeriesPrimitive<Time>` (`paneViews` + `priceAxisViews`) untuk menggambar Footprint Cluster, Stacked Imbalance Zones, Big Trades, Absorption (Buyer/Seller & Bullish/Bearish, score label canvas, base asset tooltip), Liquidations, Auto Volume Profile (mirror axis di `xStart`, `anchorActiveRight`, Session VWAP, HVN/LVN highlight, `outsideVaOpacity`, `net_delta` colorMode, filter `!isSynthetic` untuk Delta, badge price-axis untuk sesi berjalan), Auto VWAP, dan Bid/Ask lines.

   - `FootprintTablePrimitive` menggambar tabel statistik di pane bawah.

   - `DrawingPrimitive` menangani drawing tools interaktif (Trendline, Fib, Position, FRVP, AVP, AVWAP) dengan cache kalkulasi profil VP berbasis `getVpDataRevision(symbol)` (`getCachedVolumeProfileRange`) dan area `hitTestDrawing` penuh pada `frvp`.

4. **React Orchestration & UI (`src/components/`)**
   - `ChartContainer.tsx`: Menginisialisasi chart, menghubungkan `BinanceStream` ke `CandleAggregator` dan `FootprintPrimitive`, mengelola sub-pane series (Volume Delta, Open Interest), lazy-load histori klines saat scroll kiri, countdown tersinkronisasi server, tombol Jump to Latest (`>>`), Quick Ruler (`Shift + Drag` / Middle-Click Drag), double-click scale reset, shortcut drawing (`Ctrl+Z`, `Ctrl+Y`/`Ctrl+Shift+Z`, `Ctrl+D`), penempatan & drag level Price Alert dengan sinkronisasi posisi vertikal DOM transform 60fps di `syncAxisBadgesDom` serta pengecekan crossing harga live di `onTrade` dengan audio beep (`alertAudio.ts`) dan toast notifikasi, export snapshot `.png` beresolusi DPR penuh (`snapshotTrigger`), serta menyinkronkan settings dari Zustand store.

   - `OrderflowSidebar.tsx`: Merender L2 Order Book (DOM) dan Live Tape (Time & Sales) secara throttled dari `latestDepthRef` dan `aggregatorRef`, mendukung mode full-height tunggal atau side-by-side (`flex-row`) saat keduanya aktif, 20 level full-height tanpa celah kosong, serta DOM Wall highlight berbasis threshold USD per pair.

   - `useTerminalStore.ts`: Menyimpan state terminal, layout panel (`showDomPanel`, `showTapePanel`, `tapeOnlyBigTrades`, `domVolumeThresholdBySymbol`), filter per-simbol (`bigTradesBySymbol`, `tickSizeBySymbol`), daftar `indicators: IndicatorInstance[]`, `ALL_INDICATOR_CATALOG`, preset indikator (`getBuiltInIndicatorPresets` & `tsh-chart-indicator-presets-v1`), `snapshotTrigger`, theme, drawings beserta undo/redo stack & clone (`drawingHistoryBySymbol`), serta `priceAlertsBySymbol`.

   - `IndicatorSettingsModal.tsx` & `DrawingSettingsModal.tsx`: UI konfigurasi per-instance indikator dan drawing (memakai `<NumericInput/>` agar input angka bisa dihapus sampai kosong sebelum di-commit).

## 3. Key Files

| File                                        | Responsibility                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | ---------------------------------------------------------------------------- |
| `src/types/market.ts`                       | Seluruh kontrak TypeScript (`IndicatorId`, `IndicatorInstance`, `IndicatorPreset`, `FootprintCandle`, `OrderBookSnapshot`, `DrawingObject`, `PriceAlert`, settings & event types)                                                                                                                                                                              |
| `src/store/useTerminalStore.ts`             | Zustand store, `ALL_INDICATOR_CATALOG`, default settings, persistence `localStorage` (`tsh-chart-layout-v1`, `tsh-chart-dom-threshold-v1`, `tsh-chart-bigtrades-map-v1`, `tsh-chart-alerts-v1`, `tsh-chart-indicator-presets-v1`, dll.), `snapshotTrigger` + `requestChartSnapshot()`, CRUD indikator & preset, drawing (+ undo/redo/clone), & price alerts    |
| `src/utils/alertAudio.ts`                   | Utilitas Web Audio API (`playPriceAlertBeep`) untuk menghasilkan chime 2-nada tanpa file audio eksternal                                                                                                                                                                                                                                                       |
| `src/core/BinanceStream.ts`                 | REST backfill, lazy-load older klines, server clock offset, WS `@aggTrade`, `@depth20@100ms` & `!forceOrder@arr`, OI hist/poller, IndexedDB v3 (`notable_trades`, `vp_minute_buckets`, `liquidations`), `getIndependentVpBins()`                                                                                                                               |
| `src/core/CandleAggregator.ts`              | Tick-to-candle, `ensureCurrentBucket()`, `FootprintCell` binning, `applyVpBucketsToCandle()`, `syncCachedOrderflowIntoCandles()`, `getBigTrades()`, `getAbsorptionEvents()`, OI & Liquidations aggregation/cache                                                                                                                                               |
| `src/core/vpAnalytics.ts`                   | Kalkulasi Session VWAP (`calculateSessionVwap`), deteksi HVN/LVN (`detectVolumeNodes`), dan helper level touch (`findLevelTouchCandleIdx`)                                                                                                                                                                                                                     |
| `src/plugins/FootprintPrimitive.ts`         | Canvas renderer utama (Footprint, Big Trades, Absorption, Liquidations, Auto VP + `priceAxisViews`, Auto VWAP, Footprint Table)                                                                                                                                                                                                                                |
| `src/plugins/DrawingPrimitive.ts`           | Canvas renderer untuk drawing tools, FRVP (dengan cache `getCachedVolumeProfileRange` & `hitTestDrawing` penuh), AVP, AVWAP                                                                                                                                                                                                                                    |
| `src/components/Header.tsx`                 | Topbar terminal: symbol search, timeframe bar, dropdown indikator (+ section Templates preset), status koneksi, tombol kamera Take Chart Snapshot (`.png`), settings, dan tombol toggle independen `DOM` & `T&S`                                                                                                                                               |
| `src/components/LeftDrawingToolbar.tsx`     | Toolbar drawing kiri (11 tools, Add Price Alert `BellPlus`, Undo/Redo, Magnet, Stay in Mode, Lock, Hide, Clear)                                                                                                                                                                                                                                                |
| `src/components/FloatingDrawingBar.tsx`     | Floating toolbar saat drawing dipilih (style/warna/VP mode, Clone `Ctrl+D`, Settings, Lock, Delete)                                                                                                                                                                                                                                                            |
| `src/components/NumericInput.tsx`           | Komponen input numerik berbasis `type="text"` yang membolehkan penghapusan nilai sampai kosong sebelum di-commit (`allowEmpty` & `onClear`)                                                                                                                                                                                                                    |
| `src/components/DrawingSettingsModal.tsx`   | Modal konfigurasi style & koordinat drawing (menggunakan `<NumericInput/>`)                                                                                                                                                                                                                                                                                    |
| `src/components/ChartContainer.tsx`         | Lifecycle chart, stream bindings, lazy scroll-left loader, Jump to Latest (`>>`), Quick Ruler, double-click scale reset, shortcut drawing, Price Alert placement/drag/DOM-sync 60fps/crossing check, snapshot `.png` export (gabungan canvas + overlay + alert + stamp), countdown roll-over, sub-pane OI/Delta, `visible*` indicator memo & sync ke primitive |
| `src/components/IndicatorSettingsModal.tsx` | Modal konfigurasi parameter & visual setiap indikator                                                                                                                                                                                                                                                                                                          |
| `src/components/SettingsModal.tsx`          | Pengaturan tampilan chart, warna candle, skala, dan tema terminal                                                                                                                                                                                                                                                                                              |
| `src/components/SymbolSearchModal.tsx`      | Pencarian dan perpindahan pair Binance Futures                                                                                                                                                                                                                                                                                                                 |
| `src/components/TvColorPicker.tsx`          | Color picker gaya Figma/TradingView dengan opacity & preset palette                                                                                                                                                                                                                                                                                            |
| `src/components/OrderflowSidebar.tsx`       | Panel kanan: L2 DOM ladder (20 level full-height dengan `Wall ≥ $...` threshold highlight) & Live Tape (Time & Sales, state `Big Only` dari store) dalam mode tunggal atau side-by-side (`flex-row`)                                                                                                                                                           |
| `src/App.tsx`                               | Layout utama terminal, koordinasi visibilitas `<OrderflowSidebar />` (`showDomPanel                                                                                                                                                                                                                                                                            |     | showTapePanel`), serta `handleSidebarResizeDown` per panel saat side-by-side |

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
  - **Footprint & Footprint Table:** Cluster `Sell x Buy` per price bin, POC candle, `3:1` Diagonal Imbalance & Stacked Imbalance Zones, plus tabel statistik di sub-pane bawah.

  - **Absorption Detector (`absorption`):** Deteksi Buyer/Seller & Bullish/Bearish absorption di zona ekstrem candle dengan score label canvas, rejection zone (`zoneBars`), dan hover tooltip detail volume base asset.

  - **Big Trades (`big_trades`):** Filter volume/USD per simbol (`bigTradesBySymbol`), bubble/bar overlay di canvas.

  - **Auto Volume Profile (`auto_vp`) & Auto VWAP (`auto_vwap`):** Split Buy/Sell & `net_delta` mode, Session VWAP + SD bands, HVN/LVN highlight, `anchorActiveRight`, `outsideVaOpacity`, dan badge price-axis sesi berjalan.

  - **Volume Delta / CVD, Open Interest & Liquidations:** Sub-pane Volume Delta/CVD, histori & live poller Open Interest (`open_interest` / OI Delta), dan marker likuidasi (`liquidations`).

- **Interactive Drawing Suite & Price Alerts:**
  - 11+ drawing tools (Trendline, Ray, Horizontal Line, Channel, Fib, Long/Short Position, FRVP, AVP, AVWAP) dengan cache kalkulasi VP (`getCachedVolumeProfileRange`), `FloatingDrawingBar`, `DrawingSettingsModal` (`<NumericInput/>`), `TvColorPicker`, Magnet, Stay in Mode, Lock, dan Hide.

  - Per-symbol Undo/Redo (`Ctrl+Z`, `Ctrl+Y`/`Ctrl+Shift+Z`) dan Clone (`Ctrl+D`).

  - **Price Alerts:** Penempatan & drag level langsung di chart dengan sinkronisasi DOM transform 60fps (`syncAxisBadgesDom`), persistence per simbol (`tsh-chart-alerts-v1`), crossing detection di `onTrade`, toast notifikasi, dan chime 2-nada via Web Audio API (`alertAudio.ts`).

- **Navigation, Orderflow Sidebar & Workspace:**
  - **Navigasi Chart:** Tombol Jump to Latest (`>>`), Quick Ruler (`Shift + Drag` / Middle-Click Drag), dan Double-Click Scale Reset (Price Scale & Time Scale).

  - **Split Sidebar (`DOM` & `T&S`):** Toggle independen `DOM` dan `T&S` (bisa tunggal atau side-by-side dengan resize per panel), L2 DOM 20 level full-height dengan `Wall ≥ $...` threshold highlight per pair, dan Live Tape dengan filter `Big Only`.

  - **Workspace Tools:** Export **Chart Snapshot (`.png`)** beresolusi DPR penuh (gabungan canvas chart, orderflow, Price Alert, dan stamp pair/timeframe) serta **Indicator Presets / Templates** (3 preset bawaan + save/delete preset kustom dengan preservasi `tickSize` per simbol).

## 6. Architectural Notes & Next TODOs

### Aturan Kerja & Edit File

- **Cek `CONTEXT.md` Sebelum Edit File:** Bila mau edit suatu file, cek `CONTEXT.md` terlebih dahulu dan cukup sebutkan nama file serta fungsinya.

### Catatan Desain

- **Unfinished Auction (AU) Di-drop:** Untuk market crypto (`BTCUSDT`) dan gold (`XAUUSDT`) di Binance, tick rapat dan order ritel membuat UA menghasilkan terlalu banyak noise dibanding CME futures (`ES`/`NQ`).

- **Absorption vs Footprint Tick:** `CandleAggregator` mem-binning `candle.levels` menggunakan `tickSize` Footprint sehingga menaikkan `tickSize` Footprint ikut mengurangi sensitivitas `getAbsorptionEvents()`. Jika ingin sensitivitas independen ke depan, `candle.levels` bisa disimpan di base tick halus sementara Footprint melakukan merge saat render.

### Next TODOs (Roadmap 4 Batch — UI/UX & Core Polish Overhaul)

#### Batch 1 — Design System, Obsidian Dark / Paper Light Theme, & Toggleable ASCII Icons

- Rombak sistem tema di `src/index.css`, `src/types/market.ts`, `src/store/useTerminalStore.ts`, dan `src/components/SettingsModal.tsx`: hapus 3 workspace preset lama, ganti jadi **Obsidian Dark** (`#09090B` + aksen putih `#F4F4F5`) dan **Paper Light** (`#F5F5F3` + aksen hitam `#111113`) dengan token kontras bertingkat supaya item kecil dan border hairline tidak menyatu dengan background.

- Buat komponen custom dot-matrix/ASCII SVG icons (`src/components/AsciiIcons.tsx`) dengan global toggle `asciiUiEnabled` di `SettingsModal.tsx` (fallback ke ikon Lucide standar saat off).

- Audit `<NumericInput/>` dan seluruh input angka di `SettingsModal.tsx` agar bisa dihapus sampai kosong/`0` serta memblokir karakter non-angka secara diam-diam tanpa alert.

#### Batch 2 — Borderless Layout, Unified Controls, Sidebar Matrix, & Fix Price Axis Label

- Ubah `src/components/Header.tsx` dan `src/components/LeftDrawingToolbar.tsx` menjadi borderless dengan pemisah garis hairline `1px` tunggal (`divide-x` / `divide-y`), seragamkan hover/active state tombol, dan hapus warna mencolok pada tombol crosshair `+`, timeframe pill, `DOM`, `T&S`, dan `Big Only`.

- Hilangkan double-border antar-panel di `src/App.tsx` dan `src/components/OrderflowSidebar.tsx`.

- Tambah opsi segmented ASCII meteran Bid/Ask (`[■■■■□□]`) di `OrderflowSidebar.tsx` mengikuti toggle `asciiUiEnabled`.

- Perbaiki offset horizontal label harga live + countdown di sumbu kanan (`src/components/ChartContainer.tsx` / `src/plugins/FootprintPrimitive.ts`) agar sejajar di dalam kolom price axis.

#### Batch 3 — Minimalist Indicator Modals & Drawing Tool Templates

- Hapus chip angka cepat pada Big Trades (`25`, `50`, `100`, `120`, `150`, `200`) dan preset tick kaku pada Footprint di `src/components/IndicatorSettingsModal.tsx`, sisakan `<NumericInput/>`.

- Kosongkan `getBuiltInIndicatorPresets()` di `src/store/useTerminalStore.ts` agar daftar template indikator murni susunan user.

- Tambah CRUD template style per `DrawingType` (simpan, muat, hapus preset drawing) di `src/store/useTerminalStore.ts`, `src/components/FloatingDrawingBar.tsx`, dan `src/components/DrawingSettingsModal.tsx`.

#### Batch 4 — Toggleable ASCII Canvas Renderer & Decouple Base Tick Engine

- Tambah opsi mode render `ascii` / dot-matrix (on/off per indikator) di `src/plugins/FootprintPrimitive.ts`, `src/plugins/DrawingPrimitive.ts`, `src/components/ChartContainer.tsx`, dan `src/components/IndicatorSettingsModal.tsx` untuk: Volume Profile bar (volume & delta), CVD histogram, Big Trades bubbles, Absorption diamond markers, dan Candle body.

- Pisahkan resolusi `candle.levels` di `src/core/CandleAggregator.ts` (base tick halus) dari row grouping `tickSize` saat render Footprint di `src/plugins/FootprintPrimitive.ts` agar sensitivitas `Absorption` independen dari tick Footprint.
