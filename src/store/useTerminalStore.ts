import { create } from "zustand";
import type { ConnectionStatus, PairSymbol, Timeframe } from "../types/market";

const DEFAULT_TICK_SIZE: Record<PairSymbol, number> = {
  BTCUSDT: 10,
  ETHUSDT: 1,
  SOLUSDT: 0.1,
};

interface TerminalState {
  symbol: PairSymbol;
  timeframe: Timeframe;
  tickSize: number;
  bigTradeThreshold: number; // Minimal nilai transaksi USDT untuk highlight
  showFootprint: boolean;
  showDeltaHistogram: boolean;
  connectionStatus: ConnectionStatus;

  setSymbol: (symbol: PairSymbol) => void;
  setTimeframe: (timeframe: Timeframe) => void;
  setTickSize: (tickSize: number) => void;
  setBigTradeThreshold: (amount: number) => void;
  toggleFootprint: () => void;
  toggleDeltaHistogram: () => void;
  setConnectionStatus: (status: ConnectionStatus) => void;
}

export const useTerminalStore = create<TerminalState>((set) => ({
  symbol: "BTCUSDT",
  timeframe: "1m",
  tickSize: DEFAULT_TICK_SIZE.BTCUSDT,
  bigTradeThreshold: 50000,
  showFootprint: true,
  showDeltaHistogram: true,
  connectionStatus: "connecting",

  setSymbol: (symbol) =>
    set({
      symbol,
      tickSize: DEFAULT_TICK_SIZE[symbol],
    }),
  setTimeframe: (timeframe) => set({ timeframe }),
  setTickSize: (tickSize) => set({ tickSize }),
  setBigTradeThreshold: (bigTradeThreshold) => set({ bigTradeThreshold }),
  toggleFootprint: () => set((s) => ({ showFootprint: !s.showFootprint })),
  toggleDeltaHistogram: () =>
    set((s) => ({ showDeltaHistogram: !s.showDeltaHistogram })),
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
}));
