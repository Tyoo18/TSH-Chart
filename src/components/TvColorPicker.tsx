import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pipette, Plus } from "lucide-react";
import { useTerminalStore } from "../store/useTerminalStore";

interface TvColorPickerProps {
  value: string;
  disabled?: boolean;
  onChange: (hex: string) => void;
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

interface HsvColor {
  h: number; // 0 - 360
  s: number; // 0 - 1
  v: number; // 0 - 1
}

const QUICK_SWATCHES = [
  "#ffffff",
  "#9ca3af",
  "#f23645",
  "#ff9800",
  "#facc15",
  "#10b981",
  "#06b6d4",
  "#2962ff",
  "#a855f7",
  "#ec4899",
];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function isTransparentValue(raw: string): boolean {
  const t = raw.trim().toLowerCase();
  return t === "transparent" || t === "rgba(0,0,0,0)" || t === "rgba(0, 0, 0, 0)";
}

function normalizeHex(raw: string): string {
  if (isTransparentValue(raw)) return "transparent";
  const clean = raw.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const expanded = clean
      .split("")
      .map((ch) => ch + ch)
      .join("");
    return `#${expanded.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toLowerCase()}`;
  }
  return "#2962ff";
}

function hexToRgb(hex: string): RgbColor {
  const norm = normalizeHex(hex);
  return {
    r: parseInt(norm.slice(1, 3), 16),
    g: parseInt(norm.slice(3, 5), 16),
    b: parseInt(norm.slice(5, 7), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsv(r: number, g: number, b: number): HsvColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === rn) {
      h = ((gn - bn) / d) % 6;
    } else if (max === gn) {
      h = (bn - rn) / d + 2;
    } else {
      h = (rn - gn) / d + 4;
    }
    h *= 60;
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : d / max;
  const v = max;
  return { h, s, v };
}

function hsvToRgb(h: number, s: number, v: number): RgbColor {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;

  let rn = 0;
  let gn = 0;
  let bn = 0;

  if (h >= 0 && h < 60) {
    rn = c;
    gn = x;
  } else if (h >= 60 && h < 120) {
    rn = x;
    gn = c;
  } else if (h >= 120 && h < 180) {
    gn = c;
    bn = x;
  } else if (h >= 180 && h < 240) {
    gn = x;
    bn = c;
  } else if (h >= 240 && h < 300) {
    rn = x;
    bn = c;
  } else {
    rn = c;
    bn = x;
  }

  return {
    r: Math.round((rn + m) * 255),
    g: Math.round((gn + m) * 255),
    b: Math.round((bn + m) * 255),
  };
}

export const TvColorPicker: React.FC<TvColorPickerProps> = ({
  value,
  disabled = false,
  onChange,
}) => {
  const savedColors = useTerminalStore((s) => s.savedColors);
  const addSavedColor = useTerminalStore((s) => s.addSavedColor);

  const isTransparent = isTransparentValue(value);
  const normalizedValue = isTransparent ? "#000000" : normalizeHex(value);
  const [hsv, setHsv] = useState<HsvColor>(() => {
    const rgb = hexToRgb(normalizedValue);
    return rgbToHsv(rgb.r, rgb.g, rgb.b);
  });
  const [hexInput, setHexInput] = useState(normalizedValue);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const svBoxRef = useRef<HTMLDivElement | null>(null);
  const hueBarRef = useRef<HTMLDivElement | null>(null);
  const dragTargetRef = useRef<"sv" | "hue" | null>(null);

  useEffect(() => {
    setHexInput(normalizedValue);
    const currentFromHsv = rgbToHex(
      hsvToRgb(hsv.h, hsv.s, hsv.v).r,
      hsvToRgb(hsv.h, hsv.s, hsv.v).g,
      hsvToRgb(hsv.h, hsv.s, hsv.v).b,
    );
    if (currentFromHsv !== normalizedValue) {
      const rgb = hexToRgb(normalizedValue);
      const next = rgbToHsv(rgb.r, rgb.g, rgb.b);
      setHsv((prev) => ({
        h: next.s === 0 || next.v === 0 ? prev.h : next.h,
        s: next.s,
        v: next.v,
      }));
    }
  }, [normalizedValue]);

  const commitHsv = useCallback(
    (nextHsv: HsvColor) => {
      setHsv(nextHsv);
      const rgb = hsvToRgb(nextHsv.h, nextHsv.s, nextHsv.v);
      const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
      setHexInput(hex);
      onChange(hex);
    },
    [onChange],
  );

  const updateSvFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const box = svBoxRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      const s = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      const v = clamp(
        1 - (clientY - rect.top) / Math.max(1, rect.height),
        0,
        1,
      );
      setHsv((prev) => {
        const next = { h: prev.h, s, v };
        const rgb = hsvToRgb(next.h, next.s, next.v);
        const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
        setHexInput(hex);
        onChange(hex);
        return next;
      });
    },
    [onChange],
  );

  const updateHueFromClient = useCallback(
    (clientX: number) => {
      const bar = hueBarRef.current;
      if (!bar) return;
      const rect = bar.getBoundingClientRect();
      const ratio = clamp(
        (clientX - rect.left) / Math.max(1, rect.width),
        0,
        1,
      );
      const h = Math.round(ratio * 359);
      setHsv((prev) => {
        const next = { h, s: prev.s, v: prev.v };
        const rgb = hsvToRgb(next.h, next.s, next.v);
        const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
        setHexInput(hex);
        onChange(hex);
        return next;
      });
    },
    [onChange],
  );

  useEffect(() => {
    if (!open) return;

    const handlePointerMove = (e: PointerEvent) => {
      if (dragTargetRef.current === "sv") {
        updateSvFromClient(e.clientX, e.clientY);
      } else if (dragTargetRef.current === "hue") {
        updateHueFromClient(e.clientX);
      }
    };

    const handlePointerUp = () => {
      dragTargetRef.current = null;
    };

    // Capture phase (true) agar tidak terblokir stopPropagation() milik parent modal
    const handleOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    document.addEventListener("pointerdown", handleOutsidePointerDown, true);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      document.removeEventListener(
        "pointerdown",
        handleOutsidePointerDown,
        true,
      );
    };
  }, [open, updateSvFromClient, updateHueFromClient]);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;

    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const popoverWidth = 256;
      const popoverHeight = 350;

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

  const handleHexInputChange = (raw: string) => {
    setHexInput(raw);
    const clean = raw.trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{6}$/.test(clean)) {
      const hex = `#${clean.toLowerCase()}`;
      const rgb = hexToRgb(hex);
      setHsv(rgbToHsv(rgb.r, rgb.g, rgb.b));
      onChange(hex);
    }
  };

  const handleRgbChannelChange = (channel: "r" | "g" | "b", raw: string) => {
    const num = clamp(Number(raw) || 0, 0, 255);
    const currentRgb = hexToRgb(normalizedValue);
    const nextRgb = { ...currentRgb, [channel]: num };
    const hex = rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b);
    setHexInput(hex);
    setHsv(rgbToHsv(nextRgb.r, nextRgb.g, nextRgb.b));
    onChange(hex);
  };

  const handleEyeDropper = async () => {
    const EyeDropperCtor = (
      window as unknown as {
        EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
      }
    ).EyeDropper;
    if (!EyeDropperCtor) return;
    try {
      const result = await new EyeDropperCtor().open();
      if (result?.sRGBHex) {
        const hex = normalizeHex(result.sRGBHex);
        const rgb = hexToRgb(hex);
        setHexInput(hex);
        setHsv(rgbToHsv(rgb.r, rgb.g, rgb.b));
        onChange(hex);
      }
    } catch {
      // User membatalkan eyedropper
    }
  };

  const rgb = hexToRgb(normalizedValue);
  const hasEyeDropper = typeof window !== "undefined" && "EyeDropper" in window;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        title={normalizedValue.toUpperCase()}
        className={`h-7 w-8 shrink-0 rounded border p-0.5 transition-all ${
          disabled
            ? "cursor-not-allowed border-white/10 opacity-35"
            : open
              ? "border-[#2962ff] ring-1 ring-[#2962ff]"
              : "border-white/20 hover:border-white/50"
        }`}
      >
        <span
          className="block h-full w-full rounded-xs"
          style={
            isTransparent
              ? {
                  backgroundImage:
                    "linear-gradient(45deg, #52525b 25%, transparent 25%), linear-gradient(-45deg, #52525b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #52525b 75%), linear-gradient(-45deg, transparent 75%, #52525b 75%)",
                  backgroundSize: "8px 8px",
                  backgroundPosition: "0 0, 0 4px, 4px -4px, -4px 0",
                }
              : { backgroundColor: normalizedValue }
          }
        />
      </button>

      {open && (
        <div
          ref={popoverRef}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          style={{ top: `${pos.top}px`, left: `${pos.left}px` }}
          className="fixed z-80 w-64 overflow-hidden rounded-lg border border-[#363a45] bg-[#1e222d] text-xs text-zinc-200 shadow-2xl select-none"
        >
          {/* Figma-style 2D Saturation / Value Canvas */}
          <div
            ref={svBoxRef}
            onPointerDown={(e) => {
              e.preventDefault();
              dragTargetRef.current = "sv";
              updateSvFromClient(e.clientX, e.clientY);
            }}
            style={{ backgroundColor: `hsl(${hsv.h}, 100%, 50%)` }}
            className="relative h-36 w-full cursor-crosshair"
          >
            <div
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(to right, #ffffff, rgba(255,255,255,0))",
              }}
            />
            <div
              className="absolute inset-0"
              style={{
                background: "linear-gradient(to top, #000000, rgba(0,0,0,0))",
              }}
            />
            <div
              style={{
                left: `${hsv.s * 100}%`,
                top: `${(1 - hsv.v) * 100}%`,
                backgroundColor: normalizedValue,
              }}
              className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.65)]"
            />
          </div>

          <div className="space-y-2.5 p-2.5">
            {/* EyeDropper + Active Swatch + Hue Spectrum Slider */}
            <div className="flex items-center gap-2">
              {hasEyeDropper && (
                <button
                  type="button"
                  onClick={handleEyeDropper}
                  title="Pick color from screen"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#363a45] bg-[#131722] text-zinc-300 transition-colors hover:border-zinc-400 hover:text-white"
                >
                  <Pipette className="h-3.5 w-3.5" />
                </button>
              )}

              <span
                className="h-6 w-6 shrink-0 rounded-full border border-white/25"
                style={{ backgroundColor: normalizedValue }}
              />

              <div
                ref={hueBarRef}
                onPointerDown={(e) => {
                  e.preventDefault();
                  dragTargetRef.current = "hue";
                  updateHueFromClient(e.clientX);
                }}
                style={{
                  background:
                    "linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)",
                }}
                className="relative h-3 flex-1 cursor-pointer rounded-full"
              >
                <div
                  style={{
                    left: `${(hsv.h / 360) * 100}%`,
                    backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
                  }}
                  className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.65)]"
                />
              </div>
            </div>

            {/* Hex + R / G / B Inputs */}
            <div className="flex items-start gap-1.5 font-mono text-[10px]">
              <div className="w-19 shrink-0">
                <input
                  type="text"
                  value={isTransparent ? "NONE" : hexInput.toUpperCase()}
                  onChange={(e) => handleHexInputChange(e.target.value)}
                  maxLength={7}
                  className="w-full rounded border border-[#363a45] bg-[#131722] px-1.5 py-1 text-center text-[11px] text-zinc-100 uppercase outline-none focus:border-[#2962ff]"
                />
                <div className="mt-0.5 text-center text-[9px] text-zinc-500">
                  HEX
                </div>
              </div>

              {(["r", "g", "b"] as const).map((ch) => (
                <div key={ch} className="min-w-0 flex-1">
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={rgb[ch]}
                    onChange={(e) => handleRgbChannelChange(ch, e.target.value)}
                    className="w-full [appearance:textfield] rounded border border-[#363a45] bg-[#131722] px-1 py-1 text-center text-[11px] text-zinc-100 outline-none focus:border-[#2962ff] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <div className="mt-0.5 text-center text-[9px] text-zinc-500 uppercase">
                    {ch}
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={() => addSavedColor(normalizedValue)}
                title="Save current color"
                className="flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded border border-[#363a45] bg-[#131722] text-zinc-300 transition-colors hover:border-[#2962ff] hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Transparent Toggle + Quick Swatches */}
            <div className="flex items-center justify-between border-t border-[#2a2e39] pt-2">
              <button
                type="button"
                onClick={() => onChange("transparent")}
                className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[10px] font-medium transition-colors ${
                  isTransparent
                    ? "border-[#2962ff] bg-[#2962ff]/15 text-white"
                    : "border-[#363a45] bg-[#131722] text-zinc-300 hover:border-zinc-400"
                }`}
              >
                <span
                  className="inline-block h-3 w-3 rounded-xs border border-white/25"
                  style={{
                    backgroundImage:
                      "linear-gradient(45deg, #52525b 25%, transparent 25%), linear-gradient(-45deg, #52525b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #52525b 75%), linear-gradient(-45deg, transparent 75%, #52525b 75%)",
                    backgroundSize: "6px 6px",
                    backgroundPosition: "0 0, 0 3px, 3px -3px, -3px 0",
                  }}
                />
                <span>Transparent</span>
              </button>
              <span className="text-[10px] text-zinc-500">
                {isTransparent ? "Hidden" : normalizedValue.toUpperCase()}
              </span>
            </div>

            <div className="grid grid-cols-10 gap-1 border-t border-[#2a2e39] pt-2">
              {QUICK_SWATCHES.map((swatch) => {
                const selected = swatch === normalizedValue;
                return (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => {
                      const c = hexToRgb(swatch);
                      commitHsv(rgbToHsv(c.r, c.g, c.b));
                    }}
                    className={`h-4 w-4 rounded-xs border transition-transform hover:scale-110 ${
                      selected
                        ? "scale-110 border-white ring-1 ring-white"
                        : "border-black/40"
                    }`}
                    style={{ backgroundColor: swatch }}
                    title={swatch.toUpperCase()}
                  />
                );
              })}
            </div>

            {/* Saved Colors */}
            {savedColors.length > 0 && (
              <div className="border-t border-[#2a2e39] pt-2">
                <div className="mb-1 flex items-center justify-between text-[10px] text-zinc-400">
                  <span>Saved</span>
                  <button
                    type="button"
                    onClick={() => addSavedColor(normalizedValue)}
                    className="text-[10px] text-[#2962ff] hover:underline"
                  >
                    + Save
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {savedColors.map((c, idx) => {
                    const normSaved = normalizeHex(c);
                    const selected = normSaved === normalizedValue;
                    return (
                      <button
                        key={`${normSaved}-${idx}`}
                        type="button"
                        onClick={() => {
                          const parsed = hexToRgb(normSaved);
                          commitHsv(rgbToHsv(parsed.r, parsed.g, parsed.b));
                        }}
                        className={`h-4.5 w-4.5 rounded-[3px] border transition-transform hover:scale-105 ${
                          selected
                            ? "border-white ring-1 ring-white"
                            : "border-white/15"
                        }`}
                        style={{ backgroundColor: normSaved }}
                        title={normSaved.toUpperCase()}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
