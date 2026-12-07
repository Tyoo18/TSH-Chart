import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  MouseEventParams,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";
import { CandleAggregator } from "../core/CandleAggregator";
import type {
  AggTrade,
  BigTradesSettings,
  ChartThemeSettings,
  FootprintCandle,
  FootprintCell,
  FootprintSettings,
  OrderBookSnapshot,
  VolumeProfilePeriod,
  VolumeProfileSettings,
  VwapPeriod,
  VwapSettings,
} from "../types/market";

type CanvasTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export const FOOTPRINT_ZOOM_MIN_SPACING = 18;
export const FOOTPRINT_TEXT_MIN_SPACING = 44;

export interface FootprintOverlayOptions {
  footprints: FootprintSettings[];
  bigTradesList: BigTradesSettings[];
  volumeProfiles: VolumeProfileSettings[];
  vwaps: VwapSettings[];
  theme: ChartThemeSettings;
}

interface HoveredBubbleInfo {
  trade: AggTrade;
  xCenter: number;
  yCenter: number;
  radius: number;
  color: string;
  isAggressiveBuy: boolean;
  inputMode: "base" | "quote_usd";
}

interface VpBin {
  price: number;
  buyVol: number;
  sellVol: number;
  totalVol: number;
  delta: number;
}

interface VpSession {
  key: string;
  startIdx: number;
  endIdx: number;
  bins: VpBin[];
  pocPrice: number;
  vahPrice: number;
  valPrice: number;
  maxTotalVol: number;
  maxSideVol: number;
  maxAbsDelta: number;
  isActiveSession: boolean;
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

function buildMergedCells(
  levels: Map<number, FootprintCell>,
  tickSize: number,
  stepSize: number,
  imbalanceRatio: number,
  isHistoricalSeed: boolean,
): FootprintCell[] {
  const decimals = stepSize < 1 ? Math.ceil(-Math.log10(stepSize)) : 0;
  const grouped = new Map<number, FootprintCell>();

  for (const cell of levels.values()) {
    const rawBin =
      Math.floor((cell.price + tickSize * 0.0001) / stepSize) * stepSize;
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
          (!isHistoricalSeed && below.sellVol === 0))
      ) {
        curr.buyImbalance = true;
      }
      if (
        below.sellVol > 0 &&
        ((curr.buyVol > 0 && below.sellVol >= curr.buyVol * imbalanceRatio) ||
          (!isHistoricalSeed && curr.buyVol === 0))
      ) {
        below.sellImbalance = true;
      }
    }
  }

  return sorted;
}

function buildVolumeProfileSessions(
  candles: FootprintCandle[],
  vp: VolumeProfileSettings,
  stepSize: number,
): VpSession[] {
  if (candles.length === 0) return [];

  const decimals = stepSize < 1 ? Math.ceil(-Math.log10(stepSize)) : 0;
  const rawSessions: Array<{
    key: string;
    startIdx: number;
    endIdx: number;
    binMap: Map<number, VpBin>;
  }> = [];

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const key = getSessionKey(c.time, vp.period);
    let current = rawSessions[rawSessions.length - 1];
    if (!current || current.key !== key) {
      current = {
        key,
        startIdx: i,
        endIdx: i,
        binMap: new Map<number, VpBin>(),
      };
      rawSessions.push(current);
    }
    current.endIdx = i;

    if (c.levels.size > 0) {
      for (const cell of c.levels.values()) {
        const rawBin =
          Math.floor((cell.price + stepSize * 0.0001) / stepSize) * stepSize;
        const price = Number(rawBin.toFixed(decimals));
        let bin = current.binMap.get(price);
        if (!bin) {
          bin = { price, buyVol: 0, sellVol: 0, totalVol: 0, delta: 0 };
          current.binMap.set(price, bin);
        }
        bin.buyVol += cell.buyVol;
        bin.sellVol += cell.sellVol;
        bin.totalVol = bin.buyVol + bin.sellVol;
        bin.delta = bin.buyVol - bin.sellVol;
      }
    } else if (c.volume > 0) {
      // Fallback distribusi OHLC untuk historical klines yang belum memiliki tick levels
      const lowBin =
        Math.floor((c.low + stepSize * 0.0001) / stepSize) * stepSize;
      const highBin =
        Math.floor((c.high + stepSize * 0.0001) / stepSize) * stepSize;
      const steps = Math.max(
        1,
        Math.min(80, Math.round((highBin - lowBin) / stepSize) + 1),
      );
      const buyPerStep = c.buyVol / steps;
      const sellPerStep = c.sellVol / steps;

      for (let s = 0; s < steps; s++) {
        const price = Number((lowBin + s * stepSize).toFixed(decimals));
        let bin = current.binMap.get(price);
        if (!bin) {
          bin = { price, buyVol: 0, sellVol: 0, totalVol: 0, delta: 0 };
          current.binMap.set(price, bin);
        }
        bin.buyVol += buyPerStep;
        bin.sellVol += sellPerStep;
        bin.totalVol = bin.buyVol + bin.sellVol;
        bin.delta = bin.buyVol - bin.sellVol;
      }
    }
  }

  return rawSessions.map((sess, sIdx) => {
    const bins = Array.from(sess.binMap.values()).sort(
      (a, b) => a.price - b.price,
    );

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
      const upVol = highIdx + 1 < bins.length ? bins[highIdx + 1].totalVol : -1;
      const downVol = lowIdx - 1 >= 0 ? bins[lowIdx - 1].totalVol : -1;

      if (upVol >= downVol && highIdx + 1 < bins.length) {
        highIdx += 1;
        accumVol += bins[highIdx].totalVol;
      } else if (lowIdx - 1 >= 0) {
        lowIdx -= 1;
        accumVol += bins[lowIdx].totalVol;
      } else {
        break;
      }
    }

    const valPrice = bins[lowIdx]?.price ?? pocPrice;
    const vahPrice = Number(
      ((bins[highIdx]?.price ?? pocPrice) + stepSize).toFixed(decimals),
    );

    return {
      key: sess.key,
      startIdx: sess.startIdx,
      endIdx: sess.endIdx,
      bins,
      pocPrice,
      vahPrice,
      valPrice,
      maxTotalVol,
      maxSideVol,
      maxAbsDelta,
      isActiveSession: sIdx === rawSessions.length - 1,
    };
  });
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
    const { theme, footprints, bigTradesList, volumeProfiles, vwaps } = opts;
    const aggregator = this.getAggregator();
    const candles = aggregator.getCandles();
    if (candles.length === 0) return;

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

        // =========================================================================
        // 1. RENDER AUTO VOLUME PROFILE (DAILY / WEEKLY / MONTHLY + 4 MODES)
        // =========================================================================
        for (const vp of volumeProfiles) {
          const baseTick = Math.max(0.0001, vp.tickSize);
          const refPrice = latestCandle.close;
          const yRef1 = this.series.priceToCoordinate(refPrice);
          const yRef2 = this.series.priceToCoordinate(refPrice + baseTick);
          const cssPxPerTick =
            yRef1 !== null && yRef2 !== null ? Math.abs(yRef1 - yRef2) : 10;
          const mergeFactor =
            cssPxPerTick > 0.05 ? Math.max(1, Math.ceil(3 / cssPxPerTick)) : 1;
          const effectiveStep = baseTick * mergeFactor;

          const sessions = buildVolumeProfileSessions(
            candles,
            vp,
            effectiveStep,
          );
          const fillAlpha = Math.max(0.08, Math.min(0.95, vp.opacity / 100));

          for (const sess of sessions) {
            if (sess.bins.length === 0) continue;

            // Cek apakah sesi terlihat atau punya Naked POC yang memanjang ke kanan
            const isVisibleInViewport =
              sess.endIdx >= startIdx && sess.startIdx <= endIdx;
            if (
              !isVisibleInViewport &&
              (!vp.extendNakedPoc || sess.isActiveSession)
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

            // Gambar batang profil jika sesi masuk viewport
            if (isVisibleInViewport && xEnd > 0 && xStart < bitmapSize.width) {
              // Garis pemisah awal sesi halus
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

              for (const bin of sess.bins) {
                const yTopCoord = this.series.priceToCoordinate(
                  bin.price + effectiveStep,
                );
                const yBotCoord = this.series.priceToCoordinate(bin.price);
                if (yTopCoord === null || yBotCoord === null) continue;

                const yTop = Math.min(yTopCoord, yBotCoord) * vRatio;
                const rawH = Math.abs(yBotCoord - yTopCoord) * vRatio;
                const rowH = Math.max(1.5, rawH - 0.8 * vRatio);

                const inVa =
                  bin.price >= sess.valPrice && bin.price < sess.vahPrice;

                if (vp.displayMode === "volume") {
                  const ratio =
                    sess.maxTotalVol > 0 ? bin.totalVol / sess.maxTotalVol : 0;
                  const barW = Math.max(2 * hRatio, maxProfileW * ratio);
                  const barX = vp.align === "right" ? xEnd - barW : xStart;

                  ctx.fillStyle = hexToRgba(
                    inVa ? vp.vaVolumeColor : vp.volumeColor,
                    inVa ? Math.min(0.95, fillAlpha + 0.14) : fillAlpha,
                  );
                  ctx.fillRect(barX, yTop, barW, rowH);
                } else if (vp.displayMode === "delta") {
                  const ratio =
                    sess.maxAbsDelta > 0
                      ? Math.abs(bin.delta) / sess.maxAbsDelta
                      : 0;
                  const barW = Math.max(2 * hRatio, maxProfileW * ratio);
                  const barX = vp.align === "right" ? xEnd - barW : xStart;

                  ctx.fillStyle = hexToRgba(
                    bin.delta >= 0 ? vp.buyColor : vp.sellColor,
                    fillAlpha + 0.1,
                  );
                  ctx.fillRect(barX, yTop, barW, rowH);
                } else if (vp.displayMode === "bid_ask") {
                  const halfW = maxProfileW / 2;
                  const axisX =
                    vp.align === "right" ? xEnd - halfW : xStart + halfW;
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
                    ctx.fillStyle = hexToRgba(vp.sellColor, fillAlpha + 0.08);
                    ctx.fillRect(axisX - sellW, yTop, sellW, rowH);
                  }
                  if (buyW > 0) {
                    ctx.fillStyle = hexToRgba(vp.buyColor, fillAlpha + 0.08);
                    ctx.fillRect(axisX + 0.5 * hRatio, yTop, buyW, rowH);
                  }
                } else {
                  // MODE 4: volume_delta_side (Total Volume + Net Delta Side-by-Side)
                  const gap = 3 * hRatio;
                  const volMaxW = Math.max(
                    12 * hRatio,
                    (maxProfileW - gap) * 0.58,
                  );
                  const deltaMaxW = Math.max(
                    10 * hRatio,
                    (maxProfileW - gap) * 0.42,
                  );

                  const volRatio =
                    sess.maxTotalVol > 0 ? bin.totalVol / sess.maxTotalVol : 0;
                  const volW = Math.max(2 * hRatio, volMaxW * volRatio);

                  const deltaRatio =
                    sess.maxAbsDelta > 0
                      ? Math.abs(bin.delta) / sess.maxAbsDelta
                      : 0;
                  const deltaW =
                    bin.delta !== 0
                      ? Math.max(2 * hRatio, deltaMaxW * deltaRatio)
                      : 0;

                  if (vp.align === "right") {
                    const volX = xEnd - volW;
                    const deltaRight = xEnd - volMaxW - gap;
                    ctx.fillStyle = hexToRgba(
                      inVa ? vp.vaVolumeColor : vp.volumeColor,
                      inVa ? Math.min(0.95, fillAlpha + 0.14) : fillAlpha,
                    );
                    ctx.fillRect(volX, yTop, volW, rowH);

                    if (deltaW > 0) {
                      ctx.fillStyle = hexToRgba(
                        bin.delta >= 0 ? vp.buyColor : vp.sellColor,
                        Math.min(0.95, fillAlpha + 0.16),
                      );
                      ctx.fillRect(deltaRight - deltaW, yTop, deltaW, rowH);
                    }
                  } else {
                    const volX = xStart;
                    const deltaX = xStart + volMaxW + gap;
                    ctx.fillStyle = hexToRgba(
                      inVa ? vp.vaVolumeColor : vp.volumeColor,
                      inVa ? Math.min(0.95, fillAlpha + 0.14) : fillAlpha,
                    );
                    ctx.fillRect(volX, yTop, volW, rowH);

                    if (deltaW > 0) {
                      ctx.fillStyle = hexToRgba(
                        bin.delta >= 0 ? vp.buyColor : vp.sellColor,
                        Math.min(0.95, fillAlpha + 0.16),
                      );
                      ctx.fillRect(deltaX, yTop, deltaW, rowH);
                    }
                  }
                }
              }

              // Garis VAH & VAL
              if (vp.showValueArea) {
                const yVahCoord = this.series.priceToCoordinate(sess.vahPrice);
                const yValCoord = this.series.priceToCoordinate(sess.valPrice);

                ctx.save();
                ctx.lineWidth = 1 * vRatio;
                ctx.setLineDash([4 * hRatio, 3 * hRatio]);
                ctx.font = `600 ${Math.round(9 * vRatio)}px "JetBrains Mono", ui-monospace, monospace`;
                ctx.textBaseline = "bottom";

                if (yVahCoord !== null) {
                  const yVah = Math.round(yVahCoord * vRatio) + 0.5;
                  ctx.strokeStyle = hexToRgba(vp.vahColor, 0.78);
                  ctx.beginPath();
                  ctx.moveTo(Math.max(0, xStart), yVah);
                  ctx.lineTo(Math.min(bitmapSize.width, xEnd), yVah);
                  ctx.stroke();

                  if (vp.showLabels && xStart >= -20) {
                    ctx.fillStyle = vp.vahColor;
                    ctx.textAlign = "left";
                    ctx.fillText(
                      `VAH ${sess.vahPrice.toFixed(2)}`,
                      Math.max(4 * hRatio, xStart + 4 * hRatio),
                      yVah - 2 * vRatio,
                    );
                  }
                }

                if (yValCoord !== null) {
                  const yVal = Math.round(yValCoord * vRatio) + 0.5;
                  ctx.strokeStyle = hexToRgba(vp.valColor, 0.78);
                  ctx.beginPath();
                  ctx.moveTo(Math.max(0, xStart), yVal);
                  ctx.lineTo(Math.min(bitmapSize.width, xEnd), yVal);
                  ctx.stroke();

                  if (vp.showLabels && xStart >= -20) {
                    ctx.fillStyle = vp.valColor;
                    ctx.textAlign = "left";
                    ctx.textBaseline = "top";
                    ctx.fillText(
                      `VAL ${sess.valPrice.toFixed(2)}`,
                      Math.max(4 * hRatio, xStart + 4 * hRatio),
                      yVal + 2 * vRatio,
                    );
                  }
                }
                ctx.restore();
              }
            }

            // Garis POC + Extend Naked POC (nPOC)
            if (vp.showPoc) {
              const yPocCoord = this.series.priceToCoordinate(
                sess.pocPrice + effectiveStep / 2,
              );
              if (yPocCoord !== null) {
                const yPoc = Math.round(yPocCoord * vRatio) + 0.5;
                let lineEndX = Math.min(bitmapSize.width, xEnd);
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

                const lineStartX = Math.max(0, xStart);
                if (lineEndX > lineStartX) {
                  ctx.save();
                  ctx.strokeStyle = vp.pocColor;
                  ctx.lineWidth = 1.5 * vRatio;
                  if (isNaked) {
                    ctx.setLineDash([5 * hRatio, 3 * hRatio]);
                  }
                  ctx.beginPath();
                  ctx.moveTo(lineStartX, yPoc);
                  ctx.lineTo(lineEndX, yPoc);
                  ctx.stroke();

                  if (vp.showLabels) {
                    ctx.font = `700 ${Math.round(9.5 * vRatio)}px "JetBrains Mono", ui-monospace, monospace`;
                    ctx.fillStyle = vp.pocColor;
                    ctx.textAlign = "left";
                    ctx.textBaseline = "bottom";
                    const tag = isNaked
                      ? `nPOC ${sess.pocPrice.toFixed(2)}`
                      : `POC ${sess.pocPrice.toFixed(2)}`;
                    ctx.fillText(
                      tag,
                      lineStartX + 4 * hRatio,
                      yPoc - 2 * vRatio,
                    );
                  }
                  ctx.restore();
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

          const sessionsPoints: VwapPoint[][] = [];
          let currentSessionKey = "";
          let currentPoints: VwapPoint[] = [];
          let cumPV = 0;
          let cumV = 0;
          let cumP2V = 0;

          for (let i = 0; i < candles.length; i++) {
            const c = candles[i];
            const sKey = getSessionKey(c.time, vwap.period);
            if (sKey !== currentSessionKey) {
              if (currentPoints.length > 0) {
                sessionsPoints.push(currentPoints);
              }
              currentSessionKey = sKey;
              currentPoints = [];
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

            if (i >= startIdx - 1 && i <= endIdx + 1) {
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
                currentPoints.push({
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
          if (currentPoints.length > 0) {
            sessionsPoints.push(currentPoints);
          }

          for (let sIdx = 0; sIdx < sessionsPoints.length; sIdx++) {
            const pts = sessionsPoints[sIdx];
            if (pts.length === 0) continue;

            // Fill area antar bands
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

            // Garis ±2σ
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

            // Garis ±1σ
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

            // Garis Utama VWAP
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

            // Label VWAP di ujung sesi terakhir
            if (sIdx === sessionsPoints.length - 1) {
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
        // 3. RENDER FOOTPRINT CLUSTERS (SPLIT BID×ASK / RIGHT / OVERLAY / LEFT)
        // =========================================================================
        if (footprints.length > 0 && barSpacing >= FOOTPRINT_ZOOM_MIN_SPACING) {
          const isDeepZoom = barSpacing >= FOOTPRINT_TEXT_MIN_SPACING;

          for (let fpIdx = 0; fpIdx < footprints.length; fpIdx++) {
            const footprint = footprints[fpIdx];
            const activeTick = Math.max(0.0001, footprint.tickSize);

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

            ctx.textBaseline = "middle";

            const isSplitBidAsk = footprint.displayMode === "bid_ask";
            const isRightMode =
              !isSplitBidAsk && footprint.position === "right";
            const isLeftMode = !isSplitBidAsk && footprint.position === "left";

            const slotMaxCss = barSpacing * 0.92;
            const thinBodyCss = Math.max(3, Math.min(5, barSpacing * 0.085));
            const candleGapCss = Math.max(2.5, Math.min(4, barSpacing * 0.055));

            const boxWidthCss = isRightMode
              ? Math.max(8, slotMaxCss - thinBodyCss - candleGapCss)
              : isLeftMode
                ? Math.min(barSpacing * 0.72, 110)
                : Math.min(slotMaxCss, 124);
            const boxWidth = boxWidthCss * hRatio;
            const halfWidth = boxWidth / 2;

            const splitSideCss = Math.max(
              6,
              (slotMaxCss - thinBodyCss - candleGapCss * 2) / 2,
            );
            const splitSideWidth = splitSideCss * hRatio;

            const fontSize =
              Math.max(
                8,
                Math.min(
                  11,
                  Math.floor(barSpacing * (isSplitBidAsk ? 0.115 : 0.14)),
                ),
              ) * vRatio;
            ctx.font = `600 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;

            for (let i = startIdx; i <= endIdx; i++) {
              const candle: FootprintCandle = candles[i];
              const xCoord = timeScale.timeToCoordinate(candle.time as Time);
              if (xCoord === null) continue;
              const xCenter = xCoord * hRatio;

              let xCandleCenter = xCenter;
              let xLeft = xCenter - halfWidth;

              const xBidRight =
                xCenter - (thinBodyCss / 2 + candleGapCss) * hRatio;
              const xAskLeft =
                xCenter + (thinBodyCss / 2 + candleGapCss) * hRatio;

              if (isSplitBidAsk) {
                xCandleCenter = xCenter;
              } else if (isRightMode) {
                const totalGroupCss = thinBodyCss + candleGapCss + boxWidthCss;
                const groupLeft = xCenter - (totalGroupCss * hRatio) / 2;
                xCandleCenter = groupLeft + (thinBodyCss * hRatio) / 2;
                xLeft = groupLeft + (thinBodyCss + candleGapCss) * hRatio;
              } else if (isLeftMode) {
                xLeft =
                  xCenter - Math.max(4, barSpacing * 0.14) * hRatio - boxWidth;
              }
              const xMidBox = xLeft + halfWidth;

              if (candle.levels.size > 0) {
                const cells = buildMergedCells(
                  candle.levels,
                  activeTick,
                  effectiveStep,
                  footprint.imbalanceRatio,
                  Boolean(candle.isHistoricalSeed),
                );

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

                    const hasSellImb =
                      cell.sellImbalance &&
                      footprint.showImbalance &&
                      cell.sellVol > 0;
                    const hasBuyImb =
                      cell.buyImbalance &&
                      footprint.showImbalance &&
                      cell.buyVol > 0;

                    if (sellBarW > 0) {
                      const sellAlpha =
                        cell.sellVol === 0 ? 0.14 : hasSellImb ? 0.78 : 0.52;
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
                        ctx.strokeStyle = hexToRgba(
                          footprint.sellImbalanceColor,
                          0.9,
                        );
                        ctx.lineWidth = 1 * hRatio;
                        ctx.strokeRect(
                          xBidRight - sellBarW,
                          yTop,
                          sellBarW,
                          rowHeight,
                        );
                      }
                    }

                    if (buyBarW > 0) {
                      const buyAlpha =
                        cell.buyVol === 0 ? 0.14 : hasBuyImb ? 0.78 : 0.52;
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
                        ctx.strokeStyle = hexToRgba(
                          footprint.buyImbalanceColor,
                          0.9,
                        );
                        ctx.lineWidth = 1 * hRatio;
                        ctx.strokeRect(xAskLeft, yTop, buyBarW, rowHeight);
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

              if ((isSplitBidAsk || isRightMode) && fpIdx === 0) {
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
                const anchorPrice =
                  summaryPos === "top" ? candle.high : candle.low;
                const yAnchorCoord = this.series.priceToCoordinate(anchorPrice);

                if (yAnchorCoord !== null) {
                  const summaryFontPx = isDeepZoom
                    ? Math.max(8, Math.floor(fontSize * 0.92))
                    : Math.max(7, Math.min(9, Math.floor(barSpacing * 0.24))) *
                      vRatio;
                  const summaryLabel = isDeepZoom
                    ? `Δ ${formatSignedVol(candle.delta)}`
                    : formatSignedVol(candle.delta);
                  const summaryX = isSplitBidAsk ? xCandleCenter : xMidBox;

                  ctx.textAlign = "center";
                  ctx.textBaseline = summaryPos === "top" ? "bottom" : "top";
                  ctx.font = `600 ${summaryFontPx}px "JetBrains Mono", ui-monospace, monospace`;
                  ctx.fillStyle =
                    candle.delta >= 0
                      ? footprint.buyColor
                      : footprint.sellColor;

                  const ySummary =
                    summaryPos === "top"
                      ? yAnchorCoord * vRatio - 6 * vRatio
                      : yAnchorCoord * vRatio + 6 * vRatio;

                  ctx.fillText(summaryLabel, summaryX, ySummary);
                  ctx.textBaseline = "middle";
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

        for (const bigTrades of bigTradesList) {
          const minFilter = Math.max(0.0001, bigTrades.filterMin);
          const maxFilter =
            bigTrades.filterMax > 0 ? bigTrades.filterMax : Infinity;
          const stdScale = Math.max(0.5, bigTrades.stdDev);

          const zoneLookback = bigTrades.enableZones
            ? bigTrades.zoneBars === 0
              ? 60
              : bigTrades.zoneBars
            : 0;
          const btStartIdx = Math.max(0, startIdx - zoneLookback);

          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const btFontSize = Math.round(9.5 * vRatio);
          ctx.font = `700 ${btFontSize}px "JetBrains Mono", ui-monospace, monospace`;

          for (let i = btStartIdx; i <= endIdx; i++) {
            const candle = candles[i];
            if (!candle.rawTrades || candle.rawTrades.length === 0) continue;

            const xCoord = timeScale.timeToCoordinate(candle.time as Time);
            if (xCoord === null) continue;
            const xCenter = xCoord * hRatio;

            const qualifying: Array<{ trade: AggTrade; metric: number }> = [];
            for (const t of candle.rawTrades) {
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
        // 6. BIG TRADE HOVER TOOLTIP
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
          ctx.arc(xCenter, yCenter, radius + 2 * hRatio, 0, Math.PI * 2);
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.5 * hRatio;
          ctx.stroke();

          const sideLabel = isAggressiveBuy ? "Buy" : "Sell";
          const line1 =
            inputMode === "quote_usd"
              ? `${sideLabel} $${formatCompactVol(trade.quoteQty)} (${formatCompactVol(trade.qty)})`
              : `${sideLabel} ${formatCompactVol(trade.qty)} ($${formatCompactVol(trade.quoteQty)})`;
          const line2 = `${trade.price.toFixed(2)} · ${formatWibTime(trade.time)}`;

          const fontTitle = Math.round(11 * vRatio);
          const fontSub = Math.round(10 * vRatio);
          ctx.font = `700 ${fontTitle}px "JetBrains Mono", ui-monospace, monospace`;
          const w1 = ctx.measureText(line1).width;
          ctx.font = `600 ${fontSub}px "JetBrains Mono", ui-monospace, monospace`;
          const w2 = ctx.measureText(line2).width;

          const padX = 9 * hRatio;
          const padY = 6 * vRatio;
          const lineGap = 4 * vRatio;
          const boxW = Math.max(w1, w2) + padX * 2;
          const boxH = fontTitle + fontSub + lineGap + padY * 2;

          const offsetX = 14 * hRatio;
          const offsetY = 12 * vRatio;

          let boxX = xCenter - radius - offsetX - boxW;
          let boxY = yCenter - radius - offsetY - boxH;
          if (boxX < 8 * hRatio) {
            boxX = xCenter + radius + offsetX;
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

        ctx.restore();
      },
    );
  }
}

class FootprintPaneView implements IPrimitivePaneView {
  private rendererInstance: FootprintPaneRenderer;

  constructor(renderer: FootprintPaneRenderer) {
    this.rendererInstance = renderer;
  }

  public zOrder(): "top" {
    return "top";
  }

  public renderer(): IPrimitivePaneRenderer {
    return this.rendererInstance;
  }
}

export class FootprintPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private getAggregator: () => CandleAggregator;
  private getOptions: () => FootprintOverlayOptions;
  private getDepth: () => OrderBookSnapshot | null;
  private paneView: FootprintPaneView | null = null;
  private hoverPoint: { x: number; y: number } | null = null;
  private requestUpdateCallback?: () => void;

  constructor(
    getAggregator: () => CandleAggregator,
    getOptions: () => FootprintOverlayOptions,
    getDepth: () => OrderBookSnapshot | null,
  ) {
    this.getAggregator = getAggregator;
    this.getOptions = getOptions;
    this.getDepth = getDepth;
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
    const opts = this.getOptions();
    if (opts.bigTradesList.some((bt) => bt.showTooltip ?? true)) {
      this.requestUpdateCallback?.();
    }
  };

  public attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.requestUpdateCallback = param.requestUpdate;
    const renderer = new FootprintPaneRenderer(
      param.chart,
      param.series,
      this.getAggregator,
      this.getOptions,
      this.getDepth,
      () => this.hoverPoint,
    );
    this.paneView = new FootprintPaneView(renderer);
    param.chart.subscribeCrosshairMove(this.handleCrosshairMove);
  }

  public detached(): void {
    if (this.chart) {
      this.chart.unsubscribeCrosshairMove(this.handleCrosshairMove);
      this.chart = null;
    }
    this.paneView = null;
    this.hoverPoint = null;
    this.requestUpdateCallback = undefined;
  }

  public updateAllViews(): void {}

  public paneViews(): readonly IPrimitivePaneView[] {
    return this.paneView ? [this.paneView] : [];
  }

  public triggerUpdate(): void {
    this.requestUpdateCallback?.();
  }
}
