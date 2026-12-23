import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EXT_ICON_DIR = resolve(ROOT, 'apps/extension/public/icon');
const WEB_PUBLIC_DIR = resolve(ROOT, 'apps/web/public');

const GREEN = [23, 63, 51];
const CREAM = [255, 248, 236];
const ORANGE = [221, 94, 42];

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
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
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function insideRoundedRect(x, y, left, top, right, bottom, radius) {
  if (x < left || x > right || y < top || y > bottom) return false;
  const cx = Math.min(Math.max(x, left + radius), right - radius);
  const cy = Math.min(Math.max(y, top + radius), bottom - radius);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function insidePolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const intersects =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function renderIcon(size) {
  const scale = 4;
  const big = size * scale;
  const buffer = Buffer.alloc(size * size * 4);
  const ss = scale * scale;

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      for (let sy = 0; sy < scale; sy += 1) {
        for (let sx = 0; sx < scale; sx += 1) {
          const x = px * scale + sx + 0.5;
          const y = py * scale + sy + 0.5;
          const u = x / big;
          const v = y / big;

          let color = null;
          if (insideRoundedRect(u, v, 0.04, 0.04, 0.96, 0.96, 0.2)) {
            color = GREEN;
            const bookmark = [
              [0.31, 0.2],
              [0.69, 0.2],
              [0.69, 0.82],
              [0.5, 0.65],
              [0.31, 0.82],
            ];
            if (insidePolygon(u, v, bookmark)) color = CREAM;
            if (u > 0.435 && u < 0.565 && v > 0.29 && v < 0.375) color = ORANGE;
          }

          if (color) {
            r += color[0];
            g += color[1];
            b += color[2];
            a += 255;
          }
        }
      }

      const offset = (py * size + px) * 4;
      const alpha = Math.round(a / ss);
      if (alpha > 0) {
        buffer[offset] = Math.round(r / (a / 255));
        buffer[offset + 1] = Math.round(g / (a / 255));
        buffer[offset + 2] = Math.round(b / (a / 255));
        buffer[offset + 3] = alpha;
      }
    }
  }

  return encodePng(size, size, buffer);
}

mkdirSync(EXT_ICON_DIR, { recursive: true });
for (const size of [16, 32, 48, 96, 128]) {
  writeFileSync(resolve(EXT_ICON_DIR, `${size}.png`), renderIcon(size));
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect x="5" y="5" width="118" height="118" rx="26" fill="#173f33"/>
  <path d="M40 26h48v79L64 83 40 105V26Z" fill="#fff8ec"/>
  <rect x="56" y="37" width="16" height="11" rx="2" fill="#dd5e2a"/>
</svg>
`;
writeFileSync(resolve(WEB_PUBLIC_DIR, 'favicon.svg'), svg);

console.log(`Generated extension icons in ${EXT_ICON_DIR} and web favicon.svg`);
