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
  transit: '#66e5ff',
  goal: '#d1f87b',
  loot: '#ddabff',
  needed: '#ffdb69',
  mine: '#ff665f',
  sniper: '#ffbc49',
  boss: '#cd9aff',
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
// Keep the animated orientation out of the saved manual camera settings.
let lookYaw = null, overview = false;
function cameraYaw() {
  return S.autoYaw && lookYaw !== null ? lookYaw : S.yaw;
}
function ahead(f) {
  return [f.p[0] + Math.sin(f.h), f.p[1] + Math.cos(f.h)];
}
function headingYaw(f) {
  if (!Number.isFinite(f?.h) || !inMap(f.p)) return null;
  // Use the same map transform as the player arrow, including Factory's 90° turn.
  const [u, v] = uv(f.p),
    [x, y] = uv(ahead(f)),
    size = mapSize();
  return (Math.atan2((u - x) * size.w, (v - y) * size.h) * 180) / Math.PI;
}
function turnDelta(from, to) {
  return ((((to - from) % 360) + 540) % 360) - 180;
}
function turnCamera() {
  if (!S.view3d || !S.autoYaw || !fix()) {
    lookYaw = null;
    return false;
  }
  if (drag) return false;
  const goal = headingYaw(fix());
  if (goal === null || goal === lookYaw) return false;
  const yaw = cameraYaw(),
    delta = turnDelta(yaw, goal);
  const k = geometry().k;
  lookYaw = Math.abs(delta) < 0.15 ? goal : yaw + delta * 0.4;
  if (follow) {
    cam.z *= k / geometry().k;
    fitTeam();
  }
  return lookYaw !== goal;
}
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
// Ground coordinates in metres. The same perspective transform is used in scene.js.
function geometry(c = cam, angle = cameraYaw()) {
  const wide = overview && c === cam;
  if (wide) c = {x:.5, y:.5, z:1};
  const size = mapSize(),
    W = canvas.clientWidth,
    H = canvas.clientHeight;
  const tilt = ((S.view3d && !wide ? S.tilt : 0) * Math.PI) / 180,
    yaw = ((S.view3d && !wide ? angle : 0) * Math.PI) / 180;
  const pitch = Math.cos(tilt),
    sin = Math.sin(tilt),
    cs = Math.cos(yaw),
    sn = Math.sin(yaw);
  const focal = Math.max(W, H, 1) * 1.45;
  const width = Math.max(1, W - 28),
    height = Math.max(1, H - (mini && !wide ? 24 : 96));
  let inv = 0;
  for (const x of [-size.w / 2, size.w / 2])
    for (const y of [-size.h / 2, size.h / 2]) {
      const u = x * cs - y * sn,
        v = x * sn + y * cs;
      inv = Math.max(
        inv,
        Math.max((2 * Math.abs(u)) / width, (2 * Math.abs(v) * pitch) / height) + (v * sin) / focal,
      );
    }
  const k = c.z / inv,
    w = size.w * k,
    h = size.h * k;
  return {
    W,
    H,
    shift: S.view3d && S.autoYaw ? H * (c.lead ?? 0) : 0,
    k,
    pitch,
    sin,
    cs,
    sn,
    focal,
    w,
    h,
    cx: c.x,
    cy: c.y,
    x: W / 2 - w * c.x,
    y: H / 2 - h * c.y,
  };
}
function screen(p, a = geometry()) {
  const [u, v] = uv(p),
    x = (u - a.cx) * a.w,
    y = (v - a.cy) * a.h;
  const forward = x * a.sn + y * a.cs,
    depth = Math.max(0.04, 1 - (forward * a.sin) / a.focal);
  return [a.W / 2 + (x * a.cs - y * a.sn) / depth, a.H / 2 + a.shift + (forward * a.pitch) / depth];
}
function groundOffset(x, y, a) {
  y -= a.shift;
  const d = 1 / Math.max(0.05, 1 + (y * a.sin) / (a.pitch * a.focal));
  return [((x * a.cs + (y * a.sn) / a.pitch) * d) / a.w, (((y * a.cs) / a.pitch - x * a.sn) * d) / a.h];
}
function point(x, y) {
  const a = geometry(),
    [u, v] = groundOffset(x - a.W / 2, y - a.H / 2, a);
  return world(a.cx + u, a.cy + v);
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
// A floor plan is the strongest signal. On maps without plans use the same roof
// colours as the mesh, sampling the base image only once per new position.
let roofSample;
function indoors() {
  const p = fix()?.p;
  if (!S.autoZoom || S.floor !== 'auto' || !inMap(p)) return false;
  if (floorImage) return true;
  if (layers.length || !base?.complete || !base.naturalWidth) return false;
  if (roofSample?.base === base && roofSample.x === p[0] && roofSample.z === p[1]) return roofSample.hit;
  const size = mapSize(), box = mapRect(), [u,v] = uv(p);
  const x = Math.floor((u*size.w-box.x)*base.width/box.w);
  const y = Math.floor((v*size.h-box.y)*base.height/box.h);
  const ctx = surface(1,1);
  ctx.drawImage(base,x,y,1,1,0,0,1,1);
  const [r,g,b] = ctx.getImageData(0,0,1,1).data;
  const rgb = (r << 16) | (g << 8) | b;
  const hit = rgb === 0x1a2632 || rgb === 0x1b2632 || (m.id === 'terminal' && rgb === 0x545b64);
  roofSample = {base,x:p[0],z:p[1],hit};
  return hit;
}
function fitTeam() {
  if (!follow || overview) return;
  const me = fix()?.p;
  const solo = S.edgePeers && inMap(me);
  const ps = (solo ? [me] : [me, ...members.map((x) => x.fix?.p)]).filter(inMap).map(uv);
  if (!ps.length) {
    target.lead = 0;
    return;
  }
  const x = ps.map((p) => p[0]),
    y = ps.map((p) => p[1]),
    a = geometry({ x: 0.5, y: 0.5, z: 1 });
  // In heading-up mode keep the player anchored while fitting the squad around them.
  const anchored = S.view3d && S.autoYaw && lookYaw !== null && inMap(me);
  const lead = anchored ? S.playerOffset / 100 : 0;
  const [cx, cy] = anchored
    ? ps[0]
    : [(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2];
  const round = mini && S.shape === 'round' && anchored;
  const halfWidth = round ? 0.29 * Math.min(a.W, a.H) : 0.36 * a.W;
  const halfHeight = round ? halfWidth : 0.325 * a.H;
  // Fit-to-map scale depends on yaw. Keep metres per pixel stable when turning.
  let z = lockedZoom * followScale(a);
  if (indoors()) {
    // Measure the visible span in metres so a turn doesn't pulse the zoom.
    const indoor = Math.min(a.W, a.H) / (mini ? 85 : 145) / a.k;
    z = Math.max(z, Math.min(18 * followScale(a), Math.max(z * 1.65, indoor)));
  }
  for (const [u, v] of ps) {
    const dx = (u - cx) * a.w,
      dy = (v - cy) * a.h,
      t = dx * a.sn + dy * a.cs;
    const room = halfHeight - Math.sign(t) * lead * a.H;
    const footprint =
      Math.max(Math.abs(dx * a.cs - dy * a.sn) / halfWidth, Math.abs(t * a.pitch) / room) +
      (t * a.sin) / a.focal;
    if (footprint > 0) z = Math.min(z, 1 / footprint);
  }
  target = { x: cx, y: cy, z: Math.max(anchored ? 0.05 : 0.5, z), lead };
  draw();
}
function followScale(a) {
  return S.view3d ? geometry({ x: 0.5, y: 0.5, z: 1 }, 0).k / a.k : 1;
}
function zoom(f, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
  // A distant squad can put the camera beyond the normal manual zoom limits.
  const a = geometry(target),
    z = Math.min(Math.max(18, target.z), Math.max(Math.min(0.65, target.z), target.z * f));
  if (z === target.z) return;
  follow = false;
  const [dx, dy] = groundOffset(x - a.W / 2, y - a.H / 2, a);
  target = {
    ...target,
    x: target.x + dx * (1 - target.z / z),
    y: target.y + dy * (1 - target.z / z),
    z,
  };
  if (!indoors())
    lockedZoom = z / followScale(geometry({ x: 0.5, y: 0.5, z: 1 }));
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
  lookYaw = null;
  roofSample = null;
  m = cat.maps.find((x) => x.id === S.map) || cat.maps[0];
  spots = cat.spots[m.id] || [];
  layers = cat.floors.filter((f) => f[0] === m.id);
  releaseScene();
  heatImage = approaches = null;
  base = img('maps/' + m.id + '.png', (image) => {
    if (!mini && image === base) prepareTerrain(image);
    if (image === base && fix() && !layers.length) fitTeam();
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
  const prior = floorImage?.key;
  function changed() {
    if (prior !== floorImage?.key && follow) fitTeam();
    if (!mini && S.floor === 'auto' && prior !== floorImage?.key && fix()) requestPlan();
    hud();
    draw();
  }
  const v = ++revision,
    auto = S.floor === 'auto',
    names = auto ? autoLayers : [S.floor];
  function attempt(n) {
    const level = layers.find((l) => l[1] === names[n]);
    if (!level) {
      if (n < names.length) return attempt(n + 1);
      floorImage = null;
      changed();
      return;
    }
    let [, key, w, h, x, y, iw, ih] = level.map((s, i) => (i < 2 ? s : +s));
    const onFloor = (image) => {
      if (v !== revision) return;
      const size = mapSize(),
        scale = Math.min(size.w / w, size.h / h);
      if (auto && fix()) {
        const [u, v0] = uv(fix().p);
        const fx = Math.floor(((u - 0.5) * size.w) / scale + w / 2 - x),
          fy = Math.floor(((v0 - 0.5) * size.h) / scale + h / 2 - y);
        if (fx < 0 || fy < 0 || fx >= iw || fy >= ih) return attempt(n + 1);
        const t = document.createElement('canvas');
        t.width = t.height = 1;
        const ctx = t.getContext('2d');
        ctx.drawImage(image, fx, fy, 1, 1, 0, 0, 1, 1);
        if (ctx.getImageData(0, 0, 1, 1).data[3] < 16) return attempt(n + 1);
      }
      floorImage = { key, w, h, x, y, iw, ih, image };
      changed();
      if (centre && !auto) {
        const a = geometry({ x: 0.5, y: 0.5, z: 1 });
        target = {
          x: 0.5 + ((x + iw / 2 - w / 2) * scale) / size.w,
          y: 0.5 + ((y + ih / 2 - h / 2) * scale) / size.h,
          z: Math.min(14, Math.max(1, (0.76 * Math.min(a.W / iw, a.H / ih)) / (a.k * scale))),
        };
        follow = false;
      }
    };
    if (floorImage?.key === key) onFloor(floorImage.image);
    else img('floors/' + m.id + '~' + key + '.png', onFloor);
  }
  attempt(0);
}
function routeGaps(from, o) {
  const end = o.stairs?.p || o.p;
  if (!o.path?.length) return [[from, end]];
  return [
    [from, o.path[0]],
    [o.path[o.path.length - 1], end],
  ].filter(([p, q]) => p && q && Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.001);
}
function path(ps, col, width, dash = []) {
  if (!ps.length) return;
  g.beginPath();
  const a = geometry();
  for (const p of ps) g.lineTo(...screen(p, a));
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
    c = o.open ? colors.exit : colors[o.type],
    hot = hover === o.id;
  if (x < -14 || x > a.W + 14 || y < -14 || y > a.H + 14) return;
  if (o.type === 'spawn' && hits.some((s) => s.type === 'spawn' && Math.hypot(s.x - x, s.y - y) < 15))
    return;
  if (o.type === 'lock') {
    const gap = [44,27,17][detailLevel(a)];
    let prev = hits.find((s) => s.type === 'lock' && Math.hypot(s.x - x, s.y - y) < gap);
    if (prev) {
      prev.doors ??= [visible.find(v=>v.id===prev.id)];
      prev.doors.push(o);
      prev.cluster = prev.doors.length;
      prev.text = 'Дверей рядом · ' + prev.cluster + ' · открыть список';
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
      const shift = o.open ? 4 : 0;
      g.moveTo(-2.5 + shift, -1);
      g.arc(shift, -2, 2.5, Math.PI, 0);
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
  } else if (o.type === 'goal' || o.type === 'needed') {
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
function hudBounds() {
  const c = canvas.getBoundingClientRect();
  return Array.from(document.querySelectorAll('#hud > *'), el => {
    const r = el.getBoundingClientRect();
    return {left:r.left-c.left, top:r.top-c.top, right:r.right-c.left, bottom:r.bottom-c.top};
  });
}
function peerEdge(p, a, round = mini && S.shape === 'round', boxes = hudBounds()) {
  const [x, y] = screen(p, a);
  const dx = x - a.W / 2, dy = y - a.H / 2;
  const radius = Math.min(a.W, a.H) / 2;
  const distance = Math.hypot(dx, dy);
  if (!distance || radius < 42) return null;
  if (round ? distance <= radius - 12 : Math.abs(dx) <= a.W/2 - 12 && Math.abs(dy) <= a.H/2 - 12) return null;
  let k = round ? (radius - 23) / distance :
    Math.min((a.W/2 - 22) / Math.abs(dx), (a.H/2 - 24) / Math.abs(dy));
  // Keep the bearing on its ray while clearing timer, legend and camera controls.
  for (let i=0; i<boxes.length; i++) {
    const u = a.W/2 + dx*k, v = a.H/2 + dy*k;
    const r = boxes.find(b=>u>b.left-14 && u<b.right+14 && v>b.top-14 && v<b.bottom+14);
    if (!r) break;
    const across = dx === 0 ? 0 : ((dx > 0 ? r.left-15 : r.right+15)-a.W/2)/dx;
    const along = dy === 0 ? 0 : ((dy > 0 ? r.top-15 : r.bottom+15)-a.H/2)/dy;
    k = Math.max(0, across, along);
  }
  return {x:a.W/2 + dx*k, y:a.H/2 + dy*k, angle:Math.atan2(dy,dx)};
}
function squad(a) {
  const me = fix()?.p, arrows = [];
  let boxes;
  for (const peer of members) {
    const p = peer.fix?.p;
    if (!inMap(p)) continue;
    const edge = !overview && S.edgePeers && inMap(me) && peerEdge(p, a, undefined, boxes ??= hudBounds());
    if (!edge) player(peer.fix, '#' + peer.id, '#8bd3ff', a);
    else arrows.push({...edge, id:peer.id, metres: Math.round(Math.hypot(p[0]-me[0],p[1]-me[1]))});
  }
  const labels = [];
  for (const {x,y,angle,id,metres} of arrows) {
    const c = '#8bd3ff';
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.beginPath();
    g.moveTo(11, 0);
    g.lineTo(-7, 8);
    g.lineTo(-4, 0);
    g.lineTo(-7, -8);
    g.closePath();
    g.strokeStyle = '#0c1419';
    g.lineWidth = 4;
    g.stroke();
    g.fillStyle = c;
    g.fill();
    g.restore();
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const text = (id != null ? '#' + id + ' · ' : '') + metres + ' м';
    g.font = '600 11px Segoe UI';
    const half = g.measureText(text).width/2 + 9;
    let gap = 25 + Math.abs(dx) * half;
    for (let i=0;i<6;i++,gap+=22) {
      const u = Math.max(half, Math.min(a.W-half, x-dx*gap)), v = y-dy*gap;
      if (boxes.some(r=>u>r.left-half && u<r.right+half && v>r.top-12 && v<r.bottom+12)) continue;
      if (labels.some(([l,t]) => Math.abs(u-l)<2*half && Math.abs(v-t)<21)) continue;
      labels.push([u,v]);
      label(u,v,text,c);
      break;
    }
  }
}
function player(f, name, col, a, halo = true) {
  if (!f || !inMap(f.p)) return;
  let [x, y] = screen(f.p, a);
  g.save();
  g.translate(x, y);
  if (f.h != null) {
    let [u, v] = screen(ahead(f), a);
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
let mapAwake = !mini,
  lastPaint = 0;
function draw() {
  if (!dirty && mapAwake && page === 'map') {
    dirty = true;
    requestAnimationFrame(paint);
  }
}
function paint(now) {
  dirty = false;
  if (!m || !mapAwake || page !== 'map') return;
  if (S.view3d && now - lastPaint < 33) {
    draw();
    return;
  }
  lastPaint = now;

  let moving = !overview && turnCamera();
  for (let k of ['x', 'y', 'z', 'lead']) {
    if (overview) break;
    const goal = target[k] ?? 0,
      current = cam[k] ?? 0;
    const d = goal - current;
    if (Math.abs(d) > 0.00008) {
      cam[k] = current + d * (S.view3d ? 0.34 : 0.19);
      moving = true;
    } else cam[k] = goal;
  }
  const a = geometry(),
    { W, H } = a,
    dpr = S.view3d ? Math.min(devicePixelRatio, 1.25) : devicePixelRatio;
  if (!W || !H) return;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.save();
  if (mini && !overview && S.shape === 'round') {
    g.beginPath();
    g.arc(W / 2, H / 2, Math.min(W, H) / 2, 0, 2 * Math.PI);
    g.clip();
  }
  let heat = null;
  if (S.layers.includes('heat') && approaches) heat = heatImage ??= forecast();
  // PNG dimensions can be available before its pixels. Never cache an empty mesh.
  const ready = base?.complete && base.naturalWidth;
  const use3d = !overview && S.view3d && ready;
  if (use3d) {
    try {
      renderScene(a, heat);
    } catch (error) {
      console.warn(error);
      g.restore();
      disable3d();
      return;
    }
  } else {
    if (scene && !overview) releaseScene();
    const bg = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.8);
    bg.addColorStop(0, '#2a342c');
    bg.addColorStop(1, '#101513');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
  }
  if (!use3d && ready) {
    let k = Math.min(a.w / base.width, a.h / base.height),
      w = base.width * k,
      h = base.height * k;
    const x = a.x + (a.w - w) / 2,
      y = a.y + (a.h - h) / 2;
    g.save();
    g.filter = 'sepia(32%) hue-rotate(14deg) saturate(75%) brightness(.89) contrast(.9)';
    g.globalAlpha = floorImage && !overview ? 0.42 : 1;
    g.drawImage(base, x, y, w, h);
    g.filter = 'none';
    if (floorImage && !overview) {
      let f = floorImage;
      g.globalAlpha = 1;
      g.filter = 'none';
      g.drawImage(f.image, x + (w * f.x) / f.w, y + (h * f.y) / f.h, (w * f.iw) / f.w, (h * f.ih) / f.h);
    }
    g.restore();
    if (heat) g.drawImage(heat, a.x, a.y, a.w, a.h);
  }
  let step = 100;
  while (step * a.k < 64) step *= 2;
  while (step * a.k > 152) step /= 2;
  const grid = step * a.k,
    row = grid;
  if (!use3d) {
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
  }
  drawZones(a);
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
      for (const gap of S.roads ? routeGaps(from, o) : [[from, o.stairs?.p || o.p]]) {
        path(gap, '#101610bf', 5);
        path(gap, S.roads ? colors.lock : colors.goal, 2.5, [9, 5]);
      }
      if (o.stairs) path([o.stairs.p, o.p], '#91d8ffbb', 2, [3, 5]);
      from = o.p;
    }
  }
  const detail = detailLevel(a);
  for (let type of ['spawn', 'cache', 'needed', 'lock', 'exit', 'loot', 'goal'])
    for (const o of visible)
      if (
        o.type === type &&
        (type !== 'cache' || detail > 0) &&
        (type !== 'lock' || !S.dynamicDetail || overview || !doorDirection(o)) &&
        (S.layers.includes(type) || type === 'loot' || (type === 'spawn' && picking))
      )
        marker(o, a);
  drawNames(a,detail);
  const card = $('#float .doorMeta');
  if (card && !overview) {
    const door = visible.find(o => o.type === 'lock' && o.i === +card.dataset.index);
    if (door) {
      const [x,y] = screen(door.p,a);
      circle(x,y,18,'#111613','transparent',5);
      circle(x,y,18,door.open ? colors.exit : colors.lock,'#ffb26d16',2);
      const direction = doorDirection(door);
      if (direction) label(x,y-33,direction,'#92d8ff');
    }
  }
  if (S.start && !replaying) {
    const [x, y] = screen(S.start, a);
    circle(x, y, 7, '#131612', colors.exit, 2);
    if (!mini) label(x, y - 20, 'Старт', colors.exit);
  }
  if (!replaying && S.layers.includes('route') && order[0]?.stairs) {
    const s = order[0].stairs, [x, y] = screen(s.p, a);
    circle(x, y, 10, '#0f171b', '#92d8ff', 2);
    g.font = 'bold 16px Segoe UI';
    g.fillStyle = '#111a20';
    g.textAlign = 'center';
    g.fillText(s.to > s.from ? '↑' : '↓', x, y+5);
    label(x, y-26, stairText(s), '#92d8ff');
  }
  squad(a);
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
  if (mini && !overview && S.shape === 'tactical') {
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
    const north = Math.atan2(a.sn, a.cs * a.pitch);
    g.rotate(north);
    g.fillStyle = colors.goal;
    g.beginPath();
    g.moveTo(0, -12);
    g.lineTo(4, 4);
    g.lineTo(0, 1);
    g.lineTo(-4, 4);
    g.fill();
    g.textAlign = 'center';
    g.font = 'bold 11px Consolas';
    g.translate(0, -24);
    g.rotate(-north);
    g.fillText('С', 0, 4);
    g.restore();
    g.fillStyle = '#becab9';
    g.fillRect(82, H - 84, grid, 2);
    g.fillRect(82, H - 89, 2, 6);
    g.fillRect(82 + grid, H - 89, 2, 6);
    g.textAlign = 'left';
    g.font = '11px Consolas';
    g.fillText(step + (use3d ? ' м в центре' : ' м'), 82, H - 94);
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
  } else if (!S.view3d) resetView();
};
canvas.onpointerdown = (e) => {
  const orbit = S.view3d && e.button === 2 && !picking;
  if (e.button && !orbit) return;
  canvas.setPointerCapture(e.pointerId);
  drag = {
    x: e.offsetX,
    y: e.offsetY,
    c: { ...cam },
    moved: false,
    orbit,
    yaw: cameraYaw(),
    tilt: S.tilt,
    k: geometry().k,
  };
  $('#tip').style.display = 'none';
  popup();
};
const hit = (e) =>
  hits
    .slice()
    .reverse()
    .find((o) => Math.hypot(o.x - e.offsetX, o.y - e.offsetY) < 13 ||
      o.cluster && Math.hypot(o.x + 10 - e.offsetX, o.y - 10 - e.offsetY) < 10) ||
  (m && zoneAt(point(e.offsetX, e.offsetY)));
canvas.onpointermove = (e) => {
  if (drag) {
    const { x, y, c } = drag,
      dx = e.offsetX - x,
      dy = e.offsetY - y;
    if (Math.hypot(dx, dy) > 3 || drag.moved) {
      drag.moved = true;
      if (drag.orbit) {
        if (Math.abs(dx) > 3 || !S.autoYaw) {
          S.autoYaw = false;
          lookYaw = null;
          S.yaw = (drag.yaw + dx * 0.42 + 3600) % 360;
        }
        S.tilt = Math.min(68, Math.max(12, drag.tilt - dy * 0.27));
        const k = geometry({ x: c.x, y: c.y, z: 1 }).k;
        target = { ...c, z: Math.max(0.5, Math.min(18, drag.k / k)) };
      } else {
        follow = false;
        const a = geometry(c),
          [startX, startY] = groundOffset(x - a.W / 2, y - a.H / 2, a),
          [endX, endY] = groundOffset(e.offsetX - a.W / 2, e.offsetY - a.H / 2, a);
        target = { ...c, x: c.x + startX - endX, y: c.y + startY - endY };
      }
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
function finishOrbit() {
  if (mini) send('orbit', { yaw: S.yaw, tilt: S.tilt, autoYaw: S.autoYaw });
  else {
    save();
    redraw();
  }
}
canvas.onpointercancel = () => {
  if (drag?.orbit) finishOrbit();
  drag = null;
  draw();
};
canvas.onpointerup = (e) => {
  if (!drag) return;
  let click = !drag.moved,
    orbit = drag.orbit;
  drag = null;
  draw();
  if (orbit) {
    if (click) resetView();
    else finishOrbit();
    return;
  }
  if (!click) return;
  if (picking) {
    let p = point(e.offsetX, e.offsetY);
    if (inMap(p)) {
      S.start = p;
      readExits = [];
      S.exit = '';
      picking = false;
      update();
    } else toast('Выберите точку внутри карты');
    return;
  }
  let o = hit(e);
  if (o?.doors) doorGroup(o.doors);
  else if (o?.type === 'lock') doorCard(o);
  else if (o?.id?.startsWith('g') && plan.order[+o.id.slice(1)]?.kind === 'room') {
    const room = plan.order[+o.id.slice(1)];
    action('door:' + room.id.split('/')[1]);
  }
  else if (o && (!mini || o.type === 'transit' || o.type === 'needed')) inspect(o);
};
new ResizeObserver(() => {
  if (m && canvas.clientWidth && canvas.clientHeight && (S.autoZoom || S.view3d && S.autoYaw)) fitTeam();
  draw();
}).observe(canvas);
