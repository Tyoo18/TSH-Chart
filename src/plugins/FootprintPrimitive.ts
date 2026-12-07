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
import type { FootprintCandle } from "../types/market";

type CanvasTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export interface FootprintOptions {
  visible: boolean;
  tickSize: number;
}

function formatCompactVol(vol: number): string {
  if (vol === 0) return "0";
  if (vol >= 1000) return `${(vol / 1000).toFixed(1)}k`;
  if (vol >= 10) return vol.toFixed(1);
  if (vol >= 1) return vol.toFixed(2);
  return vol.toFixed(3);
}

class FootprintPaneRenderer implements IPrimitivePaneRenderer {
  private chart: IChartApi;
  private series: ISeriesApi<SeriesType>;
  private getAggregator: () => CandleAggregator;
  private getOptions: () => FootprintOptions;

  constructor(
    chart: IChartApi,
    series: ISeriesApi<SeriesType>,
    getAggregator: () => CandleAggregator,
    getOptions: () => FootprintOptions,
  ) {
    this.chart = chart;
    this.series = series;
    this.getAggregator = getAggregator;
    this.getOptions = getOptions;
  }

  public draw(target: CanvasTarget): void {
    const opts = this.getOptions();
    if (!opts.visible) return;

    const aggregator = this.getAggregator();
    const candles = aggregator.getCandles();
    if (candles.length === 0) return;

    const timeScale = this.chart.timeScale();
    const visibleRange = timeScale.getVisibleLogicalRange();
    if (!visibleRange) return;

    // Hitung lebar antar bar untuk menentukan apakah cukup ruang buat teks Footprint
    const barSpacing = timeScale.options().barSpacing;
    if (barSpacing < 42) return;

    const startIdx = Math.max(0, Math.floor(visibleRange.from) - 1);
    const endIdx = Math.min(candles.length - 1, Math.ceil(visibleRange.to) + 1);

    target.useBitmapCoordinateSpace(
      ({
        context: ctx,
        horizontalPixelRatio: hRatio,
        verticalPixelRatio: vRatio,
      }) => {
        ctx.save();
        ctx.textBaseline = "middle";

        const boxHalfWidth = Math.min(barSpacing * 0.44, 58) * hRatio;
        const fontSize =
          Math.max(9, Math.min(11, Math.floor(barSpacing * 0.14))) * vRatio;
        ctx.font = `600 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;

        for (let i = startIdx; i <= endIdx; i++) {
          const candle: FootprintCandle = candles[i];
          if (candle.levels.size === 0) continue;

          const xCoord = timeScale.timeToCoordinate(candle.time as Time);
          if (xCoord === null) continue;
          const xCenter = xCoord * hRatio;

          // Cari POC (Point of Control) candle ini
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
              maxLevelVol > 0 ? (cell.buyVol + cell.sellVol) / maxLevelVol : 0;

            // Sisi Kiri: Sell Volume (Hit Bid)
            const sellAlpha = cell.sellImbalance
              ? 0.55
              : Math.min(0.32, 0.08 + cellRatio * 0.22);
            ctx.fillStyle = `rgba(239, 68, 68, ${sellAlpha.toFixed(2)})`;
            ctx.fillRect(
              xCenter - boxHalfWidth,
              yTop,
              boxHalfWidth - 0.5 * hRatio,
              rowHeight,
            );

            // Sisi Kanan: Buy Volume (Lift Ask)
            const buyAlpha = cell.buyImbalance
              ? 0.55
              : Math.min(0.32, 0.08 + cellRatio * 0.22);
            ctx.fillStyle = `rgba(16, 185, 129, ${buyAlpha.toFixed(2)})`;
            ctx.fillRect(
              xCenter + 0.5 * hRatio,
              yTop,
              boxHalfWidth - 0.5 * hRatio,
              rowHeight,
            );

            // Border highlight untuk POC candle
            if (isPoc && rowHeight >= 6 * vRatio) {
              ctx.strokeStyle = "rgba(250, 204, 21, 0.75)";
              ctx.lineWidth = 1 * hRatio;
              ctx.strokeRect(
                xCenter - boxHalfWidth,
                yTop,
                boxHalfWidth * 2,
                rowHeight,
              );
            }

            // Render angka jika tinggi baris cukup terbaca
            if (rowHeight >= 11 * vRatio) {
              const padding = 3 * hRatio;

              // Teks Sell (rata kanan mendekati tengah)
              ctx.textAlign = "right";
              ctx.fillStyle = cell.sellImbalance ? "#fca5a5" : "#e4e4e7";
              ctx.fillText(
                formatCompactVol(cell.sellVol),
                xCenter - padding,
                yMid,
              );

              // Teks Buy (rata kiri menjauhi tengah)
              ctx.textAlign = "left";
              ctx.fillStyle = cell.buyImbalance ? "#6ee7b7" : "#e4e4e7";
              ctx.fillText(
                formatCompactVol(cell.buyVol),
                xCenter + padding,
                yMid,
              );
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
  private getOptions: () => FootprintOptions;
  private paneView: FootprintPaneView | null = null;
  private requestUpdateCallback?: () => void;

  constructor(
    getAggregator: () => CandleAggregator,
    getOptions: () => FootprintOptions,
  ) {
    this.getAggregator = getAggregator;
    this.getOptions = getOptions;
  }

  public attached(param: SeriesAttachedParameter<Time>): void {
    this.requestUpdateCallback = param.requestUpdate;
    const renderer = new FootprintPaneRenderer(
      param.chart,
      param.series,
      this.getAggregator,
      this.getOptions,
    );
    this.paneView = new FootprintPaneView(renderer);
  }

  public detached(): void {
    this.paneView = null;
    this.requestUpdateCallback = undefined;
  }

  public updateAllViews(): void {
    // State diambil langsung dari CandleAggregator saat draw() dipanggil
  }

  public paneViews(): readonly IPrimitivePaneView[] {
    return this.paneView ? [this.paneView] : [];
  }

  public triggerUpdate(): void {
    this.requestUpdateCallback?.();
  }
}
