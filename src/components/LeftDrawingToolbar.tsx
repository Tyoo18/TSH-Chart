import React from "react";
import { EMPTY_DRAWINGS, useTerminalStore } from "../store/useTerminalStore";
import type { DrawingToolId } from "../types/market";
import { TerminalIcon } from "./AsciiIcons";

interface ToolIconProps {
  className?: string;
}

const CursorToolIcon: React.FC<ToolIconProps> = ({ className }) => (
  <svg
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    className={className}
  >
    <path d="M9 2v4.5M9 11.5V16M2 9h4.5M11.5 9H16" />
    <circle cx="9" cy="9" r="1.2" />
  </svg>
);

const TrendlineToolIcon: React.FC<ToolIconProps> = ({ className }) => (
  <svg
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    className={className}
  >
    <path d="M4.8 13.2L13.2 4.8" />
    <circle cx="3.8" cy="14.2" r="1.6" />
    <circle cx="14.2" cy="3.8" r="1.6" />
  </svg>
);

const HLineToolIcon: React.FC<ToolIconProps> = ({ className }) => (
  <svg
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    className={className}
  >
    <path d="M2 9h5.3M10.7 9H16" />
    <circle cx="9" cy="9" r="1.7" />
  </svg>
);

const RayToolIcon: React.FC<ToolIconProps> = ({ className }) => (
  <svg
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    className={className}
  >
    <circle cx="4.2" cy="9" r="1.7" />
    <path d="M6 9h10" />
  </svg>
);

const RectToolIcon: React.FC<ToolIconProps> = ({ className }) => (
  <svg
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinejoin="round"
    className={className}
  >
    <rect x="3.5" y="4.5" width="11" height="9" rx="0.6" />
    <circle cx="3.5" cy="4.5" r="1.2" fill="currentColor" />
    <circle cx="14.5" cy="13.5" r="1.2" fill="currentColor" />
  </svg>
);

const FibToolIcon: React.FC<ToolIconProps> = ({ className }) => (
  <svg
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.3"
    strokeLinecap="round"
    className={className}
  >
    <path d="M2.5 3.5h13M2.5 7.2h13M2.5 10.8h13M2.5 14.5h13" />
    <path d="M4 14.5L14 3.5" strokeDasharray="1.8 1.8" opacity="0.7" />
  </svg>
);

const LongPosToolIcon: React.FC<ToolIconProps> = ({ className }) => (
  <svg
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.3"
    strokeLinejoin="round"
    className={className}
  >
    <rect
      x="3.5"
      y="3"
      width="11"
      height="6.5"
      fill="currentColor"
      fillOpacity="0.16"
    />
    <rect x="3.5" y="9.5" width="11" height="5.5" />
    <path d="M2.5 9.5h13" strokeWidth="1.6" />
  </svg>
);

const ShortPosToolIcon: React.FC<ToolIconProps> = ({ className }) => (
  <svg
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.3"
    strokeLinejoin="round"
    className={className}
  >
    <rect x="3.5" y="3" width="11" height="5.5" />
    <rect
      x="3.5"
      y="8.5"
      width="11"
      height="6.5"
      fill="currentColor"
      fillOpacity="0.16"
    />
    <path d="M2.5 8.5h13" strokeWidth="1.6" />
  </svg>
);

const FrvpToolIcon: React.FC<ToolIconProps> = ({ className }) => (
  <svg
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.3"
    strokeLinecap="round"
    className={className}
  >
    <path d="M3 2.5v13M15 2.5v13" strokeDasharray="2 1.8" opacity="0.75" />
    <path
      d="M4.8 5.2h4.2M4.8 7.7h7.6M4.8 10.2h5.8M4.8 12.7h3.2"
      strokeWidth="1.6"
    />
  </svg>
);

const AvpToolIcon: React.FC<ToolIconProps> = ({ className }) => (
  <svg
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.3"
    strokeLinecap="round"
    className={className}
  >
    <path d="M3.8 2.5v13" />
    <circle cx="3.8" cy="9" r="1.4" fill="currentColor" />
    <path d="M6 5h5M6 7.6h8.5M6 10.4h6.5M6 13h4" strokeWidth="1.6" />
  </svg>
);

const AvwapToolIcon: React.FC<ToolIconProps> = ({ className }) => (
  <svg
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    className={className}
  >
    <circle cx="3.8" cy="12.5" r="1.7" />
    <path d="M5.3 11.8C7.4 11.2 8.8 8.4 10.8 7.6C12.5 6.9 14.1 6.2 15.6 4.4" />
    <path
      d="M5.5 9.2C7.8 8.5 9.4 5.9 11.4 5.1C13 4.4 14.3 3.8 15.6 2.5"
      strokeWidth="1"
      strokeDasharray="1.8 1.8"
      opacity="0.65"
    />
  </svg>
);

const AsciiDrawingToolIcon: React.FC<{
  id: DrawingToolId;
  className?: string;
}> = ({ id, className }) => {
  const renderPixels = () => {
    switch (id) {
      case "cursor":
        return (
          <>
            <rect x="7" y="2" width="2" height="4" />
            <rect x="7" y="10" width="2" height="4" />
            <rect x="2" y="7" width="4" height="2" />
            <rect x="10" y="7" width="4" height="2" />
            <rect x="7" y="7" width="2" height="2" />
          </>
        );
      case "trendline":
        return (
          <>
            <rect x="2" y="12" width="2" height="2" />
            <rect x="4" y="10" width="2" height="2" />
            <rect x="6" y="8" width="2" height="2" />
            <rect x="8" y="6" width="2" height="2" />
            <rect x="10" y="4" width="2" height="2" />
            <rect x="12" y="2" width="2" height="2" />
          </>
        );
      case "hline":
        return (
          <>
            <rect x="2" y="7" width="4" height="2" />
            <rect x="7" y="6.5" width="2" height="3" />
            <rect x="10" y="7" width="4" height="2" />
          </>
        );
      case "ray":
        return (
          <>
            <rect x="2.5" y="6.5" width="3" height="3" />
            <rect x="6" y="7" width="8" height="2" />
          </>
        );
      case "rect":
        return (
          <>
            <rect x="2" y="3" width="12" height="2" />
            <rect x="2" y="11" width="12" height="2" />
            <rect x="2" y="5" width="2" height="6" />
            <rect x="12" y="5" width="2" height="6" />
          </>
        );
      case "fib":
        return (
          <>
            <rect x="2" y="2" width="12" height="1.5" />
            <rect x="2" y="5.5" width="12" height="1.5" />
            <rect x="2" y="9" width="12" height="1.5" />
            <rect x="2" y="12.5" width="12" height="1.5" />
          </>
        );
      case "long_position":
        return (
          <>
            <rect x="3" y="2.5" width="10" height="4.5" opacity="0.45" />
            <rect x="2" y="7.5" width="12" height="2" />
            <rect x="3" y="10" width="10" height="3.5" />
          </>
        );
      case "short_position":
        return (
          <>
            <rect x="3" y="2.5" width="10" height="3.5" />
            <rect x="2" y="6.5" width="12" height="2" />
            <rect x="3" y="9" width="10" height="4.5" opacity="0.45" />
          </>
        );
      case "frvp":
        return (
          <>
            <rect x="2" y="2" width="1.5" height="12" />
            <rect x="12.5" y="2" width="1.5" height="12" />
            <rect x="4.5" y="3.5" width="4" height="2" />
            <rect x="4.5" y="6.5" width="7" height="2" />
            <rect x="4.5" y="9.5" width="5" height="2" />
          </>
        );
      case "avp":
        return (
          <>
            <rect x="3" y="2" width="2" height="12" />
            <rect x="6" y="3.5" width="5" height="2" />
            <rect x="6" y="7" width="8" height="2" />
            <rect x="6" y="10.5" width="6" height="2" />
          </>
        );
      case "avwap":
        return (
          <>
            <rect x="2" y="11" width="3" height="2" />
            <rect x="5" y="9" width="3" height="2" />
            <rect x="8" y="7" width="3" height="2" />
            <rect x="11" y="4" width="3" height="2" />
          </>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
    >
      {renderPixels()}
    </svg>
  );
};

interface ToolItem {
  id: DrawingToolId;
  label: string;
  icon: React.FC<ToolIconProps>;
}

const DRAWING_TOOLS: ToolItem[] = [
  { id: "cursor", label: "Crosshair / Select", icon: CursorToolIcon },
  { id: "trendline", label: "Trend Line", icon: TrendlineToolIcon },
  { id: "hline", label: "Horizontal Line", icon: HLineToolIcon },
  { id: "ray", label: "Horizontal Ray", icon: RayToolIcon },
  { id: "rect", label: "Rectangle Zone", icon: RectToolIcon },
  { id: "fib", label: "Fib Retracement", icon: FibToolIcon },
  { id: "long_position", label: "Long Position (R:R)", icon: LongPosToolIcon },
  {
    id: "short_position",
    label: "Short Position (R:R)",
    icon: ShortPosToolIcon,
  },
  {
    id: "frvp",
    label: "Fixed Range Volume Profile (FRVP)",
    icon: FrvpToolIcon,
  },
  { id: "avp", label: "Anchored Volume Profile (AVP)", icon: AvpToolIcon },
  { id: "avwap", label: "Anchored VWAP (AVWAP)", icon: AvwapToolIcon },
];

export const LeftDrawingToolbar: React.FC = () => {
  const symbol = useTerminalStore((s) => s.symbol);
  const theme = useTerminalStore((s) => s.theme);
  const asciiUiEnabled = useTerminalStore((s) => s.asciiUiEnabled);
  const activeTool = useTerminalStore((s) => s.activeTool);
  const magnetEnabled = useTerminalStore((s) => s.magnetEnabled);
  const stayInDrawingMode = useTerminalStore((s) => s.stayInDrawingMode);
  const hideAllDrawings = useTerminalStore((s) => s.hideAllDrawings);
  const lockAllDrawings = useTerminalStore((s) => s.lockAllDrawings);
  const drawings = useTerminalStore(
    (s) => s.drawingsBySymbol[symbol] ?? EMPTY_DRAWINGS,
  );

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
  const isAlertMode = useTerminalStore((s) => s.isAlertMode);
  const canUndo = useTerminalStore(
    (s) => (s.drawingHistoryBySymbol[symbol]?.past.length ?? 0) > 0,
  );
  const canRedo = useTerminalStore(
    (s) => (s.drawingHistoryBySymbol[symbol]?.future.length ?? 0) > 0,
  );
  const toggleAlertMode = useTerminalStore((s) => s.toggleAlertMode);
  const undoDrawing = useTerminalStore((s) => s.undoDrawing);
  const redoDrawing = useTerminalStore((s) => s.redoDrawing);
  const clearDrawingsForSymbol = useTerminalStore(
    (s) => s.clearDrawingsForSymbol,
  );

  return (
    <aside
      style={{
        backgroundColor: theme.uiSurface,
        borderColor: theme.uiBorder,
      }}
      className="flex w-10 shrink-0 flex-col items-center justify-between border-r select-none"
    >
      {/* 11 Primary Drawing Tools */}
      <div className="flex w-full flex-col items-center">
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
                className="relative flex h-8 w-full cursor-pointer items-center justify-center transition-colors hover:bg-zinc-500/10"
                style={{
                  backgroundColor: isActive ? theme.uiSubtle : "transparent",
                  color: isActive ? theme.uiTextPrimary : theme.uiTextSecondary,
                }}
              >
                {isActive && (
                  <span
                    className="absolute top-1.5 bottom-1.5 left-0 w-0.5"
                    style={{ backgroundColor: theme.uiAccent }}
                  />
                )}
                {asciiUiEnabled ? (
                  <AsciiDrawingToolIcon id={tool.id} className="h-4 w-4" />
                ) : (
                  <Icon className="h-4 w-4" />
                )}
              </button>

              {showGroupDivider && (
                <div
                  className="h-px w-full"
                  style={{ backgroundColor: theme.uiBorder }}
                />
              )}
            </React.Fragment>
          );
        })}

        {/* Price Alert Placement Tool */}
        <div
          className="h-px w-full"
          style={{ backgroundColor: theme.uiBorder }}
        />
        <button
          type="button"
          onClick={toggleAlertMode}
          title={
            isAlertMode
              ? "Click on chart to place Price Alert (Esc to cancel)"
              : "Add Price Alert on Chart"
          }
          className="relative flex h-8 w-full cursor-pointer items-center justify-center transition-colors hover:bg-zinc-500/10"
          style={{
            backgroundColor: isAlertMode ? theme.uiSubtle : "transparent",
            color: isAlertMode ? theme.uiTextPrimary : theme.uiTextSecondary,
          }}
        >
          {isAlertMode && (
            <span
              className="absolute top-1.5 bottom-1.5 left-0 w-0.5"
              style={{ backgroundColor: theme.uiAccent }}
            />
          )}
          <TerminalIcon name="bell-plus" className="h-4 w-4" />
        </button>
      </div>

      {/* Bottom Utility Controls */}
      <div className="flex w-full flex-col items-center">
        <div
          className="h-px w-full"
          style={{ backgroundColor: theme.uiBorder }}
        />

        <button
          type="button"
          disabled={!canUndo}
          onClick={() => undoDrawing(symbol)}
          title="Undo Drawing (Ctrl+Z)"
          className={`flex h-8 w-full items-center justify-center transition-colors ${
            canUndo
              ? "cursor-pointer hover:bg-zinc-500/10"
              : "cursor-not-allowed opacity-35"
          }`}
          style={{ color: theme.uiTextSecondary }}
        >
          <TerminalIcon name="undo" className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={!canRedo}
          onClick={() => redoDrawing(symbol)}
          title="Redo Drawing (Ctrl+Y)"
          className={`flex h-8 w-full items-center justify-center transition-colors ${
            canRedo
              ? "cursor-pointer hover:bg-zinc-500/10"
              : "cursor-not-allowed opacity-35"
          }`}
          style={{ color: theme.uiTextSecondary }}
        >
          <TerminalIcon name="redo" className="h-3.5 w-3.5" />
        </button>

        <div
          className="h-px w-full"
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
          className="relative flex h-8 w-full cursor-pointer items-center justify-center transition-colors hover:bg-zinc-500/10"
          style={{
            backgroundColor: magnetEnabled ? theme.uiSubtle : "transparent",
            color: magnetEnabled ? theme.uiTextPrimary : theme.uiTextSecondary,
          }}
        >
          {magnetEnabled && (
            <span
              className="absolute top-1.5 bottom-1.5 left-0 w-0.5"
              style={{ backgroundColor: theme.uiAccent }}
            />
          )}
          <TerminalIcon name="magnet" className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={toggleStayInDrawingMode}
          title={
            stayInDrawingMode
              ? "Stay in Drawing Mode: ON"
              : "Stay in Drawing Mode: OFF"
          }
          className="relative flex h-8 w-full cursor-pointer items-center justify-center transition-colors hover:bg-zinc-500/10"
          style={{
            backgroundColor: stayInDrawingMode ? theme.uiSubtle : "transparent",
            color: stayInDrawingMode
              ? theme.uiTextPrimary
              : theme.uiTextSecondary,
          }}
        >
          {stayInDrawingMode && (
            <span
              className="absolute top-1.5 bottom-1.5 left-0 w-0.5"
              style={{ backgroundColor: theme.uiAccent }}
            />
          )}
          <TerminalIcon name="pin" className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={toggleLockAllDrawings}
          title={lockAllDrawings ? "Unlock All Drawings" : "Lock All Drawings"}
          className="relative flex h-8 w-full cursor-pointer items-center justify-center transition-colors hover:bg-zinc-500/10"
          style={{
            backgroundColor: lockAllDrawings ? theme.uiSubtle : "transparent",
            color: lockAllDrawings
              ? theme.uiTextPrimary
              : theme.uiTextSecondary,
          }}
        >
          {lockAllDrawings && (
            <span
              className="absolute top-1.5 bottom-1.5 left-0 w-0.5"
              style={{ backgroundColor: theme.uiAccent }}
            />
          )}
          <TerminalIcon
            name={lockAllDrawings ? "lock" : "unlock"}
            className="h-3.5 w-3.5"
          />
        </button>

        <button
          type="button"
          onClick={toggleHideAllDrawings}
          title={hideAllDrawings ? "Show All Drawings" : "Hide All Drawings"}
          className="relative flex h-8 w-full cursor-pointer items-center justify-center transition-colors hover:bg-zinc-500/10"
          style={{
            backgroundColor: hideAllDrawings ? theme.uiSubtle : "transparent",
            color: hideAllDrawings
              ? theme.uiTextPrimary
              : theme.uiTextSecondary,
          }}
        >
          {hideAllDrawings && (
            <span
              className="absolute top-1.5 bottom-1.5 left-0 w-0.5"
              style={{ backgroundColor: theme.uiAccent }}
            />
          )}
          <TerminalIcon
            name={hideAllDrawings ? "eye-off" : "eye"}
            className="h-3.5 w-3.5"
          />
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
          className={`flex h-8 w-full items-center justify-center transition-colors ${
            drawings.length === 0
              ? "cursor-not-allowed opacity-35"
              : "cursor-pointer hover:bg-rose-500/10 hover:text-rose-400"
          }`}
          style={{ color: theme.uiTextSecondary }}
        >
          <TerminalIcon name="trash" className="h-3.5 w-3.5" />
        </button>
      </div>
    </aside>
  );
};
