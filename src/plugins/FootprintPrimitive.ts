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
  OrderBookSnapshot,
} from "../types/market";

type CanvasTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export interface FootprintOverlayOptions {
  showFootprint: boolean;
  tickSize: number;
  theme: ChartThemeSettings;
}

function formatCompactVol(vol: number): string {
  if (vol === 0) return "0";
  if (vol >= 1000) return `${(vol / 1000).toFixed(1)}k`;
  if (vol >= 10) return vol.toFixed(1);
  if (vol >= 1) return vol.toFixed(2);
  return vol.toFixed(3);
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(16, 185, 129, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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
    const { theme } = opts;
    const aggregator = this.getAggregator();
    const candles = aggregator.getCandles();
    if (candles.length === 0) return;

    const timeScale = this.chart.timeScale();
    const visibleRange = timeScale.getVisibleLogicalRange();
    if (!visibleRange) return;

    const barSpacing = timeScale.options().barSpacing;
    const latestCandle = candles[candles.length - 1];

    target.useBitmapCoordinateSpace(
      ({
        context: ctx,
        bitmapSize,
        horizontalPixelRatio: hRatio,
        verticalPixelRatio: vRatio,
      }) => {
        ctx.save();

        // 1. RENDER FOOTPRINT CLUSTERS (muncul saat barSpacing >= 26px)
        if (opts.showFootprint && barSpacing >= 26) {
          ctx.textBaseline = "middle";
          const startIdx = Math.max(0, Math.floor(visibleRange.from) - 1);
          const endIdx = Math.min(
            candles.length - 1,
            Math.ceil(visibleRange.to) + 1,
          );

          const boxHalfWidth = Math.min(barSpacing * 0.45, 58) * hRatio;
          const fontSize =
            Math.max(8, Math.min(11, Math.floor(barSpacing * 0.16))) * vRatio;
          ctx.font = `600 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;

          for (let i = startIdx; i <= endIdx; i++) {
            const candle: FootprintCandle = candles[i];
            if (candle.levels.size === 0) continue;

            const xCoord = timeScale.timeToCoordinate(candle.time as Time);
            if (xCoord === null) continue;
            const xCenter = xCoord * hRatio;

            let pocPrice = -1;
            let maxLevelVol = -1;
            for (const cell of candle.levels.values()) {
              const total = cell.buyVol + cell.sellVol;
              if (total > maxLevelVol) {
                maxLevelVol = total;
                pocPrice = cell.price;
              }
            }

            for (const cell of candle.levels.values()) {
              const yTopCoord = this.series.priceToCoordinate(
                cell.price + opts.tickSize,
              );
              const yBotCoord = this.series.priceToCoordinate(cell.price);
              if (yTopCoord === null || yBotCoord === null) continue;

              const yTop = Math.min(yTopCoord, yBotCoord) * vRatio;
              const rawHeight = Math.abs(yBotCoord - yTopCoord) * vRatio;
              const rowHeight = Math.max(2, rawHeight - 1 * vRatio);
              const yMid = yTop + rowHeight / 2;

              const isPoc = cell.price === pocPrice && maxLevelVol > 0;
              const cellRatio =
                maxLevelVol > 0
                  ? (cell.buyVol + cell.sellVol) / maxLevelVol
                  : 0;

              // Sisi Kiri: Sell Volume
              const sellAlpha = cell.sellImbalance
                ? 0.62
                : Math.min(0.38, 0.12 + cellRatio * 0.24);
              ctx.fillStyle = hexToRgba(theme.downColor, sellAlpha);
              ctx.fillRect(
                xCenter - boxHalfWidth,
                yTop,
                boxHalfWidth - 0.5 * hRatio,
                rowHeight,
              );

              // Sisi Kanan: Buy Volume
              const buyAlpha = cell.buyImbalance
                ? 0.62
                : Math.min(0.38, 0.12 + cellRatio * 0.24);
              ctx.fillStyle = hexToRgba(theme.upColor, buyAlpha);
              ctx.fillRect(
                xCenter + 0.5 * hRatio,
                yTop,
                boxHalfWidth - 0.5 * hRatio,
                rowHeight,
              );

              // Highlight POC
              if (isPoc && rowHeight >= 5 * vRatio) {
                ctx.strokeStyle = "rgba(250, 204, 21, 0.8)";
                ctx.lineWidth = 1 * hRatio;
                ctx.strokeRect(
                  xCenter - boxHalfWidth,
                  yTop,
                  boxHalfWidth * 2,
                  rowHeight,
                );
              }

              // Teks angka saat tinggi baris cukup
              if (rowHeight >= 10 * vRatio && barSpacing >= 34) {
                const padding = 3 * hRatio;
                ctx.textAlign = "right";
                ctx.fillStyle = "#f4f4f5";
                ctx.fillText(
                  formatCompactVol(cell.sellVol),
                  xCenter - padding,
                  yMid,
                );

                ctx.textAlign = "left";
                ctx.fillStyle = "#f4f4f5";
                ctx.fillText(
                  formatCompactVol(cell.buyVol),
                  xCenter + padding,
                  yMid,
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
