import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, Star, X } from "lucide-react";
import { useTerminalStore } from "../store/useTerminalStore";

type CryptoCategory = "all" | "favorites" | "top" | "metals" | "meme" | "defi";

interface BinanceMarketItem {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  description: string;
  lastPrice?: number;
  priceChangePercent?: number;
  quoteVolume?: number;
}

const KNOWN_DESCRIPTIONS: Record<string, string> = {
  XAUUSDT: "XAU / TetherUS PERPETUAL CONTRACT",
  XAGUSDT: "XAG / TetherUS PERPETUAL CONTRACT",
  PAXGUSDT: "PAX Gold / TetherUS PERPETUAL CONTRACT",
  BTCUSDT: "Bitcoin / TetherUS PERPETUAL CONTRACT",
  ETHUSDT: "Ethereum / TetherUS PERPETUAL CONTRACT",
  SOLUSDT: "Solana / TetherUS PERPETUAL CONTRACT",
  BNBUSDT: "BNB / TetherUS PERPETUAL CONTRACT",
  XRPUSDT: "XRP / TetherUS PERPETUAL CONTRACT",
  DOGEUSDT: "Dogecoin / TetherUS PERPETUAL CONTRACT",
  SUIUSDT: "Sui / TetherUS PERPETUAL CONTRACT",
  AVAXUSDT: "Avalanche / TetherUS PERPETUAL CONTRACT",
  LINKUSDT: "Chainlink / TetherUS PERPETUAL CONTRACT",
  ADAUSDT: "Cardano / TetherUS PERPETUAL CONTRACT",
  NEARUSDT: "NEAR Protocol / TetherUS PERPETUAL CONTRACT",
  APTUSDT: "Aptos / TetherUS PERPETUAL CONTRACT",
  ARBUSDT: "Arbitrum / TetherUS PERPETUAL CONTRACT",
  OPUSDT: "Optimism / TetherUS PERPETUAL CONTRACT",
  WIFUSDT: "dogwifhat / TetherUS PERPETUAL CONTRACT",
  "1000PEPEUSDT": "1000PEPE / TetherUS PERPETUAL CONTRACT",
  "1000SHIBUSDT": "1000SHIB / TetherUS PERPETUAL CONTRACT",
  "1000BONKUSDT": "1000BONK / TetherUS PERPETUAL CONTRACT",
  TONUSDT: "Toncoin / TetherUS PERPETUAL CONTRACT",
  TRXUSDT: "TRON / TetherUS PERPETUAL CONTRACT",
  DOTUSDT: "Polkadot / TetherUS PERPETUAL CONTRACT",
  AAVEUSDT: "Aave / TetherUS PERPETUAL CONTRACT",
  UNIUSDT: "Uniswap / TetherUS PERPETUAL CONTRACT",
  INJUSDT: "Injective / TetherUS PERPETUAL CONTRACT",
};

const TOP_SET = new Set([
  "XAUUSDT",
  "XAGUSDT",
  "BTCUSDT",
  "ETHUSDT",
  "SOLUSDT",
  "BNBUSDT",
  "XRPUSDT",
  "DOGEUSDT",
  "SUIUSDT",
  "AVAXUSDT",
  "LINKUSDT",
  "ADAUSDT",
  "TONUSDT",
  "TRXUSDT",
  "NEARUSDT",
]);

const METALS_SET = new Set(["XAUUSDT", "XAGUSDT", "PAXGUSDT"]);

const MEME_SET = new Set([
  "DOGEUSDT",
  "1000PEPEUSDT",
  "1000SHIBUSDT",
  "1000BONKUSDT",
  "1000FLOKIUSDT",
  "WIFUSDT",
  "MEMEUSDT",
  "BOMEUSDT",
  "POPCATUSDT",
  "PNUTUSDT",
  "TRUMPUSDT",
  "FARTCOINUSDT",
]);

const DEFI_L2_SET = new Set([
  "ARBUSDT",
  "OPUSDT",
  "AAVEUSDT",
  "UNIUSDT",
  "INJUSDT",
  "APTUSDT",
  "STXUSDT",
  "IMXUSDT",
  "SEIUSDT",
  "TIAUSDT",
  "PENDLEUSDT",
  "ENAUSDT",
  "JUPUSDT",
  "ONDOUSDT",
]);

const FALLBACK_MARKETS: BinanceMarketItem[] = Object.entries(
  KNOWN_DESCRIPTIONS,
).map(([symbol, description]) => ({
  symbol,
  baseAsset: symbol.replace("USDT", ""),
  quoteAsset: "USDT",
  description,
}));

const COIN_BADGE_COLORS: Record<string, string> = {
  XAU: "#eab308",
  XAG: "#cbd5e1",
  PAXG: "#f59e0b",
  BTC: "#f7931a",
  ETH: "#627eea",
  SOL: "#14f195",
  BNB: "#f3ba2f",
  XRP: "#38bdf8",
  DOGE: "#c2a633",
  SUI: "#4da2ff",
  AVAX: "#e84142",
  LINK: "#2a5ada",
};

let cachedBinanceMarkets: BinanceMarketItem[] | null = null;

function formatCompactPrice(price?: number): string {
  if (price === undefined || !Number.isFinite(price)) return "";
  if (price >= 1000)
    return price.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (price >= 1) return price.toFixed(3);
  if (price >= 0.01) return price.toFixed(5);
  return price.toFixed(7);
}

interface SymbolSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export const SymbolSearchModal: React.FC<SymbolSearchModalProps> = ({
  open,
  onClose,
}) => {
  const activeSymbol = useTerminalStore((s) => s.symbol);
  const favoriteSymbols = useTerminalStore((s) => s.favoriteSymbols);
  const theme = useTerminalStore((s) => s.theme);
  const setSymbol = useTerminalStore((s) => s.setSymbol);
  const toggleFavoriteSymbol = useTerminalStore((s) => s.toggleFavoriteSymbol);

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CryptoCategory>("all");
  const [markets, setMarkets] = useState<BinanceMarketItem[]>(
    () => cachedBinanceMarkets ?? FALLBACK_MARKETS,
  );
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelectedIndex(0);
    const timer = setTimeout(() => inputRef.current?.focus(), 10);

    if (cachedBinanceMarkets) {
      setMarkets(cachedBinanceMarkets);
      return () => clearTimeout(timer);
    }

    let cancelled = false;
    setLoading(true);

    Promise.all([
      fetch("https://fapi.binance.com/fapi/v1/exchangeInfo").then((r) =>
        r.json(),
      ),
      fetch("https://fapi.binance.com/fapi/v1/ticker/24hr")
        .then((r) => r.json())
        .catch(() => []),
    ])
      .then(([infoData, tickerData]) => {
        if (cancelled) return;
        const tickerMap = new Map<
          string,
          { lastPrice: number; priceChangePercent: number; quoteVolume: number }
        >();
        if (Array.isArray(tickerData)) {
          for (const t of tickerData) {
            if (t?.symbol) {
              tickerMap.set(t.symbol, {
                lastPrice: Number(t.lastPrice),
                priceChangePercent: Number(t.priceChangePercent),
                quoteVolume: Number(t.quoteVolume),
              });
            }
          }
        }

        const rawSymbols = Array.isArray(infoData?.symbols)
          ? infoData.symbols
          : [];

        const mapBySymbol = new Map<string, BinanceMarketItem>();

        for (const s of rawSymbols as Array<Record<string, unknown>>) {
          const contractType = String(s.contractType ?? "");
          const quoteAsset = String(s.quoteAsset ?? "");
          const status = String(s.status ?? "");
          if (
            !contractType.includes("PERPETUAL") ||
            quoteAsset !== "USDT" ||
            status !== "TRADING"
          ) {
            continue;
          }

          const sym = String(s.symbol);
          const base = String(s.baseAsset ?? sym.replace("USDT", ""));
          const tick = tickerMap.get(sym);
          mapBySymbol.set(sym, {
            symbol: sym,
            baseAsset: base,
            quoteAsset: "USDT",
            description:
              KNOWN_DESCRIPTIONS[sym] ??
              `${base} / TetherUS PERPETUAL CONTRACT`,
            lastPrice: tick?.lastPrice,
            priceChangePercent: tick?.priceChangePercent,
            quoteVolume: tick?.quoteVolume ?? 0,
          });
        }

        // Pastikan pair penting (seperti XAUUSDT / XAGUSDT) tetap tersedia
        for (const fallback of FALLBACK_MARKETS) {
          if (!mapBySymbol.has(fallback.symbol)) {
            const tick = tickerMap.get(fallback.symbol);
            mapBySymbol.set(fallback.symbol, {
              ...fallback,
              lastPrice: tick?.lastPrice,
              priceChangePercent: tick?.priceChangePercent,
              quoteVolume: tick?.quoteVolume ?? 0,
            });
          }
        }

        const usdtPerps = Array.from(mapBySymbol.values());

        if (usdtPerps.length > 0) {
          usdtPerps.sort((a, b) => {
            const aPin =
              a.symbol === "XAUUSDT" || a.symbol === "XAGUSDT"
                ? 2
                : TOP_SET.has(a.symbol)
                  ? 1
                  : 0;
            const bPin =
              b.symbol === "XAUUSDT" || b.symbol === "XAGUSDT"
                ? 2
                : TOP_SET.has(b.symbol)
                  ? 1
                  : 0;
            if (aPin !== bPin) return bPin - aPin;
            return (b.quoteVolume ?? 0) - (a.quoteVolume ?? 0);
          });
          cachedBinanceMarkets = usdtPerps;
          setMarkets(usdtPerps);
        }
      })
      .catch(() => {
        // Tetap pakai FALLBACK_MARKETS jika offline
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open]);

  const filteredMarkets = useMemo(() => {
    const q = query.trim().toUpperCase().replace(/\.P$/, "");
    const favSet = new Set(favoriteSymbols);

    return markets.filter((item) => {
      if (category === "favorites" && !favSet.has(item.symbol)) return false;
      if (category === "top" && !TOP_SET.has(item.symbol)) return false;
      if (category === "metals" && !METALS_SET.has(item.symbol)) return false;
      if (category === "meme" && !MEME_SET.has(item.symbol)) return false;
      if (category === "defi" && !DEFI_L2_SET.has(item.symbol)) return false;

      if (!q) return true;
      return (
        item.symbol.includes(q) ||
        item.baseAsset.includes(q) ||
        item.description.toUpperCase().includes(q)
      );
    });
  }, [markets, query, category, favoriteSymbols]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, category]);

  if (!open) return null;

  const handleSelect = (item: BinanceMarketItem) => {
    setSymbol(item.symbol, item.lastPrice);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((idx) => Math.min(filteredMarkets.length - 1, idx + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((idx) => Math.max(0, idx - 1));
    } else if (e.key === "Enter" && filteredMarkets[selectedIndex]) {
      e.preventDefault();
      handleSelect(filteredMarkets[selectedIndex]);
    }
  };

  const categories: Array<{ id: CryptoCategory; label: string }> = [
    { id: "all", label: "All USDT" },
    { id: "favorites", label: "Favorites" },
    { id: "top", label: "Top" },
    { id: "metals", label: "Metals / Gold" },
    { id: "meme", label: "Meme" },
    { id: "defi", label: "DeFi / L2" },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 pt-14 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        onKeyDown={handleKeyDown}
        className="flex h-[74vh] max-h-145 w-full max-w-170 flex-col overflow-hidden rounded-xl border text-zinc-100 shadow-2xl"
        style={{
          backgroundColor: theme.uiSurface,
          borderColor: theme.uiBorder,
        }}
      >
        {/* Header Bar */}
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: theme.uiBorder }}
        >
          <span className="text-sm font-semibold tracking-tight text-zinc-100">
            Symbol Search
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search Input */}
        <div
          className="flex items-center gap-2.5 border-b px-4 py-2.5"
          style={{ borderColor: theme.uiBorder }}
        >
          <Search className="h-4 w-4 shrink-0 text-zinc-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search USDT perpetual pair (e.g. XAUUSDT, XAGUSDT, BTC, SOL)..."
            className="w-full bg-transparent font-mono text-sm text-zinc-100 placeholder-zinc-500 outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              className="shrink-0 text-xs text-zinc-400 hover:text-zinc-200"
            >
              Clear
            </button>
          )}
        </div>

        {/* Crypto Filter Pills */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto border-b px-4 py-2"
          style={{ borderColor: theme.uiBorder }}
        >
          {categories.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "bg-zinc-100 text-zinc-950"
                    : "text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
          <span className="ml-auto shrink-0 font-mono text-[10px] text-zinc-500">
            {loading ? "Syncing pairs..." : `${filteredMarkets.length} pairs`}
          </span>
        </div>

        {/* Results List */}
        <div
          ref={listRef}
          className="flex-1 divide-y divide-white/4 overflow-y-auto"
        >
          {filteredMarkets.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center text-xs text-zinc-500">
              <p>No USDT perpetual pair matched "{query}"</p>
            </div>
          ) : (
            filteredMarkets.slice(0, 120).map((item, idx) => {
              const isSelected = idx === selectedIndex;
              const isCurrent = item.symbol === activeSymbol;
              const isFav = favoriteSymbols.includes(item.symbol);
              const badgeColor = COIN_BADGE_COLORS[item.baseAsset] ?? "#3b82f6";
              const change = item.priceChangePercent;

              return (
                <div
                  key={item.symbol}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => handleSelect(item)}
                  className={`flex cursor-pointer items-center justify-between px-4 py-2.5 transition-colors ${
                    isSelected ? "bg-white/[0.07]" : "hover:bg-white/4"
                  }`}
                >
                  {/* Kiri: Star + Icon + Ticker & Description */}
                  <div className="flex min-w-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavoriteSymbol(item.symbol);
                      }}
                      title={isFav ? "Remove favorite" : "Add to favorites"}
                      className="text-zinc-500 transition-colors hover:text-amber-400"
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          isFav
                            ? "fill-amber-400 text-amber-400"
                            : "text-zinc-600"
                        }`}
                      />
                    </button>

                    <div
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold text-zinc-950"
                      style={{ backgroundColor: badgeColor }}
                    >
                      {item.baseAsset.replace(/^1000/, "").slice(0, 3)}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-zinc-100">
                          {item.symbol}.P
                        </span>
                        {isCurrent && (
                          <span
                            className="rounded px-1.5 py-0.2 font-mono text-[9px] font-semibold text-white"
                            style={{ backgroundColor: theme.uiAccent }}
                          >
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 truncate text-[11px] text-zinc-400">
                        <span className="truncate">{item.description}</span>
                        <span
                          className="shrink-0 rounded px-1 py-0.2 font-mono text-[9px] uppercase text-zinc-300"
                          style={{ backgroundColor: theme.uiElevated }}
                        >
                          SWAP CRYPTO
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Kanan: Live Price / 24h % + Exchange Binance */}
                  <div className="flex shrink-0 items-center gap-4 pl-3">
                    {item.lastPrice !== undefined && (
                      <div className="text-right font-mono">
                        <div className="text-xs font-semibold text-zinc-200">
                          {formatCompactPrice(item.lastPrice)}
                        </div>
                        {change !== undefined && Number.isFinite(change) && (
                          <div
                            className={`text-[10px] ${
                              change >= 0 ? "text-emerald-400" : "text-rose-400"
                            }`}
                          >
                            {change >= 0 ? "+" : ""}
                            {change.toFixed(2)}%
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium text-zinc-300">
                        Binance
                      </span>
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-400/20 font-mono text-[9px] font-bold text-amber-400">
                        B
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
