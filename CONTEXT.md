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
| :------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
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
| `src/App.tsx`                               | Layout utama terminal, inisialisasi `CandleAggregator` dengan `symbol`, koordinasi visibilitas `<OrderflowSidebar />` (`showDomPanel                                                                                                                                                                                                                                                                                                    |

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

  - **Workspace Tools:** Export **Chart Snapshot (`.png`)** beresolusi DPR penuh (gabungan canvas chart, orderflow, Price Alert, dan stamp pair/timeframe) serta **Indicator Presets / Templates** (save/delete preset kustom dengan preservasi `tickSize` per simbol) dan **Drawing Style Templates** per `DrawingType`.

## 6. Architectural Notes & Next TODOs

### Aturan Kerja & Edit File

- **Cek `CONTEXT.md` Sebelum Edit File:** Bila mau edit suatu file, cek `CONTEXT.md` terlebih dahulu dan cukup sebutkan nama file serta fungsinya.

### Catatan Desain

- **Unfinished Auction (AU) Di-drop:** Untuk market crypto (`BTCUSDT`) dan gold (`XAUUSDT`) di Binance, tick rapat dan order ritel membuat UA menghasilkan terlalu banyak noise dibanding CME futures (`ES`/`NQ`).

- **Absorption vs Footprint Tick:** `CandleAggregator` sekarang menyimpan `candle.levels` pada resolusi `baseTick` halus (`getSymbolBaseTick(symbol)`) sehingga sensitivitas `getAbsorptionEvents()` independen dari `tickSize` Footprint, sementara `FootprintPrimitive` melakukan merge ke `effectiveStep` saat render.

### Next TODOs (Roadmap 4 Batch — UI/UX & Core Polish Overhaul)

#### Batch 1 — Design System, Obsidian Dark / Paper Light Theme, & Toggleable ASCII Icons (DONE)

- `src/index.css`: Token CSS variables global (`--tsh-canvas`, `--tsh-surface`, `--tsh-elevated`, `--tsh-subtle`, `--tsh-border`, `--tsh-border-strong`, `--tsh-text-primary`, `--tsh-text-secondary`, `--tsh-text-muted`, `--tsh-accent`, `--tsh-accent-fg`) + `[data-theme="dark" | "light"]`.

- `src/types/market.ts`: Tambah `ThemeMode` dan token kontras bertingkat pada `ChartThemeSettings`.

- `src/store/useTerminalStore.ts`: Tambah `OBSIDIAN_DARK_THEME`, `PAPER_LIGHT_THEME`, `applyThemeCssVars()`, dan state persistence `asciiUiEnabled`.

- `src/components/AsciiIcons.tsx` (baru): Komponen `<TerminalIcon/>` dengan 30 glyph dot-matrix 16x16 + fallback `lucide-react`.

- `src/components/NumericInput.tsx`: Blokir karakter non-angka secara diam-diam via regex sebelum update state + dukung `allowEmpty` & `onClear`.

- `src/components/SettingsModal.tsx`: Rombak preset ke **Obsidian Dark** / **Paper Light**, hapus hardcoded dark colors/blur, dan pasang toggle `asciiUiEnabled` dengan preview glyph.

#### Batch 2 — Borderless Layout, Unified Controls, Sidebar Matrix, & Fix Price Axis Label (DONE)

- `src/components/Header.tsx`: Migrasi ikon ke `<TerminalIcon/>`, layout borderless dengan pemisah hairline `1px`, dan tombol aktif netral.

- `src/components/LeftDrawingToolbar.tsx`: Migrasi ikon ke `<TerminalIcon/>` + dot-matrix variant 11 drawing tools, layout borderless dengan hairline divider `1px`, dan highlight aktif indikator kiri `2px`.

- `src/components/FloatingDrawingBar.tsx`: Migrasi ikon ke `<TerminalIcon/>` dan penyesuaian token kontras tema.

- `src/components/OrderflowSidebar.tsx`: Hapus double-border di `<aside>`, seragamin tombol `Big Only`, tambah meteran Bid/Ask ASCII (`[■■■■■■□□□□□□]`) saat `asciiUiEnabled` aktif, dan pakai `<NumericInput/>`.

- `src/App.tsx`: Ganti resize bar sidebar jadi hairline `1px` tunggal (`w-px`).

- `src/components/ChartContainer.tsx`: Kunci lebar badge harga live + countdown (`lastBadgeElRef`, `askBadgeElRef`, `bidBadgeElRef`) mengikuti lebar kolom `table tr:first-child td:last-child` agar sejajar rata di dalam kolom price axis kanan.

#### Polish Pasca-Batch 2 — Upgrade Grid Ikon ASCII 24x24 (DONE)

- `src/components/AsciiIcons.tsx`: Upgrade grid seluruh 30 glyph UI (`<TerminalIcon/>`) ke `24x24` dengan detail negatif (lubang lensa kamera, lubang kunci gembok, shackle terbuka pada `unlock`, tanda `+` pada `bell-plus`, kutub magnet, slash pada `eye-off`) + konsolidasi 11 glyph drawing tools (`<AsciiDrawingToolIcon/>`: node trendline, diagonal Fib, TP/SL arrow Long/Short, rail FRVP vs anchor AVP, dan curve + SD band AVWAP).

- `src/components/LeftDrawingToolbar.tsx`: Hapus `AsciiDrawingToolIcon` lokal dan import langsung dari `./AsciiIcons`.

#### Batch 3 — Minimalist Indicator Modals & Drawing Tool Templates (DONE)

- `src/types/market.ts`: Tambah tipe `DrawingType`, `DrawingStyleValues`, dan `DrawingStylePreset`.

- `src/store/useTerminalStore.ts`: Kosongkan `getBuiltInIndicatorPresets()` (return `[]`), tambah persistence `tsh-chart-drawing-presets-v1`, state `drawingPresets`, serta action `saveDrawingPreset`, `applyDrawingPreset` (dengan undo snapshot), dan `deleteDrawingPreset`.

- `src/components/IndicatorSettingsModal.tsx`: Hapus chip preset tick kaku pada Footprint dan chip angka cepat (`25`–`200` / `$100k`–`$1000k`) pada Big Trades, sisakan `<NumericInput/>`.

- `src/components/FloatingDrawingBar.tsx`: Tambah popover `Templates` untuk simpan, terapkan, dan hapus template style per `DrawingType`.

- `src/components/DrawingSettingsModal.tsx`: Tambah dropdown `Templates` pada bar tab modal untuk simpan, terapkan, dan hapus template style per `DrawingType`.

#### Batch 4A — Decouple Base Tick Engine (DONE)

- `src/core/CandleAggregator.ts`: Ganti internal `tickSize` menjadi `baseTick` yang di-resolve dari `getSymbolBaseTick(symbol)` agar `candle.levels` dan `getAbsorptionEvents()` selalu bekerja pada resolusi base tick halus dan independen dari pengaturan tick Footprint.

- `src/plugins/FootprintPrimitive.ts`: Gunakan `baseTick = aggregator.getTickSize()` sebagai dasar pengelompokan `buildMergedCells()` ke `effectiveStep` (`Math.max(baseTick, footprint.tickSize) * mergeFactor`).

- `src/App.tsx` & `src/components/ChartContainer.tsx`: Teruskan `symbol` saat inisialisasi `CandleAggregator` dan ubah efek `footprint.tickSize` menjadi canvas redraw langsung tanpa re-bucketing `candle.levels`.

#### Batch 4B-1 — ASCII Canvas Helpers & Core Indicator Renderers (DONE)

- `src/utils/asciiCanvas.ts` (baru): Utilitas rendering dot-matrix / ASCII berbasis grid piksel presisi DPR (`drawDotMatrixHorizontalBar`, `drawDotMatrixVerticalBar`, `drawDotMatrixCircle`, `drawDotMatrixSquare`, `drawDotMatrixDiamond`).

- `src/types/market.ts`: Tambah flag opsional `asciiRender?: boolean` di `DeltaSettings`, `VolumeProfileSettings`, `BigTradesSettings`, `AbsorptionSettings`, `vpAsciiRender?: boolean` di `DrawingObject`, dan `asciiCandles?: boolean` di `ChartThemeSettings`.

- `src/store/useTerminalStore.ts`: Tambah default `asciiRender: false` pada default settings indikator terkait.

- `src/plugins/FootprintPrimitive.ts`: Tambah cabang rendering dot-matrix pada Auto Volume Profile (`volume`, `delta`, `bid_ask`), Big Trades (`circle` & `square`), dan Absorption (`diamond`).

- `src/plugins/DrawingPrimitive.ts`: Tambah cabang rendering dot-matrix pada FRVP & AVP (`renderVpBarsAndLevels`).

- `src/components/IndicatorSettingsModal.tsx`: Tambah toggle `Dot-matrix / ASCII render` pada bagian **Big Trades** dan **Delta (CVD)**.

#### Batch 4B-2 — Remaining ASCII Renderers & Toggles (DONE)

- `src/plugins/FootprintPrimitive.ts`: Tambah mode dot-matrix pada cabang `volume_delta_side` Auto Volume Profile, tambah render dot-matrix **Candle Body** saat `theme.asciiCandles` aktif, dan tambah `DeltaAsciiPrimitive` untuk render dot-matrix **CVD / Volume Delta Histogram** pada sub-pane `deltaSeries`.

- `src/components/ChartContainer.tsx`: Sembunyikan solid body bawaan `candleSeries` saat `theme.asciiCandles` aktif, sembunyikan solid bar `deltaSeries` saat `deltaStyle.asciiRender` aktif, dan sambungkan `DeltaAsciiPrimitive`.

- `src/components/IndicatorSettingsModal.tsx`: Tambah toggle `Dot-matrix / ASCII render` pada modal **Absorption** dan **Volume Profile**.

- `src/components/SettingsModal.tsx`: Tambah checkbox `Dot-matrix / ASCII body` pada tab **Symbol → Candles**.

**Status Roadmap:** Seluruh 4 Batch (Batch 1, Batch 2, Polish Ikon 24x24, Batch 3, Batch 4A, & Batch 4B) selesai.
