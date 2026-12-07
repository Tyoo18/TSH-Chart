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
  type Time,
  createChart,
} from "lightweight-charts";
import { BinanceStream } from "../core/BinanceStream";
import { CandleAggregator } from "../core/CandleAggregator";
import { FootprintPrimitive } from "../plugins/FootprintPrimitive";
import { useTerminalStore } from "../store/useTerminalStore";
import type { FootprintCandle, OrderBookSnapshot } from "../types/market";

interface ChartContainerProps {
  aggregatorRef: React.MutableRefObject<CandleAggregator>;
  onDepthUpdate: (depth: OrderBookSnapshot) => void;
}

interface HudStats {
  livePrice: number;
  isLiveBull: boolean;
  open: number;
  high: number;
  low: number;
  close: number;
  buyVol: number;
  sellVol: number;
  delta: number;
  cvd: number;
  isInspectingHistory: boolean;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(16, 185, 129, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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

  const optionsRef = useRef({ visible: showFootprint, tickSize });
  optionsRef.current = { visible: showFootprint, tickSize };

  const [hud, setHud] = useState<HudStats | null>(null);

  const syncHud = useRef(() => {
    const candles = aggregatorRef.current.getCandles();
    if (candles.length === 0) return;

    const latestCandle = candles[candles.length - 1];
    const targetTime = hoveredTimeRef.current;
    let targetCandle: FootprintCandle = latestCandle;
    let isInspectingHistory = false;
    let cvd = 0;

    for (const c of candles) {
      cvd += c.delta;
      if (targetTime !== null && c.time === targetTime) {
        targetCandle = c;
        isInspectingHistory = c.time !== latestCandle.time;
      }
    }

    setHud({
      livePrice: latestCandle.close,
      isLiveBull: latestCandle.close >= latestCandle.open,
      open: targetCandle.open,
      high: targetCandle.high,
      low: targetCandle.low,
      close: targetCandle.close,
      buyVol: targetCandle.buyVol,
      sellVol: targetCandle.sellVol,
      delta: targetCandle.delta,
      cvd,
      isInspectingHistory,
    });
  });

  // 1. Setup Chart Instance sekali saat mount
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
          visible: initialTheme.showGrid,
          color: initialTheme.gridColor,
        },
        horzLines: {
          visible: initialTheme.showGrid,
          color: initialTheme.gridColor,
        },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "#363a45", width: 1, style: 2 },
        horzLine: { color: "#363a45", width: 1, style: 2 },
      },
      rightPriceScale: {
        borderColor: "#2a2e39",
        scaleMargins: { top: 0.08, bottom: 0.22 },
      },
      timeScale: {
        borderColor: "#2a2e39",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
        barSpacing: 12,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: initialTheme.upColor,
      downColor: initialTheme.downColor,
      borderUpColor: initialTheme.upColor,
      borderDownColor: initialTheme.downColor,
      wickUpColor: initialTheme.wickUpColor,
      wickDownColor: initialTheme.wickDownColor,
      priceLineColor: initialTheme.priceLineColor,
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
        vertLines: { visible: theme.showGrid, color: theme.gridColor },
        horzLines: { visible: theme.showGrid, color: theme.gridColor },
      },
    });

    candleSeries.applyOptions({
      upColor: theme.upColor,
      downColor: theme.downColor,
      borderUpColor: theme.upColor,
      borderDownColor: theme.downColor,
      wickUpColor: theme.wickUpColor,
      wickDownColor: theme.wickDownColor,
      priceLineColor: theme.priceLineColor,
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

  // 4. Connect BinanceStream setiap kali symbol / timeframe / tickSize berubah
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const deltaSeries = deltaSeriesRef.current;
    if (!candleSeries || !deltaSeries) return;

    aggregatorRef.current.reset(timeframe, tickSize);
    candleSeries.setData([]);
    deltaSeries.setData([]);
    setHud(null);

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
        onDepthUpdate(depth);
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
              <span className="rounded bg-[#1e222d] px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-300">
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

          {/* Baris kedua: Orderflow Metrics */}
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

      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
};
