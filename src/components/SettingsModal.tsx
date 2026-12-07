import React from "react";
import { X, RotateCcw } from "lucide-react";
import { useTerminalStore } from "../store/useTerminalStore";
import type { ChartThemeSettings } from "../types/market";

interface ThemePreset {
  name: string;
  values: ChartThemeSettings;
}

const PRESETS: ThemePreset[] = [
  {
    name: "TSH Custom (Green / Purple)",
    values: {
      background: "#000000",
      showGrid: true,
      gridColor: "#12151c",
      upColor: "#00e600",
      downColor: "#7e22ce",
      wickUpColor: "#00e600",
      wickDownColor: "#7e22ce",
      priceLineColor: "#9333ea",
    },
  },
  {
    name: "TradingView Dark",
    values: {
      background: "#131722",
      showGrid: true,
      gridColor: "#1e222d",
      upColor: "#089981",
      downColor: "#f23645",
      wickUpColor: "#089981",
      wickDownColor: "#f23645",
      priceLineColor: "#2962ff",
    },
  },
  {
    name: "Obsidian Monochrome",
    values: {
      background: "#09090b",
      showGrid: false,
      gridColor: "#18181b",
      upColor: "#e4e4e7",
      downColor: "#52525b",
      wickUpColor: "#a1a1aa",
      wickDownColor: "#52525b",
      priceLineColor: "#a1a1aa",
    },
  },
];

export const SettingsModal: React.FC = () => {
  const isOpen = useTerminalStore((s) => s.isSettingsOpen);
  const theme = useTerminalStore((s) => s.theme);
  const toggleSettings = useTerminalStore((s) => s.toggleSettings);
  const updateTheme = useTerminalStore((s) => s.updateTheme);
  const resetTheme = useTerminalStore((s) => s.resetTheme);

  if (!isOpen) return null;

  const ColorField = ({
    label,
    value,
    onChange,
  }: {
    label: string;
    value: string;
    onChange: (hex: string) => void;
  }) => (
    <label className="flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-xs text-zinc-300 hover:bg-[#1e222d]">
      <span>{label}</span>
      <div className="flex items-center gap-2">
        <span className="font-mono text-[11px] uppercase text-zinc-400">
          {value}
        </span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 w-7 cursor-pointer rounded border border-[#2a2e39] bg-transparent p-0.5"
        />
      </div>
    </label>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[1px]"
      onClick={toggleSettings}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-lg border border-[#2a2e39] bg-[#131722] text-zinc-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="flex items-center justify-between border-b border-[#2a2e39] px-4 py-3">
          <h2 className="text-sm font-semibold tracking-wide text-zinc-100">
            Chart Appearance Settings
          </h2>
          <button
            onClick={toggleSettings}
            className="rounded p-1 text-zinc-400 transition-colors hover:bg-[#2a2e39] hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[75vh] space-y-4 overflow-y-auto p-4">
          {/* Presets */}
          <div>
            <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Quick Presets
            </div>
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  onClick={() => updateTheme(preset.values)}
                  className="flex flex-col items-start gap-1.5 rounded-md border border-[#2a2e39] bg-[#1e222d]/60 p-2 text-left transition-colors hover:border-[#2962ff] hover:bg-[#1e222d]"
                >
                  <div className="flex items-center gap-1">
                    <span
                      className="h-3 w-2 rounded-[1px]"
                      style={{ backgroundColor: preset.values.upColor }}
                    />
                    <span
                      className="h-3 w-2 rounded-[1px]"
                      style={{ backgroundColor: preset.values.downColor }}
                    />
                    <span
                      className="ml-1 h-3 w-3 rounded-[1px] border border-zinc-700"
                      style={{ backgroundColor: preset.values.background }}
                    />
                  </div>
                  <span className="line-clamp-1 text-[11px] font-medium text-zinc-200">
                    {preset.name.split(" (")[0]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Candles */}
          <div className="border-t border-[#2a2e39] pt-3">
            <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Candles
            </div>
            <div className="space-y-0.5">
              <ColorField
                label="Bullish Body"
                value={theme.upColor}
                onChange={(upColor) => updateTheme({ upColor })}
              />
              <ColorField
                label="Bearish Body"
                value={theme.downColor}
                onChange={(downColor) => updateTheme({ downColor })}
              />
              <ColorField
                label="Bullish Wick"
                value={theme.wickUpColor}
                onChange={(wickUpColor) => updateTheme({ wickUpColor })}
              />
              <ColorField
                label="Bearish Wick"
                value={theme.wickDownColor}
                onChange={(wickDownColor) => updateTheme({ wickDownColor })}
              />
            </div>
          </div>

          {/* Canvas & Lines */}
          <div className="border-t border-[#2a2e39] pt-3">
            <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Canvas & Scales
            </div>
            <div className="space-y-0.5">
              <ColorField
                label="Background"
                value={theme.background}
                onChange={(background) => updateTheme({ background })}
              />
              <ColorField
                label="Last Price Line"
                value={theme.priceLineColor}
                onChange={(priceLineColor) => updateTheme({ priceLineColor })}
              />
              <div className="flex items-center justify-between rounded px-2 py-1.5 text-xs text-zinc-300 hover:bg-[#1e222d]">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={theme.showGrid}
                    onChange={(e) =>
                      updateTheme({ showGrid: e.target.checked })
                    }
                    className="h-3.5 w-3.5 accent-[#2962ff]"
                  />
                  <span>Grid Lines</span>
                </label>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] uppercase text-zinc-400">
                    {theme.gridColor}
                  </span>
                  <input
                    type="color"
                    disabled={!theme.showGrid}
                    value={theme.gridColor}
                    onChange={(e) => updateTheme({ gridColor: e.target.value })}
                    className="h-6 w-7 cursor-pointer rounded border border-[#2a2e39] bg-transparent p-0.5 disabled:opacity-40"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#2a2e39] bg-[#1e222d]/40 px-4 py-2.5">
          <button
            onClick={resetTheme}
            className="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs text-zinc-400 transition-colors hover:bg-[#2a2e39] hover:text-zinc-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Default</span>
          </button>
          <button
            onClick={toggleSettings}
            className="rounded bg-[#2962ff] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1e53e5]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
