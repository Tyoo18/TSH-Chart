import React from "react";
import {
  AlignJustify,
  AlignLeft,
  Anchor,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Crosshair,
  Eye,
  EyeOff,
  Lock,
  Magnet,
  Minus,
  PanelLeft,
  Pin,
  Square,
  Trash2,
  TrendingUp,
  Unlock,
} from "lucide-react";
import { useTerminalStore } from "../store/useTerminalStore";
import type { DrawingToolId } from "../types/market";

interface ToolItem {
  id: DrawingToolId;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const DRAWING_TOOLS: ToolItem[] = [
  { id: "cursor", label: "Crosshair / Select", icon: Crosshair },
  { id: "trendline", label: "Trend Line", icon: TrendingUp },
  { id: "hline", label: "Horizontal Line", icon: Minus },
  { id: "ray", label: "Horizontal Ray", icon: ArrowRight },
  { id: "rect", label: "Rectangle Zone", icon: Square },
  { id: "fib", label: "Fib Retracement", icon: AlignJustify },
  { id: "long_position", label: "Long Position (R:R)", icon: ArrowUpRight },
  { id: "short_position", label: "Short Position (R:R)", icon: ArrowDownRight },
  { id: "frvp", label: "Fixed Range Volume Profile (FRVP)", icon: AlignLeft },
  { id: "avp", label: "Anchored Volume Profile (AVP)", icon: PanelLeft },
  { id: "avwap", label: "Anchored VWAP (AVWAP)", icon: Anchor },
];

export const LeftDrawingToolbar: React.FC = () => {
  const symbol = useTerminalStore((s) => s.symbol);
  const theme = useTerminalStore((s) => s.theme);
  const activeTool = useTerminalStore((s) => s.activeTool);
  const magnetEnabled = useTerminalStore((s) => s.magnetEnabled);
  const stayInDrawingMode = useTerminalStore((s) => s.stayInDrawingMode);
  const hideAllDrawings = useTerminalStore((s) => s.hideAllDrawings);
  const lockAllDrawings = useTerminalStore((s) => s.lockAllDrawings);
  const drawings = useTerminalStore((s) => s.drawingsBySymbol[symbol] ?? []);

  const setActiveTool = useTerminalStore((s) => s.setActiveTool);
  const toggleMagnet = useTerminalStore((s) => s.toggleMagnet);
  const toggleStayInDrawingMode = useTerminalStore(
    (s) => s.toggleStayInDrawingMode,
  );
  const toggleHideAllDrawings = useTerminalStore(
    (s) => s.toggleHideAllDrawings,
  );
  const toggleLockAllDrawings = useTerminalStore(
    (s) => s.toggleLockAllDrawings,
  );
  const clearDrawingsForSymbol = useTerminalStore(
    (s) => s.clearDrawingsForSymbol,
  );

  return (
    <aside
      style={{
        backgroundColor: theme.uiSurface,
        borderColor: theme.uiBorder,
      }}
      className="flex w-10 shrink-0 flex-col items-center justify-between border-r py-1.5 select-none"
    >
      {/* 11 Primary Drawing Tools */}
      <div className="flex flex-col items-center gap-1">
        {DRAWING_TOOLS.map((tool, idx) => {
          const Icon = tool.icon;
          const isActive = activeTool === tool.id;
          const showGroupDivider = idx === 0 || idx === 5 || idx === 7;

          return (
            <React.Fragment key={tool.id}>
              <button
                type="button"
                onClick={() => setActiveTool(tool.id)}
                title={tool.label}
                className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
                  isActive
                    ? "text-white"
                    : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
                }`}
                style={
                  isActive ? { backgroundColor: theme.uiAccent } : undefined
                }
              >
                <Icon className="h-3.5 w-3.5" />
              </button>

              {showGroupDivider && (
                <div
                  className="my-0.5 h-px w-5"
                  style={{ backgroundColor: theme.uiBorder }}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Bottom Utility Controls */}
      <div className="flex flex-col items-center gap-1">
        <div
          className="my-0.5 h-px w-5"
          style={{ backgroundColor: theme.uiBorder }}
        />

        <button
          type="button"
          onClick={toggleMagnet}
          title={
            magnetEnabled
              ? "Magnet Mode: ON (Snap to OHLC)"
              : "Magnet Mode: OFF (Hold Ctrl to snap)"
          }
          className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
            magnetEnabled
              ? "text-white"
              : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
          }`}
          style={
            magnetEnabled ? { backgroundColor: theme.uiAccent } : undefined
          }
        >
          <Magnet className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={toggleStayInDrawingMode}
          title={
            stayInDrawingMode
              ? "Stay in Drawing Mode: ON"
              : "Stay in Drawing Mode: OFF"
          }
          className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
            stayInDrawingMode
              ? "text-white"
              : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
          }`}
          style={
            stayInDrawingMode ? { backgroundColor: theme.uiAccent } : undefined
          }
        >
          <Pin className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={toggleLockAllDrawings}
          title={lockAllDrawings ? "Unlock All Drawings" : "Lock All Drawings"}
          className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
            lockAllDrawings
              ? "text-amber-400"
              : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
          }`}
          style={
            lockAllDrawings ? { backgroundColor: theme.uiElevated } : undefined
          }
        >
          {lockAllDrawings ? (
            <Lock className="h-3.5 w-3.5" />
          ) : (
            <Unlock className="h-3.5 w-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={toggleHideAllDrawings}
          title={hideAllDrawings ? "Show All Drawings" : "Hide All Drawings"}
          className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
            hideAllDrawings
              ? "text-amber-400"
              : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
          }`}
          style={
            hideAllDrawings ? { backgroundColor: theme.uiElevated } : undefined
          }
        >
          {hideAllDrawings ? (
            <EyeOff className="h-3.5 w-3.5" />
          ) : (
            <Eye className="h-3.5 w-3.5" />
          )}
        </button>

        <button
          type="button"
          disabled={drawings.length === 0}
          onClick={() => clearDrawingsForSymbol(symbol)}
          title={
            drawings.length > 0
              ? `Remove All Drawings (${drawings.length})`
              : "No Drawings on Chart"
          }
          className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
            drawings.length === 0
              ? "cursor-not-allowed text-zinc-600"
              : "text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400"
          }`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </aside>
  );
};
