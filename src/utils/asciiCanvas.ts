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
): void {
  if (width <= 0 || height <= 0) return;

  const stepX = Math.max(3, Math.round(4 * hRatio));
  const gapX = Math.max(1, Math.round(1.2 * hRatio));
  const dotW = Math.max(1.5, stepX - gapX);

  const stepY = Math.max(3, Math.round(4 * vRatio));
  const gapY = Math.max(1, Math.round(1.2 * vRatio));

  ctx.fillStyle = fillStyle;

  // Jika tinggi baris tipis (mis. VP bin rapat), gambar 1 baris dot-matrix penuh setinggi row
  if (height < stepY) {
    const dotH = Math.max(1.2, height);
    if (alignRight) {
      const rightEdge = x + width;
      for (let cursor = rightEdge - dotW; cursor >= x - 0.5; cursor -= stepX) {
        const drawX = Math.max(x, cursor);
        const drawW = Math.min(dotW, rightEdge - drawX);
        if (drawW > 0.5) {
          ctx.fillRect(drawX, y, drawW, dotH);
        }
      }
    } else {
      const rightEdge = x + width;
      for (let cursor = x; cursor < rightEdge - 0.5; cursor += stepX) {
        const drawW = Math.min(dotW, rightEdge - cursor);
        if (drawW > 0.5) {
          ctx.fillRect(cursor, y, drawW, dotH);
        }
      }
    }
    return;
  }

  const dotH = Math.max(1.5, stepY - gapY);
  const bottomEdge = y + height;

  for (let py = y; py < bottomEdge - 0.5; py += stepY) {
    const drawH = Math.min(dotH, bottomEdge - py);
    if (drawH <= 0.5) continue;

    if (alignRight) {
      const rightEdge = x + width;
      for (let cursor = rightEdge - dotW; cursor >= x - 0.5; cursor -= stepX) {
        const drawX = Math.max(x, cursor);
        const drawW = Math.min(dotW, rightEdge - drawX);
        if (drawW > 0.5) {
          ctx.fillRect(drawX, py, drawW, drawH);
        }
      }
    } else {
      const rightEdge = x + width;
      for (let cursor = x; cursor < rightEdge - 0.5; cursor += stepX) {
        const drawW = Math.min(dotW, rightEdge - cursor);
        if (drawW > 0.5) {
          ctx.fillRect(cursor, py, drawW, drawH);
        }
      }
    }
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
): void {
  if (width <= 0 || height <= 0) return;

  const stepX = Math.max(3, Math.round(4 * hRatio));
  const gapX = Math.max(1, Math.round(1.2 * hRatio));
  const stepY = Math.max(3, Math.round(4 * vRatio));
  const gapY = Math.max(1, Math.round(1.2 * vRatio));
  const dotH = Math.max(1.5, stepY - gapY);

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
    for (
      let cursor = bottomEdge - dotH;
      cursor >= yTop - 0.5;
      cursor -= stepY
    ) {
      const drawY = Math.max(yTop, cursor);
      const drawH = Math.min(dotH, bottomEdge - drawY);
      if (drawH <= 0.5) continue;
      for (let i = 0; i < cols.length; i++) {
        ctx.fillRect(cols[i].cx, drawY, cols[i].cw, drawH);
      }
    }
  } else {
    for (let cursor = yTop; cursor < bottomEdge - 0.5; cursor += stepY) {
      const drawH = Math.min(dotH, bottomEdge - cursor);
      if (drawH <= 0.5) continue;
      for (let i = 0; i < cols.length; i++) {
        ctx.fillRect(cols[i].cx, cursor, cols[i].cw, drawH);
      }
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
): void {
  if (radius <= 0) return;

  const step = Math.max(2.5, Math.round(3.4 * Math.min(hRatio, vRatio)));
  const gap = Math.max(0.8, Math.round(1 * Math.min(hRatio, vRatio)));
  const dotSize = Math.max(1.5, step - gap);
  const halfDot = dotSize / 2;
  const maxIndex = Math.ceil(radius / step);
  const innerRadius = Math.max(0, radius - step * 1.15);

  for (let iy = -maxIndex; iy <= maxIndex; iy++) {
    const dy = iy * step;
    for (let ix = -maxIndex; ix <= maxIndex; ix++) {
      const dx = ix * step;
      const dist = Math.hypot(dx, dy);
      if (dist > radius) continue;

      const isPerimeter = dist >= innerRadius;
      if (hollowFill && !isPerimeter) continue;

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
): void {
  if (halfSize <= 0) return;

  const step = Math.max(2.5, Math.round(3.4 * Math.min(hRatio, vRatio)));
  const gap = Math.max(0.8, Math.round(1 * Math.min(hRatio, vRatio)));
  const dotSize = Math.max(1.5, step - gap);
  const halfDot = dotSize / 2;
  const maxIndex = Math.max(1, Math.floor(halfSize / step));

  for (let iy = -maxIndex; iy <= maxIndex; iy++) {
    const dy = iy * step;
    for (let ix = -maxIndex; ix <= maxIndex; ix++) {
      const dx = ix * step;
      const isPerimeter =
        Math.abs(ix) === maxIndex || Math.abs(iy) === maxIndex;
      if (hollowFill && !isPerimeter) continue;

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
): void {
  if (radius <= 0) return;

  const step = Math.max(2, Math.round(2.6 * Math.min(hRatio, vRatio)));
  const gap = Math.max(0.6, Math.round(0.8 * Math.min(hRatio, vRatio)));
  const dotSize = Math.max(1.4, step - gap);
  const halfDot = dotSize / 2;
  const maxIndex = Math.max(1, Math.round(radius / step));

  for (let iy = -maxIndex; iy <= maxIndex; iy++) {
    const dy = iy * step;
    for (let ix = -maxIndex; ix <= maxIndex; ix++) {
      const dx = ix * step;
      const manhattan = Math.abs(ix) + Math.abs(iy);
      if (manhattan > maxIndex) continue;

      ctx.fillStyle = manhattan === maxIndex ? borderStyle : fillStyle;
      ctx.fillRect(cx + dx - halfDot, cy + dy - halfDot, dotSize, dotSize);
    }
  }
}
