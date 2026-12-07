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
} from "../types/market";

type CanvasTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export const FOOTPRINT_ZOOM_MIN_SPACING = 18;
export const FOOTPRINT_TEXT_MIN_SPACING = 44;

export interface FootprintOverlayOptions {
  footprints: FootprintSettings[];
  bigTradesList: BigTradesSettings[];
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
    const { theme, footprints, bigTradesList } = opts;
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

        // 1. RENDER FOOTPRINT CLUSTERS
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

            // Jika displayMode === "bid_ask", layout dikunci ke Thin Candle di tengah (Bid kiri | Candle | Ask kanan)
            const isSplitBidAsk = footprint.displayMode === "bid_ask";
            const isRightMode =
              !isSplitBidAsk && footprint.position === "right";
            const isLeftMode = !isSplitBidAsk && footprint.position === "left";

            const slotMaxCss = barSpacing * 0.92;
            const thinBodyCss = Math.max(3, Math.min(5, barSpacing * 0.085));
            const candleGapCss = Math.max(2.5, Math.min(4, barSpacing * 0.055));

            // Ukuran untuk mode single-side (Right / Overlay / Left)
            const boxWidthCss = isRightMode
              ? Math.max(8, slotMaxCss - thinBodyCss - candleGapCss)
              : isLeftMode
                ? Math.min(barSpacing * 0.72, 110)
                : Math.min(slotMaxCss, 124);
            const boxWidth = boxWidthCss * hRatio;
            const halfWidth = boxWidth / 2;

            // Ukuran per sisi untuk mode Split Bid x Ask (Bid di kiri candle, Ask di kanan candle)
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

              // Koordinat X masing-masing layout
              let xCandleCenter = xCenter;
              let xLeft = xCenter - halfWidth;

              const xBidRight =
                xCenter - (thinBodyCss / 2 + candleGapCss) * hRatio;
              const xBidLeft = xBidRight - splitSideWidth;
              const xAskLeft =
                xCenter + (thinBodyCss / 2 + candleGapCss) * hRatio;
              const xAskRight = xAskLeft + splitSideWidth;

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

              // Gambar Sel / Histogram Footprint lebih dulu agar Thin Candle di tengah tetap tajam di atas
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

                    // 1) Sisi Kiri Thin Candle: Bid (Sell)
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

                    // 2) Sisi Kanan Thin Candle: Ask (Buy)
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

                    // 3) Highlight POC di sisi Bid dan Ask tanpa memotong Thin Candle tengah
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

                    // 4) Angka Bid (kiri) & Ask (kanan) saat deep zoom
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
                    // Mode Single-Side (Net Delta / Total Volume / Delta %)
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

              // Gambar Thin Candle (di tengah untuk Bid x Ask, atau di kiri untuk Right mode)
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

                  // Outline halus pada thin candle tengah agar kontras dengan sel Bid/Ask di sampingnya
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

              // Ringkasan Delta (sejajar lurus di bawah atau atas wick thin candle)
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

        // 2. RENDER BIG TRADES BUBBLES & LIQUIDITY ZONES (Multi-Instance Supported)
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

        // 3. LAST PRICE LINE (Mode: Current Candle Only)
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

        // 4. BID & ASK LINES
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

        // 5. BIG TRADE HOVER TOOLTIP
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
