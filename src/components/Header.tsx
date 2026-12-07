import React from "react";
import { Activity, Layers, BarChart2, Filter } from "lucide-react";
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

  const setSymbol = useTerminalStore((s) => s.setSymbol);
  const setTimeframe = useTerminalStore((s) => s.setTimeframe);
  const setTickSize = useTerminalStore((s) => s.setTickSize);
  const setBigTradeThreshold = useTerminalStore((s) => s.setBigTradeThreshold);
  const toggleFootprint = useTerminalStore((s) => s.toggleFootprint);
  const toggleDeltaHistogram = useTerminalStore((s) => s.toggleDeltaHistogram);

  const statusMeta = {
    connected: {
      dot: "bg-emerald-500",
      text: "text-emerald-400",
      label: "BINANCE FUTURES LIVE",
    },
    connecting: {
      dot: "bg-amber-500 animate-pulse",
      text: "text-amber-400",
      label: "CONNECTING...",
    },
    disconnected: {
      dot: "bg-rose-500",
      text: "text-rose-400",
      label: "RECONNECTING",
    },
  }[connectionStatus];

  return (
    <header className="flex h-11 shrink-0 items-center justify-between border-b border-zinc-800 bg-zinc-950 px-3 font-mono text-xs select-none">
      {/* Kiri: Brand + Pair + Timeframe + Tick Size */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 border-r border-zinc-800 pr-3">
          <Activity className="h-3.5 w-3.5 text-emerald-400" />
          <span className="font-bold tracking-wider text-zinc-100">
            ORDERFLOW<span className="text-zinc-500">.TERM</span>
          </span>
        </div>

        {/* Pair Selector */}
        <div className="flex border border-zinc-800 bg-zinc-900/60">
          {PAIRS.map((p) => (
            <button
              key={p}
              onClick={() => setSymbol(p)}
              className={`px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                symbol === p
                  ? "bg-zinc-100 text-zinc-950"
                  : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              }`}
            >
              {p.replace("USDT", "")}
            </button>
          ))}
        </div>

        {/* Timeframe Selector */}
        <div className="flex border border-zinc-800 bg-zinc-900/60">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              onClick={() => setTimeframe(tf)}
              className={`px-2 py-1 text-[11px] transition-colors ${
                timeframe === tf
                  ? "bg-zinc-800 font-semibold text-emerald-400"
                  : "text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200"
              }`}
            >
              {tf}
            </button>
          ))}
        </div>

        {/* Footprint Tick Size */}
        <div className="flex items-center gap-1.5 border-l border-zinc-800 pl-3">
          <span className="text-[11px] text-zinc-500">TICK</span>
          <select
            value={tickSize}
            onChange={(e) => setTickSize(Number(e.target.value))}
            className="border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 outline-none focus:border-zinc-600"
          >
            {TICK_OPTIONS[symbol].map((val) => (
              <option key={val} value={val}>
                {val}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Kanan: Layer Toggles + Big Trade Filter + WS Status */}
      <div className="flex items-center gap-3">
        {/* Toggle Indikator */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={toggleFootprint}
            className={`flex items-center gap-1.5 border px-2.5 py-1 text-[11px] transition-colors ${
              showFootprint
                ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                : "border-zinc-800 bg-zinc-900/50 text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <Layers className="h-3 w-3" />
            <span>FOOTPRINT</span>
          </button>

          <button
            onClick={toggleDeltaHistogram}
            className={`flex items-center gap-1.5 border px-2.5 py-1 text-[11px] transition-colors ${
              showDeltaHistogram
                ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                : "border-zinc-800 bg-zinc-900/50 text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <BarChart2 className="h-3 w-3" />
            <span>DELTA</span>
          </button>
        </div>

        {/* Big Trade Filter */}
        <div className="flex items-center gap-1.5 border-l border-zinc-800 pl-3">
          <Filter className="h-3 w-3 text-zinc-500" />
          <span className="text-[11px] text-zinc-500">BIG</span>
          <select
            value={bigTradeThreshold}
            onChange={(e) => setBigTradeThreshold(Number(e.target.value))}
            className="border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-amber-400 outline-none focus:border-zinc-600"
          >
            {BIG_TRADE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Status Koneksi */}
        <div className="flex items-center gap-2 border-l border-zinc-800 pl-3">
          <span className={`h-2 w-2 ${statusMeta.dot}`} />
          <span
            className={`text-[10px] font-semibold tracking-wider ${statusMeta.text}`}
          >
            {statusMeta.label}
          </span>
        </div>
      </div>
    </header>
  );
};
