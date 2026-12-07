import React, { useEffect, useRef, useState } from "react";
import { X, RotateCcw } from "lucide-react";
import {
  DEFAULT_BIG_TRADES_SETTINGS,
  DEFAULT_DELTA_SETTINGS,
  DEFAULT_FOOTPRINT_SETTINGS,
  getDefaultBigTradeMin,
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
} from "../types/market";
import { TvColorPicker } from "./TvColorPicker";

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  accentColor: string;
}> = ({ checked, onChange, accentColor }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-white/10 transition-colors"
    style={{
      backgroundColor: checked ? accentColor : "#27272a",
    }}
  >
    <span
      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
        checked ? "translate-x-4" : "translate-x-1"
      }`}
    />
  </button>
);

interface NumericFieldProps {
  value: number;
  min?: number;
  max?: number;
  integer?: boolean;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  onCommit: (next: number) => void;
}

const NumericField: React.FC<NumericFieldProps> = ({
  value,
  min = 0,
  max,
  integer = false,
  disabled = false,
  className = "w-28 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none disabled:opacity-40",
  style,
  onCommit,
}) => {
  const [draft, setDraft] = useState<string>(() => String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const clampAndNormalize = (rawStr: string): number => {
    const cleaned = rawStr.trim().replace(",", ".");
    const parsed = Number(cleaned);
    if (cleaned === "" || !Number.isFinite(parsed)) {
      return value;
    }
    let next = integer ? Math.round(parsed) : parsed;
    if (next < min) next = min;
    if (max !== undefined && next > max) next = max;
    return next;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw === "") {
      setDraft("");
      return;
    }

    const pattern = integer ? /^[0-9]*$/ : /^[0-9]*[.,]?[0-9]*$/;
    if (!pattern.test(raw)) return;

    setDraft(raw);

    const normalized = raw.replace(",", ".");
    if (normalized.endsWith(".") || normalized === ".") return;

    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) return;

    let next = integer ? Math.round(parsed) : parsed;
    if (next < min) return;
    if (max !== undefined && next > max) next = max;
    onCommit(next);
  };

  const handleBlur = () => {
    setFocused(false);
    const finalized = clampAndNormalize(draft);
    onCommit(finalized);
    setDraft(String(finalized));
  };

  return (
    <input
      type="text"
      inputMode={integer ? "numeric" : "decimal"}
      disabled={disabled}
      value={draft}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onChange={handleChange}
      onBlur={handleBlur}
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
  const symbol = useTerminalStore((s) => s.symbol);
  const theme = useTerminalStore((s) => s.theme);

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

  const activeInstance = indicators.find(
    (i) => i.instanceId === activeInstanceId,
  );

  const snapshotRef = useRef<IndicatorInstance | null>(null);

  useEffect(() => {
    if (activeInstanceId && activeInstance) {
      snapshotRef.current = JSON.parse(JSON.stringify(activeInstance));
    } else {
      snapshotRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeInstanceId]);

  if (!activeInstanceId || !activeInstance) return null;

  const footprint = activeInstance.footprint ?? DEFAULT_FOOTPRINT_SETTINGS;
  const bigTrades = activeInstance.bigTrades ?? DEFAULT_BIG_TRADES_SETTINGS;
  const delta = activeInstance.delta ?? DEFAULT_DELTA_SETTINGS;

  const handleClose = () => {
    if (snapshotRef.current) {
      replaceIndicatorInstance(activeInstanceId, snapshotRef.current);
    }
    openIndicatorSettings(null);
  };

  const handleApply = () => {
    openIndicatorSettings(null);
  };

  const handleReset = () => {
    resetIndicatorInstance(activeInstanceId);
  };

  const inputStyle = {
    backgroundColor: theme.uiElevated,
    borderColor: theme.uiBorder,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-135 flex-col overflow-hidden rounded-lg border text-zinc-100 shadow-2xl"
        style={{
          backgroundColor: theme.uiSurface,
          borderColor: theme.uiBorder,
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: theme.uiBorder }}
        >
          <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
            {activeInstance.name}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            className="rounded p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {/* =========================================================
              1. BIG TRADES SETTINGS (DEEPCHARTS STYLE)
             ========================================================= */}
          {activeInstance.id === "big_trades" && (
            <>
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <span
                    className="rounded border px-2.5 py-0.5 text-[11px] font-semibold text-zinc-200"
                    style={inputStyle}
                  >
                    Data Settings
                  </span>
                  <div
                    className="h-px flex-1"
                    style={{ backgroundColor: theme.uiBorder }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-x-5 gap-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Input Data</span>
                    <select
                      value={bigTrades.inputMode}
                      onChange={(e) => {
                        const mode = e.target.value as BigTradesInputMode;
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: {
                            inputMode: mode,
                            filterMin:
                              mode === "quote_usd"
                                ? 50000
                                : getDefaultBigTradeMin(symbol),
                          },
                        });
                      }}
                      className="w-32 rounded border px-2 py-1 text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    >
                      <option value="base">
                        Order ({symbol.replace("USDT", "")})
                      </option>
                      <option value="quote_usd">Value (USD)</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Filter Min.</span>
                    <NumericField
                      value={bigTrades.filterMin}
                      min={0}
                      onCommit={(filterMin) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { filterMin },
                        })
                      }
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">
                      Filter Max. (0 = none)
                    </span>
                    <NumericField
                      value={bigTrades.filterMax}
                      min={0}
                      onCommit={(filterMax) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { filterMax },
                        })
                      }
                      style={inputStyle}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <span
                    className="rounded border px-2.5 py-0.5 text-[11px] font-semibold text-zinc-200"
                    style={inputStyle}
                  >
                    Plot Settings
                  </span>
                  <div
                    className="h-px flex-1"
                    style={{ backgroundColor: theme.uiBorder }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-x-5 gap-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Marker</span>
                    <select
                      value={bigTrades.marker}
                      onChange={(e) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: {
                            marker: e.target.value as BigTradesMarkerShape,
                          },
                        })
                      }
                      className="w-28 rounded border px-2 py-1 text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    >
                      <option value="circle">Circle</option>
                      <option value="square">Square</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Hollow Fill</span>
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

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Show Text</span>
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

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Standard Dev.</span>
                    <NumericField
                      value={bigTrades.stdDev}
                      min={0.5}
                      onCommit={(stdDev) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { stdDev },
                        })
                      }
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Minimum Size</span>
                    <NumericField
                      value={bigTrades.minSize}
                      min={3}
                      integer
                      onCommit={(minSize) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { minSize },
                        })
                      }
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Maximum Size</span>
                    <NumericField
                      value={bigTrades.maxSize}
                      min={6}
                      integer
                      onCommit={(maxSize) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { maxSize },
                        })
                      }
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Minimum Opacity</span>
                    <NumericField
                      value={bigTrades.minOpacity}
                      min={0}
                      max={100}
                      integer
                      onCommit={(minOpacity) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { minOpacity },
                        })
                      }
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Maximum Opacity</span>
                    <NumericField
                      value={bigTrades.maxOpacity}
                      min={0}
                      max={100}
                      integer
                      onCommit={(maxOpacity) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { maxOpacity },
                        })
                      }
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Ask Color (Buy)</span>
                    <TvColorPicker
                      value={bigTrades.askColor}
                      onChange={(askColor) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { askColor },
                        })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Bid Color (Sell)</span>
                    <TvColorPicker
                      value={bigTrades.bidColor}
                      onChange={(bidColor) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { bidColor },
                        })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Plot Text Only Inside</span>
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

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Text Color</span>
                    <TvColorPicker
                      value={bigTrades.textColor}
                      onChange={(textColor) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { textColor },
                        })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Tooltip</span>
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
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <span
                    className="rounded border px-2.5 py-0.5 text-[11px] font-semibold text-zinc-200"
                    style={inputStyle}
                  >
                    Zones Settings
                  </span>
                  <div
                    className="h-px flex-1"
                    style={{ backgroundColor: theme.uiBorder }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-x-5 gap-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Enable</span>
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

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Biggest Only</span>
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

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Bid Color</span>
                    <TvColorPicker
                      disabled={!bigTrades.enableZones}
                      value={bigTrades.zoneBidColor}
                      onChange={(zoneBidColor) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { zoneBidColor },
                        })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Ask Color</span>
                    <TvColorPicker
                      disabled={!bigTrades.enableZones}
                      value={bigTrades.zoneAskColor}
                      onChange={(zoneAskColor) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { zoneAskColor },
                        })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Opacity</span>
                    <NumericField
                      value={bigTrades.zoneOpacity}
                      min={0}
                      max={100}
                      integer
                      disabled={!bigTrades.enableZones}
                      onCommit={(zoneOpacity) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { zoneOpacity },
                        })
                      }
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">
                      Number of Bars (0 = ∞)
                    </span>
                    <NumericField
                      value={bigTrades.zoneBars}
                      min={0}
                      integer
                      disabled={!bigTrades.enableZones}
                      onCommit={(zoneBars) =>
                        updateIndicatorInstance(activeInstanceId, {
                          bigTrades: { zoneBars },
                        })
                      }
                      style={inputStyle}
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* =========================================================
              2. FOOTPRINT CLUSTER SETTINGS
             ========================================================= */}
          {activeInstance.id === "footprint" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-zinc-200">
                    Tick Size (Row Grouping)
                  </span>
                  <NumericField
                    value={footprint.tickSize}
                    min={0.00001}
                    onCommit={(tickSize) =>
                      updateIndicatorInstance(activeInstanceId, {
                        footprint: { tickSize },
                      })
                    }
                    className="w-28 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                  />
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  {getQuickTicks(symbol, footprint.tickSize).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() =>
                        updateIndicatorInstance(activeInstanceId, {
                          footprint: { tickSize: t },
                        })
                      }
                      className={`rounded border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                        footprint.tickSize === t
                          ? "text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                      style={
                        footprint.tickSize === t
                          ? {
                              backgroundColor: theme.uiAccent,
                              borderColor: theme.uiAccent,
                            }
                          : inputStyle
                      }
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div
                className="space-y-3 border-t pt-3"
                style={{ borderColor: theme.uiBorder }}
              >
                {/* Layout Position */}
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">Layout Position</span>
                  {footprint.displayMode === "bid_ask" ? (
                    <div
                      className="w-48 rounded border px-2.5 py-1 text-xs font-medium text-zinc-300"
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
                  <div className="flex items-center gap-2.5">
                    <TvColorPicker
                      disabled={!footprint.showNumbers}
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
                  <div className="flex items-center gap-2.5">
                    <TvColorPicker
                      disabled={!footprint.showPoc}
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
                  <div className="flex items-center gap-1.5">
                    <select
                      disabled={!footprint.showImbalance}
                      value={footprint.imbalanceRatio}
                      onChange={(e) =>
                        updateIndicatorInstance(activeInstanceId, {
                          footprint: {
                            imbalanceRatio: Number(e.target.value),
                          },
                        })
                      }
                      className="rounded border px-1.5 py-1 font-mono text-[11px] text-zinc-100 outline-none disabled:opacity-40"
                      style={inputStyle}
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
                        updateIndicatorInstance(activeInstanceId, {
                          footprint: { buyImbalanceColor },
                        })
                      }
                    />
                    <TvColorPicker
                      disabled={!footprint.showImbalance}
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

                {/* Candle Delta summary + posisi Bottom/Top */}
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
              </div>
            </div>
          )}

          {/* =========================================================
              3. VOLUME DELTA SETTINGS
             ========================================================= */}
          {activeInstance.id === "delta" && (
            <div className="space-y-4">
              <p className="text-[11px] leading-relaxed text-zinc-400">
                Histogram Volume Delta menampilkan selisih agresivitas beli
                (Ask) dikurangi jual (Bid) pada setiap candle di panel bawah.
              </p>

              <div className="flex items-center justify-between">
                <span className="text-zinc-200">Positive Delta Color</span>
                <TvColorPicker
                  value={delta.upColor}
                  onChange={(upColor) =>
                    updateIndicatorInstance(activeInstanceId, {
                      delta: { upColor },
                    })
                  }
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-200">Negative Delta Color</span>
                <TvColorPicker
                  value={delta.downColor}
                  onChange={(downColor) =>
                    updateIndicatorInstance(activeInstanceId, {
                      delta: { downColor },
                    })
                  }
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-200">Opacity (%)</span>
                <NumericField
                  value={delta.opacity}
                  min={10}
                  max={100}
                  integer
                  onCommit={(opacity) =>
                    updateIndicatorInstance(activeInstanceId, {
                      delta: { opacity },
                    })
                  }
                  style={inputStyle}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between border-t px-5 py-3"
          style={{ borderColor: theme.uiBorder }}
        >
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-white/10"
            style={inputStyle}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="rounded border px-4 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10"
              style={inputStyle}
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="rounded px-5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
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
