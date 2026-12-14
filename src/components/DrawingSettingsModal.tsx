import React, { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, Lock, RotateCcw, Trash2, Unlock, X } from "lucide-react";
import { getSymbolBaseTick } from "../core/BinanceStream";
import { resolvePositionLevels } from "../plugins/DrawingPrimitive";
import {
  DEFAULT_FIB_LEVELS,
  EMPTY_DRAWINGS,
  getDefaultVpTicksPerRow,
  useTerminalStore,
} from "../store/useTerminalStore";
import type {
  DrawingObject,
  LineStyleType,
  VolumeProfileDisplayMode,
  VwapSource,
} from "../types/market";
import { TerminalIcon } from "./AsciiIcons";
import { NumericInput } from "./NumericInput";
import { TvColorPicker } from "./TvColorPicker";

interface DrawingSettingsModalProps {
  drawingId: string | null;
  onClose: () => void;
}

type ModalTab = "style" | "coordinates";

const TOOL_TITLES: Record<DrawingObject["type"], string> = {
  trendline: "Trend Line Settings",
  hline: "Horizontal Line Settings",
  ray: "Horizontal Ray Settings",
  rect: "Rectangle Settings",
  fib: "Fib Retracement Settings",
  long_position: "Long Position Settings",
  short_position: "Short Position Settings",
  frvp: "Fixed Range Volume Profile",
  avp: "Anchored Volume Profile",
  avwap: "Anchored VWAP Settings",
};

const PRESET_FIB_LEVELS = [
  0, 0.236, 0.382, 0.5, 0.618, 0.65, 0.705, 0.786, 0.886, 1, 1.272, 1.618,
];

function unixSecToLocalInput(sec: number): string {
  const d = new Date(sec * 1000);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

function localInputToUnixSec(val: string): number | null {
  const ms = Date.parse(val);
  if (!Number.isFinite(ms)) return null;
  return Math.floor(ms / 1000);
}

export const DrawingSettingsModal: React.FC<DrawingSettingsModalProps> = ({
  drawingId,
  onClose,
}) => {
  const symbol = useTerminalStore((s) => s.symbol);
  const theme = useTerminalStore((s) => s.theme);
  const drawings = useTerminalStore(
    (s) => s.drawingsBySymbol[symbol] ?? EMPTY_DRAWINGS,
  );
  const updateDrawing = useTerminalStore((s) => s.updateDrawing);
  const removeDrawing = useTerminalStore((s) => s.removeDrawing);
  const allDrawingPresets = useTerminalStore((s) => s.drawingPresets);
  const saveDrawingPreset = useTerminalStore((s) => s.saveDrawingPreset);
  const applyDrawingPreset = useTerminalStore((s) => s.applyDrawingPreset);
  const deleteDrawingPreset = useTerminalStore((s) => s.deleteDrawingPreset);

  const [activeTab, setActiveTab] = useState<ModalTab>("style");
  const [customFibInput, setCustomFibInput] = useState<string>("");
  const [isPresetOpen, setIsPresetOpen] = useState(false);
  const [presetName, setPresetName] = useState("");

  useEffect(() => {
    setIsPresetOpen(false);
    setPresetName("");
  }, [drawingId]);

  const drawing = useMemo(
    () =>
      drawingId ? (drawings.find((d) => d.id === drawingId) ?? null) : null,
    [drawingId, drawings],
  );

  useEffect(() => {
    if (!drawingId) return;
    setActiveTab("style");
    setCustomFibInput("");
  }, [drawingId]);

  useEffect(() => {
    if (!drawing) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [drawing, onClose]);

  if (!drawing) return null;

  const patch = (partial: Partial<DrawingObject>) => {
    updateDrawing(symbol, drawing.id, partial);
  };

  const baseTick = getSymbolBaseTick(symbol);
  const isVpTool = drawing.type === "frvp" || drawing.type === "avp";
  const isPositionTool =
    drawing.type === "long_position" || drawing.type === "short_position";
  const isFibTool = drawing.type === "fib";
  const isAvwapTool = drawing.type === "avwap";

  const handleResetDefaults = () => {
    if (isVpTool) {
      patch({
        vpMode: "volume_delta_side",
        vpTicksPerRow: getDefaultVpTicksPerRow(symbol),
        valueAreaPct: 70,
        vpWidthPct: 85,
        fillOpacity: 52,
        showPoc: true,
        pocColor: "#facc15",
        pocLineWidth: 2,
        pocLineStyle: "solid",
        showValueArea: true,
        vahColor: "#38bdf8",
        vahLineWidth: 1,
        vahLineStyle: "dashed",
        valColor: "#38bdf8",
        valLineWidth: 1,
        valLineStyle: "dashed",
        vpExtendRight: false,
        showVpLabels: true,
        volumeColor: "#3f3f46",
        vaVolumeColor: "#2962ff",
        buyColor: "#06b6d4",
        sellColor: "#f97316",
        splitUpDown: true,
        upVolumeColor: "#26a69a",
        downVolumeColor: "#ef5350",
        vaUpColor: "#00e676",
        vaDownColor: "#ff5252",
      });
      return;
    }

    if (isFibTool) {
      patch({
        color: theme.uiAccent,
        lineWidth: 1.5,
        lineStyle: "solid",
        fillOpacity: 35,
        fibLevels: [...DEFAULT_FIB_LEVELS],
        fibExtendRight: false,
        fibShowPrices: true,
      });
      return;
    }

    if (isPositionTool) {
      patch({
        profitColor: "#10b981",
        stopColor: "#f43f5e",
        fillOpacity: 22,
        accountSize: undefined,
        riskPct: undefined,
      });
      return;
    }

    if (isAvwapTool) {
      patch({
        color: "#facc15",
        lineWidth: 1.5,
        lineStyle: "solid",
        vwapSource: "hlc3",
        showStd1: true,
        std1Color: "#38bdf8",
      });
      return;
    }

    patch({
      color: theme.uiAccent,
      lineWidth: 1.5,
      lineStyle: "solid",
      fillOpacity: drawing.type === "rect" ? 16 : 52,
      extendLeft: false,
      extendRight: false,
    });
  };

  const renderLineStyleButtons = (
    current: LineStyleType,
    onSelect: (style: LineStyleType) => void,
  ) => (
    <div
      className="flex items-center rounded border p-0.5"
      style={{
        backgroundColor: theme.uiElevated,
        borderColor: theme.uiBorder,
      }}
    >
      {(
        [
          { id: "solid", label: "Solid" },
          { id: "dashed", label: "Dash" },
          { id: "dotted", label: "Dot" },
        ] as Array<{ id: LineStyleType; label: string }>
      ).map((st) => {
        const active = current === st.id;
        return (
          <button
            key={st.id}
            type="button"
            disabled={drawing.locked}
            onClick={() => onSelect(st.id)}
            className={`rounded px-2 py-0.5 text-[11px] transition-colors ${
              active ? "text-white" : "text-zinc-400 hover:text-zinc-200"
            }`}
            style={active ? { backgroundColor: theme.uiAccent } : undefined}
          >
            {st.label}
          </button>
        );
      })}
    </div>
  );

  const renderLineWidthButtons = (
    current: number,
    onSelect: (width: number) => void,
  ) => (
    <div
      className="flex items-center rounded border p-0.5"
      style={{
        backgroundColor: theme.uiElevated,
        borderColor: theme.uiBorder,
      }}
    >
      {[1, 2, 3].map((w) => {
        const active = Math.round(current) === w;
        return (
          <button
            key={w}
            type="button"
            disabled={drawing.locked}
            onClick={() => onSelect(w)}
            className={`rounded px-2 py-0.5 font-mono text-[11px] transition-colors ${
              active ? "text-white" : "text-zinc-400 hover:text-zinc-200"
            }`}
            style={active ? { backgroundColor: theme.uiAccent } : undefined}
          >
            {w}px
          </button>
        );
      })}
    </div>
  );

  const renderVpStyleTab = () => {
    const mode: VolumeProfileDisplayMode =
      drawing.vpMode ?? "volume_delta_side";
    const rows = drawing.vpTicksPerRow ?? getDefaultVpTicksPerRow(symbol);
    const vaPct = drawing.valueAreaPct ?? 70;
    const widthPct = drawing.vpWidthPct ?? 85;
    const stepPrice = Number((baseTick * rows).toPrecision(8));
    const splitUpDown = drawing.splitUpDown ?? true;

    return (
      <div className="space-y-4">
        {/* Profile Inputs */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
            Profile Inputs
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-zinc-300">Display Mode</span>
            <div
              className="flex items-center rounded border p-0.5"
              style={{
                backgroundColor: theme.uiElevated,
                borderColor: theme.uiBorder,
              }}
            >
              {(
                [
                  { id: "volume_delta_side", label: "Vol + Delta" },
                  { id: "volume", label: "Volume" },
                  { id: "bid_ask", label: "Bid x Ask" },
                  { id: "delta", label: "Delta" },
                ] as Array<{ id: VolumeProfileDisplayMode; label: string }>
              ).map((m) => {
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={drawing.locked}
                    onClick={() => patch({ vpMode: m.id })}
                    className={`rounded px-2 py-1 text-[11px] transition-colors ${
                      active
                        ? "text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                    style={
                      active ? { backgroundColor: theme.uiAccent } : undefined
                    }
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-zinc-300">Ticks Per Row</div>
                <div className="font-mono text-[10px] text-zinc-500">
                  Step: {stepPrice} / row
                </div>
              </div>
              <NumericInput
                integer
                min={1}
                max={5000}
                disabled={drawing.locked}
                value={rows}
                onChange={(next) => patch({ vpTicksPerRow: next })}
                className="w-24 rounded border px-2 py-1 text-right font-mono text-xs text-zinc-100 outline-none focus:border-[#2962ff]"
                style={{
                  backgroundColor: theme.uiElevated,
                  borderColor: theme.uiBorder,
                }}
              />
            </div>

            <div className="flex justify-end gap-1">
              {[10, 25, 50, 100, 200].map((preset) => {
                const active = rows === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    disabled={drawing.locked}
                    onClick={() => patch({ vpTicksPerRow: preset })}
                    className={`rounded border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                      active
                        ? "text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                    style={{
                      backgroundColor: active
                        ? theme.uiAccent
                        : theme.uiElevated,
                      borderColor: active ? theme.uiAccent : theme.uiBorder,
                    }}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-zinc-300">Value Area (%)</span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={10}
                max={95}
                disabled={drawing.locked}
                value={vaPct}
                onChange={(e) =>
                  patch({ valueAreaPct: Number(e.target.value) })
                }
                className="w-28 accent-[#2962ff]"
              />
              <span className="w-10 text-right font-mono text-xs text-zinc-200">
                {vaPct}%
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-zinc-300">Width (%)</span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={15}
                max={100}
                disabled={drawing.locked}
                value={widthPct}
                onChange={(e) => patch({ vpWidthPct: Number(e.target.value) })}
                className="w-28 accent-[#2962ff]"
              />
              <span className="w-10 text-right font-mono text-xs text-zinc-200">
                {widthPct}%
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-zinc-300">Fill Opacity (%)</span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={15}
                max={95}
                disabled={drawing.locked}
                value={drawing.fillOpacity}
                onChange={(e) => patch({ fillOpacity: Number(e.target.value) })}
                className="w-28 accent-[#2962ff]"
              />
              <span className="w-10 text-right font-mono text-xs text-zinc-200">
                {drawing.fillOpacity}%
              </span>
            </div>
          </div>
        </div>

        <div className="h-px" style={{ backgroundColor: theme.uiBorder }} />

        {/* POC & Value Area Lines (Sama dengan Auto VP) */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
            POC & Value Area Lines
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-200">
              <input
                type="checkbox"
                disabled={drawing.locked}
                checked={drawing.showPoc ?? true}
                onChange={(e) => patch({ showPoc: e.target.checked })}
                className="accent-[#2962ff]"
              />
              <span>POC Line</span>
            </label>
            <div className="flex items-center gap-1.5">
              <TvColorPicker
                value={drawing.pocColor ?? "#facc15"}
                disabled={drawing.locked || !(drawing.showPoc ?? true)}
                onChange={(hex) => patch({ pocColor: hex })}
              />
              {renderLineWidthButtons(drawing.pocLineWidth ?? 2, (w) =>
                patch({ pocLineWidth: w }),
              )}
              {renderLineStyleButtons(drawing.pocLineStyle ?? "solid", (st) =>
                patch({ pocLineStyle: st }),
              )}
            </div>
          </div>

          <div className="flex items-center justify-between pt-0.5">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-200">
              <input
                type="checkbox"
                disabled={drawing.locked}
                checked={drawing.showValueArea ?? true}
                onChange={(e) => patch({ showValueArea: e.target.checked })}
                className="accent-[#2962ff]"
              />
              <span>Show Value Area Lines</span>
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 pl-4">
            <span className="text-xs text-zinc-400">VAH Line</span>
            <div className="flex items-center gap-1.5">
              <TvColorPicker
                value={drawing.vahColor ?? "#38bdf8"}
                disabled={drawing.locked || !(drawing.showValueArea ?? true)}
                onChange={(hex) => patch({ vahColor: hex })}
              />
              {renderLineWidthButtons(
                drawing.vahLineWidth ?? drawing.vaLineWidth ?? 1,
                (w) => patch({ vahLineWidth: w }),
              )}
              {renderLineStyleButtons(
                drawing.vahLineStyle ?? drawing.vaLineStyle ?? "dashed",
                (st) => patch({ vahLineStyle: st }),
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pl-4">
            <span className="text-xs text-zinc-400">VAL Line</span>
            <div className="flex items-center gap-1.5">
              <TvColorPicker
                value={drawing.valColor ?? "#38bdf8"}
                disabled={drawing.locked || !(drawing.showValueArea ?? true)}
                onChange={(hex) => patch({ valColor: hex })}
              />
              {renderLineWidthButtons(
                drawing.valLineWidth ?? drawing.vaLineWidth ?? 1,
                (w) => patch({ valLineWidth: w }),
              )}
              {renderLineStyleButtons(
                drawing.valLineStyle ?? drawing.vaLineStyle ?? "dashed",
                (st) => patch({ valLineStyle: st }),
              )}
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                disabled={drawing.locked}
                checked={drawing.vpExtendRight ?? false}
                onChange={(e) => patch({ vpExtendRight: e.target.checked })}
                className="accent-[#2962ff]"
              />
              <span>Extend POC/VAH/VAL Right</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                disabled={drawing.locked}
                checked={drawing.showVpLabels ?? true}
                onChange={(e) => patch({ showVpLabels: e.target.checked })}
                className="accent-[#2962ff]"
              />
              <span>Show Price Tags</span>
            </label>
          </div>
        </div>

        <div className="h-px" style={{ backgroundColor: theme.uiBorder }} />

        {/* Histogram Fill Colors (Sama dengan Auto VP) */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
            Histogram Colors
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-zinc-300">
              Volume / Value Area fill colors
            </span>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-zinc-400">Vol</span>
                <TvColorPicker
                  value={drawing.volumeColor ?? "#3f3f46"}
                  disabled={drawing.locked}
                  onChange={(hex) => patch({ volumeColor: hex })}
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-zinc-400">VA</span>
                <TvColorPicker
                  value={drawing.vaVolumeColor ?? "#2962ff"}
                  disabled={drawing.locked}
                  onChange={(hex) => patch({ vaVolumeColor: hex })}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-zinc-300">
              Ask (+Δ) / Bid (-Δ) colors
            </span>
            <div className="flex items-center gap-1.5">
              <TvColorPicker
                value={drawing.buyColor ?? drawing.upColor ?? "#06b6d4"}
                disabled={drawing.locked}
                onChange={(hex) => patch({ buyColor: hex, upColor: hex })}
              />
              <TvColorPicker
                value={drawing.sellColor ?? drawing.downColor ?? "#f97316"}
                disabled={drawing.locked}
                onChange={(hex) => patch({ sellColor: hex, downColor: hex })}
              />
            </div>
          </div>

          {mode === "volume" && (
            <>
              <div className="flex items-center justify-between pt-0.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    disabled={drawing.locked}
                    checked={splitUpDown}
                    onChange={(e) => patch({ splitUpDown: e.target.checked })}
                    className="accent-[#2962ff]"
                  />
                  <span>Split Up / Down Volume</span>
                </label>
              </div>

              {splitUpDown && (
                <div className="grid grid-cols-2 gap-2 pl-4">
                  <div
                    className="flex items-center justify-between rounded border px-2 py-1"
                    style={{
                      backgroundColor: theme.uiElevated,
                      borderColor: theme.uiBorder,
                    }}
                  >
                    <span className="text-[11px] text-zinc-300">Up / Down</span>
                    <div className="flex items-center gap-1">
                      <TvColorPicker
                        value={
                          drawing.upVolumeColor ?? drawing.upColor ?? "#26a69a"
                        }
                        disabled={drawing.locked}
                        onChange={(hex) => patch({ upVolumeColor: hex })}
                      />
                      <TvColorPicker
                        value={
                          drawing.downVolumeColor ??
                          drawing.downColor ??
                          "#ef5350"
                        }
                        disabled={drawing.locked}
                        onChange={(hex) => patch({ downVolumeColor: hex })}
                      />
                    </div>
                  </div>

                  <div
                    className="flex items-center justify-between rounded border px-2 py-1"
                    style={{
                      backgroundColor: theme.uiElevated,
                      borderColor: theme.uiBorder,
                    }}
                  >
                    <span className="text-[11px] text-zinc-300">VA Up/Dn</span>
                    <div className="flex items-center gap-1">
                      <TvColorPicker
                        value={drawing.vaUpColor ?? "#00e676"}
                        disabled={drawing.locked}
                        onChange={(hex) => patch({ vaUpColor: hex })}
                      />
                      <TvColorPicker
                        value={drawing.vaDownColor ?? "#ff5252"}
                        disabled={drawing.locked}
                        onChange={(hex) => patch({ vaDownColor: hex })}
                      />
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  const renderFibStyleTab = () => {
    const activeLevels = drawing.fibLevels ?? DEFAULT_FIB_LEVELS;

    const toggleLevel = (lvl: number) => {
      const exists = activeLevels.includes(lvl);
      const next = exists
        ? activeLevels.filter((v) => v !== lvl)
        : [...activeLevels, lvl].sort((a, b) => a - b);
      patch({ fibLevels: next });
    };

    const handleAddCustomLevel = () => {
      const parsed = Number(customFibInput);
      if (!Number.isFinite(parsed) || parsed < -5 || parsed > 10) return;
      const rounded = Number(parsed.toFixed(4));
      if (!activeLevels.includes(rounded)) {
        patch({
          fibLevels: [...activeLevels, rounded].sort((a, b) => a - b),
        });
      }
      setCustomFibInput("");
    };

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-zinc-300">Base Color & Line</span>
          <div className="flex items-center gap-2">
            <TvColorPicker
              value={drawing.color}
              disabled={drawing.locked}
              onChange={(hex) => patch({ color: hex })}
            />
            {renderLineWidthButtons(drawing.lineWidth, (w) =>
              patch({ lineWidth: w }),
            )}
            {renderLineStyleButtons(drawing.lineStyle, (st) =>
              patch({ lineStyle: st }),
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-zinc-300">Background Opacity</span>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={80}
              disabled={drawing.locked}
              value={drawing.fillOpacity}
              onChange={(e) => patch({ fillOpacity: Number(e.target.value) })}
              className="w-28 accent-[#2962ff]"
            />
            <span className="w-10 text-right font-mono text-xs text-zinc-200">
              {drawing.fillOpacity}%
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              disabled={drawing.locked}
              checked={drawing.fibExtendRight ?? false}
              onChange={(e) => patch({ fibExtendRight: e.target.checked })}
              className="accent-[#2962ff]"
            />
            <span>Extend Lines Right</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              disabled={drawing.locked}
              checked={drawing.fibShowPrices ?? true}
              onChange={(e) => patch({ fibShowPrices: e.target.checked })}
              className="accent-[#2962ff]"
            />
            <span>Show Level Prices</span>
          </label>
        </div>

        <div className="h-px" style={{ backgroundColor: theme.uiBorder }} />

        <div className="space-y-2">
          <div className="text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
            Fibonacci Levels
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {PRESET_FIB_LEVELS.map((lvl) => {
              const checked = activeLevels.includes(lvl);
              return (
                <button
                  key={lvl}
                  type="button"
                  disabled={drawing.locked}
                  onClick={() => toggleLevel(lvl)}
                  className={`rounded border px-2 py-1 font-mono text-xs transition-colors ${
                    checked
                      ? "border-[#2962ff] bg-[#2962ff]/20 text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                  style={
                    !checked
                      ? {
                          backgroundColor: theme.uiElevated,
                          borderColor: theme.uiBorder,
                        }
                      : undefined
                  }
                >
                  {lvl}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="number"
              step="0.001"
              placeholder="Custom ratio (e.g. 0.75)"
              disabled={drawing.locked}
              value={customFibInput}
              onChange={(e) => setCustomFibInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddCustomLevel();
              }}
              className="flex-1 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none focus:border-[#2962ff]"
              style={{
                backgroundColor: theme.uiElevated,
                borderColor: theme.uiBorder,
              }}
            />
            <button
              type="button"
              disabled={drawing.locked}
              onClick={handleAddCustomLevel}
              className="rounded px-3 py-1 text-xs font-medium text-white"
              style={{ backgroundColor: theme.uiAccent }}
            >
              Add
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderPositionStyleTab = () => {
    const { entryPrice, targetPrice, stopPrice } = resolvePositionLevels(
      drawing,
      baseTick,
    );
    const rewardDist = Math.abs(targetPrice - entryPrice);
    const riskDist = Math.max(baseTick, Math.abs(entryPrice - stopPrice));
    const rrRatio = rewardDist / riskDist;
    const accountSize = drawing.accountSize ?? 0;
    const riskPct = drawing.riskPct ?? 0;
    const riskUsd =
      accountSize > 0 && riskPct > 0 ? (accountSize * riskPct) / 100 : 0;
    const qty = riskUsd > 0 && riskDist > 0 ? riskUsd / riskDist : 0;

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Entry Price
            </label>
            {/* Entry Price */}
            <NumericInput
              min={0.00000001}
              disabled={drawing.locked}
              value={entryPrice}
              onChange={(nextEntry) => {
                if (nextEntry <= 0) return;
                const nextPoints = drawing.points.map((p, idx) =>
                  idx === 0 ? { ...p, price: nextEntry } : { ...p },
                );
                patch({ points: nextPoints });
              }}
              className="w-full rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none focus:border-[#2962ff]"
              style={{
                backgroundColor: theme.uiElevated,
                borderColor: theme.uiBorder,
              }}
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-emerald-400">
              Take Profit
            </label>
            {/* Target Price (TP) */}
            <NumericInput
              min={0.00000001}
              disabled={drawing.locked}
              value={targetPrice}
              onChange={(nextTp) => {
                if (nextTp <= 0) return;
                patch({ targetPrice: nextTp });
              }}
              className="w-full rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none focus:border-[#2962ff]"
              style={{
                backgroundColor: theme.uiElevated,
                borderColor: theme.uiBorder,
              }}
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-rose-400">
              Stop Loss
            </label>
            {/* Stop Price (SL) */}
            <NumericInput
              min={0.00000001}
              disabled={drawing.locked}
              value={stopPrice}
              onChange={(nextSl) => {
                if (nextSl <= 0) return;
                patch({ stopPrice: nextSl });
              }}
              className="w-full rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none focus:border-[#2962ff]"
              style={{
                backgroundColor: theme.uiElevated,
                borderColor: theme.uiBorder,
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Account Size (USDT)
            </label>
            {/* Account Size (opsional) */}
            <NumericInput
              allowEmpty
              min={0}
              placeholder="e.g. 1000"
              disabled={drawing.locked}
              value={drawing.accountSize ?? Number.NaN}
              onChange={(next) => patch({ accountSize: Math.max(0, next) })}
              onClear={() => patch({ accountSize: undefined })}
              className="w-full rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none focus:border-[#2962ff]"
              style={{
                backgroundColor: theme.uiElevated,
                borderColor: theme.uiBorder,
              }}
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Risk per Trade (%)
            </label>
            {/* Risk % (opsional) */}
            <NumericInput
              allowEmpty
              min={0}
              max={100}
              placeholder="e.g. 1.0"
              disabled={drawing.locked}
              value={drawing.riskPct ?? Number.NaN}
              onChange={(next) => patch({ riskPct: Math.max(0, next) })}
              onClear={() => patch({ riskPct: undefined })}
              className="w-full rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none focus:border-[#2962ff]"
              style={{
                backgroundColor: theme.uiElevated,
                borderColor: theme.uiBorder,
              }}
            />
          </div>
        </div>

        <div
          className="flex items-center justify-between rounded border px-3 py-2 font-mono text-xs"
          style={{
            backgroundColor: theme.uiElevated,
            borderColor: theme.uiBorder,
          }}
        >
          <span className="text-zinc-400">
            R:R <strong className="text-zinc-100">{rrRatio.toFixed(2)}</strong>
          </span>
          {qty > 0 ? (
            <span className="text-zinc-300">
              Qty <strong>{qty.toFixed(3)}</strong> (Risk ${riskUsd.toFixed(2)})
            </span>
          ) : (
            <span className="text-zinc-500">Set Account & Risk for Qty</span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-300">Profit</span>
            <TvColorPicker
              value={drawing.profitColor ?? "#10b981"}
              disabled={drawing.locked}
              onChange={(hex) => patch({ profitColor: hex })}
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-300">Stop</span>
            <TvColorPicker
              value={drawing.stopColor ?? "#f43f5e"}
              disabled={drawing.locked}
              onChange={(hex) => patch({ stopColor: hex })}
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-300">Opacity</span>
            <input
              type="range"
              min={8}
              max={65}
              disabled={drawing.locked}
              value={drawing.fillOpacity || 22}
              onChange={(e) => patch({ fillOpacity: Number(e.target.value) })}
              className="w-20 accent-[#2962ff]"
            />
          </div>
        </div>
      </div>
    );
  };

  const renderAvwapStyleTab = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-300">Price Source</span>
        <div
          className="flex items-center rounded border p-0.5"
          style={{
            backgroundColor: theme.uiElevated,
            borderColor: theme.uiBorder,
          }}
        >
          {(
            [
              { id: "hlc3", label: "HLC3" },
              { id: "close", label: "Close" },
              { id: "ohlc4", label: "OHLC4" },
            ] as Array<{ id: VwapSource; label: string }>
          ).map((src) => {
            const active = (drawing.vwapSource ?? "hlc3") === src.id;
            return (
              <button
                key={src.id}
                type="button"
                disabled={drawing.locked}
                onClick={() => patch({ vwapSource: src.id })}
                className={`rounded px-2.5 py-1 font-mono text-[11px] transition-colors ${
                  active ? "text-white" : "text-zinc-400 hover:text-zinc-200"
                }`}
                style={active ? { backgroundColor: theme.uiAccent } : undefined}
              >
                {src.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-300">VWAP Line</span>
        <div className="flex items-center gap-2">
          <TvColorPicker
            value={drawing.color}
            disabled={drawing.locked}
            onChange={(hex) => patch({ color: hex })}
          />
          {renderLineWidthButtons(drawing.lineWidth, (w) =>
            patch({ lineWidth: w }),
          )}
          {renderLineStyleButtons(drawing.lineStyle, (st) =>
            patch({ lineStyle: st }),
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-200">
          <input
            type="checkbox"
            disabled={drawing.locked}
            checked={drawing.showStd1 ?? true}
            onChange={(e) => patch({ showStd1: e.target.checked })}
            className="accent-[#2962ff]"
          />
          <span>±1 StdDev Band</span>
        </label>
        <TvColorPicker
          value={drawing.std1Color ?? "#38bdf8"}
          disabled={drawing.locked || !(drawing.showStd1 ?? true)}
          onChange={(hex) => patch({ std1Color: hex })}
        />
      </div>
    </div>
  );

  const renderBasicStyleTab = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-300">Stroke Color</span>
        <TvColorPicker
          value={drawing.color}
          disabled={drawing.locked}
          onChange={(hex) => patch({ color: hex })}
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-300">Line Width</span>
        {renderLineWidthButtons(drawing.lineWidth, (w) =>
          patch({ lineWidth: w }),
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-300">Line Style</span>
        {renderLineStyleButtons(drawing.lineStyle, (st) =>
          patch({ lineStyle: st }),
        )}
      </div>

      {drawing.type === "rect" && (
        <>
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-zinc-300">Fill Opacity (%)</span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={90}
                disabled={drawing.locked}
                value={drawing.fillOpacity}
                onChange={(e) => patch({ fillOpacity: Number(e.target.value) })}
                className="w-28 accent-[#2962ff]"
              />
              <span className="w-10 text-right font-mono text-xs text-zinc-200">
                {drawing.fillOpacity}%
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                disabled={drawing.locked}
                checked={drawing.showMidline ?? false}
                onChange={(e) => patch({ showMidline: e.target.checked })}
                className="accent-[#2962ff]"
              />
              <span>Show Midline (50%)</span>
            </label>
          </div>
        </>
      )}

      {drawing.type === "trendline" && (
        <div className="flex items-center justify-between pt-1">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              disabled={drawing.locked}
              checked={drawing.extendLeft ?? false}
              onChange={(e) => patch({ extendLeft: e.target.checked })}
              className="accent-[#2962ff]"
            />
            <span>Extend Left</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              disabled={drawing.locked}
              checked={drawing.extendRight ?? false}
              onChange={(e) => patch({ extendRight: e.target.checked })}
              className="accent-[#2962ff]"
            />
            <span>Extend Right</span>
          </label>
        </div>
      )}
    </div>
  );

  const renderCoordinatesTab = () => (
    <div className="space-y-3.5">
      {drawing.points.map((pt, idx) => {
        const label =
          drawing.points.length === 1
            ? "Anchor Point"
            : idx === 0
              ? "Point 1 (Start)"
              : "Point 2 (End)";

        return (
          <div
            key={idx}
            className="space-y-2 rounded border p-2.5"
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
            }}
          >
            <div className="text-[11px] font-semibold text-zinc-300">
              {label}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[10px] text-zinc-400">
                  Price
                </label>
                <NumericInput
                  min={0.00000001}
                  disabled={drawing.locked}
                  value={pt.price}
                  onChange={(nextPrice) => {
                    if (nextPrice <= 0) return;
                    const nextPts = drawing.points.map((item, i) =>
                      i === idx ? { ...item, price: nextPrice } : { ...item },
                    );
                    patch({ points: nextPts });
                  }}
                  className="w-full rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none focus:border-[#2962ff]"
                  style={{
                    backgroundColor: theme.uiSurface,
                    borderColor: theme.uiBorder,
                  }}
                />
              </div>

              <div>
                <label className="mb-1 block text-[10px] text-zinc-400">
                  Date & Time
                </label>
                <input
                  type="datetime-local"
                  disabled={drawing.locked}
                  value={unixSecToLocalInput(pt.time)}
                  onChange={(e) => {
                    const nextSec = localInputToUnixSec(e.target.value);
                    if (nextSec === null) return;
                    const nextPts = drawing.points.map((item, i) =>
                      i === idx ? { ...item, time: nextSec } : { ...item },
                    );
                    patch({ points: nextPts });
                  }}
                  className="w-full rounded border px-2 py-1 font-mono text-[11px] text-zinc-100 outline-none focus:border-[#2962ff]"
                  style={{
                    backgroundColor: theme.uiSurface,
                    borderColor: theme.uiBorder,
                  }}
                />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      onMouseDown={onClose}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-60 flex items-center justify-center bg-black/55 p-4 select-none"
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          backgroundColor: theme.uiSurface,
          borderColor: theme.uiBorder,
        }}
        className="w-full max-w-md overflow-hidden rounded-lg border text-xs text-zinc-200 shadow-2xl"
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-4 py-2.5"
          style={{ borderColor: theme.uiBorder }}
        >
          <span className="text-sm font-semibold text-zinc-100">
            {TOOL_TITLES[drawing.type]}
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => patch({ visible: !drawing.visible })}
              title={drawing.visible ? "Hide Drawing" : "Show Drawing"}
              className="flex h-7 w-7 items-center justify-center rounded text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
            >
              {drawing.visible ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 text-zinc-500" />
              )}
            </button>

            <button
              type="button"
              onClick={() => patch({ locked: !drawing.locked })}
              title={drawing.locked ? "Unlock Drawing" : "Lock Drawing"}
              className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
                drawing.locked
                  ? "text-amber-400"
                  : "text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
              }`}
            >
              {drawing.locked ? (
                <Lock className="h-3.5 w-3.5" />
              ) : (
                <Unlock className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              title="Close (Esc)"
              className="flex h-7 w-7 items-center justify-center rounded text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs + Style Templates */}
        <div
          className="relative flex items-center justify-between border-b px-4"
          style={{ borderColor: theme.uiBorder }}
        >
          <div className="flex">
            {(
              [
                { id: "style", label: isVpTool ? "Inputs & Style" : "Style" },
                { id: "coordinates", label: "Coordinates" },
              ] as Array<{ id: ModalTab; label: string }>
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                    active
                      ? "text-white"
                      : "border-transparent text-zinc-400 hover:text-zinc-200"
                  }`}
                  style={
                    active ? { borderBottomColor: theme.uiAccent } : undefined
                  }
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {(() => {
            const typePresets = allDrawingPresets.filter(
              (p) => p.drawingType === drawing.type,
            );
            const handleSave = () => {
              const trimmed = presetName.trim();
              if (!trimmed) return;
              saveDrawingPreset(drawing.id, trimmed);
              setPresetName("");
            };
            return (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsPresetOpen((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 text-[11px] transition-colors hover:bg-white/5"
                  style={{
                    backgroundColor: isPresetOpen
                      ? theme.uiSubtle
                      : theme.uiElevated,
                    borderColor: theme.uiBorder,
                    color: theme.uiTextPrimary,
                  }}
                >
                  <TerminalIcon name="bookmark" className="h-3 w-3" />
                  <span>
                    Templates
                    {typePresets.length > 0 ? ` (${typePresets.length})` : ""}
                  </span>
                </button>

                {isPresetOpen && (
                  <div
                    style={{
                      backgroundColor: theme.uiSurface,
                      borderColor: theme.uiBorder,
                      color: theme.uiTextPrimary,
                    }}
                    className="absolute top-full right-0 z-30 mt-1.5 w-60 rounded-md border p-2.5 text-xs shadow-xl"
                  >
                    <div
                      className="mb-1.5 text-[10px] font-medium tracking-wider uppercase"
                      style={{ color: theme.uiTextMuted }}
                    >
                      Save Current Style
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={presetName}
                        onChange={(e) => setPresetName(e.target.value)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Enter") handleSave();
                          if (e.key === "Escape") setIsPresetOpen(false);
                        }}
                        placeholder="Template name..."
                        style={{
                          backgroundColor: theme.uiElevated,
                          borderColor: theme.uiBorder,
                          color: theme.uiTextPrimary,
                        }}
                        className="min-w-0 flex-1 rounded border px-2 py-1 text-xs outline-none"
                      />
                      <button
                        type="button"
                        disabled={!presetName.trim()}
                        onClick={handleSave}
                        style={{
                          backgroundColor: theme.uiAccent,
                          color: "var(--tsh-accent-fg, #ffffff)",
                        }}
                        className="cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Save
                      </button>
                    </div>

                    <div
                      className="my-2 h-px w-full"
                      style={{ backgroundColor: theme.uiBorder }}
                    />

                    {typePresets.length === 0 ? (
                      <div
                        className="py-1 text-center text-[11px]"
                        style={{ color: theme.uiTextMuted }}
                      >
                        No saved templates for this tool
                      </div>
                    ) : (
                      <div className="max-h-44 space-y-1 overflow-y-auto">
                        {typePresets.map((preset) => (
                          <div
                            key={preset.id}
                            className="flex items-center justify-between gap-1.5 rounded px-2 py-1 transition-colors hover:bg-white/5"
                          >
                            <button
                              type="button"
                              disabled={drawing.locked}
                              onClick={() => {
                                applyDrawingPreset(drawing.id, preset.id);
                                setIsPresetOpen(false);
                              }}
                              title={
                                drawing.locked
                                  ? "Unlock drawing to apply template"
                                  : `Apply "${preset.name}"`
                              }
                              className="min-w-0 flex-1 cursor-pointer truncate text-left text-xs disabled:cursor-not-allowed disabled:opacity-40"
                              style={{ color: theme.uiTextPrimary }}
                            >
                              {preset.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteDrawingPreset(preset.id)}
                              title="Delete template"
                              className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-zinc-400 transition-colors hover:bg-rose-500/10 hover:text-rose-400"
                            >
                              <TerminalIcon name="trash" className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* Body */}
        <div className="max-h-[68vh] overflow-y-auto p-4">
          {activeTab === "coordinates"
            ? renderCoordinatesTab()
            : isVpTool
              ? renderVpStyleTab()
              : isFibTool
                ? renderFibStyleTab()
                : isPositionTool
                  ? renderPositionStyleTab()
                  : isAvwapTool
                    ? renderAvwapStyleTab()
                    : renderBasicStyleTab()}
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between border-t px-4 py-2.5"
          style={{
            backgroundColor: theme.uiElevated,
            borderColor: theme.uiBorder,
          }}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={drawing.locked}
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs text-zinc-300 transition-colors hover:text-white disabled:opacity-40"
              style={{
                backgroundColor: theme.uiSurface,
                borderColor: theme.uiBorder,
              }}
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>

            <button
              type="button"
              onClick={() => {
                removeDrawing(symbol, drawing.id);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-400 transition-colors hover:bg-rose-500/20"
            >
              <Trash2 className="h-3 w-3" />
              Delete
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded px-4 py-1 text-xs font-semibold transition-opacity hover:opacity-90"
            style={{
              backgroundColor: theme.uiAccent,
              color: "var(--tsh-accent-fg, #ffffff)",
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
