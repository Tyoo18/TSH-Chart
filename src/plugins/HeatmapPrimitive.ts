import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  MouseEventParams,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";
import { TIMEFRAME_SECONDS } from "../core/CandleAggregator";
import { LiquidityHeatmapEngine } from "../core/LiquidityHeatmapEngine";
import type {
  ChartThemeSettings,
  DomHeatmapColorScheme,
  DomHeatmapSettings,
  HeatmapCandleColumn,
  IcebergDetectorSettings,
  LiquidityEvent,
} from "../types/market";

type CanvasTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export interface HeatmapOverlayOptions {
  heatmaps: DomHeatmapSettings[];
  icebergs: IcebergDetectorSettings[];
  theme: ChartThemeSettings;
}

interface HoveredEventMarker {
  event: LiquidityEvent;
  x: number;
  y: number;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return [56, 189, 248];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return [56, 189, 248];
  }
  return [r, g, b];
}

function hexToRgba(hex: string, alpha: number): string {
  if (hex === "transparent" || hex === "rgba(0,0,0,0)") return "rgba(0,0,0,0)";
  const [r, g, b] = parseHexRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatCompactQty(qty: number): string {
  if (qty >= 1000) return `${(qty / 1000).toFixed(1)}K`;
  if (qty >= 100) return qty.toFixed(0);
  if (qty >= 10) return qty.toFixed(1);
  return qty.toFixed(2);
}

/**
 * Bookmap-style thermal color ramp:
 * 0.0 -> deep navy/transparent
 * 0.35 -> cyan / electric blue
 * 0.72 -> amber / gold
 * 1.0 -> bright orange-red / white-hot
 */
function sampleHeatmapColor(
  t: number,
  side: "bid" | "ask",
  scheme: DomHeatmapColorScheme,
  maxAlpha: number,
  bidColorHex?: string,
  askColorHex?: string,
): string {
  const clamped = Math.max(0, Math.min(1, t));
  const alpha = Math.max(0.04, Math.min(1, clamped * maxAlpha));

  if (scheme === "bid_ask") {
    const chosenHex =
      side === "bid" ? (bidColorHex ?? "#06b6d4") : (askColorHex ?? "#f97316");
    if (chosenHex === "transparent" || chosenHex === "rgba(0,0,0,0)") {
      return "rgba(0,0,0,0)";
    }
    const [baseR, baseG, baseB] = parseHexRgb(chosenHex);
    const intensity = 0.35 + clamped * 0.65;
    const r = Math.round(baseR * intensity);
    const g = Math.round(baseG * intensity);
    const b = Math.round(baseB * intensity);
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }

  if (scheme === "amber") {
    const r = Math.round(120 + clamped * 135);
    const g = Math.round(55 + clamped * 165);
    const b = Math.round(10 + clamped * 40);
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }

  if (clamped < 0.35) {
    const k = clamped / 0.35;
    const r = Math.round(8 + k * 14);
    const g = Math.round(35 + k * 125);
    const b = Math.round(95 + k * 130);
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }
  if (clamped < 0.72) {
    const k = (clamped - 0.35) / 0.37;
    const r = Math.round(22 + k * 228);
    const g = Math.round(160 + k * 55);
    const b = Math.round(225 - k * 185);
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }
  const k = (clamped - 0.72) / 0.28;
  const r = 255;
  const g = Math.round(215 - k * 135);
  const b = Math.round(40 + k * 35);
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

class HeatmapBackgroundRenderer implements IPrimitivePaneRenderer {
  private chart: IChartApi;
  private series: ISeriesApi<SeriesType>;
  private getEngine: () => LiquidityHeatmapEngine;
  private getOptions: () => HeatmapOverlayOptions;

  constructor(
    chart: IChartApi,
    series: ISeriesApi<SeriesType>,
    getEngine: () => LiquidityHeatmapEngine,
    getOptions: () => HeatmapOverlayOptions,
  ) {
    this.chart = chart;
    this.series = series;
    this.getEngine = getEngine;
    this.getOptions = getOptions;
  }

  public draw(target: CanvasTarget): void {
    const opts = this.getOptions();
    if (opts.heatmaps.length === 0) return;

    const cfg = opts.heatmaps[0];
    const engine = this.getEngine();
    const columns = engine.getColumns();
    if (columns.length === 0) return;

    const visibleRange = this.chart.timeScale().getVisibleRange();
    if (!visibleRange) return;

    const fromSec = Number(visibleRange.from);
    const toSec = Number(visibleRange.to);
    if (!Number.isFinite(fromSec) || !Number.isFinite(toSec)) return;

    const timeScale = this.chart.timeScale();
    const barSpacing = timeScale.options().barSpacing;
    const paneWidthCss = timeScale.width();
    const tf = engine.getTimeframe();
    const tfSec = Math.max(1, TIMEFRAME_SECONDS[tf]);
    const sliceSec = engine.getSliceIntervalSec();
    const sliceWidthCss = Math.max(1, (sliceSec / tfSec) * barSpacing);

    // Collect visible slices with exact sub-candle X coordinates
    const visibleSlices: Array<{
      col: HeatmapCandleColumn;
      leftCss: number;
      rightCss: number;
    }> = [];

    const candleCoordCache = new Map<number, number | null>();

    for (const col of columns) {
      if (col.candleTime < fromSec - tfSec * 2 || col.candleTime > toSec + tfSec * 2) {
        continue;
      }

      let candleCenterX = candleCoordCache.get(col.candleTime);
      if (candleCenterX === undefined) {
        candleCenterX = timeScale.timeToCoordinate(col.candleTime as Time);
        candleCoordCache.set(col.candleTime, candleCenterX);
      }
      if (candleCenterX === null) continue;

      const candleLeft = candleCenterX - barSpacing * 0.5;
      const sliceOffsetSec = Math.max(
        0,
        Math.min(tfSec - sliceSec, (col.sliceTime ?? col.candleTime) - col.candleTime),
      );
      const leftCss = candleLeft + (sliceOffsetSec / tfSec) * barSpacing;
      const rightCss = leftCss + sliceWidthCss;
      visibleSlices.push({ col, leftCss, rightCss });
    }

    const latestCol = engine.getLatestColumn();
    if (visibleSlices.length === 0 && !latestCol) return;

    const { minVisibleQty, maxScaleQty } = engine.getScaleStats(
      cfg.cutoffPct,
      cfg.maxWallMultiplier,
    );

    const maxAlpha = Math.max(0.1, Math.min(1, cfg.opacity / 100));
    const gamma = Math.max(0.25, Math.min(3.0, cfg.contrast));

    target.useBitmapCoordinateSpace((scope) => {
      const ctx = scope.context;
      const hRatio = scope.horizontalPixelRatio;
      const vRatio = scope.verticalPixelRatio;

      // Determine visible price bounds once per frame to skip off-screen levels
      const topPrice = this.series.coordinateToPrice(0);
      const bottomPrice = this.series.coordinateToPrice(
        scope.bitmapSize.height / vRatio,
      );
      const minVisPrice =
        topPrice !== null && bottomPrice !== null
          ? Math.min(Number(topPrice), Number(bottomPrice))
          : -Infinity;
      const maxVisPrice =
        topPrice !== null && bottomPrice !== null
          ? Math.max(Number(topPrice), Number(bottomPrice))
          : Infinity;

      // Cache Y pixel bounds per (price, tick) once per frame
      const yCache = new Map<string, [number, number] | null>();

      ctx.save();

      const drawColumnBlock = (
        col: HeatmapCandleColumn,
        leftCss: number,
        rightCss: number,
        alphaScale = 1,
      ) => {
        const xStartPx = Math.round(leftCss * hRatio);
        const xEndPx = Math.round(rightCss * hRatio);
        const wPx = Math.max(1, xEndPx - xStartPx);
        const tick = Math.max(0.0001, col.tickSize);

        const drawSide = (
          levels: Record<number, number>,
          side: "bid" | "ask",
        ) => {
          for (const [priceStr, qty] of Object.entries(levels)) {
            if (qty <= minVisibleQty) continue;
            const price = Number(priceStr);
            if (price + tick < minVisPrice || price - tick > maxVisPrice) {
              continue;
            }

            const cacheKey = `${priceStr}_${tick}`;
            let yBounds = yCache.get(cacheKey);
            if (yBounds === undefined) {
              const yTop = this.series.priceToCoordinate(price + tick * 0.5);
              const yBottom = this.series.priceToCoordinate(price - tick * 0.5);
              if (yTop === null || yBottom === null) {
                yBounds = null;
              } else {
                const y1Px = Math.round(Math.min(yTop, yBottom) * vRatio);
                const y2Px = Math.round(Math.max(yTop, yBottom) * vRatio);
                yBounds = [y1Px, Math.max(1, y2Px - y1Px)];
              }
              yCache.set(cacheKey, yBounds);
            }
            if (!yBounds) continue;

            const norm = Math.max(
              0,
              Math.min(
                1,
                (qty - minVisibleQty) /
                  Math.max(1e-9, maxScaleQty - minVisibleQty),
              ),
            );
            const curved = Math.pow(norm, gamma);
            if (curved < 0.03) continue;

            const fill = sampleHeatmapColor(
              curved,
              side,
              cfg.colorScheme,
              maxAlpha * alphaScale,
              cfg.bidSplitColor,
              cfg.askSplitColor,
            );
            if (fill === "rgba(0,0,0,0)") continue;

            ctx.fillStyle = fill;
            ctx.fillRect(xStartPx, yBounds[0], wPx, yBounds[1]);
          }
        };

        drawSide(col.bids, "bid");
        drawSide(col.asks, "ask");
      };

      // 1. Historical & intra-candle slices (coalesce slices that land on same pixel column)
      let lastDrawnStartPx = -99999;
      for (let i = 0; i < visibleSlices.length; i++) {
        const { col, leftCss, rightCss } = visibleSlices[i];
        const nextLeft =
          i + 1 < visibleSlices.length ? visibleSlices[i + 1].leftCss : rightCss;
        const maxBridgeCss = Math.max(sliceWidthCss * 1.5, barSpacing * 3);
        const clampedRight =
          nextLeft > leftCss && nextLeft - leftCss <= maxBridgeCss
            ? nextLeft
            : rightCss;
        const startPx = Math.round(leftCss * hRatio);
        const endPx = Math.round(clampedRight * hRatio);
        if (startPx <= lastDrawnStartPx && endPx - startPx <= 1) {
          continue;
        }
        lastDrawnStartPx = startPx;
        drawColumnBlock(col, leftCss, clampedRight, 1);
      }

      // 2. Bookmap-style Live Right-Margin Projection up to the Price Axis
      if (latestCol && paneWidthCss > 0) {
        const lastSlice =
          visibleSlices.length > 0
            ? visibleSlices[visibleSlices.length - 1]
            : null;
        const latestCandleX =
          candleCoordCache.get(latestCol.candleTime) ??
          timeScale.timeToCoordinate(latestCol.candleTime as Time);

        if (latestCandleX !== null) {
          const projStartCss = lastSlice
            ? lastSlice.rightCss
            : latestCandleX + barSpacing * 0.5;
          if (projStartCss < paneWidthCss - 2) {
            drawColumnBlock(latestCol, projStartCss, paneWidthCss, 0.92);

            // Subtle live boundary hairline
            const lineX = Math.round(projStartCss * hRatio);
            ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(lineX, 0);
            ctx.lineTo(lineX, scope.bitmapSize.height);
            ctx.stroke();
          }
        }
      }

      ctx.restore();
    });
  }
}

class HeatmapMarkersRenderer implements IPrimitivePaneRenderer {
  private chart: IChartApi;
  private series: ISeriesApi<SeriesType>;
  private getEngine: () => LiquidityHeatmapEngine;
  private getOptions: () => HeatmapOverlayOptions;
  private getHoverPoint: () => { x: number; y: number } | null;

  constructor(
    chart: IChartApi,
    series: ISeriesApi<SeriesType>,
    getEngine: () => LiquidityHeatmapEngine,
    getOptions: () => HeatmapOverlayOptions,
    getHoverPoint: () => { x: number; y: number } | null,
  ) {
    this.chart = chart;
    this.series = series;
    this.getEngine = getEngine;
    this.getOptions = getOptions;
    this.getHoverPoint = getHoverPoint;
  }

  public draw(target: CanvasTarget): void {
    const opts = this.getOptions();
    if (opts.icebergs.length === 0) return;

    const cfg = opts.icebergs[0];
    if (!cfg.showIcebergs && !cfg.showPulledLiquidity) return;

    const engine = this.getEngine();
    const events = engine.getEvents();
    if (events.length === 0) return;

    const visibleRange = this.chart.timeScale().getVisibleRange();
    if (!visibleRange) return;

    const fromSec = Number(visibleRange.from);
    const toSec = Number(visibleRange.to);
    const timeScale = this.chart.timeScale();
    const barSpacing = timeScale.options().barSpacing;
    const tfSec = Math.max(1, TIMEFRAME_SECONDS[engine.getTimeframe()]);
    const hoverPt = this.getHoverPoint();

    let hoveredMarker: HoveredEventMarker | null = null;
    let bestHoverDist = 18;
    const drawnLabelCoords: Array<{ x: number; y: number }> = [];

    target.useBitmapCoordinateSpace((scope) => {
      const ctx = scope.context;
      const hRatio = scope.horizontalPixelRatio;
      const vRatio = scope.verticalPixelRatio;

      ctx.save();

      for (const ev of events) {
        if (ev.candleTime < fromSec - tfSec * 2 || ev.candleTime > toSec + tfSec * 2) {
          continue;
        }
        const isIceberg =
          ev.kind === "iceberg_bid" || ev.kind === "iceberg_ask";
        const isPulled = ev.kind === "pulled_bid" || ev.kind === "pulled_ask";

        if (isIceberg && !cfg.showIcebergs) continue;
        if (isPulled && !cfg.showPulledLiquidity) continue;

        const candleCenterX = timeScale.timeToCoordinate(ev.candleTime as Time);
        const yCss = this.series.priceToCoordinate(ev.price);
        if (candleCenterX === null || yCss === null) continue;

        const offsetSec = Math.max(
          0,
          Math.min(tfSec, ev.timeMs / 1000 - ev.candleTime),
        );
        const xCss =
          candleCenterX - barSpacing * 0.5 + (offsetSec / tfSec) * barSpacing;

        if (hoverPt) {
          const dist = Math.hypot(hoverPt.x - xCss, hoverPt.y - yCss);
          if (dist < bestHoverDist) {
            bestHoverDist = dist;
            hoveredMarker = { event: ev, x: xCss, y: yCss };
          }
        }

        const xPx = xCss * hRatio;
        const yPx = yCss * vRatio;
        const rPx = (isPulled ? 3.5 : 4.5) * Math.min(hRatio, vRatio);

        const canDrawLabel =
          cfg.showLabels &&
          !drawnLabelCoords.some(
            (pt) => Math.abs(pt.x - xCss) < 75 && Math.abs(pt.y - yCss) < 13,
          );

        if (isIceberg) {
          const color =
            ev.side === "bid" ? cfg.icebergBidColor : cfg.icebergAskColor;

          ctx.beginPath();
          ctx.moveTo(xPx, yPx - rPx);
          ctx.lineTo(xPx + rPx, yPx);
          ctx.lineTo(xPx, yPx + rPx);
          ctx.lineTo(xPx - rPx, yPx);
          ctx.closePath();

          ctx.fillStyle = hexToRgba(color, 0.9);
          ctx.fill();
          ctx.lineWidth = 1.2 * hRatio;
          ctx.strokeStyle = "#ffffff";
          ctx.stroke();

          if (canDrawLabel) {
            drawnLabelCoords.push({ x: xCss, y: yCss });
            ctx.font = `600 ${Math.round(9 * vRatio)}px "JetBrains Mono", monospace`;
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillStyle = color;
            ctx.fillText(
              `ICE ${formatCompactQty(ev.qty)}`,
              xPx + rPx + 4 * hRatio,
              yPx,
            );
          }
        } else if (isPulled) {
          const color =
            ev.side === "bid" ? cfg.pulledBidColor : cfg.pulledAskColor;

          ctx.save();
          ctx.setLineDash([2 * hRatio, 2 * hRatio]);
          ctx.beginPath();
          ctx.arc(xPx, yPx, rPx * 0.95, 0, Math.PI * 2);
          ctx.strokeStyle = hexToRgba(color, 0.85);
          ctx.lineWidth = 1.2 * hRatio;
          ctx.stroke();
          ctx.restore();

          const d = rPx * 0.45;
          ctx.beginPath();
          ctx.moveTo(xPx - d, yPx - d);
          ctx.lineTo(xPx + d, yPx + d);
          ctx.moveTo(xPx + d, yPx - d);
          ctx.lineTo(xPx - d, yPx + d);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.4 * hRatio;
          ctx.stroke();

          if (canDrawLabel) {
            drawnLabelCoords.push({ x: xCss, y: yCss });
            ctx.font = `500 ${Math.round(9 * vRatio)}px "JetBrains Mono", monospace`;
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillStyle = hexToRgba(color, 0.9);
            ctx.fillText(
              `PULL -${formatCompactQty(ev.qty)}`,
              xPx + rPx + 4 * hRatio,
              yPx,
            );
          }
        }
      }

      if (hoveredMarker) {
        const { event, x, y } = hoveredMarker;
        const isIce =
          event.kind === "iceberg_bid" || event.kind === "iceberg_ask";
        const title = isIce
          ? `${event.side === "bid" ? "Bid" : "Ask"} Iceberg / Absorption`
          : `${event.side === "bid" ? "Bid" : "Ask"} Pulled Liquidity`;
        const line2 = isIce
          ? `Absorbed: ${formatCompactQty(event.qty)} | Rest: ${formatCompactQty(event.visibleQty ?? 0)}`
          : `Pulled: ${formatCompactQty(event.qty)} | Fill: ${Math.round((event.fillRatio ?? 0) * 100)}%`;

        const fontSize = Math.round(10 * vRatio);
        ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;
        const w1 = ctx.measureText(title).width;
        ctx.font = `400 ${fontSize}px "JetBrains Mono", monospace`;
        const w2 = ctx.measureText(line2).width;

        const padX = 8 * hRatio;
        const padY = 6 * vRatio;
        const boxW = Math.max(w1, w2) + padX * 2;
        const boxH = fontSize * 2.5 + padY * 2;
        const bx = Math.min(
          scope.bitmapSize.width - boxW - 8 * hRatio,
          Math.max(8 * hRatio, x * hRatio + 12 * hRatio),
        );
        const by = Math.max(8 * vRatio, y * vRatio - boxH - 8 * vRatio);

        ctx.fillStyle = "rgba(15, 19, 28, 0.94)";
        ctx.strokeStyle = opts.theme.uiBorder;
        ctx.lineWidth = 1 * hRatio;
        ctx.beginPath();
        ctx.roundRect(bx, by, boxW, boxH, 5 * hRatio);
        ctx.fill();
        ctx.stroke();

        ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillStyle = isIce
          ? event.side === "bid"
            ? cfg.icebergBidColor
            : cfg.icebergAskColor
          : event.side === "bid"
            ? cfg.pulledBidColor
            : cfg.pulledAskColor;
        ctx.fillText(title, bx + padX, by + padY);

        ctx.font = `400 ${fontSize}px "JetBrains Mono", monospace`;
        ctx.fillStyle = "#e4e4e7";
        ctx.fillText(line2, bx + padX, by + padY + fontSize * 1.35);
      }

      ctx.restore();
    });
  }
}

class HeatmapBackgroundPaneView implements IPrimitivePaneView {
  private rendererImpl: HeatmapBackgroundRenderer;

  constructor(renderer: HeatmapBackgroundRenderer) {
    this.rendererImpl = renderer;
  }

  public zOrder(): PrimitivePaneViewZOrder {
    return "bottom";
  }

  public renderer(): IPrimitivePaneRenderer {
    return this.rendererImpl;
  }
}

class HeatmapMarkersPaneView implements IPrimitivePaneView {
  private rendererImpl: HeatmapMarkersRenderer;

  constructor(renderer: HeatmapMarkersRenderer) {
    this.rendererImpl = renderer;
  }

  public zOrder(): PrimitivePaneViewZOrder {
    return "top";
  }

  public renderer(): IPrimitivePaneRenderer {
    return this.rendererImpl;
  }
}

export class HeatmapPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private requestUpdateCallback?: () => void;
  private bgView: HeatmapBackgroundPaneView | null = null;
  private markersView: HeatmapMarkersPaneView | null = null;
  private hoverPoint: { x: number; y: number } | null = null;
  private lastHoveredEventId: string | null = null;
  private series: ISeriesApi<SeriesType> | null = null;

  private getEngine: () => LiquidityHeatmapEngine;
  private getOptions: () => HeatmapOverlayOptions;

  constructor(
    getEngine: () => LiquidityHeatmapEngine,
    getOptions: () => HeatmapOverlayOptions,
  ) {
    this.getEngine = getEngine;
    this.getOptions = getOptions;
  }

  private handleCrosshairMove = (param: MouseEventParams<Time>): void => {
    const nextPoint = param.point
      ? { x: param.point.x, y: param.point.y }
      : null;
    if (
      nextPoint?.x === this.hoverPoint?.x &&
      nextPoint?.y === this.hoverPoint?.y
    ) {
      return;
    }
    this.hoverPoint = nextPoint;
    if (this.getOptions().icebergs.length === 0 || !this.chart || !this.series) {
      return;
    }

    const cfg = this.getOptions().icebergs[0];
    if (!cfg.showIcebergs && !cfg.showPulledLiquidity) {
      return;
    }

    let hitId: string | null = null;
    if (nextPoint) {
      const engine = this.getEngine();
      const events = engine.getEvents();
      if (events.length > 0) {
        const timeScale = this.chart.timeScale();
        const barSpacing = timeScale.options().barSpacing;
        const tfSec = Math.max(1, TIMEFRAME_SECONDS[engine.getTimeframe()]);
        let bestDist = 18;
        for (const ev of events) {
          const isIce = ev.kind === "iceberg_bid" || ev.kind === "iceberg_ask";
          if (isIce && !cfg.showIcebergs) continue;
          if (!isIce && !cfg.showPulledLiquidity) continue;
          const cx = timeScale.timeToCoordinate(ev.candleTime as Time);
          const cy = this.series.priceToCoordinate(ev.price);
          if (cx === null || cy === null) continue;
          const offsetSec = Math.max(
            0,
            Math.min(tfSec, ev.timeMs / 1000 - ev.candleTime),
          );
          const xCss = cx - barSpacing * 0.5 + (offsetSec / tfSec) * barSpacing;
          const dist = Math.hypot(nextPoint.x - xCss, nextPoint.y - cy);
          if (dist < bestDist) {
            bestDist = dist;
            hitId = ev.id;
          }
        }
      }
    }

    if (hitId !== null || this.lastHoveredEventId !== null) {
      this.lastHoveredEventId = hitId;
      this.requestUpdateCallback?.();
    }
  };

  public attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.series = param.series;
    this.requestUpdateCallback = param.requestUpdate;

    const bgRenderer = new HeatmapBackgroundRenderer(
      param.chart,
      param.series,
      this.getEngine,
      this.getOptions,
    );
    const markersRenderer = new HeatmapMarkersRenderer(
      param.chart,
      param.series,
      this.getEngine,
      this.getOptions,
      () => this.hoverPoint,
    );

    this.bgView = new HeatmapBackgroundPaneView(bgRenderer);
    this.markersView = new HeatmapMarkersPaneView(markersRenderer);
    param.chart.subscribeCrosshairMove(this.handleCrosshairMove);
  }

  public detached(): void {
    if (this.chart) {
      this.chart.unsubscribeCrosshairMove(this.handleCrosshairMove);
      this.chart = null;
    }
    this.series = null;
    this.lastHoveredEventId = null;
    this.bgView = null;
    this.markersView = null;
    this.hoverPoint = null;
    this.requestUpdateCallback = undefined;
  }

  public updateAllViews(): void {}

  public paneViews(): readonly IPrimitivePaneView[] {
    if (!this.bgView || !this.markersView) return [];
    return [this.bgView, this.markersView];
  }

  public triggerUpdate(): void {
    this.requestUpdateCallback?.();
  }
}
