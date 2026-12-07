import React, { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { useTerminalStore } from "../store/useTerminalStore";

interface TvColorPickerProps {
  value: string;
  disabled?: boolean;
  onChange: (hex: string) => void;
}

const TV_PALETTE: string[][] = [
  [
    "#ffffff",
    "#d1d4dc",
    "#b2b5be",
    "#9598a1",
    "#787b86",
    "#5d606b",
    "#434651",
    "#2a2e39",
    "#131722",
    "#000000",
  ],
  [
    "#f23645",
    "#ff9800",
    "#fbc02d",
    "#4caf50",
    "#089981",
    "#00bcd4",
    "#2962ff",
    "#673ab7",
    "#9c27b0",
    "#e91e63",
  ],
  [
    "#fccbcd",
    "#ffe0b2",
    "#fff9c4",
    "#c8e6c9",
    "#ace5dc",
    "#b2ebf2",
    "#bbd9fb",
    "#d1c4e9",
    "#e1bee7",
    "#f8bbd0",
  ],
  [
    "#faa1a4",
    "#ffcc80",
    "#fff59d",
    "#a5d6a7",
    "#70ccbd",
    "#80deea",
    "#90bff9",
    "#b39ddb",
    "#ce93d8",
    "#f48fb1",
  ],
  [
    "#f77c80",
    "#ffb74d",
    "#fff176",
    "#81c784",
    "#42bda8",
    "#4dd0e1",
    "#5b9cf6",
    "#9575cd",
    "#ba68c8",
    "#f06292",
  ],
  [
    "#f7525f",
    "#ffa726",
    "#ffee58",
    "#66bb6a",
    "#22ab94",
    "#26c6da",
    "#3179f5",
    "#7e57c2",
    "#ab47bc",
    "#ec407a",
  ],
  [
    "#b22833",
    "#f57c00",
    "#fbc02d",
    "#388e3c",
    "#056656",
    "#0097a7",
    "#1848cc",
    "#512da8",
    "#7b1fa2",
    "#c2185b",
  ],
  [
    "#801922",
    "#e65100",
    "#f57f17",
    "#1b5e20",
    "#00332a",
    "#006064",
    "#0c3299",
    "#311b92",
    "#4a148c",
    "#880e4f",
  ],
];

export const TvColorPicker: React.FC<TvColorPickerProps> = ({
  value,
  disabled = false,
  onChange,
}) => {
  const savedColors = useTerminalStore((s) => s.savedColors);
  const addSavedColor = useTerminalStore((s) => s.addSavedColor);

  const [open, setOpen] = useState(false);
  const [hexInput, setHexInput] = useState(value);
  const [pos, setPos] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const nativeInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setHexInput(value);
  }, [value]);

  useEffect(() => {
    if (!open) return;

    const handleOutsideMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    window.addEventListener("mousedown", handleOutsideMouseDown);
    return () =>
      window.removeEventListener("mousedown", handleOutsideMouseDown);
  }, [open]);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;

    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const popoverWidth = 244;
      const popoverHeight = 290;

      const left = Math.min(
        window.innerWidth - popoverWidth - 12,
        Math.max(12, rect.right - popoverWidth),
      );
      const top =
        rect.bottom + popoverHeight + 8 > window.innerHeight
          ? Math.max(12, rect.top - popoverHeight - 6)
          : rect.bottom + 6;

      setPos({ top, left });
    }
    setOpen((prev) => !prev);
  };

  const handleHexCommit = (raw: string) => {
    setHexInput(raw);
    const clean = raw.startsWith("#") ? raw : `#${raw}`;
    if (/^#[0-9a-fA-F]{6}$/.test(clean)) {
      onChange(clean.toLowerCase());
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        title={value.toUpperCase()}
        className={`h-7 w-8 rounded border p-0.5 transition-all ${
          disabled
            ? "cursor-not-allowed border-white/10 opacity-35"
            : open
              ? "border-[#2962ff] ring-1 ring-[#2962ff]"
              : "border-white/20 hover:border-white/50"
        }`}
      >
        <span
          className="block h-full w-full rounded-xs"
          style={{ backgroundColor: value }}
        />
      </button>

      {open && (
        <div
          ref={popoverRef}
          onMouseDown={(e) => e.stopPropagation()}
          style={{ top: `${pos.top}px`, left: `${pos.left}px` }}
          className="fixed z-70 w-61 rounded-lg border border-[#363a45] bg-[#1e222d] p-3 text-xs text-zinc-200 shadow-2xl"
        >
          {/* Grid Palet Warna TradingView */}
          <div className="space-y-1">
            {TV_PALETTE.map((row, rIdx) => (
              <div key={rIdx} className="grid grid-cols-10 gap-1">
                {row.map((swatch) => {
                  const selected = swatch.toLowerCase() === value.toLowerCase();
                  return (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => {
                        onChange(swatch);
                        setHexInput(swatch);
                      }}
                      className={`h-4 w-4 rounded-xs border transition-transform hover:scale-110 ${
                        selected
                          ? "scale-110 border-white ring-1 ring-white"
                          : "border-black/30"
                      }`}
                      style={{ backgroundColor: swatch }}
                      title={swatch.toUpperCase()}
                    />
                  );
                })}
              </div>
            ))}
          </div>

          <div className="my-2.5 h-px bg-[#2a2e39]" />

          {/* Saved Custom Colors + Tombol (+) */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[10px] text-zinc-400">
              <span>Saved colors</span>
              <button
                type="button"
                onClick={() => addSavedColor(value)}
                className="text-[10px] text-[#2962ff] hover:underline"
              >
                + Save active
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {savedColors.map((c) => {
                const selected = c.toLowerCase() === value.toLowerCase();
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      onChange(c);
                      setHexInput(c);
                    }}
                    className={`h-5 w-5 rounded-[3px] border transition-transform hover:scale-105 ${
                      selected
                        ? "border-white ring-1 ring-white"
                        : "border-white/15"
                    }`}
                    style={{ backgroundColor: c }}
                    title={c.toUpperCase()}
                  />
                );
              })}

              {/* Tombol (+) buka custom OS color picker & simpan */}
              <button
                type="button"
                onClick={() => nativeInputRef.current?.click()}
                title="Pick & save custom color"
                className="flex h-5 w-5 items-center justify-center rounded-[3px] border border-[#363a45] bg-[#131722] text-zinc-300 transition-colors hover:border-zinc-400 hover:text-white"
              >
                <Plus className="h-3 w-3" />
              </button>
              <input
                ref={nativeInputRef}
                type="color"
                value={value}
                onChange={(e) => {
                  const picked = e.target.value;
                  onChange(picked);
                  setHexInput(picked);
                  addSavedColor(picked);
                }}
                className="sr-only"
              />
            </div>
          </div>

          {/* Hex Input Bar */}
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#2a2e39] pt-2.5">
            <span className="text-[11px] text-zinc-400">Hex</span>
            <div className="flex items-center gap-1.5">
              <span
                className="h-4 w-4 rounded-xs border border-white/20"
                style={{ backgroundColor: value }}
              />
              <input
                type="text"
                value={hexInput.toUpperCase()}
                onChange={(e) => handleHexCommit(e.target.value)}
                maxLength={7}
                className="w-20 rounded border border-[#363a45] bg-[#131722] px-2 py-0.5 font-mono text-[11px] text-zinc-100 uppercase outline-none focus:border-[#2962ff]"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
