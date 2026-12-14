import React, { useEffect, useMemo, useState } from "react";
import { EMPTY_DRAWINGS, useTerminalStore } from "../store/useTerminalStore";
import type {
  DrawingObject,
  LineStyleType,
  VolumeProfileDisplayMode,
} from "../types/market";
import { TerminalIcon } from "./AsciiIcons";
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
  const allDrawingPresets = useTerminalStore((s) => s.drawingPresets);

  const tickSize = useTerminalStore((s) => s.footprint.tickSize);
  const updateDrawing = useTerminalStore((s) => s.updateDrawing);
  const removeDrawing = useTerminalStore((s) => s.removeDrawing);
  const cloneDrawing = useTerminalStore((s) => s.cloneDrawing);
  const saveDrawingPreset = useTerminalStore((s) => s.saveDrawingPreset);
  const applyDrawingPreset = useTerminalStore((s) => s.applyDrawingPreset);
  const deleteDrawingPreset = useTerminalStore((s) => s.deleteDrawingPreset);

  const [isPresetOpen, setIsPresetOpen] = useState(false);
  const [presetName, setPresetName] = useState("");

  useEffect(() => {
    setIsPresetOpen(false);
    setPresetName("");
  }, [selectedDrawingId]);

  const drawing = useMemo(
    () =>
      selectedDrawingId
        ? (drawings.find((d) => d.id === selectedDrawingId) ?? null)
        : null,
    [selectedDrawingId, drawings],
  );

  const typePresets = useMemo(
    () =>
      drawing
        ? allDrawingPresets.filter((p) => p.drawingType === drawing.type)
        : [],
    [allDrawingPresets, drawing],
  );

  if (!drawing || hideAllDrawings) return null;

  const isVpTool = drawing.type === "frvp" || drawing.type === "avp";
  const isPositionTool =
    drawing.type === "long_position" || drawing.type === "short_position";
  const isAvwapTool = drawing.type === "avwap";
  const hasLineControls = !isVpTool && !isPositionTool;

  const currentRows = drawing.vpTicksPerRow ?? 50;

  const handleSaveTemplate = () => {
    const name = presetName.trim();
    if (!name) return;
    saveDrawingPreset(drawing.id, name);
    setPresetName("");
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        backgroundColor: theme.uiSurface,
        borderColor: theme.uiBorder,
        color: theme.uiTextPrimary,
      }}
      className="absolute top-2.5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-md border px-2.5 py-1 text-xs shadow-lg select-none"
    >
      <span
        className="font-mono text-[11px] font-semibold"
        style={{ color: theme.uiTextPrimary }}
      >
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
            className="flex items-center rounded-xs border p-0.5"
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
                  className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10px] transition-colors"
                  style={{
                    backgroundColor: active ? theme.uiSubtle : "transparent",
                    color: active ? theme.uiTextPrimary : theme.uiTextSecondary,
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {w}px
                </button>
              );
            })}
          </div>

          <div
            className="flex items-center rounded-xs border p-0.5"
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
                  className="cursor-pointer rounded-xs px-1.5 py-0.5 text-[10px] transition-colors"
                  style={{
                    backgroundColor: active ? theme.uiSubtle : "transparent",
                    color: active ? theme.uiTextPrimary : theme.uiTextSecondary,
                    fontWeight: active ? 600 : 400,
                  }}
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
            className="flex items-center rounded-xs border p-0.5"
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
                  className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10px] transition-colors"
                  style={{
                    backgroundColor: active ? theme.uiSubtle : "transparent",
                    color: active ? theme.uiTextPrimary : theme.uiTextSecondary,
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          <div
            className="flex items-center gap-1 rounded-xs border px-1.5 py-0.5 font-mono text-[10px]"
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
              color: theme.uiTextPrimary,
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
              className="cursor-pointer disabled:opacity-40"
              style={{ color: theme.uiTextSecondary }}
            >
              <TerminalIcon name="minus" className="h-3 w-3" />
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
              className="cursor-pointer disabled:opacity-40"
              style={{ color: theme.uiTextSecondary }}
            >
              <TerminalIcon name="plus" className="h-3 w-3" />
            </button>
          </div>
        </>
      )}

      {/* Rectangle 50% Midline Toggle */}
      {drawing.type === "rect" && (
        <button
          type="button"
          disabled={drawing.locked}
          onClick={() =>
            updateDrawing(symbol, drawing.id, {
              showMidline: !(drawing.showMidline ?? false),
            })
          }
          title="Toggle 50% Equilibrium Midline"
          className="cursor-pointer rounded-xs border px-2 py-0.5 font-mono text-[10px] transition-colors"
          style={{
            backgroundColor: drawing.showMidline
              ? theme.uiSubtle
              : theme.uiElevated,
            borderColor: theme.uiBorder,
            color: drawing.showMidline
              ? theme.uiTextPrimary
              : theme.uiTextSecondary,
            fontWeight: drawing.showMidline ? 600 : 400,
          }}
        >
          50%
        </button>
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
          className="cursor-pointer rounded-xs border px-2 py-0.5 font-mono text-[10px] transition-colors"
          style={{
            backgroundColor:
              (drawing.showStd1 ?? true) ? theme.uiSubtle : theme.uiElevated,
            borderColor: theme.uiBorder,
            color:
              (drawing.showStd1 ?? true)
                ? theme.uiTextPrimary
                : theme.uiTextSecondary,
            fontWeight: (drawing.showStd1 ?? true) ? 600 : 400,
          }}
        >
          ±1σ
        </button>
      )}

      <div className="h-4 w-px" style={{ backgroundColor: theme.uiBorder }} />

      {/* Drawing Style Templates Dropdown */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setIsPresetOpen((v) => !v)}
          title="Style Templates"
          className="flex h-6 cursor-pointer items-center gap-1 rounded-xs px-1.5 text-[11px] transition-colors hover:bg-zinc-500/10"
          style={{
            backgroundColor: isPresetOpen ? theme.uiSubtle : "transparent",
            color: isPresetOpen ? theme.uiTextPrimary : theme.uiTextSecondary,
          }}
        >
          <TerminalIcon name="bookmark" className="h-3 w-3" />
          <span className="font-mono text-[10px]">
            {typePresets.length > 0 ? typePresets.length : "Tpl"}
          </span>
        </button>

        {isPresetOpen && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              backgroundColor: theme.uiSurface,
              borderColor: theme.uiBorder,
              color: theme.uiTextPrimary,
            }}
            className="absolute top-full right-0 z-40 mt-1.5 w-56 rounded-md border p-2 text-xs shadow-xl"
          >
            <div
              className="mb-1.5 text-[10px] font-medium tracking-wider uppercase"
              style={{ color: theme.uiTextMuted }}
            >
              {TOOL_LABELS[drawing.type]} Templates
            </div>

            <div className="flex items-center gap-1">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") handleSaveTemplate();
                  if (e.key === "Escape") setIsPresetOpen(false);
                }}
                placeholder="Save style as..."
                style={{
                  backgroundColor: theme.uiElevated,
                  borderColor: theme.uiBorder,
                  color: theme.uiTextPrimary,
                }}
                className="min-w-0 flex-1 rounded-xs border px-2 py-1 text-[11px] outline-none"
              />
              <button
                type="button"
                disabled={!presetName.trim()}
                onClick={handleSaveTemplate}
                style={{
                  backgroundColor: theme.uiAccent,
                  color: "var(--tsh-accent-fg, #ffffff)",
                }}
                className="cursor-pointer rounded-xs px-2 py-1 text-[11px] font-medium transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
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
                No saved templates
              </div>
            ) : (
              <div className="max-h-40 space-y-0.5 overflow-y-auto">
                {typePresets.map((preset) => (
                  <div
                    key={preset.id}
                    className="flex items-center justify-between gap-1 rounded-xs px-1.5 py-1 transition-colors hover:bg-zinc-500/10"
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
                      className="min-w-0 flex-1 cursor-pointer truncate text-left text-[11px] disabled:cursor-not-allowed disabled:opacity-40"
                      style={{ color: theme.uiTextPrimary }}
                    >
                      {preset.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteDrawingPreset(preset.id)}
                      title="Delete template"
                      className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-xs transition-colors hover:bg-rose-500/10 hover:text-rose-400"
                      style={{ color: theme.uiTextMuted }}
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

      {/* Clone Drawing */}
      <button
        type="button"
        onClick={() => cloneDrawing(symbol, drawing.id, tickSize * 6)}
        title="Clone Drawing (Ctrl+D)"
        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-xs transition-colors hover:bg-zinc-500/10"
        style={{ color: theme.uiTextSecondary }}
      >
        <TerminalIcon name="copy" className="h-3.5 w-3.5" />
      </button>

      {/* Settings Modal Trigger */}
      <button
        type="button"
        onClick={() => onOpenSettings(drawing.id)}
        title="Settings"
        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-xs transition-colors hover:bg-zinc-500/10"
        style={{ color: theme.uiTextSecondary }}
      >
        <TerminalIcon name="settings" className="h-3.5 w-3.5" />
      </button>

      {/* Lock Toggle */}
      <button
        type="button"
        onClick={() =>
          updateDrawing(symbol, drawing.id, { locked: !drawing.locked })
        }
        title={drawing.locked ? "Unlock Drawing" : "Lock Drawing"}
        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-xs transition-colors hover:bg-zinc-500/10"
        style={{
          backgroundColor: drawing.locked ? theme.uiSubtle : "transparent",
          color: drawing.locked ? theme.uiTextPrimary : theme.uiTextSecondary,
        }}
      >
        <TerminalIcon
          name={drawing.locked ? "lock" : "unlock"}
          className="h-3.5 w-3.5"
        />
      </button>

      {/* Delete Drawing */}
      <button
        type="button"
        onClick={() => removeDrawing(symbol, drawing.id)}
        title="Delete Drawing (Del)"
        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-xs transition-colors hover:bg-rose-500/10 hover:text-rose-400"
        style={{ color: theme.uiTextSecondary }}
      >
        <TerminalIcon name="trash" className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
