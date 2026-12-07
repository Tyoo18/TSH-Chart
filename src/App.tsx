import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChartContainer } from "./components/ChartContainer";
import { Header } from "./components/Header";
import { OrderflowSidebar } from "./components/OrderflowSidebar";
import { SettingsModal } from "./components/SettingsModal";
import { CandleAggregator } from "./core/CandleAggregator";
import { useTerminalStore } from "./store/useTerminalStore";
import type { OrderBookSnapshot } from "./types/market";

function getWibClock(): string {
  return new Date().toLocaleTimeString("en-GB", {
    timeZone: "Asia/Jakarta",
    hour12: false,
  });
}

export const App: React.FC = () => {
  const symbol = useTerminalStore((s) => s.symbol);
  const isSidebarOpen = useTerminalStore((s) => s.isSidebarOpen);

  const aggregatorRef = useRef<CandleAggregator>(
    new CandleAggregator(
      useTerminalStore.getState().timeframe,
      useTerminalStore.getState().tickSize,
    ),
  );
  const latestDepthRef = useRef<OrderBookSnapshot | null>(null);
  const [clock, setClock] = useState<string>(getWibClock);

  useEffect(() => {
    latestDepthRef.current = null;
  }, [symbol]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(getWibClock());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleDepthUpdate = useCallback((depth: OrderBookSnapshot) => {
    latestDepthRef.current = depth;
  }, []);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#131722] text-zinc-100">
      <Header />

      <main className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <ChartContainer
              aggregatorRef={aggregatorRef}
              onDepthUpdate={handleDepthUpdate}
            />
          </div>

          {/* Bottom Status Bar ala TradingView */}
          <footer className="flex h-7 shrink-0 items-center justify-between border-t border-[#2a2e39] bg-[#131722] px-3 text-[11px] text-zinc-400 select-none">
            <span className="font-medium text-zinc-300">
              TSH-Chart{" "}
              <span className="font-normal text-zinc-500">
                · Engine by TradingView Lightweight Charts
              </span>
            </span>
            <span className="font-mono tabular-nums text-zinc-300">
              {clock} (UTC+7)
            </span>
          </footer>
        </div>

        {isSidebarOpen && (
          <OrderflowSidebar
            aggregatorRef={aggregatorRef}
            latestDepthRef={latestDepthRef}
          />
        )}
      </main>

      <SettingsModal />
    </div>
  );
};

export default App;
