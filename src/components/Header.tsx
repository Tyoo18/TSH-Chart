import React, { useEffect, useRef, useState } from "react";
import {
  ALL_INDICATOR_CATALOG,
  getBuiltInIndicatorPresets,
  useTerminalStore,
} from "../store/useTerminalStore";
import type { IndicatorCategory, SnapshotAction, SnapshotMode, Timeframe } from "../types/market";
import { TerminalIcon } from "./AsciiIcons";
import { SymbolSearchModal } from "./SymbolSearchModal";

interface TimeframeOption {
  value: Timeframe;
  shortLabel: string;
  fullLabel: string;
}

interface TimeframeGroup {
  id: "minutes" | "hours" | "days";
  title: string;
  items: TimeframeOption[];
}

const TIMEFRAME_GROUPS: TimeframeGroup[] = [
  {
    id: "minutes",
    title: "MINUTES",
    items: [
      { value: "1m", shortLabel: "1m", fullLabel: "1 minute" },
      { value: "3m", shortLabel: "3m", fullLabel: "3 minutes" },
      { value: "5m", shortLabel: "5m", fullLabel: "5 minutes" },
      { value: "15m", shortLabel: "15m", fullLabel: "15 minutes" },
      { value: "30m", shortLabel: "30m", fullLabel: "30 minutes" },
    ],
  },
  {
    id: "hours",
    title: "HOURS",
    items: [
      { value: "1h", shortLabel: "1h", fullLabel: "1 hour" },
      { value: "2h", shortLabel: "2h", fullLabel: "2 hours" },
      { value: "4h", shortLabel: "4h", fullLabel: "4 hours" },
      { value: "6h", shortLabel: "6h", fullLabel: "6 hours" },
      { value: "8h", shortLabel: "8h", fullLabel: "8 hours" },
      { value: "12h", shortLabel: "12h", fullLabel: "12 hours" },
    ],
  },
  {
    id: "days",
    title: "DAYS",
    items: [
      { value: "1d", shortLabel: "1D", fullLabel: "1 day" },
      { value: "3d", shortLabel: "3D", fullLabel: "3 days" },
      { value: "1w", shortLabel: "1W", fullLabel: "1 week" },
      { value: "1M", shortLabel: "1M", fullLabel: "1 month" },
    ],
  },
];

const ALL_TF_MAP = new Map<Timeframe, TimeframeOption>(
  TIMEFRAME_GROUPS.flatMap((g) => g.items.map((item) => [item.value, item])),
);

const ALL_TF_ORDER: Timeframe[] = TIMEFRAME_GROUPS.flatMap((g) =>
  g.items.map((i) => i.value),
);

export const Header: React.FC = () => {
  const symbol = useTerminalStore((s) => s.symbol);
  const timeframe = useTerminalStore((s) => s.timeframe);
  const favoriteTimeframes = useTerminalStore((s) => s.favoriteTimeframes);
  const connectionStatus = useTerminalStore((s) => s.connectionStatus);
  const showDomPanel = useTerminalStore((s) => s.showDomPanel);
  const showTapePanel = useTerminalStore((s) => s.showTapePanel);
  const indicators = useTerminalStore((s) => s.indicators);
  const theme = useTerminalStore((s) => s.theme);

  const setTimeframe = useTerminalStore((s) => s.setTimeframe);
  const toggleFavoriteTimeframe = useTerminalStore(
    (s) => s.toggleFavoriteTimeframe,
  );
  const toggleDomPanel = useTerminalStore((s) => s.toggleDomPanel);
  const toggleTapePanel = useTerminalStore((s) => s.toggleTapePanel);
  const toggleSettings = useTerminalStore((s) => s.toggleSettings);
  const openIndicatorSettings = useTerminalStore(
    (s) => s.openIndicatorSettings,
  );
  const addIndicator = useTerminalStore((s) => s.addIndicator);
  const removeIndicator = useTerminalStore((s) => s.removeIndicator);
  const toggleIndicatorVisibility = useTerminalStore(
    (s) => s.toggleIndicatorVisibility,
  );

  const indicatorPresets = useTerminalStore((s) => s.indicatorPresets);
  const saveIndicatorPreset = useTerminalStore((s) => s.saveIndicatorPreset);
  const applyIndicatorPreset = useTerminalStore((s) => s.applyIndicatorPreset);
  const deleteIndicatorPreset = useTerminalStore(
    (s) => s.deleteIndicatorPreset,
  );
  const requestChartSnapshot = useTerminalStore((s) => s.requestChartSnapshot);

  const [symbolModalOpen, setSymbolModalOpen] = useState(false);
  const [tfDropdownOpen, setTfDropdownOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});
  const [indDropdownOpen, setIndDropdownOpen] = useState(false);
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [indCategory, setIndCategory] = useState<"all" | IndicatorCategory>(
    "all",
  );
  const [indSearch, setIndSearch] = useState("");
  const [chartAreaExpanded, setChartAreaExpanded] = useState(true);

  const [presetInputOpen, setPresetInputOpen] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [appliedPresetId, setAppliedPresetId] = useState<string | null>(null);

  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const [snapshotMenuOpen, setSnapshotMenuOpen] = useState(false);

  const canFullscreen =
    typeof document !== "undefined" &&
    Boolean(
      document.fullscreenEnabled ||
      (document as Document & { webkitFullscreenEnabled?: boolean })
        .webkitFullscreenEnabled ||
      document.documentElement?.requestFullscreen,
    );

  React.useEffect(() => {
    const syncFullscreen = () => {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      setIsFullscreen(
        Boolean(document.fullscreenElement || doc.webkitFullscreenElement),
      );
    };

    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
    };
  }, []);

  const toggleFullscreen = React.useCallback(() => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    if (document.fullscreenElement || doc.webkitFullscreenElement) {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      } else if (doc.webkitExitFullscreen) {
        doc.webkitExitFullscreen();
      }
    } else if (rootEl.requestFullscreen) {
      rootEl.requestFullscreen().catch(() => {});
    } else if (rootEl.webkitRequestFullscreen) {
      rootEl.webkitRequestFullscreen();
    }
  }, []);

  const tfDropdownRef = useRef<HTMLDivElement | null>(null);
  const indDropdownRef = useRef<HTMLDivElement | null>(null);
  const indSearchInputRef = useRef<HTMLInputElement | null>(null);
  const snapshotMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;
      if (!isTyping && e.key === "/") {
        e.preventDefault();
        setSymbolModalOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!indDropdownOpen && !tfDropdownOpen && !snapshotMenuOpen) {
      setShowAddPicker(false);
      setIndSearch("");
      return;
    }

    const handleOutside = (e: MouseEvent) => {
      const node = e.target as Node;
      if (indDropdownRef.current && !indDropdownRef.current.contains(node)) {
        setIndDropdownOpen(false);
      }
      if (tfDropdownRef.current && !tfDropdownRef.current.contains(node)) {
        setTfDropdownOpen(false);
      }
      if (snapshotMenuRef.current && !snapshotMenuRef.current.contains(node)) {
        setSnapshotMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [indDropdownOpen, tfDropdownOpen, snapshotMenuOpen]);

  const triggerSnapshot = (mode: SnapshotMode, action: SnapshotAction) => {
    setSnapshotMenuOpen(false);
    requestChartSnapshot(mode, action);
  };

  useEffect(() => {
    if (showAddPicker) {
      window.setTimeout(() => {
        indSearchInputRef.current?.focus();
      }, 20);
    }
  }, [showAddPicker]);

  const barTimeframes = ALL_TF_ORDER.filter(
    (tf) => favoriteTimeframes.includes(tf) || tf === timeframe,
  );

  const filteredCatalog = ALL_INDICATOR_CATALOG.filter((item) => {
    if (indCategory !== "all" && item.category !== indCategory) return false;
    const q = indSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q)
    );
  });

  const statusConfig = {
    connected: {
      dot: "bg-emerald-500",
      label: "LIVE",
    },
    connecting: {
      dot: "bg-amber-500 animate-pulse",
      label: "SYNC",
    },
    disconnected: {
      dot: "bg-rose-500",
      label: "OFFLINE",
    },
  }[connectionStatus];

  return (
    <>
      <header
        data-tsh-header
        style={{
          backgroundColor: theme.uiSurface,
          borderColor: theme.uiBorder,
          color: theme.uiTextPrimary,
        }}
        className="flex h-9 shrink-0 items-center justify-between border-b text-xs whitespace-nowrap select-none"
      >
        {/* Kiri: Brand, Symbol Search, Timeframe Bar & Indicators (Borderless Hairline Cells) */}
        <div className="flex h-full min-w-0 items-center">
          <div
            className="hidden h-full shrink-0 items-center gap-2 border-r px-3 sm:flex"
            style={{ borderColor: theme.uiBorder }}
          >
            <TerminalIcon name="activity" className="h-3.5 w-3.5" />
            <span
              className="font-semibold tracking-tight whitespace-nowrap"
              style={{ color: theme.uiTextPrimary }}
            >
              TSH-Chart
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSymbolModalOpen(true)}
            title="Search Crypto USDT Pair (Shortcut: /)"
            className="flex h-full shrink-0 cursor-pointer items-center gap-1.5 border-r px-2 font-mono text-[11px] font-semibold transition-colors hover:bg-zinc-500/10 sm:gap-2 sm:px-3 sm:text-xs"
            style={{
              borderColor: theme.uiBorder,
              color: theme.uiTextPrimary,
            }}
          >
            <span style={{ color: theme.uiTextMuted }}>
              <TerminalIcon name="search" className="h-3.5 w-3.5" />
            </span>
            <span>{symbol}.P</span>
          </button>

          {/* Timeframe Bar + Dropdown */}
          <div
            ref={tfDropdownRef}
            onMouseDown={(e) => e.stopPropagation()}
            className="relative flex h-full shrink-0 items-center gap-0.5 border-r px-1.5 md:px-2"
            style={{ borderColor: theme.uiBorder }}
          >
            {/* Mobile: tampilkan timeframe aktif saja */}
            <button
              type="button"
              onClick={() => setTfDropdownOpen((v) => !v)}
              className="cursor-pointer rounded-xs px-1.5 py-1 font-mono text-[11px] font-semibold transition-colors hover:bg-zinc-500/10 md:hidden"
              style={{
                backgroundColor: theme.uiSubtle,
                color: theme.uiTextPrimary,
              }}
            >
              {ALL_TF_MAP.get(timeframe)?.shortLabel ?? timeframe}
            </button>

            {/* Desktop: tampilkan seluruh barTimeframes */}
            <div className="hidden items-center gap-0.5 md:flex">
              {barTimeframes.map((tf) => {
                const active = timeframe === tf;
                const meta = ALL_TF_MAP.get(tf);
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTimeframe(tf)}
                    className="cursor-pointer rounded-xs px-2 py-1 font-mono text-[11px] transition-colors hover:bg-zinc-500/10"
                    style={{
                      backgroundColor: active ? theme.uiSubtle : "transparent",
                      color: active
                        ? theme.uiTextPrimary
                        : theme.uiTextSecondary,
                      fontWeight: active ? 600 : 400,
                    }}
                  >
                    {meta?.shortLabel ?? tf}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setTfDropdownOpen((v) => !v)}
              title="Select interval"
              className="ml-0.5 flex h-6 w-5 cursor-pointer items-center justify-center rounded-xs transition-colors hover:bg-zinc-500/10 md:w-6"
              style={{
                backgroundColor: tfDropdownOpen
                  ? theme.uiSubtle
                  : "transparent",
                color: tfDropdownOpen ? theme.uiTextPrimary : theme.uiTextMuted,
              }}
            >
              <TerminalIcon name="chevron-down" className="h-3.5 w-3.5" />
            </button>

            {tfDropdownOpen && (
              <div
                className="fixed top-10 left-2 z-50 max-h-[75dvh] w-52 overflow-y-auto rounded-md border py-1.5 shadow-xl md:absolute md:top-full md:left-0 md:mt-1"
                style={{
                  backgroundColor: theme.uiSurface,
                  borderColor: theme.uiBorder,
                  color: theme.uiTextPrimary,
                }}
              >
                {TIMEFRAME_GROUPS.map((group, gIdx) => {
                  const isCollapsed = !!collapsedGroups[group.id];
                  return (
                    <div
                      key={group.id}
                      className={gIdx > 0 ? "mt-1 border-t pt-1" : ""}
                      style={{ borderColor: theme.uiBorder }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedGroups((prev) => ({
                            ...prev,
                            [group.id]: !prev[group.id],
                          }))
                        }
                        className="flex w-full cursor-pointer items-center justify-between px-3 py-1 text-[10px] font-semibold tracking-wider transition-colors hover:bg-zinc-500/10"
                        style={{ color: theme.uiTextMuted }}
                      >
                        <span>{group.title}</span>
                        <TerminalIcon
                          name={isCollapsed ? "chevron-right" : "chevron-down"}
                          className="h-3 w-3"
                        />
                      </button>

                      {!isCollapsed && (
                        <div className="mt-0.5 space-y-0.5 px-1.5">
                          {group.items.map((item) => {
                            const isActive = timeframe === item.value;
                            const isFav = favoriteTimeframes.includes(
                              item.value,
                            );

                            return (
                              <div
                                key={item.value}
                                onClick={() => {
                                  setTimeframe(item.value);
                                  setTfDropdownOpen(false);
                                }}
                                className="group flex cursor-pointer items-center justify-between rounded-xs px-2.5 py-1.5 text-xs transition-colors hover:bg-zinc-500/10"
                                style={{
                                  backgroundColor: isActive
                                    ? theme.uiSubtle
                                    : "transparent",
                                  color: isActive
                                    ? theme.uiTextPrimary
                                    : theme.uiTextSecondary,
                                  fontWeight: isActive ? 600 : 400,
                                }}
                              >
                                <span>{item.fullLabel}</span>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleFavoriteTimeframe(item.value);
                                  }}
                                  title={
                                    isFav
                                      ? "Remove from favorites"
                                      : "Add to favorites"
                                  }
                                  className={`cursor-pointer rounded-xs p-0.5 transition-opacity ${
                                    isFav
                                      ? "opacity-100"
                                      : "opacity-0 group-hover:opacity-100"
                                  }`}
                                  style={{
                                    color: isFav
                                      ? theme.uiTextPrimary
                                      : theme.uiTextMuted,
                                  }}
                                >
                                  <TerminalIcon
                                    name="star"
                                    className="h-3.5 w-3.5"
                                  />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* INDICATORS DROPDOWN & SEARCH */}
          <div
            ref={indDropdownRef}
            onMouseDown={(e) => e.stopPropagation()}
            className="relative h-full shrink-0"
          >
            <button
              type="button"
              onClick={() => setIndDropdownOpen((v) => !v)}
              title="Indicators & Templates"
              className="flex h-full cursor-pointer items-center gap-1.5 border-r px-2 text-[11px] font-medium transition-colors hover:bg-zinc-500/10 sm:px-3"
              style={{
                borderColor: theme.uiBorder,
                backgroundColor: indDropdownOpen
                  ? theme.uiSubtle
                  : "transparent",
                color: indDropdownOpen
                  ? theme.uiTextPrimary
                  : theme.uiTextSecondary,
              }}
            >
              <TerminalIcon name="bar-chart" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Indicators</span>
              <span
                className="rounded-xs px-1 font-mono text-[10px]"
                style={{
                  backgroundColor: theme.uiElevated,
                  color: theme.uiTextPrimary,
                }}
              >
                {indicators.length}
              </span>
            </button>

            {indDropdownOpen && (
              <div
                className={`fixed inset-x-2 top-10 z-50 max-h-[80dvh] overflow-y-auto rounded-md border p-3 shadow-xl transition-all md:absolute md:inset-x-auto md:top-full md:left-0 md:mt-1 ${
                  showAddPicker ? "md:w-96" : "md:w-76"
                }`}
                style={{
                  backgroundColor: theme.uiSurface,
                  borderColor: theme.uiBorder,
                  color: theme.uiTextPrimary,
                }}
              >
                {/* Top Header */}
                <div className="mb-2.5 flex items-center justify-between">
                  <span
                    className="text-xs font-semibold tracking-tight"
                    style={{ color: theme.uiTextPrimary }}
                  >
                    Indicators
                  </span>
                  {showAddPicker && (
                    <button
                      type="button"
                      onClick={() => setShowAddPicker(false)}
                      className="cursor-pointer rounded-xs p-1 transition-colors hover:bg-zinc-500/10"
                      style={{ color: theme.uiTextSecondary }}
                    >
                      <TerminalIcon name="x" className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Templates */}
                {!showAddPicker && (
                  <div
                    className="mb-2.5 rounded-xs border p-2"
                    style={{
                      backgroundColor: theme.uiElevated,
                      borderColor: theme.uiBorder,
                    }}
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span
                        className="flex items-center gap-1 text-[10px] font-semibold tracking-wider uppercase"
                        style={{ color: theme.uiTextMuted }}
                      >
                        <TerminalIcon name="bookmark" className="h-3 w-3" />
                        Templates
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPresetInputOpen((v) => !v);
                          setPresetName("");
                        }}
                        className="flex cursor-pointer items-center gap-0.5 rounded-xs px-1.5 py-0.5 text-[10px] font-medium transition-colors hover:bg-zinc-500/10"
                        style={{ color: theme.uiTextSecondary }}
                      >
                        <TerminalIcon name="plus" className="h-3 w-3" />
                        Save Current
                      </button>
                    </div>

                    {presetInputOpen && (
                      <div className="mb-2 flex items-center gap-1">
                        <input
                          type="text"
                          value={presetName}
                          onChange={(e) => setPresetName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && presetName.trim()) {
                              const saved = saveIndicatorPreset(presetName);
                              setPresetInputOpen(false);
                              setPresetName("");
                              setAppliedPresetId(saved.id);
                              window.setTimeout(
                                () => setAppliedPresetId(null),
                                1200,
                              );
                            } else if (e.key === "Escape") {
                              setPresetInputOpen(false);
                            }
                          }}
                          placeholder="Preset name (e.g. Scalp 1m)"
                          autoFocus
                          className="min-w-0 flex-1 rounded-xs border px-2 py-1 text-[11px] outline-none"
                          style={{
                            backgroundColor: theme.uiSurface,
                            borderColor: theme.uiBorder,
                            color: theme.uiTextPrimary,
                          }}
                        />
                        <button
                          type="button"
                          disabled={!presetName.trim()}
                          onClick={() => {
                            if (!presetName.trim()) return;
                            const saved = saveIndicatorPreset(presetName);
                            setPresetInputOpen(false);
                            setPresetName("");
                            setAppliedPresetId(saved.id);
                            window.setTimeout(
                              () => setAppliedPresetId(null),
                              1200,
                            );
                          }}
                          className="cursor-pointer rounded-xs px-2 py-1 text-[11px] font-semibold disabled:opacity-40"
                          style={{
                            backgroundColor: theme.uiAccent,
                            color: theme.uiAccentForeground,
                          }}
                        >
                          Save
                        </button>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1">
                      {[
                        ...getBuiltInIndicatorPresets(symbol),
                        ...indicatorPresets,
                      ].map((preset) => {
                        const justApplied = appliedPresetId === preset.id;
                        return (
                          <div
                            key={preset.id}
                            className="group flex items-center rounded-xs border text-[10px] transition-colors"
                            style={{
                              backgroundColor: theme.uiSurface,
                              borderColor: justApplied
                                ? theme.uiAccent
                                : theme.uiBorder,
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                applyIndicatorPreset(preset.id);
                                setAppliedPresetId(preset.id);
                                window.setTimeout(
                                  () => setAppliedPresetId(null),
                                  1200,
                                );
                              }}
                              className="flex cursor-pointer items-center gap-1 px-2 py-0.5 transition-colors hover:bg-zinc-500/10"
                              style={{ color: theme.uiTextPrimary }}
                            >
                              {justApplied && (
                                <TerminalIcon
                                  name="check"
                                  className="h-2.5 w-2.5"
                                />
                              )}
                              <span>{preset.name}</span>
                            </button>
                            {!preset.builtIn && (
                              <button
                                type="button"
                                onClick={() => deleteIndicatorPreset(preset.id)}
                                title="Delete preset"
                                className="cursor-pointer pr-1.5 hover:text-rose-400"
                                style={{ color: theme.uiTextMuted }}
                              >
                                <TerminalIcon
                                  name="x"
                                  className="h-2.5 w-2.5"
                                />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Chart Area 1 Collapsible Header */}
                <button
                  type="button"
                  onClick={() => setChartAreaExpanded((v) => !v)}
                  className="mb-2 flex cursor-pointer items-center gap-1.5 rounded-xs border px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-zinc-500/10"
                  style={{
                    backgroundColor: theme.uiElevated,
                    borderColor: theme.uiBorder,
                    color: theme.uiTextPrimary,
                  }}
                >
                  <TerminalIcon
                    name={chartAreaExpanded ? "chevron-up" : "chevron-down"}
                    className="h-3 w-3"
                  />
                  <span>Chart Area 1</span>
                </button>

                {/* Active Indicator Instances */}
                {chartAreaExpanded && (
                  <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
                    {indicators.length === 0 ? (
                      <div
                        className="rounded-xs border border-dashed py-4 text-center text-[11px]"
                        style={{
                          borderColor: theme.uiBorder,
                          color: theme.uiTextMuted,
                        }}
                      >
                        No active indicators
                      </div>
                    ) : (
                      indicators.map((ind) => (
                        <div
                          key={ind.instanceId}
                          className="flex items-center justify-between rounded-xs px-2 py-1.5 transition-colors hover:bg-zinc-500/10"
                          style={{ backgroundColor: theme.uiElevated }}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => removeIndicator(ind.instanceId)}
                              title="Remove indicator"
                              className="cursor-pointer transition-colors hover:text-rose-400"
                              style={{ color: theme.uiTextMuted }}
                            >
                              <TerminalIcon
                                name="trash"
                                className="h-3.5 w-3.5"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIndDropdownOpen(false);
                                openIndicatorSettings(ind.instanceId);
                              }}
                              className={`cursor-pointer truncate text-left text-[11px] font-medium hover:underline ${
                                ind.visible ? "" : "line-through opacity-50"
                              }`}
                              style={{ color: theme.uiTextPrimary }}
                            >
                              {ind.name}
                            </button>
                          </div>

                          <div className="flex items-center gap-1 pl-2">
                            <button
                              type="button"
                              onClick={() => {
                                setIndDropdownOpen(false);
                                openIndicatorSettings(ind.instanceId);
                              }}
                              title={`${ind.name} settings`}
                              className="cursor-pointer rounded-xs p-1 transition-colors hover:bg-zinc-500/10"
                              style={{ color: theme.uiTextSecondary }}
                            >
                              <TerminalIcon
                                name="settings"
                                className="h-3.5 w-3.5"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                toggleIndicatorVisibility(ind.instanceId)
                              }
                              title={ind.visible ? "Hide" : "Show"}
                              className="cursor-pointer rounded-xs p-1 transition-colors hover:bg-zinc-500/10"
                              style={{
                                color: ind.visible
                                  ? theme.uiTextPrimary
                                  : theme.uiTextMuted,
                              }}
                            >
                              <TerminalIcon
                                name={ind.visible ? "eye" : "eye-off"}
                                className="h-3.5 w-3.5"
                              />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* Bottom Section: Add Indicator Button OR Searchable Catalog */}
                <div
                  className="mt-2.5 border-t pt-2.5"
                  style={{ borderColor: theme.uiBorder }}
                >
                  {!showAddPicker ? (
                    <button
                      type="button"
                      onClick={() => setShowAddPicker(true)}
                      className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xs py-1.5 text-[11px] font-semibold transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: theme.uiAccent,
                        color: theme.uiAccentForeground,
                      }}
                    >
                      <span>Add indicator</span>
                      <TerminalIcon name="plus" className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <div className="space-y-2">
                      {/* Category Filter Tabs */}
                      <div
                        className="grid grid-cols-3 rounded-xs border p-0.5 text-[11px]"
                        style={{
                          backgroundColor: theme.uiElevated,
                          borderColor: theme.uiBorder,
                        }}
                      >
                        {(
                          [
                            { id: "all", label: "All" },
                            { id: "orderflow", label: "Orderflow" },
                            { id: "volumes", label: "Volumes" },
                          ] as const
                        ).map((tab) => {
                          const active = indCategory === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setIndCategory(tab.id)}
                              className="cursor-pointer rounded-xs py-1 font-medium transition-colors"
                              style={{
                                backgroundColor: active
                                  ? theme.uiSubtle
                                  : "transparent",
                                color: active
                                  ? theme.uiTextPrimary
                                  : theme.uiTextSecondary,
                              }}
                            >
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Search Input */}
                      <div
                        className="flex items-center gap-2 rounded-xs border px-2.5 py-1.5"
                        style={{
                          backgroundColor: theme.uiElevated,
                          borderColor: theme.uiBorder,
                        }}
                      >
                        <input
                          ref={indSearchInputRef}
                          type="text"
                          value={indSearch}
                          onChange={(e) => setIndSearch(e.target.value)}
                          placeholder="Search indicator"
                          className="w-full bg-transparent text-xs outline-none"
                          style={{ color: theme.uiTextPrimary }}
                        />
                        {indSearch ? (
                          <button
                            type="button"
                            onClick={() => setIndSearch("")}
                            className="cursor-pointer"
                            style={{ color: theme.uiTextSecondary }}
                          >
                            <TerminalIcon name="x" className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <span style={{ color: theme.uiTextMuted }}>
                            <TerminalIcon
                              name="search"
                              className="h-3.5 w-3.5"
                            />
                          </span>
                        )}
                      </div>

                      {/* Catalog List */}
                      <div className="max-h-52 space-y-1 overflow-y-auto pr-0.5">
                        {filteredCatalog.length === 0 ? (
                          <div
                            className="py-4 text-center text-[11px]"
                            style={{ color: theme.uiTextMuted }}
                          >
                            No matching indicators
                          </div>
                        ) : (
                          filteredCatalog.map((item) => {
                            const activeCount = indicators.filter(
                              (i) => i.id === item.id,
                            ).length;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  addIndicator(item.id);
                                  setShowAddPicker(false);
                                }}
                                className="flex w-full cursor-pointer items-center justify-between rounded-xs border px-2.5 py-2 text-left transition-colors hover:bg-zinc-500/10"
                                style={{
                                  backgroundColor: theme.uiElevated,
                                  borderColor: theme.uiBorder,
                                }}
                              >
                                <div className="min-w-0 pr-2">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className="text-[11px] font-semibold"
                                      style={{ color: theme.uiTextPrimary }}
                                    >
                                      {item.name}
                                    </span>
                                    {activeCount > 0 && (
                                      <span
                                        className="rounded-xs px-1.5 py-0.2 font-mono text-[9px]"
                                        style={{
                                          backgroundColor: theme.uiSubtle,
                                          color: theme.uiTextSecondary,
                                        }}
                                      >
                                        {activeCount} active
                                      </span>
                                    )}
                                  </div>
                                  <p
                                    className="mt-0.5 truncate text-[10px]"
                                    style={{ color: theme.uiTextSecondary }}
                                  >
                                    {item.description}
                                  </p>
                                </div>
                                <span style={{ color: theme.uiTextMuted }}>
                                  <TerminalIcon
                                    name="plus"
                                    className="h-3.5 w-3.5 shrink-0"
                                  />
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Kanan: Status, Snapshot, Fullscreen, Settings & Toggle DOM/T&S */}
        <div className="flex h-full shrink-0 items-center">
          <div
            title={`Connection: ${statusConfig.label}`}
            className="flex h-full items-center gap-1.5 border-l px-2 font-mono text-[10px] sm:px-3"
            style={{
              borderColor: theme.uiBorder,
              color: theme.uiTextSecondary,
            }}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusConfig.dot}`} />
            <span className="hidden md:inline">{statusConfig.label}</span>
          </div>

          <div
            ref={snapshotMenuRef}
            onMouseDown={(e) => e.stopPropagation()}
            className="relative h-full"
          >
            <button
              type="button"
              onClick={() => setSnapshotMenuOpen((v) => !v)}
              title="Take Snapshot (Chart / Workspace)"
              className="flex h-full w-7 cursor-pointer items-center justify-center border-l transition-colors hover:bg-zinc-500/10 sm:w-9"
              style={{
                borderColor: theme.uiBorder,
                backgroundColor: snapshotMenuOpen ? theme.uiSubtle : "transparent",
                color: snapshotMenuOpen
                  ? theme.uiTextPrimary
                  : theme.uiTextSecondary,
              }}
            >
              <TerminalIcon name="camera" className="h-3.5 w-3.5" />
            </button>

            {snapshotMenuOpen && (
              <div
                className="fixed top-9 right-2 z-50 mt-1 w-60 rounded-md border p-2 shadow-xl md:absolute md:top-full md:right-0"
                style={{
                  backgroundColor: theme.uiSurface,
                  borderColor: theme.uiBorder,
                  color: theme.uiTextPrimary,
                }}
              >
                <div
                  className="mb-1.5 px-1 text-[10px] font-semibold tracking-wider uppercase"
                  style={{ color: theme.uiTextMuted }}
                >
                  Snapshot
                </div>

                {(
                  [
                    {
                      mode: "chart_only" as SnapshotMode,
                      title: "Chart Only",
                      desc: "Canvas, alerts & stamp",
                    },
                    {
                      mode: "full_workspace" as SnapshotMode,
                      title: "Full Workspace",
                      desc: "Header, chart, DOM & T&S",
                    },
                  ] as const
                ).map((item, idx) => (
                  <div
                    key={item.mode}
                    className={`rounded-xs border p-2 ${idx > 0 ? "mt-1.5" : ""}`}
                    style={{
                      backgroundColor: theme.uiElevated,
                      borderColor: theme.uiBorder,
                    }}
                  >
                    <div className="mb-1.5 flex items-baseline justify-between gap-2">
                      <span
                        className="text-[11px] font-semibold"
                        style={{ color: theme.uiTextPrimary }}
                      >
                        {item.title}
                      </span>
                      <span
                        className="text-[9px]"
                        style={{ color: theme.uiTextMuted }}
                      >
                        {item.desc}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => triggerSnapshot(item.mode, "download")}
                        className="flex cursor-pointer items-center justify-center gap-1 rounded-xs border px-2 py-1 text-[10px] font-medium transition-colors hover:bg-zinc-500/10"
                        style={{
                          backgroundColor: theme.uiSurface,
                          borderColor: theme.uiBorder,
                          color: theme.uiTextPrimary,
                        }}
                      >
                        <TerminalIcon name="camera" className="h-3 w-3" />
                        <span>Save .png</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerSnapshot(item.mode, "clipboard")}
                        className="flex cursor-pointer items-center justify-center gap-1 rounded-xs border px-2 py-1 text-[10px] font-medium transition-colors hover:bg-zinc-500/10"
                        style={{
                          backgroundColor: theme.uiSurface,
                          borderColor: theme.uiBorder,
                          color: theme.uiTextPrimary,
                        }}
                      >
                        <TerminalIcon name="copy" className="h-3 w-3" />
                        <span>Copy</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {canFullscreen && (
            <button
              type="button"
              onClick={toggleFullscreen}
              title={
                isFullscreen ? "Exit Fullscreen (Esc)" : "Enter Fullscreen"
              }
              className="flex h-full w-7 cursor-pointer items-center justify-center border-l transition-colors hover:bg-zinc-500/10 sm:w-9"
              style={{
                borderColor: theme.uiBorder,
                backgroundColor: isFullscreen ? theme.uiSubtle : "transparent",
                color: isFullscreen
                  ? theme.uiTextPrimary
                  : theme.uiTextSecondary,
              }}
            >
              <TerminalIcon
                name={isFullscreen ? "minimize" : "maximize"}
                className="h-3.5 w-3.5"
              />
            </button>
          )}

          <button
            type="button"
            onClick={toggleSettings}
            title="Chart Appearance Settings"
            className="flex h-full w-7 cursor-pointer items-center justify-center border-l transition-colors hover:bg-zinc-500/10 sm:w-9"
            style={{
              borderColor: theme.uiBorder,
              color: theme.uiTextSecondary,
            }}
          >
            <TerminalIcon name="settings" className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={toggleDomPanel}
            title={
              showDomPanel ? "Hide Order Book (DOM)" : "Show Order Book (DOM)"
            }
            className="flex h-full cursor-pointer items-center gap-1.5 border-l px-2 font-mono text-[10px] font-semibold tracking-wide transition-colors hover:bg-zinc-500/10 sm:px-3"
            style={{
              borderColor: theme.uiBorder,
              backgroundColor: showDomPanel ? theme.uiSubtle : "transparent",
              color: showDomPanel ? theme.uiTextPrimary : theme.uiTextMuted,
            }}
          >
            <span
              className="hidden h-1.5 w-1.5 rounded-full sm:inline-block"
              style={{
                backgroundColor: showDomPanel
                  ? theme.uiTextPrimary
                  : theme.uiBorderStrong,
              }}
            />
            DOM
          </button>

          <button
            type="button"
            onClick={toggleTapePanel}
            title={
              showTapePanel
                ? "Hide Time & Sales (T&S)"
                : "Show Time & Sales (T&S)"
            }
            className="flex h-full cursor-pointer items-center gap-1.5 border-l px-2 font-mono text-[10px] font-semibold tracking-wide transition-colors hover:bg-zinc-500/10 sm:px-3"
            style={{
              borderColor: theme.uiBorder,
              backgroundColor: showTapePanel ? theme.uiSubtle : "transparent",
              color: showTapePanel ? theme.uiTextPrimary : theme.uiTextMuted,
            }}
          >
            <span
              className="hidden h-1.5 w-1.5 rounded-full sm:inline-block"
              style={{
                backgroundColor: showTapePanel
                  ? theme.uiTextPrimary
                  : theme.uiBorderStrong,
              }}
            />
            T&S
          </button>
        </div>
      </header>

      <SymbolSearchModal
        open={symbolModalOpen}
        onClose={() => setSymbolModalOpen(false)}
      />
    </>
  );
};
