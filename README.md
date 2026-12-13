# TSH-Chart

Real-time crypto orderflow & charting web terminal built with **React**, **TypeScript**, **Tailwind CSS**, and **TradingView Lightweight Charts**.

Designed with a decoupled non-React market data engine (`BinanceStream` + `CandleAggregator`) to process high-frequency `aggTrade`, L2 `depth20@100ms`, and `!forceOrder@arr` streams at 60fps without UI frame drops.

## Features

- **Real-Time Candlestick, Delta & Open Interest:** Live OHLC aggregation, per-bar Buy/Sell Delta, Cumulative Volume Delta (CVD), and Open Interest / OI Delta sub-panes sourced from Binance USDT-M Futures.
- **Orderflow Footprint & Absorption:** Custom `ISeriesPrimitive` renderer displaying per-price-bin `Sell x Buy` clusters, candle Point of Control (POC), `3:1` Diagonal & Stacked Imbalances, Footprint Table, Liquidation markers, and Buyer/Seller Absorption detection with score labels and rejection zones.
- **Volume Profile, VWAP & Big Trades:** Auto, Fixed Range (FRVP), and Anchored (AVP) Volume Profiles with Buy/Sell & Net Delta histograms, HVN/LVN detection, Session/Anchored VWAP with standard deviation bands, and per-symbol Big Trade filters.
- **Interactive Drawing Suite & Price Alerts:** Left drawing toolbar with 11+ tools, floating quick-style bar, per-symbol Undo/Redo (`Ctrl+Z` / `Ctrl+Y`) and Clone (`Ctrl+D`), draggable Price Alerts with Web Audio chime notifications, `TvColorPicker`, and `Shift + Drag` Quick Ruler.
- **Split L2 DOM & Time & Sales:** Independent `DOM` and `T&S` panels (single or side-by-side) featuring a 20-level 100ms depth ladder with customizable USD Wall threshold highlights and an aggressor-colored Live Tape.
- **Workspace Productivity:** One-click full-DPR `.png` Chart Snapshot export and built-in/custom Indicator Templates (presets) with per-symbol `tickSize` preservation.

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
src/
├── App.tsx                              # Root terminal layout & split sidebar coordination
├── main.tsx                             # React entry point
├── index.css / App.css                  # Global Tailwind v4 & terminal theme styles
├── types/
│   └── market.ts                        # Data contracts for ticks, DOM, footprint, indicators, alerts & presets
├── store/
│   └── useTerminalStore.ts              # Persisted UI, presets, drawings (undo/redo), alerts & chart settings
├── utils/
│   └── alertAudio.ts                    # Web Audio API 2-tone chime generator for Price Alerts
├── core/
│   ├── BinanceStream.ts                 # REST backfill, lazy kline loader, IDB v3 cache & WebSocket client
│   ├── CandleAggregator.ts              # Off-React tick-to-candle, footprint bin, OI & absorption engine
│   └── vpAnalytics.ts                   # Session VWAP, HVN/LVN node detection & level touch helpers
├── plugins/
│   ├── FootprintPrimitive.ts            # Footprint, Absorption, Big Trades, Liquidations, VWAP & Auto VP renderer
│   └── DrawingPrimitive.ts              # Interactive chart drawings & cached FRVP/AVP/AVWAP primitive
└── components/
    ├── Header.tsx                       # Pair selector, timeframe, indicators/templates, snapshot & DOM/T&S toggles
    ├── ChartContainer.tsx               # Chart lifecycle, Quick Ruler, 60fps alert sync, snapshot & stream bindings
    ├── OrderflowSidebar.tsx             # Split/single L2 DOM ladder (Wall threshold) & Time & Sales Live Tape
    ├── LeftDrawingToolbar.tsx           # Drawing tool selector, Price Alert, Undo/Redo, magnet, lock & visibility
    ├── FloatingDrawingBar.tsx           # Quick toolbar for selected drawing styles, Clone & actions
    ├── NumericInput.tsx                 # Controlled numeric input allowing empty intermediate edits
    ├── DrawingSettingsModal.tsx         # Detailed drawing geometry, style & visibility modal
    ├── IndicatorSettingsModal.tsx       # Configuration modal for Footprint, Absorption, OI, Liquidations, VWAP & VP
    ├── SettingsModal.tsx                # Chart appearance, candles, scales & trading theme settings
    ├── SymbolSearchModal.tsx            # Futures pair search & switcher modal
    └── TvColorPicker.tsx                # Figma/TradingView-style color picker
```

## License & Attribution

- Charting engine powered by [TradingView Lightweight Charts](https://www.google.com/search?q=https%3A%2F%2Fwww.tradingview.com%2Flightweight-charts%2F) (Apache License 2.0).
- Market data streamed via Binance Futures Public API & WebSocket.
