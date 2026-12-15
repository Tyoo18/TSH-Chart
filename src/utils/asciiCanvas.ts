export type DitherFadeDirection =
  | "none"
  | "left-to-right"
  | "right-to-left"
  | "top-to-bottom"
  | "bottom-to-top"
  | "center-out"
  | "edge-in";

export interface DotMatrixDitherOptions {
  /** Base dot density 0..1 (1 = solid grid, 0.5 = checkerboard, 0 = empty). Default 1 */
  density?: number;
  /** Directional density gradient across the bar or shape. Default "none" */
  fade?: DitherFadeDirection;
  /** Minimum density at the faded tail (0..1). Default 0.04 */
  minDensity?: number;
  /** Maximum density at the solid head (0..1). Default 1 */
  maxDensity?: number;
  /** Falloff curve exponent (1 = linear, >1 = denser core, <1 = longer tail). Default 1.15 */
  curve?: number;
  /** Bayer threshold matrix resolution. Default 8 */
  matrixSize?: 4 | 8;
  /** Lattice phase offset X so adjacent elements share a continuous dither grid */
  phaseX?: number;
  /** Lattice phase offset Y (e.g. bin row index for thin stacked VP rows) */
  phaseY?: number;
}

const BAYER_4X4: readonly number[] = [
  0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5,
].map((v) => (v + 0.5) / 16);

const BAYER_8X8: readonly number[] = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36,
  14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23,
  61, 29, 53, 21,
].map((v) => (v + 0.5) / 64);

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function getBayerThreshold(
  col: number,
  row: number,
  matrixSize: 4 | 8 = 8,
): number {
  if (matrixSize === 4) {
    const cx = ((col % 4) + 4) % 4;
    const ry = ((row % 4) + 4) % 4;
    return BAYER_4X4[(ry << 2) | cx];
  }
  const cx = ((col % 8) + 8) % 8;
  const ry = ((row % 8) + 8) % 8;
  return BAYER_8X8[(ry << 3) | cx];
}

export function shouldDrawDitherDot(
  col: number,
  row: number,
  density: number,
  matrixSize: 4 | 8 = 8,
): boolean {
  if (density <= 0) return false;
  if (density >= 1) return true;
  return density > getBayerThreshold(col, row, matrixSize);
}

function resolveDitherDensity(
  t: number,
  options?: DotMatrixDitherOptions,
): number {
  if (!options) return 1;

  const baseDensity = clamp01(options.density ?? 1);
  if (baseDensity <= 0) return 0;

  const fade = options.fade ?? "none";
  if (fade === "none") return baseDensity;

  const u = clamp01(t);
  let factor = 1;
  switch (fade) {
    case "left-to-right":
      factor = 1 - u;
      break;
    case "right-to-left":
      factor = u;
      break;
    case "top-to-bottom":
      factor = 1 - u;
      break;
    case "bottom-to-top":
      factor = u;
      break;
    case "center-out":
      factor = 1 - Math.abs(u * 2 - 1);
      break;
    case "edge-in":
      factor = Math.abs(u * 2 - 1);
      break;
  }

  const curve = options.curve ?? 1.15;
  const shaped = curve === 1 ? factor : Math.pow(clamp01(factor), curve);
  const minD = clamp01(options.minDensity ?? 0.04);
  const maxD = clamp01(options.maxDensity ?? 1);

  return baseDensity * (minD + (maxD - minD) * shaped);
}

export function drawDotMatrixHorizontalBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  hRatio: number,
  vRatio: number,
  fillStyle: string,
  alignRight = false,
  dither?: DotMatrixDitherOptions,
): void {
  if (width <= 0 || height <= 0) return;

  const stepX = Math.max(3, Math.round(4 * hRatio));
  const gapX = Math.max(1, Math.round(1.2 * hRatio));
  const dotW = Math.max(1.5, stepX - gapX);

  const stepY = Math.max(3, Math.round(4 * vRatio));
  const gapY = Math.max(1, Math.round(1.2 * vRatio));

  const matrixSize = dither?.matrixSize ?? 8;
  const phaseX = Math.round(dither?.phaseX ?? 0);
  const phaseY = Math.round(dither?.phaseY ?? 0);
  const hasDither =
    dither !== undefined &&
    ((dither.density !== undefined && dither.density < 1) ||
      (dither.fade !== undefined && dither.fade !== "none"));

  ctx.fillStyle = fillStyle;

  const drawRowDots = (py: number, drawH: number, rowIdx: number) => {
    const rightEdge = x + width;
    if (alignRight) {
      let colIdx = 0;
      for (let cursor = rightEdge - dotW; cursor >= x - 0.5; cursor -= stepX) {
        const drawX = Math.max(x, cursor);
        const drawW = Math.min(dotW, rightEdge - drawX);
        if (drawW > 0.5) {
          if (hasDither) {
            const t = (drawX + drawW * 0.5 - x) / width;
            const localDensity = resolveDitherDensity(t, dither);
            if (
              !shouldDrawDitherDot(
                colIdx + phaseX,
                rowIdx + phaseY,
                localDensity,
                matrixSize,
              )
            ) {
              colIdx++;
              continue;
            }
          }
          ctx.fillRect(drawX, py, drawW, drawH);
        }
        colIdx++;
      }
    } else {
      let colIdx = 0;
      for (let cursor = x; cursor < rightEdge - 0.5; cursor += stepX) {
        const drawW = Math.min(dotW, rightEdge - cursor);
        if (drawW > 0.5) {
          if (hasDither) {
            const t = (cursor + drawW * 0.5 - x) / width;
            const localDensity = resolveDitherDensity(t, dither);
            if (
              !shouldDrawDitherDot(
                colIdx + phaseX,
                rowIdx + phaseY,
                localDensity,
                matrixSize,
              )
            ) {
              colIdx++;
              continue;
            }
          }
          ctx.fillRect(cursor, py, drawW, drawH);
        }
        colIdx++;
      }
    }
  };

  // Jika tinggi baris tipis (mis. VP bin rapat), gambar 1 baris dot-matrix setinggi row
  if (height < stepY) {
    drawRowDots(y, Math.max(1.2, height), 0);
    return;
  }

  const dotH = Math.max(1.5, stepY - gapY);
  const bottomEdge = y + height;
  let rowIdx = 0;

  for (let py = y; py < bottomEdge - 0.5; py += stepY) {
    const drawH = Math.min(dotH, bottomEdge - py);
    if (drawH > 0.5) {
      drawRowDots(py, drawH, rowIdx);
    }
    rowIdx++;
  }
}

export function drawDotMatrixVerticalBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  yTop: number,
  width: number,
  height: number,
  hRatio: number,
  vRatio: number,
  fillStyle: string,
  growFromBottom = true,
  dither?: DotMatrixDitherOptions,
): void {
  if (width <= 0 || height <= 0) return;

  const stepX = Math.max(3, Math.round(4 * hRatio));
  const gapX = Math.max(1, Math.round(1.2 * hRatio));
  const stepY = Math.max(3, Math.round(4 * vRatio));
  const gapY = Math.max(1, Math.round(1.2 * vRatio));
  const dotH = Math.max(1.5, stepY - gapY);

  const matrixSize = dither?.matrixSize ?? 8;
  const phaseX = Math.round(dither?.phaseX ?? 0);
  const phaseY = Math.round(dither?.phaseY ?? 0);
  const hasDither =
    dither !== undefined &&
    ((dither.density !== undefined && dither.density < 1) ||
      (dither.fade !== undefined && dither.fade !== "none"));

  ctx.fillStyle = fillStyle;

  const cols: Array<{ cx: number; cw: number }> = [];
  if (width < stepX) {
    cols.push({ cx: x, cw: Math.max(1.2, width) });
  } else {
    const dotW = Math.max(1.5, stepX - gapX);
    const rightEdge = x + width;
    for (let cursor = x; cursor < rightEdge - 0.5; cursor += stepX) {
      const drawW = Math.min(dotW, rightEdge - cursor);
      if (drawW > 0.5) {
        cols.push({ cx: cursor, cw: drawW });
      }
    }
  }

  const bottomEdge = yTop + height;
  if (growFromBottom) {
    let rowIdx = 0;
    for (
      let cursor = bottomEdge - dotH;
      cursor >= yTop - 0.5;
      cursor -= stepY
    ) {
      const drawY = Math.max(yTop, cursor);
      const drawH = Math.min(dotH, bottomEdge - drawY);
      if (drawH > 0.5) {
        const t = (drawY + drawH * 0.5 - yTop) / height;
        const localDensity = hasDither ? resolveDitherDensity(t, dither) : 1;
        for (let i = 0; i < cols.length; i++) {
          if (
            hasDither &&
            !shouldDrawDitherDot(
              i + phaseX,
              rowIdx + phaseY,
              localDensity,
              matrixSize,
            )
          ) {
            continue;
          }
          ctx.fillRect(cols[i].cx, drawY, cols[i].cw, drawH);
        }
      }
      rowIdx++;
    }
  } else {
    let rowIdx = 0;
    for (let cursor = yTop; cursor < bottomEdge - 0.5; cursor += stepY) {
      const drawH = Math.min(dotH, bottomEdge - cursor);
      if (drawH > 0.5) {
        const t = (cursor + drawH * 0.5 - yTop) / height;
        const localDensity = hasDither ? resolveDitherDensity(t, dither) : 1;
        for (let i = 0; i < cols.length; i++) {
          if (
            hasDither &&
            !shouldDrawDitherDot(
              i + phaseX,
              rowIdx + phaseY,
              localDensity,
              matrixSize,
            )
          ) {
            continue;
          }
          ctx.fillRect(cols[i].cx, cursor, cols[i].cw, drawH);
        }
      }
      rowIdx++;
    }
  }
}

export function drawDotMatrixCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  hRatio: number,
  vRatio: number,
  fillStyle: string,
  strokeStyle: string,
  hollowFill: boolean,
  dither?: DotMatrixDitherOptions,
): void {
  if (radius <= 0) return;

  const step = Math.max(2.5, Math.round(3.4 * Math.min(hRatio, vRatio)));
  const gap = Math.max(0.8, Math.round(1 * Math.min(hRatio, vRatio)));
  const dotSize = Math.max(1.5, step - gap);
  const halfDot = dotSize / 2;
  const maxIndex = Math.ceil(radius / step);
  const innerRadius = Math.max(0, radius - step * 1.15);

  const matrixSize = dither?.matrixSize ?? 4;
  const phaseX = Math.round(dither?.phaseX ?? 0);
  const phaseY = Math.round(dither?.phaseY ?? 0);
  const hasDither =
    dither !== undefined &&
    ((dither.density !== undefined && dither.density < 1) ||
      (dither.fade !== undefined && dither.fade !== "none"));

  for (let iy = -maxIndex; iy <= maxIndex; iy++) {
    const dy = iy * step;
    for (let ix = -maxIndex; ix <= maxIndex; ix++) {
      const dx = ix * step;
      const dist = Math.hypot(dx, dy);
      if (dist > radius) continue;

      const isPerimeter = dist >= innerRadius;
      if (hollowFill && !isPerimeter) continue;

      if (!isPerimeter && hasDither) {
        const radialT = innerRadius > 0 ? dist / innerRadius : 0;
        const localDensity = resolveDitherDensity(radialT, dither);
        if (
          !shouldDrawDitherDot(
            ix + maxIndex + phaseX,
            iy + maxIndex + phaseY,
            localDensity,
            matrixSize,
          )
        ) {
          continue;
        }
      }

      ctx.fillStyle = isPerimeter ? strokeStyle : fillStyle;
      ctx.fillRect(cx + dx - halfDot, cy + dy - halfDot, dotSize, dotSize);
    }
  }
}

export function drawDotMatrixSquare(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  halfSize: number,
  hRatio: number,
  vRatio: number,
  fillStyle: string,
  strokeStyle: string,
  hollowFill: boolean,
  dither?: DotMatrixDitherOptions,
): void {
  if (halfSize <= 0) return;

  const step = Math.max(2.5, Math.round(3.4 * Math.min(hRatio, vRatio)));
  const gap = Math.max(0.8, Math.round(1 * Math.min(hRatio, vRatio)));
  const dotSize = Math.max(1.5, step - gap);
  const halfDot = dotSize / 2;
  const maxIndex = Math.max(1, Math.floor(halfSize / step));

  const matrixSize = dither?.matrixSize ?? 4;
  const phaseX = Math.round(dither?.phaseX ?? 0);
  const phaseY = Math.round(dither?.phaseY ?? 0);
  const hasDither =
    dither !== undefined &&
    ((dither.density !== undefined && dither.density < 1) ||
      (dither.fade !== undefined && dither.fade !== "none"));

  for (let iy = -maxIndex; iy <= maxIndex; iy++) {
    const dy = iy * step;
    for (let ix = -maxIndex; ix <= maxIndex; ix++) {
      const dx = ix * step;
      const isPerimeter =
        Math.abs(ix) === maxIndex || Math.abs(iy) === maxIndex;
      if (hollowFill && !isPerimeter) continue;

      if (!isPerimeter && hasDither) {
        const radialT =
          maxIndex > 1
            ? Math.max(Math.abs(ix), Math.abs(iy)) / (maxIndex - 1)
            : 0;
        const localDensity = resolveDitherDensity(radialT, dither);
        if (
          !shouldDrawDitherDot(
            ix + maxIndex + phaseX,
            iy + maxIndex + phaseY,
            localDensity,
            matrixSize,
          )
        ) {
          continue;
        }
      }

      ctx.fillStyle = isPerimeter ? strokeStyle : fillStyle;
      ctx.fillRect(cx + dx - halfDot, cy + dy - halfDot, dotSize, dotSize);
    }
  }
}

export function drawDotMatrixDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  hRatio: number,
  vRatio: number,
  fillStyle: string,
  borderStyle: string,
  dither?: DotMatrixDitherOptions,
): void {
  if (radius <= 0) return;

  const step = Math.max(2, Math.round(2.6 * Math.min(hRatio, vRatio)));
  const gap = Math.max(0.6, Math.round(0.8 * Math.min(hRatio, vRatio)));
  const dotSize = Math.max(1.4, step - gap);
  const halfDot = dotSize / 2;
  const maxIndex = Math.max(1, Math.round(radius / step));

  const matrixSize = dither?.matrixSize ?? 4;
  const phaseX = Math.round(dither?.phaseX ?? 0);
  const phaseY = Math.round(dither?.phaseY ?? 0);
  const hasDither =
    dither !== undefined &&
    ((dither.density !== undefined && dither.density < 1) ||
      (dither.fade !== undefined && dither.fade !== "none"));

  for (let iy = -maxIndex; iy <= maxIndex; iy++) {
    const dy = iy * step;
    for (let ix = -maxIndex; ix <= maxIndex; ix++) {
      const dx = ix * step;
      const manhattan = Math.abs(ix) + Math.abs(iy);
      if (manhattan > maxIndex) continue;

      const isBorder = manhattan === maxIndex;
      if (!isBorder && hasDither) {
        const radialT = maxIndex > 1 ? manhattan / (maxIndex - 1) : 0;
        const localDensity = resolveDitherDensity(radialT, dither);
        if (
          !shouldDrawDitherDot(
            ix + maxIndex + phaseX,
            iy + maxIndex + phaseY,
            localDensity,
            matrixSize,
          )
        ) {
          continue;
        }
      }

      ctx.fillStyle = isBorder ? borderStyle : fillStyle;
      ctx.fillRect(cx + dx - halfDot, cy + dy - halfDot, dotSize, dotSize);
    }
  }
}

export function drawDotMatrixTriangle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  pointingUp: boolean,
  color: string,
  dither?: DotMatrixDitherOptions,
): void {
  const rows = Math.max(3, Math.round(size * 0.85));
  const step = Math.max(1.5, (size * 1.7) / rows);

  const matrixSize = dither?.matrixSize ?? 4;
  const phaseX = Math.round(dither?.phaseX ?? 0);
  const phaseY = Math.round(dither?.phaseY ?? 0);
  const hasDither =
    dither !== undefined &&
    ((dither.density !== undefined && dither.density < 1) ||
      (dither.fade !== undefined && dither.fade !== "none"));

  ctx.fillStyle = color;
  for (let r = 0; r < rows; r++) {
    const cols = r + 1;
    const y = pointingUp ? cy - size + r * step : cy + size - r * step;
    const rowWidth = (cols - 1) * step;
    const rowT = rows > 1 ? r / (rows - 1) : 0;
    const localDensity = hasDither ? resolveDitherDensity(rowT, dither) : 1;

    for (let c = 0; c < cols; c++) {
      if (
        hasDither &&
        !shouldDrawDitherDot(c + phaseX, r + phaseY, localDensity, matrixSize)
      ) {
        continue;
      }
      const x = cx - rowWidth / 2 + c * step;
      ctx.fillRect(Math.round(x - 0.75), Math.round(y - 0.75), 1.5, 1.5);
    }
  }
}
