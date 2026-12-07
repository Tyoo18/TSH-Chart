import React, { useEffect, useState } from "react";
import { CandleAggregator } from "../core/CandleAggregator";
import { useTerminalStore } from "../store/useTerminalStore";
import type { AggTrade, OrderBookSnapshot, PairSymbol } from "../types/market";

interface OrderflowSidebarProps {
  aggregatorRef: React.MutableRefObject<CandleAggregator>;
  latestDepthRef: React.MutableRefObject<OrderBookSnapshot | null>;
}

const PRICE_DECIMALS: Record<PairSymbol, number> = {
  BTCUSDT: 1,
  ETHUSDT: 2,
  SOLUSDT: 2,
};

function formatTime(tsMs: number): string {
  return new Date(tsMs).toLocaleTimeString("en-GB", {
    timeZone: "Asia/Jakarta",
    hour12: false,
  });
}

function formatUsd(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(16, 185, 129, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const OrderflowSidebar: React.FC<OrderflowSidebarProps> = ({
  aggregatorRef,
  latestDepthRef,
}) => {
  const symbol = useTerminalStore((s) => s.symbol);
  const bigTradeThreshold = useTerminalStore((s) => s.bigTradeThreshold);
  const theme = useTerminalStore((s) => s.theme);

  const [depth, setDepth] = useState<OrderBookSnapshot | null>(null);
  const [trades, setTrades] = useState<AggTrade[]>([]);
  const [onlyBigTrades, setOnlyBigTrades] = useState(false);

  const decimals = PRICE_DECIMALS[symbol];

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (latestDepthRef.current) {
        setDepth(latestDepthRef.current);
      }
      setTrades([...aggregatorRef.current.getRecentTrades()]);
    }, 120);

    return () => clearInterval(timer);
  }, [aggregatorRef, latestDepthRef]);

  const asks = depth ? [...depth.asks].slice(0, 12).reverse() : [];
  const bids = depth ? depth.bids.slice(0, 12) : [];

  const totalAskQty = asks.reduce((acc, l) => acc + l.qty, 0);
  const totalBidQty = bids.reduce((acc, l) => acc + l.qty, 0);
  const totalBookQty = totalAskQty + totalBidQty;
  const bidRatioPct =
    totalBookQty > 0 ? (totalBidQty / totalBookQty) * 100 : 50;

  const maxLevelQty = Math.max(
    ...asks.map((a) => a.qty),
    ...bids.map((b) => b.qty),
    0.0001,
  );

  const bestAsk = asks.length > 0 ? asks[asks.length - 1].price : 0;
  const bestBid = bids.length > 0 ? bids[0].price : 0;
  const spread = bestAsk > 0 && bestBid > 0 ? bestAsk - bestBid : 0;

  const visibleTrades = onlyBigTrades
    ? trades.filter((t) => t.quoteQty >= bigTradeThreshold)
    : trades;

  return (
    <aside className="flex h-full w-80 shrink-0 flex-col border-l border-[#2a2e39] bg-[#131722] text-[11px] select-none">
      {/* BAGIAN 1: ORDER BOOK (DOM) */}
      <div className="flex flex-col border-b border-[#2a2e39]">
        <div className="flex items-center justify-between border-b border-[#2a2e39]/80 px-3 py-2">
          <span className="font-semibold tracking-wide text-zinc-200">
            Order Book
          </span>
          <span className="rounded bg-[#1e222d] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
            L2 · 100ms
          </span>
        </div>

        {/* Bar Imbalance Bid vs Ask */}
        <div className="border-b border-[#2a2e39]/60 px-3 py-2">
          <div className="mb-1.5 flex justify-between font-mono text-[10px] tabular-nums">
            <span style={{ color: theme.upColor }}>
              {bidRatioPct.toFixed(0)}% ({totalBidQty.toFixed(1)})
            </span>
            <span style={{ color: theme.downColor }}>
              ({totalAskQty.toFixed(1)}) {(100 - bidRatioPct).toFixed(0)}%
            </span>
          </div>
          <div
            className="flex h-1.5 w-full overflow-hidden rounded-xs"
            style={{ backgroundColor: hexToRgba(theme.downColor, 0.35) }}
          >
            <div
              className="h-full transition-all duration-150"
              style={{
                width: `${bidRatioPct}%`,
                backgroundColor: theme.upColor,
              }}
            />
          </div>
        </div>

        {/* Header Kolom DOM */}
        <div className="grid grid-cols-3 border-b border-[#2a2e39]/60 px-3 py-1 text-[10px] font-medium text-zinc-400">
          <span>Price</span>
          <span className="text-right">Size</span>
          <span className="text-right">Total</span>
        </div>

        {/* List Asks */}
        <div className="flex flex-col font-mono">
          {asks.map((level) => {
            const widthPct = Math.min(100, (level.qty / maxLevelQty) * 100);
            return (
              <div
                key={`ask-${level.price}`}
                className="relative grid grid-cols-3 items-center px-3 py-0.5 tabular-nums hover:bg-[#1e222d]/60"
              >
                <div
                  className="pointer-events-none absolute top-0 right-0 bottom-0"
                  style={{
                    width: `${widthPct}%`,
                    backgroundColor: hexToRgba(theme.downColor, 0.16),
                  }}
                />
                <span
                  className="relative z-10"
                  style={{ color: theme.downColor }}
                >
                  {level.price.toFixed(decimals)}
                </span>
                <span className="relative z-10 text-right text-zinc-200">
                  {level.qty.toFixed(3)}
                </span>
                <span className="relative z-10 text-right text-zinc-400">
                  {formatUsd(level.price * level.qty)}
                </span>
              </div>
            );
          })}
        </div>

        {/* Spread Bar */}
        <div className="flex items-center justify-between border-y border-[#2a2e39] bg-[#1e222d]/70 px-3 py-1 font-mono text-[10px]">
          <span className="font-semibold text-zinc-200">
            {bestBid > 0 ? bestBid.toFixed(decimals) : "—"}
          </span>
          <span className="text-zinc-400">
            Spread {spread.toFixed(decimals)}
          </span>
        </div>

        {/* List Bids */}
        <div className="flex flex-col font-mono">
          {bids.map((level) => {
            const widthPct = Math.min(100, (level.qty / maxLevelQty) * 100);
            return (
              <div
                key={`bid-${level.price}`}
                className="relative grid grid-cols-3 items-center px-3 py-0.5 tabular-nums hover:bg-[#1e222d]/60"
              >
                <div
                  className="pointer-events-none absolute top-0 right-0 bottom-0"
                  style={{
                    width: `${widthPct}%`,
                    backgroundColor: hexToRgba(theme.upColor, 0.14),
                  }}
                />
                <span
                  className="relative z-10"
                  style={{ color: theme.upColor }}
                >
                  {level.price.toFixed(decimals)}
                </span>
                <span className="relative z-10 text-right text-zinc-200">
                  {level.qty.toFixed(3)}
                </span>
                <span className="relative z-10 text-right text-zinc-400">
                  {formatUsd(level.price * level.qty)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* BAGIAN 2: TIME & SALES (LIVE TAPE) */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-[#2a2e39]/80 px-3 py-2">
          <span className="font-semibold tracking-wide text-zinc-200">
            Time & Sales
          </span>
          <button
            onClick={() => setOnlyBigTrades((v) => !v)}
            className={`rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
              onlyBigTrades
                ? "bg-[#2962ff]/20 text-[#2962ff]"
                : "bg-[#1e222d] text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {onlyBigTrades ? "Big Only" : "All Ticks"}
          </button>
        </div>

        {/* Header Kolom Tape */}
        <div className="grid grid-cols-12 border-b border-[#2a2e39]/60 px-3 py-1 text-[10px] font-medium text-zinc-400">
          <span className="col-span-3">Time</span>
          <span className="col-span-4">Price</span>
          <span className="col-span-2 text-right">Qty</span>
          <span className="col-span-3 text-right">Value</span>
        </div>

        {/* Stream Transaksi */}
        <div className="flex-1 overflow-y-auto font-mono">
          {visibleTrades.length === 0 ? (
            <div className="px-3 py-6 text-center text-[11px] text-zinc-500">
              Waiting for trades...
            </div>
          ) : (
            visibleTrades.map((t) => {
              const isBuy = !t.isBuyerMaker;
              const isBig = t.quoteQty >= bigTradeThreshold;
              const sideColor = isBuy ? theme.upColor : theme.downColor;

              return (
                <div
                  key={`${t.id}-${t.time}`}
                  className={`grid grid-cols-12 items-center border-b border-[#1e222d]/60 px-3 py-0.75 tabular-nums ${
                    isBig ? "font-semibold" : ""
                  }`}
                  style={
                    isBig
                      ? { backgroundColor: hexToRgba(sideColor, 0.18) }
                      : undefined
                  }
                >
                  <span className="col-span-3 text-[10px] text-zinc-500">
                    {formatTime(t.time)}
                  </span>
                  <span className="col-span-4" style={{ color: sideColor }}>
                    {t.price.toFixed(decimals)}
                  </span>
                  <span className="col-span-2 text-right text-zinc-200">
                    {t.qty.toFixed(3)}
                  </span>
                  <span
                    className={`col-span-3 text-right ${
                      isBig ? "text-amber-300" : "text-zinc-400"
                    }`}
                  >
                    {formatUsd(t.quoteQty)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
};
