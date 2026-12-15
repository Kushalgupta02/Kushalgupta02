import sharp from "sharp";

const GRID = 40;
const SUPERSAMPLE = 4;
const HI_SIZE = GRID * SUPERSAMPLE;

function isNearWhite(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return min >= 220 && max - min <= 32;
}

/**
 * Flood-fills near-white outer background pixels at high resolution so white backdrop
 * pixels never contaminate dark suit/hair edges during downsampling.
 */
function detectOuterBackground(data, width, height) {
  const bg = new Uint8Array(width * height);
  const queue = [];

  const push = (x, y) => {
    const idx = y * width + x;
    if (bg[idx]) return;
    const o = idx * 3;
    if (isNearWhite(data[o], data[o + 1], data[o + 2])) {
      bg[idx] = 1;
      queue.push(idx);
    }
  };

  for (let x = 0; x < width; x += 1) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    push(0, y);
    push(width - 1, y);
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    const cx = cur % width;
    const cy = Math.floor(cur / width);
    if (cx > 0) push(cx - 1, cy);
    if (cx + 1 < width) push(cx + 1, cy);
    if (cy > 0) push(cx, cy - 1);
    if (cy + 1 < height) push(cx, cy + 1);
  }

  // Strip 1px neutral anti-aliasing fringe on outer edge at hi-res
  const fringe = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      if (bg[idx]) continue;
      const touchesBg =
        (x > 0 && bg[idx - 1]) ||
        (x + 1 < width && bg[idx + 1]) ||
        (y > 0 && bg[idx - width]) ||
        (y + 1 < height && bg[idx + width]);
      if (!touchesBg) continue;
      const o = idx * 3;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (lum > 135 && max - min < 32) {
        fringe.push(idx);
      }
    }
  }
  for (const idx of fringe) bg[idx] = 1;

  return bg;
}

/**
 * Reads avatarPath and converts it to a 40x40 matrix of shade indices [0..6]:
 * 0 = empty background square, 1..6 = 6 tonal shades ordered dark -> bright.
 */
export async function buildPortraitMatrix(avatarPath) {
  const { data } = await sharp(avatarPath)
    .resize(HI_SIZE, HI_SIZE, { fit: "cover", position: "attention" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const bgMask = detectOuterBackground(data, HI_SIZE, HI_SIZE);

  const cellLum = new Float32Array(GRID * GRID);
  const cellFg = new Uint8Array(GRID * GRID);
  const fgValues = [];

  for (let cy = 0; cy < GRID; cy += 1) {
    for (let cx = 0; cx < GRID; cx += 1) {
      let fgCount = 0;
      let lumSum = 0;

      for (let sy = 0; sy < SUPERSAMPLE; sy += 1) {
        for (let sx = 0; sx < SUPERSAMPLE; sx += 1) {
          const hx = cx * SUPERSAMPLE + sx;
          const hy = cy * SUPERSAMPLE + sy;
          const hIdx = hy * HI_SIZE + hx;
          if (bgMask[hIdx]) continue;
          const o = hIdx * 3;
          const lum = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
          lumSum += lum;
          fgCount += 1;
        }
      }

      const cIdx = cy * GRID + cx;
      if (fgCount >= Math.ceil(SUPERSAMPLE * SUPERSAMPLE * 0.35)) {
        const avgLum = lumSum / fgCount;
        cellFg[cIdx] = 1;
        cellLum[cIdx] = avgLum;
        fgValues.push(avgLum);
      }
    }
  }

  fgValues.sort((a, b) => a - b);
  const lo = fgValues[Math.floor(fgValues.length * 0.04)] ?? 20;
  const hi = fgValues[Math.floor(fgValues.length * 0.96)] ?? 220;
  const span = Math.max(hi - lo, 1);

  const matrix = Array.from({ length: GRID }, () => Array(GRID).fill(0));
  for (let y = 0; y < GRID; y += 1) {
    for (let x = 0; x < GRID; x += 1) {
      const idx = y * GRID + x;
      if (!cellFg[idx]) {
        matrix[y][x] = 0;
        continue;
      }
      const norm = Math.max(0, Math.min(1, (cellLum[idx] - lo) / span));
      matrix[y][x] = 1 + Math.min(5, Math.floor(norm * 6));
    }
  }

  return matrix;
}
