# TSH-Chart — Project Context & Development Guide

## 1. Overview & Tech Stack

**TSH-Chart** adalah web terminal analisis orderflow dan likuiditas real-time untuk pasar **Binance USDT-M Futures** (`fapi.binance.com` / `fstream.binance.com`).

- **Framework:** Vite 8 + React 19 + TypeScript 6

- **Styling:** Tailwind CSS v4

- **Charting Engine:** TradingView Lightweight Charts v5 (`ISeriesPrimitive` custom canvas renderers)

- **State Management:** Zustand v5 (persisted ke `localStorage`)

- **Local Persistence:** IndexedDB (`tsh_orderflow_db_v2`, v2) untuk raw `aggTrade`, 1m klines, coverage intervals, `vp_minute_buckets`, dan `notable_trades` (>= \$2,500, retensi 7 hari)

## 2. Core Architecture & Data Flow

Arsitektur sengaja memisahkan **market data engine** dari **React render cycle** agar stream `aggTrade` dan `depth20@100ms` tetap berjalan mulus di 60fps:

1. **Data Ingestion (`src/core/BinanceStream.ts`)**
   - Membuka WebSocket `<symbol>@aggTrade`, `<symbol>@depth20@100ms`, dan `!forceOrder@arr` dengan auto-reconnect, visibility recovery, serta flush buffer otomatis per 1 detik dan pada event `pagehide` / `beforeunload`.

   - Melakukan backfill historis via REST (`/fapi/v1/klines`, `/fapi/v1/aggTrades`, `/futures/data/openInterestHist`, `/fapi/v1/openInterest`) dan menyimpan cache ke IndexedDB (`tsh_orderflow_db_v2` v2 dengan store `notable_trades` >= \$2,500 retensi 7 hari).

   - Menyediakan **Independent VP Store** (`vp_minute_buckets` per menit + fallback 1m kline) dan cache notable trades yang diakses via `getIndependentVpBins()`, `getSymbolVpBuckets()`, `getSymbolNotableTrades()`, `getVpDataRevision()`, dan `subscribeVpRevision()`.

2. **Aggregation Engine (`src/core/CandleAggregator.ts`)**
   - Mengagregasi tick `AggTrade` menjadi `FootprintCandle` berdasarkan `timeframe` dan `tickSize`, termasuk rekonstruksi level harga candle dari `vp_minute_buckets` (`applyVpBucketsToCandle`) dan sinkronisasi `notable_trades` per candle (`syncCachedOrderflowIntoCandles`) agar `getBigTrades()` dan `getAbsorptionEvents()` tetap membaca data orderflow asli setelah reload.

   - Menyimpan `levels: Map<number, FootprintCell>` (`buyVol`, `sellVol`, `delta`, `buyImbalance`, `sellImbalance`) serta `rawTrades` per candle.

   - Menggunakan `dataRevision` (integer counter) untuk memicu redraw canvas secara efisien tanpa React re-render.

3. **Canvas Rendering (`src/plugins/FootprintPrimitive.ts` & `DrawingPrimitive.ts`)**
   - `FootprintPrimitive` mengimplementasikan `ISeriesPrimitive<Time>` untuk menggambar Footprint Cluster, Stacked Imbalance Zones, Big Trades, Absorption, Liquidations, Auto Volume Profile, Auto VWAP, dan Bid/Ask lines langsung di canvas Lightweight Charts.

   - `FootprintTablePrimitive` menggambar tabel statistik di pane bawah.

   - `DrawingPrimitive` menangani drawing tools interaktif (Trendline, Fib, Position, FRVP, AVP, AVWAP).

4. **React Orchestration & UI (`src/components/`)**
   - `ChartContainer.tsx`: Menginisialisasi chart, menghubungkan `BinanceStream` ke `CandleAggregator` dan `FootprintPrimitive`, mengelola sub-pane series (Volume Delta, Open Interest), serta menyinkronkan settings dari Zustand store.

   - `OrderflowSidebar.tsx`: Merender L2 Order Book (DOM) dan Live Tape secara throttled dari `latestDepthRef` dan `aggregatorRef`.

   - `useTerminalStore.ts`: Menyimpan state terminal, daftar `indicators: IndicatorInstance[]`, `ALL_INDICATOR_CATALOG`, theme, dan drawings.

   - `IndicatorSettingsModal.tsx`: UI konfigurasi per-instance indikator.

## 3. Key Files

| File                                        | Responsibility                                                                                                                                                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/types/market.ts`                       | Seluruh kontrak TypeScript (`IndicatorId`, `IndicatorInstance`, `FootprintCandle`, `OrderBookSnapshot`, settings & event types)                                                                                          |
| `src/store/useTerminalStore.ts`             | Zustand store, `ALL_INDICATOR_CATALOG`, default settings, migrasi `localStorage`, CRUD indikator & drawing                                                                                                               |
| `src/core/BinanceStream.ts`                 | REST backfill, WS `@aggTrade`, `@depth20@100ms` & `!forceOrder@arr`, OI hist/poller, IndexedDB v2 (`notable_trades` & `vp_minute_buckets`), `getSymbolVpBuckets()`, `getSymbolNotableTrades()`, `getIndependentVpBins()` |
| `src/core/CandleAggregator.ts`              | Tick-to-candle, `FootprintCell` binning, `applyVpBucketsToCandle()`, `syncCachedOrderflowIntoCandles()`, `getBigTrades()`, `getAbsorptionEvents()`, OI & Liquidations aggregation/cache                                  |
| `src/plugins/FootprintPrimitive.ts`         | Canvas renderer utama (Footprint, Big Trades, Absorption, Liquidations, Auto VP, Auto VWAP, Footprint Table)                                                                                                             |
| `src/plugins/DrawingPrimitive.ts`           | Canvas renderer untuk drawing tools, FRVP, AVP, AVWAP                                                                                                                                                                    |
| `src/components/ChartContainer.tsx`         | Lifecycle chart, stream bindings, sub-pane OI/Delta, `visible*` indicator memo & sync ke primitive                                                                                                                       |
| `src/components/IndicatorSettingsModal.tsx` | Modal konfigurasi parameter & visual setiap indikator                                                                                                                                                                    |
| `src/components/OrderflowSidebar.tsx`       | Panel kanan: L2 DOM ladder & Live Tape                                                                                                                                                                                   |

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

### Ringkasan Progress Terkini

- **File Berubah:** `src/types/market.ts`, `src/store/useTerminalStore.ts`, `src/core/BinanceStream.ts`, `src/core/CandleAggregator.ts`, `src/plugins/FootprintPrimitive.ts`, `src/components/ChartContainer.tsx`, `src/components/IndicatorSettingsModal.tsx`

- **Ditambah / Diubah:**
  - **Open Interest & Liquidations:** Tambah tipe & default store (`open_interest`, `liquidations`), stream WS `!forceOrder@arr` + poller/histori OI di `BinanceStream.ts`, agregasi di `CandleAggregator.ts`, sub-pane OI di `ChartContainer.tsx`, marker likuidasi + `triggerUpdate()` di `FootprintPrimitive.ts`, dan UI pengaturan di `IndicatorSettingsModal.tsx`.

  - **Orderflow Persistence (IDB v2):** Upgrade `tsh_orderflow_db_v2` ke v2 dengan store `notable_trades` (>= \$2,500, retensi 7 hari), export `getSymbolVpBuckets()` & `getSymbolNotableTrades()`, auto-flush buffer saat `pagehide`/`beforeunload`, serta tambah `applyVpBucketsToCandle()` dan `syncCachedOrderflowIntoCandles()` di `CandleAggregator.ts` agar Big Trades & Absorption tetap utuh setelah reload.

- **Belum Selesai:** Fitur roadmap **#3 Unfinished Auction & Naked POC (nPOC)**, **#4 Pulling & Stacking (L2 Order Book)**, serta opsi pecah file core (`BinanceStream.ts` & `CandleAggregator.ts`) yang sudah melewati 500 baris.

### 1. Absorption Detector — **DONE**

- **Status:** Sudah terimplementasi end-to-end.

- **Implementasi Saat Ini:**
  - Types: `AbsorptionSide`, `AbsorptionEvent`, `AbsorptionSettings` di `src/types/market.ts` (`id: "absorption"`).

  - Engine: `CandleAggregator.getAbsorptionEvents()` menghitung volume zona ekstrem (`low` / `high` candle sesuai `zoneHeightPct`) terhadap baseline rata-rata `lookbackCandles`. Mendeteksi **Bullish Absorption** (aggressive sell tinggi di low, namun `close >= lowMaxP`) dan **Bearish Absorption** (aggressive buy tinggi di high, namun `close <= highMinP`), lengkap dengan `absorptionCache` berbasis `dataRevision` dan dukungan data orderflow pasca-reload via `syncCachedOrderflowIntoCandles()`.

  - Visual & UI: Dirender di `FootprintPrimitive.ts` (marker, label, rejection zone yang bisa extend sampai tertembus harga via `zoneBars: 0`, dan hover tooltip). Pengaturan lengkap tersedia di `IndicatorSettingsModal.tsx` dan `useTerminalStore.ts`.

- **Catatan Pengembangan Lanjutan:** Jika ingin memperluas ke _"baca reaksi langsung di atas bar Volume Profile (VP)"_, `getAbsorptionEvents` atau layer evaluasi di `FootprintPrimitive.ts` dapat mengaitkan lokasi `AbsorptionEvent` terhadap level kunci `getIndependentVpBins()` (mis. POC, VAH, VAL, atau HVN/LVN).

### 2. Open Interest (OI) Delta + Liquidations (`!forceOrder@arr`) — **DONE**

- **Status:** Sudah terimplementasi end-to-end.

- **Ringkasan Implementasi:**
  - **Keputusan Desain:** Dipecah menjadi dua indikator terpisah (`"open_interest"` dan `"liquidations"`).

  - `src/types/market.ts`: Tambah `"open_interest"` & `"liquidations"` ke `IndicatorId`, tambah interface `LiquidationEvent`, `OpenInterestPoint`, `LiquidationsSettings`, `OpenInterestSettings`, serta properti opsionalnya di `IndicatorInstance`.

  - `src/store/useTerminalStore.ts`: Daftarkan `"open_interest"` & `"liquidations"` ke `ALL_INDICATOR_CATALOG`, tambah `DEFAULT_OPEN_INTEREST_SETTINGS` & `DEFAULT_LIQUIDATIONS_SETTINGS`, serta update `formatIndicatorInstanceName`, `createDefaultInstance`, `loadInitialIndicators`, dan `updateIndicatorInstance`.

  - `src/core/BinanceStream.ts`: WebSocket `wss://fstream.binance.com/ws/!forceOrder@arr` (filter `activeSymbol`, auto-reconnect, visibility recovery, memory cache), fetcher histori `/futures/data/openInterestHist` (`>= 5m`), dan live poller `/fapi/v1/openInterest` per 5 detik dengan kalkulasi `oiDelta` per bucket candle.

  - `src/core/CandleAggregator.ts`: `seedOpenInterest`, `processOpenInterest`, `getOpenInterestPoints`, `getOpenInterestAt`, `seedLiquidations`, `processLiquidation`, dan `getLiquidationEvents` beserta cache berbasis `dataRevision`.

  - `src/plugins/FootprintPrimitive.ts`: Render marker likuidasi (`diamond`, `triangle`, `circle`, dynamic notional sizing, label, hover tooltip), tambah `triggerUpdate()`, perbaikan `event.candleTime`, dan perbaikan argumen `subscribeVpRevision(targetSymbol, listener)`.

  - `src/components/ChartContainer.tsx`: Tambah `oiDeltaSeries` (`HistogramSeries`) & `oiLineSeries` (`LineSeries`), auto-stacking margin sub-pane bawah, sambungkan callback `onHistoricalOpenInterest`, `onOpenInterest`, `onHistoricalLiquidations`, `onLiquidation` dari `BinanceStream`, serta sesuaikan pemanggilan `new FootprintPrimitive(aggregatorRef.current, optionsRef.current, () => internalDepthRef.current)`.

  - `src/components/IndicatorSettingsModal.tsx`: Form pengaturan parameter & warna untuk `"open_interest"` dan `"liquidations"`.

### 3. Unfinished Auction & Naked POC (nPOC) — **TODO (Next)**

- **Status Saat Ini:**
  - `VolumeProfileSettings` sudah memiliki `extendNakedPoc: boolean` yang di-render di `FootprintPrimitive.ts` (garis POC sesi sebelumnya diteruskan jika `vp.extendNakedPoc && !sess.isActiveSession`).

  - **Unfinished Auction** belum ada.

- **Target Fitur:**
  - **Unfinished Auction (Footprint):** Deteksi pada level harga `high` dan `low` setiap `FootprintCandle` di mana **kedua sisi** transaksi tidak nol (`cell.buyVol > 0 && cell.sellVol > 0` pada ekstrem candle yang sudah closed & bukan `isHistoricalSeed`/`isPartialCoverage`). Tandai dengan garis horizontal/highlight di level ekstrem candle sampai harga kembali menyentuh/menembus level tersebut (atau dibatasi `maxBars`).

  - **Naked POC (nPOC) Enhancement:** Pastikan pengecekan _mitigation/touch_ terhadap nPOC (berhenti otomatis tepat di candle yang pertama kali menyentuh harga POC sesi lampau) serta opsi visual/label khusus untuk nPOC yang masih _untested_.

- **Titik Integrasi:** `market.ts` (setting di `FootprintSettings` / `VolumeProfileSettings`), `CandleAggregator.ts` (atau helper di `FootprintPrimitive.ts`), `IndicatorSettingsModal.tsx`.

### 4. Pulling & Stacking (L2 Order Book di Sekitar Level VP) — **TODO**

- **Status Saat Ini:**
  - `BinanceStream.ts` sudah menerima stream `@depth20@100ms` dan meneruskan `OrderBookSnapshot` (`bids`, `asks`, `lastUpdateId`) ke `onDepth` -> `internalDepthRef` (`ChartContainer.tsx`), `latestDepthRef` (`App.tsx` -> `OrderflowSidebar.tsx`), dan `FootprintPrimitive` (`getDepth`).

  - Belum ada tracking selisih/delta antar snapshot L2 untuk mendeteksi penambahan (_stacking_) atau penarikan (_pulling_) limit order.

- **Target Fitur:**
  - **L2 Delta Tracker:** Bandingkan `OrderBookSnapshot` terbaru dengan snapshot sebelumnya (atau rolling window beberapa detik) per price level (`quantized` ke `tickSize` atau `vpTickSize`) untuk menghitung `bidChange` dan `askChange` (positif = **Stacking**, negatif = **Pulling**).

  - **Korelasi Level VP:** Fokuskan deteksi atau filter di sekitar level Volume Profile aktif (POC, VAH, VAL, atau bin dari `getIndependentVpBins()`) dalam radius tertentu (mis. ±N ticks).

  - **Visualisasi:** Tampilkan indikator Pulling/Stacking di sisi kanan chart dekat price scale / sejajar level VP, dan/atau kolom tambahan di `OrderflowSidebar.tsx` DOM ladder.

- **Titik Integrasi:** `src/core/OrderBookTracker.ts` (atau di `BinanceStream.ts`), `market.ts`, `FootprintPrimitive.ts`, `OrderflowSidebar.tsx`, `useTerminalStore.ts`, `IndicatorSettingsModal.tsx`.
