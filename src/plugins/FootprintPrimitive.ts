import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";
import { CandleAggregator } from "../core/CandleAggregator";
import type {
  ChartThemeSettings,
  FootprintCandle,
  FootprintCell,
  FootprintSettings,
  OrderBookSnapshot,
} from "../types/market";

type CanvasTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export interface FootprintOverlayOptions {
  showFootprint: boolean;
  tickSize: number;
  theme: ChartThemeSettings;
  footprint: FootprintSettings;
}

function formatCompactVol(vol: number): string {
  const abs = Math.abs(vol);
  if (abs === 0) return "0";
  if (abs >= 1000) return `${(vol / 1000).toFixed(1)}k`;
  if (abs >= 10) return vol.toFixed(1);
  if (abs >= 1) return vol.toFixed(2);
  return vol.toFixed(2);
}

function formatSignedVol(vol: number): string {
  const prefix = vol > 0 ? "+" : "";
  return `${prefix}${formatCompactVol(vol)}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(16, 185, 129, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function buildMergedCells(
  levels: Map<number, FootprintCell>,
  tickSize: number,
  stepSize: number,
  imbalanceRatio: number,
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

  // Hitung Diagonal Imbalance pada bin yang sudah disesuaikan skala vertikalnya
  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    const below = sorted[i - 1];
    if (Math.abs(curr.price - below.price - stepSize) <= stepSize * 0.15) {
      if (below.sellVol > 0 && curr.buyVol >= below.sellVol * imbalanceRatio) {
        curr.buyImbalance = true;
      }
      if (curr.buyVol > 0 && below.sellVol >= curr.buyVol * imbalanceRatio) {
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

  constructor(
    chart: IChartApi,
    series: ISeriesApi<SeriesType>,
    getAggregator: () => CandleAggregator,
    getOptions: () => FootprintOverlayOptions,
    getDepth: () => OrderBookSnapshot | null,
  ) {
    this.chart = chart;
    this.series = series;
    this.getAggregator = getAggregator;
    this.getOptions = getOptions;
    this.getDepth = getDepth;
  }

  public draw(target: CanvasTarget): void {
    const opts = this.getOptions();
    const { theme, footprint } = opts;
    const aggregator = this.getAggregator();
    const candles = aggregator.getCandles();
    if (candles.length === 0) return;

    const timeScale = this.chart.timeScale();
    const visibleRange = timeScale.getVisibleLogicalRange();
    if (!visibleRange) return;

    const barSpacing = timeScale.options().barSpacing;
    const latestCandle = candles[candles.length - 1];

    // Hitung skala vertikal 1 tick agar baris otomatis di-merge saat zoom out vertikal
    const refPrice = latestCandle.close;
    const yRef1 = this.series.priceToCoordinate(refPrice);
    const yRef2 = this.series.priceToCoordinate(refPrice + opts.tickSize);
    const cssPxPerTick =
      yRef1 !== null && yRef2 !== null ? Math.abs(yRef1 - yRef2) : 14;
    const minReadableRowCssPx = 14;
    const mergeFactor =
      cssPxPerTick > 0.1
        ? Math.max(1, Math.ceil(minReadableRowCssPx / cssPxPerTick))
        : 1;
    const effectiveStep = opts.tickSize * mergeFactor;

    target.useBitmapCoordinateSpace(
      ({
        context: ctx,
        bitmapSize,
        horizontalPixelRatio: hRatio,
        verticalPixelRatio: vRatio,
      }) => {
        ctx.save();

        // 1. RENDER FOOTPRINT CLUSTERS (muncul saat barSpacing >= 32px)
        if (opts.showFootprint && barSpacing >= 32) {
          ctx.textBaseline = "middle";
          const startIdx = Math.max(0, Math.floor(visibleRange.from) - 1);
          const endIdx = Math.min(
            candles.length - 1,
            Math.ceil(visibleRange.to) + 1,
          );

          const isSidePosition =
            footprint.position === "right" || footprint.position === "left";
          const boxWidth = isSidePosition
            ? Math.min(barSpacing * 0.72, 108) * hRatio
            : Math.min(barSpacing * 0.88, 120) * hRatio;
          const halfWidth = boxWidth / 2;

          const fontSize =
            Math.max(8, Math.min(11, Math.floor(barSpacing * 0.15))) * vRatio;
          ctx.font = `600 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;

          for (let i = startIdx; i <= endIdx; i++) {
            const candle: FootprintCandle = candles[i];
            if (candle.levels.size === 0) continue;

            const xCoord = timeScale.timeToCoordinate(candle.time as Time);
            if (xCoord === null) continue;
            const xCenter = xCoord * hRatio;

            // Tentukan posisi horizontal cluster relatif terhadap candle
            let xLeft = xCenter - halfWidth;
            if (footprint.position === "right") {
              xLeft = xCenter + Math.max(4, barSpacing * 0.14) * hRatio;
            } else if (footprint.position === "left") {
              xLeft =
                xCenter - Math.max(4, barSpacing * 0.14) * hRatio - boxWidth;
            }
            const xMidBox = xLeft + halfWidth;

            const cells = buildMergedCells(
              candle.levels,
              opts.tickSize,
              effectiveStep,
              footprint.imbalanceRatio,
            );

            let pocPrice = -1;
            let maxLevelVol = -1;
            let maxSideVol = -1;
            for (const c of cells) {
              const total = c.buyVol + c.sellVol;
              if (total > maxLevelVol) {
                maxLevelVol = total;
                pocPrice = c.price;
              }
              if (c.buyVol > maxSideVol) maxSideVol = c.buyVol;
              if (c.sellVol > maxSideVol) maxSideVol = c.sellVol;
            }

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
                footprint.showPoc && cell.price === pocPrice && maxLevelVol > 0;
              const volRatio = maxLevelVol > 0 ? totalVol / maxLevelVol : 0;

              // Gambar background bar sesuai Display Mode & Bar Style
              if (footprint.displayMode === "bid_ask") {
                const sellRatio =
                  maxSideVol > 0 ? cell.sellVol / maxSideVol : 0;
                const buyRatio = maxSideVol > 0 ? cell.sellVol / maxSideVol : 0;

                const sellBarW =
                  footprint.barStyle === "histogram"
                    ? Math.max(2 * hRatio, (halfWidth - 1 * hRatio) * sellRatio)
                    : halfWidth - 0.5 * hRatio;

                const buyBarW =
                  footprint.barStyle === "histogram"
                    ? Math.max(2 * hRatio, (halfWidth - 1 * hRatio) * buyRatio)
                    : halfWidth - 0.5 * hRatio;

                // Sisi Kiri (Sell) rata ke garis tengah
                ctx.fillStyle = hexToRgba(
                  footprint.sellColor,
                  cell.sellImbalance && footprint.showImbalance ? 0.62 : 0.34,
                );
                ctx.fillRect(xMidBox - sellBarW, yTop, sellBarW, rowHeight);

                // Sisi Kanan (Buy) rata dari garis tengah ke kanan
                ctx.fillStyle = hexToRgba(
                  footprint.buyColor,
                  cell.buyImbalance && footprint.showImbalance ? 0.62 : 0.34,
                );
                ctx.fillRect(xMidBox + 0.5 * hRatio, yTop, buyBarW, rowHeight);
              } else {
                const isPosDelta = cell.delta >= 0;
                const baseColor =
                  footprint.displayMode === "volume"
                    ? theme.uiAccent
                    : isPosDelta
                      ? footprint.buyColor
                      : footprint.sellColor;
                const barW =
                  footprint.barStyle === "histogram"
                    ? Math.max(3 * hRatio, boxWidth * volRatio)
                    : boxWidth;

                ctx.fillStyle = hexToRgba(baseColor, 0.25 + volRatio * 0.35);
                ctx.fillRect(xLeft, yTop, barW, rowHeight);
              }

              // Border POC
              if (isPoc && rowHeight >= 5 * vRatio) {
                ctx.strokeStyle = footprint.pocColor;
                ctx.lineWidth = 1.2 * hRatio;
                ctx.strokeRect(xLeft, yTop, boxWidth, rowHeight);
              }

              // Teks Angka Footprint
              if (footprint.showNumbers && rowHeight >= 10 * vRatio) {
                const pad = 3 * hRatio;
                if (footprint.displayMode === "bid_ask") {
                  ctx.textAlign = "right";
                  ctx.fillStyle =
                    cell.sellImbalance && footprint.showImbalance
                      ? footprint.sellImbalanceColor
                      : footprint.textColor;
                  ctx.fillText(
                    formatCompactVol(cell.sellVol),
                    xMidBox - pad,
                    yMid,
                  );

                  ctx.textAlign = "left";
                  ctx.fillStyle =
                    cell.buyImbalance && footprint.showImbalance
                      ? footprint.buyImbalanceColor
                      : footprint.textColor;
                  ctx.fillText(
                    formatCompactVol(cell.buyVol),
                    xMidBox + pad,
                    yMid,
                  );
                } else {
                  ctx.textAlign = "center";
                  ctx.fillStyle = footprint.textColor;
                  let label = formatCompactVol(totalVol);
                  if (footprint.displayMode === "delta") {
                    label = formatSignedVol(cell.delta);
                  } else if (footprint.displayMode === "delta_pct") {
                    const pct =
                      totalVol > 0 ? (cell.delta / totalVol) * 100 : 0;
                    label = `${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%`;
                  }
                  ctx.fillText(label, xMidBox, yMid);
                }
              }
            }

            // Summary Bar bawah candle (ala TradingView Footprint Summary)
            if (footprint.showSummary && barSpacing >= 46) {
              const yLowCoord = this.series.priceToCoordinate(candle.low);
              if (yLowCoord !== null) {
                const ySummary = yLowCoord * vRatio + 12 * vRatio;
                ctx.textAlign = "center";
                ctx.font = `600 ${Math.max(8, Math.floor(fontSize * 0.9))}px "JetBrains Mono", ui-monospace, monospace`;
                ctx.fillStyle =
                  candle.delta >= 0 ? footprint.buyColor : footprint.sellColor;
                ctx.fillText(
                  `Δ ${formatSignedVol(candle.delta)}`,
                  xMidBox,
                  ySummary,
                );
              }
            }
          }
        }

        // Koordinat X candle terakhir untuk garis harga parsial & Bid/Ask
        const lastXCoord = timeScale.timeToCoordinate(
          latestCandle.time as Time,
        );
        const startX =
          lastXCoord !== null ? Math.max(0, lastXCoord * hRatio) : 0;

        // 2. LAST PRICE LINE (Mode: Current Candle Only)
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

        // 3. BID & ASK LINES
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
  private getAggregator: () => CandleAggregator;
  private getOptions: () => FootprintOverlayOptions;
  private getDepth: () => OrderBookSnapshot | null;
  private paneView: FootprintPaneView | null = null;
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

  public attached(param: SeriesAttachedParameter<Time>): void {
    this.requestUpdateCallback = param.requestUpdate;
    const renderer = new FootprintPaneRenderer(
      param.chart,
      param.series,
      this.getAggregator,
      this.getOptions,
      this.getDepth,
    );
    this.paneView = new FootprintPaneView(renderer);
  }

  public detached(): void {
    this.paneView = null;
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
