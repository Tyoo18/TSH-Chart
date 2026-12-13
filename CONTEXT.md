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
   - `ChartContainer.tsx`: Menginisialisasi chart, menghubungkan `BinanceStream` ke `CandleAggregator` dan `FootprintPrimitive`, mengelola sub-pane series (Volume Delta, Open Interest), lazy-load histori klines saat scroll kiri, countdown tersinkronisasi server, serta menyinkronkan settings dari Zustand store.

   - `OrderflowSidebar.tsx`: Merender L2 Order Book (DOM) dan Live Tape secara throttled dari `latestDepthRef` dan `aggregatorRef`.

   - `useTerminalStore.ts`: Menyimpan state terminal, daftar `indicators: IndicatorInstance[]`, `ALL_INDICATOR_CATALOG`, theme, dan drawings.

   - `IndicatorSettingsModal.tsx`: UI konfigurasi per-instance indikator.

## 3. Key Files

| File                                        | Responsibility                                                                                                                                                                                                                   |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/types/market.ts`                       | Seluruh kontrak TypeScript (`IndicatorId`, `IndicatorInstance`, `FootprintCandle`, `OrderBookSnapshot`, settings & event types)                                                                                                  |
| `src/store/useTerminalStore.ts`             | Zustand store, `ALL_INDICATOR_CATALOG`, default settings, migrasi `localStorage`, CRUD indikator & drawing                                                                                                                       |
| `src/core/BinanceStream.ts`                 | REST backfill, lazy-load older klines, server clock offset, WS `@aggTrade`, `@depth20@100ms` & `!forceOrder@arr`, OI hist/poller, IndexedDB v3 (`notable_trades`, `vp_minute_buckets`, `liquidations`), `getIndependentVpBins()` |
| `src/core/CandleAggregator.ts`              | Tick-to-candle, `ensureCurrentBucket()`, `FootprintCell` binning, `applyVpBucketsToCandle()`, `syncCachedOrderflowIntoCandles()`, `getBigTrades()`, `getAbsorptionEvents()`, OI & Liquidations aggregation/cache                 |
| `src/core/vpAnalytics.ts`                   | Kalkulasi Session VWAP (`calculateSessionVwap`), deteksi HVN/LVN (`detectVolumeNodes`), dan helper level touch (`findLevelTouchCandleIdx`)                                                                                       |
| `src/plugins/FootprintPrimitive.ts`         | Canvas renderer utama (Footprint, Big Trades, Absorption, Liquidations, Auto VP + `priceAxisViews`, Auto VWAP, Footprint Table)                                                                                                  |
| `src/plugins/DrawingPrimitive.ts`           | Canvas renderer untuk drawing tools, FRVP, AVP, AVWAP                                                                                                                                                                            |
| `src/components/ChartContainer.tsx`         | Lifecycle chart, stream bindings, lazy scroll-left loader, countdown roll-over, sub-pane OI/Delta, `visible*` indicator memo & sync ke primitive                                                                                 |
| `src/components/IndicatorSettingsModal.tsx` | Modal konfigurasi parameter & visual setiap indikator                                                                                                                                                                            |
| `src/components/OrderflowSidebar.tsx`       | Panel kanan: L2 DOM ladder & Live Tape                                                                                                                                                                                           |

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

- **File Berubah:** `src/types/market.ts`, `src/store/useTerminalStore.ts`, `src/core/vpAnalytics.ts`, `src/plugins/FootprintPrimitive.ts`, `src/components/IndicatorSettingsModal.tsx`

- **Ditambah / Diubah:**
  - **Naked POC (nPOC) Enhancement:** Refactor pengecekan touch nPOC memakai `findLevelTouchCandleIdx()`, tambah `nakedPocColor` & `showNakedPocLabel` (badge `nPOC` di sisi kanan chart untuk level yang belum tersentuh).

- **Belum Selesai:** Fitur roadmap **#4 Pulling & Stacking (L2 Order Book) & Terminal UX Enhancements**.

### 1. Absorption Detector — **DONE**

- **Status:** Sudah terimplementasi end-to-end.

- **Implementasi Saat Ini:**
  - Types: `AbsorptionSide`, `AbsorptionLabelStyle`, `AbsorptionEvent` (dengan `absorbedVolume` & `zoneDelta`), `AbsorptionSettings` (dengan `labelStyle` & `showScoreLabels`) di `src/types/market.ts` (`id: "absorption"`).

  - Engine: `CandleAggregator.getAbsorptionEvents()` menghitung volume zona ekstrem (`low` / `high` candle sesuai `zoneHeightPct`) terhadap baseline rata-rata `lookbackCandles`. Mendeteksi **Buyer Absorption** / Bullish (aggressive sell tinggi di low, namun `close >= lowMaxP`) dan **Seller Absorption** / Bearish (aggressive buy tinggi di high, namun `close <= highMinP`), lengkap dengan `absorptionCache` berbasis `dataRevision` dan dukungan data orderflow pasca-reload via `syncCachedOrderflowIntoCandles()`.

  - Visual & UI: Dirender di `FootprintPrimitive.ts` (marker diamond, score label di canvas via `showScoreLabels`, rejection zone yang bisa extend sampai tertembus harga via `zoneBars: 0`, dan hover tooltip 3 baris termasuk volume base asset terserap). Pengaturan lengkap tersedia di `IndicatorSettingsModal.tsx` dan `useTerminalStore.ts`.

- **Catatan Pengembangan Lanjutan:** Jika ingin memperluas ke _"baca reaksi langsung di atas bar Volume Profile (VP)"_, `getAbsorptionEvents` atau layer evaluasi di `FootprintPrimitive.ts` dapat mengaitkan lokasi `AbsorptionEvent` terhadap level kunci `getIndependentVpBins()` (mis. POC, VAH, VAL, atau HVN/LVN).

### 2. Open Interest (OI) Delta + Liquidations (`!forceOrder@arr`) — **DONE**

- **Status:** Sudah terimplementasi end-to-end.

- **Ringkasan Implementasi:**
  - **Keputusan Desain:** Dipecah menjadi dua indikator terpisah (`"open_interest"` dan `"liquidations"`).

  - `src/types/market.ts`: Tambah `"open_interest"` & `"liquidations"` ke `IndicatorId`, tambah interface `LiquidationEvent`, `OpenInterestPoint`, `LiquidationsSettings`, `OpenInterestSettings`, serta properti opsionalnya di `IndicatorInstance`.

  - `src/store/useTerminalStore.ts`: Daftarkan `"open_interest"` & `"liquidations"` ke `ALL_INDICATOR_CATALOG`, tambah `DEFAULT_OPEN_INTEREST_SETTINGS` & `DEFAULT_LIQUIDATIONS_SETTINGS`, serta update `formatIndicatorInstanceName`, `createDefaultInstance`, `loadInitialIndicators`, dan `updateIndicatorInstance`.

  - `src/core/BinanceStream.ts`: WebSocket `wss://fstream.binance.com/ws/!forceOrder@arr` (filter `activeSymbol`, auto-reconnect, visibility recovery, memory cache, persist ke IndexedDB v3 store `liquidations` dengan retensi 30 hari), fetcher histori `/futures/data/openInterestHist` (`>= 5m`), dan live poller `/fapi/v1/openInterest` per 5 detik dengan kalkulasi `oiDelta` per bucket candle.

  - `src/core/CandleAggregator.ts`: `seedOpenInterest`, `processOpenInterest`, `getOpenInterestPoints`, `getOpenInterestAt`, `seedLiquidations`, `processLiquidation`, dan `getLiquidationEvents` beserta cache berbasis `dataRevision`.

  - `src/plugins/FootprintPrimitive.ts`: Render marker likuidasi (`diamond`, `triangle`, `circle`, dynamic notional sizing, label, hover tooltip), tambah `triggerUpdate()`, perbaikan `event.candleTime`, dan perbaikan argumen `subscribeVpRevision(targetSymbol, listener)`.

  - `src/components/ChartContainer.tsx`: Tambah `oiDeltaSeries` (`HistogramSeries`) & `oiLineSeries` (`LineSeries`), auto-stacking margin sub-pane bawah, sambungkan callback `onHistoricalOpenInterest`, `onOpenInterest`, `onHistoricalLiquidations`, `onLiquidation` dari `BinanceStream`, serta sesuaikan pemanggilan `new FootprintPrimitive(aggregatorRef.current, optionsRef.current, () => internalDepthRef.current)`.

  - `src/components/IndicatorSettingsModal.tsx`: Form pengaturan parameter & warna untuk `"open_interest"` dan `"liquidations"`.

### 3. Naked POC (nPOC) Enhancement — **DONE**

- **Status:** Sudah terimplementasi end-to-end.

- **Ringkasan Implementasi:**
  - `src/types/market.ts` & `src/store/useTerminalStore.ts`: Tambah `nakedPocColor` dan `showNakedPocLabel` di `VolumeProfileSettings` beserta default config-nya di `DEFAULT_VOLUME_PROFILE_SETTINGS`.

  - `src/core/vpAnalytics.ts`: Gunakan `findLevelTouchCandleIdx()` untuk pengecekan touch level Naked POC.

  - `src/plugins/FootprintPrimitive.ts`: Render badge `nPOC` di sisi kanan chart untuk level Naked POC yang belum tersentuh harga.

  - `src/components/IndicatorSettingsModal.tsx`: Tambah kontrol `nakedPocColor` dan `showNakedPocLabel` pada pengaturan Volume Profile.

### 4. Pulling & Stacking (L2 Order Book) & Terminal UX Enhancements — **TODO**

- **Pulling & Stacking (L2 Order Book di Sekitar Level VP):**
  - **Status Saat Ini:** `BinanceStream.ts` sudah menerima stream `@depth20@100ms` dan meneruskan `OrderBookSnapshot` (`bids`, `asks`, `lastUpdateId`) ke `onDepth` -> `internalDepthRef` (`ChartContainer.tsx`), `latestDepthRef` (`App.tsx` -> `OrderflowSidebar.tsx`), dan `FootprintPrimitive` (`getDepth`), namun belum ada tracking delta antar snapshot L2.

  - **L2 Delta Tracker:** Bandingkan `OrderBookSnapshot` terbaru dengan snapshot sebelumnya (atau rolling window beberapa detik) per price level (`quantized` ke `tickSize` atau `vpTickSize`) untuk menghitung `bidChange` dan `askChange` (positif = **Stacking**, negatif = **Pulling**).

  - **Korelasi Level VP:** Fokuskan deteksi atau filter di sekitar level Volume Profile aktif (POC, VAH, VAL, atau bin dari `getIndependentVpBins()`) dalam radius tertentu (mis. ±N ticks).

  - **Visualisasi & Integrasi:** Tampilkan indikator Pulling/Stacking di sisi kanan chart dekat price scale / sejajar level VP, dan/atau kolom tambahan di `OrderflowSidebar.tsx` DOM ladder (`src/core/OrderBookTracker.ts` atau `BinanceStream.ts`, `market.ts`, `FootprintPrimitive.ts`, `OrderflowSidebar.tsx`, `useTerminalStore.ts`, `IndicatorSettingsModal.tsx`).

- **Navigasi & Pengukuran Chart:**
  - **Tombol Jump to Latest (`>>`):** Muncul di pojok kanan bawah saat chart di-scroll ke histori kiri dan otomatis hilang saat kembali ke candle live; sekali klik langsung menggeser viewport ke candle terbaru.

  - **Quick Ruler (`Shift + Drag` / Middle-Click Drag):** Tarik garis ukur sementara dari titik A ke B untuk melihat selisih harga (`$`), perubahan (`%`), jumlah candle, dan durasi waktu tanpa menambah objek ke daftar drawing.

  - **Double-Click Price Scale / Time Scale:** Double-click pada bar harga kanan untuk reset `autoScale`, dan double-click pada bar waktu bawah untuk reset zoom `barSpacing` ke default.

- **Drawing & Alert Level:**
  - **Undo / Redo Drawing (`Ctrl+Z` / `Ctrl+Y`) & Clone (`Ctrl+D`):** Riwayat perubahan drawing (tambah, hapus, geser, edit) serta duplikasi cepat drawing terpilih.

  - **Price Alert + Audio Beep:** Garis alert horizontal pada level harga tertentu dengan suara beep ringan via Web Audio API saat `lastPrice` menyentuh level target.

- **Order Book & Workspace:**
  - **Highlight Tembok Order Book (Big Resting Order di DOM):** Pewarnaan khusus pada baris Bid/Ask di `OrderflowSidebar.tsx` saat `qty` atau notional USD melewati ambang batas tertentu.

  - **Quick Chart Snapshot:** Tombol kamera untuk export tampilan canvas chart beserta overlay orderflow ke file `.png` untuk jurnal trading.

  - **Indicator Preset / Template:** Simpan dan muat kombinasi pengaturan indikator (mis. `Scalp 1m` vs `Intraday 15m`) dalam satu klik.

## 6. Workflow Kerja & Aturan Konteks

### 6.1 Pembagian Peran

- **Gemini Tugas (baca repo):** dipakai untuk membaca repo, mencari file, dan mengambil isi file apa adanya. Bukan untuk menulis kode besar.
- **Gemini Hydrogen Tinggi (ngoding):** dipakai untuk desain, penulisan kode, dan debugging. Bekerja dari `CONTEXT.md` ini plus file yang ditempel user.
- **User:** jadi jembatan, yaitu memindahkan hasil Tugas ke Hydrogen, memasang kode, mengetes, lalu commit.

### 6.2 Alur Update / Fitur Baru

1. **Tugas, ambil bahan.** Minta daftar file relevan, isi file apa adanya (bukan rangkuman), dan dependensi yang terpakai. Acuan file ada di Section 4 (checklist indikator) dan Section 3 (key files).
2. **Hydrogen, chat baru per fitur.** Tempel `CONTEXT.md` + output Tugas + deskripsi fitur.
3. **Pasang dan tes di lokal.** Kalau ada error, kembali ke chat Hydrogen yang sama dan tempel error-nya.
4. **Commit.** User bilang "gas commit", Hydrogen membuat pesan commit dari pekerjaan terakhir.
5. **Update `CONTEXT.md`.** Minta ringkasan serah-terima ke Hydrogen, lalu perbarui "Ringkasan Progress Terkini" (Section 5) dan status roadmap.
6. **Fitur berikutnya, chat baru** dengan `CONTEXT.md` versi terbaru.

### 6.3 Alur Project / Modul Baru

1. Planning dulu di Hydrogen, tanpa kode. Tentukan MVP satu fitur inti.
2. Scaffold struktur file dan perbarui `CONTEXT.md`.
3. Tugas memverifikasi repo sesuai rencana.
4. Lanjut ke alur update di 6.2.

### 6.4 Template Prompt untuk Tugas

```
Cek repo TSH-Chart. Gue mau mengerjakan: [nama fitur].
Tolong kasih:
1. File yang relevan (acuan: checklist di CONTEXT.md Section 4)
2. Isi file/fungsi terkait apa adanya, jangan diringkas atau diubah
3. Tipe di src/types/market.ts dan field store yang terpakai
Untuk file besar (BinanceStream.ts, FootprintPrimitive.ts, CandleAggregator.ts),
ambil fungsi atau blok yang relevan saja, sebutkan nomor barisnya.
```

### 6.5 Template Prompt untuk Hydrogen

```
Konteks project: [tempel CONTEXT.md]
Bahan dari repo: [tempel output Tugas]
Tugas hari ini: [deskripsi fitur]
Kalau ada file di luar bahan di atas yang perlu dilihat, minta dulu, jangan menebak.
```

### 6.6 Aturan Menjaga Konteks

- Satu fitur, satu chat. Jangan dipakai berhari-hari.
- Untuk file ribuan baris, kirim fungsi atau blok yang relevan saja plus signature dependensinya, bukan seluruh file.
- File yang melewati sekitar 500 baris dan sudah menampung banyak tanggung jawab dianjurkan dipecah (mis. render logic vs. hit-test vs. config). Tanyakan user dulu sebelum memecah.
- Jangan menebak nama fungsi, field, atau struktur yang tidak ada di `CONTEXT.md` atau file yang dikirim.
- Keputusan desain yang diambil di tengah jalan (ganti library, ubah struktur data) dicatat di ringkasan serah-terima.
- Jika chat sudah panjang dan Hydrogen mulai salah menyebut fungsi atau struktur, tempel ulang `CONTEXT.md` terbaru atau mulai chat baru.

### 6.7 Template Ringkasan Serah-Terima

```
Fitur: [nama]
File berubah: [daftar]
Ditambah / diubah: [fungsi, tipe, setting]
Keputusan penting: [jika ada]
Belum selesai: [daftar]
Langkah berikutnya: [satu atau dua poin]
```
