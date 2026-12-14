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
  Maximize2,
  Minimize2,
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
import type { DrawingToolId } from "../types/market";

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
  | "maximize"
  | "minimize"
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
  maximize: Maximize2,
  minimize: Minimize2,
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
    case "activity":
      return (
        <>
          <rect x="2" y="11" width="4" height="2" />
          <rect x="6" y="8" width="2" height="4" />
          <rect x="8" y="4" width="2" height="5" />
          <rect x="10" y="7" width="2" height="9" />
          <rect x="12" y="15" width="2" height="5" />
          <rect x="14" y="11" width="2" height="5" />
          <rect x="16" y="11" width="6" height="2" />
        </>
      );

    case "search":
      return (
        <>
          <rect x="6" y="3" width="8" height="2" />
          <rect x="6" y="15" width="8" height="2" />
          <rect x="3" y="6" width="2" height="8" />
          <rect x="15" y="6" width="2" height="8" />
          <rect x="4.5" y="4.5" width="2" height="2" />
          <rect x="13.5" y="4.5" width="2" height="2" />
          <rect x="4.5" y="13.5" width="2" height="2" />
          <rect x="14" y="14" width="2.5" height="2.5" />
          <rect x="16.5" y="16.5" width="2.5" height="2.5" />
          <rect x="19" y="19" width="2.5" height="2.5" />
        </>
      );

    case "settings":
      return (
        <>
          <rect x="10.5" y="2" width="3" height="3" />
          <rect x="10.5" y="19" width="3" height="3" />
          <rect x="2" y="10.5" width="3" height="3" />
          <rect x="19" y="10.5" width="3" height="3" />
          <rect x="4.5" y="4.5" width="3" height="3" />
          <rect x="16.5" y="4.5" width="3" height="3" />
          <rect x="4.5" y="16.5" width="3" height="3" />
          <rect x="16.5" y="16.5" width="3" height="3" />
          <rect x="7" y="5.5" width="10" height="2.5" />
          <rect x="7" y="16" width="10" height="2.5" />
          <rect x="5.5" y="7" width="2.5" height="10" />
          <rect x="16" y="7" width="2.5" height="10" />
        </>
      );

    case "x":
      return (
        <>
          <rect x="5" y="5" width="2.5" height="2.5" />
          <rect x="16.5" y="5" width="2.5" height="2.5" />
          <rect x="7.5" y="7.5" width="2.5" height="2.5" />
          <rect x="14" y="7.5" width="2.5" height="2.5" />
          <rect x="10.5" y="10.5" width="3" height="3" />
          <rect x="7.5" y="14" width="2.5" height="2.5" />
          <rect x="14" y="14" width="2.5" height="2.5" />
          <rect x="5" y="16.5" width="2.5" height="2.5" />
          <rect x="16.5" y="16.5" width="2.5" height="2.5" />
        </>
      );

    case "check":
      return (
        <>
          <rect x="3.5" y="12" width="2.5" height="2.5" />
          <rect x="6" y="14.5" width="2.5" height="2.5" />
          <rect x="8.5" y="16.5" width="2.5" height="2.5" />
          <rect x="11" y="14" width="2.5" height="2.5" />
          <rect x="13.5" y="11.5" width="2.5" height="2.5" />
          <rect x="16" y="9" width="2.5" height="2.5" />
          <rect x="18.5" y="6.5" width="2.5" height="2.5" />
        </>
      );

    case "plus":
      return (
        <>
          <rect x="11" y="4" width="2" height="16" />
          <rect x="4" y="11" width="16" height="2" />
        </>
      );

    case "minus":
      return <rect x="4" y="11" width="16" height="2" />;

    case "maximize":
      return (
        <>
          <rect x="4" y="4" width="6" height="2" />
          <rect x="4" y="6" width="2" height="4" />
          <rect x="14" y="4" width="6" height="2" />
          <rect x="18" y="6" width="2" height="4" />
          <rect x="4" y="14" width="2" height="4" />
          <rect x="4" y="18" width="6" height="2" />
          <rect x="18" y="14" width="2" height="4" />
          <rect x="14" y="18" width="6" height="2" />
        </>
      );

    case "minimize":
      return (
        <>
          <rect x="8" y="4" width="2" height="6" />
          <rect x="4" y="8" width="4" height="2" />
          <rect x="14" y="4" width="2" height="6" />
          <rect x="16" y="8" width="4" height="2" />
          <rect x="4" y="14" width="4" height="2" />
          <rect x="8" y="14" width="2" height="6" />
          <rect x="16" y="14" width="4" height="2" />
          <rect x="14" y="14" width="2" height="6" />
        </>
      );

    case "chevron-down":
      return (
        <>
          <rect x="5" y="8" width="2.5" height="2.5" />
          <rect x="16.5" y="8" width="2.5" height="2.5" />
          <rect x="7.5" y="10.5" width="2.5" height="2.5" />
          <rect x="14" y="10.5" width="2.5" height="2.5" />
          <rect x="10.5" y="13" width="3" height="2.5" />
        </>
      );

    case "chevron-up":
      return (
        <>
          <rect x="10.5" y="8" width="3" height="2.5" />
          <rect x="7.5" y="10.5" width="2.5" height="2.5" />
          <rect x="14" y="10.5" width="2.5" height="2.5" />
          <rect x="5" y="13" width="2.5" height="2.5" />
          <rect x="16.5" y="13" width="2.5" height="2.5" />
        </>
      );

    case "chevron-right":
      return (
        <>
          <rect x="8" y="5" width="2.5" height="2.5" />
          <rect x="10.5" y="7.5" width="2.5" height="2.5" />
          <rect x="13" y="10.5" width="2.5" height="3" />
          <rect x="10.5" y="14" width="2.5" height="2.5" />
          <rect x="8" y="16.5" width="2.5" height="2.5" />
        </>
      );

    case "camera":
      return (
        <>
          <rect x="8" y="4" width="8" height="2" />
          <rect x="2.5" y="6.5" width="19" height="2" />
          <rect x="2.5" y="8.5" width="2" height="10" />
          <rect x="19.5" y="8.5" width="2" height="10" />
          <rect x="2.5" y="18.5" width="19" height="2" />
          <rect x="9.5" y="10" width="5" height="1.5" />
          <rect x="9.5" y="15.5" width="5" height="1.5" />
          <rect x="8.5" y="11" width="1.5" height="5" />
          <rect x="14" y="11" width="1.5" height="5" />
        </>
      );

    case "bookmark":
      return (
        <>
          <rect x="6" y="3" width="12" height="2" />
          <rect x="6" y="5" width="2" height="16" />
          <rect x="16" y="5" width="2" height="16" />
          <rect x="8" y="17" width="2.5" height="2" />
          <rect x="13.5" y="17" width="2.5" height="2" />
          <rect x="10.5" y="15" width="3" height="2" />
        </>
      );

    case "star":
      return (
        <>
          <rect x="11" y="2.5" width="2" height="4.5" />
          <rect x="3" y="8.5" width="18" height="2" />
          <rect x="5.5" y="10.5" width="13" height="2.5" />
          <rect x="7" y="13" width="10" height="2.5" />
          <rect x="5" y="15.5" width="5" height="2.5" />
          <rect x="14" y="15.5" width="5" height="2.5" />
          <rect x="4" y="18" width="3" height="2.5" />
          <rect x="17" y="18" width="3" height="2.5" />
        </>
      );

    case "eye":
      return (
        <>
          <rect x="7" y="6" width="10" height="2" />
          <rect x="4" y="8" width="3.5" height="2" />
          <rect x="16.5" y="8" width="3.5" height="2" />
          <rect x="2" y="10.5" width="2.5" height="3" />
          <rect x="19.5" y="10.5" width="2.5" height="3" />
          <rect x="10" y="10" width="4" height="4" />
          <rect x="4" y="14" width="3.5" height="2" />
          <rect x="16.5" y="14" width="3.5" height="2" />
          <rect x="7" y="16" width="10" height="2" />
        </>
      );

    case "eye-off":
      return (
        <>
          <rect x="3" y="3" width="2.5" height="2.5" />
          <rect x="7" y="6" width="10" height="2" />
          <rect x="6" y="6" width="2.5" height="2.5" />
          <rect x="8.5" y="8.5" width="2.5" height="2.5" />
          <rect x="2" y="10.5" width="2.5" height="3" />
          <rect x="19.5" y="10.5" width="2.5" height="3" />
          <rect x="11" y="11" width="2.5" height="2.5" />
          <rect x="13.5" y="13.5" width="2.5" height="2.5" />
          <rect x="7" y="16" width="10" height="2" />
          <rect x="16" y="16" width="2.5" height="2.5" />
          <rect x="18.5" y="18.5" width="2.5" height="2.5" />
        </>
      );

    case "trash":
      return (
        <>
          <rect x="8.5" y="3" width="7" height="2" />
          <rect x="4" y="5.5" width="16" height="2" />
          <rect x="6" y="7.5" width="2" height="12" />
          <rect x="11" y="8.5" width="2" height="9.5" />
          <rect x="16" y="7.5" width="2" height="12" />
          <rect x="6" y="19.5" width="12" height="2" />
        </>
      );

    case "bar-chart":
      return (
        <>
          <rect x="3.5" y="13" width="4" height="8" />
          <rect x="10" y="4" width="4" height="17" />
          <rect x="16.5" y="9" width="4" height="12" />
        </>
      );

    case "candlestick":
      return (
        <>
          <rect x="6.5" y="2.5" width="1.5" height="19" />
          <rect x="4.5" y="6.5" width="5.5" height="10" />
          <rect x="16" y="2.5" width="1.5" height="19" />
          <rect x="14" y="5.5" width="5.5" height="2" />
          <rect x="14" y="16" width="5.5" height="2" />
          <rect x="14" y="7.5" width="1.5" height="8.5" />
          <rect x="18" y="7.5" width="1.5" height="8.5" />
        </>
      );

    case "trending-up":
      return (
        <>
          <rect x="15" y="5" width="6" height="2" />
          <rect x="19" y="5" width="2" height="6" />
          <rect x="15.5" y="8" width="2.5" height="2.5" />
          <rect x="13" y="10.5" width="2.5" height="2.5" />
          <rect x="10.5" y="12.5" width="2.5" height="2.5" />
          <rect x="8" y="10.5" width="2.5" height="2.5" />
          <rect x="5.5" y="13" width="2.5" height="2.5" />
          <rect x="3" y="15.5" width="2.5" height="2.5" />
        </>
      );

    case "palette":
      return (
        <>
          <rect x="4" y="4" width="6.5" height="6.5" />
          <rect x="13.5" y="4" width="6.5" height="6.5" />
          <rect x="4" y="13.5" width="6.5" height="6.5" />
          <rect x="13.5" y="13.5" width="2" height="6.5" />
          <rect x="13.5" y="13.5" width="6.5" height="2" />
          <rect x="18" y="13.5" width="2" height="6.5" />
          <rect x="13.5" y="18" width="6.5" height="2" />
        </>
      );

    case "layout":
      return (
        <>
          <rect x="3" y="3" width="18" height="2" />
          <rect x="3" y="5" width="2" height="14" />
          <rect x="19" y="5" width="2" height="14" />
          <rect x="3" y="19" width="18" height="2" />
          <rect x="5" y="8.5" width="14" height="1.5" />
          <rect x="9.5" y="10" width="1.5" height="9" />
        </>
      );

    case "rotate-ccw":
      return (
        <>
          <rect x="3.5" y="4" width="2" height="6" />
          <rect x="3.5" y="8" width="6" height="2" />
          <rect x="6.5" y="4.5" width="9.5" height="2" />
          <rect x="16" y="6.5" width="2" height="2.5" />
          <rect x="18" y="9" width="2" height="6" />
          <rect x="16" y="15" width="2" height="2.5" />
          <rect x="7.5" y="17.5" width="8.5" height="2" />
          <rect x="5" y="15" width="2.5" height="2.5" />
        </>
      );

    case "bell-plus":
      return (
        <>
          <rect x="8.5" y="3" width="3" height="2" />
          <rect x="6" y="5" width="8" height="2" />
          <rect x="4.5" y="7" width="2" height="7" />
          <rect x="13.5" y="7" width="2" height="7" />
          <rect x="3" y="14" width="14" height="2.5" />
          <rect x="8.5" y="18" width="3" height="2.5" />
          <rect x="18.5" y="3" width="2" height="7" />
          <rect x="16" y="5.5" width="7" height="2" />
        </>
      );

    case "lock":
      return (
        <>
          <rect x="8.5" y="3.5" width="7" height="2" />
          <rect x="7" y="5.5" width="2" height="5" />
          <rect x="15" y="5.5" width="2" height="5" />
          <rect x="5" y="10.5" width="14" height="2" />
          <rect x="5" y="12.5" width="6" height="4.5" />
          <rect x="13" y="12.5" width="6" height="4.5" />
          <rect x="5" y="17" width="14" height="3.5" />
        </>
      );

    case "unlock":
      return (
        <>
          <rect x="14.5" y="3.5" width="6.5" height="2" />
          <rect x="13.5" y="5.5" width="2" height="5" />
          <rect x="19.5" y="5.5" width="2" height="3" />
          <rect x="4" y="10.5" width="14" height="2" />
          <rect x="4" y="12.5" width="6" height="4.5" />
          <rect x="12" y="12.5" width="6" height="4.5" />
          <rect x="4" y="17" width="14" height="3.5" />
        </>
      );

    case "magnet":
      return (
        <>
          <rect x="4.5" y="3" width="4" height="2.5" />
          <rect x="15.5" y="3" width="4" height="2.5" />
          <rect x="4.5" y="7" width="4" height="9" />
          <rect x="15.5" y="7" width="4" height="9" />
          <rect x="6" y="16" width="12" height="2.5" />
          <rect x="8" y="18.5" width="8" height="2.5" />
        </>
      );

    case "pin":
      return (
        <>
          <rect x="7" y="3" width="10" height="2.5" />
          <rect x="9" y="5.5" width="6" height="5.5" />
          <rect x="5.5" y="11" width="13" height="2.5" />
          <rect x="11" y="13.5" width="2" height="7.5" />
        </>
      );

    case "undo":
      return (
        <>
          <rect x="8" y="4" width="2" height="2" />
          <rect x="6" y="6" width="2" height="2" />
          <rect x="4" y="8" width="12.5" height="2" />
          <rect x="6" y="10" width="2" height="2" />
          <rect x="8" y="12" width="2" height="2" />
          <rect x="16.5" y="10" width="2.5" height="6" />
          <rect x="9" y="16" width="7.5" height="2" />
        </>
      );

    case "redo":
      return (
        <>
          <rect x="14" y="4" width="2" height="2" />
          <rect x="16" y="6" width="2" height="2" />
          <rect x="7.5" y="8" width="12.5" height="2" />
          <rect x="16" y="10" width="2" height="2" />
          <rect x="14" y="12" width="2" height="2" />
          <rect x="5" y="10" width="2.5" height="6" />
          <rect x="7.5" y="16" width="7.5" height="2" />
        </>
      );

    case "copy":
      return (
        <>
          <rect x="8" y="3" width="12" height="2" />
          <rect x="18" y="5" width="2" height="11" />
          <rect x="15.5" y="14" width="2.5" height="2" />
          <rect x="4" y="7" width="11" height="2" />
          <rect x="4" y="9" width="2" height="11" />
          <rect x="13" y="9" width="2" height="11" />
          <rect x="4" y="19" width="11" height="2" />
        </>
      );
  }
}

function renderDrawingToolPixels(id: DrawingToolId): React.ReactNode {
  switch (id) {
    case "cursor":
      return (
        <>
          <rect x="11" y="2" width="2" height="6" />
          <rect x="11" y="16" width="2" height="6" />
          <rect x="2" y="11" width="6" height="2" />
          <rect x="16" y="11" width="6" height="2" />
          <rect x="11" y="11" width="2" height="2" />
        </>
      );

    case "trendline":
      return (
        <>
          <rect x="2" y="17" width="5" height="1.5" />
          <rect x="2" y="20.5" width="5" height="1.5" />
          <rect x="2" y="18.5" width="1.5" height="2" />
          <rect x="5.5" y="18.5" width="1.5" height="2" />

          <rect x="17" y="2" width="5" height="1.5" />
          <rect x="17" y="5.5" width="5" height="1.5" />
          <rect x="17" y="3.5" width="1.5" height="2" />
          <rect x="20.5" y="3.5" width="1.5" height="2" />

          <rect x="7" y="15.5" width="2" height="2" />
          <rect x="9" y="13.5" width="2" height="2" />
          <rect x="11" y="11" width="2" height="2" />
          <rect x="13" y="8.5" width="2" height="2" />
          <rect x="15" y="6.5" width="2" height="2" />
        </>
      );

    case "hline":
      return (
        <>
          <rect x="2" y="11.25" width="7.5" height="1.5" />
          <rect x="9.5" y="9.5" width="5" height="1.5" />
          <rect x="9.5" y="13" width="5" height="1.5" />
          <rect x="9.5" y="11" width="1.5" height="2" />
          <rect x="13" y="11" width="1.5" height="2" />
          <rect x="14.5" y="11.25" width="7.5" height="1.5" />
        </>
      );

    case "ray":
      return (
        <>
          <rect x="2" y="9.5" width="5" height="1.5" />
          <rect x="2" y="13" width="5" height="1.5" />
          <rect x="2" y="11" width="1.5" height="2" />
          <rect x="5.5" y="11" width="1.5" height="2" />
          <rect x="7" y="11.25" width="13.5" height="1.5" />
          <rect x="18" y="9" width="1.5" height="2" />
          <rect x="19.5" y="10.5" width="1.5" height="3" />
          <rect x="18" y="13" width="1.5" height="2" />
        </>
      );

    case "rect":
      return (
        <>
          <rect x="2" y="4" width="3" height="3" />
          <rect x="19" y="4" width="3" height="3" />
          <rect x="2" y="17" width="3" height="3" />
          <rect x="19" y="17" width="3" height="3" />
          <rect x="5" y="4.75" width="14" height="1.5" />
          <rect x="5" y="17.75" width="14" height="1.5" />
          <rect x="2.75" y="7" width="1.5" height="10" />
          <rect x="19.75" y="7" width="1.5" height="10" />
        </>
      );

    case "fib":
      return (
        <>
          <rect x="2" y="3" width="20" height="1.5" />
          <rect x="2" y="8.5" width="20" height="1.5" />
          <rect x="2" y="14" width="20" height="1.5" />
          <rect x="2" y="19.5" width="20" height="1.5" />
          <rect x="5" y="16.5" width="2" height="2" />
          <rect x="8.5" y="13" width="2" height="2" />
          <rect x="12" y="9.5" width="2" height="2" />
          <rect x="15.5" y="6" width="2" height="2" />
        </>
      );

    case "long_position":
      return (
        <>
          <rect x="3" y="3" width="18" height="1.5" />
          <rect x="3" y="4.5" width="1.5" height="7.5" />
          <rect x="19.5" y="4.5" width="1.5" height="7.5" />
          <rect x="4.5" y="4.5" width="15" height="7.5" opacity="0.22" />
          <rect x="11.25" y="6" width="1.5" height="5" />
          <rect x="9.75" y="7.5" width="1.5" height="1.5" />
          <rect x="12.75" y="7.5" width="1.5" height="1.5" />

          <rect x="2" y="12" width="20" height="2" />

          <rect x="3" y="14" width="1.5" height="7" />
          <rect x="19.5" y="14" width="1.5" height="7" />
          <rect x="3" y="19.5" width="18" height="1.5" />
          <rect x="5.5" y="15" width="13" height="3.5" opacity="0.55" />
        </>
      );

    case "short_position":
      return (
        <>
          <rect x="3" y="3" width="18" height="1.5" />
          <rect x="3" y="4.5" width="1.5" height="5.5" />
          <rect x="19.5" y="4.5" width="1.5" height="5.5" />
          <rect x="5.5" y="5.5" width="13" height="3.5" opacity="0.55" />

          <rect x="2" y="10" width="20" height="2" />

          <rect x="3" y="12" width="1.5" height="9" />
          <rect x="19.5" y="12" width="1.5" height="9" />
          <rect x="3" y="19.5" width="18" height="1.5" />
          <rect x="4.5" y="12" width="15" height="7.5" opacity="0.22" />
          <rect x="11.25" y="13" width="1.5" height="5" />
          <rect x="9.75" y="15" width="1.5" height="1.5" />
          <rect x="12.75" y="15" width="1.5" height="1.5" />
        </>
      );

    case "frvp":
      return (
        <>
          <rect x="2.5" y="2.5" width="1.5" height="3.5" />
          <rect x="2.5" y="8" width="1.5" height="3.5" />
          <rect x="2.5" y="13.5" width="1.5" height="3.5" />
          <rect x="2.5" y="18.5" width="1.5" height="3" />

          <rect x="20" y="2.5" width="1.5" height="3.5" />
          <rect x="20" y="8" width="1.5" height="3.5" />
          <rect x="20" y="13.5" width="1.5" height="3.5" />
          <rect x="20" y="18.5" width="1.5" height="3" />

          <rect x="5.5" y="4" width="5" height="2" />
          <rect x="5.5" y="7.5" width="9" height="2" />
          <rect x="5.5" y="11" width="13" height="2.5" />
          <rect x="5.5" y="15" width="8" height="2" />
          <rect x="5.5" y="18.5" width="4.5" height="2" />
        </>
      );

    case "avp":
      return (
        <>
          <rect x="3.5" y="2" width="1.5" height="20" />
          <rect x="2" y="10" width="4.5" height="4" />

          <rect x="7.5" y="4" width="6" height="2" />
          <rect x="7.5" y="7.5" width="11" height="2" />
          <rect x="7.5" y="11" width="14" height="2.5" />
          <rect x="7.5" y="15" width="9.5" height="2" />
          <rect x="7.5" y="18.5" width="5" height="2" />
        </>
      );

    case "avwap":
      return (
        <>
          <rect x="2.5" y="16.5" width="4" height="4" />

          <rect x="6.5" y="16.5" width="3" height="2" />
          <rect x="9.5" y="14.5" width="3" height="2" />
          <rect x="12.5" y="12" width="3" height="2" />
          <rect x="15.5" y="9.5" width="3" height="2" />
          <rect x="18.5" y="7" width="3.5" height="2" />

          <rect x="7" y="12" width="2" height="1.5" opacity="0.6" />
          <rect x="11" y="9" width="2" height="1.5" opacity="0.6" />
          <rect x="15" y="6" width="2" height="1.5" opacity="0.6" />
          <rect x="19" y="3.5" width="2" height="1.5" opacity="0.6" />

          <rect x="10.5" y="18.5" width="2" height="1.5" opacity="0.6" />
          <rect x="14.5" y="16" width="2" height="1.5" opacity="0.6" />
          <rect x="18.5" y="13.5" width="2" height="1.5" opacity="0.6" />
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
      viewBox="0 0 24 24"
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
    >
      {renderAsciiGlyph(name)}
    </svg>
  );
};

export const AsciiDrawingToolIcon: React.FC<{
  id: DrawingToolId;
  className?: string;
}> = ({ id, className = "h-4 w-4" }) => {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
    >
      {renderDrawingToolPixels(id)}
    </svg>
  );
};
