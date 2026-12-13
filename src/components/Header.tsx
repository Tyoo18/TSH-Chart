import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  BarChart2,
  Bookmark,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Eye,
  EyeOff,
  Plus,
  Search,
  Settings,
  Star,
  Trash2,
  X,
} from "lucide-react";
import {
  ALL_INDICATOR_CATALOG,
  getBuiltInIndicatorPresets,
  useTerminalStore,
} from "../store/useTerminalStore";
import type { IndicatorCategory, Timeframe } from "../types/market";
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

  const tfDropdownRef = useRef<HTMLDivElement | null>(null);
  const indDropdownRef = useRef<HTMLDivElement | null>(null);
  const indSearchInputRef = useRef<HTMLInputElement | null>(null);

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
    if (!indDropdownOpen && !tfDropdownOpen) {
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
    };

    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [indDropdownOpen, tfDropdownOpen]);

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
      dot: "bg-emerald-400",
      text: "text-emerald-400",
      label: "LIVE",
    },
    connecting: {
      dot: "bg-amber-400 animate-pulse",
      text: "text-amber-400",
      label: "SYNC",
    },
    disconnected: {
      dot: "bg-rose-500",
      text: "text-rose-400",
      label: "OFFLINE",
    },
  }[connectionStatus];

  return (
    <>
      <header
        style={{
          backgroundColor: theme.uiSurface,
          borderColor: theme.uiBorder,
        }}
        className="flex h-10 shrink-0 items-center justify-between border-b px-2.5 text-xs select-none"
      >
        {/* Kiri: Brand, Symbol Search Trigger, Timeframe Bar & Indicators */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 pr-1">
            <div
              className="flex h-6 w-6 items-center justify-center rounded border"
              style={{
                backgroundColor: theme.uiElevated,
                borderColor: theme.uiBorder,
                color: theme.uiAccent,
              }}
            >
              <Activity className="h-3.5 w-3.5" />
            </div>
            <span className="font-semibold tracking-tight text-zinc-100">
              TSH-Chart
            </span>
          </div>

          <div
            className="h-4 w-px"
            style={{ backgroundColor: theme.uiBorder }}
          />

          <button
            type="button"
            onClick={() => setSymbolModalOpen(true)}
            title="Search Crypto USDT Pair (Shortcut: /)"
            className="flex items-center gap-2 rounded border px-2.5 py-1 font-mono text-xs font-bold text-zinc-100 transition-colors hover:border-white/25 hover:bg-white/5"
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
            }}
          >
            <Search className="h-3.5 w-3.5 text-zinc-400" />
            <span>{symbol}.P</span>
          </button>

          <div
            className="h-4 w-px"
            style={{ backgroundColor: theme.uiBorder }}
          />

          {/* Timeframe Bar + Dropdown */}
          <div
            ref={tfDropdownRef}
            onMouseDown={(e) => e.stopPropagation()}
            className="relative flex items-center gap-0.5"
          >
            {barTimeframes.map((tf) => {
              const active = timeframe === tf;
              const meta = ALL_TF_MAP.get(tf);
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`rounded px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                    active
                      ? "text-white"
                      : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                  }`}
                  style={
                    active ? { backgroundColor: theme.uiAccent } : undefined
                  }
                >
                  {meta?.shortLabel ?? tf}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setTfDropdownOpen((v) => !v)}
              title="Select interval"
              className={`ml-0.5 flex h-6 w-6 items-center justify-center rounded transition-colors ${
                tfDropdownOpen
                  ? "bg-white/10 text-zinc-100"
                  : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
              }`}
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>

            {tfDropdownOpen && (
              <div
                className="absolute top-full left-0 z-50 mt-1.5 max-h-[75vh] w-52 overflow-y-auto rounded-lg border py-1.5 shadow-2xl"
                style={{
                  backgroundColor: theme.uiSurface,
                  borderColor: theme.uiBorder,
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
                        className="flex w-full items-center justify-between px-3 py-1 text-[10px] font-semibold tracking-wider text-zinc-400 hover:text-zinc-200"
                      >
                        <span>{group.title}</span>
                        {isCollapsed ? (
                          <ChevronRight className="h-3 w-3" />
                        ) : (
                          <ChevronDown className="h-3 w-3" />
                        )}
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
                                className={`group flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition-colors ${
                                  isActive
                                    ? "bg-zinc-100 font-semibold text-zinc-950"
                                    : "text-zinc-200 hover:bg-white/[0.07]"
                                }`}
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
                                  className={`rounded p-0.5 transition-opacity ${
                                    isFav
                                      ? "opacity-100"
                                      : "opacity-0 group-hover:opacity-100"
                                  }`}
                                >
                                  <Star
                                    className={`h-3.5 w-3.5 ${
                                      isFav
                                        ? isActive
                                          ? "fill-zinc-950 text-zinc-950"
                                          : "fill-amber-400 text-amber-400"
                                        : isActive
                                          ? "text-zinc-700"
                                          : "text-zinc-400"
                                    }`}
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

          <div
            className="h-4 w-px"
            style={{ backgroundColor: theme.uiBorder }}
          />

          {/* DEEPCHARTS-STYLE INDICATORS DROPDOWN & SEARCH */}
          <div
            ref={indDropdownRef}
            onMouseDown={(e) => e.stopPropagation()}
            className="relative"
          >
            <button
              type="button"
              onClick={() => setIndDropdownOpen((v) => !v)}
              className="flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:border-white/25 hover:bg-white/5"
              style={{
                backgroundColor: indDropdownOpen
                  ? theme.uiElevated
                  : "transparent",
                borderColor: indDropdownOpen ? theme.uiAccent : theme.uiBorder,
              }}
            >
              <BarChart2 className="h-3.5 w-3.5 text-zinc-400" />
              <span>Indicators</span>
              <span
                className="rounded px-1 font-mono text-[10px] text-zinc-300"
                style={{ backgroundColor: theme.uiElevated }}
              >
                {indicators.length}
              </span>
            </button>

            {indDropdownOpen && (
              <div
                className={`absolute top-full left-0 z-50 mt-1.5 rounded-lg border p-3 shadow-2xl transition-all ${
                  showAddPicker ? "w-96" : "w-76"
                }`}
                style={{
                  backgroundColor: theme.uiSurface,
                  borderColor: theme.uiBorder,
                }}
              >
                {/* Top Header */}
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-sm font-semibold text-zinc-100">
                    Indicators
                  </span>
                  {showAddPicker && (
                    <button
                      type="button"
                      onClick={() => setShowAddPicker(false)}
                      className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Templates */}
                {!showAddPicker && (
                  <div
                    className="mb-2.5 rounded border p-2"
                    style={{
                      backgroundColor: theme.uiElevated,
                      borderColor: theme.uiBorder,
                    }}
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="flex items-center gap-1 text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                        <Bookmark className="h-3 w-3" />
                        Templates
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPresetInputOpen((v) => !v);
                          setPresetName("");
                        }}
                        className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
                      >
                        <Plus className="h-3 w-3" />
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
                          className="min-w-0 flex-1 rounded border px-2 py-1 text-[11px] text-zinc-100 outline-none focus:border-zinc-500"
                          style={{
                            backgroundColor: theme.uiSurface,
                            borderColor: theme.uiBorder,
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
                          className="rounded px-2 py-1 text-[11px] font-medium text-white disabled:opacity-40"
                          style={{ backgroundColor: theme.uiAccent }}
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
                            className="group flex items-center rounded border text-[10px] transition-colors hover:border-zinc-500"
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
                              className="flex items-center gap-1 px-2 py-0.5 text-zinc-200 hover:text-white"
                            >
                              {justApplied && (
                                <Check className="h-2.5 w-2.5 text-emerald-400" />
                              )}
                              <span>{preset.name}</span>
                            </button>
                            {!preset.builtIn && (
                              <button
                                type="button"
                                onClick={() => deleteIndicatorPreset(preset.id)}
                                title="Delete preset"
                                className="pr-1.5 text-zinc-500 hover:text-rose-400"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Chart Area 1 Collapsible Pill */}
                <button
                  type="button"
                  onClick={() => setChartAreaExpanded((v) => !v)}
                  className="mb-2 flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/5"
                  style={{
                    backgroundColor: theme.uiElevated,
                    borderColor: theme.uiBorder,
                  }}
                >
                  {chartAreaExpanded ? (
                    <ChevronUp className="h-3 w-3 text-zinc-400" />
                  ) : (
                    <ChevronDown className="h-3 w-3 text-zinc-400" />
                  )}
                  <span>Chart Area 1</span>
                </button>

                {/* Active Indicator Instances */}
                {chartAreaExpanded && (
                  <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
                    {indicators.length === 0 ? (
                      <div className="rounded border border-dashed border-white/10 py-4 text-center text-[11px] text-zinc-500">
                        No active indicators
                      </div>
                    ) : (
                      indicators.map((ind) => (
                        <div
                          key={ind.instanceId}
                          className="flex items-center justify-between rounded-md px-2 py-1.5 transition-colors hover:bg-white/5"
                          style={{ backgroundColor: theme.uiElevated }}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => removeIndicator(ind.instanceId)}
                              title="Remove indicator"
                              className="text-rose-400/80 transition-colors hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIndDropdownOpen(false);
                                openIndicatorSettings(ind.instanceId);
                              }}
                              className={`truncate text-left text-[11px] font-medium hover:underline ${
                                ind.visible
                                  ? "text-zinc-100"
                                  : "text-zinc-500 line-through"
                              }`}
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
                              className="rounded p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
                            >
                              <Settings className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                toggleIndicatorVisibility(ind.instanceId)
                              }
                              title={ind.visible ? "Hide" : "Show"}
                              className="rounded p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
                            >
                              {ind.visible ? (
                                <Eye className="h-3.5 w-3.5 text-zinc-200" />
                              ) : (
                                <EyeOff className="h-3.5 w-3.5 text-zinc-500" />
                              )}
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
                      className="flex w-full items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-semibold text-white transition-opacity hover:opacity-90"
                      style={{ backgroundColor: theme.uiAccent }}
                    >
                      <span>Add indicator</span>
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <div className="space-y-2">
                      {/* Category Filter Tabs (DeepCharts Style) */}
                      <div
                        className="grid grid-cols-3 rounded-md border p-0.5 text-[11px]"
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
                              className={`rounded py-1 font-medium transition-colors ${
                                active
                                  ? "text-white"
                                  : "text-zinc-400 hover:text-zinc-200"
                              }`}
                              style={
                                active
                                  ? {
                                      backgroundColor: theme.uiSurface,
                                      boxShadow: `inset 0 0 0 1px ${theme.uiAccent}`,
                                    }
                                  : undefined
                              }
                            >
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Search Input */}
                      <div
                        className="flex items-center gap-2 rounded-md border px-2.5 py-1.5"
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
                          className="w-full bg-transparent text-xs text-zinc-100 placeholder-zinc-500 outline-none"
                        />
                        {indSearch ? (
                          <button
                            type="button"
                            onClick={() => setIndSearch("")}
                            className="text-zinc-400 hover:text-zinc-200"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <Search className="h-3.5 w-3.5 text-zinc-400" />
                        )}
                      </div>

                      {/* Catalog List */}
                      <div className="max-h-52 space-y-1 overflow-y-auto pr-0.5">
                        {filteredCatalog.length === 0 ? (
                          <div className="py-4 text-center text-[11px] text-zinc-500">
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
                                className="flex w-full items-center justify-between rounded-md border px-2.5 py-2 text-left transition-colors hover:border-white/25 hover:bg-white/5"
                                style={{
                                  backgroundColor: theme.uiElevated,
                                  borderColor: theme.uiBorder,
                                }}
                              >
                                <div className="min-w-0 pr-2">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] font-semibold text-zinc-100">
                                      {item.name}
                                    </span>
                                    {activeCount > 0 && (
                                      <span className="rounded bg-white/10 px-1.5 py-0.2 font-mono text-[9px] text-zinc-300">
                                        {activeCount} active
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-0.5 truncate text-[10px] text-zinc-400">
                                    {item.description}
                                  </p>
                                </div>
                                <Plus className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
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

        {/* Kanan: Status, Snapshot, Chart Settings & Toggle Sidebar */}
        <div className="flex items-center gap-2">
          <div
            className="flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px]"
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
            }}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusConfig.dot}`} />
            <span className={statusConfig.text}>{statusConfig.label}</span>
          </div>

          <button
            type="button"
            onClick={requestChartSnapshot}
            title="Take Chart Snapshot (.png)"
            className="flex h-7 w-7 items-center justify-center rounded border text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
            }}
          >
            <Camera className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={toggleSettings}
            title="Chart Appearance Settings"
            className="flex h-7 w-7 items-center justify-center rounded border text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
            }}
          >
            <Settings className="h-3.5 w-3.5" />
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleDomPanel}
              title={
                showDomPanel ? "Hide Order Book (DOM)" : "Show Order Book (DOM)"
              }
              className={`flex h-7 items-center gap-1.5 rounded border px-2 font-mono text-[10px] font-semibold tracking-wide transition-colors ${
                showDomPanel
                  ? "border-zinc-500 text-zinc-100"
                  : "text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
              }`}
              style={{
                backgroundColor: showDomPanel
                  ? "rgba(255, 255, 255, 0.08)"
                  : theme.uiElevated,
                borderColor: showDomPanel ? undefined : theme.uiBorder,
              }}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  showDomPanel ? "bg-zinc-200" : "bg-zinc-600"
                }`}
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
              className={`flex h-7 items-center gap-1.5 rounded border px-2 font-mono text-[10px] font-semibold tracking-wide transition-colors ${
                showTapePanel
                  ? "border-zinc-500 text-zinc-100"
                  : "text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
              }`}
              style={{
                backgroundColor: showTapePanel
                  ? "rgba(255, 255, 255, 0.08)"
                  : theme.uiElevated,
                borderColor: showTapePanel ? undefined : theme.uiBorder,
              }}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  showTapePanel ? "bg-zinc-200" : "bg-zinc-600"
                }`}
              />
              T&S
            </button>
          </div>
        </div>
      </header>

      <SymbolSearchModal
        open={symbolModalOpen}
        onClose={() => setSymbolModalOpen(false)}
      />
    </>
  );
};
