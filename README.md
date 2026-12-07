# TSH-Chart

Real-time crypto orderflow & charting web terminal built with **React**, **TypeScript**, **Tailwind CSS**, and **TradingView Lightweight Charts**.

Designed with a decoupled non-React market data engine (`CandleAggregator` + WebSocket stream) to process high-frequency `aggTrade` and L2 `depth` streams at 60fps without UI frame drops.

## Features (v0.1.0 — MVP)

- **Real-Time Candlestick & Net Delta:** Live OHLC aggregation and per-bar Buy/Sell Delta + Cumulative Volume Delta (CVD) sourced from Binance USDT-M Futures.
- **Orderflow Footprint Overlay:** Custom `ISeriesPrimitive` renderer displaying per-price-bin `Sell × Buy` volume clusters, candle Point of Control (POC) highlights, and `3:1` Diagonal Imbalance detection upon zooming in.
- **L2 Order Book (DOM):** 100ms real-time depth ladder with Bid/Ask liquidity imbalance bar and spread tracker.
- **Time & Sales (Live Tape):** Aggressor-colored trade feed with configurable Big Trade USD threshold highlights and filtering.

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

```
src/
├── types/market.ts              # Data contracts for ticks, order book, and footprint bins
├── store/useTerminalStore.ts    # UI configuration state (Zustand)
├── core/
│   ├── BinanceStream.ts         # REST historical loader & auto-reconnecting WebSocket client
│   └── CandleAggregator.ts      # Off-React tick-to-candle, footprint bin & imbalance engine
├── plugins/
│   └── FootprintPrimitive.ts    # Lightweight Charts custom canvas primitive
└── components/
    ├── Header.tsx               # Pair, timeframe, tick size, and filter controls
    ├── ChartContainer.tsx       # Chart lifecycle, HUD, and stream bindings
    └── OrderflowSidebar.tsx     # Throttled DOM ladder and Live Tape
```

## License & Attribution

- Charting engine powered by [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/) (Apache License 2.0).
- Market data streamed via Binance Futures Public API & WebSocket.
