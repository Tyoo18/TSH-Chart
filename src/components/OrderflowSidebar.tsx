import React, { useEffect, useRef, useState } from "react";
import { CandleAggregator } from "../core/CandleAggregator";
import { useTerminalStore } from "../store/useTerminalStore";
import type { AggTrade, OrderBookSnapshot } from "../types/market";
import { getBayerThreshold } from "../utils/asciiCanvas";
import { TerminalIcon } from "./AsciiIcons";
import { NumericInput } from "./NumericInput";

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
    const showDomPanel = useTerminalStore((s) => s.showDomPanel);
    const showTapePanel = useTerminalStore((s) => s.showTapePanel);
    const onlyBigTrades = useTerminalStore((s) => s.tapeOnlyBigTrades);
    const asciiUiEnabled = useTerminalStore((s) => s.asciiUiEnabled);
    const toggleDomPanel = useTerminalStore((s) => s.toggleDomPanel);
    const toggleTapePanel = useTerminalStore((s) => s.toggleTapePanel);
    const toggleTapeOnlyBigTrades = useTerminalStore(
      (s) => s.toggleTapeOnlyBigTrades,
    );
    const domVolumeThresholdBySymbol = useTerminalStore(
      (s) => s.domVolumeThresholdBySymbol,
    );
    const setDomVolumeThreshold = useTerminalStore(
      (s) => s.setDomVolumeThreshold,
    );
    const theme = useTerminalStore((s) => s.theme);
    const bidColor =
      theme.uiBidColor ??
      (theme.uiMode === "light" ? "#15803d" : theme.upColor);
    const askColor =
      theme.uiAskColor ??
      (theme.uiMode === "light" ? "#be123c" : theme.downColor);

    const domThreshold = domVolumeThresholdBySymbol[symbol] ?? 15_000;
    const isSplitSideBySide = showDomPanel && showTapePanel;
    const computedAsideWidth = isSplitSideBySide
      ? Math.min(
          typeof window !== "undefined"
            ? Math.floor(window.innerWidth * 0.58)
            : 760,
          sidebarWidth * 2,
        )
      : sidebarWidth;

    const [isMobileViewport, setIsMobileViewport] = React.useState(() =>
      typeof window !== "undefined" ? window.innerWidth < 768 : false,
    );

    React.useEffect(() => {
      if (typeof window === "undefined") return;
      const mq = window.matchMedia("(max-width: 767px)");
      const handleChange = () => setIsMobileViewport(mq.matches);
      handleChange();
      mq.addEventListener("change", handleChange);
      return () => mq.removeEventListener("change", handleChange);
    }, []);

    const asideRef = useRef<HTMLElement | null>(null);
    const lastDepthRef = useRef<OrderBookSnapshot | null>(null);
    const lastTopTradeSigRef = useRef<string>("");

    const [depth, setDepth] = useState<OrderBookSnapshot | null>(null);
    const [visibleTrades, setVisibleTrades] = useState<AggTrade[]>([]);
    const [isThresholdOpen, setIsThresholdOpen] = useState(false);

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

    const asks = depth ? [...depth.asks].reverse() : [];
    const bids = depth ? depth.bids : [];

    const totalAskQty = asks.reduce((acc, l) => acc + l.qty, 0);
    const totalBidQty = bids.reduce((acc, l) => acc + l.qty, 0);
    const totalBookQty = totalAskQty + totalAskQty;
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

    const thresholdKValue = Number((domThreshold / 1000).toFixed(2));

    return (
      <aside
        ref={asideRef}
        style={{
          width: isMobileViewport ? "100%" : `${computedAsideWidth}px`,
          backgroundColor: theme.uiSurface,
          color: theme.uiTextPrimary,
          borderColor: theme.uiBorder,
        }}
        className="flex h-[42dvh] max-h-100 w-full shrink-0 flex-row border-t text-[11px] select-none md:h-full md:max-h-none md:w-auto md:border-t-0"
      >
        {/* PANEL KIRI: ORDER BOOK (DOM) */}
        {showDomPanel && (
          <div
            data-tsh-dom-panel
            style={
              isSplitSideBySide ? { borderColor: theme.uiBorder } : undefined
            }
            className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${
              isSplitSideBySide ? "border-r" : ""
            }`}
          >
            <div
              className="flex h-9 shrink-0 items-center justify-between gap-2 border-b px-3"
              style={{ borderColor: theme.uiBorder }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="shrink-0 font-semibold tracking-wide"
                  style={{ color: theme.uiTextPrimary }}
                >
                  DOM
                </span>
                <button
                  type="button"
                  onClick={() => setIsThresholdOpen((v) => !v)}
                  title="Klik untuk atur batas minimal Wall USD"
                  className="flex shrink-0 cursor-pointer items-center gap-1 rounded-xs border px-2 py-0.5 font-mono text-[10px] whitespace-nowrap transition-colors hover:bg-zinc-500/10"
                  style={{
                    backgroundColor: isThresholdOpen
                      ? theme.uiSubtle
                      : theme.uiElevated,
                    borderColor: isThresholdOpen
                      ? theme.uiBorderStrong
                      : theme.uiBorder,
                    color:
                      domThreshold > 0
                        ? theme.uiTextPrimary
                        : theme.uiTextMuted,
                  }}
                >
                  <span>
                    {domThreshold > 0
                      ? `Wall ≥ ${formatUsd(domThreshold)}`
                      : "Wall Off"}
                  </span>
                  <span
                    className="text-[9px]"
                    style={{ color: theme.uiTextMuted }}
                  >
                    {isThresholdOpen ? "▴" : "▾"}
                  </span>
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <span
                  className="font-mono text-[10px] whitespace-nowrap"
                  style={{ color: theme.uiTextMuted }}
                >
                  100ms
                </span>
                <button
                  type="button"
                  onClick={toggleDomPanel}
                  title="Close Order Book"
                  className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-xs transition-colors hover:bg-zinc-500/10"
                  style={{ color: theme.uiTextSecondary }}
                >
                  <TerminalIcon name="x" className="h-3 w-3" />
                </button>
              </div>
            </div>

            {isThresholdOpen && (
              <div
                className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b px-3 py-1.5"
                style={{
                  backgroundColor: theme.uiElevated,
                  borderColor: theme.uiBorder,
                }}
              >
                <div
                  className="flex items-center gap-1 font-mono text-[10px]"
                  style={{ color: theme.uiTextSecondary }}
                >
                  <span>Min $</span>
                  <NumericInput
                    min={0}
                    step={5}
                    value={thresholdKValue}
                    onChange={(nextK) =>
                      setDomVolumeThreshold(
                        symbol,
                        nextK <= 0 ? 0 : Math.round(nextK * 1000),
                      )
                    }
                    className="w-14 rounded-xs border px-1.5 py-0.5 text-right outline-none"
                    style={{
                      backgroundColor: theme.uiSurface,
                      borderColor: theme.uiBorder,
                      color: theme.uiTextPrimary,
                    }}
                  />
                  <span>K</span>
                </div>

                <div className="flex items-center gap-1 font-mono text-[10px]">
                  {[0, 25_000, 50_000, 100_000].map((preset) => {
                    const active = domThreshold === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setDomVolumeThreshold(symbol, preset)}
                        className="cursor-pointer rounded-xs border px-1.5 py-0.5 transition-colors hover:bg-zinc-500/10"
                        style={{
                          backgroundColor: active
                            ? theme.uiSubtle
                            : "transparent",
                          borderColor: active
                            ? theme.uiBorderStrong
                            : theme.uiBorder,
                          color: active
                            ? theme.uiTextPrimary
                            : theme.uiTextSecondary,
                        }}
                      >
                        {preset === 0 ? "Off" : `${preset / 1000}K`}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* BID / ASK METER (Bayer dithered dot-matrix saat asciiUiEnabled aktif) */}
            <div
              className="shrink-0 border-b px-3 py-1.5"
              style={{ borderColor: theme.uiBorder }}
            >
              <div className="mb-1 flex justify-between font-mono text-[10px] tabular-nums">
                <span style={{ color: bidColor }}>
                  {bidRatioPct.toFixed(0)}% ({totalBidQty.toFixed(1)})
                </span>
                <span style={{ color: askColor }}>
                  ({totalAskQty.toFixed(1)}) {(100 - bidRatioPct).toFixed(0)}%
                </span>
              </div>

              {asciiUiEnabled ? (
                <div className="grid grid-cols-24 gap-0.5 py-0.5">
                  {Array.from({ length: 48 }, (_, idx) => {
                    const row = Math.floor(idx / 24);
                    const col = idx % 24;
                    const splitCol = Math.round((bidRatioPct / 100) * 24);
                    const isBid = col < splitCol;
                    const distFromSplit = isBid
                      ? splitCol - col
                      : col - splitCol + 1;
                    const maxSpan = isBid
                      ? Math.max(1, splitCol)
                      : Math.max(1, 24 - splitCol);
                    const edgeFactor = distFromSplit / maxSpan;
                    const ditherMode = theme.asciiDitherMode ?? "bayer8";
                    const densityScale = Math.max(
                      0.3,
                      Math.min(1.5, (theme.asciiDitherDensity ?? 100) / 100),
                    );
                    const lit =
                      ditherMode === "off"
                        ? densityScale >= 1 ||
                          ((col + row) % 2 === 0 && densityScale >= 0.5)
                        : (0.25 + 0.75 * edgeFactor) * densityScale >
                          getBayerThreshold(
                            col,
                            row,
                            ditherMode === "bayer4" ? 4 : 8,
                          );

                    return (
                      <span
                        key={idx}
                        className="h-[2.5px] w-full"
                        style={{
                          backgroundColor: isBid ? bidColor : askColor,
                          opacity: lit ? 0.92 : 0.14,
                        }}
                      />
                    );
                  })}
                </div>
              ) : (
                <div
                  className="flex h-1 w-full overflow-hidden"
                  style={{ backgroundColor: hexToRgba(askColor, 0.35) }}
                >
                  <div
                    className="h-full"
                    style={{
                      width: `${bidRatioPct}%`,
                      backgroundColor: bidColor,
                    }}
                  />
                </div>
              )}
            </div>

            <div
              className="grid shrink-0 grid-cols-3 border-b px-3 py-1 text-[10px] font-medium"
              style={{
                borderColor: theme.uiBorder,
                color: theme.uiTextMuted,
              }}
            >
              <span>Price</span>
              <span className="text-right">Size</span>
              <span className="text-right">Total</span>
            </div>

            {/* ASKS */}
            <div className="flex min-h-0 flex-1 flex-col justify-end overflow-y-auto font-mono">
              {asks.map((level) => {
                const widthPct = Math.min(100, (level.qty / maxLevelQty) * 100);
                const notionalUsd = level.price * level.qty;
                const isWall = domThreshold > 0 && notionalUsd >= domThreshold;
                const intensity = isWall
                  ? Math.min(
                      1,
                      Math.max(0, (notionalUsd / domThreshold - 1) / 3),
                    )
                  : 0;
                const barAlpha = isWall ? 0.28 + intensity * 0.22 : 0.16;

                return (
                  <div
                    key={`ask-${level.price}`}
                    style={
                      isWall
                        ? {
                            backgroundColor: hexToRgba(
                              askColor,
                              0.08 + intensity * 0.08,
                            ),
                            borderLeftColor: askColor,
                          }
                        : undefined
                    }
                    className={`relative grid min-h-5 max-h-7 flex-1 shrink-0 grid-cols-3 items-center tabular-nums hover:bg-zinc-500/10 ${
                      isWall ? "border-l-2 pr-3 pl-2.5" : "px-3"
                    }`}
                  >
                    <div
                      className="pointer-events-none absolute top-0 right-0 bottom-0"
                      style={{
                        width: `${widthPct}%`,
                        backgroundColor: hexToRgba(askColor, barAlpha),
                      }}
                    />
                    <span
                      className={`relative z-10 ${isWall ? "font-semibold" : ""}`}
                      style={{ color: askColor }}
                    >
                      {level.price.toFixed(decimals)}
                    </span>
                    <span
                      className="relative z-10 text-right"
                      style={{
                        color: isWall
                          ? theme.uiTextPrimary
                          : theme.uiTextSecondary,
                        fontWeight: isWall ? 600 : 400,
                      }}
                    >
                      {formatQty(level.qty)}
                    </span>
                    <span
                      className="relative z-10 text-right"
                      style={{
                        color: isWall ? theme.uiTextPrimary : theme.uiTextMuted,
                        fontWeight: isWall ? 600 : 400,
                      }}
                    >
                      {formatUsd(notionalUsd)}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* SPREAD BAR */}
            <div
              className="flex shrink-0 items-center justify-between border-y px-3 py-1 font-mono text-[10px]"
              style={{
                backgroundColor: theme.uiElevated,
                borderColor: theme.uiBorder,
              }}
            >
              <span
                className="font-semibold"
                style={{ color: theme.uiTextPrimary }}
              >
                {bestBid > 0 ? bestBid.toFixed(decimals) : "-"}
              </span>
              <span style={{ color: theme.uiTextMuted }}>
                Spread {spread.toFixed(decimals)}
              </span>
            </div>

            {/* BIDS */}
            <div className="flex min-h-0 flex-1 flex-col justify-start overflow-y-auto font-mono">
              {bids.map((level) => {
                const widthPct = Math.min(100, (level.qty / maxLevelQty) * 100);
                const notionalUsd = level.price * level.qty;
                const isWall = domThreshold > 0 && notionalUsd >= domThreshold;
                const intensity = isWall
                  ? Math.min(
                      1,
                      Math.max(0, (notionalUsd / domThreshold - 1) / 3),
                    )
                  : 0;
                const barAlpha = isWall ? 0.28 + intensity * 0.22 : 0.14;

                return (
                  <div
                    key={`bid-${level.price}`}
                    style={
                      isWall
                        ? {
                            backgroundColor: hexToRgba(
                              bidColor,
                              0.08 + intensity * 0.08,
                            ),
                            borderLeftColor: bidColor,
                          }
                        : undefined
                    }
                    className={`relative grid min-h-5 max-h-7 flex-1 shrink-0 grid-cols-3 items-center tabular-nums hover:bg-zinc-500/10 ${
                      isWall ? "border-l-2 pr-3 pl-2.5" : "px-3"
                    }`}
                  >
                    <div
                      className="pointer-events-none absolute top-0 right-0 bottom-0"
                      style={{
                        width: `${widthPct}%`,
                        backgroundColor: hexToRgba(bidColor, barAlpha),
                      }}
                    />
                    <span
                      className={`relative z-10 ${isWall ? "font-semibold" : ""}`}
                      style={{ color: bidColor }}
                    >
                      {level.price.toFixed(decimals)}
                    </span>
                    <span
                      className="relative z-10 text-right"
                      style={{
                        color: isWall
                          ? theme.uiTextPrimary
                          : theme.uiTextSecondary,
                        fontWeight: isWall ? 600 : 400,
                      }}
                    >
                      {formatQty(level.qty)}
                    </span>
                    <span
                      className="relative z-10 text-right"
                      style={{
                        color: isWall ? theme.uiTextPrimary : theme.uiTextMuted,
                        fontWeight: isWall ? 600 : 400,
                      }}
                    >
                      {formatUsd(notionalUsd)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* PANEL KANAN: TIME & SALES (LIVE TAPE) */}
        {showTapePanel && (
          <div
            data-tsh-tape-panel
            className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
          >
            <div
              className="flex h-9 shrink-0 items-center justify-between gap-2 border-b px-3"
              style={{ borderColor: theme.uiBorder }}
            >
              <span
                className="truncate font-semibold tracking-wide"
                style={{ color: theme.uiTextPrimary }}
              >
                Time & Sales
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleTapeOnlyBigTrades}
                  className="cursor-pointer rounded-xs border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap transition-colors hover:bg-zinc-500/10"
                  style={{
                    backgroundColor: onlyBigTrades
                      ? theme.uiSubtle
                      : theme.uiElevated,
                    borderColor: onlyBigTrades
                      ? theme.uiBorderStrong
                      : theme.uiBorder,
                    color: onlyBigTrades
                      ? theme.uiTextPrimary
                      : theme.uiTextSecondary,
                  }}
                >
                  {onlyBigTrades ? "Big Only" : "All Ticks"}
                </button>
                <button
                  type="button"
                  onClick={toggleTapePanel}
                  title="Close Time & Sales"
                  className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-xs transition-colors hover:bg-zinc-500/10"
                  style={{ color: theme.uiTextSecondary }}
                >
                  <TerminalIcon name="x" className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div
              className="grid shrink-0 grid-cols-12 border-b px-3 py-1 text-[10px] font-medium"
              style={{
                borderColor: theme.uiBorder,
                color: theme.uiTextMuted,
              }}
            >
              <span className="col-span-3">Time</span>
              <span className="col-span-4">Price</span>
              <span className="col-span-2 text-right">Qty</span>
              <span className="col-span-3 text-right">Value</span>
            </div>

            <div className="flex-1 overflow-y-auto font-mono">
              {visibleTrades.length === 0 ? (
                <div
                  className="px-3 py-6 text-center text-[11px]"
                  style={{ color: theme.uiTextMuted }}
                >
                  {onlyBigTrades
                    ? `Waiting for big trades (≥ ${bigTrades.filterMin})...`
                    : "Waiting for trades..."}
                </div>
              ) : (
                visibleTrades.map((t, idx) => {
                  const isBuy = !t.isBuyerMaker;
                  const isBig = isBigOrder(t);
                  const sideColor = isBuy ? bidColor : askColor;

                  return (
                    <div
                      key={`${t.id}-${t.time}-${idx}`}
                      className={`grid grid-cols-12 items-center border-b px-3 py-0.75 tabular-nums ${
                        isBig ? "font-semibold" : ""
                      }`}
                      style={{
                        borderColor: theme.uiBorder,
                        backgroundColor: isBig
                          ? hexToRgba(sideColor, 0.16)
                          : undefined,
                      }}
                    >
                      <span
                        className="col-span-3 text-[10px]"
                        style={{ color: theme.uiTextMuted }}
                      >
                        {formatTime(t.time)}
                      </span>
                      <span className="col-span-4" style={{ color: sideColor }}>
                        {t.price.toFixed(decimals)}
                      </span>
                      <span
                        className="col-span-2 text-right"
                        style={{ color: theme.uiTextPrimary }}
                      >
                        {formatQty(t.qty)}
                      </span>
                      <span
                        className="col-span-3 text-right"
                        style={{
                          color: isBig
                            ? theme.uiTextPrimary
                            : theme.uiTextSecondary,
                        }}
                      >
                        {formatUsd(t.quoteQty)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </aside>
    );
  },
);
