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
  const d = new Date(tsMs);
  return d.toTimeString().slice(0, 8);
}

function formatUsd(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

export const OrderflowSidebar: React.FC<OrderflowSidebarProps> = ({
  aggregatorRef,
  latestDepthRef,
}) => {
  const symbol = useTerminalStore((s) => s.symbol);
  const bigTradeThreshold = useTerminalStore((s) => s.bigTradeThreshold);

  const [depth, setDepth] = useState<OrderBookSnapshot | null>(null);
  const [trades, setTrades] = useState<AggTrade[]>([]);
  const [onlyBigTrades, setOnlyBigTrades] = useState(false);

  const decimals = PRICE_DECIMALS[symbol];

  // Throttled UI sync (120ms ~ 8fps) agar React tidak re-render tiap tick
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (latestDepthRef.current) {
        setDepth(latestDepthRef.current);
      }
      setTrades([...aggregatorRef.current.getRecentTrades()]);
    }, 120);

    return () => clearInterval(timer);
  }, [aggregatorRef, latestDepthRef]);

  // Ambil 12 level teratas untuk DOM ringkas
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
    <aside className="flex h-full w-80 shrink-0 flex-col border-l border-zinc-800 bg-zinc-950 font-mono text-[11px] select-none">
      {/* BAGIAN 1: ORDER BOOK (DOM) */}
      <div className="flex flex-col border-b border-zinc-800">
        <div className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-900/50 px-2.5 py-1.5">
          <span className="font-semibold tracking-wider text-zinc-200">
            DOM · ORDER BOOK
          </span>
          <span className="text-[10px] text-zinc-500">L2 100ms</span>
        </div>

        {/* Bar Imbalance Bid vs Ask */}
        <div className="border-b border-zinc-800/60 px-2.5 py-1.5">
          <div className="mb-1 flex justify-between text-[10px]">
            <span className="text-emerald-400">
              BID {bidRatioPct.toFixed(0)}% ({totalBidQty.toFixed(1)})
            </span>
            <span className="text-rose-400">
              ({totalAskQty.toFixed(1)}) {(100 - bidRatioPct).toFixed(0)}% ASK
            </span>
          </div>
          <div className="flex h-1.5 w-full overflow-hidden bg-rose-500/40">
            <div
              className="h-full bg-emerald-500 transition-all duration-150"
              style={{ width: `${bidRatioPct}%` }}
            />
          </div>
        </div>

        {/* Header Kolom DOM */}
        <div className="grid grid-cols-3 border-b border-zinc-800/60 px-2.5 py-1 text-[10px] text-zinc-500">
          <span>PRICE</span>
          <span className="text-right">SIZE</span>
          <span className="text-right">TOTAL ($)</span>
        </div>

        {/* List Asks (Merah - dari tinggi ke rendah mendekati spread) */}
        <div className="flex flex-col">
          {asks.map((level) => {
            const widthPct = Math.min(100, (level.qty / maxLevelQty) * 100);
            return (
              <div
                key={`ask-${level.price}`}
                className="relative grid grid-cols-3 items-center px-2.5 py-0.5 tabular-nums"
              >
                <div
                  className="pointer-events-none absolute top-0 right-0 bottom-0 bg-rose-500/15"
                  style={{ width: `${widthPct}%` }}
                />
                <span className="relative z-10 text-rose-400">
                  {level.price.toFixed(decimals)}
                </span>
                <span className="relative z-10 text-right text-zinc-200">
                  {level.qty.toFixed(3)}
                </span>
                <span className="relative z-10 text-right text-zinc-500">
                  {formatUsd(level.price * level.qty)}
                </span>
              </div>
            );
          })}
        </div>

        {/* Spread Bar */}
        <div className="flex items-center justify-between border-y border-zinc-800 bg-zinc-900/80 px-2.5 py-1 text-[10px]">
          <span className="font-semibold text-zinc-300">
            {bestBid > 0 ? bestBid.toFixed(decimals) : "—"}
          </span>
          <span className="text-zinc-500">
            SPREAD: {spread.toFixed(decimals)}
          </span>
        </div>

        {/* List Bids (Hijau - dari tertinggi ke rendah) */}
        <div className="flex flex-col">
          {bids.map((level) => {
            const widthPct = Math.min(100, (level.qty / maxLevelQty) * 100);
            return (
              <div
                key={`bid-${level.price}`}
                className="relative grid grid-cols-3 items-center px-2.5 py-0.5 tabular-nums"
              >
                <div
                  className="pointer-events-none absolute top-0 right-0 bottom-0 bg-emerald-500/15"
                  style={{ width: `${widthPct}%` }}
                />
                <span className="relative z-10 text-emerald-400">
                  {level.price.toFixed(decimals)}
                </span>
                <span className="relative z-10 text-right text-zinc-200">
                  {level.qty.toFixed(3)}
                </span>
                <span className="relative z-10 text-right text-zinc-500">
                  {formatUsd(level.price * level.qty)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* BAGIAN 2: TIME & SALES (LIVE TAPE) */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-900/50 px-2.5 py-1.5">
          <span className="font-semibold tracking-wider text-zinc-200">
            TIME & SALES
          </span>
          <button
            onClick={() => setOnlyBigTrades((v) => !v)}
            className={`border px-1.5 py-0.5 text-[10px] transition-colors ${
              onlyBigTrades
                ? "border-amber-500/60 bg-amber-500/15 text-amber-300"
                : "border-zinc-800 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {onlyBigTrades ? "BIG ONLY" : "ALL TICKS"}
          </button>
        </div>

        {/* Header Kolom Tape */}
        <div className="grid grid-cols-12 border-b border-zinc-800/60 px-2.5 py-1 text-[10px] text-zinc-500">
          <span className="col-span-3">TIME</span>
          <span className="col-span-4">PRICE</span>
          <span className="col-span-2 text-right">QTY</span>
          <span className="col-span-3 text-right">VALUE</span>
        </div>

        {/* Stream Transaksi */}
        <div className="flex-1 overflow-y-auto">
          {visibleTrades.length === 0 ? (
            <div className="px-2.5 py-4 text-center text-[10px] text-zinc-600">
              Menunggu aliran transaksi...
            </div>
          ) : (
            visibleTrades.map((t) => {
              const isBuy = !t.isBuyerMaker;
              const isBig = t.quoteQty >= bigTradeThreshold;

              return (
                <div
                  key={`${t.id}-${t.time}`}
                  className={`grid grid-cols-12 items-center border-b border-zinc-900/70 px-2.5 py-[2.5px] tabular-nums ${
                    isBig
                      ? isBuy
                        ? "bg-emerald-500/20 font-semibold"
                        : "bg-rose-500/20 font-semibold"
                      : ""
                  }`}
                >
                  <span className="col-span-3 text-[10px] text-zinc-500">
                    {formatTime(t.time)}
                  </span>
                  <span
                    className={`col-span-4 ${
                      isBuy ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {t.price.toFixed(decimals)}
                  </span>
                  <span className="col-span-2 text-right text-zinc-300">
                    {t.qty.toFixed(3)}
                  </span>
                  <span
                    className={`col-span-3 text-right ${
                      isBig ? "text-amber-300" : "text-zinc-500"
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
