'use strict';
const $ = (s) => document.querySelector(s),
  canvas = $('#map'),
  g = canvas.getContext('2d'),
  mini = location.search.includes('mode=1');
const colors = {
  lock: '#ffb26d',
  cache: '#94c4ef',
  spawn: '#f69691',
  exit: '#7be2bc',
  goal: '#d1f87b',
  loot: '#ddabff',
};
let cat,
  S = {},
  plan = {},
  track = [],
  members = [],
  quotes = {},
  market,
  filters = {},
  m,
  spots = [],
  layers = [],
  autoLayers = [],
  floorImage,
  base,
  visible = [],
  hits = [],
  picking = false,
  hover,
  cam = { x: 0.5, y: 0.5, z: 1 },
  target = { ...cam },
  dirty = false,
  follow = true;
let selectedItem = '',
  replaying = false,
  frame = 0,
  drag,
  lockedZoom = 2.8;
const fix = () => track[replaying ? frame : track.length - 1];
function uv([x, z]) {
  const [l, t, r, b] = m.bounds,
    u = (x - l) / (r - l),
    v = (z - t) / (b - t);
  return m.rot === 90 ? [1 - v, u] : [u, v];
}
function world(u, v) {
  const [l, t, r, b] = m.bounds;
  if (m.rot === 90) [u, v] = [v, 1 - u];
  return [l + u * (r - l), t + v * (b - t)];
}
const inMap = (p) => p && uv(p).every((v) => v >= 0 && v <= 1);
function mapSize() {
  let [l, t, r, b] = m.bounds,
    w = Math.abs(l - r),
    h = Math.abs(b - t);
  if (m.rot === 90) [w, h] = [h, w];
  return { w, h };
}
function geometry(c = cam) {
  let { w, h } = mapSize();
  const pitch = S.view3d ? Math.cos((S.tilt * Math.PI) / 180) : 1;
  h *= pitch;
  let W = canvas.clientWidth,
    H = canvas.clientHeight,
    k = Math.min((W - 28) / w, (H - (mini ? 24 : 96)) / h) * c.z;
  return { W, H, k, pitch, w: w * k, h: h * k, x: W / 2 - w * k * c.x, y: H / 2 - h * k * c.y };
}
function screen(p, a = geometry()) {
  let [x, y] = uv(p);
  return [a.x + x * a.w, a.y + y * a.h];
}
function point(x, y) {
  let a = geometry();
  return world((x - a.x) / a.w, (y - a.y) / a.h);
}
function resetView() {
  follow = true;
  target = { x: 0.5, y: 0.5, z: 1 };
  fitTeam();
  draw();
}
function focus(p, z = 3) {
  if (!p) return;
  follow = false;
  let [x, y] = uv(p);
  target = { x, y, z };
  draw();
}
function fitTeam() {
  if (!follow) return;
  let ps = [fix()?.p, ...members.map((x) => x.fix?.p)].filter(inMap).map(uv);
  if (!ps.length) return;
  let x = ps.map((p) => p[0]),
    y = ps.map((p) => p[1]),
    a = geometry({ x: 0.5, y: 0.5, z: 1 });
  target = {
    x: (Math.min(...x) + Math.max(...x)) / 2,
    y: (Math.min(...y) + Math.max(...y)) / 2,
    z: Math.max(
      0.75,
      Math.min(
        lockedZoom,
        (a.W * 0.72) / a.w / (Math.max(...x) - Math.min(...x)),
        (a.H * 0.65) / a.h / (Math.max(...y) - Math.min(...y)),
      ),
    ),
  };
  draw();
}
function zoom(f, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
  let a = geometry(target),
    z = Math.min(18, Math.max(0.65, target.z * f));
  follow = false;
  target = {
    x: target.x + ((x - a.W / 2) / a.w) * (1 - target.z / z),
    y: target.y + ((y - a.H / 2) / a.h) * (1 - target.z / z),
    z,
  };
  lockedZoom = z;
  draw();
}
function img(path, fn) {
  let i = new Image();
  if (fn) i.crossOrigin = 'anonymous';
  i.onload = () => {
    fn?.(i);
    draw();
  };
  i.onerror = () => toast('Не удалось прочитать карту');
  i.src = 'https://maps.local/' + path;
  return i;
}
function chooseMap() {
  m = cat.maps.find((x) => x.id === S.map) || cat.maps[0];
  spots = cat.spots[m.id] || [];
  layers = cat.floors.filter((f) => f[0] === m.id);
  relief = heatImage = approaches = null;
  base = img('maps/' + m.id + '.png', (image) => {
    if (!mini && image === base) prepareTerrain(image);
  });
  cam = target = { x: 0.5, y: 0.5, z: 1 };
  floorImage = null;
  autoLayers = [];
  lockedZoom = mini ? 3.7 : 2.8;
  follow = true;
  picking = false;
  applyFloor();
  draw();
}
const floorNames = {
  First_Floor: '1 этаж',
  Second_Floor: '2 этаж',
  Third_Floor: '3 этаж',
  Fourth_Floor: '4 этаж',
  Fifth_Floor: '5 этаж',
  Basement: 'Подвал',
  Underground_Level: 'Подземелье',
  Bunkers: 'Бункер',
};
let revision = 0;
function applyFloor(centre = false) {
  const v = ++revision,
    auto = S.floor === 'auto',
    names = auto ? autoLayers : [S.floor];
  function attempt(n) {
    const level = layers.find((l) => l[1] === names[n]);
    if (!level) {
      if (n < names.length) return attempt(n + 1);
      floorImage = null;
      draw();
      hud();
      return;
    }
    let [, key, w, h, x, y, iw, ih] = level.map((s, i) => (i < 2 ? s : +s));
    img('floors/' + m.id + '~' + key + '.png', (image) => {
      if (v !== revision) return;
      if (auto && fix()) {
        const a = geometry(),
          [px, py] = screen(fix().p, a),
          k = Math.min(a.w / w, a.h / a.pitch / h);
        const fx = Math.floor((px - a.x - a.w / 2) / k + w / 2 - x),
          fy = Math.floor((py - a.y - a.h / 2) / k / a.pitch + h / 2 - y);
        if (fx < 0 || fy < 0 || fx >= iw || fy >= ih) return attempt(n + 1);
        const t = document.createElement('canvas');
        t.width = t.height = 1;
        const ctx = t.getContext('2d');
        ctx.drawImage(image, fx, fy, 1, 1, 0, 0, 1, 1);
        if (ctx.getImageData(0, 0, 1, 1).data[3] < 16) return attempt(n + 1);
      }
      floorImage = { key, w, h, x, y, iw, ih, image };
      hud();
      if (centre && !auto) {
        let a = geometry({ x: 0.5, y: 0.5, z: 1 }),
          k = Math.min(a.w / w, a.h / a.pitch / h);
        target = {
          x: 0.5 + ((x + iw / 2 - w / 2) * k) / a.w,
          y: 0.5 + ((y + ih / 2 - h / 2) * k * a.pitch) / a.h,
          z: Math.min(14, Math.max(1, (0.76 * Math.min(a.W / iw, a.H / ih / a.pitch)) / k)),
        };
        follow = false;
      }
    });
  }
  attempt(0);
}
function routeGaps(from, o) {
  if (!o.path?.length) return [[from, o.p]];
  return [
    [from, o.path[0]],
    [o.path[o.path.length - 1], o.p],
  ].filter(([p, q]) => p && q && Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.001);
}
function path(ps, col, width, dash = []) {
  if (!ps.length) return;
  g.beginPath();
  for (const p of ps) g.lineTo(...screen(p));
  g.strokeStyle = col;
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.setLineDash(dash);
  g.stroke();
  g.setLineDash([]);
}
function circle(x, y, r, border, fill, width = 1.5) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  if (border) {
    g.lineWidth = width;
    g.strokeStyle = border;
    g.stroke();
  }
}
function label(x, y, text, color) {
  g.font = '600 11px Segoe UI';
  let w = g.measureText(text).width + 14;
  g.fillStyle = '#111712f0';
  g.beginPath();
  g.roundRect(x - w / 2, y - 10, w, 20, 5);
  g.fill();
  g.textAlign = 'center';
  g.fillStyle = color;
  g.fillText(text, x, y + 4);
}
function marker(o, a) {
  const [x, y] = screen(o.p, a),
    c = colors[o.type],
    hot = hover === o.id;
  if (x < -14 || x > a.W + 14 || y < -14 || y > a.H + 14) return;
  if (o.type === 'spawn' && hits.some((s) => s.type === 'spawn' && Math.hypot(s.x - x, s.y - y) < 15))
    return;
  if (o.type === 'lock' && !o.number && cam.z < 3) {
    let prev = hits.find((s) => s.type === 'lock' && Math.hypot(s.x - x, s.y - y) < 23);
    if (prev) {
      prev.cluster = (prev.cluster || 1) + 1;
      prev.text = 'Дверей рядом · ' + prev.cluster + ' · приблизить';
      circle(prev.x + 10, prev.y - 10, 8, '#121612', colors.lock);
      g.fillStyle = '#111';
      g.font = 'bold 10px Consolas';
      g.textAlign = 'center';
      g.fillText(prev.cluster, prev.x + 10, prev.y - 7);
      return;
    }
  }
  hits.push({ ...o, x, y });
  g.save();
  g.translate(x, y);
  if (hot) g.scale(1.2, 1.2);
  if (o.number) {
    circle(0, 0, 12, '#111713', c, 2);
    g.font = 'bold 12px Consolas';
    g.textAlign = 'center';
    g.fillStyle = '#151916';
    g.fillText(o.number, 0, 4);
  } else if (o.type === 'lock' || o.type === 'exit') {
    let r = mini ? 9 : 11;
    circle(0, 0, r + 2, '#0a0e0eaa', '#141714', 2);
    circle(0, 0, r, c, '#1b201c');
    g.strokeStyle = c;
    g.lineWidth = 1.6;
    g.beginPath();
    if (o.type === 'lock') {
      g.roundRect(-4, -1, 8, 6, 1);
      g.moveTo(-2.5, -1);
      g.arc(0, -2, 2.5, Math.PI, 0);
    } else {
      g.moveTo(-5, 0);
      g.lineTo(5, 0);
      g.lineTo(1, -4);
      g.moveTo(5, 0);
      g.lineTo(1, 4);
    }
    g.stroke();
  } else if (o.type === 'spawn') {
    g.beginPath();
    g.moveTo(0, -6);
    g.lineTo(5, 4);
    g.lineTo(-5, 4);
    g.closePath();
    g.fillStyle = c;
    g.strokeStyle = '#151714';
    g.lineWidth = 2;
    g.fill();
    g.stroke();
  } else if (o.type === 'goal') {
    g.rotate(Math.PI / 4);
    g.fillStyle = c;
    g.fillRect(-6, -6, 12, 12);
    g.strokeStyle = '#111';
    g.strokeRect(-6, -6, 12, 12);
  } else {
    circle(0, 0, o.type === 'loot' ? 5 : 4, '#101615', c, 1.8);
  }
  g.restore();
}
function player(f, name, col, a, halo = true) {
  if (!f || !inMap(f.p)) return;
  let [x, y] = screen(f.p, a);
  g.save();
  g.translate(x, y);
  if (f.h != null) {
    let [u, v] = screen([f.p[0] + Math.sin(f.h), f.p[1] + Math.cos(f.h)], a);
    g.rotate(Math.atan2(v - y, u - x) + Math.PI / 2);
    let rad = g.createRadialGradient(0, 0, 2, 0, 0, 86);
    rad.addColorStop(0, col + '94');
    rad.addColorStop(1, col + '00');
    g.fillStyle = rad;
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, 85, -2.16, -0.98);
    g.fill();
  }
  if (halo) circle(0, 0, 18, col + '90', col + '27');
  circle(0, 0, 11, '#101411', col, 2);
  if (f.h != null) {
    g.beginPath();
    g.moveTo(0, -8);
    g.lineTo(6, 6);
    g.lineTo(0, 3);
    g.lineTo(-6, 6);
    g.fillStyle = '#111710';
    g.fill();
  }
  g.restore();
  if (!mini) label(x, y + 30, name, col);
}
function draw() {
  if (!dirty) {
    dirty = true;
    requestAnimationFrame(paint);
  }
}
function paint() {
  dirty = false;
  if (!m) return;
  let moving = false;
  for (let k of ['x', 'y', 'z']) {
    let d = target[k] - cam[k];
    if (Math.abs(d) > 0.00008) {
      cam[k] += d * 0.19;
      moving = true;
    } else cam[k] = target[k];
  }
  const a = geometry(),
    { W, H } = a,
    dpr = devicePixelRatio;
  if (!W || !H) return;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.save();
  if (mini && S.shape === 'round') {
    g.beginPath();
    g.arc(W / 2, H / 2, Math.min(W, H) / 2, 0, 2 * Math.PI);
    g.clip();
  }
  const bg = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.8);
  bg.addColorStop(0, '#2a342c');
  bg.addColorStop(1, '#101513');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  if (base?.naturalWidth) {
    let k = Math.min(a.w / base.width, a.h / a.pitch / base.height),
      w = base.width * k,
      h = base.height * k * a.pitch;
    const x = a.x + (a.w - w) / 2,
      y = a.y + (a.h - h) / 2;
    g.save();
    g.filter = 'sepia(32%) hue-rotate(14deg) saturate(75%) brightness(.89) contrast(.9)';
    g.globalAlpha = floorImage ? 0.42 : 1;
    g.drawImage(base, x, y, w, h);
    g.filter = 'none';
    if (S.view3d && !floorImage) {
      relief ??= buildings(base);
      g.drawImage(relief, x, y, w, h);
    }
    if (floorImage) {
      let f = floorImage;
      g.globalAlpha = 1;
      g.filter = 'none';
      g.drawImage(f.image, x + (w * f.x) / f.w, y + (h * f.y) / f.h, (w * f.iw) / f.w, (h * f.ih) / f.h);
    }
    g.restore();
    if (S.layers.includes('heat') && approaches) {
      heatImage ??= forecast();
      g.drawImage(heatImage, a.x, a.y, a.w, a.h);
    }
  }
  let step = 100;
  while (step * a.k < 64) step *= 2;
  while (step * a.k > 152) step /= 2;
  const grid = step * a.k,
    row = grid * a.pitch;
  g.lineWidth = 1;
  g.font = '10px Consolas';
  g.strokeStyle = '#d3e2be16';
  g.fillStyle = '#aabaad78';
  g.beginPath();
  for (let x = (a.x % grid) - grid; x < W; x += grid) {
    g.moveTo(x, 0);
    g.lineTo(x, H);
    for (let y = (a.y % row) - row; y < H; y += row) {
      g.fillRect(x - 2, y, 5, 1);
      g.fillRect(x, y - 2, 1, 5);
    }
  }
  for (let y = a.y % row; y < H; y += row) {
    g.moveTo(0, y);
    g.lineTo(W, y);
  }
  g.stroke();
  hits = [];
  if (S.layers.includes('trail'))
    path(
      track.slice(0, replaying ? frame + 1 : track.length).map((f) => f.p),
      '#c4f6df99',
      2,
    );
  const order = plan.order || [],
    origin = !replaying && inMap(fix()?.p) ? fix().p : S.start;
  if (origin && S.layers.includes('route') && !replaying) {
    let from = origin;
    for (const o of order) {
      if (!o.p) continue;
      if (S.roads && o.path?.length) {
        path(o.path, '#101610bf', 5);
        path(o.path, colors.goal, 2.5);
      }
      for (const gap of S.roads ? routeGaps(from, o) : [[from, o.p]]) {
        path(gap, '#101610bf', 5);
        path(gap, S.roads ? colors.lock : colors.goal, 2.5, [9, 5]);
      }
      from = o.p;
    }
  }
  for (let type of ['spawn', 'cache', 'lock', 'exit', 'loot', 'goal'])
    for (const o of visible)
      if (
        o.type === type &&
        (S.layers.includes(type) || type === 'loot' || (type === 'spawn' && picking))
      )
        marker(o, a);
  if (S.start && !replaying) {
    const [x, y] = screen(S.start, a);
    circle(x, y, 7, '#131612', colors.exit, 2);
    if (!mini) label(x, y - 20, 'Старт', colors.exit);
  }
  for (let peer of members) player(peer.fix, '#' + peer.id, '#8bd3ff', a);
  player(fix(), 'Вы', colors.goal, a, S.playerHalo);
  if (preview) {
    const { points, index, quest } = preview;
    for (let [i, pt] of points.entries()) {
      marker(
        {
          id: 'preview-' + i,
          type: 'goal',
          name: quest.name,
          p: pt.p,
          text: pt.goals.map((o) => o.text).join(' · '),
        },
        a,
      );
    }
    const [x, y] = screen(points[index].p, a);
    circle(x, y, 18, '#101510', 'transparent', 5);
    circle(x, y, 18, colors.goal, '#d1f87b22', 2);
  }
  if (mini && S.shape === 'tactical') {
    circle(W / 2, H / 2, W * 0.25, '#d1f87b77', 'transparent', 1);
    circle(W / 2, H / 2, W * 0.45, '#d1f87b55', 'transparent', 1);
  }
  g.restore();
  if (!mini) {
    g.save();
    g.translate(44, H - 95);
    g.strokeStyle = '#b7c1af';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(-18, 0);
    g.lineTo(18, 0);
    g.moveTo(0, -18);
    g.lineTo(0, 18);
    g.stroke();
    circle(0, 0, 14, '#b7c1af', '#182018', 1);
    g.fillStyle = colors.goal;
    g.beginPath();
    g.moveTo(0, -12);
    g.lineTo(4, 4);
    g.lineTo(0, 1);
    g.lineTo(-4, 4);
    g.fill();
    g.textAlign = 'center';
    g.font = 'bold 11px Consolas';
    g.fillText('С', 0, -22);
    g.restore();
    g.fillStyle = '#becab9';
    g.fillRect(82, H - 84, grid, 2);
    g.fillRect(82, H - 89, 2, 6);
    g.fillRect(82 + grid, H - 89, 2, 6);
    g.textAlign = 'left';
    g.font = '11px Consolas';
    g.fillText(step + ' м', 82, H - 94);
  }
  const pct = $('#pct');
  if (pct) pct.textContent = Math.round(cam.z * 100) + '%';
  if (moving) draw();
}
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom(e.deltaY < 0 ? 1.22 : 1 / 1.22, e.offsetX, e.offsetY);
};
canvas.oncontextmenu = (e) => {
  e.preventDefault();
  if (picking) {
    picking = false;
    hud();
    draw();
  } else resetView();
};
canvas.onpointerdown = (e) => {
  if (e.button) return;
  canvas.setPointerCapture(e.pointerId);
  drag = { x: e.offsetX, y: e.offsetY, c: { ...cam }, moved: false };
  $('#tip').style.display = 'none';
  popup();
};
const hit = (e) =>
  hits
    .slice()
    .reverse()
    .find((o) => Math.hypot(o.x - e.offsetX, o.y - e.offsetY) < 13);
canvas.onpointermove = (e) => {
  if (drag) {
    const { x, y, c } = drag,
      dx = e.offsetX - x,
      dy = e.offsetY - y;
    if (Math.hypot(dx, dy) > 3 || drag.moved) {
      drag.moved = true;
      follow = false;
      let a = geometry(c);
      target = { x: c.x - dx / a.w, y: c.y - dy / a.h, z: c.z };
      cam = { ...target };
      draw();
    }
    return;
  }
  const o = hit(e);
  if (hover !== o?.id) {
    hover = o?.id;
    draw();
  }
  let t = $('#tip');
  t.style.display = o && !picking ? 'block' : 'none';
  if (o) {
    t.innerHTML = '<b>' + esc(o.name) + '</b><small>' + esc(o.text || '') + '</small>';
    t.style.left = Math.max(2, Math.min(canvas.clientWidth - t.offsetWidth - 5, e.offsetX + 12)) + 'px';
    t.style.top = Math.max(2, Math.min(canvas.clientHeight - t.offsetHeight - 8, e.offsetY + 14)) + 'px';
  }
};
canvas.onpointerleave = () => {
  $('#tip').style.display = 'none';
  hover = null;
  draw();
};
canvas.onpointercancel = () => (drag = null);
canvas.onpointerup = (e) => {
  if (!drag) return;
  let click = !drag.moved;
  drag = null;
  if (!click) return;
  if (picking) {
    let p = point(e.offsetX, e.offsetY);
    if (inMap(p)) {
      S.start = p;
      S.exit = '';
      picking = false;
      update();
    } else toast('Выберите точку внутри карты');
    return;
  }
  let o = hit(e);
  if (o?.cluster) focus(o.p, Math.max(3, cam.z * 2));
  else if (o && !mini) inspect(o);
};
new ResizeObserver(draw).observe(canvas);
