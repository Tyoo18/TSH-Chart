# TSH-Chart

Real-time crypto orderflow & charting web terminal built with **React**, **TypeScript**, **Tailwind CSS**, and **TradingView Lightweight Charts**.

Designed with decoupled non-React market data engines (`CandleAggregator` + `LiquidityHeatmapEngine` + WebSocket stream) to process high-frequency `aggTrade` and full L2 `@depth@100ms` streams at 60fps without UI frame drops.

## Features

- **Real-Time Candlestick & Net Delta:** Live OHLC aggregation and per-bar Buy/Sell Delta + Cumulative Volume Delta (CVD) sourced from Binance USDT-M Futures.
- **Orderflow Footprint Overlay:** Custom `ISeriesPrimitive` renderer displaying per-price-bin `Sell × Buy` volume clusters, candle Point of Control (POC) highlights, Footprint Table, and `3:1` Diagonal Imbalance detection.
- **Live DOM Heatmap:** Real-time `@depth@100ms` + REST `/fapi/v1/depth` order book heatmap with sub-candle slicing, right-margin live depth projection, Bookmap Thermal / Bid-Ask Split / Amber Gold palettes, independent tick sizing, and IndexedDB persistence.
- **Iceberg & Pulled Liquidity Detector:** Independent overlay detecting hidden absorption / iceberg reloads (`◆`) and pulled/spoofed resting walls (`×`) with hover tooltips.
- **Volume Profile, VWAP & Big Trades:** Fixed Range (FRVP) & Anchored (AVP) Volume Profile with split Buy/Sell histograms, Session VWAP with standard deviation bands, and Big Trade bubbles/bars.
- **Drawing Tools & Customization:** Interactive trendlines, rays, channels, Fibonacci, long/short position tools, and a unified `TvColorPicker` with `Transparent` color support across chart, indicator, and drawing settings.
- **L2 Order Book & Time & Sales:** Real-time DOM ladder with Bid/Ask imbalance bar, spread tracker, and aggressor-colored Live Tape with Big Trade USD filtering.

## Tech Stack

- **Framework:** Vite + React + TypeScript
- **Styling:** Tailwind CSS v4
- **Charting Engine:** TradingView Lightweight Charts v5
- **State Management:** Zustand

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
├── App.tsx                              # Root terminal layout & modal orchestration
├── main.tsx                             # React entry point
├── index.css / App.css                  # Global Tailwind v4 & terminal theme styles
├── types/
│   └── market.ts                        # Data contracts for ticks, DOM, footprint, indicators & drawings
├── store/
│   └── useTerminalStore.ts              # Persisted UI, indicator & chart settings (Zustand)
├── core/
│   ├── BinanceStream.ts                 # REST historical loader & auto-reconnecting WS (@aggTrade, @depth@100ms)
│   ├── CandleAggregator.ts              # Off-React tick-to-candle, footprint bin & imbalance engine
│   └── LiquidityHeatmapEngine.ts        # Live DOM slice recorder, IndexedDB persistence & Iceberg/Pull detector
├── plugins/
│   ├── FootprintPrimitive.ts            # Footprint clusters, Big Trades, VWAP & Volume Profile canvas primitive
│   ├── HeatmapPrimitive.ts              # DOM Heatmap background, live projection & Iceberg/Pull markers
│   └── DrawingPrimitive.ts              # Interactive chart drawings & FRVP/AVP histogram primitive
└── components/
    ├── Header.tsx                       # Pair selector, timeframe, indicators & global settings bar
    ├── ChartContainer.tsx               # Chart lifecycle, HUD, crosshair sync & stream bindings
    ├── OrderflowSidebar.tsx             # Throttled L2 DOM ladder and Time & Sales Live Tape
    ├── LeftDrawingToolbar.tsx           # Drawing tool selector, magnet, lock & visibility controls
    ├── FloatingDrawingBar.tsx           # Quick toolbar for selected drawing styles & actions
    ├── DrawingSettingsModal.tsx         # Detailed drawing geometry, style & visibility modal
    ├── IndicatorSettingsModal.tsx       # Configuration modal for Footprint, Heatmap, Iceberg, VWAP & Big Trades
    ├── SettingsModal.tsx                # Chart appearance, candles, scales & trading theme settings
    ├── SymbolSearchModal.tsx            # Futures pair search & switcher modal
    └── TvColorPicker.tsx                # Figma/TradingView-style color picker with Transparent toggle
```

## License & Attribution

- Charting engine powered by [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/) (Apache License 2.0).
- Market data streamed via Binance Futures Public API & WebSocket.
