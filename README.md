# TSH-Chart

Real-time crypto orderflow & charting web terminal built with **React**, **TypeScript**, **Tailwind CSS**, and **TradingView Lightweight Charts**.

Designed with a decoupled non-React market data engine (`BinanceStream` + `CandleAggregator`) to process high-frequency `aggTrade`, L2 `depth20@100ms`, and `!forceOrder@arr` streams at 60fps without UI frame drops.

## Features

- **Real-Time Candlestick, Delta, CVD & Open Interest:** Live OHLC aggregation, per-bar Buy/Sell Delta, independent-scale **CVD Line Overlay** (with optional UTC session reset), and Open Interest / OI Delta sub-panes sourced from Binance USDT-M Futures.
- **Orderflow Footprint, Absorption & Delta Divergence/Exhaustion:** Custom `ISeriesPrimitive` renderer displaying per-price-bin `Sell x Buy` clusters, candle Point of Control (POC), `3:1` Diagonal & Stacked Imbalances, Footprint Table, Liquidation markers, Buyer/Seller Absorption with rejection zones, and main-chart **Delta Divergence & Exhaustion** (`DIV` / `EXH`) markers with interactive tooltips.
- **Volume Profile, VWAP & Big Trades:** Auto, Fixed Range (FRVP), and Anchored (AVP) Volume Profiles with Buy/Sell & Net Delta histograms, HVN/LVN detection, Session/Anchored VWAP with standard deviation bands, and per-symbol Big Trade filters.
- **Interactive Drawing Suite & Price Alerts:** Left drawing toolbar with 11+ tools (including **Rectangle 50% Equilibrium Midline**), floating quick-style bar, per-symbol Undo/Redo (`Ctrl+Z` / `Ctrl+Y`) and Clone (`Ctrl+D`), per-tool style Templates, draggable Price Alerts with Web Audio chime notifications, `TvColorPicker`, and `Shift + Drag` Quick Ruler.
- **Split L2 DOM & Time & Sales:** Independent `DOM` and `T&S` panels (single or side-by-side on desktop, responsive bottom-split on mobile) featuring a 20-level 100ms depth ladder with customizable USD Wall threshold highlights and an aggressor-colored Live Tape.
- **Theme System & Discrete Dot-Matrix / Bayer Dither Renderer:** Obsidian Dark & Paper Light themes with toggleable `14x14` discrete dot-matrix UI & drawing tool icons (`TerminalIcon` / `AsciiDrawingToolIcon`) and DPR-accurate dot-matrix canvas rendering with configurable **Bayer Ordered Dithering** (`Off` / `4x4` / `8x8`), dither density (`30%–150%`), and data-driven fade across Candles, Delta, Volume Profiles, Stacked Imbalances, Big Trades, Absorption, Delta Divergence/Exhaustion, and the DOM Bid/Ask meter.
- **Workspace Productivity, Mobile & PWA:** Snapshot export (`Chart Only` or `Full Workspace` composite `.png`, Save or Copy to Clipboard), Header Fullscreen toggle, built-in/custom Indicator Templates with per-symbol `tickSize` preservation, responsive mobile layout (collapsible floating drawing toolbar & compact topbar), and **PWA Standalone** support.

## Tech Stack

- **Framework:** Vite 8 + React 19 + TypeScript 6
- **Styling:** Tailwind CSS v4 + Lucide Icons
- **Charting Engine:** TradingView Lightweight Charts v5 (`ISeriesPrimitive`)
- **State & Storage:** Zustand v5 (`localStorage`) + IndexedDB (`tsh_orderflow_db_v2`)

## Getting Started

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Build for production
npm run build
```

## Architecture Overview

```text
public/
├── manifest.webmanifest                   # PWA standalone manifest & icon definitions
└── sw.js                                  # Minimal network-first service worker for app shell

src/
├── App.tsx                                # Root responsive layout & split sidebar coordination
├── main.tsx                               # React entry point
├── index.css / App.css                    # Global Tailwind v4, mobile utilities & theme tokens
├── types/
│   └── market.ts                          # Data contracts for ticks, DOM, footprint, indicators, alerts & presets
├── store/
│   └── useTerminalStore.ts                # Persisted UI, presets, drawings (undo/redo), alerts & chart settings
├── utils/
│   ├── alertAudio.ts                      # Web Audio API 2-tone chime generator for Price Alerts
│   └── asciiCanvas.ts                     # DPR-accurate dot-matrix / ASCII canvas drawing helpers
├── core/
│   ├── BinanceStream.ts                   # REST backfill, lazy kline loader, IDB v3 cache & WebSocket client
│   ├── CandleAggregator.ts                # Off-React tick-to-candle, footprint bin, OI, absorption & divergence engine
│   └── vpAnalytics.ts                     # Session VWAP, HVN/LVN node detection & level touch helpers
├── plugins/
│   ├── FootprintPrimitive.ts              # Footprint, Absorption, Divergence/Exhaustion, Big Trades, Liquidations, VWAP & Auto VP
│   └── DrawingPrimitive.ts                # Interactive chart drawings (with 50% midline) & cached FRVP/AVP/AVWAP
└── components/
    ├── AsciiIcons.tsx                     # Toggleable dot-matrix UI & drawing tool icons with Lucide fallback
    ├── Header.tsx                         # Pair selector, timeframe, indicators/templates, snapshot menu, fullscreen & DOM/T&S toggles
    ├── ChartContainer.tsx                 # Chart lifecycle, Quick Ruler, 60fps alert sync, workspace snapshot & stream bindings
    ├── OrderflowSidebar.tsx               # Split/single L2 DOM ladder (Wall threshold) & Time & Sales Live Tape
    ├── LeftDrawingToolbar.tsx             # Collapsible drawing tool selector, Price Alert, Undo/Redo, magnet, lock & visibility
    ├── FloatingDrawingBar.tsx             # Quick toolbar for selected drawing styles, 50% midline toggle, Clone & templates
    ├── NumericInput.tsx                   # Controlled numeric input allowing empty intermediate edits
    ├── DrawingSettingsModal.tsx           # Detailed drawing geometry, style, midline & visibility modal
    ├── IndicatorSettingsModal.tsx         # Configuration modal for Footprint, Absorption, Divergence/Exhaustion, Delta/CVD, OI, VWAP & VP
    ├── SettingsModal.tsx                  # Chart appearance, candles, ASCII toggles, scales & trading theme settings
    ├── SymbolSearchModal.tsx              # Futures pair search & switcher modal
    └── TvColorPicker.tsx                  # Figma/TradingView-style color picker
```

## License & Attribution

- Charting engine powered by [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/) (Apache License 2.0).
- Market data streamed via Binance Futures Public API & WebSocket.
