import React, { useEffect, useState } from "react";

interface NumericInputProps {
  value: number;
  onChange: (next: number) => void;
  allowEmpty?: boolean;
  onClear?: () => void;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onChange,
  allowEmpty = false,
  onClear,
  min,
  max,
  step,
  integer = false,
  disabled = false,
  placeholder,
  className = "",
  style,
}) => {
  const [draft, setDraft] = useState<string>(() =>
    Number.isFinite(value) ? String(value) : "",
  );
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(Number.isFinite(value) ? String(value) : "");
    }
  }, [value, isFocused]);

  const allowNegative = min === undefined || min < 0;

  const isValidNumericDraft = (raw: string): boolean => {
    if (raw === "") return true;
    if (integer) {
      return allowNegative ? /^-?\d*$/.test(raw) : /^\d*$/.test(raw);
    }
    return allowNegative
      ? /^-?\d*(?:\.\d*)?$/.test(raw)
      : /^\d*(?:\.\d*)?$/.test(raw);
  };

  const clampValue = (num: number): number => {
    let next = integer ? Math.round(num) : num;
    if (min !== undefined && next < min) next = min;
    if (max !== undefined && next > max) next = max;
    return next;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const normalized = e.target.value.replace(",", ".");
    if (!isValidNumericDraft(normalized)) {
      return;
    }

    setDraft(normalized);

    if (
      normalized === "" ||
      normalized === "-" ||
      normalized === "." ||
      normalized === "-." ||
      normalized.endsWith(".")
    ) {
      return;
    }

    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) return;

    if (min !== undefined && parsed < min) return;
    if (max !== undefined && parsed > max) return;

    onChange(integer ? Math.round(parsed) : parsed);
  };

  const commitDraft = () => {
    const trimmed = draft.trim();
    if (
      trimmed === "" ||
      trimmed === "-" ||
      trimmed === "." ||
      trimmed === "-."
    ) {
      if (allowEmpty) {
        setDraft("");
        onClear?.();
        return;
      }
      const fallback = clampValue(0);
      setDraft(String(fallback));
      onChange(fallback);
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(Number.isFinite(value) ? String(value) : "");
      return;
    }

    const finalVal = clampValue(parsed);
    setDraft(String(finalVal));
    onChange(finalVal);
  };

  return (
    <input
      type="text"
      inputMode={integer ? "numeric" : "decimal"}
      disabled={disabled}
      placeholder={placeholder}
      value={draft}
      step={step}
      onFocus={(e) => {
        setIsFocused(true);
        e.target.select();
      }}
      onBlur={() => {
        setIsFocused(false);
        commitDraft();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setDraft(Number.isFinite(value) ? String(value) : "");
          setIsFocused(false);
          e.currentTarget.blur();
        }
      }}
      onChange={handleChange}
      className={className}
      style={style}
    />
  );
};
