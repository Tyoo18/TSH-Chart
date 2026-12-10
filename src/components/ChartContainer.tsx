import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  LineStyle,
  TickMarkType,
  type Time,
  createChart,
} from "lightweight-charts";
import { BinanceStream } from "../core/BinanceStream";
import { CandleAggregator, TIMEFRAME_SECONDS } from "../core/CandleAggregator";
import { LiquidityHeatmapEngine } from "../core/LiquidityHeatmapEngine";
import {
  type HeatmapOverlayOptions,
  HeatmapPrimitive,
} from "../plugins/HeatmapPrimitive";
import {
  type DrawingOverlayOptions,
  DrawingPrimitive,
  createInitialDrawingObject,
} from "../plugins/DrawingPrimitive";
import {
  FOOTPRINT_ZOOM_MIN_SPACING,
  FootprintPrimitive,
} from "../plugins/FootprintPrimitive";
import {
  DEFAULT_BIG_TRADES_SETTINGS,
  DEFAULT_DELTA_SETTINGS,
  DEFAULT_DOM_HEATMAP_SETTINGS,
  DEFAULT_ICEBERG_DETECTOR_SETTINGS,
  DEFAULT_FOOTPRINT_SETTINGS,
  DEFAULT_FOOTPRINT_TABLE_SETTINGS,
  DEFAULT_VOLUME_PROFILE_SETTINGS,
  DEFAULT_VWAP_SETTINGS,
  EMPTY_DRAWINGS,
  getDefaultHeatmapTickSize,
  useTerminalStore,
} from "../store/useTerminalStore";
import type {
  DrawingObject,
  DrawingPoint,
  FootprintCandle,
  LineStyleType,
  OrderBookSnapshot,
} from "../types/market";
import { FloatingDrawingBar } from "./FloatingDrawingBar";
import { DrawingSettingsModal } from "./DrawingSettingsModal";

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

type DrawingInteraction =
  | {
      kind: "creating";
      downCssX: number;
      downCssY: number;
    }
  | {
      kind: "editing";
      drawingId: string;
      handleIndex: number | "body";
      origDrawing: DrawingObject;
      startPoint: DrawingPoint;
    };

function getPriceDecimals(symbol: string, referencePrice?: number): number {
  const upper = symbol.toUpperCase();
  if (upper === "XAGUSDT") return 3;
  if (
    upper === "BTCUSDT" ||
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

function hexToRgba(hex: string, alpha: number): string {
  if (hex === "transparent" || hex === "rgba(0,0,0,0)") return "rgba(0,0,0,0)";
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

export const ChartContainer: React.FC<ChartContainerProps> = React.memo(
  ({ aggregatorRef, onDepthUpdate }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const chartRef = useRef<IChartApi | null>(null);
    const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
    const deltaSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
    const primitiveRef = useRef<FootprintPrimitive | null>(null);
    const heatmapPrimitiveRef = useRef<HeatmapPrimitive | null>(null);
    const drawingPrimitiveRef = useRef<DrawingPrimitive | null>(null);
    const heatmapEngineRef = useRef<LiquidityHeatmapEngine | null>(null);
    if (!heatmapEngineRef.current) {
      heatmapEngineRef.current = new LiquidityHeatmapEngine(() => {
        heatmapDirtyRef.current = true;
      });
    }

    const internalDepthRef = useRef<OrderBookSnapshot | null>(null);
    const hoveredTimeRef = useRef<number | null>(null);
    const primitiveDirtyRef = useRef<boolean>(false);
    const heatmapDirtyRef = useRef<boolean>(false);
    const drawingDirtyRef = useRef<boolean>(false);
    const draftDrawingRef = useRef<DrawingObject | null>(null);
    const drawingInteractionRef = useRef<DrawingInteraction | null>(null);

    const lastSeriesTimeRef = useRef<number>(0);
    const lastHudSigRef = useRef<string>("");
    const useThinCandlesRef = useRef<boolean>(false);

    const lastBadgeElRef = useRef<HTMLDivElement | null>(null);
    const lastPriceTextRef = useRef<HTMLSpanElement | null>(null);
    const lastTimerTextRef = useRef<HTMLSpanElement | null>(null);
    const askBadgeElRef = useRef<HTMLDivElement | null>(null);
    const askPriceTextRef = useRef<HTMLSpanElement | null>(null);
    const bidBadgeElRef = useRef<HTMLDivElement | null>(null);
    const bidPriceTextRef = useRef<HTMLSpanElement | null>(null);

    const symbol = useTerminalStore((s) => s.symbol);
    const timeframe = useTerminalStore((s) => s.timeframe);
    const connectionStatus = useTerminalStore((s) => s.connectionStatus);
    const setConnectionStatus = useTerminalStore((s) => s.setConnectionStatus);
    const indicators = useTerminalStore((s) => s.indicators);
    const theme = useTerminalStore((s) => s.theme);
    const footprint = useTerminalStore((s) => s.footprint);

    const activeTool = useTerminalStore((s) => s.activeTool);
    const selectedDrawingId = useTerminalStore((s) => s.selectedDrawingId);
    const hideAllDrawings = useTerminalStore((s) => s.hideAllDrawings);
    const lockAllDrawings = useTerminalStore((s) => s.lockAllDrawings);
    const symbolDrawings = useTerminalStore(
      (s) => s.drawingsBySymbol[symbol] ?? EMPTY_DRAWINGS,
    );

    const [settingsDrawingId, setSettingsDrawingId] = useState<string | null>(
      null,
    );

    const visibleFootprints = useMemo(
      () =>
        indicators
          .filter((i) => i.id === "footprint" && i.visible)
          .map((i) => i.footprint ?? DEFAULT_FOOTPRINT_SETTINGS),
      [indicators],
    );

    const visibleFootprintTables = useMemo(
      () =>
        indicators
          .filter((i) => i.id === "footprint_table" && i.visible)
          .map((i) => i.footprintTable ?? DEFAULT_FOOTPRINT_TABLE_SETTINGS),
      [indicators],
    );

    const visibleBigTrades = useMemo(
      () =>
        indicators
          .filter((i) => i.id === "big_trades" && i.visible)
          .map((i) => i.bigTrades ?? DEFAULT_BIG_TRADES_SETTINGS),
      [indicators],
    );

    const visibleVolumeProfiles = useMemo(
      () =>
        indicators
          .filter((i) => i.id === "volume_profile" && i.visible)
          .map((i) => i.volumeProfile ?? DEFAULT_VOLUME_PROFILE_SETTINGS),
      [indicators],
    );

    const visibleVwaps = useMemo(
      () =>
        indicators
          .filter((i) => i.id === "vwap" && i.visible)
          .map((i) => i.vwap ?? DEFAULT_VWAP_SETTINGS),
      [indicators],
    );

    const visibleHeatmaps = useMemo(
      () =>
        indicators
          .filter((i) => i.id === "dom_heatmap" && i.visible)
          .map((i) => i.domHeatmap ?? DEFAULT_DOM_HEATMAP_SETTINGS),
      [indicators],
    );

    const visibleIcebergs = useMemo(
      () =>
        indicators
          .filter((i) => i.id === "iceberg_detector" && i.visible)
          .map((i) => i.icebergDetector ?? DEFAULT_ICEBERG_DETECTOR_SETTINGS),
      [indicators],
    );

    const heatmapOptionsRef = useRef<HeatmapOverlayOptions>({
      heatmaps: visibleHeatmaps,
      icebergs: visibleIcebergs,
      theme,
    });
    heatmapOptionsRef.current = {
      heatmaps: visibleHeatmaps,
      icebergs: visibleIcebergs,
      theme,
    };

    const activeDeltaInstance = useMemo(
      () => indicators.find((i) => i.id === "delta" && i.visible),
      [indicators],
    );
    const showDeltaHistogram = Boolean(activeDeltaInstance);
    const deltaStyle = activeDeltaInstance?.delta ?? DEFAULT_DELTA_SETTINGS;

    const activeTableRows = useMemo(() => {
      if (visibleFootprintTables.length === 0) return 0;
      const t = visibleFootprintTables[0];
      let count = 0;
      if (t.showVolume) count++;
      if (t.showBuyVol) count++;
      if (t.showSellVol) count++;
      if (t.showDelta) count++;
      if (t.showDeltaPct) count++;
      if (t.showCvd) count++;
      if (t.showTrades) count++;
      return count;
    }, [visibleFootprintTables]);

    const activeTableRowsRef = useRef(activeTableRows);
    activeTableRowsRef.current = activeTableRows;

    const themeRef = useRef(theme);
    themeRef.current = theme;

    const deltaStyleRef = useRef(deltaStyle);
    deltaStyleRef.current = deltaStyle;

    const symbolRef = useRef(symbol);
    symbolRef.current = symbol;

    const timeframeRef = useRef(timeframe);
    timeframeRef.current = timeframe;

    const optionsRef = useRef({
      symbol,
      footprints: visibleFootprints,
      footprintTables: visibleFootprintTables,
      bigTradesList: visibleBigTrades,
      volumeProfiles: visibleVolumeProfiles,
      vwaps: visibleVwaps,
      theme,
    });
    optionsRef.current = {
      symbol,
      footprints: visibleFootprints,
      footprintTables: visibleFootprintTables,
      bigTradesList: visibleBigTrades,
      volumeProfiles: visibleVolumeProfiles,
      vwaps: visibleVwaps,
      theme,
    };

    const drawingOptionsRef = useRef<DrawingOverlayOptions>({
      symbol,
      timeframe,
      drawings: symbolDrawings,
      draftDrawing: null,
      selectedDrawingId,
      hideAllDrawings,
      lockAllDrawings,
      theme,
    });
    drawingOptionsRef.current = {
      symbol,
      timeframe,
      drawings: symbolDrawings,
      draftDrawing: draftDrawingRef.current,
      selectedDrawingId,
      hideAllDrawings,
      lockAllDrawings,
      theme,
    };

    const [hud, setHud] = useState<HudStats | null>(null);
    const [isAutoScale, setIsAutoScale] = useState<boolean>(true);
    const [containerHeight, setContainerHeight] = useState<number>(600);

    const applyCandleAppearance = useRef(() => {
      const chart = chartRef.current;
      const candleSeries = candleSeriesRef.current;
      if (!chart || !candleSeries) return;

      const t = themeRef.current;
      const fps = optionsRef.current.footprints;
      const barSpacing = chart.timeScale().options().barSpacing;
      const hasThinCandleLayout = fps.some(
        (fp) =>
          fp.displayMode === "split_bid_ask" ||
          fp.displayMode === "bid_ask" ||
          fp.displayMode === "delta_profile" ||
          fp.displayMode === "bid_ask_profile" ||
          fp.position === "right",
      );
      const thinMode =
        hasThinCandleLayout && barSpacing >= FOOTPRINT_ZOOM_MIN_SPACING;

      useThinCandlesRef.current = thinMode;

      if (thinMode) {
        candleSeries.applyOptions({
          upColor: "rgba(0,0,0,0)",
          downColor: "rgba(0,0,0,0)",
          borderVisible: false,
          wickVisible: false,
          priceLineVisible: t.showLastPriceLine && t.priceLineLength === "full",
          priceLineColor: t.priceLineColor,
          priceLineStyle: mapLineStyle(t.priceLineStyle),
        });
      } else {
        candleSeries.applyOptions({
          upColor: t.upColor,
          downColor: t.downColor,
          borderVisible: t.showBorders,
          borderUpColor: t.borderUpColor,
          borderDownColor: t.borderDownColor,
          wickVisible: t.showWicks,
          wickUpColor: t.wickUpColor,
          wickDownColor: t.wickDownColor,
          priceLineVisible: t.showLastPriceLine && t.priceLineLength === "full",
          priceLineColor: t.priceLineColor,
          priceLineStyle: mapLineStyle(t.priceLineStyle),
        });
      }
    });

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

      const sig = `${latestCandle.close}|${targetCandle.time}|${targetCandle.close}|${targetCandle.delta.toFixed(2)}|${cvd.toFixed(1)}`;
      if (sig === lastHudSigRef.current) return;
      lastHudSigRef.current = sig;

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

    const syncAxisBadgesDom = useRef(() => {
      const series = candleSeriesRef.current;
      const container = containerRef.current;
      const latest = aggregatorRef.current.getLatestCandle();
      const lastEl = lastBadgeElRef.current;
      const askEl = askBadgeElRef.current;
      const bidEl = bidBadgeElRef.current;

      if (!series || !container || !latest || !lastEl || !askEl || !bidEl) {
        return;
      }

      const t = themeRef.current;
      const decimals = getPriceDecimals(symbolRef.current, latest.close);
      const tableReservedPx = activeTableRowsRef.current * 17;
      const maxBottom = Math.max(
        40,
        container.clientHeight - 28 - tableReservedPx,
      );

      interface BadgeSlot {
        el: HTMLDivElement;
        top: number;
        height: number;
      }
      const visibleSlots: BadgeSlot[] = [];

      const yLast = series.priceToCoordinate(latest.close);
      if (yLast !== null) {
        const tfSec = TIMEFRAME_SECONDS[timeframeRef.current];
        const nowSec = Math.floor(Date.now() / 1000);
        const remaining = latest.time + tfSec - nowSec;
        const height = t.showCountdown ? 31 : 19;

        if (lastPriceTextRef.current) {
          lastPriceTextRef.current.textContent = latest.close.toFixed(decimals);
        }
        if (lastTimerTextRef.current) {
          lastTimerTextRef.current.style.display = t.showCountdown
            ? "block"
            : "none";
          if (t.showCountdown) {
            lastTimerTextRef.current.textContent = formatCountdown(remaining);
          }
        }

        lastEl.style.display = "flex";
        lastEl.style.height = `${height}px`;
        visibleSlots.push({
          el: lastEl,
          top: yLast - height / 2,
          height,
        });
      } else {
        lastEl.style.display = "none";
      }

      const bestAsk = t.showBidAskLines
        ? internalDepthRef.current?.asks?.[0]?.price
        : undefined;
      const bestBid = t.showBidAskLines
        ? internalDepthRef.current?.bids?.[0]?.price
        : undefined;

      if (bestAsk !== undefined) {
        const yAsk = series.priceToCoordinate(bestAsk);
        if (yAsk !== null) {
          const height = 18;
          if (askPriceTextRef.current) {
            askPriceTextRef.current.textContent = bestAsk.toFixed(decimals);
          }
          askEl.style.display = "flex";
          askEl.style.height = `${height}px`;
          visibleSlots.push({
            el: askEl,
            top: yAsk - height / 2,
            height,
          });
        } else {
          askEl.style.display = "none";
        }
      } else {
        askEl.style.display = "none";
      }

      if (bestBid !== undefined) {
        const yBid = series.priceToCoordinate(bestBid);
        if (yBid !== null) {
          const height = 18;
          if (bidPriceTextRef.current) {
            bidPriceTextRef.current.textContent = bestBid.toFixed(decimals);
          }
          bidEl.style.display = "flex";
          bidEl.style.height = `${height}px`;
          visibleSlots.push({
            el: bidEl,
            top: yBid - height / 2,
            height,
          });
        } else {
          bidEl.style.display = "none";
        }
      } else {
        bidEl.style.display = "none";
      }

      visibleSlots.sort((a, b) => a.top - b.top);

      if (t.noOverlappingLabels && visibleSlots.length > 1) {
        const gap = 2;
        for (let i = 1; i < visibleSlots.length; i++) {
          const prev = visibleSlots[i - 1];
          const curr = visibleSlots[i];
          if (curr.top < prev.top + prev.height + gap) {
            curr.top = prev.top + prev.height + gap;
          }
        }

        const overflow =
          visibleSlots[visibleSlots.length - 1].top +
          visibleSlots[visibleSlots.length - 1].height -
          maxBottom;
        if (overflow > 0) {
          visibleSlots[visibleSlots.length - 1].top -= overflow;
          for (let i = visibleSlots.length - 2; i >= 0; i--) {
            const next = visibleSlots[i + 1];
            const curr = visibleSlots[i];
            if (curr.top + curr.height + gap > next.top) {
              curr.top = Math.max(4, next.top - curr.height - gap);
            }
          }
        }
      }

      for (const slot of visibleSlots) {
        slot.el.style.transform = `translate3d(0, ${Math.round(slot.top)}px, 0)`;
      }
    });

    // 1. Setup Chart Instance + Primitives + Drawing Pointer & Keyboard Handlers
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;

      const initialTheme = themeRef.current;
      setContainerHeight(el.clientHeight || 600);

      const chart = createChart(el, {
        layout: {
          background: { type: ColorType.Solid, color: initialTheme.background },
          textColor: "#9ca3af",
          fontFamily: '"JetBrains Mono", ui-monospace, monospace',
          fontSize: 11,
          attributionLogo: false,
        },
        localization: {
          timeFormatter: (time: Time) => {
            if (typeof time !== "number") return String(time);
            const d = new Date(time * 1000);
            return d.toLocaleString("en-GB", {
              timeZone: "Asia/Jakarta",
              day: "2-digit",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            });
          },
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
          tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) => {
            if (typeof time !== "number") return "";
            const d = new Date(time * 1000);
            if (
              tickMarkType === TickMarkType.DayOfMonth ||
              tickMarkType === TickMarkType.Month ||
              tickMarkType === TickMarkType.Year
            ) {
              return d.toLocaleDateString("en-GB", {
                timeZone: "Asia/Jakarta",
                day: "2-digit",
                month: "short",
              });
            }
            return d.toLocaleTimeString("en-GB", {
              timeZone: "Asia/Jakarta",
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            });
          },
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

      const heatmapPrimitive = new HeatmapPrimitive(
        () => heatmapEngineRef.current!,
        () => heatmapOptionsRef.current,
      );
      candleSeries.attachPrimitive(heatmapPrimitive);

      const primitive = new FootprintPrimitive(
        () => aggregatorRef.current,
        () => optionsRef.current,
        () => internalDepthRef.current,
      );
      candleSeries.attachPrimitive(primitive);

      const drawingPrimitive = new DrawingPrimitive(
        () => aggregatorRef.current,
        () => drawingOptionsRef.current,
      );
      candleSeries.attachPrimitive(drawingPrimitive);

      chart.subscribeCrosshairMove((param) => {
        if (param.time && typeof param.time === "number") {
          hoveredTimeRef.current = param.time;
        } else {
          hoveredTimeRef.current = null;
        }
        syncHud.current();
        syncAxisBadgesDom.current();
      });

      chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
        applyCandleAppearance.current();
        syncAxisBadgesDom.current();
      });

      const resolveChartPoint = (
        cssX: number,
        cssY: number,
        useMagnet: boolean,
      ): DrawingPoint | null => {
        const time = drawingPrimitive.cssXToTime(cssX);
        const rawPrice = drawingPrimitive.cssYToPrice(cssY);
        if (time === null || rawPrice === null) return null;
        const price = useMagnet
          ? drawingPrimitive.snapPriceToOhlc(cssX, rawPrice)
          : rawPrice;
        return { time, price };
      };

      const setChartPanEnabled = (enabled: boolean) => {
        chart.applyOptions({
          handleScroll: { pressedMouseMove: enabled },
        });
      };

      let isPanningChart = false;
      let dragStartY = 0;

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0) return;

        const rect = el.getBoundingClientRect();
        const cssX = e.clientX - rect.left;
        const cssY = e.clientY - rect.top;

        // Biarkan klik di area price scale kanan bekerja normal
        if (cssX > chart.timeScale().width()) {
          return;
        }

        const state = useTerminalStore.getState();
        const useMagnet = state.magnetEnabled || e.ctrlKey || e.metaKey;
        const point = resolveChartPoint(cssX, cssY, useMagnet);

        // Mode menggambar tool aktif
        if (state.activeTool !== "cursor" && point) {
          setChartPanEnabled(false);

          if (!draftDrawingRef.current) {
            const draft = createInitialDrawingObject(
              state.activeTool,
              state.symbol,
              point,
              state.theme.uiAccent,
            );

            const isSingleClick =
              state.activeTool === "hline" ||
              state.activeTool === "ray" ||
              state.activeTool === "avp" ||
              state.activeTool === "avwap";

            if (isSingleClick) {
              state.addDrawing(draft);
              drawingDirtyRef.current = true;
              setChartPanEnabled(true);
            } else {
              draftDrawingRef.current = draft;
              drawingOptionsRef.current.draftDrawing = draft;
              drawingInteractionRef.current = {
                kind: "creating",
                downCssX: cssX,
                downCssY: cssY,
              };
              drawingDirtyRef.current = true;
            }
          } else {
            // Klik kedua untuk menyelesaikan drawing 2-titik
            const finished: DrawingObject = {
              ...draftDrawingRef.current,
              points: [draftDrawingRef.current.points[0], point],
            };
            draftDrawingRef.current = null;
            drawingOptionsRef.current.draftDrawing = null;
            drawingInteractionRef.current = null;
            state.addDrawing(finished);
            drawingDirtyRef.current = true;
            setChartPanEnabled(true);
          }
          return;
        }

        // Mode cursor: cek apakah user klik drawing yang ada
        const hit = drawingPrimitive.hitTestDrawing(cssX, cssY);
        if (hit && point) {
          state.selectDrawing(hit.drawingId);
          const list = state.drawingsBySymbol[state.symbol] ?? [];
          const target = list.find((d) => d.id === hit.drawingId);

          if (target && !target.locked && !state.lockAllDrawings) {
            setChartPanEnabled(false);
            drawingInteractionRef.current = {
              kind: "editing",
              drawingId: hit.drawingId,
              handleIndex: hit.handleIndex,
              origDrawing: {
                ...target,
                points: target.points.map((p) => ({ ...p })),
              },
              startPoint: point,
            };
          }
          drawingDirtyRef.current = true;
          return;
        }

        if (state.selectedDrawingId !== null) {
          state.selectDrawing(null);
          drawingDirtyRef.current = true;
        }

        isPanningChart = true;
        dragStartY = e.clientY;
      };

      const onPointerMove = (e: PointerEvent) => {
        const rect = el.getBoundingClientRect();
        const cssX = e.clientX - rect.left;
        const cssY = e.clientY - rect.top;

        const state = useTerminalStore.getState();
        const useMagnet = state.magnetEnabled || e.ctrlKey || e.metaKey;
        const interaction = drawingInteractionRef.current;

        if (interaction?.kind === "creating" && draftDrawingRef.current) {
          const point = resolveChartPoint(cssX, cssY, useMagnet);
          if (point) {
            const updatedDraft: DrawingObject = {
              ...draftDrawingRef.current,
              points: [draftDrawingRef.current.points[0], point],
            };
            draftDrawingRef.current = updatedDraft;
            drawingOptionsRef.current.draftDrawing = updatedDraft;
            drawingDirtyRef.current = true;
          }
          return;
        }

        if (interaction?.kind === "editing") {
          const point = resolveChartPoint(cssX, cssY, useMagnet);
          if (!point) return;

          const { origDrawing, handleIndex, startPoint, drawingId } =
            interaction;

          if (handleIndex === "body") {
            const dt = point.time - startPoint.time;
            const dp = point.price - startPoint.price;
            const movedPoints = origDrawing.points.map((p) => ({
              time: p.time + dt,
              price: p.price + dp,
            }));
            const partial: Partial<DrawingObject> = { points: movedPoints };
            if (origDrawing.stopPrice !== undefined) {
              partial.stopPrice = origDrawing.stopPrice + dp;
            }
            if (origDrawing.targetPrice !== undefined) {
              partial.targetPrice = origDrawing.targetPrice + dp;
            }
            state.updateDrawing(state.symbol, drawingId, partial);
          } else if (
            origDrawing.type === "long_position" ||
            origDrawing.type === "short_position"
          ) {
            const p0 = origDrawing.points[0];
            const p1 = origDrawing.points[1] ?? p0;

            if (handleIndex === 0) {
              state.updateDrawing(state.symbol, drawingId, {
                points: [point, { ...p1 }],
              });
            } else if (handleIndex === 1) {
              state.updateDrawing(state.symbol, drawingId, {
                points: [{ ...p0 }, { time: point.time, price: point.price }],
                targetPrice: point.price,
              });
            } else if (handleIndex === 2) {
              state.updateDrawing(state.symbol, drawingId, {
                points: [{ ...p0 }, { time: point.time, price: p1.price }],
                stopPrice: point.price,
              });
            }
          } else {
            const nextPoints = origDrawing.points.map((p) => ({ ...p }));
            if (handleIndex >= 0 && handleIndex < nextPoints.length) {
              nextPoints[handleIndex] = point;
              state.updateDrawing(state.symbol, drawingId, {
                points: nextPoints,
              });
            }
          }

          drawingDirtyRef.current = true;
          return;
        }

        if (isPanningChart) {
          if (Math.abs(e.clientY - dragStartY) > 4) {
            const rightScale = chart.priceScale("right");
            if (rightScale.options().autoScale) {
              rightScale.applyOptions({ autoScale: false });
              setIsAutoScale(false);
            }
          }
          syncAxisBadgesDom.current();
          return;
        }

        // Hover cursor feedback saat mode cursor
        if (state.activeTool === "cursor") {
          const hit = drawingPrimitive.hitTestDrawing(cssX, cssY);
          el.style.cursor = hit ? "pointer" : "crosshair";
        } else {
          el.style.cursor = "crosshair";
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        const rect = el.getBoundingClientRect();
        const cssX = e.clientX - rect.left;
        const cssY = e.clientY - rect.top;

        const state = useTerminalStore.getState();
        const interaction = drawingInteractionRef.current;

        if (interaction?.kind === "creating" && draftDrawingRef.current) {
          const dragDist = Math.hypot(
            cssX - interaction.downCssX,
            cssY - interaction.downCssY,
          );
          if (dragDist > 6) {
            const useMagnet = state.magnetEnabled || e.ctrlKey || e.metaKey;
            const endPt =
              resolveChartPoint(cssX, cssY, useMagnet) ??
              draftDrawingRef.current.points[1];
            const finished: DrawingObject = {
              ...draftDrawingRef.current,
              points: [draftDrawingRef.current.points[0], endPt],
            };
            draftDrawingRef.current = null;
            drawingOptionsRef.current.draftDrawing = null;
            drawingInteractionRef.current = null;
            state.addDrawing(finished);
            drawingDirtyRef.current = true;
            setChartPanEnabled(true);
          }
        } else if (interaction?.kind === "editing") {
          drawingInteractionRef.current = null;
          setChartPanEnabled(true);
        }

        isPanningChart = false;
        syncAxisBadgesDom.current();
      };

      const onKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        const isTyping =
          target?.tagName === "INPUT" ||
          target?.tagName === "TEXTAREA" ||
          target?.isContentEditable;
        if (isTyping) return;

        const state = useTerminalStore.getState();

        if (e.key === "Escape") {
          if (draftDrawingRef.current) {
            draftDrawingRef.current = null;
            drawingOptionsRef.current.draftDrawing = null;
            drawingInteractionRef.current = null;
            setChartPanEnabled(true);
            drawingDirtyRef.current = true;
            return;
          }
          if (state.activeTool !== "cursor") {
            state.setActiveTool("cursor");
            return;
          }
          if (state.selectedDrawingId) {
            state.selectDrawing(null);
            drawingDirtyRef.current = true;
          }
        } else if (
          (e.key === "Delete" || e.key === "Backspace") &&
          state.selectedDrawingId
        ) {
          e.preventDefault();
          state.removeDrawing(state.symbol, state.selectedDrawingId);
          drawingDirtyRef.current = true;
        }
      };

      const onWheel = () => {
        applyCandleAppearance.current();
        syncAxisBadgesDom.current();
      };

      const onDoubleClick = (e: MouseEvent) => {
        const rect = el.getBoundingClientRect();
        const cssX = e.clientX - rect.left;
        const cssY = e.clientY - rect.top;
        if (cssX > chart.timeScale().width()) return;

        const hit = drawingPrimitive.hitTestDrawing(cssX, cssY);
        if (hit) {
          useTerminalStore.getState().selectDrawing(hit.drawingId);
          setSettingsDrawingId(hit.drawingId);
          drawingDirtyRef.current = true;
        }
      };

      el.addEventListener("pointerdown", onPointerDown);
      el.addEventListener("wheel", onWheel, { passive: true });
      el.addEventListener("dblclick", onDoubleClick);
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("keydown", onKeyDown);

      const resizeObserver = new ResizeObserver((entries) => {
        const rect = entries[0]?.contentRect;
        if (rect && rect.width > 0 && rect.height > 0) {
          setContainerHeight(rect.height);
          chart.applyOptions({ width: rect.width, height: rect.height });
          primitiveDirtyRef.current = true;
          drawingDirtyRef.current = true;
          syncAxisBadgesDom.current();
        }
      });
      resizeObserver.observe(el);

      chartRef.current = chart;
      candleSeriesRef.current = candleSeries;
      deltaSeriesRef.current = deltaSeries;
      heatmapPrimitiveRef.current = heatmapPrimitive;
      primitiveRef.current = primitive;
      drawingPrimitiveRef.current = drawingPrimitive;

      return () => {
        el.removeEventListener("pointerdown", onPointerDown);
        el.removeEventListener("wheel", onWheel);
        el.removeEventListener("dblclick", onDoubleClick);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("keydown", onKeyDown);
        resizeObserver.disconnect();
        candleSeries.detachPrimitive(heatmapPrimitive);
        candleSeries.detachPrimitive(primitive);
        candleSeries.detachPrimitive(drawingPrimitive);
        chart.remove();
        chartRef.current = null;
        candleSeriesRef.current = null;
        deltaSeriesRef.current = null;
        heatmapPrimitiveRef.current = null;
        primitiveRef.current = null;
        drawingPrimitiveRef.current = null;
      };
    }, [aggregatorRef]);

    const customHeatmapTick = visibleHeatmaps[0]?.tickSize ?? 0;
    const resolvedHeatmapTick =
      customHeatmapTick > 0
        ? customHeatmapTick
        : getDefaultHeatmapTickSize(symbol);

    // 2. Re-bucket Footprint Tick Size secara instan di memori (independen dari Heatmap)
    useEffect(() => {
      aggregatorRef.current.recalculateTickSize(footprint.tickSize);
      primitiveDirtyRef.current = true;
      syncHud.current();
    }, [footprint.tickSize, aggregatorRef]);

    // 2b. Re-bucket Heatmap Tick Size secara independen
    useEffect(() => {
      heatmapEngineRef.current?.recalculateTickSize(resolvedHeatmapTick);
      heatmapDirtyRef.current = true;
    }, [resolvedHeatmapTick]);

    // 3. Live sync Appearance, Footprint, Footprint Table, Big Trades, Volume Profile & VWAP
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

      applyCandleAppearance.current();

      const alpha = Math.max(0.1, Math.min(1, deltaStyle.opacity / 100));
      const candles = aggregatorRef.current.getCandles();
      if (candles.length > 0) {
        deltaSeries.setData(
          candles.map((c) => ({
            time: c.time as Time,
            value: c.delta,
            color:
              c.delta >= 0
                ? hexToRgba(deltaStyle.upColor, alpha)
                : hexToRgba(deltaStyle.downColor, alpha),
          })),
        );
      }

      primitiveDirtyRef.current = true;
      heatmapDirtyRef.current = true;
      drawingDirtyRef.current = true;
      syncAxisBadgesDom.current();
    }, [
      symbol,
      theme,
      visibleFootprints,
      visibleFootprintTables,
      visibleBigTrades,
      visibleVolumeProfiles,
      visibleVwaps,
      visibleHeatmaps,
      visibleIcebergs,
      deltaStyle,
      aggregatorRef,
    ]);

    // 3b. Sync Drawings state perubahan ke canvas
    useEffect(() => {
      drawingDirtyRef.current = true;
    }, [
      symbol,
      timeframe,
      symbolDrawings,
      selectedDrawingId,
      hideAllDrawings,
      lockAllDrawings,
      activeTool,
    ]);

    // 4. Toggle visibilitas Volume Delta Histogram & margin bawah untuk Footprint Table
    useEffect(() => {
      const chart = chartRef.current;
      const deltaSeries = deltaSeriesRef.current;
      if (!chart || !deltaSeries) return;

      const tableHeightPx = activeTableRows * 17;
      const safeHeight = Math.max(300, containerHeight);
      const tableMarginRatio =
        tableHeightPx > 0 ? Math.min(0.42, tableHeightPx / safeHeight) : 0;

      const deltaBottom = tableMarginRatio > 0 ? tableMarginRatio + 0.01 : 0.01;
      const deltaTop = Math.max(0.52, 0.83 - tableMarginRatio);

      deltaSeries.applyOptions({ visible: showDeltaHistogram });
      chart.priceScale("delta").applyOptions({
        scaleMargins: {
          top: deltaTop,
          bottom: deltaBottom,
        },
      });

      const rightBottom = Math.min(
        0.65,
        (showDeltaHistogram ? 0.22 : 0.06) + tableMarginRatio,
      );

      chart.priceScale("right").applyOptions({
        scaleMargins: {
          top: 0.08,
          bottom: rightBottom,
        },
      });

      syncAxisBadgesDom.current();
    }, [showDeltaHistogram, activeTableRows, containerHeight]);

    // 5. Connect BinanceStream + Reset Y-Axis AutoScale saat ganti pair/TF
    useEffect(() => {
      const candleSeries = candleSeriesRef.current;
      const deltaSeries = deltaSeriesRef.current;
      if (!candleSeries || !deltaSeries) return;

      const state = useTerminalStore.getState();
      const currentTick = state.footprint.tickSize;
      const hmInst = state.indicators.find(
        (i) => i.id === "dom_heatmap" && i.visible,
      );
      const hmCustomTick = hmInst?.domHeatmap?.tickSize ?? 0;
      const hmTick =
        hmCustomTick > 0 ? hmCustomTick : getDefaultHeatmapTickSize(symbol);
      aggregatorRef.current.reset(timeframe, currentTick, symbol);
      heatmapEngineRef.current?.reset(symbol, timeframe, hmTick);
      candleSeries.setData([]);
      deltaSeries.setData([]);
      internalDepthRef.current = null;
      hoveredTimeRef.current = null;
      draftDrawingRef.current = null;
      drawingInteractionRef.current = null;
      lastSeriesTimeRef.current = 0;
      lastHudSigRef.current = "";
      setHud(null);

      chartRef.current?.priceScale("right").applyOptions({ autoScale: true });
      setIsAutoScale(true);

      let hudDirty = false;
      let rafId = 0;

      const frameLoop = () => {
        if (heatmapDirtyRef.current) {
          heatmapDirtyRef.current = false;
          heatmapPrimitiveRef.current?.triggerUpdate();
        }
        if (primitiveDirtyRef.current) {
          primitiveDirtyRef.current = false;
          primitiveRef.current?.triggerUpdate();
        }
        if (drawingDirtyRef.current) {
          drawingDirtyRef.current = false;
          drawingPrimitiveRef.current?.triggerUpdate();
        }
        if (hudDirty) {
          hudDirty = false;
          syncHud.current();
        }
        syncAxisBadgesDom.current();
        rafId = requestAnimationFrame(frameLoop);
      };
      rafId = requestAnimationFrame(frameLoop);

      const stream = new BinanceStream({
        onHistoricalKlines: (klines) => {
          aggregatorRef.current.seedHistoricalCandles(klines);
          const allCandles = aggregatorRef.current.getCandles();
          const dl = deltaStyleRef.current;
          const alpha = Math.max(0.1, Math.min(1, dl.opacity / 100));

          if (allCandles.length > 0) {
            const latest = allCandles[allCandles.length - 1];
            lastSeriesTimeRef.current = latest.time;
            const decimals = getPriceDecimals(symbol, latest.close);
            candleSeries.applyOptions({
              priceFormat: {
                type: "price",
                precision: decimals,
                minMove: Number((1 / Math.pow(10, decimals)).toFixed(decimals)),
              },
            });
          }

          candleSeries.setData(
            allCandles.map((c) => ({
              time: c.time as Time,
              open: c.open,
              high: c.high,
              low: c.low,
              close: c.close,
            })),
          );

          deltaSeries.setData(
            allCandles.map((c) => ({
              time: c.time as Time,
              value: c.delta,
              color:
                c.delta >= 0
                  ? hexToRgba(dl.upColor, alpha)
                  : hexToRgba(dl.downColor, alpha),
            })),
          );

          chartRef.current
            ?.priceScale("right")
            .applyOptions({ autoScale: true });
          chartRef.current?.timeScale().scrollToRealTime();
          setIsAutoScale(true);
          applyCandleAppearance.current();

          primitiveDirtyRef.current = true;
          drawingDirtyRef.current = true;
          hudDirty = true;
        },
        onHistoricalTrades: (trades) => {
          if (trades.length === 0) return;
          aggregatorRef.current.seedRecentTrades(trades);
          const allCandles = aggregatorRef.current.getCandles();
          const dl = deltaStyleRef.current;
          const alpha = Math.max(0.1, Math.min(1, dl.opacity / 100));

          if (allCandles.length > 0) {
            lastSeriesTimeRef.current = allCandles[allCandles.length - 1].time;
            candleSeries.setData(
              allCandles.map((c) => ({
                time: c.time as Time,
                open: c.open,
                high: c.high,
                low: c.low,
                close: c.close,
              })),
            );
            deltaSeries.setData(
              allCandles.map((c) => ({
                time: c.time as Time,
                value: c.delta,
                color:
                  c.delta >= 0
                    ? hexToRgba(dl.upColor, alpha)
                    : hexToRgba(dl.downColor, alpha),
              })),
            );
          }

          primitiveDirtyRef.current = true;
          drawingDirtyRef.current = true;
          hudDirty = true;
        },
        onTrade: (trade) => {
          heatmapEngineRef.current?.processTrade(
            trade,
            heatmapOptionsRef.current.icebergs[0],
          );
          heatmapDirtyRef.current = true;
          const updatedCandle = aggregatorRef.current.processTrade(trade);
          const dl = deltaStyleRef.current;
          const alpha = Math.max(0.1, Math.min(1, dl.opacity / 100));

          const safeTime = Math.max(
            updatedCandle.time,
            lastSeriesTimeRef.current,
          );
          lastSeriesTimeRef.current = safeTime;

          const latestCandle =
            aggregatorRef.current.getLatestCandle() ?? updatedCandle;

          try {
            candleSeries.update({
              time: safeTime as Time,
              open: latestCandle.open,
              high: latestCandle.high,
              low: latestCandle.low,
              close: latestCandle.close,
            });

            deltaSeries.update({
              time: safeTime as Time,
              value: latestCandle.delta,
              color:
                latestCandle.delta >= 0
                  ? hexToRgba(dl.upColor, alpha)
                  : hexToRgba(dl.downColor, alpha),
            });
          } catch {
            const allCandles = aggregatorRef.current.getCandles();
            if (allCandles.length > 0) {
              lastSeriesTimeRef.current =
                allCandles[allCandles.length - 1].time;
              candleSeries.setData(
                allCandles.map((c) => ({
                  time: c.time as Time,
                  open: c.open,
                  high: c.high,
                  low: c.low,
                  close: c.close,
                })),
              );
              deltaSeries.setData(
                allCandles.map((c) => ({
                  time: c.time as Time,
                  value: c.delta,
                  color:
                    c.delta >= 0
                      ? hexToRgba(dl.upColor, alpha)
                      : hexToRgba(dl.downColor, alpha),
                })),
              );
            }
          }

          primitiveDirtyRef.current = true;
          drawingDirtyRef.current = true;
          hudDirty = true;
        },
        onDepth: (depth) => {
          internalDepthRef.current = depth;
          onDepthUpdate(depth);
          primitiveDirtyRef.current = true;
        },
        onFullDepth: (bids, asks) => {
          heatmapEngineRef.current?.processOrderBook(
            bids,
            asks,
            heatmapOptionsRef.current.icebergs[0],
          );
          heatmapDirtyRef.current = true;
        },
        onStatusChange: (status) => {
          setConnectionStatus(status);
        },
      });

      stream.connect(symbol, timeframe);

      return () => {
        cancelAnimationFrame(rafId);
        heatmapEngineRef.current?.destroy();
        stream.disconnect();
      };
    }, [symbol, timeframe, aggregatorRef, onDepthUpdate, setConnectionStatus]);

    const handleResetAutoScale = () => {
      chartRef.current?.priceScale("right").applyOptions({ autoScale: true });
      setIsAutoScale(true);
      syncAxisBadgesDom.current();
    };

    const lastTextColor = getContrastText(theme.priceLineColor);
    const askTextColor = getContrastText(theme.askLineColor);
    const bidTextColor = getContrastText(theme.bidLineColor);
    const autoScaleBottomPx = 28 + activeTableRows * 17;

    return (
      <div
        className="relative h-full w-full overflow-hidden select-none"
        style={{ backgroundColor: theme.background }}
      >
        {/* Floating Quick-Edit Bar saat drawing dipilih */}
        <FloatingDrawingBar onOpenSettings={(id) => setSettingsDrawingId(id)} />

        {/* Modal Setting Detail Drawing Tools */}
        <DrawingSettingsModal
          drawingId={settingsDrawingId}
          onClose={() => setSettingsDrawingId(null)}
        />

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
                Buy{" "}
                <span className="text-zinc-200">{hud.buyVol.toFixed(2)}</span>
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

        {/* Label Sumbu Harga Kanan */}
        <div className="pointer-events-none absolute inset-y-0 right-0 z-20 flex flex-col items-end">
          <div
            ref={lastBadgeElRef}
            style={{ display: "none", top: 0 }}
            className="absolute right-0 items-stretch font-mono text-[11px] leading-none tabular-nums shadow-sm will-change-transform"
          >
            <div
              style={{
                backgroundColor: theme.priceLineColor,
                color: lastTextColor,
              }}
              className="flex min-w-19 flex-col justify-center rounded-l-xs px-2"
            >
              <span ref={lastPriceTextRef} className="font-semibold" />
              <span
                ref={lastTimerTextRef}
                className="mt-0.5 text-[10px] opacity-90"
              />
            </div>
          </div>

          <div
            ref={askBadgeElRef}
            style={{ display: "none", top: 0 }}
            className="absolute right-0 items-stretch font-mono text-[11px] leading-none tabular-nums shadow-sm will-change-transform"
          >
            <span
              style={{
                backgroundColor: theme.askLineColor,
                color: askTextColor,
              }}
              className="mr-px flex items-center rounded-l-xs px-1.5 text-[10px] font-semibold"
            >
              Ask
            </span>
            <div
              style={{
                backgroundColor: theme.askLineColor,
                color: askTextColor,
              }}
              className="flex min-w-19 flex-col justify-center rounded-r-xs px-2"
            >
              <span ref={askPriceTextRef} className="font-semibold" />
            </div>
          </div>

          <div
            ref={bidBadgeElRef}
            style={{ display: "none", top: 0 }}
            className="absolute right-0 items-stretch font-mono text-[11px] leading-none tabular-nums shadow-sm will-change-transform"
          >
            <span
              style={{
                backgroundColor: theme.bidLineColor,
                color: bidTextColor,
              }}
              className="mr-px flex items-center rounded-l-xs px-1.5 text-[10px] font-semibold"
            >
              Bid
            </span>
            <div
              style={{
                backgroundColor: theme.bidLineColor,
                color: bidTextColor,
              }}
              className="flex min-w-19 flex-col justify-center rounded-r-xs px-2"
            >
              <span ref={bidPriceTextRef} className="font-semibold" />
            </div>
          </div>
        </div>

        {/* Tombol Auto-Scale (A) */}
        {!isAutoScale && (
          <button
            type="button"
            onClick={handleResetAutoScale}
            title="Auto (fits data to screen)"
            className="absolute right-2 z-30 flex h-5 w-5 items-center justify-center rounded border text-[10px] font-bold text-zinc-200 shadow transition-colors hover:text-white"
            style={{
              bottom: `${autoScaleBottomPx}px`,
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
  },
);
