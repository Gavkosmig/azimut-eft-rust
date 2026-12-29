'use strict';
// Tarkov.dev PvP maps.transits, world X/Z in metres. Only outgoing links.
// Both Interchange points are just outside the cropped map, within its margin.
const transits = {
  'factory': [
    [24.36, 60.22, 'Лес'],
    [17.34, -49.62, 'Таможня'],
    [-27.01, -42.75, 'Лаборатория'],
  ],
  'customs': [
    [650.64, 124.94, 'Резерв'],
    [354.31, -190.1, 'Завод'],
    [-334.22, -211.95, 'Развязка'],
    [20.94, 139.61, 'Берег'],
  ],
  'woods': [
    [-362.05, 361.18, 'Завод'],
    [254.29, 362.62, 'Резерв'],
    [496.04, 348.29, 'Маяк'],
    [-150.37, 403.41, 'Таможня'],
    [-268.23, -411.44, 'Конец пути'],
    [-156.91, -271.65, 'Конец пути'],
  ],
  'lighthouse': [
    [-338.35, -165.53, 'Берег'],
    [-293.34, -780.71, 'Резерв'],
    [110.59, -962.8, 'Лес'],
    [147.37, -182.55, 'Ледокол'],
  ],
  'shoreline': [
    [416.78, -214.15, 'Маяк'],
    [-965.56, 373.79, 'Терминал'],
    [-195.13, -82.93, 'Лабиринт'],
    [-315.7, 525.71, 'Ледокол'],
  ],
  'reserve': [
    [-195.85, -115.66, 'Таможня'],
    [215.99, -202.36, 'Лес'],
    [238.75, -124.28, 'Маяк'],
  ],
  'interchange': [
    [280.26, 435.08, 'Таможня'],
    [271.85, -453.65, 'Улицы Таркова'],
  ],
  'streets-of-tarkov': [
    [-258.04, 104.69, 'Эпицентр'],
    [290.55, 501.98, 'Развязка'],
    [209.52, 82.4, 'Лаборатория'],
  ],
  'ground-zero': [
    [229.6, 65.36, 'Улицы Таркова'],
  ],
};

// The outer offsets clear the player halo and the name below it.
const transitOffsets = [
  [0,0], [0,-28], [0,28], [28,0], [-28,0],
  [28,-28], [-28,-28], [28,28], [-28,28],
  [0,-40], [40,0], [-40,0], [0,56],
];

// Keep the real point anchored when another marker or a HUD control is in the way.
function drawTransits(a, gates, occupied, round) {
  const current = fix()?.p;
  const fits = (x, y, w, h) => {
    if (x < w || x > a.W-w || y < h || y > a.H-h) return false;
    if (round && Math.hypot(Math.abs(x-a.W/2)+w, Math.abs(y-a.H/2)+h) > Math.min(a.W,a.H)/2) return false;
    return !occupied.some(([u,v,r,s]) => Math.abs(x-u) < w+r+2 && Math.abs(y-v) < h+s+2);
  };
  g.font = '650 ' + (mini && !overview ? 11 : 12) + 'px Segoe UI';
  const pins = [];
  for (const [px,pz,to] of gates) {
    const p = [px,pz], [u,v] = screen(p,a);
    if (u < 0 || u > a.W || v < 0 || v > a.H) continue;
    const [dx,dy] = transitOffsets.find(([dx,dy]) => fits(u+dx,v+dy,12,12)) || [0,0];
    const x = u+dx, y = v+dy;
    if (x !== u || y !== v) {
      g.beginPath();
      g.moveTo(u,v);
      g.lineTo(x,y);
      g.strokeStyle = colors.transit;
      g.lineWidth = 1.5;
      g.stroke();
      circle(u,v,3,'#0a161c',colors.transit);
    }
    const id = 'transit-' + m.id + '-' + px + '-' + pz;
    const distance = current ? Math.round(Math.hypot(px-current[0],pz-current[1])) + ' м · ' : '';
    hits.push({ type:'transit', id, p, x, y, name:'Переход → ' + to,
      text:distance + 'Доступность перехода проверьте в рейде.' });
    occupied.push([x,y,12,12]);
    pins.push({x,y,id,to});
  }
  for (const {x,y,id,to} of pins) {
    if (S.layers.includes('route') && plan.order?.at(-1)?.kind === 'transit' &&
        plan.order.at(-1).name === 'Переход → ' + to)
      circle(x,y,16,colors.goal,'#101917',2);
    g.fillStyle = hover === id ? '#fff' : colors.transit;
    g.strokeStyle = '#09181f';
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(x-11,y-11,22,22,6);
    g.fill();
    g.stroke();
    g.beginPath();
    for (const dx of [-5,1]) {
      g.moveTo(x+dx,y-5);
      g.lineTo(x+dx+4,y);
      g.lineTo(x+dx,y+5);
    }
    g.stroke();
    const w = g.measureText(to).width/2 + 7;
    for (const [cx,cy] of [[x+w+15,y],[x-w-15,y],[x,y-26],[x,y+26]]) {
      if (!fits(cx,cy,w,10)) continue;
      occupied.push([cx,cy,w,10]);
      g.fillStyle = '#07171ff2';
      g.beginPath();
      g.roundRect(cx-w,cy-10,w*2,20,5);
      g.fill();
      g.fillStyle = colors.transit;
      g.fillText(to,cx,cy);
      break;
    }
  }
}
