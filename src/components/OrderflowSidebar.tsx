import React, { useEffect, useRef, useState } from "react";
import { CandleAggregator } from "../core/CandleAggregator";
import { useTerminalStore } from "../store/useTerminalStore";
import type { AggTrade, OrderBookSnapshot } from "../types/market";

interface OrderflowSidebarProps {
  aggregatorRef: React.MutableRefObject<CandleAggregator>;
  latestDepthRef: React.MutableRefObject<OrderBookSnapshot | null>;
}

function getPriceDecimals(symbol: string, referencePrice?: number): number {
  const upper = symbol.toUpperCase();
  if (upper === "XAGUSDT") return 3;
  if (upper === "BTCUSDT") return 1;
  if (
    upper === "ETHUSDT" ||
    upper === "SOLUSDT" ||
    upper === "XAUUSDT" ||
    upper === "PAXGUSDT" ||
    upper === "BNBUSDT"
  ) {
    return 2;
  }
  if (referencePrice !== undefined && referencePrice > 0) {
    if (referencePrice >= 100) return 2;
    if (referencePrice >= 1) return 3;
    if (referencePrice >= 0.01) return 5;
    return 7;
  }
  return 2;
}

function formatQty(qty: number): string {
  if (qty >= 1000) return qty.toFixed(0);
  if (qty >= 10) return qty.toFixed(2);
  return qty.toFixed(3);
}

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
  if (hex === "transparent" || hex === "rgba(0,0,0,0)") return "rgba(0,0,0,0)";
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(16, 185, 129, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const OrderflowSidebar: React.FC<OrderflowSidebarProps> = React.memo(
  ({ aggregatorRef, latestDepthRef }) => {
    const symbol = useTerminalStore((s) => s.symbol);
    const bigTrades = useTerminalStore((s) => s.bigTrades);
    const sidebarWidth = useTerminalStore((s) => s.sidebarWidth);
    const domHeightPct = useTerminalStore((s) => s.domHeightPct);
    const setDomHeightPct = useTerminalStore((s) => s.setDomHeightPct);
    const theme = useTerminalStore((s) => s.theme);

    const asideRef = useRef<HTMLElement | null>(null);
    const lastDepthRef = useRef<OrderBookSnapshot | null>(null);
    const lastTopTradeSigRef = useRef<string>("");

    const [depth, setDepth] = useState<OrderBookSnapshot | null>(null);
    const [visibleTrades, setVisibleTrades] = useState<AggTrade[]>([]);
    const [onlyBigTrades, setOnlyBigTrades] = useState(false);

    const refPrice =
      depth?.bids?.[0]?.price ??
      depth?.asks?.[0]?.price ??
      visibleTrades[0]?.price;
    const decimals = getPriceDecimals(symbol, refPrice);

    useEffect(() => {
      lastTopTradeSigRef.current = "";

      const syncTape = () => {
        const nextDepth = latestDepthRef.current;
        if (nextDepth && nextDepth !== lastDepthRef.current) {
          lastDepthRef.current = nextDepth;
          setDepth(nextDepth);
        }

        const list = onlyBigTrades
          ? aggregatorRef.current.getBigTrades(
              bigTrades.filterMin,
              bigTrades.filterMax,
              bigTrades.inputMode,
              60,
            )
          : aggregatorRef.current.getRecentTrades().slice(0, 60);

        const top = list[0];
        const nextSig = top
          ? `${onlyBigTrades ? "B" : "A"}-${top.id}-${top.time}-${list.length}`
          : `${onlyBigTrades ? "B" : "A"}-empty`;
        if (nextSig !== lastTopTradeSigRef.current) {
          lastTopTradeSigRef.current = nextSig;
          setVisibleTrades(list);
        }
      };

      syncTape();
      const timer = window.setInterval(syncTape, 150);
      return () => clearInterval(timer);
    }, [
      aggregatorRef,
      latestDepthRef,
      onlyBigTrades,
      bigTrades.filterMin,
      bigTrades.filterMax,
      bigTrades.inputMode,
    ]);

    const handleVerticalSplitDown = (e: React.PointerEvent) => {
      e.preventDefault();
      const container = asideRef.current;
      if (!container) return;

      document.body.style.cursor = "row-resize";
      document.body.style.userSelect = "none";

      const onMove = (moveEvent: PointerEvent) => {
        const rect = container.getBoundingClientRect();
        if (rect.height <= 0) return;
        const pct = ((moveEvent.clientY - rect.top) / rect.height) * 100;
        setDomHeightPct(pct);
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

    const asks = depth ? [...depth.asks].slice(0, 16).reverse() : [];
    const bids = depth ? depth.bids.slice(0, 16) : [];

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

    const isBigOrder = (t: AggTrade) => {
      const metric = bigTrades.inputMode === "quote_usd" ? t.quoteQty : t.qty;
      if (metric < bigTrades.filterMin) return false;
      if (bigTrades.filterMax > 0 && metric > bigTrades.filterMax) return false;
      return true;
    };

    return (
      <aside
        ref={asideRef}
        style={{
          width: `${sidebarWidth}px`,
          backgroundColor: theme.uiSurface,
          borderColor: theme.uiBorder,
        }}
        className="flex h-full shrink-0 flex-col border-l text-[11px] select-none"
      >
        {/* BAGIAN 1: ORDER BOOK (DOM) */}
        <div
          style={{ height: `${domHeightPct}%` }}
          className="flex min-h-35 flex-col overflow-hidden"
        >
          <div
            className="flex shrink-0 items-center justify-between border-b px-3 py-2"
            style={{ borderColor: theme.uiBorder }}
          >
            <span className="font-semibold tracking-wide text-zinc-200">
              Order Book
            </span>
            <span
              className="rounded px-1.5 py-0.5 font-mono text-[10px] text-zinc-400"
              style={{ backgroundColor: theme.uiElevated }}
            >
              L2 · 100ms
            </span>
          </div>

          <div
            className="shrink-0 border-b px-3 py-2"
            style={{ borderColor: theme.uiBorder }}
          >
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
                className="h-full"
                style={{
                  width: `${bidRatioPct}%`,
                  backgroundColor: theme.upColor,
                }}
              />
            </div>
          </div>

          <div
            className="grid shrink-0 grid-cols-3 border-b px-3 py-1 text-[10px] font-medium text-zinc-400"
            style={{ borderColor: theme.uiBorder }}
          >
            <span>Price</span>
            <span className="text-right">Size</span>
            <span className="text-right">Total</span>
          </div>

          <div className="flex min-h-0 flex-1 flex-col justify-end overflow-y-auto font-mono">
            {asks.map((level) => {
              const widthPct = Math.min(100, (level.qty / maxLevelQty) * 100);
              return (
                <div
                  key={`ask-${level.price}`}
                  className="relative grid shrink-0 grid-cols-3 items-center px-3 py-0.5 tabular-nums hover:bg-white/5"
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
                    {formatQty(level.qty)}
                  </span>
                  <span className="relative z-10 text-right text-zinc-400">
                    {formatUsd(level.price * level.qty)}
                  </span>
                </div>
              );
            })}
          </div>

          <div
            className="flex shrink-0 items-center justify-between border-y px-3 py-1 font-mono text-[10px]"
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
            }}
          >
            <span className="font-semibold text-zinc-200">
              {bestBid > 0 ? bestBid.toFixed(decimals) : "—"}
            </span>
            <span className="text-zinc-400">
              Spread {spread.toFixed(decimals)}
            </span>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto font-mono">
            {bids.map((level) => {
              const widthPct = Math.min(100, (level.qty / maxLevelQty) * 100);
              return (
                <div
                  key={`bid-${level.price}`}
                  className="relative grid shrink-0 grid-cols-3 items-center px-3 py-0.5 tabular-nums hover:bg-white/5"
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
                    {formatQty(level.qty)}
                  </span>
                  <span className="relative z-10 text-right text-zinc-400">
                    {formatUsd(level.price * level.qty)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* DRAG SPLITTER HORIZONTAL */}
        <div
          onPointerDown={handleVerticalSplitDown}
          title="Drag to resize Order Book & Time & Sales"
          style={{ backgroundColor: theme.uiBorder }}
          className="group flex h-1.5 shrink-0 cursor-row-resize items-center justify-center transition-colors hover:bg-blue-500/60"
        >
          <div className="h-0.5 w-8 rounded-full bg-zinc-500/60 group-hover:bg-white" />
        </div>

        {/* BAGIAN 2: TIME & SALES (LIVE TAPE) */}
        <div className="flex min-h-30 flex-1 flex-col overflow-hidden">
          <div
            className="flex shrink-0 items-center justify-between border-b px-3 py-2"
            style={{ borderColor: theme.uiBorder }}
          >
            <span className="font-semibold tracking-wide text-zinc-200">
              Time & Sales
            </span>
            <button
              type="button"
              onClick={() => setOnlyBigTrades((v) => !v)}
              className="rounded px-2 py-0.5 text-[10px] font-medium transition-colors"
              style={
                onlyBigTrades
                  ? {
                      backgroundColor: hexToRgba(theme.uiAccent, 0.22),
                      color: theme.uiAccent,
                    }
                  : {
                      backgroundColor: theme.uiElevated,
                      color: "#a1a1aa",
                    }
              }
            >
              {onlyBigTrades ? "Big Only" : "All Ticks"}
            </button>
          </div>

          <div
            className="grid shrink-0 grid-cols-12 border-b px-3 py-1 text-[10px] font-medium text-zinc-400"
            style={{ borderColor: theme.uiBorder }}
          >
            <span className="col-span-3">Time</span>
            <span className="col-span-4">Price</span>
            <span className="col-span-2 text-right">Qty</span>
            <span className="col-span-3 text-right">Value</span>
          </div>

          <div className="flex-1 overflow-y-auto font-mono">
            {visibleTrades.length === 0 ? (
              <div className="px-3 py-6 text-center text-[11px] text-zinc-500">
                {onlyBigTrades
                  ? `Waiting for big trades (≥ ${bigTrades.filterMin})...`
                  : "Waiting for trades..."}
              </div>
            ) : (
              visibleTrades.map((t, idx) => {
                const isBuy = !t.isBuyerMaker;
                const isBig = isBigOrder(t);
                const sideColor = isBuy ? theme.upColor : theme.downColor;

                return (
                  <div
                    key={`${t.id}-${t.time}-${idx}`}
                    className={`grid grid-cols-12 items-center border-b border-white/3 px-3 py-0.75 tabular-nums ${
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
                      {formatQty(t.qty)}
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
  },
);
