import React, { useEffect, useRef, useState } from "react";
import {
  type CandlestickData,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  type HistogramData,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  LineStyle,
  type Time,
  createChart,
} from "lightweight-charts";
import { BinanceStream } from "../core/BinanceStream";
import { CandleAggregator, TIMEFRAME_SECONDS } from "../core/CandleAggregator";
import { FootprintPrimitive } from "../plugins/FootprintPrimitive";
import { useTerminalStore } from "../store/useTerminalStore";
import type {
  FootprintCandle,
  LineStyleType,
  OrderBookSnapshot,
  PairSymbol,
} from "../types/market";

interface ChartContainerProps {
  aggregatorRef: React.MutableRefObject<CandleAggregator>;
  onDepthUpdate: (depth: OrderBookSnapshot) => void;
}

interface HudStats {
  livePrice: number;
  open: number;
  high: number;
  low: number;
  close: number;
  buyVol: number;
  sellVol: number;
  delta: number;
  cvd: number;
}

interface AxisBadge {
  id: "last" | "ask" | "bid";
  tag?: string;
  priceText: string;
  subText?: string;
  top: number;
  height: number;
  bgColor: string;
  textColor: string;
}

const PRICE_DECIMALS: Record<PairSymbol, number> = {
  BTCUSDT: 2,
  ETHUSDT: 2,
  SOLUSDT: 2,
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(16, 185, 129, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getContrastText(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#ffffff";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? "#09090b" : "#ffffff";
}

function mapLineStyle(style: LineStyleType): LineStyle {
  if (style === "dashed") return LineStyle.Dashed;
  if (style === "dotted") return LineStyle.Dotted;
  return LineStyle.Solid;
}

function formatCountdown(remainingSec: number): string {
  const clamped = Math.max(0, Math.floor(remainingSec));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${String(h).padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
}

export const ChartContainer: React.FC<ChartContainerProps> = ({
  aggregatorRef,
  onDepthUpdate,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const deltaSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const primitiveRef = useRef<FootprintPrimitive | null>(null);
  const internalDepthRef = useRef<OrderBookSnapshot | null>(null);
  const hoveredTimeRef = useRef<number | null>(null);

  const symbol = useTerminalStore((s) => s.symbol);
  const timeframe = useTerminalStore((s) => s.timeframe);
  const connectionStatus = useTerminalStore((s) => s.connectionStatus);
  const indicators = useTerminalStore((s) => s.indicators);
  const theme = useTerminalStore((s) => s.theme);
  const footprint = useTerminalStore((s) => s.footprint);
  const bigTrades = useTerminalStore((s) => s.bigTrades);

  const showFootprint = Boolean(
    indicators.find((i) => i.id === "footprint")?.visible,
  );
  const showBigTrades = Boolean(
    indicators.find((i) => i.id === "big_trades")?.visible,
  );
  const showDeltaHistogram = Boolean(
    indicators.find((i) => i.id === "delta")?.visible,
  );

  const themeRef = useRef(theme);
  themeRef.current = theme;

  const symbolRef = useRef(symbol);
  symbolRef.current = symbol;

  const timeframeRef = useRef(timeframe);
  timeframeRef.current = timeframe;

  const optionsRef = useRef({
    showFootprint,
    showBigTrades,
    theme,
    footprint,
    bigTrades,
  });
  optionsRef.current = {
    showFootprint,
    showBigTrades,
    theme,
    footprint,
    bigTrades,
  };

  const [hud, setHud] = useState<HudStats | null>(null);
  const [isAutoScale, setIsAutoScale] = useState<boolean>(true);
  const [axisBadges, setAxisBadges] = useState<AxisBadge[]>([]);

  const syncHud = useRef(() => {
    const candles = aggregatorRef.current.getCandles();
    if (candles.length === 0) return;

    const latestCandle = candles[candles.length - 1];
    const targetTime = hoveredTimeRef.current;
    let targetCandle: FootprintCandle = latestCandle;
    let cvd = 0;

    for (const c of candles) {
      cvd += c.delta;
      if (targetTime !== null && c.time === targetTime) {
        targetCandle = c;
      }
    }

    setHud({
      livePrice: latestCandle.close,
      open: targetCandle.open,
      high: targetCandle.high,
      low: targetCandle.low,
      close: targetCandle.close,
      buyVol: targetCandle.buyVol,
      sellVol: targetCandle.sellVol,
      delta: targetCandle.delta,
      cvd,
    });
  });

  // Hitung koordinat & anti-overlap label sumbu kanan
  const syncAxisBadges = useRef(() => {
    const series = candleSeriesRef.current;
    const container = containerRef.current;
    const latest = aggregatorRef.current.getLatestCandle();
    if (!series || !container || !latest) {
      setAxisBadges([]);
      return;
    }

    const t = themeRef.current;
    const decimals = PRICE_DECIMALS[symbolRef.current];
    const maxBottom = Math.max(40, container.clientHeight - 28);
    const items: AxisBadge[] = [];

    // 1. Last Price + Countdown (1 kotak menyatu)
    const yLast = series.priceToCoordinate(latest.close);
    if (yLast !== null) {
      const tfSec = TIMEFRAME_SECONDS[timeframeRef.current];
      const nowSec = Math.floor(Date.now() / 1000);
      const remaining = latest.time + tfSec - nowSec;
      const hasTimer = t.showCountdown;
      const height = hasTimer ? 31 : 19;

      items.push({
        id: "last",
        priceText: latest.close.toFixed(decimals),
        subText: hasTimer ? formatCountdown(remaining) : undefined,
        top: yLast - height / 2,
        height,
        bgColor: t.priceLineColor,
        textColor: getContrastText(t.priceLineColor),
      });
    }

    // 2. Ask & Bid (1 baris tanpa timer)
    if (t.showBidAskLines && internalDepthRef.current) {
      const bestAsk = internalDepthRef.current.asks?.[0]?.price;
      const bestBid = internalDepthRef.current.bids?.[0]?.price;

      if (bestAsk !== undefined) {
        const yAsk = series.priceToCoordinate(bestAsk);
        if (yAsk !== null) {
          const height = 18;
          items.push({
            id: "ask",
            tag: "Ask",
            priceText: bestAsk.toFixed(decimals),
            top: yAsk - height / 2,
            height,
            bgColor: t.askLineColor,
            textColor: getContrastText(t.askLineColor),
          });
        }
      }

      if (bestBid !== undefined) {
        const yBid = series.priceToCoordinate(bestBid);
        if (yBid !== null) {
          const height = 18;
          items.push({
            id: "bid",
            tag: "Bid",
            priceText: bestBid.toFixed(decimals),
            top: yBid - height / 2,
            height,
            bgColor: t.bidLineColor,
            textColor: getContrastText(t.bidLineColor),
          });
        }
      }
    }

    items.sort((a, b) => a.top - b.top);

    if (t.noOverlappingLabels && items.length > 1) {
      const gap = 2;
      for (let i = 1; i < items.length; i++) {
        const prev = items[i - 1];
        const curr = items[i];
        if (curr.top < prev.top + prev.height + gap) {
          curr.top = prev.top + prev.height + gap;
        }
      }

      const overflow =
        items[items.length - 1].top +
        items[items.length - 1].height -
        maxBottom;
      if (overflow > 0) {
        items[items.length - 1].top -= overflow;
        for (let i = items.length - 2; i >= 0; i--) {
          const next = items[i + 1];
          const curr = items[i];
          if (curr.top + curr.height + gap > next.top) {
            curr.top = Math.max(4, next.top - curr.height - gap);
          }
        }
      }
    }

    setAxisBadges(items);
  });

  // 1. Setup Chart Instance + Navigasi 2D bebas ala TradingView
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const initialTheme = themeRef.current;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: initialTheme.background },
        textColor: "#9ca3af",
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: {
          visible: initialTheme.showVertGrid,
          color: initialTheme.gridColor,
        },
        horzLines: {
          visible: initialTheme.showHorzGrid,
          color: initialTheme.gridColor,
        },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: initialTheme.crosshairColor, width: 1, style: 2 },
        horzLine: { color: initialTheme.crosshairColor, width: 1, style: 2 },
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: { time: true, price: true },
        mouseWheel: true,
        pinch: true,
      },
      rightPriceScale: {
        borderColor: initialTheme.uiBorder,
        autoScale: true,
        minimumWidth: 78,
        scaleMargins: { top: 0.08, bottom: 0.22 },
      },
      timeScale: {
        borderColor: initialTheme.uiBorder,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
        barSpacing: 14,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: initialTheme.upColor,
      downColor: initialTheme.downColor,
      borderVisible: initialTheme.showBorders,
      borderUpColor: initialTheme.borderUpColor,
      borderDownColor: initialTheme.borderDownColor,
      wickVisible: initialTheme.showWicks,
      wickUpColor: initialTheme.wickUpColor,
      wickDownColor: initialTheme.wickDownColor,
      lastValueVisible: false,
      priceLineVisible:
        initialTheme.showLastPriceLine &&
        initialTheme.priceLineLength === "full",
      priceLineColor: initialTheme.priceLineColor,
      priceLineStyle: mapLineStyle(initialTheme.priceLineStyle),
    });

    const deltaSeries = chart.addSeries(HistogramSeries, {
      priceScaleId: "delta",
      priceFormat: { type: "volume" },
    });

    chart.priceScale("delta").applyOptions({
      scaleMargins: { top: 0.83, bottom: 0.01 },
    });

    const primitive = new FootprintPrimitive(
      () => aggregatorRef.current,
      () => optionsRef.current,
      () => internalDepthRef.current,
    );
    candleSeries.attachPrimitive(primitive);

    chart.subscribeCrosshairMove((param) => {
      if (param.time && typeof param.time === "number") {
        hoveredTimeRef.current = param.time;
      } else {
        hoveredTimeRef.current = null;
      }
      syncHud.current();
    });

    // Buka kunci autoScale saat user drag vertikal di kanvas (pan atas-bawah bebas)
    let isDragging = false;
    let dragStartY = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 0) {
        isDragging = true;
        dragStartY = e.clientY;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      if (Math.abs(e.clientY - dragStartY) > 5) {
        const rightScale = chart.priceScale("right");
        if (rightScale.options().autoScale) {
          rightScale.applyOptions({ autoScale: false });
          setIsAutoScale(false);
        }
      }
    };

    const onPointerUp = () => {
      isDragging = false;
    };

    el.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        chart.applyOptions({ width: rect.width, height: rect.height });
      }
    });
    resizeObserver.observe(el);

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    deltaSeriesRef.current = deltaSeries;
    primitiveRef.current = primitive;

    return () => {
      el.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      resizeObserver.disconnect();
      candleSeries.detachPrimitive(primitive);
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      deltaSeriesRef.current = null;
      primitiveRef.current = null;
    };
  }, [aggregatorRef]);

  // 2. Re-bucket Tick Size secara instan di memori TANPA memutus WebSocket
  useEffect(() => {
    aggregatorRef.current.recalculateTickSize(footprint.tickSize);
    primitiveRef.current?.triggerUpdate();
    syncHud.current();
  }, [footprint.tickSize, aggregatorRef]);

  // 3. Live sync saat user mengubah Chart Appearance, Footprint, atau Big Trades
  useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    const deltaSeries = deltaSeriesRef.current;
    if (!chart || !candleSeries || !deltaSeries) return;

    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: theme.background },
      },
      grid: {
        vertLines: { visible: theme.showVertGrid, color: theme.gridColor },
        horzLines: { visible: theme.showHorzGrid, color: theme.gridColor },
      },
      crosshair: {
        vertLine: { color: theme.crosshairColor },
        horzLine: { color: theme.crosshairColor },
      },
      rightPriceScale: { borderColor: theme.uiBorder },
      timeScale: { borderColor: theme.uiBorder },
    });

    candleSeries.applyOptions({
      upColor: theme.upColor,
      downColor: theme.downColor,
      borderVisible: theme.showBorders,
      borderUpColor: theme.borderUpColor,
      borderDownColor: theme.borderDownColor,
      wickVisible: theme.showWicks,
      wickUpColor: theme.wickUpColor,
      wickDownColor: theme.wickDownColor,
      priceLineVisible:
        theme.showLastPriceLine && theme.priceLineLength === "full",
      priceLineColor: theme.priceLineColor,
      priceLineStyle: mapLineStyle(theme.priceLineStyle),
    });

    const candles = aggregatorRef.current.getCandles();
    if (candles.length > 0) {
      deltaSeries.setData(
        candles.map((c) => ({
          time: c.time as Time,
          value: c.delta,
          color:
            c.delta >= 0
              ? hexToRgba(theme.upColor, 0.65)
              : hexToRgba(theme.downColor, 0.75),
        })),
      );
    }

    primitiveRef.current?.triggerUpdate();
    syncAxisBadges.current();
  }, [
    theme,
    footprint,
    bigTrades,
    showFootprint,
    showBigTrades,
    aggregatorRef,
  ]);

  // 4. Toggle visibilitas Volume Delta Histogram dari menu Indicators
  useEffect(() => {
    deltaSeriesRef.current?.applyOptions({ visible: showDeltaHistogram });
    chartRef.current?.priceScale("right").applyOptions({
      scaleMargins: {
        top: 0.08,
        bottom: showDeltaHistogram ? 0.22 : 0.06,
      },
    });
  }, [showDeltaHistogram]);

  // 5. Connect BinanceStream HANYA saat symbol atau timeframe berubah
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const deltaSeries = deltaSeriesRef.current;
    if (!candleSeries || !deltaSeries) return;

    const currentTick = useTerminalStore.getState().footprint.tickSize;
    aggregatorRef.current.reset(timeframe, currentTick);
    candleSeries.setData([]);
    deltaSeries.setData([]);
    internalDepthRef.current = null;
    setHud(null);
    setAxisBadges([]);

    let hudDirty = false;
    let lastTimerRender = 0;
    let rafId = 0;

    const frameLoop = (now: number) => {
      if (hudDirty) {
        hudDirty = false;
        syncHud.current();
      }
      if (now - lastTimerRender >= 100) {
        lastTimerRender = now;
        syncAxisBadges.current();
      }
      rafId = requestAnimationFrame(frameLoop);
    };
    rafId = requestAnimationFrame(frameLoop);

    const stream = new BinanceStream({
      onHistoricalKlines: (klines) => {
        aggregatorRef.current.seedHistoricalCandles(klines);
        const allCandles = aggregatorRef.current.getCandles();
        const t = themeRef.current;

        const candleData: CandlestickData<Time>[] = allCandles.map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }));

        const deltaData: HistogramData<Time>[] = allCandles.map((c) => ({
          time: c.time as Time,
          value: c.delta,
          color:
            c.delta >= 0
              ? hexToRgba(t.upColor, 0.65)
              : hexToRgba(t.downColor, 0.75),
        }));

        candleSeries.setData(candleData);
        deltaSeries.setData(deltaData);
        primitiveRef.current?.triggerUpdate();
        hudDirty = true;
      },
      onHistoricalTrades: (trades) => {
        aggregatorRef.current.seedRecentTrades(trades);
        primitiveRef.current?.triggerUpdate();
        hudDirty = true;
      },
      onTrade: (trade) => {
        const updatedCandle = aggregatorRef.current.processTrade(trade);
        const t = themeRef.current;

        try {
          candleSeries.update({
            time: updatedCandle.time as Time,
            open: updatedCandle.open,
            high: updatedCandle.high,
            low: updatedCandle.low,
            close: updatedCandle.close,
          });

          deltaSeries.update({
            time: updatedCandle.time as Time,
            value: updatedCandle.delta,
            color:
              updatedCandle.delta >= 0
                ? hexToRgba(t.upColor, 0.65)
                : hexToRgba(t.downColor, 0.75),
          });
        } catch {
          // Abaikan tick out-of-order sesaat ketika REST historical sedang sinkron
        }

        primitiveRef.current?.triggerUpdate();
        hudDirty = true;
      },
      onDepth: (depth) => {
        internalDepthRef.current = depth;
        onDepthUpdate(depth);
        primitiveRef.current?.triggerUpdate();
      },
      onStatusChange: (status) => {
        useTerminalStore.setState({ connectionStatus: status });
      },
    });

    stream.connect(symbol, timeframe);

    return () => {
      cancelAnimationFrame(rafId);
      stream.disconnect();
    };
  }, [symbol, timeframe, aggregatorRef, onDepthUpdate, connectionStatus]);

  const handleResetAutoScale = () => {
    chartRef.current?.priceScale("right").applyOptions({ autoScale: true });
    setIsAutoScale(true);
  };

  return (
    <div
      className="relative h-full w-full overflow-hidden select-none"
      style={{ backgroundColor: theme.background }}
    >
      {/* Floating Legend */}
      {hud && (
        <div className="pointer-events-none absolute top-2.5 left-3 z-10 flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold tracking-tight text-zinc-100">
                {symbol.replace("USDT", " / USDT")}
              </span>
              <span
                className="rounded px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-300"
                style={{ backgroundColor: theme.uiElevated }}
              >
                {timeframe} · PERP
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                  connectionStatus === "connected"
                    ? "bg-emerald-500/10 text-emerald-400"
                    : "bg-amber-500/10 text-amber-400"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    connectionStatus === "connected"
                      ? "bg-emerald-400"
                      : "bg-amber-400 animate-pulse"
                  }`}
                />
                {hud.livePrice}
              </span>
            </div>

            <div className="flex items-center gap-2.5 font-mono text-[11px] text-zinc-400 tabular-nums">
              <span>
                O{" "}
                <span
                  style={{
                    color:
                      hud.close >= hud.open ? theme.upColor : theme.downColor,
                  }}
                >
                  {hud.open}
                </span>
              </span>
              <span>
                H{" "}
                <span
                  style={{
                    color:
                      hud.close >= hud.open ? theme.upColor : theme.downColor,
                  }}
                >
                  {hud.high}
                </span>
              </span>
              <span>
                L{" "}
                <span
                  style={{
                    color:
                      hud.close >= hud.open ? theme.upColor : theme.downColor,
                  }}
                >
                  {hud.low}
                </span>
              </span>
              <span>
                C{" "}
                <span
                  style={{
                    color:
                      hud.close >= hud.open ? theme.upColor : theme.downColor,
                  }}
                >
                  {hud.close}
                </span>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-zinc-400 tabular-nums">
            <span>
              Buy <span className="text-zinc-200">{hud.buyVol.toFixed(2)}</span>
            </span>
            <span>
              Sell{" "}
              <span className="text-zinc-200">{hud.sellVol.toFixed(2)}</span>
            </span>
            <span>
              Δ{" "}
              <span
                className="font-medium"
                style={{
                  color: hud.delta >= 0 ? theme.upColor : theme.downColor,
                }}
              >
                {hud.delta >= 0 ? "+" : ""}
                {hud.delta.toFixed(2)}
              </span>
            </span>
            <span>
              CVD{" "}
              <span className="text-zinc-200">
                {hud.cvd >= 0 ? "+" : ""}
                {hud.cvd.toFixed(1)}
              </span>
            </span>
          </div>
        </div>
      )}

      {/* Label Sumbu Harga Kanan ala TV */}
      <div className="pointer-events-none absolute inset-y-0 right-0 z-20 flex flex-col items-end">
        {axisBadges.map((badge) => (
          <div
            key={badge.id}
            style={{
              top: `${badge.top}px`,
              height: `${badge.height}px`,
            }}
            className="absolute right-0 flex items-stretch font-mono text-[11px] leading-none tabular-nums shadow-sm"
          >
            {badge.tag && (
              <span
                style={{
                  backgroundColor: badge.bgColor,
                  color: badge.textColor,
                }}
                className="mr-px flex items-center rounded-l-xs px-1.5 text-[10px] font-semibold"
              >
                {badge.tag}
              </span>
            )}
            <div
              style={{
                backgroundColor: badge.bgColor,
                color: badge.textColor,
              }}
              className={`flex min-w-19 flex-col justify-center px-2 ${
                badge.tag ? "rounded-r-xs" : "rounded-l-xs"
              }`}
            >
              <span className="font-semibold">{badge.priceText}</span>
              {badge.subText && (
                <span className="mt-0.5 text-[10px] opacity-90">
                  {badge.subText}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Tombol Auto-Scale (A) di pojok kanan bawah skala harga */}
      {!isAutoScale && (
        <button
          onClick={handleResetAutoScale}
          title="Auto (fits data to screen)"
          className="absolute right-2 bottom-7 z-30 flex h-5 w-5 items-center justify-center rounded border text-[10px] font-bold text-zinc-200 shadow transition-colors hover:text-white"
          style={{
            backgroundColor: theme.uiElevated,
            borderColor: theme.uiBorder,
          }}
        >
          A
        </button>
      )}

      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
};
