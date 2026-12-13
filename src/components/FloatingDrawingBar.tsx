import React from "react";
import {
  Copy,
  Lock,
  Minus,
  Plus,
  Settings,
  Trash2,
  Unlock,
} from "lucide-react";
import { EMPTY_DRAWINGS, useTerminalStore } from "../store/useTerminalStore";
import type {
  DrawingObject,
  LineStyleType,
  VolumeProfileDisplayMode,
} from "../types/market";
import { TvColorPicker } from "./TvColorPicker";

const TOOL_LABELS: Record<DrawingObject["type"], string> = {
  trendline: "Trend Line",
  hline: "Horizontal Line",
  ray: "Horizontal Ray",
  rect: "Rectangle",
  fib: "Fib Retracement",
  long_position: "Long Position",
  short_position: "Short Position",
  frvp: "Fixed Range VP",
  avp: "Anchored VP",
  avwap: "Anchored VWAP",
};

const VP_MODES: Array<{ id: VolumeProfileDisplayMode; label: string }> = [
  { id: "volume_delta_side", label: "Vol+Δ" },
  { id: "volume", label: "Vol" },
  { id: "bid_ask", label: "Bid×Ask" },
  { id: "delta", label: "Delta" },
];

interface FloatingDrawingBarProps {
  onOpenSettings: (drawingId: string) => void;
}

export const FloatingDrawingBar: React.FC<FloatingDrawingBarProps> = ({
  onOpenSettings,
}) => {
  const symbol = useTerminalStore((s) => s.symbol);
  const theme = useTerminalStore((s) => s.theme);
  const selectedDrawingId = useTerminalStore((s) => s.selectedDrawingId);
  const hideAllDrawings = useTerminalStore((s) => s.hideAllDrawings);
  const drawings = useTerminalStore(
    (s) => s.drawingsBySymbol[symbol] ?? EMPTY_DRAWINGS,
  );

  const tickSize = useTerminalStore((s) => s.footprint.tickSize);
  const updateDrawing = useTerminalStore((s) => s.updateDrawing);
  const removeDrawing = useTerminalStore((s) => s.removeDrawing);
  const cloneDrawing = useTerminalStore((s) => s.cloneDrawing);

  if (!selectedDrawingId || hideAllDrawings) return null;

  const drawing = drawings.find((d) => d.id === selectedDrawingId);
  if (!drawing) return null;

  const isVpTool = drawing.type === "frvp" || drawing.type === "avp";
  const isPositionTool =
    drawing.type === "long_position" || drawing.type === "short_position";
  const isAvwapTool = drawing.type === "avwap";
  const hasLineControls = !isVpTool && !isPositionTool;

  const currentRows = drawing.vpTicksPerRow ?? 50;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        backgroundColor: theme.uiSurface,
        borderColor: theme.uiBorder,
      }}
      className="absolute top-2.5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-md border px-2.5 py-1 text-xs shadow-lg select-none"
    >
      <span className="font-mono text-[11px] font-semibold text-zinc-200">
        {TOOL_LABELS[drawing.type]}
      </span>

      <div className="h-4 w-px" style={{ backgroundColor: theme.uiBorder }} />

      {/* Color Picker (untuk non-position tools) */}
      {!isPositionTool && (
        <TvColorPicker
          value={drawing.color}
          disabled={drawing.locked}
          onChange={(hex) => updateDrawing(symbol, drawing.id, { color: hex })}
        />
      )}

      {/* Line Width & Line Style */}
      {hasLineControls && (
        <>
          <div
            className="flex items-center rounded border p-0.5"
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
            }}
          >
            {[1, 2, 3].map((w) => {
              const active = Math.round(drawing.lineWidth) === w;
              return (
                <button
                  key={w}
                  type="button"
                  disabled={drawing.locked}
                  onClick={() =>
                    updateDrawing(symbol, drawing.id, { lineWidth: w })
                  }
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                    active ? "text-white" : "text-zinc-400 hover:text-zinc-200"
                  }`}
                  style={
                    active ? { backgroundColor: theme.uiAccent } : undefined
                  }
                >
                  {w}px
                </button>
              );
            })}
          </div>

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
              const active = drawing.lineStyle === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  disabled={drawing.locked}
                  onClick={() =>
                    updateDrawing(symbol, drawing.id, { lineStyle: st.id })
                  }
                  className={`rounded px-1.5 py-0.5 text-[10px] transition-colors ${
                    active ? "text-white" : "text-zinc-400 hover:text-zinc-200"
                  }`}
                  style={
                    active ? { backgroundColor: theme.uiAccent } : undefined
                  }
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* VP Display Mode & Ticks/Row untuk FRVP / AVP */}
      {isVpTool && (
        <>
          <div
            className="flex items-center rounded border p-0.5"
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
            }}
          >
            {VP_MODES.map((m) => {
              const active = (drawing.vpMode ?? "volume_delta_side") === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={drawing.locked}
                  onClick={() =>
                    updateDrawing(symbol, drawing.id, { vpMode: m.id })
                  }
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                    active ? "text-white" : "text-zinc-400 hover:text-zinc-200"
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

          <div
            className="flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
            }}
            title="Ticks per row"
          >
            <button
              type="button"
              disabled={drawing.locked || currentRows <= 5}
              onClick={() =>
                updateDrawing(symbol, drawing.id, {
                  vpTicksPerRow: Math.max(5, currentRows - 10),
                })
              }
              className="text-zinc-400 hover:text-white disabled:opacity-40"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span>{currentRows}t</span>
            <button
              type="button"
              disabled={drawing.locked}
              onClick={() =>
                updateDrawing(symbol, drawing.id, {
                  vpTicksPerRow: currentRows + 10,
                })
              }
              className="text-zinc-400 hover:text-white disabled:opacity-40"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </>
      )}

      {/* AVWAP ±1σ Toggle */}
      {isAvwapTool && (
        <button
          type="button"
          disabled={drawing.locked}
          onClick={() =>
            updateDrawing(symbol, drawing.id, {
              showStd1: !(drawing.showStd1 ?? true),
            })
          }
          className={`rounded border px-2 py-0.5 font-mono text-[10px] transition-colors ${
            (drawing.showStd1 ?? true)
              ? "text-white"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
          style={{
            backgroundColor:
              (drawing.showStd1 ?? true) ? theme.uiAccent : theme.uiElevated,
            borderColor: theme.uiBorder,
          }}
        >
          ±1σ
        </button>
      )}

      <div className="h-4 w-px" style={{ backgroundColor: theme.uiBorder }} />

      {/* Clone Drawing */}
      <button
        type="button"
        onClick={() => cloneDrawing(symbol, drawing.id, tickSize * 6)}
        title="Clone Drawing (Ctrl+D)"
        className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
      >
        <Copy className="h-3.5 w-3.5" />
      </button>

      {/* Settings Modal Trigger */}
      <button
        type="button"
        onClick={() => onOpenSettings(drawing.id)}
        title="Settings"
        className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
      >
        <Settings className="h-3.5 w-3.5" />
      </button>

      {/* Lock Toggle */}
      <button
        type="button"
        onClick={() =>
          updateDrawing(symbol, drawing.id, { locked: !drawing.locked })
        }
        title={drawing.locked ? "Unlock Drawing" : "Lock Drawing"}
        className={`flex h-6 w-6 items-center justify-center rounded transition-colors ${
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

      {/* Delete Drawing */}
      <button
        type="button"
        onClick={() => removeDrawing(symbol, drawing.id)}
        title="Delete Drawing (Del)"
        className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 transition-colors hover:bg-rose-500/15 hover:text-rose-400"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
