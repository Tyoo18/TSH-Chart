import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  ISeriesPrimitiveAxisView,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";
import {
  getIndependentVpBins,
  getSymbolBaseTick,
  getVpDataRevision,
  subscribeVpRevision,
} from "../core/BinanceStream";
import { CandleAggregator, TIMEFRAME_SECONDS } from "../core/CandleAggregator";
import {
  DEFAULT_FIB_LEVELS,
  getDefaultVpTicksPerRow,
} from "../store/useTerminalStore";
import type {
  ChartThemeSettings,
  DrawingObject,
  DrawingPoint,
  LineStyleType,
  PairSymbol,
  Timeframe,
  VolumeProfileDisplayMode,
} from "../types/market";
import {
  drawDotMatrixHorizontalBar,
  type DotMatrixDitherOptions,
} from "../utils/asciiCanvas";

type CanvasTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export interface DrawingOverlayOptions {
  symbol: PairSymbol;
  timeframe: Timeframe;
  drawings: DrawingObject[];
  draftDrawing: DrawingObject | null;
  selectedDrawingId: string | null;
  hideAllDrawings: boolean;
  lockAllDrawings: boolean;
  theme: ChartThemeSettings;
}

export interface DrawingHitResult {
  drawingId: string;
  handleIndex: number | "body";
}

interface ComputedVpProfile {
  bins: Array<{
    price: number;
    buyVol: number;
    sellVol: number;
    totalVol: number;
    delta: number;
  }>;
  pocPrice: number;
  vahBinPrice: number;
  vahPrice: number;
  valPrice: number;
  maxTotalVol: number;
  maxSideVol: number;
  maxAbsDelta: number;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(41, 98, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

function getContrastText(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#ffffff";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#09090b" : "#ffffff";
}

function applyCanvasLineDash(
  ctx: CanvasRenderingContext2D,
  style: LineStyleType,
  hRatio: number,
): void {
  if (style === "dashed") {
    ctx.setLineDash([6 * hRatio, 4 * hRatio]);
  } else if (style === "dotted") {
    ctx.setLineDash([2 * hRatio, 3 * hRatio]);
  } else {
    ctx.setLineDash([]);
  }
}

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

function distanceToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

function resolveDrawingVpStep(
  symbol: PairSymbol,
  ticksPerRow?: number,
): number {
  const baseTick = getSymbolBaseTick(symbol);
  const rows = Math.max(
    1,
    Math.round(ticksPerRow ?? getDefaultVpTicksPerRow(symbol)),
  );
  return Number((baseTick * rows).toPrecision(8));
}

function computeVolumeProfileRange(
  symbol: PairSymbol,
  startMs: number,
  endMs: number,
  stepSize: number,
  valueAreaPct: number,
): ComputedVpProfile | null {
  const independent = getIndependentVpBins(symbol, startMs, endMs, stepSize);
  const bins = independent.bins;
  if (bins.length === 0) return null;

  const decimals = stepSize < 1 ? Math.ceil(-Math.log10(stepSize) - 1e-9) : 0;

  let pocIdx = 0;
  let maxTotalVol = 0;
  let maxSideVol = 0;
  let maxAbsDelta = 0;
  let totalRangeVol = 0;

  for (let i = 0; i < bins.length; i++) {
    const b = bins[i];
    totalRangeVol += b.totalVol;
    if (b.totalVol > maxTotalVol) {
      maxTotalVol = b.totalVol;
      pocIdx = i;
    }
    if (b.buyVol > maxSideVol) maxSideVol = b.buyVol;
    if (b.sellVol > maxSideVol) maxSideVol = b.sellVol;
    const absD = Math.abs(b.delta);
    if (absD > maxAbsDelta) maxAbsDelta = absD;
  }

  const pocPrice = bins[pocIdx]?.price ?? 0;
  const targetVaVol =
    totalRangeVol * (Math.max(10, Math.min(95, valueAreaPct)) / 100);

  let lowIdx = pocIdx;
  let highIdx = pocIdx;
  let accumVol = bins[pocIdx]?.totalVol ?? 0;

  while (accumVol < targetVaVol && (lowIdx > 0 || highIdx < bins.length - 1)) {
    const up1 = highIdx + 1 < bins.length ? bins[highIdx + 1].totalVol : 0;
    const up2 = highIdx + 2 < bins.length ? bins[highIdx + 2].totalVol : 0;
    const upSum = up1 + up2;
    const canGoUp = highIdx < bins.length - 1;

    const down1 = lowIdx - 1 >= 0 ? bins[lowIdx - 1].totalVol : 0;
    const down2 = lowIdx - 2 >= 0 ? bins[lowIdx - 2].totalVol : 0;
    const downSum = down1 + down2;
    const canGoDown = lowIdx > 0;

    if (!canGoUp && !canGoDown) break;

    if (!canGoDown || (canGoUp && upSum >= downSum)) {
      highIdx += 1;
      accumVol += bins[highIdx].totalVol;
      if (accumVol < targetVaVol && highIdx + 1 < bins.length) {
        highIdx += 1;
        accumVol += bins[highIdx].totalVol;
      }
    } else {
      lowIdx -= 1;
      accumVol += bins[lowIdx].totalVol;
      if (accumVol < targetVaVol && lowIdx - 1 >= 0) {
        lowIdx -= 1;
        accumVol += bins[lowIdx].totalVol;
      }
    }
  }

  const valPrice = bins[lowIdx]?.price ?? pocPrice;
  const vahBinPrice = bins[highIdx]?.price ?? pocPrice;
  const vahPrice = Number((vahBinPrice + stepSize).toFixed(decimals));

  return {
    bins,
    pocPrice,
    vahBinPrice,
    vahPrice,
    valPrice,
    maxTotalVol,
    maxSideVol,
    maxAbsDelta,
  };
}

// ============================================================
// Blok A — Cache VP Range (FRVP & AVP) supaya tidak hitung ulang 60fps
// ============================================================
type ComputedVpRange = ReturnType<typeof computeVolumeProfileRange>;

interface VpRangeCacheEntry {
  revision: number;
  computedAt: number;
  profile: ComputedVpRange;
}

const drawingVpRangeCache = new Map<string, VpRangeCacheEntry>();

function getCachedVolumeProfileRange(
  symbol: string,
  startMs: number,
  endMs: number,
  stepSize: number,
  valueAreaPct: number,
  isLiveAnchor: boolean,
): ComputedVpRange {
  const key = `${symbol}|${startMs}|${isLiveAnchor ? "live" : endMs}|${stepSize}|${valueAreaPct}`;
  const rev = getVpDataRevision(symbol);
  const now = performance.now();
  const cached = drawingVpRangeCache.get(key);

  if (cached && cached.revision === rev) {
    if (!isLiveAnchor || now - cached.computedAt < 250) {
      return cached.profile;
    }
  }

  const profile = computeVolumeProfileRange(
    symbol,
    startMs,
    endMs,
    stepSize,
    valueAreaPct,
  );

  if (drawingVpRangeCache.size > 64) {
    const oldestKey = drawingVpRangeCache.keys().next().value;
    if (oldestKey !== undefined) {
      drawingVpRangeCache.delete(oldestKey);
    }
  }

  drawingVpRangeCache.set(key, {
    revision: rev,
    computedAt: now,
    profile,
  });
  return profile;
}

export function resolvePositionLevels(
  d: DrawingObject,
  baseTick: number,
): { entryPrice: number; targetPrice: number; stopPrice: number } {
  const entryPrice = d.points[0]?.price ?? 0;
  const rawSecondPrice = d.points[1]?.price ?? entryPrice;
  const isLong = d.type === "long_position";
  const minStep = Math.max(baseTick * 5, entryPrice * 0.0005);

  if (isLong) {
    const targetPrice =
      d.targetPrice !== undefined
        ? d.targetPrice
        : rawSecondPrice > entryPrice + baseTick
          ? rawSecondPrice
          : entryPrice +
            Math.max(minStep, Math.abs(rawSecondPrice - entryPrice));
    const reward = Math.max(baseTick, targetPrice - entryPrice);
    const stopPrice =
      d.stopPrice !== undefined ? d.stopPrice : entryPrice - reward * 0.5;
    return { entryPrice, targetPrice, stopPrice };
  }

  const targetPrice =
    d.targetPrice !== undefined
      ? d.targetPrice
      : rawSecondPrice < entryPrice - baseTick
        ? rawSecondPrice
        : entryPrice - Math.max(minStep, Math.abs(rawSecondPrice - entryPrice));
  const reward = Math.max(baseTick, entryPrice - targetPrice);
  const stopPrice =
    d.stopPrice !== undefined ? d.stopPrice : entryPrice + reward * 0.5;
  return { entryPrice, targetPrice, stopPrice };
}

class SelectedDrawingAxisView implements ISeriesPrimitiveAxisView {
  private getCoord: () => number | null;
  private getText: () => string;
  private getColor: () => string;

  constructor(
    getCoord: () => number | null,
    getText: () => string,
    getColor: () => string,
  ) {
    this.getCoord = getCoord;
    this.getText = getText;
    this.getColor = getColor;
  }

  public coordinate(): number {
    return this.getCoord() ?? -1000;
  }

  public text(): string {
    return this.getText();
  }

  public textColor(): string {
    return getContrastText(this.getColor());
  }

  public backColor(): string {
    return this.getColor();
  }

  public visible(): boolean {
    const y = this.getCoord();
    return y !== null && y >= 0;
  }

  public tickVisible(): boolean {
    return true;
  }
}

class DrawingPaneRenderer implements IPrimitivePaneRenderer {
  private primitive: DrawingPrimitive;

  constructor(primitive: DrawingPrimitive) {
    this.primitive = primitive;
  }

  public draw(target: CanvasTarget): void {
    this.primitive.renderCanvas(target);
  }
}

class DrawingPaneView implements IPrimitivePaneView {
  private rendererInstance: DrawingPaneRenderer;

  constructor(renderer: DrawingPaneRenderer) {
    this.rendererInstance = renderer;
  }

  public zOrder(): "top" {
    return "top";
  }

  public renderer(): IPrimitivePaneRenderer {
    return this.rendererInstance;
  }
}

export class DrawingPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private getAggregator: () => CandleAggregator;
  private getOptions: () => DrawingOverlayOptions;
  private paneView: DrawingPaneView | null = null;
  private axisViews: SelectedDrawingAxisView[] = [];
  private requestUpdateCallback?: () => void;
  private subscribedSymbol: PairSymbol | null = null;
  private unsubscribeVp: (() => void) | null = null;

  constructor(
    getAggregator: () => CandleAggregator,
    getOptions: () => DrawingOverlayOptions,
  ) {
    this.getAggregator = getAggregator;
    this.getOptions = getOptions;

    this.axisViews = [
      new SelectedDrawingAxisView(
        () => this.getSelectedAxisBadge()?.y ?? null,
        () => this.getSelectedAxisBadge()?.label ?? "",
        () => this.getSelectedAxisBadge()?.color ?? "#2962ff",
      ),
    ];
  }

  private getSelectedAxisBadge(): {
    y: number;
    label: string;
    color: string;
  } | null {
    if (!this.series) return null;
    const opts = this.getOptions();
    if (opts.hideAllDrawings) return null;

    const target =
      opts.draftDrawing ??
      opts.drawings.find((d) => d.id === opts.selectedDrawingId && d.visible);
    if (!target || target.points.length === 0) return null;

    if (target.type === "hline" || target.type === "ray") {
      const price = target.points[0].price;
      const y = this.series.priceToCoordinate(price);
      if (y === null) return null;
      const decimals = getPriceDecimals(opts.symbol, price);
      return {
        y,
        label: price.toFixed(decimals),
        color: target.color,
      };
    }
    return null;
  }

  private ensureVpSubscription(): void {
    const activeSymbol = this.getOptions().symbol;
    if (this.subscribedSymbol === activeSymbol && this.unsubscribeVp) {
      return;
    }
    if (this.unsubscribeVp) {
      this.unsubscribeVp();
      this.unsubscribeVp = null;
    }
    this.subscribedSymbol = activeSymbol;
    this.unsubscribeVp = subscribeVpRevision(activeSymbol, () => {
      this.requestUpdateCallback?.();
    });
  }

  public timeToCssX(timeSec: number): number | null {
    if (!this.chart) return null;
    const timeScale = this.chart.timeScale();
    const direct = timeScale.timeToCoordinate(timeSec as Time);
    if (direct !== null) return direct;

    const candles = this.getAggregator().getCandles();
    if (candles.length === 0) return null;

    const opts = this.getOptions();
    const tfSec = TIMEFRAME_SECONDS[opts.timeframe] ?? 60;
    const barSpacing = timeScale.options().barSpacing;

    const first = candles[0];
    const last = candles[candles.length - 1];

    if (timeSec >= last.time) {
      const lastX = timeScale.timeToCoordinate(last.time as Time);
      if (lastX === null) return null;
      return lastX + ((timeSec - last.time) / tfSec) * barSpacing;
    }

    if (timeSec <= first.time) {
      const firstX = timeScale.timeToCoordinate(first.time as Time);
      if (firstX === null) return null;
      return firstX - ((first.time - timeSec) / tfSec) * barSpacing;
    }

    // Binary search candle terdekat jika timestamp jatuh di tengah
    let lo = 0;
    let hi = candles.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (candles[mid].time === timeSec) {
        return timeScale.timeToCoordinate(candles[mid].time as Time);
      }
      if (candles[mid].time < timeSec) {
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const leftIdx = Math.max(0, hi);
    const refCandle = candles[leftIdx];
    const refX = timeScale.timeToCoordinate(refCandle.time as Time);
    if (refX === null) return null;
    return refX + ((timeSec - refCandle.time) / tfSec) * barSpacing;
  }

  public cssXToTime(cssX: number): number | null {
    if (!this.chart) return null;
    const timeScale = this.chart.timeScale();
    const direct = timeScale.coordinateToTime(cssX);
    if (typeof direct === "number") return direct;

    const candles = this.getAggregator().getCandles();
    if (candles.length === 0) return null;

    const opts = this.getOptions();
    const tfSec = TIMEFRAME_SECONDS[opts.timeframe] ?? 60;
    const logical = timeScale.coordinateToLogical(cssX);
    if (logical === null) return null;

    const idx = Math.round(logical);
    const lastIdx = candles.length - 1;
    if (idx >= 0 && idx <= lastIdx) {
      return candles[idx].time;
    }
    if (idx > lastIdx) {
      return candles[lastIdx].time + (idx - lastIdx) * tfSec;
    }
    return candles[0].time + idx * tfSec;
  }

  public cssYToPrice(cssY: number): number | null {
    if (!this.series) return null;
    const p = this.series.coordinateToPrice(cssY);
    return typeof p === "number" && Number.isFinite(p) ? p : null;
  }

  public priceToCssY(price: number): number | null {
    if (!this.series) return null;
    return this.series.priceToCoordinate(price);
  }

  public snapPriceToOhlc(cssX: number, rawPrice: number): number {
    if (!this.chart) return rawPrice;
    const logical = this.chart.timeScale().coordinateToLogical(cssX);
    if (logical === null) return rawPrice;

    const candles = this.getAggregator().getCandles();
    const idx = Math.round(logical);
    if (idx < 0 || idx >= candles.length) return rawPrice;

    const c = candles[idx];
    const candidates = [c.open, c.high, c.low, c.close];
    let best = rawPrice;
    let bestDiff = Infinity;
    for (const val of candidates) {
      const diff = Math.abs(val - rawPrice);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = val;
      }
    }
    return best;
  }

  public getHandlePointsCss(d: DrawingObject): Array<{ x: number; y: number }> {
    const handles: Array<{ x: number; y: number }> = [];
    if (d.points.length === 0) return handles;

    const baseTick = getSymbolBaseTick(this.getOptions().symbol);

    if (d.type === "hline") {
      const y0 = this.priceToCssY(d.points[0].price);
      const x0 = this.timeToCssX(d.points[0].time) ?? 120;
      if (y0 !== null) handles.push({ x: x0, y: y0 });
      return handles;
    }

    if (d.type === "ray" || d.type === "avp" || d.type === "avwap") {
      const x0 = this.timeToCssX(d.points[0].time);
      const y0 = this.priceToCssY(d.points[0].price);
      if (x0 !== null && y0 !== null) handles.push({ x: x0, y: y0 });
      return handles;
    }

    if (d.type === "long_position" || d.type === "short_position") {
      const p0 = d.points[0];
      const p1 = d.points[1] ?? p0;
      const { entryPrice, targetPrice, stopPrice } = resolvePositionLevels(
        d,
        baseTick,
      );
      const x0 = this.timeToCssX(p0.time);
      const x1 = this.timeToCssX(p1.time);
      const yEntry = this.priceToCssY(entryPrice);
      const yTarget = this.priceToCssY(targetPrice);
      const yStop = this.priceToCssY(stopPrice);

      if (x0 !== null && yEntry !== null) handles.push({ x: x0, y: yEntry });
      if (x1 !== null && yTarget !== null) handles.push({ x: x1, y: yTarget });
      if (x1 !== null && yStop !== null) handles.push({ x: x1, y: yStop });
      return handles;
    }

    // 2-point tools: trendline, rect, fib, frvp
    for (const pt of d.points) {
      const x = this.timeToCssX(pt.time);
      const y = this.priceToCssY(pt.price);
      if (x !== null && y !== null) {
        handles.push({ x, y });
      }
    }
    return handles;
  }

  public hitTestDrawing(cssX: number, cssY: number): DrawingHitResult | null {
    const opts = this.getOptions();
    if (opts.hideAllDrawings || !this.chart || !this.series) return null;

    const canvasW = this.chart.timeScale().width();
    const baseTick = getSymbolBaseTick(opts.symbol);
    const handleThreshold = 9;
    const bodyThreshold = 6;

    for (let i = opts.drawings.length - 1; i >= 0; i--) {
      const d = opts.drawings[i];
      if (!d.visible || d.points.length === 0) continue;

      const isSelected = d.id === opts.selectedDrawingId;
      const isLocked = d.locked || opts.lockAllDrawings;

      // 1. Cek handle anchor dulu kalau selected dan tidak terkunci
      if (isSelected && !isLocked) {
        const handles = this.getHandlePointsCss(d);
        for (let hIdx = 0; hIdx < handles.length; hIdx++) {
          const dist = Math.hypot(
            cssX - handles[hIdx].x,
            cssY - handles[hIdx].y,
          );
          if (dist <= handleThreshold) {
            return { drawingId: d.id, handleIndex: hIdx };
          }
        }
      }

      // 2. Cek body/garis
      if (d.type === "hline") {
        const y0 = this.priceToCssY(d.points[0].price);
        if (y0 !== null && Math.abs(cssY - y0) <= bodyThreshold) {
          return { drawingId: d.id, handleIndex: "body" };
        }
      } else if (d.type === "ray") {
        const x0 = this.timeToCssX(d.points[0].time);
        const y0 = this.priceToCssY(d.points[0].price);
        if (
          x0 !== null &&
          y0 !== null &&
          cssX >= x0 - bodyThreshold &&
          Math.abs(cssY - y0) <= bodyThreshold
        ) {
          return { drawingId: d.id, handleIndex: "body" };
        }
      } else if (d.type === "trendline") {
        if (d.points.length >= 2) {
          const x0 = this.timeToCssX(d.points[0].time);
          const y0 = this.priceToCssY(d.points[0].price);
          const x1 = this.timeToCssX(d.points[1].time);
          const y1 = this.priceToCssY(d.points[1].price);
          if (
            x0 !== null &&
            y0 !== null &&
            x1 !== null &&
            y1 !== null &&
            distanceToSegment(cssX, cssY, x0, y0, x1, y1) <= bodyThreshold
          ) {
            return { drawingId: d.id, handleIndex: "body" };
          }
        }
      } else if (d.type === "rect") {
        // ============================================================
        // Blok B — frvp dipisah dari rect
        // ============================================================
        if (d.points.length >= 2) {
          const x0 = this.timeToCssX(d.points[0].time);
          const y0 = this.priceToCssY(d.points[0].price);
          const x1 = this.timeToCssX(d.points[1].time);
          const y1 = this.priceToCssY(d.points[1].price);
          if (x0 !== null && y0 !== null && x1 !== null && y1 !== null) {
            const left = Math.min(x0, x1) - bodyThreshold;
            const right = Math.max(x0, x1) + bodyThreshold;
            const top = Math.min(y0, y1) - bodyThreshold;
            const bottom = Math.max(y0, y1) + bodyThreshold;
            if (
              cssX >= left &&
              cssX <= right &&
              cssY >= top &&
              cssY <= bottom
            ) {
              return { drawingId: d.id, handleIndex: "body" };
            }
          }
        }
      } else if (d.type === "frvp") {
        if (d.points.length >= 2) {
          const x0 = this.timeToCssX(d.points[0].time);
          const x1 = this.timeToCssX(d.points[1].time);
          if (x0 !== null && x1 !== null) {
            const left = Math.min(x0, x1);
            const right = Math.max(Math.max(x0, x1), left + 32);

            if (
              Math.abs(cssX - left) <= bodyThreshold ||
              Math.abs(cssX - right) <= bodyThreshold
            ) {
              return { drawingId: d.id, handleIndex: "body" };
            }

            if (cssX >= left - bodyThreshold && cssX <= right + bodyThreshold) {
              const y0 = this.priceToCssY(d.points[0].price);
              const y1 = this.priceToCssY(d.points[1].price);
              if (y0 !== null && y1 !== null) {
                const top = Math.min(y0, y1) - bodyThreshold;
                const bottom = Math.max(y0, y1) + bodyThreshold;
                if (cssY >= top && cssY <= bottom) {
                  return { drawingId: d.id, handleIndex: "body" };
                }
              }

              const tMin = Math.min(d.points[0].time, d.points[1].time);
              const tMax = Math.max(d.points[0].time, d.points[1].time);
              const stepSize = resolveDrawingVpStep(
                opts.symbol,
                d.vpTicksPerRow,
              );
              const cached = drawingVpRangeCache.get(
                `${opts.symbol}|${tMin * 1000}|${(tMax + 60) * 1000 - 1}|${stepSize}|${d.valueAreaPct ?? 70}`,
              );
              const prof = cached?.profile;
              if (prof && prof.bins.length > 0) {
                const lowP = prof.bins[0].price;
                const highP = prof.bins[prof.bins.length - 1].price + stepSize;
                const yHigh = this.priceToCssY(highP);
                const yLow = this.priceToCssY(lowP);
                if (yHigh !== null && yLow !== null) {
                  const vpTop = Math.min(yHigh, yLow) - bodyThreshold;
                  const vpBottom = Math.max(yHigh, yLow) + bodyThreshold;
                  if (cssY >= vpTop && cssY <= vpBottom) {
                    return { drawingId: d.id, handleIndex: "body" };
                  }
                }
              } else {
                return { drawingId: d.id, handleIndex: "body" };
              }
            }
          }
        }
      } else if (d.type === "fib") {
        if (d.points.length >= 2) {
          const x0 = this.timeToCssX(d.points[0].time);
          const x1 = this.timeToCssX(d.points[1].time);
          if (x0 !== null && x1 !== null) {
            const left = Math.min(x0, x1);
            const right = Math.max(Math.max(x0, x1), left + 60);
            if (cssX >= left - bodyThreshold && cssX <= right + bodyThreshold) {
              const levels = d.fibLevels ?? DEFAULT_FIB_LEVELS;
              for (const lvl of levels) {
                const lvlPrice =
                  d.points[1].price +
                  (d.points[0].price - d.points[1].price) * lvl;
                const yLvl = this.priceToCssY(lvlPrice);
                if (yLvl !== null && Math.abs(cssY - yLvl) <= bodyThreshold) {
                  return { drawingId: d.id, handleIndex: "body" };
                }
              }
            }
          }
        }
      } else if (d.type === "long_position" || d.type === "short_position") {
        if (d.points.length >= 2) {
          const x0 = this.timeToCssX(d.points[0].time);
          const x1 = this.timeToCssX(d.points[1].time);
          const { targetPrice, stopPrice } = resolvePositionLevels(d, baseTick);
          const yTarget = this.priceToCssY(targetPrice);
          const yStop = this.priceToCssY(stopPrice);
          if (
            x0 !== null &&
            x1 !== null &&
            yTarget !== null &&
            yStop !== null
          ) {
            const left = Math.min(x0, x1) - bodyThreshold;
            const right = Math.max(Math.max(x0, x1), left + 40) + bodyThreshold;
            const top = Math.min(yTarget, yStop) - bodyThreshold;
            const bottom = Math.max(yTarget, yStop) + bodyThreshold;
            if (
              cssX >= left &&
              cssX <= right &&
              cssY >= top &&
              cssY <= bottom
            ) {
              return { drawingId: d.id, handleIndex: "body" };
            }
          }
        }
      } else if (d.type === "avp") {
        const x0 = this.timeToCssX(d.points[0].time);
        const y0 = this.priceToCssY(d.points[0].price);
        if (x0 !== null && y0 !== null) {
          if (Math.abs(cssX - x0) <= bodyThreshold) {
            return { drawingId: d.id, handleIndex: "body" };
          }
          if (
            cssX >= x0 &&
            cssX <= Math.min(canvasW, x0 + 180) &&
            Math.abs(cssY - y0) <= 24
          ) {
            return { drawingId: d.id, handleIndex: "body" };
          }
        }
      } else if (d.type === "avwap") {
        const x0 = this.timeToCssX(d.points[0].time);
        const y0 = this.priceToCssY(d.points[0].price);
        if (x0 !== null && y0 !== null) {
          if (Math.hypot(cssX - x0, cssY - y0) <= 12) {
            return { drawingId: d.id, handleIndex: "body" };
          }
          const pts = this.computeAvwapCssPoints(d);
          for (let k = 1; k < pts.length; k++) {
            if (
              distanceToSegment(
                cssX,
                cssY,
                pts[k - 1].x,
                pts[k - 1].yVwap,
                pts[k].x,
                pts[k].yVwap,
              ) <= bodyThreshold
            ) {
              return { drawingId: d.id, handleIndex: "body" };
            }
          }
        }
      }
    }

    return null;
  }

  private computeAvwapCssPoints(d: DrawingObject): Array<{
    x: number;
    yVwap: number;
    yU1: number;
    yL1: number;
    val: number;
  }> {
    const anchorTime = d.points[0]?.time;
    if (anchorTime === undefined) return [];
    const candles = this.getAggregator().getCandles();
    if (candles.length === 0) return [];

    const source = d.vwapSource ?? "hlc3";
    let cumPV = 0;
    let cumV = 0;
    let cumP2V = 0;
    const result: Array<{
      x: number;
      yVwap: number;
      yU1: number;
      yL1: number;
      val: number;
    }> = [];

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      if (c.time < anchorTime) continue;

      const tp =
        source === "close"
          ? c.close
          : source === "ohlc4"
            ? (c.open + c.high + c.low + c.close) / 4
            : (c.high + c.low + c.close) / 3;
      const vol = Math.max(0.000001, c.volume);

      cumPV += tp * vol;
      cumV += vol;
      cumP2V += tp * tp * vol;

      const mean = cumPV / cumV;
      const variance = Math.max(0, cumP2V / cumV - mean * mean);
      const std = Math.sqrt(variance);

      const x = this.timeToCssX(c.time);
      const yV = this.priceToCssY(mean);
      const yU = this.priceToCssY(mean + std);
      const yL = this.priceToCssY(mean - std);

      if (x !== null && yV !== null && yU !== null && yL !== null) {
        result.push({ x, yVwap: yV, yU1: yU, yL1: yL, val: mean });
      }
    }

    return result;
  }

  private renderVpBarsAndLevels(
    ctx: CanvasRenderingContext2D,
    d: DrawingObject,
    profile: ComputedVpProfile,
    stepSize: number,
    xStart: number,
    xEnd: number,
    decimals: number,
    bitmapWidth: number,
    hRatio: number,
    vRatio: number,
  ): void {
    const mode: VolumeProfileDisplayMode = d.vpMode ?? "volume_delta_side";
    const fillAlpha = Math.max(0.15, Math.min(0.95, d.fillOpacity / 100));
    const widthFactor = Math.max(0.15, Math.min(1, (d.vpWidthPct ?? 85) / 100));
    const spanPx = Math.max(28 * hRatio, xEnd - xStart);
    const maxProfileW = Math.min(bitmapWidth * 0.65, spanPx * widthFactor);
    const volMaxW = maxProfileW;
    const deltaMaxW = Math.max(18 * hRatio, maxProfileW * 0.7);
    const mirrorAxisX = xStart;

    const volCol = d.volumeColor ?? "#3f3f46";
    const vaVolCol = d.vaVolumeColor ?? "#2962ff";
    const askDeltaCol = d.buyColor ?? d.upColor ?? "#06b6d4";
    const bidDeltaCol = d.sellColor ?? d.downColor ?? "#f97316";
    const splitUpDown = d.splitUpDown ?? true;
    const upVolCol = d.upVolumeColor ?? d.upColor ?? "#26a69a";
    const downVolCol = d.downVolumeColor ?? d.downColor ?? "#ef5350";
    const vaUpCol = d.vaUpColor ?? "#00e676";
    const vaDownCol = d.vaDownColor ?? "#ff5252";

    if (mode === "volume_delta_side" || mode === "bid_ask") {
      const topBin = profile.bins[profile.bins.length - 1];
      const botBin = profile.bins[0];
      const yTopC = this.priceToCssY(topBin.price + stepSize);
      const yBotC = this.priceToCssY(botBin.price);
      if (yTopC !== null && yBotC !== null) {
        ctx.save();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
        ctx.lineWidth = 1 * hRatio;
        ctx.beginPath();
        ctx.moveTo(mirrorAxisX, Math.min(yTopC, yBotC) * vRatio);
        ctx.lineTo(mirrorAxisX, Math.max(yTopC, yBotC) * vRatio);
        ctx.stroke();
        ctx.restore();
      }
    }

    const isAsciiVp = Boolean(d.vpAsciiRender);

    for (const bin of profile.bins) {
      const yTopCoord = this.priceToCssY(bin.price + stepSize);
      const yBotCoord = this.priceToCssY(bin.price);
      if (yTopCoord === null || yBotCoord === null) continue;

      const yTop = Math.min(yTopCoord, yBotCoord) * vRatio;
      const rawH = Math.abs(yBotCoord - yTopCoord) * vRatio;
      const rowH = Math.max(1.2, rawH - 0.25 * vRatio);
      const inVa =
        bin.price >= profile.valPrice && bin.price <= profile.vahBinPrice;

      // ============================================================
      // Dithering VP (FRVP/AVP) — diintegrasikan dari FRVP.txt
      // ============================================================
      const rowPhaseY = Math.round(yTop / Math.max(1, rowH));
      const dotStepX = Math.max(3, Math.round(4 * hRatio));
      const volNorm =
        profile.maxTotalVol > 0
          ? Math.min(1, bin.totalVol / profile.maxTotalVol)
          : 0;
      const isCoreNode = volNorm >= 0.85;
      const vpDensity = isCoreNode
        ? 1
        : inVa
          ? 0.78 + 0.22 * volNorm
          : 0.42 + 0.26 * volNorm;
      const vpMinDensity = isCoreNode ? 0.22 : inVa ? 0.14 : 0.04;
      const vpCurve = isCoreNode ? 1.35 : inVa ? 1.2 : 1.0;

      const ditherMode = this.getOptions().theme.asciiDitherMode ?? "bayer8";
      const ditherScale = Math.max(
        0.3,
        Math.min(
          1.5,
          (this.getOptions().theme.asciiDitherDensity ?? 100) / 100,
        ),
      );

      const buildVpDither = (
        growLeft: boolean,
        densityOverride = vpDensity,
        phaseX = 0,
        minD = vpMinDensity,
        maxD = 1,
      ): DotMatrixDitherOptions => {
        const scaledDensity = Math.max(
          0.05,
          Math.min(1, densityOverride * ditherScale),
        );
        if (ditherMode === "off") {
          return {
            density: ditherScale < 1 ? scaledDensity : 1,
            fade: "none",
            phaseX,
            phaseY: rowPhaseY,
          };
        }
        return {
          density: scaledDensity,
          fade: growLeft ? "right-to-left" : "left-to-right",
          minDensity: Math.max(0.02, Math.min(1, minD * ditherScale)),
          maxDensity: Math.max(0.05, Math.min(1, maxD * ditherScale)),
          curve: vpCurve,
          matrixSize: ditherMode === "bayer4" ? 4 : 8,
          phaseX,
          phaseY: rowPhaseY,
        };
      };

      if (mode === "volume") {
        const ratio =
          profile.maxTotalVol > 0 ? bin.totalVol / profile.maxTotalVol : 0;
        const barW = Math.max(2 * hRatio, maxProfileW * ratio);
        const alpha = inVa ? Math.min(0.95, fillAlpha + 0.15) : fillAlpha;

        if (bin.totalVol > 0) {
          if (splitUpDown) {
            const upW = barW * (bin.buyVol / bin.totalVol);
            const downW = Math.max(0, barW - upW);
            const innerRatio = barW > 0 ? upW / barW : 0;
            const splitDensity =
              vpMinDensity +
              (1 - vpMinDensity) *
                Math.pow(Math.max(0, 1 - innerRatio), vpCurve);

            if (upW > 0) {
              const c = hexToRgba(inVa ? vaUpCol : upVolCol, alpha);
              if (isAsciiVp) {
                drawDotMatrixHorizontalBar(
                  ctx,
                  xStart,
                  yTop,
                  upW,
                  rowH,
                  hRatio,
                  vRatio,
                  c,
                  false,
                  buildVpDither(false, vpDensity, 0, splitDensity, 1),
                );
              } else {
                ctx.fillStyle = c;
                ctx.fillRect(xStart, yTop, upW, rowH);
              }
            }
            if (downW > 0) {
              const c = hexToRgba(inVa ? vaDownCol : downVolCol, alpha);
              if (isAsciiVp) {
                drawDotMatrixHorizontalBar(
                  ctx,
                  xStart + upW,
                  yTop,
                  downW,
                  rowH,
                  hRatio,
                  vRatio,
                  c,
                  false,
                  buildVpDither(
                    false,
                    vpDensity,
                    Math.round(upW / dotStepX),
                    vpMinDensity,
                    splitDensity,
                  ),
                );
              } else {
                ctx.fillStyle = c;
                ctx.fillRect(xStart + upW, yTop, downW, rowH);
              }
            }
          } else {
            const c = hexToRgba(inVa ? vaVolCol : volCol, alpha);
            if (isAsciiVp) {
              drawDotMatrixHorizontalBar(
                ctx,
                xStart,
                yTop,
                barW,
                rowH,
                hRatio,
                vRatio,
                c,
                false,
                buildVpDither(false),
              );
            } else {
              ctx.fillStyle = c;
              ctx.fillRect(xStart, yTop, barW, rowH);
            }
          }
        }
      } else if (mode === "delta") {
        const deltaRatio =
          profile.maxAbsDelta > 0
            ? Math.abs(bin.delta) / profile.maxAbsDelta
            : 0;
        if (deltaRatio >= 0.015) {
          const curvedRatio = Math.pow(deltaRatio, 0.7);
          const barW = Math.max(2 * hRatio, maxProfileW * curvedRatio);
          const c = hexToRgba(
            bin.delta >= 0 ? askDeltaCol : bidDeltaCol,
            Math.min(0.95, fillAlpha + 0.14),
          );
          if (isAsciiVp) {
            drawDotMatrixHorizontalBar(
              ctx,
              xStart,
              yTop,
              barW,
              rowH,
              hRatio,
              vRatio,
              c,
              false,
              buildVpDither(false, 0.52 + 0.48 * curvedRatio),
            );
          } else {
            ctx.fillStyle = c;
            ctx.fillRect(xStart, yTop, barW, rowH);
          }
        }
      } else if (mode === "bid_ask") {
        const sideMaxW = Math.max(18 * hRatio, maxProfileW * 0.75);
        const sellRatio =
          profile.maxSideVol > 0 ? bin.sellVol / profile.maxSideVol : 0;
        const buyRatio =
          profile.maxSideVol > 0 ? bin.buyVol / profile.maxSideVol : 0;
        const sellW =
          bin.sellVol > 0
            ? Math.max(1.5 * hRatio, (sideMaxW - 1 * hRatio) * sellRatio)
            : 0;
        const buyW =
          bin.buyVol > 0
            ? Math.max(1.5 * hRatio, (sideMaxW - 1 * hRatio) * buyRatio)
            : 0;
        if (sellW > 0) {
          const c = hexToRgba(bidDeltaCol, fillAlpha + 0.08);
          if (isAsciiVp) {
            drawDotMatrixHorizontalBar(
              ctx,
              mirrorAxisX - sellW,
              yTop,
              sellW,
              rowH,
              hRatio,
              vRatio,
              c,
              true,
              buildVpDither(true, 0.48 + 0.52 * sellRatio),
            );
          } else {
            ctx.fillStyle = c;
            ctx.fillRect(mirrorAxisX - sellW, yTop, sellW, rowH);
          }
        }
        if (buyW > 0) {
          const c = hexToRgba(askDeltaCol, fillAlpha + 0.08);
          if (isAsciiVp) {
            drawDotMatrixHorizontalBar(
              ctx,
              mirrorAxisX + 0.5 * hRatio,
              yTop,
              buyW,
              rowH,
              hRatio,
              vRatio,
              c,
              false,
              buildVpDither(false, 0.48 + 0.52 * buyRatio),
            );
          } else {
            ctx.fillStyle = c;
            ctx.fillRect(mirrorAxisX + 0.5 * hRatio, yTop, buyW, rowH);
          }
        }
      } else {
        // volume_delta_side: Delta di luar (kiri garis start) | Volume di dalam (kanan garis start)
        const deltaRatio =
          profile.maxAbsDelta > 0
            ? Math.abs(bin.delta) / profile.maxAbsDelta
            : 0;
        if (deltaRatio >= 0.015) {
          const curvedRatio = Math.pow(deltaRatio, 0.7);
          const deltaW = Math.max(2 * hRatio, deltaMaxW * curvedRatio);
          const c = hexToRgba(
            bin.delta >= 0 ? askDeltaCol : bidDeltaCol,
            Math.min(0.95, fillAlpha + 0.14),
          );
          if (isAsciiVp) {
            drawDotMatrixHorizontalBar(
              ctx,
              mirrorAxisX - deltaW,
              yTop,
              deltaW,
              rowH,
              hRatio,
              vRatio,
              c,
              true,
              buildVpDither(true, 0.52 + 0.48 * curvedRatio),
            );
          } else {
            ctx.fillStyle = c;
            ctx.fillRect(mirrorAxisX - deltaW, yTop, deltaW, rowH);
          }
        }
        const volRatio =
          profile.maxTotalVol > 0 ? bin.totalVol / profile.maxTotalVol : 0;
        const volW = Math.max(1.5 * hRatio, volMaxW * volRatio);
        const volColResolved = hexToRgba(
          inVa ? vaVolCol : volCol,
          inVa ? Math.min(0.95, fillAlpha + 0.16) : fillAlpha,
        );
        if (isAsciiVp) {
          drawDotMatrixHorizontalBar(
            ctx,
            mirrorAxisX + 0.5 * hRatio,
            yTop,
            volW,
            rowH,
            hRatio,
            vRatio,
            volColResolved,
            false,
            buildVpDither(false),
          );
        } else {
          ctx.fillStyle = volColResolved;
          ctx.fillRect(mirrorAxisX + 0.5 * hRatio, yTop, volW, rowH);
        }
      }
    }

    const levelEndX = d.vpExtendRight ? bitmapWidth : xEnd;
    const showLabels = d.showVpLabels ?? true;

    const drawHorizontalLevel = (
      price: number,
      color: string,
      width: number,
      style: LineStyleType,
      tag: string,
    ) => {
      const yCoord = this.priceToCssY(price);
      if (yCoord === null) return;
      const y = Math.round(yCoord * vRatio) + 0.5;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, width) * vRatio;
      applyCanvasLineDash(ctx, style, hRatio);
      ctx.beginPath();
      ctx.moveTo(xStart, y);
      ctx.lineTo(levelEndX, y);
      ctx.stroke();

      if (showLabels) {
        const fontSize = Math.round(9 * vRatio);
        ctx.font = `700 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
        ctx.textAlign = "left";
        ctx.textBaseline = "bottom";
        ctx.fillStyle = color;
        ctx.fillText(tag, xStart + 4 * hRatio, y - 2 * vRatio);
      }
      ctx.restore();
    };

    if (d.showValueArea ?? true) {
      drawHorizontalLevel(
        profile.vahPrice,
        d.vahColor ?? "#38bdf8",
        d.vahLineWidth ?? d.vaLineWidth ?? 1.1,
        d.vahLineStyle ?? d.vaLineStyle ?? "dashed",
        `VAH ${profile.vahPrice.toFixed(decimals)}`,
      );
      drawHorizontalLevel(
        profile.valPrice,
        d.valColor ?? "#38bdf8",
        d.valLineWidth ?? d.vaLineWidth ?? 1.1,
        d.valLineStyle ?? d.vaLineStyle ?? "dashed",
        `VAL ${profile.valPrice.toFixed(decimals)}`,
      );
    }

    if (d.showPoc ?? true) {
      drawHorizontalLevel(
        profile.pocPrice + stepSize / 2,
        d.pocColor ?? "#facc15",
        d.pocLineWidth ?? 1.8,
        d.pocLineStyle ?? "solid",
        `POC ${profile.pocPrice.toFixed(decimals)}`,
      );
    }
  }

  public renderCanvas(target: CanvasTarget): void {
    const opts = this.getOptions();
    if (opts.hideAllDrawings) return;

    const allItems: DrawingObject[] = [...opts.drawings];
    if (opts.draftDrawing) {
      allItems.push(opts.draftDrawing);
    }
    if (allItems.length === 0) return;

    const candles = this.getAggregator().getCandles();
    const tfSec = TIMEFRAME_SECONDS[opts.timeframe] ?? 60;
    const baseTick = getSymbolBaseTick(opts.symbol);

    target.useBitmapCoordinateSpace(
      ({
        context: ctx,
        bitmapSize,
        horizontalPixelRatio: hRatio,
        verticalPixelRatio: vRatio,
      }) => {
        ctx.save();

        for (const d of allItems) {
          if (!d.visible || d.points.length === 0) continue;

          const isSelected = d.id === opts.selectedDrawingId;
          const isLocked = d.locked || opts.lockAllDrawings;
          const p0 = d.points[0];
          const p1 = d.points[1] ?? p0;
          const decimals = getPriceDecimals(opts.symbol, p0.price);

          const x0Css = this.timeToCssX(p0.time);
          const y0Css = this.priceToCssY(p0.price);
          const x1Css = this.timeToCssX(p1.time);
          const y1Css = this.priceToCssY(p1.price);

          if (d.type === "hline") {
            if (y0Css === null) continue;
            const y = Math.round(y0Css * vRatio) + 0.5;
            ctx.save();
            ctx.strokeStyle = d.color;
            ctx.lineWidth = Math.max(1, d.lineWidth) * vRatio;
            applyCanvasLineDash(ctx, d.lineStyle, hRatio);
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(bitmapSize.width, y);
            ctx.stroke();
            ctx.restore();
          } else if (d.type === "ray") {
            if (x0Css === null || y0Css === null) continue;
            const x0 = x0Css * hRatio;
            const y = Math.round(y0Css * vRatio) + 0.5;
            ctx.save();
            ctx.strokeStyle = d.color;
            ctx.lineWidth = Math.max(1, d.lineWidth) * vRatio;
            applyCanvasLineDash(ctx, d.lineStyle, hRatio);
            ctx.beginPath();
            ctx.moveTo(x0, y);
            ctx.lineTo(bitmapSize.width, y);
            ctx.stroke();
            ctx.restore();
          } else if (d.type === "trendline") {
            if (
              x0Css === null ||
              y0Css === null ||
              x1Css === null ||
              y1Css === null
            ) {
              continue;
            }
            let xA = x0Css * hRatio;
            let yA = y0Css * vRatio;
            let xB = x1Css * hRatio;
            let yB = y1Css * vRatio;
            const dx = xB - xA;
            const dy = yB - yA;
            if (Math.abs(dx) > 0.001) {
              const slope = dy / dx;
              if (d.extendLeft) {
                yA = yA + (0 - xA) * slope;
                xA = 0;
              }
              if (d.extendRight) {
                yB = yB + (bitmapSize.width - xB) * slope;
                xB = bitmapSize.width;
              }
            }
            ctx.save();
            ctx.strokeStyle = d.color;
            ctx.lineWidth = Math.max(1, d.lineWidth) * vRatio;
            applyCanvasLineDash(ctx, d.lineStyle, hRatio);
            ctx.beginPath();
            ctx.moveTo(xA, yA);
            ctx.lineTo(xB, yB);
            ctx.stroke();
            ctx.restore();
          } else if (d.type === "rect") {
            if (
              x0Css === null ||
              y0Css === null ||
              x1Css === null ||
              y1Css === null
            ) {
              continue;
            }
            const left = Math.min(x0Css, x1Css) * hRatio;
            const top = Math.min(y0Css, y1Css) * vRatio;
            const width = Math.max(
              2 * hRatio,
              Math.abs(x1Css - x0Css) * hRatio,
            );
            const height = Math.max(
              2 * vRatio,
              Math.abs(y1Css - y0Css) * vRatio,
            );

            ctx.save();
            ctx.fillStyle = hexToRgba(d.color, d.fillOpacity / 100);
            ctx.fillRect(left, top, width, height);

            ctx.strokeStyle = d.color;
            ctx.lineWidth = Math.max(1, d.lineWidth) * vRatio;
            applyCanvasLineDash(ctx, d.lineStyle, hRatio);
            ctx.strokeRect(left, top, width, height);

            if (d.showMidline) {
              const midY = top + height / 2;
              ctx.beginPath();
              ctx.strokeStyle = hexToRgba(d.color, 0.85);
              ctx.lineWidth = Math.max(1, d.lineWidth * 0.85) * vRatio;
              ctx.setLineDash([4 * hRatio, 4 * hRatio]);
              ctx.moveTo(left, midY);
              ctx.lineTo(left + width, midY);
              ctx.stroke();
            }
            ctx.restore();
          } else if (d.type === "fib") {
            if (x0Css === null || x1Css === null) continue;
            const left = Math.min(x0Css, x1Css) * hRatio;
            const right = d.fibExtendRight
              ? bitmapSize.width
              : Math.max(Math.max(x0Css, x1Css) * hRatio, left + 72 * hRatio);
            const levels = d.fibLevels ?? DEFAULT_FIB_LEVELS;
            const showPrices = d.fibShowPrices ?? true;

            const yTopFib = this.priceToCssY(Math.max(p0.price, p1.price));
            const yBotFib = this.priceToCssY(Math.min(p0.price, p1.price));
            if (yTopFib !== null && yBotFib !== null) {
              ctx.save();
              ctx.fillStyle = hexToRgba(
                d.color,
                Math.max(0.03, (d.fillOpacity * 0.35) / 100),
              );
              ctx.fillRect(
                left,
                yTopFib * vRatio,
                right - left,
                (yBotFib - yTopFib) * vRatio,
              );
              ctx.restore();
            }

            if (y0Css !== null && y1Css !== null) {
              ctx.save();
              ctx.strokeStyle = hexToRgba(d.color, 0.45);
              ctx.lineWidth = 1 * vRatio;
              ctx.setLineDash([3 * hRatio, 3 * hRatio]);
              ctx.beginPath();
              ctx.moveTo(x0Css * hRatio, y0Css * vRatio);
              ctx.lineTo(x1Css * hRatio, y1Css * vRatio);
              ctx.stroke();
              ctx.restore();
            }

            const fontSize = Math.round(9.5 * vRatio);
            ctx.save();
            ctx.font = `600 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
            ctx.textAlign = "left";
            ctx.textBaseline = "bottom";

            for (const lvl of levels) {
              const lvlPrice = p1.price + (p0.price - p1.price) * lvl;
              const yLvlCss = this.priceToCssY(lvlPrice);
              if (yLvlCss === null) continue;
              const y = Math.round(yLvlCss * vRatio) + 0.5;

              const isGolden = lvl === 0.618 || lvl === 0.705 || lvl === 0.5;
              const lineCol = isGolden ? "#facc15" : d.color;

              ctx.strokeStyle = lineCol;
              ctx.lineWidth = (isGolden ? 1.4 : 1) * vRatio;
              applyCanvasLineDash(
                ctx,
                lvl === 0 || lvl === 1 ? "solid" : d.lineStyle,
                hRatio,
              );
              ctx.beginPath();
              ctx.moveTo(left, y);
              ctx.lineTo(right, y);
              ctx.stroke();

              ctx.fillStyle = lineCol;
              ctx.fillText(
                showPrices
                  ? `${lvl} (${lvlPrice.toFixed(decimals)})`
                  : `${lvl}`,
                left + 4 * hRatio,
                y - 2 * vRatio,
              );
            }
            ctx.restore();
          } else if (
            d.type === "long_position" ||
            d.type === "short_position"
          ) {
            if (x0Css === null || x1Css === null) continue;
            const { entryPrice, targetPrice, stopPrice } =
              resolvePositionLevels(d, baseTick);
            const yEntryCss = this.priceToCssY(entryPrice);
            const yTargetCss = this.priceToCssY(targetPrice);
            const yStopCss = this.priceToCssY(stopPrice);
            if (
              yEntryCss === null ||
              yTargetCss === null ||
              yStopCss === null
            ) {
              continue;
            }

            const left = Math.min(x0Css, x1Css) * hRatio;
            const right = Math.max(
              Math.max(x0Css, x1Css) * hRatio,
              left + 64 * hRatio,
            );
            const width = right - left;

            const yEntry = yEntryCss * vRatio;
            const yTarget = yTargetCss * vRatio;
            const yStop = yStopCss * vRatio;

            const rewardDist = Math.abs(targetPrice - entryPrice);
            const riskDist = Math.max(
              baseTick,
              Math.abs(entryPrice - stopPrice),
            );
            const rrRatio = rewardDist / riskDist;
            const rewardPct =
              entryPrice > 0 ? (rewardDist / entryPrice) * 100 : 0;
            const riskPct = entryPrice > 0 ? (riskDist / entryPrice) * 100 : 0;

            const profitHex = d.profitColor ?? "#10b981";
            const stopHex = d.stopColor ?? "#f43f5e";
            const zoneAlpha = Math.max(
              0.08,
              Math.min(0.65, (d.fillOpacity || 22) / 100),
            );

            ctx.save();
            const tpTop = Math.min(yEntry, yTarget);
            const tpH = Math.max(2 * vRatio, Math.abs(yTarget - yEntry));
            ctx.fillStyle = hexToRgba(profitHex, zoneAlpha);
            ctx.fillRect(left, tpTop, width, tpH);
            ctx.strokeStyle = hexToRgba(profitHex, 0.85);
            ctx.lineWidth = 1 * vRatio;
            ctx.strokeRect(left, tpTop, width, tpH);

            const slTop = Math.min(yEntry, yStop);
            const slH = Math.max(2 * vRatio, Math.abs(yStop - yEntry));
            ctx.fillStyle = hexToRgba(stopHex, zoneAlpha);
            ctx.fillRect(left, slTop, width, slH);
            ctx.strokeStyle = hexToRgba(stopHex, 0.85);
            ctx.lineWidth = 1 * vRatio;
            ctx.strokeRect(left, slTop, width, slH);

            ctx.strokeStyle = "#e4e4e7";
            ctx.lineWidth = 1.4 * vRatio;
            ctx.beginPath();
            ctx.moveTo(left, yEntry);
            ctx.lineTo(right, yEntry);
            ctx.stroke();

            const fontSize = Math.round(9 * vRatio);
            ctx.font = `700 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";

            ctx.fillStyle = profitHex;
            ctx.fillText(
              `TP ${targetPrice.toFixed(decimals)} (+${rewardPct.toFixed(2)}%)`,
              left + 5 * hRatio,
              tpTop + tpH / 2,
              width - 8 * hRatio,
            );

            ctx.fillStyle = stopHex;
            ctx.fillText(
              `SL ${stopPrice.toFixed(decimals)} (-${riskPct.toFixed(2)}%)`,
              left + 5 * hRatio,
              slTop + slH / 2,
              width - 8 * hRatio,
            );

            const qtySuffix =
              d.accountSize && d.riskPct && riskDist > 0
                ? ` · ${((d.accountSize * (d.riskPct / 100)) / riskDist).toFixed(2)}`
                : "";
            const rrText = `R:R ${rrRatio.toFixed(2)}${qtySuffix}`;
            const rrW = ctx.measureText(rrText).width + 10 * hRatio;
            const rrH = fontSize + 5 * vRatio;
            ctx.fillStyle = "#18181b";
            ctx.fillRect(right - rrW - 4 * hRatio, yEntry - rrH / 2, rrW, rrH);
            ctx.strokeStyle = "#3f3f46";
            ctx.strokeRect(
              right - rrW - 4 * hRatio,
              yEntry - rrH / 2,
              rrW,
              rrH,
            );
            ctx.fillStyle = "#f4f4f5";
            ctx.fillText(rrText, right - rrW + 1 * hRatio, yEntry);
            ctx.restore();
          } else if (d.type === "frvp") {
            if (x0Css === null || x1Css === null) continue;
            const tMin = Math.min(p0.time, p1.time);
            const tMax = Math.max(p0.time, p1.time);
            const xStart = Math.min(x0Css, x1Css) * hRatio;
            const xEnd = Math.max(
              Math.max(x0Css, x1Css) * hRatio,
              xStart + 32 * hRatio,
            );

            // Range boundary guides
            ctx.save();
            ctx.strokeStyle = hexToRgba(d.color, 0.5);
            ctx.lineWidth = 1 * hRatio;
            ctx.setLineDash([3 * hRatio, 3 * hRatio]);
            ctx.beginPath();
            ctx.moveTo(xStart, 0);
            ctx.lineTo(xStart, bitmapSize.height);
            ctx.moveTo(xEnd, 0);
            ctx.lineTo(xEnd, bitmapSize.height);
            ctx.stroke();
            ctx.restore();

            // ============================================================
            // Blok C — pakai cache untuk frvp
            // ============================================================
            const stepSize = resolveDrawingVpStep(opts.symbol, d.vpTicksPerRow);
            const profile = getCachedVolumeProfileRange(
              opts.symbol,
              tMin * 1000,
              (tMax + tfSec) * 1000 - 1,
              stepSize,
              d.valueAreaPct ?? 70,
              false,
            );

            if (profile) {
              this.renderVpBarsAndLevels(
                ctx,
                d,
                profile,
                stepSize,
                xStart,
                xEnd,
                decimals,
                bitmapSize.width,
                hRatio,
                vRatio,
              );
            }
          } else if (d.type === "avp") {
            if (x0Css === null) continue;
            const xStart = x0Css * hRatio;
            const latestCandle = candles[candles.length - 1];
            const tMax = latestCandle
              ? Math.max(latestCandle.time, p0.time)
              : p0.time;
            const xLatestCss = latestCandle
              ? this.timeToCssX(latestCandle.time)
              : null;
            const xEnd =
              xLatestCss !== null
                ? Math.max(xStart + 40 * hRatio, xLatestCss * hRatio)
                : bitmapSize.width;

            // Anchor vertical line
            ctx.save();
            ctx.strokeStyle = d.color;
            ctx.lineWidth = 1.2 * hRatio;
            ctx.setLineDash([4 * hRatio, 3 * hRatio]);
            ctx.beginPath();
            ctx.moveTo(xStart, 0);
            ctx.lineTo(xStart, bitmapSize.height);
            ctx.stroke();
            ctx.restore();

            // ============================================================
            // Blok C — pakai cache untuk avp (live anchor)
            // ============================================================
            const stepSize = resolveDrawingVpStep(opts.symbol, d.vpTicksPerRow);
            const profile = getCachedVolumeProfileRange(
              opts.symbol,
              p0.time * 1000,
              Math.max(Date.now(), (tMax + tfSec) * 1000 - 1),
              stepSize,
              d.valueAreaPct ?? 70,
              true,
            );

            if (profile) {
              this.renderVpBarsAndLevels(
                ctx,
                d,
                profile,
                stepSize,
                xStart,
                xEnd,
                decimals,
                bitmapSize.width,
                hRatio,
                vRatio,
              );
            }
          } else if (d.type === "avwap") {
            if (x0Css === null || y0Css === null) continue;
            const pts = this.computeAvwapCssPoints(d);

            // Anchor marker
            ctx.save();
            ctx.fillStyle = d.color;
            ctx.beginPath();
            ctx.arc(
              x0Css * hRatio,
              y0Css * vRatio,
              3.5 * hRatio,
              0,
              Math.PI * 2,
            );
            ctx.fill();
            ctx.restore();

            if (pts.length > 1) {
              const showStd1 = d.showStd1 ?? true;
              const std1Color = d.std1Color ?? "#38bdf8";

              if (showStd1) {
                ctx.save();
                ctx.fillStyle = hexToRgba(std1Color, 0.08);
                ctx.beginPath();
                ctx.moveTo(pts[0].x * hRatio, pts[0].yU1 * vRatio);
                for (let k = 1; k < pts.length; k++) {
                  ctx.lineTo(pts[k].x * hRatio, pts[k].yU1 * vRatio);
                }
                for (let k = pts.length - 1; k >= 0; k--) {
                  ctx.lineTo(pts[k].x * hRatio, pts[k].yL1 * vRatio);
                }
                ctx.closePath();
                ctx.fill();

                ctx.strokeStyle = hexToRgba(std1Color, 0.78);
                ctx.lineWidth = 1 * vRatio;
                ctx.setLineDash([3 * hRatio, 3 * hRatio]);
                ctx.beginPath();
                ctx.moveTo(pts[0].x * hRatio, pts[0].yU1 * vRatio);
                for (let k = 1; k < pts.length; k++) {
                  ctx.lineTo(pts[k].x * hRatio, pts[k].yU1 * vRatio);
                }
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(pts[0].x * hRatio, pts[0].yL1 * vRatio);
                for (let k = 1; k < pts.length; k++) {
                  ctx.lineTo(pts[k].x * hRatio, pts[k].yL1 * vRatio);
                }
                ctx.stroke();
                ctx.restore();
              }

              ctx.save();
              ctx.strokeStyle = d.color;
              ctx.lineWidth = Math.max(1.2, d.lineWidth) * vRatio;
              applyCanvasLineDash(ctx, d.lineStyle, hRatio);
              ctx.beginPath();
              ctx.moveTo(pts[0].x * hRatio, pts[0].yVwap * vRatio);
              for (let k = 1; k < pts.length; k++) {
                ctx.lineTo(pts[k].x * hRatio, pts[k].yVwap * vRatio);
              }
              ctx.stroke();

              const lastPt = pts[pts.length - 1];
              const fontSize = Math.round(9.5 * vRatio);
              ctx.font = `700 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
              ctx.fillStyle = d.color;
              ctx.textAlign = "left";
              ctx.textBaseline = "middle";
              ctx.fillText(
                `AVWAP ${lastPt.val.toFixed(decimals)}`,
                lastPt.x * hRatio + 6 * hRatio,
                lastPt.yVwap * vRatio,
              );
              ctx.restore();
            }
          }

          // Render Selection Handles jika selected & tidak terkunci
          if (isSelected && !isLocked) {
            const handles = this.getHandlePointsCss(d);
            ctx.save();
            for (const h of handles) {
              ctx.beginPath();
              ctx.arc(h.x * hRatio, h.y * vRatio, 4.5 * hRatio, 0, Math.PI * 2);
              ctx.fillStyle = "#ffffff";
              ctx.fill();
              ctx.strokeStyle = opts.theme.uiAccent;
              ctx.lineWidth = 1.6 * hRatio;
              ctx.stroke();
            }
            ctx.restore();
          }
        }

        ctx.restore();
      },
    );
  }

  public attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.series = param.series;
    this.requestUpdateCallback = param.requestUpdate;
    this.ensureVpSubscription();

    const renderer = new DrawingPaneRenderer(this);
    this.paneView = new DrawingPaneView(renderer);
  }

  public detached(): void {
    if (this.unsubscribeVp) {
      this.unsubscribeVp();
      this.unsubscribeVp = null;
    }
    this.subscribedSymbol = null;
    this.chart = null;
    this.series = null;
    this.paneView = null;
    this.requestUpdateCallback = undefined;
  }

  public updateAllViews(): void {}

  public paneViews(): readonly IPrimitivePaneView[] {
    return this.paneView ? [this.paneView] : [];
  }

  public priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this.axisViews;
  }

  public triggerUpdate(): void {
    this.ensureVpSubscription();
    this.requestUpdateCallback?.();
  }
}

export function createInitialDrawingObject(
  type: Exclude<DrawingObject["type"], never>,
  symbol: PairSymbol,
  firstPoint: DrawingPoint,
  accentColor: string,
): DrawingObject {
  const id = `drw-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const isSingleClick =
    type === "hline" || type === "ray" || type === "avp" || type === "avwap";

  return {
    id,
    type,
    symbol: symbol.toUpperCase(),
    points: isSingleClick ? [firstPoint] : [firstPoint, { ...firstPoint }],
    color:
      type === "avwap" || type === "frvp" || type === "avp"
        ? "#facc15"
        : accentColor,
    lineWidth: 1.5,
    lineStyle: "solid",
    fillOpacity: type === "rect" ? 16 : 52,
    showMidline: type === "rect" ? false : undefined,
    visible: true,
    locked: false,
    fibLevels: type === "fib" ? [...DEFAULT_FIB_LEVELS] : undefined,
    vpMode: type === "frvp" || type === "avp" ? "volume_delta_side" : undefined,
    vpTicksPerRow:
      type === "frvp" || type === "avp"
        ? getDefaultVpTicksPerRow(symbol)
        : undefined,
    valueAreaPct: type === "frvp" || type === "avp" ? 70 : undefined,
    vwapSource: type === "avwap" ? "hlc3" : undefined,
    showStd1: type === "avwap" ? true : undefined,
    std1Color: type === "avwap" ? "#38bdf8" : undefined,
  };
}
