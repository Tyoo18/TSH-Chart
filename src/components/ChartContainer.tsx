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
  open: number;
  high: number;
  low: number;
  close: number;
  buyVol: number;
  sellVol: number;
  delta: number;
  cvd: number;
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
  const setConnectionStatus = useTerminalStore((s) => s.setConnectionStatus);

  const optionsRef = useRef({ visible: showFootprint, tickSize });
  optionsRef.current = { visible: showFootprint, tickSize };

  const [hud, setHud] = useState<HudStats | null>(null);

  // Sync HUD stats (throttled lewat rAF agar tidak spam React render)
  const syncHud = useRef(() => {
    const candles = aggregatorRef.current.getCandles();
    if (candles.length === 0) return;

    const targetTime = hoveredTimeRef.current;
    let targetCandle: FootprintCandle = candles[candles.length - 1];
    let cvd = 0;

    for (const c of candles) {
      cvd += c.delta;
      if (targetTime !== null && c.time === targetTime) {
        targetCandle = c;
        break;
      }
    }

    setHud({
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

  // 1. Setup Chart Instance sekali saat mount
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: "#09090b" },
        textColor: "#a1a1aa",
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "#18181b" },
        horzLines: { color: "#18181b" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "#3f3f46", width: 1, style: 2 },
        horzLine: { color: "#3f3f46", width: 1, style: 2 },
      },
      rightPriceScale: {
        borderColor: "#27272a",
        scaleMargins: { top: 0.08, bottom: 0.24 },
      },
      timeScale: {
        borderColor: "#27272a",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
        barSpacing: 14,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#10b981",
      downColor: "#ef4444",
      borderUpColor: "#10b981",
      borderDownColor: "#ef4444",
      wickUpColor: "#10b981",
      wickDownColor: "#ef4444",
    });

    const deltaSeries = chart.addSeries(HistogramSeries, {
      priceScaleId: "delta",
      priceFormat: { type: "volume" },
    });

    chart.priceScale("delta").applyOptions({
      scaleMargins: { top: 0.82, bottom: 0.01 },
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

  // 2. Toggle visibilitas Footprint & Delta tanpa reconnect WS
  useEffect(() => {
    primitiveRef.current?.triggerUpdate();
  }, [showFootprint]);

  useEffect(() => {
    deltaSeriesRef.current?.applyOptions({ visible: showDeltaHistogram });
    chartRef.current?.priceScale("right").applyOptions({
      scaleMargins: {
        top: 0.08,
        bottom: showDeltaHistogram ? 0.24 : 0.06,
      },
    });
  }, [showDeltaHistogram]);

  // 3. Connect BinanceStream setiap kali symbol / timeframe / tickSize berubah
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
              ? "rgba(16, 185, 129, 0.65)"
              : "rgba(239, 68, 68, 0.65)",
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
              ? "rgba(16, 185, 129, 0.65)"
              : "rgba(239, 68, 68, 0.65)",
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
    <div className="relative h-full w-full select-none bg-zinc-950">
      {/* HUD Orderflow Bar Info */}
      {hud && (
        <div className="pointer-events-none absolute top-2.5 left-3 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 border border-zinc-800/80 bg-zinc-950/85 px-2.5 py-1 font-mono text-[11px] text-zinc-400 backdrop-blur-xs">
          <span className="font-semibold text-zinc-100">
            {symbol} · {timeframe}
          </span>
          <span>
            O <b className="font-normal text-zinc-200">{hud.open}</b>
          </span>
          <span>
            H <b className="font-normal text-zinc-200">{hud.high}</b>
          </span>
          <span>
            L <b className="font-normal text-zinc-200">{hud.low}</b>
          </span>
          <span>
            C <b className="font-normal text-zinc-200">{hud.close}</b>
          </span>
          <span className="text-emerald-400">Buy: {hud.buyVol.toFixed(2)}</span>
          <span className="text-rose-400">Sell: {hud.sellVol.toFixed(2)}</span>
          <span
            className={
              hud.delta >= 0
                ? "font-semibold text-emerald-400"
                : "font-semibold text-rose-400"
            }
          >
            Δ: {hud.delta >= 0 ? "+" : ""}
            {hud.delta.toFixed(2)}
          </span>
          <span className="text-zinc-300">
            CVD: {hud.cvd >= 0 ? "+" : ""}
            {hud.cvd.toFixed(1)}
          </span>
        </div>
      )}

      {/* Hint Zoom Footprint */}
      {showFootprint && (
        <div className="pointer-events-none absolute bottom-2 left-3 z-10 font-mono text-[10px] text-zinc-500">
          Scroll / zoom in pada chart untuk memunculkan sel Footprint (Sell ×
          Buy)
        </div>
      )}

      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
};
