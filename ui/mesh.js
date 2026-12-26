'use strict';
// Quads in local metres. The same centred image rectangle is used by 2D and the route grid.
function mapRect() {
  const size = mapSize(),
    s = Math.min(size.w / base.width, size.h / base.height);
  return {
    x: (size.w - base.width * s) / 2,
    y: (size.h - base.height * s) / 2,
    w: base.width * s,
    h: base.height * s,
  };
}
function floorRect(r, f) {
  return {
    x: r.x + (r.w * f.x) / f.w,
    y: r.y + (r.h * f.y) / f.h,
    w: (r.w * f.iw) / f.w,
    h: (r.h * f.ih) / f.h,
  };
}
function makeMesh(r, f) {
  const area = f ? floorRect(r, f) : r,
    image = f ? f.image : base;
  const scale = Math.min(1, (mini ? 448 : 672) / Math.max(image.width, image.height));
  const w = Math.round(image.width * scale),
    h = Math.round(image.height * scale),
    dx = area.w / w,
    dy = area.h / h;
  const ctx = surface(w, h);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const levels = new Uint8Array(w * h),
    trees = [];
  let seed = 73;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const city = m.id === 'streets-of-tarkov' || m.id === 'ground-zero';
  const factory = m.id === 'factory';
  for (let i = 0; i < levels.length; i++) {
    const j = i * 4;
    if (rgba[j + 3] < 140) continue;
    const c = (rgba[j] << 16) | (rgba[j + 1] << 8) | rgba[j + 2];
    if (f) {
      // Section cut: keep the plan readable under low walls.
      if (rgba[j] + rgba[j + 1] + rgba[j + 2] < 135 || c === 0x37414c) levels[i] = 1;
    } else if (c === 0x1a2632 || c === 0x1b2632) levels[i] = factory ? 3 : city ? 19 : 11;
    else if (c === 0x70777f && !factory) levels[i] = city ? 12 : 8;
    else if ((m.id === 'interchange' && c === 0x4b4b4b) || (m.id === 'terminal' && c === 0x545b64))
      levels[i] = 14;
    else if (c === 0x144043 || (m.id === 'woods' && c === 0x1f5054)) {
      if (random() < (dx * dy) / (c === 0x144043 ? 105 : 1450) && trees.length < 900)
        trees.push([i % w, Math.floor(i / w), 5 + random() * 6]);
    }
  }
  // Fill small holes in rooftops without bridging separate buildings.
  if (!f)
    for (let i = w + 1; i < w * h - w - 1; i++) {
      const x = i % w;
      if (!x || x === w - 1) continue;
      if (!levels[i])
        levels[i] = Math.max(
          Math.min(levels[i - 1], levels[i + 1]),
          Math.min(levels[i - w], levels[i + w]),
        );
      else if (!levels[i - 1] && !levels[i + 1] && !levels[i - w] && !levels[i + w]) levels[i] = 0;
    }
  // Keep tiny outbuildings below the skyline and discard specks from the plan.
  if (!f && !factory) {
    const seen = new Uint8Array(levels.length),
      queue = new Int32Array(levels.length);
    for (let i = 0; i < levels.length; i++) {
      if (seen[i] || !levels[i]) continue;
      const height = levels[i];
      let n = 1;
      queue[0] = i;
      seen[i] = 1;
      function add(j) {
        if (!seen[j] && levels[j] === height) {
          queue[n++] = j;
          seen[j] = 1;
        }
      }
      for (let j = 0; j < n; j++) {
        const k = queue[j];
        if (k % w) add(k - 1);
        if (k % w !== w - 1) add(k + 1);
        add(k - w);
        add(k + w);
      }
      const area = n * dx * dy;
      const z = area < 4 ? 0 : area < 60 ? 3 : area < 145 ? 5 : height;
      if (z !== height) for (let j = 0; j < n; j++) levels[queue[j]] = z;
    }
  }
  let data = new Float32Array(65536),
    count = 0;
  function vertex(x, y, z, material) {
    if (count === data.length) {
      const next = new Float32Array(data.length * 2);
      next.set(data);
      data = next;
    }
    data[count++] = area.x + x * dx;
    data[count++] = area.y + y * dy;
    data[count++] = z;
    data[count++] = material;
  }
  function quad(x, y, X, Y, z, Z, mat) {
    // A horizontal rectangle when z=Z, a wall along the edge otherwise.
    const flat = z === Z;
    vertex(x, y, z, mat);
    vertex(X, flat ? y : Y, z, mat);
    vertex(X, Y, Z, mat);
    vertex(x, y, z, mat);
    vertex(X, Y, Z, mat);
    vertex(x, flat ? Y : y, Z, mat);
  }
  quad(
    (r.x - area.x) / dx,
    (r.y - area.y) / dy,
    (r.x + r.w - area.x) / dx,
    (r.y + r.h - area.y) / dy,
    0,
    0,
    0,
  );
  const shadow = surface(w, h);
  shadow.fillStyle = '#000';
  // Coalesce roof runs into rectangles, then coalesce exposed faces along both axes.
  const covered = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        z = levels[i];
      if (!z || covered[i]) continue;
      let X = x + 1,
        Y = y + 1;
      while (X < w && levels[y * w + X] === z && !covered[y * w + X]) X++;
      rows: while (Y < h) {
        for (let u = x; u < X; u++) if (levels[Y * w + u] !== z || covered[Y * w + u]) break rows;
        Y++;
      }
      for (let v = y; v < Y; v++) covered.fill(1, v * w + x, v * w + X);
      quad(x, y, X, Y, z, z, 1);
      const sx = (z * 0.55) / dx,
        sy = (z * 0.42) / dy;
      shadow.beginPath();
      shadow.moveTo(x, y);
      shadow.lineTo(X, y);
      shadow.lineTo(X + sx, y + sy);
      shadow.lineTo(X + sx, Y + sy);
      shadow.lineTo(x + sx, Y + sy);
      shadow.lineTo(x, Y);
      shadow.fill();
    }
  function faces(rows, cols, rowStep, colStep, vertical) {
    for (let row = 0; row <= rows; row++) {
      for (let col = 0; col < cols; ) {
        const i = row * rowStep + col * colStep,
          a = row ? levels[i - rowStep] : 0,
          b = row < rows ? levels[i] : 0;
        if (a === b) {
          col++;
          continue;
        }
        let end = col + 1;
        while (end < cols) {
          const j = row * rowStep + end * colStep;
          if ((row && levels[j - rowStep] !== a) || (row < rows && levels[j] !== b)) break;
          end++;
        }
        const low = Math.min(a, b),
          high = Math.max(a, b);
        if (vertical) quad(row, col, row, end, low, high, a > b ? 2 : 3);
        else quad(col, row, end, row, low, high, a > b ? 4 : 5);
        col = end;
      }
    }
  }
  faces(h, w, w, 1, false);
  faces(w, h, 1, w, true);
  for (const [x, y, z] of trees) {
    const rx = (z * 0.29) / dx,
      ry = (z * 0.29) / dy;
    const corners = [
      [x - rx, y],
      [x, y - ry],
      [x + rx, y],
      [x, y + ry],
    ];
    for (let k = 0; k < 4; k++) {
      vertex(...corners[k], 0, 6 + k);
      vertex(...corners[(k + 1) % 4], 0, 6 + k);
      vertex(x, y, z, 6 + k);
    }
    shadow.beginPath();
    shadow.ellipse(x + rx * 0.6, y + ry * 0.6, rx * 1.35, ry * 0.9, 0.7, 0, Math.PI * 2);
    shadow.fill();
  }
  ctx.clearRect(0, 0, w, h);
  ctx.filter = 'blur(1px)';
  ctx.drawImage(shadow.canvas, 0, 0);
  return { vertices: data.subarray(0, count), shadow: ctx.canvas, area };
}
