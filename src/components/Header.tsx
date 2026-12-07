import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  BarChart2,
  Eye,
  EyeOff,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Settings,
  Trash2,
} from "lucide-react";
import {
  ALL_INDICATOR_CATALOG,
  useTerminalStore,
} from "../store/useTerminalStore";
import type { PairSymbol, Timeframe } from "../types/market";

const SYMBOLS: PairSymbol[] = ["BTCUSDT", "ETHUSDT", "SOLUSDT"];
const TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m", "1h"];

export const Header: React.FC = () => {
  const symbol = useTerminalStore((s) => s.symbol);
  const timeframe = useTerminalStore((s) => s.timeframe);
  const connectionStatus = useTerminalStore((s) => s.connectionStatus);
  const isSidebarOpen = useTerminalStore((s) => s.isSidebarOpen);
  const indicators = useTerminalStore((s) => s.indicators);
  const theme = useTerminalStore((s) => s.theme);

  const setSymbol = useTerminalStore((s) => s.setSymbol);
  const setTimeframe = useTerminalStore((s) => s.setTimeframe);
  const toggleSidebar = useTerminalStore((s) => s.toggleSidebar);
  const toggleSettings = useTerminalStore((s) => s.toggleSettings);
  const openIndicatorSettings = useTerminalStore(
    (s) => s.openIndicatorSettings,
  );
  const addIndicator = useTerminalStore((s) => s.addIndicator);
  const removeIndicator = useTerminalStore((s) => s.removeIndicator);
  const toggleIndicatorVisibility = useTerminalStore(
    (s) => s.toggleIndicatorVisibility,
  );

  const [indDropdownOpen, setIndDropdownOpen] = useState(false);
  const [showAddPicker, setShowAddPicker] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!indDropdownOpen) {
      setShowAddPicker(false);
      return;
    }

    const handleOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setIndDropdownOpen(false);
      }
    };

    window.addEventListener("mousedown", handleOutside);
    return () => window.removeEventListener("mousedown", handleOutside);
  }, [indDropdownOpen]);

  const availableToAdd = ALL_INDICATOR_CATALOG.filter(
    (item) => !indicators.some((active) => active.id === item.id),
  );

  const statusConfig = {
    connected: {
      dot: "bg-emerald-400",
      text: "text-emerald-400",
      label: "LIVE",
    },
    connecting: {
      dot: "bg-amber-400 animate-pulse",
      text: "text-amber-400",
      label: "SYNC",
    },
    disconnected: {
      dot: "bg-rose-500",
      text: "text-rose-400",
      label: "OFFLINE",
    },
  }[connectionStatus];

  return (
    <header
      style={{
        backgroundColor: theme.uiSurface,
        borderColor: theme.uiBorder,
      }}
      className="flex h-10 shrink-0 items-center justify-between border-b px-2.5 text-xs select-none"
    >
      {/* Kiri: Brand, Pair, Timeframe & Indicators Manager */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1.5 pr-1">
          <div
            className="flex h-6 w-6 items-center justify-center rounded border"
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
              color: theme.uiAccent,
            }}
          >
            <Activity className="h-3.5 w-3.5" />
          </div>
          <span className="font-semibold tracking-tight text-zinc-100">
            TSH-Chart
          </span>
        </div>

        <div className="h-4 w-px" style={{ backgroundColor: theme.uiBorder }} />

        {/* Symbol Switcher */}
        <div
          className="flex items-center rounded p-0.5"
          style={{ backgroundColor: theme.uiElevated }}
        >
          {SYMBOLS.map((sym) => {
            const active = symbol === sym;
            return (
              <button
                key={sym}
                onClick={() => setSymbol(sym)}
                className={`rounded px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                  active
                    ? "bg-white/10 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {sym}
              </button>
            );
          })}
        </div>

        <div className="h-4 w-px" style={{ backgroundColor: theme.uiBorder }} />

        {/* Timeframe Selector */}
        <div className="flex items-center gap-0.5">
          {TIMEFRAMES.map((tf) => {
            const active = timeframe === tf;
            return (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`rounded px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                  active
                    ? "text-white"
                    : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                }`}
                style={active ? { backgroundColor: theme.uiAccent } : undefined}
              >
                {tf}
              </button>
            );
          })}
        </div>

        <div className="h-4 w-px" style={{ backgroundColor: theme.uiBorder }} />

        {/* INDICATORS DROPDOWN (DeepCharts / TradingView Style) */}
        <div ref={dropdownRef} className="relative">
          <button
            onClick={() => setIndDropdownOpen((v) => !v)}
            className="flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:border-white/25 hover:bg-white/5"
            style={{
              backgroundColor: indDropdownOpen
                ? theme.uiElevated
                : "transparent",
              borderColor: indDropdownOpen ? theme.uiAccent : theme.uiBorder,
            }}
          >
            <BarChart2 className="h-3.5 w-3.5 text-zinc-400" />
            <span>Indicators</span>
            <span
              className="rounded px-1 font-mono text-[10px] text-zinc-300"
              style={{ backgroundColor: theme.uiElevated }}
            >
              {indicators.length}
            </span>
          </button>

          {indDropdownOpen && (
            <div
              className="absolute top-full left-0 z-50 mt-1.5 w-68.75 rounded-lg border p-2.5 shadow-2xl"
              style={{
                backgroundColor: theme.uiSurface,
                borderColor: theme.uiBorder,
              }}
            >
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="text-xs font-semibold text-zinc-100">
                  Indicators
                </span>
                <span className="font-mono text-[10px] text-zinc-400">
                  Chart Area 1
                </span>
              </div>

              {/* Daftar Indikator Aktif */}
              <div className="space-y-1">
                {indicators.length === 0 ? (
                  <div className="rounded border border-dashed border-white/10 py-4 text-center text-[11px] text-zinc-500">
                    No active indicators
                  </div>
                ) : (
                  indicators.map((ind) => (
                    <div
                      key={ind.id}
                      className="flex items-center justify-between rounded-md px-2 py-1.5 transition-colors hover:bg-white/5"
                      style={{ backgroundColor: theme.uiElevated }}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => removeIndicator(ind.id)}
                          title="Remove indicator"
                          className="text-rose-400/80 transition-colors hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        <span
                          className={`truncate text-[11px] font-medium ${
                            ind.visible
                              ? "text-zinc-100"
                              : "text-zinc-500 line-through"
                          }`}
                        >
                          {ind.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 pl-2">
                        <button
                          type="button"
                          onClick={() => {
                            openIndicatorSettings(ind.id);
                            setIndDropdownOpen(false);
                          }}
                          title={`${ind.name} settings`}
                          className="rounded p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
                        >
                          <Settings className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleIndicatorVisibility(ind.id)}
                          title={ind.visible ? "Hide" : "Show"}
                          className="rounded p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
                        >
                          {ind.visible ? (
                            <Eye className="h-3.5 w-3.5 text-zinc-200" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5 text-zinc-500" />
                          )}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Tombol Add Indicator */}
              <div
                className="mt-2.5 border-t pt-2.5"
                style={{ borderColor: theme.uiBorder }}
              >
                {!showAddPicker ? (
                  <button
                    type="button"
                    disabled={availableToAdd.length === 0}
                    onClick={() => setShowAddPicker(true)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                    style={{ backgroundColor: theme.uiAccent }}
                  >
                    <span>
                      {availableToAdd.length === 0
                        ? "All indicators active"
                        : "Add indicator"}
                    </span>
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <div className="space-y-1">
                    <div className="mb-1 flex items-center justify-between px-1 text-[10px] text-zinc-400">
                      <span>Available indicators</span>
                      <button
                        type="button"
                        onClick={() => setShowAddPicker(false)}
                        className="text-zinc-300 hover:underline"
                      >
                        Back
                      </button>
                    </div>
                    {availableToAdd.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          addIndicator(item.id);
                          setShowAddPicker(false);
                        }}
                        className="flex w-full flex-col items-start rounded border p-2 text-left transition-colors hover:border-white/30"
                        style={{
                          backgroundColor: theme.uiElevated,
                          borderColor: theme.uiBorder,
                        }}
                      >
                        <span className="text-[11px] font-semibold text-zinc-100">
                          {item.name}
                        </span>
                        <span className="mt-0.5 text-[10px] leading-tight text-zinc-400">
                          {item.description}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Kanan: Status, Chart Settings & Toggle Sidebar */}
      <div className="flex items-center gap-2">
        <div
          className="flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px]"
          style={{
            backgroundColor: theme.uiElevated,
            borderColor: theme.uiBorder,
          }}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${statusConfig.dot}`} />
          <span className={statusConfig.text}>{statusConfig.label}</span>
        </div>

        <button
          onClick={toggleSettings}
          title="Chart Appearance Settings"
          className="flex h-7 w-7 items-center justify-center rounded border text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
          style={{
            backgroundColor: theme.uiElevated,
            borderColor: theme.uiBorder,
          }}
        >
          <Settings className="h-3.5 w-3.5" />
        </button>

        <button
          onClick={toggleSidebar}
          title={
            isSidebarOpen ? "Hide Orderflow Panel" : "Show Orderflow Panel"
          }
          className="flex h-7 w-7 items-center justify-center rounded border text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
          style={{
            backgroundColor: theme.uiElevated,
            borderColor: theme.uiBorder,
          }}
        >
          {isSidebarOpen ? (
            <PanelRightClose className="h-3.5 w-3.5" />
          ) : (
            <PanelRightOpen className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </header>
  );
};
