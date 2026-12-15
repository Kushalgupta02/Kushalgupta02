import sharp from "sharp";

const GRID = 40;

/**
 * Flood-fills near-white outer background pixels starting from all image borders
 * so plain light backdrops map to empty contribution squares while preserving white collars/highlights.
 */
function detectOuterBackground(data, width, height) {
  const isNearWhite = (idx) => {
    const o = idx * 3;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    return min >= 225 && max - min <= 28;
  };

  const bg = new Uint8Array(width * height);
  const queue = [];

  const push = (x, y) => {
    const idx = y * width + x;
    if (!bg[idx] && isNearWhite(idx)) {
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

  // Strip 1px neutral gray anti-aliasing fringe along the outer silhouette (e.g., hair/suit against white backdrop)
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
      if (lum > 145 && max - min < 28) {
        fringe.push(idx);
      }
    }
  }
  for (const idx of fringe) bg[idx] = 1;

  return bg;
}

/**
 * Reads avatarPath and converts it to a 40x40 matrix of shade indices [0..6]:
 * 0 = empty background square, 1..6 = 6 tonal shades ordered dark -> bright (for dark mode)
 * or bright -> dark (for light mode).
 */
export async function buildPortraitMatrix(avatarPath) {
  const { data } = await sharp(avatarPath)
    .resize(GRID, GRID, { fit: "cover", position: "attention" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const bgMask = detectOuterBackground(data, GRID, GRID);

  const lums = new Float32Array(GRID * GRID);
  const fgValues = [];

  for (let i = 0; i < GRID * GRID; i += 1) {
    if (bgMask[i]) continue;
    const o = i * 3;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lums[i] = lum;
    fgValues.push(lum);
  }

  fgValues.sort((a, b) => a - b);
  const lo = fgValues[Math.floor(fgValues.length * 0.04)] ?? 20;
  const hi = fgValues[Math.floor(fgValues.length * 0.96)] ?? 235;
  const span = Math.max(hi - lo, 1);

  const matrix = Array.from({ length: GRID }, () => Array(GRID).fill(0));
  for (let y = 0; y < GRID; y += 1) {
    for (let x = 0; x < GRID; x += 1) {
      const idx = y * GRID + x;
      if (bgMask[idx]) {
        matrix[y][x] = 0;
        continue;
      }
      const norm = Math.max(0, Math.min(1, (lums[idx] - lo) / span));
      // 6 foreground levels: 1 (darkest feature) .. 6 (brightest highlight)
      matrix[y][x] = 1 + Math.min(5, Math.floor(norm * 6));
    }
  }

  return matrix;
}
