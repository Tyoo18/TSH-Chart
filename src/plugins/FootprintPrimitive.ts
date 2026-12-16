import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  ISeriesPrimitiveAxisView,
  MouseEventParams,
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
import {
  calculateSessionVwap,
  detectVolumeNodes,
  findLevelTouchCandleIdx,
  type VpNodeLevel,
} from "../core/vpAnalytics";
import { CandleAggregator } from "../core/CandleAggregator";
import {
  drawDotMatrixCircle,
  drawDotMatrixDiamond,
  drawDotMatrixHorizontalBar,
  drawDotMatrixSquare,
  drawDotMatrixTriangle,
  drawDotMatrixVerticalBar,
  type DotMatrixDitherOptions,
} from "../utils/asciiCanvas";
import type {
  AbsorptionEvent,
  AbsorptionSettings,
  AsciiDitherMode,
  DeltaExhaustionEvent,
  DeltaExhaustionSettings,
  AggTrade,
  BigTradesSettings,
  ChartThemeSettings,
  DeltaSettings,
  FootprintCandle,
  FootprintCell,
  FootprintSettings,
  FootprintTableSettings,
  LineStyleType,
  LiquidationEvent,
  LiquidationsSettings,
  OrderBookSnapshot,
  PairSymbol,
  VolumeProfilePeriod,
  VolumeProfileSettings,
  VwapPeriod,
  VwapSettings,
  LiquidityHeatmapSettings,
  LiquidityWallTrack,
} from "../types/market";

type CanvasTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

function resolveCanvasDither(
  base: DotMatrixDitherOptions,
  ditherEnabled: boolean,
  mode: AsciiDitherMode = "bayer8",
  densityPct = 100,
): DotMatrixDitherOptions {
  const scale = Math.max(0.3, Math.min(1.5, densityPct / 100));
  const scaledDensity = Math.max(
    0.05,
    Math.min(1, (base.density ?? 1) * scale),
  );

  if (!ditherEnabled || mode === "off") {
    return {
      ...base,
      density: scale < 1 ? scaledDensity : 1,
      fade: "none",
    };
  }

  return {
    ...base,
    density: scaledDensity,
    minDensity:
      base.minDensity !== undefined
        ? Math.max(0.02, Math.min(1, base.minDensity * scale))
        : undefined,
    matrixSize: mode === "bayer4" ? 4 : 8,
  };
}

export const FOOTPRINT_ZOOM_MIN_SPACING = 18;
export const FOOTPRINT_TEXT_MIN_SPACING = 44;

export interface FootprintOverlayOptions {
  symbol?: PairSymbol;
  footprints: FootprintSettings[];
  footprintTables: FootprintTableSettings[];
  bigTradesList: BigTradesSettings[];
  volumeProfiles: VolumeProfileSettings[];
  vwaps: VwapSettings[];
  absorptions?: AbsorptionSettings[];
  deltaExhaustions?: DeltaExhaustionSettings[];
  liquidations?: LiquidationsSettings[];
  liquidityHeatmaps?: LiquidityHeatmapSettings[];
  liquidityWallTracks?: LiquidityWallTrack[];
  theme: ChartThemeSettings;
}

type FootprintSettingsWithSummaryColors = FootprintSettings & {
  summaryBgMode?: "delta" | "solid";
  summaryBuyBgColor?: string;
  summarySellBgColor?: string;
  summaryBgColor?: string;
  summaryBorderColor?: string;
  summaryTextColor?: string;
  summaryOpacity?: number;
};

type BigTradesSettingsWithSweep = BigTradesSettings & {
  mergeSweepMs?: number;
};

interface HoveredBubbleInfo {
  trade: AggTrade;
  xCenter: number;
  yCenter: number;
  radius: number;
  color: string;
  isAggressiveBuy: boolean;
  inputMode: "base" | "quote_usd";
}

interface HoveredAbsorptionInfo {
  event: AbsorptionEvent;
  xCenter: number;
  yCenter: number;
  radius: number;
  color: string;
  labelStyle: "participant" | "direction";
}

interface HoveredLiquidationInfo {
  event: LiquidationEvent;
  xCenter: number;
  yCenter: number;
  radius: number;
  color: string;
}

interface VpBin {
  price: number;
  buyVol: number;
  sellVol: number;
  totalVol: number;
  delta: number;
  isSynthetic?: boolean;
}

interface VpSession {
  key: string;
  startIdx: number;
  endIdx: number;
  bins: VpBin[];
  pocPrice: number;
  vahBinPrice: number;
  vahPrice: number;
  valPrice: number;
  vwapPrice: number;
  hvns: VpNodeLevel[];
  lvns: VpNodeLevel[];
  maxTotalVol: number;
  maxSideVol: number;
  maxAbsDelta: number;
  isActiveSession: boolean;
}

interface StackedImbalanceZone {
  candleIdx: number;
  lowPrice: number;
  highPrice: number;
  side: "buy" | "sell";
}

const vpSessionCache = new Map<
  string,
  { sig: string; sessions: VpSession[] }
>();

function resolveVpStepSize(
  symbol: PairSymbol,
  vp: VolumeProfileSettings,
): number {
  const baseTick = getSymbolBaseTick(symbol);
  if (vp.ticksPerRow !== undefined && vp.ticksPerRow >= 1) {
    return Number((baseTick * Math.round(vp.ticksPerRow)).toPrecision(8));
  }
  const safeTick = Math.max(baseTick, vp.tickSize);
  const multiplier = Math.max(1, Math.round(safeTick / baseTick));
  return Number((baseTick * multiplier).toPrecision(8));
}

function formatCompactVol(vol: number): string {
  const abs = Math.abs(vol);
  if (abs === 0) return "0";
  if (abs >= 1_000_000) return `${(vol / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(vol / 1_000).toFixed(1)}k`;
  if (abs >= 10) return vol.toFixed(1);
  if (abs >= 1) return vol.toFixed(2);
  return vol.toFixed(2);
}

function formatSignedVol(vol: number): string {
  const prefix = vol > 0 ? "+" : "";
  return `${prefix}${formatCompactVol(vol)}`;
}

function formatWibTime(tsMs: number): string {
  return new Date(tsMs).toLocaleTimeString("en-GB", {
    timeZone: "Asia/Jakarta",
    hour12: false,
  });
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(16, 185, 129, ${alpha})`;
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

function extractBaseAsset(symbol: string): string {
  const upper = symbol.toUpperCase();
  const quotes = [
    "USDT",
    "USDC",
    "BUSD",
    "FDUSD",
    "TUSD",
    "USD",
    "BTC",
    "ETH",
    "BNB",
  ];
  for (const q of quotes) {
    if (upper.endsWith(q) && upper.length > q.length) {
      return upper.slice(0, -q.length);
    }
  }
  return upper;
}

function formatAbsorptionTitle(
  side: "bullish" | "bearish",
  labelStyle: "participant" | "direction" = "participant",
): string {
  if (labelStyle === "direction") {
    return side === "bullish" ? "Bullish Absorption" : "Bearish Absorption";
  }
  return side === "bullish" ? "Buyer Absorption" : "Seller Absorption";
}

class VpPriceAxisView implements ISeriesPrimitiveAxisView {
  private coord: number;
  private labelText: string;
  private color: string;

  constructor(coord: number, labelText: string, color: string) {
    this.coord = coord;
    this.labelText = labelText;
    this.color = color;
  }

  public coordinate(): number {
    return this.coord;
  }

  public text(): string {
    return this.labelText;
  }

  public textColor(): string {
    return getContrastText(this.color);
  }

  public backColor(): string {
    return this.color;
  }

  public visible(): boolean {
    return Number.isFinite(this.coord) && this.coord >= 0;
  }

  public tickVisible(): boolean {
    return true;
  }
}

function applyCanvasLineDash(
  ctx: CanvasRenderingContext2D,
  style: LineStyleType,
  hRatio: number,
): void {
  if (style === "dashed") {
    ctx.setLineDash([5 * hRatio, 4 * hRatio]);
  } else if (style === "dotted") {
    ctx.setLineDash([2 * hRatio, 3 * hRatio]);
  } else {
    ctx.setLineDash([]);
  }
}

function getSessionStartSec(
  timeSec: number,
  period: VolumeProfilePeriod | VwapPeriod,
): number {
  if (period === "daily") {
    return Math.floor(timeSec / 86400) * 86400;
  }
  const d = new Date(timeSec * 1000);
  if (period === "weekly") {
    const day = d.getUTCDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    return Math.floor(
      Date.UTC(
        d.getUTCFullYear(),
        d.getUTCMonth(),
        d.getUTCDate() + diffToMon,
      ) / 1000,
    );
  }
  return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000);
}

function getSessionKey(
  timeSec: number,
  period: VolumeProfilePeriod | VwapPeriod,
): string {
  const d = new Date(timeSec * 1000);
  if (period === "daily") {
    return d.toISOString().slice(0, 10);
  }
  if (period === "weekly") {
    const day = d.getUTCDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const mon = new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diffToMon),
    );
    return `W-${mon.toISOString().slice(0, 10)}`;
  }
  return d.toISOString().slice(0, 7);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawTriangleMarker(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  pointingUp: boolean,
  fill: string,
  stroke: string,
): void {
  const dir = pointingUp ? -1 : 1;
  ctx.beginPath();
  ctx.moveTo(cx, cy + dir * size);
  ctx.lineTo(cx - size * 0.9, cy - dir * size * 0.75);
  ctx.lineTo(cx + size * 0.9, cy - dir * size * 0.75);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

function drawDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx + radius, cy);
  ctx.lineTo(cx, cy + radius);
  ctx.lineTo(cx - radius, cy);
  ctx.closePath();
}

function drawTriangle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  pointUp: boolean,
): void {
  ctx.beginPath();
  if (pointUp) {
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx + radius * 0.92, cy + radius * 0.82);
    ctx.lineTo(cx - radius * 0.92, cy + radius * 0.82);
  } else {
    ctx.moveTo(cx, cy + radius);
    ctx.lineTo(cx + radius * 0.92, cy - radius * 0.82);
    ctx.lineTo(cx - radius * 0.92, cy - radius * 0.82);
  }
  ctx.closePath();
}

function drawVpCenterRectLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  color: string,
  sessionStartX: number,
  sessionEndX: number,
  yCenter: number,
  bitmapWidth: number,
  hRatio: number,
  vRatio: number,
  isBold = false,
): void {
  const span = sessionEndX - sessionStartX;
  if (span < 36 * hRatio) return;

  const fontSize = Math.round((isBold ? 9.5 : 9) * vRatio);
  ctx.save();
  ctx.setLineDash([]);
  ctx.font = `${isBold ? "700" : "600"} ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;

  const textW = ctx.measureText(text).width;
  const padX = 5 * hRatio;
  const padY = 2.5 * vRatio;
  const boxW = textW + padX * 2;
  const boxH = fontSize + padY * 2;

  const midX = (sessionStartX + sessionEndX) / 2;
  const boxX = Math.round(midX - boxW / 2);
  if (boxX + boxW < 0 || boxX > bitmapWidth) {
    ctx.restore();
    return;
  }
  const boxY = Math.round(yCenter - boxH / 2);

  ctx.fillStyle = color;
  ctx.fillRect(boxX, boxY, boxW, boxH);

  ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
  ctx.lineWidth = 1 * hRatio;
  ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxW - 1, boxH - 1);

  ctx.fillStyle = getContrastText(color);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, boxX + boxW / 2, boxY + boxH / 2);
  ctx.restore();
}

function getStepDecimals(step: number): number {
  if (step >= 1 || step <= 0) return 0;
  const str = step.toString();
  if (str.includes("e-")) {
    return Number(str.split("e-")[1]) || 0;
  }
  const dotIdx = str.indexOf(".");
  return dotIdx >= 0 ? str.length - dotIdx - 1 : 0;
}

function buildMergedCells(
  levels: Map<number, FootprintCell>,
  baseTick: number,
  stepSize: number,
  imbalanceRatio: number,
  isSyntheticOrPartial: boolean,
): FootprintCell[] {
  const decimals = getStepDecimals(stepSize);
  const grouped = new Map<number, FootprintCell>();

  for (const cell of levels.values()) {
    const rawBin =
      Math.floor((cell.price + baseTick * 0.0001) / stepSize) * stepSize;
    const bin = Number(rawBin.toFixed(decimals));

    let target = grouped.get(bin);
    if (!target) {
      target = {
        price: bin,
        buyVol: 0,
        sellVol: 0,
        delta: 0,
        buyImbalance: false,
        sellImbalance: false,
      };
      grouped.set(bin, target);
    }

    target.buyVol += cell.buyVol;
    target.sellVol += cell.sellVol;
    target.delta = target.buyVol - target.sellVol;
  }

  const sorted = Array.from(grouped.values()).sort((a, b) => a.price - b.price);

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    const below = sorted[i - 1];
    if (Math.abs(curr.price - below.price - stepSize) <= stepSize * 0.15) {
      if (
        curr.buyVol > 0 &&
        ((below.sellVol > 0 && curr.buyVol >= below.sellVol * imbalanceRatio) ||
          (!isSyntheticOrPartial && below.sellVol === 0))
      ) {
        curr.buyImbalance = true;
      }
      if (
        below.sellVol > 0 &&
        ((curr.buyVol > 0 && below.sellVol >= curr.buyVol * imbalanceRatio) ||
          (!isSyntheticOrPartial && curr.buyVol === 0))
      ) {
        below.sellImbalance = true;
      }
    }
  }

  return sorted;
}

function detectStackedImbalances(
  cells: FootprintCell[],
  stepSize: number,
  minStackCount: number,
): Array<{ lowPrice: number; highPrice: number; side: "buy" | "sell" }> {
  const zones: Array<{
    lowPrice: number;
    highPrice: number;
    side: "buy" | "sell";
  }> = [];
  if (cells.length < minStackCount) return zones;

  let runStart = -1;
  let runLen = 0;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const isContiguous =
      i > 0 &&
      Math.abs(c.price - cells[i - 1].price - stepSize) <= stepSize * 0.2;
    if (c.buyImbalance) {
      if (runLen === 0 || !isContiguous) {
        if (runLen >= minStackCount) {
          zones.push({
            lowPrice: cells[runStart].price,
            highPrice: cells[i - 1].price + stepSize,
            side: "buy",
          });
        }
        runStart = i;
        runLen = 1;
      } else {
        runLen += 1;
      }
    } else {
      if (runLen >= minStackCount) {
        zones.push({
          lowPrice: cells[runStart].price,
          highPrice: cells[i - 1].price + stepSize,
          side: "buy",
        });
      }
      runStart = -1;
      runLen = 0;
    }
  }
  if (runLen >= minStackCount && runStart >= 0) {
    zones.push({
      lowPrice: cells[runStart].price,
      highPrice: cells[cells.length - 1].price + stepSize,
      side: "buy",
    });
  }

  runStart = -1;
  runLen = 0;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const isContiguous =
      i > 0 &&
      Math.abs(c.price - cells[i - 1].price - stepSize) <= stepSize * 0.2;
    if (c.sellImbalance) {
      if (runLen === 0 || !isContiguous) {
        if (runLen >= minStackCount) {
          zones.push({
            lowPrice: cells[runStart].price,
            highPrice: cells[i - 1].price + stepSize,
            side: "sell",
          });
        }
        runStart = i;
        runLen = 1;
      } else {
        runLen += 1;
      }
    } else {
      if (runLen >= minStackCount) {
        zones.push({
          lowPrice: cells[runStart].price,
          highPrice: cells[i - 1].price + stepSize,
          side: "sell",
        });
      }
      runStart = -1;
      runLen = 0;
    }
  }
  if (runLen >= minStackCount && runStart >= 0) {
    zones.push({
      lowPrice: cells[runStart].price,
      highPrice: cells[cells.length - 1].price + stepSize,
      side: "sell",
    });
  }

  return zones;
}

function buildVolumeProfileSessions(
  symbol: PairSymbol,
  candles: FootprintCandle[],
  vp: VolumeProfileSettings,
  stepSize: number,
  dataRevision: number,
): VpSession[] {
  if (candles.length === 0) return [];

  const vpRevision = getVpDataRevision(symbol);
  const firstC = candles[0];
  const lastC = candles[candles.length - 1];
  const sensitivity = vp.nodeSensitivity ?? 50;
  const cacheKey = `${symbol}_${vp.period}_${stepSize}_${vp.valueAreaPct}_${sensitivity}`;
  const sig = `${vpRevision}|${dataRevision}|${candles.length}|${firstC.time}|${lastC.time}|${lastC.close}`;

  const cached = vpSessionCache.get(cacheKey);
  if (cached && cached.sig === sig) {
    return cached.sessions;
  }

  const barIntervalSec =
    candles.length > 1 ? Math.max(60, candles[1].time - candles[0].time) : 60;
  const decimals = stepSize < 1 ? Math.ceil(-Math.log10(stepSize) - 1e-9) : 0;

  const rawSessions: Array<{
    key: string;
    startIdx: number;
    endIdx: number;
  }> = [];

  for (let i = 0; i < candles.length; i++) {
    const key = getSessionKey(candles[i].time, vp.period);
    const current = rawSessions[rawSessions.length - 1];
    if (!current || current.key !== key) {
      rawSessions.push({
        key,
        startIdx: i,
        endIdx: i,
      });
    } else {
      current.endIdx = i;
    }
  }

  const sessions: VpSession[] = rawSessions.map((sess, sIdx) => {
    const isActiveSession = sIdx === rawSessions.length - 1;
    const sessStartSec = getSessionStartSec(
      candles[sess.startIdx].time,
      vp.period,
    );
    const sessStartMs = sessStartSec * 1000;
    const candleSpanEndMs =
      (candles[sess.endIdx].time + barIntervalSec) * 1000 - 1;
    const sessEndMs = isActiveSession
      ? Math.max(Date.now(), candleSpanEndMs)
      : candleSpanEndMs;

    const independent = getIndependentVpBins(
      symbol,
      sessStartMs,
      sessEndMs,
      stepSize,
    );

    const bins: VpBin[] = independent.bins.map((b) => ({
      price: b.price,
      buyVol: b.buyVol,
      sellVol: b.sellVol,
      totalVol: b.totalVol,
      delta: b.delta,
      isSynthetic: b.isSynthetic,
    }));

    let pocIdx = 0;
    let maxTotalVol = 0;
    let maxSideVol = 0;
    let maxAbsDelta = 0;
    let sessionTotalVol = 0;

    for (let i = 0; i < bins.length; i++) {
      const b = bins[i];
      sessionTotalVol += b.totalVol;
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
      sessionTotalVol * (Math.max(10, Math.min(95, vp.valueAreaPct)) / 100);

    let lowIdx = pocIdx;
    let highIdx = pocIdx;
    let accumVol = bins[pocIdx]?.totalVol ?? 0;

    while (
      accumVol < targetVaVol &&
      (lowIdx > 0 || highIdx < bins.length - 1)
    ) {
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
    const vwapPrice = calculateSessionVwap(bins);
    const { hvns, lvns } = detectVolumeNodes(bins, { sensitivity });

    return {
      key: sess.key,
      startIdx: sess.startIdx,
      endIdx: sess.endIdx,
      bins,
      pocPrice,
      vahBinPrice,
      vahPrice,
      valPrice,
      vwapPrice,
      hvns,
      lvns,
      maxTotalVol,
      maxSideVol,
      maxAbsDelta,
      isActiveSession,
    };
  });

  if (vpSessionCache.size > 16) {
    const firstKey = vpSessionCache.keys().next().value;
    if (firstKey !== undefined) vpSessionCache.delete(firstKey);
  }
  vpSessionCache.set(cacheKey, { sig, sessions });

  return sessions;
}

class FootprintPaneRenderer implements IPrimitivePaneRenderer {
  private chart: IChartApi;
  private series: ISeriesApi<SeriesType>;
  private getAggregator: () => CandleAggregator;
  private getOptions: () => FootprintOverlayOptions;
  private getDepth: () => OrderBookSnapshot | null;
  private getHoverPoint: () => { x: number; y: number } | null;

  constructor(
    chart: IChartApi,
    series: ISeriesApi<SeriesType>,
    getAggregator: () => CandleAggregator,
    getOptions: () => FootprintOverlayOptions,
    getDepth: () => OrderBookSnapshot | null,
    getHoverPoint: () => { x: number; y: number } | null,
  ) {
    this.chart = chart;
    this.series = series;
    this.getAggregator = getAggregator;
    this.getOptions = getOptions;
    this.getDepth = getDepth;
    this.getHoverPoint = getHoverPoint;
  }

  public draw(target: CanvasTarget): void {
    const opts = this.getOptions();
    const {
      symbol = "XAUUSDT",
      theme,
      footprints,
      footprintTables,
      bigTradesList,
      volumeProfiles,
      vwaps,
      absorptions = [],
      deltaExhaustions = [],
      liquidations = [],
    } = opts;
    const aggregator = this.getAggregator();
    const candles = aggregator.getCandles();
    if (candles.length === 0) return;

    const dataRevision = aggregator.getDataRevision();
    const timeScale = this.chart.timeScale();
    const visibleRange = timeScale.getVisibleLogicalRange();
    if (!visibleRange) return;

    const barSpacing = timeScale.options().barSpacing;
    const latestCandle = candles[candles.length - 1];

    const startIdx = Math.max(0, Math.floor(visibleRange.from) - 1);
    const endIdx = Math.min(candles.length - 1, Math.ceil(visibleRange.to) + 1);
    const hoverCss = this.getHoverPoint();

    target.useBitmapCoordinateSpace(
      ({
        context: ctx,
        bitmapSize,
        horizontalPixelRatio: hRatio,
        verticalPixelRatio: vRatio,
      }) => {
        ctx.save();

        // 0. RENDER WALL-ONLY LIQUIDITY HEATMAP
        const heatmapConfigs = opts.liquidityHeatmaps ?? [];
        const wallTracks = opts.liquidityWallTracks ?? [];
        if (
          heatmapConfigs.length > 0 &&
          wallTracks.length > 0 &&
          candles.length > 0
        ) {
          const hmCfg = heatmapConfigs[0];
          const minOp = Math.max(
            0.05,
            Math.min(0.95, (hmCfg.minOpacity ?? 20) / 100),
          );
          const maxOp = Math.max(
            minOp,
            Math.min(1, (hmCfg.maxOpacity ?? 85) / 100),
          );
          const isAsciiHm = Boolean(hmCfg.asciiRender ?? theme.asciiCandles);
          const useDitherHm = hmCfg.asciiDither ?? true;

          let minPeakUsd = Number.POSITIVE_INFINITY;
          let maxPeakUsd = 0;
          for (const tr of wallTracks) {
            if (tr.peakUsd < minPeakUsd) minPeakUsd = tr.peakUsd;
            if (tr.peakUsd > maxPeakUsd) maxPeakUsd = tr.peakUsd;
          }
          if (!Number.isFinite(minPeakUsd)) minPeakUsd = 0;

          const latestCandleTime = candles[candles.length - 1].time;
          const tfSecEstimate =
            candles.length >= 2
              ? Math.max(
                  1,
                  candles[candles.length - 1].time -
                    candles[candles.length - 2].time,
                )
              : 60;
          const maxPulledAgeSec =
            Math.max(1, hmCfg.pulledFadeBars ?? 6) * tfSecEstimate;

          const formatWallUsd = (usd: number): string => {
            if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(2)}M`;
            if (usd >= 1_000) return `$${Math.round(usd / 1_000)}K`;
            return `$${Math.round(usd)}`;
          };

          for (const track of wallTracks) {
            if (
              !track.isActive &&
              track.isPulled &&
              track.pulledTime !== undefined &&
              latestCandleTime - track.pulledTime > maxPulledAgeSec
            ) {
              continue;
            }

            const startCoord = timeScale.timeToCoordinate(
              track.startTime as Time,
            );
            let xStart: number;
            if (startCoord !== null) {
              xStart = startCoord * hRatio;
            } else if (track.startTime < candles[0].time) {
              xStart = 0;
            } else {
              continue;
            }

            let xEnd: number;
            if (track.isActive) {
              xEnd = bitmapSize.width;
            } else {
              const endCoord = timeScale.timeToCoordinate(
                track.endTime as Time,
              );
              if (endCoord === null) continue;
              xEnd = endCoord * hRatio + barSpacing * hRatio * 0.5;
            }

            if (xEnd <= Math.max(0, xStart)) continue;
            const clampedStart = Math.max(0, xStart);
            const stripW = xEnd - clampedStart;
            if (stripW < 1) continue;

            const yTopC = this.series.priceToCoordinate(track.priceHigh);
            const yBotC = this.series.priceToCoordinate(track.priceLow);
            if (yTopC === null || yBotC === null) continue;

            const rawTop = Math.min(yTopC, yBotC) * vRatio;
            const rawBot = Math.max(yTopC, yBotC) * vRatio;
            const midY = (rawTop + rawBot) * 0.5;
            const stripH = Math.max(
              2.5 * vRatio,
              Math.min(7 * vRatio, rawBot - rawTop),
            );
            const stripTop = midY - stripH * 0.5;

            const baseColor =
              track.side === "bid"
                ? hmCfg.bidColor || theme.uiBidColor || "#10b981"
                : hmCfg.askColor || theme.uiAskColor || "#f43f5e";

            const strength =
              maxPeakUsd > minPeakUsd
                ? Math.max(
                    0,
                    Math.min(
                      1,
                      (track.peakUsd - minPeakUsd) / (maxPeakUsd - minPeakUsd),
                    ),
                  )
                : 0.65;
            const alpha =
              (minOp + strength * (maxOp - minOp)) * (track.isActive ? 1 : 0.5);

            if (isAsciiHm) {
              const binSpan = Math.max(1e-8, track.priceHigh - track.priceLow);
              drawDotMatrixHorizontalBar(
                ctx,
                clampedStart,
                stripTop,
                stripW,
                stripH,
                hRatio,
                vRatio,
                hexToRgba(baseColor, Math.min(0.95, alpha * 1.15)),
                false,
                resolveCanvasDither(
                  {
                    density: Math.max(0.3, Math.min(1, 0.35 + strength * 0.65)),
                    fade: track.isActive ? "none" : "left-to-right",
                    minDensity: 0.1,
                    maxDensity: 1,
                    curve: 1.15,
                    matrixSize: 8,
                    phaseY: Math.round(track.midPrice / binSpan),
                  },
                  useDitherHm,
                  theme.asciiDitherMode ?? "bayer8",
                  theme.asciiDitherDensity ?? 100,
                ),
              );
            } else {
              ctx.fillStyle = hexToRgba(baseColor, alpha);
              ctx.fillRect(clampedStart, stripTop, stripW, stripH);

              if (track.isActive) {
                ctx.strokeStyle = hexToRgba(
                  baseColor,
                  Math.min(0.9, alpha * 1.35),
                );
                ctx.lineWidth = 0.75 * vRatio;
                ctx.beginPath();
                ctx.moveTo(clampedStart, stripTop);
                ctx.lineTo(xEnd, stripTop);
                ctx.stroke();
              }
            }

            // Penanda Pulled Liquidity (wall ditarik sebelum tersentuh harga)
            if (
              !track.isActive &&
              track.isPulled &&
              (hmCfg.showPulledMarkers ?? true)
            ) {
              const markerR = 3.2 * hRatio;
              const tailW = Math.min(
                bitmapSize.width - xEnd,
                barSpacing * hRatio * 2,
              );

              ctx.save();
              ctx.strokeStyle = hexToRgba(
                baseColor,
                Math.min(0.92, alpha * 1.55),
              );
              ctx.lineWidth = 1.1 * vRatio;

              if (tailW > 2) {
                ctx.setLineDash([2 * hRatio, 2.5 * hRatio]);
                ctx.beginPath();
                ctx.moveTo(xEnd, midY);
                ctx.lineTo(xEnd + tailW, midY);
                ctx.stroke();
                ctx.setLineDash([]);
              }

              ctx.beginPath();
              ctx.moveTo(xEnd - markerR, midY - markerR);
              ctx.lineTo(xEnd + markerR, midY + markerR);
              ctx.moveTo(xEnd + markerR, midY - markerR);
              ctx.lineTo(xEnd - markerR, midY + markerR);
              ctx.stroke();
              ctx.restore();
            }

            // Tag nominal USD untuk wall yang masih aktif di sisi kanan
            if (track.isActive && (hmCfg.showLabels ?? true)) {
              const usdVal =
                track.currentUsd > 0 ? track.currentUsd : track.peakUsd;
              const tagText = formatWallUsd(usdVal);
              const fontSize = Math.round(9.5 * vRatio);
              ctx.save();
              ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
              const textW = ctx.measureText(tagText).width;
              const padX = 4 * hRatio;
              const boxH = fontSize + 4 * vRatio;
              const boxW = textW + padX * 2;
              const boxX = bitmapSize.width - boxW - 4 * hRatio;
              const boxY = midY - boxH * 0.5;

              if (boxX > clampedStart + 8 * hRatio) {
                ctx.fillStyle = hexToRgba(theme.background, 0.86);
                ctx.fillRect(boxX, boxY, boxW, boxH);
                ctx.strokeStyle = hexToRgba(baseColor, 0.55);
                ctx.lineWidth = 0.75 * vRatio;
                ctx.strokeRect(boxX, boxY, boxW, boxH);

                ctx.fillStyle = baseColor;
                ctx.textBaseline = "middle";
                ctx.textAlign = "left";
                ctx.fillText(tagText, boxX + padX, midY);
              }
              ctx.restore();
            }
          }
        }

        // =========================================================================
        // 1. RENDER AUTO VOLUME PROFILE (FIXED TICKS PER ROW — NO ZOOM RE-BINNING)
        // =========================================================================
        for (const vp of volumeProfiles) {
          const effectiveStep = resolveVpStepSize(symbol, vp);

          const sessions = buildVolumeProfileSessions(
            symbol,
            candles,
            vp,
            effectiveStep,
            dataRevision,
          );
          const fillAlpha = Math.max(0.08, Math.min(0.95, vp.opacity / 100));
          const inVaAlpha = Math.min(0.95, fillAlpha + 0.14);
          const outVaAlpha = Math.max(
            0.04,
            Math.min(0.95, (vp.outsideVaOpacity ?? 24) / 100),
          );
          const colorMode = vp.colorMode ?? "buy_sell";

          for (const sess of sessions) {
            if (sess.bins.length === 0) continue;

            const isVisibleInViewport =
              sess.endIdx >= startIdx && sess.startIdx <= endIdx;
            if (
              !isVisibleInViewport &&
              ((!vp.extendNakedPoc && !vp.extendNakedVwap) ||
                sess.isActiveSession)
            ) {
              continue;
            }

            const startTime = candles[sess.startIdx].time as Time;
            const endTime = candles[sess.endIdx].time as Time;
            const rawStartX = timeScale.timeToCoordinate(startTime);
            const rawEndX = timeScale.timeToCoordinate(endTime);

            const halfBarPx = (barSpacing * hRatio) / 2;
            const xStart =
              rawStartX !== null
                ? rawStartX * hRatio - halfBarPx
                : sess.startIdx < startIdx
                  ? -halfBarPx
                  : bitmapSize.width + halfBarPx;
            const xEnd =
              rawEndX !== null
                ? rawEndX * hRatio + halfBarPx
                : sess.endIdx > endIdx
                  ? bitmapSize.width + halfBarPx
                  : -halfBarPx;

            const sessionSpanPx = Math.max(
              24 * hRatio,
              Math.abs(xEnd - xStart),
            );
            const maxProfileW = Math.min(
              bitmapSize.width * 0.55,
              Math.max(
                28 * hRatio,
                sessionSpanPx * (Math.max(15, Math.min(85, vp.widthPct)) / 100),
              ),
            );

            const isActiveRightAnchored =
              sess.isActiveSession && Boolean(vp.anchorActiveRight);
            const isRightAligned =
              isActiveRightAnchored || vp.align === "right";
            const rightAnchorX = isActiveRightAnchored
              ? bitmapSize.width
              : xEnd;
            const leftAnchorX = xStart;

            const deltaMaxW = Math.max(18 * hRatio, maxProfileW * 0.45);
            const volMaxW = Math.max(18 * hRatio, maxProfileW * 0.55);

            if (isVisibleInViewport && xEnd > 0 && xStart < bitmapSize.width) {
              if (xStart >= 0 && xStart <= bitmapSize.width) {
                ctx.save();
                ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
                ctx.lineWidth = 1 * hRatio;
                ctx.setLineDash([3 * vRatio, 3 * vRatio]);
                ctx.beginPath();
                ctx.moveTo(xStart, 0);
                ctx.lineTo(xStart, bitmapSize.height);
                ctx.stroke();
                ctx.restore();
              }

              const mirrorAxisX = isRightAligned
                ? rightAnchorX - deltaMaxW
                : leftAnchorX;

              if (
                vp.displayMode === "volume_delta_side" ||
                vp.displayMode === "bid_ask"
              ) {
                const topBin = sess.bins[sess.bins.length - 1];
                const botBin = sess.bins[0];
                const yAxisTop = this.series.priceToCoordinate(
                  topBin.price + effectiveStep,
                );
                const yAxisBot = this.series.priceToCoordinate(botBin.price);
                if (yAxisTop !== null && yAxisBot !== null) {
                  const axX =
                    vp.displayMode === "bid_ask"
                      ? isRightAligned
                        ? rightAnchorX - maxProfileW / 2
                        : leftAnchorX + maxProfileW / 2
                      : mirrorAxisX;
                  ctx.save();
                  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
                  ctx.lineWidth = 1 * hRatio;
                  ctx.beginPath();
                  ctx.moveTo(axX, Math.min(yAxisTop, yAxisBot) * vRatio);
                  ctx.lineTo(axX, Math.max(yAxisTop, yAxisBot) * vRatio);
                  ctx.stroke();
                  ctx.restore();
                }
              }

              const hvnSet = vp.showHvn
                ? new Set(sess.hvns.map((n) => n.price))
                : null;
              const lvnSet = vp.showLvn
                ? new Set(sess.lvns.map((n) => n.price))
                : null;

              const drawNodeBarHighlight = (
                bx: number,
                by: number,
                bw: number,
                bh: number,
                nodeColor: string,
              ) => {
                if (bw <= 0 || bh <= 0) return;
                ctx.save();
                ctx.fillStyle = hexToRgba(nodeColor, 0.32);
                ctx.fillRect(bx, by, bw, bh);
                ctx.strokeStyle = hexToRgba(nodeColor, 0.95);
                ctx.lineWidth = 1 * hRatio;
                ctx.strokeRect(
                  bx + 0.5 * hRatio,
                  by + 0.5 * vRatio,
                  Math.max(1, bw - 1 * hRatio),
                  Math.max(1, bh - 1 * vRatio),
                );
                ctx.restore();
              };

              for (const bin of sess.bins) {
                const yTopCoord = this.series.priceToCoordinate(
                  bin.price + effectiveStep,
                );
                const yBotCoord = this.series.priceToCoordinate(bin.price);
                if (yTopCoord === null || yBotCoord === null) continue;

                const yTop = Math.min(yTopCoord, yBotCoord) * vRatio;
                const rawH = Math.abs(yBotCoord - yTopCoord) * vRatio;
                const rowH = Math.max(1.2, rawH - 0.25 * vRatio);

                const inVa =
                  bin.price >= sess.valPrice && bin.price <= sess.vahBinPrice;
                const baseRowAlpha = inVa ? inVaAlpha : outVaAlpha;
                const deltaIntensity =
                  sess.maxAbsDelta > 0
                    ? Math.min(1, Math.abs(bin.delta) / sess.maxAbsDelta)
                    : 0;
                const netDeltaAlpha = Math.max(
                  0.12,
                  baseRowAlpha * (0.35 + 0.65 * Math.pow(deltaIntensity, 0.68)),
                );
                const isHvn = Boolean(hvnSet?.has(bin.price));
                const isLvn = Boolean(lvnSet?.has(bin.price));
                const nodeColor = isHvn
                  ? (vp.hvnColor ?? "#22c55e")
                  : isLvn
                    ? (vp.lvnColor ?? "#ef4444")
                    : null;

                const isAsciiVp = Boolean(vp.asciiRender);
                const rowPhaseY = Math.round(yTop / Math.max(1, rowH));
                const dotStepX = Math.max(3, Math.round(4 * hRatio));
                const volNorm =
                  sess.maxTotalVol > 0
                    ? Math.min(1, bin.totalVol / sess.maxTotalVol)
                    : 0;
                const isCoreNode = isHvn || volNorm >= 0.85;
                const vpDensity = isCoreNode
                  ? 1
                  : inVa
                    ? 0.78 + 0.22 * volNorm
                    : isLvn
                      ? 0.36 + 0.2 * volNorm
                      : 0.44 + 0.26 * volNorm;
                const vpMinDensity = isCoreNode
                  ? 0.22
                  : inVa
                    ? 0.12
                    : isLvn
                      ? 0.03
                      : 0.04;
                const vpCurve = isCoreNode
                  ? 1.35
                  : inVa
                    ? 1.15
                    : isLvn
                      ? 0.9
                      : 1.0;

                const buildVpDither = (
                  growLeft: boolean,
                  densityOverride = vpDensity,
                  phaseX = 0,
                  minD = vpMinDensity,
                  maxD = 1,
                ): DotMatrixDitherOptions =>
                  resolveCanvasDither(
                    {
                      density: densityOverride,
                      fade: growLeft ? "right-to-left" : "left-to-right",
                      minDensity: minD,
                      maxDensity: maxD,
                      curve: vpCurve,
                      matrixSize: 8,
                      phaseX,
                      phaseY: rowPhaseY,
                    },
                    vp.asciiDither ?? true,
                    theme.asciiDitherMode ?? "bayer8",
                    theme.asciiDitherDensity ?? 100,
                  );

                if (vp.displayMode === "volume") {
                  const ratio =
                    sess.maxTotalVol > 0 ? bin.totalVol / sess.maxTotalVol : 0;
                  const barW = Math.max(2 * hRatio, maxProfileW * ratio);
                  const barX = isRightAligned
                    ? rightAnchorX - barW
                    : leftAnchorX;

                  if (colorMode === "net_delta" && !bin.isSynthetic) {
                    const col = hexToRgba(
                      bin.delta >= 0 ? vp.buyColor : vp.sellColor,
                      netDeltaAlpha,
                    );
                    if (isAsciiVp) {
                      drawDotMatrixHorizontalBar(
                        ctx,
                        barX,
                        yTop,
                        barW,
                        rowH,
                        hRatio,
                        vRatio,
                        col,
                        isRightAligned,
                        buildVpDither(isRightAligned),
                      );
                    } else {
                      ctx.fillStyle = col;
                      ctx.fillRect(barX, yTop, barW, rowH);
                    }
                  } else if ((vp.splitUpDown ?? true) && bin.totalVol > 0) {
                    const upRatio = bin.buyVol / bin.totalVol;
                    const upW = barW * upRatio;
                    const downW = Math.max(0, barW - upW);
                    const upCol = inVa
                      ? (vp.vaUpColor ?? vp.upVolumeColor ?? "#00e676")
                      : (vp.upVolumeColor ?? "#26a69a");
                    const downCol = inVa
                      ? (vp.vaDownColor ?? vp.downVolumeColor ?? "#ff5252")
                      : (vp.downVolumeColor ?? "#ef5350");

                    const innerRatio = barW > 0 ? upW / barW : 0;
                    const splitDensity =
                      vpMinDensity +
                      (1 - vpMinDensity) *
                        Math.pow(Math.max(0, 1 - innerRatio), vpCurve);

                    if (isRightAligned) {
                      if (downW > 0) {
                        const c = hexToRgba(downCol, baseRowAlpha);
                        if (isAsciiVp) {
                          drawDotMatrixHorizontalBar(
                            ctx,
                            barX,
                            yTop,
                            downW,
                            rowH,
                            hRatio,
                            vRatio,
                            c,
                            true,
                            buildVpDither(
                              true,
                              vpDensity,
                              Math.round(upW / dotStepX),
                              vpMinDensity,
                              splitDensity,
                            ),
                          );
                        } else {
                          ctx.fillStyle = c;
                          ctx.fillRect(barX, yTop, downW, rowH);
                        }
                      }
                      if (upW > 0) {
                        const c = hexToRgba(upCol, baseRowAlpha);
                        if (isAsciiVp) {
                          drawDotMatrixHorizontalBar(
                            ctx,
                            barX + downW,
                            yTop,
                            upW,
                            rowH,
                            hRatio,
                            vRatio,
                            c,
                            true,
                            buildVpDither(true, vpDensity, 0, splitDensity, 1),
                          );
                        } else {
                          ctx.fillStyle = c;
                          ctx.fillRect(barX + downW, yTop, upW, rowH);
                        }
                      }
                    } else {
                      if (upW > 0) {
                        const c = hexToRgba(upCol, baseRowAlpha);
                        if (isAsciiVp) {
                          drawDotMatrixHorizontalBar(
                            ctx,
                            barX,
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
                          ctx.fillRect(barX, yTop, upW, rowH);
                        }
                      }
                      if (downW > 0) {
                        const c = hexToRgba(downCol, baseRowAlpha);
                        if (isAsciiVp) {
                          drawDotMatrixHorizontalBar(
                            ctx,
                            barX + upW,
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
                          ctx.fillRect(barX + upW, yTop, downW, rowH);
                        }
                      }
                    }
                  } else {
                    const c = hexToRgba(
                      inVa ? vp.vaVolumeColor : vp.volumeColor,
                      baseRowAlpha,
                    );
                    if (isAsciiVp) {
                      drawDotMatrixHorizontalBar(
                        ctx,
                        barX,
                        yTop,
                        barW,
                        rowH,
                        hRatio,
                        vRatio,
                        c,
                        isRightAligned,
                        buildVpDither(isRightAligned),
                      );
                    } else {
                      ctx.fillStyle = c;
                      ctx.fillRect(barX, yTop, barW, rowH);
                    }
                  }

                  if (nodeColor) {
                    drawNodeBarHighlight(barX, yTop, barW, rowH, nodeColor);
                  }
                } else if (vp.displayMode === "delta") {
                  if (bin.isSynthetic) continue;
                  const deltaRatio =
                    sess.maxAbsDelta > 0
                      ? Math.abs(bin.delta) / sess.maxAbsDelta
                      : 0;
                  const imbPct =
                    bin.totalVol > 0 ? Math.abs(bin.delta) / bin.totalVol : 0;

                  if (deltaRatio >= 0.015 && imbPct >= 0.03) {
                    const curvedRatio = Math.pow(deltaRatio, 0.68);
                    const barW = Math.max(
                      2 * hRatio,
                      maxProfileW * curvedRatio,
                    );
                    const barX = isRightAligned
                      ? rightAnchorX - barW
                      : leftAnchorX;
                    const c = hexToRgba(
                      bin.delta >= 0 ? vp.buyColor : vp.sellColor,
                      baseRowAlpha,
                    );
                    if (isAsciiVp) {
                      drawDotMatrixHorizontalBar(
                        ctx,
                        barX,
                        yTop,
                        barW,
                        rowH,
                        hRatio,
                        vRatio,
                        c,
                        isRightAligned,
                        buildVpDither(
                          isRightAligned,
                          0.52 + 0.48 * curvedRatio,
                        ),
                      );
                    } else {
                      ctx.fillStyle = c;
                      ctx.fillRect(barX, yTop, barW, rowH);
                    }
                    if (nodeColor) {
                      drawNodeBarHighlight(barX, yTop, barW, rowH, nodeColor);
                    }
                  }
                } else if (vp.displayMode === "bid_ask") {
                  const halfW = maxProfileW / 2;
                  const axisX = isRightAligned
                    ? rightAnchorX - halfW
                    : leftAnchorX + halfW;
                  const sellRatio =
                    sess.maxSideVol > 0 ? bin.sellVol / sess.maxSideVol : 0;
                  const buyRatio =
                    sess.maxSideVol > 0 ? bin.buyVol / sess.maxSideVol : 0;

                  const sellW =
                    bin.sellVol > 0
                      ? Math.max(1.5 * hRatio, (halfW - 1 * hRatio) * sellRatio)
                      : 0;
                  const buyW =
                    bin.buyVol > 0
                      ? Math.max(1.5 * hRatio, (halfW - 1 * hRatio) * buyRatio)
                      : 0;

                  if (sellW > 0) {
                    const c = hexToRgba(vp.sellColor, baseRowAlpha);
                    if (isAsciiVp) {
                      drawDotMatrixHorizontalBar(
                        ctx,
                        axisX - sellW,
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
                      ctx.fillRect(axisX - sellW, yTop, sellW, rowH);
                    }
                  }
                  if (buyW > 0) {
                    const c = hexToRgba(vp.buyColor, baseRowAlpha);
                    if (isAsciiVp) {
                      drawDotMatrixHorizontalBar(
                        ctx,
                        axisX + 0.5 * hRatio,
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
                      ctx.fillRect(axisX + 0.5 * hRatio, yTop, buyW, rowH);
                    }
                  }
                  if (nodeColor && (sellW > 0 || buyW > 0)) {
                    drawNodeBarHighlight(
                      axisX - sellW,
                      yTop,
                      sellW + (buyW > 0 ? 0.5 * hRatio + buyW : 0),
                      rowH,
                      nodeColor,
                    );
                  }
                } else {
                  if (!bin.isSynthetic) {
                    const deltaRatio =
                      sess.maxAbsDelta > 0
                        ? Math.abs(bin.delta) / sess.maxAbsDelta
                        : 0;
                    const imbPct =
                      bin.totalVol > 0 ? Math.abs(bin.delta) / bin.totalVol : 0;

                    if (deltaRatio >= 0.015 && imbPct >= 0.03) {
                      const curvedRatio = Math.pow(deltaRatio, 0.68);
                      const deltaW = Math.max(
                        2 * hRatio,
                        deltaMaxW * curvedRatio,
                      );
                      const deltaCol = hexToRgba(
                        bin.delta >= 0 ? vp.buyColor : vp.sellColor,
                        baseRowAlpha,
                      );
                      const deltaX = isRightAligned
                        ? mirrorAxisX + 0.5 * hRatio
                        : mirrorAxisX - deltaW;
                      if (isAsciiVp) {
                        drawDotMatrixHorizontalBar(
                          ctx,
                          deltaX,
                          yTop,
                          deltaW,
                          rowH,
                          hRatio,
                          vRatio,
                          deltaCol,
                          !isRightAligned,
                          buildVpDither(
                            !isRightAligned,
                            0.52 + 0.48 * curvedRatio,
                          ),
                        );
                      } else {
                        ctx.fillStyle = deltaCol;
                        ctx.fillRect(deltaX, yTop, deltaW, rowH);
                      }
                    }
                  }

                  const volRatio =
                    sess.maxTotalVol > 0 ? bin.totalVol / sess.maxTotalVol : 0;
                  const volW = Math.max(1.5 * hRatio, volMaxW * volRatio);
                  const volX = isRightAligned
                    ? mirrorAxisX - volW
                    : mirrorAxisX + 0.5 * hRatio;
                  const volCol =
                    colorMode === "net_delta" && !bin.isSynthetic
                      ? hexToRgba(
                          bin.delta >= 0 ? vp.buyColor : vp.sellColor,
                          netDeltaAlpha,
                        )
                      : hexToRgba(
                          inVa ? vp.vaVolumeColor : vp.volumeColor,
                          baseRowAlpha,
                        );

                  if (isAsciiVp) {
                    drawDotMatrixHorizontalBar(
                      ctx,
                      volX,
                      yTop,
                      volW,
                      rowH,
                      hRatio,
                      vRatio,
                      volCol,
                      isRightAligned,
                      buildVpDither(isRightAligned),
                    );
                  } else {
                    ctx.fillStyle = volCol;
                    ctx.fillRect(volX, yTop, volW, rowH);
                  }

                  if (nodeColor) {
                    drawNodeBarHighlight(volX, yTop, volW, rowH, nodeColor);
                  }
                }
              }

              if (vp.showValueArea) {
                const yVahCoord = this.series.priceToCoordinate(sess.vahPrice);
                const yValCoord = this.series.priceToCoordinate(sess.valPrice);
                const lineStartX = Math.max(0, xStart);
                const lineEndX = sess.isActiveSession
                  ? bitmapSize.width
                  : Math.min(bitmapSize.width, xEnd);

                if (yVahCoord !== null && lineEndX > lineStartX) {
                  const yVah = Math.round(yVahCoord * vRatio) + 0.5;
                  ctx.save();
                  ctx.strokeStyle = hexToRgba(vp.vahColor, 0.85);
                  ctx.lineWidth = Math.max(1, vp.vahLineWidth ?? 1) * vRatio;
                  applyCanvasLineDash(ctx, vp.vahLineStyle ?? "dashed", hRatio);
                  ctx.beginPath();
                  ctx.moveTo(lineStartX, yVah);
                  ctx.lineTo(lineEndX, yVah);
                  ctx.stroke();
                  ctx.restore();

                  if (vp.showLabels && !sess.isActiveSession) {
                    drawVpCenterRectLabel(
                      ctx,
                      `VAH ${sess.vahPrice.toFixed(2)}`,
                      vp.vahColor,
                      xStart,
                      xEnd,
                      yVah,
                      bitmapSize.width,
                      hRatio,
                      vRatio,
                      false,
                    );
                  }
                }

                if (yValCoord !== null && lineEndX > lineStartX) {
                  const yVal = Math.round(yValCoord * vRatio) + 0.5;
                  ctx.save();
                  ctx.strokeStyle = hexToRgba(vp.valColor, 0.85);
                  ctx.lineWidth = Math.max(1, vp.valLineWidth ?? 1) * vRatio;
                  applyCanvasLineDash(ctx, vp.valLineStyle ?? "dashed", hRatio);
                  ctx.beginPath();
                  ctx.moveTo(lineStartX, yVal);
                  ctx.lineTo(lineEndX, yVal);
                  ctx.stroke();
                  ctx.restore();

                  if (vp.showLabels && !sess.isActiveSession) {
                    drawVpCenterRectLabel(
                      ctx,
                      `VAL ${sess.valPrice.toFixed(2)}`,
                      vp.valColor,
                      xStart,
                      xEnd,
                      yVal,
                      bitmapSize.width,
                      hRatio,
                      vRatio,
                      false,
                    );
                  }
                }
              }
            }

            const lineStartX = Math.max(0, xStart);

            if (vp.showPoc) {
              const yPocCoord = this.series.priceToCoordinate(
                sess.pocPrice + effectiveStep / 2,
              );
              if (yPocCoord !== null) {
                const yPoc = Math.round(yPocCoord * vRatio) + 0.5;
                let lineEndX = sess.isActiveSession
                  ? bitmapSize.width
                  : Math.min(bitmapSize.width, xEnd);
                let isNaked = false;

                if (vp.extendNakedPoc && !sess.isActiveSession) {
                  let touchedAtX: number | null = null;
                  for (let k = sess.endIdx + 1; k < candles.length; k++) {
                    const futureC = candles[k];
                    if (
                      futureC.low <= sess.pocPrice + effectiveStep &&
                      futureC.high >= sess.pocPrice
                    ) {
                      const fX = timeScale.timeToCoordinate(
                        futureC.time as Time,
                      );
                      touchedAtX = fX !== null ? fX * hRatio : bitmapSize.width;
                      break;
                    }
                  }
                  if (touchedAtX === null) {
                    lineEndX = bitmapSize.width;
                    isNaked = true;
                  } else {
                    lineEndX = Math.min(bitmapSize.width, touchedAtX);
                  }
                }

                if (lineEndX > lineStartX) {
                  ctx.save();
                  ctx.strokeStyle = vp.pocColor;
                  ctx.lineWidth = Math.max(1, vp.pocLineWidth ?? 2) * vRatio;
                  if (isNaked) {
                    ctx.setLineDash([5 * hRatio, 3 * hRatio]);
                  } else {
                    applyCanvasLineDash(
                      ctx,
                      vp.pocLineStyle ?? "solid",
                      hRatio,
                    );
                  }
                  ctx.beginPath();
                  ctx.moveTo(lineStartX, yPoc);
                  ctx.lineTo(lineEndX, yPoc);
                  ctx.stroke();
                  ctx.restore();

                  if (vp.showLabels && !sess.isActiveSession) {
                    const tag = isNaked
                      ? `nPOC ${sess.pocPrice.toFixed(2)}`
                      : `POC ${sess.pocPrice.toFixed(2)}`;
                    drawVpCenterRectLabel(
                      ctx,
                      tag,
                      vp.pocColor,
                      xStart,
                      xEnd,
                      yPoc,
                      bitmapSize.width,
                      hRatio,
                      vRatio,
                      true,
                    );
                  }
                }
              }
            }

            if (vp.showVwap && sess.vwapPrice > 0) {
              const yVwapCoord = this.series.priceToCoordinate(sess.vwapPrice);
              if (yVwapCoord !== null) {
                const yVwap = Math.round(yVwapCoord * vRatio) + 0.5;
                const histOnly = Boolean(vp.vwapHistogramOnly);

                let vwapStartX = lineStartX;
                let lineEndX = sess.isActiveSession
                  ? bitmapSize.width
                  : Math.min(bitmapSize.width, xEnd);
                let isNaked = false;

                if (histOnly) {
                  vwapStartX = Math.max(
                    0,
                    isRightAligned ? rightAnchorX - maxProfileW : xStart,
                  );
                  lineEndX = Math.min(
                    bitmapSize.width,
                    isRightAligned
                      ? rightAnchorX
                      : vp.displayMode === "volume_delta_side"
                        ? xStart + volMaxW
                        : xStart + maxProfileW,
                  );
                } else if (vp.extendNakedVwap && !sess.isActiveSession) {
                  const touchedIdx = findLevelTouchCandleIdx(
                    candles,
                    sess.endIdx + 1,
                    sess.vwapPrice - effectiveStep * 0.5,
                    sess.vwapPrice + effectiveStep * 0.5,
                  );
                  if (touchedIdx === null) {
                    lineEndX = bitmapSize.width;
                    isNaked = true;
                  } else {
                    const fX = timeScale.timeToCoordinate(
                      candles[touchedIdx].time as Time,
                    );
                    lineEndX = Math.min(
                      bitmapSize.width,
                      fX !== null ? fX * hRatio : bitmapSize.width,
                    );
                  }
                }

                if (lineEndX > vwapStartX) {
                  ctx.save();
                  ctx.strokeStyle = vp.vwapColor ?? "#a855f7";
                  ctx.lineWidth = Math.max(1, vp.vwapLineWidth ?? 2) * vRatio;
                  applyCanvasLineDash(
                    ctx,
                    isNaked ? "dashed" : (vp.vwapLineStyle ?? "solid"),
                    hRatio,
                  );
                  ctx.beginPath();
                  ctx.moveTo(vwapStartX, yVwap);
                  ctx.lineTo(lineEndX, yVwap);
                  ctx.stroke();
                  ctx.restore();

                  if (vp.showLabels && !histOnly && !sess.isActiveSession) {
                    drawVpCenterRectLabel(
                      ctx,
                      `VWAP ${sess.vwapPrice.toFixed(2)}`,
                      vp.vwapColor ?? "#a855f7",
                      xStart,
                      xEnd,
                      yVwap,
                      bitmapSize.width,
                      hRatio,
                      vRatio,
                      false,
                    );
                  }
                }
              }
            }
          }
        }

        // =========================================================================
        // 2. RENDER AUTO VWAP (DAILY / WEEKLY / MONTHLY + ±1σ / ±2σ BANDS)
        // =========================================================================
        for (const vwap of vwaps) {
          interface VwapPoint {
            x: number;
            yVwap: number;
            yU1: number;
            yL1: number;
            yU2: number;
            yL2: number;
            val: number;
          }

          interface VwapSessionGroup {
            points: VwapPoint[];
          }

          const sessionsGroups: VwapSessionGroup[] = [];
          let currentSessionKey = "";
          let currentGroup: VwapSessionGroup | null = null;
          let cumPV = 0;
          let cumV = 0;
          let cumP2V = 0;

          for (let i = 0; i < candles.length; i++) {
            const c = candles[i];
            const sKey = getSessionKey(c.time, vwap.period);
            if (sKey !== currentSessionKey) {
              if (currentGroup && currentGroup.points.length > 0) {
                sessionsGroups.push(currentGroup);
              }
              currentSessionKey = sKey;
              currentGroup = { points: [] };
              cumPV = 0;
              cumV = 0;
              cumP2V = 0;
            }

            const tp =
              vwap.source === "close"
                ? c.close
                : vwap.source === "ohlc4"
                  ? (c.open + c.high + c.low + c.close) / 4
                  : (c.high + c.low + c.close) / 3;
            const vol = Math.max(0.000001, c.volume);

            cumPV += tp * vol;
            cumV += vol;
            cumP2V += tp * tp * vol;

            const mean = cumPV / cumV;
            const variance = Math.max(0, cumP2V / cumV - mean * mean);
            const std = Math.sqrt(variance);

            if (currentGroup && i >= startIdx - 1 && i <= endIdx + 1) {
              const xCoord = timeScale.timeToCoordinate(c.time as Time);
              const yV = this.series.priceToCoordinate(mean);
              const yU1 = this.series.priceToCoordinate(mean + std);
              const yL1 = this.series.priceToCoordinate(mean - std);
              const yU2 = this.series.priceToCoordinate(mean + std * 2);
              const yL2 = this.series.priceToCoordinate(mean - std * 2);

              if (
                xCoord !== null &&
                yV !== null &&
                yU1 !== null &&
                yL1 !== null &&
                yU2 !== null &&
                yL2 !== null
              ) {
                currentGroup.points.push({
                  x: xCoord * hRatio,
                  yVwap: yV * vRatio,
                  yU1: yU1 * vRatio,
                  yL1: yL1 * vRatio,
                  yU2: yU2 * vRatio,
                  yL2: yL2 * vRatio,
                  val: mean,
                });
              }
            }
          }
          if (currentGroup && currentGroup.points.length > 0) {
            sessionsGroups.push(currentGroup);
          }

          for (let sIdx = 0; sIdx < sessionsGroups.length; sIdx++) {
            const grp = sessionsGroups[sIdx];
            const pts = grp.points;
            if (pts.length === 0) continue;

            if (vwap.showBandsFill && pts.length > 1) {
              if (vwap.showStd2) {
                ctx.save();
                ctx.fillStyle = hexToRgba(
                  vwap.std2Color,
                  (vwap.fillOpacity * 0.5) / 100,
                );
                ctx.beginPath();
                ctx.moveTo(pts[0].x, pts[0].yU2);
                for (let k = 1; k < pts.length; k++) {
                  ctx.lineTo(pts[k].x, pts[k].yU2);
                }
                for (let k = pts.length - 1; k >= 0; k--) {
                  ctx.lineTo(pts[k].x, pts[k].yL2);
                }
                ctx.closePath();
                ctx.fill();
                ctx.restore();
              }

              if (vwap.showStd1) {
                ctx.save();
                ctx.fillStyle = hexToRgba(
                  vwap.std1Color,
                  vwap.fillOpacity / 100,
                );
                ctx.beginPath();
                ctx.moveTo(pts[0].x, pts[0].yU1);
                for (let k = 1; k < pts.length; k++) {
                  ctx.lineTo(pts[k].x, pts[k].yU1);
                }
                for (let k = pts.length - 1; k >= 0; k--) {
                  ctx.lineTo(pts[k].x, pts[k].yL1);
                }
                ctx.closePath();
                ctx.fill();
                ctx.restore();
              }
            }

            if (vwap.showStd2 && pts.length > 1) {
              ctx.save();
              ctx.strokeStyle = hexToRgba(vwap.std2Color, 0.72);
              ctx.lineWidth = 1 * vRatio;
              ctx.setLineDash([4 * hRatio, 4 * hRatio]);
              ctx.beginPath();
              ctx.moveTo(pts[0].x, pts[0].yU2);
              for (let k = 1; k < pts.length; k++) {
                ctx.lineTo(pts[k].x, pts[k].yU2);
              }
              ctx.stroke();

              ctx.beginPath();
              ctx.moveTo(pts[0].x, pts[0].yL2);
              for (let k = 1; k < pts.length; k++) {
                ctx.lineTo(pts[k].x, pts[k].yL2);
              }
              ctx.stroke();
              ctx.restore();
            }

            if (vwap.showStd1 && pts.length > 1) {
              ctx.save();
              ctx.strokeStyle = hexToRgba(vwap.std1Color, 0.82);
              ctx.lineWidth = 1.1 * vRatio;
              ctx.setLineDash([3 * hRatio, 3 * hRatio]);
              ctx.beginPath();
              ctx.moveTo(pts[0].x, pts[0].yU1);
              for (let k = 1; k < pts.length; k++) {
                ctx.lineTo(pts[k].x, pts[k].yU1);
              }
              ctx.stroke();

              ctx.beginPath();
              ctx.moveTo(pts[0].x, pts[0].yL1);
              for (let k = 1; k < pts.length; k++) {
                ctx.lineTo(pts[k].x, pts[k].yL1);
              }
              ctx.stroke();
              ctx.restore();
            }

            if (pts.length > 1) {
              ctx.save();
              ctx.strokeStyle = vwap.vwapColor;
              ctx.lineWidth = Math.max(1, vwap.lineWidth) * vRatio;
              ctx.beginPath();
              ctx.moveTo(pts[0].x, pts[0].yVwap);
              for (let k = 1; k < pts.length; k++) {
                ctx.lineTo(pts[k].x, pts[k].yVwap);
              }
              ctx.stroke();
              ctx.restore();
            }

            if (sIdx === sessionsGroups.length - 1) {
              const lastPt = pts[pts.length - 1];
              ctx.save();
              ctx.font = `700 ${Math.round(9.5 * vRatio)}px "JetBrains Mono", ui-monospace, monospace`;
              ctx.fillStyle = vwap.vwapColor;
              ctx.textAlign = "left";
              ctx.textBaseline = "middle";
              ctx.fillText(
                `VWAP ${lastPt.val.toFixed(2)}`,
                lastPt.x + 6 * hRatio,
                lastPt.yVwap,
              );
              ctx.restore();
            }
          }
        }

        // =========================================================================
        // 2B. RENDER DOT-MATRIX CANDLE BODY (WHEN ENABLED & NOT IN THIN FOOTPRINT)
        // =========================================================================
        const hasThinCandleLayout = footprints.some(
          (fp) =>
            fp.displayMode === "split_bid_ask" ||
            fp.displayMode === "bid_ask" ||
            fp.displayMode === "delta_profile" ||
            fp.displayMode === "bid_ask_profile" ||
            fp.position === "right",
        );
        const isThinCandleMode =
          hasThinCandleLayout && barSpacing >= FOOTPRINT_ZOOM_MIN_SPACING;

        if (theme.asciiCandles && !isThinCandleMode) {
          const candleCssW = Math.max(
            2,
            Math.min(barSpacing * 0.72, barSpacing - 2),
          );
          const bodyW = candleCssW * hRatio;

          const getCandleWeight = (c: (typeof candles)[number]): number => {
            const vol = (c as { volume?: number }).volume;
            if (typeof vol === "number" && vol > 0) return vol;
            return Math.abs(c.delta) > 0
              ? Math.abs(c.delta)
              : Math.abs(c.close - c.open);
          };

          let maxVisibleWeight = 0;
          for (let i = startIdx; i <= endIdx; i++) {
            const w = getCandleWeight(candles[i]);
            if (w > maxVisibleWeight) maxVisibleWeight = w;
          }

          for (let i = startIdx; i <= endIdx; i++) {
            const candle = candles[i];
            const xCoord = timeScale.timeToCoordinate(candle.time as Time);
            if (xCoord === null) continue;

            const yOpen = this.series.priceToCoordinate(candle.open);
            const yClose = this.series.priceToCoordinate(candle.close);
            if (yOpen === null || yClose === null) continue;

            const yTop = Math.min(yOpen, yClose) * vRatio;
            const yBot = Math.max(yOpen, yClose) * vRatio;
            const bodyH = Math.max(1.5 * vRatio, yBot - yTop);
            const bodyX = xCoord * hRatio - bodyW / 2;
            const isUp = candle.close >= candle.open;

            const weightRatio =
              maxVisibleWeight > 0
                ? Math.min(1, getCandleWeight(candle) / maxVisibleWeight)
                : 0.75;
            const candleDensity = 0.38 + 0.62 * Math.pow(weightRatio, 0.55);

            drawDotMatrixVerticalBar(
              ctx,
              bodyX,
              yTop,
              bodyW,
              bodyH,
              hRatio,
              vRatio,
              isUp ? theme.upColor : theme.downColor,
              isUp,
              resolveCanvasDither(
                {
                  density: candleDensity,
                  fade: isUp ? "bottom-to-top" : "top-to-bottom",
                  minDensity: 0.72,
                  maxDensity: 1,
                  curve: 1,
                  matrixSize: 8,
                  phaseX: i * 3,
                },
                true,
                theme.asciiDitherMode ?? "bayer8",
                theme.asciiDitherDensity ?? 100,
              ),
            );
          }
        }

        // =========================================================================
        // 3. RENDER FOOTPRINT CLUSTERS + DEDICATED SUMMARY BOX + STACKED ZONES
        // =========================================================================
        if (footprints.length > 0 && barSpacing >= FOOTPRINT_ZOOM_MIN_SPACING) {
          const isDeepZoom = barSpacing >= FOOTPRINT_TEXT_MIN_SPACING;
          const baseTick = Math.max(0.00001, aggregator.getTickSize());

          for (let fpIdx = 0; fpIdx < footprints.length; fpIdx++) {
            const footprint: FootprintSettingsWithSummaryColors =
              footprints[fpIdx];
            const activeTick = Math.max(baseTick, footprint.tickSize);

            const refPrice = latestCandle.close;
            const yRef1 = this.series.priceToCoordinate(refPrice);
            const yRef2 = this.series.priceToCoordinate(refPrice + activeTick);
            const cssPxPerTick =
              yRef1 !== null && yRef2 !== null ? Math.abs(yRef1 - yRef2) : 14;
            const minReadableRowCssPx = isDeepZoom ? 13 : 6;
            const mergeFactor =
              cssPxPerTick > 0.1
                ? Math.max(1, Math.ceil(minReadableRowCssPx / cssPxPerTick))
                : 1;
            const effectiveStep = activeTick * mergeFactor;

            const mode = footprint.displayMode;
            const isSplitBidAsk =
              mode === "split_bid_ask" || mode === "bid_ask";
            const isBidAskBox = mode === "bid_ask_box";
            const isBidAskProfile = mode === "bid_ask_profile";
            const isDeltaProfile = mode === "delta_profile";

            const isRightMode =
              !isSplitBidAsk &&
              !isDeltaProfile &&
              (isBidAskProfile || footprint.position === "right");
            const isLeftMode =
              !isSplitBidAsk &&
              !isDeltaProfile &&
              !isBidAskProfile &&
              footprint.position === "left";

            const slotMaxCss = barSpacing * 0.92;
            const thinBodyCss = Math.max(3, Math.min(5, barSpacing * 0.085));
            const candleGapCss = Math.max(2.5, Math.min(4, barSpacing * 0.055));

            const boxWidthCss = isRightMode
              ? Math.max(8, slotMaxCss - thinBodyCss - candleGapCss)
              : isLeftMode
                ? Math.min(barSpacing * 0.72, 110)
                : Math.min(slotMaxCss, 128);
            const boxWidth = boxWidthCss * hRatio;
            const halfWidth = boxWidth / 2;

            const splitSideCss = Math.max(
              6,
              (slotMaxCss - thinBodyCss - candleGapCss * 2) / 2,
            );
            const splitSideWidth = splitSideCss * hRatio;

            const fontScale = isSplitBidAsk
              ? 0.115
              : isBidAskBox || isBidAskProfile
                ? 0.11
                : 0.135;
            const fontSize =
              Math.max(8, Math.min(11, Math.floor(barSpacing * fontScale))) *
              vRatio;
            ctx.font = `600 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
            ctx.textBaseline = "middle";

            const zoneLookback =
              (footprint.showStackedZones ?? true) && footprint.showImbalance
                ? (footprint.stackedZoneBars ?? 0) === 0
                  ? 50
                  : Math.min(60, footprint.stackedZoneBars ?? 15)
                : 0;
            const fpStartIdx = Math.max(0, startIdx - zoneLookback);

            const stackedZones: StackedImbalanceZone[] = [];

            for (let i = fpStartIdx; i <= endIdx; i++) {
              const candle: FootprintCandle = candles[i];
              const xCoord = timeScale.timeToCoordinate(candle.time as Time);
              if (xCoord === null) continue;
              const xCenter = xCoord * hRatio;

              const isSyntheticOrPartial = Boolean(
                candle.isHistoricalSeed ||
                aggregator.isCandlePartial(candle.time),
              );

              const cells =
                candle.levels.size > 0
                  ? buildMergedCells(
                      candle.levels,
                      baseTick,
                      effectiveStep,
                      footprint.imbalanceRatio,
                      isSyntheticOrPartial,
                    )
                  : [];

              if (
                fpIdx === 0 &&
                (footprint.showStackedZones ?? true) &&
                footprint.showImbalance &&
                cells.length > 0
              ) {
                const detected = detectStackedImbalances(
                  cells,
                  effectiveStep,
                  Math.max(2, footprint.stackedImbalanceCount ?? 3),
                );
                for (const z of detected) {
                  stackedZones.push({
                    candleIdx: i,
                    lowPrice: z.lowPrice,
                    highPrice: z.highPrice,
                    side: z.side,
                  });
                }
              }

              if (i < startIdx) continue;

              let xCandleCenter = xCenter;
              let xLeft = xCenter - halfWidth;
              let clusterLeftX = xLeft;
              let clusterRightX = xLeft + boxWidth;

              const xBidRight =
                xCenter - (thinBodyCss / 2 + candleGapCss) * hRatio;
              const xAskLeft =
                xCenter + (thinBodyCss / 2 + candleGapCss) * hRatio;

              if (isSplitBidAsk || isDeltaProfile) {
                xCandleCenter = xCenter;
                clusterLeftX = xBidRight - splitSideWidth;
                clusterRightX = xAskLeft + splitSideWidth;
              } else if (isRightMode) {
                const totalGroupCss = thinBodyCss + candleGapCss + boxWidthCss;
                const groupLeft = xCenter - (totalGroupCss * hRatio) / 2;
                xCandleCenter = groupLeft + (thinBodyCss * hRatio) / 2;
                xLeft = groupLeft + (thinBodyCss + candleGapCss) * hRatio;
                clusterLeftX = groupLeft;
                clusterRightX = xLeft + boxWidth;
              } else if (isLeftMode) {
                xLeft =
                  xCenter - Math.max(4, barSpacing * 0.14) * hRatio - boxWidth;
                clusterLeftX = xLeft;
                clusterRightX = xLeft + boxWidth;
              }
              const xMidBox = xLeft + halfWidth;

              if (cells.length > 0) {
                let pocPrice = -1;
                let maxLevelVol = -1;
                let maxSideVol = -1;
                let maxAbsDelta = -1;
                for (const c of cells) {
                  const total = c.buyVol + c.sellVol;
                  if (total > maxLevelVol) {
                    maxLevelVol = total;
                    pocPrice = c.price;
                  }
                  if (c.buyVol > maxSideVol) maxSideVol = c.buyVol;
                  if (c.sellVol > maxSideVol) maxSideVol = c.sellVol;
                  const absD = Math.abs(c.delta);
                  if (absD > maxAbsDelta) maxAbsDelta = absD;
                }

                const imbStripW = Math.max(2.5 * hRatio, 3 * hRatio);

                for (const cell of cells) {
                  const yTopCoord = this.series.priceToCoordinate(
                    cell.price + effectiveStep,
                  );
                  const yBotCoord = this.series.priceToCoordinate(cell.price);
                  if (yTopCoord === null || yBotCoord === null) continue;

                  const yTop = Math.min(yTopCoord, yBotCoord) * vRatio;
                  const rawHeight = Math.abs(yBotCoord - yTopCoord) * vRatio;
                  const rowHeight = Math.max(2, rawHeight - 1 * vRatio);
                  const yMid = yTop + rowHeight / 2;

                  const totalVol = cell.buyVol + cell.sellVol;
                  const isPoc =
                    footprint.showPoc &&
                    cell.price === pocPrice &&
                    maxLevelVol > 0;
                  const volRatio = maxLevelVol > 0 ? totalVol / maxLevelVol : 0;

                  const hasSellImb =
                    cell.sellImbalance &&
                    footprint.showImbalance &&
                    cell.sellVol > 0;
                  const hasBuyImb =
                    cell.buyImbalance &&
                    footprint.showImbalance &&
                    cell.buyVol > 0;

                  if (isSplitBidAsk) {
                    const isBoxMode = footprint.barStyle === "box";
                    const sellRatio =
                      maxSideVol > 0 ? cell.sellVol / maxSideVol : 0;
                    const buyRatio =
                      maxSideVol > 0 ? cell.buyVol / maxSideVol : 0;

                    const sellBarW = isBoxMode
                      ? splitSideWidth
                      : cell.sellVol > 0
                        ? Math.max(2.5 * hRatio, splitSideWidth * sellRatio)
                        : 0;

                    const buyBarW = isBoxMode
                      ? splitSideWidth
                      : cell.buyVol > 0
                        ? Math.max(2.5 * hRatio, splitSideWidth * buyRatio)
                        : 0;

                    if (sellBarW > 0) {
                      const sellAlpha =
                        cell.sellVol === 0
                          ? 0.14
                          : hasSellImb
                            ? 0.82
                            : 0.24 + sellRatio * 0.56;
                      ctx.fillStyle = hexToRgba(footprint.sellColor, sellAlpha);
                      ctx.fillRect(
                        xBidRight - sellBarW,
                        yTop,
                        sellBarW,
                        rowHeight,
                      );

                      if (hasSellImb) {
                        ctx.fillStyle = footprint.sellImbalanceColor;
                        ctx.fillRect(
                          xBidRight - sellBarW,
                          yTop,
                          Math.min(imbStripW, sellBarW),
                          rowHeight,
                        );
                      }
                    }

                    if (buyBarW > 0) {
                      const buyAlpha =
                        cell.buyVol === 0
                          ? 0.14
                          : hasBuyImb
                            ? 0.82
                            : 0.24 + buyRatio * 0.56;
                      ctx.fillStyle = hexToRgba(footprint.buyColor, buyAlpha);
                      ctx.fillRect(xAskLeft, yTop, buyBarW, rowHeight);

                      if (hasBuyImb) {
                        ctx.fillStyle = footprint.buyImbalanceColor;
                        ctx.fillRect(
                          xAskLeft + buyBarW - Math.min(imbStripW, buyBarW),
                          yTop,
                          Math.min(imbStripW, buyBarW),
                          rowHeight,
                        );
                      }
                    }

                    if (isPoc && rowHeight >= 3 * vRatio) {
                      ctx.strokeStyle = footprint.pocColor;
                      ctx.lineWidth = 1.3 * hRatio;
                      const pocLeftW = isBoxMode
                        ? splitSideWidth
                        : Math.max(4 * hRatio, sellBarW);
                      const pocRightW = isBoxMode
                        ? splitSideWidth
                        : Math.max(4 * hRatio, buyBarW);
                      ctx.strokeRect(
                        xBidRight - pocLeftW,
                        yTop,
                        pocLeftW,
                        rowHeight,
                      );
                      ctx.strokeRect(xAskLeft, yTop, pocRightW, rowHeight);
                    }

                    if (
                      isDeepZoom &&
                      footprint.showNumbers &&
                      rowHeight >= 10 * vRatio
                    ) {
                      const pad = 3 * hRatio;
                      ctx.textAlign = "right";
                      ctx.fillStyle = hasSellImb
                        ? footprint.sellImbalanceColor
                        : footprint.textColor;
                      ctx.fillText(
                        formatCompactVol(cell.sellVol),
                        xBidRight - pad,
                        yMid,
                      );

                      ctx.textAlign = "left";
                      ctx.fillStyle = hasBuyImb
                        ? footprint.buyImbalanceColor
                        : footprint.textColor;
                      ctx.fillText(
                        formatCompactVol(cell.buyVol),
                        xAskLeft + pad,
                        yMid,
                      );
                    }
                  } else if (isDeltaProfile) {
                    const deltaRatio =
                      maxAbsDelta > 0 ? Math.abs(cell.delta) / maxAbsDelta : 0;
                    const isStrongDelta =
                      hasBuyImb || hasSellImb || deltaRatio >= 0.65;

                    if (isStrongDelta && rowHeight >= 6 * vRatio) {
                      const badgeW = Math.min(splitSideWidth, 34 * hRatio);
                      const badgeCol =
                        cell.delta >= 0
                          ? footprint.buyColor
                          : footprint.sellColor;
                      ctx.fillStyle = hexToRgba(
                        badgeCol,
                        0.32 + deltaRatio * 0.45,
                      );
                      ctx.fillRect(
                        xBidRight - badgeW,
                        yTop + 0.5 * vRatio,
                        badgeW,
                        rowHeight - 1 * vRatio,
                      );
                    }

                    const vpBarW =
                      totalVol > 0
                        ? Math.max(2.5 * hRatio, splitSideWidth * volRatio)
                        : 0;
                    if (vpBarW > 0) {
                      ctx.fillStyle = hexToRgba(
                        theme.uiAccent,
                        isPoc ? 0.68 : 0.34,
                      );
                      ctx.fillRect(xAskLeft, yTop, vpBarW, rowHeight);
                    }

                    if (isPoc && rowHeight >= 3 * vRatio) {
                      ctx.strokeStyle = footprint.pocColor;
                      ctx.lineWidth = 1.6 * vRatio;
                      ctx.beginPath();
                      ctx.moveTo(xAskLeft, yMid);
                      ctx.lineTo(
                        xAskLeft + Math.max(vpBarW, splitSideWidth * 0.8),
                        yMid,
                      );
                      ctx.stroke();
                    }

                    if (
                      isDeepZoom &&
                      footprint.showNumbers &&
                      rowHeight >= 10 * vRatio
                    ) {
                      const pad = 3 * hRatio;
                      ctx.textAlign = "right";
                      ctx.fillStyle =
                        cell.delta > 0
                          ? footprint.buyImbalanceColor
                          : cell.delta < 0
                            ? footprint.sellImbalanceColor
                            : footprint.textColor;
                      ctx.fillText(
                        formatSignedVol(cell.delta),
                        xBidRight - pad,
                        yMid,
                      );
                    }
                  } else if (isBidAskBox) {
                    const isPosDelta = cell.delta >= 0;
                    const baseColor = isPosDelta
                      ? footprint.buyColor
                      : footprint.sellColor;
                    const alpha = Math.min(0.92, 0.22 + volRatio * 0.68);

                    ctx.fillStyle = hexToRgba(baseColor, alpha);
                    ctx.fillRect(xLeft, yTop, boxWidth, rowHeight);

                    if (isPoc && rowHeight >= 3 * vRatio) {
                      ctx.strokeStyle = footprint.pocColor;
                      ctx.lineWidth = 1.4 * hRatio;
                      ctx.strokeRect(xLeft, yTop, boxWidth, rowHeight);
                    }

                    if (
                      isDeepZoom &&
                      footprint.showNumbers &&
                      rowHeight >= 10 * vRatio
                    ) {
                      ctx.textAlign = "center";
                      ctx.fillStyle = footprint.textColor;
                      ctx.fillText(
                        `${formatCompactVol(cell.sellVol)} × ${formatCompactVol(cell.buyVol)}`,
                        xMidBox,
                        yMid,
                      );
                    }
                  } else if (isBidAskProfile) {
                    const barW = Math.max(3 * hRatio, boxWidth * volRatio);
                    const barCol =
                      cell.delta >= 0
                        ? footprint.buyColor
                        : footprint.sellColor;

                    ctx.fillStyle = hexToRgba(barCol, 0.36 + volRatio * 0.36);
                    ctx.fillRect(xLeft, yTop, barW, rowHeight);

                    if (hasSellImb) {
                      ctx.fillStyle = hexToRgba(
                        footprint.sellImbalanceColor,
                        0.45,
                      );
                      ctx.fillRect(xLeft, yTop, boxWidth / 2, rowHeight);
                    }
                    if (hasBuyImb) {
                      ctx.fillStyle = hexToRgba(
                        footprint.buyImbalanceColor,
                        0.45,
                      );
                      ctx.fillRect(
                        xLeft + boxWidth / 2,
                        yTop,
                        boxWidth / 2,
                        rowHeight,
                      );
                    }

                    if (isPoc && rowHeight >= 3 * vRatio) {
                      ctx.strokeStyle = footprint.pocColor;
                      ctx.lineWidth = 1.4 * hRatio;
                      ctx.strokeRect(xLeft, yTop, boxWidth, rowHeight);
                    }

                    if (
                      isDeepZoom &&
                      footprint.showNumbers &&
                      rowHeight >= 10 * vRatio
                    ) {
                      const pad = 3 * hRatio;
                      ctx.textAlign = "left";
                      const sellStr = formatCompactVol(cell.sellVol);
                      const sepStr = " × ";
                      const buyStr = formatCompactVol(cell.buyVol);

                      ctx.fillStyle = hasSellImb
                        ? footprint.sellImbalanceColor
                        : footprint.textColor;
                      ctx.fillText(sellStr, xLeft + pad, yMid);
                      const wSell = ctx.measureText(sellStr).width;

                      ctx.fillStyle = "rgba(255,255,255,0.45)";
                      ctx.fillText(sepStr, xLeft + pad + wSell, yMid);
                      const wSep = ctx.measureText(sepStr).width;

                      ctx.fillStyle = hasBuyImb
                        ? footprint.buyImbalanceColor
                        : footprint.textColor;
                      ctx.fillText(buyStr, xLeft + pad + wSell + wSep, yMid);
                    }
                  } else {
                    const isPosDelta = cell.delta >= 0;
                    const baseColor =
                      footprint.displayMode === "volume"
                        ? theme.uiAccent
                        : isPosDelta
                          ? footprint.buyColor
                          : footprint.sellColor;

                    const strengthRatio =
                      footprint.displayMode === "delta" && maxAbsDelta > 0
                        ? Math.max(
                            volRatio * 0.45,
                            Math.abs(cell.delta) / maxAbsDelta,
                          )
                        : volRatio;

                    const barW =
                      footprint.barStyle === "histogram"
                        ? Math.max(3 * hRatio, boxWidth * strengthRatio)
                        : boxWidth;

                    ctx.fillStyle = hexToRgba(
                      baseColor,
                      0.34 + strengthRatio * 0.42,
                    );
                    ctx.fillRect(xLeft, yTop, barW, rowHeight);

                    if (footprint.showImbalance) {
                      if (cell.buyImbalance) {
                        ctx.fillStyle = footprint.buyImbalanceColor;
                        ctx.fillRect(
                          xLeft + barW - Math.min(imbStripW, barW),
                          yTop,
                          Math.min(imbStripW, barW),
                          rowHeight,
                        );
                      }
                      if (cell.sellImbalance) {
                        ctx.fillStyle = footprint.sellImbalanceColor;
                        ctx.fillRect(
                          xLeft,
                          yTop,
                          Math.min(imbStripW, barW),
                          rowHeight,
                        );
                      }
                    }

                    if (isPoc && rowHeight >= 3 * vRatio) {
                      ctx.strokeStyle = footprint.pocColor;
                      ctx.lineWidth = 1.3 * hRatio;
                      ctx.strokeRect(xLeft, yTop, boxWidth, rowHeight);
                    }

                    if (
                      isDeepZoom &&
                      footprint.showNumbers &&
                      rowHeight >= 10 * vRatio
                    ) {
                      const pad = 3 * hRatio;
                      ctx.textAlign = isRightMode ? "left" : "center";
                      ctx.fillStyle = footprint.textColor;
                      let label = formatCompactVol(totalVol);
                      if (footprint.displayMode === "delta") {
                        label = formatSignedVol(cell.delta);
                      } else if (footprint.displayMode === "delta_pct") {
                        const pct =
                          totalVol > 0 ? (cell.delta / totalVol) * 100 : 0;
                        label = `${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%`;
                      }
                      ctx.fillText(
                        label,
                        isRightMode ? xLeft + pad : xMidBox,
                        yMid,
                      );
                    }
                  }
                }
              }

              if (
                (isSplitBidAsk || isRightMode || isDeltaProfile) &&
                fpIdx === 0
              ) {
                const yOpen = this.series.priceToCoordinate(candle.open);
                const yClose = this.series.priceToCoordinate(candle.close);
                const yHigh = this.series.priceToCoordinate(candle.high);
                const yLow = this.series.priceToCoordinate(candle.low);

                if (
                  yOpen !== null &&
                  yClose !== null &&
                  yHigh !== null &&
                  yLow !== null
                ) {
                  const isBull = candle.close >= candle.open;
                  const bodyColor = isBull ? theme.upColor : theme.downColor;
                  const wickColor = isBull
                    ? theme.wickUpColor
                    : theme.wickDownColor;
                  const bodyW = thinBodyCss * hRatio;

                  if (theme.showWicks) {
                    ctx.strokeStyle = wickColor;
                    ctx.lineWidth = Math.max(1.2, 1.4 * hRatio);
                    ctx.beginPath();
                    ctx.moveTo(xCandleCenter, yHigh * vRatio);
                    ctx.lineTo(xCandleCenter, yLow * vRatio);
                    ctx.stroke();
                  }

                  const bodyTop = Math.min(yOpen, yClose) * vRatio;
                  const bodyH = Math.max(
                    2 * vRatio,
                    Math.abs(yClose - yOpen) * vRatio,
                  );

                  ctx.fillStyle = bodyColor;
                  ctx.fillRect(
                    xCandleCenter - bodyW / 2,
                    bodyTop,
                    bodyW,
                    bodyH,
                  );

                  ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
                  ctx.lineWidth = 0.8 * hRatio;
                  ctx.strokeRect(
                    xCandleCenter - bodyW / 2,
                    bodyTop,
                    bodyW,
                    bodyH,
                  );
                }
              }

              if (footprint.showSummary && fpIdx === 0) {
                const summaryPos = footprint.summaryPosition ?? "bottom";
                const lowestCellPrice =
                  cells.length > 0 ? cells[0].price : candle.low;
                const highestCellTopPrice =
                  cells.length > 0
                    ? cells[cells.length - 1].price + effectiveStep
                    : candle.high;

                const anchorPrice =
                  summaryPos === "top"
                    ? Math.max(candle.high, highestCellTopPrice)
                    : Math.min(candle.low, lowestCellPrice);

                const yAnchorCoord = this.series.priceToCoordinate(anchorPrice);

                if (yAnchorCoord !== null) {
                  const showTotal =
                    isDeepZoom && (footprint.showSummaryTotal ?? true);

                  const summaryFontPx = isDeepZoom
                    ? Math.max(8, Math.floor(fontSize * 0.9))
                    : Math.max(
                        7,
                        Math.min(8.5, Math.floor(barSpacing * 0.22)),
                      ) * vRatio;

                  const padY = (isDeepZoom ? 3.5 : 2) * vRatio;
                  const lineGap = 2 * vRatio;
                  const boxH = showTotal
                    ? summaryFontPx * 2 + lineGap + padY * 2
                    : summaryFontPx + padY * 2;

                  const rawClusterW = Math.max(
                    14 * hRatio,
                    clusterRightX - clusterLeftX,
                  );
                  const sumBoxLeft = clusterLeftX;
                  const sumBoxW = rawClusterW;
                  const sumCenterX = sumBoxLeft + sumBoxW / 2;

                  const marginGap = 4 * vRatio;
                  const sumBoxTop =
                    summaryPos === "top"
                      ? yAnchorCoord * vRatio - marginGap - boxH
                      : yAnchorCoord * vRatio + marginGap;

                  const isPos = candle.delta >= 0;
                  const bgMode = footprint.summaryBgMode ?? "delta";
                  const bgOpacity =
                    Math.max(
                      15,
                      Math.min(100, footprint.summaryOpacity ?? 82),
                    ) / 100;

                  const buyBg =
                    footprint.summaryBuyBgColor ?? footprint.buyColor;
                  const sellBg =
                    footprint.summarySellBgColor ?? footprint.sellColor;
                  const solidBg = footprint.summaryBgColor ?? "#131722";
                  const activeBgHex =
                    bgMode === "solid" ? solidBg : isPos ? buyBg : sellBg;

                  const borderHex =
                    footprint.summaryBorderColor ??
                    (bgMode === "solid" ? "#2a2e39" : activeBgHex);

                  const baseTextHex = footprint.summaryTextColor ?? "#ffffff";
                  const deltaTextHex =
                    bgMode === "solid" ? (isPos ? buyBg : sellBg) : baseTextHex;

                  ctx.save();
                  drawRoundedRect(
                    ctx,
                    sumBoxLeft,
                    sumBoxTop,
                    sumBoxW,
                    boxH,
                    3 * hRatio,
                  );
                  ctx.fillStyle = hexToRgba(activeBgHex, bgOpacity);
                  ctx.fill();

                  ctx.strokeStyle = hexToRgba(
                    borderHex,
                    Math.min(0.95, bgOpacity + 0.14),
                  );
                  ctx.lineWidth = 1 * hRatio;
                  ctx.stroke();

                  ctx.textAlign = "center";
                  ctx.textBaseline = "middle";
                  ctx.font = `700 ${summaryFontPx}px "JetBrains Mono", ui-monospace, monospace`;

                  const deltaLabel = isDeepZoom
                    ? `Δ ${formatSignedVol(candle.delta)}`
                    : formatSignedVol(candle.delta);

                  if (showTotal) {
                    const yLine1 = sumBoxTop + padY + summaryFontPx / 2;
                    const yLine2 =
                      sumBoxTop +
                      padY +
                      summaryFontPx +
                      lineGap +
                      summaryFontPx / 2;

                    ctx.fillStyle = deltaTextHex;
                    ctx.fillText(
                      deltaLabel,
                      sumCenterX,
                      yLine1,
                      sumBoxW - 4 * hRatio,
                    );

                    ctx.font = `600 ${Math.max(7 * vRatio, summaryFontPx * 0.92)}px "JetBrains Mono", ui-monospace, monospace`;
                    ctx.fillStyle = hexToRgba(baseTextHex, 0.84);
                    ctx.fillText(
                      `Vol ${formatCompactVol(candle.volume)}`,
                      sumCenterX,
                      yLine2,
                      sumBoxW - 4 * hRatio,
                    );
                  } else {
                    const yLine = sumBoxTop + boxH / 2;
                    ctx.fillStyle = deltaTextHex;
                    ctx.fillText(
                      deltaLabel,
                      sumCenterX,
                      yLine,
                      sumBoxW - 3 * hRatio,
                    );
                  }

                  ctx.restore();
                }
              }
            }

            if (stackedZones.length > 0 && fpIdx === 0) {
              const zoneAlpha =
                Math.max(5, Math.min(60, footprint.stackedZoneOpacity ?? 22)) /
                100;
              const maxBars = footprint.stackedZoneBars ?? 0;
              const isAsciiZone = Boolean(
                (footprint as { asciiRender?: boolean }).asciiRender ??
                theme.asciiCandles,
              );

              for (const z of stackedZones) {
                const originCandle = candles[z.candleIdx];
                const xOrigCoord = timeScale.timeToCoordinate(
                  originCandle.time as Time,
                );
                if (xOrigCoord === null) continue;
                const xOrig = xOrigCoord * hRatio;

                let endX = bitmapSize.width;
                if (maxBars > 0) {
                  endX = Math.min(
                    bitmapSize.width,
                    xOrig + maxBars * barSpacing * hRatio,
                  );
                } else {
                  for (let k = z.candleIdx + 1; k < candles.length; k++) {
                    const fut = candles[k];
                    if (fut.low <= z.highPrice && fut.high >= z.lowPrice) {
                      const fX = timeScale.timeToCoordinate(fut.time as Time);
                      endX = fX !== null ? fX * hRatio : bitmapSize.width;
                      break;
                    }
                  }
                }

                if (endX <= Math.max(0, xOrig)) continue;

                const yTopC = this.series.priceToCoordinate(z.highPrice);
                const yBotC = this.series.priceToCoordinate(z.lowPrice);
                if (yTopC === null || yBotC === null) continue;

                const zTop = Math.min(yTopC, yBotC) * vRatio;
                const zH = Math.max(
                  3 * vRatio,
                  Math.abs(yBotC - yTopC) * vRatio,
                );
                const zW = endX - xOrig;
                const zCol =
                  z.side === "buy"
                    ? footprint.buyImbalanceColor
                    : footprint.sellImbalanceColor;

                if (isAsciiZone) {
                  drawDotMatrixHorizontalBar(
                    ctx,
                    xOrig,
                    zTop,
                    zW,
                    zH,
                    hRatio,
                    vRatio,
                    hexToRgba(zCol, Math.min(0.85, zoneAlpha * 1.9)),
                    false,
                    resolveCanvasDither(
                      {
                        density: Math.min(0.95, zoneAlpha * 2.6),
                        fade: "left-to-right",
                        minDensity: 0.05,
                        maxDensity: 1,
                        curve: 1.25,
                        matrixSize: 8,
                        phaseY: Math.round(zTop / Math.max(1, zH)),
                      },
                      true,
                      theme.asciiDitherMode ?? "bayer8",
                      theme.asciiDitherDensity ?? 100,
                    ),
                  );
                  ctx.save();
                  ctx.strokeStyle = hexToRgba(
                    zCol,
                    Math.min(0.75, zoneAlpha * 2.0),
                  );
                  ctx.lineWidth = 0.8 * vRatio;
                  ctx.setLineDash([3 * hRatio, 3 * hRatio]);
                  ctx.beginPath();
                  ctx.moveTo(xOrig, zTop);
                  ctx.lineTo(endX, zTop);
                  ctx.moveTo(xOrig, zTop + zH);
                  ctx.lineTo(endX, zTop + zH);
                  ctx.stroke();
                  ctx.restore();
                } else {
                  ctx.fillStyle = hexToRgba(zCol, zoneAlpha);
                  ctx.fillRect(xOrig, zTop, zW, zH);

                  ctx.strokeStyle = hexToRgba(
                    zCol,
                    Math.min(0.85, zoneAlpha * 2.2),
                  );
                  ctx.lineWidth = 0.8 * vRatio;
                  ctx.strokeRect(xOrig, zTop, zW, zH);
                }
              }
            }
          }
        }

        // =========================================================================
        // 4. RENDER BIG TRADES BUBBLES & LIQUIDITY ZONES
        // =========================================================================
        let hoveredBubble: HoveredBubbleInfo | null = null;
        let bestHoverDist = Infinity;
        const hoverX = hoverCss ? hoverCss.x * hRatio : null;
        const hoverY = hoverCss ? hoverCss.y * vRatio : null;

        for (const btRaw of bigTradesList) {
          const bigTrades = btRaw as BigTradesSettingsWithSweep;
          const minFilter = Math.max(0.0001, bigTrades.filterMin);
          const maxFilter =
            bigTrades.filterMax > 0 ? bigTrades.filterMax : Infinity;
          const stdScale = Math.max(0.5, bigTrades.stdDev);
          const mergeSweepMs = Math.max(0, bigTrades.mergeSweepMs ?? 0);

          const displayRange = bigTrades.displayRange ?? "recent_candles";
          const lookbackCandles = Math.max(5, bigTrades.lookbackCandles ?? 80);
          const todaySessionStartSec =
            Math.floor(latestCandle.time / 86400) * 86400;

          const minAllowedIdx =
            displayRange === "recent_candles"
              ? Math.max(0, candles.length - lookbackCandles)
              : 0;

          const zoneLookback = bigTrades.enableZones
            ? bigTrades.zoneBars === 0
              ? 60
              : bigTrades.zoneBars
            : 0;
          const btStartIdx = Math.max(minAllowedIdx, startIdx - zoneLookback);

          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const btFontSize = Math.round(9.5 * vRatio);
          ctx.font = `700 ${btFontSize}px "JetBrains Mono", ui-monospace, monospace`;

          for (let i = btStartIdx; i <= endIdx; i++) {
            const candle = candles[i];
            if (
              displayRange === "current_session" &&
              candle.time < todaySessionStartSec
            ) {
              continue;
            }

            const baseTrades = aggregator.getCandleTradesForBubbles(
              candle.time,
            );
            if (baseTrades.length === 0) {
              continue;
            }

            const xCoord = timeScale.timeToCoordinate(candle.time as Time);
            if (xCoord === null) continue;
            const xCenter = xCoord * hRatio;

            let candidateTrades: AggTrade[] = baseTrades;
            if (mergeSweepMs > 0 && baseTrades.length > 1) {
              const sortedRaw = [...baseTrades].sort((a, b) => a.time - b.time);
              const mergedList: AggTrade[] = [];
              const maxPriceDiff = aggregator.getTickSize() * 3;
              for (const t of sortedRaw) {
                const prev = mergedList[mergedList.length - 1];
                if (
                  prev &&
                  prev.isBuyerMaker === t.isBuyerMaker &&
                  t.time - prev.time <= mergeSweepMs &&
                  Math.abs(t.price - prev.price) <= maxPriceDiff
                ) {
                  const totalQty = prev.qty + t.qty;
                  const totalQuote = prev.quoteQty + t.quoteQty;
                  mergedList[mergedList.length - 1] = {
                    ...prev,
                    id: t.id,
                    price: totalQty > 0 ? totalQuote / totalQty : t.price,
                    qty: totalQty,
                    quoteQty: totalQuote,
                    time: t.time,
                  };
                } else {
                  mergedList.push({ ...t });
                }
              }
              candidateTrades = mergedList;
            }

            const qualifying: Array<{ trade: AggTrade; metric: number }> = [];
            for (const t of candidateTrades) {
              const metric =
                bigTrades.inputMode === "quote_usd" ? t.quoteQty : t.qty;
              if (metric >= minFilter && metric <= maxFilter) {
                qualifying.push({ trade: t, metric });
              }
            }

            if (qualifying.length === 0) continue;

            let biggestItem = qualifying[0];
            for (const item of qualifying) {
              if (item.metric > biggestItem.metric) {
                biggestItem = item;
              }
            }

            for (const { trade, metric } of qualifying) {
              const yPriceCoord = this.series.priceToCoordinate(trade.price);
              if (yPriceCoord === null) continue;
              const yCenter = yPriceCoord * vRatio;

              const isAggressiveBuy = !trade.isBuyerMaker;
              const markerColor = isAggressiveBuy
                ? bigTrades.askColor
                : bigTrades.bidColor;

              const ratio = Math.min(
                1,
                Math.max(0, (metric - minFilter) / (minFilter * stdScale * 2)),
              );
              const radiusCss =
                bigTrades.minSize +
                ratio * (bigTrades.maxSize - bigTrades.minSize);
              const radius = Math.max(4, radiusCss) * hRatio;

              const opacityPct =
                bigTrades.minOpacity +
                ratio * (bigTrades.maxOpacity - bigTrades.minOpacity);
              const fillAlpha = opacityPct / 100;

              if (
                bigTrades.enableZones &&
                (!bigTrades.biggestOnly || trade.id === biggestItem.trade.id)
              ) {
                const zoneColor = isAggressiveBuy
                  ? bigTrades.zoneAskColor
                  : bigTrades.zoneBidColor;
                const zoneHalfH = Math.max(2 * vRatio, radius * 0.45);
                const zoneEndX =
                  bigTrades.zoneBars === 0
                    ? bitmapSize.width
                    : Math.min(
                        bitmapSize.width,
                        xCenter + bigTrades.zoneBars * barSpacing * hRatio,
                      );

                if (zoneEndX > xCenter) {
                  ctx.fillStyle = hexToRgba(
                    zoneColor,
                    bigTrades.zoneOpacity / 100,
                  );
                  ctx.fillRect(
                    xCenter,
                    yCenter - zoneHalfH,
                    zoneEndX - xCenter,
                    zoneHalfH * 2,
                  );

                  ctx.strokeStyle = hexToRgba(zoneColor, 0.55);
                  ctx.lineWidth = 1 * vRatio;
                  ctx.beginPath();
                  ctx.moveTo(xCenter, yCenter);
                  ctx.lineTo(zoneEndX, yCenter);
                  ctx.stroke();
                }
              }

              if (i >= startIdx) {
                if (bigTrades.asciiRender) {
                  const fillCol = hexToRgba(markerColor, fillAlpha);
                  const strokeCol = hexToRgba(markerColor, 0.92);
                  const bubbleDither: DotMatrixDitherOptions =
                    resolveCanvasDither(
                      {
                        density: 0.92,
                        fade: "left-to-right",
                        minDensity: 0.25,
                        maxDensity: 1,
                        curve: 1.1,
                        matrixSize: 4,
                      },
                      bigTrades.asciiDither ?? true,
                      theme.asciiDitherMode ?? "bayer8",
                      theme.asciiDitherDensity ?? 100,
                    );
                  if (bigTrades.marker === "square") {
                    drawDotMatrixSquare(
                      ctx,
                      xCenter,
                      yCenter,
                      radius,
                      hRatio,
                      vRatio,
                      fillCol,
                      strokeCol,
                      Boolean(bigTrades.hollowFill),
                      bubbleDither,
                    );
                  } else {
                    drawDotMatrixCircle(
                      ctx,
                      xCenter,
                      yCenter,
                      radius,
                      hRatio,
                      vRatio,
                      fillCol,
                      strokeCol,
                      Boolean(bigTrades.hollowFill),
                      bubbleDither,
                    );
                  }
                } else {
                  ctx.beginPath();
                  if (bigTrades.marker === "square") {
                    ctx.rect(
                      xCenter - radius,
                      yCenter - radius,
                      radius * 2,
                      radius * 2,
                    );
                  } else {
                    ctx.arc(xCenter, yCenter, radius, 0, Math.PI * 2);
                  }

                  if (!bigTrades.hollowFill) {
                    ctx.fillStyle = hexToRgba(markerColor, fillAlpha);
                    ctx.fill();
                  }

                  ctx.strokeStyle = hexToRgba(markerColor, 0.92);
                  ctx.lineWidth = 1.4 * hRatio;
                  ctx.stroke();
                }

                if (bigTrades.showText) {
                  const label = formatCompactVol(metric);
                  const textW = ctx.measureText(label).width;
                  const fitsInside = textW + 4 * hRatio <= radius * 2;

                  if (!bigTrades.plotTextOnlyInside || fitsInside) {
                    ctx.fillStyle = bigTrades.textColor;
                    ctx.fillText(label, xCenter, yCenter);
                  }
                }

                if (
                  hoverX !== null &&
                  hoverY !== null &&
                  (bigTrades.showTooltip ?? true)
                ) {
                  const hitRadius = Math.max(radius, 8 * hRatio);
                  const dx = Math.abs(hoverX - xCenter);
                  const dy = Math.abs(hoverY - yCenter);
                  const dist = Math.hypot(dx, dy);
                  const isHit =
                    bigTrades.marker === "square"
                      ? dx <= hitRadius && dy <= hitRadius
                      : dist <= hitRadius;

                  if (isHit && dist < bestHoverDist) {
                    bestHoverDist = dist;
                    hoveredBubble = {
                      trade,
                      xCenter,
                      yCenter,
                      radius,
                      color: markerColor,
                      isAggressiveBuy,
                      inputMode: bigTrades.inputMode,
                    };
                  }
                }
              }
            }
          }
        }

        // =========================================================================
        // 4.5. RENDER ABSORPTION MARKERS & ABSORPTION ZONES
        // =========================================================================
        let hoveredAbsorption: HoveredAbsorptionInfo | null = null;
        let bestAbsHoverDist = Infinity;

        if (absorptions.length > 0) {
          const candleIndexByTime = new Map<number, number>();
          for (let i = 0; i < candles.length; i++) {
            candleIndexByTime.set(candles[i].time, i);
          }

          for (const absCfg of absorptions) {
            const events = aggregator.getAbsorptionEvents(absCfg);
            if (events.length === 0) continue;

            const zoneAlpha =
              Math.max(4, Math.min(60, absCfg.zoneOpacity ?? 18)) / 100;
            const maxZoneBars = Math.max(0, absCfg.zoneBars ?? 0);
            const baseRadiusCss = Math.max(
              4,
              Math.min(14, absCfg.markerSize ?? 6),
            );

            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            const absFontSize = Math.round(9 * vRatio);
            ctx.font = `700 ${absFontSize}px "JetBrains Mono", ui-monospace, monospace`;

            for (const ev of events) {
              const cIdx = candleIndexByTime.get(ev.candleTime);
              if (cIdx === undefined) continue;

              const xCoord = timeScale.timeToCoordinate(ev.candleTime as Time);
              const xCenter =
                xCoord !== null
                  ? xCoord * hRatio
                  : cIdx < startIdx
                    ? -barSpacing * hRatio
                    : bitmapSize.width + barSpacing * hRatio;

              const isBullish = ev.side === "bullish";
              const markerColor = isBullish
                ? absCfg.bullishColor
                : absCfg.bearishColor;

              if (absCfg.enableZones) {
                let endX = bitmapSize.width;
                if (maxZoneBars > 0) {
                  endX = Math.min(
                    bitmapSize.width,
                    xCenter + maxZoneBars * barSpacing * hRatio,
                  );
                } else {
                  for (let k = cIdx + 1; k < candles.length; k++) {
                    const fut = candles[k];
                    const broken = isBullish
                      ? fut.close < ev.lowPrice
                      : fut.close > ev.highPrice;
                    if (broken) {
                      const fX = timeScale.timeToCoordinate(fut.time as Time);
                      endX = fX !== null ? fX * hRatio : bitmapSize.width;
                      break;
                    }
                  }
                }

                if (endX > Math.max(0, xCenter)) {
                  const yTopC = this.series.priceToCoordinate(ev.highPrice);
                  const yBotC = this.series.priceToCoordinate(ev.lowPrice);
                  if (yTopC !== null && yBotC !== null) {
                    const zTop = Math.min(yTopC, yBotC) * vRatio;
                    const zH = Math.max(
                      3 * vRatio,
                      Math.abs(yBotC - yTopC) * vRatio,
                    );
                    const drawStartX = Math.max(0, xCenter);

                    ctx.save();
                    ctx.fillStyle = hexToRgba(markerColor, zoneAlpha);
                    ctx.fillRect(drawStartX, zTop, endX - drawStartX, zH);

                    ctx.strokeStyle = hexToRgba(
                      markerColor,
                      Math.min(0.85, zoneAlpha * 2.4),
                    );
                    ctx.lineWidth = 1 * vRatio;
                    ctx.setLineDash([4 * hRatio, 3 * hRatio]);
                    const edgeY = isBullish ? zTop + zH : zTop;
                    ctx.beginPath();
                    ctx.moveTo(drawStartX, edgeY);
                    ctx.lineTo(endX, edgeY);
                    ctx.stroke();
                    ctx.restore();
                  }
                }
              }

              if (cIdx < startIdx || cIdx > endIdx || xCoord === null) {
                continue;
              }

              const yAnchorCoord = this.series.priceToCoordinate(
                ev.anchorPrice,
              );
              if (yAnchorCoord === null) continue;

              const strengthScale = Math.min(
                1.45,
                Math.max(0.85, 0.75 + ev.strength * 0.12),
              );
              const radius = baseRadiusCss * strengthScale * hRatio;
              const offsetY = radius + 6 * vRatio;
              const yCenter = isBullish
                ? yAnchorCoord * vRatio + offsetY
                : yAnchorCoord * vRatio - offsetY;

              ctx.save();
              if (absCfg.asciiRender) {
                drawDotMatrixDiamond(
                  ctx,
                  xCenter,
                  yCenter,
                  radius,
                  hRatio,
                  vRatio,
                  hexToRgba(markerColor, 0.9),
                  "#ffffff",
                  resolveCanvasDither(
                    {
                      density: 0.95,
                      fade: "left-to-right",
                      minDensity: 0.35,
                      maxDensity: 1,
                      matrixSize: 4,
                    },
                    absCfg.asciiDither ?? true,
                    theme.asciiDitherMode ?? "bayer8",
                    theme.asciiDitherDensity ?? 100,
                  ),
                );
              } else {
                drawDiamond(ctx, xCenter, yCenter, radius);
                ctx.fillStyle = hexToRgba(markerColor, 0.88);
                ctx.fill();
                ctx.strokeStyle = "#ffffff";
                ctx.lineWidth = 1.1 * hRatio;
                ctx.stroke();
              }

              const showScoreLabels =
                absCfg.showScoreLabels ?? absCfg.showLabels ?? true;
              const baseAsset = extractBaseAsset(symbol);
              const absorbedQty = ev.absorbedVolume ?? ev.absorbedVol;

              if (showScoreLabels && barSpacing >= 12) {
                const labelText =
                  barSpacing >= 32
                    ? `${ev.strength.toFixed(1)}x • ${formatCompactVol(absorbedQty)} ${baseAsset}`
                    : `${ev.strength.toFixed(1)}x`;
                const labelY = isBullish
                  ? yCenter + radius + 8 * vRatio
                  : yCenter - radius - 8 * vRatio;
                ctx.fillStyle = markerColor;
                ctx.fillText(labelText, xCenter, labelY);
              }

              ctx.restore();

              if (
                hoverX !== null &&
                hoverY !== null &&
                (absCfg.showTooltip ?? true)
              ) {
                const hitR = Math.max(radius + 3 * hRatio, 9 * hRatio);
                const dist = Math.hypot(hoverX - xCenter, hoverY - yCenter);
                if (dist <= hitR && dist < bestAbsHoverDist) {
                  bestAbsHoverDist = dist;
                  hoveredAbsorption = {
                    event: ev,
                    xCenter,
                    yCenter,
                    radius,
                    color: markerColor,
                    labelStyle: absCfg.labelStyle ?? "participant",
                  };
                }
              }
            }
          }
        }

        // =========================================================================
        // 4.55. RENDER DELTA DIVERGENCE & EXHAUSTION MARKERS
        // =========================================================================
        interface HoveredDeltaExhInfo {
          x: number;
          y: number;
          event: DeltaExhaustionEvent;
          color: string;
          radius: number;
        }
        let hoveredDeltaExh: HoveredDeltaExhInfo | null = null;
        let bestDeHoverDist = Infinity;

        if (deltaExhaustions.length > 0) {
          const offsetY = (absorptions.length > 0 ? 18 : 10) * vRatio;
          for (const deCfg of deltaExhaustions) {
            const events = aggregator.getDeltaExhaustionEvents(deCfg);
            for (const ev of events) {
              const xCoord = timeScale.timeToCoordinate(ev.candleTime as Time);
              const yRaw = this.series.priceToCoordinate(ev.anchorPrice);
              if (xCoord === null || yRaw === null) continue;

              const isBull = ev.side === "bullish";
              const xCenter = xCoord * hRatio;
              const yCenter = yRaw * vRatio + (isBull ? offsetY : -offsetY);
              const color = isBull ? deCfg.bullishColor : deCfg.bearishColor;
              const r = Math.max(3, deCfg.markerSize) * hRatio;

              ctx.save();
              if (deCfg.asciiRender) {
                drawDotMatrixTriangle(
                  ctx,
                  xCenter,
                  yCenter,
                  r,
                  isBull,
                  color,
                  resolveCanvasDither(
                    {
                      density: 0.95,
                      fade: isBull ? "bottom-to-top" : "top-to-bottom",
                      minDensity: 0.35,
                      maxDensity: 1,
                      matrixSize: 4,
                    },
                    deCfg.asciiDither ?? true,
                    theme.asciiDitherMode ?? "bayer8",
                    theme.asciiDitherDensity ?? 100,
                  ),
                );
              } else {
                drawTriangleMarker(
                  ctx,
                  xCenter,
                  yCenter,
                  r,
                  isBull,
                  color,
                  "rgba(9,9,11,0.85)",
                );
              }

              if (deCfg.showLabels && barSpacing >= 12) {
                const tag =
                  ev.kind === "both"
                    ? "DIV+EXH"
                    : ev.kind === "divergence"
                      ? "DIV"
                      : "EXH";
                ctx.font = `600 ${Math.round(9 * vRatio)}px ui-monospace, SFMono-Regular, monospace`;
                ctx.textAlign = "center";
                ctx.textBaseline = isBull ? "top" : "bottom";
                ctx.fillStyle = color;
                ctx.fillText(
                  tag,
                  xCenter,
                  isBull ? yCenter + r + 2 * vRatio : yCenter - r - 2 * vRatio,
                );
              }
              ctx.restore();

              if (
                (deCfg.showTooltip ?? true) &&
                hoverX !== null &&
                hoverY !== null
              ) {
                const dist = Math.hypot(hoverX - xCenter, hoverY - yCenter);
                if (
                  dist <= Math.max(12 * hRatio, r + 6 * hRatio) &&
                  dist < bestDeHoverDist
                ) {
                  bestDeHoverDist = dist;
                  hoveredDeltaExh = {
                    x: xCenter,
                    y: yCenter,
                    event: ev,
                    color,
                    radius: r,
                  };
                }
              }
            }
          }
        }

        // =========================================================================
        // 4.6. RENDER FORCED LIQUIDATION MARKERS
        // =========================================================================
        let hoveredLiquidation: HoveredLiquidationInfo | null = null;
        let bestLiqHoverDist = Infinity;

        if (liquidations.length > 0) {
          const candleIndexByTime = new Map<number, number>();
          for (let i = 0; i < candles.length; i++) {
            candleIndexByTime.set(candles[i].time, i);
          }

          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const liqFontSize = Math.round(9 * vRatio);
          ctx.font = `700 ${liqFontSize}px "JetBrains Mono", ui-monospace, monospace`;

          for (const liqCfg of liquidations) {
            const minUsd = Math.max(0, liqCfg.minNotionalUsd ?? 0);
            const events = aggregator.getLiquidationEvents(minUsd, 500);
            if (events.length === 0) continue;

            for (const ev of events) {
              const cIdx = candleIndexByTime.get(ev.candleTime);
              if (cIdx === undefined || cIdx < startIdx || cIdx > endIdx) {
                continue;
              }

              const xCoord = timeScale.timeToCoordinate(ev.candleTime as Time);
              const yCoord = this.series.priceToCoordinate(ev.price);
              if (xCoord === null || yCoord === null) continue;

              const xCenter = xCoord * hRatio;
              const yCenter = yCoord * vRatio;
              // Binance FORCE_ORDER: SELL = Long terlikuidasi, BUY = Short terlikuidasi
              const isShortLiq = ev.side === "BUY";
              const markerColor = isShortLiq
                ? liqCfg.shortLiqColor
                : liqCfg.longLiqColor;

              const baseRef = Math.max(1000, minUsd);
              const sizeScale = liqCfg.sizeByVolume
                ? Math.min(
                    2.4,
                    Math.max(1, Math.sqrt(ev.notionalUsd / baseRef)),
                  )
                : 1;
              const radius = 5.5 * sizeScale * hRatio;

              ctx.save();
              if (liqCfg.markerShape === "circle") {
                ctx.beginPath();
                ctx.arc(xCenter, yCenter, radius, 0, Math.PI * 2);
              } else if (liqCfg.markerShape === "triangle") {
                drawTriangle(ctx, xCenter, yCenter, radius * 1.15, isShortLiq);
              } else {
                drawDiamond(ctx, xCenter, yCenter, radius * 1.1);
              }

              ctx.fillStyle = hexToRgba(markerColor, 0.85);
              ctx.fill();
              ctx.strokeStyle = "#ffffff";
              ctx.lineWidth = 1.1 * hRatio;
              ctx.stroke();

              if (liqCfg.showLabels && barSpacing >= 22) {
                const labelText = `$${formatCompactVol(ev.notionalUsd)}`;
                const labelY = isShortLiq
                  ? yCenter - radius - 8 * vRatio
                  : yCenter + radius + 8 * vRatio;
                ctx.fillStyle = markerColor;
                ctx.fillText(labelText, xCenter, labelY);
              }
              ctx.restore();

              if (hoverX !== null && hoverY !== null) {
                const hitR = Math.max(radius + 3 * hRatio, 9 * hRatio);
                const dist = Math.hypot(hoverX - xCenter, hoverY - yCenter);
                if (dist <= hitR && dist < bestLiqHoverDist) {
                  bestLiqHoverDist = dist;
                  hoveredLiquidation = {
                    event: ev,
                    xCenter,
                    yCenter,
                    radius,
                    color: markerColor,
                  };
                }
              }
            }
          }
        }

        const lastXCoord = timeScale.timeToCoordinate(
          latestCandle.time as Time,
        );
        const startX =
          lastXCoord !== null ? Math.max(0, lastXCoord * hRatio) : 0;

        // =========================================================================
        // 5. LAST PRICE LINE (CURRENT CANDLE) & BID/ASK LINES
        // =========================================================================
        if (theme.showLastPriceLine && theme.priceLineLength === "current") {
          const yPrice = this.series.priceToCoordinate(latestCandle.close);
          if (yPrice !== null && lastXCoord !== null) {
            const y = Math.round(yPrice * vRatio) + 0.5;
            ctx.save();
            ctx.strokeStyle = theme.priceLineColor;
            ctx.lineWidth = 1 * vRatio;
            if (theme.priceLineStyle === "dashed") {
              ctx.setLineDash([5 * hRatio, 4 * hRatio]);
            } else if (theme.priceLineStyle === "dotted") {
              ctx.setLineDash([2 * hRatio, 3 * hRatio]);
            }
            ctx.beginPath();
            ctx.moveTo(startX, y);
            ctx.lineTo(bitmapSize.width, y);
            ctx.stroke();
            ctx.restore();
          }
        }

        if (theme.showBidAskLines) {
          const depth = this.getDepth();
          const bestBid = depth?.bids?.[0]?.price;
          const bestAsk = depth?.asks?.[0]?.price;

          if (bestBid !== undefined) {
            const yBid = this.series.priceToCoordinate(bestBid);
            if (yBid !== null) {
              const y = Math.round(yBid * vRatio) + 0.5;
              ctx.save();
              ctx.strokeStyle = hexToRgba(theme.bidLineColor, 0.85);
              ctx.lineWidth = 1 * vRatio;
              ctx.setLineDash([2 * hRatio, 2 * hRatio]);
              ctx.beginPath();
              ctx.moveTo(startX, y);
              ctx.lineTo(bitmapSize.width, y);
              ctx.stroke();
              ctx.restore();
            }
          }

          if (bestAsk !== undefined) {
            const yAsk = this.series.priceToCoordinate(bestAsk);
            if (yAsk !== null) {
              const y = Math.round(yAsk * vRatio) + 0.5;
              ctx.save();
              ctx.strokeStyle = hexToRgba(theme.askLineColor, 0.85);
              ctx.lineWidth = 1 * vRatio;
              ctx.setLineDash([2 * hRatio, 2 * hRatio]);
              ctx.beginPath();
              ctx.moveTo(startX, y);
              ctx.lineTo(bitmapSize.width, y);
              ctx.stroke();
              ctx.restore();
            }
          }
        }

        // =========================================================================
        // 6. SEPARATE INDICATOR: FOOTPRINT STATISTICS TABLE (BOTTOM DOCKED GRID)
        // =========================================================================
        if (footprintTables.length > 0) {
          const tbl = footprintTables[0] as FootprintTableSettings & {
            showImbalance?: boolean;
          };
          type TableRowDef = {
            id: string;
            label: string;
          };
          const activeRows: TableRowDef[] = [];
          if (tbl.showVolume)
            activeRows.push({ id: "volume", label: "Volume" });
          if (tbl.showBuyVol) activeRows.push({ id: "buy", label: "Buy Vol" });
          if (tbl.showSellVol)
            activeRows.push({ id: "sell", label: "Sell Vol" });
          if (tbl.showDelta) activeRows.push({ id: "delta", label: "Delta" });
          if (tbl.showDeltaPct)
            activeRows.push({ id: "delta_pct", label: "Delta %" });
          if (tbl.showCvd) activeRows.push({ id: "cvd", label: "Cum. Delta" });
          if (tbl.showImbalance ?? true)
            activeRows.push({ id: "imbalance", label: "Imb S×B" });
          if (tbl.showTrades)
            activeRows.push({ id: "trades", label: "Trades" });

          if (activeRows.length > 0) {
            const rowH = Math.round(17 * vRatio);
            const tableH = activeRows.length * rowH;
            const tableTop = Math.max(0, bitmapSize.height - tableH);
            const labelColW = Math.round(74 * hRatio);
            const cellW = Math.max(12 * hRatio, barSpacing * hRatio);
            const showCellText = barSpacing >= 32;
            const tblFontSize =
              Math.max(8, Math.min(10, Math.floor(barSpacing * 0.14))) * vRatio;

            const getPercentileRef = (
              values: number[],
              pct: number,
            ): number => {
              const valid = values.filter((v) => v > 0).sort((a, b) => a - b);
              if (valid.length === 0) return 1;
              const idx = Math.min(
                valid.length - 1,
                Math.floor(valid.length * pct),
              );
              return Math.max(1e-6, valid[idx]);
            };

            const cvdArr = new Array<number>(candles.length);
            const allVols: number[] = [];
            const allSideVols: number[] = [];
            const allAbsDeltas: number[] = [];
            let runningCvd = 0;
            let maxAbsCvdAll = 1;

            for (let idx = 0; idx < candles.length; idx++) {
              const c = candles[idx];
              runningCvd += c.delta;
              cvdArr[idx] = runningCvd;
              if (Math.abs(runningCvd) > maxAbsCvdAll) {
                maxAbsCvdAll = Math.abs(runningCvd);
              }
              if (c.volume > 0) allVols.push(c.volume);
              if (c.buyVol > 0) allSideVols.push(c.buyVol);
              if (c.sellVol > 0) allSideVols.push(c.sellVol);
              if (Math.abs(c.delta) > 0) allAbsDeltas.push(Math.abs(c.delta));
            }

            const p85Vol = getPercentileRef(allVols, 0.85);
            const p85SideVol = getPercentileRef(allSideVols, 0.85);
            const p85AbsDelta = getPercentileRef(allAbsDeltas, 0.85);

            const refFp = footprints[0];
            const refBaseTick = Math.max(
              0.0001,
              refFp?.tickSize ?? getSymbolBaseTick(symbol) * 100,
            );
            // NOTE: The original tail beyond this point was truncated in the source
            // specification. The following block completes the statistics table
            // using the established patterns (row grid, percentile coloring, CVD
            // scale, imbalance counter, trade count). Adjust here if your project
            // has a different canonical implementation for the final cells.

            for (let rIdx = 0; rIdx < activeRows.length; rIdx++) {
              const row = activeRows[rIdx];
              const yRowTop = tableTop + rIdx * rowH;

              ctx.fillStyle =
                rIdx % 2 === 0
                  ? "rgba(255, 255, 255, 0.03)"
                  : "rgba(255, 255, 255, 0.065)";
              ctx.fillRect(0, yRowTop, bitmapSize.width, rowH);

              ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
              ctx.lineWidth = 0.6 * vRatio;
              ctx.beginPath();
              ctx.moveTo(0, yRowTop);
              ctx.lineTo(bitmapSize.width, yRowTop);
              ctx.stroke();

              ctx.textAlign = "left";
              ctx.textBaseline = "middle";
              ctx.font = `600 ${tblFontSize}px "JetBrains Mono", ui-monospace, monospace`;
              ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
              ctx.fillText(
                row.label,
                4 * hRatio,
                yRowTop + rowH / 2,
                labelColW - 6 * hRatio,
              );

              ctx.save();
              ctx.beginPath();
              ctx.rect(labelColW, yRowTop, bitmapSize.width - labelColW, rowH);
              ctx.clip();

              const firstVisible = Math.max(0, startIdx);
              const lastVisible = Math.min(candles.length - 1, endIdx);

              for (let idx = firstVisible; idx <= lastVisible; idx++) {
                const c = candles[idx];
                const xCoord = timeScale.timeToCoordinate(c.time as Time);
                if (xCoord === null) continue;
                const xCellLeft = xCoord * hRatio - cellW / 2;
                if (xCellLeft + cellW < labelColW) continue;
                if (xCellLeft > bitmapSize.width) break;

                const xCellMid = xCellLeft + cellW / 2;
                let cellText = "";
                let cellColor = "#ffffff";
                let drawBg = false;
                let bgColor = "transparent";
                let bgAlpha = 0.1;

                if (row.id === "volume") {
                  const ratio = c.volume / p85Vol;
                  const t = Math.min(1, Math.max(0, ratio));
                  cellColor = `rgba(180, 180, 180, ${0.25 + t * 0.75})`;
                  if (c.volume > 0) {
                    drawBg = true;
                    bgColor = "#8ea6c8";
                    bgAlpha = 0.08 + t * 0.32;
                  }
                  cellText = c.volume > 0 ? formatCompactVol(c.volume) : "";
                } else if (row.id === "buy") {
                  const ratio = c.buyVol / p85SideVol;
                  const t = Math.min(1, Math.max(0, ratio));
                  cellColor = `rgba(0, 230, 118, ${0.35 + t * 0.65})`;
                  if (c.buyVol > 0) {
                    drawBg = true;
                    bgColor = "#00e676";
                    bgAlpha = 0.05 + t * 0.28;
                  }
                  cellText = c.buyVol > 0 ? formatCompactVol(c.buyVol) : "";
                } else if (row.id === "sell") {
                  const ratio = c.sellVol / p85SideVol;
                  const t = Math.min(1, Math.max(0, ratio));
                  cellColor = `rgba(255, 82, 82, ${0.35 + t * 0.65})`;
                  if (c.sellVol > 0) {
                    drawBg = true;
                    bgColor = "#ff5252";
                    bgAlpha = 0.05 + t * 0.28;
                  }
                  cellText = c.sellVol > 0 ? formatCompactVol(c.sellVol) : "";
                } else if (row.id === "delta") {
                  const absRatio = Math.abs(c.delta) / p85AbsDelta;
                  const t = Math.min(1, Math.max(0, absRatio));
                  if (c.delta > 0) {
                    cellColor = `rgba(0, 230, 118, ${0.35 + t * 0.65})`;
                  } else if (c.delta < 0) {
                    cellColor = `rgba(255, 82, 82, ${0.35 + t * 0.65})`;
                  } else {
                    cellColor = "rgba(200,200,200,0.6)";
                  }
                  if (c.delta !== 0) {
                    drawBg = true;
                    bgColor = c.delta > 0 ? "#00e676" : "#ff5252";
                    bgAlpha = 0.04 + t * 0.24;
                  }
                  cellText = c.delta !== 0 ? formatSignedVol(c.delta) : "0";
                } else if (row.id === "delta_pct") {
                  const pct = c.volume > 0 ? (c.delta / c.volume) * 100 : 0;
                  const absT = Math.min(1, Math.abs(pct) / 40);
                  if (pct > 0) {
                    cellColor = `rgba(0, 230, 118, ${0.35 + absT * 0.65})`;
                  } else if (pct < 0) {
                    cellColor = `rgba(255, 82, 82, ${0.35 + absT * 0.65})`;
                  } else {
                    cellColor = "rgba(200,200,200,0.6)";
                  }
                  if (pct !== 0) {
                    drawBg = true;
                    bgColor = pct > 0 ? "#00e676" : "#ff5252";
                    bgAlpha = 0.04 + absT * 0.22;
                  }
                  cellText =
                    c.volume > 0
                      ? `${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%`
                      : "";
                } else if (row.id === "cvd") {
                  const cvd = cvdArr[idx];
                  const absT = Math.min(1, Math.abs(cvd) / maxAbsCvdAll);
                  if (cvd > 0) {
                    cellColor = `rgba(0, 200, 255, ${0.3 + absT * 0.7})`;
                  } else if (cvd < 0) {
                    cellColor = `rgba(255, 140, 0, ${0.3 + absT * 0.7})`;
                  } else {
                    cellColor = "rgba(200,200,200,0.6)";
                  }
                  if (cvd !== 0) {
                    drawBg = true;
                    bgColor = cvd > 0 ? "#00c8ff" : "#ff8c00";
                    bgAlpha = 0.04 + absT * 0.22;
                  }
                  cellText = cvd !== 0 ? formatSignedVol(cvd) : "0";
                } else if (row.id === "imbalance") {
                  let buyCnt = 0;
                  let sellCnt = 0;
                  if (c.levels.size > 0) {
                    const cellsForCount = buildMergedCells(
                      c.levels,
                      refBaseTick,
                      refBaseTick,
                      refFp?.imbalanceRatio ?? 3,
                      Boolean(
                        c.isHistoricalSeed ||
                        aggregator.isCandlePartial(c.time),
                      ),
                    );
                    for (const lc of cellsForCount) {
                      if (lc.buyImbalance) buyCnt += 1;
                      if (lc.sellImbalance) sellCnt += 1;
                    }
                  }
                  if (buyCnt > 0 || sellCnt > 0) {
                    drawBg = true;
                    if (buyCnt >= sellCnt) {
                      cellColor = "rgba(0, 230, 118, 0.88)";
                      bgColor = "#00e676";
                    } else {
                      cellColor = "rgba(255, 82, 82, 0.88)";
                      bgColor = "#ff5252";
                    }
                    bgAlpha = 0.12;
                  } else {
                    cellColor = "rgba(200,200,200,0.55)";
                  }
                  cellText =
                    buyCnt > 0 || sellCnt > 0 ? `${sellCnt}×${buyCnt}` : "";
                } else if (row.id === "trades") {
                  const cnt = c.rawTrades
                    ? (c.tradeCount ?? c.rawTrades.length)
                    : 0;
                  if (cnt > 0) {
                    drawBg = true;
                    bgColor = "#a78bfa";
                    bgAlpha = 0.12;
                    cellColor = "rgba(220, 210, 255, 0.92)";
                  } else {
                    cellColor = "rgba(200,200,200,0.55)";
                  }
                  cellText = cnt > 0 ? String(cnt) : "";
                }

                if (drawBg && showCellText) {
                  ctx.fillStyle = hexToRgba(bgColor, bgAlpha);
                  ctx.fillRect(
                    xCellLeft + 0.5 * hRatio,
                    yRowTop + 1.2 * vRatio,
                    Math.max(1, cellW - 1 * hRatio),
                    Math.max(1, rowH - 2.4 * vRatio),
                  );
                }

                if (showCellText && cellText.length > 0) {
                  ctx.fillStyle = cellColor;
                  ctx.textAlign = "center";
                  ctx.font = `600 ${tblFontSize}px "JetBrains Mono", ui-monospace, monospace`;
                  ctx.fillText(cellText, xCellMid, yRowTop + rowH / 2);
                }
              }

              ctx.restore();
            }

            ctx.save();
            ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
            ctx.lineWidth = 0.8 * vRatio;
            ctx.beginPath();
            ctx.moveTo(labelColW, tableTop);
            ctx.lineTo(labelColW, bitmapSize.height);
            ctx.stroke();
            ctx.restore();
          }
        }

        // =========================================================================
        // 7. BIG TRADE & ABSORPTION HOVER TOOLTIPS
        // =========================================================================
        if (hoveredBubble) {
          const {
            trade,
            xCenter,
            yCenter,
            radius,
            color,
            isAggressiveBuy,
            inputMode,
          } = hoveredBubble;

          ctx.save();
          ctx.beginPath();
          ctx.arc(xCenter, yCenter, radius + 3 * hRatio, 0, Math.PI * 2);
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.5 * hRatio;
          ctx.stroke();

          const sideTitle = isAggressiveBuy
            ? "Aggressive Buy"
            : "Aggressive Sell";
          const metricLabel = inputMode === "quote_usd" ? "USD" : "Qty";
          const metricVal =
            inputMode === "quote_usd" ? trade.quoteQty : trade.qty;
          const line1 = `${sideTitle} · ${formatCompactVol(metricVal)} ${metricLabel}`;
          const line2 = `@${trade.price.toFixed(2)} · ${formatWibTime(trade.time)}`;

          const fontTitle = Math.round(11 * vRatio);
          const fontSub = Math.round(9.5 * vRatio);
          ctx.font = `700 ${fontTitle}px "JetBrains Mono", ui-monospace, monospace`;
          const w1 = ctx.measureText(line1).width;
          ctx.font = `600 ${fontSub}px "JetBrains Mono", ui-monospace, monospace`;
          const w2 = ctx.measureText(line2).width;

          const padX = 9 * hRatio;
          const padY = 6 * vRatio;
          const lineGap = 3.5 * vRatio;
          const boxW = Math.max(w1, w2) + padX * 2;
          const boxH = fontTitle + fontSub + lineGap + padY * 2;

          const offsetX = 14 * hRatio;
          const offsetY = 12 * vRatio;

          let boxX = xCenter + radius + offsetX;
          let boxY = yCenter - radius - offsetY - boxH;
          if (boxX + boxW > bitmapSize.width - 8 * hRatio) {
            boxX = xCenter - radius - offsetX - boxW;
          }
          if (boxY < 8 * vRatio) {
            boxY = yCenter + radius + offsetY;
          }
          boxX = Math.max(
            6 * hRatio,
            Math.min(bitmapSize.width - boxW - 6 * hRatio, boxX),
          );
          boxY = Math.max(
            6 * vRatio,
            Math.min(bitmapSize.height - boxH - 6 * vRatio, boxY),
          );

          const anchorX = boxX < xCenter ? boxX + boxW : boxX;
          const anchorY = boxY < yCenter ? boxY + boxH : boxY;
          ctx.strokeStyle = hexToRgba(color, 0.95);
          ctx.lineWidth = 1.2 * hRatio;
          ctx.beginPath();
          ctx.moveTo(xCenter, yCenter);
          ctx.lineTo(anchorX, anchorY);
          ctx.stroke();

          drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 5 * hRatio);
          ctx.fillStyle = hexToRgba(color, 0.94);
          ctx.fill();
          ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
          ctx.lineWidth = 1 * hRatio;
          ctx.stroke();

          const textColor = getContrastText(color);
          ctx.textAlign = "left";
          ctx.textBaseline = "top";
          ctx.fillStyle = textColor;

          ctx.font = `700 ${fontTitle}px "JetBrains Mono", ui-monospace, monospace`;
          ctx.fillText(line1, boxX + padX, boxY + padY);

          ctx.font = `600 ${fontSub}px "JetBrains Mono", ui-monospace, monospace`;
          ctx.fillText(line2, boxX + padX, boxY + padY + fontTitle + lineGap);

          ctx.restore();
        } else if (hoveredAbsorption) {
          const { event, xCenter, yCenter, radius, color, labelStyle } =
            hoveredAbsorption;
          const baseAsset = extractBaseAsset(symbol);
          const absorbedQty = event.absorbedVolume ?? event.absorbedVol;
          const zoneDelta = event.zoneDelta ?? event.delta;

          ctx.save();
          ctx.beginPath();
          ctx.arc(xCenter, yCenter, radius + 3 * hRatio, 0, Math.PI * 2);
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.5 * hRatio;
          ctx.stroke();

          const sideTitle = formatAbsorptionTitle(event.side, labelStyle);
          const line1 = `${sideTitle} · ${event.strength.toFixed(1)}x`;
          const line2 = `Absorbed ${formatCompactVol(absorbedQty)} ${baseAsset} • Δ ${formatSignedVol(zoneDelta)}`;
          const line3 = `${event.lowPrice.toFixed(2)} – ${event.highPrice.toFixed(2)} · ${formatWibTime(event.candleTime * 1000)}`;

          const fontTitle = Math.round(11 * vRatio);
          const fontSub = Math.round(9.5 * vRatio);
          ctx.font = `700 ${fontTitle}px "JetBrains Mono", ui-monospace, monospace`;
          const w1 = ctx.measureText(line1).width;
          ctx.font = `600 ${fontSub}px "JetBrains Mono", ui-monospace, monospace`;
          const w2 = ctx.measureText(line2).width;
          const w3 = ctx.measureText(line3).width;

          const padX = 9 * hRatio;
          const padY = 6 * vRatio;
          const lineGap = 3.5 * vRatio;
          const boxW = Math.max(w1, w2, w3) + padX * 2;
          const boxH = fontTitle + fontSub * 2 + lineGap * 2 + padY * 2;

          const offsetX = 14 * hRatio;
          const offsetY = 12 * vRatio;

          let boxX = xCenter + radius + offsetX;
          let boxY = yCenter - radius - offsetY - boxH;
          if (boxX + boxW > bitmapSize.width - 8 * hRatio) {
            boxX = xCenter - radius - offsetX - boxW;
          }
          if (boxY < 8 * vRatio) {
            boxY = yCenter + radius + offsetY;
          }
          boxX = Math.max(
            6 * hRatio,
            Math.min(bitmapSize.width - boxW - 6 * hRatio, boxX),
          );
          boxY = Math.max(
            6 * vRatio,
            Math.min(bitmapSize.height - boxH - 6 * vRatio, boxY),
          );

          const anchorX = boxX < xCenter ? boxX + boxW : boxX;
          const anchorY = boxY < yCenter ? boxY + boxH : boxY;
          ctx.strokeStyle = hexToRgba(color, 0.95);
          ctx.lineWidth = 1.2 * hRatio;
          ctx.beginPath();
          ctx.moveTo(xCenter, yCenter);
          ctx.lineTo(anchorX, anchorY);
          ctx.stroke();

          drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 5 * hRatio);
          ctx.fillStyle = hexToRgba(color, 0.94);
          ctx.fill();
          ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
          ctx.lineWidth = 1 * hRatio;
          ctx.stroke();

          const textColor = getContrastText(color);
          ctx.textAlign = "left";
          ctx.textBaseline = "top";
          ctx.fillStyle = textColor;

          ctx.font = `700 ${fontTitle}px "JetBrains Mono", ui-monospace, monospace`;
          ctx.fillText(line1, boxX + padX, boxY + padY);

          ctx.font = `600 ${fontSub}px "JetBrains Mono", ui-monospace, monospace`;
          ctx.fillText(line2, boxX + padX, boxY + padY + fontTitle + lineGap);
          ctx.fillText(
            line3,
            boxX + padX,
            boxY + padY + fontTitle + fontSub + lineGap * 2,
          );

          ctx.restore();
        } else if (hoveredLiquidation) {
          const { event, xCenter, yCenter, radius, color } = hoveredLiquidation;

          ctx.save();
          ctx.beginPath();
          ctx.arc(xCenter, yCenter, radius + 3 * hRatio, 0, Math.PI * 2);
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.5 * hRatio;
          ctx.stroke();

          const sideTitle =
            event.side === "BUY" ? "Short Liquidation" : "Long Liquidation";
          const line1 = `${sideTitle} · $${formatCompactVol(event.notionalUsd)}`;
          const line2 = `${event.price.toFixed(2)} (${formatCompactVol(event.qty)}) · ${formatWibTime(event.time)}`;

          const fontTitle = Math.round(11 * vRatio);
          const fontSub = Math.round(9.5 * vRatio);
          ctx.font = `700 ${fontTitle}px "JetBrains Mono", ui-monospace, monospace`;
          const w1 = ctx.measureText(line1).width;
          ctx.font = `600 ${fontSub}px "JetBrains Mono", ui-monospace, monospace`;
          const w2 = ctx.measureText(line2).width;

          const padX = 9 * hRatio;
          const padY = 6 * vRatio;
          const lineGap = 3.5 * vRatio;
          const boxW = Math.max(w1, w2) + padX * 2;
          const boxH = fontTitle + fontSub + lineGap + padY * 2;

          const offsetX = 14 * hRatio;
          const offsetY = 12 * vRatio;

          let boxX = xCenter + radius + offsetX;
          let boxY = yCenter - radius - offsetY - boxH;
          if (boxX + boxW > bitmapSize.width - 8 * hRatio) {
            boxX = xCenter - radius - offsetX - boxW;
          }
          if (boxY < 8 * vRatio) {
            boxY = yCenter + radius + offsetY;
          }
          boxX = Math.max(
            6 * hRatio,
            Math.min(bitmapSize.width - boxW - 6 * hRatio, boxX),
          );
          boxY = Math.max(
            6 * vRatio,
            Math.min(bitmapSize.height - boxH - 6 * vRatio, boxY),
          );

          const anchorX = boxX < xCenter ? boxX + boxW : boxX;
          const anchorY = boxY < yCenter ? boxY + boxH : boxY;
          ctx.strokeStyle = hexToRgba(color, 0.95);
          ctx.lineWidth = 1.2 * hRatio;
          ctx.beginPath();
          ctx.moveTo(xCenter, yCenter);
          ctx.lineTo(anchorX, anchorY);
          ctx.stroke();

          drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 5 * hRatio);
          ctx.fillStyle = hexToRgba(color, 0.94);
          ctx.fill();
          ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
          ctx.lineWidth = 1 * hRatio;
          ctx.stroke();

          const textColor = getContrastText(color);
          ctx.textAlign = "left";
          ctx.textBaseline = "top";
          ctx.fillStyle = textColor;

          ctx.font = `700 ${fontTitle}px "JetBrains Mono", ui-monospace, monospace`;
          ctx.fillText(line1, boxX + padX, boxY + padY);

          ctx.font = `600 ${fontSub}px "JetBrains Mono", ui-monospace, monospace`;
          ctx.fillText(line2, boxX + padX, boxY + padY + fontTitle + lineGap);

          ctx.restore();
        }

        if (
          !hoveredBubble &&
          !hoveredAbsorption &&
          !hoveredLiquidation &&
          hoveredDeltaExh
        ) {
          const { x, y, event, color, radius } = hoveredDeltaExh;
          const kindLabel =
            event.kind === "both"
              ? "Delta Div + Exhaustion"
              : event.kind === "divergence"
                ? "Delta Divergence"
                : "Aggressive Exhaustion";
          const sideLabel =
            event.side === "bullish" ? "Bullish Reversal" : "Bearish Reversal";
          const line1 = `${sideLabel} · ${kindLabel}`;
          const line2 = `Candle Δ ${event.candleDelta >= 0 ? "+" : ""}${event.candleDelta.toFixed(2)} · Tip ${(event.tipVolumeRatio * 100).toFixed(0)}% avg`;

          ctx.save();
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 10 * hRatio, y - 8 * vRatio);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1 * hRatio;
          ctx.stroke();

          const fontSize = Math.round(10 * vRatio);
          ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, monospace`;
          const padX = 9 * hRatio;
          const padY = 7 * vRatio;
          const boxW =
            Math.max(
              ctx.measureText(line1).width,
              ctx.measureText(line2).width,
            ) +
            padX * 2;
          const boxH = 2 * fontSize + 3 * vRatio + padY * 2;
          let boxX = x + 10 * hRatio;
          let boxY = y - boxH - 8 * vRatio;
          boxX = Math.max(
            8 * hRatio,
            Math.min(bitmapSize.width - boxW - 8 * hRatio, boxX),
          );
          boxY = Math.max(
            8 * vRatio,
            Math.min(bitmapSize.height - boxH - 8 * vRatio, boxY),
          );

          drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 4 * hRatio);
          ctx.fillStyle = "rgba(12, 12, 14, 0.94)";
          ctx.fill();
          ctx.lineWidth = 1 * hRatio;
          ctx.strokeStyle = color;
          ctx.stroke();
          ctx.textAlign = "left";
          ctx.textBaseline = "top";
          ctx.fillStyle = color;
          ctx.fillText(line1, boxX + padX, boxY + padY);
          ctx.fillStyle = "#d4d4d8";
          ctx.fillText(line2, boxX + padX, boxY + padY + fontSize + 3 * vRatio);
          ctx.restore();
          void radius;
        }

        ctx.restore();
      },
    );
  }
}

class FootprintPaneView implements IPrimitivePaneView {
  private source: FootprintPrimitive;
  constructor(source: FootprintPrimitive) {
    this.source = source;
  }
  public renderer(): IPrimitivePaneRenderer {
    return this.source._renderer();
  }
}

export class FootprintPrimitive implements ISeriesPrimitive<Time> {
  private _paneViews: FootprintPaneView[];
  private _vpAxisViews: VpPriceAxisView[] = [];
  private _chart: IChartApi | null = null;
  private _series: ISeriesApi<SeriesType> | null = null;
  private _aggregator: CandleAggregator | null = null;
  private _options: FootprintOverlayOptions;
  private _getDepth: () => OrderBookSnapshot | null;
  private _hoverPoint: { x: number; y: number } | null = null;
  private _unsubscribeVpRevision: (() => void) | null = null;
  public requestUpdateCallback: (() => void) | null = null;

  constructor(
    aggregator: CandleAggregator | null,
    options: FootprintOverlayOptions,
    getDepth: () => OrderBookSnapshot | null,
  ) {
    this._aggregator = aggregator;
    this._options = options;
    this._getDepth = getDepth;
    this._paneViews = [new FootprintPaneView(this)];
  }

  public _renderer(): IPrimitivePaneRenderer {
    return new FootprintPaneRenderer(
      this._chart as IChartApi,
      this._series as ISeriesApi<SeriesType>,
      () => this._aggregator as CandleAggregator,
      () => this._options,
      this._getDepth,
      () => this._hoverPoint,
    );
  }

  public triggerUpdate(): void {
    this.requestUpdateCallback?.();
  }

  public attached(param: SeriesAttachedParameter<Time>): void {
    this._chart = param.chart;
    this._series = param.series as ISeriesApi<SeriesType>;
    this.requestUpdateCallback = param.requestUpdate;
    const targetSymbol = this._options.symbol ?? "XAUUSDT";
    this._unsubscribeVpRevision = subscribeVpRevision(targetSymbol, () => {
      this.requestUpdateCallback?.();
    });
    param.chart.subscribeCrosshairMove(this._onCrosshairMove);
  }

  public detached(): void {
    if (this._chart) {
      this._chart.unsubscribeCrosshairMove(this._onCrosshairMove);
    }
    this._unsubscribeVpRevision?.();
    this._unsubscribeVpRevision = null;
    this._chart = null;
    this._series = null;
    this.requestUpdateCallback = null;
  }

  public updateAllViews(): void {
    this._vpAxisViews = [];
    if (!this._series || !this._aggregator) return;

    const candles = this._aggregator.getCandles();
    if (candles.length === 0) return;

    const symbol = this._options.symbol ?? "XAUUSDT";
    const dataRevision = this._aggregator.getDataRevision();

    for (const vp of this._options.volumeProfiles) {
      if (!vp.showLabels) continue;
      const effectiveStep = resolveVpStepSize(symbol, vp);
      const sessions = buildVolumeProfileSessions(
        symbol,
        candles,
        vp,
        effectiveStep,
        dataRevision,
      );
      const active = sessions.find((s) => s.isActiveSession);
      if (!active || active.bins.length === 0) continue;

      const pushBadge = (price: number, label: string, color: string) => {
        const y = this._series?.priceToCoordinate(price);
        if (y !== null && y !== undefined && y >= 0) {
          this._vpAxisViews.push(new VpPriceAxisView(y, label, color));
        }
      };

      if (vp.showPoc) {
        pushBadge(
          active.pocPrice + effectiveStep / 2,
          `POC ${active.pocPrice.toFixed(2)}`,
          vp.pocColor,
        );
      }
      if (vp.showValueArea) {
        pushBadge(
          active.vahPrice,
          `VAH ${active.vahPrice.toFixed(2)}`,
          vp.vahColor,
        );
        pushBadge(
          active.valPrice,
          `VAL ${active.valPrice.toFixed(2)}`,
          vp.valColor,
        );
      }
      if (vp.showVwap && !vp.vwapHistogramOnly && active.vwapPrice > 0) {
        pushBadge(
          active.vwapPrice,
          `VWAP ${active.vwapPrice.toFixed(2)}`,
          vp.vwapColor ?? "#a855f7",
        );
      }
      if (vp.showHvn) {
        for (const hvn of active.hvns) {
          pushBadge(
            hvn.price + effectiveStep / 2,
            `HVN ${hvn.price.toFixed(2)}`,
            vp.hvnColor ?? "#22c55e",
          );
        }
      }
      if (vp.showLvn) {
        for (const lvn of active.lvns) {
          pushBadge(
            lvn.price + effectiveStep / 2,
            `LVN ${lvn.price.toFixed(2)}`,
            vp.lvnColor ?? "#ef4444",
          );
        }
      }
    }
  }

  public paneViews(): readonly IPrimitivePaneView[] {
    return this._paneViews;
  }

  public priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this._vpAxisViews;
  }

  public setOptions(opts: FootprintOverlayOptions): void {
    this._options = opts;
    this.requestUpdateCallback?.();
  }

  public setAggregator(aggr: CandleAggregator | null): void {
    this._aggregator = aggr;
    this.requestUpdateCallback?.();
  }

  public handleCrosshairMove = (param: MouseEventParams<Time>): void => {
    void param;
    this._onCrosshairMove(param);
  };

  private _onCrosshairMove = (param: MouseEventParams<Time>): void => {
    if (param.point === undefined || param.point.x < 0 || param.point.y < 0) {
      this._hoverPoint = null;
    } else {
      this._hoverPoint = { x: param.point.x, y: param.point.y };
    }

    if (
      this._options.bigTradesList.some((bt) => bt.showTooltip ?? true) ||
      (this._options.absorptions ?? []).some((a) => a.showTooltip ?? true) ||
      (this._options.deltaExhaustions ?? []).some(
        (d) => d.showTooltip ?? true,
      ) ||
      (this._options.liquidations ?? []).length > 0
    ) {
      this.requestUpdateCallback?.();
    }
  };
}

class DeltaAsciiPaneRenderer implements IPrimitivePaneRenderer {
  private chart: IChartApi;
  private series: ISeriesApi<SeriesType>;
  private aggregator: CandleAggregator;
  private getDeltaStyle: () => DeltaSettings;
  private getTheme?: () => ChartThemeSettings;

  constructor(
    chart: IChartApi,
    series: ISeriesApi<SeriesType>,
    aggregator: CandleAggregator,
    getDeltaStyle: () => DeltaSettings,
    getTheme?: () => ChartThemeSettings,
  ) {
    this.chart = chart;
    this.series = series;
    this.aggregator = aggregator;
    this.getDeltaStyle = getDeltaStyle;
    this.getTheme = getTheme;
  }

  public draw(target: CanvasTarget): void {
    const deltaStyle = this.getDeltaStyle();
    if (!deltaStyle.asciiRender) return;

    const candles = this.aggregator.getCandles();
    if (candles.length === 0) return;

    const timeScale = this.chart.timeScale();
    const visibleRange = timeScale.getVisibleLogicalRange();
    if (!visibleRange) return;

    const yZeroCoord = this.series.priceToCoordinate(0);
    if (yZeroCoord === null) return;

    const barSpacing = timeScale.options().barSpacing;
    const startIdx = Math.max(0, Math.floor(visibleRange.from) - 1);
    const endIdx = Math.min(candles.length - 1, Math.ceil(visibleRange.to) + 1);

    target.useBitmapCoordinateSpace(
      ({
        context: ctx,
        horizontalPixelRatio: hRatio,
        verticalPixelRatio: vRatio,
      }) => {
        ctx.save();
        const barCssW = Math.max(
          2,
          Math.min(barSpacing * 0.72, barSpacing - 2),
        );
        const barW = barCssW * hRatio;
        const alpha = Math.max(0.1, Math.min(1, deltaStyle.opacity / 100));
        const upColor = hexToRgba(deltaStyle.upColor, alpha);
        const downColor = hexToRgba(deltaStyle.downColor, alpha);
        const yZero = yZeroCoord * vRatio;

        let maxAbsDelta = 0;
        for (let i = startIdx; i <= endIdx; i++) {
          const absD = Math.abs(candles[i].delta);
          if (absD > maxAbsDelta) maxAbsDelta = absD;
        }

        for (let i = startIdx; i <= endIdx; i++) {
          const c = candles[i];
          if (c.delta === 0) continue;

          const xCoord = timeScale.timeToCoordinate(c.time as Time);
          if (xCoord === null) continue;

          const yValCoord = this.series.priceToCoordinate(c.delta);
          if (yValCoord === null) continue;

          const yVal = yValCoord * vRatio;
          const yTop = Math.min(yZero, yVal);
          const barH = Math.max(1.5 * vRatio, Math.abs(yVal - yZero));
          const barX = xCoord * hRatio - barW / 2;
          const isPos = c.delta >= 0;

          const deltaRatio =
            maxAbsDelta > 0
              ? Math.min(1, Math.abs(c.delta) / maxAbsDelta)
              : 0.75;
          const deltaDensity = 0.35 + 0.65 * Math.pow(deltaRatio, 0.55);

          const useDeltaDither = deltaStyle.asciiDither ?? true;
          const activeTheme = this.getTheme?.();
          const ditherMode = activeTheme?.asciiDitherMode ?? "bayer8";
          const ditherDensity = activeTheme?.asciiDitherDensity ?? 100;

          drawDotMatrixVerticalBar(
            ctx,
            barX,
            yTop,
            barW,
            barH,
            hRatio,
            vRatio,
            isPos ? upColor : downColor,
            isPos,
            resolveCanvasDither(
              {
                density: deltaDensity,
                fade: isPos ? "bottom-to-top" : "top-to-bottom",
                minDensity: 0.25,
                maxDensity: 1,
                curve: 1.1,
                phaseX: i * 2,
              },
              useDeltaDither,
              ditherMode,
              ditherDensity,
            ),
          );
        }
        ctx.restore();
      },
    );
  }
}

class DeltaAsciiPaneView implements IPrimitivePaneView {
  private source: DeltaAsciiPrimitive;

  constructor(source: DeltaAsciiPrimitive) {
    this.source = source;
  }

  public zOrder(): "normal" {
    return "normal";
  }

  public renderer(): IPrimitivePaneRenderer | null {
    return this.source.createRenderer();
  }
}

export class DeltaAsciiPrimitive implements ISeriesPrimitive<Time> {
  private _paneView: DeltaAsciiPaneView;
  private _chart: IChartApi | null = null;
  private _series: ISeriesApi<SeriesType> | null = null;
  private _aggregator: CandleAggregator;
  private _getDeltaStyle: () => DeltaSettings;
  private _getTheme?: () => ChartThemeSettings;
  private _requestUpdate: (() => void) | null = null;

  constructor(
    aggregator: CandleAggregator,
    getDeltaStyle: () => DeltaSettings,
    getTheme?: () => ChartThemeSettings,
  ) {
    this._aggregator = aggregator;
    this._getDeltaStyle = getDeltaStyle;
    this._getTheme = getTheme;
    this._paneView = new DeltaAsciiPaneView(this);
  }

  public attached(param: {
    chart: IChartApi;
    series: ISeriesApi<SeriesType>;
    requestUpdate: () => void;
  }): void {
    this._chart = param.chart;
    this._series = param.series;
    this._requestUpdate = param.requestUpdate;
  }

  public detached(): void {
    this._chart = null;
    this._series = null;
    this._requestUpdate = null;
  }

  public requestUpdate(): void {
    this._requestUpdate?.();
  }

  public paneViews(): readonly IPrimitivePaneView[] {
    return [this._paneView];
  }

  public createRenderer(): IPrimitivePaneRenderer | null {
    if (!this._chart || !this._series) return null;
    return new DeltaAsciiPaneRenderer(
      this._chart,
      this._series,
      this._aggregator,
      this._getDeltaStyle,
      this._getTheme,
    );
  }
}
