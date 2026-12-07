import React, { useCallback, useEffect, useRef } from "react";
import { ChartContainer } from "./components/ChartContainer";
import { Header } from "./components/Header";
import { OrderflowSidebar } from "./components/OrderflowSidebar";
import { CandleAggregator } from "./core/CandleAggregator";
import { useTerminalStore } from "./store/useTerminalStore";
import type { OrderBookSnapshot } from "./types/market";

export const App: React.FC = () => {
  const symbol = useTerminalStore((s) => s.symbol);

  const aggregatorRef = useRef<CandleAggregator>(
    new CandleAggregator(
      useTerminalStore.getState().timeframe,
      useTerminalStore.getState().tickSize,
    ),
  );
  const latestDepthRef = useRef<OrderBookSnapshot | null>(null);

  // Bersihkan snapshot DOM lama saat ganti pair
  useEffect(() => {
    latestDepthRef.current = null;
  }, [symbol]);

  const handleDepthUpdate = useCallback((depth: OrderBookSnapshot) => {
    latestDepthRef.current = depth;
  }, []);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <Header />
      <main className="flex min-h-0 flex-1 overflow-hidden">
        <div className="min-w-0 flex-1">
          <ChartContainer
            aggregatorRef={aggregatorRef}
            onDepthUpdate={handleDepthUpdate}
          />
        </div>
        <OrderflowSidebar
          aggregatorRef={aggregatorRef}
          latestDepthRef={latestDepthRef}
        />
      </main>
    </div>
  );
};

export default App;
