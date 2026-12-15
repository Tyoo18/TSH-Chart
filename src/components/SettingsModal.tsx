import React, { useEffect, useRef, useState } from "react";
import {
  OBSIDIAN_DARK_THEME,
  PAPER_LIGHT_THEME,
  useTerminalStore,
} from "../store/useTerminalStore";
import type {
  AsciiDitherMode,
  ChartThemeSettings,
  LineStyleType,
  PriceLineLength,
} from "../types/market";
import { type AsciiIconName, TerminalIcon } from "./AsciiIcons";
import { TvColorPicker } from "./TvColorPicker";

type SettingsTab = "symbol" | "scales" | "canvas" | "ui";

interface ThemePreset {
  id: "dark" | "light";
  name: string;
  subtitle: string;
  theme: ChartThemeSettings;
}

const PRESETS: ThemePreset[] = [
  {
    id: "dark",
    name: "Obsidian Dark",
    subtitle: "#09090B base / #F4F4F5 accent",
    theme: OBSIDIAN_DARK_THEME,
  },
  {
    id: "light",
    name: "Paper Light",
    subtitle: "#F5F5F3 base / #111113 accent",
    theme: PAPER_LIGHT_THEME,
  },
];

const ASCII_PREVIEW_GLYPHS: AsciiIconName[] = [
  "candlestick",
  "search",
  "magnet",
  "camera",
  "lock",
  "settings",
];

export const SettingsModal: React.FC = () => {
  const isOpen = useTerminalStore((s) => s.isSettingsOpen);
  const theme = useTerminalStore((s) => s.theme);
  const asciiUiEnabled = useTerminalStore((s) => s.asciiUiEnabled);
  const setAsciiUiEnabled = useTerminalStore((s) => s.setAsciiUiEnabled);
  const toggleSettings = useTerminalStore((s) => s.toggleSettings);
  const updateTheme = useTerminalStore((s) => s.updateTheme);
  const replaceTheme = useTerminalStore((s) => s.replaceTheme);
  const resetAllSettings = useTerminalStore((s) => s.resetAllSettings);

  const [activeTab, setActiveTab] = useState<SettingsTab>("symbol");
  const themeSnapshotRef = useRef<ChartThemeSettings>(theme);
  const asciiSnapshotRef = useRef<boolean>(asciiUiEnabled);

  useEffect(() => {
    if (isOpen) {
      themeSnapshotRef.current = { ...theme };
      asciiSnapshotRef.current = asciiUiEnabled;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCancel = () => {
    replaceTheme(themeSnapshotRef.current);
    setAsciiUiEnabled(asciiSnapshotRef.current);
    toggleSettings();
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: AsciiIconName }> = [
    { id: "symbol", label: "Symbol", icon: "candlestick" },
    { id: "scales", label: "Scales and lines", icon: "trending-up" },
    { id: "canvas", label: "Canvas", icon: "palette" },
    { id: "ui", label: "UI Theme", icon: "layout" },
  ];

  const selectStyle: React.CSSProperties = {
    backgroundColor: theme.uiElevated,
    borderColor: theme.uiBorder,
    color: theme.uiTextPrimary,
  };

  const checkboxStyle: React.CSSProperties = {
    accentColor: theme.uiAccent,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          handleCancel();
        }
      }}
    >
      <div
        className="flex h-125 w-full max-w-155 flex-col overflow-hidden rounded-md border"
        style={{
          backgroundColor: theme.uiSurface,
          borderColor: theme.uiBorder,
          color: theme.uiTextPrimary,
        }}
      >
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: theme.uiBorder }}
        >
          <h2
            className="text-sm font-semibold tracking-tight"
            style={{ color: theme.uiTextPrimary }}
          >
            Settings
          </h2>
          <button
            type="button"
            onClick={handleCancel}
            className="rounded p-1 transition-colors"
            style={{ color: theme.uiTextSecondary }}
          >
            <TerminalIcon name="x" className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          <nav
            className="w-48 shrink-0 space-y-1 border-r p-2.5"
            style={{ borderColor: theme.uiBorder }}
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className="flex w-full items-center gap-2.5 rounded px-3 py-2 text-left text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: active ? theme.uiElevated : "transparent",
                    color: active ? theme.uiTextPrimary : theme.uiTextSecondary,
                    border: active
                      ? `1px solid ${theme.uiBorder}`
                      : "1px solid transparent",
                  }}
                >
                  <TerminalIcon name={tab.icon} className="h-4 w-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div
            className="flex-1 space-y-4 overflow-y-auto p-5 text-xs"
            style={{ backgroundColor: theme.uiElevated }}
          >
            {/* TAB 1: SYMBOL (CANDLES) */}
            {activeTab === "symbol" && (
              <div className="space-y-4">
                <div
                  className="text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: theme.uiTextMuted }}
                >
                  Candles
                </div>

                <div className="flex items-center justify-between">
                  <span style={{ color: theme.uiTextPrimary }}>Body</span>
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
                  <label
                    className="flex cursor-pointer items-center gap-2.5"
                    style={{ color: theme.uiTextPrimary }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(theme.asciiCandles)}
                      onChange={(e) =>
                        updateTheme({ asciiCandles: e.target.checked })
                      }
                      className="h-4 w-4 rounded"
                      style={checkboxStyle}
                    />
                    <span>Dot-matrix / ASCII body</span>
                  </label>
                  {theme.asciiCandles && (
                    <span
                      className="font-mono text-[10px] uppercase"
                      style={{ color: theme.uiTextMuted }}
                    >
                      {(theme.asciiDitherMode ?? "bayer8") === "off"
                        ? "Uniform"
                        : `${theme.asciiDitherMode ?? "bayer8"} · ${theme.asciiDitherDensity ?? 100}%`}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <label
                    className="flex cursor-pointer items-center gap-2.5"
                    style={{ color: theme.uiTextPrimary }}
                  >
                    <input
                      type="checkbox"
                      checked={theme.showBorders}
                      onChange={(e) =>
                        updateTheme({ showBorders: e.target.checked })
                      }
                      className="h-4 w-4 rounded"
                      style={checkboxStyle}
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
                  <label
                    className="flex cursor-pointer items-center gap-2.5"
                    style={{ color: theme.uiTextPrimary }}
                  >
                    <input
                      type="checkbox"
                      checked={theme.showWicks}
                      onChange={(e) =>
                        updateTheme({ showWicks: e.target.checked })
                      }
                      className="h-4 w-4 rounded"
                      style={checkboxStyle}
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
                <div
                  className="text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: theme.uiTextMuted }}
                >
                  Price Labels & Lines
                </div>

                <div className="flex items-center justify-between">
                  <label
                    className="flex cursor-pointer items-center gap-2.5"
                    style={{ color: theme.uiTextPrimary }}
                  >
                    <input
                      type="checkbox"
                      checked={theme.noOverlappingLabels}
                      onChange={(e) =>
                        updateTheme({ noOverlappingLabels: e.target.checked })
                      }
                      className="h-4 w-4 rounded"
                      style={checkboxStyle}
                    />
                    <span>No overlapping labels</span>
                  </label>
                </div>

                <div className="flex items-center justify-between">
                  <label
                    className="flex cursor-pointer items-center gap-2.5"
                    style={{ color: theme.uiTextPrimary }}
                  >
                    <input
                      type="checkbox"
                      checked={theme.showCountdown}
                      onChange={(e) =>
                        updateTheme({ showCountdown: e.target.checked })
                      }
                      className="h-4 w-4 rounded"
                      style={checkboxStyle}
                    />
                    <span>Countdown to bar close</span>
                  </label>
                </div>

                <div
                  className="space-y-2.5 border-t pt-3"
                  style={{ borderColor: theme.uiBorder }}
                >
                  <div className="flex items-center justify-between">
                    <label
                      className="flex cursor-pointer items-center gap-2.5"
                      style={{ color: theme.uiTextPrimary }}
                    >
                      <input
                        type="checkbox"
                        checked={theme.showLastPriceLine}
                        onChange={(e) =>
                          updateTheme({ showLastPriceLine: e.target.checked })
                        }
                        className="h-4 w-4 rounded"
                        style={checkboxStyle}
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
                    <span style={{ color: theme.uiTextSecondary }}>
                      Line span
                    </span>
                    <select
                      disabled={!theme.showLastPriceLine}
                      value={theme.priceLineLength}
                      onChange={(e) =>
                        updateTheme({
                          priceLineLength: e.target.value as PriceLineLength,
                        })
                      }
                      className="rounded border px-2.5 py-1 text-xs outline-none disabled:opacity-40"
                      style={selectStyle}
                    >
                      <option value="full">Full width (across chart)</option>
                      <option value="current">Current candle to right</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between pl-6">
                    <span style={{ color: theme.uiTextSecondary }}>
                      Line style
                    </span>
                    <select
                      disabled={!theme.showLastPriceLine}
                      value={theme.priceLineStyle}
                      onChange={(e) =>
                        updateTheme({
                          priceLineStyle: e.target.value as LineStyleType,
                        })
                      }
                      className="rounded border px-2.5 py-1 text-xs outline-none disabled:opacity-40"
                      style={selectStyle}
                    >
                      <option value="solid">Solid</option>
                      <option value="dashed">Dashed</option>
                      <option value="dotted">Dotted</option>
                    </select>
                  </div>
                </div>

                <div
                  className="flex items-center justify-between border-t pt-3"
                  style={{ borderColor: theme.uiBorder }}
                >
                  <label
                    className="flex cursor-pointer items-center gap-2.5"
                    style={{ color: theme.uiTextPrimary }}
                  >
                    <input
                      type="checkbox"
                      checked={theme.showBidAskLines}
                      onChange={(e) =>
                        updateTheme({ showBidAskLines: e.target.checked })
                      }
                      className="h-4 w-4 rounded"
                      style={checkboxStyle}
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

            {/* TAB 3: CANVAS */}
            {activeTab === "canvas" && (
              <div className="space-y-4">
                <div
                  className="text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: theme.uiTextMuted }}
                >
                  Chart Basic Styles
                </div>

                <div className="flex items-center justify-between">
                  <span style={{ color: theme.uiTextPrimary }}>Background</span>
                  <TvColorPicker
                    value={theme.background}
                    onChange={(background) => updateTheme({ background })}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <label
                    className="flex cursor-pointer items-center gap-2.5"
                    style={{ color: theme.uiTextPrimary }}
                  >
                    <input
                      type="checkbox"
                      checked={theme.showVertGrid}
                      onChange={(e) =>
                        updateTheme({ showVertGrid: e.target.checked })
                      }
                      className="h-4 w-4 rounded"
                      style={checkboxStyle}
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
                  <label
                    className="flex cursor-pointer items-center gap-2.5"
                    style={{ color: theme.uiTextPrimary }}
                  >
                    <input
                      type="checkbox"
                      checked={theme.showHorzGrid}
                      onChange={(e) =>
                        updateTheme({ showHorzGrid: e.target.checked })
                      }
                      className="h-4 w-4 rounded"
                      style={checkboxStyle}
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
                  <span style={{ color: theme.uiTextPrimary }}>Crosshair</span>
                  <TvColorPicker
                    value={theme.crosshairColor}
                    onChange={(crosshairColor) =>
                      updateTheme({ crosshairColor })
                    }
                  />
                </div>
              </div>
            )}

            {/* TAB 4: OVERALL UI THEME */}
            {activeTab === "ui" && (
              <div className="space-y-4">
                <div>
                  <div
                    className="mb-2 text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: theme.uiTextMuted }}
                  >
                    Color System
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {PRESETS.map((p) => {
                      const isSelected = theme.uiMode === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => replaceTheme(p.theme)}
                          className="flex flex-col items-start gap-2 rounded border p-2.5 text-left transition-colors"
                          style={{
                            backgroundColor: theme.uiSurface,
                            borderColor: isSelected
                              ? theme.uiAccent
                              : theme.uiBorder,
                          }}
                        >
                          <div className="flex w-full items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="h-3.5 w-3.5 rounded-[1px] border"
                                style={{
                                  backgroundColor: p.theme.background,
                                  borderColor: p.theme.uiBorderStrong,
                                }}
                              />
                              <span
                                className="h-3.5 w-2 rounded-[1px] border"
                                style={{
                                  backgroundColor: p.theme.upColor,
                                  borderColor: p.theme.borderUpColor,
                                }}
                              />
                              <span
                                className="h-3.5 w-2 rounded-[1px]"
                                style={{ backgroundColor: p.theme.downColor }}
                              />
                            </div>
                            {isSelected && (
                              <span
                                className="font-mono text-[10px] uppercase"
                                style={{ color: theme.uiTextPrimary }}
                              >
                                Active
                              </span>
                            )}
                          </div>
                          <div>
                            <div
                              className="text-xs font-medium"
                              style={{ color: theme.uiTextPrimary }}
                            >
                              {p.name}
                            </div>
                            <div
                              className="font-mono text-[10px]"
                              style={{ color: theme.uiTextMuted }}
                            >
                              {p.subtitle}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div
                  className="space-y-3 border-t pt-3"
                  style={{ borderColor: theme.uiBorder }}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div style={{ color: theme.uiTextPrimary }}>
                        ASCII / Dot-Matrix UI Icons
                      </div>
                      <div
                        className="text-[11px]"
                        style={{ color: theme.uiTextMuted }}
                      >
                        Ganti ikon toolbar & modal ke grid dot-matrix 14x14
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={asciiUiEnabled}
                      onChange={(e) => setAsciiUiEnabled(e.target.checked)}
                      className="h-4 w-4 rounded"
                      style={checkboxStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div style={{ color: theme.uiTextPrimary }}>
                        Bayer Dither Matrix
                      </div>
                      <div
                        className="text-[11px]"
                        style={{ color: theme.uiTextMuted }}
                      >
                        Pola gradasi titik untuk VP, candle, dan histogram
                      </div>
                    </div>
                    <div
                      className="inline-flex overflow-hidden rounded border"
                      style={{ borderColor: theme.uiBorder }}
                    >
                      {(
                        [
                          { id: "off", label: "Off" },
                          { id: "bayer4", label: "4x4" },
                          { id: "bayer8", label: "8x8" },
                        ] as const
                      ).map((opt) => {
                        const active =
                          (theme.asciiDitherMode ?? "bayer8") === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateTheme({
                                asciiDitherMode: opt.id as AsciiDitherMode,
                              })
                            }
                            className="px-2.5 py-1 font-mono text-[11px] transition-colors"
                            style={{
                              backgroundColor: active
                                ? theme.uiAccent
                                : theme.uiSurface,
                              color: active
                                ? theme.uiAccent
                                : theme.uiTextMuted,
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span style={{ color: theme.uiTextPrimary }}>
                        Dot-Matrix Dither Density
                      </span>
                      <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                        <span style={{ color: theme.uiTextPrimary }}>
                          {theme.asciiDitherDensity ?? 100}%
                        </span>
                        {(theme.asciiDitherDensity ?? 100) !== 100 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateTheme({ asciiDitherDensity: 100 })
                            }
                            className="underline"
                            style={{ color: theme.uiTextMuted }}
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={150}
                      step={5}
                      value={theme.asciiDitherDensity ?? 100}
                      onChange={(e) =>
                        updateTheme({
                          asciiDitherDensity: Number(e.target.value),
                        })
                      }
                      className="h-1.5 w-full cursor-pointer appearance-none rounded"
                      style={{
                        backgroundColor: theme.uiSurface,
                        accentColor: theme.uiAccent,
                      }}
                    />
                  </div>

                  <div
                    className="flex items-center justify-between rounded border px-3 py-2"
                    style={{
                      backgroundColor: theme.uiSurface,
                      borderColor: theme.uiBorder,
                    }}
                  >
                    <span
                      className="font-mono text-[10px] uppercase"
                      style={{ color: theme.uiTextMuted }}
                    >
                      Glyph Preview
                    </span>
                    <div
                      className="flex items-center gap-3"
                      style={{ color: theme.uiTextPrimary }}
                    >
                      {ASCII_PREVIEW_GLYPHS.map((glyph) => (
                        <TerminalIcon
                          key={glyph}
                          name={glyph}
                          className="h-4 w-4"
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div
                  className="space-y-3 border-t pt-3"
                  style={{ borderColor: theme.uiBorder }}
                >
                  <div
                    className="text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: theme.uiTextMuted }}
                  >
                    Surface & Accent Tokens
                  </div>

                  <div className="flex items-center justify-between">
                    <span style={{ color: theme.uiTextPrimary }}>
                      Bars & Sidebar Surface
                    </span>
                    <TvColorPicker
                      value={theme.uiSurface}
                      onChange={(uiSurface) => updateTheme({ uiSurface })}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span style={{ color: theme.uiTextPrimary }}>
                      Cards & Modal Surface
                    </span>
                    <TvColorPicker
                      value={theme.uiElevated}
                      onChange={(uiElevated) => updateTheme({ uiElevated })}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span style={{ color: theme.uiTextPrimary }}>
                      Hairline Borders
                    </span>
                    <TvColorPicker
                      value={theme.uiBorder}
                      onChange={(uiBorder) => updateTheme({ uiBorder })}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span style={{ color: theme.uiTextPrimary }}>
                      Primary Accent
                    </span>
                    <TvColorPicker
                      value={theme.uiAccent}
                      onChange={(uiAccent) => updateTheme({ uiAccent })}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div
          className="flex items-center justify-between border-t px-5 py-3"
          style={{
            borderColor: theme.uiBorder,
            backgroundColor: theme.uiSurface,
          }}
        >
          <button
            type="button"
            onClick={resetAllSettings}
            className="flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs transition-colors"
            style={{
              borderColor: theme.uiBorder,
              color: theme.uiTextSecondary,
              backgroundColor: theme.uiElevated,
            }}
          >
            <TerminalIcon name="rotate-ccw" className="h-3.5 w-3.5" />
            <span>Reset Default</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="rounded border px-4 py-1.5 text-xs font-medium transition-colors"
              style={{
                borderColor: theme.uiBorder,
                color: theme.uiTextPrimary,
                backgroundColor: theme.uiElevated,
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={toggleSettings}
              className="rounded px-5 py-1.5 text-xs font-semibold transition-colors"
              style={{
                backgroundColor: theme.uiAccent,
                color: theme.uiAccentForeground,
              }}
            >
              Ok
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
