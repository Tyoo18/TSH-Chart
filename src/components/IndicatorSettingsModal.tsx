import React, { useEffect, useRef, useState } from "react";
import { RotateCcw, X } from "lucide-react";
import {
  DEFAULT_BIG_TRADES_SETTINGS,
  DEFAULT_DELTA_SETTINGS,
  DEFAULT_FOOTPRINT_SETTINGS,
  DEFAULT_VOLUME_PROFILE_SETTINGS,
  DEFAULT_VWAP_SETTINGS,
  getQuickTicks,
  useTerminalStore,
} from "../store/useTerminalStore";
import type {
  BigTradesInputMode,
  BigTradesMarkerShape,
  FootprintBarStyle,
  FootprintDisplayMode,
  FootprintPosition,
  FootprintSummaryPosition,
  IndicatorInstance,
  VolumeProfileAlign,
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

  const quickTicks = getQuickTicks(
    symbol,
    activeInstance.footprint?.tickSize ??
      activeInstance.volumeProfile?.tickSize,
  );

  const footprint = {
    ...DEFAULT_FOOTPRINT_SETTINGS,
    ...(activeInstance.footprint ?? {}),
  };

  const bigTrades = {
    ...DEFAULT_BIG_TRADES_SETTINGS,
    ...(activeInstance.bigTrades ?? {}),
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
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-zinc-200">
                    Tick Size (Row Grouping)
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0.00001"
                    value={footprint.tickSize}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (Number.isFinite(val) && val > 0) {
                        updateIndicatorInstance(activeInstanceId, {
                          footprint: { tickSize: val },
                        });
                      }
                    }}
                    className="w-28 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                  />
                </div>
                <div className="flex justify-end gap-1.5">
                  {quickTicks.map((tick) => {
                    const isSelected =
                      Math.abs(footprint.tickSize - tick) < 1e-8;
                    return (
                      <button
                        key={tick}
                        type="button"
                        onClick={() =>
                          updateIndicatorInstance(activeInstanceId, {
                            footprint: { tickSize: tick },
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
                        {tick}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                className="border-t pt-3.5"
                style={{ borderColor: theme.uiBorder }}
              />

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Layout Position</span>
                {footprint.displayMode === "bid_ask" ? (
                  <div
                    className="w-48 rounded border px-2.5 py-1 text-[11px] font-medium text-zinc-300"
                    style={inputStyle}
                  >
                    Center thin candle (Bid | Candle | Ask)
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
                    className="w-48 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                  >
                    <option value="right">
                      Right of thin candle (DeepCharts)
                    </option>
                    <option value="overlay">Overlay on candle</option>
                    <option value="left">Left of candle</option>
                  </select>
                )}
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Display mode</span>
                <select
                  value={footprint.displayMode}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      footprint: {
                        displayMode: e.target.value as FootprintDisplayMode,
                      },
                    })
                  }
                  className="w-48 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                >
                  <option value="delta">Net Delta (DeepCharts)</option>
                  <option value="bid_ask">Bid × Ask (Sell × Buy)</option>
                  <option value="volume">Total Volume</option>
                  <option value="delta_pct">Delta %</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Bar shape</span>
                <select
                  value={footprint.barStyle}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      footprint: {
                        barStyle: e.target.value as FootprintBarStyle,
                      },
                    })
                  }
                  className="w-48 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                >
                  <option value="histogram">Volume Histogram</option>
                  <option value="box">Full Cell Box</option>
                </select>
              </div>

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
                <span className="text-zinc-300">Imbalance highlight</span>
                <div className="flex items-center gap-2">
                  <select
                    value={footprint.imbalanceRatio}
                    onChange={(e) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: {
                          imbalanceRatio: parseFloat(e.target.value),
                        },
                      })
                    }
                    className="rounded border px-2 py-1 font-mono text-[11px] text-zinc-100 outline-none"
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

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Candle Delta summary</span>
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
                      className="w-44 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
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
                    <input
                      type="number"
                      step="any"
                      min="0.0001"
                      value={bigTrades.filterMin}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (Number.isFinite(val) && val > 0) {
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: { filterMin: val },
                          });
                        }
                      }}
                      className="w-32 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">
                      Max filter (0 = unlimited)
                    </span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={bigTrades.filterMax}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (Number.isFinite(val) && val >= 0) {
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: { filterMax: val },
                          });
                        }
                      }}
                      className="w-32 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">
                      Size scaling sensitivity (StdDev)
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="10"
                      value={bigTrades.stdDev}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (Number.isFinite(val) && val >= 0.5) {
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: { stdDev: val },
                          });
                        }
                      }}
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
                      <input
                        type="number"
                        min="3"
                        max="40"
                        value={bigTrades.minSize}
                        onChange={(e) =>
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: {
                              minSize: Math.max(3, Number(e.target.value)),
                            },
                          })
                        }
                        className="w-16 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                        style={inputStyle}
                      />
                      <input
                        type="number"
                        min="6"
                        max="80"
                        value={bigTrades.maxSize}
                        onChange={(e) =>
                          updateIndicatorInstance(activeInstanceId, {
                            bigTrades: {
                              maxSize: Math.max(6, Number(e.target.value)),
                            },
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
                    <input
                      type="number"
                      min="0"
                      max="200"
                      value={bigTrades.zoneBars}
                      onChange={(e) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: {
                            zoneBars: Math.max(0, Number(e.target.value)),
                          },
                        })
                      }
                      className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">Zone opacity (%)</span>
                    <input
                      type="number"
                      min="5"
                      max="90"
                      value={bigTrades.zoneOpacity}
                      onChange={(e) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: {
                            zoneOpacity: Math.max(
                              5,
                              Math.min(90, Number(e.target.value)),
                            ),
                          },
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
                  <option value="daily">Daily (UTC Session)</option>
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
                  <option value="volume_delta_side">
                    Total Vol + Delta Side-by-Side
                  </option>
                  <option value="volume">Total Volume</option>
                  <option value="bid_ask">Bid × Ask Split</option>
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

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">Row Tick Size</span>
                  <input
                    type="number"
                    step="any"
                    min="0.00001"
                    value={volumeProfile.tickSize}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (Number.isFinite(val) && val > 0) {
                        updateIndicatorInstance(activeInstanceId, {
                          volumeProfile: { tickSize: val },
                        });
                      }
                    }}
                    className="w-28 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                  />
                </div>
                <div className="flex justify-end gap-1.5">
                  {quickTicks.map((tick) => {
                    const isSelected =
                      Math.abs(volumeProfile.tickSize - tick) < 1e-8;
                    return (
                      <button
                        key={tick}
                        type="button"
                        onClick={() =>
                          updateIndicatorInstance(activeInstanceId, {
                            volumeProfile: { tickSize: tick },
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
                        {tick}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Width % / Value Area %</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min="15"
                    max="85"
                    value={volumeProfile.widthPct}
                    onChange={(e) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: {
                          widthPct: Math.max(
                            15,
                            Math.min(85, Number(e.target.value)),
                          ),
                        },
                      })
                    }
                    className="w-16 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                    title="Profile width percentage"
                  />
                  <input
                    type="number"
                    min="50"
                    max="90"
                    value={volumeProfile.valueAreaPct}
                    onChange={(e) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: {
                          valueAreaPct: Math.max(
                            50,
                            Math.min(90, Number(e.target.value)),
                          ),
                        },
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

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Point of Control (POC)</span>
                <div className="flex items-center gap-2">
                  <TvColorPicker
                    value={volumeProfile.pocColor}
                    onChange={(pocColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { pocColor },
                      })
                    }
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

              <div className="flex items-center justify-between">
                <span className="text-zinc-300">
                  Value Area Lines (VAH / VAL)
                </span>
                <div className="flex items-center gap-2">
                  <TvColorPicker
                    value={volumeProfile.vahColor}
                    onChange={(vahColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { vahColor },
                      })
                    }
                  />
                  <TvColorPicker
                    value={volumeProfile.valColor}
                    onChange={(valColor) =>
                      updateIndicatorInstance(activeInstanceId, {
                        volumeProfile: { valColor },
                      })
                    }
                  />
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
              </div>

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
                <input
                  type="number"
                  min="10"
                  max="95"
                  value={volumeProfile.opacity}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      volumeProfile: {
                        opacity: Math.max(
                          10,
                          Math.min(95, Number(e.target.value)),
                        ),
                      },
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
                  className="w-44 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                >
                  <option value="daily">Daily (UTC Reset)</option>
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
                  className="w-44 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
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
                  <input
                    type="number"
                    min="1"
                    max="5"
                    value={vwap.lineWidth}
                    onChange={(e) =>
                      updateIndicatorInstance(activeInstanceId, {
                        vwap: {
                          lineWidth: Math.max(
                            1,
                            Math.min(5, Number(e.target.value)),
                          ),
                        },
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
                <span className="text-zinc-300">Bands Shading Fill</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="2"
                    max="40"
                    disabled={!vwap.showBandsFill}
                    value={vwap.fillOpacity}
                    onChange={(e) =>
                      updateIndicatorInstance(activeInstanceId, {
                        vwap: {
                          fillOpacity: Math.max(
                            2,
                            Math.min(40, Number(e.target.value)),
                          ),
                        },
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
                <input
                  type="number"
                  min="15"
                  max="100"
                  value={delta.opacity}
                  onChange={(e) =>
                    updateIndicatorInstance(activeInstanceId, {
                      delta: {
                        opacity: Math.max(
                          15,
                          Math.min(100, Number(e.target.value)),
                        ),
                      },
                    })
                  }
                  className="w-24 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                  style={inputStyle}
                />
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
              style={{ backgroundColor: theme.uiAccent }}
            >
              Apply
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
