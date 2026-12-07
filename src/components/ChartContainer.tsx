import React, { useEffect, useRef, useState } from "react";
import {
  type CandlestickData,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  type HistogramData,
  HistogramSeries,
  type IChartApi,
  type IPriceLine,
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

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(16, 185, 129, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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
  const bidPriceLineRef = useRef<IPriceLine | null>(null);
  const askPriceLineRef = useRef<IPriceLine | null>(null);
  const internalDepthRef = useRef<OrderBookSnapshot | null>(null);
  const hoveredTimeRef = useRef<number | null>(null);

  const symbol = useTerminalStore((s) => s.symbol);
  const timeframe = useTerminalStore((s) => s.timeframe);
  const tickSize = useTerminalStore((s) => s.tickSize);
  const showFootprint = useTerminalStore((s) => s.showFootprint);
  const showDeltaHistogram = useTerminalStore((s) => s.showDeltaHistogram);
  const connectionStatus = useTerminalStore((s) => s.connectionStatus);
  const setConnectionStatus = useTerminalStore((s) => s.setConnectionStatus);
  const theme = useTerminalStore((s) => s.theme);

  const themeRef = useRef(theme);
  themeRef.current = theme;

  const optionsRef = useRef({ showFootprint, tickSize, theme });
  optionsRef.current = { showFootprint, tickSize, theme };

  const [hud, setHud] = useState<HudStats | null>(null);
  const [isAutoScale, setIsAutoScale] = useState<boolean>(true);
  const [countdownBadge, setCountdownBadge] = useState<{
    text: string;
    top: number;
  } | null>(null);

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
        scaleMargins: { top: 0.08, bottom: 0.22 },
      },
      timeScale: {
        borderColor: initialTheme.uiBorder,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
        barSpacing: 12,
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
      lastValueVisible: true,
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

    // Buka kunci autoScale saat user drag vertikal di kanvas (biar bisa pan atas-bawah bebas)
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

  // 2. Live sync saat user mengubah Chart Appearance Settings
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

    // Update label Bid / Ask pada sumbu harga kanan
    if (bidPriceLineRef.current) {
      bidPriceLineRef.current.applyOptions({
        axisLabelVisible: theme.showBidAskLines,
        color: theme.bidLineColor,
      });
    }
    if (askPriceLineRef.current) {
      askPriceLineRef.current.applyOptions({
        axisLabelVisible: theme.showBidAskLines,
        color: theme.askLineColor,
      });
    }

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
  }, [theme, aggregatorRef]);

  // 3. Toggle visibilitas Footprint & Delta tanpa reconnect WS
  useEffect(() => {
    primitiveRef.current?.triggerUpdate();
  }, [showFootprint]);

  useEffect(() => {
    deltaSeriesRef.current?.applyOptions({ visible: showDeltaHistogram });
    chartRef.current?.priceScale("right").applyOptions({
      scaleMargins: {
        top: 0.08,
        bottom: showDeltaHistogram ? 0.22 : 0.06,
      },
    });
  }, [showDeltaHistogram]);

  // 4. Countdown Timer Penutupan Candle (di posisi sumbu harga kanan)
  useEffect(() => {
    if (!theme.showCountdown) {
      setCountdownBadge(null);
      return;
    }

    const updateTimer = () => {
      const latest = aggregatorRef.current.getLatestCandle();
      const series = candleSeriesRef.current;
      if (!latest || !series) {
        setCountdownBadge(null);
        return;
      }

      const tfSec = TIMEFRAME_SECONDS[timeframe];
      const nowSec = Math.floor(Date.now() / 1000);
      const closeAt = latest.time + tfSec;
      const remaining = closeAt - nowSec;
      const yCoord = series.priceToCoordinate(latest.close);

      if (yCoord === null) {
        setCountdownBadge(null);
        return;
      }

      setCountdownBadge({
        text: formatCountdown(remaining),
        top: yCoord + 11,
      });
    };

    updateTimer();
    const id = window.setInterval(updateTimer, 500);
    return () => clearInterval(id);
  }, [timeframe, theme.showCountdown, aggregatorRef]);

  // 5. Connect BinanceStream setiap kali symbol / timeframe / tickSize berubah
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const deltaSeries = deltaSeriesRef.current;
    if (!candleSeries || !deltaSeries) return;

    aggregatorRef.current.reset(timeframe, tickSize);
    candleSeries.setData([]);
    deltaSeries.setData([]);
    internalDepthRef.current = null;
    setHud(null);

    if (bidPriceLineRef.current) {
      candleSeries.removePriceLine(bidPriceLineRef.current);
      bidPriceLineRef.current = null;
    }
    if (askPriceLineRef.current) {
      candleSeries.removePriceLine(askPriceLineRef.current);
      askPriceLineRef.current = null;
    }

    let hudDirty = false;
    let rafId = 0;

    const hudLoop = () => {
      if (hudDirty) {
        hudDirty = false;
        syncHud.current();
      }
      rafId = requestAnimationFrame(hudLoop);
    };
    rafId = requestAnimationFrame(hudLoop);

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
      },
      onTrade: (trade) => {
        const updatedCandle = aggregatorRef.current.processTrade(trade);
        const t = themeRef.current;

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

        primitiveRef.current?.triggerUpdate();
        hudDirty = true;
      },
      onDepth: (depth) => {
        internalDepthRef.current = depth;
        onDepthUpdate(depth);

        const bestBid = depth.bids?.[0]?.price;
        const bestAsk = depth.asks?.[0]?.price;
        const t = themeRef.current;

        if (bestBid !== undefined) {
          if (!bidPriceLineRef.current) {
            bidPriceLineRef.current = candleSeries.createPriceLine({
              price: bestBid,
              color: t.bidLineColor,
              lineWidth: 1,
              lineStyle: LineStyle.Dotted,
              lineVisible: false, // Garis digambar dari current candle di FootprintPrimitive
              axisLabelVisible: t.showBidAskLines,
              title: "Bid",
            });
          } else {
            bidPriceLineRef.current.applyOptions({ price: bestBid });
          }
        }

        if (bestAsk !== undefined) {
          if (!askPriceLineRef.current) {
            askPriceLineRef.current = candleSeries.createPriceLine({
              price: bestAsk,
              color: t.askLineColor,
              lineWidth: 1,
              lineStyle: LineStyle.Dotted,
              lineVisible: false,
              axisLabelVisible: t.showBidAskLines,
              title: "Ask",
            });
          } else {
            askPriceLineRef.current.applyOptions({ price: bestAsk });
          }
        }

        primitiveRef.current?.triggerUpdate();
      },
      onStatusChange: (status) => {
        setConnectionStatus(status);
      },
    });

    stream.connect(symbol, timeframe);

    return () => {
      cancelAnimationFrame(rafId);
      stream.disconnect();
    };
  }, [
    symbol,
    timeframe,
    tickSize,
    aggregatorRef,
    onDepthUpdate,
    setConnectionStatus,
  ]);

  const handleResetAutoScale = () => {
    chartRef.current?.priceScale("right").applyOptions({ autoScale: true });
    setIsAutoScale(true);
  };

  return (
    <div
      className="relative h-full w-full select-none"
      style={{ backgroundColor: theme.background }}
    >
      {/* Floating Legend bergaya TradingView */}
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

      {/* Countdown Timer di Sumbu Harga Kanan */}
      {countdownBadge && (
        <div
          className="pointer-events-none absolute right-1 z-20 rounded-xs px-1.5 py-px font-mono text-[10px] font-semibold text-white shadow"
          style={{
            top: `${countdownBadge.top}px`,
            backgroundColor: theme.priceLineColor,
          }}
        >
          {countdownBadge.text}
        </div>
      )}

      {/* Tombol Auto-Scale (A) di pojok kanan bawah skala harga ala TV */}
      {!isAutoScale && (
        <button
          onClick={handleResetAutoScale}
          title="Auto (fits data to screen)"
          className="absolute right-2 bottom-7 z-20 flex h-5 w-5 items-center justify-center rounded border text-[10px] font-bold text-zinc-200 shadow transition-colors hover:text-white"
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
