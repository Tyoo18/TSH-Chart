import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function makeCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = makeCrcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function fillRect(buf, width, height, x0, y0, w, h, color) {
  const startX = Math.max(0, Math.round(x0));
  const startY = Math.max(0, Math.round(y0));
  const endX = Math.min(width, Math.round(x0 + w));
  const endY = Math.min(height, Math.round(y0 + h));

  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const idx = (y * width + x) * 4;
      buf[idx] = color[0];
      buf[idx + 1] = color[1];
      buf[idx + 2] = color[2];
      buf[idx + 3] = color[3];
    }
  }
}

function renderIcon(size, maskable) {
  const buf = Buffer.alloc(size * size * 4);
  const bg = [13, 13, 17, 255];
  const border = [38, 38, 46, 255];
  const wick = [113, 113, 122, 255];
  const bull = [234, 236, 239, 255];
  const bear = [82, 82, 91, 255];
  const accent = [34, 197, 94, 255];

  fillRect(buf, size, size, 0, 0, size, size, bg);

  if (!maskable) {
    const b = Math.max(2, Math.round(size * 0.015));
    fillRect(buf, size, size, 0, 0, size, b, border);
    fillRect(buf, size, size, 0, size - b, size, b, border);
    fillRect(buf, size, size, 0, 0, b, size, border);
    fillRect(buf, size, size, size - b, 0, b, size, border);
  }

  const scale = maskable ? 0.62 : 0.76;
  const box = size * scale;
  const ox = (size - box) / 2;
  const oy = (size - box) / 2;

  const wickW = Math.max(2, Math.round(box * 0.032));
  const bodyW = Math.max(6, Math.round(box * 0.145));

  const candles = [
    {
      cx: 0.24,
      wickTop: 0.24,
      wickBot: 0.78,
      bodyTop: 0.36,
      bodyBot: 0.66,
      color: bear,
    },
    {
      cx: 0.5,
      wickTop: 0.14,
      wickBot: 0.68,
      bodyTop: 0.24,
      bodyBot: 0.54,
      color: bull,
    },
    {
      cx: 0.76,
      wickTop: 0.28,
      wickBot: 0.84,
      bodyTop: 0.4,
      bodyBot: 0.72,
      color: bull,
    },
  ];

  for (const c of candles) {
    const centerX = ox + box * c.cx;
    fillRect(
      buf,
      size,
      size,
      centerX - wickW / 2,
      oy + box * c.wickTop,
      wickW,
      box * (c.wickBot - c.wickTop),
      wick,
    );
    fillRect(
      buf,
      size,
      size,
      centerX - bodyW / 2,
      oy + box * c.bodyTop,
      bodyW,
      box * (c.bodyBot - c.bodyTop),
      c.color,
    );
  }

  const pocH = Math.max(2, Math.round(box * 0.032));
  fillRect(
    buf,
    size,
    size,
    ox + box * 0.1,
    oy + box * 0.54 - pocH / 2,
    box * 0.8,
    pocH,
    accent,
  );

  return encodePng(size, size, buf);
}

const outDir = path.resolve("public");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "icon-192.png"), renderIcon(192, false));
fs.writeFileSync(path.join(outDir, "icon-512.png"), renderIcon(512, false));
fs.writeFileSync(
  path.join(outDir, "icon-maskable-512.png"),
  renderIcon(512, true),
);
console.log("Generated PWA icons in public/");
