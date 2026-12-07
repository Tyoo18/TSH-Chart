import React from "react";
import {
  Activity,
  BarChart2,
  Layers,
  PanelRight,
  Settings,
  SlidersHorizontal,
} from "lucide-react";
import { useTerminalStore } from "../store/useTerminalStore";
import type { PairSymbol, Timeframe } from "../types/market";

const PAIRS: PairSymbol[] = ["BTCUSDT", "ETHUSDT", "SOLUSDT"];
const TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m", "1h"];

const TICK_OPTIONS: Record<PairSymbol, number[]> = {
  BTCUSDT: [5, 10, 25, 50],
  ETHUSDT: [0.5, 1, 2.5, 5],
  SOLUSDT: [0.05, 0.1, 0.25, 0.5],
};

const BIG_TRADE_OPTIONS = [
  { label: "$10K", value: 10000 },
  { label: "$25K", value: 25000 },
  { label: "$50K", value: 50000 },
  { label: "$100K", value: 100000 },
  { label: "$250K", value: 250000 },
];

export const Header: React.FC = () => {
  const symbol = useTerminalStore((s) => s.symbol);
  const timeframe = useTerminalStore((s) => s.timeframe);
  const tickSize = useTerminalStore((s) => s.tickSize);
  const bigTradeThreshold = useTerminalStore((s) => s.bigTradeThreshold);
  const showFootprint = useTerminalStore((s) => s.showFootprint);
  const showDeltaHistogram = useTerminalStore((s) => s.showDeltaHistogram);
  const connectionStatus = useTerminalStore((s) => s.connectionStatus);
  const isSidebarOpen = useTerminalStore((s) => s.isSidebarOpen);
  const theme = useTerminalStore((s) => s.theme);

  const setSymbol = useTerminalStore((s) => s.setSymbol);
  const setTimeframe = useTerminalStore((s) => s.setTimeframe);
  const setTickSize = useTerminalStore((s) => s.setTickSize);
  const setBigTradeThreshold = useTerminalStore((s) => s.setBigTradeThreshold);
  const toggleFootprint = useTerminalStore((s) => s.toggleFootprint);
  const toggleDeltaHistogram = useTerminalStore((s) => s.toggleDeltaHistogram);
  const toggleSettings = useTerminalStore((s) => s.toggleSettings);
  const toggleSidebar = useTerminalStore((s) => s.toggleSidebar);

  const statusMeta = {
    connected: {
      dot: "bg-emerald-400",
      text: "text-zinc-300",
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
      label: "RETRY",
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
      {/* Kiri: Brand + Pair + Timeframe + Indicators */}
      <div className="flex items-center gap-1.5">
        {/* Brand Logo */}
        <div className="flex items-center gap-1.5 pr-2">
          <div className="flex h-6 w-6 items-center justify-center rounded bg-[#2962ff]/15 text-[#2962ff]">
            <Activity className="h-3.5 w-3.5" />
          </div>
          <span className="font-semibold tracking-tight text-zinc-100">
            TSH-Chart
          </span>
        </div>

        <div className="h-4 w-px bg-[#2a2e39]" />

        {/* Symbol Selector ala TV */}
        <div className="flex items-center gap-0.5 rounded bg-[#1e222d]/60 p-0.5">
          {PAIRS.map((p) => (
            <button
              key={p}
              onClick={() => setSymbol(p)}
              className={`rounded px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                symbol === p
                  ? "bg-[#2a2e39] text-zinc-100"
                  : "text-zinc-400 hover:bg-[#1e222d] hover:text-zinc-200"
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="h-4 w-px bg-[#2a2e39]" />

        {/* Timeframe Selector ala TV */}
        <div className="flex items-center gap-0.5">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              onClick={() => setTimeframe(tf)}
              className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                timeframe === tf
                  ? "bg-[#2962ff]/15 font-semibold text-[#2962ff]"
                  : "text-zinc-400 hover:bg-[#1e222d] hover:text-zinc-200"
              }`}
            >
              {tf}
            </button>
          ))}
        </div>

        <div className="h-4 w-px bg-[#2a2e39]" />

        {/* Indicators / Orderflow Layers */}
        <div className="flex items-center gap-1">
          <button
            onClick={toggleFootprint}
            className={`flex items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
              showFootprint
                ? "bg-[#1e222d] text-zinc-100"
                : "text-zinc-400 hover:bg-[#1e222d] hover:text-zinc-200"
            }`}
          >
            <Layers
              className={`h-3.5 w-3.5 ${
                showFootprint ? "text-[#2962ff]" : "text-zinc-500"
              }`}
            />
            <span>Footprint</span>
          </button>

          <button
            onClick={toggleDeltaHistogram}
            className={`flex items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
              showDeltaHistogram
                ? "bg-[#1e222d] text-zinc-100"
                : "text-zinc-400 hover:bg-[#1e222d] hover:text-zinc-200"
            }`}
          >
            <BarChart2
              className={`h-3.5 w-3.5 ${
                showDeltaHistogram ? "text-[#2962ff]" : "text-zinc-500"
              }`}
            />
            <span>Delta</span>
          </button>
        </div>

        <div className="h-4 w-px bg-[#2a2e39]" />

        {/* Tick Bin & Big Trade Filter */}
        <div className="flex items-center gap-2 pl-1">
          <div className="flex items-center gap-1 text-[11px] text-zinc-400">
            <span>Tick</span>
            <select
              value={tickSize}
              onChange={(e) => setTickSize(Number(e.target.value))}
              className="cursor-pointer rounded bg-[#1e222d] px-1.5 py-0.5 font-mono text-[11px] text-zinc-200 outline-none hover:bg-[#2a2e39]"
            >
              {TICK_OPTIONS[symbol].map((val) => (
                <option key={val} value={val}>
                  {val}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 text-[11px] text-zinc-400">
            <SlidersHorizontal className="h-3 w-3 text-zinc-500" />
            <span>Big</span>
            <select
              value={bigTradeThreshold}
              onChange={(e) => setBigTradeThreshold(Number(e.target.value))}
              className="cursor-pointer rounded bg-[#1e222d] px-1.5 py-0.5 font-mono text-[11px] text-zinc-200 outline-none hover:bg-[#2a2e39]"
            >
              {BIG_TRADE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Kanan: Status Feed + Settings Gear + Toggle Right Panel */}
      <div className="flex items-center gap-1.5">
        <div className="flex items-center gap-1.5 rounded bg-[#1e222d]/70 px-2 py-1 font-mono text-[10px]">
          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
          <span className={statusMeta.text}>{statusMeta.label}</span>
        </div>

        <div className="h-4 w-px bg-[#2a2e39]" />

        <button
          onClick={toggleSettings}
          title="Chart Appearance Settings"
          className="rounded p-1.5 text-zinc-400 transition-colors hover:bg-[#1e222d] hover:text-zinc-100"
        >
          <Settings className="h-4 w-4" />
        </button>

        <button
          onClick={toggleSidebar}
          title="Toggle Orderbook & Tape Panel"
          className={`rounded p-1.5 transition-colors ${
            isSidebarOpen
              ? "bg-[#2962ff]/15 text-[#2962ff]"
              : "text-zinc-400 hover:bg-[#1e222d] hover:text-zinc-100"
          }`}
        >
          <PanelRight className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};
