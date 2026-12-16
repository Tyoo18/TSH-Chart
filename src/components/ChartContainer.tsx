import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  type IChartApi,
  type ISeriesApi,
  LineStyle,
  TickMarkType,
  type Time,
  createChart,
} from "lightweight-charts";
import { BinanceStream, getSymbolBaseTick } from "../core/BinanceStream";
import { CandleAggregator, TIMEFRAME_SECONDS } from "../core/CandleAggregator";
import { LiquidityHeatmapTracker } from "../core/LiquidityHeatmapTracker";
import {
  type DrawingOverlayOptions,
  DrawingPrimitive,
  createInitialDrawingObject,
} from "../plugins/DrawingPrimitive";
import {
  FOOTPRINT_ZOOM_MIN_SPACING,
  DeltaAsciiPrimitive,
  FootprintPrimitive,
} from "../plugins/FootprintPrimitive";
import {
  DEFAULT_ABSORPTION_SETTINGS,
  DEFAULT_BIG_TRADES_SETTINGS,
  DEFAULT_DELTA_SETTINGS,
  DEFAULT_FOOTPRINT_SETTINGS,
  DEFAULT_FOOTPRINT_TABLE_SETTINGS,
  DEFAULT_LIQUIDATIONS_SETTINGS,
  DEFAULT_LIQUIDITY_HEATMAP_SETTINGS,
  DEFAULT_OPEN_INTEREST_SETTINGS,
  DEFAULT_VOLUME_PROFILE_SETTINGS,
  DEFAULT_VWAP_SETTINGS,
  EMPTY_DRAWINGS,
  useTerminalStore,
} from "../store/useTerminalStore";
import type {
  DrawingObject,
  DrawingPoint,
  FootprintCandle,
  LineStyleType,
  OrderBookSnapshot,
  PriceAlert,
} from "../types/market";
import { playPriceAlertBeep } from "../utils/alertAudio";
import { getBayerThreshold } from "../utils/asciiCanvas";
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

// ============================================================
// Blok 1 — Helper & QuickRulerState
// ============================================================
interface QuickRulerState {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  startPrice: number;
  endPrice: number;
  startLogical: number;
  endLogical: number;
}

function getTimeframeSeconds(tf: string): number {
  const match = /^(\d+)([mhdwM])$/.exec(tf);
  if (!match) return 60;
  const val = Number(match[1]);
  const unit = match[2];
  if (unit === "m") return val * 60;
  if (unit === "h") return val * 3600;
  if (unit === "d") return val * 86400;
  if (unit === "w") return val * 604800;
  return val * 2592000;
}

function formatRulerDuration(totalSeconds: number): string {
  const abs = Math.max(0, Math.round(totalSeconds));
  if (abs < 60) return `${abs}s`;
  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0 && days === 0) parts.push(`${mins}m`);
  return parts.join(" ") || "0m";
}

function rulerRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(161, 161, 170, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Konstanta stabil (referensi tidak berubah) untuk menghindari re-render /
// selector loop di Zustand ketika fallback `[]` dibuat inline.
const EMPTY_PRICE_ALERTS: PriceAlert[] = [];

const UTC_DAY_SEC = 86_400;

function buildCvdSeriesData(
  candles: readonly { time: number; delta: number }[],
  sessionReset: boolean,
): { time: Time; value: number }[] {
  let cumulative = 0;
  let prevDayBucket = -1;
  const result: { time: Time; value: number }[] = new Array(candles.length);

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (sessionReset) {
      const dayBucket = Math.floor(c.time / UTC_DAY_SEC);
      if (prevDayBucket !== -1 && dayBucket !== prevDayBucket) {
        cumulative = 0;
      }
      prevDayBucket = dayBucket;
    }
    cumulative += c.delta;
    result[i] = {
      time: c.time as Time,
      value: cumulative,
    };
  }
  return result;
}

export const ChartContainer: React.FC<ChartContainerProps> = React.memo(
  ({ aggregatorRef, onDepthUpdate }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const chartRef = useRef<IChartApi | null>(null);
    const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
    const deltaSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
    const cvdSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const cvdTrackerRef = useRef<{
      baseCvd: number;
      currentCandleTime: number;
      lastCvdValue: number;
    }>({
      baseCvd: 0,
      currentCandleTime: 0,
      lastCvdValue: 0,
    });
    const deltaAsciiPrimitiveRef = useRef<DeltaAsciiPrimitive | null>(null);
    const oiDeltaSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
    const oiLineSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const primitiveRef = useRef<FootprintPrimitive | null>(null);
    const drawingPrimitiveRef = useRef<DrawingPrimitive | null>(null);
    const streamRef = useRef<BinanceStream | null>(null);

    const internalDepthRef = useRef<OrderBookSnapshot | null>(null);
    const hoveredTimeRef = useRef<number | null>(null);
    const primitiveDirtyRef = useRef<boolean>(false);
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

    // ============================================================
    // Blok A — Price Alert State
    // ============================================================
    const priceAlerts = useTerminalStore(
      (s) => s.priceAlertsBySymbol[s.symbol] ?? EMPTY_PRICE_ALERTS,
    );
    const isAlertMode = useTerminalStore((s) => s.isAlertMode);
    const [alertToast, setAlertToast] = useState<{
      id: string;
      price: number;
      direction: "up" | "down";
    } | null>(null);

    // ============================================================
    // Blok A.2 — Composite Chart Snapshot (.png)
    // ============================================================
    const snapshotTrigger = useTerminalStore((s) => s.snapshotTrigger);
    const [snapshotToast, setSnapshotToast] = useState<string | null>(null);

    const captureChartSnapshot = useCallback(async () => {
      const container = containerRef.current;
      const series = candleSeriesRef.current;
      if (!container) return;

      const rootRect = container.getBoundingClientRect();
      if (rootRect.width <= 0 || rootRect.height <= 0) return;

      const storeState = useTerminalStore.getState();
      const snapshotMode = storeState.snapshotMode ?? "chart_only";
      const snapshotAction = storeState.snapshotAction ?? "download";

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const t = themeRef.current;
      const sym = symbolRef.current;
      const tf = timeframeRef.current;

      const drawRoundedRectPath = (
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        w: number,
        h: number,
        r: number,
      ) => {
        const radius = Math.max(0, Math.min(r, w / 2, h / 2));
        ctx.beginPath();
        if (radius <= 0) {
          ctx.rect(x, y, w, h);
          return;
        }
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
      };

      const loadSvgImage = (
        svgEl: SVGSVGElement,
        color: string,
        w: number,
        h: number,
      ) =>
        new Promise<HTMLImageElement | null>((resolve) => {
          try {
            const clone = svgEl.cloneNode(true) as SVGSVGElement;
            clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
            clone.setAttribute("width", String(Math.max(1, w)));
            clone.setAttribute("height", String(Math.max(1, h)));
            if (!clone.getAttribute("viewBox")) {
              clone.setAttribute("viewBox", "0 0 24 24");
            }
            clone.style.color = color;
            const rawXml = new XMLSerializer().serializeToString(clone);
            const xml = rawXml.replace(/currentColor/g, color);
            const img = new Image();
            let settled = false;
            const finish = (res: HTMLImageElement | null) => {
              if (settled) return;
              settled = true;
              resolve(res);
            };
            const timer = window.setTimeout(() => finish(null), 400);
            img.onload = () => {
              window.clearTimeout(timer);
              finish(img);
            };
            img.onerror = () => {
              window.clearTimeout(timer);
              finish(null);
            };
            img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
          } catch {
            resolve(null);
          }
        });

      const isVisibleColor = (c: string) =>
        Boolean(c) && c !== "transparent" && c !== "rgba(0, 0, 0, 0)";

      const paintDomSubtreeToCanvas = async (
        ctx: CanvasRenderingContext2D,
        rootEl: HTMLElement,
        originRect: DOMRect,
        scale: number,
      ) => {
        const walk = async (el: HTMLElement) => {
          const cs = window.getComputedStyle(el);
          if (
            cs.display === "none" ||
            cs.visibility === "hidden" ||
            parseFloat(cs.opacity || "1") <= 0.01
          ) {
            return;
          }

          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;

          const x = (rect.left - originRect.left) * scale;
          const y = (rect.top - originRect.top) * scale;
          const w = rect.width * scale;
          const h = rect.height * scale;
          const radius = (parseFloat(cs.borderTopLeftRadius) || 0) * scale;

          // Background
          if (isVisibleColor(cs.backgroundColor)) {
            ctx.save();
            ctx.fillStyle = cs.backgroundColor;
            drawRoundedRectPath(ctx, x, y, w, h, radius);
            ctx.fill();
            ctx.restore();
          }

          // Borders
          const bt = parseFloat(cs.borderTopWidth) || 0;
          const br = parseFloat(cs.borderRightWidth) || 0;
          const bb = parseFloat(cs.borderBottomWidth) || 0;
          const bl = parseFloat(cs.borderLeftWidth) || 0;

          if (
            bt > 0 &&
            bt === br &&
            bt === bb &&
            bt === bl &&
            isVisibleColor(cs.borderTopColor)
          ) {
            ctx.save();
            ctx.strokeStyle = cs.borderTopColor;
            ctx.lineWidth = Math.max(1, bt * scale);
            const inset = ctx.lineWidth / 2;
            drawRoundedRectPath(
              ctx,
              x + inset,
              y + inset,
              Math.max(0, w - ctx.lineWidth),
              Math.max(0, h - ctx.lineWidth),
              radius,
            );
            ctx.stroke();
            ctx.restore();
          } else {
            ctx.save();
            if (bt > 0 && isVisibleColor(cs.borderTopColor)) {
              ctx.strokeStyle = cs.borderTopColor;
              ctx.lineWidth = Math.max(1, bt * scale);
              ctx.beginPath();
              ctx.moveTo(x, y + ctx.lineWidth / 2);
              ctx.lineTo(x + w, y + ctx.lineWidth / 2);
              ctx.stroke();
            }
            if (bb > 0 && isVisibleColor(cs.borderBottomColor)) {
              ctx.strokeStyle = cs.borderBottomColor;
              ctx.lineWidth = Math.max(1, bb * scale);
              ctx.beginPath();
              ctx.moveTo(x, y + h - ctx.lineWidth / 2);
              ctx.lineTo(x + w, y + h - ctx.lineWidth / 2);
              ctx.stroke();
            }
            if (bl > 0 && isVisibleColor(cs.borderLeftColor)) {
              ctx.strokeStyle = cs.borderLeftColor;
              ctx.lineWidth = Math.max(1, bl * scale);
              ctx.beginPath();
              ctx.moveTo(x + ctx.lineWidth / 2, y);
              ctx.lineTo(x + ctx.lineWidth / 2, y + h);
              ctx.stroke();
            }
            if (br > 0 && isVisibleColor(cs.borderRightColor)) {
              ctx.strokeStyle = cs.borderRightColor;
              ctx.lineWidth = Math.max(1, br * scale);
              ctx.beginPath();
              ctx.moveTo(x + w - ctx.lineWidth / 2, y);
              ctx.lineTo(x + w - ctx.lineWidth / 2, y + h);
              ctx.stroke();
            }
            ctx.restore();
          }

          const shouldClip =
            cs.overflowX === "hidden" ||
            cs.overflowX === "auto" ||
            cs.overflowX === "scroll" ||
            cs.overflowY === "hidden" ||
            cs.overflowY === "auto" ||
            cs.overflowY === "scroll";

          if (shouldClip) {
            ctx.save();
            drawRoundedRectPath(ctx, x, y, w, h, radius);
            ctx.clip();
          }

          for (const child of Array.from(el.childNodes)) {
            if (child.nodeType === Node.TEXT_NODE) {
              const rawText = child.textContent;
              if (!rawText || !rawText.trim()) continue;
              const range = document.createRange();
              range.selectNodeContents(child);
              const tRect = range.getBoundingClientRect();
              if (tRect.width <= 0 || tRect.height <= 0) continue;

              const fontSize = (parseFloat(cs.fontSize) || 11) * scale;
              const fontStyle =
                cs.fontStyle && cs.fontStyle !== "normal"
                  ? `${cs.fontStyle} `
                  : "";
              const fontWeight = cs.fontWeight || "400";
              const fontFamily =
                cs.fontFamily ||
                "ui-monospace, SFMono-Regular, Menlo, monospace";

              ctx.save();
              ctx.font = `${fontStyle}${fontWeight} ${fontSize}px ${fontFamily}`;
              ctx.fillStyle = cs.color;
              ctx.textBaseline = "middle";
              ctx.textAlign = "left";
              ctx.fillText(
                rawText.replace(/\s+/g, " "),
                (tRect.left - originRect.left) * scale,
                (tRect.top + tRect.height / 2 - originRect.top) * scale,
              );
              ctx.restore();
            } else if (child.nodeType === Node.ELEMENT_NODE) {
              const childEl = child as Element;
              if (childEl instanceof SVGSVGElement) {
                const sCs = window.getComputedStyle(childEl);
                if (sCs.display === "none" || sCs.visibility === "hidden")
                  continue;
                const sRect = childEl.getBoundingClientRect();
                if (sRect.width <= 0 || sRect.height <= 0) continue;
                const img = await loadSvgImage(
                  childEl,
                  sCs.color || cs.color,
                  sRect.width,
                  sRect.height,
                );
                if (img) {
                  ctx.drawImage(
                    img,
                    (sRect.left - originRect.left) * scale,
                    (sRect.top - originRect.top) * scale,
                    sRect.width * scale,
                    sRect.height * scale,
                  );
                }
              } else if (childEl instanceof HTMLElement) {
                await walk(childEl);
              }
            }
          }

          if (shouldClip) {
            ctx.restore();
          }
        };

        await walk(rootEl);
      };

      // Render composite Chart Only terlebih dahulu ke chartCanvas
      const chartCanvas = document.createElement("canvas");
      chartCanvas.width = Math.round(rootRect.width * dpr);
      chartCanvas.height = Math.round(rootRect.height * dpr);
      const chartCtx = chartCanvas.getContext("2d");
      if (!chartCtx) return;

      // 1. Background chart
      chartCtx.fillStyle = t.background;
      chartCtx.fillRect(0, 0, chartCanvas.width, chartCanvas.height);

      // 2. Gabungkan semua layer canvas Lightweight Charts & primitives
      const canvases = Array.from(container.querySelectorAll("canvas"));
      for (const canvas of canvases) {
        const rect = canvas.getBoundingClientRect();
        if (
          rect.width <= 0 ||
          rect.height <= 0 ||
          canvas.width === 0 ||
          canvas.height === 0
        ) {
          continue;
        }

        const dx = (rect.left - rootRect.left) * dpr;
        const dy = (rect.top - rootRect.top) * dpr;
        const dw = rect.width * dpr;
        const dh = rect.height * dpr;
        chartCtx.drawImage(canvas, dx, dy, dw, dh);
      }

      // 3. Gambar garis Price Alert aktif ke snapshot
      if (series && priceAlertsRef.current.length > 0) {
        const tickSize = storeState.footprint.tickSize;
        const decimals = Math.max(
          0,
          Math.min(8, Math.round(-Math.log10(tickSize || 0.01))),
        );
        const rightMarginPx = 78 * dpr;

        for (const alert of priceAlertsRef.current) {
          const yCoord = series.priceToCoordinate(alert.price);
          if (yCoord === null || yCoord < 0 || yCoord > rootRect.height) {
            continue;
          }

          const y = Math.round(yCoord * dpr) + 0.5;
          chartCtx.save();
          chartCtx.strokeStyle = alert.triggered
            ? "rgba(161, 161, 170, 0.7)"
            : "rgba(251, 191, 36, 0.85)";
          chartCtx.lineWidth = Math.max(1, dpr);
          chartCtx.setLineDash([4 * dpr, 4 * dpr]);
          chartCtx.beginPath();
          chartCtx.moveTo(0, y);
          chartCtx.lineTo(chartCanvas.width - rightMarginPx, y);
          chartCtx.stroke();

          const tag = `${alert.triggered ? "Triggered" : "Alert"} ${alert.price.toFixed(decimals)}`;
          chartCtx.font = `${Math.round(10 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          const textW = chartCtx.measureText(tag).width;
          const padX = 6 * dpr;
          const boxW = textW + padX * 2;
          const boxH = 16 * dpr;
          const boxX = chartCanvas.width - rightMarginPx - boxW - 8 * dpr;
          const boxY = y - boxH / 2;

          chartCtx.setLineDash([]);
          chartCtx.fillStyle = t.uiElevated;
          chartCtx.fillRect(boxX, boxY, boxW, boxH);
          chartCtx.strokeStyle = alert.triggered ? t.uiBorder : "#f59e0b";
          chartCtx.strokeRect(boxX, boxY, boxW, boxH);

          chartCtx.fillStyle = alert.triggered ? "#a1a1aa" : "#fcd34d";
          chartCtx.textBaseline = "middle";
          chartCtx.fillText(tag, boxX + padX, y);
          chartCtx.restore();
        }
      }

      // 3b. Render overlay HTML badge sumbu harga kanan (Last + Timer, Ask, Bid)
      for (const badgeEl of [
        askBadgeElRef.current,
        bidBadgeElRef.current,
        lastBadgeElRef.current,
      ]) {
        if (badgeEl && badgeEl.style.display !== "none") {
          await paintDomSubtreeToCanvas(chartCtx, badgeEl, rootRect, dpr);
        }
      }

      // 4. Watermark header ringkas di pojok kiri atas untuk jurnal
      const now = new Date();
      const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      const label = `${sym} · ${tf.toUpperCase()} · ${stamp} · TSH-Chart`;

      chartCtx.save();
      chartCtx.font = `600 ${Math.round(11 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      const labelWidth = chartCtx.measureText(label).width;
      const labelX = 12 * dpr;
      const labelY = 12 * dpr;
      const labelHeight = 22 * dpr;

      chartCtx.fillStyle = "rgba(15, 17, 21, 0.82)";
      chartCtx.fillRect(labelX, labelY, labelWidth + 16 * dpr, labelHeight);
      chartCtx.strokeStyle = "rgba(255, 255, 255, 0.12)";
      chartCtx.lineWidth = Math.max(1, dpr);
      chartCtx.strokeRect(labelX, labelY, labelWidth + 16 * dpr, labelHeight);
      chartCtx.fillStyle = "#e4e4e7";
      chartCtx.textBaseline = "middle";
      chartCtx.fillText(label, labelX + 8 * dpr, labelY + labelHeight / 2);
      chartCtx.restore();

      let outCanvas = chartCanvas;

      // 5. Mode Full Workspace: komposit Header + Toolbar + Chart + DOM + T&S + Footer
      if (snapshotMode === "full_workspace") {
        const wsEl = document.querySelector(
          "[data-tsh-workspace]",
        ) as HTMLElement | null;
        if (wsEl) {
          const wsRect = wsEl.getBoundingClientRect();
          if (wsRect.width > 0 && wsRect.height > 0) {
            const wsCanvas = document.createElement("canvas");
            wsCanvas.width = Math.round(wsRect.width * dpr);
            wsCanvas.height = Math.round(wsRect.height * dpr);
            const wsCtx = wsCanvas.getContext("2d");

            if (wsCtx) {
              wsCtx.fillStyle = t.uiSurface;
              wsCtx.fillRect(0, 0, wsCanvas.width, wsCanvas.height);

              // Chart area
              const cx = Math.round((rootRect.left - wsRect.left) * dpr);
              const cy = Math.round((rootRect.top - wsRect.top) * dpr);
              wsCtx.drawImage(chartCanvas, cx, cy);

              // Header bar (live DOM + SVG icons)
              const headerEl = document.querySelector(
                "[data-tsh-header]",
              ) as HTMLElement | null;
              if (headerEl) {
                await paintDomSubtreeToCanvas(wsCtx, headerEl, wsRect, dpr);
              }

              // Left drawing toolbar (live DOM + SVG/ASCII icons)
              const toolbarEl = document.querySelector(
                "[data-tsh-toolbar]",
              ) as HTMLElement | null;
              if (toolbarEl) {
                await paintDomSubtreeToCanvas(wsCtx, toolbarEl, wsRect, dpr);
              }

              // Helper format untuk DOM & T&S
              const depthSnap = internalDepthRef.current;
              const priceDecimals = getPriceDecimals(
                sym,
                depthSnap?.bids?.[0]?.price ?? depthSnap?.asks?.[0]?.price,
              );
              const fmtUsd = (val: number) =>
                val >= 1_000_000
                  ? `$${(val / 1_000_000).toFixed(2)}M`
                  : val >= 1_000
                    ? `$${(val / 1_000).toFixed(1)}K`
                    : `$${val.toFixed(0)}`;
              const fmtQty = (q: number) =>
                q >= 1000
                  ? q.toFixed(0)
                  : q >= 10
                    ? q.toFixed(2)
                    : q.toFixed(3);
              const fmtTime = (tsMs: number) =>
                new Date(tsMs).toLocaleTimeString("en-GB", {
                  timeZone: "Asia/Jakarta",
                  hour12: false,
                });

              // DOM Panel
              const domEl = document.querySelector(
                "[data-tsh-dom-panel]",
              ) as HTMLElement | null;
              if (domEl && storeState.showDomPanel) {
                const dRect = domEl.getBoundingClientRect();
                if (dRect.width > 0 && dRect.height > 0) {
                  const dx = (dRect.left - wsRect.left) * dpr;
                  const dy = (dRect.top - wsRect.top) * dpr;
                  const dw = dRect.width * dpr;
                  const dh = dRect.height * dpr;
                  const domThreshold =
                    storeState.domVolumeThresholdBySymbol[sym] ?? 15_000;

                  wsCtx.save();
                  wsCtx.beginPath();
                  wsCtx.rect(dx, dy, dw, dh);
                  wsCtx.clip();

                  wsCtx.fillStyle = t.uiSurface;
                  wsCtx.fillRect(dx, dy, dw, dh);
                  wsCtx.strokeStyle = t.uiBorder;
                  wsCtx.lineWidth = Math.max(1, dpr);
                  wsCtx.strokeRect(dx + 0.5, dy + 0.5, dw - 1, dh - 1);

                  // Header DOM (36px)
                  const hdrH = 36 * dpr;
                  wsCtx.fillStyle = t.uiTextPrimary;
                  wsCtx.font = `600 ${Math.round(11 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
                  wsCtx.textBaseline = "middle";
                  wsCtx.textAlign = "left";
                  wsCtx.fillText("DOM", dx + 12 * dpr, dy + hdrH / 2);

                  // Badge Wall threshold
                  const wallLabel =
                    domThreshold > 0
                      ? `Wall ≥ ${fmtUsd(domThreshold)} ▾`
                      : "Wall Off ▾";
                  wsCtx.font = `${Math.round(10 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
                  const wallW = wsCtx.measureText(wallLabel).width + 14 * dpr;
                  const wallX = dx + 44 * dpr;
                  const wallH = 20 * dpr;
                  const wallY = dy + (hdrH - wallH) / 2;
                  wsCtx.fillStyle = t.uiElevated;
                  drawRoundedRectPath(
                    wsCtx,
                    wallX,
                    wallY,
                    wallW,
                    wallH,
                    2 * dpr,
                  );
                  wsCtx.fill();
                  wsCtx.strokeStyle = t.uiBorder;
                  wsCtx.stroke();
                  wsCtx.fillStyle =
                    domThreshold > 0 ? t.uiTextPrimary : t.uiTextMuted;
                  wsCtx.fillText(wallLabel, wallX + 7 * dpr, dy + hdrH / 2);

                  // 100ms + close X
                  wsCtx.fillStyle = t.uiTextMuted;
                  wsCtx.textAlign = "right";
                  wsCtx.fillText("100ms  ×", dx + dw - 12 * dpr, dy + hdrH / 2);

                  wsCtx.beginPath();
                  wsCtx.moveTo(dx, dy + hdrH);
                  wsCtx.lineTo(dx + dw, dy + hdrH);
                  wsCtx.stroke();

                  // Bid/Ask meter
                  const asks = depthSnap ? [...depthSnap.asks].reverse() : [];
                  const bids = depthSnap ? depthSnap.bids : [];
                  const totalAskQty = asks.reduce((acc, l) => acc + l.qty, 0);
                  const totalBidQty = bids.reduce((acc, l) => acc + l.qty, 0);
                  const totalBookQty = totalAskQty + totalBidQty;
                  const bidRatioPct =
                    totalBookQty > 0 ? (totalBidQty / totalBookQty) * 100 : 50;

                  const snapBidColor =
                    t.uiBidColor ??
                    (t.uiMode === "light" ? "#15803d" : t.upColor);
                  const snapAskColor =
                    t.uiAskColor ??
                    (t.uiMode === "light" ? "#be123c" : t.downColor);

                  const meterTop = dy + hdrH;
                  const meterH = 34 * dpr;
                  wsCtx.font = `${Math.round(10 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
                  wsCtx.fillStyle = snapBidColor;
                  wsCtx.textAlign = "left";
                  wsCtx.fillText(
                    `${bidRatioPct.toFixed(0)}% (${totalBidQty.toFixed(1)})`,
                    dx + 12 * dpr,
                    meterTop + 11 * dpr,
                  );
                  wsCtx.fillStyle = snapAskColor;
                  wsCtx.textAlign = "right";
                  wsCtx.fillText(
                    `(${totalAskQty.toFixed(1)}) ${(100 - bidRatioPct).toFixed(0)}%`,
                    dx + dw - 12 * dpr,
                    meterTop + 11 * dpr,
                  );

                  if (storeState.asciiUiEnabled) {
                    const cols = 24;
                    const rows = 2;
                    const gap = 2 * dpr;
                    const dotH = 2.5 * dpr;
                    const barX = dx + 12 * dpr;
                    const barW = dw - 24 * dpr;
                    const dotW = Math.max(1, (barW - gap * (cols - 1)) / cols);
                    const barY = meterTop + 20 * dpr;
                    const splitCol = Math.round((bidRatioPct / 100) * cols);
                    const ditherMode = t.asciiDitherMode ?? "bayer8";
                    const densityScale = Math.max(
                      0.3,
                      Math.min(1.5, (t.asciiDitherDensity ?? 100) / 100),
                    );

                    for (let row = 0; row < rows; row++) {
                      for (let col = 0; col < cols; col++) {
                        const isBid = col < splitCol;
                        const distFromSplit = isBid
                          ? splitCol - col
                          : col - splitCol + 1;
                        const maxSpan = isBid
                          ? Math.max(1, splitCol)
                          : Math.max(1, cols - splitCol);
                        const edgeFactor = distFromSplit / maxSpan;
                        const lit =
                          ditherMode === "off"
                            ? densityScale >= 1 ||
                              ((col + row) % 2 === 0 && densityScale >= 0.5)
                            : (0.25 + 0.75 * edgeFactor) * densityScale >
                              getBayerThreshold(
                                col,
                                row,
                                ditherMode === "bayer4" ? 4 : 8,
                              );

                        const cellX = barX + col * (dotW + gap);
                        const cellY = barY + row * (dotH + gap);
                        wsCtx.fillStyle = hexToRgba(
                          isBid ? snapBidColor : snapAskColor,
                          lit ? 0.92 : 0.14,
                        );
                        wsCtx.fillRect(cellX, cellY, dotW, dotH);
                      }
                    }
                  } else {
                    const barX = dx + 12 * dpr;
                    const barW = dw - 24 * dpr;
                    const barY = meterTop + 22 * dpr;
                    const barH = 4 * dpr;
                    wsCtx.fillStyle = hexToRgba(snapAskColor, 0.35);
                    wsCtx.fillRect(barX, barY, barW, barH);
                    wsCtx.fillStyle = snapBidColor;
                    wsCtx.fillRect(
                      barX,
                      barY,
                      (barW * bidRatioPct) / 100,
                      barH,
                    );
                  }

                  wsCtx.strokeStyle = t.uiBorder;
                  wsCtx.beginPath();
                  wsCtx.moveTo(dx, meterTop + meterH);
                  wsCtx.lineTo(dx + dw, meterTop + meterH);
                  wsCtx.stroke();

                  // Column header: Price | Size | Total
                  const colHdrTop = meterTop + meterH;
                  const colHdrH = 22 * dpr;
                  const colSizeX = dx + dw * 0.64;
                  const colTotalX = dx + dw - 12 * dpr;

                  wsCtx.font = `500 ${Math.round(10 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
                  wsCtx.fillStyle = t.uiTextMuted;
                  wsCtx.textAlign = "left";
                  wsCtx.fillText(
                    "Price",
                    dx + 12 * dpr,
                    colHdrTop + colHdrH / 2,
                  );
                  wsCtx.textAlign = "right";
                  wsCtx.fillText("Size", colSizeX, colHdrTop + colHdrH / 2);
                  wsCtx.fillText("Total", colTotalX, colHdrTop + colHdrH / 2);

                  wsCtx.beginPath();
                  wsCtx.moveTo(dx, colHdrTop + colHdrH);
                  wsCtx.lineTo(dx + dw, colHdrTop + colHdrH);
                  wsCtx.stroke();

                  if (depthSnap) {
                    const maxQty = Math.max(
                      ...asks.map((a) => a.qty),
                      ...bids.map((b) => b.qty),
                      0.0001,
                    );
                    const bodyTop = colHdrTop + colHdrH;
                    const spreadH = 22 * dpr;
                    const halfH = Math.max(
                      20,
                      (dy + dh - bodyTop - spreadH) / 2,
                    );
                    const maxRowCount = Math.max(
                      1,
                      Math.max(asks.length, bids.length),
                    );
                    const rowH = Math.max(
                      14 * dpr,
                      Math.min(28 * dpr, halfH / maxRowCount),
                    );

                    wsCtx.font = `${Math.round(10.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;

                    const visibleAsks = asks.slice(
                      Math.max(0, asks.length - Math.floor(halfH / rowH)),
                    );
                    visibleAsks.forEach((lvl, i) => {
                      const ry =
                        bodyTop + halfH - (visibleAsks.length - i) * rowH;
                      const notionalUsd = lvl.price * lvl.qty;
                      const isWall =
                        domThreshold > 0 && notionalUsd >= domThreshold;
                      const intensity = isWall
                        ? Math.min(
                            1,
                            Math.max(0, (notionalUsd / domThreshold - 1) / 3),
                          )
                        : 0;
                      const barAlpha = isWall ? 0.28 + intensity * 0.22 : 0.16;

                      if (isWall) {
                        wsCtx.fillStyle = hexToRgba(
                          snapAskColor,
                          0.08 + intensity * 0.08,
                        );
                        wsCtx.fillRect(dx, ry, dw, rowH);
                        wsCtx.fillStyle = snapAskColor;
                        wsCtx.fillRect(dx, ry, 2 * dpr, rowH);
                      }

                      const barW = Math.min(1, lvl.qty / maxQty) * dw;
                      wsCtx.fillStyle = hexToRgba(snapAskColor, barAlpha);
                      wsCtx.fillRect(dx + dw - barW, ry, barW, rowH - 1);

                      wsCtx.font = `${isWall ? "600 " : ""}${Math.round(10.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
                      wsCtx.fillStyle = snapAskColor;
                      wsCtx.fillStyle = t.downColor;
                      wsCtx.textAlign = "left";
                      wsCtx.fillText(
                        lvl.price.toFixed(priceDecimals),
                        dx + 12 * dpr,
                        ry + rowH / 2,
                      );
                      wsCtx.fillStyle = isWall
                        ? t.uiTextPrimary
                        : t.uiTextSecondary;
                      wsCtx.textAlign = "right";
                      wsCtx.fillText(fmtQty(lvl.qty), colSizeX, ry + rowH / 2);
                      wsCtx.fillStyle = isWall
                        ? t.uiTextPrimary
                        : t.uiTextMuted;
                      wsCtx.fillText(
                        fmtUsd(notionalUsd),
                        colTotalX,
                        ry + rowH / 2,
                      );
                    });

                    // Spread bar
                    const spreadY = bodyTop + halfH;
                    wsCtx.fillStyle = t.uiElevated;
                    wsCtx.fillRect(dx, spreadY, dw, spreadH);
                    wsCtx.strokeStyle = t.uiBorder;
                    wsCtx.beginPath();
                    wsCtx.moveTo(dx, spreadY);
                    wsCtx.lineTo(dx + dw, spreadY);
                    wsCtx.moveTo(dx, spreadY + spreadH);
                    wsCtx.lineTo(dx + dw, spreadY + spreadH);
                    wsCtx.stroke();

                    const bestAsk =
                      asks.length > 0 ? asks[asks.length - 1].price : 0;
                    const bestBid = bids.length > 0 ? bids[0].price : 0;
                    wsCtx.font = `600 ${Math.round(10 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
                    wsCtx.fillStyle = t.uiTextPrimary;
                    wsCtx.textAlign = "left";
                    wsCtx.fillText(
                      bestBid > 0 ? bestBid.toFixed(priceDecimals) : "-",
                      dx + 12 * dpr,
                      spreadY + spreadH / 2,
                    );
                    wsCtx.font = `${Math.round(10 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
                    wsCtx.fillStyle = t.uiTextMuted;
                    wsCtx.textAlign = "right";
                    wsCtx.fillText(
                      `Spread ${bestAsk > 0 && bestBid > 0 ? (bestAsk - bestBid).toFixed(priceDecimals) : "-"}`,
                      colTotalX,
                      spreadY + spreadH / 2,
                    );

                    // Bids
                    const visibleBids = bids.slice(0, Math.floor(halfH / rowH));
                    visibleBids.forEach((lvl, i) => {
                      const ry = spreadY + spreadH + i * rowH;
                      const notionalUsd = lvl.price * lvl.qty;
                      const isWall =
                        domThreshold > 0 && notionalUsd >= domThreshold;
                      const intensity = isWall
                        ? Math.min(
                            1,
                            Math.max(0, (notionalUsd / domThreshold - 1) / 3),
                          )
                        : 0;
                      const barAlpha = isWall ? 0.28 + intensity * 0.22 : 0.14;

                      if (isWall) {
                        wsCtx.fillStyle = hexToRgba(
                          snapBidColor,
                          0.08 + intensity * 0.08,
                        );
                        wsCtx.fillRect(dx, ry, dw, rowH);
                        wsCtx.fillStyle = snapBidColor;
                        wsCtx.fillRect(dx, ry, 2 * dpr, rowH);
                      }

                      const barW = Math.min(1, lvl.qty / maxQty) * dw;
                      wsCtx.fillStyle = hexToRgba(snapBidColor, barAlpha);
                      wsCtx.fillRect(dx + dw - barW, ry, barW, rowH - 1);

                      wsCtx.font = `${isWall ? "600 " : ""}${Math.round(10.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
                      wsCtx.fillStyle = snapBidColor;
                      wsCtx.fillStyle = t.upColor;
                      wsCtx.textAlign = "left";
                      wsCtx.fillText(
                        lvl.price.toFixed(priceDecimals),
                        dx + 12 * dpr,
                        ry + rowH / 2,
                      );
                      wsCtx.fillStyle = isWall
                        ? t.uiTextPrimary
                        : t.uiTextSecondary;
                      wsCtx.textAlign = "right";
                      wsCtx.fillText(fmtQty(lvl.qty), colSizeX, ry + rowH / 2);
                      wsCtx.fillStyle = isWall
                        ? t.uiTextPrimary
                        : t.uiTextMuted;
                      wsCtx.fillText(
                        fmtUsd(notionalUsd),
                        colTotalX,
                        ry + rowH / 2,
                      );
                    });
                  }
                  wsCtx.restore();
                }
              }

              // T&S Panel
              const tapeEl = document.querySelector(
                "[data-tsh-tape-panel]",
              ) as HTMLElement | null;
              if (tapeEl && storeState.showTapePanel) {
                const tRect = tapeEl.getBoundingClientRect();
                if (tRect.width > 0 && tRect.height > 0) {
                  const tx = (tRect.left - wsRect.left) * dpr;
                  const ty = (tRect.top - wsRect.top) * dpr;
                  const tw = tRect.width * dpr;
                  const th = tRect.height * dpr;

                  wsCtx.save();
                  wsCtx.beginPath();
                  wsCtx.rect(tx, ty, tw, th);
                  wsCtx.clip();

                  wsCtx.fillStyle = t.uiSurface;
                  wsCtx.fillRect(tx, ty, tw, th);
                  wsCtx.strokeStyle = t.uiBorder;
                  wsCtx.lineWidth = Math.max(1, dpr);
                  wsCtx.strokeRect(tx + 0.5, ty + 0.5, tw - 1, th - 1);

                  const hdrH = 36 * dpr;
                  wsCtx.fillStyle = t.uiTextPrimary;
                  wsCtx.font = `600 ${Math.round(11 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
                  wsCtx.textBaseline = "middle";
                  wsCtx.textAlign = "left";
                  wsCtx.fillText("Time & Sales", tx + 12 * dpr, ty + hdrH / 2);

                  // Filter pill ("Big Only" / "All Ticks") + close X
                  const filterLabel = storeState.tapeOnlyBigTrades
                    ? "Big Only"
                    : "All Ticks";
                  wsCtx.font = `500 ${Math.round(10 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
                  const pillW = wsCtx.measureText(filterLabel).width + 14 * dpr;
                  const pillH = 20 * dpr;
                  const pillX = tx + tw - 28 * dpr - pillW;
                  const pillY = ty + (hdrH - pillH) / 2;
                  wsCtx.fillStyle = storeState.tapeOnlyBigTrades
                    ? t.uiSubtle
                    : t.uiElevated;
                  drawRoundedRectPath(
                    wsCtx,
                    pillX,
                    pillY,
                    pillW,
                    pillH,
                    2 * dpr,
                  );
                  wsCtx.fill();
                  wsCtx.strokeStyle = storeState.tapeOnlyBigTrades
                    ? t.uiBorderStrong
                    : t.uiBorder;
                  wsCtx.stroke();
                  wsCtx.fillStyle = storeState.tapeOnlyBigTrades
                    ? t.uiTextPrimary
                    : t.uiTextSecondary;
                  wsCtx.textAlign = "center";
                  wsCtx.fillText(filterLabel, pillX + pillW / 2, ty + hdrH / 2);

                  wsCtx.fillStyle = t.uiTextSecondary;
                  wsCtx.textAlign = "right";
                  wsCtx.fillText("×", tx + tw - 12 * dpr, ty + hdrH / 2);

                  wsCtx.strokeStyle = t.uiBorder;
                  wsCtx.beginPath();
                  wsCtx.moveTo(tx, ty + hdrH);
                  wsCtx.lineTo(tx + tw, ty + hdrH);
                  wsCtx.stroke();

                  // Column headers: Time | Price | Qty | Value
                  const colHdrTop = ty + hdrH;
                  const colHdrH = 22 * dpr;
                  const colTimeX = tx + 12 * dpr;
                  const colPriceX = tx + tw * 0.28;
                  const colQtyX = tx + tw * 0.74;
                  const colValX = tx + tw - 12 * dpr;

                  wsCtx.font = `500 ${Math.round(10 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
                  wsCtx.fillStyle = t.uiTextMuted;
                  wsCtx.textAlign = "left";
                  wsCtx.fillText("Time", colTimeX, colHdrTop + colHdrH / 2);
                  wsCtx.fillText("Price", colPriceX, colHdrTop + colHdrH / 2);
                  wsCtx.textAlign = "right";
                  wsCtx.fillText("Qty", colQtyX, colHdrTop + colHdrH / 2);
                  wsCtx.fillText("Value", colValX, colHdrTop + colHdrH / 2);

                  wsCtx.beginPath();
                  wsCtx.moveTo(tx, colHdrTop + colHdrH);
                  wsCtx.lineTo(tx + tw, colHdrTop + colHdrH);
                  wsCtx.stroke();

                  const trades = storeState.tapeOnlyBigTrades
                    ? aggregatorRef.current.getBigTrades(
                        storeState.bigTrades.filterMin,
                        storeState.bigTrades.filterMax,
                        storeState.bigTrades.inputMode,
                        60,
                      )
                    : aggregatorRef.current.getRecentTrades().slice(0, 60);

                  const bodyTop = colHdrTop + colHdrH;
                  const rowH = 21 * dpr;
                  const maxRows = Math.floor((ty + th - bodyTop) / rowH);

                  trades.slice(0, maxRows).forEach((tr, i) => {
                    const ry = bodyTop + i * rowH;
                    const isBuy = !tr.isBuyerMaker;
                    const sideColor = isBuy ? t.upColor : t.downColor;
                    const metric =
                      storeState.bigTrades.inputMode === "quote_usd"
                        ? tr.quoteQty
                        : tr.qty;
                    const isBig =
                      metric >= storeState.bigTrades.filterMin &&
                      (storeState.bigTrades.filterMax <= 0 ||
                        metric <= storeState.bigTrades.filterMax);

                    if (isBig) {
                      wsCtx.fillStyle = hexToRgba(sideColor, 0.16);
                      wsCtx.fillRect(tx, ry, tw, rowH);
                    }

                    wsCtx.strokeStyle = t.uiBorder;
                    wsCtx.beginPath();
                    wsCtx.moveTo(tx, ry + rowH - 0.5);
                    wsCtx.lineTo(tx + tw, ry + rowH - 0.5);
                    wsCtx.stroke();

                    wsCtx.font = `${isBig ? "600 " : ""}${Math.round(10 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
                    wsCtx.fillStyle = t.uiTextMuted;
                    wsCtx.textAlign = "left";
                    wsCtx.fillText(fmtTime(tr.time), colTimeX, ry + rowH / 2);

                    wsCtx.font = `${isBig ? "600 " : ""}${Math.round(10.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
                    wsCtx.fillStyle = sideColor;
                    wsCtx.fillText(
                      tr.price.toFixed(priceDecimals),
                      colPriceX,
                      ry + rowH / 2,
                    );

                    wsCtx.fillStyle = t.uiTextPrimary;
                    wsCtx.textAlign = "right";
                    wsCtx.fillText(fmtQty(tr.qty), colQtyX, ry + rowH / 2);

                    wsCtx.fillStyle = isBig
                      ? t.uiTextPrimary
                      : t.uiTextSecondary;
                    wsCtx.fillText(fmtUsd(tr.quoteQty), colValX, ry + rowH / 2);
                  });

                  wsCtx.restore();
                }
              }

              // Footer bar
              const footerEl = document.querySelector(
                "[data-tsh-footer]",
              ) as HTMLElement | null;
              if (footerEl) {
                await paintDomSubtreeToCanvas(wsCtx, footerEl, wsRect, dpr);
              }

              outCanvas = wsCanvas;
            }
          }
        }
      }

      const prefix =
        snapshotMode === "full_workspace" ? "TSH_Workspace" : "TSH";
      const filename = `${prefix}_${sym}_${tf}_${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}_${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}.png`;

      const triggerDownload = (
        url: string,
        revokeAfter: boolean,
        toastMsg?: string,
      ) => {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);

        if (revokeAfter) {
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        }

        setSnapshotToast(toastMsg ?? `Saved ${filename}`);
      };

      const downloadCanvas = (toastMsg?: string) => {
        try {
          outCanvas.toBlob((blob) => {
            if (blob) {
              triggerDownload(URL.createObjectURL(blob), true, toastMsg);
            } else {
              triggerDownload(
                outCanvas.toDataURL("image/png"),
                false,
                toastMsg,
              );
            }
          }, "image/png");
        } catch {
          triggerDownload(outCanvas.toDataURL("image/png"), false, toastMsg);
        }
      };

      if (snapshotAction === "clipboard") {
        if (
          typeof navigator !== "undefined" &&
          navigator.clipboard &&
          typeof ClipboardItem !== "undefined"
        ) {
          outCanvas.toBlob(async (blob) => {
            if (!blob) {
              downloadCanvas(`Clipboard unavailable — saved ${filename}`);
              return;
            }
            try {
              await navigator.clipboard.write([
                new ClipboardItem({ "image/png": blob }),
              ]);
              setSnapshotToast(
                snapshotMode === "full_workspace"
                  ? "Copied workspace snapshot to clipboard"
                  : "Copied chart snapshot to clipboard",
              );
            } catch {
              triggerDownload(
                URL.createObjectURL(blob),
                true,
                `Clipboard blocked — saved ${filename}`,
              );
            }
          }, "image/png");
        } else {
          downloadCanvas(`Clipboard unsupported — saved ${filename}`);
        }
        return;
      }

      downloadCanvas();
    }, [aggregatorRef]);

    useEffect(() => {
      if (snapshotTrigger <= 0) return;
      void captureChartSnapshot();
    }, [snapshotTrigger, captureChartSnapshot]);

    useEffect(() => {
      if (!snapshotToast) return;

      const timer = window.setTimeout(() => setSnapshotToast(null), 2600);
      return () => window.clearTimeout(timer);
    }, [snapshotToast]);
    const prevLastPriceRef = useRef<number | null>(null);
    const draggingAlertIdRef = useRef<string | null>(null);

    // ============================================================
    // Blok A.1 — Ref baris alert (untuk update DOM posisi saat pan/zoom)
    // ============================================================
    const selectedAlertId = useTerminalStore((s) => s.selectedAlertId);
    const [editingAlertId, setEditingAlertId] = useState<string | null>(null);
    const [editingAlertDraft, setEditingAlertDraft] = useState<string>("");
    const repeatAlertCooldownRef = useRef(new Map<string, number>());
    const alertRowRefs = useRef(new Map<string, HTMLDivElement>());
    const priceAlertsRef = useRef<PriceAlert[]>(priceAlerts);
    priceAlertsRef.current = priceAlerts;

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

    const visibleAbsorptions = useMemo(
      () =>
        indicators
          .filter((i) => i.id === "absorption" && i.visible)
          .map((i) => i.absorption ?? DEFAULT_ABSORPTION_SETTINGS),
      [indicators],
    );

    const visibleLiquidations = useMemo(
      () =>
        indicators
          .filter((i) => i.id === "liquidations" && i.visible)
          .map((i) => i.liquidations ?? DEFAULT_LIQUIDATIONS_SETTINGS),
      [indicators],
    );

    const visibleLiquidityHeatmaps = useMemo(
      () =>
        indicators
          .filter((i) => i.id === "liquidity_heatmap" && i.visible)
          .map((i) => i.liquidityHeatmap ?? DEFAULT_LIQUIDITY_HEATMAP_SETTINGS),
      [indicators],
    );

    const activeDeltaInstance = useMemo(
      () => indicators.find((i) => i.id === "delta" && i.visible),
      [indicators],
    );
    const deltaStyle = activeDeltaInstance?.delta ?? DEFAULT_DELTA_SETTINGS;
    const showDeltaBars =
      Boolean(activeDeltaInstance) && (deltaStyle.showHistogram ?? true);
    const showCvdLine =
      Boolean(activeDeltaInstance) && Boolean(deltaStyle.showCvdLine);
    const showDeltaPane = showDeltaBars || showCvdLine;

    const activeOpenInterestInstance = useMemo(
      () => indicators.find((i) => i.id === "open_interest" && i.visible),
      [indicators],
    );
    const showOpenInterest = Boolean(activeOpenInterestInstance);
    const openInterestStyle =
      activeOpenInterestInstance?.openInterest ??
      DEFAULT_OPEN_INTEREST_SETTINGS;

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
    deltaStyleRef.current = {
      ...deltaStyle,
      asciiRender: showDeltaBars ? Boolean(deltaStyle.asciiRender) : false,
    };

    const openInterestStyleRef = useRef(openInterestStyle);
    openInterestStyleRef.current = openInterestStyle;

    const symbolRef = useRef(symbol);
    symbolRef.current = symbol;

    const timeframeRef = useRef(timeframe);
    timeframeRef.current = timeframe;

    const activeHeatmapCfg = visibleLiquidityHeatmaps[0] ?? null;
    const activeHeatmapCfgRef = useRef(activeHeatmapCfg);
    activeHeatmapCfgRef.current = activeHeatmapCfg;

    const heatmapTrackerRef = useRef<LiquidityHeatmapTracker | null>(null);
    if (!heatmapTrackerRef.current) {
      const initCfg = activeHeatmapCfg ?? DEFAULT_LIQUIDITY_HEATMAP_SETTINGS;
      heatmapTrackerRef.current = new LiquidityHeatmapTracker(
        symbol,
        getSymbolBaseTick(symbol),
        timeframe,
        initCfg.binMultiplier,
        initCfg.minWallUsd,
      );
    }

    const prevHeatmapSymbolRef = useRef(symbol);
    const prevHeatmapTfRef = useRef(timeframe);
    if (prevHeatmapSymbolRef.current !== symbol) {
      heatmapTrackerRef.current.reset(
        symbol,
        getSymbolBaseTick(symbol),
        timeframe,
      );
      prevHeatmapSymbolRef.current = symbol;
      prevHeatmapTfRef.current = timeframe;
    } else if (prevHeatmapTfRef.current !== timeframe) {
      heatmapTrackerRef.current.setTimeframe(timeframe);
      prevHeatmapTfRef.current = timeframe;
    }

    const currentWallTracks =
      activeHeatmapCfg && heatmapTrackerRef.current
        ? heatmapTrackerRef.current.getTracks(activeHeatmapCfg)
        : [];

    const optionsRef = useRef({
      symbol,
      footprints: visibleFootprints,
      footprintTables: visibleFootprintTables,
      bigTradesList: visibleBigTrades,
      volumeProfiles: visibleVolumeProfiles,
      vwaps: visibleVwaps,
      absorptions: visibleAbsorptions,
      liquidations: visibleLiquidations,
      liquidityHeatmaps: visibleLiquidityHeatmaps,
      liquidityWallTracks: currentWallTracks,
      theme,
    });
    optionsRef.current = {
      symbol,
      footprints: visibleFootprints,
      footprintTables: visibleFootprintTables,
      bigTradesList: visibleBigTrades,
      volumeProfiles: visibleVolumeProfiles,
      vwaps: visibleVwaps,
      absorptions: visibleAbsorptions,
      liquidations: visibleLiquidations,
      liquidityHeatmaps: visibleLiquidityHeatmaps,
      liquidityWallTracks: currentWallTracks,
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

    // ============================================================
    // Blok 2 — State & Ref
    // ============================================================
    const [hud, setHud] = useState<HudStats | null>(null);
    const [isAutoScale, setIsAutoScale] = useState<boolean>(true);
    const [containerHeight, setContainerHeight] = useState<number>(600);
    const [isScrolledLeft, setIsScrolledLeft] = useState(false);
    const [quickRuler, setQuickRuler] = useState<QuickRulerState | null>(null);
    const quickRulerRef = useRef<QuickRulerState | null>(null);

    // Reset prevLastPriceRef saat symbol berubah
    useEffect(() => {
      prevLastPriceRef.current = null;
    }, [symbol]);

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
        const isAsciiBody = Boolean(t.asciiCandles);
        candleSeries.applyOptions({
          upColor: isAsciiBody ? "rgba(0,0,0,0)" : t.upColor,
          downColor: isAsciiBody ? "rgba(0,0,0,0)" : t.downColor,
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

    const syncOpenInterestSeries = useRef(() => {
      const oiDeltaSeries = oiDeltaSeriesRef.current;
      const oiLineSeries = oiLineSeriesRef.current;
      if (!oiDeltaSeries || !oiLineSeries) return;

      const oiStyle = openInterestStyleRef.current;
      const points = aggregatorRef.current.getOpenInterestPoints();
      if (points.length === 0) {
        oiDeltaSeries.setData([]);
        oiLineSeries.setData([]);
        return;
      }

      const candles = aggregatorRef.current.getCandles();
      const closeByTime = new Map<number, number>();
      for (const c of candles) {
        closeByTime.set(c.time, c.close);
      }
      const fallbackPrice = candles[candles.length - 1]?.close ?? 1;

      const histData: Array<{ time: Time; value: number; color: string }> = [];
      const lineData: Array<{ time: Time; value: number }> = [];

      for (const pt of points) {
        const mult =
          oiStyle.unit === "usdt"
            ? (closeByTime.get(pt.time) ?? fallbackPrice)
            : 1;
        const deltaVal = pt.oiDelta * mult;
        const totalVal = pt.openInterest * mult;

        histData.push({
          time: pt.time as Time,
          value: deltaVal,
          color:
            deltaVal >= 0
              ? hexToRgba(oiStyle.positiveColor, 0.78)
              : hexToRgba(oiStyle.negativeColor, 0.78),
        });
        lineData.push({
          time: pt.time as Time,
          value: totalVal,
        });
      }

      oiDeltaSeries.setData(histData);
      oiLineSeries.setData(lineData);
    });

    // ============================================================
    // Blok B — syncAxisBadgesDom: sync posisi garis alert lewat DOM
    // ============================================================
    const syncAxisBadgesDom = useRef(() => {
      const series = candleSeriesRef.current;
      const container = containerRef.current;
      if (!series || !container) {
        return;
      }

      // Sync posisi semua baris alert (langsung via DOM, ikut pan/zoom mulus)
      for (const alert of priceAlertsRef.current) {
        const rowEl = alertRowRefs.current.get(alert.id);
        if (!rowEl) continue;
        const yAlert = series.priceToCoordinate(alert.price);
        if (yAlert === null || yAlert < 0 || yAlert > container.clientHeight) {
          rowEl.style.display = "none";
        } else {
          rowEl.style.display = "block";
          rowEl.style.transform = `translate3d(0, ${Math.round(yAlert)}px, 0) translateY(-50%)`;
        }
      }

      const latest = aggregatorRef.current.getLatestCandle();
      const lastEl = lastBadgeElRef.current;
      const askEl = askBadgeElRef.current;
      const bidEl = bidBadgeElRef.current;

      if (!latest || !lastEl || !askEl || !bidEl) {
        return;
      }

      const t = themeRef.current;
      const decimals = getPriceDecimals(symbolRef.current, latest.close);
      const tableReservedPx = activeTableRowsRef.current * 17;
      const maxBottom = Math.max(
        40,
        container.clientHeight - 28 - tableReservedPx,
      );

      // ============================================================
      // Patch Bagian A — Kunci lebar badge ke lebar kolom price axis kanan
      // (table tr:first-child td:last-child) supaya kotak harga live +
      // countdown, Ask, dan Bid sejajar rata di dalam kolom price axis
      // tanpa melebar ke area candle.
      // ============================================================
      const priceAxisCell = container.querySelector(
        "table tr:first-child td:last-child",
      ) as HTMLElement | null;
      const axisWidth = priceAxisCell?.offsetWidth ?? 0;

      if (axisWidth > 0) {
        lastEl.style.width = `${axisWidth}px`;
        const askPriceBox = askPriceTextRef.current?.parentElement;
        if (askPriceBox) {
          askPriceBox.style.width = `${axisWidth}px`;
        }
        const bidPriceBox = bidPriceTextRef.current?.parentElement;
        if (bidPriceBox) {
          bidPriceBox.style.width = `${axisWidth}px`;
        }
      }

      interface BadgeSlot {
        el: HTMLDivElement;
        top: number;
        height: number;
      }
      const visibleSlots: BadgeSlot[] = [];

      const yLast = series.priceToCoordinate(latest.close);
      if (yLast !== null) {
        const tfSec = TIMEFRAME_SECONDS[timeframeRef.current];
        const serverNowMs = streamRef.current?.getServerNowMs() ?? Date.now();
        const nowSec = Math.floor(serverNowMs / 1000);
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

    // Sync posisi alert saat list alert berubah (tambah/hapus/trigger/re-arm)
    useEffect(() => {
      syncAxisBadgesDom.current();
    }, [priceAlerts]);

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

      // Bind ref segera setelah series dibuat agar render overlay alert
      // (yang membaca candleSeriesRef.current) tidak kena undefined.
      candleSeriesRef.current = candleSeries;

      const deltaSeries = chart.addSeries(HistogramSeries, {
        priceScaleId: "delta",
        priceFormat: { type: "volume" },
      });

      const cvdSeries = chart.addSeries(LineSeries, {
        priceScaleId: "cvd-overlay",
        color:
          deltaStyleRef.current.cvdColor ?? DEFAULT_DELTA_SETTINGS.cvdColor,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: true,
        crosshairMarkerRadius: 3,
        priceFormat: { type: "volume" },
      });
      cvdSeriesRef.current = cvdSeries;

      chart.priceScale("cvd-overlay").applyOptions({
        visible: false,
        scaleMargins: { top: 0.83, bottom: 0.01 },
      });

      const deltaAsciiPrimitive = new DeltaAsciiPrimitive(
        aggregatorRef.current,
        () => deltaStyleRef.current,
        () => themeRef.current,
      );
      deltaSeries.attachPrimitive(deltaAsciiPrimitive);
      deltaAsciiPrimitiveRef.current = deltaAsciiPrimitive;

      chart.priceScale("delta").applyOptions({
        scaleMargins: { top: 0.83, bottom: 0.01 },
      });

      const oiDeltaSeries = chart.addSeries(HistogramSeries, {
        priceScaleId: "oi",
        priceFormat: { type: "volume" },
        lastValueVisible: false,
        priceLineVisible: false,
      });

      const oiLineSeries = chart.addSeries(LineSeries, {
        priceScaleId: "oi_line",
        color: DEFAULT_OPEN_INTEREST_SETTINGS.lineColor,
        lineWidth: 2,
        priceFormat: { type: "volume" },
        lastValueVisible: false,
        priceLineVisible: false,
      });

      const primitive = new FootprintPrimitive(
        aggregatorRef.current,
        optionsRef.current,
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

      chart.timeScale().subscribeVisibleLogicalRangeChange((logicalRange) => {
        applyCandleAppearance.current();
        syncAxisBadgesDom.current();

        const candles = aggregatorRef.current.getCandles();
        if (logicalRange && candles.length > 0) {
          const barsFromLatest = candles.length - 1 - logicalRange.to;
          const nextScrolled = barsFromLatest > 2;
          setIsScrolledLeft((prev) =>
            prev === nextScrolled ? prev : nextScrolled,
          );

          if (logicalRange.from < 20) {
            void streamRef.current?.loadOlderKlines(candles[0].time);
          }
        } else {
          setIsScrolledLeft((prev) => (prev ? false : prev));
        }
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

      // ============================================================
      // Blok 3B — Pointer, Quick Ruler, Double-Click Scale Reset & Cleanup
      // + Blok B — Price Alert Interaction
      // ============================================================
      const onPointerDown = (e: PointerEvent) => {
        const isRulerTrigger = e.button === 1 || (e.button === 0 && e.shiftKey);
        if (isRulerTrigger) {
          const rect = el.getBoundingClientRect();
          const cssX = e.clientX - rect.left;
          const cssY = e.clientY - rect.top;
          const paneW = chart.timeScale().width();
          const tsH =
            typeof chart.timeScale().height === "function"
              ? chart.timeScale().height()
              : 28;

          if (
            cssX >= 0 &&
            cssX <= paneW &&
            cssY >= 0 &&
            cssY <= rect.height - tsH
          ) {
            const startPrice = candleSeries.coordinateToPrice(cssY);
            const startLogical = chart.timeScale().coordinateToLogical(cssX);
            if (startPrice !== null && startLogical !== null) {
              e.preventDefault();
              setChartPanEnabled(false);
              const initialRuler: QuickRulerState = {
                startX: cssX,
                startY: cssY,
                endX: cssX,
                endY: cssY,
                startPrice: Number(startPrice),
                endPrice: Number(startPrice),
                startLogical: Number(startLogical),
                endLogical: Number(startLogical),
              };
              quickRulerRef.current = initialRuler;
              setQuickRuler(initialRuler);
              return;
            }
          }
        }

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

        // ============================================================
        // Blok B.1 — Price Alert Placement (setelah Quick Ruler check)
        // ============================================================
        if (state.isAlertMode && point) {
          state.addPriceAlert(state.symbol, point.price);
          return;
        }

        if (state.activeTool === "cursor" && !state.isAlertMode) {
          const symAlerts = state.priceAlertsBySymbol[state.symbol] ?? [];
          let hitAlertId: string | null = null;
          let minDeltaY = 7; // toleransi klik 6px di sekitar garis alert
          for (const alt of symAlerts) {
            const altY = candleSeries.priceToCoordinate(alt.price);
            if (altY === null || altY === undefined) continue;
            const dy = Math.abs(cssY - altY);
            if (dy <= minDeltaY) {
              minDeltaY = dy;
              hitAlertId = alt.id;
            }
          }
          if (hitAlertId) {
            state.setSelectedAlertId(hitAlertId);
            draggingAlertIdRef.current = hitAlertId;
            chartRef.current?.applyOptions({
              handleScroll: { pressedMouseMove: false },
            });
            return;
          }
          if (state.selectedAlertId) {
            state.setSelectedAlertId(null);
          }
        }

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
            // Snapshot history sebelum mulai edit drawing (untuk Undo)
            state.pushDrawingSnapshot(state.symbol);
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
        if (quickRulerRef.current) {
          const rect = el.getBoundingClientRect();
          const paneW = chart.timeScale().width();
          const tsH =
            typeof chart.timeScale().height === "function"
              ? chart.timeScale().height()
              : 28;
          const clampedX = Math.max(0, Math.min(paneW, e.clientX - rect.left));
          const clampedY = Math.max(
            0,
            Math.min(rect.height - tsH, e.clientY - rect.top),
          );
          const endPrice = candleSeries.coordinateToPrice(clampedY);
          const endLogical = chart.timeScale().coordinateToLogical(clampedX);
          if (endPrice !== null && endLogical !== null) {
            const nextRuler: QuickRulerState = {
              ...quickRulerRef.current,
              endX: clampedX,
              endY: clampedY,
              endPrice: Number(endPrice),
              endLogical: Number(endLogical),
            };
            quickRulerRef.current = nextRuler;
            setQuickRuler(nextRuler);
          }
          return;
        }

        const rect = el.getBoundingClientRect();
        const cssX = e.clientX - rect.left;
        const cssY = e.clientY - rect.top;

        const state = useTerminalStore.getState();
        const useMagnet = state.magnetEnabled || e.ctrlKey || e.metaKey;
        const interaction = drawingInteractionRef.current;

        // ============================================================
        // Blok B.2 — Drag Price Alert (update live)
        // ============================================================
        if (draggingAlertIdRef.current) {
          const nextPrice = candleSeries.coordinateToPrice(cssY);
          if (nextPrice !== null) {
            state.updatePriceAlertPrice(
              state.symbol,
              draggingAlertIdRef.current,
              Number(nextPrice),
            );
          }
          return;
        }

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

        // Hover cursor feedback saat mode cursor / alert mode
        if (state.isAlertMode) {
          el.style.cursor = "crosshair";
        } else if (state.activeTool === "cursor") {
          const hit = drawingPrimitive.hitTestDrawing(cssX, cssY);
          el.style.cursor = hit ? "pointer" : "crosshair";
        } else {
          el.style.cursor = "crosshair";
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        // ============================================================
        // Blok B.3 — Reset Drag Price Alert
        // ============================================================
        if (draggingAlertIdRef.current) {
          draggingAlertIdRef.current = null;
          setChartPanEnabled(true);
          return;
        }

        if (quickRulerRef.current) {
          quickRulerRef.current = null;
          setQuickRuler(null);
          setChartPanEnabled(true);
          return;
        }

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

      // ============================================================
      // Blok C — Keyboard Shortcuts (Undo/Redo/Clone/Esc Alert Mode)
      // ============================================================
      const onKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        const isTyping =
          target?.tagName === "INPUT" ||
          target?.tagName === "TEXTAREA" ||
          target?.isContentEditable;
        if (isTyping) return;

        const state = useTerminalStore.getState();
        const mod = e.ctrlKey || e.metaKey;

        if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
          e.preventDefault();
          state.undoDrawing(state.symbol);
          drawingDirtyRef.current = true;
          return;
        }

        if (
          (mod && e.key.toLowerCase() === "y") ||
          (mod && e.shiftKey && e.key.toLowerCase() === "z")
        ) {
          e.preventDefault();
          state.redoDrawing(state.symbol);
          drawingDirtyRef.current = true;
          return;
        }

        if (mod && e.key.toLowerCase() === "d" && state.selectedDrawingId) {
          e.preventDefault();
          state.cloneDrawing(
            state.symbol,
            state.selectedDrawingId,
            state.footprint.tickSize * 6,
          );
          drawingDirtyRef.current = true;
          return;
        }

        if (e.key === "Escape") {
          if (quickRulerRef.current) {
            quickRulerRef.current = null;
            setQuickRuler(null);
            setChartPanEnabled(true);
            return;
          }
          if (state.isAlertMode) {
            state.setAlertMode(false);
            return;
          }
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
          state.selectedAlertId
        ) {
          e.preventDefault();
          state.removePriceAlert(state.symbol, state.selectedAlertId);
          setEditingAlertId(null);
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
        const paneW = chart.timeScale().width();
        const tsH =
          typeof chart.timeScale().height === "function"
            ? chart.timeScale().height()
            : 28;

        // Double-click Price Scale kanan -> reset autoScale
        if (cssX > paneW) {
          chart.priceScale("right").applyOptions({ autoScale: true });
          setIsAutoScale(true);
          syncAxisBadgesDom.current();
          return;
        }

        // Double-click Time Scale bawah -> reset zoom barSpacing & rightOffset
        if (cssY >= rect.height - tsH) {
          chart.timeScale().applyOptions({ barSpacing: 14, rightOffset: 8 });
          applyCandleAppearance.current();
          syncAxisBadgesDom.current();
          return;
        }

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
      cvdSeriesRef.current = cvdSeries;
      oiDeltaSeriesRef.current = oiDeltaSeries;
      oiLineSeriesRef.current = oiLineSeries;
      primitiveRef.current = primitive;
      drawingPrimitiveRef.current = drawingPrimitive;

      return () => {
        quickRulerRef.current = null;
        draggingAlertIdRef.current = null;
        el.removeEventListener("pointerdown", onPointerDown);
        el.removeEventListener("wheel", onWheel);
        el.removeEventListener("dblclick", onDoubleClick);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("keydown", onKeyDown);
        resizeObserver.disconnect();
        candleSeries.detachPrimitive(primitive);
        candleSeries.detachPrimitive(drawingPrimitive);
        deltaSeries.detachPrimitive(deltaAsciiPrimitive);
        chart.remove();
        chartRef.current = null;
        candleSeriesRef.current = null;
        deltaSeriesRef.current = null;
        cvdSeriesRef.current = null;
        cvdTrackerRef.current = {
          baseCvd: 0,
          currentCandleTime: 0,
          lastCvdValue: 0,
        };
        deltaAsciiPrimitiveRef.current = null;
        oiDeltaSeriesRef.current = null;
        oiLineSeriesRef.current = null;
        primitiveRef.current = null;
        drawingPrimitiveRef.current = null;
      };
    }, [aggregatorRef]);

    // 2. Re-bucket Tick Size secara instan di memori
    useEffect(() => {
      aggregatorRef.current.recalculateTickSize(footprint.tickSize);
      primitiveDirtyRef.current = true;
      syncHud.current();
    }, [footprint.tickSize, aggregatorRef]);

    // 3. Live sync Appearance, Footprint, Footprint Table, Big Trades, Volume Profile, VWAP & Absorption
    useEffect(() => {
      const chart = chartRef.current;
      const candleSeries = candleSeriesRef.current;
      const deltaSeries = deltaSeriesRef.current;
      const cvdSeries = cvdSeriesRef.current;
      if (!chart || !candleSeries || !deltaSeries || !cvdSeries) return;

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

      const showBars = deltaStyle.showHistogram ?? true;
      const isAsciiDelta = showBars && Boolean(deltaStyle.asciiRender);
      const alpha = Math.max(0.1, Math.min(1, deltaStyle.opacity / 100));
      const candles = aggregatorRef.current.getCandles();
      if (candles.length > 0) {
        deltaSeries.setData(
          candles.map((c) => ({
            time: c.time as Time,
            value: c.delta,
            color:
              !showBars || isAsciiDelta
                ? "rgba(0,0,0,0)"
                : c.delta >= 0
                  ? hexToRgba(deltaStyle.upColor, alpha)
                  : hexToRgba(deltaStyle.downColor, alpha),
          })),
        );

        const cvdData = buildCvdSeriesData(
          candles,
          Boolean(deltaStyle.cvdSessionReset),
        );
        cvdSeries.setData(cvdData);
        const lastCandle = candles[candles.length - 1];
        const lastCvd = cvdData[cvdData.length - 1].value;
        cvdTrackerRef.current = {
          baseCvd: lastCvd - lastCandle.delta,
          currentCandleTime: lastCandle.time,
          lastCvdValue: lastCvd,
        };
      } else {
        cvdSeries.setData([]);
        cvdTrackerRef.current = {
          baseCvd: 0,
          currentCandleTime: 0,
          lastCvdValue: 0,
        };
      }

      if (visibleLiquidityHeatmaps[0] && heatmapTrackerRef.current) {
        heatmapTrackerRef.current.updateConfig(visibleLiquidityHeatmaps[0]);
        optionsRef.current = {
          ...optionsRef.current,
          liquidityHeatmaps: visibleLiquidityHeatmaps,
          liquidityWallTracks: heatmapTrackerRef.current.getTracks(
            visibleLiquidityHeatmaps[0],
          ),
        };
      }
      oiLineSeriesRef.current?.applyOptions({
        color: openInterestStyle.lineColor,
      });
      syncOpenInterestSeries.current();
      primitiveRef.current?.setOptions(optionsRef.current);
      deltaAsciiPrimitiveRef.current?.requestUpdate();
      primitiveDirtyRef.current = true;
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
      visibleAbsorptions,
      visibleLiquidations,
      visibleLiquidityHeatmaps,
      deltaStyle,
      showOpenInterest,
      openInterestStyle,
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

    // 4. Toggle visibilitas sub-pane
    useEffect(() => {
      const chart = chartRef.current;
      const deltaSeries = deltaSeriesRef.current;
      const cvdSeries = cvdSeriesRef.current;
      const oiDeltaSeries = oiDeltaSeriesRef.current;
      const oiLineSeries = oiLineSeriesRef.current;
      if (
        !chart ||
        !deltaSeries ||
        !cvdSeries ||
        !oiDeltaSeries ||
        !oiLineSeries
      )
        return;

      const tableHeightPx = activeTableRows * 17;
      const safeHeight = Math.max(300, containerHeight);
      const tableMarginRatio =
        tableHeightPx > 0 ? Math.min(0.42, tableHeightPx / safeHeight) : 0;

      const subPaneHeight = showDeltaPane && showOpenInterest ? 0.13 : 0.16;
      let cursorBottom = tableMarginRatio > 0 ? tableMarginRatio + 0.01 : 0.01;

      const showOiHist =
        showOpenInterest &&
        (openInterestStyle.displayMode === "delta_histogram" ||
          openInterestStyle.displayMode === "both");
      const showOiLine =
        showOpenInterest &&
        (openInterestStyle.displayMode === "oi_line" ||
          openInterestStyle.displayMode === "both");

      oiDeltaSeries.applyOptions({ visible: showOiHist });
      oiLineSeries.applyOptions({ visible: showOiLine });

      if (showOpenInterest) {
        const oiTop = Math.max(0.45, 1 - cursorBottom - subPaneHeight);
        const oiMargins = { top: oiTop, bottom: cursorBottom };
        chart.priceScale("oi").applyOptions({ scaleMargins: oiMargins });
        chart.priceScale("oi_line").applyOptions({ scaleMargins: oiMargins });
        cursorBottom += subPaneHeight + 0.01;
      }

      deltaSeries.applyOptions({
        visible: showDeltaPane,
        lastValueVisible: showDeltaBars,
      });
      cvdSeries.applyOptions({
        visible: showCvdLine,
        color: deltaStyle.cvdColor ?? DEFAULT_DELTA_SETTINGS.cvdColor,
        lastValueVisible: showCvdLine && !showDeltaBars,
      });
      if (showDeltaPane) {
        const deltaTop = Math.max(0.45, 1 - cursorBottom - subPaneHeight);
        const margins = {
          top: deltaTop,
          bottom: cursorBottom,
        };
        chart.priceScale("delta").applyOptions({
          scaleMargins: margins,
        });
        chart.priceScale("cvd-overlay").applyOptions({
          visible: false,
          scaleMargins: margins,
        });
        cursorBottom += subPaneHeight + 0.01;
      }

      const rightBottom = Math.min(0.68, Math.max(0.06, cursorBottom + 0.02));
      chart.priceScale("right").applyOptions({
        scaleMargins: {
          top: 0.08,
          bottom: rightBottom,
        },
      });

      syncAxisBadgesDom.current();
    }, [
      showDeltaBars,
      showCvdLine,
      showDeltaPane,
      deltaStyle.cvdColor,
      showOpenInterest,
      openInterestStyle.displayMode,
      activeTableRows,
      containerHeight,
    ]);

    // 5. Connect BinanceStream + Reset Y-Axis AutoScale saat ganti pair/TF
    useEffect(() => {
      const candleSeries = candleSeriesRef.current;
      const deltaSeries = deltaSeriesRef.current;
      if (!candleSeries || !deltaSeries) return;

      const currentTick = useTerminalStore.getState().footprint.tickSize;
      aggregatorRef.current.reset(timeframe, currentTick, symbol);
      candleSeries.setData([]);
      deltaSeries.setData([]);
      cvdSeriesRef.current?.setData([]);
      cvdTrackerRef.current = {
        baseCvd: 0,
        currentCandleTime: 0,
        lastCvdValue: 0,
      };
      deltaAsciiPrimitiveRef.current?.requestUpdate();
      oiDeltaSeriesRef.current?.setData([]);
      oiLineSeriesRef.current?.setData([]);
      internalDepthRef.current = null;
      hoveredTimeRef.current = null;
      draftDrawingRef.current = null;
      drawingInteractionRef.current = null;
      lastSeriesTimeRef.current = 0;
      lastHudSigRef.current = "";
      prevLastPriceRef.current = null;
      setHud(null);

      chartRef.current?.priceScale("right").applyOptions({ autoScale: true });
      setIsAutoScale(true);

      let hudDirty = false;
      let rafId = 0;

      const frameLoop = () => {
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

        const serverNowMs = streamRef.current?.getServerNowMs() ?? Date.now();
        const rolled = aggregatorRef.current.ensureCurrentBucket(serverNowMs);
        if (rolled) {
          candleSeries.update({
            time: rolled.time as Time,
            open: rolled.open,
            high: rolled.high,
            low: rolled.low,
            close: rolled.close,
          });
          const showBars = deltaStyleRef.current.showHistogram ?? true;
          deltaSeries.update({
            time: rolled.time as Time,
            value: 0,
            color:
              !showBars || deltaStyleRef.current.asciiRender
                ? "rgba(0,0,0,0)"
                : hexToRgba(deltaStyleRef.current.upColor, 0.5),
          });

          const sessionReset = Boolean(deltaStyleRef.current.cvdSessionReset);
          const crossedDay =
            sessionReset &&
            cvdTrackerRef.current.currentCandleTime > 0 &&
            Math.floor(rolled.time / UTC_DAY_SEC) !==
              Math.floor(cvdTrackerRef.current.currentCandleTime / UTC_DAY_SEC);
          const nextBaseCvd = crossedDay
            ? 0
            : cvdTrackerRef.current.lastCvdValue;
          cvdTrackerRef.current = {
            baseCvd: nextBaseCvd,
            currentCandleTime: rolled.time,
            lastCvdValue: nextBaseCvd,
          };
          cvdSeriesRef.current?.update({
            time: rolled.time as Time,
            value: nextBaseCvd,
          });
          deltaAsciiPrimitiveRef.current?.requestUpdate();
          primitiveDirtyRef.current = true;
          hudDirty = true;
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
          const isAsciiDl = Boolean(dl.asciiRender);
          const showBars = dl.showHistogram ?? true;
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
                !showBars || isAsciiDl
                  ? "rgba(0,0,0,0)"
                  : c.delta >= 0
                    ? hexToRgba(dl.upColor, alpha)
                    : hexToRgba(dl.downColor, alpha),
            })),
          );
          const cvdData = buildCvdSeriesData(
            allCandles,
            Boolean(deltaStyleRef.current.cvdSessionReset),
          );
          cvdSeriesRef.current?.setData(cvdData);
          if (allCandles.length > 0) {
            const last = allCandles[allCandles.length - 1];
            const lastCvd = cvdData[cvdData.length - 1].value;
            cvdTrackerRef.current = {
              baseCvd: lastCvd - last.delta,
              currentCandleTime: last.time,
              lastCvdValue: lastCvd,
            };
          }
          deltaAsciiPrimitiveRef.current?.requestUpdate();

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
        onOlderKlinesLoaded: (klines) => {
          if (klines.length === 0) return;
          const timeScale = chartRef.current?.timeScale();
          const prevRange = timeScale?.getVisibleLogicalRange() ?? null;
          const prevCount = aggregatorRef.current.getCandles().length;

          aggregatorRef.current.seedHistoricalCandles(klines);
          const allCandles = aggregatorRef.current.getCandles();
          const addedCount = allCandles.length - prevCount;
          const dl = deltaStyleRef.current;
          const isAsciiDl = Boolean(dl.asciiRender);
          const showBars = dl.showHistogram ?? true;
          const alpha = Math.max(0.1, Math.min(1, dl.opacity / 100));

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
                !showBars || isAsciiDl
                  ? "rgba(0,0,0,0)"
                  : c.delta >= 0
                    ? hexToRgba(dl.upColor, alpha)
                    : hexToRgba(dl.downColor, alpha),
            })),
          );
          const cvdData = buildCvdSeriesData(
            allCandles,
            Boolean(deltaStyleRef.current.cvdSessionReset),
          );
          cvdSeriesRef.current?.setData(cvdData);
          if (allCandles.length > 0) {
            const last = allCandles[allCandles.length - 1];
            const lastCvd = cvdData[cvdData.length - 1].value;
            cvdTrackerRef.current = {
              baseCvd: lastCvd - last.delta,
              currentCandleTime: last.time,
              lastCvdValue: lastCvd,
            };
          }
          deltaAsciiPrimitiveRef.current?.requestUpdate();

          if (prevRange && addedCount > 0 && timeScale) {
            timeScale.setVisibleLogicalRange({
              from: prevRange.from + addedCount,
              to: prevRange.to + addedCount,
            });
          }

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
          const isAsciiDl = Boolean(dl.asciiRender);
          const showBars = dl.showHistogram ?? true;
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
                  !showBars || isAsciiDl
                    ? "rgba(0,0,0,0)"
                    : c.delta >= 0
                      ? hexToRgba(dl.upColor, alpha)
                      : hexToRgba(dl.downColor, alpha),
              })),
            );
            const cvdData = buildCvdSeriesData(
              allCandles,
              Boolean(deltaStyleRef.current.cvdSessionReset),
            );
            cvdSeriesRef.current?.setData(cvdData);
            const last = allCandles[allCandles.length - 1];
            const lastCvd = cvdData[cvdData.length - 1].value;
            cvdTrackerRef.current = {
              baseCvd: lastCvd - last.delta,
              currentCandleTime: last.time,
              lastCvdValue: lastCvd,
            };
          }
          deltaAsciiPrimitiveRef.current?.requestUpdate();

          primitiveDirtyRef.current = true;
          drawingDirtyRef.current = true;
          hudDirty = true;
        },
        onTrade: (trade) => {
          const hmCfg = activeHeatmapCfgRef.current;
          const hmTracker = heatmapTrackerRef.current;
          if (hmCfg && hmTracker) {
            const prevRev = hmTracker.getRevision();
            hmTracker.onTradePrice(trade.price);
            if (hmTracker.getRevision() !== prevRev) {
              optionsRef.current = {
                ...optionsRef.current,
                liquidityHeatmaps: [hmCfg],
                liquidityWallTracks: hmTracker.getTracks(hmCfg),
              };
              primitiveRef.current?.setOptions(optionsRef.current);
            }
          }

          const updatedCandle = aggregatorRef.current.processTrade(trade);
          const dl = deltaStyleRef.current;
          const isAsciiDl = Boolean(dl.asciiRender);
          const showBars = dl.showHistogram ?? true;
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
                !showBars || isAsciiDl
                  ? "rgba(0,0,0,0)"
                  : latestCandle.delta >= 0
                    ? hexToRgba(dl.upColor, alpha)
                    : hexToRgba(dl.downColor, alpha),
            });

            const sessionReset = Boolean(dl.cvdSessionReset);
            if (safeTime !== cvdTrackerRef.current.currentCandleTime) {
              const crossedDay =
                sessionReset &&
                cvdTrackerRef.current.currentCandleTime > 0 &&
                Math.floor(safeTime / UTC_DAY_SEC) !==
                  Math.floor(
                    cvdTrackerRef.current.currentCandleTime / UTC_DAY_SEC,
                  );
              cvdTrackerRef.current.baseCvd = crossedDay
                ? 0
                : cvdTrackerRef.current.lastCvdValue;
              cvdTrackerRef.current.currentCandleTime = safeTime;
            }
            const nextCvd = cvdTrackerRef.current.baseCvd + latestCandle.delta;
            cvdTrackerRef.current.lastCvdValue = nextCvd;
            cvdSeriesRef.current?.update({
              time: safeTime as Time,
              value: nextCvd,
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
                    !showBars || isAsciiDl
                      ? "rgba(0,0,0,0)"
                      : c.delta >= 0
                        ? hexToRgba(dl.upColor, alpha)
                        : hexToRgba(dl.downColor, alpha),
                })),
              );
              const cvdData = buildCvdSeriesData(
                allCandles,
                Boolean(deltaStyleRef.current.cvdSessionReset),
              );
              cvdSeriesRef.current?.setData(cvdData);
              const last = allCandles[allCandles.length - 1];
              const lastCvd = cvdData[cvdData.length - 1].value;
              cvdTrackerRef.current = {
                baseCvd: lastCvd - last.delta,
                currentCandleTime: last.time,
                lastCvdValue: lastCvd,
              };
            }
          }
          deltaAsciiPrimitiveRef.current?.requestUpdate();

          // ============================================================
          // Blok D — Deteksi Touch/Crossing Price Alert
          // ============================================================
          const currPrice = trade.price;
          const prevPrice = prevLastPriceRef.current;
          prevLastPriceRef.current = currPrice;

          if (prevPrice !== null) {
            const storeState = useTerminalStore.getState();
            const symAlerts =
              storeState.priceAlertsBySymbol[storeState.symbol] ?? [];
            const nowMs = Date.now();
            for (const alert of symAlerts) {
              const isRepeat = (alert.triggerMode ?? "once") === "repeat";
              if (!isRepeat && alert.triggered) continue;
              if (isRepeat) {
                const lastFired =
                  repeatAlertCooldownRef.current.get(alert.id) ?? 0;
                if (nowMs - lastFired < 1500) continue;
              }

              const crossedUp =
                prevPrice < alert.price && currPrice >= alert.price;
              const crossedDown =
                prevPrice > alert.price && currPrice <= alert.price;
              const touchedExact =
                currPrice === alert.price && prevPrice !== alert.price;

              if (crossedUp || crossedDown || touchedExact) {
                if (isRepeat) {
                  repeatAlertCooldownRef.current.set(alert.id, nowMs);
                }
                storeState.markPriceAlertTriggered(storeState.symbol, alert.id);
                playPriceAlertBeep();
                setAlertToast({
                  id: alert.id,
                  price: alert.price,
                  direction: currPrice >= prevPrice ? "up" : "down",
                });
              }
            }
          }

          primitiveDirtyRef.current = true;
          drawingDirtyRef.current = true;
          hudDirty = true;
        },
        onDepth: (depth) => {
          internalDepthRef.current = depth;
          onDepthUpdate(depth);

          const hmCfg = activeHeatmapCfgRef.current;
          const hmTracker = heatmapTrackerRef.current;
          if (hmCfg && hmTracker) {
            const prevRev = hmTracker.getRevision();
            hmTracker.ingestTopDepth(depth);
            if (hmTracker.getRevision() !== prevRev) {
              optionsRef.current = {
                ...optionsRef.current,
                liquidityHeatmaps: [hmCfg],
                liquidityWallTracks: hmTracker.getTracks(hmCfg),
              };
              primitiveRef.current?.setOptions(optionsRef.current);
            }
          }

          primitiveDirtyRef.current = true;
        },
        onDeepDepth: (depth) => {
          const hmCfg = activeHeatmapCfgRef.current;
          const hmTracker = heatmapTrackerRef.current;
          if (!hmCfg || !hmTracker) return;
          hmTracker.ingestFullDepth(depth);
          optionsRef.current = {
            ...optionsRef.current,
            liquidityHeatmaps: [hmCfg],
            liquidityWallTracks: hmTracker.getTracks(hmCfg),
          };
          primitiveRef.current?.setOptions(optionsRef.current);
          primitiveDirtyRef.current = true;
        },
        onStatusChange: (status) => {
          setConnectionStatus(status);
        },
        onHistoricalOpenInterest: (points) => {
          aggregatorRef.current.seedOpenInterest(points);
          syncOpenInterestSeries.current();
        },
        onOpenInterest: (point) => {
          aggregatorRef.current.processOpenInterest(point);
          syncOpenInterestSeries.current();
        },
        onHistoricalLiquidations: (events) => {
          aggregatorRef.current.seedLiquidations(events);
          primitiveDirtyRef.current = true;
        },
        onLiquidation: (event) => {
          aggregatorRef.current.processLiquidation(event);
          primitiveDirtyRef.current = true;
        },
      });

      streamRef.current = stream;
      stream.connect(symbol, timeframe);

      return () => {
        cancelAnimationFrame(rafId);
        streamRef.current = null;
        stream.disconnect();
      };
    }, [symbol, timeframe, aggregatorRef, onDepthUpdate, setConnectionStatus]);

    // ============================================================
    // Blok 4 — handleJumpToLatest & handleResetAutoScale
    // ============================================================
    const handleResetAutoScale = () => {
      chartRef.current?.priceScale("right").applyOptions({ autoScale: true });
      setIsAutoScale(true);
      syncAxisBadgesDom.current();
    };

    const handleJumpToLatest = () => {
      chartRef.current?.timeScale().scrollToRealTime();
      setIsScrolledLeft(false);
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

        {/* ============================================================
            Label Sumbu Harga Kanan (Patch Bagian B)
            - container absolute inset-y-0 right-0, badge absolute right-0
            - badge lebar dikunci via syncAxisBadgesDom ke lebar kolom
              price axis (Bagian A). Inner box pakai w-full / flex-1
              supaya benar-benar mengisi kolom axis dan tidak melebar
              ke area candle.
            ============================================================ */}
        <div className="pointer-events-none absolute inset-y-0 right-0 z-20 flex flex-col items-end">
          <div
            ref={lastBadgeElRef}
            style={{ display: "none", top: 0 }}
            className="absolute right-0 items-stretch font-mono text-[11px] leading-none tabular-nums will-change-transform"
          >
            <div
              style={{
                backgroundColor: theme.priceLineColor,
                color: lastTextColor,
              }}
              className="flex w-full flex-col justify-center px-2"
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
            className="absolute right-0 items-stretch font-mono text-[11px] leading-none tabular-nums will-change-transform"
          >
            <span
              style={{
                backgroundColor: theme.askLineColor,
                color: askTextColor,
              }}
              className="mr-px flex items-center px-1.5 text-[10px] font-semibold"
            >
              Ask
            </span>
            <div
              style={{
                backgroundColor: theme.askLineColor,
                color: askTextColor,
              }}
              className="flex flex-col justify-center px-2"
            >
              <span ref={askPriceTextRef} className="font-semibold" />
            </div>
          </div>

          <div
            ref={bidBadgeElRef}
            style={{ display: "none", top: 0 }}
            className="absolute right-0 items-stretch font-mono text-[11px] leading-none tabular-nums will-change-transform"
          >
            <span
              style={{
                backgroundColor: theme.bidLineColor,
                color: bidTextColor,
              }}
              className="mr-px flex items-center px-1.5 text-[10px] font-semibold"
            >
              Bid
            </span>
            <div
              style={{
                backgroundColor: theme.bidLineColor,
                color: bidTextColor,
              }}
              className="flex flex-col justify-center px-2"
            >
              <span ref={bidPriceTextRef} className="font-semibold" />
            </div>
          </div>
        </div>

        {/* ============================================================ */}
        {/* Blok 4 — Overlay Quick Ruler */}
        {/* ============================================================ */}
        {quickRuler &&
          (() => {
            const priceDiff = quickRuler.endPrice - quickRuler.startPrice;
            const pctDiff =
              quickRuler.startPrice !== 0
                ? (priceDiff / quickRuler.startPrice) * 100
                : 0;
            const barCount = Math.abs(
              Math.round(quickRuler.endLogical - quickRuler.startLogical),
            );
            const durationSec =
              barCount *
              getTimeframeSeconds(useTerminalStore.getState().timeframe);
            const tickSize = useTerminalStore.getState().footprint.tickSize;
            const priceDecimals = Math.max(
              0,
              Math.min(8, Math.round(-Math.log10(tickSize || 0.01))),
            );
            const isPositive = priceDiff >= 0;
            const rulerColor = isPositive ? theme.upColor : theme.downColor;
            const sign = isPositive ? "+" : "";

            const boxLeft = Math.min(quickRuler.startX, quickRuler.endX);
            const boxTop = Math.min(quickRuler.startY, quickRuler.endY);
            const boxWidth = Math.abs(quickRuler.endX - quickRuler.startX);
            const boxHeight = Math.abs(quickRuler.endY - quickRuler.startY);

            const paneWidth = containerRef.current?.clientWidth ?? 800;
            const labelLeft = Math.min(
              Math.max(8, quickRuler.endX + 12),
              Math.max(8, paneWidth - 260),
            );
            const labelTop = Math.max(12, quickRuler.endY - 46);

            return (
              <div className="pointer-events-none absolute inset-0 z-25">
                <svg className="h-full w-full">
                  {boxWidth > 1 && boxHeight > 1 && (
                    <rect
                      x={boxLeft}
                      y={boxTop}
                      width={boxWidth}
                      height={boxHeight}
                      fill={rulerRgba(rulerColor, 0.1)}
                      stroke={rulerRgba(rulerColor, 0.35)}
                      strokeWidth={1}
                    />
                  )}
                  <line
                    x1={quickRuler.startX}
                    y1={quickRuler.startY}
                    x2={quickRuler.endX}
                    y2={quickRuler.endY}
                    stroke={rulerColor}
                    strokeWidth={1.25}
                    strokeDasharray="4 3"
                  />
                  <circle
                    cx={quickRuler.startX}
                    cy={quickRuler.startY}
                    r={3}
                    fill={rulerColor}
                  />
                  <circle
                    cx={quickRuler.endX}
                    cy={quickRuler.endY}
                    r={3}
                    fill={rulerColor}
                  />
                </svg>

                <div
                  style={{
                    left: `${labelLeft}px`,
                    top: `${labelTop}px`,
                    backgroundColor: theme.uiElevated,
                    borderColor: theme.uiBorder,
                  }}
                  className="absolute rounded border px-2 py-1 font-mono text-[10px] leading-tight shadow-sm tabular-nums"
                >
                  <div className="font-semibold" style={{ color: rulerColor }}>
                    {`${sign}${priceDiff.toFixed(priceDecimals)} (${sign}${pctDiff.toFixed(2)}%)`}
                  </div>
                  <div className="text-zinc-300">
                    {`${barCount} bars · ${formatRulerDuration(durationSec)}`}
                  </div>
                </div>
              </div>
            );
          })()}

        {/* ============================================================ */}
        {/* Blok E — Banner Mode Alert, Toast, & Garis Price Alert */}
        {/* ============================================================ */}

        {/* Banner Mode Penempatan Alert */}
        {isAlertMode && (
          <div
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
            }}
            className="pointer-events-none absolute top-2.5 left-1/2 z-30 -translate-x-1/2 rounded border px-3 py-1 font-mono text-[11px] text-amber-300 shadow"
          >
            Click on chart to set Price Alert · Esc to cancel
          </div>
        )}

        {/* Toast Konfirmasi Snapshot */}
        {snapshotToast && (
          <div
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
            }}
            className="absolute bottom-10 left-3 z-30 flex items-center gap-2 rounded border px-3 py-1.5 font-mono text-[11px] text-zinc-100 shadow-lg"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>{snapshotToast}</span>
          </div>
        )}

        {/* Toast Notifikasi Saat Alert Terpicu */}
        {alertToast && (
          <div
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
            }}
            className="absolute bottom-10 left-3 z-30 flex items-center gap-2 rounded border px-3 py-1.5 font-mono text-[11px] text-zinc-100 shadow-lg"
          >
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            <span>
              Alert triggered @{" "}
              <strong className="text-amber-300">
                {alertToast.price.toFixed(
                  Math.max(
                    0,
                    Math.min(
                      8,
                      Math.round(
                        -Math.log10(
                          useTerminalStore.getState().footprint.tickSize ||
                            0.01,
                        ),
                      ),
                    ),
                  ),
                )}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => setAlertToast(null)}
              className="ml-1 text-zinc-400 hover:text-zinc-100"
            >
              ×
            </button>
          </div>
        )}

        {/* Garis Horizontal Price Alert (posisi di-update via DOM oleh syncAxisBadgesDom) */}
        {priceAlerts.length > 0 && (
          <div className="pointer-events-none absolute inset-0 z-15 overflow-hidden">
            {priceAlerts.map((alert: PriceAlert) => {
              const tickSize = useTerminalStore.getState().footprint.tickSize;
              const decimals = Math.max(
                0,
                Math.min(8, Math.round(-Math.log10(tickSize || 0.01))),
              );
              const isSelected = selectedAlertId === alert.id;
              const isRepeat = (alert.triggerMode ?? "once") === "repeat";
              const isEditing = editingAlertId === alert.id;

              const commitPriceEdit = () => {
                const parsed = Number(
                  editingAlertDraft.replace(/,/g, "").trim(),
                );
                if (Number.isFinite(parsed) && parsed > 0) {
                  useTerminalStore
                    .getState()
                    .updatePriceAlertPrice(
                      useTerminalStore.getState().symbol,
                      alert.id,
                      parsed,
                    );
                }
                setEditingAlertId(null);
              };

              return (
                <div
                  key={alert.id}
                  ref={(node) => {
                    if (node) {
                      alertRowRefs.current.set(alert.id, node);
                      const initialY =
                        candleSeriesRef.current?.priceToCoordinate(alert.price);
                      if (
                        initialY !== null &&
                        initialY !== undefined &&
                        initialY >= 0
                      ) {
                        node.style.display = "block";
                        node.style.transform = `translate3d(0, ${Math.round(initialY)}px, 0) translateY(-50%)`;
                      }
                    } else {
                      alertRowRefs.current.delete(alert.id);
                    }
                  }}
                  style={{ top: 0, display: "none" }}
                  className="absolute right-19.5 left-0 will-change-transform"
                >
                  <div
                    className={`w-full border-t ${
                      isSelected ? "border-solid" : "border-dashed"
                    } ${
                      alert.triggered && !isRepeat
                        ? "border-zinc-500/70"
                        : isSelected
                          ? "border-amber-300"
                          : "border-amber-400/85"
                    }`}
                  />
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      useTerminalStore.getState().setSelectedAlertId(alert.id);
                      if (!isEditing) {
                        draggingAlertIdRef.current = alert.id;
                        chartRef.current?.applyOptions({
                          handleScroll: { pressedMouseMove: false },
                        });
                      }
                    }}
                    style={{
                      backgroundColor: theme.uiElevated,
                      borderColor: isSelected
                        ? "#fbbf24"
                        : alert.triggered && !isRepeat
                          ? theme.uiBorder
                          : "#f59e0b",
                    }}
                    className={`pointer-events-auto absolute top-1/2 right-2 flex -translate-y-1/2 cursor-ns-resize items-center gap-1.5 rounded border px-1.5 py-0.5 font-mono text-[10px] shadow ${
                      isSelected ? "ring-1 ring-amber-400/60" : ""
                    }`}
                  >
                    {isEditing ? (
                      <input
                        type="text"
                        autoFocus
                        value={editingAlertDraft}
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) => setEditingAlertDraft(e.target.value)}
                        onBlur={commitPriceEdit}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Enter") commitPriceEdit();
                          if (e.key === "Escape") setEditingAlertId(null);
                        }}
                        className="w-20 rounded border border-amber-400/70 bg-black/40 px-1 py-0 font-mono text-[10px] text-amber-200 outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditingAlertId(alert.id);
                          setEditingAlertDraft(alert.price.toFixed(decimals));
                        }}
                        title="Drag to move · Double-click to edit price"
                        className={`cursor-text text-left ${
                          alert.triggered && !isRepeat
                            ? "text-zinc-400"
                            : "text-amber-300"
                        }`}
                      >
                        {alert.triggered && !isRepeat ? "Triggered" : "Alert"}{" "}
                        {alert.price.toFixed(decimals)}
                      </button>
                    )}

                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        useTerminalStore
                          .getState()
                          .togglePriceAlertTriggerMode(
                            useTerminalStore.getState().symbol,
                            alert.id,
                          );
                      }}
                      title={
                        isRepeat
                          ? "Trigger mode: Repeat (click for Once)"
                          : "Trigger mode: Once (click for Repeat)"
                      }
                      className={`rounded px-1 text-[9px] ${
                        isRepeat
                          ? "bg-amber-500/20 text-amber-300"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {isRepeat ? "∞" : "1x"}
                    </button>

                    {alert.triggered && !isRepeat && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          useTerminalStore
                            .getState()
                            .resetPriceAlert(
                              useTerminalStore.getState().symbol,
                              alert.id,
                            );
                        }}
                        title="Re-arm alert"
                        className="text-zinc-400 hover:text-amber-300"
                      >
                        ↺
                      </button>
                    )}

                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        useTerminalStore
                          .getState()
                          .removePriceAlert(
                            useTerminalStore.getState().symbol,
                            alert.id,
                          );
                      }}
                      title="Remove alert (Delete)"
                      className="text-zinc-400 hover:text-rose-400"
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Tombol Jump to Latest (>>) */}
        {isScrolledLeft && (
          <button
            type="button"
            onClick={handleJumpToLatest}
            title="Jump to latest candle"
            className="absolute right-21.5 z-30 flex h-5 cursor-pointer items-center justify-center rounded border px-1.5 font-mono text-[10px] font-semibold text-zinc-200 shadow transition-colors hover:bg-white/10 hover:text-white"
            style={{
              bottom: `${autoScaleBottomPx}px`,
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
            }}
          >
            &gt;&gt;
          </button>
        )}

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
