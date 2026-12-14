import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChartContainer } from "./components/ChartContainer";
import { Header } from "./components/Header";
import { IndicatorSettingsModal } from "./components/IndicatorSettingsModal";
import { LeftDrawingToolbar } from "./components/LeftDrawingToolbar";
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

const WibClock: React.FC = () => {
  const [clock, setClock] = useState<string>(getWibClock);
  const theme = useTerminalStore((s) => s.theme);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(getWibClock());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <span
      className="font-mono tabular-nums"
      style={{ color: theme.uiTextSecondary }}
    >
      {clock} (UTC+7)
    </span>
  );
};

export const App: React.FC = () => {
  const symbol = useTerminalStore((s) => s.symbol);
  const showDomPanel = useTerminalStore((s) => s.showDomPanel);
  const showTapePanel = useTerminalStore((s) => s.showTapePanel);
  const isRightPanelOpen = showDomPanel || showTapePanel;
  const setSidebarWidth = useTerminalStore((s) => s.setSidebarWidth);
  const theme = useTerminalStore((s) => s.theme);

  const aggregatorRef = useRef<CandleAggregator>(
    new CandleAggregator(
      useTerminalStore.getState().timeframe,
      useTerminalStore.getState().footprint.tickSize,
      useTerminalStore.getState().symbol,
    ),
  );
  const latestDepthRef = useRef<OrderBookSnapshot | null>(null);

  useEffect(() => {
    latestDepthRef.current = null;
  }, [symbol]);

  const handleDepthUpdate = useCallback((depth: OrderBookSnapshot) => {
    latestDepthRef.current = depth;
  }, []);

  const handleSidebarResizeDown = (e: React.PointerEvent) => {
    e.preventDefault();
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (moveEvent: PointerEvent) => {
      const state = useTerminalStore.getState();
      const rawWidth = window.innerWidth - moveEvent.clientX;
      const nextWidth =
        state.showDomPanel && state.showTapePanel
          ? Math.round(rawWidth / 2)
          : rawWidth;
      setSidebarWidth(nextWidth);
    };

    const onUp = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div
      style={{
        backgroundColor: theme.uiSurface,
        color: theme.uiTextPrimary,
      }}
      data-tsh-workspace
      className="flex h-dvh w-screen flex-col overflow-hidden"
    >
      <Header />

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <LeftDrawingToolbar />

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <ChartContainer
              aggregatorRef={aggregatorRef}
              onDepthUpdate={handleDepthUpdate}
            />
          </div>

          <footer
            data-tsh-footer
            style={{
              backgroundColor: theme.uiSurface,
              borderColor: theme.uiBorder,
              color: theme.uiTextMuted,
            }}
            className="hidden h-7 shrink-0 items-center justify-between border-t px-3 text-[11px] select-none md:flex"
          >
            <span
              className="font-medium"
              style={{ color: theme.uiTextSecondary }}
            >
              TSH-Chart{" "}
              <span
                className="font-normal"
                style={{ color: theme.uiTextMuted }}
              >
                · Engine by TradingView Lightweight Charts
              </span>
            </span>
            <WibClock />
          </footer>
        </div>

        {isRightPanelOpen && (
          <>
            <div
              onPointerDown={handleSidebarResizeDown}
              title="Drag to resize sidebar width"
              style={{ backgroundColor: theme.uiBorder }}
              className="relative hidden w-px shrink-0 cursor-col-resize transition-colors before:absolute before:inset-y-0 before:-left-1 before:w-2.5 before:content-[''] hover:bg-zinc-400 md:block"
            />
            <OrderflowSidebar
              aggregatorRef={aggregatorRef}
              latestDepthRef={latestDepthRef}
            />
          </>
        )}
      </main>

      <SettingsModal />
      <IndicatorSettingsModal />
    </div>
  );
};

export default App;
