import React, { useEffect, useRef, useState } from "react";
import { RotateCcw, X } from "lucide-react";
import { getSymbolBaseTick } from "../core/BinanceStream";
import {
  DEFAULT_ABSORPTION_SETTINGS,
  DEFAULT_BIG_TRADES_SETTINGS,
  DEFAULT_DELTA_EXHAUSTION_SETTINGS,
  DEFAULT_DELTA_SETTINGS,
  DEFAULT_FOOTPRINT_SETTINGS,
  DEFAULT_FOOTPRINT_TABLE_SETTINGS,
  DEFAULT_LIQUIDATIONS_SETTINGS,
  DEFAULT_OPEN_INTEREST_SETTINGS,
  DEFAULT_VOLUME_PROFILE_SETTINGS,
  DEFAULT_VWAP_SETTINGS,
  DEFAULT_LIQUIDITY_HEATMAP_SETTINGS,
  type ExtendedFootprintSettings,
  getDefaultVpTicksPerRow,
  getQuickVpTicksPerRow,
  useTerminalStore,
} from "../store/useTerminalStore";
import type {
  AbsorptionLabelStyle,
  BigTradesDisplayRange,
  BigTradesInputMode,
  BigTradesMarkerShape,
  FootprintBarStyle,
  FootprintDisplayMode,
  FootprintPosition,
  FootprintSummaryPosition,
  IndicatorInstance,
  LineStyleType,
  LiquidationsSettings,
  OpenInterestSettings,
  VolumeProfileAlign,
  VolumeProfileColorMode,
  VolumeProfileDisplayMode,
  VolumeProfilePeriod,
  VwapPeriod,
  VwapSource,
} from "../types/market";
import { TvColorPicker } from "./TvColorPicker";

type BigTradesTab = "data" | "plot" | "zones";

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  accentColor: string;
}

const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  accentColor,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150"
    style={{
      backgroundColor: checked ? accentColor : "#2a2e39",
    }}
  >
    <span
      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform duration-150 ${
        checked ? "translate-x-4.5" : "translate-x-1"
      }`}
    />
  </button>
);

interface NumericInputProps {
  value: number;
  onCommit: (next: number) => void;
  min?: number;
  max?: number;
  step?: string;
  disabled?: boolean;
  title?: string;
  className?: string;
  style?: React.CSSProperties;
}

const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onCommit,
  min,
  max,
  step = "any",
  disabled = false,
  title,
  className = "",
  style,
}) => {
  const [text, setText] = useState<string>(String(value));
  const [isFocused, setIsFocused] = useState<boolean>(false);

  useEffect(() => {
    if (!isFocused) {
      setText(String(value));
    }
  }, [value, isFocused]);

  const clampAndCommit = (raw: string) => {
    const normalized = raw.replace(",", ".").trim();
    if (normalized === "" || normalized === "-" || normalized === ".") {
      setText(String(value));
      return;
    }
    const parsed = parseFloat(normalized);
    if (!Number.isFinite(parsed)) {
      setText(String(value));
      return;
    }
    let finalVal = parsed;
    if (min !== undefined && finalVal < min) finalVal = min;
    if (max !== undefined && finalVal > max) finalVal = max;
    setText(String(finalVal));
    onCommit(finalVal);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      step={step}
      disabled={disabled}
      title={title}
      value={text}
      onFocus={() => setIsFocused(true)}
      onChange={(e) => {
        const nextRaw = e.target.value;
        setText(nextRaw);
        const normalized = nextRaw.replace(",", ".").trim();
        if (
          normalized !== "" &&
          !normalized.endsWith(".") &&
          normalized !== "-"
        ) {
          const parsed = parseFloat(normalized);
          if (Number.isFinite(parsed)) {
            if (
              (min === undefined || parsed >= min) &&
              (max === undefined || parsed <= max)
            ) {
              onCommit(parsed);
            }
          }
        }
      }}
      onBlur={() => {
        setIsFocused(false);
        clampAndCommit(text);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        }
      }}
      className={className}
      style={style}
    />
  );
};

export const IndicatorSettingsModal: React.FC = () => {
  const activeInstanceId = useTerminalStore((s) => s.activeIndicatorModal);
  const indicators = useTerminalStore((s) => s.indicators);
  const openIndicatorSettings = useTerminalStore(
    (s) => s.openIndicatorSettings,
  );
  const updateIndicatorInstance = useTerminalStore(
    (s) => s.updateIndicatorInstance,
  );
  const replaceIndicatorInstance = useTerminalStore(
    (s) => s.replaceIndicatorInstance,
  );
  const resetIndicatorInstance = useTerminalStore(
    (s) => s.resetIndicatorInstance,
  );
  const symbol = useTerminalStore((s) => s.symbol);
  const theme = useTerminalStore((s) => s.theme);

  const [btTab, setBtTab] = useState<BigTradesTab>("data");
  const snapshotRef = useRef<IndicatorInstance | null>(null);
  const appliedRef = useRef<boolean>(false);

  const activeInstance =
    indicators.find((ind) => ind.instanceId === activeInstanceId) ?? null;

  useEffect(() => {
    if (!activeInstanceId) {
      snapshotRef.current = null;
      appliedRef.current = false;
      return;
    }
    const found = useTerminalStore
      .getState()
      .indicators.find((ind) => ind.instanceId === activeInstanceId);
    if (found) {
      snapshotRef.current = JSON.parse(JSON.stringify(found));
      appliedRef.current = false;
    }
    setBtTab("data");
  }, [activeInstanceId]);

  if (!activeInstance || !activeInstanceId) return null;

  const handleClose = () => {
    if (!appliedRef.current && snapshotRef.current) {
      replaceIndicatorInstance(activeInstanceId, snapshotRef.current);
    }
    openIndicatorSettings(null);
  };

  const handleApply = () => {
    appliedRef.current = true;
    openIndicatorSettings(null);
  };

  const handleReset = () => {
    resetIndicatorInstance(activeInstanceId);
    const updated = useTerminalStore
      .getState()
      .indicators.find((ind) => ind.instanceId === activeInstanceId);
    if (updated) {
      snapshotRef.current = JSON.parse(JSON.stringify(updated));
    }
  };

  const inputStyle: React.CSSProperties = {
    backgroundColor: theme.uiElevated,
    borderColor: theme.uiBorder,
  };

  const footprint: ExtendedFootprintSettings = {
    ...DEFAULT_FOOTPRINT_SETTINGS,
    ...(activeInstance.footprint ?? {}),
  };

  const footprintTable = {
    ...DEFAULT_FOOTPRINT_TABLE_SETTINGS,
    ...(activeInstance.footprintTable ?? {}),
  };

  const bigTrades = {
    ...DEFAULT_BIG_TRADES_SETTINGS,
    ...(activeInstance.bigTrades ?? {}),
  };

  const absorption = {
    ...DEFAULT_ABSORPTION_SETTINGS,
    ...(activeInstance.absorption ?? {}),
  };

  const liquidityHeatmap = {
    ...DEFAULT_LIQUIDITY_HEATMAP_SETTINGS,
    ...(activeInstance.liquidityHeatmap ?? {}),
  };

  const volumeProfile = {
    ...DEFAULT_VOLUME_PROFILE_SETTINGS,
    ...(activeInstance.volumeProfile ?? {}),
  };

  const vwap = {
    ...DEFAULT_VWAP_SETTINGS,
    ...(activeInstance.vwap ?? {}),
  };

  const delta = {
    ...DEFAULT_DELTA_SETTINGS,
    ...(activeInstance.delta ?? {}),
  };

  const openInterest: OpenInterestSettings = {
    ...DEFAULT_OPEN_INTEREST_SETTINGS,
    ...(activeInstance.openInterest ?? {}),
  };

  const liquidations: LiquidationsSettings = {
    ...DEFAULT_LIQUIDATIONS_SETTINGS,
    ...(activeInstance.liquidations ?? {}),
  };

  const deltaExhaustion = {
    ...DEFAULT_DELTA_EXHAUSTION_SETTINGS,
    ...(activeInstance.deltaExhaustion ?? {}),
  };

  const normalizedFpMode: FootprintDisplayMode =
    footprint.displayMode === "bid_ask"
      ? "split_bid_ask"
      : footprint.displayMode;

  const isLockedPositionMode =
    normalizedFpMode === "split_bid_ask" ||
    normalizedFpMode === "delta_profile" ||
    normalizedFpMode === "bid_ask_profile";

  const showBarShapeControl =
    normalizedFpMode === "split_bid_ask" ||
    normalizedFpMode === "delta" ||
    normalizedFpMode === "delta_pct" ||
    normalizedFpMode === "volume";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-lg border text-xs text-zinc-200 shadow-2xl"
        style={{
          backgroundColor: theme.uiSurface,
          borderColor: theme.uiBorder,
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: theme.uiBorder }}
        >
          <span className="truncate pr-3 text-sm font-semibold text-zinc-100">
            {activeInstance.name}
          </span>
          <button
            type="button"
            onClick={handleClose}
            className="rounded p-1 text-zinc-400 transition-colors hover:bg-white/5 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Big Trades Sub-Tabs */}
        {activeInstance.id === "big_trades" && (
          <div
            className="grid grid-cols-3 border-b px-4 pt-2 text-[11px] font-medium"
            style={{ borderColor: theme.uiBorder }}
          >
            {(
              [
                { id: "data", label: "Data" },
                { id: "plot", label: "Plot" },
                { id: "zones", label: "Liquidity Zones" },
              ] as const
            ).map((tab) => {
              const active = btTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBtTab(tab.id)}
                  className={`border-b-2 pb-2 text-center transition-colors ${
                    active
                      ? "text-zinc-100"
                      : "border-transparent text-zinc-400 hover:text-zinc-200"
                  }`}
                  style={{
                    borderColor: active ? theme.uiAccent : "transparent",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
          {/* =============================================================== */}
          {/* 1. FOOTPRINT CLUSTER SETTINGS                                   */}
          {/* =============================================================== */}
          {activeInstance.id === "footprint" && (
            <>
              <div className="flex items-center justify-between">
                <span className="font-medium text-zinc-200">
                  Tick Size (Row Grouping)
                </span>
                <NumericInput
                  value={footprint.tickSize}
                  min={0.00001}
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      footprint: { tickSize: val },
                    })
                  }
                  className="w-28 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div
                className="border-t pt-3.5"
                style={{ borderColor: theme.uiBorder }}
              />

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Footprint Style</span>
                <select
                  value={normalizedFpMode}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      footprint: {
                        displayMode: e.target.value as FootprintDisplayMode,
                      },
                    })
                  }
                  className="w-52 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                >
                  <option value="split_bid_ask">
                    Split Bid | Ask (TradingView)
                  </option>
                  <option value="bid_ask_profile">
                    Bid × Ask + Side Histogram
                  </option>
                  <option value="bid_ask_box">Bid × Ask Heatmap Box</option>
                  <option value="delta_profile">Net Delta + Candle VP</option>
                  <option value="delta">Net Delta Only</option>
                  <option value="delta_pct">Delta % Only</option>
                  <option value="volume">Total Volume Only</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Layout Position</span>
                {isLockedPositionMode ? (
                  <div
                    className="w-52 rounded border px-2.5 py-1 text-[11px] font-medium text-zinc-300"
                    style={inputStyle}
                  >
                    {normalizedFpMode === "split_bid_ask"
                      ? "Center candle (Bid | Candle | Ask)"
                      : normalizedFpMode === "delta_profile"
                        ? "Center candle (Delta | Candle | VP)"
                        : "Thin candle + Right Bid×Ask hist"}
                  </div>
                ) : (
                  <select
                    value={footprint.position}
                    onChange={(e) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: {
                          position: e.target.value as FootprintPosition,
                        },
                      })
                    }
                    className="w-52 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                  >
                    <option value="right">Right of thin candle</option>
                    <option value="overlay">Overlay on candle</option>
                    <option value="left">Left of candle</option>
                  </select>
                )}
              </div>

              {showBarShapeControl && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">Bar Shape</span>
                  <select
                    value={footprint.barStyle}
                    onChange={(e) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: {
                          barStyle: e.target.value as FootprintBarStyle,
                        },
                      })
                    }
                    className="w-52 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                  >
                    <option value="histogram">Volume Histogram</option>
                    <option value="box">Full Cell Box</option>
                  </select>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Ask (Buy) / Bid (Sell) colors
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-zinc-400">Ask</span>
                  <TvColorPicker
                    value={footprint.buyColor}
                    onChange={(buyColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: { buyColor },
                      })
                    }
                  />
                  <span className="text-[10px] text-zinc-400">Bid</span>
                  <TvColorPicker
                    value={footprint.sellColor}
                    onChange={(sellColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: { sellColor },
                      })
                    }
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Volume numbers (on deep zoom)
                </span>
                <div className="flex items-center gap-2">
                  <TvColorPicker
                    value={footprint.textColor}
                    onChange={(textColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: { textColor },
                      })
                    }
                  />
                  <ToggleSwitch
                    checked={footprint.showNumbers}
                    onChange={(showNumbers) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: { showNumbers },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Point of Control (POC)</span>
                <div className="flex items-center gap-2">
                  <TvColorPicker
                    value={footprint.pocColor}
                    onChange={(pocColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: { pocColor },
                      })
                    }
                  />
                  <ToggleSwitch
                    checked={footprint.showPoc}
                    onChange={(showPoc) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: { showPoc },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Diagonal Imbalance</span>
                <div className="flex items-center gap-2">
                  <select
                    disabled={!footprint.showImbalance}
                    value={footprint.imbalanceRatio}
                    onChange={(e) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: {
                          imbalanceRatio: parseFloat(e.target.value),
                        },
                      })
                    }
                    className="rounded border px-2 py-1 font-mono text-[11px] text-zinc-100 outline-none disabled:opacity-40"
                    style={inputStyle}
                  >
                    <option value={2}>200%</option>
                    <option value={2.5}>250%</option>
                    <option value={3}>300%</option>
                    <option value={4}>400%</option>
                    <option value={5}>500%</option>
                  </select>
                  <TvColorPicker
                    value={footprint.buyImbalanceColor}
                    onChange={(buyImbalanceColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: { buyImbalanceColor },
                      })
                    }
                  />
                  <TvColorPicker
                    value={footprint.sellImbalanceColor}
                    onChange={(sellImbalanceColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: { sellImbalanceColor },
                      })
                    }
                  />
                  <ToggleSwitch
                    checked={footprint.showImbalance}
                    onChange={(showImbalance) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: { showImbalance },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
              </div>

              {/* Stacked Imbalance Zones */}
              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Stacked Imbalance Zones</span>
                <ToggleSwitch
                  checked={footprint.showStackedZones ?? true}
                  onChange={(showStackedZones) =>
                    updateIndicatorInstance(activeInstanceId, {
                      footprint: { showStackedZones },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              {(footprint.showStackedZones ?? true) && (
                <div className="flex items-center justify-between pl-2">
                  <span className="text-zinc-400">
                    Min Stack / Bars (0 = until touched)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <NumericInput
                      value={footprint.stackedImbalanceCount ?? 3}
                      min={2}
                      max={8}
                      onCommit={(val) =>
                        updateIndicatorInstance(activeInstanceId, {
                          footprint: {
                            stackedImbalanceCount: Math.round(val),
                          },
                        })
                      }
                      className="w-12 rounded border px-2 py-1 font-mono text-[11px] text-zinc-100 outline-none"
                      style={inputStyle}
                      title="Minimum consecutive imbalances"
                    />
                    <NumericInput
                      value={footprint.stackedZoneBars ?? 0}
                      min={0}
                      max={100}
                      onCommit={(val) =>
                        updateIndicatorInstance(activeInstanceId, {
                          footprint: { stackedZoneBars: Math.round(val) },
                        })
                      }
                      className="w-14 rounded border px-2 py-1 font-mono text-[11px] text-zinc-100 outline-none"
                      style={inputStyle}
                      title="Zone extension bars (0 = extend until price touch)"
                    />
                  </div>
                </div>
              )}

              <div
                className="border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              />

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Candle Footer Summary</span>
                <div className="flex items-center gap-2">
                  <select
                    disabled={!footprint.showSummary}
                    value={footprint.summaryPosition ?? "bottom"}
                    onChange={(e) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: {
                          summaryPosition: e.target
                            .value as FootprintSummaryPosition,
                        },
                      })
                    }
                    className="rounded border px-2 py-1 text-[11px] text-zinc-100 outline-none disabled:opacity-40"
                    style={inputStyle}
                  >
                    <option value="bottom">Bottom</option>
                    <option value="top">Top</option>
                  </select>
                  <ToggleSwitch
                    checked={footprint.showSummary}
                    onChange={(showSummary) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: { showSummary },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
              </div>

              {footprint.showSummary && (
                <>
                  <div className="flex items-center justify-between pl-2">
                    <span className="text-zinc-400">
                      Include Total Volume label (zoom)
                    </span>
                    <ToggleSwitch
                      checked={footprint.showSummaryTotal ?? true}
                      onChange={(showSummaryTotal) =>
                        updateIndicatorInstance(activeInstanceId, {
                          footprint: { showSummaryTotal },
                        })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>

                  <div className="flex items-center justify-between pl-2">
                    <span className="text-zinc-400">Summary Box Mode</span>
                    <select
                      value={footprint.summaryBgMode ?? "delta"}
                      onChange={(e) =>
                        updateIndicatorInstance(activeInstanceId, {
                          footprint: {
                            summaryBgMode: e.target.value as "delta" | "solid",
                          },
                        })
                      }
                      className="w-40 rounded border px-2 py-1 text-[11px] text-zinc-100 outline-none"
                      style={inputStyle}
                    >
                      <option value="delta">Delta (+Δ / -Δ Fill)</option>
                      <option value="solid">Solid Custom Box</option>
                    </select>
                  </div>

                  {(footprint.summaryBgMode ?? "delta") === "delta" ? (
                    <div className="flex items-center justify-between pl-2">
                      <span className="text-zinc-400">
                        +Δ / -Δ Box Fill colors
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-zinc-400">+Δ</span>
                        <TvColorPicker
                          value={
                            footprint.summaryBuyBgColor ?? footprint.buyColor
                          }
                          onChange={(summaryBuyBgColor) =>
                            updateIndicatorInstance(activeInstanceId, {
                              footprint: { summaryBuyBgColor },
                            })
                          }
                        />
                        <span className="text-[10px] text-zinc-400">-Δ</span>
                        <TvColorPicker
                          value={
                            footprint.summarySellBgColor ?? footprint.sellColor
                          }
                          onChange={(summarySellBgColor) =>
                            updateIndicatorInstance(activeInstanceId, {
                              footprint: { summarySellBgColor },
                            })
                          }
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between pl-2">
                      <span className="text-zinc-400">Solid Box Fill</span>
                      <TvColorPicker
                        value={footprint.summaryBgColor ?? "#131722"}
                        onChange={(summaryBgColor) =>
                          updateIndicatorInstance(activeInstanceId, {
                            footprint: { summaryBgColor },
                          })
                        }
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between pl-2">
                    <span className="text-zinc-400">Border / Text colors</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-zinc-400">Border</span>
                      <TvColorPicker
                        value={footprint.summaryBorderColor ?? "#2a2e39"}
                        onChange={(summaryBorderColor) =>
                          updateIndicatorInstance(activeInstanceId, {
                            footprint: { summaryBorderColor },
                          })
                        }
                      />
                      <span className="text-[10px] text-zinc-400">Text</span>
                      <TvColorPicker
                        value={footprint.summaryTextColor ?? "#ffffff"}
                        onChange={(summaryTextColor) =>
                          updateIndicatorInstance(activeInstanceId, {
                            footprint: { summaryTextColor },
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pl-2">
                    <span className="text-zinc-400">Box Opacity (%)</span>
                    <NumericInput
                      value={footprint.summaryOpacity ?? 82}
                      min={15}
                      max={100}
                      onCommit={(val) =>
                        updateIndicatorInstance(activeInstanceId, {
                          footprint: { summaryOpacity: Math.round(val) },
                        })
                      }
                      className="w-20 rounded border px-2 py-1 font-mono text-[11px] text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>
                </>
              )}
            </>
          )}

          {/* =============================================================== */}
          {/* 1B. FOOTPRINT STATISTICS TABLE SETTINGS (BOTTOM GRID)           */}
          {/* =============================================================== */}
          {activeInstance.id === "footprint_table" && (
            <>
              <div className="text-[11px] text-zinc-400">
                Select rows to display in the bottom order flow table aligned
                under each candle:
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Total Volume</span>
                <ToggleSwitch
                  checked={footprintTable.showVolume}
                  onChange={(showVolume) =>
                    updateIndicatorInstance(activeInstanceId, {
                      footprintTable: { showVolume },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Buy Volume (Ask)</span>
                <ToggleSwitch
                  checked={footprintTable.showBuyVol}
                  onChange={(showBuyVol) =>
                    updateIndicatorInstance(activeInstanceId, {
                      footprintTable: { showBuyVol },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Sell Volume (Bid)</span>
                <ToggleSwitch
                  checked={footprintTable.showSellVol}
                  onChange={(showSellVol) =>
                    updateIndicatorInstance(activeInstanceId, {
                      footprintTable: { showSellVol },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Net Delta</span>
                <ToggleSwitch
                  checked={footprintTable.showDelta}
                  onChange={(showDelta) =>
                    updateIndicatorInstance(activeInstanceId, {
                      footprintTable: { showDelta },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Delta %</span>
                <ToggleSwitch
                  checked={footprintTable.showDeltaPct}
                  onChange={(showDeltaPct) =>
                    updateIndicatorInstance(activeInstanceId, {
                      footprintTable: { showDeltaPct },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Cumulative Delta (CVD)</span>
                <ToggleSwitch
                  checked={footprintTable.showCvd}
                  onChange={(showCvd) =>
                    updateIndicatorInstance(activeInstanceId, {
                      footprintTable: { showCvd },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Trades Count</span>
                <ToggleSwitch
                  checked={footprintTable.showTrades}
                  onChange={(showTrades) =>
                    updateIndicatorInstance(activeInstanceId, {
                      footprintTable: { showTrades },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div
                className="border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              />

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Positive / Negative colors
                </span>
                <div className="flex items-center gap-2">
                  <TvColorPicker
                    value={footprintTable.buyColor}
                    onChange={(buyColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprintTable: { buyColor },
                      })
                    }
                  />
                  <TvColorPicker
                    value={footprintTable.sellColor}
                    onChange={(sellColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprintTable: { sellColor },
                      })
                    }
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Extreme +Δ / -Δ highlight</span>
                <div className="flex items-center gap-2">
                  <TvColorPicker
                    value={footprintTable.extremeBuyColor}
                    onChange={(extremeBuyColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprintTable: { extremeBuyColor },
                      })
                    }
                  />
                  <TvColorPicker
                    value={footprintTable.extremeSellColor}
                    onChange={(extremeSellColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprintTable: { extremeSellColor },
                      })
                    }
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Cell Heatmap Opacity (%)</span>
                <NumericInput
                  value={footprintTable.opacity}
                  min={25}
                  max={100}
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      footprintTable: { opacity: Math.round(val) },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* 2. BIG TRADES SETTINGS                                          */}
          {/* =============================================================== */}
          {activeInstance.id === "big_trades" && (
            <>
              {btTab === "data" && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">Display range</span>
                    <select
                      value={bigTrades.displayRange ?? "recent_candles"}
                      onChange={(e) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: {
                            displayRange: e.target
                              .value as BigTradesDisplayRange,
                          },
                        })
                      }
                      className="w-48 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    >
                      <option value="recent_candles">
                        Last N candles (Clean)
                      </option>
                      <option value="current_session">
                        Current session (07:00 WIB)
                      </option>
                      <option value="all">All loaded history</option>
                    </select>
                  </div>

                  {(bigTrades.displayRange ?? "recent_candles") ===
                    "recent_candles" && (
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-300">
                        Visible recent candles
                      </span>
                      <NumericInput
                        value={bigTrades.lookbackCandles ?? 80}
                        min={5}
                        max={500}
                        onCommit={(val) =>
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: { lookbackCandles: Math.round(val) },
                          })
                        }
                        className="w-32 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                        style={inputStyle}
                      />
                    </div>
                  )}

                  <div
                    className="border-t pt-3"
                    style={{ borderColor: theme.uiBorder }}
                  />

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">Filter unit mode</span>
                    <select
                      value={bigTrades.inputMode}
                      onChange={(e) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: {
                            inputMode: e.target.value as BigTradesInputMode,
                          },
                        })
                      }
                      className="w-48 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    >
                      <option value="base">
                        Base Qty ({symbol.replace("USDT", "")})
                      </option>
                      <option value="quote_usd">Quote Value (USDT $)</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">Minimum trade size</span>
                    <NumericInput
                      value={bigTrades.filterMin}
                      min={0.0001}
                      onCommit={(val) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { filterMin: val },
                        })
                      }
                      className="w-32 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">
                      Max filter (0 = unlimited)
                    </span>
                    <NumericInput
                      value={bigTrades.filterMax}
                      min={0}
                      onCommit={(val) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { filterMax: val },
                        })
                      }
                      className="w-32 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">
                      Size scaling sensitivity (StdDev)
                    </span>
                    <NumericInput
                      value={bigTrades.stdDev}
                      min={0.5}
                      max={10}
                      onCommit={(val) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { stdDev: val },
                        })
                      }
                      className="w-32 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>
                </>
              )}

              {btTab === "plot" && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">Marker shape</span>
                    <select
                      value={bigTrades.marker}
                      onChange={(e) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: {
                            marker: e.target.value as BigTradesMarkerShape,
                          },
                        })
                      }
                      className="w-36 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    >
                      <option value="circle">Circle Bubble</option>
                      <option value="square">Square Block</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">
                      Ask (Buy) / Bid (Sell) colors
                    </span>
                    <div className="flex items-center gap-2">
                      <TvColorPicker
                        value={bigTrades.askColor}
                        onChange={(askColor) =>
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: { askColor },
                          })
                        }
                      />
                      <TvColorPicker
                        value={bigTrades.bidColor}
                        onChange={(bidColor) =>
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: { bidColor },
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">Hollow outline only</span>
                    <ToggleSwitch
                      checked={bigTrades.hollowFill}
                      onChange={(hollowFill) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { hollowFill },
                        })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">Min / Max radius (px)</span>
                    <div className="flex items-center gap-1.5">
                      <NumericInput
                        value={bigTrades.minSize}
                        min={3}
                        max={40}
                        onCommit={(val) =>
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: { minSize: Math.round(val) },
                          })
                        }
                        className="w-16 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                        style={inputStyle}
                      />
                      <NumericInput
                        value={bigTrades.maxSize}
                        min={6}
                        max={80}
                        onCommit={(val) =>
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: { maxSize: Math.round(val) },
                          })
                        }
                        className="w-16 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                        style={inputStyle}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">Volume label text</span>
                    <div className="flex items-center gap-2">
                      <TvColorPicker
                        value={bigTrades.textColor}
                        onChange={(textColor) =>
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: { textColor },
                          })
                        }
                      />
                      <ToggleSwitch
                        checked={bigTrades.showText}
                        onChange={(showText) =>
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: { showText },
                          })
                        }
                        accentColor={theme.uiAccent}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">
                      Hide text if larger than bubble
                    </span>
                    <ToggleSwitch
                      checked={bigTrades.plotTextOnlyInside}
                      onChange={(plotTextOnlyInside) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { plotTextOnlyInside },
                        })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">Hover detail tooltip</span>
                    <ToggleSwitch
                      checked={bigTrades.showTooltip ?? true}
                      onChange={(showTooltip) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { showTooltip },
                        })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-300">
                        Dot-matrix / ASCII render
                      </span>
                      <ToggleSwitch
                        checked={Boolean(bigTrades.asciiRender)}
                        onChange={(asciiRender) =>
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: { asciiRender },
                          })
                        }
                        accentColor={theme.uiAccent}
                      />
                    </div>
                    {bigTrades.asciiRender && (
                      <div className="flex items-center justify-between border-l border-zinc-800 pl-3">
                        <span className="text-xs text-zinc-400">
                          Ordered dither fade
                        </span>
                        <ToggleSwitch
                          checked={bigTrades.asciiDither ?? true}
                          onChange={(asciiDither) =>
                            updateIndicatorInstance(activeInstanceId, {
                              bigTrades: { asciiDither },
                            })
                          }
                          accentColor={theme.uiAccent}
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              {btTab === "zones" && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">
                      Extend horizontal liquidity zones
                    </span>
                    <ToggleSwitch
                      checked={bigTrades.enableZones}
                      onChange={(enableZones) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { enableZones },
                        })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">
                      Biggest trade per candle only
                    </span>
                    <ToggleSwitch
                      checked={bigTrades.biggestOnly}
                      onChange={(biggestOnly) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { biggestOnly },
                        })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">Zone Ask / Bid colors</span>
                    <div className="flex items-center gap-2">
                      <TvColorPicker
                        value={bigTrades.zoneAskColor}
                        onChange={(zoneAskColor) =>
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: { zoneAskColor },
                          })
                        }
                      />
                      <TvColorPicker
                        value={bigTrades.zoneBidColor}
                        onChange={(zoneBidColor) =>
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: { zoneBidColor },
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">
                      Zone length (bars, 0 = full right)
                    </span>
                    <NumericInput
                      value={bigTrades.zoneBars}
                      min={0}
                      max={200}
                      onCommit={(val) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { zoneBars: Math.round(val) },
                        })
                      }
                      className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">Zone opacity (%)</span>
                    <NumericInput
                      value={bigTrades.zoneOpacity}
                      min={5}
                      max={90}
                      onCommit={(val) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { zoneOpacity: Math.round(val) },
                        })
                      }
                      className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>
                </>
              )}
            </>
          )}

          {/* =============================================================== */}
          {/* 2B. ABSORPTION DETECTOR SETTINGS                                */}
          {/* =============================================================== */}
          {activeInstance.id === "absorption" && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Volume Multiplier (vs Rolling Avg)
                </span>
                <NumericInput
                  value={absorption.volumeMultiplier}
                  min={1.1}
                  max={10}
                  step="0.1"
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      absorption: { volumeMultiplier: val },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Min Delta Divergence Ratio
                </span>
                <NumericInput
                  value={absorption.minDeltaRatio}
                  min={0.01}
                  max={1}
                  step="0.05"
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      absorption: { minDeltaRatio: val },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Rolling Lookback Candles</span>
                <NumericInput
                  value={absorption.lookbackCandles}
                  min={5}
                  max={100}
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      absorption: { lookbackCandles: Math.round(val) },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Rejection Zone Height (%)</span>
                <NumericInput
                  value={absorption.zoneHeightPct}
                  min={10}
                  max={100}
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      absorption: { zoneHeightPct: Math.round(val) },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div
                className="border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              />

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Label Terminology</span>
                <select
                  value={absorption.labelStyle ?? "participant"}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      absorption: {
                        labelStyle: e.target.value as AbsorptionLabelStyle,
                      },
                    })
                  }
                  className="w-48 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                >
                  <option value="participant">Buyer / Seller Absorption</option>
                  <option value="direction">
                    Bullish / Bearish Absorption
                  </option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  {(absorption.labelStyle ?? "participant") === "participant"
                    ? "Buyer / Seller Absorption colors"
                    : "Bullish / Bearish Absorption colors"}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-zinc-400">
                    {(absorption.labelStyle ?? "participant") === "participant"
                      ? "Buyer"
                      : "Bull"}
                  </span>
                  <TvColorPicker
                    value={absorption.bullishColor}
                    onChange={(bullishColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        absorption: { bullishColor },
                      })
                    }
                  />
                  <span className="text-[10px] text-zinc-400">
                    {(absorption.labelStyle ?? "participant") === "participant"
                      ? "Seller"
                      : "Bear"}
                  </span>
                  <TvColorPicker
                    value={absorption.bearishColor}
                    onChange={(bearishColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        absorption: { bearishColor },
                      })
                    }
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Diamond Marker Size (px)</span>
                <NumericInput
                  value={absorption.markerSize}
                  min={3}
                  max={18}
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      absorption: { markerSize: Math.round(val) },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Show Strength Score Labels
                </span>
                <ToggleSwitch
                  checked={absorption.showScoreLabels ?? absorption.showLabels}
                  onChange={(showScoreLabels) =>
                    updateIndicatorInstance(activeInstanceId, {
                      absorption: {
                        showScoreLabels,
                        showLabels: showScoreLabels,
                      },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Hover Detail Tooltip</span>
                <ToggleSwitch
                  checked={absorption.showTooltip ?? false}
                  onChange={(showTooltip) =>
                    updateIndicatorInstance(activeInstanceId, {
                      absorption: { showTooltip },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">
                    Dot-matrix / ASCII render
                  </span>
                  <ToggleSwitch
                    checked={Boolean(absorption.asciiRender)}
                    onChange={(asciiRender) =>
                      updateIndicatorInstance(activeInstanceId, {
                        absorption: { asciiRender },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
                {absorption.asciiRender && (
                  <div className="flex items-center justify-between border-l border-zinc-800 pl-3">
                    <span className="text-xs text-zinc-400">
                      Ordered dither fade
                    </span>
                    <ToggleSwitch
                      checked={absorption.asciiDither ?? true}
                      onChange={(asciiDither) =>
                        updateIndicatorInstance(activeInstanceId, {
                          absorption: { asciiDither },
                        })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>
                )}
              </div>

              <div
                className="border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              />

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Project Rejection Zones</span>
                <ToggleSwitch
                  checked={absorption.enableZones}
                  onChange={(enableZones) =>
                    updateIndicatorInstance(activeInstanceId, {
                      absorption: { enableZones },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              {absorption.enableZones && (
                <>
                  <div className="flex items-center justify-between pl-2">
                    <span className="text-zinc-400">
                      Zone Extend Bars (0 = until tested)
                    </span>
                    <NumericInput
                      value={absorption.zoneBars}
                      min={0}
                      max={250}
                      onCommit={(val) =>
                        updateIndicatorInstance(activeInstanceId, {
                          absorption: { zoneBars: Math.round(val) },
                        })
                      }
                      className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between pl-2">
                    <span className="text-zinc-400">Zone Opacity (%)</span>
                    <NumericInput
                      value={absorption.zoneOpacity}
                      min={5}
                      max={80}
                      onCommit={(val) =>
                        updateIndicatorInstance(activeInstanceId, {
                          absorption: { zoneOpacity: Math.round(val) },
                        })
                      }
                      className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>
                </>
              )}
            </>
          )}

          {activeInstance.id === "liquidity_heatmap" && (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-zinc-300">Min Wall Size (USD)</span>
                  <p className="text-[10px] text-zinc-500">0 = Auto per pair</p>
                </div>
                <NumericInput
                  value={liquidityHeatmap.minWallUsd}
                  min={0}
                  max={100000000}
                  step="1000"
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      liquidityHeatmap: { minWallUsd: val },
                    })
                  }
                  className="w-28 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <span className="text-zinc-300">Price Bin Multiplier</span>
                  <p className="text-[10px] text-zinc-500">
                    0 = Auto × base tick
                  </p>
                </div>
                <NumericInput
                  value={liquidityHeatmap.binMultiplier}
                  min={0}
                  max={500}
                  step="1"
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      liquidityHeatmap: { binMultiplier: Math.round(val) },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Min Persistence (Bars)</span>
                <NumericInput
                  value={liquidityHeatmap.minPersistBars}
                  min={1}
                  max={50}
                  step="1"
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      liquidityHeatmap: { minPersistBars: Math.round(val) },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Max Wall Tracks</span>
                <NumericInput
                  value={liquidityHeatmap.maxTracks}
                  min={5}
                  max={200}
                  step="1"
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      liquidityHeatmap: { maxTracks: Math.round(val) },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div
                className="border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              />

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Bid / Ask Wall Colors</span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-zinc-400">Bid</span>
                  <TvColorPicker
                    value={liquidityHeatmap.bidColor}
                    onChange={(bidColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        liquidityHeatmap: { bidColor },
                      })
                    }
                  />
                  <span className="text-[10px] text-zinc-400">Ask</span>
                  <TvColorPicker
                    value={liquidityHeatmap.askColor}
                    onChange={(askColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        liquidityHeatmap: { askColor },
                      })
                    }
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Min / Max Opacity (%)</span>
                <div className="flex items-center gap-2">
                  <NumericInput
                    value={liquidityHeatmap.minOpacity}
                    min={5}
                    max={95}
                    step="5"
                    onCommit={(val) =>
                      updateIndicatorInstance(activeInstanceId, {
                        liquidityHeatmap: { minOpacity: Math.round(val) },
                      })
                    }
                    className="w-16 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                  />
                  <span className="text-xs text-zinc-500">–</span>
                  <NumericInput
                    value={liquidityHeatmap.maxOpacity}
                    min={10}
                    max={100}
                    step="5"
                    onCommit={(val) =>
                      updateIndicatorInstance(activeInstanceId, {
                        liquidityHeatmap: { maxOpacity: Math.round(val) },
                      })
                    }
                    className="w-16 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                  />
                </div>
              </div>

              <div
                className="border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              />

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Show Active Wall USD Tag</span>
                <ToggleSwitch
                  checked={liquidityHeatmap.showLabels}
                  onChange={(showLabels) =>
                    updateIndicatorInstance(activeInstanceId, {
                      liquidityHeatmap: { showLabels },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">
                    Show Pulled Wall Markers (×)
                  </span>
                  <ToggleSwitch
                    checked={liquidityHeatmap.showPulledMarkers}
                    onChange={(showPulledMarkers) =>
                      updateIndicatorInstance(activeInstanceId, {
                        liquidityHeatmap: { showPulledMarkers },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
                {liquidityHeatmap.showPulledMarkers && (
                  <div className="flex items-center justify-between border-l border-zinc-800 pl-3">
                    <span className="text-xs text-zinc-400">
                      Pulled Marker Fade (Bars)
                    </span>
                    <NumericInput
                      value={liquidityHeatmap.pulledFadeBars}
                      min={1}
                      max={50}
                      step="1"
                      onCommit={(val) =>
                        updateIndicatorInstance(activeInstanceId, {
                          liquidityHeatmap: {
                            pulledFadeBars: Math.round(val),
                          },
                        })
                      }
                      className="w-20 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>
                )}
              </div>

              <div
                className="border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              />

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">
                    Dot-matrix / ASCII render
                  </span>
                  <ToggleSwitch
                    checked={Boolean(liquidityHeatmap.asciiRender)}
                    onChange={(asciiRender) =>
                      updateIndicatorInstance(activeInstanceId, {
                        liquidityHeatmap: { asciiRender },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
                {liquidityHeatmap.asciiRender && (
                  <div className="flex items-center justify-between border-l border-zinc-800 pl-3">
                    <span className="text-xs text-zinc-400">
                      Ordered dither fade
                    </span>
                    <ToggleSwitch
                      checked={liquidityHeatmap.asciiDither ?? true}
                      onChange={(asciiDither) =>
                        updateIndicatorInstance(activeInstanceId, {
                          liquidityHeatmap: { asciiDither },
                        })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>
                )}
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* 3. AUTO VOLUME PROFILE SETTINGS                                 */}
          {/* =============================================================== */}
          {activeInstance.id === "volume_profile" && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Session Period</span>
                <select
                  value={volumeProfile.period}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      volumeProfile: {
                        period: e.target.value as VolumeProfilePeriod,
                      },
                    })
                  }
                  className="w-48 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                >
                  <option value="daily">Daily (00:00 UTC / 07:00 WIB)</option>
                  <option value="weekly">Weekly (Monday Reset)</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Display Mode</span>
                <select
                  value={volumeProfile.displayMode}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      volumeProfile: {
                        displayMode: e.target.value as VolumeProfileDisplayMode,
                      },
                    })
                  }
                  className="w-48 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                >
                  <option value="volume_delta_side">Delta | Volume</option>
                  <option value="volume">Total Volume (Up/Down)</option>
                  <option value="bid_ask">Bid | Ask Split</option>
                  <option value="delta">Net Delta Profile</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Histogram Alignment</span>
                <select
                  value={volumeProfile.align}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      volumeProfile: {
                        align: e.target.value as VolumeProfileAlign,
                      },
                    })
                  }
                  className="w-48 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                >
                  <option value="left">Left of Session</option>
                  <option value="right">Right of Session</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Anchor Active Session to Right Edge
                </span>
                <ToggleSwitch
                  checked={volumeProfile.anchorActiveRight ?? false}
                  onChange={(anchorActiveRight) =>
                    updateIndicatorInstance(activeInstanceId, {
                      volumeProfile: { anchorActiveRight },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              {(() => {
                const vpBaseTick = getSymbolBaseTick(symbol);
                const currentRows =
                  volumeProfile.ticksPerRow ??
                  Math.max(
                    1,
                    Math.round(
                      (volumeProfile.tickSize ||
                        vpBaseTick * getDefaultVpTicksPerRow(symbol)) /
                        vpBaseTick,
                    ),
                  );
                const computedStep = Number(
                  (vpBaseTick * currentRows).toPrecision(6),
                );
                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex flex-col">
                        <span className="text-zinc-300">Ticks Per Row</span>
                        <span className="font-mono text-[10px] text-zinc-500">
                          Step: {computedStep} / row
                        </span>
                      </div>
                      <NumericInput
                        value={currentRows}
                        min={1}
                        max={5000}
                        step="1"
                        onCommit={(val) =>
                          updateIndicatorInstance(activeInstanceId, {
                            volumeProfile: {
                              ticksPerRow: Math.max(1, Math.round(val)),
                            },
                          })
                        }
                        className="w-28 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                        style={inputStyle}
                      />
                    </div>
                    <div className="flex justify-end gap-1.5">
                      {getQuickVpTicksPerRow().map((rows) => {
                        const isSelected = currentRows === rows;
                        return (
                          <button
                            key={rows}
                            type="button"
                            onClick={() =>
                              updateIndicatorInstance(activeInstanceId, {
                                volumeProfile: { ticksPerRow: rows },
                              })
                            }
                            className="rounded border px-2 py-0.5 font-mono text-[11px] font-medium transition-colors"
                            style={{
                              backgroundColor: isSelected
                                ? theme.uiAccent
                                : theme.uiElevated,
                              borderColor: isSelected
                                ? theme.uiAccent
                                : theme.uiBorder,
                              color: isSelected ? "#ffffff" : "#d4d4d8",
                            }}
                          >
                            {rows}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Width % / Value Area %</span>
                <div className="flex items-center gap-1.5">
                  <NumericInput
                    value={volumeProfile.widthPct}
                    min={15}
                    max={85}
                    onCommit={(val) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { widthPct: Math.round(val) },
                      })
                    }
                    className="w-16 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                    title="Profile width percentage"
                  />
                  <NumericInput
                    value={volumeProfile.valueAreaPct}
                    min={50}
                    max={90}
                    onCommit={(val) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { valueAreaPct: Math.round(val) },
                      })
                    }
                    className="w-16 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                    title="Value Area percentage (default 70%)"
                  />
                </div>
              </div>

              <div
                className="border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              />

              {/* POC Line Settings */}
              <div className="flex items-center justify-between">
                <span className="text-zinc-300">POC Line</span>
                <div className="flex items-center gap-1.5">
                  <TvColorPicker
                    value={volumeProfile.pocColor}
                    onChange={(pocColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { pocColor },
                      })
                    }
                  />
                  <select
                    disabled={!volumeProfile.showPoc}
                    value={volumeProfile.pocLineStyle ?? "solid"}
                    onChange={(e) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: {
                          pocLineStyle: e.target.value as LineStyleType,
                        },
                      })
                    }
                    className="rounded border px-1.5 py-1 text-[11px] text-zinc-100 outline-none disabled:opacity-40"
                    style={inputStyle}
                  >
                    <option value="solid">Solid</option>
                    <option value="dashed">Dashed</option>
                    <option value="dotted">Dotted</option>
                  </select>
                  <NumericInput
                    disabled={!volumeProfile.showPoc}
                    value={volumeProfile.pocLineWidth ?? 2}
                    min={1}
                    max={5}
                    onCommit={(val) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { pocLineWidth: Math.round(val) },
                      })
                    }
                    className="w-11 rounded border px-1.5 py-1 font-mono text-[11px] text-zinc-100 outline-none disabled:opacity-40"
                    style={inputStyle}
                    title="POC line width"
                  />
                  <ToggleSwitch
                    checked={volumeProfile.showPoc}
                    onChange={(showPoc) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { showPoc },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Extend Naked POC (nPOC) until touched
                </span>
                <ToggleSwitch
                  checked={volumeProfile.extendNakedPoc}
                  onChange={(extendNakedPoc) =>
                    updateIndicatorInstance(activeInstanceId, {
                      volumeProfile: { extendNakedPoc },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              {/* Session VWAP Line Settings */}
              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Session VWAP Line</span>
                <div className="flex items-center gap-1.5">
                  <TvColorPicker
                    value={volumeProfile.vwapColor ?? "#a855f7"}
                    onChange={(vwapColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { vwapColor },
                      })
                    }
                  />
                  <select
                    disabled={!(volumeProfile.showVwap ?? true)}
                    value={volumeProfile.vwapLineStyle ?? "solid"}
                    onChange={(e) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: {
                          vwapLineStyle: e.target.value as LineStyleType,
                        },
                      })
                    }
                    className="rounded border px-1.5 py-1 text-[11px] text-zinc-100 outline-none disabled:opacity-40"
                    style={inputStyle}
                  >
                    <option value="solid">Solid</option>
                    <option value="dashed">Dashed</option>
                    <option value="dotted">Dotted</option>
                  </select>
                  <NumericInput
                    disabled={!(volumeProfile.showVwap ?? true)}
                    value={volumeProfile.vwapLineWidth ?? 2}
                    min={1}
                    max={5}
                    onCommit={(val) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { vwapLineWidth: Math.round(val) },
                      })
                    }
                    className="w-11 rounded border px-1.5 py-1 font-mono text-[11px] text-zinc-100 outline-none disabled:opacity-40"
                    style={inputStyle}
                  />
                  <ToggleSwitch
                    checked={volumeProfile.showVwap ?? true}
                    onChange={(showVwap) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { showVwap },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
              </div>

              {/* VWAP Only on Histogram & Extend Naked VWAP */}
              {(volumeProfile.showVwap ?? true) && (
                <>
                  <div className="flex items-center justify-between pl-2">
                    <span className="text-zinc-400">
                      VWAP Only on Histogram
                    </span>
                    <ToggleSwitch
                      checked={volumeProfile.vwapHistogramOnly ?? false}
                      onChange={(vwapHistogramOnly) =>
                        updateIndicatorInstance(activeInstanceId, {
                          volumeProfile: { vwapHistogramOnly },
                        })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>

                  {!(volumeProfile.vwapHistogramOnly ?? false) && (
                    <div className="flex items-center justify-between pl-2">
                      <span className="text-zinc-400">
                        Extend Naked VWAP until touched
                      </span>
                      <ToggleSwitch
                        checked={volumeProfile.extendNakedVwap ?? false}
                        onChange={(extendNakedVwap) =>
                          updateIndicatorInstance(activeInstanceId, {
                            volumeProfile: { extendNakedVwap },
                          })
                        }
                        accentColor={theme.uiAccent}
                      />
                    </div>
                  )}
                </>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">
                    Dot-matrix / ASCII render
                  </span>
                  <ToggleSwitch
                    checked={Boolean(volumeProfile.asciiRender)}
                    onChange={(asciiRender) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { asciiRender },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
                {volumeProfile.asciiRender && (
                  <div className="flex items-center justify-between border-l border-zinc-800 pl-3">
                    <span className="text-xs text-zinc-400">
                      Ordered dither fade
                    </span>
                    <ToggleSwitch
                      checked={volumeProfile.asciiDither ?? true}
                      onChange={(asciiDither) =>
                        updateIndicatorInstance(activeInstanceId, {
                          volumeProfile: { asciiDither },
                        })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>
                )}
              </div>

              {/* HVN & LVN Nodes */}
              <div className="flex items-center justify-between">
                <span className="text-zinc-300">HVN / LVN Nodes</span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-zinc-400">HVN</span>
                  <TvColorPicker
                    value={volumeProfile.hvnColor ?? "#22c55e"}
                    onChange={(hvnColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { hvnColor },
                      })
                    }
                  />
                  <ToggleSwitch
                    checked={volumeProfile.showHvn ?? false}
                    onChange={(showHvn) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { showHvn },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                  <span className="text-[10px] text-zinc-400">LVN</span>
                  <TvColorPicker
                    value={volumeProfile.lvnColor ?? "#ef4444"}
                    onChange={(lvnColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { lvnColor },
                      })
                    }
                  />
                  <ToggleSwitch
                    checked={volumeProfile.showLvn ?? false}
                    onChange={(showLvn) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { showLvn },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
              </div>

              {(volumeProfile.showHvn || volumeProfile.showLvn) && (
                <>
                  <div className="flex items-center justify-between pl-2">
                    <span className="text-zinc-400">
                      Node Sensitivity (10-90)
                    </span>
                    <NumericInput
                      value={volumeProfile.nodeSensitivity ?? 50}
                      min={10}
                      max={90}
                      onCommit={(val) =>
                        updateIndicatorInstance(activeInstanceId, {
                          volumeProfile: { nodeSensitivity: Math.round(val) },
                        })
                      }
                      className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>
                </>
              )}

              {/* VAH & VAL Line Settings */}
              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Show Value Area Lines</span>
                <ToggleSwitch
                  checked={volumeProfile.showValueArea}
                  onChange={(showValueArea) =>
                    updateIndicatorInstance(activeInstanceId, {
                      volumeProfile: { showValueArea },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              {volumeProfile.showValueArea && (
                <>
                  <div className="flex items-center justify-between pl-2">
                    <span className="text-zinc-400">VAH Line</span>
                    <div className="flex items-center gap-1.5">
                      <TvColorPicker
                        value={volumeProfile.vahColor}
                        onChange={(vahColor) =>
                          updateIndicatorInstance(activeInstanceId, {
                            volumeProfile: { vahColor },
                          })
                        }
                      />
                      <select
                        value={volumeProfile.vahLineStyle ?? "dashed"}
                        onChange={(e) =>
                          updateIndicatorInstance(activeInstanceId, {
                            volumeProfile: {
                              vahLineStyle: e.target.value as LineStyleType,
                            },
                          })
                        }
                        className="rounded border px-1.5 py-1 text-[11px] text-zinc-100 outline-none"
                        style={inputStyle}
                      >
                        <option value="solid">Solid</option>
                        <option value="dashed">Dashed</option>
                        <option value="dotted">Dotted</option>
                      </select>
                      <NumericInput
                        value={volumeProfile.vahLineWidth ?? 1}
                        min={1}
                        max={5}
                        onCommit={(val) =>
                          updateIndicatorInstance(activeInstanceId, {
                            volumeProfile: { vahLineWidth: Math.round(val) },
                          })
                        }
                        className="w-11 rounded border px-1.5 py-1 font-mono text-[11px] text-zinc-100 outline-none"
                        style={inputStyle}
                        title="VAH line width"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pl-2">
                    <span className="text-zinc-400">VAL Line</span>
                    <div className="flex items-center gap-1.5">
                      <TvColorPicker
                        value={volumeProfile.valColor}
                        onChange={(valColor) =>
                          updateIndicatorInstance(activeInstanceId, {
                            volumeProfile: { valColor },
                          })
                        }
                      />
                      <select
                        value={volumeProfile.valLineStyle ?? "dashed"}
                        onChange={(e) =>
                          updateIndicatorInstance(activeInstanceId, {
                            volumeProfile: {
                              valLineStyle: e.target.value as LineStyleType,
                            },
                          })
                        }
                        className="rounded border px-1.5 py-1 text-[11px] text-zinc-100 outline-none"
                        style={inputStyle}
                      >
                        <option value="solid">Solid</option>
                        <option value="dashed">Dashed</option>
                        <option value="dotted">Dotted</option>
                      </select>
                      <NumericInput
                        value={volumeProfile.valLineWidth ?? 1}
                        min={1}
                        max={5}
                        onCommit={(val) =>
                          updateIndicatorInstance(activeInstanceId, {
                            volumeProfile: { valLineWidth: Math.round(val) },
                          })
                        }
                        className="w-11 rounded border px-1.5 py-1 font-mono text-[11px] text-zinc-100 outline-none"
                        style={inputStyle}
                        title="VAL line width"
                      />
                    </div>
                  </div>
                </>
              )}

              <div
                className="border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              />

              {/* Volume & Value Area Fill Colors */}
              {volumeProfile.displayMode === "volume" && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">
                    Split Up / Down Volume colors
                  </span>
                  <ToggleSwitch
                    checked={volumeProfile.splitUpDown ?? true}
                    onChange={(splitUpDown) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { splitUpDown },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
              )}

              {volumeProfile.displayMode === "volume" &&
              (volumeProfile.splitUpDown ?? true) ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">
                      Up / Down Volume (outside VA)
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-zinc-400">Up</span>
                      <TvColorPicker
                        value={volumeProfile.upVolumeColor ?? "#26a69a"}
                        onChange={(upVolumeColor) =>
                          updateIndicatorInstance(activeInstanceId, {
                            volumeProfile: { upVolumeColor },
                          })
                        }
                      />
                      <span className="text-[10px] text-zinc-400">Down</span>
                      <TvColorPicker
                        value={volumeProfile.downVolumeColor ?? "#ef5350"}
                        onChange={(downVolumeColor) =>
                          updateIndicatorInstance(activeInstanceId, {
                            volumeProfile: { downVolumeColor },
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">
                      Value Area Up / Value Area Down
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-zinc-400">VA Up</span>
                      <TvColorPicker
                        value={volumeProfile.vaUpColor ?? "#00e676"}
                        onChange={(vaUpColor) =>
                          updateIndicatorInstance(activeInstanceId, {
                            volumeProfile: { vaUpColor },
                          })
                        }
                      />
                      <span className="text-[10px] text-zinc-400">VA Dn</span>
                      <TvColorPicker
                        value={volumeProfile.vaDownColor ?? "#ff5252"}
                        onChange={(vaDownColor) =>
                          updateIndicatorInstance(activeInstanceId, {
                            volumeProfile: { vaDownColor },
                          })
                        }
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">
                    Volume / Value Area fill colors
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-zinc-400">Vol</span>
                    <TvColorPicker
                      value={volumeProfile.volumeColor}
                      onChange={(volumeColor) =>
                        updateIndicatorInstance(activeInstanceId, {
                          volumeProfile: { volumeColor },
                        })
                      }
                    />
                    <span className="text-[10px] text-zinc-400">VA</span>
                    <TvColorPicker
                      value={volumeProfile.vaVolumeColor}
                      onChange={(vaVolumeColor) =>
                        updateIndicatorInstance(activeInstanceId, {
                          volumeProfile: { vaVolumeColor },
                        })
                      }
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Ask (+Δ) / Bid (-Δ) colors
                </span>
                <div className="flex items-center gap-2">
                  <TvColorPicker
                    value={volumeProfile.buyColor}
                    onChange={(buyColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { buyColor },
                      })
                    }
                  />
                  <TvColorPicker
                    value={volumeProfile.sellColor}
                    onChange={(sellColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { sellColor },
                      })
                    }
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Fill Opacity (%)</span>
                <NumericInput
                  value={volumeProfile.opacity}
                  min={10}
                  max={95}
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      volumeProfile: { opacity: Math.round(val) },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Show POC / VAH / VAL price tags
                </span>
                <ToggleSwitch
                  checked={volumeProfile.showLabels}
                  onChange={(showLabels) =>
                    updateIndicatorInstance(activeInstanceId, {
                      volumeProfile: { showLabels },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">
                    Dot-matrix / ASCII render
                  </span>
                  <ToggleSwitch
                    checked={Boolean(volumeProfile.asciiRender)}
                    onChange={(asciiRender) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { asciiRender },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
                {volumeProfile.asciiRender && (
                  <div className="flex items-center justify-between border-l border-zinc-800 pl-3">
                    <span className="text-xs text-zinc-400">
                      Ordered dither fade
                    </span>
                    <ToggleSwitch
                      checked={volumeProfile.asciiDither ?? true}
                      onChange={(asciiDither) =>
                        updateIndicatorInstance(activeInstanceId, {
                          volumeProfile: { asciiDither },
                        })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Histogram Color Mode</span>
                <select
                  value={volumeProfile.colorMode ?? "buy_sell"}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      volumeProfile: {
                        colorMode: e.target.value as VolumeProfileColorMode,
                      },
                    })
                  }
                  className="w-48 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                >
                  <option value="buy_sell">Split Buy / Sell</option>
                  <option value="net_delta">Net Delta Intensity</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Outside VA Opacity (%)</span>
                <NumericInput
                  value={volumeProfile.outsideVaOpacity ?? 24}
                  min={5}
                  max={95}
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      volumeProfile: { outsideVaOpacity: Math.round(val) },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* 4. AUTO VWAP SETTINGS                                           */}
          {/* =============================================================== */}
          {activeInstance.id === "vwap" && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Anchor Period</span>
                <select
                  value={vwap.period}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      vwap: { period: e.target.value as VwapPeriod },
                    })
                  }
                  className="w-48 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                >
                  <option value="daily">Daily (00:00 UTC / 07:00 WIB)</option>
                  <option value="weekly">Weekly (Monday Reset)</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Price Source</span>
                <select
                  value={vwap.source}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      vwap: { source: e.target.value as VwapSource },
                    })
                  }
                  className="w-48 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                >
                  <option value="hlc3">HLC3 (Typical Price)</option>
                  <option value="ohlc4">OHLC4</option>
                  <option value="close">Close</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">VWAP Line Color & Width</span>
                <div className="flex items-center gap-2">
                  <TvColorPicker
                    value={vwap.vwapColor}
                    onChange={(vwapColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        vwap: { vwapColor },
                      })
                    }
                  />
                  <NumericInput
                    value={vwap.lineWidth}
                    min={1}
                    max={5}
                    onCommit={(val) =>
                      updateIndicatorInstance(activeInstanceId, {
                        vwap: { lineWidth: Math.round(val) },
                      })
                    }
                    className="w-16 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                  />
                </div>
              </div>

              <div
                className="border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              />

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  ±1σ Standard Deviation Band
                </span>
                <div className="flex items-center gap-2">
                  <TvColorPicker
                    value={vwap.std1Color}
                    onChange={(std1Color) =>
                      updateIndicatorInstance(activeInstanceId, {
                        vwap: { std1Color },
                      })
                    }
                  />
                  <ToggleSwitch
                    checked={vwap.showStd1}
                    onChange={(showStd1) =>
                      updateIndicatorInstance(activeInstanceId, {
                        vwap: { showStd1 },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  ±2σ Standard Deviation Band
                </span>
                <div className="flex items-center gap-2">
                  <TvColorPicker
                    value={vwap.std2Color}
                    onChange={(std2Color) =>
                      updateIndicatorInstance(activeInstanceId, {
                        vwap: { std2Color },
                      })
                    }
                  />
                  <ToggleSwitch
                    checked={vwap.showStd2}
                    onChange={(showStd2) =>
                      updateIndicatorInstance(activeInstanceId, {
                        vwap: { showStd2 },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Bands Shading Fill (%)</span>
                <div className="flex items-center gap-2">
                  <NumericInput
                    disabled={!vwap.showBandsFill}
                    value={vwap.fillOpacity}
                    min={2}
                    max={40}
                    onCommit={(val) =>
                      updateIndicatorInstance(activeInstanceId, {
                        vwap: { fillOpacity: Math.round(val) },
                      })
                    }
                    className="w-16 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none disabled:opacity-40"
                    style={inputStyle}
                  />
                  <ToggleSwitch
                    checked={vwap.showBandsFill}
                    onChange={(showBandsFill) =>
                      updateIndicatorInstance(activeInstanceId, {
                        vwap: { showBandsFill },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* 5. VOLUME DELTA HISTOGRAM SETTINGS                              */}
          {/* =============================================================== */}
          {activeInstance.id === "delta" && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Show Delta Bars</span>
                <ToggleSwitch
                  checked={delta.showHistogram ?? true}
                  onChange={(showHistogram) =>
                    updateIndicatorInstance(activeInstanceId, {
                      delta: { showHistogram },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Positive / Negative Delta</span>
                <div className="flex items-center gap-2">
                  <TvColorPicker
                    value={delta.upColor}
                    onChange={(upColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        delta: { upColor },
                      })
                    }
                  />
                  <TvColorPicker
                    value={delta.downColor}
                    onChange={(downColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        delta: { downColor },
                      })
                    }
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Bar Opacity (%)</span>
                <NumericInput
                  value={delta.opacity}
                  min={15}
                  max={100}
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      delta: { opacity: Math.round(val) },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">
                    Dot-matrix / ASCII render
                  </span>
                  <ToggleSwitch
                    checked={Boolean(delta.asciiRender)}
                    onChange={(asciiRender) =>
                      updateIndicatorInstance(activeInstanceId, {
                        delta: { asciiRender },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
                {delta.asciiRender && (
                  <div className="flex items-center justify-between border-l border-zinc-800 pl-3">
                    <span className="text-xs text-zinc-400">
                      Ordered dither fade
                    </span>
                    <ToggleSwitch
                      checked={delta.asciiDither ?? true}
                      onChange={(asciiDither) =>
                        updateIndicatorInstance(activeInstanceId, {
                          delta: { asciiDither },
                        })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>
                )}
              </div>

              <div
                className="my-1 h-px w-full"
                style={{ backgroundColor: theme.uiBorder }}
              />

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Show CVD Line</span>
                <ToggleSwitch
                  checked={Boolean(delta.showCvdLine)}
                  onChange={(showCvdLine) =>
                    updateIndicatorInstance(activeInstanceId, {
                      delta: { showCvdLine },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">CVD Line Color</span>
                <TvColorPicker
                  value={delta.cvdColor ?? "#f59e0b"}
                  onChange={(cvdColor) =>
                    updateIndicatorInstance(activeInstanceId, {
                      delta: { cvdColor },
                    })
                  }
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Reset CVD per Session (UTC)
                </span>
                <ToggleSwitch
                  checked={Boolean(delta.cvdSessionReset)}
                  onChange={(cvdSessionReset) =>
                    updateIndicatorInstance(activeInstanceId, {
                      delta: { cvdSessionReset },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* 6. OPEN INTEREST & OI DELTA SETTINGS                            */}
          {/* =============================================================== */}
          {activeInstance.id === "open_interest" && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Display Mode</span>
                <select
                  value={openInterest.displayMode}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      openInterest: {
                        displayMode: e.target
                          .value as OpenInterestSettings["displayMode"],
                      },
                    })
                  }
                  className="w-52 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                >
                  <option value="delta_histogram">OI Delta Histogram</option>
                  <option value="oi_line">Total Open Interest Line</option>
                  <option value="both">Both (Delta + Total Line)</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Value Unit</span>
                <select
                  value={openInterest.unit}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      openInterest: {
                        unit: e.target.value as OpenInterestSettings["unit"],
                      },
                    })
                  }
                  className="w-52 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                >
                  <option
                    value={
                      DEFAULT_OPEN_INTEREST_SETTINGS.unit !== "usdt"
                        ? DEFAULT_OPEN_INTEREST_SETTINGS.unit
                        : "contracts"
                    }
                  >
                    Contracts ({symbol.replace("USDT", "")})
                  </option>
                  <option value="usdt">Notional Value (USDT $)</option>
                </select>
              </div>

              <div
                className="border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              />

              {openInterest.displayMode !== "oi_line" && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">
                    Positive (+Δ) / Negative (-Δ) OI
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-zinc-400">+OI</span>
                    <TvColorPicker
                      value={openInterest.positiveColor}
                      onChange={(positiveColor) =>
                        updateIndicatorInstance(activeInstanceId, {
                          openInterest: { positiveColor },
                        })
                      }
                    />
                    <span className="text-[10px] text-zinc-400">-OI</span>
                    <TvColorPicker
                      value={openInterest.negativeColor}
                      onChange={(negativeColor) =>
                        updateIndicatorInstance(activeInstanceId, {
                          openInterest: { negativeColor },
                        })
                      }
                    />
                  </div>
                </div>
              )}

              {openInterest.displayMode !== "delta_histogram" && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">Total OI Line Color</span>
                  <TvColorPicker
                    value={openInterest.lineColor}
                    onChange={(lineColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        openInterest: { lineColor },
                      })
                    }
                  />
                </div>
              )}
            </>
          )}

          {/* =============================================================== */}
          {/* 7. FORCED LIQUIDATIONS (!forceOrder@arr) SETTINGS               */}
          {/* =============================================================== */}
          {activeInstance.id === "liquidations" && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">
                    Min Liquidation Size (USDT $)
                  </span>
                  <NumericInput
                    value={liquidations.minNotionalUsd}
                    min={0}
                    onCommit={(val) =>
                      updateIndicatorInstance(activeInstanceId, {
                        liquidations: { minNotionalUsd: val },
                      })
                    }
                    className="w-32 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                  />
                </div>
                <div className="flex justify-end gap-1.5">
                  {[10000, 25000, 50000, 100000, 250000].map((preset) => {
                    const isSelected =
                      Math.abs(liquidations.minNotionalUsd - preset) < 1e-6;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() =>
                          updateIndicatorInstance(activeInstanceId, {
                            liquidations: { minNotionalUsd: preset },
                          })
                        }
                        className="rounded border px-2 py-0.5 font-mono text-[11px] font-medium transition-colors"
                        style={{
                          backgroundColor: isSelected
                            ? theme.uiAccent
                            : theme.uiElevated,
                          borderColor: isSelected
                            ? theme.uiAccent
                            : theme.uiBorder,
                          color: isSelected ? "#ffffff" : "#d4d4d8",
                        }}
                      >
                        ${preset / 1000}k
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                className="border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              />

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Marker Shape</span>
                <select
                  value={liquidations.markerShape}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      liquidations: {
                        markerShape: e.target
                          .value as LiquidationsSettings["markerShape"],
                      },
                    })
                  }
                  className="w-48 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                >
                  <option value="diamond">Diamond</option>
                  <option value="triangle">Triangle (Directional)</option>
                  <option value="circle">Circle</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Long Liq / Short Liq colors
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-zinc-400">Long</span>
                  <TvColorPicker
                    value={liquidations.longLiqColor}
                    onChange={(longLiqColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        liquidations: { longLiqColor },
                      })
                    }
                  />
                  <span className="text-[10px] text-zinc-400">Short</span>
                  <TvColorPicker
                    value={liquidations.shortLiqColor}
                    onChange={(shortLiqColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        liquidations: { shortLiqColor },
                      })
                    }
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Scale marker by liquidation size
                </span>
                <ToggleSwitch
                  checked={liquidations.sizeByVolume}
                  onChange={(sizeByVolume) =>
                    updateIndicatorInstance(activeInstanceId, {
                      liquidations: { sizeByVolume },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Show Notional Labels ($)</span>
                <ToggleSwitch
                  checked={liquidations.showLabels}
                  onChange={(showLabels) =>
                    updateIndicatorInstance(activeInstanceId, {
                      liquidations: { showLabels },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>
            </>
          )}
          {activeInstance.id === "delta_exhaustion" && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Enable Delta Divergence</span>
                <ToggleSwitch
                  checked={deltaExhaustion.enableDivergence}
                  onChange={(enableDivergence) =>
                    updateIndicatorInstance(activeInstanceId, {
                      deltaExhaustion: { enableDivergence },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Enable Aggressive Exhaustion
                </span>
                <ToggleSwitch
                  checked={deltaExhaustion.enableExhaustion}
                  onChange={(enableExhaustion) =>
                    updateIndicatorInstance(activeInstanceId, {
                      deltaExhaustion: { enableExhaustion },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div
                className="border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              />

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Swing Lookback (Bars)</span>
                <NumericInput
                  value={deltaExhaustion.swingLookback}
                  min={2}
                  max={50}
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      deltaExhaustion: { swingLookback: Math.round(val) },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Min Divergence Delta (%)</span>
                <NumericInput
                  value={deltaExhaustion.minDeltaPct}
                  min={1}
                  max={100}
                  step="0.5"
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      deltaExhaustion: { minDeltaPct: val },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Exhaustion Wick Zone (%)</span>
                <NumericInput
                  value={deltaExhaustion.exhaustionZonePct}
                  min={5}
                  max={80}
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      deltaExhaustion: { exhaustionZonePct: Math.round(val) },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Max Tip Volume Ratio</span>
                <NumericInput
                  value={deltaExhaustion.maxTipVolumeRatio}
                  min={0.05}
                  max={1}
                  step="0.05"
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      deltaExhaustion: { maxTipVolumeRatio: val },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div
                className="border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              />

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Bullish / Bearish colors</span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-zinc-400">Bull</span>
                  <TvColorPicker
                    value={deltaExhaustion.bullishColor}
                    onChange={(bullishColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        deltaExhaustion: { bullishColor },
                      })
                    }
                  />
                  <span className="text-[10px] text-zinc-400">Bear</span>
                  <TvColorPicker
                    value={deltaExhaustion.bearishColor}
                    onChange={(bearishColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        deltaExhaustion: { bearishColor },
                      })
                    }
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Triangle Marker Size (px)</span>
                <NumericInput
                  value={deltaExhaustion.markerSize}
                  min={3}
                  max={18}
                  onCommit={(val) =>
                    updateIndicatorInstance(activeInstanceId, {
                      deltaExhaustion: { markerSize: Math.round(val) },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Show Tag Labels (DIV / EXH)
                </span>
                <ToggleSwitch
                  checked={deltaExhaustion.showLabels}
                  onChange={(showLabels) =>
                    updateIndicatorInstance(activeInstanceId, {
                      deltaExhaustion: { showLabels },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Hover Detail Tooltip</span>
                <ToggleSwitch
                  checked={deltaExhaustion.showTooltip ?? true}
                  onChange={(showTooltip) =>
                    updateIndicatorInstance(activeInstanceId, {
                      deltaExhaustion: { showTooltip },
                    })
                  }
                  accentColor={theme.uiAccent}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">
                    Dot-matrix / ASCII render
                  </span>
                  <ToggleSwitch
                    checked={Boolean(deltaExhaustion.asciiRender)}
                    onChange={(asciiRender) =>
                      updateIndicatorInstance(activeInstanceId, {
                        deltaExhaustion: { asciiRender },
                      })
                    }
                    accentColor={theme.uiAccent}
                  />
                </div>
                {deltaExhaustion.asciiRender && (
                  <div className="flex items-center justify-between border-l border-zinc-800 pl-3">
                    <span className="text-xs text-zinc-400">
                      Ordered dither fade
                    </span>
                    <ToggleSwitch
                      checked={deltaExhaustion.asciiDither ?? true}
                      onChange={(asciiDither) =>
                        updateIndicatorInstance(activeInstanceId, {
                          deltaExhaustion: { asciiDither },
                        })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between border-t px-4 py-3"
          style={{ borderColor: theme.uiBorder }}
        >
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/5 hover:text-white"
            style={{
              backgroundColor: theme.uiElevated,
              borderColor: theme.uiBorder,
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="rounded border px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/5 hover:text-white"
              style={{
                backgroundColor: theme.uiElevated,
                borderColor: theme.uiBorder,
              }}
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="rounded px-4 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
              style={{
                backgroundColor: theme.uiAccent,
                color: "var(--tsh-accent-fg, #ffffff)",
              }}
            >
              Apply
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
