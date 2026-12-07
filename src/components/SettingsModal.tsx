import React, { useEffect, useRef, useState } from "react";
import {
  CandlestickChart,
  TrendingUp,
  Layers,
  Palette,
  Layout,
  X,
  RotateCcw,
} from "lucide-react";
import {
  DEFAULT_CHART_THEME,
  useTerminalStore,
} from "../store/useTerminalStore";
import type {
  ChartThemeSettings,
  FootprintBarStyle,
  FootprintDisplayMode,
  FootprintPosition,
  FootprintSettings,
  LineStyleType,
  PriceLineLength,
} from "../types/market";
import { TvColorPicker } from "./TvColorPicker";

type SettingsTab = "symbol" | "scales" | "footprint" | "canvas" | "ui";

interface ThemePreset {
  name: string;
  patch: Partial<ChartThemeSettings>;
}

const PRESETS: ThemePreset[] = [
  {
    name: "TSH Green / Purple",
    patch: DEFAULT_CHART_THEME,
  },
  {
    name: "TradingView Classic",
    patch: {
      upColor: "#089981",
      downColor: "#f23645",
      showBorders: false,
      borderUpColor: "#089981",
      borderDownColor: "#f23645",
      showWicks: true,
      wickUpColor: "#089981",
      wickDownColor: "#f23645",
      priceLineColor: "#2962ff",
      bidLineColor: "#089981",
      askLineColor: "#f23645",
      background: "#131722",
      showVertGrid: true,
      showHorzGrid: true,
      gridColor: "#1e222d",
      crosshairColor: "#758696",
      uiSurface: "#131722",
      uiElevated: "#1e222d",
      uiBorder: "#2a2e39",
      uiAccent: "#2962ff",
    },
  },
  {
    name: "Obsidian Stealth",
    patch: {
      upColor: "#e4e4e7",
      downColor: "#52525b",
      showBorders: true,
      borderUpColor: "#fafafa",
      borderDownColor: "#71717a",
      showWicks: true,
      wickUpColor: "#a1a1aa",
      wickDownColor: "#52525b",
      priceLineColor: "#a1a1aa",
      bidLineColor: "#d4d4d8",
      askLineColor: "#71717a",
      background: "#050507",
      showVertGrid: false,
      showHorzGrid: false,
      gridColor: "#141417",
      crosshairColor: "#3f3f46",
      uiSurface: "#09090b",
      uiElevated: "#18181b",
      uiBorder: "#27272a",
      uiAccent: "#e4e4e7",
    },
  },
];

export const SettingsModal: React.FC = () => {
  const isOpen = useTerminalStore((s) => s.isSettingsOpen);
  const theme = useTerminalStore((s) => s.theme);
  const footprint = useTerminalStore((s) => s.footprint);
  const toggleSettings = useTerminalStore((s) => s.toggleSettings);
  const updateTheme = useTerminalStore((s) => s.updateTheme);
  const replaceTheme = useTerminalStore((s) => s.replaceTheme);
  const updateFootprint = useTerminalStore((s) => s.updateFootprint);
  const replaceFootprint = useTerminalStore((s) => s.replaceFootprint);
  const resetAllSettings = useTerminalStore((s) => s.resetAllSettings);

  const [activeTab, setActiveTab] = useState<SettingsTab>("symbol");
  const themeSnapshotRef = useRef<ChartThemeSettings>(theme);
  const fpSnapshotRef = useRef<FootprintSettings>(footprint);

  useEffect(() => {
    if (isOpen) {
      themeSnapshotRef.current = { ...theme };
      fpSnapshotRef.current = { ...footprint };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCancel = () => {
    replaceTheme(themeSnapshotRef.current);
    replaceFootprint(fpSnapshotRef.current);
    toggleSettings();
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> =
    [
      {
        id: "symbol",
        label: "Symbol",
        icon: <CandlestickChart className="h-4 w-4" />,
      },
      {
        id: "scales",
        label: "Scales and lines",
        icon: <TrendingUp className="h-4 w-4" />,
      },
      {
        id: "footprint",
        label: "Footprint",
        icon: <Layers className="h-4 w-4" />,
      },
      { id: "canvas", label: "Canvas", icon: <Palette className="h-4 w-4" /> },
      { id: "ui", label: "UI Theme", icon: <Layout className="h-4 w-4" /> },
    ];

  const selectStyle = {
    backgroundColor: theme.uiElevated,
    borderColor: theme.uiBorder,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          handleCancel();
        }
      }}
    >
      <div
        className="flex h-132.5 w-full max-w-162.5 flex-col overflow-hidden rounded-lg border text-zinc-100 shadow-2xl"
        style={{
          backgroundColor: theme.uiSurface,
          borderColor: theme.uiBorder,
        }}
      >
        {/* Header Modal */}
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: theme.uiBorder }}
        >
          <h2 className="text-base font-semibold tracking-tight text-zinc-100">
            Settings
          </h2>
          <button
            onClick={handleCancel}
            className="rounded p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1">
          {/* Tab Kiri */}
          <nav
            className="w-48 shrink-0 space-y-1 border-r p-2.5"
            style={{ borderColor: theme.uiBorder }}
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors ${
                    active
                      ? "text-zinc-100"
                      : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                  }`}
                  style={
                    active ? { backgroundColor: theme.uiElevated } : undefined
                  }
                >
                  <span className={active ? "text-zinc-100" : "text-zinc-400"}>
                    {tab.icon}
                  </span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Konten Tab Kanan */}
          <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
            {/* TAB 1: SYMBOL (CANDLES) */}
            {activeTab === "symbol" && (
              <div className="space-y-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Candles
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-200">Body</span>
                  <div className="flex items-center gap-2">
                    <TvColorPicker
                      value={theme.upColor}
                      onChange={(upColor) => updateTheme({ upColor })}
                    />
                    <TvColorPicker
                      value={theme.downColor}
                      onChange={(downColor) => updateTheme({ downColor })}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-2.5 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={theme.showBorders}
                      onChange={(e) =>
                        updateTheme({ showBorders: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-[#2962ff]"
                    />
                    <span>Borders</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <TvColorPicker
                      disabled={!theme.showBorders}
                      value={theme.borderUpColor}
                      onChange={(borderUpColor) =>
                        updateTheme({ borderUpColor })
                      }
                    />
                    <TvColorPicker
                      disabled={!theme.showBorders}
                      value={theme.borderDownColor}
                      onChange={(borderDownColor) =>
                        updateTheme({ borderDownColor })
                      }
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-2.5 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={theme.showWicks}
                      onChange={(e) =>
                        updateTheme({ showWicks: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-[#2962ff]"
                    />
                    <span>Wick</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <TvColorPicker
                      disabled={!theme.showWicks}
                      value={theme.wickUpColor}
                      onChange={(wickUpColor) => updateTheme({ wickUpColor })}
                    />
                    <TvColorPicker
                      disabled={!theme.showWicks}
                      value={theme.wickDownColor}
                      onChange={(wickDownColor) =>
                        updateTheme({ wickDownColor })
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: SCALES AND LINES */}
            {activeTab === "scales" && (
              <div className="space-y-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Price Labels & Lines
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-2.5 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={theme.noOverlappingLabels}
                      onChange={(e) =>
                        updateTheme({ noOverlappingLabels: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-[#2962ff]"
                    />
                    <span>No overlapping labels</span>
                  </label>
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-2.5 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={theme.showCountdown}
                      onChange={(e) =>
                        updateTheme({ showCountdown: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-[#2962ff]"
                    />
                    <span>Countdown to bar close</span>
                  </label>
                </div>

                {/* Last Price Line */}
                <div
                  className="space-y-2.5 border-t pt-3"
                  style={{ borderColor: theme.uiBorder }}
                >
                  <div className="flex items-center justify-between">
                    <label className="flex cursor-pointer items-center gap-2.5 text-zinc-200">
                      <input
                        type="checkbox"
                        checked={theme.showLastPriceLine}
                        onChange={(e) =>
                          updateTheme({ showLastPriceLine: e.target.checked })
                        }
                        className="h-4 w-4 rounded accent-[#2962ff]"
                      />
                      <span>Last price line</span>
                    </label>
                    <TvColorPicker
                      disabled={!theme.showLastPriceLine}
                      value={theme.priceLineColor}
                      onChange={(priceLineColor) =>
                        updateTheme({ priceLineColor })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between pl-6">
                    <span className="text-zinc-400">Line span</span>
                    <select
                      disabled={!theme.showLastPriceLine}
                      value={theme.priceLineLength}
                      onChange={(e) =>
                        updateTheme({
                          priceLineLength: e.target.value as PriceLineLength,
                        })
                      }
                      className="rounded border px-2.5 py-1 text-xs text-zinc-200 outline-none disabled:opacity-40"
                      style={selectStyle}
                    >
                      <option value="full">Full width (across chart)</option>
                      <option value="current">Current candle to right</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between pl-6">
                    <span className="text-zinc-400">Line style</span>
                    <select
                      disabled={!theme.showLastPriceLine}
                      value={theme.priceLineStyle}
                      onChange={(e) =>
                        updateTheme({
                          priceLineStyle: e.target.value as LineStyleType,
                        })
                      }
                      className="rounded border px-2.5 py-1 text-xs text-zinc-200 outline-none disabled:opacity-40"
                      style={selectStyle}
                    >
                      <option value="solid">Solid</option>
                      <option value="dashed">Dashed</option>
                      <option value="dotted">Dotted</option>
                    </select>
                  </div>
                </div>

                {/* Bid & Ask Lines */}
                <div
                  className="flex items-center justify-between border-t pt-3"
                  style={{ borderColor: theme.uiBorder }}
                >
                  <label className="flex cursor-pointer items-center gap-2.5 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={theme.showBidAskLines}
                      onChange={(e) =>
                        updateTheme({ showBidAskLines: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-[#2962ff]"
                    />
                    <span>Bid and ask (lines & labels)</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <TvColorPicker
                      disabled={!theme.showBidAskLines}
                      value={theme.bidLineColor}
                      onChange={(bidLineColor) => updateTheme({ bidLineColor })}
                    />
                    <TvColorPicker
                      disabled={!theme.showBidAskLines}
                      value={theme.askLineColor}
                      onChange={(askLineColor) => updateTheme({ askLineColor })}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: FOOTPRINT (TV & DEEPCHARTS STYLE) */}
            {activeTab === "footprint" && (
              <div className="space-y-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Layout & Cluster Mode
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-200">Position</span>
                  <select
                    value={footprint.position}
                    onChange={(e) =>
                      updateFootprint({
                        position: e.target.value as FootprintPosition,
                      })
                    }
                    className="rounded border px-2.5 py-1 text-xs text-zinc-200 outline-none"
                    style={selectStyle}
                  >
                    <option value="overlay">Overlay on candle</option>
                    <option value="right">Right of candle</option>
                    <option value="left">Left of candle</option>
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-200">Display mode</span>
                  <select
                    value={footprint.displayMode}
                    onChange={(e) =>
                      updateFootprint({
                        displayMode: e.target.value as FootprintDisplayMode,
                      })
                    }
                    className="rounded border px-2.5 py-1 text-xs text-zinc-200 outline-none"
                    style={selectStyle}
                  >
                    <option value="bid_ask">Bid × Ask (Sell × Buy)</option>
                    <option value="volume">Total Volume</option>
                    <option value="delta">Net Delta</option>
                    <option value="delta_pct">Delta %</option>
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-200">Bar shape</span>
                  <select
                    value={footprint.barStyle}
                    onChange={(e) =>
                      updateFootprint({
                        barStyle: e.target.value as FootprintBarStyle,
                      })
                    }
                    className="rounded border px-2.5 py-1 text-xs text-zinc-200 outline-none"
                    style={selectStyle}
                  >
                    <option value="histogram">Volume Histogram</option>
                    <option value="box">Full Cell Box</option>
                  </select>
                </div>

                {/* Colors & Numbers */}
                <div
                  className="space-y-3 border-t pt-3"
                  style={{ borderColor: theme.uiBorder }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-200">
                      Buy / Sell cluster colors
                    </span>
                    <div className="flex items-center gap-2">
                      <TvColorPicker
                        value={footprint.buyColor}
                        onChange={(buyColor) => updateFootprint({ buyColor })}
                      />
                      <TvColorPicker
                        value={footprint.sellColor}
                        onChange={(sellColor) => updateFootprint({ sellColor })}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <label className="flex cursor-pointer items-center gap-2.5 text-zinc-200">
                      <input
                        type="checkbox"
                        checked={footprint.showNumbers}
                        onChange={(e) =>
                          updateFootprint({ showNumbers: e.target.checked })
                        }
                        className="h-4 w-4 rounded accent-[#2962ff]"
                      />
                      <span>Volume numbers</span>
                    </label>
                    <TvColorPicker
                      disabled={!footprint.showNumbers}
                      value={footprint.textColor}
                      onChange={(textColor) => updateFootprint({ textColor })}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <label className="flex cursor-pointer items-center gap-2.5 text-zinc-200">
                      <input
                        type="checkbox"
                        checked={footprint.showPoc}
                        onChange={(e) =>
                          updateFootprint({ showPoc: e.target.checked })
                        }
                        className="h-4 w-4 rounded accent-[#2962ff]"
                      />
                      <span>Point of Control (POC)</span>
                    </label>
                    <TvColorPicker
                      disabled={!footprint.showPoc}
                      value={footprint.pocColor}
                      onChange={(pocColor) => updateFootprint({ pocColor })}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <label className="flex cursor-pointer items-center gap-2.5 text-zinc-200">
                      <input
                        type="checkbox"
                        checked={footprint.showImbalance}
                        onChange={(e) =>
                          updateFootprint({ showImbalance: e.target.checked })
                        }
                        className="h-4 w-4 rounded accent-[#2962ff]"
                      />
                      <span>Imbalance highlight</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <select
                        disabled={!footprint.showImbalance}
                        value={footprint.imbalanceRatio}
                        onChange={(e) =>
                          updateFootprint({
                            imbalanceRatio: Number(e.target.value),
                          })
                        }
                        className="rounded border px-1.5 py-1 font-mono text-[11px] text-zinc-200 outline-none disabled:opacity-40"
                        style={selectStyle}
                      >
                        <option value={2}>200%</option>
                        <option value={3}>300%</option>
                        <option value={4}>400%</option>
                        <option value={5}>500%</option>
                      </select>
                      <TvColorPicker
                        disabled={!footprint.showImbalance}
                        value={footprint.buyImbalanceColor}
                        onChange={(buyImbalanceColor) =>
                          updateFootprint({ buyImbalanceColor })
                        }
                      />
                      <TvColorPicker
                        disabled={!footprint.showImbalance}
                        value={footprint.sellImbalanceColor}
                        onChange={(sellImbalanceColor) =>
                          updateFootprint({ sellImbalanceColor })
                        }
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <label className="flex cursor-pointer items-center gap-2.5 text-zinc-200">
                      <input
                        type="checkbox"
                        checked={footprint.showSummary}
                        onChange={(e) =>
                          updateFootprint({ showSummary: e.target.checked })
                        }
                        className="h-4 w-4 rounded accent-[#2962ff]"
                      />
                      <span>Candle bottom Delta summary</span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: CANVAS */}
            {activeTab === "canvas" && (
              <div className="space-y-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Chart Basic Styles
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-200">Background</span>
                  <TvColorPicker
                    value={theme.background}
                    onChange={(background) => updateTheme({ background })}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-2.5 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={theme.showVertGrid}
                      onChange={(e) =>
                        updateTheme({ showVertGrid: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-[#2962ff]"
                    />
                    <span>Vertical grid lines</span>
                  </label>
                  <TvColorPicker
                    disabled={!theme.showVertGrid}
                    value={theme.gridColor}
                    onChange={(gridColor) => updateTheme({ gridColor })}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-2.5 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={theme.showHorzGrid}
                      onChange={(e) =>
                        updateTheme({ showHorzGrid: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-[#2962ff]"
                    />
                    <span>Horizontal grid lines</span>
                  </label>
                  <TvColorPicker
                    disabled={!theme.showHorzGrid}
                    value={theme.gridColor}
                    onChange={(gridColor) => updateTheme({ gridColor })}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-200">Crosshair</span>
                  <TvColorPicker
                    value={theme.crosshairColor}
                    onChange={(crosshairColor) =>
                      updateTheme({ crosshairColor })
                    }
                  />
                </div>
              </div>
            )}

            {/* TAB 5: OVERALL UI THEME */}
            {activeTab === "ui" && (
              <div className="space-y-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Workspace & Panels
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-200">Bars & Sidebar Surface</span>
                  <TvColorPicker
                    value={theme.uiSurface}
                    onChange={(uiSurface) => updateTheme({ uiSurface })}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-200">Buttons & Active Pills</span>
                  <TvColorPicker
                    value={theme.uiElevated}
                    onChange={(uiElevated) => updateTheme({ uiElevated })}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-200">Dividers & Borders</span>
                  <TvColorPicker
                    value={theme.uiBorder}
                    onChange={(uiBorder) => updateTheme({ uiBorder })}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-200">Primary Accent</span>
                  <TvColorPicker
                    value={theme.uiAccent}
                    onChange={(uiAccent) => updateTheme({ uiAccent })}
                  />
                </div>

                <div
                  className="border-t pt-3"
                  style={{ borderColor: theme.uiBorder }}
                >
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Full Workspace Presets
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {PRESETS.map((p) => (
                      <button
                        key={p.name}
                        onClick={() => updateTheme(p.patch)}
                        className="flex flex-col items-start gap-1.5 rounded border p-2 text-left transition-colors hover:border-white/40"
                        style={{
                          backgroundColor: theme.uiElevated,
                          borderColor: theme.uiBorder,
                        }}
                      >
                        <div className="flex items-center gap-1">
                          <span
                            className="h-3 w-2 rounded-[1px]"
                            style={{ backgroundColor: p.patch.upColor }}
                          />
                          <span
                            className="h-3 w-2 rounded-[1px]"
                            style={{ backgroundColor: p.patch.downColor }}
                          />
                          <span
                            className="ml-1 h-3 w-3 rounded-[1px] border border-white/20"
                            style={{ backgroundColor: p.patch.background }}
                          />
                        </div>
                        <span className="line-clamp-1 text-[11px] font-medium text-zinc-200">
                          {p.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Modal */}
        <div
          className="flex items-center justify-between border-t px-5 py-3"
          style={{ borderColor: theme.uiBorder }}
        >
          <button
            onClick={resetAllSettings}
            className="flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-white/10"
            style={{ borderColor: theme.uiBorder }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Default</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCancel}
              className="rounded border px-4 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10"
              style={{ borderColor: theme.uiBorder }}
            >
              Cancel
            </button>
            <button
              onClick={toggleSettings}
              className="rounded bg-zinc-100 px-5 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white"
            >
              Ok
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
