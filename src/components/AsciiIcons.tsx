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
import { ASCII_BITMAPS, bitmapToRects } from "./AsciiBitmaps";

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

const ASCII_ICON_BITMAP_KEY: Record<AsciiIconName, string> = {
  activity: "activity",
  "bar-chart": "barChart",
  "bell-plus": "bellPlus",
  bookmark: "bookmark",
  camera: "camera",
  candlestick: "candlestick",
  check: "check",
  "chevron-down": "chevronDown",
  "chevron-right": "chevronRight",
  "chevron-up": "chevronUp",
  copy: "copy",
  eye: "eye",
  "eye-off": "eyeOff",
  layout: "layout",
  lock: "lock",
  magnet: "magnet",
  minus: "minus",
  palette: "palette",
  pin: "pin",
  plus: "plus",
  redo: "redo",
  "rotate-ccw": "rotateCcw",
  search: "search",
  settings: "settings",
  star: "star",
  trash: "trash",
  "trending-up": "trendingUp",
  undo: "undo",
  unlock: "unlock",
  x: "x",
};

function renderAsciiGlyph(name: AsciiIconName): React.ReactNode {
  const bitmap = ASCII_BITMAPS[ASCII_ICON_BITMAP_KEY[name]];
  return bitmap ? bitmapToRects(bitmap) : null;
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
