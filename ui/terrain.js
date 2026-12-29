'use strict';
let approaches, heatImage;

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
  send('terrain', { map: m.id, w, h, cells, zones: terrainZones(w, h) });
}

function terrainZones(w, h) {
  const mask = new Uint8Array(w * h);
  for (const kind of ['boss', 'mine', 'sniper']) {
    const risk = kind === 'boss' ? 1 : 2;
    for (const zone of mapZones[m.id]?.[kind] || []) {
      const polygon = zone.outline.map((p) => {
        const [u, v] = uv(p);
        return [u * w, v * h];
      });
      const xs = polygon.map(([x]) => x), ys = polygon.map(([, y]) => y);
      const left = Math.max(0, Math.floor(Math.min(...xs) - 1));
      const top = Math.max(0, Math.floor(Math.min(...ys) - 1));
      const right = Math.min(w, Math.ceil(Math.max(...xs) + 1));
      const bottom = Math.min(h, Math.ceil(Math.max(...ys) + 1));
      // Half a cell diagonal covers narrow fields and corners between cell centres.
      for (let y = top; y < bottom; y++)
        for (let x = left; x < right; x++)
          if (zoneDistance([x + 0.5, y + 0.5], polygon) <= Math.SQRT1_2)
            mask[y * w + x] = risk;
    }
  }
  return mask.join('');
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
