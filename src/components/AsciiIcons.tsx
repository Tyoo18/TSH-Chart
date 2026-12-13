import React from "react";
import {
  Activity,
  BarChart2,
  BellPlus,
  Bookmark,
  Camera,
  CandlestickChart,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Layout,
  Lock,
  Magnet,
  Minus,
  Palette,
  Pin,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  Settings,
  Star,
  Trash2,
  TrendingUp,
  Undo2,
  Unlock,
  X,
} from "lucide-react";
import { useTerminalStore } from "../store/useTerminalStore";

export type AsciiIconName =
  | "activity"
  | "bar-chart"
  | "bell-plus"
  | "bookmark"
  | "camera"
  | "candlestick"
  | "check"
  | "chevron-down"
  | "chevron-right"
  | "chevron-up"
  | "copy"
  | "eye"
  | "eye-off"
  | "layout"
  | "lock"
  | "magnet"
  | "minus"
  | "palette"
  | "pin"
  | "plus"
  | "redo"
  | "rotate-ccw"
  | "search"
  | "settings"
  | "star"
  | "trash"
  | "trending-up"
  | "undo"
  | "unlock"
  | "x";

interface TerminalIconProps {
  name: AsciiIconName;
  className?: string;
  forceAscii?: boolean;
}

const LUCIDE_MAP: Record<
  AsciiIconName,
  React.ComponentType<{ className?: string }>
> = {
  activity: Activity,
  "bar-chart": BarChart2,
  "bell-plus": BellPlus,
  bookmark: Bookmark,
  camera: Camera,
  candlestick: CandlestickChart,
  check: Check,
  "chevron-down": ChevronDown,
  "chevron-right": ChevronRight,
  "chevron-up": ChevronUp,
  copy: Copy,
  eye: Eye,
  "eye-off": EyeOff,
  layout: Layout,
  lock: Lock,
  magnet: Magnet,
  minus: Minus,
  palette: Palette,
  pin: Pin,
  plus: Plus,
  redo: Redo2,
  "rotate-ccw": RotateCcw,
  search: Search,
  settings: Settings,
  star: Star,
  trash: Trash2,
  "trending-up": TrendingUp,
  undo: Undo2,
  unlock: Unlock,
  x: X,
};

function renderAsciiGlyph(name: AsciiIconName): React.ReactNode {
  switch (name) {
    case "search":
      return (
        <>
          <rect x="4" y="2" width="6" height="2" />
          <rect x="2" y="4" width="2" height="6" />
          <rect x="10" y="4" width="2" height="6" />
          <rect x="4" y="10" width="6" height="2" />
          <rect x="10" y="10" width="2" height="2" />
          <rect x="12" y="12" width="2" height="2" />
        </>
      );

    case "settings":
      return (
        <>
          <rect x="7" y="1" width="2" height="2" />
          <rect x="7" y="13" width="2" height="2" />
          <rect x="1" y="7" width="2" height="2" />
          <rect x="13" y="7" width="2" height="2" />
          <rect x="3" y="3" width="2" height="2" />
          <rect x="11" y="3" width="2" height="2" />
          <rect x="3" y="11" width="2" height="2" />
          <rect x="11" y="11" width="2" height="2" />
          <rect x="5" y="4" width="6" height="2" />
          <rect x="5" y="10" width="6" height="2" />
          <rect x="4" y="5" width="2" height="6" />
          <rect x="10" y="5" width="2" height="6" />
        </>
      );

    case "x":
      return (
        <>
          <rect x="3" y="3" width="2" height="2" />
          <rect x="11" y="3" width="2" height="2" />
          <rect x="5" y="5" width="2" height="2" />
          <rect x="9" y="5" width="2" height="2" />
          <rect x="7" y="7" width="2" height="2" />
          <rect x="5" y="9" width="2" height="2" />
          <rect x="9" y="9" width="2" height="2" />
          <rect x="3" y="11" width="2" height="2" />
          <rect x="11" y="11" width="2" height="2" />
        </>
      );

    case "check":
      return (
        <>
          <rect x="2" y="8" width="2" height="2" />
          <rect x="4" y="10" width="2" height="2" />
          <rect x="6" y="11" width="2" height="2" />
          <rect x="8" y="9" width="2" height="2" />
          <rect x="10" y="7" width="2" height="2" />
          <rect x="12" y="5" width="2" height="2" />
        </>
      );

    case "plus":
      return (
        <>
          <rect x="7" y="3" width="2" height="10" />
          <rect x="3" y="7" width="10" height="2" />
        </>
      );

    case "minus":
      return <rect x="3" y="7" width="10" height="2" />;

    case "chevron-down":
      return (
        <>
          <rect x="3" y="5" width="2" height="2" />
          <rect x="11" y="5" width="2" height="2" />
          <rect x="5" y="7" width="2" height="2" />
          <rect x="9" y="7" width="2" height="2" />
          <rect x="7" y="9" width="2" height="2" />
        </>
      );

    case "chevron-up":
      return (
        <>
          <rect x="7" y="5" width="2" height="2" />
          <rect x="5" y="7" width="2" height="2" />
          <rect x="9" y="7" width="2" height="2" />
          <rect x="3" y="9" width="2" height="2" />
          <rect x="11" y="9" width="2" height="2" />
        </>
      );

    case "chevron-right":
      return (
        <>
          <rect x="5" y="3" width="2" height="2" />
          <rect x="7" y="5" width="2" height="2" />
          <rect x="9" y="7" width="2" height="2" />
          <rect x="7" y="9" width="2" height="2" />
          <rect x="5" y="11" width="2" height="2" />
        </>
      );

    case "camera":
      return (
        <>
          <rect x="5" y="2" width="6" height="2" />
          <rect x="2" y="4" width="12" height="2" />
          <rect x="2" y="6" width="2" height="6" />
          <rect x="12" y="6" width="2" height="6" />
          <rect x="2" y="12" width="12" height="2" />
          <rect x="6" y="7" width="4" height="4" />
        </>
      );

    case "bookmark":
      return (
        <>
          <rect x="4" y="2" width="8" height="2" />
          <rect x="4" y="4" width="2" height="10" />
          <rect x="10" y="4" width="2" height="10" />
          <rect x="6" y="10" width="4" height="2" />
          <rect x="7" y="8" width="2" height="2" />
        </>
      );

    case "star":
      return (
        <>
          <rect x="7" y="2" width="2" height="3" />
          <rect x="2" y="6" width="12" height="2" />
          <rect x="4" y="8" width="8" height="2" />
          <rect x="3" y="10" width="3" height="2" />
          <rect x="10" y="10" width="3" height="2" />
          <rect x="2" y="12" width="2" height="2" />
          <rect x="12" y="12" width="2" height="2" />
        </>
      );

    case "eye":
      return (
        <>
          <rect x="5" y="4" width="6" height="2" />
          <rect x="2" y="6" width="3" height="2" />
          <rect x="11" y="6" width="3" height="2" />
          <rect x="7" y="7" width="2" height="2" />
          <rect x="2" y="8" width="3" height="2" />
          <rect x="11" y="8" width="3" height="2" />
          <rect x="5" y="10" width="6" height="2" />
        </>
      );

    case "eye-off":
      return (
        <>
          <rect x="2" y="2" width="2" height="2" />
          <rect x="5" y="4" width="6" height="2" />
          <rect x="4" y="5" width="2" height="2" />
          <rect x="7" y="7" width="2" height="2" />
          <rect x="10" y="9" width="2" height="2" />
          <rect x="5" y="10" width="6" height="2" />
          <rect x="12" y="12" width="2" height="2" />
        </>
      );

    case "trash":
      return (
        <>
          <rect x="6" y="2" width="4" height="1.5" />
          <rect x="3" y="4" width="10" height="2" />
          <rect x="4" y="6" width="2" height="8" />
          <rect x="7" y="6" width="2" height="8" />
          <rect x="10" y="6" width="2" height="8" />
          <rect x="4" y="12.5" width="8" height="1.5" />
        </>
      );

    case "activity":
      return (
        <>
          <rect x="1" y="8" width="3" height="2" />
          <rect x="4" y="5" width="2" height="4" />
          <rect x="6" y="3" width="2" height="4" />
          <rect x="8" y="7" width="2" height="6" />
          <rect x="10" y="8" width="2" height="3" />
          <rect x="12" y="8" width="3" height="2" />
        </>
      );

    case "bar-chart":
      return (
        <>
          <rect x="2" y="9" width="3" height="5" />
          <rect x="6.5" y="3" width="3" height="11" />
          <rect x="11" y="6" width="3" height="8" />
        </>
      );

    case "candlestick":
      return (
        <>
          <rect x="4" y="2" width="1.5" height="12" />
          <rect x="3" y="5" width="3.5" height="6" />
          <rect x="11" y="2" width="1.5" height="12" />
          <rect x="10" y="4" width="3.5" height="2" />
          <rect x="10" y="10" width="3.5" height="2" />
          <rect x="10" y="6" width="1.2" height="4" />
          <rect x="12.3" y="6" width="1.2" height="4" />
        </>
      );

    case "trending-up":
      return (
        <>
          <rect x="10" y="4" width="4" height="2" />
          <rect x="12" y="4" width="2" height="4" />
          <rect x="9" y="6" width="2" height="2" />
          <rect x="7" y="8" width="2" height="2" />
          <rect x="5" y="7" width="2" height="2" />
          <rect x="2" y="10" width="3" height="2" />
        </>
      );

    case "palette":
      return (
        <>
          <rect x="3" y="3" width="4" height="4" />
          <rect x="9" y="3" width="4" height="4" />
          <rect x="3" y="9" width="4" height="4" />
          <rect x="9" y="9" width="2" height="2" />
          <rect x="11" y="11" width="2" height="2" />
        </>
      );

    case "layout":
      return (
        <>
          <rect x="2" y="2" width="12" height="2" />
          <rect x="2" y="4" width="2" height="10" />
          <rect x="12" y="4" width="2" height="10" />
          <rect x="2" y="12" width="12" height="2" />
          <rect x="6" y="4" width="1.5" height="8" />
        </>
      );

    case "rotate-ccw":
      return (
        <>
          <rect x="2" y="3" width="4" height="2" />
          <rect x="2" y="3" width="2" height="4" />
          <rect x="6" y="3" width="5" height="2" />
          <rect x="11" y="5" width="2" height="6" />
          <rect x="5" y="11" width="6" height="2" />
          <rect x="3" y="9" width="2" height="2" />
        </>
      );

    case "bell-plus":
      return (
        <>
          <rect x="6" y="2" width="4" height="2" />
          <rect x="4" y="4" width="8" height="2" />
          <rect x="4" y="6" width="2" height="4" />
          <rect x="10" y="6" width="2" height="4" />
          <rect x="2" y="10" width="12" height="2" />
          <rect x="7" y="13" width="2" height="1.5" />
        </>
      );

    case "lock":
      return (
        <>
          <rect x="5" y="2" width="6" height="2" />
          <rect x="5" y="4" width="2" height="3" />
          <rect x="9" y="4" width="2" height="3" />
          <rect x="3" y="7" width="10" height="7" />
        </>
      );

    case "unlock":
      return (
        <>
          <rect x="5" y="2" width="6" height="2" />
          <rect x="9" y="4" width="2" height="3" />
          <rect x="3" y="7" width="10" height="7" />
        </>
      );

    case "magnet":
      return (
        <>
          <rect x="3" y="3" width="3" height="2" />
          <rect x="10" y="3" width="3" height="2" />
          <rect x="3" y="6" width="3" height="5" />
          <rect x="10" y="6" width="3" height="5" />
          <rect x="5" y="11" width="6" height="2" />
        </>
      );

    case "pin":
      return (
        <>
          <rect x="5" y="2" width="6" height="2" />
          <rect x="6" y="4" width="4" height="4" />
          <rect x="4" y="8" width="8" height="2" />
          <rect x="7" y="10" width="2" height="4" />
        </>
      );

    case "undo":
      return (
        <>
          <rect x="5" y="3" width="2" height="2" />
          <rect x="3" y="5" width="9" height="2" />
          <rect x="5" y="7" width="2" height="2" />
          <rect x="11" y="7" width="2" height="4" />
          <rect x="6" y="11" width="6" height="2" />
        </>
      );

    case "redo":
      return (
        <>
          <rect x="9" y="3" width="2" height="2" />
          <rect x="4" y="5" width="9" height="2" />
          <rect x="9" y="7" width="2" height="2" />
          <rect x="3" y="7" width="2" height="4" />
          <rect x="4" y="11" width="6" height="2" />
        </>
      );

    case "copy":
      return (
        <>
          <rect x="5" y="2" width="8" height="2" />
          <rect x="11" y="4" width="2" height="7" />
          <rect x="3" y="5" width="7" height="2" />
          <rect x="3" y="7" width="2" height="7" />
          <rect x="8" y="7" width="2" height="7" />
          <rect x="3" y="12" width="7" height="2" />
        </>
      );
  }
}

export const TerminalIcon: React.FC<TerminalIconProps> = ({
  name,
  className = "h-4 w-4",
  forceAscii,
}) => {
  const asciiUiEnabled = useTerminalStore((s) => s.asciiUiEnabled);
  const useAscii = forceAscii ?? asciiUiEnabled;

  if (!useAscii) {
    const LucideComp = LUCIDE_MAP[name];
    return <LucideComp className={className} />;
  }

  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
    >
      {renderAsciiGlyph(name)}
    </svg>
  );
};
