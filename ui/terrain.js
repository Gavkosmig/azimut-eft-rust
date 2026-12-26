'use strict';
let relief, approaches, heatImage;

function surface(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { willReadFrequently: true });
}

// Palette of the bundled outdoor plans. A zero cell blocks passage.
function cost(rgb, r, g, b) {
  if (rgb === 0x888888 || rgb === 0x768089) return 1;
  if (rgb === 0x946d3e || (m.id === 'factory' && rgb === 0x70777f)) return 2;
  if (
    rgb === 0x1a2632 ||
    rgb === 0x1b2632 ||
    r + g + b < 60 ||
    (r > 110 && r > g * 1.65 && r > b * 1.5) ||
    (Math.abs(r - 74) < 7 && Math.abs(g - 107) < 7 && Math.abs(b - 150) < 7)
  )
    return 0;
  if (rgb === 0x144043 || rgb === 0x70777f || rgb === 0x4b4b4b || rgb === 0x545b64) return 4;
  return 3;
}
function prepareTerrain(image) {
  const a = mapSize(),
    w = 480,
    h = Math.round((w * a.h) / a.w);
  const ctx = surface(w, h),
    k = Math.min(w / image.width, h / image.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    image,
    (w - image.width * k) / 2,
    (h - image.height * k) / 2,
    image.width * k,
    image.height * k,
  );
  const data = ctx.getImageData(0, 0, w, h).data;
  let cells = '';
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    cells += data[i + 3] < 128 ? 0 : cost((r << 16) | (g << 8) | b, r, g, b);
  }
  send('terrain', { map: m.id, w, h, cells });
}

// Orthographic projection. Paint the footprint columns back to front.
// Only exposed edges need walls. Heights distinguish classes, not actual floors.
function buildings(image) {
  const w = image.width,
    h = image.height,
    ctx = surface(w, h);
  ctx.drawImage(image, 0, 0);
  const src = ctx.getImageData(0, 0, w, h).data,
    out = ctx.createImageData(w, h);
  const pixels = new Uint32Array(out.data.buffer),
    heights = new Uint8Array(w * h);
  const rise = Math.round(w * 0.021 * Math.tan((S.tilt * Math.PI) / 180));
  for (let j = 0; j < w * h; j++) {
    const i = j * 4,
      c = (src[i] << 16) | (src[i + 1] << 8) | src[i + 2];
    if (c === 0x1a2632 || c === 0x1b2632) heights[j] = rise;
    else if (
      (c === 0x70777f && m.id !== 'factory') ||
      (m.id === 'interchange' && c === 0x4b4b4b) ||
      (m.id === 'terminal' && c === 0x545b64)
    )
      heights[j] = Math.round(rise * 0.7);
  }
  // Ignore single-pixel linework, then light south and east faces separately.
  for (let j = w; j < heights.length - w; j++) {
    if (j % w === 0 || j % w === w - 1) continue;
    if (!heights[j]) {
      heights[j] = Math.max(
        Math.min(heights[j - 1], heights[j + 1]),
        Math.min(heights[j - w], heights[j + w]),
      );
    }
    if (heights[j] && ((!heights[j - 1] && !heights[j + 1]) || (!heights[j - w] && !heights[j + w])))
      heights[j] = 0;
  }
  for (let j = w; j < heights.length - w; j++) {
    const z = heights[j];
    if (!z) continue;
    const x = j % w,
      right = x === w - 1 ? 0 : heights[j + 1];
    const east = right < z,
      south = heights[j + w] < z;
    const rim = south || east || !x || heights[j - 1] < z || heights[j - w] < z;
    if (east || south) {
      for (let d = Math.min(right, heights[j + w]); d < z; d++) {
        const shift = Math.round(d * 0.34);
        if (shift > x) break;
        const i = j - d * w - shift;
        if (i >= 0)
          pixels[i] =
            d === 0 ? 0xff171c19 : (z - d) % 8 === 1 ? 0xff303733 : south ? 0xff53594f : 0xff38433c;
      }
    }
    const shift = Math.round(z * 0.34);
    if (shift > x) continue;
    const top = j - z * w - shift;
    if (top >= 0) pixels[top] = rim ? 0xffa5b3ab : z === rise ? 0xff68756f : 0xff7c877d;
  }
  ctx.putImageData(out, 0, 0);
  return ctx.canvas;
}

function forecast() {
  const a = mapSize(),
    w = 600,
    h = Math.round((w * a.h) / a.w);
  const density = surface(w, h),
    ctx = surface(w, h);
  const xy = (p) => {
    const [u, v] = uv(p);
    return [u * w, v * h];
  };
  density.globalCompositeOperation = 'lighter';
  density.strokeStyle = 'rgba(255,255,255,.21)';
  density.lineWidth = 11;
  density.lineCap = density.lineJoin = 'round';
  for (const line of approaches) {
    density.beginPath();
    for (const p of line) density.lineTo(...xy(p));
    density.stroke();
  }
  density.fillStyle = 'rgba(255,255,255,.22)';
  for (const o of visible)
    if (o.type === 'spawn') {
      density.beginPath();
      density.arc(...xy(o.p), 12, 0, Math.PI * 2);
      density.fill();
    }
  ctx.filter = 'blur(8px)';
  ctx.drawImage(density.canvas, 0, 0);
  const frame = ctx.getImageData(0, 0, w, h),
    d = frame.data;
  for (let i = 0; i < d.length; i += 4) {
    const s = Math.min(1, d[i + 3] / 220);
    d[i] = 255;
    d[i + 1] = 211 - 174 * s;
    d[i + 2] = 72 - 21 * s;
    d[i + 3] = Math.min(160, d[i + 3] * 1.65);
  }
  ctx.putImageData(frame, 0, 0);
  return ctx.canvas;
}
