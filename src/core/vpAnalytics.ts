import type { FootprintCandle } from "../types/market";

export interface VpAnalyticsBin {
  price: number;
  buyVol: number;
  sellVol: number;
  totalVol: number;
  delta: number;
}

export interface VpNodeLevel {
  price: number;
  volume: number;
  prominence: number;
  kind: "hvn" | "lvn";
}

export function calculateSessionVwap(bins: VpAnalyticsBin[]): number {
  let weightedSum = 0;
  let totalVol = 0;
  for (let i = 0; i < bins.length; i++) {
    const b = bins[i];
    if (b.totalVol <= 0) continue;
    weightedSum += b.price * b.totalVol;
    totalVol += b.totalVol;
  }
  return totalVol > 0 ? weightedSum / totalVol : 0;
}

export function detectVolumeNodes(
  bins: VpAnalyticsBin[],
  options: { sensitivity?: number; maxNodes?: number } = {},
): { hvns: VpNodeLevel[]; lvns: VpNodeLevel[] } {
  if (bins.length < 5) {
    return { hvns: [], lvns: [] };
  }

  const sensitivity = Math.max(10, Math.min(90, options.sensitivity ?? 50));
  const maxNodes = Math.max(1, options.maxNodes ?? 4);
  const minProminenceRatio = 0.35 - (sensitivity / 100) * 0.28;

  const smoothed = new Array<number>(bins.length);
  let maxSmoothed = 0;
  let sumSmoothed = 0;

  for (let i = 0; i < bins.length; i++) {
    const prev = bins[i - 1]?.totalVol ?? bins[i].totalVol;
    const curr = bins[i].totalVol;
    const next = bins[i + 1]?.totalVol ?? bins[i].totalVol;
    const val = (prev + curr + next) / 3;
    smoothed[i] = val;
    sumSmoothed += val;
    if (val > maxSmoothed) maxSmoothed = val;
  }

  if (maxSmoothed <= 0) {
    return { hvns: [], lvns: [] };
  }

  const meanSmoothed = sumSmoothed / bins.length;
  const hvns: VpNodeLevel[] = [];
  const lvns: VpNodeLevel[] = [];

  for (let i = 1; i < bins.length - 1; i++) {
    const val = smoothed[i];
    const prev = smoothed[i - 1];
    const next = smoothed[i + 1];

    if (val > prev && val >= next && val >= meanSmoothed * 0.85) {
      let leftMin = val;
      for (let l = i - 1; l >= 0; l--) {
        if (smoothed[l] < leftMin) leftMin = smoothed[l];
        if (smoothed[l] > val) break;
      }
      let rightMin = val;
      for (let r = i + 1; r < bins.length; r++) {
        if (smoothed[r] < rightMin) rightMin = smoothed[r];
        if (smoothed[r] > val) break;
      }
      const prominence = val - Math.max(leftMin, rightMin);
      if (prominence / maxSmoothed >= minProminenceRatio) {
        hvns.push({
          price: bins[i].price,
          volume: bins[i].totalVol,
          prominence,
          kind: "hvn",
        });
      }
    } else if (val < prev && val <= next && bins[i].totalVol > 0) {
      let leftMax = val;
      for (let l = i - 1; l >= 0; l--) {
        if (smoothed[l] > leftMax) leftMax = smoothed[l];
        if (smoothed[l] < val) break;
      }
      let rightMax = val;
      for (let r = i + 1; r < bins.length; r++) {
        if (smoothed[r] > rightMax) rightMax = smoothed[r];
        if (smoothed[r] < val) break;
      }
      const prominence = Math.min(leftMax, rightMax) - val;
      if (prominence / maxSmoothed >= minProminenceRatio) {
        lvns.push({
          price: bins[i].price,
          volume: bins[i].totalVol,
          prominence,
          kind: "lvn",
        });
      }
    }
  }

  hvns.sort((a, b) => b.prominence - a.prominence);
  lvns.sort((a, b) => b.prominence - a.prominence);

  return {
    hvns: hvns.slice(0, maxNodes),
    lvns: lvns.slice(0, maxNodes),
  };
}

export function findLevelTouchCandleIdx(
  candles: FootprintCandle[],
  startSearchIdx: number,
  levelLow: number,
  levelHigh: number,
): number | null {
  for (let k = startSearchIdx; k < candles.length; k++) {
    const c = candles[k];
    if (c.low <= levelHigh && c.high >= levelLow) {
      return k;
    }
  }
  return null;
}
