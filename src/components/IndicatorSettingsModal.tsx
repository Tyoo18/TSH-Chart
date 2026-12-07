import React, { useEffect, useRef } from "react";
import { X, RotateCcw } from "lucide-react";
import {
  DEFAULT_BIG_TRADES_SETTINGS,
  DEFAULT_BIG_TRADE_MIN,
  DEFAULT_FOOTPRINT_SETTINGS,
  DEFAULT_TICK_SIZE,
  useTerminalStore,
} from "../store/useTerminalStore";
import type {
  BigTradesInputMode,
  BigTradesMarkerShape,
  BigTradesSettings,
  FootprintBarStyle,
  FootprintDisplayMode,
  FootprintPosition,
  FootprintSettings,
  PairSymbol,
} from "../types/market";
import { TvColorPicker } from "./TvColorPicker";

const QUICK_TICKS: Record<PairSymbol, number[]> = {
  BTCUSDT: [5, 10, 25, 50, 100],
  ETHUSDT: [0.5, 1, 2, 5, 10],
  SOLUSDT: [0.05, 0.1, 0.2, 0.5, 1],
};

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

export const IndicatorSettingsModal: React.FC = () => {
  const activeModal = useTerminalStore((s) => s.activeIndicatorModal);
  const symbol = useTerminalStore((s) => s.symbol);
  const theme = useTerminalStore((s) => s.theme);
  const footprint = useTerminalStore((s) => s.footprint);
  const bigTrades = useTerminalStore((s) => s.bigTrades);

  const openIndicatorSettings = useTerminalStore(
    (s) => s.openIndicatorSettings,
  );
  const updateFootprint = useTerminalStore((s) => s.updateFootprint);
  const replaceFootprint = useTerminalStore((s) => s.replaceFootprint);
  const updateBigTrades = useTerminalStore((s) => s.updateBigTrades);
  const replaceBigTrades = useTerminalStore((s) => s.replaceBigTrades);
  const updateTheme = useTerminalStore((s) => s.updateTheme);

  const fpSnapshotRef = useRef<FootprintSettings>(footprint);
  const btSnapshotRef = useRef<BigTradesSettings>(bigTrades);

  useEffect(() => {
    if (activeModal) {
      fpSnapshotRef.current = { ...footprint };
      btSnapshotRef.current = { ...bigTrades };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeModal]);

  if (!activeModal) return null;

  const handleClose = () => {
    if (activeModal === "footprint") {
      replaceFootprint(fpSnapshotRef.current);
    } else if (activeModal === "big_trades") {
      replaceBigTrades(btSnapshotRef.current);
    }
    openIndicatorSettings(null);
  };

  const handleApply = () => {
    openIndicatorSettings(null);
  };

  const handleReset = () => {
    if (activeModal === "footprint") {
      replaceFootprint({
        ...DEFAULT_FOOTPRINT_SETTINGS,
        tickSize: DEFAULT_TICK_SIZE[symbol],
      });
    } else if (activeModal === "big_trades") {
      replaceBigTrades({
        ...DEFAULT_BIG_TRADES_SETTINGS,
        filterMin: DEFAULT_BIG_TRADE_MIN[symbol],
      });
    }
  };

  const titleMap = {
    big_trades: "Big Trades",
    footprint: "Footprint Cluster",
    delta: "Volume Delta",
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
            {titleMap[activeModal]}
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
          {activeModal === "big_trades" && (
            <>
              {/* SECTION: DATA SETTINGS */}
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
                        updateBigTrades({
                          inputMode: mode,
                          filterMin:
                            mode === "quote_usd"
                              ? 50000
                              : DEFAULT_BIG_TRADE_MIN[symbol],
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
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={bigTrades.filterMin}
                      onChange={(e) =>
                        updateBigTrades({
                          filterMin: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-28 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">
                      Filter Max. (0 = none)
                    </span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={bigTrades.filterMax}
                      onChange={(e) =>
                        updateBigTrades({
                          filterMax: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-28 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>
                </div>
              </div>

              {/* SECTION: PLOT SETTINGS */}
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
                        updateBigTrades({
                          marker: e.target.value as BigTradesMarkerShape,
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
                      onChange={(hollowFill) => updateBigTrades({ hollowFill })}
                      accentColor={theme.uiAccent}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Show Text</span>
                    <ToggleSwitch
                      checked={bigTrades.showText}
                      onChange={(showText) => updateBigTrades({ showText })}
                      accentColor={theme.uiAccent}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Standard Dev.</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0.5"
                      value={bigTrades.stdDev}
                      onChange={(e) =>
                        updateBigTrades({
                          stdDev: Math.max(0.5, Number(e.target.value)),
                        })
                      }
                      className="w-28 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Minimum Size</span>
                    <input
                      type="number"
                      step="1"
                      min="3"
                      value={bigTrades.minSize}
                      onChange={(e) =>
                        updateBigTrades({
                          minSize: Math.max(3, Number(e.target.value)),
                        })
                      }
                      className="w-28 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Maximum Size</span>
                    <input
                      type="number"
                      step="1"
                      min="6"
                      value={bigTrades.maxSize}
                      onChange={(e) =>
                        updateBigTrades({
                          maxSize: Math.max(6, Number(e.target.value)),
                        })
                      }
                      className="w-28 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Minimum Opacity</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      max="100"
                      value={bigTrades.minOpacity}
                      onChange={(e) =>
                        updateBigTrades({
                          minOpacity: Math.min(
                            100,
                            Math.max(0, Number(e.target.value)),
                          ),
                        })
                      }
                      className="w-28 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Maximum Opacity</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      max="100"
                      value={bigTrades.maxOpacity}
                      onChange={(e) =>
                        updateBigTrades({
                          maxOpacity: Math.min(
                            100,
                            Math.max(0, Number(e.target.value)),
                          ),
                        })
                      }
                      className="w-28 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Ask Color (Buy)</span>
                    <TvColorPicker
                      value={bigTrades.askColor}
                      onChange={(askColor) => updateBigTrades({ askColor })}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Bid Color (Sell)</span>
                    <TvColorPicker
                      value={bigTrades.bidColor}
                      onChange={(bidColor) => updateBigTrades({ bidColor })}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Plot Text Only Inside</span>
                    <ToggleSwitch
                      checked={bigTrades.plotTextOnlyInside}
                      onChange={(plotTextOnlyInside) =>
                        updateBigTrades({ plotTextOnlyInside })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Text Color</span>
                    <TvColorPicker
                      value={bigTrades.textColor}
                      onChange={(textColor) => updateBigTrades({ textColor })}
                    />
                  </div>
                </div>
              </div>

              {/* SECTION: ZONES SETTINGS */}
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
                        updateBigTrades({ enableZones })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Biggest Only</span>
                    <ToggleSwitch
                      checked={bigTrades.biggestOnly}
                      onChange={(biggestOnly) =>
                        updateBigTrades({ biggestOnly })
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
                        updateBigTrades({ zoneBidColor })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Ask Color</span>
                    <TvColorPicker
                      disabled={!bigTrades.enableZones}
                      value={bigTrades.zoneAskColor}
                      onChange={(zoneAskColor) =>
                        updateBigTrades({ zoneAskColor })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Opacity</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      max="100"
                      disabled={!bigTrades.enableZones}
                      value={bigTrades.zoneOpacity}
                      onChange={(e) =>
                        updateBigTrades({
                          zoneOpacity: Math.min(
                            100,
                            Math.max(0, Number(e.target.value)),
                          ),
                        })
                      }
                      className="w-28 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none disabled:opacity-40"
                      style={inputStyle}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">
                      Number of Bars (0 = ∞)
                    </span>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      disabled={!bigTrades.enableZones}
                      value={bigTrades.zoneBars}
                      onChange={(e) =>
                        updateBigTrades({
                          zoneBars: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-28 rounded border px-2 py-1 font-mono text-xs text-zinc-100 outline-none disabled:opacity-40"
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
          {activeModal === "footprint" && (
            <div className="space-y-4">
              {/* Tick Size Aggregation */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-zinc-200">
                    Tick Size (Row Grouping)
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    value={footprint.tickSize}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (val > 0) updateFootprint({ tickSize: val });
                    }}
                    className="w-28 rounded border px-2.5 py-1 font-mono text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                  />
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  {QUICK_TICKS[symbol].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => updateFootprint({ tickSize: t })}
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
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">Position</span>
                  <select
                    value={footprint.position}
                    onChange={(e) =>
                      updateFootprint({
                        position: e.target.value as FootprintPosition,
                      })
                    }
                    className="w-44 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                  >
                    <option value="overlay">Overlay on candle</option>
                    <option value="right">Right of candle</option>
                    <option value="left">Left of candle</option>
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">Display mode</span>
                  <select
                    value={footprint.displayMode}
                    onChange={(e) =>
                      updateFootprint({
                        displayMode: e.target.value as FootprintDisplayMode,
                      })
                    }
                    className="w-44 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                  >
                    <option value="bid_ask">Bid × Ask (Sell × Buy)</option>
                    <option value="volume">Total Volume</option>
                    <option value="delta">Net Delta</option>
                    <option value="delta_pct">Delta %</option>
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">Bar shape</span>
                  <select
                    value={footprint.barStyle}
                    onChange={(e) =>
                      updateFootprint({
                        barStyle: e.target.value as FootprintBarStyle,
                      })
                    }
                    className="w-44 rounded border px-2.5 py-1 text-xs text-zinc-100 outline-none"
                    style={inputStyle}
                  >
                    <option value="histogram">Volume Histogram</option>
                    <option value="box">Full Cell Box</option>
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">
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
                  <span className="text-zinc-300">Volume numbers</span>
                  <div className="flex items-center gap-2.5">
                    <TvColorPicker
                      disabled={!footprint.showNumbers}
                      value={footprint.textColor}
                      onChange={(textColor) => updateFootprint({ textColor })}
                    />
                    <ToggleSwitch
                      checked={footprint.showNumbers}
                      onChange={(showNumbers) =>
                        updateFootprint({ showNumbers })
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
                      onChange={(pocColor) => updateFootprint({ pocColor })}
                    />
                    <ToggleSwitch
                      checked={footprint.showPoc}
                      onChange={(showPoc) => updateFootprint({ showPoc })}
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
                        updateFootprint({
                          imbalanceRatio: Number(e.target.value),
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
                    <ToggleSwitch
                      checked={footprint.showImbalance}
                      onChange={(showImbalance) =>
                        updateFootprint({ showImbalance })
                      }
                      accentColor={theme.uiAccent}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">
                    Candle bottom Delta summary
                  </span>
                  <ToggleSwitch
                    checked={footprint.showSummary}
                    onChange={(showSummary) => updateFootprint({ showSummary })}
                    accentColor={theme.uiAccent}
                  />
                </div>
              </div>
            </div>
          )}

          {/* =========================================================
              3. VOLUME DELTA SETTINGS
             ========================================================= */}
          {activeModal === "delta" && (
            <div className="space-y-4">
              <p className="text-[11px] leading-relaxed text-zinc-400">
                Histogram Volume Delta menampilkan selisih agresivitas beli
                (Ask) dikurangi jual (Bid) pada setiap candle di panel bawah.
              </p>

              <div className="flex items-center justify-between">
                <span className="text-zinc-200">Positive Delta Color</span>
                <TvColorPicker
                  value={theme.upColor}
                  onChange={(upColor) => updateTheme({ upColor })}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-zinc-200">Negative Delta Color</span>
                <TvColorPicker
                  value={theme.downColor}
                  onChange={(downColor) => updateTheme({ downColor })}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer (Close & Apply ala DeepCharts) */}
        <div
          className="flex items-center justify-between border-t px-5 py-3"
          style={{ borderColor: theme.uiBorder }}
        >
          {activeModal !== "delta" ? (
            <button
              type="button"
              onClick={handleReset}
              className="flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-white/10"
              style={inputStyle}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          ) : (
            <div />
          )}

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
